// Unit tests for src/parts/run.ts wiring: menu Quit with a queued place change (finding 3).
import { describe, expect, it } from 'vitest';
import { createEvents } from '../../src/core/events.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { START_PLACE, createPlaces } from '../../src/core/places.ts';
import { memoryStore } from '../../src/core/save.ts';
import { createStoryRun, migrateRunSave, RUN_SAVE_SECTION, type RunManifest } from '../../src/core/story-run.ts';
import type { Part } from '../../src/parts/part.ts';
import { collectParts, wireRunEvents } from '../../src/parts/run.ts';

describe('story-run shell wiring', () => {
    it('menu Quit returns the child to the title even when another places.go was queued behind it (finding 3)', async () => {
        const errors: string[] = [];
        const places = createPlaces((m) => errors.push(m));
        const events = createEvents((m) => errors.push(m));
        for (const id of [START_PLACE, 'part.a', 'part.b', 'stray']) {
            places.add({ id });
        }
        places.onChange((id) => {
            if (id === START_PLACE) void events.emit('quit');
        });

        const save = await openKeeper(memoryStore(), { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'a', heading: 'Part A', ready: true, spot: null },
                { id: 'b', heading: 'Part B', ready: true, spot: null }
            ]
        };
        const stopped: string[] = [];
        const run = createStoryRun({
            manifest,
            includeUnready: false,
            save,
            driver: {
                hasPart: () => true,
                async startPart(id) { await places.go(`part.${id}`); },
                async stopPart(id) { stopped.push(id); },
                async toTitle() { await places.go(START_PLACE); },
                onError: (m) => errors.push(m)
            }
        });
        wireRunEvents(events, run);

        await places.go(START_PLACE);
        await run.startNew();
        expect(places.current()).toBe('part.a');
        expect(run.state().current).toBe('a');

        // Menu Quit queues places.go('start'), while a part's leave/listener queues places.go('stray') right behind it.
        const quitMove = places.go(START_PLACE);
        const strayMove = places.go('stray');
        await quitMove;
        await strayMove;
        await run.settled();

        expect(places.current()).toBe(START_PLACE);
        expect(run.state().current).toBeNull();
        expect(run.state().saved).toBe('a');
        expect(stopped).toContain('a');
        expect(errors).toEqual([]);
    });

    it('rejects a folder whose part.id mismatches its folder name and reports unlisted folders (finding 4)', async () => {
        const makeStub = (id: string): Part => ({
            id,
            setUp() {},
            async start() {},
            async stop() {}
        });
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'a', heading: 'Part A', ready: true, spot: null },
                { id: 'b', heading: 'Part B', ready: true, spot: null },
                { id: 'c', heading: 'Part C', ready: true, spot: null }
            ]
        };
        const errors: string[] = [];
        const { parts, realParts } = collectParts(
            manifest,
            {
                './a/index.ts': { part: makeStub('a') },
                './b/index.ts': { part: makeStub('wrong-id') },
                './c/index.ts': { part: makeStub('c') },
                './stray/index.ts': { part: makeStub('stray') }
            },
            {
                standins: true,
                createStandIn: (spec) => makeStub(spec.id),
                onError: (m) => errors.push(m)
            }
        );

        expect(parts.has('a')).toBe(true);
        expect(parts.has('c')).toBe(true);
        // Mismatched folder is NOT registered under either id and NOT papered over by standins.
        expect(parts.has('wrong-id')).toBe(false);
        expect(parts.has('b')).toBe(false);
        // Unlisted folder is NOT silently registered.
        expect(parts.has('stray')).toBe(false);
        expect(realParts).toEqual(['a', 'c']);
        expect(errors.some((e) => e.includes('wrong-id') && e.includes('expected "b"'))).toBe(true);
        expect(errors.some((e) => e.includes('stray') && e.includes('run.json'))).toBe(true);

        // Passing those parts to StoryRun reports the missing ready part "b" and refuses startNew.
        const save = await openKeeper(memoryStore(), { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
        const run = createStoryRun({
            manifest,
            includeUnready: false,
            save,
            driver: {
                hasPart: (id) => parts.has(id),
                async startPart() {},
                async stopPart() {},
                async toTitle() {},
                onError: (m) => errors.push(m)
            }
        });
        await expect(run.startNew()).rejects.toThrow(/\bb\b/);
    });
});
