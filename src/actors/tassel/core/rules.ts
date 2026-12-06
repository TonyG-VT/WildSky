// Tassel's rules, read from the file. The numbers come from the GLB's own root extras (the node `tassel`:
// tail.point, tail.stream_wave, eyes.look, eyes.blink and the node names in parts and tail), so a rebuilt Tassel
// brings its own; nothing here is retyped. The rest pose (where the tail's root joint sits and how it is turned,
// the eyeballs' centres and rest turns) comes from the file's nodes, which the PlayCanvas layer or a Node reader
// hands in. A missing key throws, naming it.
//
// Spaces (art/3d/tassel/README.md, "Axes and the root"): metres, glTF axes, +Y up, +Z forward (where the face
// looks), +X Tassel's own left. Body space is the node `body`'s; the tail's rules and the eyes' aim work in it.
import {
    angleBetween, cross, DEG, dot, length, qnorm, qrot, sub, unit, Y, type Q, type V3
} from './vec.ts';

export interface PointRules {
    /** Joints tail.01 .. tail.bend_joints share the turn evenly; the rest run straight at the goal. */
    readonly bendJoints: number;
    /** The side zone (deg): within it of the seam the side is kept from last frame. */
    readonly sideZoneDeg: number;
    /** Tassel's left: the side a turn goes round when none is kept yet. */
    readonly defaultSide: V3;
    readonly pitchYawOrderDeg: readonly [number, number];
    readonly pitchFirstShare: number;
    readonly poleDeg: readonly [number, number];
    /** Streaming to pointing, back, and every change of side, take this long (s). */
    readonly swingS: number;
    /** The arrival ease's end slope k = swing_s a c. */
    readonly arrivalK: number;
    /** The overshoot a e^(-b t) sin(c t). */
    readonly overshoot: readonly [number, number, number];
    /** The held point's reading limit for the end section's direction (deg), from tail.point.held_views. */
    readonly endDirErrMaxDeg: number;
    /** Where a held point can't read: a goal within this of the view's axis (deg), from tail.point.held_views. */
    readonly goalOffViewAxisMinDeg: number;
}

export interface StreamRules {
    readonly airFollowS: number;
    readonly poseFollowS: number;
    readonly airCalmShare: number;
    readonly airFullMps: number;
    readonly airTurnMps: number;
    /** The reference clips' fixed air, held in body space (a direction). */
    readonly airDirection: V3;
    readonly waveHz: number;
    readonly wavesAlongTail: number;
    readonly sideSwingAB: readonly [number, number];
    readonly upSwingAB: readonly [number, number];
    readonly upPhaseRad: number;
    readonly swingFadeDeg: readonly [number, number];
    readonly swishScale: number;
    readonly swishHz: number;
    readonly airSideZoneDeg: number;
    readonly airSideHoldS: number;
    readonly airSideHoldZoneDeg: number;
}

export interface EyeRules {
    readonly lookLimitDeg: number;
    readonly blinkClosedDeg: number;
    readonly blinkOpenDeg: number;
    readonly blinkCloseS: number;
    readonly blinkHoldS: number;
    readonly blinkOpenS: number;
}

export interface TasselNames {
    readonly root: string;
    readonly body: string;
    readonly tailMesh: string;
    readonly tailSkeleton: string;
    readonly tailRootJoint: string;
    /** tail.01 .. tail.20, from the tip's end of the root joint outward. */
    readonly tailJoints: readonly string[];
    readonly eyes: {
        readonly L: { readonly frame: string; readonly ball: string; readonly lid: string };
        readonly R: { readonly frame: string; readonly ball: string; readonly lid: string };
    };
}

export interface TasselRules {
    readonly point: PointRules;
    readonly stream: StreamRules;
    readonly eyes: EyeRules;
    readonly names: TasselNames;
    /** tail.rest_direction and tail.mouth_position as the extras write them (5 decimals): checks only. */
    readonly extrasRestDirection: V3;
    readonly extrasMouthPosition: V3;
    readonly segmentLengthM: number;
}

/** What the file's nodes say, in body space. */
export interface RestPose {
    /** tail.root's turn in body space (tail.rig's and tail.root's own, composed). */
    readonly tailRootR: Q;
    /** tail.root's position in body space. */
    readonly tailRootT: V3;
    /** tail.01's position under tail.root (its local translation). */
    readonly tail01T: V3;
    readonly eyes: {
        readonly L: { readonly centre: V3; readonly ballRest: Q };
        readonly R: { readonly centre: V3; readonly ballRest: Q };
    };
}

