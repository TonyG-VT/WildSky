// A bounding-volume hierarchy over triangles, with Möller–Trumbore ray tests (kit/harness/DESIGN.md §9.2).
// Every triangle carries an object number, so a ray can skip the object whose points it samples.

const LEAF = 4;
const EPS = 1e-9;

/**
 * @param {ArrayLike<number>} tris 9 numbers per triangle
 * @param {ArrayLike<number>} [objects] one object number per triangle (default 0)
 */
export function buildBvh(tris, objects) {
  const count = Math.floor(tris.length / 9);
  const t = Float64Array.from(tris.slice ? tris.slice(0, count * 9) : Array.from(tris).slice(0, count * 9));
  const obj = Int32Array.from({ length: count }, (_, i) => (objects ? objects[i] : 0));
  const order = Int32Array.from({ length: count }, (_, i) => i);
  const cent = new Float64Array(count * 3);
  const tlo = new Float64Array(count * 3);
  const thi = new Float64Array(count * 3);
  for (let i = 0; i < count; i++) {
    for (let a = 0; a < 3; a++) {
      const v0 = t[i * 9 + a];
      const v1 = t[i * 9 + 3 + a];
      const v2 = t[i * 9 + 6 + a];
      tlo[i * 3 + a] = Math.min(v0, v1, v2);
      thi[i * 3 + a] = Math.max(v0, v1, v2);
      cent[i * 3 + a] = (v0 + v1 + v2) / 3;
    }
  }
  const lo = [];
  const hi = [];
  const left = [];
  const start = [];
  const size = [];
  const stack = [[0, count, -1, 0]];
  // Iterative build: each entry is [from, to, parentIndex, side].
  while (stack.length) {
    const [from, to, parentIdx, side] = stack.pop();
    const node = left.length; // one entry in left[] per node made so far
    if (parentIdx >= 0 && side === 1) left[parentIdx] = node; // right child stored after left subtree
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const cb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = from; k < to; k++) {
      const i = order[k];
      for (let a = 0; a < 3; a++) {
        b[a] = Math.min(b[a], tlo[i * 3 + a]);
        b[3 + a] = Math.max(b[3 + a], thi[i * 3 + a]);
        cb[a] = Math.min(cb[a], cent[i * 3 + a]);
        cb[3 + a] = Math.max(cb[3 + a], cent[i * 3 + a]);
      }
    }
    lo.push(b[0], b[1], b[2]);
    hi.push(b[3], b[4], b[5]);
    const n = to - from;
    let axis = 0;
    const ext = [cb[3] - cb[0], cb[4] - cb[1], cb[5] - cb[2]];
    if (ext[1] > ext[axis]) axis = 1;
    if (ext[2] > ext[axis]) axis = 2;
    if (n <= LEAF || ext[axis] <= 0) {
      left.push(-1);
      start.push(from);
      size.push(n);
      continue;
    }
    // Median split along the widest centroid axis.
    const sub = Array.from(order.subarray(from, to)).sort((x, y) => cent[x * 3 + axis] - cent[y * 3 + axis]);
    order.set(sub, from);
    const mid = from + (n >> 1);
    left.push(-2); // interior: left child is node + 1, right child index stored in left[] when built
    start.push(-1);
    size.push(0);
    // Push right first so the left subtree is built next (left child = node + 1).
    stack.push([mid, to, node, 1]);
    stack.push([from, mid, node, 0]);
  }
  return {
    count,
    tris: t,
    objects: obj,
    order,
    lo: Float64Array.from(lo),
    hi: Float64Array.from(hi),
    right: Int32Array.from(left),
    start: Int32Array.from(start),
    size: Int32Array.from(size),
  };
}

function slab(bvh, node, o, inv, tMax) {
  let t0 = 0;
  let t1 = tMax;
  for (let a = 0; a < 3; a++) {
    let ta = (bvh.lo[node * 3 + a] - o[a]) * inv[a];
    let tb = (bvh.hi[node * 3 + a] - o[a]) * inv[a];
    if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return false;
  }
  return true;
}

/** Möller–Trumbore, both faces. Returns t or Infinity. */
export function hitTriangle(tris, i, o, d) {
  const b = i * 9;
  const e1x = tris[b + 3] - tris[b];
  const e1y = tris[b + 4] - tris[b + 1];
  const e1z = tris[b + 5] - tris[b + 2];
  const e2x = tris[b + 6] - tris[b];
  const e2y = tris[b + 7] - tris[b + 1];
  const e2z = tris[b + 8] - tris[b + 2];
  const px = d[1] * e2z - d[2] * e2y;
  const py = d[2] * e2x - d[0] * e2z;
  const pz = d[0] * e2y - d[1] * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (det > -EPS && det < EPS) return Infinity;
  const inv = 1 / det;
  const tx = o[0] - tris[b];
  const ty = o[1] - tris[b + 1];
  const tz = o[2] - tris[b + 2];
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return Infinity;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
  if (v < 0 || u + v > 1) return Infinity;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return t > EPS ? t : Infinity;
}

