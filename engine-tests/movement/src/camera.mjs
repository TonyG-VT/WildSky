// camera.mjs: the follow camera, with no engine in it. Behind and above the child, it swings round behind only
// while the child walks away from it, glides back behind in about half a second when the child walks after a
// drag (the user's Riverheart rule, 2026-11-30), and pulls in when something comes between.
//
// On a ride frame (the ferry) it lives in the frame's level copy: the frame's position and heading, never its roll
// or pitch, so the horizon stays level and the deck's sailing never reads as camera lag. Its height can be eased
// with a time constant (the research's 1.5 s low-pass) so the deck's heave doesn't bob the picture. It is updated
// after the frames and the child have moved, every drawn frame.
import { G } from './ammo-world.mjs';
import { add, sub, mul, len, norm, dirOf, toWorld, toLocal, qYaw, headingOfQ, wrapDeg, angleBetween, headingOf, DEG, clamp, IDENTITY } from './math.mjs';

export const CAM_MASK = G.STATIC | G.FERRY | G.TRELLIS | G.DOCK;

export class FollowCamera {
    constructor(world, opts = {}) {
        this.w = world;
        // M1's bakery rig: 3 m behind and 2 m above the feet, a 22 mm lens (about 57 degrees tall)
        // indoors (the walk-in research's "indoor auto" rig): closer and higher than outside, so the room's walls
        // stay behind the camera; rooms are boxes in a frame's own coordinates
        this.o = { distance: 3.0, height: 2.0, look: 0.9, fov: 57, swing: 2.2, back: 0.5, heave: 1.5, radius: 0.18, margin: 0.08, out: 2.0,
            indoorDistance: 1.5, indoorHeight: 1.65, rooms: [], minBoom: 0.95, ...opts };
        this.indoor = 0;
        this.pitchExtra = 0;
        this.pitchVel = 0;
        this.yawOff = 0; this.yawOffVel = 0; this.wayYaw = 0; this.wayPitch = 0;
        this.yaw = 0;          // heading the camera looks along, in the frame's level copy
        this.drag = 0;         // yaw the player dragged, eased away when walking
        this.pitchDrag = 0;
        this.dist = this.o.distance;
        this.frameId = null;
        this.hy = null;        // eased height of the target, in the level frame
        this.pose = null;
    }

    level(F) { return !F || F.id === 'world' ? IDENTITY : { pos: F.pose.pos, rot: qYaw(headingOfQ(F.pose.rot)) }; }
    levelAt(F, framePose) { return !F || F.id === 'world' ? IDENTITY : { pos: framePose.pos, rot: qYaw(headingOfQ(framePose.rot)) }; }

    /** Starts behind the child. */
    reset(target) {
        this.frameId = target.frame?.id ?? 'world';
        const lv = this.levelAt(target.frame, target.framePose);
        const l = toLocal(lv, target.pos);
        this.yaw = target.yaw - (this.frameId === 'world' ? 0 : headingOfQ(lv.rot));
        this.hy = l[1];
        this.hv = 0;
        this.drag = 0;
        this.dist = Math.hypot(this.o.distance, this.o.height - this.o.look);
        this.look = l;
    }

