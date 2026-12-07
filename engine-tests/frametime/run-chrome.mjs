// Engine proof 5 in Chrome: Google Chrome as installed, started by Playwright with a new empty profile, as
// the kit's measured runs were (kit/harness/node/driver/launch.mjs): one headed window on the main display,
// sized so the page is 1600 x 900 CSS pixels at pixel ratio 2; Playwright's three anti-throttling switches
// taken off, so Chrome runs as shipped; the three other tabs opened first in the same window, the page last.
// The page plays the whole sequence itself (page/main.js); this waits for its final report while the samplers
// record the GPU time and memory macOS counts (samplers.mjs).
//
//   node engine-tests/frametime/run-chrome.mjs [--soak 1800] [--window 60] [--windows 3] [--port 5405]
//        [--channel chrome|chromium] [--headless] [--price] [--out DIR] [--name NAME]
//
// --price: the uncapped pricing run (mode=price, frame-rate limits off: --disable-gpu-vsync
//          --disable-frame-rate-limit), headless, no other tabs.
import { chromium, webkit } from 'playwright';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { startServer } from './server.mjs';
import { startSamplers, conditions, loadavg } from './samplers.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

/** This run's Chrome processes from the process table: [{ pid, ppid, type }]. */
function chromeProcesses(profileDir) {
    const rows = execFileSync('/bin/ps', ['-axww', '-o', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n');
    const all = rows.map((r) => { const m = r.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/); return m ? { pid: +m[1], ppid: +m[2], cmd: m[3] } : null; }).filter(Boolean);
    const main = all.find((p) => p.cmd.includes(`--user-data-dir=${profileDir}`) && !p.cmd.includes('--type='));
    if (!main) return [];
    const out = [{ pid: main.pid, ppid: main.ppid, type: 'browser' }];
    const kids = (pid) => all.filter((p) => p.ppid === pid);
    const walk = (pid) => { for (const k of kids(pid)) { const t = (k.cmd.match(/--type=([a-z-]+)/) || [])[1] || 'other'; out.push({ pid: k.pid, ppid: k.ppid, type: t }); walk(k.pid); } };
    walk(main.pid);
    return out;
}
const args = process.argv.slice(2);
const has = (n) => args.includes(n);
const get = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const PRICE = has('--price');
const soak = Number(get('--soak', '1800'));
const windowS = Number(get('--window', '60'));
const windows = Number(get('--windows', '3'));
const port = Number(get('--port', '5405'));
const engine = get('--engine', 'chrome');          // chrome, or webkit (Playwright's WebKit: Safari's engine, headless)
const channel = engine === 'webkit' ? 'webkit' : get('--channel', 'chrome');
const headless = PRICE || has('--headless') || engine === 'webkit';
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const name = get('--name', `${PRICE ? 'price' : engine}-${stamp}`);
const outRoot = resolve(get('--out', join(HERE, 'out', 'runs')));
const dir = join(outRoot, name);
mkdirSync(dir, { recursive: true });
const W = 1600, H = 900, DPR = 2;
const log = (...a) => { const line = `[${new Date().toLocaleTimeString('en-US')}] ${a.join(' ')}`; console.log(line); };

const runInfo = { name, browser: channel, headless, price: PRICE, soak, window: windowS, windows, started: Date.now(), conditions_before: conditions() };
log(`run ${name}: ${PRICE ? 'pricing' : `soak ${soak} s, ${windows} windows of ${windowS} s`} in ${channel}${headless ? ' (headless)' : ''}; load ${runInfo.conditions_before.loadavg}`);

const server = await startServer({ port, out: join(HERE, 'out') });
const profile = join(tmpdir(), `proof-frametime-profile-${name}`);
rmSync(profile, { recursive: true, force: true });
mkdirSync(profile, { recursive: true });

const chromeArgs = ['--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update'];
if (!headless) chromeArgs.push('--window-position=0,40', `--window-size=${W},${H + 120}`);
else chromeArgs.push('--enable-gpu', '--use-angle=metal', `--window-size=${W},${H}`);
if (headless && channel === 'chromium') chromeArgs.push('--enable-unsafe-webgpu');
if (PRICE) chromeArgs.push('--disable-gpu-vsync', '--disable-frame-rate-limit');

/** Playwright WebKit's processes, by their path in Playwright's cache (its XPC services aren't the launcher's own). */
function webkitProcesses() {
    const rows = execFileSync('/bin/ps', ['-axww', '-o', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\n');
    return rows.map((r) => { const m = r.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/); return m ? { pid: +m[1], ppid: +m[2], cmd: m[3] } : null; })
        .filter((p) => p && /ms-playwright\/webkit-/.test(p.cmd))
        .map((p) => ({ pid: p.pid, ppid: p.ppid, type: /WebKit\.GPU/.test(p.cmd) ? 'gpu' : /WebContent/.test(p.cmd) ? 'webcontent' : /Networking/.test(p.cmd) ? 'network' : 'browser' }));
}
const webkitBefore = engine === 'webkit' ? new Set(webkitProcesses().map((p) => p.pid)) : new Set();
let wkBrowser = null;
const context = engine === 'webkit'
    ? await (async () => { wkBrowser = await webkit.launch({ headless: true }); return wkBrowser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR }); })()
    : await chromium.launchPersistentContext(profile, {
    channel,
    headless,
    viewport: headless ? { width: W, height: H } : null,
    ...(headless ? { deviceScaleFactor: DPR } : {}),
    args: chromeArgs,
    // Chrome as shipped: no SwiftShader fallback, and the three anti-throttling switches off (the kit's measured runs)
    ignoreDefaultArgs: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
});
const outside = [];
await context.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.protocol === 'data:') return route.continue();
    outside.push(route.request().url());
    return route.abort();
});

