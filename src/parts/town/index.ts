// Part 3: Through town (way.bank-foot -> roost.front).
// Builds Mara's scaffold calls (3.01–3.06, 3.13), Orin's clock tower greetings (3.07–3.09),
// Bea's market scale exchange with boy's reply (3.10a/b/c, 3.11, 3.12), map guidance, save/resume,
// and exports the shared town encounter service for Parts 2 (way-in), 4 (roost), and 5 (bakery-1).
import { isClockCancelled } from '../../../library/rh-game-clock/index.ts';
import { onChildPose } from '../../core/child-pose.ts';
import { hasArrived } from '../../core/next-place.ts';
import { nextPlaceOf } from '../../core/story-run.ts';
import type { StoryIsland } from '../../game/morning/story.ts';
import type { Shell } from '../../game/shell.ts';
import { storyPart } from '../card.ts';
import type { Part, PartRun } from '../part.ts';
import { BEA_REPLY_TEXT, TOWN_LINES, TOWN_LINES_FILE, TOWN_LINE_IDS, TOWN_SPEAKERS } from './lines.ts';
import { createTownController, type TownController, type TownSharedService } from './shared.ts';
import {
    TOWN_SAVE_SECTION,
    TOWN_SPOTS,
    TOWN_START_FACING,
    parseTownSave,
    type Point3,
    type TownSave,
    type TownWorldContext,
} from './state.ts';

export {
    BEA_REPLY_TEXT,
    TOWN_LINES,
    TOWN_LINES_FILE,
    TOWN_LINE_IDS,
    TOWN_SAVE_SECTION,
    TOWN_SPEAKERS,
    TOWN_SPOTS,
};
export type { TownSave, TownSharedService, TownWorldContext };

const FINISH_RETRY_MS = 2000;

let sharedController: TownController | null = null;

/** Shared town encounter service for sibling parts (2: way-in, 4: roost, 5: bakery-1). */
export function getTownService(): TownSharedService | null {
    return sharedController;
}

export const part: Part = (() => {
    const startSpec = storyPart('town').spot;
    const roostTarget = nextPlaceOf(storyPart('roost'));
    if (!startSpec || !roostTarget) throw new Error('Missing island spot for town or roost');

    let shellRef: Shell | null = null;
    let islandRef: StoryIsland | null = null;
    let controller: TownController | null = null;

    let offArrival: (() => void) | null = null;
    let offNewPlayer: (() => void) | null = null;
    let finishAbort: AbortController | null = null;
    let finishing = false;
    let finishedSuccessfully = false;

    function clearArrivalWatch(): void {
        offArrival?.();
        offArrival = null;
        if (finishAbort) {
            finishAbort.abort();
            finishAbort = null;
        }
        finishing = false;
    }

    async function tryFinish(run: PartRun): Promise<void> {
        if (finishing || !shellRef) return;
        finishing = true;
        const abort = new AbortController();
        finishAbort = abort;
        // Stop town speech/prompts cleanly before handing over, clearing mid-part resumePose.
        controller?.leaveTownPart(true);
        try {
            while (!abort.signal.aborted) {
                const advanced = await run.finished();
                if (abort.signal.aborted) return;
                if (advanced !== false) {
                    finishedSuccessfully = true;
                    clearArrivalWatch();
                    return;
                }
                await shellRef.clock.wait(FINISH_RETRY_MS, { signal: abort.signal, label: 'town.finish.retry' });
            }
        } catch (err) {
            if (abort.signal.aborted || isClockCancelled(err)) return;
            shellRef.onError?.(`town finish: ${err instanceof Error ? err.message : String(err)}`);
        } finally {
            if (finishAbort === abort) {
                finishAbort = null;
                finishing = false;
            }
        }
    }

    return {
        id: 'town',

        setUp(shell, _sky, morning) {
            if (!morning) throw new Error('town needs the morning island');
            shellRef = shell;
            islandRef = morning;

            if (shell.captions) {
                const issues = shell.captions.add(TOWN_LINES_FILE, 'part:town');
                for (const issue of issues) shell.onError(issue);
                shell.captions.setNames(TOWN_SPEAKERS);
            }

            controller?.dispose();
            controller = createTownController(shell, morning);
            sharedController = controller;

            offNewPlayer?.();
            offNewPlayer = shell.events?.on('new-player', () => {
                controller?.reset();
            }) ?? null;

            shell.hook?.('town', {
                state: () => controller?.state() ?? null,
                setContext: (patch: Partial<TownWorldContext>) => controller?.setContext(patch),
                triggerScaffoldSolo: () => controller?.triggerScaffoldSolo() ?? Promise.resolve(false),
                callFullRowGreetings: () => controller?.callFullRowGreetings() ?? Promise.resolve(),
                triggerOrinAllHome: () => controller?.triggerOrinAllHome() ?? Promise.resolve(false),
                triggerBeaAllHome: () => controller?.triggerBeaAllHome() ?? Promise.resolve(false),
                triggerMaraAfterBell: () => controller?.triggerMaraAfterBell() ?? Promise.resolve(false),
                answerBea: () => controller?.answerBea() ?? false,
                measureFraming: (speaker: 'mara' | 'orin' | 'bea' | 'rafi') => controller?.measureFraming(speaker) ?? null,
                reset: () => controller?.reset(),
                spots: TOWN_SPOTS,
            });
        },

        async start(run) {
            if (!shellRef || !islandRef || !controller) {
                throw new Error('town started before setUp');
            }
            clearArrivalWatch();
            finishedSuccessfully = false;

            const saved = parseTownSave(shellRef.save?.section(TOWN_SAVE_SECTION));
            const spawnPos: [number, number, number] =
                run.resumed && saved.resumePose
                    ? [saved.resumePose.position[0], saved.resumePose.position[1], saved.resumePose.position[2]]
                    : [startSpec.pos[0], startSpec.pos[1], startSpec.pos[2]];
            const spawnFacing = run.resumed && saved.resumePose ? saved.resumePose.facing : TOWN_START_FACING;

            await islandRef.walk({ position: spawnPos, facing: spawnFacing });
            // Leave the visit's local hint bar empty: spoken captions use shell.captions with zero invented UI text.
            islandRef.hint('');
            controller.enterTownPart(spawnPos as Point3, spawnFacing);

            offArrival = onChildPose((pose) => {
                if (!pose || finishing) return;
                if (!pose.grounded || !hasArrived(roostTarget, ...pose.position)) return;
                offArrival?.();
                offArrival = null;
                void tryFinish(run);
            });
        },

        async stop() {
            clearArrivalWatch();
            islandRef?.hint('');
            controller?.leaveTownPart(finishedSuccessfully);
            finishedSuccessfully = false;
        },
    };
})();
