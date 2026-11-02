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
