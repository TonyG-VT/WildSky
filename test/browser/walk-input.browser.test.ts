import { expect, it } from 'vitest';
import type { Page } from 'playwright';
import type { WalkFrame } from '../../src/game/morning/island-walk.d.mts';
import { builtPage, game } from './built-page.ts';

async function island(touch: boolean, play: (page: Page) => Promise<void>) {
    const site = await builtPage({ touch, viewport: { width: 1180, height: 820 } });
    try {
        const page = await site.open('?place=mill-morning&still=1&fresh=1&seed=41');
        await page.locator('.morning-ui').waitFor();
        expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(touch);
        await game(page, 'g => g.morning.place([-23,0.17,0.9],0)');
        await play(page);
        expect(await game(page, 'g => g.errors')).toEqual([]);
        expect([...site.pageErrors, ...site.outside, ...site.missing]).toEqual([]);
    } finally {
        await site.close();
    }
}

async function advance(page: Page, ms = 100) {
    await game(page, `g => g.advance(${ms})`);
    return game<WalkFrame>(page, 'g => g.morning.read().movement');
}

it('floats a left stick under either thumb position, runs at the rim and looks with a second finger', () =>
    island(true, async (page) => {
        const cdp = await page.context().newCDPSession(page);
        const touch = async (
            type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
            ...points: [number, number][]
        ) => {
            await cdp.send('Input.dispatchTouchEvent', {
                type, touchPoints: points.map(([x, y], i) => ({ id: i + 1, x, y })),
            });
            // Chromium may coalesce pointer moves until the next browser frame.
            if (type === 'touchMove') await game(page, 'g => g.waitFrames(2)');
        };
        const pad = page.locator('.morning-pad');
        const opacity = () => pad.evaluate((el) => Number(getComputedStyle(el).opacity));
        const land = async (x: number, y: number) => {
            await touch('touchStart', [x, y]);
            await expect.poll(opacity).toBe(1);
            const b = (await pad.boundingBox())!;
            expect(b.x + b.width / 2).toBeCloseTo(x);
            expect(b.y + b.height / 2).toBeCloseTo(y);
        };
        const initial = await advance(page);
        expect(await opacity()).toBe(0);
        await land(149, 660);
        await touch('touchMove', [152, 656]);
        expect((await advance(page)).child.position[2]).toBeCloseTo(initial.child.position[2]);
        await touch('touchMove', [149, 635]);
        const walk = await advance(page);
        expect(walk.child.velocity[2]).toBeGreaterThan(0);
        expect(walk.child.velocity[2]).toBeLessThanOrEqual(1.81);
        expect(walk.camera.lookYaw).toBe(0);
        expect(walk.held).toBe(false);
        await touch('touchStart', [149, 635], [930, 410]);
        await touch('touchMove', [149, 586], [840, 440]);
        const run = await advance(page);
        expect(run.child.velocity[2]).toBeGreaterThan(2);
        expect(run.held).toBe(true);
        expect(run.camera.lookYaw).toBeLessThan(-10);
        expect(run.camera.tilt).toBeGreaterThan(0);
        await touch('touchEnd');
        expect((await advance(page)).held).toBe(false);
        await expect.poll(opacity).toBe(0);
        await land(409, 300);
        await touch('touchMove', [409, 360]);
        expect((await advance(page)).child.velocity[2]).toBeLessThan(0);
        await touch('touchCancel');
        await expect.poll(opacity).toBe(0);
        const restored = await advance(page, 2000);
        // Pulling toward the camera never triggers the keyboard return.
        expect(restored.camera.lookYaw).toBeCloseTo(run.camera.lookYaw);
        expect(restored.camera.tilt).toBeCloseTo(run.camera.tilt);
        expect(restored.child.velocity[2]).toBeCloseTo(0);

        const jump = page.locator('.morning-jump');
        const box = (await jump.boundingBox())!;
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(64);
        const glow = () => jump.evaluate((el) => getComputedStyle(el).boxShadow);
        const idle = await glow();
        await touch('touchStart', [box.x + box.width / 2, box.y + box.height / 2]);
        await expect.poll(glow).not.toBe(idle);
        expect((await advance(page)).child.mode).toBe('air');
        await touch('touchEnd');
        await expect.poll(glow).toBe(idle);
    }));

