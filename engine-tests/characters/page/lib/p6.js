// P6: clips shared by both rigs. One retarget step in the engine: a source clip is played on a hidden copy of
// its own rig by the engine's evaluator, and at each of its keys every joint's turn from the source's rest pose is
// carried onto the target's rest pose, each bone's rest direction first matched to the source's, and the hips'
// travel scaled by the ratio of the two hip heights. The result is an ordinary track the target's evaluator plays.
import * as pc from 'playcanvas';
import { AnimCurve, AnimData, AnimTrack, INTERPOLATION_LINEAR } from 'playcanvas';
import * as M from './m.js';
import { R, P } from './ik.js';
import { FINGERS, filterTrack, fingerJoints } from './rig.js';

/** Each joint's main child: the bone's direction is from the joint to it. */
const MAIN = {
    Waist: 'Spine01', Spine01: 'Spine02', Spine02: 'NeckTwist01', NeckTwist01: 'NeckTwist02', NeckTwist02: 'Head', Head: 'FacialBone'
};
for (const s of ['L', 'R']) {
    Object.assign(MAIN, {
        [`${s}_Thigh`]: `${s}_Calf`, [`${s}_Calf`]: `${s}_Foot`, [`${s}_Foot`]: `${s}_ToeBase`,
        [`${s}_Clavicle`]: `${s}_Upperarm`, [`${s}_Upperarm`]: `${s}_Forearm`, [`${s}_Forearm`]: `${s}_Hand`, [`${s}_Hand`]: `${s}_Mid1`
    });
    for (const f of FINGERS) { MAIN[`${s}_${f}1`] = `${s}_${f}2`; MAIN[`${s}_${f}2`] = `${s}_${f}3`; }
}
export const LIMB_BONES = Object.keys(MAIN);

/** The rest (bind) pose in the model's own space, from the inverse bind matrices: rotation and place of each joint. */
function bindPose(ch) {
    const out = new Map();
    ch.sd.jointNames.forEach((n, j) => {
        const w = M.mat4Invert(Float64Array.from(ch.sd.ibm.subarray(j * 16, j * 16 + 16)));
        out.set(n, { q: M.mat4Quat(w), p: [w[12], w[13], w[14]] });
    });
    return out;
}

/** The names from the model's root down to a node, which is how the evaluator's binder finds it. */
function pathOf(ch, node) {
    const out = [];
    let n = node;
    while (n && n !== ch.model) { out.unshift(n.name); n = n.parent; }
    return out;
}

/** The turn that lays the target's rest bone directions onto the source's, per joint (inherited by joints with no bone). */
function restFix(src, tgt) {
    const bs = bindPose(src), bt = bindPose(tgt);
    const fix = new Map();
    const order = tgt.sd.jointNames.slice().sort((a, b) => pathOf(tgt, tgt.need(a)).length - pathOf(tgt, tgt.need(b)).length);
    for (const n of order) {
        const child = MAIN[n];
        if (child && bs.has(child) && bt.has(child)) {
            const ds = M.sub(bs.get(child).p, bs.get(n).p), dt = M.sub(bt.get(child).p, bt.get(n).p);
            fix.set(n, M.len(ds) > 1e-5 && M.len(dt) > 1e-5 ? M.qFromTo(dt, ds) : [0, 0, 0, 1]);
        } else {
            const parent = tgt.need(n).parent;
            fix.set(n, parent && fix.has(parent.name) ? fix.get(parent.name) : [0, 0, 0, 1]);
        }
    }
    return { fix, bs, bt, order };
}

/** The ratio of the two hip heights at rest (target over source). */
export function hipRatio(src, tgt) {
    return bindPose(tgt).get('Hip').p[1] / bindPose(src).get('Hip').p[1];
}

/**
 * Bakes `clip` of `src` (a character instance of the source rig) onto `tgt`. Returns an AnimTrack named
 * `${clip}~${srcLabel}` holding every joint's local turn and the hips' local place, keyed at the source's own key rate.
 */
