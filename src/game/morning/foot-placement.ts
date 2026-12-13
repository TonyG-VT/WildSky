import { Quat, Vec3, type GraphNode } from 'playcanvas';
import type { ChildPose } from '../../core/child-pose.ts';
import type { Footwork } from './ground-gait.ts';

type Floor = (p: Vec3) => { y: number; normal: number[] } | undefined;

function aim(node: GraphNode, end: GraphNode, target: Vec3) {
    const origin = node.getPosition();
    const from = new Vec3().sub2(end.getPosition(), origin).normalize();
    const to = new Vec3().sub2(target, origin).normalize();
    node.setRotation(new Quat().setFromDirections(from, to).mul(node.getRotation()));
}

// Each leg is an ordinary two-bone chain. Bend the knee forwards, preserving
// the clip's twist by using the shortest swing to each solved direction.
function legFor(foot: GraphNode, soleHeight: number, side: number) {
    const calf = foot.parent!, thigh = calf.parent!;
    const upper = thigh.getPosition().distance(calf.getPosition());
    const lower = calf.getPosition().distance(foot.getPosition());
    const reach = (upper + lower) * 0.995;
    const bind = foot.getRotation().clone();
    const toe = foot.findByName(side ? 'R_ToeBase' : 'L_ToeBase'), toeBind = toe?.getLocalRotation().clone();
    const target = new Vec3(), heading = new Quat(), rotation = new Quat();
    let locked = false, settling = 0, lift = 0, swingHeight = 0;

    return {
        joints: [thigh, calf, foot, ...(toe ? [toe] : [])],
        reset() {
            locked = false;
            settling = lift = swingHeight = 0;
        },
        plan(dt: number, child: ChildPose, gait: Footwork, ground: number, floorAt: Floor) {
            const { support, span, clip } = gait;
            const signed = gait.feet[side] * (gait.back ? -1 : 1);
            // The support path travels backwards one stride per cycle. Blend
            // forward by one stride while airborne, matching velocity at both ends.
            const p = signed < -support ? signed + 1 : signed;
            const t = Math.max(0, Math.min(1, (p - support) / (1 - 2 * support)));
            const blend = t * t * (3 - 2 * t);
            // Shorter reach into a slope keeps the heel within leg length.
            const reachLimit = child.onStairs ? 0.185 : 0.295;
            const step = Math.max(-reachLimit, Math.min(reachLimit, (blend - p) * span));
            const [vx, , vz] = child.velocity, speed = Math.hypot(vx, vz);
            const turning = clip === 'turn_step';
            const offset = turning ? (blend - p) * Math.sign(gait.yaw) * 90 : 0;
            const bearing = (child.facing + offset) * Math.PI / 180;
            const width = (side ? -1 : 1) * (turning ? 0.09 : 0.065);
            const next = new Vec3(...child.position).addScaled(new Vec3(Math.cos(bearing), 0, -Math.sin(bearing)), width);
            if (speed) next.addScaled(new Vec3(vx, 0, vz), step / speed);
            // Hold the trailing toe low until the other foot lands on walks.
            // Running keeps its short flight between the two support windows.
            const rising = Math.sin(Math.PI * t) ** (turning || clip.includes('run') ? 2 : 4);
            const swing = turning ? 0.055 : Math.min(0.15, speed * 0.047);
            swingHeight += (swing - swingHeight) * Math.min(1, dt / 0.055);
            // Leave a planted foot fixed during braking and across clip changes.
            // Bring a moving foot down over the same 150 ms as the stop blend.
            if (clip !== 'idle') settling = 0;
            else if (!locked && lift > 0 && !settling) settling = 0.15;
            if (settling > 0) {
                const w = Math.min(1, dt / settling);
                next.lerp(target, next, w);
                lift *= 1 - w;
                settling = Math.max(0, settling - dt);
                gait.planted[side] = !settling;
            } else lift = clip === 'idle' ? 0 : rising * swingHeight;
            const planted = gait.planted[side];
            if (!locked || !planted) {
                // During a sharp change of direction the trailing foot leaves
                // its last plant gradually instead of jumping to a new path.
                if (locked) next.lerp(target, next, 0.35);
                target.copy(next);
                heading.setFromAxisAngle(Vec3.UP, child.facing + offset).mul(bind);
            }
            locked = planted;
            const hit = floorAt(target);
            const normal = hit ? new Vec3(hit.normal) : Vec3.UP;
            rotation.setFromDirections(Vec3.UP, normal).mul(heading);
            target.y = (hit?.y ?? ground) + (soleHeight + 0.004) / normal.y + lift;
            const hip = thigh.getPosition();
            const radius = Math.hypot(target.x - hip.x, target.z - hip.z);
            // Share any extra bend across the hips before solving either leg.
            return hip.y - target.y - Math.sqrt(Math.max(0, reach * reach - radius * radius));
        },
        solve(forward: Vec3) {
            const start = thigh.getPosition(), line = new Vec3().sub2(target, start);
            const distance = Math.max(0.001, Math.min(reach, line.length()));
            line.normalize();
            const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
            const bend = Math.sqrt(Math.max(0, upper * upper - along * along));
            const across = forward.clone().addScaled(line, -line.dot(forward)).normalize();
            const knee = start.clone().addScaled(line, along).addScaled(across, bend);
            aim(thigh, calf, knee);
            aim(calf, foot, target);
            foot.setRotation(rotation);
            if (toe && toeBind) toe.setLocalRotation(toeBind);
        },
    };
}

// Bind in the neutral pose. All edits are restored before advancing the
// animation again, and the capsule and camera never read the IK result.
export function footPlacement(rig: GraphNode, feet: GraphNode[], heights: number[]) {
    const legs = feet.map((foot, i) => legFor(foot, heights[i], i));
    const spine = rig.findByName('Spine01');
    let drop = 0;
    return {
        joints: [...legs.flatMap(l => l.joints), ...(spine ? [spine] : [])],
        reset() {
            for (const leg of legs) leg.reset();
            drop = 0;
        },
        place(dt: number, child: ChildPose, gait: Footwork, ground: number, floorAt: Floor) {
            const angle = child.facing * Math.PI / 180;
            const forward = new Vec3(Math.sin(angle), 0, Math.cos(angle));
            if (spine && gait.lean)
                spine.setRotation(new Quat().setFromAxisAngle(forward, -gait.lean).mul(spine.getRotation()));
            const need = Math.max(0, ...legs.map(leg => leg.plan(dt, child, gait, ground, floorAt)));
            drop = Math.min(0.18, Math.max(need, drop - dt * 0.7));
            rig.translate(0, -drop, 0);
            for (const leg of legs) leg.solve(forward);
        },
    };
}
