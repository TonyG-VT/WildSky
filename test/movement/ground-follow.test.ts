import { expect, it } from 'vitest';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';

const dt = 1 / 60;

it('softens a tread on desktop, settles at full height and keeps touch on the shared height', async () => {
    const world = new AmmoWorld(await loadAmmo());
    const desktop = new ViewCamera(world);
    const tablet = new ViewCamera(world);
    const target = { pos: [0, 0, 0], yaw: 0, moving: true, turning: false, sharedHeight: true, onStairs: true };
    const start = desktop.update(0, target).pos[1];
    tablet.update(0, { ...target, touchFollow: true });
    let previous = start;
    for (let i = 1; i < 61; i++) {
        target.pos = [0, 0.04, 0.03 * i];
        const eye = desktop.update(dt, target);
        const touchEye = tablet.update(dt, { ...target, touchFollow: true });
        expect(eye.pos[1] - previous).toBeLessThan(0.012);
        expect(eye.pos[1]).toBeGreaterThanOrEqual(previous - 1e-6);
        expect(eye.pos[2]).toBeCloseTo(touchEye.pos[2], 6);
        expect(touchEye.pos[1]).toBeCloseTo(start + 0.04, 6);
        previous = eye.pos[1];
    }
    expect(previous).toBeCloseTo(start + 0.04, 5);
});

it('holds the release between nearby obstructions and immediately respects a closer one', async () => {
    const camera = new ViewCamera(new AmmoWorld(await loadAmmo()));
    const target = { pos: [0, 0, 0], yaw: 0, moving: true, turning: false, sharedHeight: true };
    const full = camera.update(0, target).full;
    let clearance = 2.6;
    camera.clearanceAhead = () => clearance;
    const advance = () => {
        target.pos[2] += 0.05;
        camera.update(dt, target);
        return camera.releaseLimit;
    };
    expect(advance()).toBe(2.6);
    clearance = full;
    for (let i = 0; i < 7; i++) expect(advance()).toBe(2.6);
    clearance = 2.3;
    expect(advance()).toBe(2.3);
    clearance = full;
    for (let i = 0; i < 70; i++) advance();
    expect(advance()).toBeCloseTo(full, 5);
});

it('keeps a clear short shoulder when backing up beside a guide', async () => {
    const world = new AmmoWorld(await loadAmmo());
    const guide = world.add(world.capsuleShape(0.39, 1.75), {
        pos: [0.8, 0.875, -0.7], tag: 'person', kinematic: true,
    });
    const feet = [0, 0, 0], look = [0, 0.85, 0], shoulder = [0, 1.15, -1.2];
    const camera = new ViewCamera(world);
    const target = { pos: feet, yaw: 0, moving: true, turning: false, sharedHeight: true };
    camera.update(0, target);
    camera.update(dt, target);
    const fit = () => camera.roomToTurn(shoulder, look, feet, dt);
    expect(fit()).toEqual(shoulder);
    // A person two metres away should not displace the ordinary arc.
    world.setPose(guide, [2, 0.875, 0], [0, 0, 0, 1]);
    expect(camera.bodyFlat(fit(), look)).toBeCloseTo(1.92, 6);
    world.setPose(guide, [0.8, 0.875, -0.7], [0, 0, 0, 1]);
    world.setEnabled(guide, false);
    expect(camera.bodyFlat(fit(), look)).toBeCloseTo(1.92, 6);
    world.setEnabled(guide, true);
    camera.update(dt, { ...target, touchFollow: true });
    expect(camera.bodyFlat(fit(), look)).toBeCloseTo(1.92, 6);
});

it('does not zoom back out when a wall shoulder ends at the top of descending steps', async () => {
    const camera = new ViewCamera(new AmmoWorld(await loadAmmo()));
    const target = { pos: [0, 1, 0], yaw: 0, moving: true, turning: false, sharedHeight: true, onStairs: false };
    // Isolate the handoff from a side wall to the normal radial arm. The
    // clearance forecast already sees the next obstacle when the wall ends.
    camera.wallShoulder = (goal: number[], look: number[]) => target.onStairs ? goal :
        [look[0]! - 0.68, look[1]! + 0.66, look[2]! - 2.25];
    const start = camera.update(0, target);
    const radius = (p: number[]) => Math.hypot(...p.map((v, i) => v - target.pos[i]!));
    const initial = radius(start.pos);
    camera.clearanceAhead = () => 1.38;
    target.onStairs = true;
    let y = start.pos[1];
    for (let i = 1; i <= 14; i++) {
        target.pos = [0, 1 - 0.023 * i, i * 0.03];
        const view = camera.update(dt, target);
        expect(radius(view.pos)).toBeLessThan(initial + 0.12);
        expect(view.pos[1]).toBeLessThan(y + 0.01);
        y = view.pos[1];
    }
});
