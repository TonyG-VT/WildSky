#!/usr/bin/env node
// write_clips.mjs: writes clips that are written as code into a skinned GLB as glTF animation,
// then reads the file back and proves every key matches the code and nothing else changed.
//
// Usage (from the repo root; Node from fnm: PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH")
//   node tools/art/gearling-crew/write_clips.mjs IN.glb CLIPS.mjs OUT.glb [--rig RIG.json] [--fps 30]
//        [--only a,b] [--keep] [--report REPORT.json]
//   node tools/art/gearling-crew/write_clips.mjs --check FILE.glb CLIPS.mjs [--rig RIG.json] [--fps 30]
//        [--tolerance plain|web] [--report REPORT.json]
//   node tools/art/gearling-crew/write_clips.mjs --selftest [--out DIR] [--standin PLAIN.glb]
//
// IN is the plain GLB (the file Blender exported: no meshopt, no KTX2). IN may be the same file as
// OUT. --rig reads a JSON file (the model's rig map) and hands it to the module as `extra`.
// --check compares FILE's animations with the module, key by key. --tolerance web allows what the
// web copy's compression changes (0.1 mm, 0.01 degrees, 1e-3 scale, 1e-6 weights), so the meshopt
// copy can be checked too.
//
// The clips module
//   export function makeClips(rig, extra) {   // a named export, or the default export
//     return {
//       noKeys: ['root'],                      // nodes no clip may key
//       joints: undefined,                     // default: every joint of every skin, minus noKeys
//       clips: [{ name, length, loop, fn(t) => pose, extras? }],
//     };
//   }
// rig is a Rig (clips/lib.mjs) of every node in IN; extra is --rig's JSON, or null.
// A pose is { 'node name': { translation?, rotation?: [x, y, z, w], scale?, weights? } }. Anything a
// pose leaves out is the node's rest value. weights go only on a node whose mesh has morph targets,
// one number per target. A module that exports CLIPS instead (sample_clips.mjs's format: a list of
// { name, length, loop, fn }) works too, with no noKeys; the nodes it keys become joints.
//
// The rules it keeps (fps is --fps; n = length x fps)
//   1  n must be a whole number (within 1e-6). Keys sit at i / fps; the last key is exactly at length.
//   2  Every joint gets a translation and a rotation channel in every clip.
//   3  A joint that any clip scales (more than 1e-6 from rest, at any key) gets a scale channel in
//      every clip.
//   4  A morph node that any clip sets weights on gets a weights channel in every clip; a clip that
//      doesn't set them holds the node's default weights (the mesh's, or zeros).
//   5  A channel whose keys are all the same is two STEP keys, at 0 and length. Every other channel
//      is LINEAR with a key on every frame.
//   6  A loop's last key is a copy of its first. fn(length) must come back to fn(0) (within 0.05
//      degrees, 0.05 mm, 1e-4 for scale and weights); whole turns count as closed.
//   7  Rotations are normalised and each key sits on the same side of the sphere as the key before
//      (a loop's last key may come out as its first key's negative, which is the same rotation).
//   8  No joint turns more than 120 degrees between neighbouring keys.
//   9  float32 keys; one every-frame time accessor and one STEP time accessor per animation;
//      animations named and ordered as the module's clips; extras { length, loop, fps, ...extras }.
//   10 IN's animations are removed first. --keep replaces only the same-named ones. --only a,b
//      writes just those clips (every clip is still sampled and checked) and keeps the rest.
//   11 Nothing else changes: nodes, skins, meshes, morph targets, materials, textures, images,
//      samplers and scenes. OUT is read back and compared with IN by value, and every channel with
//      fn at every key, before OUT is written in place.
//
// Exit codes: 0 pass; 1 a broken rule, a miss on read-back or a refused file (OUT is then left as
// it was); 2 a wrong command line.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Logger, NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Rig, ease, quat, v3 } from './clips/lib.mjs';

const SELF = fileURLToPath(import.meta.url);
const HERE = path.dirname(SELF);

const USAGE = `usage:
  node write_clips.mjs IN.glb CLIPS.mjs OUT.glb [--rig RIG.json] [--fps 30] [--only a,b] [--keep] [--report REPORT.json]
  node write_clips.mjs --check FILE.glb CLIPS.mjs [--rig RIG.json] [--fps 30] [--tolerance plain|web] [--report REPORT.json]
  node write_clips.mjs --selftest [--out DIR] [--standin PLAIN.glb]`;

const PATHS = ['translation', 'rotation', 'scale', 'weights'];
const WIDTHS = { translation: 3, rotation: 4, scale: 3 };
// Rule 5: keys this close to key 0 count as the same (metres, degrees, scale, weight).
const SAME = { translation: 1e-7, rotation: 1e-5, scale: 1e-7, weights: 1e-7 };
// Rule 6: how close fn(length) must come back to fn(0) in a loop.
const CLOSE = { translation: 5e-5, rotation: 0.05, scale: 1e-4, weights: 1e-4 };
// Rule 3: a scale further than this from rest (any component) gets a scale channel.
const SCALE_FROM_REST = 1e-6;
// Rule 8.
const MAX_TURN_DEG = 120;
// How far a key read back may be from fn. plain: the writer's own float32 copy, so float32
// rounding only. web: the meshopt copy (quaternions in 16 bits, translation and scale with 12-bit
// mantissas), as the job set it. time is in seconds; unit is how far a rotation's length may be from 1.
const TOLERANCE = {
  plain: { translation: 2e-6, rotation: 0.001, scale: 1e-6, weights: 1e-6, time: 1e-6, unit: 1e-5 },
  web: { translation: 1e-4, rotation: 0.01, scale: 1e-3, weights: 1e-6, time: 1e-6, unit: 1e-3 },
};
// Extensions that mark a compressed web copy, which clips are never written into.
const WEB_ONLY = ['EXT_meshopt_compression', 'KHR_texture_basisu', 'KHR_draco_mesh_compression'];
const MAX_ERRORS = 40;

/** A broken rule or a file the writer refuses: exit 1 with these lines. */
class RuleError extends Error {
  constructor(lines) {
    const list = Array.isArray(lines) ? lines : [lines];
    super(list.join('\n'));
    this.lines = list;
  }
}

/** A wrong command line: exit 2. */
class UsageError extends Error {}

// ---------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------

function num(x) {
  if (x === 0) return '0';
  if (!Number.isFinite(x)) return String(x);
  const a = Math.abs(x);
  if (a >= 1e-3 && a < 1e7) return String(Number(x.toPrecision(6)));
  return x.toExponential(2);
}

// A difference or limit with its unit: translation in millimetres, rotation in degrees.
function withUnit(p, x) {
  if (p === 'translation') return `${num(x * 1000)} mm`;
  if (p === 'rotation') return `${num(x)} degrees`;
  return num(x);
}

const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const commas = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function editDistance(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = keep;
    }
  }
  return prev[b.length];
}

function nearest(name, names, count = 3) {
  return [...names]
    .map((n) => [editDistance(String(name).toLowerCase(), n.toLowerCase()), n])
    .sort((x, y) => x[0] - y[0] || (x[1] < y[1] ? -1 : 1))
    .slice(0, count)
    .map((x) => x[1]);
}

// Equal as JSON values. NaN equals NaN; keys whose value is undefined don't count.
function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Number.isNaN(a) && Number.isNaN(b);
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
}

// Where two JSON values first differ, as "path: a -> b", or '' when they are equal.
function firstDifference(a, b, at = '') {
  if (deepEqual(a, b)) return '';
  const objects = a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b);
  if (objects) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    for (const k of keys) {
      const d = firstDifference(a[k], b[k], at ? `${at}.${k}` : k);
      if (d) return d;
    }
  }
  return `${at || 'value'}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`;
}

const isEmptyObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length === 0;

// A property's extras, with an empty object counting as none (glTF-Transform leaves those out).
function extrasOf(def) {
  const e = def?.extras;
  return e === undefined || e === null || isEmptyObject(e) ? undefined : e;
}

// A JSON value with undefined values, empty names and empty extras and extensions left out.
function tidy(x) {
  if (Array.isArray(x)) return x.map(tidy);
  if (x && typeof x === 'object') {
    const out = {};
    for (const k of Object.keys(x).sort()) {
      const v = x[k];
      if (v === undefined) continue;
      if (k === 'name' && v === '') continue;
      if ((k === 'extras' || k === 'extensions') && isEmptyObject(v)) continue;
      out[k] = tidy(v);
    }
    return out;
  }
  return x;
}

// Plain JSON data (what extras may hold). undefined inside an object is allowed and dropped.
function isPlainJson(x) {
  if (x === null || typeof x === 'string' || typeof x === 'boolean') return true;
  if (typeof x === 'number') return Number.isFinite(x);
  if (Array.isArray(x)) return x.every(isPlainJson);
  if (typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) {
    return Object.values(x).every((v) => v === undefined || isPlainJson(v));
  }
  return false;
}

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const isList = (v) => Array.isArray(v) || (ArrayBuffer.isView(v) && !(v instanceof DataView));

function dot4(a, ia, b, ib) {
  return a[ia] * b[ib] + a[ia + 1] * b[ib + 1] + a[ia + 2] * b[ib + 2] + a[ia + 3] * b[ib + 3];
}

function negate4(a, i) {
  for (let k = 0; k < 4; k++) a[i + k] = -a[i + k];
}

// How far apart two values of one channel path are: metres, degrees (q and -q are the same
// rotation), or the largest difference of any component for scale and weights.
function difference(p, a, b) {
  if (p === 'translation') return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  if (p === 'rotation') {
    const la = Math.hypot(a[0], a[1], a[2], a[3]);
    const lb = Math.hypot(b[0], b[1], b[2], b[3]);
    if (!(la > 0) || !(lb > 0) || !Number.isFinite(la) || !Number.isFinite(lb)) return 180;
    return quat.angle(a, b);
  }
  let worst = 0;
  for (let k = 0; k < a.length; k++) worst = Math.max(worst, Math.abs(a[k] - b[k]));
  return Number.isNaN(worst) ? Infinity : worst;
}

// Column-major matrix of a glTF node's translation, rotation and scale.
function composeTRS(def) {
  const [tx, ty, tz] = def.translation ?? [0, 0, 0];
  const [x, y, z, w] = def.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = def.scale ?? [1, 1, 1];
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
    2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
    2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

// Translation, rotation and scale of a column-major matrix with no shear, as glTF requires of a
// node's matrix. A mirrored matrix gets a negative x scale.
function decompose(m) {
  const translation = [m[12], m[13], m[14]];
  let sx = Math.hypot(m[0], m[1], m[2]);
  const sy = Math.hypot(m[4], m[5], m[6]);
  const sz = Math.hypot(m[8], m[9], m[10]);
  const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
  if (det < 0) sx = -sx;
  if (!(sx && sy && sz)) return { translation, rotation: [0, 0, 0, 1], scale: [sx, sy, sz] };
  // rij: row i, column j of the rotation.
  const r00 = m[0] / sx, r10 = m[1] / sx, r20 = m[2] / sx;
  const r01 = m[4] / sy, r11 = m[5] / sy, r21 = m[6] / sy;
  const r02 = m[8] / sz, r12 = m[9] / sz, r22 = m[10] / sz;
  const trace = r00 + r11 + r22;
  let q;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    q = [(r21 - r12) / s, (r02 - r20) / s, (r10 - r01) / s, 0.25 * s];
  } else if (r00 > r11 && r00 > r22) {
    const s = Math.sqrt(1 + r00 - r11 - r22) * 2;
    q = [0.25 * s, (r01 + r10) / s, (r02 + r20) / s, (r21 - r12) / s];
  } else if (r11 > r22) {
    const s = Math.sqrt(1 + r11 - r00 - r22) * 2;
    q = [(r01 + r10) / s, 0.25 * s, (r12 + r21) / s, (r02 - r20) / s];
  } else {
    const s = Math.sqrt(1 + r22 - r00 - r11) * 2;
    q = [(r02 + r20) / s, (r12 + r21) / s, 0.25 * s, (r10 - r01) / s];
  }
  return { translation, rotation: q, scale: [sx, sy, sz] };
}

// Collects error lines, keeps the first MAX_ERRORS and counts the rest.
function collector() {
  const lines = [];
  let more = 0;
  return {
    add(line) {
      if (lines.length < MAX_ERRORS) lines.push(line);
      else more++;
    },
    get size() {
      return lines.length + more;
    },
    list() {
      return more ? [...lines, `... and ${plural(more, 'more error')}`] : lines.slice();
    },
  };
}

function readFileOr(file, what) {
  try {
    return fs.readFileSync(file);
  } catch (e) {
    if (e.code === 'ENOENT') throw new UsageError(`${what}: no file at ${file}`);
    throw e;
  }
}

function readJson(file) {
  const text = readFileOr(file, '--rig').toString('utf8');
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new RuleError(`--rig ${file} is not valid JSON: ${e.message}`);
  }
}

// ---------------------------------------------------------------------------------------------
// A GLB reader of its own. glTF-Transform reads sparse accessors as dense ones and regroups what
// it writes, so the read-back compares the two files by value through this reader instead.
// ---------------------------------------------------------------------------------------------

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const COMPONENT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const NORMALISED_MAX = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

function readGlb(bytes, label) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.byteLength < 20 || dv.getUint32(0, true) !== GLB_MAGIC) {
    throw new RuleError(`${label} is not a GLB file (it does not start with "glTF")`);
  }
  const version = dv.getUint32(4, true);
  if (version !== 2) throw new RuleError(`${label} is GLB version ${version}; only version 2 is read`);
  const total = dv.getUint32(8, true);
  if (total > u8.byteLength) throw new RuleError(`${label} is cut short: its header says ${total} bytes, the file has ${u8.byteLength}`);
  let json = null;
  let bin = null;
  for (let at = 12; at + 8 <= total; ) {
    const length = dv.getUint32(at, true);
    const type = dv.getUint32(at + 4, true);
    const start = at + 8;
    if (start + length > total) throw new RuleError(`${label}: a chunk runs past the end of the file`);
    const body = u8.subarray(start, start + length);
    if (type === CHUNK_JSON && json === null) {
      try {
        json = JSON.parse(new TextDecoder().decode(body));
      } catch (e) {
        throw new RuleError(`${label}: its JSON chunk does not parse: ${e.message}`);
      }
    } else if (type === CHUNK_BIN && bin === null) {
      bin = body;
    }
    at = start + length;
  }
  if (!json) throw new RuleError(`${label} has no JSON chunk`);
  return { json, bin, label, bytes: u8.byteLength, accessors: new Map(), views: new Map(), buffers: new Map(), images: new Map() };
}

function decodeDataUri(uri) {
  const comma = uri.indexOf(',');
  const meta = uri.slice(5, comma);
  const data = uri.slice(comma + 1);
  const raw = meta.endsWith(';base64') ? Buffer.from(data, 'base64') : Buffer.from(decodeURIComponent(data), 'latin1');
  return { bytes: new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength), mimeType: meta.split(';')[0] || undefined };
}

// A buffer's bytes; null for a meshopt fallback buffer, which holds no data of its own.
function bufferBytes(g, index) {
  if (g.buffers.has(index)) return g.buffers.get(index);
  const def = g.json.buffers?.[index];
  if (!def) throw new RuleError(`${g.label}: buffer ${index} does not exist`);
  let bytes;
  if (def.extensions?.EXT_meshopt_compression?.fallback) bytes = null;
  else if (def.uri === undefined) {
    if (index !== 0 || !g.bin) throw new RuleError(`${g.label}: buffer ${index} has no uri and is not the GLB's binary chunk`);
    bytes = g.bin;
  } else if (def.uri.startsWith('data:')) bytes = decodeDataUri(def.uri).bytes;
  else throw new RuleError(`${g.label}: buffer ${index} is an outside file (${def.uri}); only self-contained GLB files are read`);
  g.buffers.set(index, bytes);
  return bytes;
}

// A bufferView's bytes. A view packed with EXT_meshopt_compression is unpacked here.
function viewBytes(g, index) {
  if (g.views.has(index)) return g.views.get(index);
  const view = g.json.bufferViews?.[index];
  if (!view) throw new RuleError(`${g.label}: bufferView ${index} does not exist`);
  const packed = view.extensions?.EXT_meshopt_compression;
  let bytes;
  if (packed) {
    const source = bufferBytes(g, packed.buffer);
    if (!source) throw new RuleError(`${g.label}: bufferView ${index} is packed into a buffer with no data`);
    const start = packed.byteOffset ?? 0;
    bytes = new Uint8Array(packed.count * packed.byteStride);
    MeshoptDecoder.decodeGltfBuffer(bytes, packed.count, packed.byteStride, source.subarray(start, start + packed.byteLength), packed.mode, packed.filter ?? 'NONE');
  } else {
    const source = bufferBytes(g, view.buffer);
    if (!source) throw new RuleError(`${g.label}: bufferView ${index} points at a buffer with no data`);
    const start = view.byteOffset ?? 0;
    if (start + view.byteLength > source.byteLength) throw new RuleError(`${g.label}: bufferView ${index} runs past the end of buffer ${view.buffer}`);
    bytes = source.subarray(start, start + view.byteLength);
  }
  g.views.set(index, bytes);
  return bytes;
}

function readComponent(dv, at, componentType) {
  switch (componentType) {
    case 5120: return dv.getInt8(at);
    case 5121: return dv.getUint8(at);
    case 5122: return dv.getInt16(at, true);
    case 5123: return dv.getUint16(at, true);
    case 5125: return dv.getUint32(at, true);
    default: return dv.getFloat32(at, true);
  }
}

