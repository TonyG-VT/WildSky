// Unit tests for Part 5 (bakery-1 — Plum's bakery):
// - Exact script & Dec 10 edited lines + rh-reading-lines validation
// - Hunt greeting selection (5.01, 5.02, 5.03) with strict roof priority over generic followers
// - Roof-height guard (climbing on the roof never triggers Plum's ground speech)
// - Cold oven inspection, hysteresis, 5.04 post-bell greeting, Mara's 3.13 uphill call + sail pin,
//   and grounded mill.scaffold-foot hand-off (waiting for speech to finish)
// - Save serialization, migration, mid-part reload resume, failed-save retry, and Part lifecycle
import { afterEach, describe, expect, it } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { validateLinesFile } from '../../library/rh-reading-lines/validate.ts';
import { publishChildPose } from '../../src/core/child-pose.ts';
import { createEvents } from '../../src/core/events.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { getNextPlace, setNextPlace } from '../../src/core/next-place.ts';
import { createPlaces, START_PLACE } from '../../src/core/places.ts';
import { memoryStore, type SaveStore } from '../../src/core/save.ts';
import { createStoryRun, migrateRunSave, RUN_SAVE_SECTION, type RunManifest } from '../../src/core/story-run.ts';
import { createReadingSpeaker } from '../../src/captions/speaker.ts';
import { createLineLibrary } from '../../library/rh-captions/index.ts';
import type { StoryIsland } from '../../src/game/morning/story.ts';
import type { Shell } from '../../src/game/shell.ts';
import { createPlacesDriver } from '../../src/parts/adapter.ts';
import {
    BAKERY_LINES,
    BAKERY_LINES_FILE,
    BAKERY_LINE_BY_ID,
    BAKERY_SAVE_FORMAT,
    BAKERY_SAVE_SECTION,
    BAKERY_SAVE_VERSION,
    BAKERY_SHOP_NEXT_PLACE,
    BAKERY_SPOTS,
    MILL_HANDOFF_NEXT_PLACE,
    darkThreadPoint,
    freshBakerySave,
    isAtMillHandoff,
    isFarFromPlum,
    isInsideBakery,
    isNearColdOven,
    isNearMaraCall,
    isNearPlum,
    isOnBakeryRoof,
    migrateBakerySave,
    nextPlaceForStage,
    part as bakeryPart,
    selectPlumGreeting,
    serializeBakerySave,
    setBakeryHuntState,
    startPoseForBakery,
    stepBakery
} from '../../src/parts/bakery-1/index.ts';
import type { Part } from '../../src/parts/part.ts';
import type { Sky } from '../../src/world/sky/sky.ts';

afterEach(async () => {
    await bakeryPart.stop();
    publishChildPose(null);
    setNextPlace(null);
});

describe('bakery-1 lines and schema', () => {
    it('matches the play order and December 10 saved edits word for word and validates cleanly', () => {
        expect(BAKERY_LINES.map((l) => [l.scriptId, l.id, l.speaker])).toEqual([
            ['5.01', 'plum.alone.01', 'plum'],
            ['5.02', 'plum.followers.01', 'plum'],
            ['5.03', 'plum.roof.01', 'plum'],
            ['5.04', 'plum.after.01', 'plum'],
            ['3.13', 'mara.after.01', 'mara']
        ]);
        expect(BAKERY_LINE_BY_ID['plum.alone.01'].text).toBe(
            "My oven's stone cold! See that thread? It's gone dark. And my buns are waiting to go in."
        );
        expect(BAKERY_LINE_BY_ID['plum.followers.01'].text).toBe(
            "Look who's following you! Rafi's been hunting everywhere for those."
        );
        expect(BAKERY_LINE_BY_ID['plum.roof.01'].text).toBe(
            "So that's what was thumping on my roof! I thought it was pigeons again!"
        );
        expect(BAKERY_LINE_BY_ID['plum.after.01'].text).toBe(
            "I heard the bell! They're all home now? Good, no more clanking sounds on the roof while I bake!"
        );
        expect(BAKERY_LINE_BY_ID['mara.after.01'].text).toBe(
            "All ten Gearlings are back home! I heard the bell from up here. This windmill's next, Skywright."
        );

        const checked = validateLinesFile(BAKERY_LINES_FILE);
        expect(checked.fileIssues).toEqual([]);
        expect(checked.lineIssues.size).toBe(0);
        expect(checked.lines).toHaveLength(5);
    });
});

