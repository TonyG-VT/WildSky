#!/usr/bin/env node
// A first-visit speed run for a built web game: serve the build (or open a URL you serve), optionally empty
// the Metal shader cache first, open a fresh headless browser with page-probe.mjs installed before the
// page's own code, wait for the game's ready test, record every frame for a while after it, and report:
// time to ready, frames and shaders built behind the loading cover, every frame after ready (slowest, the
// slowest 5%, the ones over a bar you give, and how many shaders each slow frame built), GPU and CPU ms
// when the game gives a cost function, bytes sent before ready (raw, gzip 9, Brotli 11), page errors,
// the game's own errors, and every request that went anywhere but the build's own server.
//
//   node first-visit.mjs (--dir DIR --port PORT | --url URL) --ready EXPR [options]
//     --dir DIR            the built site (index.html inside); served by serve-static.mjs on 127.0.0.1:PORT
//     --url URL            a page you already serve (no bytes report then)
//     --path P             the page and query to open with --dir (default /index.html)
//     --ready EXPR         a JavaScript expression that turns true when the game is ready (required)
//     --errors EXPR        an expression giving the game's own error list (an array), read at the end
//     --then EXPR          an expression run in the page after the recording and awaited; an array it returns
//                          counts as problems (a game's own walk, say: jump to every level and say which didn't land)
//     --cost PATH          a dotted path to a function on window returning { cpuMs, gpuMs } (e.g. __game.frameCost)
//     --seconds S          how long to record after ready (default 5)
//     --timeout S          how long to wait for ready (default 120)
//     --bar-ms N           give a verdict: FAIL when any frame after ready is over N ms (+0.5 ms of timer slack).
//                          There is no default: the bar is the game's (the user's or the approved plan's).
//     --browser B          chromium (default) or webkit
//     --size WxH --dpr N   the window (default 1920x1080, 1)
//     --cpu-throttle N     Chromium only: slow the page's CPU N times (CDP Emulation.setCPUThrottlingRate)
//     --empty-metal-cache  Chromium only: empty Playwright Chromium's Metal shader cache first (metal-cache.mjs),
//                          for a true first visit. It is shared by every Playwright Chromium on this Mac.
//     --block-outside      abort every request to another origin (they are always counted)
//     --uncapped           Chromium only: no 60 fps cap (--disable-gpu-vsync --disable-frame-rate-limit), for GPU ms that
//                          mean something; frame times then show spare capacity, not what a player sees
//     --out DIR            write results.json there
//     --playwright DIR     a folder whose node_modules has playwright (default: this folder, then the cwd)
// Exit codes: 0 done (and PASS with --bar-ms), 1 FAIL or the page didn't get ready, 2 couldn't run.
//
// From Riverheart's speed probe (tools/perf/probe.mjs, perf.mjs and measure.mjs, 2026-11-24, 7 runs to
// 2026-11-26), made general on 2026-11-26 for the playcanvas-web skill: the chapter walk, the bot and the
// Riverheart bar are gone; the ready test, the errors, the cost function and the bar are options.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { pageProbe } from './page-probe.mjs';
import { startServer } from './serve-static.mjs';
import { metalCache } from './metal-cache.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIELDS = ['end', 'dt', 'mark', 'glShader', 'glProgram', 'gpuModule', 'gpuPipeline', 'cpuMs', 'gpuMs'];
const TIMER_SLACK_MS = 0.5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
    const flags = new Set(['empty-metal-cache', 'block-outside', 'uncapped']);
    const o = {};
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (!a.startsWith('--')) throw new Error(`unexpected argument ${a}`);
        const key = a.slice(2);
        if (flags.has(key)) { o[key] = true; continue; }
        const v = argv[i + 1];
        if (v === undefined) throw new Error(`--${key} needs a value`);
        o[key] = v;
        i++;
    }
    return o;
}

export function loadPlaywright(dir) {
    const tries = [dir, HERE, process.cwd()].filter(Boolean);
    for (const base of tries) {
        try {
            const require = createRequire(path.join(path.resolve(base), 'package.json'));
            const pw = require('playwright');
            return { pw, version: require('playwright/package.json').version, from: base };
        } catch { /* try the next */ }
    }
    throw new Error(`no playwright found from ${tries.join(', ')} (give --playwright DIR, a folder whose node_modules has it)`);
}

