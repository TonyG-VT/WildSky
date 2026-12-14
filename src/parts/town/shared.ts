// Runtime controller and shared encounter service for Part 3 (Through town).
// Supplies:
// - 3.01–3.05 hill/scaffold exchange with Rafi during Part 3
// - 3.06 solo scaffold detour (shut scaffold + map mark) to Parts 2–4
// - Orin (3.07–3.09) and Bea (3.10a/b/c, 3.11, 3.12) state-based greetings
// - Full-row calls (3.09 and 3.12) to Part 4 while both full rows are still in view
// - Mara post-bell uphill handoff (3.13, pins sail) to Part 5
// All timing runs on shell.clock (zero wall-clock timers).
import { isClockCancelled } from '../../../library/rh-game-clock/index.ts';
import { onChildPose, type ChildPose } from '../../core/child-pose.ts';
import { checkpointBelongsToPlayer } from '../../core/fresh-player.ts';
import { setNextPlace } from '../../core/next-place.ts';
import { StaleSaveError } from '../../core/save.ts';
import type { StoryIsland } from '../../game/morning/story.ts';
import type { Shell } from '../../game/shell.ts';
import { TOWN_LINE_IDS, type TownLineId } from './lines.ts';
import { createBeaReplyPrompt, type BeaReplyPrompt } from './prompt.ts';
import { createTownStage, type TownFramingSpeaker, type TownStage } from './stage.ts';
import type { GlanceFramingMeasurement } from './framing.ts';
import {
    DEFAULT_TOWN_CONTEXT,
    INITIAL_ZONES,
    TOWN_SAVE_SECTION,
    TOWN_SPOTS,
    evaluateTownStep,
    flatDistance,
    freshTownSave,
    isScaffoldShut,
    markBeaAnswered,
    markBeaLaterGreeted,
    markBeaPrompted,
    markHillExchangeDone,
    markOrinGreeted,
    markScaffoldAfterDone,
    markScaffoldSolo,
    parseTownSave,
    soloRedirectNextPlace,
    townEncounterPhase,
    withResumePose,
    type Point3,
    type TownEncounterPhase,
    type TownSave,
    type TownWorldContext,
    type ZoneMembership,
} from './state.ts';

export interface TownSpokenRecord {
    readonly line: TownLineId;
    readonly atMs: number;
}

export interface TownSnapshot {
    readonly active: boolean;
    readonly inTownPart: boolean;
    readonly phase: TownEncounterPhase;
    readonly scaffoldShut: boolean;
    readonly speaking: TownLineId | null;
    readonly beaPromptVisible: boolean;
    readonly context: TownWorldContext;
    readonly save: TownSave;
    readonly zones: ZoneMembership;
    readonly stage: ReturnType<TownStage['read']>;
    readonly spoken: readonly TownSpokenRecord[];
}

export interface TownSharedService {
    /** Updates live town world context from Part 2, Part 4 (followers/allHome), or Part 5/6. */
    setContext(patch: Partial<TownWorldContext>): void;
    /** Attaches shared town encounters (3.06, Orin, Bea, 3.13) while another part walks on part.island. */
    attachPassBy(context?: Partial<TownWorldContext>): () => void;
    /** Supplies 3.06 (Mara solo scaffold detour) directly to Parts 2–4. Marks Rafi's roost or bank on the map. */
    triggerScaffoldSolo(): Promise<boolean>;
    /** Supplies full-row calls (Orin 3.09 and Bea 3.12) to Part 4 while the two full rows are still in view. */
    callFullRowGreetings(): Promise<void>;
    /** Individual full-row call for Orin (3.09), if Part 4 paces Orin and Bea separately. */
    triggerOrinAllHome(): Promise<boolean>;
    /** Individual full-row call for Bea (3.12), if Part 4 paces Orin and Bea separately. */
    triggerBeaAllHome(): Promise<boolean>;
    /** Supplies Mara's post-bell uphill call (3.13, pins sail) to Part 5. */
    triggerMaraAfterBell(): Promise<boolean>;
    /** Triggers the single-tap "Who, me?" reply if Bea is currently waiting for the boy. */
    answerBea(): boolean;
    /** Resets in-memory state (e.g. on New player / Start over). */
    reset(): void;
    /** Current observable snapshot for tests and sibling parts. */
    state(): TownSnapshot;
    /** Measures exact projected bounds of the boy and speaker on the live rendered camera against the caption box. */
    measureFraming(speaker: TownFramingSpeaker): GlanceFramingMeasurement | null;
}

