import { Mover } from '../actors/tassel/core/mover.ts';
import { floatPose } from '../actors/tassel/core/body.ts';
import { TailMotion, chainFrames } from '../actors/tassel/core/tail.ts';
import {
    STEP, add, clamp, dirOf, distance, distanceH, dot, filter, headingOf, length, lengthH,
    lerp3, mul, qConj, qMul, qRot, qYawPitchRoll, sub, unit, unitH, wrapDeg,
} from './math.mjs';
import { PoseHistory } from './history.mjs';
import { tasselOptions } from './settings.mjs';
import { validateChild, validateNextPlace } from './types.mjs';
import { assertWorld, sphereClear } from './world.mjs';

function facePoint(child, settings) {
    return add(child.pos, [0, settings.childHeight, 0]);
}

function pushOutside(point, centre, radius) {
    const d = sub(point, centre), length = lengthH(d);
    if (length >= radius) return point;
    const away = length > 1e-8 ? unitH(d) : [1, 0, 0];
    return [centre[0] + away[0] * radius, point[1], centre[2] + away[2] * radius];
}

export class TasselFlight {
    constructor(options) {
        this.world = assertWorld(options.world);
        this.settings = tasselOptions(options.settings);
        this.rig = options.rig ?? null;
        this.tailMotion = this.rig ? new TailMotion(this.rig) : null;
        this.history = new PoseHistory(this.world);
        const start = options.position ?? [0, 0, 0];
        this.hasStart = options.position !== undefined;
        this.mover = new Mover(start, { followS: this.settings.followS, maxSpeedMps: this.settings.maxSpeed });
        /** @type {import('../actors/tassel/core/vec').V3} */
        this.position = [start[0], start[1], start[2]];
        /** @type {import('../actors/tassel/core/vec').V3} */
        this.velocity = [0, 0, 0];
        this.yaw = options.yaw ?? 0;
        this.bank = 0;
        this.pitch = 0;
        this.filteredHeight = start[1] - this.settings.childHeight - this.settings.hoverAboveHead;
        this.lastGroundHeight = this.filteredHeight;
        this.jumpBase = null;
        this.now = null;
        this.guide = 'follow';
        this.hasLed = false;
        this.nextId = null;
        this.towardSince = null;
        this.wrongSince = null;
        this.stillSince = null;
        this.stillAnchor = null;
        this.side = this.settings.initialSide === -1 ? -1 : 1;
        this.blockedSideSince = null;
        this.errand = null;
        this.lookTarget = null;
        this.tailPoint = null;
        this.avoidance = null;
        this.perch = null;
        this.cameraHistory = [];
        this.followStartedAt = null;
        this.lastOutput = null;
    }

    initialise(child) {
        this.history.push(child);
        this.filteredHeight = child.pos[1];
        this.lastGroundHeight = child.pos[1];
        this.now = child.t;
        if (!this.hasStart) {
            // Until the first pose there is no flight path to sweep. Try both
            // shoulders locally, then move the search above an obstruction.
            let target = this.hoverSpot(child, child, {});
            if (!sphereClear(this.world, target, this.settings.radius)) {
                this.side *= -1;
                target = this.hoverSpot(child, child, {});
                if (!sphereClear(this.world, target, this.settings.radius)) {
                    this.position = facePoint(child, this.settings);
                    target = this.flightTarget(add(target, [0, this.settings.avoidanceLift, 0]));
                }
            }
            this.position = target;
            this.mover.position = target.slice();
            this.mover.target = target.slice();
            this.filteredHeight = child.pos[1];
        }
        this.now = child.t;
    }

    get hasStart() {
        return this._hasStart;
    }

    set hasStart(value) {
        this._hasStart = value;
    }

    showTheWay(point) {
        const offset = distance(this.position, point) > 1e-8 ? mul(unit(sub(this.position, point)), this.settings.errandStandOff) : [0, this.settings.errandStandOff, 0];
        this.errand = { kind: 'showTheWay', target: add(point, offset), since: this.now ?? 0, holdSince: null, reached: false };
        this.lookTarget = point.slice();
        this.setTailPoint(point);
    }

