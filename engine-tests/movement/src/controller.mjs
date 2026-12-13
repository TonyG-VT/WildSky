// controller.mjs: the child's kinematic capsule controller, with no engine in it. It asks an AmmoWorld for
// sweeps, contacts and rays, and runs one fixed physics step at a time on the game clock.
//
// Modes: 'ground' (walk and run, step up, slopes, edges), 'air' (jumps, drops, sliding off steep ground),
// 'mantle' (pulling up on action), 'climb' (the trellis), 'push' (the barrel).
// Ride frames: the child keeps the frame it stands on (the ferry's deck) and is carried by its whole move each
// step before it walks, so a sailing, turning, heaving deck never slides it off. Its velocity is kept relative
// to that frame.
//
// Every number in DEFAULTS is a test choice inside the M1 kit's ranges (BOC-15) or a clip's own measurement, never
// the game's tuning; PASS-MARKS.md says where each came from.
import { G, ALL } from './ammo-world.mjs';
import {
    add, sub, mul, dot, cross, len, lenH, norm, normH, lerp, clamp, smooth, DEG, tiltOf,
    headingOf, dirOf, angleBetween, toLocal, toWorld, dirToWorld, dirToLocal, qRot, qYaw, wrapDeg,
} from './math.mjs';
import { WORLD_FRAME } from './frames.mjs';

export const CHAR_MASK = G.STATIC | G.FERRY | G.BARREL | G.TRELLIS | G.DOCK | G.THIN | G.WALK_ONLY;

export const DEFAULTS = {
    radius: 0.28,            // 0.56 m wide: M1's bakery check
    height: 1.25,            // the Skywright
    climbRadius: 0.22,       // on the trellis: its rails are 0.47 m apart inside
    skin: 0.004,
    stepUp: 0.30,
    stepDown: 0.30,
    maxSlope: 35,
    gravity: 9.81,
    jumpHeight: 0.80,
    coyote: 0.15,
    jumpBuffer: 0.15,
    terminal: 20,
    airAccel: 6,
    mantleMin: 0.5,
    mantleMax: 1.335,        // the Skywright mantle clip's own ledge
    mantleIn: 0.37,          // where the clip ends: 0.82 m forward of a start 0.45 m before the lip
    mantleTime: (h) => 1.2 + (2.33 - 1.2) * clamp((h - 0.5) / (1.335 - 0.5), 0, 1),
    pushSpeed: 0.6,
    pushPalm: 0.309,         // the push clip's palm plane in front of the origin
    pushPalmY: 0.82,
    pushTurn: 60,            // degrees a second the push can turn
    climb: {
        standoff: 0.30,      // the capsule's middle in front of the rung plane while on the trellis
        rise: 0.42128,       // the climb_up / climb_down loop's travel
        loop: 1.4,
        onBottom: 51 / 30, offTop: 236 / 30, onTop: 234 / 30, offBottom: 59 / 30,   // the clips' own frame counts
        loopsToTop: 5,       // the clips' 5 loops on a 17-rung trellis
        roofBack: 0.42,      // the capsule's middle on the roof, behind the rung plane
        footBack: 0.42,      // in front of it at the bottom
        lineUp: 0.005,       // the climb down starts only this close to the trellis's middle at its top (lined up)
        lineUpSpeed: 0.8,    // lining up there is walked, no faster than a walk (the proof's walk)
    },
};

const UP = [0, 1, 0];
const CONTACT_TOLERANCE = 0.0002;

export class Controller {
    constructor(world, opts = {}) {
        this.w = world;
        this.o = { ...DEFAULTS, ...opts, climb: { ...DEFAULTS.climb, ...(opts.climb ?? {}) } };
        this.r = this.o.radius;
        this.h = this.o.height;
        this.pos = [0, 0, 0];       // the feet: the capsule's lowest point
        this.vel = [0, 0, 0];       // relative to the ride frame, world axes
        this.yaw = 0;
        this.mode = 'air';
        this.grounded = false;
        this.groundId = -1;
        this.groundNormal = [0, 1, 0];
        this.groundKind = null;
        this.frame = WORLD_FRAME;
        this.frames = new Map([['world', WORLD_FRAME]]);
        this.frameOf = () => 'world';
        this.leftAt = -1e9;      // when the feet last left the ground (walking off, not jumping)
        this.pressedAt = -1e9;   // when jump was last pressed
        this.t = 0;
        this.visOff = 0; this.visVel = 0;    // drawn height offset smoothing step pops
        this.camOff = 0; this.camVel = 0;    // the same for the camera, slower
        this.events = [];
        this.depth = 0;
        this.descent = null;                 // action taken, still walking to the top rung
        this.task = null;                     // mantle, climb or push in progress
        this.blockedBy = null;
        this.stepWall = null;
        this.local = [0, 0, 0]; this.prevLocal = [0, 0, 0];
        this.localYaw = 0; this.prevLocalYaw = 0;
        this.lastMove = 0;
        this.mask = CHAR_MASK;
    }

    /** Ride frames, and which frame a collider belongs to. */
    setFrames(frames, frameOf) {
        this.frames = new Map([['world', WORLD_FRAME], ...frames.map((f) => [f.id, f])]);
        this.frameOf = frameOf;
    }

    get centre() { return [this.pos[0], this.pos[1] + this.h / 2, this.pos[2]]; }
    centreAt(feet) { return [feet[0], feet[1] + this.h / 2, feet[2]]; }
    feetOf(c) { return [c[0], c[1] - this.h / 2, c[2]]; }

    place(feet, yaw = this.yaw, frameId = null) {
        this.pos = feet.slice();
        this.armUntil = 0;
        this.descent = null;
        this.stepWall = null;
        this.yaw = yaw;
        this.vel = [0, 0, 0];
        this.task = null;
        this.mode = 'air';
        this.r = this.o.radius;
        this.frame = frameId ? this.frames.get(frameId) : WORLD_FRAME;
        this.settle();
        this.local = toLocal(this.frame.pose, this.pos);
        this.prevLocal = this.local.slice();
        this.localYaw = this.yaw - this.frameHeading();
        this.prevLocalYaw = this.localYaw;
        this.visOff = 0; this.visVel = 0;
        this.camOff = 0; this.camVel = 0;
    }

    frameHeading(F = this.frame) { return F === WORLD_FRAME ? 0 : headingOfQ2(F.pose.rot); }

    log(type, data = {}) { this.events.push({ t: +this.t.toFixed(5), type, ...data }); }

    // ---------------------------------------------------------------- queries
    sweep(fromC, toC, r = this.r, mask = this.mask) { return this.w.sweepCapsule(fromC, toC, r, this.h, mask); }

