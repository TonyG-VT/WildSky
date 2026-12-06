// run.mjs: the movement proof in the browser. Opens the page in Playwright's Chromium on WebGPU (served with no
// server and no port: every request to http://localhost is answered from this repo's own files, anything else is
// refused and counted), runs every scenario inside the page, judges the marks, checks the mouse and touch, the
// cost, and the films.
// Usage: node engine-tests/movement/run.mjs [--only smoke|marks|input|cost|films|webkit,...] [--films a,b] [--out DIR]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { chromium, webkit } from 'playwright';
import { judge } from './src/marks.mjs';
import { measure } from './library/rh-camera-motion/camera-motion.mjs';
import { SCENARIOS } from './src/scenarios.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..');
const args = process.argv.slice(2);
const opt = (name, d) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : d; };
const ONLY = new Set((opt('only', 'smoke,marks,input,cost,films,webkit')).split(','));
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/proof-movement')));
const FILM_DIR = path.join(process.env.HOME, 'ai-runs/aetherwild-demo/shots/proof-movement');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(FILM_DIR, { recursive: true });
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.json': 'application/json' };
const ALLOWED = ['/engine-tests/movement/', '/node_modules/playcanvas/build/'];
const load = () => execFileSync('/usr/sbin/sysctl', ['-n', 'vm.loadavg']).toString().trim();

async function openPage(browserType, { touch = false, query = '?mode=manual' } = {}) {
    const launch = browserType === chromium
        ? { headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal'] }
        : { headless: true };
    const browser = await browserType.launch(launch);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, hasTouch: touch });
    const log = { outside: [], missing: [], pageErrors: [], consoleErrors: [] };
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== 'http://localhost') { log.outside.push(url.href); return route.abort(); }
        const p = decodeURIComponent(url.pathname);
        const file = path.join(ROOT, path.normalize(p));
        if (!ALLOWED.some((a) => p.startsWith(a)) || !file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { log.missing.push(p); return route.fulfill({ status: 404, body: 'not found' }); }
        return route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' } });
    });
    const page = await context.newPage();
    report.logs.push({ browser: browserType.name(), query, log });
    page.on('pageerror', (e) => log.pageErrors.push(String(e.message ?? e)));
    page.on('console', (m) => { if (m.type() === 'error') log.consoleErrors.push(m.text()); });
    await page.goto(`http://localhost/engine-tests/movement/page/index.html${query}`);
    await page.waitForFunction(() => window.__move?.ready === true || !!window.__move?.failed, null, { timeout: 120000 });
    const info = await page.evaluate(() => ({ ...window.__move.info, failed: window.__move.failed ?? null, errors: window.__move.errors }));
    return { browser, context, page, log, info };
}

// each step adds to the last results (a step run alone keeps the others'); --fresh starts over
const prevFile = path.join(OUT, 'results.json');
const report = !args.includes('--fresh') && fs.existsSync(prevFile) ? JSON.parse(fs.readFileSync(prevFile, 'utf8')) : { started: new Date().toISOString(), runs: {}, logs: [] };
report.load = load();
report.runs = report.runs ?? {};
report.logs = report.logs ?? [];
const crypto = await import('node:crypto');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const save = () => fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(report, null, 1));

