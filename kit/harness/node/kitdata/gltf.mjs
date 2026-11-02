// Just enough glTF 2.0 to read the kit's named nodes: anchors, place.* nodes, perch spots, *.collision nodes
// and extras (DESIGN.md §3). It reads .gltf (JSON) and .glb (the JSON chunk) and never touches buffers.
import { readFileSync } from 'node:fs';

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a; // "JSON"

export function readGltfJson(path) {
  const buf = readFileSync(path);
  if (buf.length >= 20 && buf.readUInt32LE(0) === GLB_MAGIC) {
    const len = buf.readUInt32LE(12);
    if (buf.readUInt32LE(16) !== CHUNK_JSON) throw new Error(`${path}: the first GLB chunk isn't JSON`);
    return JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
  }
  return JSON.parse(buf.toString('utf8'));
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// Column-major 4×4, as glTF stores matrices.
export function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  }
  return o;
}

export function trs(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * s[0], 2 * (xy + wz) * s[0], 2 * (xz - wy) * s[0], 0,
    2 * (xy - wz) * s[1], (1 - 2 * (xx + zz)) * s[1], 2 * (yz + wx) * s[1], 0,
    2 * (xz + wy) * s[2], 2 * (yz - wx) * s[2], (1 - 2 * (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

function localMatrix(n) {
  if (Array.isArray(n.matrix) && n.matrix.length === 16) return n.matrix.slice();
  if (n.translation || n.rotation || n.scale) return trs(n.translation, n.rotation, n.scale);
  return IDENTITY.slice();
}

// Every node with its world matrix.
export function nodeTree(json) {
  const src = json.nodes ?? [];
  const nodes = src.map((n, i) => ({ index: i, name: n.name ?? null, extras: n.extras ?? null, local: localMatrix(n), parent: null }));
  src.forEach((n, i) => {
    for (const c of n.children ?? []) if (nodes[c]) nodes[c].parent = i;
  });
  const world = new Array(nodes.length);
  const seen = new Set();
  const compute = (i) => {
    if (world[i]) return world[i];
    if (seen.has(i)) throw new Error('glTF node cycle');
    seen.add(i);
    const n = nodes[i];
    world[i] = n.parent === null ? n.local : mul(compute(n.parent), n.local);
    return world[i];
  };
  for (const n of nodes) n.world = compute(n.index);
  return nodes;
}

const r6 = (x) => Math.round(x * 1e6) / 1e6 + 0; // + 0 turns -0 into 0

export function position(m) {
  return [r6(m[12]), r6(m[13]), r6(m[14])];
}

// A facing: degrees about +Y from +Z toward +X (kit/m1-roost.yaml test_hook.frame), of the node's +Z axis.
export function yaw(m) {
  const deg = (Math.atan2(m[8], m[10]) * 180) / Math.PI;
  return r6(deg);
}

export function byName(nodes) {
  const map = new Map();
  for (const n of nodes) if (n.name) map.set(n.name, n);
  return map;
}

// The haven-ground edge points: the extras key m1_edge_points (DESIGN.md §16, gap 36), wherever the file
// keeps extras.
export function findExtra(json, key) {
  const places = [json.extras, json.asset?.extras, ...(json.scenes ?? []).map((s) => s.extras), ...(json.nodes ?? []).map((n) => n.extras)];
  for (const e of places) if (e && typeof e === 'object' && key in e) return e[key];
  return undefined;
}
