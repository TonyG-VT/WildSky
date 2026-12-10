#!/usr/bin/env node
// Gearlings engine test: the runner. Serves the test page, the engine's own ES build, the decoders, the game
// clock and the Gearling's files to Playwright's Chromium through context.route (no server, no port), launches
// it with channel 'chromium' so WebGPU has a real adapter, refuses every request to another address, and runs
// the parts the page offers. Any Gearling works by its folder: models/<slug>/ holds <slug>.plain.glb,
// <slug>.glb (meshopt, quantized, KTX2), <slug>.lite.glb, rig-map.json and reference.png.
//
//   node engine-tests/gearlings/run.mjs PART --model SLUG [--copy plain|web|lite] [ARGS_JSON] [--out DIR]
//   node engine-tests/gearlings/run.mjs film NAME --model SLUG [--copy plain|web|lite] [--out DIR]
//
// Parts: load, checks, pose, sheet, size, cost, light, film (turntable, moves, fold, face, clasp).
// Results go to out/<slug>/<part>.json (the copy's name is added when it isn't the web copy), pictures and
// films beside them. Exit 1 on a page error, a request to another address, or a device that isn't WebGPU;
// exit 2 when the run itself couldn't start.
// PATH needs Node 22: PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';
import { chromium } from '@playwright/test';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '..', '..');
const ORIGIN = 'http://localhost';
const SKILLS = path.join(process.env.HOME, '.claude', 'skills');
const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.ts': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.json': 'application/json',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.hdr': 'application/octet-stream', '.ktx2': 'image/ktx2'
};
export const COPIES = { plain: (s) => `${s}.plain.glb`, web: (s) => `${s}.glb`, lite: (s) => `${s}.lite.glb` };
const FLAGS = new Set(['uncapped', 'quick', 'studio', 'gl']);
const UNCAPPED = ['--disable-gpu-vsync', '--disable-frame-rate-limit'];

export function parseArgs(argv) {
    const o = { model: 'standin', copy: 'web', positional: [] };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a.startsWith('--')) {
            const k = a.slice(2);
            if (FLAGS.has(k)) o[k] = true; else o[k] = argv[++i];
            continue;
        }
        o.positional.push(a);
    }
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(o.model)) throw new Error(`--model ${o.model}: a model folder's name (lowercase letters, digits, . _ -)`);
    if (!COPIES[o.copy]) throw new Error(`--copy ${o.copy}: plain, web or lite`);
    o.out = o.out ? path.resolve(o.out) : path.join(HERE, 'out', o.model);
    return o;
}

export function modelInfo(slug, copy = 'web', directory) {
    const dir = directory ? path.resolve(directory) : path.join(HERE, 'models', slug);
    const rigFile = path.join(dir, 'rig-map.json');
    if (!fs.existsSync(rigFile)) throw new Error(`no ${rigFile}: put the Gearling's files in models/${slug}/`);
    const rig = JSON.parse(fs.readFileSync(rigFile, 'utf8'));
    if (rig.schema !== 'aetherwild-gearling-rig/1') throw new Error(`${rigFile}: schema ${rig.schema}, expected aetherwild-gearling-rig/1`);
    const file = path.join(dir, COPIES[copy](slug));
    if (!fs.existsSync(file)) throw new Error(`no ${file} (the ${copy} copy)`);
    const ref = path.join(dir, (rig.look && rig.look.reference) || 'reference.png');
    return { slug, copy, dir, rig, file, bytes: fs.statSync(file).size, reference: fs.existsSync(ref) ? ref : null };
}

function engineDir() {
    const dir = path.join(REPO, 'node_modules', 'playcanvas', 'build');
    if (!fs.existsSync(path.join(dir, 'playcanvas.mjs'))) throw new Error(`no ${dir}/playcanvas.mjs: run npm ci at the repo root`);
    const v = JSON.parse(fs.readFileSync(path.join(REPO, 'node_modules', 'playcanvas', 'package.json'), 'utf8')).version;
    if (!v.startsWith('2.24.')) throw new Error(`PlayCanvas ${v} is installed; this test is for 2.24.x`);
    return { dir, version: v };
}

