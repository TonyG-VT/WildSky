// Launching browsers for the harness (kit/harness/DESIGN.md §2 Browsers, §6.5, §7.1).
//
// - Google Chrome as installed (channel 'chrome'), with a fresh profile per run at <profiles>/<run-id>,
//   deleted when the run closes. If Chrome can't start, Playwright's own Chromium takes its place, and the
//   result says so (browser.fallback_from), so a report can tell.
// - Headed jobs get one window, sized with Browser.setWindowBounds until the page is exactly the kit's
//   window (1600 x 900 CSS px) at the display's own pixel ratio, which must be the kit's (2).
// - Headless jobs get the kit's window as the viewport and the pixel ratio as deviceScaleFactor.
// - WebKit and Firefox (Playwright's builds) for the jobs that need Safari's and Firefox's engines.
// - Chrome's own OS sandbox is on for every Chrome and Chromium launch (Playwright's chromiumSandbox), the builder
//   check's, the measured jobs', G6's crashable runs' and the Chromium fallback's alike, so a renderer or GPU-process
//   bug a build triggers stays inside Chrome's seatbelt (review finding SEC-1, 2026-11-05). The one exception is a
//   harness that itself runs inside a macOS sandbox (tools/sandbox/run.sh: a team's or the team-speed agent's copy),
//   where Chrome's sandbox can't start and the outer sandbox confines Chrome; that is decided by asking the kernel
//   (macos/sandbox.py), never by a flag or an environment variable. A Chrome that can't start sandboxed is a
//   LaunchError, never a launch with --no-sandbox. handle.sandbox records the state (run.json browser.sandbox).
// The user's own browsers and profiles are never touched: every profile here is new and empty.
import { chromium, webkit, firefox } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CHROME, FIREFOX_PROXY_PREFS, TOOLS, WAITS } from './defaults.mjs';
import { win } from './kit.mjs';
import { sleep } from './proc.mjs';

export class LaunchError extends Error {
  constructor(message, why) {
    super(message);
    this.name = 'LaunchError';
    this.why = why;
  }
}

const ENGINES = { chrome: chromium, chromium, webkit, firefox };

let harnessSandboxedOnce = null;
/**
 * Whether this harness process runs inside a macOS sandbox: sandbox_check on macos/sandbox.py's own process, which
 * runs in its parent's sandbox. Asked once per process. If the answer can't be had, the harness counts as not
 * sandboxed, so Chrome's sandbox is asked for (and a Chrome that can't start that way fails to launch).
 */
export function harnessSandboxed() {
  if (harnessSandboxedOnce === null) {
    try {
      const out = JSON.parse(execFileSync(TOOLS.python, ['-I', TOOLS.sandbox, 'self'], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'ignore'] }));
      harnessSandboxedOnce = out.self === 1;
    } catch {
      harnessSandboxedOnce = false;
    }
  }
  return harnessSandboxedOnce;
}

/** Chrome's sandbox state for a launch: { chrome: Chrome's own OS sandbox asked for, harness_sandboxed }. */
export function chromeSandbox() {
  const harness_sandboxed = harnessSandboxed();
  return { chrome: !harness_sandboxed, harness_sandboxed };
}

/** Every Chrome switch list a launch drops from Playwright's defaults. */
export const dropped = (measured) => [...CHROME.alwaysDrop, ...(measured ? CHROME.measuredDrop : [])];

