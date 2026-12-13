import {
    STEP, add, angleDelta, clamp, DEG, dirOf, distance, distanceH, dot, headingOf, lengthH,
    lerp3, moveAngle, mul, seeded, spring, sub, toLocal, toWorld, unitH, wrapDeg,
} from './math.mjs';
import { clearLeg, followState, terrainStep, terrainWaypoint } from './follow-path.mjs';
import { fitFlock } from './footprints.mjs';
import { ChildTrail, PoseHistory, sampleSpeed } from './history.mjs';
import { gearlingOptions, GEARLING_TYPES, MAX_GEARLINGS } from './settings.mjs';
import { validateChild } from './types.mjs';
import { assertWorld, sphereClear, walkableGround } from './world.mjs';
import { findRejoinSpot, visibilityOf } from './visibility.mjs';
import { Controller } from '../../engine-tests/movement/src/controller.mjs';
import { NavGrid } from '../../engine-tests/movement/src/nav.mjs';

function slotsFor(count) {
    const out = [];
    const inner = Math.min(count, 5);
    // In a single row of four the long tractor and boat need the two
    // outside lanes to clear the benches. Keep the same four angles.
    const angles = count === 1 ? [-35] : count === 2 ? [-42, 42]
        : count === 4 ? [20, -20, 60, -60]
        : Array.from({ length: inner }, (_, i) => -60 + 120 * i / Math.max(1, inner - 1));
    for (let i = 0; i < count; i++) out.push({ angle: angles[i % angles.length], radiusFactor: i >= 5 ? 1 : 0 });
    // Leave the long boat between two smaller neighbors. The tractor and
    // flyer start in the second row without changing the follower roster.
    if (count === MAX_GEARLINGS) {
        [out[2], out[7]] = [out[7], out[2]];
        [out[4], out[9]] = [out[9], out[4]];
    }
    return out;
}

function rotateH(v, degrees) {
    const c = Math.cos(degrees * DEG), s = Math.sin(degrees * DEG);
    return [v[0] * c + v[2] * s, 0, -v[0] * s + v[2] * c];
}

function arcPoint(slot, child, settings) {
    const direction = dirOf(child.yaw + 180 + slot.angle);
    const radius = settings.followRadius + slot.radiusFactor * settings.outerArcExtra;
    return add(child.pos, mul(direction, radius));
}

function groundPoint(world, point, aroundY, settings) {
    const ground = walkableGround(world, point[0], point[2], aroundY, settings.maxSlopeDeg);
    if (!ground || ground.y < aroundY - settings.maxDrop || ground.y > aroundY + settings.maxStep) return null;
    return { pos: [point[0], ground.y, point[2]], ground };
}

function bodyClear(world, point, settings) {
    return sphereClear(world, point, settings.capsuleRadius);
}

function followPoint(world, slot, child, settings, alternatives = false) {
    const radius = settings.followRadius + slot.radiusFactor * settings.outerArcExtra;
    const groundBelow = child.grounded ? null : world.groundAt(child.pos[0], child.pos[2], child.pos[1]);
    const referenceY = groundBelow?.y ?? child.pos[1];
    const out = [];
    const scan = (angles) => {
        for (const angle of angles) {
            for (const extra of [0, 0.35, -0.25]) {
                const direction = dirOf(child.yaw + 180 + slot.angle + angle);
                const point = add(child.pos, mul(direction, Math.max(0.8, radius + extra)));
                const grounded = groundPoint(world, point, referenceY, settings);
                if (grounded && bodyClear(world, [point[0], grounded.ground.y + settings.capsuleHeight / 2, point[2]], settings)) {
                    if (!alternatives) return grounded.pos;
                    out.push(grounded.pos);
                }
            }
        }
        return null;
    };
    return scan([0, 15, -15, 30, -30, 45, -45, 60, -60])
        ?? (sampleSpeed(child) <= 0.1 ? scan([90, -90, 120, -120, 180]) : null)
        ?? (alternatives ? out : null);
}

function sweepCapsule(world, from, to, settings, lift = 0) {
    const h = settings.capsuleHeight;
    const offset = Array.isArray(lift) ? lift : [0, lift, 0];
    const a = add(add(from, [0, h / 2 + settings.collisionSkin, 0]), offset);
    const b = add(add(to, [0, h / 2 + settings.collisionSkin, 0]), offset);
    return world.sweepCapsule(a, b, settings.capsuleRadius, h);
}

export function directMove(world, from, to, settings, stepAllow = 0, liftHint = 0) {
    const remaining = distanceH(from, to);
    if (remaining > settings.skillProbeDistance) {
        const direction = unitH(sub(to, from));
        to = add(from, mul(direction, settings.skillProbeDistance));
    }
    const ground = world.groundAt(to[0], to[2], from[1]);
    if (!ground) return { ok: false, why: 'ground' };
    const target = [to[0], ground.y, to[2]];
    const rise = ground.y - from[1];
    const localIncrement = distanceH(from, to) <= settings.capsuleRadius * 2 + settings.collisionSkin;
    if (localIncrement && (rise > settings.maxStep + stepAllow || -rise > settings.maxDrop + stepAllow)) return { ok: false, why: 'height', ground, target, rise };
    const lift = stepAllow > 0 ? Math.max(0, rise, liftHint, settings.maxStep) + settings.collisionSkin : 0;
    let hit = sweepCapsule(world, from, target, settings, lift);
    const hitNormalLength = hit.normal ? Math.hypot(...hit.normal) || 1 : 1;
    const walkableContact = hit.normal && Math.acos(clamp(hit.normal[1] / hitNormalLength, -1, 1)) / DEG <= settings.maxSlopeDeg;
    if (hit.hit && ((hit.id !== undefined && hit.id === ground.id) || walkableContact)) {
        const normal = hit.id === ground.id ? ground.normal : hit.normal;
        const clearance = add([0, lift, 0], mul(normal, settings.groundQueryClearance));
        hit = sweepCapsule(world, from, target, settings, clearance);
    } else if (hit.hit && stepAllow > 0 && rise >= 0.025 && rise <= settings.maxStep + stepAllow) {
        hit = sweepCapsule(world, from, target, settings, [0, lift, 0]);
    }
    return { ok: !hit.hit, why: hit.hit ? 'solid' : null, ground, target, rise, hit };
}

function riseAhead(world, pos, direction, settings) {
    if (lengthH(direction) < 1e-8) return 0;
    const probeStep = settings.trailSpacing * 2;
    for (let distance = probeStep; distance <= settings.skillProbeDistance + 1e-9; distance += probeStep) {
        const point = add(pos, mul(direction, distance));
        const ground = world.groundAt(point[0], point[2], pos[1] + settings.maxStep);
        if (!ground) continue;
        const rise = ground.y - pos[1];
        if (rise > 0.075) return rise;
    }
    return 0;
}

function watchingPoint(work, index, settings) {
    if (work.watchingSpots?.[index]) return work.watchingSpots[index].slice();
    const centre = work.pos;
    const angle = (index - 4.5) * settings.watchSpacing;
    return [centre[0] + Math.sin(angle) * settings.watchRadius, centre[1], centre[2] - Math.cos(angle) * settings.watchRadius];
}

function ladderPoint(ladder, index, settings, hoist) {
    if (hoist && ladder.hoist) {
        const local = ladder.hoist.spots?.[index] ?? [((index % 5) - 2) * 0.55, 0, -0.85 - Math.floor(index / 5) * 0.65];
        return toWorld(ladder.hoist.frame.pose, local);
    }
    const foot = ladder.foot;
    return [foot[0] + ((index % 5) - 2) * settings.peerClearance * 1.25, foot[1], foot[2] + 0.8 + Math.floor(index / 5) * 0.65];
}

function typeFor(kind) {
    return GEARLING_TYPES[kind] ?? GEARLING_TYPES.wheel;
}

