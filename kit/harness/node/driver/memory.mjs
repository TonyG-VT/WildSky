// Memory: the physical footprint of the tab's own process and, separately, of the browser's GPU process,
// sampled every mem_every_ms (kit/harness/DESIGN.md §7.3, measurement.memory).
//
// - Chrome: the processes come from CDP SystemInfo.getProcessInfo. The GPU process is the one of type
//   gpu. The tab's renderer is the one whose CPU time rises during the probe's burst; until the burst,
//   every renderer is sampled, and the tab is picked out afterwards.
// - Safari (`m1 safari`): the WebContent and GPU processes Safari is responsible for (footprint.py list
//   --responsible). Playwright's WebKit stands in for it in tests; its XPC services belong to whatever app
//   started the shell, so they are found by their path in Playwright's cache instead.
// - Each round is one line of memory.ndjson: { t, phase, procs: [{ pid, type, role, footprint,
//   lifetime_max, cpu_ns }], tab, gpu }, where tab and gpu are { pid, footprint, lifetime_max } of the
//   process in that role (null until it is known), the short form the report reads. Resident is the tab's
//   and the GPU process's footprint in the last round at the end of the measured routes; peak is the
//   highest footprint sampled from the soak's start (a round is taken there) up to and including the resident
//   round, so loading and a lifetime high-water mark from before the soak don't count (measurement.memory: "through
//   the soak and the routes"; gap 27; review finding, 2026-11-05). Sampling still starts at navigation, so the tab
//   is found; memory.json's peak_window says which window gave the peak. MB = 10^6 bytes.
import { footprint } from './proc.mjs';
import { chromeProcesses } from './launch.mjs';
import { ndjsonSink } from '../lib/util.mjs';
import { sleep } from './proc.mjs';

const isGpu = (type) => /^gpu/i.test(type) || /\.GPU(\.|$)/.test(type);
const isTabCandidate = (type) => /^renderer$/i.test(type) || /WebContent/.test(type);

// Picks the tab from CPU times before and after a burst of burst_ms: the candidate whose CPU time grew
// most, provided it grew by at least a third of the burst and by more than twice the runner-up.
export function pickByBurst(before, after, burst_ms) {
  const grew = [];
  for (const [pid, cpu0] of before) {
    const cpu1 = after.get(pid);
    if (cpu1 == null) continue;
    grew.push({ pid, ms: (cpu1 - cpu0) / 1e6 });
  }
  grew.sort((a, b) => b.ms - a.ms);
  if (!grew.length) return { pid: null, why: 'no candidates', grew };
  const [top, next] = grew;
  if (top.ms < burst_ms / 3) return { pid: null, why: `largest rise ${top.ms.toFixed(0)} ms is under a third of the burst`, grew };
  if (next && top.ms < 2 * next.ms) return { pid: null, why: `two processes rose alike (${top.ms.toFixed(0)} and ${next.ms.toFixed(0)} ms)`, grew };
  return { pid: top.pid, why: null, grew };
}

// Picks the tab as the candidate whose CPU time grew most over the whole run (the fallback when no burst
// was seen).
export function pickByCpu(firstRound, lastRound) {
  const first = new Map(firstRound.map((p) => [p.pid, p.cpu_ns]));
  let best = null;
  for (const p of lastRound) {
    if (!isTabCandidate(p.type) || !first.has(p.pid) || p.cpu_ns == null) continue;
    const d = p.cpu_ns - first.get(p.pid);
    if (!best || d > best.d) best = { pid: p.pid, d };
  }
  return best ? best.pid : null;
}

