import { Quat, Vec3, type GraphNode } from 'playcanvas';
import type { ChildPose } from '../../core/child-pose.ts';
import type { Footwork } from './ground-gait.ts';
import type { MorningWorld } from './island-world.mjs';

type Support = { y: number; normal: number[] };
export type Floor = (p: Vec3) => Support | undefined;

const clearance = 0.004;
const stepHeight = 0.30;
const minUp = Math.cos(50 * Math.PI / 180);

// The world returns the first hit. Continue below an overhead surface until
// we pass the expected sole height. Deeper hits can only be farther away.
export function footFloor(world: Pick<MorningWorld, 'ray'>): Floor {
    return ({ x, y, z }) => {
        let top = y + 0.45, best: Support | undefined;
        for (let i = 0; i < 6; i++) {
            const hit = world.ray([x, top, z], [x, y - 0.60, z]);
            if (!hit.hit) break;
            const height = hit.point[1];
            // An ankle can extend past the walkable path onto the hillside.
            // This only tilts the drawn boot. The controller still limits travel.
            if (hit.normal[1] >= minUp) {
                if (!best || Math.abs(height - y) < Math.abs(best.y - y))
                    best = { y: height, normal: hit.normal };
                if (height <= y) break;
            }
            // Step clear of this face, including a bevel parallel to the ray.
            top = height - 0.005;
            if (top <= y - 0.60) break;
        }
        return best;
    };
}

function aim(node: GraphNode, end: GraphNode, target: Vec3) {
    const origin = node.getPosition();
    const from = new Vec3().sub2(end.getPosition(), origin).normalize();
    const to = new Vec3().sub2(target, origin).normalize();
    node.setRotation(new Quat().setFromDirections(from, to).mul(node.getRotation()));
}

