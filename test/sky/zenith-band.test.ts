// The zenith band (src/world/sky/look.ts zenithBand, drawn by src/world/sky/air.ts awSky): where the zenith's colour
// has taken over the sky. A look that sets none keeps the step the passed dawn and midday were drawn with, the glide
// carries one look's band into the next, and the sky's shader reads it from the zenith colour's fourth value.
import { describe, expect, it } from 'vitest';
import { AIR_WGSL, AirUniforms } from '../../src/world/sky/air.ts';
import { airAt, checkAir, DAWN_AIR, DAY_AIR, mixAir, ZENITH_BAND } from '../../src/world/sky/look.ts';

describe('the zenith band', () => {
    it('is the step the passed dawn and midday were drawn with when a look sets none, all along their glide', () => {
        expect(ZENITH_BAND).toBe(0.95);
        expect(DAWN_AIR.zenithBand).toBeUndefined();
        expect(DAY_AIR.zenithBand).toBeUndefined();
        for (let i = 0; i <= 40; i++) expect(airAt(i / 40).zenithBand).toBe(ZENITH_BAND);
    });

    it('glides from one look\'s band to the next', () => {
        const low = { ...DAY_AIR, zenithBand: 0.55 };
        expect(mixAir(DAY_AIR, low, 0).zenithBand).toBe(ZENITH_BAND);
        expect(mixAir(DAY_AIR, low, 1).zenithBand).toBe(0.55);
        expect(mixAir(DAY_AIR, low, 0.5).zenithBand).toBeCloseTo(0.75, 12);
        expect(mixAir(low, DAY_AIR, 0.25).zenithBand).toBeCloseTo(0.65, 12);
    });

    it('is a fault when it ends too near where its step starts or past straight up', () => {
        const day = airAt(1);
        expect(checkAir(day)).toEqual([]);
        for (const b of [0, 0.2, 0.29, -0.5, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(checkAir({ ...day, zenithBand: b }).some((f) => f.includes('zenith band')), String(b)).toBe(true);
        }
        for (const b of [0.3, 0.55, 0.95, 1]) expect(checkAir({ ...day, zenithBand: b }), String(b)).toEqual([]);
    });

    it('reaches the sky\'s shader as the zenith colour\'s fourth value, which the gradient steps up to', () => {
        for (const band of [ZENITH_BAND, 0.55]) {
            const l = { ...airAt(1), zenithBand: band };
            const v = AirUniforms.values(l).aw_airZenith!;
            expect(v.slice(0, 3)).toEqual([...l.zenith]);
            expect(v[3]).toBe(band);
        }
        expect(AIR_WGSL).toContain('smoothstep(0.2, uniform.aw_airZenith.a, up)');
        expect(AIR_WGSL).not.toContain('smoothstep(0.2, 0.95, up)');
    });
});
