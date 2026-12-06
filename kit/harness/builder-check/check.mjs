// One builder check (kit/harness/DESIGN.md §10.1): copy the build, serve the copy, open headless Chrome on
// the real GPU with a fresh profile behind a guard proxy that allows only the copy's origin, run the probe's
// builder-check sequence (and the requested route, in a second fresh browser), and gather the results.
//
// Nothing from the clone runs outside the browser: the copy is made by safeio.py (through the server's
// intake, in a child process that the time limit can stop), the page runs only inside Chrome, and what the
// page sends back (the probe's posts, the __m1driver messages) is data, cut and never followed.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBuildServer } from '../node/server/build-server.mjs';
import { startGuardProxy } from '../node/server/proxy.mjs';
import { launch, headlessChromeUserAgent } from '../node/driver/launch.mjs';
import { sandboxOk, sandboxWhy } from '../node/lib/sandbox.mjs';
import { exposeDriver } from '../node/driver/binding.mjs';
import { recordConsole, buildUrl, harnessVersion } from '../node/driver/run.mjs';
import { startNetwork, networkLog, writeNdjson } from '../node/driver/network.mjs';
import { shot, pngSize } from '../node/driver/capture.mjs';
import { sequence } from '../node/driver/sequences.mjs';
import { win } from '../node/driver/kit.mjs';
import { WAITS } from '../node/driver/defaults.mjs';
import { cut, isoNow, ndjsonSink } from '../node/lib/util.mjs';
import { chromeOwnTarget, hostPort } from '../node/lib/hosts.mjs';
import { MAX_LIST, RESULT_FORMAT, safeValue, showValue } from './results.mjs';
import { pagePath } from './request.mjs';

const INTAKE_CHILD = fileURLToPath(new URL('./intake-child.mjs', import.meta.url));

// The builder check's own waits. None is a spec number; each says where it comes from.
export const WAIT = Object.freeze({
  // §10.1 load: `__m1` within 120 s. A page that hasn't asked for /m1-kit/probe.js by then never will, and
  // without the probe nothing posts an end, so the page is closed then instead of at the page time limit.
  probe_ms: 120_000,
  // The main screenshot: halfway through the probe's 5 s of drawn() intervals after first play, so it shows
  // the piece playing, and comes before any setup moves it.
  shot_after_first_play_ms: 2500,
  shot_ms: 15_000, // one screenshot may take this long before it is given up
  eval_ms: 2000, // one look into the page (performance marks) may take this long
  poll_ms: 250, // how often the page is looked at for m1:first-play
  end_read_ms: 10_000, // after the probe's end through the binding, how long its end line may take to land
  route_hook_ms: 120_000, // the route's page: the probe waits up to 120 s for the hook before its seconds start
  route_margin_ms: 60_000, // and this much more, for the kit files and the end
  disk_poll_ms: 1000, // how often the free disk space is looked at, while copying and while a page runs
});

// How much of one probe stream the check reads back. The page writes these files through its posts, so
// they are hostile data of any size; the lines the check needs are small (a route of 120 s logs far less).
export const STREAM_READ = Object.freeze({ small: 4 * 1024 * 1024, events: 64 * 1024 * 1024 });

// Reads the lines of <dir>/probe/<stream>.ndjson, at most `max` bytes of it: from the start, or the last
// `max` bytes with `fromEnd`. The line torn at the cut is dropped, and so is any line that isn't JSON.
// Resolves { lines, size, cut }.
export async function readLines(dir, stream, { max = STREAM_READ.small, fromEnd = false } = {}) {
  let fh;
  try {
    fh = await open(join(dir, 'probe', `${stream}.ndjson`), 'r');
  } catch {
    return { lines: [], size: 0, cut: false };
  }
  try {
    const { size } = await fh.stat();
    const n = Math.min(size, max);
    const buf = Buffer.alloc(n);
    let got = 0;
    while (got < n) {
      const { bytesRead } = await fh.read(buf, got, n - got, (fromEnd ? size - n : 0) + got);
      if (!bytesRead) break;
      got += bytesRead;
    }
    const parts = buf.subarray(0, got).toString('utf8').split('\n');
    if (size > max) {
      if (fromEnd) parts.shift();
      else parts.pop();
    }
    const lines = [];
    for (const l of parts) {
      if (!l.trim()) continue;
      try { lines.push(JSON.parse(l)); } catch { /* a torn or broken line */ }
    }
    return { lines, size, cut: size > max };
  } finally {
    await fh.close().catch(() => {});
  }
}

const firstLine = (err) => cut(String(err && err.message ? err.message : err).split('\n')[0], 500);
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));

function within(promise, ms, fallback) {
  let t;
  return Promise.race([promise, new Promise((r) => (t = setTimeout(() => r(fallback), ms)))]).finally(() => clearTimeout(t));
}

export function freeBytes(dir) {
  try {
    const s = statfsSync(dir);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    return null;
  }
}

const gb = (b) => Math.round((b / 1e9) * 10) / 10;

// ---- the copy -------------------------------------------------------------------------------------------

