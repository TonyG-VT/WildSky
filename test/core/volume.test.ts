// The volume sliders' curve (Riverheart's music curve, used for all three): 1 at the start, 3 dB a
// tenth, off at the left end, and always louder to the right.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { VOLUME_START, VOLUME_STEP, volumeDb, volumeGain, volumePlace } from '../../src/core/volume.ts';

describe('the volume curve', () => {
    it('plays a sound at its own level where the slider starts, and is off at the left end', () => {
        expect(volumeGain(VOLUME_START)).toBeCloseTo(1, 10);
        expect(volumeGain(0)).toBe(0);
        expect(volumeDb(0)).toBe(-Infinity);
        expect(volumeDb(1)).toBeCloseTo(6, 6);
    });

    it('moves 3 dB for each tenth, and an arrow\'s tenths add up exactly', () => {
        for (const p of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) expect(volumeDb(volumePlace(p + VOLUME_STEP)) - volumeDb(p)).toBeCloseTo(3, 6);
        let p = VOLUME_START;
        for (let i = 0; i < 3; i++) p = volumePlace(p - VOLUME_STEP);
        expect(p).toBe(0.5);
    });

    it('is always louder further right, and keeps places between 0 and 1', () => {
        fc.assert(fc.property(fc.double({ min: -2, max: 3, noNaN: true }), fc.double({ min: -2, max: 3, noNaN: true }), (a, b) => {
            const [lo, hi] = a <= b ? [a, b] : [b, a];
            expect(volumeGain(lo)).toBeLessThanOrEqual(volumeGain(hi));
            const p = volumePlace(a);
            expect(p).toBeGreaterThanOrEqual(0);
            expect(p).toBeLessThanOrEqual(1);
        }), { seed: 20261206, numRuns: Number(process.env['FC_RUNS'] ?? 300) });
        expect(volumePlace(Number.NaN)).toBe(VOLUME_START);
    });
});