it('keeps the mouse free between drags and backs up with the keyboard on a computer', () =>
    island(false, async (page) => {
        expect(await page.locator('.morning-jump').isVisible()).toBe(false);
        expect(await page.locator('.morning-pad').isVisible()).toBe(false);
        await advance(page);
        await page.mouse.move(250, 385);
        expect((await advance(page)).camera.lookYaw).toBe(0);
        await page.mouse.down();
        await page.mouse.move(254, 386);
        expect((await advance(page)).camera.lookYaw).toBe(0);
        await page.mouse.move(350, 385);
        const drag = await advance(page);
        expect(drag.held).toBe(true);
        expect(drag.camera.lookYaw).toBeCloseTo(22);
        await page.mouse.up();
        await page.mouse.move(780, 440);
        const free = await advance(page);
        expect(free.held).toBe(false);
        expect(free.camera.lookYaw).toBeCloseTo(drag.camera.lookYaw);
        await page.keyboard.down('Shift');
        await page.keyboard.down('s');
        expect((await advance(page, 250)).child.velocity[2]).toBeCloseTo(-1.8);
        await page.keyboard.up('Shift');
        await page.keyboard.up('s');
        expect((await advance(page, 2000)).camera.lookYaw).toBeCloseTo(0);
        await page.keyboard.down('Shift');
        await page.keyboard.down('ArrowUp');
        expect((await advance(page, 200)).child.velocity[2]).toBeCloseTo(3.5);
        await page.keyboard.up('ArrowUp');
        await page.keyboard.up('Shift');
        await page.keyboard.down('a');
        expect((await advance(page)).turnRate).toBeLessThan(0);
        await page.keyboard.up('a');
        await page.keyboard.down('ArrowRight');
        expect((await advance(page, 250)).turnRate).toBeGreaterThan(0);
        await page.keyboard.up('ArrowRight');
        await page.keyboard.press('Space');
        expect((await advance(page)).child.mode).toBe('air');
    }));

it('cancels unconsumed touch events, consumes the threshold once and ignores W repeats after reset', () =>
    island(true, async page => {
        const pointer = async (kind: string, x: number, y: number, target = 'canvas') => {
            await page.locator(target).first().dispatchEvent('pointer' + kind, {
                clientX: x, clientY: y, pointerId: 77, pointerType: 'touch',
                button: 0, buttons: kind === 'up' ? 0 : 1, bubbles: true, cancelable: true,
            });
        };
        await pointer('down', 710, 320);
        await pointer('move', 818, 320);
        await pointer('cancel', 818, 320);
        await pointer('down', 1090, 730, '.morning-jump');
        await pointer('cancel', 1090, 730, '.morning-jump');
        const cancelled = await advance(page);
        expect(cancelled.camera.lookYaw).toBe(0);
        expect(cancelled.child.grounded).toBe(true);
        await pointer('down', 710, 320);
        await pointer('move', 716, 320);
        expect((await advance(page)).held).toBe(false);
        await pointer('move', 818, 320);
        await pointer('move', 818, 370);
        const drag = await advance(page);
        expect(drag.camera.lookYaw).toBeCloseTo(30);
        expect(drag.camera.tilt).toBeCloseTo(10);
        await pointer('up', 818, 370);
        await page.keyboard.down('w');
        await advance(page, 250);
        await page.evaluate(() => window.dispatchEvent(new Event('blur')));
        await page.keyboard.down('w'); // Playwright sends a repeat for a still-held key.
        expect((await advance(page)).child.velocity[2]).toBeCloseTo(0);
        await page.keyboard.up('w');
        await page.keyboard.down('w');
        expect((await advance(page)).child.velocity[2]).toBeCloseTo(1.8);
        await page.keyboard.up('w');
    }));
