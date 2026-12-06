// Tassel's eyes: the shared gaze (the root extras eyes.look.aim, the lead's ruling 7), the blink (eyes.blink),
// and the small things that make eyes read as alive between asks: blinks on an uneven schedule and small eye darts,
// drawn from a seeded stream as pure functions of game time (so a rewind or a jump finds the eyes where they were).
// No engine import.
import { createRng, type Rng } from './rng.ts';
import type { TasselRig } from './rules.ts';
import { DEG, ease, qmul, qrx, qry, type Q, type V3 } from './vec.ts';

export interface Aim {
    /** Toward Tassel's left, from the rest gaze (radians). */
    readonly yaw: number;
    /** Down, from the rest gaze (radians). */
    readonly pitch: number;
}

/** The shared gaze toward a direction d in body space: yaw = atan2(d.x, d.z), pitch = atan2(-d.y, hypot(d.x, d.z)). */
export function aimOf(d: V3): Aim {
    return { yaw: Math.atan2(d[0], d[2]), pitch: Math.atan2(-d[1], Math.hypot(d[0], d[2])) };
}

export interface Limited extends Aim {
    /** What is left past the limit, for the caller (or the rig) to turn `tassel` by (radians). */
    readonly leftYaw: number;
    readonly leftPitch: number;
    /** True when the aim was past the limit. */
    readonly over: boolean;
}

/**
 * The eyes within the look limit (sqrt(yaw^2 + pitch^2) <= limit): past it they hold the limit in the aim's own
 * direction (yaw and pitch scaled down together) and the rest is handed back.
 */
export function limitAim(a: Aim, limitRad: number): Limited {
    const r = Math.hypot(a.yaw, a.pitch);
    if (r <= limitRad) return { yaw: a.yaw, pitch: a.pitch, leftYaw: 0, leftPitch: 0, over: false };
    const k = limitRad / r;
    const yaw = a.yaw * k, pitch = a.pitch * k;
    return { yaw, pitch, leftYaw: a.yaw - yaw, leftPitch: a.pitch - pitch, over: true };
}

/** An eyeball's local rotation: rest x yaw (about local +Y) x pitch (about local +X). */
export function ballRotation(rest: Q, yaw: number, pitch: number): Q {
    return qmul(qmul(rest, qry(yaw)), qrx(pitch));
}

/** A lid's local rotation for a blink angle (radians, about local +X; 0 open). */
export function lidRotation(angle: number): Q {
    return qrx(angle);
}

/** How long one blink takes (s): close, hold, open. */
export function blinkSeconds(rig: TasselRig): number {
    const e = rig.rules.eyes;
    return e.blinkCloseS + e.blinkHoldS + e.blinkOpenS;
}

/**
 * The lid's angle (radians) u seconds after a blink began: closing over close_s, held for hold_s, opening over
 * open_s, each move eased by smoothstep; open (open_deg) before and after.
 */
export function blinkAngle(rig: TasselRig, u: number): number {
    const e = rig.rules.eyes;
    const open = e.blinkOpenDeg * DEG, closed = e.blinkClosedDeg * DEG;
    const c = e.blinkCloseS, h = e.blinkHoldS, o = e.blinkOpenS;
    if (u < 0 || u > c + h + o) return open;
    if (u < c) return open + (closed - open) * ease(u / c);
    if (u < c + h) return closed;
    return closed - (closed - open) * ease((u - c - h) / o);
}

/**
 * The eyes' life between asks. None of these numbers is in the file: each is a parameter, with the source of its
 * default, for the lead or the user to settle by eye.
 */
export interface EyeLifeParams {
    /** Seconds from one blink's start to the next, drawn evenly between these. Default [2, 5]: Claude's working
     *  default, about a person's resting blink rate (15 to 20 a minute). */
    readonly blinkGapS: readonly [number, number];
    /** Seconds each look is held before the next small dart, drawn evenly between these. Default [2.8, 6.5]:
     *  Riverheart's glance hold (src/actors/glances.ts, ALIVE.held), the studio's proven numbers. */
    readonly dartHoldS: readonly [number, number];
    /** The share of darts that go back to the rest gaze. Default 0.3: Riverheart's glances (ALIVE.held.ahead). */
    readonly dartBackShare: number;
    /** How far a dart goes from the rest gaze (deg), drawn evenly between these. Default [2, 6]: Claude's working
     *  default, "small" taken as under half the 13 deg look limit. */
    readonly dartDeg: readonly [number, number];
    /** How long a dart takes (s). Default 1/24: the character-motion skill (faces-and-acting 4: eyes reach a new
     *  look in one frame at 24 a second; Tassel's moves are all under 20 deg). */
    readonly dartS: number;
}

