// The same capsule, body springs, input and camera served to the game and exercised in Node.
import { Controller } from '../../../engine-tests/movement/src/controller.mjs';
import { angleBetween, wrapDeg, clamp } from '../../../engine-tests/movement/src/math.mjs';
import { G } from '../../../engine-tests/movement/src/ammo-world.mjs';
import { CAM_MASK, visibleShare } from '../../../engine-tests/movement/src/camera.mjs';
import { ViewCamera, DISTANCES } from '../../../engine-tests/movement/src/view-camera.mjs';
import { MANUAL_TURN_ACCEL, MANUAL_TURN_SPEED } from '../../../engine-tests/movement/src/player.mjs';
import { PIER } from '../../../engine-tests/greybox/src/layout.mjs';

import { GroundDrive } from './ground-drive.mjs';
import { TouchCamera } from './touch-camera.mjs';
import { shownCamera } from './walk-input.ts';
import { canJumpBack, nearbyExit, onRoute, routeToSafe } from './return-grid.mjs';

const FOOTING_TIME = 0.12;
const RESCUE_TIME = 1.95;
const stairs = PIER.stairs;
const run = (stairs.x1 - stairs.x0) / (stairs.rises - 1);
const levels = Array.from({ length: stairs.rises + 1 }, (_, i) => i ? i * PIER.top / stairs.rises : 0.035);
// Leave room for the narrow trim and the outside edge of the supporting sole.
const tread = { run, levels, z0: stairs.z0 + 0.06, z1: stairs.z1 - 0.06 };

// Each box supports the capsule on its *edge* before its centre crosses
// the riser. Follow the line through the tread centres for the drawing.
// Blend into ordinary ground on the landings and along both side edges.
function pierSteps(ch, height) {
    const [x, y, z] = ch.pos;
    const index = (x - stairs.x0) / run + 0.5;
    const edge = Math.min(z - stairs.z0, stairs.z1 - z);
    if (!ch.grounded || edge < 0 || index < -2 || index > stairs.rises + 1) return;
    const i = clamp(Math.floor(index), 0, stairs.rises - 1);
    const level = levels[i] + (levels[i + 1] - levels[i]) * clamp(index - i, 0, 1);
    if (Math.abs(y - level) > ch.o.stepUp) return;
    const weight = Math.min(1, edge / ch.o.radius, (index + 2) / 2, stairs.rises + 1 - index);
    return { index, height: height + weight * (level - height) };
}
const RING = Array.from({length: 8}, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);

export class IslandWalk {
    constructor(world) {
        this.world = world;
        // The installed run clip swings a hand 0.394 m from the root. Its walk
        // stays inside the ordinary 0.28 m capsule, including in narrow doorways.
        this.child = new Controller(world, { runningArms: { radius: 0.40, height: 0.73, walkSpeed: 1.81 } });
        this.camera = new ViewCamera(world);
        this.facing = this.child.yaw;
        this.facingRate = 0;
        this.turnRate = 0;
        this.safe = null;
        this.drive = new GroundDrive();
        this.touchCamera = new TouchCamera();
        this.fallTime = 0;
        this.jumping = false;
        this.respawned = false;
        this.onCatch = null;
    }

    place(position, yaw, preserveLook = false, guided = false) {
        const ch = this.child;
        ch.place(position, yaw);
        ch.leftAt = ch.pressedAt = -1e9;
        this.turnRate = this.fallTime = this.steadyTime = this.airTime = 0;
        this.checkedLanding = null;
        this.lastGroundY = ch.pos[1];
        this.needsLanding = false;
        this.jumpedFromGround = false;
        this.drive = new GroundDrive();
        this.touchCamera = new TouchCamera();
        // The initial visit needs a verified starting point even with the clock paused.
        // Later placements must earn their own footing before replacing it.
        if (!this.safe && ch.grounded && ch.groundKind === 'stable') this.checkFooting();
        this.facing = ch.yaw;
        this.aligningHeading = false;
        this.facingRate = 0;
        this.jumping = false;
        this.drawSpring = null;
        this.flightHeights = null;
        this.placement = { preserveLook, guided };
    }

    supportedAround(radius, [x, y, z] = this.child.pos) {
        const ch = this.child;
        for (const [dx, dz] of RING) {
            const u = x + radius * dx, v = z + radius * dz;
            const hit = this.world.ray([u, y + ch.o.stepUp, v], [u, y - ch.o.stepDown, v], ch.mask);
            if (!hit.hit || ch.tiltHere(hit.normal) > ch.o.maxSlope) return false;
        }
        return true;
    }

