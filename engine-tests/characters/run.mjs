#!/usr/bin/env node
// Engine proof 1, characters: the runner. Serves the proof page, the engine's own ES build and the
// library copies to Playwright's Chromium through context.route (no server, no port), launches it with
// channel 'chromium' so WebGPU has a real adapter, refuses every request to another address, and runs
// the parts the page offers. Results go to out/<part>.json; films to out/films/.
//
//   node engine-tests/characters/run.mjs PART [ARGS_JSON] [--browser chromium|webkit] [--out DIR]
//   node engine-tests/characters/run.mjs film NAME [--out DIR]
//
// PATH needs Node 22: PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { chromium, webkit } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const ORIGIN = 'http://localhost';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png' };

function parseArgs(argv) {
    const o = { browser: 'chromium', out: path.join(HERE, 'out'), positional: [] };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a.startsWith('--')) { o[a.slice(2)] = argv[++i]; continue; }
        o.positional.push(a);
    }
    return o;
}

function engineDir() {
    const dir = path.join(REPO, 'node_modules', 'playcanvas', 'build');
    if (!fs.existsSync(path.join(dir, 'playcanvas.mjs'))) throw new Error(`no ${dir}/playcanvas.mjs: install playcanvas 2.24.0 at the repo root`);
    const v = JSON.parse(fs.readFileSync(path.join(REPO, 'node_modules', 'playcanvas', 'package.json'), 'utf8')).version;
    if (!v.startsWith('2.24.')) throw new Error(`PlayCanvas ${v} is installed; the proof is for 2.24.x`);
    return { dir, version: v };
}

function fileFor(urlPath, engine) {
    const safe = (root, rel) => {
        const f = path.normalize(path.join(root, decodeURIComponent(rel)));
        if (!f.startsWith(root + path.sep)) return null;
        return f;
    };
    if (urlPath.startsWith('/page/')) return safe(path.join(HERE, 'page'), urlPath.slice(6));
    if (urlPath.startsWith('/engine/')) return safe(engine.dir, urlPath.slice(8));
    // the feet-fixed test builds of 2026-11-05 (not game files), for one comparison run only, read where they are
    if (urlPath.startsWith('/compare/feetfix/')) return safe(path.join(process.env.HOME, 'ai-runs', 'feet', 'fix-6', 'kit', 'out'), urlPath.slice(17));
    if (urlPath.startsWith('/models/')) return safe(path.join(HERE, 'library'), urlPath.slice(8));
    return null;
}

export async function openProof({ browser: browserName = 'chromium', width = 1920, height = 1080, extraArgs = [] } = {}) {
    const engine = engineDir();
    const launch = browserName === 'chromium'
        ? { headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', ...extraArgs] }
        : { headless: true };
    const browser = await (browserName === 'webkit' ? webkit : chromium).launch(launch);
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const outside = [];
    const missing = [];
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== ORIGIN) { outside.push(url.href); return route.abort(); }
        const f = fileFor(url.pathname, engine);
        if (!f || !fs.existsSync(f)) { missing.push(url.pathname); return route.fulfill({ status: 404, body: 'not found' }); }
        return route.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f), headers: { 'cache-control': 'no-store', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' } });
    });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)); });
    page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e.message).slice(0, 400)));
    await page.goto(`${ORIGIN}/page/index.html`);
    await page.waitForFunction(() => window.__proof && (window.__proof.ready || window.__proof.failed), null, { timeout: 180000 });
    const state = await page.evaluate(() => ({ ready: window.__proof.ready, failed: !!window.__proof.failed, errors: window.__proof.errors, device: window.__proof.device }));
    return { browser, context, page, engine, outside, missing, consoleErrors, state };
}

export async function runPart(page, part, args = {}) {
    return page.evaluate(async ([p, a]) => window.__proof.run(p, a), [part, args]);
}

async function main() {
    const o = parseArgs(process.argv.slice(2));
    const [part, argJson] = o.positional;
    if (!part) throw new Error('name a part');
    fs.mkdirSync(o.out, { recursive: true });
    const t0 = Date.now();
    const s = await openProof({ browser: o.browser });
    let result;
    try {
        if (!s.state.ready) {
            result = { part, ok: false, error: 'page did not start', state: s.state };
        } else if (part === 'p1_gpu') {
            result = await gpuSilhouettes(s, o);
        } else if (part === 'film') {
            const { makeFilm } = await import('./film.mjs');
            result = await makeFilm(s, argJson, o);
        } else {
            const args = argJson ? JSON.parse(argJson) : {};
            result = await runPart(s.page, part, args);
        }
        const after = await s.page.evaluate(() => ({ errors: window.__proof.errors, warnings: window.__proof.warnings.slice(0, 20), device: window.__proof.device }));
        result = { part, browser: o.browser, engine: s.engine.version, loadavg: loadavg(), seconds: Math.round((Date.now() - t0) / 1000), device: after.device, pageErrors: after.errors, consoleErrors: s.consoleErrors, requestsOutside: s.outside, missing: s.missing, result };
    } finally {
        await s.browser.close();
    }
    const name = part === 'film' ? `film-${o.positional[1]}` : part + (o.tag ? '-' + o.tag : '') + (o.browser !== 'chromium' ? '-' + o.browser : '');
    fs.writeFileSync(path.join(o.out, name + '.json'), JSON.stringify(result, null, 1));
    console.log(JSON.stringify(summary(result), null, 1).slice(0, 6000));
    const bad = result.pageErrors?.length || result.requestsOutside?.length || result.device?.isWebGPU !== true && o.browser === 'chromium';
    process.exitCode = bad ? 1 : 0;
}

async function gpuSilhouettes(s, o) {
    const out = { poses: [] };
    const dir = path.join(o.out, 'p1-gpu');
    fs.mkdirSync(dir, { recursive: true });
    for (const id of ['skywright', 'rafi']) {
        for (let index = 0; index < 6; index++) {
            const pose = await runPart(s.page, 'p1_gpu_pose', { id, index });
            for (let k = 0; k < 4; k++) await s.page.evaluate(() => window.__proof.frame());
            const png = await s.page.screenshot({ type: 'png' });
            const file = path.join(dir, `${id}-${pose.clip}-f${pose.frame}.png`);
            fs.writeFileSync(file, png);
            const iou = await runPart(s.page, 'p1_iou', { png: png.toString('base64') });
            out.poses.push({ id, ...pose, ...iou, picture: path.relative(HERE, file) });
        }
    }
    await runPart(s.page, 'p1_gpu_done', {});
    out.worstIou = Math.min(...out.poses.map((p) => p.iou));
    out.pass = out.worstIou >= 0.995 && out.poses.every((p) => p.both > 50000);
    return out;
}

function loadavg() {
    const r = spawnSync('sysctl', ['-n', 'vm.loadavg'], { encoding: 'utf8' });
    return (r.stdout || '').trim();
}

function summary(r) {
    const copy = JSON.parse(JSON.stringify(r));
    const trim = (x, depth = 0) => {
        if (Array.isArray(x)) return x.length > 12 ? [...x.slice(0, 12).map((y) => trim(y, depth + 1)), `... ${x.length - 12} more`] : x.map((y) => trim(y, depth + 1));
        if (x && typeof x === 'object') { for (const k of Object.keys(x)) x[k] = trim(x[k], depth + 1); }
        return x;
    };
    return trim(copy);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((e) => { console.error(e); process.exitCode = 2; });
}
