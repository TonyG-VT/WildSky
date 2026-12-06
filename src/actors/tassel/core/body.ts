// Tassel's body: the idle clip's float (bob and sway of the node `body`), by code, so Tassel is never frozen; and
// the happy wiggle's two hops with the side-to-side wiggle. The root extras say these in words (clips.idle.what:
// "body bobs 6 mm each way every 2 s, sways 2.5 deg each way about +Z every 4 s and 1.5 deg about +X every 2 s";
// clips.happy_wiggle.what: "two quick hops with a side-to-side wiggle, the tail swishing, a blink at the end");
// the exact numbers are those of tools/art/tassel_kit.py's keyframe_clips, which keyed the file's own clips, and the
// clip comparison (engine-tests/standins/tassel/node/compare-clips.ts) proves them against the clips' keys.
// The kit keyed in Blender's axes; in glTF axes its body turn is yaw about +Y, roll about -Z, then pitch about +X.
// No engine import.
import { DEG, ease, qmul, qrx, qry, qrz, type Q, type V3 } from './vec.ts';

export interface BodyPose {
    /** body's local translation (under `tassel`). */
    readonly t: V3;
    /** body's local rotation. */
    readonly r: Q;
}

export const BODY_REST: BodyPose = { t: [0, 0, 0], r: [0, 0, 0, 1] };

/** The idle's float, as the kit keyed `idle`. */
export interface FloatParams {
    readonly bobM: number;
    readonly bobS: number;
    readonly rollDeg: number;
    readonly rollS: number;
    readonly pitchDeg: number;
    readonly pitchS: number;
    readonly pitchPhaseRad: number;
}

export const FLOAT_FROM_KIT: FloatParams = {
    bobM: 0.006, bobS: 2.0, rollDeg: 2.5, rollS: 4.0, pitchDeg: 1.5, pitchS: 2.0, pitchPhaseRad: 0.8
};

function bodyTurn(yaw: number, roll: number, pitch: number): Q {
    return qmul(qmul(qry(yaw), qrz(-roll)), qrx(pitch));
}

/** The float at game time t (s): it loops every 4 s with no seam. */
export function floatPose(t: number, p: FloatParams = FLOAT_FROM_KIT): BodyPose {
    const z = p.bobM * Math.sin((2 * Math.PI * t) / p.bobS);
    const roll = p.rollDeg * DEG * Math.sin((2 * Math.PI * t) / p.rollS);
    const pitch = p.pitchDeg * DEG * Math.sin((2 * Math.PI * t) / p.pitchS + p.pitchPhaseRad);
    return { t: [0, z, 0], r: bodyTurn(0, roll, pitch) };
}

/** The happy wiggle's body, as the kit keyed `happy_wiggle`. */
export interface WiggleParams {
    /** The clip's length (s). */
    readonly seconds: number;
    readonly hopM: number;
    /** One hop's length (s); hops until hopsUntilS. */
    readonly hopS: number;
    readonly hopsUntilS: number;
    readonly rollDeg: number;
    readonly yawDeg: number;
    /** One wiggle side to side and back (s). */
    readonly wiggleS: number;
    /** The wiggle settles from this moment over settleS (s). */
    readonly settleFromS: number;
    readonly settleS: number;
    /** The blink at the end starts here (s into the wiggle). */
    readonly blinkAtS: number;
}

export const WIGGLE_FROM_KIT: WiggleParams = {
    seconds: 1.6, hopM: 0.012, hopS: 0.5, hopsUntilS: 1.0, rollDeg: 11, yawDeg: 6, wiggleS: 0.4,
    settleFromS: 1.0, settleS: 0.6, blinkAtS: 1.18
};

/** The wiggle's body t seconds in (held at its last pose after it ends). */
export function wigglePose(t: number, p: WiggleParams = WIGGLE_FROM_KIT): BodyPose {
    const u = Math.min(Math.max(t, 0), p.seconds);
    const hop = u < p.hopsUntilS ? Math.abs(Math.sin((Math.PI * u) / p.hopS)) : 0;
    const settle = u > p.settleFromS ? 1 - ease((u - p.settleFromS) / p.settleS) : 1;
    const wig = Math.sin((2 * Math.PI * u) / p.wiggleS) * settle;
    return { t: [0, p.hopM * hop, 0], r: bodyTurn(p.yawDeg * DEG * wig, p.rollDeg * DEG * wig, 0) };
}
