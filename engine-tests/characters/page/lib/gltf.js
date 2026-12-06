// Reads a .glb straight from its bytes, apart from the engine: the reference evaluator, the skin data
// for CPU skinning and the measures all come from here, so the engine is checked against the file
// itself, not against itself.
import { mat4FromTRS, mat4Mul, mat4Identity, qNorm, qSlerp } from './m.js';

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NORMALIZE = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export async function readGlb(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    return parseGlb(buf, url);
}

export function parseGlb(buf, name = 'glb') {
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(`${name}: not a GLB`);
    const jsonLen = dv.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
    const binLen = dv.getUint32(20 + jsonLen, true);
    const binOffset = 20 + jsonLen + 8;
    return { name, json, buf, binOffset, binLen };
}

/** An accessor's values as a flat array (floats for normalized integers), with its component count. */
export function accessor(g, index) {
    const a = g.json.accessors[index];
    const bv = g.json.bufferViews[a.bufferView];
    const n = COMPONENTS[a.type];
    const T = TYPES[a.componentType];
    const elem = T.BYTES_PER_ELEMENT;
    const start = g.binOffset + (bv.byteOffset || 0) + (a.byteOffset || 0);
    const stride = bv.byteStride || n * elem;
    let out;
    if (stride === n * elem && start % elem === 0) {
        out = new T(g.buf, start, a.count * n).slice();
    } else {
        out = new T(a.count * n);
        const dv = new DataView(g.buf);
        const get = { 1: (o) => (T === Int8Array ? dv.getInt8(o) : dv.getUint8(o)), 2: (o) => (T === Int16Array ? dv.getInt16(o, true) : dv.getUint16(o, true)), 4: (o) => (T === Float32Array ? dv.getFloat32(o, true) : dv.getUint32(o, true)) }[elem];
        for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) out[i * n + c] = get(start + i * stride + c * elem);
    }
    if (a.normalized && NORMALIZE[a.componentType]) {
        const f = new Float32Array(out.length);
        for (let i = 0; i < out.length; i++) f[i] = Math.max(out[i] / NORMALIZE[a.componentType], -1);
        out = f;
    }
    return { data: out, n, count: a.count };
}

/** Node graph: names, parents, default local TRS, and an order with parents before children. */
export function graph(g) {
    const nodes = g.json.nodes.map((n, i) => ({
        index: i, name: n.name, parent: -1, children: n.children || [],
        t: n.translation ? [...n.translation] : [0, 0, 0],
        r: n.rotation ? [...n.rotation] : [0, 0, 0, 1],
        s: n.scale ? [...n.scale] : [1, 1, 1],
        matrix: n.matrix || null, mesh: n.mesh, skin: n.skin, extras: n.extras
    }));
    nodes.forEach((n) => n.children.forEach((c) => { nodes[c].parent = n.index; }));
    const order = [];
    const visit = (i) => { order.push(i); nodes[i].children.forEach(visit); };
    nodes.forEach((n) => { if (n.parent < 0) visit(n.index); });
    const byName = new Map(nodes.map((n) => [n.name, n]));
    return { nodes, order, byName };
}

/**
 * The reference evaluator: glTF 2.0's own rules (LINEAR: lerp for translation and scale, slerp for
 * rotation; STEP: hold), in doubles, from the file's keys. It knows nothing of the engine.
 */
export class Reference {
    constructor(g) {
        this.g = g;
        this.graph = graph(g);
        this.anims = new Map();
        for (const a of g.json.animations || []) {
            const channels = a.channels.map((ch) => {
                const s = a.samplers[ch.sampler];
                return { node: ch.target.node, path: ch.target.path, interp: s.interpolation || 'LINEAR', input: accessor(g, s.input).data, output: accessor(g, s.output) };
            });
            let duration = 0;
            channels.forEach((c) => { duration = Math.max(duration, c.input[c.input.length - 1]); });
            this.anims.set(a.name, { name: a.name, channels, duration, extras: a.extras || {} });
        }
    }

    /** World matrices of every node for clip `name` at `time` (seconds), the root's world given. */
    worlds(name, time, root = mat4Identity()) {
        const { nodes, order } = this.graph;
        const local = nodes.map((n) => ({ t: n.t.slice(), r: n.r.slice(), s: n.s.slice() }));
        const anim = name ? this.anims.get(name) : null;
        if (name && !anim) throw new Error(`no clip ${name}`);
        if (anim) {
            for (const c of anim.channels) {
                const v = sample(c, time);
                if (c.path === 'translation') local[c.node].t = v;
                else if (c.path === 'rotation') local[c.node].r = v;
                else if (c.path === 'scale') local[c.node].s = v;
            }
        }
        const world = new Array(nodes.length);
        for (const i of order) {
            const n = nodes[i];
            const m = n.matrix ? Float64Array.from(n.matrix) : mat4FromTRS(local[i].t, local[i].r, local[i].s);
            world[i] = mat4Mul(n.parent >= 0 ? world[n.parent] : root, m);
        }
        return world;
    }
}

function sample(c, time) {
    const inp = c.input, out = c.output.data, n = c.output.n;
    const k = inp.length;
    const at = (i) => Array.from(out.subarray(i * n, i * n + n));
    if (time <= inp[0]) return c.path === 'rotation' ? qNorm(at(0)) : at(0);
    if (time >= inp[k - 1]) return c.path === 'rotation' ? qNorm(at(k - 1)) : at(k - 1);
    let lo = 0, hi = k - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (inp[mid] <= time) lo = mid; else hi = mid; }
    const a = at(lo), b = at(hi);
    if (c.interp === 'STEP') return c.path === 'rotation' ? qNorm(a) : a;
    const t = (time - inp[lo]) / (inp[hi] - inp[lo]);
    if (c.path === 'rotation') return qSlerp(qNorm(a), qNorm(b), t);
    return a.map((x, i) => x + (b[i] - x) * t);
}

/** Skin data for CPU skinning: positions, normals, four joints and weights per vertex, triangles. */
export function skinData(g) {
    const node = g.json.nodes.find((n) => n.skin !== undefined && n.mesh !== undefined);
    if (!node) throw new Error(`${g.name}: no skinned mesh`);
    const prim = g.json.meshes[node.mesh].primitives[0];
    const skin = g.json.skins[node.skin];
    const pos = accessor(g, prim.attributes.POSITION).data;
    const nrm = accessor(g, prim.attributes.NORMAL).data;
    const joints = accessor(g, prim.attributes.JOINTS_0).data;
    const weights = accessor(g, prim.attributes.WEIGHTS_0).data;
    const index = accessor(g, prim.indices).data;
    const ibm = accessor(g, skin.inverseBindMatrices).data;
    const jointNames = skin.joints.map((j) => g.json.nodes[j].name);
    return { meshNode: node.name, pos, nrm, joints, weights, index, ibm: Float64Array.from(ibm), jointNames, count: pos.length / 3 };
}
