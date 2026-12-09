// The drifting cloud shadows' map, and their rules. Engine-free (tested in Node: test/sky/cloud-shade.test.ts).
//
// The user (2026-12-07): "If it not too hard or cost too much in graphics to run, we could do clouds that move that
// cast soft shadows". The words they approved: "soft cloud shadows drifting slowly across the island, if they cost
// little on this Mac and on the 2020 iPad's lighter tier."
//
// How (the look-and-light skill's sky-air-water.md, section 4: "In the game: a scrolling grey texture multiplied
// into the sun term", and CG Boost's Master 3D Environments lessons 12.09 and 154 as the procedural-clouds fresh build
// tried them: a pattern of cloud shapes, its edges softened by how far the light travels from cloud to ground, slid
// over the land; patches tens to a couple of hundred metres across, so their edges cross the ground in view):
//   - one small map of cloud shapes, made once from a seed (the same on every machine), repeating every `period`
//     metres: round puffs heaped into clouds, their outlines broken by finer noise, the middles a little thicker
//     than the edges, each edge softened by a blur;
//   - the lit shader takes the sun's light times (1 - strength x the map); the map lies on the ground's level and a
//     place above or below it takes the shadow of the ground point on its line to the sun (cloud-shade.ts), so a
//     wall and the ground at its foot share a cloud's shadow, and a sun moving through a glide sweeps nothing;
//   - the map drifts with the sky's own clouds' wind, on the game clock;
//   - cloud shadows fade in as the sun rises and fade out again before golden hour.
//     The descending arc reaches full strength at the lower afternoon sun angle.
import { createRng } from '../../core/sky/rng.ts';
import { clamp01, elevationOf, type V3 } from '../../core/sky/vec.ts';

/** How the cloud shadows look and move. */
export interface CloudShadeLook {
    /** The map's pixels along a side, and how many metres it covers before it repeats. */
    readonly size: number;
    readonly period: number;
    readonly seed: string;
    /** The share of the ground under a cloud at any moment (about). */
    readonly cover: number;
    /** A cloud's radius, metres (each cloud is a heap of 3 to 6 puffs about this wide). */
    readonly cloudRadius: readonly [number, number];
    /** How soft a shadow's edge is: the blur's spread (its sigma), metres. */
    readonly edge: number;
    /** How much of the sun a cloud's middle takes away (0 none, 1 all). */
    readonly strength: number;
    /** No shadows with the sun under `fadeFromDeg` degrees; all of them from `fullAtDeg`. */
    readonly fadeFromDeg: number;
    readonly fullAtDeg: number;
    /** The descending arc can reach full strength at a lower sun angle than the morning. */
    readonly afternoonFullAtDeg?: number;
}

export const CLOUD_SHADE: CloudShadeLook = {
    size: 512,
    period: 1536,
    seed: 'aw-cloud-shade-v1',
    cover: 0.3,
    cloudRadius: [16, 95],
    edge: 7,
    // a cloud's middle takes 78% of the sun: lit ground under it reads about a fifth darker (the lesson's bar: at least
    // 15% darker; 0.6 gave 14.6% and barely read from afar), still lighter than the shade behind a wall
    strength: 0.78,
    fadeFromDeg: 12,
    fullAtDeg: 26,
    afternoonFullAtDeg: 21
};

/** The map: one value per pixel, 0 (clear sky) to 255 (a cloud's thickest middle), rows along +Z, columns along +X. */
export interface CloudShadeMap {
    readonly size: number;
    readonly period: number;
    readonly data: Uint8Array;
    /** The share of the map under a cloud (value over a fifth). */
    readonly cover: number;
    /** How long the map took to make, ms (for the cost notes). */
    readonly ms: number;
}

const smoothstep = (lo: number, hi: number, x: number): number => {
    const t = clamp01((x - lo) / (hi - lo));
    return t * t * (3 - 2 * t);
};

/** Value noise on a lattice of `cells` x `cells` that repeats with the map (0 to 1). */
function tiledNoise(size: number, cells: number, seed: string): Float32Array {
    const rng = createRng(seed);
    const lattice = new Float32Array(cells * cells);
    for (let i = 0; i < lattice.length; i++) lattice[i] = rng.float();
    const out = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
        const fy = (y / size) * cells;
        const iy = Math.floor(fy);
        const ty = fy - iy;
        const sy = ty * ty * (3 - 2 * ty);
        const y0 = iy % cells, y1 = (iy + 1) % cells;
        for (let x = 0; x < size; x++) {
            const fx = (x / size) * cells;
            const ix = Math.floor(fx);
            const tx = fx - ix;
            const sx = tx * tx * (3 - 2 * tx);
            const x0 = ix % cells, x1 = (ix + 1) % cells;
            const a = lattice[y0 * cells + x0]!, b = lattice[y0 * cells + x1]!;
            const c = lattice[y1 * cells + x0]!, d = lattice[y1 * cells + x1]!;
            out[y * size + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
        }
    }
    return out;
}

