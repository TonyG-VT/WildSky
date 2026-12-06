// One driver command's environment and its runs (kit/harness/DESIGN.md §7, §8): the kit data, the build
// server, the tabs server, and for each run its folder, the machine lock, the idle check, its own guard
// proxy, a browser with a fresh profile, the probe's driver binding, the console and network logs, the
// memory sampler, the watch for other work, and the end. Every job (jobs/*.mjs) is built from these.
//
// A run is void only for a harness or machine fault (§7.9): the probe's window checks or a hidden page
// (end.void), other work during the run (conditions.mjs), a check run's browser slowed below the window check's
// frame rate while the conditions show other work (rafSlowVerdict), the window not fitting (launch.mjs), Chrome's GPU not
// drawing in hardware on the Apple GPU right after the navigation or at the end (gpu: SystemInfo.getInfo, launch.mjs
// gpuProblems), or a crash of the harness's own code (any exception here). Everything the build does wrong is an
// error, never a void.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defaults } from '../../lib/paths.mjs';
import { cut, isoNow, ndjsonSink } from '../../lib/util.mjs';
import { GAPS, WAITS } from '../defaults.mjs';
import { loadKit, loadOverrides, num, KitError } from '../kit.mjs';
import { launch, fitWindow, openOtherTabs, windowsOf, crashGpuProcess, headlessChromeUserAgent, gpuInfo, gpuProblems, LaunchError } from '../launch.mjs';
import { exposeDriver } from '../binding.mjs';
import { createRun, recordConsole, endWatcher, buildUrl, readStream, readRafSlow } from '../run.mjs';
import { sampler, lists, MB } from '../memory.mjs';
import { startNetwork, networkLog, writeNdjson } from '../network.mjs';
import { waitIdle, powerAndDisplays, writeConditions, otherWorkWatch, mainDisplay, playwrightWebkitMine, rafSlowVerdict } from '../conditions.mjs';
import { acquire, lockPath } from '../lock.mjs';
import { LOCK_KIND, HEADED, MEASURED, OTHER_TABS } from '../sequences.mjs';
import { startBuild, startTabs, startRunProxy } from '../servers.mjs';
import { sleep } from '../proc.mjs';

export class VoidRun extends Error {
  constructor(why, detail = null) {
    super(why);
    this.name = 'VoidRun';
    this.detail = detail;
  }
}

// The command-level options every job takes (cli.mjs fills them from the flags).
//   build: { name, staged, port, page, plain }
//   kitPath, overridesPath, runsDir, profilesDir, certDir, tabsPort, proxyPort, lock (path), gpuMethodPath
//   idle: { cpu_pct, gpu_pct, wait_s, window_s }, timeout_ms, headless (force headless: tests), say
export async function openEnv(o) {
  const d = defaults();
  const say = o.say ?? ((m) => process.stdout.write(`${m}\n`));
  const overrides = await loadOverrides(o.overridesPath);
  const kitPath = resolve(o.kitPath ?? d.kitData);
  const kit = await loadKit(kitPath, { overrides });
  const runsDir = resolve(o.runsDir ?? d.runs);
  mkdirSync(join(runsDir, o.build.name), { recursive: true });
  // the kit data the probe is served: the file itself, or with --test-overrides a merged copy beside the runs
  let servedKitPath = kitPath;
  if (overrides) {
    servedKitPath = join(runsDir, o.build.name, `.kit-data.test-${process.pid}-${Date.now()}.json`);
    writeFileSync(servedKitPath, JSON.stringify(kit, null, 1) + '\n');
    Object.defineProperty(kit, 'path', { value: servedKitPath, enumerable: false });
  }
  const certDir = resolve(o.certDir ?? d.certDir);
  const logDir = join(runsDir, o.build.name);
  const server = await startBuild({ name: o.build.name, staged: resolve(o.build.staged), port: o.build.port, certDir, kitDataPath: servedKitPath, plain: !!o.build.plain, logDir: null });
  const listeners = new Map();
  server.onPost((runId, stream, lines, info) => {
    const fn = listeners.get(runId);
    if (fn) {
      try { fn(stream, lines, info); } catch { /* a listener never blocks a post */ }
    }
  });
  let tabs = null;
  const env = {
    o, say, kit, kitPath, servedKitPath, runsDir, certDir, logDir, server,
    profilesDir: resolve(o.profilesDir ?? d.profiles),
    lockFile: resolve(o.lock ?? lockPath(d.home)),
    tabsPort: o.tabsPort ?? 9441,
    proxyPort: o.proxyPort ?? 9440,
    listen(runId, fn) { listeners.set(runId, fn); return () => listeners.delete(runId); },
    async tabs() {
      if (!tabs) tabs = await startTabs({ port: env.tabsPort, certDir, logDir: null });
      return tabs;
    },
    async close() {
      if (tabs) await tabs.close().catch(() => {});
      await server.close().catch(() => {});
      if (servedKitPath !== kitPath) { try { (await import('node:fs')).rmSync(servedKitPath, { force: true }); } catch { /* left */ } }
    },
  };
  return env;
}

