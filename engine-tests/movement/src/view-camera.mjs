// The player-approved Highwind Haven follow camera (10 December 2026).
// Where it sits is the team's camera research (ai-runs/aetherwild-demo/camera-team-2026-12-09/merge/
// camera-standard.md, part 8.1): behind and above the child, aimed at the chest (0.85 m up), 18.7 degrees down,
// a 55 degree lens, with three distances to try (3.5, 4.25 and 5 m; the 1, 2 and 3 keys).
//
// How it turns: it is locked behind the child and turns exactly as the child turns (the child's own turning is
// smooth). Holding a mouse button and moving the mouse looks around, from 30 degrees up to 60 degrees down (8.3);
// let go and the view stays while the child stands still. As soon as the child walks or turns with the mouse let
// go, it eases back behind them and to its own tilt (the user, 9 Dec about 11:17 PM: "as soon as they move, it locks
// back into the default mode position"; eased at the team's turn limits, 8.2: top speed 240 degrees a second), and
// it finishes easing back even if the child stops on the way. If the child's facing jumps (a climb or a task sets
// it), the camera eases round to it instead of jumping.
//
// Solid walls shorten the arm. A deck uses its level reference frame. A low overhead or
// close side wall can displace the eye while the lens still keeps a view of the way ahead.
import { G } from './ammo-world.mjs';
import { CAM_MASK as SOLIDS } from './camera.mjs';
import { add, sub, dot, len, mul, norm, dirOf, headingOf, toWorld, toLocal, qYaw, headingOfQ, wrapDeg, angleBetween, DEG, clamp, IDENTITY } from './math.mjs';

export const DISTANCES = [3.5, 4.25, 5.0];
const PULL_SPEED = 4.4; // metres per second
const BEAM_LEVEL_SPEED = 96; // degrees per second as the view returns from under cover
const TILT = 18.7;   // degrees down from the camera to the aim point at the default tilt
// The lens is 0.18 m across and the child's body is about 0.26 m. An eye closer
// than this sits inside the hood. 0.52 m leaves the lens outside the body.
const EYE_CLEAR = 0.52;
const LOOK_UP_CAP = 38; // degrees. The most the close walking view is allowed to tip up.
// 0.52 m from the chest still sits in the shoulder, and from there a 38° look
// puts the hood above the picture. Step out along the open rail when it is clear.
const CLOSE_CLEAR = 0.66;
const CAM_MASK = SOLIDS | G.CAMERA_ONLY;
const EYE_ACCEL = 220; // m/s². At 60 Hz a step can change by 6.11 cm.
const LOOK_SPEED = 119; // degrees/s, including simultaneous pan and tilt
// The body's own turn and the return behind the child share this ceiling.
// The body is not slowed. A return that would stack past it waits.
const SHARED = 180;
// A 1.46 m child fits in 68% of the 55° frame from this far back, with
// 4% above the head and 28% below the soles for the caption card.
const CAPTION_ARM = 2.2;

export class ViewCamera {
    constructor(world, opts = {}) {
        this.w = world;
        this.o = { distance: DISTANCES[0], look: 0.85, fov: 55, heave: 1.5, radius: 0.18, margin: 0.08, minBoom: 0.95,
            vmax: 240, accel: 1260, follow: 300, up: 30, down: 60, ...opts };
        this.setDistance(this.o.distance);
        this.pitchExtra = 0;
        this.pitchVel = 0;
        this.baseYaw = 0;      // behind the child: the child's facing, in the frame's level copy
        this.baseVel = 0;
        this.charPrev = null;  // the child's facing last frame
        this.lookYaw = 0;      // the player's look, added to behind the child
        this.lookVel = 0;
        this.tilt = 0;         // the player's tilt, added to the default (positive looks further down)
        this.tiltVel = 0;
        this.settling = false; // easing back behind the child
        this.frameId = null;
        this.hy = null;
        this.pose = null;
    }

    /** Distance back to the aim point's foot; the height keeps the same 18.7 degree tilt. */
    setDistance(d) {
        this.o.distance = d;
        this.o.height = this.o.look + d * Math.tan(TILT * DEG);
    }

    // During an unassisted drop, distinguish a high surface behind the eye from
    // the ground the child is falling toward. Cache the result for this fall.
    leavingLedge(target) {
        if (!(target.fallSpeed > 0.1)) return false;
        if (this.fallLedge) return true;
        if (target.fallSpeed < 0.15) return false;
        const [x, y, z] = target.pos;
        const bottom = y - 6 - target.fallSpeed * 0.5;
        const floor = this.w.ray([x, y + 0.1, z], [x, bottom, z], CAM_MASK);
        const floorY = floor.hit ? floor.point[1] : bottom;
        const back = mul(dirOf(target.yaw), -Math.min(1.4, this.o.distance * 0.4));
        const bx = x + back[0], bz = z + back[2];
        const edge = this.w.ray([bx, y + 1.8, bz], [bx, floorY + 0.55, bz], CAM_MASK);
        return edge.hit && edge.point[1] > floorY + 0.55;
    }

    // The spring still positions the eye. At a ledge the shortened boom can
    // put a rapidly falling child below the picture. Aim down just enough to
    // keep the chest in frame, then ease this adjustment back to zero.
    fallLook(dt, eye, look, chestY, tightFall, manual) {
        if (manual) {
            this.fallAim = 0;
            return look;
        }
        if (!this.fallAim && !tightFall) return look;
        const horizontal = Math.hypot(eye[0] - look[0], eye[2] - look[2]);
        const pitch = Math.atan2(eye[1] - look[1], horizontal) / DEG;
        const chestPitch = Math.atan2(eye[1] - chestY, horizontal) / DEG;
        const wanted = clamp(chestPitch - pitch - 12, 0, 64);
        this.fallAim += clamp((wanted - this.fallAim) * (1 - Math.exp(-15 * dt)), -90 * dt, 90 * dt);
        this.fallAim = Math.min(this.fallAim, Math.max(0, 85 - pitch));
        if (!tightFall && wanted < 0.02 && this.fallAim < 0.03) this.fallAim = 0;
        if (!this.fallAim) return look;
        return [look[0], eye[1] - horizontal * Math.tan((pitch + this.fallAim) * DEG), look[2]];
    }

    levelAt(F, framePose) { return !F || F.id === 'world' ? IDENTITY : { pos: framePose.pos, rot: qYaw(headingOfQ(framePose.rot)) }; }

    /** Starts behind the child. */
    reset(target, preserveLook = false) {
        this.fallLedge = false;
        this.edgeTime = this.edgeMix = this.edgeVel = this.edgeSide = 0;
        this.fallAim = 0;
        this.dropSide = this.dropOffset = this.dropVelocity = 0;
        this.frameId = target.frame?.id ?? 'world';
        const lv = this.levelAt(target.frame, target.framePose);
        const l = toLocal(lv, target.pos);
        this.baseYaw = wrapDeg(target.yaw - (this.frameId === 'world' ? 0 : headingOfQ(lv.rot)));
        this.baseVel = 0;
        this.charPrev = null;
        if (!preserveLook) {
            this.lookYaw = this.lookVel = this.tilt = this.tiltVel = 0;
            this.settling = false;
        }
        this.previousMotion = null;
        this.lowForecast = null;
        this.lowForecastAge = 0;
        this.pose = null;
        this.pitchExtra = this.pitchVel = this.distVel = 0;
        this.releaseLimit = Infinity;
        this.slide = [0, 0, 0];
        this.slideVel = [0, 0, 0];
        this.wallVel = 0;
        this.lastLensGoal = null;
        this.postOffset = [0, 0, 0];
        this.postRelease = 0;
        this.lateralStep = null;
        this.wallOffset = 0;
        this.bootPitch = this.bootGoal = this.bootSpeed = this.bootHold = 0;
        this.cornerHold = this.cornerMix = this.cornerSpeed = this.cornerWeight = 0;
        this.wallSurvey = null;
        this.framingCorner = false;
        this.nearFixture = false;
        this.flank = this.flankWant = this.flankSample = this.flankVel = this.flankPan = 0;
        this.openReach = this.openWant = 0;
        this.bootSample = 0;
        this.wallFill = this.fillWant = 1;
        this.appliedWallOffset = 0;
        this.wallOffsetLimited = false;
        this.displayPan = 0;
        this.lowMix = this.lowVel = this.lowHold = 0;
        this.rescuePos = null;
        this.rescueFeet = null;
        this.ringSign = 0;
        this.wasCovered = false;
        this.roofPull = 0;
        this.roofFrom = 0;
        this.roofTarget = 0;
        this.roofT = 1;
        this.roofDur = 1;
        this.roofWas = false;
        this.coverPitch = null;
        this.thinSide = null;
        this.eyeVelocity = null;
        this.dragging = false;
        this.orbitFraming = false;
        this.holdOutside = false;
        this.orbitYaw = null;
        this.headingStep = 0;
        this.rimEye = null;
        this.rimGround = null;
        this.pitHold = false;
        this.pitLatch = false;
        this.feetHigh = null;
        this.shoulderTime = 0;
        this.clearTime = 0;
        this.travelDelay = 0;
        this.travelFollow = false;
        this.releaseHold = 0;
        this.gradeY = l[1];
        this.passing = 0;
        this.panRate = null;
        this.hy = l[1];
        this.hv = 0;
        this.dist = Math.hypot(this.o.distance, this.o.height - this.o.look);
    }

    /** An eased move toward a target e degrees away: speeds up within the top speed and the turn-change limit,
     * brakes at half that limit and eases the last few degrees in, so it never snaps, overshoots or lands with a
     * jolt. Returns this frame's step and the new speed. */
    ease(e, v, dt) {
        const { vmax, accel } = this.o;
        const want = Math.sign(e) * Math.min(vmax, Math.sqrt(accel * Math.abs(e)), 10 * Math.abs(e));
        let vel = v + clamp(want - v, -accel * dt, accel * dt);
        // the frame moves by its average speed, so the turn's speed changes evenly even when frames come unevenly
        let step = (v + vel) / 2 * dt;
        if (Math.abs(e) < 0.01 && Math.abs(vel) < 0.5) { step = e; vel = 0; }
        else if (Math.sign(step) === Math.sign(e) && Math.abs(step) > Math.abs(e)) { step = e; vel = 0; }
        return { step, vel };
    }

    // Broad solids block the whole arm. Thin posts are handled separately at the lens.
    boomClearance(look, direction, full, radius) {
        const end = add(look, mul(direction, full));
        const hit = this.w.sweepSphere(look, end, radius, CAM_MASK);
        return hit.hit ? { distance: Math.max(0, full * hit.fraction), normal: hit.normal } : { distance: full };
    }

    clearanceAhead(look, yaw, pitch, full, dt, onStairs, jumping = false) {
        const previous = this.previousMotion;
        const spin = previous && dt > 0 ? clamp(angleBetween(previous.yaw, yaw) / dt, -this.o.vmax, this.o.vmax) : 0;
        const motion = { look, yaw, spin, jumping };
        this.previousMotion = motion;
        if (!previous || !dt) return full;
        const velocity = mul(sub(look, previous.look), 1 / dt);
        const travelSpeed = Math.hypot(velocity[0], velocity[2]);
        const remember = (clear) => {
            motion.velocity = velocity;
            motion.pitch = pitch;
            motion.full = full;
            motion.onStairs = onStairs;
            motion.clear = clear;
        };
        // Standing still is not proof the path is clear. Leave motion.clear
        // unset, the same as before, so a later skip cannot start from a stand.
        if (travelSpeed < 0.05 && Math.abs(spin) < 1 && !this.fallLedge) return full;
        // A parked turn used to forget that the path was clear, so the skip
        // lasted one tick and the eight samples came back. Keep the skip
        // while the child is still turning on that same clear path. A straight
        // walk keeps the old one-tick skip: chaining it walked the eye into
        // an eave the next samples would have seen. The live lens still sweeps.
        if (dt <= 1 / 60 + 1e-8 && previous.clear && previous.velocity && !this.fallLedge &&
            jumping === previous.jumping && onStairs === previous.onStairs && full === previous.full &&
            Math.abs(pitch - previous.pitch) < 0.2 && Math.abs(spin - previous.spin) < 1 &&
            len(sub(velocity, previous.velocity)) < 0.15) {
            if (Math.abs(spin) >= 1) {
                remember(true);
                return full;
            }
            return full;
        }
        // Turning in place under a beam. The radial cast still sees the timber
        // every tick. Reuse a short forecast for three ticks, and only look at
        // the near part of the arc on the fourth. A stale short arm stays out
        // of the solid. A walk into a new obstacle still forecasts the full arc.
        const parkedLow = this.lowMix > 0.5 && travelSpeed < 0.3 && !this.fallLedge;
        if (!parkedLow) this.lowForecast = null;
        else if (this.lowForecast != null) {
            this.lowForecastAge = (this.lowForecastAge + 1) % 4;
            if (this.lowForecastAge !== 0) {
                remember(false);
                return this.lowForecast;
            }
        }

        // Travel on the arc the child is following. A distant obstacle permits a
        // longer arm today; each forecast sample budgets time to reach its limit.
        // Along the continuous stair ramp the bank fills the far end of the
        // arc with dense triangles. A near sweep covers the lens width, and
        // the remaining predictions raycast the known grade with clearance.
        const descendingStairs = onStairs && !this.fallLedge && velocity[1] < -0.12;
        // The downward speed of a jump is not the gradient of the stream bed
        // ahead. Carry this through the landing tick, whose velocity still
        // includes the descent. A real drop from a ledge remains ballistic.
        const minRise = jumping || previous.jumping ? 0 : -0.65 * travelSpeed;
        const rise = this.fallLedge ? velocity[1] : clamp(velocity[1], minRise, 0.65 * travelSpeed);
        const interval = 0.1;
        const source = [...look];
        let clearance = full;
        const samples = parkedLow ? 2 : 8;
        for (let i = 1; i <= samples; i++) {
            const angle = i * interval * spin, c = Math.cos(angle * DEG), s = Math.sin(angle * DEG);
            source[0] += (c * velocity[0] + s * velocity[2]) * interval;
            source[1] += rise * interval;
            if (this.fallLedge) source[1] -= 9.81 * (i - 0.5) * interval * interval;
            source[2] += (c * velocity[2] - s * velocity[0]) * interval;
            const d = this.direction(yaw + angle, pitch);
            let distance;
            if (descendingStairs && i !== 2) {
                const hit = this.w.ray(source, add(source, mul(d, full)), CAM_MASK);
                distance = hit.hit ? Math.max(0, full * hit.fraction - 0.36) : full;
            } else distance = this.boomClearance(source, d, full, this.o.radius + 0.22).distance;
            if (distance < full && !this.fallLedge) {
                // A landing or the start of a hill can put the extrapolated chest
                // inside the ground. Cast again from standing height at that point.
                // An unassisted drop stays ballistic until the child reaches support.
                const maxGround = look[1] - this.o.look + 0.30 + travelSpeed * i * interval * 0.70;
                const from = [source[0], Math.max(maxGround, source[1]) + 0.01, source[2]];
                const to = [source[0], source[1] - this.o.look, source[2]];
                const floor = this.w.ray(from, to, CAM_MASK);
                // The stair ramp lies over an uneven hillside, whose local normal
                // may be steeper than the ramp supporting the child's feet.
                const minUp = onStairs ? 0.5 : 0.7;
                if (floor.hit && floor.normal[1] > minUp && floor.point[1] + this.o.look > source[1] + 0.005) {
                    const chest = [source[0], floor.point[1] + this.o.look, source[2]];
                    distance = this.boomClearance(chest, d, full, this.o.radius + 0.22).distance;
                }
            }
            if (distance >= full) continue;
            clearance = Math.min(clearance, Math.max(0.9, distance - this.o.margin) + Math.max(0, i * interval - 0.37) * 2.1);
        }
        const clear = !parkedLow && !this.fallLedge && clearance >= full;
        remember(clear);
        if (parkedLow) this.lowForecast = Math.min(clearance, this.lowForecast ?? clearance);
        return parkedLow ? this.lowForecast : clearance;
    }

