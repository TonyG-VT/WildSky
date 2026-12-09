#!/usr/bin/env node
// Makes the stand-in Gearling: a plain test body built to the Gearling model contract (README, "The model contract")
// so the page, the checks and the films can be proven before a real Gearling exists. It is not a Gearling and not
// a look: grey boxes on joints, two ball eyes with lids, and a cowl shell whose morph target `block` turns it into
// the 20 cm cube.
//
//   node engine-tests/gearlings/tools/make-standin.mjs [--out DIR]
//
// Writes into models/standin/ (or DIR): standin.plain.glb (float geometry, a PNG texture), standin.lite.plain.glb
// (fewer segments, the same names; the export tool makes the web copies of both), rig-map.json and a placeholder
// reference.png. Before writing, it poses the end of `fold` on the CPU and stops if the block is not the 20 cm
// cube with everything inside it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const OUT = args.includes('--out') ? path.resolve(args[args.indexOf('--out') + 1]) : path.resolve(HERE, '..', 'models', 'standin');
const SLUG = 'standin';
const ROOT = 'gearling.standin';
const FPS = 30;
const EDGE = 0.2;   // the block's edge, metres

// ---------------------------------------------------------------- small maths (glTF order: quaternions x y z w)
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a, b) => a.map((c, i) => c + b[i]);
const sub = (a, b) => a.map((c, i) => c - b[i]);
const scale = (a, s) => a.map((c) => c * s);
const lerp = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
const rad = (d) => (d * Math.PI) / 180;
const quat = (axis, deg) => { const [x, y, z] = norm(axis); const h = rad(deg) / 2, s = Math.sin(h); return [x * s, y * s, z * s, Math.cos(h)]; };
const qmul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const smooth = (a, b, t) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };
/** Column-major 4x4 from translation, rotation and scale (glTF's own order: T * R * S). */
function trs(t, q, s) {
    const [x, y, z, w] = q;
    const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
    return [
        (1 - 2 * (yy + zz)) * s[0], 2 * (xy + wz) * s[0], 2 * (xz - wy) * s[0], 0,
        2 * (xy - wz) * s[1], (1 - 2 * (xx + zz)) * s[1], 2 * (yz + wx) * s[1], 0,
        2 * (xz + wy) * s[2], 2 * (yz - wx) * s[2], (1 - 2 * (xx + yy)) * s[2], 0,
        t[0], t[1], t[2], 1,
    ];
}
function mmul(a, b) {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
}
const apply = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);

// ---------------------------------------------------------------- the joints (rest positions in the model's frame)
// Every joint has identity rotation and scale 1 at rest; its origin is its hinge.
const EYE_FWD = { L: norm([0.4, 0, 0.92]), R: norm([-0.4, 0, 0.92]) };
const JOINTS = [
    { name: 'body', parent: null, at: [0, 0.15, 0] },
    { name: 'cowl', parent: 'body', at: [0, 0.21, 0] },
    { name: 'eye-mount.L', parent: 'body', at: [0.06, 0.2, 0.075] },
    { name: 'eye.L', parent: 'eye-mount.L', at: [0.06, 0.3, 0.08] },
    { name: 'eyelid.L', parent: 'eye-mount.L', at: [0.06, 0.3, 0.08] },
    { name: 'eyelid.low.L', parent: 'eye-mount.L', at: [0.06, 0.3, 0.08] },
    { name: 'eye-mount.R', parent: 'body', at: [-0.06, 0.2, 0.075] },
    { name: 'eye.R', parent: 'eye-mount.R', at: [-0.06, 0.3, 0.08] },
    { name: 'eyelid.R', parent: 'eye-mount.R', at: [-0.06, 0.3, 0.08] },
    { name: 'eyelid.low.R', parent: 'eye-mount.R', at: [-0.06, 0.3, 0.08] },
    { name: 'boom', parent: 'body', at: [0, 0.25, -0.09] },
    ...['L', 'R'].flatMap((side) => [0.11, 0, -0.11].map((z, i) => ({ name: `pad.${side}.0${i + 1}`, parent: 'body', at: [side === 'L' ? 0.11 : -0.11, 0.1, z] }))),
];
const JI = new Map(JOINTS.map((j, i) => [j.name, i]));
const restLocal = (j) => (j.parent ? sub(j.at, JOINTS[JI.get(j.parent)].at) : j.at.slice());
// markers: empty nodes under a joint, at a local offset
const MARKERS = [
    { name: 'carry-spot', parent: 'cowl', t: [0, 0.04, 0] },
    { name: 'chirp', parent: 'body', t: [0, 0.02, 0.09] },
    { name: 'socket.top', parent: 'cowl', t: [0, EDGE / 2, 0] },
    { name: 'socket.bottom', parent: 'cowl', t: [0, -EDGE / 2, 0] },
];
const LID = { axis: [1, 0, 0], upperShut: 64, lowerShut: -24 };

