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
            expect(i - left).toBe(117);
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
    [19.30, -0.449, 12, true],
    [20.70, -0.449, 14, true],
    [20, -0.45, 13, false],
    [20, -0.40, 13, false],
    [19.29, -0.449, 13, false],
    [20.71, -0.449, 13, false],
    [20, -0.449, 11.99, false],
    [20, -0.449, 14.01, false],
] as const)('returns immediately only on a downward crossing inside the dock at (%f, %f, %f)', async (x, y, z, returns) => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.5, 1]), { pos: [0, -0.5, 0] });
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    const saved = walk.safe;
    if (!saved) throw new Error('No saved footing on the starting platform');
    walk.place([x, y, z], 90);
    const { child } = walk.step(dt, idle, null);
    expect(walk.respawned).toBe(returns);
    if (returns) saved.position.forEach((v, i) => expect(child.position[i]).toBeCloseTo(v, 6));
    else expect(child.position[1]).toBeLessThan(y);
});

const approaches = (['high', 'low'] as const).flatMap(tier =>
    [1, -1].flatMap(side => [
        { tier, side, input: forward, device: 'W' },
        { tier, side, input: { ...idle, stick: { x: 0, y: 0.6 } }, device: 'stick' },
    ]));
it.each(approaches)('returns once at the $tier dock from side $side with $device held', async ({ tier, side, input }) => {
    const built = readWorld(tier);
    // The island's tier meshes supply the drawn ground and rock underneath the way in.
    const bytes = built.islandCollisionBytes;
    const island = built.collision.islandTiers[tier].meshes
        .filter((m: { name: string }) => m.name === 'island.ground' || m.name === 'island.rock')
        .map((m: { name: string, positions: number[], indices: number[] }) => ({
            name: `${m.name}.collision`,
            positions: new Float32Array(bytes.buffer, bytes.byteOffset + m.positions[0], m.positions[1]),
            indices: new Uint32Array(bytes.buffer, bytes.byteOffset + m.indices[0], m.indices[1]),
        }));
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, island, [], ['way-in']);
    const walk = new IslandWalk(world);
    walk.place([side > 0 ? 22.45 : 17.55, 0.015, 13], -90 * side);
    for (let i = 0; i < 40; i++) walk.step(dt, idle, null);
    let returns = 0, lowest = 0, fell = -1;
    for (let i = 0; i < 360; i++) {
        const { child } = walk.step(dt, input, null);
        if (fell < 0 && !child.grounded && child.position[1] < -0.1) fell = i;
        lowest = Math.min(lowest, child.position[1]);
        if (walk.respawned) {
            returns++;
            expect(fell).toBeGreaterThanOrEqual(0);
            expect(i - fell).toBeLessThan(1.95 / dt);
        }
        if (returns) {
            expect(child.grounded).toBe(true);
            expect(child.position[1]).toBeCloseTo(0, 1);
            expect((child.position[0] - 20) * side).toBeGreaterThan(0.7);
        }
    }
    // The crossing step already reports the saved position, so the last fall sample is just above the cut.
    expect(lowest).toBeLessThan(-0.35);
    expect(lowest).toBeGreaterThan(-0.45);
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
