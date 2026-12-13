// The morning visits' own sound rules (the sound plan's BUILD-LIST 1.8 and 1.11): which ground a body is, which
// footstep pool a surface plays, and when Orin's clock strikes after the windmill is fixed. Engine-free.

export type Surface = 'wood' | 'grass' | 'rock' | 'paving';

/**
 * The ground a movement-world body is, by its name: the island's terrain is grass, its steps stone; the square and
 * the streets are paving; docks, decks, ladders, planks and the mill's timber are wood; walls, banks and stone
 * pieces are rock. A body the rules don't know walks as grass, the island's own ground.
 */
export function surfaceOfBody(name: string): Surface {
    const n = name.toLowerCase();
    if (/steps|stair|stone|rock|wall|bank|well|spring|pier stone|boulder|clock_tower|map_room|foot/.test(n)) return 'rock';
    if (/^dock|deck|plank|board|ladder|landing|trestle|timber|scaffold|windmill_|pine|bridge|footboard|wood|crate|barrel/.test(n)) return 'wood';
    if (/^square|street|paving|path|cobble|way[-_]in|plaza|bakery/.test(n)) return 'paving';
    return 'grass';
}

/** The footstep pool for a surface and a gait (steps cut from the walks that passed: content/sound/extra-pools.json). */
export const stepPool = (surface: Surface, running: boolean): string => `steps.${surface}.${running ? 'run' : 'walk'}`;

/** Orin's clock after the fix: seven strikes, a counting pace apart, the first a moment after the brake lets go. */
export const ORIN_STRIKES = 7;
export const ORIN_STRIKE_S = 1.2;
export const ORIN_FIRST_STRIKE_S = 0.18;