    /** One drawn frame. target: { pos (drawn feet, world), yaw (world), moving, movingAway, frame, framePose }. */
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
            this.yaw = wrapDeg(this.yaw + oldH - newH);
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
        // swing round behind only while walking away from the camera, or while something blocks the boom (then
        // behind the child is where it came from: open ground)
        if (target.moving) {
            const off = angleBetween(this.yaw, charYaw);
            const away = Math.max(0, Math.cos(off * DEG), this.blocked ? 0.4 : 0);
            this.yaw = wrapDeg(this.yaw + off * (1 - Math.exp(-dt * o.swing * away)));
            // a drag eases away in about half a second once the child walks
            this.drag *= Math.exp(-dt / (o.back / 3));
            this.pitchDrag *= Math.exp(-dt / (o.back / 3));
        }
        if (input.dragYaw) this.drag = wrapDeg(this.drag + input.dragYaw);
        if (input.dragPitch) this.pitchDrag = clamp(this.pitchDrag + input.dragPitch, -20, 25);
        const yaw = this.yaw + this.drag;
        // something to keep in view beside the child (the barrel it pushes): the look point moves toward it and
        // the camera rises, so the body doesn't cover it; eased in and out over about half a second
        this.focusB = this.focusB ?? 0;
        this.focusB += ((target.focus ? 1 : 0) - this.focusB) * (1 - Math.exp(-dt / 0.35));
        if (target.focus) this.focusL = fid === 'world' ? target.focus : toLocal(lv, target.focus);
        const fb = this.focusB * this.focusB * (3 - 2 * this.focusB);
        const lookL = [l[0], this.hy + o.look, l[2]];
        if (this.focusL && fb > 1e-4) { lookL[0] += (this.focusL[0] - l[0]) * 0.5 * fb; lookL[2] += (this.focusL[2] - l[2]) * 0.5 * fb; }
        const back = mul(dirOf(yaw), -1);
        // inside a room? ease toward the indoor rig over about half a second
        let inside = false;
        for (const room of o.rooms) {
            if ((room.frame ?? 'world') !== fid) continue;
            const q = fid === 'world' ? target.pos : toLocal(target.framePose, target.pos);
            if (q[0] > room.min[0] && q[0] < room.max[0] && q[2] > room.min[2] && q[2] < room.max[2] && q[1] > room.min[1] - 0.3 && q[1] < room.max[1]) inside = true;
        }
        this.indoor += ((inside ? 1 : 0) - this.indoor) * (1 - Math.exp(-dt / 0.35));
        const b = this.indoor * this.indoor * (3 - 2 * this.indoor);
        const dist0 = o.distance + (o.indoorDistance - o.distance) * b;
        const hgt0 = o.height + (o.indoorHeight - o.height) * b + 0.9 * fb;
        const pitch0 = Math.atan2(hgt0 - o.look, dist0) / DEG + this.pitchDrag;
        const full = Math.hypot(dist0, hgt0 - o.look);
        const lookW = toWorld(lv, lookL);
        // keep out of things: a sphere swept from the look point outward. A wider sphere sees a doorway or a wall
        // coming and sets where the boom eases to (on a spring); a narrow one is the hard limit it never passes, so
        // the camera is never inside anything. When the boom would come
        // closer than o.minBoom (a doorway behind the child, a wall at its back), the camera cranes up instead,
        // looking down over the child, so it never ends up against the child's head.
        const boomAt = (p) => {
            const d = norm(add(mul(back, Math.cos(p * DEG)), [0, Math.sin(p * DEG), 0]));
            const wantA = toWorld(lv, add(lookL, mul(d, full)));
            const hard = this.w.sweepSphere(lookW, wantA, o.radius, CAM_MASK);
            const soft = this.w.sweepSphere(lookW, wantA, o.radius + 0.14, CAM_MASK);
            const softLen = soft.hit ? soft.fraction * full - o.margin : full;
            return { d, hard: hard.hit ? Math.max(0.3, hard.fraction * full - o.margin) : Infinity, soft: Math.max(0.3, softLen) };
        };
        let extraWant = 0;
        const need = Math.min(o.minBoom, full);
        let pick = boomAt(pitch0 + this.pitchExtra);
        if (Math.min(pick.soft, pick.hard) < need) {
            let best = null;
            for (const add2 of [0, 12, 24, 36, 48]) {
                const pp = Math.min(78, pitch0 + add2);
                const b2 = boomAt(pp);
                if (!best || Math.min(b2.soft, b2.hard) > Math.min(best.b.soft, best.b.hard) + 0.05) best = { add2: pp - pitch0, b: b2 };
                if (Math.min(b2.soft, b2.hard) >= need) { best = { add2: pp - pitch0, b: b2 }; break; }
            }
            extraWant = best.add2;
        } else if (this.pitchExtra > 0) {
            // come back down only where the lower boom is clear too
            const lower = boomAt(pitch0 + Math.max(0, this.pitchExtra - 12));
            extraWant = Math.min(lower.soft, lower.hard) >= need ? 0 : this.pitchExtra;
        }
        const wp = 6;
        this.pitchVel += (-2 * wp * this.pitchVel - wp * wp * (this.pitchExtra - extraWant)) * dt;
        this.pitchExtra = Math.max(0, this.pitchExtra + this.pitchVel * dt);
        const pitch = pitch0 + this.pitchExtra;
        pick = boomAt(pitch);
        const dirL = pick.d;
        const hardLen = pick.hard, softLen = pick.soft;
        // outdoors, a boom blocked by more than half a metre swings the camera round behind the child
        this.blocked = softLen < full - 0.5 && this.indoor < 0.5;
        // the wider sphere only looks ahead: it never pulls the boom under 1.2 m by itself (grazing a wall's end
        // it would bring the camera to the child's head); only the hard limit may
        const boomTo = Math.min(Math.max(softLen, Math.min(1.2, full)), hardLen, full);
        const wk = 7;   // rad/s: settles in about half a second
        this.distVel = this.distVel ?? 0;
        this.distVel += (-2 * wk * this.distVel - wk * wk * (this.dist - boomTo)) * dt;
        this.dist += this.distVel * dt;
        // the hard limit keeps the camera's 0.18 m ball plus 8 cm off everything; the boom may pass it by up to
        // 12 cm while the spring pulls in (still 14 cm clear), so a small intrusion eases in instead of snapping
        if (this.dist > hardLen + 0.12) { this.dist = hardLen + 0.12; this.distVel = Math.min(0, this.distVel); this.clamped = (this.clamped ?? 0) + 1; }
        // never inside the child: closer than 0.6 m to the look point, the camera lifts above its head instead
        const camL = add(add(lookL, mul(dirL, this.dist)), [0, Math.max(0, 0.6 - this.dist), 0]);
        const pos = toWorld(lv, camL);
        this.pose = { pos, look: lookW, up: [0, 1, 0], fov: o.fov, yaw: wrapDeg(yaw + this.lastHeading), pitch: -pitch };
        return this.pose;
    }
}