// Default time limits per job, in ms (harness waits with no spec number; --timeout overrides).
export function defaultTimeout(kit, job) {
  const soak = kit?.n?.soak_ms ?? 0;
  const loss = kit?.n?.loss_wait_ms ?? 0;
  switch (job) {
    case 'warm': case 'gpu': return soak + 3 * 3600_000;
    case 'download': case 'load-check': return 3600_000;
    case 'check': return loss + 2 * 3600_000;
    case 'capture': return 4 * 3600_000;
    case 'golden': return 900_000;
    default: return 3600_000;
  }
}

// One run. spec:
//   job, seq (the sequence id), tier, browser ('chrome'|'chromium'|'webkit'|'firefox'), input, mode (m1-mode or null)
//   headed, measured, otherTabs, crashable, hasTouch, hz, sound, urlExtra
//   throttle ({ down_bps, up_bps, rtt_ms } | null), round, rerun_of, retry_of, extra (run.json fields)
//   hooks: { onPhase(run, msg), onFrame(run, msg), onPost(run, stream, lines, info), beforeGoto(run),
//            afterEnd(run, end), files(run) }   (each optional)
//   reuse: a previous run whose browser and tab this run takes over (the gpu job's lowest tier)
//   keepBrowser: leave the browser open at finish (the next run reuses it)
export function runSpec(env, s) {
  const job = s.job;
  return {
    tier: 'top', browser: 'chrome', input: null, mode: null,
    headed: HEADED.has(job) && !env.o.headless,
    measured: MEASURED.has(job),
    otherTabs: OTHER_TABS.has(job),
    crashable: false, hasTouch: false, hz: null, sound: null, urlExtra: {},
    throttle: null, round: null, rerun_of: null, retry_of: null, extra: {}, hooks: {}, reuse: null, keepBrowser: false,
    ...s,
  };
}

