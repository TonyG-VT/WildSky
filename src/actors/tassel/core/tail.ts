// Tassel's tail: the wind vane and the pointer, as the file's own rules say (the root extras tail.point and
// tail.stream_wave; art/3d/tassel/README.md, "How the tail streams and points"). A port of the functions in
// tools/art/tassel_kit.py that made the reference clips and checked the sweeps (path_turn, path_frame, path_dir,
// chain_rotations, carried_axes, swing_fade, stream_wave_on, air_stream_dir, air_follow_pose, arrive,
// slerp_rots), in body space with glTF axes. No engine import.
//
// Every pose is the 20 moving joints' local rotations (tail.01 .. tail.20), which a game writes straight onto the
// joints' nodes: rotation = rest x motion, and the moving joints' rest turns are the identity.
import {
    addScaled, angleBetween, clamp, cross, DEG, dot, length, qfromto, qinv, qmul, qrot, qslerp, scale, slerpDir,
    smoothstep, sub, unit, Y, type Q, type V3
} from './vec.ts';
import { Envelope } from './envelope.ts';
import type { TasselRig } from './rules.ts';

/** +1: round Tassel's left (along L); -1: round its right. */
export type Side = 1 | -1;
export type TailPose = readonly Q[];

const TWO_PI = 2 * Math.PI;

/** A direction's heading in the rest frame: [yaw from B toward L, pitch up from level] (radians). */
export function heading(rig: TasselRig, v: V3): [number, number] {
    const u = unit(v);
    return [Math.atan2(dot(u, rig.L), dot(u, rig.B)), Math.asin(clamp(u[1], -1, 1))];
}

export function sideSign(rig: TasselRig, side: Side | null): Side {
    return side ?? rig.defaultSideSign;
}

export interface PathFrame {
    readonly yaw: number;
    readonly phi0: number;
    readonly phig: number;
    readonly f1: number;
    readonly f2: number;
    readonly w: number;
    readonly ax: V3;
    readonly theta: number;
    /** The side to keep for the next frame. */
    readonly side: Side;
}

/**
 * The path rule's turn from the rest direction onto the unit goal g (path_turn and path_frame): the goal's own
 * heading the shorter way round, except within zoneDeg of the seam (straight against the rest heading), where it
 * goes round the side kept (side; the default side when none), the long way if it must.
 */
export function pathFrame(rig: TasselRig, g: V3, side: Side | null, zoneDeg: number): PathFrame {
    const p = rig.rules.point;
    const [psi, phig] = heading(rig, g);
    const [, phi0] = heading(rig, rig.d0);
    let yaw: number, keep: Side;
    if (Math.abs(psi) <= Math.PI - zoneDeg * DEG) {
        keep = Math.abs(psi) > 1e-12 ? (psi > 0 ? 1 : -1) : sideSign(rig, side);
        yaw = psi;
    } else {
        keep = sideSign(rig, side);
        yaw = psi * keep > 0 ? psi : psi + TWO_PI * keep;
    }
    // bend_order: the pitch over shares 0 .. f1 of the bend, the yaw over f2 .. 1
    const wo = smoothstep(p.pitchYawOrderDeg[0] * DEG, p.pitchYawOrderDeg[1] * DEG, Math.abs(phig));
    const f1 = 1 - wo * (1 - p.pitchFirstShare);
    const f2 = wo * p.pitchFirstShare;
    // pole_weight: 1 goes round the side, 0 lifts straight from the rest direction
    const w = 1 - smoothstep(p.poleDeg[0], p.poleDeg[1], Math.abs(phig) / DEG);
    let ax = rig.L, theta = 0;
    if (w < 1) {
        const c = cross(rig.d0, g);
        ax = length(c) > 1e-9 ? unit(c) : rig.L;
        theta = Math.acos(clamp(dot(rig.d0, g), -1, 1));
    }
    return { yaw, phi0, phig, f1, f2, w, ax, theta, side: keep };
}

