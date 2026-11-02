// What the camera sees, worked out by the harness itself (kit/m1-roost.yaml gates G1, G5 and G10;
// kit/harness/DESIGN.md §9.2): rays from state().camera to sample points, over the kit's collision meshes and
// fixed shapes for the moving bodies.
//
//   loadScene(kit, assetsDir)  → Scene: every .collision node at its place.* node, plus a perch at each perch spot
//   visible(scene, state, points, { exclude })  → boolean[]
//   inView(camera, point)      → whether a point is inside the view frustum (G5's "on screen")
//   samplePoints(scene, state, what)  → the points sampled on a perch, a Gearling, the tally or the player

import { basename, join } from 'node:path';
import { existsSync } from 'node:fs';
import { anyHit, buildBvh } from './bvh.mjs';
import { boundsOf, findNode, identity, invert, invertRigid, multiply, nodeTriangles, poseMatrix, readGltf, transformPoint, worldMatrices } from './gltf.mjs';

export class SceneUnavailable extends Error {
  constructor(missing) {
    super(`the harness can't work out visibility: ${missing.join('; ')}`);
    this.missing = missing;
  }
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
};

/** Points on the surface of an n × n × n grid over a box shrunk about its middle (§9.2: 26 for n = 3). */
export function gridSurfacePoints(lo, hi, n, shrink) {
  const c = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2);
  const h = [0, 1, 2].map((a) => ((hi[a] - lo[a]) / 2) * shrink);
  const pts = [];
  const f = (i) => (n === 1 ? 0 : (2 * i) / (n - 1) - 1);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < n; k++) {
        const surface = [i, j, k].some((x) => x === 0 || x === n - 1);
        if (!surface) continue;
        pts.push([c[0] + h[0] * f(i), c[1] + h[1] * f(j), c[2] + h[2] * f(k)]);
      }
    }
  }
  return pts;
}

/**
 * Loads the scene from kit data and kit/assets/. Throws SceneUnavailable, naming what's missing, when the
 * kit's meshes aren't there (as while kit/assets/ is a placeholder).
 */