    // Check both jambs at the depth where the hand would touch. At an entrance
    // the child's centre can still be outside the doorway. During a wall slide
    // the remaining travel gives the direction through the opening.
    narrowGap(centre, contact, travel, up, mask) {
        const forward = normH(travel), across = norm(cross(up, forward));
        const depth = Math.max(0, dot(sub(contact, centre), forward)) + 2 * this.o.skin;
        const at = add(centre, mul(forward, depth));
        // Both contacts reserve a skin of clearance for the slide.
        const width = 2 * (this.o.runningArms.radius + this.o.skin);
        const left = this.w.ray(at, add(at, mul(across, width)), mask);
        if (!left.hit) return false;
        const right = this.w.ray(at, sub(at, mul(across, width)), mask);
        return right.hit && left.fraction + right.fraction <= 1 && dot(left.normal, right.normal) < -0.5;
    }

    /** Moves the capsule's centre by disp, sliding along what it meets. Returns the new centre and the hits. */
    slide(c, disp, horizontalOnly, mask = this.mask, r = this.r, U = [0, 1, 0], armY = null) {
        const flatten = (n) => { const d = dot(n, U); const p = sub(n, mul(U, d)); return len(p) > 1e-9 ? norm(p) : [0, 0, 0]; };
        let pos = c.slice();
        let rem = disp.slice();
        const hits = [];
        let first = null;
        for (let i = 0; i < 4; i++) {
            const L = len(rem);
            if (L < 1e-7) break;
            const to = add(pos, rem);
            let hit = this.sweep(pos, to, r, mask);
            if (armY !== null) {
                // Sweep the running hands at their actual height. The main capsule can
                // be a step higher to test a sill, which must not lift this lateral probe.
                const hands = [pos[0], armY, pos[2]];
                const arm = this.w.sweepSphere(hands, [to[0], armY, to[2]], this.o.runningArms.radius, mask);
                if (arm.hit && Math.abs(arm.normal[1]) < 0.5 && (!hit.hit || arm.fraction < hit.fraction) &&
                    !this.narrowGap(hands, arm.point, rem, U, mask)) {
                    hit = { ...arm, armY };
                }
            }
            if (!hit.hit) { pos = to; break; }
            const travel = Math.max(0, hit.fraction * L - this.o.skin);
            pos = add(pos, mul(rem, travel / L));
            hits.push(hit);
            let n = hit.normal;
            if (horizontalOnly) {
                if (len(sub(n, mul(U, dot(n, U)))) < 0.05) { rem = [0, 0, 0]; break; }   // a floor or ceiling met while moving flat: stop
                n = flatten(n);
            }
            rem = mul(rem, 1 - travel / L);
            rem = sub(rem, mul(n, dot(rem, n)));
            if (first && dot(rem, first) < -1e-9) {
                const crease = norm(cross(first, n));
                rem = mul(crease, dot(rem, crease));
                if (horizontalOnly) rem = sub(rem, mul(U, dot(rem, U)));
            }
            first = first ?? n;
            // A short accelerating step can start inside the clearance margin.
            // Pushing it back out on every blocked tick causes a 2 mm bounce.
            if (horizontalOnly && L <= 3 * this.o.skin && travel === 0 && len(rem) < 1e-6) break;
            // keep a hair's clearance along the surface's normal
            pos = add(pos, mul(n, this.o.skin * 0.5));
        }
        return { pos, hits };
    }

    /** Is this down-sweep hit ground to stand on? 'stable', 'edge' (the rim of a walkable top), 'crease'
     * (between two steep faces whose sum is walkable), 'steep' or null. */
    /** A surface's tilt, measured against the ride frame's own up (a rolling deck's steps stay steps). */
    tiltHere(n) {
        const F = this.frame;
        return tiltOf(F === WORLD_FRAME ? n : dirToLocal(F.pose, n));
    }

    classify(hit, c, r = this.r) {
        if (!hit || !hit.hit) return null;
        const max = this.o.maxSlope + 0.5;
        const tiltOf = (n) => this.tiltHere(n);
        if (tiltOf(hit.normal) <= max) return 'stable';
        const hp = hit.point;
        const U = this.upDir();
        let away = sub(hp, c); away = sub(away, mul(U, dot(away, U)));
        if (len(away) > 1e-6) {
            away = norm(away);
            const o = add(hp, mul(away, 0.02));
            const ray = this.w.ray(add(o, mul(U, 0.05)), add(o, mul(U, -0.05)), this.mask);
            if (ray.hit && tiltOf(ray.normal) <= max) return 'edge';
        }
        // between two steep faces
        const cs = this.w.contacts(add(c, mul(U, -this.o.skin * 2)), r, this.h, this.mask);
        let sum = [0, 0, 0], n = 0;
        for (const k of cs) if (dot(k.normal, U) > 0.05) { if (tiltOf(k.normal) <= max) return 'stable'; sum = add(sum, k.normal); n++; }
        if (n >= 2 && tiltOf(sum) <= max) return 'crease';
        return 'steep';
    }

    /** Walkable floor right under the capsule's axis, within 3 cm, while a steep face holds it off it by a hair
     * (the foot of a steep ramp): it stands there rather than flickering between standing and falling. */
    floorUnder(reach = 0.03) {
        const f = this.pos, U = this.upDir();
        const ray = this.w.ray(add(f, mul(U, 0.02)), add(f, mul(U, -reach)), this.mask);
        if (ray.hit && this.tiltHere(ray.normal) <= this.o.maxSlope + 0.5) return ray;
        return null;
    }

    /** Pushes the capsule out of anything it's inside. Returns the deepest it was. */
    depenetrate(r = this.r, mask = this.mask) {
        let worst = 0;
        for (let i = 0; i < 4; i++) {
            const c = this.centre;
            const cs = this.w.contacts(c, r, this.h, mask);
            let deepest = null;
            for (const k of cs) if (k.depth > CONTACT_TOLERANCE && (!deepest || k.depth > deepest.depth)) deepest = k;
            if (!deepest) break;
            worst = Math.max(worst, deepest.depth);
            this.pos = add(this.pos, mul(deepest.normal, deepest.depth + this.o.skin * 0.5));
        }
        return worst;
    }

