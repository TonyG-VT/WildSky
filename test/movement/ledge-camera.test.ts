import { expect, it } from 'vitest';
import { AmmoWorld, G } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { mapStepCuts, stepMapTurn } from '../../src/core/small-map-math.ts';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';
import { CAM_MASK, visibleShare } from '../../engine-tests/movement/src/camera.mjs';
import { add, cross, DEG, dot, len, norm, sub } from '../../engine-tests/movement/src/math.mjs';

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

it('keeps a walking turn in view under a wide beam beside a wall', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([2, 1, 0.1]), { pos: [0, 1, 0.84], tag: 'wall' });
    world.add(world.box([8, 0.15, 8]), { pos: [0, 1.39, 0], tag: 'beam' });
    world.add(world.box([20, 0.2, 20]), { pos: [0, -0.2, 0], tag: 'ground' });
    const walker = new IslandWalk(world);
    walker.place([0, 0.01, 0], 180);
    const input = { turn: 1, walk: 1, run: false, jump: false, distanceIndex: 0,
        lookYaw: 0, lookPitch: 0, held: false };
    for (let i = 0; i < 240; i++) {
        const frame = walker.step(1 / 60, input, null);
        const sight = walker.sight(frame, 4 / 3);
        expect(sight.visibleShare).toBeGreaterThanOrEqual(0.30);
        expect(sight.cameraDepth).toBe(0);
    }
});

it('holds the low view when stopping under a beam beside a rail', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1.3, 0.09, 0.25]), { pos: [0, 1.64, 0.18], tag: 'beam' });
    world.add(world.box([1.2, 0.65, 0.1]), { pos: [0, 0.65, -1], tag: 'rail' });
    const camera = new ViewCamera(world);
    const target = { pos: [0, 0, 0], yaw: 0, moving: true, turning: false };
    for (let i = 0; i < 150; i++) camera.update(1 / 60, target);
    target.moving = false;
    for (let i = 0; i < 100; i++) {
        const view = camera.update(1 / 60, target);
        expect(view.dist).toBeLessThan(0.70);
        expect(world.depth(view.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
    }
});

it('keeps the head framed across a gap in the beams and levels smoothly on exit', async () => {
    const world = new AmmoWorld(await loadAmmo());
    const beam = world.add(world.box([1.3, 0.09, 0.25]), { pos: [0, 1.64, 0.18] });
    const rail = world.add(world.box([1.2, 0.65, 0.1]), { pos: [0, 0.65, -1] });
    const camera = new ViewCamera(world);
    const target = { pos: [0, 0, 0], yaw: 0, moving: false, turning: false };
    let previous = camera.update(0, target);
    for (let i = 0; i < 150; i++) {
        const covered = i !== 15 && i < 30;
        world.setEnabled(beam, covered);
        world.setEnabled(rail, covered);
        const view = camera.update(1 / 60, target);
        const range = Math.hypot(view.pos[0], view.pos[2]);
        const elevation = Math.atan2(1.46 - view.pos[1], range) - view.pitch * Math.PI / 180;
        const crownY = 0.5 - Math.tan(elevation) / (2 * Math.tan(view.fov * Math.PI / 360));
        expect(crownY).toBeGreaterThanOrEqual(0.05);
        expect(crownY).toBeLessThan(0.85);
        expect(Math.abs(view.pitch - previous.pitch)).toBeLessThanOrEqual(2);
        expect(visibleShare(world, view, target.pos, { aspect: 4 / 3 })).toBeGreaterThanOrEqual(0.3);
        expect(world.sweepSphere(previous.pos, view.pos, 0.18, CAM_MASK).hit).toBe(false);
        if (i === 15) expect(view.dist).toBeCloseTo(previous.dist, 4);
        previous = view;
    }
    expect(previous.dist).toBeCloseTo(previous.full, 2);
    expect(previous.pitch).toBeCloseTo(-18.7, 1);
});

