#!/usr/bin/env node
// Engine proofs 3 and 4: the runner. Serves the built proof page (page/build, made by build.mjs) and the
// library copies (setup.sh) to Playwright's Chromium (channel 'chromium', so WebGPU has a real adapter) or WebKit
// through context.route (no server, no port), refuses every request to any other address, adds the probe
// (probe.js: the shader salt, every pipeline and frame) before the page's scripts, and runs one part:
//
//   walkin  [--warm plan|control] [--place bakery|cabin]   proof 3: the cold walk-in, measured
//   loss    --moment follow|chimes|boot [--picture]        proof 4: one lost device, in a fresh browser
//   three                                                  proof 4: three losses in one session (D2.1)
//   look    [--place bakery|cabin|follow|chimes]           pictures along a warm run, for the eye (no marks)
//
//   common: --browser chromium|webkit  --out DIR  --runs N  --salt N (default: a new one per run)
//
// Results: OUT/<part>-<browser>-<n>.json. PATH needs Node 22: PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH".
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'http://localhost';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.hdr': 'application/octet-stream', '.wav': 'audio/wav' };
const PROBE = fs.readFileSync(path.join(HERE, 'probe.js'), 'utf8');

export function parseArgs(argv) {
    const o = { browser: 'chromium', out: path.join(HERE, 'out'), runs: 1, positional: [], flags: new Set() };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--picture' || a === '--noremake') { o.flags.add(a.slice(2)); continue; }
        if (a.startsWith('--')) { o[a.slice(2)] = argv[++i]; continue; }
        o.positional.push(a);
    }
    o.runs = Number(o.runs);
    return o;
}

export const loadAverage = () => execFileSync('sysctl', ['-n', 'vm.loadavg'], { encoding: 'utf8' }).trim().replace(/[{}]/g, '').trim().split(/\s+/).map(Number);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function fileFor(urlPath) {
    const safe = (root, rel) => {
        const f = path.normalize(path.join(root, decodeURIComponent(rel)));
        return f.startsWith(root + path.sep) ? f : null;
    };
    if (urlPath.startsWith('/page/')) return safe(path.join(HERE, 'page', 'build'), urlPath.slice(6));
    if (urlPath.startsWith('/library/')) return safe(path.join(HERE, 'library'), urlPath.slice(9));
    return null;
}

/** WebKit's GPU processes on this Mac (Playwright's own build only), by pid. */
function webkitGpuPids() {
    const out = execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' });
    return out.split('\n').filter((l) => /ms-playwright\/webkit.*com\.apple\.WebKit\.GPU/.test(l)).map((l) => Number(l.trim().split(/\s+/)[0]));
}

/**
 * Opens the proof page in a fresh browser. Chromium: no shader disk cache, sound allowed without a tap. WebKit:
 * the GPU processes seen before the launch are noted, so the one this browser starts can be told apart.
 */
export async function openRun({ browserName = 'chromium', query = '', width = 1920, height = 1080 } = {}) {
    const gpuBefore = browserName === 'webkit' ? new Set(webkitGpuPids()) : null;
    const browser = browserName === 'webkit'
        ? await webkit.launch({ headless: true })
        : await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--disable-gpu-shader-disk-cache', '--autoplay-policy=no-user-gesture-required'] });
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    await context.addInitScript({ content: PROBE });
    const outside = [], missing = [], consoleErrors = [], navigations = [];
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== ORIGIN) {
            if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
            outside.push(url.href);
            return route.abort('blockedbyclient');
        }
        const f = fileFor(url.pathname);
        if (!f || !fs.existsSync(f)) { missing.push(url.pathname); return route.fulfill({ status: 404, body: 'not found' }); }
        return route.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f), headers: { 'cache-control': 'no-store' } });
    });
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e.message).slice(0, 300)));
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navigations.push({ at: Date.now(), url: f.url() }); });
    const startedAt = Date.now();
    await page.goto(`${ORIGIN}/page/index.html?${query}`);
    const run = { browserName, browser, context, page, outside, missing, consoleErrors, navigations, startedAt, gpuBefore, gpuPid: null, cdp: null };
    return run;
}

