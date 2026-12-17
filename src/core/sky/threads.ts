// The threads of light strung across the sky between the islands: "taut when healthy, slack when drifted" (the
// plan's signature image, docs/plan.md "Look"). Engine-free: where each point of a thread is, how bright it is,
// and where its beads of light are, all as plain functions of the thread, its one control and the game time.
//
// Each thread's one control is its slack: 0 is taut and healthy (a near-straight line of light with beads gliding
// along it), 1 is slack and drifted (sagging deep, dark, its beads gone, tangled into loops). The approved island
// pictures draw both: "Fine golden threads of light run between them; some are tight, with beads of light gliding
// along, some hang slack" (look/island-refs/02a-far-islands.png), and the direction says the child glimpses
// threads "some slack and tangled" from the deck. Which thread is how slack is the story's: the layout file sets
// stand-in values and the game sets each one through the sky's control.
//
// The shape: the straight line between the two ends, sagging under its own weight (a parabola, which is a
// catenary to within a few percent at these sags), swaying slowly across the wind, and past half slack, curling
// into a loop or two. Both ends never move: every offset is zero at the ends.
import { createRng } from './rng.ts';
import { clamp01, cross, length, normalize, smooth, sub, type V3 } from './vec.ts';

export interface ThreadSpec {
    /** A short name: letters, digits, dots and dashes. */
    readonly id: string;
    /** Where the thread is tied at each end (metres, the world's frame). Beads glide from `from` to `to`. */
    readonly from: V3;
    readonly to: V3;
    /** The one control: 0 taut and healthy, 1 slack and drifted. */
    readonly slack: number;
    /** Seed for this thread's own sway and tangle, so two threads never move alike. */
    readonly seed?: string;
    /** The lowest it may hang (metres): a slack thread rests here rather than sinking into the cloud sea. */
    readonly floor?: number;
}

/** How a thread sways and tangles; the defaults are the stand-in's. */
export interface ThreadShape {
    /** Sag at the middle as a share of the span: taut, and fully slack. */
    readonly sagTaut: number;
    readonly sagSlack: number;
    /** Sideways sway at the middle as a share of the span: taut, and fully slack. */
    readonly swayTaut: number;
    readonly swaySlack: number;
    /** Slack above which loops start to form, and the loops' radius at full slack (share of span). */
    readonly tangleFrom: number;
    readonly loopRadius: number;
    /** The wind's direction across which threads sway (horizontal). */
    readonly wind: V3;
}

export const THREAD_SHAPE: ThreadShape = {
    sagTaut: 0.004,
    sagSlack: 0.24,
    swayTaut: 0.0015,
    swaySlack: 0.012,
    tangleFrom: 0.55,
    loopRadius: 0.035,
    wind: [1, 0, 0]
};

/** Sag at the middle, in metres, for a span and a slack. Grows smoothly with slack. */
export function sagMetres(span: number, slack: number, shape: ThreadShape = THREAD_SHAPE): number {
    const s = clamp01(slack);
    return span * (shape.sagTaut + (shape.sagSlack - shape.sagTaut) * Math.pow(s, 1.25));
}

/** The lowest point of the sagging line (before sway and loops) for a sag at the middle. */
function lowestY(yFrom: number, yTo: number, sag: number): number {
    // y(s) = yFrom + (yTo - yFrom) s - 4 sag s (1 - s): a parabola; its lowest point inside [0, 1]
    const d = yTo - yFrom;
    if (sag <= 0) return Math.min(yFrom, yTo);
    const s = Math.min(1, Math.max(0, (4 * sag - d) / (8 * sag)));
    return yFrom + d * s - 4 * sag * s * (1 - s);
}

/**
 * The sag a thread really takes: its slack's sag, but never so deep that it hangs below its floor (a slack thread
 * between two far islands rests just above the cloud tops instead of sinking into them).
 */
export function sagFor(spec: ThreadSpec, span: number, shape: ThreadShape = THREAD_SHAPE): number {
    const want = sagMetres(span, spec.slack, shape);
    const floor = spec.floor;
    if (floor === undefined || lowestY(spec.from[1], spec.to[1], want) >= floor) return want;
    if (Math.min(spec.from[1], spec.to[1]) <= floor) return 0;
    // the deepest sag that keeps the lowest point on the floor: the lowest point only sinks as the sag grows
    let lo = 0, hi = want;
    for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (lowestY(spec.from[1], spec.to[1], mid) >= floor) lo = mid; else hi = mid;
    }
    return lo;
}

/** How tangled a thread is (0 none, 1 fully): nothing until `tangleFrom`, then easing in. */
export function tangleOf(slack: number, shape: ThreadShape = THREAD_SHAPE): number {
    return smooth((clamp01(slack) - shape.tangleFrom) / (1 - shape.tangleFrom));
}

interface Loop {
    readonly at: number;
    readonly width: number;
    readonly turns: number;
    readonly lean: number;
}

interface Motion {
    readonly loops: readonly Loop[];
    readonly f1: number;
    readonly f2: number;
    readonly p1: number;
    readonly p2: number;
}