// Copies engine-tests/<team>/<build_dir> into dest with the intake (copy, Brotli, manifest), in a child
// process group of its own. It is stopped (SIGKILL to the group) at the deadline, when `signal` aborts, or
// when the disk the copy goes to falls under minFreeBytes. Resolves { ok, files, disk_bytes, served_bytes,
// refused } or { ok: false, refused: why } (the copy refused the folder) or { ok: false, error }.
export function copyBuild({ clone, rel, dest, deadline, signal = null, minFreeBytes = 0, diskDir }) {
  return new Promise((resolve) => {
    const free0 = freeBytes(diskDir);
    if (minFreeBytes && free0 !== null && free0 < minFreeBytes) {
      resolve({ ok: false, error: `the disk holding ${diskDir} has ${gb(free0)} GB free, under the watcher's --min-free-gb floor of ${gb(minFreeBytes)} GB; nothing was copied` });
      return;
    }
    const child = spawn(process.execPath, [INTAKE_CHILD, clone, rel, dest], { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let stopped = null;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { if (stdout.length < 1_000_000) stdout += d; });
    child.stderr.on('data', (d) => { if (stderr.length < 64_000) stderr += d; });
    const kill = (why) => {
      if (stopped) return;
      stopped = why;
      try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* gone */ } }
    };
    const timer = setInterval(() => {
      if (Date.now() >= deadline) kill('the check reached its time limit while copying the build');
      else if (signal?.aborted) kill('the watcher was stopped');
      else if (minFreeBytes) {
        const free = freeBytes(diskDir);
        if (free !== null && free < minFreeBytes) kill(`the disk fell to ${gb(free)} GB free while copying, under the watcher's --min-free-gb floor of ${gb(minFreeBytes)} GB`);
      }
    }, WAIT.disk_poll_ms);
    const onAbort = () => kill('the watcher was stopped');
    signal?.addEventListener('abort', onAbort, { once: true });
    child.on('error', (err) => {
      clearInterval(timer);
      resolve({ ok: false, error: `could not start the copy: ${firstLine(err)}` });
    });
    child.on('close', (code) => {
      clearInterval(timer);
      signal?.removeEventListener('abort', onAbort);
      if (stopped) {
        try { rmSync(dest, { recursive: true, force: true }); } catch { /* left for the lead */ }
        resolve({ ok: false, error: stopped });
        return;
      }
      let j = null;
      try { j = JSON.parse(stdout.trim().split('\n').pop()); } catch { j = null; }
      if (code === 0 && j?.ok) resolve(j);
      else if (code === 3 && j) resolve({ ok: false, refused: String(j.refused ?? 'refused') });
      else resolve({ ok: false, error: cut(`the copy failed (exit ${code}): ${j?.error ?? stderr.trim()}`) });
    });
  });
}

// ---- screenshots ----------------------------------------------------------------------------------------

// A CDP PNG of the kit's window at scale 1 (§10.1: 1600 x 900), saved to path. Resolves { file, size } or
// { error }.
async function takeShot(handle, page, kit, path) {
  const want = win(kit);
  const work = (async () => {
    const cdp = await handle.context.newCDPSession(page);
    try {
      const buf = await shot(cdp, kit, 1);
      const size = pngSize(buf);
      writeFileSync(path, buf);
      return { size, ok: !!size && size[0] === want.w && size[1] === want.h };
    } finally {
      await cdp.detach().catch(() => {});
    }
  })();
  const r = await within(work.catch((err) => ({ error: firstLine(err) })), WAIT.shot_ms, { error: `no screenshot within ${WAIT.shot_ms} ms` });
  return r;
}

async function evalIn(page, fn) {
  try {
    return await within(page.evaluate(fn), WAIT.eval_ms, null);
  } catch {
    return null;
  }
}

// ---- one page -------------------------------------------------------------------------------------------