    // ---------------------------------------------------------------- the step
    /**
     * One physics step. input: { wish: [x, z] (m/s, relative to the ride frame, world axes), yaw (deg) or null,
     * jump and action (pressed this step), climb (-1, 0, 1 on the trellis), release (let go of a push or climb) }.
     * The frames must already be at this step's poses.
     */
    step(dt, input = {}) {
        this.t += dt;
        let wish = input.wish ?? [0, 0];
        this.carry(dt);
        // the controls were read before the deck turned this step: turn them with it, so a walk on the deck
        // keeps its heading on the deck
        if (this.frame !== WORLD_FRAME) {
            const turn = this.frame.turn();
            if (turn !== 0) {
                const v = qRot(qYaw(turn), [wish[0], 0, wish[1]]);
                wish = [v[0], v[2]];
                input = { ...input, wish, yaw: input.yaw === undefined || input.yaw === null ? input.yaw : wrapDeg(input.yaw + turn) };
            }
        }
        // something moving may have come into us (a docking hull): out first
        this.depenetrate(this.task?.kind === 'climb' ? this.o.climbRadius : this.r, this.task?.mask ?? this.mask);
        if (input.jump) this.pressedAt = this.t;
        const before = this.pos.slice();
        const wasTask = !!this.task;
        this.liningUp = false;
        if (this.task || this.mode !== 'ground') this.descent = null;
        if (this.task) this.stepTask(dt, input);
        else if (this.mode === 'ground') this.stepGround(dt, input, wish);
        else this.stepAir(dt, input, wish);
        // Measure every solid, including the barrel during its coordinated push.
        // A slide mask omits the moving barrel; the finished pose must still clear it.
        const r = this.task?.kind === 'climb' ? this.task.r ?? this.o.climbRadius : this.r;
        this.depth = this.w.depth(this.centre, r, this.h, this.mask);
        // At an acute bank or wall seam, projecting out of one face can push the
        // capsule back into its neighbour. Keep the reachable part of the step.
        if (this.depth > CONTACT_TOLERANCE && !wasTask && !this.task &&
            this.w.depth(this.centreAt(before), r, this.h, this.mask) <= CONTACT_TOLERANCE) {
            const attempted = this.pos;
            const contacts = this.w.contacts(this.centre, r, this.h, this.mask);
            let clear = 0, blocked = 1;
            for (let i = 0; i < 12; i++) {
                const t = (clear + blocked) / 2;
                const point = this.centreAt(lerp(before, attempted, t));
                if (this.w.depth(point, r, this.h, this.mask) <= CONTACT_TOLERANCE) clear = t;
                else blocked = t;
            }
            this.pos = lerp(before, attempted, clear);
            this.depth = this.w.depth(this.centre, r, this.h, this.mask);
            for (const contact of contacts) {
                const inward = dot(this.vel, contact.normal);
                if (contact.depth > 0 && inward < 0) this.vel = sub(this.vel, mul(contact.normal, inward));
            }
        }
        this.lastMove = len(sub(this.pos, before));
        this.prevLocal = this.local;
        this.local = toLocal(this.frame.pose, this.pos);
        this.prevLocalYaw = this.localYaw;
        this.localYaw = wrapDeg(this.yaw - this.frameHeading());
        // drawn height: a critically damped spring takes up step pops (never the slope)
        const w = 28, wc = 9;
        this.visVel += (-2 * w * this.visVel - w * w * this.visOff) * dt;
        this.visOff += this.visVel * dt;
        if (Math.abs(this.visOff) < 1e-5 && Math.abs(this.visVel) < 1e-4) { this.visOff = 0; this.visVel = 0; }
        this.camVel += (-2 * wc * this.camVel - wc * wc * this.camOff) * dt;
        this.camOff += this.camVel * dt;
        if (Math.abs(this.camOff) < 1e-5 && Math.abs(this.camVel) < 1e-4) { this.camOff = 0; this.camVel = 0; }
    }

    carry(dt) {
        const F = this.frame;
        if (F === WORLD_FRAME) return;
        if (this.mode === 'air') {
            // in the air nothing holds the child to the deck's tilt: carry it by the deck's move and turn only
            // (a level frame), so a jump lands where it left even while the deck rolls
            const lv = (P) => ({ pos: P.pos, rot: qYaw(headingOfQ2(P.rot)) });
            this.pos = toWorld(lv(F.pose), toLocal(lv(F.prev), this.pos));
        } else {
            const l = toLocal(F.prev, this.pos);
            this.pos = toWorld(F.pose, l);
        }
        const turn = F.turn();
        if (turn !== 0) {
            this.yaw = wrapDeg(this.yaw + turn);
            const v = qRot(qYaw(turn), this.vel);
            this.vel = v;
        }
    }

    /** Changes ride frame, keeping the world velocity. */
    switchFrame(F, dt) {
        if (F === this.frame) return;
        const p = this.pos;
        const vOld = this.frame === WORLD_FRAME ? [0, 0, 0] : this.frame.velocityAt(p, dt);
        const vNew = F === WORLD_FRAME ? [0, 0, 0] : F.velocityAt(p, dt);
        this.vel = add(this.vel, sub(vOld, vNew));
        this.log('frame', { from: this.frame.id, to: F.id });
        this.frame = F;
    }

    frameOfId(id) { return this.frames.get(this.frameOf(id)) ?? WORLD_FRAME; }

    land(hit, kind, dt) {
        const wasAir = this.mode !== 'ground';
        this.mode = 'ground';
        this.grounded = true;
        this.groundId = hit.id;
        this.groundNormal = hit.normal;
        this.groundKind = kind;
        this.switchFrame(this.frameOfId(hit.id), dt);
        if (wasAir) {
            this.vel[1] = 0;
            this.log('land', { kind, id: hit.id });
            if (this.t - this.pressedAt <= this.o.jumpBuffer + 1e-6) this.jump('buffered');
        }
    }

    jump(why) {
        this.stepWall = null;
        this.vel[1] = Math.sqrt(2 * this.o.gravity * this.o.jumpHeight);
        this.mode = 'air';
        this.grounded = false;
        this.leftAt = -1e9;
        this.pressedAt = -1e9;
        this.log('jump', { why });
    }

    /** Up for walking: the ride frame's own up on a deck (it rolls a few degrees), else the world's. */
    upDir() { return this.frame === WORLD_FRAME ? [0, 1, 0] : dirToWorld(this.frame.pose, [0, 1, 0]); }
    /** A point's height up the frame we stand on. */
    upOf(p) { return this.frame === WORLD_FRAME ? p[1] : toLocal(this.frame.pose, p)[1]; }

