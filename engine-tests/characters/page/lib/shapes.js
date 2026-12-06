// The solid things the characters touch, as exact shapes: ground planes and slopes, boxes (the ledge,
// the wall, the roof slab), round bars (rungs and rails), and a triangle mesh (the barrel) with a grid
// so a signed distance is quick. Signed distance: above or outside is positive, inside is negative.
import { add, cross, dot, len, norm, scale, sub } from './m.js';

export class Ground {
    /** A plane through `point` with up-facing unit normal `n` (a slope when n isn't straight up). */
    constructor(point = [0, 0, 0], n = [0, 1, 0]) { this.p = point; this.n = norm(n); }
    static slope(deg, upDir = [1, 0, 0], point = [0, 0, 0]) {
        // the ground rises along upDir (horizontal) by tan(deg)
        const a = deg * Math.PI / 180;
        const d = norm([upDir[0], 0, upDir[2]]);
        return new Ground(point, norm([-d[0] * Math.sin(a), Math.cos(a), -d[2] * Math.sin(a)]));
    }
    heightAt(x, z) { const n = this.n, p = this.p; return p[1] - (n[0] * (x - p[0]) + n[2] * (z - p[2])) / n[1]; }
    normalAt() { return this.n; }
    sdf(q) { return dot(sub(q, this.p), this.n); }
}

/** A box: centre, three unit axes and half sizes. */
export class Box {
    constructor(center, half, axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], name = 'box') { this.c = center; this.h = half; this.ax = axes; this.name = name; }
    static aabb(min, max, name) { return new Box([(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2], undefined, name); }
    sdf(q) {
        const d = sub(q, this.c);
        const l = this.ax.map((a, i) => Math.abs(dot(d, a)) - this.h[i]);
        const out = Math.hypot(Math.max(l[0], 0), Math.max(l[1], 0), Math.max(l[2], 0));
        return out + Math.min(Math.max(l[0], l[1], l[2]), 0);
    }
    /** Height of the top face over (x, z) when the box is upright; -Infinity off it. */
    topAt(x, z) {
        if (Math.abs(x - this.c[0]) <= this.h[0] && Math.abs(z - this.c[2]) <= this.h[2]) return this.c[1] + this.h[1];
        return -Infinity;
    }
}

/** A round bar from a to b with radius r (a rung or a rail). Its ends are rounded; hands never reach them. */
export class Bar {
    constructor(a, b, r, name = 'bar') { this.a = a; this.b = b; this.r = r; this.name = name; const d = sub(b, a); this.l = len(d); this.u = scale(d, 1 / this.l); }
    closest(q) { const t = Math.max(0, Math.min(this.l, dot(sub(q, this.a), this.u))); return add(this.a, scale(this.u, t)); }
    sdf(q) { return len(sub(q, this.closest(q))) - this.r; }
}

/** A closed-enough triangle mesh with a uniform grid of its triangles; sign from the nearest face's normal. */
export class MeshShape {
    constructor(positions, indices, cell = 0.05, name = 'mesh') {
        this.name = name;
        this.P = positions; this.I = indices; this.cell = cell;
        let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], positions[i + k]); max[k] = Math.max(max[k], positions[i + k]); }
        this.min = min.map((x) => x - 0.2); this.max = max.map((x) => x + 0.2);
        this.dims = [0, 1, 2].map((k) => Math.max(1, Math.ceil((this.max[k] - this.min[k]) / cell)));
        this.grid = new Map();
        const tri = indices.length / 3;
        this.normals = new Float64Array(tri * 3);
        for (let t = 0; t < tri; t++) {
            const a = this.v(indices[t * 3]), b = this.v(indices[t * 3 + 1]), c = this.v(indices[t * 3 + 2]);
            const n = norm(cross(sub(b, a), sub(c, a)));
            this.normals.set(n, t * 3);
            const lo = [0, 1, 2].map((k) => Math.floor((Math.min(a[k], b[k], c[k]) - this.min[k]) / cell));
            const hi = [0, 1, 2].map((k) => Math.floor((Math.max(a[k], b[k], c[k]) - this.min[k]) / cell));
            for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
                const key = (x * 4096 + y) * 4096 + z;
                let list = this.grid.get(key);
                if (!list) { list = []; this.grid.set(key, list); }
                list.push(t);
            }
        }
    }
    v(i) { return [this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]]; }
    /** Signed distance to the surface, searched within `reach` metres; +reach when nothing is that close. */
    sdf(q, reach = 0.03) {
        const c = [0, 1, 2].map((k) => Math.floor((q[k] - this.min[k]) / this.cell));
        const r = Math.ceil(reach / this.cell);
        let best = Infinity, bestT = -1, bestP = null;
        const seen = new Set();
        for (let x = c[0] - r; x <= c[0] + r; x++) for (let y = c[1] - r; y <= c[1] + r; y++) for (let z = c[2] - r; z <= c[2] + r; z++) {
            const list = this.grid.get((x * 4096 + y) * 4096 + z);
            if (!list) continue;
            for (const t of list) {
                if (seen.has(t)) continue;
                seen.add(t);
                const p = closestOnTri(q, this.v(this.I[t * 3]), this.v(this.I[t * 3 + 1]), this.v(this.I[t * 3 + 2]));
                const d = len(sub(q, p));
                if (d < best) { best = d; bestT = t; bestP = p; }
            }
        }
        if (bestT < 0 || best > reach) return reach;
        const n = [this.normals[bestT * 3], this.normals[bestT * 3 + 1], this.normals[bestT * 3 + 2]];
        // Inside when behind the nearest face. At an edge or corner use the direction to the point.
        const s = dot(sub(q, bestP), n);
        return s < 0 ? -best : best;
    }
}

export function closestOnTri(p, a, b, c) {
    const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
    const d1 = dot(ab, ap), d2 = dot(ac, ap);
    if (d1 <= 0 && d2 <= 0) return a;
    const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) return b;
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return add(a, scale(ab, v)); }
    const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
    if (d6 >= 0 && d5 <= d6) return c;
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return add(a, scale(ac, w)); }
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return add(b, scale(sub(c, b), w)); }
    const denom = 1 / (va + vb + vc), v = vb * denom, w = vc * denom;
    return add(a, add(scale(ab, v), scale(ac, w)));
}
