// Unit tests for the morning part adapters (mill-1, bea-1) and visit-finish signal (finding 2).
import { afterEach, describe, expect, it } from 'vitest';
import { openKeeper } from '../../src/core/keeper.ts';
import { getNextPlace, setNextPlace, type NextPlace } from '../../src/core/next-place.ts';
import { START_PLACE, createPlaces } from '../../src/core/places.ts';
import { memoryStore, type SaveStore } from '../../src/core/save.ts';
import { createStoryRun, migrateRunSave, RUN_SAVE_SECTION, type RunManifest } from '../../src/core/story-run.ts';
import { createMorningExit, notifyMorningFinish } from '../../src/game/morning/finish.ts';
import type { Shell } from '../../src/game/shell.ts';
import { createPlacesDriver } from '../../src/parts/adapter.ts';
import { part as beaPart } from '../../src/parts/bea-1/index.ts';
import { part as millPart } from '../../src/parts/mill-1/index.ts';
import type { Part } from '../../src/parts/part.ts';
import type { Sky } from '../../src/world/sky/sky.ts';

afterEach(async () => {
    await millPart.stop();
    await beaPart.stop();
    setNextPlace(null);
});

function fakeShell(places: ReturnType<typeof createPlaces>, errors: string[]): Shell {
    return {
        places,
        onError: (m: string) => errors.push(m)
    } as unknown as Shell;
}