/** The rules and the rest pose together, with what follows from them. */
export interface TasselRig {
    readonly rules: TasselRules;
    readonly rest: RestPose;
    /** The rest direction (body space), the skeleton's own: tail.root's +Y. */
    readonly d0: V3;
    /** tail.01's rest turn in body space (every moving joint shares it at rest). */
    readonly R: Q;
    /** tail.01's head, the stem's mouth (body space). */
    readonly mouth: V3;
    readonly seg: number;
    readonly joints: number;
    /** B: the rest direction made level; L = B x up, Tassel's left of it. */
    readonly B: V3;
    readonly L: V3;
    /** +1 when the default side is Tassel's left (along L), -1 for its right. */
    readonly defaultSideSign: 1 | -1;
    /** The midpoint of the two eyeballs' centres (body space): where the shared gaze is taken from. */
    readonly eyeMid: V3;
}

type Json = unknown;

function at(obj: Json, path: string): Json {
    let cur: Json = obj;
    for (const key of path.split('/')) {
        if (cur === null || typeof cur !== 'object' || !(key in (cur as Record<string, Json>))) {
            throw new Error(`Tassel's file has no extras ${path.replaceAll('/', '.')} (missing at "${key}")`);
        }
        cur = (cur as Record<string, Json>)[key];
    }
    return cur;
}

function num(obj: Json, path: string): number {
    const v = at(obj, path);
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`Tassel's extras ${path.replaceAll('/', '.')} is not a number`);
    return v;
}

function pair(obj: Json, path: string): readonly [number, number] {
    const v = at(obj, path);
    if (!Array.isArray(v) || v.length !== 2 || !v.every((x) => typeof x === 'number' && Number.isFinite(x))) {
        throw new Error(`Tassel's extras ${path.replaceAll('/', '.')} is not two numbers`);
    }
    return [v[0] as number, v[1] as number];
}

function vec(obj: Json, path: string): V3 {
    const v = at(obj, path);
    if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => typeof x === 'number' && Number.isFinite(x))) {
        throw new Error(`Tassel's extras ${path.replaceAll('/', '.')} is not three numbers`);
    }
    return [v[0] as number, v[1] as number, v[2] as number];
}

function str(obj: Json, path: string): string {
    const v = at(obj, path);
    if (typeof v !== 'string' || v.length === 0) throw new Error(`Tassel's extras ${path.replaceAll('/', '.')} is not a name`);
    return v;
}