/** Waits for the page to say ready (or fail, or show its plain message). */
export async function waitReady(run, timeout = 240000) {
    await run.page.waitForFunction(() => window.__proof && (window.__proof.ready || window.__proof.failed || window.__proof.problem), null, { timeout, polling: 100 });
    if (run.browserName === 'webkit' && run.gpuPid === null) {
        const mine = webkitGpuPids().filter((p) => !run.gpuBefore.has(p));
        run.gpuPid = mine.length === 1 ? mine[0] : null;
        run.gpuCandidates = mine;
    }
    return run.page.evaluate(() => ({ ready: window.__proof.ready, failed: !!window.__proof.failed, problem: window.__proof.problem, errors: window.__proof.errors }));
}

/** Loses the graphics device for real: Chrome's GPU process crashed, or this WebKit's own GPU process killed. */
export async function loseDevice(run) {
    const at = Date.now();
    if (run.browserName === 'chromium') {
        run.cdp ??= await run.browser.newBrowserCDPSession();
        await run.cdp.send('Browser.crashGpuProcess').catch((e) => { throw new Error(`crashGpuProcess: ${e.message}`); });
        return { at, how: 'CDP Browser.crashGpuProcess' };
    }
    // WebKit: only the GPU process this browser started (new since its launch, exactly one), never by name
    const mine = webkitGpuPids().filter((p) => !run.gpuBefore.has(p));
    if (mine.length !== 1) throw new Error(`WebKit: expected exactly one GPU process of this browser, found ${JSON.stringify(mine)}`);
    process.kill(mine[0], 'SIGKILL');
    run.gpuBefore.add(mine[0]); // gone now; WebKit starts a new one when it needs one
    return { at, how: `SIGKILL to this WebKit's GPU process ${mine[0]}` };
}

/** Everything the page and the probe recorded. */
export async function collect(run) {
    return run.page.evaluate(() => {
        const P = window.__proof, B = window.__probe;
        return {
            proof: {
                mode: P.mode, warm: P.warm, ready: P.ready, done: P.done, phase: P.phase, problem: P.problem, failed: !!P.failed,
                reopened: P.reopened, errors: P.errors, marks: P.marks, warmup: P.warmup, rewarm: P.rewarm ?? null,
                held: P.held, released: P.released, saves: P.saves, savedAtStart: P.savedAtStart, safeSpotAtStart: P.safeSpotAtStart,
                device: P.device ? P.device() : null, recovery: P.recovery ? P.recovery() : null, recoveryLog: P.recoveryLog ? P.recoveryLog() : [],
                chimes: P.chimes ? P.chimes() : [], track: P.track, sky: P.sky ? P.sky() : null, frame: P.frame ? P.frame() : null
            },
            probe: { salt: B.salt, modules: B.modules, salted: B.salted, entryPoints: B.entryPoints, moduleTimes: B.moduleTimes, pipelines: B.pipelines, frames: B.frames, marks: B.marks }
        };
    });
}

// ---------- the numbers ----------

export const markAt = (marks, name, after = -Infinity) => { const m = marks.find((x) => x[1] === name && x[0] > after); return m ? m[0] : null; };

/** Frame intervals that end inside [from, to] (a stall that started before `from` still counts where it ends). */
export function framesIn(frames, from, to) {
    const out = [];
    for (let i = 1; i < frames.length; i++) {
        if (frames[i] > from && frames[i - 1] < to) out.push(frames[i] - frames[i - 1]);
    }
    return out;
}

export function stats(intervals) {
    const s = [...intervals].sort((a, b) => a - b);
    const pick = (p) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0);
    const r = (v) => Math.round(v * 10) / 10;
    return {
        frames: s.length, max: r(s[s.length - 1] ?? 0), p50: r(pick(0.5)), p95: r(pick(0.95)), p99: r(pick(0.99)),
        over17: s.filter((v) => v > 17).length, over20: s.filter((v) => v > 20).length, over33: s.filter((v) => v > 33.4).length,
        over50: s.filter((v) => v > 50.5).length, over100: s.filter((v) => v > 100).length,
        share17: s.length ? r((100 * s.filter((v) => v < 17).length) / s.length) : null,
        share20: s.length ? r((100 * s.filter((v) => v < 20).length) / s.length) : null
    };
}

export function built(times, from, to) { return times.filter((t) => t > from && t <= to).length; }

// ---------- pictures ----------

