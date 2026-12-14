import { expect, it } from 'vitest';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';

it('clears a single wall with the running hands and passes a narrow opening at both speeds', async () => {
    const w = new AmmoWorld(await loadAmmo());
    w.add(w.box([6, 0.5, 12]), { pos: [0, -0.5, 0], tag: 'ground' });
    w.add(w.box([0.1, 2, 3]), { pos: [0.42, 2, 0], tag: 'wall' });
    w.add(w.box([0.1, 2, 1]), { pos: [-0.42, 2, -1.5], tag: 'wall' });
    const motion = new IslandWalk(w);
    const sample = {turn: 0, walk: 1, run: true, jump: false, held: false, lookYaw: 0, lookPitch: 0, distanceIndex: 0};
    motion.place([-1.4, 0.01, 1.6], 65);
    let frame = motion.step(0, sample, null);
    for (let i = 0; i < 45; i++) frame = motion.step(1/60, sample, null);
    expect(0.32 - frame.child.position[0]).toBeGreaterThanOrEqual(0.393);
    expect(frame.child.position[2]).toBeGreaterThan(2.3); // Slide along the wall.
    for (const run of [false, true]) {
        motion.place([0, 0.01, 1.5], 180);
        for (let i = 0; i < 150; i++) {
            frame = motion.step(1 / 60, { ...sample, run }, null);
            expect(frame.capsuleDepth).toBeLessThan(0.001);
        }
        expect(frame.child.grounded).toBe(true);
        expect(frame.child.position[2]).toBeLessThan(-2.7); // 0.64 m between the two walls.
    }
});

it.each([0.64, 0.803])('runs past a short opposite jamb after sliding diagonally into the long wall in a %s m opening', async width => {
    const w = new AmmoWorld(await loadAmmo());
    w.add(w.box([8, 0.5, 12]), { pos: [0, -0.5, 0], tag: 'ground' });
    w.add(w.box([0.1, 2, 3]), { pos: [width / 2 + 0.1, 2, 0], tag: 'wall' });
    w.add(w.box([0.1, 2, 0.06]), { pos: [-width / 2 - 0.1, 2, -0.56], tag: 'wall' });
    const child = new IslandWalk(w);
    const run = { turn: 0, walk: 1, run: true, jump: false, held: false, lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
    child.place([0, 0.01, 1.5], 151);
    let frame = child.step(0, run, null);
    for (let i = 0; i < 120; i++) frame = child.step(1 / 60, run, null);
    expect(frame.child.grounded).toBe(true);
    expect(frame.child.position[2]).toBeLessThan(-2.7);
});
