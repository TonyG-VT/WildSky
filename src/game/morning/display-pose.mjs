// The display can refresh between physics steps. Draw the previous-to-current interval;
// neither the capsule, animation clock nor the fixed-step camera consumes this sample.
import { CAM_MASK } from '../../../engine-tests/movement/src/camera.mjs';
import { G } from '../../../engine-tests/movement/src/ammo-world.mjs';
import { CHAR_MASK, DEFAULTS } from '../../../engine-tests/movement/src/controller.mjs';
import { angleBetween, clamp, wrapDeg } from '../../../engine-tests/movement/src/math.mjs';

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function displayPose(previous, current, fraction, world) {
    // A return from a fall can skip metres in one physics step. Render that new position directly.
    if (!previous || distance(previous.child.position, current.child.position) > DEFAULTS.terminal / 60 + 0.05)
        return null;
    const eyeTravel = distance(previous.camera.pos, current.camera.pos);
    if (eyeTravel < 1e-7 && distance(previous.drawn, current.drawn) < 1e-7 &&
        distance(previous.camera.look, current.camera.look) < 1e-7 &&
        Math.abs(angleBetween(previous.child.facing, current.child.facing)) < 1e-7) {
        // An idle skeleton still moves between ticks even if the rig stays put.
        return { drawn: current.drawn, facing: current.child.facing, eye: current.camera.pos, look: current.camera.look };
    }
    const t = clamp(fraction, 0, 1);
    const foot = mix(previous.child.position, current.child.position, t);
    const center = [foot[0], foot[1] + DEFAULTS.height / 2, foot[2]];
    const radius = current.child.mode === 'climb' ? DEFAULTS.climbRadius : DEFAULTS.radius;
    const look = mix(previous.camera.look, current.camera.look, t);
    const eye = mix(previous.camera.pos, current.camera.pos, t);
    // At a corner the straight chord between two solved poses may cut a wall. In that case
    // the caller draws the current physics result for the rest of this interval.
    if (world.depth(center, radius, DEFAULTS.height, CHAR_MASK) > 0.01 ||
        (t * eyeTravel > 1e-7 && world.sweepSphere(previous.camera.pos, eye, 0.18, CAM_MASK | G.THIN | G.CAMERA_ONLY).hit) ||
        world.sweepSphere(look, eye, 0.18, CAM_MASK | G.CAMERA_ONLY).hit) return null;
    return {
        drawn: mix(previous.drawn, current.drawn, t),
        facing: wrapDeg(previous.child.facing + t * angleBetween(previous.child.facing, current.child.facing)),
        eye, look,
    };
}
