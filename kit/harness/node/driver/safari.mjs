// m1 safari (kit/harness/DESIGN.md §7.8, §7.3, §7.10): the lead's Safari runs. Safari is never automated:
// the command starts the build server, the tabs server and the memory sampler, registers the run, prints the
// lead's six steps, and waits for the probe's end.
//
// Safari has no driver binding (§5.10), so everything the driver learns comes from the probe's posts and
// from footprint.py:
//   - footprint.py watch samples, every 250 ms, the CPU time and footprint of every process Safari is
//     responsible for (its WebContent and GPU processes among them), listing them again every 5 s;
//   - the probe's burst (phases stream, burst start and end, in page time) is turned into wall time with the
//     document's time origin (graphics lines: wall − t), and the WebContent process whose CPU time rose most
//     over it is the tab (memory.mjs pickByBurst); without a burst, the one whose CPU time rose most over
//     the run (pickByCpu);
//   - memory.ndjson gets a round every mem_every_ms from the newest sample; the round when the end post
//     lands is the resident one (§7.3, gap 27); memory.json as the Chrome runs write it.
// `--safari-60fps on|off` sets m1-hz to 60 or 120 (the probe's default, 120, when it isn't given) and is
// recorded (run.json safari_60fps, measurement.window).
//
// `--builds A=DIR,B=DIR,… --ports A-B` runs the builds one after another, holding the machine lock (kind
// safari) for the whole round, and prints the moment the round's last report is written (§7.8). Each team gets
// one report, at hour 36 of its own building (kit/m1-scoring.yaml, timeline); a round is the teams whose hour 36
// falls together, so the teams that start on 2026-11-07 share a round and the one from 03:00 on 2026-11-08 has
// its own. Before anything starts it refuses when `lsof -nP -iTCP -sTCP:LISTEN` shows a listener on --team-ports.
//
// `--stand-in webkit` (tests only): Playwright's WebKit, headless, does the lead's steps (the three tabs,
// then the build URL), with no binding, as Safari would; its processes are found by their path in
// Playwright's cache. Such runs are marked test: true.
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TOOLS } from './defaults.mjs';
import { run as runCmd, ndjsonChild, sleep } from './proc.mjs';
import { createRun, buildUrl, readEnd } from './run.mjs';
import { acquire } from './lock.mjs';
import { waitIdle, powerAndDisplays, writeConditions, otherWorkWatch, mainDisplay } from './conditions.mjs';
import { pickByBurst, pickByCpu, summarize, findSafari, MB } from './memory.mjs';
import { sequence } from './sequences.mjs';
import { num } from './kit.mjs';
import { cut, isoNow, ndjsonSink } from '../lib/util.mjs';
import { GAPS } from './defaults.mjs';

export const LSOF = '/usr/sbin/lsof';
export const WATCH_EVERY_MS = 250;
// the processes are listed again every second, so a tab's new WebContent process is in the samples before the
// probe's burst (about 2 s after the page loads)
export const WATCH_RELIST_MS = 1000;

// `lsof -nP -iTCP -sTCP:LISTEN` → [{ command, pid, addr, port }]
export function parseLsof(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const m = /^(\S+)\s+(\d+)\s.*\sTCP\s+(\S+):(\d+)\s+\(LISTEN\)\s*$/.exec(line);
    if (m) out.push({ command: m[1], pid: Number(m[2]), addr: m[3], port: Number(m[4]) });
  }
  return out;
}

export async function listeners() {
  const r = await runCmd(LSOF, ['-nP', '-iTCP', '-sTCP:LISTEN'], { timeout_ms: 60_000 });
  return parseLsof(r.stdout);
}

// The type of a WebKit process from its name or path.
export function webkitType(name) {
  const s = String(name || '');
  if (/WebKit\.GPU|com\.apple\.WebKit\.GPU/.test(s)) return 'WebKit.GPU';
  if (/WebContent/.test(s)) return 'WebContent';
  return null;
}

// The samples around a wall-time window: the last at or before w0 and the first at or after w1.
export function bracket(history, w0, w1) {
  let before = null, after = null;
  for (const h of history) {
    if (h.t <= w0) before = h;
    if (h.t >= w1 && !after) after = h;
  }
  return { before, after };
}

