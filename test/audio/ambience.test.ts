// A place's own sounds (the sound plan's BUILD-LIST 1.9 and 1.11): each place's beds together sit near -40 LUFS from
// their measured loudness, fade with distance, swap over 2 s when the windmill is mended, and Orin's clock clicks
// near the tower at an uneven pace only before the fix.
import { describe, expect, it } from 'vitest';
import { BEDS_TOGETHER_LUFS, CLICK_GAP_S, PLACE_BEDS, STATE_GLIDE_S, bedGain, bedLufs, createAmbience, nearness, together } from '../../src/audio/ambience.ts';
import { FILES } from '../../src/audio/cues.ts';

function fakes() {
    const loops: Array<{ url: string; gains: Array<[number, number]>; stopped: boolean }> = [];
    const clicks: number[] = [];
    let now = 0;
    return {
        loops, clicks,
        tick(s: number) { now += s; },
        sound: {
            loop: async (url: string) => {
                const l = { url, gains: [] as Array<[number, number]>, stopped: false };
                loops.push(l);
                return { gain: () => l.gains.at(-1)?.[0] ?? 0, setGain(g: number, s = 0.5) { l.gains.push([g, s]); }, stop() { l.stopped = true; } };
            }
        },
        cues: {
            urls: (pool: string) => (FILES[pool] ?? []).map((f) => `/sfx/${f}`),
            play: async (command: string, o?: { scale?: number }) => { if (command === 'orin-clock-click') clicks.push(now); void o; return null; }
        }
    };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('place sounds', () => {
    it('fades a bed with distance: full inside its radius, gone past its fade', () => {
        expect(nearness(5, 10, 10)).toBe(1);
        expect(nearness(20, 10, 10)).toBe(0);
        expect(nearness(15, 10, 10)).toBeCloseTo(0.5, 6);
        expect(nearness(12, 10, 10)).toBeGreaterThan(nearness(18, 10, 10));
    });

    it('puts each place\'s beds together at -40 ±2 LUFS from every shipped file\'s measured loudness', () => {
        for (const [place, specs] of Object.entries(PLACE_BEDS)) {
            for (const spec of specs) for (const f of FILES[spec.pool] ?? []) {
                const lufs = bedLufs(spec.pool, f);
                expect(lufs, `${place} ${f}`).not.toBeNull();
                expect(20 * Math.log10(bedGain(spec, lufs!)) + lufs!).toBeCloseTo(spec.level, 6);
            }
        }
        const mill = PLACE_BEDS['mill-morning']!;
        const town = mill.filter((b) => b.pool !== 'mill-broken-loop' && b.pool !== 'mill-smooth-loop' && b.when !== 'fixed');
        expect(Math.abs(together(town.map((b) => b.level)) - BEDS_TOGETHER_LUFS)).toBeLessThanOrEqual(2);
        expect(Math.abs(together(mill.filter((b) => b.pool === 'mill-broken-loop').map((b) => b.level)) - BEDS_TOGETHER_LUFS)).toBeLessThanOrEqual(2);
        expect(Math.abs(together(PLACE_BEDS['bea-weights']!.map((b) => b.level)) - BEDS_TOGETHER_LUFS)).toBeLessThanOrEqual(2);
    });

    it('plays the town and the windmill\'s wobble in town, swaps the mill\'s bed over 2 s at the fix, and drops the wobble', async () => {
        const f = fakes();
        const beds = createAmbience({ sound: f.sound, cues: f.cues, place: 'mill-morning', seed: 1, clockTower: null });
        beds.update(-38, 4, 'broken', 0.1);
        await flush();
        expect(f.loops.map((l) => l.url.split('/')[2]).sort()).toEqual(['town-morning-loop', 'windmill-wobble-distant-loop']);
        beds.update(-38, 4, 'fixed', 0.1);
        const wobble = f.loops.find((l) => l.url.includes('wobble'))!;
        expect(wobble.gains.at(-1)).toEqual([0, STATE_GLIDE_S]);
        beds.update(-92, -48, 'fixed', 0.1);
        await flush();
        expect(f.loops.some((l) => l.url.includes('mill-smooth-loop'))).toBe(true);
        expect(f.loops.some((l) => l.url.includes('mill-broken-loop'))).toBe(false);
        beds.close();
        expect(f.loops.every((l) => l.stopped)).toBe(true);
    });

    it('clicks Orin\'s clock near the tower 1.5 to 3.5 s apart before the fix, and never after', () => {
        const f = fakes();
        const beds = createAmbience({ sound: f.sound, cues: f.cues, place: 'mill-morning', seed: 3, clockTower: [-60, 0] });
        for (let i = 0; i < 600; i++) { f.tick(0.05); beds.update(-60, 2, 'broken', 0.05); }
        expect(f.clicks.length).toBeGreaterThan(7);
        for (let i = 1; i < f.clicks.length; i++) {
            const gap = f.clicks[i]! - f.clicks[i - 1]!;
            expect(gap).toBeGreaterThanOrEqual(CLICK_GAP_S[0] - 0.051);
            expect(gap).toBeLessThanOrEqual(CLICK_GAP_S[1] + 0.051);
        }
        const before = f.clicks.length;
        for (let i = 0; i < 400; i++) { f.tick(0.05); beds.update(-60, 2, 'fixed', 0.05); }
        expect(f.clicks.length).toBe(before);
        const far = fakes();
        const away = createAmbience({ sound: far.sound, cues: far.cues, place: 'mill-morning', seed: 3, clockTower: [-60, 0] });
        for (let i = 0; i < 600; i++) { far.tick(0.05); away.update(0, 0, 'broken', 0.05); }
        expect(far.clicks).toEqual([]);
    });
});
