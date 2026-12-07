// The light and air's own rules (src/world/sky/look.ts), engine-free: the frames' colours undone through the tone
// curve, the glide between dawn and day, the layered haze at the distances that matter, and the light budget.
import { describe, expect, it } from 'vitest';
import {
    airAt, checkAir, DAWN_AIR, DAY_AIR, DISPLAY_MOST, displayToScene, engineIntensity, grayPercent, hazeAmount, hazeOf, hex,
    sceneToDisplay, toneMapNeutral
} from '../../src/world/sky/look.ts';

const close = (a: readonly number[], b: readonly number[], tol: number): boolean => a.every((v, i) => Math.abs(v - b[i]!) <= tol);

describe('the frames\' colours, undone through the tone curve', () => {
    it('shows each measured sky colour again exactly (within a level of 255)', () => {
        for (const r of [DAWN_AIR, DAY_AIR]) {
            for (const h of [r.zenith, r.upper, r.horizon, r.horizonSun, r.below, r.cloudShade, r.cloudDeep]) {
                const want = hex(h).map((v) => Math.min(v, DISPLAY_MOST));
                expect(close(sceneToDisplay(displayToScene(h)), want, 1.5 / 255), h).toBe(true);
            }
        }
    });

    it('never undoes a near-white into a huge light (the 0.94 cap)', () => {
        for (const v of displayToScene('#ffffff')) expect(v).toBeLessThan(2.5);
        for (const v of displayToScene('#f4f8fe')) expect(v).toBeLessThan(2.5);
    });

    it('is the engine\'s own curve: the flat part takes 0.04 off, the top compresses toward 1', () => {
        expect(toneMapNeutral([0.5, 0.5, 0.5])[0]).toBeCloseTo(0.46, 6);
        expect(toneMapNeutral([4, 4, 4])[0]).toBeLessThan(1);
    });
});

describe('dawn turning to day', () => {
    it('the ends are exactly the records', () => {
        expect(airAt(0).sunIntensity).toBe(DAWN_AIR.sunIntensity);
        expect(airAt(1).sunIntensity).toBe(DAY_AIR.sunIntensity);
        expect(airAt(-1)).toEqual(airAt(0));
        expect(airAt(2)).toEqual(airAt(1));
    });

    it('never jumps from one frame to the next of a 40 s glide', () => {
        const n = 40 * 60;
        let last = airAt(0);
        for (let i = 1; i <= n; i++) {
            const l = airAt(i / n);
            const d = (a: readonly number[], b: readonly number[]): number => Math.max(...a.map((v, k) => Math.abs(v - b[k]!)));
            expect(d(l.toSun, last.toSun)).toBeLessThan(0.002);
            expect(d(l.zenith, last.zenith)).toBeLessThan(0.002);
            expect(Math.abs(l.sunIntensity - last.sunIntensity)).toBeLessThan(0.002);
            last = l;
        }
    });

    it('keeps the light budget at every time of day (no near-black air, the sun outshines the clouds)', () => {
        for (let t = 0; t <= 1; t += 0.05) expect(checkAir(airAt(t)), `t=${t}`).toEqual([]);
    });
});

describe('the air in layers', () => {
    for (const [name, t] of [['dawn', 0], ['day', 1]] as const) {
        const h = hazeOf(airAt(t));
        it(`${name}: the near view stays clear and far things step back into the air`, () => {
            expect(hazeAmount(h, [0, 1.6, 0], [30, 1, 0])).toBe(0);
            expect(hazeAmount(h, [0, 1.6, 0], [60, 2, 0])).toBeLessThan(0.03);
            expect(hazeAmount(h, [0, 1.6, 0], [120, 5, 0])).toBeLessThan(0.1);
            // the island from 200 m out in the air: still crisp
            expect(hazeAmount(h, [95, 110, 120], [-40, 0, 0])).toBeLessThan(0.12);
            // a far island a kilometre off and low: half in the air or more
            expect(hazeAmount(h, [0, 2, 0], [1200, -60, 0])).toBeGreaterThan(0.4);
            // the far cloud sea melts into the sky
            expect(hazeAmount(h, [0, 2, 0], [4000, -150, 0])).toBeGreaterThan(0.8);
        });
        it(`${name}: never covers a thing entirely, and only thickens with distance`, () => {
            let last = 0;
            for (let d = 0; d <= 9000; d += 50) {
                const a = hazeAmount(h, [0, 2, 0], [d, -100, 0]);
                expect(a).toBeLessThanOrEqual(h.most + 1e-12);
                expect(a).toBeGreaterThanOrEqual(last - 1e-12);
                last = a;
            }
        });
        it(`${name}: is thicker toward the cloud sea than at the town's height`, () => {
            expect(hazeAmount(h, [0, 0, 0], [0, -110, 300])).toBeGreaterThan(hazeAmount(h, [0, 0, 0], [0, 0, 310]));
        });
    }
});

describe('the sun\'s strength as the engine takes it', () => {
    it('undoes PlayCanvas\'s 2.2 power under 1 and leaves 1 and over alone', () => {
        for (const m of [0.05, 0.3, 0.57, 0.9]) expect(Math.pow(engineIntensity(m), 2.2)).toBeCloseTo(m, 9);
        expect(engineIntensity(1.05)).toBe(1.05);
        expect(engineIntensity(-1)).toBe(0);
    });
});

describe('what the frames measured', () => {
    it('the day sky is a deep blue at the top, paler at the horizon', () => {
        expect(grayPercent(hex(DAY_AIR.zenith))).toBeLessThan(grayPercent(hex(DAY_AIR.horizon)));
    });
});
