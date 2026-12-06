// math.mjs: small vector and quaternion helpers. Vectors are [x, y, z], quaternions [x, y, z, w], +Y up.
// Headings follow the walker: degrees, 0 faces +Z, 90 faces +X.

export const DEG = Math.PI / 180;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const lenH = (a) => Math.hypot(a[0], a[2]);
export const norm = (a) => { const l = len(a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0]; };
export const normH = (a) => { const l = Math.hypot(a[0], a[2]); return l > 1e-12 ? [a[0] / l, 0, a[2] / l] : [0, 0, 0]; };
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dist = (a, b) => len(sub(a, b));
export const distH = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const smoother = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };

export const qIdent = () => [0, 0, 0, 1];
export const qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qConj = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qAxis = (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; };
export const qYaw = (deg) => qAxis([0, 1, 0], deg * DEG);
export function qRot(q, v) {
    const [x, y, z, w] = q;
    const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
    return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
}
export function qNorm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
export function qSlerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    let bb = b;
    if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]]; }
    if (d > 0.9995) return qNorm([a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, a[2] + (bb[2] - a[2]) * t, a[3] + (bb[3] - a[3]) * t]);
    const th = Math.acos(d), s = Math.sin(th);
    const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return [a[0] * wa + bb[0] * wb, a[1] * wa + bb[1] * wb, a[2] * wa + bb[2] * wb, a[3] * wa + bb[3] * wb];
}
/** yaw about Y (deg), then pitch about the body's X (deg), then roll about the body's Z (deg). */
export function qYawPitchRoll(yawDeg, pitchDeg, rollDeg) {
    return qMul(qMul(qAxis([0, 1, 0], yawDeg * DEG), qAxis([1, 0, 0], pitchDeg * DEG)), qAxis([0, 0, 1], rollDeg * DEG));
}

/** Heading (walker degrees) of a ground direction. */
export const headingOf = (dx, dz) => Math.atan2(dx, dz) / DEG;
export const dirOf = (deg) => [Math.sin(deg * DEG), 0, Math.cos(deg * DEG)];
export function wrapDeg(a) { a = ((a + 180) % 360 + 360) % 360 - 180; return a; }
export const angleBetween = (from, to) => wrapDeg(to - from);
/** The heading of a rotation's own +Z axis, seen from above. */
export function headingOfQ(q) { const f = qRot(q, [0, 0, 1]); return headingOf(f[0], f[2]); }

/** Poses: { pos, rot }. */
export const toLocal = (pose, p) => qRot(qConj(pose.rot), sub(p, pose.pos));
export const toWorld = (pose, l) => add(qRot(pose.rot, l), pose.pos);
export const dirToLocal = (pose, d) => qRot(qConj(pose.rot), d);
export const dirToWorld = (pose, d) => qRot(pose.rot, d);
export const IDENTITY = Object.freeze({ pos: [0, 0, 0], rot: [0, 0, 0, 1] });

/** Angle of a normal from straight up, degrees. */
export const tiltOf = (n) => Math.acos(clamp(n[1] / (len(n) || 1), -1, 1)) / DEG;

/** A seeded random generator (mulberry32), so every run is the same. */
export function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
