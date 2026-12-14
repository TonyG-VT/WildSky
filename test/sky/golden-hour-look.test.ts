// The golden hour (src/world/sky/times.ts), engine-free: real light with a low sun, as measured from real
// skies (time3/NOTES.md, "Targets per time"). The gold is in the light, not over the picture: a gold sun on what faces
// it, gold in the low sky toward the sun, a pale warm haze round the horizon that stays a cool blue-grey on the side
// away from the sun, a blue sky above and blue shade, long shadows, and a near neutral grade. The round before put "a
// strong, rich gold over everything" (the sky, the horizon, the shade and the clouds' shade), which the user turned
// down as a filter (2026-12-08). In its own file so the golden hour can be taken, or turned down, without the other
// looks (its tests lean on the afternoon's sun and exposure, the dusk's on the golden hour's).
import { describe, expect, it } from 'vitest';
import { AFTERNOON_AIR, GOLDEN_HOUR_AIR } from '../../src/world/sky/times.ts';
import { blackAsDrawn, channels, kelvin, mired } from './light-colour.ts';

const gold = GOLDEN_HOUR_AIR;
const rad = (deg: number): number => (deg * Math.PI) / 180;

describe('the golden hour', () => {
    it('lights what faces the sun with a gold sun, 3300 to 3900 K, far stronger than the afternoon\'s on the walls', () => {
        expect(kelvin(gold.sunColour)).toBeGreaterThan(3300);
        expect(kelvin(gold.sunColour)).toBeLessThan(3900);
        expect(kelvin(gold.sunColour)).toBeLessThan(kelvin(AFTERNOON_AIR.sunColour));
        // a wall square to the sun gets the sun times the cosine of its height: at least 1.8 times the afternoon's
        const wall = (l: typeof gold): number => l.sunIntensity * Math.cos(rad(l.sunElevationDeg));
        expect(wall(gold)).toBeGreaterThan(5);
        expect(wall(gold)).toBeGreaterThan(wall(AFTERNOON_AIR) * 1.8);
    });

    it('casts long shadows across the cobbles, more than twice as long as the afternoon\'s', () => {
        const shadow = (deg: number): number => 1 / Math.tan(rad(deg)); // a 1 m post's shadow on flat ground, in metres
        expect(shadow(gold.sunElevationDeg)).toBeGreaterThan(shadow(AFTERNOON_AIR.sunElevationDeg) * 2);
        // and low enough that the cloud shadows have faded out (none at golden hour: DECISIONS-LIVE, 2026-12-08)
        expect(gold.sunElevationDeg).toBeLessThanOrEqual(12);
    });

    it('keeps the gold toward the sun: 3000 to 4500 K low there, a pale haze across, cool away from it, blue overhead', () => {
        expect(kelvin(gold.horizonSun)).toBeGreaterThan(3000);
        expect(kelvin(gold.horizonSun)).toBeLessThan(4500);
        // the horizon across from the sun a pale warm haze, 6000 to 8000 K (a photographed low sun in haze had a warm
        // dome 70 degrees to each side of it), and far paler than the gold toward the sun: 1500 K or more cooler, so
        // the gold has a direction (a gold horizon all round is what read as a filter)
        expect(kelvin(gold.horizon)).toBeGreaterThan(6000);
        expect(kelvin(gold.horizon)).toBeLessThan(8000);
        expect(kelvin(gold.horizon)).toBeGreaterThan(kelvin(gold.horizonSun) + 1500);
        // and the belt keeps the low sky away from the sun a cool blue-grey: more blue than red, 7000 K or more, shown
        // at more than half its strength
        const [br, bg, bb] = channels(gold.belt);
        expect(bb).toBeGreaterThan(bg);
        expect(bg).toBeGreaterThan(br);
        expect(kelvin(gold.belt)).toBeGreaterThan(7000);
        expect(gold.beltStrength).toBeGreaterThan(0.5);
        // the sky from 15 degrees up 9000 K or more, and the zenith blue
        expect(kelvin(gold.upper)).toBeGreaterThan(9000);
        const [zr, zg, zb] = channels(gold.zenith);
        expect(zb).toBeGreaterThan(zg);
        expect(zg).toBeGreaterThan(zr);
    });

    it('lights the shade from that blue sky, 150 mired or more from the sun, and the clouds\' shade side blue', () => {
        expect(mired(kelvin(gold.sunColour)) - mired(kelvin(gold.upper))).toBeGreaterThan(150);
        for (const c of [gold.cloudShade, gold.cloudDeep, gold.skyCloudShade, gold.below]) {
            const [r, g, b] = channels(c);
            expect(b, c).toBeGreaterThan(r);
            expect(g, c).toBeGreaterThanOrEqual(r);
        }
        expect(gold.envSaturation).toBeGreaterThan(0.5);
    });

    it('keeps the grade near neutral and a little darker than the afternoon', () => {
        expect(gold.saturation).toBe(1);
        // a contrast far enough under 1 that even pure black is drawn above the darks rule's 5% grey (at 0.95 it is
        // 4.97%), and no further than a black of 9%, or the whole picture goes milky
        expect(gold.contrast).toBeLessThan(1);
        expect(blackAsDrawn(gold.contrast)).toBeGreaterThan(5);
        expect(blackAsDrawn(gold.contrast)).toBeLessThan(9);
        expect(gold.bloom).toBe(0);
        expect(gold.exposure).toBeLessThan(AFTERNOON_AIR.exposure);
    });
});