export async function runOnce(env, specIn) {
  const spec = runSpec(env, specIn);
  const { kit } = env;
  // --headless (tests only): a headed job run headless, where Chrome calls rAF at 60 Hz (Probe unit notes), so
  // the probe's window check expects 60; such runs are marked test: true and are never measurements
  const headlessTest = HEADED.has(spec.job) && env.o.headless;
  if (headlessTest && spec.hz == null) spec.hz = 60;
  // check runs: the probe holds the browser's rAF rate to the window check's floor over the whole run (§5.4), and
  // headless Chrome, WebKit and Firefox call rAF at 60 Hz, so a headless check run expects 60
  if (spec.mode === 'check' && !spec.headed && spec.hz == null) spec.hz = 60;
  const lock = await acquire({
    kind: LOCK_KIND[spec.job] ?? 'check', holder: `m1 run ${spec.job} ${env.o.build.name} ${spec.seq}`, path: env.lockFile,
    onWait: (cur) => env.say(`waiting for the machine lock (held by ${cur?.holder ?? '?'}, ${cur?.kind ?? '?'}, since ${cur?.since ?? '?'})`),
    onStale: (cur) => env.say(`removed a stale machine lock (${cur.holder}, pid ${cur.pid} is gone)`),
  });
  const run = createRun({
    runsDir: env.runsDir, build: { name: env.o.build.name, staged: resolve(env.o.build.staged) },
    job: spec.job, sequence: spec.seq, browser: spec.browser, tier: spec.tier,
    mode: spec.mode ?? null, input: spec.input, kit, round: spec.round, rerun_of: spec.rerun_of,
    extra: { retry_of: spec.retry_of, ...spec.extra },
  });
  const r = {
    env, spec, run, id: run.id, dir: run.dir, kit, handle: null, page: null, proxy: null, console: null,
    sampler: null, net: null, watch: null, timeOrigin: null, ends: null, end: null, notes: [], files: {},
    posts: [], memory: null, conditions: null, unlisten: null, origin: env.server.origin, residentOnce: null,
  };
  // resident memory is the round at the end of the measured routes, which the probe's end marks (§7.3)
  r.markResident = () => {
    if (!r.residentOnce && r.sampler) r.residentOnce = r.sampler.mark('end of the measured routes', { resident: true }).catch(() => null);
    return r.residentOnce;
  };
  run.json.browser = { name: spec.browser, version: null, headless: !spec.headed };
  // Playwright's Chromium chosen with --browser chromium (not Chrome's fallback): the harness's own test
  if (spec.browser === 'chromium') {
    run.json.test = true;
    r.notes.push('Playwright\'s Chromium chosen with --browser chromium: a test run of the harness, never a measurement of Chrome');
  }
  if (headlessTest) {
    run.json.test = true;
    r.notes.push('a headed job run headless with --headless: a test run, never a measurement');
  }
  run.json.harness_run = { headed: spec.headed, measured: spec.measured, other_tabs: spec.otherTabs, crashable: spec.crashable, has_touch: spec.hasTouch, hz: spec.hz, throttle: spec.throttle };
  run.save();
  let result = 'error', why = null;
  try {
    // the idle check, before anything of the run starts (§7.2)
    const idle = env.o.idle?.skip ? { ok: true, skipped: true } : await waitIdle({ ...GAPS.idle, ...(env.o.idle ?? {}), say: env.say });
    r.conditions = { taken: isoNow(), idle_before: idle, ...(await powerAndDisplays()) };
    r.conditions.main_display = mainDisplay(r.conditions.displays);
    // short forms of the above, for the report: the date, Low Power Mode, the idle load and the other tabs
    r.conditions.date = r.conditions.taken;
    r.conditions.low_power_mode = r.conditions.energy?.low_power ?? null;
    r.conditions.idle = { cpu: idle?.last?.cpu_pct ?? null, gpu: idle?.last?.gpu_pct ?? null, waited_s: idle?.waited_s ?? null };
    r.conditions.tabs_open = Boolean(spec.otherTabs);
    r.conditions.safari_60fps = null;
    env.server.registerRun({ id: run.id, dir: run.dir });
    // the probe's posts as they land: the end, and the job's own (the screenshot at G6's live)
    r.unlisten = env.listen(run.id, (stream, lines, info) => {
      if (stream === 'end') {
        r.markResident();
        if (r.ends) r.ends.streamEnd();
      }
      // the document's time origin, from the probe's graphics lines (wall - t), so it follows a reload
      if (stream === 'graphics') {
        for (const l of lines) if (l && typeof l.wall === 'number' && typeof l.t === 'number') r.timeOrigin = Math.round((l.wall - l.t) * 1000) / 1000;
      }
      if (spec.hooks.onPost) {
        try { spec.hooks.onPost(r, stream, lines, info); } catch (err) { r.notes.push(`onPost: ${String(err.message || err).slice(0, 200)}`); }
      }
    });
    await openBrowser(env, r);
    r.conditions.browser = { name: r.handle.name, requested: r.handle.requested, version: r.handle.version, fallback_from: r.handle.fallback_from, fallback_why: r.handle.fallback_why, headless: r.handle.headless, sandbox: r.handle.sandbox ?? null, dropped_defaults: r.handle.dropped ?? [] };
    writeConditions(run.dir, r.conditions);
    // browser.sandbox: Chrome's own OS sandbox, or the harness's outer one (launch.mjs); m1 report refuses a Chrome
    // run without either (lib/sandbox.mjs)
    run.json.browser = { name: r.handle.name, version: r.handle.version, headless: r.handle.headless, fallback_from: r.handle.fallback_from, sandbox: r.handle.sandbox ?? null };
    const url = spec.urlFor ? spec.urlFor(r) : buildUrl(r.origin, { page: env.o.build.page ?? 'index.html', route: spec.seq, tier: spec.tier, runIdValue: run.id, mode: spec.mode, input: spec.input, hz: spec.hz, sound: spec.sound, extra: spec.urlExtra });
    run.json.url = url;
    run.save();
    r.ends = endWatcher({ dir: run.dir, page: r.page, timeout_ms: env.o.timeout_ms ?? defaultTimeout(kit, spec.job), runIdValue: run.id });
    if (spec.hooks.beforeGoto) await spec.hooks.beforeGoto(r);
    // WebKit's XPC services aren't in the driver's tree (conditions.mjs), so a WebKit run names them itself
    r.watch = otherWorkWatch({ limit_pct: env.o.idle?.cpu_pct ?? GAPS.idle.cpu_pct, every_ms: kit?.n?.mem_every_ms ?? 10_000, alsoMine: r.handle?.name === 'webkit' ? playwrightWebkitMine() : null });
    r.watch.start();
    if (r.sampler) r.sampler.start();
    r.started_ms = Date.now();
    r.gotoResponse = await r.page.goto(url, { waitUntil: 'commit', timeout: WAITS.goto_ms }).catch((err) => { r.notes.push(`goto: ${String(err.message || err).split('\n')[0].slice(0, 300)}`); return null; });
    // the build document's time origin (page ms = wall ms - timeOrigin), until the probe's lines refresh it
    if (r.gotoResponse && r.timeOrigin == null) { try { r.timeOrigin = await r.page.evaluate(() => performance.timeOrigin); } catch { /* the probe's graphics line gives it */ } }
    await gpuCheck(r, 'start');
    r.end = await r.ends.wait();
    if (spec.hooks.afterEnd) await spec.hooks.afterEnd(r, r.end);
    if (r.end.result !== 'void') await gpuCheck(r, 'end');
    // headless runs: the page must have been the kit's window (§7.1); the probe's env line says what it saw
    if (!spec.headed && r.end.result !== 'void') {
      const envLine = (await readStream(run.dir, 'env'))[0];
      const want = kit.window;
      if (envLine && Array.isArray(envLine.inner) && (envLine.inner[0] !== want.w || envLine.inner[1] !== want.h || (spec.browser !== 'firefox' && envLine.dpr !== want.dpr))) {
        throw new VoidRun(`window: the page was ${envLine.inner.join('x')} CSS px at ${envLine.dpr}, not ${want.w}x${want.h} at ${want.dpr}`);
      }
    }
    result = r.end.result;
    why = r.end.why;
  } catch (err) {
    if (err instanceof VoidRun || (err instanceof LaunchError && err.why === 'window')) {
      result = 'void';
      why = err instanceof VoidRun ? err.message : `window: ${err.message}`;
    } else if (err instanceof KitError) {
      result = 'error';
      why = `kit: ${err.message}`;
      r.fatal = err;
    } else {
      // a crash of the harness's own code voids the run (§7.9)
      result = 'void';
      why = `harness: ${String(err && err.message || err).split('\n')[0].slice(0, 500)}`;
      r.harnessError = err;
    }
  } finally {
    const fin = await finishRun(env, r).catch((err) => ({ error: err }));
    if (fin && fin.otherWork && fin.otherWork.over && result !== 'void') {
      result = 'void';
      why = `other-work: ${fin.otherWork.mean_pct}% of the machine ran outside the run (limit ${fin.otherWork.limit_pct}%)`;
    }
    // the check runs' frame-rate rule (§7.9; the lead's addendum for kit 1.0.0): a stretch of more than a second
    // below the window check's floor (the probe logs them in check mode only) voids the run when the conditions
    // show other work then, and otherwise counts against the build (the run stands, with the stretches in run.json)
    if (result !== 'void' && !r.fatal) {
      const slow = await readRafSlow(run.dir).catch(() => []);
      const verdict = rafSlowVerdict(slow, fin?.otherWork ?? null);
      if (verdict) {
        run.json.raf_slow = { void: verdict.void, stretches: verdict.stretches, longest_ms: verdict.longest_ms, busy: verdict.busy, slow: slow.slice(0, 20) };
        if (verdict.void) {
          result = 'void';
          why = verdict.why;
        } else r.notes.push(verdict.why);
      }
    }
    if (fin && fin.error && result === 'ok') {
      result = 'void';
      why = `harness: ${String(fin.error.message || fin.error).slice(0, 300)}`;
    }
    // a job's files() found its own record spoilt by the harness or the machine, e.g. a gpu run's trace that
    // missed part of a phase (Changes during build, Integration item 14)
    if (r.voidWhy && result === 'ok') {
      result = 'void';
      why = r.voidWhy;
    }
    if (r.notes.length) run.json.notes = r.notes.slice(0, 50).map((n) => cut(n, 500));
    if (Object.keys(r.files).length) run.json.files = r.files;
    run.finish(result, why);
    lock.release();
  }
  return r;
}

