// Tassel's motion as one thing the game drives on its clock: where Tassel is (the stand-in mover, or wherever the
// game puts it), the body's float and the happy wiggle, the shared gaze with blinks and darts, and the tail. Each
// update(dt) returns the pose to write onto the file's nodes. No engine import: the PlayCanvas layer (tassel.ts)
// writes the pose, and Node tests run it as it is.
//
// World space here is the space of the node `tassel`'s parent (the scene's, when the game adds Tassel's entity at
// the origin). Directions inside Tassel are in body space (README "Axes and the root").
import { floatPose, wigglePose, FLOAT_FROM_KIT, WIGGLE_FROM_KIT, type BodyPose, type FloatParams, type WiggleParams } from './body.ts';
import { Envelope } from './envelope.ts';
import {
    aimOf, ballRotation, blinkAngle, blinkSeconds, EyeLife, limitAim, lidRotation, type Aim, type EyeLifeParams, type Limited
} from './eyes.ts';
import { Mover, type MoverParams } from './mover.ts';
import type { TasselRig } from './rules.ts';
import { chainFrames, TailMotion, type TailFrame } from './tail.ts';
import {
    add, addScaled, angleBetween, DEG, ease, length, lerp3, qconj, qmul, qrot, qrx, qry, qslerp, scale, sub, unit,
    type Q, type V3
} from './vec.ts';

/** A point, or a function that gives the point each frame (a moving thing to look at or follow). */
export type Target = V3 | (() => V3);

function resolve(t: Target): V3 {
    return typeof t === 'function' ? t() : t;
}

export interface TasselOptions {
    /** The seed of the eyes' blinks and darts: a name, never the time (the game-mechanics skill, step 4). */
    readonly seed: number | string;
    /** Blinks on their uneven schedule (default true). */
    readonly blinks?: boolean;
    /** Small eye darts while nothing is being looked at (default true). */
    readonly darts?: boolean;
    readonly life?: Partial<EyeLifeParams>;
    readonly float?: Partial<FloatParams>;
    readonly wiggle?: Partial<WiggleParams>;
    readonly mover?: Partial<MoverParams>;
    /**
     * When true the rig turns `tassel` by what the gaze leaves past the look limit (eyes.look.aim: "code turns
     * tassel by the remaining yaw and pitch"); when false (the default) the caller reads gaze().leftYaw and
     * leftPitch and turns it, with turnBy() or its own code.
     */
    readonly turnRoot?: boolean;
    /** With turnRoot, how long the root takes to close 95% of what is left (s): 1 - exp(-3 dt / this) a frame.
     *  Default 0.5: Claude's working default, the file's own follow time (pose_follow_s). 0 turns it at once. */
    readonly rootTurnS?: number;
    /** The flick's hold at the full swish between its way in and out (s). Default 0: Claude's working default,
     *  the shortest burst the swish's own way in and out allows. */
    readonly flickHoldS?: number;
    /** Where Tassel starts (world) and its heading (radians about +Y). */
    readonly position?: V3;
    readonly yaw?: number;
}

export interface TasselPose {
    /** The node `tassel`, in its parent's space. */
    readonly root: { readonly t: V3; readonly r: Q };
    readonly body: BodyPose;
    readonly ballL: Q;
    readonly ballR: Q;
    readonly lidL: Q;
    readonly lidR: Q;
    /** tail.01 .. tail.20's local rotations. */
    readonly tail: readonly Q[];
}

export interface TasselInfo {
    readonly now: number;
    /** Tassel's own velocity (world, m/s). */
    readonly velocity: V3;
    /** The air Tassel feels in body space (m/s): the world wind minus its own velocity. */
    readonly airBody: V3;
    /** The eyes' yaw and pitch from rest (radians) and what is left past the limit. */
    readonly gaze: Limited;
    /** The eyes' turn from rest, sqrt(yaw^2 + pitch^2), in degrees. */
    readonly eyeDeg: number;
    /** The lids' angle (deg). */
    readonly lidDeg: number;
    readonly tail: TailFrame;
    /** The tail's goal as a direction in body space, while pointing. */
    readonly goalBody: V3 | null;
    /** What the help is doing. */
    readonly wiggling: boolean;
    readonly swish: number;
}

