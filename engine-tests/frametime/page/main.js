// Engine proof 5, the page: boots PlayCanvas on WebGPU only, builds the busiest scene and plays the whole
// measuring sequence by itself (so the real Safari app, which nothing drives, runs it the same way Chrome
// does), sending its numbers to the proof's server as it goes. Its address's switches:
//
//   run=ID         the name the reports are filed under
//   mode=gate      warm-up, the soak, three measured windows, then the GPU timer's windows at the top and the
//                  lowest tier (the default)
//   mode=price     uncapped feature pricing (Chrome started with its frame-rate limits off): every feature off in
//                  turn at the top tier, then the lowest tier
//   mode=look      no sequence: the scene plays and waits (pictures)
//   soak=S         the soak's seconds (default 1800)
//   window=S       each measured window's seconds (default 60); windows=N how many (default 3)
//   cap=0          draw in every callback (only with mode=price)
//   hold=0         don't go to done.html at the end
import * as pc from 'playcanvas';
import { Probe, stats } from './probe.js';
import { Scene, FRAMINGS, CAST } from './scene.js';

const params = new URLSearchParams(location.search);
const RUN = (params.get('run') || `run-${Date.now()}`).replace(/[^a-zA-Z0-9._-]/g, '_');
const MODE = params.get('mode') || 'gate';
const SOAK = Number(params.get('soak') ?? 1800);
const WINDOW = Number(params.get('window') ?? 60);
const WINDOWS = Number(params.get('windows') ?? 3);
const CAP = params.get('cap') !== '0';

const FT = (window.__ft = { run: RUN, mode: MODE, ready: false, phase: 'boot', errors: [], events: [], done: false });
const event = (what, more = {}) => { const e = { t: Date.now(), what, ...more }; FT.events.push(e); return e; };
addEventListener('error', (e) => FT.errors.push({ t: Date.now(), what: 'page error', text: String(e.message).slice(0, 400) }));
addEventListener('unhandledrejection', (e) => FT.errors.push({ t: Date.now(), what: 'unhandled', text: String(e.reason && (e.reason.stack || e.reason.message) || e.reason).slice(0, 600) }));
// A run needs its tab in front the whole time (a covered or background tab isn't drawn): the page says so at once,
// and a tab hidden for more than 10 s voids its run and stops drawing, so an abandoned tab never plays on.
let hiddenTimer = null;
document.addEventListener('visibilitychange', () => {
    const state = document.visibilityState;
    event('visibility', { state });
    post('visibility', { run: RUN, t: Date.now(), state, phase: FT.phase });
    if (state === 'hidden' && !FT.done && !hiddenTimer) {
        hiddenTimer = setTimeout(async () => {
            if (document.visibilityState !== 'hidden' || FT.done) { hiddenTimer = null; return; }
            FT.void = true;
            await post('void', { run: RUN, t: Date.now(), why: 'the tab was hidden for more than 10 s', phase: FT.phase });
            try { FT.app && FT.app.destroy(); } catch { /* already gone */ }
            location.replace('/done.html');
        }, 10000);
    } else if (state === 'visible' && hiddenTimer) {
        clearTimeout(hiddenTimer);
        hiddenTimer = null;
    }
});
const keepError = console.error.bind(console);
console.error = (...a) => { FT.errors.push({ t: Date.now(), what: 'console.error', text: a.map(String).join(' ').slice(0, 400) }); keepError(...a); };

