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

it('recognises a full landing just before rescue without saving the brief contact', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([3, 0.5, 1]), { pos: [0, -0.5, 0] });
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    walk.place([2, 0.01, 0], 0);
    // The capsule has just cleared an edge between two steady-footing checks.
    const falling = Object.assign(walk, { fellFrom: 0.6, fallTime: 1.94, needsLanding: true });
    const { child } = walk.step(dt, idle, null);
    expect(walk.respawned).toBe(false);
    expect(child.position[0]).toBeCloseTo(2);
    expect(falling.fallTime).toBe(0);
    expect(walk.safe?.position[0]).toBeCloseTo(0);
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

it.each([0.4, 0.795, 0.95])('rescues a fall onto a sliver outside the dock after a %f m drop', async drop => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.5, 1]), { pos: [0, -0.5, 0] });
    // A 24 cm wide beam catches the centre. The foot rolls down the
    // edge before leaving it, so in the shallowest case less than a
    // step remains in air. The deepest rises above both cuts on lips.
    world.add(world.box([0.12, 0.5, 2]), { pos: [0, -drop - 0.5, drop === 0.4 ? 3.7 : 3] });
    if (drop > 0.8) {
        for (let i = 0; i < 3; i++) {
            world.add(world.box([0.12, 0.5, 1]), { pos: [0, -1.25 + i * 0.2, 3.25 + i * 0.4] });
        }
    }
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    const returns = [];
    let left = -1, lowest = 0;
    for (let i = 0; i < 300; i++) {
        const { child } = walk.step(dt, i < 115 ? forward : idle, null);
        if (!child.grounded && left < 0) {
            left = i;
            if (drop === 0.4) expect(child.position[1]).toBeLessThan(-0.1);
        }
        lowest = Math.min(lowest, child.position[1]);
        if (i === 120) {
            expect(child.grounded).toBe(true);
            expect(child.position[1]).toBeCloseTo(drop > 0.8 ? -0.346 : 0.004 - drop, 2);
        }
        if (walk.respawned) {
            returns.push(i - left);
            expect(child.position[1]).toBeCloseTo(0, 2);
            expect(child.position[2]).toBeLessThan(0.65);
        }
    }
    expect(left).toBeGreaterThan(0);
    expect(lowest).toBeLessThan(-drop + 0.01);
    if (drop < 0.8) expect(lowest).toBeGreaterThan(-0.8);
    expect(returns).toEqual([117]);
});

it.each([0.12, 1])('only restarts the clock on a supported jump from a lower floor of half-width %f', async width => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.5, 1]), { pos: [0, -0.5, 0] });
    world.add(world.box([width, 0.5, 8]), { pos: [0, -1.295, 9] });
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    const returns = [];
    let jumps = 0;
    for (let i = 0; i < 210; i++) {
        // Buffer a jump just before each landing, leaving no steady ticks between jumps.
        const jump = i === 60 || i === 110 || i === 158;
        const { child } = walk.step(dt, { ...forward, jump }, null);
        if (child.position[1] < -0.7 && child.velocity[1] > 3) jumps++;
        if (walk.respawned) returns.push(i);
    }
    expect(jumps).toBeGreaterThanOrEqual(2);
    if (width === 1) expect(returns).toEqual([]);
    else expect(returns).toHaveLength(1);
});

// A jump can land on the rounded contact of the capsule, outside a
// crate's vertical projection. Repeat it on a beam with the same profile
// to prove the rounded contact alone does not call off a rescue.
it.each([[5, 1], [8, 1], [11, 1], [8, 0.12]])('hops down after %i ticks to a rim of half-width %f', async (approach, width) => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.5, 1]), { pos: [0, -0.5, 0] });
    world.add(world.box([width, 0.5, 0.4]), { pos: [0, -1.1, 1.4] });
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    const returns = [];
    for (let i = 0; i < 180; i++) {
        const { child } = walk.step(dt, { ...(i < approach + 11 ? forward : idle), jump: i === approach }, null);
        if (i === 30) expect(child.jumping).toBe(true);
        if (walk.respawned) returns.push(i - approach);
        if (i === 100 || (i > 100 && width === 1)) {
            expect(child.grounded).toBe(true);
            expect(child.position[1]).toBeLessThan(-0.5);
            expect(child.position[2]).toBeGreaterThan(1.5);
        }
    }
    expect(returns).toEqual(width === 1 ? [] : [117]);
    expect(walk.safe?.position[1]).toBeCloseTo(0, 2);
});

it('keeps a level jump at a platform edge on the platform', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.5, 1]), { pos: [0, -0.5, 0] });
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    walk.place([0, 0.01, 0.9], 0);
    for (let i = 0; i < 240; i++) {
        const { child } = walk.step(dt, { ...idle, jump: i === 0 }, null);
        if (i === 20) expect(child.position[1]).toBeGreaterThan(0.7);
        expect(walk.respawned).toBe(false);
        expect(child.position[2]).toBeCloseTo(0.9);
    }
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

it('returns at the dock cut even when that tick lands on a broad rock', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.5, 1]), { pos: [0, -0.5, 0] });
    world.add(world.box([1, 0.5, 1]), { pos: [20, -0.995, 13] });
    const walk = new IslandWalk(world);
    walk.place([0, 0.01, 0], 0);
    walk.place([20, 0.01, 13], 0);
    for (let i = 0; i < 18; i++) walk.step(dt, idle, null);
    expect(walk.respawned).toBe(false);
    const { child } = walk.step(dt, idle, null);
    expect(walk.respawned).toBe(true);
    expect(child.position[0]).toBeCloseTo(0);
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

// Two identical broad landings at different elevations. Only the staircase
// at the side gives the child a route out. No dependence on sea level, the
// material underfoot, or how long he happens to stay still on the first hit.
it.each([0, 22])('only ends a long fall on a floor with an exit from a %i m plateau', async top => {
    const ammo = await loadAmmo();
    for (const stairs of [false, true]) for (const buffered of [false, true]) {
        const world = new AmmoWorld(ammo);
        const floor = (x: number, y: number, z: number, a: number, b: number) =>
            world.add(world.box([a, 0.25, b]), { pos: [x, top + y - 0.25, z] });
        floor(0, 0, 0, 2, 2);
        floor(0, -4.5, 4.5, 2, 2.5);
        if (stairs) {
            floor(2.8, -4.5, 5.5, 0.8, 1.5);
            for (let i = 1; i <= 18; i++) floor(2.8, -4.5 + 0.25 * i, 4.2 - 0.6 * (i - 1), 0.8, 0.3);
            floor(2.8, 0, -7, 0.8, 0.7);
            floor(0, 0, -4.5, 2, 2.5);
        }
        const walk = new IslandWalk(world);
        walk.place([0, top + 0.015, 0], 0);
        const returns = [];
        let savedLow = false, touched = false, bounced = false, finalY = top;
        for (let tick = 0; tick < 330; tick++) {
            const { child } = walk.step(dt, { ...idle, walk: +(tick < 140), jump: buffered && tick === 132 }, null);
            if (child.position[1] < top - 4) {
                touched = true;
                if (child.velocity[1] > 3) bounced = true;
            }
            finalY = child.position[1];
            if (walk.safe && walk.safe.position[1] < top - 4) savedLow = true;
            if (walk.respawned) returns.push(tick);
        }
        expect(touched).toBe(true);
        expect(bounced).toBe(buffered);
        expect(savedLow).toBe(stairs);
        expect(returns).toEqual(stairs ? [] : [195]);
        expect(finalY).toBeCloseTo(stairs ? top - 4.5 : top, 2);
    }
});
