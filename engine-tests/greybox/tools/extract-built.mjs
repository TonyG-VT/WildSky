// extract-built.mjs: reads the built roost-corner pieces (the library's aw-bakery, aw-trellis, aw-roost-frame,
// aw-chalk-board, aw-barrel, aw-dock, copied here by `library use`) and writes what the grey box needs from them
// into data/built-pieces.json: every collision node's triangles and every marker, in each piece's own root frame,
// with the file's sha256 so a changed piece is noticed. The big .glb copies stay out of git (the lock records
// them); this small file is what the grey box is built from.
//
//   node engine-tests/greybox/tools/extract-built.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readGlb, glbNodes } from '../../movement/src/ammo-world.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'library.lock.json'), 'utf8'));

function accessor(glb, index) {
    const { json, bin } = glb;
    const acc = json.accessors[index];
    const view = json.bufferViews[acc.bufferView];
    const base = (view.byteOffset || 0) + (acc.byteOffset || 0);
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
    const size = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[acc.componentType];
    const stride = view.byteStride || comps * size;
    const read = { 5126: (o) => bin.getFloat32(o, true), 5125: (o) => bin.getUint32(o, true), 5123: (o) => bin.getUint16(o, true), 5121: (o) => bin.getUint8(o) }[acc.componentType];
    const out = [];
    for (let i = 0; i < acc.count; i++) {
        const o = base + i * stride;
        const v = [];
        for (let c = 0; c < comps; c++) v.push(read(o + c * size));
        out.push(comps === 1 ? v[0] : v);
    }
    return out;
}
const apply = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const r5 = (v) => Math.round(v * 1e5) / 1e5;

const out = { format: 'aetherwild.greybox.built-pieces/1', made_by: 'engine-tests/greybox/tools/extract-built.mjs', pieces: {} };
for (const [id, entry] of Object.entries(lock.entries)) {
    const file = entry.files.find((f) => f.path.endsWith('.glb'));
    const abs = path.join(ROOT, file.path);
    const bytes = fs.readFileSync(abs);
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha !== file.sha256) throw new Error(`${id}: ${file.path} differs from the lock's sha256`);
    const glb = readGlb(bytes);
    const nodes = glbNodes(glb);
    const colliders = [];
    const markers = {};
    for (const n of nodes) {
        if (n.node.mesh === undefined) {
            markers[n.name] = { pos: [n.matrix[12], n.matrix[13], n.matrix[14]].map(r5), m: n.matrix.map(r5) };
            continue;
        }
        if (!n.name.endsWith('.collision')) {
            if (n.name === 'bakery.door') markers['bakery.door'] = { pos: [n.matrix[12], n.matrix[13], n.matrix[14]].map(r5), m: n.matrix.map(r5) };
            continue;
        }
        const mesh = glb.json.meshes[n.node.mesh];
        const tris = [];
        for (const prim of mesh.primitives) {
            const P = accessor(glb, prim.attributes.POSITION).map((p) => apply(n.matrix, p).map(r5));
            const I = prim.indices !== undefined ? accessor(glb, prim.indices) : P.map((_, i) => i);
            for (let i = 0; i + 2 < I.length; i += 3) tris.push([P[I[i]], P[I[i + 1]], P[I[i + 2]]]);
        }
        colliders.push({ name: n.name, extras: n.node.extras ?? null, tris });
    }
    out.pieces[id] = { version: entry.version, file: file.path, sha256: sha, from: file.from, colliders, markers };
    console.log(`${id}@${entry.version}: ${colliders.length} colliders, ${Object.keys(markers).length} markers`);
}
const dest = path.join(ROOT, 'data', 'built-pieces.json');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out));
console.log('wrote', dest, fs.statSync(dest).size, 'bytes');