const motionCache = new Map<string, Motion>();

/** A thread's own sway speeds and where its loops form, from its seed (the same every run). */
function motionOf(spec: ThreadSpec): Motion {
    const key = spec.seed ?? spec.id;
    const known = motionCache.get(key);
    if (known) return known;
    const r = createRng(`thread/${key}`);
    const count = r.float() < 0.45 ? 2 : 1;
    const loops: Loop[] = [];
    for (let i = 0; i < count; i++) {
        const at = count === 1 ? r.range(0.32, 0.68) : (i === 0 ? r.range(0.22, 0.42) : r.range(0.58, 0.78));
        loops.push({ at, width: r.range(0.09, 0.13), turns: r.float() < 0.3 ? 2 : 1, lean: r.range(-0.6, 0.6) });
    }
    const m: Motion = { loops, f1: r.range(0.05, 0.09), f2: r.range(0.11, 0.17), p1: r.range(0, Math.PI * 2), p2: r.range(0, Math.PI * 2) };
    motionCache.set(key, m);
    return m;
}

/** The frame a thread bends in: along it, sideways (horizontal, across it) and its own up. */
export interface ThreadFrame {
    readonly span: number;
    readonly along: V3;
    readonly side: V3;
    readonly up: V3;
}

export function threadFrame(spec: ThreadSpec): ThreadFrame {
    const d = sub(spec.to, spec.from);
    const span = length(d);
    const along = normalize(d, [1, 0, 0]);
    // sideways: horizontal and at right angles to the thread (a vertical thread sways along x)
    const side = normalize(cross([0, 1, 0], along), [1, 0, 0]);
    const up = normalize(cross(along, side), [0, 1, 0]);
    return { span, along, side, up };
}

/**
 * Writes `count` points along the thread at game time `timeSec` into `out` (x, y, z after each other; at least
 * count * 3 long) and returns it. Point 0 is exactly `from` and the last exactly `to`.
 */
export function threadPoints(spec: ThreadSpec, timeSec: number, count: number, out?: Float32Array, shape: ThreadShape = THREAD_SHAPE): Float32Array {
    const n = Math.max(2, Math.floor(count));
    const pts = out ?? new Float32Array(n * 3);
    if (pts.length < n * 3) throw new Error(`thread ${spec.id}: room for ${pts.length / 3} points, asked for ${n}`);
    const { span, along, side, up } = threadFrame(spec);
    const slack = clamp01(spec.slack);
    const sag = sagFor(spec, span, shape);
    const m = motionOf(spec);
    const swayAmp = span * (shape.swayTaut + (shape.swaySlack - shape.swayTaut) * slack);
    const sway1 = Math.sin(2 * Math.PI * m.f1 * timeSec + m.p1);
    const sway2 = Math.sin(2 * Math.PI * m.f2 * timeSec + m.p2) * 0.35;
    const tangle = tangleOf(slack, shape);
    const loopR = span * shape.loopRadius * tangle;
    // the wind's push across the thread: the share of the wind at right angles to it
    const windAcross = Math.abs(side[0] * shape.wind[0] + side[2] * shape.wind[2]);
    const swayScale = 0.4 + 0.6 * windAcross;
    for (let i = 0; i < n; i++) {
        const s = i / (n - 1);
        const bell = 4 * s * (1 - s);
        // along the straight line
        let x = spec.from[0] + (spec.to[0] - spec.from[0]) * s;
        let y = spec.from[1] + (spec.to[1] - spec.from[1]) * s;
        let z = spec.from[2] + (spec.to[2] - spec.from[2]) * s;
        // its weight pulls it straight down
        y -= sag * bell;
        // it sways across the wind, more at the middle, more when slack
        const sw = swayAmp * swayScale * (sway1 * bell + sway2 * Math.sin(Math.PI * s * 2) * bell);
        x += side[0] * sw;
        z += side[2] * sw;
        // loops: a slack thread curls round on itself, in the plane of along and up, leaning sideways a little
        if (loopR > 0) {
            for (const loop of m.loops) {
                const w = (s - (loop.at - loop.width / 2)) / loop.width;
                if (w <= 0 || w >= 1) continue;
                const th = 2 * Math.PI * loop.turns * smooth(w);
                const back = -Math.sin(th) * loopR;
                const rise = (1 - Math.cos(th)) * loopR;
                const lean = rise * loop.lean;
                x += along[0] * back + up[0] * rise + side[0] * lean;
                y += along[1] * back + up[1] * rise + side[1] * lean;
                z += along[2] * back + up[2] * rise + side[2] * lean;
            }
        }
        pts[i * 3] = x;
        pts[i * 3 + 1] = y;
        pts[i * 3 + 2] = z;
    }
    // the ends exactly where they are tied, whatever rounding did
    pts[0] = spec.from[0]; pts[1] = spec.from[1]; pts[2] = spec.from[2];
    pts[(n - 1) * 3] = spec.to[0]; pts[(n - 1) * 3 + 1] = spec.to[1]; pts[(n - 1) * 3 + 2] = spec.to[2];
    return pts;
}