export class GearlingFlock {
    constructor(options) {
        this.world = assertWorld(options.world);
        const resolved = gearlingOptions(options);
        this.steps = resolved.steps;
        this.ladders = resolved.ladders;
        this.settings = resolved.settings;
        this.seed = options.seed ?? 'gearlings';
        this.count = options.count ?? 1;
        if (!Number.isInteger(this.count) || this.count < 0 || this.count > MAX_GEARLINGS) throw new Error(`count must be 0 to ${MAX_GEARLINGS}`);
        this.history = new PoseHistory(this.world);
        this.trail = new ChildTrail(this.settings);
        this.now = null;
        this.initialised = false;
        this.headingAnchor = null;
        this.headingSince = null;
        this.slots = slotsFor(this.count);
        const random = seeded(this.seed);
        const bodies = fitFlock(this.settings, this.count);
        const kinds = options.kinds ?? ['wheel', 'hopper', 'crawler', 'tractor'];
        this.agents = Array.from({ length: this.count }, (_, index) => {
            const kind = kinds[index % kinds.length];
            return {
                id: options.ids?.[index] ?? `gearling-${index + 1}`,
                body: bodies[index],
                index, kind, type: typeFor(kind),
                reaction: clamp((this.settings.reactionMinS + random() * (this.settings.reactionMaxS - this.settings.reactionMinS)) * (typeFor(kind).reactionFactor ?? 1), this.settings.reactionMinS, this.settings.reactionMaxS),
                clipPhase: random() * 4,
                slot: index,
                pos: [0, 0, 0], yaw: 0, frame: null,
                commandSpeed: 0, wheelTurn: 0, wheelSpeed: 0,
                bodyPitch: 0, bodyRoll: 0, bodyLift: 0,
                bodyPitchVelocity: 0, bodyRollVelocity: 0, bodyLiftVelocity: 0,
                state: 'wait', clip: 'idle', target: null, route: [], trailMode: false,
                outSince: null, teleported: false, wasVisible: false, visible: true,
                hop: null, skillNow: null, carried: false, unfoldUntil: -1,
            };
        });
        if (options.starts && options.starts.length !== this.count) throw new Error('starts must match count');
        this.starts = options.starts ?? null;
    }

    initialise(child) {
        this.history.push(child);
        this.trail.note(child);
        this.agents.forEach((agent) => {
            let point = this.starts?.[agent.index] ?? arcPoint(this.slots[agent.slot], child, this.settings);
            let ground = this.world.groundAt(point[0], point[2], child.pos[1]);
            const s = agent.body;
            // A vertical ray at the ideal slot can land on top of a bench.
            // Start within a step of the child and leave room for later slots.
            if (!this.starts && this.world.staticGround && (!ground
                || ground.y - child.pos[1] > s.maxStep || child.pos[1] - ground.y > s.maxDrop
                || !bodyClear(this.world, [point[0], ground.y + s.capsuleHeight / 2 + s.groundQueryClearance, point[2]], s))) {
                const occupied = this.agents.map(other =>
                    other.index < agent.index ? other.pos : arcPoint(this.slots[other.slot], child, s));
                const free = followPoint(this.world, this.slots[agent.slot], child, s, true)
                    .find(candidate => occupied.every((p, i) => i === agent.index || distanceH(p, candidate) >= s.gaps[i]));
                if (free) {
                    point = free;
                    ground = this.world.groundAt(point[0], point[2], child.pos[1]);
                }
            }
            agent.pos = [point[0], ground?.y ?? child.pos[1], point[2]];
            agent.yaw = child.yaw;
            agent.frame = ground?.frame ?? null;
            if (!agent.controller && typeof this.world.world?.contacts === 'function' && typeof this.world.world?.depth === 'function') {
                agent.controller = new Controller(this.world.world, {
                    radius: agent.body.capsuleRadius,
                    height: agent.body.capsuleHeight,
                    stepUp: this.settings.maxStep,
                    stepDown: this.settings.maxDrop,
                    maxSlope: this.settings.maxSlopeDeg,
                });
                agent.controller.setFrames([...this.world.frames.values()], this.world.frameOf);
                agent.controller.place(agent.pos, agent.yaw, agent.frame?.id ?? null);
            }
            agent.target = agent.pos.slice();
        });
        this.headingAnchor = this.history.at(Math.max(...this.agents.map((a) => a.reaction), 0))?.yaw ?? child.yaw;
        this.now = child.t;
        this.initialised = true;
    }

    reassign(pose) {
        if (!pose || this.count < 2) return;
        const difference = Math.abs(angleDelta(this.headingAnchor, pose.yaw));
        if (difference <= this.settings.headingReassignDeg) {
            this.headingSince = null;
            return;
        }
        if (this.headingSince === null) this.headingSince = this.now;
        if (!this.world.staticGround && this.now - this.headingSince < this.settings.headingReassignHoldS) return;
        if (this.world.staticGround && difference > 135) {
            const mirror = this.slots.map(slot => this.slots.findIndex(
                s => s.angle === -slot.angle && s.radiusFactor === slot.radiusFactor));
            if (mirror.every(i => i >= 0)) {
                for (const a of this.agents) a.slot = mirror[a.slot];
                this.headingAnchor = pose.yaw;
                this.headingSince = null;
                return;
            }
        }
        const remaining = new Set(this.slots.map((_, i) => i));
        const ordered = this.agents.slice().sort((a, b) => {
            const da = distanceH(a.pos, arcPoint(this.slots[a.slot], pose, this.settings));
            const db = distanceH(b.pos, arcPoint(this.slots[b.slot], pose, this.settings));
            return da - db || a.index - b.index;
        });
        for (const agent of ordered) {
            let best = null, bestDistance = Infinity;
            for (const slot of remaining) {
                const d = distanceH(agent.pos, arcPoint(this.slots[slot], pose, this.settings));
                if (d < bestDistance) { best = slot; bestDistance = d; }
            }
            agent.slot = best;
            remaining.delete(best);
        }
        this.headingAnchor = pose.yaw;
        this.headingSince = null;
    }

    carryFrame(agent) {
        const frame = agent.frame;
        if (!frame || frame.prev === frame.pose) return;
        agent.pos = toWorld(frame.pose, toLocal(frame.prev, agent.pos));
        agent.yaw = wrapDeg(agent.yaw + frame.turn());
    }

    goalFor(agent, delayed, context) {
        if (agent.unfoldUntil >= this.now) return { point: agent.pos.slice(), state: 'react', clip: 'unfold' };
        if (context.ladder) {
            const hoist = this.ladders === 'hoist' && !!context.ladder.hoist?.frame;
            return { point: ladderPoint(context.ladder, agent.index, this.settings, hoist), state: hoist ? 'work' : 'wait', clip: hoist ? 'ride' : 'idle', look: context.ladder.top };
        }
        if (context.work && context.work.active !== false) {
            return { point: watchingPoint(context.work, agent.index, this.settings), state: 'watch', clip: context.work.holdStill ? 'count' : 'watch', look: context.work.pos, hold: !!context.work.holdStill };
        }
        if (agent.goalOverride && agent.goalOverride.until >= this.now) return { point: agent.goalOverride.point.slice(), state: null, clip: null, look: null, hold: false };
        if (agent.goalCache && this.now < agent.nextGoalAt) return { point: agent.goalCache.slice(), state: null, clip: null, look: null, hold: false };
        const point = followPoint(this.world, this.slots[agent.slot], delayed, agent.body)
            ?? this.trail.behindAt(delayed.pos, this.settings.childClearance + 0.25)
            ?? delayed.pos.slice();
        agent.goalCache = point.slice();
        agent.nextGoalAt = this.now + 0.1;
        return { point, state: null, clip: null, look: null, hold: false };
    }

