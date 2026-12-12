import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qRot, qYaw, qYawPitchRoll, viewProjection, distance } from '../../../src/companions/math.mjs';
import { gearlingOptions, tasselOptions, MAX_GEARLINGS } from '../../../src/companions/settings.mjs';
import { validateNextPlace } from '../../../src/companions/types.mjs';
import { StubWorld } from '../src/stub-world.mjs';
import { AmmoCompanionWorld } from '../../../src/companions/ammo-adapter.mjs';
import { CompanionCollisionWorld } from '../../../src/companions/char-mask.mjs';
import { visibilityOf } from '../../../src/companions/visibility.mjs';
import { loadAmmo } from '../../movement/src/load-ammo-node.mjs';
import { AmmoWorld } from '../../movement/src/ammo-world.mjs';

test('math rotations and camera visibility use the movement kit axes', () => {
    const p = qRot(qYaw(90), [0, 0, 1]);
    assert.ok(distance(p, [1, 0, 0]) < 1e-12);
    assert.ok(distance(qRot(qYawPitchRoll(0, 0, 0), [1, 2, 3]), [1, 2, 3]) < 1e-12);
    const viewProj = viewProjection({ pos: [0, 2, -3], look: [0, 1, 0] });
    const seen = visibilityOf({ viewProj });
    assert.equal(seen([0, 1, 0], 0.1), true);
    assert.equal(seen([0, 1, -8], 0.1), false);
});

test('open choices are explicit, perching stays off, and the local NextPlace shape is checked', () => {
    assert.throws(() => gearlingOptions(), /steps/);
    assert.throws(() => gearlingOptions({ steps: 'ramp' }), /ladders/);
    assert.equal(gearlingOptions({ steps: 'ramp', ladders: 'wait' }).steps, 'ramp');
    assert.equal(gearlingOptions({ steps: 'skills', ladders: 'hoist' }).ladders, 'hoist');
    assert.throws(() => tasselOptions(), /perchEnabled/);
    assert.equal(tasselOptions({ perchEnabled: false }).perchEnabled, false);
    assert.equal(MAX_GEARLINGS, 10);
    const next = { id: 'mound', label: 'Spring mound', pos: [1, 2, 3], radius: 1 };
    assert.equal(validateNextPlace(next), next);
    assert.equal(validateNextPlace(null), null);
    assert.throws(() => validateNextPlace({ ...next, radius: 0 }), /radius/);
});

test('stub world answers ground, capsule, sphere, ray, step and side-ramp queries', () => {
    const world = new StubWorld();
    const flight = world.addStepFlight({ risers: [0.08, 0.196, 0.258] });
    assert.ok(Math.abs(world.groundAt(0, 2.2).y - 0.08) < 1e-9);
    assert.ok(Math.abs(world.groundAt(0, flight.zEnd + 0.1).y - flight.top) < 1e-9);
    const route = world.rampPath([0, 0, 0], [0, flight.top, flight.zEnd + 1]);
    assert.equal(route.length, 3);
    assert.ok(route[0][0] > 1);
    const wall = world.addWall([-1, 0, 5], [1, 2, 5.2]);
    const hit = world.sweepSphere([0, 1, 4], [0, 1, 6], 0.08);
    assert.equal(hit.hit, true);
    assert.equal(hit.id, wall.id);
    assert.equal(world.sphereClear([0, 1, 5.1], 0.08), false);
    assert.equal(world.ray([0, 3, 4], [0, 3, 6]).hit, false);
});

test('Ammo adapter uses foot-relative ground rays and the kit collision queries', async () => {
    const Ammo = await loadAmmo();
    const raw = new AmmoWorld(Ammo);
    raw.add(raw.box([1, 0.25, 1]), { pos: [0, -0.25, 0] });
    const world = new AmmoCompanionWorld(raw);
    const ground = world.groundAt(0, 0, 0);
    assert.ok(Math.abs(ground.y) < 1e-6);
    assert.equal(ground.frame, null);
    assert.equal(world.sweepSphere([0, 1, 0], [0, -1, 0], 0.08).hit, true);
    assert.equal(world.sweepCapsule([0, 0.3, 0], [0, -0.1, 0], 0.2, 0.5).hit, true);
    assert.equal(typeof world.world.contacts, 'function');
    assert.equal(typeof world.world.depth, 'function');
    assert.equal(world.world.sphereShape(0.08), raw.sphereShape(0.08));
    assert.equal(world.sphereClear([0, 2, 0], 0.08), true);
    assert.equal(world.sphereClear([0, 0, 0], 0.08), false);
});

test('a steep stair contact uses only a reachable top on the same collider', () => {
    let groundId = 2;
    let groundY = 0.146;
    const raw = {
        sweepCapsule: () => ({ hit: true, id: 2, point: [0, 0.146, 0], normal: [0, 0.4576, 0] }),
        ray: () => ({ hit: true, id: groundId, point: [0, groundY, 0], normal: [0, 1, 0] }),
    };
    const world = new CompanionCollisionWorld(raw, { mask: 63 });
    const from = [0, 0.2, 0];
    const adapted = world.sweepCapsule(from, [0, 0.196, 0], 0.1, 0.4);
    assert.deepEqual(adapted.normal, [0, 1, 0]);
    groundId = 3;
    assert.equal(world.sweepCapsule(from, [0, 0.196, 0], 0.1, 0.4).normal[1], 0.4576);
    groundId = 2;
    groundY = 0.7;
    assert.equal(world.sweepCapsule(from, [0, 0.196, 0], 0.1, 0.4).normal[1], 0.4576);
});

test('step-down is measured from the foot before the controller lift', () => {
    const raw = {
        sweepCapsule: (from, to) => to[1] > from[1]
            ? { hit: false, fraction: 1 }
            : { hit: true, id: 2, point: [0, -0.16, 0], normal: [0, 0.4, 0] },
        ray: () => ({ hit: true, id: 2, point: [0, -0.16, 0], normal: [0, 1, 0] }),
    };
    const world = new CompanionCollisionWorld(raw, { mask: 63 });
    world.sweepCapsule([0, 0.2, 0], [0, 0.56, 0], 0.1, 0.4);
    const landing = world.sweepCapsule([0, 0.56, 0], [0, -0.14, 0], 0.1, 0.4);
    assert.deepEqual(landing.normal, [0, 1, 0]);
});

test('static ground caching keeps the requested foot height', () => {
    const raw = {
        bodies: [{ tag: 'ground' }],
        ray: (from) => ({ hit: true, id: 0, point: [0, from[1] - 1, 0], normal: [0, 1, 0] }),
    };
    const world = new AmmoCompanionWorld(raw, { staticGround: true });
    assert.equal(world.groundAt(0, 0, 19).y, 19);
    assert.equal(world.groundAt(0, 0, 18).y, 18);
});
