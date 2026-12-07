// geom.mjs: grey-box parts as plain data, with no engine in it. Every place in the grey box is a list of parts.
//
// A part: {
//   name,            unique, small letters, digits, dots and dashes (the drop-in spec's rule 8)
//   faces,           polygons [[x, y, z], ...], each wound counter-clockwise seen from outside, in the part's frame
//   col,             how it collides: 'hull' (the convex hull of its face points), 'trimesh' (its triangles, for
//                    static ground only), or null (drawn only: nobody can reach it)
//   draw,            false for collision that is never drawn (keep-in walls over rails, keep-outs over water)
//   tag,             what it is for the controller and the checks: 'ground', 'wall', 'thin', 'slide', 'roof',
//                    'trellis', 'trellis-rail', 'deck', 'gate', 'keep-in', 'keep-out', 'water', 'decor', ...
//   group,           'static' (the island), 'ferry' (on the ferry's ride frame), 'thin' (bumped into, seen through)
//   frame,           'world' or 'ferry'
//   colour, opacity, the grey box's flat colour (a tint by what it is, never the look)
//   info,            anything the controller reads (a trellis, a roof's trellis, a gate)
//   place,           which place it belongs to (for the map and the checks)
// }
// Units are metres, glTF axes: +Y up, right-handed. The island's frame is the built roost corner's
// (aetherwild/art/3d/m1/world/world.json): the origin is anchor.roost, +X east, +Z south.

export const C = {
    grass: [0.52, 0.60, 0.46], grassDark: [0.44, 0.53, 0.38], slide: [0.46, 0.66, 0.36], hill: [0.50, 0.58, 0.44],
    path: [0.72, 0.68, 0.60], cobble: [0.68, 0.64, 0.58], stone: [0.63, 0.61, 0.58], stoneDark: [0.50, 0.49, 0.47],
    rock: [0.55, 0.51, 0.46], wood: [0.62, 0.50, 0.38], woodDark: [0.48, 0.38, 0.29], roof: [0.68, 0.42, 0.34],
    plaster: [0.80, 0.78, 0.72], brass: [0.78, 0.64, 0.32], water: [0.38, 0.62, 0.84], spring: [0.98, 0.90, 0.58],
    window: [1.0, 0.86, 0.46], canvas: [0.93, 0.89, 0.80], awning: [0.78, 0.44, 0.40], cloth: [0.48, 0.58, 0.70],
    flower: [0.58, 0.68, 0.52], longGrass: [0.66, 0.76, 0.40], tree: [0.42, 0.56, 0.36], trunk: [0.45, 0.36, 0.28],
    ferry: [0.64, 0.52, 0.40], ferryDark: [0.50, 0.40, 0.31], cabin: [0.58, 0.62, 0.70], balloon: [0.94, 0.90, 0.82],
    rotor: [0.80, 0.68, 0.38], fin: [0.86, 0.66, 0.36], keepIn: [0.9, 0.3, 0.3], built: [0.70, 0.66, 0.60],
    builtWood: [0.60, 0.50, 0.40], deck: [0.62, 0.50, 0.38],
};

// ------------------------------------------------------------------------------------------------ vectors
export const v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; },
};
export const DEG = Math.PI / 180;

/** A transform: yaw about +Y (degrees, turning +Z toward +X, the walker's headings), then a move. Optional tilt
 * (degrees about +X then +Z, applied before the yaw) for a leaning tower. */
