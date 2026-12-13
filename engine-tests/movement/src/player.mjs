// player.mjs: what the child's controls ask of the controller. Keys walk the way they point (seen from the
// camera); a click or tap walks a path found by the nav grid. Ledges and the trellis need a separate Action press.
// The library's walker (rh-walker 1.0.0) steers both: eased turns, speeding up and
// braking, arriving exactly. It runs in the ride frame's own coordinates, so a path on the deck stays on the deck.
//
// A click's route goes through three states: 'walk' (the walker follows the corners up to the next link),
// 'link' (walking into the trellis, toward its top edge, or into the barrel until the controller takes hold),
// and 'task' (the controller climbs, mantles or pushes). After a task the route is planned again from where the
// child is, so it never walks back to a corner it has passed.
import { Walker } from '../library/rh-walker/walker.mjs';
import { NavGrid } from './nav.mjs';
import { G } from './ammo-world.mjs';
import { CHAR_MASK } from './controller.mjs';
import { toLocal, toWorld, dirToWorld, dirToLocal, qYaw, headingOf, headingOfQ, dirOf, normH, wrapDeg, sub, mul, dot, IDENTITY } from './math.mjs';
import { WORLD_FRAME } from './frames.mjs';

const levelOf = (F) => (F === WORLD_FRAME ? IDENTITY : { pos: F.pose.pos, rot: qYaw(headingOfQ(F.pose.rot)) });

export class Player {
    constructor(sim, { walk = 0.8, run = 3.5 } = {}) {
        this.sim = sim;
        this.walkSpeed = walk;
        this.runSpeed = run;
        this.walker = new Walker(null, { height: 1.25, stride: walk, turnRate: 300, turnEase: 1500, speedUp: 0.28 });
        this.keys = null;
        this.running = false;
        this.jumpNext = false;
        this.actionNext = false;
        this.route = null;
        this.navs = new Map();
        this.events = [];
        this.frameId = 'world';
        this.syncFromController(true);
    }

    get ch() { return this.sim.ch; }

    nav(frameId) {
        let n = this.navs.get(frameId);
        if (n) return n;
        const sim = this.sim;
        if (frameId === 'world') {
            const tr = sim.course.trellis;
            const c = sim.ch.o.climb;
            const foot = toWorld(tr.pose, [0, 0, c.footBack]);
            const roof = toWorld(tr.pose, [0, tr.top, -c.roofBack]);
            // heights from the trellis's own frame (tr.top is measured from its foot, which may stand on paving)
            n = new NavGrid(sim.w, {
                bounds: { minX: -50, maxX: 102, minZ: -6, maxZ: 32 }, mask: CHAR_MASK & ~G.FERRY,
                links: [{ a: { x: foot[0], y: foot[1], z: foot[2] }, b: { x: roof[0], y: roof[1], z: roof[2] }, act: 'climb-up', back: 'climb-down', cost: 8 }],
            });
        } else {
            const F = sim.frame(frameId);
            n = new NavGrid(sim.w, { pose: () => F.pose, bounds: { minX: -7, maxX: 7, minZ: -2.5, maxZ: 2.5 }, cell: 0.1, mask: G.FERRY | G.THIN });
        }
        this.navs.set(frameId, n);
        return n;
    }

    log(type, data = {}) { this.events.push({ t: +this.sim.t.toFixed(5), type, ...data }); }

    // ---------------------------------------------------------------- input
    /** Held keys: a ground direction in world axes, already turned by the camera (null when none held). */
    setKeys(dir, running = false) {
        const l = dir ? Math.hypot(dir[0], dir[2]) : 0;
        this.keys = l > 1e-6 ? [dir[0] / l, 0, dir[2] / l] : null;
        this.running = running;
        if (this.keys && this.route) { this.log('keys-take-over'); this.route = null; }
    }
    jump() { this.jumpNext = true; }
    action() { this.actionNext = true; }

    /** A click or tap: { kind: 'ground'|'barrel'|'trellis', point (world), frame }. */
    click(hit) {
        const ch = this.ch;
        if (ch.task && ch.task.kind !== 'push') return null;
        if (ch.task?.kind === 'push') return null;
        if (hit.kind === 'barrel') {
            const b = this.sim.course.barrel;
            const away = normH(sub(b.pos, ch.pos));
            const spot = sub(b.pos, mul(away, 1.25));
            return this.goTo('world', { x: spot[0], y: b.pos[1], z: spot[2] }, { then: 'push', dir: away, push: 1.0 });
        }
        if (hit.kind === 'trellis') {
            const tr = this.sim.course.trellis;
            const onRoof = this.sim.w.infoOf(ch.groundId)?.roofOf === tr;
            if (onRoof) {
                const foot = toWorld(tr.pose, [0, 0, ch.o.climb.footBack + 0.4]);
                return this.goTo('world', { x: foot[0], y: foot[1], z: foot[2] });
            }
            const roof = toWorld(tr.pose, [0, tr.top, -ch.o.climb.roofBack - 0.3]);
            return this.goTo('world', { x: roof[0], y: roof[1], z: roof[2] });
        }
        const F = this.sim.frame(hit.frame);
        const p = F === WORLD_FRAME ? hit.point : toLocal(F.pose, hit.point);
        return this.goTo(hit.frame ?? 'world', { x: p[0], y: p[1], z: p[2] });
    }

