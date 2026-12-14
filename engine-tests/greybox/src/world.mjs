// world.mjs: the grey box as colliders, on the movement proof's own physics adapter and controller (imported
// unchanged from engine-tests/movement/src): the island as static colliders, the ferry's parts under its ride
// frame, the barrel, the trellis. Adds what the island needs that the proof's course didn't: a triangle-mesh ground
// (the rolling island and its hill), and sliding down the grassy bank (a surface tagged 'slide').
import { AmmoWorld, G } from '../../movement/src/ammo-world.mjs';
import { Controller } from '../../movement/src/controller.mjs';
import { RideFrame, WORLD_FRAME } from '../../movement/src/frames.mjs';
import { Barrel } from '../../movement/src/course.mjs';
import { toWorld, toLocal, dirToWorld, normH, dot, headingOf, headingOfQ, wrapDeg, lerp, DEG, qYaw } from '../../movement/src/math.mjs';
import { havenParts, BAKERY, PIER } from './layout.mjs';
import { ferryBoard, ferryMotion, FERRY } from './ferry.mjs';
import { worldCollision } from './world-collision.mjs';
import { spotsOf } from './spots.mjs';

export const STEP = 1 / 60;
export const WHEEL_DEGREES_PER_SECOND = 24.2;      // water v13: an overshot wheel this size under this flume's water (how: wheel.how in water-pieces-v13.json)
export const GROUPS = { static: G.STATIC, thin: G.THIN, walkOnly: G.WALK_ONLY, ferry: G.FERRY, trellis: G.TRELLIS, dock: G.DOCK };

export class GreyWorld extends AmmoWorld {
    /** An indexed concave shape. The wheel moves its rigid transform around the axle. */
    trimesh(part) {
        const A = this.A;
        const m = new A.btTriangleMesh(true, false);
        const a = new A.btVector3(0, 0, 0), b = new A.btVector3(0, 0, 0), c = new A.btVector3(0, 0, 0);
        if (part.positions) {
            const v = part.positions, ix = part.indices;
            for (let i = 0; i < ix.length; i += 3) {
                const p = ix[i]*3, q = ix[i+1]*3, r = ix[i+2]*3;
                a.setValue(v[p], v[p+1], v[p+2]); b.setValue(v[q], v[q+1], v[q+2]); c.setValue(v[r], v[r+1], v[r+2]);
                m.addTriangle(a, b, c, false);
            }
        } else {
            for (const [p, q, r] of partTris(part)) {
                a.setValue(...p); b.setValue(...q); c.setValue(...r);
                m.addTriangle(a, b, c, false);
            }
        }
        A.destroy(a); A.destroy(b); A.destroy(c);
        const s = new A.btBvhTriangleMeshShape(m, true, true);
        s.setMargin(0.001);
        this.keep = this.keep ?? [];
        this.keep.push(m);
        return s;
    }
}