/** Decodes an 8-bit RGB or RGBA PNG (what Playwright's screenshots are) into RGBA pixels. */
export function decodePng(buf) {
    let pos = 8, width = 0, height = 0, type = 0;
    const idat = [];
    while (pos < buf.length) {
        const len = buf.readUInt32BE(pos);
        const kind = buf.toString('ascii', pos + 4, pos + 8);
        const data = buf.subarray(pos + 8, pos + 8 + len);
        if (kind === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); type = data[9]; if (data[8] !== 8 || data[12] !== 0) throw new Error('unsupported PNG'); }
        else if (kind === 'IDAT') idat.push(data);
        else if (kind === 'IEND') break;
        pos += 12 + len;
    }
    const bpp = type === 6 ? 4 : type === 2 ? 3 : 0;
    if (!bpp) throw new Error(`PNG colour type ${type}`);
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const stride = width * bpp;
    const out = Buffer.alloc(width * height * 4);
    let prev = Buffer.alloc(stride);
    for (let y = 0; y < height; y++) {
        const f = raw[y * (stride + 1)];
        const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
        for (let x = 0; x < stride; x++) {
            const a = x >= bpp ? line[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
            let v = line[x];
            if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
            else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
            line[x] = v & 255;
        }
        for (let x = 0; x < width; x++) {
            for (let k = 0; k < 3; k++) out[(y * width + x) * 4 + k] = line[x * bpp + k];
            out[(y * width + x) * 4 + 3] = bpp === 4 ? line[x * bpp + 3] : 255;
        }
        prev = line;
    }
    return { width, height, data: out };
}

/** The playcanvas-web skill's recovery bars: mean channel change, and the share of pixels changed by more than 8. */
export function comparePictures(a, b) {
    const A = decodePng(a), B = decodePng(b);
    if (A.width !== B.width || A.height !== B.height) return { sameSize: false };
    let sum = 0, changed = 0;
    const n = A.width * A.height;
    for (let i = 0; i < n; i++) {
        let worst = 0;
        for (let k = 0; k < 3; k++) {
            const d = Math.abs(A.data[i * 4 + k] - B.data[i * 4 + k]);
            sum += d;
            if (d > worst) worst = d;
        }
        if (worst > 8) changed++;
    }
    return { sameSize: true, meanChange: Math.round((sum / (n * 3)) * 1000) / 1000, changedShare: Math.round((changed / n) * 1e6) / 1e4, changedPixels: changed };
}

export function writeJson(out, name, value) {
    fs.mkdirSync(out, { recursive: true });
    const f = path.join(out, name);
    fs.writeFileSync(f, JSON.stringify(value, null, 1));
    return f;
}

export const newSalt = () => Math.floor(Math.random() * 1e9) / 1e3 + 1;
export const hostInfo = () => ({ host: os.hostname().replace(/\..*/, ''), load: loadAverage(), node: process.version, at: new Date().toISOString() });

// ---------- the parts ----------

async function walkinRun(o, n) {
    const salt = o.salt ?? newSalt();
    const place = o.place ?? 'bakery';
    const warm = o.warm ?? 'plan';
    const loadBefore = loadAverage();
    const run = await openRun({ browserName: o.browser, query: `mode=${place === 'cabin' ? 'cabin' : 'walkin'}&warm=${warm}&salt=${salt}` });
    try {
        const r = await waitReady(run);
        if (!r.ready) throw new Error(`not ready: ${JSON.stringify(r)}`);
        await run.page.waitForFunction(() => window.__proof.done, null, { timeout: 240000, polling: 250 });
        await run.page.waitForTimeout(300);
        const data = await collect(run);
        const m = data.proof.marks;
        const lifted = markAt(m, 'cover lifted');
        const end = markAt(m, 'route end');
        const doorOpens = markAt(m, `${place} door opens`);
        const inside = markAt(m, `${place} camera inside`);
        const route = stats(framesIn(data.probe.frames, lifted, end));
        const door = doorOpens !== null && inside !== null ? stats(framesIn(data.probe.frames, doorOpens - 2000, inside + 3000)) : null;
        const pipesAfter = data.probe.pipelines.filter((p) => p[0] > lifted && p[0] <= end);
        const result = {
            part: 'walkin', place, warm, browser: o.browser, run: n, salt, ...hostInfo(), loadBefore,
            device: data.proof.device, frame: data.proof.frame,
            salted: { modules: data.probe.modules, salted: data.probe.salted, entryPoints: data.probe.entryPoints },
            behindCoverMs: Math.round(lifted), warmup: data.proof.warmup,
            modulesBeforeReady: built(data.probe.moduleTimes, 0, lifted), pipelinesBeforeReady: built(data.probe.pipelines.map((p) => p[0]), 0, lifted),
            modulesAfterCover: built(data.probe.moduleTimes, lifted, end), pipelinesAfterCover: pipesAfter.length,
            pipelinesAfterCoverAt: pipesAfter.map((p) => [Math.round(p[0] - lifted), p[1], p[2]]).slice(0, 40),
            route, door, routeSeconds: Math.round(end - lifted) / 1000,
            marks: m.map(([t, name, extra]) => [Math.round(t - lifted), name, extra]),
            errors: data.proof.errors, consoleErrors: run.consoleErrors, outside: run.outside, missing: run.missing,
            longFrames: framesIn(data.probe.frames, lifted, end).map((v, i) => [i, Math.round(v * 10) / 10]).filter(([, v]) => v > 33.4)
        };
        return result;
    } finally {
        await run.browser.close().catch(() => undefined);
    }
}

