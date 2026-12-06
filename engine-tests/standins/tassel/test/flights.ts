// The kit's flights (tools/art/tassel_kit.py, air_flights: AIR_FLIGHT, AIR_SUDDEN, AIR_SEAM_DRIFT, AIR_WEAVE,
// AIR_GUST_RECORD), in body space with glTF axes, flown at 30 frames a second through the runtime's air rule
// (TailStream), with the body unturned as the kit flew them. The README records what the kit measured on each
// ("Checked by the kit", Flying and Weaving backward), so a faithful port reproduces those numbers.
import { TailStream, chainFrames, type Side } from '../../../../src/actors/tassel/core/tail.ts';
import type { TasselRig } from '../../../../src/actors/tassel/core/rules.ts';
import { DEG, distance, qrot, qry, scale, sub, unit, type V3 } from '../../../../src/actors/tassel/core/vec.ts';
import { heading } from '../../../../src/actors/tassel/core/tail.ts';

export interface Flight {
    readonly name: string;
    /** Tassel's own velocity and the wind (body space, m/s) at t. */
    readonly vel: (t: number) => V3;
    readonly wind: (t: number) => V3;
    readonly seconds: number;
    /** The kit's recorded worst step (cm a frame), where the README gives it. */
    readonly kitCm?: number;
    readonly record?: boolean;
    readonly weave?: boolean;
}

export function kitFlights(rig: TasselRig): Flight[] {
    const d0 = rig.d0;
    const fwd = unit(scale(sub(d0, [0, d0[1], 0]), -1));
    const left: V3 = [1, 0, 0];
    const zero: V3 = [0, 0, 0];
    const still = () => zero;
    const out: Flight[] = [];
    for (const [nm, off] of [['flying backward, 0 to 1 m/s over 3 s', 0], ['the same, 3 deg toward the left', 3], ['the same, 3 deg toward the right', -3]] as const) {
        const hv = qrot(qry(off * DEG), d0);
        out.push({ name: nm, vel: (t) => scale(hv, 1 * Math.min(t / 3, 1)), wind: still, seconds: 4, kitCm: 1.0 });
    }
    out.push({ name: 'still, then backward at 2 m/s at once', vel: (t) => scale(d0, t >= 0.2 ? 2 : 0), wind: still, seconds: 2, kitCm: 8.5 });
    out.push({ name: 'forward at 2 m/s, then backward at 2 m/s at once', vel: (t) => scale(d0, t >= 0.2 ? 2 : -2), wind: still, seconds: 2, kitCm: 8.4 });
    out.push({ name: 'hovering, a 3 m/s gust from behind at once', vel: still, wind: (t) => scale(fwd, t >= 0.2 ? 3 : 0), seconds: 2, kitCm: 9.6 });
    out.push({ name: 'forward at 1 m/s in a 1.2 m/s tailwind, stopping at once', vel: (t) => scale(fwd, t >= 0.3 ? 0 : 1), wind: () => scale(fwd, 1.2), seconds: 2, kitCm: 5.7 });
    out.push({ name: 'toward the left at 1.5 m/s, then the right at once', vel: (t) => scale(left, t >= 0.2 ? -1.5 : 1.5), wind: still, seconds: 2, kitCm: 4.3 });
    out.push({ name: 'backward at 2 m/s drifting 0.2 m/s left, then right (across the seam)', vel: (t) => [d0[0] * 2 + (t < 0.2 ? 0.2 : -0.2), d0[1] * 2, d0[2] * 2], wind: still, seconds: 2, kitCm: 0.2 });
    out.push({ name: 'the same, drifting right, then left', vel: (t) => [d0[0] * 2 + (t < 0.2 ? -0.2 : 0.2), d0[1] * 2, d0[2] * 2], wind: still, seconds: 2, kitCm: 0.2 });
    out.push({ name: 'hovering, a 6 m/s gust from behind (for the record)', vel: still, wind: (t) => scale(fwd, t >= 0.2 ? 6 : 0), seconds: 2, kitCm: 10.7, record: true });
    for (const [amp, per] of [[6, 2], [8, 1], [12, 1], [12, 4]] as const) {
        out.push({ name: `weaving backward at 2 m/s, ${amp} deg either side every ${per} s`, vel: (t) => scale(qrot(qry(amp * DEG * Math.sin((2 * Math.PI * t) / per)), d0), 2), wind: still, seconds: 8, weave: true });
    }
    out.push({ name: 'weaving backward at 2 m/s, drifting 0.4 m/s either side every 0.8 s', vel: (t) => { const s = 0.4 * Math.sin((2 * Math.PI * t) / 0.8); return [d0[0] * 2 + s, d0[1] * 2, d0[2] * 2]; }, wind: still, seconds: 8, weave: true });
    return out;
}

export interface FlightResult {
    readonly name: string;
    /** The largest move of any joint's point in one frame (m), as the kit measured it. */
    readonly stepMaxM: number;
    readonly atS: number;
    readonly flips: number;
    /** Crossings of the air rule's zone, from beyond it on one side to beyond it on the other. */
    readonly crossings: number;
}

/**
 * Flies one flight frame by frame (30 a second), optionally with the swish on top from the start, its wave
 * starting swishFrom seconds into its whole period (the kit flew 0, 0.1, ... 0.7 s).
 */
export function fly(rig: TasselRig, f: Flight, swish = false, swishFrom = 0): FlightResult {
    const dt = 1 / 30;
    const st = new TailStream(rig);
    if (swish) {
        st.swish(0, 0, 1e9, 0);
        st.setPhase(2 * Math.PI * rig.rules.stream.swishHz * swishFrom);
    }
    let prev: V3[] | null = null, worst = 0, at = 0, zLast = 0, crossings = 0;
    const zone = rig.rules.stream.airSideZoneDeg * DEG;
    const n = Math.round(f.seconds * 30);
    for (let i = 0; i <= n; i++) {
        const t = i * dt;
        const fr = st.step(sub(f.wind(t), f.vel(t)), i === 0 ? 0 : dt, t);
        const lenA = Math.hypot(fr.air[0], fr.air[1], fr.air[2]);
        if (lenA > 1e-9) {
            const psi = heading(rig, fr.air)[0];
            const z = Math.PI - Math.abs(psi) > zone ? (psi > 0 ? 1 : -1) : 0;
            if (z && zLast && z !== zLast) crossings++;
            zLast = z || zLast;
        }
        const pts = chainFrames(rig, fr.rots).points;
        if (prev) {
            for (let k = 0; k < pts.length; k++) {
                const d = distance(pts[k]!, prev[k]!);
                if (d > worst) { worst = d; at = t; }
            }
        }
        prev = pts;
    }
    return { name: f.name, stepMaxM: worst, atS: at, flips: st.flips, crossings };
}

export type { Side };