export function loadScene(kit, assetsDir, { numbers } = {}) {
  const missing = [];
  if (!kit) throw new SceneUnavailable(['no kit data']);
  if (kit.placeholder) missing.push('kit data is a placeholder (kit/assets/ or kit/routes/ missing when m1 kit-data ran)');
  if (!assetsDir || !existsSync(assetsDir)) missing.push(`the assets folder ${assetsDir} is missing`);
  if (!Array.isArray(kit.colliders) || !kit.colliders.length) missing.push('kit data lists no collision meshes (colliders)');
  if (!Array.isArray(kit.perch_spots) || kit.perch_spots.length !== (kit.ids?.perches?.length ?? -1)) missing.push('kit data has no perch spot for every perch');
  if (!kit.shapes?.gearlings) missing.push('kit data has no Gearling shapes');
  if (!kit.areas?.tally) missing.push('kit data has no tally area');
  if (missing.length) throw new SceneUnavailable(missing);

  const cache = new Map();
  const gltf = (rel) => {
    if (!cache.has(rel)) {
      const p = join(assetsDir, rel);
      if (!existsSync(p)) throw new SceneUnavailable([`${rel} is missing from ${assetsDir}`]);
      cache.set(rel, readGltf(p));
    }
    return cache.get(rel);
  };
  const isPerchShape = (c) => (kit.shapes?.perch ? c.gltf === kit.shapes.perch.gltf && c.node === kit.shapes.perch.node : c.place === null && /^perch[.\-_]/i.test(basename(c.gltf)));

  // The place.* nodes are in the ground asset: the gltf of a collider with no place that holds them.
  const placeWorld = (name) => {
    const candidates = [kit.ground?.gltf, ...kit.colliders.filter((c) => c.place === null && !isPerchShape(c)).map((c) => c.gltf)].filter(Boolean);
    for (const rel of new Set(candidates)) {
      const g = gltf(rel);
      const i = findNode(g.json, name);
      if (i >= 0) return worldMatrices(g.json)[i];
    }
    throw new SceneUnavailable([`no ground asset holds the node ${name}`]);
  };

  const objects = [];
  const tris = [];
  const objOf = [];
  const addObject = (id, kind, t) => {
    const k = objects.length;
    objects.push({ id, kind });
    for (let i = 0; i + 8 < t.length; i += 9) {
      for (let c = 0; c < 9; c++) tris.push(t[i + c]);
      objOf.push(k);
    }
    return k;
  };

  let perchShape = null;
  for (const c of kit.colliders) {
    const g = gltf(c.gltf);
    const idx = findNode(g.json, c.node);
    if (idx < 0) throw new SceneUnavailable([`${c.gltf} has no node ${c.node}`]);
    if (isPerchShape(c)) {
      perchShape = { gltf: g, idx };
      continue;
    }
    const outer = c.place ? placeWorld(c.place) : identity();
    addObject(c.place ? c.place.replace(/^place\./, '') : `${basename(c.gltf)}#${c.node}`, 'collider', nodeTriangles(g, idx, outer));
  }
  if (!perchShape && kit.shapes?.perch) {
    const g = gltf(kit.shapes.perch.gltf);
    const idx = findNode(g.json, kit.shapes.perch.node);
    if (idx >= 0) perchShape = { gltf: g, idx };
  }
  if (!perchShape) throw new SceneUnavailable(['kit data names no perch collision shape']);
  const perchLocal = nodeTriangles(perchShape.gltf, perchShape.idx, identity());
  const perchBounds = boundsOf(perchLocal);
  const perches = kit.perch_spots.map((spot, i) => {
    const m = poseMatrix(spot, 0);
    const t = [];
    for (let k = 0; k < perchLocal.length; k += 3) t.push(...transformPoint(m, [perchLocal[k], perchLocal[k + 1], perchLocal[k + 2]]));
    const id = kit.ids.perches[i];
    addObject(id, 'perch', t);
    return { id, spot, lo: perchBounds.lo.map((v, a) => v + spot[a]), hi: perchBounds.hi.map((v, a) => v + spot[a]) };
  });

  const gearlings = new Map();
  for (const [id, shape] of Object.entries(kit.shapes.gearlings)) {
    const g = gltf(shape.gltf);
    const idx = findNode(g.json, shape.node);
    if (idx < 0) throw new SceneUnavailable([`${shape.gltf} has no node ${shape.node}`]);
    const local = nodeTriangles(g, idx, identity());
    gearlings.set(id, { bvh: buildBvh(local), bounds: boundsOf(local) });
  }

  // The tally: a grid over the chalk board's tally-area, in the area's own frame, placed by place.chalk-board.
  const area = kit.areas.tally;
  const ag = gltf(area.gltf);
  const ai = findNode(ag.json, area.node);
  if (ai < 0) throw new SceneUnavailable([`${area.gltf} has no node ${area.node}`]);
  const placer = kit.colliders.find((c) => c.gltf === area.gltf && c.place)?.place ?? kit.areas.tally.place ?? null;
  const areaNode = worldMatrices(ag.json)[ai];
  const areaWorld = multiply(placer ? placeWorld(placer) : identity(), areaNode);
  const areaInv = invert(areaNode);
  if (!areaInv) throw new SceneUnavailable([`${area.gltf} ${area.node} has a singular transform`]);
  const areaLocal = nodeTriangles(ag, ai, areaInv);
  if (!areaLocal.length) throw new SceneUnavailable([`${area.gltf} ${area.node} has no mesh to sample`]);
  const ab = boundsOf(areaLocal);
  const [cols, rows] = numbers?.tally_grid ?? [5, 3];
  const ext = [0, 1, 2].map((a) => ab.hi[a] - ab.lo[a]);
  const axes = [0, 1, 2].sort((a, b) => ext[b] - ext[a]);
  const tally = [];
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const p = [0, 1, 2].map((a) => (ab.lo[a] + ab.hi[a]) / 2);
      p[axes[0]] = ab.lo[axes[0]] + (ext[axes[0]] * (i + 0.5)) / cols;
      p[axes[1]] = ab.lo[axes[1]] + (ext[axes[1]] * (j + 0.5)) / rows;
      tally.push(transformPoint(areaWorld, p));
    }
  }

  return {
    bvh: buildBvh(tris, objOf),
    objects,
    perches,
    gearlings,
    tally,
    tallyOwner: placer ? placer.replace(/^place\./, '') : null,
    shapes: kit.shapes,
    gearlingIds: kit.ids.gearlings,
    numbers: { slack: numbers?.vis_slack_m ?? 0.02, shrink: numbers?.vis_shrink ?? 0.8, grid: numbers?.vis_grid ?? 3 },
  };
}

// ---------------------------------------------------------------------------------------------------------

function cameraBasis(cam) {
  const f = norm(sub(cam.target, cam.position));
  let r = cross(f, cam.up ?? [0, 1, 0]);
  if (len(r) < 1e-9) r = cross(f, [0, 0, 1]);
  r = norm(r);
  const u = cross(r, f);
  return { f, r, u, tanY: Math.tan(((cam.fov ?? 60) * Math.PI) / 360), aspect: cam.aspect ?? 16 / 9, near: cam.near ?? 0 };
}

/** Whether a point is inside the camera's view frustum and beyond its near plane. */
export function inView(cam, p, basis = cameraBasis(cam)) {
  const v = sub(p, cam.position);
  const z = dot(v, basis.f);
  if (!(z > basis.near)) return false;
  const y = Math.abs(dot(v, basis.u));
  const x = Math.abs(dot(v, basis.r));
  return y <= z * basis.tanY && x <= z * basis.tanY * basis.aspect;
}

