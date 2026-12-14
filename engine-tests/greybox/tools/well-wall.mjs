// The square exports a capped outer cylinder. Retain its footprint and height,
// and connect its outer stones to the 48 cm shaft specified by the layout.
export function wellWallGeometry(outer, innerRadius) {
    const floor = Math.min(...outer.filter((_, i) => i % 3 === 1));
    const top = Math.max(...outer.filter((_, i) => i % 3 === 1));
    const rim = new Map();
    for (let i = 0; i < outer.length; i += 3) {
        if (outer[i + 1] === floor) rim.set([outer[i], outer[i + 2]].join(','), [outer[i], outer[i + 2]]);
    }
    const ring = [...rim.values()];
    const x = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
    const z = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
    ring.sort((a, b) => Math.atan2(a[1]-z, a[0]-x) - Math.atan2(b[1]-z, b[0]-x));
    const positions = [], indices = [];
    for (const [ox, oz] of ring) {
        const radius = Math.hypot(ox - x, oz - z);
        if (radius <= innerRadius) throw new Error('Unexpected solid vertex inside the square well footprint');
        const ix = x + (ox - x) * innerRadius / radius, iz = z + (oz - z) * innerRadius / radius;
        positions.push(ox, floor, oz, ox, top, oz, ix, top, iz, ix, floor, iz);
    }
    for (let i = 0; i < ring.length; i++) {
        const current = i * 4, next = (i + 1) % ring.length * 4;
        for (let side = 0; side < 4; side++) {
            const end = (side + 1) % 4;
            indices.push(current + side, current + end, next + side, current + end, next + end, next + side);
        }
    }
    return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}
