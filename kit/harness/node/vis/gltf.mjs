// A small glTF 2.0 reader for the harness's own ray caster (kit/harness/DESIGN.md §9.2): node transforms and
// triangle positions only. It reads .gltf (external .bin files or data: URIs) and .glb. Files are data: a file
// path in a .gltf may not leave the asset's folder.

import { readFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';

const GLB_MAGIC = 0x46546c67;

export function readGltf(path) {
  const bytes = readFileSync(path);
  let json;
  const buffers = [];
  if (bytes.length >= 12 && bytes.readUInt32LE(0) === GLB_MAGIC) {
    let off = 12;
    let bin = null;
    while (off + 8 <= bytes.length) {
      const len = bytes.readUInt32LE(off);
      const type = bytes.readUInt32LE(off + 4);
      const chunk = bytes.subarray(off + 8, off + 8 + len);
      if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8'));
      else if (type === 0x004e4942) bin = chunk;
      off += 8 + len;
    }
    if (!json) throw new Error(`${path}: no JSON chunk`);
    (json.buffers ?? []).forEach((b, i) => {
      buffers[i] = b.uri === undefined && i === 0 ? bin : loadUri(path, b.uri);
    });
  } else {
    json = JSON.parse(bytes.toString('utf8'));
    (json.buffers ?? []).forEach((b, i) => {
      buffers[i] = loadUri(path, b.uri);
    });
  }
  return { path, json, buffers };
}

function loadUri(gltfPath, uri) {
  if (typeof uri !== 'string') throw new Error(`${gltfPath}: a buffer has no uri`);
  const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(uri);
  if (m) return m[1] ? Buffer.from(m[2], 'base64') : Buffer.from(decodeURIComponent(m[2]), 'latin1');
  if (/^[a-z][a-z0-9+.-]*:/i.test(uri)) throw new Error(`${gltfPath}: buffer uri ${uri.slice(0, 80)} isn't a local file`);
  const base = dirname(resolve(gltfPath));
  const file = resolve(base, decodeURIComponent(uri));
  if (!file.startsWith(base + sep)) throw new Error(`${gltfPath}: buffer uri leaves the asset's folder`);
  return readFileSync(file);
}

// ---------------------------------------------------------------------------------------------------------
// 4 × 4 matrices, column-major as glTF stores them.

export function identity() {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

export function multiply(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  }
  return o;
}

export function fromTRS(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;
  const m = new Float64Array(16);
  m[0] = (1 - 2 * (yy + zz)) * s[0];
  m[1] = 2 * (xy + wz) * s[0];
  m[2] = 2 * (xz - wy) * s[0];
  m[4] = 2 * (xy - wz) * s[1];
  m[5] = (1 - 2 * (xx + zz)) * s[1];
  m[6] = 2 * (yz + wx) * s[1];
  m[8] = 2 * (xz + wy) * s[2];
  m[9] = 2 * (yz - wx) * s[2];
  m[10] = (1 - 2 * (xx + yy)) * s[2];
  m[12] = t[0];
  m[13] = t[1];
  m[14] = t[2];
  m[15] = 1;
  return m;
}

/** A turn about +Y by `deg` degrees, from +Z toward +X (test_hook.frame), then a move to `p`. */
export function poseMatrix(p, deg) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const m = identity();
  m[0] = c;
  m[2] = -s;
  m[8] = s;
  m[10] = c;
  m[12] = p[0];
  m[13] = p[1];
  m[14] = p[2];
  return m;
}