// ------------------------------------------------------------------------------------------- smoke + marks
if (ONLY.has('smoke') || ONLY.has('marks')) {
    const { browser, page, log, info } = await openPage(chromium);
    report.chromium = { info, version: browser.version() };
    console.log('chromium', browser.version(), JSON.stringify(info));
    if (ONLY.has('smoke')) {
        await page.evaluate(() => { __move.live({ ferry: 'gentle' }, 'ob-start'); __move.show(60); });
        await page.waitForTimeout(800);
        await page.screenshot({ path: path.join(FILM_DIR, 'smoke-course.jpg'), type: 'jpeg', quality: 88 });
        await page.evaluate(() => { __move.live({ ferry: 'gentle' }, 'deck-aft'); __move.show(60); });
        await page.waitForTimeout(800);
        await page.screenshot({ path: path.join(FILM_DIR, 'smoke-ferry.jpg'), type: 'jpeg', quality: 88 });
    }
    if (ONLY.has('marks')) {
        const R = {};
        for (const name of Object.keys(SCENARIOS)) {
            const r = await page.evaluate((n) => { const x = __move.run(n); return x; }, name);
            if (r.camLog) { const m = measure(r.camLog, { cutStep: 1.0 }); r.cameraMotion = { mostTurnDegPerFrame: +(m.worst.turn.value ?? 0).toFixed(3), mostJoltUnits: +(m.worst.jolt.value ?? 0).toFixed(5), cuts: m.cuts.length }; delete r.camLog; }
            R[name] = r;
            console.log(`${name}: ${r.frames} frames in ${r.ms.toFixed(0)} ms, deepest ${r.maxDepthMm} mm`);
        }
        // the same input twice gives the same positions on every step
        const a = await page.evaluate(() => __move.run('ferry-walk-sail').result.track);
        const b = await page.evaluate(() => __move.run('ferry-walk-sail').result.track);
        const same = a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1] && p[2] === b[i][2]);
        const M = judge(R);
        M['M0.1'] = { pass: info.isWebGPU && info.deviceType === 'webgpu', value: `${info.deviceType}, isWebGPU ${info.isWebGPU}, PlayCanvas ${info.engine}`, bar: 'WebGPU on every run' };
        M['M0.3'] = { pass: same, value: `two runs of the sailing deck walk: ${same ? 'identical on every step' : 'DIFFERENT'} (${a.length} steps)`, bar: 'the same positions to the last bit' };
        report.runs.marks = { results: R, marks: M, log };
        save();
        for (const [k, v] of Object.entries(M).sort()) console.log(`${v.pass ? 'PASS' : 'FAIL'} ${k}: ${String(v.value).slice(0, 300)}`);
    }
    report.chromium.log = log;
    await browser.close();
}

// ------------------------------------------------------------------------------------------- clock paused: nothing moves
if (ONLY.has('marks')) {
    const { browser, page, log } = await openPage(chromium, { query: '?mode=live&ferry=sail' });
    await page.evaluate(() => { __move.live({ ferry: 'sail' }, 'deck-mid'); });
    await page.waitForTimeout(500);
    await page.evaluate(() => { __move.speed = 0; });
    const a = await page.evaluate(() => ({ t: __move.state().t, pos: __move.state().pos }));
    await page.waitForTimeout(2000);
    const b = await page.evaluate(() => ({ t: __move.state().t, pos: __move.state().pos }));
    const moved = Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]);
    report.runs.pause = { moved, tBefore: a.t, tAfter: b.t };
    const M = report.runs.marks?.marks ?? {};
    const prev = M['M0.3'];
    M['M0.3'] = { pass: (prev?.pass ?? true) && moved === 0 && a.t === b.t, value: `${prev?.value ?? ''}; paused 2 s: moved ${moved} m, clock ${a.t} -> ${b.t}`, bar: prev?.bar ?? '' };
    console.log('pause:', JSON.stringify(report.runs.pause));
    report.chromium.pauseLog = log;
    save();
    await browser.close();
}

