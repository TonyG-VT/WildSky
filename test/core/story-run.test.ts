// Unit tests for the story run: manifest validation against run.json and layout.json,
// play order, save-before-next, Keep playing with resumed=true after reload, Quit and resume,
// jumps, removed-part migration to nearest neighbor, CTO ready-only mode, end-of-run return to title,
// and corrupt run-section backup in SaveKeeper.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { openKeeper } from '../../src/core/keeper.ts';
import { memoryStore, newSave, type SaveStore } from '../../src/core/save.ts';
import {
    buildSaveKey,
    createStoryRun,
    makeRunSave,
    migrateRunSave,
    nearestPart,
    nextPlaceOf,
    parseRunManifest,
    renamePartIds,
    RUN_SAVE_FORMAT,
    RUN_SAVE_SECTION,
    RUN_SAVE_VERSION,
    RunSaveError,
    validateRunManifest,
    type NextPlace,
    type PartDriver,
    type RunManifest,
    type StoryRunOptions,
    type RunPartHandle,
    type RunSave
} from '../../src/core/story-run.ts';

const runJsonPath = fileURLToPath(new URL('../../content/story/run.json', import.meta.url));
const layoutJsonPath = fileURLToPath(new URL('../../art/3d/greybox/layout.json', import.meta.url));
const RUN_JSON = JSON.parse(readFileSync(runJsonPath, 'utf8')) as unknown;
const LAYOUT_JSON = JSON.parse(readFileSync(layoutJsonPath, 'utf8')) as {
    spots: Record<string, { pos: [number, number, number]; yaw: number; frame?: string }>;
};

const EXPECTED_IDS = [
    'pick', 'ferry', 'way-in', 'town', 'roost', 'bakery-1', 'mill-1', 'bakery-2', 'bea-1',
    'bridge', 'card-next-day', 'mill-2', 'bea-2', 'card-week-later', 'mill-3', 'bea-3', 'dock', 'ending'
];

interface Harness {
    readonly store: SaveStore;
    readonly started: Array<{ id: string; resumed: boolean; savedWhenStarted: RunSave | undefined }>;
    readonly stopped: string[];
    readonly titles: number[];
    readonly nextPlaces: Array<NextPlace | null>;
    readonly errors: string[];
    readonly handles: Map<string, RunPartHandle>;
    open(options?: { section?: string; ending?: StoryRunOptions['ending']; manifest?: RunManifest; includeUnready?: boolean; hasPart?: (id: string) => boolean }): Promise<ReturnType<typeof createStoryRun>>;
}

function makeHarness(store: SaveStore = memoryStore()): Harness {
    const started: Harness['started'] = [];
    const stopped: string[] = [];
    const titles: number[] = [];
    const nextPlaces: Array<NextPlace | null> = [];
    const errors: string[] = [];
    const handles = new Map<string, RunPartHandle>();

    return {
        store, started, stopped, titles, nextPlaces, errors, handles,
        async open(opts = {}) {
            const manifest = opts.manifest ?? parseRunManifest(RUN_JSON);
            const save = await openKeeper(store, {
                sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
                onError: (m) => errors.push(m)
            });
            const driver: PartDriver = {
                hasPart: opts.hasPart ?? (() => true),
                async startPart(id, handle) {
                    handles.set(id, handle);
                    const savedNow = save.section(RUN_SAVE_SECTION) as RunSave | undefined;
                    started.push({ id, resumed: handle.resumed, savedWhenStarted: savedNow });
                },
                async stopPart(id) {
                    stopped.push(id);
                },
                async toTitle() {
                    titles.push(started.length);
                },
                onNextPlace(next) {
                    nextPlaces.push(next);
                },
                onError(message) {
                    errors.push(message);
                }
            };
            return createStoryRun({
                manifest,
                includeUnready: opts.includeUnready ?? true,
                ending: opts.ending,
                section: opts.section,
                save,
                driver
            });
        }
    };
}

