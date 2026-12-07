// Small vector sums for the sky's rules, engine-free. Every vector is a plain [x, y, z] in metres and glTF axes
// (+Y up, right-handed), the same frame as the island's files.

export type V3 = readonly [number, number, number];
export type Rgb = readonly [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerp3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number): number => clamp(v, 0, 1);

/** The unit vector along `a`, or `fallback` when `a` has no length. */
export function normalize(a: V3, fallback: V3 = [0, 1, 0]): V3 {
    const l = length(a);
    return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : fallback;
}

/** Smooth 0 to 1 with no speed at either end (Hermite), for glides that never jolt. */
export function smooth(t: number): number {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
}

/** Smoother still: no speed and no change of speed at either end. */
export function smoother(t: number): number {
    const x = clamp01(t);
    return x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * Turns unit vector `a` toward unit vector `b` by the fraction `t`, the short way round (spherical), so a sun
 * gliding between two places in the sky swings through the smaller angle and keeps its distance.
 */
export function slerp(a: V3, b: V3, t: number): V3 {
    const c = clamp(dot(a, b), -1, 1);
    const angle = Math.acos(c);
    if (angle < 1e-6) return normalize(lerp3(a, b, t));
    const s = Math.sin(angle);
    if (s < 1e-6) {
        // opposite points: turn through any axis at right angles to a (none is shorter)
        const axis = normalize(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
        const th = Math.PI * t;
        return normalize(add(scale(a, Math.cos(th)), scale(cross(axis, a), Math.sin(th))));
    }
    const wa = Math.sin((1 - t) * angle) / s;
    const wb = Math.sin(t * angle) / s;
    return normalize(add(scale(a, wa), scale(b, wb)));
}

/** The angle between two unit vectors, in degrees. */
export function angleDeg(a: V3, b: V3): number {
    return (Math.acos(clamp(dot(normalize(a), normalize(b)), -1, 1)) * 180) / Math.PI;
}

/**
 * The direction toward something seen at an elevation above the horizon and an azimuth measured from +Z toward -X
 * (the way the studio's day sky names its sun: aw-env-sky's day-sky.json, "45 degrees from +Z toward -X").
 */
export function directionFrom(elevationDeg: number, azimuthDeg: number): V3 {
    const el = (elevationDeg * Math.PI) / 180;
    const az = (azimuthDeg * Math.PI) / 180;
    return [-Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
}

/** The elevation (degrees above the horizon) of a direction. */
export function elevationOf(dir: V3): number {
    const d = normalize(dir);
    return (Math.asin(clamp(d[1], -1, 1)) * 180) / Math.PI;
}

/** Lerps two colours channel by channel (both linear light). */
export const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Rec. 709 luminance of a linear colour. */
export const luminance = (c: Rgb): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