function freshProfile(profilesDir, runId) {
  const dir = join(profilesDir, runId);
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

function chromeArgs({ headed, crashable, proxy, extraArgs, w, channel }) {
  const args = [...CHROME.always];
  // Headless Chrome's window must be the viewport's size: without --window-size its composited area settles
  // at 1600 x 813 while the page is told 1600 x 900 (seen 2026-11-02 with Chrome 156: innerHeight went from 900
  // to 813 after the first navigation, and screenshots lost the page's bottom 87 px).
  if (!headed) args.push(...CHROME.headless, ...(channel === 'chromium' ? CHROME.chromiumHeadless : []), `--window-size=${w.w},${w.h}`);
  if (crashable) args.push(...CHROME.crashable);
  if (proxy) args.push(...CHROME.proxy(proxy.url));
  if (headed) args.push('--window-position=0,40');
  return [...args, ...extraArgs];
}

// opts:
//   browser: 'chrome' | 'chromium' | 'webkit' | 'firefox'
//   runId, profilesDir, kit
//   headed: the measured jobs (warm, gpu, download, load-check); headless otherwise
//   measured: drop Playwright's anti-throttling switches (Chrome as shipped)
//   crashable: G6's switches, for runs that crash the GPU process
//   proxy: null or { url: 'http://127.0.0.1:9440', allow: ['localhost:9442', '127.0.0.1:9441'] }
//   hasTouch: Playwright's touch emulation (touch runs)
//   userAgent: the user agent for every page (headless Chrome's, with "HeadlessChrome/" read as "Chrome/",
//     so the probe takes it for Chrome and loses the device through the driver's crash-gpu, §5.7)
//   extraArgs: more Chrome switches (tests only; never --no-sandbox)
//   chromeChannel: the channel tried for 'chrome' (tests only: a channel that isn't installed exercises the
//     fallback to Playwright's Chromium)
export async function launch(opts) {
  const { browser = 'chrome', runId, profilesDir, kit, headed = false, measured = false, crashable = false,
    proxy = null, hasTouch = false, userAgent = null, extraArgs = [], chromeChannel = 'chrome', log = () => {} } = opts;
  if (!ENGINES[browser]) throw new LaunchError(`unknown browser ${browser}`, 'usage');
  if (!runId || !profilesDir) throw new LaunchError('launch needs runId and profilesDir', 'usage');
  if (extraArgs.some((a) => /^--no-sandbox(=|$)/.test(String(a)) || /^--disable-gpu-sandbox(=|$)/.test(String(a)))) {
    throw new LaunchError('launch never turns Chrome\'s sandbox off (extraArgs named --no-sandbox or --disable-gpu-sandbox)', 'usage');
  }
  const w = win(kit);
  const isChrome = browser === 'chrome' || browser === 'chromium';
  const sandbox = isChrome ? chromeSandbox() : null;
  const profileDir = freshProfile(profilesDir, runId);
  const common = {
    headless: !headed,
    timeout: WAITS.launch_ms,
    hasTouch,
    ...(userAgent ? { userAgent } : {}),
    viewport: headed ? null : { width: w.w, height: w.h },
    ...(headed ? {} : { deviceScaleFactor: w.dpr }),
  };
  let context, name = browser, fallback_from = null, fallback_why = null;
  try {
    if (isChrome) {
      const launchOpts = (channel) => ({
        ...common,
        channel,
        chromiumSandbox: sandbox.chrome,
        args: chromeArgs({ headed, crashable, proxy, extraArgs, w, channel }),
        ignoreDefaultArgs: dropped(measured),
      });
      if (browser === 'chrome') {
        try {
          context = await chromium.launchPersistentContext(profileDir, launchOpts(chromeChannel));
        } catch (err) {
          fallback_from = 'chrome';
          fallback_why = String(err.message || err).split('\n')[0].slice(0, 300);
          log({ level: 'warn', msg: `Google Chrome didn't start (${fallback_why}); using Playwright's Chromium` });
          rmSync(profileDir, { recursive: true, force: true });
          mkdirSync(profileDir, { recursive: true });
          name = 'chromium';
          context = await chromium.launchPersistentContext(profileDir, launchOpts('chromium'));
        }
      } else {
        context = await chromium.launchPersistentContext(profileDir, launchOpts('chromium'));
      }
    } else if (browser === 'webkit') {
      context = await webkit.launchPersistentContext(profileDir, {
        ...common, viewport: { width: w.w, height: w.h }, deviceScaleFactor: w.dpr,
        ...(proxy ? { proxy: { server: proxy.url } } : {}),
      });
      if (proxy) await holdToOrigins(context, proxy.allow, log);
    } else {
      const u = proxy ? new URL(proxy.url) : null;
      context = await firefox.launchPersistentContext(profileDir, {
        ...common, viewport: { width: w.w, height: w.h }, deviceScaleFactor: w.dpr,
        firefoxUserPrefs: u ? FIREFOX_PROXY_PREFS(u.hostname, Number(u.port)) : {},
      });
    }
  } catch (err) {
    rmSync(profileDir, { recursive: true, force: true });
    throw new LaunchError(`${name} didn't start${sandbox?.chrome ? ' with its sandbox on' : ''}: ${String(err.message || err).split('\n')[0]}`, 'launch');
  }
  const pwBrowser = context.browser();
  let browserSession = null;
  if ((name === 'chrome' || name === 'chromium') && pwBrowser) {
    try { browserSession = await pwBrowser.newBrowserCDPSession(); } catch { browserSession = null; }
  }
  const version = pwBrowser ? pwBrowser.version() : null;
  const page = context.pages()[0] || await context.newPage();
  // the proof that the sandbox is on: every renderer, GPU, network and storage process Chrome lists runs inside a
  // macOS sandbox (Chrome's seatbelt, or the harness's own outer sandbox); a Chrome whose children don't is closed
  if (sandbox && browserSession) {
    let proof;
    try { proof = await sandboxProof({ browserSession }); } catch (err) { proof = { error: String(err && err.message || err).slice(0, 300) }; }
    sandbox.children = proof;
    if (proof.unsandboxed?.length || proof.error) {
      try { await context.close(); } catch { /* gone */ }
      rmSync(profileDir, { recursive: true, force: true });
      throw new LaunchError(`${name}'s ${proof.error ? `sandbox couldn't be checked: ${proof.error}` : `processes ran outside any sandbox: ${proof.unsandboxed.map((p) => `${p.type} ${p.pid}`).join(', ')}`}`, 'sandbox');
    }
  }
  let closed = false;
  const handle = {
    name, requested: browser, fallback_from, fallback_why, version, headless: !headed, sandbox,
    dropped: isChrome ? dropped(measured) : [],
    context, browser: pwBrowser, browserSession, page, profileDir, kit,
    async close() {
      if (closed) return;
      closed = true;
      try { await context.close(); } catch { /* already gone */ }
      rmSync(profileDir, { recursive: true, force: true });
    },
  };
  return handle;
}

// The Chrome process types that must run sandboxed: renderers, the GPU process, and the network and storage
// services. Chrome itself runs a few utilities outside its sandbox on macOS by design (the browser process, and
// its notification provider), which aren't checked.
const MUST_SANDBOX = (type) => type === 'renderer' || /^gpu$/i.test(type) || /NetworkService|StorageService/.test(type);

/**
 * Asks the kernel (macos/sandbox.py) about each of Chrome's processes (SystemInfo.getProcessInfo). Gives { checked,
 * sandboxed, unsandboxed: [{ type, pid }], types }: checked counts the processes MUST_SANDBOX names.
 */
export async function sandboxProof(handle) {
  const procs = (await chromeProcesses(handle)).filter((p) => MUST_SANDBOX(p.type));
  if (!procs.length) return { checked: 0, sandboxed: 0, unsandboxed: [], types: [] };
  const answer = JSON.parse(execFileSync(TOOLS.python, ['-I', TOOLS.sandbox, ...procs.map((p) => String(p.pid))], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'ignore'] }));
  // a process that went away between the listing and the question (-1) isn't held against the launch
  const gone = procs.filter((p) => answer[String(p.pid)] === -1);
  const unsandboxed = procs.filter((p) => answer[String(p.pid)] === 0).map((p) => ({ type: p.type, pid: p.pid }));
  return { checked: procs.length - gone.length, sandboxed: procs.length - gone.length - unsandboxed.length, unsandboxed, types: [...new Set(procs.map((p) => p.type))] };
}

