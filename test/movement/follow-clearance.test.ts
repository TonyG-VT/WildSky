import { expect, it } from 'vitest';
import { AmmoWorld, G } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';
import { CHAR_MASK } from '../../engine-tests/movement/src/controller.mjs';
import { DEG, dot, len, norm, sub } from '../../engine-tests/movement/src/math.mjs';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';

const dt = 1 / 60;
const still = { walk: 0, turn: 0, run: false, jump: false, distanceIndex: 0, lookYaw: 0, lookPitch: 0, held: false };

function track() {
    let previous: number[] | undefined, velocity: number[] | undefined, forward: number[] | undefined;
    let jolt = 0, turn = 0;
    return (eye: number[], look: number[]) => {
        const direction = norm(sub(look, eye));
        if (previous && forward) {
            const step = sub(eye, previous);
            if (velocity) jolt = Math.max(jolt, len(sub(step, velocity)));
            turn = Math.max(turn, Math.acos(Math.min(1, dot(direction, forward))) / DEG);
            velocity = step;
        }
        previous = eye;
        forward = direction;
        return { jolt, turn };
    };
}

it('keeps the hearth iron out of the sight line even when the lens is clear', async () => {
    const world = new AmmoWorld(await loadAmmo());
    // A thin vertical tool behind the right shoulder. It has no walking hull.
    world.add(world.box([0.22, 0.62, 0.035]), { pos: [-0.1, 1.2, 0.58], group: G.CAMERA_ONLY });
    Object.assign(world, { hasCameraFaces: true });
    const camera = new ViewCamera(world);
    const eye = [0, 1.3, 1.25], feet = [0, 0, 0];
    expect(world.depth(eye, 0.18, 0.36, G.CAMERA_ONLY)).toBe(0);
    expect(world.ray(eye, [0, 0.9, 0], CHAR_MASK).hit).toBe(false);
    expect(camera.sightBlocked(eye, feet)).toBe(true);
    const measure = track();
    let stats;
    for (let i = 0; i < 280; i++) {
        const yaw = Math.min(270, 90 + 2 * Math.max(0, i - 30));
        const pos = [-Math.max(0, i - 120) * 0.03, 0, 0];
        const view = camera.update(dt, { pos, yaw, moving: i > 120, turning: i > 30 && i <= 120 });
        expect(world.depth(view.pos, 0.16, 0.32, G.CAMERA_ONLY)).toBe(0);
        expect(camera.sightBlocked(view.pos, pos)).toBe(false);
        stats = measure(view.pos, view.look);
    }
    expect(stats!.jolt).toBeLessThan(0.065);
    expect(stats!.turn).toBeLessThan(2);
});

it('keeps the last exterior eye when the child drops through an unwalkable shell', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([8, 3, 8]), { pos: [0, -3, 0], group: G.CAMERA_ONLY });
    Object.assign(world, { hasCameraFaces: true });
    const camera = new ViewCamera(world);
    for (let tick = 0; tick <= 90; tick++) {
        const t = tick * dt;
        const view = camera.update(dt, {
            pos: [0, 0.5 - 4.905 * t * t, 0], yaw: 0, fallSpeed: 9.81 * t,
            sharedHeight: true, moving: false, turning: false,
        });
        expect(view.pos[1]).toBeGreaterThan(0.08);
    }
});

it('eases the automatic eye above an uphill bank without overriding deliberate aim', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([1, 0.1, 0.24]), { pos: [0, 1.52, -3.5], tag: 'ground' });
    Object.assign(world, { hasCameraFaces: true });
    const camera = new ViewCamera(world);
    const target = { pos: [0, 0, 0], yaw: 0, moving: false, turning: false };
    const goal = [0, 2, -3.5], look = [0, 0.82, 0];
    camera.update(dt, target);
    Object.assign(camera, { pose: { ...camera.pose, pos: goal, dist: len(sub(goal, look)) }, previousLook: look });
    expect(camera.followStep(goal, look, target, dt, true)).toEqual(goal);
    const next = camera.followStep(goal, look, target, dt, false);
    expect(next[1]).toBeGreaterThan(goal[1]);
    expect(len(sub(next, goal))).toBeLessThan(0.065);
});

it('frames crown and boots across both bakery landings and the return to follow', async () => {
    const built = readWorld('high');
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, [], [], ['bakery', 'way-in']);
    const walk = new IslandWalk(world);
    for (const up of [true, false]) {
        walk.place(up ? [-20.37, 0.05, -2.6] : [-21.21, 3.63, -2.6], up ? -90 : 90);
        const measure = track();
        let entered = false, grounded = 0;
        for (let i = 0; i < 1800 && grounded < 180; i++) {
            const state = walk.step(dt, { ...still, action: i === 8, walk: i <= 8 || grounded ? 0 : up ? 1 : -1 }, null);
            if (state.child.mode === 'climb') entered = true;
            if (entered && state.child.mode === 'ground') grounded++;
            const { pos, look, fov } = state.camera;
            const forward = norm(sub(look, pos));
            for (const height of [0.05, 1.46]) {
                const toward = sub([state.drawn[0], state.drawn[1] + height, state.drawn[2]], pos);
                const depth = dot(toward, forward);
                const vertical = (toward[1] - forward[1] * depth) / Math.hypot(forward[0], forward[2]);
                expect(depth).toBeGreaterThan(0.05);
                expect(Math.abs(vertical)).toBeLessThan(depth * Math.tan(fov * DEG / 2));
            }
            const stats = measure(pos, look);
            expect(stats.jolt).toBeLessThan(0.065);
            expect(stats.turn).toBeLessThan(2);
        }
        expect(grounded).toBe(180);
    }
});