    // A rounded foot may meet the low front of a kerb before reaching its
    // bevel. Measure the bevel from the floor the child was standing on.
    raisedLip(hit, feet, move, U) {
        const o = this.o;
        const inward = norm(sub(mul(U, dot(hit.normal, U)), hit.normal));
        if (dot(move, inward) <= 0) return null;
        const floor = this.floorUnder(o.stepUp + 0.01);
        if (!floor) return null;
        const upTo = (p, height) => add(p, mul(U, height - this.upOf(p)));
        // The centre ray can see the streambed while the round foot is still on a stone.
        const floorY = this.upOf(floor.point);
        const base = floor.id === this.groundId ? floorY : Math.max(floorY, this.upOf(feet) - o.skin);
        const ankle = upTo(feet, base + 0.07);
        const front = this.w.sweepSphere(ankle, add(ankle, mul(inward, this.r + len(move) + 0.06)), 0.04, this.mask);
        // A continuous hill has no vertical face at ankle height.
        if (!front.hit || front.id !== hit.id || Math.abs(dot(front.normal, U)) >= 0.4) return null;
        const level = upTo(hit.point, base + o.stepUp + 0.003);
        const bevel = this.w.ray(level, add(level, mul(inward, this.r)), this.mask);
        if (!bevel.hit || bevel.id !== hit.id || this.tiltHere(bevel.normal) > o.maxSlope + 0.5) return null;
        const normal = norm(sub(bevel.normal, mul(U, dot(bevel.normal, U))));
        const check = sub(sub(bevel.point, mul(normal, 0.06)), feet);
        return { id: hit.id, pos: feet, normal, check, checkedAt: this.t };
    }

    // Hold the measured face while the rounded foot brushes its edge. Lateral
    // travel rechecks the high cap, so a shortened or tapering kerb lets go.
    slideAlongLip(move, U) {
        const wall = this.stepWall;
        if (!wall) return move;
        const delta = sub(this.pos, wall.pos), into = dot(move, wall.normal);
        if (into < 0 && Math.abs(dot(delta, wall.normal)) <= 0.06 &&
            Math.abs(this.upOf(this.pos) - this.upOf(wall.pos)) <= 0.08) {
            if (len(delta) <= this.r / 2 && this.t - wall.checkedAt < 0.20) return sub(move, mul(wall.normal, into));
            const sample = add(this.pos, wall.check);
            const top = this.w.sweepSphere(add(sample, mul(U, 0.23)), add(sample, mul(U, 0.028)), 0.03, this.mask);
            if (top.hit && top.id === wall.id) {
                wall.pos = this.pos.slice();
                wall.checkedAt = this.t;
                return sub(move, mul(wall.normal, into));
            }
        }
        this.stepWall = null;
        return move;
    }

    stepGround(dt, input, wish) {
        const o = this.o;
        if (input.jump) { this.descent = null; this.jump('pressed'); this.stepAir(dt, input, wish, true); return; }
        // A press applies only to the pose the player saw. No buffering or repeating at the next obstacle.
        if (input.action) {
            this.findAction()?.start();
            if (this.task) return;
        }
        // Keep the ordinary walk to the top rung. Without a press, stop there
        // and never continue lining up once the player lets go of the stick.
        const descent = this.descent;
        const speed = Math.hypot(...wish);
        const atTop = descent ? this.roofTrellis(descent.tr.face) :
            speed >= 0.05 ? this.roofTrellis(normH([wish[0], 0, wish[1]])) : null;
        if (descent && (atTop?.tr !== descent.tr || this.t > descent.until)) this.descent = null;
        else if (atTop?.lined) {
            if (descent) {
                this.descent = null;
                this.startClimbDown(descent.tr, atTop.spot);
                return;
            }
            // A walk request also turns the child, even when the feet stop.
            if (input.yaw == null) input = { ...input, yaw: headingOf(wish[0], wish[1]) };
            wish = [0, 0];
        } else if (atTop) {
            this.liningUp = true;
            const lu = this.lineUpWish(atTop, descent ? o.climb.lineUpSpeed : speed, dt);
            wish = lu.wish;
            input = { ...input, yaw: lu.yaw };
        }
        this.vel[0] = wish[0];
        this.vel[2] = wish[1];
        this.vel[1] = 0;
        if (input.yaw !== undefined && input.yaw !== null) this.yaw = input.yaw;
        else if (Math.hypot(wish[0], wish[1]) > 0.05) this.yaw = headingOf(wish[0], wish[1]);
        const U = this.upDir();
        const along = (c, d) => add(c, mul(U, d));
        // the step in the deck's own plane, at the same speed
        let disp = [wish[0] * dt, 0, wish[1] * dt];
        const dl = len(disp);
        if (dl > 1e-9) { disp = sub(disp, mul(U, dot(disp, U))); const l2 = len(disp); if (l2 > 1e-9) disp = mul(disp, dl / l2); }
        disp = this.slideAlongLip(disp, U);
        const c0 = this.centre;
        const before0 = this.pos.slice();
        const ground0 = this.upOf(before0) - o.skin;   // the feet float a skin above the ground
        // 1. up by a step
        const up = this.sweep(c0, along(c0, o.stepUp));
        let lift = up.hit ? Math.max(0, up.fraction * o.stepUp - o.skin) : o.stepUp;
        let c1 = along(c0, lift);
        // 2. forward, sliding along walls
        const arms = o.runningArms;
        // The running arms still extend past the capsule during the stop blend.
        if (arms && (input.runRequested || Math.hypot(...wish) > arms.walkSpeed)) this.armUntil = this.t + 0.15;
        const armY = arms && this.t <= this.armUntil ? before0[1] + arms.height : null;
        let fwd = this.slide(c1, disp, true, this.mask, this.r, U, armY);
        // The speculative step-up can clip a shop sign while the child's head clears it.
        // Take the full, unraised path only when the entire real capsule clears that sweep.
        if (lift > 0 && fwd.hits.some(hit => hit.point[1] >= before0[1] + this.h - o.skin)) {
            const flat = this.slide(c0, disp, true, this.mask, this.r, U, armY);
            if (flat.hits.length === 0) {
                fwd = flat;
                c1 = c0;
                lift = 0;
            }
        }
        // Only the barrel responds to walking contact.
        if (this.trigger(fwd.hits, wish, dt)) return;
        // 3. down onto the ground
        const horiz = len(sub(fwd.pos, c1));
        const down = lift + o.stepDown + horiz * Math.tan(o.maxSlope * DEG) + o.skin * 3;
        const dh = this.sweep(fwd.pos, along(fwd.pos, -down));
        let landed = false;
        if (dh.hit) {
            const land = along(fwd.pos, -(dh.fraction * down - o.skin));
            let kind = this.classify(dh, land);
            // never higher than a step: a rim (a hit on a corner) above a step, or a landing above a step plus
            // what a walkable slope adds, means the way is blocked (heights up the frame we stand on)
            const onCorner = this.tiltHere(dh.normal) > o.maxSlope + 0.5;
            let flatMove = disp;
            if (dl > 1e-7 && this.upOf(dh.point) > ground0 + o.skin * 2) {
                const wall = this.raisedLip(dh, before0, disp, U);
                if (wall && dot(disp, wall.normal) < 0) {
                    this.stepWall = wall;
                    flatMove = sub(disp, mul(wall.normal, dot(disp, wall.normal)));
                    kind = 'steep';
                }
            }
            if (kind && kind !== 'steep') {
                if (onCorner && this.upOf(dh.point) > ground0 + o.stepUp + 0.002) kind = 'steep';
                if (!onCorner && this.upOf(this.feetOf(land)) - o.skin > ground0 + o.stepUp + 0.002 + horiz * Math.tan(o.maxSlope * DEG)) kind = 'steep';
            }
            if (kind && kind !== 'steep') {
                this.pos = this.feetOf(land);
                this.land(dh, kind, dt);
                landed = true;
            } else {
                // the step would put us on steep ground or too high: walk flat instead, the face as a wall
                const flat = this.slide(c0, flatMove, true, this.mask, this.r, U, armY);
                if (this.trigger(flat.hits, wish, dt)) return;
                const pd = o.stepDown + o.skin;
                const d2 = this.sweep(flat.pos, along(flat.pos, -pd));
                this.pos = this.feetOf(flat.pos);
                const k2 = this.classify(d2, flat.pos);
                if (d2.hit && k2 && k2 !== 'steep') {
                    this.pos = this.feetOf(along(flat.pos, -(d2.fraction * pd - o.skin)));
                    this.land(d2, k2, dt);
                    landed = true;
                } else {
                    // A rounded foot can touch the bevel of a doorstep first. If a
                    // walkable floor still supports the foot within one down-step,
                    // stay on that contact and slide off its rim with the next stride.
                    const under = this.floorUnder(pd);
                    if (under && d2.hit && dot(d2.normal, U) > 0.05) {
                        this.pos = this.feetOf(along(flat.pos, -(d2.fraction * pd - o.skin)));
                        this.land(under, 'edge', dt);
                        landed = true;
                    } else if (under && this.upOf(this.pos) - this.upOf(under.point) <= 0.03) {
                        this.land(under, 'stable', dt);
                        landed = true;
                    }
                }
                this.blockedBy = 'steep';
            }
        } else {
            // walked off a drop deeper than a step: start falling from where we are
            this.pos = this.feetOf(along(fwd.pos, -lift));
        }
        if (!landed) {
            this.mode = 'air';
            this.grounded = false;
            this.leftAt = this.t;
            this.vel[1] = 0;
            this.log('leave', { why: dh.hit ? 'steep' : 'drop' });
        }
        this.depenetrate();
        // drawn height: take up the part of the rise or fall that the ground's own slope doesn't explain (a step,
        // a rim), so the body and the camera glide over it; on a ramp nothing lags. All of it measured up the
        // frame we stand on, so a deck's roll isn't taken for a step.
        if (landed && this.mode === 'ground') {
            const dy = this.upOf(this.pos) - this.upOf(before0);
            // the slope is the surface right under the feet (a ray down the capsule's axis), not the contact's own
            // normal, which tilts as the capsule rolls over a step's rim
            const f = this.pos;
            const under = this.w.ray(along(f, 0.05), along(f, -0.4), this.mask);
            const F = this.frame;
            const toL = (v) => (F === WORLD_FRAME ? v : dirToLocal(F.pose, v));
            const nl = under.hit && this.tiltHere(under.normal) <= o.maxSlope + 0.5 && Math.abs(this.upOf(under.point) - this.upOf(f)) < 0.06 ? toL(under.normal) : [0, 1, 0];
            const moved = toL(sub(this.pos, before0));
            const expected = nl[1] > 0.3 ? -(nl[0] * moved[0] + nl[2] * moved[2]) / nl[1] : 0;
            const excess = dy - expected;
            if (Math.abs(excess) > 1e-4) { this.visOff -= excess; this.camOff -= excess; }
        }
    }

