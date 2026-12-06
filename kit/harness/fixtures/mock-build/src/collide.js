// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): the mock build's collision world. Every solid is a closed
// triangle mesh from world.json (the kit's collision shapes, or the build's TEST VALUES stand-ins for them
// while the kit is a placeholder), plus the barrel, whose mesh follows it. Queries: the walkable surface
// under a point, a capsule pushed out of steep and overhead faces, and rays (the camera's pull-in, taps).

import { clamp } from './util.js';

export const WALKABLE_NY = Math.cos((35 * Math.PI) / 180); // player.movement.walkable_slope_deg.max
const CELL = 2;

export class CollisionWorld {
  /** solids: [{ id, node, role, tris: number[] (9 per triangle) }] */
  constructor(solids) {
    this.solids = [];
    this.off = new Set(); // solid ids switched off (faults)
    this.skipGroundNear = null; // { x, z, r }: the ground has no collision there (fault fall-through)
    this.dynamic = new Map(); // id -> solid, rebuilt as it moves (the barrel)
    let lo = [Infinity, Infinity];
    let hi = [-Infinity, -Infinity];
    for (const s of solids) {
      const solid = this.makeSolid(s);
      this.solids.push(solid);
      lo = [Math.min(lo[0], solid.lo[0]), Math.min(lo[1], solid.lo[2])];
      hi = [Math.max(hi[0], solid.hi[0]), Math.max(hi[1], solid.hi[2])];
    }
    this.gx0 = Math.floor(lo[0] / CELL) - 1;
    this.gz0 = Math.floor(lo[1] / CELL) - 1;
    this.gw = Math.ceil(hi[0] / CELL) + 2 - this.gx0;
    this.gh = Math.ceil(hi[1] / CELL) + 2 - this.gz0;
    this.grid = new Array(this.gw * this.gh);
    for (let i = 0; i < this.grid.length; i++) this.grid[i] = [];
    this.solids.forEach((s, si) => {
      for (let t = 0; t < s.count; t++) this.addToGrid(si, t, s);
    });
    this.stamp = 0;
    this.seen = new Map();
  }

  makeSolid(s) {
    const tris = Float64Array.from(s.tris);
    const count = Math.floor(tris.length / 9);
    const nrm = new Float64Array(count * 3);
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let t = 0; t < count; t++) {
      const b = t * 9;
      const e1 = [tris[b + 3] - tris[b], tris[b + 4] - tris[b + 1], tris[b + 5] - tris[b + 2]];
      const e2 = [tris[b + 6] - tris[b], tris[b + 7] - tris[b + 1], tris[b + 8] - tris[b + 2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      nrm[t * 3] = n[0] / l;
      nrm[t * 3 + 1] = n[1] / l;
      nrm[t * 3 + 2] = n[2] / l;
      for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) {
        lo[a] = Math.min(lo[a], tris[b + k * 3 + a]);
        hi[a] = Math.max(hi[a], tris[b + k * 3 + a]);
      }
    }
    return { id: s.id, node: s.node, role: s.role, tris, nrm, count, lo, hi };
  }

  addToGrid(si, t, s) {
    const b = t * 9;
    const x0 = Math.min(s.tris[b], s.tris[b + 3], s.tris[b + 6]);
    const x1 = Math.max(s.tris[b], s.tris[b + 3], s.tris[b + 6]);
    const z0 = Math.min(s.tris[b + 2], s.tris[b + 5], s.tris[b + 8]);
    const z1 = Math.max(s.tris[b + 2], s.tris[b + 5], s.tris[b + 8]);
    for (let gx = Math.floor(x0 / CELL) - this.gx0; gx <= Math.floor(x1 / CELL) - this.gx0; gx++) {
      for (let gz = Math.floor(z0 / CELL) - this.gz0; gz <= Math.floor(z1 / CELL) - this.gz0; gz++) {
        if (gx < 0 || gz < 0 || gx >= this.gw || gz >= this.gh) continue;
        this.grid[gz * this.gw + gx].push(si, t);
      }
    }
  }

  /** Sets a moving solid's mesh (the barrel): kept out of the grid, tested on its own. */
  setDynamic(id, s) {
    if (!s) this.dynamic.delete(id);
    else this.dynamic.set(id, this.makeSolid(s));
  }

