// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): closed triangle meshes for the mock build's stand-in
// shapes (boxes, upright and lying cylinders, and a stepped height field for the ground). Shared by the
// page and by build.mjs, so the shapes the page collides with are the ones world.json lists. Every mesh is
// closed and wound with its normals pointing out.

function pushTri(out, a, b, c, outward) {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const area = Math.hypot(n[0], n[1], n[2]);
  if (area < 1e-10) return;
  if (outward && n[0] * outward[0] + n[1] * outward[1] + n[2] * outward[2] < 0) out.push(...a, ...c, ...b);
  else out.push(...a, ...b, ...c);
}

function pushQuad(out, a, b, c, d, outward) {
  pushTri(out, a, b, c, outward);
  pushTri(out, a, c, d, outward);
}

/** A box from x0..x1, y0..y1, z0..z1. */
export function box(x0, x1, y0, y1, z0, z1) {
  const o = [];
  const p = (x, y, z) => [x, y, z];
  pushQuad(o, p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), [0, -1, 0]);
  pushQuad(o, p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), [0, 1, 0]);
  pushQuad(o, p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0), [0, 0, -1]);
  pushQuad(o, p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), [0, 0, 1]);
  pushQuad(o, p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), [-1, 0, 0]);
  pushQuad(o, p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1), [1, 0, 0]);
  return o;
}

/** An upright cylinder, n sides. */
export function cylinder(cx, cz, r, y0, y1, n = 16) {
  const o = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const p0 = [cx + Math.cos(a0) * r, cz + Math.sin(a0) * r];
    const p1 = [cx + Math.cos(a1) * r, cz + Math.sin(a1) * r];
    const mid = [(Math.cos(a0) + Math.cos(a1)) / 2, 0, (Math.sin(a0) + Math.sin(a1)) / 2];
    pushQuad(o, [p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]], mid);
    pushTri(o, [cx, y1, cz], [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], [0, 1, 0]);
    pushTri(o, [cx, y0, cz], [p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [0, -1, 0]);
  }
  return o;
}

/** A cylinder lying on its side: its axis along the ground direction dir (unit [x, z]) through centre c. */
export function lyingCylinder(c, dir, r, half, n = 16) {
  const o = [];
  const ax = [dir[0], 0, dir[1]];
  const side = [-dir[1], 0, dir[0]];
  const up = [0, 1, 0];
  const ring = (k, s) => {
    const a = (k / n) * Math.PI * 2;
    const cs = Math.cos(a) * r;
    const sn = Math.sin(a) * r;
    return [c[0] + ax[0] * s + side[0] * cs + up[0] * sn, c[1] + ax[1] * s + side[1] * cs + up[1] * sn, c[2] + ax[2] * s + side[2] * cs + up[2] * sn];
  };
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    const mid = [side[0] * Math.cos(a), Math.sin(a), side[2] * Math.cos(a)];
    pushQuad(o, ring(i, -half), ring(i + 1, -half), ring(i + 1, half), ring(i, half), mid);
    const e1 = [c[0] + ax[0] * half, c[1], c[2] + ax[2] * half];
    const e0 = [c[0] - ax[0] * half, c[1], c[2] - ax[2] * half];
    pushTri(o, e1, ring(i, half), ring(i + 1, half), ax);
    pushTri(o, e0, ring(i, -half), ring(i + 1, -half), [-ax[0], 0, -ax[2]]);
  }
  return o;
}

/**
 * A closed ground from a grid of cells: xs and zs are the cell edges, and top(i, j) gives cell (i, j)'s top
 * as { y } (flat), { ramp: [z0, y0, z1, y1] } (sloping along z) or null (no ground). Each cell runs down to
 * `bottom`. Faces are made only where a cell's top is higher than its neighbour's, so there are no faces
 * inside the ground.
 */
export function heightField(xs, zs, top, bottom) {
  const o = [];
  const nx = xs.length - 1;
  const nz = zs.length - 1;
  const at = (i, j, x, z) => {
    if (i < 0 || j < 0 || i >= nx || j >= nz) return null;
    const c = top(i, j);
    if (!c) return null;
    if (c.ramp) {
      const [z0, y0, z1, y1] = c.ramp;
      return y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);
    }
    return c.y;
  };
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      if (!top(i, j)) continue;
      const x0 = xs[i];
      const x1 = xs[i + 1];
      const z0 = zs[j];
      const z1 = zs[j + 1];
      const h = (x, z) => at(i, j, x, z);
      pushQuad(o, [x0, h(x0, z0), z0], [x0, h(x0, z1), z1], [x1, h(x1, z1), z1], [x1, h(x1, z0), z0], [0, 1, 0]);
      pushQuad(o, [x0, bottom, z0], [x1, bottom, z0], [x1, bottom, z1], [x0, bottom, z1], [0, -1, 0]);
      // the four sides: [edge ends, the neighbour, outward]
      const sides = [
        [[x0, z0], [x0, z1], i - 1, j, [-1, 0, 0]],
        [[x1, z0], [x1, z1], i + 1, j, [1, 0, 0]],
        [[x0, z0], [x1, z0], i, j - 1, [0, 0, -1]],
        [[x0, z1], [x1, z1], i, j + 1, [0, 0, 1]],
      ];
      for (const [p, q, ni, nj, out] of sides) {
        const hp = h(p[0], p[1]);
        const hq = h(q[0], q[1]);
        const np = at(ni, nj, p[0], p[1]) ?? bottom;
        const nq = at(ni, nj, q[0], q[1]) ?? bottom;
        if (hp <= np + 1e-9 && hq <= nq + 1e-9) continue;
        pushQuad(o, [p[0], Math.min(np, hp), p[1]], [q[0], Math.min(nq, hq), q[1]], [q[0], hq, q[1]], [p[0], hp, p[1]], out);
      }
    }
  }
  return o;
}

/** Bounds of a triangle list: { lo, hi }. */
export function bounds(tris) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], tris[i + a]);
      hi[a] = Math.max(hi[a], tris[i + a]);
    }
  }
  return { lo, hi };
}
