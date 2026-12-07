// world.mjs: the grey box as colliders, on the movement proof's own physics adapter and controller (imported
// unchanged from engine-tests/movement/src): the island as static colliders, the ferry's parts under its ride
// frame, the barrel, the trellis. Adds what the island needs that the proof's course didn't: a triangle-mesh ground
// (the rolling island and its hill), and sliding down the grassy bank (a surface tagged 'slide').
import { AmmoWorld, G } from '../../movement/src/ammo-world.mjs';
import { Controller } from '../../movement/src/controller.mjs';
import { RideFrame, WORLD_FRAME } from '../../movement/src/frames.mjs';
import { Barrel } from '../../movement/src/course.mjs';
import { toWorld, toLocal, dirToWorld, normH, dot, headingOf, headingOfQ, wrapDeg, lerp, DEG, qYaw, smooth, clamp } from '../../movement/src/math.mjs';
import { havenParts, BAKERY, PIER } from './layout.mjs';
import { ferryParts, ferryMotion, FERRY } from './ferry.mjs';
import { spotsOf } from './spots.mjs';

export const STEP = 1 / 60;
export const GROUPS = { static: G.STATIC, thin: G.THIN, ferry: G.FERRY, trellis: G.TRELLIS, dock: G.DOCK };

export class GreyWorld extends AmmoWorld {
    /** A static triangle mesh (the ground): concave, never moved. */
    trimesh(tris) {
        const A = this.A;
        const m = new A.btTriangleMesh(true, false);
        const a = new A.btVector3(0, 0, 0), b = new A.btVector3(0, 0, 0), c = new A.btVector3(0, 0, 0);
        for (const [p, q, r] of tris) {
            a.setValue(p[0], p[1], p[2]); b.setValue(q[0], q[1], q[2]); c.setValue(r[0], r[1], r[2]);
            m.addTriangle(a, b, c, false);
        }
        const s = new A.btBvhTriangleMeshShape(m, true, true);
        s.setMargin(0.001);
        this.keep = this.keep ?? [];
        this.keep.push(m);
        return s;
    }
}

/** Unique points of a part's faces. */
export function partPoints(p) {
    const out = [], seen = new Set();
    for (const f of p.faces) for (const q of f) { const k = q.map((v) => v.toFixed(5)).join(','); if (!seen.has(k)) { seen.add(k); out.push(q); } }
    return out;
}
export function partTris(p) {
    const tris = [];
    for (const f of p.faces) for (let i = 1; i < f.length - 1; i++) tris.push([f[0], f[i], f[i + 1]]);
    return tris;
}

/** The trellis the controller climbs, at the bakery's trellis mount (the M1 piece's place.trellis). */
export function trellisOf() {
    const pose = { pos: BAKERY.trellis.pos.slice(), rot: qYaw(BAKERY.trellis.yaw) };
    return { name: 'trellis', pose, face: dirToWorld(pose, [0, 0, 1]), top: 3.61088 - BAKERY.trellis.pos[1], width: 0.5 };
}

/**
 * Builds every collider of the grey box into a GreyWorld. Returns { parts, ids, colliderFrame, trellis, gateIds }.
 * Ferry parts are kinematic and belong to the ride frame 'ferry'.
 */
export function buildColliders(world, parts, { trellis, ferryPose }) {
    const colliderFrame = new Map();
    const ids = new Map();
    const gateIds = [];
    for (const p of parts) {
        if (!p.col) continue;
        const group = GROUPS[p.tag === 'trellis' || p.tag === 'trellis-rail' ? 'trellis' : p.group] ?? G.STATIC;
        let info = p.info ?? {};
        if (p.tag === 'trellis' || p.tag === 'trellis-rail') info = { ...info, trellis };
        if (p.tag === 'roof') info = { ...info, roofOf: trellis };
        let shape;
        if (p.col === 'trimesh') shape = world.trimesh(partTris(p));
        else shape = world.hull(partPoints(p));
        const onFerry = p.frame === 'ferry';
        const pose = onFerry ? ferryPose : { pos: [0, 0, 0], rot: [0, 0, 0, 1] };
        const id = world.add(shape, { pos: pose.pos, rot: pose.rot, group, tag: p.tag, kinematic: onFerry, info: { ...info, part: p.name, place: p.place } });
        ids.set(p.name, id);
        if (onFerry) colliderFrame.set(id, 'ferry');
        if (p.tag === 'gate') gateIds.push(id);
    }
    return { colliderFrame, ids, gateIds };
}

