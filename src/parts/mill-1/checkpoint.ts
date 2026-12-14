import { createLessonSave, recordSkillWork, type WorkEvidence } from '../../../packages/gearling-lessons/src/index.ts';
import type { Json } from '../../core/json.ts';
import type { SaveKeeper } from '../../core/keeper.ts';
import { advanceMill, newMill, type MillAction, type MillState } from './lesson.ts';

const SECTION = 'mill-1';
type Checkpoint = MillState & { pending?: MillAction; pendingWork?: WorkEvidence | null };

// These stamps are real elapsed work, independent of the steppable story
// clock. Later recall still needs a reliable clock on a different local day.
function stamp(s: MillState, action: MillAction): WorkEvidence | null {
    const addition = action.type === 'pull' && s.phase === 'brake';
    if (!addition && action.type !== 'send') return null;
    const atMs = Math.floor(performance.timeOrigin + performance.now());
    const calendar = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: '2-digit', day: '2-digit' });
    const parts = Object.fromEntries(calendar.formatToParts(atMs).map(p => [p.type, p.value]));
    return {
        atMs, sessionId: String(Math.floor(performance.timeOrigin)),
        localDate: [parts.year, parts.month, parts.day].join('-'),
        kind: s.tries || s.helped.length || (addition ? s.sum === 6 : !s.job || s.job === 9) ? 'practice' : 'work',
    };
}

function record(s: MillState, work: WorkEvidence) {
    const adding = s.phase === 'scan';
    const skill = adding ? 'addition' : 'string-comparison';
    const pass = adding ? s.added.passed : s.measured.passed;
    const fit = adding ? s.rings.length === s.dark + s.pale : s.rack[s.choice] === s.target;
    const { atMs, sessionId, localDate } = work;
    s.skills = s.skills.map(p => {
        if (p.skill !== skill) return p;
        const updated = recordSkillWork(p, work);
        if (!pass || !fit || updated.finish || updated.lastWork !== work) return updated;
        return { ...updated, finish: { source: 'fixed-list', atMs, sessionId, localDate } };
    });
}

export interface MillSession {
    readonly state: MillState;
    act(action: MillAction): Promise<MillState>;
    close(): void;
}

function readCheckpoint(raw: Json | undefined, seed: number): Checkpoint {
    if (raw === undefined) return newMill(seed);
    const saved = raw as Checkpoint;
    if (saved?.version !== 1 || !Array.isArray(saved.lines) || saved.rack?.length !== 6
        || !Array.isArray(saved.wood) || !Array.isArray(saved.sums) || !Array.isArray(saved.rings)
        || !Number.isInteger(saved.strokes) || saved.strokes < 0 || saved.strokes > 7) {
        throw new Error('Unrecognised mill visit checkpoint');
    }
    return saved;
}

/**
 * The shared keeper commits one section at a time. Just before the first
 * Gearlings write for an action, journal the still-visible visit and that
 * exact action. On interruption it can run again with the same attempt/move
 * IDs. The last commit replaces the journal with the new presentation.
 */
export async function openMill(keeper: SaveKeeper, seed: number, resumed: boolean): Promise<MillSession> {
    const player = keeper.current().player;
    const saved = keeper.section(SECTION);
    const previous = readCheckpoint(saved, seed);
    // A direct presenter jump can reopen a part without the runner marking it
    // resumed. Never orphan a pending move or erase this player's seventh strike.
    const { pending, pendingWork, ...initial } = previous;
    let state = initial;
    let closed = false;
    let acting: Promise<MillState> | null = null;
    let intent: MillAction | null = null;
    let journaled = !!pending;
    let work: WorkEvidence | null = null;
    let cancelRetry: (() => void) | null = null;
    const active = () => !closed && keeper.current().player === player;

    // Keep the action pending through Try again. No failed write publishes a
    // verdict, moves cargo, consumes a caption or advances the clock.
    async function write(name: string, value: Json) {
        while (active()) {
            let retry!: () => void;
            const wait = new Promise<void>(resolve => { retry = resolve; });
            try {
                await keeper.setSection(name, value, { commitOnly: true, onRetry: retry });
                return;
            } catch (error) {
                if (!active() || !keeper.health().retry) throw error;
                cancelRetry = retry;
                await wait;
                cancelRetry = null;
            }
        }
        throw new Error('mill visit closed');
    }
    const save = createLessonSave({
        section: name => keeper.section(name),
        async setSection(name, value) {
            if (!journaled && intent) {
                await write(SECTION, { ...state, pending: intent, pendingWork: work });
                journaled = true;
            }
            await write(name, value);
        },
    });

    async function commit(action: MillAction) {
        intent = action;
        work = journaled && pendingWork ? pendingWork : stamp(state, action);
        const changed = await advanceMill(state, action, save);
        if (work && changed.tries > state.tries) record(changed, work);
        if (state !== changed || journaled) await write(SECTION, changed);
        journaled = false;
        intent = null;
        state = changed;
        return state;
    }
    if (pending) await commit(pending);
    else if ((state.phase === 'brake' && (state.rings.length || state.touches.length))
        || (state.phase === 'recount' && state.touches.length)) {
        // Begin a fresh count. Preserve a pulled load, including the dark
        // ring or unserved brace that explains why the brake stopped.
        state = { ...state, touches: [], rings: state.phase === 'brake' ? [] : state.rings };
        await write(SECTION, state);
    } else if (!resumed || !saved) await write(SECTION, state);

    return {
        get state() { return state; },
        act(action) {
            if (!active()) return Promise.resolve(state);
            if (!acting) acting = commit({ ...action }).finally(() => { acting = null; });
            return acting;
        },
        close() {
            closed = true;
            cancelRetry?.();
        },
    };
}
