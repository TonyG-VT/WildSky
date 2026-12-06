// The tail's rules, as the file states them and the kit checked them: the side zone's kept side, steep goals, the
// overshoot's peak, the arrival, plain pointing ending on the goal, no joint turning past the file's limit over a
// sweep of airs and goals, nothing over the cap, and the kit's own flights reproduced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    arrive, chainFrames, chainRotations, maxJointTurnDeg, overshootAt, pathDirs, readsAs, slerpPose, streamWaveOn,
    TailMotion, airStreamDir, type Side
} from '../../../../src/actors/tassel/core/tail.ts';
import { angleBetween, cross, DEG, distance, dot, qrot, qry, scale, unit, type V3 } from '../../../../src/actors/tassel/core/vec.ts';
import { readGlb, rigOf } from '../node/glb.ts';
import { fly, kitFlights } from './flights.ts';

const rig = rigOf(readGlb());
const p = rig.rules.point;

/** A goal with a heading (yaw from straight back round Tassel's left, pitch up), as the path rule reads them. */
function goalAt(yawDeg: number, pitchDeg: number): V3 {
    const y = yawDeg * DEG, ph = pitchDeg * DEG;
    const B = rig.B, L = rig.L;
    return unit([
        Math.cos(ph) * (Math.cos(y) * B[0] + Math.sin(y) * L[0]),
        Math.sin(ph),
        Math.cos(ph) * (Math.cos(y) * B[2] + Math.sin(y) * L[2])
    ]);
}

/** Directions spread evenly over the sphere (a Fibonacci spiral). */
function sphere(n: number): V3[] {
    const out: V3[] = [];
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
        const y = 1 - (2 * (i + 0.5)) / n;
        const r = Math.sqrt(1 - y * y);
        out.push([Math.cos(ga * i) * r, y, Math.sin(ga * i) * r]);
    }
    return out;
}

/** Which side of the rest heading the bend's middle (tail.08) lies on: +1 Tassel's left, -1 its right. */
function sideOf(dirs: readonly V3[]): number {
    return Math.sign(dot(dirs[7]!, rig.L));
}

test('the side zone: within 5 deg of the seam the turn keeps its side, outside it takes the goal\'s own', () => {
    for (const pitch of [-40, 0, 40]) {
        // 178 deg round the left is inside the zone (|yaw| > 175): the kept side wins, the long way if it must
        for (const yaw of [178, -178, 176, -176]) {
            for (const keep of [1, -1] as Side[]) {
                const r = pathDirs(rig, goalAt(yaw, pitch), keep, p.sideZoneDeg);
                assert.equal(r.side, keep, `yaw ${yaw} pitch ${pitch} keeps ${keep}`);
                assert.equal(sideOf(r.dirs), keep, `yaw ${yaw} pitch ${pitch} bends round ${keep}`);
            }
            // nothing kept yet: Tassel's left (default_side)
            assert.equal(pathDirs(rig, goalAt(yaw, pitch), null, p.sideZoneDeg).side, 1);
        }
        // outside the zone the goal's own side, whatever was kept
        for (const [yaw, want] of [[170, 1], [-170, -1], [90, 1], [-90, -1]] as const) {
            for (const keep of [1, -1] as Side[]) {
                const r = pathDirs(rig, goalAt(yaw, pitch), keep, p.sideZoneDeg);
                assert.equal(r.side, want);
                assert.equal(sideOf(r.dirs), want);
            }
        }
    }
});

test('steep goals lift in one even arc behind the head; the blend between 60 and 80 deg has no jump', () => {
    for (const pitch of [85, 90, -85, -90]) {
        const g = goalAt(37, pitch);
        const { dirs } = pathDirs(rig, g, 1, p.sideZoneDeg);
        // a pure lift: every joint lies in the plane of the rest direction and the goal
        const n = unit(cross(rig.d0, g));
        for (const d of dirs) assert.ok(Math.abs(dot(d, n)) < 1e-9, `pitch ${pitch}: a joint off the lift's plane`);
        // and the bend is even: the turn from each joint to the next is the same over the first 15
        const f = chainFrames(rig, chainRotations(rig, dirs));
        const turns = f.dirs.slice(0, 15).map((d, i) => angleBetween(i === 0 ? rig.d0 : f.dirs[i - 1]!, d));
        const spread = Math.max(...turns) - Math.min(...turns);
        assert.ok(spread < 1e-6, `pitch ${pitch}: uneven lift (${spread})`);
    }
    // across the pole's blend (60 to 80) and its ends, nearby goals give nearby poses
    let worst = 0;
    for (let pitch = 55; pitch <= 89.5; pitch += 0.5) {
        const a = pathDirs(rig, goalAt(120, pitch), 1, p.sideZoneDeg).dirs;
        const b = pathDirs(rig, goalAt(120, pitch + 0.5), 1, p.sideZoneDeg).dirs;
        const pa = chainFrames(rig, chainRotations(rig, a)).points, pb = chainFrames(rig, chainRotations(rig, b)).points;
        worst = Math.max(worst, ...pa.map((x, i) => distance(x, pb[i]!)));
    }
    assert.ok(worst < 0.01, `a 0.5 deg change of a steep goal moved a joint ${worst} m`);
});