// Chrome's GPU at one moment of the run (at: 'start', right after the navigation, or 'end'), kept in conditions.json
// (gpu) and run.json (browser.gpu). A run drawn in software, or with WebGL, WebGPU, GPU compositing or GPU raster
// unavailable, is a machine fault: VoidRun('gpu: ...') (§7.9; review finding, 2026-11-05). spec.gpuInfo(at, r) can stand in
// for the browser's answer (the harness's own tests).
async function gpuCheck(r, at) {
  if (!r.handle || (r.handle.name !== 'chrome' && r.handle.name !== 'chromium')) return;
  let info;
  try {
    info = r.spec.gpuInfo ? await r.spec.gpuInfo(at, r) : await gpuInfo(r.handle);
  } catch (err) {
    r.notes.push(`gpu info at the ${at}: ${String(err && err.message || err).slice(0, 200)}`);
    return;
  }
  if (!info) return;
  (r.conditions.gpu ??= {})[at] = info;
  writeConditions(r.run.dir, r.conditions);
  r.run.json.browser = { ...r.run.json.browser, gpu: { ...(r.run.json.browser?.gpu ?? {}), [at]: info } };
  r.run.save();
  const p = gpuProblems(info);
  if (p.length) throw new VoidRun(`gpu: ${p.join('; ')} (SystemInfo.getInfo at the run's ${at})`, { at, info });
}