    startHop(agent, direction) {
        for (const distanceToLanding of this.settings.hopDistances) {
            const landing = add(agent.pos, mul(direction, distanceToLanding));
            const ground = this.world.groundAt(landing[0], landing[2], agent.pos[1] + this.settings.maxStep);
            if (!ground) continue;
            const rise = ground.y - agent.pos[1];
            if (rise <= 0.025 || rise > this.settings.maxStep + 0.06) continue;
            agent.hop = {
                from: agent.pos.slice(),
                to: [landing[0], ground.y, landing[2]],
                elapsed: 0,
                height: Math.max(this.settings.hopHeight, rise + 0.1),
            };
            agent.waypoint = agent.hop.to.slice();
            agent.skillNow = 'hop';
            return true;
        }
        return false;
    }

    moveHop(agent, dt) {
        const hop = agent.hop;
        hop.elapsed += dt;
        const u = clamp(hop.elapsed / this.settings.hopDurationS, 0, 1);
        const target = lerp3(hop.from, hop.to, u);
        target[1] += 4 * hop.height * u * (1 - u);
        const hit = sweepCapsule(this.world, agent.pos, target, agent.body);
        let allowed = target;
        if (hit.hit) {
            const d = sub(target, agent.pos);
            const fraction = Math.max(0, hit.fraction - this.settings.collisionSkin / Math.max(1e-6, lengthH(d)));
            allowed = add(agent.pos, mul(d, fraction));
        }
        agent.proposed = allowed;
        agent.commandSpeed = distanceH(allowed, agent.pos) / Math.max(dt, 1e-9);
        if (u >= 1) {
            agent.proposed = hop.to.slice();
            agent.hop = null;
            agent.commandSpeed = 0;
        }
        return true;
    }

    trailPoint(agent, delayed = null) {
        if (delayed && agent.controller) return this.trail.behindAt(delayed.pos, this.settings.childClearance + 0.01) ?? delayed.pos.slice();
        const points = this.trail.points;
        if (!points.length) return null;
        const latest = points.at(-1).pos;
        const from = agent.trailIndex === undefined ? 0 : Math.max(0, agent.trailIndex - 24);
        const to = agent.trailIndex === undefined ? points.length : Math.min(points.length, agent.trailIndex + 240);
        const nearest = this.trail.nearestIndex(agent.pos, from, to);
        let index = nearest, left = this.settings.trailLookAhead;
        while (index < points.length - 1 && left > 0) {
            left -= distanceH(points[index].pos, points[index + 1].pos);
            index++;
        }
        const candidate = points[index].pos;
        const skill = this.steps === 'skills' ? 0.06 : 0;
        const clear = (point) => distanceH(point, latest) >= this.settings.childClearance + 0.01 && (agent.controller
            ? this.world.groundAt(point[0], point[2], agent.pos[1] + this.settings.maxStep) !== null
            : directMove(this.world, agent.pos, point, this.settings, skill, skill ? this.settings.maxStep : 0).ok);
        if (clear(candidate)) {
            agent.trailIndex = index;
            return candidate.slice();
        }
        for (let i = nearest; i >= 0; i--) {
            const point = points[i].pos;
            if (distanceH(point, agent.pos) > this.settings.arriveRadius && clear(point)) {
                agent.trailIndex = i;
                return point.slice();
            }
        }
        const reverse = add(agent.pos, mul(dirOf(points[nearest].yaw), -this.settings.trailLookAhead));
        return clear(reverse) ? reverse : null;
    }

    planAround(agent, target, delayed) {
        const candidates = [target, ...followPoint(this.world, this.slots[agent.slot], delayed, agent.body, true)
            .filter((point) => distanceH(point, target) > 0.01)].slice(0, 8);
        let best = null;
        agent.navUntil = this.now + 1;
        for (const candidate of candidates) {
            const margin = 2.5;
            const bounds = {
                minX: Math.min(agent.pos[0], candidate[0]) - margin,
                maxX: Math.max(agent.pos[0], candidate[0]) + margin,
                minZ: Math.min(agent.pos[2], candidate[2]) - margin,
                maxZ: Math.max(agent.pos[2], candidate[2]) + margin,
            };
            const nav = new NavGrid(this.world.world, {
                bounds, cell: 0.2, radius: agent.body.capsuleRadius, height: agent.body.capsuleHeight,
                stepUp: this.settings.maxStep, maxSlope: this.settings.maxSlopeDeg,
                mantle: [1e9, 1e9 + 1], drop: this.settings.maxDrop, mask: agent.controller?.mask ?? this.world.mask,
            });
            const path = nav.findPath(
                { x: agent.pos[0], y: agent.pos[1], z: agent.pos[2] },
                { x: candidate[0], y: candidate[1], z: candidate[2] },
                { maxOpen: 5000 },
            );
            if (!path?.corners?.length) continue;
            const end = path.corners.at(-1);
            const score = distanceH([end.x, 0, end.z], candidate);
            if (!best || score < best.score) best = { path, candidate, score };
            if (path.reachedGoal) {
                best = { path, candidate, score: 0 };
                break;
            }
        }
        if (!best) return false;
        if (best.candidate !== target && best.path.reachedGoal) agent.goalOverride = { point: best.candidate.slice(), until: this.now + 2 };
        agent.route = best.path.corners.map((p) => [p.x, p.y, p.z]);
        agent.trailMode = false;
        return true;
    }

    // One step limits the height change at the wheels, not the difference
    // in elevation between the child and a spot across a sloping formation.
    restingSpot(agent, pose, slot) {
        const s = agent.body;
        const reserved = this.agents.map(a => a.restGoal ?? a.pos);
        const grade = Math.tan(s.maxSlopeDeg * DEG);
        const centreHeight = s.capsuleHeight / 2 + s.groundQueryClearance;
        let best = Infinity, spot = null;
        // Include the shoulders when the rear arc runs off a ledge. Prefer
        // short walks to free spots so the two rows don't cross on a stop.
        // Only a second row on the stairs needs the shorter inside arc.
        const packed = pose.onStairs && this.count > 5;
        const offsets = packed ? [0, -0.2, -0.4, -0.6, -0.7, 0.2, 0.4, 0.6, 0.8, 1, 1.2]
            : [0, -0.2, 0.2, 0.4, 0.6, 0.8, 1, 1.2];
        for (let angle = -90; angle <= 90; angle += packed ? 9 : 5) {
            const direction = dirOf(pose.yaw + 180 + angle);
            for (const extra of offsets) {
                const reach = s.followRadius + extra;
                const point = add(pose.pos, mul(direction, reach));
                if (reserved.some((other, i) => i !== agent.index && distanceH(point, other) < s.gaps[i] - 1e-6)) continue;
                const slotPenalty = 0.18 * distanceH(point, slot);
                if (distanceH(point, agent.pos) + slotPenalty >= best) continue;
                const ground = walkableGround(this.world, point[0], point[2], pose.pos[1] + reach * grade, s.maxSlopeDeg);
                if (!ground || Math.abs(ground.y - pose.pos[1]) > s.maxStep + reach * grade) continue;
                point[1] = ground.y;
                const score = distance(point, agent.pos) + slotPenalty;
                if (score >= best) continue;
                if (pose.onStairs && !clearLeg(this.world, agent.pos, point, s)) continue;
                if (!bodyClear(this.world, add(point, [0, centreHeight, 0]), s)) continue;
                best = score;
                spot = point;
            }
        }
        return spot;
    }