export interface ShowTheWay {
    /** Where the player looks (world): the camera's forward. */
    readonly viewDir: V3;
    /**
     * A goal within this many degrees of viewDir counts as ahead: the eyes turn to it and Tassel darts toward it,
     * its tail streaming behind; any other goal (to the side or behind) gets the tail's point. The caller passes it:
     * the file's own held-point check (tail.point.held_views.goal_off_view_axis_min_deg) uses 30 as where a held
     * point can't read along the view's axis.
     */
    readonly aheadWithinDeg: number;
    /** How far the dart goes (m); the kit measured option (b) with 0.25 m (tail.point.held_views.options). */
    readonly dartMetres: number;
}

interface Look {
    target: Target | null;
    since: number;
    from: Aim;
}

interface Wiggle {
    readonly t0: number;
    readonly env: Envelope;
}

export class TasselMotion {
    readonly rig: TasselRig;
    readonly tail: TailMotion;
    readonly life: EyeLife;
    readonly floatParams: FloatParams;
    readonly wiggleParams: WiggleParams;
    private readonly options: TasselOptions;
    private now = 0;
    private started = false;
    private position: V3;
    private prevPosition: V3;
    private velocity: V3 = [0, 0, 0];
    private rootYaw: number;
    private rootPitch = 0;
    private wind: V3 = [0, 0, 0];
    private mover: Mover | null = null;
    private moveTarget: Target | null = null;
    private look: Look = { target: null, since: -1e9, from: { yaw: 0, pitch: 0 } };
    private shown: Limited = { yaw: 0, pitch: 0, leftYaw: 0, leftPitch: 0, over: false };
    private pointTarget: Target | null = null;
    private lastGoalBody: V3 | null = null;
    private wig: Wiggle | null = null;
    private lastInfo: TasselInfo | null = null;

    constructor(rig: TasselRig, options: TasselOptions) {
        this.rig = rig;
        this.options = options;
        this.tail = new TailMotion(rig);
        this.life = new EyeLife(options.seed, options.life ?? {});
        this.floatParams = { ...FLOAT_FROM_KIT, ...(options.float ?? {}) };
        this.wiggleParams = { ...WIGGLE_FROM_KIT, ...(options.wiggle ?? {}) };
        this.position = options.position ?? [0, 0, 0];
        this.prevPosition = this.position;
        this.rootYaw = options.yaw ?? 0;
    }

    // --- what the game calls -----------------------------------------------------------------------------------

    /** The world's wind (m/s). The tail streams in the wind minus Tassel's own velocity. */
    setWind(wind: V3): void {
        this.wind = wind;
    }

    /** Puts Tassel at a point at once (no velocity from the jump) and stops the mover. */
    place(position: V3): void {
        this.position = position;
        this.prevPosition = position;
        this.moveTarget = null;
        if (this.mover) {
            this.mover.position = position;
            this.mover.target = position;
            this.mover.velocity = [0, 0, 0];
        }
    }

    /** The stand-in mover: Tassel follows the target smoothly (a function is read every frame). */
    moveTo(target: Target): void {
        if (!this.mover) this.mover = new Mover(this.position, this.options.mover ?? {});
        this.moveTarget = target;
    }

    /** Turns Tassel's heading (radians about +Y) and pitch (radians, positive tips the face down) at once. */
    setTurn(yaw: number, pitch = 0): void {
        this.rootYaw = yaw;
        this.rootPitch = pitch;
    }

    /** Turns Tassel by yaw and pitch (radians), as a caller does with what the gaze hands back. */
    turnBy(yaw: number, pitch = 0): void {
        this.rootYaw += yaw;
        this.rootPitch += pitch;
    }

    /** Both eyes look at a point (or a moving thing); null goes back to the rest gaze with its small darts. */
    lookAt(target: Target | null): void {
        this.look = { target, since: this.now, from: { yaw: this.shown.yaw, pitch: this.shown.pitch } };
    }

