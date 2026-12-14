// Unit tests for Part 2 (way-in): script lines, pure state machine, fall catch rotation,
// ferry returns, Rafi bank replies (all 4 outcomes), solo scaffold detour 3.06, and reload recovery.
import { afterEach, describe, expect, it } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { validateLinesFile } from '../../library/rh-reading-lines/validate.ts';
import { publishChildPose, type ChildPose } from '../../src/core/child-pose.ts';
import { createEvents } from '../../src/core/events.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { getNextPlace, setNextPlace } from '../../src/core/next-place.ts';
import { memoryStore } from '../../src/core/save.ts';
import { createSafeSpots } from '../../src/core/safe-spot.ts';
import { createSettings } from '../../src/core/settings.ts';
import type { StoryIsland } from '../../src/game/morning/story.ts';
import type { Shell } from '../../src/game/shell.ts';
import {
    BANK_REPLIES,
    LINE_IDS,
    WAY_IN_LINES,
    WAY_IN_LINES_FILE,
    type BankReplyChoice,
} from '../../src/parts/way-in/lines.ts';
import {
    WAY_IN_SAVE_FORMAT,
    WAY_IN_SECTION,
    WAY_IN_SPOTS,
    commitBankReply,
    createInitialWayInSave,
    createScaffoldDetourWatcher,
    createWayInRuntime,
    initialSpawnFor,
    isRoostBellRung,
    markDepartureHeard,
    markRafiFinished,
    markRafiIntroDone,
    parseWayInSave,
    stepWayIn,
    toSaveJson,
    type WayInSave,
} from '../../src/parts/way-in/state.ts';
import { part as wayInPart } from '../../src/parts/way-in/index.ts';
import type { Sky } from '../../src/world/sky/sky.ts';

function pose(
    x: number,
    y: number,
    z: number,
    overrides: Partial<ChildPose> = {},
): ChildPose {
    return {
        position: [x, y, z],
        velocity: [0, 0, 0],
        facing: -90,
        grounded: true,
        onStairs: false,
        jumping: false,
        mode: 'ground',
        carried: null,
        ...overrides,
    };
}

afterEach(async () => {
    await wayInPart.stop();
    publishChildPose(null);
    setNextPlace(null);
});

describe('way-in lines and script fidelity', () => {
    it('validates all 28 lines against rh-reading-lines with zero issues and zero retired wording', () => {
        const checked = validateLinesFile(WAY_IN_LINES_FILE);
        expect(checked.fileIssues).toEqual([]);
        expect([...checked.lineIssues.entries()]).toEqual([]);
        expect(checked.lines).toHaveLength(28);
        expect(WAY_IN_LINES).toHaveLength(28);

        // Verify all 8 fall catches and all 3 replies (no blue dog / Wag / Nugget / wind-ups / male Rafi).
        expect(LINE_IDS.fallCatches).toHaveLength(8);
        expect(BANK_REPLIES.map((r) => r.choice)).toEqual(['help', 'many', 'where']);

        const allText = WAY_IN_LINES.map((l) => l.text).join(' ');
        expect(allText).not.toMatch(/\b(wag|nugget|wind-?ups?|blue dog)\b/i);
        expect(allText).not.toMatch(/\bIXL\b/);
        expect(allText).toContain('two planks');
        expect(allText).toContain('little machines');
        expect(allText).toContain('help her first');
        expect(allText).toContain("Where did they go?");
        expect(allText).toContain('Everywhere! The wind threw them all over town.');
    });
});