// The browser of a run: a fresh launch, or the previous run's (spec.reuse), with the binding pointed here.
async function openBrowser(env, r) {
  const { spec, kit } = r;
  const tabsNeeded = spec.otherTabs;
  const tabs = tabsNeeded ? await env.tabs() : null;
  r.proxy = await startRunProxy({ port: env.proxyPort, buildPort: env.o.build.port, tabsPort: tabs ? tabs.port : null, dir: r.dir });
  if (spec.reuse) {
    const prev = spec.reuse;
    r.handle = prev.handle;
    r.page = prev.page;
    r.binding = prev.binding;
    r.binding.current = r;
    prev.handoff = true;
    r.console = recordConsole([r.page], join(r.dir, 'console.ndjson'), { tag: () => 'build' });
  } else {
    let userAgent = null;
    if ((spec.browser === 'chrome' || spec.browser === 'chromium') && !spec.headed) userAgent = await headlessChromeUserAgent(spec.browser).catch(() => null);
    r.handle = await launch({
      browser: spec.browser, runId: r.id, profilesDir: env.profilesDir, kit,
      headed: spec.headed, measured: spec.measured, crashable: spec.crashable, hasTouch: spec.hasTouch, userAgent,
      proxy: { url: r.proxy.url, allow: [`localhost:${env.o.build.port}`, ...(tabs ? [`127.0.0.1:${tabs.port}`] : [])] },
      log: (l) => r.notes.push(`${l.level}: ${l.msg}`),
    });
    const pages = [];
    if (tabs) {
      const { tabs: others, build } = await openOtherTabs(r.handle, tabs.urls);
      pages.push(...others.map((p, i) => ({ p, tag: `tab-${i + 1}` })));
      r.page = build;
    } else {
      r.page = r.handle.page;
    }
    pages.push({ p: r.page, tag: 'build' });
    const tagOf = new Map(pages.map((x) => [x.p, x.tag]));
    r.console = recordConsole(pages.map((x) => x.p), join(r.dir, 'console.ndjson'), { tag: (p) => tagOf.get(p) ?? 'other' });
    r.handle.context.on('page', (p) => { if (!tagOf.has(p)) { tagOf.set(p, 'other'); r.console.attach(p); } });
    if (spec.headed) {
      const w = await fitWindow(r.handle, { page: r.page });
      r.run.json.window = { inner: w.inner, dpr: w.dpr, bounds: w.bounds, screen: w.screen, avail: w.avail, visibility: w.visibility, focus: w.focus };
      if (tabs) r.run.json.window.tab_windows = await windowsOf(r.handle, pages.map((x) => x.p));
    } else {
      const w = await r.page.evaluate(() => ({ inner: [innerWidth, innerHeight], dpr: devicePixelRatio }));
      r.run.json.window = { ...w, headless: true };
    }
    // the probe's line to the driver (§5.10), pointed at whichever run holds the tab now
    const binding = { current: r };
    r.binding = binding;
    await exposeDriver(r.handle.context, {
      phase: (m) => binding.current.onPhase(m),
      frame: (m) => binding.current.onFrame(m),
      'crash-gpu': () => binding.current.onCrashGpu(),
      burst: (m) => binding.current.onBurst(m),
      end: () => binding.current.onEnd(),
    }, { isBuildPage: (p) => p === binding.current.page, log: (l) => binding.current.notes.push(`${l.level}: ${l.msg}`) });
  }
  // the memory sampler (§7.3): Chrome through CDP, Playwright's WebKit by its XPC services' paths
  const every = num(kit, 'mem_every_ms');
  const listProcs = r.handle.name === 'chrome' || r.handle.name === 'chromium' ? lists.chrome(r.handle) : (r.handle.name === 'webkit' ? lists.playwrightWebkit() : null);
  if (listProcs && !spec.noMemory) {
    r.sampler = sampler({ listProcs, every_ms: every, out: join(r.dir, 'memory.ndjson'), log: (l) => r.notes.push(`memory ${l.level}: ${l.msg}`) });
  }
  // the network log (§7.4): Chrome through CDP, on the build tab, before the navigation
  if (r.handle.name === 'chrome' || r.handle.name === 'chromium') {
    r.net = await startNetwork(r.handle.context, r.page, { throttle: spec.throttle, cacheDisabled: true, log: (l) => r.notes.push(`net: ${l.msg}`) });
  } else {
    r.netEvents = playwrightRequests(r.page);
  }
  // the binding's handlers
  r.onPhase = async (m) => {
    if (r.sampler) r.sampler.phase(m.name, m.edge);
    if (spec.hooks.onPhase) return spec.hooks.onPhase(r, m);
    return { ok: true };
  };
  r.onFrame = async (m) => (spec.hooks.onFrame ? spec.hooks.onFrame(r, m) : { ok: true });
  r.onBurst = async (m) => {
    if (!r.sampler) return { ok: true };
    const b = await r.sampler.burst(m.ms ?? 1500);
    r.burstDone = b.done;
    return { ok: true };
  };
  r.onCrashGpu = async () => {
    if (r.handle.name !== 'chrome' && r.handle.name !== 'chromium') return { ok: false, why: 'crash-gpu is for Chrome' };
    let page_ms = null;
    try { page_ms = await r.page.evaluate(() => performance.now()); } catch { /* the page is busy */ }
    const res = await crashGpuProcess(r.handle);
    r.loss = { format: 'm1-loss/1', run: r.id, sequence: spec.seq, sent_wall_ms: res.wall_ms, sent_page_ms: page_ms, ok: res.ok, why: res.why, gpu_pid_before: r.gpuPid ?? null };
    writeFileSync(join(r.dir, 'loss.json'), JSON.stringify(r.loss, null, 2) + '\n');
    r.files.loss = 'loss.json';
    return { ok: res.ok, why: res.why };
  };
  r.onEnd = async () => {
    await r.markResident();
    if (spec.hooks.onEnd) await spec.hooks.onEnd(r);
    r.ends?.bindingEnd();
    return { ok: true };
  };
  // the time origin is the build document's, read after the navigation (runOnce), never about:blank's
  r.timeOrigin = null;
}