// ---------------------------------------------------------------- the clips: each joint's local pose at a time
// Returns { joints: Map(name -> {t, r, s}) for the joints the clip moves away from rest, weight }.
const I = [0, 0, 0, 1], ONE = [1, 1, 1];
const PADS = JOINTS.filter((j) => j.name.startsWith('pad.'));
/** The pose at the end of `fold` (the block), mixed toward rest by `k` (1 = block). */
function foldPose(t) {
    const out = new Map();
    const parts = smooth(0, 1.2, t), lids = smooth(0, 0.4, t), drop = smooth(0.6, 2.0, t);
    out.set('body', { t: lerp([0, 0.15, 0], [0, 0.1, 0], drop), r: I, s: ONE });
    out.set('cowl', { t: lerp([0, 0.06, 0], [0, 0, 0], drop), r: I, s: ONE });
    for (const side of ['L', 'R']) {
        const x = side === 'L' ? 1 : -1;
        out.set(`eye-mount.${side}`, { t: lerp([0.06 * x, 0.05, 0.075], [0.035 * x, 0, 0.03], parts), r: quat([1, 0, 0], 70 * parts), s: lerp(ONE, [0.4, 0.4, 0.4], parts) });
        out.set(`eyelid.${side}`, { t: [0, 0.1, 0.005], r: quat(LID.axis, LID.upperShut * lids), s: ONE });
        out.set(`eyelid.low.${side}`, { t: [0, 0.1, 0.005], r: quat(LID.axis, LID.lowerShut * lids), s: ONE });
    }
    out.set('boom', { t: lerp([0, 0.1, -0.09], [0, 0.035, -0.06], parts), r: I, s: lerp(ONE, [0.4, 0.4, 0.4], parts) });
    for (const p of PADS) {
        const r = restLocal(p);
        out.set(p.name, { t: lerp(r, [r[0] * 0.41, 0, r[2] * 0.5], parts), r: I, s: lerp(ONE, [0.4, 0.4, 0.4], parts) });
    }
    return { joints: out, weight: smooth(1.0, 2.4, t) };
}
const CLIPS = {
    idle: { length: 4.0, loop: true, at(t) {
        const out = new Map(), a = (2 * Math.PI * t) / 4;
        out.set('body', { t: add([0, 0.15, 0], [0, 0.003 * Math.sin(2 * a), 0]), r: I, s: ONE });
        out.set('eye-mount.L', { t: [0.06, 0.05, 0.075], r: quat([0, 1, 0], 6 * Math.sin(a)), s: ONE });
        out.set('eye-mount.R', { t: [-0.06, 0.05, 0.075], r: quat([0, 1, 0], 6 * Math.sin(a + 0.6)), s: ONE });
        out.set('boom', { t: [0, 0.1, -0.09], r: quat([1, 0, 0], -3 * (1 - Math.cos(a))), s: ONE });
        return { joints: out, weight: 0 };
    } },
    drive: { length: 0.4, loop: true, ground_speed_mps: 0.3, at(t) {
        const out = new Map(), a = (2 * Math.PI * t) / 0.4;
        out.set('body', { t: add([0, 0.15, 0], [0, 0.002 * Math.sin(2 * a), 0]), r: I, s: ONE });
        PADS.forEach((p, i) => {
            const phase = ((i % 3) + (p.name.includes('.R.') ? 1 : 0)) % 2 ? Math.PI : 0;   // neighbours and opposite pads alternate
            out.set(p.name, { t: add(restLocal(p), [0, 0.006 * Math.max(0, Math.sin(a + phase)), 0]), r: I, s: ONE });
        });
        return { joints: out, weight: 0 };
    } },
    fold: { length: 2.6, loop: false, ends_in: 'block', at: (t) => foldPose(t) },
    unfold: { length: 2.6, loop: false, starts_in: 'block', at: (t) => foldPose(2.6 - t) },
    blink: { length: 0.3, loop: false, at(t) {
        const out = new Map();
        const k = t < 0.07 ? smooth(0, 0.07, t) : t < 0.1 ? 1 : 1 - smooth(0.1, 0.23, t);
        for (const side of ['L', 'R']) {
            out.set(`eyelid.${side}`, { t: [0, 0.1, 0.005], r: quat(LID.axis, LID.upperShut * k), s: ONE });
            out.set(`eyelid.low.${side}`, { t: [0, 0.1, 0.005], r: quat(LID.axis, LID.lowerShut * k), s: ONE });
        }
        return { joints: out, weight: 0 };
    } },
    // block-form placeholders so the clasp film has something to play: the block nudges 1 cm sideways and back
    clasp: { length: 1.0, loop: false, starts_in: 'block', ends_in: 'block', at(t) {
        const p = foldPose(2.6);
        p.joints.set('cowl', { t: [0.01 * Math.sin(Math.PI * t), 0, 0], r: I, s: ONE });
        return p;
    } },
    unclasp: { length: 1.0, loop: false, starts_in: 'block', ends_in: 'block', at(t) {
        const p = foldPose(2.6);
        p.joints.set('cowl', { t: [-0.01 * Math.sin(Math.PI * t), 0, 0], r: I, s: ONE });
        return p;
    } },
};
/** Full local pose of every joint for a clip at time t. */
function clipPose(clip, t) {
    const { joints, weight } = clip.at(t);
    const pose = new Map();
    for (const j of JOINTS) pose.set(j.name, joints.get(j.name) ?? { t: restLocal(j), r: I, s: ONE });
    return { pose, weight };
}