/** A separable Gaussian blur that wraps round the map's edges (so the map still repeats seamlessly). */
function blurWrapped(src: Float32Array, size: number, sigmaPx: number): Float32Array {
    if (sigmaPx < 0.3) return src;
    const r = Math.ceil(sigmaPx * 3);
    const w = new Float32Array(2 * r + 1);
    let sum = 0;
    for (let i = -r; i <= r; i++) { w[i + r] = Math.exp(-(i * i) / (2 * sigmaPx * sigmaPx)); sum += w[i + r]!; }
    for (let i = 0; i < w.length; i++) w[i] = w[i]! / sum;
    const tmp = new Float32Array(size * size);
    const out = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
        const row = y * size;
        for (let x = 0; x < size; x++) {
            let s = 0;
            for (let k = -r; k <= r; k++) s += src[row + ((x + k + size) % size)]! * w[k + r]!;
            tmp[row + x] = s;
        }
    }
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            let s = 0;
            for (let k = -r; k <= r; k++) s += tmp[((y + k + size) % size) * size + x]! * w[k + r]!;
            out[y * size + x] = s;
        }
    }
    return out;
}

/**
 * Makes the map of cloud shapes: clouds scattered at random (so some gather and some stand alone), of widely mixed
 * sizes, each a heap of round puffs joined softly (no crease where two meet) and stretched a little one way; their
 * outlines broken by three sizes of noise (holes and loose bits at the edges), cut so that about `cover` of the ground
 * is under a cloud; thick and thin parts inside each cloud; then blurred by `edge` metres. Repeats seamlessly.
 */
export function makeCloudShadeMap(look: CloudShadeLook = CLOUD_SHADE): CloudShadeMap {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const { size, period } = look;
    const px = period / size;
    const rng = createRng(look.seed);
    const [r0, r1] = look.cloudRadius;
    // enough clouds that their heaps cover about 1.5 times the share asked for, before the cut
    const meanArea = Math.PI * 1.15 * ((r0 * r0 + r0 * r1 + r1 * r1) / 3);
    const count = Math.max(4, Math.round((1.5 * look.cover * period * period) / meanArea));
    const K = 7;
    const acc = new Float32Array(size * size);
    for (let c = 0; c < count; c++) {
        const ox = rng.float() * period;
        const oz = rng.float() * period;
        // sizes spread evenly in scale (log-uniform): many small clouds, a few big ones
        const R = r0 * Math.pow(r1 / r0, rng.float());
        const puffs = 4 + Math.floor(rng.float() * 5);
        const stretchA = rng.float() * Math.PI;
        const stretch = 1 + 0.6 * rng.float();
        for (let k = 0; k < puffs; k++) {
            const a = rng.float() * Math.PI * 2;
            const d = k === 0 ? 0 : R * (0.3 + 0.6 * rng.float());
            const along = Math.cos(a) * d * stretch, across = Math.sin(a) * d;
            const px0 = ox + along * Math.cos(stretchA) - across * Math.sin(stretchA);
            const pz0 = oz + along * Math.sin(stretchA) + across * Math.cos(stretchA);
            const r = k === 0 ? R * 0.72 : R * (0.35 + 0.4 * rng.float());
            const rp = r / px;
            const cxp = px0 / px, czp = pz0 / px;
            const x0 = Math.floor(cxp - rp), x1 = Math.ceil(cxp + rp);
            const z0 = Math.floor(czp - rp), z1 = Math.ceil(czp + rp);
            for (let z = z0; z <= z1; z++) {
                const dz = (z + 0.5 - czp) * px;
                const row = (((z % size) + size) % size) * size;
                for (let x = x0; x <= x1; x++) {
                    const dx = (x + 0.5 - cxp) * px;
                    const q = r * r - dx * dx - dz * dz;
                    if (q <= 0) continue;
                    const h = Math.sqrt(q) / r;
                    acc[row + (((x % size) + size) % size)]! += Math.exp(K * h) - 1;
                }
            }
        }
    }
    // the heaps' height, softly joined, their outlines broken by noise of three sizes (about 45, 16 and 7 m)
    const n1 = tiledNoise(size, Math.max(2, Math.round(period / 45)), `${look.seed}/n1`);
    const n2 = tiledNoise(size, Math.max(2, Math.round(period / 16)), `${look.seed}/n2`);
    const n3 = tiledNoise(size, Math.max(2, Math.round(period / 7)), `${look.seed}/n3`);
    // thick and thin parts inside the clouds (about 70 m across)
    const thick = tiledNoise(size, Math.max(2, Math.round(period / 70)), `${look.seed}/thick`);
    const h = new Float32Array(size * size);
    for (let i = 0; i < h.length; i++) {
        const base = Math.log(1 + acc[i]!) / K;
        h[i] = base > 0 ? base + 0.3 * (n1[i]! - 0.5) + 0.14 * (n2[i]! - 0.5) + 0.06 * (n3[i]! - 0.5) : -1;
    }
    // cut where about `cover` of the map lies under a cloud
    const sorted = Float32Array.from(h).sort();
    const cut = sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor((1 - look.cover) * sorted.length)))]!;
    const cutAt = Math.max(cut, 0.02);
    const m = new Float32Array(size * size);
    for (let i = 0; i < m.length; i++) {
        const v = h[i]!;
        m[i] = v > cutAt ? smoothstep(cutAt, cutAt + 0.1, v) * (0.72 + 0.28 * smoothstep(0.2, 0.8, thick[i]!)) * (0.86 + 0.14 * smoothstep(cutAt, cutAt + 0.6, v)) : 0;
    }
    // the puffs' round outlines pushed about by a slow swirl of noise (up to about 14 m), so no cloud is a ring of circles
    const wx = tiledNoise(size, Math.max(2, Math.round(period / 55)), `${look.seed}/wx`);
    const wz = tiledNoise(size, Math.max(2, Math.round(period / 55)), `${look.seed}/wz`);
    const warped = new Float32Array(size * size);
    const amp = 14 / px;
    const at = (x: number, z: number): number => m[(((z % size) + size) % size) * size + (((x % size) + size) % size)]!;
    for (let z = 0; z < size; z++) {
        for (let x = 0; x < size; x++) {
            const i = z * size + x;
            const sx = x + (wx[i]! - 0.5) * 2 * amp, sz = z + (wz[i]! - 0.5) * 2 * amp;
            const ix = Math.floor(sx), iz = Math.floor(sz);
            const tx = sx - ix, tz = sz - iz;
            const a = at(ix, iz), b = at(ix + 1, iz), c = at(ix, iz + 1), d = at(ix + 1, iz + 1);
            warped[i] = a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
        }
    }
    const soft = blurWrapped(warped, size, look.edge / px);
    const data = new Uint8Array(size * size);
    let under = 0;
    for (let i = 0; i < data.length; i++) {
        const v = clamp01(soft[i]!);
        data[i] = Math.round(v * 255);
        if (v > 0.2) under++;
    }
    const t1 = typeof performance !== 'undefined' ? performance.now() : 0;
    return { size, period, data, cover: under / data.length, ms: t1 - t0 };
}