// ------------------------------------------------------------------------------------------------ the controller
/** The movement proof's controller, plus sliding down a surface tagged 'slide' (the grassy bank): walking down it
 * starts a slide that speeds up with the slope (less a little friction) and can be steered a little across it, and
 * runs out on the flat at its foot. Walking up it is ordinary walking (its slope is under 35 degrees). */
export class GreyController extends Controller {
    constructor(world, opts = {}) {
        super(world, opts);
        this.o.slideMax = opts.slideMax ?? 4.2;
        this.o.slideFriction = opts.slideFriction ?? 0.22;
        this.o.slideSteer = opts.slideSteer ?? 1.2;
        this.o.slideRunOut = opts.slideRunOut ?? 7;      // m/s2 of slowing on the flat after a slide
        this.sliding = false;
        this.slideV = 0;
        this.runOut = null;
    }
    stepGround(dt, input, wish) {
        const tag = this.w.tagOf(this.groundId);
        const ws = Math.hypot(wish[0], wish[1]);
        if (tag === 'slide' && !input.jump) {
            const n = this.groundNormal;
            const fall = normH([n[0], 0, n[2]]);
            const tilt = Math.acos(Math.max(-1, Math.min(1, n[1])));
            const wdir = ws > 0.05 ? [wish[0] / ws, 0, wish[1] / ws] : null;
            const down = wdir ? dot(wdir, fall) : 0;
            if (this.sliding || down > 0.5) {
                if (!this.sliding) { this.sliding = true; this.slideV = Math.max(ws * Math.max(0, down), 0.8); this.log('slide', { tiltDeg: +(tilt / DEG).toFixed(2) }); }
                const g = this.o.gravity;
                this.slideV = Math.min(this.o.slideMax, this.slideV + g * (Math.sin(tilt) - this.o.slideFriction * Math.cos(tilt)) * dt);
                let side = [0, 0];
                if (wdir) { const along = dot(wdir, fall); side = [(wdir[0] - fall[0] * along) * this.o.slideSteer, (wdir[2] - fall[2] * along) * this.o.slideSteer]; }
                wish = [fall[0] * this.slideV + side[0], fall[2] * this.slideV + side[1]];
                input = { ...input, yaw: headingOf(fall[0], fall[2]) };
                this.runOut = { dir: fall.slice() };
            }
        } else if (this.sliding) {
            // off the bank: run out along the way it slid, slowing, until the walk takes over
            this.sliding = false;
            this.log('slide-end', { v: +this.slideV.toFixed(3) });
        }
        if (!this.sliding && this.runOut && this.slideV > 0) {
            this.slideV = Math.max(0, this.slideV - this.o.slideRunOut * dt);
            const d = this.runOut.dir;
            const keep = Math.max(this.slideV, 0);
            if (keep > ws) wish = [d[0] * keep, d[2] * keep];
            if (this.slideV <= 0 || keep <= ws) { this.runOut = null; this.slideV = 0; }
        }
        super.stepGround(dt, input, wish);
    }

