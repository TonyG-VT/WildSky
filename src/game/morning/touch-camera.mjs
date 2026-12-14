import { angleBetween, DEG, headingOf, wrapDeg } from '../../../engine-tests/movement/src/math.mjs';

// Measure both bearings from the SAME eye. The child's facing can change by
// 180 degrees without moving that bearing at all.
export function sidewaysTurn(eye, from, to, dt) {
    const before = headingOf(from[0] - eye[0], from[2] - eye[2]);
    const after = headingOf(to[0] - eye[0], to[2] - eye[2]);
    const change = angleBetween(before, after);
    return Math.abs(change) * DEG > 0.4 * dt ? change : 0;
}

export class TouchCamera {
    delay = 0;
    previous = null;

    follow(dt, camera, target, input, touch) {
        const drag = input.held || input.lookYaw || input.lookPitch;
        if (drag) this.delay = 2;
        const before = this.previous;
        this.previous = target.pos;
        if (touch) {
            const pose = camera.pose;
            const change = !pose || !before || dt <= 0 || this.delay > 0 ? 0 :
                sidewaysTurn(pose.pos, before, target.pos, dt);
            // Keep the manual look offset separate so a subsequent keyboard
            // move can hand back to the usual behind-the-child return.
            if (pose) target.yaw = wrapDeg(pose.behind + change);
            target.touchFollow = true;
        }
        if (!drag) this.delay = Math.max(0, this.delay - dt - 1e-12);
    }
}