    // Along an overhang's open edge, the camera can keep its distance on the
    // clear shoulder. A vertical ray distinguishes that edge from solid cover.
    openShoulder(pos, look, right, heading, pitch, full, ahead, hard, dt, enabled) {
        if (!this.pose || dt <= 0) return pos;
        if (!enabled) {
            this.edgeTime = this.edgeMix = this.edgeVel = 0;
            return pos;
        }
        if (ahead >= full - 0.18 && this.edgeTime <= 0 && this.edgeMix < 0.001) return pos;
        const r = this.o.radius;
        const motion = sub(look, this.previousLook);
        // A straight climb cannot round an eave. A previously blocked
        // shoulder should not start moving sideways when it clears overhead.
        if (this.edgeMix < 0.001 && motion[1] > 0.08 * dt && Math.hypot(motion[0], motion[2]) < 0.05 * dt) {
            this.edgeTime = this.edgeVel = 0;
            return pos;
        }
        const sample = add(look, mul(motion, Math.min(0.367 / dt, 1.3 / Math.max(0.001, len(motion)))));
        const edge = this.w.sweepSphere(sample, add(sample, [0, 1.15, 0]), r + 0.19, CAM_MASK);
        if (edge.hit && edge.normal[1] < -0.35 && !this.w.ray(sample, add(sample, [0, 2.5, 0]), CAM_MASK).hit) {
            if (this.edgeTime <= 0) this.edgeSide = Math.sign(dot(edge.normal, right)) || 1;
            this.edgeTime = 0.85;
        }
        if (this.edgeTime <= 0 && this.edgeMix < 0.001) return pos;
        const goal = add(add(look, mul(this.direction(heading, pitch), full)), mul(right, this.edgeSide * 0.65));
        const reachable = (eye, margin) => !this.w.sweepSphere(look, eye, r + margin, CAM_MASK).hit &&
            !this.w.sweepSphere(this.pose.pos, eye, r, CAM_MASK | G.THIN).hit;
        const clear = reachable(goal, 0.035) && !this.w.ray(goal, add(goal, [0, 1.3, 0]), CAM_MASK).hit;
        const resumed = clear && hard >= full && ahead >= full - 0.05 && this.lowMix < 0.08;
        if (this.edgeTime > 0 && this.edgeTime <= dt && resumed) {
            // Resume ordinary follow at the clear arm's length. Its old radial
            // spring may still be short because the shoulder bypassed an obstacle.
            this.dist = this.releaseLimit = full;
            this.distVel = this.edgeTime = 0;
        } else if (!clear || this.edgeTime > dt) this.edgeTime -= dt;
        const goalMix = clear && this.edgeTime > 0 ? 1 : 0;
        this.edgeVel += (100 * (goalMix - this.edgeMix) - 20 * this.edgeVel) * dt;
        this.edgeMix += this.edgeVel * dt;
        if (!clear) return pos;
        const arm = sub(add(pos, mul(sub(goal, pos), this.edgeMix)), look);
        const next = add(look, mul(arm, Math.min(1, (this.pose.dist + 1.65 * dt) / Math.max(0.001, len(arm)))));
        return reachable(next, 0) ? next : pos;
    }

    // A timber can hold the eye on one side while the child turns under it.
    // On release, take a clear arc around the child instead of crossing their head.
    compactOrbitStep(step, goal, look, dt) {
        if (this.lowMix <= 0.8) return step;
        const previous = sub(this.pose.pos, this.previousLook);
        const wanted = sub(goal, look);
        const bearing = Math.atan2(previous[0], previous[2]) / DEG;
        const angle = angleBetween(bearing, Math.atan2(wanted[0], wanted[2]) / DEG);
        const radius = Math.min(Math.hypot(previous[0], previous[2]), Math.hypot(wanted[0], wanted[2]));
        if (Math.abs(angle) <= 20 || radius <= 0.2) return step;
        const next = (bearing + clamp(angle, -180 * dt, 180 * dt)) * DEG;
        const shoulder = Math.max(0.72, radius);
        const arc = add(look, [shoulder * Math.sin(next), wanted[1], shoulder * Math.cos(next)]);
        const mask = CAM_MASK | G.THIN;
        if (this.w.sweepSphere(look, arc, this.o.radius, mask).hit ||
            this.w.sweepSphere(this.pose.pos, arc, this.o.radius, mask).hit) return step;
        return arc;
    }

    // A rail across the short arm used to accept any sweep fraction, which put
    // the eye on the child's chest. Slide along the rail, onto the open deck,
    // until the lens is outside the body and the crown still fits a 38° look.
    // stick is false for the low-view candidate: that point is not the eye.
    outsideChild(pos, look, heading, dt = 0, stick = true) {
        // Above the chest a short arm can still pass through the hood. Keep
        // its current height while stepping out. Forcing the low ring here
        // used to drop the eye nearly half a metre on the garden walk-out.
        const high = !this.lowMix && stick && dt > 0 && this.pose && !this.wasCovered &&
            pos[1] > look[1] + 0.12 && this.bodyFlat(pos, look) < EYE_CLEAR;
        // A hair past the floor, so the last bit of a square root cannot land inside it.
        if (!high && len(sub(pos, look)) >= EYE_CLEAR + 0.001) {
            // A low-view candidate is not the eye. Forgetting the bearing here
            // lets the garden's two clear bearings trade places again next frame.
            if (stick) this.ringSign = 0;
            return pos;
        }
        const r = this.o.radius;
        const dropped = clamp(Math.min(pos[1] - look[1], -0.1), -0.36, 0.05);
        const previous = this.pose ? this.pose.pos : null;
        const prev = previous ? sub(previous, look) : null;
        const prevFlat = prev ? Math.hypot(prev[0], prev[2]) : 0;
        const prevBear = prevFlat > 0.05 ? Math.atan2(prev[0], prev[2]) : (heading + 180) * DEG;
        const want = sub(pos, look);
        const wantFlat = Math.hypot(want[0], want[2]);
        const wantBear = wantFlat > 0.05 ? Math.atan2(want[0], want[2]) : prevBear;
        const previousOutside = prev ? len(prev) >= EYE_CLEAR : false;
        const place = (bearing, yOff) => {
            const rise = (1.46 - this.o.look) - yOff;
            let ring = Math.sqrt(Math.max(0.04, (EYE_CLEAR + 0.004) * (EYE_CLEAR + 0.004) - yOff * yOff));
            if (high && yOff > 0) ring = EYE_CLEAR + 0.004;
            if (Math.atan2(rise, ring) / DEG > 63) ring = Math.min(1.05, rise / Math.tan(63 * DEG));
            const candidate = [look[0] + ring * Math.sin(bearing), look[1] + yOff, look[2] + ring * Math.cos(bearing)];
            if (len(sub(candidate, look)) < EYE_CLEAR - 1e-4) return null;
            if (this.w.sweepSphere(look, candidate, r, CAM_MASK).hit) return null;
            if (previous && this.w.sweepSphere(previous, candidate, r, CAM_MASK | G.THIN).hit) return null;
            // A first placement has no incoming sweep. A cast out of an
            // overlap can miss the wall entirely, so check the endpoint too.
            if (!previous && stick && (this.w.sweepSphere(look, candidate, r, G.THIN).hit ||
                this.lensContacts(candidate).some(hit => hit.depth > 0))) return null;
            return candidate;
        };
        const heights = [dropped, clamp(dropped + 0.18, -0.2, 0.12), 0];
        if (high) heights.unshift(pos[1] - look[1]);
        const pick = (limit) => {
            for (const yOff of heights) {
                for (let turn = 0; turn <= 180; turn += 8) {
                    if (limit !== null && turn > limit) break;
                    for (const sign of turn === 0 ? [0] : [1, -1]) {
                        const bearing = wantBear + sign * turn * DEG;
                        if (previousOutside && limit !== null && Math.abs(angleBetween(bearing / DEG, prevBear / DEG)) > limit) continue;
                        const found = place(bearing, yOff);
                        if (found) return found;
                    }
                }
            }
            return null;
        };
        // Prefer a short slide along the rail. If that arc is blocked, take the
        // nearest clear point rather than stay inside the child.
        const chosen = pick(24) || pick(null) || pos;
        // Inside the hood, a sweep from the eye can never leave a brace. That
        // jump stays. A sideways slide on the brake turn is the same jump: easing
        // every one of them moved the settled pitch off 26°.
        if (!stick || !(dt > 0) || !previous || len(sub(previous, look)) < EYE_CLEAR - 1e-4) return chosen;
        if (this.w.sweepSphere(look, previous, r, CAM_MASK).hit) return chosen;
        const chosenBear = Math.atan2(chosen[0] - look[0], chosen[2] - look[2]);
        const err = angleBetween(prevBear / DEG, chosenBear / DEG);
        const errSign = Math.sign(err) || this.ringSign;
        const drop = previous[1] - chosen[1];
        const prevDist = len(sub(previous, look));
        // Two clear bearings trading places, already at the ring's height.
        // That is the garden's 30 Hz buzz. A real turn keeps its direction.
        if (this.ringSign && errSign && errSign !== this.ringSign && Math.abs(err) < 12 && Math.abs(drop) < 0.02)
            return previous;
        // A tall drop from an eye that is already on the short arm, and not under
        // the roof that clamps this same drop. That is the garden's 22 cm jump.
        // Under the brake roof the baseline jump is what finishes at 26°; easing
        // it settles at 30°. A straight chord can cut through the hood, so a
        // short step rides the ring.
        if (drop > 0.08 && !this.wasCovered && prevDist <= EYE_CLEAR + 0.025
            && len(sub(chosen, look)) >= EYE_CLEAR - 1e-4) {
            const limit = PULL_SPEED * dt;
            const along = (t) => {
                const straight = add(previous, mul(sub(chosen, previous), t));
                if (len(sub(straight, look)) >= EYE_CLEAR - 1e-4) return straight;
                const y = previous[1] + (chosen[1] - previous[1]) * t;
                const yOff = y - look[1];
                const reach = EYE_CLEAR + 0.004;
                const horiz = Math.sqrt(Math.max(0.04, reach * reach - Math.min(yOff * yOff, reach * reach - 0.04)));
                const bearing = prevBear + err * t * DEG;
                return [look[0] + horiz * Math.sin(bearing), y, look[2] + horiz * Math.cos(bearing)];
            };
            let used = 1;
            if (len(sub(along(1), previous)) > limit) {
                let lo = 0;
                let hi = 1;
                for (let n = 0; n < 8; n++) {
                    const mid = (lo + hi) / 2;
                    if (len(sub(along(mid), previous)) <= limit) lo = mid;
                    else hi = mid;
                }
                used = lo;
            }
            const step = along(used);
            if (len(sub(step, look)) < EYE_CLEAR - 1e-4) return previous;
            if (this.w.sweepSphere(look, step, r, CAM_MASK).hit) return previous;
            if (this.w.sweepSphere(previous, step, r, CAM_MASK | G.THIN).hit) return previous;
            if (Math.abs(err) > 0.05) this.ringSign = errSign;
            return step;
        }
        if (Math.abs(err) > 0.05) this.ringSign = errSign;
        return chosen;
    }

    lensContacts(pos) {
        const r = this.o.radius;
        return this.w.contactsOf?.(this.w.sphereShape(r), pos, CAM_MASK | G.THIN, 'lens|' + r) ?? [];
    }

    // If the boom starts in contact with a wall, a sweep parallel to it
    // cannot report how far the near plane cuts into it. Measure the overlap
    // at each end. Only move off a face shared by the pivot and lens.
    clearLens(pos, look, dt) {
        const arm = sub(pos, look);
        const reach = len(arm);
        if (reach < EYE_CLEAR || reach > 1.2 || this.fallLedge) return pos;
        const radius = this.o.radius;
        const clearance = 0.15; // cover the 10 cm near plane out to its corners
        const wall = this.lensContacts(pos).find(hit => hit.depth > radius - clearance && hit.depth < radius &&
            Math.abs(hit.normal[1]) < 0.2 && hit.normal[0] * arm[0] + hit.normal[2] * arm[2] >= 0);
        if (!wall || !this.lensContacts(look).some(hit => hit.id === wall.id && hit.depth > 0 &&
            dot(hit.normal, wall.normal) > 0.95)) return pos;
        const away = norm([wall.normal[0], 0, wall.normal[2]]);
        const amount = Math.min(wall.depth - (radius - clearance), this.pose ? PULL_SPEED * dt : clearance);
        const next = add(pos, mul(away, amount));
        if (this.w.sweepSphere(pos, next, radius, CAM_MASK | G.THIN).hit) return pos;
        return next;
    }

    // A point on the ring around the chest. Reject it when the lens would sit
    // in a solid or the sight line from the child would cross one. A jump from
    // an eye already inside the body does not have to sweep from that eye:
    // the sweep starts inside the brace and can never leave.
    rescueAt(chest, bearing, yOff, ring, from, allowJump) {
        const horiz = Math.sqrt(Math.max(0.04, ring * ring - yOff * yOff));
        const candidate = [chest[0] + horiz * Math.sin(bearing), chest[1] + yOff, chest[2] + horiz * Math.cos(bearing)];
        if (len(sub(candidate, chest)) < EYE_CLEAR - 1e-3) return null;
        const r = this.o.radius;
        if (this.w.sweepSphere(chest, candidate, r, CAM_MASK).hit) return null;
        const nudge = [candidate[0], candidate[1] + 0.002, candidate[2]];
        const embedded = this.w.sweepSphere(candidate, nudge, r, CAM_MASK);
        if (embedded.hit && embedded.fraction < 0.05) return null;
        if (!allowJump && from && this.w.sweepSphere(from, candidate, r, CAM_MASK).hit) return null;
        if (!allowJump && this.pose && this.w.sweepSphere(this.pose.pos, candidate, r, CAM_MASK).hit) return null;
        return candidate;
    }

    // Horizontal distance from the body axis. The chest point can be 0.52 m
    // away while the eye is still beside the hood, so the head fills the picture.
    bodyFlat(pos, feet) {
        return Math.hypot(pos[0] - feet[0], pos[2] - feet[2]);
    }

    // On a compressed orbit, leave room for the caption where the physical
    // sightline allows it. Check the whole chord before steering out.
    roomForCaption(eye, look) {
        const arm = sub(eye, look);
        const radius = len(arm);
        if (radius >= CAPTION_ARM) return eye;
        const yaw = headingOf(-arm[0], -arm[2]);
        const pitch = Math.atan2(arm[1], Math.hypot(arm[0], arm[2])) / DEG;
        for (const lift of [0, 10, 20, 30]) {
            const aim = Math.min(60, pitch + lift);
            const point = add(look, mul(this.direction(yaw, aim), CAPTION_ARM));
            if (this.w.sweepSphere(look, point, this.o.radius, CAM_MASK | G.THIN).hit) continue;
            if (this.w.sweepSphere(this.pose.pos, point, this.o.radius, CAM_MASK | G.THIN).hit) continue;
            return point;
        }
        return eye;
    }

    // Fit the child into the space above a two-line caption using the actual
    // swept eye. A shortened arm can put the feet below the picture even
    // when the requested orbit would have framed the whole child.
    orbitPitch(eye, focus, feet, pitch) {
        const dx = focus[0] - eye[0], dz = focus[2] - eye[2];
        const depth = ((feet[0] - eye[0]) * dx + (feet[2] - eye[2]) * dz) / Math.max(0.01, Math.hypot(dx, dz));
        const half = Math.tan(this.o.fov * DEG / 2);
        const down = y => Math.atan2(eye[1] - feet[1] - y, Math.max(0.01, depth));
        const sole = down(0) - Math.atan(0.44 * half);
        const head = down(1.46) + Math.atan(0.92 * half);
        // A very short arm cannot fit both. Keep the face in the free area.
        return clamp(clamp(pitch, Math.min(head, sole) / DEG, head / DEG), -this.o.up, this.o.down);
    }

    // Where a point lands in a 16:9 frame. y is 0 at the top. Null when it is behind the lens.
    screenOf(eye, look, point) {
        const f = sub(look, eye);
        const fl = len(f) || 1;
        const fx = f[0] / fl, fy = f[1] / fl, fz = f[2] / fl;
        const rl = Math.hypot(-fz, fx) || 1;
        const rx = -fz / rl, rz = fx / rl;
        const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
        const dx = point[0] - eye[0], dy = point[1] - eye[1], dz = point[2] - eye[2];
        const cz = dx * fx + dy * fy + dz * fz;
        if (cz <= 0.05) return null;
        const tanHalf = Math.tan(this.o.fov * DEG / 2);
        const x = 0.5 + 0.5 * ((dx * rx + dz * rz) / (cz * tanHalf * (16 / 9)));
        const y = 0.5 - 0.5 * ((dx * ux + dy * uy + dz * uz) / (cz * tanHalf));
        return { x, y };
    }

