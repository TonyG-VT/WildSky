// Exercise the failure side of the same checks used by the gate with real Bullet colliders.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { G, readGlb } from '../../movement/src/ammo-world.mjs';
import { loadAmmo } from '../../movement/src/load-ammo-node.mjs';
import { GreySim } from '../src/world.mjs';
import { Bot } from '../src/route.mjs';
import built, { readWorld } from '../tools/read-world.mjs';
import { MAX_DEPTH, checkDepth, controllerReturns } from './controller-returns.mjs';

const Ammo = await loadAmmo();
const fixture = () => new GreySim(Ammo, { built, ferry: { docked: true } });

test('a walkable drop into a pit with no exit fails the controller return proof', () => {
    const sim = fixture(), bot = new Bot(sim);
    const start = [0, 100, 0], home = [-3, 102.5, 0];
    sim.w.add(sim.w.box([5, 1, 5]), { pos: [0, 99, 0] });
    for (const side of [-1, 1]) {
        sim.w.add(sim.w.box([0.06, 1.25, 0.85]), { pos: [side * 0.8, 101.25, 0] });
        sim.w.add(sim.w.box([0.85, 1.25, 0.06]), { pos: [0, 101.25, side * 0.8] });
    }
    sim.w.add(sim.w.box([2, 1.25, 0.85]), { pos: [-2.8, 101.25, 0] });
    sim.place({ pos: home });
    assert.equal(bot.walkTo(start, { yTol: 0.1 }).ok, true, 'the child can walk off the upper terrace into the pit');
    checkDepth(bot);
    const outside = pos => Math.hypot(pos[0], pos[2]) > 1.3;
    const result = controllerReturns(sim, home, outside)(start);
    assert.equal(result.ok, false);
    assert.equal(outside(result.end), false);
});

test('the penetration guard rejects a body pinched between two real walls', () => {
    const sim = fixture(), bot = new Bot(sim);
    const start = sim.spots['roost.front'].pos;
    sim.place({ pos: start });
    bot.wait(0.2);
    checkDepth(bot);
    for (const side of [-1, 1]) {
        sim.w.add(sim.w.box([0.2, 1.5, 2]), { pos: [start[0] + side * 0.46, start[1] + 1.5, start[2]] });
    }
    bot.step({ wish: [0, 0] });
    assert.throws(() => checkDepth(bot), /Body penetration/);
});

test('falling against the steep hill riverbank keeps the full capsule clear', t => {
    const sim = new GreySim(Ammo, { built: readWorld('high'), ferry: { docked: true } });
    const ch = sim.ch;
    // This downhill fall wedged the capsule between the hillside and the channel keep-out.
    const start = [-68.69860254037845, 12.493, -75.537];
    const heading = Math.PI / 3;
    const wish = [2.7 * Math.sin(heading), 2.7 * Math.cos(heading)];
    ch.place(start);
    assert.equal(ch.mode, 'air');
    ch.vel = [wish[0], -1.5, wish[1]];
    let deepest = 0;
    for (let tick = 0; tick < 120; tick++) {
        sim.step({ wish });
        deepest = Math.max(deepest, sim.w.depth(ch.centre, ch.r, ch.h, ch.mask));
    }
    assert.ok(ch.pos[1] < start[1] - 2, 'the fall must reach the seam');
    assert.ok(deepest < MAX_DEPTH, 'riverbank overlap: ' + deepest + ' m');
    t.diagnostic('Maximum capsule overlap during the downhill fall: ' + (deepest * 1000).toFixed(3) + ' mm');
});

test('the full capsule clears the dock barrel at every tested push heading', t => {
    const barrelGlb = readGlb(readFileSync(new URL('../../movement/library/aw-barrel/barrel.glb', import.meta.url)));
    const sim = new GreySim(Ammo, { built, barrelGlb, ferry: { docked: true } });
    // On an empty test platform, vary the barrel's contact face without hitting the dock railing.
    sim.w.add(sim.w.box([5, 1, 5]), { pos: [0, 99, 0] });
    const barrel = sim.barrel, bot = new Bot(sim);
    const step = bot.step.bind(bot);
    let deepest = 0;
    bot.step = input => {
        const ch = step(input);
        const barrelDepth = sim.w.depth(ch.centre, ch.r, ch.h, G.BARREL);
        assert.ok(ch.depth + 1e-7 >= barrelDepth, 'the measured body contact includes the moving barrel');
        deepest = Math.max(deepest, barrelDepth);
        return ch;
    };
    for (let heading = 0; heading < 360; heading += 15) {
        barrel.pos = [0, 100, 0];
        sim.w.setPose(barrel.id, barrel.pos, barrel.rot);
        const radians = heading * Math.PI / 180, dx = Math.sin(radians), dz = Math.cos(radians);
        sim.place({ pos: [-dx * 1.1, 100, -dz * 1.1], yaw: heading });
        assert.equal(bot.push([dx, 0, dz], 0.12).ok, true, 'push at ' + heading + ' degrees');
        assert.ok(deepest < MAX_DEPTH, 'barrel overlap at ' + heading + ' degrees: ' + deepest + ' m');
    }
    t.diagnostic('Maximum capsule overlap across 24 push headings: ' + (deepest * 1000).toFixed(3) + ' mm');
});
