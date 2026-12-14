// Unit tests for Part 3 (Through town): verbatim Dec 10 lines, state machine, hill exchange (3.01-3.05),
// solo scaffold detour (3.06) for Parts 2-4, Orin (3.07-3.09), Bea silence/walk-away/return/tap (3.10a/b/c,
// 3.11, 3.12), full-row calls for Part 4, Mara post-bell handoff (3.13) for Part 5, save/resume, and reset.
import { afterEach, describe, expect, it } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { createLineLibrary } from '../../library/rh-captions/index.ts';
import { validateLinesFile } from '../../library/rh-reading-lines/validate.ts';
import { createReadingSpeaker } from '../../src/captions/speaker.ts';
import { publishChildPose, type ChildPose } from '../../src/core/child-pose.ts';
import { createEvents } from '../../src/core/events.ts';
import { openKeeper, type SaveKeeper } from '../../src/core/keeper.ts';
import { getNextPlace, setNextPlace } from '../../src/core/next-place.ts';
import { memoryStore } from '../../src/core/save.ts';
import type { StoryIsland } from '../../src/game/morning/story.ts';
import type { Shell } from '../../src/game/shell.ts';
import type { Sky } from '../../src/world/sky/sky.ts';
import {
    BEA_REPLY_TEXT,
    TOWN_LINES,
    TOWN_LINES_FILE,
    TOWN_LINE_IDS,
    TOWN_SAVE_SECTION,
    TOWN_SPEAKERS,
    TOWN_SPOTS,
    getTownService,
    part as townPart,
} from '../../src/parts/town/index.ts';
import {
    MARA_HEAD_SHOULDER_BASE,
    MARA_HEIGHT,
    ORIN_HEAD_SHOULDER_BASE,
    ORIN_HEIGHT,
    measureGlanceFraming,
    solveTownGlance,
} from '../../src/parts/town/framing.ts';
import { createTownController } from '../../src/parts/town/shared.ts';
import {
    DEFAULT_TOWN_CONTEXT,
    HILL_EXCHANGE_DELAY_MS,
    INITIAL_ZONES,
    evaluateTownStep,
    freshTownSave,
    isInScaffoldZone,
    isScaffoldShut,
    markBeaLaterGreeted,
    markBeaPrompted,
    parseTownSave,
    soloRedirectNextPlace,
    type Point3,
} from '../../src/parts/town/state.ts';

function poseAt(pos: Point3, facing = 0, grounded = true): ChildPose {
    return {
        position: [pos[0], pos[1], pos[2]],
        velocity: [0, 0, 0],
        facing,
        grounded,
        onStairs: false,
        mode: 'ground',
        jumping: false,
        carried: null,
    };
}

interface Harness {
    readonly clock: GameClock;
    readonly save: SaveKeeper;
    readonly shell: Shell;
    readonly island: StoryIsland;
    readonly walkCalls: Array<{ position: [number, number, number]; facing: number }>;
    readonly hints: string[];
    readonly cueLog: string[];
    readonly errors: string[];
    readonly tapSounds: number[];
    advance(ms: number): Promise<void>;
    stepPose(pos: Point3, advanceMs?: number, facing?: number, grounded?: boolean): Promise<void>;
}

