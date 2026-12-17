// Where the sky's pieces are: Highwind Haven's stand-in outline, the far islands, the threads between them, and
// the room kept clear for the windmill's long fall. Engine-free data plus the sums that resolve it.
//
// The frame: the game's world frame, metres, glTF axes (+Y up): the world grey box's (art/3d/greybox/layout.json,
// "the origin is anchor.roost (the built M1 roost corner's frame); +X east, +Z south"), north -Z: the approved island
// board puts the sky-dock on the east edge (look/island-refs/01a: "the sky-dock on the east edge where the ferry ties
// up"). Highwind Haven's middle, size and depth, the fall's rim and the ferry's route are the grey box's final
// numbers (its layout.json), and test/sky/greybox-layout.test.ts fails if they drift apart; the rest here is the
// sky's own.
//
// Sizes from the approved boards (the user passed them 2026-12-06, "I approve the images of the village" and
// "Yes, all OK" to their suggestions): the island about 150 m across, its underside about 110 m deep; the windmill
// on its hill at the north-west, its water running along the north side and over the rim in one long fall.
import { CLOUD_SEA } from './cloud-sea.ts';
import { bearingTo, rimPoint, standInIslands, type FarIsland, type KeepClear } from './islands.ts';
import type { ThreadSpec } from './threads.ts';
import type { V3 } from './vec.ts';

/** Highwind Haven, as the sky needs it: where its top's middle is, how wide, how deep its underside hangs. */
export interface IslandOutline {
    readonly at: V3;
    readonly across: number;
    readonly depth: number;
}

/**
 * From the world grey box's final layout.json: the middle of the island it built (places.island, x from -119.06 to
 * 27.59 and z from -78.44 to 65.45, about 147 by 144 m), its size (sizes.island.across_m) and its underside's depth
 * (town_y less underside_tip_y), in the town's own frame (origin anchor.roost, +X east, +Z south).
 */
export const HAVEN: IslandOutline = { at: [-45.735, 0, -6.497], across: 150, depth: 110 };

/**
 * The room for the windmill's water: where it goes over the rim, and the column of open sky kept clear from there
 * down to where it meets the cloud sea. From the world grey box's final layout.json (sizes.fall): the water leaves
 * the rim where its channel crosses it, at the water's top, and falls out along the channel's last direction (north
 * of north-east), out0 + out1 * sqrt(depth / drop) metres from the rim, which at the cloud sea is 7.64 m. The
 * windmill's piece owns the fall itself; when it moves, the grey box's layout.json and this move together.
 */
export interface FallRoom {
    /** Where the water leaves the rim. */
    readonly rim: V3;
    /** Where it meets the cloud sea (a few metres out from the rim: water arcs as it falls). */
    readonly sea: V3;
    /** Kept clear round the fall's line all the way down: no thread, island or cloud wisp inside. */
    readonly keepClear: number;
    /** How far the churned cloud reaches where the water lands, and how strongly it churns (the cloud sea's fall spot). */
    readonly splashRadius: number;
    readonly splashStrength: number;
}

export const FALL: FallRoom = {
    rim: [-32.958, -0.25, -69.309],
    sea: [-27.827, CLOUD_SEA.level, -74.97],
    keepClear: 32,
    splashRadius: 38,
    splashStrength: 1
};

/**
 * The sky-ferry's route in to Highwind Haven, as control points of a smooth curve: from out over the clouds to the
 * north-east, bow first, in along the north side of the pier to its berth (the last point), heading west. The world
 * grey box's (art/3d/greybox/layout.json route.control); the sky's test place docks its stand-in ferry along it.
 */
export const FERRY_ROUTE: readonly V3[] = [[640, 30, -360], [500, 24, -270], [360, 16, -150], [240, 9, -45], [150, 4.5, 6.5], [90, 2.2, 8.85], [55, 1.2, 8.85], [32.5, 1.027, 8.85]];

/** The fall's column as the stand-in islands and wisps keep clear of it. */
export const fallColumn = (fall: FallRoom = FALL): { x: number; z: number; radius: number; bottom: number; top: number } => ({
    x: (fall.rim[0] + fall.sea[0]) / 2,
    z: (fall.rim[2] + fall.sea[2]) / 2,
    radius: fall.keepClear + Math.hypot(fall.rim[0] - fall.sea[0], fall.rim[2] - fall.sea[2]) / 2,
    bottom: fall.sea[1],
    top: fall.rim[1] + 30
});

// Ground anchors in world metres. Local +Z faces the incoming ferry.
// Scale the entire landmark together, including the homes and gardens.
export const BUILT_FAR_ISLANDS: readonly (FarIsland & { yaw: number; scale: number })[] = [
    { id: 'far.1', kind: 'table', at: [-243, 172, 616], across: 132, depth: 97.7, yaw: 156, scale: 2.64, source: { kind: 'built', node: 'far.1' } },
    { id: 'far.2', kind: 'table', at: [-176, 26, 160], across: 136.4, depth: 97.9, yaw: 133, scale: 2.2, source: { kind: 'built', node: 'far.2' } },
    { id: 'far.3', kind: 'spire', at: [-755, 155, 153], across: 86.8, depth: 149, yaw: 95, scale: 3.1, source: { kind: 'built', node: 'far.3' } },
    { id: 'far.4', kind: 'table', at: [27, 39, 352], across: 70, depth: 63.6, yaw: 163, scale: 2, source: { kind: 'built', node: 'far.4' } }
];

/** How many stand-in islands each tier draws (the lowest tier may draw a simpler sky: drop-in spec rule 26). */
export const STAND_IN_COUNT = { high: 30, low: 16 } as const;