export const EYE_LIFE_DEFAULTS: EyeLifeParams = {
    blinkGapS: [2, 5],
    dartHoldS: [2.8, 6.5],
    dartBackShare: 0.3,
    dartDeg: [2, 6],
    dartS: 1 / 24
};

interface Dart {
    readonly t: number;
    readonly yaw: number;
    readonly pitch: number;
}

/**
 * Blinks and darts from a seeded stream, each a pure function of game time: the same seed gives the same blinks
 * and darts at the same moments, whatever the frame rate, and a seek back finds them again. The schedule starts at
 * game time 0 and is drawn ahead as time goes on.
 */
export class EyeLife {
    readonly params: EyeLifeParams;
    private readonly blinkRng: Rng;
    private readonly dartRng: Rng;
    private readonly blinks: number[] = [];
    private readonly darts: Dart[] = [{ t: 0, yaw: 0, pitch: 0 }];

    constructor(seed: number | string, params: Partial<EyeLifeParams> = {}) {
        this.params = { ...EYE_LIFE_DEFAULTS, ...params };
        const p = this.params;
        if (!(p.blinkGapS[0] > 0 && p.blinkGapS[1] >= p.blinkGapS[0])) throw new Error('blinkGapS must be two rising seconds over 0');
        if (!(p.dartHoldS[0] > 0 && p.dartHoldS[1] >= p.dartHoldS[0])) throw new Error('dartHoldS must be two rising seconds over 0');
        const root = createRng(seed);
        this.blinkRng = root.fork('tassel/eyes/blinks');
        this.dartRng = root.fork('tassel/eyes/darts');
    }

    private drawBlinksTo(t: number): void {
        const [lo, hi] = this.params.blinkGapS;
        while (this.blinks.length === 0 || this.blinks[this.blinks.length - 1]! <= t) {
            const last = this.blinks.length === 0 ? 0 : this.blinks[this.blinks.length - 1]!;
            this.blinks.push(last + this.blinkRng.range(lo, hi));
        }
    }

    private drawDartsTo(t: number): void {
        const p = this.params;
        while (this.darts[this.darts.length - 1]!.t <= t) {
            const last = this.darts[this.darts.length - 1]!;
            const at = last.t + this.dartRng.range(p.dartHoldS[0], p.dartHoldS[1]);
            const back = this.dartRng.float() < p.dartBackShare;
            const ang = this.dartRng.range(0, 2 * Math.PI);
            const size = this.dartRng.range(p.dartDeg[0], p.dartDeg[1]) * DEG;
            this.darts.push(back ? { t: at, yaw: 0, pitch: 0 } : { t: at, yaw: size * Math.cos(ang), pitch: size * Math.sin(ang) });
        }
    }

    /** The start times of the blinks up to t (s). */
    blinkStartsUntil(t: number): number[] {
        this.drawBlinksTo(t);
        return this.blinks.filter((b) => b <= t);
    }

    /** The scheduled blink's time into it at t (s since the latest blink began), or null when none is under way. */
    blinkInto(t: number, blinkSecondsLong: number): number | null {
        this.drawBlinksTo(t);
        for (let i = this.blinks.length - 1; i >= 0; i--) {
            const b = this.blinks[i]!;
            if (b <= t) return t - b <= blinkSecondsLong ? t - b : null;
        }
        return null;
    }

    /** The dart's offset from the rest gaze at t (radians), moving to each new look over dartS by smoothstep. */
    dartAt(t: number): Aim {
        this.drawDartsTo(t);
        let i = this.darts.length - 1;
        while (i > 0 && this.darts[i]!.t > t) i--;
        const cur = this.darts[i]!;
        const prev = i > 0 ? this.darts[i - 1]! : cur;
        const u = this.params.dartS > 0 ? ease((t - cur.t) / this.params.dartS) : 1;
        return { yaw: prev.yaw + (cur.yaw - prev.yaw) * u, pitch: prev.pitch + (cur.pitch - prev.pitch) * u };
    }

    /** The darts' times up to t, for tests and films. */
    dartTimesUntil(t: number): number[] {
        this.drawDartsTo(t);
        return this.darts.filter((d) => d.t <= t && d.t > 0).map((d) => d.t);
    }
}
