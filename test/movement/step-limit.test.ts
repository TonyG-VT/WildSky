import { beforeAll, expect, it } from 'vitest';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { Controller } from '../../engine-tests/movement/src/controller.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';

let ammo: Awaited<ReturnType<typeof loadAmmo>>;
beforeAll(async () => { ammo = await loadAmmo(); });

function course(top: number, front: number, bevel: number, speed: number, { jump = false, diagonal = false, action = false } = {}) {
    const world = new AmmoWorld(ammo);
    world.add(world.box([7, 0.2, 7]), { pos: [0, -0.2, 0], tag: 'ground' });
    // Approach the left face at x = -1. Its first contact can be well below the full top.
    const profile = [[-1, 0], [1, 0], [1, top], [-1 + bevel, top], [-1, front]];
    const wall = bevel ? world.hull(profile.flatMap(([x, y]) => [[x, y, -2], [x, y, 2]])) :
        world.box([1, top / 2, 2]);
    world.add(wall, { pos: [0, bevel ? 0 : top / 2, 0], tag: 'wall' });
    const floor = world.ray([-3, 2, 0], [-3, -2, 0]);
    const upper = world.ray([0, 2, 0], [0, -2, 0]);
    expect(floor.hit && upper.hit).toBe(true);
    expect(4 * (floor.fraction - upper.fraction)).toBeCloseTo(top, 2);
    const child = new Controller(world);
    child.place([jump ? -1.60 : -2.10, 0.01, 0], 90);
    const wish = diagonal ? [speed / Math.sqrt(2), speed / Math.sqrt(2)] : [speed, 0];
    let mantled = false, airborne = false, heightBesideFace = 0;
    for (let i = 0; i < 150; i++) {
        child.step(1 / 60, { wish, jump: jump && i === 5, action: action && !mantled && child.availableAction() === 'mantle' });
        if (Math.abs(child.pos[2]) < 1.75) heightBesideFace = Math.max(heightBesideFace, child.pos[1]);
        mantled ||= child.mode === 'mantle';
        airborne ||= !child.grounded;
    }
    return { x: child.pos[0], z: child.pos[2], mantled, airborne, heightBesideFace };
}

it.each([1.8, 3.5])('stops at both straight and bevelled 35 cm kerbs at %s m/s', speed => {
    expect(course(0.35, 0.35, 0, speed).x).toBeLessThan(-1.25);
    expect(course(0.35, 0.265, 0.22, speed).x).toBeLessThan(-1.25);
    expect(course(0.30, 0.25, 0.22, speed).x).toBeGreaterThan(1);
    expect(course(0.35, 0, 0.60, speed).x).toBeGreaterThan(1); // Continuous 30° grade.
});

it('jumps over a tall kerb and pulls up an 80 cm wall with Action', () => {
    const jump = course(0.35, 0.265, 0.22, 1.8, { jump: true });
    expect(jump.airborne).toBe(true);
    expect(jump.x).toBeGreaterThan(1);
    expect(course(0.8, 0.8, 0, 1.8, { action: true }).mantled).toBe(true);
});

it('crosses between level stepping stones while the centre ray sees the streambed', () => {
    const world = new AmmoWorld(ammo);
    world.add(world.box([4, 0.15, 2]), { pos: [0, -0.365, 0], tag: 'ground' });
    world.add(world.box([1, 0.20, 1]), { pos: [-1.20, -0.10, 0], tag: 'ledge' });
    // A 20 cm gap separates the first stone from this bevelled bank.
    const profile = [[0, -0.215], [2, -0.215], [2, 0.095], [0.15, 0.095], [0, 0.04]];
    const stone = world.add(world.hull(profile.flatMap(([x, y]) => [[x, y, -1], [x, y, 1]])), { tag: 'ledge' });
    const child = new Controller(world);
    child.place([-0.75, 0.11, 0]);
    let lowestFoot = Infinity;
    for (let i = 0; i < 75; i++) {
        child.step(1 / 60, { wish: [1.8, 0] });
        lowestFoot = Math.min(lowestFoot, child.pos[1]);
    }
    expect(child.pos[0]).toBeGreaterThan(1.25);
    expect(child.groundId).toBe(stone);
    expect(lowestFoot).toBeGreaterThan(0.04);
});

it('slides a running child along the kerb and releases the side at its open end', () => {
    const route = course(0.35, 0.265, 0.22, 3.5, { diagonal: true });
    expect(route.heightBesideFace).toBeLessThan(0.29);
    expect(route.z).toBeGreaterThan(3);
    expect(route.x).toBeGreaterThan(-0.50);
});