// Opens one fresh headless Chrome at url and waits for the probe's end, the page's crash, the route's seconds
// or the time limit. p: { label, runId, dir, url, hasTouch, until, mainShot (path|null), setupShot (path|null),
// routeSeconds (number|null) }. Resolves what the page did: status, end line, console errors, network log,
// websockets, proxy refusals, screenshots.
async function runPage(o, p) {
  const out = {
    label: p.label, run: p.runId, url: p.url, status: null, goto_error: null, how: null, end: null,
    console: [], network: [], websockets: [], proxy: [], browser: null, shot: null, setup_shot: null,
    env_at: null, ran_ms: null, notes: [],
  };
  mkdirSync(join(p.dir, 'probe'), { recursive: true });
  o.server.registerRun({ id: p.runId, dir: p.dir });
  const proxySink = ndjsonSink(join(p.dir, 'proxy.ndjson'));
  let proxy = null;
  let handle = null;
  let net = null;
  let rec = null;
  let unlisten = null;
  let done = false;
  let endResolve;
  const ended = new Promise((r) => (endResolve = r));
  const fire = (how) => endResolve(how);
  const timers = [];
  try {
    proxy = await startGuardProxy({
      port: o.proxyPort,
      allow: [`localhost:${o.port}`],
      log: (l) => {
        if (out.proxy.length < 5000) out.proxy.push(l);
        proxySink(l);
      },
    });
    const ua = await headlessChromeUserAgent('chrome').catch(() => null);
    handle = await launch({
      browser: 'chrome', runId: p.runId, profilesDir: o.profilesDir, kit: o.kit, headed: false, measured: false, crashable: false,
      proxy: { url: proxy.url, allow: proxy.allow }, hasTouch: !!p.hasTouch, userAgent: ua, extraArgs: o.chromeArgs ?? [],
      log: (l) => out.notes.push(cut(`${l.level}: ${l.msg}`, 500)),
    });
    out.browser = { name: handle.name, version: handle.version, headless: true, fallback_from: handle.fallback_from, sandbox: handle.sandbox ?? null };
    if (handle.fallback_from) out.notes.push(`Google Chrome didn't start, so Playwright's Chromium ran instead (${handle.fallback_why})`);
    const page = handle.page;
    rec = recordConsole([page], join(p.dir, 'console.ndjson'), { tag: () => p.label });
    page.on('console', (m) => {
      if (m.type() !== 'error' || out.console.length >= 1000) return;
      let at = null;
      try { const l = m.location(); at = l && l.url ? cut(`${l.url}:${l.lineNumber}`, 512) : null; } catch { /* none */ }
      out.console.push({ page: p.label, kind: 'console', text: cut(m.text()), at });
    });
    page.on('pageerror', (e) => { if (out.console.length < 1000) out.console.push({ page: p.label, kind: 'pageerror', text: cut(String(e && e.stack ? e.stack : e)) }); });
    page.on('crash', () => fire('crash'));
    page.on('close', () => fire('closed'));
    handle.context.on('page', (other) => {
      if (other === page) return;
      rec.attach(other);
      other.on('pageerror', (e) => { if (out.console.length < 1000) out.console.push({ page: `${p.label}-popup`, kind: 'pageerror', text: cut(String(e && e.stack ? e.stack : e)) }); });
    });
    net = await startNetwork(handle.context, page, { cacheDisabled: true, log: (l) => out.notes.push(cut(`net: ${l.msg}`, 500)) });
    net.cdp.on('Network.webSocketCreated', (e) => { if (out.websockets.length < 1000) out.websockets.push({ url: cut(String(e && e.url ? e.url : ''), 2048) }); });
    unlisten = o.server.onPost((rid, stream) => {
      if (rid !== p.runId) return;
      if (stream === 'end') fire('end');
      if (stream === 'env' && out.env_at === null) {
        out.env_at = Date.now();
        if (p.routeSeconds) timers.push(setTimeout(() => fire('seconds'), p.routeSeconds * 1000));
      }
    });
    await exposeDriver(handle.context, {
      phase: async (m) => {
        if (p.setupShot && m.name === 'builder-setup' && m.edge === 'end' && !out.setup_shot) {
          out.setup_shot = { pending: true };
          out.setup_shot = await takeShot(handle, page, o.kit, p.setupShot);
        }
        return { ok: true };
      },
      frame: () => ({ ok: true }), // stepped routes (R1 to R6): frames are answered at once; no stills are kept
      'crash-gpu': () => ({ ok: false, why: 'the builder check runs no device loss' }),
      burst: () => ({ ok: true }),
      end: () => {
        fire('end-binding');
        return { ok: true };
      },
    }, { isBuildPage: (pg) => pg === page, log: (l) => out.notes.push(cut(`${l.level}: ${l.msg}`, 500)) });

    const t0 = Date.now();
    const left = Math.max(1000, p.until - t0);
    const resp = await page.goto(p.url, { waitUntil: 'commit', timeout: Math.min(WAITS.goto_ms, left) }).catch((err) => {
      out.goto_error = firstLine(err);
      return null;
    });
    out.status = resp ? resp.status() : null;
    if (!resp) fire('load-failed');
    else if (out.status < 200 || out.status > 299) fire('load-failed');
    // no probe, no end: a page that never asks for /m1-kit/probe.js is closed once the hook's wait is over
    timers.push(setTimeout(() => {
      const asked = net.requests().some((r) => {
        try { const u = new URL(r.url); return u.origin === o.origin && u.pathname === '/m1-kit/probe.js'; } catch { return false; }
      });
      if (!asked) fire('no-probe');
    }, Math.min(WAIT.probe_ms, left)));

    // the main screenshot, at first play + 2.5 s (page time)
    const shotLoop = p.mainShot ? (async () => {
      while (!done) {
        const r = await evalIn(page, () => {
          const e = performance.getEntriesByName('m1:first-play');
          return [performance.now(), e.length ? e[0].startTime : null];
        });
        if (Array.isArray(r) && typeof r[0] === 'number' && typeof r[1] === 'number') {
          const wait = r[1] + WAIT.shot_after_first_play_ms - r[0];
          const t = Date.now() + wait;
          while (!done && Date.now() < t) await sleep(Math.min(100, t - Date.now()));
          if (!done) {
            out.shot = { pending: true };
            out.shot = { ...(await takeShot(handle, page, o.kit, p.mainShot)), when: 'first play + 2.5 s' };
          }
          return;
        }
        await sleep(WAIT.poll_ms);
      }
    })() : Promise.resolve();

    timers.push(setTimeout(() => fire('time-limit'), Math.max(0, p.until - Date.now())));
    // the page's posts land on this disk: the page is stopped if it falls under the watcher's floor
    if (o.minFreeBytes) {
      timers.push(setInterval(() => {
        const free = freeBytes(p.dir);
        if (free !== null && free < o.minFreeBytes) {
          out.disk_free_gb = gb(free);
          fire('disk-floor');
        }
      }, WAIT.disk_poll_ms));
    }
    const onAbort = () => fire('stopped');
    if (o.signal) {
      if (o.signal.aborted) fire('stopped');
      else o.signal.addEventListener('abort', onAbort, { once: true });
    }
    out.how = await ended;
    if (o.signal) o.signal.removeEventListener('abort', onAbort);
    if (out.how === 'end-binding') {
      // the probe posts its end line before it calls the driver's end; give it a moment to land
      const t = Date.now() + WAIT.end_read_ms;
      while (Date.now() < t && !(await readLines(p.dir, 'end', { fromEnd: true })).lines.length) await sleep(200);
    }
    // a screenshot still being taken (main or setup) finishes first
    for (let i = 0; i < 150 && (out.shot?.pending || out.setup_shot?.pending); i++) await sleep(100);
    done = true;
    await within(shotLoop, WAIT.shot_ms + 1000, null);
    out.ran_ms = out.env_at !== null ? Date.now() - out.env_at : null;
    const alive = !['crash', 'closed'].includes(out.how);
    if (p.mainShot && !out.shot && alive && resp) {
      out.shot = { ...(await takeShot(handle, page, o.kit, p.mainShot)), when: `the page's end (${out.how}), since first play never came` };
    }
    // the network log, read before the browser closes (closing would mark every open request failed)
    const timeOrigin = alive ? await evalIn(page, () => performance.timeOrigin) : null;
    out.network = networkLog(net.requests(), { timeOrigin: typeof timeOrigin === 'number' ? timeOrigin : null, origin: o.origin });
    await writeNdjson(join(p.dir, 'network.ndjson'), out.network).catch(() => {});
    const ends = (await readLines(p.dir, 'end', { fromEnd: true })).lines;
    out.end = ends.length ? ends[ends.length - 1] : null;
    out.env = (await readLines(p.dir, 'env')).lines[0] ?? null;
    const graphics = (await readLines(p.dir, 'graphics', { fromEnd: true })).lines;
    const path = graphics.filter((g) => g && g.kind === 'path').pop();
    out.graphics_path = path ? safeValue(path.path ?? null) : null;
  } catch (err) {
    out.error = firstLine(err);
  } finally {
    done = true;
    for (const t of timers) clearTimeout(t);
    if (unlisten) unlisten();
    if (net) await net.stop().catch(() => {});
    if (handle) await handle.close().catch(() => {});
    if (rec) await rec.close().catch(() => {});
    if (proxy) await proxy.close().catch(() => {});
    await proxySink.close().catch(() => {});
    await o.server.unregisterRun(p.runId).catch(() => {});
  }
  return out;
}

