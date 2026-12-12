import { expect, it } from 'vitest';
import { builtPage, game } from './built-page.ts';

it('shows the hand only for a usable action and keeps both Jump controls separate', async () => {
    const site = await builtPage({ touch: true, viewport: { width: 1024, height: 768 } });
    try {
        const page = await site.open('?place=mill-morning&still=1&fresh=1&seed=41');
        await page.locator('.morning-jump').waitFor();
        const hand = page.locator('.morning-action');
        const jump = page.locator('.morning-jump');
        const place = (z: number, yaw: number) => game(page, `g => g.morning.place([-23,0.17,${z}],${yaw})`);
        const step = async (ms = 50) => {
            await game(page, `g => g.advance(${ms})`);
            return game<string>(page, 'g => g.morning.read().movement.child.mode');
        };
        await place(0.9, 0);
        expect(await hand.isVisible()).toBe(false);
        await page.keyboard.down('e');
        await page.keyboard.down('w');
        expect(await step(950)).toBe('ground');
        await page.keyboard.up('w');
        await page.keyboard.down('e'); // Keyboard repeat cannot turn an earlier miss into a climb.
        expect(await step()).toBe('ground');
        await page.keyboard.up('e');
        expect(await hand.isVisible()).toBe(true);
        expect(await hand.innerText()).toBe('');
        const a = (await hand.boundingBox())!, b = (await jump.boundingBox())!;
        expect(a.y).toBeCloseTo(b.y);
        expect(a.x + a.width).toBeLessThan(b.x);
        await hand.tap();
        expect(await step()).toBe('mantle');
        expect(await hand.isVisible()).toBe(false);
        expect(await step(2000)).toBe('ground');
        expect(await hand.isVisible()).toBe(false);

        await place(2.06, 180);
        expect(await hand.isVisible()).toBe(false);
        await page.keyboard.press('e');
        expect(await step()).toBe('ground');
        await place(2.06, 0);
        expect(await hand.isVisible()).toBe(true);
        await page.keyboard.press('Space');
        expect(await step()).toBe('air');
        expect(await hand.isVisible()).toBe(false);
        await place(2.06, 0);
        await jump.tap();
        expect(await step()).toBe('air');
        await place(2.06, 0);
        await page.keyboard.press('e');
        expect(await step()).toBe('mantle');

        for (const location of ['[-20.37,0.05,-2.6],-90', '[-21.21,3.63,-2.6],90']) {
            await game(page, `g => g.morning.place(${location})`);
            expect(await hand.isVisible()).toBe(true);
            await hand.tap();
            expect(await step(350)).toBe('climb');
            expect(await hand.isVisible()).toBe(false);
        }
        expect(await game(page, 'g => g.errors')).toEqual([]);
        expect([...site.pageErrors, ...site.outside, ...site.missing]).toEqual([]);
    } finally {
        await site.close();
    }
});
