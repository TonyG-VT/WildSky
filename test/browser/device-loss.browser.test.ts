/**
 * A lost graphics device in the built game (engine proof 4; engine-tests/walkin-device/RESULTS.md): the game holds
 * the picture and its clock while the device is down, comes back in place when the browser lets it, and when it
 * can't, opens itself again at the last save, straight back into play; when that fails again soon after, the plain
 * graphics message shows with Try again.
 *
 * Chrome's GPU process is crashed for real (CDP Browser.crashGpuProcess). What Chrome does next varies with the
 * load on the Mac (a second crash blocks the site's graphics for about two minutes, measured), so each case makes
 * the browser's answer certain with a small script before the page: the adapter refused, or never answering,
 * after the two the game asks for to start. WebKit's own GPU process is killed for real, by its process id
 * (only the one this test's browser started).
 */
import { execFileSync } from 'node:child_process';
import type { Page } from 'playwright';
import { afterEach, describe, expect, it } from 'vitest';
import { builtPage, game, type BuiltPage } from './built-page.ts';

let site: BuiltPage | null = null;
afterEach(async () => { await site?.close(); site = null; });

type Answer = 'refuse' | 'hang';
/** From the third request on (the game asks twice to start), the adapter is refused or never comes; in a page the game opened again too, when `again`. */
const browserAnswers = (answer: Answer, again: boolean): string => `(() => {
    const gpu = navigator.gpu;
    if (!gpu) return;
    const ask = gpu.requestAdapter.bind(gpu);
    const reopened = sessionStorage.getItem('aw.gpu-reopened') !== null;
    let calls = 0;
    gpu.requestAdapter = (options) => {
        calls++;
        if (calls >= 3 && (!reopened || ${again})) return ${answer === 'hang' ? 'new Promise(() => {})' : 'Promise.resolve(null)'};
        return ask(options);
    };
})();`;

const g = <T>(page: Page, fn: string): Promise<T> => game<T>(page, fn);
const place = (page: Page): Promise<string> => g<string>(page, '(g) => g.place()');

/** Starts a player: Start, into the first place, its move saved. */
async function startPlaying(page: Page): Promise<string> {
    await page.click('.aw-start-go');
    await page.waitForFunction(() => (window as unknown as { __game: { place(): string } }).__game.place() !== 'start', undefined, { timeout: 15_000 });
    await page.waitForFunction(() => (window as unknown as { __game: { save: { read(): { place: string | null } } } }).__game.save.read().place !== null, undefined, { timeout: 10_000 }).catch(() => undefined);
    return place(page);
}

/** Waits for the page the game opened again to be ready (or to show a plain message). */
async function waitReopened(page: Page, navigationsBefore: number, navigations: () => number, timeout = 60_000): Promise<void> {
    await page.waitForFunction(() => true);
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
        if (navigations() > navigationsBefore) {
            const ok = await page.evaluate(() => {
                const w = window as unknown as { __game?: { ready?: boolean; problem?: () => string | null } };
                return !!w.__game && (w.__game.ready === true || (typeof w.__game.problem === 'function' && w.__game.problem() !== null));
            }).catch(() => false);
            if (ok) return;
        }
        await page.waitForTimeout(100);
    }
    throw new Error('the game never came back');
}

function webkitGpuPids(): number[] {
    // The GPU service has its own executable. Process arguments can exceed ps's output buffer
    // on a busy build Mac and are unnecessary for identifying this browser's service.
    const out = execFileSync('ps', ['-axo', 'pid=,comm='], { encoding: 'utf8' });
    return out.split('\n').filter((l) => /ms-playwright\/webkit.*com\.apple\.WebKit\.GPU/.test(l)).map((l) => Number(l.trim().split(/\s+/)[0]));
}

