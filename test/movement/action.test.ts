import { beforeAll, describe, expect, it } from 'vitest';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { Controller } from '../../engine-tests/movement/src/controller.mjs';
import { buildCourse } from '../../engine-tests/movement/src/course.mjs';
import { dirOf } from '../../engine-tests/movement/src/math.mjs';
import { buildColliders, GreyWorld, trellisOf } from '../../engine-tests/greybox/src/world.mjs';
import { structureCollision } from '../../engine-tests/greybox/src/world-collision.mjs';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';

const dt = 1 / 60;
const options = { runningArms: { radius: 0.4, height: 0.73, walkSpeed: 1.81 } };
let course: ReturnType<typeof buildCourse>;
let bakery: GreyWorld;

beforeAll(async () => {
    const ammo = await loadAmmo();
    course = buildCourse(new AmmoWorld(ammo));
    const built = readWorld('low');
    // The bakery's ladder belongs to the way-in pack.
    const parts = structureCollision(built.collision, built.collisionBytes)
        .filter(part => part.place === 'bakery' || part.place === 'way-in');
    bakery = new GreyWorld(ammo);
    buildColliders(bakery, parts, { trellis: trellisOf(), ferryPose: null });
});

// Drive into the face past the first contact. Oblique motion can slide along the face.
function approach(name: string, speed: number, yaw: number) {
    const table = name === 'bakery.table';
    const child = new Controller(table ? bakery : course.w, options);
    // Plum's bakery v33 (aw-haven-bakery-v6 8.0.0, 13 Dec): the worktable spans x -24.83 to -24.07 and its near face
    // is at z 3.66, 0.80 m above the floor at 0.15. The child starts 1.47 m short of it, as with the old table.
    const [x, floor, z] = table ? [-24.45, 0.15, 2.19] : (course.spots as Record<string, { pos: number[] }>)[name].pos;
    const front = table ? 3.66 : 6;
    const dir = dirOf(yaw);
    const wish = [speed * dir[0], speed * dir[2]];
    child.place([x - dir[0] * (front - z), floor + 0.02, z], yaw);
    expect(child.availableAction()).toBeNull();
    const ticks = Math.ceil((front - z) / (speed * dt));
    for (let i = 0; i < ticks; i++) {
        child.step(dt, { wish, action: i === 0 }); // A press out of reach must not queue a climb.
        expect(child.mode).toBe('ground');
        expect(Math.abs(child.pos[1] - floor)).toBeLessThan(0.01);
        expect(child.depth).toBeLessThan(0.001);
    }
    const stop = child.pos.slice();
    const gap = front - stop[2];
    expect(gap).toBeGreaterThan(0.27);
    expect(gap).toBeLessThan(0.42);
    expect(Math.abs(stop[0] - x)).toBeLessThan(0.08);
    for (let i = 0; i < 30; i++) child.step(dt);
    expect(Math.hypot(child.pos[0] - stop[0], child.pos[2] - stop[2])).toBeLessThan(0.001);
    expect(child.mode).toBe('ground');
    return child;
}

for (const speed of [1.8, 3.5]) for (const angle of [0, 18]) {
    describe(`approaching at ${speed} m/s, ${angle} degrees`, () => {
        for (const rise of [0.5, 0.8, 1, 1.3, 1.335, 'bakery.table'] as const) {
            const name = typeof rise === 'number' ? 'ledge-' + rise : rise;
            it(`stops beside ${name} and pulls up only on action`, () => {
                const child = approach(name, speed, angle);
                expect(child.availableAction()).toBe('mantle');
                child.step(dt, { action: true });
                expect(child.mode).toBe('mantle');
                expect(child.availableAction()).toBeNull();
                for (let i = 0; i < 150; i++) child.step(dt);
                expect(child.mode).toBe('ground');
                expect(Math.abs(child.pos[1] - (typeof rise === 'number' ? rise : 0.95))).toBeLessThan(0.01);
            });
        }
    });
}

it.each(['wall-1.5', 'low-roof', 'thin-ledge', 'rail'])('offers no action and refuses a press at %s', name => {
    const child = approach(name, 1.8, 0);
    expect(child.availableAction()).toBeNull();
    child.step(dt, { action: true });
    expect(child.mode).toBe('ground');
    expect(child.pos[1]).toBeLessThan(0.01);
});

it('requires facing the ledge and gives Jump priority even when Action is also pressed', () => {
    const child = approach('ledge-1', 1.8, 0);
    child.step(dt, { yaw: 180 });
    expect(child.availableAction()).toBeNull();
    child.step(dt, { action: true });
    expect(child.mode).toBe('ground');
    child.step(dt, { yaw: 0 });
    expect(child.availableAction()).toBe('mantle');
    child.step(dt, { jump: true, action: true });
    expect(child.mode).toBe('air');
    expect(child.availableAction()).toBeNull();
    child.step(dt, { action: true });
    expect(child.mode).toBe('air');
});

it.each(['foot', 'top'])('the bakery trellis waits for one action at its %s, including when standing still', end => {
    const child = new Controller(bakery, options);
    const up = end === 'foot';
    child.place(up ? [-19.8, 0.05, -2.6] : [-21.53, 3.63, -2.6], up ? -90 : 90);
    for (let i = 0; i < 120; i++) {
        child.step(dt, { wish: [up ? -1.8 : 1.8, 0] });
        expect(child.mode).toBe('ground');
        expect(child.task).toBeNull();
        if (i === 10) {
            const at = child.pos.slice();
            for (let j = 0; j < 30; j++) child.step(dt);
            expect(child.liningUp).toBe(false);
            expect(Math.hypot(child.pos[0] - at[0], child.pos[2] - at[2])).toBeLessThan(0.001);
        }
    }
    for (let i = 0; i < 30; i++) child.step(dt);
    expect(child.availableAction()).toBe('climb');
    child.step(dt, { action: true });
    expect(child.availableAction()).toBeNull();
    for (let i = 0; i < 30; i++) child.step(dt);
    expect(child.mode).toBe('climb');
    expect(child.task?.phase).toBe(up ? 'on_bottom' : 'on_top');
});
