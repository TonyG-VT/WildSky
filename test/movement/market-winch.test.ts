import { expect, it } from 'vitest';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { G } from '../../engine-tests/movement/src/ammo-world.mjs';
import { CAM_MASK } from '../../engine-tests/movement/src/camera.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';

it('keeps the child in frame when the eye catches the well winch on the return to Bea', async () => {
    const built = readWorld('high'); // Both tiers share the square.
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, [], [], ['square']);
    const mask = CAM_MASK | G.THIN;
    const dt = 1 / 60;
    // Stand by the fifth stack, turn at 120 degrees/s and leave at 3.4 m/s.
    // Drive the camera from drawn poses so the test needs no touch timing or random seed.
    for (const heading of [205, 208]) {
        const camera = new ViewCamera(world);
        let previous: number[] | undefined;
        let minHeight = 1;
        for (let tick = -12; tick < 255; tick++) {
            const angle = Math.min(heading, 114 + 2 * Math.max(0, tick));
            const distance = Math.max(0, tick - Math.floor((heading - 114) / 2)) * 3.4 * dt;
            const radians = angle * Math.PI / 180;
            const feet = [-56.25 + distance * Math.sin(radians), 0.016, 18.37 + distance * Math.cos(radians)];
            const { pos, look } = camera.update(previous ? dt : 0, {
                pos: feet, yaw: angle > 180 ? angle - 360 : angle, sharedHeight: true,
                moving: distance > 0, turning: tick > 0 && angle < heading, onStairs: false, jumping: false,
            });
            if (previous) expect(world.sweepSphere(previous, pos, 0.18, mask).hit).toBe(false);
            previous = pos;
            const sole = camera.screenOf(pos, look, feet);
            const crown = camera.screenOf(pos, look, [feet[0], feet[1] + 1.46, feet[2]]);
            if (!sole || !crown) throw new Error('Child behind the lens at tick ' + tick);
            minHeight = Math.min(minHeight, sole.y - crown.y);
        }
        expect(minHeight).toBeGreaterThan(0.21);
    }
});