export interface TownController extends TownSharedService {
    /** Starts Part 3's own session (enables 3.01–3.05 hill exchange and mid-part pose checkpoints). */
    enterTownPart(initialPose: Point3, facing: number): void;
    /** Ends Part 3's own session cleanly (preserves saved town greeting flags). */
    leaveTownPart(clearResumePose: boolean): void;
    /** Full teardown (for tests / page cleanup). */
    dispose(): void;
}

const POSE_CHECKPOINT_MIN_DIST = 4.0;
const POSE_CHECKPOINT_MIN_MS = 2500;
const RETURN_TIP_PAUSE_MS = 480;
const INTER_LINE_BEAT_MS = 260;

export function createTownController(shell: Shell, island?: StoryIsland): TownController {
    let ctx: TownWorldContext = { ...DEFAULT_TOWN_CONTEXT };
    let save: TownSave = readSaved();
    let openedForPlayer = shell.save?.current().player ?? '';

    let inTownPart = false;
    let passByHolders = 0;
    let mounted = false;

    let zones: ZoneMembership = { ...INITIAL_ZONES };
    let lastPos: Point3 = [...TOWN_SPOTS.wayBankFoot];
    let lastFacing = -153.57;
    let lastGrounded = true;
    let lastSavedPoseAt: Point3 = [...TOWN_SPOTS.wayBankFoot];
    let lastPoseCheckpointMs = -Infinity;
    let enteredTownAtMs = 0;

    let speakingLine: TownLineId | null = null;
    let speakingSpeaker: string | null = null;
    let speechAbort: AbortController | null = null;
    const spoken: TownSpokenRecord[] = [];

    let prompt: BeaReplyPrompt | null = null;
    let stage: TownStage | null = null;
    let offPose: (() => void) | null = null;
    let offTick: (() => void) | null = null;

    function readSaved(): TownSave {
        return parseTownSave(shell.save?.section(TOWN_SAVE_SECTION));
    }

    function syncPlayerFromSave(): void {
        const currentPlayer = shell.save?.current().player ?? '';
        if (currentPlayer !== openedForPlayer) {
            openedForPlayer = currentPlayer;
            save = readSaved();
            spoken.length = 0;
            zones = { ...INITIAL_ZONES };
        }
    }

    function currentResumePose(): TownSave['resumePose'] {
        return {
            position: [
                Math.round(lastPos[0] * 1000) / 1000,
                Math.round(lastPos[1] * 1000) / 1000,
                Math.round(lastPos[2] * 1000) / 1000,
            ],
            facing: Math.round(lastFacing * 100) / 100,
        };
    }

    function persistSave(next: TownSave, stampPose = false): void {
        let toStore = next;
        if (stampPose && inTownPart && lastGrounded) {
            toStore = withResumePose(next, currentResumePose());
            lastSavedPoseAt = [...lastPos];
            lastPoseCheckpointMs = shell.clock.now;
        }
        save = toStore;
        if (!shell.save) return;
        const currentPlayer = shell.save.current().player;
        if (!checkpointBelongsToPlayer(openedForPlayer, currentPlayer)) return;
        const plain = JSON.parse(JSON.stringify(toStore));
        void shell.save.setSection(TOWN_SAVE_SECTION, plain).catch((err) => {
            if (err instanceof StaleSaveError) return;
            shell.onError?.(`town save: ${err instanceof Error ? err.message : String(err)}`);
        });
    }

    function cancelSpeech(): void {
        if (speechAbort) {
            speechAbort.abort();
            speechAbort = null;
        }
        speakingLine = null;
        speakingSpeaker = null;
        stage?.cancelLookGlance();
        shell.captions?.speaker.clear();
    }

    function ensureMounted(): void {
        if (mounted) return;
        mounted = true;
        syncPlayerFromSave();
        save = readSaved();
        if (!prompt) {
            prompt = createBeaReplyPrompt({
                onTapSound: () => shell.sound?.tap(),
                isPaused: () => Boolean(shell.clock?.paused),
            });
        }
        if (!stage) {
            stage = createTownStage(shell, island);
            stage.setMaraPinned(save.scaffoldAfterDone);
        }
        stage.update(0, shell.clock.now / 1000, lastPos, ctx, townEncounterPhase(ctx), speakingSpeaker);
        offPose = onChildPose((pose: ChildPose | null) => {
            if (!pose) return;
            lastPos = [pose.position[0], pose.position[1], pose.position[2]];
            lastFacing = pose.facing;
            lastGrounded = pose.grounded;
        });
        offTick = shell.clock.on('tick', ({ dt }) => {
            if (!mounted) return;
            step(dt);
        });
    }

    function maybeUnmount(): void {
        if (inTownPart || passByHolders > 0) return;
        if (!mounted) return;
        mounted = false;
        cancelSpeech();
        prompt?.hide();
        offPose?.();
        offPose = null;
        offTick?.();
        offTick = null;
        stage?.dispose();
        stage = null;
        zones = { ...INITIAL_ZONES };
    }

    async function speakLine(lineId: TownLineId, speaker: string, signal: AbortSignal): Promise<boolean> {
        if (signal.aborted) return false;
        speakingLine = lineId;
        speakingSpeaker = speaker;
        spoken.push({ line: lineId, atMs: shell.clock.now });
        try {
            await shell.captions.say(lineId, undefined, signal);
            return !signal.aborted;
        } catch (err) {
            if (signal.aborted || isClockCancelled(err)) return false;
            shell.onError?.(`town line ${lineId}: ${err instanceof Error ? err.message : String(err)}`);
            return false;
        }
    }

    async function waitBeat(ms: number, signal: AbortSignal): Promise<boolean> {
        if (signal.aborted) return false;
        try {
            await shell.clock.wait(ms, { signal, label: 'town.beat' });
            return !signal.aborted;
        } catch (err) {
            if (signal.aborted || isClockCancelled(err)) return false;
            throw err;
        }
    }

    async function runSpeech(task: (signal: AbortSignal) => Promise<void>): Promise<void> {
        if (speakingLine !== null || speechAbort !== null) return;
        const controller = new AbortController();
        speechAbort = controller;
        try {
            await task(controller.signal);
        } finally {
            if (speechAbort === controller) {
                speechAbort = null;
                speakingLine = null;
                speakingSpeaker = null;
                stage?.cancelLookGlance();
            }
        }
    }

    function showBeaReplyButton(): void {
        if (!prompt || !mounted) return;
        if (townEncounterPhase(ctx) !== 'before-finds' || save.bea.aloneAnswered) return;
        prompt.show(() => {
            void handleBeaReplyTapped();
        });
    }

    async function handleBeaReplyTapped(): Promise<void> {
        if (!mounted) return;
        if (save.bea.aloneAnswered) return;
        // Interrupt nothing else, wait cleanly if somehow busy; in normal play Bea is silent waiting for tap.
        if (speechAbort) cancelSpeech();
        await runSpeech(async (signal) => {
            const saidBoy = await speakLine(TOWN_LINE_IDS.boyWhoMe, 'child', signal);
            if (!saidBoy) return;
            if (!(await waitBeat(INTER_LINE_BEAT_MS, signal))) return;
            stage?.tipScale(14);
            const saidBea = await speakLine(TOWN_LINE_IDS.beaScaleTips, 'bea', signal);
            if (!saidBea) return;
            persistSave(markBeaAnswered(save), true);
        });
    }

    function playSoundSafe(command: string, scale = 1): void {
        if (!shell.cues) return;
        void shell.cues.play(command, { scale }).catch(() => undefined);
    }

    async function runHillExchange(): Promise<void> {
        const stillInOpeningLane = (): boolean =>
            !zones.nearBea && !zones.nearOrin && !zones.inScaffoldZone && flatDistance(lastPos, TOWN_SPOTS.wayBankFoot) <= 28;
        await runSpeech(async (signal) => {
            if (!(await speakLine(TOWN_LINE_IDS.tasselWaving, 'tassel', signal))) return;
            if (!stillInOpeningLane() || !(await waitBeat(INTER_LINE_BEAT_MS, signal))) return;
            if (!(await speakLine(TOWN_LINE_IDS.rafiWaving, 'rafi', signal))) return;
            if (!stillInOpeningLane() || !(await waitBeat(INTER_LINE_BEAT_MS, signal))) return;
            // Show Mara high on the scaffold (<= 5 s, skippable, framing the boy with the speaker).
            if (flatDistance(lastPos, TOWN_SPOTS.roostFront) > 5.0) {
                stage?.startLookGlance('mara-scaffold', TOWN_SPOTS.millMara, 3.8);
            }
            if (!(await speakLine(TOWN_LINE_IDS.maraWelcome, 'mara', signal))) return;
            if (!stillInOpeningLane() || !(await waitBeat(INTER_LINE_BEAT_MS, signal))) return;
            if (!(await speakLine(TOWN_LINE_IDS.rafiGearlings, 'rafi', signal))) return;
            if (!stillInOpeningLane() || !(await waitBeat(INTER_LINE_BEAT_MS, signal))) return;
            if (!(await speakLine(TOWN_LINE_IDS.maraHelpFirst, 'mara', signal))) return;
            persistSave(markHillExchangeDone(save), true);
        });
    }

    async function runScaffoldSolo(): Promise<boolean> {
        if (!isScaffoldShut(ctx)) return false;
        if (speakingLine !== null || speechAbort !== null) return false;
        let completed = false;
        await runSpeech(async (signal) => {
            stage?.startLookGlance('mara-scaffold', TOWN_SPOTS.millMara, 3.6);
            const ok = await speakLine(TOWN_LINE_IDS.maraSolo, 'mara', signal);
            if (!ok) return;
            completed = true;
            persistSave(markScaffoldSolo(save), true);
            setNextPlace(soloRedirectNextPlace(ctx));
        });
        return completed;
    }

    async function runMaraAfterBell(): Promise<boolean> {
        if (save.scaffoldAfterDone || ctx.millFixed) return false;
        if (!ctx.allHome) ctx = { ...ctx, allHome: true };
        if (speakingLine !== null || speechAbort !== null) return false;
        let completed = false;
        await runSpeech(async (signal) => {
            stage?.setMaraPinned(true);
            stage?.startLookGlance('mara-scaffold', TOWN_SPOTS.millMara, 3.8);
            const ok = await speakLine(TOWN_LINE_IDS.maraAfter, 'mara', signal);
            if (!ok) return;
            completed = true;
            persistSave(markScaffoldAfterDone(save), true);
        });
        return completed;
    }

    async function runOrin(phase: TownEncounterPhase): Promise<boolean> {
        if (phase === 'before-finds' && save.orin.alone) return false;
        if (phase === 'with-followers' && save.orin.followers) return false;
        if (phase === 'all-home' && save.orin.after) return false;
        if (speakingLine !== null || speechAbort !== null) return false;

        let completed = false;
        await runSpeech(async (signal) => {
            const lineId =
                phase === 'before-finds'
                    ? TOWN_LINE_IDS.orinAlone
                    : phase === 'with-followers'
                      ? TOWN_LINE_IDS.orinFollowers
                      : TOWN_LINE_IDS.orinAfter;
            if (phase === 'before-finds') {
                playSoundSafe('orin-clock-click', 0.9);
                stage?.pulseClockClick();
                stage?.startLookGlance('orin-clock-mill', TOWN_SPOTS.orin, 3.6);
            }
            const ok = await speakLine(lineId, 'orin', signal);
            if (!ok) return;
            completed = true;
            persistSave(markOrinGreeted(save, phase), true);
        });
        return completed;
    }

    async function runBeaAloneStart(): Promise<void> {
        await runSpeech(async (signal) => {
            stage?.tipScale(18);
            playSoundSafe('scale-too-light', 0.55);
            if (!(await waitBeat(220, signal))) return;
            const ok = await speakLine(TOWN_LINE_IDS.beaSitStill, 'bea', signal);
            if (!ok) return;
            persistSave(markBeaPrompted(save), true);
            if (zones.nearBea && townEncounterPhase(ctx) === 'before-finds' && !save.bea.aloneAnswered) {
                showBeaReplyButton();
            }
        });
    }

    async function runBeaAloneReturn(): Promise<void> {
        await runSpeech(async (signal) => {
            // PLAY-ORDER NOTES: "Hold Bea's unfinished exchange until a tap, even after leaving and returning.
            // Show the tipped pan again first."
            stage?.tipScale(18);
            playSoundSafe('scale-too-light', 0.55);
            if (!(await waitBeat(RETURN_TIP_PAUSE_MS, signal))) return;
            const ok = await speakLine(TOWN_LINE_IDS.beaSitStill, 'bea', signal);
            if (!ok) return;
            if (zones.nearBea && townEncounterPhase(ctx) === 'before-finds' && !save.bea.aloneAnswered) {
                showBeaReplyButton();
            }
        });
    }

    async function runBeaLater(phase: 'with-followers' | 'all-home'): Promise<boolean> {
        if (phase === 'with-followers' && save.bea.followers) return false;
        if (phase === 'all-home' && save.bea.after) return false;
        if (speakingLine !== null || speechAbort !== null) return false;
        prompt?.hide();
        let completed = false;
        await runSpeech(async (signal) => {
            const lineId = phase === 'with-followers' ? TOWN_LINE_IDS.beaFollowers : TOWN_LINE_IDS.beaAfter;
            const ok = await speakLine(lineId, 'bea', signal);
            if (!ok) return;
            completed = true;
            // IMPORTANT: markBeaLaterGreeted NEVER sets aloneAnswered=true!
            persistSave(markBeaLaterGreeted(save, phase), true);
        });
        return completed;
    }

    function maybeCheckpointPose(): void {
        if (!inTownPart || !lastGrounded) return;
        const now = shell.clock.now;
        if (now - lastPoseCheckpointMs < POSE_CHECKPOINT_MIN_MS) return;
        if (flatDistance(lastPos, lastSavedPoseAt) < POSE_CHECKPOINT_MIN_DIST) return;
        lastSavedPoseAt = [...lastPos];
        lastPoseCheckpointMs = now;
        persistSave(withResumePose(save, currentResumePose()));
    }

    function step(dtMs: number): void {
        syncPlayerFromSave();
        const phase = townEncounterPhase(ctx);
        stage?.update(dtMs / 1000, shell.clock.now / 1000, lastPos, ctx, phase, speakingSpeaker);

        const evaluation = evaluateTownStep({
            pos: lastPos,
            save,
            ctx,
            prevZones: zones,
            speaking: speakingLine !== null || speechAbort !== null,
            beaPromptVisible: prompt?.visible() ?? false,
            inTownPart,
            elapsedInTownMs: shell.clock.now - enteredTownAtMs,
        });
        zones = evaluation.zones;
        if (evaluation.hideBeaPrompt) {
            prompt?.hide();
        }
        if (evaluation.action) {
            switch (evaluation.action.kind) {
                case 'hill-exchange':
                    void runHillExchange();
                    break;
                case 'scaffold-solo':
                    void runScaffoldSolo();
                    break;
                case 'mara-after':
                    void runMaraAfterBell();
                    break;
                case 'orin':
                    void runOrin(evaluation.action.phase);
                    break;
                case 'bea-alone-start':
                    void runBeaAloneStart();
                    break;
                case 'bea-alone-return':
                    void runBeaAloneReturn();
                    break;
                case 'bea-followers':
                    void runBeaLater('with-followers');
                    break;
                case 'bea-after':
                    void runBeaLater('all-home');
                    break;
            }
        }
        maybeCheckpointPose();
    }

    return {
        enterTownPart(initialPose, facing) {
            syncPlayerFromSave();
            inTownPart = true;
            lastPos = [...initialPose];
            lastFacing = facing;
            lastGrounded = true;
            lastSavedPoseAt = [...initialPose];
            lastPoseCheckpointMs = shell.clock.now;
            enteredTownAtMs = shell.clock.now;
            zones = { ...INITIAL_ZONES };
            ctx = { ...ctx, withRafi: true, metRafiAtBank: true, millFixed: false };
            ensureMounted();
        },

        leaveTownPart(clearResumePose) {
            inTownPart = false;
            if (clearResumePose && save.resumePose !== null) {
                persistSave(withResumePose(save, null));
            }
            cancelSpeech();
            prompt?.hide();
            maybeUnmount();
        },

        setContext(patch) {
            ctx = { ...ctx, ...patch };
            if (townEncounterPhase(ctx) !== 'before-finds') {
                prompt?.hide();
            }
        },

        attachPassBy(contextPatch) {
            if (contextPatch) ctx = { ...ctx, ...contextPatch };
            passByHolders++;
            ensureMounted();
            let detached = false;
            return () => {
                if (detached) return;
                detached = true;
                passByHolders = Math.max(0, passByHolders - 1);
                maybeUnmount();
            };
        },

        async triggerScaffoldSolo() {
            ensureMounted();
            return runScaffoldSolo();
        },

        async callFullRowGreetings() {
            ensureMounted();
            ctx = { ...ctx, allHome: true };
            prompt?.hide();
            if (!save.orin.after) {
                await runOrin('all-home');
                if (mounted && !save.bea.after) {
                    const pause = new AbortController();
                    try {
                        await shell.clock.wait(450, { signal: pause.signal, label: 'town.full-row.gap' });
                    } catch {
                        // cancelled
                    }
                }
            }
            if (mounted && !save.bea.after) {
                await runBeaLater('all-home');
            }
        },

        async triggerOrinAllHome() {
            ensureMounted();
            ctx = { ...ctx, allHome: true };
            return runOrin('all-home');
        },

        async triggerBeaAllHome() {
            ensureMounted();
            ctx = { ...ctx, allHome: true };
            return runBeaLater('all-home');
        },

        async triggerMaraAfterBell() {
            ensureMounted();
            return runMaraAfterBell();
        },

        answerBea() {
            return prompt?.trigger() ?? false;
        },

        reset() {
            cancelSpeech();
            prompt?.hide();
            ctx = { ...DEFAULT_TOWN_CONTEXT };
            save = freshTownSave();
            openedForPlayer = shell.save?.current().player ?? '';
            zones = { ...INITIAL_ZONES };
            spoken.length = 0;
            stage?.setMaraPinned(false);
        },

        state() {
            return {
                active: mounted,
                inTownPart,
                phase: townEncounterPhase(ctx),
                scaffoldShut: isScaffoldShut(ctx),
                speaking: speakingLine,
                beaPromptVisible: prompt?.visible() ?? false,
                context: { ...ctx },
                save,
                zones: { ...zones },
                stage: stage?.read() ?? {
                    mounted: false,
                    scaleTiltDeg: 0,
                    scaleTips: 0,
                    clockClicks: 0,
                    maraPinned: false,
                    scaffoldBarrierVisible: false,
                    activeGlance: null,
                    glanceWeight: 0,
                    lastGlanceCancelMs: null,
                    rafiPosition: null,
                },
                spoken: spoken.slice(),
            };
        },

        measureFraming(speaker) {
            return stage?.measureFraming(speaker) ?? null;
        },

        dispose() {
            inTownPart = false;
            passByHolders = 0;
            cancelSpeech();
            prompt?.destroy();
            prompt = null;
            mounted = true;
            maybeUnmount();
        },
    };
}
