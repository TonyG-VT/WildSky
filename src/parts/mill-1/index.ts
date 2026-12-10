// Adapter for Part 6 (Mara's windmill, visit 1): opens today's playable place `mill-morning`.
// Does not edit src/game/morning/** (another job owns those files). Once morning exposes a visit-complete
// signal, listen for it in start(run) and call run.finished().
import type { Shell } from '../../game/shell.ts';
import type { Part } from '../part.ts';

const PLACE_ID = 'mill-morning';

let shellRef: Shell | null = null;

export const part: Part = {
    id: 'mill-1',
    setUp(shell, _sky) {
        shellRef = shell;
    },
    async start(_run) {
        if (!shellRef) throw new Error('mill-1 started before setUp');
        if (!shellRef.places.has(PLACE_ID)) throw new Error(`mill-1: place "${PLACE_ID}" is not registered`);
        await shellRef.places.go(PLACE_ID);
    },
    async stop() {
        // Leaving `mill-morning` is handled by shell.places when moving to the next place or the title.
    }
};
