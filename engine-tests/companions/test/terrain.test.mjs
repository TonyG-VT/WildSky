import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GearlingFlock } from '../../../src/companions/gearlings.mjs';
import { STEP, dirOf, distance, distanceH, headingOfQ, qYaw, toLocal, toWorld, viewProjection } from '../../../src/companions/math.mjs';
import { GEARLING_SETTINGS } from '../../../src/companions/settings.mjs';
import { runWalk } from '../src/scenarios.mjs';
import { RideFrame } from '../../movement/src/frames.mjs';
import { StubWorld } from '../src/stub-world.mjs';

function child(t, pos, vel = [0, 0, 0], yaw = 0, extra = {}) {
    return { t, pos, vel, yaw, grounded: true, onStairs: false, jumping: false, carrying: false, ...extra };
}

function flatWalk(flock, world, seconds, { speed = 1.2, startAt = 1, stopAt = null, context = () => ({}) } = {}) {
    const log = [];
    let pos = [0, 0, 0];
    for (let frame = 0; frame <= seconds * 60; frame++) {
        const t = frame * STEP;
        const moving = t >= startAt && (stopAt === null || t < stopAt);
        const v = moving ? speed : 0;
        if (frame) pos = [pos[0], 0, pos[2] + v * STEP];
        pos[1] = world.groundAt(pos[0], pos[2], pos[1])?.y ?? pos[1];
        const c = child(t, pos.slice(), [0, 0, v], 0, { onStairs: pos[2] >= 2 });
        const gearlings = flock.step(c, context(frame, c));
        log.push({ t, child: c, gearlings });
    }
    return log;
}

for (const mode of ['ramp', 'skills']) for (const kind of ['wheel', 'hopper', 'crawler', 'tractor']) test(`Gearling ${kind} climbs the spring step heights using ${mode}`, () => {
    const world = new StubWorld();
    const flight = world.addStepFlight({ risers: [0.08, 0.196, 0.258], tread: 0.55 });
    const flock = new GearlingFlock({ world, count: 1, kinds: [kind], seed: `steps-${mode}-${kind}`, steps: mode, ladders: 'wait' });
    const log = flatWalk(flock, world, 20, { speed: 1.2, startAt: 1, stopAt: 6.5 });
    const g = log.at(-1).gearlings[0];
    assert.ok(Math.abs(g.pos[1] - flight.top) < 0.02, `${g.id} ended at ${g.pos}`);
    assert.ok(g.pos[2] > flight.zEnd, `${g.id} did not cross`);
    assert.ok(distanceH(g.pos, g.target) < 0.65, `${g.id} did not settle: ${distanceH(g.pos, g.target)}`);
    const clips = new Set(log.flatMap((f) => f.gearlings.map((x) => x.clip)));
    if (mode === 'ramp') {
        assert.ok(log.some((f) => f.gearlings[0].pos[2] > 2.2 && f.gearlings[0].pos[2] < flight.zEnd && f.gearlings[0].pos[0] > 1.35), 'used the ramp beside the steps');
    } else {
        const expected = kind === 'hopper' ? 'hop' : kind === 'crawler' ? 'winch' : 'bump';
        assert.ok(clips.has(expected), `${kind} clips: ${[...clips]}`);
    }
    for (let i = 1; i < log.length; i++) {
        const current = log[i].gearlings[0], previous = log[i - 1].gearlings[0];
        assert.ok(Number.isFinite(current.body.pitch) && Number.isFinite(current.body.roll));
        assert.ok(current.wheelTurn >= previous.wheelTurn - 1e-9);
    }
});

test('Gearlings ride the kit RideFrame without deck-local drift or phantom wheel travel', () => {
    const world = new StubWorld();
    const frame = new RideFrame('deck', (t) => ({ pos: [0.5 * t, 2 + Math.sin(t) * 0.05, 0], rot: qYaw(t * 4) }), { minX: -5, maxX: 5, minZ: -5, maxZ: 5 });
    frame.update(0); frame.update(0);
    world.addDeck(frame, { minX: -5, maxX: 5, minZ: -5, maxZ: 5 });
    const flock = new GearlingFlock({ world, count: 3, seed: 'deck', steps: 'ramp', ladders: 'hoist' });
    let previous = toWorld(frame.pose, [0, 0, 0]);
    let firstLocal = null;
    for (let i = 0; i <= 600; i++) {
        const t = i * STEP;
        frame.update(t);
        const pos = toWorld(frame.pose, [0, 0, 0]);
        const vel = i ? pos.map((v, k) => (v - previous[k]) / STEP) : [0, 0, 0];
        const out = flock.step(child(t, pos, vel, headingOfQ(frame.pose.rot)));
        if (i === 120) firstLocal = out.map((g) => toLocal(frame.pose, g.pos));
        if (i > 120) out.forEach((g, k) => {
            assert.equal(g.frame, 'deck');
            const local = toLocal(frame.pose, g.pos);
            assert.ok(distance(local, firstLocal[k]) < 0.025, `${g.id} drifted ${distance(local, firstLocal[k])}`);
            assert.ok(Math.abs(g.groundSpeed) < 0.03, `${g.id} walked on a still deck at ${g.groundSpeed}`);
        });
        previous = pos;
    }
});

