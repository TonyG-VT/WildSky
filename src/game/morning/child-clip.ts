import { AnimData, AnimTrack, type GraphNode, Quat, Vec3 } from 'playcanvas';

// The shipped Skywright capture contains five hops. The first lands at key 13 (30 fps).
export const JUMP_CYCLE_SECONDS = 13 / 30;

// Remove the capture origin once, when loading a clip. The hip's sway, lift and
// rotation still play on the skeleton. The controller supplies whole-body travel.
export function inPlaceClip(track: AnimTrack, upAxis?: number[]): AnimTrack {
    const curve = track.curves.find(c => c.paths.some(p =>
        p.entityPath.at(-1) === 'Hip' && p.propertyPath[0] === 'localPosition'));
    if (!curve) return track;
    const outputs = track.outputs.slice();
    const keys = Float32Array.from(outputs[curve.output].data);
    const times = track.inputs[curve.input].data;
    const climbing = track.name.startsWith('climb') || track.name === 'mantle';
    const origin = keys.slice(0, 3);
    const end = keys.slice(-3);
    for (let i = 0; i < times.length; i++) {
        const t = climbing ? (times[i] - times[0]) / (times[times.length - 1] - times[0]) : 0;
        for (const axis of [0, 1, 2]) {
            // Local Y is up in the rig. Retain each ordinary clip's rest height.
            if (axis === 1 && !climbing) continue;
            keys[3*i+axis] -= origin[axis] + (end[axis] - origin[axis]) * t;
        }
    }
    if (upAxis) {
        const up = upAxis.map(v => v / Math.hypot(...upAxis));
        const heights = Array.from(times, (_, i) =>
            up[0] * keys[3*i] + up[1] * keys[3*i+1] + up[2] * keys[3*i+2]);
        const mean = heights.reduce((sum, h) => sum + h, 0) / heights.length;
        heights.forEach((height, i) => {
            // Stairs retain half the gait bounce. During a jump the capsule
            // supplies all the lift, and the knees and hip keep their landing crouch.
            const d = height - heights[0];
            // Round the handoff from the capsule-driven arc to the hip-driven
            // crouch. A hard max(0, d) stops the hip's velocity in one frame.
            const width = 0.04;
            const jumpLift = d <= -width ? 0 : d >= width ? d : (d + width) ** 2 / (4 * width);
            const lift = track.name === 'jump' ? jumpLift : 0.5 * (height - mean);
            for (let axis = 0; axis < 3; axis++) keys[3*i+axis] -= lift * up[axis];
        });
    }
    outputs[curve.output] = new AnimData(3, keys);
    const duration = track.name === 'jump' ? JUMP_CYCLE_SECONDS : track.duration;
    return new AnimTrack(track.name, duration, track.inputs, outputs, track.curves); // These imported clips carry no authored playback events.
}

// Contacts can interrupt the jump clip at any phase. Blend from the pose the
// player saw; a second gait change during landing keeps the same airborne pose
// and game-time clock while PlayCanvas advances the destination gait normally.
export function landingBlend(root: GraphNode) {
    const duration = 0.175;
    const bones = root.find(() => true).map(node => ({
        node, position: node.getLocalPosition().clone(), rotation: node.getLocalRotation().clone(),
    }));
    const position = new Vec3(), rotation = new Quat();
    let elapsed = duration;
    return {
        start() {
            for (const bone of bones) {
                bone.position.copy(bone.node.getLocalPosition());
                bone.rotation.copy(bone.node.getLocalRotation());
            }
            elapsed = 0;
        },
        apply(dt: number) {
            if (elapsed >= duration) return;
            elapsed = Math.min(duration, elapsed + dt);
            const t = elapsed / duration, weight = t * t * (3 - 2 * t);
            for (const { node, position: startPosition, rotation: startRotation } of bones) {
                node.setLocalPosition(position.lerp(startPosition, node.getLocalPosition(), weight));
                node.setLocalRotation(rotation.slerp(startRotation, node.getLocalRotation(), weight));
            }
        },
    };
}
