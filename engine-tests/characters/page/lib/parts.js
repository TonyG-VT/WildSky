// The proof's parts, one function per mark group. Each returns plain numbers for the runner.
import * as M from './m.js';
import { p2_slopes } from './p2.js';
import { p3_climb } from './p3.js';
import { p4_push } from './p4.js';
import { p5_mantle } from './p5.js';
import { p6_shared } from './p6.js';
import { p1_gpu_pose, p1_gpu_done, p1_iou, p1_cost } from './p1b.js';
import { film } from './film.js';

export { p1_gpu_pose, p1_gpu_done, p1_iou, p1_cost, p2_slopes, p3_climb, p4_push, p5_mantle, p6_shared, film };

const BODY = (name) => !name.startsWith('hand_');

/** P1.1 and P1.2: the path drawn on, the bones bound, every clip's curves bound. */
export async function p1_load(ctx) {
    const out = { device: window.__proof.device, characters: {} };
    for (const id of ['skywright', 'rafi']) {
        const ch = ctx.make(id, id + '-load');
        const clips = [];
        for (const [name, track] of ch.tracks) {
            const paths = track.curves.reduce((s, c) => s + c.paths.length, 0);
            const before = ch.unbound.length;
            ch.clip(name);
            ch.pose([{ clip: name, time: 0 }]);
            clips.push({ name, paths, unbound: ch.unbound.length - before, duration: M.round(track.duration, 4) });
        }
        out.characters[id] = {
            bones: ch.skinInstance.bones.length,
            jointsInFile: ch.sd.jointNames.length,
            meshInstances: ch.meshInstances.length,
            vertices: ch.sd.count,
            triangles: ch.sd.index.length / 3,
            clips: clips.length,
            allCurvesBound: clips.every((c) => c.unbound === 0 && c.paths === 246),
            clipList: clips
        };
        ch.root.destroy();
    }
    return out;
}

/**
 * P1.3: on every 1/30 s frame of every clip, the engine's joint world positions and rotations against
 * the reference evaluator reading the file's own keys.
 */
export async function p1_faithful(ctx, { id, lean = false }) {
    const ch = ctx.make(id, id + '-faithful');
    const leanCounts = lean ? ch.lean() : null;
    ch.root.setPosition(0.37, 0, -0.21);
    ch.root.setEulerAngles(0, 23, 0);
    const ref = ctx.refs[id];
    const names = ch.sd.jointNames;
    const nodeIndex = names.map((n) => ref.graph.byName.get(n).index);
    const per = [];
    let worstPos = 0, worstRot = 0, frames = 0, where = null;
    for (const [name, track] of ch.tracks) {
        const n = Math.round(track.duration * 30);
        let clipPos = 0, clipRot = 0;
        for (let f = 0; f <= n; f++) {
            const t = Math.min(f / 30, track.duration);
            ch.pose([{ clip: name, time: t }]);
            const root = Float64Array.from(ch.armature.parent.getWorldTransform().data);
            const worlds = ref.worlds(name, t, root);
            for (let j = 0; j < names.length; j++) {
                const W = worlds[nodeIndex[j]];
                const node = ch.jointNodes[j];
                const p = node.getPosition();
                const q = node.getRotation();
                const dp = Math.hypot(p.x - W[12], p.y - W[13], p.z - W[14]) * 1000;
                const dr = M.qAngle([q.x, q.y, q.z, q.w], M.mat4Quat(W));
                if (dp > clipPos) clipPos = dp;
                if (dr > clipRot) clipRot = dr;
                if (dp > worstPos) { worstPos = dp; where = { clip: name, frame: f, joint: names[j], kind: 'position' }; }
                if (dr > worstRot) { worstRot = dr; }
            }
            frames++;
        }
        per.push({ clip: name, frames: n + 1, worstMm: M.round(clipPos, 5), worstDeg: M.round(clipRot, 5) });
    }
    ch.root.destroy();
    return { id, lean, leanCounts, frames, clips: per.length, worstMm: M.round(worstPos, 5), worstDeg: M.round(worstRot, 5), where, perClip: per,
        pass: worstPos <= 0.1 && worstRot <= 0.05 };
}

export { BODY };

/** Debug: the joints whose world position differs between the full and the lean track of a clip. */
export async function debug_lean(ctx, { id = 'skywright', clip = 'walk', frame = 10 }) {
    const a = ctx.make(id, 'full'), b = ctx.make(id, 'lean');
    b.lean();
    a.pose([{ clip, time: frame / 30 }]);
    b.pose([{ clip, time: frame / 30 }]);
    const diffs = [];
    for (const n of a.sd.jointNames) {
        const pa = a.pos(n), pb = b.pos(n);
        const d = M.dist(pa, pb) * 1000;
        if (d > 0.01) diffs.push([n, M.round(d, 3)]);
    }
    const hipA = a.need('Hip').getLocalPosition(), hipB = b.need('Hip').getLocalPosition();
    const rootA = a.need('BoneRoot').getLocalRotation(), rootB = b.need('BoneRoot').getLocalRotation();
    const restRoot = a.rest.get('BoneRoot').r;
    const out = { diffs: diffs.slice(0, 20), count: diffs.length, hipA: [hipA.x, hipA.y, hipA.z], hipB: [hipB.x, hipB.y, hipB.z], rootA: [rootA.x, rootA.y, rootA.z, rootA.w], rootB: [rootB.x, rootB.y, rootB.z, rootB.w], restRoot: [restRoot.x, restRoot.y, restRoot.z, restRoot.w] };
    // which curves were dropped for BoneRoot and Hip
    const full = a.tracks.get(clip), lean = b.leanTracks.get(clip);
    const names = (t) => t.curves.map((c) => c.paths.map((p) => p.entityPath[p.entityPath.length - 1] + '.' + p.propertyPath[0]).join(','));
    const fn = new Set(names(full)), ln = new Set(names(lean));
    out.droppedSample = [...fn].filter((x) => !ln.has(x) && /BoneRoot|Hip|Armature|L_Thigh/.test(x));
    a.root.destroy(); b.root.destroy();
    return out;
}
