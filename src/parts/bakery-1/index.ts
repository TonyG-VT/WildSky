// Part 5 (bakery-1 — Plum's bakery):
// - Supplies Plum's live shop encounter (5.01-5.03 with strict roof priority) during the hunt on Haven.
// - Runs Part 5 after the roost's big bell: shop approach, Plum's 5.04 greeting with waiting buns and
//   cold oven, Tassel leading uphill to the windmill, Mara's 3.13 call + sail pin, and grounded hand-off
//   to Part 6 (mill-1).
// - Persists progress under sections['bakery-1'] so mid-part reload resumes cleanly without replaying
//   lines already heard. All timing stays strictly on shell.clock.
import { isClockCancelled } from '../../../library/rh-game-clock/index.ts';
import { onChildPose, readChildPose, type ChildPose } from '../../core/child-pose.ts';
import { setNextPlace } from '../../core/next-place.ts';
import { StaleSaveError } from '../../core/save.ts';
import type { StoryIsland } from '../../game/morning/story.ts';
import type { Shell } from '../../game/shell.ts';
import type { Sky } from '../../world/sky/sky.ts';
import type { Part, PartRun } from '../part.ts';
import { BAKERY_LINES_FILE, BAKERY_SPEAKER_NAMES, type BakeryLineId } from './lines.ts';
import {
    nextPlaceForStage,
    startPoseForBakery,
    stepBakery,
    type Vec3
} from './logic.ts';
import { mountBakeryStage, type BakeryStageHandle } from './stage.ts';
import {
    BAKERY_SAVE_SECTION,
    freshBakerySave,
    migrateBakerySave,
    normalizeHuntState,
    serializeBakerySave,
    type BakeryHuntState,
    type BakerySave
} from './state.ts';

export { BAKERY_LINES, BAKERY_LINES_FILE, BAKERY_LINE_BY_ID, BAKERY_SPEAKER_NAMES, type BakeryLineId } from './lines.ts';
export {
    BAKERY_RADII,
    BAKERY_SHOP_NEXT_PLACE,
    BAKERY_SPOTS,
    MILL_HANDOFF_NEXT_PLACE,
    darkThreadPoint,
    horizDist,
    isAtMillHandoff,
    isFarFromPlum,
    isInsideBakery,
    isNearColdOven,
    isNearMaraCall,
    isNearPlum,
    isOnBakeryRoof,
    nextPlaceForStage,
    selectPlumGreeting,
    startPoseForBakery,
    stepBakery
} from './logic.ts';
export {
    BAKERY_SAVE_FORMAT,
    BAKERY_SAVE_SECTION,
    BAKERY_SAVE_VERSION,
    freshBakerySave,
    migrateBakerySave,
    normalizeHuntState,
    serializeBakerySave,
    type BakeryHuntState,
    type BakerySave,
    type BakeryStage
} from './state.ts';

const ISLAND_PLACE = 'part.island';
const FINISH_RETRY_MS = 2000;

let shellRef: Shell | null = null;
let skyRef: Sky | null = null;
let islandRef: StoryIsland | undefined;

let partActive = false;
let activeRun: PartRun | null = null;
let finishing = false;
let state: BakerySave = freshBakerySave();
let hunt: BakeryHuntState = { followers: 0, roofCleared: false, allHome: false };
let wasNearPlum = false;
let huntStateDirty = false;
let speakingLine: BakeryLineId | null = null;
let speechAbort: AbortController | null = null;
let finishAbort: AbortController | null = null;
let stage: BakeryStageHandle | null = null;
let latestPose: ChildPose | null = null;
let activePlayerId = '';

let offTick: (() => void) | null = null;
let offPose: (() => void) | null = null;
let offPlace: (() => void) | null = null;
let offNewPlayer: (() => void) | null = null;
let offSave: (() => void) | null = null;

function readSavedState(shell: Shell): BakerySave {
    return migrateBakerySave(shell.save.section(BAKERY_SAVE_SECTION));
}

function persistState(shell: Shell, next: BakerySave): void {
    if (shell.save.current().player !== activePlayerId && activePlayerId !== '') return;
    void shell.save
        .setSection(BAKERY_SAVE_SECTION, serializeBakerySave(next))
        .catch((err) => {
            if (err instanceof StaleSaveError) return;
            shell.onError(`bakery-1 save: ${err instanceof Error ? err.message : String(err)}`);
        });
}

function abortSpeech(clearCard = true): void {
    if (speechAbort) {
        speechAbort.abort();
        speechAbort = null;
    }
    speakingLine = null;
    if (clearCard) shellRef?.captions.speaker.clear();
}

function abortFinish(): void {
    if (finishAbort) {
        finishAbort.abort();
        finishAbort = null;
    }
    finishing = false;
}

function unmountStage(): void {
    stage?.unmount();
    stage = null;
}