// ------------------------------------------------------------------------------------------- mouse and touch
if (ONLY.has('input')) {
    const out = { mouse: [], drag: null, touch: [] };
    for (const touch of [false, true]) {
        const { browser, page } = await openPage(chromium, { touch, query: '?mode=live&ferry=still' });
        await page.evaluate(() => { __move.live({ ferry: 'still' }, 'ob-start'); });
        await page.waitForTimeout(600);
        // spots of open ground the camera sees, picked in the page (seeded), clicked or tapped where they show
        for (let k = 0; k < (touch ? 10 : 5); k++) {
            const pick = await page.evaluate((seed) => __move.pickGround(seed), 100 + k);
            if (!pick) { (touch ? out.touch : out.mouse).push({ k, started: false, why: 'no visible spot' }); continue; }
            const clicksBefore = await page.evaluate(() => __move.clicks ?? 0);
            if (touch) await page.touchscreen.tap(pick.x, pick.y); else await page.mouse.click(pick.x, pick.y);
            await page.waitForTimeout(150);
            const lc = await page.evaluate(() => __move.lastClick);
            const registered = (lc?.n ?? 0) > clicksBefore && lc.hit && Math.hypot(lc.hit.point[0] - pick.point[0], lc.hit.point[2] - pick.point[2]) < 0.06;
            await page.waitForFunction(() => __move.state().route === null, null, { timeout: 30000 }).catch(() => {});
            const st = await page.evaluate(() => __move.state());
            const d = Math.hypot(st.pos[0] - pick.point[0], st.pos[2] - pick.point[2]);
            (touch ? out.touch : out.mouse).push({ k, at: pick.point.map((v) => +v.toFixed(2)), screen: [Math.round(pick.x), Math.round(pick.y)], started: registered, d: +d.toFixed(3), press: await page.evaluate(() => __move.lastPress) });
        }
        if (!touch) {
            // a drag turns the camera and doesn't walk
            const before = await page.evaluate(() => ({ yaw: __move.state().cam.yaw, pos: __move.state().pos }));
            await page.mouse.move(900, 600); await page.mouse.down(); await page.mouse.move(1000, 610, { steps: 8 }); await page.mouse.move(1150, 615, { steps: 8 }); await page.mouse.up();
            await page.waitForTimeout(300);
            const after = await page.evaluate(() => ({ yaw: __move.state().cam.yaw, pos: __move.state().pos, route: __move.state().route, press: __move.lastPress }));
            out.drag = { yawBefore: before.yaw, yawAfter: after.yaw, walked: Math.hypot(after.pos[0] - before.pos[0], after.pos[2] - before.pos[2]), route: after.route, press: after.press };
        }
        await browser.close();
    }
    const okM = out.mouse.every((m) => m.started && m.d < 0.15), okT = out.touch.every((m) => m.started && m.d < 0.15);
    const okD = out.drag && Math.abs(out.drag.yawAfter - out.drag.yawBefore) > 5 && out.drag.walked < 0.01 && out.drag.route === null;
    report.runs.input = out;
    const M = report.runs.marks?.marks ?? (report.runs.marks = { marks: {} }).marks;
    M['M6.4'] = { pass: okM && okT && okD, value: `mouse clicks ${out.mouse.filter((m) => m.started && m.d < 0.15).length}/${out.mouse.length}; drag turned the camera ${(out.drag.yawAfter - out.drag.yawBefore).toFixed(1)} deg and walked ${out.drag.walked.toFixed(3)} m; touch taps ${out.touch.filter((m) => m.started && m.d < 0.15).length}/${out.touch.length}`, bar: 'clicks walk, a drag turns the camera only, 10 of 10 taps walk' };
    console.log(M['M6.4'].pass ? 'PASS' : 'FAIL', 'M6.4', M['M6.4'].value);
    save();
}