// ---- the result's parts ---------------------------------------------------------------------------------

const PROBE_POST = '/m1-kit/api/post';
// Chrome asks every origin for /favicon.ico by itself. Its failure is listed, marked browser_own, and doesn't
// count against the build: it is the browser's request, and no check of the spec looks at it.
const FAVICON = '/favicon.ico';

export function failedRequests(pageRuns) {
  const out = [];
  for (const pr of pageRuns) {
    for (const r of pr.network) {
      if (r.harness && r.path === PROBE_POST) continue; // the probe's own posts: a harness matter, never the build's
      const failed = r.failed && !r.failed.canceled;
      const bad = typeof r.status === 'number' && r.status >= 400;
      if (!failed && !bad) continue;
      const e = { page: pr.label, url: r.url, method: r.method, type: r.type, status: r.status ?? null, error: r.failed ? (r.failed.error ?? r.failed.blocked ?? 'failed') : null };
      if (r.same_origin && r.path === FAVICON && r.type === 'Other') e.browser_own = true;
      out.push(e);
    }
  }
  return out;
}

// Console errors from both pages; Chrome's own line for a missing /favicon.ico is marked browser_own.
export function consoleErrors(pageRuns, origin) {
  const out = [];
  for (const pr of pageRuns) {
    for (const c of pr.console) {
      const e = { ...c };
      if (typeof c.at === 'string' && c.at.startsWith(`${origin}${FAVICON}:`) && /^Failed to load resource/.test(String(c.text))) e.browser_own = true;
      out.push(e);
    }
  }
  return out;
}

const counts = (list) => list.filter((e) => !e.browser_own).length;

// Every origin but the build's that a page or its workers reached for: requests, and WebSockets (the network log's
// rows of type WebSocket, the page's and its workers'; and the page's own list). A WebSocket compares as its http(s)
// twin, so a socket to the build's own origin isn't another origin; it is listed under its own ws(s) origin.
const twin = (u) => (u.protocol === 'ws:' || u.protocol === 'wss:' ? `${u.protocol === 'wss:' ? 'https:' : 'http:'}//${u.host}` : u.origin);
export function otherOrigins(pageRuns, origin) {
  const by = new Map();
  const add = (pr, url, kind, failed) => {
    let o;
    try {
      const u = new URL(url);
      if (u.protocol === 'data:' || u.protocol === 'blob:' || u.protocol === 'about:') return;
      if (twin(u) === origin) return;
      o = u.origin === 'null' ? `${u.protocol}` : u.origin;
    } catch {
      return;
    }
    const e = by.get(o) ?? { origin: o, n: 0, first: url, kinds: [], pages: [], reached: false };
    e.n++;
    if (!e.kinds.includes(kind)) e.kinds.push(kind);
    if (!e.pages.includes(pr.label)) e.pages.push(pr.label);
    if (!failed) e.reached = true;
    by.set(o, e);
  };
  for (const pr of pageRuns) {
    const sockets = new Set();
    for (const r of pr.network) {
      if (r.type === 'WebSocket') sockets.add(r.url);
      // a WebSocket that opened (101) reached its origin; the guard proxy lets none through
      add(pr, r.url, r.type === 'WebSocket' ? 'websocket' : r.type ?? 'request', r.type === 'WebSocket' ? r.status !== 101 : !!r.failed || r.status === null);
    }
    for (const w of pr.websockets ?? []) if (!sockets.has(w.url)) add(pr, w.url, 'websocket', true);
  }
  return [...by.values()].sort((a, b) => b.n - a.n);
}