export function tf({ pos = [0, 0, 0], yaw = 0, tiltX = 0, tiltZ = 0 } = {}) {
    const cy = Math.cos(yaw * DEG), sy = Math.sin(yaw * DEG);
    const cx = Math.cos(tiltX * DEG), sx = Math.sin(tiltX * DEG);
    const cz = Math.cos(tiltZ * DEG), sz = Math.sin(tiltZ * DEG);
    return (p) => {
        let [x, y, z] = p;
        if (tiltX) { const y2 = y * cx - z * sx, z2 = y * sx + z * cx; y = y2; z = z2; }
        if (tiltZ) { const x2 = x * cz - y * sz, y2 = x * sz + y * cz; x = x2; y = y2; }
        return [x * cy + z * sy + pos[0], y + pos[1], -x * sy + z * cy + pos[2]];
    };
}
/** The quaternion [x, y, z, w] of a yaw (walker degrees: 0 faces +Z, 90 faces +X). */
export const qYawDeg = (yaw) => [0, Math.sin(yaw * DEG / 2), 0, Math.cos(yaw * DEG / 2)];

// ------------------------------------------------------------------------------------------------ parts
const defaults = { col: 'hull', draw: true, tag: 'wall', group: 'static', frame: 'world', colour: C.stone, opacity: 1, info: null, place: null };
export function part(name, faces, opts = {}) {
    return { ...defaults, ...opts, name, faces };
}

/** Applies a transform to every face point of a list of parts (in place) and returns them. */
export function movePart(p, f) { p.faces = p.faces.map((poly) => poly.map(f)); return p; }

/** Faces of an axis-aligned box from min to max. */
export function boxFaces(min, max) {
    const [x0, y0, z0] = min, [x1, y1, z1] = max;
    return [
        [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]],   // +x
        [[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]],   // -x
        [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]],   // +y
        [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]],   // -y
        [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],   // +z
        [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]],   // -z
    ];
}
/** An axis-aligned box part. */
export function box(name, min, max, opts = {}) { return part(name, boxFaces(min, max), opts); }
/** A box of size [sx, sy, sz] whose foot middle is at `at`, turned by yaw (degrees). */
export function block(name, at, size, yaw = 0, opts = {}) {
    const [sx, sy, sz] = size;
    const p = part(name, boxFaces([-sx / 2, 0, -sz / 2], [sx / 2, sy, sz / 2]), opts);
    return movePart(p, tf({ pos: at, yaw }));
}

/** A vertical prism over a polygon [[x, z], ...] (counter-clockwise seen from above, +Y up: that is clockwise
 * in x right / z down), from y0 to y1. Convex polygons collide as hulls. */
export function prism(name, poly, y0, y1, opts = {}) {
    const P = orientCCW(poly);
    const faces = [];
    faces.push(P.map(([x, z]) => [x, y1, z]).reverse());                   // top (seen from above)
    faces.push(P.map(([x, z]) => [x, y0, z]));                             // bottom
    for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length];
        faces.push([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]]);
    }
    return part(name, fixWinding(faces), opts);
}

