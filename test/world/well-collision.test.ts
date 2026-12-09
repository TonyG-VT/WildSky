import { expect, it } from 'vitest';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { buildColliders, GreyWorld } from '../../engine-tests/greybox/src/world.mjs';
import { worldCollision } from '../../engine-tests/greybox/src/world-collision.mjs';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';

it('keeps the shaft open below its safety barrier and supports the surrounding stone rim', async () => {
    const built = readWorld('high');
    const parts = worldCollision(built, built.collisionBytes, []);
    const wall = parts.find((part: { name: string }) => part.name === 'square.well.wall');
    const keepOut = parts.find((part: { name: string }) => part.name === 'square.well.keep-out');
    const world = new GreyWorld(await loadAmmo());
    // Isolate the stone first. The safety volume deliberately occupies the opening above it.
    buildColliders(world, [wall], { trellis: null, ferryPose: null });
    const ray = (from: number[], to: number[]): { hit: boolean; point?: number[]; id?: number } =>
        world.ray(from, to);
    const up = (x: number) => ray([x, 0.4, 17], [x, 1.2, 17]);
    expect(up(-56).hit).toBe(false);
    expect(ray([-56, 1, 17], [-56, -0.1, 17]).hit).toBe(false);
    expect(ray([-56, 0.4, 17], [-55, 0.4, 17]).point?.[0]).toBeCloseTo(-55.52, 2);
    expect(ray([-55, 0.4, 17], [-56, 0.4, 17]).point?.[0]).toBeCloseTo(-55.28, 2);
    expect(ray([-55.4, 1, 17], [-55.4, 0.5, 17]).point?.[1]).toBeCloseTo(0.8, 2);
    const { ids } = buildColliders(world, [keepOut], { trellis: null, ferryPose: null });
    const hit = up(-56);
    expect(hit.id).toBe(ids.get(keepOut.name));
    expect(hit.point?.[1]).toBeCloseTo(0.8, 2);
});