test('At a ladder, wait mode stays at the foot and hoist mode rides the supplied frame', () => {
    for (const mode of ['wait', 'hoist']) {
        const world = new StubWorld();
        const hoist = new RideFrame('hoist', (t) => ({ pos: [0, Math.max(0, t - 9) * 0.35, 3], rot: [0, 0, 0, 1] }), { minX: -3, maxX: 3, minZ: -2, maxZ: 2 });
        hoist.update(0); hoist.update(0);
        world.addDeck(hoist, { minX: -3, maxX: 3, minZ: -2, maxZ: 2 });
        const flock = new GearlingFlock({ world, count: 3, seed: `ladder-${mode}`, steps: 'ramp', ladders: mode });
        let localAtRide = null;
        for (let i = 0; i <= 960; i++) {
            const t = i * STEP;
            hoist.update(t);
            const climbing = t >= 2;
            const c = child(t, climbing ? toWorld(hoist.pose, [0, 0, 0]) : [0, 0, 0], [0, climbing && t >= 9 ? 0.35 : 0, 0]);
            const out = flock.step(c, climbing ? { ladder: { foot: [0, 0, -1], top: [0, 3, -1], hoist: { frame: hoist } } } : {});
            if (i === 660) localAtRide = out.map((g) => toLocal(hoist.pose, g.pos));
            if (i > 660 && mode === 'hoist') out.forEach((g, k) => {
                assert.equal(g.frame, 'hoist');
                assert.ok(distance(toLocal(hoist.pose, g.pos), localAtRide[k]) < 0.03);
            });
        }
        const last = flock.agents.map((a) => a.pos);
        if (mode === 'wait') {
            assert.ok(last.every((p) => p[1] < 0.02));
            assert.ok(last.every((p) => distanceH(p, [0, 0, -1]) < 1.8));
        } else {
            assert.ok(last.every((p) => p[1] > 0.8), `hoist heights ${last.map((p) => p[1])}`);
        }
    }
});

test('Work watching, a carried block, and release back to independent motion', () => {
    const world = new StubWorld();
    const flock = new GearlingFlock({ world, count: 3, seed: 'work', steps: 'ramp', ladders: 'wait' });
    const log = flatWalk(flock, world, 8, {
        speed: 1,
        startAt: 1,
        stopAt: 3,
        context: (frame, c) => {
            c.carrying = frame >= 240 && frame < 360;
            if (frame < 180) return {};
            return {
                work: { pos: [0, 0, c.pos[2]], holdStill: frame > 300 },
                carry: c.carrying ? { id: 'gearling-2', pos: [c.pos[0], c.pos[1] + 0.8, c.pos[2]] } : null,
            };
        },
    });
    assert.ok(log[240].gearlings[1].carried);
    assert.equal(log[240].gearlings[1].clip, 'fold');
    assert.equal(log[300].gearlings[0].clip, 'watch');
    assert.equal(log[360].gearlings[0].clip, 'count');
    assert.ok(log.slice(361).some((f) => f.gearlings[1].clip === 'unfold'));
    assert.equal(log.at(-1).gearlings[1].carried, false);
});

test('A distant Gearling reappears only after being out of view for a second', () => {
    for (const visible of [false, true]) {
        const world = new StubWorld();
        const flock = new GearlingFlock({ world, count: 1, starts: [[0, 0, -10]], seed: `rejoin-${visible}`, steps: 'ramp', ladders: 'wait' });
        const camera = visible ? { seen: () => true } : null;
        const log = flatWalk(flock, world, 3, {
            speed: 5.25,
            startAt: 0,
            context: (frame, c) => {
                if (visible) return { camera };
                const eye = [c.pos[0], c.pos[1] + 2, c.pos[2] - 3], look = [c.pos[0], c.pos[1] + 1, c.pos[2]];
                return { camera: { viewProj: viewProjection({ pos: eye, look }), middle: { x: c.pos[0], z: c.pos[2] } } };
            },
        });
        const rejoins = log.flatMap((f) => f.gearlings).filter((g) => g.teleported);
        assert.equal(rejoins.length, visible ? 0 : 1);
        if (!visible) {
            assert.ok(log[60].gearlings[0].teleported === false);
            assert.equal(rejoins[0].wasVisible, false);
            assert.equal(rejoins[0].visible, false);
        }
    }
});

