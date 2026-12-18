// Where a line's named place really is. The sheet's cast points for the
// cloud, the islands, the falls and the mill ride on the ship, so Gale
// points at empty sky while Haven comes up somewhere else. These places
// stay in the world. Gale's cloud leads the way, then drifts aside.

import { BUILT_FAR_ISLANDS, FALL, HAVEN } from '../core/sky/layout.ts';
import { smooth, type V3 } from '../core/sky/vec.ts';

/** Haven's skyline, not the ground at its middle. */
export const HAVEN_AIM: V3 = [HAVEN.at[0], 18, HAVEN.at[2]];

/** The mill's finial. Hill middle and height are HILL and MILL in layout.mjs. */
export const MILL_AIM: V3 = [-86, 28, -48];

/** The fall, just above the rim so the line looks at the water, not the cliff. */
export const FALLS_AIM: V3 = [FALL.rim[0], FALL.rim[1] + 10, FALL.rim[2]];

/** The old tree on the east rim (layout.mjs TREES). */
export const TREE_AIM: V3 = [20, 8, -30];

/**
 * The gust, ahead of the bow and a little above the deck. The sheet's
 * bigWind point rides on the ship at [-46, -8, -143], which is empty air.
 */
export function windAhead(ship: V3, bow: V3): V3 {
    const span = Math.hypot(bow[0], bow[1], bow[2]) || 1;
    return [ship[0] + bow[0] / span * 22, ship[1] + 6, ship[2] + bow[2] / span * 22];
}

/** Keep Haven behind the cloud for the greeting. As the ferry rounds
 * the islands, slide it to port, clear of the clock and mill. Use the
 * same place for the puffs, the pointing hand and Gale's later callback. */
export function cloudOnCourse(ship: V3): V3 {
    const t = 0.58;
    const dx = HAVEN_AIM[0] - ship[0], dz = HAVEN_AIM[2] - ship[2];
    const distance = Math.hypot(dx, dz) || 1;
    // The last island is 227 m out. Finish drifting before the windmill
    // shot (155 m). Keep the cloud ahead even at the berth.
    const drift = 46 * smooth((227 - distance) / (227 - 165));
    return [
        ship[0] + dx * t + dz / distance * drift,
        Math.max(14, ship[1] * (1 - t) + HAVEN_AIM[1] * t) + 6,
        ship[2] + dz * t - dx / distance * drift,
    ];
}

function islandAhead(ship: V3): V3 {
    const hx = HAVEN_AIM[0] - ship[0];
    const hz = HAVEN_AIM[2] - ship[2];
    const hl = Math.hypot(hx, hz) || 1;
    let best: V3 = HAVEN_AIM;
    let bestDot = 0.15;
    for (const isle of BUILT_FAR_ISLANDS) {
        const dx = isle.at[0] - ship[0];
        const dz = isle.at[2] - ship[2];
        const dl = Math.hypot(dx, dz) || 1;
        const align = (dx / dl) * (hx / hl) + (dz / dl) * (hz / hl);
        if (align > bestDot) {
            bestDot = align;
            best = [isle.at[0], isle.at[1], isle.at[2]];
        }
    }
    return best;
}

/**
 * World position for a line's subject, or null when the name is someone
 * or something that already lives on the deck or the street.
 */
export function namedPlace(name: string | null | undefined, ship?: V3 | null, bow?: V3 | null): V3 | null {
    if (!name) return null;
    if (name === 'bigWind' && ship) return windAhead(ship, bow ?? [1, 0, 0]);
    if (name === 'approachHaven') return HAVEN_AIM;
    if (name === 'approachFalls') return FALLS_AIM;
    if (name === 'approachMill' || name === 'windmill') return MILL_AIM;
    if (name === 'tree') return TREE_AIM;
    if (!ship) return null;
    if (name === 'cloud' || name === 'approachCloud') return cloudOnCourse(ship);
    if (name === 'approachCloudTops') {
        const cloud = cloudOnCourse(ship);
        return [cloud[0], cloud[1] + 12, cloud[2]];
    }
    if (name === 'farIslands') return islandAhead(ship);
    return null;
}
