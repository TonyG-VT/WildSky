// Part 2 (way-in): The way in, and Rafi.
// Plays from dock.gate [30, 1.027, 12.3] across the unmarked 1.40 m plank gap, three crates,
// and grassy bank slide to Rafi's encounter and optional replies at way.bank-foot [5.5673, -0.002, 13],
// plus return visits to Captain Gale (2.06-2.08) and Mara's solo scaffold detour (3.06).
import { isClockCancelled } from '../../../library/rh-game-clock/index.ts';
import { onChildPose, readChildPose, type ChildPose } from '../../core/child-pose.ts';
import { getNextPlace, setNextPlace, type NextPlace } from '../../core/next-place.ts';
import { nextPlaceOf } from '../../core/story-run.ts';
import type { StoryIsland } from '../../game/morning/story.ts';
import type { Shell } from '../../game/shell.ts';
import type { Sky } from '../../world/sky/sky.ts';
import { storyPart } from '../card.ts';
import type { Part, PartRun } from '../part.ts';
import {
    LINE_IDS,
    WAY_IN_LINES_FILE,
    WAY_IN_SPEAKER_NAMES,
    lineSpecOf,
    replyOptionOf,
    type BankReplyChoice,
    type BankReplyOption,
} from './lines.ts';
import { mountReplyPicker, type ReplyPicker } from './replies.ts';
import { mountWayInStage, type WayInStage } from './stage.ts';
import {
    WAY_IN_SECTION,
    WAY_IN_SPOTS,
    commitBankReply,
    createInitialWayInSave,
    createWayInRuntime,
    initialSpawnFor,
    isRoostBellRung,
    markDepartureHeard,
    markRafiAnswerHeard,
    markRafiFinished,
    markRafiIntroDone,
    markRafiLeadHeard,
    parseWayInSave,
    stepWayIn,
    toSaveJson,
    type WayInRuntime,
    type WayInSave,
} from './state.ts';

const BETWEEN_LINES_MS = 260;
const FINISH_RETRY_MS = 2000;
const LEAD_WAIT_MS = 850;

export interface SpokenRecord {
    readonly id: string;
    readonly scriptId: string;
    readonly speaker: string;
    readonly atMs: number;
}

const TOWN_SPOT: NextPlace = nextPlaceOf(storyPart('town'))!;
const ROOST_SPOT: NextPlace = nextPlaceOf(storyPart('roost'))!;

let shellRef: Shell | null = null;
let skyRef: Sky | null = null;
let islandRef: StoryIsland | undefined;

let active = false;
let currentRun: PartRun | null = null;
let state: WayInSave = createInitialWayInSave();
let runtime: WayInRuntime = createWayInRuntime(state, false);
let stage: WayInStage | null = null;
let picker: ReplyPicker | null = null;
let visitAbort: AbortController | null = null;
let speechAbort: AbortController | null = null;
let offPose: (() => void) | null = null;
let offTick: (() => void) | null = null;
let offReturn: (() => void) | null = null;
let offSettings: (() => void) | null = null;
let offNewPlayer: (() => void) | null = null;
let finishPending = false;
let commitInFlight = false;
let bellRungOverride: boolean | null = null;
let spokenLog: SpokenRecord[] = [];
let currentPose: ChildPose | null = null;

function isAbort(err: unknown, signal?: AbortSignal): boolean {
    return Boolean(signal?.aborted) || isClockCancelled(err);
}

function bellRungNow(): boolean {
    if (!shellRef) return Boolean(bellRungOverride);
    return isRoostBellRung(shellRef.save.current().sections, bellRungOverride);
}

function saveProgress(next: WayInSave, commitOnly = false, onRetry?: () => Promise<void>): Promise<boolean> {
    if (!shellRef) return Promise.resolve(true);
    const payload = toSaveJson(next);
    return shellRef.save
        .setSection(WAY_IN_SECTION, payload, {
            commitOnly,
            ...(onRetry ? { onRetry } : {}),
        })
        .then(
            () => true,
            () => false,
        );
}

function persistState(next: WayInSave): void {
    state = next;
    void saveProgress(next, false);
}

function cancelSpeech(): void {
    if (speechAbort) {
        speechAbort.abort();
        speechAbort = null;
    }
    shellRef?.captions.speaker.clear();
    stage?.setActiveSpeaker(null);
}