it('decelerates as the lens reaches the low view beside a beam support', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1.3, 0.09, 0.25]), { pos: [0, 1.64, 0.18], tag: 'beam' });
    world.add(world.box([0.2, 0.65, 0.1]), { pos: [0, 0.65, -1], tag: 'support' });
    const camera = new ViewCamera(world);
    const distance: number[] = [];
    for (let i = 0; i < 210; i++) {
        const x = Math.min(0, -1.9 + i * 0.027);
        const view = camera.update(1 / 60, { pos: [x, 0, 0], yaw: 0, moving: true });
        distance.push(view.dist);
        if (i >= 2 && view.dist < 0.9) {
            expect(Math.abs(view.dist - 2 * distance[i - 1] + distance[i - 2])).toBeLessThan(0.01);
        }
    }
    expect(distance.at(-1)).toBeLessThan(0.70);
});

it('slows the sideways catch-up as a moving low camera clears a timber', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([6, 0.1, 6]), { pos: [0, 1.48, 0], tag: 'beam' });
    world.add(world.box([6, 0.1, 6]), { pos: [0, -0.1, 0], tag: 'ground' });
    world.add(world.box([0.08, 0.7, 0.08]), { pos: [0.4, 0.7, -0.74], tag: 'support' });
    const camera = new ViewCamera(world), feet = [0, 0, 0];
    let previous: number[] | undefined, previousStep: number[] | undefined;
    for (let tick = 0; tick < 235; tick++) {
        const moving = (tick > 95 && tick <= 150) || (tick > 161 && tick <= 182);
        if (moving) feet[0] += 0.012;
        const yaw = 78 - Math.min(268, 2 * Math.max(0, tick - 70));
        const view = camera.update(1 / 60, { pos: feet, yaw, moving, turning: tick >= 70, sharedHeight: true });
        if (previous) {
            const step = sub(view.pos, previous);
            expect(world.sweepSphere(previous, view.pos, 0.18, CAM_MASK).hit).toBe(false);
            if (previousStep && tick >= 96) {
                expect(len(sub(step, previousStep))).toBeLessThan(0.035);
                expect(visibleShare(world, view, feet, { aspect: 4 / 3 })).toBeGreaterThanOrEqual(0.3);
            }
            previousStep = step;
        }
        previous = view.pos;
    }
});

it('keeps an open shoulder along a roof edge and returns behind the child', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([0.6, 0.08, 0.8]), { pos: [-0.78, 1.52, 0], tag: 'eave' });
    const cam = new ViewCamera(world);
    for (let i = 0; i <= 300; i++) {
        const z = Math.min(5, -4.5 + i * 0.04);
        const child = [0, 0, z];
        const pose = cam.update(1 / 60, { pos: child, yaw: 5, moving: z < 5, turning: false });
        expect(pose.dist).toBeGreaterThan(3);
        expect(world.depth(pose.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
        expect(world.sweepSphere([0, 0.85, z], pose.pos, 0.18, CAM_MASK).hit).toBe(false);
        if (i === 300) {
            expect(pose.dist).toBeCloseTo(pose.full, 3);
            expect(pose.pos[0]).toBeCloseTo(-3.5 * Math.sin(5 * Math.PI / 180), 2);
        }
    }
});

it('keeps the sideways aim continuous when the radial arm clears a wall', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([0.6, 0.08, 0.8]), { pos: [-0.78, 1.52, 0], tag: 'eave' });
    world.add(world.box([0.08, 2, 2.1]), { pos: [-1.1, 1.5, 1], tag: 'wall' });
    const camera = new ViewCamera(world);
    let previous = 0, largestOffset = 0;
    for (let i = 0; i < 260; i++) {
        const view = camera.update(1 / 60, { pos: [0, 0, -4.5 + i * 0.04], yaw: 5, moving: true });
        if (i > 0) expect(Math.abs(view.look[0] - previous)).toBeLessThan(0.03);
        previous = view.look[0];
        largestOffset = Math.max(largestOffset, Math.abs(previous));
    }
    expect(largestOffset).toBeGreaterThan(0.20);
});

