import { describe, expect, it } from 'vitest';
import { readLessonSection, SAVE_SECTION } from '../../packages/gearling-lessons/src/index.ts';
import { openKeeper, type SaveKeeper } from '../../src/core/keeper.ts';
import { memoryStore, type SaveData, type SaveStore } from '../../src/core/save.ts';
import { lessonSession } from '../../src/parts/part.ts';
import { crew, groups, openLesson, type Lesson, type Site } from '../../src/parts/roost/lesson.ts';

const sites: Site[] = ['roof', 'pier', 'grass'];
const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const rules = (save: SaveKeeper) => readLessonSection(save.section(SAVE_SECTION)).state;
const reload = async (store: SaveStore) => openLesson(await openKeeper(store));

async function rescue(lesson: Lesson, site: Site) {
    for (const id of groups[site]) await lesson.find(id);
    await lesson.home(site);
}

async function opening(lesson: Lesson) {
    for (const pad of [1, 2, 3]) await lesson.touch(pad);
    await lesson.pull(3);
    await lesson.settle();
}

async function prepare(save: SaveKeeper, seats: 5 | 6 | 8) {
    const lesson = await openLesson(save);
    await opening(lesson);
    for (const site of sites) await rescue(lesson, site);
    await lesson.seat(4);
    await lesson.seat(5);
    if (seats >= 6) {
        await lesson.hopper(6);
        await lesson.seat(6);
        await lesson.settle();
    }
    if (seats === 8) {
        await lesson.pull(8);
        await lesson.seat(7);
        await lesson.seat(8);
        await lesson.settle();
    }
    return lesson;
}