/**
 * Whether the ray o + t·d (d a unit vector) hits any triangle with 0 < t < tMax, leaving out triangles
 * whose object number is in `skip` (a Set).
 */
export function anyHit(bvh, o, d, tMax, skip) {
  if (!bvh || !bvh.count) return false;
  const inv = [1 / d[0], 1 / d[1], 1 / d[2]];
  const stack = [0];
  while (stack.length) {
    const node = stack.pop();
    if (!slab(bvh, node, o, inv, tMax)) continue;
    const r = bvh.right[node];
    if (r === -1) {
      const s = bvh.start[node];
      for (let k = s; k < s + bvh.size[node]; k++) {
        const i = bvh.order[k];
        if (skip && skip.has(bvh.objects[i])) continue;
        if (hitTriangle(bvh.tris, i, o, d) < tMax) return true;
      }
    } else {
      stack.push(r, node + 1);
    }
  }
  return false;
}

/** The nearest hit t (or Infinity), with the same rules as anyHit. */
export function nearestHit(bvh, o, d, tMax = Infinity, skip) {
  if (!bvh || !bvh.count) return Infinity;
  const inv = [1 / d[0], 1 / d[1], 1 / d[2]];
  let best = tMax;
  const stack = [0];
  while (stack.length) {
    const node = stack.pop();
    if (!slab(bvh, node, o, inv, best)) continue;
    const r = bvh.right[node];
    if (r === -1) {
      const s = bvh.start[node];
      for (let k = s; k < s + bvh.size[node]; k++) {
        const i = bvh.order[k];
        if (skip && skip.has(bvh.objects[i])) continue;
        const t = hitTriangle(bvh.tris, i, o, d);
        if (t < best) best = t;
      }
    } else {
      stack.push(r, node + 1);
    }
  }
  return best;
}

/**
 * Every hit of the ray o + t·d (d a unit vector) with 0 < t < tMax: [{ t, object, sign }], where sign is +1 when
 * the ray leaves through the triangle's front (its winding's normal points along d) and −1 when it enters.
 * For a closed, consistently wound mesh the signed sum over its hits is its winding number at o (DESIGN.md
 * gap 59), which is how inside() reads it without a full solid-angle sum.
 */