    // A short arm beside the brake row shifts the aim onto the open deck, and the
    // hood leaves the top of the picture. Slide the aim back toward the child at
    // the same pitch, only as far as the hood needs. A long arm already fits, so
    // the open-wall shift is left alone.
    keepHead(eye, look, feet) {
        const crown = [feet[0], feet[1] + 1.46, feet[2]];
        const fits = (at) => {
            const seen = this.screenOf(eye, at, crown);
            return Boolean(seen && seen.y >= 0.05 && seen.y <= 0.98 && seen.x >= 0.02 && seen.x <= 0.98);
        };
        if (fits(look)) return look;
        const flat = Math.max(0.05, this.bodyFlat(eye, feet));
        const horiz = Math.hypot(eye[0] - look[0], eye[2] - look[2]);
        const pitch = Math.atan2(look[1] - eye[1], Math.max(0.05, horiz));
        const capped = Math.max(-0.6, Math.min(LOOK_UP_CAP * DEG, pitch));
        const centered = [feet[0], eye[1] + flat * Math.tan(capped), feet[2]];
        let lo = 0;
        let hi = 1;
        for (let n = 0; n < 10; n++) {
            const mid = (lo + hi) / 2;
            if (fits(add(look, mul(sub(centered, look), mid)))) hi = mid;
            else lo = mid;
        }
        const kept = add(look, mul(sub(centered, look), hi));
        if (!fits(kept)) return look;
        const shift = Math.hypot(kept[0] - look[0], kept[2] - look[2]);
        const seen = this.screenOf(eye, look, crown);
        // A small slide toward the child aims the crown further out, so the
        // search is not monotonic: a crown a hair outside the frame makes it
        // jump almost onto the child to buy a fraction of a percent. That is
        // the climb hop. A crown that is clearly outside still slides.
        const wellOut = seen && (seen.y <= 0.04 || seen.y >= 0.99 || seen.x <= 0.01 || seen.x >= 0.99);
        if (shift > 0.12 && seen && !wellOut) return look;
        return kept;
    }

    // The brake braces stand just behind the child. The radial arm stops on
    // them, inside the hood, and a sweep from that eye can never leave. Slide
    // along the row until the eye is far enough sideways to hold the head, and
    // keep that eye while the spring itself is still in the shoulder. Once the
    // spring is clear, this lets go. An open low view, whose straight step is
    // clear, is left to the beam's own ease.
    rescueEye(pos, feet) {
        const chest = [feet[0], feet[1] + this.o.look, feet[2]];
        const raw = sub(pos, chest);
        const gap = len(raw);
        const flat = this.bodyFlat(pos, feet);
        // 38° of look-up plus most of the 55° lens. Steeper than this, the
        // hood leaves the picture. A beam whose crown already fits is left alone.
        const geometric = Math.atan2(feet[1] + 1.46 - pos[1], Math.max(0.05, flat)) / DEG;
        const inside = gap < EYE_CLEAR;
        // A walking low view keeps its own ease. The hood leaves the picture
        // on a turn in place, from about 59° up. The beam's low view peaks
        // near 58° and is left alone.
        const stood = this.rescueFeet;
        const standing = !stood || Math.hypot(feet[0] - stood[0], feet[2] - stood[2]) < 0.004;
        this.rescueFeet = [feet[0], feet[1], feet[2]];
        const crownWontFit = standing && geometric > 58.2;
        if (gap < 0.05 || (!inside && !crownWontFit)) {
            // The spring can see the child again. Ease back to it. Letting go
            // in one tick throws the eye out at the speed the wall had held in.
            if (this.rescuePos && gap >= 0.05) {
                const back = sub(pos, this.rescuePos);
                const span = len(back);
                if (span > 0.05) {
                    const step = add(this.rescuePos, mul(back, Math.min(1, 0.06 / span)));
                    const blocked = this.w.sweepSphere(this.rescuePos, step, this.o.radius, CAM_MASK).hit
                        || this.w.sweepSphere(chest, step, this.o.radius, CAM_MASK).hit;
                    if (!blocked) {
                        this.rescuePos = step;
                        return step;
                    }
                }
            }
            this.rescuePos = null;
            return pos;
        }
        const bear = Math.atan2(raw[0] || 0.001, raw[2] || 0.001);
        const yOff = clamp(pos[1] - chest[1], -0.35, 0.45);
        // A held eye is any rescue that is already outside the chest. The
        // crown case grows that hold. It does not start over from the spring,
        // or the growth never leaves the hood.
        const held = this.rescuePos;
        const heldFlat = held ? this.bodyFlat(held, feet) : 0;
        const have = Boolean(held) && heldFlat >= 0.44 && len(sub(held, chest)) >= EYE_CLEAR - 1e-3;
        if (crownWontFit) {
            const goal = 0.74;
            const from = have ? held : pos;
            const fromFlat = this.bodyFlat(from, feet);
            // Step out. Never follow the spring back into the shoulder.
            const ringFlat = fromFlat < goal ? Math.min(goal, fromFlat + 0.045) : fromFlat;
            const fromAway = sub(from, chest);
            const fromBear = Math.atan2(fromAway[0] || 0.001, fromAway[2] || 0.001);
            const wantTurn = angleBetween(fromBear / DEG, bear / DEG);
            const turn = Math.max(-10, Math.min(10, wantTurn));
            const place = (sweep, jump) => this.rescueAt(
                chest, fromBear + (turn + sweep) * DEG, yOff, Math.hypot(ringFlat, yOff), from, jump);
            let moved = place(0, false);
            if (!moved || len(sub(moved, from)) > 0.14) {
                moved = null;
                // Behind is the brace row. Take the nearest clear bearing on
                // the open deck, close enough that the picture does not whip.
                for (const lift of [0, 0.16]) {
                    if (moved) break;
                    const y = clamp(yOff + lift, -0.35, 0.5);
                    for (let sweep = 0; sweep <= 180 && !moved; sweep += 10) {
                        for (const sign of sweep === 0 ? [0] : [1, -1]) {
                            const found = this.rescueAt(
                                chest, fromBear + (turn + sign * sweep) * DEG, y,
                                Math.hypot(ringFlat, y), from, false);
                            if (!found || len(sub(found, from)) > 0.16) continue;
                            if (this.bodyFlat(found, feet) < ringFlat - 0.06) continue;
                            moved = found;
                            break;
                        }
                    }
                }
            }
            if (moved) {
                this.rescuePos = moved;
                return moved;
            }
            if (have) return from;
        }
        if (!inside) return pos;
        for (const lift of [0, 0.16, 0.32, 0.48]) {
            for (let sweep = 0; sweep <= 180; sweep += 12) {
                for (const sign of sweep === 0 ? [0] : [1, -1]) {
                    const found = this.rescueAt(chest, bear + sign * sweep * DEG, yOff + lift, Math.hypot(0.6, yOff + lift), pos, true);
                    if (!found) continue;
                    this.rescuePos = found;
                    return found;
                }
            }
        }
        return pos;
    }

    // The capsule floor is 0.52 m. The hoodie is wider than that, so a low eye
    // on the rail still sits in the shoulder. Ease a short step further out,
    // and stop at 0.66 m so the beam's low view stays inside its 0.70 m arm.
    // Two sweeps, and only while the view is already low and too close.
    clearOfShoulder(pos, look, heading) {
        if (this.lowMix <= 0.5) return pos;
        const away = sub(pos, look);
        const gap = len(away);
        if (gap >= CLOSE_CLEAR || gap < 0.2) return pos;
        const step = Math.min(0.02, CLOSE_CLEAR - gap);
        const candidate = add(look, mul(away, (gap + step) / gap));
        const r = this.o.radius;
        if (this.w.sweepSphere(look, candidate, r, CAM_MASK).hit) return pos;
        if (this.w.sweepSphere(pos, candidate, r, CAM_MASK).hit) return pos;
        return candidate;
    }

    // A roof over the child. The upward ray is the gate: an open alley has no
    // ceiling, so this stays quiet there.
    roofOver(look) {
        if (Math.abs(this.tilt) > 0.01 || Math.abs(this.lookYaw) > 0.01) return false;
        const up = this.w.ray(look, [look[0], look[1] + 2.6, look[2]], CAM_MASK);
        return Boolean(up.hit && up.normal[1] < -0.35);
    }

    // The lens can tip up only 96°/s. Under a roof, refuse an eye move whose
    // crown would need more than that this frame, and keep the part that fits.
    holdCrown(pos, look, feet, dt, held) {
        // The low view is already under a roof, so it counts without another ray.
        // A corner guard later in the frame looks down to catch the feet; the
        // pitch fit needs this flag afterwards or that look-down wins.
        const manual = held || Math.abs(this.tilt) > 0.01 || Math.abs(this.lookYaw) > 0.01;
        const parked = this.previousLook
            ? Math.hypot(look[0] - this.previousLook[0], look[2] - this.previousLook[2]) < 0.004 : false;
        // At the mill brake the arm shortens before the lens tilts. Start
        // checking at two metres so the lens can keep up with the turn.
        // Stay with the roof until the ray clears, even as the low view fades.
        const closeTurn = parked && (this.wasCovered || len(sub(pos, look)) < 2);
        const raised = this.pitchExtra > 4;
        this.raisedCover = !manual && ((raised && this.lowMix > 0.001)
            || ((raised || closeTurn) && this.roofOver(look)));
        this.wasCovered = this.raisedCover;
        // A turn in place under the low view. Walking shots keep the sweep's own line.
        if ((!this.raisedCover || !this.pose || !(dt > 0)) && parked && this.pitchExtra < 0
            && this.lowMix > 0.8 && this.pose && dt > 0 && !manual)
            return this.easeDrop(pos, look, feet, dt);
        if (!this.raisedCover || !this.pose || !(dt > 0)) return pos;
        const half = Math.tan(this.o.fov * DEG / 2);
        const margin = Math.atan(0.84 * half) / DEG - (this.fallAim || 0);
        const allowed = Math.max(-LOOK_UP_CAP, -this.pose.pitch - (this.fallAim || 0) - BEAM_LEVEL_SPEED * dt);
        const fits = (p) => {
            const flat = Math.max(0.001, Math.hypot(p[0] - feet[0], p[2] - feet[2]));
            const crownAngle = Math.atan2(feet[1] + 1.46 - p[1], flat) / DEG;
            return margin - crownAngle >= allowed - 0.05;
        };
        const chest = [feet[0], feet[1] + this.o.look, feet[2]];
        const outside = (p) => len(sub(p, chest)) >= EYE_CLEAR + 1e-4;
        if (fits(pos) && outside(pos)) return pos;
        const from = this.pose.pos;
        const clearOf = (sample) => outside(sample)
            && !this.w.sweepSphere(look, sample, this.o.radius, CAM_MASK).hit
            && !this.w.sweepSphere(from, sample, this.o.radius, CAM_MASK).hit;
        if (!fits(from)) {
            let lifted = pos;
            const top = Math.min(feet[1] + 1.2, Math.max(pos[1], from[1]) + 0.45);
            for (let n = 1; n <= 6; n++) {
                const sample = [pos[0], pos[1] + (top - pos[1]) * n / 6, pos[2]];
                if (!clearOf(sample)) break;
                lifted = sample;
                if (fits(lifted)) return lifted;
            }
            return pos;
        }
        let lo = 0;
        let hi = 1;
        for (let n = 0; n < 8; n++) {
            const mid = (lo + hi) / 2;
            const sample = add(from, mul(sub(pos, from), mid));
            if (clearOf(sample) && fits(sample)) lo = mid;
            else hi = mid;
        }
        const kept = add(from, mul(sub(pos, from), lo));
        return clearOf(kept) ? kept : from;
    }

    // The low view drops the eye in one tick while the lens may only tip 96°/s.
    // Keep that drop on the sweep's own line, and only as far as the crown allows.
    easeDrop(pos, look, feet, dt) {
        const half = Math.tan(this.o.fov * DEG / 2);
        const margin = Math.atan(0.84 * half) / DEG - (this.fallAim || 0);
        const allowed = Math.max(-LOOK_UP_CAP, -this.pose.pitch - (this.fallAim || 0) - BEAM_LEVEL_SPEED * dt);
        const fits = (p) => {
            const flat = Math.max(0.001, Math.hypot(p[0] - feet[0], p[2] - feet[2]));
            const crownAngle = Math.atan2(feet[1] + 1.46 - p[1], flat) / DEG;
            return margin - crownAngle >= allowed - 0.05;
        };
        if (fits(pos)) return pos;
        const from = this.pose.pos;
        if (!fits(from)) return pos;
        let lo = 0;
        let hi = 1;
        for (let n = 0; n < 8; n++) {
            const mid = (lo + hi) / 2;
            const sample = add(from, mul(sub(pos, from), mid));
            if (fits(sample)) lo = mid;
            else hi = mid;
        }
        const kept = add(from, mul(sub(pos, from), lo));
        const blocked = this.w.sweepSphere(look, kept, this.o.radius, CAM_MASK).hit
            || this.w.sweepSphere(from, kept, this.o.radius, CAM_MASK).hit;
        return blocked ? from : kept;
    }

    // A narrow platform can catch the descending eye after the child has already
    // stepped off it. Find a side with room below and hold it through the landing.
    roundLedge(pos, look, heading, right, moving, manual, dt) {
        if (manual) {
            this.dropSide = this.dropOffset = this.dropVelocity = 0;
            return pos;
        }
        if (!this.fallLedge) this.dropSide = 0;
        if (!this.fallLedge && Math.abs(this.dropOffset) < 0.001 && Math.abs(this.dropVelocity) < 0.001) {
            this.dropOffset = this.dropVelocity = 0;
            return pos;
        }
        const rear = add(add(look, mul(dirOf(heading), -2)), [0, 0.48, 0]);
        const r = this.o.radius;
        if (this.fallLedge && this.dropSide === 0 && moving) {
            const room = eye => {
                const down = this.w.sweepSphere(eye, add(eye, [0, -3, 0]), r + 0.06, CAM_MASK);
                return down.hit ? down.fraction : 1;
            };
            let best = room(rear);
            if (best < 0.84) {
                for (const side of [-1.6, 1.6]) {
                    const eye = add(rear, mul(right, side));
                    const gap = room(eye);
                    if (gap > best + 0.18 && !this.w.sweepSphere(look, eye, r, CAM_MASK).hit) {
                        this.dropSide = side;
                        best = gap;
                    }
                }
            }
        }
        const rate = this.fallLedge ? 10 : 3;
        this.dropVelocity += (rate * rate * (this.dropSide - this.dropOffset) - 2 * rate * this.dropVelocity) * dt;
        this.dropOffset += this.dropVelocity * dt;
        if (Math.abs(this.dropOffset) < 0.001) return pos;
        const shoulder = add(rear, mul(right, Math.sign(this.dropOffset) * 1.6));
        const next = add(pos, mul(sub(shoulder, pos), Math.min(1, Math.abs(this.dropOffset) / 1.6)));
        const arm = sub(next, look);
        const hit = this.w.sweepSphere(look, next, r, CAM_MASK);
        return hit.hit ? add(look, mul(arm, Math.max(0, hit.fraction - 0.012))) : next;
    }