    // On a tread or crate the round foot can rest on a sound edge with
    // the centre ray in space. For a jump, look for room to step off it.
    // Look across the capsule, then one radius farther for an exit from
    // a low prop. A half-radius ring spans over 25 cm in every
    // direction, wider than a 24 cm beam. A hop back up needs a full
    // landing. Neither test makes this edge a saved return point.
    hopLanding() {
        const ch = this.child, [x, y, z] = ch.pos;
        const { radius, stepUp, jumpHeight, height, maxSlope, skin } = ch.o;
        for (const distance of [radius, 2 * radius, 3 * radius]) {
            const reach = distance > 2 * radius ? jumpHeight : stepUp;
            for (const [dx, dz] of RING) {
                const u = x + distance * dx, v = z + distance * dz;
                const hit = this.world.ray([u, y + reach, v], [u, y - height, v], ch.mask);
                if (!hit.hit || ch.tiltHere(hit.normal) > maxSlope) continue;
                const raised = hit.point[1] > y + stepUp;
                if (!this.supportedAround(raised ? radius : radius / 2, hit.point)) continue;
                // On a slope the round foot rests above the vertical ray.
                const lift = radius * (1 / hit.normal[1] - 1);
                if ((hit.point[1] < y - ch.o.stepDown || distance > 2 * radius) &&
                    this.world.depth(ch.centreAt([u, hit.point[1] + skin + lift, v]), radius, height, ch.mask) >= 0.01) continue;
                return true;
            }
        }
        return false;
    }

    // Continuous steps and level hops can retrace their approach, including
    // on the upper floor of a building. A drop needs an outgoing route.
    // Only a close match on this floor can become a new return point.
    connected() {
        const ch = this.child, grid = this.world.returnGrid;
        if (!this.fallTime || this.fellFrom - ch.pos[1] <= ch.o.stepUp) return true;
        if (grid) return onRoute(grid, ch.pos, 0.6, ch.o.stepUp + 0.01) || nearbyExit(ch, this.world) ||
            (this.jumpedFromGround && canJumpBack(ch, this.world, this.takeoff));
        if (!this.safe || this.fellFrom - ch.pos[1] <= ch.o.jumpHeight) return true;
        const last = this.checkedLanding;
        if (last && last.pos.every((p, i) => Math.abs(p - ch.pos[i]) < ch.o.radius)) return last.ok;
        const ok = routeToSafe(ch, this.world, this.safe.position);
        this.checkedLanding = { pos: ch.pos.slice(), ok };
        return ok;
    }

    checkFooting() {
        const ch = this.child;
        // Turning on a verified spot doesn't change the capsule's support.
        if (!this.fallTime && this.safe && this.safe.position.every((p, i) => Math.abs(p - ch.pos[i]) < ch.o.skin)) {
            this.safe.yaw = ch.yaw;
            return;
        }
        // A narrow path ends a fall, but a glancing hit or a foot wedged
        // between broken boards can register as grounded with no floor below.
        const centred = ch.groundKind === 'stable' && ch.floorUnder(0.08);
        const grid = this.world.returnGrid;
        const onFloor = !grid || onRoute(grid, ch.pos, 0.6, ch.o.stepUp + 0.01);
        if (!centred || (this.fallTime && this.needsLanding && !this.supportedAround(ch.o.radius))) {
            if (!this.fallTime || !this.jumpedFromGround || !this.hopLanding()) return;
        }
        if (!this.connected()) return;
        this.fallTime = 0;
        this.lastGroundY = ch.pos[1];
        // A return spot needs another 12 cm of floor beyond the capsule.
        if (!onFloor || !centred || !this.supportedAround(ch.o.radius + 0.12)) return;
        this.safe = { position: ch.pos.slice(), yaw: ch.yaw };
    }

    returnToSafety(sample) {
        const pos = this.safe.position;
        this.place(pos, this.safe.yaw, true);
        this.drive.block(sample);
        this.respawned = true;
        if (this.onCatch) this.onCatch(pos);
    }

    setCatch(fn) {
        this.onCatch = fn;
    }