// ------------------------------------------------------------------------------------------- cost
if (ONLY.has('cost')) {
    let res = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        const { browser, page } = await openPage(chromium, { query: '?mode=live&ferry=sail' });
        await page.evaluate(() => {
            __move.live({ ferry: 'sail' }, 'deck-aft');
            let k = 0;
            const legs = [[1, 0], [0, -1], [1, 0], [0, 1], [-1, 0], [0, -1]];
            __move.autoplay = (ctx) => { k++; const d = legs[Math.floor(k / 90) % legs.length]; return { keysLocal: d }; };
        });
        await page.waitForTimeout(3000);
        await page.evaluate(() => __move.cost().length);
        const t0 = await page.evaluate(() => performance.now());
        await page.waitForTimeout(20000);
        const c = await page.evaluate((t0) => __move.cost().filter((x) => x.at > t0), t0);
        const ms = c.map((x) => x.ms).sort((a, b) => a - b);
        const work = c.map((x) => x.engine + x.ms).sort((a, b) => a - b);
        const clock = c.map((x) => x.clock).sort((a, b) => a - b);
        const gaps = []; for (let i = 1; i < c.length; i++) gaps.push(c[i].at - c[i - 1].at);
        gaps.sort((a, b) => a - b);
        const q = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(p * arr.length))];
        res = { frames: c.length, cpuP50: +q(ms, 0.5).toFixed(3), cpuP95: +q(ms, 0.95).toFixed(3), cpuMax: +ms.at(-1).toFixed(3),
            workP50: +q(work, 0.5).toFixed(2), workP95: +q(work, 0.95).toFixed(2), workUnder17: +(work.filter((g) => g <= 17).length / work.length).toFixed(4),
            clockP50: +q(clock, 0.5).toFixed(2), clockP95: +q(clock, 0.95).toFixed(2), clockMax: +clock.at(-1).toFixed(2), clockUnder17: +(clock.filter((g) => g <= 17).length / clock.length).toFixed(4),
            frameP50: +q(gaps, 0.5).toFixed(2), frameP95: +q(gaps, 0.95).toFixed(2), under17: +(gaps.filter((g) => g <= 17).length / gaps.length).toFixed(4), under20: +(gaps.filter((g) => g <= 20).length / gaps.length).toFixed(4), load: load() };
        await browser.close();
        console.log('cost', JSON.stringify(res));
        const okNow = res.cpuP95 <= 1.0 && res.workUnder17 >= 0.95 && res.clockUnder17 >= 0.95;
        if (okNow || parseFloat(res.load.replace(/[{}]/g, '').trim().split(/\s+/)[0]) >= 8) break;
    }
    report.runs.cost = res;
    const M = report.runs.marks?.marks ?? (report.runs.marks = { marks: {} }).marks;
    M['M8.3'] = { pass: res.cpuP95 <= 1.0 && res.workUnder17 >= 0.95 && res.clockUnder17 >= 0.95, value: `controller, camera and physics ${res.cpuP50} ms a frame (95th ${res.cpuP95}, worst ${res.cpuMax}); the frame's work (engine update and render plus ours) ${res.workP50} ms (95th ${res.workP95}), ${(res.workUnder17 * 100).toFixed(1)}% at 17 ms or less; the browser's frame clock ${res.clockP50} ms (95th ${res.clockP95}, longest ${res.clockMax}), ${(res.clockUnder17 * 100).toFixed(1)}% at 17 ms or less; not judged, the time between the page's frame callbacks ${res.frameP50} ms (95th ${res.frameP95}), ${(res.under17 * 100).toFixed(1)}% at 17 ms or less, ${(res.under20 * 100).toFixed(1)}% at 20 ms or less; load ${res.load}`, bar: 'CPU 95th at most 1.0 ms; the frame takes 17 ms or less on 95% of frames (its work, and the browser frame clock)' };
    save();
}