it('keeps a passing thin post from pulling the boom in and keeps the moving lens outside it', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([0.05, 1.5, 0.05]), { pos: [0, 1.3, -1.7], group: G.THIN });
    world.add(world.box([0.05, 1.5, 0.05]), { pos: [2.3, 1.3, -3.5], group: G.THIN });
    const cam = new ViewCamera(world);
    for (let i = 0; i < 155; i++) {
        const x = -1.5 + 0.03 * i;
        const view = cam.update(1 / 60, { pos: [x, 0, 0], yaw: 0, moving: true });
        if (Math.abs(x) < 0.3) expect(view.dist).toBeCloseTo(view.full, 3);
        expect(world.depth(view.pos, 0.18, 0.36, G.THIN)).toBe(0);
    }
});

it('moves the shoulder smoothly past a thin board and keeps the swept lens clear', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([0.08, 2, 11]), { pos: [-0.65, 1, 0], tag: 'wall' });
    world.add(world.box([0.04, 0.35, 0.18]), { pos: [0.14, 2, -1], group: G.THIN, tag: 'sign' });
    const camera = new ViewCamera(world);
    const mask = CAM_MASK | G.THIN;
    let previousEye: number[] | undefined;
    let previousAim: number | undefined;
    for (let i = 0; i < 320; i++) {
        const feet = [0, 0, -5 + 0.045 * i];
        const view = camera.update(1 / 60, { pos: feet, yaw: 0, moving: true });
        const aimX: number = view.look[0];
        if (previousAim !== undefined) expect(Math.abs(aimX - previousAim)).toBeLessThan(0.02);
        if (previousEye) expect(world.sweepSphere(previousEye, view.pos, 0.18, mask).hit).toBe(false);
        expect(world.depth(view.pos, 0.18, 0.36, mask)).toBe(0);
        expect(visibleShare(world, view, feet, { aspect: 4 / 3, mask })).toBe(1);
        previousEye = view.pos;
        previousAim = aimX;
    }
});

it('retracts before a wall and releases the arm at an eased walking pace', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([4, 3, 0.1]), { pos: [0, 1, -4.7], tag: 'wall' });
    const cam = new ViewCamera(world);
    let previous = 0, closest = 10;
    for (let i = 0; i < 360; i++) {
        const z = i < 100 ? -0.025 * i : Math.min(0, (i - 200) * 0.025);
        const pose = cam.update(1 / 60, { pos: [0, 0, z], yaw: 0, moving: true });
        if (i) {
            expect((previous - pose.dist) * 60).toBeLessThanOrEqual(4.41);
            expect((pose.dist - previous) * 60).toBeLessThanOrEqual(1.66);
        }
        previous = pose.dist;
        closest = Math.min(closest, pose.dist);
        expect(world.depth(pose.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
    }
    expect(closest).toBeLessThan(2.3);
    expect(previous).toBeCloseTo(Math.hypot(3.5, 3.5 * Math.tan(18.7 * Math.PI / 180)), 3);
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
    let previous: number[] | undefined, previousStep: number[] | undefined;
    let falling = false, landed = false;
    let step = 0, jolt = 0, visible = 1, depth = 0;
    for (let i = 0; i < 200; i++) {
        input.walk = i > 25 && !landed ? 0.8 : 0;
        const pose = walker.step(1 / 60, input, null);
        if (!pose.child.grounded && pose.child.velocity[1] < -2) falling = true;
        if (falling && pose.child.grounded) landed = true;
        const sight = walker.sight(pose, 4 / 3);
        visible = Math.min(visible, sight.visibleShare);
        depth = Math.max(depth, sight.cameraDepth);
        if (previous) {
            const motion = pose.camera.pos.map((n, j) => n - previous![j]);
            step = Math.max(step, Math.hypot(...motion));
            if (previousStep) jolt = Math.max(jolt, Math.hypot(...motion.map((n, j) => n - previousStep![j])));
            previousStep = motion;
        }
        previous = pose.camera.pos;
    }
    expect(landed).toBe(true);
    expect(step).toBeLessThan(0.625);
    expect(jolt).toBeLessThan(1.25 * 0.05);
    expect(visible).toBeGreaterThanOrEqual(0.3);
    expect(depth).toBe(0);
});