export function bake(src, tgt, clip, { fps = 30, name = null } = {}) {
    const track = src.tracks.get(clip);
    const n = Math.max(1, Math.round(track.duration * fps));
    const times = [];
    for (let i = 0; i <= n; i++) times.push(Math.min(i / fps, track.duration));
    const { fix, bs, bt, order } = restFix(src, tgt);
    const ratio = hipRatio(src, tgt);
    // both at the origin, turned the same way: the target's world here is its model space
    const keepS = { p: src.root.getPosition().clone(), r: src.root.getRotation().clone() };
    const keepT = { p: tgt.root.getPosition().clone(), r: tgt.root.getRotation().clone() };
    src.root.setPosition(0, 0, 0); src.root.setRotation(pc.Quat.IDENTITY);
    tgt.root.setPosition(0, 0, 0); tgt.root.setRotation(pc.Quat.IDENTITY);
    tgt.resetPose();
    const joints = order.filter((j) => bs.has(j));
    const rot = new Map(joints.map((j) => [j, new Float32Array(times.length * 4)]));
    const hipPos = new Float32Array(times.length * 3);
    // the target's own nodes above its first joint (the Armature and the model root) stay as they are
    const tgtTop = tgt.need('BoneRoot').parent;
    const topRot = R(tgtTop);
    const boneRootLocalPos = tgt.need('BoneRoot').getLocalPosition().clone();
    const topWorld = Float64Array.from(tgtTop.getWorldTransform().data);
    times.forEach((t, i) => {
        src.pose([{ clip, time: t }]);
        const world = new Map();
        for (const j of joints) {
            const Ws = R(src.need(j));
            const D = M.qMul(Ws, M.qConj(bs.get(j).q));
            world.set(j, M.qMul(D, M.qMul(fix.get(j), bt.get(j).q)));
        }
        for (const j of joints) {
            const parent = tgt.need(j).parent;
            const pw = world.get(parent.name) || topRot;
            let q = M.qNorm(M.qMul(M.qConj(pw), world.get(j)));
            const arr = rot.get(j);
            if (i > 0) { const o = (i - 1) * 4; if (arr[o] * q[0] + arr[o + 1] * q[1] + arr[o + 2] * q[2] + arr[o + 3] * q[3] < 0) q = q.map((x) => -x); }
            arr.set(q, i * 4);
        }
        // the hips: the source's place scaled by the hip ratio, as a place under the target's BoneRoot
        const hipW = M.scale(P(src.need('Hip')), ratio);
        const brWorldPos = M.mat4Point(topWorld, [boneRootLocalPos.x, boneRootLocalPos.y, boneRootLocalPos.z]);
        const brRot = world.get('BoneRoot');
        const k = Math.hypot(topWorld[0], topWorld[1], topWorld[2]);
        const local = M.scale(M.qRotate(M.qConj(brRot), M.sub(hipW, brWorldPos)), 1 / k);
        hipPos.set(local, i * 3);
    });
    src.root.setPosition(keepS.p); src.root.setRotation(keepS.r);
    tgt.root.setPosition(keepT.p); tgt.root.setRotation(keepT.r);
    const inputs = [new AnimData(1, Float32Array.from(times))];
    const outputs = [];
    const curves = [];
    for (const j of joints) {
        outputs.push(new AnimData(4, rot.get(j)));
        curves.push(new AnimCurve([{ entityPath: pathOf(tgt, tgt.need(j)), component: 'graph', propertyPath: ['localRotation'] }], 0, outputs.length - 1, INTERPOLATION_LINEAR));
    }
    outputs.push(new AnimData(3, hipPos));
    curves.push(new AnimCurve([{ entityPath: pathOf(tgt, tgt.need('Hip')), component: 'graph', propertyPath: ['localPosition'] }], 0, outputs.length - 1, INTERPOLATION_LINEAR));
    return new AnimTrack(name || `${clip}~shared`, track.duration, inputs, outputs, curves);
}

/** Puts `clip` of the source rig `fromId` onto the character `tgt` as a playable track; returns its name. */
export async function shareClip(ctx, fromId, tgt, clip) {
    const key = `${clip}~${fromId}`;
    if (tgt.tracks.has(key)) return key;
    const src = ctx.make(fromId, `${fromId}-source-${clip}`);
    src.root.enabled = false;
    tgt.addTrack(bake(src, tgt, clip, { name: key }));
    tgt.shareRatio = hipRatio(src, tgt);
    src.root.destroy();
    return key;
}

const BODY_SKY = ['idle', 'walk', 'run', 'jump', 'turn', 'fall', 'push', 'mantle', 'climb_on_bottom', 'climb_up', 'climb_off_top', 'climb_on_top', 'climb_down', 'climb_off_bottom'];
const BODY_RAFI = ['idle', 'walk', 'run', 'jump', 'turn', 'cheer', 'clap', 'greet_01', 'look_around', 'standing_relax', 'victory_celebration', 'wave_goodbye_01', 'chalk_mark', 'chalk_cross', 'chalk_write'];
const HANDS = ['hand_relaxed', 'hand_open', 'hand_soft_fist', 'hand_grip', 'hand_flat_press', 'hand_pinch', 'hand_point', 'hand_cup'];

/**
 * P6.1 to P6.3 and P6.5: every body clip of each character on the other, checked frame by frame at the game's
 * 60 a second against the source playing the same clip, and the hand poses through one-hand finger masks.
 */
