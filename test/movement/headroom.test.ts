import { expect, it } from 'vitest';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { Controller } from '../../engine-tests/movement/src/controller.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';

it('walks under a hanging shop sign and stops at the wall beyond it', async () => {
    const world = new AmmoWorld(await loadAmmo());
    const floor = 0.1;
    world.add(world.box([4, 0.5, 2]), { pos: [0, floor - 0.5, 0], tag: 'ground' });
    world.add(world.box([0.08, 0.52, 0.36]), { pos: [0, 2.14, 0], tag: 'sign' });
    world.add(world.box([0.10, 2, 1]), { pos: [2, 2, 0], tag: 'wall' });
    const child = new Controller(world);
    child.place([-1, floor + 0.015, 0], 90);
    for (let i = 0; i < 10; i++) child.step(1 / 60);
    let depth = 0;
    for (let i = 0; i < 200; i++) {
        child.step(1 / 60, { wish: [1.8, 0] });
        depth = Math.max(depth, child.depth);
        expect(child.grounded).toBe(true);
    }
    const clearance = 1.9 - (child.pos[0] + child.r);
    expect(clearance).toBeGreaterThanOrEqual(0);
    expect(clearance).toBeLessThan(0.01);
    expect(child.pos[2]).toBeCloseTo(0, 4);
    expect(depth).toBeLessThan(0.01);
});
