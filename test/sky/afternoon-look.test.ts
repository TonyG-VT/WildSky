// The afternoon (src/world/sky/times.ts), engine-free: real light with the sun low over the town, as measured from real
// skies (time3/NOTES.md, "Targets per time"). The colour comes from the light: a sun clearly warmer than midday's, a
// blue sky, deepest overhead, paler at the horizon and straw and cream low toward the sun, shade lit by that blue sky,
// and a near neutral grade. The round before put a gold horizon and a warm sky over everything, which the user called
// "a purple and yellow filter" (2026-12-08), so the sky's only warm colour here is the cream low toward the sun,
// where a real afternoon sky has it. In its own file so the afternoon can be taken, or turned down, without the other
// looks.
import { describe, expect, it } from 'vitest';
import { DAWN_AIR, DAY_AIR } from '../../src/world/sky/look.ts';
import { AFTERNOON_AIR } from '../../src/world/sky/times.ts';
import { blackAsDrawn, channels, kelvin, mired } from './light-colour.ts';

const aft = AFTERNOON_AIR;

describe('the afternoon', () => {
    it('lights the town with a sun clearly warmer than midday\'s, 4600 to 5000 K', () => {
        // Spaichingen's measured direct sun was 4650 K. A 1 m post at this time should cast at least
        // 2.5 m of shadow, three times the midday length, even where the camera faces away from the glow.
        expect(1 / Math.tan(aft.sunElevationDeg * Math.PI / 180)).toBeGreaterThan(2.5);
        expect(kelvin(aft.sunColour)).toBeGreaterThan(4600);
        expect(kelvin(aft.sunColour)).toBeLessThan(5000);
        expect(kelvin(aft.sunColour)).toBeLessThan(kelvin(DAY_AIR.sunColour));
        expect(mired(kelvin(aft.sunColour)) - mired(kelvin(DAY_AIR.sunColour))).toBeGreaterThan(40);
        // and stronger on flat ground than midday's, so the lit side reads brighter, not dimmer
        const flat = (l: typeof aft): number => l.sunIntensity * Math.sin((l.sunElevationDeg * Math.PI) / 180);
        expect(flat(aft)).toBeGreaterThan(flat(DAY_AIR) * 1.2);
    });

    it('keeps the sky blue: deepest overhead, paler at the horizon, cream (not gold) low toward the sun', () => {
        for (const c of [aft.zenith, aft.upper]) {
            const [r, g, b] = channels(c);
            expect(b).toBeGreaterThan(g);
            expect(g).toBeGreaterThan(r);
        }
        // the low sky across from and away from the sun 7000 to 10000 K, and toward it straw and cream, 4500 to
        // 6500 K (the photographed afternoon sky's warm colours sat 2 to 8 degrees up, near the sun; a gold low sky,
        // like golden hour's 3150 K, starts well under 4500 K)
        expect(kelvin(aft.horizon)).toBeGreaterThan(7000);
        expect(kelvin(aft.horizon)).toBeLessThan(10000);
        expect(kelvin(aft.horizonSun)).toBeGreaterThan(4500);
        expect(kelvin(aft.horizonSun)).toBeLessThan(6500);
        expect(channels(aft.horizon)[2]).toBeGreaterThan(channels(aft.horizon)[0]);
    });

    it('lights the shade from a sky at least 100 mired cooler than the sun, and bounces a neutral light up', () => {
        expect(mired(kelvin(aft.sunColour)) - mired(kelvin(aft.upper))).toBeGreaterThan(100);
        expect(aft.envSaturation).toBeGreaterThan(0.3);
        expect(aft.envIntensity).toBeGreaterThan(0.7);
        // the light bounced up from the ground a touch cool (blue at least red), as midday's; dawn's is warm
        expect(aft.bounce[2]).toBeGreaterThanOrEqual(aft.bounce[0]);
        expect(DAWN_AIR.bounce[2]).toBeLessThan(DAWN_AIR.bounce[0]);
    });

    it('keeps the grade near neutral: no tint, no added saturation, a contrast just under 1, no bloom', () => {
        expect(aft.saturation).toBe(1);
        // under 1 so the deepest shade keeps a little light (at 1.04, 168 of the art director's 198 views failed the
        // darks rule): far enough under that even pure black is drawn above the rule's 5% grey (at 0.95 it is 4.97%),
        // and no further than a black of 9%, or the whole picture goes milky
        expect(aft.contrast).toBeLessThan(1);
        expect(blackAsDrawn(aft.contrast)).toBeGreaterThan(5);
        expect(blackAsDrawn(aft.contrast)).toBeLessThan(9);
        // a faint bloom lays an even veil that lifts the shade; the iPad's lighter look has none
        expect(aft.bloom).toBe(0);
    });
});
