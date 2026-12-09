// The dusk (src/world/sky/times.ts and look.ts), engine-free: real light with the sun 2.5 degrees up, as measured from
// real skies (time3/NOTES.md, "Targets per time"), and the sunset line: the sun's last light only on the high points,
// and no surface swept from sun to shade in a jump on any glide. In its own file so the dusk can be taken, or turned
// down, without the other looks.
import { describe, expect, it } from 'vitest';
import { NO_SUN_LINE, sunLineShare } from '../../src/world/sky/look.ts';
import { airOnDay, DUSK_AIR, GOLDEN_HOUR_AIR, StoryTime, TIME_NAMES, timePosition } from '../../src/world/sky/times.ts';
import { blackAsDrawn, channels, kelvin } from './light-colour.ts';

describe('the dusk\'s light', () => {
    // the round before put one violet over the sky, the horizon and the shade (zenith #7a48c4, horizon #9264c4), which
    // the user turned down as "a purple and yellow filter" (2026-12-08). Real dusk skies are blue overhead with a pink
    // band away from the sun and orange low toward it; the shade is a lavender blue, never violet
    const dusk = DUSK_AIR;

    it('has a low red-orange sun, under 3000 K, its glow orange-gold low toward it (2200 to 3500 K)', () => {
        expect(kelvin(dusk.sunColour)).toBeLessThan(3000);
        expect(kelvin(dusk.sunColour)).toBeLessThan(kelvin(GOLDEN_HOUR_AIR.sunColour));
        expect(kelvin(dusk.horizonSun)).toBeGreaterThan(2200);
        expect(kelvin(dusk.horizonSun)).toBeLessThan(3500);
    });

    it('keeps the sky blue overhead (green at least red, so it reads blue, not violet) with a pink band away from the sun', () => {
        for (const c of [dusk.zenith, dusk.upper, dusk.horizon, dusk.below]) {
            const [r, g, b] = channels(c);
            expect(b, c).toBeGreaterThan(g);
            expect(g, c).toBeGreaterThanOrEqual(r);
        }
        expect(kelvin(dusk.upper)).toBeGreaterThan(10000);
        // the belt: red over blue over green, a rose pink, shown away from the sun
        const [r, g, b] = channels(dusk.belt);
        expect(r).toBeGreaterThan(b);
        expect(b).toBeGreaterThan(g);
        expect(dusk.beltStrength).toBeGreaterThan(0.3);
    });

    it('keeps the cloud sea\'s shade side blue, not mauve', () => {
        for (const c of [dusk.cloudShade, dusk.cloudDeep, dusk.skyCloudShade]) {
            const [r, g, b] = channels(c);
            expect(b, c).toBeGreaterThan(g);
            expect(g, c).toBeGreaterThanOrEqual(r);
        }
    });

    it('keeps the grade near neutral, the picture clearly darker than at golden hour', () => {
        expect(dusk.saturation).toBe(1);
        // the contrast's veil draws pure black at 9% grey or more: the darks rule's JPEG pictures undershoot most at
        // dusk, where lit lamps and windows sit beside dark frames (with black drawn at 8.4%, contrast 0.93, the
        // darkest pixel on the art director's 198 views was 5.5%, too close to the rule's 5%; at 10.0% it is about
        // 7.5%). No more veil than a black of 11.5%, or the dusk goes milky
        expect(dusk.contrast).toBeLessThan(1);
        expect(blackAsDrawn(dusk.contrast)).toBeGreaterThan(9);
        expect(blackAsDrawn(dusk.contrast)).toBeLessThan(11.5);
        expect(dusk.bloom).toBe(0);
        // darker by the exposure, which keeps every ratio of the light: three quarters of golden hour's or less
        expect(dusk.exposure).toBeLessThan(GOLDEN_HOUR_AIR.exposure * 0.75);
    });
});

