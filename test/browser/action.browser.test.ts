import { expect, it } from 'vitest';
import { builtPage, game } from './built-page.ts';

it('shows the hand only for a usable action and keeps both Jump controls separate', async () => {
    const site = await builtPage({ touch: true, viewport: { width: 1024, height: 768 } });
    try {
        const page = await site.open('?place=mill-morning&still=1&fresh=1&seed=41');
        await page.locator('.morning-jump').waitFor();
        const hand = page.locator('.morning-action');
        const jump = page.locator('.morning-jump');
        // Plum's bakery v33 (13 Dec): its worktable spans x -24.83 to -24.07, near face at z 3.66, 0.80 m up.
        const place = (z: number, yaw: number) => game(page, `g => g.morning.place([-24.45,0.17,${z}],${yaw})`);
        const step = async (ms = 50) => {
            await game(page, `g => g.advance(${ms})`);
            return game<string>(page, 'g => g.morning.read().movement.child.mode');
        };
        await place(2.19, 0);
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
        expect(b.x - (a.x + a.width)).toBe(12);
        for (const button of [hand, jump]) {
            expect(await button.boundingBox()).toMatchObject({ width: 128, height: 128 });
            // A round button can report a square box but miss a tap in the corner.
            expect(await button.evaluate(el => {
                const { left, top, right, bottom } = el.getBoundingClientRect();
                return [left + 1, right - 1].every(x => [top + 1, bottom - 1].every(y =>
                    document.elementFromPoint(x, y)?.closest('button') === el,
                ));
            })).toBe(true);
        }
        // Cancellation may arrive after a tick and must not use the hand.
        const event = { pointerType: 'touch', pointerId: 72, button: 0, clientX: a.x + 20, clientY: a.y + 20 };
        await hand.dispatchEvent('pointerdown', event);
        expect(await step()).toBe('ground');
        await hand.dispatchEvent('pointercancel', event);
        expect(await step()).toBe('ground');
        await hand.tap();
        expect(await step()).toBe('mantle');
        expect(await hand.isVisible()).toBe(false);
        expect(await step(2000)).toBe('ground');
        expect(await hand.isVisible()).toBe(false);

        await place(3.35, 180);
        expect(await hand.isVisible()).toBe(false);
        await page.keyboard.press('e');
        expect(await step()).toBe('ground');
        await place(3.35, 0);
        expect(await hand.isVisible()).toBe(true);
        await page.keyboard.press('Space');
        expect(await step()).toBe('air');
        expect(await hand.isVisible()).toBe(false);
        await place(3.35, 0);
        await jump.tap();
        expect(await step()).toBe('air');
        await place(3.35, 0);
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

for (const touch of [false, true]) {
    it(`${touch ? 'iPad' : 'desktop'} uses the actual door, ladder and ledge only in reach`, async () => {
        const site = await builtPage({ touch, viewport: { width: 1180, height: 820 } });
        try {
            const page = await site.open('?place=mill-morning&still=1&fresh=1&seed=41');
            await page.locator('.morning-ui').waitFor();
            expect(await page.evaluate(() => matchMedia('(pointer:fine)').matches)).toBe(!touch);
            const hand = page.locator('.morning-action');
            const key = page.locator('.morning-key');
            const hit = (id: string) => page.locator(`.morning-hit[data-act="${id}"]`);
            const place = (pos: string) => game(page, `g => g.morning.place(${pos})`);
            const step = async (ms: number) => {
                await game(page, `g => g.advance(${ms})`);
                return game<string>(page, 'g => g.morning.read().movement.child.mode');
            };
            const aim = async (id: string) => {
                expect(await hand.isVisible()).toBe(touch);
                expect(await key.isVisible()).toBe(!touch);
                if (touch) {
                    expect(await hand.getAttribute('data-act')).toBe(id);
                    expect(await page.locator('.morning-ui [aria-keyshortcuts], kbd:visible, .aw-grownup-keys:visible').count()).toBe(0);
                    expect(await key.textContent()).toBe('');
                    expect(await page.locator('.morning-ui').innerText()).not.toMatch(/\b(?:E|WASD|Shift|Space|Arrow keys)\b/);
                } else {
                    expect(await key.textContent()).toBe('E');
                    expect(await key.getAttribute('data-for')).toBe(id);
                    expect((await key.boundingBox())!.width).toBeLessThan(36);
                }
                const box = (await hit(id).boundingBox())!;
                return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
            };
            const press = (p: { x: number; y: number }) =>
                touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y);
            const outside = '[-20.35,0.156,0.35],-90';
            await place(outside);
            const target = await aim('door');
            if (!touch) {
                await page.mouse.move(target.x, target.y);
                expect(await hit('door').evaluate(e => getComputedStyle(e).cursor)).toBe('pointer');
                expect(await hit('door').evaluate(e => e.hasAttribute('data-hover'))).toBe(true);
                await page.mouse.click(target.x, target.y, { button: 'right' });
                await page.mouse.down();
                await page.mouse.move(target.x + 45, target.y);
                await page.mouse.move(target.x, target.y);
                await page.mouse.up();
                await step(600);
                expect(await hit('door').getAttribute('aria-label')).toBe('Close the door');
                await page.keyboard.press('e');
            } else {
                const box = (await hand.boundingBox())!;
                expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(64);
                expect(box.y + box.height).toBeLessThan(820);
                await hand.tap();
            }
            await step(600);
            expect(await hit('door').getAttribute('aria-label')).toBe('Open the door');
            const closed = await aim('door');
            await place('[-16,0.15,0.35],-90');
            expect(await hand.isVisible()).toBe(false);
            expect(await key.isVisible()).toBe(false);
            expect(await hit('door').isVisible()).toBe(false);
            await page.mouse.move(closed.x, closed.y);
            expect(await page.locator('[data-hover]').count()).toBe(0);
            expect(await page.locator('#app').evaluate(e => getComputedStyle(e).cursor)).not.toBe('pointer');
            await press(closed);
            await step(650);
            await place(outside);
            expect(await hit('door').getAttribute('aria-label')).toBe('Open the door');
            await press(await aim('door'));
            await step(600);
            expect(await hit('door').getAttribute('aria-label')).toBe('Close the door');

            for (const [location, id] of [
                ['[-24.45,0.17,3.35],0', 'mantle'],
                ['[-20.37,0.05,-2.6],-90', 'climb'],
                ['[-21.21,3.63,-2.6],90', 'climb'],
            ]) {
                await place(location);
                await press(await aim(id));
                expect(await step(350)).toBe(id);
                expect(await hand.isVisible()).toBe(false);
                expect(await key.isVisible()).toBe(false);
                if (!touch) {
                    await place(location);
                    await page.keyboard.press('e');
                    expect(await step(350)).toBe(id);
                }
            }
            // Use the first real lesson, including a miss on Mara while she is out of reach.
            const rackY = await game<number>(page, 'g => g.morning.read().nextPlace.pos[1]');
            const atRack = `[-92.95,${rackY},-43.05],180`;
            await place(atRack);
            await step(300);
            const guide = await aim('watch');
            await place(`[-92.95,${rackY},-40.25],180`);
            await step(200);
            expect(await hit('watch').isVisible()).toBe(false);
            await press(guide);
            await step(80);
            const phase = () => page.locator('.morning-ui').getAttribute('data-phase');
            expect(await phase()).toBe('plan');
            await place(atRack);
            await step(300);
            const watch = await aim('watch');
            if (touch) await press(watch);
            else await page.keyboard.press('e');
            expect(await phase()).toBe('show');
            expect(await hand.isVisible()).toBe(false);
            expect(await key.isVisible()).toBe(false);
            expect(await game(page, 'g => g.errors')).toEqual([]);
            expect([...site.pageErrors, ...site.outside, ...site.missing]).toEqual([]);
        } finally {
            await site.close();
        }
    });
}
