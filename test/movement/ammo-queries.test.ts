import { expect, it } from 'vitest';
import { AmmoWorld, G } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { AmmoCompanionWorld } from '../../src/companions/index.mjs';

it('keeps child and companion contacts separate when they share a physics world', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.25, 1]), { pos: [0, -0.25, 0], group: G.STATIC });
    const companions = new AmmoCompanionWorld(world, { mask: G.STATIC });

    // The child and camera query the world before the first companion pose.
    expect(world.contacts([0, 2, 0], 0.28, 1.25, G.STATIC)).toEqual([]);
    expect(companions.sphereClear([0, 0, 0], 0.08)).toBe(false);
    expect(world.contacts([0, 0, 0], 0.28, 1.25, G.THIN)).toEqual([]);
    expect(companions.sphereClear([0, 0, 0], 0.08)).toBe(false);
    expect(companions.sphereClear([0, 2, 0], 0.08)).toBe(true);
});

it('resets reused Bullet queries after a hit, a miss, a mask change and a moved body', async () => {
    const w = new AmmoWorld(await loadAmmo());
    const wall = w.add(w.box([0.4, 0.4, 0.4]), { pos: [0, 1, 0], group: G.STATIC, kinematic: true });
    const rail = w.add(w.box([0.1, 0.5, 0.2]), { pos: [2, 1, 0], group: G.THIN });
    const from = [-2, 1, 0], to = [3, 1, 0];
    for (const query of [
        (a: number[], b: number[], mask: number) => w.ray(a, b, mask),
        (a: number[], b: number[], mask: number) => w.sweepSphere(a, b, 0.18, mask),
    ]) {
        expect(query(from, to, G.STATIC)).toMatchObject({ hit: true, id: wall });
        expect(query([0, 4, 0], [2, 4, 0], G.STATIC).hit).toBe(false);
        expect(query(from, to, G.THIN)).toMatchObject({ hit: true, id: rail });
        expect(query(to, from, G.STATIC)).toMatchObject({ hit: true, id: wall });
    }
    expect(w.contacts([0, 1, 0], 0.28, 1.25, G.STATIC).length).toBeGreaterThan(0);
    w.setPose(wall, [4, 1, 0], [0, 0, 0, 1]);
    expect(w.contacts([0, 1, 0], 0.28, 1.25, G.STATIC)).toEqual([]);
    expect(w.depth([4, 1, 0], 0.28, 1.25, G.STATIC)).toBeGreaterThan(0);
});
