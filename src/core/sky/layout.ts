// Where the sky's pieces are: Highwind Haven's stand-in outline, the far islands, the threads between them, and
// the room kept clear for the windmill's long fall. Engine-free data plus the sums that resolve it.
//
// The frame: the game's world frame, metres, glTF axes (+Y up). Until the world-greybox lane publishes the demo
// town's own frame, the sky uses the first build's (M1: art/3d/m1/world/world.json, "The origin is anchor.roost
// ... the roost faces +Z"), with north taken as -Z and east as +X: the approved island board puts the sky-dock on
// the east edge (look/island-refs/01a: "the sky-dock on the east edge where the ferry ties up"), and M1's dock sat
// on its +X rim. Every number here is a stand-in that one constant moves; nothing here is the town's layout.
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
 * Stand-in: the middle of the world-greybox lane's island outline (its draft of 2026-12-06 11:49 PM,
 * engine-tests/greybox/src/layout.mjs OUTLINE_CTRL: x from -119 to 27, z from -78 to 65, about 146 by 143 m), the
 * town's own frame (origin anchor.roost, +X east, +Z south). One constant to move when the town settles.
 */
export const HAVEN: IslandOutline = { at: [-46, 0, -6], across: 150, depth: 110 };

/**
 * The room for the windmill's water: where it goes over the rim, and the column of open sky kept clear from there
 * down to where it meets the cloud sea. Stand-in place: where the world-greybox lane's water channel crosses the
 * north rim (its draft's CHANNEL ends at (-31.4, -71.6), "where the water falls in one long fall into the
 * clouds"). The windmill's piece owns the fall itself and moves this when the town is laid out.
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
    rim: [-31.4, -1, -71.6],
    sea: [-31.4, CLOUD_SEA.level, -79.6],
    keepClear: 32,
    splashRadius: 38,
    splashStrength: 1
};

/** The fall's column as the stand-in islands and wisps keep clear of it. */
export const fallColumn = (fall: FallRoom = FALL): { x: number; z: number; radius: number; bottom: number; top: number } => ({
    x: (fall.rim[0] + fall.sea[0]) / 2,
    z: (fall.rim[2] + fall.sea[2]) / 2,
    radius: fall.keepClear + Math.hypot(fall.rim[0] - fall.sea[0], fall.rim[2] - fall.sea[2]) / 2,
    bottom: fall.sea[1],
    top: fall.rim[1] + 30
});

/**
 * The four built far islands, as the library's far-islands file places them (aw-world-far-islands@1.0.0: each
 * island's origin is the middle of its top, standing at its anchor; sizes from M1's world.json "far_islands").
 */
export const BUILT_FAR_ISLANDS: readonly FarIsland[] = [
    { id: 'far.1', kind: 'table', at: [-200, 25, -440], across: 46, depth: 24, source: { kind: 'built', node: 'far.1' } },
    { id: 'far.2', kind: 'table', at: [420, -30, -850], across: 48, depth: 28, source: { kind: 'built', node: 'far.2' } },
    { id: 'far.3', kind: 'table', at: [-380, 120, -1950], across: 56, depth: 30, source: { kind: 'built', node: 'far.3' } },
    { id: 'far.4', kind: 'table', at: [760, -105, -280], across: 42, depth: 26, source: { kind: 'built', node: 'far.4' } }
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