    dartToward(point, metres = this.settings.errandStandOff) {
        const direction = unit(sub(point, this.position));
        this.errand = { kind: 'dartToward', target: add(this.position, mul(direction, metres)), since: this.now ?? 0, holdSince: null, reached: false };
        this.setTailPoint(null);
    }

    pointTail(point) {
        this.setTailPoint(point);
    }

    lookAt(point) {
        this.lookTarget = point ? point.slice() : null;
    }

    clearErrand() {
        this.errand = null;
        this.lookTarget = null;
        this.setTailPoint(null);
    }

    setTailPoint(point) {
        const changed = (this.tailPoint === null) !== (point === null) || (point && this.tailPoint && distance(point, this.tailPoint) > 1e-8);
        this.tailPoint = point ? point.slice() : null;
        if (!this.tailMotion || !changed) return;
        if (point) this.tailMotion.point();
        else this.tailMotion.release();
    }

    cameraAt(delayS) {
        if (!this.cameraHistory.length) return null;
        const target = this.now - delayS;
        let chosen = this.cameraHistory[0];
        for (const sample of this.cameraHistory) {
            if (sample.t > target) break;
            chosen = sample;
        }
        return chosen.pos;
    }

    hoverSpot(child, delayed, context) {
        const settings = this.settings;
        if (context.occupiedSide !== undefined) this.side = context.occupiedSide >= 0 ? -1 : 1;
        const sideDirection = dirOf(delayed.yaw - 90);
        const cameraDirection = context.camera?.pos ? unitH(sub(context.camera.pos, delayed.pos)) : mul(dirOf(delayed.yaw), -1);
        const point = add(delayed.pos, add(mul(sideDirection, settings.hoverSide * this.side), mul(cameraDirection, settings.hoverTowardCamera)));
        return [point[0], this.filteredHeight + settings.childHeight + settings.hoverAboveHead, point[2]];
    }

    updateHeight(child, delayed, dt) {
        const settings = this.settings;
        if (child.grounded && !child.jumping) this.lastGroundHeight = child.pos[1];
        if ((child.jumping || delayed.jumping) && this.jumpBase === null) this.jumpBase = this.lastGroundHeight;
        let wanted = delayed.pos[1];
        if (this.jumpBase !== null && (child.jumping || delayed.jumping)) {
            wanted = this.jumpBase + Math.max(0, delayed.pos[1] - this.jumpBase) * settings.jumpHeightShare;
        } else if (!child.jumping && !delayed.jumping) this.jumpBase = null;
        this.filteredHeight = filter(this.filteredHeight, wanted, this.settling ? settings.stopHeightFilterS : settings.heightFilterS, dt);
    }

    updateGuide(child, nextPlace, dt) {
        const settings = this.settings;
        const speed = lengthH(child.vel);
        const still = speed <= 0.05;
        if (still) {
            if (this.stillSince === null) { this.stillSince = this.now; this.stillAnchor = child.pos.slice(); }
        } else {
            this.stillSince = null;
        }
        if (!nextPlace) {
            this.guide = 'follow';
            this.towardSince = this.wrongSince = null;
            return;
        }
        if (nextPlace.id !== this.nextId) {
            this.nextId = nextPlace.id;
            this.guide = 'follow';
            this.towardSince = this.wrongSince = null;
        }
        const toGoal = unitH(sub(nextPlace.pos, child.pos));
        const movement = speed > 0.05 ? unitH(child.vel) : dirOf(child.yaw);
        const angle = Math.acos(clamp(dot(movement, toGoal), -1, 1)) * 180 / Math.PI;
        if (speed > 0.05 && angle <= settings.leadEngageDeg) {
            if (this.towardSince === null) this.towardSince = this.now;
            this.wrongSince = null;
        } else {
            this.towardSince = null;
        }
        if (this.guide === 'lead' && speed > 0.05 && angle >= settings.leadAbandonDeg) {
            if (this.wrongSince === null) this.wrongSince = this.now;
        } else if (angle < settings.leadAbandonDeg) this.wrongSince = null;
        const towardReady = this.towardSince !== null && this.now - this.towardSince >= settings.leadStartS;
        const stillReady = this.hasLed && still && this.now - this.stillSince >= settings.idleBeforeLeadS;
        if (this.guide !== 'lead' && (towardReady || stillReady)) this.guide = 'lead';
        if (this.guide === 'lead' && this.wrongSince !== null && this.now - this.wrongSince >= settings.leadWrongWayS) this.guide = 'return';
        if (this.guide === 'return' && (towardReady || stillReady)) this.guide = 'lead';
        if (this.guide === 'lead') this.hasLed = true;
    }

