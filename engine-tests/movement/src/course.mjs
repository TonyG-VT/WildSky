// course.mjs: the proof's grey-box world, as data plus colliders. Shared by the Node tests and the page, so both
// measure the same thing. Grey box only: sizes come from the trellis's own record, the kit's movement ranges
// (step 0.3 m, slopes 35 degrees, ledges 0.5 to 1.3 m) and the 1.25 m child; nothing here is the game's layout.
import { G } from './ammo-world.mjs';
import { glbColliders, glbDrawnPoints, glbMarker, glbNodes } from './ammo-world.mjs';
import { RideFrame } from './frames.mjs';
import {
    DEG, qYawPitchRoll, qYaw, qMul, toWorld, dirToWorld, add, sub, mul, headingOf, clamp, normH,
} from './math.mjs';

const GREY = [0.62, 0.63, 0.64], DARK = [0.42, 0.44, 0.47], WARM = [0.70, 0.62, 0.50], RED = [0.72, 0.36, 0.30];
const BLUE = [0.38, 0.50, 0.66], WOOD = [0.55, 0.42, 0.30], GREEN = [0.42, 0.56, 0.40];

/** Everything the course holds. Each part: { name, kind: 'box'|'hull'|'cyl', half | points | r,h, pos, rot,
 * group, tag, info, colour, frame ('world' or a ride frame's id), local (pose in the frame) }. */
export class Course {
    constructor(world) {
        this.w = world;
        this.parts = [];
        this.byName = new Map();
        this.spots = {};       // named spots: { pos, yaw, frame }
        this.frames = [];
        this.colliderFrame = new Map();
        this.pieces = [];      // GLB pieces placed: { id, pose, url }
        this.trellis = null;
        this.barrel = null;
    }

    addPart(p) {
        const w = this.w;
        let shape;
        if (p.kind === 'box') shape = w.box(p.half);
        else if (p.kind === 'hull') shape = w.hull(p.points);
        else if (p.kind === 'cyl') shape = w.cylinder(p.r, p.h);
        else if (p.kind === 'plane') shape = w.plane(p.normal, p.d);
        const frame = p.frame ?? 'world';
        const kinematic = frame !== 'world' || !!p.kinematic;
        const pose = frame === 'world' ? { pos: p.pos ?? [0, 0, 0], rot: p.rot ?? [0, 0, 0, 1] } : this.partWorldPose(p);
        p.id = w.add(shape, { pos: pose.pos, rot: pose.rot, group: p.group ?? (frame === 'world' ? G.STATIC : G.FERRY), tag: p.tag ?? 'static', kinematic, info: p.info ?? {} });
        if (frame !== 'world') this.colliderFrame.set(p.id, frame);
        this.parts.push(p);
        if (p.name) this.byName.set(p.name, p);
        return p;
    }

    partWorldPose(p) {
        const F = this.frames.find((f) => f.id === p.frame);
        const l = { pos: p.pos ?? [0, 0, 0], rot: p.rot ?? [0, 0, 0, 1] };
        return { pos: toWorld(F.pose, l.pos), rot: qMul(F.pose.rot, l.rot) };
    }

