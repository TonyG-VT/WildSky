// The story uses the shared island. The standalone chooser still supplies
// its own place and finish event when no StoryIsland is provided.
import { registerMillLines } from './lines.ts';
import type { Sky } from '../../world/sky/sky.ts';
import type { visit } from './visit.ts';
import { onMorningFinish } from '../../game/morning/finish.ts';
import type { Shell } from '../../game/shell.ts';
import type { StoryIsland } from '../../game/morning/story.ts';

import type { Part } from '../part.ts';

const PLACE_ID = 'mill-morning';

let active: Awaited<ReturnType<typeof visit>> | undefined;
let sky: Sky;
let island: StoryIsland | undefined;
let shellRef: Shell | null = null;
let offFinish: (() => void) | null = null;

function detach(): void {
    active?.stop();
    active = undefined;
    offFinish?.();
    offFinish = null;
}

export const part: Part = {
    id: 'mill-1',
    ownsNextPlace: true,
    setUp(shell, _sky, morning) {
        island = morning;
        sky = _sky;
        if (island) {
            registerMillLines(shell);
            shell.hook('mill', {read:()=>active?.read() ?? null});
        }
        shellRef = shell;
    },
    async start(run) {
        if (!shellRef) throw new Error('mill-1 started before setUp');
        if (!shellRef.places.has(PLACE_ID)) throw new Error(`mill-1: place "${PLACE_ID}" is not registered`);
        detach();
        if (island) {
            const {visit} = await import('./visit.ts');
            active = await visit(shellRef,sky,island,run);
            active.start();
            return;
        }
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
            await shellRef.places.go(PLACE_ID);
        } catch (err) {
            detach();
            throw err;
        }
    },
    async stop() {
        detach();
    }
};
