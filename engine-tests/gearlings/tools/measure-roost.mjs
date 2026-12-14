#!/usr/bin/env node
// Measures a roost GLB without changing it: its nodes and markers, its overall size, what geometry lies inside a box,
// and how far a box (a parked Gearling's block or body) can move up, sideways, forward or back before it touches
// something. Everything is in the file's own glTF frame (metres, +Y up); triangles are clipped exactly, so a big face
// whose corners lie outside the box still counts.
//
//   node measure-roost.mjs nodes FILE.glb [--match REGEX]
//       every node: world position, the world directions of its local axes, yaw of its local +Z, mesh bounds,
//       materials, triangle count and extras; then the whole file's bounds (render meshes and *.collision apart)
//   node measure-roost.mjs clip FILE.glb x0 x1 y0 y1 z0 z1 [--by node|material|mesh] [--skip REGEX] [--only REGEX]
//       the bounds of the geometry inside the box, per group
//   node measure-roost.mjs sweep FILE.glb x0 x1 y0 y1 z0 z1 [--max M] [--skip REGEX] [--only REGEX]
//       for each of +x -x +y +z -z: the free distance before the box touches geometry, and what it touches first
//       (the box's cross-section is shrunk by 1 mm so the surface it stands on doesn't count as a hit)
//   node measure-roost.mjs batch FILE.glb QUERIES.json
//       many clip/sweep queries on one load: QUERIES.json is [{ "name", "cmd": "clip"|"sweep", "box": [6 numbers],
//       "by"?, "max"?, "skip"?, "only"? }, ...]; prints { name: result } in the same shapes as above
//
// --skip / --only match "node|material|mesh" (for example --skip '\.collision$' or --only 'collision').
// Reads meshopt-, Draco- and KTX2-packed files. Run from anywhere; it finds node_modules by walking up.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const argv = process.argv.slice(2);
const flags = {};
const pos = [];
for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) flags[argv[i].slice(2)] = argv[++i];
    else pos.push(argv[i]);
}
const [cmd, file, ...rest] = pos;
if (!cmd || !file) {
    console.error('usage: measure-roost.mjs nodes|clip|sweep FILE.glb [x0 x1 y0 y1 z0 z1] [--by ..] [--skip ..] [--only ..] [--max ..]');
    process.exit(2);
}
const r4 = (v) => Math.round(v * 10000) / 10000;

async function load(path) {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    try {
        const draco3d = (await import('draco3dgltf')).default;
        io.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
    } catch { /* no Draco decoder: fine unless the file uses Draco */ }
    return io.read(path);
}

