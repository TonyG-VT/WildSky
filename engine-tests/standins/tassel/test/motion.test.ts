// The whole runtime: the stand-in mover (smooth, under its top speed, never past its target), the same poses for the
// same inputs, showing the way by the direction's rule, the flick and the wiggle easing in and out without a jump.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Mover } from '../../../../src/actors/tassel/core/mover.ts';
import { TasselMotion, type TasselPose } from '../../../../src/actors/tassel/core/motion.ts';
import { chainFrames } from '../../../../src/actors/tassel/core/tail.ts';
import { DEG, distance, isFiniteQ, qangle, sub, type V3 } from '../../../../src/actors/tassel/core/vec.ts';
import { channel, keyAt, readGlb, rigOf } from '../node/glb.ts';

const glb = readGlb();
const rig = rigOf(glb);

/** The reference wiggle's own largest body turn and move between two keys (a 30th of a second). */
function wiggleClipSteps(): { turnDeg: number; moveM: number } {
    const clip = glb.clips.get('happy_wiggle')!;
    const r = channel(clip, 'body', 'rotation')!, t = channel(clip, 'body', 'translation')!;
    let turnDeg = 0, moveM = 0;
    for (let i = 1; i < clip.times.length; i++) {
        turnDeg = Math.max(turnDeg, qangle(keyAt(r, i - 1) as unknown as [number, number, number, number], keyAt(r, i) as unknown as [number, number, number, number]) / DEG);
        moveM = Math.max(moveM, distance(keyAt(t, i - 1) as unknown as V3, keyAt(t, i) as unknown as V3));
    }
    return { turnDeg, moveM };
}

test('the mover: smooth, under its top speed, and settles on its target with no overshoot or jitter', () => {
    for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
        const m = new Mover([0, 0, 0], { followS: 0.5, maxSpeedMps: 2 });
        m.target = [3, 0.5, -1];
        let prev = m.position, maxSpeed = 0, before = Infinity;
        const goal = m.target;
        for (let i = 0; i < 6 / dt; i++) {
            const p = m.step(dt);
            maxSpeed = Math.max(maxSpeed, distance(p, prev) / dt);
            const d = distance(p, goal);
            assert.ok(d <= before + 1e-12, 'it never moves away from its target');
            before = d;
            prev = p;
        }
        assert.ok(maxSpeed <= 2 * 1.02, `top speed ${maxSpeed} at dt ${dt}`);
        assert.ok(before < 1e-4, `settled ${before} m off`);
    }
});

function run(m: TasselMotion, seconds: number, dt: number, each?: (i: number) => void): TasselPose[] {
    const out: TasselPose[] = [];
    for (let i = 0; i <= Math.round(seconds / dt); i++) {
        each?.(i);
        out.push(m.update(i === 0 ? 0 : dt));
    }
    return out;
}

test('the same inputs give the same poses, frame for frame', () => {
    const make = () => {
        const m = new TasselMotion(rig, { seed: 'repeat', turnRoot: true });
        m.setWind([1, 0, -2]);
        return m;
    };
    const script = (m: TasselMotion) => (i: number) => {
        if (i === 30) m.moveTo([0.8, 0.2, 0.4]);
        if (i === 60) m.pointTail([-2, 0.5, 1]);
        if (i === 120) m.lookAt([1, 0, 2]);
        if (i === 150) m.flick();
        if (i === 200) m.releaseTail();
        if (i === 220) m.wiggle();
    };
    const a = make(), b = make();
    const pa = run(a, 6, 1 / 60, script(a)), pb = run(b, 6, 1 / 60, script(b));
    assert.deepEqual(pa, pb);
    for (const p of pa) for (const q of [...p.tail, p.ballL, p.ballR, p.lidL, p.body.r, p.root.r]) assert.ok(isFiniteQ(q));
});