describe('way-in state machine', () => {
    it('closes boarding rope, warns at gap once, tracks milestones, and triggers Rafi at bank foot', () => {
        let save = createInitialWayInSave();
        const runtime = createWayInRuntime(save, false);
        const ctx = { bellRung: false, rafiAnchor: null };

        // Standing at dock.gate: no events yet.
        let r = stepWayIn(save, runtime, pose(30, 1.027, 12.3), ctx);
        save = r.save;
        expect(r.events).toEqual([]);

        // Step west along pier: boarding rope closes.
        r = stepWayIn(save, runtime, pose(27.5, 1.027, 12.8), ctx);
        save = r.save;
        expect(r.events).toEqual([{ kind: 'rope-closed' }]);

        // Approach gap from east: Gale + Tassel + Gale gap warning (2.02 -> 2.03 -> 2.04) once.
        r = stepWayIn(save, runtime, pose(23.5, 0, 13), ctx);
        save = r.save;
        expect(r.events).toEqual([{ kind: 'gap-warning', lines: ['gale-0028', 'tassel-0015', 'gale-0029'] }]);
        expect(save.heardGapWarning).toBe(true);
        expect(save.heardDeparture).toBe(true);

        // Moving closer does not re-trigger gap warning.
        r = stepWayIn(save, runtime, pose(21.2, 0, 13), ctx);
        save = r.save;
        expect(r.events).toEqual([]);

        // Land across gap on west landing.
        r = stepWayIn(save, runtime, pose(18.0, 0, 13), ctx);
        save = r.save;
        expect(r.events).toEqual([{ kind: 'milestone', milestone: 'crossed-gap' }]);
        expect(save.crossedGap).toBe(true);

        // Climb all three crates to rise top (y = 1.8).
        r = stepWayIn(save, runtime, pose(11.8, 1.8, 13), ctx);
        save = r.save;
        expect(r.events).toEqual([{ kind: 'milestone', milestone: 'climbed-crates' }]);
        expect(save.climbedCrates).toBe(true);

        // Slide down grassy bank.
        r = stepWayIn(save, runtime, pose(8.5, 0.9, 13), ctx);
        save = r.save;
        expect(r.events).toEqual([{ kind: 'milestone', milestone: 'slid-bank' }]);
        expect(save.slidBank).toBe(true);

        // Reach foot of bank: Rafi runs up!
        r = stepWayIn(save, runtime, pose(5.6, 0, 13), ctx);
        save = r.save;
        expect(r.events).toEqual([{ kind: 'rafi-meet' }]);
        expect(save.rafiMet).toBe(true);
    });

    it('rotates all 8 fall catch lines (2.05a-h) in order and ignores normal jumps or mantles', () => {
        let save = createInitialWayInSave();
        const runtime = createWayInRuntime(save, false);
        const ctx = { bellRung: false, rafiAnchor: null };

        // Clear initial suppress ticks on safe pier ground.
        for (let i = 0; i < 3; i++) {
            save = stepWayIn(save, runtime, pose(21.2, 0, 13), ctx).save;
        }

        // Normal jump arc and landing: must NOT trigger fall catch.
        save = stepWayIn(save, runtime, pose(20.8, 0.4, 13, { grounded: false, jumping: true, mode: 'air', velocity: [-4, 2, 0] }), ctx).save;
        save = stepWayIn(save, runtime, pose(19.2, 0.12, 13, { grounded: false, jumping: true, mode: 'air', velocity: [-4, -1.8, 0] }), ctx).save;
        const landing = stepWayIn(save, runtime, pose(18.9, 0.0, 13, { grounded: true, mode: 'ground', velocity: [-3.5, 0, 0] }), ctx);
        expect(landing.events.some((e) => e.kind === 'fall-catch')).toBe(false);

        // Normal crate mantle: must NOT trigger fall catch.
        save = stepWayIn(save, runtime, pose(15.6, 0.4, 13, { grounded: false, mode: 'mantle', velocity: [-0.5, 1.0, 0] }), ctx).save;
        const afterMantle = stepWayIn(save, runtime, pose(15.4, 0.6, 13, { grounded: true, mode: 'ground', velocity: [0, 0, 0] }), ctx);
        expect(afterMantle.events.some((e) => e.kind === 'fall-catch')).toBe(false);

        // Downward placement from mid-jump (dy < 0): must NOT false-trigger fall catch.
        save = stepWayIn(save, runtime, pose(20.1, 0.55, 13, { grounded: false, jumping: true, mode: 'air', velocity: [-4, 1, 0] }), ctx).save;
        const afterDownPlace = stepWayIn(save, runtime, pose(16.5, 0.0, 13, { grounded: true, mode: 'ground', velocity: [0, 0, 0] }), ctx);
        expect(afterDownPlace.events.some((e) => e.kind === 'fall-catch')).toBe(false);

        // Nine deliberate falls into the gap: must rotate 2.05a .. 2.05h then wrap back to 2.05a!
        const caughtIds: string[] = [];
        for (let f = 0; f < 9; f++) {
            save = stepWayIn(save, runtime, pose(21.1, 0, 13), ctx).save;
            save = stepWayIn(save, runtime, pose(20.1, -0.42, 13, { grounded: false, mode: 'air', velocity: [-0.5, -3.2, 0] }), ctx).save;
            // IslandWalk.returnToSafety snaps back onto safe boards with zero velocity.
            const rescued = stepWayIn(save, runtime, pose(21.1, 0, 13, { grounded: true, mode: 'ground', velocity: [0, 0, 0] }), ctx);
            save = rescued.save;
            const catchEvent = rescued.events.find((e) => e.kind === 'fall-catch');
            expect(catchEvent).toBeDefined();
            if (catchEvent?.kind === 'fall-catch') caughtIds.push(catchEvent.lineId);
        }
        expect(caughtIds).toEqual([...LINE_IDS.fallCatches, LINE_IDS.fallCatches[0]]);
        expect(save.fallCount).toBe(9);
        expect(save.nextFallIndex).toBe(1);
    });

    it('plays Gale ferry return lines 2.06 -> 2.07 and 2.08 after the roost big bell with hysteresis', () => {
        let save = createInitialWayInSave();
        const runtime = createWayInRuntime(save, false);

        // Start at gate, walk off pier.
        save = stepWayIn(save, runtime, pose(30, 1.027, 12.3), { bellRung: false, rafiAnchor: null }).save;
        save = stepWayIn(save, runtime, pose(22.5, 0, 13), { bellRung: false, rafiAnchor: null }).save;

        // First return -> 2.06 (gale-0030).
        const r1 = stepWayIn(save, runtime, pose(29.0, 1.027, 12.6), { bellRung: false, rafiAnchor: null });
        save = r1.save;
        expect(r1.events).toEqual([{ kind: 'ferry-return', lineId: 'gale-0030', visitKind: 'first' }]);

        // Staying near Gale does not spam.
        const stay = stepWayIn(save, runtime, pose(29.2, 1.027, 12.5), { bellRung: false, rafiAnchor: null });
        expect(stay.events).toEqual([]);

        // Leave pier and return a second time -> 2.07 (gale-0031).
        save = stepWayIn(save, runtime, pose(23.0, 0, 13), { bellRung: false, rafiAnchor: null }).save;
        const r2 = stepWayIn(save, runtime, pose(29.0, 1.027, 12.6), { bellRung: false, rafiAnchor: null });
        save = r2.save;
        expect(r2.events).toEqual([{ kind: 'ferry-return', lineId: 'gale-0031', visitKind: 'again' }]);

        // Leave pier, roost big bell rings, return -> 2.08 (gale-0032).
        save = stepWayIn(save, runtime, pose(23.0, 0, 13), { bellRung: true, rafiAnchor: null }).save;
        const r3 = stepWayIn(save, runtime, pose(29.0, 1.027, 12.6), { bellRung: true, rafiAnchor: null });
        save = r3.save;
        expect(r3.events).toEqual([{ kind: 'ferry-return', lineId: 'gale-0032', visitKind: 'bell' }]);
        expect(save.heardBellReturn).toBe(true);

        // Reloading mid-part after heardGapWarning at dock.gate must NOT false-trigger 2.06 on spawn.
        const resumedSave: WayInSave = { ...createInitialWayInSave(), heardDeparture: true, heardGapWarning: true };
        const resumedRt = createWayInRuntime(resumedSave, true);
        const atSpawn = stepWayIn(resumedSave, resumedRt, pose(30, 1.027, 12.3), { bellRung: false, rafiAnchor: null });
        expect(atSpawn.events).toEqual([]);
    });

    it('triggers Mara solo scaffold detour 3.06 before bank talk, routes via bank, enforces hysteresis, and stops after rescue', () => {
        let save = createInitialWayInSave();
        const runtime = createWayInRuntime(save, false);
        const [sx, sy, sz] = WAY_IN_SPOTS.millScaffoldFoot;

        // First solo approach before meeting Rafi -> triggers 3.06 with viaBank = true.
        const a1 = stepWayIn(save, runtime, pose(sx + 4, sy, sz + 2), { bellRung: false, rafiAnchor: null });
        save = a1.save;
        expect(a1.events).toContainEqual({ kind: 'mara-detour', lineId: 'mara-0003', viaBank: true });
        expect(save.maraDetourCount).toBe(1);
        expect(save.maraMarkedRoost).toBe(true);

        // Next step still on the hill -> no repeat!
        const stillUp = stepWayIn(save, runtime, pose(sx + 2, sy, sz + 1), { bellRung: false, rafiAnchor: null });
        expect(stillUp.events).toEqual([]);

        // Walk back down the hill (> 21 m away) and approach solo again -> repeats once!
        save = stepWayIn(save, runtime, pose(-60, 0, -20), { bellRung: false, rafiAnchor: null }).save;
        const a2 = stepWayIn(save, runtime, pose(sx + 3, sy, sz), { bellRung: false, rafiAnchor: null });
        save = a2.save;
        expect(a2.events).toEqual([{ kind: 'mara-detour', lineId: 'mara-0003', viaBank: true }]);
        expect(save.maraDetourCount).toBe(2);

        // After rescue (bellRung === true): watcher stays silent.
        const watcher = createScaffoldDetourWatcher();
        expect(watcher.check([sx, sy, sz], true)).toBe(false);
    });

    it('detects silent walk-away when replies are open and round-trips all four bankReply outcomes cleanly', () => {
        const outcomes: ReadonlyArray<BankReplyChoice | null> = ['help', 'many', 'where', null];
        for (const choice of outcomes) {
            let save = markRafiIntroDone(createInitialWayInSave());
            expect(save.bankReply).toEqual({ status: 'open', choice: null });
            save = commitBankReply(save, choice);
            const raw = JSON.parse(JSON.stringify(toSaveJson(save))) as unknown;
            const parsed = parseWayInSave(raw);
            expect(parsed.format).toBe(WAY_IN_SAVE_FORMAT);
            if (choice === null) {
                expect(parsed.bankReply).toEqual({ status: 'silent', choice: null });
            } else {
                expect(parsed.bankReply).toEqual({ status: 'answered', choice });
            }
        }

        // Silent walk-away detection in stepWayIn while replies are open:
        const openSave = markRafiIntroDone(createInitialWayInSave());
        const runtime = createWayInRuntime(openSave, true);
        const near = stepWayIn(openSave, runtime, pose(5.5, 0, 12.8), { bellRung: false, rafiAnchor: [4.2, 12.4] });
        expect(near.events).toEqual([]);
        const away = stepWayIn(openSave, runtime, pose(3.0, 0, 7.0), { bellRung: false, rafiAnchor: [4.2, 12.4] });
        expect(away.events).toEqual([{ kind: 'rafi-silent-skip' }]);
    });

    it('handles initial spawn and roost bell checks safely', () => {
        const fresh = createInitialWayInSave();
        expect(initialSpawnFor(fresh, false).position).toEqual(WAY_IN_SPOTS.dockGate);
        expect(initialSpawnFor(markDepartureHeard(fresh), true).position).toEqual(WAY_IN_SPOTS.dockGate);

        const open = markRafiIntroDone(fresh);
        expect(initialSpawnFor(open, true).position).toEqual(WAY_IN_SPOTS.bankFoot);

        expect(isRoostBellRung(undefined)).toBe(false);
        expect(isRoostBellRung({ run: { done: ['pick', 'ferry', 'way-in', 'town', 'roost'] } })).toBe(true);
        expect(isRoostBellRung({ gearlingLessons: { bigBellRung: true } })).toBe(true);
        expect(isRoostBellRung({ roost: { phase: 'done' } })).toBe(true);
        expect(isRoostBellRung({}, true)).toBe(true);
        expect(parseWayInSave({ broken: true })).toEqual(createInitialWayInSave());
    });
});