describe('content/story/run.json manifest', () => {
    it('validates cleanly and lists all 18 script parts in exact play order with just the opening seven playable', () => {
        const { manifest, issues } = validateRunManifest(RUN_JSON);
        expect(issues).toEqual([]);
        expect(manifest).not.toBeNull();
        expect(manifest!.parts.map((p) => p.id)).toEqual(EXPECTED_IDS);
        expect(manifest!.parts.filter((p) => p.ready).map(p => p.id)).toEqual(EXPECTED_IDS.slice(0, 7));
        const nextDay = manifest!.parts.find((p) => p.id === 'card-next-day');
        const weekLater = manifest!.parts.find((p) => p.id === 'card-week-later');
        expect(nextDay?.card).toEqual({ lineId: 'card.next-day', text: 'The next day' });
        expect(weekLater?.card).toEqual({ lineId: 'card.week-later', text: 'A week later' });
    });

    it('every non-null island spot in run.json matches an authored world-frame spot in layout.json', () => {
        const manifest = parseRunManifest(RUN_JSON);
        const withSpot = manifest.parts.filter((p) => p.spot !== null);
        expect(withSpot.length).toBeGreaterThanOrEqual(10);
        for (const part of withSpot) {
            const spot = part.spot!;
            const authored = LAYOUT_JSON.spots[spot.name];
            expect(authored, `${part.id} spot "${spot.name}" missing from layout.json`).toBeDefined();
            expect(authored!.frame).toBe('world');
            expect(spot.pos).toEqual(authored!.pos);
            expect(spot.yaw).toBe(authored!.yaw);
            expect(nextPlaceOf(part)).toEqual({
                id: part.id,
                label: part.heading,
                pos: [...authored!.pos],
                radius: spot.radius,
                yaw: authored!.yaw
            });
        }
    });

    it('rejects malformed manifests with plain error messages', () => {
        expect(validateRunManifest(null).issues).toContain('run.json must be an object');
        expect(validateRunManifest({ format: 'wrong', parts: [] }).issues.length).toBeGreaterThanOrEqual(2);
        const dup = validateRunManifest({
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'pick', heading: 'One', ready: false, spot: null },
                { id: 'pick', heading: 'Two', ready: false, spot: null }
            ]
        });
        expect(dup.manifest).toBeNull();
        expect(dup.issues.join('; ')).toMatch(/listed twice/);
    });
});

