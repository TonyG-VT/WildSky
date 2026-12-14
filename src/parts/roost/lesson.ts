// Slugs in fixed pad order from the 02-roost layout. All pad numbers below are one-based.
import type { Json } from '../../core/json.ts';
import type { SaveKeeper } from '../../core/keeper.ts';
import {
    createAttemptRules, createHelpRules, createInterruptionRules, createLessonSave, createRoostRules,
    type HelpSnapshot, type RoostSeat
} from '../../../packages/gearling-lessons/src/index.ts';

export const crew = ['lift', 'rover', 'lamp', 'crawler', 'flyer', 'hopper', 'digger', 'tractor', 'grabber', 'paddleboat'] as const;
export type Gear = typeof crew[number];
export type Site = 'roof' | 'pier' | 'grass';
export const groups: Record<Site, readonly Gear[]> = {
    roof: crew.slice(3, 5), pier: crew.slice(5, 6), grass: crew.slice(6)
};

export type Trial = {
    base: 0 | 5 | 6 | 8;
    choice: number;
    correct: boolean;
    land: number[];
    hollow: number;
    cue: string | null;
    retry: boolean;
};

export type LessonState = {
    seats: number;
    board: number;
    finds: Gear[];
    yard: Site[];
    touches: number[];
    excess: boolean;
    help: string[];
    misses: number;
    pending: Trial | null;
    bellRung: boolean;
    easier: boolean;
    specific: string | null;
};

export interface Lesson {
    read(): LessonState;
    find(gear: Gear): Promise<void>;
    home(site: Site): Promise<void>;
    /** Pad numbers, or zero to mark the covered group together. Returns zero for repeats. */
    touch(pad: number): Promise<number>;
    hint(id: string): Promise<void>;
    pull(n: number, evidence?: Json): Promise<Trial>;
    hopper(n: number, evidence?: Json): Promise<Trial>;
    seat(pad: number): Promise<void>;
    settle(): Promise<void>;
    chime(): Promise<boolean>;
    quit(): Promise<Gear[]>;
    walkAway(): void;
}

// The package owns every accepted seat, find, attempt and bell. These are the
// child's working marks between attempts, separate from both the old lesson and the story.
const workSection = 'roostCount';
const chimeId = 'roost.ten';
const sites: Site[] = ['roof', 'pier', 'grass'];
type Work = Pick<LessonState, 'yard' | 'touches' | 'help' | 'misses' | 'easier' | 'specific'> & {
    version: 1;
    next: number;
    counted: boolean;
    taps: number[];
    support?: HelpSnapshot;
};

function seating(n: number): RoostSeat {
    return { gearlingId: crew[n - 1]!, padId: 'pad.' + String(n).padStart(2, '0') };
}

function trialFor(base: Trial['base'], choice: number, work: Work): Trial {
    const retry = work.misses > 0;
    const trial = { base, choice, retry, hollow: 0, land: [] };
    if (base === 0) {
        const tooMany = choice > 3 && work.taps.length > 3;
        return { ...trial, correct: choice === 3, cue: tooMany ? '4.11' : null };
    }
    if (base === 5) {
        const cue = choice <= 5 ? '4.27' : choice > 10 ? '4.29' : choice > 6 ? '4.28' : null;
        return { ...trial, correct: choice === 6, land: choice === 6 ? [6] : [], cue };
    }

    // Ticking objects is optional. A low bell alone cannot tell us what was counted.
    const countedHome = choice === base && work.touches.includes(0)
        && work.touches.length === base - 4 && work.touches.every(n => n <= base);
    const land = [base + 1, base + 2].filter(n => n <= choice);
    const hollow = Math.max(0, choice - base - 2);
    const correct = choice === base + 2;
    const cue = correct ? (retry ? '4.43' : '4.37')
        : hollow ? '4.39' : land.length ? '4.38' : countedHome ? '4.41' : '4.40';
    return { ...trial, land, hollow, correct, cue };
}

// Keep the very same checkpoint in flight when the save notice offers Try again.
// This also keeps the scene's awaited action (and thus all feedback) paused.
function checkpoint(keeper: SaveKeeper, name: string, value: Json): Promise<void> {
    return new Promise((resolve, reject) => {
        async function write() {
            try {
                await keeper.setSection(name, value, { commitOnly: true, onRetry: write });
                resolve();
            } catch (error) {
                if (!keeper.health().retry || keeper.health().state !== 'write-failed') reject(error);
            }
        }
        void write();
    });
}