    proposeTerrain(agent, delayed, dt) {
        const s = agent.body;
        const speed = sampleSpeed(delayed);
        const walking = speed > 0.05;
        const slot = this.slots[agent.slot];
        // Tuck the two arcs in on stairways, keeping each assigned side.
        const angle = delayed.onStairs ? slot.angle * (this.count <= 4 ? 0.5 : 0.8) : slot.angle;
        const target = arcPoint({ ...slot, angle }, delayed, s);
        if (delayed.onStairs && walking) {
            // Leave room for a second reversal on a short switchback.
            // Ease off the lead as the boy slows below walking pace.
            const lead = this.now - (agent.backTurnAt ?? -Infinity) < s.turnRoundGraceS
                ? Math.min(1, speed / 1.8) : 1;
            const forward = mul(unitH(delayed.vel), s.arriveSlowRadius * lead);
            target[0] += forward[0];
            target[2] += forward[2];
        }
        if (walking) {
            agent.restGoal = null;
        } else if (!agent.restGoal || Math.abs(angleDelta(agent.restYaw, delayed.yaw)) > 30
            || distanceH(agent.restAnchor, delayed.pos) > s.arriveSlowRadius) {
            agent.restYaw = delayed.yaw;
            agent.restAnchor = delayed.pos;
            agent.restGoal = this.restingSpot(agent, delayed, target);
        }
        const goal = agent.restGoal ?? target;
        const waypoint = terrainWaypoint(this.world, agent, this.trail, delayed, goal, this.now);
        agent.originalTarget = goal;
        agent.waypoint = waypoint;
        agent.goalState = agent.goalClip = agent.look = agent.skillNow = agent.moveFailure = null;
        agent.trailMode = false;
        const delta = sub(waypoint, agent.pos);
        const gap = lengthH(delta);
        const remaining = distanceH(goal, agent.pos);
        agent.followState = followState(agent.followState, agent.plan.wait ? 0 : remaining, s);
        if (agent.followState === 'wait') {
            agent.commandSpeed = 0;
            agent.proposed = agent.pos.slice();
            if (agent.plan.wait) agent.look = delayed.pos;
            return;
        }
        // Close gradually as the gap grows. The outer arc has farther to go
        // around a turn, so allow it more acceleration while settling.
        const catchup = clamp((remaining - 0.45) / 1.5, 0, 1);
        const turning = delayed.onStairs && this.now - agent.reverseAt < s.turnRoundGraceS + s.reactionMaxS + s.reactionMinS;
        const pace = walking ? speed * (1 + (turning ? 1.75 : 0.65) * catchup) : s.settleSpeed;
        // On a packed landing the outer row has to clear the inner one
        // before either can park. Brake later, still within the speed cap.
        const packed = delayed.onStairs && this.count > 5;
        const settle = (packed ? 2 : 1) * (s.catchupFactor + slot.radiusFactor * 0.5);
        const braking = s.stopAcceleration * (walking ? 1 : settle);
        const wanted = Math.min(pace, Math.sqrt(2 * braking * gap), s.maxSpeed);
        const acceleration = walking && wanted >= agent.commandSpeed ? agent.type.acceleration : braking;
        agent.commandSpeed += clamp(wanted - agent.commandSpeed, -acceleration * dt, acceleration * dt);
        agent.proposed = add(agent.pos, mul(unitH(delta), Math.min(agent.commandSpeed * dt, gap)));
    }

    // Solve the spacing requests together before testing moves against the
    // mesh. A sideways correction after collision testing could cross a wall.
    separateTerrain(child, limit) {
        const s = this.settings;
        const front = dirOf(child.yaw), right = dirOf(child.yaw + 90);
        const clearance = s.childClearance + s.queueGap;
        const entryCos = Math.cos((s.frontHalfAngleDeg + 20) * DEG);
        for (let pass = 0; pass < 8; pass++) {
            let changed = false;
            for (const a of this.agents) {
                const offset = sub(a.proposed, child.pos);
                const radius = lengthH(offset);
                // Begin clearing the way before the child resumes walking.
                // Near the rim, moving straight out is shorter than circling.
                // With a step between them, the body can catch on the edge
                // before it clears the child's path. Allow for its full reach.
                const onSlope = Math.abs(a.pos[1] - child.pos[1]) > s.maxStep;
                const exitRadius = s.frontCheckRadius + 0.35 + (onSlope ? a.body.capsuleRadius : 0);
                const sinceTurn = this.now - (a.turnRoundAt ?? -Infinity);
                // A gradual pivot can turn a parked slot into the child's path.
                // Start yielding at his shoulder to leave time to turn the
                // wheels before he sets off on the new heading.
                const pivot = this.now - (a.pivotAt ?? -Infinity) < s.reactionMaxS + s.reactionMinS;
                // The second row can push a parked neighbour back into the
                // path after its resting slot was chosen. Keep yielding.
                const inFront = pass === 0 && (pivot || this.count > 5 || a.restGoal == null || !a.followState) && sinceTurn > s.turnRoundGraceS - s.reactionMaxS
                    && radius < exitRadius && dot(offset, front) > (pivot ? 0 : radius * entryCos);
                if (inFront || radius < clearance) {
                    const side = dot(offset, right) >= 0 ? 1 : -1;
                    const rim = s.frontCheckRadius - (pivot ? s.arriveSlowRadius : 0);
                    const nearRim = inFront && radius > rim && sinceTurn > s.turnRoundGraceS;
                    // Only move farther down a slope for a nearby child at
                    // rest. On a switchback, clear to the side instead.
                    const away = inFront && !nearRim
                        ? dirOf(child.yaw + side * (s.frontHalfAngleDeg + 60))
                        : radius > 1e-8 ? unitH(offset) : right;
                    const goal = add(child.pos, mul(away, nearRim ? exitRadius : Math.max(radius, clearance)));
                    const shift = sub(goal, a.pos);
                    a.proposed = add(a.pos, mul(unitH(shift), Math.min(limit, lengthH(shift))));
                    changed = true;
                }
                for (let j = 0; j < a.index; j++) {
                    const b = this.agents[j];
                    const apart = sub(a.proposed, b.proposed);
                    const gap = lengthH(apart);
                    if (gap >= a.body.gaps[j] - 1e-6) continue;
                    const push = mul(gap > 1e-8 ? unitH(apart) : right, (a.body.gaps[j] - gap) / 2);
                    a.proposed = add(a.proposed, push);
                    b.proposed = sub(b.proposed, push);
                    changed = true;
                }
                const move = sub(a.proposed, a.pos);
                if (lengthH(move) > limit) a.proposed = add(a.pos, mul(unitH(move), limit));
            }
            if (!changed) break;
        }
    }

