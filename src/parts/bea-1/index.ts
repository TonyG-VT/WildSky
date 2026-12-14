// Adapter for Part 8 (Bea's scale: the morning): opens today's playable place `bea-weights`
// and listens for the morning visit-finish signal so finishing the visit advances the story run once
// without letting the visit jump to another place on its own.
import { onMorningFinish } from '../../game/morning/finish.ts';
import type { Shell } from '../../game/shell.ts';
import type { Part } from '../part.ts';

const PLACE_ID = 'bea-weights';

let shellRef: Shell | null = null;
let offFinish: (() => void) | null = null;

function detach(): void {
    offFinish?.();
    offFinish = null;
}

export const part: Part = {
    id: 'bea-1',
    ownsNextPlace: true,
    setUp(shell, _sky) {
        shellRef = shell;
    },
    async start(run) {
        if (!shellRef) throw new Error('bea-1 started before setUp');
        if (!shellRef.places.has(PLACE_ID)) throw new Error(`bea-1: place "${PLACE_ID}" is not registered`);
        detach();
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
