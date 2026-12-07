// The cloud sea under the islands: its rules, engine-free.
//
// The cloud sea lies still in the world and the ferry really moves over it (settled 2026-12-06 about 4:10 PM:
// "the ferry really moves through the world and the cloud sea lies still under it", pieces.md place.cloud-sea),
// so its clouds are fixed to world places: what makes it look like it moves under the ferry is the ferry going by.
// On top of that it has its one control, its drift: the slow flow of the clouds themselves along the wind, in
// metres a second (0 holds them still). Its mesh follows the camera so it reaches the horizon from anywhere, but
// the clouds are worked out from world places, so moving the mesh never moves a cloud.
//
// Room for the windmill's water: the user's change of 2026-12-06 ("the water will overflow over the archipelago
// and fall into the openness"; picked: "E's Big mill, D's fall" and "The water source is magical and bubbles up
// from within the island") sends one long fall off the island's rim into the clouds. Where it meets them the
// cloud sea churns: a fall spot lifts the clouds into a mound of spray that rolls faster than the sea round it.
// The sky leaves that column clear (layout.ts and its test); the fall itself belongs to the windmill's piece.
import { clamp01, type V3 } from './vec.ts';

/** Where a fall of water meets the cloud sea. */
export interface FallSpot {
    /** Where the water meets the clouds, on the sea (x, z in metres; y is the sea's own level). */
    readonly x: number;
    readonly z: number;
    /** How far the churned, lifted cloud reaches from the middle, metres. */
    readonly radius: number;
    /** How strongly it churns and lifts, 0 none to 1 a full fall. */
    readonly strength: number;
}

export interface CloudSeaState {
    /** The height of the cloud tops, metres (the islands' undersides hang above it). */
    readonly level: number;
    /** The one control: how fast the clouds themselves flow along the wind, metres a second. */
    readonly drift: number;
    /** The wind's direction across the sea (x, z; any length). */
    readonly windX: number;
    readonly windZ: number;
    /** Where falls meet the sea (at most MAX_FALLS). */
    readonly falls: readonly FallSpot[];
}

/** The most falls the cloud sea's drawing can churn at once. */
export const MAX_FALLS = 2;

/** The sea's stand-in values: tops 150 m under the town (where the first build's flat stand-in sat), a slow drift. */
export const CLOUD_SEA: CloudSeaState = { level: -150, drift: 1.2, windX: 1, windZ: 0.35, falls: [] };

/**
 * How far the clouds' pattern has flowed at game time `timeSec`: the drift times the time along the wind,
 * as an (x, z) offset in metres. The drawing subtracts it from each world place before working out the cloud.
 */
export function driftOffset(state: CloudSeaState, timeSec: number): readonly [number, number] {
    const l = Math.hypot(state.windX, state.windZ);
    if (l < 1e-9 || state.drift === 0) return [0, 0];
    const k = (state.drift * timeSec) / l;
    return [state.windX * k, state.windZ * k];
}

/**
 * Where to put the sea's mesh for a camera at (x, z): under the camera, moved in whole steps, so the mesh's
 * own rings land on the same places each time (a fine mesh never swims). The clouds don't depend on it.
 */
export function seaCentre(cameraX: number, cameraZ: number, step: number): readonly [number, number] {
    if (!(step > 0)) return [cameraX, cameraZ];
    return [Math.round(cameraX / step) * step, Math.round(cameraZ / step) * step];
}

/** Checks a cloud sea's values; throws naming what is wrong. */
export function checkCloudSea(state: CloudSeaState): void {
    if (!Number.isFinite(state.level)) throw new Error('cloud sea: its level must be a number');
    if (!Number.isFinite(state.drift) || state.drift < 0) throw new Error(`cloud sea: drift must be 0 or more metres a second, got ${state.drift}`);
    if (state.falls.length > MAX_FALLS) throw new Error(`cloud sea: at most ${MAX_FALLS} falls, got ${state.falls.length}`);
    for (const f of state.falls) {
        if (!(f.radius > 0)) throw new Error(`cloud sea: a fall's radius must be above 0, got ${f.radius}`);
        if (!(f.strength >= 0 && f.strength <= 1)) throw new Error(`cloud sea: a fall's strength is 0 to 1, got ${f.strength}`);
    }
}

/** The fall spots as the drawing takes them: (x, z, radius, strength) per fall, zeros for the unused. */
export function fallUniforms(state: CloudSeaState): Float32Array {
    const out = new Float32Array(MAX_FALLS * 4);
    state.falls.slice(0, MAX_FALLS).forEach((f, i) => {
        out[i * 4] = f.x;
        out[i * 4 + 1] = f.z;
        out[i * 4 + 2] = f.radius;
        out[i * 4 + 3] = clamp01(f.strength);
    });
    return out;
}

/** How far a point is above the cloud sea's tops (negative: under them). */
export function heightAboveSea(state: CloudSeaState, p: V3): number {
    return p[1] - state.level;
}

/**
 * Where to put the tiles of a cloud sea made of a repeating model (the drop-in for a lesson's cloud sea:
 * learn-lp1-part2's "endless moving ground"): a square of `across` by `across` tiles, each `tile` metres wide,
 * round the camera. The tiles sit on world places (so the clouds lie still in the world as the ferry goes over),
 * moved by the clouds' drift; when the camera crosses a tile, the square steps one tile, so a tile always lands
 * exactly where one was (the model must repeat at its edges). Returns the middle of each tile, (x, z).
 */
export function tilePlaces(cameraX: number, cameraZ: number, drift: readonly [number, number], tile: number, across: number): Array<readonly [number, number]> {
    if (!(tile > 0)) throw new Error(`cloud sea: a tile must be wider than 0, got ${tile}`);
    const n = Math.max(1, Math.floor(across));
    const ox = drift[0] - Math.floor(drift[0] / tile) * tile;
    const oz = drift[1] - Math.floor(drift[1] / tile) * tile;
    const cx = Math.round((cameraX - ox) / tile);
    const cz = Math.round((cameraZ - oz) / tile);
    const half = (n - 1) / 2;
    const out: Array<readonly [number, number]> = [];
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            out.push([(cx + i - Math.floor(half)) * tile + ox, (cz + j - Math.floor(half)) * tile + oz]);
        }
    }
    return out;
}
