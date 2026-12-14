import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GearlingFlock } from '../../../src/companions/gearlings.mjs';
import { followState, terrainStep, terrainWaypoint } from '../../../src/companions/follow-path.mjs';
import { findRejoinSpot } from '../../../src/companions/visibility.mjs';
import { GEARLING_SETTINGS as settings } from '../../../src/companions/settings.mjs';
import { angleDelta, distanceH, STEP } from '../../../src/companions/math.mjs';
import { StubWorld } from '../src/stub-world.mjs';

function island(width) {
    const world = new StubWorld();
    world.staticGround = new Map();
    world.frames = new Map();
    if (width) world.addBox([-width, -1, 1.2], [width, 3, 1.35], { ground: false });
    return new GearlingFlock({ world, steps: 'skills', ladders: 'wait', starts: [[0, 0, 0]] });
}

function tick(flock, i, z, yaw = 0, speed = 0) {
    return flock.step({
        t: i * STEP, pos: [0, 0, z], yaw, vel: [0, 0, speed],
        grounded: true, jumping: false, carrying: false, onStairs: false,
    })[0];
}

test('a shifting slot inside the settling zone cannot wake the wheels or turn the body', () => {
    const flock = island();
    // A lone follower has a -35° slot. Aim it along the centreline.
    for (let i = 0; i < 300; i++) {
        const g = tick(flock, i, 1.6 + 0.02 * Math.sin(i * 0.42), 35, 0.06);
        assert.equal(g.state, 'wait');
        assert.equal(g.wheelTurn, 0);
        assert.equal(g.yaw, 35);
    }
});

test('wait, follow and catch-up have distinct entry and release distances', () => {
    let state = 'follow';
    for (const [gap, expected] of [
        [0.04, 'wait'], [0.09, 'wait'], [0.18, 'follow'], [0.09, 'follow'],
        [2.95, 'follow'], [3.05, 'catchup'], [2.95, 'catchup'], [2.1, 'follow'],
    ]) {
        state = followState(state, gap, settings);
        assert.equal(state, expected);
    }
});

test('go around a wall even when the child has left no trail through the opening', () => {
    const flock = island(1);
    let widest = 0, g;
    for (let i = 0; i < 300; i++) {
        const prev = g;
        g = tick(flock, i, 5);
        const [x, , z] = g.pos;
        widest = Math.max(widest, Math.abs(x));
        assert.ok(z <= 1.2 - 0.22 || z >= 1.35 + 0.22 || Math.abs(x) >= 1.22);
        if (prev) assert.ok(distanceH(prev.pos, g.pos) <= settings.maxSpeed * STEP + 1e-6);
        assert.ok(!g.teleported);
    }
    assert.ok(widest > 1.22 && g.pos[2] > 1.57);
    assert.ok(distanceH(g.pos, g.target) <= settings.arriveRadius);
    assert.equal(g.state, 'wait');
});

test('a search can leave the current footing when its cell centre lies on a wall', () => {
    const flock = island(1);
    const ground = flock.world.groundAt.bind(flock.world);
    flock.world.groundAt = (x, z, y) => {
        if (Math.abs(x - 0.1) < 1e-6 && Math.abs(z - 0.1) < 1e-6) return null;
        return ground(x, z, y);
    };
    let g;
    for (let i = 0; i < 300; i++) g = tick(flock, i, 5, 35);
    assert.ok(g.pos[2] > 1.57 && distanceH(g.pos, g.target) <= settings.arriveRadius);
});

test('an unreachable target leaves a quiet wait facing the child, with space before the wall', () => {
    const flock = island(20);
    let rest;
    for (let i = 0; i < 420; i++) {
        const g = tick(flock, i, 5);
        if (i < 150) continue;
        rest ??= g;
        assert.equal(g.state, 'wait');
        assert.ok(g.pos[2] < 1.2 - settings.capsuleRadius - 0.1);
        assert.equal(g.wheelTurn, rest.wheelTurn);
        assert.ok(Math.abs(angleDelta(g.yaw, rest.yaw)) < 0.01);
        assert.ok(Math.abs(g.yaw) < 5);
    }
});

