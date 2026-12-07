// Reads a .glb's own bytes for what the engine doesn't keep after loading: the island ground's positions,
// grass amounts (COLOR_0's red channel, the kit's grass rule) and triangles, for planting the grass and for
// the height of the ground under the walkers.

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NORMALIZE = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export async function readGlb(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(`${url}: not a GLB`);
    const jsonLen = dv.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
    return { json, buf, binOffset: 20 + jsonLen + 8 };
}

export function accessor(g, index) {
    const a = g.json.accessors[index];
    const bv = g.json.bufferViews[a.bufferView];
    const n = COMPONENTS[a.type];
    const T = TYPES[a.componentType];
    const elem = T.BYTES_PER_ELEMENT;
    const start = g.binOffset + (bv.byteOffset || 0) + (a.byteOffset || 0);
    const stride = bv.byteStride || n * elem;
    let out;
    if (stride === n * elem && start % elem === 0) {
        out = new T(g.buf, start, a.count * n).slice();
    } else {
        out = new T(a.count * n);
        const dv = new DataView(g.buf);
        for (let i = 0; i < a.count; i++) {
            for (let c = 0; c < n; c++) {
                const o = start + i * stride + c * elem;
                out[i * n + c] = elem === 1 ? (T === Int8Array ? dv.getInt8(o) : dv.getUint8(o))
                    : elem === 2 ? (T === Int16Array ? dv.getInt16(o, true) : dv.getUint16(o, true))
                        : (T === Float32Array ? dv.getFloat32(o, true) : dv.getUint32(o, true));
            }
        }
    }
    if (a.normalized && NORMALIZE[a.componentType]) {
        const f = new Float32Array(out.length);
        for (let i = 0; i < out.length; i++) f[i] = Math.max(out[i] / NORMALIZE[a.componentType], -1);
        out = f;
    }
    return { data: out, n, count: a.count };
}

/** Every primitive of the meshes whose node name matches, with positions, colours (if any) and indices. */
export function primitives(g, nodeName, materialName = null) {
    const out = [];
    for (const node of g.json.nodes) {
        if (node.name !== nodeName || node.mesh === undefined) continue;
        for (const p of g.json.meshes[node.mesh].primitives) {
            const mat = p.material !== undefined ? g.json.materials[p.material].name : null;
            if (materialName && mat !== materialName) continue;
            const pos = accessor(g, p.attributes.POSITION);
            const col = p.attributes.COLOR_0 !== undefined ? accessor(g, p.attributes.COLOR_0) : null;
            const idx = p.indices !== undefined ? accessor(g, p.indices).data : null;
            out.push({ material: mat, positions: pos.data, colors: col ? col.data : null, colorSize: col ? col.n : 0, indices: idx, count: pos.count });
        }
    }
    return out;
}

/**
 * A height grid over the ground's collision: for each cell, the highest triangle top under its middle.
 * heightAt(x, z) reads it with bilinear interpolation (null off the island).
 */
export function heightGrid(prims, cell = 0.5) {
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const p of prims) {
        for (let i = 0; i < p.count; i++) {
            const x = p.positions[i * 3], z = p.positions[i * 3 + 2];
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
    }
    const nx = Math.ceil((maxX - minX) / cell) + 1, nz = Math.ceil((maxZ - minZ) / cell) + 1;
    const h = new Float32Array(nx * nz).fill(NaN);
    for (const p of prims) {
        const P = p.positions, I = p.indices;
        const tris = I ? I.length / 3 : p.count / 3;
        for (let t = 0; t < tris; t++) {
            const a = I ? I[t * 3] : t * 3, b = I ? I[t * 3 + 1] : t * 3 + 1, c = I ? I[t * 3 + 2] : t * 3 + 2;
            const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
            const bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2];
            const cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2];
            const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            if (Math.abs(det) < 1e-9) continue;     // a wall face, seen from above
            const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - minX) / cell));
            const i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, cx) - minX) / cell));
            const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - minZ) / cell));
            const j1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz, cz) - minZ) / cell));
            for (let j = j0; j <= j1; j++) {
                const z = minZ + j * cell;
                for (let i = i0; i <= i1; i++) {
                    const x = minX + i * cell;
                    const w1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
                    const w2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
                    const w3 = 1 - w1 - w2;
                    if (w1 < -1e-6 || w2 < -1e-6 || w3 < -1e-6) continue;
                    const y = w1 * ay + w2 * by + w3 * cy;
                    const k = j * nx + i;
                    if (Number.isNaN(h[k]) || y > h[k]) h[k] = y;
                }
            }
        }
    }
    return {
        heightAt(x, z) {
            const fx = (x - minX) / cell, fz = (z - minZ) / cell;
            const i = Math.floor(fx), j = Math.floor(fz);
            if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return null;
            const u = fx - i, v = fz - j;
            const g = (ii, jj) => h[jj * nx + ii];
            const c = [g(i, j), g(i + 1, j), g(i, j + 1), g(i + 1, j + 1)];
            if (c.some((y) => Number.isNaN(y))) {
                const ok = c.filter((y) => !Number.isNaN(y));
                return ok.length ? Math.max(...ok) : null;
            }
            return (c[0] * (1 - u) + c[1] * u) * (1 - v) + (c[2] * (1 - u) + c[3] * u) * v;
        }
    };
}