// WebKit can't be held to the proxy with switches, so (§6.5) every request to an origin outside `allow`
// is aborted in the context, and every WebSocket too.
async function holdToOrigins(context, allow, log) {
  const ok = new Set(allow);
  await context.route('**/*', (route) => {
    let host = '';
    try { host = new URL(route.request().url()).host; } catch { /* data: and blob: have none */ }
    const u = route.request().url();
    if (u.startsWith('data:') || u.startsWith('blob:') || ok.has(host)) return route.continue();
    log({ level: 'warn', msg: `blocked ${u.slice(0, 300)}` });
    return route.abort('blockedbyclient');
  });
  if (typeof context.routeWebSocket === 'function') {
    await context.routeWebSocket('**/*', (ws) => ws.close({ code: 1008, reason: 'blocked by the harness' }));
  }
}

// What the page sees of its window: CSS size, pixel ratio and the screen it is on.
export async function pageWindow(page) {
  return page.evaluate(() => ({
    inner: [innerWidth, innerHeight], dpr: devicePixelRatio,
    outer: [outerWidth, outerHeight], screenXY: [screenX, screenY],
    screen: [screen.width, screen.height], avail: [screen.availLeft ?? 0, screen.availTop ?? 0, screen.availWidth, screen.availHeight],
    visibility: document.visibilityState, focus: document.hasFocus(),
  }));
}