describe('count home', () => {
    it.each(orders)('allows any search order and distinct touch order %i %i %i', async (i, j, k) => {
        const keeper = await openKeeper(memoryStore());
        const lesson = await openLesson(keeper);
        const order = [i, j, k].map(index => sites[index]!);
        for (const site of order) await rescue(lesson, site);
        expect(lesson.read()).toMatchObject({ seats: 3, board: 0, yard: order });
        await expect(lesson.seat(4)).rejects.toThrow();
        expect(await lesson.touch(i + 1)).toBe(1);
        expect(await lesson.touch(i + 1)).toBe(0);
        await expect(lesson.pull(3)).rejects.toThrow();
        expect(await lesson.touch(j + 1)).toBe(2);
        expect(await lesson.touch(k + 1)).toBe(3);
        expect(await lesson.pull(3)).toMatchObject({ correct: true, cue: null, land: [] });
        expect(lesson.read().board).toBe(0);
        await lesson.settle();
        expect(lesson.read().board).toBe(3);

        await expect(lesson.seat(5)).rejects.toThrow();
        await lesson.seat(4);
        expect(lesson.read()).toMatchObject({ seats: 4, board: 4 });
        await lesson.seat(5);
        expect(lesson.read().board).toBe(5);
        expect(await lesson.hopper(6)).toMatchObject({ correct: true, land: [6] });
        await lesson.seat(6);
        await lesson.settle();
        expect(lesson.read()).toMatchObject({ board: 5, seats: 6 });
        for (const n of [8, 10]) {
            expect(await lesson.pull(n)).toMatchObject({ correct: true, land: [n - 1, n], cue: '4.37' });
            await lesson.seat(n - 1);
            await expect(lesson.settle()).rejects.toThrow();
            expect(await lesson.chime()).toBe(false);
            await lesson.seat(n);
            await lesson.settle();
            expect(lesson.read().board).toBe(n);
        }
        expect(await Promise.all([lesson.chime(), lesson.chime()])).toEqual([true, false]);
        expect(rules(keeper).roost?.seats.map(s => s.gearlingId)).toEqual(crew);
        expect(rules(keeper).attempts?.results.map(result => result.point)).toEqual([0, 0, 0, 0]);
        expect(rules(keeper).attempts?.total).toBe(0);
        expect(rules(keeper).moves?.totals.chime).toBe(1);
    });

    it('never promotes a partial group or replays a find during the same search', async () => {
        const store = memoryStore();
        const lesson = await reload(store);
        await lesson.find('crawler');
        await lesson.home('roof');
        await lesson.find('crawler');
        expect(lesson.read()).toMatchObject({ finds: ['crawler'], yard: [] });
        await rescue(lesson, 'roof');
        await rescue(lesson, 'roof');
        lesson.walkAway();
        expect((await reload(store)).read()).toMatchObject({ finds: ['crawler', 'flyer'], yard: ['roof'] });
    });

    it('respects every opening bell, excess evidence, and retry on the same three', async () => {
        const lesson = await reload(memoryStore());
        for (const excess of [false, true]) {
            for (const n of [1, 2, 4, 5, 6, 7, 8, 9, 10]) {
                for (const pad of excess ? [2, 2, 3, 1] : [2, 3, 1]) await lesson.touch(pad);
                expect(await lesson.pull(n)).toMatchObject({
                    correct: false, choice: n, land: [], hollow: 0, cue: excess && n > 3 ? '4.11' : null
                });
                expect(lesson.read()).toMatchObject({ touches: [2, 3, 1], excess, board: 0 });
                await lesson.settle();
                expect(lesson.read()).toMatchObject({ touches: [], excess: false, seats: 3, board: 0 });
            }
        }
        await opening(lesson);
        expect(lesson.read()).toMatchObject({ misses: 0, board: 3 });
    });

    it('saves an actual bump, skip or no-pad count, retaining five and clearing help on retry', async () => {
        const keeper = await openKeeper(memoryStore());
        const lesson = await prepare(keeper, 5);
        await lesson.hint('4.T01');
        for (const [choice, cue] of [[1, '4.27'], [7, '4.28'], [11, '4.29']] as const) {
            expect(await lesson.hopper(choice)).toMatchObject({ correct: false, land: [], cue });
            await expect(lesson.seat(6)).rejects.toThrow();
            await lesson.settle();
            expect(lesson.read()).toMatchObject({ seats: 5, board: 5, help: [] });
        }
        expect(rules(keeper).attempts?.history?.[1]?.earlierHelp[0]?.choiceId).toBe('4.T01');
        expect(rules(keeper).attempts?.history?.[2]?.earlierHelp).toEqual([]);
        expect(await lesson.hopper(6)).toMatchObject({ correct: true, retry: true, land: [6] });
    });

    it.each([6, 8] as const)('compares every bell with %i seated and only two in line', async base => {
        for (let n = 1; n <= 10; n++) {
            const store = memoryStore();
            const keeper = await openKeeper(store);
            const lesson = await prepare(keeper, base);
            const trial = await lesson.pull(n);
            const exact = n === base + 2;
            const land = n <= base ? [] : n === base + 1 ? [base + 1] : [base + 1, base + 2];
            const cue = n <= base ? '4.40' : n === base + 1 ? '4.38' : exact ? '4.37' : '4.39';
            expect(trial).toMatchObject({ land, hollow: base === 6 && n > 8 ? n - 8 : 0, cue, correct: exact });
            expect(await lesson.chime()).toBe(false);
            expect(rules(keeper).roost?.seats.length).toBe(base);
            if (exact) {
                for (const pad of land) await lesson.seat(pad);
            } else {
                await expect(lesson.seat(base + 1)).rejects.toThrow();
                expect(rules(keeper).roost?.reservations).toEqual([]);
                expect((await reload(store)).read()).toMatchObject({ seats: base, pending: null, bellRung: false });
                continue;
            }
            await lesson.settle();
            expect(lesson.read()).toMatchObject({ seats: n, board: n });
        }
    });

    it('only uses counted-home feedback with object evidence, and recovery replaces first-try praise', async () => {
        const lesson = await prepare(await openKeeper(memoryStore()), 6);
        for (const pad of [0, 6, 7]) await lesson.touch(pad);
        expect((await lesson.pull(6)).cue).toBe('4.40');
        await lesson.settle();
        for (let round = 1; round <= 2; round++) {
            for (const pad of [0, 6]) await lesson.touch(pad);
            expect((await lesson.pull(6)).cue).toBe('4.41');
            await lesson.settle();
            expect(lesson.read().specific).toBe(round === 2 ? '4.T07' : null);
        }
        expect((await lesson.pull(8)).cue).toBe('4.43');
    });
});

