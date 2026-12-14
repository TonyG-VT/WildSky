import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TasselFlight } from '../../../src/companions/tassel.mjs';
import { STEP, dirOf, distance, distanceH, dot, unitH, viewProjection } from '../../../src/companions/math.mjs';
import { visibilityOf } from '../../../src/companions/visibility.mjs';
import { StubWorld } from '../src/stub-world.mjs';

function childAt(t, pos, vel, yaw = 0, extra = {}) {
    return { t, pos, vel, yaw, grounded: !extra.jumping, onStairs: false, jumping: false, carrying: false, ...extra };
}

function run(flight, seconds, driver) {
    const log = [];
    let previous = [0, 0, 0];
    for (let frame = 0; frame <= Math.round(seconds * 60); frame++) {
        const t = frame * STEP;
        const command = driver?.(frame, previous) ?? {};
        const yaw = command.yaw ?? 0, speed = command.speed ?? 0;
        const d = dirOf(yaw);
        let pos = frame === 0 ? [0, 0, 0] : [previous[0] + d[0] * speed * STEP, previous[1] + (command.rise ?? 0), previous[2] + d[2] * speed * STEP];
        if (command.pos) pos = command.pos.slice();
        const vel = frame === 0 ? [0, 0, 0] : pos.map((v, k) => (v - previous[k]) / STEP);
        const child = childAt(t, pos, vel, yaw, command.extra);
        if (command.call) command.call(flight);
        const tassel = flight.step(child, command.nextPlace ?? null, command.context ?? {});
        log.push({ t, child, tassel });
        previous = pos;
    }
    return log;
}

test('Tassel starts beside the head, follows under its own speed cap, and filters jumps', () => {
    const world = new StubWorld();
    const flight = new TasselFlight({ world, settings: { perchEnabled: false } });
    const log = run(flight, 7, (frame) => ({
        speed: frame >= 120 && frame < 300 ? 3.5 : 0,
        extra: frame >= 330 && frame < 378 ? { jumping: true, grounded: false } : {},
        rise: frame >= 330 && frame < 354 ? 0.8 / 24 : frame >= 354 && frame < 378 ? -0.8 / 24 : 0,
    }));
    assert.ok(distance(log[0].tassel.pos, [-0.45, 1.55, -0.22]) < 1e-9);
    assert.ok(Math.max(...log.map((f) => f.tassel.speed)) <= 4.55 + 1e-8);
    assert.ok(log.some((f) => f.tassel.speed > 1));
    const jump = log.filter((f) => f.t >= 5.5 && f.t <= 6.3);
    assert.ok(Math.max(...jump.map((f) => f.tassel.pos[1])) - Math.min(...jump.map((f) => f.tassel.pos[1])) < 0.5);
    assert.ok(log.at(-1).tassel.tail.tip.every(Number.isFinite));
});

test('Tassel catches up beside the child when a wall brings the camera close', () => {
    const flight = new TasselFlight({ world: new StubWorld(), settings: { perchEnabled: false } });
    let visible = 0;
    for (let i = 0; i < 240; i++) {
        const z = i * STEP * 1.8;
        const child = childAt(i * STEP, [0, 0, z], [0, 0, 1.8]);
        const reach = Math.max(1.2, 3.5 - Math.max(0, i - 60) * 0.06);
        const camera = { pos: [0, 1.5, z - reach], look: [0, 0.85, z] };
        const pose = flight.step(child, null, { camera });
        assert.ok(pose.speed <= 4.55 + 1e-8);
        if (i >= 120 && visibilityOf({ viewProj: viewProjection(camera) })(pose.pos, 0.15)) visible++;
    }
    assert.ok(visible >= 108, `Tassel in view on ${visible}/120 close frames`);
});

test('a remote collision sweep cannot move a clear initial hover', () => {
    const world = new StubWorld();
    world.sweepSphere = (from) => from.every((value) => value === 0)
        ? { hit: true, fraction: 0.5, normal: [0, 1, 0] }
        : { hit: false, fraction: 1 };
    const flight = new TasselFlight({ world, settings: { perchEnabled: false } });
    const output = flight.step(childAt(0, [10, 2, -4], [0, 0, 0], 20), null, {});
    assert.deepEqual(output.pos, output.hover);
    assert.notDeepEqual(output.pos, [0, 0, 0]);
});