    // A clear radial endpoint can be across a solid from the previous eye.
    // Budget the child's translation, orbit chord and radial travel separately.
    sweepEyeStep(goal, look, heading, dt, manualPitch) {
        const previous = this.pose.pos;
        const radius = Math.hypot(previous[0] - this.previousLook[0], previous[2] - this.previousLook[2]);
        const yaw = Math.abs(angleBetween(this.pose.yaw, heading)) * DEG;
        const orbit = 2 * radius * Math.sin(yaw / 2);
        const tilt = manualPitch ? this.pose.full * Math.abs(this.pose.tilt - this.tilt) * DEG : 0;
        const budget = len(sub(look, this.previousLook)) + PULL_SPEED * dt + orbit + tilt;
        const wanted = sub(goal, previous);
        let step = mul(wanted, Math.min(1, budget / Math.max(1e-8, len(wanted))));
        if ((this.fallLedge || Math.abs(this.dropOffset) > 0.01) && this.eyeVelocity) {
            // Walking off a platform brings the eye across its top and around its lip.
            // Brake before contact and accelerate back into the fall after clearing it.
            const prior = mul(this.eyeVelocity, dt);
            const change = sub(step, prior);
            step = add(prior, mul(change, Math.min(1, 120 * dt * dt / Math.max(1e-8, len(change)))));
            step = mul(step, Math.min(1, budget / Math.max(1e-8, len(step))));
            const distance = len(step);
            if (Math.abs(this.dropOffset) > 0.03 && distance > 0.005) {
                // Brake perpendicular to a nearby face while the eye can still
                // travel along it. The final physical sweep remains authoritative.
                const direction = mul(step, 1 / distance);
                const lead = distance + 0.32;
                const ahead = this.w.sweepSphere(previous, add(previous, mul(direction, lead)),
                    this.o.radius + 0.004, CAM_MASK | G.THIN);
                if (ahead.hit) {
                    const approach = Math.max(0, -dot(direction, ahead.normal));
                    const gap = Math.max(0, lead * ahead.fraction * approach - 0.004);
                    const allowed = gap * gap / (gap + 0.224);
                    step = add(step, mul(ahead.normal, Math.max(0, distance * approach - allowed)));
                }
            }
            if (step[1] < 0) {
                const depth = this.o.margin - step[1];
                const floor = this.w.sweepSphere(previous, add(previous, [0, -depth, 0]), this.o.radius, CAM_MASK);
                if (floor.hit && floor.normal[1] > 0.5) {
                    const gap = floor.fraction * depth;
                    step[1] = Math.max(step[1], -gap * gap / (gap + this.o.margin));
                }
            }
        }
        const next = add(previous, step);
        const mask = CAM_MASK | G.THIN;
        const hit = this.w.sweepSphere(previous, next, this.o.radius, mask);
        if (!hit.hit) return next;

        const fraction = Math.max(0, hit.fraction - 0.001 / Math.max(0.001, len(step)));
        const contact = add(previous, mul(step, fraction));
        const rest = sub(next, contact);
        const tangent = sub(rest, mul(hit.normal, Math.min(0, dot(rest, hit.normal))));
        const slide = add(contact, tangent);
        const result = this.w.sweepSphere(previous, slide, this.o.radius, mask).hit ? contact : slide;

        // At a joint (the well winch against its post), sliding along one face
        // can run straight into the other. The child keeps walking while the
        // eye stays put. Only look for a way around once the arm is stretched
        // past its normal reach and the slide can't keep up.
        const stride = PULL_SPEED * dt;
        if (this.pose.dist <= this.pose.full || len(sub(result, previous)) >= stride ||
            !this.w.sweepSphere(look, previous, this.o.radius, mask).hit) return result;

        // Prefer the side we're already sliding towards. Angle slightly away
        // from the face and check both legs around the edge with the full lens.
        // The probe looks several radii ahead but we only take one normal step.
        const side = norm([hit.normal[2], 0, -hit.normal[0]]);
        const first = dot(side, rest) < 0 ? mul(side, -1) : side;
        const reach = 3 * this.o.radius;
        for (const axis of [first, mul(first, -1), [0, 1, 0], [0, -1, 0]]) {
            const direction = norm(add(axis, mul(hit.normal, 0.25)));
            const around = add(previous, mul(direction, reach));
            if (this.w.sweepSphere(previous, around, this.o.radius, mask).hit ||
                this.w.sweepSphere(look, around, this.o.radius, mask).hit) continue;
            return add(previous, mul(direction, Math.min(stride, reach)));
        }
        return result;
    }

    // A hillside or a ladder and its landing can shorten the arm like an alley.
    // Keep the climb visible and let the bank use its own ground clearance.
    besideOpenWall(look) {
        if (!this.w.ray) return false;
        if (this.wallSurvey && this.wallSurvey.distance === this.o.distance &&
            len(sub(look, this.wallSurvey.look)) < 0.65) return this.wallSurvey.level;

        // Decks, worktables and their posts interrupt the view on several sides.
        // The camera can use a wall shoulder again once the arm clears those solids.
        this.nearFixture = this.w.bodies?.some(body => {
            if (body.off || (body.tag !== 'fixture' && body.tag !== 'trellis' && body.tag !== 'roof')) return false;
            return len(sub(look, body.pos)) < this.o.distance + 0.75;
        }) ?? false;
        let level = false;
        if (!this.nearFixture) {
            const support = this.w.ray(add(look, [0, 0.05, 0]), add(look, [0, -1.20, 0]), CAM_MASK);
            level = !support.hit || support.normal[1] > Math.cos(16 * DEG);
        }
        this.wallSurvey = { look: look.slice(), distance: this.o.distance, level };
        return level;
    }

    // A wall beside the child can fill the foreground without touching the boom.
    // Measure both sides of the path, then keep the lens on the open shoulder.
    wallShoulder(pos, look, right, heading, dt, enabled, ahead) {
        const r = this.o.radius;
        if (!enabled || !this.w.ray) {
            this.flankWant = 0;
            this.flankSample = 0;
            this.openWant = 0;
        } else if (this.frames % 4 === 0 || !this.pose) {
            const rear = add(look, mul(dirOf(heading), -0.65));
            let near = 3.1, nearest;
            const sideRange = sign => {
                const offset = mul(right, sign * 3.1);
                const clearance = origin => {
                    const h = this.w.ray(origin, add(origin, offset), CAM_MASK);
                    if (!h.hit || Math.abs(h.normal[1]) >= 0.55) return 3.1;
                    const distance = h.fraction * 3.1;
                    if (distance < near) { near = distance; nearest = h.id; }
                    return distance;
                };
                return Math.min(clearance(look), clearance(rear));
            };
            const a = sideRange(-1), b = sideRange(1);
            const roof = near < 2.65 && this.w.ray(look, add(look, [0, 1.1, 0]), CAM_MASK);
            const covered = roof && roof.hit && roof.normal[1] < -0.35;
            // A peripheral post or short facade can touch the side probes without
            // blocking the street. Keep the full response for wall surfaces that
            // actually enter the inner third of the unconstrained view.
            let fill = 1, peripheralStall = false;
            const range = Math.hypot(look[0] - pos[0], look[2] - pos[2]);
            if (!covered && near < 2.65 && range > 1.25) {
                const front = norm([look[0] - pos[0], 0, look[2] - pos[2]]);
                const inner = 1.76;
                const lateral = mul([front[2], 0, -front[0]], Math.sign(a - b) * inner);
                const slope = clamp((look[1] - pos[1]) / range, -0.4, 0.1);
                const sight = add(add(pos, mul(front, 5.5)), add(lateral, [0, 5.5 * slope, 0]));
                const wall = this.w.ray(pos, sight, CAM_MASK);
                if (!wall.hit || Math.abs(wall.normal[1]) >= 0.65) {
                    fill = Math.max(0.25, clamp((2.4 - range) / 1.15, 0, 1));
                    // Under the bunting, alternate stalls on the edges of a clear
                    // aisle can swap shoulders and pump the arm. Suppress only
                    // that framing preference. All solid casts still see the stalls.
                    peripheralStall = near > inner && range >= this.o.distance - 0.01 &&
                        /^square\.(?:market\.[^.]+\.body$|solid\.market-)/.test(this.w.infoOf?.(nearest)?.part);
                }
            }
            this.fillWant = fill;
            let sampled = covered || peripheralStall ? 0 : Math.sign(b - a) * clamp((2.65 - near) / 1.25, 0, 1) *
                clamp(Math.abs(b - a) - 0.5, 0, 1);
            if (sampled) {
                const rear = add(look, mul(dirOf(heading), -2.25));
                const goal = add(add(rear, [0, 0.66, 0]), mul(right, Math.sign(sampled) * 0.68));
                if (this.w.sweepSphere(look, goal, r + 0.08, CAM_MASK).hit ||
                    (this.pose && this.w.sweepSphere(this.pose.pos, goal, r, CAM_MASK | G.THIN).hit)) sampled = 0;
            }
            this.flankSample = sampled;
            // A long facade on one side and open grass on the other. The aim
            // may shift further toward the grass. Anywhere else this stays off.
            const strongOpen = !covered && Math.max(a, b) > 3.0 && Math.min(a, b) < 1.7;
            this.openWant = strongOpen ? 1 : 0;
        }
        this.openReach += ((this.openWant || 0) - (this.openReach || 0)) * (1 - Math.exp(-4 * dt));
        // The side rays stay on every fourth frame. The goal they feed eases
        // on every frame, so a new sample cannot yank the shoulder.
        if (enabled && this.pose)
            this.flankWant += clamp((this.flankSample ?? 0) - this.flankWant, -8 * dt, 8 * dt);
        else if (enabled) this.flankWant = this.flankSample ?? 0;
        this.wallFill += (this.fillWant - this.wallFill) * (1 - Math.exp(-7.5 * dt));
        if (!this.pose) this.flank = this.flankWant * this.wallFill;
        // An approaching corner shortens the arm. Use the visible side now to
        // avoid steering toward the wall as the arm contracts.
        const approach = clamp((3.0 - ahead) / 0.7, 0, 1);
        const fill = this.wallFill + (this.fillWant - this.wallFill) * approach;
        const accel = 70 * (this.flankWant * fill - this.flank) - 17 * this.flankVel;
        const limit = 25 * (this.pose?.dist ?? this.o.distance);
        this.flankVel += clamp(accel, -limit, limit) * dt;
        this.flank += this.flankVel * dt;
        if (!enabled || !this.pose || Math.abs(this.flank) < 0.004) return pos;
        const rear = add(look, mul(dirOf(heading), -Math.min(2.25, this.o.distance)));
        const goal = add(add(rear, [0, 0.66, 0]), mul(right, Math.sign(this.flank) * 0.68));
        const clear = eye => !this.w.sweepSphere(look, eye, r, CAM_MASK).hit &&
            !this.w.sweepSphere(this.pose.pos, eye, r, CAM_MASK | G.THIN).hit;
        if (!clear(goal)) return pos;
        const next = add(pos, mul(sub(goal, pos), Math.abs(this.flank)));
        return clear(next) ? next : pos;
    }

    // A turning child can expose the near and far faces of an alley corner in
    // succession. Keep one shoulder and arm length while the eye rounds it.
    turnAtCorner(pos, look, heading, limited, enabled, dt) {
        const angular = this.pose && dt > 0 ? Math.abs(wrapDeg(heading - this.pose.yaw)) / dt : 0;
        if (enabled && this.lowMix < 0.05 && limited && angular > 18 && this.w.ray &&
            !this.w.ray(look, add(look, [0, 1.25, 0]), CAM_MASK).hit) this.cornerHold = 0.72;
        this.cornerHold = enabled && this.lowMix < 0.05 ? Math.max(0, this.cornerHold - dt) : 0;
        const wanted = this.cornerHold > 0 ? 1 : 0;
        this.cornerSpeed += (74 * (wanted - this.cornerMix) - 18 * this.cornerSpeed) * dt;
        this.cornerMix += this.cornerSpeed * dt;
        // The established shoulder already holds an uninterrupted single wall.
        const wantedWeight = enabled ? (1 - this.lowMix) * this.cornerMix * clamp((0.90 - Math.abs(this.flank)) / 0.16, 0, 1) : 0;
        if (this.pose)
            this.cornerWeight += clamp(wantedWeight - this.cornerWeight, -6.8 * dt, 6.8 * dt);
        else this.cornerWeight = wantedWeight;
        if (this.cornerWeight < 0.002) return pos;
        const goal = add(add(look, mul(dirOf(heading), -2.35)), [0, 0.66, 0]);
        const hit = this.w.sweepSphere(look, goal, this.o.radius, CAM_MASK);
        const arm = mul(sub(goal, look), hit.hit ? Math.max(0, hit.fraction - 0.012) : 1);
        const next = add(pos, mul(sub(add(look, arm), pos), this.cornerWeight));
        return this.w.sweepSphere(look, next, this.o.radius, CAM_MASK).hit ? pos : next;
    }

    // Keep a clear sightline to the boots over a waist-high lip. Rotating an
    // otherwise clear arm upward preserves its selected length through takeoff.
    frameBoots(look, pos, heading, full, pitch, target, dt, enabled) {
        if (!enabled || !this.w.ray) {
            this.bootPitch = this.bootGoal = this.bootSample = this.bootSpeed = this.bootHold = 0;
            return pos;
        }
        const o = this.o;
        if (!this.pose || this.frames % 4 === 0) {
            const back = dirOf(heading), side = dirOf(heading + 90);
            const soles = add(add(target.pos, [0, 0.035, 0]), mul(back, -0.14));
            const hidden = eye => [-0.13, 0.13].some(offset => {
                const end = add(soles, mul(side, offset));
                const h = this.w.ray(eye, end, CAM_MASK);
                if (!h.hit || h.normal[1] <= 0.75 || len(sub(h.point, end)) <= 0.24 ||
                    h.point[1] <= target.pos[1] + 0.16) return false;
                if (h.normal[1] < 0.985) {
                    const floor = this.w.ray(add(target.pos, [0, 0.20, 0]), add(target.pos, [0, -0.65, 0]), CAM_MASK);
                    if (floor.hit && floor.id === h.id) return false;
                }
                return true;
            });
            const eye = angle => add(look, mul(this.direction(heading, angle), full));
            const standard = eye(pitch);
            let goal = 0;
            if (hidden(standard) && !this.w.sweepSphere(look, standard, o.radius, CAM_MASK).hit) {
                for (const angle of [30, 40, 48, 54]) {
                    const next = eye(angle);
                    if (!hidden(next) && !this.w.sweepSphere(look, next, o.radius, CAM_MASK).hit) {
                        goal = angle - pitch;
                        break;
                    }
                }
            }
            if (goal > 0) {
                this.bootSample = goal;
                this.bootHold = 0.66;
            } else if (this.bootHold <= 0) this.bootSample = 0;
        }
        this.bootHold = Math.max(0, this.bootHold - dt);
        if (this.bootHold <= 0) this.bootSample = 0;
        if (!this.pose) this.bootGoal = this.bootSample ?? 0;
        else this.bootGoal += clamp((this.bootSample ?? 0) - this.bootGoal, -90 * dt, 90 * dt);
        if (!this.pose) this.bootPitch = this.bootGoal;
        this.bootSpeed += (72 * (this.bootGoal - this.bootPitch) - 17 * this.bootSpeed) * dt;
        this.bootPitch += this.bootSpeed * dt;
        if (this.bootPitch < 0.03) return pos;
        const elevated = add(look, mul(this.direction(heading, pitch + this.bootPitch), full));
        return !this.w.sweepSphere(look, elevated, o.radius, CAM_MASK).hit ? elevated : pos;
    }

    direction(yaw, pitch) {
        return add(mul(dirOf(yaw), -Math.cos(pitch * DEG)), [0, Math.sin(pitch * DEG), 0]);
    }

    // A thin board across the middle of the picture hardly obscures the child.
    // If the lens is actually headed into it, find a clear parallel path around
    // the edge before contact. This also works when walking straight toward a
    // hanging sign: merely sliding along its normal would leave the eye pinned.
    avoidPost(look, goal, dt) {
        const prior = this.lastLensGoal;
        this.lastLensGoal = goal;
        if (!prior || !dt) return goal;
        const motion = sub(goal, prior);
        const lead = mul(motion, Math.min(0.5 / dt, 2.7 / Math.max(0.001, len(motion))));
        const future = add(goal, lead);
        const collision = this.w.sweepSphere(this.pose.pos, future, this.o.radius + 0.08, G.THIN);
        let offset = [0, 0, 0];
        if (collision.hit) {
            const side = norm([lead[2], 0, -lead[0]]);
            const candidates = [this.postOffset];
            for (const reach of [0.45, 0.85, 1.25])
                candidates.push([0, -reach, 0], mul(side, reach), mul(side, -reach), [0, reach, 0]);
            for (const candidate of candidates) {
                if (len(candidate) < 0.01) continue;
                const near = add(goal, candidate), far = add(future, candidate);
                if (!this.w.sweepSphere(near, far, this.o.radius + 0.06, G.THIN).hit &&
                    !this.w.sweepSphere(look, near, this.o.radius + 0.01, CAM_MASK).hit &&
                    !this.w.sweepSphere(this.pose.pos, near, this.o.radius, CAM_MASK | G.THIN).hit) {
                    offset = candidate;
                    break;
                }
            }
        }
        const delta = sub(offset, this.postOffset);
        const gap = len(delta);
        // Catching the post stays quick. Letting go starts from rest and
        // speeds up, so the eye cannot shed the whole offset in one tick.
        let rate;
        if (gap < 1e-5) {
            rate = 0;
            this.postRelease = 0;
        } else if (collision.hit) {
            rate = 3.3;
            this.postRelease = 0;
        } else {
            const coast = Math.min(0.85, Math.sqrt(2 * 2.2 * gap));
            this.postRelease = Math.min(coast, (this.postRelease || 0) + 1.5 * dt);
            rate = this.postRelease;
        }
        if (gap >= 1e-5)
            this.postOffset = add(this.postOffset, mul(delta, Math.min(1, rate * dt / gap)));
        if (len(this.postOffset) < 0.001) return goal;
        const next = add(goal, this.postOffset);
        return this.w.sweepSphere(look, next, this.o.radius, CAM_MASK).hit ? goal : next;
    }

