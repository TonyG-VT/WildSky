#!/usr/bin/env node
// First look (before the proof page): does PlayCanvas 2.24.0 on WebGPU come back after its GPU process is
// killed, in Playwright's Chromium (CDP Browser.crashGpuProcess) and WebKit (its own GPU process killed by pid),
// and how many times in one session? A spinning box, the device's events logged with times.
//
//   node engine-tests/walkin-device/experiments/loss-probe.mjs chromium|webkit [losses=3] [gapSeconds=20] [--no-block]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const ENGINE = path.join(REPO, 'node_modules', 'playcanvas', 'build', 'playcanvas.mjs');
const which = process.argv[2] ?? 'chromium';
const losses = Number(process.argv[3] ?? 3);
const gap = Number(process.argv[4] ?? 20);
const noBlock = process.argv.includes('--no-block');

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><script type="importmap">{"imports":{"playcanvas":"/engine.mjs"}}</script>
<style>html,body{margin:0;height:100%;background:#000}canvas{width:100%;height:100%;display:block}</style></head>
<body><canvas id="c"></canvas><script type="module">
import * as pc from 'playcanvas';
const log = []; window.__log = log; const t0 = performance.now();
const note = (what, extra) => { log.push({ t: Math.round(performance.now() - t0), what, ...(extra || {}) }); };
const device = await pc.createGraphicsDevice(document.getElementById('c'), { deviceTypes: [pc.DEVICETYPE_WEBGPU], antialias: false });
note('device', { type: device.deviceType });
const app = new pc.AppBase(document.getElementById('c'));
const o = new pc.AppOptions(); o.graphicsDevice = device;
o.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
o.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
app.init(o); app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW); app.setCanvasResolution(pc.RESOLUTION_AUTO);
const cam = new pc.Entity(); cam.addComponent('camera', { clearColor: new pc.Color(0.2, 0.3, 0.5) }); cam.setPosition(0, 0, 4); app.root.addChild(cam);
const light = new pc.Entity(); light.addComponent('light', { type: 'directional', castShadows: true }); light.setEulerAngles(45, 30, 0); app.root.addChild(light);
const box = new pc.Entity(); box.addComponent('render', { type: 'box' }); app.root.addChild(box);
let frames = 0; app.on('update', (dt) => { box.rotate(10 * dt, 20 * dt, 0); }); app.on('frameend', () => { frames++; });
window.__frames = () => frames;
device.on('devicelost', () => note('devicelost'));
device.on('devicerestored', () => note('devicerestored', { size: [device.width, device.height], ratio: device.maxPixelRatio }));
device.on('devicerestorefailed', (e) => note('devicerestorefailed', { why: String(e && e.message || e) }));
window.__adapter = async () => { const a = await navigator.gpu.requestAdapter(); return !!a; };
note('size', { size: [device.width, device.height], ratio: device.maxPixelRatio });
app.start(); window.__ready = true;
</script></body></html>`;

function webkitGpuPids() {
    const out = execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' });
    return out.split('\n').filter((l) => /ms-playwright\/webkit/.test(l) && /GPU/.test(l)).map((l) => Number(l.trim().split(/\s+/)[0]));
}
function webkitAll() {
    const out = execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' });
    return out.split('\n').filter((l) => /ms-playwright\/webkit/.test(l)).map((l) => l.trim().slice(0, 220));
}

const before = new Set(which === 'webkit' ? webkitGpuPids() : []);
const args = ['--enable-unsafe-webgpu', '--disable-gpu-shader-disk-cache'];
if (noBlock) args.push('--disable-domain-blocking-for-3d-apis');
const browser = which === 'webkit' ? await webkit.launch({ headless: true }) : await chromium.launch({ headless: true, channel: 'chromium', args });
const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://localhost') return route.abort();
    if (url.pathname === '/engine.mjs') return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(ENGINE) });
    return route.fulfill({ contentType: 'text/html', body: PAGE });
});
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text().slice(0, 200)}`); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 200)));
await page.goto('http://localhost/index.html');
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
await page.waitForTimeout(1500);
let gpuPid = null;
if (which === 'webkit') {
    const now = webkitGpuPids().filter((p) => !before.has(p));
    console.log('webkit processes:', webkitAll());
    console.log('new webkit GPU pids since launch:', now);
    gpuPid = now.length === 1 ? now[0] : null;
}
const cdp = which === 'chromium' ? await browser.newBrowserCDPSession() : null;
for (let i = 1; i <= losses; i++) {
    const f0 = await page.evaluate(() => window.__frames());
    console.log(`--- loss ${i} at frame ${f0}`);
    if (which === 'chromium') {
        await cdp.send('Browser.crashGpuProcess').catch((e) => console.log('crash call:', e.message));
    } else {
        const now = webkitGpuPids().filter((p) => !before.has(p));
        const pid = now.length === 1 ? now[0] : null;
        console.log('killing webkit GPU pid', pid, 'candidates', now);
        if (pid) process.kill(pid, 'SIGKILL');
    }
    await page.waitForTimeout(gap * 1000);
    const f1 = await page.evaluate(() => window.__frames());
    const adapter = await page.evaluate(() => window.__adapter()).catch((e) => 'err ' + e.message);
    console.log(`after ${gap}s: frames ${f0} -> ${f1}, adapter available: ${adapter}`);
}
console.log('log:', JSON.stringify(await page.evaluate(() => window.__log)));
console.log('console:', errors.slice(0, 20));
await browser.close();