  /** Calls fn(solid, t) once for every triangle whose cell overlaps the box x0..x1, z0..z1. */
  near(x0, z0, x1, z1, fn) {
    this.stamp++;
    const st = this.stamp;
    for (let gx = Math.max(0, Math.floor(x0 / CELL) - this.gx0); gx <= Math.min(this.gw - 1, Math.floor(x1 / CELL) - this.gx0); gx++) {
      for (let gz = Math.max(0, Math.floor(z0 / CELL) - this.gz0); gz <= Math.min(this.gh - 1, Math.floor(z1 / CELL) - this.gz0); gz++) {
        const list = this.grid[gz * this.gw + gx];
        for (let i = 0; i < list.length; i += 2) {
          const key = list[i] * 1e6 + list[i + 1];
          if (this.seen.get(key) === st) continue;
          this.seen.set(key, st);
          const solid = this.solids[list[i]];
          if (this.off.has(solid.id)) continue;
          fn(solid, list[i + 1]);
        }
      }
    }
    for (const solid of this.dynamic.values()) {
      if (solid.hi[0] < x0 || solid.lo[0] > x1 || solid.hi[2] < z0 || solid.lo[2] > z1) continue;
      for (let t = 0; t < solid.count; t++) fn(solid, t);
    }
  }

  /**
   * The highest walkable surface at (x, z) whose height is in [yLo, yHi], or null: { y, solid }.
   * opts.skip: a set of roles or ids to leave out.
   */
  surfaceAt(x, z, yHi, yLo, opts = {}) {
    let best = null;
    const skipGround = this.skipGroundNear && Math.hypot(x - this.skipGroundNear.x, z - this.skipGroundNear.z) <= this.skipGroundNear.r;
    this.near(x, z, x, z, (s, t) => {
      if (opts.skip && (opts.skip.has(s.role) || opts.skip.has(s.id))) return;
      if (skipGround && s.role === 'ground') return;
      if (s.nrm[t * 3 + 1] < WALKABLE_NY) return;
      const y = heightOnTri(s.tris, t, x, z);
      if (y === null || y > yHi + 1e-9 || y < yLo - 1e-9) return;
      if (!best || y > best.y) best = { y, solid: s };
    });
    return best;
  }

  /** Whether any surface at all lies under (x, z) below yHi (walkable or not), for the fall rule. */
  anythingBelow(x, z, yHi) {
    let any = false;
    const skipGround = this.skipGroundNear && Math.hypot(x - this.skipGroundNear.x, z - this.skipGroundNear.z) <= this.skipGroundNear.r;
    this.near(x, z, x, z, (s, t) => {
      if (any || (skipGround && s.role === 'ground')) return;
      if (s.nrm[t * 3 + 1] < WALKABLE_NY) return;
      const y = heightOnTri(s.tris, t, x, z);
      if (y !== null && y <= yHi) any = true;
    });
    return any;
  }

  /**
   * Pushes a vertical capsule (axis from feet + lift + r to feet + h - r, radius r) out of every face it
   * overlaps that isn't a walkable floor, sideways only. Returns the pushed feet [x, z] and whether it moved.
   */
  pushOut(feet, r, h, lift, opts = {}) {
    let x = feet[0];
    let z = feet[2];
    const a = [0, feet[1] + lift + r, 0];
    const b = [0, feet[1] + h - r, 0];
    let moved = false;
    for (let pass = 0; pass < 4; pass++) {
      let pushed = false;
      a[0] = b[0] = x;
      a[2] = b[2] = z;
      this.near(x - r - 0.1, z - r - 0.1, x + r + 0.1, z + r + 0.1, (s, t) => {
        if (opts.skip && (opts.skip.has(s.role) || opts.skip.has(s.id))) return;
        const ny = s.nrm[t * 3 + 1];
        if (ny >= WALKABLE_NY) return; // floors hold the feet; they don't push
        const b9 = t * 9;
        if (Math.max(s.tris[b9 + 1], s.tris[b9 + 4], s.tris[b9 + 7]) < a[1] - r || Math.min(s.tris[b9 + 1], s.tris[b9 + 4], s.tris[b9 + 7]) > b[1] + r) return;
        const c = segTriClosest(a, b, s.tris, t);
        if (!c) return;
        const dx = c.p[0] - c.q[0];
        const dz = c.p[2] - c.q[2];
        const d = Math.hypot(c.p[0] - c.q[0], c.p[1] - c.q[1], c.p[2] - c.q[2]);
        if (d >= r - 1e-6) return;
        let hx = dx;
        let hz = dz;
        let hl = Math.hypot(hx, hz);
        if (hl < 1e-6) {
          // straight above or below: push along the face's own sideways normal
          hx = s.nrm[t * 3];
          hz = s.nrm[t * 3 + 2];
          hl = Math.hypot(hx, hz);
          if (hl < 1e-6) return;
        }
        // sideways by δ so the 3-D gap becomes r: (hl + δ)² + v² = r², with v² = d² − hl² unchanged
        const h0 = Math.hypot(dx, dz);
        const need = Math.sqrt(Math.max(0, r * r - d * d + h0 * h0)) - h0 + 0.0005;
        x += (hx / hl) * Math.min(need, r);
        z += (hz / hl) * Math.min(need, r);
        a[0] = b[0] = x;
        a[2] = b[2] = z;
        pushed = true;
        moved = true;
      });
      if (!pushed) break;
    }
    return { x, z, moved };
  }