function requireSave(result: { saved: boolean }) {
    if (!result.saved) throw new Error('Roost checkpoint did not commit');
}

export async function openLesson(keeper: SaveKeeper): Promise<Lesson> {
    const save = createLessonSave({
        section: keeper.section,
        setSection: (name, value) => checkpoint(keeper, name, value)
    });
    const roost = createRoostRules(save);
    const attempts = createAttemptRules(save);
    const moves = createInterruptionRules(save);
    const stored = keeper.section(workSection) as Work | undefined;
    if (stored && stored.version !== 1) throw new Error('Unsupported roost count');
    let work: Work = stored ?? {
        version: 1, next: 1, counted: false, yard: [], touches: [], taps: [], help: [],
        misses: 0, easier: false, specific: null
    };
    let pending: Trial | null = null;
    const attemptId = () => 'roost.attempt.' + work.next;
    async function update(changes: Partial<Work>) {
        const next = { ...work, ...changes };
        await checkpoint(keeper, workSection, next);
        work = next;
    }
    async function arrive(arrivalId: string, seats: number[], reserve: number[]) {
        requireSave(await roost.acceptArrival({
            arrivalId, seats: seats.map(seating), reserve: reserve.map(seating), acceptedTransferIds: []
        }));
    }
    await arrive('roost.held-on', [1, 2, 3], []);

    function read(): LessonState {
        const state = roost.snapshot();
        const seats = state.seats.length;
        // At six the hopper is visible below the covered group. Leave the five on the slate.
        const board = seats >= 10 ? 10 : seats >= 8 ? 8 : seats >= 5 ? 5 : work.counted ? seats : 0;
        const finds = state.finds.map(f => f.gearlingId as Gear);
        const yard = work.yard.filter(site => groups[site].every(id => finds.includes(id)));
        return {
            seats, board, finds, yard, touches: [...work.touches], excess: work.taps.length > work.touches.length,
            help: [...work.help], misses: work.misses, easier: work.easier, specific: work.specific,
            pending: pending && { ...pending, land: [...pending.land] },
            bellRung: moves.snapshot().completed.some(move => move.moveId === chimeId)
        };
    }

    async function confirm(trial: Trial) {
        const id = attemptId();
        requireSave(await attempts.credit({
            attemptId: id, kind: 'roost', first: !trial.retry, correct: trial.correct,
            help: work.help.includes('4.T12') ? 'together' : work.help.length ? 'requested' : 'none',
            result: trial
        }));
        if (!trial.correct) requireSave(await roost.failedTrial(id));
        else if (trial.land.length) await arrive(id, [], trial.land);
        pending = trial;
    }

    async function submit(hopper: boolean, n: number, evidence: Json): Promise<Trial> {
        if (pending) return read().pending!;
        const { seats, board, yard, finds } = read();
        if (!Number.isInteger(n) || n < 1 || (!hopper && n > 10)) throw new Error('Invalid roost choice');
        if (hopper ? seats !== 5 || !yard.includes('pier')
            : board === 0 ? work.touches.length !== 3
            : (seats !== 6 && seats !== 8) || !yard.includes('grass')) {
            throw new Error('Wait for the current count');
        }
        const base = hopper ? 5 : board === 0 ? 0 : seats as 6 | 8;
        const trial = trialFor(base, n, work);
        const action = hopper ? 'hopper' : 'rope';
        const objects = crew.map((id, i) => {
            const pad = i + 1;
            const site = sites.find(site => groups[site].includes(id));
            const place = pad <= seats ? seating(pad).padId
                : !site || !finds.includes(id) ? site ?? 'home'
                : !yard.includes(site) ? 'following'
                : pad >= 9 && seats < 8 ? 'fence' : 'line';
            return { id, place, state: { covered: seats >= 6 && pad <= 5, tick: work.touches.indexOf(pad) + 1 } };
        });
        requireSave(await attempts.recordBefore({
            attemptId: attemptId(), holder: 'boy', pendingMove: { base, action, choice: n }, answer: n,
            aid: { board, help: work.help, taps: work.taps, evidence },
            objects: [...objects, { id: action, place: 'boy', state: n }],
            earlierHelp: work.help.map(id => ({
                choiceId: id, taughtChoiceIds: [], kind: id === '4.T12' ? 'together' : 'requested'
            }))
        }));
        await confirm(trial);
        return read().pending!;
    }

    async function settle() {
        if (!pending) return;
        if (pending.correct && pending.land.some(pad => pad > read().seats)) {
            throw new Error('A reserved seat is still due');
        }
        const support = createHelpRules(work.support);
        if (pending.retry) support.repair();
        const slip = pending.cue === '4.11' || pending.cue === '4.28' ? '4.T06'
            : pending.cue === '4.27' ? '4.T03' : pending.cue === '4.41' ? '4.T07' : undefined;
        const decision = support.recordFirstOutcome({
            jobId: 'roost.count.' + pending.base, attemptId: attemptId(), correct: pending.correct,
            ...(slip ? { slipKey: slip, observedEvidence: pending.cue! } : {})
        });
        await update({
            counted: work.counted || pending.base === 0 && pending.correct, next: work.next + 1,
            misses: pending.correct ? 0 : work.misses + 1, touches: [], taps: [], help: [],
            support: decision.snapshot, easier: decision.offerEasierView, specific: decision.specificHint
        });
        pending = null;
    }

    // A crash can land between the before-record, result, reservation, landing(s)
    // and cleared working marks. The package makes each replay idempotent.
    const before = attempts.snapshot().savedBefore;
    if (before?.attemptId === attemptId()) {
        const { base, choice } = before.pendingMove as Pick<Trial, 'base' | 'choice'>;
        const savedTrial = trialFor(base, choice, work);
        await confirm(savedTrial);
        if (!savedTrial.correct) await settle();
    }
    if (work.yard.length !== read().yard.length) await update({ yard: read().yard });

    // Serialize complete actions too. No concurrent tap can replace the attempt while
    // the package is still writing its result or reserving the second landing.
    let tail = Promise.resolve();
    function queue<T>(action: () => Promise<T>): Promise<T> {
        const result = tail.then(action);
        tail = result.then(() => {}, () => {});
        return result;
    }

    return {
        read,
        find: gear => queue(async () => {
            const siteId = sites.find(site => groups[site].includes(gear));
            if (siteId) requireSave(await roost.recordFind({ gearlingId: gear, siteId }));
        }),
        home: site => queue(async () => {
            const { finds, yard } = read();
            if (!yard.includes(site) && groups[site].every(gear => finds.includes(gear))) {
                await update({ yard: [...yard, site] });
            }
        }),
        touch: pad => queue(async () => {
            if (pending || !Number.isInteger(pad)) return 0;
            const { board, seats, yard } = read();
            if (board === 0 ? pad < 1 || pad > 3
                : (seats !== 6 && seats !== 8) || !yard.includes('grass')
                    || (pad !== 0 && (pad < 6 || pad > seats + 2))) return 0;
            const repeat = work.touches.includes(pad);
            await update({
                taps: [...work.taps, pad],
                touches: repeat ? work.touches : [...work.touches, pad]
            });
            return repeat ? 0 : work.touches.length;
        }),
        hint: id => queue(async () => {
            if (!pending) await update({ help: [...work.help, id], easier: false });
        }),
        pull: (n, evidence = null) => queue(() => submit(false, n, evidence)),
        hopper: (n, evidence = null) => queue(() => submit(true, n, evidence)),
        seat: pad => queue(async () => {
            const { seats, yard } = read();
            if (pad <= seats) return;
            if (pad !== seats + 1 || (pad <= 5 ? !work.counted || !yard.includes('roof')
                : !pending?.correct || !pending.land.includes(pad))) throw new Error('Cannot seat this Gearling');
            await arrive('roost.seat.' + pad, [pad], pad === 4 ? [5] : []);
        }),
        settle: () => queue(settle),
        chime: () => queue(async () => {
            const { seats, bellRung } = read();
            if (seats !== 10 || bellRung) return false;
            requireSave(await moves.begin({
                moveId: chimeId, resource: 'chime', objectId: 'roost.bell', from: 'pad.10', to: 'heard', amount: 1
            }));
            if (!await moves.finish(chimeId)) throw new Error('Chime did not commit');
            return true;
        }),
        quit: () => queue(async () => {
            const result = await roost.quit();
            requireSave(result);
            if (result.returned.length) await update({ yard: read().yard });
            return result.returned.map(find => find.gearlingId as Gear);
        }),
        walkAway() { roost.walkAway(); }
    };
}
