// Geometry for the mock build's end-to-end checks (kit/harness/DESIGN.md §9.2, §9.3, gaps 58 and 59), engine
// free. The scene is the mock build's own collision shapes, from its dist/world.json: while kit data is a
// placeholder the kit has no collision nodes (assets.details.collisions), so these stand in for loadScene's
// scene, each already at its place. A test-side stand-in for the report unit's loadScene and visible(), not
// a copy of either.
//
//   - inside: a point is inside a closed shape when its generalized winding number is above 0.5, and its
//     depth is its distance to the shape's nearest surface (gap 59);
//   - rays: Möller–Trumbore against each solid's triangles, behind a slab test on the solid's bounds;
//   - visibility (§9.2): a point counts as visible when it is inside the view frustum, beyond `near`, and
//     nothing is hit before it, with 2 cm of slack; moving occluders are each Gearling's collision box at its
//     body, the Tassel and Rafi capsules and the player capsule (left out for the player's own points).

const EPS = 1e-12;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** One closed solid: its id, role, triangles (9 numbers each, world space) and bounds. */
function makeSolid(src) {
  const tris = Float64Array.from(src.tris);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], tris[i + k]);
      hi[k] = Math.max(hi[k], tris[i + k]);
    }
  }
  return { id: src.id, role: src.role, node: src.node ?? null, g14: !!src.g14, tris, lo, hi, count: tris.length / 9 };
}

/** The mock's scene from world.json: every solid, plus the barrel standing at its place (a capsule). */
export function mockScene(world) {
  const solids = world.solids.map(makeSolid);
  const top = Math.max(...solids.filter((s) => s.role === 'ground').map((s) => s.hi[1]));
  return {
    world,
    solids,
    byId: new Map(solids.map((s) => [s.id, s])),
    ground: solids.find((s) => s.id === 'haven-ground') ?? solids.find((s) => s.role === 'ground'),
    groundTop: top,
    barrel: world.barrel ? { a: [world.barrel.at[0], world.barrel.at[1], world.barrel.at[2]], h: world.barrel.h, r: world.barrel.r } : null,
  };
}

function inBox(p, lo, hi, pad = 0) {
  return p[0] >= lo[0] - pad && p[0] <= hi[0] + pad && p[1] >= lo[1] - pad && p[1] <= hi[1] + pad && p[2] >= lo[2] - pad && p[2] <= hi[2] + pad;
}

// ---- inside and depth --------------------------------------------------------------------------------------

/** The solid angle triangle abc subtends at p (Van Oosterom and Strackee), signed by the triangle's winding. */
function solidAngle(t, i, p) {
  const a = [t[i] - p[0], t[i + 1] - p[1], t[i + 2] - p[2]];
  const b = [t[i + 3] - p[0], t[i + 4] - p[1], t[i + 5] - p[2]];
  const c = [t[i + 6] - p[0], t[i + 7] - p[1], t[i + 8] - p[2]];
  const la = len(a);
  const lb = len(b);
  const lc = len(c);
  const num = dot(a, cross(b, c));
  const den = la * lb * lc + dot(a, b) * lc + dot(a, c) * lb + dot(b, c) * la;
  return 2 * Math.atan2(num, den);
}

/** The generalized winding number of the solid at p (1 inside a closed, outward-wound mesh, 0 outside). */
export function winding(solid, p) {
  let w = 0;
  for (let i = 0; i < solid.tris.length; i += 9) w += solidAngle(solid.tris, i, p);
  return Math.abs(w / (4 * Math.PI));
}

/** The distance from p to triangle i of t (Ericson's closest point on a triangle). */
function distToTri(t, i, p) {
  const a = [t[i], t[i + 1], t[i + 2]];
  const b = [t[i + 3], t[i + 4], t[i + 5]];
  const c = [t[i + 6], t[i + 7], t[i + 8]];
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  let q;
  if (d1 <= 0 && d2 <= 0) q = a;
  else {
    const bp = sub(p, b);
    const d3 = dot(ab, bp);
    const d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) q = b;
    else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        q = [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v];
      } else {
        const cp = sub(p, c);
        const d5 = dot(ab, cp);
        const d6 = dot(ac, cp);
        if (d6 >= 0 && d5 <= d6) q = c;
        else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            const w = d2 / (d2 - d6);
            q = [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w];
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
              q = [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w];
            } else {
              const den = 1 / (va + vb + vc);
              const v = vb * den;
              const w = vc * den;
              q = [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
            }
          }
        }
      }
    }
  }
  return len(sub(p, q));
}

/** The distance from p to the solid's nearest surface. */
export function nearestSurface(solid, p) {
  let best = Infinity;
  for (let i = 0; i < solid.tris.length; i += 9) best = Math.min(best, distToTri(solid.tris, i, p));
  return best;
}