    localPos(frameId) {
        const F = this.sim.frame(frameId);
        return F === WORLD_FRAME ? this.ch.pos.slice() : toLocal(F.pose, this.ch.pos);
    }

    goTo(frameId, goal, extra = {}) {
        this.keys = null;
        const here = this.localPos(frameId);
        const nav = this.nav(frameId);
        const res = nav.findPath({ x: here[0], y: here[1], z: here[2] }, goal);
        if (!res || !res.corners.length) {
            if (extra.then === 'push' && res) { this.route = { frame: frameId, goal, corners: [], i: 0, state: 'walk', ...extra, replans: extra.replans ?? 0, progress: { t: this.sim.t, pos: this.localPos(frameId) } }; this.toLink(); return this.route; }
            this.route = null; this.log('no-route'); return null;
        }
        this.route = { frame: frameId, goal, corners: res.corners, i: 0, state: 'walk', reachedGoal: res.reachedGoal, ...extra, replans: extra.replans ?? 0, progress: { t: this.sim.t, pos: this.localPos(frameId) } };
        this.log('route', { frame: frameId, corners: res.corners.length, reachedGoal: res.reachedGoal, opened: nav.lastOpened });
        this.startLeg();
        return this.route;
    }

    /** The walker takes the corners up to the next link. */
    startLeg() {
        const r = this.route;
        const leg = [];
        let k = r.i;
        for (; k < r.corners.length; k++) {
            const c = r.corners[k];
            if (c.act === 'climb-up' || c.act === 'climb-down') break;
            leg.push({ x: c.x, z: c.z });
        }
        r.legEnd = k;
        r.link = r.corners[k] ?? null;
        this.syncFromController(true);
        if (leg.length) this.walker.go(leg, null, 1);
        else { this.walker.halt(); this.legDone(); }
    }

    legDone() {
        const r = this.route;
        if (r.link) return this.toLink();
        if (r.then === 'push') return this.toLink();
        const p = this.localPos(r.frame);
        this.log('arrived', { reachedGoal: r.reachedGoal, d: +Math.hypot(p[0] - r.goal.x, p[2] - r.goal.z).toFixed(4) });
        this.route = null;
    }

    toLink() {
        const r = this.route;
        r.state = 'link';
        r.linkT = this.sim.t;
        const tr = this.sim.course.trellis;
        if (r.link?.act === 'climb-up') { r.linkDir = mul(tr.face, -1); r.climb = 1; }
        else if (r.link?.act === 'climb-down') { r.linkDir = tr.face.slice(); r.climb = -1; }
        else if (r.then === 'push') {
            const b = this.sim.course.barrel;
            r.linkDir = normH(sub(b.pos, this.ch.pos));
        }
    }

    syncFromController(force = false) {
        const ch = this.ch;
        const F = ch.frame;
        const l = F === WORLD_FRAME ? ch.pos : toLocal(F.pose, ch.pos);
        this.walker.x = l[0];
        this.walker.z = l[2];
        if (force || F.id !== this.frameId || ch.task) {
            this.walker.yaw = wrapDeg(ch.yaw - (F === WORLD_FRAME ? 0 : headingOfQ(F.pose.rot)));
            if (F.id !== this.frameId && this.route) { this.log('frame-change'); }
            this.frameId = F.id;
        }
    }