describe('morning part adapters (mill-1 and bea-1)', () => {
    it('recovers a completed mill if the browser closed between the seventh chime and saving the end', async () => {
        const places = createPlaces();
        places.add({ id: 'mill-morning' });
        const save = await openKeeper(memoryStore());
        await save.setSection('mill-morning', { hands: { phase: 'done' } });
        await millPart.setUp({ ...fakeShell(places, []), save }, {} as Sky);
        let finished = 0;
        await millPart.start({ resumed: true, finished() { finished++; } });
        expect(finished).toBe(1);
        expect(places.current()).toBeNull();
        expect(notifyMorningFinish('mill-morning')).toBe(false);
    });

    it('hear the visit finish signal, pass run.finished() once, suppress standalone places.go, and clean up on stop (finding 2)', async () => {
        const errors: string[] = [];
        const places = createPlaces((m) => errors.push(m));
        const visitedPlaces: string[] = [];
        places.add({ id: START_PLACE, menu: false });
        for (const id of ['mill-morning', 'bea-weights', 'shell-view', 'part.bakery-2', 'part.bridge']) {
            places.add({
                id,
                enter() { visitedPlaces.push(id); }
            });
        }

        const shell = fakeShell(places, errors);
        const sky = {} as Sky;
        await millPart.setUp(shell, sky);
        await beaPart.setUp(shell, sky);

        // Standalone morning (story run not driving): notifyMorningFinish returns false so scene uses its own places.go.
        expect(notifyMorningFinish('mill-morning')).toBe(false);
        expect(notifyMorningFinish('bea-weights')).toBe(false);

        const stubPart = (id: string): Part => ({
            id,
            setUp() {},
            async start() { await places.go(`part.${id}`); },
            async stop() {}
        });

        const parts = new Map<string, Part>([
            ['mill-1', millPart],
            ['bakery-2', stubPart('bakery-2')],
            ['bea-1', beaPart],
            ['bridge', stubPart('bridge')]
        ]);
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'mill-1', heading: 'Mill', ready: true, spot: null },
                { id: 'bakery-2', heading: 'Bakery 2', ready: true, spot: null },
                { id: 'bea-1', heading: 'Bea', ready: true, spot: null },
                { id: 'bridge', heading: 'Bridge', ready: true, spot: null }
            ]
        };

        const save = await openKeeper(memoryStore(), { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
        const run = createStoryRun({
            manifest,
            includeUnready: false,
            save,
            driver: createPlacesDriver(shell, parts)
        });

        await run.startNew();
        expect(run.state().current).toBe('mill-1');
        expect(places.current()).toBe('mill-morning');

        // Windmill visit finishes: signal is handled by mill-1 (returns true -> scene does NOT call places.go('bea-weights')).
        expect(notifyMorningFinish('mill-morning')).toBe(true);
        // A second signal before transition completes does not double-finish bakery-2.
        notifyMorningFinish('mill-morning');
        await run.settled();

        expect(run.state().current).toBe('bakery-2');
        expect(places.current()).toBe('part.bakery-2');
        expect(visitedPlaces).toEqual(['mill-morning', 'part.bakery-2']);

        // Advance past bakery-2 into bea-1.
        await run.finish();
        expect(run.state().current).toBe('bea-1');
        expect(places.current()).toBe('bea-weights');

        // Bea's visit finishes: signal is handled by bea-1 (returns true -> scene does NOT call places.go('shell-view')).
        expect(notifyMorningFinish('bea-weights')).toBe(true);
        notifyMorningFinish('bea-weights');
        await run.settled();

        expect(run.state().current).toBe('bridge');
        expect(places.current()).toBe('part.bridge');
        expect(visitedPlaces).toEqual(['mill-morning', 'part.bakery-2', 'bea-weights', 'part.bridge']);

        // Quitting during mill-1 unsubscribes so standalone morning works again.
        await run.jump('mill-1');
        await run.quit();
        expect(notifyMorningFinish('mill-morning')).toBe(false);
        expect(errors).toEqual([]);
    });

    it('shares src/core/next-place.ts: keeps morning stops inside a visit and shows the next part spot between parts (finding 6)', async () => {
        const errors: string[] = [];
        const places = createPlaces((m) => errors.push(m));
        const rackStop: NextPlace = { id: 'rack', label: 'Mara’s rack', pos: [-96, 12, -46], radius: 2.65 };
        places.add({ id: START_PLACE, menu: false });
        places.add({
            id: 'mill-morning',
            enter() { setNextPlace(rackStop); },
            leave() { setNextPlace(null); }
        });
        places.add({
            id: 'bea-weights',
            // Bea spawns within arrival radius of her scale, so morning clears nextPlace to null on entry.
            enter() { setNextPlace(null); },
            leave() { setNextPlace(null); }
        });
        for (const id of ['part.bakery-1', 'part.bakery-2', 'part.bridge']) {
            places.add({ id });
        }

        const shell = fakeShell(places, errors);
        const sky = {} as Sky;
        await millPart.setUp(shell, sky);
        await beaPart.setUp(shell, sky);

        const stubPart = (id: string): Part => ({
            id,
            setUp() {},
            async start() { await places.go(`part.${id}`); },
            async stop() {}
        });
        const parts = new Map<string, Part>([
            ['bakery-1', stubPart('bakery-1')],
            ['mill-1', millPart],
            ['bakery-2', stubPart('bakery-2')],
            ['bea-1', beaPart],
            ['bridge', stubPart('bridge')]
        ]);
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'bakery-1', heading: 'Bakery 1', ready: true, spot: { name: 'bakery.shop-front', pos: [-18.2, 0.03, 3], yaw: -90, radius: 3 } },
                { id: 'mill-1', heading: 'Mill 1', ready: true, spot: { name: 'mill.scaffold-foot', pos: [-95.2, 11.9422, -48], yaw: 90, radius: 4 } },
                { id: 'bakery-2', heading: 'Bakery 2', ready: true, spot: { name: 'bakery.oven-front', pos: [-24, 0.15, 2.6], yaw: -90, radius: 3 } },
                { id: 'bea-1', heading: 'Bea 1', ready: true, spot: { name: 'square.scale-front', pos: [-64, 0, 5.2], yaw: 180, radius: 3.5 } },
                { id: 'bridge', heading: 'Bridge', ready: true, spot: { name: 'bridge.footing-front', pos: [-112.6, 0.0547, 1.6], yaw: -90, radius: 4 } }
            ]
        };

        const save = await openKeeper(memoryStore(), { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
        const driver = createPlacesDriver(shell, parts);
        const run = createStoryRun({ manifest, includeUnready: false, save, driver });

        await run.startNew();
        // On bakery-1 (no internal stops): shared NextPlace store shows mill-1's starting spot with yaw.
        expect(getNextPlace()).toEqual({ id: 'mill-1', label: 'Mill 1', pos: [-95.2, 11.9422, -48], radius: 4, yaw: 90 });

        // Entering mill-1: morning sets its own stop (rack); run must NOT clobber it with bakery-2.
        await run.finish();
        expect(run.state().current).toBe('mill-1');
        expect(run.state().nextPlace).toEqual({ id: 'bakery-2', label: 'Bakery 2', pos: [-24, 0.15, 2.6], radius: 3, yaw: -90 });
        expect(getNextPlace()).toEqual(rackStop);

        // Finishing mill-1 via visit signal -> opens bakery-2 -> shared NextPlace store shows bea-1 with yaw.
        notifyMorningFinish('mill-morning');
        await run.settled();
        expect(run.state().current).toBe('bakery-2');
        expect(getNextPlace()).toEqual({ id: 'bea-1', label: 'Bea 1', pos: [-64, 0, 5.2], radius: 3.5, yaw: 180 });

        // Entering bea-1: Bea spawns at her scale (sets nextPlace to null); run must NOT clobber it with bridge.
        await run.finish();
        expect(run.state().current).toBe('bea-1');
        expect(run.state().nextPlace).toEqual({ id: 'bridge', label: 'Bridge', pos: [-112.6, 0.0547, 1.6], radius: 4, yaw: -90 });
        expect(getNextPlace()).toBeNull();

        // Quitting clears the shared NextPlace store.
        await run.quit();
        expect(getNextPlace()).toBeNull();
        expect(errors).toEqual([]);
    });

    it('lets the child retry the windmill exit after a failed story save, keeping the notice up through an unrelated save (S2)', async () => {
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
        const places = createPlaces((m) => errors.push(m));
        const visitedPlaces: string[] = [];
        places.add({ id: START_PLACE, menu: false });
        for (const id of ['mill-morning', 'bea-weights', 'part.bakery-2']) {
            places.add({ id, enter() { visitedPlaces.push(id); } });
        }
        const shell = fakeShell(places, errors);
        await millPart.setUp(shell, {} as Sky);

        const parts = new Map<string, Part>([
            ['mill-1', millPart],
            ['bakery-2', { id: 'bakery-2', setUp() {}, async start() { await places.go('part.bakery-2'); }, async stop() {} }]
        ]);
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'mill-1', heading: 'Mill', ready: true, spot: null },
                { id: 'bakery-2', heading: 'Bakery 2', ready: true, spot: null }
            ]
        };
        const save = await openKeeper(store, {
            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
            onError: (m) => errors.push(m)
        });
        const run = createStoryRun({ manifest, includeUnready: false, save, driver: createPlacesDriver(shell, parts) });
        await run.startNew();
        expect(run.state().current).toBe('mill-1');
        expect(places.current()).toBe('mill-morning');

        // First exit press (through scene.ts's createMorningExit) fails to save: stay on mill-1, offer retry, do not flash bea-weights.
        const fallbackCalls: boolean[] = [];
        const pressExit = createMorningExit('mill-morning', (other) => fallbackCalls.push(other), (m) => errors.push(m));
        failWrite = true;
        pressExit(true);
        await run.settled();
        expect(run.state().current).toBe('mill-1');
        expect(places.current()).toBe('mill-morning');
        expect(visitedPlaces).toEqual(['mill-morning']);
        expect(fallbackCalls).toEqual([]);
        expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });

        // Once writes work again, an unrelated section's save must NOT clear the story's failure notice or advance disk.
        failWrite = false;
        await save.setSection('morning-evidence', { ok: true });
        expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });
        expect(run.state().current).toBe('mill-1');
        const reloaded = await openKeeper(inner, { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
        expect(reloaded.section(RUN_SAVE_SECTION)).toMatchObject({ current: 'mill-1', done: [] });

        // Second press of the windmill exit still reaches the adapter and moves once to bakery-2.
        pressExit(true);
        await run.settled();
        expect(run.state().current).toBe('bakery-2');
        expect(places.current()).toBe('part.bakery-2');
        expect(visitedPlaces).toEqual(['mill-morning', 'part.bakery-2']);
        expect(fallbackCalls).toEqual([]);
        expect(save.health().state).toBe('ok');
        expect(notifyMorningFinish('mill-morning')).toBe(false);

        // Standalone morning (no listener attached) still fires fallback once and ignores a second press.
        const standaloneCalls: boolean[] = [];
        const standaloneExit = createMorningExit('mill-morning', (other) => standaloneCalls.push(other));
        standaloneExit(true);
        standaloneExit(true);
        expect(standaloneCalls).toEqual([true]);
    });

    it('lets the child retry Bea’s exit after a failed story save, keeping the notice up through an unrelated save (S2)', async () => {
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
        const places = createPlaces((m) => errors.push(m));
        const visitedPlaces: string[] = [];
        places.add({ id: START_PLACE, menu: false });
        for (const id of ['bea-weights', 'shell-view', 'part.bridge']) {
            places.add({ id, enter() { visitedPlaces.push(id); } });
        }
        const shell = fakeShell(places, errors);
        await beaPart.setUp(shell, {} as Sky);

        const parts = new Map<string, Part>([
            ['bea-1', beaPart],
            ['bridge', { id: 'bridge', setUp() {}, async start() { await places.go('part.bridge'); }, async stop() {} }]
        ]);
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'bea-1', heading: 'Bea', ready: true, spot: null },
                { id: 'bridge', heading: 'Bridge', ready: true, spot: null }
            ]
        };
        const save = await openKeeper(store, {
            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
            onError: (m) => errors.push(m)
        });
        const run = createStoryRun({ manifest, includeUnready: false, save, driver: createPlacesDriver(shell, parts) });
        await run.startNew();
        expect(run.state().current).toBe('bea-1');
        expect(places.current()).toBe('bea-weights');

        // First exit press (through scene.ts's createMorningExit) fails to save: stay on bea-1, offer retry, do not flash shell-view.
        const fallbackCalls: boolean[] = [];
        const pressExit = createMorningExit('bea-weights', (other) => fallbackCalls.push(other), (m) => errors.push(m));
        failWrite = true;
        pressExit(false);
        await run.settled();
        expect(run.state().current).toBe('bea-1');
        expect(places.current()).toBe('bea-weights');
        expect(visitedPlaces).toEqual(['bea-weights']);
        expect(fallbackCalls).toEqual([]);
        expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });

        // An unrelated section's save must NOT clear the story's failure notice.
        failWrite = false;
        await save.setSection('morning-evidence', { ok: true });
        expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });
        expect(run.state().current).toBe('bea-1');

        // Second press of Bea's exit moves once to bridge and clears the notice.
        pressExit(false);
        await run.settled();
        expect(run.state().current).toBe('bridge');
        expect(places.current()).toBe('part.bridge');
        expect(visitedPlaces).toEqual(['bea-weights', 'part.bridge']);
        expect(fallbackCalls).toEqual([]);
        expect(save.health().state).toBe('ok');
        expect(notifyMorningFinish('bea-weights')).toBe(false);
    });

    it('ignores a second morning exit press while the save is in flight and lets Try again advance after a failed save (S2)', async () => {
        const inner = memoryStore();
        let hold = false;
        let failWrite = false;
        const pending: Array<() => Promise<void>> = [];
        const store: SaveStore = {
            kind: 'indexeddb',
            read: (...args) => inner.read(...args),
            write(...args) {
                if (hold) {
                    return new Promise<void>((resolve, reject) => {
                        pending.push(() => (failWrite ? Promise.reject(new Error('the disk is full')) : inner.write(...args)).then(resolve, reject));
                    });
                }
                if (failWrite) return Promise.reject(new Error('the disk is full'));
                return inner.write(...args);
            }
        };
        const errors: string[] = [];
        const places = createPlaces((m) => errors.push(m));
        const visitedPlaces: string[] = [];
        places.add({ id: START_PLACE, menu: false });
        for (const id of ['mill-morning', 'bea-weights', 'part.bakery-2', 'part.bridge']) {
            places.add({ id, enter() { visitedPlaces.push(id); } });
        }
        const shell = fakeShell(places, errors);
        await millPart.setUp(shell, {} as Sky);
        const parts = new Map<string, Part>([
            ['mill-1', millPart],
            ['bakery-2', { id: 'bakery-2', setUp() {}, async start() { await places.go('part.bakery-2'); }, async stop() {} }],
            ['bridge', { id: 'bridge', setUp() {}, async start() { await places.go('part.bridge'); }, async stop() {} }]
        ]);
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'mill-1', heading: 'Mill', ready: true, spot: null },
                { id: 'bakery-2', heading: 'Bakery 2', ready: true, spot: null },
                { id: 'bridge', heading: 'Bridge', ready: true, spot: null }
            ]
        };
        const save = await openKeeper(store, {
            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
            onError: (m) => errors.push(m)
        });
        const run = createStoryRun({ manifest, includeUnready: false, save, driver: createPlacesDriver(shell, parts) });
        await run.startNew();

        // Two rapid presses while save is in flight (and fails): neither triggers standalone fallback.
        const fallbackCalls: boolean[] = [];
        const pressExit = createMorningExit('mill-morning', (other) => fallbackCalls.push(other), (m) => errors.push(m));
        hold = true;
        failWrite = true;
        pressExit(true);
        pressExit(true);
        await Promise.resolve();
        await Promise.resolve();
        expect(pending).toHaveLength(1);
        hold = false;
        await pending.shift()!().catch(() => undefined);
        await run.settled();
        expect(run.state().current).toBe('mill-1');
        expect(fallbackCalls).toEqual([]);
        expect(visitedPlaces).toEqual(['mill-morning']);

        // Try again (save.retryWrite) moves once to bakery-2 (not bridge!) with zero flash of bea-weights.
        failWrite = false;
        expect(await save.retryWrite()).toBe(true);
        await run.settled();
        expect(run.state().current).toBe('bakery-2');
        expect(places.current()).toBe('part.bakery-2');
        expect(visitedPlaces).toEqual(['mill-morning', 'part.bakery-2']);
        expect(save.health().state).toBe('ok');
    });
});
