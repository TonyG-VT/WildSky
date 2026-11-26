#!/usr/bin/env node
// Checks that a PlayCanvas engine build boots from code and draws on each graphics path in each browser
// on this Mac, with no server and no port, and reads what the game would read in the page:
//   - which device it asked for and which it got (createGraphicsDevice quietly adds WebGL2 to the list);
//   - the camera frame's HDR format (RG11B10F first; RGBA8 means no HDR, and then bloom switches itself off);
//   - the renderer, and whether the engine's GPU timer gives a number there (device.gpuProfiler.frameTime);
//   - frame time, the engine's CPU time (app.stats.frame updateTime + renderTime) and GPU ms over a short sample;
//   - what the device holds (textures, render targets, buffers, shaders, and _vram by kind);
//   - the fallback cases: "webgpu, but the browser has no navigator.gpu" and "webgpu, but no adapter"
//     (as in Xcode's iPad simulator), each of which must come back as WebGL2 with no error.
// The test page is generated here: a lean AppBase (render, camera and light only), a lit box and sphere
// with a shadow-casting sun, drawn through a CameraFrame with 4x multisampling and bloom, so the HDR
// target and the post passes are built on each path. It imports only the engine's own ES build.
//
//   node engine-probe.mjs --engine DIR [--browsers chromium,webkit] [--devices webgpu,webgl2]
//                         [--seconds 2] [--size 640x360] [--out DIR] [--playwright DIR] [--no-fallback] [--uncapped]
//     --engine DIR      the engine package folder (node_modules/playcanvas), which has build/playcanvas.mjs
//     --out DIR         writes results.json and one screenshot per browser and path
// Exit codes: 0 every asked pair drew on the path asked with no errors (and the fallbacks came back as
// WebGL2), 1 one didn't, 2 couldn't run.
//
// Written 2026-11-26 for the playcanvas-web skill from Riverheart's boot (src/stage/boot.ts), its engine
// test pages (test/browser/engine/pages/common.js, harness.ts) and its stage's readings (src/stage/stage.ts,
// src/core/hooks.ts), with no game code.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright } from './first-visit.mjs';

const ORIGIN = 'http://localhost';

