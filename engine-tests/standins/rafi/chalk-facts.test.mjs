// Node tests for src/actors/rafi/chalk-facts.ts (no engine, no browser):
//   node --test engine-tests/standins/rafi/chalk-facts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { chalkFacts, heldAt, strokeAt, fromBlenderAxes } from '../../../src/actors/rafi/chalk-facts.ts';

// chalk_mark's extras as the game file of 2026-11-05 carries them (art/3d/characters/README.md)
const MARK = {
    chalk_touch_s: [1.4333], chalk_lift_s: [1.9], chalk_show_s: 0.7, chalk_hide_s: 3.0,
    chalk_pinch_s: [0.4333, 0.8333, 3.0333, 3.5333], chalk_tray_s: [0.6, 0.9, 3.0, 3.2667],
    chalk_tray_m: [0.2409, 0.0025, 0.626], chalk_seconds: 4.0, chalk_board_anchor_m: [0.2909, 0.0625, 0.8]
};

test('a place in Blender axes (forward, left, up) becomes glTF (forward, up, -left)', () => {
    assert.deepEqual(fromBlenderAxes([0.2909, 0.0625, 0.8]), [0.2909, 0.8, -0.0625]);
    assert.deepEqual(fromBlenderAxes([1, 0, 2]), [1, 2, 0]);
});

test("chalk_mark's extras read as written", () => {
    const f = chalkFacts(MARK);
    assert.equal(f.seconds, 4.0);
    assert.equal(f.showS, 0.7);
    assert.equal(f.hideS, 3.0);
    assert.deepEqual(f.touchS, [1.4333]);
    assert.deepEqual(f.liftS, [1.9]);
    assert.deepEqual(f.trayM, [0.2409, 0.626, -0.0025]);
});

test('the stick is in the hand from show to hide, in the tray before and after', () => {
    const f = chalkFacts(MARK);
    assert.equal(heldAt(f, 0), false);
    assert.equal(heldAt(f, 0.69), false);
    assert.equal(heldAt(f, 0.7), true);
    assert.equal(heldAt(f, 2.999), true);
    assert.equal(heldAt(f, 3.0), false);
    assert.equal(heldAt(f, 4.0), false);
});

test('a clip that never changes hands holds the stick all the way', () => {
    const f = chalkFacts({ chalk_seconds: 1.0, chalk_touch_s: [0.3], chalk_lift_s: [0.6] });
    assert.equal(f.showS, undefined);
    assert.equal(f.hideS, undefined);
    assert.equal(heldAt(f, 0), true);
    assert.equal(heldAt(f, 1.0), true);
});

test('a clip that only takes the stick, or only puts it back', () => {
    const take = chalkFacts({ chalk_seconds: 1.5, chalk_show_s: 0.7 });
    assert.equal(heldAt(take, 0.5), false);
    assert.equal(heldAt(take, 1.5), true);
    const put = chalkFacts({ chalk_seconds: 1.5, chalk_hide_s: 0.9 });
    assert.equal(heldAt(put, 0), true);
    assert.equal(heldAt(put, 0.9), false);
});

test('the stroke under the chalk, and how far through it', () => {
    const f = chalkFacts(MARK);
    assert.equal(strokeAt(f, 1.0), null);
    assert.deepEqual(strokeAt(f, 1.4333), { stroke: 0, share: 0 });
    assert.equal(strokeAt(f, 1.9).share, 1);
    assert.ok(Math.abs(strokeAt(f, 1.66665).share - 0.5) < 1e-9);
    assert.equal(strokeAt(f, 1.91), null);
    const two = chalkFacts({ chalk_seconds: 5, chalk_touch_s: [1.0, 3.0], chalk_lift_s: [2.0, 3.5] });
    assert.equal(strokeAt(two, 3.25).stroke, 1);
    assert.equal(strokeAt(two, 2.5), null);
});

test('extras that are not a chalk clip, or are broken, throw at load', () => {
    assert.throws(() => chalkFacts({}), /chalk_seconds/);
    assert.throws(() => chalkFacts({ chalk_seconds: 4, chalk_touch_s: [1], chalk_lift_s: [] }), /differ in length/);
    assert.throws(() => chalkFacts({ chalk_seconds: 4, chalk_touch_s: [2], chalk_lift_s: [1] }), /lifts before/);
    assert.throws(() => chalkFacts({ chalk_seconds: 4, chalk_show_s: 3, chalk_hide_s: 1 }), /hides before/);
    assert.throws(() => chalkFacts({ chalk_seconds: 4, chalk_tray_m: [1, 2] }), /three numbers/);
    assert.throws(() => chalkFacts({ chalk_seconds: 'four' }), /not a number/);
});