    box(name, centre, size, extra = {}) {
        return this.addPart({ name, kind: 'box', half: [size[0] / 2, size[1] / 2, size[2] / 2], pos: centre, colour: GREY, ...extra });
    }
    /** A box standing on y0 with its footprint x0..x1, z0..z1 and height h. */
    block(name, x0, x1, z0, z1, h, extra = {}) {
        const y0 = extra.y0 ?? 0;
        return this.box(name, [(x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2], [x1 - x0, h, z1 - z0], extra);
    }
    hull(name, points, extra = {}) { return this.addPart({ name, kind: 'hull', points, colour: GREY, ...extra }); }

    frameOf = (id) => this.colliderFrame.get(id) ?? 'world';

    /** Moves every ride frame to time t and its colliders with it (call once per physics step). */
    update(t) {
        for (const f of this.frames) {
            f.update(t);
            for (const p of this.parts) if (p.frame === f.id) {
                const pose = this.partWorldPose(p);
                this.w.setPose(p.id, pose.pos, pose.rot);
            }
        }
    }
}

// ------------------------------------------------------------------------------------------- the stations
export const STEP_LANES = [0.10, 0.20, 0.25, 0.30, 0.32, 0.45];
export const RAMP_LANES = [10, 20, 30, 35, 40, 50];
export const LEDGES = [0.5, 0.8, 1.0, 1.3, 1.335];

export function buildCourse(world, { trellisGlb = null, barrelGlb = null, ferry = 'sail', lurchAt = null, dockAt = null } = {}) {
    const C = new Course(world);
    // the ground: one big slab, its top at y = 0
    // (a plane: exact for every sweep and ray, where a 240 m box made Bullet's queries centimetres off)
    C.addPart({ name: 'ground', kind: 'plane', normal: [0, 1, 0], d: 0, colour: GREEN, tag: 'ground', drawSize: [240, 140], drawAt: [30, 0, 10] });

    // A. steps: each lane a 2 m wide block 4 m deep; walk on at z = 4 and off at z = 8
    STEP_LANES.forEach((h, i) => {
        const x = -45 + i * 2.5;
        C.block(`step-${h}`, x - 1, x + 1, 4, 8, h, { colour: i < 4 ? WARM : RED, tag: 'step' });
        C.spots[`step-${h}`] = { pos: [x, 0, 1.5], yaw: 0 };
    });

    // B. ramps up and over: rise to 1.5 m, a 2 m top, down the other side
    RAMP_LANES.forEach((a, i) => {
        const x = -26 + i * 4;
        const H = 1.5, L = H / Math.tan(a * DEG), z0 = 4, top = 2;
        const pts = [];
        for (const sx of [-1.5, 1.5]) pts.push([x + sx, 0, z0], [x + sx, H, z0 + L], [x + sx, H, z0 + L + top], [x + sx, 0, z0 + 2 * L + top]);
        C.hull(`ramp-${a}`, pts, { colour: a <= 35 ? BLUE : RED, tag: 'ramp', info: { angle: a, z0, L, H, top } });
        C.spots[`ramp-${a}`] = { pos: [x, 0, 1.5], yaw: 0 };
        C.spots[`ramp-${a}-mid`] = { pos: [x, (L / 2) * Math.tan(a * DEG), z0 + L / 2], yaw: 0 };
    });
    // the V trough: two 50-degree faces meeting at x = -1, along z from 3 to 12, open at z = 12
    {
        const xt = -1, H = 1.5, run = H / Math.tan(50 * DEG);
        C.hull('trough-L', [[xt, 0, 3], [xt - run, H, 3], [xt - run - 0.5, H, 3], [xt - run - 0.5, 0, 3], [xt, 0, 12], [xt - run, H, 12], [xt - run - 0.5, H, 12], [xt - run - 0.5, 0, 12]], { colour: RED, tag: 'trough' });
        C.hull('trough-R', [[xt, 0, 3], [xt + run, H, 3], [xt + run + 0.5, H, 3], [xt + run + 0.5, 0, 3], [xt, 0, 12], [xt + run, H, 12], [xt + run + 0.5, H, 12], [xt + run + 0.5, 0, 12]], { colour: RED, tag: 'trough' });
        C.block('trough-back', xt - run - 0.5, xt + run + 0.5, 2.5, 3, H, { colour: DARK });
        C.spots['trough'] = { pos: [xt, 1.0, 6], yaw: 0 };
    }

    // C. ledges with room on top, then the four that must not be climbed
    LEDGES.forEach((h, i) => {
        const x = 4 + i * 3;
        C.block(`ledge-${h}`, x - 1.2, x + 1.2, 6, 9, h, { colour: WARM, tag: 'ledge' });
        C.spots[`ledge-${h}`] = { pos: [x, 0, 3.5], yaw: 0 };
        C.spots[`ledge-${h}-top`] = { pos: [x, h, 7.6], yaw: 0 };
    });
    {
        let x = 4 + LEDGES.length * 3;
        C.block('wall-1.5', x - 1.2, x + 1.2, 6, 9, 1.5, { colour: RED });
        C.spots['wall-1.5'] = { pos: [x, 0, 3.5], yaw: 0 };
        x += 3;
        C.block('low-roof-ledge', x - 1.2, x + 1.2, 6, 9, 1.0, { colour: RED });
        C.block('low-roof', x - 1.2, x + 1.2, 6.1, 9, 0.2, { y0: 2.0, colour: DARK });
        C.block('low-roof-post', x - 1.2, x - 1.0, 8.8, 9, 1.0, { y0: 1.0, colour: DARK });
        C.spots['low-roof'] = { pos: [x, 0, 3.5], yaw: 0 };
        x += 3;
        C.block('thin-ledge', x - 1.2, x + 1.2, 6, 6.2, 1.0, { colour: RED });
        C.spots['thin-ledge'] = { pos: [x, 0, 3.5], yaw: 0 };
        x += 3;
        C.block('rail', x - 1.2, x + 1.2, 6, 6.06, 1.0, { colour: RED, tag: 'rail', group: G.THIN });
        C.spots['rail'] = { pos: [x, 0, 3.5], yaw: 0 };
        x += 3;
        // the jump stand: a 2 m platform with a free edge toward +z, and the 4 m drop beside it
        C.block('jump-stand', x - 1.2, x + 1.2, 6, 9, 2.0, { colour: WARM });
        C.spots['jump-stand'] = { pos: [x, 2.0, 7.5], yaw: 180 };
        x += 3;
        C.block('drop-4', x - 1.2, x + 1.2, 6, 9, 4.0, { colour: WARM });
        C.spots['drop-4'] = { pos: [x, 4.0, 8.5], yaw: 180 };
        C.dropX = x;
    }

    // D. the trellis against a wall, with its roof (built to the trellis's own record)
    {
        const tx = 40, tz = 6;
        const pose = { pos: [tx, 0, tz], rot: [0, 0, 0, 1] };
        const roofTop = 3.58088, slab = 0.08, under = roofTop - slab;
        const tr = { name: 'trellis', pose, face: dirToWorld(pose, [0, 0, 1]), top: roofTop, width: 0.5 };
        C.trellis = tr;
        // the building behind it: its face 0.16 m behind the rung axes, up to the roof slab's underside
        C.block('trellis-house', tx - 1.6, tx + 1.6, tz - 0.16 - 3.2, tz - 0.16, under, { colour: WOOD, tag: 'wall' });
        C.box('trellis-roof', [tx, under + slab / 2, tz - 0.045 - 1.7], [3.4, slab, 3.4], { colour: DARK, tag: 'roof', info: { roofOf: tr } });
        if (trellisGlb) {
            for (const col of glbColliders(trellisGlb)) {
                const pts = col.points.map((p) => toWorld(pose, p));
                const isMain = col.name === 'trellis.collision';
                C.addPart({ name: col.name, kind: 'hull', points: pts, group: G.TRELLIS, tag: isMain ? 'trellis' : 'trellis-rail', info: { trellis: tr }, hidden: true });
            }
            C.pieces.push({ id: 'aw-trellis', url: 'library/aw-trellis/trellis.glb', pose });
        }
        C.spots['trellis'] = { pos: [tx, 0, tz + 2.5], yaw: 180 };
        C.spots['trellis-roof'] = { pos: [tx, roofTop, tz - 1.6], yaw: 0 };
    }

    // E. the barrel in a lane between two walls, an end wall 6 m on
    {
        const bx = 52, bz = 6;
        C.block('lane-L', bx - 2.0, bx - 1.8, 2, 13, 1.2, { colour: DARK, tag: 'wall' });
        C.block('lane-R', bx + 1.8, bx + 2.0, 2, 13, 1.2, { colour: DARK, tag: 'wall' });
        C.block('lane-end', bx - 2.0, bx + 2.0, 13, 13.2, 1.2, { colour: DARK, tag: 'wall' });
        if (barrelGlb) {
            C.barrel = new Barrel(world, barrelGlb, [bx, 0, bz]);
            C.pieces.push({ id: 'aw-barrel', url: 'library/aw-barrel/barrel.glb', barrel: C.barrel });
        }
        C.spots['barrel'] = { pos: [bx, 0, bz - 2.0], yaw: 0 };
    }

    // F. the obstacle course for clicks: walls, crates, a U, a 1 m gap, a 0.3 m step, a ramp, a pen, a 2 m block
    {
        const ox = 70, oz = 0;
        C.block('ob-wall-1', ox + 4, ox + 4.3, oz + 2, oz + 14, 2.6, { colour: DARK, tag: 'wall' });
        C.block('ob-wall-2', ox + 9, ox + 9.3, oz + 8, oz + 24, 2.6, { colour: DARK, tag: 'wall' });
        // the 1 m gap between two walls
        C.block('ob-gap-a', ox + 12, ox + 12.3, oz + 2, oz + 9.5, 2.6, { colour: DARK, tag: 'wall' });
        C.block('ob-gap-b', ox + 12, ox + 12.3, oz + 10.5, oz + 20, 2.6, { colour: DARK, tag: 'wall' });
        // crates
        [[ox + 6, oz + 4], [ox + 6.8, oz + 5.2], [ox + 2, oz + 17], [ox + 15, oz + 4], [ox + 16, oz + 14]].forEach(([x, z], i) =>
            C.block(`ob-crate-${i}`, x - 0.4, x + 0.4, z - 0.4, z + 0.4, 0.8, { colour: WOOD, tag: 'crate' }));
        // the U: open toward -z
        C.block('ob-u-back', ox + 14, ox + 19, oz + 26, oz + 26.3, 2.6, { colour: DARK, tag: 'wall' });
        C.block('ob-u-left', ox + 14, ox + 14.3, oz + 21, oz + 26.3, 2.6, { colour: DARK, tag: 'wall' });
        C.block('ob-u-right', ox + 18.7, ox + 19, oz + 21, oz + 26.3, 2.6, { colour: DARK, tag: 'wall' });
        // a 0.3 m step platform and a 20-degree ramp up onto a 1 m deck
        C.block('ob-step', ox + 20, ox + 26, oz + 2, oz + 8, 0.3, { colour: WARM, tag: 'step' });
        {
            const H = 1.0, L = H / Math.tan(20 * DEG), x0 = ox + 20, z0 = oz + 10;
            const pts = [];
            for (const sx of [x0, x0 + 3]) pts.push([sx, 0, z0], [sx, H, z0 + L]);
            pts.push([x0, 0, z0 + L], [x0 + 3, 0, z0 + L]);
            C.hull('ob-ramp', pts, { colour: BLUE, tag: 'ramp' });
            C.block('ob-deck', x0, x0 + 6, z0 + L, z0 + L + 4, H, { colour: WARM });
        }
        // the pen: a closed fence, 1 m tall, thin
        {
            const x0 = ox + 2, x1 = ox + 7, z0 = oz + 22, z1 = oz + 27;
            // a thin fence: the child bumps into it, the camera passes over and through it (G.THIN)
            C.block('pen-s', x0, x1, z0, z0 + 0.06, 1.0, { colour: RED, tag: 'rail', group: G.THIN });
            C.block('pen-n', x0, x1, z1 - 0.06, z1, 1.0, { colour: RED, tag: 'rail', group: G.THIN });
            C.block('pen-w', x0, x0 + 0.06, z0, z1, 1.0, { colour: RED, tag: 'rail', group: G.THIN });
            C.block('pen-e', x1 - 0.06, x1, z0, z1, 1.0, { colour: RED, tag: 'rail', group: G.THIN });
            C.pen = { x0, x1, z0, z1 };
        }
        C.block('ob-tall', ox + 22, ox + 25, oz + 22, oz + 25, 2.0, { colour: RED });
        C.obstacle = { x0: ox - 2, x1: ox + 28, z0: oz - 2, z1: oz + 30 };
        C.spots['ob-start'] = { pos: [ox, 0, oz], yaw: 0 };
        C.spots['ob-u'] = { pos: [ox + 16.5, 0, oz + 24.5], yaw: 0 };
        C.spots['ob-pen'] = { pos: [ox + 4.5, 0, oz + 24.5], yaw: 0 };
        C.spots['ob-tall'] = { pos: [ox + 23.5, 2.0, oz + 23.5], yaw: 0 };
    }

    // G. the sky-ferry, sailing high above the cloud sea, and its dock
    buildFerry(C, { profile: ferry, lurchAt, dockAt });
    return C;
}

// ------------------------------------------------------------------------------------------- the ferry
export const FERRY_HOME = { pos: [0, 50, 220], yaw: 90 };   // its bow (+x on board) facing world +x at the start

/** The ferry's motions (test cases; how the real ferry moves is the user's call). */
export function ferryMotion(profile, { lurchAt = null, dockAt = null } = {}) {
    const P0 = FERRY_HOME.pos;
    const base = qYaw(FERRY_HOME.yaw - 90);   // board +x along world +x
    const sea = {
        sail: { v: 3, turn: 3, heave: 0.15, hHz: 0.2, roll: 3, rHz: 0.2, pitch: 1.5, pHz: 0.13 },
        gentle: { v: 3, turn: 3, heave: 0.05, hHz: 0.08, roll: 1, rHz: 0.08, pitch: 0.5, pHz: 0.06 },
        still: { v: 0, turn: 0, heave: 0, hHz: 0, roll: 0, rHz: 0, pitch: 0, pHz: 0 },
        dock: { v: 3, turn: 0, heave: 0.05, hHz: 0.08, roll: 1, rHz: 0.08, pitch: 0.5, pHz: 0.06 },
    }[profile === 'lurch' ? 'gentle' : profile];
    // the gust: an extra roll and a shove sideways, quick in and slow out (smooth at both ends)
    const gust = (t) => {
        if (lurchAt === null || t < lurchAt) return 0;
        const u = t - lurchAt;
        if (u < 0.4) return (1 - Math.cos(Math.PI * u / 0.4)) / 2;
        if (u < 2.9) return (1 + Math.cos(Math.PI * (u - 0.4) / 2.5)) / 2;
        return 0;
    };
    return (t) => {
        let s, yawDeg, fade = 1;
        if (profile === 'dock') {
            // straight in, slowing to a stop at dockAt (8 s of slowing), then still
            const T = dockAt ?? 20, slow = 8;
            const tt = Math.min(t, T);
            const v = sea.v;
            if (tt < T - slow) s = v * tt;
            else { const u = tt - (T - slow); s = v * (T - slow) + v * (u - u * u / (2 * slow)); }
            s -= v * (T - slow) + v * slow / 2;   // so the docked spot is s = 0
            yawDeg = 0;
            fade = clamp((T - t) / slow, 0, 1);
        } else {
            const w = sea.turn * DEG;
            yawDeg = -sea.turn * t;
            s = null;
            const x = w > 0 ? (sea.v / w) * Math.sin(w * t) : sea.v * t;
            const z = w > 0 ? (sea.v / w) * (1 - Math.cos(w * t)) : 0;
            const heave = sea.heave * Math.sin(2 * Math.PI * sea.hHz * t);
            const g = gust(t);
            const roll = sea.roll * Math.sin(2 * Math.PI * sea.rHz * t) + 6 * g;
            const pitch = sea.pitch * Math.sin(2 * Math.PI * sea.pHz * t + 1);
            const q = qMul(base, qYawPitchRoll(yawDeg, roll, -pitch));
            // the shove is across the deck (its +z), turned with the ferry
            const shove = dirToWorld({ pos: [0, 0, 0], rot: qMul(base, qYaw(yawDeg)) }, [0, -0.1 * g, 0.4 * g]);
            const off = dirToWorld({ pos: [0, 0, 0], rot: base }, [x, 0, z]);
            return { pos: [P0[0] + off[0] + shove[0], P0[1] + heave + shove[1], P0[2] + off[2] + shove[2]], rot: q };
        }
        const heave = fade * sea.heave * Math.sin(2 * Math.PI * sea.hHz * t);
        const roll = fade * sea.roll * Math.sin(2 * Math.PI * sea.rHz * t);
        const pitch = fade * sea.pitch * Math.sin(2 * Math.PI * sea.pHz * t + 1);
        const q = qMul(base, qYawPitchRoll(yawDeg, roll, -pitch));
        const off = dirToWorld({ pos: [0, 0, 0], rot: base }, [s, 0, 0]);
        return { pos: [P0[0] + off[0], P0[1] + heave, P0[2] + off[2]], rot: q };
    };
}

export const FERRY = {
    length: 14, width: 5,
    cabin: { x0: 1.0, x1: 5.0, z0: -1.5, z1: 1.5, wall: 0.12, ceiling: 2.3, roof: 0.12, door: [-0.6, 0.6], doorTop: 2.1 },
    stern: { x0: -7, x1: -4.0, top: 0.6, step: [-4.0, -3.4], stepTop: 0.3 },
    mast: { x: -1.8, z: 0, r: 0.12, h: 6 },
    gate: { x0: -1.0, x1: 0.2 },
};

function buildFerry(C, { profile, lurchAt, dockAt }) {
    const motion = ferryMotion(profile, { lurchAt, dockAt });
    const F = new RideFrame('ferry', motion, { minX: -7, maxX: 7, minZ: -2.5, maxZ: 2.5 });
    C.frames.push(F);
    const f = { frame: 'ferry', group: G.FERRY };
    const L = FERRY.length / 2, W = FERRY.width / 2;
    // the deck: its top at y = 0 on board
    C.addPart({ name: 'deck', kind: 'box', half: [L, 0.15, W], pos: [0, -0.15, 0], colour: WOOD, tag: 'deck', ...f });
    // rails, 1 m tall and thin; the gangway gate on the port side (+z)
    const rail = (name, x0, x1, z0, z1) => C.addPart({ name, kind: 'box', half: [(x1 - x0) / 2, 0.5, (z1 - z0) / 2], pos: [(x0 + x1) / 2, 0.5, (z0 + z1) / 2], colour: DARK, tag: 'rail', ...f, group: G.THIN });
    rail('rail-s', -L, L, -W, -W + 0.06);
    rail('rail-p-aft', -L, FERRY.gate.x0, W - 0.06, W);
    rail('rail-p-fore', FERRY.gate.x1, L, W - 0.06, W);
    rail('rail-bow', L - 0.06, L, -W, W);
    rail('rail-stern', -L, -L + 0.06, -W, W);
    C.addPart({ name: 'gate', kind: 'box', half: [(FERRY.gate.x1 - FERRY.gate.x0) / 2, 0.5, 0.03], pos: [(FERRY.gate.x0 + FERRY.gate.x1) / 2, 0.5, W - 0.03], colour: RED, tag: 'rail', ...f, group: G.THIN });
    // the raised stern deck and its step
    const s = FERRY.stern;
    C.addPart({ name: 'stern-deck', kind: 'box', half: [(s.x1 - s.x0) / 2, s.top / 2, W - 0.06], pos: [(s.x0 + s.x1) / 2, s.top / 2, 0], colour: WOOD, tag: 'deck', ...f });
    C.addPart({ name: 'stern-step', kind: 'box', half: [(s.step[1] - s.step[0]) / 2, s.stepTop / 2, W - 0.06], pos: [(s.step[0] + s.step[1]) / 2, s.stepTop / 2, 0], colour: WOOD, tag: 'deck', ...f });
    // the mast
    C.addPart({ name: 'mast', kind: 'cyl', r: FERRY.mast.r, h: FERRY.mast.h, pos: [FERRY.mast.x, FERRY.mast.h / 2, FERRY.mast.z], colour: WOOD, tag: 'mast', ...f, group: G.THIN });
    // the cabin, with a door in its aft wall
    const c = FERRY.cabin, t = c.wall;
    const wallBox = (name, x0, x1, z0, z1, y0, y1) => C.addPart({ name, kind: 'box', half: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], colour: BLUE, tag: 'cabin', ...f });
    wallBox('cabin-aft-s', c.x0, c.x0 + t, c.z0, c.door[0], 0, c.ceiling);
    wallBox('cabin-aft-p', c.x0, c.x0 + t, c.door[1], c.z1, 0, c.ceiling);
    wallBox('cabin-lintel', c.x0, c.x0 + t, c.door[0], c.door[1], c.doorTop, c.ceiling);
    wallBox('cabin-fore', c.x1 - t, c.x1, c.z0, c.z1, 0, c.ceiling);
    wallBox('cabin-s', c.x0, c.x1, c.z0, c.z0 + t, 0, c.ceiling);
    wallBox('cabin-p', c.x0, c.x1, c.z1 - t, c.z1, 0, c.ceiling);
    wallBox('cabin-roof', c.x0 - 0.05, c.x1 + 0.05, c.z0 - 0.05, c.z1 + 0.05, c.ceiling, c.ceiling + c.roof);
    // two crates at the bow (0.6 m: a deck ledge to climb onto)
    C.addPart({ name: 'crate-a', kind: 'box', half: [0.3, 0.3, 0.3], pos: [6.1, 0.3, -1.4], colour: WOOD, tag: 'crate', ...f });
    C.addPart({ name: 'crate-b', kind: 'box', half: [0.3, 0.3, 0.3], pos: [6.1, 0.3, 1.4], colour: WOOD, tag: 'crate', ...f });
    // the dock, beside the port side where the ferry stops (only used by the docking runs)
    const dockPose = ferryMotion('dock', { dockAt: 0 })(1e6);
    const dockLocalToWorld = (p) => toWorld(dockPose, p);
    const dz0 = W + 0.25, dz1 = W + 3.25;
    const corners = [];
    for (const x of [-6, 6]) for (const z of [dz0, dz1]) for (const y of [-0.6, 0]) corners.push(dockLocalToWorld([x, y, z]));
    C.addPart({ name: 'dock', kind: 'hull', points: corners, group: G.DOCK, colour: GREY, tag: 'dock' });
    C.ferryParts = C.parts.filter((p) => p.frame === 'ferry');
    // spots on board (in the ferry's frame)
    C.spots['deck-mid'] = { pos: [-1.0, 0, -1.2], yaw: 90, frame: 'ferry' };
    C.spots['deck-aft'] = { pos: [-2.6, 0, 0.8], yaw: 90, frame: 'ferry' };
    C.spots['deck-bow'] = { pos: [4.0, 0, -2.0], yaw: 90, frame: 'ferry' };
    C.spots['cabin-in'] = { pos: [3.0, 0, 0], yaw: 90, frame: 'ferry' };
    C.spots['stern'] = { pos: [-5.5, 0.6, 0], yaw: 90, frame: 'ferry' };
    C.spots['gangway'] = { pos: [-0.4, 0, 1.9], yaw: 0, frame: 'ferry' };
    C.spots['dock'] = { pos: [-0.4, 0, W + 1.5], yaw: 0, frame: 'ferry' };
    return F;
}

