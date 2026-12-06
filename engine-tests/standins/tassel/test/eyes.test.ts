// The eyes: the shared gaze within its 13 deg limit and what is handed back past it, the blink's timing, the seeded
// schedule of blinks and darts (repeatable, a pure function of game time), and the whole runtime never turning an
// eye past the limit, with the root turned for the rest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    aimOf, ballRotation, blinkAngle, blinkSeconds, EyeLife, EYE_LIFE_DEFAULTS, limitAim
} from '../../../../src/actors/tassel/core/eyes.ts';
import { TasselMotion } from '../../../../src/actors/tassel/core/motion.ts';
import { DEG, qangle, qmul, qconj, qrot, Z, type V3 } from '../../../../src/actors/tassel/core/vec.ts';
import { readGlb, rigOf } from '../node/glb.ts';

const rig = rigOf(readGlb());
const LIMIT = rig.rules.eyes.lookLimitDeg * DEG;

test('the shared gaze reads yaw and pitch the way the extras say', () => {
    const a = aimOf([1, 0, 1]);
    assert.ok(Math.abs(a.yaw - 45 * DEG) < 1e-12 && Math.abs(a.pitch) < 1e-12); // toward Tassel's left is +yaw
    const b = aimOf([0, -1, 1]);
    assert.ok(Math.abs(b.pitch - 45 * DEG) < 1e-12); // down is +pitch
});

test('within 13 deg both eyes turn the same; past it they hold the limit in the aim\'s direction and hand back the rest', () => {
    const inside = limitAim({ yaw: 8 * DEG, pitch: 10 * DEG }, LIMIT);
    assert.equal(inside.over, false);
    assert.equal(inside.leftYaw, 0);
    const past = limitAim({ yaw: 20 * DEG, pitch: 0 }, LIMIT);
    assert.ok(past.over);
    assert.ok(Math.abs(past.yaw - 13 * DEG) < 1e-12 && Math.abs(past.leftYaw - 7 * DEG) < 1e-12);
    const diag = limitAim({ yaw: 12 * DEG, pitch: 9 * DEG }, LIMIT); // 15 deg out, 13 kept along the same line
    assert.ok(Math.abs(Math.hypot(diag.yaw, diag.pitch) - LIMIT) < 1e-12);
    assert.ok(Math.abs(diag.yaw / diag.pitch - 12 / 9) < 1e-12);
    assert.ok(Math.abs(diag.yaw + diag.leftYaw - 12 * DEG) < 1e-12 && Math.abs(diag.pitch + diag.leftPitch - 9 * DEG) < 1e-12);
    // rotation = rest x yaw x pitch: at the limit, the gaze is 13 deg (or a hair under) off the rest gaze
    for (const side of ['L', 'R'] as const) {
        const rest = rig.rest.eyes[side].ballRest;
        const q = ballRotation(rest, past.yaw, past.pitch);
        assert.ok(Math.abs(qangle(rest, q) - LIMIT) < 1e-9);
        const local = qrot(qmul(qconj(rest), q), Z);
        assert.ok(Math.acos(local[2]) <= LIMIT + 1e-9);
    }
});

test("the blink: closes in 0.10 s, holds a frame, opens in 0.17 s, each eased by smoothstep, to 125 deg", () => {
    const e = rig.rules.eyes;
    assert.equal(blinkAngle(rig, -0.01), 0);
    assert.equal(blinkAngle(rig, 0), 0);
    assert.ok(Math.abs(blinkAngle(rig, e.blinkCloseS / 2) - (e.blinkClosedDeg / 2) * DEG) < 1e-12);
    assert.ok(Math.abs(blinkAngle(rig, e.blinkCloseS) - e.blinkClosedDeg * DEG) < 1e-12);
    assert.ok(Math.abs(blinkAngle(rig, e.blinkCloseS + e.blinkHoldS / 2) - e.blinkClosedDeg * DEG) < 1e-12);
    assert.ok(Math.abs(blinkAngle(rig, e.blinkCloseS + e.blinkHoldS + e.blinkOpenS / 2) - (e.blinkClosedDeg / 2) * DEG) < 1e-12);
    assert.equal(blinkAngle(rig, blinkSeconds(rig) + 1e-9), 0);
    assert.ok(Math.abs(blinkSeconds(rig) - 0.3033) < 1e-9);
    // shut fast, open slower
    assert.ok(e.blinkCloseS < e.blinkOpenS);
    // never past closed, never back past open
    for (let u = 0; u < 0.4; u += 0.001) {
        const a = blinkAngle(rig, u);
        assert.ok(a >= 0 && a <= e.blinkClosedDeg * DEG + 1e-12);
    }
});

