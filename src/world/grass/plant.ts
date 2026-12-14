// Planting: where every blade stands, engine-free, so it can be tested in Node.
//
// Grassworks plants on a grid and finds the ground's height on the graphics chip from one top-down height
// picture, which can't tell separate islands (or an island and the gap below it) apart (kit/m1-roost.yaml,
// grass.fixes F1). Ours plants every blade on the ground mesh itself: each triangle of a ground that carries
// the grass amount in COLOR_0 (drop-in spec rule 21) gets blades scattered over its own surface, so a blade's
// root is on the ground wherever that ground is, on any island at any height, and there is never grass where
// there is no ground. The amount, read as data:
//   0          no grass (paths, the plaza, pads, within 3 m of the roost),
//   0 to 0.5   the lawn thickening from none to full,
//   0.5 to 1   the lawn growing into the long grass, which also gets seed stalks near 1.
//
// Every blade is 24 bytes, the grass's own instance format (grass/shader.ts reads it):
//   0-15   float32 x, y, z of its root, and its length in metres
//   16-19  unorm8  facing (0..1 of a turn), width (0..1 of WIDTH_MAX), rank (0..1), its own random value
//   20-23  unorm8  the ground's slope (normal x and z, 0..1 for -1..1), kind (0 a blade, 1 a seed stalk), rest lean
// The rank orders the blades of a tile: far from the eye only the low ranks are drawn (Grassworks keeps "a fixed
// random share" at each level of detail), so blades are stored by rank and a tile draws its first so many.
import { noise2 } from '../wind.ts';
import type { GrassTier } from './tiers.ts';

export const BLADE_BYTES = 24;
/** The widest a blade's stored width can say, in metres. */
export const WIDTH_MAX = 0.05;
/** The most a blade leans over at rest, in radians (its stored lean is a share of this). */
export const LEAN_MAX = 2.0;
/** Blades at least this long go in a tile's tall group, drawn with more segments. */
export const TALL_FROM = 0.16;

/** The blades' sizes, in metres, from the approved pictures and the kit's lawn heights. */
export interface BladeShape { readonly length: readonly [number, number]; readonly width: readonly [number, number]; readonly lean: readonly [number, number] }
export interface Shapes { readonly lawn: BladeShape; readonly long: BladeShape; readonly stalk: BladeShape }

export const SHAPES: Shapes = {
    /** The lawn (kit/m1-roost.yaml grass.amounts, lawn_height_m 0.06 to 0.12). */
    lawn: { length: [0.065, 0.125], width: [0.009, 0.015], lean: [0.35, 0.95] },
    /**
     * The long grass's leaves: long, arching leaves whose tops make a layer round 0.35 to 0.4 m, so a knee-high
     * Gearling's face (its eyes 0.1 to 0.32 m up on the stand-ins) stays hidden from the follow camera (measured:
     * engine-tests/grass/RESULTS.md, H1); seed stalks rise above it to about the Skywright's waist.
     */
    long: { length: [0.58, 0.74], width: [0.011, 0.018], lean: [0.95, 1.4] },
    /** Seed stalks standing out of the long grass, about waist-high on the 1.25 m Skywright, gold at the head. */
    stalk: { length: [0.5, 0.64], width: [0.0035, 0.0045], lean: [0.08, 0.4] }
};

export interface GroundData {
    /** World-space x, y, z of every vertex. */
    readonly positions: ArrayLike<number>;
    /** Three vertex numbers per triangle. */
    readonly indices: ArrayLike<number>;
    /** The grass amount at every vertex, 0..1 (COLOR_0's red). */
    readonly amounts: ArrayLike<number>;
    /** World-space unit normals at every vertex; the face's own when absent. */
    readonly normals?: ArrayLike<number> | undefined;
}

/** Ground where nothing grows even though the mesh says grass: under something standing on it. */
export type KeepOut =
    | { readonly x: number; readonly z: number; readonly r: number }
    | { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };

export interface PlantOptions {
    readonly tier: GrassTier;
    readonly seed?: number;
    readonly keepOut?: readonly KeepOut[];
    /** The blades' sizes, when a look asks for others (default SHAPES). */
    readonly shapes?: Shapes;
}

export interface BladeGroup {
    /** Long grass and seed stalks (more segments), or the lawn. */
    readonly tall: boolean;
    readonly count: number;
    /** count x BLADE_BYTES bytes, in rank order. */
    readonly data: Uint8Array;
    readonly minY: number;
    readonly maxY: number;
    readonly longest: number;
}