// Headed only: sizes the window until the page is exactly kit.window's CSS size, then checks the pixel
// ratio and that the whole window is on the screen. Returns what it measured; throws LaunchError('window')
// when it can't be done (a run that can't get the window is void, measurement.window).
export async function fitWindow(handle, { page = handle.page } = {}) {
  const want = win(handle.kit);
  const cdp = await handle.context.newCDPSession(page);
  try {
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    let seen;
    for (let i = 0; i < WAITS.window_fit_tries; i++) {
      seen = await pageWindow(page);
      const dw = want.w - seen.inner[0], dh = want.h - seen.inner[1];
      if (dw === 0 && dh === 0) break;
      const { bounds } = await cdp.send('Browser.getWindowBounds', { windowId });
      const left = Math.max(seen.avail[0], 0), top = Math.max(seen.avail[1], 0);
      await cdp.send('Browser.setWindowBounds', { windowId, bounds: { left, top, width: bounds.width + dw, height: bounds.height + dh } });
      await sleep(300);
    }
    seen = await pageWindow(page);
    const { bounds } = await cdp.send('Browser.getWindowBounds', { windowId });
    const problems = [];
    if (seen.inner[0] !== want.w || seen.inner[1] !== want.h) problems.push(`page is ${seen.inner.join('x')} CSS px, not ${want.w}x${want.h}`);
    if (seen.dpr !== want.dpr) problems.push(`pixel ratio is ${seen.dpr}, not ${want.dpr} (is the window on the main display?)`);
    const [ax, ay, aw, ah] = seen.avail;
    if (bounds.left < ax || bounds.top < ay || bounds.left + bounds.width > ax + aw || bounds.top + bounds.height > ay + ah) {
      problems.push(`window ${bounds.left},${bounds.top} ${bounds.width}x${bounds.height} isn't wholly on the screen (${aw}x${ah} at ${ax},${ay})`);
    }
    const result = { ...seen, bounds, windowId, ok: problems.length === 0, problems };
    if (!result.ok) throw Object.assign(new LaunchError(`window: ${problems.join('; ')}`, 'window'), { result });
    return result;
  } finally {
    await cdp.detach().catch(() => {});
  }
}

// Opens the harness's three other tabs (§7.1: warm and gpu open them first) in the same window, and
// returns a fresh tab for the build, opened last so it is the front tab.
export async function openOtherTabs(handle, urls) {
  const tabs = [];
  for (let i = 0; i < urls.length; i++) {
    const page = i === 0 ? handle.page : await handle.context.newPage();
    await page.goto(urls[i], { waitUntil: 'load', timeout: WAITS.goto_ms });
    tabs.push(page);
  }
  const build = await handle.context.newPage();
  await build.bringToFront();
  handle.page = build;
  return { tabs, build };
}

// The windows the tabs are in (for the record and the tests: all must share one window).
export async function windowsOf(handle, pages) {
  const ids = [];
  for (const p of pages) {
    const cdp = await handle.context.newCDPSession(p);
    try { ids.push((await cdp.send('Browser.getWindowForTarget')).windowId); } finally { await cdp.detach().catch(() => {}); }
  }
  return ids;
}

