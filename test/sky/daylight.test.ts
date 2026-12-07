// Dawn that turns to day: the light at each time of day, the glide on the game clock, and the docking.
import { describe, expect, it } from 'vitest';
import { daylightAt, dockingDaylight, TimeOfDay } from '../../src/core/sky/daylight.ts';
import { Glide } from '../../src/core/sky/glide.ts';
import { DAWN, DAY } from '../../src/core/sky/palette.ts';
import { angleDeg, directionFrom, elevationOf, length } from '../../src/core/sky/vec.ts';

describe('the light at each time of day', () => {
    it('day is exactly the studio\'s measured neutral light (aw-env-sky@1.0.0, day-sky.json)', () => {
        const d = daylightAt(1);
        expect(d.toSun[0]).toBeCloseTo(-0.454519, 5);
        expect(d.toSun[1]).toBeCloseTo(0.766044, 5);
        expect(d.toSun[2]).toBeCloseTo(0.454519, 5);
        expect(d.sunIntensity).toBe(1.7036);
        expect(d.sunColour).toEqual([1.0, 0.929466, 0.805694]);
        expect(d.envIntensity).toBe(1);
    });

    it('the ends are exactly the two records', () => {
        const a = daylightAt(0);
        const b = daylightAt(1);
        expect(a.sunColour).toEqual(DAWN.sunColour);
        expect(a.zenith).toEqual(DAWN.zenith);
        expect(a.hazeDensity).toBe(DAWN.hazeDensity);
        expect(b.cloudLit).toEqual(DAY.cloudLit);
        expect(elevationOf(a.toSun)).toBeCloseTo(DAWN.sunElevationDeg, 6);
        expect(daylightAt(-3)).toEqual(a);
        expect(daylightAt(7)).toEqual(b);
    });

    it('the sun rises the whole way, turns the short way round, and never jumps between frames', () => {
        const frames = 60 * 30;   // a 30 s glide at 60 frames a second
        let last = daylightAt(0).toSun;
        let path = 0;
        let biggest = 0;
        let lastEl = elevationOf(last);
        for (let i = 1; i <= frames; i++) {
            const d = daylightAt(i / frames);
            expect(length(d.toSun)).toBeCloseTo(1, 9);
            const step = angleDeg(last, d.toSun);
            path += step;
            biggest = Math.max(biggest, step);
            const el = elevationOf(d.toSun);
            expect(el).toBeGreaterThanOrEqual(lastEl - 1e-9);
            lastEl = el;
            last = d.toSun;
        }
        const ends = angleDeg(directionFrom(DAWN.sunElevationDeg, DAWN.sunAzimuthDeg), directionFrom(DAY.sunElevationDeg, DAY.sunAzimuthDeg));
        expect(path).toBeCloseTo(ends, 3);                 // the short way: the path is the angle between the ends
        expect(ends).toBeLessThan(60);                      // a rise with a small turn, not a swing round the sky
        expect(biggest).toBeLessThan(0.05);                 // degrees per frame
    });

    it('every colour is real and every level positive at every time of day', () => {
        for (let i = 0; i <= 50; i++) {
            const d = daylightAt(i / 50);
            for (const c of [d.sunColour, d.zenith, d.horizon, d.below, d.horizonGlow, d.sunGlow, d.sunDisc, d.haze, d.cloudLit, d.cloudShade, d.wisp, d.islandGrey]) {
                for (const ch of c) {
                    expect(Number.isFinite(ch)).toBe(true);
                    expect(ch).toBeGreaterThanOrEqual(0);
                }
            }
            expect(d.sunIntensity).toBeGreaterThan(0);
            expect(d.hazeDensity).toBeGreaterThan(0);
            expect(d.sunGlowPower).toBeGreaterThan(1);
        }
    });

    it('day is brighter than dawn: the sun, the light map and the sky overhead', () => {
        expect(DAY.sunIntensity).toBeGreaterThan(DAWN.sunIntensity);
        expect(DAY.envIntensity).toBeGreaterThan(DAWN.envIntensity);
        expect(DAY.zenith[2]).toBeGreaterThan(DAWN.zenith[2]);
    });
});

describe('dawn turns to day as the ferry docks', () => {
    it('dawn while setting off, day exactly when tied up', () => {
        expect(dockingDaylight(0)).toBe(0);
        expect(dockingDaylight(0.05)).toBe(0);
        expect(dockingDaylight(1)).toBe(1);
        expect(dockingDaylight(1.4)).toBe(1);
        expect(dockingDaylight(-1)).toBe(0);
    });

    it('only ever goes forward as the ferry comes in, with no jolt at either end', () => {
        let last = 0;
        for (let i = 0; i <= 1000; i++) {
            const v = dockingDaylight(i / 1000);
            expect(v).toBeGreaterThanOrEqual(last);
            last = v;
        }
        // eased: the first and last steps are tiny next to the middle's
        const step = (p: number): number => dockingDaylight(p + 0.001) - dockingDaylight(p);
        expect(step(0.081)).toBeLessThan(step(0.54) / 50);
        expect(step(0.998)).toBeLessThan(step(0.54) / 50);
    });

    it('refuses day coming before dawn', () => {
        expect(() => dockingDaylight(0.5, { holdDawn: 0.6, dayAt: 0.5 })).toThrow(/day must come after dawn/);
    });
});

describe('a control that glides on the game clock', () => {
    it('glides from where it is to where it is sent, ending exactly there, on game time only', () => {
        const g = new Glide(0);
        g.glideTo(1, 10, 5000);
        expect(g.valueAt(5000)).toBe(0);
        expect(g.valueAt(4000)).toBe(0);
        expect(g.valueAt(15000)).toBe(1);
        expect(g.valueAt(99999)).toBe(1);
        expect(g.valueAt(10000)).toBeCloseTo(0.5, 9);
        expect(g.valueAt(5100)).toBeLessThan(0.001);        // eased: barely moving at first
        expect(g.gliding(7000)).toBe(true);
        expect(g.gliding(15000)).toBe(false);
        // the same game time gives the same value (a paused game holds the light still)
        expect(g.valueAt(8123)).toBe(g.valueAt(8123));
    });

    it('a new glide during another carries on from where the first had got to: no jump', () => {
        const g = new Glide(0);
        g.glideTo(1, 10, 0);
        const before = g.valueAt(4000);
        g.glideTo(0.2, 5, 4000);
        expect(g.valueAt(4000)).toBeCloseTo(before, 12);
        expect(g.valueAt(9000)).toBeCloseTo(0.2, 12);
    });

    it('keeps inside 0 to 1 and refuses what is not a number', () => {
        const g = new Glide(0.5);
        g.set(4);
        expect(g.valueAt(0)).toBe(1);
        g.set(-2);
        expect(g.valueAt(0)).toBe(0);
        expect(() => g.set(Number.NaN)).toThrow(/not a number/);
    });

    it('the time of day starts at day unless told otherwise', () => {
        expect(new TimeOfDay().valueAt(0)).toBe(1);
        expect(new TimeOfDay(0).valueAt(0)).toBe(0);
    });
});
