// Adapter for Part 6 (Mara's windmill, visit 1): opens today's playable place `mill-morning`
// and listens for the morning visit-finish signal so finishing the visit advances the story run once
// without letting the visit jump to another place on its own.
import { onMorningFinish } from '../../game/morning/finish.ts';
import type { Shell } from '../../game/shell.ts';
import type { StoryIsland } from '../../game/morning/story.ts';
import { storyPart } from '../card.ts';
import type { Part } from '../part.ts';

const PLACE_ID = 'mill-morning';

let island: StoryIsland | undefined;
let shellRef: Shell | null = null;
let offFinish: (() => void) | null = null;

function detach(): void {
    offFinish?.();
    offFinish = null;
}

export const part: Part = {
    id: 'mill-1',
    ownsNextPlace: true,
    setUp(shell, _sky, morning) {
        island = morning;
        shellRef = shell;
    },
    async start(run) {
        if (!shellRef) throw new Error('mill-1 started before setUp');
        if (!shellRef.places.has(PLACE_ID)) throw new Error(`mill-1: place "${PLACE_ID}" is not registered`);
        detach();
        // The seventh chime stores the completed lesson just before the run save.
        // If play was interrupted between them, finish that transition on reload.
        if (run.resumed && (shellRef.save.section(PLACE_ID) as { hands?: { phase?: string } } | undefined)?.hands?.phase === 'done') {
            void run.finished();
            return;
        }
        offFinish = onMorningFinish(PLACE_ID, () => {
            run.finished();
        });
        try {
            const start = storyPart('mill-1').spot!;
            if (island) await island.mill({ position: [...start.pos], facing: start.yaw });
            else await shellRef.places.go(PLACE_ID);
        } catch (err) {
            detach();
            throw err;
        }
    },
    async stop() {
        detach();
    }
};
