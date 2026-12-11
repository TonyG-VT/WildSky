import { expect, it } from 'vitest';
import { buildColliders, GreyWorld } from '../../engine-tests/greybox/src/world.mjs';
import { structureCollision } from '../../engine-tests/greybox/src/world-collision.mjs';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { Controller } from '../../engine-tests/movement/src/controller.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';

it('keeps a walking child grounded when the rounded foot brushes the fourth house foundation', async () => {
    const built = readWorld('low');
    const house = structureCollision(built.collision, built.collisionBytes)
        .filter((part: { name: string }) => part.name === 'house.04');
    const world = new GreyWorld(await loadAmmo());
    buildColliders(world, house, { trellis: null, ferryPose: null });
    world.add(world.box([8, 0.5, 8]), { pos: [-45, -0.39, -14] });
    const child = new Controller(world);
    child.place([-43.4, 0.13, -14.2], -90);
    for (let i = 0; i < 160; i++) {
        child.step(1 / 60, { wish: [-1.8, 0] });
        expect(child.grounded).toBe(true);
        expect(child.depth).toBeLessThan(0.01);
    }
    expect(child.pos[0]).toBeLessThan(-48);
});