// ---------------------------------------------------------------- geometry
// Texture: a 256 px atlas of flat 64 px cells; every face maps into the middle half of its cell, so halving the
// texture down to 32 px never blends one cell into the next.
const CELLS = {
    shell: [200, 198, 192], chassis: [128, 130, 134], front: [84, 98, 124], pad: [58, 58, 60],
    white: [238, 238, 232], pupil: [16, 16, 18], lid: [150, 148, 144], boom: [104, 104, 100], stalk: [140, 140, 138],
};
const CELL_INDEX = Object.fromEntries(Object.keys(CELLS).map((k, i) => [k, i]));
const cellUV = (cell, s, t) => {   // s, t in 0..1 across the face
    const i = CELL_INDEX[cell], cx = i % 4, cy = Math.floor(i / 4);
    return [(cx * 64 + 16 + 32 * s) / 256, (cy * 64 + 16 + 32 * t) / 256];
};
async function atlasPng() {
    const px = Buffer.alloc(256 * 256 * 4);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const i = Math.floor(y / 64) * 4 + Math.floor(x / 64);
        const c = Object.values(CELLS)[i] ?? [128, 128, 128];
        px.set([c[0], c[1], c[2], 255], (y * 256 + x) * 4);
    }
    return sharp(px, { raw: { width: 256, height: 256, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
}

class Builder {
    constructor() { this.pos = []; this.nrm = []; this.uv = []; this.joint = []; this.idx = []; this.tpos = []; this.tnrm = []; }
    get count() { return this.pos.length / 3; }
    vert(p, n, uv, joint, target = null) {
        this.pos.push(...p); this.nrm.push(...n); this.uv.push(...uv); this.joint.push(joint);
        if (target) { this.tpos.push(...sub(target.p, p)); this.tnrm.push(...sub(target.n, n)); }
        return this.count - 1;
    }
    tri(a, b, c) { this.idx.push(a, b, c); }
}
const FACES = [   // normal, u, v with u x v = normal (counter-clockwise seen from outside)
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];
function box(b, centre, size, joint, cell, cellFor = null) {
    const h = scale(size, 0.5);
    for (const f of FACES) {
        const c = cellFor ? cellFor(f.n) : cell;
        const corner = (s, t) => add(centre, [0, 1, 2].map((k) => f.n[k] * h[k] + f.u[k] * s * h[k] + f.v[k] * t * h[k]));
        const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => b.vert(corner(s, t), f.n, cellUV(c, (s + 1) / 2, (t + 1) / 2), joint));
        b.tri(q[0], q[1], q[2]); b.tri(q[0], q[2], q[3]);
    }
}
/** A spherical band around axis f (frame a, b, f right-handed), polar angles th0..th1, as rings x segments. */
function band(b, centre, radius, f, th0, th1, rings, segs, joint, cell) {
    const a = Math.abs(f[1]) > 0.9 ? norm(cross([0, 0, 1], f)) : norm(sub([0, 1, 0], scale(f, f[1])));
    const bb = cross(f, a);
    const dir = (th, ph) => add(scale(f, Math.cos(th)), scale(add(scale(a, Math.cos(ph)), scale(bb, Math.sin(ph))), Math.sin(th)));
    const grid = [];
    for (let i = 0; i <= rings; i++) {
        const th = th0 + ((th1 - th0) * i) / rings, row = [];
        for (let j = 0; j <= segs; j++) {
            const d = dir(th, (2 * Math.PI * j) / segs);
            // a ring at a pole is one point: one vertex for the whole ring
            row.push(Math.sin(th) < 1e-9 && j > 0 ? row[0] : b.vert(add(centre, scale(d, radius)), d, cellUV(cell, j / segs, i / rings), joint));
        }
        grid.push(row);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
        const v00 = grid[i][j], v10 = grid[i + 1][j], v11 = grid[i + 1][j + 1], v01 = grid[i][j + 1];
        if (v10 !== v11) b.tri(v00, v10, v11);
        if (v00 !== v01) b.tri(v00, v11, v01);
    }
}
/** The cowl: a rounded box (inner half-extents E, radius r) whose morph target is a cube of edge EDGE, both around c. */
function shell(b, c, E, r, n, joint, cell) {
    for (const f of FACES) {
        const grid = [];
        for (let i = 0; i <= n; i++) {
            const row = [];
            for (let j = 0; j <= n; j++) {
                const s = -1 + (2 * j) / n, t = -1 + (2 * i) / n;
                const q = [0, 1, 2].map((k) => f.n[k] + f.u[k] * s + f.v[k] * t);   // on the unit cube
                const onBox = q.map((v, k) => v * (E[k] + r));
                const k3 = onBox.map((v, k) => Math.max(-E[k], Math.min(E[k], v)));
                const d = sub(onBox, k3), dl = Math.hypot(...d);
                const nn = dl > 1e-12 ? scale(d, 1 / dl) : f.n;
                const p = add(c, add(k3, scale(nn, r)));
                row.push(b.vert(p, nn, cellUV(cell, (s + 1) / 2, (t + 1) / 2), joint, { p: add(c, scale(q, EDGE / 2)), n: f.n }));
            }
            grid.push(row);
        }
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
            const v00 = grid[i][j], v01 = grid[i][j + 1], v11 = grid[i + 1][j + 1], v10 = grid[i + 1][j];
            b.tri(v00, v01, v11); b.tri(v00, v11, v10);
        }
    }
}