/** A polygon's signed area in x-z (positive = counter-clockwise when +X is right and +Z is up on paper). */
export function areaXZ(poly) { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
function orientCCW(poly) { return areaXZ(poly) < 0 ? poly.slice().reverse() : poly.slice(); }

/** Makes every face of a closed convex-ish solid wind outward (by its centroid). */
export function fixWinding(faces) {
    const all = faces.flat();
    const c = all.reduce((a, p) => [a[0] + p[0] / all.length, a[1] + p[1] / all.length, a[2] + p[2] / all.length], [0, 0, 0]);
    return faces.map((f) => {
        const n = polyNormal(f);
        const fc = f.reduce((a, p) => [a[0] + p[0] / f.length, a[1] + p[1] / f.length, a[2] + p[2] / f.length], [0, 0, 0]);
        return v3.dot(n, v3.sub(fc, c)) < 0 ? f.slice().reverse() : f;
    });
}
export function polyNormal(f) {
    // Newell's method
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < f.length; i++) {
        const a = f[i], b = f[(i + 1) % f.length];
        nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    return v3.norm([nx, ny, nz]);
}

/** A cylinder standing on (cx, y0, cz), or a frustum when r1 differs from r0. */
export function cyl(name, cx, cz, r0, y0, y1, opts = {}, { r1 = r0, sides = 20, phase = 0 } = {}) {
    const ring = (r, y) => Array.from({ length: sides }, (_, i) => { const a = phase + (i / sides) * Math.PI * 2; return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]; });
    const lo = ring(r0, y0), hi = ring(r1, y1);
    const faces = [hi.slice().reverse(), lo.slice()];
    for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        faces.push([lo[i], hi[i], hi[j], lo[j]]);
    }
    if (r1 <= 1e-6) throw new Error(`${name}: use cone() for a pointed top`);
    return part(name, fixWinding(faces), opts);
}
/** A cone (r1 = 0 at the top): its top ring collapses to a point. */
export function cone(name, cx, cz, r0, y0, y1, opts = {}, sides = 20) {
    const lo = Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2; return [cx + Math.cos(a) * r0, y0, cz + Math.sin(a) * r0]; });
    const tip = [cx, y1, cz];
    const faces = [lo.slice()];
    for (let i = 0; i < sides; i++) faces.push([lo[i], tip, lo[(i + 1) % sides]]);
    return part(name, fixWinding(faces), opts);
}
/** An ellipsoid, drawn only (the balloon, tree crowns). */
export function ellipsoid(name, c, r, opts = {}, seg = 20, rings = 10) {
    const pts = [];
    for (let j = 0; j <= rings; j++) {
        const th = (j / rings) * Math.PI;
        const row = [];
        for (let i = 0; i < seg; i++) {
            const ph = (i / seg) * Math.PI * 2;
            row.push([c[0] + r[0] * Math.sin(th) * Math.cos(ph), c[1] + r[1] * Math.cos(th), c[2] + r[2] * Math.sin(th) * Math.sin(ph)]);
        }
        pts.push(row);
    }
    const faces = [];
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
        const a = pts[j][i], b = pts[j][(i + 1) % seg], c2 = pts[j + 1][(i + 1) % seg], d = pts[j + 1][i];
        if (j === 0) faces.push([a, d, c2]);
        else if (j === rings - 1) faces.push([a, d, b]);
        else faces.push([a, d, c2, b]);
    }
    return part(name, fixWinding(faces), { col: null, ...opts });
}

/** The convex hull of a set of points as a part (its faces found by brute force: fine for up to ~40 points). */
export function hull(name, points, opts = {}) { return part(name, hullFaces(points), opts); }
export function hullFaces(pts) {
    const faces = [], seen = new Set();
    const n = pts.length;
    const S = v3.sub, X = v3.cross, D = v3.dot;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
        const nn = X(S(pts[j], pts[i]), S(pts[k], pts[i]));
        const l = Math.hypot(nn[0], nn[1], nn[2]);
        if (l < 1e-9) continue;
        let nrm = [nn[0] / l, nn[1] / l, nn[2] / l];
        const d = D(nrm, pts[i]);
        let pos = 0, neg = 0;
        for (const p of pts) { const s = D(nrm, p) - d; if (s > 1e-6) pos++; else if (s < -1e-6) neg++; }
        if (pos && neg) continue;
        if (pos) nrm = nrm.map((v) => -v);
        const key = nrm.map((v) => v.toFixed(4)).join(',') + '|' + D(nrm, pts[i]).toFixed(4);
        if (seen.has(key)) continue;
        seen.add(key);
        const on = pts.filter((p) => Math.abs(D(nrm, p) - D(nrm, pts[i])) < 1e-6);
        // unique points on the face, sorted round it
        const uniq = [];
        for (const p of on) if (!uniq.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-7)) uniq.push(p);
        const c = uniq.reduce((a, p) => [a[0] + p[0] / uniq.length, a[1] + p[1] / uniq.length, a[2] + p[2] / uniq.length], [0, 0, 0]);
        const ax = v3.norm(S(uniq[0], c)), ay = X(nrm, ax);
        uniq.sort((p, q) => Math.atan2(D(S(p, c), ay), D(S(p, c), ax)) - Math.atan2(D(S(q, c), ay), D(S(q, c), ax)));
        // keep only the corners (drop points on the edges between them)
        const corners = uniq.filter((p, idx) => {
            const a = uniq[(idx - 1 + uniq.length) % uniq.length], b = uniq[(idx + 1) % uniq.length];
            return v3.len(X(S(p, a), S(b, p))) > 1e-9;
        });
        if (corners.length >= 3) faces.push(corners);
    }
    return faces;
}