// The tab from a burst window over the watch's samples (memory.mjs pickByBurst on the WebContent processes).
export function tabFromBurst(history, w0, w1) {
  const { before, after } = bracket(history, w0, w1);
  if (!before || !after) return { pid: null, why: `no samples around the burst (${before ? 'after' : 'before'} missing)`, grew: [] };
  const b = new Map(), a = new Map();
  for (const [pid, p] of Object.entries(before.procs)) if (webkitType(p[3]) === 'WebContent') b.set(Number(pid), p[0]);
  for (const [pid, p] of Object.entries(after.procs)) if (webkitType(p[3]) === 'WebContent') a.set(Number(pid), p[0]);
  return pickByBurst(b, a, w1 - w0);
}

// A memory round (memory.ndjson's shape, §7.3) from one watch sample.
export function roundOf(sample, { phase = null, label = null, tabPid = null } = {}) {
  const procs = [];
  for (const [pid, p] of Object.entries(sample.procs)) {
    const type = webkitType(p[3]);
    if (!type) continue;
    const n = Number(pid);
    procs.push({ pid: n, type, role: type === 'WebKit.GPU' ? 'gpu' : (n === tabPid ? 'tab' : 'renderer'), footprint: p[1], lifetime_max: p[2], cpu_ns: p[0] });
  }
  return { t: Math.round(sample.t), phase, label, procs };
}

export function resultOf(end) {
  if (!end) return { result: 'error', why: 'no end from the probe' };
  if (end.void) return { result: 'void', why: String(end.void) };
  if (end.error) return { result: 'error', why: String(end.error) };
  return end.ok ? { result: 'ok', why: null } : { result: 'error', why: 'probe reported not ok' };
}