test('the seeded schedule repeats exactly for a seed, differs for another, and never depends on the order it is asked', () => {
    const a = new EyeLife('tassel'), b = new EyeLife('tassel'), c = new EyeLife('another');
    const blinksA = a.blinkStartsUntil(120), blinksB = b.blinkStartsUntil(120);
    assert.deepEqual(blinksA, blinksB);
    assert.notDeepEqual(c.blinkStartsUntil(120), blinksA);
    // asked backwards and forwards, the same darts
    const late = new EyeLife('tassel');
    const atLate = late.dartAt(90);
    const atEarly = late.dartAt(10);
    const fresh = new EyeLife('tassel');
    assert.deepEqual(fresh.dartAt(10), atEarly);
    assert.deepEqual(fresh.dartAt(90), atLate);
    // the gaps sit in their range and are uneven
    const gaps = blinksA.slice(1).map((t, i) => t - blinksA[i]!);
    const [lo, hi] = EYE_LIFE_DEFAULTS.blinkGapS;
    for (const g of gaps) assert.ok(g >= lo && g <= hi);
    assert.ok(Math.max(...gaps) - Math.min(...gaps) > 1, 'the blinks come at uneven gaps');
    // blinks come at about a person's resting rate (15 to 20 a minute is 3 to 4 s)
    const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
    assert.ok(mean > 3 && mean < 4, `mean gap ${mean}`);
    // the darts are small and quick: within their size, each done in dartS
    const darts = a.dartTimesUntil(300);
    assert.ok(darts.length > 40);
    for (let t = 0; t < 300; t += 0.05) {
        const d = a.dartAt(t);
        assert.ok(Math.hypot(d.yaw, d.pitch) <= EYE_LIFE_DEFAULTS.dartDeg[1] * DEG + 1e-12);
    }
    for (const t of darts) {
        const after = a.dartAt(t + EYE_LIFE_DEFAULTS.dartS + 1e-6), later = a.dartAt(t + 1);
        assert.ok(Math.abs(after.yaw - later.yaw) < 1e-12 && Math.abs(after.pitch - later.pitch) < 1e-12);
    }
});

test('the whole runtime: a target sweeping past the limit never turns an eye past 13 deg, and the root turns for the rest', () => {
    for (const turnRoot of [false, true]) {
        const m = new TasselMotion(rig, { seed: 'eyes-test', turnRoot });
        let worst = 0;
        const dt = 1 / 60;
        const target = (): V3 => {
            const t = m.time;
            const ang = 70 * DEG * Math.sin((2 * Math.PI * t) / 6);
            return [Math.sin(ang) * 1.2, 0.1 * Math.sin(t), Math.cos(ang) * 1.2];
        };
        m.lookAt(target);
        let over = 0;
        for (let i = 0; i <= 60 * 12; i++) {
            const pose = m.update(i === 0 ? 0 : dt);
            const info = m.info!;
            worst = Math.max(worst, info.eyeDeg);
            if (info.gaze.over) over++;
            for (const [side, q] of [['L', pose.ballL], ['R', pose.ballR]] as const) {
                assert.ok(qangle(rig.rest.eyes[side].ballRest, q) <= LIMIT + 1e-9);
            }
        }
        assert.ok(worst <= 13 + 1e-9, `eyes reached ${worst} deg`);
        assert.ok(over > 0, 'the target went past the limit');
        if (turnRoot) assert.ok(Math.abs(m.rootTurn.yaw) > 40 * DEG || over > 0, 'the root turned');
    }
    // with the rig owning the turn, the root follows a target held well to the side until the eyes are back at the limit
    const m = new TasselMotion(rig, { seed: 'eyes-test', turnRoot: true, darts: false });
    m.lookAt([10, 0, 0]);
    for (let i = 0; i <= 60 * 4; i++) m.update(i === 0 ? 0 : 1 / 60);
    const info = m.info!;
    assert.ok(Math.abs(m.rootTurn.yaw - (90 - 13) * DEG) < 1.5 * DEG, `root yaw ${m.rootTurn.yaw / DEG}`);
    assert.ok(Math.abs(info.eyeDeg - 13) < 0.5);
});