describe('the sun\'s last light (the sunset line)', () => {
    // the game's lowest and highest sunlit surfaces, measured from the drawn meshes' vertices on 2026-12-08 (the grey
    // box page's heightsWith hook, time2/work/tools/lit-depth.mjs): far island 4's foot and isle.23's top. Measure
    // again when the far islands change
    const LOWEST_LIT = -154.8, HIGHEST_LIT = 206.5;
    // the island's ground runs from 5.6 m below the town's level to 25.3 m above it (the real world's AW_GROUND, its
    // lowest and highest vertex, 2026-12-08); off the island the ground map reads 0
    const GROUNDS = [-5.6, 0, 11.2, 25.3];
    const lineAt = (p: number): [number, number, number] => {
        const a = airOnDay(p);
        return [a.sunLine, a.sunLineSoft, a.sunLineGround];
    };

    it('is none at dawn, midday and in the afternoon, and on the glides between them', () => {
        for (let p = 0; p <= 2 + 1e-9; p += 0.05) {
            const [line, soft, ground] = lineAt(p);
            expect(line).toBeCloseTo(NO_SUN_LINE[0], 6);
            expect(soft).toBeCloseTo(NO_SUN_LINE[1], 6);
            expect(ground).toBe(0);
        }
    });

    it('waits under every sunlit surface at golden hour, so all of it stays in the sun', () => {
        // parked there only so the glide on to dusk raises it steadily
        const [line, soft, ground] = lineAt(3);
        expect(ground).toBe(0);
        expect(line + soft).toBeLessThan(LOWEST_LIT);
        for (let p = 2; p <= 3 + 1e-9; p += 0.01) {
            const [l, s, g] = lineAt(p);
            expect(sunLineShare(l, s, LOWEST_LIT, 0, g)).toBe(1);
        }
    });

    it('lights only the high points at dusk: the streets, the square, the hill\'s path and the people in shade; the roofs, the tower and the mill in the sun', () => {
        // heights in the real world on 2026-12-08 (time2/work/fix5/dusk/objs.py, from the drawn meshes): the town's
        // ground at 0 m, the lowest roof ridges at 6.2 m (house.03 and house.x01) and the two-storey houses' at 9.4 to
        // 10.4 m, the clock tower's vane at 31.5 m; the windmill's hill about 11.2 m up by its path, the sails' tips at
        // 38.3 m. The line is measured from the ground under each point, so the hill's path and the people on it stay
        // in shade while the mill above them is lit (a level line lit the whole hill)
        const d = airOnDay(4);
        const at = (y: number, ground = 0): number => sunLineShare(d.sunLine, d.sunLineSoft, y, ground, d.sunLineGround);
        expect(d.sunLineGround).toBe(1);
        expect(at(0)).toBe(0); // the cobbles
        expect(at(1.2)).toBe(0); // a child's head
        expect(at(1.8)).toBe(0); // a grown-up's
        expect(at(11.2, 11.2)).toBe(0); // the hill's path
        expect(at(13, 11.2)).toBe(0); // a grown-up's head on it
        expect(at(6.2)).toBeGreaterThan(0.6); // the lowest ridges, most of the way into the sun
        expect(at(9.4)).toBe(1); // the two-storey houses' ridges
        expect(at(31.5)).toBe(1); // the tower's vane
        expect(at(38.3, 11.2)).toBe(1); // the windmill's sails
    });

    it('sweeps no surface from sun to shade in a jump, on any glide at the passed glide\'s pace', () => {
        // the sun's share at any height, on any ground, changes by under 0.2 a frame (a surface goes from sun to shade
        // over 5 frames or more), 6 s for each step between neighbouring times. On 2026-12-08, with the line raised
        // fastest while low (look.ts, mixAir), the most was 0.074, on the glide from the afternoon to dusk, at the
        // lowest lit height on the 25.3 m ground (this counts heights under the ground too); mixed evenly it was 0.131.
        // Golden hour's wide parked soft edge (30 m each way) is what keeps it there: with 10 m it was 0.205
        let most = 0;
        for (const from of TIME_NAMES) {
            for (const to of TIME_NAMES) {
                if (from === to) continue;
                const seconds = 6 * Math.abs(timePosition(to) - timePosition(from));
                const s = new StoryTime(from, { proposed: true });
                s.glideTo(to, seconds, 0);
                let last = lineAt(s.positionAt(0));
                for (let ms = 1000 / 60; ms <= seconds * 1000 + 500; ms += 1000 / 60) {
                    const now = lineAt(s.positionAt(ms));
                    for (const g of GROUNDS) {
                        for (let y = LOWEST_LIT; y <= HIGHEST_LIT; y += 0.25) {
                            most = Math.max(most, Math.abs(sunLineShare(now[0], now[1], y, g, now[2]) - sunLineShare(last[0], last[1], y, g, last[2])));
                        }
                    }
                    last = now;
                }
            }
        }
        expect(most).toBeGreaterThan(0);
        expect(most).toBeLessThan(0.2);
    });

    it('takes the ground into shade gradually, on every glide to or from dusk at the passed glide\'s pace', () => {
        // what the test above misses, and the films showed (time2, 2026-12-08): flat ground crosses the line all at
        // once, so the whole near ground darkens together. Mixed evenly, the line crossed the island's ground in the
        // last 3% of its rise, and the ground (and the people on it) went from 95% of the sun to 5% in 9 or 10 frames:
        // on the hill, the picture's mean grey fell 0.43% in a frame. Raised fastest while low, it takes 50 or more
        let fewest = Infinity;
        for (const from of TIME_NAMES) {
            for (const to of TIME_NAMES) {
                if (from === to || (from !== 'dusk' && to !== 'dusk')) continue;
                const seconds = 6 * Math.abs(timePosition(to) - timePosition(from));
                const s = new StoryTime(from, { proposed: true });
                s.glideTo(to, seconds, 0);
                for (const g of GROUNDS) {
                    for (const up of [0, 1.8]) {
                        let between = 0;
                        for (let ms = 0; ms <= seconds * 1000 + 500; ms += 1000 / 60) {
                            const [l, so, gr] = lineAt(s.positionAt(ms));
                            const v = sunLineShare(l, so, g + up, g, gr);
                            if (v > 0.05 && v < 0.95) between++;
                        }
                        expect(between, `${from} to ${to}, ${up} m up on the ${g} m ground`).toBeGreaterThanOrEqual(30);
                        fewest = Math.min(fewest, between);
                    }
                }
            }
        }
        expect(fewest).toBeLessThan(Infinity);
    });
});