    /**
     * The movement proof's climb (controller.mjs stepClimb), with one fix: its two phases over the top took the
     * roof's height (tr.top, measured from the trellis's foot) as a world height. The proof's trellis stood at
     * y = 0, so it didn't show; the bakery's trellis stands on its yard's paving 3 cm up, and the feet then passed
     * 1 cm into the stone top going over it (8.6 mm up, 12 mm down). Here the top is taken in the trellis's frame.
     * (For the movement code's owner: the same two lines in controller.mjs.)
     */
    stepClimb(dt, input) {
        const k = this.task;
        const c = this.o.climb;
        const tr = k.tr;
        const F = tr.pose;
        const hang = (u) => toWorld(F, [0, u, c.standoff]);
        const roof = toWorld(F, [0, tr.top + this.o.skin, -c.roofBack]);
        const topY = toWorld(F, [0, tr.top + 0.02, 0])[1];
        k.t += dt;
        this.yaw = k.yaw;
        const done = (dur) => k.t >= dur - 1e-9;
        if (k.phase === 'on_bottom') {
            const s = smooth(k.t / c.onBottom);
            this.pos = lerp(k.from, hang(0), s);
            if (done(c.onBottom)) this.nextPhase('up');
        } else if (k.phase === 'up' || k.phase === 'down' || k.phase === 'hold') {
            const want = input.climb ?? 0;
            const dir = k.auto ?? want;
            if (dir !== 0) {
                const rate = c.rise / c.loop;
                k.u = clamp(k.u + dir * rate * dt, 0, c.rise * c.loopsToTop);
                k.moving = dir;
            } else k.moving = 0;
            this.pos = hang(k.u);
            if (dir > 0 && k.u >= c.rise * c.loopsToTop - 1e-9) this.nextPhase('off_top');
            else if (dir < 0 && k.u <= 1e-9) this.nextPhase('off_bottom');
        } else if (k.phase === 'off_top') {
            const s = k.t / c.offTop;
            const start = hang(c.rise * c.loopsToTop);
            const T1 = 0.62 * c.offTop, v0 = c.rise / c.loop;
            let y;
            if (s < 0.62) y = hermite(start[1], topY, T1 * v0, 0, s / 0.62);
            else y = topY + (roof[1] - topY) * smooth((s - 0.62) / 0.38);
            const h = smooth((s - 0.5) / 0.5);
            const above = toWorld(F, [0, 0, c.standoff]);
            this.pos = [above[0] + (roof[0] - above[0]) * h, y, above[2] + (roof[2] - above[2]) * h];
            if (done(c.offTop)) this.endClimb(roof, 'top');
        } else if (k.phase === 'on_top') {
            const s = k.t / c.onTop;
            const end = hang(c.rise * c.loopsToTop);
            const v0 = c.rise / c.loop, T3 = 0.65 * c.onTop;
            const h = smooth(s / 0.45);
            const from = k.from;
            let y;
            if (s < 0.35) y = from[1] + (topY - from[1]) * smooth(s / 0.12);
            else y = hermite(topY, end[1], 0, -T3 * v0, (s - 0.35) / 0.65);
            this.pos = [from[0] + (end[0] - from[0]) * h, y, from[2] + (end[2] - from[2]) * h];
            if (done(c.onTop)) { k.u = c.rise * c.loopsToTop; this.nextPhase('down'); }
        } else if (k.phase === 'off_bottom') {
            const s = smooth(k.t / c.offBottom);
            const foot = toWorld(F, [0, this.o.skin, c.footBack]);
            this.pos = lerp(hang(0), foot, s);
            if (done(c.offBottom)) this.endClimb(foot, 'bottom');
        }
    }
}
/** Cubic Hermite from a to b with end slopes ma and mb (per unit of t), t from 0 to 1 (as controller.mjs's). */
function hermite(a, b, ma, mb, t) {
    t = clamp(t, 0, 1);
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * ma + (-2 * t3 + 3 * t2) * b + (t3 - t2) * mb;
}

// ------------------------------------------------------------------------------------------------ the sim
/**
 * The whole grey box on a fixed physics step: the island, the ferry on its route (or at the berth), the barrel,
 * the child's controller. built: data/built-pieces.json; barrelGlb: the aw-barrel file read with readGlb.
 */
