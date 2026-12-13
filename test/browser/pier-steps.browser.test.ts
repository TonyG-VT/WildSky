import { expect, it } from 'vitest';
import type { WalkFrame } from '../../src/game/morning/island-walk.d.mts';
import { builtPage, game } from './built-page.ts';

type Sample = WalkFrame & { feet: number[][]; hip: number[] };

it.each(['high', 'low'])('holds both boots on the untagged pier steps in both directions (%s)', async tier => {
    const site = await builtPage();
    try {
        const page = await site.open(`?place=mill-morning&still=1&fresh=1&seed=11&tier=${tier}`);
        for (const up of [true, false]) {
            const start = up ? '[23.2,0.05,13],90' : '[27,1.05,13],-90';
            await game(page, `g => { g.morning.place(${start}); for (let i = 0; i < 20; i++) g.advance(1000 / 60); }`);
            await page.keyboard.down('w');
            const rows = await game<Sample[]>(page, `g => {
                const last = g.morning.frames(-1).at(-1).frame;
                for (let i = 0; i < 130; i++) g.advance(1000 / 60);
                return g.morning.frames(last);
            }`);
            await page.keyboard.up('w');
            expect(rows).toHaveLength(130);
            expect(rows.every(r => r.child.grounded && !r.child.onStairs)).toBe(true);
            expect(rows.at(-1)!.child.position[1]).toBeCloseTo(up ? 1.033 : 0.029, 2);

            // Use the same stationary-ankle test as the independent trace.
            // The third tread is 0.771 m high. The neutral ankle is 90 mm
            // above the sole. A locked but floating foot must fail too.
            let treadTicks = 0;
            for (let t = 1; t < rows.length; t++) {
                const height = rows[t].hip[1] - rows[t].drawn[1];
                const previous = rows[t - 1].hip[1] - rows[t - 1].drawn[1];
                expect(Math.abs(height - previous)).toBeLessThanOrEqual(0.02);
                rows[t].feet.forEach(([x, y, z], side) => {
                    const [px, py, pz] = rows[t - 1].feet[side];
                    if (Math.hypot(x - px, z - pz) >= 0.0005) return;
                    expect(Math.abs(y - py)).toBeLessThanOrEqual(0.02);
                    if (x < 24.68 || x > 24.98) return;
                    treadTicks++;
                    const gap = y - 0.09 - 0.771;
                    expect(gap).toBeGreaterThanOrEqual(0);
                    expect(gap).toBeLessThanOrEqual(0.02);
                });
            }
            expect(treadTicks).toBeGreaterThanOrEqual(10);
        }
        expect(await game(page, 'g => g.errors')).toEqual([]);
        expect([...site.pageErrors, ...site.outside, ...site.missing]).toEqual([]);
    } finally {
        await site.close();
    }
});
