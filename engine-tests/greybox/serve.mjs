// Serve the game assets from this checkout on an ephemeral loopback port. Stream large GLBs directly
// to the browser so their full contents never travel through Playwright’s automation transport.
// Builds the page first (Vite, engine-tests/greybox/vite.config.ts) unless asked not to.
import fs from 'node:fs';
import { createServer } from 'node:http';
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
    const log = { outside: [], missing: [], pageErrors: [], consoleErrors: [] };
    const server = createServer((req, res) => {
        let pathname;
        try {
            pathname = path.posix.normalize(decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
        } catch {
            res.writeHead(400).end();
            return;
        }
        const file = path.join(ROOT, pathname);
        const stat = ALLOWED.some(prefix => pathname.startsWith(prefix)) && fs.statSync(file, { throwIfNoEntry: false });
        if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
        if (!stat || !stat.isFile()) { log.missing.push(pathname); res.writeHead(404).end(); return; }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
            'Content-Length': stat.size, 'Cache-Control': 'no-store' });
        if (req.method === 'HEAD') { res.end(); return; }
        const stream = fs.createReadStream(file);
        stream.on('error', error => res.destroy(error));
        res.on('close', () => stream.destroy());
        stream.pipe(res);
    });
    browser.once('disconnected', () => { server.closeAllConnections(); server.close(); });
    try {
        await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
        const origin = `http://127.0.0.1:${server.address().port}`;
        const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
        if (initScript) await context.addInitScript(initScript);
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin === origin || url.protocol === 'blob:' || url.protocol === 'data:') return route.continue();
            log.outside.push(url.href);
            return route.abort();
        });
        const page = await context.newPage();
        page.on('pageerror', (e) => log.pageErrors.push(String(e.message ?? e)));
        page.on('console', (m) => { if (m.type() === 'error') log.consoleErrors.push(m.text()); });
        await page.goto(`${origin}/engine-tests/greybox/dist/page/index.html${query}`);
        await page.waitForFunction(() => window.__grey?.ready === true || !!window.__grey?.failed, null, { timeout: 300000 });
        // the game's loading cover fades out over 0.3 s once the shaders are warm (src/stage/cover.ts): wait until it has
        // gone, or the first pictures catch it half faded (the opening film's first frames did)
        await page.waitForFunction(() => !document.querySelector('.aw-cover'), null, { timeout: 30000 }).catch(() => undefined);
        const info = await page.evaluate(() => ({ ...window.__grey.info, failed: window.__grey.failed ?? null, shots: window.__grey.shots, errors: window.__grey.errors }));
        return { browser, context, page, log, info };
    } catch (error) {
        await browser.close();
        throw error;
    }
}

/** Waits until `n` more frames have been drawn. */
export async function frames(page, n) {
    const f0 = await page.evaluate(() => window.__grey.frames);
    await page.waitForFunction((f) => window.__grey.frames >= f, f0 + n, { timeout: 60000 });
}