async function createHarness(): Promise<Harness> {
    const clock = new GameClock();
    const save = await openKeeper(memoryStore());
    const events = createEvents();
    const errors: string[] = [];
    const cueLog: string[] = [];
    const tapSounds: number[] = [];
    const walkCalls: Array<{ position: [number, number, number]; facing: number }> = [];
    const hints: string[] = [];

    const checked = validateLinesFile(TOWN_LINES_FILE);
    const library = createLineLibrary([{ lines: checked.lines }]);
    const speaker = createReadingSpeaker({ clock, library });
    const captions = {
        speaker,
        add(file: unknown) {
            const c = validateLinesFile(file);
            return [
                ...c.fileIssues.map((i) => `${i.path}: ${i.message}`),
                ...[...c.lineIssues.entries()].flatMap(([n, list]) => list.map((i) => `${n}: ${i.path}: ${i.message}`)),
            ];
        },
        say(id: string, values?: Readonly<Record<string, number>>, signal?: AbortSignal) {
            return speaker.say(id, { level: 'early', ...(values ? { values } : {}), ...(signal ? { signal } : {}) });
        },
        setNames() {},
        onLine: speaker.onLine,
        state: () => ({
            on: true,
            big: false,
            showing: speaker.state().plan !== null,
            line: speaker.state().plan?.line ?? null,
            speaker: speaker.state().plan?.speaker ?? null,
            words: [],
            lit: -1,
            playing: speaker.state().playing,
        }),
        missing: () => [],
    };

    const hooks: Record<string, unknown> = {};
    const shell = {
        clock,
        save,
        events,
        captions,
        sound: { tap: () => tapSounds.push(clock.now) },
        cues: {
            play: async (command: string) => {
                cueLog.push(command);
                return null;
            },
        },
        stage: {},
        hook(name: string, value: unknown) {
            hooks[name] = value;
        },
        onError(msg: string) {
            errors.push(msg);
        },
    } as unknown as Shell;

    const island: StoryIsland = {
        stage: () => null,
        async walk(entry) {
            walkCalls.push({ position: [...entry.position], facing: entry.facing });
            publishChildPose(poseAt(entry.position, entry.facing, true));
        },
        hint(text) {
            hints.push(text);
        },
        async mill() {},
        async explore() {},
    };

    async function flushMicrotasks(): Promise<void> {
        for (let i = 0; i < 6; i++) await Promise.resolve();
    }

    async function advance(ms: number): Promise<void> {
        let left = ms;
        while (left > 0) {
            const dt = Math.min(50, left);
            clock.step(dt);
            left -= dt;
            await flushMicrotasks();
        }
    }

    async function stepPose(pos: Point3, advanceMs = 150, facing = 0, grounded = true): Promise<void> {
        publishChildPose(poseAt(pos, facing, grounded));
        await advance(advanceMs);
    }

    return { clock, save, shell, island, walkCalls, hints, cueLog, errors, tapSounds, advance, stepPose };
}

afterEach(async () => {
    await townPart.stop();
    publishChildPose(null);
    setNextPlace(null);
});