/** How strong the cloud shadows are with the sun this high (degrees): none low down, all of `strength` by day. */
export function cloudShadeStrength(sun: number | V3, look: CloudShadeLook = CLOUD_SHADE): number {
    // Midday lies at a bearing of 45 degrees. On the descending arc +Z exceeds -X.
    // An elevation alone retains the original height-based curve used by existing callers.
    const descending = typeof sun !== 'number' && sun[2] > -sun[0];
    const full = descending ? look.afternoonFullAtDeg ?? look.fullAtDeg : look.fullAtDeg;
    const height = typeof sun === 'number' ? sun : elevationOf(sun);
    return look.strength * smoothstep(look.fadeFromDeg, full, height);
}

/** The map's value (0 to 1) at a place on it, metres, read between pixels as the graphics chip does (bilinear). */
export function sampleMap(map: CloudShadeMap, x: number, z: number): number {
    const s = map.size;
    const fx = (x / map.period) * s - 0.5, fz = (z / map.period) * s - 0.5;
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const tx = fx - ix, tz = fz - iz;
    const at = (a: number, b: number): number => map.data[(((b % s) + s) % s) * s + (((a % s) + s) % s)]! / 255;
    const a = at(ix, iz), b = at(ix + 1, iz), c = at(ix, iz + 1), d = at(ix + 1, iz + 1);
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

/**
 * The sun's share left at a world place (1 in clear sun, lower under a cloud): the shader's awCloudShade, line for
 * line. The map lies at height `level` (the ground's: 0), drifted by `drift`; a place above or below it reads the map
 * where its line to the sun crosses that level.
 */
export function cloudShadeAt(map: CloudShadeMap, p: V3, toSun: V3, drift: readonly [number, number], level: number, strength: number): number {
    const k = (level - p[1]) / Math.max(toSun[1], 0.08);
    const x = p[0] + toSun[0] * k + drift[0];
    const z = p[2] + toSun[2] * k + drift[1];
    return 1 - strength * sampleMap(map, x, z);
}
