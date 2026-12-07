// Planting on the ground's own triangles (kit/m1-roost.yaml grass.fixes F1 and F3; drop-in spec rule 21).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BLADE_BYTES, bladeDensity, plantGround, readBlade, SHAPES, stalkDensity, type GroundData } from '../../../src/world/grass/plant.ts';
import { GRASS_TIERS } from '../../../src/world/grass/tiers.ts';

const high = GRASS_TIERS.high;

/** A flat square of ground, `n` x `n` cells of `cell` metres, at height y, with one amount everywhere. */
function square(n: number, cell: number, amount: number | ((x: number, z: number) => number), y: number | ((x: number, z: number) => number) = 0, x0 = 0, z0 = 0): GroundData {
    const positions: number[] = [], amounts: number[] = [], indices: number[] = [];
    for (let j = 0; j <= n; j++) {
        for (let i = 0; i <= n; i++) {
            const x = x0 + i * cell, z = z0 + j * cell;
            positions.push(x, typeof y === 'number' ? y : y(x, z), z);
            amounts.push(typeof amount === 'number' ? amount : amount(x, z));
        }
    }
    for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
            const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
            indices.push(a, c, b, b, c, d);
        }
    }
    return { positions: Float32Array.from(positions), indices, amounts: Float32Array.from(amounts) };
}

function allBlades(result: ReturnType<typeof plantGround>) {
    const out: ReturnType<typeof readBlade>[] = [];
    for (const t of result.tiles) for (const g of t.groups) for (let i = 0; i < g.count; i++) out.push(readBlade(g, i));
    return out;
}

