// extract-built.mjs: reads the built roost-corner pieces (the library's aw-bakery, aw-trellis, aw-roost-frame,
// aw-chalk-board, aw-barrel, aw-dock, copied here by `library use`) and writes what the grey box needs from them
// into data/built-pieces.json: every collision node's triangles and every marker, in each piece's own root frame,
// with the file's sha256 so a changed piece is noticed. The big .glb copies stay out of git (the lock records
// them); this small file is what the grey box is built from. A piece's web copy from the studio's export tool
// (tools/art/export_web.mjs: meshopt geometry, KTX2 textures) is read through gltf-transform with the meshopt
// decoder and its quantized attributes turned back into floats (the tool keeps positions as floats, so no node
// transform changes), so its collision reads the same as from a plain copy. Each piece's game-ready .glb files are
// listed too (`files`), so the grey box's page can draw a finished piece's own copy (high, and `-low.glb` for the
// 2020 iPad tier) where it replaces its grey part.
//
//   node engine-tests/greybox/tools/extract-built.mjs
import fs from 'node:fs';
import { extractWorld } from './extract-world.mjs';
import { WORLD_PIECES } from '../src/world-pieces.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readGlb, glbNodes } from '../../movement/src/ammo-world.mjs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { olderMeshoptName } from './meshopt-name.mjs';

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
/** A GLB whose geometry anyone can read: a meshopt-compressed web copy is decoded (gltf-transform), others pass. */
async function plainGlb(file) {
    const bytes = olderMeshoptName(file);
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
    if (!(json.extensionsUsed ?? []).includes('EXT_meshopt_compression')) return bytes;
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const doc = await io.readBinary(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    for (const ext of doc.getRoot().listExtensionsUsed()) if (ext.extensionName === 'EXT_meshopt_compression') ext.dispose();
    await doc.transform(dequantize());
    return Buffer.from(await io.writeBinary(doc));
}
const apply = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const r5 = (v) => Math.round(v * 1e5) / 1e5;

const out = { format: 'aetherwild.greybox.built-pieces/1', made_by: 'engine-tests/greybox/tools/extract-built.mjs', pieces: {} };
for (const [id, entry] of Object.entries(lock.entries)) {
    // The ferry travels on its own ride frame. Its meshes are not island colliders.
    if (id === 'aw-haven-ferry' || WORLD_PIECES[id]) continue;
    // the collision and markers come from the piece's main copy (a 2020 iPad tier `-low.glb` carries the same ones)
    const glbs = entry.files.filter((f) => f.path.endsWith('.glb'));
    const file = glbs.find((f) => !f.path.endsWith('-low.glb')) ?? glbs[0];
    const abs = path.join(ROOT, file.path);
    const bytes = fs.readFileSync(abs);
    const sha = crypto.createHash('sha256').update(bytes).digest('hex');
    if (sha !== file.sha256) throw new Error(`${id}: ${file.path} differs from the lock's sha256`);
    const glb = readGlb(await plainGlb(bytes));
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
    const files = entry.files.filter((f) => f.path.endsWith('.glb')).map((f) => f.path);
    out.pieces[id] = { version: entry.version, file: file.path, sha256: sha, from: file.from, files, colliders, markers };
    console.log(`${id}@${entry.version}: ${colliders.length} colliders, ${Object.keys(markers).length} markers`);
}
const world = await extractWorld(ROOT, lock);
Object.assign(out.pieces, world.pieces);
out.collision = world.collision;
const dest = path.join(ROOT, 'data', 'built-pieces.json');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out));
console.log('wrote', dest, fs.statSync(dest).size, 'bytes');