  /** The nearest hit of the ray o + t·d (d unit), 0 < t < tMax, or Infinity. opts.skip: roles or ids. */
  ray(o, d, tMax, opts = {}) {
    let best = tMax;
    const x0 = Math.min(o[0], o[0] + d[0] * tMax);
    const x1 = Math.max(o[0], o[0] + d[0] * tMax);
    const z0 = Math.min(o[2], o[2] + d[2] * tMax);
    const z1 = Math.max(o[2], o[2] + d[2] * tMax);
    const visit = (s, t) => {
      if (opts.skip && (opts.skip.has(s.role) || opts.skip.has(s.id))) return;
      const hit = rayTri(o, d, s.tris, t);
      if (hit < best) best = hit;
    };
    if ((x1 - x0) * (z1 - z0) > 4000) {
      // a long ray: every triangle (the grid walk isn't worth it here)
      for (const s of this.solids) if (!this.off.has(s.id)) for (let t = 0; t < s.count; t++) visit(s, t);
      for (const s of this.dynamic.values()) for (let t = 0; t < s.count; t++) visit(s, t);
    } else this.near(x0, z0, x1, z1, visit);
    return best < tMax ? best : Infinity;
  }

  /**
   * The solid a point lies inside, or within pad of, or null (used to keep Tassel out of things). Inside is
   * by the crossings of a ray from the point (each solid is a closed mesh), so a hollow solid, such as the
   * bakery's walls round its room, holds only its walls, not the room inside them. The ground is left out.
   */
  insideSolid(p, pad = 0, opts = {}) {
    for (const s of [...this.solids, ...this.dynamic.values()]) {
      if (this.off.has(s.id) || (opts.skip && (opts.skip.has(s.role) || opts.skip.has(s.id)))) continue;
      if (s.role === 'ground') continue;
      if (!(p[0] > s.lo[0] - pad && p[0] < s.hi[0] + pad && p[1] > s.lo[1] - pad && p[1] < s.hi[1] + pad && p[2] > s.lo[2] - pad && p[2] < s.hi[2] + pad)) continue;
      let crossings = 0;
      let near = false;
      for (let t = 0; t < s.count; t++) {
        if (rayTri(p, INSIDE_RAY, s.tris, t) < Infinity) crossings++;
        if (!near && pad > 0) {
          const c = closestOnTri(p, s.tris, t);
          near = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) < pad;
        }
      }
      if (near || crossings % 2 === 1) return s;
    }
    return null;
  }
}

// a direction no stand-in's faces or edges line up with, for insideSolid's crossings
const INSIDE_RAY = (() => {
  const d = [0.3141, 0.8642, 0.3929];
  const l = Math.hypot(...d);
  return d.map((v) => v / l);
})();

// ---- triangle maths ---------------------------------------------------------------------------------------

/** The height of a triangle at (x, z), or null when (x, z) is outside it seen from above. */
export function heightOnTri(tr, t, x, z) {
  const b = t * 9;
  const ax = tr[b];
  const ay = tr[b + 1];
  const az = tr[b + 2];
  const bx = tr[b + 3];
  const by = tr[b + 4];
  const bz = tr[b + 5];
  const cx = tr[b + 6];
  const cy = tr[b + 7];
  const cz = tr[b + 8];
  const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(det) < 1e-12) return null;
  const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
  const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
  const l3 = 1 - l1 - l2;
  const e = -1e-9;
  if (l1 < e || l2 < e || l3 < e) return null;
  return l1 * ay + l2 * by + l3 * cy;
}