function safe(root, rel) {
    const f = path.normalize(path.join(root, decodeURIComponent(rel)));
    return f.startsWith(root + path.sep) ? f : null;
}

function fileFor(urlPath, engine, slug, modelDir) {
    const routes = [
        ...(modelDir ? [[`/models/${slug}/`, path.resolve(modelDir)]] : []),
        ['/page/', path.join(HERE, 'page')],
        ['/engine/', engine.dir],
        ['/models/', path.join(HERE, 'models')],
        ['/library/', path.join(HERE, 'library')],
        ['/clock/', path.join(HERE, 'library', 'rh-game-clock')],
        ['/vendor/basis/', path.join(REPO, 'public', 'vendor', 'basis')],
        ['/meshopt/', path.join(REPO, 'node_modules', 'meshoptimizer')]
    ];
    for (const [prefix, root] of routes) if (urlPath.startsWith(prefix)) return safe(root, urlPath.slice(prefix.length));
    return null;
}

// The game clock is TypeScript; Node's own type stripping turns it into JavaScript as it is served.
const stripped = new Map();
function body(f) {
    if (path.extname(f) !== '.ts') return fs.readFileSync(f);
    if (!stripped.has(f)) {
        const keep = process.emitWarning;
        process.emitWarning = (w, ...a) => { if (!String(w).includes('stripTypeScriptTypes')) keep.call(process, w, ...a); };
        try { stripped.set(f, stripTypeScriptTypes(fs.readFileSync(f, 'utf8'), { mode: 'strip' })); } finally { process.emitWarning = keep; }
    }
    return stripped.get(f);
}

export async function openPage({ model = 'standin', copy = 'web', width = 1920, height = 1080, extraArgs = [], studio = false, modelDir, gl = false } = {}) {
    const engine = engineDir();
    const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', ...extraArgs] });
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const outside = [];
    const missing = [];
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== ORIGIN) { outside.push(url.href); return route.abort(); }
        const f = fileFor(url.pathname, engine, model, modelDir);
        if (!f || !fs.existsSync(f) || !fs.statSync(f).isFile()) { missing.push(url.pathname); return route.fulfill({ status: 404, body: 'not found' }); }
        return route.fulfill({
            status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: body(f),
            headers: { 'cache-control': 'no-store', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' }
        });
    });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)); });
    page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e.message).slice(0, 400)));
    await page.goto(`${ORIGIN}/page/index.html?model=${encodeURIComponent(model)}&copy=${copy}&studio=${studio ? 1 : 0}${gl ? '&device=webgl2' : ''}`);
    await page.waitForFunction(() => window.__gt && (window.__gt.ready || window.__gt.failed), null, { timeout: 240000 });
    const state = await page.evaluate(() => ({ ready: window.__gt.ready, failed: !!window.__gt.failed, errors: window.__gt.errors, device: window.__gt.device }));
    return { browser, context, page, engine, outside, missing, consoleErrors, state, model, copy };
}

export const runPart = (page, part, args = {}) => page.evaluate(async ([p, a]) => window.__gt.run(p, a), [part, args]);
export const frames = async (page, n = 2) => { for (let i = 0; i < n; i++) await page.evaluate(() => window.__gt.frame()); };

export function loadavg() {
    const r = spawnSync('sysctl', ['-n', 'vm.loadavg'], { encoding: 'utf8' });
    return (r.stdout || '').trim();
}

const rel = (f) => path.relative(HERE, f);
const tidy = (x) => String(x).replace(/[^a-z0-9.]+/gi, '-').replace(/^-|-$/g, '');

