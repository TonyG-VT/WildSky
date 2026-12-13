import { expect, it } from 'vitest';
import type { WalkFrame } from '../../src/game/morning/island-walk.d.mts';
import { builtPage, game } from './built-page.ts';

type Sample = WalkFrame & { feet: number[][]; hip: number[]; clip: string };

it.each(['high', 'low'])('walks and runs on all three pier steps in both directions (%s)', async tier => {
    const site = await builtPage();
    try {
        const page = await site.open(`?place=mill-morning&still=1&fresh=1&seed=11&tier=${tier}`);
        for (const run of [false, true]) for (const up of [true, false]) {
            const start = up ? '[23.2,0.05,13],90' : '[27,1.05,13],-90';
            await game(page, `g => { g.morning.place(${start}); for (let i = 0; i < 20; i++) g.advance(1000 / 60); }`);
            const ticks = run ? 72 : 130;
            if (run) await page.keyboard.down('Shift');
            await page.keyboard.down('w');
            const rows = await game<Sample[]>(page, `g => {
                const last = g.morning.frames(-1).at(-1).frame;
                for (let i = 0; i < ${ticks}; i++) g.advance(1000 / 60);
                return g.morning.frames(last);
            }`);
            await page.keyboard.up('w');
            if (run) await page.keyboard.up('Shift');
            expect(rows).toHaveLength(ticks);
            for (const { child, clip } of rows) {
                const x = child.position[0], crossing = x >= 24 && x < 25;
                expect(child.grounded).toBe(true);
                expect(child.onStairs).toBe(crossing);
                expect(clip.startsWith('stairs_')).toBe(crossing);
                if (crossing) expect(clip).toBe(run ? 'stairs_run' : 'stairs_walk');
            }
            expect(rows.at(-1)!.child.position[1]).toBeCloseTo(up ? 1.033 : 0.029, 2);

            // Infer contacts from stationary ankles independently of the
            // solver. Each tread is one third of a metre long. Measure all
            // three tops with the same neutral 90 mm ankle height.
            const heights = [0.257, 0.514, 0.771];
            const contacts = [0, 0, 0], order: number[] = [], feet: number[] = [];
            for (let t = 1; t < rows.length; t++) {
                const height = rows[t].hip[1] - rows[t].drawn[1];
                const previous = rows[t - 1].hip[1] - rows[t - 1].drawn[1];
                expect(Math.abs(height - previous)).toBeLessThanOrEqual(0.01501);
                rows[t].feet.forEach(([x, y, z], side) => {
                    const [px, py, pz] = rows[t - 1].feet[side];
                    if (Math.hypot(x - px, z - pz) >= 0.0005) return;
                    expect(Math.abs(y - py)).toBeLessThanOrEqual(0.02);
                    if (x < 24 || x >= 25) return;
                    const tread = Math.floor((x - 24) * 3);
                    if (order.at(-1) !== tread) {
                        order.push(tread);
                        feet.push(side);
                    }
                    expect(side).toBe(feet.at(-1));
                    contacts[tread]++;
                    const gap = y - 0.09 - heights[tread];
                    expect(gap).toBeGreaterThanOrEqual(0);
                    expect(gap).toBeLessThanOrEqual(0.02);
                });
            }
            expect(order).toEqual(up ? [0, 1, 2] : [2, 1, 0]);
            expect(feet[0]).toBe(feet[2]);
            expect(feet[0]).not.toBe(feet[1]);
            for (const count of contacts) expect(count).toBeGreaterThanOrEqual(run ? 2 : 6);
        }
        expect(await game(page, 'g => g.errors')).toEqual([]);
        expect([...site.pageErrors, ...site.outside, ...site.missing]).toEqual([]);
    } finally {
        await site.close();
    }
});