describe('story run progression and saving', () => {
    it('takes part order directly from the manifest data, never hard-coded', async () => {
        const custom: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'zeta', heading: 'Part Z', ready: true, spot: null },
                { id: 'alpha', heading: 'Part A', ready: true, spot: null },
                { id: 'middle', heading: 'Part M', ready: true, spot: null }
            ]
        };
        const h = makeHarness();
        const run = await h.open({ manifest: custom, includeUnready: false });
        await run.startNew();
        h.handles.get('zeta')!.finished();
        await run.settled();
        h.handles.get('alpha')!.finished();
        await run.settled();
        h.handles.get('middle')!.finished();
        await run.settled();

        expect(h.started.map((s) => s.id)).toEqual(['zeta', 'alpha', 'middle']);
        expect(h.titles).toHaveLength(1);
        expect(run.state().current).toBeNull();
        expect(run.state().done).toEqual(['zeta', 'alpha', 'middle']);
    });

    it('saves BEFORE starting the next part when a part finishes, and ignores duplicate finished() calls', async () => {
        const h = makeHarness();
        const run = await h.open();
        await run.startNew();
        expect(h.started[0]).toMatchObject({ id: 'pick', resumed: false });
        expect(h.started[0]!.savedWhenStarted).toMatchObject({ current: 'pick', done: [] });

        const handle = h.handles.get('pick')!;
        handle.finished();
        handle.finished(); // duplicate call must be ignored
        await run.settled();

        expect(h.started).toHaveLength(2);
        expect(h.started[1]).toMatchObject({ id: 'ferry', resumed: false });
        expect(h.started[1]!.savedWhenStarted).toMatchObject({ current: 'ferry', done: ['pick'] });
    });

    it('two finish() calls in one turn (or finished() + finish()) advance only one part (finding 1)', async () => {
        const h1 = makeHarness();
        const run1 = await h1.open();
        await run1.startNew();

        const first = run1.finish();
        const second = run1.finish();
        await first;
        await second;

        expect(h1.started.map((s) => s.id)).toEqual(['pick', 'ferry']);
        expect(run1.state().current).toBe('ferry');
        expect(run1.state().done).toEqual(['pick']);

        const h2 = makeHarness();
        const run2 = await h2.open();
        await run2.startNew();

        h2.handles.get('pick')!.finished();
        await run2.finish();

        expect(h2.started.map((s) => s.id)).toEqual(['pick', 'ferry']);
        expect(run2.state().current).toBe('ferry');
        expect(run2.state().done).toEqual(['pick']);
    });

    it('saves the next part BEFORE stop() runs on both run.finish() and handle.finished(), and calls stop() on normal finish (findings 7 & 8)', async () => {
        const store = memoryStore();
        const save = await openKeeper(store, { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
        const events: string[] = [];
        let saveDuringStop: RunSave | undefined;
        let releaseStop: (() => void) | null = null;
        const handles = new Map<string, RunPartHandle>();

        const run = createStoryRun({
            manifest: parseRunManifest(RUN_JSON),
            includeUnready: true,
            save,
            driver: {
                hasPart: () => true,
                async startPart(id, handle) {
                    handles.set(id, handle);
                    events.push(`start:${id}`);
                },
                stopPart(id) {
                    saveDuringStop = save.section(RUN_SAVE_SECTION) as RunSave | undefined;
                    events.push(`stop:${id}`);
                    if (id === 'pick') {
                        return new Promise<void>((resolve) => {
                            releaseStop = resolve;
                        });
                    }
                    return Promise.resolve();
                },
                async toTitle() {
                    events.push('title');
                }
            }
        });

        await run.startNew();
        const finishing = run.finish();
        for (let i = 0; i < 20 && releaseStop === null; i++) await Promise.resolve();
        expect(releaseStop).not.toBeNull();
        // Finding 7: save already names 'ferry' while stop('pick') is still open.
        expect(saveDuringStop).toMatchObject({ current: 'ferry', done: ['pick'] });
        const reloadedDuringStop = await openKeeper(store, { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
        expect(reloadedDuringStop.section(RUN_SAVE_SECTION)).toMatchObject({ current: 'ferry', done: ['pick'] });
        releaseStop!();
        await finishing;

        // Finding 8: normal handle.finished() also saves before stop() and calls stop() before start(next).
        saveDuringStop = undefined;
        handles.get('ferry')!.finished();
        await run.settled();
        expect(saveDuringStop).toMatchObject({ current: 'way-in', done: ['pick', 'ferry'] });
        expect(events).toEqual(['start:pick', 'stop:pick', 'start:ferry', 'stop:ferry', 'start:way-in']);
    });

    it('keeps the child on the finished part when saving fails, and allows finishing once saving recovers (finding 11)', async () => {
        const inner = memoryStore();
        let failWrite = false;
        const store: SaveStore = {
            kind: 'indexeddb',
            read: (...args) => inner.read(...args),
            async write(...args) {
                if (failWrite) throw new Error('the disk is full');
                return inner.write(...args);
            }
        };
        const errors: string[] = [];
        const started: string[] = [];
        const stopped: string[] = [];
        const handles = new Map<string, RunPartHandle>();
        const save = await openKeeper(store, {
            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
            onError: (m) => errors.push(m)
        });
        const run = createStoryRun({
            manifest: parseRunManifest(RUN_JSON),
            includeUnready: true,
            save,
            driver: {
                hasPart: () => true,
                async startPart(id, handle) {
                    handles.set(id, handle);
                    started.push(id);
                },
                async stopPart(id) {
                    stopped.push(id);
                },
                async toTitle() {},
                onError: (m) => errors.push(m)
            }
        });

        await run.startNew();
        expect(started).toEqual(['pick']);

        failWrite = true;
        handles.get('pick')!.finished();
        await run.settled();

        expect(run.state().current).toBe('pick');
        expect(started).toEqual(['pick']);
        expect(stopped).toEqual([]);
        expect(errors.some((e) => e.includes('disk is full'))).toBe(true);
        expect(save.health().state).toBe('write-failed');

        // A reload still opens pick, matching what stayed on screen.
        const reloaded = await openKeeper(inner, { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
        expect(reloaded.section(RUN_SAVE_SECTION)).toMatchObject({ current: 'pick', done: [] });

        // Once the store recovers, finishing the same handle succeeds and moves to ferry.
        failWrite = false;
        handles.get('pick')!.finished();
        await run.settled();
        expect(run.state().current).toBe('ferry');
        expect(started).toEqual(['pick', 'ferry']);
        expect(stopped).toEqual(['pick']);
    });

    it('keeps sections.run uncommitted and write-failed with retry=true across an unrelated section save until story save succeeds or Quit (S2)', async () => {
        const inner = memoryStore();
        let failWrite = false;
        const store: SaveStore = {
            kind: 'indexeddb',
            read: (...args) => inner.read(...args),
            async write(...args) {
                if (failWrite) throw new Error('the disk is full');
                return inner.write(...args);
            }
        };
        const errors: string[] = [];
        const handles = new Map<string, RunPartHandle>();
        const save = await openKeeper(store, {
            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
            onError: (m) => errors.push(m)
        });
        const run = createStoryRun({
            manifest: parseRunManifest(RUN_JSON),
            includeUnready: true,
            save,
            driver: {
                hasPart: () => true,
                async startPart(id, handle) { handles.set(id, handle); },
                async stopPart() {},
                async toTitle() {},
                onError: (m) => errors.push(m)
            }
        });

        await run.startNew();
        failWrite = true;
        handles.get('pick')!.finished();
        await run.settled();

        expect(run.state().current).toBe('pick');
        expect(run.state().saved).toBe('pick');
        expect(run.state().done).toEqual([]);
        expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });

        // Unrelated section write must not clear health or leak ferry onto disk.
        failWrite = false;
        await save.setSection('morning-evidence', { ok: true });
        expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });
        const onDisk = await openKeeper(inner, { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
        expect(onDisk.section(RUN_SAVE_SECTION)).toMatchObject({ current: 'pick', done: [] });
        expect(onDisk.section('morning-evidence')).toEqual({ ok: true });

        // Quitting clears the abandoned story save failure so the notice does not linger on the title.
        await run.quit();
        expect(run.state().current).toBeNull();
        expect(save.health().state).toBe('ok');
    });

    it('keeps a safe spot marked while a story finish save is waiting on disk (R3)', async () => {
        const inner = memoryStore();
        let hold = false;
        let heldCount = 0;
        const pending: Array<() => Promise<void>> = [];
        const store: SaveStore = {
            kind: 'indexeddb',
            read: (...args) => inner.read(...args),
            write(...args) {
                if (!hold) return inner.write(...args);
                heldCount++;
                return new Promise<void>((resolve, reject) => {
                    pending.push(() => inner.write(...args).then(resolve, reject));
                });
            }
        };
        const handles = new Map<string, RunPartHandle>();
        const save = await openKeeper(store, { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
        const run = createStoryRun({
            manifest: parseRunManifest(RUN_JSON),
            includeUnready: true,
            save,
            driver: {
                hasPart: () => true,
                async startPart(id, handle) { handles.set(id, handle); },
                async stopPart() {},
                async toTitle() {}
            }
        });

        await run.startNew();
        hold = true;
        const finishing = handles.get('pick')!.finished();
        for (let i = 0; i < 20 && heldCount === 0; i++) await Promise.resolve();
        expect(heldCount).toBe(1);

        const spot = { place: 'mill-morning', x: 1, y: 2, z: 3, yaw: 4 };
        expect(save.markSafeSpot(spot)).toBe(true);
        hold = false;
        await Promise.all(pending.splice(0).map((job) => job()));
        await finishing;
        await run.settled();

        expect(run.state().current).toBe('ferry');
        expect(save.safeSpot()).toEqual(spot);
        await save.setSection('morning-evidence', { ok: true });
        expect((await openKeeper(inner, { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } })).safeSpot()).toEqual(spot);
    });

    it('plays all 18 parts of run.json in order and returns to the title after the ending', async () => {
        const h = makeHarness();
        const run = await h.open({ includeUnready: true });
        await run.startNew();

        for (const expectedId of EXPECTED_IDS) {
            expect(run.state().current).toBe(expectedId);
            h.handles.get(expectedId)!.finished();
            await run.settled();
        }

        expect(h.started.map((s) => s.id)).toEqual(EXPECTED_IDS);
        expect(h.started.every((s) => s.resumed === false)).toBe(true);
        expect(run.state().current).toBeNull();
        expect(run.state().saved).toBeNull();
        expect(run.canContinue()).toBe(false);
        expect(run.state().done).toEqual(EXPECTED_IDS);
        expect(h.titles).toHaveLength(1);
    });

    it('in CTO mode (includeUnready=false), plays only parts marked ready and returns to title after the last ready part', async () => {
        const base = parseRunManifest(RUN_JSON);
        const partial: RunManifest = {
            ...base,
            parts: base.parts.map((p) => ({ ...p, ready: p.id === 'pick' || p.id === 'ferry' || p.id === 'way-in' }))
        };
        const h = makeHarness();
        const run = await h.open({ manifest: partial, includeUnready: false });
        expect(run.playable()).toEqual(['pick', 'ferry', 'way-in']);

        await run.startNew();
        for (const id of ['pick', 'ferry', 'way-in']) {
            expect(run.state().current).toBe(id);
            await run.finish();
        }
        expect(h.started.map((s) => s.id)).toEqual(['pick', 'ferry', 'way-in']);
        expect(run.state().current).toBeNull();
        expect(h.titles).toHaveLength(1);
    });

    it('reports a ready part with no folder via onError, does not drop it from playable(), and refuses startNew/keepPlaying (finding 4)', async () => {
        const custom: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'a', heading: 'Part A', ready: true, spot: null },
                { id: 'b', heading: 'Part B', ready: true, spot: null },
                { id: 'c', heading: 'Part C', ready: true, spot: null }
            ]
        };
        const h = makeHarness();
        const run = await h.open({
            manifest: custom,
            includeUnready: false,
            hasPart: (id) => id !== 'b'
        });

        expect(run.playable()).toEqual(['a', 'b', 'c']);
        expect(h.errors.some((e) => e.includes('"b"'))).toBe(true);
        await expect(run.startNew()).rejects.toThrow(/\bb\b/);
        expect(run.state().current).toBeNull();
        expect(h.started).toEqual([]);
        await expect(run.keepPlaying()).rejects.toThrow(/\bb\b/);
        expect(run.state().current).toBeNull();
    });

    it('refuses jump() up front while any playable part has no code, while still allowing direct jump when playable() is empty (R3)', async () => {
        const custom: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'a', heading: 'Part A', ready: true, spot: null },
                { id: 'b', heading: 'Part B', ready: true, spot: null },
                { id: 'c', heading: 'Part C', ready: true, spot: null }
            ]
        };
        const h = makeHarness();
        const run = await h.open({
            manifest: custom,
            includeUnready: false,
            hasPart: (id) => id !== 'b'
        });

        await expect(run.jump('a')).rejects.toThrow(/\bb\b/);
        expect(run.state().current).toBeNull();
        expect(h.started).toEqual([]);

        // When no parts are ready, direct jump to an existing part still works.
        const unready: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'a', heading: 'Part A', ready: false, spot: null },
                { id: 'b', heading: 'Part B', ready: false, spot: null }
            ]
        };
        const h2 = makeHarness();
        const run2 = await h2.open({
            manifest: unready,
            includeUnready: false,
            hasPart: (id) => id === 'a'
        });
        await run2.jump('a');
        expect(run2.state().current).toBe('a');
        await run2.finish();
        expect(run2.state().current).toBeNull();
        expect(h2.titles).toHaveLength(1);
    });

    it('does not latch finished() or claim success when the next playable part has no code, and advances once code registers (R3)', async () => {
        const custom: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'a', heading: 'Part A', ready: true, spot: null },
                { id: 'b', heading: 'Part B', ready: true, spot: null }
            ]
        };
        let allowB = true;
        const h = makeHarness();
        const run = await h.open({
            manifest: custom,
            includeUnready: false,
            hasPart: (id) => id === 'a' || (id === 'b' && allowB)
        });

        await run.startNew();
        expect(run.state().current).toBe('a');

        allowB = false;
        const handle = h.handles.get('a')!;
        const first = await handle.finished();
        expect(first).toBe(false);
        expect(run.state().current).toBe('a');
        expect(run.state().saved).toBe('a');
        expect(h.stopped).toEqual([]);
        expect(h.errors.some((e) => e.includes('"b"') && e.includes('no code'))).toBe(true);

        // Hook finish() also refuses rather than silently succeeding.
        await expect(run.finish()).rejects.toThrow(/no code/);
        expect(run.state().current).toBe('a');

        // Because called was not latched, retrying the same handle moves on once part b has code.
        allowB = true;
        const second = await handle.finished();
        expect(second).toBe(true);
        await run.settled();
        expect(run.state().current).toBe('b');
        expect(h.started.map((s) => s.id)).toEqual(['a', 'b']);
        expect(h.stopped).toEqual(['a']);
    });

    it('Keep playing after a reload opens the saved part with resumed=true, then continues with resumed=false', async () => {
        const h = makeHarness();
        const first = await h.open();
        await first.startNew();
        await first.finish(); // pick -> ferry
        await first.finish(); // ferry -> way-in
        expect(first.state().current).toBe('way-in');

        // Reload: fresh keeper & fresh StoryRun over the same store.
        const reloaded = await h.open();
        expect(reloaded.canContinue()).toBe(true);
        expect(reloaded.state().saved).toBe('way-in');
        expect(reloaded.state().current).toBeNull();

        await reloaded.keepPlaying();
        expect(reloaded.state().current).toBe('way-in');
        expect(reloaded.state().resumed).toBe(true);
        expect(h.started.at(-1)).toMatchObject({ id: 'way-in', resumed: true });

        // Finishing the resumed part starts the next part with resumed=false.
        await reloaded.finish();
        expect(reloaded.state().current).toBe('town');
        expect(reloaded.state().resumed).toBe(false);
        expect(h.started.at(-1)).toMatchObject({ id: 'town', resumed: false });
    });

    it('Quit stops the active part, goes to the title, keeps the save, and Keep playing comes back to the same part', async () => {
        const h = makeHarness();
        const run = await h.open();
        await run.startNew();
        await run.finish(); // pick -> ferry
        const ferryHandle = h.handles.get('ferry')!;

        await run.quit();
        expect(h.stopped).toContain('ferry');
        expect(h.titles).toHaveLength(1);
        expect(run.state().current).toBeNull();
        expect(run.canContinue()).toBe(true);
        expect(run.state().saved).toBe('ferry');

        // A stale finished() call from the stopped part must do nothing.
        ferryHandle.finished();
        await run.settled();
        expect(run.state().current).toBeNull();

        await run.keepPlaying();
        expect(run.state().current).toBe('ferry');
        expect(run.state().resumed).toBe(true);
        expect(h.started.at(-1)).toMatchObject({ id: 'ferry', resumed: true });
    });

    it('jump stops the current part, opens the target with resumed=false, preserves done, and refuses unknown parts', async () => {
        const h = makeHarness();
        const run = await h.open();
        await run.startNew();
        await run.finish(); // pick done -> ferry

        await run.jump('mill-1');
        expect(h.stopped).toContain('ferry');
        expect(run.state().current).toBe('mill-1');
        expect(run.state().resumed).toBe(false);
        expect(run.state().done).toEqual(['pick']);
        expect(run.state().nextPlace).toMatchObject({ id: 'bakery-2', pos: [-18.2, 0.03, 3.95], yaw: -90, radius: 3 });

        await expect(run.jump('no-such-part')).rejects.toThrow(/unknown part/);
        expect(run.state().current).toBe('mill-1');

        // Finishing mill-1 moves to bakery-2.
        await run.finish();
        expect(run.state().current).toBe('bakery-2');
        expect(run.state().done).toEqual(['pick', 'mill-1']);

        // Jumping back to already-finished pick and finishing it skips already-finished parts (none between pick and ferry) and lands on ferry.
        await run.jump('pick');
        expect(run.state().current).toBe('pick');
        await run.finish();
        expect(run.state().current).toBe('ferry');
    });

    it('reports the next playable part starting spot with yaw even when the open part has spot=null (finding 6)', async () => {
        const custom: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'pick', heading: 'Pick', ready: true, spot: null },
                { id: 'way-in', heading: 'Way in', ready: true, spot: { name: 'dock.gate', pos: [30, 1.027, 12.3], yaw: 180, radius: 3 } },
                { id: 'ending', heading: 'Ending', ready: true, spot: null }
            ]
        };
        const h = makeHarness();
        const run = await h.open({ manifest: custom, includeUnready: false });
        expect(run.state().nextPlace).toBeNull();

        await run.startNew();
        expect(run.state().current).toBe('pick');
        expect(run.state().nextPlace).toEqual({
            id: 'way-in',
            label: 'Way in',
            pos: [30, 1.027, 12.3],
            radius: 3,
            yaw: 180
        });

        await run.finish();
        expect(run.state().current).toBe('way-in');
        expect(run.state().nextPlace).toBeNull();
    });

    it('moves an old save naming a removed part to the nearest part still there (with or without saved order)', async () => {
        const full = parseRunManifest(RUN_JSON);
        const h = makeHarness();
        const run1 = await h.open({ manifest: full });
        await run1.startNew();
        await run1.finish(); // pick -> ferry
        await run1.finish(); // ferry -> way-in
        await run1.finish(); // way-in -> town
        await run1.quit();

        // Remove "town" from the manifest and reload.
        const withoutTown: RunManifest = {
            ...full,
            parts: full.parts.filter((p) => p.id !== 'town')
        };
        const run2 = await h.open({ manifest: withoutTown });
        expect(run2.canContinue()).toBe(true);
        expect(run2.state().saved).toBe('roost');
        await run2.keepPlaying();
        expect(run2.state().current).toBe('roost');
        expect(run2.state().resumed).toBe(true);

        // If the last part ("ending") is saved and then removed, move to the nearest surviving part ("dock").
        const savedAtEnding = makeRunSave('ending', EXPECTED_IDS.slice(0, -1), EXPECTED_IDS);
        expect(nearestPart(savedAtEnding, EXPECTED_IDS.slice(0, -1))).toBe('dock');

        // An old save WITHOUT an order field naming a removed part moves to the first unfinished part after the last done part.
        const oldNoOrder: RunSave = {
            format: RUN_SAVE_FORMAT,
            v: RUN_SAVE_VERSION,
            current: 'removed-scene',
            done: ['pick', 'ferry', 'way-in']
        };
        expect(nearestPart(oldNoOrder, withoutTown.parts.map((p) => p.id))).toBe('roost');
    });
});