    // ---------------------------------------------------------------- each physics step
    input(dt) {
        const ch = this.ch;
        const w = this.walker;
        const F = ch.frame;
        const lv = levelOf(F);
        const jump = this.jumpNext;
        this.jumpNext = false;
        const action = this.actionNext;
        this.actionNext = false;
        w.fullSpeed = this.speedOverride ?? (this.running ? this.runSpeed : this.walkSpeed);
        this.syncFromController();
        const r = this.route;

        if (ch.task) {
            w.halt();
            if (r && r.state !== 'task') { r.state = 'task'; this.log('task', { kind: ch.task.kind }); }
            const k = ch.task;
            if (k.kind === 'climb') {
                let climb = 0;
                if (this.keys) { const into = -dot(this.keys, k.tr.face); climb = into > 0.3 ? 1 : into < -0.3 ? -1 : 0; }
                if (r) climb = r.climb ?? (k.phase === 'down' || k.phase === 'on_top' ? -1 : 1);
                return { wish: [0, 0], climb, jump };
            }
            if (k.kind === 'push') {
                if (r?.then === 'push') {
                    const blockedLong = k.blocked && this.sim.t - (k.arrived ?? this.sim.t) > 0.5;
                    if (k.moved >= r.push - 1e-6 || blockedLong) { r.pushed = k.moved; return { wish: [0, 0], release: true }; }
                    return { wish: [r.dir[0] * this.walkSpeed, r.dir[2] * this.walkSpeed] };
                }
                if (this.keys) return { wish: [this.keys[0] * this.walkSpeed, this.keys[2] * this.walkSpeed] };
                return { wish: [0, 0], release: true };
            }
            return { wish: [0, 0], jump };
        }

        if (r && r.state === 'task') {
            // the task is over
            if (r.then === 'push') { this.log('arrived', { what: 'push', moved: +(r.pushed ?? 0).toFixed(3) }); this.route = null; return { wish: [0, 0], jump }; }
            this.goTo(r.frame === 'ferry' && ch.frame.id !== 'ferry' ? ch.frame.id : r.frame, r.goal, { replans: r.replans });
            return { wish: [0, 0], jump };
        }

        if (r && r.state === 'link') {
            if (this.sim.t - r.linkT > 2.0) { this.log('link-failed'); this.route = null; return { wish: [0, 0], jump }; }
            const d = r.linkDir;
            return { wish: [d[0] * this.walkSpeed, d[2] * this.walkSpeed], yaw: headingOf(d[0], d[2]), jump, action };
        }

        if (this.keys) {
            const ld = dirToLocal(lv, this.keys);
            w.steer({ x: ld[0], z: ld[2] });
        } else if (!r && w.mode === 'keys') w.steer(null);

        const ev = w.update(dt);
        if (r && r.state === 'walk' && ev === 'arrived') {
            if (r.legEnd < r.corners.length && !r.link) { r.i = r.legEnd; this.startLeg(); }
            else this.legDone();
        }
        // stuck on the way? plan again once from here, then give up
        if (this.route && this.route.state === 'walk') {
            // progress is measured in the route's own frame: a sailing deck carries the child 3 m a second
            const q = this.route.progress;
            const here = this.localPos(this.route.frame);
            const moved = Math.hypot(here[0] - q.pos[0], here[2] - q.pos[2]);
            if (moved >= 0.2) this.route.progress = { t: this.sim.t, pos: here };
            else if (this.sim.t - q.t > 1.5) {
                this.log('stuck', { replans: this.route.replans });
                if (this.route.replans < 1) this.goTo(this.route.frame, this.route.goal, { then: this.route.then, dir: this.route.dir, push: this.route.push, replans: this.route.replans + 1 });
                else { this.route = null; w.halt(); }
            }
        }
        const d = dirToWorld(lv, dirOf(w.yaw));
        const speed = w.speed;
        return { wish: [d[0] * speed, d[2] * speed], yaw: wrapDeg(w.yaw + (F === WORLD_FRAME ? 0 : headingOfQ(F.pose.rot))), jump, action };
    }

    /** One physics step of the whole sim, driven by this player. */
    step() {
        const inp = this.input(1 / 60);
        this.sim.step(inp);
        return inp;
    }
}

export const MANUAL_TURN_SPEED = 120;
export const MANUAL_TURN_ACCEL = 720;

// Manual steering for the playable island. The navigation player's click routes above remain
// available to proof bots. Gameplay consumes the viewing copy's turn and forward/back axes.
export function turnAndWalk(dt, child, sample, previousRate, pace, bearing) {
    const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
    const want = clamp(sample.turn, -1, 1) * MANUAL_TURN_SPEED;
    let turnRate = previousRate + clamp(want - previousRate, -MANUAL_TURN_ACCEL * dt, MANUAL_TURN_ACCEL * dt);
    if (Math.abs(turnRate) < 1e-6) turnRate = 0;
    const walk = clamp(sample.walk, -1, 1);
    // Pace includes braking. Only the live axis is allowed to request a climb.
    const speed = clamp(pace ?? (sample.run ? 3.5 : 1.8) * walk, -1.8, 3.5);
    const yaw = wrapDeg(child.yaw - turnRate * dt);
    const d = dirOf(bearing ?? yaw);
    return {
        turnRate,
        input: { wish: [d[0] * speed, d[2] * speed], yaw, jump: sample.jump, action: sample.action,
            climb: Math.sign(walk), release: sample.jump && (child.mode === 'climb' || child.mode === 'push') },
    };
}