    moveOnTerrain(agent, child, limit) {
        const s = agent.body;
        let move = sub(agent.proposed, agent.pos);
        const offset = sub(agent.pos, child.pos);
        const gap = lengthH(offset);
        // A stick reversal changes travel before facing. Give way in the
        // direction of travel while the child's heading catches up.
        agent.givingWay = this.now - (agent.backTurnAt ?? -Infinity) < s.reactionMaxS
            && gap < s.catchupDistance && dot(unitH(offset), unitH(child.vel)) > Math.cos(s.frontHalfAngleDeg * DEG);
        if (agent.givingWay) {
            move = mul(unitH(offset), limit);
        } else if (gap < s.frontCheckRadius && lengthH(child.vel) > 0.1 && this.now - (agent.turnRoundAt ?? -Infinity) > s.turnRoundGraceS) {
            const side = dot(offset, dirOf(child.yaw + 90)) >= 0 ? 1 : -1;
            const normal = dirOf(child.yaw + side * (90 + s.frontHalfAngleDeg));
            // At a switchback, take the shortest exit from the front cone.
            // If a detour puts us on the forward shoulder, cut back behind
            // the child before his next turn can bring us into his path.
            if (dot(offset, normal) < 0) move = mul(normal, limit);
            else if (child.onStairs && agent.plan?.corners.length && dot(offset, dirOf(child.yaw)) > 0) {
                move = mul(dirOf(child.yaw + side * (270 - s.frontHalfAngleDeg)), limit);
            }
        }
        agent.proposed = agent.pos.slice();
        agent.pathBlocked = false;
        if (lengthH(move) < 1e-8) return;
        // Allow shallow steering corrections around neighbours and risers.
        // If the leg is blocked, ask for a new route on the next step.
        const downhill = !child.onStairs && child.pos[1] < agent.pos[1] - s.wheelRadius;
        for (const angle of [0, 35, -35, 70, -70]) {
            const point = terrainStep(this.world, agent.pos, add(agent.pos, rotateH(move, angle)), s, downhill);
            if (!point) {
                if (!angle) agent.pathBlocked = true;
                continue;
            }
            // On a level ledge the centre can still be supported while the
            // treads hang over the lip. Leave room to face the child. The
            // next route search runs when the child moves on.
            if (!angle && downhill && agent.pos[1] - child.pos[1] > s.maxDrop
                && Math.abs(point[1] - agent.pos[1]) < s.collisionSkin) {
                const ahead = add(point, mul(unitH(sub(child.pos, point)), s.trailLookAhead));
                // The child can be diagonally across the gap. Check each
                // tread along the actual approach before turning to face him.
                const drive = unitH(move);
                const axle = add(point, mul(drive, s.trailLookAhead));
                const side = mul(rotateH(drive, 90), s.wheelTrack / 2 + s.collisionSkin);
                const unsupported = p => {
                    const support = this.world.groundAt(p[0], p[2], point[1]);
                    if (!support) return true;
                    if (point[1] - support.y <= s.maxDrop) return false;
                    // A diagonal tread probe reaches farther than the nose.
                    // Split the descent to distinguish a slope from a lip.
                    const mid = lerp3(point, p, 0.5);
                    const step = this.world.groundAt(mid[0], mid[2], point[1]);
                    return !step || point[1] - step.y > s.maxDrop || step.y - support.y > s.maxDrop;
                };
                const front = this.world.groundAt(ahead[0], ahead[2], point[1]);
                if (!front || point[1] - front.y > s.maxDrop || unsupported(add(axle, side)) || unsupported(sub(axle, side))) {
                    agent.plan.wait = agent.plan.ledge = true;
                    agent.look = child.pos;
                    agent.commandSpeed = 0;
                    agent.followState = 'wait';
                    return;
                }
            }
            const travel = distance(agent.pos, point);
            const end = travel > limit ? lerp3(agent.pos, point, limit / travel) : point;
            const childGap = distanceH(end, child.pos);
            if (childGap < s.childClearance + s.collisionSkin && childGap < distanceH(agent.pos, child.pos)) continue;
            // Reserve accepted moves and the old positions of peers that
            // might still be blocked. Keep the original 51 cm floor for stand-ins.
            if (this.agents.some(other => other !== agent &&
                distanceH(end, other.index < agent.index ? other.proposed : other.pos) < Math.max(0.51, s.separation + other.body.separation))) {
                // A full second row can block a narrow passage as completely
                // as a wall. A successful steering correction clears the flag.
                if (!angle && this.count > 5) agent.pathBlocked = true;
                continue;
            }
            if (point[1] - agent.pos[1] > 0.01) agent.skillNow = agent.type.stepSkill;
            agent.pathBlocked = false;
            agent.proposed = end;
            return;
        }
        agent.moveFailure = 'blocked';
    }