/** Möller–Trumbore, both faces: t > 1e-9 or Infinity. */
export function rayTri(o, d, tr, t) {
  const b = t * 9;
  const e1x = tr[b + 3] - tr[b];
  const e1y = tr[b + 4] - tr[b + 1];
  const e1z = tr[b + 5] - tr[b + 2];
  const e2x = tr[b + 6] - tr[b];
  const e2y = tr[b + 7] - tr[b + 1];
  const e2z = tr[b + 8] - tr[b + 2];
  const px = d[1] * e2z - d[2] * e2y;
  const py = d[2] * e2x - d[0] * e2z;
  const pz = d[0] * e2y - d[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (det > -1e-12 && det < 1e-12) return Infinity;
  const inv = 1 / det;
  const tx = o[0] - tr[b];
  const ty = o[1] - tr[b + 1];
  const tz = o[2] - tr[b + 2];
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return Infinity;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
  if (v < 0 || u + v > 1) return Infinity;
  const hit = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return hit > 1e-9 ? hit : Infinity;
}

/** The closest point of triangle t to point p (Ericson, Real-Time Collision Detection 5.1.5). */
export function closestOnTri(p, tr, t) {
  const b = t * 9;
  const a = [tr[b], tr[b + 1], tr[b + 2]];
  const bb = [tr[b + 3], tr[b + 4], tr[b + 5]];
  const c = [tr[b + 6], tr[b + 7], tr[b + 8]];
  const ab = [bb[0] - a[0], bb[1] - a[1], bb[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const d1 = ab[0] * ap[0] + ab[1] * ap[1] + ab[2] * ap[2];
  const d2 = ac[0] * ap[0] + ac[1] * ap[1] + ac[2] * ap[2];
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = [p[0] - bb[0], p[1] - bb[1], p[2] - bb[2]];
  const d3 = ab[0] * bp[0] + ab[1] * bp[1] + ab[2] * bp[2];
  const d4 = ac[0] * bp[0] + ac[1] * bp[1] + ac[2] * bp[2];
  if (d3 >= 0 && d4 <= d3) return bb;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v];
  }
  const cp = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
  const d5 = ab[0] * cp[0] + ab[1] * cp[1] + ab[2] * cp[2];
  const d6 = ac[0] * cp[0] + ac[1] * cp[1] + ac[2] * cp[2];
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w];
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [bb[0] + (c[0] - bb[0]) * w, bb[1] + (c[1] - bb[1]) * w, bb[2] + (c[2] - bb[2]) * w];
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
}

/** Closest points of segments p1–q1 and p2–q2 (Ericson 5.1.9): [c1, c2]. */
function segSeg(p1, q1, p2, q2) {
  const d1 = [q1[0] - p1[0], q1[1] - p1[1], q1[2] - p1[2]];
  const d2 = [q2[0] - p2[0], q2[1] - p2[1], q2[2] - p2[2]];
  const r = [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]];
  const a = d1[0] * d1[0] + d1[1] * d1[1] + d1[2] * d1[2];
  const e = d2[0] * d2[0] + d2[1] * d2[1] + d2[2] * d2[2];
  const f = d2[0] * r[0] + d2[1] * r[1] + d2[2] * r[2];
  let s;
  let t;
  if (a <= 1e-12 && e <= 1e-12) return [p1, p2];
  if (a <= 1e-12) {
    s = 0;
    t = clamp(f / e, 0, 1);
  } else {
    const c = d1[0] * r[0] + d1[1] * r[1] + d1[2] * r[2];
    if (e <= 1e-12) {
      t = 0;
      s = clamp(-c / a, 0, 1);
    } else {
      const b = d1[0] * d2[0] + d1[1] * d2[1] + d1[2] * d2[2];
      const denom = a * e - b * b;
      s = denom !== 0 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = clamp((b - c) / a, 0, 1);
      }
    }
  }
  return [
    [p1[0] + d1[0] * s, p1[1] + d1[1] * s, p1[2] + d1[2] * s],
    [p2[0] + d2[0] * t, p2[1] + d2[1] * t, p2[2] + d2[2] * t],
  ];
}

/** Closest points between segment a–b and triangle t: { p (on the segment), q (on the triangle) }. */
export function segTriClosest(a, b, tr, t) {
  const o = t * 9;
  const v = [
    [tr[o], tr[o + 1], tr[o + 2]],
    [tr[o + 3], tr[o + 4], tr[o + 5]],
    [tr[o + 6], tr[o + 7], tr[o + 8]],
  ];
  // the segment through the triangle: distance 0
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  if (L > 1e-9) {
    const u = [d[0] / L, d[1] / L, d[2] / L];
    const hit = rayTri(a, u, tr, t);
    if (hit <= L) {
      const p = [a[0] + u[0] * hit, a[1] + u[1] * hit, a[2] + u[2] * hit];
      return { p, q: p };
    }
  }
  let best = null;
  let bestD = Infinity;
  const consider = (p, q) => {
    const dd = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    if (dd < bestD) {
      bestD = dd;
      best = { p, q };
    }
  };
  consider(a, closestOnTri(a, tr, t));
  consider(b, closestOnTri(b, tr, t));
  for (let k = 0; k < 3; k++) {
    const [c1, c2] = segSeg(a, b, v[k], v[(k + 1) % 3]);
    consider(c1, c2);
  }
  return best;
}