// Summary for memory_mb (§9.4): { tab: { pid, resident, peak }, gpu: { pid, resident, peak }, peak_window } in
// bytes. Peak is the highest footprint in the rounds from windowStart (the soak's start, wall ms) up to and including
// the resident round; with no soak start, every round up to it (peak_window says which).
export function summarize(rounds, { tabPid, residentRound = null, windowStart = null }) {
  const last = residentRound ?? rounds[rounds.length - 1];
  // the rounds up to the resident one (by place in the list, else by time), from the soak's start when it is known
  const at = residentRound ? rounds.indexOf(residentRound) : rounds.length - 1;
  const upTo = at >= 0 ? rounds.slice(0, at + 1) : rounds.filter((r) => typeof r.t !== 'number' || typeof last?.t !== 'number' || r.t <= last.t);
  const inWindow = upTo.filter((r) => windowStart == null || (typeof r.t === 'number' && r.t >= windowStart));
  const pick = (role, pidOf) => {
    const pid = pidOf;
    if (pid == null) return { pid: null, resident: null, peak: null };
    let peak = null;
    for (const r of inWindow) for (const p of r.procs) if (p.pid === pid && p.footprint != null) peak = Math.max(peak ?? 0, p.footprint);
    const res = last ? last.procs.find((p) => p.pid === pid) : null;
    return { pid, resident: res ? res.footprint ?? null : null, peak };
  };
  let gpuPid = null;
  for (let i = rounds.length - 1; i >= 0 && gpuPid == null; i--) {
    const g = rounds[i].procs.find((p) => p.role === 'gpu');
    if (g) gpuPid = g.pid;
  }
  const peakWindow = `${windowStart == null ? 'first round' : 'soak start'} to ${residentRound ? 'resident round' : 'last round'}`;
  return { tab: pick('tab', tabPid), gpu: pick('gpu', gpuPid), peak_window: peakWindow, peak_rounds: inWindow.length };
}

// A sampler. listProcs() resolves [{ pid, type }]; every_ms is mem_every_ms. Call start(), mark phases with
// phase(name, edge), call burst(ms) when the probe bursts, and stop() for the summary.
export function sampler({ listProcs, every_ms, out, log = () => {} }) {
  const sink = ndjsonSink(out);
  const rounds = [];
  let phase = null, timer = null, stopped = false, busy = null;
  let tabPid = null, foundBy = null, burstInfo = null;
  let residentRound = null;
  let windowStart = null;

  async function round(label = null) {
    let procs;
    try { procs = (await listProcs()).filter((p) => isGpu(p.type) || isTabCandidate(p.type)); } catch (err) { log({ level: 'warn', msg: `process list failed: ${err.message}` }); return null; }
    if (tabPid != null) procs = procs.filter((p) => isGpu(p.type) || p.pid === tabPid);
    let fp = {};
    try { fp = await footprint.sample(procs.map((p) => p.pid)); } catch (err) { log({ level: 'warn', msg: `footprint failed: ${err.message}` }); }
    const line = {
      t: Date.now(), phase, label,
      procs: procs.map((p) => {
        const f = fp[String(p.pid)] || {};
        return { pid: p.pid, type: p.type, role: isGpu(p.type) ? 'gpu' : (p.pid === tabPid ? 'tab' : 'renderer'),
          footprint: f.footprint ?? null, lifetime_max: f.lifetime_max ?? null, cpu_ns: f.cpu_ns ?? null, error: f.error ?? undefined };
      }),
    };
    // the tab (once the burst has found it) and the GPU process, on their own
    const short = (role) => {
      const x = line.procs.find((q) => q.role === role && q.footprint != null);
      return x ? { pid: x.pid, footprint: x.footprint, lifetime_max: x.lifetime_max } : null;
    };
    line.tab = short('tab');
    line.gpu = short('gpu');
    rounds.push(line);
    sink(line);
    return line;
  }
  const tick = async () => {
    if (stopped) return;
    busy = round().catch(() => null);
    await busy;
    if (!stopped) timer = setTimeout(tick, every_ms);
  };

  return {
    rounds,
    get tabPid() { return tabPid; },
    start() { timer = setTimeout(tick, 0); },
    // the soak's start opens peak's window, with a round of its own there (gap 27)
    phase(name, edge) {
      phase = edge === 'start' ? name : (edge === 'end' && phase === name ? null : phase);
      if (name === 'soak' && edge === 'start' && windowStart == null && !stopped) {
        windowStart = Date.now();
        const prev = busy;
        busy = (async () => { if (prev) await prev; return round('soak start'); })().catch(() => null);
        return busy;
      }
      return null;
    },
    // A round at a moment that matters (the end of the measured routes): it becomes the resident round.
    async mark(label, { resident = false } = {}) {
      if (busy) await busy;
      const r = await round(label);
      if (resident && r) residentRound = r;
      return r;
    },
    // The probe's burst: CPU times now, then after the burst, from footprint.py's cpu_ns. Resolves as soon as
    // the first reading is taken (the probe then starts burning), with { done } for the result.
    async burst(ms) {
      const procs = (await listProcs()).filter((p) => isTabCandidate(p.type));
      const s0 = await footprint.sample(procs.map((p) => p.pid));
      const before = new Map(procs.map((p) => [p.pid, s0[String(p.pid)]?.cpu_ns]).filter(([, v]) => v != null));
      const finish = (async () => {
        await sleep(ms + 250);
        const s1 = await footprint.sample([...before.keys()]);
        const after = new Map([...before.keys()].map((pid) => [pid, s1[String(pid)]?.cpu_ns]).filter(([, v]) => v != null));
        const pick = pickByBurst(before, after, ms);
        burstInfo = { ms, grew: pick.grew.slice(0, 8), why: pick.why };
        if (pick.pid != null) { tabPid = pick.pid; foundBy = 'burst'; }
        log({ level: pick.pid != null ? 'info' : 'warn', msg: pick.pid != null ? `tab process is ${pick.pid} (burst)` : `burst didn't single out the tab: ${pick.why}` });
      })();
      finish.catch(() => {});
      return { done: finish };
    },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      if (busy) await busy;
      if (tabPid == null && rounds.length >= 2) {
        tabPid = pickByCpu(rounds[0].procs, rounds[rounds.length - 1].procs);
        if (tabPid != null) foundBy = 'cpu';
      }
      await sink.close();
      return { ...summarize(rounds, { tabPid, residentRound, windowStart }), found_by: foundBy, burst: burstInfo, rounds: rounds.length, resident_at: residentRound ? residentRound.label : 'last round', window_start: windowStart };
    },
  };
}

