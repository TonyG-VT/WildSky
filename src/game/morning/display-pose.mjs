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
    const mask = CAM_MASK | G.CAMERA_ONLY;
    if (world.depth(center, radius, DEFAULTS.height, CHAR_MASK) > 0.01 ||
        (t * eyeTravel > 1e-7 && world.sweepSphere(previous.camera.pos, eye, 0.18, mask | G.THIN).hit)) return null;
    const boom = world.sweepSphere(look, eye, 0.18, mask);
    if (boom.hit) {
        // The composed aim may lie off the child, even across a post. If the
        // solved view already does that, check the actual child from the
        // interpolated eye. Never relax the lens sweep or cross a new wall.
        if (current.touchMoving) return null;
        const end = world.sweepSphere(current.camera.look, current.camera.pos, 0.18, mask);
        const desktop = current.camera.eyeBehind !== undefined;
        if (!end.hit) {
            // When the aim is sliding off a corner, only its very first
            // centimetres can still graze the old wall. Check both ends.
            if (!desktop || boom.fraction * distance(look, eye) > 0.10) return null;
            const start = world.sweepSphere(previous.camera.look, previous.camera.pos, 0.18, mask);
            if (!start.hit || start.id !== boom.id) return null;
        } else if (end.id !== boom.id) return null;
        const drawn = mix(previous.drawn, current.drawn, t);
        for (const height of [0.60, 0.95, 1.35]) {
            const point = [drawn[0], drawn[1] + height, drawn[2]];
            const edge = world.sweepSphere(eye, point, 0.08, mask);
            if (!edge.hit) continue;
            // A grazing post at the lens can clip the margin around every
            // sight line. Keep the full moving lens and a clear 8 cm wide
            // view of each body point, even at the edge of that same post.
            if (!desktop || edge.id !== boom.id || edge.fraction * distance(eye, point) > 0.40 ||
                world.sweepSphere(eye, point, 0.04, mask).hit) return null;
        }
    }
    return {
        drawn: mix(previous.drawn, current.drawn, t),
        facing: wrapDeg(previous.child.facing + t * angleBetween(previous.child.facing, current.child.facing)),
        eye, look,
    };
}