/** Waits for the page to come back after a loss: recovered in place, or reopened at its save, or the plain message. */
async function waitBack(run, beforeNavs, timeout = 60000) {
    const t0 = Date.now();
    // recoveries that ended before this loss don't count
    const releasedBefore = await run.page.evaluate(() => window.__proof?.released?.length ?? 0).catch(() => 0);
    while (Date.now() - t0 < timeout) {
        const s = await run.page.evaluate(() => {
            const P = window.__proof;
            if (!P) return { loading: true };
            return { problem: P.problem, ready: P.ready, recovery: P.recovery ? P.recovery() : null, released: P.released?.length ?? 0, held: P.held?.length ?? 0, reopened: P.reopened };
        }).catch(() => ({ loading: true }));
        const reloaded = run.navigations.length > beforeNavs;
        if (s.problem) return { how: 'message', state: s, reloaded, ms: Date.now() - t0 };
        if (reloaded && s.ready) return { how: 'reopened', state: s, reloaded, ms: Date.now() - t0 };
        if (!reloaded && s.recovery?.state === 'up' && s.released > releasedBefore) return { how: 'in place', state: s, reloaded, ms: Date.now() - t0 };
        await pause(100);
    }
    return { how: 'not back', ms: Date.now() - t0, reloaded: run.navigations.length > beforeNavs };
}

