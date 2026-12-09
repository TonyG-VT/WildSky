// The horizon band (src/world/sky/look.ts horizonBand, drawn by src/world/sky/air.ts awSky): how high the horizon's
// colour reaches up the sky. A look that sets none keeps the band the passed dawn and midday were drawn with, the glide
// carries one look's band into the next, and the sky's shader reads it from the horizon colour's fourth value.
import { describe, expect, it } from 'vitest';
import { AIR_WGSL, AirUniforms } from '../../src/world/sky/air.ts';
import { airAt, checkAir, DAWN_AIR, DAY_AIR, HORIZON_BAND, mixAir } from '../../src/world/sky/look.ts';

describe('the horizon band', () => {
    it('is the band the passed dawn and midday were drawn with when a look sets none, all along their glide', () => {
        expect(HORIZON_BAND).toBe(0.3);
        expect(DAWN_AIR.horizonBand).toBeUndefined();
        expect(DAY_AIR.horizonBand).toBeUndefined();
        for (let i = 0; i <= 40; i++) expect(airAt(i / 40).horizonBand).toBe(HORIZON_BAND);
    });

    it('glides from one look\'s band to the next', () => {
        const thin = { ...DAY_AIR, horizonBand: 0.05 };
        expect(mixAir(DAY_AIR, thin, 0).horizonBand).toBe(HORIZON_BAND);
        expect(mixAir(DAY_AIR, thin, 1).horizonBand).toBe(0.05);
        expect(mixAir(DAY_AIR, thin, 0.5).horizonBand).toBeCloseTo(0.175, 12);
        expect(mixAir(thin, DAY_AIR, 0.25).horizonBand).toBeCloseTo(0.1125, 12);
    });

    it('is a fault when it reaches nowhere or past straight up', () => {
        const day = airAt(1);
        expect(checkAir(day)).toEqual([]);
        for (const b of [0, 0.01, -0.2, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
            expect(checkAir({ ...day, horizonBand: b }).some((f) => f.includes('horizon band')), String(b)).toBe(true);
        }
        for (const b of [0.02, 0.05, 0.3, 1]) expect(checkAir({ ...day, horizonBand: b }), String(b)).toEqual([]);
    });

    it('reaches the sky\'s shader as the horizon colour\'s fourth value, which the gradient steps over', () => {
        for (const band of [HORIZON_BAND, 0.05]) {
            const l = { ...airAt(1), horizonBand: band };
            const v = AirUniforms.values(l).aw_airHorizon!;
            expect(v.slice(0, 3)).toEqual([...l.horizon]);
            expect(v[3]).toBe(band);
        }
        expect(AIR_WGSL).toContain('smoothstep(0.0, uniform.aw_airHorizon.a, up)');
        expect(AIR_WGSL).not.toContain('smoothstep(0.0, 0.3, up)');
    });
});