    stepAir(dt, input, wish, justJumped = false) {
        const o = this.o;
        if (!justJumped && input.jump && this.t - this.leftAt <= o.coyote + 1e-6) { this.jump('coyote'); }
        // steer a little toward the wish
        const want = [wish[0], wish[1]];
        const dv = [want[0] - this.vel[0], want[1] - this.vel[2]];
        const dl = Math.hypot(dv[0], dv[1]);
        const most = o.airAccel * dt;
        if (dl > most) { dv[0] *= most / dl; dv[1] *= most / dl; }
        if (Math.hypot(wish[0], wish[1]) > 0.05) { this.vel[0] += dv[0]; this.vel[2] += dv[1]; }
        if (input.yaw !== undefined && input.yaw !== null) this.yaw = input.yaw;
        // exact parabola between steps
        const vy0 = this.vel[1];
        let vy1 = Math.max(-o.terminal, vy0 - o.gravity * dt);
        const dy = (vy0 + vy1) / 2 * dt;
        const disp = [this.vel[0] * dt, dy, this.vel[2] * dt];
        const res = this.slide(this.centre, disp, false);
        this.pos = this.feetOf(res.pos);
        this.vel[1] = vy1;
        for (const hit of res.hits) {
            if (hit.normal[1] < -0.3 && this.vel[1] > 0) { this.vel[1] = 0; this.log('ceiling'); }
            if (hit.normal[1] < 0.6) {
                // a wall: lose the speed into it
                const nh = normH(hit.normal);
                const into = this.vel[0] * nh[0] + this.vel[2] * nh[2];
                if (into < 0) { this.vel[0] -= nh[0] * into; this.vel[2] -= nh[2] * into; }
            }
        }
        // ground under us?
        if (this.vel[1] <= 0) {
            const c = this.centre;
            const probe = o.skin * 3 + 0.01;
            const dh = this.sweep(c, add(c, [0, -probe, 0]));
            const kind = this.classify(dh, c);
            if (dh.hit && kind && kind !== 'steep') {
                this.pos = this.feetOf(add(c, [0, -(dh.fraction * probe - o.skin), 0]));
                this.land(dh, kind, dt);
            } else if (this.floorUnder()) {
                this.land(this.floorUnder(), 'stable', dt);
            } else if (dh.hit && kind === 'steep') {
                // slide down steep ground: keep only the part of the velocity along it
                const n = dh.normal;
                const into = dot(this.vel, n);
                if (into < 0) this.vel = sub(this.vel, mul(n, into));
            }
        }
        // in the air: keep the frame only while above it
        if (this.mode === 'air' && this.frame !== WORLD_FRAME && !this.frame.contains(this.pos)) this.switchFrame(WORLD_FRAME, dt);
        this.depenetrate();
    }

    // ---------------------------------------------------------------- what walking into things starts
    trigger(hits, wish, dt) {
        if (!hits.length || Math.hypot(...wish) < 0.05) return false;
        const wdir = normH([wish[0], 0, wish[1]]);
        for (const hit of hits) {
            if (this.w.tagOf(hit.id) !== 'barrel') continue;
            if (hit.armY !== undefined) {
                // A sleeve brushing a barrel should slide past it.
                const from = [this.pos[0], hit.armY, this.pos[2]];
                const reach = this.o.runningArms.radius + Math.hypot(...wish) * dt + this.o.skin;
                const ahead = this.w.ray(from, add(from, mul(wdir, reach)), this.mask);
                if (!ahead.hit || ahead.id !== hit.id) continue;
            }
            if (this.startPush(this.w.infoOf(hit.id).barrel, wdir)) return true;
        }
        return false;
    }

