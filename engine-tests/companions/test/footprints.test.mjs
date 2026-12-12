import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FOLLOWERS } from '../../../src/companions/footprints.mjs';
import { GearlingFlock } from '../../../src/companions/gearlings.mjs';
import { distanceH } from '../../../src/companions/math.mjs';
import { StubWorld } from '../src/stub-world.mjs';

test('each follower fits its authored collision shape and recovery visibility sphere on both tiers', () => {
    for (const { slug, radius, reach, sight } of FOLLOWERS) for (const suffix of ['', '.lite']) {
        const file = new URL(`../../../library/aw-gearling-${slug}/${slug}${suffix}.glb`, import.meta.url);
        const data = readFileSync(file);
        const gltf = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
        let collision = 0, visible = 0;
        for (const node of gltf.nodes) {
            if (node.mesh === undefined) continue;
            for (const primitive of gltf.meshes[node.mesh].primitives) {
                const { min, max } = gltf.accessors[primitive.attributes.POSITION];
                const [x, y, z] = [0, 0.25, 0].map((origin, i) => Math.max(Math.abs(min[i] - origin), Math.abs(max[i] - origin)));
                if (node.name === slug + '.collision') {
                    assert.ok(Math.max(x, z) <= reach, `${slug}${suffix} exceeds the sweep radius`);
                    collision = Math.max(collision, Math.hypot(x, z));
                } else visible = Math.max(visible, Math.hypot(x, y, z));
            }
        }
        assert.ok(collision > 0 && collision <= radius, `${slug}${suffix} collision ${collision} m`);
        assert.ok(visible > 0 && visible <= sight, `${slug}${suffix} visible ${visible} m`);
    }
});

test('the longer tractor and boat start on opposite ends of the four-follower row', () => {
    const world = new StubWorld();
    const flock = new GearlingFlock({ world, count: 4, steps: 'skills', ladders: 'wait' });
    const row = flock.step({ t: 0, pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, grounded: true, onStairs: false, jumping: false, carrying: false });
    const lateral = row.map(g => g.pos[0]);
    assert.ok(lateral[2] < Math.min(lateral[0], lateral[1]));
    assert.ok(lateral[3] > Math.max(lateral[0], lateral[1]));
    for (const friend of row) assert.ok(Math.abs(distanceH(friend.pos, [0, 0, 0]) - 1.6) < 1e-6);
});

test('the two rows of ten leave space for every follower at spawn and while moving', () => {
    const world = new StubWorld();
    world.staticGround = new Map();
    world.frames = new Map();
    const flock = new GearlingFlock({ world, count: 10, steps: 'skills', ladders: 'wait' });
    for (let i = 0; i < 301; i++) {
        const child = { t: i / 60, pos: [0, 0, i / 30], vel: [0, 0, 2], yaw: 0, grounded: true, onStairs: false, jumping: false, carrying: false };
        const friends = flock.step(child);
        for (const [j, a] of friends.entries()) {
            const r = FOLLOWERS[j]?.radius ?? 0.17;
            assert.ok(distanceH(a.pos, child.pos) >= 0.28 + r - 1e-6);
            for (let k = 0; k < j; k++) {
                const gap = distanceH(a.pos, friends[k].pos);
                assert.ok(gap >= r + (FOLLOWERS[k]?.radius ?? 0.17) - 1e-6, `tick ${i}, ${j} / ${k}, ${gap} m`);
            }
        }
    }
});

test('the full model must clear the camera before a lost follower can rejoin', () => {
    const world = new StubWorld();
    const flock = new GearlingFlock({ world, count: 1, starts: [[0, 0, -12]], steps: 'ramp', ladders: 'wait' });
    let returned = 0;
    for (let i = 0; i < 150; i++) {
        const child = { t: i / 60, pos: [0, 0, i * 5.25 / 60], vel: [0, 0, 5.25], yaw: 0, grounded: true, onStairs: false, jumping: false, carrying: false };
        // For the first second only the outer end of the digger is in view.
        const camera = { seen: (_centre, radius) => i < 65 && radius >= 0.55 };
        const [friend] = flock.step(child, { camera });
        if (friend.teleported) {
            assert.ok(i >= 125, `rejoined before one second out of view at tick ${i}`);
            assert.equal(friend.visible, false);
            returned++;
        }
    }
    assert.equal(returned, 1);
});

test('on a stair turn a machine starts clearing the path before its front edge reaches the child', () => {
    const flock = new GearlingFlock({ world: new StubWorld(), count: 1, steps: 'skills', ladders: 'wait' });
    const child = { pos: [0, 0, 0], yaw: 0 };
    const [digger] = flock.agents;
    flock.now = 2;
    const nextZ = height => {
        digger.pos = [0, height, 2.4];
        digger.proposed = digger.pos.slice();
        flock.separateTerrain(child, 0.05);
        return digger.proposed[2];
    };
    assert.equal(nextZ(0), 2.4);
    assert.ok(nextZ(0.5) > 2.4);
});