describe('bakery-1 greeting priority and hunt rules', () => {
    it('selects 5.01 alone, 5.02 with non-roof followers, 5.03 with strict roof priority, and 5.04 after bell', () => {
        // Before any finds -> 5.01
        expect(selectPlumGreeting({ followers: 0, roofCleared: false, allHome: false }, [])).toBe('plum.alone.01');
        expect(selectPlumGreeting({ followers: 0, roofCleared: false, allHome: false }, ['plum.alone.01'])).toBeNull();

        // With followers from pier/grass (roof NOT cleared) -> 5.02
        expect(selectPlumGreeting({ followers: 1, roofCleared: false, allHome: false }, [])).toBe('plum.followers.01');
        expect(selectPlumGreeting({ followers: 4, roofCleared: false, allHome: false }, ['plum.alone.01'])).toBe('plum.followers.01');

        // Roof pair cleared WITH followers -> 5.03 strictly takes priority over 5.02!
        expect(selectPlumGreeting({ followers: 2, roofCleared: true, allHome: false }, [])).toBe('plum.roof.01');
        expect(selectPlumGreeting({ followers: 2, roofCleared: true, allHome: false }, ['plum.alone.01'])).toBe('plum.roof.01');
        // Once 5.03 has played while roof is cleared, 5.02 does not immediately double-fire on top of it
        expect(selectPlumGreeting({ followers: 2, roofCleared: true, allHome: false }, ['plum.roof.01'])).toBeNull();

        // After the big bell (all ten home) -> 5.04 always wins
        expect(selectPlumGreeting({ followers: 0, roofCleared: true, allHome: true }, [])).toBe('plum.after.01');
        expect(selectPlumGreeting({ followers: 0, roofCleared: true, allHome: true }, ['plum.alone.01', 'plum.roof.01'])).toBe('plum.after.01');
        expect(selectPlumGreeting({ followers: 0, roofCleared: true, allHome: true }, ['plum.after.01'])).toBeNull();
    });

    it('never triggers Plum ground greetings while climbing on Plum’s roof, and triggers 5.03 once back down', () => {
        const roofPos = BAKERY_SPOTS.roof.pos;
        expect(isOnBakeryRoof(roofPos)).toBe(true);
        expect(isNearPlum(roofPos)).toBe(false);
        expect(isInsideBakery(roofPos)).toBe(false);

        const onRoof = stepBakery(freshBakerySave(), {
            partActive: false,
            pos: roofPos,
            facing: -90,
            grounded: true,
            hunt: { followers: 2, roofCleared: true, allHome: false },
            speaking: false,
            wasNearPlum: false,
            stateChanged: true
        });
        expect(onRoof.speak).toBeNull();
        expect(onRoof.save.heard).toEqual([]);

        // Climbing down to the shop front immediately triggers 5.03 (pigeons again!) ahead of 5.02
        const backDown = stepBakery(onRoof.save, {
            partActive: false,
            pos: BAKERY_SPOTS.shopFront.pos,
            facing: -90,
            grounded: true,
            hunt: { followers: 2, roofCleared: true, allHome: false },
            speaking: false,
            wasNearPlum: onRoof.wasNearPlum,
            stateChanged: false
        });
        expect(backDown.speak).toBe('plum.roof.01');
        expect(backDown.save.heard).toEqual(['plum.roof.01']);
    });

    it('plays hunt greetings 5.01 -> 5.02 -> 5.03 across approaches without repeating inside the same visit', () => {
        let save = freshBakerySave();
        // Visit 1: alone -> 5.01
        let step = stepBakery(save, {
            partActive: false,
            pos: BAKERY_SPOTS.shopFront.pos,
            facing: -90,
            grounded: true,
            hunt: { followers: 0, roofCleared: false, allHome: false },
            speaking: false,
            wasNearPlum: false,
            stateChanged: false
        });
        expect(step.speak).toBe('plum.alone.01');
        save = step.save;

        // Still standing by Plum: no repeat
        step = stepBakery(save, {
            partActive: false,
            pos: BAKERY_SPOTS.shopFront.pos,
            facing: -90,
            grounded: true,
            hunt: { followers: 0, roofCleared: false, allHome: false },
            speaking: false,
            wasNearPlum: step.wasNearPlum,
            stateChanged: false
        });
        expect(step.speak).toBeNull();

        // Walk inside bakery to look at the cold oven -> sets ovenSeen
        expect(isInsideBakery(BAKERY_SPOTS.ovenFront.pos)).toBe(true);
        expect(isNearColdOven(BAKERY_SPOTS.ovenFront.pos)).toBe(true);
        step = stepBakery(save, {
            partActive: false,
            pos: BAKERY_SPOTS.ovenFront.pos,
            facing: -90,
            grounded: true,
            hunt: { followers: 0, roofCleared: false, allHome: false },
            speaking: false,
            wasNearPlum: step.wasNearPlum,
            stateChanged: false
        });
        expect(step.save.ovenSeen).toBe(true);
        expect(step.speak).toBeNull();
        save = step.save;

        // Walk away from the bakery
        expect(isFarFromPlum(BAKERY_SPOTS.approach.pos)).toBe(true);
        step = stepBakery(save, {
            partActive: false,
            pos: BAKERY_SPOTS.approach.pos,
            facing: 90,
            grounded: true,
            hunt: { followers: 0, roofCleared: false, allHome: false },
            speaking: false,
            wasNearPlum: step.wasNearPlum,
            stateChanged: false
        });
        expect(step.wasNearPlum).toBe(false);

        // Visit 2: return with hopper from pier (followers = 1, roofCleared = false) -> 5.02
        step = stepBakery(save, {
            partActive: false,
            pos: BAKERY_SPOTS.shopFront.pos,
            facing: -90,
            grounded: true,
            hunt: { followers: 1, roofCleared: false, allHome: false },
            speaking: false,
            wasNearPlum: step.wasNearPlum,
            stateChanged: true
        });
        expect(step.speak).toBe('plum.followers.01');
        save = step.save;

        // Visit 3: clear the roof pair (followers = 2, roofCleared = true) -> 5.03
        step = stepBakery(save, {
            partActive: false,
            pos: BAKERY_SPOTS.shopFront.pos,
            facing: -90,
            grounded: true,
            hunt: { followers: 2, roofCleared: true, allHome: false },
            speaking: false,
            wasNearPlum: false,
            stateChanged: true
        });
        expect(step.speak).toBe('plum.roof.01');
        expect(step.save.heard).toEqual(['plum.alone.01', 'plum.followers.01', 'plum.roof.01']);
    });
});