async function lossRun(o, n) {
    const moment = o.moment;
    const picture = o.flags.has('picture');
    const salt = o.salt ?? newSalt();
    const loadBefore = loadAverage();
    const mode = moment === 'boot' ? 'boot' : moment;
    const shots = path.join(o.out, 'pictures');
    fs.mkdirSync(shots, { recursive: true });
    const tag = `${moment}${picture ? '-picture' : ''}${o.flags.has('noremake') ? '-noremake' : ''}-${o.browser}-${n}`;
    if (moment === 'boot' && picture) {
        // the reference: the same start view, the clock held at 0, in a run with no loss
        const ref = await openRun({ browserName: o.browser, query: `mode=boot&warm=plan&salt=${newSalt()}&hold=1` });
        try {
            await waitReady(ref);
            await ref.page.waitForTimeout(600);
            fs.writeFileSync(path.join(shots, `${tag}-A-no-loss.png`), await ref.page.screenshot());
        } finally {
            await ref.browser.close().catch(() => undefined);
        }
    }
    const run = await openRun({ browserName: o.browser, query: `mode=${mode}&warm=plan&salt=${salt}${picture ? '&hold=1' : ''}${o.flags.has('noremake') ? '&noremake=1' : ''}` });
    try {
        let loss = null, before = null;
        if (moment === 'boot') {
            await run.page.waitForFunction(() => window.__proof && window.__proof.phase === 'warming', null, { timeout: 240000, polling: 20 });
            await pause(250);
            before = { phase: await run.page.evaluate(() => window.__proof.phase) };
            loss = await loseDevice(run);
        } else {
            const r = await waitReady(run);
            if (!r.ready) throw new Error(`not ready: ${JSON.stringify(r)}`);
            if (picture) await run.page.evaluate(() => window.__proof.go());
            if (moment === 'follow') await run.page.waitForFunction(() => window.__proof.state().game > 9000, null, { timeout: 120000, polling: 50 });
            else await run.page.waitForFunction(() => window.__proof.chimes().length >= 3, null, { timeout: 120000, polling: 10 });
            if (picture) {
                await run.page.evaluate(() => window.__proof.pause());
                await run.page.waitForTimeout(400);
                fs.writeFileSync(path.join(shots, `${tag}-A-before.png`), await run.page.screenshot());
            }
            before = await run.page.evaluate(() => window.__proof.state());
            loss = await loseDevice(run);
        }
        const navs = run.navigations.length;
        const back = await waitBack(run, navs, 90000);
        let compare = null;
        if (picture && back.how === 'in place' && moment !== 'boot') {
            await run.page.waitForTimeout(600);
            const b = await run.page.screenshot();
            fs.writeFileSync(path.join(shots, `${tag}-B-after.png`), b);
            compare = comparePictures(fs.readFileSync(path.join(shots, `${tag}-A-before.png`)), b);
            await run.page.evaluate(() => window.__proof.resume());
        }
        if (moment === 'boot' && picture && back.how !== 'not back') {
            // the start view, clock held at 0, against a run with no loss (made by the 'reference' part)
            await run.page.waitForFunction(() => window.__proof.ready, null, { timeout: 120000 });
            await run.page.waitForTimeout(600);
            const b = await run.page.screenshot();
            fs.writeFileSync(path.join(shots, `${tag}-B-after.png`), b);
            compare = comparePictures(fs.readFileSync(path.join(shots, `${tag}-A-no-loss.png`)), b);
        }
        // the page says ready (a loss while loading), then 5 s of frames after the picture is back (D1.5), then the
        // moment plays on to its end, to see the count and the followers carry on
        if (back.how !== 'message' && back.how !== 'not back') {
            await run.page.waitForFunction(() => window.__proof.ready, null, { timeout: 120000, polling: 100 }).catch(() => undefined);
            await run.page.waitForTimeout(5600);
            if (moment !== 'boot') await run.page.waitForFunction(() => window.__proof.done, null, { timeout: 180000, polling: 250 }).catch(() => undefined);
        }
        await run.page.waitForTimeout(500);
        const data = await collect(run);
        const lifted = markAt(data.proof.marks, 'release') ?? null;
        const afterRelease = lifted !== null ? stats(framesIn(data.probe.frames, lifted + 300, lifted + 5300)) : null;
        return {
            part: 'loss', moment, picture, browser: o.browser, run: n, salt, ...hostInfo(), loadBefore,
            loss, before, back, compare, afterRelease,
            proof: { ...data.proof, track: undefined }, trackLength: data.proof.track.length,
            track: data.proof.track.filter((_, i) => i % 3 === 0 || true).slice(0, 6000),
            frames: data.probe.frames.length,
            errors: data.proof.errors, consoleErrors: run.consoleErrors.slice(0, 40), outside: run.outside, missing: run.missing,
            navigations: run.navigations.map((x) => ({ at: x.at - run.startedAt, url: x.url.replace(ORIGIN, '') }))
        };
    } finally {
        await run.browser.close().catch(() => undefined);
    }
}

/**
 * D2.1: three losses in one session, at least `--gap` seconds apart (default 25): while loading, while the
 * Gearlings follow, and during the chimes (mode=session plays the following, then the count). After each, what
 * the page did: back in place, opened again at its save, or the plain message. When the message shows and the
 * browser can still make a device, its Try again is pressed once, to show that brings play back at the save.
 */