    leadSpot(child, nextPlace) {
        const settings = this.settings;
        if (lengthH(child.vel) <= 0.05) {
            this.leadHold ??= this.position.slice();
            return this.leadHold.slice();
        }
        this.leadHold = null;
        const delta = sub(nextPlace.pos, child.pos);
        const remaining = lengthH(delta);
        // Guide the next stretch of the walk. A distant destination can be
        // behind several obstacles and on an entirely different elevation.
        const point = remaining <= settings.leadDistance
            ? nextPlace.pos
            : add(child.pos, mul(unitH(delta), settings.leadDistance));
        const ground = this.world.groundAt(point[0], point[2], point[1]);
        const y = remaining <= settings.leadDistance
            ? nextPlace.pos[1] + settings.childHeight + settings.hoverAboveHead
            : Math.max(this.filteredHeight + settings.childHeight + settings.hoverAboveHead, (ground?.y ?? child.pos[1]) + settings.leadGroundClearance);
        return [point[0], y, point[2]];
    }

    choosePerch(child, context) {
        const settings = this.settings;
        if (!settings.perchEnabled) return null;
        if (this.guide === 'lead' || this.errand) return null;
        if (this.stillAnchor && distanceH(child.pos, this.stillAnchor) > settings.perchTakeoffMove) {
            this.perch = null;
            return null;
        }
        if (this.perch) return this.perch;
        if (this.stillSince === null || this.now - this.stillSince < settings.perchAfterS) return null;
        let best = null, bestDistance = Infinity;
        for (const perch of context.perches ?? []) {
            const d = distance(child.pos, perch.pos);
            if (d < bestDistance && sphereClear(this.world, perch.pos, settings.radius)) { best = perch; bestDistance = d; }
        }
        this.perch = best;
        return best;
    }

    sanitise(point, child, context) {
        const settings = this.settings;
        let out = point.slice();
        // Ground queries include headroom for stepping. An overhead beam
        // must not pull a flying body upward into the underside of the beam.
        let ground = this.world.groundAt(out[0], out[2], out[1]);
        if (ground && ground.y > out[1]) {
            const below = this.world.ray(out, add(out, [0, -settings.groundClearance, 0]));
            ground = below.hit && below.point ? { y: below.point[1] } : null;
        }
        out[1] = Math.max(out[1], (ground?.y ?? child.pos[1]) + settings.groundClearance);
        const face = facePoint(child, settings);
        if (out[1] >= face[1] - settings.faceBelowHead && out[1] <= face[1] + settings.faceAboveHead) out = pushOutside(out, face, settings.faceRadius);
        for (const workPoint of context.work?.mustSee ?? []) {
            if (distance(out, workPoint) < settings.workPointClearance) {
                const away = unit(sub(out, workPoint));
                out = add(workPoint, mul(away, settings.workPointClearance));
            }
        }
        if (context.camera?.pos) {
            const d = distance(out, context.camera.pos);
            if (d < settings.cameraMinDistance) out = add(context.camera.pos, mul(unit(sub(out, context.camera.pos)), settings.cameraMinDistance));
        }
        return out;
    }

