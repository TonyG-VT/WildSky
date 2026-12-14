// The story's time of day (src/world/sky/times.ts), engine-free: dawn and midday exactly the passed looks, the
// five times available to the story, the light never jumping between frames on any glide, the sun's
// path, and every time keeping the light budget.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { airAt, checkAir, DAWN_AIR, DAY_AIR, grayPercent, hazeAmount, hazeOf, HORIZON_BAND, NO_SUN_LINE, sceneToDisplay, ZENITH_BAND, type AirLight } from '../../src/world/sky/look.ts';
import {
    AFTERNOON_AIR, airOnDay, DAY_RECORDS, DUSK_AIR, GOLDEN_HOUR_AIR, LAST_POSITION, nearestTime, PASSED_TIMES, PROPOSED_TIMES, StoryTime,
    TIME_NAMES, timePosition
} from '../../src/world/sky/times.ts';
import { angleDeg, directionFrom, elevationOf, type Rgb, type V3 } from '../../src/core/sky/vec.ts';
import { kelvin } from './light-colour.ts';

const biggest = (a: readonly number[], b: readonly number[]): number => Math.max(...a.map((v, k) => Math.abs(v - b[k]!)));
const gray = (c: Rgb): number => grayPercent(sceneToDisplay(c));
/** A change in a light's strength as a share of the weaker side: a picture brightens by the ratio, not the difference
 *  (a step of 0.012 is 1.2% of a sun of 1 but 0.3% of a sun of 4). */
const shareOf = (a: number, b: number): number => Math.abs(a - b) / Math.min(a, b);

describe('the day\'s times', () => {
    it('are in order along the day, all five passed for now', () => {
        expect(TIME_NAMES).toEqual(['dawn', 'midday', 'afternoon', 'golden-hour', 'dusk']);
        expect(PASSED_TIMES).toEqual(TIME_NAMES);
        expect(PROPOSED_TIMES).toEqual([]);
        expect(TIME_NAMES.map(timePosition)).toEqual([0, 1, 2, 3, 4]);
        expect(LAST_POSITION).toBe(4);
        expect(() => timePosition('night' as never)).toThrow(/no time called "night"/);
    });

    it('keeps dawn and midday exactly as matched to the passed frames', () => {
        expect(DAY_RECORDS.dawn).toBe(DAWN_AIR);
        expect(DAY_RECORDS.midday).toBe(DAY_AIR);
        expect(airOnDay(0)).toEqual(airAt(0));
        expect(airOnDay(1)).toEqual(airAt(1));
        // every step of the passed dawn-to-day glide is the same light as before
        for (let i = 0; i <= 100; i++) expect(airOnDay(i / 100)).toEqual(airAt(i / 100));
    });

    it('keeps them value for value as the passed frames had them (written from main 4ecea5a\'s own code)', () => {
        // test/sky/passed-looks.json: the two records and the light at eleven places on their glide, as that commit
        // made them; anything added to the light since (the sunset line) must leave them as they were
        const frozen = JSON.parse(readFileSync(path.resolve('test/sky/passed-looks.json'), 'utf8')) as {
            DAWN_AIR: unknown; DAY_AIR: unknown; lights: Record<string, Record<string, unknown>>;
        };
        const plain = (v: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(v)) as Record<string, unknown>;
        expect(plain(DAWN_AIR)).toStrictEqual(frozen.DAWN_AIR);
        expect(plain(DAY_AIR)).toStrictEqual(frozen.DAY_AIR);
        expect(Object.keys(frozen.lights)).toHaveLength(11);
        for (const [at, was] of Object.entries(frozen.lights)) {
            const now = plain(airOnDay(Number(at)));
            for (const [field, value] of Object.entries(was)) expect(now[field], `${field} at ${at}`).toStrictEqual(value);
            // the only fields the light has gained since, and at dawn and midday they are no line at all (a level
            // one, were there one) and the horizon and zenith bands the sky was drawn with
            expect(Object.keys(now).filter((f) => !(f in was)).sort()).toEqual(['horizonBand', 'sunLine', 'sunLineGround', 'sunLineSoft', 'zenithBand']);
            expect([now.sunLine, now.sunLineSoft]).toEqual([...NO_SUN_LINE]);
            expect(now.sunLineGround).toBe(0);
            expect(now.horizonBand).toBe(HORIZON_BAND);
            expect(now.zenithBand).toBe(ZENITH_BAND);
        }
    });

    it('is exactly each time\'s look at its own place on the day line', () => {
        const at = (r: { sunIntensity: number; envIntensity: number; skyCloudHeight: number }, l: AirLight): void => {
            expect(l.sunIntensity).toBe(r.sunIntensity);
            expect(l.envIntensity).toBe(r.envIntensity);
            expect(l.skyCloudHeight).toBe(r.skyCloudHeight);
        };
        at(AFTERNOON_AIR, airOnDay(2));
        at(GOLDEN_HOUR_AIR, airOnDay(3));
        at(DUSK_AIR, airOnDay(4));
        expect(airOnDay(-3)).toEqual(airOnDay(0));
        expect(airOnDay(9)).toEqual(airOnDay(4));
        expect(airOnDay(Number.NaN)).toEqual(airOnDay(0));
    });

    it('names the time a place on the day line is nearest to', () => {
        expect([0, 0.4, 0.6, 2.49, 3.6, 4, 7].map(nearestTime)).toEqual(['dawn', 'dawn', 'midday', 'afternoon', 'dusk', 'dusk', 'dusk']);
    });
});