    // The button and E use this same priority list. Each offer checks the current pose
    // and returns a deferred start, so asking what to show never starts a move.
    availableAction() { return this.findAction()?.kind ?? null; }

    findAction() {
        if (this.mode !== 'ground' || this.task || this.descent) return null;
        const facing = dirOf(this.yaw);
        // Reach just past the running hands, even at an angle. Lift the probe off
        // the floor so a rolling deck or a seam cannot hide the face ahead.
        const from = add(this.centre, mul(this.upDir(), 0.08));
        const hit = this.sweep(from, add(from, mul(facing, 0.20)));
        return this.ladderAction(hit, facing) ?? this.ledgeAction(hit, facing);
    }

    ladderAction(hit, facing) {
        const down = this.roofTrellis(facing);
        if (down) return { kind: 'climb', ladder: down.tr, descending: true, start: () => {
            this.descent = { tr: down.tr, until: this.t + down.d / this.o.climb.lineUpSpeed + 0.5 };
        } };
        if (!hit.hit || this.w.tagOf(hit.id) !== 'trellis') return null;
        const tr = this.w.infoOf(hit.id).trellis;
        const local = toLocal(tr.pose, this.pos);
        if (local[2] < 0.05 || Math.abs(local[0]) > 0.35 || Math.abs(local[1]) > this.o.stepUp ||
            -dot(facing, tr.face) < Math.cos(45 * DEG)) return null;
        return { kind: 'climb', ladder: tr, descending: false, start: () => this.startClimbUp(tr) };
    }

    ledgeAction(hit, facing) {
        if (!hit.hit || lenH(hit.normal) <= 0.5 || -dot(facing, normH(hit.normal)) <= Math.cos(50 * DEG)) return null;
        const tag = this.w.tagOf(hit.id);
        if (tag === 'trellis' || tag === 'trellis-rail' || tag === 'barrel') return null;
        const plan = this.ledgeAt(hit);
        return plan ? { kind: 'mantle', point: [hit.point[0], plan.topY, hit.point[2]], start: () => this.startMantle(plan) } : null;
    }

    // ---------------------------------------------------------------- ledges
    /** Is there a ledge to climb onto here? Returns its plan, or null with the reason in this.lastLedge. */
    ledgeAt(hit) {
        const o = this.o;
        const feetY = this.pos[1];
        const into = mul(normH(hit.normal), -1);
        const p = hit.point;
        const probe = add(p, mul(into, 0.15));
        const top = this.w.ray([probe[0], feetY + o.mantleMax + 0.15, probe[2]], [probe[0], feetY + o.stepUp - 0.05, probe[2]], this.mask);
        if (!top.hit) return (this.lastLedge = { no: 'no top within reach' }, null);
        if (tiltOf(top.normal) > o.maxSlope + 0.5) return (this.lastLedge = { no: 'top too steep' }, null);
        const hgt = top.point[1] - feetY;
        if (hgt < o.mantleMin - 0.005 || hgt > o.mantleMax + 0.005) return (this.lastLedge = { no: `height ${hgt.toFixed(3)}` }, null);
        // the face's own line under the lip: the end is mantleIn past it, or nearer on a small top (a crate),
        // so long as the whole body stands on it
        const face = add(p, [0, 0, 0]);
        let reach = o.mantleIn + this.r;
        for (let k = 2; k <= 40; k++) {
            const d = k * 0.025;
            if (d > reach + this.r + 0.001) break;
            const q = add(face, mul(into, d));
            const g0 = this.w.ray([q[0], top.point[1] + 0.05, q[2]], [q[0], top.point[1] - 0.05, q[2]], this.mask);
            if (!g0.hit) { reach = Math.min(reach, d - 0.025 - this.r - 0.005); break; }
        }
        if (reach < this.r + 0.004) return (this.lastLedge = { no: 'top not deep enough' }, null);
        const endFeet = add([face[0], top.point[1] + o.skin, face[2]], mul(into, reach));
        // is there room to stand at the end?
        const endC = this.centreAt(endFeet);
        if (this.w.depth(endC, this.r, this.h, this.mask) > 0) return (this.lastLedge = { no: 'no room on top' }, null);
        // and is the ground there walkable, at the top's height?
        const g = this.w.ray(add(endC, [0, 0, 0]), add(endFeet, [0, -0.1, 0]), this.mask);
        if (!g.hit || Math.abs(g.point[1] - top.point[1]) > 0.06 || tiltOf(g.normal) > o.maxSlope + 0.5) return (this.lastLedge = { no: 'top not deep enough' }, null);
        // the way up: straight up beside the face, then over
        const c0 = this.centre;
        const riseTo = top.point[1] + 0.03 + this.h / 2;
        const upHit = this.sweep(c0, [c0[0], riseTo, c0[2]]);
        if (upHit.hit) return (this.lastLedge = { no: 'no headroom' }, null);
        const overHit = this.sweep([c0[0], riseTo, c0[2]], [endC[0], riseTo, endC[2]]);
        if (overHit.hit) return (this.lastLedge = { no: 'no way over' }, null);
        return { height: hgt, topY: top.point[1], start: this.pos.slice(), end: endFeet, into };
    }

    startMantle(plan) {
        const F = this.frame;
        const dur = this.o.mantleTime(plan.height);
        this.task = {
            kind: 'mantle', t: 0, dur, height: plan.height,
            start: toLocal(F.pose, plan.start), end: toLocal(F.pose, plan.end),
            topY: toLocal(F.pose, [plan.end[0], plan.topY, plan.end[2]])[1],
            yaw: headingOf(plan.into[0], plan.into[2]),
        };
        this.yaw = this.task.yaw;
        this.vel = [0, 0, 0];
        this.mode = 'mantle';
        this.log('mantle', { height: +plan.height.toFixed(3), dur: +dur.toFixed(3) });
        return true;
    }

    // ---------------------------------------------------------------- the trellis
    startClimbUp(tr) {
        const c = this.o.climb;
        this.task = {
            kind: 'climb', tr, phase: 'on_bottom', t: 0, u: 0, r: this.o.climbRadius, loopT: 0,
            from: this.pos.slice(), yaw: headingOf(-tr.face[0], -tr.face[2]),
        };
        this.mode = 'climb';
        this.vel = [0, 0, 0];
        this.log('climb', { phase: 'on_bottom', dur: c.onBottom });
        return true;
    }

