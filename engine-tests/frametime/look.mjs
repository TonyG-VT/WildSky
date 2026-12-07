// Pictures of the busiest scene (mode=look) and a quick check that the page boots on WebGPU with no error,
// in Playwright's Chromium (headless, channel 'chromium': playcanvas-web pitfall 2). Not a measurement.
//
//   node engine-tests/frametime/look.mjs [--port 5405] [--out DIR] [--framings A,B,C,D] [--wait 8]
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const get = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const port = Number(get('--port', '5405'));
const out = resolve(get('--out', join(HERE, 'out', 'look')));
const framings = get('--framings', 'A,B,C,D').split(',');
const wait = Number(get('--wait', '8'));
mkdirSync(out, { recursive: true });

const server = await startServer({ port, out: join(HERE, 'out') });
const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal'] });
const result = { shots: [] };
try {
    for (const [w, h, dpr, tag] of [[1600, 900, 2, '1600x900@2'], [1920, 1080, 1, '1920x1080']]) {
        const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
        const page = await context.newPage();
        const outside = [];
        page.on('request', (r) => { const u = new URL(r.url()); if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') outside.push(r.url()); });
        const logs = [];
        page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`.slice(0, 300)));
        page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`.slice(0, 300)));
        const t0 = Date.now();
        await page.goto(`${server.origin}/?mode=look&run=look-${tag}`);
        await page.waitForFunction(() => window.__ft && (window.__ft.ready || window.__ft.failed), null, { timeout: 180000 });
        const failed = await page.evaluate(() => window.__ft.failed || null);
        if (failed) { console.log('FAILED:', failed); result.failed = failed; result.logs = logs; break; }
        const header = await page.evaluate(() => window.__ft.header);
        result[tag] = { header, ready_s: (Date.now() - t0) / 1000, outside, logs: logs.slice(0, 40) };
        if (tag === '1920x1080') {
            // the 1920 x 1080 picture: the canvas is 1600 x 900 CSS px; give it the whole viewport for this one
            await page.evaluate(() => {
                const c = document.getElementById('c');
                c.style.width = '1920px'; c.style.height = '1080px';
                window.__ft.app.setCanvasFillMode('NONE', 1920, 1080);
                window.__ft.app.resizeCanvas(1920, 1080);
            });
        }
        for (const f of framings) {
            await page.evaluate(async (f) => {
                const mod = await import('/page/scene.js');
                const s = window.__ft.scene;
                s.camFrom = null; s.camT = 1;
                s.setView(mod.FRAMINGS[f]);
            }, f);
            await page.waitForTimeout(wait * 1000);
            const onScreen = await page.evaluate(() => window.__ft.scene.onScreen());
            const file = join(out, `busiest-${f}-${tag}.png`);
            await page.screenshot({ path: file });
            result.shots.push({ file, framing: f, tag, onScreen, errors: await page.evaluate(() => window.__ft.errors) });
            console.log(`${tag} framing ${f}: ${onScreen.filter((c) => c.inside).length}/${onScreen.length} inside; out: ${onScreen.filter((c) => !c.inside).map((c) => c.id).join(' ') || 'none'}`);
        }
        await context.close();
    }
} finally {
    writeFileSync(join(out, 'look.json'), JSON.stringify(result, null, 2));
    await browser.close();
    await server.close();
}
console.log(JSON.stringify({ header: result['1600x900@2']?.header?.device, env: result['1600x900@2']?.header?.env, counts: result['1600x900@2']?.header?.counts, load: result['1600x900@2']?.header?.load_seconds }, null, 1));
