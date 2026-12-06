/**
 * A browser that can't run the game gets a plain message naming one that can (the direction, section 8),
 * and a game whose files didn't arrive says so and offers Try again. In Chromium, with WebGPU taken away
 * four ways: no navigator.gpu; WebGPU with no adapter; an adapter whose device can't be made, so the
 * engine quietly falls back to WebGL2, which the game refuses; and an adapter whose device can't be made
 * with WebGL2 failing too, where the engine gives up with an AggregateError (the outside review,
 * 2026-12-06: that showed "Check the internet connection" for a graphics problem).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { builtPage, type BuiltPage } from './built-page.ts';

let site: BuiltPage | null = null;
afterEach(async () => {
    await site?.close();
    site = null;
});

const WAYS: Record<string, string> = {
    'no navigator.gpu': 'delete Navigator.prototype.gpu;',
    'no adapter': 'GPU.prototype.requestAdapter = async function () { return null; };',
    'a device that can only be WebGL2': 'GPUAdapter.prototype.requestDevice = async function () { throw new Error("no device here"); };',
    'no device at all': 'GPUAdapter.prototype.requestDevice = async function () { throw new Error("no device here"); };'
        + 'const getContext = HTMLCanvasElement.prototype.getContext;'
        + 'HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/.test(String(type)) ? null : getContext.call(this, type, ...rest); };'
};

describe('a browser without WebGPU', () => {
    for (const [way, init] of Object.entries(WAYS)) {
        it(`shows the plain message naming Chrome and Safari (${way})`, async () => {
            site = await builtPage({ browser: 'chromium' });
            const page = await site.open('?save=memory', { init });
            await page.waitForSelector('.aw-problem', { state: 'visible', timeout: 30_000 });
            const text = (await page.textContent('.aw-problem-words')) ?? '';
            expect(text).toMatch(/Google Chrome/);
            expect(text).toMatch(/Safari/);
            expect(await page.getAttribute('.aw-problem', 'data-kind')).toBe('browser');
            expect(await page.isVisible('.aw-problem-again')).toBe(false);
            expect(await page.$('#aw-loading')).toBeNull();
            expect(await page.evaluate('window.__game.ready')).toBe(false);
            expect(await page.evaluate('window.__game.problem()')).toBe('browser');
            const errors = (await page.evaluate('window.__game.errors')) as string[];
            if (way === 'a device that can only be WebGL2') expect(errors.join()).toMatch(/started webgl2 instead/);
            else if (way === 'no device at all') expect(errors.join()).toMatch(/graphics device could not be made/);
            else expect(errors.join()).toMatch(/no WebGPU/);
            expect(site.outside).toEqual([]);
        });
    }
});

describe('a game whose files did not arrive', () => {
    it("says it didn't finish loading, and offers Try again", async () => {
        site = await builtPage({ browser: 'chromium' });
        await site.context.route(/\/assets\/index-[^/]+\.js$/, (route) => route.fulfill({ status: 404, body: 'gone' }));
        const page = await site.open('?save=memory', { waitReady: false });
        await page.waitForSelector('#aw-load-failed', { state: 'visible', timeout: 30_000 });
        expect(await page.textContent('#aw-load-failed p')).toMatch(/didn’t finish loading/);
        expect(await page.isVisible('#aw-load-failed button')).toBe(true);
        expect(await page.isVisible('#aw-load-failed svg')).toBe(true);
        expect(await page.$('#aw-loading')).toBeNull();
    });
});
