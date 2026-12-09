// Cut-stone facing for the folded bridge's foundation. The walking hull supplies the
// footprint and bearing height. The bottom course continues below the uneven rim.
import { bounds, boxFaces, fixWinding, polyNormal } from './geom.mjs';
import { createRng } from '../../../src/core/sky/rng.ts';

export function bridgeFooting(proxy) {
    const { lo, hi } = bounds(proxy);
    const rng = createRng('Haven west rim bridge stones');
    const faces = [], uv = [], colors = [];

    function append(polygons, tint) {
        const offset = [rng.float(), rng.float()];
        const rgba = [...tint.map(v => Math.round(255 * v)), 255];
        for (const face of polygons) {
            const normal = polyNormal(face);
            const up = Math.abs(normal[1]) > 0.65;
            const alongX = Math.abs(normal[2]) > Math.abs(normal[0]);
            faces.push(face);
            for (const [x, y, z] of face) {
                uv.push((up || alongX ? x : z) * 0.83 + offset[0], (up ? z : -y) * 0.83 + offset[1]);
                colors.push(...rgba);
            }
        }
    }

    function stone(x0, x1, z0, z1, bottom, top) {
        const gap = 0.007;
        x0 += gap; x1 -= gap; z0 += gap; z1 -= gap;
        const chips = Array.from({ length: 8 }, () => rng.range(0.022, 0.080));
        const outline = [[x0 + chips[0], z0], [x1 - chips[1], z0], [x1, z0 + chips[2]],
            [x1, z1 - chips[3]], [x1 - chips[4], z1], [x0 + chips[5], z1], [x0, z1 - chips[6]], [x0, z0 + chips[7]]];
        const bevel = rng.range(0.019, 0.045);
        const ring = (y, inset) => outline.map(([x, z]) => [
            x + inset * Math.sign((x0 + x1) * 0.5 - x), y,
            z + inset * Math.sign((z0 + z1) * 0.5 - z)
        ]);
        const rings = [ring(bottom + 0.006, bevel), ring(bottom + bevel, 0),
            ring(top - bevel * 1.2, 0), ring(top - rng.range(0.001, 0.006), bevel)];
        const shell = [rings[3]];
        for (let j = 1; j < rings.length; j++) {
            for (let i = 0; i < outline.length; i++) {
                const k = (i + 1) % outline.length;
                shell.push([rings[j - 1][i], rings[j - 1][k], rings[j][k], rings[j][i]]);
            }
        }
        const shade = rng.range(0.73, 1);
        append(fixWinding(shell), [shade, shade * rng.range(0.89, 0.99), shade * rng.range(0.77, 0.91)]);
    }

    function divisions(start, end, count, stagger) {
        const range = [start];
        for (let i = 1; i < count; i++) range.push(start + (end - start) * (i + stagger + rng.range(-0.12, 0.12)) / count);
        range.push(end);
        return range;
    }
    const heights = [lo[1] - 0.45, lo[1] + 0.02, hi[1] - 0.71, hi[1] - 0.47, hi[1] - 0.24, hi[1]];
    for (let row = 0; row < heights.length - 1; row++) {
        const cap = row === heights.length - 2;
        const ledge = [0.076, 0.043, 0.020, -0.020, 0][row];
        const zs = divisions(lo[2] - ledge, hi[2] + ledge, cap ? 4 : 6, row % 2 ? 0.17 : -0.12);
        for (let j = 0; j < zs.length - 1; j++) {
            const xs = divisions(lo[0] - ledge, hi[0] + ledge, cap ? 4 : 6, (row + j) % 2 ? -0.25 : 0.23);
            for (let i = 0; i < xs.length - 1; i++) {
                if (!cap && i > 0 && i < xs.length - 2 && j > 0 && j < zs.length - 2) continue;
                stone(xs[i], xs[i + 1], zs[j], zs[j + 1], heights[row], heights[row + 1]);
            }
        }
    }
    // Recessed mortar behind the joints also closes the rim-facing side against the bright sky.
    append(boxFaces([lo[0] + 0.065, heights[0], lo[2] + 0.065], [hi[0] - 0.065, hi[1] - 0.05, hi[2] - 0.065]), [0.38, 0.34, 0.27]);
    return { ...proxy, name: 'bridge.footing.masonry', col: null, faces, uv, colors };
}