/**
 * How far p lies inside the solid (gap 59): its distance to the nearest surface when its winding number is
 * above 0.5, and 0 when it is outside or on a surface (a point on a surface counts as outside).
 */
export function depthIn(solid, p) {
  if (!inBox(p, solid.lo, solid.hi, 1e-9)) return 0;
  if (winding(solid, p) <= 0.5) return 0;
  return nearestSurface(solid, p);
}

/** The deepest a straight line from a to b passes inside the solid, sampled every `stepM` (default 1 mm). */
export function segmentDepth(solid, a, b, stepM = 0.001) {
  const lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
  const hi = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];
  if (hi[0] < solid.lo[0] || lo[0] > solid.hi[0] || hi[1] < solid.lo[1] || lo[1] > solid.hi[1] || hi[2] < solid.lo[2] || lo[2] > solid.hi[2]) return 0;
  const l = len(sub(b, a));
  const n = Math.max(1, Math.ceil(l / stepM));
  let worst = 0;
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    const p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    worst = Math.max(worst, depthIn(solid, p));
  }
  return worst;
}

// ---- rays ----------------------------------------------------------------------------------------------------

/** Slab test: does the ray o + t·d (0 ≤ t ≤ maxT) meet the box? */
function rayBox(o, d, lo, hi, maxT) {
  let t0 = 0;
  let t1 = maxT;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < EPS) {
      if (o[k] < lo[k] || o[k] > hi[k]) return false;
      continue;
    }
    let a = (lo[k] - o[k]) / d[k];
    let b = (hi[k] - o[k]) / d[k];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  return true;
}

/** Möller–Trumbore, both faces: t of the hit, or Infinity. */
function rayTri(t, i, o, d) {
  const e1 = [t[i + 3] - t[i], t[i + 4] - t[i + 1], t[i + 5] - t[i + 2]];
  const e2 = [t[i + 6] - t[i], t[i + 7] - t[i + 1], t[i + 8] - t[i + 2]];
  const pv = cross(d, e2);
  const det = dot(e1, pv);
  if (Math.abs(det) < EPS) return Infinity;
  const inv = 1 / det;
  const tv = [o[0] - t[i], o[1] - t[i + 1], o[2] - t[i + 2]];
  const u = dot(tv, pv) * inv;
  if (u < 0 || u > 1) return Infinity;
  const qv = cross(tv, e1);
  const v = dot(d, qv) * inv;
  if (v < 0 || u + v > 1) return Infinity;
  const h = dot(e2, qv) * inv;
  return h >= 0 ? h : Infinity;
}

/** The first hit of the ray o + t·d (d a unit vector) on the solids, up to maxT: { t, solid } or null. */
export function firstHit(solids, o, d, maxT = Infinity, skip = null) {
  let best = maxT;
  let hitSolid = null;
  for (const s of solids) {
    if (skip && skip.has(s.id)) continue;
    if (!rayBox(o, d, s.lo, s.hi, best)) continue;
    for (let i = 0; i < s.tris.length; i += 9) {
      const h = rayTri(s.tris, i, o, d);
      if (h < best) {
        best = h;
        hitSolid = s;
      }
    }
  }
  return hitSolid ? { t: best, solid: hitSolid } : null;
}

/** The y of the first surface a ray straight down from (x, fromY, z) meets on the solids, or null. */
export function surfaceBelow(solids, x, z, fromY, skip = null) {
  const h = firstHit(solids, [x, fromY, z], [0, -1, 0], Infinity, skip);
  return h ? { y: fromY - h.t, solid: h.solid } : null;
}

/** The top of the ground at x, z: the first surface a ray straight down from above its highest point meets. */
export function groundTop(scene, x, z) {
  if (!scene.ground) return null;
  const h = firstHit([scene.ground], [x, scene.ground.hi[1] + 1, z], [0, -1, 0]);
  return h ? scene.ground.hi[1] + 1 - h.t : null;
}

