import { describe, expect, it } from 'vitest';
import { createLessonSave, readLessonSection } from '../../packages/gearling-lessons/src/index.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { memoryStore, type SaveStore } from '../../src/core/save.ts';
import { openMill } from '../../src/parts/mill-1/checkpoint.ts';
import { advanceMill, isTimed, newMill, pointFor, type MillAction, type MillState } from '../../src/parts/mill-1/lesson.ts';
import dialogue from '../../src/parts/mill-1/dialogue.json';

type Strategy = { wrongWood?: number[]; wrongLoad?: number[]; accept?: boolean };
const words = new Set(dialogue.lines.map(l => l.id));
const marked = (n: number, misses?: number[]) => misses?.includes(n) ?? false;

function solve(s: MillState, plan: Strategy = {}): MillAction {
    const type = s.phase;
    if (s.lines.length || isTimed(type)) return { type: 'next' };
    const wrongWood = !s.tries && marked(s.job, plan.wrongWood);
    const wrongLoad = !s.tries && marked(s.sum, plan.wrongLoad);
    switch (type) {
        case 'guess': return { type, value: 0 };
        case 'align': return { type, index: s.starts[0] ? 0 : 1, value: 0 };
        case 'hook':
            if (s.oldPeg) return { type: 'clearPeg' };
            if (s.cloth) return { type: 'liftCloth' };
            if (s.bend) return { type: 'straighten' };
            return { type, value: 0 };
        case 'stretch': return { type, value: s.target };
        case 'pinch': return s.sag ? { type: 'tighten' } : { type, value: s.target };
        case 'rack': return { type, value: s.rack.indexOf(s.target + (wrongWood ? -5 : 0)) };
        case 'block': case 'groove': return { type, value: 0 };
        case 'brake': return s.rings.length === s.dark + s.pale - Number(wrongLoad)
            ? { type: 'pull' } : { type, value: s.rings.length };
        case 'woodOffer': case 'sumOffer': return { type, value: Number(plan.accept ?? false) };
        default: return { type };
    }
}

async function walk(start: MillState, until: (s: MillState) => boolean, plan: Strategy = {},
    advance: (s: MillState, a: MillAction) => Promise<MillState> = advanceMill) {
    let state = start;
    const trail: MillState[] = [];
    for (let i = 0; i < 800; i++) {
        trail.push(state);
        for (const id of state.lines) expect(words.has(id), id).toBe(true);
        if (until(state)) return { state, trail };
        const action = solve(state, plan);
        const next = await advance(state, action);
        if (next === state) throw new Error('Stuck ' + state.phase + ' ' + state.job + ': ' + JSON.stringify(action));
        state = next;
    }
    throw new Error('visit did not reach destination');
}

const done = (s: MillState) => s.phase === 'done';
const at = (phase: MillState['phase'], job = 0) => (s: MillState) => s.phase === phase && s.job === job && !s.lines.length;
async function reach(phase: MillState['phase'], job = 0) {
    return (await walk(newMill(41), at(phase, job))).state;
}

