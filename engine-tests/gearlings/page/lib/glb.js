// Reads a Gearling's .glb from its own bytes, apart from the engine, so the checks hold the engine up against
// the file itself. It reads every copy the export tool makes: meshopt-compressed buffer views
// (EXT_meshopt_compression, decoded with the same decoder the game uses), quantized attributes
// (KHR_mesh_quantization: normalized integers), sparse accessors, and all three glTF interpolations.
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { mat4FromTRS, mat4Mul, qNorm, qSlerp } from './m.js';

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const NORMALIZE = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const MESHOPT = ['EXT_meshopt_compression', 'KHR_meshopt_compression'];

function reader(dv, type) {
    switch (type) {
        case 5120: return (o) => dv.getInt8(o);
        case 5121: return (o) => dv.getUint8(o);
        case 5122: return (o) => dv.getInt16(o, true);
        case 5123: return (o) => dv.getUint16(o, true);
        case 5125: return (o) => dv.getUint32(o, true);
        case 5126: return (o) => dv.getFloat32(o, true);
        default: throw new Error(`component type ${type}`);
    }
}

/** Reads a .glb's bytes. Waits for the meshopt decoder when the file needs it. */
export async function parseGlb(buf, name = 'glb') {
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(`${name}: not a GLB`);
    if (dv.getUint32(4, true) !== 2) throw new Error(`${name}: GLB version ${dv.getUint32(4, true)}`);
    const total = dv.getUint32(8, true);
    let off = 12, json = null, bin = null;
    while (off + 8 <= total) {
        const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
        if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
        else if (type === 0x004e4942 && !bin) bin = new Uint8Array(buf, off + 8, len);
        off += 8 + len;
    }
    if (!json) throw new Error(`${name}: no JSON chunk`);
    const used = json.extensionsUsed || [];
    if (MESHOPT.some((e) => used.includes(e))) await MeshoptDecoder.ready;
    return new Gltf(json, bin, name, buf.byteLength);
}

export class Gltf {
    constructor(json, bin, name, bytes) {
        this.json = json;
        this.bin = bin;
        this.name = name;
        this.bytes = bytes;
        this.views = new Map();
        this.accessors = new Map();
        this.nodes = (json.nodes || []).map((n, i) => ({
            index: i, name: n.name ?? `node${i}`, parent: -1, children: n.children || [],
            t: n.translation ? [...n.translation] : [0, 0, 0],
            r: n.rotation ? [...n.rotation] : [0, 0, 0, 1],
            s: n.scale ? [...n.scale] : [1, 1, 1],
            matrix: n.matrix || null, mesh: n.mesh, skin: n.skin, extras: n.extras || {}, weights: n.weights || null
        }));
        this.nodes.forEach((n) => n.children.forEach((c) => { this.nodes[c].parent = n.index; }));
        this.order = [];
        const visit = (i) => { this.order.push(i); this.nodes[i].children.forEach(visit); };
        this.nodes.forEach((n) => { if (n.parent < 0) visit(n.index); });
        this.byName = new Map();
        this.duplicates = [];
        for (const n of this.nodes) { if (this.byName.has(n.name)) this.duplicates.push(n.name); else this.byName.set(n.name, n); }
        this.animations = new Map();
        for (const a of json.animations || []) this.animations.set(a.name, this.readAnimation(a));
    }

    /** A buffer's bytes: buffer 0 without a uri is the GLB's BIN chunk; a meshopt fallback buffer has none. */
    buffer(i) {
        const b = this.json.buffers[i];
        if (b.uri === undefined) return i === 0 || !this.bin ? this.bin : null;
        if (b.uri.startsWith('data:')) {
            const raw = atob(b.uri.slice(b.uri.indexOf(',') + 1));
            const out = new Uint8Array(raw.length);
            for (let k = 0; k < raw.length; k++) out[k] = raw.charCodeAt(k);
            return out;
        }
        throw new Error(`${this.name}: buffer ${i} points to an outside file (${b.uri})`);
    }

