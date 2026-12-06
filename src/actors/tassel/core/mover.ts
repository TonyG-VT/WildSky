// A STAND-IN the Copy A job may replace: a small mover that takes Tassel smoothly to a target point (beside a
// shoulder, at a perch, at the board) with a top speed and no overshoot, on the game clock. The tail needs some
// mover anyway: its air is the world wind minus Tassel's own velocity. A critically damped follow (the "smooth
// damp" of Game Programming Gems 4, chapter 1.10) with the speed held under a top speed and a guard that never
// carries it past the target, so it settles with no jitter. No engine import.
import { add, dot, length, scale, sub, type V3 } from './vec.ts';

export interface MoverParams {
    /** About how long it takes to close on the target (s). Default 0.5: Claude's working default, the file's own
     *  follow time (tail.stream_wave.air_follow_s and pose_follow_s are 0.5 s). */
    readonly followS: number;
    /** The top speed (m/s). Default 2: Claude's working default, the speed the kit flew its sudden changes and
     *  weaves at (the tail's step limit holds for changes of air up to 3 m/s). */
    readonly maxSpeedMps: number;
}

export const MOVER_DEFAULTS: MoverParams = { followS: 0.5, maxSpeedMps: 2 };

export class Mover {
    position: V3;
    velocity: V3 = [0, 0, 0];
    target: V3;
    params: MoverParams;

    constructor(start: V3, params: Partial<MoverParams> = {}) {
        this.position = start;
        this.target = start;
        this.params = { ...MOVER_DEFAULTS, ...params };
        if (!(this.params.followS > 0) || !(this.params.maxSpeedMps > 0)) throw new Error('the mover needs followS and maxSpeedMps over 0');
    }

    /** One frame of dt seconds: returns the new position. */
    step(dt: number): V3 {
        if (dt <= 0) return this.position;
        const { followS, maxSpeedMps } = this.params;
        const omega = 2 / followS;
        const x = omega * dt;
        const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
        let change = sub(this.position, this.target);
        const maxChange = maxSpeedMps * followS;
        const len = length(change);
        if (len > maxChange) change = scale(change, maxChange / len);
        const target = sub(this.position, change);
        const temp = scale(add(this.velocity, scale(change, omega)), dt);
        let vel = scale(sub(this.velocity, scale(temp, omega)), e);
        let out = add(target, scale(add(change, temp), e));
        // never past the target
        if (dot(sub(this.target, this.position), sub(out, this.target)) > 0) {
            out = this.target;
            vel = [0, 0, 0];
        }
        // never faster than the top speed
        const sp = length(vel);
        if (sp > maxSpeedMps) vel = scale(vel, maxSpeedMps / sp);
        this.velocity = vel;
        this.position = out;
        return out;
    }
}
