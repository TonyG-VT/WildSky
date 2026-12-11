import { expect, it } from 'vitest';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { mapStepCuts, stepMapTurn } from '../../src/core/small-map-math.ts';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';
import { CAM_MASK, visibleShare } from '../../engine-tests/movement/src/camera.mjs';

it('keeps the camera sphere and sight to the child clear below an overhead beam', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([2, 1, 0.1]), { pos: [0, 1, 0.84], tag: 'wall' });
    world.add(world.box([2, 0.15, 0.25]), { pos: [0, 1.39, 0.55], tag: 'beam' });
    const camera = new ViewCamera(world);
    const target = { pos: [0, 0, 0], yaw: 180, moving: false, turning: false };
    for (let i = 0; i < 180; i++) {
        const view = camera.update(1 / 60, target);
        expect(world.depth(view.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
        expect(world.sweepSphere(view.look, view.pos, 0.18, CAM_MASK).hit).toBe(false);
        expect(visibleShare(world, view, target.pos, { aspect: 4 / 3 })).toBeGreaterThanOrEqual(0.3);
    }
});

it('retracts early for a close wall while the child turns on the spot', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([2, 2, 0.1]), { pos: [0, 1, -0.8], tag: 'wall' });
    function forecast(distance: number, turningInPlace: boolean, travel = 0) {
        const camera = new ViewCamera(world);
        camera.dist = distance;
        camera.clearanceAhead([0, 0.85, 0], 0, 0, 3.5, 1 / 60, turningInPlace);
        return camera.clearanceAhead([travel, 0.85, 0], 1, 0, 3.5, 1 / 60, turningInPlace);
    }
    expect(forecast(0.84, true)).toBeCloseTo(0.55);
    expect(forecast(1.5, true)).toBeCloseTo(0.8);
    expect(forecast(0.84, false)).toBeCloseTo(0.8);
    expect(forecast(0.84, true, 0.02)).toBeCloseTo(0.8);
});

it('hands an active ledge view straight back to a held mouse at its pitch limit', () => {
    const camera = new ViewCamera({ sweepSphere: () => ({ hit: false }) });
    const target = { pos: [0, 0, 0], yaw: 0, moving: false, turning: false };
    camera.update(1 / 60, target);
    for (let i = 0; i < 30; i++) camera.fallLook(1 / 60, [0, 2, -0.8], [0, 1.7, 0], 0.85, true, false);
    expect(camera.fallAim).toBeGreaterThan(15);
    const manual = camera.update(1 / 60, target, { held: true, lookPitch: 90 });
    expect(camera.fallAim).toBe(0);
    expect(manual.pitch).toBeCloseTo(-60);
    expect(manual.look).toEqual([0, 0.85, 0]);
});

it('marks the one step that puts a child back after a straight fall', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([0.7, 0.15, 0.7]), { pos: [0, 40, 0], tag: 'ground' });
    const walker = new IslandWalk(world);
    walker.place([0, 40.2, 0], 0);
    const input = { turn: 0, walk: 0, run: false, jump: false, distanceIndex: 0,
        lookYaw: 0, lookPitch: 0, held: false };
    for (let i = 0; i < 8; i++) {
        walker.step(1 / 60, input, null);
        expect(walker.respawned).toBe(false);
    }
    input.walk = 1;
    let respawnStep = -1;
    let beforeY = 40;
    for (let i = 0; i < 300; i++) {
        const pose = walker.step(1 / 60, input, null);
        if (walker.respawned) {
            respawnStep = i;
            // Straight down: the way back is not a sideways run, and this one step is the snap.
            const [x, y, z] = pose.child.position;
            expect(Math.hypot(x, z)).toBeLessThan(2);
            expect(y).toBeGreaterThan(beforeY);
            // The morning asks this once per step, then eases or snaps the whole frame.
            expect(mapStepCuts(Math.abs(y - beforeY), true)).toBe(true);
            expect(stepMapTurn(20, 70, 16, 100, true, true)).toBe(70);
            break;
        }
        beforeY = pose.child.position[1];
    }
    expect(respawnStep).toBeGreaterThan(60);
    walker.step(1 / 60, input, null);
    expect(walker.respawned).toBe(false);
});

it('keeps a child in view while they walk off a high landing', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([12, 0.5, 12]), { pos: [0, -0.5, 0], tag: 'ground' });
    world.add(world.box([0.58, 0.07, 0.58]), { pos: [0, 4.23, 0], tag: 'wall' });
    const walker = new IslandWalk(world);
    walker.place([0, 4.305, 0], 0);
    const input = { turn: 0, walk: 0, run: false, jump: false, distanceIndex: 0,
        lookYaw: 0, lookPitch: 0, held: false };
    let previous: number[] | undefined, falling = false, landed = false;
    let step = 0, visible = 1, depth = 0;
    for (let i = 0; i < 200; i++) {
        input.walk = i > 25 && !landed ? 0.8 : 0;
        const pose = walker.step(1 / 60, input, null);
        if (!pose.child.grounded && pose.child.velocity[1] < -2) falling = true;
        if (falling && pose.child.grounded) landed = true;
        const sight = walker.sight(pose, 4 / 3);
        visible = Math.min(visible, sight.visibleShare);
        depth = Math.max(depth, sight.cameraDepth);
        if (previous) step = Math.max(step, Math.hypot(...pose.camera.pos.map((n, j) => n - previous![j])));
        previous = pose.camera.pos;
    }
    expect(landed).toBe(true);
    expect(step).toBeLessThan(0.625);
    expect(visible).toBeGreaterThanOrEqual(0.3);
    expect(depth).toBe(0);
});