describe('planting on the ground mesh', () => {
    it('plants about the tier density on full lawn, and none where the amount is 0', () => {
        const lawn = plantGround(square(10, 1, 0.5), { tier: high });
        const area = 100;
        expect(lawn.blades / area).toBeGreaterThan(high.lawnDensity * 0.9);
        expect(lawn.blades / area).toBeLessThan(high.lawnDensity * 1.1);
        const bare = plantGround(square(10, 1, 0), { tier: high });
        expect(bare.blades).toBe(0);
        expect(bare.tiles.length).toBe(0);
    });

    it('roots lie on the ground, on any island at any height (F1: within 5 cm; here exact to float)', () => {
        const hill = (x: number, z: number): number => 0.6 * Math.sin(x * 0.4) + 0.3 * Math.cos(z * 0.3);
        const island = square(12, 1, 0.75, hill);
        const lower = square(6, 1, 1, -11.5, 40, -24); // an islet 11.5 m down, as the M1 piece's
        const r1 = plantGround(island, { tier: high });
        const r2 = plantGround(lower, { tier: high });
        for (const b of allBlades(r1)) {
            // the ground under a root is the triangle's plane; on a 1 m grid of this hill the plane is within
            // a couple of cm of the curve, and the root must be on the plane: check against the bilinear surface
            const i = Math.floor(b.x), j = Math.floor(b.z);
            const fx = b.x - i, fz = b.z - j;
            const h00 = hill(i, j), h10 = hill(i + 1, j), h01 = hill(i, j + 1), h11 = hill(i + 1, j + 1);
            // the two triangles of the cell: (a c b) below the diagonal, (b c d) above
            const y = fx + fz <= 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
            expect(Math.abs(b.y - y)).toBeLessThan(0.001);
        }
        for (const b of allBlades(r2)) {
            expect(Math.abs(b.y + 11.5)).toBeLessThan(1e-4);
            expect(b.x).toBeGreaterThanOrEqual(40 - 1e-4);
            expect(b.z).toBeLessThanOrEqual(-24 + 6 + 1e-4);
        }
    });

    it('grows the lawn into long grass with seed stalks as the amount goes from 0.5 to 1', () => {
        const lawn = allBlades(plantGround(square(6, 1, 0.5), { tier: high }));
        const long = allBlades(plantGround(square(6, 1, 1), { tier: high }));
        const median = (v: number[]): number => v.sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
        const lawnL = median(lawn.map((b) => b.length));
        const longL = median(long.filter((b) => !b.stalk).map((b) => b.length));
        expect(lawnL).toBeGreaterThanOrEqual(SHAPES.lawn.length[0]);
        expect(lawnL).toBeLessThanOrEqual(SHAPES.lawn.length[1]);
        expect(longL).toBeGreaterThan(0.3);
        expect(lawn.some((b) => b.stalk)).toBe(false);
        const stalks = long.filter((b) => b.stalk);
        expect(stalks.length / 36).toBeGreaterThan(high.stalkDensity * 0.7);
        for (const s of stalks) expect(s.length).toBeGreaterThanOrEqual(SHAPES.stalk.length[0] * 0.9);
        expect(long.length / 36).toBeGreaterThan((high.longDensity + high.stalkDensity) * 0.85);
    });

    it('stores blades in rank order within each tile group, with ranks spread over 0..1', () => {
        const r = plantGround(square(16, 1, 0.8), { tier: high });
        for (const t of r.tiles) {
            for (const g of t.groups) {
                let last = -1;
                for (let i = 0; i < g.count; i++) {
                    const rank = readBlade(g, i).rank;
                    expect(rank).toBeGreaterThanOrEqual(last);
                    last = rank;
                }
                if (g.count > 50) {
                    expect(readBlade(g, 0).rank).toBeLessThan(0.02);
                    expect(readBlade(g, g.count - 1).rank).toBeGreaterThan(0.98);
                }
                expect(g.data.byteLength).toBe(g.count * BLADE_BYTES);
            }
        }
    });

    it('puts every blade in the tile that holds its root, and the tile box holds the blade', () => {
        const r = plantGround(square(20, 1, 0.9, 0, -10, -10), { tier: high });
        for (const t of r.tiles) {
            for (const g of t.groups) {
                for (let i = 0; i < g.count; i++) {
                    const b = readBlade(g, i);
                    expect(b.x).toBeGreaterThanOrEqual(t.x0 - 1e-4);
                    expect(b.x).toBeLessThanOrEqual(t.x0 + t.size + 1e-4);
                    expect(b.z).toBeGreaterThanOrEqual(t.z0 - 1e-4);
                    expect(b.z).toBeLessThanOrEqual(t.z0 + t.size + 1e-4);
                    expect(b.y).toBeGreaterThanOrEqual(g.minY - 1e-4);
                    expect(b.y + b.length).toBeLessThanOrEqual(g.maxY + 1e-4);
                    expect(b.length).toBeLessThanOrEqual(g.longest + 1e-6);
                }
            }
        }
    });

    it('tilts blade feet toward the slope (F3): the stored ground normal is the slope\'s', () => {
        // a 30 degree ramp falling toward +X, with its own normals
        const ramp = square(8, 1, 0.6, (x) => -Math.tan(Math.PI / 6) * x);
        const n = { x: Math.sin(Math.PI / 6), y: Math.cos(Math.PI / 6) };
        const normals = new Float32Array(ramp.positions.length);
        for (let i = 0; i < normals.length / 3; i++) { normals[i * 3] = n.x; normals[i * 3 + 1] = n.y; normals[i * 3 + 2] = 0; }
        const blades = allBlades(plantGround({ ...ramp, normals }, { tier: high }));
        for (const b of blades) {
            expect(Math.abs(b.nx - n.x)).toBeLessThan(0.01);
            expect(Math.abs(b.nz)).toBeLessThan(0.01);
        }
        // without normals the face's own is used, facing up
        const flat = allBlades(plantGround(ramp, { tier: high }));
        for (const b of flat) expect(Math.abs(b.nx - n.x)).toBeLessThan(0.01);
    });

    it('keeps out of keep-out circles and boxes', () => {
        const r = allBlades(plantGround(square(10, 1, 0.5), { tier: high, keepOut: [{ x: 5, z: 5, r: 2 }, { minX: 0, maxX: 2, minZ: 0, maxZ: 10 }] }));
        for (const b of r) {
            expect(Math.hypot(b.x - 5, b.z - 5)).toBeGreaterThanOrEqual(2 - 1e-4);
            expect(b.x).toBeGreaterThan(2 - 1e-4);
        }
    });

    it('is the same every run with the same seed, and different with another', () => {
        const g = square(6, 1, 0.8);
        const a = plantGround(g, { tier: high, seed: 3 });
        const b = plantGround(g, { tier: high, seed: 3 });
        const c = plantGround(g, { tier: high, seed: 4 });
        expect(a.blades).toBe(b.blades);
        expect(Buffer.from(a.tiles[0]!.groups[0]!.data).equals(Buffer.from(b.tiles[0]!.groups[0]!.data))).toBe(true);
        expect(Buffer.from(a.tiles[0]!.groups[0]!.data).equals(Buffer.from(c.tiles[0]!.groups[0]!.data))).toBe(false);
    });

    it('the low tier plants a thinner, wider lawn, and keeps the long grass covered (it hides the Gearlings)', () => {
        const meanW = (v: ReturnType<typeof allBlades>): number => v.filter((b) => !b.stalk).reduce((s, b) => s + b.width, 0) / v.filter((b) => !b.stalk).length;
        const cover = (v: ReturnType<typeof allBlades>): number => v.filter((b) => !b.stalk).reduce((s, b) => s + b.width * b.length, 0);
        const lawn = square(8, 1, 0.5), long = square(8, 1, 1);
        const hiLawn = allBlades(plantGround(lawn, { tier: GRASS_TIERS.high }));
        const loLawn = allBlades(plantGround(lawn, { tier: GRASS_TIERS.low }));
        expect(loLawn.length).toBeLessThan(hiLawn.length * 0.5);
        expect(meanW(loLawn)).toBeGreaterThan(meanW(hiLawn) * 1.3);
        const hiLong = allBlades(plantGround(long, { tier: GRASS_TIERS.high }));
        const loLong = allBlades(plantGround(long, { tier: GRASS_TIERS.low }));
        expect(loLong.length).toBeLessThan(hiLong.length);
        // the leaves' share of the long grass (count x width x length) stays at least as covering as the top tier's
        expect(cover(loLong) / cover(hiLong)).toBeGreaterThan(0.95);
    });

    it('density rises with the amount and never falls (property)', () => {
        fc.assert(fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (a, b) => {
            const lo = Math.min(a, b), hi = Math.max(a, b);
            return bladeDensity(high, lo) + stalkDensity(high, lo) <= bladeDensity(high, hi) + stalkDensity(high, hi) + 1e-9;
        }));
    });
});