/** A slab between two points along the ground: a wall from a to b ([x, z]) of thickness t, from y0 to y1. */
export function wall(name, a, b, t, y0, y1, opts = {}) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const L = Math.hypot(dx, dz);
    const nx = (-dz / L) * t / 2, nz = (dx / L) * t / 2;
    return prism(name, [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]], y0, y1, opts);
}

/** A ramp (a wedge) rising from the line at `low` to the line at `high`: each [x, y, z] of its left and right
 * ends, so low = [[x, y, z] left, [x, y, z] right], high likewise; it goes down to yBase. */
export function wedge(name, low, high, yBase, opts = {}) {
    const pts = [...low, ...high, ...low.map((p) => [p[0], yBase, p[2]]), ...high.map((p) => [p[0], yBase, p[2]])];
    return hull(name, pts, opts);
}

// ------------------------------------------------------------------------------------------------ polygons
/** Is (x, z) inside the polygon [[x, z], ...] (even-odd)? */
export function inside(poly, x, z) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, zi] = poly[i], [xj, zj] = poly[j];
        if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
}
/** Distance from (x, z) to the polygon's edge. */
export function edgeDistance(poly, x, z) {
    let best = Infinity;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        best = Math.min(best, Math.hypot(x - (a[0] + t * dx), z - (a[1] + t * dz)));
    }
    return best;
}
/** Sutherland-Hodgman: a (possibly concave) polygon clipped by an axis-aligned rectangle (convex). */
export function clipToRect(poly, x0, z0, x1, z1) {
    let out = poly;
    const edges = [
        [(p) => p[0] >= x0, (a, b) => { const t = (x0 - a[0]) / (b[0] - a[0]); return [x0, a[1] + t * (b[1] - a[1])]; }],
        [(p) => p[0] <= x1, (a, b) => { const t = (x1 - a[0]) / (b[0] - a[0]); return [x1, a[1] + t * (b[1] - a[1])]; }],
        [(p) => p[1] >= z0, (a, b) => { const t = (z0 - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), z0]; }],
        [(p) => p[1] <= z1, (a, b) => { const t = (z1 - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), z1]; }],
    ];
    for (const [inF, cut] of edges) {
        const src = out;
        out = [];
        if (!src.length) break;
        for (let i = 0; i < src.length; i++) {
            const cur = src[i], prev = src[(i - 1 + src.length) % src.length];
            const ci = inF(cur), pi = inF(prev);
            if (ci) { if (!pi) out.push(cut(prev, cur)); out.push(cur); } else if (pi) out.push(cut(prev, cur));
        }
    }
    // drop repeated points
    const res = [];
    for (const p of out) if (!res.length || Math.hypot(p[0] - res[res.length - 1][0], p[1] - res[res.length - 1][1]) > 1e-7) res.push(p);
    if (res.length > 1 && Math.hypot(res[0][0] - res[res.length - 1][0], res[0][1] - res[res.length - 1][1]) < 1e-7) res.pop();
    return res;
}
/** Ear clipping of a simple polygon [[x, z], ...]: triangles as index triples. */
export function earcut2(poly) {
    const n = poly.length;
    if (n < 3) return [];
    const P = areaXZ(poly) < 0 ? poly.map((_, i) => n - 1 - i) : poly.map((_, i) => i);
    const idx = P.slice();
    const tris = [];
    const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const inTri = (p, a, b, c) => cr(a, b, p) >= -1e-12 && cr(b, c, p) >= -1e-12 && cr(c, a, p) >= -1e-12;
    let guard = 0;
    while (idx.length > 3 && guard++ < 10000) {
        let cut = false;
        for (let i = 0; i < idx.length; i++) {
            const ia = idx[(i - 1 + idx.length) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
            const a = poly[ia], b = poly[ib], c = poly[ic];
            if (cr(a, b, c) <= 1e-12) continue;   // reflex or flat
            let ok = true;
            for (const j of idx) { if (j === ia || j === ib || j === ic) continue; if (inTri(poly[j], a, b, c)) { ok = false; break; } }
            if (!ok) continue;
            tris.push([ia, ib, ic]);
            idx.splice(i, 1);
            cut = true;
            break;
        }
        if (!cut) {
            // flat leftovers: drop the flattest vertex
            let worst = 0, wv = Infinity;
            for (let i = 0; i < idx.length; i++) {
                const a = poly[idx[(i - 1 + idx.length) % idx.length]], b = poly[idx[i]], c = poly[idx[(i + 1) % idx.length]];
                const v = Math.abs(cr(a, b, c));
                if (v < wv) { wv = v; worst = i; }
            }
            idx.splice(worst, 1);
        }
    }
    if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
    return tris;
}

/** A closed smooth outline through control points [[x, z, sharp?], ...] (Catmull-Rom between smooth points,
 * straight lines next to sharp ones), sampled about every `step` metres. */
export function outlineFrom(ctrl, step = 0.6) {
    const n = ctrl.length;
    const out = [];
    for (let i = 0; i < n; i++) {
        const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
        const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
        const k = Math.max(1, Math.ceil(L / step));
        const straight = p1[2] || p2[2];
        for (let s = 0; s < k; s++) {
            const t = s / k;
            if (straight) { out.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]); continue; }
            const t2 = t * t, t3 = t2 * t;
            const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
            out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
        }
    }
    return out;
}