function ensureStage(): void {
    if (!shellRef || !skyRef) return;
    if (shellRef.places.current() !== ISLAND_PLACE || (!partActive && shellRef.save.current().ended)) {
        unmountStage();
        return;
    }
    if (!stage) {
        stage = mountBakeryStage(shellRef, skyRef);
    }
}

async function speakLine(lineId: BakeryLineId): Promise<void> {
    const shell = shellRef;
    if (!shell) return;
    abortSpeech(false);
    const controller = new AbortController();
    speechAbort = controller;
    speakingLine = lineId;
    try {
        await shell.captions.say(lineId, undefined, controller.signal);
    } catch (err) {
        if (!controller.signal.aborted && !isClockCancelled(err)) {
            shell.onError(`bakery-1 line ${lineId}: ${err instanceof Error ? err.message : String(err)}`);
        }
    } finally {
        if (speechAbort === controller) {
            speechAbort = null;
            speakingLine = null;
        }
    }
}

async function finishWithRetry(run: PartRun): Promise<void> {
    const shell = shellRef;
    if (!shell || finishing) return;
    finishing = true;
    const controller = new AbortController();
    finishAbort = controller;
    try {
        while (!controller.signal.aborted && activeRun === run) {
            const advanced = await run.finished();
            if (advanced !== false || controller.signal.aborted || activeRun !== run) return;
            await shell.clock.wait(FINISH_RETRY_MS, { signal: controller.signal, label: 'bakery-1.finish-retry' });
        }
    } catch (err) {
        if (!controller.signal.aborted && !isClockCancelled(err)) {
            shell.onError(`bakery-1 finish: ${err instanceof Error ? err.message : String(err)}`);
        }
    } finally {
        if (finishAbort === controller) {
            finishAbort = null;
            finishing = false;
        }
    }
}

/** Updates hunt state (called by Part 4 / roost or tests to drive 5.01-5.03 & roof priority). */
export function setBakeryHuntState(patch: Partial<BakeryHuntState>): BakeryHuntState {
    const next = normalizeHuntState(patch, hunt);
    const changed =
        next.followers !== hunt.followers ||
        next.roofCleared !== hunt.roofCleared ||
        next.allHome !== hunt.allHome;
    hunt = next;
    if (changed) {
        huntStateDirty = true;
    }
    return hunt;
}

/** Reads the current hunt state seen by Plum's bakery. */
export function getBakeryHuntState(): BakeryHuntState {
    return { ...hunt };
}

/** Reads optional hunt flags published by Part 4 / shared story save sections if present. */
function syncHuntFromSave(shell: Shell): void {
    if (partActive) return;
    const raw = shell.save.section('gearlingLessons') ?? shell.save.section('story');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const rec = raw as Record<string, unknown>;
    const patch: Partial<BakeryHuntState> = {};
    if (typeof rec['followers'] === 'number') (patch as { followers: number }).followers = rec['followers'];
    else if (Array.isArray(rec['followers'])) (patch as { followers: number }).followers = rec['followers'].length;
    if (typeof rec['roofCleared'] === 'boolean') (patch as { roofCleared: boolean }).roofCleared = rec['roofCleared'];
    if (typeof rec['allHome'] === 'boolean') (patch as { allHome: boolean }).allHome = rec['allHome'];
    else if (typeof rec['bellRung'] === 'boolean') (patch as { allHome: boolean }).allHome = rec['bellRung'];
    if (Object.keys(patch).length > 0) setBakeryHuntState(patch);
}

function evaluatePose(pose: ChildPose | null): void {
    latestPose = pose;
    const shell = shellRef;
    if (!shell || !pose) return;
    if (shell.places.current() !== ISLAND_PLACE) return;
    ensureStage();

    // Only run encounter triggers while Part 5 is active OR while walking the island during earlier hunt parts.
    if (!partActive && !stage) return;

    const result = stepBakery(state, {
        partActive,
        pos: pose.position as Vec3,
        facing: pose.facing,
        grounded: pose.grounded,
        mode: pose.mode,
        hunt,
        speaking: speakingLine !== null,
        wasNearPlum,
        stateChanged: huntStateDirty
    });

    const stageChanged = result.save.stage !== state.stage;
    state = result.save;
    wasNearPlum = result.wasNearPlum;
    huntStateDirty = false;

    if (partActive && stageChanged) {
        setNextPlace(nextPlaceForStage(state.stage));
    }

    if (result.shouldCheckpoint) {
        persistState(shell, state);
    }

    if (result.speak) {
        void speakLine(result.speak);
    }

    if (partActive && result.shouldFinish && activeRun && !finishing) {
        void finishWithRetry(activeRun);
    }
}

function detachObservers(): void {
    offTick?.();
    offTick = null;
    offPose?.();
    offPose = null;
}