    /** The tail points at a point (or a moving thing), swinging round Tassel's side. */
    pointTail(target: Target): void {
        this.pointTarget = target;
        this.tail.point();
    }

    /** The tail goes back to streaming. */
    releaseTail(): void {
        this.pointTarget = null;
        this.tail.release();
    }

    /** Tassel darts a little way toward a point (m), with the stand-in mover; its tail streams behind by its own velocity. */
    dartToward(point: V3, metres: number): void {
        const d = sub(point, this.position);
        const goal = length(d) > 1e-9 ? addScaled(this.position, unit(d), metres) : this.position;
        this.moveTo(goal);
    }

    /**
     * Shows the way to a goal, by the direction's rule (section 4): ahead (within aheadWithinDeg of the view) the
     * eyes turn to it and Tassel darts a little way toward it, tail streaming; to the side or behind, the tail
     * points. Returns which it did.
     */
    showTheWay(goal: V3, how: ShowTheWay): 'ahead' | 'tail' {
        if (!(how.aheadWithinDeg >= 0)) throw new Error('showTheWay needs the angle that counts as ahead (the caller\'s)');
        const d = sub(goal, this.position);
        if (angleBetween(d, how.viewDir) <= how.aheadWithinDeg * DEG) {
            if (this.tail.isPointing) this.releaseTail();
            this.lookAt(goal);
            this.dartToward(goal, how.dartMetres);
            return 'ahead';
        }
        this.pointTail(goal);
        return 'tail';
    }

    /**
     * The tail flick (the help offer's "a tail flick and a soft chime", the chime being the sound's): one short
     * burst of the happy wiggle's swish, in and out over swing_s the way tail.stream_wave.how says.
     */
    flick(): void {
        const s = this.rig.rules.point.swingS;
        this.tail.swish(s, this.options.flickHoldS ?? 0, s);
    }

    /**
     * The happy wiggle: the reference clip's two hops with the side-to-side wiggle, the swish on the tail and a blink
     * at the end, from whatever pose is on screen, blended in and out over blendS (default swing_s).
     */
    wiggle(blendS?: number): void {
        const b = blendS ?? this.rig.rules.point.swingS;
        const p = this.wiggleParams;
        const env = this.wig?.env ?? new Envelope();
        env.burst(this.now, b, Math.max(0, p.seconds - b), b);
        this.wig = { t0: this.now, env };
        this.tail.swish(b, Math.max(0, p.seconds - b), b);
    }

    // --- reading --------------------------------------------------------------------------------------------------

    get time(): number {
        return this.now;
    }

    get where(): V3 {
        return this.position;
    }

    get rootTurn(): { yaw: number; pitch: number } {
        return { yaw: this.rootYaw, pitch: this.rootPitch };
    }

    /** The last update's readings. */
    get info(): TasselInfo | null {
        return this.lastInfo;
    }

    // --- one frame ------------------------------------------------------------------------------------------------

    private rootQ(): Q {
        return qmul(qry(this.rootYaw), qrx(this.rootPitch));
    }

    private bodyPose(): BodyPose {
        const f = floatPose(this.now, this.floatParams);
        const w = this.wig;
        if (!w) return f;
        const share = w.env.at(this.now);
        if (this.now >= w.env.end()) {
            this.wig = null;
            return f;
        }
        const wp = wigglePose(this.now - w.t0, this.wiggleParams);
        return { t: lerp3(f.t, wp.t, share), r: qslerp(f.r, wp.r, share) };
    }