// An accessor's values as stored (a typed array of its component type), sparse values applied.
function readAccessor(g, index) {
  if (g.accessors.has(index)) return g.accessors.get(index);
  const def = g.json.accessors?.[index];
  if (!def) throw new RuleError(`${g.label}: accessor ${index} does not exist`);
  const Type = COMPONENT[def.componentType];
  const width = WIDTH[def.type];
  if (!Type || !width) throw new RuleError(`${g.label}: accessor ${index} has an unknown type (${def.componentType} ${def.type})`);
  const size = Type.BYTES_PER_ELEMENT;
  const count = def.count;
  const values = new Type(count * width); // zeros where there is no bufferView
  if (def.bufferView !== undefined && count > 0) {
    if ((def.type === 'MAT2' && size === 1) || (def.type === 'MAT3' && size < 4)) {
      throw new RuleError(`${g.label}: accessor ${index} is a ${def.type} of ${size}-byte numbers, whose columns are padded; this reader does not read those`);
    }
    const bytes = viewBytes(g, def.bufferView);
    const stride = g.json.bufferViews[def.bufferView].byteStride || size * width;
    const offset = def.byteOffset ?? 0;
    if (offset + stride * (count - 1) + size * width > bytes.byteLength) {
      throw new RuleError(`${g.label}: accessor ${index} runs past the end of bufferView ${def.bufferView}`);
    }
    if (stride === size * width && (bytes.byteOffset + offset) % size === 0) {
      values.set(new Type(bytes.buffer, bytes.byteOffset + offset, count * width));
    } else {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < width; k++) values[i * width + k] = readComponent(dv, offset + i * stride + k * size, def.componentType);
      }
    }
  }
  if (def.sparse) {
    const { indices, values: sparseValues } = def.sparse;
    const ib = viewBytes(g, indices.bufferView);
    const vb = viewBytes(g, sparseValues.bufferView);
    const idv = new DataView(ib.buffer, ib.byteOffset, ib.byteLength);
    const vdv = new DataView(vb.buffer, vb.byteOffset, vb.byteLength);
    const iSize = COMPONENT[indices.componentType]?.BYTES_PER_ELEMENT;
    if (!iSize) throw new RuleError(`${g.label}: accessor ${index} has sparse indices of an unknown type`);
    for (let j = 0; j < def.sparse.count; j++) {
      const target = readComponent(idv, (indices.byteOffset ?? 0) + j * iSize, indices.componentType);
      if (target >= count) throw new RuleError(`${g.label}: accessor ${index} has a sparse index ${target} past its count ${count}`);
      for (let k = 0; k < width; k++) {
        values[target * width + k] = readComponent(vdv, (sparseValues.byteOffset ?? 0) + (j * width + k) * size, def.componentType);
      }
    }
  }
  const out = { index, def, values, width, count, componentType: def.componentType, normalized: !!def.normalized };
  g.accessors.set(index, out);
  return out;
}

// The accessor's values as the numbers they stand for (normalised integers scaled back to -1..1).
function realValues(acc) {
  if (!acc.normalized || acc.componentType === 5126) return acc.values;
  const max = NORMALISED_MAX[acc.componentType];
  return Float64Array.from(acc.values, (c) => Math.max(c / max, -1));
}

function accessorBytes(def) {
  return def.count * WIDTH[def.type] * (COMPONENT[def.componentType]?.BYTES_PER_ELEMENT ?? 4);
}

// An image's hash, type and name. Images are compared by their bytes.
function imageInfo(g, index) {
  if (g.images.has(index)) return g.images.get(index);
  const def = g.json.images?.[index];
  if (!def) throw new RuleError(`${g.label}: image ${index} does not exist`);
  let bytes;
  let mimeType = def.mimeType;
  if (def.bufferView !== undefined) bytes = viewBytes(g, def.bufferView);
  else if (def.uri?.startsWith('data:')) {
    const decoded = decodeDataUri(def.uri);
    bytes = decoded.bytes;
    mimeType ??= decoded.mimeType;
  } else throw new RuleError(`${g.label}: image ${index} is an outside file (${def.uri}); only self-contained GLB files are read`);
  const info = { sha256: sha256(bytes), mimeType, name: def.name || undefined, bytes: bytes.byteLength };
  g.images.set(index, info);
  return info;
}

function checkSelfContained(g) {
  const outside = [];
  (g.json.buffers ?? []).forEach((b, i) => {
    if (b.uri !== undefined && !b.uri.startsWith('data:')) outside.push(`buffer ${i} (${b.uri})`);
  });
  (g.json.images ?? []).forEach((m, i) => {
    if (m.uri !== undefined && !m.uri.startsWith('data:')) outside.push(`image ${i} (${m.uri})`);
  });
  if (outside.length) {
    throw new RuleError(`${g.label} uses outside files: ${outside.join(', ')}. Only self-contained GLB files are read; export it with everything packed in`);
  }
}

function refuseWebCopy(g) {
  const used = (g.json.extensionsUsed ?? []).filter((e) => WEB_ONLY.includes(e));
  if (used.length) {
    throw new RuleError(`${g.label} uses ${used.join(' and ')}: it is a compressed web copy. Clips are written into the plain copy (the file Blender exported); make the web copy from that afterwards`);
  }
}

// ---------------------------------------------------------------------------------------------
// The model and the clips module
// ---------------------------------------------------------------------------------------------

// What the clips need from a file: its nodes by name with their rests, the skins' joints and the
// nodes whose meshes have morph targets.
function modelFrom(g) {
  const nodes = g.json.nodes ?? [];
  const errors = collector();
  const byName = new Map();
  nodes.forEach((n, i) => {
    if (typeof n.name !== 'string' || n.name === '') errors.add(`${g.label}: node ${i} has no name; clips name the nodes they key, so every node needs one`);
    else if (byName.has(n.name)) errors.add(`${g.label}: nodes ${byName.get(n.name)} and ${i} are both named "${n.name}"; clips name the nodes they key, so names must be unique`);
    else byName.set(n.name, i);
  });
  if (errors.size) throw new RuleError(errors.list());
  const parent = new Array(nodes.length).fill(-1);
  nodes.forEach((n, i) => {
    for (const c of n.children ?? []) parent[c] = i;
  });
  const rest = nodes.map((n) =>
    n.matrix
      ? decompose(n.matrix)
      : { translation: [...(n.translation ?? [0, 0, 0])], rotation: [...(n.rotation ?? [0, 0, 0, 1])], scale: [...(n.scale ?? [1, 1, 1])] },
  );
  let rig;
  try {
    rig = new Rig(nodes.map((n, i) => ({ name: n.name, parent: parent[i] >= 0 ? nodes[parent[i]].name : null, ...rest[i] })));
  } catch (e) {
    throw new RuleError(`${g.label}: ${e.message}`);
  }
  const skinJoints = new Set();
  for (const skin of g.json.skins ?? []) for (const j of skin.joints ?? []) skinJoints.add(j);
  const morph = new Map();
  nodes.forEach((n, i) => {
    if (n.mesh === undefined) return;
    const mesh = g.json.meshes?.[n.mesh];
    const count = mesh?.primitives?.[0]?.targets?.length ?? 0;
    if (!count) return;
    const defaults = Array.from(n.weights ?? mesh.weights ?? new Array(count).fill(0), Number);
    if (defaults.length !== count) errors.add(`${g.label}: node "${n.name}" has ${defaults.length} default weights but its mesh has ${plural(count, 'morph target')}`);
    morph.set(i, { count, defaults, mesh: n.mesh });
  });
  if (errors.size) throw new RuleError(errors.list());
  const matrixRest = new Set();
  nodes.forEach((n, i) => n.matrix && matrixRest.add(i));
  return { label: g.label, names: nodes.map((n) => n.name), byName, parent, rest, matrixRest, skinJoints, morph, rig };
}

// Loads the clips module and calls makeClips(rig, extra), or takes its CLIPS list.
async function loadSpec(modulePath, model, extra) {
  const file = path.resolve(modulePath);
  const base = path.basename(file);
  if (!fs.existsSync(file)) throw new UsageError(`CLIPS.mjs: no file at ${file}`);
  let mod;
  try {
    mod = await import(pathToFileURL(file).href);
  } catch (e) {
    throw new RuleError(`${base} did not load: ${e?.message ?? e}`);
  }
  const make = typeof mod.makeClips === 'function' ? mod.makeClips : typeof mod.default === 'function' ? mod.default : null;
  if (make) {
    let raw;
    try {
      raw = await make(model.rig, extra);
    } catch (e) {
      throw new RuleError(`makeClips in ${base} failed: ${e?.message ?? e}`);
    }
    return readSpec(raw, model, base, false);
  }
  if (Array.isArray(mod.CLIPS)) return readSpec({ noKeys: [], clips: mod.CLIPS }, model, base, true);
  throw new RuleError(`${base} exports neither makeClips(rig, extra) nor a CLIPS list`);
}

// Checks what makeClips returned. plain: a CLIPS list in sample_clips.mjs's format, where a
// missing loop means no loop and fields other than name, length, loop and fn are ignored.
function readSpec(raw, model, file, plain) {
  const errors = collector();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new RuleError(`makeClips in ${file} returned ${Array.isArray(raw) ? 'a list' : JSON.stringify(raw)}; it must return { noKeys, joints, clips }`);
  }
  for (const k of Object.keys(raw)) {
    if (!['noKeys', 'joints', 'clips'].includes(k)) errors.add(`makeClips in ${file} returned an unknown field "${k}" (the fields are noKeys, joints and clips)`);
  }
  const nameList = (value, what) => {
    if (value === undefined || value === null) return undefined;
    if (!Array.isArray(value)) {
      errors.add(`${what} must be a list of node names`);
      return [];
    }
    const out = [];
    for (const n of value) {
      if (typeof n !== 'string') errors.add(`${what} holds ${JSON.stringify(n)}, which is not a node name`);
      else if (!model.byName.has(n)) errors.add(`${what} names "${n}", which is not a node in ${model.label}. Nearest names: ${nearest(n, model.names).join(', ')}`);
      else if (out.includes(n)) errors.add(`${what} names "${n}" twice`);
      else out.push(n);
    }
    return out;
  };
  const noKeys = nameList(raw.noKeys, 'noKeys') ?? [];
  const joints = nameList(raw.joints, 'joints');
  for (const n of joints ?? []) if (noKeys.includes(n)) errors.add(`"${n}" is in both joints and noKeys`);
  if (!Array.isArray(raw.clips) || raw.clips.length === 0) errors.add(`${file} gives no clips: clips must be a list with at least one clip`);
  const clips = [];
  const clipNames = new Set();
  (Array.isArray(raw.clips) ? raw.clips : []).forEach((c, i) => {
    const where = `clip ${i}${typeof c?.name === 'string' && c.name ? ` "${c.name}"` : ''}`;
    if (!c || typeof c !== 'object' || Array.isArray(c)) {
      errors.add(`${where} is not an object`);
      return;
    }
    if (!plain) {
      for (const k of Object.keys(c)) {
        if (!['name', 'length', 'loop', 'fn', 'extras'].includes(k)) errors.add(`${where} has an unknown field "${k}" (a clip has name, length, loop, fn and extras)`);
      }
    }
    if (typeof c.name !== 'string' || c.name === '') errors.add(`${where} needs a name`);
    else if (clipNames.has(c.name)) errors.add(`two clips are named "${c.name}"`);
    else clipNames.add(c.name);
    if (typeof c.length !== 'number' || !Number.isFinite(c.length) || c.length <= 0) errors.add(`${where}: length must be a number of seconds above 0 (it is ${JSON.stringify(c.length)})`);
    const loop = plain && c.loop === undefined ? false : c.loop;
    if (typeof loop !== 'boolean') errors.add(`${where}: loop must be true or false (it is ${JSON.stringify(c.loop)})`);
    if (typeof c.fn !== 'function') errors.add(`${where}: fn must be a function of t (seconds) that returns a pose`);
    const extras = c.extras ?? {};
    const extrasOk = typeof extras === 'object' && !Array.isArray(extras) && isPlainJson(extras);
    if (!extrasOk) errors.add(`${where}: extras must be an object of plain JSON values`);
    clips.push({ name: c.name, length: c.length, loop, fn: c.fn, extras: extrasOk ? JSON.parse(JSON.stringify(extras)) : {} });
  });
  if (errors.size) throw new RuleError(errors.list());
  return { file, plain, noKeys, joints, clips };
}

// ---------------------------------------------------------------------------------------------
// Sampling the clips and planning their channels (rules 1 to 8)
// ---------------------------------------------------------------------------------------------

function buildPlan(model, spec, fps) {
  const errors = collector();
  // Rule 1: whole frames.
  const frames = new Map();
  for (const clip of spec.clips) {
    const f = clip.length * fps;
    const n = Math.round(f);
    if (n < 1 || Math.abs(f - n) > 1e-6) {
      const lo = Math.max(1, Math.floor(f));
      const hi = Math.max(lo + 1, Math.ceil(f));
      errors.add(`clip "${clip.name}": length ${num(clip.length)} s is ${num(f)} frames at ${fps} fps; it must be a whole number of frames (for example ${num(lo / fps)} s or ${num(hi / fps)} s)`);
    } else frames.set(clip.name, n);
    for (const k of ['length', 'loop', 'fps']) {
      if (clip.extras[k] === undefined) continue;
      const own = { length: clip.length, loop: clip.loop, fps }[k];
      if (!deepEqual(clip.extras[k], own)) {
        errors.add(`clip "${clip.name}": extras.${k} is ${JSON.stringify(clip.extras[k])}, but the writer writes ${k} ${JSON.stringify(own)} into extras itself; leave it out of extras`);
      }
    }
  }
  if (errors.size) throw new RuleError(errors.list());

  const noKeys = new Set(spec.noKeys);
  const samples = spec.clips.map((clip) => sampleClip(clip, frames.get(clip.name), fps, model, noKeys, errors));
  if (errors.size) throw new RuleError(errors.list());
  const posesOf = (s) => (s.closure ? [...s.poses, s.closure] : s.poses);

  // The joints: given, or every skin's joints minus noKeys (and, for a CLIPS list, what it keys).
  let joints;
  if (spec.joints) joints = spec.joints.map((n) => model.byName.get(n));
  else {
    const set = new Set([...model.skinJoints].filter((i) => !noKeys.has(model.names[i])));
    if (spec.plain) {
      for (const s of samples) for (const pose of posesOf(s)) for (const [i, rec] of pose) if (rec.translation || rec.rotation || rec.scale) set.add(i);
    }
    joints = [...set];
  }
  joints.sort((a, b) => a - b);
  const jointSet = new Set(joints);

  const reported = new Set();
  spec.clips.forEach((clip, ci) => {
    const s = samples[ci];
    posesOf(s).forEach((pose, i) => {
      for (const [idx, rec] of pose) {
        const p = ['translation', 'rotation', 'scale'].find((k) => rec[k]);
        if (!p || jointSet.has(idx) || reported.has(`${clip.name}|${idx}`)) continue;
        reported.add(`${clip.name}|${idx}`);
        errors.add(`clip "${clip.name}" keys "${model.names[idx]}" (${p}) at frame ${i} (t = ${num(s.times[Math.min(i, s.n)])} s), which is not in joints, so it has no channels; add it to joints in makeClips's return, or leave it out`);
      }
    });
  });

  // Rule 3: a scale channel for a joint any clip scales. Rule 4: weights for a node any clip sets.
  const scaled = new Set();
  const morphSet = new Set();
  for (const s of samples) {
    for (const pose of s.poses) {
      for (const [idx, rec] of pose) {
        if (rec.weights) morphSet.add(idx);
        if (!rec.scale || !jointSet.has(idx) || scaled.has(idx)) continue;
        const r = model.rest[idx].scale;
        if (rec.scale.some((v, k) => Math.abs(v - r[k]) > SCALE_FROM_REST)) scaled.add(idx);
      }
    }
  }
  const morphNodes = [...morphSet].sort((a, b) => a - b);
  for (const idx of [...joints, ...morphNodes]) {
    if (model.matrixRest.has(idx)) {
      errors.add(`"${model.names[idx]}" has its rest as a matrix, and glTF does not let a node with a matrix be animated; export it with translation, rotation and scale`);
    }
  }
  if (errors.size) throw new RuleError(errors.list());

  const clips = spec.clips.map((clip, ci) => planClip(clip, samples[ci], fps, model, joints, scaled, morphNodes, errors));
  if (errors.size) throw new RuleError(errors.list());
  return { fps, file: spec.file, clips, joints, scaled: [...scaled].sort((a, b) => a - b), morphNodes, model };
}

// fn at every frame: keys at i / fps, the last exactly at length. A loop's last key is a copy of
// its first; fn(length) is kept apart (closure) to check that the loop closes.
function sampleClip(clip, n, fps, model, noKeys, errors) {
  const times = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) times[i] = i / fps;
  times[n] = clip.length;
  const reported = new Set();
  const report = (key, line) => {
    if (reported.has(key)) return;
    reported.add(key);
    errors.add(line);
  };
  const at = (i, t) => {
    let pose;
    try {
      pose = clip.fn(t);
    } catch (e) {
      report(`threw|${e?.message}`, `clip "${clip.name}": fn threw at frame ${i} (t = ${num(t)} s): ${e?.message ?? e}`);
      return new Map();
    }
    return readPose(pose, clip, i, t, model, noKeys, report);
  };
  const poses = new Array(n + 1);
  for (let i = 0; i <= (clip.loop ? n - 1 : n); i++) poses[i] = at(i, times[i]);
  let closure = null;
  if (clip.loop) {
    poses[n] = poses[0];
    closure = at(n, clip.length);
  }
  return { n, times, poses, closure };
}