describe('bakery-1 post-bell progression, cold oven, and uphill handoff', () => {
    it('progresses approach -> 5.04 -> uphill -> 3.13 + sail pin -> grounded mill handoff', () => {
        let save = freshBakerySave();
        expect(nextPlaceForStage(save.stage)).toEqual(BAKERY_SHOP_NEXT_PLACE);

        // 1. Start on shop approach: outside Plum's greeting radius
        let res = stepBakery(save, {
            partActive: true,
            pos: BAKERY_SPOTS.approach.pos,
            facing: BAKERY_SPOTS.approach.yaw,
            grounded: true,
            hunt: { followers: 0, roofCleared: true, allHome: true },
            speaking: false,
            wasNearPlum: false,
            stateChanged: true
        });
        expect(res.speak).toBeNull();
        expect(res.save.stage).toBe('approach');
        save = res.save;

        // 2. Approach Plum at shop-front -> triggers 5.04 and switches map star uphill to mill-1
        res = stepBakery(save, {
            partActive: true,
            pos: BAKERY_SPOTS.shopFront.pos,
            facing: -90,
            grounded: true,
            hunt: { followers: 0, roofCleared: true, allHome: true },
            speaking: false,
            wasNearPlum: res.wasNearPlum,
            stateChanged: false
        });
        expect(res.speak).toBe('plum.after.01');
        expect(res.save.stage).toBe('plum-greeted');
        expect(nextPlaceForStage(res.save.stage)).toEqual(MILL_HANDOFF_NEXT_PLACE);
        save = res.save;

        // 3. Walk inside to inspect cold oven
        res = stepBakery(save, {
            partActive: true,
            pos: BAKERY_SPOTS.ovenFront.pos,
            facing: -90,
            grounded: true,
            hunt: { followers: 0, roofCleared: true, allHome: true },
            speaking: false,
            wasNearPlum: res.wasNearPlum,
            stateChanged: false
        });
        expect(res.save.ovenSeen).toBe(true);
        expect(res.speak).toBeNull();
        save = res.save;

        // 4. Leave bakery yard uphill -> stage advances to 'uphill'
        res = stepBakery(save, {
            partActive: true,
            pos: [-34.4, 0.2, -14.2],
            facing: -45,
            grounded: true,
            hunt: { followers: 0, roofCleared: true, allHome: true },
            speaking: false,
            wasNearPlum: res.wasNearPlum,
            stateChanged: false
        });
        expect(res.save.stage).toBe('uphill');
        expect(res.speak).toBeNull();
        save = res.save;

        // 5. Climb the hill trail into Mara's sight -> Mara calls 3.13 and pins the sail
        const hillApproach = [-76.5, 5.1, -33.8] as const;
        expect(isNearMaraCall(hillApproach)).toBe(true);
        res = stepBakery(save, {
            partActive: true,
            pos: hillApproach,
            facing: -52,
            grounded: true,
            hunt: { followers: 0, roofCleared: true, allHome: true },
            speaking: false,
            wasNearPlum: res.wasNearPlum,
            stateChanged: false
        });
        expect(res.speak).toBe('mara.after.01');
        expect(res.save.stage).toBe('mara-called');
        expect(res.save.sailPinned).toBe(true);
        save = res.save;

        // 6. Arriving at mill.scaffold-foot while 3.13 is STILL speaking waits cleanly (never cuts off line)
        res = stepBakery(save, {
            partActive: true,
            pos: BAKERY_SPOTS.millScaffoldFoot.pos,
            facing: 90,
            grounded: true,
            hunt: { followers: 0, roofCleared: true, allHome: true },
            speaking: true,
            wasNearPlum: false,
            stateChanged: false
        });
        expect(res.shouldFinish).toBe(false);

        // 7. Mid-air at mill.scaffold-foot waits until grounded
        expect(isAtMillHandoff(BAKERY_SPOTS.millScaffoldFoot.pos, false)).toBe(false);
        res = stepBakery(save, {
            partActive: true,
            pos: BAKERY_SPOTS.millScaffoldFoot.pos,
            facing: 90,
            grounded: false,
            hunt: { followers: 0, roofCleared: true, allHome: true },
            speaking: false,
            wasNearPlum: false,
            stateChanged: false
        });
        expect(res.shouldFinish).toBe(false);

        // 8. Grounded at mill.scaffold-foot after 3.13 finishes -> hands off to mill-1!
        res = stepBakery(save, {
            partActive: true,
            pos: BAKERY_SPOTS.millScaffoldFoot.pos,
            facing: 90,
            grounded: true,
            hunt: { followers: 0, roofCleared: true, allHome: true },
            speaking: false,
            wasNearPlum: false,
            stateChanged: false
        });
        expect(res.shouldFinish).toBe(true);
        expect(res.save.stage).toBe('done');
        expect(nextPlaceForStage(res.save.stage)).toBeNull();
    });

    it('computes a smooth sagging dark thread curve anchored at both ends', () => {
        const from = BAKERY_SPOTS.millThreadOrigin.pos;
        const to = BAKERY_SPOTS.chimneyTop.pos;
        expect(darkThreadPoint(from, to, 0)).toEqual(from);
        expect(darkThreadPoint(from, to, 1)).toEqual(to);
        const mid = darkThreadPoint(from, to, 0.5, 2.4);
        expect(mid[1]).toBeCloseTo((from[1] + to[1]) / 2 - 2.4, 5);
    });
});