function attachObservers(shell: Shell): void {
    if (!offPose) {
        offPose = onChildPose((pose) => evaluatePose(pose));
    }
    if (!offTick) {
        offTick = shell.clock.on('tick', ({ dt }) => {
            if (shell.places.current() !== ISLAND_PLACE) {
                unmountStage();
                return;
            }
            ensureStage();
            if (latestPose) {
                evaluatePose(latestPose);
            }
            stage?.update(dt / 1000, {
                childPos: latestPose ? (latestPose.position as Vec3) : null,
                speakingLine,
                partActive,
                sailPinned: state.sailPinned
            });
        });
    }
}

export const part: Part = {
    id: 'bakery-1',
    ownsNextPlace: true,
    setUp(shell, sky, island) {
        shellRef = shell;
        skyRef = sky;
        islandRef = island;
        activePlayerId = shell.save.current().player;
        state = readSavedState(shell);
        hunt = { followers: 0, roofCleared: false, allHome: false };
        wasNearPlum = false;
        huntStateDirty = false;

        const issues = shell.captions.add(BAKERY_LINES_FILE, 'part:bakery-1');
        for (const issue of issues) shell.onError(issue);
        shell.captions.setNames(BAKERY_SPEAKER_NAMES);

        offPlace?.();
        offPlace = shell.places.onChange((placeId) => {
            if (placeId === ISLAND_PLACE && (partActive || !shell.save.current().ended)) {
                syncHuntFromSave(shell);
                ensureStage();
                attachObservers(shell);
            } else {
                if (!partActive) {
                    abortSpeech(false);
                }
                unmountStage();
                if (!partActive) {
                    detachObservers();
                }
            }
        });

        offNewPlayer?.();
        offNewPlayer = shell.events.on('new-player', () => {
            activePlayerId = shell.save.current().player;
            state = freshBakerySave();
            hunt = { followers: 0, roofCleared: false, allHome: false };
            wasNearPlum = false;
            huntStateDirty = false;
            abortSpeech();
            abortFinish();
        });

        offSave?.();
        offSave = shell.save.onChange(() => {
            if (shell.save.current().ended && !partActive) {
                unmountStage();
                detachObservers();
                return;
            }
            syncHuntFromSave(shell);
        });

        shell.hook('bakery1', {
            state: () => ({
                partActive,
                stage: state.stage,
                heard: [...state.heard],
                ovenSeen: state.ovenSeen,
                sailPinned: state.sailPinned,
                lastSafe: state.lastSafe ?? null,
                speaking: speakingLine,
                hunt: { ...hunt },
                props: stage?.inspect() ?? null
            }),
            setHunt: (patch: Partial<BakeryHuntState>) => {
                const updated = setBakeryHuntState(patch);
                if (latestPose) evaluatePose(latestPose);
                return updated;
            },
            resetHunt: () => {
                state = freshBakerySave();
                hunt = { followers: 0, roofCleared: false, allHome: false };
                wasNearPlum = false;
                huntStateDirty = true;
                abortSpeech();
            }
        });
    },
    async start(run) {
        if (!shellRef || !skyRef) throw new Error('bakery-1 started before setUp');
        if (!islandRef) throw new Error('bakery-1 needs the morning island');
        const shell = shellRef;

        abortSpeech();
        abortFinish();

        activePlayerId = shell.save.current().player;
        state = readSavedState(shell);

        // If the browser closed between saving local completion and saving sections.run, advance at once.
        if (run.resumed && state.stage === 'done') {
            void run.finished();
            return;
        }
        // If re-entering Part 5 fresh (e.g. presenter jump to replay), reset post-bell progress while keeping hunt memory.
        if (!run.resumed && state.stage === 'done') {
            state = {
                ...state,
                stage: 'approach',
                heard: state.heard.filter((id) => id !== 'plum.after.01' && id !== 'mara.after.01'),
                sailPinned: false
            };
        }

        // Part 5 takes over after the roost's big bell: all ten Gearlings are home.
        partActive = true;
        activeRun = run;
        hunt = { followers: 0, roofCleared: true, allHome: true };
        wasNearPlum = false;
        huntStateDirty = true;

        const live = shell.places.current() === ISLAND_PLACE ? readChildPose() : null;
        const entry = startPoseForBakery(state, run.resumed, live);

        await islandRef.walk({
            position: [entry.position[0], entry.position[1], entry.position[2]],
            facing: entry.facing
        });

        // Guard against stop() having been called while island.walk() was awaiting.
        if (!partActive || activeRun !== run) return;

        islandRef.hint('');
        ensureStage();
        attachObservers(shell);
        setNextPlace(nextPlaceForStage(state.stage));

        const pose = readChildPose();
        if (pose) {
            latestPose = pose;
            stage?.update(0, {
                childPos: pose.position as Vec3,
                speakingLine,
                partActive,
                sailPinned: state.sailPinned
            });
            evaluatePose(pose);
        }
    },
    async stop() {
        partActive = false;
        activeRun = null;
        wasNearPlum = false;
        huntStateDirty = false;
        abortSpeech();
        abortFinish();
        islandRef?.hint('');
        unmountStage();
        if (shellRef?.places.current() !== ISLAND_PLACE) {
            detachObservers();
        }
    }
};