let samplers = null;
let result = null;
try {
    const first = context.pages()[0] || await context.newPage();
    if (engine === 'webkit') {
        runInfo.browser_version = `Playwright WebKit ${wkBrowser.version()}`;
        log(`browser ${runInfo.browser_version}`);
    } else {
        const browserSession = await context.newCDPSession(first);
        const version = await browserSession.send('Browser.getVersion');
        runInfo.browser_version = version.product;
        runInfo.user_agent = version.userAgent;
        log(`browser ${version.product}`);
    }

    // the three other tabs first (not for the pricing run), then the page in a new tab, brought to the front
    let page;
    if (!PRICE) {
        const tabs = ['article', 'gallery', 'animation'];
        await first.goto(`${server.tabsOrigin}/tabs/${tabs[0]}.html`);
        for (const t of tabs.slice(1)) {
            const p = await context.newPage();
            await p.goto(`${server.tabsOrigin}/tabs/${t}.html`);
        }
        page = await context.newPage();
    } else {
        page = first;
    }
    await page.bringToFront();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e.message).slice(0, 300)));
    page.on('crash', () => pageErrors.push('the page crashed'));

    // size the window so the page is exactly 1600 x 900 CSS px (headed)
    if (!headless) {
        const cdp = await context.newCDPSession(page);
        const { windowId } = await cdp.send('Browser.getWindowForTarget');
        await page.goto('about:blank');
        for (let i = 0; i < 4; i++) {
            const inner = await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]);
            const { bounds } = await cdp.send('Browser.getWindowBounds', { windowId });
            if (inner[0] === W && inner[1] === H) break;
            await cdp.send('Browser.setWindowBounds', { windowId, bounds: { left: 0, top: 40, width: bounds.width + (W - inner[0]), height: bounds.height + (H - inner[1]), windowState: 'normal' } });
            await page.waitForTimeout(400);
        }
        const inner = await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio, screen.width, screen.height]);
        const { bounds } = await cdp.send('Browser.getWindowBounds', { windowId });
        runInfo.window = { inner, bounds, windowId };
        const tabsWindows = [];
        for (const p of context.pages()) {
            const s = await context.newCDPSession(p);
            try { tabsWindows.push((await s.send('Browser.getWindowForTarget')).windowId); } catch { /* closed */ }
            await s.detach().catch(() => {});
        }
        runInfo.window.tab_windows = tabsWindows;
        log(`window ${JSON.stringify(bounds)}, page ${inner.join(' x ')}; tabs in windows ${tabsWindows.join(',')}`);
        await cdp.detach().catch(() => {});
    }

    // the browser's processes: the graphics process for the GPU time, the browser for the memory. (A persistent
    // context has no browser-target CDP session, so they come from the process table: the main process is the one
    // started with this run's profile and no --type, the graphics process its child with --type=gpu-process.)
    const mine = () => (engine === 'webkit' ? webkitProcesses().filter((p) => !webkitBefore.has(p.pid)) : chromeProcesses(profile));
    const procs = mine();
    const gpu = procs.filter((p) => p.type === 'gpu-process' || p.type === 'gpu').map((p) => p.pid);
    const browserPid = (procs.find((p) => p.type === 'browser') || {}).pid;
    runInfo.processes = procs;
    log(`gpu process ${gpu.join(',')}, browser ${browserPid}, ${procs.length} processes`);
    samplers = startSamplers(dir, { gpuPids: gpu, memory: { procs: () => mine().map(({ pid, type }) => ({ pid, type })) } });

    // run the page
    const finished = new Promise((resolveFinal) => {
        server.onReport(({ run, kind, body }) => {
            if (run !== name) return;
            if (kind === 'final' || kind === 'failed' || kind === 'reloaded' || kind === 'void') resolveFinal({ kind, body });
            if (kind === 'unload') log(`the page unloaded: ${body}`);
            if (kind === 'progress') {
                const b = JSON.parse(body);
                log(`soak minute ${b.minute}: frames ${b.frames}, p50 ${b.interval?.p50?.toFixed(2)} p95 ${b.interval?.p95?.toFixed(2)} p99 ${b.interval?.p99?.toFixed(2)} ms, under17 ${(b.gate?.under17 * 100).toFixed(2)}% under20 ${(b.gate?.under20 * 100).toFixed(2)}%, on time ${(b.snapped?.on_time * 100).toFixed(2)}%, cpu p95 ${b.cpu?.p95?.toFixed(2)}, load ${loadavg()?.[0]}`);
            }
            if (kind === 'phase') {
                const p = JSON.parse(body);
                log(`phase ${p.name}`);
                if (p.name === 'settle' && !PRICE) {
                    page.screenshot({ path: join(dir, 'busiest-at-settle.png') }).catch(() => {});
                }
            }
            if (kind === 'window' || kind === 'price') {
                const w = JSON.parse(body);
                log(`${kind} ${w.name}: p50 ${w.interval?.p50?.toFixed(2)} p95 ${w.interval?.p95?.toFixed(2)} p99 ${w.interval?.p99?.toFixed(2)} ms${w.gate ? `, under17 ${(w.gate.under17 * 100).toFixed(2)}% under20 ${(w.gate.under20 * 100).toFixed(2)}% pass ${w.gate.pass}` : ''}${w.snapped ? `, on time ${(w.snapped.on_time * 100).toFixed(2)}% (refresh ${w.snapped.refresh_ms.toFixed(2)})` : ''}${w.gpu ? `, gpu p50 ${w.gpu.p50?.toFixed(2)} p95 ${w.gpu.p95?.toFixed(2)}` : ''}${w.on_screen ? `, on screen ${w.on_screen.all_inside_every_check}` : ''}`);
            }
        });
    });
    const url = `${server.origin}/?run=${encodeURIComponent(name)}&mode=${PRICE ? 'price&cap=0' : 'gate'}&soak=${soak}&window=${windowS}&windows=${windows}${PRICE ? '' : '&hold=0'}`;
    runInfo.url = url;
    runInfo.page_started = Date.now();
    await page.goto(url);
    // which tabs Chrome counts as visible (only the front one should be: the other tabs open behind it)
    await page.waitForTimeout(2000);
    runInfo.tab_visibility = [];
    for (const p of context.pages()) runInfo.tab_visibility.push({ url: p.url().replace(/\?.*/, ''), state: await p.evaluate(() => document.visibilityState).catch(() => 'unknown') });
    log(`tabs: ${runInfo.tab_visibility.map((t) => `${t.url.split('/').pop() || 'page'} ${t.state}`).join(', ')}`);
    const limitMs = (PRICE ? 15 * 60 : soak + 20 * 60) * 1000;
    const timeout = new Promise((r) => setTimeout(() => r({ kind: 'timeout' }), limitMs));
    result = await Promise.race([finished, timeout]);
    runInfo.page_errors = pageErrors;
    log(`page finished: ${result.kind}`);
    if (!PRICE) await page.screenshot({ path: join(dir, 'busiest-at-end.png') }).catch(() => {});
} finally {
    if (samplers) runInfo.sampler_errors = await samplers.stop();
    runInfo.outside_requests = outside;
    runInfo.finished = Date.now();
    runInfo.conditions_after = conditions();
    await context.close().catch(() => {});
    if (wkBrowser) await wkBrowser.close().catch(() => {});
    await server.close();
    rmSync(profile, { recursive: true, force: true });
    writeFileSync(join(dir, 'run.json'), JSON.stringify(runInfo, null, 2));
    // the page's reports for this run, beside the samplers
    const rep = join(HERE, 'out', 'reports', name);
    for (const k of ['header', 'phase', 'progress', 'window', 'segment', 'final', 'failed', 'price', 'unload', 'reloaded']) {
        const f = join(rep, `${k}.jsonl`);
        if (existsSync(f)) writeFileSync(join(dir, `${k}.jsonl`), readFileSync(f));
    }
    log(`run folder ${dir}`);
}
if (!result || result.kind !== 'final') process.exitCode = 1;
