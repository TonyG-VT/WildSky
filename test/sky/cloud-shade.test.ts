// The drifting cloud shadows' map and rules (src/world/sky/cloud-shade-map.ts), engine-free: the same clouds on every
// machine, the cover asked for, soft edges, clouds of mixed sizes, a seamless repeat, only by day, and the shader's
// sum (cloudShadeAt) giving shadows that cross the island slowly.
import { describe, expect, it } from 'vitest';
import { CLOUD_SHADE, cloudShadeAt, cloudShadeStrength, makeCloudShadeMap, sampleMap, type CloudShadeMap } from '../../src/world/sky/cloud-shade-map.ts';
import { airOnDay } from '../../src/world/sky/times.ts';
import { elevationOf, type V3 } from '../../src/core/sky/vec.ts';
import { HAVEN } from '../../src/core/sky/layout.ts';

const map = makeCloudShadeMap();
const v = (m: CloudShadeMap, x: number, y: number): number => m.data[(((y % m.size) + m.size) % m.size) * m.size + (((x % m.size) + m.size) % m.size)]! / 255;

/** The clouds as separate patches (value over a fifth, joined across the map's edges): their areas in m². */
function patches(m: CloudShadeMap): number[] {
    const s = m.size, seen = new Uint8Array(s * s), areas: number[] = [];
    const px2 = (m.period / s) ** 2;
    for (let i = 0; i < s * s; i++) {
        if (seen[i] || m.data[i]! <= 51) continue;
        let n = 0;
        const stack = [i];
        seen[i] = 1;
        while (stack.length) {
            const j = stack.pop()!;
            n++;
            const x = j % s, y = Math.floor(j / s);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
                const k = (((y + dy) % s + s) % s) * s + (((x + dx) % s + s) % s);
                if (!seen[k] && m.data[k]! > 51) { seen[k] = 1; stack.push(k); }
            }
        }
        areas.push(n * px2);
    }
    return areas.sort((a, b) => a - b);
}

describe('the cloud shadows\' map', () => {
    it('is the same on every run (made from a seed, never Math.random)', () => {
        const again = makeCloudShadeMap();
        expect(Buffer.from(again.data).equals(Buffer.from(map.data))).toBe(true);
        expect(map.size).toBe(CLOUD_SHADE.size);
        expect(map.period).toBe(CLOUD_SHADE.period);
    });

    it('covers about the share of the ground asked for', () => {
        expect(map.cover).toBeGreaterThan(CLOUD_SHADE.cover - 0.06);
        expect(map.cover).toBeLessThan(CLOUD_SHADE.cover + 0.06);
    });

    it('repeats with no seam: across its edges it changes no more than anywhere inside', () => {
        let inside = 0, seam = 0;
        for (let y = 0; y < map.size; y++) {
            for (let x = 1; x < map.size; x++) inside = Math.max(inside, Math.abs(v(map, x, y) - v(map, x - 1, y)));
            seam = Math.max(seam, Math.abs(v(map, 0, y) - v(map, map.size - 1, y)), Math.abs(v(map, y, 0) - v(map, y, map.size - 1)));
        }
        expect(seam).toBeLessThanOrEqual(inside);
    });

    it('has soft edges: never more than a fifth of full shade from one 3 m pixel to the next', () => {
        let most = 0;
        for (let y = 0; y < map.size; y++) for (let x = 0; x < map.size; x++) {
            most = Math.max(most, Math.abs(v(map, x + 1, y) - v(map, x, y)), Math.abs(v(map, x, y + 1) - v(map, x, y)));
        }
        expect(most).toBeLessThan(1 / 5);
        // and an edge from clear sun to a cloud's middle takes at least 9 m (the light's own blur at midday, about
        // 11 m: 900 m up, the sun 50 degrees up, its disc half a degree)
        expect(1 / most * (map.period / map.size)).toBeGreaterThan(9);
    });

    it('has clouds of mixed sizes, small to big, with clear sky between', () => {
        // (on the map as made: 28 patches, from about 40 m to 450 m across, half of them under 95 m)
        const a = patches(map);
        expect(a.length).toBeGreaterThanOrEqual(20);
        const median = a[Math.floor(a.length / 2)]!;
        expect(a[a.length - 1]!).toBeGreaterThan(median * 8);
        // the biggest patch is still smaller than a fifth of the whole map: no sky-wide overcast
        expect(a[a.length - 1]!).toBeLessThan(0.2 * map.period * map.period);
        // patches the island's size (about 150 m across) are common: the island is neither always in sun nor in shade
        expect(a.filter((x) => x > 2000 && x < 40000).length).toBeGreaterThan(10);
    });

    it('makes the same clouds at half the size on the low tier', () => {
        const low = makeCloudShadeMap({ ...CLOUD_SHADE, size: CLOUD_SHADE.size / 2 });
        let sxy = 0, sx = 0, sy = 0, sxx = 0, syy = 0, n = 0;
        for (let z = 0; z < CLOUD_SHADE.period; z += 9) for (let x = 0; x < CLOUD_SHADE.period; x += 9) {
            const a = sampleMap(map, x, z), b = sampleMap(low, x, z);
            sxy += a * b; sx += a; sy += b; sxx += a * a; syy += b * b; n++;
        }
        const r = (n * sxy - sx * sy) / Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
        expect(r).toBeGreaterThan(0.9);
    });
});