    /** Down from the roof: from the lined-up spot (spot, where the climb up ends) when given, else from here. */
    startClimbDown(tr, spot = null) {
        const c = this.o.climb;
        this.task = {
            kind: 'climb', tr, phase: 'on_top', t: 0, u: tr.climbEnd ?? c.rise * c.loopsToTop, r: this.o.climbRadius, loopT: 0,
            from: spot ? [spot[0], this.pos[1], spot[2]] : this.pos.slice(), yaw: headingOf(-tr.face[0], -tr.face[2]),
        };
        this.mode = 'climb';
        this.vel = [0, 0, 0];
        this.log('climb', { phase: 'on_top', dur: c.onTop });
        return true;
    }

    /**
     * On the roof near the trellis's top, facing the edge above it? Returns { tr, spot, d, lined }: spot is
     * the trellis's middle at its top, where the climb up ends and the climb down starts; lined when the feet are
     * there (within climb.lineUp).
     */
    roofTrellis(facing) {
        const tr = this.w.infoOf(this.groundId)?.roofOf;
        if (!tr) return null;
        const spot = toWorld(tr.pose, [0, tr.top, -this.o.climb.roofBack]);
        const d = Math.hypot(spot[0] - this.pos[0], spot[2] - this.pos[2]);
        if (d > 0.8) return null;
        if (dot(facing, tr.face) < Math.cos(50 * DEG)) return null;
        return { tr, spot, d, lined: d <= this.o.climb.lineUp };
    }

    /**
     * The step that lines the child up at the trellis's top: straight toward the spot, at walking speed, arriving on it exactly. Facing the spot while it is ahead (toward the edge); when it is
     * behind, still facing the edge, as a child steps back into place rather than turning round.
     */
    lineUpWish(down, speed, dt) {
        const to = [down.spot[0] - this.pos[0], down.spot[2] - this.pos[2]];
        const d = Math.hypot(to[0], to[1]);
        const dir = d > 1e-9 ? [to[0] / d, to[1] / d] : [down.tr.face[0], down.tr.face[2]];
        const v = Math.min(speed, this.o.climb.lineUpSpeed, d / dt);
        const ahead = dir[0] * down.tr.face[0] + dir[1] * down.tr.face[2] >= 0;
        const yaw = ahead ? headingOf(dir[0], dir[1]) : headingOf(down.tr.face[0], down.tr.face[2]);
        return { wish: [dir[0] * v, dir[1] * v], yaw };
    }

    // ---------------------------------------------------------------- the barrel
    startPush(b, wdir) {
        const toB = normH(sub(b.pos, this.pos));
        if (dot(wdir, toB) < Math.cos(45 * DEG)) return false;
        this.task = { kind: 'push', b, dir: toB, t: 0, settle: 0, mask: this.mask & ~G.BARREL, moved: 0 };
        this.mode = 'push';
        this.vel = [0, 0, 0];
        this.yaw = headingOf(toB[0], toB[2]);
        b.pushing = true;
        this.log('push', { barrel: b.name });
        return true;
    }

    // ---------------------------------------------------------------- tasks run step by step
    stepTask(dt, input) {
        const k = this.task;
        if (k.kind === 'mantle') return this.stepMantle(dt);
        if (k.kind === 'climb') return this.stepClimb(dt, input);
        if (k.kind === 'push') return this.stepPush(dt, input);
    }

    stepMantle(dt) {
        const k = this.task;
        const F = this.frame;
        k.t += dt;
        const s = Math.min(1, k.t / k.dur);
        const a = 0.55;
        const lift = k.topY + 0.03;
        let l;
        if (s < a) {
            const u = smooth(s / a);
            l = [k.start[0], k.start[1] + (lift - k.start[1]) * u, k.start[2]];
        } else {
            const u = smooth((s - a) / (1 - a));
            l = [k.start[0] + (k.end[0] - k.start[0]) * u, lift + (k.end[1] - lift) * u, k.start[2] + (k.end[2] - k.start[2]) * u];
        }
        this.pos = toWorld(F.pose, l);
        if (s >= 1) {
            this.task = null;
            this.mode = 'ground';
            this.log('mantle-end');
            // settle onto the top
            this.settle();
        }
    }

    stepClimb(dt, input) {
        const k = this.task;
        const c = this.o.climb;
        const tr = k.tr;
        const F = tr.pose;
        const loopTop = tr.climbEnd ?? c.rise * c.loopsToTop;
        const hang = (u) => toWorld(F, [0, u, c.standoff]);
        const roof = toWorld(F, [0, tr.top + this.o.skin, -c.roofBack]);
        // the height the feet clear the top by going over it: tr.top is measured from the trellis's foot, so it is
        // taken in the trellis's frame (a trellis standing on paving or a step has its roof that much higher)
        const topY = toWorld(F, [0, tr.top + 0.02, 0])[1];
        k.t += dt;
        this.yaw = k.yaw;
        const done = (phase, dur) => k.t >= dur - 1e-9;
        if (k.phase === 'on_bottom') {
            const s = smooth(k.t / c.onBottom);
            this.pos = lerp(k.from, hang(0), s);
            if (done('on_bottom', c.onBottom)) this.nextPhase('up');
        } else if (k.phase === 'up' || k.phase === 'down' || k.phase === 'hold') {
            const want = input.climb ?? 0;
            const dir = k.auto ?? want;
            // a loop, once started, finishes (the clip can't stop half-way through a reach? it can: the
            // clip simply stops; the controller holds the body where it is)
            if (dir !== 0) {
                const rate = c.rise / c.loop;
                k.u = clamp(k.u + dir * rate * dt, 0, loopTop);
                k.moving = dir;
            } else k.moving = 0;
            this.pos = hang(k.u);
            if (dir > 0 && k.u >= loopTop - 1e-9) this.nextPhase('off_top');
            else if (dir < 0 && k.u <= 1e-9) this.nextPhase('off_bottom');
        } else if (k.phase === 'off_top') {
            // up at the loop's own speed, easing to the top, and over onto the roof; the move over begins before
            // the rise ends, so the body never stops between them (a stop reads as a hitch)
            const s = k.t / c.offTop;
            const start = hang(loopTop);
            const T1 = 0.62 * c.offTop, v0 = c.rise / c.loop;
            let y;
            if (s < 0.62) y = hermite(start[1], topY, T1 * v0, 0, s / 0.62);
            else y = topY + (roof[1] - topY) * smooth((s - 0.62) / 0.38);
            const h = smooth((s - 0.5) / 0.5);
            const above = toWorld(F, [0, 0, c.standoff]);
            this.pos = [above[0] + (roof[0] - above[0]) * h, y, above[2] + (roof[2] - above[2]) * h];
            if (done('off_top', c.offTop)) this.endClimb(roof, 'top');
        } else if (k.phase === 'on_top') {
            // a little lift, back over the edge, then down to the top loop's spot, arriving at the loop's own speed
            const s = k.t / c.onTop;
            const end = hang(loopTop);
            const v0 = c.rise / c.loop, T3 = 0.65 * c.onTop;
            const h = smooth(s / 0.45);
            const from = k.from;
            let y;
            if (s < 0.35) y = from[1] + (topY - from[1]) * smooth(s / 0.12);
            else y = hermite(topY, end[1], 0, -T3 * v0, (s - 0.35) / 0.65);
            this.pos = [from[0] + (end[0] - from[0]) * h, y, from[2] + (end[2] - from[2]) * h];
            if (done('on_top', c.onTop)) { k.u = loopTop; this.nextPhase('down'); }
        } else if (k.phase === 'off_bottom') {
            const s = smooth(k.t / c.offBottom);
            const foot = toWorld(F, [0, this.o.skin, c.footBack]);
            this.pos = lerp(hang(0), foot, s);
            if (done('off_bottom', c.offBottom)) this.endClimb(foot, 'bottom');
        }
    }