// Each leg is an ordinary two-bone chain. Bend the knee forwards, preserving
// the clip's twist by using the shortest swing to each solved direction.
function legFor(foot: GraphNode, soleHeight: number, side: number, rim: Vec3[]) {
    const calf = foot.parent!, thigh = calf.parent!;
    const upper = thigh.getPosition().distance(calf.getPosition());
    const lower = calf.getPosition().distance(foot.getPosition());
    const reach = (upper + lower) * 0.995;
    const bind = foot.getRotation().clone();
    const toe = foot.findByName(side ? 'R_ToeBase' : 'L_ToeBase'), toeBind = toe?.getLocalRotation().clone();
    const target = new Vec3(), heading = new Quat(), rotation = new Quat();
    let locked = false, settling = 0, lift = 0, swingHeight = 0;
    let floor: Support | undefined, swingY: number | undefined;
    const probe = new Vec3(), tilt = new Quat();

    // On discrete treads a long stride can leave only the toe supported
    // or reach past a step downhill. Seat the ankle before locking it.
    function tread(next: Vec3, center: Support, floorAt: Floor, travel: Vec3) {
        const back = next.clone().addScaled(travel, -0.15);
        const front = next.clone().addScaled(travel, 0.12);
        back.y = front.y = center.y + stepHeight / 2;
        const rear = floorAt(back), lead = floorAt(front);
        const higher = (hit: Support) => hit.normal[1] > 0.98 &&
            hit.y - center.y > 0.15 && hit.y - center.y < stepHeight;
        if (lead && higher(lead)) {
            next.copy(front);
            return lead;
        }
        if (rear && (higher(rear) || (lead && lead.y < center.y - 0.15 && Math.abs(rear.y - center.y) < 0.01))) {
            next.copy(back);
            return rear;
        }
        return center;
    }

    function fitSole(next: Vec3, center: Support, floorAt: Floor, canTilt: boolean): Support {
        const normal = new Vec3(center.normal);
        tilt.setFromDirections(Vec3.UP, normal).mul(heading);
        const ankleY = center.y + (soleHeight + clearance) / normal.y;
        // If the heel or toe crosses a riser, use the upper surface's plane,
        // including its tilt. Ignore surfaces more than a step above the sole.
        let raise = 0, support = center;
        for (const offset of rim) {
            tilt.transformVector(offset, probe);
            probe.x += next.x;
            probe.z += next.z;
            const y = ankleY + probe.y;
            probe.y = y + stepHeight / 2;
            const hit = floorAt(probe);
            if (!hit || hit.y > y + stepHeight || hit.y + clearance - y <= raise) continue;
            raise = hit.y + clearance - y;
            const [nx, ny, nz] = hit.normal;
            const height = hit.y + (nx * (probe.x - next.x) + nz * (probe.z - next.z)) / ny;
            support = { y: height, normal: hit.normal };
        }
        if (canTilt && raise > 0.025 && support.y > center.y)
            return fitSole(next, support, floorAt, false);
        return { y: center.y + raise, normal: center.normal };
    }

    return {
        joints: [thigh, calf, foot, ...(toe ? [toe] : [])],
        reset() {
            locked = false;
            floor = undefined;
            swingY = undefined;
            settling = lift = swingHeight = 0;
        },
        plan(dt: number, child: ChildPose, gait: Footwork, floorAt: Floor, drawn: number) {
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
            const travel = new Vec3(vx, 0, vz).normalize();
            next.addScaled(travel, step);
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
                next.y = child.position[1];
                heading.setFromAxisAngle(Vec3.UP, child.facing + offset);
                // Look ahead to the landing as the boot comes down. Approach
                // the new height during swing, completing the blend by contact.
                const local = floorAt(next);
                const down = t >= 0.5 || planted;
                const level = local && local.normal[1] > 0.98 && speed > 0;
                const preview = level ? stepHeight : clip.includes('run') ? 0.04 : 0;
                let ahead = down && !planted ? Math.min(preview, (1 - p) * span - step) : 0;
                const landing = next.clone().addScaled(travel, ahead);
                let hit = ahead ? floorAt(landing) : local;
                if (!hit && local) {
                    hit = local;
                    landing.copy(next);
                    ahead = 0;
                }
                // Keep the heel and toe clear of the old tread during lift-off too.
                if (hit && (down || lift < 0.02)) {
                    if (down && level && hit.normal[1] > 0.98) hit = tread(landing, hit, floorAt, travel);
                    hit = fitSole(landing, hit, floorAt, true);
                    // A stride over a broken edge can see the floor of the
                    // hollow below. Prefer the lip under the body if the next
                    // surface is more than one step below the drawn ground.
                    if (down && speed && !child.onStairs && hit.y < drawn - stepHeight) {
                        const near = new Vec3(...child.position).addScaled(travel, -0.15);
                        near.y = drawn;
                        const lip = floorAt(near);
                        if (lip && Math.abs(lip.y - drawn) < 0.10 && lip.normal[1] > 0.98) {
                            hit = fitSole(near, lip, floorAt, true);
                            landing.copy(near);
                            ahead = 0;
                        }
                    }
                    next.lerp(next, landing.addScaled(travel, -ahead), planted ? 1 : blend);
                }
                // Never store a partly eased height as a floor measurement.
                // A missed ray can finish the descent to the last good hit.
                floor = hit ?? floor;
                const goal = floor?.y ?? next.y;
                const remaining = speed ? (1 - support - p) * span / speed : settling;
                if (!planted && swingY !== undefined && remaining > dt && Math.abs(goal - swingY) > 0.05) {
                    const weight = Math.min(1, Math.max(dt / 0.06, 2 * dt / remaining));
                    swingY += Math.max(-0.08, Math.min(0.08, (goal - swingY) * weight));
                } else swingY = goal;
                const normal = floor ? new Vec3(floor.normal) : Vec3.UP;
                rotation.setFromDirections(Vec3.UP, normal).mul(heading).mul(bind);
                target.copy(next);
                target.y = swingY + (soleHeight + clearance) / normal.y + lift;
                // Leave a millimetre for the curved sole between the rim
                // samples on inclined stair collision.
                if (child.onStairs && normal.y < 0.98 && speed > 0) target.y += 0.001;
            }
            locked = planted;
            const hip = thigh.getPosition();
            const radius = Math.hypot(target.x - hip.x, target.z - hip.z);
            const need = hip.y - target.y - Math.sqrt(Math.max(0, reach * reach - radius * radius));
            if (planted) return need;
            // In mid-swing the foot can clear a hollow without reaching for
            // its bottom. Blend back to the full target near each contact.
            if (need > 0 && !settling) target.y += Math.max(need - stepHeight, need * rising);
            return 0;
        },
        solve(forward: Vec3) {
            const start = thigh.getPosition(), line = new Vec3().sub2(target, start);
            // Once the foot has landed the body may still coast past it.
            // Share any residual reach between the two segments in proportion
            // to their lengths. The sole stays rigid and the torso stays up.
            const length = Math.max(0.001, line.length());
            const extension = Math.max(1, length / reach);
            const distance = length / extension;
            line.normalize();
            const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
            const bend = Math.sqrt(Math.max(0, upper * upper - along * along));
            const across = forward.clone().addScaled(line, -line.dot(forward)).normalize();
            const knee = start.clone().addScaled(line, along * extension).addScaled(across, bend * extension);
            aim(thigh, calf, knee);
            calf.setPosition(knee);
            aim(calf, foot, target);
            foot.setPosition(target);
            foot.setRotation(rotation);
            if (toe && toeBind) toe.setLocalRotation(toeBind);
        },
    };
}