    updateFooting(dt, sample, previous) {
        const ch = this.child;
        // A missed short jump can find stable rock under the broken walkway.
        // Reuse the saved footing before that contact can cancel the fall timer.
        // The seated plank and the restored deck keep supported feet above this cut.
        const [x, y, z] = ch.pos;
        this.airTime = ch.mode === 'air' ? this.airTime + dt : 0;
        const missedDock = previous[1] > -0.45 && y <= -0.45 &&
            x >= 19.30 && x <= 20.70 && z >= 12 && z <= 14;
        if (this.safe && missedDock && (ch.mode === 'air' || this.fallTime)) return this.returnToSafety(sample);

        // A buffered jump can take off on the landing tick. The feet can
        // also clear a lip between the last periodic check and rescue.
        // End the fall in either case without saving a brief touch.
        const atDeadline = this.fallTime + dt >= RESCUE_TIME && ch.mode === 'ground' &&
            ch.grounded && ch.groundKind === 'stable';
        if (this.fallTime && (atDeadline || ch.events.some(e => e.type === 'land' && e.kind === 'stable')) &&
            ch.depth < 0.01 && ch.floorUnder(0.08) && this.supportedAround(ch.o.radius) && this.connected()) {
            this.fallTime = 0;
            this.lastGroundY = y;
        }
        if (ch.mode === 'air' && !this.fallTime) {
            // The rounded foot can already have rolled down the rim.
            this.fellFrom = Math.max(this.lastGroundY ?? previous[1], previous[1]);
            this.takeoff = previous;
            this.checkedLanding = null;
            this.needsLanding = false;
            this.jumpContactY = null;
        }
        // A jump during the short grace period off a rim counts too. A
        // tumble beyond a body height after landing on a rail is a fall.
        // Measure that second drop from contact, including on a steep hill.
        // Repeated attempts to jump from a trapped sliver cannot rearm it.
        if (ch.mode === 'air') {
            const tumbled = this.jumpContactY != null && y < this.jumpContactY - ch.o.height;
            if (!this.jumping && (!this.fallTime || tumbled)) this.jumpedFromGround = false;
            else if (this.jumping && !this.needsLanding) this.jumpedFromGround = true;
        } else if (ch.grounded && this.jumpedFromGround) this.jumpContactY ??= y;
        // Remember the drop before testing a landing. A sliver too far
        // down to step back up can catch the feet even before the 80 cm
        // cut. A level jump at a walkable edge still ends normally.
        if (this.safe && (ch.mode === 'air' || this.fallTime)) {
            this.needsLanding ||= y < Math.max(this.fellFrom - ch.o.stepUp, this.safe.position[1] - 0.8);
        }
        const jumpEdge = this.fallTime && this.jumpedFromGround && ch.groundKind === 'edge';
        if (ch.mode === 'ground' && ch.grounded && (ch.groundKind === 'stable' || jumpEdge) && ch.depth < 0.01) {
            this.steadyTime += dt;
            if (this.steadyTime >= FOOTING_TIME) {
                this.steadyTime = 0;
                this.checkFooting();
            }
        } else {
            this.steadyTime = 0;
            if (ch.mode !== 'air' && ch.mode !== 'ground') {
                this.fallTime = 0;
                this.lastGroundY = y;
            }
        }
        if (ch.mode !== 'air' && !this.fallTime) return;
        this.fallTime += dt;
        // A rock crease can hold the capsule suspended without any further drop.
        if (this.safe && this.fallTime >= RESCUE_TIME && (this.needsLanding || this.airTime >= RESCUE_TIME)) {
            this.returnToSafety(sample);
        }
    }

