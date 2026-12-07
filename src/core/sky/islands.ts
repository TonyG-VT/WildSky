// The far islands, seen through cloud: engine-free rules for where they float, the stand-in shapes the sky draws
// until the lessons' models drop in, and the cloud wisps that veil them.
//
// Two sorts of far island:
// - built: the four in the library's far-islands file (aw-world-far-islands@1.0.0, nodes far.1 to far.4, each
//   standing at its anchor 484 to 1,990 m out); the sky places that file as it is.
// - stand-in: more islands further out, drawn in plain grey by code from a seed, so the sky never looks empty
//   (the user, 2026-12-06: "make sure it doesn't look sparse and barren, like these characters and the rest of them
//   aren't living there and being a part of this huge, sprawling archipelago world"; the approved far-islands board:
//   "Farther islands fade into blue haze, so there are always more beyond"). A lesson's island model (learn-lp1-part2)
//   drops into any stand-in's place through the sky's control, at the same spot and size.
//
// Through cloud: the far islands' one control is the veil, 0 clear to 1 hidden. It sets how thick the cloud wisps
// hang round each island (round its underside and drifting across it), on top of the air that fades far things.
import { createRng, type Rng } from './rng.ts';
import { clamp01, cross, normalize, smooth, sub, type V3 } from './vec.ts';

export type IslandKind = 'table' | 'spire' | 'islet';

export interface FarIsland {
    readonly id: string;
    readonly kind: IslandKind;
    /** The middle of its top, metres in the world's frame. */
    readonly at: V3;
    /** How wide its top is, and how far its underside hangs below the top, metres. */
    readonly across: number;
    readonly depth: number;
    /** Built: a node in the library's far-islands file. Stand-in: drawn in code until a model drops in. */
    readonly source: { readonly kind: 'built'; readonly node: string } | { readonly kind: 'standin'; readonly seed: string };
}

/** A shape as plain arrays, ready for the engine to make a mesh from. */
export interface MeshData {
    readonly positions: Float32Array;
    readonly normals: Float32Array;
    readonly indices: Uint16Array;
}

/** Bearings: 0 north (-Z), 90 east (+X), 180 south (+Z), 270 west (-X), in degrees. */
export function bearingVector(bearingDeg: number): V3 {
    const b = (bearingDeg * Math.PI) / 180;
    return [Math.sin(b), 0, -Math.cos(b)];
}

/** The bearing from one place to another, degrees (0 north, 90 east). */
export function bearingTo(from: V3, to: V3): number {
    const dx = to[0] - from[0];
    const dz = to[2] - from[2];
    const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
    return deg < 0 ? deg + 360 : deg;
}

/** A point on an island's rim (its top's edge) toward a bearing, a little under the top (where a thread ties). */
export function rimPoint(island: { readonly at: V3; readonly across: number }, bearingDeg: number, drop = 1.5): V3 {
    const v = bearingVector(bearingDeg);
    const r = island.across / 2 * 0.94;
    return [island.at[0] + v[0] * r, island.at[1] - drop, island.at[2] + v[2] * r];
}

// ---------------------------------------------------------------------------------------------- the shapes

/** A smooth wobble round a ring, from a seed: a few low waves, so a rim is irregular but never spiky. */
function ringWobble(r: Rng, count: number, amount: number): number[] {
    const waves = [1, 2, 3, 5].map((k) => ({ k, a: r.range(0.3, 1) / k, p: r.range(0, Math.PI * 2) }));
    const sumA = waves.reduce((s, w) => s + w.a, 0);
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
        const th = (i / count) * Math.PI * 2;
        let v = 0;
        for (const w of waves) v += w.a * Math.sin(w.k * th + w.p);
        out.push(1 + (amount * v) / sumA);
    }
    return out;
}

/**
 * A stand-in island in grey: a flat grassy top with an irregular rim, a soil lip, and a rocky underside tapering
 * in steps to a point, the way the approved island boards draw them. Built round its own top's middle (0, 0, 0).
 */