const apply = (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
];
const dir = (m, p) => {
    const v = [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
    const l = Math.hypot(...v) || 1;
    return v.map((c) => r4(c / l));
};
const emptyBox = () => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
const grow = (b, p) => { for (let k = 0; k < 3; k++) { if (p[k] < b.min[k]) b.min[k] = p[k]; if (p[k] > b.max[k]) b.max[k] = p[k]; } };
const showBox = (b) => (b.min[0] === Infinity ? null : { min: b.min.map(r4), max: b.max.map(r4), size: b.max.map((v, k) => r4(v - b.min[k])) });

/** Every triangle in the scene, in world space, with its node path, material and mesh names. */
function triangles(doc) {
    const out = [];
    const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
    const nodes = [];
    scene.traverse((n) => nodes.push(n));
    for (const node of nodes) {
        const mesh = node.getMesh();
        if (!mesh) continue;
        const m = node.getWorldMatrix();
        for (const prim of mesh.listPrimitives()) {
            const mode = prim.getMode();
            if (mode !== 4 && mode !== 5 && mode !== 6) continue;
            const acc = prim.getAttribute('POSITION');
            if (!acc) continue;
            const pts = [];
            const t = [0, 0, 0];
            for (let i = 0; i < acc.getCount(); i++) pts.push(apply(m, acc.getElement(i, t)));
            const ind = prim.getIndices();
            const idx = ind ? Array.from({ length: ind.getCount() }, (_, i) => ind.getScalar(i)) : pts.map((_, i) => i);
            const tag = { node: node.getName(), material: prim.getMaterial()?.getName() ?? '', mesh: mesh.getName() };
            tag.key = `${tag.node}|${tag.material}|${tag.mesh}`;
            const push = (a, b, c) => out.push({ p: [pts[a], pts[b], pts[c]], tag });
            if (mode === 4) for (let i = 0; i + 2 < idx.length; i += 3) push(idx[i], idx[i + 1], idx[i + 2]);
            else if (mode === 5) for (let i = 0; i + 2 < idx.length; i++) i % 2 ? push(idx[i + 1], idx[i], idx[i + 2]) : push(idx[i], idx[i + 1], idx[i + 2]);
            else for (let i = 1; i + 1 < idx.length; i++) push(idx[0], idx[i], idx[i + 1]);
        }
    }
    return out;
}

/** Sutherland-Hodgman: the part of a polygon inside an axis-aligned box ([x0,x1,y0,y1,z0,z1]), or null. */
function clipToBox(poly, b) {
    let p = poly;
    for (let k = 0; k < 3; k++) {
        for (const [v, keepAbove] of [[b[2 * k], true], [b[2 * k + 1], false]]) {
            if (!Number.isFinite(v)) continue;
            const q = [];
            for (let i = 0; i < p.length; i++) {
                const a = p[i], c = p[(i + 1) % p.length];
                const da = keepAbove ? a[k] - v : v - a[k];
                const dc = keepAbove ? c[k] - v : v - c[k];
                if (da >= 0) q.push(a);
                if ((da >= 0) !== (dc >= 0)) {
                    const s = da / (da - dc);
                    q.push([a[0] + (c[0] - a[0]) * s, a[1] + (c[1] - a[1]) * s, a[2] + (c[2] - a[2]) * s]);
                }
            }
            p = q;
            if (!p.length) return null;
        }
    }
    return p;
}
const triMayHit = (t, b) => {
    for (let k = 0; k < 3; k++) {
        const lo = Math.min(t.p[0][k], t.p[1][k], t.p[2][k]), hi = Math.max(t.p[0][k], t.p[1][k], t.p[2][k]);
        if (hi < b[2 * k] || lo > b[2 * k + 1]) return false;
    }
    return true;
};

function inside(tris, b, by) {
    const groups = new Map();
    for (const t of tris) {
        if (!triMayHit(t, b)) continue;
        const c = clipToBox(t.p, b);
        if (!c) continue;
        const g = t.tag[by] || '(unnamed)';
        if (!groups.has(g)) groups.set(g, { box: emptyBox(), tris: 0 });
        const e = groups.get(g);
        e.tris++;
        for (const p of c) grow(e.box, p);
    }
    return [...groups].map(([group, e]) => ({ group, tris: e.tris, ...showBox(e.box) })).sort((a, b2) => a.min[1] - b2.min[1]);
}

function sweep(tris, b, max) {
    const e = 0.001;
    const [x0, x1, y0, y1, z0, z1] = b;
    const ways = {
        '+x': { box: [x1, x1 + max, y0 + e, y1 - e, z0 + e, z1 - e], k: 0, from: x1, sign: 1 },
        '-x': { box: [x0 - max, x0, y0 + e, y1 - e, z0 + e, z1 - e], k: 0, from: x0, sign: -1 },
        '+y': { box: [x0 + e, x1 - e, y1, y1 + max, z0 + e, z1 - e], k: 1, from: y1, sign: 1 },
        '+z': { box: [x0 + e, x1 - e, y0 + e, y1 - e, z1, z1 + max], k: 2, from: z1, sign: 1 },
        '-z': { box: [x0 + e, x1 - e, y0 + e, y1 - e, z0 - max, z0], k: 2, from: z0, sign: -1 }
    };
    const res = {};
    for (const [name, w] of Object.entries(ways)) {
        let best = null;
        for (const t of tris) {
            if (!triMayHit(t, w.box)) continue;
            const c = clipToBox(t.p, w.box);
            if (!c) continue;
            for (const p of c) {
                const d = (p[w.k] - w.from) * w.sign;
                if (!best || d < best.free) best = { free: d, at: p, tag: t.tag };
            }
        }
        res[name] = best ? { free: r4(best.free), at: best.at.map(r4), node: best.tag.node, material: best.tag.material } : { free: `> ${max}` };
    }
    return res;
}

const doc = await load(file);
if (cmd === 'nodes') {
    const match = flags.match ? new RegExp(flags.match) : null;
    const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
    const list = [];
    const all = emptyBox(), render = emptyBox(), coll = emptyBox();
    scene.traverse((n) => {
        const m = n.getWorldMatrix();
        const mesh = n.getMesh();
        const b = emptyBox();
        let tris = 0;
        const mats = new Set();
        if (mesh) for (const prim of mesh.listPrimitives()) {
            const acc = prim.getAttribute('POSITION');
            if (!acc) continue;
            const t = [0, 0, 0];
            for (let i = 0; i < acc.getCount(); i++) {
                const p = apply(m, acc.getElement(i, t));
                grow(b, p); grow(all, p); grow(/\.collision$|collider/i.test(n.getName()) ? coll : render, p);
            }
            tris += (prim.getIndices()?.getCount() ?? acc.getCount()) / 3;
            mats.add(prim.getMaterial()?.getName() ?? '');
        }
        if (match && !match.test(n.getName())) return;
        const zAxis = dir(m, [0, 0, 1]);
        list.push({
            name: n.getName(), parent: n.getParentNode()?.getName() ?? null,
            pos: [m[12], m[13], m[14]].map(r4), x: dir(m, [1, 0, 0]), y: dir(m, [0, 1, 0]), z: zAxis,
            yawOfPlusZ: r4(Math.atan2(zAxis[0], zAxis[2]) * 180 / Math.PI),
            ...(mesh ? { mesh: mesh.getName(), tris, materials: [...mats], bounds: showBox(b) } : {}),
            ...(Object.keys(n.getExtras() ?? {}).length ? { extras: n.getExtras() } : {})
        });
    });
    const used = doc.getRoot().listExtensionsUsed().map((x) => x.extensionName);
    console.log(JSON.stringify({ file, extensions: used, nodes: list.length, all: showBox(all), render: showBox(render), collision: showBox(coll), list }, null, 1));
} else {
    const all = triangles(doc);
    const pick = (sk, on) => all.filter((t) => !(sk && new RegExp(sk).test(t.tag.key)) && !(on && !new RegExp(on).test(t.tag.key)));
    const run = (q) => {
        const tris = pick(q.skip, q.only);
        if (q.cmd === 'clip') return { box: q.box, by: q.by ?? 'node', groups: inside(tris, q.box, q.by ?? 'node') };
        if (q.cmd === 'sweep') return { box: q.box, sweep: sweep(tris, q.box, Number(q.max ?? 1)) };
        throw new Error('unknown query ' + q.cmd);
    };
    if (cmd === 'batch') {
        const { readFileSync } = await import('node:fs');
        const out = {};
        for (const q of JSON.parse(readFileSync(rest[0], 'utf8'))) out[q.name] = run(q);
        console.log(JSON.stringify({ file, results: out }, null, 1));
    } else {
        const b = rest.slice(0, 6).map(Number);
        if (b.length !== 6 || b.some((v) => Number.isNaN(v))) { console.error('need x0 x1 y0 y1 z0 z1'); process.exit(2); }
        if (cmd !== 'clip' && cmd !== 'sweep') { console.error('unknown command ' + cmd); process.exit(2); }
        console.log(JSON.stringify({ file, ...run({ cmd, box: b, by: flags.by, max: flags.max, skip: flags.skip, only: flags.only }) }, null, 1));
    }
}
