// Engine proof 5 in Safari: the Safari app as installed, which nothing on this Mac drives (the direction, section 8:
// Safari's remote automation stays off). This opens the three other tabs and then the page with `open -a Safari`;
// the page plays the whole sequence itself and sends its numbers to this run's server, while the samplers record
// the GPU time and memory macOS counts for Safari's own processes. At the end the page goes to done.html, so it
// stops drawing; the tabs stay open in Safari.
//
//   node engine-tests/frametime/run-safari.mjs [--soak 1800] [--window 60] [--windows 3] [--port 5405] [--name NAME]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.mjs';
import { startSamplers, conditions, loadavg, responsibleFor } from './samplers.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const get = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const soak = Number(get('--soak', '1800'));
const windowS = Number(get('--window', '60'));
const windows = Number(get('--windows', '3'));
const port = Number(get('--port', '5405'));
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const name = get('--name', `safari-${stamp}`);
const dir = join(resolve(get('--out', join(HERE, 'out', 'runs'))), name);
mkdirSync(dir, { recursive: true });
const log = (...a) => console.log(`[${new Date().toLocaleTimeString('en-US')}] ${a.join(' ')}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const safariVersion = (() => { try { return execFileSync('/usr/bin/defaults', ['read', '/Applications/Safari.app/Contents/Info.plist', 'CFBundleShortVersionString'], { encoding: 'utf8' }).trim(); } catch { return null; } })();
const runInfo = { name, browser: 'safari', safari_version: safariVersion, soak, window: windowS, windows, started: Date.now(), conditions_before: conditions() };
const safariRunningBefore = (() => { try { execFileSync('/usr/bin/pgrep', ['-x', 'Safari']); return true; } catch { return false; } })();
runInfo.safari_running_before = safariRunningBefore;
log(`run ${name}: soak ${soak} s, ${windows} windows of ${windowS} s in Safari ${safariVersion}; Safari already open: ${safariRunningBefore}; load ${runInfo.conditions_before.loadavg}`);

const frontApp = () => { try { return (execFileSync('/usr/bin/lsappinfo', ['info', '-only', 'name', execFileSync('/usr/bin/lsappinfo', ['front'], { encoding: 'utf8' }).trim()], { encoding: 'utf8' }).match(/"([^"]+)"/) || [])[1] || null; } catch { return null; } };
const quietMinutes = Number(get('--quiet-minutes', '0'));
const deadline = get('--deadline', null) ? new Date(get('--deadline', null)).getTime() : Infinity;
/** The input device behind the latest "user is active" tickle (pmset), or null when it isn't a person's input. */
const lastInput = () => {
    try {
        const out = execFileSync('/usr/bin/pmset', ['-g', 'assertions'], { encoding: 'utf8' });
        const lines = out.split('\n').filter((l) => /UserIsActive/.test(l) && /iohideventsystem\.queue\.tickle/.test(l));
        for (const l of lines) {
            // "[id] HH:MM:SS UserIsActive ... product:NAME eventType": the tickle's age, and the device
            const age = (l.match(/\]\s+(\d+):(\d+):(\d+)\s+UserIsActive/) || []).slice(1).map(Number);
            const prod = (l.match(/product:(.+?) eventType/) || [])[1] || '';
            const seconds = age.length === 3 ? age[0] * 3600 + age[1] * 60 + age[2] : Infinity;
            // the headset dongle ticks by itself every minute or so: not a person
            if (seconds < 30 && prod && !/jabra/i.test(prod)) return prod;
        }
        return null;
    } catch { return null; }
};
if (quietMinutes > 0) {
    // Safari has to be in front for the whole run (a covered window isn't drawn), so the run waits until nobody
    // seems to be using the screen: no keyboard or mouse input and the same app in front for quietMinutes
    let app = frontApp(), since = Date.now();
    log(`waiting for a quiet screen: ${quietMinutes} min with no input and no app switch (front now: ${app})`);
    for (;;) {
        await wait(5000);
        const now = frontApp();
        const input = lastInput();
        if (now !== app) { log(`front app changed: ${app} -> ${now}`); app = now; since = Date.now(); }
        else if (input) { if (Date.now() - since > 60000) log(`input from ${input}`); since = Date.now(); }
        if (Date.now() - since >= quietMinutes * 60000) break;
        if (Date.now() > deadline) { log('deadline reached before a quiet screen'); process.exit(3); }
    }
    runInfo.quiet_wait = { front_app: app, quiet_minutes: quietMinutes, started_at: Date.now() };
    log(`quiet for ${quietMinutes} min (front: ${app}); starting`);
}
const server = await startServer({ port, out: join(HERE, 'out') });
const openInSafari = (url) => execFileSync('/usr/bin/open', ['-a', 'Safari', url]);
const safariPid = () => { try { return Number(execFileSync('/usr/bin/pgrep', ['-x', 'Safari'], { encoding: 'utf8' }).trim().split('\n')[0]); } catch { return null; } };
const safariProcs = () => {
    const pid = safariPid();
    if (!pid) return [];
    const kids = responsibleFor(pid).map((p) => ({ pid: p.pid, type: /WebContent/.test(p.name + p.path) ? 'webcontent' : /\.GPU/.test(p.name + p.path) ? 'gpu' : /Networking/.test(p.name + p.path) ? 'network' : (p.pid === pid ? 'browser' : 'other') }));
    if (!kids.some((k) => k.pid === pid)) kids.unshift({ pid, type: 'browser' });
    return kids;
};

let samplers = null;
let result = null;
try {
    const finished = new Promise((resolveFinal) => {
        server.onReport(({ run, kind, body }) => {
            if (run !== name) return;
            if (kind === 'final' || kind === 'failed' || kind === 'reloaded' || kind === 'void') resolveFinal({ kind, body });
            if (kind === 'visibility') log(`the page is ${JSON.parse(body).state} (phase ${JSON.parse(body).phase})`);
            if (kind === 'unload') log(`the page unloaded: ${body}`);
            if (kind === 'header') { const h = JSON.parse(body); log(`page started: ${h.device?.adapter}, WebGPU ${h.device?.isWebGPU}, canvas ${h.env?.canvas_px}, window ${h.env?.window}, screen ${h.env?.screen}, pixel ratio ${h.env?.devicePixelRatio}`); }
            if (kind === 'progress') {
                const b = JSON.parse(body);
                log(`soak minute ${b.minute}: frames ${b.frames}, p50 ${b.interval?.p50?.toFixed(2)} p95 ${b.interval?.p95?.toFixed(2)} p99 ${b.interval?.p99?.toFixed(2)} ms, under17 ${(b.gate?.under17 * 100).toFixed(2)}% under20 ${(b.gate?.under20 * 100).toFixed(2)}%, on time ${(b.snapped?.on_time * 100).toFixed(2)}%, cpu p95 ${b.cpu?.p95?.toFixed(2)}, load ${loadavg()?.[0]}`);
            }
            if (kind === 'phase') log(`phase ${JSON.parse(body).name}`);
            if (kind === 'window') {
                const w = JSON.parse(body);
                log(`window ${w.name}: p50 ${w.interval?.p50?.toFixed(2)} p95 ${w.interval?.p95?.toFixed(2)} p99 ${w.interval?.p99?.toFixed(2)} ms, under17 ${(w.gate.under17 * 100).toFixed(2)}% under20 ${(w.gate.under20 * 100).toFixed(2)}% pass ${w.gate.pass}${w.snapped ? `, on time ${(w.snapped.on_time * 100).toFixed(2)}% (refresh ${w.snapped.refresh_ms.toFixed(2)})` : ''}, on screen ${w.on_screen?.all_inside_every_check}`);
            }
        });
    });
    // the three other tabs first, then the page, so the page is the front tab
    for (const t of ['article', 'gallery', 'animation']) {
        openInSafari(`${server.tabsOrigin}/tabs/${t}.html`);
        await wait(safariRunningBefore ? 1500 : 4000);
    }
    // the bare page's own timing first (the control: how steady Safari's frame timestamps are with nothing to draw)
    const rafDone = new Promise((r) => server.onReport(({ run, kind, body }) => { if (run === `${name}-raf` && kind === 'raf') r(JSON.parse(body)); }));
    openInSafari(`${server.origin}/page/raf.html?auto=1&run=${encodeURIComponent(name)}-raf`);
    const raf = await Promise.race([rafDone, wait(40000).then(() => null)]);
    runInfo.bare_page = raf ? { n: raf.n, p50: raf.p50, p95: raf.p95, p99: raf.p99, under17: raf.under17, under20: raf.under20, screen: raf.screen, window: raf.window, dpr: raf.dpr } : null;
    log(raf ? `bare page: p50 ${raf.p50.toFixed(2)} p95 ${raf.p95.toFixed(2)} p99 ${raf.p99.toFixed(2)} ms, under17 ${(raf.under17 * 100).toFixed(2)}%, screen ${raf.screen}, window ${raf.window}` : 'bare page: no report in 40 s');
    if (raf) writeFileSync(join(dir, 'bare-page.json'), JSON.stringify(raf));
    const url = `${server.origin}/?run=${encodeURIComponent(name)}&mode=gate&soak=${soak}&window=${windowS}&windows=${windows}`;
    runInfo.url = url;
    openInSafari(url);
    runInfo.page_opened = Date.now();
    // Safari's processes (the graphics process for the GPU time), once the page has its WebGPU device
    await Promise.race([new Promise((r) => server.onReport(({ run, kind }) => { if (run === name && (kind === 'header' || kind === 'failed')) r(); })), wait(120000)]);
    const procs = safariProcs();
    runInfo.processes = procs;
    const gpu = procs.filter((p) => p.type === 'gpu').map((p) => p.pid);
    log(`Safari ${safariPid()}, graphics process ${gpu.join(',') || 'none found'}, ${procs.length} processes`);
    samplers = startSamplers(dir, { gpuPids: gpu, memory: { procs: safariProcs } });
    let lastFront = frontApp();
    runInfo.front_app_changes = [];
    const frontWatch = setInterval(() => { const f = frontApp(); if (f !== lastFront) { runInfo.front_app_changes.push({ t: Date.now(), from: lastFront, to: f }); log(`front app: ${lastFront} -> ${f}`); lastFront = f; } }, 5000);
    const timeout = wait((soak + 20 * 60) * 1000).then(() => ({ kind: 'timeout' }));
    result = await Promise.race([finished, timeout]);
    clearInterval(frontWatch);
    log(`page finished: ${result.kind}`);
} finally {
    if (samplers) runInfo.sampler_errors = await samplers.stop();
    runInfo.finished = Date.now();
    runInfo.conditions_after = conditions();
    await wait(3000);         // the page's last report and its move to done.html
    await server.close();
    writeFileSync(join(dir, 'run.json'), JSON.stringify(runInfo, null, 2));
    const rep = join(HERE, 'out', 'reports', name);
    for (const k of ['header', 'phase', 'progress', 'window', 'segment', 'final', 'failed', 'unload', 'reloaded', 'raf', 'visibility', 'void']) {
        const f = join(rep, `${k}.jsonl`);
        if (existsSync(f)) writeFileSync(join(dir, `${k}.jsonl`), readFileSync(f));
    }
    log(`run folder ${dir}`);
}
if (!result || result.kind !== 'final') process.exitCode = 1;