export interface GrassTile {
    readonly ix: number;
    readonly iz: number;
    readonly x0: number;
    readonly z0: number;
    readonly size: number;
    readonly groups: readonly BladeGroup[];
}

export interface PlantResult {
    readonly tiles: readonly GrassTile[];
    readonly blades: number;
    readonly stalks: number;
    readonly tall: number;
    readonly short: number;
    readonly triangles: number;
    /** Square metres of ground that grows anything. */
    readonly grassArea: number;
}

// ------------------------------------------------------------------------------------------------ random

/** Each ground of a list grows from a seed of its own. */
export const seedOf = (seed: number, place: number): number => seed + place * 7919;

/** A small seeded random generator (mulberry32): the same blades every run. */
export function seeded(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const mix32 = (a: number, b: number): number => {
    let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
    h ^= h >>> 16;
    h = Math.imul(h, 0x45d9f3b);
    h ^= h >>> 16;
    return h >>> 0;
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (lo: number, hi: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
};
const toByte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));

// ------------------------------------------------------------------------------------------------ amounts

/** Leaf blades a square metre for a grass amount. */
export function bladeDensity(tier: GrassTier, amount: number): number {
    if (!(amount > 0)) return 0;
    if (amount <= 0.5) return tier.lawnDensity * (amount / 0.5);
    return lerp(tier.lawnDensity, tier.longDensity, Math.min(1, (amount - 0.5) / 0.5));
}

/** Seed stalks a square metre for a grass amount: only in the long grass. */
export function stalkDensity(tier: GrassTier, amount: number): number {
    return tier.stalkDensity * smooth(0.8, 1.0, amount);
}

/** How far a grass amount has grown from lawn toward long grass, 0..1. */
export function growth(amount: number): number {
    return Math.min(1, Math.max(0, (amount - 0.5) / 0.5));
}

function keptOut(x: number, z: number, keep: readonly KeepOut[]): boolean {
    for (const k of keep) {
        if ('r' in k) {
            if ((x - k.x) * (x - k.x) + (z - k.z) * (z - k.z) < k.r * k.r) return true;
        } else if (x >= k.minX && x <= k.maxX && z >= k.minZ && z <= k.maxZ) return true;
    }
    return false;
}

// ------------------------------------------------------------------------------------------------ planting