// One pose as Map(node index -> { translation?, rotation?, scale?, weights? }), rotations normalised.
function readPose(pose, clip, i, t, model, noKeys, report) {
  const out = new Map();
  const at = `at frame ${i} (t = ${num(t)} s)`;
  if (pose === undefined || pose === null) return out;
  if (typeof pose !== 'object' || Array.isArray(pose) || typeof pose.then === 'function') {
    const what = Array.isArray(pose) ? 'a list' : typeof pose?.then === 'function' ? 'a promise' : JSON.stringify(pose);
    report('pose', `clip "${clip.name}": fn returned ${what} ${at}; it must return a pose, an object keyed by node name`);
    return out;
  }
  for (const [name, entry] of Object.entries(pose)) {
    if (entry === undefined || entry === null) continue;
    const idx = model.byName.get(name);
    if (idx === undefined) {
      report(`unknown|${name}`, `clip "${clip.name}" keys "${name}", which is not a node in ${model.label}. Nearest names: ${nearest(name, model.names).join(', ')}`);
      continue;
    }
    if (typeof entry !== 'object' || Array.isArray(entry)) {
      report(`entry|${name}`, `clip "${clip.name}": the pose of "${name}" ${at} must be an object with translation, rotation, scale or weights`);
      continue;
    }
    const rec = {};
    for (const [p, value] of Object.entries(entry)) {
      if (value === undefined) continue;
      if (!PATHS.includes(p)) {
        report(`prop|${name}|${p}`, `clip "${clip.name}" gives "${name}" an unknown property "${p}" (a pose has translation, rotation, scale and weights)`);
        continue;
      }
      if (noKeys.has(name)) {
        report(`nokeys|${name}`, `clip "${clip.name}" keys "${name}" (${p}) ${at}, but "${name}" is in noKeys: no clip may key it`);
        continue;
      }
      const morph = model.morph.get(idx);
      if (p === 'weights' && !morph) {
        report(`weights-on|${name}`, `clip "${clip.name}" gives "${name}" weights, but it has no mesh with morph targets`);
        continue;
      }
      const width = p === 'weights' ? morph.count : WIDTHS[p];
      if (!isList(value) || value.length !== width) {
        const given = isList(value) ? plural(value.length, p === 'weights' ? 'weight' : 'number') : JSON.stringify(value);
        if (p === 'weights') {
          report(`weights-len|${name}`, `clip "${clip.name}" gives "${name}" ${given} ${at}, but its mesh has ${plural(width, 'morph target')}: the weights length must be ${width}`);
        } else report(`width|${name}|${p}`, `clip "${clip.name}": the ${p} of "${name}" ${at} must be ${width} numbers, not ${given}`);
        continue;
      }
      const v = Array.from(value);
      if (!v.every((x) => typeof x === 'number' && Number.isFinite(x))) {
        report(`finite|${name}|${p}`, `clip "${clip.name}": the ${p} of "${name}" ${at} has a value that is not a finite number: [${v.join(', ')}]`);
        continue;
      }
      if (p === 'rotation') {
        const l = Math.hypot(v[0], v[1], v[2], v[3]);
        if (!(l > 1e-12)) {
          report(`zero|${name}`, `clip "${clip.name}": the rotation of "${name}" ${at} has length 0, which is no rotation`);
          continue;
        }
        for (let k = 0; k < 4; k++) v[k] /= l;
      }
      rec[p] = v;
    }
    out.set(idx, rec);
  }
  return out;
}

function planClip(clip, s, fps, model, joints, scaled, morphNodes, errors) {
  const channels = [];
  const restOf = (idx, p) => (p === 'weights' ? model.morph.get(idx).defaults : model.rest[idx][p]);
  const add = (idx, p) => {
    const width = p === 'weights' ? model.morph.get(idx).count : WIDTHS[p];
    const dense = new Float64Array((s.n + 1) * width);
    s.poses.forEach((pose, i) => dense.set(pose.get(idx)?.[p] ?? restOf(idx, p), i * width));
    const closure = s.closure ? s.closure.get(idx)?.[p] ?? restOf(idx, p) : null;
    const ch = planChannel(clip, s, idx, model.names[idx], p, width, dense, closure, restOf(idx, p), errors);
    if (ch) channels.push(ch);
  };
  for (const idx of joints) {
    add(idx, 'translation');
    add(idx, 'rotation');
    if (scaled.has(idx)) add(idx, 'scale');
  }
  for (const idx of morphNodes) add(idx, 'weights');
  return {
    name: clip.name,
    length: clip.length,
    loop: clip.loop,
    n: s.n,
    times: s.times,
    extras: { length: clip.length, loop: clip.loop, fps, ...clip.extras },
    channels,
  };
}

// One channel's keys (rules 5 to 8). dense holds every frame's value, the last a loop's copy of
// its first. Returns null after adding an error.
function planChannel(clip, s, idx, name, p, width, dense, closure, rest, errors) {
  const count = s.n + 1;
  const key = (i) => dense.subarray(i * width, (i + 1) * width);
  if (p === 'rotation') {
    for (let i = 0; i < count; i++) {
      const q = key(i);
      const l = Math.hypot(q[0], q[1], q[2], q[3]);
      for (let k = 0; k < 4; k++) q[k] /= l;
    }
  }
  if (clip.loop && closure) {
    const d = difference(p, closure, key(0));
    if (d > CLOSE[p]) {
      errors.add(`clip "${clip.name}" is a loop but does not close: the ${p} of "${name}" at t = ${num(clip.length)} s is ${withUnit(p, d)} from t = 0 (the limit is ${withUnit(p, CLOSE[p])})`);
      return null;
    }
  }
  if (p === 'rotation') {
    // Key 0 on rest's side of the sphere, then each key on the side of the key before. Engines
    // that blend clips component by component then never blend a rotation with its negative.
    let prev = rest;
    for (let i = 0; i < count; i++) {
      const q = key(i);
      if (q[0] * prev[0] + q[1] * prev[1] + q[2] * prev[2] + q[3] * prev[3] < 0) for (let k = 0; k < 4; k++) q[k] = -q[k];
      prev = q;
    }
    for (let i = 1; i < count; i++) {
      const a = quat.angle(key(i - 1), key(i));
      if (a > MAX_TURN_DEG) {
        errors.add(`clip "${clip.name}": "${name}" turns ${num(a)} degrees between neighbouring keys, frame ${i - 1} (t = ${num(s.times[i - 1])} s) to frame ${i} (t = ${num(s.times[i])} s); the limit is ${MAX_TURN_DEG} degrees`);
        return null;
      }
    }
  }
  const first = Array.from(key(0));
  let same = true;
  for (let i = 1; i < count && same; i++) if (difference(p, key(i), first) > SAME[p]) same = false;
  return { node: idx, name, path: p, width, step: same, keys: same ? Float64Array.from([...first, ...first]) : dense, dense };
}

// ---------------------------------------------------------------------------------------------
// Writing (rules 9 and 10). glTF-Transform copies everything else across as it read it.
// ---------------------------------------------------------------------------------------------

function makeIO() {
  return new NodeIO().setLogger(new Logger(Logger.Verbosity.WARN)).registerExtensions(ALL_EXTENSIONS);
}

// Removes an animation with its channels and samplers, and the accessors nothing else uses.
function removeAnimation(anim) {
  const accessors = new Set();
  for (const s of anim.listSamplers()) {
    if (s.getInput()) accessors.add(s.getInput());
    if (s.getOutput()) accessors.add(s.getOutput());
  }
  for (const c of anim.listChannels()) c.dispose();
  for (const s of anim.listSamplers()) s.dispose();
  anim.dispose();
  for (const a of accessors) if (a.listParents().every((p) => p.propertyType === PropertyType.ROOT)) a.dispose();
}

// One clip as a glTF animation: float32 keys, one time accessor shared by the every-frame
// channels and one by the STEP channels.
function addAnimation(doc, buffer, cp, nodes) {
  const anim = doc.createAnimation(cp.name).setExtras(JSON.parse(JSON.stringify(cp.extras)));
  let everyFrame = null;
  let step = null;
  const timesFor = (isStep) => {
    if (isStep) step ??= doc.createAccessor().setType('SCALAR').setArray(new Float32Array([0, cp.length])).setBuffer(buffer);
    else everyFrame ??= doc.createAccessor().setType('SCALAR').setArray(Float32Array.from(cp.times)).setBuffer(buffer);
    return isStep ? step : everyFrame;
  };
  for (const ch of cp.channels) {
    const type = ch.path === 'weights' ? 'SCALAR' : ch.width === 4 ? 'VEC4' : 'VEC3';
    const output = doc.createAccessor().setType(type).setArray(Float32Array.from(ch.keys)).setBuffer(buffer);
    const sampler = doc.createAnimationSampler().setInput(timesFor(ch.step)).setOutput(output).setInterpolation(ch.step ? 'STEP' : 'LINEAR');
    const channel = doc.createAnimationChannel().setTargetNode(nodes.get(ch.name)).setTargetPath(ch.path).setSampler(sampler);
    anim.addSampler(sampler).addChannel(channel);
  }
  return anim;
}

// Rule 10: removes IN's animations (with --keep or --only, only the ones being written), adds the
// clips, and orders them: animations kept from IN that the module doesn't make first, as they
// were, then the module's clips in its order.
function applyPlan(doc, plan, opts) {
  const root = doc.getRoot();
  const nodes = new Map(root.listNodes().map((n) => [n.getName(), n]));
  const buffer = root.listBuffers()[0] ?? doc.createBuffer();
  const moduleNames = plan.clips.map((c) => c.name);
  const writing = new Set(opts.only ?? moduleNames);
  const keepOthers = opts.keep || !!opts.only;
  const removed = [];
  const keptOther = [];
  const keptModule = new Map();
  for (const anim of root.listAnimations()) {
    const name = anim.getName();
    if (!keepOthers || writing.has(name)) {
      removed.push(name);
      removeAnimation(anim);
    } else if (moduleNames.includes(name)) {
      if (!keptModule.has(name)) keptModule.set(name, []);
      keptModule.get(name).push(anim);
    } else keptOther.push(anim);
  }
  const kept = [...keptOther, ...[...keptModule.values()].flat()].map((a) => a.getName());
  const made = new Map();
  for (const cp of plan.clips) if (writing.has(cp.name)) made.set(cp.name, addAnimation(doc, buffer, cp, nodes));
  const order = [...keptOther];
  for (const name of moduleNames) order.push(...(made.has(name) ? [made.get(name)] : keptModule.get(name) ?? []));
  // A clone goes to the end of the root's list and shares the original's channels and samplers;
  // disposing the original then leaves them with the clone.
  for (const anim of order) {
    anim.clone();
    anim.dispose();
  }
  return { removed, kept, written: [...made.keys()], final: root.listAnimations().map((a) => a.getName()) };
}

async function writeMode(opts) {
  const inBytes = readFileOr(opts.in, 'IN');
  const inG = readGlb(inBytes, path.basename(opts.in));
  refuseWebCopy(inG);
  checkSelfContained(inG);
  await MeshoptDecoder.ready;
  const model = modelFrom(inG);
  const extra = opts.rig ? readJson(opts.rig) : null;
  const spec = await loadSpec(opts.clips, model, extra);
  if (opts.only) {
    const names = spec.clips.map((c) => c.name);
    const unknown = opts.only.filter((n) => !names.includes(n));
    if (unknown.length) throw new RuleError(unknown.map((n) => `--only names "${n}", which is not a clip in ${spec.file} (its clips are ${names.join(', ')})`));
  }
  const plan = buildPlan(model, spec, opts.fps);
  const outDir = path.dirname(path.resolve(opts.out));
  if (!fs.existsSync(outDir)) throw new UsageError(`OUT: no folder ${outDir}`);

  const io = makeIO();
  const doc = await io.readBinary(new Uint8Array(inBytes.buffer, inBytes.byteOffset, inBytes.byteLength));
  const applied = applyPlan(doc, plan, opts);
  const { bytes: outBytes, restored } = restoreDropped(await io.writeBinary(doc), inG);
  // Written beside OUT, read back from disk and checked; only a pass replaces OUT.
  const tmp = `${opts.out}.tmp-write`;
  fs.writeFileSync(tmp, outBytes);
  let result;
  try {
    result = verify(inG, readGlb(fs.readFileSync(tmp), path.basename(opts.out)), plan, applied, opts);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  if (result.pass) fs.renameSync(tmp, opts.out);
  else fs.rmSync(tmp, { force: true });
  if (restored.length) result.notes.unshift(`put back IN's exact values that glTF-Transform leaves out or rewrites: ${restored.join(', ')}`);
  result.files = { in: opts.in, clips: opts.clips, out: opts.out };
  return result;
}

// ---------------------------------------------------------------------------------------------
// Reading clips back: every channel against fn at every frame
// ---------------------------------------------------------------------------------------------

// A file's animations as this reader sees them: per channel the node's name, the path, the
// interpolation and the time and key accessors.
function readAnimations(g) {
  const nodes = g.json.nodes ?? [];
  return (g.json.animations ?? []).map((a, index) => ({
    index,
    name: a.name ?? '',
    def: a,
    extras: extrasOf(a),
    channels: (a.channels ?? []).map((c, i) => {
      const s = a.samplers?.[c.sampler];
      if (!s) throw new RuleError(`${g.label}: animation ${index} ("${a.name ?? ''}") channel ${i} uses sampler ${c.sampler}, which does not exist`);
      const node = c.target?.node;
      return { node, nodeName: node === undefined ? undefined : nodes[node]?.name, path: c.target?.path, interp: s.interpolation ?? 'LINEAR', input: s.input, output: s.output };
    }),
  }));
}

// The channel's value at time t: a key within tol of t is taken as it is; otherwise STEP holds the
// key before and LINEAR blends the two keys around t (rotations along the short arc).
function evalAt(times, values, width, interp, t, tol, rotation) {
  const last = times.length - 1;
  const key = (k) => Array.from(values.subarray(k * width, (k + 1) * width));
  if (t <= times[0] + tol) return key(0);
  if (t >= times[last] - tol) return key(last);
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  if (t - times[lo] <= tol) return key(lo);
  if (times[hi] - t <= tol) return key(hi);
  if (interp === 'STEP') return key(lo);
  const u = (t - times[lo]) / (times[hi] - times[lo]);
  const a = key(lo);
  const b = key(hi);
  if (rotation) return quat.slerp(a, b, u);
  return a.map((x, k) => x + (b[k] - x) * u);
}

const maxAbs = (v) => v.reduce((m, x) => Math.max(m, Math.abs(x)), 0);

// One channel read back against its plan. out collects misses, notes, the worst difference per
// path and (web) the rotation keys whose sign meshopt dropped.
function checkChannel(g, rc, pc, cp, tol, web, out) {
  const where = `clip "${cp.name}": the ${pc.path} of "${pc.name}"`;
  const soft = (line) => (web ? out.notes : out.misses).push(line);
  let input;
  let output;
  try {
    input = readAccessor(g, rc.input);
    output = readAccessor(g, rc.output);
  } catch (e) {
    out.misses.push(`${where}: ${e.message}`);
    return;
  }
  if (input.componentType !== 5126 || input.def.type !== 'SCALAR') {
    out.misses.push(`${where}: its times are ${input.def.type} of component type ${input.componentType}; glTF times are float SCALAR`);
    return;
  }
  const type = pc.path === 'weights' ? 'SCALAR' : pc.width === 4 ? 'VEC4' : 'VEC3';
  if (output.def.type !== type) {
    out.misses.push(`${where}: its keys are ${output.def.type}, not ${type}`);
    return;
  }
  if (!web && output.componentType !== 5126) out.misses.push(`${where}: its keys are stored as component type ${output.componentType}, not float32`);
  if (rc.interp !== 'LINEAR' && rc.interp !== 'STEP') {
    out.misses.push(`${where} is ${rc.interp}; the writer writes LINEAR and STEP only`);
    return;
  }
  const keys = input.count;
  const width = pc.width;
  if (keys < 1 || output.count * output.width !== keys * width) {
    out.misses.push(`${where}: ${plural(keys, 'time')} but ${num((output.count * output.width) / width)} keys of ${width} numbers`);
    return;
  }
  const times = input.values;
  for (let k = 1; k < keys; k++) {
    if (!(times[k] > times[k - 1])) {
      out.misses.push(`${where}: its times do not rise at key ${k} (${num(times[k - 1])} s, then ${num(times[k])} s)`);
      return;
    }
  }
  // The shape the plan asked for. The web copy may be packed differently, so there it is a note.
  const wantKeys = pc.step ? 2 : cp.n + 1;
  if (rc.interp !== (pc.step ? 'STEP' : 'LINEAR')) soft(`${where} is ${rc.interp}; the plan says ${pc.step ? 'STEP' : 'LINEAR'}`);
  if (keys !== wantKeys) soft(`${where} has ${plural(keys, 'key')}; the plan says ${wantKeys}`);
  else {
    const want = pc.step ? [0, cp.length] : cp.times;
    for (let k = 0; k < keys; k++) {
      if (Math.abs(times[k] - want[k]) > tol.time + Math.abs(want[k]) * 1.2e-7) {
        soft(`${where}: key ${k} is at ${num(times[k])} s; the plan says ${num(want[k])} s`);
        break;
      }
    }
  }
  const values = realValues(output);
  if (pc.path === 'rotation') {
    let flips = 0;
    for (let k = 0; k < keys; k++) {
      const l = Math.hypot(values[4 * k], values[4 * k + 1], values[4 * k + 2], values[4 * k + 3]);
      if (!(Math.abs(l - 1) <= tol.unit)) {
        out.misses.push(`${where}: key ${k} has length ${num(l)}; a rotation has length 1 (within ${num(tol.unit)})`);
        return;
      }
      if (k > 0 && dot4(values, 4 * (k - 1), values, 4 * k) < 0) {
        if (!web && !flips) out.misses.push(`${where}: key ${k} sits on the other side of the sphere from key ${k - 1} (their dot is below 0)`);
        flips++;
      }
    }
    if (web) out.flips += flips;
  }
  // Every frame: the value the file gives against the value fn gave.
  const limitOf = (want) => tol[pc.path] + (pc.path === 'rotation' ? 0 : maxAbs(want) * 1.2e-7);
  let bad = 0;
  let first = null;
  for (let i = 0; i <= cp.n; i++) {
    const t = cp.times[i];
    const want = pc.dense.subarray(i * width, (i + 1) * width);
    const got = evalAt(times, values, width, rc.interp, t, tol.time + t * 1.2e-7, pc.path === 'rotation');
    const d = difference(pc.path, got, want);
    const w = out.worst[pc.path];
    if (!w || d > w.value || Number.isNaN(d)) out.worst[pc.path] = { value: d, clip: cp.name, node: pc.name, frame: i };
    if (!(d <= limitOf(want))) {
      bad++;
      first ??= { i, t, d };
    }
  }
  if (bad) {
    const unit = pc.step ? 'frame' : 'key';
    out.misses.push(`${where}: ${bad} of ${cp.n + 1} ${unit}s differ from fn; the first is ${unit} ${first.i} (t = ${num(first.t)} s), ${withUnit(pc.path, first.d)} off (the limit is ${withUnit(pc.path, tol[pc.path])})`);
  }
}

// One animation read back against a clip's plan: its extras, its channels and their keys.
function checkClip(g, anim, cp, tol, web) {
  const out = { misses: [], notes: [], worst: {}, flips: 0 };
  const extras = anim.extras ?? {};
  if (!deepEqual(extras, cp.extras)) out.misses.push(`clip "${cp.name}": its extras are not the plan's (${firstDifference(extras, cp.extras)})`);
  const keyOf = (name, p) => JSON.stringify([name, p]);
  const byKey = new Map();
  for (const rc of anim.channels) {
    const k = keyOf(rc.nodeName, rc.path);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(rc);
  }
  const planned = new Set(cp.channels.map((pc) => keyOf(pc.name, pc.path)));
  for (const [k, list] of byKey) {
    const [node, p] = JSON.parse(k);
    if (!planned.has(k)) out.misses.push(`clip "${cp.name}" has a ${p} channel on "${node ?? `node ${list[0].node}`}" that the plan does not make`);
    else if (list.length > 1) out.misses.push(`clip "${cp.name}" has ${list.length} ${p} channels on "${node}"; it should have one`);
  }
  for (const pc of cp.channels) {
    const list = byKey.get(keyOf(pc.name, pc.path));
    if (!list) out.misses.push(`clip "${cp.name}" has no ${pc.path} channel on "${pc.name}"`);
    else checkChannel(g, list[0], pc, cp, tol, web, out);
  }
  const readOrder = [...new Set(anim.channels.map((rc) => keyOf(rc.nodeName, rc.path)).filter((k) => planned.has(k)))];
  const planOrder = cp.channels.map((pc) => keyOf(pc.name, pc.path)).filter((k) => byKey.has(k));
  if (!deepEqual(readOrder, planOrder)) out.notes.push(`clip "${cp.name}": its channels are in another order than the plan's (the order does not change how it plays)`);
  // Rule 9: one every-frame time accessor and one STEP time accessor.
  const inputs = { LINEAR: new Set(), STEP: new Set() };
  for (const rc of anim.channels) inputs[rc.interp === 'STEP' ? 'STEP' : 'LINEAR'].add(rc.input);
  for (const [interp, set] of Object.entries(inputs)) {
    if (set.size > 1) {
      const line = `clip "${cp.name}" uses ${set.size} ${interp === 'STEP' ? 'STEP' : 'every-frame'} time accessors; the writer shares one`;
      (web ? out.notes : out.misses).push(line);
    }
  }
  if (out.flips) {
    out.notes.push(`clip "${cp.name}": ${plural(out.flips, 'rotation key')} sit on the other side of the sphere from the key before (meshopt's quaternion filter drops the sign; PlayCanvas chains the signs again when it loads a clip)`);
  }
  const accessors = new Set(anim.channels.flatMap((rc) => [rc.input, rc.output]));
  const bytes = [...accessors].reduce((sum, i) => sum + (g.json.accessors?.[i] ? accessorBytes(g.json.accessors[i]) : 0), 0);
  out.stats = {
    name: cp.name,
    length: cp.length,
    loop: cp.loop,
    frames: cp.n,
    keys: cp.n + 1,
    channels: anim.channels.length,
    step: anim.channels.filter((rc) => rc.interp === 'STEP').length,
    bytes,
  };
  return out;
}

// Two accessors by value: type, component type, normalised, count and every number (NaN equal to
// NaN). Returns '' when they are the same, otherwise what differs.
function accessorDifference(gA, ia, gB, ib) {
  if (ia === undefined || ib === undefined) return ia === ib ? '' : `accessor ${ia} -> ${ib}`;
  const a = readAccessor(gA, ia);
  const b = readAccessor(gB, ib);
  for (const k of ['componentType', 'width', 'count', 'normalized']) if (a[k] !== b[k]) return `${k} ${a[k]} -> ${b[k]}`;
  if (a.def.type !== b.def.type) return `type ${a.def.type} -> ${b.def.type}`;
  for (let i = 0; i < a.values.length; i++) {
    const x = a.values[i];
    const y = b.values[i];
    if (x !== y && !(Number.isNaN(x) && Number.isNaN(y))) return `value ${i} (element ${Math.floor(i / a.width)}): ${x} -> ${y}`;
  }
  return '';
}

// Two animations channel by channel: the same nodes, paths and interpolation, and the same times
// and keys to the bit. For animations kept from IN.
function compareAnimation(gA, a, gB, b) {
  const misses = [];
  const where = `animation "${a.name}"`;
  const ea = a.extras ?? {};
  const eb = b.extras ?? {};
  if (!deepEqual(ea, eb)) misses.push(`${where}: its extras changed (${firstDifference(ea, eb)})`);
  if (a.channels.length !== b.channels.length) {
    misses.push(`${where} had ${plural(a.channels.length, 'channel')} and now has ${b.channels.length}`);
    return misses;
  }
  a.channels.forEach((ca, i) => {
    const cb = b.channels[i];
    const label = `${where}, channel ${i} (${ca.path} of "${ca.nodeName}")`;
    for (const k of ['nodeName', 'path', 'interp']) if (ca[k] !== cb[k]) misses.push(`${label}: ${k} ${JSON.stringify(ca[k])} -> ${JSON.stringify(cb[k])}`);
    for (const k of ['input', 'output']) {
      const d = accessorDifference(gA, ca[k], gB, cb[k]);
      if (d) misses.push(`${label}: its ${k === 'input' ? 'times' : 'keys'} changed (${d})`);
    }
  });
  return misses;
}

function mergeWorst(into, from) {
  for (const [p, w] of Object.entries(from)) if (!into[p] || w.value > into[p].value || Number.isNaN(w.value)) into[p] = w;
}

// The write's read-back: OUT against IN (rule 11), the animation list (rule 10), each written clip
// against its plan, and each animation kept from IN against IN's.
function verify(inG, outG, plan, applied, opts) {
  const misses = [];
  const notes = [];
  const cmp = compareModels(inG, outG);
  misses.push(...cmp.misses);
  notes.push(...cmp.notes);
  const outAnims = readAnimations(outG);
  const names = outAnims.map((a) => a.name);
  if (!deepEqual(names, applied.final)) misses.push(`OUT's animations are [${names.join(', ')}], not [${applied.final.join(', ')}]`);
  const written = new Set(applied.written);
  const clips = [];
  const worst = {};
  for (const cp of plan.clips) {
    const found = outAnims.filter((a) => a.name === cp.name);
    if (written.has(cp.name)) {
      if (found.length !== 1) {
        misses.push(`OUT has ${plural(found.length, 'animation')} named "${cp.name}"; it should have one`);
        continue;
      }
      const r = checkClip(outG, found[0], cp, TOLERANCE.plain, false);
      misses.push(...r.misses);
      notes.push(...r.notes);
      mergeWorst(worst, r.worst);
      clips.push({ ...r.stats, written: true });
    } else {
      for (const a of found) {
        const r = checkClip(outG, a, cp, TOLERANCE.plain, false);
        if (r.misses.length) notes.push(`clip "${cp.name}" was kept from IN (--only) and does not match the module (${plural(r.misses.length, 'miss', 'misses')}); write it too to bring it up to date`);
      }
    }
  }
  // Animations kept from IN: the i-th of a name in OUT against the i-th of that name in IN.
  const inAnims = readAnimations(inG);
  for (const name of new Set(applied.kept)) {
    const ins = inAnims.filter((a) => a.name === name);
    const outs = outAnims.filter((a) => a.name === name);
    if (ins.length !== outs.length) {
      misses.push(`IN has ${plural(ins.length, 'animation')} named "${name}" and OUT has ${outs.length}; they should have been kept as they were`);
      continue;
    }
    ins.forEach((a, i) => misses.push(...compareAnimation(inG, a, outG, outs[i])));
  }
  return {
    mode: 'write',
    pass: misses.length === 0,
    fps: plan.fps,
    clips,
    fileBytes: outG.bytes,
    scaleJoints: plan.scaled.map((i) => plan.model.names[i]),
    morphNodes: plan.morphNodes.map((i) => plan.model.names[i]),
    animations: { removed: applied.removed, kept: applied.kept, final: names },
    readBack: cmp.facts,
    worst,
    notes,
    misses,
  };
}

// ---------------------------------------------------------------------------------------------
// Rule 11: everything but the animations, compared by value
// ---------------------------------------------------------------------------------------------

const DEFAULT_TRS = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };

// A GLB from its JSON and binary chunk (the JSON padded with spaces, the binary with zeros).
function glbBytes(json, bin) {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = Math.ceil(text.byteLength / 4) * 4;
  const binLength = bin ? Math.ceil(bin.byteLength / 4) * 4 : 0;
  const total = 20 + jsonLength + (bin ? 8 + binLength : 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, GLB_MAGIC, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLength, true);
  dv.setUint32(16, CHUNK_JSON, true);
  out.set(text, 20);
  out.fill(0x20, 20 + text.byteLength, 20 + jsonLength);
  if (bin) {
    const at = 20 + jsonLength;
    dv.setUint32(at, binLength, true);
    dv.setUint32(at + 4, CHUNK_BIN, true);
    out.set(bin, at + 8);
  }
  return out;
}

// glTF-Transform leaves out a node translation, rotation or scale, and a material's base colour
// or emissive factor, when it is within 1e-5 of the default, and turns a node matrix into
// translation, rotation and scale. Puts IN's exact values back, so rule 11 holds to the bit.
function restoreDropped(bytes, inG) {
  const g = readGlb(bytes, 'OUT');
  const restored = [];
  (inG.json.nodes ?? []).forEach((a, i) => {
    const b = g.json.nodes?.[i];
    if (!b) return;
    if (a.matrix) {
      if (deepEqual(b.matrix, a.matrix)) return;
      for (const k of ['translation', 'rotation', 'scale']) delete b[k];
      b.matrix = a.matrix.slice();
      restored.push(`the matrix of "${a.name}"`);
      return;
    }
    for (const k of ['translation', 'rotation', 'scale']) {
      if (a[k] !== undefined && b[k] === undefined && !deepEqual(a[k], DEFAULT_TRS[k])) {
        b[k] = a[k].slice();
        restored.push(`the ${k} of "${a.name}"`);
      }
    }
  });
  (inG.json.materials ?? []).forEach((a, i) => {
    const b = g.json.materials?.[i];
    if (!b) return;
    const base = a.pbrMetallicRoughness?.baseColorFactor;
    if (base && !deepEqual(base, [1, 1, 1, 1]) && b.pbrMetallicRoughness?.baseColorFactor === undefined) {
      b.pbrMetallicRoughness ??= {};
      b.pbrMetallicRoughness.baseColorFactor = base.slice();
      restored.push(`the base colour factor of material ${i}`);
    }
    if (a.emissiveFactor && !deepEqual(a.emissiveFactor, [0, 0, 0]) && b.emissiveFactor === undefined) {
      b.emissiveFactor = a.emissiveFactor.slice();
      restored.push(`the emissive factor of material ${i}`);
    }
  });
  return { bytes: restored.length ? glbBytes(g.json, g.bin) : bytes, restored };
}

// Material values glTF leaves out when they are the default; dropped on both sides before the
// compare, wherever they sit in the material (the core and the KHR_materials extensions).
const MATERIAL_DEFAULTS = {
  alphaMode: ['OPAQUE'], doubleSided: [false], emissiveFactor: [[0, 0, 0]], baseColorFactor: [[1, 1, 1, 1]],
  metallicFactor: [1], roughnessFactor: [1], texCoord: [0], scale: [1, [1, 1]], strength: [1], offset: [[0, 0]],
  rotation: [0], emissiveStrength: [1], ior: [1.5], specularFactor: [1], specularColorFactor: [[1, 1, 1]],
  transmissionFactor: [0], clearcoatFactor: [0], clearcoatRoughnessFactor: [0], sheenColorFactor: [[0, 0, 0]],
  sheenRoughnessFactor: [0], thicknessFactor: [0], attenuationColor: [[1, 1, 1]], iridescenceFactor: [0],
  iridescenceIor: [1.3], iridescenceThicknessMinimum: [100], iridescenceThicknessMaximum: [400],
  anisotropyStrength: [0], anisotropyRotation: [0], dispersion: [0], diffuseTransmissionFactor: [0],
  diffuseTransmissionColorFactor: [[1, 1, 1]],
};

// A texture as what it shows: its images' hashes, its sampler (glTF's defaults filled in) and its
// extensions. glTF-Transform rebuilds the texture and sampler lists, so indices don't compare.
function textureCanon(g, index) {
  const t = g.json.textures?.[index];
  if (!t) return { missing: index };
  const image = (i) => {
    const info = imageInfo(g, i);
    return { sha256: info.sha256, mimeType: info.mimeType };
  };
  const extensions = {};
  for (const [name, e] of Object.entries(t.extensions ?? {})) {
    extensions[name] = e && typeof e.source === 'number' ? { ...tidy(e), source: image(e.source) } : tidy(e);
  }
  const s = t.sampler === undefined ? {} : g.json.samplers?.[t.sampler] ?? {};
  return tidy({
    source: t.source === undefined ? undefined : image(t.source),
    extensions,
    sampler: { magFilter: s.magFilter, minFilter: s.minFilter, wrapS: s.wrapS ?? 10497, wrapT: s.wrapT ?? 10497 },
  });
}

function materialCanon(g, def) {
  const mask = def.alphaMode === 'MASK';
  const walk = (x, parentKey) => {
    if (Array.isArray(x)) return x.map((v) => walk(v));
    if (!x || typeof x !== 'object') return x;
    const out = {};
    for (const k of Object.keys(x).sort()) {
      const v = x[k];
      if (v === undefined || (k === 'name' && v === '')) continue;
      if (MATERIAL_DEFAULTS[k]?.some((d) => deepEqual(v, d))) continue;
      if (k === 'alphaCutoff' && (!mask || v === 0.5) && parentKey === undefined) continue;
      if (k === 'index' && typeof v === 'number' && /Texture$/.test(parentKey ?? '')) {
        out.texture = textureCanon(g, v);
        continue;
      }
      const w = walk(v, k);
      if (w && typeof w === 'object' && !Array.isArray(w) && Object.keys(w).length === 0) continue;
      out[k] = w;
    }
    return out;
  };
  return walk(def);
}

// KHR_lights_punctual's lights with their defaults left out.
function rootExtensionsCanon(json) {
  const ext = tidy(json.extensions ?? {});
  const lights = ext.KHR_lights_punctual?.lights;
  if (lights) {
    ext.KHR_lights_punctual.lights = lights.map((l) => {
      const c = { ...l };
      if (c.intensity === 1) delete c.intensity;
      if (deepEqual(c.color, [1, 1, 1])) delete c.color;
      if (c.spot) {
        c.spot = { ...c.spot };
        if (c.spot.innerConeAngle === 0) delete c.spot.innerConeAngle;
        if (Math.abs((c.spot.outerConeAngle ?? Math.PI / 4) - Math.PI / 4) < 1e-12) delete c.spot.outerConeAngle;
      }
      return c;
    });
  }
  return ext;
}