it('sweeps each lens step within the pull and turn budget beside a narrow beam', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([2, 0.15, 0.25]), { pos: [0, 1.39, 0.55], tag: 'beam' });
    world.add(world.box([20, 0.2, 20]), { pos: [0, -0.2, 0], tag: 'ground' });
    const motion = new IslandWalk(world);
    motion.place([0, 0.01, 0], 180);
    const input = { turn: 1, walk: 0, run: false, jump: false, distanceIndex: 0, lookYaw: 0, lookPitch: 0, held: false };
    const mask = CAM_MASK | G.THIN;
    let previous: { eye: number[]; feet: number[]; yaw: number } | undefined;
    for (let i = 0; i < 240; i++) {
        const state = motion.step(1 / 60, input, null);
        const eye: number[] = state.camera.pos, feet: number[] = state.drawn;
        if (previous) {
            const angle = Math.abs((state.camera.yaw - previous.yaw + 540) % 360 - 180) * Math.PI / 180;
            const arm = Math.hypot(previous.eye[0] - previous.feet[0], previous.eye[2] - previous.feet[2]);
            const travel = Math.hypot(...eye.map((x, j) => x - previous!.eye[j]));
            const translation = Math.hypot(...feet.map((x, j) => x - previous!.feet[j]));
            expect(travel).toBeLessThanOrEqual(translation + 4.4 / 60 + 2 * arm * Math.sin(angle / 2) + 0.00001);
            expect(world.sweepSphere(previous.eye, eye, 0.18, mask).hit).toBe(false);
        }
        expect(world.depth(eye, 0.18, 0.36, mask)).toBe(0);
        expect(visibleShare(world, state.camera, feet, { aspect: 4 / 3, mask })).toBeGreaterThanOrEqual(0.30);
        previous = { eye, feet, yaw: state.camera.yaw };
    }
});

it('keeps open ground in view beside a wall along the path', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([0.08, 2, 16]), { pos: [-0.48, 1.2, 0], tag: 'wall' });
    const camera = new ViewCamera(world);
    const target = { pos: [0, 0, 0], yaw: 0, moving: true };
    let view = camera.update(0, target);
    for (let i = 0; i < 120; i++) {
        target.pos[2] += 0.025;
        view = camera.update(1 / 60, target);
    }
    // Count the occupied part of a horizontal scanline, including distant wall.
    const [x, y, z] = view.pos;
    const dx = view.look[0] - x, dz = view.look[2] - z;
    const length = Math.hypot(dx, dz);
    const width = Math.tan(view.fov * Math.PI / 360) * 16 / 9;
    let occupied = 0;
    for (let column = 0; column < 80; column++) {
        const lateral = width * (2 * (column + 0.5) / 80 - 1);
        const end = [x + 12 * (dx + lateral * dz) / length, y, z + 12 * (dz - lateral * dx) / length];
        if (world.ray(view.pos, end, CAM_MASK).hit) occupied++;
    }
    expect(occupied / 80).toBeLessThan(0.38);
    expect(visibleShare(world, view, target.pos, { aspect: 4 / 3 })).toBe(1);
});

it('frames the feet as the child turns into an alley beside a shed corner', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 1.46, 1.3]), { pos: [-1.8, 1.46, -2.3] });
    world.add(world.box([0.08, 1.6, 1.4]), { pos: [-0.8, 1.6, -2.25] });
    const camera = new ViewCamera(world);
    const feet = [0, 0, -0.4];
    for (let i = 0; i < 185; i++) {
        const yaw = Math.max(0, Math.min(90, 2 * (i - 65)));
        if (i > 103) {
            feet[0] += 0.025 * Math.sin(yaw * Math.PI / 180);
            feet[2] += 0.025 * Math.cos(yaw * Math.PI / 180);
        }
        const view = camera.update(1 / 60, { pos: feet, yaw, moving: i > 103, turning: i >= 65 && yaw < 90 });
        if (i < 65) continue;
        const delta = view.look.map((n: number, j: number) => n - view.pos[j]);
        const length = Math.hypot(...delta);
        const [x, y, z] = delta.map((n: number) => n / length);
        const floor = Math.hypot(x, z);
        const relative = feet.map((n, j) => n - view.pos[j]);
        const depth = relative[0] * x + relative[1] * y + relative[2] * z;
        const up = -relative[0] * x * y / floor + relative[1] * floor - relative[2] * z * y / floor;
        const row = 0.5 * (1 - up / (depth * Math.tan(view.fov * Math.PI / 360)));
        expect(row).toBeGreaterThan(0);
        expect(row).toBeLessThan(0.92);
        expect(world.depth(view.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
    }
});

