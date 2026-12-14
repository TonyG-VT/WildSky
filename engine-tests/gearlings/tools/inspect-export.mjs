#!/usr/bin/env node
// What an export did to a Gearling file, measured value by value against the file it was made from.
//
//   node engine-tests/gearlings/tools/inspect-export.mjs SOURCE.glb OUT.glb [--json]
//
// Reads both files with gltf-transform (meshopt decoded, quantized values turned back into floats) and the raw JSON of
// OUT, then reports: how each mesh attribute, morph target and animation output is stored in OUT (component type,
// normalized, meshopt mode and filter); the skin (joint names in order, inverse bind matrices); every morph target's
// POSITION and NORMAL deltas; the `weights` channel (interpolation, key times, values); node names, order and extras;
// mesh extras (targetNames); and the largest change in each. Exit 0 always: it measures, it doesn't judge.
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer/decoder';

const [srcPath, outPath] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const asJson = process.argv.includes('--json');
if (!srcPath || !outPath) {
  console.error('usage: inspect-export.mjs SOURCE.glb OUT.glb [--json]');
  process.exit(64);
}

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

function rawJson(path) {
  const b = readFileSync(path);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path}: not a GLB`);
  const len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString('utf8'));
}

const COMPONENT = { 5120: 'int8', 5121: 'uint8', 5122: 'int16', 5123: 'uint16', 5125: 'uint32', 5126: 'float32' };

function storage(g, index) {
  const a = g.accessors[index];
  const bv = a.bufferView != null ? g.bufferViews[a.bufferView] : null;
  const m = bv?.extensions?.EXT_meshopt_compression;
  return {
    type: a.type,
    component: COMPONENT[a.componentType] ?? a.componentType,
    normalized: !!a.normalized,
    count: a.count,
    meshopt: m ? `${m.mode}${m.filter ? '/' + m.filter : ''}` : null,
  };
}

function storageReport(g) {
  const out = { meshes: [], animations: [] };
  for (const mesh of g.meshes ?? []) {
    const prims = mesh.primitives.map((p) => ({
      attributes: Object.fromEntries(Object.entries(p.attributes).map(([k, i]) => [k, storage(g, i)])),
      targets: (p.targets ?? []).map((t) => Object.fromEntries(Object.entries(t).map(([k, i]) => [k, storage(g, i)]))),
      indices: p.indices != null ? storage(g, p.indices) : null,
    }));
    out.meshes.push({ name: mesh.name, weights: mesh.weights ?? null, extras: mesh.extras ?? null, prims });
  }
  for (const anim of g.animations ?? []) {
    const byPath = {};
    for (const ch of anim.channels) {
      const s = anim.samplers[ch.sampler];
      const key = `${ch.target.path}`;
      const o = storage(g, s.output);
      const t = storage(g, s.input);
      const sig = `${s.interpolation ?? 'LINEAR'} out ${o.component}${o.normalized ? ' norm' : ''}${o.meshopt ? ' meshopt ' + o.meshopt : ''}; times ${t.component}${t.meshopt ? ' meshopt ' + t.meshopt : ''}`;
      (byPath[key] ??= {})[sig] = ((byPath[key] ?? {})[sig] ?? 0) + 1;
    }
    out.animations.push({ name: anim.name, channels: anim.channels.length, byPath });
  }
  return out;
}

const docS = await io.read(srcPath);
const docO = await io.read(outPath);
const rootS = docS.getRoot();
const rootO = docO.getRoot();

const r = { source: srcPath, out: outPath };

// Nodes: names in order, extras, rest transforms.
const nodesS = rootS.listNodes();
const nodesO = rootO.listNodes();
r.nodes = {
  countSource: nodesS.length,
  countOut: nodesO.length,
  sameNamesInOrder: nodesS.length === nodesO.length && nodesS.every((n, i) => n.getName() === nodesO[i].getName()),
  namesOut: nodesO.map((n) => n.getName()),
  extrasDiffer: [],
  restTransformMaxDiff: 0,
  parentsDiffer: [],
};
const parentName = (n) => n.getParentNode()?.getName() ?? null;
for (let i = 0; i < Math.min(nodesS.length, nodesO.length); i++) {
  const a = nodesS[i], b = nodesO[i];
  if (JSON.stringify(a.getExtras()) !== JSON.stringify(b.getExtras())) r.nodes.extrasDiffer.push({ node: a.getName(), source: a.getExtras(), out: b.getExtras() });
  if (parentName(a) !== parentName(b)) r.nodes.parentsDiffer.push({ node: a.getName(), source: parentName(a), out: parentName(b) });
  for (const [x, y] of [[a.getTranslation(), b.getTranslation()], [a.getRotation(), b.getRotation()], [a.getScale(), b.getScale()]]) {
    for (let k = 0; k < x.length; k++) r.nodes.restTransformMaxDiff = Math.max(r.nodes.restTransformMaxDiff, Math.abs(x[k] - y[k]));
  }
}
r.nodes.extrasOut = Object.fromEntries(nodesO.filter((n) => Object.keys(n.getExtras()).length).map((n) => [n.getName(), n.getExtras()]));

// Skin.
const skinS = rootS.listSkins()[0], skinO = rootO.listSkins()[0];
if (skinS && skinO) {
  const jS = skinS.listJoints().map((n) => n.getName()), jO = skinO.listJoints().map((n) => n.getName());
  const ibmS = skinS.getInverseBindMatrices().getArray(), ibmO = skinO.getInverseBindMatrices().getArray();
  let d = 0;
  for (let i = 0; i < ibmS.length; i++) d = Math.max(d, Math.abs(ibmS[i] - ibmO[i]));
  r.skin = {
    name: skinO.getName(),
    joints: jO.length,
    sameJointsInOrder: JSON.stringify(jS) === JSON.stringify(jO),
    skeletonRoot: skinO.getSkeleton()?.getName() ?? null,
    ibmMaxDiff: d,
    ibmCount: ibmO.length / 16,
  };
}

// Meshes: base attributes and morph targets, value by value.
function maxDiff(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
  return d;
}
function attrArray(acc) {
  const n = acc.getCount(), s = acc.getElementSize(), out = new Float64Array(n * s), el = [];
  for (let i = 0; i < n; i++) { acc.getElement(i, el); for (let k = 0; k < s; k++) out[i * s + k] = el[k]; }
  return out;
}
function maxAngleDeg(a, b) {
  let worst = 0;
  for (let i = 0; i < a.length; i += 3) {
    const la = Math.hypot(a[i], a[i + 1], a[i + 2]), lb = Math.hypot(b[i], b[i + 1], b[i + 2]);
    if (la < 1e-9 || lb < 1e-9) continue;
    const c = (a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2]) / (la * lb);
    worst = Math.max(worst, (Math.acos(Math.min(1, Math.max(-1, c))) * 180) / Math.PI);
  }
  return worst;
}
// meshopt reorders vertices for the GPU cache, so values are compared vertex to vertex after matching each OUT vertex
// to the SOURCE vertex at the same place (within 0.1 mm) with the nearest UV, then the nearest normal, then the
// nearest morph deltas (a seam can hold vertices whose place, UV and normal are all the same and whose deltas differ,
// such as the corner of a shell that goes to two faces of the block).
function matchVertices(pS, pO) {
  const P = attrArray(pS.getAttribute('POSITION')), Q = attrArray(pO.getAttribute('POSITION'));
  const uvS = pS.getAttribute('TEXCOORD_0') ? attrArray(pS.getAttribute('TEXCOORD_0')) : null;
  const uvO = pO.getAttribute('TEXCOORD_0') ? attrArray(pO.getAttribute('TEXCOORD_0')) : null;
  const nS = pS.getAttribute('NORMAL') ? attrArray(pS.getAttribute('NORMAL')) : null;
  const nO = pO.getAttribute('NORMAL') ? attrArray(pO.getAttribute('NORMAL')) : null;
  const extra = [];
  pS.listTargets().forEach((tS, ti) => {
    const tO = pO.listTargets()[ti];
    if (!tO) return;
    for (const sem of tS.listSemantics()) {
      if (tO.getAttribute(sem)) extra.push([attrArray(tS.getAttribute(sem)), attrArray(tO.getAttribute(sem))]);
    }
  });
  const cell = 1e-3, grid = new Map();
  const k = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let i = 0; i < P.length / 3; i++) {
    const key = k(P[3 * i], P[3 * i + 1], P[3 * i + 2]);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  }
  const map = new Int32Array(Q.length / 3).fill(-1);
  let worstPos = 0, unmatched = 0;
  for (let j = 0; j < Q.length / 3; j++) {
    const x = Q[3 * j], y = Q[3 * j + 1], z = Q[3 * j + 2];
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    let best = -1, bestScore = Infinity, bestPos = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      for (const i of grid.get(`${cx + a},${cy + b},${cz + c}`) ?? []) {
        const dp = Math.hypot(P[3 * i] - x, P[3 * i + 1] - y, P[3 * i + 2] - z);
        if (dp > 1e-4) continue;
        const du = uvS && uvO ? Math.hypot(uvS[2 * i] - uvO[2 * j], uvS[2 * i + 1] - uvO[2 * j + 1]) : 0;
        const dn = nS && nO ? 1 - (nS[3 * i] * nO[3 * j] + nS[3 * i + 1] * nO[3 * j + 1] + nS[3 * i + 2] * nO[3 * j + 2]) : 0;
        let dm = 0;
        for (const [A, B] of extra) dm += Math.hypot(A[3 * i] - B[3 * j], A[3 * i + 1] - B[3 * j + 1], A[3 * i + 2] - B[3 * j + 2]);
        const score = du * 10 + dn + dp + dm * 1e-3;
        if (score < bestScore) { bestScore = score; best = i; bestPos = dp; }
      }
    }
    map[j] = best;
    if (best < 0) unmatched++;
    else worstPos = Math.max(worstPos, bestPos);
  }
  return { map, unmatched, worstPos };
}
function remapDiff(A, B, map, size, angle) {
  let worst = 0;
  for (let j = 0; j < map.length; j++) {
    const i = map[j];
    if (i < 0) continue;
    if (angle) {
      const a = [A[3 * i], A[3 * i + 1], A[3 * i + 2]], b = [B[3 * j], B[3 * j + 1], B[3 * j + 2]];
      worst = Math.max(worst, maxAngleDeg(a, b));
    } else {
      for (let k = 0; k < size; k++) worst = Math.max(worst, Math.abs(A[size * i + k] - B[size * j + k]));
    }
  }
  return worst;
}
r.meshes = [];
const meshesS = rootS.listMeshes(), meshesO = rootO.listMeshes();
for (const mS of meshesS) {
  const mO = meshesO.find((m) => m.getName() === mS.getName());
  if (!mO) { r.meshes.push({ name: mS.getName(), missingInOut: true }); continue; }
  const e = { name: mS.getName(), extrasSource: mS.getExtras(), extrasOut: mO.getExtras(), weightsOut: mO.getWeights(), prims: [] };
  mS.listPrimitives().forEach((pS, pi) => {
    const pO = mO.listPrimitives()[pi];
    const p = { vertsSource: pS.getAttribute('POSITION').getCount(), vertsOut: pO.getAttribute('POSITION').getCount(), attributes: {}, targets: [] };
    const { map, unmatched, worstPos } = matchVertices(pS, pO);
    p.unmatchedVertices = unmatched;
    p.vertexOrderKept = map.every((i, j) => i === j);
    for (const sem of pS.listSemantics()) {
      const aS = pS.getAttribute(sem), aO = pO.getAttribute(sem);
      if (!aO) { p.attributes[sem] = 'missing in out'; continue; }
      const A = attrArray(aS), B = attrArray(aO), size = aS.getElementSize();
      if (sem === 'POSITION') p.attributes[sem] = { maxAbsM: worstPos };
      else if (sem === 'NORMAL') p.attributes[sem] = { maxAngleDeg: remapDiff(A, B, map, 3, true) };
      else p.attributes[sem] = { maxAbs: remapDiff(A, B, map, size, false) };
    }
    pS.listTargets().forEach((tS, ti) => {
      const tO = pO.listTargets()[ti];
      const t = { name: (mS.getExtras()?.targetNames ?? [])[ti] ?? null };
      if (!tO) { t.missingInOut = true; p.targets.push(t); return; }
      for (const sem of tS.listSemantics()) {
        const aS = tS.getAttribute(sem), aO = tO.getAttribute(sem);
        if (!aO) { t[sem] = 'missing in out'; continue; }
        const A = attrArray(aS), B = attrArray(aO);
        let biggest = 0;
        for (let i = 0; i < A.length; i += 3) biggest = Math.max(biggest, Math.hypot(A[i], A[i + 1], A[i + 2]));
        t[sem] = { maxAbsDiff: remapDiff(A, B, map, 3, false), largestDeltaSource: biggest };
      }
      t.semanticsOut = tO.listSemantics();
      p.targets.push(t);
    });
    e.prims.push(p);
  });
  r.meshes.push(e);
}

// Animations: every channel, keys and values; the weights channel in full.
r.animations = [];
const animsO = rootO.listAnimations();
for (const aS of rootS.listAnimations()) {
  const aO = animsO.find((a) => a.getName() === aS.getName());
  if (!aO) { r.animations.push({ name: aS.getName(), missingInOut: true }); continue; }
  const e = { name: aS.getName(), channelsSource: aS.listChannels().length, channelsOut: aO.listChannels().length, worst: {}, weights: null, interpolationChanged: [] };
  const key = (c) => `${c.getTargetNode()?.getName()}|${c.getTargetPath()}`;
  const outByKey = new Map(aO.listChannels().map((c) => [key(c), c]));
  for (const cS of aS.listChannels()) {
    const cO = outByKey.get(key(cS));
    const path = cS.getTargetPath();
    if (!cO) { (e.missing ??= []).push(key(cS)); continue; }
    const sS = cS.getSampler(), sO = cO.getSampler();
    if (sS.getInterpolation() !== sO.getInterpolation()) e.interpolationChanged.push({ channel: key(cS), source: sS.getInterpolation(), out: sO.getInterpolation() });
    const tS = sS.getInput().getArray(), tO = sO.getInput().getArray();
    const vS = sS.getOutput().getArray(), vO = sO.getOutput().getArray();
    const w = (e.worst[path] ??= { keysChanged: 0, timesMaxDiff: 0, valuesMaxDiff: 0 });
    if (tS.length !== tO.length || vS.length !== vO.length) { w.keysChanged++; continue; }
    w.timesMaxDiff = Math.max(w.timesMaxDiff, maxDiff(tS, tO));
    if (path === 'rotation') {
      // Angle between quaternions, in degrees (q and -q are the same turn).
      let worst = 0;
      for (let i = 0; i < vS.length; i += 4) {
        const dot = Math.abs(vS[i] * vO[i] + vS[i + 1] * vO[i + 1] + vS[i + 2] * vO[i + 2] + vS[i + 3] * vO[i + 3]);
        const ls = Math.hypot(vS[i], vS[i + 1], vS[i + 2], vS[i + 3]) * Math.hypot(vO[i], vO[i + 1], vO[i + 2], vO[i + 3]);
        worst = Math.max(worst, (2 * Math.acos(Math.min(1, dot / ls)) * 180) / Math.PI);
      }
      w.valuesMaxDiff = Math.max(w.valuesMaxDiff, worst);
      w.unit = 'degrees';
    } else {
      w.valuesMaxDiff = Math.max(w.valuesMaxDiff, maxDiff(vS, vO));
      w.unit = path === 'weights' ? 'weight' : path === 'translation' ? 'metres' : 'scale';
    }
    if (path === 'weights') {
      e.weights = {
        node: cO.getTargetNode()?.getName(),
        interpolationSource: sS.getInterpolation(),
        interpolationOut: sO.getInterpolation(),
        keysSource: tS.length,
        keysOut: tO.length,
        valuesSource: Array.from(vS).length,
        valuesOut: Array.from(vO).length,
        first: vO[0],
        last: vO[vO.length - 1],
        valuesMaxDiff: maxDiff(vS, vO),
      };
    }
  }
  r.animations.push(e);
}

r.storageOut = storageReport(rawJson(outPath));
r.extensionsUsedOut = rawJson(outPath).extensionsUsed ?? [];

if (asJson) {
  console.log(JSON.stringify(r, null, 1));
} else {
  console.log(JSON.stringify(r, null, 1));
}