describe('Part 3 (town) lines and verbatim Dec 10 edits', () => {
    it('passes reading-lines schema validation with zero issues and contains all 15 verbatim segments', () => {
        const checked = validateLinesFile(TOWN_LINES_FILE);
        expect(checked.fileIssues).toEqual([]);
        expect(checked.lineIssues.size).toBe(0);
        expect(TOWN_LINES).toHaveLength(15);
        expect(BEA_REPLY_TEXT).toBe('Who, me?');
        expect(TOWN_SPEAKERS).toMatchObject({
            tassel: 'Tassel',
            rafi: 'Rafi',
            mara: 'Mara',
            orin: 'Orin',
            bea: 'Bea',
        });

        const byId = Object.fromEntries(TOWN_LINES.map((l) => [l.id, l.text]));
        expect(byId[TOWN_LINE_IDS.tasselWaving]).toBe('Is that windmill waving at us?');
        expect(byId[TOWN_LINE_IDS.rafiWaving]).toBe(
            "It's not waving. It's broken! The wind knocked bits off it this morning. Now it wobbles, and it shakes the whole town.",
        );
        expect(byId[TOWN_LINE_IDS.maraWelcome]).toBe(
            "Is that my Skywright? Welcome! I can't come down. If I let go, this whole thing shakes loose!",
        );
        expect(byId[TOWN_LINE_IDS.rafiGearlings]).toBe('Mara! My Gearlings blew away!');
        expect(byId[TOWN_LINE_IDS.maraHelpFirst]).toBe(
            "Then go on, you should help Rafi first! The windmill's not going anywhere. And I'm not either!",
        );
        expect(byId[TOWN_LINE_IDS.maraSolo]).toBe(
            "I saw Rafi's Gearlings blow away. Go on, help her first! She's down at her roost. I'm not going anywhere.",
        );
        expect(byId[TOWN_LINE_IDS.orinAlone]).toBe('Listen. There! Just a click. The windmill is meant to go bong!');
        expect(byId[TOWN_LINE_IDS.orinFollowers]).toBe(
            "Now what's that ticking? I don't think it's my clock. It might be your little friends there!",
        );
        expect(byId[TOWN_LINE_IDS.orinAfter]).toBe('Now that is how a bell should sound.');
        expect(byId[TOWN_LINE_IDS.beaSitStill]).toBe('Sit still!');
        expect(byId[TOWN_LINE_IDS.boyWhoMe]).toBe('Who, me?');
        expect(byId[TOWN_LINE_IDS.beaScaleTips]).toBe('No, not you\u2026 The scale. Every time that windmill wobbles, it tips.');
        expect(byId[TOWN_LINE_IDS.beaFollowers]).toBe('Oh! Look at them all, in a row behind you. Like cute little ducklings.');
        expect(byId[TOWN_LINE_IDS.beaAfter]).toBe('Look at that roost. Two perfect rows! Wish my scale would sit still like that.');
        expect(byId[TOWN_LINE_IDS.maraAfter]).toBe(
            "All ten Gearlings are back home! I heard the bell from up here. This windmill's next, Skywright.",
        );

        // No parenthetical editing notes, no retired words, no male Rafi phrasing.
        for (const line of TOWN_LINES) {
            expect(line.text).not.toMatch(/[()]/);
            expect(line.text).not.toMatch(/\b(help him|He's down|perch|Nugget|Boing|Yawn)\b/i);
        }
    });
});

describe('Part 3 (town) pure state rules', () => {
    it('keeps scaffold shut before all ten are home and marks roost or bank on 3.06', () => {
        expect(isScaffoldShut(DEFAULT_TOWN_CONTEXT)).toBe(true);
        expect(isScaffoldShut({ ...DEFAULT_TOWN_CONTEXT, followers: 4 })).toBe(true);
        expect(isScaffoldShut({ ...DEFAULT_TOWN_CONTEXT, allHome: true })).toBe(false);

        expect(soloRedirectNextPlace({ ...DEFAULT_TOWN_CONTEXT, metRafiAtBank: true }).id).toBe('roost');
        expect(soloRedirectNextPlace({ ...DEFAULT_TOWN_CONTEXT, metRafiAtBank: false }).id).toBe('town');
    });

    it('enforces hysteresis on the scaffold approach zone so Mara never spams on every step', () => {
        let zones = INITIAL_ZONES;
        const save = freshTownSave();

        // Approach scaffold foot -> triggers 3.06 once.
        const step1 = evaluateTownStep({
            pos: [-94, 11.9, -47],
            save,
            ctx: DEFAULT_TOWN_CONTEXT,
            prevZones: zones,
            speaking: false,
            beaPromptVisible: false,
            inTownPart: true,
            elapsedInTownMs: 5000,
        });
        expect(step1.action).toEqual({ kind: 'scaffold-solo' });
        expect(step1.zones.inScaffoldZone).toBe(true);
        expect(step1.zones.scaffoldTriggeredThisVisit).toBe(true);
        zones = step1.zones;

        // Moving around near scaffold does NOT trigger again.
        const step2 = evaluateTownStep({
            pos: [-90, 11.5, -45],
            save,
            ctx: DEFAULT_TOWN_CONTEXT,
            prevZones: zones,
            speaking: false,
            beaPromptVisible: false,
            inTownPart: true,
            elapsedInTownMs: 8000,
        });
        expect(step2.action).toBeNull();
        expect(step2.zones.inScaffoldZone).toBe(true);
        zones = step2.zones;

        // Leave the hill cleanly -> resets latch.
        expect(isInScaffoldZone([-50, 0, 5], true)).toBe(false);
        const step3 = evaluateTownStep({
            pos: [-50, 0, 5],
            save,
            ctx: DEFAULT_TOWN_CONTEXT,
            prevZones: zones,
            speaking: false,
            beaPromptVisible: false,
            inTownPart: true,
            elapsedInTownMs: 12000,
        });
        expect(step3.zones.inScaffoldZone).toBe(false);
        expect(step3.zones.scaffoldTriggeredThisVisit).toBe(false);
        zones = step3.zones;

        // New solo approach -> triggers 3.06 again!
        const step4 = evaluateTownStep({
            pos: TOWN_SPOTS.millScaffoldFoot,
            save,
            ctx: DEFAULT_TOWN_CONTEXT,
            prevZones: zones,
            speaking: false,
            beaPromptVisible: false,
            inTownPart: true,
            elapsedInTownMs: 16000,
        });
        expect(step4.action).toEqual({ kind: 'scaffold-solo' });
    });

    it('never marks Bea 3.10 answered when a later greeting plays', () => {
        const prompted = markBeaPrompted(freshTownSave());
        expect(prompted.bea.alonePrompted).toBe(true);
        expect(prompted.bea.aloneAnswered).toBe(false);

        const withFollowers = markBeaLaterGreeted(prompted, 'with-followers');
        expect(withFollowers.bea.followers).toBe(true);
        expect(withFollowers.bea.aloneAnswered).toBe(false);

        const allHome = markBeaLaterGreeted(withFollowers, 'all-home');
        expect(allHome.bea.after).toBe(true);
        expect(allHome.bea.aloneAnswered).toBe(false);
    });

    it('parses malformed save data safely back to freshTownSave', () => {
        expect(parseTownSave(null)).toEqual(freshTownSave());
        expect(parseTownSave({ v: 99, hillExchangeDone: true })).toEqual(freshTownSave());
        const valid = parseTownSave({
            v: 1,
            hillExchangeDone: true,
            scaffoldSoloCount: 2,
            scaffoldAfterDone: false,
            orin: { alone: true, followers: false, after: false },
            bea: { alonePrompted: true, aloneAnswered: false, followers: false, after: false },
            resumePose: { position: [-64, 0, 5.2], facing: 180 },
        });
        expect(valid.hillExchangeDone).toBe(true);
        expect(valid.scaffoldSoloCount).toBe(2);
        expect(valid.bea.alonePrompted).toBe(true);
        expect(valid.bea.aloneAnswered).toBe(false);
        expect(valid.resumePose).toEqual({ position: [-64, 0, 5.2], facing: 180 });
    });
});

describe('Part 3 (town) runtime encounters and shared contracts', () => {
    it('plays the hill exchange 3.01-3.05 in exact order with Rafi and persists hillExchangeDone', async () => {
        const h = await createHarness();
        const ctrl = createTownController(h.shell);
        ctrl.enterTownPart(TOWN_SPOTS.wayBankFoot, -153);

        await h.advance(HILL_EXCHANGE_DELAY_MS + 100);
        // Wait through all 5 lines (estimated pace ~32 s max).
        await h.advance(45_000);

        expect(ctrl.state().spoken.map((s) => s.line)).toEqual([
            TOWN_LINE_IDS.tasselWaving,
            TOWN_LINE_IDS.rafiWaving,
            TOWN_LINE_IDS.maraWelcome,
            TOWN_LINE_IDS.rafiGearlings,
            TOWN_LINE_IDS.maraHelpFirst,
        ]);
        expect(ctrl.state().save.hillExchangeDone).toBe(true);
        await h.save.settled();
        expect(parseTownSave(h.save.section(TOWN_SAVE_SECTION)).hillExchangeDone).toBe(true);
        expect(h.errors).toEqual([]);
        ctrl.dispose();
    });

    it('holds Bea 3.10 through silence, hides on walk-away, re-tips & re-cues on return, and continues only after tap', async () => {
        const h = await createHarness();
        const ctrl = createTownController(h.shell);
        ctrl.enterTownPart(TOWN_SPOTS.scaleFront, 180);

        // First approach at Bea's scale -> scale tips, Bea says "Sit still!", prompt appears.
        await h.stepPose(TOWN_SPOTS.scaleFront, 4_000);
        expect(ctrl.state().spoken.map((s) => s.line)).toEqual([TOWN_LINE_IDS.beaSitStill]);
        expect(ctrl.state().beaPromptVisible).toBe(true);
        expect(ctrl.state().save.bea.alonePrompted).toBe(true);
        expect(ctrl.state().save.bea.aloneAnswered).toBe(false);

        // Silence check: wait 60 full seconds without tapping -> Bea NEVER continues!
        await h.advance(60_000);
        expect(ctrl.state().spoken.map((s) => s.line)).toEqual([TOWN_LINE_IDS.beaSitStill]);
        expect(ctrl.state().beaPromptVisible).toBe(true);
        expect(ctrl.state().save.bea.aloneAnswered).toBe(false);

        // Walk away without tapping -> prompt hides, exchange stays open for return.
        await h.stepPose([-45, 0, 14], 500);
        expect(ctrl.state().beaPromptVisible).toBe(false);
        expect(ctrl.state().save.bea.alonePrompted).toBe(true);
        expect(ctrl.state().save.bea.aloneAnswered).toBe(false);

        // Return while still in before-finds -> pan tips again first, re-cues "Sit still!" and "Who, me?".
        await h.stepPose(TOWN_SPOTS.scaleFront, 5_000);
        expect(ctrl.state().beaPromptVisible).toBe(true);
        expect(ctrl.state().spoken.map((s) => s.line)).toEqual([
            TOWN_LINE_IDS.beaSitStill,
            TOWN_LINE_IDS.beaSitStill,
        ]);
        expect(ctrl.state().save.bea.aloneAnswered).toBe(false);

        // Single tap "Who, me?" -> boy says 3.10b, then Bea says 3.10c, marking 3.10 answered.
        expect(ctrl.answerBea()).toBe(true);
        expect(h.tapSounds.length).toBe(1);
        expect(ctrl.state().beaPromptVisible).toBe(false);
        await h.advance(15_000);

        expect(ctrl.state().spoken.map((s) => s.line)).toEqual([
            TOWN_LINE_IDS.beaSitStill,
            TOWN_LINE_IDS.beaSitStill,
            TOWN_LINE_IDS.boyWhoMe,
            TOWN_LINE_IDS.beaScaleTips,
        ]);
        expect(ctrl.state().save.bea.aloneAnswered).toBe(true);

        // Walking away and returning again does NOT replay 3.10.
        await h.stepPose([-45, 0, 14], 400);
        await h.stepPose(TOWN_SPOTS.scaleFront, 4_000);
        expect(ctrl.state().spoken).toHaveLength(4);
        expect(ctrl.state().beaPromptVisible).toBe(false);
        expect(h.errors).toEqual([]);
        ctrl.dispose();
    });

    it('plays Orin 3.07/3.08/3.09 and Bea 3.11/3.12 once per matching state without auto-answering 3.10', async () => {
        const h = await createHarness();
        const ctrl = createTownController(h.shell);
        const detach = ctrl.attachPassBy({ withRafi: false, followers: 0, allHome: false });

        // Orin before-finds -> clock click + 3.07.
        await h.stepPose(TOWN_SPOTS.orin, 10_000);
        expect(h.cueLog).toContain('orin-clock-click');
        expect(ctrl.state().save.orin.alone).toBe(true);
        expect(ctrl.state().spoken.map((s) => s.line)).toEqual([TOWN_LINE_IDS.orinAlone]);

        // Leave Bea 3.10 unanswered on purpose, then gain followers.
        await h.stepPose(TOWN_SPOTS.scaleFront, 4_000);
        expect(ctrl.state().save.bea.alonePrompted).toBe(true);
        expect(ctrl.state().save.bea.aloneAnswered).toBe(false);

        // Gain followers -> prompt hides, Bea says 3.11 without answering 3.10!
        ctrl.setContext({ followers: 3 });
        await h.advance(12_000);
        expect(ctrl.state().beaPromptVisible).toBe(false);
        expect(ctrl.state().save.bea.followers).toBe(true);
        expect(ctrl.state().save.bea.aloneAnswered).toBe(false);

        // Orin with followers -> 3.08 once.
        await h.stepPose(TOWN_SPOTS.orin, 12_000);
        expect(ctrl.state().save.orin.followers).toBe(true);

        // Full-row calls supplied to Part 4 -> Orin 3.09 and Bea 3.12 sequentially, still never answering 3.10!
        const fullRows = ctrl.callFullRowGreetings();
        await h.advance(25_000);
        await fullRows;
        expect(ctrl.state().save.orin.after).toBe(true);
        expect(ctrl.state().save.bea.after).toBe(true);
        expect(ctrl.state().save.bea.aloneAnswered).toBe(false);

        expect(ctrl.state().spoken.map((s) => s.line)).toEqual([
            TOWN_LINE_IDS.orinAlone,
            TOWN_LINE_IDS.beaSitStill,
            TOWN_LINE_IDS.beaFollowers,
            TOWN_LINE_IDS.orinFollowers,
            TOWN_LINE_IDS.orinAfter,
            TOWN_LINE_IDS.beaAfter,
        ]);

        // Part 5 uphill handoff -> Mara pins sail and speaks 3.13 once.
        const maraDone = ctrl.triggerMaraAfterBell();
        await h.advance(15_000);
        expect(await maraDone).toBe(true);
        expect(ctrl.state().save.scaffoldAfterDone).toBe(true);
        expect(ctrl.state().scaffoldShut).toBe(false);
        expect(await ctrl.triggerMaraAfterBell()).toBe(false);

        detach();
        expect(ctrl.state().active).toBe(false);
        expect(h.errors).toEqual([]);
        ctrl.dispose();
    });

    it('supplies 3.06 from docking (before bank talk) and marks bank-foot or roost accordingly', async () => {
        const h = await createHarness();
        const ctrl = createTownController(h.shell);
        const detach = ctrl.attachPassBy({ withRafi: false, metRafiAtBank: false, followers: 0, allHome: false });

        // Solo uphill before meeting Rafi at bank -> 3.06 marks bank-foot ('town').
        await h.stepPose(TOWN_SPOTS.millScaffoldFoot, 15_000);
        expect(ctrl.state().save.scaffoldSoloCount).toBe(1);
        expect(ctrl.state().spoken.map((s) => s.line)).toEqual([TOWN_LINE_IDS.maraSolo]);
        expect(getNextPlace()?.id).toBe('town');

        // Leave hill, meet Rafi at bank, return uphill -> 3.06 marks Rafi's roost ('roost').
        ctrl.setContext({ metRafiAtBank: true });
        await h.stepPose([-40, 0, 8], 400);
        await h.stepPose(TOWN_SPOTS.millScaffoldFoot, 15_000);
        expect(ctrl.state().save.scaffoldSoloCount).toBe(2);
        expect(ctrl.state().spoken.map((s) => s.line)).toEqual([TOWN_LINE_IDS.maraSolo, TOWN_LINE_IDS.maraSolo]);
        expect(getNextPlace()?.id).toBe('roost');

        detach();
        ctrl.dispose();
    });

    it('wires Part 3 lifecycle: start, mid-part resumePose, arrival finish + retry, new-player reset, idempotent stop', async () => {
        const h = await createHarness();
        await townPart.setUp(h.shell, {} as Sky, h.island);
        const svc = getTownService();
        expect(svc).not.toBeNull();

        // Seed a saved mid-part pose and verify resumed=true spawns there.
        await h.save.setSection(TOWN_SAVE_SECTION, {
            ...freshTownSave(),
            orin: { alone: true, followers: false, after: false },
            resumePose: { position: [-64, 0, 5.2], facing: 180 },
        });
        let finishAttempts = 0;
        await townPart.start({
            resumed: true,
            async finished() {
                finishAttempts++;
                return finishAttempts >= 2;
            },
        });
        expect(h.walkCalls[0]?.position).toEqual([-64, 0, 5.2]);
        expect(h.walkCalls[0]?.facing).toBe(180);
        expect(h.hints.at(-1)).toBe('');

        // Arrive grounded at roost.front -> first finish() returns false, retries after 2 s and succeeds!
        await h.stepPose(TOWN_SPOTS.roostFront, 200, 180, true);
        expect(finishAttempts).toBe(1);
        await h.advance(2_200);
        expect(finishAttempts).toBe(2);
        await h.save.settled();
        const savedAfter = parseTownSave(h.save.section(TOWN_SAVE_SECTION));
        expect(savedAfter.resumePose).toBeNull();
        expect(savedAfter.orin.alone).toBe(true);

        // Idempotent stop.
        await townPart.stop();
        await townPart.stop();

        // New player event clears in-memory state cleanly.
        await h.save.startOver();
        await h.shell.events.emit('new-player');
        expect(svc?.state().save).toEqual(freshTownSave());
        expect(h.errors).toEqual([]);
    });
});

describe('Part 3 (town) two-shot glance framing solver', () => {
    // Simple slope matching Haven's west windmill hill (~0.49 grade dropping west of -95.2).
    const hillFloor = (x: number, _z: number): number => (x < -86 ? Math.max(0, 12.0 - Math.max(0, -95.0 - x) * 0.49) : 0);

    it('frames the boy whole-body clear of captions with Mara readable on the upper scaffold (3.06 & 3.13)', () => {
        for (const boyPos of [
            TOWN_SPOTS.millScaffoldFoot,
            [-97.5, 11.1, -47.6] as Point3,
            [-99.6, 10.25, -47.6] as Point3,
        ]) {
            const pose = solveTownGlance({
                id: 'mara-scaffold',
                childPos: boyPos,
                speakerPos: TOWN_SPOTS.millMara,
                floorAt: hillFloor,
                aspect: 16 / 9,
            });
            // Low behind the boy: camera sits safely above local terrain and below Mara.
            expect(pose.eye[1]).toBeGreaterThanOrEqual(hillFloor(pose.eye[0], pose.eye[2]) + 0.5);
            expect(pose.eye[1]).toBeLessThan(TOWN_SPOTS.millMara[1] - 4);

            const m1080 = measureGlanceFraming({
                pose,
                boyPos,
                speakerPos: TOWN_SPOTS.millMara,
                speakerHeight: MARA_HEIGHT,
                speakerHeadShoulderBase: MARA_HEAD_SHOULDER_BASE,
                viewportWidth: 1920,
                viewportHeight: 1080,
            });
            expect(m1080).not.toBeNull();
            expect(m1080!.boy.inFrame).toBe(true);
            expect(m1080!.boy.clearOfCaption).toBe(true);
            expect(m1080!.speaker.headShouldersInFrame).toBe(true);
            expect(m1080!.speaker.heightPx).toBeGreaterThanOrEqual(120);
        }
    });

    it('frames the boy whole-body clear of captions with Orin at the clock tower and windmill (3.07)', () => {
        for (const boyPos of [
            [-75.8, 0.05, 13.4] as Point3,
            [-78.0, 0.0, 11.5] as Point3,
            [-74.5, 0.0, 11.0] as Point3,
        ]) {
            const pose = solveTownGlance({
                id: 'orin-clock-mill',
                childPos: boyPos,
                speakerPos: TOWN_SPOTS.orin,
                floorAt: () => 0,
                aspect: 16 / 9,
            });
            const m1080 = measureGlanceFraming({
                pose,
                boyPos,
                speakerPos: TOWN_SPOTS.orin,
                speakerHeight: ORIN_HEIGHT,
                speakerHeadShoulderBase: ORIN_HEAD_SHOULDER_BASE,
                viewportWidth: 1920,
                viewportHeight: 1080,
            });
            expect(m1080).not.toBeNull();
            expect(m1080!.boy.inFrame).toBe(true);
            expect(m1080!.boy.clearOfCaption).toBe(true);
            expect(m1080!.speaker.headShouldersInFrame).toBe(true);
            expect(m1080!.speaker.heightPx).toBeGreaterThanOrEqual(160);
        }
    });

    it('frames the boy whole-body clear of captions with Mara on the distant scaffold during 3.03', () => {
        for (const boyPos of [TOWN_SPOTS.wayBankFoot, [3.2, 0, 11.2] as Point3]) {
            const pose = solveTownGlance({
                id: 'mara-scaffold',
                childPos: boyPos,
                speakerPos: TOWN_SPOTS.millMara,
                floorAt: () => 0,
                aspect: 16 / 9,
            });
            const m1080 = measureGlanceFraming({
                pose,
                boyPos,
                speakerPos: TOWN_SPOTS.millMara,
                speakerHeight: MARA_HEIGHT,
                speakerHeadShoulderBase: MARA_HEAD_SHOULDER_BASE,
                viewportWidth: 1920,
                viewportHeight: 1080,
            });
            expect(m1080).not.toBeNull();
            expect(m1080!.boy.inFrame).toBe(true);
            expect(m1080!.boy.clearOfCaption).toBe(true);
            expect(m1080!.speaker.headShouldersInFrame).toBe(true);
            expect(m1080!.speaker.heightPx).toBeGreaterThanOrEqual(18);
        }
    });
});