/** The first t > 0 where the unit ray o + t·d enters a capsule (segment a–b, radius r), or Infinity. */
export function hitCapsule(o, d, a, b, r) {
  const ba = sub(b, a);
  const oa = sub(o, a);
  const baba = dot(ba, ba);
  const sphere = (c) => {
    const oc = sub(o, c);
    const bb = dot(d, oc);
    const cc = dot(oc, oc) - r * r;
    if (cc <= 0) return Infinity; // the ray starts inside: not an occluder
    const h = bb * bb - cc;
    if (h < 0) return Infinity;
    const t = -bb - Math.sqrt(h);
    return t > 0 ? t : Infinity;
  };
  if (baba < 1e-12) return sphere(a);
  const bard = dot(ba, d);
  const baoa = dot(ba, oa);
  const rdoa = dot(d, oa);
  const oaoa = dot(oa, oa);
  // Inside the capsule already: not an occluder.
  const tSeg = Math.min(Math.max(baoa / baba, 0), 1);
  const closest = [a[0] + ba[0] * tSeg, a[1] + ba[1] * tSeg, a[2] + ba[2] * tSeg];
  if (len(sub(o, closest)) <= r) return Infinity;
  const A = baba - bard * bard;
  let best = Infinity;
  if (A > 1e-12) {
    const B = baba * rdoa - baoa * bard;
    const C = baba * oaoa - baoa * baoa - r * r * baba;
    const h = B * B - A * C;
    if (h >= 0) {
      const t = (-B - Math.sqrt(h)) / A;
      const y = baoa + t * bard;
      if (t > 0 && y > 0 && y < baba) best = t;
    }
  }
  return Math.min(best, sphere(a), sphere(b));
}

function capsuleSegment(shape, position) {
  const { r, h, base } = shape;
  const up = Math.max(h / 2 - r, 0);
  const mid = base === 'centre' ? position[1] : position[1] + h / 2;
  return [
    [position[0], mid - up, position[2]],
    [position[0], mid + up, position[2]],
  ];
}

/**
 * Which of `points` the camera in `state` sees: inside the frustum, beyond the near plane, and with nothing
 * hit before the point (less the slack). `exclude` holds ids (perch ids, body ids, 'player') that don't hide.
 */
export function visible(scene, state, points, { exclude = [] } = {}) {
  const cam = state.camera;
  const basis = cameraBasis(cam);
  const ex = new Set(exclude);
  const skip = new Set();
  scene.objects.forEach((o, k) => {
    if (ex.has(o.id)) skip.add(k);
  });
  const movers = [];
  for (const b of state.bodies ?? []) {
    if (ex.has(b.id)) continue;
    if (b.id === 'tassel' || b.id === 'rafi') {
      const shape = scene.shapes?.[b.id];
      if (shape) movers.push({ kind: 'capsule', seg: capsuleSegment(shape, b.position), r: shape.r });
    } else if (scene.gearlings.has(b.id)) {
      const g = scene.gearlings.get(b.id);
      const pose = poseMatrix(b.position, b.facing ?? 0);
      movers.push({ kind: 'mesh', bvh: g.bvh, inv: invertRigid(pose) });
    }
  }
  if (!ex.has('player') && state.player?.position && scene.shapes?.player) {
    movers.push({ kind: 'capsule', seg: capsuleSegment(scene.shapes.player, state.player.position), r: scene.shapes.player.r });
  }
  const slack = scene.numbers.slack;
  return points.map((p) => {
    if (!inView(cam, p, basis)) return false;
    const v = sub(p, cam.position);
    const distance = len(v);
    if (distance <= slack) return true;
    const d = [v[0] / distance, v[1] / distance, v[2] / distance];
    const tMax = distance - slack;
    if (anyHit(scene.bvh, cam.position, d, tMax, skip)) return false;
    for (const m of movers) {
      if (m.kind === 'capsule') {
        if (hitCapsule(cam.position, d, m.seg[0], m.seg[1], m.r) < tMax) return false;
      } else {
        const o = transformPoint(m.inv, cam.position);
        const dl = sub(transformPoint(m.inv, [cam.position[0] + d[0], cam.position[1] + d[1], cam.position[2] + d[2]]), o);
        if (anyHit(m.bvh, o, dl, tMax)) return false;
      }
    }
    return true;
  });
}

/** The points the harness samples (§9.2). what: { perch: id } | { gearling: id } | 'tally' | 'player'. */
export function samplePoints(scene, state, what) {
  const { grid, shrink } = scene.numbers;
  if (what === 'player') return state.vis_points ?? [];
  if (what === 'tally') return scene.tally;
  if (what.perch) {
    const p = scene.perches.find((x) => x.id === what.perch);
    return p ? gridSurfacePoints(p.lo, p.hi, grid, shrink) : [];
  }
  if (what.gearling) {
    const g = scene.gearlings.get(what.gearling);
    const body = (state.bodies ?? []).find((b) => b.id === what.gearling);
    if (!g || !body) return [];
    const m = poseMatrix(body.position, body.facing ?? 0);
    return gridSurfacePoints(g.bounds.lo, g.bounds.hi, grid, shrink).map((p) => transformPoint(m, p));
  }
  return [];
}

/** The share of points seen. */
export function seenShare(flags) {
  if (!flags.length) return 0;
  return flags.filter(Boolean).length / flags.length;
}
