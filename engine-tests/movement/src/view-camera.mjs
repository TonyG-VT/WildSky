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
// Walls, the deck's level frame, the height spring and the crane steps are the follow camera's own
// (engine-tests/movement/src/camera.mjs), unchanged, except that looking up never cranes: the boom just comes in
// along the ground.
import { CAM_MASK } from './camera.mjs';
import { add, mul, norm, dirOf, toWorld, toLocal, qYaw, headingOfQ, wrapDeg, angleBetween, DEG, clamp, IDENTITY } from './math.mjs';

export const DISTANCES = [3.5, 4.25, 5.0];
const TILT = 18.7;   // degrees down from the camera to the aim point at the default tilt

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
    reset(target) {
        this.fallLedge = false;
        this.fallAim = 0;
        this.frameId = target.frame?.id ?? 'world';
        const lv = this.levelAt(target.frame, target.framePose);
        const l = toLocal(lv, target.pos);
        this.baseYaw = wrapDeg(target.yaw - (this.frameId === 'world' ? 0 : headingOfQ(lv.rot)));
        this.baseVel = 0;
        this.charPrev = null;
        this.lookYaw = 0; this.lookVel = 0; this.tilt = 0; this.tiltVel = 0; this.settling = false;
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

    // The wide sweep gives the existing distance spring time to pull in before a
    // corner or a projecting sign crosses the narrow safety sweep. Forecast the
    // current arc for half a second, without steering the player or the camera.
    clearanceAhead(look, yaw, pitch, full, dt, turningInPlace) {
        const previous = this.previousMotion;
        const spin = previous ? clamp(angleBetween(previous.yaw, yaw) / dt, -this.o.vmax, this.o.vmax) : 0;
        this.previousMotion = { look, yaw, spin };
        if (!previous) return full;
        const velocity = look.map((value, i) => (value - previous.look[i]) / dt);
        if (Math.hypot(...velocity) <= 0.05 && Math.abs(spin) <= 1) return full;

        // When turning in cramped quarters, the ordinary 0.8 m forecast floor
        // can hold the eye outside an approaching beam until the hard cast hits.
        const tightPivot = turningInPlace && this.dist < 0.85 && Math.abs(spin) > 1 &&
            Math.hypot(velocity[0], velocity[2]) < 0.05;
        const forecastFloor = tightPivot ? 0.55 : 0.8;
        const acceleration = clamp((spin - previous.spin) / dt, -720, 720);
        const limit = Math.max(120, Math.abs(spin));
        const interval = 1 / 12;
        const source = [...look];
        let angle = 0, omega = spin, clearance = full;
        for (let i = 0; i < 6; i++) {
            const next = clamp(omega + acceleration * interval, -limit, limit);
            angle += (omega + next) * interval / 2;
            omega = next;
            const c = Math.cos(angle * DEG), s = Math.sin(angle * DEG);
            source[0] += (c * velocity[0] + s * velocity[2]) * interval;
            source[1] += velocity[1] * interval;
            if (this.fallLedge) source[1] -= 9.81 * (i + 0.5) * interval * interval;
            source[2] += (c * velocity[2] - s * velocity[0]) * interval;
            const back = mul(dirOf(yaw + angle), -Math.cos(pitch * DEG));
            const direction = add(back, [0, Math.sin(pitch * DEG), 0]);
            const end = add(source, mul(direction, full));
            const hit = this.w.sweepSphere(source, end, this.o.radius + 0.14, CAM_MASK);
            if (hit.hit) {
                clearance = Math.min(clearance, Math.max(forecastFloor, hit.fraction * full - this.o.margin));
                if (clearance === forecastFloor) break;
            }
        }
        return clearance;
    }

    /** One drawn frame. target: { pos (drawn feet, world), yaw (world), moving, turning, frame, framePose };
     * input: { lookYaw, lookPitch } in degrees since the last frame, held (a mouse button is down on the picture). */
    update(dt, target, input = {}) {
        const o = this.o;
        const F = target.frame;
        const fid = F?.id ?? 'world';
        const lv = this.levelAt(F, target.framePose);
        if (this.pose === null) this.reset(target);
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
        if (o.heave > 0 && fid !== 'world') { this.hy += (l[1] - this.hy) * (1 - Math.exp(-dt / o.heave)); this.hv = 0; }
        else {
            const w = 12;
            this.hv = this.hv ?? 0;
            this.hv += (-2 * w * this.hv - w * w * (this.hy - l[1])) * dt;
            this.hy += this.hv * dt;
        }

        // behind the child: follow its own (smooth) turning exactly; a facing that jumps (faster than o.follow) is
        // eased round to instead, so it never jumps the picture
        const dChar = this.charPrev === null ? 0 : angleBetween(this.charPrev, charYaw);
        this.charPrev = charYaw;
        if (Math.abs(dChar) <= o.follow * dt) this.baseYaw = wrapDeg(this.baseYaw + dChar);
        const rest = angleBetween(this.baseYaw, charYaw);
        if (rest !== 0 || this.baseVel !== 0) {
            const b = this.ease(rest, this.baseVel, dt);
            this.baseYaw = wrapDeg(this.baseYaw + b.step);
            this.baseVel = b.vel;
        }

        // the player's look, only while a mouse button is held on the picture
        const base = Math.atan2(o.height - o.look, o.distance) / DEG;
        const held = Boolean(input.held);
        if (input.lookYaw) this.lookYaw = wrapDeg(this.lookYaw + input.lookYaw);
        if (input.lookPitch) this.tilt = clamp(this.tilt + input.lookPitch, -o.up - base, o.down - base);
        if (held || input.lookYaw || input.lookPitch) { this.settling = false; this.lookVel = 0; this.tiltVel = 0; }
        // walking or turning with the mouse let go: back behind the child and to the default tilt, eased
        else if ((target.moving || target.turning) && (this.lookYaw !== 0 || this.tilt !== 0)) this.settling = true;
        if (this.settling) {
            const y = this.ease(angleBetween(this.lookYaw, 0), this.lookVel, dt);
            this.lookYaw = wrapDeg(this.lookYaw + y.step);
            this.lookVel = y.vel;
            const t = this.ease(-this.tilt, this.tiltVel, dt);
            this.tilt += t.step;
            this.tiltVel = t.vel;
            if (this.lookYaw === 0 && this.tilt === 0 && this.lookVel === 0 && this.tiltVel === 0) this.settling = false;
        }

        const yaw = wrapDeg(this.baseYaw + this.lookYaw);
        // looking up, the aim rises to 0.9 m above the chest (above the head), so the child sits low in the picture
        // and the view past it is open; at the default tilt it stays on the chest
        const upShare = clamp(-this.tilt / (o.up + base), 0, 1);
        const lookL = [l[0], this.hy + o.look + 0.9 * upShare, l[2]];
        const back = mul(dirOf(yaw), -1);
        const pitch0 = base + this.tilt;
        const full = Math.hypot(o.distance, o.height - o.look);
        this.frames = (this.frames ?? 0) + 1;
        const lookW = toWorld(lv, lookL);
        // keep out of things: a sphere swept from the look point outward (the follow camera's rules)
        const boomAt = (p) => {
            const d = norm(add(mul(back, Math.cos(p * DEG)), [0, Math.sin(p * DEG), 0]));
            const wantA = toWorld(lv, add(lookL, mul(d, full)));
            const hard = this.w.sweepSphere(lookW, wantA, o.radius, CAM_MASK);
            const soft = this.w.sweepSphere(lookW, wantA, o.radius + 0.14, CAM_MASK);
            const softLen = soft.hit ? soft.fraction * full - o.margin : full;
            return { d, hard: hard.hit ? Math.max(0, hard.fraction * full - o.margin) : Infinity, soft: Math.max(0.3, softLen) };
        };
        // a wall or a hill at the child's back: crane up rather than come close, unless the player is looking up
        const lookingUp = this.tilt < -0.5;
        let extraWant = 0;
        const need = Math.min(o.minBoom, full);
        const checkedPitch = pitch0 + this.pitchExtra;
        let pick = boomAt(checkedPitch);
        if (!lookingUp && Math.min(pick.soft, pick.hard) < need) {
            let best = null;
            for (const add2 of [0, 12, 24, 36, 48]) {
                const pp = Math.min(78, pitch0 + add2);
                const b2 = pp === checkedPitch ? pick : boomAt(pp);
                if (!best || Math.min(b2.soft, b2.hard) > Math.min(best.b.soft, best.b.hard) + 0.05) best = { add2: pp - pitch0, b: b2 };
                if (Math.min(b2.soft, b2.hard) >= need) { best = { add2: pp - pitch0, b: b2 }; break; }
            }
            extraWant = best.add2;
        } else if (!lookingUp && this.pitchExtra > 0) {
            const lower = boomAt(pitch0 + Math.max(0, this.pitchExtra - 12));
            extraWant = Math.min(lower.soft, lower.hard) >= need ? 0 : this.pitchExtra;
        }
        const wp = 6;
        this.pitchVel += (-2 * wp * this.pitchVel - wp * wp * (this.pitchExtra - extraWant)) * dt;
        this.pitchExtra = Math.max(0, this.pitchExtra + this.pitchVel * dt);
        const pitch = pitch0 + this.pitchExtra;
        // Most frames keep the same crane angle. Reuse both solved sphere casts.
        if (pitch !== checkedPitch) pick = boomAt(pitch);
        const dirL = pick.d;
        const hardLen = pick.hard, softLen = pick.soft;
        this.fallLedge = this.leavingLedge(target);
        const turningInPlace = target.turning && !target.moving && !held && !this.settling;
        const rawAhead = this.clearanceAhead(lookW, wrapDeg(yaw + this.lastHeading), pitch, full, dt, turningInPlace);
        // A grazing wide sweep can briefly lose the wall at a triangle joint.
        // Confirm that it is clear for a second sample before releasing the spring.
        const soft = softLen >= full - 1e-4 ? Math.min(softLen, this.prevSoft ?? softLen) : softLen;
        const forecast = !target.moving && rawAhead >= full - 1e-4
            ? (rawAhead + (this.prevAhead ?? rawAhead)) / 2 : rawAhead;
        this.prevSoft = softLen;
        this.prevAhead = rawAhead;
        const boomTo = Math.min(Math.max(soft, Math.min(0.8, full)), hardLen, forecast);

        // With the boom extended, turning around a wall can swing the eye
        // several metres into its path. Pull into a forecast obstruction faster
        // than the usual half-second extension, keeping the hard sweep authoritative.
        const closing = (Math.abs(this.previousMotion.spin) > 25 || this.fallLedge) && forecast < soft - 0.1 &&
            this.dist > 0.6 * full && this.dist > boomTo + 0.1;
        const wk = closing ? 14 : 7;
        this.distVel = this.distVel ?? 0;
        const acceleration = -2 * wk * this.distVel - wk * wk * (this.dist - boomTo);
        this.distVel += (closing ? Math.max(-95, acceleration) : acceleration) * dt;
        this.dist += this.distVel * dt;
        // The reference allowed 12 cm beyond an 8 cm margin. On Haven that put the
        // camera ball 3.56 cm into a wall. Retain its spring until the last centimetre.
        const hardStop = hardLen + o.margin - 0.01;
        if (this.dist > hardStop) { this.dist = hardStop; this.distVel = Math.min(0, this.distVel); }
        // On a short boom, lift above the head only as far as both the eye's
        // upward path and the raised boom clear the world (including low beams).
        const pos = toWorld(lv, add(lookL, mul(dirL, this.dist)));
        if (this.dist < 0.6) {
            const lift = 0.6 - this.dist;
            const raised = [pos[0], pos[1] + lift, pos[2]];
            const ceiling = this.w.sweepSphere(pos, raised, o.radius, CAM_MASK);
            if (ceiling.hit) raised[1] = pos[1] + Math.max(0, lift * ceiling.fraction - 0.01);
            if (raised[1] > pos[1] && !this.w.sweepSphere(lookW, raised, o.radius, CAM_MASK).hit)
                pos[1] = raised[1];
        }
        const manual = input.held || Math.abs(this.tilt) >= 0.5 || Math.abs(this.lookYaw) >= 0.5;
        const tightFall = this.fallLedge && target.fallSpeed > 1.25 && Math.min(this.dist, forecast) < 0.97 * full;
        const aim = this.fallLook(dt, pos, lookW, target.pos[1] + o.look, tightFall, manual);
        this.pose = { pos, look: aim, up: [0, 1, 0], fov: o.fov, yaw: wrapDeg(yaw + this.lastHeading), pitch: -(pitch + this.fallAim),
            dist: this.dist, full, tilt: this.tilt, lookYaw: this.lookYaw, settling: this.settling, baseVel: this.baseVel,
            behind: wrapDeg(this.baseYaw + this.lastHeading), dt, frame: this.frames };
        return this.pose;
    }
}