describe('the cloud shadows on the island', () => {
    it('come only by day: none at dawn, golden hour or dusk; all of them at midday and in the afternoon', () => {
        expect(cloudShadeStrength(airOnDay(0).toSun)).toBe(0);
        expect(cloudShadeStrength(airOnDay(3).toSun)).toBe(0);
        expect(cloudShadeStrength(airOnDay(4).toSun)).toBe(0);
        expect(cloudShadeStrength(airOnDay(1).toSun)).toBeCloseTo(CLOUD_SHADE.strength, 9);
        expect(cloudShadeStrength(airOnDay(2).toSun)).toBeCloseTo(CLOUD_SHADE.strength, 9);
        for (let i = 0; i <= 100; i++) {
            const morning = airOnDay(i / 100).toSun;
            expect(cloudShadeStrength(morning)).toBeCloseTo(cloudShadeStrength(elevationOf(morning)), 10);
        }
        let last = -1;
        for (let el = 0; el <= 90; el += 0.5) {
            const s = cloudShadeStrength(el);
            expect(s).toBeGreaterThanOrEqual(last);
            last = s;
        }
    });

    it('take part of the sun, never all of it, so a cloud\'s shadow is soft shade and never black', () => {
        expect(CLOUD_SHADE.strength).toBeGreaterThan(0.3);
        expect(CLOUD_SHADE.strength).toBeLessThan(0.8);
        const sun = airOnDay(1).toSun;
        for (let x = 0; x < CLOUD_SHADE.period; x += 37) {
            const s = cloudShadeAt(map, [HAVEN.at[0], 0, HAVEN.at[2]], sun, [x, x * 0.6], 0, CLOUD_SHADE.strength);
            expect(s).toBeGreaterThanOrEqual(1 - CLOUD_SHADE.strength - 1e-9);
            expect(s).toBeLessThanOrEqual(1);
        }
    });

    it('drift slowly across the island: in sun and in shade by turns, each spot changing over tens of seconds', () => {
        const sun = airOnDay(1).toSun;
        const wind: readonly [number, number] = [-2.4, -1.8];
        const spot: V3 = [HAVEN.at[0], 0, HAVEN.at[2]];
        // half an hour at the sky clouds' wind (3 m/s), one reading a second
        let shaded = 0, changes = 0, wasShaded = false, fastest = 0, last = -1;
        for (let t = 0; t < 1800; t++) {
            const s = cloudShadeAt(map, spot, sun, [wind[0] * t, wind[1] * t], 0, CLOUD_SHADE.strength);
            const now = s < 1 - CLOUD_SHADE.strength * 0.4;
            if (now) shaded++;
            if (t > 0 && now !== wasShaded) changes++;
            if (last >= 0) fastest = Math.max(fastest, Math.abs(s - last));
            wasShaded = now;
            last = s;
        }
        // the island's middle is under a cloud some of the time and in the sun most of it
        expect(shaded / 1800).toBeGreaterThan(0.05);
        expect(shaded / 1800).toBeLessThan(0.5);
        // clouds come and go (a passing every few minutes), never flickering: a second changes the light little
        expect(changes).toBeGreaterThanOrEqual(8);
        expect(fastest).toBeLessThan(CLOUD_SHADE.strength * 0.35);
    });

    it('fall where the sun puts them: a wall high up takes the shadow of the ground on its line to the sun', () => {
        // a place where a cloud's edge lies (the map between a fifth and four fifths), so the reading means something
        const sun = airOnDay(2).toSun;
        let g: V3 = [0, 0, 0];
        for (let x = 0; x < CLOUD_SHADE.period && g[0] === 0; x += 3) {
            const v = sampleMap(map, x, 300);
            if (v > 0.3 && v < 0.7) g = [x, 0, 300];
        }
        expect(g[0]).toBeGreaterThan(0);
        // the point 25 m up the sun's ray from that ground point
        const up: V3 = [g[0] + (sun[0] * 25) / sun[1], 25, g[2] + (sun[2] * 25) / sun[1]];
        const a = cloudShadeAt(map, g, sun, [0, 0], 0, 1), b = cloudShadeAt(map, up, sun, [0, 0], 0, 1);
        expect(a).toBeGreaterThan(0.3);
        expect(a).toBeLessThan(0.7);
        expect(b).toBeCloseTo(a, 9);
        // and 25 m straight above the ground point it is a different place on the map (the line to the sun leans)
        expect(Math.abs(cloudShadeAt(map, [g[0], 25, g[2]], sun, [0, 0], 0, 1) - a)).toBeGreaterThan(1e-3);
    });

    it('stay where they are on the ground while the sun moves (a time-of-day glide sweeps nothing)', () => {
        const spots: V3[] = [[HAVEN.at[0], 0, HAVEN.at[2]], [-20, 0, 15], [-90, 0, -40]];
        for (const spot of spots) {
            const values = [1, 1.5, 2, 2.4].map((p) => cloudShadeAt(map, spot, airOnDay(p).toSun, [37, -12], 0, CLOUD_SHADE.strength));
            for (const v of values) expect(v).toBeCloseTo(values[0]!, 12);
        }
    });
});
