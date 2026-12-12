export const DEG = Math.PI / 180;
export const STEP = 1 / 60;

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const addScaled = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const lengthH = (a) => Math.hypot(a[0], a[2]);
export const distance = (a, b) => length(sub(a, b));
export const distanceH = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerp3 = (a, b, t) => add(a, mul(sub(b, a), t));
export const unit = (a) => { const n = length(a); return n > 1e-12 ? mul(a, 1 / n) : [0, 0, 0]; };
export const unitH = (a) => { const n = lengthH(a); return n > 1e-12 ? [a[0] / n, 0, a[2] / n] : [0, 0, 0]; };
export const headingOf = (dx, dz) => Math.atan2(dx, dz) / DEG;
export const dirOf = (degrees) => [Math.sin(degrees * DEG), 0, Math.cos(degrees * DEG)];
export const wrapDeg = (a) => ((a + 180) % 360 + 360) % 360 - 180;
export const angleDelta = (from, to) => wrapDeg(to - from);
export const moveAngle = (from, to, amount) => from + clamp(angleDelta(from, to), -amount, amount);

export function spring(value, velocity, target, frequency, dt) {
    if (dt <= 0) return [value, velocity];
    const omega = 2 * Math.PI * frequency;
    const f = 1 + 2 * dt * omega;
    const oo = omega * omega;
    const dtOo = dt * oo;
    const det = 1 / (f + dt * dtOo);
    return [(f * value + dt * velocity + dt * dtOo * target) * det, (velocity + dtOo * (target - value)) * det];
}

export function filter(value, target, seconds, dt) {
    return value + (target - value) * (seconds > 0 ? 1 - Math.exp(-dt / seconds) : 1);
}

export function hash32(value) {
    const text = String(value);
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
}

export function seeded(value) {
    let a = hash32(value);
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const qIdent = () => [0, 0, 0, 1];
export const qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] - a[0] * b[1] + a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qConj = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qAxis = (axis, angle) => {
    const a = unit(axis), s = Math.sin(angle / 2);
    return [a[0] * s, a[1] * s, a[2] * s, Math.cos(angle / 2)];
};
export const qYaw = (degrees) => qAxis([0, 1, 0], degrees * DEG);
export function qRot(q, v) {
    const [x, y, z, w] = q;
    const tx = 2 * (y * v[2] - z * v[1]);
    const ty = 2 * (z * v[0] - x * v[2]);
    const tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
export function qYawPitchRoll(yaw, pitch, roll) {
    return qMul(qMul(qYaw(yaw), qAxis([1, 0, 0], pitch * DEG)), qAxis([0, 0, 1], roll * DEG));
}
export function headingOfQ(q) {
    const f = qRot(q, [0, 0, 1]);
    return headingOf(f[0], f[2]);
}

export const IDENTITY = Object.freeze({ pos: [0, 0, 0], rot: [0, 0, 0, 1] });
export const toLocal = (pose, point) => qRot(qConj(pose.rot), sub(point, pose.pos));
export const toWorld = (pose, point) => add(qRot(pose.rot, point), pose.pos);

export function matMul(a, b) {
    const out = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    }
    return out;
}

export function viewProjection({ pos, look, fov = 57, aspect = 16 / 9, near = 0.05, far = 250 }) {
    const f = unit(sub(look, pos));
    const s = unit(cross(f, [0, 1, 0]));
    const u = cross(s, f);
    const view = [
        s[0], u[0], -f[0], 0,
        s[1], u[1], -f[1], 0,
        s[2], u[2], -f[2], 0,
        -dot(s, pos), -dot(u, pos), dot(f, pos), 1,
    ];
    const y = 1 / Math.tan(fov * DEG / 2);
    const projection = [
        y / aspect, 0, 0, 0,
        0, y, 0, 0,
        0, 0, (far + near) / (near - far), -1,
        0, 0, (2 * far * near) / (near - far), 0,
    ];
    return matMul(projection, view);
}

export function assertV3(v, name = 'point') {
    if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) throw new Error(`${name} must be [x, y, z]`);
    return v;
}