/** A picture of the page as it is now: a few engine frames first, so it shows the pose just set. */
async function shoot(s, file, n = 3) {
    await frames(s.page, n);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, await s.page.screenshot({ type: 'png' }));
    return rel(file);
}

async function pose(s, o, args) {
    const r = await runPart(s.page, 'pose', args);
    const file = path.join(o.out, 'pose', args.name ? `${tidy(args.name)}.png` : `${tidy(r.clip || 'rest')}-${r.t.toFixed(2)}s-${r.camera}${args.fold !== undefined ? '-fold' + args.fold : ''}.png`);
    return { ...r, picture: await shoot(s, file) };
}

async function sheet(s, o, args) {
    const plan = await runPart(s.page, 'sheet', args);
    const dir = path.join(o.out, 'sheet', `${tidy(plan.clip)}-${plan.camera}`);
    fs.rmSync(dir, { recursive: true, force: true });
    const shots = [];
    for (const [k, t] of plan.times.entries()) {
        const r = await runPart(s.page, 'pose', { clip: plan.clip, t, camera: plan.camera, still: true });
        shots.push(await shoot(s, path.join(dir, `${String(k + 1).padStart(2, '0')}-${tidy(plan.clip)}--t-${t.toFixed(2)}s.png`)));
        if (k === 0) plan.first = r;
    }
    const cs = spawnSync(process.execPath, [path.join(SKILLS, 'build-checks', 'scripts', 'contact_sheet.mjs'), dir, '--out', path.join(dir, 'sheets'), '--cols', '4', '--rows', '0', '--title', `${o.model} ${plan.clip} (${plan.camera} camera, ${o.copy} copy)`, '--playwright', REPO], { encoding: 'utf8' });
    const made = fs.existsSync(path.join(dir, 'sheets')) ? fs.readdirSync(path.join(dir, 'sheets')).map((f) => rel(path.join(dir, 'sheets', f))) : [];
    return { ...plan, pictures: shots, sheets: made, contactSheetExit: cs.status, contactSheetSays: (cs.stderr || '').trim().slice(0, 600) };
}

async function size(s, o, info) {
    const out = { pictures: [] };
    for (const state of ['working', 'block']) {
        for (const view of ['front', 'side']) {
            const r = await runPart(s.page, 'size', { state, view });
            out[state] = r.box;
            out.pictures.push(await shoot(s, path.join(o.out, 'size', `${state}-${view}.png`)));
            out.rafi = r.rafi;
        }
    }
    const spec = path.join(info.dir, `${info.slug}.size.json`);
    if (fs.existsSync(spec)) {
        const args = [path.join(SKILLS, 'prop-modeling', 'scripts', 'pc_size_check.mjs'), '--glb', info.file, '--spec', spec,
            '--engine', path.join(REPO, 'node_modules', 'playcanvas'), '--playwright', REPO, '--out', path.join(o.out, 'size', 'pc_size_check'),
            '--device', 'webgpu', '--name', info.slug];
        if (info.copy !== 'plain') args.push('--meshopt', path.join(REPO, 'node_modules', 'meshoptimizer', 'meshopt_decoder.mjs'), '--basis', path.join(REPO, 'public', 'vendor', 'basis'));
        const r = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 600000 });
        const json = path.join(o.out, 'size', 'pc_size_check', `${info.slug}.json`);
        out.pcSizeCheck = { exit: r.status, says: ((r.stdout || '') + (r.stderr || '')).trim().split('\n').slice(-8), result: fs.existsSync(json) ? rel(json) : null };
    } else out.pcSizeCheck = { skipped: `no ${rel(spec)}` };
    return out;
}