// Playwright's own request events (WebKit, Firefox): a plain network log without byte timelines.
function playwrightRequests(page) {
  const rows = [];
  const t0 = Date.now();
  page.on('requestfinished', async (req) => {
    let sizes = null;
    try { sizes = await req.sizes(); } catch { /* gone */ }
    let status = null;
    try { status = (await req.response())?.status() ?? null; } catch { /* gone */ }
    rows.push({ url: cut(req.url(), 2048), method: req.method(), type: req.resourceType(), status, failed: null, t_ms: Date.now() - t0, response_body_bytes: sizes ? sizes.responseBodySize : null, response_header_bytes: sizes ? sizes.responseHeadersSize : null });
  });
  page.on('requestfailed', (req) => rows.push({ url: cut(req.url(), 2048), method: req.method(), type: req.resourceType(), status: null, failed: cut(req.failure()?.errorText ?? '', 300), t_ms: Date.now() - t0 }));
  return rows;
}

// Stops everything the run started and writes its files. Returns { otherWork, error }.
async function finishRun(env, r) {
  const out = { otherWork: null, error: null };
  const step = async (name, fn) => {
    try { await fn(); } catch (err) { r.notes.push(`${name}: ${String(err && err.message || err).slice(0, 300)}`); if (!out.error) out.error = err; }
  };
  if (r.burstDone) await step('burst', () => r.burstDone);
  if (r.residentOnce) await step('resident', () => r.residentOnce);
  if (r.sampler) {
    await step('memory', async () => {
      const m = await r.sampler.stop();
      r.memory = m;
      const json = {
        format: 'm1-memory/1', run: r.id, every_ms: num(r.kit, 'mem_every_ms'), found_by: m.found_by, burst: m.burst, rounds: m.rounds, resident_at: m.resident_at,
        peak_window: m.peak_window, peak_rounds: m.peak_rounds, window_start: m.window_start ?? null,
        tab: m.tab, gpu: m.gpu,
        mb: { tab: { resident: MB(m.tab.resident), peak: MB(m.tab.peak) }, gpu: { resident: MB(m.gpu.resident), peak: MB(m.gpu.peak) } },
      };
      writeFileSync(join(r.dir, 'memory.json'), JSON.stringify(json, null, 2) + '\n');
      r.files.memory = 'memory.json';
    });
  }
  if (r.net) {
    await step('network', async () => {
      const reqs = r.net.requests();
      let timeOrigin = r.timeOrigin;
      try { timeOrigin = await r.page.evaluate(() => performance.timeOrigin); } catch { /* keep the first */ }
      // the staged build's manifest gives each file's Brotli share, for a br request with no total (network.mjs)
      let intake = null;
      try { intake = JSON.parse(readFileSync(join(resolve(env.o.build.staged), 'intake.json'), 'utf8')); } catch { /* no manifest: such rows stay 'decoded' */ }
      r.netLog = networkLog(reqs, { timeOrigin, origin: r.origin, intake });
      r.netWorkers = r.net.workers();
      await writeNdjson(join(r.dir, 'network.ndjson'), r.netLog);
      r.files.network = 'network.ndjson';
      await r.net.stop();
    });
  } else if (r.netEvents) {
    await step('network', async () => {
      await writeNdjson(join(r.dir, 'network.ndjson'), r.netEvents);
      r.files.network = 'network.ndjson';
    });
  }
  if (r.spec.hooks.files) await step('files', () => r.spec.hooks.files(r));
  if (r.watch) {
    await step('watch', async () => {
      out.otherWork = await r.watch.stop();
      if (r.conditions) {
        r.conditions.during = out.otherWork;
        writeConditions(r.dir, r.conditions);
      }
    });
  }
  await step('console', async () => { if (r.console) await r.console.close(); });
  if (r.unlisten) r.unlisten();
  // late posts (a pagehide burst) still land while the browser closes; the run is unregistered after it
  if (!r.spec.keepBrowser && r.handle) await step('browser', () => r.handle.close());
  if (r.proxy) await step('proxy', () => r.proxy.close());
  await step('unregister', () => env.server.unregisterRun(r.id));
  return out;
}

// Closes a browser left open by keepBrowser.
export async function closeKept(r) {
  if (r?.handle) await r.handle.close().catch(() => {});
}

// Runs one run, retrying a void run up to GAPS.voidRetries times (§7.9). Resolves { runs, last, void }.
export async function withRetries(env, spec, { retries = GAPS.voidRetries } = {}) {
  const runs = [];
  let retry_of = null;
  for (let k = 0; k <= retries; k++) {
    const r = await runOnce(env, { ...spec, retry_of });
    runs.push(r);
    const res = r.run.json.result;
    env.say(`${r.id}: ${res}${r.run.json.why ? ` (${r.run.json.why})` : ''}`);
    if (res !== 'void' || r.fatal) return { runs, last: r, void: false };
    retry_of = r.id;
    if (k < retries) env.say(`void: running ${spec.seq} again (${k + 1} of ${retries})`);
  }
  return { runs, last: runs[runs.length - 1], void: true };
}

export { readStream, sleep, existsSync, readFileSync };
