import { expect, it } from 'vitest';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';

const idle = { walk: 0, turn: 0, run: false, jump: false, held: false,
    lookYaw: 0, lookPitch: 0, distanceIndex: 0 };

it('starts at time zero and keeps the chest in the same place in frame throughout a jump and landing', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([6, 0.5, 6]), { pos: [0, -0.5, 0] });
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    const first = walk.step(0, idle, null);
    expect(first.camera).toMatchObject({ dt: 0, frame: 0 });
    const drawn = [], phases = [];
    for (let i = 0; i < 90; i++) {
        const f = walk.step(1 / 60, { ...idle, jump: i === 1 }, null);
        expect(f.camera.look[1] - f.drawn[1]).toBeCloseTo(0.85, 6);
        if (f.jumpPhase !== undefined) phases.push(f.jumpPhase);
        drawn.push(f.drawn[1] - first.drawn[1]);
    }
    expect(phases.length).toBeGreaterThan(40);
    expect(phases).toEqual([...phases].sort((a, b) => a - b));
    expect(Math.max(...drawn)).toBeCloseTo(0.8, 2);
    expect(Math.min(...drawn)).toBeGreaterThan(-0.001);
    expect(drawn.at(-1)).toBeCloseTo(0, 4);
});

it('restores the last safe footing with the mouse look and carried piece after walking off an open edge', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([2, 0.5, 1]), { pos: [0, -0.5, 0] });
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    const carried = { kind: 'stick', n: 1 };
    let f = walk.step(0, idle, carried);
    for (let i = 0; i < 250; i++) {
        const oldY = f.child.position[1];
        f = walk.step(1 / 60, { ...idle, walk: 1, held: true, lookYaw: i === 0 ? 65 : 0 }, carried);
        if (f.child.position[1] > oldY + 1) {
            expect(f.camera.lookYaw).toBeCloseTo(65);
            expect(f.child.carried).toEqual(carried);
            expect(f.child.grounded).toBe(true);
            return;
        }
    }
    throw Error('The child did not return from the fall.');
});
