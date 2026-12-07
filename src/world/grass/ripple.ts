// The ripple that runs through the grass toward a goal when the child asks the way, engine-free.
//
// The plan: "When the child asks for the way, the tail points and a ripple runs through the grass. There's no
// arrow or compass on screen." The slice contract: "the tail points and a ripple runs through the grass toward
// the goal". The M1 kit's test numbers (kit/m1-roost.yaml, tassel.pointing.ripple, BOC-22, never rules): it
// "starts at the child and runs along the ground toward the goal at about 8 m/s, for up to 30 m or until it
// reaches the goal, as a band of grass about 2 m wide bending away from the child. It is part of the grass
// itself, never a drawn overlay; where there is no grass on the way, it runs through the next grass in that
// direction."
//
// So a ripple is a path (a straight line to the goal, or the route the path finder gives) and a front that runs
// along it; every blade near the path works out in the shader how far it is along and across the path and
// bends forward, away from the child, as the front passes, with a light glint, then springs back. Blades on
// ground with no grass simply aren't there, so the ripple shows again in the next grass along the way.

export interface XZ {
    readonly x: number;
    readonly z: number;
}

export interface RippleOptions {
    /** Metres a second (default 6.5: slow enough for a child's eye to follow it; the M1 kit tried about 8). */
    readonly speed?: number;
    /** The longest it runs, metres (default 30). */
    readonly maxLength?: number;
    /** The band's width, metres (default 3: wide enough to show on both sides of the child seen from behind). */
    readonly width?: number;
    /** How far from the child it starts, metres (default 0.8: just in front of them). */
    readonly startGap?: number;
    /** How far short of the goal it stops, metres (default 0.4). */
    readonly endGap?: number;
}

/** The most points a path keeps (the shader takes six). */
export const RIPPLE_POINTS = 6;

export interface Ripple {
    /** Up to six points: x, z and the distance along the path to each, laid flat (x0, z0, s0, x1, ...). */
    readonly points: Float32Array;
    readonly count: number;
    readonly length: number;
    readonly speed: number;
    readonly halfWidth: number;
    /** Game seconds it starts. */
    readonly start: number;
    /** Game seconds the front reaches the end. */
    readonly arrive: number;
    /** Game seconds the last of it has faded. */
    readonly end: number;
}

export interface RippleState {
    /** Metres along the path to the front. */
    readonly front: number;
    /** 0..1: how strongly it shows now (it grows at the start and dies away at the end). */
    readonly strength: number;
    readonly done: boolean;
}

/** Drops points that barely change the path's line, keeping the ends, until there are at most `most`. */
export function simplifyPath(path: readonly XZ[], most = RIPPLE_POINTS): XZ[] {
    const pts = path.filter((p, i) => i === 0 || Math.hypot(p.x - path[i - 1]!.x, p.z - path[i - 1]!.z) > 0.05);
    while (pts.length > most) {
        // drop the middle point whose removal moves the path least
        let best = 1, bestCost = Infinity;
        for (let i = 1; i < pts.length - 1; i++) {
            const a = pts[i - 1]!, b = pts[i]!, c = pts[i + 1]!;
            const ex = c.x - a.x, ez = c.z - a.z, l = Math.hypot(ex, ez) || 1;
            const cost = Math.abs((b.x - a.x) * ez - (b.z - a.z) * ex) / l;
            if (cost < bestCost) { bestCost = cost; best = i; }
        }
        pts.splice(best, 1);
    }
    return pts;
}

/**
 * Plans a ripple from the child toward a goal: along `path` (the child first, the goal last), cut to its
 * longest length, starting a little in front of the child and stopping a little short of the goal.
 */