test('a short turn across the yaw wrap slows down without overshooting', () => {
    const flock = island();
    tick(flock, 0, 5);
    const a = flock.agents[0];
    const heading = -170;
    const radians = heading * Math.PI / 180;
    const child = { pos: [0, 0, 5], vel: [0, 0, 0], yaw: 0 };
    a.yaw = 170;
    a.ownBefore = [0, 0, 0];
    a.proposed = [0.02 * Math.sin(radians), 0, 0.02 * Math.cos(radians)];
    let previous = 20;
    for (let i = 0; i < 20; i++) {
        const yaw = a.yaw;
        flock.turnForStep(a, child, STEP);
        const turn = angleDelta(yaw, a.yaw);
        assert.ok(turn > 0 && turn < previous);
        assert.ok(angleDelta(a.yaw, heading) >= 0);
        previous = turn;
    }
    assert.ok(angleDelta(a.yaw, heading) < 0.01);
});

test('a gradual turn at rest leaves the way clear on the first moving tick', () => {
    const flock = island();
    let g;
    for (let i = 0; i < 150; i++) g = tick(flock, i, 1.6, 35);
    for (let i = 1; i <= 70; i++) g = tick(flock, 149 + i, 1.6, 35 + 2 * i);
    g = tick(flock, 220, 1.575, 175, -1.5);
    const heading = Math.atan2(g.pos[0], g.pos[2] - 1.575) * 180 / Math.PI;
    assert.ok(distanceH(g.pos, [0, 0, 1.575]) >= settings.frontCheckRadius
        || Math.abs(angleDelta(heading, 175)) >= settings.frontHalfAngleDeg);
});

test('a running reversal clears the wheels before the boy finishes turning', () => {
    const flock = island();
    for (let i = 0; i < 150; i++) tick(flock, i, 1.6, 35);
    let z = 1.6;
    for (let i = 1; i <= 32; i++) {
        const speed = -Math.min(3.5, i * 0.3);
        const yaw = Math.min(180, 35 + i * 500 * STEP);
        z += speed * STEP;
        const g = tick(flock, 149 + i, z, yaw, speed);
        const heading = Math.atan2(g.pos[0], g.pos[2] - z) * 180 / Math.PI;
        assert.ok(distanceH(g.pos, [0, 0, z]) >= settings.frontCheckRadius
            || Math.abs(angleDelta(heading, yaw)) >= settings.frontHalfAngleDeg);
        assert.ok(!g.teleported);
    }
});

test('a wait at a blocked crossing ends when the child returns to reachable ground', () => {
    const flock = island(20);
    let g;
    for (let i = 0; i < 240; i++) g = tick(flock, i, 5);
    assert.equal(g.state, 'wait');
    const parked = g.pos;
    for (let i = 240; i < 480; i++) g = tick(flock, i, -1);
    assert.ok(distanceH(parked, g.pos) > 1);
    assert.equal(g.state, 'wait');
    assert.ok(distanceH(g.pos, g.target) <= settings.arriveRadius);
});

test('a drop twice the step limit leaves the wheels on the upper landing', () => {
    const flock = island();
    flock.world.baseHeight = (_x, z) => z < 1.2 ? 0 : -0.6;
    let parked;
    for (let i = 0; i < 300; i++) {
        const g = tick(flock, i, 5);
        assert.equal(g.pos[1], 0);
        assert.ok(g.pos[2] < 1.2);
        if (i < 150) continue;
        parked ??= g;
        assert.equal(g.state, 'wait');
        assert.equal(g.wheelTurn, parked.wheelTurn);
        assert.ok(Math.abs(angleDelta(g.yaw, parked.yaw)) < 0.01);
    }
});

test('the low sweep admits gate paving but keeps the wheels clear of a solid porch edge', () => {
    const world = new StubWorld();
    const box = world.addBox([-1, -0.05, 1], [1, 0.03, 2]);
    const body = { tag: 'wall', info: { part: 'bakery.yard_gate' } };
    world.world = { bodies: { [box.id]: body } };
    const step = () => terrainStep(world, [0, 0, 0.87], [0, 0, 0.95], settings);
    assert.ok(step());
    body.info.part = 'bakery.yard';
    assert.ok(step());
    body.info.part = 'porch';
    box.max[1] = 0.16;
    assert.equal(step(), null);
});

test('off-camera recovery skips a level centre if a wheel would land on a cliff', () => {
    const world = {
        staticGround: new Map(),
        groundAt: (x, z) => ({
            y: 0, normal: x > 0.2 && z < -1.9 ? [0.9, 0.44, 0] : [0, 1, 0],
        }),
        sphereClear: () => true,
    };
    const point = findRejoinSpot({
        world, child: [0, 0, 0], camera: { seen: () => false }, middle: { x: 0, z: 1 },
        radius: 0.35, bodyRadius: 0.22, reaches: [2], ways: 4, lift: 0.25,
        maxSlopeDeg: settings.maxSlopeDeg, maxDrop: settings.maxDrop,
    });
    assert.ok(point && Math.abs(point[0] - 2) < 1e-6);
});