/** Reads every number and name the runtime uses from the root node's extras. Throws on anything missing. */
export function readRules(extras: Json): TasselRules {
    const overshoot = at(extras, 'tail/point/overshoot_abc');
    if (!Array.isArray(overshoot) || overshoot.length !== 3 || !overshoot.every((x) => typeof x === 'number')) {
        throw new Error("Tassel's extras tail.point.overshoot_abc is not three numbers");
    }
    const joints = at(extras, 'tail/moving_joints');
    if (!Array.isArray(joints) || joints.length < 2 || !joints.every((x) => typeof x === 'string')) {
        throw new Error("Tassel's extras tail.moving_joints is not a list of names");
    }
    const point: PointRules = {
        bendJoints: num(extras, 'tail/point/bend_joints'),
        sideZoneDeg: num(extras, 'tail/point/side_zone_deg'),
        defaultSide: vec(extras, 'tail/point/default_side'),
        pitchYawOrderDeg: pair(extras, 'tail/point/pitch_yaw_order_deg'),
        pitchFirstShare: num(extras, 'tail/point/pitch_first_share'),
        poleDeg: pair(extras, 'tail/point/pole_deg'),
        swingS: num(extras, 'tail/point/swing_s'),
        arrivalK: num(extras, 'tail/point/arrival_k'),
        overshoot: [overshoot[0] as number, overshoot[1] as number, overshoot[2] as number],
        endDirErrMaxDeg: num(extras, 'tail/point/held_views/end_dir_err_max_deg'),
        goalOffViewAxisMinDeg: num(extras, 'tail/point/held_views/goal_off_view_axis_min_deg')
    };
    const sw = 'tail/stream_wave/';
    const stream: StreamRules = {
        airFollowS: num(extras, sw + 'air_follow_s'),
        poseFollowS: num(extras, sw + 'pose_follow_s'),
        airCalmShare: num(extras, sw + 'air_calm_share'),
        airFullMps: num(extras, sw + 'air_full_mps'),
        airTurnMps: num(extras, sw + 'air_turn_mps'),
        airDirection: vec(extras, sw + 'air_direction'),
        waveHz: num(extras, sw + 'wave_hz'),
        wavesAlongTail: num(extras, sw + 'waves_along_tail'),
        sideSwingAB: pair(extras, sw + 'side_swing_ab'),
        upSwingAB: pair(extras, sw + 'up_swing_ab'),
        upPhaseRad: num(extras, sw + 'up_phase_rad'),
        swingFadeDeg: pair(extras, sw + 'swing_fade_deg'),
        swishScale: num(extras, sw + 'swish_scale'),
        swishHz: num(extras, sw + 'swish_hz'),
        airSideZoneDeg: num(extras, sw + 'air_side_zone_deg'),
        airSideHoldS: num(extras, sw + 'air_side_hold_s'),
        airSideHoldZoneDeg: num(extras, sw + 'air_side_hold_zone_deg')
    };
    const eyes: EyeRules = {
        lookLimitDeg: num(extras, 'eyes/look/look_limit_deg'),
        blinkClosedDeg: num(extras, 'eyes/blink/closed_deg'),
        blinkOpenDeg: num(extras, 'eyes/blink/open_deg'),
        blinkCloseS: num(extras, 'eyes/blink/close_s'),
        blinkHoldS: num(extras, 'eyes/blink/hold_s'),
        blinkOpenS: num(extras, 'eyes/blink/open_s')
    };
    const names: TasselNames = {
        root: str(extras, 'id'),
        body: str(extras, 'parts/body'),
        tailMesh: str(extras, 'parts/tail_mesh'),
        tailSkeleton: str(extras, 'parts/tail_skeleton'),
        tailRootJoint: str(extras, 'tail/root_joint'),
        tailJoints: joints as string[],
        eyes: {
            L: { frame: str(extras, 'parts/eyes/L/frame'), ball: str(extras, 'parts/eyes/L/ball'), lid: str(extras, 'parts/eyes/L/lid') },
            R: { frame: str(extras, 'parts/eyes/R/frame'), ball: str(extras, 'parts/eyes/R/ball'), lid: str(extras, 'parts/eyes/R/lid') }
        }
    };
    return {
        point,
        stream,
        eyes,
        names,
        extrasRestDirection: vec(extras, 'tail/rest_direction'),
        extrasMouthPosition: vec(extras, 'tail/mouth_position'),
        segmentLengthM: num(extras, 'tail/segment_length_m')
    };
}

/**
 * The rules with the rest pose, and what follows from them. Throws when the file's nodes and its extras disagree
 * (the rest direction by more than 0.1 deg, the stem's mouth by more than 0.5 mm), since then one of them is from
 * another build.
 */
export function makeRig(rules: TasselRules, rest: RestPose): TasselRig {
    const R = qnorm(rest.tailRootR);
    const d0 = unit(qrot(R, Y));
    const mouth: V3 = (() => {
        const off = qrot(R, rest.tail01T);
        return [rest.tailRootT[0] + off[0], rest.tailRootT[1] + off[1], rest.tailRootT[2] + off[2]];
    })();
    const dirErr = angleBetween(d0, rules.extrasRestDirection) / DEG;
    if (dirErr > 0.1) throw new Error(`Tassel's tail.root points ${dirErr.toFixed(3)} deg off the extras' rest_direction`);
    const mouthErr = length(sub(mouth, rules.extrasMouthPosition));
    if (mouthErr > 0.0005) throw new Error(`Tassel's tail.01 sits ${(mouthErr * 1000).toFixed(2)} mm off the extras' mouth_position`);
    const up = Y;
    const B = unit(sub(d0, [up[0] * dot(d0, up), up[1] * dot(d0, up), up[2] * dot(d0, up)]));
    const L = cross(B, up);
    const s = dot(rules.point.defaultSide, L);
    const eL = rest.eyes.L.centre, eR = rest.eyes.R.centre;
    return {
        rules,
        rest,
        d0,
        R,
        mouth,
        seg: rules.segmentLengthM,
        joints: rules.names.tailJoints.length,
        B,
        L,
        defaultSideSign: s >= 0 ? 1 : -1,
        eyeMid: [(eL[0] + eR[0]) / 2, (eL[1] + eR[1]) / 2, (eL[2] + eR[2]) / 2]
    };
}