export function islandMesh(island: FarIsland): MeshData {
    const seed = island.source.kind === 'standin' ? island.source.seed : island.id;
    const r = createRng(`island-shape/${seed}`);
    const R = island.across / 2;
    const seg = island.kind === 'islet' ? 14 : 24;
    const rim = ringWobble(r.fork('rim'), seg, 0.16);
    const rings = island.kind === 'islet' ? 4 : 6;
    const pos: number[] = [];
    const idx: number[] = [];
    // top: a middle point a little raised, then the rim
    pos.push(0, R * 0.03, 0);
    for (let i = 0; i < seg; i++) {
        const th = (i / seg) * Math.PI * 2;
        pos.push(Math.cos(th) * R * rim[i]!, 0, Math.sin(th) * R * rim[i]!);
    }
    for (let i = 0; i < seg; i++) idx.push(0, 1 + ((i + 1) % seg), 1 + i);
    // the lip just under the rim, then rings stepping in and down, each a little ragged
    const ringStart = (k: number): number => 1 + seg * k;
    const steps: Array<{ y: number; s: number }> = [{ y: -R * 0.05, s: 0.985 }];
    for (let k = 1; k <= rings; k++) {
        const f = k / (rings + 1);
        steps.push({ y: -island.depth * Math.pow(f, 1.1), s: Math.max(0.06, (1 - Math.pow(f, 1.55)) * r.range(0.92, 1.06)) });
    }
    const jag = r.fork('jag');
    for (const step of steps) {
        const wob = ringWobble(jag, seg, 0.12);
        for (let i = 0; i < seg; i++) {
            const th = (i / seg) * Math.PI * 2;
            const rr = R * rim[i]! * step.s * wob[i]!;
            pos.push(Math.cos(th) * rr, step.y + jag.range(-0.02, 0.02) * island.depth, Math.sin(th) * rr);
        }
    }
    for (let k = 0; k < steps.length; k++) {
        const a = ringStart(k);
        const b = ringStart(k + 1);
        for (let i = 0; i < seg; i++) {
            const i2 = (i + 1) % seg;
            idx.push(a + i, a + i2, b + i);
            idx.push(b + i, a + i2, b + i2);
        }
    }
    // the tip
    const tip = pos.length / 3;
    pos.push(r.range(-0.08, 0.08) * R, -island.depth, r.range(-0.08, 0.08) * R);
    const last = ringStart(steps.length);
    for (let i = 0; i < seg; i++) idx.push(last + i, last + ((i + 1) % seg), tip);
    // a spire stands up from the top: a narrow rock with its own point
    if (island.kind === 'spire') {
        const base = pos.length / 3;
        const sr = R * 0.24;
        const h = R * r.range(0.9, 1.4);
        const sseg = 10;
        for (let i = 0; i < sseg; i++) {
            const th = (i / sseg) * Math.PI * 2;
            pos.push(Math.cos(th) * sr + R * 0.1, R * 0.02, Math.sin(th) * sr);
        }
        const top = pos.length / 3;
        pos.push(R * 0.12, h, r.range(-0.05, 0.05) * R);
        for (let i = 0; i < sseg; i++) idx.push(base + ((i + 1) % sseg), base + i, top);
    }
    const positions = new Float32Array(pos);
    return { positions, normals: smoothNormals(positions, idx), indices: new Uint16Array(idx) };
}

/** Normals at each point: the average of the faces round it, weighted by their size. */
export function smoothNormals(positions: Float32Array, indices: readonly number[] | Uint16Array): Float32Array {
    const n = new Float32Array(positions.length);
    for (let t = 0; t + 2 < indices.length; t += 3) {
        const a = indices[t]!, b = indices[t + 1]!, c = indices[t + 2]!;
        const pa: V3 = [positions[a * 3]!, positions[a * 3 + 1]!, positions[a * 3 + 2]!];
        const pb: V3 = [positions[b * 3]!, positions[b * 3 + 1]!, positions[b * 3 + 2]!];
        const pc: V3 = [positions[c * 3]!, positions[c * 3 + 1]!, positions[c * 3 + 2]!];
        const f = cross(sub(pb, pa), sub(pc, pa));
        for (const v of [a, b, c]) {
            n[v * 3] = n[v * 3]! + f[0];
            n[v * 3 + 1] = n[v * 3 + 1]! + f[1];
            n[v * 3 + 2] = n[v * 3 + 2]! + f[2];
        }
    }
    for (let v = 0; v < n.length; v += 3) {
        const u = normalize([n[v]!, n[v + 1]!, n[v + 2]!]);
        n[v] = u[0]; n[v + 1] = u[1]; n[v + 2] = u[2];
    }
    return n;
}

// ------------------------------------------------------------------------------------------- the layout

/** What the stand-in islands keep clear of: a column of sky (the fall) and the islands already there. */
export interface KeepClear {
    readonly columns: ReadonlyArray<{ readonly x: number; readonly z: number; readonly radius: number }>;
    readonly islands: readonly FarIsland[];
}