describe('the sun\'s path', () => {
    it('goes up from dawn to midday and down through the afternoon to dusk, never under the horizon', () => {
        let last = -1;
        for (let i = 0; i <= LAST_POSITION * 100; i++) {
            const p = i / 100;
            const el = elevationOf(airOnDay(p).toSun);
            expect(el, `p=${p.toFixed(2)}`).toBeGreaterThan(0.5);
            if (p <= 1) expect(el).toBeGreaterThanOrEqual(last - 1e-9);
            else expect(el).toBeLessThanOrEqual(last + 1e-9);
            last = el;
        }
    });

    it('mirrors the passed morning arc about midday\'s bearing (45 degrees)', () => {
        // the morning arc (a spherical turn from dawn's sun to midday's) at each proposed time's height, mirrored
        const dawn = directionFrom(DAWN_AIR.sunElevationDeg, DAWN_AIR.sunAzimuthDeg);
        const noon = directionFrom(DAY_AIR.sunElevationDeg, DAY_AIR.sunAzimuthDeg);
        for (const r of [AFTERNOON_AIR, GOLDEN_HOUR_AIR, DUSK_AIR]) {
            // find the morning point at that height (the arc runs on below dawn toward the horizon)
            let best = { d: Infinity, az: 0 };
            for (let u = -0.3; u <= 1; u += 0.0005) {
                const a = Math.acos(Math.max(-1, Math.min(1, dawn[0] * noon[0] + dawn[1] * noon[1] + dawn[2] * noon[2])));
                const wa = Math.sin((1 - u) * a) / Math.sin(a), wb = Math.sin(u * a) / Math.sin(a);
                const d: V3 = [dawn[0] * wa + noon[0] * wb, dawn[1] * wa + noon[1] * wb, dawn[2] * wa + noon[2] * wb];
                const e = elevationOf(d);
                const az = (Math.atan2(-d[0], d[2]) * 180) / Math.PI;
                if (Math.abs(e - r.sunElevationDeg) < best.d) best = { d: Math.abs(e - r.sunElevationDeg), az };
            }
            expect(Math.abs(r.sunAzimuthDeg - (90 - best.az)), r.name).toBeLessThan(0.6);
        }
    });

    it('turns smoothly: at most 0.06 degrees between frames of a 60 s glide across the whole day', () => {
        const n = 60 * 60;
        let last = airOnDay(0).toSun;
        for (let i = 1; i <= n; i++) {
            const s = airOnDay((i / n) * LAST_POSITION).toSun;
            expect(angleDeg(s, last)).toBeLessThan(0.06);
            last = s;
        }
    });
});

