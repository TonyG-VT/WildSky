import { expect, it } from 'vitest';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';

const dt = 1 / 60;
const idle = { walk: 0, turn: 0, run: false, jump: false, held: false, lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
const forward = { ...idle, walk: 1 };

it('rejects brief contacts and ground with a missing corner, then accepts a steady landing', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.5, 1]), { pos: [0, -0.5, 0] });
    // A cross has a floor under the centre and all four axes, but no corners.
    world.add(world.box([1, 0.5, 0.12]), { pos: [4, -0.5, 0] });
    world.add(world.box([0.12, 0.5, 1]), { pos: [4, -0.5, 0] });
    world.add(world.box([1, 0.5, 1]), { pos: [8, -0.5, 0] });
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    for (let i = 0; i < 30; i++) walk.step(dt, idle, null);
    walk.place([4, 0.01, 0], 0);
    for (let i = 0; i < 30; i++) walk.step(dt, idle, null);
    expect(walk.safe?.position[0]).toBeCloseTo(0);
    walk.place([8, 0.01, 0], 0);
    walk.step(dt, idle, null);
    expect(walk.safe?.position[0]).toBeCloseTo(0);
    for (let i = 0; i < 30; i++) walk.step(dt, idle, null);
    expect(walk.safe?.position[0]).toBeCloseTo(8);
});

it.each([-1, 1])('returns once, back from the edge, until walk %i is released or reversed', async direction => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.5, 1]), { pos: [0, -0.5, 0] });
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    const held = { ...forward, walk: direction, run: true };
    let returns = 0, left = -1, back = 0;
    for (let i = 0; i < 360; i++) {
        const { child } = walk.step(dt, held, null);
        if (!child.grounded && left < 0) left = i;
        if (walk.respawned) {
            returns++;
            expect(left).toBeGreaterThan(0);
            expect(i - left).toBeLessThanOrEqual(120);
            back = child.position[2];
            expect(Math.abs(back)).toBeLessThan(0.65);
        }
        if (returns) {
            expect(child.grounded).toBe(true);
            expect(child.position[2]).toBeCloseTo(back);
        }
    }
    expect(returns).toBe(1);
    if (direction === 1) walk.step(dt, idle, null);
    expect(walk.step(dt, forward, null).child.position[2]).toBeGreaterThan(back);
});

it.each([
    { side: 1, input: forward, device: 'W' },
    { side: -1, input: forward, device: 'W' },
    { side: -1, input: { ...idle, stick: { x: 0, y: 0.6 } }, device: 'stick' },
])('rescues a child wedged below the broken boards from side $side with $device held', async ({ side, input }) => {
    const built = readWorld('high');
    // c20 moved the broken boards from the way-in pack into the island's drawn ground and rock. These tier meshes
    // match the island glb's island.ground.collision and island.rock.collision nodes, triangle for triangle.
    const bytes = built.islandCollisionBytes;
    const island = built.collision.islandTiers.high.meshes
        .filter((m: { name: string }) => m.name === 'island.ground' || m.name === 'island.rock')
        .map((m: { name: string, positions: number[], indices: number[] }) => ({
            name: `${m.name}.collision`,
            positions: new Float32Array(bytes.buffer, bytes.byteOffset + m.positions[0], m.positions[1]),
            indices: new Uint32Array(bytes.buffer, bytes.byteOffset + m.indices[0], m.indices[1]),
        }));
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, island, [], ['way-in']);
    const walk = new IslandWalk(world);
    walk.place([side > 0 ? 21.3 : 18.9, 0.02, 13], -90 * side);
    for (let i = 0; i < 40; i++) walk.step(dt, idle, null);
    let returns = 0, lowest = 0, fell = -1;
    for (let i = 0; i < 360; i++) {
        const { child } = walk.step(dt, input, null);
        if (fell < 0 && !child.grounded && child.position[1] < -0.1) fell = i;
        lowest = Math.min(lowest, child.position[1]);
        if (walk.respawned) {
            returns++;
            expect(i - fell).toBe(117);
        }
        if (returns) {
            expect(child.grounded).toBe(true);
            expect(child.position[1]).toBeCloseTo(0, 1);
            expect((child.position[0] - 20) * side).toBeGreaterThan(0.7);
        }
    }
    expect(lowest).toBeLessThan(-0.8);
    expect(returns).toBe(1);
});

it('ends a fall on a narrow walkway even if it is too narrow to become a return spot', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.5, 1]), { pos: [0, -0.5, 0] });
    world.add(world.box([0.31, 0.5, 2]), { pos: [0, -1.5, 3] });
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    for (let i = 0; i < 40; i++) walk.step(dt, idle, null);
    for (let i = 0; i < 80; i++) walk.step(dt, forward, null);
    for (let i = 0; i < 180; i++) {
        const { child } = walk.step(dt, idle, null);
        expect(walk.respawned).toBe(false);
        if (i > 60) {
            expect(child.grounded).toBe(true);
            expect(child.position[1]).toBeCloseTo(-1, 1);
        }
    }
    expect(walk.safe?.position[1]).toBeCloseTo(0, 1);
});