test('a blocked initial hover uses the free shoulder without flying from the origin', () => {
    const world = new StubWorld();
    world.addWall([9.4, 0, -4.4], [9.7, 4, -4]);
    const flight = new TasselFlight({ world, settings: { perchEnabled: false } });
    const out = flight.step(childAt(0, [10, 2, -4], [0, 0, 0]));
    assert.ok(distance(out.pos, [10.45, 3.55, -4.22]) < 1e-8);
    assert.ok(world.sphereClear(out.pos, flight.settings.radius));
    assert.deepEqual(out.pos, out.hover);
});

test('a beam above a clear flight path is not a floor', () => {
    const world = new StubWorld();
    world.addBox([-1, 1.9, -1], [1, 2.1, 1]);
    const flight = new TasselFlight({ world, settings: { perchEnabled: false } });
    const child = childAt(0, [0, 0, 0], [0, 0, 0]);
    const hover = [-0.45, 1.55, -0.22];
    assert.deepEqual(flight.sanitise(hover, child, {}), hover);
    assert.equal(flight.sanitise([-0.45, 2.2, -0.22], child, {})[1], 2.1 + flight.settings.groundClearance);
});

test('a distant destination caps the lead point along the route to the next place', () => {
    const world = new StubWorld();
    const flight = new TasselFlight({ world, settings: { perchEnabled: false } });
    const child = childAt(1, [0, 0, 0], [0, 0, 1]);
    const point = flight.leadSpot(child, { pos: [18, 10, 24] });
    assert.ok(Math.abs(distanceH(child.pos, point) - flight.settings.leadDistance) < 1e-8);
    assert.ok(point[1] < 2);
    assert.ok(dot(unitH(point), [0.6, 0, 0.8]) > 0.999);
});

test('Tassel levels out before banking into a sharp reversal in either direction', () => {
    for (const side of [-1, 1]) {
        const flight = new TasselFlight({ world: new StubWorld(), settings: { perchEnabled: false } });
        const child = childAt(0, [0, 0, 0], [0, 0, 0]);
        // Hold the gaze forward so only the lateral acceleration changes.
        flight.lookAt([0, 0, 4]);
        const steer = (lateralSpeed) => {
            flight.velocity = [side * lateralSpeed, 0, 2];
            flight.orient(child, null, STEP);
            return side * flight.bank;
        };
        let lean = 0;
        for (let i = 0; i <= 15; i++) lean = steer(i * 0.1);
        assert.ok(lean > 20);
        assert.ok(steer(1.35) <= 0, 'still leaning into the previous turn');
        assert.ok(steer(1.2) < -5, 'new turn should have a visible bank');
    }
});

test('Tassel leads to the next place ahead of the child and returns when the child walks away', () => {
    const world = new StubWorld();
    const flight = new TasselFlight({ world, settings: { perchEnabled: false } });
    const nextPlace = { id: 'mound', label: 'Spring mound', pos: [0, 0, 14], radius: 0.5 };
    const log = run(flight, 11, (frame) => ({
        nextPlace,
        speed: frame < 60 ? 0 : frame < 300 ? 2.8 : frame < 480 ? 2.2 : 0,
        yaw: frame < 300 ? 0 : 180,
    }));
    const arrivalIndex = log.findIndex((f) => distanceH(f.tassel.pos, nextPlace.pos) <= 1);
    assert.ok(arrivalIndex >= 0, 'Tassel got within 1 m');
    const arrival = log[arrivalIndex];
    assert.ok(distanceH(arrival.child.pos, nextPlace.pos) > 1, 'Tassel arrived first');
    assert.ok(dot(unitH(arrival.tassel.vel), [0, 0, 1]) >= -0.2 || arrival.tassel.guide === 'lead');
    const returned = log.filter((f) => f.t >= 5.35 && f.t < 8 && f.tassel.guide !== 'lead').sort((a, b) => distance(a.tassel.pos, a.tassel.hover) - distance(b.tassel.pos, b.tassel.hover))[0].tassel;
    assert.ok(returned.guide === 'return' || returned.guide === 'follow');
    assert.ok(distance(returned.pos, returned.hover) < 0.2, `return error ${distance(returned.pos, returned.hover)}`);
    assert.equal(log.at(-1).tassel.guide, 'lead', 'standing still resumes leading');
    for (const frame of log) {
        const face = [frame.child.pos[0], frame.child.pos[1] + 1.25, frame.child.pos[2]];
        if (Math.abs(frame.tassel.pos[1] - face[1]) <= 0.5) assert.ok(distanceH(frame.tassel.pos, face) >= 0.42 - 1e-6);
    }
});