/** How many points to draw a thread with: enough that a loop is round and a long sag smooth. */
export function pointsFor(spec: ThreadSpec, shape: ThreadShape = THREAD_SHAPE): number {
    const tangled = tangleOf(spec.slack, shape) > 0;
    return tangled ? 220 : 96;
}

/** Reusable lengths for sampling many beads on the same polyline. Segment i ends at vertex i. */
export interface ThreadLengths {
    total: number;
    readonly segments: Float64Array;
}

/** The length of a polyline (points as x, y, z after each other). Optionally retain its segment lengths. */
export function polylineLength(pts: Float32Array, count: number, cache?: ThreadLengths): number {
    if (cache && cache.segments.length < count) throw new Error('thread: segment buffer is too short');
    let total = 0;
    for (let i = 1; i < count; i++) {
        const dx = pts[i * 3]! - pts[(i - 1) * 3]!;
        const dy = pts[i * 3 + 1]! - pts[(i - 1) * 3 + 1]!;
        const dz = pts[i * 3 + 2]! - pts[(i - 1) * 3 + 2]!;
        const segment = Math.hypot(dx, dy, dz);
        if (cache) cache.segments[i] = segment;
        total += segment;
    }
    if (cache) cache.total = total;
    return total;
}

/** How bright a thread is for its slack: 1 taut, falling to 0 as it goes slack (its light goes out). */
export function threadLight(slack: number): number {
    return 1 - smooth(clamp01(slack) / 0.85);
}

/** The beads of light on a thread. */
export interface BeadOptions {
    /** About one bead per this many metres of thread. */
    readonly spacing: number;
    /** How fast beads glide, metres a second. */
    readonly speed: number;
    /** Slack at which the beads have all gone. */
    readonly goneAt: number;
}

export const BEADS: BeadOptions = { spacing: 42, speed: 7, goneAt: 0.45 };

export interface Bead {
    /** Where along the thread, 0 at `from` to 1 at `to`. */
    readonly u: number;
    /** How much of the bead shows, 0 to 1 (beads fade in at the start and out at the end, and as the thread slackens). */
    readonly light: number;
}

/**
 * The beads on a thread at game time `timeSec`: evenly spaced, gliding from `from` toward `to` at a steady speed,
 * fading in as they leave one end and out as they reach the other, and fading away as the thread slackens (a
 * drifted thread carries nothing). Their count depends only on the span, so it never changes while they glide.
 */
export function beadsOn(spec: ThreadSpec, timeSec: number, options: BeadOptions = BEADS): Bead[] {
    const span = length(sub(spec.to, spec.from));
    if (span < 1e-6) return [];
    const count = Math.max(1, Math.round(span / options.spacing));
    const visible = 1 - smooth(clamp01(spec.slack) / options.goneAt);
    const travel = (options.speed * timeSec) / span;
    const beads: Bead[] = [];
    for (let i = 0; i < count; i++) {
        let u = i / count + travel;
        u -= Math.floor(u);
        const ends = smooth(u / 0.04) * smooth((1 - u) / 0.04);
        beads.push({ u, light: visible * ends });
    }
    return beads;
}

/** The point at `u` (0 to 1) along a polyline of `count` points, by length, written into `out`. */
export function pointAlong(pts: Float32Array, count: number, u: number, out: [number, number, number], cache?: ThreadLengths): [number, number, number] {
    const total = cache?.total ?? polylineLength(pts, count);
    let want = clamp01(u) * total;
    for (let i = 1; i < count; i++) {
        const ax = pts[(i - 1) * 3]!, ay = pts[(i - 1) * 3 + 1]!, az = pts[(i - 1) * 3 + 2]!;
        const bx = pts[i * 3]!, by = pts[i * 3 + 1]!, bz = pts[i * 3 + 2]!;
        const seg = cache ? cache.segments[i]! : Math.hypot(bx - ax, by - ay, bz - az);
        if (want <= seg || i === count - 1) {
            const f = seg > 0 ? clamp01(want / seg) : 0;
            out[0] = ax + (bx - ax) * f;
            out[1] = ay + (by - ay) * f;
            out[2] = az + (bz - az) * f;
            return out;
        }
        want -= seg;
    }
    out[0] = pts[(count - 1) * 3]!;
    out[1] = pts[(count - 1) * 3 + 1]!;
    out[2] = pts[(count - 1) * 3 + 2]!;
    return out;
}

/** The nearest a thread's line comes to a vertical column (centre x, z; radius), between two heights, in metres. */
export function nearestToColumn(pts: Float32Array, count: number, column: { readonly x: number; readonly z: number; readonly bottom: number; readonly top: number }): number {
    let best = Infinity;
    for (let i = 0; i < count; i++) {
        const y = pts[i * 3 + 1]!;
        if (y < column.bottom || y > column.top) continue;
        const d = Math.hypot(pts[i * 3]! - column.x, pts[i * 3 + 2]! - column.z);
        if (d < best) best = d;
    }
    return best;
}