export interface StandInOptions {
    readonly seed: string;
    readonly count: number;
    /** Where they float: distance from `around`, and height, metres. */
    readonly around: V3;
    readonly near: number;
    readonly far: number;
    readonly low: number;
    readonly high: number;
}

/**
 * Stand-in far islands round a place, from a seed: a mix of tables, spires and islets, bigger the further out
 * (so far ones still read), never inside a kept-clear column, never crowding another island. The same seed gives
 * the same islands every run.
 */
export function standInIslands(options: StandInOptions, keep: KeepClear): FarIsland[] {
    const r = createRng(`stand-in-islands/${options.seed}`);
    const out: FarIsland[] = [];
    const placed: FarIsland[] = [...keep.islands];
    let tries = 0;
    while (out.length < options.count && tries < options.count * 60) {
        tries++;
        const bearing = r.range(0, 360);
        const d = options.near + (options.far - options.near) * Math.pow(r.float(), 0.8);
        const v = bearingVector(bearing);
        const at: V3 = [options.around[0] + v[0] * d, r.range(options.low, options.high), options.around[2] + v[2] * d];
        const roll = r.float();
        const kind: IslandKind = roll < 0.6 ? 'table' : roll < 0.8 ? 'spire' : 'islet';
        const grow = 0.6 + 0.8 * ((d - options.near) / Math.max(1, options.far - options.near));
        const across = (kind === 'islet' ? r.range(14, 30) : r.range(36, 90)) * grow;
        const depth = across * (kind === 'islet' ? r.range(1.0, 1.5) : r.range(0.75, 1.15));
        const candidate: FarIsland = { id: `isle.${out.length + 1}`, kind, at, across, depth, source: { kind: 'standin', seed: `${options.seed}/${out.length + 1}` } };
        if (keep.columns.some((c) => Math.hypot(at[0] - c.x, at[2] - c.z) < c.radius + across)) continue;
        if (placed.some((p) => Math.hypot(at[0] - p.at[0], at[1] - p.at[1], at[2] - p.at[2]) < (p.across + across) * 1.6 + 60)) continue;
        out.push(candidate);
        placed.push(candidate);
    }
    return out;
}

// --------------------------------------------------------------------------------------- through cloud

/** One cloud wisp: a soft card of cloud facing the camera. */
export interface Wisp {
    readonly at: V3;
    /** How wide, metres. */
    readonly size: number;
    /** How much it shows at full veil, 0 to 1. */
    readonly opacity: number;
    /** Its own pattern. */
    readonly seed: number;
}

/**
 * The wisps that veil an island: one round its middle that can hide it, a skirt of cloud round its underside so it
 * seems to float in cloud, and drifts across it. `count` per island (the tier's; the middle one always). Never
 * inside a kept-clear column.
 */
export function wispsFor(island: FarIsland, count: number, keep: KeepClear['columns'] = []): Wisp[] {
    const r = createRng(`wisps/${island.id}`);
    const R = island.across / 2;
    const out: Wisp[] = [];
    const clear = (at: V3): boolean => !keep.some((c) => Math.hypot(at[0] - c.x, at[2] - c.z) < c.radius);
    const middle: V3 = [island.at[0], island.at[1] - island.depth * 0.42, island.at[2]];
    if (count > 0 && clear(middle)) out.push({ at: middle, size: Math.max(R * 2.6, island.depth * 1.6), opacity: 0.92, seed: r.range(0, 1000) });
    for (let i = 1; i < count; i++) {
        const skirt = i <= Math.ceil((count - 1) * 0.6);
        const b = r.range(0, 360);
        const v = bearingVector(b);
        const reach = skirt ? r.range(0.5, 1.0) * R : r.range(0.2, 0.8) * R;
        const y = skirt ? -island.depth * r.range(0.45, 0.95) : -island.depth * r.range(0.0, 0.3);
        const at: V3 = [island.at[0] + v[0] * reach, island.at[1] + y, island.at[2] + v[2] * reach];
        if (!clear(at)) continue;
        out.push({ at, size: R * (skirt ? r.range(1.8, 2.8) : r.range(1.2, 2.0)), opacity: skirt ? r.range(0.6, 0.9) : r.range(0.35, 0.6), seed: r.range(0, 1000) });
    }
    return out;
}

/** How much a wisp shows for the veil control: nothing at 0, its own opacity at 1, easing between. */
export function wispOpacity(wisp: Wisp, veil: number): number {
    return wisp.opacity * smooth(clamp01(veil));
}
