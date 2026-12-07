// film.mjs: the opening shot's camera move, in grey, frame by frame (30 a second, 10 s), so the balloon, the
// rotors and the bird can be checked with the camera moving. Writes OUT/opening-shot-greybox.mp4 and runs the
// build-checks skill's shake check on it.
//
//   node engine-tests/greybox/film.mjs [--out DIR]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/world-greybox/films')));
const FPS = 30, SECONDS = 10;
const frames = path.join(OUT, 'opening-frames');
fs.rmSync(frames, { recursive: true, force: true });
fs.mkdirSync(frames, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary' };
const ALLOWED = ['/engine-tests/greybox/', '/node_modules/playcanvas/build/', '/art/3d/greybox/'];
const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const outside = [];
await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://localhost') { outside.push(url.href); return route.abort(); }
    const p = decodeURIComponent(url.pathname);
    const file = path.join(ROOT, path.normalize(p));
    if (!ALLOWED.some((a) => p.startsWith(a)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' } });
});
const page = await context.newPage();
await page.goto('http://localhost/engine-tests/greybox/page/index.html');
await page.waitForFunction(() => window.__grey?.ready === true || !!window.__grey?.failed, null, { timeout: 180000 });
const info = await page.evaluate(() => ({ ...window.__grey.info, failed: window.__grey.failed ?? null }));
if (!info.isWebGPU) { console.log('not WebGPU', JSON.stringify(info)); process.exit(2); }
await page.evaluate(() => window.__grey.openingSetup());
const n = FPS * SECONDS;
for (let i = 0; i < n; i++) {
    await page.evaluate(([k, f, s]) => window.__grey.openingFrame(k, f, s), [i, FPS, SECONDS]);
    // two drawn frames, so this one is on screen with its shadows
    const f0 = await page.evaluate(() => window.__grey.frames);
    await page.waitForFunction((f) => window.__grey.frames >= f + 2, f0, { timeout: 30000 });
    await page.screenshot({ path: path.join(frames, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
}
await browser.close();
const film = path.join(OUT, 'opening-shot-greybox.mp4');
execFileSync('/opt/homebrew/bin/ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(frames, '%04d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-r', String(FPS), film]);
console.log('wrote', film, 'requests to other sites:', outside.length);
let shake = '';
try { shake = execFileSync(path.join(process.env.HOME, '.local/opt/coacd-1.0.14/bin/python'), ['-I', path.join(process.env.HOME, '.claude/skills/build-checks/scripts/shake.py'), film, '--json']).toString(); }
catch (e) { shake = String(e.stdout ?? e); }
fs.writeFileSync(path.join(OUT, 'opening-shot-greybox.shake.json'), shake);
console.log(shake.slice(0, 1500));
