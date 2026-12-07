// The ripple toward a goal, the wind and the tiers (engine-free parts).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import havenWind from '../../../src/world/haven-wind.json';
import { planRipple, rippleAt, rippleBand, simplifyPath } from '../../../src/world/grass/ripple.ts';
import { GRASS_TIERS, keepAt } from '../../../src/world/grass/tiers.ts';
import { hash2, noise2, Wind, type WindCurveFile } from '../../../src/world/wind.ts';

describe('the ripple toward a goal', () => {
    it('runs from just in front of the child toward the goal at 6.5 m/s, for at most 30 m', () => {
        const r = planRipple([{ x: 0, z: 0 }, { x: 0, z: -50 }], 10);
        expect(r.points[0]).toBeCloseTo(0, 5);
        expect(r.points[1]).toBeCloseTo(-0.8, 5); // starts 0.8 m ahead of the child
        expect(r.length).toBeCloseTo(30, 3); // a 50 m way is cut to 30 m
        expect(r.arrive - r.start).toBeCloseTo(30 / 6.5, 3);
        const mid = rippleAt(r, 10 + 1.5);
        expect(mid.front).toBeCloseTo(9.75, 3);
        expect(mid.strength).toBe(1);
        expect(rippleAt(r, r.end + 0.01).done).toBe(true);
    });

    it('stops just short of a near goal', () => {
        const r = planRipple([{ x: 2, z: 3 }, { x: 2, z: 13 }], 0);
        expect(r.length).toBeCloseTo(10 - 0.8 - 0.4, 3);
        const last = (r.count - 1) * 3;
        expect(r.points[last + 1]).toBeCloseTo(12.6, 3);
    });

    it('follows a route with bends, keeping at most six points, ends kept', () => {
        const route = Array.from({ length: 20 }, (_, i) => ({ x: Math.sin(i * 0.4) * 3, z: -i * 1.5 }));
        const r = planRipple(route, 0, { maxLength: 100 });
        expect(r.count).toBeLessThanOrEqual(6);
        const s = simplifyPath(route, 6);
        expect(s[0]).toEqual(route[0]);
        expect(s[s.length - 1]).toEqual(route[route.length - 1]);
        // distances along the path rise
        for (let i = 1; i < r.count; i++) expect(r.points[i * 3 + 2]!).toBeGreaterThan(r.points[(i - 1) * 3 + 2]!);
    });

    it('bends a band as a wave: a crest at the front, a little swing back behind it, nothing ahead or out to the sides', () => {
        expect(rippleBand(10, 0, 10, 1.2)).toBeCloseTo(1, 5);
        expect(rippleBand(10.5, 0, 10, 1.2)).toBe(0); // the front hasn't reached it
        expect(rippleBand(9.4, 0, 10, 1.2)).toBeGreaterThan(0.2); // still bowing 0.6 m behind the crest
        expect(rippleBand(8.6, 0, 10, 1.2)).toBeLessThan(0); // then swinging a little back
        expect(Math.abs(rippleBand(5, 0, 10, 1.2))).toBeLessThan(0.02); // settled 5 m behind
        expect(rippleBand(10, 0.6, 10, 1.2)).toBeCloseTo(1, 5);
        expect(rippleBand(10, 1.21, 10, 1.2)).toBe(0);
        fc.assert(fc.property(fc.double({ min: -20, max: 20, noNaN: true }), fc.double({ min: -3, max: 3, noNaN: true }), (along, across) => {
            const v = rippleBand(along, across, 0, 1.2);
            return v >= -0.3 && v <= 1;
        }));
    });

    it('grows at the start and dies away after it arrives, with no jump', () => {
        const r = planRipple([{ x: 0, z: 0 }, { x: 20, z: 0 }], 0);
        let prev = 0;
        for (let t = 0; t < r.end; t += 1 / 60) {
            const s = rippleAt(r, t).strength;
            expect(Math.abs(s - prev)).toBeLessThan(0.1);
            prev = s;
        }
    });
});

