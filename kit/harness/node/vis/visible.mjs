// What the camera sees, and what lies inside what, worked out by the harness itself from what state() reports
// against the kit's collision shapes (kit/m1-roost.yaml gates G5 and G10; kit/m1-scoring.yaml feel.measures, the
// movement and contact measures; kit/harness/DESIGN.md §9.2, gaps 44, 58 and 59). Engine free: a BVH of
// triangles and Möller–Trumbore rays (bvh.mjs).
//
//   loadScene(kit, assetsDir)          → Scene: every .collision node at its place node (the bakery's at
//                                        place.bakery, the door's own shape among them), the ground's at its
//                                        origin, each perch's at its perch spot (kit data `colliders`, with what
//                                        moves in play: colliders[].moves), the Gearlings' own collision shapes
//                                        and the capsules
//   standInScene(world)                → Scene from the mock build's dist/world.json (its stand-in solids, TEST
//                                        VALUES), for runs of the stand-in build while kit data is a placeholder
//   visible(scene, state, points, { exclude })   → boolean[] (§9.2)
//   viewLeftOut(scene)                 → the ids G10's ray caster leaves out: what moves in play, the bakery's
//                                        door leaf and the barrel (gates.list[G10-feel].check, gap 44)
//   contactShapes(scene)               → the shapes the contact measure measures against: all but the barrel,
//                                        the moving parts (the door) and the trellis (feel.measures.list[G15-contact])
//   inView(camera, point)              → inside the view frustum and beyond near (G5's "on screen")
//   depthIn(object, p), segmentDepth(object, a, b)   → how far inside a closed shape (gap 59; 0 = outside)
//   surfaceBelow(scene, x, z, fromY, objects)        → the first surface a ray straight down meets
//   groundTop(scene, x, z)             → the top of haven-ground.collision at x, z (gap 58)
//
// The working answers (the 2 cm slack) come from report/gap-numbers.json, never from code.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allHits, anyHit, buildBvh, firstHit, nearestDistance, windingNumber } from './bvh.mjs';
import { findNode, identity, invert, multiply, nodeTriangles, poseMatrix, readGltf, transformPoint, worldMatrices } from './gltf.mjs';

const GAP_NUMBERS = fileURLToPath(new URL('../report/gap-numbers.json', import.meta.url));
const REPO_DIR = fileURLToPath(new URL('../../../../', import.meta.url));

export class SceneUnavailable extends Error {
  constructor(missing) {
    super(`the harness can't work out visibility or contact: ${missing.join('; ')}`);
    this.name = 'SceneUnavailable';
    this.missing = missing;
  }
}

/** The harness's working answers (gap-numbers.json): { name: value }. */
export function gapNumbers(path = GAP_NUMBERS) {
  const doc = JSON.parse(readFileSync(path, 'utf8'));
  return Object.fromEntries(Object.entries(doc.numbers ?? {}).map(([k, v]) => [k, v.value]));
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};
export const geom = { sub, add, scale, dot, cross, len, norm };

// Two fixed ray directions for the inside test, chosen to meet no axis-aligned edge squarely.
const DIR_A = norm([0.31893, 0.90772, 0.27244]);
const DIR_B = norm([-0.70712, 0.15433, 0.69014]);