    propose(agent, delayed, child, context, dt) {
        const settings = agent.body;
        // The step probe asks where the wheels can land. Using the full
        // bow here catches a stair before the wheels can climb its riser.
        // The island controller and terrain sweep use the full body.
        const footing = this.steps === 'skills' ? this.settings : settings;
        if (agent.hop && this.moveHop(agent, dt)) return;
        let goal = this.goalFor(agent, delayed, context);
        agent.skillNow = null;
        if (this.steps === 'ramp' && agent.route.length && distanceH(agent.route.at(-1), goal.point) > 1.5) agent.route = [];
        if (agent.route.length && distanceH(agent.pos, agent.route[0]) < 0.14) agent.route.shift();
        if (agent.route.length) goal = { ...goal, point: agent.route[0] };

        const originalGoal = goal.point.slice();
        const belowTrail = agent.pos[1] < delayed.pos[1] - settings.maxStep;
        let direct = agent.directResult && this.now < agent.directUntil && distanceH(agent.directGoal, originalGoal) < 1e-9
            ? agent.directResult
            : agent.controller ? { ok: true, ground: null, target: originalGoal } : directMove(this.world, agent.pos, originalGoal, footing);
        if (agent.directResult !== direct) {
            agent.directResult = direct;
            agent.directGoal = originalGoal.slice();
            agent.directUntil = this.now + 0.05;
        }
        if ((!direct.ok || (belowTrail && !agent.route.length)) && this.steps === 'ramp' && this.world.rampPath) {
            const route = this.world.rampPath(agent.pos, originalGoal);
            if (route?.length) {
                agent.route = route;
                goal = { ...goal, point: agent.route[0] };
                direct = directMove(this.world, agent.pos, goal.point, settings);
            }
        }

        let toGoal = unitH(sub(goal.point, agent.pos));
        let localRise = riseAhead(this.world, agent.pos, toGoal, settings);
        let canSkill = this.steps === 'skills' && localRise > 0.025 && localRise <= settings.maxStep + 0.06;
        const stairsMoving = (child.onStairs || delayed.onStairs) && (lengthH(child.vel) > 0.05 || lengthH(delayed.vel) > 0.05);
        if ((!direct.ok && !canSkill && (this.steps === 'skills' || !agent.route.length)) || (this.steps === 'skills' && (stairsMoving || belowTrail) && !goal.state)) {
            if (this.steps === 'skills') agent.route = [];
            agent.trailMode = true;
        }
        if (agent.trailMode) {
            const trailPoint = this.trailPoint(agent, delayed);
            if (trailPoint) goal = { ...goal, point: trailPoint };
            if (!stairsMoving && !belowTrail && direct.ok && distanceH(agent.pos, originalGoal) < settings.catchupDistance) {
                agent.trailMode = false;
                goal = { ...goal, point: originalGoal };
            }
        }
        toGoal = unitH(sub(goal.point, agent.pos));
        localRise = riseAhead(this.world, agent.pos, toGoal, settings);
        canSkill = this.steps === 'skills' && localRise > 0.025 && localRise <= settings.maxStep + 0.06;

        if (canSkill && agent.type.stepSkill === 'hop' && !direct.ok && !agent.controller) {
            if (this.startHop(agent, toGoal)) { this.moveHop(agent, dt); return; }
        }
        if (canSkill) agent.skillNow = agent.controller ? agent.type.stepSkill : agent.type.stepSkill === 'winch' ? 'winch' : 'bump';
        agent.waypoint = goal.point.slice();

        const spotDistance = distanceH(agent.pos, originalGoal);
        let goalDistance = distanceH(agent.pos, goal.point);
        const childSpeed = sampleSpeed(delayed);
        let maxSpeed = Math.max(settings.referenceSpeed, childSpeed);
        if (childSpeed <= 0.05) maxSpeed = Math.max(maxSpeed, settings.settleSpeed * agent.type.settleFactor);
        if (spotDistance > settings.catchupDistance) maxSpeed *= settings.catchupFactor * (agent.type.speedFactor ?? 1);
        maxSpeed = Math.min(settings.maxSpeed, maxSpeed);
        if (agent.skillNow === 'winch') maxSpeed = Math.min(maxSpeed, settings.winchSpeed);
        if (agent.skillNow === 'bump') maxSpeed *= settings.bumpSpeedFactor;
        const arrive = agent.trailMode ? 0.18 : settings.arriveSlowRadius;
        const arriveU = clamp((goalDistance - settings.arriveRadius) / Math.max(1e-6, arrive - settings.arriveRadius), 0, 1);
        let wanted = goalDistance <= settings.arriveRadius || goal.hold ? 0 : maxSpeed * arriveU ** settings.arriveExponent;
        if (goalDistance > arrive) wanted = maxSpeed;
        if (!goal.hold) wanted = Math.min(wanted, Math.sqrt(2 * settings.stopAcceleration * Math.max(0, goalDistance - settings.arriveRadius)));
        if (agent.route.length) for (const other of this.agents) {
            if (other === agent || !other.route.length || distanceH(other.route[0], agent.route[0]) > 1e-6) continue;
            const otherDistance = distanceH(other.pos, agent.route[0]);
            if (otherDistance < goalDistance - 1e-6 && distanceH(other.pos, agent.pos) < settings.gaps[other.index] + settings.queueGap) wanted = 0;
        }
        for (const other of this.agents) {
            if (other === agent || distanceH(other.pos, agent.pos) >= settings.gaps[other.index] + settings.queueGap) continue;
            const climbing = agent.route.length || other.route.length || agent.trailMode || other.trailMode || agent.skillNow || other.skillNow;
            const otherBusy = other.commandSpeed > 0.05 || !!other.hop;
            const ahead = dot(unitH(sub(other.pos, agent.pos)), toGoal) > 0.1;
            if (climbing && otherBusy && ahead && other.pos[1] >= agent.pos[1] - 0.05 && distanceH(other.pos, goal.point) < goalDistance - 1e-6) wanted = 0;
        }
        const acceleration = agent.type.acceleration * (wanted < agent.commandSpeed ? settings.stopAcceleration / settings.maxAcceleration : 1);
        agent.commandSpeed += clamp(wanted - agent.commandSpeed, -acceleration * dt, acceleration * dt);

        let direction = toGoal;
        if (goalDistance > settings.arriveRadius && !goal.hold) {
            const steer = direction.slice();
            const fromChild = sub(agent.pos, child.pos);
            const childDistance = lengthH(fromChild);
            if (childDistance < settings.childClearance + 0.35 && childDistance > 1e-6) {
                const away = mul(unitH(fromChild), (settings.childClearance + 0.35 - childDistance) * 2);
                steer[0] += away[0]; steer[2] += away[2];
            }
            for (const other of this.agents) {
                if (other === agent) continue;
                const apart = sub(agent.pos, other.pos), d = lengthH(apart);
                if (d < settings.gaps[other.index] + 0.05 && d > 1e-6) {
                    const away = mul(unitH(apart), (settings.gaps[other.index] + 0.05 - d) * 1.5);
                    steer[0] += away[0]; steer[2] += away[2];
                }
            }
            direction = unitH(steer);
        }

        agent.moveFailure = null;
        if (agent.controller) {
            if (agent.progressAt === undefined || distanceH(agent.progressTarget ?? originalGoal, originalGoal) > 1) {
                agent.progressAt = this.now;
                agent.progressDistance = spotDistance;
                agent.progressTarget = originalGoal.slice();
            } else if (this.now - agent.progressAt >= 1) {
                if (spotDistance > 0.5 && agent.progressDistance - spotDistance < 0.05 && agent.commandSpeed > 0.1) agent.needsPlan = true;
                agent.progressAt = this.now;
                agent.progressDistance = spotDistance;
                agent.progressTarget = originalGoal.slice();
            }
            const expectedMove = agent.commandSpeed * dt;
            const stuck = expectedMove > 0.005 && agent.controller.lastMove < expectedMove * 0.2;
            if ((stuck || agent.needsPlan) && !agent.route.length && goalDistance > 0.3 && this.now >= (agent.navUntil ?? -1)) {
                if (this.planAround(agent, originalGoal, delayed)) agent.needsPlan = false;
            }
            if (agent.route.length) {
                goalDistance = distanceH(agent.pos, agent.route[0]);
                direction = unitH(sub(agent.route[0], agent.pos));
                agent.waypoint = agent.route[0].slice();
            } else if (stuck) {
                agent.avoidUntil = this.now + 0.6;
                agent.avoidSign ??= agent.index % 2 ? 1 : -1;
            } else if (this.now > (agent.avoidUntil ?? -1)) agent.avoidSign = null;
            if (!agent.route.length && agent.avoidSign && goalDistance > 0.2) direction = rotateH(direction, agent.avoidSign * 65);
            const period = 1;
            const due = (Math.round(this.now / STEP) + agent.index) % period === 0;
            if (dt > 0 && due) agent.controller.step(dt * period, {
                wish: [direction[0] * agent.commandSpeed, direction[2] * agent.commandSpeed],
                yaw: null, jump: false, climb: 0, release: false,
            });
            agent.proposed = agent.controller.pos.slice();
            agent.goalState = goal.state;
            agent.goalClip = goal.clip;
            agent.look = goal.look;
            agent.originalTarget = originalGoal;
            return;
        }
        let chosen = null;
        const stepAllow = agent.skillNow ? 0.06 : 0;
        const angles = agent.trailMode || agent.skillNow ? [0] : [0, 40, -40, 80, -80, 135, -135];
        for (const angle of angles) {
            const d = angle === 0 ? direction : rotateH(direction, angle);
            const raw = add(agent.pos, mul(d, Math.min(agent.commandSpeed * dt, goalDistance)));
            const result = directMove(this.world, agent.pos, raw, footing, stepAllow, Math.max(0, localRise));
            if (!result.ok) {
                agent.moveFailure = { angle, why: result.why, rise: result.rise ?? null, probeRise: localRise, skill: agent.skillNow, groundY: result.ground?.y ?? null, hitId: result.hit?.id ?? null, normal: result.hit?.normal ?? null };
                continue;
            }
            if (!goal.state && childSpeed > 0.1) {
                const relative = sub(result.target, child.pos);
                const front = dot(unitH(relative), dirOf(child.yaw)) > Math.cos(settings.frontHalfAngleDeg * DEG);
                const current = sub(agent.pos, child.pos);
                const currentAlignment = dot(unitH(current), dirOf(child.yaw));
                const nextAlignment = dot(unitH(relative), dirOf(child.yaw));
                const alreadyFront = currentAlignment > Math.cos(settings.frontHalfAngleDeg * DEG) && lengthH(current) < settings.frontCheckRadius;
                const grace = this.now - (agent.turnRoundAt ?? -Infinity) <= settings.turnRoundGraceS;
                const leaving = alreadyFront && nextAlignment < currentAlignment;
                if (lengthH(relative) < settings.frontCheckRadius && front && !leaving && (!alreadyFront || !grace) && distanceH(agent.pos, child.pos) >= settings.childClearance) continue;
            }
            chosen = result.target;
            break;
        }
        agent.proposed = chosen ?? agent.pos.slice();
        if (!chosen) agent.commandSpeed = 0;
        agent.goalState = goal.state;
        agent.goalClip = goal.clip;
        agent.look = goal.look;
        agent.originalTarget = originalGoal;
    }

    perhapsRejoin(agent, child, camera, seen) {
        const offset = sub(agent.pos, child.pos);
        const behind = dot(offset, dirOf(child.yaw)) < 0;
        agent.visible = seen(add(agent.pos, [0, 0.25, 0]), agent.body.rejoinRadius);
        // Looking away must not move a parked follower across an impassable
        // ledge. Give the route planner time to find a way off this side.
        if (!agent.plan?.wait && distanceH(agent.pos, child.pos) > this.settings.rejoinDistance && behind && !agent.visible) {
            if (agent.outSince === null) agent.outSince = this.now;
        } else agent.outSince = null;
        if (agent.outSince === null || this.now - agent.outSince <= this.settings.rejoinOutOfViewS) return;
        const point = findRejoinSpot({
            world: this.world, child: child.pos, camera,
            radius: agent.body.rejoinRadius,
            reaches: this.settings.rejoinReaches, ways: this.settings.rejoinWays,
            lift: 0.25, bodyRadius: agent.body.capsuleRadius, maxSlopeDeg: this.settings.maxSlopeDeg,
            maxDrop: this.settings.maxDrop,
            reserved: [
                { pos: child.pos, gap: this.settings.childClearance },
                ...this.agents.filter((other) => other !== agent).map((other) => ({ pos: other.pos, gap: agent.body.gaps[other.index] })),
            ],
            middle: camera?.middle ?? { x: child.pos[0] + dirOf(child.yaw)[0] * 2, z: child.pos[2] + dirOf(child.yaw)[2] * 2 },
        });
        // Out of view, the nearest solid spot may still be across a gap.
        // Check the route in the direction the wheels would have to go.
        if (!point || (this.world.staticGround && !clearLeg(this.world, point, child.pos, agent.body))) return;
        agent.wasVisible = agent.visible;
        agent.pos = point;
        agent.frame = this.world.groundAt(point[0], point[2], child.pos[1])?.frame ?? null;
        agent.commandSpeed = 0;
        agent.route = [];
        agent.trailMode = false;
        agent.outSince = null;
        agent.plan = agent.restGoal = null;
        agent.teleported = true;
        agent.goalState = 'rejoin';
        agent.goalClip = 'rejoin';
    }