/** Triangles of a part's faces (fans: every face here is convex or a ground cell made convex by ear clipping). */
export function partTriangles(p) {
    const tris = [];
    for (const f of p.faces) for (let i = 1; i < f.length - 1; i++) tris.push([f[0], f[i], f[i + 1]]);
    return tris;
}
/** The axis-aligned bounds of a part. */
export function bounds(p) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const f of p.faces) for (const q of f) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
    return { lo, hi };
}

/** An open smooth line through points [[x, z], ...] (Catmull-Rom, the ends' tangents from their neighbours),
 * sampled about every `step` metres, from the first point to the last. */
export function openCurve(pts, step = 1) {
    const n = pts.length;
    const out = [];
    for (let i = 0; i < n - 1; i++) {
        const p1 = pts[i], p2 = pts[i + 1];
        const p0 = i > 0 ? pts[i - 1] : [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]];
        const p3 = i + 2 < n ? pts[i + 2] : [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
        const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
        const k = Math.max(1, Math.ceil(L / step));
        for (let s = 0; s < k; s++) {
            const t = s / k, t2 = t * t, t3 = t2 * t;
            const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
            out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
        }
    }
    out.push(pts[n - 1].slice(0, 2));
    return out;
}
/** A ramp from 0 to 1 over s in [0, 1] with rounded ends: the ramp smoothed by a box k0 wide at its foot and k1 at
 * its top (C1: no kink a foot can feel). */
export function softRamp(s, k0 = 0.1, k1 = 0.1) {
    if (s <= -k0) return 0;
    if (s < k0) return (s + k0) * (s + k0) / (4 * k0);
    if (s <= 1 - k1) return s;
    if (s < 1 + k1) return 1 - (1 + k1 - s) * (1 + k1 - s) / (4 * k1);
    return 1;
}
