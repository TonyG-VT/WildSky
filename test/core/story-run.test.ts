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
    createStoryRun,
    makeRunSave,
    migrateRunSave,
    nearestPart,
    nextPlaceOf,
    parseRunManifest,
    RUN_SAVE_FORMAT,
    RUN_SAVE_SECTION,
    RUN_SAVE_VERSION,
    RunSaveError,
    validateRunManifest,
    type NextPlace,
    type PartDriver,
    type RunManifest,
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
    open(options?: { manifest?: RunManifest; includeUnready?: boolean; hasPart?: (id: string) => boolean }): Promise<ReturnType<typeof createStoryRun>>;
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
                save,
                driver
            });
        }
    };
}

describe('content/story/run.json manifest', () => {
    it('validates cleanly and lists all 18 script parts in exact play order with ready=false today', () => {
        const { manifest, issues } = validateRunManifest(RUN_JSON);
        expect(issues).toEqual([]);
        expect(manifest).not.toBeNull();
        expect(manifest!.parts.map((p) => p.id)).toEqual(EXPECTED_IDS);
        expect(manifest!.parts.every((p) => p.ready === false)).toBe(true);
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
                radius: spot.radius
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
        expect(run.state().nextPlace).toMatchObject({ id: 'mill-1', pos: [-95.2, 11.9422, -48] });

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