// ------------------------------------------------------------------------------------------- films
if (ONLY.has('films')) {
    const names = opt('films', 'steps-slopes,ledges-jumps,trellis,barrel,clicks,ferry,dock').split(',');
    report.films = report.films ?? {};
    for (const name of names) {
        const { browser, page } = await openPage(chromium);
        const dir = path.join(OUT, 'frames', name);
        fs.rmSync(dir, { recursive: true, force: true });
        fs.mkdirSync(dir, { recursive: true });
        await page.evaluate((n) => __move.film(n), name);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        let n = 0;
        const t0 = Date.now();
        for (;;) {
            const more = await page.evaluate(() => new Promise((r) => { const m = __move.filmStep(); if (!m) return r(false); requestAnimationFrame(() => requestAnimationFrame(() => r(true))); }));
            if (!more) break;
            await page.screenshot({ path: path.join(dir, `${String(n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 90 });
            n++;
        }
        const filmLog = await page.evaluate(() => __move.filmLog);
        await browser.close();
        const mp4 = path.join(FILM_DIR, `${name}.mp4`);
        execFileSync('/opt/homebrew/bin/ffmpeg', ['-y', '-v', 'error', '-framerate', '60', '-i', path.join(dir, '%05d.jpg'), '-vf', 'scale=1920:1080:flags=lanczos:in_range=full:out_range=limited,format=yuv420p', '-color_range', 'tv', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-r', '60', '-movflags', '+faststart', mp4]);
        let shake = null;
        try { shake = execFileSync(path.join(process.env.HOME, '.local/opt/coacd-1.0.14/bin/python'), ['-I', path.join(process.env.HOME, '.claude/skills/build-checks/scripts/shake.py'), mp4, '--json']).toString(); }
        catch (e) { shake = (e.stdout ?? '').toString() || String(e); }
        let shakeJson = null; try { shakeJson = JSON.parse(shake); } catch { shakeJson = { raw: shake }; }
        const m = measure(filmLog.map((f) => ({ position: { x: f.cam[0], y: f.cam[1], z: f.cam[2] }, target: { x: f.look[0], y: f.look[1], z: f.look[2] }, fov: 57 })), { cutStep: 1.0 });
        const vis = filmLog.map((f) => f.vis);
        report.films[name] = {
            file: mp4, frames: n, seconds: +(n / 60).toFixed(2), captureS: Math.round((Date.now() - t0) / 1000), shake: shakeJson,
            camera: { mostTurnDegPerFrame: +(m.worst.turn.value ?? 0).toFixed(3), mostJoltUnits: +(m.worst.jolt.value ?? 0).toFixed(5), cuts: m.cuts.length, maxRollDeg: +(Math.max(...filmLog.map((f) => Math.abs(f.roll))) * 180 / Math.PI).toFixed(5) },
            childSeen30: +(vis.filter((v) => v >= 0.3).length / vis.length).toFixed(5), deepestMm: +(Math.max(...filmLog.map((f) => f.depth)) * 1000).toFixed(3),
        };
        fs.writeFileSync(path.join(OUT, `film-${name}.json`), JSON.stringify(filmLog));
        console.log('film', name, JSON.stringify(report.films[name]).slice(0, 600));
        fs.rmSync(dir, { recursive: true, force: true });
        save();
    }
}

// ------------------------------------------------------------------------------------------- WebKit (a note for the Safari copy)
if (ONLY.has('webkit')) {
    try {
        const { browser, page, log, info } = await openPage(webkit);
        const r = info.failed ? null : await page.evaluate(() => { const x = __move.run('ferry-stand-sail'); return { result: x.result, ms: x.ms }; });
        if (!info.failed) { await page.evaluate(() => { __move.live({ ferry: 'gentle' }, 'deck-aft'); __move.show(60); }); await page.waitForTimeout(1500); await page.screenshot({ path: path.join(FILM_DIR, 'webkit-ferry.jpg'), type: 'jpeg', quality: 88 }); }
        report.webkit = { version: browser.version(), info, standOnSailingDeck: r, log };
        console.log('webkit', JSON.stringify(report.webkit).slice(0, 500));
        await browser.close();
    } catch (e) { report.webkit = { error: String(e) }; console.log('webkit error', String(e)); }
    save();
}
// M0.2: the ammo files are PlayCanvas's own, from this page's files; nothing went to another address; no errors
{
    const want = { 'ammo.wasm.js': '8481c5250507d3f2c0cecff7cc55a34727f52f96590a2304556a43ca4cf4e0b3', 'ammo.wasm.wasm': 'de36b300b25d244a79ae56ef0e7fee5efe2a3281f346a134945eef0b2fbaa5d8' };
    const got = Object.fromEntries(Object.keys(want).map((f) => [f, sha(path.join(here, 'vendor', 'ammo', f))]));
    const shaOk = Object.keys(want).every((f) => want[f] === got[f]);
    const chromeLogs = report.logs.filter((l) => l.browser === 'chromium');
    const outside = chromeLogs.flatMap((l) => l.log.outside), missing = chromeLogs.flatMap((l) => l.log.missing.filter((m) => !m.endsWith('/favicon.ico')));
    const errs = chromeLogs.flatMap((l) => [...l.log.pageErrors, ...l.log.consoleErrors]);
    const M = report.runs.marks?.marks ?? (report.runs.marks = { marks: {} }).marks;
    M['M0.2'] = { pass: shaOk && outside.length === 0 && missing.length === 0 && errs.length === 0, value: `ammo files ${shaOk ? 'match' : 'DIFFER from'} PlayCanvas v2.24.0's; ${chromeLogs.length} page loads: ${outside.length} requests to other addresses, ${missing.length} missing files, ${errs.length} page or console errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`, bar: 'the two files named; nothing to other addresses; no errors' };
    console.log(M['M0.2'].pass ? 'PASS' : 'FAIL', 'M0.2', M['M0.2'].value);
}
report.finished = new Date().toISOString();
save();
console.log('results:', path.join(OUT, 'results.json'));