// Every connection the guard proxy refused, by host:port (lib/hosts.mjs: a plain proxied request's absolute URL is
// cut to its host and port, so no path or query reaches the result). chrome_own marks one of Chrome's own background
// hosts (driver/defaults.mjs CHROME_OWN_HOSTS) that no page request or socket asked for; every other one counts
// against the build, as G9-network counts it (a preconnect or a WebSocket can leave no request in the network log;
// review finding, 2026-11-05).
export function proxyBlocked(pageRuns) {
  const asked = new Set();
  for (const pr of pageRuns) {
    for (const r of [...(pr.network ?? []), ...(pr.websockets ?? [])]) {
      if (r && typeof r.url === 'string' && /^(https?|wss?):/i.test(r.url) && r.same_origin !== true) asked.add(hostPort(r.url));
    }
  }
  const by = new Map();
  for (const pr of pageRuns) {
    for (const l of pr.proxy) {
      if (!l || l.allowed !== false) continue;
      const key = hostPort(l.target);
      const e = by.get(key) ?? { target: key, method: l.method ?? null, n: 0, pages: [], chrome_own: chromeOwnTarget(key) && !asked.has(key) };
      e.n++;
      if (!e.pages.includes(pr.label)) e.pages.push(pr.label);
      by.set(key, e);
    }
  }
  return [...by.values()].sort((a, b) => b.n - a.n);
}

// The /m1-kit/ files the build loaded itself (the network log's kit_borrowed rows): the harness serves them for the
// probe, and a shipped build would break without them (DESIGN.md gap 64; review finding, 2026-11-05).
export function kitBorrowed(pageRuns) {
  const by = new Map();
  for (const pr of pageRuns) {
    for (const r of pr.network ?? []) {
      if (!r || !r.kit_borrowed || typeof r.path !== 'string') continue;
      const e = by.get(r.path) ?? { path: cut(r.path, 300), n: 0, pages: [] };
      e.n++;
      if (!e.pages.includes(pr.label)) e.pages.push(pr.label);
      by.set(r.path, e);
    }
  }
  return [...by.values()];
}

// The probe's builder-check frames (probe sequences.ts seqBuilderCheck): 5 s of rAF-time intervals after first
// play, read field by field, and a note for each rule they break, so a team sees it before its deadline (the
// measured runs judge the same rules: review findings, 2026-11-05). Each note says what 1.0.0's G4 makes of it
// (the lead's answer on gap 21, 2026-11-06): an interval under the cap and a drawn() outside a rAF callback
// break the frame cap and fail G4; a drawn() at a timestamp already drawn at is no second frame, so it is
// reported, not failed.
export function framesOf(fr, notes) {
  const calls = obj(fr?.call_times);
  const frames = {
    n: num(fr?.n) ?? 0, p50: num(fr?.p50), p95: num(fr?.p95), p99: num(fr?.p99),
    frame_cap_ms: num(fr?.frame_cap_ms), under_cap: num(fr?.under_cap), under_cap_share: num(fr?.under_cap_share),
    same_raf: num(fr?.same_raf), outside_raf: num(fr?.outside_raf), drawn_calls: num(fr?.drawn_calls),
    call_times: calls ? { n: num(calls.n) ?? 0, p50: num(calls.p50), p95: num(calls.p95), p99: num(calls.p99) } : null,
  };
  if (frames.under_cap) notes.push(`frames: ${frames.under_cap} of ${frames.n} rAF-time intervals were under the frame cap's ${frames.frame_cap_ms} ms (quality_tiers.frame_cap): draw only in a rAF callback at least that long after the last drawn frame's timestamp; in a measured run this breaks the frame cap and fails G4`);
  if (frames.same_raf) notes.push(`frames: drawn() was called ${frames.same_raf} time(s) at a rAF timestamp already drawn at (test_hook.drawn: once per drawn frame); such a call is no second frame, so the measured runs report it and don't fail it`);
  if (frames.outside_raf) notes.push(`frames: ${frames.outside_raf} of ${frames.drawn_calls ?? '?'} drawn() calls came outside a requestAnimationFrame callback, so they have no rAF time and can't be timed; in a measured run this breaks the frame cap (a build draws only in a rAF callback) and fails G4; a build that draws in a worker passes drawn(performance.timeOrigin + its rAF timestamp) (DESIGN.md §5.1, gap 14)`);
  if (!frames.n && frames.drawn_calls) notes.push('frames: no frame intervals could be measured from rAF times; the times between drawn() calls are in frames.call_times, and the report sends such runs to the lead (gap 53)');
  return frames;
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// The hook check (§10.1): the probe's report of the functions, state() and events, as one list of missing
// paths and one of wrong types.
// The page's lines are hostile data: an end line's summary is read field by field, and every value from it
// that reaches the result goes through safeValue or showValue (results.mjs).
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : null);
const firstOf = (x, n = MAX_LIST * 5) => (Array.isArray(x) ? x.slice(0, n) : []);
const errorOf = (line) => (line ? showValue(line.error ?? line.void ?? 'no error given', 300) : null);