/** A ray against a capsule from a to b of radius r (Quilez): t ≥ 0 of the first hit, or Infinity. */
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
  if (Math.abs(A) > EPS) {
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

/** The capsule of a fixed shape ({ r, h, base: 'feet' | 'centre' }) at a body's position: its two ends. */
function capsuleAt(shape, p) {
  const y0 = shape.base === 'centre' ? p[1] - shape.h / 2 : p[1];
  const y1 = y0 + shape.h;
  const r = Math.min(shape.r, shape.h / 2);
  return { a: [p[0], y0 + r, p[2]], b: [p[0], y1 - r, p[2]], r };
}

// ---- visibility (§9.2) -----------------------------------------------------------------------------------------

/** The moving occluders in one state: Gearling boxes, the Tassel and Rafi capsules, the player capsule. */
function movers(scene, s) {
  const world = scene.world;
  const out = [];
  const gb = world.gearling_box;
  for (const b of s.bodies ?? []) {
    if (/^gearling\./.test(b.id) && gb) {
      const lo = [b.position[0] + gb.lo[0], b.position[1] + gb.lo[1], b.position[2] + gb.lo[2]];
      const hi = [b.position[0] + gb.hi[0], b.position[1] + gb.hi[1], b.position[2] + gb.hi[2]];
      out.push({ id: b.id, kind: 'box', lo, hi });
    } else if (b.id === 'tassel' && world.shapes.tassel) out.push({ id: b.id, kind: 'capsule', ...capsuleAt(world.shapes.tassel, b.position) });
    else if (b.id === 'rafi' && world.shapes.rafi) out.push({ id: b.id, kind: 'capsule', ...capsuleAt(world.shapes.rafi, b.position) });
  }
  if (s.player && world.shapes.player) out.push({ id: 'player', kind: 'capsule', ...capsuleAt(world.shapes.player, s.player.position) });
  if (scene.barrel) out.push({ id: 'barrel', kind: 'capsule', ...capsuleAt({ r: scene.barrel.r, h: scene.barrel.h, base: 'feet' }, scene.barrel.a) });
  return out;
}

/** The box ray test, giving t (Infinity on a miss). */
function rayBoxT(o, d, lo, hi) {
  let t0 = 0;
  let t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < EPS) {
      if (o[k] < lo[k] || o[k] > hi[k]) return Infinity;
      continue;
    }
    let a = (lo[k] - o[k]) / d[k];
    let b = (hi[k] - o[k]) / d[k];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return Infinity;
  }
  return t0;
}

/** The camera's frame from state().camera: { o, f, r, u, tanY, tanX, near }. */
export function cameraFrame(cam) {
  const o = cam.position;
  const f = norm(sub(cam.target, o));
  let r = cross(f, cam.up ?? [0, 1, 0]);
  if (len(r) < 1e-9) r = cross(f, [0, 0, 1]);
  r = norm(r);
  const u = cross(r, f);
  const tanY = Math.tan(((cam.fov ?? 60) * Math.PI) / 360);
  return { o, f, r, u, tanY, tanX: tanY * (cam.aspect ?? 16 / 9), near: cam.near ?? 0.1 };
}

/**
 * §9.2's visible(): for each point, whether it is in the frustum, beyond near, and unhidden (2 cm of slack).
 * exclude: body ids left out of the occluders (the player's own capsule for its points, a perch's own solid
 * or a Gearling's own box for theirs).
 */
export function visible(scene, s, points, { exclude = [] } = {}) {
  const cf = cameraFrame(s.camera);
  const skip = new Set(exclude);
  const occ = movers(scene, s).filter((m) => !skip.has(m.id));
  return points.map((p) => {
    const v = sub(p, cf.o);
    const z = dot(v, cf.f);
    if (!(z > cf.near)) return false;
    if (Math.abs(dot(v, cf.r)) > z * cf.tanX || Math.abs(dot(v, cf.u)) > z * cf.tanY) return false;
    const dist = len(v);
    const d = [v[0] / dist, v[1] / dist, v[2] / dist];
    const maxT = dist - 0.02;
    if (maxT <= 0) return true;
    if (firstHit(scene.solids, cf.o, d, maxT, skip)) return false;
    for (const m of occ) {
      const t = m.kind === 'box' ? rayBoxT(cf.o, d, m.lo, m.hi) : rayCapsule(cf.o, d, m.a, m.b, m.r);
      if (t < maxT) return false;
    }
    return true;
  });
}

/** The 26 surface points of a 3 × 3 × 3 grid over a box, shrunk to 80% about its middle (§9.2). */
export function gridPoints(lo, hi) {
  const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const h = [((hi[0] - lo[0]) / 2) * 0.8, ((hi[1] - lo[1]) / 2) * 0.8, ((hi[2] - lo[2]) / 2) * 0.8];
  const out = [];
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) for (const k of [-1, 0, 1]) if (i || j || k) out.push([c[0] + h[0] * i, c[1] + h[1] * j, c[2] + h[2] * k]);
  return out;
}

/** A 3 × 3 grid over a quad of four corners, shrunk to 80% about its middle (§9.2, tally marks). */
export function quadPoints(corners) {
  const out = [];
  // the grid's 0, 1/2 and 1, shrunk to 80% about the middle
  for (const u of [0.1, 0.5, 0.9]) {
    for (const v of [0.1, 0.5, 0.9]) {
      const a = corners[0].map((x, k) => x + (corners[1][k] - x) * u);
      const b = corners[3].map((x, k) => x + (corners[2][k] - x) * u);
      out.push(a.map((x, k) => x + (b[k] - x) * v));
    }
  }
  return out;
}

export const geom = { sub, dot, cross, len, norm };