    /** A buffer view's bytes, decoded when it is meshopt-compressed: { bytes, stride }. */
    view(i) {
        if (this.views.has(i)) return this.views.get(i);
        const bv = this.json.bufferViews[i];
        const ext = MESHOPT.map((e) => bv.extensions?.[e]).find(Boolean);
        let out;
        if (ext) {
            const src = this.buffer(ext.buffer);
            const bytes = new Uint8Array(ext.count * ext.byteStride);
            MeshoptDecoder.decodeGltfBuffer(bytes, ext.count, ext.byteStride, src.subarray(ext.byteOffset || 0, (ext.byteOffset || 0) + ext.byteLength), ext.mode, ext.filter || 'NONE');
            out = { bytes, stride: bv.byteStride || ext.byteStride, meshopt: { mode: ext.mode, filter: ext.filter || 'NONE' } };
        } else {
            const src = this.buffer(bv.buffer);
            if (!src) throw new Error(`${this.name}: buffer view ${i} reads a buffer with no data`);
            out = { bytes: src.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength), stride: bv.byteStride || 0, meshopt: null };
        }
        this.views.set(i, out);
        return out;
    }

    /** An accessor's values as doubles (normalized integers turned into -1..1 or 0..1), with its component count. */
    accessor(index) {
        if (this.accessors.has(index)) return this.accessors.get(index);
        const a = this.json.accessors[index];
        const n = COMPONENTS[a.type], size = SIZES[a.componentType];
        const data = new Float64Array(a.count * n);
        const read = (viewIndex, byteOffset, count, comps, type, into, at = null) => {
            const v = this.view(viewIndex);
            const dv = new DataView(v.bytes.buffer, v.bytes.byteOffset, v.bytes.byteLength);
            const get = reader(dv, type);
            const step = v.stride || comps * SIZES[type];
            for (let k = 0; k < count; k++) {
                const dst = at ? at[k] : k;
                for (let c = 0; c < comps; c++) into[dst * comps + c] = get(byteOffset + k * step + c * SIZES[type]);
            }
        };
        if (a.bufferView !== undefined) read(a.bufferView, a.byteOffset || 0, a.count, n, a.componentType, data);
        if (a.sparse) {
            const idx = new Float64Array(a.sparse.count);
            read(a.sparse.indices.bufferView, a.sparse.indices.byteOffset || 0, a.sparse.count, 1, a.sparse.indices.componentType, idx);
            read(a.sparse.values.bufferView, a.sparse.values.byteOffset || 0, a.sparse.count, n, a.componentType, data, idx);
        }
        if (a.normalized && NORMALIZE[a.componentType]) {
            const d = NORMALIZE[a.componentType];
            for (let k = 0; k < data.length; k++) data[k] = Math.max(data[k] / d, -1);
        }
        const out = { data, n, count: a.count, type: a.type, componentType: a.componentType, normalized: !!a.normalized, size };
        this.accessors.set(index, out);
        return out;
    }

    readAnimation(a) {
        const channels = [];
        let duration = 0, start = Infinity;
        for (const ch of a.channels) {
            if (ch.target.node === undefined) continue;
            const s = a.samplers[ch.sampler];
            const input = this.accessor(s.input).data;
            const out = this.accessor(s.output);
            const interp = s.interpolation || 'LINEAR';
            const keys = input.length;
            // components per key: the weights channel carries one value per morph target
            const per = (out.count * out.n) / keys / (interp === 'CUBICSPLINE' ? 3 : 1);
            channels.push({ node: ch.target.node, name: this.nodes[ch.target.node].name, path: ch.target.path, interp, input, output: out.data, n: per, outputType: out.componentType, outputNormalized: out.normalized });
            duration = Math.max(duration, input[keys - 1]);
            start = Math.min(start, input[0]);
        }
        return { name: a.name, channels, duration, start: start === Infinity ? 0 : start, extras: a.extras || {} };
    }

    /** Morph target names of a mesh (from its extras, as Blender and the export tool write them). */
    targetNames(meshIndex) {
        const m = this.json.meshes[meshIndex];
        return m.extras?.targetNames || [];
    }

    /** One primitive's data for CPU skinning: positions, joints, weights, indices and morph position deltas. */
    primitive(meshIndex, primIndex = 0) {
        const p = this.json.meshes[meshIndex].primitives[primIndex];
        const get = (k) => (p.attributes[k] !== undefined ? this.accessor(p.attributes[k]).data : null);
        const pos = get('POSITION');
        return {
            pos, count: pos.length / 3, joints: get('JOINTS_0'), weights: get('WEIGHTS_0'),
            index: p.indices !== undefined ? this.accessor(p.indices).data : null,
            targets: (p.targets || []).map((t) => (t.POSITION !== undefined ? this.accessor(t.POSITION).data : null)),
            material: p.material
        };
    }

    skin(i) {
        const s = this.json.skins[i];
        return { joints: s.joints, names: s.joints.map((j) => this.nodes[j].name), ibm: s.inverseBindMatrices !== undefined ? this.accessor(s.inverseBindMatrices).data : null, skeleton: s.skeleton };
    }

    /**
     * The file's own pose: clip `name` at `time` seconds by glTF 2.0's rules, in doubles, knowing nothing of
     * the engine. Returns each node's local TRS, each node's world matrix (scene root = identity) and each
     * mesh node's morph weights.
     */
    pose(name, time) {
        const local = this.nodes.map((n) => ({ t: n.t.slice(), r: n.r.slice(), s: n.s.slice() }));
        const weights = new Map();
        for (const n of this.nodes) if (n.mesh !== undefined) weights.set(n.index, (n.weights || this.json.meshes[n.mesh].weights || this.targetNames(n.mesh).map(() => 0)).slice());
        const anim = name ? this.animations.get(name) : null;
        if (name && !anim) throw new Error(`${this.name}: no clip ${name}`);
        if (anim) {
            for (const c of anim.channels) {
                const v = sample(c, time);
                if (c.path === 'translation') local[c.node].t = v;
                else if (c.path === 'rotation') local[c.node].r = v;
                else if (c.path === 'scale') local[c.node].s = v;
                else if (c.path === 'weights') weights.set(c.node, v);
            }
        }
        const world = new Array(this.nodes.length);
        for (const i of this.order) {
            const n = this.nodes[i];
            const m = n.matrix ? Float64Array.from(n.matrix) : mat4FromTRS(local[i].t, local[i].r, local[i].s);
            world[i] = n.parent >= 0 ? mat4Mul(world[n.parent], m) : m;
        }
        return { local, world, weights };
    }
}

