#!/usr/bin/env node
// Tassel's engine test: the runner. It bundles the test page (page/main.ts, with the runtime from src/actors/tassel)
// with esbuild, serves it, the engine's own ES build (through an import map, at /engine/), Tassel's GLB and the day
// sky to Playwright's Chromium through context.route (no server, no port; every request to another address is refused
// and fails the run), launches Chromium with channel 'chromium' so WebGPU has a real adapter (playcanvas-web,
// pitfall 2), fails unless the engine drew on WebGPU, runs the engine checks (the dotted names, the anim binder, the
// tail's culling box) and each scenario frame by frame on the game clock, writes what it measured as JSON, and with
// films pipes every frame (1920x1080) into ffmpeg, then runs the build-checks shake check and makes a contact sheet.
//
//   node engine-tests/standins/tassel/run.mjs [--glb PATH] [--sky PATH] [--out DIR]
//        [--film stream,point,eyes,help,point-behind | --film all] [--measure stream,...] [--no-checks] [--fps 60] [--plan]
//
//   --glb      Tassel's GLB (default: the library copy, engine-tests/standins/library/aw-tassel/tassel.glb)
//   --sky      the day sky HDR (default: the library copy of aw-env-sky, day-sky.hdr)
//   --out      where numbers/ and films/ go (default: ~/ai-runs/aetherwild-demo/run/faces-and-feet/tassel)
//   --film     scenarios to film and measure, as OUT/films/tassel-NAME.mp4 (all: the four)
//   --measure  scenarios to measure without a film
//   --plan     print what it would do and stop (no browser)
//   --no-wait  start at once instead of waiting for the load to drop under 8 (the load is still recorded)
//
// Exit 0 when the page drew on WebGPU, asked nothing of another site, logged no error and every film passed the
// shake check; 1 otherwise; 2 on a bad call. Node 22 from fnm: PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH".
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STANDINS = path.resolve(HERE, '..');
const ROOT = path.resolve(HERE, '../../..');
const require = createRequire(path.join(ROOT, 'package.json'));
const ORIGIN = 'http://localhost';
const FFMPEG = '/opt/homebrew/bin/ffmpeg';
const SHAKE = '/Users/tony.guillaro/.claude/skills/build-checks/scripts/shake.py';
const SHAKE_PY = '/Users/tony.guillaro/.local/opt/coacd-1.0.14/bin/python';
const SCENARIOS = ['stream', 'point', 'eyes', 'help'];
// extra scenarios, filmed only when named: the points seen from behind and above
const EXTRA = ['point-behind'];