export function transformPoint(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

export function invertRigid(m) {
  // Inverse of a rotation-and-translation matrix (no scale): R^T and −R^T t.
  const o = identity();
  o[0] = m[0];
  o[1] = m[4];
  o[2] = m[8];
  o[4] = m[1];
  o[5] = m[5];
  o[6] = m[9];
  o[8] = m[2];
  o[9] = m[6];
  o[10] = m[10];
  o[12] = -(o[0] * m[12] + o[4] * m[13] + o[8] * m[14]);
  o[13] = -(o[1] * m[12] + o[5] * m[13] + o[9] * m[14]);
  o[14] = -(o[2] * m[12] + o[6] * m[13] + o[10] * m[14]);
  return o;
}

/** General 4 × 4 inverse (for nodes with scale). Returns null for a singular matrix. */
export function invert(m) {
  const a = Array.from(m);
  const inv = new Float64Array(16);
  inv[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10];
  inv[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10];
  inv[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9];
  inv[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9];
  inv[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10];
  inv[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10];
  inv[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9];
  inv[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9];
  inv[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6];
  inv[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6];
  inv[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5];
  inv[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5];
  inv[3] = -a[1] * a[6] * a[11] + a[1] * a[7] * a[10] + a[5] * a[2] * a[11] - a[5] * a[3] * a[10] - a[9] * a[2] * a[7] + a[9] * a[3] * a[6];
  inv[7] = a[0] * a[6] * a[11] - a[0] * a[7] * a[10] - a[4] * a[2] * a[11] + a[4] * a[3] * a[10] + a[8] * a[2] * a[7] - a[8] * a[3] * a[6];
  inv[11] = -a[0] * a[5] * a[11] + a[0] * a[7] * a[9] + a[4] * a[1] * a[11] - a[4] * a[3] * a[9] - a[8] * a[1] * a[7] + a[8] * a[3] * a[5];
  inv[15] = a[0] * a[5] * a[10] - a[0] * a[6] * a[9] - a[4] * a[1] * a[10] + a[4] * a[2] * a[9] + a[8] * a[1] * a[6] - a[8] * a[2] * a[5];
  const det = a[0] * inv[0] + a[1] * inv[4] + a[2] * inv[8] + a[3] * inv[12];
  if (Math.abs(det) < 1e-15) return null;
  for (let i = 0; i < 16; i++) inv[i] /= det;
  return inv;
}

export function localMatrix(node) {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return Float64Array.from(node.matrix);
  return fromTRS(node.translation, node.rotation, node.scale);
}

/** World matrices of every node reachable from the scene roots (or from every parentless node). */
export function worldMatrices(json) {
  const nodes = json.nodes ?? [];
  const parent = new Array(nodes.length).fill(-1);
  nodes.forEach((nd, i) => (nd.children ?? []).forEach((c) => (parent[c] = i)));
  const world = new Array(nodes.length).fill(null);
  const visit = (i, pm, depth) => {
    if (depth > 256 || world[i]) return;
    world[i] = multiply(pm, localMatrix(nodes[i]));
    for (const c of nodes[i].children ?? []) visit(c, world[i], depth + 1);
  };
  nodes.forEach((_, i) => {
    if (parent[i] === -1) visit(i, identity(), 0);
  });
  return world;
}

export function findNode(json, name) {
  const nodes = json.nodes ?? [];
  const i = nodes.findIndex((nd) => nd.name === name);
  return i;
}

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const TYPES = {
  5120: [1, (dv, o) => dv.getInt8(o), 127],
  5121: [1, (dv, o) => dv.getUint8(o), 255],
  5122: [2, (dv, o) => dv.getInt16(o, true), 32767],
  5123: [2, (dv, o) => dv.getUint16(o, true), 65535],
  5125: [4, (dv, o) => dv.getUint32(o, true), 4294967295],
  5126: [4, (dv, o) => dv.getFloat32(o, true), 1],
};

export function readAccessor(gltf, index) {
  const acc = gltf.json.accessors?.[index];
  if (!acc) throw new Error(`${gltf.path}: accessor ${index} is missing`);
  const comps = COMPONENTS[acc.type];
  const [size, get, maxv] = TYPES[acc.componentType] ?? [];
  if (!comps || !size) throw new Error(`${gltf.path}: accessor ${index} has an unsupported type`);
  const out = new Float64Array(acc.count * comps);
  if (acc.bufferView === undefined) return out;
  const view = gltf.json.bufferViews[acc.bufferView];
  const buf = gltf.buffers[view.buffer];
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const stride = view.byteStride || size * comps;
  const base = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < comps; c++) {
      let v = get(dv, base + i * stride + c * size);
      if (acc.normalized && acc.componentType !== 5126) v = Math.max(v / maxv, -1);
      out[i * comps + c] = v;
    }
  }
  return out;
}

/** Triangle corner indices for a primitive (modes 4, 5 and 6), as a flat list. */
function triangleIndices(gltf, prim, count) {
  const idx = prim.indices !== undefined ? readAccessor(gltf, prim.indices) : Float64Array.from({ length: count }, (_, i) => i);
  const mode = prim.mode ?? 4;
  if (mode === 4) return idx;
  const out = [];
  if (mode === 5) {
    for (let i = 0; i + 2 < idx.length; i++) out.push(...(i % 2 ? [idx[i + 1], idx[i], idx[i + 2]] : [idx[i], idx[i + 1], idx[i + 2]]));
  } else if (mode === 6) {
    for (let i = 1; i + 1 < idx.length; i++) out.push(idx[0], idx[i], idx[i + 1]);
  }
  return out;
}

/**
 * The triangles of a node and every node under it, each corner moved by `outer` × the node's world matrix.
 * Returns a flat array, 9 numbers per triangle.
 */
export function nodeTriangles(gltf, nodeIndex, outer = identity()) {
  const json = gltf.json;
  const world = worldMatrices(json);
  const out = [];
  const visit = (i, depth) => {
    if (depth > 256) return;
    const nd = json.nodes[i];
    if (nd.mesh !== undefined) {
      const m = multiply(outer, world[i] ?? identity());
      for (const prim of json.meshes[nd.mesh].primitives ?? []) {
        if (prim.attributes?.POSITION === undefined) continue;
        const mode = prim.mode ?? 4;
        if (mode !== 4 && mode !== 5 && mode !== 6) continue;
        const pos = readAccessor(gltf, prim.attributes.POSITION);
        const idx = triangleIndices(gltf, prim, pos.length / 3);
        for (let k = 0; k + 2 < idx.length; k += 3) {
          for (let c = 0; c < 3; c++) {
            const v = idx[k + c] * 3;
            out.push(...transformPoint(m, [pos[v], pos[v + 1], pos[v + 2]]));
          }
        }
      }
    }
    for (const c of nd.children ?? []) visit(c, depth + 1);
  };
  visit(nodeIndex, 0);
  return out;
}

export function boundsOf(tris) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      if (tris[i + a] < lo[a]) lo[a] = tris[i + a];
      if (tris[i + a] > hi[a]) hi[a] = tris[i + a];
    }
  }
  return { lo, hi };
}
