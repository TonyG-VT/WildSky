// The morning visits' own sound rules (the sound plan's BUILD-LIST 1.8 and 1.11): which ground a body is, which
// footstep pool a surface plays, and when Orin's clock strikes after the windmill is fixed. Engine-free.

export type Surface = 'wood' | 'grass' | 'rock' | 'paving';

/**
 * The ground a movement-world body is, by its name (the body's own part name: a fixture such as the brake's
 * "Deck board" has no entry in the world's name list): the island's terrain is grass, its steps stone; the square and
 * the streets are paving; docks, decks, ladders, planks and the mill's timber are wood; walls, banks, pier crowns and
 * stone pieces are rock. A body the rules don't know walks as grass, the island's own ground (its dirt paths too: the
 * voices-and-sounds skill's dirt-path takes were heard as gravel, so a path borrows the grass's soft pats).
 */
export function surfaceOfBody(name: string): Surface {
    const n = name.toLowerCase();
    // The ferry hulls use "walk" for planks and "wall" for their edges
    // and fittings (engine-tests/greybox/src/ferry.mjs). A boot on the
    // edge of the helm should still sound like the deck beneath it.
    if (/^walk\.(helm|cabin|main|bow|step)(\.|$)/.test(n) ||
        /^wall\.(rail|helm|cabin|step|gate|bench|chart-table|wheel|horn|crate|rope)(\.|$)/.test(n)) return 'wood';
    // A named top surface (way.bank.turf) takes precedence over its support.
    if (/(^|[._-])(turf|grass)$/.test(n)) return 'grass';
    if (/footboard/.test(n)) return 'wood';
    if (/steps|stair|stone|rock|wall|bank|well|spring|pier stone|crown|boulder|clock_tower|map_room|foot/.test(n)) return 'rock';
    if (/^dock|deck|plank|board|ladder|landing|trestle|timber|scaffold|windmill_|pine|bridge|wood|crate|barrel/.test(n)) return 'wood';
    // yards are cobbled: the roost's (roost.yard.bedding) is the stones the film's opening walk crosses
    if (/^square|street|paving|path|cobble|yard|way[-_]in|plaza|bakery/.test(n)) return 'paving';
    return 'grass';
}

/**
 * Orin's strikes are heard across the island, as loud as a payoff near the tower and as a far-off event away from it
 * (BUILD-LIST section 2: payoffs 0.7, far-off events 0.3 to 0.5 by distance). The film listen-back heard them "jump out
 * noticeably louder" at the windmill, where they measured 3 dB over the mill starting: from there the tower is far off.
 * The scale on the strike's payoff gain: 1 within ORIN_NEAR_M of the tower, falling to farOff / payoff at ORIN_FAR_M.
 */
export const ORIN_NEAR_M = 12;
export const ORIN_FAR_M = 45;
export function strikeScale(distance: number, payoff: number, farOff: number): number {
    const far = farOff / payoff;
    if (distance <= ORIN_NEAR_M) return 1;
    if (distance >= ORIN_FAR_M) return far;
    const t = (distance - ORIN_NEAR_M) / (ORIN_FAR_M - ORIN_NEAR_M);
    return 1 - (1 - far) * t * t * (3 - 2 * t);
}

/** The footstep pool for a surface and a gait (steps cut from the walks that passed: content/sound/extra-pools.json). */
export const stepPool = (surface: Surface, running: boolean): string => `steps.${surface}.${running ? 'run' : 'walk'}`;

/**
 * The cue for a foot landing. A walk clip never plays the run steps, stairs included.
 * Nothing plays when he is blocked, sliding to a stop, or not stepping.
 * A jump's landing is one walk step on the ground he meets.
 */
export function footstepCue(
    clip: string,
    surfaceName: string | null | undefined,
    hold?: { blocked?: boolean; coasting?: boolean; landing?: boolean },
): string | null {
    if (hold?.blocked || hold?.coasting) return null;
    const stepping = hold?.landing || /walk|run/.test(clip);
    if (!stepping) return null;
    return stepPool(surfaceOfBody(surfaceName || 'deck'), !hold?.landing && clip.includes('run'));
}

/** Orin's clock after the fix: seven strikes, a counting pace apart, the first a moment after the brake lets go. */
export const ORIN_STRIKES = 7;
export const ORIN_STRIKE_S = 1.2;
export const ORIN_FIRST_STRIKE_S = 0.18;
