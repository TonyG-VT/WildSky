// Adapter for Part 8 (Bea's scale: the morning): opens today's playable place `bea-weights`.
// Does not edit src/game/morning/** (another job owns those files). Once morning exposes a visit-complete
// signal, listen for it in start(run) and call run.finished().
import type { Shell } from '../../game/shell.ts';
import type { Part } from '../part.ts';

const PLACE_ID = 'bea-weights';

let shellRef: Shell | null = null;

export const part: Part = {
    id: 'bea-1',
    setUp(shell, _sky) {
        shellRef = shell;
    },
    async start(_run) {
        if (!shellRef) throw new Error('bea-1 started before setUp');
        if (!shellRef.places.has(PLACE_ID)) throw new Error(`bea-1: place "${PLACE_ID}" is not registered`);
        await shellRef.places.go(PLACE_ID);
    },
    async stop() {
        // Leaving `bea-weights` is handled by shell.places when moving to the next place or the title.
    }
};
