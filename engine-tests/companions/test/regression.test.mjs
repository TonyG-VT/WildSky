import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directMove } from '../../../src/companions/gearlings.mjs';
import { GEARLING_SETTINGS } from '../../../src/companions/settings.mjs';
import { distance, distanceH, STEP } from '../../../src/companions/math.mjs';
import { StubWorld } from '../src/stub-world.mjs';
import { runWalk, turningWalk } from '../src/scenarios.mjs';

test('a ground-collider facet just over the slope cutoff gets a normal clearance retry', () => {
    const normal = [0, Math.cos(35.1 * Math.PI / 180), Math.sin(35.1 * Math.PI / 180)];
    const world = {
        calls: 0,
        groundAt: () => ({ y: 0, normal: [0, 1, 0], id: 0, frame: null }),
        sweepCapsule(from) {
            this.calls++;
            return this.calls === 1
                ? { hit: true, fraction: 0, id: 0, normal }
                : { hit: false, fraction: 1 };
        },
        sweepSphere: () => ({ hit: false, fraction: 1 }),
        ray: () => ({ hit: false, fraction: 1 }),
    };
    const result = directMove(world, [0, 0, 0], [0, 0, 0.04], GEARLING_SETTINGS);
    assert.equal(result.ok, true);
    assert.equal(world.calls, 2);
});

test('a reachable tread on another collider uses the skill clearance', () => {
    const world = {
        calls: 0,
        groundAt: () => ({ y: 0.24, normal: [0, 1, 0], id: 99, frame: null }),
        sweepCapsule() {
            this.calls++;
            return this.calls === 1 ? { hit: true, fraction: 0, id: 7, normal: [0, 0, -1] } : { hit: false, fraction: 1 };
        },
    };
    const result = directMove(world, [0, 0, -0.05], [0, 0, 0.05], GEARLING_SETTINGS, 0.06);
    assert.equal(result.ok, true);
    assert.equal(result.target[1], 0.24);
});

test('a bounded partial climb reaches support instead of staying suspended', async () => {
    const { GearlingFlock } = await import('../../../src/companions/gearlings.mjs');
    const world = new StubWorld();
    const flock = new GearlingFlock({ world, count: 1, seed: 'partial-climb', steps: 'skills', ladders: 'wait' });
    const agent = flock.agents[0];
    const child = { t: 0, pos: [0, 0, 2], vel: [0, 0, 0], yaw: 0, grounded: true, onStairs: false, jumping: false, carrying: false };
    flock.initialise(child);
    world.groundAt = () => ({ y: 0.2, normal: [0, 1, 0], frame: null, id: 1 });
    const positions = [];
    for (let frame = 1; frame <= 4; frame++) {
        child.t = frame * STEP;
        flock.now = child.t;
        agent.previousPos = agent.pos.slice();
        agent.ownBefore = agent.pos.slice();
        agent.proposed = [agent.pos[0] + 0.005, agent.pos[1], agent.pos[2]];
        positions.push(flock.finalise(agent, child, STEP));
        assert.ok(distance(positions.at(-2)?.pos ?? agent.ownBefore, agent.pos) <= 5.25 * STEP + 1e-8);
    }
    assert.ok(Math.abs(agent.pos[1] - 0.2) <= 0.02, `suspended at ${positions.map((p) => p.pos[1])}`);
    assert.equal(positions.at(-1).grounded, true);
});

test('a local rise beyond the step limit remains blocked', () => {
    const world = {
        groundAt: () => ({ y: 0.8, normal: [0, 1, 0], id: 9, frame: null }),
        sweepCapsule: () => ({ hit: false, fraction: 1 }),
        sweepSphere: () => ({ hit: false, fraction: 1 }),
        ray: () => ({ hit: false, fraction: 1 }),
    };
    const result = directMove(world, [0, 0, 0], [0, 0, 0.04], GEARLING_SETTINGS);
    assert.equal(result.ok, false);
    assert.equal(result.why, 'height');
});

