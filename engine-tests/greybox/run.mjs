// run.mjs: the grey box's pictures, in Playwright's Chromium on WebGPU (served with no server and no port: every
// request to http://localhost is answered from this repo's own files; anything else is refused and counted).
//
//   node engine-tests/greybox/run.mjs [--out DIR] [--only a,b] [--webkit]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/world-greybox/pictures')));
const ONLY = opt('only', null)?.split(',') ?? null;
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.json': 'application/json' };
const ALLOWED = ['/engine-tests/greybox/', '/node_modules/playcanvas/build/', '/art/3d/greybox/'];

const browserType = args.includes('--webkit') ? webkit : chromium;
const launch = browserType === chromium ? { headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'] } : { headless: true };
const browser = await browserType.launch(launch);
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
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
await page.goto('http://localhost/engine-tests/greybox/page/index.html');
await page.waitForFunction(() => window.__grey?.ready === true || !!window.__grey?.failed, null, { timeout: 180000 });
const info = await page.evaluate(() => ({ ...window.__grey.info, failed: window.__grey.failed ?? null, shots: window.__grey.shots }));
console.log(browser.browserType().name(), browser.version(), JSON.stringify(info));
if (info.failed || !info.isWebGPU) { console.log('not WebGPU: stopping'); await browser.close(); process.exit(2); }
const shots = ONLY ?? info.shots;
const made = [];
let k = 0;
for (const name of info.shots) {
    k++;
    if (!shots.includes(name)) continue;
    await page.evaluate((n) => window.__grey.shot(n), name);
    // let a few frames draw (shadows, loading)
    const f0 = await page.evaluate(() => window.__grey.frames);
    await page.waitForFunction((f) => window.__grey.frames > f + 20, f0, { timeout: 30000 });
    const file = path.join(OUT, `${String(k).padStart(2, '0')}-${name}${browserType === webkit ? '-webkit' : ''}.png`);
    await page.screenshot({ path: file });
    made.push(file);
    console.log('wrote', file);
}
fs.writeFileSync(path.join(OUT, `pictures${browserType === webkit ? '-webkit' : ''}.json`), JSON.stringify({ browser: `${browser.browserType().name()} ${browser.version()}`, info, made, log }, null, 1));
await browser.close();
console.log('requests to other sites:', log.outside.length, 'missing:', log.missing.length, 'page errors:', log.pageErrors.length, 'console errors:', log.consoleErrors.length);
if (log.pageErrors.length || log.consoleErrors.length) console.log(JSON.stringify(log, null, 1).slice(0, 3000));