export function parseArgs(argv) {
    const o = {
        glb: path.join(STANDINS, 'library', 'aw-tassel', 'tassel.glb'),
        sky: path.join(STANDINS, 'library', 'aw-env-sky', 'day-sky.hdr'),
        out: '/Users/tony.guillaro/ai-runs/aetherwild-demo/run/faces-and-feet/tassel',
        film: [], measure: [], stills: [], stillsEvery: 2, reference: false, checks: true, fps: 60, plan: false, wait: true
    };
    const list = (v) => (v === 'all' ? SCENARIOS.slice() : v.split(',').filter(Boolean));
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        const val = () => {
            const v = argv[++i];
            if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value`);
            return v;
        };
        if (a === '--glb') o.glb = path.resolve(val());
        else if (a === '--sky') o.sky = path.resolve(val());
        else if (a === '--out') o.out = path.resolve(val());
        else if (a === '--film') o.film = list(val());
        else if (a === '--measure') o.measure = list(val());
        else if (a === '--stills') o.stills = list(val());
        else if (a === '--stills-every') o.stillsEvery = Number(val());
        else if (a === '--no-checks') o.checks = false;
        else if (a === '--reference') o.reference = true;
        else if (a === '--no-wait') o.wait = false;
        else if (a === '--fps') o.fps = Number(val());
        else if (a === '--plan') o.plan = true;
        else throw new Error(`what is ${a}?`);
    }
    for (const n of [...o.film, ...o.measure, ...o.stills]) if (!SCENARIOS.includes(n) && !EXTRA.includes(n)) throw new Error(`no scenario ${n} (${[...SCENARIOS, ...EXTRA].join(', ')})`);
    if (!(o.fps >= 24 && o.fps <= 120)) throw new Error('--fps must be 24 to 120');
    o.measure = o.measure.filter((n) => !o.film.includes(n));
    o.stills = o.stills.filter((n) => !o.film.includes(n) && !o.measure.includes(n));
    return o;
}

export function plan(o) {
    return {
        glb: o.glb, sky: o.sky, out: o.out, fps: o.fps, checks: o.checks,
        films: [...o.film.map((n) => path.join(o.out, 'films', `tassel-${n}.mp4`)), ...(o.reference ? [path.join(o.out, 'films', 'tassel-reference-clips.mp4')] : [])],
        measured: [...o.film, ...o.measure, ...o.stills],
        stills: o.stills.map((n) => path.join(o.out, 'stills', `${n}-*.jpg`)),
        numbers: path.join(o.out, 'numbers', 'engine.json'),
        engine: path.join(ROOT, 'node_modules', 'playcanvas', 'build', 'playcanvas.mjs')
    };
}

function loadavg() {
    const r = spawnSync('sysctl', ['-n', 'vm.loadavg'], { encoding: 'utf8' });
    const text = (r.stdout || '').trim();
    return { text, one: Number(text.replace(/[{}]/g, '').trim().split(/\s+/)[0]) };
}

async function waitForLoad(limit = 8, maxS = 7200) {
    const t0 = Date.now();
    for (;;) {
        const l = loadavg();
        if (l.one < limit) return l;
        if ((Date.now() - t0) / 1000 > maxS) throw new Error(`the load stayed at or over ${limit} for ${maxS} s (${l.text})`);
        console.log(`waiting for the load to drop under ${limit}: ${l.text}`);
        await new Promise((r) => setTimeout(r, 15000));
    }
}

function encoder(file, fps) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const ff = spawn(FFMPEG, [
        '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
        '-vf', 'scale=1920:1080:flags=lanczos:in_range=full:out_range=limited,format=yuv420p', '-color_range', 'tv',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-r', String(fps), '-movflags', '+faststart', file
    ], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((resolve, reject) => ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exit ${code}`)))));
    return {
        async write(buf) { if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r)); },
        async end() { ff.stdin.end(); await done; }
    };
}

function shake(film) {
    const r = spawnSync(SHAKE_PY, ['-I', SHAKE, film, '--json'], { encoding: 'utf8' });
    try { return { exit: r.status, ...JSON.parse(r.stdout)[0] }; } catch { return { exit: r.status, error: (r.stderr || r.stdout || '').slice(0, 400) }; }
}

function sheet(film, file, seconds) {
    // one frame every 1.5 s (2 s for the longest), 4 across, each 480x270
    const every = seconds > 22 ? 2 : 1.5;
    const n = Math.ceil(seconds / every);
    const rows = Math.ceil(n / 4);
    const r = spawnSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', film, '-vf', `fps=1/${every},scale=480:270,tile=4x${rows}`, '-frames:v', '1', file]);
    return r.status === 0 ? { file, every, cells: n } : { error: String(r.stderr).slice(0, 300) };
}