// One Safari run of one build. env: openEnv's (the build server and the kit), o: safariOptions.
export async function safariRun(env, o, { say }) {
  const { kit } = env;
  const entry = sequence(kit, o.sequence);
  if (!entry) throw new Error(`unknown sequence ${o.sequence}`);
  const hz = o.safari60 === null ? null : (o.safari60 ? 60 : 120);
  const lock = await acquire({
    kind: 'safari', holder: `m1 safari ${env.o.build.name} ${o.sequence}`, path: env.lockFile,
    onWait: (cur) => say(`waiting for the machine lock (held by ${cur?.holder ?? '?'}, ${cur?.kind ?? '?'}, since ${cur?.since ?? '?'})`),
    onStale: (cur) => say(`removed a stale machine lock (${cur.holder}, pid ${cur.pid} is gone)`),
  });
  const standIn = o.standIn === 'webkit';
  const browserName = standIn ? 'webkit' : 'safari';
  const runObj = createRun({
    runsDir: env.runsDir, build: { name: env.o.build.name, staged: resolve(env.o.build.staged) },
    job: entry.job === 'capture' ? 'check' : entry.job, sequence: o.sequence, browser: browserName, tier: o.tier,
    mode: entry.mode === 'capture' ? 'check' : entry.mode, input: null, kit,
    extra: { safari_60fps: o.safari60, hz: hz ?? 120, stand_in_for: standIn ? 'safari' : null },
  });
  if (standIn) runObj.json.test = true;
  runObj.json.browser = { name: browserName, version: null, headless: standIn };
  runObj.save();
  const dir = runObj.dir;
  const notes = [];
  const files = {};
  let result = 'error', why = null, watch = null, other = null, unlisten = null, handle = null, proxy = null;
  let memTimer = null;
  const rounds = [];
  const memSink = ndjsonSink(join(dir, 'memory.ndjson'));
  const history = [];
  const state = { timeOrigin: null, phase: null, burst: {}, tabPid: null, foundBy: null, burstInfo: null, resident: null, end: null, envLine: null, soakAt: null, soakStart: null };
  let endResolve;
  const ended = new Promise((r) => { endResolve = r; });
  try {
    const idle = await waitIdle({ ...GAPS.idle, ...(env.o.idle ?? {}), say });
    const conditions = { taken: isoNow(), idle_before: idle, ...(await powerAndDisplays()) };
    conditions.main_display = mainDisplay(conditions.displays);
    conditions.date = conditions.taken;
    conditions.low_power_mode = conditions.energy?.low_power ?? null;
    conditions.idle = { cpu: idle?.last?.cpu_pct ?? null, gpu: idle?.last?.gpu_pct ?? null, waited_s: idle?.waited_s ?? null };
    conditions.tabs_open = true;
    const tabs = await env.tabs();
    env.server.registerRun({ id: runObj.id, dir });
    const url = buildUrl(env.server.origin, { page: env.o.build.page ?? 'index.html', route: o.sequence, tier: o.tier, runIdValue: runObj.id, mode: entry.mode === 'capture' ? 'check' : entry.mode, hz });
    runObj.json.url = url;
    runObj.save();
    const tryBurst = () => {
      const b = state.burst;
      if (b.done || state.tabPid != null || b.start == null || b.end == null || state.timeOrigin == null) return;
      const w0 = b.start + state.timeOrigin, w1 = b.end + state.timeOrigin;
      if (!history.length || history[history.length - 1].t < w1) return; // the sample after the burst is still to come
      const pick = tabFromBurst(history, w0, w1);
      state.burstInfo = { ms: Math.round(w1 - w0), grew: pick.grew.slice(0, 8), why: pick.why };
      if (pick.pid != null) { state.tabPid = pick.pid; state.foundBy = 'burst'; say(`the tab is process ${pick.pid} (found by the probe's burst)`); }
      else notes.push(`burst: ${pick.why}`);
      b.done = true;
    };
    unlisten = env.listen(runObj.id, (stream, lines) => {
      for (const l of lines) {
        if (!l || typeof l !== 'object') continue;
        if (stream === 'graphics' && typeof l.wall === 'number' && typeof l.t === 'number') state.timeOrigin = l.wall - l.t;
        if (stream === 'env' && !state.envLine) state.envLine = l;
        if (stream === 'phases' && typeof l.name === 'string') {
          state.phase = l.edge === 'start' ? l.name : (l.edge === 'end' && state.phase === l.name ? null : state.phase);
          if (l.name === 'burst' && !state.burst.done) state.burst[l.edge === 'start' ? 'start' : 'end'] = l.t;
          // the soak's start opens peak's window (memory.mjs summarize, gap 27): its page time, mapped to wall ms
          if (l.name === 'soak' && l.edge === 'start' && state.soakAt == null) state.soakAt = l.t;
        }
        if (stream === 'end') { state.end = l; endResolve('end'); }
      }
      tryBurst();
    });
    const tabUrls = tabs.urls;
    const windowUrl = `${env.server.origin}/m1-kit/pages/window.html${hz ? `?m1-hz=${hz}` : ''}`;
    if (!standIn) {
      say('');
      say(`Safari run ${runObj.id}`);
      say(`build ${env.o.build.name}, sequence ${o.sequence}, tier ${o.tier}, m1-hz ${hz ?? '120 (the default)'}${o.safari60 === null ? '' : `, "Prefer Page Rendering Updates near 60fps" ${o.safari60 ? 'on' : 'off'}`}`);
      say('  1. Stop every other local server, Blender\'s bridge included.');
      say(`  2. Open ${windowUrl} and resize the window until it says OK.`);
      say(`  3. Set Auto-Play to Allow All for both origins: ${env.server.origin} and ${tabs.origin ?? new URL(tabUrls[0]).origin}.`);
      say('  4. Remove the build origin\'s website data (Safari, Settings, Privacy, Manage Website Data: localhost).');
      say('  5. Open the three tab URLs, each in a tab of its own, then the build URL in the last tab:');
      for (const u of tabUrls) say(`       ${u}`);
      say(`       ${url}`);
      say('  6. Leave the Mac alone until this terminal says done.');
      say('');
    }
    // the processes: Safari's, or the stand-in's
    let target, safariPid = null;
    if (standIn) {
      const { launch, openOtherTabs } = await import('./launch.mjs');
      const { startRunProxy } = await import('./servers.mjs');
      proxy = await startRunProxy({ port: env.proxyPort, buildPort: env.o.build.port, tabsPort: tabs.port, dir });
      handle = await launch({ browser: 'webkit', runId: runObj.id, profilesDir: env.profilesDir, kit, headed: false, proxy: { url: proxy.url, allow: [`localhost:${env.o.build.port}`, `127.0.0.1:${tabs.port}`] }, log: (l) => notes.push(`${l.level}: ${l.msg}`) });
      runObj.json.browser.version = handle.version;
      target = ['--path', '/ms-playwright/webkit-'];
    } else {
      say('waiting for Safari to run…');
      for (;;) {
        safariPid = await findSafari().catch(() => null);
        if (safariPid) break;
        await sleep(2000);
      }
      say(`Safari is process ${safariPid}`);
      target = ['--responsible', String(safariPid)];
    }
    watch = ndjsonChild(TOOLS.python, ['-I', TOOLS.footprint, 'watch', '--every', String(WATCH_EVERY_MS), '--relist', String(WATCH_RELIST_MS), ...target], (l) => {
      if (!l || typeof l.t !== 'number' || !l.procs) return;
      history.push(l);
      // keep ten minutes, and everything since the burst began until it is read
      const keepFrom = state.burst.start != null && !state.burst.done && state.timeOrigin != null ? Math.min(state.burst.start + state.timeOrigin - 5000, l.t - 600_000) : l.t - 600_000;
      while (history.length > 2 && history[0].t < keepFrom) history.shift();
      tryBurst();
    });
    const every = num(kit, 'mem_every_ms');
    const takeRound = (label = null) => {
      const last = history[history.length - 1];
      if (!last) return null;
      const r = roundOf(last, { phase: state.phase, label, tabPid: state.tabPid });
      rounds.push(r);
      memSink(r);
      return r;
    };
    memTimer = setInterval(() => takeRound(), every);
    other = otherWorkWatch({
      limit_pct: env.o.idle?.cpu_pct ?? GAPS.idle.cpu_pct, every_ms: every,
      alsoMine: () => {
        const last = history[history.length - 1];
        return [...(safariPid ? [safariPid] : []), ...(last ? Object.keys(last.procs).map(Number) : [])];
      },
    });
    other.start();
    if (standIn) {
      const { openOtherTabs } = await import('./launch.mjs');
      const { build } = await openOtherTabs(handle, tabUrls);
      await build.goto(url, { waitUntil: 'commit', timeout: 120_000 }).catch((err) => notes.push(`goto: ${cut(String(err.message || err), 300)}`));
    }
    say('waiting for the probe\'s end…');
    const timeout_ms = env.o.timeout_ms ?? (await import('./jobs/session.mjs')).defaultTimeout(kit, entry.job) + 3600_000;
    const how = await Promise.race([ended, sleep(timeout_ms).then(() => 'timeout')]);
    if (how === 'timeout') {
      result = 'error';
      why = 'timeout';
      const last = await readEnd(dir);
      if (last) ({ result, why } = resultOf(last));
    } else {
      ({ result, why } = resultOf(state.end));
    }
    // the resident round: the newest sample when the end landed (§7.3)
    state.resident = takeRound('end of the measured routes');
    // the window the probe saw (the probe voids a run whose window or rAF rate is wrong, §5.4)
    if (state.envLine) runObj.json.window = { inner: state.envLine.inner ?? null, dpr: state.envLine.dpr ?? null, raf_hz: state.envLine.raf_hz ?? null };
    conditions.browser = { name: browserName, version: runObj.json.browser.version, user_agent: state.envLine ? cut(String(state.envLine.ua ?? ''), 500) : null };
    conditions.safari_60fps = o.safari60;
    writeConditions(dir, conditions);
    runObj._conditions = conditions;
  } catch (err) {
    result = 'void';
    why = `harness: ${cut(String(err && err.message || err), 500)}`;
  } finally {
    if (memTimer) clearInterval(memTimer);
    if (unlisten) unlisten();
    if (other) {
      try {
        const during = await other.stop();
        if (runObj._conditions) { runObj._conditions.during = during; writeConditions(dir, runObj._conditions); }
        if (during.over && result !== 'void') { result = 'void'; why = `other-work: ${during.mean_pct}% of the machine ran outside the run (limit ${during.limit_pct}%)`; }
      } catch (err) { notes.push(`watch: ${cut(String(err.message || err), 200)}`); }
    }
    if (watch) await watch.stop().catch(() => {});
    if (handle) await handle.close().catch(() => {});
    if (proxy) await proxy.close().catch(() => {});
    await memSink.close();
    if (state.tabPid == null && rounds.length >= 2) {
      const pid = pickByCpu(rounds[0].procs, rounds[rounds.length - 1].procs);
      if (pid != null) { state.tabPid = pid; state.foundBy = 'cpu'; }
    }
    if (rounds.length) {
      const windowStart = state.soakAt != null && state.timeOrigin != null ? state.soakAt + state.timeOrigin : null;
      const sum = summarize(rounds, { tabPid: state.tabPid, residentRound: state.resident, windowStart });
      const json = {
        format: 'm1-memory/1', run: runObj.id, every_ms: num(kit, 'mem_every_ms'), found_by: state.foundBy, burst: state.burstInfo, rounds: rounds.length,
        resident_at: state.resident ? state.resident.label : 'last round', peak_window: sum.peak_window, peak_rounds: sum.peak_rounds, window_start: windowStart, tab: sum.tab, gpu: sum.gpu,
        mb: { tab: { resident: MB(sum.tab.resident), peak: MB(sum.tab.peak) }, gpu: { resident: MB(sum.gpu.resident), peak: MB(sum.gpu.peak) } },
      };
      writeFileSync(join(dir, 'memory.json'), JSON.stringify(json, null, 2) + '\n');
      files.memory = 'memory.json';
    }
    try { await env.server.unregisterRun(runObj.id); } catch { /* not registered */ }
    if (notes.length) runObj.json.notes = notes.slice(0, 50).map((n) => cut(n, 500));
    if (Object.keys(files).length) runObj.json.files = files;
    runObj.finish(result, why);
    lock.release();
  }
  say(`done: ${runObj.id}: ${result}${why ? ` (${why})` : ''}`);
  return { id: runObj.id, dir, result, why, json: runObj.json };
}