test("the overshoot's peak is 1.047 of the way, and it settles", () => {
    let peak = 0, at = 0;
    for (let t = 0; t <= 2; t += 0.0001) {
        const x = overshootAt(rig, t);
        if (x > peak) { peak = x; at = t; }
    }
    assert.ok(Math.abs(peak - 1.047) < 0.0005, `peak ${peak}`);
    assert.ok(Math.abs(at - Math.atan(13 / 5) / 13) < 0.001);
    assert.ok(Math.abs(overshootAt(rig, 3) - 1) < 1e-6);
    // arrive: 0 at 0, 1 at 1, flat at the start, k at the end
    assert.equal(arrive(rig, 0), 0);
    assert.ok(Math.abs(arrive(rig, 1) - 1) < 1e-12);
    const h = 1e-6;
    assert.ok(Math.abs((arrive(rig, h) - arrive(rig, 0)) / h) < 1e-4);
    assert.ok(Math.abs((arrive(rig, 1) - arrive(rig, 1 - h)) / h - p.arrivalK) < 1e-4);
});

test('the arrival: for every air and goal, the tip\'s step just after arriving is 0.5 to 1.2 times the step before', () => {
    const dt = 1 / 30, n = Math.round(p.swingS * 30);
    const ratios: number[] = [];
    for (const w of sphere(12)) {
        for (const g of sphere(24)) {
            const m = new TailMotion(rig);
            const air = scale(w, 4);
            m.point();
            const tips: V3[] = [];
            for (let f = 0; f <= n + 1; f++) {
                const fr = m.step(f === 0 ? 0 : dt, air, g, false);
                tips.push(chainFrames(rig, fr.rots).points[20]!);
            }
            const before = distance(tips[n]!, tips[n - 1]!), after = distance(tips[n + 1]!, tips[n]!);
            if (Math.max(before, after) < 0.004) continue;
            ratios.push(after / before);
        }
    }
    assert.ok(ratios.length > 200);
    const lo = Math.min(...ratios), hi = Math.max(...ratios);
    assert.ok(lo >= 0.5 && hi <= 1.2, `ratios ${lo} to ${hi}`);
});

test('plain pointing ends on the goal: the end section reads the goal\'s way (within 0.5 deg) for goals all round', () => {
    let worst = 0;
    for (const g of sphere(240)) {
        for (const side of [1, -1] as Side[]) {
            const { dirs } = pathDirs(rig, g, side, p.sideZoneDeg);
            const f = chainFrames(rig, chainRotations(rig, dirs));
            worst = Math.max(worst, angleBetween(readsAs(rig, f), g) / DEG);
        }
    }
    assert.ok(worst < 0.5, `worst ${worst} deg`);
});

test("no joint turns past the file's own limit (16 deg) for a sweep of airs and goals, the overshoot's peak and the swish included", () => {
    const airs: V3[] = [rig.rules.stream.airDirection, [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1]];
    let worst = 0, where = '';
    const note = (deg: number, w: string) => { if (deg > worst) { worst = deg; where = w; } };
    for (const g of [...sphere(160), goalAt(180, 0), goalAt(177, 0), goalAt(-177, 0), goalAt(175.1, 30)]) {
        for (const side of [1, -1] as Side[]) {
            const P = chainRotations(rig, pathDirs(rig, g, side, p.sideZoneDeg).dirs);
            note(maxJointTurnDeg(rig, P), 'plain point');
            for (const a of airs) {
                const S = chainRotations(rig, streamWaveOn(rig, pathDirs(rig, a, side, p.sideZoneDeg).dirs, 0, 1));
                note(maxJointTurnDeg(rig, slerpPose(S, P, 1.047)), "the overshoot's peak");
            }
        }
    }
    // the stream at its largest swings (scale 1) and the swish (2) at 16 moments of their periods, airs all round
    for (const a of sphere(80)) {
        const base = pathDirs(rig, a, 1, rig.rules.stream.airSideZoneDeg).dirs;
        for (let i = 0; i < 16; i++) {
            note(maxJointTurnDeg(rig, chainRotations(rig, streamWaveOn(rig, base, (i / 16) * 4 * Math.PI, 1))), 'stream');
            note(maxJointTurnDeg(rig, chainRotations(rig, streamWaveOn(rig, base, (i / 16) * 4 * Math.PI, 2))), 'swish');
        }
    }
    assert.ok(worst <= 16.05, `${worst} deg (${where})`);
});

