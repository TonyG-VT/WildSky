// The grass's settings for each quality tier (the game's ?tier=high|low, src/core/params.ts). Engine-free.
//
// The plan: "School devices get the same moments with simpler sky and grass" and a governor that "lowers
// resolution, shadows, grass and clouds" to hold the frame rate (docs/plan.md, quality tiers). The drop-in
// spec (rule 26): "grass covers the same ground, still moving in the wind and parting round characters
// (thinner, with less reach, is allowed)". So the low tier plants fewer, wider blades on the same ground,
// reaches less far, keeps the wind, the trails and the ripple, and keeps the long grass able to hide the
// Gearlings: the long grass is only about 300 square metres, so the low tier keeps most of its tufts there (and
// plants them wider), and saves on the lawn, which covers about 5,000.
//
// Numbers are this lane's working choices (2026-12-06), measured in engine-tests/grass/RESULTS.md; the long
// grass's heights follow the Highwind Haven pictures the user approved ("about 60 cm" with "golden seed
// heads", hiding "knee-high Gearlings while their tops still show"; island-refs boards 18 and 19).
import type { TierId } from '../../core/params.ts';

export interface GrassTier {
    readonly id: TierId;
    /** Square tiles the field is cut into, metres a side. */
    readonly tileSize: number;
    /** Tufts a square metre where the lawn is full (grass amount 0.5); each tuft is three blades up close. */
    readonly lawnDensity: number;
    /** Tufts a square metre in the long grass (amount 1). */
    readonly longDensity: number;
    /** Seed stalks a square metre in the long grass (amount 1), each with two short leaves at its foot. */
    readonly stalkDensity: number;
    /** How much wider every blade is planted than the top tier's, so fewer blades still cover the ground. */
    readonly widthScale: number;
    /** Thinning with distance: every blade inside `near`, down to `share` of them by `far`, none past `reach`. */
    readonly near: number;
    readonly far: number;
    readonly share: number;
    readonly reach: number;
    /** Blade meshes: segments for tall blades near, mid and far, and for short (lawn) blades near and far. */
    readonly tallSegments: readonly [number, number, number];
    readonly shortSegments: readonly [number, number];
    /** Blades a tuft draws at each of those meshes (fewer far away, each wider to cover the same ground). */
    readonly tallBlades: readonly [number, number, number];
    readonly shortBlades: readonly [number, number];
    /** Distances where the blade meshes change: [near to mid, mid to far]. */
    readonly meshAt: readonly [number, number];
    /** The trail map round the player: cells this many metres across, this many cells a side. */
    readonly trailCell: number;
    readonly trailCells: number;
}

export const GRASS_TIERS: Readonly<Record<TierId, GrassTier>> = {
    high: {
        id: 'high',
        tileSize: 8,
        lawnDensity: 260,
        longDensity: 340,
        stalkDensity: 28,
        widthScale: 1,
        near: 9,
        far: 34,
        share: 0.16,
        reach: 62,
        tallSegments: [8, 4, 2],
        shortSegments: [3, 1],
        tallBlades: [3, 2, 1],
        shortBlades: [3, 2],
        meshAt: [12, 30],
        trailCell: 0.125,
        trailCells: 384
    },
    low: {
        id: 'low',
        tileSize: 8,
        lawnDensity: 110,
        longDensity: 260,
        stalkDensity: 16,
        widthScale: 1.35,
        near: 6,
        far: 20,
        share: 0.3,
        reach: 28,
        tallSegments: [5, 3, 1],
        shortSegments: [2, 1],
        tallBlades: [3, 2, 1],
        shortBlades: [2, 1],
        meshAt: [9, 18],
        trailCell: 0.25,
        trailCells: 160
    }
};

/** The share of a tile's blades drawn at a distance from the eye (the shader thins blade by blade on the same curve). */
export function keepAt(tier: GrassTier, distance: number, detail = 1): number {
    const s = (lo: number, hi: number, x: number): number => {
        const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
        return t * t * (3 - 2 * t);
    };
    const thin = 1 + (tier.share - 1) * s(tier.near, tier.far, distance);
    const edge = 1 - s(tier.reach * 0.8, tier.reach, distance);
    return Math.max(0, Math.min(1, thin * edge * Math.max(0.05, Math.min(1, detail))));
}