async function speakLine(lineId: string, signal: AbortSignal): Promise<boolean> {
    if (!shellRef || signal.aborted || !active) return false;
    const spec = lineSpecOf(lineId);
    stage?.setActiveSpeaker(spec?.speaker ?? null);
    spokenLog.push({
        id: lineId,
        scriptId: spec?.scriptId ?? lineId,
        speaker: spec?.speaker ?? '',
        atMs: shellRef.clock.now,
    });
    try {
        await shellRef.captions.say(lineId, undefined, signal);
        return !signal.aborted && active;
    } catch (err) {
        if (isAbort(err, signal)) return false;
        shellRef.onError(`way-in speech ${lineId}: ${err instanceof Error ? err.message : String(err)}`);
        return false;
    } finally {
        if (!signal.aborted) stage?.setActiveSpeaker(null);
    }
}

async function waitClock(ms: number, label: string, signal: AbortSignal): Promise<boolean> {
    if (!shellRef || signal.aborted || !active) return false;
    try {
        await shellRef.clock.wait(ms, { signal, label });
        return !signal.aborted && active;
    } catch (err) {
        if (isAbort(err, signal)) return false;
        throw err;
    }
}

function runSpeechSequence(lines: readonly string[], onComplete?: () => void): void {
    if (!active || !visitAbort) return;
    cancelSpeech();
    const controller = new AbortController();
    speechAbort = controller;
    const visitSignal = visitAbort.signal;
    const onVisitAbort = (): void => controller.abort();
    visitSignal.addEventListener('abort', onVisitAbort, { once: true });

    void (async () => {
        try {
            for (let i = 0; i < lines.length; i++) {
                const ok = await speakLine(lines[i]!, controller.signal);
                if (!ok) return;
                if (i + 1 < lines.length) {
                    const paused = await waitClock(BETWEEN_LINES_MS, `way-in.gap.${lines[i]}`, controller.signal);
                    if (!paused) return;
                }
            }
            if (!controller.signal.aborted && active) onComplete?.();
        } finally {
            visitSignal.removeEventListener('abort', onVisitAbort);
            if (speechAbort === controller) speechAbort = null;
        }
    })();
}

async function finishPartWithRetry(run: PartRun, signal: AbortSignal): Promise<void> {
    if (finishPending) return;
    finishPending = true;
    try {
        while (!signal.aborted && active) {
            const advanced = await run.finished();
            if (advanced !== false || signal.aborted || !active) return;
            const ok = await waitClock(FINISH_RETRY_MS, 'way-in.finish.retry', signal);
            if (!ok) return;
        }
    } finally {
        finishPending = false;
    }
}

async function playRafiTailAndFinish(signal: AbortSignal): Promise<void> {
    if (!active || signal.aborted) return;

    // 1. Rafi's answer to the chosen reply (skipped if silent or already heard on reload).
    if (state.bankReply.status === 'answered' && state.bankReply.choice !== null && !state.heardRafiAnswer) {
        const option = replyOptionOf(state.bankReply.choice);
        const ok = await speakLine(option.rafiAnswerLineId, signal);
        if (!ok) return;
        persistState(markRafiAnswerHeard(state));
        if (!(await waitClock(BETWEEN_LINES_MS, 'way-in.rafi.answer-gap', signal))) return;
    }

    // 2. Rafi's 2.20 lead line ("Come on, it's this way! I've got to get back, in case they come home.").
    stage?.startRafiLeadToRoost();
    setNextPlace(ROOST_SPOT);
    if (!state.heardRafiLead) {
        const ok = await speakLine(LINE_IDS.rafiLead, signal);
        if (!ok) return;
        persistState(markRafiLeadHeard(state));
    }

    // Brief beat so the child sees Rafi running ahead toward the roost before handing over to town.
    if (!(await waitClock(LEAD_WAIT_MS, 'way-in.rafi.lead-beat', signal))) return;

    const doneState = markRafiFinished(state);
    const saved = await saveProgress(doneState, true);
    if (saved) state = doneState;

    if (currentRun && !signal.aborted && active) {
        await finishPartWithRetry(currentRun, signal);
    }
}

