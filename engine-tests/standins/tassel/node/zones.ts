// The test page's scenarios run through the runtime in Node, frame by frame at 60 a second, against the kit's own
// zones in body space (tools/art/tassel_kit.py: CAP_ZONE, no tail joint within 45 mm of the cap's axis and more than
// 50 mm above the bead's centre; FACE_ZONE, none within 45 mm across of the face's middle line, in front of the face
// (glTF z above 0.042 m), between heights -0.045 and 0.040 m; the kit tests vertices there, this tests the joints'
// points), and the file's per-joint turn (at most about 16 deg). The engine writes exactly these rotations.
//   node --disable-warning=ExperimentalWarning engine-tests/standins/tassel/node/zones.ts
import { TasselMotion } from '../../../../src/actors/tassel/core/motion.ts';
import { chainFrames, maxJointTurnDeg } from '../../../../src/actors/tassel/core/tail.ts';
import { SCENARIOS, setEightTime, setSweepTime } from '../page/scenarios.ts';
import { readGlb, rigOf } from './glb.ts';

const rig = rigOf(readGlb());
const FPS = 60;
const out: string[] = [];
let bad = 0;
for (const [name, s] of Object.entries(SCENARIOS)) {
    const m = new TasselMotion(rig, { seed: s.seed, turnRoot: s.turnRoot ?? false, position: s.start });
    let next = 0, cap = 0, face = 0, worstTurn = 0, capClosest = Infinity, faceClosest = Infinity;
    const frames = Math.round(s.seconds * FPS) + 1;
    for (let f = 0; f < frames; f++) {
        const t = f / FPS;
        setEightTime(t);
        setSweepTime(t);
        while (next < s.events.length && s.events[next]!.at <= t + 1e-9) s.events[next++]!.run(m as never);
        m.setWind(s.wind(t));
        const pose = m.update(f === 0 ? 0 : 1 / FPS);
        worstTurn = Math.max(worstTurn, maxJointTurnDeg(rig, pose.tail));
        for (const p of chainFrames(rig, pose.tail).points.slice(1)) {
            const across = Math.hypot(p[0] + 0.0015, p[2]);
            if (p[1] > 0.05) capClosest = Math.min(capClosest, across);
            if (across < 0.045 && p[1] > 0.05) cap++;
            if (p[2] > 0.042 && p[1] > -0.045 && p[1] < 0.04) faceClosest = Math.min(faceClosest, Math.abs(p[0]));
            if (Math.abs(p[0]) < 0.045 && p[2] > 0.042 && p[1] > -0.045 && p[1] < 0.04) face++;
        }
    }
    bad += cap + face + (worstTurn > 16.05 ? 1 : 0);
    out.push(`${name.padEnd(13)} ${frames} frames: joints over the cap ${cap} (nearest the cap's axis above 50 mm: ${Number.isFinite(capClosest) ? (capClosest * 1000).toFixed(1) + ' mm' : 'none that high'}), in front of the face ${face} (nearest the face's middle line there: ${Number.isFinite(faceClosest) ? (faceClosest * 1000).toFixed(1) + ' mm' : 'none there'}), largest turn a joint ${worstTurn.toFixed(2)} deg`);
}
console.log(out.join('\n'));
process.exitCode = bad ? 1 : 0;