function buildGeometry(lite) {
    const eyeSegs = lite ? 12 : 28, eyeRings = lite ? 6 : 14, shellN = lite ? 6 : 12;
    const body = new Builder(), sh = new Builder();
    const J = (name) => JI.get(name);
    box(body, [0, 0.15, 0], [0.16, 0.1, 0.18], J('body'), 'chassis', (n) => (n[2] > 0.5 ? 'front' : 'chassis'));
    for (const side of ['L', 'R']) {
        const x = side === 'L' ? 0.06 : -0.06, eye = [x, 0.3, 0.08];
        box(body, [x, 0.2375, 0.075], [0.022, 0.075, 0.022], J(`eye-mount.${side}`), 'stalk');
        band(body, eye, 0.028, EYE_FWD[side], 0, 0.45, lite ? 2 : 3, eyeSegs, J(`eye.${side}`), 'pupil');
        band(body, eye, 0.028, EYE_FWD[side], 0.45, Math.PI, eyeRings, eyeSegs, J(`eye.${side}`), 'white');
        band(body, eye, 0.032, [0, 1, 0], 0, rad(62), lite ? 3 : 6, eyeSegs, J(`eyelid.${side}`), 'lid');
        band(body, eye, 0.031, [0, -1, 0], 0, rad(42), lite ? 2 : 4, eyeSegs, J(`eyelid.low.${side}`), 'lid');
    }
    box(body, [0, 0.258, 0.045], [0.03, 0.016, 0.27], J('boom'), 'boom');
    box(body, [0, 0.25, 0.2], [0.07, 0.04, 0.04], J('boom'), 'boom');
    for (const p of PADS) box(body, [p.at[0], 0.05, p.at[2]], [0.04, 0.1, 0.08], J(p.name), 'pad');
    shell(sh, [0, 0.21, 0], [0.115, 0.02, 0.135], 0.02, shellN, J('cowl'), 'shell');
    return { body, shell: sh };
}