/** How much of the child the camera sees: the share of 32 points on its capsule that are in the picture and not
 * hidden by anything (the Feel gate asks for at least 30% in 99.5% of frames). */
export function visibleShare(world, pose, feet, { r = 0.28, h = 1.25, aspect = 16 / 9, mask = CAM_MASK } = {}) {
    const f = norm(sub(pose.look, pose.pos));
    const right = norm([f[2], 0, -f[0]]);
    const up = [right[1] * f[2] - right[2] * f[1], right[2] * f[0] - right[0] * f[2], right[0] * f[1] - right[1] * f[0]];
    const tanV = Math.tan((pose.fov / 2) * DEG), tanH = tanV * aspect;
    let seen = 0, n = 0;
    for (let ring = 0; ring < 4; ring++) {
        const y = 0.1 + (ring / 3) * (h - 0.2);
        for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            const p = [feet[0] + Math.cos(ang) * r * 0.9, feet[1] + y, feet[2] + Math.sin(ang) * r * 0.9];
            n++;
            const d = sub(p, pose.pos);
            const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
            if (z <= 0.05) continue;
            const x = (d[0] * right[0] + d[1] * right[1] + d[2] * right[2]) / z;
            const yy = (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / z;
            if (Math.abs(x) > tanH || Math.abs(yy) > tanV) continue;
            const ray = world.ray(pose.pos, p, mask);
            if (ray.hit && ray.fraction < 0.98) continue;
            seen++;
        }
    }
    return seen / n;
}