test('Tassel flies around a solid without a ball contact or an on-screen jump', () => {
    const world = new StubWorld();
    world.addWall([-2, 0, 3], [2, 2.4, 3.3]);
    const flight = new TasselFlight({ world, settings: { perchEnabled: false } });
    flight.step(childAt(0, [0, 0, 0], [0, 0, 0]), null, {});
    flight.showTheWay([0, 1.55, 6]);
    let previous = flight.position.slice();
    const positions = [];
    for (let frame = 1; frame <= 480; frame++) {
        const child = childAt(frame * STEP, [0, 0, 0], [0, 0, 0]);
        const out = flight.step(child, null, {});
        assert.equal(world.sphereClear(out.pos, 0.08), true, `inside at ${out.pos}`);
        assert.equal(world.sweepSphere(previous, out.pos, 0.08).hit, false, `swept through at ${out.pos}`);
        assert.ok(distance(previous, out.pos) <= 4.55 * STEP * 1.2);
        positions.push(out.pos);
        previous = out.pos;
    }
    assert.ok(Math.max(...positions.map((p) => p[1])) > 2.32, 'rose over the wall');
    assert.ok(flight.lastOutput.pos.every(Number.isFinite));
});

test('showTheWay and dartToward arrive, hold, and come back; tail pointing and lookAt are independent', () => {
    const world = new StubWorld();
    const flight = new TasselFlight({ world, settings: { perchEnabled: false } });
    run(flight, 1, null);
    flight.showTheWay([3, 1.55, 0]);
    assert.equal(flight.tailPoint[0], 3);
    let reached = false, minError = Infinity;
    for (let frame = 61; frame <= 600; frame++) {
        const out = flight.step(childAt(frame * STEP, [0, 0, 0], [0, 0, 0]), null, {});
        if (out.errand) minError = Math.min(minError, distance(out.pos, out.errand.target));
        reached ||= out.errand?.reached ?? false;
    }
    assert.equal(reached, true);
    assert.ok(minError <= 0.08 + 1e-6);
    assert.ok(distance(flight.position, flight.lastOutput.hover) < 0.15);
    flight.lookAt([0, 1.25, 0]);
    flight.dartToward([2, 1.55, 0]);
    flight.pointTail([1, 1, 1]);
    const out = flight.step(childAt(601 * STEP, [0, 0, 0], [0, 0, 0]), null, {});
    assert.equal(out.errand.kind, 'dartToward');
    assert.deepEqual(out.pointTail, [1, 1, 1]);
    assert.deepEqual(out.lookAt, [0, 1.25, 0]);
});

test('perching is switchable, off by default, and takeoff follows a one-metre child move', () => {
    for (const enabled of [false, true]) {
        const world = new StubWorld();
        const flight = new TasselFlight({ world, settings: { perchEnabled: enabled } });
        const perches = [{ id: 'post', pos: [0.8, 1.2, 0] }];
        const log = run(flight, 8.5, (frame) => ({ speed: frame >= 420 ? 1 : 0, context: { perches } }));
        const perched = log.some((f) => f.tassel.perched);
        assert.equal(perched, enabled);
        if (enabled) {
            assert.ok(log.at(-1).tassel.speed > 0.05);
            assert.equal(log.at(-1).tassel.perched, false);
        }
    }
});
