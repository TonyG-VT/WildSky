import test from 'node:test';
import assert from 'node:assert/strict';
import { folded, soles, placement } from './geometry.mjs';

const jump = { takeoff_s: .8, land_s: 1.4 };
const feet = ['fl', 'fr', 'rl', 'rr'];
const rig = {
    legs: { each: feet.map(pad => ({ pad })) },
    eyes: { L: { joint: 'eye', upper_lid: 'upper', lower_lid: 'lower' } },
    fold: { block_box_m: { min: [-.1, 0, -.1], max: [.1, .2, .109] } }
};
function part(name, x, y, z, joint) {
    return { part: name, pos: [x, y, z], count: 1, jointNames: ['unused', joint], joints: [0, 1, 0, 0], weights: [.1, .9, 0, 0] };
}
const mesh = [
    part('shell', -.1, 0, -.1, 'cowl'), part('shell', .1, .2, .1, 'cowl'),
    part('body', 0, .1, .105, 'mount'), part('glass', 0, .1, .109, 'eye'),
    part('hopper-glass', 0, .1, .11, 'other'), part('body', 0, .1, .107, 'lower')
];

test('keep the mount, exclude glass and eye joints, reject wide boxes and off-floor meshes', () => {
    const result = folded(mesh, rig);
    assert.equal(result.shell.max[2], .105);
    assert.equal(result.all.max[2], .11);
    for (const [x, y] of [[.103, .1], [0, -.003], [0, .203]]) {
        assert.throws(() => folded([...mesh, part('shell', x, y, 0, 'cowl')], rig), /outside fold/);
    }
    const wide = structuredClone(rig);
    wide.fold.block_box_m.max[0] = .103;
    assert.throws(() => folded(mesh, wide), /author outside/);
});

function body(y) {
    return [...feet.map(name => part('body', .17, y, .15, name)), part('body', 0, y + .05, 0, 'core')];
}

test('free ascent, then arrest the fall at the support and keep the original height differences', () => {
    assert.equal(placement(soles(body(.15), rig), 26, jump).y, 0);
    assert.equal(placement(soles(body(.49), rig), 33, jump).y, 0);
    const landing = body(.35);
    landing[3].pos[1] += .006;
    const p = placement(soles(landing, rig), 37, jump);
    assert.ok(Math.abs(p.y - .05) < 1e-8);
    assert.ok(Math.abs(p.gap.rr - .006) < 1e-8);
});

test('reject a missing pad, early closure, an overhanging foot or a sunken body', () => {
    assert.throws(() => soles(body(.4).slice(1), rig), /missing foot/);
    assert.throws(() => placement(soles(body(.35), rig), 32, jump), /intersection/);
    const over = body(.45);
    over[0].pos[0] = .28;
    assert.throws(() => placement(soles(over, rig), 33, jump), /Outside/);
    const low = body(.4);
    low[4].pos[1] = .395;
    assert.throws(() => placement(soles(low, rig), 37, jump), /intersection/);
});
