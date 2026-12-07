// Opens the built grass page in Playwright with no server and no port: every request to http://localhost is
// answered from this repo's files (the build-checks and movement-proof way); anything else is refused and counted.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.json': 'application/json', '.wasm': 'application/wasm' };
const ALLOWED = ['/engine-tests/grass/dist/', '/engine-tests/grass/library/'];

export async function openPage({ browser: kind = 'chromium', query = '', width = 1920, height = 1080, uncapped = false } = {}) {
    const type = kind === 'webkit' ? webkit : chromium;
    const args = ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'];
    if (uncapped) args.push('--disable-gpu-vsync', '--disable-frame-rate-limit');
    const browser = await type.launch(kind === 'webkit' ? { headless: true } : { headless: true, channel: 'chromium', args });
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const log = { outside: [], missing: [], pageErrors: [], consoleErrors: [] };
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== 'http://localhost') { log.outside.push(url.href); return route.abort(); }
        const p = decodeURIComponent(url.pathname);
        const file = path.join(ROOT, path.normalize(p));
        if (!ALLOWED.some((a) => p.startsWith(a)) || !file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { log.missing.push(p); return route.fulfill({ status: 404, body: 'not found' }); }
        return route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' } });
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => log.pageErrors.push(String(e.message ?? e)));
    page.on('console', (m) => { if (m.type() === 'error') log.consoleErrors.push(m.text()); });
    await page.goto(`http://localhost/engine-tests/grass/dist/page/index.html${query}`);
    await page.waitForFunction(() => window.__grass?.ready === true || !!window.__grass?.failed, null, { timeout: 180000 });
    const info = await page.evaluate(() => ({ ...window.__grass.info, failed: window.__grass.failed, plant: window.__grass.plant, errors: window.__grass.errors }));
    return { browser, context, page, log, info };
}
