import { expect, it } from 'vitest';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { angleBetween, headingOf } from '../../engine-tests/movement/src/math.mjs';
import { DISTANCES, ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';

const dt = 1 / 60;
const clear = { sweepSphere: () => ({ hit: false }), ray: () => ({ hit: false }) };
const standing = { pos: [0, 0, 0], yaw: 179, moving: false, turning: false, sharedHeight: true };

it('honours both desktop tilt stops and frames the child above the caption throughout a drag', async () => {
    const floor = new AmmoWorld(await loadAmmo());
    floor.add(floor.box([32, 0.5, 32]), { pos: [0, -0.5, 0], tag: 'ground' });
    for (const world of [clear, floor]) for (const distance of DISTANCES) {
        const camera = new ViewCamera(world, { distance });
        let view = camera.update(0, standing);
        for (const step of [-1, 1]) {
            for (let i = 0; i < 125; i++) {
                view = camera.update(dt, standing, i < 95 ? { held: true, lookPitch: step } : {});
                expect(camera.screenOf(view.pos, view.look, standing.pos)?.y).toBeLessThan(0.74);
                expect(camera.screenOf(view.pos, view.look, [0, 1.46, 0])?.y).toBeGreaterThan(0.03);
                if (world === floor) expect(view.pos[1]).toBeGreaterThanOrEqual(0.18);
            }
            expect(view.tilt).toBeCloseTo((step < 0 ? -30 : 60) - 18.7);
            if (world === clear) expect(view.pitch).toBeCloseTo(step < 0 ? 30 : -60);
        }
    }
});

it('preserves the original touch orbit, including a swipe before the first stick movement', () => {
    for (const touchFollow of [false, true]) {
        const camera = new ViewCamera(clear);
        const target = { ...standing, touchFollow };
        let view = camera.update(0, target, { held: true, lookPitch: -90, touchOrbit: true });
        for (let i = 0; i < 90; i++) view = camera.update(dt, target, { touchOrbit: !touchFollow });
        expect(view.tilt).toBeCloseTo(-48.7);
        expect(view.pitch).toBeCloseTo(30);
        expect(view.look[1]).toBeCloseTo(1.75);
        expect(view.eyeBehind).toBeUndefined();
    }
});

it('reports the actual eye bearing through the dock turn even after the return spring has stopped', async () => {
    const built = readWorld('low');
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, [], [], ['way-in']);
    const camera = new ViewCamera(world);
    const walk = new IslandWalk(world);
    walk.place([30, 1.034, 12.3], -88.36);
    const idle = { turn: 0, walk: 0, run: false, jump: false, held: false, lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
    let frame = walk.step(0, idle, null);
    for (let i = 0; i < 60; i++) frame = walk.step(dt, idle, null);
    expect(frame.camera.eyeBehind).toBe(true);
    for (const [lookYaw, lookPitch] of [[90.2, 0], [89.76, 0], [0, -28], [0, 44]]) {
        frame = walk.step(dt, { ...idle, held: true, lookYaw, lookPitch }, null);
        for (let i = 0; i < 51; i++) frame = walk.step(dt, { ...idle, held: i < 9 }, null);
        const { pos, look } = frame.camera;
        const [x, y, z] = frame.drawn;
        expect(camera.screenOf(pos, look, frame.drawn)?.y).toBeLessThan(0.75);
        expect(camera.screenOf(pos, look, [x, y + 1.46, z])?.y).toBeGreaterThan(0.03);
        expect(frame.camera.eyeBehind).toBe(false);
    }
    let delayed = false, reached = false;
    for (let i = 0; i < 255; i++) {
        frame = walk.step(dt, { ...idle, walk: i < 85 || i >= 106 ? 1 : 0 }, null);
        const { drawn, camera: view, child } = frame;
        const bearing = headingOf(drawn[0] - view.pos[0], drawn[2] - view.pos[2]);
        const behind = Math.abs(angleBetween(child.facing, bearing)) <= 5;
        expect(view.eyeBehind).toBe(behind);
        if (!view.settling && !behind) delayed = true;
        if (delayed && behind) reached = true;
    }
    expect(delayed).toBe(true);
    expect(reached).toBe(true);
});