async function post(kind, body) {
    try {
        await fetch(`/report?run=${encodeURIComponent(RUN)}&kind=${kind}`, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
    } catch (err) {
        FT.errors.push({ t: Date.now(), what: 'report failed', text: String(err).slice(0, 200) });
    }
}

const sleepFrames = (app, seconds) => new Promise((resolve) => {
    const end = performance.now() + seconds * 1000;
    const check = () => { if (performance.now() >= end) { app.off('frameend', check); resolve(); } };
    app.on('frameend', check);
});

function title(text) {
    document.title = `proof 5 ${MODE}: ${text}`;
}

async function boot() {
    const canvas = document.getElementById('c');
    if (!navigator.gpu) throw new Error('this browser has no navigator.gpu');
    const asked = [pc.DEVICETYPE_WEBGPU];
    const device = await pc.createGraphicsDevice(canvas, { deviceTypes: asked, antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!device.isWebGPU || device.deviceType !== pc.DEVICETYPE_WEBGPU) throw new Error(`the engine drew on ${device.deviceType}, not WebGPU`);
    device.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const options = new pc.AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem, pc.AnimComponentSystem];
    options.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler, pc.AnimClipHandler, pc.AnimStateGraphHandler];
    const app = new pc.AppBase(canvas);
    app.init(options);
    // the canvas keeps its CSS size (1600 x 900), drawn at the pixel ratio
    app.setCanvasFillMode(pc.FILLMODE_NONE, 1600, 900);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    const info = device.gpuAdapter && device.gpuAdapter.info;
    const dev = {
        isWebGPU: device.isWebGPU === true,
        deviceType: device.deviceType,
        adapter: info ? [info.vendor, info.architecture, info.description].filter(Boolean).join(' ') : 'unknown',
        engine: `${pc.version} (${pc.revision})`,
        timestampQuery: device.supportsTimestampQuery === true,
        crossOriginIsolated: window.crossOriginIsolated === true,
        devicePixelRatio: window.devicePixelRatio,
        maxPixelRatio: device.maxPixelRatio
    };
    let lost = 0;
    device.on('devicelost', () => { lost++; event('devicelost'); });
    device.on('devicerestored', () => event('devicerestored'));
    return { app, device, dev, lost: () => lost };
}

function environment(device, probe) {
    return {
        userAgent: navigator.userAgent,
        screen: [screen.width, screen.height],
        screenAvail: [screen.availWidth, screen.availHeight],
        window: [innerWidth, innerHeight],
        canvas_css: [device.clientRect.width, device.clientRect.height],
        canvas_px: [device.width, device.height],
        devicePixelRatio: window.devicePixelRatio,
        refresh_ms: probe.refreshMs(),
        hardwareConcurrency: navigator.hardwareConcurrency,
        timeOrigin: performance.timeOrigin
    };
}

/** A run's page is started once: a reload (or a second start) is reported and the page stops (mark F5). */
function firstStart() {
    const nav = performance.getEntriesByType('navigation')[0];
    const navType = nav ? nav.type : 'unknown';
    let before = null;
    try { before = sessionStorage.getItem(`ft-${RUN}`); sessionStorage.setItem(`ft-${RUN}`, String(Date.now())); } catch { /* no storage: count on the navigation type */ }
    return { navType, startedBefore: before };
}

addEventListener('pagehide', (e) => {
    try { navigator.sendBeacon(`/report?run=${encodeURIComponent(RUN)}&kind=unload`, JSON.stringify({ t: Date.now(), phase: FT.phase, persisted: e.persisted, done: FT.done })); } catch { /* nothing to do */ }
});

async function main() {
    title('loading');
    const started = Date.now();
    const start = firstStart();
    if (start.startedBefore || start.navType === 'reload') {
        FT.failed = `the page was loaded again (${start.navType}; first started ${start.startedBefore})`;
        document.getElementById('fail').textContent = 'This speed-test tab was reloaded, so its run stops here. It can be closed.';
        title('reloaded: stopped');
        await post('reloaded', { run: RUN, t: Date.now(), ...start });
        return;
    }
    const { app, device, dev, lost } = await boot();
    const probe = new Probe(app, device);
    probe.cap = CAP;
    probe.install();
    const scene = new Scene(app, device);
    await scene.load((step) => title(`loading ${step}`));
    scene.build();
    app.on('update', (dt) => scene.update(dt));
    app.start();
    FT.app = app; FT.scene = scene; FT.probe = probe; FT.device = device;
    await sleepFrames(app, 1);
    const env = environment(device, probe);
    const header = { run: RUN, mode: MODE, cap: CAP, started, device: dev, env, load_seconds: Math.round(scene.loadSeconds * 100) / 100, counts: scene.counts(), cast: CAST.map((c) => ({ id: c.id, standin: c.standin || null, file: c.file, height: c.height || c.built || null })) };
    FT.header = header;
    FT.ready = true;
    await post('header', header);

    if (MODE === 'look') { title('look'); return; }
    if (MODE === 'price') return price(app, device, probe, scene, header, lost);
    return gateRun(app, device, probe, scene, header, lost);
}

async function phase(name, more = {}) {
    FT.phase = name;
    if (FT.probe) FT.probe.phaseName = name;
    title(name);
    const e = event('phase', { name, ...more });
    await post('phase', e);
}