// m1 safari. o: from cli.mjs safariOptions. Resolves the exit code.
export async function safari(o, { say = (m) => process.stdout.write(`${m}\n`), openEnv = null } = {}) {
  const open = openEnv ?? (await import('./jobs/session.mjs')).openEnv;
  if (o.teamPorts.length) {
    const busy = (await listeners()).filter((l) => o.teamPorts.includes(l.port));
    if (busy.length) {
      say(`refusing to start: something listens on a team's harness ports (${busy.map((b) => `${b.port} ${b.command} pid ${b.pid}`).join('; ')}). Every team stops its servers first (§7.8).`);
      return 1;
    }
  }
  const outer = o.many ? await acquire({ kind: 'safari', holder: `m1 safari --builds ${o.builds.map((b) => b.name).join(',')}`, path: o.common.lock, onWait: (cur) => say(`waiting for the machine lock (held by ${cur?.holder ?? '?'})`) }) : null;
  const results = [];
  try {
    for (const b of o.builds) {
      const env = await open({ ...o.common, build: { name: b.name, staged: b.staged, port: b.port, page: o.common.page, plain: o.common.plain }, say });
      try {
        results.push({ build: b.name, ...(await safariRun(env, o, { say })) });
      } finally {
        await env.close();
      }
    }
  } finally {
    if (outer) outer.release();
  }
  if (o.many) say(`the round's last report was written at ${isoNow()}: each team in this round gets its report now, at hour 36 of its own building (§7.8)`);
  for (const r of results) say(`  ${r.build}: ${r.result}${r.why ? ` (${r.why})` : ''} ${r.dir}`);
  if (results.some((r) => r.result === 'void')) {
    say('a void run: mend the harness or the machine and run it again (§7.9)');
    return 3;
  }
  return results.some((r) => r.result === 'error') ? 1 : 0;
}