describe('the wind', () => {
    const wind = new Wind(havenWind as WindCurveFile);

    it('reads the island curve: its lull and gusts, looping every 60 s, blowing along (-0.8, -0.6)', () => {
        expect(wind.dirX).toBeCloseTo(-0.8, 5);
        expect(wind.dirZ).toBeCloseTo(-0.6, 5);
        expect(wind.curve(0)).toBeCloseTo(havenWind.samples[0]!, 5);
        expect(wind.curve(27.2)).toBeGreaterThan(0.95); // the strongest gust peaks at 27.2 s
        expect(wind.curve(27.2 + 60)).toBeCloseTo(wind.curve(27.2), 5);
        expect(wind.curve(0.05)).toBeCloseTo((havenWind.samples[0]! + havenWind.samples[1]!) / 2, 5);
    });

    it('a gust reaches the downwind side later, travelling with the wind', () => {
        // at the roost the strongest gust peaks at 27.2 s; 13 m downwind it peaks about 2 s later
        const along = (t: number, d: number): number => wind.curve(t - d / 6.5);
        expect(along(27.2 + 2, 13)).toBeCloseTo(wind.curve(27.2), 5);
    });

    it('streaks the gust in patches that are longer along the wind than across it', () => {
        // correlation length: how far you go before the streak pattern changes, along vs across
        const step = (dx: number, dz: number): number => {
            let sum = 0;
            for (let i = 0; i < 400; i++) {
                const x = (i % 20) * 3.7, z = Math.floor(i / 20) * 4.1;
                sum += Math.abs(wind.gust(30, x, z) - wind.gust(30, x + dx, z + dz));
            }
            return sum / 400;
        };
        const d = 4;
        const alongChange = step(wind.dirX * d, wind.dirZ * d);
        const acrossChange = step(-wind.dirZ * d, wind.dirX * d);
        expect(alongChange).toBeLessThan(acrossChange);
    });

    it('the jolt runs out from its origin, presses each spot for about its seconds, and shakes', () => {
        const w = new Wind(havenWind as WindCurveFile);
        w.jolt({ at: 100, x: 0, z: 0, strength: 1.5, seconds: 3, speed: 9 });
        expect(w.joltAt(100, 18, 0)).toBe(0); // not there yet
        expect(w.joltAt(102.5, 18, 0)).toBeGreaterThan(0.8); // 2 s to get 18 m, then 0.5 s in
        expect(w.joltAt(107, 18, 0)).toBe(0); // passed
        const s = w.at(102.5, 18, 0);
        expect(s.dirX).toBeGreaterThan(0.6); // blowing away from the origin, outweighing the island's wind
        // choppy: within a second the strength moves up and down
        const v: number[] = [];
        for (let t = 102.4; t < 103.4; t += 0.05) v.push(w.joltAt(t, 18, 0));
        let turns = 0;
        for (let i = 2; i < v.length; i++) if ((v[i]! - v[i - 1]!) * (v[i - 1]! - v[i - 2]!) < 0) turns++;
        expect(turns).toBeGreaterThanOrEqual(2);
        w.calm();
        expect(w.joltAt(102.5, 18, 0)).toBe(0);
    });

    it('the hash and noise stay in 0..1 and are smooth (property)', () => {
        fc.assert(fc.property(fc.double({ min: -1000, max: 1000, noNaN: true }), fc.double({ min: -1000, max: 1000, noNaN: true }), (x, y) => {
            const h = hash2(Math.floor(x), Math.floor(y)), n = noise2(x, y);
            return h >= 0 && h < 1 && n >= 0 && n <= 1 && Math.abs(noise2(x + 0.001, y) - n) < 0.01;
        }));
    });
});

describe('the tiers', () => {
    it('keeps every blade near, thins far, and ends at the reach', () => {
        for (const t of Object.values(GRASS_TIERS)) {
            expect(keepAt(t, 0)).toBe(1);
            expect(keepAt(t, t.near)).toBe(1);
            expect(keepAt(t, t.far)).toBeCloseTo(t.share, 5);
            expect(keepAt(t, t.reach)).toBe(0);
            let prev = 1;
            for (let d = 0; d < t.reach + 5; d += 0.25) {
                const k = keepAt(t, d);
                expect(k).toBeLessThanOrEqual(prev + 1e-12);
                prev = k;
            }
        }
    });

    it('the low tier is lighter everywhere it counts, and still reaches 25 m (the kit\'s lowest reach)', () => {
        const hi = GRASS_TIERS.high, lo = GRASS_TIERS.low;
        expect(lo.lawnDensity).toBeLessThan(hi.lawnDensity);
        expect(lo.longDensity).toBeLessThan(hi.longDensity);
        expect(lo.reach).toBeLessThan(hi.reach);
        expect(lo.reach).toBeGreaterThanOrEqual(25);
        expect(hi.reach).toBeGreaterThanOrEqual(60);
        expect(lo.trailCells * lo.trailCell).toBeGreaterThanOrEqual(30);
    });
});