/** Unique points of a part's faces. */
export function partPoints(p) {
    if (p.positions) return Array.from({ length: p.positions.length / 3 }, (_, i) => Array.from(p.positions.subarray(i*3, i*3+3)));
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
 * Builds every collider of the grey box into a GreyWorld. Returns { parts, ids, colliderFrame, trellis, gateIds, foldedIds }.
 * Ferry parts are kinematic and belong to the ride frame 'ferry'.
 */
export function buildColliders(world, parts, { trellis, ferryPose }) {
    const colliderFrame = new Map();
    const ids = new Map();
    const gateIds = [], foldedIds = [];
    for (const p of parts) {
        if (!p.col) continue;
        const group = GROUPS[p.tag === 'trellis' || p.tag === 'trellis-rail' ? 'trellis' : p.group] ?? G.STATIC;
        let info = p.info ?? {};
        if (p.tag === 'trellis' || p.tag === 'trellis-rail') info = { ...info, trellis };
        if (p.tag === 'roof') info = { ...info, roofOf: trellis };
        let shape;
        if (p.col === 'trimesh') shape = world.trimesh(p);
        else shape = world.hull(partPoints(p));
        const onFerry = p.frame === 'ferry';
        const pose = onFerry ? ferryPose : { pos: p.wheelPivot ?? [0, 0, 0], rot: [0, 0, 0, 1] };
        const id = world.add(shape, { pos: pose.pos, rot: pose.rot, group, tag: p.tag, kinematic: onFerry || Boolean(p.wheelPivot), info: { ...info, part: p.name, place: p.place } });
        ids.set(p.name, id);
        if (onFerry) colliderFrame.set(id, 'ferry');
        if (p.tag === 'gate') gateIds.push(id);
        if (p.tag === 'gate-open') foldedIds.push(id);
    }
    return { colliderFrame, ids, gateIds, foldedIds };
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
    // On a banked ferry the upright capsule can brush a stair guard before
    // its sole reaches the next tread. Resolve only a straight-down floor
    // query, leaving sideways moves, jumps and ordinary wall tests intact.
    sweep(from, to, r = this.r, mask = this.mask) {
        const hit = super.sweep(from, to, r, mask);
        if (!hit.hit || this.mode !== 'ground' || this.frame.id !== 'ferry') return hit;
        const name = this.w.infoOf(hit.id)?.part;
        if (name !== 'wall.step.inner' && name !== 'wall.step.outer') return hit;
        const up = this.upDir();
        const delta = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
        if (dot(delta, up) >= 0 || Math.abs(dot(delta, up) + Math.hypot(...delta)) > 1e-8) return hit;
        const floor = super.sweep(from, to, r, mask & ~G.THIN);
        if (!floor.hit || dot(floor.normal, up) <= 0.05) return hit;
        const part = this.w.infoOf(floor.id)?.part;
        return part === 'walk.main' || part === 'walk.helm' || part?.startsWith('walk.step.') ? floor : hit;
    }
    stepGround(dt, input, wish) {
        const tag = this.w.tagOf(this.groundId);
        const ws = Math.hypot(wish[0], wish[1]);
        if (tag === 'slide' && this.groundNormal[1] < Math.cos(15 * DEG) && !input.jump) {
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
    // The climb is the shared controller's own (controller.mjs): its two fixes from this grey box (the top taken in
    // the trellis's frame; lining up at the top before climbing down) moved there on 2026-12-07 (lane world-fix-1).
}

// ------------------------------------------------------------------------------------------------ the sim
/**
 * The whole grey box on a fixed physics step: the island, the ferry on its route (or at the berth), the barrel,
 * the child's controller. built: data/built-pieces.json; barrelGlb: the aw-barrel file read with readGlb.
 */
export class GreySim {
    /**
     * @param {*} Ammo Loaded Bullet physics module.
     * @param {{built: any, barrelGlb?: any, ferry?: {docked?: boolean, start?: number, goAt?: number}, controller?: object, parts?: any[] | null}} options
     */
    constructor(Ammo, { built, barrelGlb, ferry = { docked: true }, controller = {}, parts = null }) {
        this.w = new GreyWorld(Ammo);
        this.trellis = trellisOf();
        this.motion = ferryMotion(ferry);
        this.ferryFrame = new RideFrame('ferry', this.motion, { minX: -7.2, maxX: 8.4, minZ: -2.6, maxZ: 2.6 });
        this.parts = parts ?? worldCollision(built, built.collisionBytes, [...havenParts(built), ...ferryBoard()]);
        const r = buildColliders(this.w, this.parts, { trellis: this.trellis, ferryPose: this.ferryFrame.pose });
        Object.assign(this, r);
        this.ferryIds = [...this.colliderFrame.keys()];
        this.wheelId = this.ids.get('windmill_wheel');
        // the barrel on the pier, at its spot (the built dock's spot.barrel)
        this.barrel = null;
        if (barrelGlb) {
            // Apply the dock marker's rotation to both the hulls and the radial palm samples.
            // A fresh scene wrapper leaves the shared, locked source reusable by other simulations.
            const { json } = barrelGlb;
            const sceneIndex = json.scene ?? 0, scene = json.scenes[sceneIndex];
            const scenes = json.scenes.slice();
            scenes[sceneIndex] = { ...scene, nodes: [json.nodes.length] };
            const marker = built.collision?.markers?.['spot.barrel'];
            const rotation = qYaw(marker?.yaw ?? -90);
            const nodes = [...json.nodes, { rotation, children: scene.nodes }];
            this.barrel = new Barrel(this.w, { ...barrelGlb, json: { ...json, nodes, scenes } },
                marker?.pos ?? [26.262409, PIER.top - 0.000084, 13.042095]);
        }
        this.ch = new GreyController(this.w, controller);
        this.ch.setFrames([this.ferryFrame], (id) => this.colliderFrame.get(id) ?? 'world');
        this.t = 0;
        this.steps = 0;
        this.gateOpen = false;
        this.spots = spotsOf(built);
        this.updateFrames(0);
        this.updateFrames(0);
        this.openGate(Boolean(ferry.docked));
    }

    updateFrames(t) {
        const F = this.ferryFrame;
        F.update(t);
        if (this.wheelId !== undefined) {
            const half = t * WHEEL_DEGREES_PER_SECOND * DEG / 2;
            this.w.setPose(this.wheelId, this.w.bodies[this.wheelId].pos, [Math.sin(half), 0, 0, Math.cos(half)]);
        }
        for (const id of this.ferryIds) this.w.setPose(id, F.pose.pos, F.pose.rot);
    }

    /** Opens (or shuts) the ferry's gate: its leaf and keep-in stop answering every query. */
    openGate(open = true) {
        for (const id of this.gateIds) this.w.setEnabled(id, !open);
        for (const id of this.foldedIds) this.w.setEnabled(id, open);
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