describe('way-in part lifecycle and reload recovery', () => {
    async function makeHarness() {
        const clock = new GameClock();
        const save = await openKeeper(memoryStore());
        const settings = createSettings(null);
        const events = createEvents();
        const safeSpots = createSafeSpots(() => save.safeSpot());
        const spoken: string[] = [];
        const addedFiles: unknown[] = [];
        const hints: string[] = [];
        const walks: Array<{ position: [number, number, number]; facing: number }> = [];
        const errors: string[] = [];
        const hooks: Record<string, unknown> = {};

        const shell = {
            clock,
            save,
            settings,
            events,
            safeSpots,
            stage: {
                app: { root: { findByName: () => null } },
            },
            sound: { tap: () => undefined },
            captions: {
                add(file: unknown) {
                    addedFiles.push(file);
                    return [];
                },
                setNames() {},
                async say(id: string, _values?: unknown, signal?: AbortSignal) {
                    spoken.push(id);
                    await clock.wait(100, { signal, label: `mock.say.${id}` });
                },
                speaker: { clear: () => undefined },
            },
            hook(name: string, val: unknown) {
                hooks[name] = val;
            },
            onError(msg: string) {
                errors.push(msg);
            },
        } as unknown as Shell;

        const island: StoryIsland = {
            stage: () => null,
            async walk(entry) {
                walks.push(entry);
            },
            hint(text) {
                hints.push(text);
            },
            async mill() {},
            async explore() {},
        };

        const sky = { addWorldMaterials: () => undefined } as unknown as Sky;
        await wayInPart.setUp(shell, sky, island);
        return { clock, save, spoken, addedFiles, hints, walks, errors, hooks };
    }

    it('speaks 2.01 on fresh start without invented hints, never replays heard intros on reload, and finishes immediately if rafiFinished was saved', async () => {
        const h = await makeHarness();
        expect(h.addedFiles).toHaveLength(1);

        let finished = 0;
        await wayInPart.start({ resumed: false, finished: () => { finished++; return Promise.resolve(true); } });
        expect(h.walks[0]?.position).toEqual(WAY_IN_SPOTS.dockGate);
        expect(h.hints.every((t) => t === '')).toBe(true);
        expect(getNextPlace()?.id).toBe('town');
        expect(h.spoken).toEqual(['gale-0027']);

        h.clock.advance(150);
        await h.save.settled();
        const stored = parseWayInSave(h.save.section(WAY_IN_SECTION));
        expect(stored.heardDeparture).toBe(true);

        // Reload before Rafi: spawns back at dock.gate and does NOT replay 2.01!
        await wayInPart.stop();
        h.spoken.length = 0;
        await wayInPart.start({ resumed: true, finished: () => { finished++; return Promise.resolve(true); } });
        expect(h.walks.at(-1)?.position).toEqual(WAY_IN_SPOTS.dockGate);
        expect(h.spoken).toEqual([]);

        // Reload after rafiFinished was saved (interrupted before sections.run committed): finishes immediately!
        await wayInPart.stop();
        const doneSave: WayInSave = markRafiFinished(commitBankReply(markRafiIntroDone(createInitialWayInSave()), 'many'));
        await h.save.setSection(WAY_IN_SECTION, toSaveJson(doneSave));
        await wayInPart.start({ resumed: true, finished: () => { finished++; return Promise.resolve(true); } });
        await Promise.resolve();
        expect(finished).toBe(1);
        expect(h.errors).toEqual([]);

        // stop() is idempotent.
        await wayInPart.stop();
        await wayInPart.stop();
    });

    it('retries run.finished() on the game clock when a story save fails and stops cleanly without leaks', async () => {
        const h = await makeHarness();
        const tailSave: WayInSave = {
            ...commitBankReply(markRafiIntroDone(createInitialWayInSave()), 'where'),
            heardDeparture: true,
            heardGapWarning: true,
        };
        await h.save.setSection(WAY_IN_SECTION, toSaveJson(tailSave));

        let attempts = 0;
        await wayInPart.start({
            resumed: true,
            finished: () => {
                attempts++;
                return Promise.resolve(attempts >= 2);
            },
        });
        expect(h.walks.at(-1)?.position).toEqual(WAY_IN_SPOTS.bankFoot);

        // Advance past 2.19 (100ms) + gap (260ms) + 2.20 (100ms) + lead wait (850ms) + commitOnly save microtasks.
        for (let i = 0; i < 20; i++) {
            h.clock.advance(100);
            await h.save.settled();
            await Promise.resolve();
        }
        expect(h.spoken).toEqual(['rafi-0007', 'rafi-0008']);
        expect(attempts).toBe(1);

        // Advance past 2000ms retry delay -> second attempt succeeds!
        for (let i = 0; i < 25; i++) {
            h.clock.advance(100);
            await h.save.settled();
            await Promise.resolve();
        }
        expect(attempts).toBe(2);
        expect(h.errors).toEqual([]);
    });
});