/** Which characters are in the picture, checked every second while `seconds` pass. */
async function watchOnScreen(app, scene, seconds) {
    const checks = [];
    const end = performance.now() + seconds * 1000;
    let next = 0;
    await new Promise((resolve) => {
        const tick = () => {
            const now = performance.now();
            if (now >= next) {
                const o = scene.onScreen();
                checks.push({ t: Date.now(), out: o.filter((c) => !c.inside).map((c) => c.id) });
                next = now + 1000;
            }
            if (now >= end) { app.off('frameend', tick); resolve(); }
        };
        app.on('frameend', tick);
    });
    return { checks: checks.length, all_inside_every_check: checks.every((c) => c.out.length === 0), missing: [...new Set(checks.flatMap((c) => c.out))] };
}

async function gateRun(app, device, probe, scene, header, lost) {
    const report = { ...header, phases: [], soak_blocks: [], windows: [], gpu: [], on_screen: {} };
    // warm-up: shaders built, everything drawn once from every framing
    await phase('warm');
    probe.startSegment('warm');
    for (const f of ['A', 'B', 'C', 'D', 'A']) { scene.moveCamera(FRAMINGS[f], 2); await sleepFrames(app, 4); }
    // the lowest tier's settings drawn once too, so switching to it later builds no shader mid-run
    scene.applyTier('lowest');
    await sleepFrames(app, 4);
    scene.applyTier('top');
    await sleepFrames(app, 4);
    report.phases.push(probe.summary(probe.endSegment()));
    report.on_screen.framings = {};
    for (const f of ['A', 'B', 'C', 'D']) {
        scene.setView(FRAMINGS[f]); scene.camFrom = null; scene.camT = 1;
        await sleepFrames(app, 0.5);
        report.on_screen.framings[f] = scene.onScreen();
    }
    scene.setView(FRAMINGS.A);

    // the soak: 30 minutes of play, the camera easing between the framings every 30 s (8 s moves)
    await phase('soak', { seconds: SOAK });
    probe.takeBlock();
    const soakStart = performance.now();
    const order = ['B', 'A', 'C', 'D', 'A'];
    let k = 0, nextMove = soakStart + 22000, nextReport = soakStart + 60000;
    probe.startSegment('soak');
    await new Promise((resolve) => {
        const tick = () => {
            const now = performance.now();
            if (now >= nextMove) { scene.moveCamera(FRAMINGS[order[k++ % order.length]], 8); nextMove = now + 30000; }
            if (now >= nextReport) {
                nextReport += 60000;
                const block = { minute: Math.round((now - soakStart) / 60000), ...probe.takeBlock(), gaps: probe.gaps.length, errors: FT.errors.length, lost: lost(), grass_drawn: scene.grass.drawn };
                report.soak_blocks.push(block);
                post('progress', { run: RUN, phase: 'soak', t: Date.now(), ...block });
                title(`soak ${block.minute} of ${Math.round(SOAK / 60)} min`);
            }
            if (now - soakStart >= SOAK * 1000) { app.off('frameend', tick); resolve(); }
        };
        app.on('frameend', tick);
    });
    report.phases.push(probe.summary(probe.endSegment()));
    post('segment', report.phases[report.phases.length - 1]);

    // the measured windows: the busiest framing, everyone on screen, the GPU timer off
    await phase('settle', { framing: 'A' });
    scene.moveCamera(FRAMINGS.A, 3);
    await sleepFrames(app, 5);
    report.env_after_soak = environment(device, probe);
    for (let i = 1; i <= WINDOWS; i++) {
        await phase(`W${i}`, { seconds: WINDOW });
        probe.startSegment(`W${i}`);
        const seen = await watchOnScreen(app, scene, WINDOW);
        const s = probe.summary(probe.endSegment(), { raw: true });
        s.on_screen = seen;
        report.windows.push(s);
        post('segment', s);
        post('window', { run: RUN, name: s.name, interval: s.interval, gate: s.gate, snapped: s.snapped, cpu: s.cpu, on_screen: seen });
    }

    // the same, drawing in every callback (no cap): on a 60 Hz display that is still at most 60 frames a second,
    // and a callback the browser times a little early isn't skipped (what the 15 ms cap does to Chrome's wobbling
    // timestamps on this Mac: the first trial's finding)
    report.windows_every_callback = [];
    probe.cap = false;
    for (let i = 1; i <= WINDOWS; i++) {
        await phase(`U${i}`, { seconds: WINDOW });
        probe.startSegment(`U${i}`);
        const seen = await watchOnScreen(app, scene, WINDOW);
        const s = probe.summary(probe.endSegment(), { raw: true });
        s.on_screen = seen;
        report.windows_every_callback.push(s);
        post('segment', s);
        post('window', { run: RUN, name: s.name, interval: s.interval, gate: s.gate, snapped: s.snapped, cpu: s.cpu, on_screen: seen });
    }
    probe.cap = CAP;

    // the GPU timer's windows: the top tier, then the lowest (drawn at exactly 1280 x 720), warm from the soak
    await phase('G-top', { seconds: WINDOW });
    probe.startSegment('G-top', { gpu: true });
    const seenTop = await watchOnScreen(app, scene, WINDOW);
    const gTop = probe.summary(probe.endSegment(), { raw: true });
    gTop.on_screen = seenTop;
    gTop.tier = scene.tierSettings();
    report.gpu.push(gTop);
    post('segment', gTop);
    scene.applyTier('lowest');
    await phase('settle-lowest');
    await sleepFrames(app, 15);
    await phase('G-lowest', { seconds: WINDOW });
    probe.startSegment('G-lowest', { gpu: true });
    const seenLow = await watchOnScreen(app, scene, WINDOW);
    const gLow = probe.summary(probe.endSegment(), { raw: true });
    gLow.on_screen = seenLow;
    gLow.tier = scene.tierSettings();
    report.gpu.push(gLow);
    post('segment', gLow);
    // the lowest tier's frame times without the timer, for the record
    await phase('W-lowest', { seconds: WINDOW });
    probe.startSegment('W-lowest');
    const seenW = await watchOnScreen(app, scene, WINDOW);
    report.windows_lowest = [probe.summary(probe.endSegment(), { raw: true })];
    report.windows_lowest[0].on_screen = seenW;
    post('segment', report.windows_lowest[0]);
    scene.applyTier('top');

    report.gaps = probe.gaps;
    report.errors = FT.errors;
    report.events = FT.events;
    report.lost = lost();
    report.finished = Date.now();
    report.drawn = probe.drawnCount;
    report.rafs = probe.rafCount;
    await phase('report');
    await post('final', report);
    FT.final = report;
    FT.done = true;
    title('done');
    if (params.get('hold') !== '0') {
        app.destroy();
        location.replace('/done.html');
    }
}

