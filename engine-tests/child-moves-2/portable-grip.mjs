// The portable object's visible geometry moves between its baked carrier and the live hand socket.
// All frame numbers here use Blender's zero-based action range.
import { Mat4, Quat } from 'playcanvas';

/** @param {{ id: string, frames: number }} clip */
export function gripWindow(clip) {
    if (!['CM_Spool', 'CM_Crate', 'CM_Pole'].includes(clip.groups[0])) return null;
    return { group: clip.groups[0], first: clip.contact.first, last: clip.contact.last };
}

/**
 * Call once with the scene at the first fully closed grip. Capturing both matrices at that time
 * preserves the fitted contact on this specific body. A seek in either direction restores the
 * authored transform before pickup or after release. The baked carrier remains available for QA.
 * @param {import('playcanvas').GraphNode} group
 * @param {import('playcanvas').GraphNode} socket
 * @param {{first: number, last: number}} window
 */
export function bindPortableGrip(group, socket, window) {
    const carrier = group.parent;
    if (!carrier) throw new Error('The portable prop has no authored parent.');
    const local = group.getLocalTransform().clone();
    const handOffset = new Mat4().mul2(new Mat4().invert(socket.getWorldTransform()), group.getWorldTransform());
    const transform = matrix => ({
        p: matrix.getTranslation(), r: new Quat().setFromMat4(matrix), s: matrix.getScale()
    });
    const held = transform(handOffset);
    const free = transform(local);
    return {
        group,
        update(frame) {
            const attached = frame >= window.first - 1e-6 && frame <= window.last + 1e-6;
            const parent = attached ? socket : carrier;
            if (group.parent === parent) return;
            const t = attached ? held : free;
            group.reparent(parent);
            group.setLocalPosition(t.p);
            group.setLocalRotation(t.r);
            group.setLocalScale(t.s);
        }
    };
}

/** Compare two rigid world transforms by position and angle, independently of quaternion sign. */
export function rigidError(actual, expected) {
    let trace = 0;
    for (const i of [0, 4, 8]) {
        const dot = actual[i]*expected[i] + actual[i+1]*expected[i+1] + actual[i+2]*expected[i+2];
        trace += dot / (Math.hypot(actual[i], actual[i+1], actual[i+2]) * Math.hypot(expected[i], expected[i+1], expected[i+2]));
    }
    return {
        metres: Math.hypot(actual[12]-expected[12], actual[13]-expected[13], actual[14]-expected[14]),
        degrees: Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180 / Math.PI
    };
}