/** The matte-sphere check from the sky's README: the light and tone mapping against values worked out from the map. */
async function light(s, o) {
    const r = await runPart(s.page, 'light', {});
    const file = path.join(o.out, 'light', 'matte-sphere.png');
    const picture = await shoot(s, file, 4);
    const { decodePng } = await import(path.join(SKILLS, 'prop-modeling', 'scripts', 'lib', 'png.mjs'));
    const img = decodePng(fs.readFileSync(file));
    const ch = img.channels || 4;
    const read = (x, y) => {
        const acc = [0, 0, 0];
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
            const i = ((y + dy) * img.width + (x + dx)) * ch;
            for (let c = 0; c < 3; c++) acc[c] += img.data[i + c];
        }
        return acc.map((v) => Math.round(v / 25));
    };
    const points = r.points.map((p) => {
        const got = read(Math.round(p.px), Math.round(p.py));
        const off = Math.max(...got.map((v, i) => Math.abs(v - p.expected[i])));
        return { ...p, got, off, pass: off <= 3 };
    });
    await runPart(s.page, 'light', { done: true });
    return { picture, points, worstOff: Math.max(...points.map((p) => p.off)), pass: points.every((p) => p.pass), note: r.note };
}

/** Cost: a fresh uncapped browser per screen size and copy; three readings of each, the quickest kept. */
async function cost(o) {
    const sizes = o.quick ? [[1920, 1080]] : [[1920, 1080], [1280, 720]];
    const copies = o.quick ? [o.copy] : ['web', 'lite'];
    const runs = [];
    const seconds = Number(o.seconds || 4);
    const one = async (width, height, copy, counts) => {
        const s = await openPage({ model: o.model, copy, width, height, modelDir: o['model-dir'], extraArgs: UNCAPPED });
        try {
            if (!s.state.ready) throw new Error('page did not start: ' + JSON.stringify(s.state.errors));
            for (const count of counts) {
                const readings = [];
                for (let k = 0; k < 3; k++) {
                    const la = loadavg();
                    const r = await runPart(s.page, 'cost', { count, seconds });
                    readings.push({ ...r, loadavg: la });
                }
                readings.sort((a, b) => a.frameMsP50 - b.frameMsP50);
                runs.push({ copy, size: `${width}x${height}`, count, kept: readings[0], others: readings.slice(1).map((r) => ({ frameMsP50: r.frameMsP50, gpuMsP50: r.gpuMsP50, cpuMsP50: r.cpuMsP50, loadavg: r.loadavg })) });
            }
            return { errors: await s.page.evaluate(() => window.__gt.errors), outside: s.outside, consoleErrors: s.consoleErrors };
        } finally { await s.browser.close(); }
    };
    const health = [];
    for (const [w, h] of sizes) for (const copy of copies) health.push(await one(w, h, copy, [1, 10]));
    // a 2020 iPad (A12): priced on this Mac at its screen's pixels, uncapped, then scaled by the published ratios
    health.push(await one(2160, 1620, o.copy, [1, 10]));
    const ipad = runs.filter((r) => r.size === '2160x1620').map((r) => {
        const g = r.kept.gpuMsP50, c = r.kept.cpuMsP50;
        const est = (x, f) => (x > 0 ? Math.round(x * f * 10) / 10 : null);
        return {
            label: '[estimate]', copy: r.copy, count: r.count, macGpuMsP50: g, macCpuMsP50: c, loadavg: r.kept.loadavg,
            gpuMs: est(g, 30), gpuMsRange: [est(g, 25), est(g, 40)], gpuMsAfterHeat: est(g, 30 / 0.83),
            cpuMs: est(c, 3.3), cpuMsAfterHeat: est(c, 3.3 / 0.83),
            how: 'Mac GPU ms at 2160x1620 uncapped x 30 (range 25 to 40), CPU ms x 3.3, about 83% of peak after heat [reported]: playcanvas-web references/older-device-estimates.md step 3'
        };
    });
    return {
        runs, ipad, uncappedArgs: UNCAPPED,
        pageErrors: health.flatMap((x) => x.errors), requestsOutside: health.flatMap((x) => x.outside), consoleErrors: health.flatMap((x) => x.consoleErrors)
    };
}