export function hookCheck(bc, end, env, kit) {
  const version = typeof obj(bc)?.hook?.version === 'string' ? cut(bc.hook.version, 200) : (typeof obj(env)?.hook_version === 'string' ? cut(env.hook_version, 200) : null);
  if (!obj(bc)) {
    let why;
    if (!obj(end)) why = 'the probe sent no end line, so the hook was never checked';
    else if (end.error === 'hook') {
      const d = obj(obj(end.summary)?.error_detail) ?? {};
      if (d.why === 'missing') why = `window.__m1 didn't appear within ${num(d.waited_ms) ?? 120000} ms`;
      else if (d.why === 'version') why = `window.__m1.version is ${showValue(d.got, 200)}, not the kit's ${JSON.stringify(kit.hook_version)}`;
      else why = `the hook failed: ${showValue(d, 300)}`;
    } else why = `the probe's builder-check sequence didn't finish (${errorOf(end)})`;
    return { ok: false, version, missing: [], wrong_type: [], why };
  }
  const h = obj(bc.hook) ?? {};
  const st = obj(h.state) ?? {};
  const ev = obj(h.events) ?? {};
  const missing = safeValue([...firstOf(h.missing), ...firstOf(st.missing), ...firstOf(ev.missing)]);
  const wrong = safeValue([...firstOf(h.wrong_type), ...firstOf(st.wrong_type), ...firstOf(ev.wrong_type)]);
  if (st.error) wrong.push({ path: 'state()', expected: 'a value', got: `threw: ${showValue(st.error, 300)}` });
  const out = { ok: h.ok === true, version, missing, wrong_type: wrong };
  if (firstOf(ev.unknown_types).length) out.unknown_event_types = safeValue(firstOf(ev.unknown_types));
  if (firstOf(st.unparsed).length) out.unchecked_fields = safeValue(firstOf(st.unparsed));
  if (version !== kit.hook_version) {
    out.ok = false;
    out.why = `window.__m1.version is ${JSON.stringify(version)}, not the kit's ${JSON.stringify(kit.hook_version)}`;
  }
  return out;
}