async function commitReplyAndContinue(choice: BankReplyChoice | null): Promise<void> {
    if (!active || !visitAbort || commitInFlight) return;
    if (state.bankReply.status === 'answered' || state.bankReply.status === 'silent') return;

    commitInFlight = true;
    picker?.setBusy(true);
    cancelSpeech();

    const next = commitBankReply(state, choice);
    const retryCommit = async (): Promise<void> => {
        if (!active || !visitAbort) return;
        const ok = await saveProgress(next, true, retryCommit);
        if (!ok || !active || !visitAbort) return;
        state = next;
        picker?.hide();
        await playRafiTailAndFinish(visitAbort.signal);
    };

    try {
        // Save the bank reply independently with commitOnly BEFORE Rafi's feedback plays.
        const stored = await saveProgress(next, true, retryCommit);
        if (!stored || !active || !visitAbort) {
            picker?.setBusy(false);
            return;
        }
        state = next;
        picker?.hide();
        await playRafiTailAndFinish(visitAbort.signal);
    } finally {
        commitInFlight = false;
    }
}

function openBankReplies(): void {
    if (!active) return;
    const next = markRafiIntroDone(state);
    if (next !== state) persistState(next);
    if (state.bankReply.status !== 'open') return;
    // If the child already walked away toward town/roost while 2.09-2.13 played, skip replies silently.
    const pos = currentPose?.position ?? readChildPose()?.position ?? null;
    const rafiSnap = stage?.snapshot();
    if (pos && rafiSnap) {
        const dist = Math.hypot(pos[0] - rafiSnap.rafiPos[0], pos[2] - rafiSnap.rafiPos[2]);
        if (dist > 4.4 || pos[2] < 8.4 || pos[0] < 1.2) {
            void commitReplyAndContinue(null);
            return;
        }
    }
    picker?.show();
}

function startRafiEncounter(): void {
    const pos = currentPose?.position ?? WAY_IN_SPOTS.bankFoot;
    stage?.startRafiRunUp(pos);
    runSpeechSequence(LINE_IDS.rafiIntro, () => {
        openBankReplies();
    });
}

function handlePose(pose: ChildPose | null): void {
    if (!active || !pose) return;
    currentPose = pose;
    const rafiSnap = stage?.snapshot();
    const { save: next, changed, events } = stepWayIn(state, runtime, pose, {
        bellRung: bellRungNow(),
        rafiAnchor: rafiSnap ? [rafiSnap.rafiPos[0], rafiSnap.rafiPos[2]] : null,
    });
    if (changed) {
        persistState(next);
    }
    for (const event of events) {
        switch (event.kind) {
            case 'rope-closed':
                stage?.setRopeClosed(true);
                break;
            case 'gap-warning':
                if (state.bankReply.status !== 'open' && !state.rafiMet) {
                    runSpeechSequence(event.lines);
                }
                break;
            case 'fall-catch':
                stage?.triggerCatchFlash(pose.position);
                if (!state.rafiMet) {
                    runSpeechSequence([event.lineId]);
                }
                break;
            case 'ferry-return':
                if (!state.rafiMet) {
                    runSpeechSequence([event.lineId]);
                }
                break;
            case 'milestone':
                break;
            case 'rafi-meet':
                startRafiEncounter();
                break;
            case 'rafi-silent-skip':
                void commitReplyAndContinue(null);
                break;
            case 'mara-detour':
                stage?.faceMaraToward(pose.position);
                // Mark Rafi's roost; if the child missed Rafi at the bank, route back via the bank first.
                setNextPlace(event.viaBank ? TOWN_SPOT : ROOST_SPOT);
                if (!state.rafiMet) {
                    runSpeechSequence([event.lineId]);
                }
                break;
        }
    }
}

function handlePreview(option: BankReplyOption): void {
    if (!active || !visitAbort) return;
    // Preview plays in the boy's voice and caption through story playback (works even with read-aloud off).
    runSpeechSequence([option.lineId]);
}

function detachListeners(): void {
    offPose?.();
    offPose = null;
    offTick?.();
    offTick = null;
    offReturn?.();
    offReturn = null;
    offSettings?.();
    offSettings = null;
    offNewPlayer?.();
    offNewPlayer = null;
}