// ---------------------------------------------------------------- the CPU proof: rest box and the block at fold's end
function worldMatrices(pose) {
    const world = new Map();
    for (const j of JOINTS) {   // parents come first in JOINTS
        const l = pose.get(j.name);
        const m = trs(l.t, l.r, l.s);
        world.set(j.name, j.parent ? mmul(world.get(j.parent), m) : m);
    }
    return world;
}
function drawnBox(geo, pose, weight) {
    const world = worldMatrices(pose);
    const skin = JOINTS.map((j) => mmul(world.get(j.name), trs(scale(j.at, -1), I, ONE)));
    const box3 = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const b of [geo.body, geo.shell]) {
        for (let v = 0; v < b.count; v++) {
            let p = b.pos.slice(v * 3, v * 3 + 3);
            if (b.tpos.length) p = add(p, scale(b.tpos.slice(v * 3, v * 3 + 3), weight));
            const w = apply(skin[b.joint[v]], p);
            for (let k = 0; k < 3; k++) { box3.min[k] = Math.min(box3.min[k], w[k]); box3.max[k] = Math.max(box3.max[k], w[k]); }
        }
    }
    return box3;
}

// ---------------------------------------------------------------- the glTF file
async function writeGlb(file, lite, png) {
    const geo = buildGeometry(lite);
    const doc = new Document();
    doc.getRoot().getAsset().generator = 'engine-tests/gearlings/tools/make-standin.mjs';
    const buf = doc.createBuffer('standin');
    const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buf);
    const scene = doc.createScene('Scene');
    const root = doc.createNode(ROOT).setExtras({ standin: true });
    scene.addChild(root);
    const nodes = new Map();
    for (const j of JOINTS) {
        const n = doc.createNode(j.name).setTranslation(restLocal(j));
        (j.parent ? nodes.get(j.parent) : root).addChild(n);
        nodes.set(j.name, n);
    }
    for (const m of MARKERS) nodes.get(m.parent).addChild(doc.createNode(m.name).setTranslation(m.t).setExtras({ marker: true }));

    const ibm = new Float32Array(JOINTS.length * 16);
    JOINTS.forEach((j, i) => ibm.set(trs(scale(j.at, -1), I, ONE), i * 16));
    const skin = doc.createSkin('standin-skin').setSkeleton(root).setInverseBindMatrices(acc('MAT4', ibm));
    for (const j of JOINTS) skin.addJoint(nodes.get(j.name));

    const tex = doc.createTexture('standin-colour').setImage(png).setMimeType('image/png').setURI('standin-colour.png');
    const mat = doc.createMaterial('standin').setBaseColorTexture(tex).setRoughnessFactor(0.6).setMetallicFactor(0);

    const prim = (b) => {
        const joints = new Uint8Array(b.count * 4), weights = new Float32Array(b.count * 4);
        b.joint.forEach((j, v) => { joints[v * 4] = j; weights[v * 4] = 1; });
        const p = doc.createPrimitive().setMaterial(mat)
            .setAttribute('POSITION', acc('VEC3', new Float32Array(b.pos)))
            .setAttribute('NORMAL', acc('VEC3', new Float32Array(b.nrm)))
            .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(b.uv)))
            .setAttribute('JOINTS_0', acc('VEC4', joints))
            .setAttribute('WEIGHTS_0', acc('VEC4', weights))
            .setIndices(acc('SCALAR', b.count > 65535 ? new Uint32Array(b.idx) : new Uint16Array(b.idx)));
        if (b.tpos.length) {
            p.addTarget(doc.createPrimitiveTarget('block')
                .setAttribute('POSITION', acc('VEC3', new Float32Array(b.tpos)))
                .setAttribute('NORMAL', acc('VEC3', new Float32Array(b.tnrm))));
        }
        return p;
    };
    const bodyMesh = doc.createMesh(`${SLUG}-body`).addPrimitive(prim(geo.body));
    const shellMesh = doc.createMesh(`${SLUG}-shell`).addPrimitive(prim(geo.shell)).setWeights([0]);
    root.addChild(doc.createNode(`${SLUG}-body`).setMesh(bodyMesh).setSkin(skin));
    const shellNode = doc.createNode(`${SLUG}-shell`).setMesh(shellMesh).setSkin(skin);
    root.addChild(shellNode);

    // the collision node: one plain box round the working body (no material; the page hides it)
    const rest = drawnBox(geo, clipPose(CLIPS.idle, 0).pose, 0);
    const cb = new Builder();
    box(cb, scale(add(rest.min, rest.max), 0.5), sub(rest.max, rest.min), 0, 'chassis');
    const collMesh = doc.createMesh(`${SLUG}.collision`).addPrimitive(doc.createPrimitive()
        .setAttribute('POSITION', acc('VEC3', new Float32Array(cb.pos))).setIndices(acc('SCALAR', new Uint16Array(cb.idx))));
    root.addChild(doc.createNode(`${SLUG}.collision`).setMesh(collMesh));

    // clips: 30 keys a second, linear; a channel that never changes is written as STEP with keys at 0 and the end
    for (const [name, clip] of Object.entries(CLIPS)) {
        const n = Math.round(clip.length * FPS);
        const times = Float32Array.from({ length: n + 1 }, (_, i) => i / FPS);
        const frames = Array.from({ length: n + 1 }, (_, i) => clipPose(clip, i / FPS));
        const anim = doc.createAnimation(name);
        const inLinear = acc('SCALAR', times), inStep = acc('SCALAR', new Float32Array([0, times[n]]));
        const channel = (node, pathName, values, comps) => {
            const constant = values.every((v) => v.every((c, k) => Math.abs(c - values[0][k]) < 1e-9));
            const out = constant ? [...values[0], ...values[0]] : values.flat();
            const sampler = doc.createAnimationSampler().setInput(constant ? inStep : inLinear)
                .setOutput(acc(comps === 1 ? 'SCALAR' : `VEC${comps}`, new Float32Array(out))).setInterpolation(constant ? 'STEP' : 'LINEAR');
            anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(pathName).setSampler(sampler));
        };
        for (const j of JOINTS) {
            if (j.name.startsWith('eye.')) continue;   // the game aims the eyes: no clip keys them
            channel(nodes.get(j.name), 'translation', frames.map((f) => f.pose.get(j.name).t), 3);
            channel(nodes.get(j.name), 'rotation', frames.map((f) => f.pose.get(j.name).r), 4);
            channel(nodes.get(j.name), 'scale', frames.map((f) => f.pose.get(j.name).s), 3);
        }
        channel(shellNode, 'weights', frames.map((f) => [f.weight]), 1);
    }
    const io = new NodeIO();
    await io.write(file, doc);
    return geo;
}