/** Where a joint that has made share f of the turn points (path_dir): f = 0 the rest direction, 1 the goal. */
export function pathDir(rig: TasselRig, fr: PathFrame, f: number): V3 {
    const ph = fr.phi0 + (fr.phig - fr.phi0) * Math.min(f / fr.f1, 1);
    const ps = fr.yaw * clamp((f - fr.f2) / (1 - fr.f2), 0, 1);
    const cp = Math.cos(ph);
    let a: V3 = addScaled(addScaled(scale(rig.B, cp * Math.cos(ps)), rig.L, cp * Math.sin(ps)), Y, Math.sin(ph));
    if (fr.w < 1) {
        const lift = qrot(axisAngle(fr.ax, f * fr.theta), rig.d0);
        a = slerpDir(lift, a, fr.w);
    }
    return a;
}

function axisAngle(axis: V3, angle: number): Q {
    const s = Math.sin(angle / 2);
    return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

/** The share of the turn joint i (0 = tail.01) has made: min((i + 1) / bend_joints, 1). */
export function bendShare(rig: TasselRig, i: number): number {
    return Math.min((i + 1) / rig.rules.point.bendJoints, 1);
}

/** The path rule's joint directions toward goal (tail_dirs_path), and the side to keep. */
export function pathDirs(rig: TasselRig, goal: V3, side: Side | null, zoneDeg: number): { dirs: V3[]; side: Side } {
    const fr = pathFrame(rig, unit(goal), side, zoneDeg);
    const dirs: V3[] = [];
    for (let i = 0; i < rig.joints; i++) dirs.push(pathDir(rig, fr, bendShare(rig, i)));
    return { dirs, side: fr.side };
}

/**
 * The joints' local rotations that point joint i along dirs[i] with least twist (chain_rotations): walking from
 * tail.01 to the tip, each joint takes the shortest turn from where its parent carried it to its own direction.
 */
export function chainRotations(rig: TasselRig, dirs: readonly V3[]): Q[] {
    const R = rig.R, Rinv = qinv(R);
    let Wprev: Q = [0, 0, 0, 1];
    const out: Q[] = [];
    for (let i = 0; i < rig.joints; i++) {
        const cur = qrot(Wprev, rig.d0);
        const W = qmul(qfromto(cur, dirs[i] ?? cur), Wprev);
        out.push(qmul(qmul(qmul(Rinv, qinv(Wprev)), W), R));
        Wprev = W;
    }
    return out;
}

export interface ChainFrames {
    /** Each moving joint's turn in body space. */
    readonly orient: Q[];
    /** Each moving joint's direction (its +Y) in body space. */
    readonly dirs: V3[];
    /** tail.01's head (the stem's mouth), each next joint's head, and tail.20's tip: joints + 1 points. */
    readonly points: V3[];
}

/** Where the chain lies for a pose (body space): the joints' turns, directions and points. */
export function chainFrames(rig: TasselRig, rots: TailPose): ChainFrames {
    const orient: Q[] = [], dirs: V3[] = [], points: V3[] = [rig.mouth];
    let O = rig.R;
    let p = rig.mouth;
    for (let i = 0; i < rig.joints; i++) {
        O = qmul(O, rots[i] ?? [0, 0, 0, 1]);
        const d = qrot(O, Y);
        orient.push(O);
        dirs.push(d);
        p = addScaled(p, d, rig.seg);
        points.push(p);
    }
    return { orient, dirs, points };
}

function turnShortest(a: V3, b: V3, x: V3): V3 {
    const c = dot(a, b);
    const ax = cross(a, b);
    if (c < -1 + 1e-9) return x;
    return addScaled(addScaled(scale(x, c), cross(ax, x), 1), ax, dot(ax, x) / (1 + c));
}

/** The wave's side and up axes at each joint of a base pose (carried_axes). */
export function carriedAxes(rig: TasselRig, base: readonly V3[]): Array<readonly [V3, V3]> {
    let s = unit(cross(rig.d0, Y));
    let prev = rig.d0;
    const out: Array<readonly [V3, V3]> = [];
    for (const b of base) {
        const v = unit(b);
        s = turnShortest(prev, v, s);
        s = unit(addScaled(s, v, -dot(v, s)));
        out.push([s, cross(s, v)]);
        prev = v;
    }
    return out;
}

/** A pose's whole bend (deg): the rest direction to tail.01, plus each joint to the next (base_bend_deg). */
export function bendDeg(rig: TasselRig, dirs: readonly V3[]): number {
    let prev = rig.d0, tot = 0;
    for (const d of dirs) {
        const v = unit(d);
        tot += Math.acos(clamp(dot(prev, v), -1, 1)) / DEG;
        prev = v;
    }
    return tot;
}

/** The swings' share on a base pose, the larger of its whole bend and the rule's (swing_fade). */
export function swingFade(rig: TasselRig, base: readonly V3[], ruleBase?: readonly V3[]): number {
    let bend = bendDeg(rig, base);
    if (ruleBase) bend = Math.max(bend, bendDeg(rig, ruleBase));
    const [a, b] = rig.rules.stream.swingFadeDeg;
    return 1 - smoothstep(a, b, bend);
}

/**
 * The travelling wave on a base pose (stream_wave_on), from the wave's phase (radians: 2 pi wave_hz t in the
 * clips; it accumulates its rate in the game): joint k along normalise(base_k + side_k A (a + b k) sin(ph_k)
 * + up_k A (a' + b' k) sin(ph_k / 2 + up_phase)), ph_k = phase - 2 pi waves_along_tail k, A = amp x fade.
 */
export function streamWaveOn(rig: TasselRig, base: readonly V3[], phase: number, amp: number, ruleBase?: readonly V3[]): V3[] {
    const s = rig.rules.stream;
    const axes = carriedAxes(rig, base);
    const a0 = amp * swingFade(rig, base, ruleBase);
    const out: V3[] = [];
    const n = rig.joints;
    for (let i = 0; i < n; i++) {
        const k = i / (n - 1);
        const ph = phase - TWO_PI * s.wavesAlongTail * k;
        const aSide = a0 * (s.sideSwingAB[0] + s.sideSwingAB[1] * k) * Math.sin(ph);
        const aUp = a0 * (s.upSwingAB[0] + s.upSwingAB[1] * k) * Math.sin(ph * 0.5 + s.upPhaseRad);
        const [sv, uv] = axes[i] ?? [[1, 0, 0] as V3, [0, 1, 0] as V3];
        const b = base[i] ?? rig.d0;
        out.push(unit(addScaled(addScaled(b, sv, aSide), uv, aUp)));
    }
    return out;
}

/** The stream's swings' scale for an air speed (m/s): the calm share in still air, all of them by air_full_mps. */
export function airScale(rig: TasselRig, speed: number): number {
    const s = rig.rules.stream;
    return s.airCalmShare + (1 - s.airCalmShare) * smoothstep(0, s.airFullMps, speed);
}

/** The stream's direction w for the smoothed air (air_stream_dir), and the side to keep. */
export function airStreamDir(rig: TasselRig, a: V3, side: Side | null, zoneDeg: number): { w: V3; side: Side | null } {
    const sp = length(a);
    if (sp < 1e-9) return { w: rig.d0, side };
    const fr = pathFrame(rig, scale(a, 1 / sp), side, zoneDeg);
    return { w: unit(pathDir(rig, fr, smoothstep(0, rig.rules.stream.airTurnMps, sp))), side: fr.side };
}

/** The swing's ease (arrive): 3u^2 - 2u^3 + k (u^3 - u^2), k = arrival_k; f'(1) = k, the overshoot's start speed. */
export function arrive(rig: TasselRig, u: number): number {
    const k = rig.rules.point.arrivalK;
    const v = clamp(u, 0, 1);
    return 3 * v * v - 2 * v * v * v + k * (v * v * v - v * v);
}

/** The overshoot's slerp amount t seconds after the arrival: 1 + a e^(-b t) sin(c t). */
export function overshootAt(rig: TasselRig, t: number): number {
    const [a, b, c] = rig.rules.point.overshoot;
    return 1 + a * Math.exp(-b * t) * Math.sin(c * t);
}

/** Joint by joint, a (a^-1 b)^t the shorter way (slerp_rots); past 1 it carries on beyond b. */
export function slerpPose(a: TailPose, b: TailPose, t: number): Q[] {
    const out: Q[] = [];
    for (let i = 0; i < b.length; i++) out.push(qslerp(a[i] ?? [0, 0, 0, 1], b[i] ?? [0, 0, 0, 1], t));
    return out;
}

/** The pose at rest: every moving joint unturned. */
export function restPose(rig: TasselRig): Q[] {
    return Array.from({ length: rig.joints }, () => [0, 0, 0, 1] as Q);
}

// --- the stream: the air rule as code runs it ----------------------------------------------------------------

export interface StreamFrame {
    /** The pose with the wave (or the swish) on top. */
    readonly rots: Q[];
    /** The rule's base for the stream's direction (joint directions). */
    readonly rule: V3[];
    /** The base on screen, following the rule's (joint directions). */
    readonly base: V3[];
    /** The smoothed air (body space, m/s). */
    readonly air: V3;
    /** The stream's direction w. */
    readonly w: V3;
    /** The swish's share now (0 to 1). */
    readonly swish: number;
}

/**
 * The air rule (tail.stream_wave.air) frame by frame, as the kit's air_follow_pose runs it: the smoothed air, the
 * side it keeps (its own zone, widened for a while after each change of side), the base on screen following the
 * rule's base, a change of side blended from the pose on screen, and the wave on top, faded by the larger of the
 * two whole bends. The wave's phase accumulates its rate, so the swish (the happy wiggle's, and the flick) eases in
 * and out without a jump: the rate from wave_hz to swish_hz and the size from the stream's scale to swish_scale,
 * both by smoothstep (tail.stream_wave.how's second way in and out).
 */
export class TailStream {
    private a: V3 | null = null;
    private side: Side | null = null;
    private clock = 0;
    private started = false;
    private flipAt: number | null = null;
    private q: Q[] | null = null;
    private blendFrom: Q[] | null = null;
    private blendT: number | null = null;
    private phase = 0;
    private readonly env = new Envelope();
    /** How many times the kept side changed. */
    flips = 0;
    private last: StreamFrame | null = null;
    private readonly rig: TasselRig;

    constructor(rig: TasselRig) {
        this.rig = rig;
    }

    /** The swish: in over inS, held holdS, out over outS (seconds), starting now. */
    swish(now: number, inS: number, holdS: number, outS: number): void {
        this.env.burst(now, inS, holdS, outS);
    }

    swishShare(now: number): number {
        return this.env.at(now);
    }

    /** Sets the wave's phase (radians), as if it had run that far: for checks that start the swish mid-period. */
    setPhase(phase: number): void {
        this.phase = ((phase % (4 * Math.PI)) + 4 * Math.PI) % (4 * Math.PI);
    }

    swishEnd(): number {
        return this.env.end();
    }

    get lastFrame(): StreamFrame | null {
        return this.last;
    }

    /** The kept side (null before any air). */
    get keptSide(): Side | null {
        return this.side;
    }

    /**
     * One frame: airBody is the air Tassel feels (the world wind minus its own velocity, m/s) in body space; now is
     * the game time after this frame's dt. follow false puts the base straight on the rule's (no pose follow).
     */
    step(airBody: V3, dt: number, now: number, follow = true): StreamFrame {
        const rig = this.rig, s = rig.rules.stream;
        // the wave's phase accumulates its rate (the stream's, easing to the swish's)
        const e0 = this.env.at(now - dt), e1 = this.env.at(now);
        const hz = s.waveHz + (s.swishHz - s.waveHz) * (e0 + e1) / 2;
        this.phase = (this.phase + TWO_PI * hz * dt) % (2 * TWO_PI);
        // the smoothed air moves 1 - exp(-3 dt / air_follow_s) of the way to the air (starting on it)
        const a: V3 = this.a === null ? airBody : addScaled(this.a, sub(airBody, this.a), 1 - Math.exp((-3 * dt) / s.airFollowS));
        const oldSide = this.side;
        this.clock = this.started ? this.clock + dt : 0;
        this.started = true;
        let zone = s.airSideZoneDeg;
        if (this.flipAt !== null && this.clock - this.flipAt < s.airSideHoldS) zone = s.airSideHoldZoneDeg;
        const st = airStreamDir(rig, a, oldSide, zone);
        this.side = st.side;
        const w = unit(st.w);
        const rule = pathDirs(rig, w, this.side, zone).dirs;
        const flipped = oldSide !== null && sideSign(rig, oldSide) !== sideSign(rig, this.side);
        if (flipped) {
            this.flipAt = this.clock;
            this.flips++;
        }
        let target = chainRotations(rig, rule);
        if (flipped && this.q !== null && follow) {
            this.blendFrom = this.q.slice();
            this.blendT = 0;
        }
        if (this.blendT !== null && this.blendFrom !== null) {
            this.blendT += dt;
            const u = smoothstep(0, 1, this.blendT / rig.rules.point.swingS);
            if (u < 1) target = slerpPose(this.blendFrom, target, u);
            if (this.blendT >= rig.rules.point.swingS) {
                this.blendT = null;
                this.blendFrom = null;
            }
        }
        const q = this.q === null || !follow ? target : slerpPose(this.q, target, 1 - Math.exp((-3 * dt) / s.poseFollowS));
        const base = chainFrames(rig, q).dirs;
        const sw = e1;
        const amp = airScale(rig, length(a)) + (s.swishScale - airScale(rig, length(a))) * sw;
        const dirs = streamWaveOn(rig, base, this.phase, amp, rule);
        this.a = a;
        this.q = q;
        const frame: StreamFrame = { rots: chainRotations(rig, dirs), rule, base, air: a, w, swish: sw };
        this.last = frame;
        return frame;
    }
}

// --- streaming and pointing together -------------------------------------------------------------------------

type Blend =
    /** To the point: eased by arrive, then the overshoot along the swing. live: from the stream as it runs. */
    | { kind: 'swing'; live: boolean; from: Q[] | null; t0: number; arrived: Q[] | null }
    /** A change of the point's side, from the pose on screen, by smoothstep. */
    | { kind: 'side'; from: Q[]; t0: number }
    /** Back to streaming, from the pose on screen to the stream as it runs, by smoothstep. */
    | { kind: 'release'; from: Q[]; t0: number };

export interface TailFrame {
    readonly rots: Q[];
    readonly stream: StreamFrame;
    /** The point's pose this frame, when pointing. */
    readonly point: Q[] | null;
    readonly mode: 'stream' | 'swing' | 'overshoot' | 'held' | 'side-change' | 'release';
}

/**
 * The tail as a whole: streaming, and pointing by tail.point's rules. The swing from streaming to pointing blends
 * each joint's local rotation from the stream's pose (still running under the blend) to the point's, eased by
 * arrive over swing_s; then the overshoot carries the same slerp on past the point's pose from the pose it swung
 * from, held from the arrival; a new goal while pointing swings from the pose on screen, held still; a change of
 * side and the release back to streaming blend from the pose on screen by smoothstep over swing_s. Any new blend
 * starts from the pose on screen at that moment.
 */
export class TailMotion {
    readonly stream: TailStream;
    private pointing = false;
    private pointSide: Side | null = null;
    private blend: Blend | null = null;
    private onScreen: Q[];
    private now = 0;
    private started = false;
    /** Set by point(): the next step takes the new goal's side without a side-change blend (the swing does it). */
    private newGoal = false;
    private readonly rig: TasselRig;

    constructor(rig: TasselRig) {
        this.rig = rig;
        this.stream = new TailStream(rig);
        this.onScreen = restPose(rig);
    }

    get isPointing(): boolean {
        return this.pointing;
    }

    /** The pose last shown. */
    get pose(): readonly Q[] {
        return this.onScreen;
    }

    /**
     * A new goal (its direction comes with each step): swing to it from what is on screen. Starting from
     * streaming, the side kept is the stream's (the side the tail was round last frame; Tassel's left when none).
     */
    point(): void {
        const fromStream = !this.pointing && this.blend === null;
        this.blend = fromStream
            ? { kind: 'swing', live: true, from: null, t0: this.now, arrived: null }
            : { kind: 'swing', live: false, from: this.onScreen.slice(), t0: this.now, arrived: null };
        if (!this.pointing) this.pointSide = this.stream.keptSide;
        this.pointing = true;
        this.newGoal = true;
    }

    /** Back to streaming, from the pose on screen. */
    release(): void {
        if (!this.pointing) return;
        this.pointing = false;
        this.pointSide = null;
        this.blend = { kind: 'release', from: this.onScreen.slice(), t0: this.now };
    }

    /** The swish on the stream (in, held, out; seconds), from now. */
    swish(inS: number, holdS: number, outS: number): void {
        this.stream.swish(this.now, inS, holdS, outS);
    }

    /**
     * One frame. airBody: the air in body space (m/s); goalBody: where the goal lies, a direction in body space
     * (ignored unless pointing). follow false puts the stream's base straight on its rule's (the clips' way).
     */
    step(dt: number, airBody: V3, goalBody: V3 | null, follow = true): TailFrame {
        const rig = this.rig, p = rig.rules.point;
        this.now = this.started ? this.now + dt : this.now;
        this.started = true;
        const stream = this.stream.step(airBody, dt, this.now, follow);
        const S = stream.rots;
        let P: Q[] | null = null;
        if (this.pointing && goalBody !== null && length(goalBody) > 1e-9) {
            const pd = pathDirs(rig, goalBody, this.pointSide, p.sideZoneDeg);
            if (this.pointSide !== null && pd.side !== this.pointSide && !this.newGoal) {
                // the goal left the side zone on the far side: blend round, from the pose on screen
                this.blend = { kind: 'side', from: this.onScreen.slice(), t0: this.now - dt };
            }
            this.pointSide = pd.side;
            this.newGoal = false;
            P = chainRotations(rig, pd.dirs);
        } else if (this.pointing) {
            P = this.onScreen.slice();
        }
        let out: Q[];
        let mode: TailFrame['mode'];
        const b = this.blend;
        if (b === null) {
            out = this.pointing && P !== null ? P : S;
            mode = this.pointing ? 'held' : 'stream';
        } else if (b.kind === 'swing') {
            const u = (this.now - b.t0) / p.swingS;
            const target = P ?? S;
            if (u < 1 - 1e-9) {
                out = slerpPose(b.live ? S : (b.from as Q[]), target, arrive(rig, u));
                mode = 'swing';
            } else {
                if (b.arrived === null) b.arrived = (b.live ? S : (b.from as Q[])).slice();
                const tt = Math.max(0, this.now - (b.t0 + p.swingS));
                out = slerpPose(b.arrived, target, overshootAt(rig, tt));
                mode = 'overshoot';
            }
        } else if (b.kind === 'side') {
            const u = (this.now - b.t0) / p.swingS;
            out = slerpPose(b.from, P ?? S, smoothstep(0, 1, u));
            mode = 'side-change';
            if (u >= 1) this.blend = null;
        } else {
            const u = (this.now - b.t0) / p.swingS;
            out = slerpPose(b.from, S, smoothstep(0, 1, u));
            mode = 'release';
            if (u >= 1) this.blend = null;
        }
        this.onScreen = out;
        return { rots: out, stream, point: P, mode };
    }
}

/** The tail's end as a child reads it (tail.reads_as): from tail.15's end to tail.20's tip, in the pose's space. */
export function readsAs(rig: TasselRig, frames: ChainFrames): V3 {
    const n = rig.rules.point.bendJoints;
    const a = frames.points[n] ?? rig.mouth;
    const b = frames.points[frames.points.length - 1] ?? rig.mouth;
    return unit(sub(b, a));
}

/** The angle (deg) between where the tail's end reads and a goal direction. */
export function endDirErrDeg(rig: TasselRig, frames: ChainFrames, goal: V3): number {
    return angleBetween(readsAs(rig, frames), goal) / DEG;
}

/** The most any joint turns from its parent (deg), the file's per-joint limit's measure. */
export function maxJointTurnDeg(rig: TasselRig, rots: TailPose): number {
    const f = chainFrames(rig, rots);
    let prev = rig.d0, worst = 0;
    for (const d of f.dirs) {
        worst = Math.max(worst, angleBetween(prev, d) / DEG);
        prev = d;
    }
    return worst;
}