    flightTarget(desired) {
        const settings = this.settings;
        if (!this.world.sweepSphere(this.position, desired, settings.radius).hit) {
            this.avoidance = null;
            return desired;
        }
        if (this.avoidance && this.now <= this.avoidance.until && distance(this.position, this.avoidance.point) > settings.avoidanceReach) {
            if (!this.world.sweepSphere(this.position, this.avoidance.point, settings.radius).hit) return this.avoidance.point;
        }
        const toDesired = sub(desired, this.position);
        const side = unitH([-toDesired[2], 0, toDesired[0]]);
        const leading = this.guide === 'lead';
        const sideDistance = settings.avoidanceSide * (leading ? 3 : 1);
        const forward = [this.position[0], desired[1], desired[2]];
        const first = this.side * sideDistance;
        const candidates = leading ? [
            add(this.position, mul(side, first)),
            add(desired, mul(side, first)),
            add(this.position, mul(side, -first)),
            add(desired, mul(side, -first)),
            forward,
        ] : [
            add(this.position, mul(side, sideDistance)),
            add(this.position, mul(side, -sideDistance)),
            add(desired, mul(side, sideDistance)),
            add(desired, mul(side, -sideDistance)),
            forward,
        ];
        if (!leading) candidates.unshift(add(desired, [0, settings.avoidanceLift, 0]), add(this.position, [0, settings.avoidanceLift, 0]));
        let best = null, score = Infinity;
        for (const candidate of candidates) {
            const safe = this.sanitise(candidate, { pos: [this.position[0], this.filteredHeight, this.position[2]], yaw: 0 }, {});
            if (this.world.sweepSphere(this.position, safe, settings.radius).hit || !sphereClear(this.world, safe, settings.radius)) continue;
            if (leading) { best = safe; break; }
            const cost = distance(safe, desired) + (safe[1] > desired[1] ? -1 : 0);
            if (cost < score) { best = safe; score = cost; }
        }
        this.avoidance = best ? { point: best, until: this.now + settings.avoidanceHoldS } : null;
        return best ?? this.position.slice();
    }

    move(dt, child, context) {
        if (dt <= 0) return;
        const settings = this.settings;
        const from = /** @type {import('../actors/tassel/core/vec').V3} */ ([this.position[0], this.position[1], this.position[2]]);
        const wanted = this.mover.step(dt);
        let to = /** @type {import('../actors/tassel/core/vec').V3} */ ([wanted[0], wanted[1], wanted[2]]);
        let hit = this.world.sweepSphere(from, to, settings.radius);
        if (hit.hit) {
            const d = sub(to, from), travel = length(d);
            const fraction = travel > 1e-9 ? clamp(hit.fraction - settings.collisionSkin / travel, 0, 1) : 0;
            to = add(from, mul(d, fraction));
            if (hit.normal) {
                const remainder = sub(wanted, to);
                const slide = sub(remainder, mul(hit.normal, dot(remainder, hit.normal)));
                const slid = add(to, slide);
                if (!this.world.sweepSphere(to, slid, settings.radius).hit) to = slid;
            }
        }
        to = this.sanitise(to, child, context);
        // The streamed tail needs time to swing behind a new heading.
        // Ease through the turn at steering speed while it is still ahead.
        const tail = this.tailMotion && !this.tailPoint && this.lastOutput?.tail.tip;
        const turning = tail && dot(unitH(sub(tail, from)), sub(to, from)) > 0;
        const allowedTravel = (turning ? settings.lookBackSpeed * 1.25 : settings.maxSpeed) * dt;
        if (distance(from, to) > allowedTravel) to = add(from, mul(unit(sub(to, from)), allowedTravel));
        if (this.world.sweepSphere(from, to, settings.radius).hit || !sphereClear(this.world, to, settings.radius)) to = from;
        this.position = to;
        this.velocity = mul(sub(to, from), 1 / dt);
        const speed = length(this.velocity);
        if (speed > settings.maxSpeed) this.velocity = mul(this.velocity, settings.maxSpeed / speed);
        this.mover.position = [to[0], to[1], to[2]];
        this.mover.velocity = [this.velocity[0], this.velocity[1], this.velocity[2]];
    }