// OUT against IN by value: nodes, meshes and primitives, morph targets, skins, materials, images,
// scenes, cameras and the root's extras and extensions. Animations are checked elsewhere.
function compareModels(A, B) {
  const misses = collector();
  const notes = [];
  const ja = A.json;
  const jb = B.json;
  const facts = {};
  for (const k of ['nodes', 'meshes', 'skins', 'materials', 'images', 'scenes', 'cameras']) {
    const na = ja[k]?.length ?? 0;
    const nb = jb[k]?.length ?? 0;
    if (na !== nb) misses.add(`${k}: IN has ${na} and OUT has ${nb}`);
  }
  if (misses.size) return { misses: misses.list(), notes, facts };
  const nameA = (i) => ja.nodes?.[i]?.name;
  const nameB = (i) => jb.nodes?.[i]?.name;
  const same = (label, a, b) => {
    if (!deepEqual(a, b)) misses.add(`${label}: ${firstDifference(a, b)}`);
  };

  // Nodes, in order.
  (ja.nodes ?? []).forEach((na, i) => {
    const nb = jb.nodes[i];
    const label = `node ${i} "${na.name}"`;
    if (na.name !== nb.name) misses.add(`${label} is now named "${nb.name}"`);
    same(`${label} children`, (na.children ?? []).map(nameA), (nb.children ?? []).map(nameB));
    if (na.matrix || nb.matrix) same(`${label} matrix`, na.matrix, nb.matrix);
    else for (const k of ['translation', 'rotation', 'scale']) same(`${label} ${k}`, na[k] ?? DEFAULT_TRS[k], nb[k] ?? DEFAULT_TRS[k]);
    for (const k of ['mesh', 'skin', 'camera']) if (na[k] !== nb[k]) misses.add(`${label} ${k}: ${na[k]} -> ${nb[k]}`);
    same(`${label} weights`, na.weights ?? [], nb.weights ?? []);
    same(`${label} extras`, extrasOf(na), extrasOf(nb));
    const ea = tidy(na.extensions ?? {});
    const eb = tidy(nb.extensions ?? {});
    same(`${label} extensions`, Object.keys(ea), Object.keys(eb));
    for (const name of Object.keys(ea)) {
      if (!eb[name]) continue;
      if (name === 'EXT_mesh_gpu_instancing') {
        const aa = ea[name].attributes ?? {};
        const ab = eb[name].attributes ?? {};
        same(`${label} ${name} attributes`, Object.keys(aa).sort(), Object.keys(ab).sort());
        for (const k of Object.keys(aa)) {
          const d = ab[k] === undefined ? '' : accessorDifference(A, aa[k], B, ab[k]);
          if (d) misses.add(`${label} ${name} ${k}: ${d}`);
        }
      } else same(`${label} ${name}`, ea[name], eb[name]);
    }
  });

  // Meshes, their primitives and morph targets, by value.
  (ja.meshes ?? []).forEach((ma, i) => {
    const mb = jb.meshes[i];
    const label = `mesh ${i} "${ma.name ?? ''}"`;
    if ((ma.name ?? '') !== (mb.name ?? '')) misses.add(`${label} is now named "${mb.name ?? ''}"`);
    same(`${label} weights`, ma.weights ?? [], mb.weights ?? []);
    const xa = { ...(extrasOf(ma) ?? {}) };
    const xb = { ...(extrasOf(mb) ?? {}) };
    const targets = ma.primitives?.[0]?.targets?.length ?? 0;
    if (xa.targetNames === undefined && deepEqual(xb.targetNames, Array.from({ length: targets }, (_, k) => String(k)))) {
      delete xb.targetNames;
      notes.push(`${label}: OUT names its morph targets ${JSON.stringify(Array.from({ length: targets }, (_, k) => String(k)))} (IN had no targetNames; glTF-Transform always writes them)`);
    }
    same(`${label} extras`, isEmptyObject(xa) ? undefined : xa, isEmptyObject(xb) ? undefined : xb);
    same(`${label} extensions`, tidy(ma.extensions ?? {}), tidy(mb.extensions ?? {}));
    const pa = ma.primitives ?? [];
    const pb = mb.primitives ?? [];
    if (pa.length !== pb.length) {
      misses.add(`${label} had ${plural(pa.length, 'primitive')} and now has ${pb.length}`);
      return;
    }
    pa.forEach((a, p) => {
      const b = pb[p];
      const where = `${label} primitive ${p}`;
      if ((a.mode ?? 4) !== (b.mode ?? 4)) misses.add(`${where} mode: ${a.mode ?? 4} -> ${b.mode ?? 4}`);
      if (a.material !== b.material) misses.add(`${where} material: ${a.material} -> ${b.material}`);
      const attrs = (x, y, at) => {
        same(`${at} attributes`, Object.keys(x ?? {}).sort(), Object.keys(y ?? {}).sort());
        for (const k of Object.keys(x ?? {})) {
          if (y?.[k] === undefined) continue;
          const d = accessorDifference(A, x[k], B, y[k]);
          if (d) misses.add(`${at} ${k}: ${d}`);
        }
      };
      attrs(a.attributes, b.attributes, where);
      const di = accessorDifference(A, a.indices, B, b.indices);
      if (di) misses.add(`${where} indices: ${di}`);
      const ta = a.targets ?? [];
      const tb = b.targets ?? [];
      if (ta.length !== tb.length) misses.add(`${where} had ${plural(ta.length, 'morph target')} and now has ${tb.length}`);
      else ta.forEach((t, k) => attrs(t, tb[k], `${where} morph target ${k}`));
      same(`${where} extras`, extrasOf(a), extrasOf(b));
      same(`${where} extensions`, tidy(a.extensions ?? {}), tidy(b.extensions ?? {}));
    });
  });

  // Skins: joints, skeleton and inverse bind matrices to the bit.
  (ja.skins ?? []).forEach((sa, i) => {
    const sb = jb.skins[i];
    const label = `skin ${i} "${sa.name ?? ''}"`;
    same(`${label} joints`, (sa.joints ?? []).map(nameA), (sb.joints ?? []).map(nameB));
    same(`${label} joint indices`, sa.joints ?? [], sb.joints ?? []);
    if (sa.skeleton !== sb.skeleton) misses.add(`${label} skeleton: ${sa.skeleton} -> ${sb.skeleton}`);
    if ((sa.name ?? '') !== (sb.name ?? '')) misses.add(`${label} is now named "${sb.name ?? ''}"`);
    same(`${label} extras`, extrasOf(sa), extrasOf(sb));
    if ((sa.inverseBindMatrices === undefined) !== (sb.inverseBindMatrices === undefined)) {
      misses.add(`${label} inverse bind matrices: ${sa.inverseBindMatrices === undefined ? 'none' : 'some'} -> ${sb.inverseBindMatrices === undefined ? 'none' : 'some'}`);
    } else if (sa.inverseBindMatrices !== undefined) {
      const a = readAccessor(A, sa.inverseBindMatrices);
      const b = readAccessor(B, sb.inverseBindMatrices);
      if (a.componentType !== 5126 || b.componentType !== 5126 || a.values.length !== b.values.length) {
        misses.add(`${label} inverse bind matrices: ${a.count} of type ${a.componentType} -> ${b.count} of type ${b.componentType}`);
      } else {
        const ua = new Uint32Array(a.values.buffer, a.values.byteOffset, a.values.length);
        const ub = new Uint32Array(b.values.buffer, b.values.byteOffset, b.values.length);
        const k = ua.findIndex((x, j) => x !== ub[j]);
        if (k >= 0) misses.add(`${label} inverse bind matrix ${Math.floor(k / 16)} (joint "${nameA(sa.joints?.[Math.floor(k / 16)])}"), number ${k % 16}: ${a.values[k]} -> ${b.values[k]}`);
      }
    }
  });

  // Materials through their textures' content; images by their bytes.
  (ja.materials ?? []).forEach((ma, i) => same(`material ${i} "${ma.name ?? ''}"`, materialCanon(A, ma), materialCanon(B, jb.materials[i])));
  (ja.images ?? []).forEach((ia, i) => {
    const a = imageInfo(A, i);
    const b = imageInfo(B, i);
    const label = `image ${i} "${ia.name ?? ''}"`;
    if (a.sha256 !== b.sha256) misses.add(`${label}: its bytes changed (${a.bytes} bytes, sha256 ${a.sha256.slice(0, 12)} -> ${b.bytes} bytes, ${b.sha256.slice(0, 12)})`);
    if (a.name !== b.name) misses.add(`${label} is now named "${b.name ?? ''}"`);
    if (a.mimeType !== undefined && a.mimeType !== b.mimeType) misses.add(`${label} mimeType: ${a.mimeType} -> ${b.mimeType}`);
    same(`${label} extras`, extrasOf(ia), extrasOf(jb.images[i]));
  });

  // Scenes, cameras and the root.
  if (ja.scene !== jb.scene) misses.add(`the default scene: ${ja.scene} -> ${jb.scene}`);
  (ja.scenes ?? []).forEach((sa, i) => {
    const sb = jb.scenes[i];
    const label = `scene ${i} "${sa.name ?? ''}"`;
    same(`${label} nodes`, (sa.nodes ?? []).map(nameA), (sb.nodes ?? []).map(nameB));
    same(label, tidy({ ...sa, nodes: undefined }), tidy({ ...sb, nodes: undefined }));
  });
  (ja.cameras ?? []).forEach((ca, i) => same(`camera ${i}`, tidy(ca), tidy(jb.cameras[i])));
  same('the root extras', extrasOf(ja), extrasOf(jb));
  same('the root extensions', rootExtensionsCanon(ja), rootExtensionsCanon(jb));
  const used = (j) => [...new Set(j.extensionsUsed ?? [])].sort();
  const required = (j) => [...new Set(j.extensionsRequired ?? [])].sort();
  for (const e of used(jb)) if (!used(ja).includes(e)) misses.add(`OUT uses ${e}, which IN does not`);
  for (const e of used(ja)) if (!used(jb).includes(e)) notes.push(`OUT no longer lists ${e} in extensionsUsed (nothing in it uses ${e} any more)`);
  for (const e of required(jb)) if (!required(ja).includes(e)) misses.add(`OUT requires ${e}, which IN does not`);

  // What glTF-Transform rebuilt: noted, not missed.
  for (const k of ['textures', 'samplers']) {
    const na = ja[k]?.length ?? 0;
    const nb = jb[k]?.length ?? 0;
    if (na !== nb) notes.push(`OUT has ${plural(nb, k.slice(0, -1))} where IN had ${na} (glTF-Transform rebuilds textures and samplers; every material still shows the same images with the same samplers)`);
  }
  if ((ja.asset?.generator ?? '') !== (jb.asset?.generator ?? '')) notes.push(`asset.generator: "${ja.asset?.generator ?? ''}" -> "${jb.asset?.generator ?? ''}"`);
  same('asset.copyright', ja.asset?.copyright, jb.asset?.copyright);
  same('asset.extras', extrasOf(ja.asset), extrasOf(jb.asset));
  const sparse = (j) => (j.accessors ?? []).filter((a) => a.sparse).length;
  facts.accessors = { in: ja.accessors?.length ?? 0, out: jb.accessors?.length ?? 0 };
  facts.sparseAccessors = { in: sparse(ja), out: sparse(jb) };
  facts.bufferViews = { in: ja.bufferViews?.length ?? 0, out: jb.bufferViews?.length ?? 0 };
  facts.textures = { in: ja.textures?.length ?? 0, out: jb.textures?.length ?? 0 };
  facts.samplers = { in: ja.samplers?.length ?? 0, out: jb.samplers?.length ?? 0 };
  facts.nodes = ja.nodes?.length ?? 0;
  return { misses: misses.list(), notes, facts };
}

// ---------------------------------------------------------------------------------------------
// --check: a file's clips against the module, key by key
// ---------------------------------------------------------------------------------------------

async function checkMode(opts) {
  const g = readGlb(readFileOr(opts.file, 'FILE'), path.basename(opts.file));
  checkSelfContained(g);
  await MeshoptDecoder.ready;
  const model = modelFrom(g);
  const extra = opts.rig ? readJson(opts.rig) : null;
  const spec = await loadSpec(opts.clips, model, extra);
  const plan = buildPlan(model, spec, opts.fps);
  const tol = TOLERANCE[opts.tolerance];
  const web = opts.tolerance === 'web';
  const anims = readAnimations(g);
  const misses = [];
  const notes = [];
  const clips = [];
  const worst = {};
  const moduleNames = plan.clips.map((c) => c.name);
  for (const cp of plan.clips) {
    const found = anims.filter((a) => a.name === cp.name);
    if (found.length === 0) {
      misses.push(`${g.label} has no animation named "${cp.name}"`);
      continue;
    }
    if (found.length > 1) misses.push(`${g.label} has ${found.length} animations named "${cp.name}"; it should have one`);
    const r = checkClip(g, found[0], cp, tol, web);
    misses.push(...r.misses);
    notes.push(...r.notes);
    mergeWorst(worst, r.worst);
    clips.push(r.stats);
  }
  const order = [...new Set(anims.map((a) => a.name).filter((n) => moduleNames.includes(n)))];
  const want = moduleNames.filter((n) => order.includes(n));
  if (!deepEqual(order, want)) misses.push(`${g.label} has the clips in the order [${order.join(', ')}]; the module's order is [${want.join(', ')}]`);
  const others = anims.map((a) => a.name).filter((n) => !moduleNames.includes(n));
  if (others.length) notes.push(`${g.label} also has animations the module does not make: ${others.join(', ')}`);
  return {
    mode: 'check',
    pass: misses.length === 0,
    fps: plan.fps,
    tolerance: opts.tolerance,
    clips,
    fileBytes: g.bytes,
    scaleJoints: plan.scaled.map((i) => model.names[i]),
    morphNodes: plan.morphNodes.map((i) => model.names[i]),
    animations: { final: anims.map((a) => a.name) },
    worst,
    notes,
    misses,
    files: { file: opts.file, clips: opts.clips },
  };
}

// ---------------------------------------------------------------------------------------------
// Output, the command line and main
// ---------------------------------------------------------------------------------------------

function totalsOf(clips) {
  return {
    clips: clips.length,
    channels: clips.reduce((s, c) => s + c.channels, 0),
    step: clips.reduce((s, c) => s + c.step, 0),
    bytes: clips.reduce((s, c) => s + c.bytes, 0),
  };
}

function headerLine(opts) {
  if (opts.mode === 'check') return `write_clips --check: ${opts.file} against ${opts.clips} at ${opts.fps} fps (tolerance ${opts.tolerance})`;
  const extra = [opts.only ? `only ${opts.only.join(', ')}` : '', opts.keep ? 'keep' : ''].filter(Boolean).join(', ');
  return `write_clips: ${opts.in} + ${opts.clips} -> ${opts.out} at ${opts.fps} fps${extra ? ` (${extra})` : ''}`;
}

function printResult(r) {
  const rows = r.clips.map((c) => [
    c.name,
    `${c.frames} frames (${c.keys} keys)`,
    `${plural(c.channels, 'channel')} (${c.step} STEP)`,
    `${num(c.length)} s${c.loop ? ' loop' : ''}`,
    `${commas(c.bytes)} bytes`,
  ]);
  const widths = rows.reduce((w, row) => row.map((cell, k) => Math.max(w[k] ?? 0, cell.length)), []);
  for (const row of rows) console.log(`  ${row.map((cell, k) => (k === row.length - 1 ? cell : cell.padEnd(widths[k]))).join('  ')}`);
  const t = totalsOf(r.clips);
  console.log(`  total: ${plural(t.clips, 'clip')}, ${plural(t.channels, 'channel')} (${t.step} STEP), ${commas(t.bytes)} bytes of keys; the file is ${commas(r.fileBytes)} bytes`);
  console.log(`  scale channels: ${r.scaleJoints.length ? r.scaleJoints.join(', ') : 'none'}`);
  console.log(`  weights channels: ${r.morphNodes.length ? r.morphNodes.join(', ') : 'none'}`);
  const list = (x) => (x?.length ? x.join(', ') : 'none');
  if (r.mode === 'write') console.log(`  animations: removed ${list(r.animations.removed)}; kept ${list(r.animations.kept)}; now ${list(r.animations.final)}`);
  else console.log(`  animations in the file: ${list(r.animations.final)}`);
  if (r.readBack) {
    const f = r.readBack;
    console.log(`  read back: ${f.nodes} nodes; accessors ${f.accessors.in} -> ${f.accessors.out} (sparse ${f.sparseAccessors.in} -> ${f.sparseAccessors.out}); textures ${f.textures.in} -> ${f.textures.out}; samplers ${f.samplers.in} -> ${f.samplers.out}`);
  }
  const worst = PATHS.filter((p) => r.worst[p]).map((p) => {
    const w = r.worst[p];
    return `${p} ${withUnit(p, w.value)} (${w.clip}, "${w.node}", frame ${w.frame})`;
  });
  if (worst.length) console.log(`  worst: ${worst.join('; ')}`);
  for (const n of r.notes) console.log(`  note: ${n}`);
  for (const m of r.misses.slice(0, MAX_ERRORS)) console.log(`  miss: ${m}`);
  if (r.misses.length > MAX_ERRORS) console.log(`  miss: ... and ${plural(r.misses.length - MAX_ERRORS, 'more miss', 'more misses')}`);
  console.log(r.pass ? 'write_clips: PASS' : `write_clips: FAIL (${plural(r.misses.length, 'miss', 'misses')})`);
}

function writeReport(opts, r) {
  if (!opts.report) return;
  const report = {
    mode: opts.mode,
    files: r.files ?? (opts.mode === 'check' ? { file: opts.file, clips: opts.clips } : { in: opts.in, clips: opts.clips, out: opts.out }),
    fps: opts.fps,
    tolerance: opts.mode === 'check' ? opts.tolerance : 'plain',
    pass: r.pass,
    clips: r.clips ?? [],
    totals: totalsOf(r.clips ?? []),
    fileBytes: r.fileBytes ?? null,
    scaleJoints: r.scaleJoints ?? [],
    morphNodes: r.morphNodes ?? [],
    animations: r.animations ?? null,
    readBack: r.readBack ?? null,
    worst: r.worst ?? {},
    notes: r.notes ?? [],
    misses: r.misses ?? [],
    errors: r.errors ?? [],
  };
  fs.writeFileSync(opts.report, `${JSON.stringify(report, null, 2)}\n`);
}

function parseArgs(argv) {
  const opts = { mode: 'write', fps: 30, tolerance: undefined, keep: false, only: null, rig: null, report: null, out: null, standin: null };
  const positional = [];
  const setMode = (m) => {
    if (opts.mode !== 'write') throw new UsageError(`--${opts.mode} and --${m} can't be used together`);
    opts.mode = m;
  };
  const args = argv.flatMap((a) => (/^--[a-z]+=/.test(a) ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a]));
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const value = () => {
      if (i + 1 >= args.length || args[i + 1].startsWith('--')) throw new UsageError(`${a} needs a value`);
      return args[++i];
    };
    if (a === '-h' || a === '--help') return { mode: 'help' };
    else if (a === '--check') setMode('check');
    else if (a === '--selftest') setMode('selftest');
    else if (a === '--keep') opts.keep = true;
    else if (a === '--rig') opts.rig = value();
    else if (a === '--report') opts.report = value();
    else if (a === '--out') opts.out = value();
    else if (a === '--standin') opts.standin = value();
    else if (a === '--fps') {
      const v = value();
      if (!/^\d+$/.test(v) || +v < 1 || +v > 1000) throw new UsageError(`--fps must be a whole number from 1 to 1000 (it is ${v})`);
      opts.fps = +v;
    } else if (a === '--only') {
      const names = value().split(',').map((s) => s.trim()).filter(Boolean);
      if (!names.length) throw new UsageError('--only needs clip names, separated by commas');
      opts.only = [...new Set(names)];
    } else if (a === '--tolerance') {
      const v = value();
      if (v !== 'plain' && v !== 'web') throw new UsageError(`--tolerance is plain or web (it is ${v})`);
      opts.tolerance = v;
    } else if (a.startsWith('-') && a !== '-') throw new UsageError(`unknown switch ${a}`);
    else positional.push(a);
  }
  const need = { write: 3, check: 2, selftest: 0 }[opts.mode];
  const what = { write: 'IN.glb CLIPS.mjs OUT.glb', check: 'FILE.glb CLIPS.mjs', selftest: 'no files' }[opts.mode];
  if (positional.length !== need) throw new UsageError(`${opts.mode === 'write' ? 'writing' : `--${opts.mode}`} takes ${what} (${positional.length} given)`);
  if (opts.mode !== 'write' && (opts.keep || opts.only)) throw new UsageError('--keep and --only are for writing, not with --check or --selftest');
  if (opts.mode !== 'check' && opts.tolerance) throw new UsageError('--tolerance is for --check');
  if (opts.mode !== 'selftest' && (opts.out || opts.standin)) throw new UsageError('--out and --standin are for --selftest');
  if (opts.mode === 'selftest' && (opts.rig || opts.report)) throw new UsageError('--rig and --report are not for --selftest');
  opts.tolerance ??= 'plain';
  if (opts.mode === 'write') [opts.in, opts.clips, opts.out] = positional;
  if (opts.mode === 'check') [opts.file, opts.clips] = positional;
  return opts;
}

async function main(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    console.error(`write_clips: ${e.message}\n${USAGE}`);
    return 2;
  }
  if (opts.mode === 'help') {
    console.log(USAGE);
    return 0;
  }
  if (opts.mode === 'selftest') return selftest(opts);
  console.log(headerLine(opts));
  let result;
  try {
    if (opts.report && !fs.existsSync(path.dirname(path.resolve(opts.report)))) throw new UsageError(`--report: no folder ${path.dirname(path.resolve(opts.report))}`);
    result = opts.mode === 'check' ? await checkMode(opts) : await writeMode(opts);
  } catch (e) {
    if (e instanceof UsageError) {
      console.error(`write_clips: ${e.message}\n${USAGE}`);
      return 2;
    }
    const lines = e instanceof RuleError ? e.lines : [`unexpected: ${e?.stack ?? e}`];
    for (const line of lines) console.log(`  error: ${line}`);
    console.log(`write_clips: FAIL (${plural(lines.length, 'error')})`);
    writeReport(opts, { pass: false, errors: lines });
    return 1;
  }
  printResult(result);
  writeReport(opts, result);
  return result.pass ? 0 : 1;
}