test('showing the way: a goal within the caller\'s angle of the view is ahead (eyes and a dart), any other gets the tail', () => {
    const m = new TasselMotion(rig, { seed: 'way' });
    m.update(0);
    const view: V3 = [0, 0, 1];
    const how = { viewDir: view, aheadWithinDeg: 30, dartMetres: 0.25 };
    assert.equal(m.showTheWay([0.3, 0, 5], how), 'ahead');
    run(m, 2, 1 / 60);
    assert.ok(Math.abs(distance(m.where, [0, 0, 0]) - 0.25) < 0.002, `darted ${distance(m.where, [0, 0, 0])} m`);
    assert.equal(m.tail.isPointing, false);
    assert.ok(m.info!.eyeDeg > 0);
    // to the side and behind: the tail points
    assert.equal(m.showTheWay([5, 0, 0.25], how), 'tail');
    assert.ok(m.tail.isPointing);
    assert.equal(m.showTheWay([0, 0, -5], how), 'tail');
    assert.throws(() => m.showTheWay([0, 0, 5], { viewDir: view, aheadWithinDeg: Number.NaN, dartMetres: 0.25 }));
    // held, the end reads the goal's way within the file's 20 deg
    run(m, 2, 1 / 60);
    const f = chainFrames(rig, m.tail.pose);
    const tip = f.points[20]!, end = f.points[15]!;
    const goalDir = m.info!.goalBody!;
    const dir = sub(tip, end);
    const err = Math.acos((dir[0] * goalDir[0] + dir[1] * goalDir[1] + dir[2] * goalDir[2]) / Math.hypot(...dir)) / DEG;
    assert.ok(err < rig.rules.point.endDirErrMaxDeg, `end ${err} deg off`);
});

test('the flick and the wiggle ease in and out: no frame jumps the tail or the body, and both end back on the stream', () => {
    const m = new TasselMotion(rig, { seed: 'help', blinks: false });
    m.setWind([0, 0, -1.5]);
    let prevPts: V3[] | null = null, prevBody: TasselPose['body'] | null = null;
    let worstPt = 0, worstTurn = 0, worstMove = 0, swishSeen = 0, wiggled = false, lidMax = 0;
    run(m, 8, 1 / 30, (i) => {
        if (i === 30) m.flick();
        if (i === 120) m.wiggle();
    }).forEach((pose) => {
        const pts = chainFrames(rig, pose.tail).points;
        if (prevPts) worstPt = Math.max(worstPt, ...pts.map((x, k) => distance(x, prevPts![k]!)));
        if (prevBody) {
            worstTurn = Math.max(worstTurn, qangle(prevBody.r, pose.body.r) / DEG);
            worstMove = Math.max(worstMove, distance(prevBody.t, pose.body.t));
        }
        prevPts = pts;
        prevBody = pose.body;
    });
    // read the run again for the help's own signs
    const m2 = new TasselMotion(rig, { seed: 'help', blinks: false });
    m2.setWind([0, 0, -1.5]);
    run(m2, 8, 1 / 30, (i) => {
        if (i === 30) m2.flick();
        if (i === 120) m2.wiggle();
        const info = m2.info;
        if (info) {
            swishSeen = Math.max(swishSeen, info.swish);
            if (info.wiggling) wiggled = true;
            lidMax = Math.max(lidMax, info.lidDeg);
        }
    });
    assert.equal(swishSeen, 1, 'the swish reached its full size');
    assert.ok(wiggled);
    assert.ok(lidMax > 120, 'the wiggle ends with a blink');
    assert.equal(m.info!.swish, 0);
    assert.equal(m.info!.wiggling, false);
    // at 30 a second: the tail's joints move under the file's 11.7 cm a frame with the swish on; the body no faster
    // than the reference wiggle's own keys (plus what the 0.6 s blend from the float adds)
    const clip = wiggleClipSteps();
    assert.ok(worstPt <= 0.117, `tail ${worstPt} m in a 30th`);
    assert.ok(worstTurn <= clip.turnDeg * 1.25, `body turned ${worstTurn} deg in a 30th (the clip ${clip.turnDeg})`);
    assert.ok(worstMove <= clip.moveM * 1.25, `body moved ${worstMove} m in a 30th (the clip ${clip.moveM})`);
});

test('the float never stops: the body is never still for a frame', () => {
    const m = new TasselMotion(rig, { seed: 'float' });
    const poses = run(m, 8, 1 / 30);
    for (let i = 1; i < poses.length; i++) {
        const a = poses[i - 1]!.body, b = poses[i]!.body;
        assert.ok(distance(a.t, b.t) > 0 || qangle(a.r, b.r) > 0, `frame ${i} still`);
    }
});