async function threeRun(o, n) {
    const salt = o.salt ?? newSalt();
    const gap = Number(o.gap ?? 25) * 1000;
    const loadBefore = loadAverage();
    const run = await openRun({ browserName: o.browser, query: `mode=session&warm=plan&salt=${salt}` });
    const losses = [];
    const snap = () => run.page.evaluate(() => {
        const P = window.__proof;
        if (!P) return null;
        return { ready: P.ready, problem: P.problem, reopened: P.reopened, tries: P.adapterTries ?? 1, moment: P.moment ? P.moment() : null,
            state: P.state ? P.state() : null, saved: P.savedAtStart, safeSpot: P.safeSpotAtStart,
            chimes: P.chimes ? P.chimes().map((c) => c.name) : [], errors: P.errors.slice(0, 10) };
    }).catch(() => null);
    const until = async (fn, arg, ms) => run.page.waitForFunction(fn, arg, { timeout: ms, polling: 50 });
    /** When the plain message shows and the browser still gives an adapter, a person presses Try again. */
    const tryAgainIfShown = async (entry) => {
        const now = await snap();
        if (!now?.problem) return;
        // first, nothing touched: does the game's message bring play back by itself when the browser gives its
        // graphics back? (Opening another page would clear Chrome's block itself, so none is opened yet.)
        const tWait = Date.now();
        const navsBefore = run.navigations.length;
        while (Date.now() - tWait < 200000) {
            const st = await snap();
            if (run.navigations.length > navsBefore && st?.ready) {
                entry.cameBackByItself = { afterMs: Date.now() - tWait, after: st };
                return;
            }
            await pause(1000);
        }
        entry.cameBackByItself = null;
        // does the browser give WebGPU to a new page? Asked every 5 s for up to 4 minutes, as the evidence of a
        // browser that has turned its graphics off for a while
        const t0 = Date.now();
        const askNewPage = async () => {
            const p = await run.context.newPage();
            await p.goto(`${ORIGIN}/page/build/blank.html`).catch(() => undefined);
            const ok = await p.evaluate(async () => { try { return !!(await navigator.gpu.requestAdapter()); } catch { return false; } }).catch(() => false);
            await p.close().catch(() => undefined);
            return ok;
        };
        let canDraw = await askNewPage();
        const firstAnswer = canDraw;
        while (!canDraw && Date.now() - t0 < 240000) { await pause(5000); canDraw = await askNewPage(); }
        entry.tryAgain = { newPageGotAnAdapterAtOnce: firstAnswer, browserStillGivesAnAdapter: canDraw, adapterBackAfterMs: canDraw ? Date.now() - t0 : null };
        if (!canDraw) return;
        const navs = run.navigations.length;
        await run.page.click('#msg button');
        const b = await waitBack(run, navs, 90000);
        entry.tryAgain.back = { how: b.how, ms: b.ms };
        entry.tryAgain.after = await snap();
    };
    const lose = async (moment) => {
        const before = await snap();
        const l = await loseDevice(run);
        const back = await waitBack(run, run.navigations.length, 90000);
        const entry = { moment, ...l, before, back: { how: back.how, ms: back.ms }, after: await snap() };
        losses.push(entry);
        if (back.how === 'message') await tryAgainIfShown(entry);
        return entry;
    };
    const playing = (e) => e.back.how !== 'not back' && (e.back.how !== 'message' || !!e.cameBackByItself || e.tryAgain?.back?.how === 'reopened');
    let failure = null;
    try {
        try {
            await until(() => window.__proof && window.__proof.phase === 'warming', null, 240000);
            await pause(250);
            let last = await lose('loading');
            if (playing(last)) {
                const wait = last.at + gap - Date.now();
                if (wait > 0) await pause(wait);
                await until(() => window.__proof.ready && window.__proof.moment() === 'follow' && window.__proof.state().game > 3000, null, 180000);
                last = await lose('following');
            }
            if (playing(last)) {
                const wait = last.at + gap - Date.now();
                if (wait > 0) await pause(wait);
                await until(() => window.__proof.ready && window.__proof.moment() === 'chimes' && window.__proof.chimes().length >= 2, null, 240000);
                last = await lose('chimes');
            }
            if (playing(last)) {
                await until(() => window.__proof.ready && window.__proof.moment() === 'chimes' && window.__proof.state().home >= 10, null, 120000).catch(() => undefined);
            }
        } catch (e) {
            failure = { error: String(e.message).split('\n')[0], at: await snap() };
        }
        await pause(3000);
        const end = await snap();
        const data = await collect(run).catch(() => null);
        return {
            part: 'three', browser: o.browser, run: n, salt, gapMs: gap, ...hostInfo(), loadBefore,
            failure, losses, end, finalRecovery: data?.proof.recovery ?? null, chimesHeardInLastPage: data?.proof.chimes ?? null,
            navigations: run.navigations.map((x) => ({ at: x.at - run.startedAt, url: x.url.replace(ORIGIN, '') })),
            consoleErrors: run.consoleErrors.slice(0, 40), outside: run.outside, missing: run.missing
        };
    } finally {
        await run.browser.close().catch(() => undefined);
    }
}

