import { expect, it } from 'vitest';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';

it('keeps the well cover and stone banks in the morning world, with clear paths between planted beds', async () => {
    const built = readWorld('low');
    const quad = (name: string, positions: number[], indices: number[]) => ({
        name, positions: Float32Array.from(positions), indices: Uint32Array.from(indices),
    });
    // The two plots share a render mesh. Texture seams also duplicate vertices in that mesh.
    const bed = quad('island.beds.soil', [
        0, 0.2, 0, 1, 0.3, 1, 1, 0.2, 0, 0, 0.2, 0, 0, 0.2, 1, 1, 0.3, 1,
        3, 0.2, 0, 3, 0.3, 1, 4, 0.2, 0,
    ], [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes,
        [bed], [], ['square', 'water']);
    // The v38 well has solid roof tiles and a winch above the shaft. Probe each layer separately.
    const roof = world.ray([-56, 6.5, 17], [-56, 0.1, 17]);
    expect(world.infoOf(roof.id)?.part).toBe('square.solid.well-terracotta');
    const winch = world.ray([-56, 2, 17], [-56, 0.1, 17]);
    expect(world.infoOf(winch.id)?.part).toBe('square.solid.well-winch-parts-wood-hewn');
    const well = world.ray([-56, 1, 17], [-56, 0.1, 17]);
    expect(world.infoOf(well.id)?.part).toBe('square.well.keep-out');
    expect(well.point[1]).toBeCloseTo(0.74, 2);
    const kerb = world.ray([-45, 0.23, -67], [-46.5, 0.23, -67]);
    expect(world.infoOf(kerb.id)?.part).toBe('water.hill.kerb');
    const spring = world.ray([-78.2828, 20.33, -72.8988], [-78.2828, 19.13, -72.8988]);
    expect(world.infoOf(spring.id)?.part).toBe('water.spring.rim');
    expect(world.ids.has('island.steps.ramp')).toBe(false);
    expect(world.ids.has('water.spring.keep-out')).toBe(false);
    expect(world.ray([-0.5, 0.4, 0.5], [0.5, 0.4, 0.5]).hit).toBe(true);
    expect(world.ray([2, 1, 0.5], [2, 0, 0.5]).hit).toBe(false);
    expect(world.bodies.filter(b => b.tag === 'garden-bed')).toHaveLength(2);
});

it.each(['high', 'low'])('keeps the stream open without dropping unrelated keep-outs on %s', async tier => {
    const built = readWorld(tier);
    const collision = structuredClone(built.collision);
    // A new non-water guard should stay solid without a name whitelist.
    const well = collision.meshes.find((m: { name: string }) => m.name === 'square.well.keep-out');
    well.name = 'square.guard.keep-out';
    const world = buildIslandWorld(await loadAmmo(), collision, built.collisionBytes, [], [], ['square', 'water']);
    expect(world.ids.has('square.guard.keep-out')).toBe(true);
    // c20 omits water.tail.kerb (the drawn bank in the island ground edges the tail race), so check another water wall.
    expect(world.ids.has('water.hill.kerb')).toBe(true);
    expect(world.ids.has('water.tail.keep-out')).toBe(false);
    expect(world.ray([-77.56, 12.15, -45.8], [-77.56, 12.15, -47.2]).hit).toBe(false);
});
