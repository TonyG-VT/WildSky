// Small vector and quaternion maths for Tassel's runtime, with no engine import, so Node can test it.
// Vectors are [x, y, z]; quaternions are [x, y, z, w], glTF's order. Angles are radians.
// The quaternion helpers follow what Blender's mathutils did when tools/art/tassel_kit.py made the file's
// reference clips (rotation_difference, the slerp a (a^-1 b)^t that can run past 1), so a port compares to
// the clips' keys.

export type V3 = readonly [number, number, number];
export type Q = readonly [number, number, number, number];

export const ZERO: V3 = [0, 0, 0];
export const X: V3 = [1, 0, 0];
export const Y: V3 = [0, 1, 0];
export const Z: V3 = [0, 0, 1];
export const QI: Q = [0, 0, 0, 1];

export const DEG = Math.PI / 180;

export function v3(x: number, y: number, z: number): V3 {
    return [x, y, z];
}
export function add(a: V3, b: V3): V3 {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
export function sub(a: V3, b: V3): V3 {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
export function scale(a: V3, s: number): V3 {
    return [a[0] * s, a[1] * s, a[2] * s];
}
/** a + b * s */
export function addScaled(a: V3, b: V3, s: number): V3 {
    return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
}
export function dot(a: V3, b: V3): number {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
export function cross(a: V3, b: V3): V3 {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function length(a: V3): number {
    return Math.hypot(a[0], a[1], a[2]);
}
export function distance(a: V3, b: V3): number {
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
/** The unit vector along a. A zero vector stays zero (callers that can meet one check its length first). */
export function unit(a: V3): V3 {
    const n = length(a);
    return n > 0 ? [a[0] / n, a[1] / n, a[2] / n] : [0, 0, 0];
}
export function lerp3(a: V3, b: V3, t: number): V3 {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
export function clamp(x: number, lo: number, hi: number): number {
    return x < lo ? lo : x > hi ? hi : x;
}
/** The angle between two directions (radians). */
export function angleBetween(a: V3, b: V3): number {
    const na = length(a), nb = length(b);
    if (na === 0 || nb === 0) return 0;
    return Math.acos(clamp(dot(a, b) / (na * nb), -1, 1));
}
/** 3u^2 - 2u^3 with u = (x - a) / (b - a) clamped to [0, 1]: the kit's smoothstep. */
export function smoothstep(a: number, b: number, x: number): number {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
}
/** The kit's ease: smoothstep of u clamped to [0, 1]. */
export function ease(u: number): number {
    const t = clamp(u, 0, 1);
    return t * t * (3 - 2 * t);
}
export function isFiniteV3(a: V3): boolean {
    return Number.isFinite(a[0]) && Number.isFinite(a[1]) && Number.isFinite(a[2]);
}
export function isFiniteQ(q: Q): boolean {
    return Number.isFinite(q[0]) && Number.isFinite(q[1]) && Number.isFinite(q[2]) && Number.isFinite(q[3]);
}

// --- quaternions ---------------------------------------------------------------------------------------------

export function qmul(a: Q, b: Q): Q {
    const [ax, ay, az, aw] = a;
    const [bx, by, bz, bw] = b;
    return [
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz
    ];
}
export function qconj(q: Q): Q {
    return [-q[0], -q[1], -q[2], q[3]];
}
export function qdot(a: Q, b: Q): number {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}
export function qnorm(q: Q): Q {
    const n = Math.hypot(q[0], q[1], q[2], q[3]);
    return n > 0 ? [q[0] / n, q[1] / n, q[2] / n, q[3] / n] : [0, 0, 0, 1];
}
/** The inverse of a quaternion (its conjugate over its squared norm). */
export function qinv(q: Q): Q {
    const n2 = qdot(q, q);
    return n2 > 0 ? [-q[0] / n2, -q[1] / n2, -q[2] / n2, q[3] / n2] : [0, 0, 0, 1];
}
/** v turned by the unit quaternion q. */
export function qrot(q: Q, v: V3): V3 {
    const [x, y, z, w] = q;
    // t = 2 (q.xyz x v); v' = v + w t + q.xyz x t
    const tx = 2 * (y * v[2] - z * v[1]);
    const ty = 2 * (z * v[0] - x * v[2]);
    const tz = 2 * (x * v[1] - y * v[0]);
    return [
        v[0] + w * tx + (y * tz - z * ty),
        v[1] + w * ty + (z * tx - x * tz),
        v[2] + w * tz + (x * ty - y * tx)
    ];
}
/** The rotation by angle (radians) about axis (made unit), right-handed. */
export function qaxis(axis: V3, angle: number): Q {
    const a = unit(axis);
    const s = Math.sin(angle / 2);
    return [a[0] * s, a[1] * s, a[2] * s, Math.cos(angle / 2)];
}
export function qrx(angle: number): Q {
    return [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];
}
export function qry(angle: number): Q {
    return [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
}
export function qrz(angle: number): Q {
    return [0, 0, Math.sin(angle / 2), Math.cos(angle / 2)];
}

/** A unit vector at right angles to v (Blender's ortho_v3_v3: swap the two largest-reaching axes). */
function ortho(v: V3): V3 {
    const ax = Math.abs(v[0]), ay = Math.abs(v[1]), az = Math.abs(v[2]);
    let r: V3;
    if (ax >= ay && ax >= az) r = [-v[1] - v[2], v[0], v[0]];
    else if (ay >= az) r = [v[1], -v[0] - v[2], v[1]];
    else r = [v[2], v[2], -v[0] - v[1]];
    return unit(r);
}

/**
 * The shortest turn that carries direction a onto direction b (mathutils' Vector.rotation_difference):
 * about a x b by the angle between them; for b straight against a, half a turn about a line at right angles
 * to a.
 */
export function qfromto(a: V3, b: V3): Q {
    const ua = unit(a), ub = unit(b);
    const ax = cross(ua, ub);
    const s = length(ax);
    const c = dot(ua, ub);
    if (s > 1.1920929e-7) {
        const ang = Math.atan2(s, c);
        const h = Math.sin(ang / 2) / s;
        return [ax[0] * h, ax[1] * h, ax[2] * h, Math.cos(ang / 2)];
    }
    if (c > 0) return [0, 0, 0, 1];
    const o = ortho(ua);
    return [o[0], o[1], o[2], 0];
}

/**
 * The kit's slerp (slerp_rots for one joint): a (a^-1 b)^t, the shorter way (b's sign flipped when a . b < 0).
 * For t past 1 it carries on turning the same way beyond b (the point's overshoot), and below 0 back past a.
 */
export function qslerp(a: Q, b: Q, t: number): Q {
    let bb = b;
    if (qdot(a, b) < 0) bb = [-b[0], -b[1], -b[2], -b[3]];
    const dq = qnorm(qmul(qinv(a), bb));
    const w = clamp(dq[3], -1, 1);
    const ang = 2 * Math.acos(w);
    if (ang < 1e-9) return bb;
    const s = Math.sqrt(Math.max(0, 1 - w * w));
    const axis: V3 = s > 1e-12 ? [dq[0] / s, dq[1] / s, dq[2] / s] : [1, 0, 0];
    return qmul(a, qaxis(axis, ang * t));
}

/** The angle (radians, 0 to pi) of the turn that carries a onto b. */
export function qangle(a: Q, b: Q): number {
    const d = Math.abs(qdot(qnorm(a), qnorm(b)));
    return 2 * Math.acos(clamp(d, 0, 1));
}

/** The turn's angle (radians) of a single quaternion from the identity. */
export function qturn(q: Q): number {
    return qangle(q, QI);
}

/** The unit direction a fraction t of the way from a to b along the great circle (the kit's slerp_dir). */
export function slerpDir(a: V3, b: V3, t: number): V3 {
    const ua = unit(a), ub = unit(b);
    const c = clamp(dot(ua, ub), -1, 1);
    if (c > 1 - 1e-9) return ua;
    const th = Math.acos(c);
    const st = Math.sin(th);
    if (st < 1e-12) {
        // straight against each other: the kit's formula divides by zero here; turn about a line at right
        // angles instead, which the rules never ask for (their goals and lifts never lie straight back)
        return qrot(qaxis(ortho(ua), th * t), ua);
    }
    return unit(addScaled(scale(ua, Math.sin((1 - t) * th)), ub, Math.sin(t * th)));
}