    nextPhase(p) {
        const k = this.task;
        this.log('climb', { phase: p, after: +k.t.toFixed(4) });
        k.phase = p;
        k.t = 0;
    }

    endClimb(feet, where) {
        this.log('climb-phase-end', { phase: this.task.phase, after: +this.task.t.toFixed(4) });
        this.pos = feet.slice();
        this.task = null;
        this.mode = 'ground';
        this.r = this.o.radius;
        this.log('climb-end', { where });
        this.settle();
    }

    stepPush(dt, input) {
        const k = this.task;
        const b = k.b;
        const o = this.o;
        const wish = input.wish ?? [0, 0];
        const ws = Math.hypot(wish[0], wish[1]);
        const wdir = ws > 0.05 ? [wish[0] / ws, 0, wish[1] / ws] : null;
        // Aim the palms at the drawn wood. A wider hoop lower down can touch the
        // capsule first, so sweep the entire body up to the intended hand position.
        const standoff = (dir) => {
            const palm = o.pushPalm + b.radiusToward(dir);
            const outer = Math.max(palm, b.maxRadius + this.r + o.skin * 2);
            const c = [b.pos[0], this.centre[1], b.pos[2]];
            const hit = this.w.sweepCapsule(sub(c, mul(dir, outer)), sub(c, mul(dir, palm)), this.r, this.h, G.BARREL);
            return hit.hit ? outer - (outer - palm) * hit.fraction : palm;
        };
        // first the hands come onto the barrel: a quarter second to step into the push spot, nothing moves yet
        if (k.settle < 0.25) {
            k.from = k.from ?? this.pos.slice();
            k.settle += dt;
            const target = sub([b.pos[0], k.from[1], b.pos[2]], mul(k.dir, standoff(k.dir)));
            this.pos = lerp(k.from, target, smooth(k.settle / 0.25));
            this.vel = [0, 0, 0];
            if (k.settle >= 0.25) { k.arrived = this.t; this.log('push-hands'); }
            return;
        }
        if (input.release || !wdir || dot(wdir, k.dir) < -0.3) return this.endPush(input.release ? 'let go' : !wdir ? 'stopped' : 'walked away');
        // turning: the push follows the way the child wants to go, slowly
        const want = headingOf(wdir[0], wdir[2]);
        const cur = headingOf(k.dir[0], k.dir[2]);
        const off = angleBetween(cur, want);
        let turned = cur;
        if (Math.abs(off) > 0.5 && dot(wdir, k.dir) > -0.3) {
            turned = cur + clamp(off, -o.pushTurn * dt, o.pushTurn * dt);
            const nd = dirOf(turned);
            const target = sub([b.pos[0], this.pos[1], b.pos[2]], mul(nd, standoff(nd)));
            const sw = this.sweep(this.centre, this.centreAt(target), this.r, k.mask);
            if (!sw.hit) { k.dir = nd; this.pos = target; }
        }
        this.yaw = headingOf(k.dir[0], k.dir[2]);
        // forward: the barrel first, then the child behind it
        const forward = dot(wdir, k.dir) > 0.5 ? o.pushSpeed * dt : 0;
        let moved = 0;
        if (forward > 0) {
            const bAllowed = b.sweepAllowed(k.dir, forward);
            const cFrom = this.centre;
            const cTo = add(cFrom, mul(k.dir, bAllowed));
            const cs = this.sweep(cFrom, cTo, this.r, k.mask);
            const cAllowed = cs.hit ? Math.max(0, cs.fraction * bAllowed - o.skin) : bAllowed;
            moved = Math.min(bAllowed, cAllowed);
            if (moved > 1e-6) {
                b.moveBy(mul(k.dir, moved));
                this.pos = add(this.pos, mul(k.dir, moved));
            }
        }
        // keep the palms on the barrel
        const want2 = sub([b.pos[0], this.pos[1], b.pos[2]], mul(k.dir, standoff(k.dir)));
        const corr = sub(want2, this.pos);
        if (len(corr) > 1e-6) {
            const sw = this.sweep(this.centre, this.centreAt(want2), this.r, k.mask);
            if (!sw.hit) this.pos = want2;
        }
        k.moved += moved;
        k.blocked = forward > 0 && moved < forward * 0.5;
        this.vel = mul(k.dir, moved / dt);
    }

    endPush(why) {
        const b = this.task.b;
        b.pushing = false;
        this.task = null;
        this.mode = 'ground';
        this.vel = [0, 0, 0];
        this.log('push-end', { why });
        this.settle();
    }

    /** Puts the feet onto the ground right under them (after a task or a placement). */
    settle() {
        const o = this.o;
        this.r = this.o.radius;
        this.depenetrate();
        const c = this.centre;
        const probe = o.stepDown + o.skin * 3;
        const dh = this.sweep(c, add(c, [0, -probe, 0]));
        const kind = this.classify(dh, c);
        if (dh.hit && kind && kind !== 'steep') {
            this.pos = this.feetOf(add(c, [0, -(dh.fraction * probe - o.skin), 0]));
            this.mode = 'ground';
            this.grounded = true;
            this.groundId = dh.id;
            this.groundNormal = dh.normal;
            this.groundKind = kind;
            this.frame = this.frameOfId(dh.id);
        } else {
            this.mode = 'air';
            this.grounded = false;
        }
    }
}

function headingOfQ2(q) { const f = qRot(q, [0, 0, 1]); return headingOf(f[0], f[2]); }

/** Cubic Hermite from a to b with end slopes ma and mb (per unit of t), t from 0 to 1. */
function hermite(a, b, ma, mb, t) {
    t = clamp(t, 0, 1);
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb;
}
