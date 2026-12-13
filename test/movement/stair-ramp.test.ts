import { expect, it } from 'vitest';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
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