function summary(r) {
    const copy = JSON.parse(JSON.stringify(r));
    const trim = (x) => {
        if (Array.isArray(x)) return x.length > 12 ? [...x.slice(0, 12).map(trim), `... ${x.length - 12} more`] : x.map(trim);
        if (x && typeof x === 'object') for (const k of Object.keys(x)) x[k] = trim(x[k]);
        return x;
    };
    return trim(copy);
}

async function main() {
    const o = parseArgs(process.argv.slice(2));
    const [part, arg] = o.positional;
    if (!part) throw new Error('name a part: load, checks, pose, sheet, size, cost, light or film NAME');
    const info = modelInfo(o.model, o.copy, o['model-dir']);
    fs.mkdirSync(o.out, { recursive: true });
    const t0 = performance.now();
    let result, device, pageErrors = [], consoleErrors = [], requestsOutside = [], missing = [], warnings = [];
    if (part === 'cost') {
        result = await cost(o);
        pageErrors = result.pageErrors; requestsOutside = result.requestsOutside; consoleErrors = result.consoleErrors;
        device = { isWebGPU: true, note: 'each launch fails on its own if it is not WebGPU' };
    } else {
        const size0 = (o.size || '1920x1080').split('x').map(Number);
        const s = await openPage({ model: o.model, copy: o.copy, width: size0[0], height: size0[1], studio: o.studio, modelDir: o['model-dir'], gl: !!o.gl, extraArgs: o.uncapped ? UNCAPPED : [] });
        try {
            if (!s.state.ready) result = { part, ok: false, error: 'page did not start', state: s.state };
            else if (part === 'film') { const { makeFilm } = await import('./film.mjs'); result = await makeFilm(s, arg, o, info); }
            else {
                const args = arg ? JSON.parse(arg) : {};
                if (part === 'pose') result = await pose(s, o, args);
                else if (part === 'sheet') result = await sheet(s, o, args);
                else if (part === 'size') result = await size(s, o, info);
                else if (part === 'light') result = await light(s, o);
                else result = await runPart(s.page, part, args);
                if (part === 'checks') { const { wetEyes } = await import('./wet-check.mjs'); result = await wetEyes(s, o, args, result); }
            }
            const after = await s.page.evaluate(() => ({ errors: window.__gt.errors, warnings: window.__gt.warnings.slice(0, 30), device: window.__gt.device }));
            device = after.device; pageErrors = after.errors; warnings = after.warnings;
            consoleErrors = s.consoleErrors; requestsOutside = s.outside; missing = s.missing;
        } finally {
            await s.browser.close();
        }
    }
    const out = {
        part, model: o.model, copy: o.copy, file: rel(info.file), fileBytes: info.bytes, engine: engineDir().version, loadavg: loadavg(),
        seconds: Math.round((performance.now() - t0) / 1000), studio: !!o.studio && part !== 'cost', device, pageErrors, consoleErrors, consoleWarnings: warnings, requestsOutside, missing, result
    };
    const name = (part === 'film' ? `film-${arg}` : part) + (o.copy !== 'web' ? '-' + o.copy : '') + (o.tag ? '-' + o.tag : '');
    fs.writeFileSync(path.join(o.out, name + '.json'), JSON.stringify(out, null, 1));
    console.log(JSON.stringify(summary(out), null, 1).slice(0, 8000));
    console.log(`written: ${rel(path.join(o.out, name + '.json'))}`);
    // --gl asks for the WebGL2 fallback on purpose (a second-language shader proof): there the device must be WebGL2
    const want = o.gl ? 'webgl2' : 'webgpu';
    const bad = pageErrors.length || requestsOutside.length || (o.gl ? device?.isWebGPU === true : device?.isWebGPU !== true) || device?.deviceType && device.deviceType !== want;
    process.exitCode = bad ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((e) => { console.error(e); process.exitCode = 2; });
}