// Headless Chrome's user agent with "HeadlessChrome/" read as "Chrome/" (the probe takes a browser for Chrome
// by /\bChrome\/\d/, probe/src/index.ts), read once per channel from a throwaway headless browser with no
// profile of its own.
const uaCache = new Map();
export async function headlessChromeUserAgent(channel = 'chrome') {
  if (uaCache.has(channel)) return uaCache.get(channel);
  const b = await chromium.launch({ channel, headless: true, chromiumSandbox: chromeSandbox().chrome, ignoreDefaultArgs: dropped(false),
    args: ['--no-first-run', '--no-default-browser-check', '--disable-background-networking'] });
  try {
    const c = await b.newContext();
    const p = await c.newPage();
    const ua = (await p.evaluate(() => navigator.userAgent)).replace('HeadlessChrome/', 'Chrome/');
    uaCache.set(channel, ua);
    return ua;
  } finally {
    await b.close().catch(() => {});
  }
}

// G6 in Chrome (§5.7): crashes the GPU process through the browser target. Resolves { ok, wall_ms, why }.
export async function crashGpuProcess(handle) {
  const wall_ms = Date.now();
  if (!handle.browserSession) return { ok: false, wall_ms, why: 'no browser CDP session' };
  try {
    await handle.browserSession.send('Browser.crashGpuProcess');
    return { ok: true, wall_ms, why: null };
  } catch (err) {
    return { ok: false, wall_ms, why: String(err && err.message || err).slice(0, 300) };
  }
}

// Chrome's process list (SystemInfo.getProcessInfo, browser target only): [{ type, pid, cpu_s }].
export async function chromeProcesses(handle) {
  if (!handle.browserSession) return [];
  const { processInfo } = await handle.browserSession.send('SystemInfo.getProcessInfo');
  return processInfo.map((p) => ({ type: String(p.type), pid: p.id, cpu_s: p.cpuTime }));
}

// Chrome's own account of its GPU (SystemInfo.getInfo, browser target only; §7.9, review finding, 2026-11-05):
// { feature_status: { webgl, webgpu, gpu_compositing, rasterization }, gl_renderer, devices }, or null with no CDP
// session. A feature Chrome doesn't list is null.
export const GPU_FEATURES = ['webgl', 'webgpu', 'gpu_compositing', 'rasterization'];
export async function gpuInfo(handle) {
  if (!handle?.browserSession) return null;
  const { gpu } = await handle.browserSession.send('SystemInfo.getInfo');
  const fs = gpu?.featureStatus ?? {};
  return {
    feature_status: Object.fromEntries(GPU_FEATURES.map((k) => [k, typeof fs[k] === 'string' ? fs[k] : null])),
    gl_renderer: typeof gpu?.auxAttributes?.glRenderer === 'string' ? gpu.auxAttributes.glRenderer : null,
    devices: (gpu?.devices ?? []).map((d) => ({ vendor: d.vendorString ?? null, device: d.deviceString ?? null, vendor_id: d.vendorId ?? null, device_id: d.deviceId ?? null, driver_vendor: d.driverVendor ?? null, driver_version: d.driverVersion ?? null })),
  };
}

// Why a run's GPU was not this Mac's Apple GPU drawing in hardware: [text], empty when it was. Any of the four
// features listed and not 'enabled' (WebGL or WebGPU unavailable, software compositing or raster), or a renderer
// that names SwiftShader or other software, or doesn't name Apple. A feature or renderer Chrome doesn't list
// gives nothing (a later Chrome may rename them; the run's files keep what it said).
export function gpuProblems(info) {
  if (!info) return [];
  const out = [];
  for (const [k, v] of Object.entries(info.feature_status ?? {})) if (v !== null && v !== 'enabled') out.push(`${k} is ${v}`);
  const r = info.gl_renderer;
  if (r) {
    if (/swiftshader|llvmpipe|softpipe|software/i.test(r)) out.push(`the renderer is software: ${r}`);
    else if (!/apple/i.test(r)) out.push(`the renderer isn't the Apple GPU: ${r}`);
  }
  return out;
}
