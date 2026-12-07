// Opens the built game (dist/) in Playwright's Chromium on WebGPU with no server and no port (Playwright hands
// the files to the browser, as test/browser/built-page.ts does), for the sky's pictures and films. Every request
// to another address is refused and counted. Chromium launches with channel "chromium", so it gets a real GPU
// adapter (the playcanvas-web skill, pitfall 2).
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const root = fileURLToPath(new URL('../../', import.meta.url));
const dist = join(root, 'dist');
const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.glb': 'model/gltf-binary', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png',
    '.hdr': 'application/octet-stream', '.wav': 'audio/wav'
};

/** Opens the game at `query` (e.g. "?place=sky-view&still=1&save=memory") and waits until it is ready. */
export async function openGame(query, { browser: which = 'chromium', width = 1920, height = 1080, args = [] } = {}) {
    if (!existsSync(join(dist, 'index.html'))) throw new Error('No build in dist/. Run: npm run build');
    const browser = which === 'webkit'
        ? await webkit.launch({ headless: true })
        : await chromium.launch({ headless: true, channel: 'chromium', args });
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const outside = [];
    const errors = [];
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== 'http://localhost') {
            if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
            outside.push(url.href);
            return route.abort('blockedbyclient');
        }
        const file = normalize(join(dist, decodeURIComponent(url.pathname)));
        if (!file.startsWith(dist) || !existsSync(file)) return route.fulfill({ status: 404, body: 'not found' });
        return route.fulfill({ contentType: TYPES[extname(file)] ?? 'application/octet-stream', body: await readFile(file) });
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await page.goto(`http://localhost/index.html${query}`, { waitUntil: 'load' });
    await page.waitForFunction(() => {
        const g = window.__game;
        return !!g && (g.ready === true || (g.errors?.length ?? 0) > 0 || (typeof g.problem === 'function' && g.problem() !== null));
    }, undefined, { timeout: 180_000, polling: 100 });
    const game = (fn) => page.evaluate(`(${fn})(window.__game)`);
    return {
        page, game, outside, errors,
        async close() { await context.close(); await browser.close(); }
    };
}