export class GreySim {
    constructor(Ammo, { built, barrelGlb, ferry = { docked: true }, controller = {}, parts = null } = {}) {
        this.w = new GreyWorld(Ammo);
        this.trellis = trellisOf();
        this.motion = ferryMotion(ferry);
        this.ferryFrame = new RideFrame('ferry', this.motion, { minX: -7.2, maxX: 8.4, minZ: -2.6, maxZ: 2.6 });
        this.parts = parts ?? [...havenParts(built), ...ferryParts()];
        const r = buildColliders(this.w, this.parts, { trellis: this.trellis, ferryPose: this.ferryFrame.pose });
        Object.assign(this, r);
        this.ferryIds = [...this.colliderFrame.keys()];
        // the barrel on the pier, at its spot (the built dock's spot.barrel)
        this.barrel = barrelGlb ? new Barrel(this.w, barrelGlb, [26.262409, PIER.top - 0.000084, 13.042095]) : null;
        this.ch = new GreyController(this.w, controller);
        this.ch.setFrames([this.ferryFrame], (id) => this.colliderFrame.get(id) ?? 'world');
        this.t = 0;
        this.steps = 0;
        this.gateOpen = false;
        this.spots = spotsOf(built);
        this.updateFrames(0);
        this.updateFrames(0);
        if (ferry.docked) this.openGate(true);
    }

    updateFrames(t) {
        const F = this.ferryFrame;
        F.update(t);
        for (const id of this.ferryIds) this.w.setPose(id, F.pose.pos, F.pose.rot);
    }

    /** Opens (or shuts) the ferry's gate: its leaf and keep-in stop answering every query. */
    openGate(open = true) {
        for (const id of this.gateIds) this.w.setEnabled(id, !open);
        this.gateOpen = open;
    }

    /** Puts the child at a named spot (or { pos, yaw, frame }), standing. */
    place(spot) {
        const s = typeof spot === 'string' ? this.spots[spot] : spot;
        if (!s) throw new Error(`no spot ${spot}`);
        const onFerry = s.frame === 'ferry';
        const F = this.ferryFrame;
        const pos = onFerry ? toWorld(F.pose, s.pos) : s.pos.slice();
        const yaw = onFerry ? wrapDeg(s.yaw + headingOfQ(F.pose.rot)) : s.yaw ?? 0;
        this.ch.place([pos[0], pos[1] + 0.02, pos[2]], yaw, onFerry ? 'ferry' : null);
        return this;
    }

    step(input = {}) {
        this.t += STEP;
        this.steps++;
        this.updateFrames(this.t);
        this.ch.step(STEP, input);
        return this.ch;
    }

    /** Where the child is drawn at game time tDraw (as the movement proof's Sim does). */
    drawnPose(tDraw) {
        const ch = this.ch;
        const F = ch.frame;
        const a = Math.max(0, Math.min(1, 1 - (this.t - tDraw) / STEP));
        const l = lerp(ch.prevLocal, ch.local, a);
        l[1] += ch.visOff - (ch.grounded && ch.mode === 'ground' ? ch.o.skin : 0);
        const pose = F === WORLD_FRAME ? { pos: [0, 0, 0], rot: [0, 0, 0, 1] } : F.poseAt(tDraw);
        const yawL = ch.prevLocalYaw + wrapDeg(ch.localYaw - ch.prevLocalYaw) * a;
        const fh = F === WORLD_FRAME ? 0 : headingOfQ(pose.rot);
        const lc = [l[0], l[1] - ch.visOff + ch.camOff, l[2]];
        return { pos: toWorld(pose, l), camPos: toWorld(pose, lc), yaw: wrapDeg(yawL + fh), framePose: pose };
    }

    /** The child's position in the ferry's own frame. */
    onBoard(p = this.ch.pos) { return toLocal(this.ferryFrame.pose, p); }
}
export { FERRY, WORLD_FRAME };