describe('interruptions', () => {
    it('queues the runner’s Quit behind the lesson’s first find during a save retry', async () => {
        const store = memoryStore();
        let failOnce = true;
        const keeper = await openKeeper({
            ...store,
            async write(data, expected) {
                if (failOnce && readLessonSection(data.sections[SAVE_SECTION]).kind === 'roost-find') {
                    failOnce = false;
                    throw new Error('storage full');
                }
                return store.write(data, expected);
            }
        });
        const lesson = await openLesson(keeper);
        const blocked = new Promise<void>(resolve => {
            const off = keeper.onHealth(state => { if (state.retry) { off(); resolve(); } });
        });
        const finding = lesson.find('crawler');
        await blocked;
        // The runner requests Quit through its session before the local listener runs.
        const quitting = lessonSession(keeper).roost.quit();
        expect(await keeper.retryWrite()).toBe(true);
        await finding;
        expect((await quitting).returned).toEqual([{ gearlingId: 'crawler', siteId: 'roof' }]);
        expect(lesson.read().finds).toEqual([]);
        expect(await lesson.quit()).toEqual([]);
        expect((await reload(store)).read()).toMatchObject({ seats: 3, finds: [], yard: [] });
    });

    it('keeps a reserved flyer through quit at four, sends other finds back and preserves the legacy section', async () => {
        const store = memoryStore();
        const keeper = await openKeeper(store);
        await keeper.setSection('roost', { old: true });
        const lesson = await openLesson(keeper);
        for (const site of sites) await rescue(lesson, site);
        await lesson.touch(3);
        await lesson.touch(1);
        const resumed = await reload(store);
        expect(resumed.read().touches).toEqual([3, 1]);
        await resumed.touch(2);
        await resumed.pull(3);
        await resumed.settle();
        await resumed.seat(4);
        const again = await openKeeper(store);
        expect(rules(again).roost?.reservations).toEqual([{ gearlingId: 'flyer', padId: 'pad.05' }]);
        const atFour = await openLesson(again);
        expect(await atFour.quit()).toEqual(crew.slice(5));
        expect(atFour.read()).toMatchObject({ seats: 4, board: 4, yard: ['roof'], finds: ['crawler', 'flyer'] });
        const reopened = await openKeeper(store);
        const atFive = await openLesson(reopened);
        await atFive.seat(5);
        await atFive.seat(5);
        expect(rules(reopened).roost?.reservations).toEqual([]);
        expect(atFive.read()).toMatchObject({ seats: 5, board: 5 });
        expect(reopened.section('roost')).toEqual({ old: true });
        await expect(atFive.hopper(6)).rejects.toThrow();
    });

    it('reopens every checkpoint during a pair, never doubling an attempt, landing or chime', async () => {
        const keeper = await openKeeper(memoryStore());
        const lesson = await prepare(keeper, 8);
        const snapshots: SaveData[] = [];
        keeper.onChange(data => snapshots.push(data));
        const trial = await lesson.pull(10, { position: [1, 2, 3] });
        await lesson.seat(9);
        await lesson.seat(10);
        await lesson.chime();
        await lesson.settle();
        expect(snapshots.map(s => readLessonSection(s.sections[SAVE_SECTION]).kind)).toEqual([
            'record-before', 'attempt-result', 'roost-arrival', 'roost-arrival', 'roost-arrival',
            'pending-move', 'move-finished', 'move-finished'
        ]);
        const before = readLessonSection(snapshots[0]!.sections[SAVE_SECTION]).state.attempts;
        expect(before?.savedBefore).toMatchObject({
            holder: 'boy', answer: 10, pendingMove: { base: 8, action: 'rope', choice: 10 },
            aid: { evidence: { position: [1, 2, 3] } }
        });
        expect(before?.results).toHaveLength(3);
        for (const [index, snapshot] of snapshots.entries()) {
            const reopened = await openKeeper(memoryStore(undefined, snapshot));
            const resumed = await openLesson(reopened);
            expect(resumed.read().pending).toEqual(index === snapshots.length - 1 ? null : trial);
            expect(resumed.read().seats).toBe(index < 3 ? 8 : index === 3 ? 9 : 10);
            for (const pad of resumed.read().pending?.land ?? []) await resumed.seat(pad);
            expect(await resumed.chime()).toBe(index < 6);
            await resumed.settle();
            expect(rules(reopened).attempts?.results).toHaveLength(4);
            expect(rules(reopened).roost?.seats.map(s => s.gearlingId)).toEqual(crew);
            expect(rules(reopened).roost?.reservations).toHaveLength(0);
            expect(rules(reopened).moves?.totals.chime).toBe(1);
            expect(resumed.read()).toMatchObject({ seats: 10, board: 10, pending: null, bellRung: true });
        }
    });

    it('keeps a pair in transfer on quit, without taking the watchers too', async () => {
        const store = memoryStore();
        const lesson = await prepare(await openKeeper(store), 6);
        await lesson.pull(8);
        await lesson.seat(7);
        expect(await lesson.quit()).toEqual(['grabber', 'paddleboat']);
        const resumed = await reload(store);
        await resumed.seat(8);
        await resumed.settle();
        expect(resumed.read().seats).toBe(8);
        await expect(resumed.pull(10)).rejects.toThrow();
        await rescue(resumed, 'grass');
        expect((await resumed.pull(10)).correct).toBe(true);
    });

    it('resumes misses without trial seats or stale help, once for every possible interruption', async () => {
        const keeper = await openKeeper(memoryStore());
        const lesson = await prepare(keeper, 6);
        await lesson.hint('4.T01');
        const snapshots: SaveData[] = [];
        keeper.onChange(data => snapshots.push(data));
        await lesson.pull(10);
        await lesson.settle();
        expect(snapshots).toHaveLength(4);
        for (const snapshot of snapshots) {
            const reopened = await openKeeper(memoryStore(undefined, snapshot));
            expect((await openLesson(reopened)).read()).toMatchObject({
                seats: 6, board: 5, misses: 1, help: [], pending: null, bellRung: false
            });
            expect(rules(reopened).roost?.failedTrialIds).toHaveLength(1);
            expect(rules(reopened).roost?.reservations).toEqual([]);
        }
    });

    it('waits on exactly the rejected checkpoint and ignores a second pull until settlement', async () => {
        const store = memoryStore();
        let fail = false;
        let failed = () => {};
        const blocked = new Promise<void>(resolve => { failed = resolve; });
        const keeper = await openKeeper({
            ...store,
            async write(data, expected) {
                if (fail) throw new Error('storage full');
                return store.write(data, expected);
            }
        });
        const lesson = await prepare(keeper, 6);
        keeper.onHealth(state => { if (state.retry) failed(); });
        fail = true;
        const pulls = Promise.all([lesson.pull(8), lesson.pull(9)]);
        await blocked;
        expect(lesson.read()).toMatchObject({ seats: 6, pending: null });
        expect(rules(keeper).attempts?.history).toHaveLength(2);
        expect(await keeper.retryWrite()).toBe(true);
        expect(keeper.health().retry).toBe(true);
        fail = false;
        expect(await keeper.retryWrite()).toBe(true);
        const [first, second] = await pulls;
        expect(first.choice).toBe(8);
        expect(second).toEqual(first);
        expect(rules(keeper).attempts?.history).toHaveLength(3);
        expect(rules(keeper).roost?.reservations.map(s => s.gearlingId)).toEqual(['digger', 'tractor']);
        expect(keeper.health().state).toBe('ok');
    });
});