// ---------------------------------------------------------------------------------------------
// --selftest: the library, the reader and the compare in memory, then real runs on the stand-in
// ---------------------------------------------------------------------------------------------

const STANDIN = path.resolve(HERE, '../../../engine-tests/gearlings/models/standin/standin.plain.glb');
const TEST_CLIPS = path.join(HERE, 'clips', 'standin-test.mjs');
const LIB_URL = pathToFileURL(path.join(HERE, 'clips', 'lib.mjs')).href;

// Test helpers. Each throws an Error that says what was wanted and what came back.
function near(got, want, eps, what) {
  const a = typeof got === 'number' ? [got] : Array.from(got);
  const b = typeof want === 'number' ? [want] : Array.from(want);
  if (a.length !== b.length || a.some((x, i) => !(Math.abs(x - b[i]) <= eps))) {
    throw new Error(`${what}: got [${a.map((x) => num(x)).join(', ')}], want [${b.map((x) => num(x)).join(', ')}] (within ${num(eps)})`);
  }
}

function sameTurn(got, want, eps, what) {
  const d = quat.angle(got, want);
  if (!(d <= eps)) throw new Error(`${what}: [${got.map((x) => num(x)).join(', ')}] is ${num(d)} degrees from [${want.map((x) => num(x)).join(', ')}]`);
}

function throwsWith(fn, text, what) {
  try {
    fn();
  } catch (e) {
    if (!String(e?.message).includes(text)) throw new Error(`${what}: threw "${e?.message}", which does not say "${text}"`);
    return;
  }
  throw new Error(`${what}: did not throw`);
}

function expect(ok, what) {
  if (!ok) throw new Error(what);
}

// A vector from three hashes: the same numbers every run, no random generator.
const hashVec = (k) => [ease.hash(k) * 2 - 1, ease.hash(k + 1000) * 2 - 1, ease.hash(k + 2000) * 2 - 1];
const degreesBetween = (a, b) => (Math.atan2(v3.len(v3.cross(a, b)), v3.dot(a, b)) * 180) / Math.PI;

async function selftest(opts) {
  const out = path.resolve(opts.out ?? fs.mkdtempSync(path.join(os.tmpdir(), 'write-clips-selftest-')));
  fs.mkdirSync(out, { recursive: true });
  const standin = path.resolve(opts.standin ?? STANDIN);
  const rigMap = path.join(path.dirname(standin), 'rig-map.json');
  console.log(`write_clips --selftest: lib, reader and compare checks, then runs on ${standin} with ${path.basename(rigMap)}; files go in ${out}`);
  let count = 0;
  let failed = 0;
  const check = async (name, fn) => {
    count++;
    try {
      const detail = await fn();
      console.log(`  ok    ${name}${detail ? `: ${detail}` : ''}`);
    } catch (e) {
      failed++;
      console.log(`  FAIL  ${name}: ${e?.message ?? e}`);
    }
  };
  await MeshoptDecoder.ready;
  await libChecks(check, standin);
  await readerChecks(check, standin);
  await standinRuns(check, standin, rigMap, out);
  console.log(failed ? `write_clips --selftest: FAIL (${failed} of ${plural(count, 'check')})` : `write_clips --selftest: PASS (${plural(count, 'check')})`);
  return failed ? 1 : 0;
}