    constrain(agent, child) {
        if (agent.carried) return;
        const settings = agent.body;
        const apart = sub(agent.proposed, child.pos), d = lengthH(apart);
        if (d < settings.childClearance) {
            const away = d > 1e-6 ? unitH(apart) : dirOf(child.yaw + 180);
            const point = add(child.pos, mul(away, settings.childClearance + settings.capsuleRadius * 0.25));
            const ground = this.world.groundAt(point[0], point[2], agent.proposed[1]);
            if (ground) agent.proposed = [point[0], agent.hop ? agent.proposed[1] : ground.y, point[2]];
        }
    }

    separate() {
        const settings = this.settings;
        for (let pass = 0; pass < 8; pass++) for (let i = 0; i < this.agents.length; i++) for (let j = i + 1; j < this.agents.length; j++) {
            const a = this.agents[i], b = this.agents[j];
            if (a.carried || b.carried) continue;
            const delta = sub(a.proposed, b.proposed), d = lengthH(delta);
            if (d >= a.body.gaps[j]) continue;
            const away = d > 1e-6 ? unitH(delta) : dirOf((i * 73 + j * 31) % 360);
            const aFront = distanceH(a.proposed, a.originalTarget ?? a.pos) < distanceH(b.proposed, b.originalTarget ?? b.pos);
            const movers = aFront ? [[b, -1]] : [[a, 1]];
            const correction = (a.body.gaps[j] - d) / movers.length;
            for (const [agent, sign] of movers) {
                const point = add(agent.proposed, mul(away, Math.min(correction, settings.maxSpeed * STEP) * sign));
                const result = directMove(this.world, agent.proposed, point, agent.body);
                if (!result.ok) continue;
                const drop = agent.proposed[1] - result.ground.y;
                if (!agent.hop && Math.abs(drop) > 0.04) continue;
                agent.proposed = agent.hop ? [result.target[0], agent.proposed[1], result.target[2]] : result.target;
            }
        }
    }

    // Steer from the swept, separated step, relative to the floor. A slot,
    // stair or clearance correction can reverse that step in a single tick.
    turnForStep(agent, child, dt) {
        if (!dt || agent.carried || agent.teleported) return;
        const s = this.settings;
        const start = agent.ownBefore;
        const move = sub(agent.proposed, start);
        const rolling = lengthH(move) > 0.04 * dt;
        if (!rolling && agent.look) {
            const look = sub(agent.look, start);
            agent.yaw = wrapDeg(moveAngle(agent.yaw, headingOf(look[0], look[2]), s.turnRateDeg * dt));
            return;
        }

        const away = sub(start, child.pos);
        const gap = lengthH(away);
        const ahead = dot(away, dirOf(child.yaw));
        const closing = dot(unitH(away), child.vel);
        const pivotRate = 3 * s.turnRateDeg;
        // When the child backs into a parked follower, its delayed slot
        // still points towards the child. Start a half-turn before contact.
        const yielding = ahead < 0 && closing > 0.2 && (!rolling || dot(move, away) <= 0)
            && gap < s.childClearance + s.queueGap + closing * (180 / pivotRate);
        if (!rolling && !yielding) return;

        const direction = yielding ? away : move;
        const heading = headingOf(direction[0], direction[2]);
        const angle = Math.abs(angleDelta(agent.yaw, heading));
        // Keep clearing the child's path when braking would block it. The
        // same 35 cm margin is used by the front escape in separateTerrain.
        const crowded = gap <= s.childClearance + s.collisionSkin;
        const inFront = ahead > 0 && gap < s.frontCheckRadius + 0.35 && lengthH(child.vel) > 0.1;
        const urgent = crowded || inFront;
        const turnRate = urgent ? 4 * s.turnRateDeg : pivotRate;
        // Ease the remaining angle down to zero, staying on the shortest arc.
        // A distant follower has time to face the new heading when its
        // neighbour yields. Keep the quicker pivot for immediate clearance.
        // Give a second row the same slow pivot on a landing until everyone
        // has had time to react to the child setting off again.
        const close = this.count > 1 && gap < s.frontCheckRadius + s.trailLookAhead;
        const reversing = this.now - (agent.backTurnAt ?? -Infinity) < s.turnRoundGraceS;
        const climbing = child.onStairs && this.now - (agent.settleAt ?? -Infinity) > s.reactionMaxS;
        const quickTurn = this.count > 5 ? climbing : child.onStairs || close;
        const terrainRate = !reversing && quickTurn
            ? (urgent || yielding || closing > 0.2 ? turnRate : 2 * s.turnRateDeg)
            : 1.5 * s.turnRateDeg;
        const turn = agent.followState
            ? Math.min(terrainRate * dt, angle * (1 - Math.exp(-28 * dt)))
            : (angle > 15 ? turnRate : s.turnRateDeg) * dt;
        agent.yaw = wrapDeg(moveAngle(agent.yaw, heading, turn));

        const mustMove = agent.givingWay || crowded || (inFront && (closing > 0 || ahead > gap * Math.cos(s.frontHalfAngleDeg * DEG)));
        if (!mustMove && (yielding || angle > (urgent ? 105 : 75))) {
            // A real jump must finish once airborne. Delay takeoff instead.
            if (agent.hop && agent.hop.elapsed > dt) return;
            agent.hop = null;
            agent.proposed = start.slice();
            agent.skillNow = null;
        }
    }

