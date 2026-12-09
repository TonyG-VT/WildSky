// glb.mjs: writes grey-box parts as a plain glTF 2.0 binary (.glb), with no engine and no packages: one node per
// drawn part (its name, flat grey colour by what it is), one NAME.collision node per part that collides (closed
// meshes, never drawn: the drop-in spec's rule 31; their extras say their form, tag and group), and empty nodes for
// every anchor, spot and place (their extras say what each is). Positions are floats, no compression: this is the
// plain copy for editing and checks (the web copy comes from the studio's export tool).
import { C } from './geom.mjs';

const colourName = (rgb) => {
    for (const [k, v] of Object.entries(C)) if (v[0] === rgb[0] && v[1] === rgb[1] && v[2] === rgb[2]) return k;
    return 'grey';
};
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vnorm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * parts: grey-box parts; markers: [{ name, pos, yaw (walker degrees), extras }]; root: { name, extras }.
 * smooth: names of parts drawn with shared, smoothed normals (the ground). Returns a Uint8Array.
 */
export function writeGlb(parts, markers, root, { smooth = new Set() } = {}) {
    const json = { asset: { version: '2.0', generator: 'aetherwild engine-tests/greybox/src/glb.mjs' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
    const chunks = [];
    let offset = 0;
    const pushView = (typed, target) => {
        const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
        const pad = (4 - (offset % 4)) % 4;
        if (pad) { chunks.push(new Uint8Array(pad)); offset += pad; }
        json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength, ...(target ? { target } : {}) });
        chunks.push(bytes);
        offset += bytes.byteLength;
        return json.bufferViews.length - 1;
    };
    const accessor = (typed, type, componentType, extra = {}) => {
        const view = pushView(typed, type === 'SCALAR' ? 34963 : 34962);
        const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type];
        const acc = { bufferView: view, componentType, count: typed.length / comps, type, ...extra };
        if (type === 'VEC3' && componentType === 5126) {
            const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
            for (let i = 0; i < typed.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], typed[i + k]); hi[k] = Math.max(hi[k], typed[i + k]); }
            acc.min = lo; acc.max = hi;
        }
        json.accessors.push(acc);
        return json.accessors.length - 1;
    };
    const materials = new Map();
    const material = (rgb, opacity) => {
        const k = `${colourName(rgb)}${opacity < 1 ? '.see-through' : ''}`;
        if (materials.has(k)) return materials.get(k);
        const m = { name: `greybox.${k}`, pbrMetallicRoughness: { baseColorFactor: [rgb[0], rgb[1], rgb[2], opacity], metallicFactor: 0, roughnessFactor: 0.9 }, doubleSided: opacity < 1 };
        if (opacity < 1) m.alphaMode = 'BLEND';
        json.materials.push(m);
        materials.set(k, json.materials.length - 1);
        return json.materials.length - 1;
    };
    // a collision mesh needs no material, but some viewers draw it white: give them one fully see-through material
    let hiddenMat = -1;
    const hidden = () => {
        if (hiddenMat < 0) { json.materials.push({ name: 'greybox.collision', pbrMetallicRoughness: { baseColorFactor: [1, 0.2, 0.2, 0], metallicFactor: 0, roughnessFactor: 1 }, alphaMode: 'BLEND' }); hiddenMat = json.materials.length - 1; }
        return hiddenMat;
    };
    const meshOf = (name, faces, mat, smoothNormals, withNormals = true, surface) => {
        const pos = [], nor = [], idx = [];
        if (smoothNormals) {
            const key = (p) => `${p[0].toFixed(4)},${p[1].toFixed(4)},${p[2].toFixed(4)}`;
            const at = new Map();
            for (const f of faces) {
                const n = vnorm(vcross(vsub(f[1], f[0]), vsub(f[2], f[0])));
                const ids = f.map((p) => {
                    const k = key(p);
                    let i = at.get(k);
                    if (i === undefined) { i = pos.length / 3; at.set(k, i); pos.push(p[0], p[1], p[2]); nor.push(0, 0, 0); }
                    nor[i * 3] += n[0]; nor[i * 3 + 1] += n[1]; nor[i * 3 + 2] += n[2];
                    return i;
                });
                for (let i = 1; i < ids.length - 1; i++) idx.push(ids[0], ids[i], ids[i + 1]);
            }
            for (let i = 0; i < nor.length; i += 3) { const n = vnorm([nor[i], nor[i + 1], nor[i + 2]]); nor[i] = n[0]; nor[i + 1] = n[1]; nor[i + 2] = n[2]; }
        } else {
            for (const f of faces) {
                const n = vnorm(vcross(vsub(f[1], f[0]), vsub(f[2], f[0])));
                const base = pos.length / 3;
                for (const p of f) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); }
                for (let i = 1; i < f.length - 1; i++) idx.push(base, base + i, base + i + 1);
            }
        }
        const attributes = { POSITION: accessor(new Float32Array(pos), 'VEC3', 5126) };
        if (withNormals) attributes.NORMAL = accessor(new Float32Array(nor), 'VEC3', 5126);
        if (surface?.uv) attributes.TEXCOORD_0 = accessor(new Float32Array(surface.uv), 'VEC2', 5126);
        if (surface?.colors) attributes.COLOR_0 = accessor(new Uint8Array(surface.colors), 'VEC4', 5121, { normalized: true });
        const big = pos.length / 3 > 65535;
        const indices = accessor(big ? new Uint32Array(idx) : new Uint16Array(idx), 'SCALAR', big ? 5125 : 5123);
        json.meshes.push({ name, primitives: [{ attributes, indices, material: mat }] });
        return json.meshes.length - 1;
    };
    const rootNode = { name: root.name, children: [], extras: root.extras ?? {} };
    json.nodes.push(rootNode);
    const add = (node) => { json.nodes.push(node); rootNode.children.push(json.nodes.length - 1); };
    const used = new Set();
    const unique = (n) => { if (used.has(n)) throw new Error(`two nodes named ${n}`); used.add(n); return n; };
    for (const p of parts) {
        if (p.draw !== false) add({ name: unique(p.name), mesh: meshOf(p.name, p.faces, material(p.colour, p.opacity ?? 1), smooth.has(p.name), true, p), extras: { tag: p.tag, place: p.place ?? null, ...(p.from ? { from: p.from } : {}) } });
        if (p.col) add({ name: unique(`${p.name}.collision`), mesh: meshOf(`${p.name}.collision`, p.faces, hidden(), false, false), extras: { form: p.col === 'trimesh' ? 'triangle mesh (static, concave: the ground\'s walkable top or its cliff, open)' : 'convex hull of its points', tag: p.tag, group: p.group, place: p.place ?? null, ...(p.info?.gate ? { gate: true } : {}), ...(p.from ? { from: p.from } : {}) } });
    }
    for (const m of markers) {
        const a = (m.yaw ?? 0) * Math.PI / 360;
        add({ name: unique(m.name), translation: m.pos.map((v) => Math.round(v * 1e5) / 1e5), ...(m.yaw ? { rotation: [0, Math.sin(a), 0, Math.cos(a)] } : {}), extras: m.extras ?? {} });
    }
    // the binary chunk and the file
    const bin = new Uint8Array(offset);
    let o = 0;
    for (const c of chunks) { bin.set(c, o); o += c.byteLength; }
    json.buffers.push({ byteLength: bin.byteLength });
    let jsonText = JSON.stringify(json);
    while (jsonText.length % 4) jsonText += ' ';
    const jsonBytes = new TextEncoder().encode(jsonText);
    const binPad = (4 - (bin.byteLength % 4)) % 4;
    const total = 12 + 8 + jsonBytes.byteLength + 8 + bin.byteLength + binPad;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jsonBytes.byteLength, true); dv.setUint32(16, 0x4e4f534a, true);
    out.set(jsonBytes, 20);
    const b0 = 20 + jsonBytes.byteLength;
    dv.setUint32(b0, bin.byteLength + binPad, true); dv.setUint32(b0 + 4, 0x004e4942, true);
    out.set(bin, b0 + 8);
    return out;
}