const PAGE = (opts) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#000}canvas{display:block;width:100%;height:100%}</style></head>
<body><canvas id="c"></canvas><script type="module">
const o = ${JSON.stringify(opts)};
window.__probe = { done: false, errors: [], logs: [] };
addEventListener('error', (e) => window.__probe.errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => window.__probe.errors.push(String(e.reason && e.reason.message || e.reason)));
const log = console.log; console.log = (...a) => { window.__probe.logs.push(a.map(String).join(' ').slice(0, 300)); log(...a); };
if (o.hide === 'gpu') Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined, configurable: true });
if (o.hide === 'adapter' && typeof GPU === 'function') GPU.prototype.requestAdapter = async () => null;
const pc = await import('/engine/playcanvas.mjs');
try {
  const canvas = document.getElementById('c');
  const deviceTypes = o.ask === 'webgpu' ? [pc.DEVICETYPE_WEBGPU] : o.ask === 'webgl2' ? [pc.DEVICETYPE_WEBGL2] : [pc.DEVICETYPE_WEBGPU, pc.DEVICETYPE_WEBGL2];
  const asked = deviceTypes.slice();
  const device = await pc.createGraphicsDevice(canvas, { deviceTypes, antialias: false, alpha: false, powerPreference: 'high-performance' });
  device.maxPixelRatio = 1;
  if (device.gpuProfiler) device.gpuProfiler.enabled = true;
  const options = new pc.AppOptions();
  options.graphicsDevice = device;
  options.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
  options.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
  const app = new pc.AppBase(canvas);
  app.init(options);
  app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  app.start();
  const cam = new pc.Entity('camera');
  cam.addComponent('camera', { clearColor: new pc.Color(0.3, 0.45, 0.6), farClip: 100 });
  cam.setPosition(0, 1.6, 5); cam.lookAt(0, 0.4, 0);
  app.root.addChild(cam);
  const sun = new pc.Entity('sun');
  sun.addComponent('light', { type: 'directional', castShadows: true, shadowResolution: 1024, shadowDistance: 20, shadowBias: 0.3, normalOffsetBias: 0.05, intensity: 1.2 });
  sun.setEulerAngles(45, 30, 0);
  app.root.addChild(sun);
  app.scene.ambientLight = new pc.Color(0.25, 0.25, 0.3);
  const mat = (r, g, b) => { const m = new pc.StandardMaterial(); m.diffuse = new pc.Color(r, g, b); m.update(); return m; };
  const add = (type, m, x, y, z, s) => { const e = new pc.Entity(type); e.addComponent('render', { type, material: m, castShadows: true, receiveShadows: true }); e.setPosition(x, y, z); e.setLocalScale(s, s, s); app.root.addChild(e); return e; };
  add('plane', mat(0.5, 0.6, 0.4), 0, 0, 0, 8);
  const box = add('box', mat(0.9, 0.5, 0.2), -0.8, 0.5, 0, 1);
  add('sphere', mat(0.3, 0.5, 0.9), 0.9, 0.6, 0.3, 1.2);
  const frame = new pc.CameraFrame(app, cam.camera);
  frame.rendering.samples = 4;
  frame.rendering.toneMapping = pc.TONEMAP_NEUTRAL;
  frame.bloom.intensity = 0.02;
  frame.update();
  app.on('update', (dt) => box.rotate(0, 30 * dt, 0));
  const nextFrame = () => new Promise((r) => app.once('frameend', r));
  for (let i = 0; i < 30; i++) await nextFrame(); // warm-up: shaders built, caches filled
  const frames = [], cpu = [], gpu = [];
  let last = performance.now();
  const until = last + o.seconds * 1000;
  while (performance.now() < until) {
    await nextFrame();
    const now = performance.now(); frames.push(now - last); last = now;
    const f = app.stats.frame; cpu.push(f.updateTime + f.renderTime);
    const g = device.gpuProfiler ? device.gpuProfiler.frameTime : undefined;
    if (g !== undefined && g > 0) gpu.push(g);
  }
  const avg = (xs) => xs.length ? Math.round(100 * xs.reduce((a, b) => a + b, 0) / xs.length) / 100 : null;
  const p95 = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return Math.round(100 * s[Math.min(s.length - 1, Math.floor(0.95 * s.length))]) / 100; };
  const d = device;
  const info = d.gpuAdapter && d.gpuAdapter.info;
  window.__probe.result = {
    engine: pc.version + ' (' + pc.revision + ')',
    asked: asked.join(','), passedListAfter: deviceTypes.join(','), got: device.deviceType,
    renderer: d.unmaskedRenderer || (info ? [info.vendor, info.architecture, info.description].filter(Boolean).join(' ') : 'unknown'),
    hdrFormat: (pc.pixelFormatInfo.get(frame.hdrFormat) || {}).name || String(frame.hdrFormat),
    gpuTimer: gpu.length > 0,
    frames: frames.length, frameMsAvg: avg(frames), frameMsP95: p95(frames), frameMsMax: frames.length ? Math.round(100 * Math.max(...frames)) / 100 : null,
    cpuMsAvg: avg(cpu), gpuMsAvg: avg(gpu), gpuMsP95: p95(gpu), gpuSamples: gpu.length,
    holds: { textures: d.textures.size, targets: d.targets.size, buffers: d.buffers.size, shaders: d.shaders.length, vram: { ...d._vram } }
  };
} catch (err) {
  window.__probe.errors.push('start failed: ' + (err && err.message || err) + (err && err.errors ? ' [' + err.errors.map((e) => e && e.message || e).join('; ') + ']' : ''));
}
window.__probe.done = true;
</script></body></html>`;

function parseArgs(argv) {
    const o = { browsers: 'chromium,webkit', devices: 'webgpu,webgl2', seconds: '2', size: '640x360' };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--no-fallback') { o.noFallback = true; continue; }
        if (a === '--uncapped') { o.uncapped = true; continue; }
        if (!a.startsWith('--') || argv[i + 1] === undefined) throw new Error(`bad argument ${a}`);
        o[a.slice(2)] = argv[++i];
    }
    if (!o.engine) throw new Error('--engine DIR is needed (the playcanvas package folder)');
    return o;
}

export async function engineProbe(o) {
    const build = path.join(path.resolve(o.engine), 'build');
    if (!fs.existsSync(path.join(build, 'playcanvas.mjs'))) throw new Error(`no build/playcanvas.mjs in ${o.engine}`);
    const { pw, version } = loadPlaywright(o.playwright);
    const [w, h] = o.size.split('x').map(Number);
    const cases = [];
    for (const b of o.browsers.split(',')) for (const dev of o.devices.split(',')) cases.push({ browser: b, ask: dev, hide: null, want: dev });
    if (!o.noFallback) {
        cases.push({ browser: 'chromium', ask: 'webgpu', hide: 'gpu', want: 'webgl2' });
        cases.push({ browser: 'chromium', ask: 'webgpu', hide: 'adapter', want: 'webgl2' });
    }
    const results = [];
    for (const browserName of [...new Set(cases.map((c) => c.browser))]) {
        // --uncapped (Chromium only): frames as fast as the chip can, so GPU ms mean something (held at 60, the chip
        // slows its own clock and the timings drift; Riverheart's iPad study threw its capped run away).
        const launch = browserName === 'chromium' ? { headless: true, channel: 'chromium', args: o.uncapped ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [] } : { headless: true };
        const browser = await pw[browserName].launch(launch);
        try {
            for (const c of cases.filter((x) => x.browser === browserName)) {
                // A fresh context per case: a canvas that once had a WebGPU context can't give a WebGL2 one, and
                // WebKit's memory showed one shared graphics process muddling both paths (Riverheart's iPad study).
                const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
                const opts = { ask: c.ask, hide: c.hide, seconds: Number(o.seconds) };
                await context.route(`${ORIGIN}/**`, async (route) => {
                    const url = new URL(route.request().url());
                    if (url.pathname === '/run.html') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE(opts) });
                    if (url.pathname.startsWith('/engine/')) {
                        const file = path.normalize(path.join(build, decodeURIComponent(url.pathname.slice('/engine/'.length))));
                        if (file.startsWith(build + path.sep) && fs.existsSync(file)) return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fs.readFileSync(file) });
                    }
                    return route.fulfill({ status: 404, body: 'not found' });
                });
                const page = await context.newPage();
                const pageErrors = [];
                page.on('pageerror', (e) => pageErrors.push(String(e.message)));
                const t0 = Date.now();
                await page.goto(`${ORIGIN}/run.html`);
                await page.waitForFunction('window.__probe && window.__probe.done === true', undefined, { timeout: 120_000, polling: 100 });
                const probe = await page.evaluate(() => window.__probe);
                let shot = null;
                if (o.out) {
                    fs.mkdirSync(o.out, { recursive: true });
                    shot = path.join(o.out, `${browserName}-${c.ask}${c.hide ? `-no-${c.hide}` : ''}.png`);
                    await page.screenshot({ path: shot });
                }
                await context.close();
                const r = probe.result ?? null;
                const errors = [...probe.errors, ...pageErrors];
                const ok = !!r && r.got === c.want && errors.length === 0;
                results.push({ browser: `${browserName} ${browser.version()}`, ask: c.ask, hide: c.hide, want: c.want, ok, seconds: Math.round((Date.now() - t0) / 100) / 10, ...r, errors, engineLogs: probe.logs.slice(0, 5), shot });
            }
        } finally {
            await browser.close();
        }
    }
    return { tool: 'playcanvas-web engine-probe', playwright: version, when: new Date().toISOString(), size: o.size, results, ok: results.every((r) => r.ok) };
}

const runByItself = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (runByItself) {
    let o;
    try {
        o = parseArgs(process.argv.slice(2));
    } catch (err) {
        console.error(`engine-probe: ${err.message}`);
        process.exit(2);
    }
    engineProbe(o).then((r) => {
        for (const x of r.results) {
            const what = x.hide ? `ask ${x.ask} with no ${x.hide === 'gpu' ? 'navigator.gpu' : 'adapter'}` : `ask ${x.ask}`;
            console.log(`${x.ok ? 'ok  ' : 'FAIL'} ${x.browser}: ${what} -> got ${x.got ?? 'nothing'} (list after the call: ${x.passedListAfter ?? '?'}); ${x.renderer ?? ''}; ` +
                `HDR ${x.hdrFormat ?? '?'}; frame ${x.frameMsAvg} ms avg (max ${x.frameMsMax}), CPU ${x.cpuMsAvg} ms, GPU ${x.gpuTimer ? `${x.gpuMsAvg} ms (p95 ${x.gpuMsP95})` : 'no timer'}; ` +
                `holds ${x.holds ? `${x.holds.textures} textures, ${x.holds.targets} targets, ${x.holds.buffers} buffers, ${x.holds.shaders} shaders, vram tex ${x.holds.vram.tex} vb ${x.holds.vram.vb} ib ${x.holds.vram.ib}` : '?'}` +
                `${x.errors.length ? `; errors: ${x.errors[0]}` : ''}${x.hide && x.engineLogs.length ? `; engine said: ${x.engineLogs[0].slice(0, 120)}` : ''}`);
        }
        if (o.out) {
            fs.writeFileSync(path.join(o.out, 'results.json'), `${JSON.stringify(r, null, 1)}\n`);
            console.log(`wrote ${path.join(o.out, 'results.json')}`);
        }
        console.log(r.ok ? 'engine-probe: every pair drew on the path asked' : 'engine-probe: FAILED');
        process.exit(r.ok ? 0 : 1);
    }, (err) => {
        console.error(`engine-probe: couldn't run: ${String(err.message).split('\n')[0]}`);
        process.exit(2);
    });
}