export async function p6_shared(ctx, { pairs = [['skywright', 'rafi'], ['rafi', 'skywright']], fps = 60 } = {}) {
    const out = { pairs: [] };
    for (const [fromId, toId] of pairs) {
        const src = ctx.make(fromId, `${fromId}-src`);
        const tgt = ctx.make(toId, `${toId}-tgt`);
        src.lean();
        const clips = (fromId === 'skywright' ? BODY_SKY : BODY_RAFI).filter((c) => src.tracks.has(c));
        const ratio = hipRatio(src, tgt);
        const rest = new Map(tgt.sd.jointNames.map((n) => [n, tgt.need(n).getLocalPosition().clone()]));
        const restLen = new Map(tgt.sd.jointNames.map((n) => { const node = tgt.need(n); return [n, rest.get(n).length() * scaleOf(node.parent)]; }));
        const per = [];
        for (const clip of clips) {
            const key = `${clip}~${fromId}`;
            tgt.addTrack(bake(src, tgt, clip, { name: key }));
            const track = tgt.tracks.get(key);
            const paths = track.curves.reduce((s, c) => s + c.paths.length, 0);
            const before = tgt.unbound.length;
            tgt.clip(key);
            const unbound = tgt.unbound.length - before;
            src.root.setPosition(0, 0, 0); src.root.setRotation(pc.Quat.IDENTITY);
            tgt.root.setPosition(2, 0, 0); tgt.root.setRotation(pc.Quat.IDENTITY);
            const n = Math.round(track.duration * fps);
            let lenWorst = 0, dirWorst = 0, dirAt = null, moved = 0, prev = null;
            for (let i = 0; i <= n; i++) {
                const t = Math.min(i / fps, track.duration);
                src.pose([{ clip, time: t }]);
                tgt.pose([{ clip: key, time: t }]);
                // P6.2: each joint's distance from its parent, the target's own (the hips' place is the clip's travel)
                for (const nme of tgt.sd.jointNames) {
                    if (nme === 'Hip' || nme === 'BoneRoot') continue;
                    const node = tgt.need(nme);
                    const d = M.dist(P(node), P(node.parent));
                    lenWorst = Math.max(lenWorst, Math.abs(d - restLen.get(nme)) * 1000);
                }
                // P6.3: each limb and spine bone points the way the source's does
                for (const b of LIMB_BONES) {
                    if (!MAIN[b] || !tgt.nodes.has(b) || !src.nodes.has(b)) continue;
                    const ds = M.sub(P(src.need(MAIN[b])), P(src.need(b)));
                    const dt = M.sub(P(tgt.need(MAIN[b])), P(tgt.need(b)));
                    const a = M.angleBetween(ds, dt);
                    if (a > dirWorst) { dirWorst = a; dirAt = { bone: b, frame: i }; }
                }
                // P6.1: nothing frozen: the target's joints move over the clip
                const snap = tgt.sd.jointNames.map((nme) => R(tgt.need(nme)));
                if (prev) moved = Math.max(moved, ...snap.map((q, k) => M.qAngle(q, prev[k])));
                prev = snap;
            }
            per.push({ clip, paths, unbound, frames: n + 1, boneLengthWorstMm: M.round(lenWorst, 4), directionWorstDeg: M.round(dirWorst, 3), dirAt, maxTurnPerFrameDeg: M.round(moved, 2) });
        }
        // P6.5: the source's hand poses shared through one-hand finger masks over the shared idle
        const idleKey = `idle~${fromId}`;
        if (!tgt.tracks.has(idleKey)) tgt.addTrack(bake(src, tgt, 'idle', { name: idleKey }));
        const hands = [];
        for (const hp of HANDS) {
            if (!src.tracks.has(hp)) continue;
            const key = `${hp}~${fromId}`;
            tgt.addTrack(bake(src, tgt, hp, { name: key }));
            for (const side of ['L', 'R']) {
                const keep = new Set(fingerJoints(side));
                const maskName = `${key}.${side}`;
                tgt.addTrack(filterTrack(tgt.tracks.get(key), (j) => keep.has(j), maskName));
                tgt.pose([{ clip: idleKey, time: 1.0 }]);
                const base = new Map(tgt.sd.jointNames.map((nme) => [nme, R(tgt.need(nme))]));
                tgt.pose([{ clip: idleKey, time: 1.0 }, { clip: maskName, time: 0, weight: 1 }]);
                let movedOther = 0, movedHand = 0;
                for (const nme of tgt.sd.jointNames) {
                    const a = M.qAngle(base.get(nme), R(tgt.need(nme)));
                    const isFinger = keep.has(nme) || nme.startsWith(`${side}_`) && /(Thumb|Index|Mid|Ring|Pinky)\d|PalmSocket|PinchSocket/.test(nme);
                    if (isFinger) movedHand = Math.max(movedHand, a);
                    else movedOther = Math.max(movedOther, a);
                }
                hands.push({ pose: hp, side, handMovedDeg: M.round(movedHand, 2), othersMovedDeg: M.round(movedOther, 5) });
            }
        }
        src.root.destroy(); tgt.root.destroy();
        out.pairs.push({
            from: fromId, to: toId, hipRatio: M.round(ratio, 4), clips: per.length, perClip: per, hands,
            marks: {
                '6.1': per.length === clips.length && per.every((c) => c.unbound === 0 && c.maxTurnPerFrameDeg > 0.01),
                '6.2': per.every((c) => c.boneLengthWorstMm <= 0.1),
                '6.3': per.every((c) => c.directionWorstDeg <= 1),
                '6.5': hands.every((h) => h.othersMovedDeg <= 1e-3 && h.handMovedDeg > 0.5)
            }
        });
    }
    return out;
}

function scaleOf(node) { const m = node.getWorldTransform().data; return Math.hypot(m[0], m[1], m[2]); }