/** Pictures along a warm run at set game times (the clock paused for each), for the eye: no marks. */
async function lookRun(o) {
    const place = o.place ?? 'bakery';
    const mode = place === 'bakery' ? 'walkin' : place;
    const times = { bakery: [1500, 17000, 21500, 26000, 31000, 36500, 41500], cabin: [1500, 7500, 9500, 12500, 15500], follow: [1500, 9000, 16000, 24000, 34000], chimes: [1000, 4500, 9000, 13600] }[place];
    const run = await openRun({ browserName: o.browser, query: `mode=${mode}&warm=plan&salt=off` });
    const dir = path.join(o.out, 'pictures');
    fs.mkdirSync(dir, { recursive: true });
    const made = [];
    try {
        const r = await waitReady(run);
        if (!r.ready) throw new Error(`not ready: ${JSON.stringify(r)}`);
        for (const t of times) {
            await run.page.waitForFunction((at) => window.__proof.state().game >= at, t, { timeout: 120000, polling: 20 });
            await run.page.evaluate(() => window.__proof.pause());
            await run.page.waitForTimeout(350);
            const f = path.join(dir, `look-${place}-${o.browser}-${String(Math.round(t / 100)).padStart(4, '0')}.png`);
            fs.writeFileSync(f, await run.page.screenshot());
            made.push(f);
            await run.page.evaluate(() => window.__proof.resume());
        }
        const data = await collect(run);
        return { part: 'look', place, browser: o.browser, pictures: made, errors: data.proof.errors, consoleErrors: run.consoleErrors, outside: run.outside, missing: run.missing };
    } finally {
        await run.browser.close().catch(() => undefined);
    }
}

async function main() {
    const o = parseArgs(process.argv.slice(2));
    const part = o.positional[0];
    fs.mkdirSync(o.out, { recursive: true });
    for (let n = 1; n <= o.runs; n++) {
        let result;
        if (part === 'walkin') result = await walkinRun(o, n);
        else if (part === 'loss') result = await lossRun(o, n);
        else if (part === 'look') { const r = await lookRun(o); console.log(JSON.stringify(r)); continue; }
        else if (part === 'three') result = await threeRun(o, n);
        else throw new Error(`unknown part ${part}`);
        const name = part === 'walkin' ? `walkin-${o.place ?? 'bakery'}-${o.warm ?? 'plan'}-${o.browser}-${n}-${Date.now()}.json`
            : part === 'three' ? `three-${o.browser}-gap${o.gap ?? 25}-${n}-${Date.now()}.json`
            : `loss-${o.moment}${o.flags.has('picture') ? '-picture' : ''}${o.flags.has('noremake') ? '-noremake' : ''}-${o.browser}-${n}-${Date.now()}.json`;
        const f = writeJson(o.out, name, result);
        const brief = part === 'three'
            ? { failure: result.failure, losses: result.losses.map((l) => [l.moment, l.back.how, l.back.ms, l.after?.tries, l.cameBackByItself ? `back by itself after ${l.cameBackByItself.afterMs} ms` : '', l.tryAgain ? `try again: ${l.tryAgain.browserStillGivesAnAdapter ? l.tryAgain.back?.how : 'no adapter'}` : '']), end: { problem: result.end?.problem, ready: result.end?.ready, moment: result.end?.moment, home: result.end?.state?.home }, navs: result.navigations.length }
            : part === 'walkin'
            ? { cover: result.behindCoverMs, pipesAfter: result.pipelinesAfterCover, modsAfter: result.modulesAfterCover, route: result.route, door: result.door, salted: result.salted, errors: result.errors.length + result.consoleErrors.length, load: result.loadBefore }
            : { back: result.back?.how, ms: result.back?.ms, compare: result.compare, afterRelease: result.afterRelease, recovery: result.proof.recovery, errors: result.errors.length, load: result.loadBefore };
        console.log(`${path.basename(f)}: ${JSON.stringify(brief)}`);
    }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