it('keeps the full camera arm and a clear view of both boots above a raised lip', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.45, 0.4]), { pos: [0, 0.45, -1.8], tag: 'ledge' });
    const camera = new ViewCamera(world);
    const feet = [0, 0, 0];
    for (let i = 0; i < 150; i++) {
        feet[1] = i >= 45 && i <= 90 ? 0.7 * Math.sin((i - 45) * Math.PI / 45) : 0;
        const view = camera.update(1 / 60, { pos: feet, sharedHeight: true, yaw: 0, moving: false });
        expect(view.dist).toBeCloseTo(view.full, 4);
        for (const x of [-0.13, 0.13])
            expect(world.ray(view.pos, [x, feet[1] + 0.035, -0.14], CAM_MASK).hit).toBe(false);
    }
});

it('recovers around the child when a timber has held the low eye on the other side', async () => {
    const world = new AmmoWorld(await loadAmmo());
    const camera = new ViewCamera(world);
    const pivot = [0, 0.85, 0], oldEye = [-0.70, 0.55, 0], wanted = [0.50, 0.52, 0.31];
    const previous = camera.update(0, { pos: [0, 0, 0], yaw: 0, moving: false, turning: false });
    previous.pos = oldEye;
    camera.lowMix = 1;
    const crossing = [-0.60, 0.55, 0.03];
    const clear = camera.compactOrbitStep(crossing, wanted, pivot, 1 / 60);
    expect(Math.hypot(clear[0], clear[2])).toBeCloseTo(0.72);
    expect(clear[2]).toBeGreaterThan(0);
    expect(world.sweepSphere(oldEye, clear, 0.18, CAM_MASK).hit).toBe(false);

    world.add(world.box([0.08, 0.4, 0.08]), { pos: [-0.38, 0.67, 0.02], tag: 'wall' });
    expect(camera.compactOrbitStep(crossing, wanted, pivot, 1 / 60)).toEqual(crossing);
});

