/**
 * The sound plan's browser checks (sound-research-2026-12-13/final/BUILD-LIST.md 1.4 to 1.6, 1.14), played in
 * Chromium from the built page: the turn-your-sound-on picture before the first tap; reading aloud off by default, a
 * switch with its picture after the Sounds slider; with it off one tap makes the screen tap and does the job, with it
 * on the first tap says the word in voice A and the second does it; a hidden page holds the game and freezes the sound,
 * and showing it again carries on from the same audio time; the music plays in a visit and stops in the menu.
 */
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { builtPage, game, type BuiltPage } from './built-page.ts';

let site: BuiltPage;
let page: Page;
const g = <T>(fn: string): Promise<T> => game<T>(page, fn);
const hide = (hidden: boolean) => page.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

beforeAll(async () => {
    site = await builtPage({ browser: 'chromium' });
    page = await site.open('?seed=41&visits=1');
});
afterAll(async () => { await site?.close(); });

describe('sound in the browser', () => {
    it('shows the turn-your-sound-on picture before the first tap, and hides it once the sound runs', async () => {
        expect(await g<{ shown: boolean }>('(g) => g.soundOn.state()')).toEqual({ shown: true });
        await page.keyboard.press('Shift');
        await page.waitForFunction(() => (window as unknown as { __game: { sound(): { running: boolean } } }).__game.sound().running);
        expect(await g<{ shown: boolean }>('(g) => g.soundOn.state()')).toEqual({ shown: false });
    });

    it('keeps reading aloud off by default, as a switch with its picture after the Sounds slider', async () => {
        expect(await g<boolean>('(g) => g.settings.read().readAloud')).toBe(false);
        // with reading off, one click of Start goes in (the menu isn't offered on the title)
        await page.click('.aw-start-go');
        await page.waitForFunction(() => (window as unknown as { __game: { place(): string } }).__game.place() === 'shell-view');
        await page.keyboard.press('Escape');
        const sw = page.getByRole('switch', { name: 'Read aloud' });
        expect(await sw.getAttribute('aria-checked')).toBe('false');
        expect(await sw.locator('svg').count()).toBe(1);
        const order = await page.evaluate(() => [...document.querySelectorAll('.aw-menu [role="switch"], .aw-menu [role="slider"]')].map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim()));
        expect(order.indexOf('Read aloud')).toBe(order.indexOf('Sounds') + 1);
    });

    it('with reading off: one tap makes the screen tap and does the job, and nothing is said', async () => {
        const before = (await g<{ started: Array<{ what: string }> }>('(g) => g.sound()')).started.length;
        await page.getByRole('button', { name: 'Keep playing' }).click();
        expect(await g<boolean>('(g) => g.menu.state().open')).toBe(false);
        // the tap starts once its file is decoded
        await page.waitForFunction((n) => (window as unknown as { __game: { sound(): { started: Array<{ what: string }> } } }).__game.sound().started.slice(n).some((s) => /^screen-tap:/.test(s.what)), before);
        expect((await g<{ said: unknown[] }>('(g) => g.sound()')).said).toEqual([]);
    });

    it('with reading on: the first tap says the word in voice A, the second does the job', async () => {
        await page.keyboard.press('Escape');
        await page.getByRole('switch', { name: 'Read aloud' }).click();
        expect(await g<boolean>('(g) => g.settings.read().readAloud')).toBe(true);
        const keep = page.getByRole('button', { name: 'Keep playing' });
        await keep.click();
        expect(await g<boolean>('(g) => g.menu.state().open')).toBe(true);
        expect(await g<unknown[]>('(g) => g.sound().said')).toContainEqual({ id: 'ui.resume.01', how: 'recording' });
        await keep.click();
        expect(await g<boolean>('(g) => g.menu.state().open')).toBe(false);
        await g('(g) => g.settings.set({ readAloud: false })');
    });

    it('makes the soft screen tap when Esc opens and when it closes the menu, as the corner button does', async () => {
        const taps = async (): Promise<number> => (await g<{ started: Array<{ what: string }> }>('(g) => g.sound()')).started.filter((s) => /^screen-tap:/.test(s.what)).length;
        const wait = (n: number) => page.waitForFunction((k) => (window as unknown as { __game: { sound(): { started: Array<{ what: string }> } } }).__game.sound().started.filter((s) => /^screen-tap:/.test(s.what)).length >= k, n);
        const before = await taps();
        await page.keyboard.press('Escape');
        expect(await g<boolean>('(g) => g.menu.state().open')).toBe(true);
        await wait(before + 1);
        await page.keyboard.press('Escape');
        expect(await g<boolean>('(g) => g.menu.state().open')).toBe(false);
        await wait(before + 2);
    });

    it('holds the game and freezes the sound while the page is hidden, and carries on from the same audio time', async () => {
        await hide(true);
        expect(await g<string[]>('(g) => g.pauseReasons()')).toContain('hidden');
        const frozen = await g<number>('(g) => g.audioTime()');
        await page.waitForTimeout(600);
        expect(await g<number>('(g) => g.audioTime()')).toBeCloseTo(frozen, 2);
        await hide(false);
        await page.waitForFunction(() => !(window as unknown as { __game: { pauseReasons(): string[] } }).__game.pauseReasons().includes('hidden'));
        expect(await g<boolean>('(g) => g.sound().running')).toBe(true);
        expect(Math.abs(await g<number>('(g) => g.audioTime()') - frozen)).toBeLessThan(0.5);
    });

    it('plays the faint music in a visit and stops it while the menu is open', async () => {
        await page.getByRole('button', { name: /windmill/i }).first().click();
        await page.waitForFunction(() => (window as unknown as { __game: { morning?: { music(): { playing: string | null } } } }).__game.morning?.music().playing === 'haven.theme-4', undefined, { timeout: 60_000 });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        expect(await g<string | null>('(g) => g.morning.music().playing')).toBeNull();
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => (window as unknown as { __game: { morning: { music(): { playing: string | null } } } }).__game.morning.music().playing === 'haven.theme-4');
        expect(site.outside).toEqual([]);
        expect(site.pageErrors).toEqual([]);
    });
});
