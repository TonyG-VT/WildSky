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

// The controller starts its arc on the key press. Spend the opening frames
// loading the legs on the take-off surface, catching the same arc by its
// summit. Nothing here changes horizontal travel, collisions or airtime.
const ease = (t: number) => {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
};
export function jumpTiming(phase: number, speed: number) {
    const leap = ease(speed / 3.5);
    const push = .105 - .04 * leap;
    const spring = ease((phase - push) / .26);
    const dip = ease(phase / (push * .64)) * (1 - ease((phase - push * .64) / .085));
    const tuck = ease((phase - push - .045) / .29) * (1 - ease((phase - .59) / .38));
    return { leap, spring, dip, tuck, loading: phase <= push };
}

export function jumpActing(rig: GraphNode) {
    const waist = rig.findByName('Waist')!;
    const legs = ['L_', 'R_'].map(prefix => {
        const foot = rig.findByName(prefix + 'Foot')!;
        return { foot, calf: foot.parent!, thigh: foot.parent!.parent!, bind: foot.getRotation().clone(),
            arm: rig.findByName(prefix + 'Upperarm')!, elbow: rig.findByName(prefix + 'Forearm')! };
    });
    let floor = 0, speed = 0, lead = 0, recovery = 1;
    const right = new Vec3(), forward = new Vec3();
    function swing(node: GraphNode, angle: number) {
        node.setRotation(new Quat().setFromAxisAngle(right, angle).mul(node.getRotation()));
    }
    // Set the angle from vertical in the plane of travel. Preserve the
    // captured twist and the sideways separation of the knees.
    function pitch(node: GraphNode, end: GraphNode, target: number, weight: number) {
        const v = end.getPosition().clone().sub(node.getPosition());
        const current = Math.atan2(v.dot(forward), -v.y) * 180 / Math.PI;
        swing(node, (current - target) * weight);
    }
    return (dt: number, yaw: number, y: number, phase: number | undefined, pace: number,
        grounded: boolean, takeoff: boolean, landing: boolean, leftDown: boolean) => {
        right.set(Math.cos(yaw * Math.PI / 180), 0, -Math.sin(yaw * Math.PI / 180));
        forward.set(-right.z, 0, right.x);
        if (grounded) floor = y;
        if (landing) recovery = 0;
        recovery += dt;
        if (phase === undefined) {
            const absorb = grounded ? ease(recovery / .095) * (1 - ease((recovery - .095) / .24)) : 0;
            if (absorb) swing(waist, 12 * absorb);
            return { y, loading: false, depth: absorb * (.052 + .024 * ease(speed / 3.5)) };
        }
        if (takeoff) {
            speed = pace;
            lead = leftDown ? 1 : 0;
            recovery = 1;
        }
        const { leap, spring, dip, tuck, loading } = jumpTiming(phase, speed);
        const open = ease(phase / .17) * (1 - ease((phase - .68) / .32));
        const gather = ease((phase - .68) / .32);
        swing(waist, 13 * dip + (2 + 9 * leap) * tuck + 6 * gather);
        for (const [i, leg] of legs.entries()) {
            const high = i === lead;
            const { arm, elbow, thigh, calf, foot, bind } = leg;
            swing(arm, 22 * dip + open * (high ? 24 * leap - 12 : -25 - 27 * leap));
            swing(elbow, -(high ? 7 : 24) * open);
            if (loading) continue;
            const lift = ease((phase - .06) / .15);
            const knee = high ? 44 + 30 * leap : 23 - 39 * leap;
            const shin = high ? -24 + 18 * leap : -40 - 30 * leap;
            pitch(thigh, calf, 5 + knee * tuck + (high ? 12 : 0) * gather, lift);
            pitch(calf, foot, -5 + shin * tuck - (high ? 0 : 12) * gather, lift);
            const level = new Quat().setFromAxisAngle(Vec3.UP, yaw).mul(bind);
            foot.setRotation(new Quat().slerp(foot.getRotation(), level, lift));
            swing(foot, (high ? 8 : 24) * tuck);
        }
        return { y: floor + (y - floor) * spring, loading, depth: .049 * dip };
    };
}