// ------------------------------------------------------------------------------------------- the barrel
export class Barrel {
    constructor(world, glb, pos) {
        this.w = world;
        this.name = 'barrel';
        this.pos = pos.slice();
        this.rot = [0, 0, 0, 1];
        const cols = glbColliders(glb);
        const shapes = cols.map((c) => ({ shape: world.hull(c.points), pos: [0, 0, 0], rot: [0, 0, 0, 1] }));
        this.shape = world.compound(shapes);
        this.id = world.add(this.shape, { pos: this.pos, rot: this.rot, group: G.BARREL, tag: 'barrel', kinematic: true, info: { barrel: this } });
        // what is drawn: its radius at every height, and round its middle at the palms' height
        const pts = glbDrawnPoints(glb);
        this.height = Math.max(...pts.map((p) => p[1]));
        this.maxRadius = Math.max(...pts.map((p) => Math.hypot(p[0], p[2])));
        this.palm = new Array(120).fill(0);   // 3-degree bins of heading, the drawn radius at the palms' height
        for (const p of pts) if (p[1] >= 0.76 && p[1] <= 0.88) {
            const b = ((Math.round(headingOf(p[0], p[2]) / 3) % 120) + 120) % 120;
            this.palm[b] = Math.max(this.palm[b], Math.hypot(p[0], p[2]));
        }
        // a bin with no vertex in it takes the nearest filled bins' radius (an empty bin once put the child
        // 0.31 m from the barrel's middle, inside it)
        const filled = this.palm.map((r, i) => (r > 0 ? i : -1)).filter((i) => i >= 0);
        if (filled.length) {
            const src = this.palm.slice();
            for (let i = 0; i < 120; i++) if (src[i] === 0) {
                let best = 0;
                for (let d = 1; d < 60 && !best; d++) best = Math.max(src[(i + d) % 120], src[(i + 120 - d) % 120]);
                this.palm[i] = best;
            }
        }
        this.emptyPalmBins = 120 - filled.length;
        // the moving barrel's own sweep shape: a cylinder round all of it that's drawn, lifted off the ground
        this.sweepShape = world.cylinder(this.maxRadius, this.height - 0.02);
        this.pushing = false;
    }
    /** How far the drawn barrel reaches toward a child pushing it the way `dir` points (the palms' height). */
    radiusToward(dir) {
        const h = headingOf(-dir[0], -dir[2]);
        const b = ((Math.round(h / 3) % 120) + 120) % 120;
        return Math.max(this.palm[b], this.palm[(b + 1) % 120], this.palm[(b + 119) % 120]);
    }
    centre() { return [this.pos[0], this.pos[1] + this.height / 2, this.pos[2]]; }
    /** How far it can slide along dir (up to dist) before its drawn shape meets anything, on level ground. */
    sweepAllowed(dir, dist) {
        const skin = 0.004;
        const from = add(this.centre(), [0, 0.01, 0]);
        const to = add(from, mul(dir, dist));
        const hit = this.w.sweepShape(this.sweepShape, from, to, G.STATIC | G.FERRY | G.TRELLIS | G.DOCK | G.THIN);
        let allowed = hit.hit ? Math.max(0, hit.fraction * dist - skin) : dist;
        // stay on level ground: the foot must keep its height
        const at = add(this.pos, mul(dir, allowed));
        const g = this.w.ray([at[0], this.pos[1] + 0.3, at[2]], [at[0], this.pos[1] - 0.3, at[2]], G.STATIC | G.DOCK);
        if (!g.hit || Math.abs(g.point[1] - this.pos[1]) > 0.01) allowed = 0;
        return allowed;
    }
    moveBy(d) {
        this.pos = add(this.pos, d);
        this.w.setPose(this.id, this.pos, this.rot);
    }
    /** The deepest its drawn shape (as its sweep cylinder) goes into anything. */
    depth() {
        let worst = 0;
        for (const k of this.w.contactsOf(this.sweepShape, add(this.centre(), [0, 0.01, 0]), G.STATIC | G.FERRY | G.TRELLIS | G.DOCK | G.THIN, "barrel-cyl")) worst = Math.max(worst, k.depth);
        return worst;
    }
}
