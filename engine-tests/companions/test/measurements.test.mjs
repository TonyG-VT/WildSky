import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StubWorld } from '../src/stub-world.mjs';
import { guideWalk, runJumpWalk, stairWalk, straightWalk, turningWalk } from '../src/scenarios.mjs';
import { measureCompanions } from '../src/metrics.mjs';

for (const count of [1, 3, 10]) for (const kind of ['straight', 'turns', 'runJump']) {
    test(`C10–C13 pass ${kind} with ${count} Gearlings`, () => {
        const world = new StubWorld();
        const run = kind === 'straight' ? straightWalk(world, count) : kind === 'turns' ? turningWalk(world, count) : runJumpWalk(world, count);
        const result = measureCompanions(run, world);
        assert.equal(result.C10.pass, true, JSON.stringify(result.C10));
        assert.equal(result.C11.pass, true, JSON.stringify(result.C11));
        assert.equal(result.C12.pass, true, JSON.stringify(result.C12));
        assert.equal(result.C13.pass, true, JSON.stringify(result.C13));
    });
}

test('guide run meets C10–C13 and reaches the next place before the child', () => {
    const world = new StubWorld();
    const run = guideWalk(world, 3);
    const result = measureCompanions(run, world);
    assert.equal(result.C10.pass, true, JSON.stringify(result.C10));
    assert.equal(result.C12.pass, true);
    assert.equal(result.C13.pass, true);
    const goal = [0, 0, 14];
    const arrival = run.log.find((f) => Math.hypot(f.tassel.pos[0], f.tassel.pos[2] - 14) <= 1);
    assert.ok(arrival);
    assert.ok(Math.hypot(arrival.child.pos[0], arrival.child.pos[2] - 14) > 1);
    const wrongWayErrors = run.log.filter((f) => f.t >= 5.35 && f.t < 8 && f.tassel.guide !== 'lead').map((f) => Math.hypot(f.tassel.pos[0] - f.tassel.hover[0], f.tassel.pos[1] - f.tassel.hover[1], f.tassel.pos[2] - f.tassel.hover[2]));
    assert.ok(Math.min(...wrongWayErrors) <= 0.2);
    assert.equal(run.log.at(-1).tassel.guide, 'lead');
});

for (const mode of ['ramp', 'skills']) test(`C10–C13 pass the spring-height ${mode} walk`, () => {
    const world = new StubWorld();
    world.addStepFlight({ risers: [0.08, 0.196, 0.258], tread: 0.55 });
    const run = stairWalk(world, { mode, kind: 'wheel' });
    const result = measureCompanions(run, world);
    assert.equal(result.C10.pass, true, JSON.stringify(result.C10));
    assert.equal(result.C11.pass, true);
    assert.equal(result.C12.pass, true);
    assert.equal(result.C13.pass, true);
});

test('the probes reject planted pinned motion, overlap, and a solid contact', () => {
    const world = new StubWorld();
    const run = straightWalk(world, 1);
    for (const frame of run.log) {
        const g = frame.gearlings[0];
        g.pos = frame.child.pos.slice();
        g.speed = Math.hypot(...frame.child.vel);
        g.driveSpeed = g.speed;
        g.groundY = g.pos[1];
    }
    let result = measureCompanions(run, world);
    assert.equal(result.C10.pass, false);
    assert.equal(result.C12.pass, false);
    const wallWorld = new StubWorld();
    wallWorld.addWall([-2, 0, -2], [2, 3, 2]);
    const tasselRun = straightWalk(wallWorld, 0);
    for (const frame of tasselRun.log) frame.tassel.pos = [0, 1.55, 0];
    result = measureCompanions(tasselRun, wallWorld);
    assert.equal(result.C13.pass, false);
});

test('independent probes reject planted wheel, ground, speed and flat-bank faults', () => {
    const wheelWorld = new StubWorld();
    const wheelRun = straightWalk(wheelWorld, 1);
    wheelRun.log[200].gearlings[0].wheelTurn = wheelRun.log[199].gearlings[0].wheelTurn;
    assert.ok(measureCompanions(wheelRun, wheelWorld).C12.companions['gearling-1'].maxWheelRimErrorShare > 0.1);

    const groundWorld = new StubWorld();
    const groundRun = straightWalk(groundWorld, 1);
    groundRun.log[200].gearlings[0].pos[1] += 0.05;
    assert.ok(measureCompanions(groundRun, groundWorld).C12.companions['gearling-1'].maxGroundError > 0.02);

    const speedWorld = new StubWorld();
    const speedRun = straightWalk(speedWorld, 1);
    speedRun.log[200].gearlings[0].pos[0] += 0.2;
    speedRun.log[200].gearlings[0].visible = true;
    speedRun.log[200].gearlings[0].wasVisible = true;
    assert.ok(measureCompanions(speedRun, speedWorld).C12.companions['gearling-1'].overSpeedFrames > 0);

    const bankWorld = new StubWorld();
    const bankRun = turningWalk(bankWorld, 0);
    for (const frame of bankRun.log) frame.tassel.bank = 0;
    const bankResult = measureCompanions(bankRun, bankWorld).C13;
    assert.equal(bankResult.pass, false);
    assert.ok(bankResult.visibleBankEvents > 0);
    assert.ok(bankResult.underBankedTurns > 0);

    assert.equal(measureCompanions(straightWalk(new StubWorld(), 0), new StubWorld()).C11.companions.tassel.measured, false);
    assert.equal(measureCompanions(runJumpWalk(new StubWorld(), 0), new StubWorld()).C11.companions.tassel.measured, true);
});

test('C12 detects a stationary stall without mistaking a moving follow spot for one', () => {
    const stalledWorld = new StubWorld();
    const stalled = straightWalk(stalledWorld, 1);
    for (const frame of stalled.log) {
        const g = frame.gearlings[0];
        g.pos = stalled.log[0].gearlings[0].pos.slice();
        g.speed = g.groundSpeed = g.driveSpeed = g.wheelTurn = 0;
        frame.probe.gearlings[0].ownPos = g.pos.slice();
    }
    assert.ok(measureCompanions(stalled, stalledWorld).C12.companions['gearling-1'].stuckWindows > 0);

    const detourWorld = new StubWorld();
    const detour = straightWalk(detourWorld, 1);
    for (const frame of detour.log) frame.gearlings[0].target = [frame.child.pos[0] + 0.2, frame.child.pos[1], frame.child.pos[2]];
    assert.equal(measureCompanions(detour, detourWorld).C12.companions['gearling-1'].stuckWindows, 0);
});

test('the same seed and script reproduce companion state exactly', () => {
    const a = turningWalk(new StubWorld(), 3);
    const b = turningWalk(new StubWorld(), 3);
    const strip = (run) => run.log.map((f) => ({ child: f.child, gearlings: f.gearlings, tassel: f.tassel }));
    assert.deepEqual(strip(a), strip(b));
});
