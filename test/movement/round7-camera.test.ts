import { expect, it } from 'vitest';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { CAM_MASK } from '../../engine-tests/movement/src/camera.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';

async function bakery() {
    const built = readWorld('low');
    return buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, [], [], ['bakery']);
}

// The door surround stops the sweep at its origin. Placement can happen on
// either a zero-time reset or a normal first tick, before any previous eye exists.
it('starts clear of the bakery mortar and stays clear as the camera settles', async () => {
    const world = await bakery();
    const camera = new ViewCamera(world);
    for (const dt of [0, 1 / 60]) for (const yaw of [257, 288]) {
        const target = { pos: [-21, -0.0156, 1], yaw, moving: false, turning: false, sharedHeight: true };
        camera.reset(target);
        for (let i = 0; i < 54; i++) {
            const view = camera.update(i === 0 ? dt : 1 / 60, target, {});
            expect(view.dist).toBeGreaterThanOrEqual(0.52);
            // The dressing can project 18 mm beyond the wall. Include the corners of the lens.
            expect(world.depth(view.pos, 0.16, 0.32, CAM_MASK)).toBe(0);
        }
    }
});

it('keeps the short arm clear when both ends of it skim the same bakery wall', async () => {
    const world = await bakery();
    const camera = new ViewCamera(world);
    const target = { pos: [-24, 0, -3.5], yaw: 192, moving: false, turning: false, sharedHeight: true };
    for (let i = 0; i < 54; i++) {
        const view = camera.update(1 / 60, target, i === 0 ? { lookPitch: -20, held: true } : { held: true });
        const [x, y, z] = view.pos;
        const gap = world.ray(view.pos, [x + 1, y, z], CAM_MASK);
        expect(gap.hit).toBe(true);
        expect(gap.fraction).toBeGreaterThanOrEqual(0.10);
    }
});

// A wall half a metre away and two separate nearby posts used to pass
// the old pair of short ray tests. Neither is a shared wall.
it('leaves a clear lens and a lens beside an unrelated post alone', async () => {
    const world = new AmmoWorld(await loadAmmo());
    const camera = new ViewCamera(world);
    const look = [0, 1, 0];
    const eye = [0, 1, -0.6];
    world.add(world.box([0.1, 1, 1]), { pos: [0.6, 1, 0] });
    expect(camera.clearLens(eye, look, 1 / 60)).toEqual(eye);
    for (const z of [0, -0.6]) world.add(world.box([0.1, 1, 0.1]), { pos: [0.15, 1, z] });
    expect(camera.clearLens(eye, look, 1 / 60)).toEqual(eye);
});
