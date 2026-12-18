import { expect, it } from 'vitest';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { groundGait } from '../../src/game/morning/ground-gait.ts';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';

// The Node terrain already has smoothed steps. Give the morning builder the
// diagonal flight at the cart as individual treads, as it gets them in game.
function millSteps() {
    const positions = [], indices = [];
    for (let i = 0; i < 10; i++) {
        const corner = positions.length / 3;
        const start = i === 0 ? 0 : 0.8 + (i - 1) * 0.4;
        const end = 0.8 + i * 0.4;
        for (const [down, across] of [[start, 0], [start, 3], [end, 3], [end, 0]]) {
            positions.push(-82.24 + (down - across) * Math.SQRT1_2, 11.95 - i * 0.18,
                -40.05 + (down + across) * Math.SQRT1_2);
        }
        indices.push(corner, corner + 1, corner + 2, corner, corner + 2, corner + 3);
    }
    return { name: 'island.steps.collision', positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

it('walks past the sack cart without catching on the top of the fitted ramp', async () => {
    const built = readWorld('high');
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes,
        [millSteps()], [], ['windmill']);
    expect(world.ids.has('windmill_works_oak_frame')).toBe(true);
    expect(world.ids.has('island.steps.ramp')).toBe(true);
    // The cart sits beside a landing just above the last stone.
    world.add(world.box([6, 0.5, 4]), { pos: [-82, 11.52, -40] });
    const walk = new IslandWalk(world);
    walk.place([-82.16, 12.022, -40.422], 104);
    const idle = { walk: 0, turn: 0, run: false, jump: false, held: false, lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
    for (let i = 0; i < 40; i++) walk.step(1 / 60, idle, null);
    let lastX = -82.16;
    for (let i = 0; i < 90; i++) {
        const frame = walk.step(1 / 60, { ...idle, walk: 1 }, null);
        expect(frame.child.grounded).toBe(true);
        expect(frame.capsuleDepth).toBeLessThan(0.001);
        expect(frame.child.position[0] - lastX).toBeGreaterThan(i < 2 ? 0 : 0.01);
        lastX = frame.child.position[0];
    }
    expect(lastX + 82.16).toBeGreaterThan(2.4);
});

it('crosses the three pier boxes in both directions and leaves stair mode on each landing', async () => {
    const tier = 'high', built = readWorld(tier);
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
    const idle = { walk: 0, turn: 0, run: false, jump: false, held: false, lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
    // Formerly the north side of the second tread blocked the whole crossing.
    for (const run of [false, true]) for (const dir of [1, -1]) {
        const walk = new IslandWalk(world);
        const stride = { speed: run ? 2.29 : 0.73, cycles: 2, duration: 1, offset: 0 };
        const gait = groundGait({ walk: stride, run: stride });
        walk.place(dir > 0 ? [23.2, 0.05, 12.35] : [26.2, 1.05, 12.35], 90 * dir);
        for (let i = 0; i < 20; i++) walk.step(1 / 60, idle, null);
        const treads = new Set<number>();
        const steps: number[] = [];
        let previous = -1;
        let x = 0;
        for (let i = 0; i < (run ? 57 : 100); i++) {
            const { child } = walk.step(1 / 60, { ...idle, walk: 1, run }, null);
            x = child.position[0];
            expect(child.grounded).toBe(true);
            expect(child.onStairs).toBe(x >= 24 && x < 25);
            const move = gait.step(1 / 60, child);
            expect(move.clip.startsWith('stairs_')).toBe(child.onStairs);
            if (child.onStairs) {
                expect(move.clip).toBe(run ? 'stairs_run' : 'stairs_walk');
                treads.add(Math.round(child.tread!.index));
            }
            const foot = move.planted.indexOf(true);
            if (foot >= 0 && foot !== previous) {
                if (child.tread) steps.push(i);
                previous = foot;
            }
        }
        expect([...treads]).toEqual(dir > 0 ? [1, 2, 3] : [3, 2, 1]);
        // The body clears all three boxes while the feet take
        // alternate treads, including the approach and departure.
        expect(steps.length).toBeGreaterThanOrEqual(2);
        for (let i = 1; i < steps.length; i++) {
            const frames = steps[i] - steps[i - 1];
            expect(frames).toBeGreaterThanOrEqual(run ? 10 : 19);
            expect(frames).toBeLessThanOrEqual(run ? 13 : 24);
        }
        expect((x - 24.5) * dir).toBeGreaterThan(1);
    }
});