    slideLens(previous, next, look, dt) {
        const r = this.o.radius;
        const hit = this.w.sweepSphere(previous, next, r, G.THIN);
        if (!hit.hit) { this.thinSide = null; return next; }
        const delta = sub(next, previous);
        const t = Math.max(0, hit.fraction - 0.004 / Math.max(0.004, len(delta)));
        const contact = add(previous, mul(delta, t));
        const rest = sub(next, contact);
        const tangent = sub(rest, mul(hit.normal, Math.min(0, dot(rest, hit.normal))));
        // At joined faces on a carved sign, one side can have no room at all.
        // Keep the last clear direction when possible, then probe *both* edges
        // and under the board. Separate slightly from the first face as we slide.
        const side = norm([hit.normal[2], 0, -hit.normal[0]]);
        const preferred = this.thinSide?.id === hit.id ? this.thinSide.dir : side;
        const candidates = [preferred, mul(preferred, -1), [0, -1, 0], [0, 1, 0]];
        for (const axis of candidates) {
            const across = norm(sub(axis, mul(hit.normal, dot(axis, hit.normal))));
            if (len(across) < 0.01) continue;
            const guide = add(contact, add(mul(hit.normal, 0.016), mul(across, 0.35)));
            if (this.w.sweepSphere(contact, guide, r, CAM_MASK | G.THIN).hit) continue;
            const travel = add(tangent, add(mul(hit.normal, 0.008), mul(across, 2.6 * dt)));
            const candidate = add(contact, travel);
            if (this.w.sweepSphere(contact, candidate, r, CAM_MASK | G.THIN).hit ||
                this.w.sweepSphere(look, candidate, r, CAM_MASK).hit) continue;
            this.thinSide = { id: hit.id, dir: across };
            return candidate;
        }
        return contact;
    }

    // The rendered shell can be outside the walking hull. A clear lens on
    // the far side of a projecting tool is still a blocked picture. Test
    // both the hood and upper body, stopping short of the body itself.
    sightBlocked(eye, feet) {
        for (const height of [1.35, 0.95, 0.60]) {
            const toEye = sub(eye, add(feet, [0, height, 0]));
            const d = len(toEye);
            if (d <= 0.18) continue;
            const hit = this.w.ray(eye, sub(eye, mul(toEye, 1 - 0.18 / d)), CAM_MASK);
            // The swing of an open door can hide the child well before
            // the arm hits the door. Its moving hull already follows it.
            if (hit.hit && (this.w.groupOf(hit.id) === G.CAMERA_ONLY ||
                this.w.infoOf(hit.id)?.part?.endsWith('.door'))) return true;
        }
        return false;
    }