    // The kit already glides over discrete steps. At the ends of a continuous
    // ramp or a landing, carry its drawn vertical velocity into a damped
    // spring. At constant speed the drawing meets the capsule again.
    bodyY(height, dt, onStairs, airborne, pier = false) {
        const last = this.drawSpring;
        if (!last || dt <= 0) {
            this.drawSpring = { height, speed: 0, offset: 0, relativeSpeed: 0, stairsTime: onStairs ? 0 : -1, entryOffset: 0, drawn: height };
            return height;
        }
        // Present a jump or drop two ticks behind the capsule. A symmetric
        // five-sample filter rounds both ends of the arc and cannot overshoot
        // the floor on landing, even after a long fall.
        if (airborne || this.flightHeights) {
            const heights = this.flightHeights ?? Array(5).fill(last.drawn);
            heights.shift();
            heights.push(height);
            const drawn = (heights[0] + 2 * heights[1] + 3 * heights[2] + 2 * heights[3] + heights[4]) / 9;
            this.landedTicks = airborne ? 0 : this.landedTicks + 1;
            this.flightHeights = this.landedTicks < 6 ? heights : null;
            this.drawSpring = { height, speed: (height - last.height) / dt, offset: drawn - height,
                relativeSpeed: (drawn - last.drawn - height + last.height) / dt,
                stairsTime: -1, entryOffset: 0, drawn };
            return drawn;
        }
        const speed = (height - last.height) / dt;
        const relative = last.relativeSpeed + last.speed - speed;
        // Hold onto uphill velocity when coming to rest, then settle back to
        // the tread. Travelling uses the kit's faster body response.
        const w = pier ? 36 : onStairs && Math.abs(speed) >= 0.1 ? 28 : 12;
        const decay = Math.exp(-w * dt);
        const b = relative + w * last.offset;
        const offset = (last.offset + b * dt) * decay;
        // When the capsule first meets a ramp it can rise a little faster than its
        // horizontal travel up the steepest walkable slope. Ease that initial step
        // under the drawn body. The ordinary spring handles the rest of the flight.
        const stairsTime = onStairs ? Math.max(0, last.stairsTime + dt) : -1;
        const target = height + offset;
        let drawn = target + last.entryOffset * Math.exp(-12 * dt);
        if (onStairs && stairsTime < 0.2) {
            const travel = Math.hypot(this.velocity[0], this.velocity[2]) * dt;
            if (travel > this.child.o.skin) {
                const rise = travel * Math.tan(this.child.o.maxSlope * Math.PI / 180);
                drawn = Math.max(last.drawn - rise, Math.min(last.drawn + rise, drawn));
            }
        }
        this.drawSpring = { height, speed, offset, relativeSpeed: (relative - w * b * dt) * decay,
            stairsTime, entryOffset: drawn - target, drawn };
        return drawn;
    }

    // Lining up walks the capsule to the rung. Its instantaneous path direction
    // can swing while centering on that narrow point. Keep the player's turn
    // through the approach, then turn the drawing onto the actual climbing face.
    // A mantle also sets its physical heading to the ledge face at takeoff.
    bodyHeading(dt) {
        const ch = this.child;
        const climbing = ch.task?.kind === 'climb' || ch.task?.kind === 'mantle';
        if (dt <= 0) return this.facing;
        if (ch.liningUp || climbing) this.aligningHeading = true;
        if (!this.aligningHeading) {
            this.facingRate = -this.turnRate;
            return ch.yaw;
        }
        const rateChange = MANUAL_TURN_ACCEL * dt;
        if (ch.liningUp && this.turnRate !== 0) {
            this.facingRate += clamp(-this.turnRate - this.facingRate, -rateChange, rateChange);
            return wrapDeg(this.facing + this.facingRate * dt);
        }
        const target = climbing ? ch.task.yaw : ch.yaw;
        const gap = angleBetween(this.facing, target);
        const speed = Math.min(MANUAL_TURN_SPEED, Math.sqrt(MANUAL_TURN_ACCEL * Math.abs(gap)));
        this.facingRate += clamp(Math.sign(gap) * speed - this.facingRate, -rateChange, rateChange);
        const change = this.facingRate * dt;
        if (Math.sign(change) === Math.sign(gap) && Math.abs(change) >= Math.abs(gap)) {
            this.facingRate = 0;
            this.aligningHeading = !!(climbing || ch.liningUp);
            return target;
        }
        return wrapDeg(this.facing + change);
    }

