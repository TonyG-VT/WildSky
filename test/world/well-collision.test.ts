import { expect, it } from 'vitest';
import { CHAR_MASK, DEFAULTS } from '../../engine-tests/movement/src/controller.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { buildColliders, GreyWorld } from '../../engine-tests/greybox/src/world.mjs';
import { worldCollision } from '../../engine-tests/greybox/src/world-collision.mjs';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';

it('keeps the stone shaft open and supports the child on the well barrier and surrounding rim', async () => {
    const built = readWorld('high');
    const parts = worldCollision(built, built.collisionBytes, []);
    const wall = parts.find((part: { name: string }) => part.name === 'square.solid.well-stone');
    const keepOut = parts.find((part: { name: string }) => part.name === 'square.well.keep-out');
    expect(wall).toBeDefined();
    expect(keepOut).toBeDefined();
    const world = new GreyWorld(await loadAmmo());
    // The v38 stonework is an irregular ring. Isolate it before adding the shaft's safety volume.
    buildColliders(world, [wall], { trellis: null, ferryPose: null });
    const ray = (from: number[], to: number[]): { hit: boolean; point?: number[]; id?: number } =>
        world.ray(from, to);
    expect(ray([-56, 0.4, 17], [-56, 1.2, 17]).hit).toBe(false);
    expect(ray([-56, 1, 17], [-56, -0.1, 17]).hit).toBe(false);
    expect(ray([-56, 0.4, 17], [-55, 0.4, 17]).point?.[0]).toBeCloseTo(-55.525, 2);
    expect(ray([-55, 0.4, 17], [-56, 0.4, 17]).point?.[0]).toBeCloseTo(-55.313, 2);
    expect(ray([-55.4, 1, 17], [-55.4, 0.5, 17]).point?.[1]).toBeCloseTo(0.762, 2);
    const ring = Array.from({ length: 16 }, (_, i) => (radius: number, y: number) =>
        [-56 + radius * Math.cos(i * Math.PI / 8), y, 17 + radius * Math.sin(i * Math.PI / 8)]);
    for (const at of ring) {
        expect(ray(at(0.6, 1), at(0.6, 0.5)).hit).toBe(true);
        expect(ray(at(0.43, 1), at(0.43, 0.1)).hit).toBe(false);
    }
    // A probe starting at 0.4 m is now inside the guard. Test landings from above.
    const { ids } = buildColliders(world, [keepOut], { trellis: null, ferryPose: null });
    const guard = ids.get(keepOut.name);
    for (const at of ring) {
        const hit = ray(at(0.43, 1), at(0.43, 0.1));
        expect(hit.id).toBe(guard);
        expect(hit.point?.[1]).toBeCloseTo(0.74, 2);
    }
    const landing: { hit: boolean; id?: number; point?: number[] } = world.sweepCapsule(
        [-56, 2, 17], [-56, 0.7, 17], DEFAULTS.radius, DEFAULTS.height, CHAR_MASK,
    );
    expect(landing.hit).toBe(true);
    expect(landing.id).toBe(guard);
    expect(landing.point?.[1]).toBeCloseTo(0.74, 2);
});
