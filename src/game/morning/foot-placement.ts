import { Quat, Vec3, type GraphNode } from 'playcanvas';
import type { ChildPose } from '../../core/child-pose.ts';
import { transfer, type Footwork } from './ground-gait.ts';
import type { MorningWorld } from './island-world.mjs';

type Support = { y: number; normal: number[] };
export type Floor = (p: Vec3, rim?: boolean) => Support | undefined;

const clearance = 0.004;
const stepHeight = 0.30;
const minUp = Math.cos(50 * Math.PI / 180);

// The world returns the first hit. Continue below an overhead surface until
// we pass the expected sole height. Deeper hits can only be farther away.
export function footFloor(world: Pick<MorningWorld, 'ray'>): Floor {
    return ({ x, y, z }, rim = false) => {
        let top = y + 0.45, best: Support | undefined;
        for (let i = 0; i < 6; i++) {
            const hit = world.ray([x, top, z], [x, y - 0.60, z]);
            if (!hit.hit) break;
            const height = hit.point[1];
            // An ankle can extend past the walkable path onto the hillside.
            // This only tilts the drawn boot. The controller still limits travel.
            // A steep bank beside a ramp can clip the toe without
            // being a suitable plane to align the whole boot to.
            if (hit.normal[1] >= (rim ? 0.5 : minUp)) {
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
    const contact = new Vec3(), previous = new Vec3(), from = new Vec3();
    let fromLift = 0;
    let moving = false, raised = false, swinging = false;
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
        // Tilting about a seam can move the toe off the higher surface.
        // On the second pass settle back onto the new footprint.
        let raise = canTilt ? 0 : -Infinity, support = center;
        for (const offset of rim) {
            tilt.transformVector(offset, probe);
            probe.x += next.x;
            probe.z += next.z;
            const y = ankleY + probe.y;
            probe.y = y + stepHeight / 2;
            const hit = floorAt(probe, true);
            if (!hit || hit.y > y + stepHeight || hit.y + clearance - y <= raise) continue;
            raise = hit.y + clearance - y;
            const [nx, ny, nz] = hit.normal;
            const height = hit.y + (nx * (probe.x - next.x) + nz * (probe.z - next.z)) / ny;
            support = { y: height, normal: hit.normal };
        }
        if (canTilt && raise > 0.025 && support.y > center.y) {
            const raised = support.normal[1] >= minUp ? support : { y: center.y + raise, normal: center.normal };
            return fitSole(next, raised, floorAt, false);
        }
        return { y: center.y + (raise > -stepHeight ? raise : 0), normal: center.normal };
    }

    return {
        joints: [thigh, calf, foot, ...(toe ? [toe] : [])],
        get supporting() { return locked; },
        reset() {
            locked = false;
            moving = raised = swinging = false;
            floor = undefined;
            swingY = undefined;
            settling = lift = swingHeight = 0;
        },
        plan(dt: number, child: ChildPose, gait: Footwork, floorAt: Floor, drawn: number, rest: number, canStep: boolean) {
            const { support, span, clip, crossing } = gait;
            const signed = gait.feet[side] * (gait.back ? -1 : 1);
            // The support path travels backwards one stride per cycle. Blend
            // forward by one stride while airborne, matching velocity at both ends.
            const p = signed < -support ? signed + 1 : signed;
            const t = Math.max(0, Math.min(1, (p - support) / (1 - 2 * support)));
            const blend = t * t * (3 - 2 * t);
            // A boot already in the air when the player starts walking
            // out of a turn still owes its first walking contact.
            swinging = t > .08 && t < .8 && (clip === 'turn_step' || /walk|run/.test(clip));
            // Shorter reach into a slope keeps the heel within leg length.
            const reachLimit = child.onStairs ? 0.185 : 0.265;
            const step = Math.max(-reachLimit, Math.min(reachLimit, (blend - p) * span));
            const [vx, , vz] = child.velocity, speed = Math.hypot(vx, vz);
            const turning = clip === 'turn_step';
            const offset = turning ? (blend - p) * Math.sign(gait.yaw) * 90 : 0;
            const bearing = (child.facing + offset) * Math.PI / 180;
            const width = (side ? -1 : 1) * (turning ? 0.09 : 0.065);
            const next = new Vec3(...child.position).addScaled(new Vec3(Math.cos(bearing), 0, -Math.sin(bearing)), width);
            const travel = new Vec3(vx, 0, vz).normalize();
            next.addScaled(travel, step);
            if (crossing && child.tread) {
                // Centre the *sole*, whose toe is longer than the heel.
                next.x += child.tread.run * transfer - 0.04 * Math.sin(bearing);
                next.z = Math.max(child.tread.z0, Math.min(child.tread.z1, next.z));
            }
            const arcPower = turning || clip.includes('run') ? 2 : child.onStairs ? 4 : 1;
            const rising = Math.sin(Math.PI * t) ** arcPower;
            const swing = turning ? 0.055 : Math.min(0.15, speed * 0.047);
            swingHeight += (swing - swingHeight) * Math.min(1, dt / 0.055);
            // Finish the swing first. Only then can the supporting boot
            // step back under the hip. Never drag a loaded heel home.
            if (clip !== 'idle') settling = 0;
            else if (!settling && moving && (!locked || canStep)) {
                const offCentre = Math.hypot(next.x - target.x, next.z - target.z) > .055;
                const home = offCentre && floorAt(next);
                if ((!locked && lift > 0) || (home && Math.abs(home.y - drawn) < .12)) {
                    from.copy(target);
                    fromLift = lift;
                    locked = false;
                    settling = .15;
                }
            }
            if (settling > 0) {
                settling = Math.max(0, settling - dt);
                const u = 1 - settling / .15;
                next.lerp(from, next, ease((u - .1) / .8));
                lift = fromLift * (1 - ease(u)) + .04 * Math.sin(Math.PI * u);
                gait.planted[side] = !settling;
            } else lift = clip === 'idle' ? 0 : rising * swingHeight;
            const planted = gait.planted[side];
            const toeOff = locked && !planted ? Math.max(0, 1 - t / 0.08) : 0;
            if (!locked || !planted) {
                const takeoffY = target.y;
                // During a sharp change of direction the trailing foot leaves
                // its last plant gradually instead of jumping to a new path.
                next.y = child.position[1];
                heading.setFromAxisAngle(Vec3.UP, child.facing + offset);
                // Look ahead to the landing as the boot comes down. Approach
                // the new height during swing, completing the blend by contact.
                let local = floorAt(next);
                if (local && speed && !crossing && local.normal[1] < 0.99) {
                    // Move the support window uphill on inclines. The lead
                    // leg lands closer underneath us on the way down.
                    const [nx, ny, nz] = local.normal;
                    const grade = -(nx * travel.x + nz * travel.z) / ny;
                    next.addScaled(travel, Math.max(-0.11, Math.min(0.11, grade * 0.22)));
                    local = floorAt(next);
                }
                if (locked) {
                    next.lerp(target, next, 0.35);
                    next.y = child.position[1];
                    local = floorAt(next);
                }
                const down = t >= 0.5 || planted;
                const level = local && local.normal[1] > 0.98 && speed > 0;
                const preview = level ? stepHeight : clip.includes('run') ? 0.04 : 0;
                let ahead = down && !planted && !crossing ? Math.min(preview, (1 - p) * span - step) : 0;
                const landing = next.clone().addScaled(travel, ahead);
                let hit = ahead ? floorAt(landing) : local;
                if (!hit && local) {
                    hit = local;
                    landing.copy(next);
                    ahead = 0;
                }
                // The round capsule can balance on the very edge of a crate
                // with both ankle rays beyond it. Find the ledge beneath the
                // capsule before reaching for the floor of the gap.
                if (down && !crossing && (!hit || hit.y < drawn - stepHeight)) {
                    const [x, , z] = child.position;
                    const lip = new Vec3();
                    // On a narrow edge both boots may need to share a
                    // strip of support. Stagger them fore and aft there.
                    findLip: for (const across of [width, 0, -width / 2]) {
                        const offsets = across === width ? [0, -0.14, 0.14, -0.24, 0.24] : [0.22, -0.22];
                        for (const d of offsets) {
                            lip.set(x + across * Math.cos(bearing) + d * Math.sin(bearing), drawn,
                                z - across * Math.sin(bearing) + d * Math.cos(bearing));
                            const edge = floorAt(lip);
                            if (edge && Math.abs(edge.y - drawn) < 0.14) {
                                hit = edge;
                                landing.copy(lip);
                                ahead = 0;
                                break findLip;
                            }
                        }
                    }
                }
                // Keep the heel and toe clear of the old tread during lift-off too.
                if (hit && (down || lift < 0.02 || crossing)) {
                    if (!crossing && down && level && hit.normal[1] > 0.98) hit = tread(landing, hit, floorAt, travel);
                    const center = hit;
                    hit = fitSole(landing, center, floorAt, true);
                    // At a ramp end a heel can just catch the upper lip
                    // while the ankle is over open ground. Finish the
                    // stop a little farther onto the ankle's surface.
                    if (clip === 'idle' && hit.y > center.y + 0.10) {
                        for (const d of [0.06, 0.12, -0.06, -0.12]) {
                            const rest = new Vec3(landing.x + d * Math.sin(bearing), center.y,
                                landing.z + d * Math.cos(bearing));
                            const base = floorAt(rest);
                            if (!base || Math.abs(base.y - center.y) > 0.08) continue;
                            const fitted = fitSole(rest, base, floorAt, true);
                            if (Math.abs(fitted.y - center.y) > 0.08) continue;
                            hit = fitted;
                            landing.copy(rest);
                            break;
                        }
                    }
                    next.lerp(next, landing.addScaled(travel, -ahead), planted ? 1 : blend);
                }
                // Never store a partly eased height as a floor measurement.
                // A missed ray can finish the descent to the last good hit.
                floor = hit ?? floor;
                const goal = floor?.y ?? next.y;
                const remaining = speed ? (1 - support - p) * span / speed : settling;
                if (!planted && swingY !== undefined && remaining > dt && Math.abs(goal - swingY) > 0.05 &&
                    (!hit || hit.normal[1] > 0.98)) {
                    const weight = Math.min(1, Math.max(dt / 0.06, 2 * dt / remaining));
                    swingY += Math.max(-0.08, Math.min(0.08, (goal - swingY) * weight));
                } else swingY = goal;
                const normal = floor ? new Vec3(floor.normal) : Vec3.UP;
                rotation.setFromDirections(Vec3.UP, normal).mul(heading).mul(bind);
                target.copy(next);
                const ankle = (soleHeight + clearance) / normal.y;
                contact.copy(next);
                contact.y = goal + ankle;
                target.y = swingY + ankle + lift;
                if (crossing && child.tread && !planted) {
                    // Follow a single arc from take-off to landing, clearing
                    // both intervening edges instead of falling a whole riser
                    // in the frame that the last heel sample leaves its box.
                    const { index, levels } = child.tread;
                    const stride = Math.abs(gait.stairStride) * Math.sign(vx);
                    const from = Math.round(index + transfer - p * stride);
                    // The stone sill and the approach boards differ by
                    // about 2 cm. Land on the measured surface there.
                    const level = (i: number) => i <= 0 && Math.abs(goal - levels[0]) < 0.08 ?
                        goal : levels[Math.max(0, Math.min(levels.length - 1, i))];
                    const change = level(from + stride) - level(from);
                    const arc = Math.max(swingHeight, Math.min(.22, Math.abs(change) * .46));
                    const path = level(from) + change * blend + arc * Math.sin(Math.PI * blend);
                    // Passing over an intermediate tread is not a landing.
                    target.y = Math.max(goal + .045 * Math.sin(Math.PI * t), path) + ankle;
                }
                // Leave a millimetre for the curved sole between the rim
                // samples on inclined stair collision.
                if (child.onStairs && normal.y < 0.98 && speed > 0) target.y += 0.001;
                // At toe-off the next ray may already see a different
                // surface. Ease away from the actual plant at the same
                // pace as the first forward movement of the boot.
                target.y += (takeoffY - target.y) * toeOff;
                // Leave room for the curved sole on the first and last
                // moving frames. At normal speed the arc already clears it.
                if (!planted && (settling || speed || turning) && !crossing)
                    target.y = Math.max(target.y, swingY + ankle + Math.min(.014, dt * .84));
            }
            locked = planted;
            const hip = thigh.getPosition();
            // Anticipate the support height as the leg comes forward. A
            // swing over empty space never bears the weight of the body.
            // Keep the leg loaded through the toe roll. Releasing all
            // weight at once lifts the heel abruptly on rising ground.
            const push = Math.min(1, Math.max(0, (0.14 - t) / 0.08));
            // A boot hanging over a gap cannot pull the pelvis down.
            const weight = floor && floor.y < drawn - stepHeight ? 0 :
                planted ? 1 : settling ? 1 - settling / 0.15 : Math.max(push, 2 * t - 1);
            const radius = Math.hypot(contact.x - hip.x, contact.z - hip.z);
            const vertical = Math.sqrt(Math.max(0, reach * reach - radius * radius));
            const ankleY = push && !planted ? target.y : contact.y;
            // Standing can raise the pelvis as well as lower it. Leave the
            // soft bend already built into reach, without the stride cushion.
            const drop = hip.y - ankleY - vertical + 0.012 * (1 - rest);
            return weight * Math.min(stepHeight, Math.max(-0.09 * rest, drop));
        },
        solve(forward: Vec3, gait: Footwork, travel: number, floorAt: Floor) {
            // Entering a flight can rephase the feet or expose a new
            // ledge. Finish the swing to the new contact over several
            // frames instead of snapping straight to a different tread.
            const delta = previous.distance(target);
            if (moving && travel > 0 && delta > travel) {
                target.lerp(previous, target, travel / delta);
                locked = gait.planted[side] = false;
            }
            const start = thigh.getPosition(), line = new Vec3().sub2(target, start);
            // The hip is rate limited. An out-of-reach landing must finish
            // its swing first, or push off if the body has passed the foot.
            // Rotate both joints without ever translating a bone.
            if (line.length() > reach) {
                locked = gait.planted[side] = false;
                line.normalize().mulScalar(reach);
                target.add2(start, line);
            }
            previous.copy(target);
            moving = true;
            const distance = Math.max(0.001, line.length());
            line.normalize();
            const along = (upper * upper - lower * lower + distance * distance) / (2 * distance);
            const bend = Math.sqrt(Math.max(0, upper * upper - along * along));
            const across = forward.clone().addScaled(line, -line.dot(forward)).normalize();
            const knee = start.clone().addScaled(line, along).addScaled(across, bend);
            aim(thigh, calf, knee);
            aim(calf, foot, target);
            foot.setRotation(rotation);
            if (toe && toeBind) toe.setLocalRotation(toeBind);

            // Listen to the drawn ankle after both joints and the reach
            // limit. A support request can precede contact by several draws.
            // The sole is 4 mm above its fitted plane at "contact".
            const at = foot.getPosition();
            if (swinging && at.y - contact.y > .02) raised = true;
            if (!raised || !floor || at.distance(contact) > .005) return false;
            // The swing looks ahead up to one tread. The ankle can reach
            // that height while it is still over the lower board. Only
            // the footprint directly below the drawn boot can take weight.
            const under = floorAt(at);
            if (!under) return false;
            const sole = fitSole(at, under, floorAt, true);
            const gap = at.y - sole.y - (soleHeight + clearance) / sole.normal[1];
            if (Math.abs(gap) > .005) return false;
            raised = false;
            return true;
        },
    };
}

const ease = (t: number) => {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
};

// Layer the quiet acting over the captured arm and finger motion. The clip
// has a long sideways offset and rocks back on the heels. Locate its actual
// thigh sockets before shifting weight, then solve both legs below.
function standing(rig: GraphNode, feet: GraphNode[]) {
    const waist = rig.findByName('Waist'), neck = rig.findByName('NeckTwist01');
    const head = rig.findByName('Head');
    const arms = ['L_Upperarm', 'R_Upperarm'].map(n => rig.findByName(n));
    const joints = [waist, neck, ...arms].filter((n): n is GraphNode => !!n);
    const thighs = feet.map(foot => foot.parent!.parent!);
    let clock = 0, amount = 0;
    return {
        joints,
        reset() { amount = clock = 0; },
        pose(dt: number, child: ChildPose, forward: Vec3, idle: boolean) {
            if (!waist || !head || thighs.length !== 2) return 0;
            clock += dt;
            amount = Math.max(0, Math.min(1, amount + (idle ? dt / .32 : -dt / .12)));
            const weight = ease(amount);
            if (!weight) return 0;
            const side = new Vec3(forward.z, 0, -forward.x);
            const breath = Math.sin(clock * 2.26 + .32 * Math.sin(clock * .8));
            const sway = Math.tanh(1.9 * Math.sin(clock * .91 + .55 * Math.sin(clock * .53)));
            const middle = new Vec3().lerp(thighs[0].getPosition(), thighs[1].getPosition(), .5);
            const shift = new Vec3(...child.position).sub(middle);
            shift.y = 0;
            shift.addScaled(side, .038 * sway).addScaled(forward, -.008);
            rig.translate(shift.mulScalar(weight));

            // Different holds for the two looks, with the chin dipping into
            // each change of direction. Use game seconds even across cuts.
            const t = clock % 17.6;
            const look = ease((t - 2) / .52) - ease((t - 3.4) / .66)
                - .82 * (ease((t - 8.9) / .38) - ease((t - 9.65) / .59))
                + .58 * (ease((t - 13.1) / .44) - ease((t - 13.7) / .63));
            function rotate(node: GraphNode | null, axis: Vec3, angle: number) {
                if (node) node.setRotation(new Quat().setFromAxisAngle(axis, angle * weight).mul(node.getRotation()));
            }
            const trunk = head.getPosition().clone().sub(waist.getPosition());
            const pitch = Math.atan2(trunk.dot(forward), trunk.y) * 180 / Math.PI;
            rotate(waist, side, 4 - pitch - 2 * breath);
            rotate(waist, forward, 3.6 * sway);
            rotate(waist, Vec3.UP, 6 * look);
            rotate(neck, Vec3.UP, 19 * look);
            rotate(neck, side, -3 + 1.2 * breath + 13 * Math.abs(look) * (1 - Math.abs(look)));
            for (const [i, arm] of arms.entries()) {
                rotate(arm, side, (i ? -1 : 1) * (5 * sway + 2 * breath));
                rotate(arm, forward, -3 * sway + (i ? -1 : 1) * (2 + breath));
            }
            return weight;
        },
    };
}

// Bind in the neutral pose. All edits are restored before advancing the
// animation again, and the capsule and camera never read the IK result.
export function footPlacement(rig: GraphNode, feet: GraphNode[], heights: number[], rims: Vec3[][]) {
    const legs = feet.map((foot, i) => legFor(foot, heights[i], i, rims[i]));
    const spine = rig.findByName('Spine01');
    const stand = standing(rig, feet);
    const hip = rig.findByName('Hip') ?? rig;
    let height: number | undefined;
    let last: Vec3 | undefined;

    // Bound the displayed hip, including the clip's own bounce. The drawn
    // ground follows a different spring from the collision body on steps.
    function shift(dt: number, ground: number, requested: number) {
        const raw = hip.getPosition().y - ground;
        const goal = raw + requested;
        const limit = Math.min(0.015, dt * 0.9);
        height = height === undefined ? goal : Math.max(height - limit, Math.min(height + limit, goal));
        return height - raw;
    }
    return {
        joints: [...legs.flatMap(l => l.joints), ...(spine ? [spine] : []), ...stand.joints],
        reset() {
            for (const leg of legs) leg.reset();
            stand.reset();
            last = undefined;
            height = undefined;
        },
        airborne(dt: number, ground: number, lift: number) {
            for (const leg of legs) leg.reset();
            stand.reset();
            return shift(dt, ground, Math.max(-0.02, Math.min(0.02, lift)));
        },
        place(dt: number, child: ChildPose, gait: Footwork, floorAt: Floor, ground = child.position[1], depth = 0) {
            // A camera cut alone keeps both anchors. A saved start or a
            // return to footing must not reach back to a boot in another shot.
            const [x, y, z] = child.position;
            if (last && (child.rescue || Math.hypot(x - last.x, z - last.z) > .45 + 3.5 * dt)) this.reset();
            (last ??= new Vec3()).set(x, y, z);
            const angle = child.facing * Math.PI / 180;
            const forward = new Vec3(Math.sin(angle), 0, Math.cos(angle));
            if (spine && gait.lean)
                spine.setRotation(new Quat().setFromAxisAngle(forward, -gait.lean).mul(spine.getRotation()));
            const rest = stand.pose(dt, child, forward, gait.clip === 'idle');
            const need = Math.max(...legs.map((leg, i) =>
                leg.plan(dt, child, gait, floorAt, ground, rest, !!legs[1 - i]?.supporting)));
            rig.translate(0, shift(dt, ground, -need - depth), 0);
            // A free boot travels about twice as fast as the child. Allow
            // for lifting over a riser as well as advancing along the path.
            const travel = dt * (3 + 1.9 * Math.hypot(child.velocity[0], child.velocity[2]));
            let landed = false;
            for (const leg of legs) if (leg.solve(forward, gait, travel, floorAt)) landed = true;
            return landed;
        },
    };
}