function boundsOf(tris) {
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

/**
 * One scene object. moves: what it moves with in play (kit data colliders[].moves: 'door', 'barrel' or null).
 * G10's ray caster leaves out what moves (the bakery's door leaf and the barrel: state() reports neither's pose),
 * and the contact measure leaves out the barrel, the moving parts and the trellis.
 */
function makeObject(index, { id, kind, node = null, place = null, tris, moves = null }) {
  const t = Float64Array.from(tris);
  const { lo, hi } = boundsOf(t);
  const moving = moves !== null || kind === 'barrel';
  return { index, id, kind, node, place, moves, tris: t, lo, hi, count: t.length / 9, bvh: buildBvh(t), leftOutView: moving, leftOutContact: moving || kind === 'trellis' };
}

function finishScene(scene) {
  const all = [];
  const objs = [];
  for (const o of scene.objects) {
    for (let i = 0; i < o.tris.length; i++) all.push(o.tris[i]);
    for (let k = 0; k < o.count; k++) objs.push(o.index);
  }
  scene.all = buildBvh(all, objs);
  scene.byId = new Map(scene.objects.map((o) => [o.id, o]));
  scene.ground = scene.objects.find((o) => o.kind === 'ground') ?? null;
  return scene;
}

function boxTris(lo, hi) {
  const [x0, y0, z0] = lo;
  const [x1, y1, z1] = hi;
  const v = [
    [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
    [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
  ];
  // outward-wound faces
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [3, 6, 2], [3, 7, 6], [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5]];
  const out = [];
  for (const [a, b, c] of f) out.push(...v[a], ...v[b], ...v[c]);
  return out;
}

function gearlingShape(tris) {
  const t = Float64Array.from(tris);
  const { lo, hi } = boundsOf(t);
  return { tris: t, lo, hi, bvh: buildBvh(t) };
}

/** The kind of a collision node, by its node name and place (the contact measure leaves out the barrel and the trellis). */
function kindOf(node, place) {
  const base = node.replace(/\.collision$/, '');
  if (node === 'haven-ground.collision') return 'ground';
  if (typeof place === 'string' && place.startsWith('perch-spot.')) return 'perch';
  if (place === 'place.trellis' || base.startsWith('trellis')) return 'trellis';
  if (place === 'place.barrel' || base.startsWith('barrel')) return 'barrel';
  if (place === 'place.chalk-board' || base.startsWith('chalk-board')) return 'board';
  return 'solid';
}

/**
 * Loads the scene from kit data and kit/assets/ (§9.2). Every collider is placed by its place node: null is
 * the ground's own (its origin), place.<id> a node of the ground (the bakery's walls, roof, floor, furniture,
 * yard and door at place.bakery), and perch-spot.NN a node of the roost frame, itself placed by
 * place.roost-frame (Server unit item 3). Each keeps kit data's word on what it moves with in play
 * (colliders[].moves). Paths in kit data are relative to the repo; assetsDir, when given, stands in for
 * kit/assets/. Throws SceneUnavailable when kit data is a placeholder or a file is missing.
 */
export function loadScene(kit, assetsDir = null, { repoDir = REPO_DIR, numbers = gapNumbers() } = {}) {
  if (!kit) throw new SceneUnavailable(['no kit data']);
  if (kit.placeholder) throw new SceneUnavailable(['kit data is a placeholder (made while kit/assets/ or kit/routes/ was missing), so it lists no collision shapes']);
  if (!Array.isArray(kit.colliders) || !kit.colliders.length) throw new SceneUnavailable(['kit data lists no collision nodes (colliders)']);
  const unsaid = kit.colliders.filter((c) => !('moves' in c)).map((c) => c.node);
  if (unsaid.length) throw new SceneUnavailable([`kit data doesn't say whether ${unsaid.slice(0, 3).join(', ')} move in play (colliders[].moves), so G10's view and the contact measure can't leave out the door and the barrel`]);
  const resolvePath = (rel) => {
    if (assetsDir && rel.startsWith('kit/assets/')) return join(assetsDir, ...rel.slice('kit/assets/'.length).split('/'));
    return join(repoDir, ...rel.split('/'));
  };
  const files = new Map();
  const file = (rel) => {
    if (!files.has(rel)) {
      const abs = resolvePath(rel);
      if (!existsSync(abs)) throw new SceneUnavailable([`${rel} is missing (${abs})`]);
      const g = readGltf(abs);
      files.set(rel, { g, world: worldMatrices(g.json) });
    }
    return files.get(rel);
  };
  const nodeWorld = (rel, name) => {
    const f = file(rel);
    const i = findNode(f.g.json, name);
    if (i < 0) throw new SceneUnavailable([`${rel} has no node ${name}`]);
    return f.world[i] ?? identity();
  };
  const groundRel = kit.colliders.find((c) => c.place === null)?.gltf;
  if (!groundRel) throw new SceneUnavailable(['kit data has no collider of the ground itself (place null)']);
  const placeRel = (id) => kit.colliders.find((c) => c.place === `place.${id}`)?.gltf ?? null;
  const placeCache = new Map();
  const placeMatrix = (place) => {
    if (place === null || place === 'ground') return identity();
    if (placeCache.has(place)) return placeCache.get(place);
    let m;
    if (place.startsWith('place.')) m = nodeWorld(groundRel, place);
    else if (place.startsWith('perch-spot.')) {
      const frameRel = placeRel('roost-frame');
      if (!frameRel) throw new SceneUnavailable([`no roost-frame file in kit data's colliders, so ${place} can't be placed`]);
      m = multiply(placeMatrix('place.roost-frame'), nodeWorld(frameRel, place));
    } else throw new SceneUnavailable([`kit data names an unknown place ${place}`]);
    placeCache.set(place, m);
    return m;
  };
  const perchIds = kit.ids?.perches ?? [];
  const objects = [];
  const taken = new Set();
  for (const c of kit.colliders) {
    const f = file(c.gltf);
    const ni = findNode(f.g.json, c.node);
    if (ni < 0) throw new SceneUnavailable([`${c.gltf} has no node ${c.node}`]);
    const tris = nodeTriangles(f.g, ni, placeMatrix(c.place));
    const kind = kindOf(c.node, c.place);
    let id = c.node.replace(/\.collision$/, '');
    if (kind === 'perch') {
      const k = Number(/(\d+)$/.exec(c.place)?.[1]);
      id = perchIds[k - 1] ?? `perch@${c.place}`;
    }
    if (taken.has(id)) id = `${id}@${c.place ?? 'ground'}`;
    taken.add(id);
    objects.push(makeObject(objects.length, { id, kind, node: c.node, place: c.place, tris, moves: c.moves ?? null }));
  }
  const missing = [];
  const gearlings = new Map();
  for (const [gid, e] of Object.entries(kit.shapes?.gearlings ?? {})) {
    const f = file(e.gltf);
    const root = findNode(f.g.json, gid);
    const col = findNode(f.g.json, e.node);
    if (root < 0 || col < 0) {
      missing.push(`${e.gltf} lacks ${root < 0 ? gid : e.node}`);
      continue;
    }
    const inv = invert(f.world[root] ?? identity());
    gearlings.set(gid, gearlingShape(nodeTriangles(f.g, col, inv ?? identity())));
  }
  for (const gid of kit.ids?.gearlings ?? []) if (!gearlings.has(gid)) missing.push(`no collision shape for ${gid} (kit data shapes.gearlings)`);
  return finishScene({
    source: 'kit',
    objects,
    gearlings,
    defaultGearling: null,
    capsules: { tassel: kit.shapes?.tassel ?? null, rafi: kit.shapes?.rafi ?? null, player: kit.shapes?.player ?? null },
    fixedCapsules: [],
    numbers,
    missing,
  });
}

/**
 * The stand-in scene from the mock build's dist/world.json (format m1-mock-world/1): its solids (TEST VALUES,
 * named after the kit's collision nodes, already placed, each with kit data's moves), the barrel as a capsule
 * standing at its anchor and each Gearling as the world's box. For runs of the stand-in build only
 * (--stand-in-scene).
 */
export function standInScene(world, { numbers = gapNumbers() } = {}) {
  if (!world || world.format !== 'm1-mock-world/1' || !Array.isArray(world.solids)) throw new SceneUnavailable(["the stand-in scene isn't an m1-mock-world/1 world.json"]);
  const objects = [];
  for (const s of world.solids) {
    const kind = s.role === 'ground' ? 'ground' : s.role === 'perch' ? 'perch' : s.role === 'trellis' ? 'trellis' : s.role === 'barrel' ? 'barrel' : s.id === 'chalk-board' ? 'board' : 'solid';
    objects.push(makeObject(objects.length, { id: s.id, kind, node: s.node ?? null, place: null, tris: s.tris, moves: s.moves ?? null }));
  }
  const gb = world.gearling_box;
  const box = gb ? gearlingShape(boxTris(gb.lo, gb.hi)) : null;
  const fixedCapsules = world.barrel ? [{ id: 'barrel', kind: 'barrel', moves: 'barrel', shape: { r: world.barrel.r, h: world.barrel.h, base: 'feet' }, at: world.barrel.at }] : [];
  return finishScene({
    source: 'stand-in',
    objects,
    gearlings: new Map(),
    defaultGearling: box,
    capsules: { tassel: world.shapes?.tassel ?? null, rafi: world.shapes?.rafi ?? null, player: world.shapes?.player ?? null },
    fixedCapsules,
    numbers,
    missing: box ? [] : ['the stand-in world has no gearling_box'],
  });
}

/** A Gearling's collision shape (posed by its body), or null. */
export function gearlingOf(scene, id) {
  return scene.gearlings.get(id) ?? scene.defaultGearling ?? null;
}

// ---- inside, depth and surfaces (gaps 58 and 59) ---------------------------------------------------------------

function inBox(p, lo, hi, pad = 0) {
  return p[0] >= lo[0] - pad && p[0] <= hi[0] + pad && p[1] >= lo[1] - pad && p[1] <= hi[1] + pad && p[2] >= lo[2] - pad && p[2] <= hi[2] + pad;
}

function signedCrossings(bvh, p, d) {
  let w = 0;
  for (const h of allHits(bvh, p, d)) w += h.sign;
  return w;
}

/**
 * Whether p is inside a closed shape: its winding number above 0.5 (gap 59). For a closed mesh the signed
 * crossings along any ray give the winding number; two rays that disagree (one met an edge) are settled by
 * the full generalized winding number.
 */
export function isInside(object, p) {
  if (!inBox(p, object.lo, object.hi, 1e-9)) return false;
  const a = Math.abs(signedCrossings(object.bvh, p, DIR_A));
  const b = Math.abs(signedCrossings(object.bvh, p, DIR_B));
  if (a === b) return a > 0.5;
  return windingNumber(object.tris, p) > 0.5;
}

/** How far p lies inside a closed shape: its distance to the nearest surface when inside, else 0 (a point on a surface counts as outside). */
export function depthIn(object, p) {
  if (!isInside(object, p)) return 0;
  return nearestDistance(object.bvh, p);
}

/** The deepest a straight line from a to b passes inside the shape, sampled every `step` metres (1 mm by default). */
export function segmentDepth(object, a, b, step = 0.001) {
  const lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
  const hi = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
  if (hi[0] < object.lo[0] || lo[0] > object.hi[0] || hi[1] < object.lo[1] || lo[1] > object.hi[1] || hi[2] < object.lo[2] || lo[2] > object.hi[2]) return 0;
  const l = len(sub(b, a));
  const n = Math.max(1, Math.ceil(l / step));
  let worst = 0;
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    const p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    if (!inBox(p, object.lo, object.hi, 1e-9)) continue;
    const d = depthIn(object, p);
    if (d > worst) worst = d;
  }
  return worst;
}

/** A triangle's slope from level, in degrees (0 flat, 90 a wall). */
function triSlopeDeg(tris, i) {
  const b = i * 9;
  const n = cross([tris[b + 3] - tris[b], tris[b + 4] - tris[b + 1], tris[b + 5] - tris[b + 2]], [tris[b + 6] - tris[b], tris[b + 7] - tris[b + 1], tris[b + 8] - tris[b + 2]]);
  const l = len(n);
  return l > 0 ? (Math.acos(Math.min(1, Math.abs(n[1]) / l)) * 180) / Math.PI : 90;
}

/**
 * The first surface a ray straight down from (x, fromY, z) meets among `objects` (default: every object):
 * { y, object, slope_deg } or null (slope_deg: the slope of the triangle it meets).
 */
export function surfaceBelow(scene, x, z, fromY, objects = null) {
  const list = objects ?? scene.objects;
  let best = null;
  for (const o of list) {
    if (x < o.lo[0] || x > o.hi[0] || z < o.lo[2] || z > o.hi[2] || o.lo[1] > fromY) continue;
    const h = firstHit(o.bvh, [x, fromY, z], [0, -1, 0]);
    if (h.object >= 0 && (!best || fromY - h.t > best.y)) best = { y: fromY - h.t, object: o, tri: h.tri };
  }
  if (best) best.slope_deg = best.tri >= 0 ? triSlopeDeg(best.object.tris, best.tri) : null;
  return best;
}

/** The top of haven-ground.collision at x, z: the first surface a ray straight down from above its highest point meets (gap 58), or null. */
export function groundTop(scene, x, z) {
  const g = scene.ground;
  if (!g) return null;
  const from = g.hi[1] + 1;
  const h = firstHit(g.bvh, [x, from, z], [0, -1, 0]);
  return h.object >= 0 ? from - h.t : null;
}

// ---- the camera and visibility (§9.2) ----------------------------------------------------------------------------

/** The camera's frame from state().camera: { o, f, r, u, tanY, tanX, near }. */
export function cameraFrame(cam) {
  const o = cam.position;
  const f = norm(sub(cam.target, o));
  let r = cross(f, cam.up ?? [0, 1, 0]);
  if (len(r) < 1e-9) r = cross(f, [0, 0, 1]);
  r = norm(r);
  const u = cross(r, f);
  const tanY = Math.tan((cam.fov * Math.PI) / 360);
  return { o, f, r, u, tanY, tanX: tanY * cam.aspect, near: cam.near };
}

/** Whether a point is inside the view frustum and beyond near. */
export function inFrame(cf, p) {
  const v = sub(p, cf.o);
  const z = dot(v, cf.f);
  if (!(z > cf.near)) return false;
  return Math.abs(dot(v, cf.r)) <= z * cf.tanX && Math.abs(dot(v, cf.u)) <= z * cf.tanY;
}

export function inView(camera, p) {
  return inFrame(cameraFrame(camera), p);
}

/** Whether the camera state has what the frustum needs. */
export function cameraOk(cam) {
  const v3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  return !!cam && v3(cam.position) && v3(cam.target) && Number.isFinite(cam.fov) && Number.isFinite(cam.aspect) && Number.isFinite(cam.near);
}

/** A ray against a capsule from a to b of radius r: t ≥ 0 of the first hit, or Infinity. */
function rayCapsule(o, d, a, b, r) {
  const ba = sub(b, a);
  const oa = sub(o, a);
  const baba = dot(ba, ba);
  const bard = dot(ba, d);
  const baoa = dot(ba, oa);
  const rdoa = dot(d, oa);
  const oaoa = dot(oa, oa);
  const A = baba - bard * bard;
  let best = Infinity;
  if (Math.abs(A) > 1e-12) {
    const B = baba * rdoa - baoa * bard;
    const C = baba * oaoa - baoa * baoa - r * r * baba;
    const h = B * B - A * C;
    if (h >= 0) {
      const t = (-B - Math.sqrt(h)) / A;
      const y = baoa + t * bard;
      if (t >= 0 && y > 0 && y < baba) best = t;
    }
  }
  for (const c of [a, b]) {
    const oc = sub(o, c);
    const B2 = dot(d, oc);
    const C2 = dot(oc, oc) - r * r;
    const h2 = B2 * B2 - C2;
    if (h2 >= 0) {
      const t = -B2 - Math.sqrt(h2);
      if (t >= 0 && t < best) best = t;
    }
  }
  return best;
}

/** The capsule of a fixed shape ({ r, h, base: 'feet' | 'centre' }) at a position: its two ends and radius. */
export function capsuleAt(shape, p) {
  const y0 = shape.base === 'centre' ? p[1] - shape.h / 2 : p[1];
  const r = Math.min(shape.r, shape.h / 2);
  return { a: [p[0], y0 + r, p[2]], b: [p[0], y0 + shape.h - r, p[2]], r };
}

/** The pose matrix of a body (test_hook.frame: a turn about +Y from +Z toward +X, then a move). */
export function bodyPose(body) {
  return poseMatrix(body.position, body.facing ?? 0);
}

/** The moving occluders in one state: each Gearling's shape at its body, the Tassel, Rafi and player capsules. */
function movers(scene, s) {
  const out = [];
  for (const b of s.bodies ?? []) {
    if (!b || !Array.isArray(b.position)) continue;
    if (b.id === 'tassel' || b.id === 'rafi') {
      const shape = scene.capsules[b.id];
      if (shape) out.push({ id: b.id, kind: 'capsule', ...capsuleAt(shape, b.position) });
      continue;
    }
    const g = gearlingOf(scene, b.id);
    if (!g) continue;
    const pose = bodyPose(b);
    const inv = invert(pose);
    out.push({ id: b.id, kind: 'mesh', shape: g, pose, inv, lo: null });
  }
  if (s.player && Array.isArray(s.player.position) && scene.capsules.player) out.push({ id: 'player', kind: 'capsule', ...capsuleAt(scene.capsules.player, s.player.position) });
  for (const c of scene.fixedCapsules) out.push({ id: c.id, kind: 'capsule', ...capsuleAt(c.shape, c.at) });
  return out;
}

function moverHit(m, o, d, maxT) {
  if (m.kind === 'capsule') return rayCapsule(o, d, m.a, m.b, m.r) < maxT;
  // into the body's own frame: a turn and a move, so distances stay the same
  const lo = transformPoint(m.inv, o);
  const tip = transformPoint(m.inv, add(o, d));
  const ld = sub(tip, lo);
  return anyHit(m.shape.bvh, lo, ld, maxT);
}

/**
 * §9.2's visible(): for each point, whether it is in the frustum, beyond near, and nothing is hit before it
 * (with the slack of gap-numbers vis_slack_m). exclude: ids left out of the occluders: scene objects (a
 * perch's own solid), bodies (a Gearling's own shape) or 'player' (its own capsule, for its own points).
 */
export function visible(scene, s, points, { exclude = [] } = {}) {
  if (!cameraOk(s?.camera)) return points.map(() => false);
  const cf = cameraFrame(s.camera);
  const skipIds = new Set(exclude);
  const skipObjects = new Set(scene.objects.filter((o) => skipIds.has(o.id)).map((o) => o.index));
  const occ = movers(scene, s).filter((m) => !skipIds.has(m.id));
  const slack = scene.numbers.vis_slack_m;
  return points.map((p) => {
    if (!inFrame(cf, p)) return false;
    const v = sub(p, cf.o);
    const dist = len(v);
    const d = [v[0] / dist, v[1] / dist, v[2] / dist];
    const maxT = dist - slack;
    if (maxT <= 0) return true;
    if (anyHit(scene.all, cf.o, d, maxT, skipObjects.size ? skipObjects : undefined)) return false;
    for (const m of occ) if (moverHit(m, cf.o, d, maxT)) return false;
    return true;
  });
}

/**
 * The ids G10's ray caster leaves out (gates.list[G10-feel].check[1], gap 44): every scene object that moves in
 * play (the bakery's door leaf, the barrel) and the stand-in's barrel capsule. state() reports neither's pose,
 * and a build may stand the door open or tip the barrel over. Passed to visible() as `exclude`.
 */
export function viewLeftOut(scene) {
  return [...scene.objects.filter((o) => o.leftOutView).map((o) => o.id), ...scene.fixedCapsules.filter((c) => c.moves).map((c) => c.id)];
}

/** The shapes the contact measure measures against: every scene object but the barrel, the moving parts (the door) and the trellis. */
export function contactShapes(scene) {
  return scene.objects.filter((o) => !o.leftOutContact);
}

/** The scene object for a solid of kit/routes/g14.json ({ id, node, place }): by node and place, or by node alone in the stand-in. */
export function objectForSolid(scene, solid) {
  const place = solid.place === 'ground' ? null : solid.place ?? null;
  return (
    scene.objects.find((o) => o.node === solid.node && (scene.source === 'stand-in' || o.place === place)) ??
    scene.objects.find((o) => o.id === solid.id) ??
    null
  );
}

/** The deepest any of `points` lies inside any of `objects`: { depth, object, point } (depth 0 when none is inside). */
export function deepestIn(objects, points) {
  let best = { depth: 0, object: null, point: null };
  for (const p of points) {
    if (!Array.isArray(p) || p.length !== 3) continue;
    for (const o of objects) {
      if (!inBox(p, o.lo, o.hi, 1e-9)) continue;
      const d = depthIn(o, p);
      if (d > best.depth) best = { depth: d, object: o, point: p };
    }
  }
  return best;
}