describe('bakery-1 save migration and mid-part reload resume', () => {
    it('round-trips a mid-part checkpoint and restores position without replaying heard lines', () => {
        const saved = migrateBakerySave(serializeBakerySave({
            format: BAKERY_SAVE_FORMAT,
            v: BAKERY_SAVE_VERSION,
            stage: 'uphill',
            heard: ['plum.alone.01', 'plum.roof.01', 'plum.after.01'],
            ovenSeen: true,
            sailPinned: false,
            lastSafe: { position: [-56, 0.5, -14.2], facing: -60 }
        }));
        expect(saved.stage).toBe('uphill');
        expect(saved.heard).toEqual(['plum.alone.01', 'plum.roof.01', 'plum.after.01']);
        expect(saved.ovenSeen).toBe(true);
        expect(saved.lastSafe).toEqual({ position: [-56, 0.5, -14.2], facing: -60 });

        expect(startPoseForBakery(saved, true, null)).toEqual({
            position: [-56, 0.5, -14.2],
            facing: -60
        });
        expect(nextPlaceForStage(saved.stage)).toEqual(MILL_HANDOFF_NEXT_PLACE);

        // Fresh entry while already walking from the roost keeps continuous footing without teleport
        expect(startPoseForBakery(freshBakerySave(), false, {
            position: [-6.5, 0.02, 2.5],
            facing: -85,
            grounded: true
        })).toEqual({ position: [-6.5, 0.02, 2.5], facing: -85 });

        // Malformed or unknown save returns clean default
        expect(migrateBakerySave(null)).toEqual(freshBakerySave());
        expect(migrateBakerySave({ format: 'other', v: 1 })).toEqual(freshBakerySave());
        expect(migrateBakerySave({ format: BAKERY_SAVE_FORMAT, v: 99 })).toEqual(freshBakerySave());
    });

    it('runs the full Part lifecycle, retries failed story save, and recovers a completed reload', async () => {
        const errors: string[] = [];
        const clock = new GameClock();
        const places = createPlaces((m) => errors.push(m));
        const events = createEvents((m) => errors.push(m));
        const inner = memoryStore();
        let failWrites = 0;
        const store: SaveStore = {
            kind: 'indexeddb',
            read: (...a) => inner.read(...a),
            async write(...a) {
                if (failWrites > 0) {
                    failWrites--;
                    throw new Error('disk busy');
                }
                return inner.write(...a);
            }
        };
        const save = await openKeeper(store, {
            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
            onError: (m) => errors.push(m)
        });

        places.add({ id: START_PLACE, menu: false });
        places.add({ id: 'part.island' });
        places.add({ id: 'mill-morning' });

        let library = createLineLibrary([]);
        const speaker = createReadingSpeaker({
            clock,
            library: {
                get table() { return library.table; },
                get: (id) => library.get(id),
                has: (id) => library.has(id),
                ids: () => library.ids()
            }
        });
        const spoken: string[] = [];
        speaker.onLine((line) => spoken.push(line.line));

        const hints: string[] = [];
        const walks: Array<{ position: [number, number, number]; facing: number }> = [];
        const island: StoryIsland = {
            stage: () => null,
            async walk(entry) {
                walks.push(entry);
                await places.go('part.island');
                publishChildPose({
                    position: [...entry.position],
                    velocity: [0, 0, 0],
                    facing: entry.facing,
                    grounded: true,
                    onStairs: false,
                    jumping: false,
                    mode: 'ground',
                    carried: null
                });
            },
            hint(text) { hints.push(text); },
            async mill() { await places.go('mill-morning'); },
            async explore() { await places.go('part.island'); }
        };

        const shell = {
            clock,
            places,
            events,
            save,
            onError: (m: string) => errors.push(m),
            stage: { app: { root: { findByName: () => null } } },
            captions: {
                speaker,
                add(file: unknown) {
                    const checked = validateLinesFile(file);
                    library = createLineLibrary([{ lines: checked.lines }]);
                    return [];
                },
                say: (id: string, _values?: unknown, signal?: AbortSignal) =>
                    speaker.say(id, { level: 'early', ...(signal ? { signal } : {}) }),
                setNames() {}
            },
            hook() {}
        } as unknown as Shell;

        await bakeryPart.setUp(shell, {} as Sky, island);

        const millStub: Part = {
            id: 'mill-1',
            setUp() {},
            async start() { await places.go('mill-morning'); },
            async stop() {}
        };
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'bakery-1', heading: "Part 5. Plum's bakery", ready: true, spot: { name: 'bakery.shop-front', pos: [-18.2, 0.03, 3.95], yaw: -90, radius: 3 } },
                { id: 'mill-1', heading: 'Mill', ready: true, spot: { name: 'mill.scaffold-foot', pos: [-95.2, 11.9422, -48], yaw: 90, radius: 4 } }
            ]
        };
        const parts = new Map<string, Part>([
            ['bakery-1', bakeryPart],
            ['mill-1', millStub]
        ]);
        const run = createStoryRun({
            manifest,
            includeUnready: false,
            save,
            driver: createPlacesDriver(shell, parts)
        });

        await run.startNew();
        expect(run.state().current).toBe('bakery-1');
        expect(getNextPlace()?.id).toBe('bakery-1');
        expect(walks[0]?.position).toEqual(BAKERY_SPOTS.approach.pos);

        // Approach Plum -> speaks 5.04 and switches map star to mill-1
        publishChildPose({
            position: [...BAKERY_SPOTS.shopFront.pos],
            velocity: [0, 0, 0],
            facing: -90,
            grounded: true,
            onStairs: false,
            jumping: false,
            mode: 'ground',
            carried: null
        });
        await Promise.resolve();
        await Promise.resolve();
        expect(spoken).toEqual(['plum.after.01']);
        expect(getNextPlace()?.id).toBe('mill-1');

        // Advance game clock past 5.04's estimated speaking pace (~10.5 s) so 5.04 finishes cleanly
        clock.advance(15_000);
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();

        // Walk uphill to Mara's call zone -> triggers 3.13
        publishChildPose({
            position: [-76.5, 5.1, -33.8],
            velocity: [0, 0, 0],
            facing: -52,
            grounded: true,
            onStairs: false,
            jumping: false,
            mode: 'ground',
            carried: null
        });
        await Promise.resolve();
        await Promise.resolve();
        expect(spoken).toEqual(['plum.after.01', 'mara.after.01']);

        // Advance game clock past 3.13's estimated speaking pace so 3.13 finishes cleanly
        clock.advance(15_000);
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        await save.settled();

        // Inject two failed writes right before handoff (bakery-1 checkpoint + first run.finished save)
        // so finishWithRetry proves recovery on shell.clock without a reload.
        failWrites = 2;
        publishChildPose({
            position: [...BAKERY_SPOTS.millScaffoldFoot.pos],
            velocity: [0, 0, 0],
            facing: 90,
            grounded: true,
            onStairs: false,
            jumping: false,
            mode: 'ground',
            carried: null
        });
        await run.settled();
        await Promise.resolve();
        expect(run.state().current).toBe('bakery-1');

        // Advance clock past retry delay -> drain microtasks so finishWithRetry calls run.finished(), then settle
        clock.advance(2500);
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        await run.settled();
        expect(run.state().current).toBe('mill-1');
        expect(places.current()).toBe('mill-morning');

        // Repeated stop() is safe
        await bakeryPart.stop();
        await bakeryPart.stop();

        // Resuming a save whose bakery-1 section is already 'done' immediately advances
        await save.setSection(BAKERY_SAVE_SECTION, serializeBakerySave({
            format: BAKERY_SAVE_FORMAT,
            v: BAKERY_SAVE_VERSION,
            stage: 'done',
            heard: ['plum.after.01', 'mara.after.01'],
            ovenSeen: true,
            sailPinned: true
        }));
        let finishedCount = 0;
        await bakeryPart.start({ resumed: true, finished() { finishedCount++; } });
        expect(finishedCount).toBe(1);

        // Hunt state setter works cleanly
        const updated = setBakeryHuntState({ followers: 2, roofCleared: true, allHome: false });
        expect(updated).toEqual({ followers: 2, roofCleared: true, allHome: false });
        expect(hints.every((h) => h === '')).toBe(true);
    });
});