    orient(child, target, dt) {
        const settings = this.settings;
        const speed = length(this.velocity);
        let look = this.lookTarget;
        if (!look && (this.guide === 'lead' || this.guide === 'return') && speed < settings.lookBackSpeed) look = facePoint(child, settings);
        if (!look && speed <= settings.lookBackSpeed) look = facePoint(child, settings);
        const desiredYaw = speed > settings.lookBackSpeed && !this.lookTarget
            ? headingOf(this.velocity[0], this.velocity[2])
            : look ? headingOf(look[0] - this.position[0], look[2] - this.position[2]) : this.yaw;
        const difference = wrapDeg(desiredYaw - this.yaw);
        const eased = difference * (1 - Math.exp(-dt / settings.turnFilterS));
        this.yaw = wrapDeg(this.yaw + clamp(eased, -settings.turnRateDeg * dt, settings.turnRateDeg * dt));
        const acceleration = dt > 0 ? mul(sub(this.velocity, this.previousVelocity ?? [0, 0, 0]), 1 / dt) : [0, 0, 0];
        const right = dirOf(this.yaw + 90), forward = dirOf(this.yaw);
        const lateral = dot(acceleration, right);
        const bankTarget = clamp(lateral * settings.bankPerAcceleration, -settings.bankMaxDeg, settings.bankMaxDeg);
        const pitchTarget = clamp(Math.max(0, dot(acceleration, forward)) * settings.pitchPerAcceleration + speed * settings.pitchPerSpeed, 0, settings.pitchMaxDeg);
        this.bank = filter(this.bank, bankTarget, settings.bankFilterS, dt);
        // A strong reversal can outrun the roll filter. Level the old lean
        // before easing into the opposite turn, independently of the yaw rate.
        if (Math.abs(lateral) > 3 && this.bank * lateral < 0) this.bank = 0;
        this.pitch = filter(this.pitch, pitchTarget, settings.pitchFilterS, dt);
        this.previousVelocity = this.velocity.slice();
    }

    updateTail(dt, wind) {
        const settings = this.settings;
        const float = floatPose(this.now, {
            bobM: settings.floatBobM, bobS: settings.floatBobS,
            rollDeg: settings.floatRollDeg, rollS: settings.floatRollS,
            pitchDeg: settings.floatPitchDeg, pitchS: settings.floatPitchS, pitchPhaseRad: settings.floatPitchPhaseRad,
        });
        const rootRotation = qYawPitchRoll(this.yaw, this.pitch, this.bank);
        const bodyRotation = qMul(rootRotation, float.r);
        const airWorld = sub(wind, this.velocity);
        const airBody = qRot(qConj(bodyRotation), airWorld);
        if (!this.tailMotion) {
            return { float, rotations: null, airWorld, airBody, tip: add(this.position, mul(unit(airWorld), settings.tailLength)), mode: this.tailPoint ? 'held' : 'stream' };
        }
        let goalBody = null;
        if (this.tailPoint) goalBody = qRot(qConj(bodyRotation), unit(sub(this.tailPoint, this.position)));
        const frame = this.tailMotion.step(dt, airBody, goalBody);
        const points = chainFrames(this.rig, frame.rots).points;
        const localTip = points.at(-1);
        const tip = add(this.position, qRot(rootRotation, add(float.t, qRot(float.r, localTip))));
        return { float, rotations: frame.rots, airWorld, airBody, tip, mode: frame.mode, frame };
    }