describe('run save migration and corrupt-section backup', () => {
    it('migrates older save versions, refuses newer save versions, and rejects malformed data', () => {
        const migrated = migrateRunSave(
            { format: RUN_SAVE_FORMAT, v: 1, part: 'roost', completed: ['pick', 'ferry'] },
            {
                1: (old) => ({
                    format: RUN_SAVE_FORMAT,
                    current: old['part'],
                    done: old['completed']
                })
            },
            2
        );
        expect(migrated).toEqual({
            format: RUN_SAVE_FORMAT,
            v: 2,
            current: 'roost',
            done: ['pick', 'ferry']
        });

        expect(() => migrateRunSave({ format: RUN_SAVE_FORMAT, v: RUN_SAVE_VERSION + 1, current: null, done: [] }))
            .toThrow(RunSaveError);
        expect(() => migrateRunSave({ format: 'wrong', v: 1, current: null, done: [] })).toThrow(RunSaveError);
        expect(() => migrateRunSave({ format: RUN_SAVE_FORMAT, v: 1, current: 42, done: [] })).toThrow(RunSaveError);
    });

    it('migrates renamed part ids in current, done, and order via renamePartIds while keeping removal fallback intact (finding 9)', async () => {
        const order = ['pick', 'ferry', 'town', 'roost'];
        const savedAtTown: RunSave = {
            format: RUN_SAVE_FORMAT,
            v: RUN_SAVE_VERSION,
            current: 'town',
            done: ['pick', 'ferry'],
            order
        };
        // A real removal without a rename still moves forward to the nearest surviving neighbor.
        expect(nearestPart(savedAtTown, ['pick', 'ferry', 'roost'])).toBe('roost');

        // A rename migration rewrites current, done, and order so Keep playing lands on the renamed part.
        const migrations = { 1: renamePartIds({ town: 'town-square', ferry: 'dawn-ferry' }) };
        const migrated = migrateRunSave(savedAtTown, migrations, 2);
        expect(migrated).toEqual({
            format: RUN_SAVE_FORMAT,
            v: 2,
            current: 'town-square',
            done: ['pick', 'dawn-ferry'],
            order: ['pick', 'dawn-ferry', 'town-square', 'roost']
        });
        expect(nearestPart(migrated, ['pick', 'dawn-ferry', 'town-square', 'roost'])).toBe('town-square');

        // Also works when current is null or order is omitted, and rewrites renamed ids inside done.
        const finishedTown = migrateRunSave(
            { format: RUN_SAVE_FORMAT, v: 1, current: null, done: ['pick', 'town'] },
            migrations,
            2
        );
        expect(finishedTown).toEqual({
            format: RUN_SAVE_FORMAT,
            v: 2,
            current: null,
            done: ['pick', 'town-square']
        });

        // Full SaveKeeper + StoryRun reload resumes on town-square.
        const store = memoryStore(undefined, {
            ...newSave('child-rename'),
            sections: { [RUN_SAVE_SECTION]: savedAtTown as unknown as Record<string, never> }
        });
        const save = await openKeeper(store, {
            sectionReaders: {
                [RUN_SAVE_SECTION]: (raw) => migrateRunSave(raw, migrations, 2)
            }
        });
        const renamedManifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: ['pick', 'dawn-ferry', 'town-square', 'roost'].map((id) => ({
                id,
                heading: id,
                ready: true,
                spot: null
            }))
        };
        const started: string[] = [];
        const run = createStoryRun({
            manifest: renamedManifest,
            includeUnready: false,
            save,
            saveVersion: 2,
            saveMigrations: migrations,
            driver: {
                hasPart: () => true,
                async startPart(id) { started.push(id); },
                async stopPart() {},
                async toTitle() {}
            }
        });
        expect(run.state().saved).toBe('town-square');
        await run.keepPlaying();
        expect(run.state().current).toBe('town-square');
        expect(run.state().resumed).toBe(true);
        expect(started).toEqual(['town-square']);
    });

    it('backs up a corrupt sections.run via SaveKeeper repairOnOpen while keeping the rest of the save', async () => {
        const broken = { format: RUN_SAVE_FORMAT, v: 1, current: 'BAD ID!!', done: 'not-an-array' };
        const store = memoryStore(undefined, {
            ...newSave('child-7'),
            look: 'look-2',
            name: 'name-4',
            sections: {
                [RUN_SAVE_SECTION]: broken,
                practice: { count: 3 }
            }
        });
        const keeper = await openKeeper(store, { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
        expect(keeper.section(RUN_SAVE_SECTION)).toBeUndefined();
        expect(keeper.section('practice')).toEqual({ count: 3 });
        expect(keeper.current()).toMatchObject({ player: 'child-7', look: 'look-2', name: 'name-4', recovered: true });
    });
});

describe('WildSky opening through the clock', () => {
    const order = ['pick', 'ferry', 'way-in', 'town', 'roost', 'bakery-1', 'mill-1'];

    it('saves before each part opens, resumes each in place and holds the end across reloads', async () => {
        const h = makeHarness();
        const endings: RunSave[] = [];
        const ending = {
            after: 'mill-1',
            async show() { endings.push(migrateRunSave((await h.store.read() as { sections: { run: RunSave } }).sections.run)); }
        };
        const open = () => h.open({ includeUnready: false, ending });
        let run = await open();
        expect(run.playable()).toEqual(order);
        await run.startNew();
        for (const [i, id] of order.entries()) {
            const expected = makeRunSave(id, order.slice(0, i), order);
            expect(h.started.at(-1)).toEqual({ id, resumed: false, savedWhenStarted: expected });
            run = await open();
            expect(run.canContinue()).toBe(true);
            await run.keepPlaying();
            expect(h.started.at(-1)).toEqual({ id, resumed: true, savedWhenStarted: expected });
            expect(run.state().saved).toBe(id);
            await h.handles.get(id)!.finished();
        }
        const end = makeRunSave(null, order, order);
        expect(endings).toEqual([end]);
        run = await open();
        expect(run.canContinue()).toBe(true);
        await run.keepPlaying();
        expect(endings).toEqual([end, end]);
        expect(h.started).toHaveLength(order.length * 2);
        expect(h.titles).toEqual([]);
        await run.startNew();
        expect(run.state()).toMatchObject({ current: 'pick', saved: 'pick', done: [] });
        expect(h.errors).toEqual([]);
    });
});

describe('the last available story part', () => {
    it('holds a finished mill until the next part is installed, then opens it once', async () => {
        const h = makeHarness();
        const ending = { after: 'mill-1', async show() {} };
        const run = await h.open({ includeUnready: false, ending });
        await run.jump('mill-1');
        await h.handles.get('mill-1')!.finished();
        const gap = await h.open({ ending, hasPart: id => id !== 'bakery-2' });
        await gap.keepPlaying();
        expect(gap.state().current).toBeNull();
        expect(gap.state().done).toEqual(['mill-1']);
        const longer = await h.open({ ending });
        await longer.keepPlaying();
        expect(longer.state()).toMatchObject({ current: 'bakery-2', done: ['mill-1'] });
        expect(h.handles.get('bakery-2')!.continued).toBe(false);
        await h.handles.get('bakery-2')!.finished();
        expect(h.handles.get('bea-1')!.continued).toBe(true);
        expect(h.started.map(row => row.id)).toEqual(['mill-1', 'bakery-2', 'bea-1']);
    });

    it('a presenter rewind reopens each following part in order', async () => {
        const h = makeHarness();
        const run = await h.open();
        await run.startNew();
        for (const id of ['pick', 'ferry', 'way-in']) await h.handles.get(id)!.finished();
        expect(run.state().current).toBe('town');
        await run.jump('ferry', { replayFromHere: true });
        expect(run.state().done).toEqual(['pick']);
        await h.handles.get('ferry')!.finished();
        expect(run.state().current).toBe('way-in');
    });
});


it('keeps the previous ferry and two preview runs separate at one address', async () => {
    const h = makeHarness();
    const a = buildSaveKey('run',{ version:'1', copy:'test', commit:'abc' });
    const b = buildSaveKey('run',{ version:'1', copy:'test', commit:'def' });
    await (await h.open()).jump('ferry');
    expect((await h.open({ section:a })).canContinue()).toBe(false);
    await (await h.open({ section:a })).jump('town');
    expect((await h.open({ section:b })).canContinue()).toBe(false);
    await (await h.open({ section:b })).jump('roost');
    for (const [section, expected] of [[a,'town'],[b,'roost'],['run','ferry']]) {
        const run = await h.open({ section });
        await run.keepPlaying();
        expect(run.state().current).toBe(expected);
    }
});
