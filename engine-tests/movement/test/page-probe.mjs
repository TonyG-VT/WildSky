// Opens the proof's page and prints what it did in its first seconds: errors, missing files, the device.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary' };
const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } });
const seen = [];
await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://localhost') { seen.push('OUTSIDE ' + url.href); return route.abort(); }
    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { seen.push('404 ' + url.pathname); return route.fulfill({ status: 404, body: '' }); }
    seen.push('200 ' + url.pathname);
    return route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' } });
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', String(e.message ?? e).slice(0, 400)));
page.on('console', (m) => console.log('CONSOLE', m.type(), m.text().slice(0, 300)));
await page.goto('http://localhost/engine-tests/movement/page/index.html' + (process.argv[2] ?? '?mode=manual'));
await page.waitForTimeout(Number(process.argv[3] ?? 15000));
console.log('state', JSON.stringify(await page.evaluate(() => ({ ready: window.__move?.ready, failed: window.__move?.failed, info: window.__move?.info, errors: window.__move?.errors, gpu: !!navigator.gpu }))));
console.log(seen.join('\n'));
if (process.argv[4]) await page.screenshot({ path: process.argv[4], type: 'jpeg', quality: 85 });
await b.close();
