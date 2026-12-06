// Tassel's runtime against the file's own reference clips, in Node with no engine. The five clips (idle, point,
// blink, look_left_right, happy_wiggle) were keyed by tools/art/tassel_kit.py's keyframe_clips from the same rules,
// with a fixed air held in body space (tail.stream_wave.air_direction at scale 1). This drives the runtime's own
// code with each clip's conditions and compares every keyed rotation (the 20 moving joints, both eyeballs, both lids,
// body) at every frame: the largest difference in degrees per clip and per part, and where.
//
// The clip's conditions, which are the clip's acting and not the runtime's: the point clip's and look_left_right's
// eye turns (as yaw and pitch per frame), the blink clip's blink at 0.02 s. The runtime's own: the tail (stream,
// swing, overshoot, swish), the gaze maths (aim, limit, rest x yaw x pitch), the blink curve, the float and the wiggle.
//
// A second pass runs the whole TasselMotion as the game will, with the same air fixed in the world instead of in body
// space: while the body sways, its tail then differs from the clip (the README says so under "Clips"); that pass's
// numbers are reported for the record.
//
//   node --disable-warning=ExperimentalWarning engine-tests/standins/tassel/node/compare-clips.ts [--out DIR]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { aimOf, ballRotation, blinkAngle, lidRotation, limitAim } from '../../../../src/actors/tassel/core/eyes.ts';
import { floatPose, wigglePose, WIGGLE_FROM_KIT } from '../../../../src/actors/tassel/core/body.ts';
import { TasselMotion } from '../../../../src/actors/tassel/core/motion.ts';
import { TailMotion } from '../../../../src/actors/tassel/core/tail.ts';
import { DEG, distance, ease, qangle, scale, unit, type Q, type V3 } from '../../../../src/actors/tassel/core/vec.ts';
import { channel, keyAt, readGlb, rigOf, type Clip } from './glb.ts';

const FPS = 30;
const out = (() => {
    const i = process.argv.indexOf('--out');
    return i > 0 ? process.argv[i + 1]! : '/Users/tony.guillaro/ai-runs/aetherwild-demo/run/faces-and-feet/tassel/numbers';
})();

const glb = readGlb();
const rig = rigOf(glb);
const names = rig.rules.names;
const look = rig.rules.eyes.lookLimitDeg * DEG;

/** The clips' eye turns, as keyframe_clips keyed them (the clips' own acting). */
function clipEyes(clip: string, t: number): { yaw: number; pitch: number } {
    if (clip === 'point') {
        const u = Math.min(t / rig.rules.point.swingS, 1);
        return { yaw: look * 0.6 * ease(u), pitch: 3 * DEG * ease(u) };
    }
    if (clip === 'look_left_right') {
        let yaw: number;
        if (t < 0.47) yaw = look * ease(t / 0.47);
        else if (t < 1.47) yaw = look;
        else if (t < 2.07) yaw = look * (1 - 2 * ease((t - 1.47) / 0.6));
        else if (t < 3.2) yaw = -look;
        else yaw = -look * (1 - ease((t - 3.2) / 0.53));
        return { yaw, pitch: 0 };
    }
    return { yaw: 0, pitch: 0 };
}