// The route's events counted by type: at most MAX_LIST types by name (the commonest), the rest summed.
export function countEvents(lines) {
  const by = new Map();
  let total = 0;
  for (const e of lines) {
    if (!e || typeof e !== 'object' || typeof e.type !== 'string') continue;
    total++;
    const t = e.type.slice(0, 64);
    by.set(t, (by.get(t) ?? 0) + 1);
  }
  const sorted = [...by.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const out = { total, by: Object.fromEntries(sorted.slice(0, MAX_LIST)), other: null };
  if (sorted.length > MAX_LIST) {
    const rest = sorted.slice(MAX_LIST);
    out.other = { types: rest.length, events: rest.reduce((s, [, n]) => s + n, 0) };
  }
  return out;
}

// ---- the check ------------------------------------------------------------------------------------------

// o: { check, team, clone, request, dir (H/builder-check/<team>/<check>), port, proxyPort, certDir, profilesDir,
//      kit, kitDataPath, deadline (epoch ms), pageMs, minFreeBytes, keepCopy, signal, say, chromeArgs (tests) }
// Resolves { result, files: { name: path } }: the result before §10.2's cuts, and the screenshots to send.
export async function runCheck(o) {
  const started = isoNow();
  const say = o.say ?? (() => {});
  const req = o.request;
  const kit = o.kit;
  const notes = [];
  const outDir = join(o.dir, 'out');
  mkdirSync(outDir, { recursive: true });
  const files = {};
  const result = {
    format: RESULT_FORMAT, id: req.id, check: o.check, team: o.team, started, ended: null, ok: false,
    refused: null, error: null, checks: null, screenshots: [], harness: harnessVersion(), kit: kit.hook_version,
    request: { ...req }, test: Boolean(kit.placeholder), browser: null, graphics_path: null, intake: null,
    proxy_blocked: [], kit_borrowed: [], notes,
  };
  if (kit.placeholder) notes.push('kit data is a placeholder (kit/assets/ or kit/routes/ is missing), so this is a test check');

  // 1. the copy (§10.1 step 2), both caps off
  const rel = `engine-tests/${o.team}/${req.build_dir}`;
  const staged = join(o.dir, 'staged');
  say(`copying ${rel}`);
  const copied = await copyBuild({ clone: o.clone, rel, dest: staged, deadline: o.deadline, signal: o.signal, minFreeBytes: o.minFreeBytes ?? 0, diskDir: o.dir });
  if (!copied.ok) {
    result.error = copied.refused ? `the build folder ${rel} was refused: ${copied.refused}` : copied.error;
    result.ended = isoNow();
    return { result, files };
  }
  result.intake = { files: copied.files, disk_bytes: copied.disk_bytes, served_bytes: copied.served_bytes, refused: copied.refused ?? [] };
  if (result.intake.refused.length) notes.push(`${result.intake.refused.length} entries of the build folder were left out of the copy (links, special files, extra hard links or bad names); see intake.refused`);

  // 2. the server (§10.1 step 3); the guard proxy is started per page, so each page's refusals are its own
  let server = null;
  const pageRuns = [];
  try {
    server = await startBuildServer({ name: o.team, staged, port: o.port, certDir: o.certDir, kitDataPath: o.kitDataPath, log: join(o.dir, 'server.ndjson') });
    const origin = server.origin;
    const ctx = { ...o, server, origin };
    const page = pagePath(req.page);

    // 3. the builder-check page (§10.1 step 4): the fixed checks and the setup
    const checkUrl = buildUrl(origin, { page, route: 'builder-check', tier: req.tier, runIdValue: o.check, extra: { 'm1-setup': req.setup ?? null } });
    say(`opening ${checkUrl}`);
    const cp = await runPage(ctx, {
      label: 'check', runId: o.check, dir: join(o.dir, 'check'), url: checkUrl, hasTouch: false,
      until: Math.min(o.deadline, Date.now() + o.pageMs), mainShot: join(outDir, 'screenshot.png'),
      setupShot: req.setup ? join(outDir, 'setup.png') : null, routeSeconds: null,
    });
    pageRuns.push(cp);

    // 4. the route, in a fresh browser of its own (§10.1 step 4, "or at the requested route")
    let rp = null;
    let routeMode = null;
    if (req.route && !o.signal?.aborted && Date.now() < o.deadline) {
      const seq = sequence(kit, req.route);
      routeMode = seq && seq.mode === 'check' ? 'check' : (seq ? seq.mode : 'check');
      if (routeMode !== 'check') notes.push(`${req.route} plays only in ${routeMode} mode in the probe (§5.7), so it ran stepped in that mode, with each frame answered at once and no stills kept`);
      const routeUrl = buildUrl(origin, { page, route: req.route, tier: req.tier, runIdValue: `${o.check}-route`, mode: routeMode === 'check' ? 'check' : null });
      say(`opening ${routeUrl} for ${req.seconds} s`);
      rp = await runPage(ctx, {
        label: 'route', runId: `${o.check}-route`, dir: join(o.dir, 'route'), url: routeUrl, hasTouch: seq?.device === 'touch',
        until: Math.min(o.deadline, Date.now() + WAIT.route_hook_ms + req.seconds * 1000 + WAIT.route_margin_ms),
        mainShot: null, setupShot: null, routeSeconds: req.seconds,
      });
      pageRuns.push(rp);
    } else if (req.route) notes.push('the route did not run: the check reached its time limit or the watcher was stopped');

    // 5. the results (§10.1 step 5)
    const end = obj(cp.end);
    const summary = obj(end?.summary);
    const bc = obj(summary?.builder_check);
    const hookMs = num(summary?.hook_at_ms);
    const statusOk = typeof cp.status === 'number' && cp.status >= 200 && cp.status <= 299;
    const load = { ok: statusOk && hookMs !== null, status: cp.status, hook_ms: hookMs };
    if (!load.ok) {
      if (cp.goto_error) load.why = `the page didn't load: ${cp.goto_error}`;
      else if (!statusOk) load.why = `the page answered HTTP ${cp.status}`;
      else if (cp.how === 'no-probe') load.why = `the page never asked for /m1-kit/probe.js within ${WAIT.probe_ms} ms, so nothing could check it`;
      else if (cp.how === 'crash') load.why = 'the page crashed';
      else if (!end) load.why = `the probe sent no end line (${cp.how})`;
      else load.why = `window.__m1 didn't appear within 120 s (${errorOf(end)})`;
    }
    const marksSrc = obj(bc?.marks);
    const pageMarks = obj(summary?.marks) ?? {};
    const marks = marksSrc ? {
      ok: marksSrc.ok === true,
      first_interactive_frame_ms: num(marksSrc.first_interactive_frame_ms),
      first_play_ms: num(marksSrc.first_play_ms),
      start_pressed: marksSrc.start_pressed === true,
      started: marksSrc.started === true,
    } : {
      ok: false,
      first_interactive_frame_ms: num(pageMarks['m1:first-interactive-frame']),
      first_play_ms: num(pageMarks['m1:first-play']),
      start_pressed: false,
      started: false,
      why: "the probe's builder-check sequence didn't finish, so these are only the marks the page made",
    };
    const hook = hookCheck(bc, end, cp.env, kit);
    const frames = framesOf(obj(bc?.frames), notes);
    if (cp.shot && !cp.shot.error) {
      files['screenshot.png'] = join(outDir, 'screenshot.png');
      result.screenshots.push('screenshot.png');
      if (!cp.shot.ok) notes.push(`the screenshot came out ${cp.shot.size ? cp.shot.size.join(' x ') : 'unreadable'}, not the kit's window`);
      if (cp.shot.when && cp.shot.when !== 'first play + 2.5 s') notes.push(`the screenshot was taken at ${cp.shot.when}`);
    } else if (cp.shot?.error) notes.push(`no screenshot: ${cp.shot.error}`);
    else notes.push('no screenshot: the page never showed');
    let setup = null;
    if (req.setup) {
      const shotOk = !!cp.setup_shot && !cp.setup_shot.error && !cp.setup_shot.pending;
      setup = { name: req.setup, ok: obj(bc?.setup)?.ok === true && shotOk, screenshot: shotOk ? 'setup.png' : null };
      if (shotOk) {
        files['setup.png'] = join(outDir, 'setup.png');
        result.screenshots.push('setup.png');
      }
      // the probe's own word on the setup comes first (it records why a setup() threw, probe sequences.ts)
      const probeWhy = obj(bc?.setup)?.ok === false && typeof obj(bc?.setup)?.why === 'string' ? safeValue(obj(bc.setup).why) : null;
      if (!setup.ok) setup.why = !bc ? `the probe's builder-check sequence didn't reach the setup (${end ? errorOf(end) : cp.how})` : (probeWhy ?? cp.setup_shot?.error ?? (shotOk ? 'the setup failed' : 'no setup screenshot'));
    }
    let route = null;
    if (req.route) {
      if (!rp) route = { id: req.route, mode: routeMode, seconds: req.seconds, ok: false, ended: 'not run', ran_ms: null, events_total: 0, events: {} };
      else {
        const evRead = await readLines(join(o.dir, 'route'), 'events', { max: STREAM_READ.events });
        const ev = countEvents(evRead.lines);
        const rend = obj(rp.end);
        const crashed = rp.how === 'crash' || rp.how === 'closed';
        const reachedSeconds = rp.how === 'seconds';
        route = {
          id: req.route, mode: routeMode, seconds: req.seconds,
          ok: !crashed && !rp.error && rp.env_at !== null && (reachedSeconds || rend?.ok === true),
          ended: rp.how, ran_ms: rp.ran_ms,
          error: rend ? safeValue(rend.error ?? rend.void ?? null) : null,
          events_total: ev.total, events: ev.by,
        };
        if (ev.other) route.events_other = ev.other;
        if (evRead.cut) notes.push(`the route's events file was ${evRead.size} bytes; only its first ${STREAM_READ.events} were counted`);
        if (!route.ok) {
          if (rp.error) route.why = rp.error;
          else if (crashed) route.why = 'the page crashed';
          else if (rp.env_at === null) route.why = `the route never started (${rend ? errorOf(rend) : rp.how})`;
          else route.why = `the route ended before its seconds with ${rend ? errorOf(rend) : rp.how}`;
        }
      }
    }
    const consoleErrs = consoleErrors(pageRuns, origin);
    const failed = failedRequests(pageRuns);
    const others = otherOrigins(pageRuns, origin);
    result.checks = { load, marks, hook, console_errors: consoleErrs, failed_requests: failed, other_origins: others, frames, setup, route };
    if (failed.some((e) => e.browser_own)) notes.push(`Chrome asked for ${FAVICON} by itself and the build has none: listed as browser_own, not counted`);
    result.browser = cp.browser;
    result.graphics_path = cp.graphics_path ?? null;
    result.proxy_blocked = proxyBlocked(pageRuns);
    const refusedTheirs = result.proxy_blocked.filter((b) => !b.chrome_own);
    if (result.proxy_blocked.some((b) => b.chrome_own)) notes.push("proxy_blocked marks chrome_own the connections to Chrome's own background hosts (driver/defaults.mjs CHROME_OWN_HOSTS) that no page asked for; they don't count against the build");
    if (refusedTheirs.length) notes.push(`the guard proxy refused ${refusedTheirs.length} host(s) the build reached for, first ${refusedTheirs[0].target}: each counts against the build, as G9-network counts it, even with no request in the network log (a preconnect, a WebSocket)`);
    result.kit_borrowed = kitBorrowed(pageRuns);
    for (const b of result.kit_borrowed.slice(0, 10)) notes.push(`the build loads ${b.path} from the harness's /m1-kit/, which the harness serves only for its probe: bundle your own copy (the report sends this to the lead)`);
    for (const pr of pageRuns) {
      if (pr.error) notes.push(`${pr.label} page: harness error: ${pr.error}`);
      for (const n of pr.notes.slice(0, 20)) notes.push(`${pr.label} page: ${n}`);
      if (pr.how === 'time-limit') notes.push(`${pr.label} page: stopped at its time limit`);
      if (pr.how === 'stopped') notes.push(`${pr.label} page: stopped because the watcher was stopped`);
    }
    const errs = pageRuns.filter((pr) => pr.error).map((pr) => `${pr.label} page: ${pr.error}`);
    for (const pr of pageRuns) {
      if (pr.how === 'disk-floor') errs.push(`${pr.label} page: stopped when the disk holding the check's folder fell to ${pr.disk_free_gb} GB free, under the watcher's --min-free-gb floor of ${gb(o.minFreeBytes)} GB`);
    }
    // Chrome's sandbox (§7.1): a check whose Chrome ran without it, outside any macOS sandbox, isn't a check
    for (const pr of pageRuns) {
      if (pr.browser && !sandboxOk(pr.browser)) errs.push(`${pr.label} page: ${sandboxWhy(pr.browser)}`);
    }
    if (errs.length) result.error = `harness error: ${errs.join('; ')}`;
    result.ok = !result.error && load.ok && marks.ok && hook.ok && counts(consoleErrs) === 0 && counts(failed) === 0 && others.length === 0 &&
      refusedTheirs.length === 0 && (setup === null || setup.ok) && (route === null || route.ok);
  } catch (err) {
    result.error = `harness error: ${firstLine(err)}`;
    result.ok = false;
  } finally {
    if (server) await server.close().catch(() => {});
    if (!o.keepCopy) {
      try {
        rmSync(join(staged, 'files'), { recursive: true, force: true });
        rmSync(join(staged, 'br'), { recursive: true, force: true });
      } catch { /* left for the lead */ }
    }
  }
  result.ended = isoNow();
  return { result, files };
}