    step(child, nextPlace = null, context = {}) {
        validateChild(child);
        validateNextPlace(nextPlace);
        if (this.now === null) this.initialise(child);
        const dt = this.now === child.t ? 0 : child.t - this.now;
        if (dt !== 0 && Math.abs(dt - STEP) > 1e-7) throw new Error(`TasselFlight.step needs a fixed ${STEP} s step`);
        this.now = child.t;
        this.history.push(child);
        this.cameraHistory.push({ t: child.t, pos: context.camera?.pos?.slice() ?? null });
        if (this.cameraHistory.length > 240) this.cameraHistory.shift();
        const delayed = this.history.at(this.settings.reactionS + (child.jumping ? this.settings.jumpDelayS : 0));
        const settling = this.settling = lengthH(delayed.vel) <= 0.05;
        // Leave a beat at walking pace but close up at a run to stay in view.
        const run = clamp(2 * lengthH(delayed.vel) / this.settings.referenceRunSpeed - 1, 0, 1);
        const followS = this.settings.followS + (this.settings.runFollowS - this.settings.followS) * run;
        this.mover.params = { ...this.mover.params, followS: settling ? this.settings.stopFollowS : (child.onStairs || delayed.onStairs) ? 0.7 : followS };
        this.updateHeight(child, delayed, dt);
        this.updateGuide(child, nextPlace, dt);
        if (this.guide === 'lead' && !settling) this.mover.params = { ...this.mover.params, followS: 0.6 };
        const delayedCamera = this.cameraAt(this.settings.reactionS);
        const hover = this.hoverSpot(child, delayed, { ...context, camera: delayedCamera ? { pos: delayedCamera } : null });
        if (this.guide === 'return' && distance(this.position, hover) <= this.settings.returnReach) this.guide = 'follow';
        const perch = this.choosePerch(child, context);
        let target = this.guide === 'lead' && nextPlace ? this.leadSpot(delayed, nextPlace) : hover;
        if (this.guide === 'follow') target = add(hover, mul(delayed.vel, this.settings.followVelocityLeadS));
        if (this.guide === 'return') target = add(hover, mul(child.vel, this.settings.returnCatchupS));
        let state = this.guide === 'return' ? 'return' : this.guide;
        if (perch) { target = perch.pos; state = distance(this.position, perch.pos) <= this.settings.perchReach ? 'perch' : 'follow'; }
        if (this.errand) {
            target = this.errand.target;
            state = this.errand.kind;
            const reached = distance(this.position, target) <= this.settings.errandReach;
            if (reached) {
                this.errand.reached = true;
                if (this.errand.holdSince === null) this.errand.holdSince = this.now;
            }
            if ((this.errand.holdSince !== null && this.now - this.errand.holdSince >= this.settings.errandHoldS) || this.now - this.errand.since > this.settings.errandMaxS) {
                this.clearErrand();
                target = this.guide === 'lead' && nextPlace ? this.leadSpot(delayed, nextPlace) : hover;
                state = this.guide;
            }
        }
        if (this.guide === 'follow') {
            const moving = lengthH(child.vel) > 0.05;
            if (moving && !this.childWasMoving) this.followStartedAt = this.now;
            this.childWasMoving = moving;
        }
        // A wall can bring the lens inside the usual trailing distance. Ease toward
        // the current shoulder as the camera closes from 2.8 to 2.2 metres.
        if (state === 'follow' && !perch && child.grounded && context.camera?.pos) {
            const close = clamp((2.8 - distanceH(child.pos, context.camera.pos)) / 0.6, 0, 1);
            if (close > 0) {
                const shoulder = add(child.pos, mul(dirOf(child.yaw - 90), this.settings.hoverSide * this.side));
                shoulder[1] += this.settings.childHeight * 0.8;
                target = lerp3(target, shoulder, close);
                this.mover.params.followS += close * (this.settings.stopFollowS - this.mover.params.followS);
            }
        }
        target = this.sanitise(target, child, context);
        const reacting = this.guide === 'follow' && this.followStartedAt !== null && this.now - this.followStartedAt < this.settings.reactionS;
        this.mover.target = reacting ? this.position.slice() : this.flightTarget(target);
        this.move(dt, child, context);
        this.orient(child, target, dt);
        const tail = this.updateTail(dt, context.wind ?? [0, 0, 0]);
        const output = {
            pos: this.position.slice(), yaw: this.yaw, speed: length(this.velocity), vel: this.velocity.slice(),
            state, clip: this.tailPoint ? 'point' : state === 'lead' && length(this.velocity) < this.settings.lookBackSpeed ? 'look_left_right' : 'idle',
            bank: this.bank, pitch: this.pitch,
            float: { bob: tail.float.t[1], rotation: tail.float.r },
            tail: { rotations: tail.rotations, tip: tail.tip, airWorld: tail.airWorld, airBody: tail.airBody, mode: tail.mode },
            lookAt: this.lookTarget?.slice() ?? ((this.guide === 'lead' || length(this.velocity) <= this.settings.lookBackSpeed) ? facePoint(child, this.settings) : null),
            pointTail: this.tailPoint?.slice() ?? null,
            target: target.slice(), hover: hover.slice(), guide: this.guide,
            errand: this.errand ? { kind: this.errand.kind, target: this.errand.target.slice(), reached: this.errand.reached } : null,
            perched: state === 'perch', perchId: perch?.id ?? null,
        };
        this.lastOutput = output;
        return output;
    }
}