// Bind in the neutral pose. All edits are restored before advancing the
// animation again, and the capsule and camera never read the IK result.
export function footPlacement(rig: GraphNode, feet: GraphNode[], heights: number[], rims: Vec3[][]) {
    const legs = feet.map((foot, i) => legFor(foot, heights[i], i, rims[i]));
    const spine = rig.findByName('Spine01');
    const hip = rig.findByName('Hip') ?? rig;
    let height: number | undefined;
    let drop = 0;

    // Bound the displayed hip, including the clip's own bounce. The drawn
    // ground follows a different spring from the collision body on steps.
    function shift(dt: number, ground: number, requested: number) {
        const raw = hip.getPosition().y - ground;
        const goal = raw + requested;
        const limit = Math.min(0.016, dt * 0.9);
        height = height === undefined ? goal : Math.max(height - limit, Math.min(height + limit, goal));
        return height - raw;
    }
    return {
        joints: [...legs.flatMap(l => l.joints), ...(spine ? [spine] : [])],
        reset() {
            for (const leg of legs) leg.reset();
            drop = 0;
            height = undefined;
        },
        airborne(dt: number, ground: number, lift: number) {
            for (const leg of legs) leg.reset();
            drop = 0;
            return shift(dt, ground, Math.max(-0.02, Math.min(0.02, lift)));
        },
        place(dt: number, child: ChildPose, gait: Footwork, floorAt: Floor, ground = child.position[1]) {
            const angle = child.facing * Math.PI / 180;
            const forward = new Vec3(Math.sin(angle), 0, Math.cos(angle));
            if (spine && gait.lean)
                spine.setRotation(new Quat().setFromAxisAngle(forward, -gait.lean).mul(spine.getRotation()));
            const need = Math.max(0, ...legs.map(leg => leg.plan(dt, child, gait, floorAt, ground)));
            // Only a supporting leg bears weight. The idle clip has its own
            // lower stance, so release the extra crouch as the run blends out.
            const crouch = gait.clip === 'idle' ? 0 : Math.min(need, 0.04);
            drop += (crouch - drop) * (1 - Math.exp(-12 * dt));
            rig.translate(0, shift(dt, ground, -drop), 0);
            for (const leg of legs) leg.solve(forward);
        },
    };
}