describe('a lost graphics device, in Chromium', () => {
    async function crashCase(init: string): Promise<{ page: Page; navigations: () => number; crash: () => Promise<void> }> {
        site = await builtPage({ browser: 'chromium' });
        let navs = 0;
        const page = await site.open('', { init });
        page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs++; });
        const browser = site.context.browser();
        if (!browser) throw new Error('no browser');
        const cdp = await browser.newBrowserCDPSession();
        return { page, navigations: () => navs, crash: async () => { await cdp.send('Browser.crashGpuProcess'); } };
    }

    it('opens itself again at the last save when the device can\'t be made again', async () => {
        const { page, navigations, crash } = await crashCase(browserAnswers('refuse', false));
        const where = await startPlaying(page);
        const player = await g<string>(page, '(g) => g.save.read().player');
        const before = navigations();
        await crash();
        await waitReopened(page, before, navigations);
        expect(navigations() - before, 'opened itself again exactly once').toBe(1);
        expect(await g(page, '(g) => g.ready')).toBe(true);
        expect(await g(page, '(g) => g.problem()')).toBeNull();
        expect(await place(page), 'straight back where the save says, not the title').toBe(where);
        expect(await g<string>(page, '(g) => g.save.read().player'), 'the same player').toBe(player);
        expect(await g<{ isWebGPU: boolean }>(page, '(g) => g.device()')).toMatchObject({ isWebGPU: true });
        expect(site!.outside).toEqual([]);
    }, 120_000);

    it('opens itself again when no device comes back for 10 s', async () => {
        const { page, navigations, crash } = await crashCase(browserAnswers('hang', false));
        const where = await startPlaying(page);
        const before = navigations();
        const t0 = Date.now();
        await crash();
        await waitReopened(page, before, navigations, 90_000);
        const waited = Date.now() - t0;
        expect(navigations() - before).toBe(1);
        expect(waited, 'it gave the device its 10 s first').toBeGreaterThanOrEqual(10_000);
        expect(await place(page)).toBe(where);
        expect(await g(page, '(g) => g.problem()')).toBeNull();
    }, 150_000);

    it('shows the plain graphics message, with Try again, when it fails again soon after opening itself again', async () => {
        const { page, navigations, crash } = await crashCase(browserAnswers('refuse', true));
        await startPlaying(page);
        const before = navigations();
        await crash();
        await waitReopened(page, before, navigations);
        expect(await g(page, '(g) => g.ready')).toBe(true);
        const after = navigations();
        await crash();
        await page.waitForFunction(() => (window as unknown as { __game: { problem(): string | null } }).__game.problem() !== null, undefined, { timeout: 30_000 });
        expect(await g(page, '(g) => g.problem()')).toBe('graphics');
        expect(await page.isVisible('.aw-problem-again'), 'Try again shows').toBe(true);
        await page.waitForTimeout(3000);
        expect(navigations(), 'no reload loop').toBe(after);
    }, 150_000);
});

describe('a lost graphics device, in WebKit', () => {
    it("opens itself again at the last save when WebKit's GPU process dies", async () => {
        const gpuBefore = new Set(webkitGpuPids());
        site = await builtPage({ browser: 'webkit' });
        let navs = 0;
        const page = await site.open('');
        page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs++; });
        const where = await startPlaying(page);
        const player = await g<string>(page, '(g) => g.save.read().player');
        const mine = webkitGpuPids().filter((p) => !gpuBefore.has(p));
        // only the GPU process this test's browser started, and only when it is the only new one
        expect(mine, 'exactly one GPU process started by this browser').toHaveLength(1);
        const before = navs;
        process.kill(mine[0]!, 'SIGKILL');
        await waitReopened(page, before, () => navs);
        expect(navs - before).toBe(1);
        expect(await g(page, '(g) => g.ready')).toBe(true);
        expect(await g(page, '(g) => g.problem()')).toBeNull();
        expect(await place(page)).toBe(where);
        expect(await g<string>(page, '(g) => g.save.read().player')).toBe(player);
    }, 120_000);
});