const round2 = (v) => (v === null || v === undefined ? null : Math.round(v * 100) / 100);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pct = (xs, p) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
export const shadersIn = (f) => f.glShader + f.glProgram + f.gpuModule + f.gpuPipeline;

export function decode(flat, marks) {
    const frames = [];
    for (let i = 0; i + FIELDS.length <= flat.length; i += FIELDS.length) {
        const f = Object.fromEntries(FIELDS.map((k, j) => [k, flat[i + j]]));
        f.start = f.end - f.dt;
        f.markName = f.mark < 0 ? null : marks[f.mark] ?? null;
        frames.push(f);
    }
    return frames;
}

export function stats(frames, barMs = null) {
    const dts = frames.map((f) => f.dt);
    const gpu = frames.map((f) => f.gpuMs).filter((v) => v > 0);
    const cpu = frames.map((f) => f.cpuMs).filter((v) => v >= 0);
    const worst = frames.reduce((w, f) => (!w || f.dt > w.dt ? f : w), null);
    const byKind = { glShader: 0, glProgram: 0, gpuModule: 0, gpuPipeline: 0 };
    for (const f of frames) for (const k of Object.keys(byKind)) byKind[k] += f[k];
    return {
        frames: frames.length,
        avgMs: round2(mean(dts)), p95Ms: round2(pct(dts, 95)), worstMs: worst ? round2(worst.dt) : null,
        shaders: Object.values(byKind).reduce((a, b) => a + b, 0), shadersByKind: byKind,
        framesWithShaders: frames.filter((f) => shadersIn(f) > 0).length,
        overBar: barMs === null ? null : frames.filter((f) => f.dt > barMs + TIMER_SLACK_MS).map((f) => ({ atMs: round2(f.start), ms: round2(f.dt), mark: f.markName, shaders: shadersIn(f) })),
        gpuAvgMs: round2(mean(gpu)), gpuP95Ms: round2(pct(gpu, 95)), gpuSamples: gpu.length,
        cpuAvgMs: round2(mean(cpu)), cpuP95Ms: round2(pct(cpu, 95))
    };
}

function compressed(file) {
    const data = fs.readFileSync(file);
    return {
        gzip: zlib.gzipSync(data, { level: 9 }).length,
        brotli: zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } }).length
    };
}

function transfer(log, site, readyEpoch) {
    const cache = new Map();
    const sizes = (file) => {
        if (!cache.has(file)) cache.set(file, compressed(path.join(site, ...file.split('/'))));
        return cache.get(file);
    };
    const sent = log.filter((e) => e.method === 'GET' && e.file && (e.status === 200 || e.status === 206));
    const total = (entries) => {
        const t = { files: entries.length, bytes: 0, gzip: 0, brotli: 0 };
        for (const e of entries) {
            t.bytes += e.bytes;
            const c = e.status === 200 ? sizes(e.file) : { gzip: e.bytes, brotli: e.bytes }; // a host doesn't compress a Range part
            t.gzip += c.gzip;
            t.brotli += c.brotli;
        }
        return t;
    };
    return { beforeReady: readyEpoch === null ? null : total(sent.filter((e) => e.t <= readyEpoch)), wholeRun: total(sent) };
}