    // A corner or a shaft with open sky. Two close walls are enough: the cove
    // is a slot, not a closed room. A roof keeps this quiet.
    hemmedIn(eye) {
        let near = 0;
        const reach = 0.75;
        for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const end = [eye[0] + x * reach, eye[1], eye[2] + z * reach];
            if (this.w.ray(eye, end, CAM_MASK).hit) near++;
        }
        const up = this.w.ray(eye, [eye[0], eye[1] + 3, eye[2]], CAM_MASK);
        return near >= 2 && !up.hit;
    }

    // The cove is a slot. Following the child down puts the lens in the rock.
    // Ease back to the last open eye, close enough to see down the shaft.
    // The tablet's own follow is left alone.
    stayOutsidePit(pos, target, dt) {
        if (target.touchFollow || target.onStairs || target.climbing || !this.pose || typeof this.w.ray !== 'function') {
            this.rimEye = null;
            this.rimGround = null;
            this.pitHold = false;
            this.pitLatch = false;
            this.feetHigh = null;
            return pos;
        }
        const feetY = target.pos[1];
        if (this.feetHigh == null || feetY > this.feetHigh - 0.15) this.feetHigh = feetY;
        if (!(target.fallSpeed > 0.35) && feetY > this.feetHigh - 0.7 && !this.pitLatch) return pos;
        const feet = target.pos;
        const chest = [feet[0], feet[1] + 0.9, feet[2]];
        const down = this.w.ray([pos[0], pos[1] + 0.05, pos[2]], [pos[0], pos[1] - 5, pos[2]], CAM_MASK);
        const ground = down.hit && down.normal[1] > 0.4 ? down.point[1] : null;
        const feetOnIt = ground != null && feet[1] > ground - 0.45 && feet[1] < ground + 1.2;
        const above = pos[1] - feet[1];
        if (feetOnIt && above > 1.05 && above < 4.5 && !this.hemmedIn(chest)) {
            this.rimEye = pos.slice();
            this.rimGround = ground;
        }
        const dropped = this.rimGround != null && feet[1] < this.rimGround - 1.05;
        const pit = this.hemmedIn(chest) || this.hemmedIn(pos);
        if (dropped && pit) this.pitLatch = true;
        if (!dropped) this.pitLatch = false;
        if (!this.rimEye || !this.pitLatch) {
            this.pitHold = false;
            return pos;
        }
        this.pitHold = true;
        const y = this.rimEye[1];
        const flatX = this.rimEye[0] - feet[0], flatZ = this.rimEye[2] - feet[2];
        const fl = Math.hypot(flatX, flatZ) || 1;
        const dirX = flatX / fl, dirZ = flatZ / fl;
        const sees = (eye) => !this.w.ray(eye, chest, CAM_MASK).hit
            && !(this.w.depth && this.w.depth(eye, this.o.radius, this.o.radius * 2, CAM_MASK) > 0);
        let want = null;
        for (const back of [2.8, 2.2, 1.6, 1.15, 0.75, 0.45]) {
            const cand = [feet[0] + dirX * back, y, feet[2] + dirZ * back];
            if (sees(cand)) { want = cand; break; }
        }
        if (!want) want = this.rimEye.slice();
        const prevStep = this.eyeVelocity ? mul(this.eyeVelocity, dt) : [0, 0, 0];
        const toward = sub(want, this.pose.pos);
        const room = len(toward);
        const wantStep = room < 1e-5 ? [0, 0, 0]
            : mul(toward, Math.min(1, PULL_SPEED * dt / room));
        let delta = sub(wantStep, prevStep);
        if (len(delta) > 0.05) delta = mul(delta, 0.05 / len(delta));
        const next = add(this.pose.pos, add(prevStep, delta));
        if (this.w.sweepSphere(this.pose.pos, next, this.o.radius, CAM_MASK).hit) return this.pose.pos;
        return next;
    }

    // With a projecting tool behind the child there may be no room
    // on the rear line. Take the closest reachable arc from the LAST
    // clear bearing, and let the usual follow reclaim it on the way out.
    roomToTurn(goal, look, feet, dt) {
        const reach = this.bodyFlat(goal, look);
        if (reach >= 1.92) return goal;
        // A wide replacement arc can put a guide between the child and
        // the eye as the player backs up. Keep the shorter swept shoulder
        // available within one short arm plus body clearance.
        const nearPerson = this.travelFollow && this.w.bodies?.some(body =>
            body.tag === 'person' && !body.off && len(sub(body.pos, look)) < 1.5);
        const distance = nearPerson ? 1 : 1.92;
        if (reach >= distance) return goal;
        // Under a beam the low view is deliberate. Override it only for a
        // drawn obstruction. In an open alley use the clear shoulder first.
        if (this.lowMix > 0.05 && this.bodyFlat(this.pose.pos, feet) < 1.2 && !this.w.contactsOf(
            this.w.sphereShape(distance), look, G.CAMERA_ONLY, 'lens|' + distance).length) return goal;
        const old = sub(this.pose.pos, this.previousLook);
        const yaw = Math.atan2(old[0], old[2]) / DEG;
        const wanted = sub(goal, look);
        const angle = angleBetween(yaw, Math.atan2(wanted[0], wanted[2]) / DEG);
        const spin = clamp(angle, -100 * dt, 100 * dt);
        const mask = CAM_MASK | G.THIN;
        const offsets = [spin, 0, -spin, -3 * spin, -6 * spin, -12 * spin, -20 * spin];
        for (const lift of [0.29, 0.75, 0]) for (const offset of offsets) {
            const point = add(look, mul(dirOf(yaw + offset), distance));
            point[1] += lift;
            if (!this.w.sweepSphere(look, point, this.o.radius + 0.035, mask).hit &&
                !this.w.sweepSphere(this.pose.pos, point, this.o.radius, mask).hit &&
                !this.sightBlocked(point, feet)) return point;
        }
        // Where the post closes the arc, hold the last good picture
        // until the body clears it instead of cutting straight to the hood.
        if (this.bodyFlat(this.pose.pos, feet) > 1.56 && this.bodyFlat(this.pose.pos, feet) < 2.1 &&
            !this.sightBlocked(this.pose.pos, feet) &&
            !this.w.ray(this.pose.pos, look, mask).hit) return this.pose.pos;
        return goal;
    }

    // The wall shoulder, boots and corner can shorten or replace the boom
    // after its spring has moved. Ease that displacement in the moving
    // child's frame. Translation and steering still arrive on this tick.
    easeShoulder(goal, look, target, dt) {
        const from = this.pose.pos;
        const arm = sub(from, this.previousLook);
        const a = this.headingStep * DEG, c = Math.cos(a), s = Math.sin(a);
        const carried = add(look, [c * arm[0] + s * arm[2], arm[1], c * arm[2] - s * arm[0]]);
        const correction = sub(goal, carried);
        if (len(correction) < 0.0001) return goal;
        // A shoulder can begin to unwind on the same step as the forecast
        // shortens. Wait for room, except when lifting to frame the boots.
        const moving = target.moving || target.turning;
        const hold = moving && !this.bootPitch && (this.releaseLimit < len(arm) - 0.05 || this.releaseHold > 0);
        // During a fast turn the clear side of a post can change in a few
        // ticks. Respond faster as the turn builds to avoid a pause there.
        const response = moving ? 8 + 16 * clamp(Math.abs(this.headingStep) / (120 * dt), 0, 1) : 12;
        const eased = add(carried, mul(correction, 1 - Math.exp(-response * dt)));
        const feet = target.pos;
        const limit = len(sub(carried, feet)) + (hold ? 0 : moving ? 1.6 : 3.1) * dt;
        const next = sub(eased, feet);
        const distance = len(next);
        const candidate = distance > limit ? add(feet, mul(next, limit / distance)) : eased;
        const mask = CAM_MASK | G.THIN;
        if (this.w.sweepSphere(look, candidate, this.o.radius, mask).hit ||
            this.w.sweepSphere(from, candidate, this.o.radius, mask).hit ||
            this.sightBlocked(candidate, feet)) return goal;
        return candidate;
    }

    // After a corner correction the goal can be on the other side of a
    // wall, or a different point on the short ring. Brake on the approach.
    // Every accepted step reserves enough clear space to stop on that line
    // even if the next goal reverses completely.
    followStep(goal, look, target, dt, manual) {
        const feet = target.pos;
        const from = this.pose.pos;
        const prior = mul(this.eyeVelocity ?? [0, 0, 0], dt);
        const low = this.lowMix > 0.9 && this.bodyFlat(from, feet) < 0.95;
        // Turning rapidly on a short arm can orbit faster than the lens
        // can pan. Keep pace with the child, limiting only the orbit.
        const original = goal;
        if (this.w.hasCameraFaces && !manual && !target.fallSpeed && !target.climbing)
            goal = this.roomToTurn(goal, look, feet, dt);
        // Turning just inside a doorway can put the eye on the far
        // side of the jamb even though the eye's sweep is clear. Bring
        // the old bearing through first, leaving room for the next step.
        if (this.w.hasCameraFaces && !manual && !target.fallSpeed && !target.climbing && target.moving && this.pose.dist > 2.1) {
            const lead = add(goal, mul(sub(goal, from), 1.5));
            const wall = this.w.sweepSphere(look, lead, 0.28, G.CAMERA_ONLY);
            if (wall.hit) {
                const arm = sub(from, this.previousLook);
                const carry = add(look, mul(arm, 1 - Math.min(0.1, PULL_SPEED * dt / len(arm))));
                if (!this.sightBlocked(carry, feet) &&
                    !this.w.sweepSphere(from, carry, this.o.radius, CAM_MASK | G.THIN).hit)
                    goal = carry;
            }
        }
        // Ease the last few centimetres onto and off a replacement arc.
        // Chasing its exact endpoint with the full incoming speed would
        // overshoot, then reverse against the same tool on the next tick.
        this.shoulderTime = goal !== original ? 0.12 : Math.max(0, this.shoulderTime - dt);
        const flat = this.bodyFlat(goal, look);
        if (flat < 1.3 && this.bodyFlat(from, this.previousLook) < 1.3 && !this.fallLedge) {
            const a = sub(from, this.previousLook), b = sub(goal, look);
            const yaw = Math.atan2(a[0], a[2]) / DEG;
            const spin = angleBetween(yaw, Math.atan2(b[0], b[2]) / DEG);
            const budget = 120 * dt + 1e-6;
            if (Math.abs(spin) > budget) {
                const orbit = dirOf(yaw + clamp(spin, -budget, budget));
                const point = [look[0] + orbit[0] * flat, goal[1], look[2] + orbit[2] * flat];
                goal = point;
            }
        }
        // On a steep descent the normal boom can skim the uphill ground
        // at follower height. Leave space above the bank while the rear
        // arm swings round. The same braking and ceiling sweeps apply.
        if (this.w.hasCameraFaces && !manual && !target.climbing && !target.fallSpeed && flat > 2.3) {
            const bank = this.w.ray(goal, add(goal, [0, -0.58, 0]), SOLIDS);
            if (bank.hit && bank.normal[1] > 0.5 && bank.point[1] > feet[1] + 0.9 &&
                this.w.tagOf(bank.id) === 'ground') {
                const lift = Math.min(0.22, 0.58 * (1 - bank.fraction));
                const higher = add(goal, [0, lift, 0]);
                if (!this.w.sweepSphere(look, higher, this.o.radius, CAM_MASK).hit) goal = higher;
            }
        }
        // Filter the change in ground height, leaving the shoulder, steering
        // and boom springs independent. Retain the solved eye in tight spaces.
        this.gradeY = this.travelFollow ? this.gradeY + (feet[1] - this.gradeY) * (1 - Math.exp(-13 * dt)) : feet[1];
        if (this.travelFollow && flat > 2.5 && !this.fallLedge) {
            const lag = clamp(this.gradeY - feet[1], -0.09, 0.09) * clamp((flat - 2.5) / 0.8, 0, 1);
            if (Math.abs(lag) > 1e-6) {
                // A wall slide may carry the last eye forward for many ticks.
                // Apply lag once, relative to the full-height target.
                const rest = feet[1] + this.o.height;
                const shift = clamp(rest + lag - goal[1], Math.min(0, lag), Math.max(0, lag));
                const eased = add(goal, [0, shift, 0]);
                if (!this.w.sweepSphere(look, eased, this.o.radius, CAM_MASK).hit) goal = eased;
            }
        }
        // At full extension the grade filter already supplies the eased height.
        if (this.travelFollow && !this.orbitFraming && !this.fallLedge && this.lowMix < 0.05 && flat > 1.6 &&
            (flat < this.o.distance - 0.01 || this.bodyFlat(from, this.previousLook) < this.o.distance - 0.01))
            goal = this.easeShoulder(goal, look, target, dt);
        const wanted = sub(goal, from);
        const handoff = this.shoulderTime > 0 && !target.fallSpeed && !manual;
        const gain = handoff ? 1 - Math.exp(-25 * dt) : 1;
        const desired = mul(wanted, Math.min(gain, 12 * dt / Math.max(1e-8, len(wanted))));
        const delta = sub(desired, prior);
        const change = (low ? 110 : handoff ? 165 : EYE_ACCEL) * dt * dt;
        let step = add(prior, mul(delta, Math.min(1, change / Math.max(1e-8, len(delta)))));
        // A fast approach also has to stop before it loses the crown.
        // Reserve headroom as the eye descends under a beam, using the
        // full braking path at the current pitch.
        const speed = len(step);
        const mask = CAM_MASK | G.THIN;
        const stopping = Math.ceil(speed / change);
        const travel = stopping * (speed - (stopping - 1) * change / 2);
        // The ordinary sweep already checked an unchanged, one-step move.
        // Probe again after a ring correction or when we need braking room.
        if (speed > 1e-8 && (stopping > 1 || this.w.hasCameraFaces || len(delta) > change ||
            original !== goal)) {
            const end = add(from, mul(step, travel / speed));
            const hit = this.w.sweepSphere(from, end, this.o.radius, mask);
            let safe = hit.hit ? Math.max(0, travel * hit.fraction - 0.001) : travel;
            if (this.lowMix > 0.30 && this.pose.pitch < -15 && step[1] < 0) {
                const upper = Math.tan(this.pose.pitch * DEG + Math.atan(0.79 * Math.tan(this.o.fov * DEG / 2)));
                const crown = feet[1] + 1.46;
                const left = from[1] + this.bodyFlat(from, feet) * upper - crown;
                const remaining = end[1] + this.bodyFlat(end, feet) * upper - crown;
                if (remaining < 0 && left > remaining)
                    safe = Math.min(safe, travel * Math.max(0, left) / (left - remaining));
            }
            if (safe < travel) {
                // Invert the discrete stopping distance for the space left.
                const ticks = Math.max(1, Math.ceil(Math.sqrt(0.25 + 2 * safe / change) - 0.5));
                const allowed = safe / ticks + (ticks - 1) * change / 2;
                step = mul(step, Math.min(1, allowed / speed));
                if (len(sub(step, prior)) > change)
                    step = mul(prior, Math.max(0, 1 - change / Math.max(1e-8, len(prior))));
            }
        }
        let next = add(from, step);
        // A chord across the short ring can cut the hood. Carry the old
        // bearing along with the child if the new one has no room yet.
        const minRadius = this.raisedCover || this.lowMix >= 0.001 ? EYE_CLEAR :
            Math.max(EYE_CLEAR, this.pose.dist - PULL_SPEED * dt);
        if (!this.fallLedge && len(sub(next, look)) < minRadius) {
            const arm = sub(next, look);
            const outside = add(look, mul(norm(arm), minRadius + 0.0001));
            if (len(sub(sub(outside, from), prior)) <= 0.064 * (60 * dt) ** 2 &&
                !this.w.sweepSphere(from, outside, this.o.radius, mask).hit) next = outside;
        }
        if (this.w.hasCameraFaces) {
            // A gap in the walking hull can send the target under the
            // island. Brake outside even if the ray to the hood is still clear.
            const dropping = target.fallSpeed > 1 && !this.w.ray(look, add(look, [0, -20, 0]), CAM_MASK).hit;
            const blocked = dropping || this.sightBlocked(next, feet);
            // A single clear ray can pass between petals while the rest
            // of the face is covered. On a short arm give the face a little
            // width and rise over low trim within the same braking limits.
            if (!target.fallSpeed && !target.climbing && !manual && this.bodyFlat(next, feet) < 1 &&
                next[1] < feet[1] + 1.65) {
                const face = add(feet, [0, 1.35, 0]);
                const edge = this.w.sweepSphere(next, face, 0.085, G.CAMERA_ONLY);
                if (edge.hit && edge.point[1] < next[1] && edge.fraction < 0.8) {
                    const above = add(next, [0, Math.min(0.035, change), 0]);
                    if (len(sub(sub(above, from), prior)) <= change &&
                        !this.w.sweepSphere(from, above, this.o.radius, mask).hit) return above;
                }
            }
            if (!dropping && (blocked || this.holdOutside) && this.sightBlocked(from, feet)) {
                // A child can walk behind a post. Only hold an exterior
                // view while it still shows the child or the fall continues.
                this.holdOutside = false;
                return next;
            }
            if (blocked || this.holdOutside) {
                this.clearTime = blocked ? 0 : this.clearTime + dt;
                this.holdOutside = this.clearTime < 0.10;
                if (this.holdOutside) {
                    const carried = add(from, sub(look, this.previousLook));
                    if (len(prior) > change) {
                        const stop = add(from, mul(prior, 1 - change / len(prior)));
                        if (!this.w.sweepSphere(from, stop, this.o.radius, mask).hit) return stop;
                    }
                    if (!dropping && !this.fallLedge && !this.sightBlocked(carried, feet) &&
                        !this.w.sweepSphere(from, carried, this.o.radius, mask).hit) return carried;
                    return from;
                }
            }
        }
        return next;
    }

    // Cap the angle between the actual forward vectors. Capping just pitch
    // leaves the large pan from a short shoulder change unconstrained.
    turnLens(pos, aim, dt) {
        const before = sub(this.pose.look, this.pose.pos);
        const wanted = sub(aim, pos);
        const oldPitch = Math.atan2(before[1], Math.hypot(before[0], before[2]));
        const flat = Math.hypot(wanted[0], wanted[2]);
        const pitch = Math.atan2(wanted[1], flat);
        // While the eye waits above a pit, spend the picture cap on the look down.
        const tilt = (this.pitHold ? SHARED : BEAM_LEVEL_SPEED) * DEG * dt;
        const nextPitch = clamp(pitch, oldPitch - tilt, oldPitch + tilt);
        const yaw = Math.atan2(before[0], before[2]) / DEG;
        const pan = angleBetween(yaw, Math.atan2(wanted[0], wanted[2]) / DEG);
        // dot(old, new) = sin(p)sin(q) + cos(p)cos(q)cos(pan).
        // Reserve the pitch change for framing, then spend the remaining
        // angle on pan without changing the height of the aim.
        // A collision slide keeps the 119°/s picture cap. A return the orbit
        // was allowed to make can be followed, up to the shared ceiling.
        const rate = dt > 0 ? Math.abs(this.headingStep) / dt : LOOK_SPEED;
        const allowed = this.settling ? Math.min(SHARED, Math.max(LOOK_SPEED, rate)) : LOOK_SPEED;
        const cosPan = (Math.cos(allowed * DEG * dt) - Math.sin(oldPitch) * Math.sin(nextPitch))
            / Math.max(1e-8, Math.cos(oldPitch) * Math.cos(nextPitch));
        const limit = Math.acos(clamp(cosPan, -1, 1)) / DEG;
        let step = pan;
        if (this.travelFollow && !this.fallLedge && !this.pitHold && flat > 1.5) {
            // Feed steering straight through. Only a correction made by the
            // collision solver trails the requested bearing. Brake the lens
            // before it reaches that bearing so it doesn't snap to a stop.
            const error = pan - this.headingStep;
            const request = this.headingStep + error * (1 - Math.exp(-16 * dt));
            const prior = this.panRate === null ? this.headingStep : this.panRate * dt;
            const change = 1050 * dt * dt;
            step = clamp(request, prior - change, prior + change);
            this.panRate = clamp(step, -limit, limit) / dt;
        } else this.panRate = null;
        if (Math.abs(step - pan) < 1e-8 && Math.abs(pan) <= limit && nextPitch === pitch) return aim;
        const direction = dirOf(yaw + clamp(step, -limit, limit));
        return [pos[0] + flat * direction[0], pos[1] + flat * Math.tan(nextPitch), pos[2] + flat * direction[2]];
    }

    /** One fixed tick. target: { pos (drawn feet, world), yaw (world), moving, turning, frame, framePose };
     * input: { lookYaw, lookPitch } in degrees since the last tick, held (a mouse button is down on the picture). */
    update(dt, target, input = {}) {
        const o = this.o;
        const F = target.frame;
        const fid = F?.id ?? 'world';
        const lv = this.levelAt(F, target.framePose);
        if (this.hy === null) this.reset(target);
        if (fid !== this.frameId) {
            // a new frame: keep the camera's world heading and height where they were
            const oldH = this.frameId === 'world' ? 0 : this.lastHeading ?? 0;
            const newH = fid === 'world' ? 0 : headingOfQ(lv.rot);
            this.baseYaw = wrapDeg(this.baseYaw + oldH - newH);
            if (this.charPrev !== null) this.charPrev = wrapDeg(this.charPrev + oldH - newH);
            const lw = this.lastLevel ? toWorld(this.lastLevel, [0, this.hy, 0]) : null;
            this.hy = lw ? toLocal(lv, lw)[1] : toLocal(lv, target.pos)[1];
            this.frameId = fid;
        }
        this.lastHeading = fid === 'world' ? 0 : headingOfQ(lv.rot);
        this.lastLevel = lv;
        const l = toLocal(lv, target.pos);
        const charYaw = wrapDeg(target.yaw - this.lastHeading);
        // the target's height: on a deck, eased over the heave's time constant; on the ground, a quick critically
        // damped spring, so a landing or a sudden stop never jolts the picture
        if (target.sharedHeight) { this.hy = l[1]; this.hv = 0; }
        else if (o.heave > 0 && fid !== 'world') { this.hy += (l[1] - this.hy) * (1 - Math.exp(-dt / o.heave)); this.hv = 0; }
        else {
            const w = 12;
            this.hv = this.hv ?? 0;
            this.hv += (-2 * w * this.hv - w * w * (this.hy - l[1])) * dt;
            this.hy += this.hv * dt;
        }

        // behind the child: follow its own (smooth) turning exactly; a facing that jumps (faster than o.follow) is
        // eased round to instead, so it never jumps the picture
        const baseBefore = this.baseYaw;
        const dChar = this.charPrev === null ? 0 : angleBetween(this.charPrev, charYaw);
        this.charPrev = charYaw;
        if (Math.abs(dChar) <= o.follow * dt) this.baseYaw = wrapDeg(this.baseYaw + dChar);
        const rest = angleBetween(this.baseYaw, charYaw);
        if (rest !== 0 || this.baseVel !== 0) {
            const b = this.ease(rest, this.baseVel, dt);
            this.baseYaw = wrapDeg(this.baseYaw + b.step);
            this.baseVel = b.vel;
        }
        const bodyStep = angleBetween(baseBefore, this.baseYaw);

        // the player's look, only while a mouse button is held on the picture
        const base = Math.atan2(o.height - o.look, o.distance) / DEG;
        const held = Boolean(input.held);
        const lookBefore = this.lookYaw;
        const tiltBefore = this.tilt;
        if (input.lookYaw) this.lookYaw = wrapDeg(this.lookYaw + input.lookYaw);
        if (input.lookPitch) this.tilt = clamp(this.tilt + input.lookPitch, -o.up - base, o.down - base);
        if (target.touchFollow || held || input.lookYaw || input.lookPitch) { this.settling = false; this.lookVel = 0; this.tiltVel = 0; }
        // walking or turning with the mouse let go: back behind the child and to the default tilt, eased
        else if ((target.moving || target.turning) && (this.lookYaw !== 0 || this.tilt !== 0)) this.settling = true;
        if (this.settling) {
            const y = this.ease(angleBetween(this.lookYaw, 0), this.lookVel, dt);
            const t = this.ease(-this.tilt, this.tiltVel, dt);
            let s = y.step;
            let pStep = t.step;
            const cap = SHARED * dt;
            if (dt > 0) {
                const lo = Math.max(-cap, -cap - bodyStep);
                const hi = Math.min(cap, cap - bodyStep);
                s = lo <= hi ? clamp(s, lo, hi) : 0;
                const heading0 = wrapDeg(baseBefore + lookBefore);
                const pitch0 = base + tiltBefore;
                const gazeOf = (k) => {
                    const a = this.direction(heading0, pitch0);
                    const b = this.direction(wrapDeg(heading0 + bodyStep + s * k), pitch0 + pStep * k);
                    return Math.acos(clamp(dot(a, b), -1, 1)) / DEG;
                };
                let k = 1;
                if (gazeOf(1) > cap + 1e-4) {
                    let loK = 0, hiK = 1;
                    for (let i = 0; i < 12; i++) {
                        const mid = (loK + hiK) / 2;
                        if (gazeOf(mid) > cap) hiK = mid;
                        else loK = mid;
                    }
                    k = loK;
                    s *= k;
                    pStep *= k;
                }
                const clamped = Math.abs(s - y.step) > 1e-6 || Math.abs(pStep - t.step) > 1e-6;
                this.lookVel = clamped ? s / dt : y.vel;
                this.tiltVel = clamped ? pStep / dt : t.vel;
            } else {
                this.lookVel = y.vel;
                this.tiltVel = t.vel;
            }
            this.lookYaw = wrapDeg(this.lookYaw + s);
            this.tilt += pStep;
            if (this.lookYaw === 0 && this.tilt === 0 && this.lookVel === 0 && this.tiltVel === 0) this.settling = false;
        }
        const orbitNow = wrapDeg(this.baseYaw + this.lookYaw);
        this.headingStep = this.orbitYaw == null ? 0 : angleBetween(this.orbitYaw, orbitNow);
        this.orbitYaw = orbitNow;

        const yaw = wrapDeg(this.baseYaw + this.lookYaw);
        // Keep the desktop orbit on the chest. Raising its pivot while
        // looking up drops the child behind the caption. Touch keeps its arc.
        const touch = target.touchFollow || input.touchOrbit;
        const upShare = touch ? clamp(-this.tilt / (o.up + base), 0, 1) : 0;
        // Above a pit the smoothed height is still on the rim. Aim at the child.
        const aimFeet = this.pitHold ? l[1] : this.hy;
        const lookL = [l[0], aimFeet + o.look + 0.9 * upShare, l[2]];
        let pitch0 = base + this.tilt;
        // The lens already eases through a fast drag. Keep the arm from
        // arriving first and lifting the child out of the picture.
        if (!touch && this.pose && dt > 0 && this.tilt && !(held && !this.dragging)) {
            const old = sub(this.pose.pos, this.previousLook);
            const previous = Math.atan2(old[1], Math.hypot(old[0], old[2])) / DEG;
            pitch0 = clamp(pitch0, previous - BEAM_LEVEL_SPEED * dt, previous + BEAM_LEVEL_SPEED * dt);
        }
        const full = Math.hypot(o.distance, o.height - o.look);
        const first = !this.pose;
        // Reserve the existing orbit for touch, free look, moving platforms
        // and the landing transition. All timers here run on simulation time.
        this.travelDelay = target.jumping || target.fallSpeed || target.climbing ? 0.35 :
            Math.max(0, this.travelDelay - dt);
        this.travelFollow = target.sharedHeight && !target.touchFollow && fid === 'world' &&
            !first && dt > 0 && !this.travelDelay && !this.pitHold && !held && !this.settling &&
            !this.lookYaw && !this.tilt && (target.moving || this.travelFollow);
        const passing = this.travelFollow && !target.turning ? 1 : 0;
        this.passing = this.travelFollow ? this.passing + clamp(passing - this.passing, -5 * dt, 5 * dt) : 0;
        if (!this.travelFollow) this.panRate = null;
        this.frames = (this.frames ?? 0) + Number(dt > 0);
        this.raisedCover = false;
        const lookW = toWorld(lv, lookL);
        const heading = wrapDeg(yaw + this.lastHeading);
        const cast = (pitch, radius) => this.boomClearance(lookW, this.direction(heading, pitch), full, radius);
        // The requested arc may enter the floor. Rest its full-length arm
        // on that plane instead of pulling the eye towards the boots.
        if (!touch && pitch0 < 0) {
            const ground = cast(pitch0, o.radius + 0.22);
            if (ground.normal?.[1] > 0.5) {
                const grade = Math.atan2(dot(ground.normal, this.direction(heading, 0)), ground.normal[1]);
                const drop = Math.sin(pitch0 * DEG + grade) * ground.distance / full;
                pitch0 = Math.max(pitch0, (Math.asin(drop) - grade) / DEG);
            }
        }
        const basePath = cast(pitch0, o.radius);
        let extra = 0;
        // A low ceiling wants a lower eye. A bank can be cleared with a higher
        // eye. Change the arm's elevation independently of the lens direction.
        if (basePath.distance < full - 0.1 && Math.abs(this.tilt) < 0.5) {
            const levels = basePath.normal?.[1] < -0.4 || basePath.distance < 1.40
                ? [-12, -24, -36, 10, 20, 30] : [10, 20, 30];
            let best = basePath.distance;
            for (const lift of levels) {
                const distance = cast(pitch0 + lift, o.radius).distance;
                if (distance > best + 0.20) { best = distance; extra = lift; }
                if (best >= full - 0.1) break;
            }
        }
        if (first) this.pitchExtra = extra;
        const pitchAccel = 42 * (extra - this.pitchExtra) - 13 * this.pitchVel;
        this.pitchVel += clamp(pitchAccel, -210, 210) * dt;
        this.pitchExtra += clamp(this.pitchVel, -45, 45) * dt;
        const pitch = pitch0 + this.pitchExtra;
        const dir = this.direction(heading, pitch);
        const hard = this.pitchExtra ? this.boomClearance(lookW, dir, full, o.radius) : basePath;
        const soft = this.boomClearance(lookW, dir, full, o.radius + 0.14);
        this.fallLedge = this.leavingLedge(target);
        const forecast = this.clearanceAhead(lookW, heading, pitch, full, dt, target.onStairs, target.jumping);
        // Stepping over the top of a ladder is not a walk into the roof.
        // The speculative wider sweep starts in the parapet. Keep the real
        // swept rear arm and let it follow the animated rise and step over.
        const climbing = target.climbing && !held && !this.settling;
        const ahead = climbing ? full : forecast;
        const stop = hard.distance >= full ? full : Math.max(0.02, hard.distance - 0.008);
        const resting = !target.moving && !target.turning && !held && !this.settling;
        const roomy = hard.distance >= full && resting;
        const preferred = Math.min(stop, roomy || climbing ? full :
            Math.max(0.82, soft.distance >= full ? full : soft.distance - o.margin), ahead);
        if (first) this.dist = preferred;

        // A corner clearing for one frame must not start an outward rebound.
        // Raise the available distance slowly, and cap actual radial speed both
        // ways. These quantities are per second, independent of drawing rate.
        const outSpeed = roomy ? 3.3 : 1.65;
        // Don't start extending into each small gap between posts. A new
        // obstruction still tightens the limit immediately.
        if (!this.travelFollow || resting) this.releaseHold = 0;
        else if (preferred < this.releaseLimit - 0.01) this.releaseHold = 0.16;
        else this.releaseHold = Math.max(0, this.releaseHold - dt);
        if (!this.releaseHold || preferred < this.releaseLimit) {
            this.releaseLimit = Math.min(preferred, this.releaseLimit + outSpeed * dt);
        }
        const error = this.releaseLimit - this.dist;
        const pullSpeed = this.fallLedge ? 9 : PULL_SPEED;
        const wantedSpeed = clamp(error * 10, -pullSpeed, outSpeed);
        this.distVel += clamp(wantedSpeed - this.distVel, -(this.fallLedge ? 85 : 24) * dt, 24 * dt);
        // A falling focus needs the eye inside the ledge before it passes the lip.
        // Allow the faster inward stroke to brake later on that approach.
        const braking = this.fallLedge && error < 0 ? 65 : 20;
        if (Math.sign(this.distVel) === Math.sign(error))
            this.distVel = Math.sign(error) * Math.min(Math.abs(this.distVel), Math.sqrt(2 * braking * Math.abs(error)));
        this.dist = clamp(this.dist + this.distVel * dt, 0.02, full);
        const distance = Math.min(this.dist, stop);
        let pos = add(lookW, mul(dir, distance));

        // Close to a wall the radial stop alone can put the lens inside the
        // silhouette. Continue partway along the same wall instead. Keep the
        // previous tangent at a head-on contact, so a tiny turn cannot swap
        // shoulders. Sweep the offset itself at corners.
        const wall = hard.normal;
        let shoulder = [0, 0, 0];
        if (wall && Math.abs(wall[1]) < 0.65 && stop < 1.30) {
            const tangent = norm([wall[2], 0, -wall[0]]);
            const along = dot(tangent, dir);
            let sign = Math.sign(along);
            if (Math.abs(along) < 0.25) sign = Math.sign(dot(tangent, this.slide)) || sign || 1;
            shoulder = mul(tangent, sign * Math.min(0.82, Math.max(0, 1.30 - stop)));
        }
        if (first) this.slide = shoulder;
        const slideAccel = sub(mul(sub(shoulder, this.slide), 100), mul(this.slideVel, 20));
        this.slideVel = add(this.slideVel, mul(slideAccel, dt));
        this.slide = add(this.slide, mul(this.slideVel, dt));
        if (len(this.slide) > 0.001) {
            const offset = add(pos, this.slide);
            const edge = this.w.sweepSphere(pos, offset, o.radius, CAM_MASK | G.THIN);
            const wanted = edge.hit ? add(pos, mul(this.slide, Math.max(0, edge.fraction - 0.01))) : offset;
            const ray = this.w.sweepSphere(lookW, wanted, o.radius, CAM_MASK);
            pos = ray.hit ? add(lookW, mul(sub(wanted, lookW), Math.max(0, ray.fraction - 0.004))) : wanted;
        }

        // When the upper arm is trapped under a lintel or beam, fit the lens
        // below it on the same heading, at shoulder height. This preserves
        // framing without increasing field of view or turning away from play.
        const lowReach = 0.59;
        const low = add(lookW, mul(dirOf(heading), -lowReach));
        low[1] -= 0.33;
        let lowWant = 0;
        let lowPos = low;
        const tight = Math.min(basePath.distance, hard.distance, ahead);
        if ((tight < 1.9 || this.lowMix > 0.001) && Math.abs(this.tilt) < 0.5) {
            const hit = this.w.sweepSphere(lookW, low, o.radius, CAM_MASK);
            const frac = hit.hit ? Math.max(0, hit.fraction - 0.012) : 1;
            lowPos = add(lookW, mul(sub(low, lookW), frac));
            if (hit.hit && Math.abs(hit.normal[1]) < 0.6 && len(this.slide) > 0.001) {
                const side = add(lowPos, this.slide);
                const h = this.w.sweepSphere(lookW, side, o.radius, CAM_MASK);
                if (!h.hit) lowPos = side;
            }
            lowPos = this.outsideChild(lowPos, lookW, heading, dt, false);
            lowPos = this.clearOfShoulder(lowPos, lookW, heading);
            // Look for overhead timber at the pivot and on the near half of
            // the arm. A small vertical clearance around that whole area is
            // a much more stable signal than a single forward-facing ray.
            const overhead = (source) => {
                const h = this.w.sweepSphere(add(source, [0, -0.05, 0]), add(source, [0, 0.83, 0]), o.radius + 0.24, CAM_MASK);
                return h.hit && h.normal[1] < -0.45;
            };
            let covered = overhead(lookW) || overhead(add(lookW, mul(dirOf(heading), -0.55)));
            // A high canopy may leave the short upward sweep clear while a rail blocks the arm.
            if (!covered && (basePath.distance < 1.3 || this.lowHold > 0)) {
                const roof = this.w.ray(lookW, add(lookW, [0, 2.18, 0]), CAM_MASK);
                covered = roof.hit && roof.normal[1] < -0.45;
            }
            // Stopping under a beam can leave a clear path above a nearby rail.
            // Keep the low view until the regular arm can clear the rail too.
            const raisedOverRail = this.lowRelease > 0.5 && this.pitchExtra > 12 && basePath.distance < 1.9;
            if (covered && frac > 0.70 && (!roomy || basePath.distance < 1.3 || raisedOverRail)) lowWant = 1;
        }
        // A single clear tick between timbers cannot reverse the spring. When
        // the forecast still finds a narrow exit, allow up to 1.25 s to clear it.
        const narrowExit = !held && !this.settling && ahead < 1.6 && Math.abs(this.tilt) < 0.5;
        const holdDecay = narrowExit ? 0.08 : roomy ? 3 : 1;
        this.lowHold = lowWant ? 0.10 : Math.max(0, this.lowHold - holdDecay * dt);
        if (this.lowHold > 0) lowWant = 1;
        this.lowRelease = first ? lowWant : Math.max(lowWant, (this.lowRelease ?? 0) - (roomy ? 12 : 1.3) * dt);
        lowWant = this.lowRelease;
        if (first) this.lowMix = lowWant;
        this.lowVel += (100 * (lowWant - this.lowMix) - 20 * this.lowVel) * dt;
        this.lowMix += this.lowVel * dt;
        if (this.lowMix > 0.001) {
            const blended = add(pos, mul(sub(lowPos, pos), this.lowMix));
            const hit = this.w.sweepSphere(lookW, blended, o.radius, CAM_MASK);
            pos = hit.hit ? add(lookW, mul(sub(blended, lookW), Math.max(0, hit.fraction - 0.003))) : blended;
            pos = this.outsideChild(pos, lookW, heading, dt, false);
            pos = this.clearOfShoulder(pos, lookW, heading);
        }

        // Give a close wall on either side of the near foreground space. Keep
        // the horizontal aim parallel to the approved heading in the open.
        const right = dirOf(heading + 90);
        let wallWant = 0;
        if (distance > 1.1) {
            const forward = mul(dirOf(heading), 0.8);
            for (const sign of [-1, 1]) {
                const side = add(pos, add(forward, mul(right, sign * 1.15)));
                const hit = this.w.sweepSphere(pos, side, o.radius, CAM_MASK);
                if (hit.hit && Math.abs(hit.normal[1]) < 0.55) wallWant -= sign * (1 - hit.fraction) * 0.92;
            }
        }
        wallWant *= 1 - this.lowMix;
        if (first) this.wallOffset = wallWant;
        this.wallVel += (64 * (wallWant - this.wallOffset) - 16 * this.wallVel) * dt;
        this.wallOffset += this.wallVel * dt;
        let pan = 0;
        let recovering = this.wallOffsetLimited;
        let limited = false;
        const offsetStep = 1.05 * dt;
        if (Math.abs(this.wallOffset) > 0.001) {
            const offset = mul(right, this.wallOffset);
            const shift = this.w.sweepSphere(pos, add(pos, offset), o.radius, CAM_MASK | G.THIN);
            const amount = shift.hit ? Math.max(0, shift.fraction - 0.01) : 1;
            // A thin sign may block the whole shoulder for just a few ticks.
            // Accept a tighter physical limit immediately, then ease back across.
            const desiredOffset = this.wallOffset * amount;
            const allowed = Math.abs(desiredOffset);
            const sign = Math.sign(desiredOffset);
            const previous = Math.max(0, this.appliedWallOffset * sign);
            const travel = this.wallOffsetLimited && !first ? Math.min(allowed, previous + offsetStep) : allowed;
            const board = shift.hit && this.w.groupOf(shift.id) === G.THIN;
            recovering ||= board;
            limited = board || travel < allowed;
            const usedOffset = sign * travel;
            const next = add(pos, mul(right, usedOffset));
            if (!this.w.sweepSphere(lookW, next, o.radius, CAM_MASK).hit) {
                pos = next;
                pan = usedOffset;
            }
        }

        this.appliedWallOffset = pan;
        pos = this.openShoulder(pos, lookW, right, heading, pitch0, full, ahead, hard.distance, dt,
            !held && !target.onStairs && !this.fallLedge && Math.abs(this.tilt) < 0.5 && Math.abs(this.lookYaw) < 0.5);
        const freeFollow = !climbing && !held && !target.onStairs && !this.fallLedge &&
            Math.abs(this.tilt) < 0.5 && Math.abs(this.lookYaw) < 0.5;
        const followWall = freeFollow && this.besideOpenWall(lookW);
        const freeShoulder = followWall && this.lowMix < 0.05;
        pos = this.wallShoulder(pos, lookW, right, heading, dt, freeShoulder, ahead);
        pos = this.turnAtCorner(pos, lookW, heading, basePath.distance < 2.55 || ahead < 2.15, followWall, dt);
        if (this.coverPitch !== null && this.coverPitch < 0 && !held && !this.settling) {
            // While the compact view levels out, keep the upper chest inside
            // the same field of view. Release the eye's height with the lens.
            const radius = Math.hypot(pos[0] - lookW[0], pos[2] - lookW[2]);
            const high = target.pos[1] + 0.95 + radius * Math.tan((this.coverPitch + BEAM_LEVEL_SPEED * dt) * DEG);
            const band = 0.16;
            const blend = Math.max(0, band - Math.abs(pos[1] - high));
            const y = Math.max(low[1], Math.min(pos[1], high) - blend * blend / (4 * band));
            if (pos[1] > y + 0.001) {
                const lower = [pos[0], y, pos[2]];
                if (!this.w.sweepSphere(lookW, lower, o.radius, CAM_MASK | G.THIN).hit) pos = lower;
            }
        }
        pos = this.frameBoots(lookW, pos, heading, full, pitch0, target, dt,
            freeFollow && !this.nearFixture && this.lowMix < 0.05 && this.cornerWeight < 0.05);
        pos = this.roundLedge(pos, lookW, heading, right, target.moving,
            held || this.settling || Math.abs(this.lookYaw) > 0.5 || Math.abs(this.tilt) > 0.5, dt);
        const compactGoal = pos;
        pos = this.avoidPost(lookW, pos, dt);
        if (this.pose) {
            // A rapid turn can put the new radial line around a corner. First
            // shorten on the old clear line. The moving focus may rule out that
            // line too, in which case the current swept line is authoritative.
            if (dt > 0 && !held && !this.settling) {
                const previousArm = sub(this.pose.pos, this.previousLook);
                const spin = this.previousMotion.spin * dt * DEG;
                const c = Math.cos(spin), s = Math.sin(spin);
                const carried = add(lookW, [c * previousArm[0] + s * previousArm[2], previousArm[1],
                    c * previousArm[2] - s * previousArm[0]]);
                let delta = sub(pos, carried);
                let speed = pullSpeed;
                if (lowWant > 0.99 && this.lowMix > 0.75) {
                    const distance = len(delta);
                    if (dot(delta, previousArm) < 0)
                        speed = Math.min(pullSpeed, Math.sqrt(2 * 8 * distance));
                    // Translation carries the pivot sideways past the timber.
                    // Keep clearance to move out, but brake the remaining lateral
                    // correction even when it just crosses the arm's radial line.
                    const travel = Math.hypot(lookW[0] - this.previousLook[0], lookW[2] - this.previousLook[2]);
                    // The sideways correction used to switch on once the child
                    // moved at all. It now grows by a few millimetres a tick.
                    const blend = clamp(travel / (0.6 * dt), 0, 1);
                    if (blend > 0) {
                        const direction = norm(sub(carried, lookW));
                        const outward = mul(direction, Math.max(0, dot(delta, direction)));
                        const tangent = sub(delta, outward);
                        const length = len(tangent);
                        const braking = Math.min(1, Math.sqrt(2 * 8 * length) * dt / Math.max(1e-8, length));
                        const want = length * braking;
                        // A smooth approach keeps its own step. A sudden release,
                        // such as clearing the brake post, may grow only 6 mm a tick.
                        const prev = this.lateralStep;
                        const grown = prev == null ? want : (want > prev ? Math.min(want, prev + 0.006) : want);
                        this.lateralStep = grown;
                        const finish = add(outward, length > 1e-6 ? mul(tangent, grown / length) : [0, 0, 0]);
                        const stationary = mul(delta, Math.min(1, speed * dt / Math.max(1e-8, distance)));
                        delta = add(stationary, mul(sub(finish, stationary), blend));
                        pos = add(carried, delta);
                        speed = pullSpeed;
                    } else this.lateralStep = null;
                } else this.lateralStep = null;
                const limit = speed * dt;
                if (len(delta) > limit) {
                    const next = add(carried, mul(delta, limit / len(delta)));
                    const obstruction = this.w.sweepSphere(lookW, next, o.radius, CAM_MASK);
                    if (!obstruction.hit) pos = next;
                    else {
                        // Approach the new radial limit from the last clear eye.
                        // The final sphere sweep also checks the path between them.
                        const safe = add(lookW, mul(sub(next, lookW), Math.max(0, obstruction.fraction - 0.003)));
                        const toward = sub(safe, this.pose.pos);
                        const travel = len(sub(lookW, this.previousLook)) + limit + Math.abs(spin) * len(previousArm);
                        // Under a beam, and while stepping off a ledge, the eye
                        // still has to arrive. The ledge keeps its own 9 m/s
                        // stroke. In the open, and in an alley, the turn's chord
                        // only swings around the child. The pull-in stays at
                        // 4.4 m/s on its own.
                        if (this.fallLedge || this.lowMix > 0.5 || this.pitchExtra < -4) {
                            pos = add(this.pose.pos, mul(toward, Math.min(1, travel / Math.max(0.001, len(toward)))));
                        } else {
                            const arm = sub(this.pose.pos, this.previousLook);
                            const armLen = Math.max(1e-6, len(arm));
                            const inwardDir = mul(arm, -1 / armLen);
                            const inwardAmt = Math.max(0, dot(toward, inwardDir));
                            const around = sub(toward, mul(inwardDir, inwardAmt));
                            const aroundLen = len(around);
                            const chord = Math.abs(spin) * armLen + len(sub(lookW, this.previousLook));
                            const inwardStep = Math.min(inwardAmt, PULL_SPEED * dt);
                            const aroundStep = aroundLen > 1e-6 ? mul(around, Math.min(1, chord / aroundLen)) : around;
                            pos = add(this.pose.pos, add(mul(inwardDir, inwardStep), aroundStep));
                        }
                    }
                }
            }
            pos = this.slideLens(this.pose.pos, pos, lookW, dt);
        } else {
            const thin = this.w.sweepSphere(lookW, pos, o.radius, G.THIN);
            if (thin.hit) pos = add(lookW, mul(sub(pos, lookW), Math.max(0, thin.fraction - 0.005)));
        }
        if (this.pose && dt > 0) {
            if (!held && !this.settling) pos = this.compactOrbitStep(pos, compactGoal, lookW, dt);
            pos = this.sweepEyeStep(pos, lookW, heading, dt, held || this.settling);
            pos = this.outsideChild(pos, lookW, heading, dt);
            pos = this.holdCrown(pos, lookW, target.pos, dt, held);
            pos = this.rescueEye(pos, target.pos);
        } else {
            // A blocked first cast can leave the lens on the pivot, too close
            // for rescueEye to infer a bearing. Start from the heading instead.
            if (first && len(sub(pos, lookW)) < 0.05) pos = this.outsideChild(pos, lookW, heading);
            this.holdCrown(pos, lookW, target.pos, dt, held);
            pos = this.rescueEye(pos, target.pos);
        }
        pos = this.clearLens(pos, lookW, dt);
        // A fresh orbit in open space sets the bearing used for stick
        // travel. At a wall keep easing through the first drag sample.
        const openOrbit = this.pose && this.pose.dist >= full - 0.01 && !target.moving && !target.turning;
        // Touch travel is relative to the displayed bearing. A swipe
        // can start and finish between ticks, leaving a look delta
        // even when the pointer is already up.
        const swipe = target.touchFollow && (input.lookYaw || input.lookPitch);
        const aimed = target.touchFollow && (Math.abs(this.lookYaw) > 0.5 || Math.abs(this.tilt) > 0.5);
        const grab = swipe || (held && !this.dragging && (this.fallAim > 0 || openOrbit));
        this.dragging = held;
        // The easing can finish while the arm is still on the wrong side
        // of a post. Hand back when the actual eye and arm have caught up.
        this.orbitFraming = !touch && !target.fallSpeed && !target.climbing && !target.jumping &&
            !!(held || this.lookYaw || this.tilt || this.settling ||
                (this.pose && this.orbitFraming && (!this.pose.eyeBehind || this.pose.dist <= CAPTION_ARM + 0.01)));
        if (this.pose && dt > 0) {
            // Don't move an explicitly aimed tablet shot to an automatic
            // shoulder. Keep the fall and sight safeguards on a blocked shot.
            const direct = aimed && !target.fallSpeed && !this.holdOutside &&
                (!this.w.hasCameraFaces || !this.sightBlocked(pos, target.pos));
            if (this.orbitFraming && !grab) pos = this.roomForCaption(pos, lookW);
            if (!grab && !direct) pos = this.stayOutsidePit(this.followStep(pos, lookW, target, dt, held || this.settling || aimed), target, dt);
            this.eyeVelocity = grab ? null : mul(sub(pos, this.pose.pos), 1 / dt);
        }
        // Compose from the eye that actually cleared the wall. The radial
        // cast may clear in one tick while the swept eye moves continuously.
        const eyeDistance = len(sub(pos, lookW));
        const wantedPan = pan * clamp(eyeDistance - 2.3, 0, 1);
        // On contact the eye must move, but its aim can finish the shift smoothly.
        if (recovering && !first && !held && !this.settling)
            this.displayPan += clamp(wantedPan - this.displayPan, -offsetStep, offsetStep);
        else this.displayPan = wantedPan;
        this.wallOffsetLimited = limited || Math.abs(this.displayPan - wantedPan) > 0.001;
        // A displaced low eye looks along the child’s heading instead of swivelling toward their belt.
        const compact = this.lowMix * clamp((1.45 - eyeDistance) / 0.65, 0, 1);
        // A nearby wall can push the eye sideways. Keep both shoulders inside a tablet-width shot.
        const lean = clamp(dot(sub(pos, lookW), right), -0.32, 0.32);
        const sightPan = this.displayPan + ((aimed ? lean : 0.25 * lean) - this.displayPan) * compact;
        // Turn the picture toward open ground without a one-frame aim shift.
        const baseLimit = Math.min(1.10, eyeDistance * 0.445);
        // Only a long arm beside a long facade gets the extra shift. A short
        // arm would slide the child out of the picture.
        const openLimit = Math.min(1.35, Math.max(baseLimit, eyeDistance * 0.50));
        const reach = eyeDistance > 2.8 ? (this.openReach || 0) : 0;
        const panLimit = baseLimit + (openLimit - baseLimit) * reach;
        const flank = freeShoulder ? this.flank : 0;
        const shoulderPan = sightPan * (1 - Math.abs(flank)) + panLimit * flank;
        const desiredPan = (1 - this.passing * 0.75) * shoulderPan;
        const frameWall = Math.abs(flank) > 0.001;
        const turnStep = this.pose ? Math.abs(wrapDeg(heading - this.pose.yaw)) * DEG : 0;
        const panStep = 1.08 * dt + Math.min(1.4, eyeDistance) * turnStep;
        if (first || (!frameWall && !this.wasFramingWall) || held) this.flankPan = desiredPan;
        else this.flankPan += clamp(desiredPan - this.flankPan, -panStep, panStep);
        this.wasFramingWall = frameWall || Math.abs(this.flankPan - desiredPan) > 0.001;
        const offset = this.flankPan * (1 - this.cornerWeight);
        const handoff = freeShoulder && this.cornerWeight > 0.001 && Math.abs(this.flank) > 0.6;
        if (!this.pose || held || (!handoff && !this.framingCorner)) this.framePan = offset;
        else this.framePan += clamp(offset - this.framePan, -panStep, panStep);
        this.framingCorner = handoff || Math.abs(this.framePan - offset) > 0.001;
        const fallInfluence = clamp(Math.abs(this.dropOffset) / 0.45, 0, 1);
        // Keep most of the open-side displacement in the aim. The child
        // remains framed while the camera continues to face along the drop.
        const fallPan = fallInfluence > 0 ? dot(sub(pos, lookW), right) * 0.88 * fallInfluence : 0;
        const focus = add(lookW, mul(right, this.framePan + fallPan));
        const horizontal = Math.hypot(pos[0] - focus[0], pos[2] - focus[2]);
        // Hold a visible horizon even when the arm cranes over ground. Under a
        // beam, keeping the view centred on the torso buys room for head and feet.
        // As the arm shortens, compose the torso at the same point on screen.
        // At full extension this is the approved chest aim. Near a wall the
        // lens can stay above level and the child remains in the bottom half.
        const manualAim = held || Math.abs(this.tilt) > 0.01 || Math.abs(this.lookYaw) > 0.01;
        const chest = focus[1] - (manualAim ? 0 : 0.22 * clamp(1 - horizontal / o.distance, 0, 1));
        const torsoPitch = Math.atan2(pos[1] - chest, Math.max(horizontal, 0.001)) / DEG;
        // A wall can stop the arm short of the requested downward angle.
        // The lens can finish the drag within the framing and turn limits.
        const requested = !touch && this.tilt > 0 ? base + this.tilt : pitch0;
        let lensPitch = manualAim ? requested : torsoPitch;
        if (!manualAim && torsoPitch > 20 && !this.pitHold) lensPitch = 20 + 4 * (1 - Math.exp(-(torsoPitch - 20) / 4));
        if (!manualAim && torsoPitch < -5) lensPitch = -5 - 5 * (1 - Math.exp((torsoPitch + 5) / 5));
        if (!manualAim && this.lowMix > 0.001) {
            // Frame the workshop model’s 1.46 m head marker from the swept eye.
            const crown = target.pos[1] + 1.46;
            const crownPitch = Math.atan2(pos[1] - crown, Math.max(horizontal, 0.001)) / DEG;
            const safePitch = crownPitch + Math.atan(Math.tan(o.fov * DEG / 2) * 0.89) / DEG;
            lensPitch = Math.min(lensPitch, safePitch);
        }
        // Ease into a look-up as well as out of it, and never tip the automatic
        // view past the cap. A held mouse look keeps its own 30° range.
        const rawLookUp = !manualAim && lensPitch < -5;
        if (!manualAim) lensPitch = Math.max(lensPitch, -LOOK_UP_CAP);
        if (!manualAim && (this.lowMix > 0.001 || this.coverPitch !== null || rawLookUp)) {
            const desired = lensPitch;
            const previous = this.coverPitch ?? (this.pose ? -this.pose.pitch : desired);
            if (dt > 0 && this.pose) {
                const coverRate = this.pitHold ? SHARED : BEAM_LEVEL_SPEED;
                lensPitch = clamp(lensPitch, previous - coverRate * dt, previous + coverRate * dt);
            }
            lensPitch = Math.max(lensPitch, -LOOK_UP_CAP);
            const catchingUp = Math.abs(lensPitch - desired) > 0.01;
            this.coverPitch = this.lowMix > 0.001 || catchingUp ? lensPitch : null;
        } else this.coverPitch = null;
        if (!manualAim && this.cornerWeight > 0.002) {
            // Retain the lower legs inside the bottom 89% as the rear wall
            // forces the lens above its ordinary height.
            const solePitch = Math.atan2(pos[1] - target.pos[1], Math.max(0.01, horizontal)) / DEG;
            const lowerField = Math.atan(0.78 * Math.tan(o.fov * DEG / 2)) / DEG;
            lensPitch += Math.max(0, solePitch - lowerField - lensPitch) * clamp(this.cornerWeight / 0.12, 0, 1);
        }
        if (!manualAim && this.bootPitch > 0)
            lensPitch += (torsoPitch - lensPitch) * clamp(this.bootPitch / 12, 0, 1);
        // The roof fit is a hard on/off. On the grounded brake it steps the aim
        // 1.24° in one frame when it engages and again when it lets go, and that
        // pair is the picture reversal. Spread only that short toggle. A longer
        // look, and any pitch that is already moving for another reason, stays
        // on the old path. 0.03° a frame was still dropping at the end of the clip.
        let roofWant = 0;
        if (!manualAim && this.raisedCover) {
            const arm = sub(pos, target.pos);
            const crownFlat = Math.max(0.001, Math.hypot(arm[0], arm[2]));
            const crownAngle = Math.atan2(target.pos[1] + 1.46 - pos[1], crownFlat) / DEG;
            const half = Math.tan(o.fov * DEG / 2);
            const fitted = Math.atan(0.84 * half) / DEG - crownAngle - (this.fallAim || 0);
            roofWant = Math.max(0, lensPitch - fitted);
        }
        if (manualAim || !this.pose || !(dt > 0)) {
            this.roofPull = manualAim ? 0 : roofWant;
            this.roofFrom = this.roofTarget = this.roofPull;
            this.roofT = 1;
            this.roofDur = 1;
            this.roofWas = !manualAim && !!this.raisedCover;
        } else {
            const covered = !!this.raisedCover;
            const gap = roofWant - this.roofPull;
            // The grounded brake steps 1.24° on a 0.68 m arm. The same fit on the
            // garden's longer arm steers the eye, so the glide stays at this length.
            const brakeArm = eyeDistance > 0.55 && eyeDistance < 0.85;
            if (covered !== this.roofWas && brakeArm && Math.abs(gap) > 0.8 && Math.abs(gap) < 1.5) {
                this.roofFrom = this.roofPull;
                this.roofTarget = roofWant;
                this.roofT = 0;
                // 1.24° takes about 0.165 s, so a release at 1.07 s is done before 1.26 s.
                this.roofDur = Math.min(0.17, Math.max(Math.abs(gap) / 7.5, 0.10));
            }
            this.roofWas = covered;
            if (this.roofT < this.roofDur && Math.abs(roofWant - this.roofTarget) <= 0.2) {
                this.roofT += dt;
                const u = Math.min(1, this.roofT / Math.max(this.roofDur, 1e-4));
                const s = u * u * (3 - 2 * u);
                this.roofPull = this.roofFrom + (this.roofTarget - this.roofFrom) * s;
            } else {
                this.roofPull = roofWant;
                this.roofFrom = this.roofTarget = roofWant;
                this.roofT = this.roofDur;
            }
        }
        lensPitch -= this.roofPull;
        // Rising over a rack looks too high once the soft cap holds the lens
        // near 24°. The corner weight is 0 there, so bring the knees back
        // without spending the crown.
        if (!manualAim && !this.raisedCover && this.pitchExtra > 0.5 && this.cornerWeight <= 0.002) {
            // Measure to the child, not to the shifted aim. A wall can move the
            // aim aside, and that longer line made this guard think the knees
            // were already in the picture.
            const childFlat = Math.max(0.01, Math.hypot(pos[0] - target.pos[0], pos[2] - target.pos[2]));
            const solePitch = Math.atan2(pos[1] - target.pos[1], childFlat) / DEG;
            const lowerField = Math.atan(0.78 * Math.tan(o.fov * DEG / 2)) / DEG;
            const weight = clamp((this.pitchExtra - 0.5) / 1.5, 0, 1);
            const want = lensPitch + Math.max(0, solePitch - lowerField - lensPitch) * weight;
            const crownPitch = Math.atan2(pos[1] - (target.pos[1] + 1.46), childFlat) / DEG;
            const maxDown = crownPitch + Math.atan(0.84 * Math.tan(o.fov * DEG / 2)) / DEG;
            const room = Math.max(lensPitch, maxDown);
            lensPitch = Math.min(Math.max(lensPitch, want), room);
        }
        // Boot framing can be computed at an unobstructed goal on
        // the opposite side of a corner. Refit at the actual eye first.
        if (!manualAim && !this.fallLedge && !this.pitHold && eyeDistance < 2.3 && this.lowMix < 0.05) {
            const top = Math.atan2(pos[1] - target.pos[1] - 1.46, Math.max(0.01, this.bodyFlat(pos, target.pos)));
            const bottom = Math.atan2(pos[1] - target.pos[1], Math.max(0.01, this.bodyFlat(pos, target.pos)));
            const field = Math.atan(0.82 * Math.tan(o.fov * DEG / 2));
            lensPitch = Math.min(lensPitch, Math.max(top + field, bottom - field) / DEG);
        }
        if (this.orbitFraming) lensPitch = this.orbitPitch(pos, focus, target.pos, lensPitch);
        // The corner and boot additions sit after the look-up ease. Run the
        // finished pitch through the same 96°/s limit, both ways.
        if (!manualAim && this.pose && dt > 0) {
            const previous = -this.pose.pitch - (this.fallAim || 0);
            const pitchRate = this.pitHold ? SHARED : BEAM_LEVEL_SPEED;
            lensPitch = clamp(lensPitch, previous - pitchRate * dt, previous + pitchRate * dt);
        }
        if (!manualAim) lensPitch = Math.max(lensPitch, -LOOK_UP_CAP);
        const lensLook = Math.abs(torsoPitch - lensPitch) < 1e-8 ?
            [focus[0], chest, focus[2]] : [focus[0], pos[1] - horizontal * Math.tan(lensPitch * DEG), focus[2]];
        const manual = held || Math.abs(this.tilt) >= 0.5 || Math.abs(this.lookYaw) >= 0.5;
        const tightFall = this.fallLedge && target.fallSpeed > 1.25 && distance < 0.97 * full;
        const aim = this.fallLook(dt, pos, lensLook, target.pos[1] + o.look, tightFall, manual);
        const desiredLook = manual ? aim : this.keepHead(pos, aim, target.pos);
        const framed = !grab && !aimed && this.pose && dt > 0 ? this.turnLens(pos, desiredLook, dt) : desiredLook;
        const forward = norm(sub(framed, pos));
        const actualPitch = Math.asin(clamp(forward[1], -1, 1)) / DEG;
        this.previousLook = lookW;
        // settling tracks the input spring. A wall can keep the actual eye
        // on the wrong side long after that spring has finished.
        const toChild = sub(target.pos, pos);
        const eyeBehind = Math.hypot(toChild[0], toChild[2]) > 0.01 &&
            Math.abs(angleBetween(target.yaw, headingOf(toChild[0], toChild[2]))) <= 5;
        this.pose = { pos, look: framed, up: [0, 1, 0], fov: o.fov, yaw: heading, pitch: manual ? actualPitch : Math.min(LOOK_UP_CAP, actualPitch),
            dist: eyeDistance, full, tilt: this.tilt, lookYaw: this.lookYaw, settling: this.settling, baseVel: this.baseVel,
            ...(!touch && { eyeBehind }),
            behind: wrapDeg(this.baseYaw + this.lastHeading), dt, frame: this.frames };
        return this.pose;
    }
}