describe('Mara’s first visit through the child action path', () => {
    it('requires a prediction, the stone and two actual contacts, then both rope actions and separate cargo trips', async () => {
        const guess = await reach('guess');
        expect(await advanceMill(guess, { type: 'stone' })).toBe(guess);
        const other = await advanceMill(guess, { type: 'guess', value: 1 });
        expect(other.lines[0]).toBe('6.12');
        const { state, trail } = await walk(other, at('ladder'));
        expect(trail.some(s => s.lines[0] === '6.20')).toBe(true);
        expect(trail.some(s => s.phase === 'align' && !s.starts[0] && s.starts[1] > 0)).toBe(true);
        expect(trail.some(s => s.phase === 'workers' && s.workers === 1)).toBe(true);
        expect(state).toMatchObject({ tied: true, taken: true, workers: 2 });
        const take = await reach('take');
        expect((await advanceMill(take, { type: 'ladder' })).lines).toEqual(['6.26']);
        expect((await advanceMill(take, { type: 'pull' })).lines).toEqual(['6.74']);
    });

    it('can replay the stone demonstration from a later rack without replacing the job', async () => {
        const bench = await reach('send', 3);
        const replay = await advanceMill(bench, { type: 'replay' });
        const { state, trail } = await walk(replay, at('send', 3));
        expect(state.rack).toEqual(bench.rack);
        expect(state.choice).toBe(bench.choice);
        expect(state.peg).toBe(bench.peg);
        expect(state.predictions).toBe(2);
        expect(trail.some(s => s.lines.includes('6.rope'))).toBe(false);
    });

    it('uses all six fixed gaps, their exact racks, seven rotor braces, five separate loads and all seven strokes', async () => {
        const { trail, state } = await walk(newMill(41), done);
        const joints = trail.filter(s => s.phase === 'rack' && !s.lines.length);
        expect(joints.map(s => [s.target, Math.min(...s.rack), Math.max(...s.rack)])).toEqual([
            [100, 90, 115], [90, 85, 110], [85, 65, 90], [80, 70, 95], [95, 90, 115], [105, 85, 110],
        ]);
        for (const joint of joints) {
            expect(new Set(joint.rack).size).toBe(6);
            expect(joint.rack.every(n => n % 5 === 0)).toBe(true);
        }
        expect(trail.filter(s => s.phase === 'lift')).toHaveLength(3);
        expect(trail.filter(s => s.phase === 'climb')).toHaveLength(14);
        expect(trail.filter(s => s.phase === 'slide')).toHaveLength(6);
        expect(trail.filter(s => s.phase === 'result' && !s.lines.length).map(s => [s.dark, s.pale, s.lit]))
            .toEqual([[4, 3, 7], [2, 3, 5], [5, 2, 7], [3, 3, 6], [5, 3, 8]]);
        expect(trail.filter(s => s.phase === 'clock' && !s.lines.length).map(s => s.strokes)).toEqual([0, 1, 2, 3, 4, 5, 6]);
        expect(trail.find(s => s.strokes === 7)?.lines).toEqual(['6.87', '6.88', '6.89', '6.89a', '6.90']);
        expect(state).toMatchObject({ bars: 3, braces: 3, strokes: 7, branch: true, beads: 10,
            measured: { passed: true }, added: { passed: true } });
        expect(state.wood).toHaveLength(5);
        expect(state.sums).toHaveLength(5);
    });

    it('keeps sag, cloth edge, detour, old peg and off-stop evidence without snapping', async () => {
        const guide = await reach('pinch');
        expect(await advanceMill(guide, { type: 'pinch' })).toBe(guide);
        const tight = await advanceMill(guide, { type: 'tighten' });
        expect(tight).toMatchObject({ surplus: 5, sag: 0, lines: ['6.31'] });
        for (const [job, expected] of [[2, 90], [3, 90], [4, 105], [5, 95]]) {
            let s = await reach('hook', job);
            s = await advanceMill(s, { type: 'hook', value: 0 });
            s = await advanceMill(s, { type: 'stretch', value: s.target });
            s = await advanceMill(s, { type: 'pinch', value: s.target });
            expect(s.peg, s.kind).toBe(expected);
        }
        let bench = await reach('block', 1);
        bench = await advanceMill(bench, { type: 'block', value: 1.6 });
        expect(bench.offset).toBe(1.6);
        const lucky = await advanceMill(bench, { type: 'send' });
        expect(lucky.lucky).toBe(true);
        expect(lucky.wood[0].independentFirstSuccess).toBe(false);
        const repeat = (await walk(lucky, at('hook', 1))).state;
        expect(repeat.bars).toBe(1);
        expect((await walk(repeat, at('hook', 2))).state.bars).toBe(1);
    });

    it('does not add a bend before the post or say still short when the previous miss was long', async () => {
        let s = await reach('hook', 4);
        s = await advanceMill(s, {type:'hook',value:0});
        s = await advanceMill(s, {type:'stretch',value:95});
        expect((await advanceMill(s, {type:'pinch',value:35})).peg).toBe(35);
        const bench = await reach('rack', 4);
        const long = await advanceMill(bench, {type:'rack',value:bench.rack.indexOf(100)});
        const retry = (await walk(long, at('rack',4))).state;
        const short = await advanceMill(retry, {type:'rack',value:retry.rack.indexOf(90)});
        const verdict = (await walk(short, t => t.phase === 'inspect')).state;
        expect(verdict.lines).toEqual(['6.48','6.49','6.50']);
    });

    it('points at the work, leaving the peg, selection and count to the child', async () => {
        const hook = await reach('hook', 2);
        expect(pointFor({...hook,hint:'6.T39'})).toBe('oldPeg');
        expect(pointFor({...hook,hint:'6.T39',oldPeg:false})).toBe('bolt1');
        const rack = await reach('rack', 3);
        expect(pointFor({...rack,hint:'6.T13'})).toBe('stop');
        const brake = await reach('brake', 5);
        expect(pointFor({...brake,hint:'6.T46',touches:[1,0,1]})).toBe('brace2');
        expect(pointFor({...brake,hint:'6.T46',touches:[0,1,2,3,4,5,6]})).toBeNull();
    });

    it('speaks bench comparisons in the example only, and never promises an inaccurate mark will fit', async () => {
        const rack = await reach('rack');
        for (const [cm, expected] of [[95, '6.41'], [105, '6.40']] as const) {
            const piece = await advanceMill(rack, { type: 'rack', value: rack.rack.indexOf(cm) });
            const laid = (await walk(piece, s => s.phase === 'send')).state;
            expect(laid.lines).toEqual(['6.39', expected, '6.42']);
        }
        let s = await reach('pinch');
        s = await advanceMill(s, { type: 'tighten' });
        s = await advanceMill(s, { type: 'next' });
        s = await advanceMill(s, { type: 'pinch', value: 95 });
        const marked = (await walk(s, at('rack'))).state;
        const chosen = await advanceMill(marked, { type: 'rack', value: marked.rack.indexOf(95) });
        expect((await walk(chosen, t => t.phase === 'send')).state.lines).toEqual(['6.39', '6.43', '6.46']);
    });

    it('keeps later misses, matches observed causes and allows count-on or counting all', async () => {
        for (const [cm, short] of [[90, true], [100, false]] as const) {
            let state = await reach('hook', 4);
            for (let i = 0; i < 2; i++) {
                state = await advanceMill(state, { type: 'straighten' });
                state = await advanceMill(state, { type: 'hook', value: 0 });
                state = await advanceMill(state, { type: 'stretch', value: cm });
                state = await advanceMill(state, { type: 'pinch', value: cm });
                state = (await walk(state, at('rack', 4))).state;
                state = await advanceMill(state, { type: 'rack', value: state.rack.indexOf(cm) });
                const outcome = (await walk(state, t => t.phase === 'inspect')).state;
                if (i === 1) expect(outcome.lines).toEqual(short ? ['6.51', '6.52'] : ['6.58', '6.60']);
                state = (await walk(outcome, at('hook', 4))).state;
            }
        }
        const brake = await reach('brake', 5);
        for (const indices of [[], [4, 5, 6]]) {
            let state = brake;
            for (const value of indices) state = await advanceMill(state, { type: 'count', value });
            for (const value of [0, 1, 2]) state = await advanceMill(state, { type: 'brake', value });
            state = await advanceMill(state, { type: 'pull' });
            state = (await walk(state, at('recount', 5))).state;
            expect((await advanceMill(state, { type: 'help' })).lines).toEqual(indices.length ? ['6.82'] : ['6.T41']);
        }
    });

    it('does not tell on solo choices, keeps the same wood after a slip, and retries the same joint', async () => {
        const rack = await reach('rack', 4);
        const wrong = await advanceMill(rack, { type: 'rack', value: rack.rack.indexOf(90) });
        const sent = (await walk(wrong, at('swing', 4))).state;
        expect(sent.miss).toBeNull();
        const slip = await advanceMill(sent, { type: 'slip' });
        expect(slip).toMatchObject({ phase: 'raise', choice: sent.choice, tries: 1, slip: true });
        const { state, trail } = await walk(slip, at('hook', 4));
        expect(trail.find(s => s.phase === 'inspect')?.lines).toEqual(['6.48', '6.49', '6.50']);
        expect(state.rack).toEqual(rack.rack);
        expect(state.wood).toHaveLength(4);
        expect(state.wood[3].independentFirstSuccess).toBe(false);
        expect(state.helped).toEqual([]);
        const long = await advanceMill(rack, { type: 'rack', value: rack.rack.indexOf(100) });
        const miss = (await walk(long, s => s.phase === 'inspect')).state;
        expect(miss.lines).toEqual(['6.56', '6.57', '6.50']);
        expect(miss.cause).toBeNull();
    });

    it('offers all 46 help steps on observed tasks, one press at a time, with a cause only when supported', async () => {
        const spoken = new Set<string>();
        async function askFrom(start: MillState) {
            let state = start;
            for (let i = 0; i < 8; ++i) {
                state = await advanceMill(state, { type: 'help' });
                expect(state.lines).toHaveLength(1);
                const id = state.lines[0];
                expect(words.has(id), id).toBe(true);
                spoken.add(id);
                state = await advanceMill(state, { type: 'next' });
            }
        }
        await askFrom(await reach('stub'));
        await askFrom(await reach('pinch'));
        await askFrom(await reach('rack'));
        await askFrom(await reach('hook', 2));
        await askFrom(await reach('rack', 1));
        await askFrom(await reach('hook', 5));
        await askFrom(await reach('brake', 5));

        // Commit a real piece at the rack and go through the full lift or
        // insertion. Vary just the observed act that produced the mismatch.
        for (const [cause, job, delta, prompt] of [
            ['reach', 5, -10, '6.52'], ['stub', 0, -5, '6.53'], ['offset', 1, -5, '6.54'],
            ['unused', 1, -5, '6.55'], ['slack', 3, 10, '6.59'], ['past', 4, 5, '6.60'],
            ['post', 4, 10, '6.61'], ['oldPeg', 2, 5, '6.peg'],
        ] as const) {
            let s = await reach(job ? 'hook' : 'stub', job);
            if (cause === 'past') s = await advanceMill(s, { type: 'straighten' });
            s = await advanceMill(s, { type: 'hook', value: cause === 'stub' ? 5 : 0 });
            s = (await walk(s, at('stretch', job))).state;
            s = await advanceMill(s, { type: 'stretch', value: s.target + (cause === 'past' ? delta : 0) });
            if (cause !== 'slack' && cause !== 'past') s = (await walk(s, at('rack', job))).state;
            else {
                s = await advanceMill(s, { type: 'pinch' });
                s = (await walk(s, at('rack', job))).state;
            }
            s = await advanceMill(s, { type: 'rack', value: s.rack.indexOf(s.target + delta) });
            if (cause === 'offset') s = await advanceMill(s, { type: 'block', value: 5 });
            if (cause === 'unused') s = await advanceMill(s, { type: 'send' });
            const { state, trail } = await walk(s, at('inspect', job));
            expect(state.cause, cause).toBe(cause);
            expect(trail.some(t => t.lines.includes(prompt))).toBe(false);
            const requested = await advanceMill(state, { type: 'help' });
            expect(requested.lines).toEqual([prompt]);
            await askFrom(state);
        }
        expect([...spoken].filter(id => id.startsWith('6.T')).sort())
            .toEqual(Array.from({ length: 46 }, (_, i) => '6.T' + String(i + 1).padStart(2, '0')));
    });

    it('reveals no number at pull, leaves short and excess settings distinct, and requires a fresh count', async () => {
        const load = await reach('brake', 5);
        for (const count of [0, 6, 8, 10]) {
            let s = load;
            for (let i = 0; i < count; ++i) s = await advanceMill(s, { type: 'brake', value: 9 - i });
            s = await advanceMill(s, { type: 'pull' });
            expect(s).toMatchObject({ phase: 'scan', lit: 0 });
            const frozen = (await walk(s, t => t.phase === 'recount')).state;
            expect(frozen.lit).toBe(Math.min(count, 7));
            expect(frozen.passed).toBe(Math.min(count + 1, 7));
            expect(frozen.lines).toEqual([count < 7 ? '6.79' : '6.80', '6.81']);
            const again = (await walk(frozen, at('brake', 5))).state;
            expect(again).toMatchObject({ lit: 0, rings: [], tries: 1, dark: 4, pale: 3 });
        }
    });

    it('requires observed duplicate evidence and two occurrences before offering the matching hint', async () => {
        let s = await reach('brake', 5);
        for (const repeat of [false, true]) {
            for (const i of [1, 1]) s = await advanceMill(s, { type: 'count', value: i });
            s = await advanceMill(s, { type: 'pull' });
            s = (await walk(s, t => t.phase === 'recount')).state;
            expect(s.lines.includes('6.once')).toBe(repeat);
            s = (await walk(s, at('brake', 5))).state;
        }
        expect(s.sums).toHaveLength(1);
        expect(s.help.consecutiveMissedJobs).toBe(1);
    });

    it('offers the easier view after consecutive failed jobs and keeps hints out of independent credit', async () => {
        const first = await reach('hook', 1);
        const helped = await advanceMill(first, { type: 'help' });
        expect(helped.lines).toEqual(['6.T34']);
        const graded = (await walk(helped, at('hook', 2))).state;
        expect(graded.wood[0].independentFirstSuccess).toBe(false);
        const misses = (await walk(first, s => s.offerEasier && !s.lines.length, { wrongWood: [1, 2] })).state;
        expect(misses.phase).toBe('inspect');
        expect(misses.help.consecutiveMissedJobs).toBe(0);
        expect((await advanceMill(misses, { type: 'easier', value: 1 })).easier).toBe(true);
    });

    it.each([false, true])('keeps extra joints separate from the sails and follows both optional offers (accept=%s)', async accept => {
        const { state, trail } = await walk(newMill(31), done, { wrongWood: [5], wrongLoad: [4], accept });
        expect(trail.some(s => s.phase === 'woodOffer')).toBe(true);
        expect(trail.some(s => s.phase === 'sumOffer')).toBe(true);
        expect(trail.some(s => s.job === 9 && s.phase === 'hook' && s.kind === 'cloth')).toBe(accept);
        expect(trail.some(s => s.sum === 6 && s.phase === 'brake' && s.dark === 5 && s.pale === 3)).toBe(accept);
        expect(state.sums).toHaveLength(5);
        expect(state.wood).toHaveLength(5);
        expect(state.braces).toBe(3);
        expect(state.measured.unscoredHardestOffer?.kind).toBe('cloth');
        expect(state.added.unscoredHardestOffer?.kind).toBe('5+3');
    });

    it('checks after each extra including job eight and the sixth sum', async () => {
        const { state, trail } = await walk(newMill(17), done, { wrongWood: [1, 2, 3, 4], wrongLoad: [0, 4] });
        const extras = trail.filter(s => s.job > 5 && s.phase === 'rack');
        expect(extras.map(s => [s.kind, s.target, Math.min(...s.rack), Math.max(...s.rack)])).toEqual([
            ['plain', 75, 60, 85], ['oldPeg', 110, 95, 120], ['slack', 115, 100, 125],
        ]);
        expect(state.wood).toHaveLength(8);
        expect(state.sums).toHaveLength(6);
        expect(state.measured.passed).toBe(true);
        expect(state.added.passed).toBe(true);
        expect(state.added.unscoredHardestOffer?.kind).toBe('5+3');
        expect(state.added.unscoredHardestOffer?.flagForLater).toBe(true);
    });

    it('caps counted work, never requeues a failed extra and continues the story after repair', async () => {
        const { state } = await walk(newMill(29), done, { wrongWood: [1, 2, 3, 4, 5, 6, 7, 8], wrongLoad: [0, 1, 2, 3, 4, 5] });
        expect(state.wood.slice(5).map(q => q.itemId)).toEqual(['joint-1', 'joint-2', 'joint-3']);
        expect(state.measured).toMatchObject({ passed: false, unfinished: true, freshFullListNextVisit: true });
        expect(state.added).toMatchObject({ passed: false, unfinished: true, freshFullListNextVisit: true });
        expect(state.strokes).toBe(7);
    });
});