export const part: Part = {
    id: 'way-in',
    ownsNextPlace: true,
    setUp(shell, sky, morning) {
        shellRef = shell;
        skyRef = sky;
        islandRef = morning;

        const issues = shell.captions.add(WAY_IN_LINES_FILE, 'part:way-in');
        for (const issue of issues) shell.onError(issue);
        shell.captions.setNames(WAY_IN_SPEAKER_NAMES);

        shell.hook('wayIn', {
            state: () => {
                const st = stage?.snapshot() ?? null;
                return {
                    active,
                    save: state,
                    ropeClosed: runtime.ropeClosed,
                    hasLeftPier: runtime.hasLeftPier,
                    repliesOpen: picker?.isOpen() ?? false,
                    armedReply: picker?.armed() ?? null,
                    spoken: spokenLog.slice(),
                    stage: st,
                    nextPlace: getNextPlace(),
                };
            },
            setRoostBellRung: (rung: boolean | null) => {
                bellRungOverride = rung;
            },
        });
    },
    async start(run) {
        if (!shellRef || !skyRef || !islandRef) throw new Error('way-in needs the morning island and shell');
        const shell = shellRef;
        const sky = skyRef;
        const island = islandRef;

        await part.stop();

        const rawSaved = shell.save.section(WAY_IN_SECTION);
        state = run.resumed ? parseWayInSave(rawSaved) : createInitialWayInSave();
        spokenLog = [];
        finishPending = false;
        commitInFlight = false;
        currentRun = run;

        // If the browser closed right after 2.20 completed and saved locally before sections.run advanced, finish now.
        if (run.resumed && state.rafiFinished) {
            active = true;
            visitAbort = new AbortController();
            void finishPartWithRetry(run, visitAbort.signal);
            return;
        }

        if (!run.resumed) {
            void saveProgress(state, false);
        }

        runtime = createWayInRuntime(state, run.resumed);
        const spawn = initialSpawnFor(state, run.resumed);

        // Open Highwind Haven and place the child without inventing any tutorial caption text.
        await island.walk(spawn);
        island.hint('');

        active = true;
        visitAbort = new AbortController();
        currentPose = readChildPose();

        // Publish the active map goal: way.bank-foot (id: 'town') before Rafi leads, roost.front after.
        setNextPlace(state.rafiMet && (state.bankReply.status === 'answered' || state.bankReply.status === 'silent') ? ROOST_SPOT : TOWN_SPOT);

        stage = mountWayInStage(shell, sky);
        stage?.setRopeClosed(runtime.ropeClosed);

        picker =
            typeof document !== 'undefined'
                ? mountReplyPicker({
                      tap: () => shell.sound.tap(),
                      onPreview: handlePreview,
                      onCommit: (option) => {
                          void commitReplyAndContinue(option.choice);
                      },
                  })
                : null;
        picker?.setBig(shell.settings.current().bigCaptions);

        offSettings = shell.settings.onChange((s) => {
            picker?.setBig(s.bigCaptions);
        });
        offReturn = shell.safeSpots.onReturn(() => {
            runtime.suppressRescueTicks = 3;
            runtime.hadFallAir = false;
        });
        offNewPlayer = shell.events.on('new-player', () => {
            bellRungOverride = null;
        });
        offTick = shell.clock.on('tick', ({ dt }) => {
            if (!active) return;
            const pos = currentPose?.position ?? readChildPose()?.position ?? null;
            stage?.update(dt / 1000, pos);
        });
        offPose = onChildPose(handlePose);

        // Kick off entry or resumed beat asynchronously so start(run) returns immediately for input.
        const visitSignal = visitAbort.signal;
        if (run.resumed && state.rafiMet) {
            const pos = currentPose?.position ?? spawn.position;
            stage?.placeRafiAtBank(pos);
            if (state.bankReply.status === 'open') {
                // Restored mid-choice: open the three reply buttons without replaying 2.09-2.13.
                picker?.show();
            } else if (state.bankReply.status === 'answered' || state.bankReply.status === 'silent') {
                // Restored right after a committed reply or silent skip: finish tail without replaying intro.
                void playRafiTailAndFinish(visitSignal);
            } else if (!state.rafiIntroDone) {
                runSpeechSequence(LINE_IDS.rafiIntro, () => {
                    openBankReplies();
                });
            }
        } else if (!run.resumed || !state.heardDeparture) {
            // Mark departure heard as soon as 2.01 begins so an early sprint to the gap never replays 2.01 on reload.
            persistState(markDepartureHeard(state));
            runSpeechSequence([LINE_IDS.departure]);
        }
    },
    async stop() {
        active = false;
        currentRun = null;
        finishPending = false;
        commitInFlight = false;
        if (visitAbort) {
            visitAbort.abort();
            visitAbort = null;
        }
        cancelSpeech();
        detachListeners();
        picker?.dispose();
        picker = null;
        stage?.dispose();
        stage = null;
        islandRef?.hint('');
        currentPose = null;
    },
};