export async function firstVisit(o) {
    const result = {
        tool: 'playcanvas-web first-visit', started: new Date().toISOString(), options: { ...o },
        browser: null, playwright: null, metalCache: null, thenProblems: [], readyMs: null, ready: false, evalReady: null,
        loading: null, afterReady: null, transfer: null, pageErrors: [], gameErrors: [], probeErrors: [], outside: [], verdict: null
    };
    const barMs = o.barMs ?? null;
    const { pw, version } = loadPlaywright(o.playwright);
    result.playwright = version;
    let server = null;
    let origin;
    if (o.dir) {
        if (!fs.existsSync(path.join(o.dir, 'index.html'))) throw new Error(`no index.html in ${o.dir}`);
        server = await startServer({ dir: o.dir, port: o.port }).catch((err) => {
            throw new Error(err.code === 'EADDRINUSE' ? `port ${o.port} is already in use` : err.message);
        });
        origin = server.origin;
    } else origin = new URL(o.url).origin;
    const target = o.dir ? `${origin}${o.path ?? '/index.html'}` : o.url;
    const browserName = o.browser ?? 'chromium';
    let browser;
    try {
        if (o.emptyMetalCache) {
            if (browserName !== 'chromium') throw new Error('--empty-metal-cache is for Chromium only');
            result.metalCache = metalCache({ empty: true });
        }
        const type = pw[browserName];
        if (!type) throw new Error(`unknown browser ${browserName}`);
        // channel 'chromium' is the full Chromium build; Riverheart drew on WebGPU in every run launched this way.
        const args = ['--disable-gpu-shader-disk-cache', ...(o.uncapped ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])];
        const launch = browserName === 'chromium' ? { headless: true, channel: 'chromium', args } : { headless: true };
        browser = await type.launch(launch);
        result.browser = `${browserName} ${browser.version()}`;
        const [w, h] = String(o.size ?? '1920x1080').split('x').map(Number);
        const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(o.dpr ?? 1) });
        await context.route('**/*', (route) => {
            const url = route.request().url();
            if (/^(data|blob):/.test(url) || url.startsWith(`${origin}/`)) return route.continue();
            result.outside.push(url);
            return o.blockOutside ? route.abort('blockedbyclient') : route.continue();
        });
        const page = await context.newPage();
        page.on('pageerror', (e) => result.pageErrors.push(String(e.message).slice(0, 600)));
        if (o.cpuThrottle && browserName === 'chromium') {
            const cdp = await context.newCDPSession(page);
            await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(o.cpuThrottle) });
        }
        await page.addInitScript(pageProbe, { ready: o.ready, cost: o.cost ?? null });
        const flat = [], marks = [];
        let readyAt = null, timeOrigin = null;
        const take = async () => {
            const s = await page.evaluate(() => window.__probe.take());
            flat.push(...s.frames);
            marks.push(...s.newMarks);
            readyAt = s.readyAt;
            timeOrigin = s.timeOrigin;
            result.evalReady = s.evalReady;
            result.probeErrors = s.errors;
            return s;
        };
        await page.goto(target, { waitUntil: 'load', timeout: Number(o.timeout ?? 120) * 1000 });
        const gotReady = await page.waitForFunction(o.ready, undefined, { timeout: Number(o.timeout ?? 120) * 1000, polling: 100 }).then(() => true, () => false);
        if (gotReady) {
            let s = await take();
            if (s.readyAt === null) { await page.evaluate(() => window.__probe.mark('ready')); s = await take(); }
            const until = s.now + Number(o.seconds ?? 5) * 1000;
            while ((await take()).now < until) await sleep(250);
            result.ready = true;
            if (o.then) {
                result.thenProblems = await page.evaluate(async (expr) => {
                    try {
                        const v = await new Function(`return (${expr});`)();
                        return Array.isArray(v) ? v.map(String) : [];
                    } catch (e) { return [`the --then expression threw: ${e && e.message}`]; }
                }, o.then).catch((e) => [`the --then expression failed: ${String(e.message).split('\n')[0]}`]);
                await take();
            }
        } else await take().catch(() => null);
        if (o.errors) result.gameErrors = await page.evaluate((expr) => { try { const v = new Function(`return (${expr});`)(); return Array.isArray(v) ? v.map(String) : []; } catch (e) { return [`could not read errors: ${e.message}`]; } }, o.errors).catch(() => []);
        await context.close();
        const frames = decode(flat, marks);
        result.readyMs = readyAt === null ? null : Math.round(readyAt);
        result.loading = stats(frames.filter((f) => f.mark < 0));
        // Which graphics path drew, from what the page built: WebGPU shader modules or WebGL2 shaders.
        const all = stats(frames);
        result.graphicsPath = [all.shadersByKind.gpuModule + all.shadersByKind.gpuPipeline > 0 ? 'webgpu' : null, all.shadersByKind.glShader + all.shadersByKind.glProgram > 0 ? 'webgl2' : null].filter(Boolean).join('+') || 'none seen';
        result.afterReady = stats(frames.filter((f) => f.mark >= 0), barMs);
        if (server) result.transfer = transfer(server.log, path.resolve(o.dir), readyAt === null ? null : timeOrigin + readyAt);
    } finally {
        await browser?.close();
        await server?.close();
    }
    const reasons = [];
    if (!result.ready) reasons.push("the ready test didn't turn true");
    if (result.pageErrors.length) reasons.push(`${result.pageErrors.length} page errors`);
    if (result.gameErrors.length) reasons.push(`${result.gameErrors.length} game errors`);
    if (result.thenProblems?.length) reasons.push(`--then found ${result.thenProblems.length} problems (first: ${result.thenProblems[0]})`);
    if (o.blockOutside && result.outside.length) reasons.push(`${result.outside.length} requests outside the build`);
    if (barMs !== null && result.afterReady?.overBar?.length) reasons.push(`${result.afterReady.overBar.length} frames after ready over ${barMs} ms (worst ${result.afterReady.worstMs} ms)`);
    result.verdict = barMs === null ? (reasons.length ? `PROBLEMS: ${reasons.join('; ')}` : 'MEASURED (no --bar-ms, so no pass or fail)') : reasons.length ? `FAIL: ${reasons.join('; ')}` : `PASS: no frame after ready over ${barMs} ms, no errors`;
    result.ok = reasons.length === 0;
    return result;
}

