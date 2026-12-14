import type { GroundData } from '../../../src/world/grass/index.ts';

/** Sample the loaded tier's terrain at metre-square texel centres. The clear border
 * keeps the sunset line level over the sea. Where surfaces overlap, use the top. */
export function sunsetGroundMap(surfaces: ReadonlyArray<Pick<GroundData, 'positions' | 'indices'>>) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const { positions } of surfaces) {
        for (let i = 0; i < positions.length; i += 3) {
            minX = Math.min(minX, positions[i]!);
            maxX = Math.max(maxX, positions[i]!);
            minZ = Math.min(minZ, positions[i + 2]!);
            maxZ = Math.max(maxZ, positions[i + 2]!);
        }
    }
    const x0 = Math.floor(minX) - 1, z0 = Math.floor(minZ) - 1;
    const sizeX = Math.ceil(maxX) - x0 + 1, sizeZ = Math.ceil(maxZ) - z0 + 1;
    const heights = new Float32Array(sizeX * sizeZ).fill(-Infinity);
    for (const { positions: p, indices } of surfaces) {
        for (let i = 0; i < indices.length; i += 3) {
            const a = 3 * indices[i]!, b = 3 * indices[i + 1]!, c = 3 * indices[i + 2]!;
            const ax = p[a]!, az = p[a + 2]!, bx = p[b]!, bz = p[b + 2]!, cx = p[c]!, cz = p[c + 2]!;
            const det = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
            if (Math.abs(det) < 1e-9) continue;
            const zStart = Math.ceil(Math.min(az, bz, cz) - 0.5), zEnd = Math.floor(Math.max(az, bz, cz) - 0.5);
            const xStart = Math.ceil(Math.min(ax, bx, cx) - 0.5), xEnd = Math.floor(Math.max(ax, bx, cx) - 0.5);
            for (let z = zStart; z <= zEnd; z++) {
                for (let x = xStart; x <= xEnd; x++) {
                    const dx = x + 0.5 - ax, dz = z + 0.5 - az;
                    const u = (dx * (cz - az) - dz * (cx - ax)) / det;
                    const v = ((bx - ax) * dz - (bz - az) * dx) / det;
                    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
                    const h = p[a + 1]! * (1 - u - v) + p[b + 1]! * u + p[c + 1]! * v;
                    const pixel = (z - z0) * sizeX + x - x0;
                    heights[pixel] = Math.max(heights[pixel]!, h);
                }
            }
        }
    }
    for (let i = 0; i < heights.length; i++) if (heights[i] === -Infinity) heights[i] = 0;
    return { heights, rect: { x0, z0, sizeX, sizeZ } };
}