function checkBlock(geo, label) {
    const end = clipPose(CLIPS.fold, CLIPS.fold.length);
    const b = drawnBox(geo, end.pose, end.weight);
    const size = sub(b.max, b.min), centre = scale(add(b.min, b.max), 0.5);
    const bad = [];
    for (let k = 0; k < 3; k++) if (Math.abs(size[k] - EDGE) > 0.002) bad.push(`edge ${'xyz'[k]} ${size[k].toFixed(4)}`);
    if (Math.abs(centre[0]) > 0.002 || Math.abs(centre[2]) > 0.002) bad.push(`centre ${centre.map((v) => v.toFixed(4))}`);
    if (Math.abs(b.min[1]) > 0.002) bad.push(`bottom at y ${b.min[1].toFixed(4)}`);
    if (bad.length) throw new Error(`${label}: the end of fold is not the block: ${bad.join(', ')}`);
    const rest = drawnBox(geo, clipPose(CLIPS.idle, 0).pose, 0);
    return { block: { min: b.min, max: b.max }, rest: { min: rest.min, max: rest.max } };
}

const r3 = (v) => Math.round(v * 1000) / 1000;
async function main() {
    fs.mkdirSync(OUT, { recursive: true });
    const png = await atlasPng();
    const geo = await writeGlb(path.join(OUT, `${SLUG}.plain.glb`), false, png);
    const geoLite = await writeGlb(path.join(OUT, `${SLUG}.lite.plain.glb`), true, png);
    const full = checkBlock(geo, 'standin'), lite = checkBlock(geoLite, 'standin lite');
    const rest = full.rest;
    const eye = (side) => {
        const x = side === 'L' ? 1 : -1;
        return {
            joint: `eye.${side}`, forward: [0.4 * x, 0, 0.92], up: [0, 1, 0], max_yaw_deg: 30, max_pitch_deg: 22,
            upper_lid: `eyelid.${side}`, lower_lid: `eyelid.low.${side}`, lid_axis: LID.axis,
            upper_shut_deg: LID.upperShut, lower_shut_deg: LID.lowerShut, lid_follow: 0.2,
        };
    };
    const clips = Object.fromEntries(Object.entries(CLIPS).map(([n, c]) => [n, Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'at'))]));
    const rig = {
        schema: 'aetherwild-gearling-rig/1',
        id: ROOT, slug: SLUG, skill: null, colour: null,
        note: 'The stand-in made by tools/make-standin.mjs to the Gearling model contract: a test body, not a Gearling.',
        root: ROOT, forward: '+Z', up: '+Y', left: '+X', units: 'm',
        height_m: r3(rest.max[1]), block_edge_m: EDGE,
        size_working_m: { width: r3(rest.max[0] - rest.min[0]), height: r3(rest.max[1] - rest.min[1]), depth: r3(rest.max[2] - rest.min[2]) },
        meshes: { body: `${SLUG}-body`, shell: `${SLUG}-shell` },
        morphs: { block: { mesh: `${SLUG}-shell`, index: 0 } },
        eyes: { L: eye('L'), R: eye('R') },
        clips,
        markers: MARKERS.map((m) => m.name),
        collision: `${SLUG}.collision`,
        expect_nodes: [ROOT, ...JOINTS.map((j) => j.name), `${SLUG}-body`, `${SLUG}-shell`],
        look: { reference: 'reference.png', game_camera: null },
    };
    fs.writeFileSync(path.join(OUT, 'rig-map.json'), JSON.stringify(rig, null, 2) + '\n');
    // the placeholder reference picture: the stand-in has no concept picture
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080"><rect width="1080" height="1080" fill="#3a3d42"/>
<text x="540" y="500" font-family="Helvetica, Arial, sans-serif" font-size="64" fill="#e8e8e4" text-anchor="middle">stand-in</text>
<text x="540" y="590" font-family="Helvetica, Arial, sans-serif" font-size="36" fill="#b8b8b4" text-anchor="middle">no reference picture</text></svg>`;
    await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, 'reference.png'));
    const tris = (g) => (g.body.idx.length + g.shell.idx.length) / 3;
    console.log(JSON.stringify({
        out: OUT, joints: JOINTS.length, clips: Object.keys(CLIPS),
        full: { triangles: tris(geo), vertices: geo.body.count + geo.shell.count, block: full.block, rest: full.rest },
        lite: { triangles: tris(geoLite), vertices: geoLite.body.count + geoLite.shell.count, block: lite.block },
        size_working_m: rig.size_working_m,
    }, (k, v) => (typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v), 1));
}
main().catch((e) => { console.error(e.stack || String(e)); process.exit(1); });