it('keeps a downhill walk and turn steady when the rising bank is behind the child', async () => {
    const world = new AmmoWorld(await loadAmmo());
    const radians = Math.PI / 180;
    const grade = 30 * radians;
    world.add(world.plane([0, Math.cos(grade), Math.sin(grade)], 0), { tag: 'ground' });
    const camera = new ViewCamera(world);
    const feet = [0, 0, 0], rows: number[] = [];
    for (let tick = 0; tick < 240; tick++) {
        const yaw = Math.max(0, Math.min(90, (tick - 95) * 1.3));
        if (tick > 30) {
            feet[0] += 0.033 * Math.sin(yaw * radians);
            feet[2] += 0.033 * Math.cos(yaw * radians);
            feet[1] = -feet[2] * Math.tan(grade);
        }
        const view = camera.update(tick ? 1 / 60 : 0, {
            pos: [...feet], yaw, moving: tick > 30, turning: tick > 95 && yaw < 90, sharedHeight: true,
        });
        const [dx, dy, dz] = view.look.map((n: number, i: number) => n - view.pos[i]);
        const horizontal = Math.hypot(dx, dz), length = Math.hypot(dx, dy, dz);
        const x = feet[0] - view.pos[0], y = feet[1] + 0.60 - view.pos[1], z = feet[2] - view.pos[2];
        const depth = (dx * x + dy * y + dz * z) / length;
        const up = (y * horizontal - dy * (dx * x + dz * z) / horizontal) / length;
        rows.push(540 * (1 - up / (depth * Math.tan(view.fov * radians / 2))));
        expect(world.depth(view.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
        if (tick > 80) expect(Math.abs(rows[tick] - 2 * rows[tick - 1] + rows[tick - 2])).toBeLessThan(3);
    }
});

it('holds a steady orbit past a workbench beside a wall', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([12, 0.1, 12]), { pos: [0, -0.1, 0], tag: 'ground' });
    world.add(world.box([0.9, 0.065, 0.44]), { pos: [0.24, 0.65, -1.2], tag: 'fixture' });
    world.add(world.box([0.06, 0.325, 0.1]), { pos: [-0.24, 0.325, -1.2], tag: 'fixture' });
    world.add(world.box([0.09, 1.1, 1.35]), { pos: [1.1, 1.1, -0.5], tag: 'wall' });
    const camera = new ViewCamera(world), feet = [0, 0, 0];
    let previous: number[] | undefined;
    for (let i = 0; i < 240; i++) {
        const yaw = Math.max(0, Math.min(180, (i - 80) * 2));
        const view = camera.update(i ? 1 / 60 : 0, { pos: feet, yaw, moving: false, turning: yaw > 0 && yaw < 180 });
        const direction = view.look.map((n: number, j: number) => n - view.pos[j]);
        const length = Math.hypot(...direction);
        const forward = direction.map((n: number) => n / length);
        if (previous && i > 80) {
            const cosine = Math.min(1, Math.max(-1, forward.reduce((sum: number, n: number, j: number) => sum + n * previous![j], 0)));
            expect(Math.acos(cosine) * 180 / Math.PI).toBeLessThanOrEqual(2);
        }
        expect(world.depth(view.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
        expect(visibleShare(world, view, feet, { aspect: 4 / 3 })).toBeGreaterThanOrEqual(0.30);
        previous = forward;
    }
});

it('keeps the hip steady while the camera follows a narrow platform drop', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([12, 0.4, 12]), { pos: [0, -0.4, 0] });
    world.add(world.box([0.58, 0.12, 2.1]), { pos: [0, 4.28, 0] });
    const walker = new IslandWalk(world);
    walker.place([0, 4.405, -1.3], 0);
    const mask = CAM_MASK | G.THIN;
    let previousEye: number[] | undefined;
    let previousFeet: number[] | undefined;
    let olderHip = 0;
    let previousHip = 0;
    let dropAt = 0;
    let checked = 0;
    // Include all 105 drop samples after the six-tick walk start.
    for (let i = 0; i < 286; i++) {
        const frame = walker.step(1 / 60, {
            turn: 0, walk: i < 50 ? 0 : 1, run: false, jump: false, distanceIndex: 0,
            lookYaw: 0, lookPitch: 0, held: false,
        }, null);
        const {camera, drawn} = frame;
        const forward = norm(sub(camera.look, camera.pos));
        const up = cross(norm(cross(forward, [0, 1, 0])), forward);
        const hip = sub(add(drawn, [0, 0.635, 0]), camera.pos);
        const extent = dot(hip, forward) * Math.tan(camera.fov * DEG / 2);
        const screenY = 540 * (1 - dot(hip, up) / extent);
        if (!dropAt && frame.child.mode === 'air' && frame.child.velocity[1] < -0.15) dropAt = i;
        if (dropAt && i < dropAt + 105 && previousEye && previousFeet) {
            const eyeStep = len(sub(camera.pos, previousEye));
            const childStep = len(sub(drawn, previousFeet));
            expect(eyeStep).toBeLessThanOrEqual(childStep + 4.4 / 60 + 1e-5);
            expect(world.sweepSphere(previousEye, camera.pos, 0.18, mask).hit).toBe(false);
            expect(world.depth(camera.pos, 0.18, 0.36, mask)).toBe(0);
            expect(visibleShare(world, camera, drawn, { aspect: 4 / 3, mask })).toBeGreaterThanOrEqual(0.3);
            expect(Math.abs(screenY - 2 * previousHip + olderHip)).toBeLessThan(3);
            checked++;
        }
        previousFeet = drawn;
        previousEye = camera.pos;
        olderHip = previousHip;
        previousHip = screenY;
    }
    expect(checked).toBe(105);
});
