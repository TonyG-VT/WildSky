// camera-curve.mjs: a camera move through keyed poses on game time, with no engine and no packages.
//
// What it does: each number runs on its own monotone cubic Hermite curve (Fritsch and Carlson, with
// Fritsch and Butland's weighted harmonic mean for the slopes). So the move passes through every key,
// never overshoots between keys (it can't swing through a wall the keys keep clear of), has no
// corners, and starts and ends at rest. The camera's place is curved as x, y, z; which way it looks is
// curved as a turn (unwrapped yaw, the short way between keys), a tilt (kept within 85 degrees of
// level), the log of the distance to the target (a steady zoom of interest), and the field of view.
// It is a pure function of time, so pause, speed, skip and rewind all reach it.
//
// How to run it:
//   import { CameraCurve, MonotoneCurve, softMax } from './camera-curve.mjs';
//   const move = new CameraCurve([{ at: 0, pose }, { at: 4000, pose }, ...]);   // at: game ms
//   const pose = move.at(nowMs);   // { position: {x,y,z}, target: {x,y,z}, fov }
//   new MonotoneCurve([t0, t1, ...], [y0, y1, ...]).at(t);   // one number
//   softMax(a, b, soft);   // the larger of a and b with no corner where they cross (for "stay above" limits)
// Keys closer than 1 ms are merged (the later one wins). Times must rise.
//
// Where it came from: Riverheart's src/cinema/curve.ts (TonyG-VT/riverheart, main 87bc55b,
// 2026-11-26), ported to plain JavaScript unchanged in behaviour. Riverheart's seven cutscenes flew
// on it; its film measured a worst look turn of 1.566 degrees a frame and a worst turn change of
// 0.055 degrees (checks/cinema/cinema.json, 2026-11-25). Proven here by selftest.mjs (Riverheart's
// curve tests, ported).

const v = (x, y, z) => ({ x, y, z });

/** One number through keyed times: passes each key, never overshoots, at rest at both ends. */
export class MonotoneCurve {
    constructor(times, values) {
        if (times.length !== values.length || times.length === 0) throw new RangeError('a curve needs as many times as values, at least one');
        for (let i = 1; i < times.length; i++) {
            if (!(times[i] > times[i - 1])) throw new RangeError(`curve times must rise: ${times[i - 1]} then ${times[i]}`);
        }
        this.t = times;
        this.y = values;
        this.m = slopes(times, values);
    }

    at(time) {
        const t = this.t, y = this.y, m = this.m;
        const n = t.length;
        if (n === 1 || time <= t[0]) return y[0];
        if (time >= t[n - 1]) return y[n - 1];
        let i = 0;
        while (i < n - 2 && time > t[i + 1]) i++;
        const h = t[i + 1] - t[i];
        const s = (time - t[i]) / h;
        const s2 = s * s, s3 = s2 * s;
        return (2 * s3 - 3 * s2 + 1) * y[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * y[i + 1] + (s3 - s2) * h * m[i + 1];
    }
}

function slopes(t, y) {
    const n = t.length;
    const m = new Array(n).fill(0);
    if (n < 3) return m;
    const d = [];
    for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (t[i + 1] - t[i]));
    for (let i = 1; i < n - 1; i++) {
        const a = d[i - 1], b = d[i];
        // flat on either side, or a turning point: the curve stops at this key
        if (a === 0 || b === 0 || Math.sign(a) !== Math.sign(b)) { m[i] = 0; continue; }
        const h0 = t[i] - t[i - 1], h1 = t[i + 1] - t[i];
        const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
        m[i] = (w1 + w2) / (w1 / a + w2 / b);
    }
    // at rest at both ends: an ease in and an ease out
    m[0] = 0;
    m[n - 1] = 0;
    return m;
}

class PointCurve {
    constructor(times, points) {
        this.x = new MonotoneCurve(times, points.map((p) => p.x));
        this.y = new MonotoneCurve(times, points.map((p) => p.y));
        this.z = new MonotoneCurve(times, points.map((p) => p.z));
    }
    at(time) {
        return v(this.x.at(time), this.y.at(time), this.z.at(time));
    }
}

/** Never look closer to straight up or down than this (radians), so the turn is always defined. */
const MAX_PITCH = (85 * Math.PI) / 180;

/** Which way a pose looks: a turn round the up axis (radians, 0 along +z), a tilt, and how far its target is. */
export function lookAngles(pose) {
    const dx = pose.target.x - pose.position.x, dy = pose.target.y - pose.position.y, dz = pose.target.z - pose.position.z;
    const reach = Math.max(1e-3, Math.hypot(dx, dy, dz));
    return { yaw: Math.atan2(dx, dz), pitch: Math.max(-MAX_PITCH, Math.min(MAX_PITCH, Math.asin(Math.max(-1, Math.min(1, dy / reach))))), reach };
}

/** The unit direction for a turn and a tilt (radians). */
export function lookDirection(yaw, pitch) {
    const c = Math.cos(pitch);
    return v(Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c);
}

/** A camera move through its keys ({ at: ms, pose: { position, target, fov } }). */
export class CameraCurve {
    constructor(keys) {
        if (keys.length === 0) throw new RangeError('a camera move needs at least one key');
        const sorted = [...keys].sort((a, b) => a.at - b.at);
        const merged = [];
        for (const k of sorted) {
            const last = merged[merged.length - 1];
            if (last && k.at - last.at < 1) merged[merged.length - 1] = k;
            else merged.push(k);
        }
        const times = merged.map((k) => k.at);
        this.start = times[0];
        this.end = times[times.length - 1];
        this.position = new PointCurve(times, merged.map((k) => k.pose.position));
        const looks = merged.map((k) => lookAngles(k.pose));
        const yaws = [];
        for (const [i, l] of looks.entries()) {
            if (i === 0) { yaws.push(l.yaw); continue; }
            const prev = yaws[i - 1];
            let d = l.yaw - prev;
            d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
            yaws.push(prev + d);
        }
        this.yaw = new MonotoneCurve(times, yaws);
        this.pitch = new MonotoneCurve(times, looks.map((l) => l.pitch));
        this.reach = new MonotoneCurve(times, looks.map((l) => Math.log(l.reach)));
        this.fov = new MonotoneCurve(times, merged.map((k) => k.pose.fov));
    }

    at(time) {
        const position = this.position.at(time);
        const dir = lookDirection(this.yaw.at(time), this.pitch.at(time));
        const reach = Math.exp(this.reach.at(time));
        return {
            position,
            target: v(position.x + dir.x * reach, position.y + dir.y * reach, position.z + dir.z * reach),
            fov: this.fov.at(time)
        };
    }
}

/** The smooth larger of a and b: the larger one when more than `soft` apart, a quadratic blend near the crossing, never below either. */
export function softMax(a, b, soft) {
    if (!(soft > 0)) return Math.max(a, b);
    const h = Math.max(soft - Math.abs(a - b), 0) / soft;
    return Math.max(a, b) + (h * h * soft) / 4;
}
