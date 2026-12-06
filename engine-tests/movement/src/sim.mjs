// sim.mjs: the proof's world on a fixed physics step: the course, the ferry's frame, the child's controller.
// The Node tests and the page both drive it one step at a time from their game clock.
import { AmmoWorld } from './ammo-world.mjs';
import { buildCourse } from './course.mjs';
import { Controller } from './controller.mjs';
import { toWorld, toLocal, qMul, qYaw, headingOfQ, wrapDeg, lerp } from './math.mjs';
import { WORLD_FRAME } from './frames.mjs';

export const STEP = 1 / 60;

export class Sim {
    constructor(Ammo, { trellisGlb, barrelGlb, ferry = 'sail', lurchAt = null, dockAt = null, controller = {} } = {}) {
        this.w = new AmmoWorld(Ammo);
        this.course = buildCourse(this.w, { trellisGlb, barrelGlb, ferry, lurchAt, dockAt });
        this.ch = new Controller(this.w, controller);
        this.ch.setFrames(this.course.frames, this.course.frameOf);
        this.t = 0;
        this.steps = 0;
        this.course.update(0);
        this.course.update(0);
    }

    get ferry() { return this.course.frames[0]; }
    frame(id) { return id === 'world' || !id ? WORLD_FRAME : this.course.frames.find((f) => f.id === id); }

    /** Puts the child at a named spot (or { pos, yaw, frame }). */
    place(spot) {
        const s = typeof spot === 'string' ? this.course.spots[spot] : spot;
        if (!s) throw new Error(`no spot ${spot}`);
        const F = this.frame(s.frame);
        const pos = F === WORLD_FRAME ? s.pos.slice() : toWorld(F.pose, s.pos);
        const yaw = F === WORLD_FRAME ? s.yaw : wrapDeg(s.yaw + headingOfQ(F.pose.rot));
        this.ch.place([pos[0], pos[1] + 0.02, pos[2]], yaw, s.frame ?? null);
        return this;
    }

    /** One physics step: the frames move to the new time, then the child. */
    step(input = {}) {
        this.t += STEP;
        this.steps++;
        this.course.update(this.t);
        this.ch.step(STEP, input);
        return this.ch;
    }

    /** Where the child is drawn at game time tDraw (between the last two steps): in its frame, interpolated. */
    drawnPose(tDraw) {
        const ch = this.ch;
        const F = ch.frame;
        const a = Math.max(0, Math.min(1, 1 - (this.t - tDraw) / STEP));
        const l = lerp(ch.prevLocal, ch.local, a);
        l[1] += ch.visOff - (ch.grounded && ch.mode === 'ground' ? ch.o.skin : 0);
        const pose = F === WORLD_FRAME ? { pos: [0, 0, 0], rot: [0, 0, 0, 1] } : F.poseAt(tDraw);
        const yawL = ch.prevLocalYaw + wrapDeg(ch.localYaw - ch.prevLocalYaw) * a;
        const fh = F === WORLD_FRAME ? 0 : headingOfQ(pose.rot);
        // the camera follows its own, slower smoothing of step pops
        const lc = [l[0], l[1] - ch.visOff + ch.camOff, l[2]];
        return { pos: toWorld(pose, l), camPos: toWorld(pose, lc), yaw: wrapDeg(yawL + fh), framePose: pose };
    }
}
