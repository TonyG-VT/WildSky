/**
 * The shell in WebKit, Safari's engine (the CTO may open the link in Safari: the design, part 2): it draws
 * with WebGPU (a run where device.isWebGPU is false fails), Start goes into the game, Esc opens the menu and
 * the game clock waits, a caption shows, the save carries on after the page opens again, and nothing is
 * asked of any other site.
 */
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { builtPage, game, type BuiltPage } from './built-page.ts';

let site: BuiltPage;
let page: Page;
const g = <T>(fn: string): Promise<T> => game<T>(page, fn);
const at = (place: string): Promise<unknown> => page.waitForFunction((p) => (window as unknown as { __game: { place(): string } }).__game.place() === p, place, { timeout: 15_000 });

beforeAll(async () => {
    site = await builtPage({ browser: 'webkit' });
    page = await site.open('');
}, 150_000);

afterAll(async () => {
    await site?.close();
});

describe('the shell in WebKit', () => {
    it('draws with WebGPU and is ready with no errors', async () => {
        const device = await g<{ type: string; isWebGPU: boolean }>('(g) => g.device()');
        expect(device.isWebGPU, `WebKit drew with ${device.type}, not WebGPU`).toBe(true);
        expect(await g('(g) => g.errors')).toEqual([]);
        expect(await g('(g) => g.save.kind')).toBe('indexeddb');
    });

    it('goes into the game on Start; in full screen Esc leaves it and the menu opens, and the game clock waits', async () => {
        await page.click('.aw-start-go');
        await at('shell-view');
        // Start asks for full screen. Safari takes Esc to leave full screen (it has no Keyboard Lock), and the
        // menu opens then; out of full screen, Esc goes to the page and opens the menu itself.
        const full = await page.waitForFunction(() => !!document.fullscreenElement, undefined, { timeout: 5000 }).then(() => true, () => false);
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => (window as unknown as { __game: { menu: { state(): { open: boolean } } } }).__game.menu.state().open, undefined, { timeout: 5000 });
        if (full) expect(await page.evaluate('!!document.fullscreenElement')).toBe(false);
        const before = await g<number>('(g) => g.now()');
        await g('(g) => g.waitFrames(8)');
        expect(await g<number>('(g) => g.now()')).toBe(before);
        await page.click('.aw-menu-resume');
        await page.click('.aw-menu-resume');
        expect(await g('(g) => g.menu.state().open')).toBe(false);
    });

    it('shows a caption with its words lit', async () => {
        const lines = { lines: [{ id: 'check.two', speaker: 'check', intent: 'talk', everyLevel: { text: 'A short line for the card to show here.' } }] };
        expect(await g<string[]>(`(g) => g.addLines(${JSON.stringify(lines)})`)).toEqual([]);
        void page.evaluate(`window.__game.say('check.two')`).catch(() => undefined);
        await page.waitForFunction(() => (window as unknown as { __game: { captions(): { lit: number } } }).__game.captions().lit >= 1, undefined, { timeout: 10_000 });
        expect(await page.isVisible('.aw-caption')).toBe(true);
    });

    it('carries on from the save after the page opens again', async () => {
        await g('(g) => g.save.settled()');
        const player = await g<string>('(g) => g.save.read().player');
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(() => (window as unknown as { __game?: { ready?: boolean } }).__game?.ready === true, undefined, { timeout: 120_000 });
        expect(await g('(g) => g.save.read().player')).toBe(player);
        expect(await g('(g) => g.save.read().place')).toBe('shell-view');
        await page.click('.aw-start-go');
        await at('shell-view');
        expect(await g('(g) => g.errors')).toEqual([]);
        expect(site.pageErrors).toEqual([]);
        expect(site.outside).toEqual([]);
    });
});