    step(dt, sample, carried) {
        this.respawned = false;
        const ch = this.child;
        const control = this.drive.read(dt, ch, sample, this.turnRate, this.placement ? null : shownCamera(this.camera.pose));
        this.turnRate = control.turnRate;
        if (dt > 0) {
            const previous = ch.pos.slice();
            ch.step(dt, control.input);
            // Consume the kit's one-step event stream. Buffered and coyote jumps can start
            // later than the button press. An ordinary drop is airborne but isn't a jump.
            for (const e of ch.events) if (e.type === 'jump') this.jumping = true;
            if (ch.grounded || ch.task) this.jumping = false;
            this.updateFooting(dt, sample, previous);
            ch.events.length = 0;
            if (this.respawned) previous.splice(0, 3, ...ch.pos);
            this.velocity = ch.pos.map((v, i) => (v - previous[i]) / dt);
            this.drive.travelled(ch, this.velocity);
        } else this.velocity = [0, 0, 0];

        const floorSkin = ch.grounded && ch.mode === 'ground' ? ch.o.skin : 0;
        const ramp = ch.grounded && this.world.tagOf(ch.groundId) === 'stairs';
        const height = ch.pos[1] + ch.visOff - floorSkin;
        const pier = pierSteps(ch, height);
        const onStairs = ramp || !!pier && ch.pos[0] >= stairs.x0 && ch.pos[0] < stairs.x1 &&
            this.world.infoOf(ch.groundId)?.part?.startsWith('dock.stair.') === true;
        const [nx, ny, nz] = ch.groundNormal;
        const [vx, , vz] = this.velocity;
        const speed = Math.hypot(vx, vz);
        const grade = ch.grounded && speed > 0.001 && ny > 0.8 ? -(nx * vx + nz * vz) / (ny * speed) : 0;
        const drawn = [ch.pos[0], this.bodyY(pier?.height ?? height, dt, ramp, ch.mode === 'air', !!pier), ch.pos[2]];
        this.camera.setDistance(DISTANCES[sample.distanceIndex]);
        const facing = this.bodyHeading(dt);
        this.facing = facing;
        const target = {pos: drawn, yaw: facing, sharedHeight: true, onStairs, jumping: this.jumping,
            climbing: ch.task?.kind === 'climb',
            fallSpeed: ch.mode === 'air' && !this.jumping ? Math.max(0, -this.velocity[1]) : 0,
            moving: Math.hypot(ch.vel[0], ch.vel[2]) > 0.15, turning: Math.abs(this.turnRate) > 0.5,
            frame: ch.frame, framePose: ch.frame.pose };
        // On a guided walk the live step has already advanced the camera.
        // A second solve at dt=0 would discard its turn limits at every mark.
        const liveView = this.placement?.guided && dt === 0 ? this.camera.pose : null;
        if (this.placement) {
            if (!liveView) this.camera.reset(target, this.placement.preserveLook);
            this.placement = null;
        }
        if (!liveView) this.touchCamera.follow(dt, this.camera, target, sample, this.drive.touch);
        const camera = liveView ?? this.camera.update(dt, target, sample);
        let surface = null;
        if (ch.grounded) {
            const info = ch.groundId != null ? this.world.infoOf(ch.groundId) : null;
            surface = info?.part || (ch.groundId != null ? this.world.tagOf(ch.groundId) : null) || 'ground';
        }
        return {
            child: {position: ch.pos.slice(), velocity: this.velocity, facing,
                grounded: ch.grounded, onStairs, grade,
                ...(pier && pier.index >= -1 && { tread: { index: pier.index, ...tread } }),
                jumping: this.jumping, mode: ch.mode, carried: carried ? {...carried} : null,
                runHeld: this.drive.runHeld, blocked: this.drive.obstruction, surface,
                standsOn: surface ? { name: surface, height: ch.pos[1] } : null,
                purposefulAir: this.jumping || ch.mode === 'climb' || ch.mode === 'mantle',
                rescue: this.respawned ? 'return-to-footing' : null,
                coasting: this.drive.coasting },
            // Match a single take-off and landing pose to the capsule's flight.
            jumpPhase: this.jumping ? Math.max(0, Math.min(1,
                0.5 - ch.vel[1] / (2 * Math.sqrt(2 * ch.o.gravity * ch.o.jumpHeight)))) : undefined,
            drawn, camera: {...camera, distance: this.camera.o.distance}, turnRate: this.turnRate,
            touchMoving: this.drive.touch, held: sample.held, capsuleDepth: ch.depth,
        };
    }

    sight(frame, aspect) {
        const w = this.world, c = frame.camera;
        const contacts = w.contactsOf(w.sphereShape(0.18), c.pos, CAM_MASK | G.THIN, 'view');
        return {
            cameraDepth: contacts.reduce((n, hit) => Math.max(n, hit.depth), 0),
            visibleShare: visibleShare(w, c, frame.drawn, { aspect, mask: CAM_MASK | G.THIN }),
            headBlocked: w.ray(c.pos, [frame.drawn[0], frame.drawn[1] + 1.15, frame.drawn[2]], CAM_MASK | G.THIN).hit,
        };
    }
}