async function libChecks(check, standin) {
  await check('lib v3', () => {
    near(v3.add([1, 2, 3], [4, 5, 6]), [5, 7, 9], 0, 'add');
    near(v3.sub([1, 2, 3], [4, 5, 6]), [-3, -3, -3], 0, 'sub');
    near(v3.mul([1, 2, 3], 2), [2, 4, 6], 0, 'mul');
    near(v3.dot([1, 2, 3], [4, 5, 6]), 32, 0, 'dot');
    near(v3.cross([1, 0, 0], [0, 1, 0]), [0, 0, 1], 0, 'cross X Y');
    near(v3.len([3, 4, 12]), 13, 1e-12, 'len');
    near(v3.norm([0, 3, 4]), [0, 0.6, 0.8], 1e-12, 'norm');
    near(v3.norm([0, 0, 0]), [0, 0, 0], 0, 'norm of zero');
    near(v3.lerp([0, 0, 0], [2, 4, 6], 0.25), [0.5, 1, 1.5], 1e-12, 'lerp');
    near(v3.dist([1, 1, 1], [4, 5, 1]), 5, 1e-12, 'dist');
    for (let k = 0; k < 20; k++) {
      const a = hashVec(k);
      const b = hashVec(k + 50);
      const c = v3.cross(a, b);
      near([v3.dot(c, a), v3.dot(c, b)], [0, 0], 1e-12, `cross is at right angles to both (pair ${k})`);
      near(v3.dot(c, c) + v3.dot(a, b) ** 2, v3.dot(a, a) * v3.dot(b, b), 1e-12, `|a x b|^2 + (a.b)^2 = |a|^2 |b|^2 (pair ${k})`);
    }
    return 'hand values for every function, and 20 hashed pairs';
  });

  await check('lib quat', () => {
    const r = Math.SQRT1_2;
    near(quat.axis([0, 0, 1], 90), [0, 0, r, r], 1e-15, 'axis Z 90');
    near(quat.axis([0, 0, 2], 90), [0, 0, r, r], 1e-15, 'axis Z 90 with a long axis');
    throwsWith(() => quat.axis([0, 0, 0], 10), 'no direction', 'axis about a zero axis');
    near(quat.rotate(quat.axis([0, 0, 1], 90), [1, 0, 0]), [0, 1, 0], 1e-15, 'Z 90 turns X onto Y');
    const a = quat.axis([1, 0, 0], 90);
    const b = quat.axis([0, 0, 1], 90);
    near(quat.rotate(quat.mul(a, b), [1, 0, 0]), [0, 0, 1], 1e-15, 'mul(a, b) turns by b first, then a');
    for (let k = 0; k < 10; k++) {
      const p = quat.axis(hashVec(k), 360 * ease.hash(k + 7));
      const q = quat.axis(hashVec(k + 30), 360 * ease.hash(k + 9));
      const v = hashVec(k + 60);
      near(quat.rotate(quat.mul(p, q), v), quat.rotate(p, quat.rotate(q, v)), 1e-12, `rotate(mul(p, q), v) = rotate(p, rotate(q, v)) (case ${k})`);
      near(quat.mul(p, quat.inv(p)), quat.IDENT, 1e-12, `p times its inverse (case ${k})`);
    }
    near(quat.inv([0, 0, 0, 2]), [0, 0, 0, 0.5], 0, 'inv of a quaternion of length 2');
    near(quat.norm([0, 0, 0, 2]), [0, 0, 0, 1], 0, 'norm');
    throwsWith(() => quat.norm([0, 0, 0, 0]), 'not a rotation', 'norm of zero');
    near(quat.angle(quat.axis([1, 0, 0], 170), quat.IDENT), 170, 1e-9, 'angle of 170 degrees');
    near(quat.angle(a, a.map((x) => -x)), 0, 1e-9, 'angle between q and -q');
    near(quat.angle(quat.axis([0, 1, 0], 1e-4), quat.IDENT), 1e-4, 1e-12, 'angle of a 0.0001 degree turn');
    sameTurn(quat.slerp(quat.IDENT, b, 0.5), quat.axis([0, 0, 1], 45), 1e-9, 'slerp halfway');
    sameTurn(quat.slerp(quat.IDENT, b.map((x) => -x), 0.5), quat.axis([0, 0, 1], 45), 1e-9, 'slerp to -q goes the short way');
    near(quat.slerp(a, b, 0), a, 1e-12, 'slerp at 0');
    near(quat.slerp(a, b, 1), b, 1e-12, 'slerp at 1');
    near(quat.euler(90, 0, 0), [r, 0, 0, r], 1e-15, 'euler(90, 0, 0)');
    near(quat.euler(90, 90, 0), [0.5, 0.5, -0.5, 0.5], 1e-15, 'euler(90, 90, 0)');
    near(quat.euler(0, 0, 90), [0, 0, r, r], 1e-15, 'euler(0, 0, 90)');
    near(quat.fromTo([1, 0, 0], [2, 0, 0]), quat.IDENT, 0, 'fromTo parallel');
    for (const u of [[1, 0, 0], [0, 1, 0], [1, 2, 3]]) {
      const flip = quat.fromTo(u, v3.mul(u, -3));
      near(quat.rotate(flip, v3.norm(u)), v3.mul(v3.norm(u), -1), 1e-12, `fromTo opposite turns [${u}] onto its negative`);
      near(quat.angle(flip, quat.IDENT), 180, 1e-9, `fromTo opposite [${u}] is half a turn`);
    }
    near(quat.rotate(quat.fromTo([0, 1, 0], [1e-9, -1, 0]), [0, 1, 0]), v3.norm([1e-9, -1, 0]), 1e-12, 'fromTo nearly opposite');
    for (let k = 0; k < 20; k++) {
      const u = hashVec(k + 100);
      const v = hashVec(k + 200);
      const q = quat.fromTo(u, v);
      near(Math.hypot(...q), 1, 1e-12, `fromTo gives length 1 (pair ${k})`);
      near(quat.rotate(q, v3.norm(u)), v3.norm(v), 1e-12, `fromTo turns u onto v (pair ${k})`);
    }
    throwsWith(() => quat.fromTo([0, 0, 0], [1, 0, 0]), 'must both have a direction', 'fromTo from a zero vector');
    return 'axis, mul order, inv, norm, angle (170, q and -q, 0.0001), slerp, euler hand values, fromTo parallel, opposite, nearly opposite and 20 hashed pairs';
  });

  await check('lib ease', () => {
    near([ease.clamp(-1), ease.clamp(2), ease.clamp(5, 0, 10)], [0, 1, 5], 0, 'clamp');
    near(ease.lerp(2, 4, 0.25), 2.5, 0, 'lerp of numbers');
    near(ease.lerp([0, 10], [10, 20], 0.5), [5, 15], 0, 'lerp of arrays');
    throwsWith(() => ease.lerp([1], [1, 2], 0.5), 'arrays of length', 'lerp of arrays of two lengths');
    near([ease.remap(5, 0, 10), ease.remap(-1, 0, 10), ease.remap(11, 0, 10), ease.remap(0.9, 1, 1), ease.remap(1, 1, 1)], [0.5, 0, 1, 0, 1], 0, 'remap');
    near([ease.smooth(0, 0, 1), ease.smooth(0.25, 0, 1), ease.smooth(0.5, 0, 1), ease.smooth(1, 0, 1)], [0, 0.15625, 0.5, 1], 1e-15, 'smooth');
    near([ease.smoother(0.25, 0, 1), ease.smoother(0.5, 0, 1)], [0.103515625, 0.5], 1e-15, 'smoother');
    const curves = { inQuad: ease.inQuad, outQuad: ease.outQuad, inOutQuad: ease.inOutQuad, inCubic: ease.inCubic, outCubic: ease.outCubic, inOutCubic: ease.inOutCubic, outBack: (t) => ease.outBack(t) };
    for (const [name, f] of Object.entries(curves)) near([f(-0.5), f(0), f(1), f(1.5)], [0, 0, 1, 1], 1e-12, `${name} at and past its ends`);
    near([ease.inQuad(0.5), ease.outQuad(0.5), ease.inOutQuad(0.25), ease.inCubic(0.5), ease.outCubic(0.5), ease.inOutCubic(0.25)], [0.25, 0.75, 0.125, 0.125, 0.875, 0.0625], 1e-15, 'curves at hand values');
    near(ease.outBack(0.5), 1.0876975, 1e-12, 'outBack goes past 1');
    near([ease.settle(-1, 2, 3), ease.settle(0, 2, 3), ease.settle(0.25, 2, 3)], [0, 0, 1 + Math.exp(-0.75)], 1e-15, 'settle');
    near([ease.bump(0, 1, 3), ease.bump(1, 1, 3), ease.bump(1.5, 1, 3), ease.bump(2, 1, 3), ease.bump(3, 1, 3)], [0, 0, 0.5, 1, 0], 1e-15, 'bump');
    near([ease.hash(0), ease.hash(1), ease.hash(-1), ease.hash(2 ** 40)], [0.9194983213674277, 0.31666603218764067, 0.9856465409975499, 0.8043102661613375], 0, 'hash, pinned values');
    near(ease.hash(7.9), ease.hash(7), 0, 'hash rounds down');
    throwsWith(() => ease.hash(NaN), 'not a finite number', 'hash of NaN');
    let lo = 1;
    let hi = 0;
    let sum = 0;
    for (let k = 0; k < 10000; k++) {
      const h = ease.hash(k);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
      sum += h;
    }
    expect(lo >= 0 && hi < 1 && Math.abs(sum / 10000 - 0.5) < 0.02, `hash of 0 to 9999: lowest ${lo}, highest ${hi}, mean ${sum / 10000}`);
    return 'clamp, lerp, remap (and its step), smooth, smoother, the curves, outBack, settle, bump, pinned hashes';
  });

  await check('lib Rig on a three-node chain', () => {
    // Given out of order: C's parent B comes after it.
    const rig = new Rig([
      { name: 'C', parent: 'B', translation: [1, 0, 0] },
      { name: 'A', parent: null, translation: [1, 0, 0], rotation: quat.axis([0, 0, 1], 90), scale: [2, 2, 2] },
      { name: 'B', parent: 'A', translation: [0, 1, 0] },
    ]);
    expect(deepEqual([...rig.names], ['C', 'A', 'B']), `names in the order given: ${rig.names.join(', ')}`);
    expect(rig.parent('B') === 'A' && rig.parent('A') === null && deepEqual(rig.children('A'), ['B']) && rig.has('C') && !rig.has('D'), 'parent, children and has');
    near(rig.matrix(null, 'A'), [0, 2, 0, 0, -2, 0, 0, 0, 0, 0, 2, 0, 1, 0, 0, 1], 1e-12, 'the matrix of A');
    near(rig.point(null, 'B'), [-1, 0, 0], 1e-12, 'the origin of B');
    near(rig.point(null, 'C'), [-1, 2, 0], 1e-12, 'the origin of C');
    const turned = { B: { rotation: quat.axis([0, 0, 1], 90) } };
    near(rig.point(turned, 'C'), [-3, 0, 0], 1e-12, 'the origin of C with B turned Z 90');
    near(quat.angle(rig.rotation(turned, 'C'), quat.IDENT), 180, 1e-9, 'the world rotation of C with B turned');
    near(rig.direction(null, 'A', [1, 0, 0]), [0, 1, 0], 1e-12, 'direction leaves out scale');
    const local = [0.3, -0.2, 0.5];
    near(rig.toLocal(turned, 'C', rig.point(turned, 'C', local)), local, 1e-12, 'toLocal undoes point');
    rig.rest('A').translation[0] = 99;
    near(rig.rest('A').translation, [1, 0, 0], 0, 'rest gives copies');
    near(rig.local({ A: { translation: [5, 5, 5] } }, 'A').translation, [5, 5, 5], 0, 'local takes the pose');
    throwsWith(() => rig.point(null, 'D'), 'no node named "D". Nearest names:', 'an unknown node');
    throwsWith(() => new Rig([{ name: 'X', parent: 'Y' }]), 'is not in the rig', 'a missing parent');
    throwsWith(() => new Rig([{ name: 'X' }, { name: 'X' }]), 'two nodes are named "X"', 'two nodes with one name');
    throwsWith(() => new Rig([{ name: 'P', parent: 'Q' }, { name: 'Q', parent: 'P' }]), 'is its own ancestor', 'a cycle');
    throwsWith(() => new Rig([{ parent: null }]), 'has no name', 'a node with no name');
    throwsWith(() => rig.toLocal({ A: { scale: [0, 1, 1] } }, 'B', [0, 0, 0]), 'zero scale', 'toLocal through a zero scale');
    return "A's matrix, B at [-1, 0, 0], C at [-1, 2, 0], and at [-3, 0, 0] with B turned; toLocal, direction, tree queries and errors";
  });

  await check('lib Rig.aim', () => {
    const rig = new Rig([
      { name: 'P', parent: null, translation: [0.5, -1, 2], rotation: quat.euler(30, -20, 45) },
      { name: 'K', parent: 'P', translation: [0, 0, 1] },
      { name: 'U', parent: null, translation: [0.5, -1, 2], rotation: quat.euler(30, -20, 45), scale: [2, 0.5, 1.5] },
      { name: 'W', parent: 'U', translation: [0.3, 0.2, -0.4], scale: [1, 3, 0.5] },
    ]);
    const target = [3, 2, 1];
    const k = { K: { rotation: rig.aim(null, 'K', [0, 0, 1], target) } };
    const offK = degreesBetween(rig.direction(k, 'K', [0, 0, 1]), v3.sub(target, rig.point(k, 'K')));
    near(offK, 0, 1e-7, 'K aims its +Z at the target under a turned parent (degrees off)');
    const p = { P: { rotation: rig.aim(null, 'P', [1, 0, 0], [0.5, 4, 2]) } };
    near(rig.direction(p, 'P', [1, 0, 0]), [0, 1, 0], 1e-12, 'a root aims its +X straight up');
    // Uneven scale on the parent and the node: measured through points, which carry every scale.
    const axis = [0.2, 0.9, -0.3];
    const w = { W: { rotation: rig.aim(null, 'W', axis, target) } };
    const offW = degreesBetween(v3.sub(rig.point(w, 'W', axis), rig.point(w, 'W')), v3.sub(target, rig.point(w, 'W')));
    near(offW, 0, 1e-7, 'W aims its axis at the target under uneven scale (degrees off)');
    throwsWith(() => rig.aim(null, 'K', [0, 0, 1], rig.point(null, 'K')), 'no direction to aim along', 'a target at the node');
    throwsWith(() => rig.aim(null, 'K', [0, 0, 0], target), 'has no direction', 'a zero axis');
    return `under a turned parent ${num(offK)} degrees off, a root, under scale (2, 0.5, 1.5) ${num(offW)} degrees off, and both errors`;
  });

  await check('lib Rig.fromDocument', async () => {
    const bytes = fs.readFileSync(standin);
    const doc = await makeIO().readBinary(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    const a = Rig.fromDocument(doc);
    const b = modelFrom(readGlb(bytes, path.basename(standin))).rig;
    expect(deepEqual([...a.names], [...b.names]), 'the same names in the same order');
    for (const n of a.names) {
      expect(a.parent(n) === b.parent(n), `the parent of "${n}"`);
      near(a.matrix(null, n), b.matrix(null, n), 1e-12, `the world matrix of "${n}"`);
    }
    return `${plural(a.names.length, 'node')} of ${path.basename(standin)}: the same names, parents and world matrices as the writer's own reader`;
  });
}

// The reader on a GLB built by hand, glTF-Transform's round trip of the stand-in, and the compare
// catching one change of each kind.
async function readerChecks(check, standin) {
  await check('reader on a hand-built GLB', () => {
    // 72 bytes: two VEC3s with a filler float after each (a 16-byte stride), two uint16 sparse
    // indices and two float values, four normalised int16s, three floats, one uint8 sparse index
    // and one float value.
    const bin = new Uint8Array(72);
    const dv = new DataView(bin.buffer);
    [1, 2, 3, 99, 4, 5, 6, 99].forEach((x, i) => dv.setFloat32(i * 4, x, true));
    dv.setUint16(32, 1, true);
    dv.setUint16(34, 3, true);
    dv.setFloat32(36, 7, true);
    dv.setFloat32(40, 8, true);
    [32767, -32768, 0, 16384].forEach((x, i) => dv.setInt16(44 + i * 2, x, true));
    [1, 2, 3].forEach((x, i) => dv.setFloat32(52 + i * 4, x, true));
    dv.setUint8(64, 0);
    dv.setFloat32(68, 9, true);
    const view = (byteOffset, byteLength, byteStride) => ({ buffer: 0, byteOffset, byteLength, ...(byteStride ? { byteStride } : {}) });
    const sparseOver = (count, indexView, indexType, valueView) => ({ count, indices: { bufferView: indexView, componentType: indexType }, values: { bufferView: valueView } });
    const json = {
      asset: { version: '2.0' },
      buffers: [{ byteLength: 72 }],
      bufferViews: [view(0, 32, 16), view(32, 4), view(36, 8), view(44, 8), view(52, 12), view(64, 4), view(68, 4)],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 2, type: 'VEC3' },
        { componentType: 5126, count: 4, type: 'SCALAR', sparse: sparseOver(2, 1, 5123, 2) },
        { bufferView: 3, componentType: 5122, normalized: true, count: 4, type: 'SCALAR' },
        { bufferView: 4, componentType: 5126, count: 3, type: 'SCALAR', sparse: sparseOver(1, 5, 5121, 6) },
        { bufferView: 0, byteOffset: 4, componentType: 5126, count: 2, type: 'VEC2' },
        { bufferView: 4, componentType: 5126, count: 4, type: 'SCALAR' }, // 16 bytes in a 12-byte view
        { componentType: 5126, count: 2, type: 'SCALAR', sparse: sparseOver(2, 1, 5123, 2) }, // index 3, count 2
      ],
    };
    const g = readGlb(glbBytes(json, bin), 'the hand-built GLB');
    near(readAccessor(g, 0).values, [1, 2, 3, 4, 5, 6], 0, 'a VEC3 with a 16-byte stride');
    near(readAccessor(g, 1).values, [0, 7, 0, 8], 0, 'sparse with no bufferView (zeros underneath)');
    expect(readAccessor(g, 2).values instanceof Int16Array, 'normalised int16 is kept as int16');
    near(realValues(readAccessor(g, 2)), [1, -1, 0, 16384 / 32767], 0, 'normalised int16 as numbers (-32768 is -1)');
    near(readAccessor(g, 3).values, [9, 2, 3], 0, 'sparse over a bufferView, with a uint8 index');
    near(readAccessor(g, 4).values, [2, 3, 5, 6], 0, 'a VEC2 at byteOffset 4 inside the strided view');
    throwsWith(() => readAccessor(g, 5), 'runs past the end of bufferView', 'an accessor longer than its bufferView');
    throwsWith(() => readAccessor(g, 6), 'past its count', 'a sparse index past the count');
    throwsWith(() => readGlb(new Uint8Array(20), 'twenty zero bytes'), 'is not a GLB file', 'a file that is not a GLB');
    return 'strided VEC3 and VEC2, sparse with and without a bufferView, uint8 and uint16 sparse indices, normalised int16, and three errors';
  });

  await check("glTF-Transform's round trip keeps what the compare looks at", async () => {
    const bytes = fs.readFileSync(standin);
    const inG = readGlb(bytes, 'IN');
    const io = makeIO();
    const doc = await io.readBinary(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    const { bytes: outBytes, restored } = restoreDropped(await io.writeBinary(doc), inG);
    const outG = readGlb(outBytes, 'OUT');
    const cmp = compareModels(inG, outG);
    expect(cmp.misses.length === 0, `the compare found ${plural(cmp.misses.length, 'miss', 'misses')}: ${cmp.misses.slice(0, 3).join('; ')}`);
    const a = readAnimations(inG);
    const b = readAnimations(outG);
    expect(a.length > 0 && a.length === b.length, `IN has ${plural(a.length, 'animation')} and OUT has ${b.length}`);
    const misses = a.flatMap((x, i) => compareAnimation(inG, x, outG, b[i]));
    expect(misses.length === 0, `the animations differ: ${misses.slice(0, 3).join('; ')}`);
    const f = cmp.facts;
    return `${plural(a.length, 'animation')} the same to the bit; accessors ${f.accessors.in} -> ${f.accessors.out}, bufferViews ${f.bufferViews.in} -> ${f.bufferViews.out}; put back: ${restored.length ? restored.join(', ') : 'nothing'}`;
  });

  await check('the compare catches one change of each kind', () => {
    const base = readGlb(fs.readFileSync(standin), 'IN');
    // A copy of IN with one edit. new Uint8Array copies: a Buffer's slice() would share IN's bytes.
    const mutant = (label, edit) => {
      const json = structuredClone(base.json);
      const bin = new Uint8Array(base.bin);
      edit(json, bin);
      return readGlb(glbBytes(json, bin), label);
    };
    // Where an accessor's first number sits in the binary chunk.
    const dataAt = (json, index) => {
      const acc = json.accessors[index];
      if (acc.sparse || acc.bufferView === undefined) throw new Error(`accessor ${index} is sparse or has no bufferView`);
      const view = json.bufferViews[acc.bufferView];
      if ((view.buffer ?? 0) !== 0) throw new Error(`accessor ${index} is not in the binary chunk`);
      return (view.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    };
    const nodeNamed = (json, name) => {
      const n = json.nodes.find((x) => x.name === name);
      if (!n) throw new Error(`the stand-in has no node "${name}"`);
      return n;
    };
    const shellMesh = (json) => json.meshes[nodeNamed(json, 'standin-shell').mesh];
    const control = compareModels(base, mutant('a copy', () => {})).misses;
    expect(control.length === 0, `a copy with no change gave ${plural(control.length, 'miss', 'misses')}: ${control[0]}`);
    const cases = [
      ['"cowl" translation', 'a node moved 1 mm', (json) => {
        const n = nodeNamed(json, 'cowl');
        n.translation = v3.add(n.translation ?? [0, 0, 0], [0.001, 0, 0]);
      }],
      ['inverse bind matrix', 'one bit of an inverse bind matrix', (json, bin) => {
        bin[dataAt(json, json.skins[0].inverseBindMatrices)] ^= 1;
      }],
      ['morph target 0 POSITION', 'a morph target moved 1 mm', (json, bin) => {
        const at = dataAt(json, shellMesh(json).primitives[0].targets[0].POSITION);
        const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
        dv.setFloat32(at, dv.getFloat32(at, true) + 0.001, true);
      }],
      ['"standin-shell" extras', "a morph target's name", (json) => {
        const mesh = shellMesh(json);
        mesh.extras = { ...(mesh.extras ?? {}), targetNames: ['blocky'] };
      }],
      ['material 0', 'a base colour factor', (json) => {
        const m = json.materials[0];
        m.pbrMetallicRoughness = { ...(m.pbrMetallicRoughness ?? {}), baseColorFactor: [0.5, 0.5, 0.5, 1] };
      }],
      ['image 0', "one byte of the texture's image", (json, bin) => {
        const view = json.bufferViews[json.images[0].bufferView];
        bin[(view.byteOffset ?? 0) + Math.floor(view.byteLength / 2)] ^= 0xff;
      }],
      ['material 0', "the texture's wrap mode", (json) => {
        json.samplers[0].wrapS = 33071;
      }],
    ];
    const caught = [];
    for (const [label, what, edit] of cases) {
      const misses = compareModels(base, mutant(what, edit)).misses;
      expect(misses.some((m) => m.includes(label)), `${what}: no miss names ${label} (misses: ${misses.join('; ') || 'none'})`);
      caught.push(`${what} (${plural(misses.length, 'miss', 'misses')})`);
    }
    return `a plain copy gives 0 misses; caught ${caught.join(', ')}`;
  });
}

// Real runs on the stand-in, each through the command line in a child process, the way a job runs
// the tool: the write and its read-back, six modules the writer must refuse, --check catching a
// moved clip and a nudged key, a meshopt web copy at web tolerance, writing in place, a web copy
// refused as IN, sparse accessors, --keep, --only, a plain CLIPS list and an explicit joints list.
// The stand-in's folder is hashed before and after: the selftest only reads there.
async function standinRuns(check, standin, rigMap, out) {
  const dir = path.dirname(standin);
  const inside = path.relative(dir, out);
  if (!inside.startsWith('..') && !path.isAbsolute(inside)) {
    await check('runs on the stand-in', () => {
      throw new Error(`--out ${out} is inside the stand-in's folder ${dir}; the selftest only reads there, so give it another folder`);
    });
    return;
  }
  const MODULE = ['idle', 'drive', 'fold', 'unfold']; // standin-test.mjs's clips, in its order
  const hashFolder = () => {
    const hashes = {};
    for (const rel of fs.readdirSync(dir, { recursive: true }).map(String).sort()) {
      const file = path.join(dir, rel);
      if (fs.statSync(file).isFile()) hashes[rel] = sha256(fs.readFileSync(file));
    }
    return hashes;
  };
  const before = hashFolder();
  const standinHash = before[path.basename(standin)];

  // The tool as a child process: its exit code, everything it printed, and its last stdout line.
  const run = (...args) => {
    const r = spawnSync(process.execPath, [SELF, ...args], { encoding: 'utf8', maxBuffer: 64 << 20 });
    if (r.error) throw new Error(`could not start node for ${args.join(' ')}: ${r.error.message}`);
    const lines = (r.stdout ?? '').trimEnd().split('\n');
    return { code: r.status ?? `signal ${r.signal}`, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, last: lines[lines.length - 1] };
  };
  const tail = (r, n = 8) => r.out.trimEnd().split('\n').slice(-n).map((l) => l.trim()).join(' | ');
  const lineOf = (r, start) => r.out.split('\n').map((l) => l.trim()).find((l) => l.startsWith(start)) ?? `(no "${start}" line)`;
  const firstError = (r) => lineOf(r, 'error:').replace(/^error: /, '');
  const passes = (r, what) => {
    if (r.code !== 0 || r.last !== 'write_clips: PASS') throw new Error(`${what} exited ${r.code}; it printed: ${tail(r)}`);
  };
  const refused = (r, what, texts) => {
    if (r.code !== 1) throw new Error(`${what} exited ${r.code}, not 1; it printed: ${tail(r)}`);
    for (const t of texts) if (!r.out.includes(t)) throw new Error(`${what} exited 1 but does not say ${JSON.stringify(t)}; it printed: ${tail(r)}`);
  };
  const fresh = (file) => {
    fs.rmSync(file, { force: true });
    fs.rmSync(`${file}.tmp-write`, { force: true });
  };
  const gone = (file) => !fs.existsSync(file) && !fs.existsSync(`${file}.tmp-write`);
  const load = (file) => readGlb(fs.readFileSync(file), path.basename(file));
  const names = (g) => (g.json.animations ?? []).map((a) => a.name);
  const channelOf = (g, clip, node, p) => {
    const anim = readAnimations(g).find((a) => a.name === clip);
    if (!anim) throw new Error(`${g.label} has no animation "${clip}"`);
    const ch = anim.channels.find((c) => c.nodeName === node && c.path === p);
    if (!ch) throw new Error(`${g.label}: "${clip}" has no ${p} channel on "${node}"`);
    const output = readAccessor(g, ch.output);
    return { interp: ch.interp, times: readAccessor(g, ch.input).values, keys: realValues(output), output };
  };
  const quietIO = () => makeIO().setLogger(new Logger(Logger.Verbosity.ERROR));
  const validate = async (file) => {
    const gv = await import('gltf-validator');
    const validateBytes = gv.validateBytes ?? gv.default?.validateBytes;
    const rep = await validateBytes(new Uint8Array(fs.readFileSync(file)), { maxIssues: 0, writeTimestamp: false });
    const counts = (severity) => {
      const c = {};
      for (const m of rep.issues.messages) if (m.severity === severity) c[m.code] = (c[m.code] ?? 0) + 1;
      return c;
    };
    return { errors: rep.issues.numErrors, errorCounts: counts(0), warningCounts: counts(1) };
  };
  const countsText = (c) => Object.entries(c).map(([code, n]) => `${code} x${n}`).join(', ') || 'none';
  const written = path.join(out, 'standin.clips.glb');
  const report = path.join(out, 'report.json');
  const webCopy = path.join(out, 'standin.clips.web.glb');
  const needWritten = () => expect(fs.existsSync(written), `needs ${written} from the write check, which did not pass`);

  await check('the stand-in: write, read back, validate and --check', async () => {
    fresh(written);
    fs.rmSync(report, { force: true });
    const r = run(standin, TEST_CLIPS, written, '--rig', rigMap, '--report', report);
    passes(r, 'the write');
    for (const name of MODULE) expect(new RegExp(`^  ${name} +\\d+ frames`, 'm').test(r.out), `the write printed no row for clip "${name}"`);
    const rep = readJson(report);
    expect(rep.pass === true && rep.clips?.length === MODULE.length, `the report says pass ${rep.pass} with ${rep.clips?.length} clips`);
    const g = load(written);
    expect(deepEqual(names(g), MODULE), `OUT's animations are [${names(g).join(', ')}], not [${MODULE.join(', ')}]`);
    const vOut = await validate(written);
    const vIn = await validate(standin);
    expect(vOut.errors === 0, `the validator found ${plural(vOut.errors, 'error')} in OUT: ${countsText(vOut.errorCounts)}`);
    const newWarnings = Object.keys(vOut.warningCounts).filter((code) => !(code in vIn.warningCounts));
    expect(newWarnings.length === 0, `OUT has validator warnings IN does not: ${newWarnings.join(', ')}`);
    const c = run('--check', written, TEST_CLIPS, '--rig', rigMap);
    passes(c, '--check of OUT');
    const rm = readJson(rigMap);
    // fold takes the shell's block target from 0 to 1, and unfold back.
    const ends = (ch) => [ch.keys[0], ch.keys[ch.keys.length - 1]];
    near(ends(channelOf(g, 'fold', 'standin-shell', 'weights')), [0, 1], 1e-6, "fold's block weight, first and last key");
    near(ends(channelOf(g, 'unfold', 'standin-shell', 'weights')), [1, 0], 1e-6, "unfold's block weight, first and last key");
    // drive: one whole turn of each pad per loop, so the chained last key is the first negated.
    const pad = channelOf(g, 'drive', 'pad.L.01', 'rotation');
    expect(pad.interp === 'LINEAR', `drive's pad.L.01 rotation is ${pad.interp}, not LINEAR`);
    near(pad.keys.subarray(-4), Array.from(pad.keys.subarray(0, 4), (x) => -x), 1e-6, "drive's last pad.L.01 key against its first, negated");
    // fold shrinks the pads to 40% of their rest scale, and unfold grows them back.
    const restScale = g.json.nodes.find((n) => n.name === 'pad.L.01').scale ?? [1, 1, 1];
    const shrunk = restScale.map((x) => x * 0.4);
    const firstLast = (ch) => [...ch.keys.subarray(0, 3), ...ch.keys.subarray(-3)];
    near(firstLast(channelOf(g, 'fold', 'pad.L.01', 'scale')), [...restScale, ...shrunk], 1e-6, "fold's pad.L.01 scale, first and last key");
    near(firstLast(channelOf(g, 'unfold', 'pad.L.01', 'scale')), [...shrunk, ...restScale], 1e-6, "unfold's pad.L.01 scale, first and last key");
    // idle sets no weights, so it holds the shell's default in two STEP keys.
    const iw = channelOf(g, 'idle', 'standin-shell', 'weights');
    expect(iw.interp === 'STEP', `idle's weights are ${iw.interp}, not STEP`);
    near(iw.times, [0, rm.clips.idle.length], 1e-6, "idle's weights times");
    // idle's body bobs 4 mm above and below its rest.
    const heights = channelOf(g, 'idle', 'body', 'translation').keys.filter((_, k) => k % 3 === 1);
    near(Math.max(...heights) - Math.min(...heights), 0.008, 1e-6, "idle's body height range");
    expect(sha256(fs.readFileSync(standin)) === standinHash, 'the stand-in changed during the write');
    return [
      `PASS, ${lineOf(r, 'total:').replace(/^total: /, '')}`,
      lineOf(r, 'worst:'),
      `validator: 0 errors, warnings ${countsText(vOut.warningCounts)} (IN: ${countsText(vIn.warningCounts)})`,
      '--check: PASS',
      'block weight 0 -> 1 -> 0, pads one whole turn and 100% -> 40% -> 100%, idle bob 8 mm',
    ].join('; ');
  });

  await check('six bad modules are refused', () => {
    const header = (name, what) => `// ${name}.mjs: written by write_clips.mjs --selftest; a module the writer must refuse (${what}).\nimport { quat } from ${JSON.stringify(LIB_URL)};\n\n`;
    const body = (clip) => `export function makeClips(rig) {\n  return { noKeys: ['gearling.standin', 'eye.L', 'eye.R'], clips: [${clip}] };\n}\n`;
    const cases = [
      ['fail-nokeys', 'it keys a node in noKeys', `{ name: 'look', length: 1, loop: false, fn: (t) => ({ 'eye.L': { rotation: quat.axis([0, 1, 0], 10 * t) } }) }`, ['noKeys', '"eye.L"']],
      ['fail-unclosed', 'a loop that ends 10 mm from where it starts', `{ name: 'drift', length: 1, loop: true, fn: (t) => { const r = rig.rest('body').translation; return { body: { translation: [r[0] + 0.01 * t, r[1], r[2]] } }; } }`, ['does not close', '"body"']],
      ['fail-turn', 'a joint that turns 130 degrees a frame', `{ name: 'spin', length: 0.1, loop: false, fn: (t) => ({ 'pad.L.01': { rotation: quat.axis([1, 0, 0], 3900 * t) } }) }`, ['120', '"pad.L.01"']],
      ['fail-weights', 'two weights for a mesh with one morph target', `{ name: 'squash', length: 1, loop: false, fn: (t) => ({ 'standin-shell': { weights: [t, t] } }) }`, ['weights length', '"standin-shell"']],
      ['fail-unknown', 'a node name with a typo', `{ name: 'bob', length: 1, loop: false, fn: (t) => ({ bodyy: { translation: [0, 0.15 + 0.01 * t, 0] } }) }`, ['"bodyy"', 'Nearest names: body']],
      ['fail-frames', 'a length that is not whole frames at 30 fps', `{ name: 'odd', length: 0.41, loop: false, fn: () => ({}) }`, ['"odd"', 'whole number of frames']],
    ];
    const lines = [];
    for (const [name, what, clip, texts] of cases) {
      const file = path.join(out, `${name}.mjs`);
      fs.writeFileSync(file, header(name, what) + body(clip));
      const target = path.join(out, `${name}.glb`);
      fresh(target);
      const r = run(standin, file, target);
      refused(r, name, texts);
      expect(gone(target), `${name}: the refused write left a file behind`);
      lines.push(`${name}: ${firstError(r)}`);
    }
    return ['each exits 1, names the rule and the node, and leaves no file:', ...lines.map((l) => `        ${l}`)].join('\n');
  });

  await check('--check catches a clip that moved 1 mm', () => {
    needWritten();
    const file = path.join(out, 'idle-moved.mjs');
    fs.writeFileSync(file, [
      "// idle-moved.mjs: written by write_clips.mjs --selftest. standin-test.mjs with idle's body 1 mm higher, so --check of a",
      "// file written from standin-test.mjs must miss idle's body and nothing else.",
      `import * as base from ${JSON.stringify(pathToFileURL(TEST_CLIPS).href)};`,
      '',
      'export function makeClips(rig, extra) {',
      '  const spec = base.makeClips(rig, extra);',
      "  const idle = spec.clips.find((c) => c.name === 'idle');",
      '  const fn = idle.fn;',
      '  idle.fn = (t) => {',
      '    const pose = fn(t);',
      "    const at = (pose.body?.translation ?? rig.rest('body').translation).slice();",
      '    at[1] += 0.001;',
      '    pose.body = { ...pose.body, translation: at };',
      '    return pose;',
      '  };',
      '  return spec;',
      '}',
      '',
    ].join('\n'));
    const rep = path.join(out, 'idle-moved.check.json');
    fs.rmSync(rep, { force: true });
    const r = run('--check', written, file, '--rig', rigMap, '--report', rep);
    refused(r, '--check against idle-moved.mjs', ['"body"', 'differ from fn']);
    const misses = readJson(rep).misses ?? [];
    const others = misses.filter((m) => !m.startsWith('clip "idle": the translation of "body"'));
    expect(misses.length > 0 && others.length === 0, `--check should miss idle's body and nothing else; it missed: ${misses.join('; ')}`);
    return `exit 1, ${plural(misses.length, 'miss', 'misses')}: ${misses[0]}`;
  });

  await check('--check catches one key turned 0.005 degrees; web tolerance lets it by', () => {
    needWritten();
    const g = load(written);
    const ch = channelOf(g, 'idle', 'eye-mount.L', 'rotation');
    expect(ch.interp === 'LINEAR', `idle's eye-mount.L rotation is ${ch.interp}; the test needs a LINEAR channel`);
    const acc = ch.output.def;
    const view = g.json.bufferViews[acc.bufferView];
    expect(!acc.sparse && (view.buffer ?? 0) === 0 && !view.extensions, "idle's eye-mount.L rotation keys are not plain floats in the binary chunk");
    const at = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0) + 5 * (view.byteStride || 16);
    const bin = new Uint8Array(g.bin); // a copy: a Buffer's slice() would share the file's bytes
    const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    const q = [0, 1, 2, 3].map((k) => dv.getFloat32(at + 4 * k, true));
    quat.norm(quat.mul(q, quat.axis([0, 0, 1], 0.005))).forEach((x, k) => dv.setFloat32(at + 4 * k, x, true));
    const file = path.join(out, 'nudged.glb');
    fs.writeFileSync(file, glbBytes(g.json, bin));
    const plain = run('--check', file, TEST_CLIPS, '--rig', rigMap);
    refused(plain, 'plain --check of the nudged file', ['"eye-mount.L"', 'differ from fn']);
    const web = run('--check', file, TEST_CLIPS, '--rig', rigMap, '--tolerance', 'web');
    passes(web, '--check --tolerance web of the nudged file');
    return `plain exits 1 (${lineOf(plain, 'miss:').replace(/^miss: /, '')}); web: PASS`;
  });

  await check('a meshopt web copy passes --check at web tolerance', async () => {
    needWritten();
    const { meshopt } = await import('@gltf-transform/functions');
    const { MeshoptEncoder } = await import('meshoptimizer');
    await MeshoptEncoder.ready;
    const io = quietIO().registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
    const doc = await io.read(written);
    await doc.transform(meshopt({ encoder: MeshoptEncoder }));
    fs.rmSync(webCopy, { force: true });
    await io.write(webCopy, doc);
    const g = load(webCopy);
    expect((g.json.extensionsUsed ?? []).includes('EXT_meshopt_compression'), 'the web copy does not use EXT_meshopt_compression');
    const unnamed = (g.json.nodes ?? []).flatMap((n, i) => (n.name ? [] : [i]));
    expect(unnamed.length === 0, `meshopt added nodes with no name (${unnamed.join(', ')}), which no clip can name`);
    const rot = channelOf(g, 'idle', 'eye-mount.L', 'rotation').output;
    expect(rot.componentType === 5122 && rot.normalized, `idle's rotation keys are component type ${rot.componentType}${rot.normalized ? ', normalised' : ''}; meshopt should store them as normalised int16`);
    const web = run('--check', webCopy, TEST_CLIPS, '--rig', rigMap, '--tolerance', 'web');
    passes(web, '--check --tolerance web of the web copy');
    const plain = run('--check', webCopy, TEST_CLIPS, '--rig', rigMap);
    expect(plain.code === 1, `plain --check of the web copy exited ${plain.code}; its keys are not float32, so it should miss`);
    return `${commas(fs.statSync(webCopy).size)} bytes, ${plural(g.json.skins?.length ?? 0, 'skin')}, rotation keys normalised int16; web --check PASS, ${lineOf(web, 'worst:')}; plain --check exits 1 (${lineOf(plain, 'write_clips: FAIL')})`;
  });

  await check('writing in place (IN and OUT the same file)', () => {
    needWritten();
    const file = path.join(out, 'inplace.glb');
    fresh(file);
    fs.copyFileSync(standin, file);
    const r = run(file, TEST_CLIPS, file, '--rig', rigMap);
    passes(r, 'the in-place write');
    const c = run('--check', file, TEST_CLIPS, '--rig', rigMap);
    passes(c, '--check of the in-place file');
    const got = names(load(file));
    expect(deepEqual(got, MODULE), `the in-place file has [${got.join(', ')}], not [${MODULE.join(', ')}]`);
    expect(!fs.existsSync(`${file}.tmp-write`), 'the in-place write left its .tmp-write file behind');
    expect(sha256(fs.readFileSync(file)) === sha256(fs.readFileSync(written)), `the in-place file is not byte for byte the same as ${path.basename(written)}, written from the same IN to a new file`);
    return 'PASS, --check PASS, byte for byte the same as the write to a new file';
  });

  await check('a compressed web copy is refused as IN', () => {
    expect(fs.existsSync(webCopy), `needs ${webCopy} from the web copy check, which did not pass`);
    const target = path.join(out, 'refused.glb');
    fresh(target);
    const r = run(webCopy, TEST_CLIPS, target, '--rig', rigMap);
    refused(r, 'the web copy as IN', ['plain copy']);
    expect(gone(target), 'the refused write left a file behind');
    const lines = [`${path.basename(webCopy)}: exit 1, "${firstError(r)}"`];
    // The shipped web export beside the stand-in, if there is one, must be refused the same way.
    const shipped = path.join(dir, 'standin.glb');
    const uses = fs.existsSync(shipped) ? (load(shipped).json.extensionsUsed ?? []).filter((e) => WEB_ONLY.includes(e)) : [];
    if (uses.length) {
      fresh(target);
      const s = run(shipped, TEST_CLIPS, target, '--rig', rigMap);
      refused(s, `${path.basename(shipped)} as IN`, ['plain copy']);
      expect(gone(target), `the refused write from ${path.basename(shipped)} left a file behind`);
      lines.push(`${path.basename(shipped)} (${uses.join(', ')}): exit 1 too`);
    } else {
      lines.push(`${path.basename(shipped)} not tried: ${fs.existsSync(shipped) ? `it uses none of ${WEB_ONLY.join(', ')}` : 'there is no such file'}`);
    }
    return lines.join('; ');
  });

  await check('sparse accessors in IN stay sparse and read right', async () => {
    const io = quietIO();
    const doc = await io.read(standin);
    let marked = 0;
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        for (const target of prim.listTargets()) {
          for (const semantic of target.listSemantics()) {
            target.getAttribute(semantic).setSparse(true);
            marked++;
          }
        }
      }
    }
    expect(marked > 0, 'the stand-in has no morph target attributes to make sparse');
    const sparseIn = path.join(out, 'sparse.glb');
    fs.rmSync(sparseIn, { force: true });
    await io.write(sparseIn, doc);
    const sparseCount = (load(sparseIn).json.accessors ?? []).filter((a) => a.sparse).length;
    expect(sparseCount > 0, `glTF-Transform wrote ${path.basename(sparseIn)} with no sparse accessors`);
    const target = path.join(out, 'sparse.clips.glb');
    fresh(target);
    const r = run(sparseIn, TEST_CLIPS, target, '--rig', rigMap);
    passes(r, 'the write from the sparse file');
    const c = run('--check', target, TEST_CLIPS, '--rig', rigMap);
    passes(c, '--check of the write from the sparse file');
    const outSparse = (load(target).json.accessors ?? []).filter((a) => a.sparse).length;
    expect(outSparse === sparseCount, `IN has ${plural(sparseCount, 'sparse accessor')} and OUT has ${outSparse}`);
    return `${plural(marked, 'morph target attribute')} marked sparse, ${plural(sparseCount, 'sparse accessor')} in IN and in OUT; PASS, ${lineOf(r, 'read back:')}; --check PASS`;
  });

  await check("--keep keeps IN's other animations as they were", () => {
    const file = path.join(out, 'keep.glb');
    fresh(file);
    const r = run(standin, TEST_CLIPS, file, '--rig', rigMap, '--keep');
    passes(r, 'the --keep write');
    const inG = load(standin);
    const outG = load(file);
    const others = names(inG).filter((n) => !MODULE.includes(n));
    expect(others.length > 0, `${path.basename(standin)} has no animations the module does not make, so --keep has nothing to keep`);
    const want = [...others, ...MODULE];
    const got = names(outG);
    expect(deepEqual(got, want), `--keep wrote [${got.join(', ')}], want [${want.join(', ')}]`);
    const inAnims = readAnimations(inG);
    const outAnims = readAnimations(outG);
    const misses = others.flatMap((n) => compareAnimation(inG, inAnims.find((a) => a.name === n), outG, outAnims.find((a) => a.name === n)));
    expect(misses.length === 0, `kept animations changed: ${misses.slice(0, 3).join('; ')}`);
    const c = run('--check', file, TEST_CLIPS, '--rig', rigMap);
    passes(c, '--check of the --keep file');
    return `[${got.join(', ')}]; ${others.join(', ')} the same as IN's, key for key; --check PASS`;
  });

  await check('--only fold writes fold and keeps the rest from IN', () => {
    const file = path.join(out, 'only-fold.glb');
    fresh(file);
    const r = run(standin, TEST_CLIPS, file, '--rig', rigMap, '--only', 'fold');
    passes(r, 'the --only fold write');
    const notes = r.out.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('note:') && l.includes('was kept from IN (--only)'));
    expect(notes.length > 0, `the --only write gave no note about the module's clips it kept from IN; it printed: ${tail(r)}`);
    const inG = load(standin);
    const want = [...names(inG).filter((n) => !MODULE.includes(n)), ...MODULE];
    const got = names(load(file));
    expect(deepEqual(got, want), `--only fold wrote [${got.join(', ')}], want [${want.join(', ')}]`);
    const rep = path.join(out, 'only-fold.check.json');
    fs.rmSync(rep, { force: true });
    const c = run('--check', file, TEST_CLIPS, '--rig', rigMap, '--report', rep);
    expect(c.code === 1, `--check of ${path.basename(file)} exited ${c.code}; IN's own idle, drive and unfold are not the module's, so it should miss them`);
    const misses = readJson(rep).misses ?? [];
    const onFold = misses.filter((m) => m.startsWith('clip "fold"'));
    expect(misses.length > 0 && onFold.length === 0, `--check should miss the clips kept from IN and not fold; fold misses: ${onFold.slice(0, 2).join('; ') || 'none'}`);
    const clipsMissed = [...new Set(misses.map((m) => /^clip "([^"]+)"/.exec(m)?.[1] ?? '(other)'))];
    return `[${got.join(', ')}]; ${plural(notes.length, 'note')} about clips kept from IN; --check exits 1 with ${plural(misses.length, 'miss', 'misses')} in ${clipsMissed.join(', ')}, none in fold`;
  });

  await check('a plain CLIPS list (no makeClips) writes and checks', () => {
    const file = path.join(out, 'plain-clips.mjs');
    fs.writeFileSync(file, [
      "// plain-clips.mjs: written by write_clips.mjs --selftest. A plain CLIPS list in sample_clips.mjs's format, with no",
      '// makeClips, no noKeys and no rig map.',
      `import { quat } from ${JSON.stringify(LIB_URL)};`,
      '',
      'export const CLIPS = [',
      "  { name: 'nod', length: 1, loop: true, fn: (t) => ({ cowl: { rotation: quat.axis([1, 0, 0], 10 * Math.sin(2 * Math.PI * t)) } }) },",
      '];',
      '',
    ].join('\n'));
    const target = path.join(out, 'plain-clips.glb');
    fresh(target);
    const r = run(standin, file, target);
    passes(r, 'the write from a CLIPS list');
    const c = run('--check', target, file);
    passes(c, '--check against the CLIPS list');
    const got = names(load(target));
    expect(deepEqual(got, ['nod']), `the file has [${got.join(', ')}], not [nod]`);
    return `[${got.join(', ')}]: ${lineOf(r, 'nod ').replace(/\s+/g, ' ')}; --check PASS`;
  });

  await check('an explicit joints list keys only those joints', () => {
    const module = (name, what, clip) => {
      const file = path.join(out, `${name}.mjs`);
      fs.writeFileSync(file, [
        `// ${name}.mjs: written by write_clips.mjs --selftest; ${what}.`,
        `import { quat } from ${JSON.stringify(LIB_URL)};`,
        '',
        'export function makeClips(rig) {',
        `  return { noKeys: ['gearling.standin'], joints: ['body', 'cowl'], clips: [${clip}] };`,
        '}',
        '',
      ].join('\n'));
      return file;
    };
    const good = module('joints-two', 'joints names body and cowl, and the clip turns the cowl', `{ name: 'sway', length: 1, loop: true, fn: (t) => ({ cowl: { rotation: quat.mul(rig.rest('cowl').rotation, quat.axis([1, 0, 0], 5 * Math.sin(2 * Math.PI * t))) } }) }`);
    const target = path.join(out, 'joints-two.glb');
    fresh(target);
    const r = run(standin, good, target);
    passes(r, 'the write with joints [body, cowl]');
    const c = run('--check', target, good);
    passes(c, '--check with joints [body, cowl]');
    const sway = readAnimations(load(target)).find((a) => a.name === 'sway');
    const got = sway.channels.map((ch) => `${ch.nodeName} ${ch.path}${ch.interp === 'STEP' ? ' (STEP)' : ''}`);
    const want = ['body translation (STEP)', 'body rotation (STEP)', 'cowl translation (STEP)', 'cowl rotation'];
    expect(deepEqual(got, want), `"sway" has the channels [${got.join(', ')}], want [${want.join(', ')}]`);
    const bad = module('fail-joints', 'a module the writer must refuse (it keys boom, which joints leaves out)', `{ name: 'reach', length: 1, loop: false, fn: (t) => ({ boom: { rotation: quat.axis([0, 1, 0], 10 * t) } }) }`);
    const badTarget = path.join(out, 'fail-joints.glb');
    fresh(badTarget);
    const b = run(standin, bad, badTarget);
    refused(b, 'fail-joints', ['"boom"', 'not in joints']);
    expect(gone(badTarget), 'fail-joints: the refused write left a file behind');
    return `"sway" has ${got.join(', ')}; --check PASS; keying boom outside joints exits 1: ${firstError(b)}`;
  });

  await check("the stand-in's folder is unchanged", () => {
    const after = hashFolder();
    const files = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
    const changed = files.filter((f) => before[f] !== after[f]);
    expect(changed.length === 0, `these files in ${dir} changed while the selftest ran: ${changed.join(', ')}. The selftest writes only in ${out}; another job working in that folder may have changed them, so run it again`);
    return `${plural(files.length, 'file')} hashed before and after (${files.join(', ')}); none changed`;
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) process.exitCode = await main(process.argv.slice(2));
