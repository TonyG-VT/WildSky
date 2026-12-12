import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GearlingFlock } from '../../../src/companions/gearlings.mjs';
import { STEP, angleDelta, distanceH, headingOf } from '../../../src/companions/math.mjs';
import { StubWorld } from '../src/stub-world.mjs';

function flatIsland() {
    const world = new StubWorld();
    // Same static-ground path as the morning visit, without a GPU or island mesh.
    world.staticGround = new Map();
    world.frames = new Map();
    return world;
}

function childAt(i, z, speed) {
    return {
        t: i * STEP, pos: [0, 0, z], vel: [0, 0, speed], yaw: 0,
        grounded: true, onStairs: false, jumping: false, carrying: false,
    };
}

for (const steps of ['skills', 'ramp']) test(`${steps}: turn on the spot before driving back to a slot`, () => {
    const flock = new GearlingFlock({
        world: flatIsland(), steps, ladders: 'wait', starts: [[0, 0, -0.95]],
    });
    const [start] = flock.step(childAt(0, 0, 0));
    let previous = start;
    let turned = false;
    for (let i = 1; i <= 60; i++) {
        const [g] = flock.step(childAt(i, 0, 0));
        const turn = Math.abs(angleDelta(previous.yaw, g.yaw));
        assert.ok(turn <= 20 + 1e-6, `yaw snapped by ${turn}°`);
        if (distanceH(start.pos, g.pos) < 1e-6) {
            assert.equal(g.wheelTurn, 0);
            turned ||= turn > 0;
        } else {
            assert.ok(turned, 'rolled before turning');
            const heading = headingOf(g.pos[0] - start.pos[0], g.pos[2] - start.pos[2]);
            assert.ok(Math.abs(angleDelta(g.yaw, heading)) < 90);
        }
        previous = g;
    }
    assert.ok(distanceH(previous.pos, start.pos) > 0.35, 'never left the pivot');
    assert.ok(distanceH(previous.pos, previous.target) < 0.1, 'missed the slot');
});

// Like the guide film: the child backs up without turning, through the
// followers' slots. Measure the real step, independently of clip and speed.
for (const count of [3, 10]) test(`backing through ${count} followers does not send them driving backwards`, () => {
    const flock = new GearlingFlock({ world: flatIsland(), count, seed: '41', steps: 'skills', ladders: 'wait' });
    const bad = Array(count).fill(0);
    let previous, z = 0;
    for (let i = 0; i < 432; i++) {
        const speed = i < 132 ? 1.8 : i < 180 ? 0 : i < 360 ? -1.8 : 0;
        z += speed * STEP;
        const child = childAt(i, z, speed);
        const row = flock.step(child);
        if (previous) row.forEach((g, j) => {
            const start = previous[j].pos;
            const heading = headingOf(g.pos[0] - start[0], g.pos[2] - start[2]);
            const error = Math.abs(angleDelta(g.yaw, heading));
            const moving = distanceH(g.pos, start) > 0.4 * STEP;
            bad[j] = moving && error > 30 ? bad[j] + 1 : 0;
            assert.ok(bad[j] * STEP <= 0.2, `${g.id} still ${error.toFixed(1)}° off at ${child.t}s`);
            assert.ok(distanceH(g.pos, child.pos) >= 0.7 - 1e-6, `${g.id} too close to the child at ${child.t}s`);
            assert.ok(!g.teleported);
        });
        previous = row;
    }
});
