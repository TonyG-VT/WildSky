import { finish } from '../../core/slices.ts';

// Build the capsule surface from the upward faces of the actual treads. A moving plane fitted
// over several steps follows the curve of each flight without reproducing chipped noses or risers.
export function stairRamp(meshes) {
    return finish(stairRampSteps(meshes));
}

// The same work, yielding after each tread triangle and each point, so the game can do it in slices.
export function* stairRampSteps(meshes) {
    const spacing = 0.16,
        radius = 3.5;
    // A number for each grid point, good for 2 km each way. A string took far longer to look up.
    const key = (i, j) => i * 0x8000 + j;
    const tops = new Map();
    for (const { positions: p, indices } of meshes) {
        for (let k = 0; k < indices.length; k += 3) {
            yield;
            const a = 3 * indices[k],
                b = 3 * indices[k + 1],
                c = 3 * indices[k + 2];
            const x = p[a],
                z = p[a + 2],
                ux = p[b] - x,
                uz = p[b + 2] - z;
            const vx = p[c] - x,
                vz = p[c + 2] - z,
                det = ux * vz - uz * vx;
            if (det >= -1e-6) continue;
            for (
                let i = Math.ceil(Math.min(x, p[b], p[c]) / spacing);
                i <= Math.floor(Math.max(x, p[b], p[c]) / spacing);
                i++
            ) {
                for (
                    let j = Math.ceil(Math.min(z, p[b + 2], p[c + 2]) / spacing);
                    j <= Math.floor(Math.max(z, p[b + 2], p[c + 2]) / spacing);
                    j++
                ) {
                    const dx = i * spacing - x,
                        dz = j * spacing - z;
                    const u = (dx * vz - dz * vx) / det,
                        v = (ux * dz - uz * dx) / det;
                    if (u < 0 || v < 0 || u + v > 1) continue;
                    const h = p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]);
                    const id = key(i, j);
                    if (h > (tops.get(id)?.h ?? -Infinity)) tops.set(id, { i, j, h });
                }
            }
        }
    }
    // Bridge small joints between stones; leave a flight's sides and its open end free.
    const surface = new Map();
    for (const { i, j } of tops.values())
        for (let di = -1; di <= 1; di++)
            for (let dj = -1; dj <= 1; dj++) {
                const id = key(i + di, j + dj);
                if (!surface.has(id)) surface.set(id, { i: i + di, j: j + dj });
            }
    const positions = [],
        indices = [];
    const kernels = [];
    const range = Math.ceil(radius / spacing);
    for (let di = -range; di <= range; di++)
        for (let dj = -range; dj <= range; dj++) {
            const x = di * spacing,
                z = dj * spacing,
                r2 = (x * x + z * z) / (radius * radius);
            if (r2 < 1) kernels.push({ di, dj, x, z, w: (1 - r2) ** 2 });
        }
    for (const point of surface.values()) {
        yield;
        const { i, j } = point;
        let highest = -Infinity,
            mass = 0,
            sx = 0,
            sz = 0,
            sy = 0,
            sxx = 0,
            sxz = 0,
            szz = 0,
            sxy = 0,
            szy = 0;
        for (const { di, dj, x, z, w } of kernels) {
            const t = tops.get(key(i + di, j + dj));
            if (!t) continue;
            highest = Math.max(highest, t.h);
            mass += w;
            sx += w * x;
            sz += w * z;
            sy += w * t.h;
            sxx += w * x * x;
            sxz += w * x * z;
            szz += w * z * z;
            sxy += w * x * t.h;
            szy += w * z * t.h;
        }
        // Least-squares height at the centre of the kernel; one-sided samples at the
        // margin still predict the slope there, instead of flattening into a rim.
        const xx = sxx - (sx * sx) / mass,
            xz = sxz - (sx * sz) / mass,
            zz = szz - (sz * sz) / mass;
        const xy = sxy - (sx * sy) / mass,
            zy = szy - (sz * sy) / mass,
            d = xx * zz - xz * xz;
        const gx = d > 1e-8 ? (xy * zz - zy * xz) / d : 0,
            gz = d > 1e-8 ? (zy * xx - xy * xz) / d : 0;
        point.index = positions.length / 3;
        // The mean crosses halfway up each stone's nose. Support the foot on the
        // upper envelope (half a typical riser) so the bank under the steps cannot
        // protrude through the ramp and make a downhill walker lose contact.
        const height = (sy - gx * sx - gz * sz) / mass + 0.11;
        // A one-sided fit can project the slope above the last tread, leaving a
        // floating lip that pinches the capsule against the cart on the landing.
        positions.push(i * spacing, Math.min(height, highest), j * spacing);
    }
    for (const p of surface.values()) {
        const e = surface.get(key(p.i + 1, p.j)),
            s = surface.get(key(p.i, p.j + 1)),
            se = surface.get(key(p.i + 1, p.j + 1));
        if (e && s) indices.push(p.index, s.index, e.index);
        if (e && s && se) indices.push(e.index, s.index, se.index);
    }
    return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