    private gazeNow(body: BodyPose): Limited {
        const rig = this.rig;
        const limit = rig.rules.eyes.lookLimitDeg * DEG;
        let desired: Aim;
        if (this.look.target !== null) {
            const rootQ = this.rootQ();
            const bodyW = qmul(rootQ, body.r);
            const eyeMidW = add(this.position, qrot(rootQ, add(body.t, qrot(body.r, rig.eyeMid))));
            const d = qrot(qconj(bodyW), sub(resolve(this.look.target), eyeMidW));
            desired = length(d) > 1e-9 ? aimOf(d) : { yaw: this.shown.yaw, pitch: this.shown.pitch };
        } else {
            desired = this.options.darts === false ? { yaw: 0, pitch: 0 } : this.life.dartAt(this.now);
        }
        const dS = this.life.params.dartS;
        const since = this.now - this.look.since;
        let aim = desired;
        if (dS > 0 && since < dS) {
            const u = ease(since / dS);
            aim = { yaw: this.look.from.yaw + (desired.yaw - this.look.from.yaw) * u, pitch: this.look.from.pitch + (desired.pitch - this.look.from.pitch) * u };
        }
        return limitAim(aim, limit);
    }

    /** One frame of dt seconds of game time (0 for the first frame). Returns the pose to write on the nodes. */
    update(dt: number): TasselPose {
        if (!(dt >= 0) || !Number.isFinite(dt)) throw new Error(`update(dt) needs game seconds, got ${String(dt)}`);
        const rig = this.rig;
        this.now = this.started ? this.now + dt : this.now;
        this.started = true;
        // where Tassel is, and its own velocity
        if (this.mover && this.moveTarget !== null) {
            this.mover.target = resolve(this.moveTarget);
            this.position = this.mover.step(dt);
        }
        if (dt > 0) this.velocity = scale(sub(this.position, this.prevPosition), 1 / dt);
        this.prevPosition = this.position;
        // the body, then the gaze (taken after any bob, sway or turn), and the root's turn for what is left
        const body = this.bodyPose();
        let gaze = this.gazeNow(body);
        if (this.options.turnRoot && gaze.over) {
            const s = this.options.rootTurnS ?? 0.5;
            const k = s > 0 ? 1 - Math.exp((-3 * dt) / s) : 1;
            this.rootYaw += gaze.leftYaw * k;
            this.rootPitch += gaze.leftPitch * k;
            gaze = this.gazeNow(body);
        }
        this.shown = gaze;
        // the air and the goal in body space
        const rootQ = this.rootQ();
        const bodyW = qmul(rootQ, body.r);
        const toBody = qconj(bodyW);
        const airBody = qrot(toBody, sub(this.wind, this.velocity));
        let goalBody: V3 | null = null;
        if (this.pointTarget !== null) {
            const centre = add(this.position, qrot(rootQ, body.t));
            const d = qrot(toBody, sub(resolve(this.pointTarget), centre));
            goalBody = length(d) > 1e-6 ? unit(d) : this.lastGoalBody;
            this.lastGoalBody = goalBody;
        }
        const tail = this.tail.step(dt, airBody, goalBody);
        // the lids: the uneven blinks, and the wiggle's blink at its end
        let lid = 0;
        if (this.options.blinks !== false) {
            const u = this.life.blinkInto(this.now, blinkSeconds(rig));
            if (u !== null) lid = Math.max(lid, blinkAngle(rig, u));
        }
        if (this.wig) lid = Math.max(lid, blinkAngle(rig, this.now - this.wig.t0 - this.wiggleParams.blinkAtS));
        const ballL = ballRotation(rig.rest.eyes.L.ballRest, gaze.yaw, gaze.pitch);
        const ballR = ballRotation(rig.rest.eyes.R.ballRest, gaze.yaw, gaze.pitch);
        const lidQ = lidRotation(lid);
        this.lastInfo = {
            now: this.now,
            velocity: this.velocity,
            airBody,
            gaze,
            eyeDeg: Math.hypot(gaze.yaw, gaze.pitch) / DEG,
            lidDeg: lid / DEG,
            tail,
            goalBody,
            wiggling: this.wig !== null,
            swish: tail.stream.swish
        };
        return { root: { t: this.position, r: rootQ }, body, ballL, ballR, lidL: lidQ, lidR: lidQ, tail: tail.rots };
    }

    /** The tail's joints' points (body space) for the last pose: tail.01's head to tail.20's tip. */
    tailPoints(): V3[] {
        return chainFrames(this.rig, this.tail.pose).points;
    }
}