export function planRipple(path: readonly XZ[], now: number, options: RippleOptions = {}): Ripple {
    const speed = options.speed ?? 6.5;
    const maxLength = options.maxLength ?? 30;
    const halfWidth = (options.width ?? 3) / 2;
    const startGap = options.startGap ?? 0.8;
    const endGap = options.endGap ?? 0.4;
    if (path.length < 2) throw new Error('ripple: a path needs at least two points');
    if (!(speed > 0) || !(maxLength > 0) || !(halfWidth > 0)) throw new Error('ripple: speed, length and width must be above 0');

    // walk the path from startGap to (its end - endGap), at most maxLength long
    const full: number[] = [0];
    for (let i = 1; i < path.length; i++) full.push(full[i - 1]! + Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.z - path[i - 1]!.z));
    const total = full[full.length - 1]!;
    const from = Math.min(startGap, total * 0.25);
    const to = Math.max(from + 0.5, Math.min(total - endGap, from + maxLength));
    const at = (s: number): XZ => {
        const t = Math.max(0, Math.min(total, s));
        for (let i = 1; i < path.length; i++) {
            if (t <= full[i]! || i === path.length - 1) {
                const seg = full[i]! - full[i - 1]!;
                const u = seg > 0 ? (t - full[i - 1]!) / seg : 0;
                return { x: path[i - 1]!.x + (path[i]!.x - path[i - 1]!.x) * u, z: path[i - 1]!.z + (path[i]!.z - path[i - 1]!.z) * u };
            }
        }
        return path[path.length - 1]!;
    };
    const kept: XZ[] = [at(from)];
    for (let i = 1; i < path.length - 1; i++) if (full[i]! > from && full[i]! < to) kept.push(path[i]!);
    kept.push(at(to));
    const pts = simplifyPath(kept);
    const points = new Float32Array(RIPPLE_POINTS * 3);
    let s = 0;
    for (let i = 0; i < pts.length; i++) {
        if (i > 0) s += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.z - pts[i - 1]!.z);
        points[i * 3] = pts[i]!.x;
        points[i * 3 + 1] = pts[i]!.z;
        points[i * 3 + 2] = s;
    }
    // unused points repeat the last, so the shader's spare segments have no length
    for (let i = pts.length; i < RIPPLE_POINTS; i++) {
        points[i * 3] = points[(pts.length - 1) * 3]!;
        points[i * 3 + 1] = points[(pts.length - 1) * 3 + 1]!;
        points[i * 3 + 2] = s;
    }
    const arrive = now + s / speed;
    return { points, count: pts.length, length: s, speed, halfWidth, start: now, arrive, end: arrive + 1.2 };
}

/** Where the front is and how strongly the ripple shows at game time `now`. */
export function rippleAt(r: Ripple, now: number): RippleState {
    if (now < r.start) return { front: 0, strength: 0, done: false };
    if (now >= r.end) return { front: r.length, strength: 0, done: true };
    const front = Math.min(r.length, (now - r.start) * r.speed);
    const grow = Math.min(1, (now - r.start) / 0.3);
    const die = now <= r.arrive ? 1 : Math.max(0, 1 - (now - r.arrive) / (r.end - r.arrive));
    const s = grow * die;
    return { front, strength: s * s * (3 - 2 * s), done: false };
}

/**
 * How strongly the ripple bends a blade at a point along and across its path (the shader's awRipple): a wave
 * whose crest the blade meets about 0.35 m ahead of it, then swings a little back behind the crest and settles
 * over about 2 m, with a soft edge at the band's sides. `along` is the blade's distance along the path, `across`
 * its distance from it. Negative values lean the blade back toward the child.
 */
export function rippleBand(along: number, across: number, front: number, halfWidth: number): number {
    const d = along - front;
    const ahead = d > 0 ? 1 - Math.min(1, d / 0.35) : 1;
    const wake = d < 0 ? Math.exp(d / 1.2) * Math.cos(d * 1.9) : 1;
    const edge = 1 - Math.min(1, Math.max(0, (Math.abs(across) - halfWidth * 0.55) / (halfWidth * 0.45)));
    const e = edge * edge * (3 - 2 * edge);
    return Math.max(0, ahead) * wake * e;
}