/** The stand-in islands round Highwind Haven: the same every run. */
export function standIns(tier: 'high' | 'low', fall: FallRoom = FALL): FarIsland[] {
    const column = fallColumn(fall);
    const keep: KeepClear = {
        columns: [{ x: column.x, z: column.z, radius: column.radius }],
        islands: [...BUILT_FAR_ISLANDS, { id: 'haven', kind: 'table', at: HAVEN.at, across: HAVEN.across, depth: HAVEN.depth, source: { kind: 'standin', seed: 'haven' } }]
    };
    // the high tier's list starts with the low tier's, so a thread tied to a stand-in finds it in both
    const all = standInIslands({ seed: 'aetherwild-sky-v1', count: STAND_IN_COUNT.high, around: HAVEN.at, near: 700, far: 5200, low: -70, high: 170 }, keep);
    return tier === 'high' ? all : all.slice(0, STAND_IN_COUNT.low);
}

/** Every far island the sky shows on a tier: the built four, then the stand-ins. */
export function farIslands(tier: 'high' | 'low', fall: FallRoom = FALL): FarIsland[] {
    return [...BUILT_FAR_ISLANDS, ...standIns(tier, fall)];
}

/**
 * Which threads run where, and how slack each is to begin with. Stand-in values: which threads are drifted is the
 * story's and the game sets each through the sky's control; these only make sure the sky shows both kinds, as the
 * direction asks ("threads of light between the islands, some slack and tangled").
 */
export interface ThreadPlan {
    readonly id: string;
    readonly from: string;
    readonly to: string;
    readonly slack: number;
}

export const THREAD_PLAN: readonly ThreadPlan[] = [
    { id: 'haven.far4', from: 'haven', to: 'far.4', slack: 0.04 },
    { id: 'haven.far1', from: 'haven', to: 'far.1', slack: 0.78 },
    { id: 'far1.far2', from: 'far.1', to: 'far.2', slack: 0.06 },
    { id: 'far2.far3', from: 'far.2', to: 'far.3', slack: 0.62 },
    { id: 'far4.far2', from: 'far.4', to: 'far.2', slack: 0.1 },
    { id: 'haven.isle1', from: 'haven', to: 'isle.1', slack: 0.0 },
    { id: 'far1.isle12', from: 'far.1', to: 'isle.12', slack: 0.35 },
    { id: 'far4.isle3', from: 'far.4', to: 'isle.3', slack: 0.05 },
    { id: 'haven.isle4', from: 'haven', to: 'isle.4', slack: 0.9 },
    { id: 'isle1.isle5', from: 'isle.1', to: 'isle.5', slack: 0.08 }
];

/** How far above the cloud tops the slackest thread still hangs, metres. */
export const THREAD_FLOOR_ABOVE_SEA = 25;

/** A column of sky that threads keep clear of: (x, z) and a radius, metres. */
export interface Column {
    readonly x: number;
    readonly z: number;
    readonly radius: number;
}

/** How much further than a column's own radius a thread's tie keeps from it, metres. */
const TIE_MARGIN = 8;

/**
 * Where a thread ties on an island's rim, toward a bearing, moved round the rim away from any kept-clear column
 * it would sit in (so no thread starts beside the windmill's fall).
 */
export function tiePoint(island: IslandOutline, bearingDeg: number, avoid: readonly Column[]): V3 {
    const clear = (p: V3): boolean => avoid.every((c) => Math.hypot(p[0] - c.x, p[2] - c.z) >= c.radius + TIE_MARGIN);
    let p = rimPoint(island, bearingDeg);
    if (clear(p)) return p;
    // turn away from the nearest column round the rim, a few degrees at a time, the shorter way
    const nearest = avoid.reduce((a, c) => (Math.hypot(p[0] - c.x, p[2] - c.z) < Math.hypot(p[0] - a.x, p[2] - a.z) ? c : a));
    const colBearing = bearingTo(island.at, [nearest.x, 0, nearest.z]);
    const away = ((bearingDeg - colBearing + 540) % 360) - 180 >= 0 ? 1 : -1;
    for (let turn = 3; turn <= 120; turn += 3) {
        p = rimPoint(island, bearingDeg + away * turn);
        if (clear(p)) return p;
    }
    throw new Error(`threads: no place on the rim near bearing ${bearingDeg} keeps clear of the fall`);
}

/**
 * The threads as the sky draws them: each tied at the rim of its two islands, on the side facing the other (moved
 * round the rim if that is by the windmill's fall), a little under the top, and never hanging lower than just
 * above the cloud sea. Throws when a thread names an island that isn't there.
 */
export function threadSpecs(islands: readonly FarIsland[], plan: readonly ThreadPlan[] = THREAD_PLAN, haven: IslandOutline = HAVEN, seaLevel: number = CLOUD_SEA.level, avoid: readonly Column[] = [fallColumn()]): ThreadSpec[] {
    const find = (id: string): IslandOutline => {
        if (id === 'haven') return haven;
        const found = islands.find((i) => i.id === id);
        if (!found) throw new Error(`threads: no island called "${id}"`);
        return found;
    };
    return plan.map((p) => {
        const a = find(p.from);
        const b = find(p.to);
        const from = tiePoint(a, bearingTo(a.at, b.at), avoid);
        const to = tiePoint(b, bearingTo(b.at, a.at), avoid);
        return { id: p.id, from, to, slack: p.slack, seed: p.id, floor: seaLevel + THREAD_FLOOR_ABOVE_SEA };
    });
}
