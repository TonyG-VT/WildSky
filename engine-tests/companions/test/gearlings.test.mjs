import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GearlingFlock } from '../../../src/companions/gearlings.mjs';
import { STEP, dirOf, distanceH } from '../../../src/companions/math.mjs';
import { StubWorld } from '../src/stub-world.mjs';

export function poseAt(world, t, pos, vel = [0, 0, 0], yaw = 0, extra = {}) {
    return { t, pos, vel, yaw, grounded: true, onStairs: false, jumping: false, carrying: false, ...extra };
}

export function driveFlock(flock, world, script) {
    const log = [];
    let previous = [0, 0, 0];
    const lastFrame = script.at(-1).frame + script.at(-1).frames - 1;
    for (let frame = 0; frame <= lastFrame; frame++) {
        const t = frame * STEP;
        const item = script.find((s) => frame >= s.frame && frame < s.frame + s.frames) ?? script.at(-1);
        const speed = item.speed ?? 0;
        const yaw = item.yaw ?? previous.yaw ?? 0;
        const direction = dirOf(yaw);
        const pos = frame === 0 ? [0, 0, 0] : [previous[0] + direction[0] * speed * STEP, 0, previous[2] + direction[2] * speed * STEP];
        pos[1] = world.groundAt(pos[0], pos[2], previous[1])?.y ?? previous[1];
        const vel = frame === 0 ? [0, 0, 0] : pos.map((v, k) => (v - previous[k]) / STEP);
        const child = poseAt(world, t, pos, vel, yaw, item.extra);
        const outputs = flock.step(child, item.context ?? {});
        log.push({ t, child, gearlings: outputs });
        previous = pos;
    }
    return log;
}

const basicScript = [
    { frame: 0, frames: 120, speed: 0, yaw: 0 },
    { frame: 120, frames: 180, speed: 2.8, yaw: 0 },
    { frame: 300, frames: 90, speed: 2.8, yaw: 60 },
    { frame: 390, frames: 240, speed: 0, yaw: 60 },
];

test('zero, one, three and ten independent Gearlings follow at a fixed step', () => {
    for (const count of [0, 1, 3, 10]) {
        const world = new StubWorld();
        const flock = new GearlingFlock({ world, count, seed: 'basic', steps: 'ramp', ladders: 'wait' });
        const log = driveFlock(flock, world, basicScript);
        assert.equal(log.at(-1).gearlings.length, count);
        for (const frame of log) for (const g of frame.gearlings) {
            assert.ok(g.pos.every(Number.isFinite));
            assert.ok(g.reactionS >= 0.15 && g.reactionS <= 0.45);
            assert.ok(Math.abs(g.wheelSpeed * 0.11 - g.groundSpeed * 0.11) < 1e-8);
            assert.ok(distanceH(g.pos, frame.child.pos) >= 0.7 - 1e-6);
        }
        for (const frame of log) for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) {
            assert.ok(distanceH(frame.gearlings[i].pos, frame.gearlings[j].pos) >= 0.5 - 1e-6, `crowd ${i}/${j} at ${frame.t}`);
        }
        if (count) {
            assert.ok(log.at(-1).gearlings.every((g) => distanceH(g.pos, g.target) < 0.5));
            assert.ok(new Set(log.at(-1).gearlings.map((g) => g.reactionS)).size > 1 || count === 1);
        }
    }
});

test('a follow spot never projects across a cliff below the delayed child', () => {
    const world = new StubWorld();
    world.addBox([-3, -1, 2], [3, 0.534, 6]);
    const flock = new GearlingFlock({ world, count: 1, seed: 'cliff-spot', steps: 'ramp', ladders: 'wait' });
    const child = poseAt(world, 0, [0, 0.534, 2.1], [0, 0, 0], 0);
    flock.initialise(child);
    for (let i = 0; i < 6; i++) {
        const goal = flock.goalFor(flock.agents[0], child, {});
        assert.ok(goal.point[1] >= child.pos[1] - flock.settings.maxDrop,
            `spot drops ${child.pos[1] - goal.point[1]} m: ${goal.point}`);
        assert.ok(goal.point[2] >= 2);
        assert.ok(distanceH(goal.point, child.pos) >= 0.7, 'fallback cannot aim inside the child');
    }
});

test('a crossed trail keeps progress on the later pass', () => {
    const world = new StubWorld();
    const flock = new GearlingFlock({ world, count: 1, seed: 'crossed-trail', steps: 'ramp', ladders: 'wait' });
    flock.initialise(poseAt(world, 0, [0, 0, 0]));
    flock.trail.spacing = 0;
    let t = 0;
    const at = [0, 0, 0];
    for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        for (let i = 1; i <= 80; i++) {
            at[0] += x * 0.05; at[2] += z * 0.05;
            flock.trail.note({ t: t += STEP, pos: at, yaw: 0 });
        }
    }
    const agent = flock.agents[0];
    agent.pos = [0, 0, 2];
    agent.trailIndex = flock.trail.points.length - 1;
    const point = flock.trailPoint(agent);
    assert.ok(point, 'a later-pass recovery point must exist');
    assert.ok(point[0] >= 0.7 && Math.abs(point[2]) < 1e-8, `returned to the first pass: ${point}`);
});

test('an airborne child does not remove the follow spots on the ground', () => {
    const world = new StubWorld();
    const flock = new GearlingFlock({ world, count: 1, seed: 'airborne-spots', steps: 'ramp', ladders: 'wait' });
    const agent = flock.agents[0];
    flock.initialise(poseAt(world, 0, [0, 0, 0]));
    const child = poseAt(world, 1, [0, 0.8, 0], [0, 0, 1.2], 0, { grounded: false, jumping: true });
    const goal = flock.goalFor(agent, child, {});
    assert.equal(goal.point[1], 0);
    assert.ok(distanceH(goal.point, child.pos) >= 0.7);
});
