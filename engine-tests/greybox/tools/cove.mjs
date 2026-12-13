// XZ footprint of the north landing and the exposed cove, in game metres.
// The local replacement is in the two island files so both loaders select the
// very same detail tier as the drawing. Keep the south arm and dock intact.
export const footprint = [18.12, 24.86, 7.61, 14.04];

function cut(poly, axis, edge, dir) {
    const keep = [], reject = [];
    let a = poly.at(-1), da = dir * (a[axis] - edge);
    for (const b of poly) {
        const db = dir * (b[axis] - edge);
        if (da * db < 0) {
            const p = a.map((v, i) => v + (b[i] - v) * da / (da - db));
            p[axis] = edge;
            keep.push(p);
            reject.push(p);
        }
        if (db >= 0) keep.push(b);
        if (db <= 0) reject.push(b);
        a = b;
        da = db;
    }
    return [keep, reject];
}

// Split straddling faces at the actual boundary. Dropping by centre leaves
// open T-junctions. Avoid a hull across the cut, even for the old box proxies.
export function crop({ positions, indices }, inside, box = footprint) {
    const [x, X, z, Z] = box, pts = [], tris = [], vertices = new Map();
    const planes = [[0,x,1],[0,X,-1],[2,z,1],[2,Z,-1]];
    function vertex(p) {
        const q = p.map(Math.fround), k = q.join(',');
        if (!vertices.has(k)) { vertices.set(k, pts.length / 3); pts.push(...q); }
        return vertices.get(k);
    }
    function emit(poly) {
        for (let j = 2; j < poly.length; j++) {
            const a = vertex(poly[0]), b = vertex(poly[j-1]), c = vertex(poly[j]);
            if (a !== b && a !== c && b !== c) tris.push(a,b,c);
        }
    }
    for (let i = 0; i < indices.length; i += 3) {
        const a = 3*indices[i], b = 3*indices[i+1], c = 3*indices[i+2], v = positions;
        const outside = Math.max(v[a],v[b],v[c]) < x || Math.min(v[a],v[b],v[c]) > X ||
            Math.max(v[a+2],v[b+2],v[c+2]) < z || Math.min(v[a+2],v[b+2],v[c+2]) > Z;
        if (outside && inside) continue;
        let poly = [a,b,c].map(k => [v[k],v[k+1],v[k+2]]);
        if (!outside) {
            for (const plane of planes) {
                const [rest, trimmed] = cut(poly,...plane);
                if (!inside && trimmed.length >= 3) emit(trimmed);
                poly = rest;
                if (poly.length < 3) break;
            }
        }
        if (inside || outside) emit(poly);
    }
    return { positions: Float32Array.from(pts), indices: Uint32Array.from(tris) };
}

export function outsideCove(solid) {
    if (!/^way\.(rise\.arm-north-east(\.stone-face)?|bank\.turf|spur|landing|retaining\.walls|boardwalk\.(west|east|rail)|cove\.(saddle|ledges)|notch\.bed|broken\.board\.braces)$/.test(solid.name)) return solid;
    const geometry = crop(solid, false);
    if (!geometry.indices.length) return null;
    return { name: solid.name, extras: { ...solid.extras, collision_shape:'mesh' }, ...geometry };
}