test('a second row blocked by another Gearling requests a new path through the passage', () => {
    const flock = new GearlingFlock({ world: new StubWorld(), count: 10, steps: 'skills', ladders: 'wait' });
    const a = flock.agents[0];
    // All steering angles still enter the other body's footprint.
    for (const other of flock.agents) other.pos = [0, 0, 5];
    a.pos = [0, 0, 0];
    a.proposed = [0, 0, 0.05];
    const peer = flock.agents[1];
    peer.pos = [0, 0, a.body.separation + peer.body.separation + 0.005];
    const child = { pos: [0, 0, 4], yaw: 0, vel: [0, 0, 1] };
    flock.moveOnTerrain(a, child, 0.05);
    assert.deepEqual(a.proposed, a.pos);
    assert.equal(a.pathBlocked, true);
    peer.pos = [1, 0, 0];
    a.proposed = [0, 0, 0.05];
    flock.moveOnTerrain(a, child, 0.05);
    assert.equal(a.pathBlocked, false);
    assert.ok(a.proposed[2] > 0);
});

test('a short wheel move cannot bypass the slope limit on a steep bank', () => {
    const world = new StubWorld();
    const from = [0, 0, 0], to = [0, 0, 0.03];
    world.groundAt = (_x, z) => ({ y: -4 * z / 3, normal: [0, 0.6, -0.8] });
    assert.equal(terrainStep(world, from, to, settings, true), null);
    assert.ok(terrainStep(world, from, [0.03, 0, 0.002], settings, true));
    world.groundAt = () => ({ y: -0.015, normal: [0, Math.sqrt(0.75), -0.5] });
    assert.deepEqual(terrainStep(world, from, to, settings, true), [0, -0.015, 0.03]);
});

test('a hidden landing across a gap is unsuitable for rejoining the child', () => {
    const flock = island();
    const [a] = flock.agents;
    const child = { pos: [0, 0, 0], yaw: 0 };
    const camera = { seen: p => p[2] > -1.3 };
    a.pos = [0, 0, -10];
    a.outSince = 0;
    flock.now = 2;
    flock.world.baseHeight = (_x, z) => z > -1.1 && z < -0.5 ? -1 : 0;
    flock.perhapsRejoin(a, child, camera, camera.seen);
    assert.equal(a.teleported, false);
    flock.world.baseHeight = () => 0;
    flock.perhapsRejoin(a, child, camera, camera.seen);
    assert.equal(a.teleported, true);
});

test('a blocked follower stays on the upper landing even when the camera looks away', () => {
    const flock = island();
    flock.world.baseHeight = (_x, z) => z < 1.2 ? 0 : -0.6;
    const camera = { seen: () => false };
    const step = (i, z) => flock.step({
        t: i * STEP, pos: [0, z < 1.2 ? 0 : -0.6, z], yaw: 0, vel: [0, 0, 0],
        grounded: true, jumping: false, carrying: false, onStairs: false,
    }, { camera })[0];
    let g;
    for (let i = 0; i < 180; i++) {
        g = step(i, 10);
        assert.equal(g.teleported, false);
        assert.equal(g.pos[1], 0);
    }
    assert.equal(g.state, 'wait');
    const parked = g.pos;
    for (let i = 180; i < 420; i++) g = step(i, -1);
    assert.ok(distanceH(parked, g.pos) > 1);
    assert.ok(distanceH(g.pos, g.target) <= settings.arriveRadius);
});

test('a diagonal descent still leaves the outer wheels exposed on a steep bank', () => {
    const world = new StubWorld();
    // The ground falls 1.2 m per metre across the bank. Driving diagonally
    // reduces the drop along the axle centreline but leaves one side lower.
    world.groundAt = (_x, z) => ({ y: -1.2 * z, normal: [0, 1 / Math.sqrt(2.44), -1.2 / Math.sqrt(2.44)] });
    assert.equal(terrainStep(world, [0, 0, 0], [0.03, 0, 0.01], settings, true), null);
});

test('a Gearling with a resting slot still clears the front of a packed landing', () => {
    const flock = new GearlingFlock({ world: new StubWorld(), count: 10, steps: 'skills', ladders: 'wait' });
    for (const a of flock.agents) {
        a.pos = a.index ? [a.index, 0, -2] : [0.3, 0, 1.25];
        a.proposed = a.pos.slice();
        a.followState = 'wait';
        a.restGoal = a.pos;
    }
    const [a] = flock.agents;
    flock.now = 3;
    flock.separateTerrain({ pos: [0, 0, 0], yaw: 0 }, settings.maxSpeed * STEP);
    assert.ok(a.proposed[0] > a.pos[0] && a.proposed[2] < a.pos[2]);
});