export function allHits(bvh, o, d, tMax = Infinity, skip) {
  const out = [];
  if (!bvh || !bvh.count) return out;
  const inv = [1 / d[0], 1 / d[1], 1 / d[2]];
  const t = bvh.tris;
  const stack = [0];
  while (stack.length) {
    const node = stack.pop();
    if (!slab(bvh, node, o, inv, tMax)) continue;
    const r = bvh.right[node];
    if (r === -1) {
      const s = bvh.start[node];
      for (let k = s; k < s + bvh.size[node]; k++) {
        const i = bvh.order[k];
        if (skip && skip.has(bvh.objects[i])) continue;
        const h = hitTriangle(t, i, o, d);
        if (h < tMax) {
          const b = i * 9;
          const e1x = t[b + 3] - t[b];
          const e1y = t[b + 4] - t[b + 1];
          const e1z = t[b + 5] - t[b + 2];
          const e2x = t[b + 6] - t[b];
          const e2y = t[b + 7] - t[b + 1];
          const e2z = t[b + 8] - t[b + 2];
          const nx = e1y * e2z - e1z * e2y;
          const ny = e1z * e2x - e1x * e2z;
          const nz = e1x * e2y - e1y * e2x;
          out.push({ t: h, object: bvh.objects[i], sign: nx * d[0] + ny * d[1] + nz * d[2] > 0 ? 1 : -1 });
        }
      }
    } else {
      stack.push(r, node + 1);
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** The nearest hit as { t, object, tri } (object and tri −1 and t Infinity on a miss; tri: the triangle's index), with the same rules as anyHit. */
export function firstHit(bvh, o, d, tMax = Infinity, skip) {
  if (!bvh || !bvh.count) return { t: Infinity, object: -1, tri: -1 };
  const inv = [1 / d[0], 1 / d[1], 1 / d[2]];
  let best = tMax;
  let obj = -1;
  let tri = -1;
  const stack = [0];
  while (stack.length) {
    const node = stack.pop();
    if (!slab(bvh, node, o, inv, best)) continue;
    const r = bvh.right[node];
    if (r === -1) {
      const s = bvh.start[node];
      for (let k = s; k < s + bvh.size[node]; k++) {
        const i = bvh.order[k];
        if (skip && skip.has(bvh.objects[i])) continue;
        const h = hitTriangle(bvh.tris, i, o, d);
        if (h < best) {
          best = h;
          obj = bvh.objects[i];
          tri = i;
        }
      }
    } else {
      stack.push(r, node + 1);
    }
  }
  return obj === -1 ? { t: Infinity, object: -1, tri: -1 } : { t: best, object: obj, tri };
}

/** The distance from p to the nearest point of triangle i of tris (Ericson, Real-Time Collision Detection 5.1.5). */
export function distToTriangle(tris, i, p) {
  const b = i * 9;
  const ax = tris[b], ay = tris[b + 1], az = tris[b + 2];
  const abx = tris[b + 3] - ax, aby = tris[b + 4] - ay, abz = tris[b + 5] - az;
  const acx = tris[b + 6] - ax, acy = tris[b + 7] - ay, acz = tris[b + 8] - az;
  const apx = p[0] - ax, apy = p[1] - ay, apz = p[2] - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  const at = (qx, qy, qz) => Math.hypot(p[0] - qx, p[1] - qy, p[2] - qz);
  if (d1 <= 0 && d2 <= 0) return at(ax, ay, az);
  const bpx = p[0] - tris[b + 3], bpy = p[1] - tris[b + 4], bpz = p[2] - tris[b + 5];
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return at(tris[b + 3], tris[b + 4], tris[b + 5]);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return at(ax + abx * v, ay + aby * v, az + abz * v);
  }
  const cpx = p[0] - tris[b + 6], cpy = p[1] - tris[b + 7], cpz = p[2] - tris[b + 8];
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return at(tris[b + 6], tris[b + 7], tris[b + 8]);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return at(ax + acx * w, ay + acy * w, az + acz * w);
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const bx = tris[b + 3], by = tris[b + 4], bz = tris[b + 5];
    return at(bx + (tris[b + 6] - bx) * w, by + (tris[b + 7] - by) * w, bz + (tris[b + 8] - bz) * w);
  }
  const den = 1 / (va + vb + vc);
  const v = vb * den;
  const w = vc * den;
  return at(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
}

function boxDist(bvh, node, p) {
  let s = 0;
  for (let a = 0; a < 3; a++) {
    const lo = bvh.lo[node * 3 + a];
    const hi = bvh.hi[node * 3 + a];
    const v = p[a] < lo ? lo - p[a] : p[a] > hi ? p[a] - hi : 0;
    s += v * v;
  }
  return Math.sqrt(s);
}

/** The distance from p to the nearest triangle (Infinity when there is none closer than maxDist). */
export function nearestDistance(bvh, p, maxDist = Infinity) {
  if (!bvh || !bvh.count) return Infinity;
  let best = maxDist;
  const stack = [0];
  while (stack.length) {
    const node = stack.pop();
    if (boxDist(bvh, node, p) >= best) continue;
    const r = bvh.right[node];
    if (r === -1) {
      const s = bvh.start[node];
      for (let k = s; k < s + bvh.size[node]; k++) {
        const dd = distToTriangle(bvh.tris, bvh.order[k], p);
        if (dd < best) best = dd;
      }
    } else {
      const l = node + 1;
      const dl = boxDist(bvh, l, p);
      const dr = boxDist(bvh, r, p);
      if (dl < dr) stack.push(r, l);
      else stack.push(l, r);
    }
  }
  return best;
}

/** The solid angle triangle i subtends at p (Van Oosterom and Strackee), signed by its winding. */
export function solidAngle(tris, i, p) {
  const b = i * 9;
  const ax = tris[b] - p[0], ay = tris[b + 1] - p[1], az = tris[b + 2] - p[2];
  const bx = tris[b + 3] - p[0], by = tris[b + 4] - p[1], bz = tris[b + 5] - p[2];
  const cx = tris[b + 6] - p[0], cy = tris[b + 7] - p[1], cz = tris[b + 8] - p[2];
  const la = Math.hypot(ax, ay, az);
  const lb = Math.hypot(bx, by, bz);
  const lc = Math.hypot(cx, cy, cz);
  const num = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  const den = la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (ax * cx + ay * cy + az * cz) * lb + (bx * cx + by * cy + bz * cz) * la;
  return 2 * Math.atan2(num, den);
}

/** The generalized winding number of every triangle in tris at p (Jacobson et al. 2013), as a magnitude. */
export function windingNumber(tris, p) {
  let w = 0;
  const n = Math.floor(tris.length / 9);
  for (let i = 0; i < n; i++) w += solidAngle(tris, i, p);
  return Math.abs(w / (4 * Math.PI));
}
