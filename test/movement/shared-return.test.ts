// The turn back to the default view and the body's own turn share 180°/s.
// The body is not slowed, and the return starts on the first moving frame.
import { expect, it } from 'vitest';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';
import { CAM_MASK } from '../../engine-tests/movement/src/camera.mjs';
import { angleBetween, wrapDeg } from '../../engine-tests/movement/src/math.mjs';

const stub = { sweepSphere: () => ({ hit: false }), ray: () => ({ hit: false }) };
const DT = 1 / 60;

it('keeps a turning return inside 180 degrees a second and starts at once', () => {
    const camera = new ViewCamera(stub);
    const target = { pos: [0, 0, 0], yaw: 0, moving: false, turning: false, touchFollow: false };
    camera.update(0, target);
    camera.update(DT, target, { held: true, lookYaw: 150 });
    expect(camera.lookYaw).toBeCloseTo(150, 4);
    let previous = camera.pose!.yaw;
    let maxStep = 0;
    let first = true;
    for (let i = 0; i < 180; i++) {
        target.yaw = wrapDeg(target.yaw - 2);
        target.moving = true;
        target.turning = true;
        const before = camera.lookYaw;
        const view = camera.update(DT, target, { held: false });
        const step = Math.abs(angleBetween(previous, view.yaw));
        maxStep = Math.max(maxStep, step);
        if (first) {
            expect(view.lookYaw).not.toBeCloseTo(before, 5);
            first = false;
        }
        expect(step).toBeLessThanOrEqual(180 * DT + 0.02);
        previous = view.yaw;
    }
    expect(maxStep).toBeGreaterThan(2);
    expect(camera.lookYaw).toBe(0);
    expect(Math.abs(angleBetween(camera.pose!.yaw, target.yaw))).toBeLessThan(1);
});

it('does not return the view while the tablet follow is on', () => {
    const camera = new ViewCamera(stub);
    const target = { pos: [0, 0, 0], yaw: 0, moving: true, turning: true, touchFollow: true };
    camera.update(0, target);
    camera.update(DT, target, { held: true, lookYaw: 80 });
    for (let i = 0; i < 30; i++) {
        target.yaw = wrapDeg(target.yaw - 2);
        camera.update(DT, target, { held: false });
    }
    expect(camera.lookYaw).toBeCloseTo(80, 4);
});

it('holds the eye above a narrow open pit', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([4, 0.15, 2.2]), { pos: [0, -0.15, -3.4], tag: 'ground' });
    world.add(world.box([0.7, 0.15, 0.7]), { pos: [0, -4.3, 0.3], tag: 'ground' });
    world.add(world.box([0.15, 2.15, 0.85]), { pos: [-0.85, -2.15, 0.3], tag: 'wall' });
    world.add(world.box([0.15, 2.15, 0.85]), { pos: [0.85, -2.15, 0.3], tag: 'wall' });
    world.add(world.box([0.85, 2.15, 0.15]), { pos: [0, -2.15, 1.15], tag: 'wall' });
    world.add(world.box([0.85, 2.15, 0.15]), { pos: [0, -2.15, -0.55], tag: 'wall' });
    const camera = new ViewCamera(world);
    const feet = [0, 0.01, -2.2];
    let view = camera.update(0, { pos: [...feet], yaw: 0, moving: false, fallSpeed: 0 });
    for (let i = 0; i < 140; i++) {
        feet[2] = Math.min(0.35, feet[2] + 0.05);
        const falling = feet[2] > -0.55;
        if (falling) feet[1] = Math.max(-4.05, feet[1] - 0.12);
        view = camera.update(DT, {
            pos: [...feet], yaw: 0, moving: true, fallSpeed: falling ? 4 : 0,
        });
        expect(world.depth(view.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
    }
    expect(feet[1]).toBeLessThan(-3);
    expect(view.pos[1]).toBeGreaterThan(0.4);
    const chest = [feet[0], feet[1] + 0.9, feet[2]];
    expect(world.ray(view.pos, chest, CAM_MASK).hit).toBe(false);
});