test('no joint over the cap (within 45 mm of its axis, over 50 mm up) in any pose of the sweep', () => {
    let worst = 0;
    for (const g of sphere(200)) {
        for (const side of [1, -1] as Side[]) {
            const P = chainRotations(rig, pathDirs(rig, g, side, p.sideZoneDeg).dirs);
            for (const x of [1, 1.047]) {
                const S = chainRotations(rig, pathDirs(rig, rig.rules.stream.airDirection, side, p.sideZoneDeg).dirs);
                for (const pt of chainFrames(rig, slerpPose(S, P, x)).points) {
                    const across = Math.hypot(pt[0] + 0.0015, pt[2]);
                    if (across < 0.045 && pt[1] > 0.05) worst = Math.max(worst, pt[1]);
                }
            }
        }
    }
    assert.equal(worst, 0, `a joint over the cap at ${worst} m`);
});

test("the air rule flies the kit's own flights to the kit's numbers (README, Checked by the kit: Flying)", () => {
    const res = kitFlights(rig).map((f) => ({ f, r: fly(rig, f) }));
    for (const { f, r } of res) {
        if (f.kitCm !== undefined) assert.ok(Math.abs(r.stepMaxM * 100 - f.kitCm) <= 0.06, `${f.name}: ${(r.stepMaxM * 100).toFixed(2)} cm, the kit ${f.kitCm}`);
        if (!f.record) assert.ok(r.stepMaxM <= 0.101, `${f.name} over the 10.1 cm limit`);
        if (f.weave) {
            assert.ok(r.flips <= r.crossings, `${f.name}: ${r.flips} side changes for ${r.crossings} crossings`);
            assert.ok(r.stepMaxM <= 0.0035, `${f.name}: ${r.stepMaxM}`); // the kit: 0.1 to 0.3 cm (rounded)
        }
    }
    // with the swish on top, from eight moments of its period: up to 11.7 cm in air up to 3 m/s, 13.2 in the 6 m/s gust
    let held = 0, all = 0;
    for (const f of kitFlights(rig)) {
        for (const ph of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]) {
            const s = fly(rig, f, true, ph).stepMaxM;
            all = Math.max(all, s);
            if (!f.record) held = Math.max(held, s);
        }
    }
    assert.ok(Math.abs(held * 100 - 11.7) <= 0.06, `swish, held: ${held * 100}`);
    assert.ok(Math.abs(all * 100 - 13.2) <= 0.06, `swish, all: ${all * 100}`);
});

test('the stream in still air lies along the rest direction, and from 1 m/s along the air', () => {
    assert.deepEqual(airStreamDir(rig, [0, 0, 0], null, 15).w, rig.d0);
    const w = airStreamDir(rig, scale(qrot(qry(40 * DEG), rig.d0), 1.5), null, 15).w;
    assert.ok(angleBetween(w, qrot(qry(40 * DEG), rig.d0)) < 1e-9);
});

test('a new goal while pointing swings from the pose on screen; release blends back to the running stream', () => {
    const m = new TailMotion(rig);
    const air: V3 = scale(rig.rules.stream.airDirection, 2);
    const dt = 1 / 60;
    m.step(0, air, null);
    m.point();
    let prev = chainFrames(rig, m.pose).points;
    let worst = 0;
    const left = goalAt(90, 0), right = goalAt(-90, 0);
    for (let i = 1; i <= 240; i++) {
        if (i === 50) m.point(); // a new goal mid-swing (0.83 s in)
        if (i === 160) m.release();
        const fr = m.step(dt, air, i < 50 ? left : right);
        const pts = chainFrames(rig, fr.rots).points;
        worst = Math.max(worst, ...pts.map((x, k) => distance(x, prev[k]!)));
        prev = pts;
        if (i === 49) assert.ok(angleBetween(readsAs(rig, chainFrames(rig, fr.rots)), left) / DEG < rig.rules.point.endDirErrMaxDeg);
        if (i === 155) assert.ok(angleBetween(readsAs(rig, chainFrames(rig, fr.rots)), right) / DEG < 0.5);
    }
    // at 60 frames a second, nothing jumps: no joint's point moves over 10.1 cm / 2 a frame
    assert.ok(worst <= 0.0505, `a joint moved ${worst} m in one 60th of a second`);
    assert.ok(!m.isPointing);
});