// Process lists for each browser.
export const lists = {
  chrome: (handle) => async () => (await chromeProcesses(handle)).map((p) => ({ pid: p.pid, type: p.type })),
  // Safari: everything Safari is responsible for, named by its process name (com.apple.WebKit.WebContent…).
  safari: (safariPid) => async () => (await footprint.responsible(safariPid))
    .filter((p) => /com\.apple\.WebKit\.(WebContent|GPU)/.test(p.name || '') || /com\.apple\.WebKit\.(WebContent|GPU)/.test(p.path || ''))
    .map((p) => ({ pid: p.pid, type: /GPU/.test(p.path || p.name) ? 'WebKit.GPU' : 'WebContent' })),
  // Playwright's WebKit: its XPC services, by their path in Playwright's cache.
  playwrightWebkit: () => async () => (await footprint.find('com.apple.WebKit'))
    .filter((p) => /\/ms-playwright\/webkit-[^/]+\//.test(p.path || ''))
    .filter((p) => /WebKit\.(WebContent|GPU)/.test(p.path || ''))
    .map((p) => ({ pid: p.pid, type: /WebKit\.GPU/.test(p.path) ? 'WebKit.GPU' : 'WebContent' })),
};

export async function findSafari() {
  const hits = (await footprint.find('Safari')).filter((p) => p.name === 'Safari' || /\/Safari\.app\/Contents\/MacOS\/Safari$/.test(p.path || ''));
  return hits.length ? hits[0].pid : null;
}

export const MB = (bytes) => (bytes == null ? null : Math.round(bytes / 1e4) / 100);