async function main() {
    const o = parseArgs(process.argv.slice(2));
    const p = plan(o);
    if (o.plan) { console.log(JSON.stringify(p, null, 1)); return; }
    for (const f of [o.glb, o.sky, p.engine]) if (!fs.existsSync(f)) throw new Error(`missing ${f} (setup.sh copies the library files; npm install --no-save playcanvas@2.24.0 esbuild@0.24.2)`);
    const engine = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', 'playcanvas', 'package.json'), 'utf8')).version;
    if (engine !== '2.24.0') throw new Error(`PlayCanvas ${engine} is installed; this test is for 2.24.0`);
    fs.mkdirSync(path.join(o.out, 'numbers'), { recursive: true });
    // the page, bundled; the engine stays the game's own package, loaded through an import map
    const esbuild = require('esbuild');
    const bundle = path.join(HERE, 'page', 'build', 'main.js');
    await esbuild.build({ entryPoints: [path.join(HERE, 'page', 'main.ts')], bundle: true, format: 'esm', platform: 'browser', target: 'es2022', external: ['playcanvas'], outfile: bundle, logLevel: 'warning' });
    const html = fs.readFileSync(path.join(HERE, 'page', 'index.html'), 'utf8')
        .replace('<script type="module" src="./build/main.js"></script>', '<script type="importmap">{"imports":{"playcanvas":"/engine/playcanvas.mjs"}}</script><script type="module" src="/page/build/main.js"></script>');
    const engineBuild = path.dirname(p.engine);
    const files = { '/models/tassel.glb': [o.glb, 'model/gltf-binary'], '/models/day-sky.hdr': [o.sky, 'application/octet-stream'], '/page/build/main.js': [bundle, 'text/javascript; charset=utf-8'] };

    // the films and measures are frame-stepped on the game clock, so the load changes only how long they take; it is
    // recorded beside every run, and a speed number would need a run under load 8 (--no-wait skips the wait)
    const loadBefore = o.wait ? await waitForLoad() : loadavg();
    const { chromium } = require('playwright');
    const browser = await chromium.launch({ headless: true, channel: 'chromium' });
    const outside = [], missing = [], consoleErrors = [];
    const result = { engine, browser: `chromium ${browser.version()} (channel chromium)`, glb: o.glb, fps: o.fps, loadBefore: loadBefore.text, checks: {}, scenarios: {}, films: {} };
    let failed = false;
    try {
        const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
        await context.route('**/*', async (route) => {
            const url = new URL(route.request().url());
            if (url.origin !== ORIGIN) { outside.push(url.href); return route.abort(); }
            if (url.pathname === '/' || url.pathname === '/index.html') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
            if (files[url.pathname]) return route.fulfill({ contentType: files[url.pathname][1], body: fs.readFileSync(files[url.pathname][0]), headers: { 'cache-control': 'no-store' } });
            if (url.pathname.startsWith('/engine/')) {
                const file = path.join(engineBuild, url.pathname.slice('/engine/'.length));
                if (file.startsWith(engineBuild + path.sep) && fs.existsSync(file)) return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fs.readFileSync(file) });
            }
            missing.push(url.pathname);
            return route.fulfill({ status: 404, body: 'not found' });
        });
        const page = await context.newPage();
        page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)); });
        page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e.message).slice(0, 400)));
        await page.goto(`${ORIGIN}/?fps=${o.fps}`);
        await page.waitForFunction(() => window.__tassel && (window.__tassel.ready || window.__tassel.failed), null, { timeout: 180000 });
        const state = await page.evaluate(() => ({ ready: window.__tassel.ready, failed: window.__tassel.failed, errors: window.__tassel.errors, device: window.__tassel.device }));
        result.device = state.device;
        if (!state.ready) throw new Error(`the page did not start: ${JSON.stringify(state.errors)}`);
        if (!state.device || state.device.isWebGPU !== true) throw new Error(`the engine is not on WebGPU: ${JSON.stringify(state.device)}`);
        if (o.checks) {
            result.checks.names = await page.evaluate(() => window.__tassel.checkNames());
            result.checks.animBinder = await page.evaluate(() => window.__tassel.checkAnimBinder());
            result.checks.cull = await page.evaluate(() => window.__tassel.checkCull());
            await page.screenshot({ path: path.join(o.out, 'numbers', 'cull-check.png') });
            await page.evaluate(() => window.__tassel.checkCullEnd());
        }
        for (const name of [...o.film, ...o.measure, ...o.stills]) {
            const filming = o.film.includes(name);
            const stills = o.stills.includes(name);
            console.log(`${filming ? 'filming' : stills ? 'stills of' : 'measuring'} ${name} (load ${loadavg().text})`);
            if (stills) fs.mkdirSync(path.join(o.out, 'stills'), { recursive: true });
            const stillEvery = Math.max(1, Math.round(o.stillsEvery * o.fps));
            const run = await page.evaluate((n) => window.__tassel.start(n), name);
            const film = filming ? encoder(path.join(o.out, 'films', `tassel-${name}.mp4`), o.fps) : null;
            const t0 = Date.now();
            for (let f = 0; f < run.frames; f++) {
                await page.evaluate(() => window.__tassel.step());
                if (film) await film.write(await page.screenshot({ type: 'jpeg', quality: 92 }));
                if (stills && f % stillEvery === 0) await page.screenshot({ path: path.join(o.out, 'stills', `${name}-${(f / o.fps).toFixed(1).padStart(4, '0')}s.jpg`), type: 'jpeg', quality: 90 });
            }
            const m = await page.evaluate(() => window.__tassel.finish());
            if (film) await film.end();
            m.realSeconds = Math.round((Date.now() - t0) / 100) / 10;
            m.loadAfter = loadavg().text;
            result.scenarios[name] = m;
            if (film) {
                const file = path.join(o.out, 'films', `tassel-${name}.mp4`);
                const sh = shake(file);
                const cs = sheet(file, path.join(o.out, 'films', `tassel-${name}-sheet.jpg`), run.seconds);
                result.films[name] = { file, shake: sh, sheet: cs };
                console.log(`  ${sh.verdict ?? 'shake check failed to run'}: fps ${sh.fps}, jitter ${sh.jitter}, reversals ${sh.reversals_per_s}/s, repeated ${sh.repeated}`);
                if (sh.verdict !== 'PASS') failed = true;
            }
        }
        if (o.reference) {
            console.log(`filming the file's reference clips (load ${loadavg().text})`);
            const run = await page.evaluate(() => window.__tassel.startClips());
            const file = path.join(o.out, 'films', 'tassel-reference-clips.mp4');
            const film = encoder(file, o.fps);
            for (let f = 0; f < run.frames; f++) {
                await page.evaluate(() => window.__tassel.stepClips());
                await film.write(await page.screenshot({ type: 'jpeg', quality: 92 }));
            }
            await page.evaluate(() => window.__tassel.finishClips());
            await film.end();
            const sh = shake(file);
            result.films.reference = { file, shake: sh, sheet: sheet(file, path.join(o.out, 'films', 'tassel-reference-clips-sheet.jpg'), run.seconds) };
            console.log(`  ${sh.verdict}: fps ${sh.fps}, jitter ${sh.jitter}, reversals ${sh.reversals_per_s}/s, repeated ${sh.repeated}`);
            if (sh.verdict !== 'PASS') failed = true;
        }
    } catch (e) {
        result.error = String(e && e.message || e);
        failed = true;
    } finally {
        result.consoleErrors = consoleErrors;
        result.requestsOutside = outside;
        result.missing = missing;
        result.loadAfter = loadavg().text;
        await browser.close();
    }
    const names = [...o.film, ...o.measure, ...o.stills];
    const file = path.join(o.out, 'numbers', names.length === SCENARIOS.length && o.checks ? 'engine.json' : `engine-${names.join('-') || 'checks'}.json`);
    fs.writeFileSync(file, JSON.stringify(result, null, 1));
    console.log(`wrote ${file}`);
    if (outside.length || missing.length || consoleErrors.length) failed = true;
    console.log(failed ? 'FAILED' : 'OK');
    process.exitCode = failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((e) => { console.error(String(e && e.stack || e)); process.exitCode = 2; });
}