/** One channel's value at `time` (glTF 2.0: STEP holds, LINEAR lerps and slerps, CUBICSPLINE is Hermite). */
export function sample(c, time) {
    const inp = c.input, out = c.output, n = c.n, k = inp.length;
    const cubic = c.interp === 'CUBICSPLINE';
    const at = (i) => { const o = cubic ? (i * 3 + 1) * n : i * n; return Array.from(out.subarray(o, o + n)); };
    const fix = (v) => (c.path === 'rotation' ? qNorm(v) : v);
    if (time <= inp[0]) return fix(at(0));
    if (time >= inp[k - 1]) return fix(at(k - 1));
    let lo = 0, hi = k - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (inp[mid] <= time) lo = mid; else hi = mid; }
    if (c.interp === 'STEP') return fix(at(lo));
    const dt = inp[hi] - inp[lo];
    const t = (time - inp[lo]) / dt;
    if (cubic) {
        const t2 = t * t, t3 = t2 * t;
        const p0 = at(lo), p1 = at(hi);
        const m0 = Array.from(out.subarray((lo * 3 + 2) * n, (lo * 3 + 2) * n + n));
        const m1 = Array.from(out.subarray((hi * 3) * n, (hi * 3) * n + n));
        const v = p0.map((x, i) => (2 * t3 - 3 * t2 + 1) * x + (t3 - 2 * t2 + t) * dt * m0[i] + (-2 * t3 + 3 * t2) * p1[i] + (t3 - t2) * dt * m1[i]);
        return fix(v);
    }
    const a = at(lo), b = at(hi);
    if (c.path === 'rotation') return qSlerp(qNorm(a), qNorm(b), t);
    return a.map((x, i) => x + (b[i] - x) * t);
}

/** The value a channel holds at each of its keys (for loop and first-key checks). */
export function keyValue(c, i) {
    const o = c.interp === 'CUBICSPLINE' ? (i * 3 + 1) * c.n : i * c.n;
    const v = Array.from(c.output.subarray(o, o + c.n));
    return c.path === 'rotation' ? qNorm(v) : v;
}