function staticWorld(heightAt) {
    const world = new StubWorld({ heightAt });
    world.staticGround = new Map();
    world.frames = new Map();
    return world;
}

test('an automatic starting spot avoids a bench taller than a step', () => {
    const world = staticWorld();
    world.addBox([-0.42, 0, -1.95], [0.42, 0.65, -1.25]);
    const flock = new GearlingFlock({ world, count: 3, steps: 'skills', ladders: 'wait' });
    const friends = flock.step(child(0, [0, 0, 0]));
    for (const friend of friends) {
        assert.equal(friend.pos[1], 0, `${friend.id} started on the bench`);
        for (const other of friends) {
            if (other !== friend) assert.ok(distanceH(friend.pos, other.pos) >= GEARLING_SETTINGS.peerClearance);
        }
    }
});

test('Gearlings settle at distinct ground spots after walking uphill', () => {
    // A continuous 26.6° slope changes height by more than one step across the formation.
    const heightAt = (x, z) => 0.5 * z;
    const { log } = runWalk({
        world: staticWorld(heightAt), count: 3, seed: 'slope', steps: 'skills', frames: 421,
        script: (frame) => ({ speed: frame > 60 && frame <= 240 ? 1.2 : 0 }),
    });
    const end = log.at(-1);
    for (const g of end.gearlings) {
        assert.ok(distanceH(g.target, end.child.pos) >= 0.7, `${g.id} aimed inside the child`);
        assert.ok(Math.abs(g.target[1] - heightAt(g.target[0], g.target[2])) <= 0.02, `${g.id} target above or below ground`);
        for (const other of end.gearlings) {
            if (other === g) continue;
            assert.ok(distanceH(g.target, other.target) >= 0.5 - 1e-6, `${g.id} and ${other.id} share a spot`);
        }
        assert.ok(distanceH(g.pos, g.target) < 1, `${g.id} ended ${distanceH(g.pos, g.target)} m from its spot`);
        assert.ok(g.grounded && Math.abs(g.pos[1] - heightAt(g.pos[0], g.pos[2])) <= 0.02, `${g.id} lost ground contact`);
        assert.ok(g.speed < 0.05, `${g.id} still moving after the stop`);
    }
    assert.ok(end.gearlings.some((g) => end.child.pos[1] - g.target[1] > GEARLING_SETTINGS.maxDrop),
        'a walkable slope should allow a downhill spot farther than one step below the child');
});

test('a tall wall blocks a Gearling even when the ground continues behind it', () => {
    const wallZ = 1.2;
    for (const blocked of [false, true]) {
        const world = staticWorld();
        if (blocked) world.addBox([-20, -1, wallZ], [20, 3, wallZ + 0.05], { ground: false });
        const flock = new GearlingFlock({
            world, count: 1, starts: [[0, 0, 0]], seed: 'wall', steps: 'skills', ladders: 'wait',
        });
        let previous = [0, 0, 0];
        for (let frame = 0; frame < 180; frame++) {
            const [g] = flock.step(child(frame * STEP, [0, 0, 5]));
            assert.ok(distance(previous, g.pos) <= GEARLING_SETTINGS.maxSpeed * STEP + 1e-6, `jump at frame ${frame}`);
            if (blocked) assert.ok(g.pos[2] + GEARLING_SETTINGS.capsuleRadius <= wallZ + 1e-6,
                `body crossed into the wall at frame ${frame}, z=${g.pos[2]}`);
            previous = g.pos;
        }
        if (!blocked) assert.ok(previous[2] > wallZ, 'the unobstructed route must cross the wall location');
    }
});

test('a carried Gearling finishes unfolding before returning to terrain following', () => {
    const flock = new GearlingFlock({ world: staticWorld(), count: 1, steps: 'skills', ladders: 'wait' });
    const home = flock.step(child(0, [0, 0, 0]))[0];
    const hand = [0, 0.8, 1];
    const carried = flock.step(child(STEP, [0, 0, 0], undefined, 0, { carrying: true }),
        { carry: { id: home.id, pos: hand } })[0];
    assert.equal(carried.clip, 'fold');
    assert.deepEqual(carried.pos, hand);
    const released = flock.step(child(2 * STEP, [0, 0, 0]))[0];
    assert.equal(released.clip, 'unfold');
    let last = released;
    for (let frame = 3; frame <= 180; frame++) {
        last = flock.step(child(frame * STEP, [0, 0, 0]))[0];
    }
    assert.equal(last.clip, 'idle');
    assert.equal(last.carried, false);
    assert.ok(distanceH(last.pos, last.target) < GEARLING_SETTINGS.arriveRadius);
    assert.ok(distanceH(last.pos, hand) > 1);
});