/** Uncapped pricing (mode=price): what each feature costs the chip at the top tier, and the lowest tier. */
async function price(app, device, probe, scene, header, lost) {
    const report = { ...header, configs: [] };
    await phase('warm');
    await sleepFrames(app, 20);
    scene.setView(FRAMINGS.A);
    scene.camFrom = null;
    const configs = [
        ['top', []], ['top-no-grass', ['grass']], ['top-no-shadows', ['shadows']], ['top-no-msaa', ['msaa']],
        ['top-no-bloom', ['bloom']], ['top-no-characters', ['characters']], ['top-no-world', ['world']], ['top-again', []]
    ];
    const measure = async (name, tier) => {
        await phase(name);
        await sleepFrames(app, 6);
        probe.startSegment(name, { gpu: true });
        await sleepFrames(app, 12);
        const s = probe.summary(probe.endSegment());
        s.tier = tier || scene.tierSettings();
        report.configs.push(s);
        post('price', { run: RUN, name, gpu: s.gpu, interval: s.interval, cpu: s.cpu });
    };
    for (const [name, off] of configs) {
        for (const f of off) scene.setFeature(f, false);
        await measure(name);
        for (const f of off) scene.setFeature(f, true);
    }
    scene.applyTier('lowest');
    await measure('lowest');
    scene.setFeature('grass', false); await measure('lowest-no-grass'); scene.setFeature('grass', true);
    scene.applyTier('top');
    report.errors = FT.errors;
    report.events = FT.events;
    report.lost = lost();
    report.finished = Date.now();
    await phase('report');
    await post('final', report);
    FT.final = report;
    FT.done = true;
    title('done');
}

main().catch(async (err) => {
    const text = String(err && (err.stack || err.message) || err);
    FT.errors.push({ t: Date.now(), what: 'main failed', text: text.slice(0, 1200) });
    FT.failed = text;
    document.getElementById('fail').textContent = `The proof page stopped: ${text}`;
    title('failed');
    await post('failed', { run: RUN, error: text, errors: FT.errors, events: FT.events });
});