/** A gaze direction in body space with that yaw and pitch, for the runtime's aim to read back. */
function dirOf(yaw: number, pitch: number): V3 {
    return [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
}

interface Worst { deg: number; where: string }
interface ClipResult {
    clip: string;
    frames: number;
    tail: Worst;
    eyes: Worst | null;
    lids: Worst | null;
    bodyRotation: Worst | null;
    bodyTranslationMm: Worst | null;
    tailRootHeld: number;
    largestDeg: number;
    largestWhere: string;
}

const airBody: V3 = scale(unit(rig.rules.stream.airDirection), rig.rules.stream.airFullMps);

function compareExact(clip: Clip): ClipResult {
    const n = clip.times.length;
    const tail = new TailMotion(rig);
    const has = (node: string, path: 'rotation' | 'translation') => channel(clip, node, path) !== undefined;
    const r: ClipResult = {
        clip: clip.name, frames: n,
        tail: { deg: 0, where: '' }, eyes: has(names.eyes.L.ball, 'rotation') ? { deg: 0, where: '' } : null,
        lids: has(names.eyes.L.lid, 'rotation') ? { deg: 0, where: '' } : null,
        bodyRotation: has(names.body, 'rotation') && (clip.name === 'idle' || clip.name === 'happy_wiggle') ? { deg: 0, where: '' } : null,
        bodyTranslationMm: has(names.body, 'translation') && (clip.name === 'idle' || clip.name === 'happy_wiggle') ? { deg: 0, where: '' } : null,
        tailRootHeld: 0, largestDeg: 0, largestWhere: ''
    };
    const note = (w: Worst | null, d: number, where: string) => {
        if (w && d > w.deg) { w.deg = d; w.where = where; }
    };
    const hasTail = has(names.tailJoints[0]!, 'rotation');
    for (let f = 0; f < n; f++) {
        const t = f / FPS;
        if (f === 0 && clip.name === 'point') tail.point();
        if (f === 0 && clip.name === 'happy_wiggle') tail.swish(0, WIGGLE_FROM_KIT.seconds, 0);
        const fr = tail.step(f === 0 ? 0 : 1 / FPS, airBody, [0, 0, 1]);
        if (hasTail) {
            names.tailJoints.forEach((jn, j) => {
                const k = keyAt(channel(clip, jn, 'rotation')!, f) as unknown as Q;
                note(r.tail, qangle(fr.rots[j]!, k) / DEG, `frame ${f} (${t.toFixed(3)} s), ${jn}, ${fr.mode}`);
            });
            const rk = keyAt(channel(clip, names.tailRootJoint, 'rotation')!, f) as unknown as Q;
            r.tailRootHeld = Math.max(r.tailRootHeld, qangle(rk, rig.rest.tailRootR) / DEG);
        }
        if (r.eyes) {
            const e = clipEyes(clip.name, t);
            const g = limitAim(aimOf(dirOf(e.yaw, e.pitch)), look);
            for (const side of ['L', 'R'] as const) {
                const mine = ballRotation(rig.rest.eyes[side].ballRest, g.yaw, g.pitch);
                const k = keyAt(channel(clip, names.eyes[side].ball, 'rotation')!, f) as unknown as Q;
                note(r.eyes, qangle(mine, k) / DEG, `frame ${f} (${t.toFixed(3)} s), ${names.eyes[side].ball}`);
            }
        }
        if (r.lids) {
            const at = clip.name === 'blink' ? 0.02 : WIGGLE_FROM_KIT.blinkAtS;
            const mine = lidRotation(blinkAngle(rig, t - at));
            for (const side of ['L', 'R'] as const) {
                const k = keyAt(channel(clip, names.eyes[side].lid, 'rotation')!, f) as unknown as Q;
                note(r.lids, qangle(mine, k) / DEG, `frame ${f} (${t.toFixed(3)} s), ${names.eyes[side].lid}`);
            }
        }
        if (r.bodyRotation || r.bodyTranslationMm) {
            const bp = clip.name === 'idle' ? floatPose(t) : wigglePose(t);
            const kr = keyAt(channel(clip, names.body, 'rotation')!, f) as unknown as Q;
            const kt = keyAt(channel(clip, names.body, 'translation')!, f) as unknown as V3;
            note(r.bodyRotation, qangle(bp.r, kr) / DEG, `frame ${f} (${t.toFixed(3)} s)`);
            note(r.bodyTranslationMm, distance(bp.t, kt) * 1000, `frame ${f} (${t.toFixed(3)} s)`);
        }
    }
    for (const [part, w] of [['tail', r.tail], ['eyes', r.eyes], ['lids', r.lids], ['body rotation', r.bodyRotation]] as const) {
        if (w && w.deg >= r.largestDeg) { r.largestDeg = w.deg; r.largestWhere = `${part}: ${w.where}`; }
    }
    return r;
}

/** The whole runtime as the game runs it (air fixed in the world while the body floats), for the record. */
function compareGameLike(clip: Clip): { clip: string; tailDeg: number; where: string } {
    const m = new TasselMotion(rig, { seed: 'compare', blinks: false, darts: false });
    m.setWind(airBody);
    let worst = 0, where = '';
    for (let f = 0; f < clip.times.length; f++) {
        if (f === 0 && clip.name === 'point') m.pointTail([0, 0, 1000]);
        if (f === 0 && clip.name === 'happy_wiggle') m.wiggle(0);
        const pose = m.update(f === 0 ? 0 : 1 / FPS);
        names.tailJoints.forEach((jn, j) => {
            const ch = channel(clip, jn, 'rotation');
            if (!ch) return;
            const d = qangle(pose.tail[j]!, keyAt(ch, f) as unknown as Q) / DEG;
            if (d > worst) { worst = d; where = `frame ${f}, ${jn}`; }
        });
    }
    return { clip: clip.name, tailDeg: worst, where };
}

const order = ['idle', 'point', 'blink', 'look_left_right', 'happy_wiggle'];
const exact = order.map((c) => compareExact(glb.clips.get(c)!));
const gameLike = order.filter((c) => c !== 'blink').map((c) => compareGameLike(glb.clips.get(c)!));
const lines: string[] = [];
const f4 = (x: number) => x.toFixed(4);
lines.push("Tassel's runtime against the file's reference clips (largest difference per clip, degrees; body translation in mm)");
lines.push(`file: ${glb.json.nodes.length} nodes; rules read from the root extras; rest pose from the nodes`);
for (const r of exact) {
    const parts = [`tail ${f4(r.tail.deg)}`];
    if (r.eyes) parts.push(`eyes ${f4(r.eyes.deg)}`);
    if (r.lids) parts.push(`lids ${f4(r.lids.deg)}`);
    if (r.bodyRotation) parts.push(`body turn ${f4(r.bodyRotation.deg)}`);
    if (r.bodyTranslationMm) parts.push(`body move ${f4(r.bodyTranslationMm.deg)} mm`);
    lines.push(`${r.clip.padEnd(16)} ${String(r.frames).padStart(3)} frames  largest ${f4(r.largestDeg)} deg (${r.largestWhere}); ${parts.join(', ')}; tail.root held to ${f4(r.tailRootHeld)}`);
}
lines.push('');
lines.push('For the record, the whole runtime with the same air fixed in the world (the game\'s way; the body\'s sway turns the air in body space):');
for (const g of gameLike) lines.push(`${g.clip.padEnd(16)} tail ${f4(g.tailDeg)} deg (${g.where})`);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'clip-compare.json'), JSON.stringify({ exact, gameLike }, null, 1));
writeFileSync(join(out, 'clip-compare.txt'), lines.join('\n') + '\n');
console.log(lines.join('\n'));
const worstAll = Math.max(...exact.map((r) => r.largestDeg));
process.exitCode = worstAll <= 0.1 ? 0 : 1;