test('the front wheels stop short of a deep drop on a level approach', () => {
    const flock = island();
    flock.world.baseHeight = (_x, z) => z < 1.2 ? 0 : -0.6;
    const [a] = flock.agents;
    a.plan = { direct: true, corners: [] };
    a.pos = [0, 0, 0.83];
    a.proposed = [0, 0, 0.88];
    const child = { pos: [0, -0.6, 4], yaw: 0, vel: [0, 0, 1] };
    flock.moveOnTerrain(a, child, 0.05);
    assert.deepEqual(a.proposed, a.pos);
    assert.equal(a.plan.wait, true);
    assert.deepEqual(a.look, child.pos);
});

test('a lone follower can use a narrow opening with full body clearance', () => {
    const flock = island();
    const [a] = flock.agents;
    flock.world.addBox([-20, -1, 1.2], [0.25, 3, 1.6], { ground: false });
    flock.world.addBox([0.75, -1, 1.2], [20, 3, 1.6], { ground: false });
    a.pathBlocked = true;
    const child = { pos: [0, 0, 4] };
    const waypoint = terrainWaypoint(flock.world, a, flock.trail, child, [0, 0, 3], 0);
    assert.ok(waypoint[0] > 0.2);
    assert.ok(a.plan.corners.at(-1)[2] > 1.6);
});

test('a partial route on the upper ledge does not restart a blocked follower', () => {
    const flock = island();
    const [a] = flock.agents;
    flock.world.baseHeight = (_x, z) => z < 1.2 ? 0 : -0.6;
    a.plan = { direct: true, corners: [], anchor: [0, -0.6, 4] };
    a.pos = [0, 0, 0.83];
    a.proposed = [0, 0, 0.88];
    const child = { pos: [0, -0.6, 4], yaw: 0, vel: [0, 0, 1] };
    flock.moveOnTerrain(a, child, 0.05);
    child.pos = [2, -0.6, 6];
    assert.deepEqual(terrainWaypoint(flock.world, a, flock.trail, child, [2, -0.6, 4], 2), a.pos);
    child.pos = [2, 0, 0];
    assert.notDeepEqual(terrainWaypoint(flock.world, a, flock.trail, child, [2, 0, 0], 3), a.pos);
});

test('a narrow ledge beside a drop leaves room for both treads before turning to wait', () => {
    const flock = island();
    // The centreline and the direction toward the boy are both supported.
    // Only the right wheels would leave the level approach.
    flock.world.baseHeight = (x, z) => x > 0.1 && z >= 1.2 ? -1.8 : 0;
    const [a] = flock.agents;
    a.plan = { direct: true, corners: [] };
    a.pos = [0, 0, 0.83];
    a.proposed = [0, 0, 0.88];
    const child = { pos: [-1, -0.6, 3], yaw: 0, vel: [0, 0, 1] };
    flock.moveOnTerrain(a, child, 0.05);
    assert.deepEqual(a.proposed, a.pos);
    assert.equal(a.plan.ledge, true);
    assert.deepEqual(a.look, child.pos);
});

test('a drop outside the tread and its clearance does not block a supported path', () => {
    const flock = island();
    const [a] = flock.agents;
    const edge = a.body.wheelTrack / 2 + a.body.collisionSkin + 0.02;
    flock.world.baseHeight = (x, z) => x > edge && z >= 1.2 ? -1.8 : 0;
    a.plan = { direct: true, corners: [] };
    a.pos = [0, 0, 0.83];
    a.proposed = [0, 0, 0.88];
    const child = { pos: [-1, -0.6, 3], yaw: 0, vel: [0, 0, 1] };
    flock.moveOnTerrain(a, child, 0.05);
    assert.ok(a.proposed[2] > a.pos[2]);
    assert.ok(!a.plan.wait);
});

test('two supported half steps down a cross slope are not a cliff under one tread', () => {
    const flock = island();
    const [a] = flock.agents;
    flock.world.baseHeight = (x, z) => -0.8 * Math.max(0, z - 0.88) - 0.25 * x;
    a.plan = { direct: true, corners: [] };
    a.pos = [0, 0, 0.83];
    a.proposed = [0, 0, 0.88];
    const child = { pos: [0, -0.6, 3], yaw: 0, vel: [0, 0, 1] };
    flock.moveOnTerrain(a, child, 0.05);
    assert.ok(a.proposed[2] > a.pos[2]);
    assert.ok(!a.plan.wait);
});