describe('gliding between any two times', () => {
    it('glides the sun\'s strength by its share of itself after midday (dawn to midday keeps the passed mix)', () => {
        for (let k = 1; k < LAST_POSITION; k++) {
            const a = DAY_RECORDS[TIME_NAMES[k]!].sunIntensity, b = DAY_RECORDS[TIME_NAMES[k + 1]!].sunIntensity;
            expect(airOnDay(k).sunIntensity).toBe(a);
            expect(airOnDay(k + 0.5).sunIntensity).toBeCloseTo(Math.sqrt(a * b), 12);
            expect(airOnDay(k + 0.25).sunIntensity).toBeCloseTo(a * (b / a) ** 0.25, 12);
        }
        expect(airOnDay(LAST_POSITION).sunIntensity).toBe(DUSK_AIR.sunIntensity);
        expect(airOnDay(0.5).sunIntensity).toBe(airAt(0.5).sunIntensity);
    });

    it('has no step anywhere on the day line (each look runs into the next)', () => {
        let last = airOnDay(0);
        for (let i = 1; i <= LAST_POSITION * 1000; i++) {
            const l = airOnDay(i / 1000);
            expect(angleDeg(l.toSun, last.toSun)).toBeLessThan(0.06);
            expect(biggest(l.sunColour, last.sunColour)).toBeLessThan(0.002);
            // the sun's strength by its share of itself, held to the bound main had on the difference (0.003, the same
            // thing for a sun of 1): after midday it goes by its share (airOnDay), so the steepest is 0.11% a
            // thousandth with the third looks (midday's sun of 0.57 toward the afternoon's 1.68). It was 0.09% with
            // the second looks, 0.11% with the first, and 0.16% in any mix of those two
            expect(shareOf(l.sunIntensity, last.sunIntensity)).toBeLessThan(0.003);
            expect(biggest(l.zenith, last.zenith)).toBeLessThan(0.003);
            expect(Math.abs(l.envIntensity - last.envIntensity)).toBeLessThan(0.001);
            last = l;
        }
    });

    it('never jumps from one frame to the next, on a glide between any two times at the passed glide\'s pace', () => {
        // 6 s for each step between neighbouring times (the story picks the length; a faster glide is a faster day).
        // The sun's strength is checked by its share of itself (shareOf), held to the bound main had on the difference
        // (0.012, the same thing for a sun of 1): the steepest is 0.57% a frame with the third looks (the dawn-to-dusk
        // glide at its fastest, reaching the afternoon). It was 0.46% with the second looks, 0.57% with the first (the
        // looks passed on 7 December; 1.03% before the sun went by its share after midday), and 0.86% in any mix of
        // those two. Each round's glides are also filmed at this pace and checked for flicker (the look-and-light
        // flicker check: the picture's mean grey may change by at most 0.3% a frame); the third looks' readings are in
        // aetherwild-world/time3/NOTES.md.
        for (const from of TIME_NAMES) {
            for (const to of TIME_NAMES) {
                if (from === to) continue;
                const seconds = 6 * Math.abs(timePosition(to) - timePosition(from));
                const s = new StoryTime(from, { proposed: true });
                s.glideTo(to, seconds, 0);
                let last = airOnDay(s.positionAt(0));
                for (let ms = 1000 / 60; ms <= seconds * 1000 + 500; ms += 1000 / 60) {
                    const l = airOnDay(s.positionAt(ms));
                    const tag = `${from} to ${to} at ${ms.toFixed(0)} ms`;
                    expect(angleDeg(l.toSun, last.toSun), tag).toBeLessThan(0.35);
                    expect(biggest(l.sunColour, last.sunColour), tag).toBeLessThan(0.006);
                    expect(shareOf(l.sunIntensity, last.sunIntensity), tag).toBeLessThan(0.012);
                    expect(Math.abs(gray(l.zenith) - gray(last.zenith)), tag).toBeLessThan(0.25);
                    expect(Math.abs(gray(l.horizon) - gray(last.horizon)), tag).toBeLessThan(0.25);
                    expect(Math.abs(l.envIntensity - last.envIntensity), tag).toBeLessThan(0.004);
                    last = l;
                }
                expect(s.positionAt(seconds * 1000)).toBe(timePosition(to));
            }
        }
    });

    it('carries on from wherever the light had got to when a glide starts during another', () => {
        const s = new StoryTime('midday', { proposed: true });
        s.glideTo('dusk', 10, 0);
        const mid = s.positionAt(4000);
        s.glideTo('afternoon', 5, 4000);
        expect(s.positionAt(4000)).toBeCloseTo(mid, 12);
        expect(s.positionAt(4000 + 1000 / 60)).toBeCloseTo(mid, 2);
        expect(s.positionAt(9000)).toBe(2);
    });

    it('eases in and out: no speed at either end', () => {
        const s = new StoryTime('dawn');
        s.glideTo('midday', 10, 0);
        expect(s.positionAt(1000 / 60) - s.positionAt(0)).toBeLessThan(1e-5);
        expect(s.positionAt(10000) - s.positionAt(10000 - 1000 / 60)).toBeLessThan(1e-5);
    });

    it('sets a time at once for a cut nobody sees, and reports where it is', () => {
        const s = new StoryTime('dawn');
        s.set('midday');
        expect(s.positionAt(0)).toBe(1);
        expect(s.state(0)).toEqual({ position: 1, name: 'midday', target: 'midday', targetPosition: 1, gliding: false, followingDocking: false });
        s.glideTo('dawn', 4, 1000);
        expect(s.state(2000).gliding).toBe(true);
        expect(s.state(9000)).toMatchObject({ position: 0, name: 'dawn', gliding: false });
        expect(s.state(0, true, 0.4)).toMatchObject({ position: 0.4, followingDocking: true, target: 'midday' });
    });
});