for (const mode of ['skills', 'ramp']) for (const width of [2, 0.9]) {
    test(`all four kinds finish one ${width} m stair flight in ${mode} mode`, () => {
        const world = new StubWorld();
        const flight = world.addStepFlight({ x0: -width / 2, x1: width / 2, risers: [0.08, 0.196, 0.258], tread: 0.55 });
        const run = runWalk({
            world, count: 4, kinds: ['wheel', 'hopper', 'crawler', 'tractor'],
            frames: 1500, seed: `regression-stairs-${mode}-${width}`, steps: mode, ladders: 'wait',
            script: (frame) => ({ speed: frame >= 60 && frame < 420 ? 1.2 : 0 }),
        });
        const end = run.log.at(-1);
        for (const g of end.gearlings) {
            assert.ok(Math.abs(g.pos[1] - flight.top) < 0.05, `${mode} ${width} ${g.kind} ended at ${g.pos}; top ${flight.top}`);
            assert.ok(distanceH(g.pos, g.target) < 1, `${mode} ${width} ${g.kind} target gap ${distanceH(g.pos, g.target)}`);
        }
        for (let i = 1; i < run.log.length; i++) for (let k = 0; k < 4; k++) {
            const before = run.log[i - 1].gearlings[k], after = run.log[i].gearlings[k];
            if (after.teleported || after.carried) continue;
            assert.ok(distance(before.pos, after.pos) <= 5.25 * STEP + 1e-6,
                `${mode} ${width} ${after.kind} moved ${distance(before.pos, after.pos)} at ${run.log[i].t}`);
        }
    });
}

test('child clearance cannot shove a Gearling beyond its speed cap', () => {
    const run = runWalk({
        world: new StubWorld(), count: 1, frames: 90, seed: 'overlap-speed', steps: 'skills', ladders: 'wait',
        script: (frame, previous, companions) => {
            if (frame === 60) {
                const g = companions.gearlings.agents[0].pos;
                return { pos: [g[0], previous[1], g[2]] };
            }
            return { speed: frame >= 10 ? 0.4 : 0 };
        },
    });
    const before = run.log[59].gearlings[0], after = run.log[60].gearlings[0];
    assert.ok(distance(before.pos, after.pos) <= 5.25 * STEP + 1e-6, `overlap moved ${distance(before.pos, after.pos)}`);
});

test('Tassel leads around a wall instead of hopping over it', () => {
    const world = new StubWorld();
    world.addBox([-4, 0, 3.2], [4, 2.4, 3.55], { solid: true, ground: false, tag: 'wall' });
    const nextPlace = { id: 'past', label: 'Past the wall', pos: [0, 0, 12], radius: 0.5 };
    const run = runWalk({
        world, count: 0, frames: 720, seed: 'lead-wall-side', steps: 'skills', ladders: 'wait',
        script: (frame) => ({
            nextPlace,
            speed: frame < 30 ? 0 : frame < 360 ? 1.2 : 0,
            yaw: 0,
        }),
    });
    let inside = 0, maxY = 0;
    for (const frame of run.log) {
        const p = frame.tassel.pos;
        maxY = Math.max(maxY, p[1]);
        if (Math.abs(p[0]) < 4 && p[1] < 2.4 && p[2] > 3.2 && p[2] < 3.55) inside++;
        assert.equal(world.sphereClear(p, 0.08), true, `Tassel inside at ${frame.t}`);
    }
    assert.equal(inside, 0);
    assert.ok(maxY < 2.4, `Tassel hopped the wall at Y ${maxY}`);
    assert.ok(run.log.some((f) => Math.abs(f.tassel.pos[0]) > 4 && f.tassel.pos[2] > 3.55), 'no clear side route around the wall');
});

test('Tassel bank and pitch become visible during a real turn', () => {
    const run = turningWalk(new StubWorld(), 1);
    const maxBank = Math.max(...run.log.map((f) => Math.abs(f.tassel.bank)));
    const maxPitch = Math.max(...run.log.map((f) => Math.abs(f.tassel.pitch)));
    assert.ok(maxBank > 5 && maxBank <= 25, `bank ${maxBank}`);
    assert.ok(maxPitch > 1 && maxPitch <= 12, `pitch ${maxPitch}`);
});