describe('mill checkpoints', () => {
    it('drops an unpulled setting and restarts an interrupted recount with the failed lamps intact', async () => {
        const keeper = await openKeeper(memoryStore());
        const brake = await reach('brake', 5);
        const picked = {...brake,rings:[2,1,0],touches:[0,1,2]};
        await keeper.setSection('mill-1',picked);
        const returned = await openMill(keeper,41,true);
        expect(returned.state).toMatchObject({rings:[],touches:[],tries:0});
        returned.close();
        const pulled = await advanceMill(picked,{type:'pull'});
        const verdict = (await walk(pulled,at('recount',5))).state;
        expect(verdict.touches).toEqual([]);
        await keeper.setSection('mill-1',await advanceMill(verdict,{type:'count',value:4}));
        const again = await openMill(keeper,41,true);
        expect(again.state).toMatchObject({phase:'recount',rings:[2,1,0],touches:[],lit:3,tries:1});
        again.close();
    });

    it('saves Send and Pull before feedback, uses independent first results only and protects other sections', async () => {
        const keeper = await openKeeper(memoryStore());
        await keeper.setSection('roost', { legacy: true });
        const history: string[] = [];
        const save = createLessonSave({
            section: name => keeper.section(name),
            setSection(name, value, options) {
                history.push(readLessonSection(value).kind);
                return keeper.setSection(name, value, options);
            },
        });
        await walk(newMill(41), done, {}, (s, a) => advanceMill(s, a, save));
        const { attempts, moves, supply } = readLessonSection(keeper.section('gearlingLessons')).state;
        expect(attempts?.total).toBe(10);
        expect(attempts?.results).toHaveLength(12);
        expect(attempts?.results[0].point).toBe(0);
        expect(history.filter(v => v === 'record-before' || v === 'attempt-result')).toEqual(
            Array(12).fill(['record-before', 'attempt-result']).flat());
        expect(moves?.totals).toMatchObject({ chime: 7, repair: 8 });
        expect(moves?.pending).toEqual([]);
        expect(supply?.beads).toHaveLength(10);
        expect(keeper.section('roost')).toEqual({ legacy: true });
    });

    it('waits through a failed write, ignores a double tap and commits the same action on Try again', async () => {
        const store = memoryStore();
        let fail = false;
        const keeper = await openKeeper({
            ...store,
            async write(data, expected) {
                if (fail && (data.sections.gearlingLessons as { kind?: string })?.kind === 'record-before') {
                    fail = false;
                    throw new Error('not stored');
                }
                await store.write(data, expected);
            },
        });
        const session = await openMill(keeper, 88, false);
        await walk(session.state, at('guess'), {}, (_, action) => session.act(action));
        fail = true;
        const original = session.act({ type: 'guess', value: 0 });
        const duplicate = session.act({ type: 'guess', value: 1 });
        expect(duplicate).toBe(original);
        await expect.poll(() => keeper.health().retry).toBe(true);
        expect(session.state.guess).toBe(-1);
        expect(keeper.section('gearlingLessons')).toBeUndefined();
        expect(await keeper.retryWrite()).toBe(true);
        expect((await original).guess).toBe(0);
        expect(keeper.health().state).toBe('ok');
        const { attempts } = readLessonSection(keeper.section('gearlingLessons')).state;
        expect(attempts?.results).toHaveLength(1);
        expect(attempts?.total).toBe(0);
        session.close();
    });

    it('recovers the same choice between record and credit, and reloads each stroke, branch and shipment exactly once', async () => {
        const store = memoryStore();
        let interrupt = true;
        const faulty: SaveStore = {
            ...store,
            async write(data, expected) {
                if (interrupt && (data.sections['mill-1'] as MillState)?.phase === 'send'
                    && (data.sections.gearlingLessons as { kind?: string })?.kind === 'attempt-result') {
                    interrupt = false;
                    throw new Error('interrupted');
                }
                await store.write(data, expected);
            },
        };
        let keeper = await openKeeper(faulty);
        let session = await openMill(keeper, 3, false);
        await walk(session.state, at('send'), {}, (_, a) => session.act(a));
        const stalled = session.act({ type: 'send' });
        await expect.poll(() => keeper.health().state).toBe('write-failed');
        expect(session.state.phase).toBe('send');
        session.close();
        await expect(stalled).rejects.toThrow();
        keeper = await openKeeper(store);
        session = await openMill(keeper, 77, true);
        expect(session.state).toMatchObject({ phase: 'basket', seed: 3, tries: 1 });
        await walk(session.state, done, {}, async (_, action) => {
            const s = await session.act(action);
            if (s.phase === 'clock' || s.phase === 'payoff' || s.phase === 'done') {
                session.close();
                keeper = await openKeeper(store);
                session = await openMill(keeper, 77, true);
                expect(session.state).toEqual(s);
            }
            return session.state;
        });
        const bank = readLessonSection(keeper.section('gearlingLessons')).state;
        expect(bank.moves?.totals.chime).toBe(7);
        expect(session.state.skills).toHaveLength(8);
        expect(session.state.skills.filter(s => s.finish).map(s => s.skill)).toEqual(['string-comparison', 'addition']);
        expect(session.state.facts).toHaveLength(5);
        expect(bank.attempts?.total).toBe(10);
        expect(bank.supply?.beads).toHaveLength(10);
        expect((await session.act({ type: 'next' })).phase).toBe('done');
        await keeper.startOver();
        await session.act({ type: 'next' });
        expect(keeper.section('mill-1')).toBeUndefined();
    });
});
