// Opens the grey box's built page in Playwright with no server and no port: every request to http://localhost is
// answered from this repo's own files (the build-checks and movement-proof way); anything else is refused and counted.
// Builds the page first (Vite, engine-tests/greybox/vite.config.ts) unless asked not to.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium, webkit } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..');
const TYPES = {
    '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm',
    '.glb': 'model/gltf-binary', '.json': 'application/json', '.hdr': 'application/octet-stream', '.png': 'image/png'
};
// library/: the finished built pieces' game copies (`library use`), which the page draws (src/layout.mjs DRAWN)
const ALLOWED = ['/engine-tests/greybox/dist/', '/art/3d/greybox/', '/engine-tests/movement/vendor/ammo/', '/engine-tests/greybox/library/'];

/** Builds the page with Vite (about half a second). */
export function buildPage() {
    execFileSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--config', path.join(here, 'vite.config.ts'), '--logLevel', 'warn'], { cwd: ROOT, stdio: 'inherit' });
}

/**
 * Opens the page: { browser, context, page, log, info }. `query` is the page's address switches ("?time=dawn");
 * `uncapped` frees Chromium's frame rate (for pricing the picture on the graphics chip, look-and-light step 7).
 */
export async function openPage({ browser: kind = 'chromium', query = '', width = 1920, height = 1080, uncapped = false, build = true, initScript } = {}) {
    if (build) buildPage();
    const type = kind === 'webkit' ? webkit : chromium;
    const args = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'];
    if (uncapped) args.push('--disable-gpu-vsync', '--disable-frame-rate-limit');
    const browser = await type.launch(kind === 'webkit' ? { headless: true } : { headless: true, channel: 'chromium', args });
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    if (initScript) await context.addInitScript(initScript);
    const log = { outside: [], missing: [], pageErrors: [], consoleErrors: [] };
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        // WebKit routes the page's own blob: URLs here too (the KTX2 transcoder's worker, made in the page): they never
        // leave the browser, so they go through as they are (answering them 404 left WebKit waiting forever)
        if (url.protocol === 'blob:' || url.protocol === 'data:') return route.continue();
        if (url.origin !== 'http://localhost') { log.outside.push(url.href); return route.abort(); }
        const p = decodeURIComponent(url.pathname);
        const file = path.join(ROOT, path.normalize(p));
        if (!ALLOWED.some((a) => p.startsWith(a)) || !file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { log.missing.push(p); return route.fulfill({ status: 404, body: 'not found' }); }
        return route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' } });
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => log.pageErrors.push(String(e.message ?? e)));
    page.on('console', (m) => { if (m.type() === 'error') log.consoleErrors.push(m.text()); });
    await page.goto(`http://localhost/engine-tests/greybox/dist/page/index.html${query}`);
    await page.waitForFunction(() => window.__grey?.ready === true || !!window.__grey?.failed, null, { timeout: 300000 });
    // the game's loading cover fades out over 0.3 s once the shaders are warm (src/stage/cover.ts): wait until it has
    // gone, or the first pictures catch it half faded (the opening film's first frames did)
    await page.waitForFunction(() => !document.querySelector('.aw-cover'), null, { timeout: 30000 }).catch(() => undefined);
    const info = await page.evaluate(() => ({ ...window.__grey.info, failed: window.__grey.failed ?? null, shots: window.__grey.shots, errors: window.__grey.errors }));
    return { browser, context, page, log, info };
}

/** Waits until `n` more frames have been drawn. */
export async function frames(page, n) {
    const f0 = await page.evaluate(() => window.__grey.frames);
    await page.waitForFunction((f) => window.__grey.frames >= f, f0 + n, { timeout: 60000 });
}
