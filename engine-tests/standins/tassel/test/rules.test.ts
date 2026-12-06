// The rules come from the file's own extras, a missing key throws, the nodes agree with the extras, and the seeded
// generator is the studio's, number for number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readRules, makeRig } from '../../../../src/actors/tassel/core/rules.ts';
import { createRng, hash32 } from '../../../../src/actors/tassel/core/rng.ts';
import { angleBetween, DEG, distance } from '../../../../src/actors/tassel/core/vec.ts';
import { readGlb, restPoseOf } from '../node/glb.ts';

const glb = readGlb();

test('every number the runtime uses is read from the root extras', () => {
    const r = readRules(glb.rootExtras);
    assert.equal(r.point.bendJoints, 15);
    assert.equal(r.point.sideZoneDeg, 5);
    assert.ok(Math.abs(r.point.defaultSide[0] - 1) < 1e-12 && Math.abs(r.point.defaultSide[1]) < 1e-12 && Math.abs(r.point.defaultSide[2]) < 1e-12);
    assert.deepEqual(r.point.pitchYawOrderDeg, [45, 90]);
    assert.equal(r.point.pitchFirstShare, 0.5);
    assert.deepEqual(r.point.poleDeg, [60, 80]);
    assert.equal(r.point.swingS, 0.6);
    assert.equal(r.point.arrivalK, 0.624);
    assert.deepEqual(r.point.overshoot, [0.08, 5, 13]);
    assert.equal(r.point.endDirErrMaxDeg, 20);
    assert.equal(r.point.goalOffViewAxisMinDeg, 30);
    assert.equal(r.stream.airFollowS, 0.5);
    assert.equal(r.stream.poseFollowS, 0.5);
    assert.equal(r.stream.waveHz, 0.5);
    assert.equal(r.stream.swishHz, 2.5);
    assert.equal(r.stream.swishScale, 2);
    assert.equal(r.stream.airSideZoneDeg, 15);
    assert.equal(r.eyes.lookLimitDeg, 13);
    assert.equal(r.eyes.blinkClosedDeg, 125);
    assert.equal(r.names.tailJoints.length, 20);
    assert.equal(r.names.eyes.L.ball, 'eye.L.ball');
    // the arrival ease's k is swing_s a c, as the extras say
    assert.ok(Math.abs(r.point.arrivalK - r.point.swingS * r.point.overshoot[0] * r.point.overshoot[2]) < 1e-12);
});

test('a missing key throws, naming it', () => {
    const copy = JSON.parse(JSON.stringify(glb.rootExtras)) as { tail: { point: Record<string, unknown> } };
    delete copy.tail.point['swing_s'];
    assert.throws(() => readRules(copy), /tail\.point\.swing_s/);
    const copy2 = JSON.parse(JSON.stringify(glb.rootExtras)) as { eyes: Record<string, unknown> };
    delete copy2.eyes['blink'];
    assert.throws(() => readRules(copy2), /eyes\.blink/);
    assert.throws(() => readRules({}), /no extras/);
});

test("the nodes' rest pose agrees with the extras (direction, mouth), and a mismatch throws", () => {
    const rules = readRules(glb.rootExtras);
    const rest = restPoseOf(glb);
    const rig = makeRig(rules, rest);
    assert.ok(angleBetween(rig.d0, rules.extrasRestDirection) / DEG < 0.001);
    assert.ok(distance(rig.mouth, rules.extrasMouthPosition) < 1e-5);
    assert.equal(rig.defaultSideSign, 1);
    // the eyes' midpoint is on the face's middle line
    assert.ok(Math.abs(rig.eyeMid[0]) < 1e-9);
    const moved = { ...rest, tail01T: [0, 0.03, 0] as const };
    assert.throws(() => makeRig(rules, moved), /mouth_position/);
});

test("the generator is the studio's (game-mechanics rng.mjs), number for number", () => {
    const pin = (seed: string | number, want: number[]) => {
        const r = createRng(seed);
        assert.deepEqual(want.map(() => r.u32()), want);
    };
    pin('tassel', [2779971448, 1975535091, 3844945492, 2594801267, 4040696833]);
    pin(7, [1761316523, 3234815941, 594299276, 586416124, 1323567074]);
    pin('7', [1761316523, 3234815941, 594299276, 586416124, 1323567074]);
    const fork = createRng('tassel').fork('tassel/eyes/blinks');
    assert.deepEqual([fork.u32(), fork.u32(), fork.u32()], [219949641, 1321959372, 553308439]);
    assert.equal(typeof hash32('x'), 'number');
});

test('the engine-free core imports no engine and reads no clock, no page and no chance', () => {
    const dir = new URL('../../../../src/actors/tassel/core/', import.meta.url).pathname;
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
    assert.ok(files.length >= 9);
    let imports = 0;
    for (const f of files) {
        const src = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        for (const banned of ['playcanvas', 'Math.random', 'Date', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'performance', 'window', 'document', 'globalThis', 'process', 'require(', 'import(', 'fetch', 'eval(']) {
            assert.ok(!src.includes(banned), `${f} uses ${banned}`);
        }
        for (const m of src.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
            imports++;
            assert.match(m[1]!, /^\.\/[a-z-]+\.ts$/, `${f} imports ${m[1]}`);
        }
    }
    // the scan saw imports (a broken pattern can't pass by finding nothing)
    assert.ok(imports > files.length - 3, `only ${imports} imports seen`);
});