describe('the story can pick only what the user passed', () => {
    it('opens at each passed time and glides through the evening into blue hour', () => {
        for (const name of TIME_NAMES) {
            const s = new StoryTime(name);
            expect(s.state(0).name).toBe(name);
            s.set('dawn');
            expect(s.positionAt(0)).toBe(0);
            s.set(name);
            expect(s.positionAt(0)).toBe(timePosition(name));
        }
        const s = new StoryTime('midday');
        s.glideTo('dusk', 4, 0);
        expect(s.positionAt(2000)).toBeCloseTo(2.5);
        expect(s.state(4000)).toMatchObject({ name: 'dusk', gliding: false });
    });

    it('refuses a glide of negative length', () => {
        expect(() => new StoryTime('midday').glideTo('dawn', -1, 0)).toThrow(/0 seconds or more/);
    });
});

describe('every time of the day keeps the light budget', () => {
    it('has no near-black air, a sun that outshines the clouds, a clear near view', () => {
        for (let p = 0; p <= LAST_POSITION + 1e-9; p += 0.05) expect(checkAir(airOnDay(p)), `p=${p.toFixed(2)}`).toEqual([]);
    });

    it('keeps the afternoon town clear while separating the distant islands with visible air', () => {
        for (const p of [2, 3]) {
            const air = hazeOf(airOnDay(p));
            expect(hazeAmount(air, [0, 1.6, 0], [500, 1.6, 0])).toBeLessThan(0.12);
            const island = hazeAmount(air, [0, 2, 0], [1200, -60, 0]);
            expect(island).toBeGreaterThan(0.15);
            expect(island).toBeLessThan(0.3);
        }
    });

    it('makes each proposed time read as its hour (the look\'s own rules, so a tweak can\'t lose them)', () => {
        // The sun warms as it sinks. Use all three linear channels so amber and red-orange sort correctly.
        const suns = [DAY_AIR, AFTERNOON_AIR, GOLDEN_HOUR_AIR, DUSK_AIR].map((r) => kelvin(r.sunColour));
        for (let i = 1; i < suns.length; i++) expect(suns[i]!).toBeLessThan(suns[i - 1]!);
        // the sun sinks: midday, afternoon, golden hour, dusk
        const heights = [DAY_AIR, AFTERNOON_AIR, GOLDEN_HOUR_AIR, DUSK_AIR].map((r) => r.sunElevationDeg);
        for (let i = 1; i < heights.length; i++) expect(heights[i]!).toBeLessThan(heights[i - 1]!);
        // the sky overhead darkens toward dusk, and its horizon toward the sun warms
        expect(gray(airOnDay(4).zenith)).toBeLessThan(gray(airOnDay(1).zenith));
        const hs = airOnDay(3).horizonSun;
        expect(hs[0]).toBeGreaterThan(hs[2] * 2);
        // the cloud shadows' layer stays above the island at every time
        for (let p = 0; p <= LAST_POSITION; p += 0.5) expect(airOnDay(p).skyCloudHeight).toBeGreaterThan(400);
    });
});