const runByItself = process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (runByItself) {
    let a;
    try {
        a = parseArgs(process.argv.slice(2));
        if (!a.ready) throw new Error('--ready EXPR is needed');
        if (!a.dir === !a.url) throw new Error('give --dir DIR (with --port) or --url URL');
        if (a.dir && !/^\d+$/.test(a.port ?? '')) throw new Error('--dir needs --port PORT');
    } catch (err) {
        console.error(`first-visit: ${err.message}`);
        process.exit(2);
    }
    const o = {
        dir: a.dir ? path.resolve(a.dir) : null, url: a.url ?? null, port: a.port ? Number(a.port) : null, path: a.path, ready: a.ready, errors: a.errors,
        cost: a.cost, then: a.then, seconds: a.seconds, timeout: a.timeout, barMs: a['bar-ms'] !== undefined ? Number(a['bar-ms']) : null, browser: a.browser,
        size: a.size, dpr: a.dpr, cpuThrottle: a['cpu-throttle'], emptyMetalCache: !!a['empty-metal-cache'], blockOutside: !!a['block-outside'], uncapped: !!a.uncapped, playwright: a.playwright
    };
    firstVisit(o).then((r) => {
        const L = r.loading ?? {}, A = r.afterReady ?? {};
        const mb = (n) => `${(n / 1e6).toFixed(2)} MB`;
        console.log(r.verdict);
        console.log(`${r.browser}, Playwright ${r.playwright}, graphics path ${r.graphicsPath}; ready after ${r.readyMs ?? '?'} ms (ready test ${r.evalReady ? 'read each frame' : 'polled from outside'})`);
        if (r.metalCache) console.log(`emptied the Metal cache first: ${r.metalCache.files} files, ${mb(r.metalCache.bytes)}`);
        console.log(`loading: ${L.frames} frames, worst ${L.worstMs} ms, ${L.shaders} shaders built ${JSON.stringify(L.shadersByKind)}`);
        console.log(`after ready: ${A.frames} frames, avg ${A.avgMs} ms, p95 ${A.p95Ms} ms, worst ${A.worstMs} ms, ${A.shaders} shaders built in ${A.framesWithShaders} frames; GPU avg ${A.gpuAvgMs ?? 'n/a'} ms (p95 ${A.gpuP95Ms ?? 'n/a'}, ${A.gpuSamples} samples), CPU avg ${A.cpuAvgMs ?? 'n/a'} ms`);
        if (A.overBar) console.log(`over the bar: ${A.overBar.length}${A.overBar.length ? ` (${A.overBar.slice(0, 5).map((f) => `${f.ms} ms with ${f.shaders} shaders`).join(', ')})` : ''}`);
        if (r.transfer?.beforeReady) console.log(`sent before ready: ${r.transfer.beforeReady.files} files, ${mb(r.transfer.beforeReady.bytes)} raw, ${mb(r.transfer.beforeReady.gzip)} gzip, ${mb(r.transfer.beforeReady.brotli)} Brotli; whole run ${mb(r.transfer.wholeRun.bytes)}`);
        console.log(`outside requests: ${r.outside.length}${r.outside[0] ? ` (first ${r.outside[0]})` : ''}; page errors ${r.pageErrors.length}; game errors ${r.gameErrors.length}; probe errors ${r.probeErrors.length}`);
        if (a.out) {
            fs.mkdirSync(a.out, { recursive: true });
            fs.writeFileSync(path.join(a.out, 'results.json'), `${JSON.stringify(r, null, 1)}\n`);
            console.log(`wrote ${path.join(a.out, 'results.json')}`);
        }
        process.exit(r.ok ? 0 : 1);
    }, (err) => {
        console.error(`first-visit: couldn't run: ${String(err.message).split('\n')[0]}`);
        process.exit(2);
    });
}