/** Scatters blades over a ground mesh and sorts them into tiles, each tile's groups in rank order. */
export function plantGround(ground: GroundData, options: PlantOptions): PlantResult {
    const { tier } = options;
    const SH = options.shapes ?? SHAPES;
    const seed = options.seed ?? 1;
    const keep = options.keepOut ?? [];
    const P = ground.positions, I = ground.indices, A = ground.amounts, N = ground.normals;
    const triCount = Math.floor(I.length / 3);
    if (A.length * 3 !== P.length) throw new Error(`grass: ${A.length} amounts for ${P.length / 3} vertices`);
    if (N && N.length !== P.length) throw new Error('grass: the normals and positions differ in length');

    // pass 1: how many places to try, at most, so the arrays are made once
    let capacity = 0;
    let grassArea = 0;
    const triArea = new Float64Array(triCount);
    const triMax = new Float64Array(triCount);
    for (let t = 0; t < triCount; t++) {
        const a = I[t * 3]!, b = I[t * 3 + 1]!, c = I[t * 3 + 2]!;
        const am = Math.max(A[a]!, A[b]!, A[c]!);
        if (!(am > 0)) continue;
        const ux = P[b * 3]! - P[a * 3]!, uy = P[b * 3 + 1]! - P[a * 3 + 1]!, uz = P[b * 3 + 2]! - P[a * 3 + 2]!;
        const vx = P[c * 3]! - P[a * 3]!, vy = P[c * 3 + 1]! - P[a * 3 + 1]!, vz = P[c * 3 + 2]! - P[a * 3 + 2]!;
        const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
        const area = 0.5 * Math.hypot(cx, cy, cz);
        triArea[t] = area;
        const maxDens = bladeDensity(tier, am) + stalkDensity(tier, am);
        triMax[t] = maxDens;
        capacity += Math.ceil(area * maxDens) + 1;
        grassArea += area * Math.min(1, am / 0.5);
    }

    const f32 = new Float32Array(capacity * 4);
    const u8 = new Uint8Array(capacity * 8);
    const slot = new Int32Array(capacity); // which tile and group
    const tileOf = new Map<number, number>(); // tile key -> tile number
    const tileIx: number[] = [], tileIz: number[] = [];
    let n = 0, stalks = 0;
    const size = tier.tileSize;

    for (let t = 0; t < triCount; t++) {
        const area = triArea[t]!;
        if (!(area > 0)) continue;
        const a = I[t * 3]!, b = I[t * 3 + 1]!, c = I[t * 3 + 2]!;
        const rnd = seeded(mix32(seed, t));
        const tries = Math.floor(area * triMax[t]! + rnd());
        // the face's own normal, facing up, when the mesh has none
        let fnx = 0, fny = 1, fnz = 0;
        if (!N) {
            const ux = P[b * 3]! - P[a * 3]!, uy = P[b * 3 + 1]! - P[a * 3 + 1]!, uz = P[b * 3 + 2]! - P[a * 3 + 2]!;
            const vx = P[c * 3]! - P[a * 3]!, vy = P[c * 3 + 1]! - P[a * 3 + 1]!, vz = P[c * 3 + 2]! - P[a * 3 + 2]!;
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
            const l = Math.hypot(nx, ny, nz) || 1;
            fnx = nx / l; fny = ny / l; fnz = nz / l;
        }
        for (let k = 0; k < tries; k++) {
            // a uniform point on the triangle
            let r1 = rnd(), r2 = rnd();
            if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
            const w0 = 1 - r1 - r2;
            const x = P[a * 3]! * w0 + P[b * 3]! * r1 + P[c * 3]! * r2;
            const y = P[a * 3 + 1]! * w0 + P[b * 3 + 1]! * r1 + P[c * 3 + 1]! * r2;
            const z = P[a * 3 + 2]! * w0 + P[b * 3 + 2]! * r1 + P[c * 3 + 2]! * r2;
            const am = A[a]! * w0 + A[b]! * r1 + A[c]! * r2;
            const pick = rnd() * triMax[t]!;
            const dBlade = bladeDensity(tier, am);
            const dStalk = stalkDensity(tier, am);
            let kind: number;
            if (pick < dBlade) kind = 0;
            else if (pick < dBlade + dStalk) kind = 1;
            else continue;
            if (keep.length > 0 && keptOut(x, z, keep)) continue;

            let nx = fnx, ny = fny, nz = fnz;
            if (N) {
                nx = N[a * 3]! * w0 + N[b * 3]! * r1 + N[c * 3]! * r2;
                ny = N[a * 3 + 1]! * w0 + N[b * 3 + 1]! * r1 + N[c * 3 + 1]! * r2;
                nz = N[a * 3 + 2]! * w0 + N[b * 3 + 2]! * r1 + N[c * 3 + 2]! * r2;
                const l = Math.hypot(nx, ny, nz) || 1;
                nx /= l; ny /= l; nz /= l;
                if (ny < 0) { nx = 0; ny = 1; nz = 0; }
            }

            const g = growth(am);
            // taller and shorter tufts across the field, so the long grass isn't one flat top
            const tuft = 0.84 + 0.32 * noise2(x * 0.42 + 3.1, z * 0.42 - 7.7);
            const pickL = rnd(), pickW = rnd(), pickLean = rnd();
            let length: number, width: number, lean: number;
            if (kind === 1) {
                length = lerp(SH.stalk.length[0], SH.stalk.length[1], pickL) * (0.94 + 0.12 * tuft);
                width = lerp(SH.stalk.width[0], SH.stalk.width[1], pickW);
                lean = lerp(SH.stalk.lean[0], SH.stalk.lean[1], pickLean);
                stalks++;
            } else {
                const lawnL = lerp(SH.lawn.length[0], SH.lawn.length[1], pickL);
                const longL = lerp(SH.long.length[0], SH.long.length[1], pickL) * tuft;
                length = lerp(lawnL, longL, g);
                width = lerp(lerp(SH.lawn.width[0], SH.lawn.width[1], pickW), lerp(SH.long.width[0], SH.long.width[1], pickW), g);
                lean = lerp(lerp(SH.lawn.lean[0], SH.lawn.lean[1], pickLean), lerp(SH.long.lean[0], SH.long.lean[1], pickLean), g);
                // a thin lawn (amount under 0.5) is shorter too, so it fades out instead of ending in a wall
                if (am < 0.5) length *= 0.55 + 0.45 * (am / 0.5);
            }
            width *= tier.widthScale;

            const ix = Math.floor(x / size), iz = Math.floor(z / size);
            const key = (ix + 4096) * 8192 + (iz + 4096);
            let tile = tileOf.get(key);
            if (tile === undefined) {
                tile = tileIx.length;
                tileOf.set(key, tile);
                tileIx.push(ix);
                tileIz.push(iz);
            }
            const tall = kind === 1 || length >= TALL_FROM ? 1 : 0;
            slot[n] = tile * 2 + tall;
            f32[n * 4] = x; f32[n * 4 + 1] = y; f32[n * 4 + 2] = z; f32[n * 4 + 3] = length;
            const o = n * 8;
            u8[o] = toByte(rnd());                       // facing
            u8[o + 1] = toByte(width / WIDTH_MAX);       // width
            u8[o + 2] = 0;                               // rank, given below
            u8[o + 3] = toByte(rnd());                   // its own random value
            u8[o + 4] = toByte(nx * 0.5 + 0.5);
            u8[o + 5] = toByte(nz * 0.5 + 0.5);
            u8[o + 6] = kind === 1 ? 255 : 0;
            u8[o + 7] = toByte(lean / LEAN_MAX);
            n++;
        }
    }

    // pass 2: count each tile group, then lay its blades out in a random order, which is their rank
    const groupCount = tileIx.length * 2;
    const counts = new Int32Array(groupCount);
    for (let i = 0; i < n; i++) counts[slot[i]!]!++;
    const starts = new Int32Array(groupCount + 1);
    for (let g = 0; g < groupCount; g++) starts[g + 1] = starts[g]! + counts[g]!;
    const order = new Int32Array(n);
    const fill = starts.slice(0, groupCount);
    for (let i = 0; i < n; i++) order[fill[slot[i]!]!++] = i;

    const tiles: GrassTile[] = [];
    let tallBlades = 0, shortBlades = 0;
    const shuffle = seeded(mix32(seed, 0x5eed));
    for (let tile = 0; tile < tileIx.length; tile++) {
        const groups: BladeGroup[] = [];
        for (const tall of [1, 0]) {
            const g = tile * 2 + tall;
            const s = starts[g]!, e = starts[g + 1]!, count = e - s;
            if (count === 0) continue;
            // Fisher-Yates over this group's blades
            for (let i = e - 1; i > s; i--) {
                const j = s + Math.floor(shuffle() * (i - s + 1));
                const tmp = order[i]!; order[i] = order[j]!; order[j] = tmp;
            }
            const data = new Uint8Array(count * BLADE_BYTES);
            const view = new DataView(data.buffer);
            let minY = Infinity, maxY = -Infinity, longest = 0;
            for (let r = 0; r < count; r++) {
                const i = order[s + r]!;
                const o = r * BLADE_BYTES;
                const y = f32[i * 4 + 1]!, len = f32[i * 4 + 3]!;
                view.setFloat32(o, f32[i * 4]!, true);
                view.setFloat32(o + 4, y, true);
                view.setFloat32(o + 8, f32[i * 4 + 2]!, true);
                view.setFloat32(o + 12, len, true);
                for (let b = 0; b < 8; b++) data[o + 16 + b] = u8[i * 8 + b]!;
                data[o + 18] = toByte((r + 0.5) / count);
                if (y < minY) minY = y;
                if (y + len > maxY) maxY = y + len;
                if (len > longest) longest = len;
            }
            groups.push({ tall: tall === 1, count, data, minY, maxY, longest });
            if (tall) tallBlades += count; else shortBlades += count;
        }
        tiles.push({ ix: tileIx[tile]!, iz: tileIz[tile]!, x0: tileIx[tile]! * size, z0: tileIz[tile]! * size, size, groups });
    }
    return { tiles, blades: n, stalks, tall: tallBlades, short: shortBlades, triangles: triCount, grassArea };
}

/** Reads one blade back out of a group's bytes (for tests and checks). */
export function readBlade(group: BladeGroup, index: number): {
    x: number; y: number; z: number; length: number; yaw: number; width: number; rank: number; seed: number;
    nx: number; nz: number; stalk: boolean; lean: number;
} {
    const o = index * BLADE_BYTES;
    const view = new DataView(group.data.buffer, group.data.byteOffset, group.data.byteLength);
    const d = group.data;
    return {
        x: view.getFloat32(o, true), y: view.getFloat32(o + 4, true), z: view.getFloat32(o + 8, true),
        length: view.getFloat32(o + 12, true),
        yaw: (d[o + 16]! / 255) * Math.PI * 2,
        width: (d[o + 17]! / 255) * WIDTH_MAX,
        rank: d[o + 18]! / 255,
        seed: d[o + 19]! / 255,
        nx: (d[o + 20]! / 255) * 2 - 1,
        nz: (d[o + 21]! / 255) * 2 - 1,
        stalk: d[o + 22]! > 127,
        lean: (d[o + 23]! / 255) * LEAN_MAX
    };
}