    finalise(agent, child, dt) {
        const settings = this.settings;
        const previous = agent.previousPos;
        const ownBefore = agent.ownBefore;
        const physical = agent.proposed.slice();
        const travel = distance(ownBefore, physical);
        const allowed = settings.maxSpeed * dt;
        agent.proposed = dt > 0 && !agent.teleported && !agent.carried && travel > allowed
            ? add(ownBefore, mul(sub(physical, ownBefore), allowed / travel))
            : physical;
        agent.pos = agent.proposed;
        if (agent.controller) agent.controller.pos = physical;
        let groundY = null;
        if (!agent.hop && !agent.carried) {
            const groundHere = this.world.groundAt(agent.pos[0], agent.pos[2], agent.pos[1]);
            if (groundHere) {
                agent.frame = groundHere.frame;
                groundY = groundHere.y;
                if (!agent.controller && dt > 0 && !agent.teleported) {
                    const verticalAllowance = Math.sqrt(Math.max(0, allowed * allowed - Math.min(allowed, distanceH(ownBefore, agent.pos)) ** 2));
                    agent.proposed[1] = ownBefore[1] + clamp(groundY - ownBefore[1], -verticalAllowance, verticalAllowance);
                    agent.pos = agent.proposed;
                }
            }
        }
        const grounded = !agent.hop && !agent.carried && groundY !== null && Math.abs(agent.pos[1] - groundY) <= 0.02;
        const worldTravel = dt > 0 ? distance(previous, agent.pos) / dt : 0;
        const ownTravel = dt > 0 ? distanceH(ownBefore, agent.pos) / dt : 0;
        agent.wheelSpeed = agent.carried || agent.hop ? 0 : ownTravel;
        agent.wheelTurn += dt > 0 && !agent.carried && !agent.hop ? distanceH(ownBefore, agent.pos) / settings.wheelRadius : 0;
        agent.speed = worldTravel;
        agent.vel = dt > 0 ? mul(sub(agent.pos, previous), 1 / dt) : [0, 0, 0];
        agent.groundSpeed = ownTravel;
        if (!agent.carried) {
            if (!agent.tiltSamples || this.now >= agent.nextTiltAt) {
                const forward = dirOf(agent.yaw), right = dirOf(agent.yaw + 90);
                const leftPoint = add(agent.pos, mul(right, -settings.wheelTrack / 2));
                const rightPoint = add(agent.pos, mul(right, settings.wheelTrack / 2));
                const frontPoint = add(agent.pos, mul(forward, settings.wheelBase / 2));
                const backPoint = add(agent.pos, mul(forward, -settings.wheelBase / 2));
                const ground = (p) => this.world.groundAt(p[0], p[2], agent.pos[1] + settings.maxStep)?.y ?? agent.pos[1];
                agent.tiltSamples = { left: ground(leftPoint), rightY: ground(rightPoint), front: ground(frontPoint), back: ground(backPoint) };
                agent.nextTiltAt = this.now + 0.05;
            }
            const { left, rightY, front, back } = agent.tiltSamples;
            const pitchTarget = clamp(Math.atan2(front - back, settings.wheelBase) / DEG, -settings.maxBodyTiltDeg, settings.maxBodyTiltDeg);
            const rollTarget = clamp(Math.atan2(rightY - left, settings.wheelTrack) / DEG, -settings.maxBodyTiltDeg, settings.maxBodyTiltDeg);
            const liftTarget = (left + rightY + front + back) / 4 - agent.pos[1];
            [agent.bodyPitch, agent.bodyPitchVelocity] = spring(agent.bodyPitch, agent.bodyPitchVelocity, pitchTarget, settings.bodySpringHz, dt);
            [agent.bodyRoll, agent.bodyRollVelocity] = spring(agent.bodyRoll, agent.bodyRollVelocity, rollTarget, settings.bodySpringHz, dt);
            [agent.bodyLift, agent.bodyLiftVelocity] = spring(agent.bodyLift, agent.bodyLiftVelocity, liftTarget, settings.bodySpringHz, dt);
        }
        let state = agent.goalState ?? (agent.trailMode ? 'rejoin' : 'follow');
        let clip = agent.goalClip ?? 'drive';
        if (agent.carried) { state = 'work'; clip = 'fold'; }
        else if (agent.skillNow === 'hop') { state = 'react'; clip = 'hop'; }
        else if (agent.skillNow === 'winch') { state = 'work'; clip = 'winch'; }
        else if (agent.skillNow === 'bump') { state = 'react'; clip = 'bump'; }
        else if (agent.followState) {
            state = agent.followState;
            clip = state === 'wait' ? 'idle' : 'drive';
        }
        else if (agent.trailMode) { state = 'catchup'; clip = 'drive'; }
        else if (!agent.goalState && distanceH(agent.pos, agent.originalTarget ?? agent.pos) > settings.catchupDistance) { state = 'catchup'; clip = 'drive'; }
        else if (!agent.goalState && ownTravel <= 0.025) { state = 'wait'; clip = 'idle'; }
        agent.state = state;
        agent.clip = clip;
        return {
            id: agent.id, kind: agent.kind,
            pos: agent.pos.slice(), yaw: agent.yaw, speed: agent.speed, groundSpeed: agent.groundSpeed,
            driveSpeed: agent.commandSpeed, groundY,
            vel: agent.vel.slice(), state, clip, clipTime: this.now + agent.clipPhase,
            wheelTurn: agent.wheelTurn, wheelSpeed: agent.wheelSpeed,
            body: { pitch: agent.bodyPitch, roll: agent.bodyRoll, lift: agent.bodyLift },
            target: agent.originalTarget?.slice() ?? agent.target,
            waypoint: agent.waypoint?.slice() ?? agent.originalTarget?.slice() ?? null,
            moveFailure: agent.moveFailure ?? null,
            reactionS: agent.followDelay, slot: agent.slot, trailFollowing: agent.trailMode,
            grounded, frame: agent.frame?.id ?? 'world',
            teleported: agent.teleported, wasVisible: agent.wasVisible, visible: agent.visible,
            carried: agent.carried,
        };
    }

    step(child, context = {}) {
        validateChild(child);
        if (!this.initialised) this.initialise(child);
        const dt = this.now === child.t ? 0 : child.t - this.now;
        if (dt !== 0 && Math.abs(dt - STEP) > 1e-7) throw new Error(`GearlingFlock.step needs a fixed ${STEP} s step`);
        this.now = child.t;
        this.history.push(child);
        this.trail.note(child);
        this.reassign(this.history.at(Math.max(...this.agents.map((a) => a.reaction), 0)));
        // Static island followers need a single step sweep. Keep the full
        // controller for moving frames, ramps and choreographed interactions.
        const terrain = this.world.staticGround && this.world.frames?.size === 0
            && this.steps === 'skills' && !context.work && !context.ladder && !context.carry
            && this.agents.every(a => !a.carried && !a.hop && a.unfoldUntil < this.now);
        const seen = visibilityOf(context.camera);
        for (const agent of this.agents) {
            // Allow a little more reaction time when steering directly,
            // preserving the seeded order and the maximum response delay.
            agent.followDelay = terrain
                ? agent.reaction + (this.settings.reactionMaxS - agent.reaction) * 0.5
                : agent.reaction;
            if (!terrain) {
                agent.restGoal = agent.plan = agent.followState = null;
                agent.givingWay = false;
                agent.backTurnAt = undefined;
            }
            agent.teleported = false;
            agent.wasVisible = false;
            agent.previousPos = agent.pos.slice();
            this.carryFrame(agent);
            agent.ownBefore = agent.pos.slice();
            const carry = context.carry;
            if (carry?.id === agent.id && child.carrying) {
                agent.carried = true;
                agent.proposed = carry.pos.slice();
                agent.vel = [0, 0, 0];
                agent.goalState = 'work';
                agent.goalClip = 'fold';
                agent.originalTarget = carry.pos.slice();
                continue;
            }
            if (agent.carried) {
                agent.carried = false;
                const ground = this.world.groundAt(agent.pos[0], agent.pos[2], agent.pos[1]);
                if (ground) agent.pos[1] = ground.y;
                agent.unfoldUntil = this.now + 0.3;
            }
            const change = Math.abs(angleDelta(agent.childYaw ?? child.yaw, child.yaw));
            if (terrain && change > agent.body.turnRateDeg * dt && change < 45 && dot(child.vel, dirOf(child.yaw)) < -0.1)
                agent.backTurnAt = this.now;
            if (lengthH(child.vel) < 0.1) {
                if (change > 0.1 && change < 45) agent.pivotAt = this.now;
                // A long pause after pivoting can outlast the turn itself.
                if (this.now - (agent.pivotAt ?? -Infinity) < this.settings.turnRoundGraceS
                    || this.now - (agent.settleAt ?? -Infinity) < this.settings.reactionMaxS) agent.settleAt = this.now;
            }
            if (change > 45) agent.turnRoundAt = this.now;
            if (change > 135) agent.reverseAt = this.now;
            agent.childYaw = child.yaw;
            this.perhapsRejoin(agent, child, context.camera, seen);
            const delayed = this.history.at(agent.followDelay);
            if (terrain) this.proposeTerrain(agent, delayed, dt);
            else this.propose(agent, delayed, child, context, dt);
        }
        if (terrain) {
            const limit = this.settings.maxSpeed * dt;
            this.separateTerrain(child, limit);
            for (const agent of this.agents) {
                this.moveOnTerrain(agent, child, limit);
                this.turnForStep(agent, child, dt);
            }
        } else {
            for (const agent of this.agents) this.constrain(agent, child);
            this.separate();
            for (const agent of this.agents) this.constrain(agent, child);
            for (const agent of this.agents) this.turnForStep(agent, child, dt);
        }
        return this.agents.map((agent) => this.finalise(agent, child, dt));
    }
}
