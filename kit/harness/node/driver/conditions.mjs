// The run's conditions and the idle check (kit/harness/DESIGN.md §7.2; measurement.machine, gap 23), and the
// watch for other work during a run (§7.9: "other work running on the machine during the run" voids it).
//
// - conditions.json: power (pmset -g batt), the energy mode (pmset -g: Low Power Mode is `lowpowermode 1`
//   or, on newer macOS, `powermode 1`), the displays (system_profiler SPDisplaysDataType -json), the
//   browser's version and the idle check before the run.
// - The idle check: CPU is the sum of `ps -A -o %cpu`, read once a second over the window (10 s), averaged
//   and divided by the number of logical CPUs, so it is the whole machine's busy share; GPU is IOKit's
//   "Device Utilization %" (gpustat.py), averaged over the same window. Both must be under their limits
//   (--idle-cpu, --idle-gpu). The driver waits until they are; after --idle-wait it also prints the busiest
//   processes for the lead, once, and goes on waiting.
// - Other work during a run: every sample_ms the watch reads `ps` and adds up the CPU of every process
//   outside the run's own (the driver and its descendants by parent PID, whatever those are responsible
//   for, and what alsoMine names), leaving out WindowServer and kernel_task, which work for the run's own
//   window. Its mean over the run, as a share of the machine, must stay under --idle-cpu, or the run is void
//   (`other-work`). WebKit's XPC services (WebContent, GPU, Networking) are started by launchd and name the
//   app at the top of the driver's chain as their responsible process, not the driver (seen 2026-11-02), so
//   the runs in Playwright's WebKit name them through alsoMine (playwrightWebkitMine), and m1 safari names
//   Safari's.
import { cpus } from 'node:os';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOOLS, GAPS } from './defaults.mjs';
import { run, ndjsonChild, sleep, python } from './proc.mjs';
import { cut } from '../lib/util.mjs';

export function logicalCpus() {
  return Math.max(1, cpus().length);
}

export function parsePmsetBatt(text) {
  const m = /drawing from '([^']+)'/.exec(text);
  const source = m ? m[1] : null;
  return { source, ac: source === 'AC Power', raw: cut(text.trim(), 600) };
}

export function parsePmset(text) {
  const out = {};
  for (const line of text.split('\n')) {
    const m = /^\s*(lowpowermode|powermode|sleep|displaysleep)\s+(\S+)/.exec(line);
    if (m) out[m[1]] = /^\d+$/.test(m[2]) ? Number(m[2]) : m[2];
  }
  const low = out.lowpowermode === 1 || out.powermode === 1;
  return { lowpowermode: out.lowpowermode ?? null, powermode: out.powermode ?? null, low_power: low, sleep: out.sleep ?? null, displaysleep: out.displaysleep ?? null };
}

// `ps -A -o pid=,ppid=,%cpu=,comm=` → [{ pid, ppid, cpu, comm }]
export function parsePs(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(.*)$/.exec(line);
    if (!m) continue;
    out.push({ pid: Number(m[1]), ppid: Number(m[2]), cpu: Number(m[3]), comm: m[4].trim() });
  }
  return out;
}

export async function psList() {
  const r = await run(TOOLS.ps, ['-A', '-o', 'pid=,ppid=,%cpu=,comm='], { timeout_ms: 20_000 });
  if (r.code !== 0) throw new Error(`ps failed: ${r.stderr.slice(0, 200)}`);
  return parsePs(r.stdout);
}

// The descendants of root by parent PID (root included).
export function descendants(procs, root) {
  const kids = new Map();
  for (const p of procs) {
    if (!kids.has(p.ppid)) kids.set(p.ppid, []);
    kids.get(p.ppid).push(p.pid);
  }
  const out = new Set([root]);
  const stack = [root];
  while (stack.length) {
    const pid = stack.pop();
    for (const k of kids.get(pid) || []) if (!out.has(k)) { out.add(k); stack.push(k); }
  }
  return out;
}

// The tree of root: its descendants by parent PID, plus every process whose responsible process is in the
// tree (and their descendants), until nothing more joins. respMap: Map(pid → responsible pid).
export function treeOf(procs, root, respMap = new Map()) {
  let tree = descendants(procs, root);
  for (;;) {
    let grew = false;
    for (const [pid, resp] of respMap) {
      if (!tree.has(pid) && tree.has(resp)) {
        for (const d of descendants(procs, pid)) if (!tree.has(d)) { tree.add(d); grew = true; }
      }
    }
    if (!grew) return tree;
  }
}

export async function responsibleMap() {
  const rows = await python(TOOLS.footprint, ['map'], { timeout_ms: 60_000 });
  return new Map(rows.filter((r) => Number.isInteger(r.responsible)).map((r) => [r.pid, r.responsible]));
}

const RUN_OWN = [/(^|\/)WindowServer$/, /(^|\/)kernel_task$/];

// The busiest processes, for the lead.
export function busiest(procs, n = 10) {
  return procs.filter((p) => p.cpu > 0).sort((a, b) => b.cpu - a.cpu).slice(0, n).map((p) => ({ pid: p.pid, cpu_pct: p.cpu, comm: cut(p.comm, 200) }));
}

// One idle reading: CPU over window_s (a ps read each second) and GPU over the same window (gpustat).
export async function idleSample({ window_s = GAPS.idle.window_s, gpuHz = 4 } = {}) {
  const n = logicalCpus();
  const gpu = [];
  const g = ndjsonChild(TOOLS.python, ['-I', TOOLS.gpustat, '--hz', String(gpuHz), '--seconds', String(window_s)], (line) => {
    if (typeof line.device === 'number') gpu.push(line.device);
  });
  const cpuSums = [];
  let last = [];
  const t0 = Date.now();
  for (let k = 0; k < Math.max(1, Math.round(window_s)); k++) {
    try {
      last = await psList();
      cpuSums.push(last.reduce((s, p) => s + p.cpu, 0));
    } catch { /* one missed reading */ }
    const next = t0 + (k + 1) * 1000;
    if (next > Date.now()) await sleep(next - Date.now());
  }
  await g.exited;
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const cpuSum = mean(cpuSums);
  return {
    window_s, logical_cpus: n,
    cpu_sum_pct: cpuSum == null ? null : Math.round(cpuSum * 10) / 10,
    cpu_pct: cpuSum == null ? null : Math.round((cpuSum / n) * 100) / 100,
    gpu_pct: gpu.length ? Math.round(mean(gpu) * 100) / 100 : null,
    gpu_samples: gpu.length,
    busiest: busiest(last),
  };
}

// Waits until the machine is idle. Resolves { ok: true, waited_s, tries, last } (the reading that passed).
export async function waitIdle({ cpu_pct = GAPS.idle.cpu_pct, gpu_pct = GAPS.idle.gpu_pct, wait_s = GAPS.idle.wait_s, window_s = GAPS.idle.window_s, say = () => {}, sample = idleSample, signal = null } = {}) {
  const t0 = Date.now();
  let tries = 0, told = false, last = null;
  for (;;) {
    if (signal?.aborted) throw new Error('aborted while waiting for the machine to be idle');
    last = await sample({ window_s });
    tries++;
    const cpuOk = last.cpu_pct != null && last.cpu_pct < cpu_pct;
    const gpuOk = last.gpu_pct == null ? false : last.gpu_pct < gpu_pct;
    if (cpuOk && gpuOk) return { ok: true, waited_s: Math.round((Date.now() - t0) / 100) / 10, tries, limits: { cpu_pct, gpu_pct, window_s }, last };
    const waited = (Date.now() - t0) / 1000;
    if (tries === 1) say(`waiting for the machine to be idle (CPU ${last.cpu_pct}% of the machine against ${cpu_pct}%, GPU ${last.gpu_pct}% against ${gpu_pct}%)`);
    if (!told && waited >= wait_s) {
      told = true;
      say(`the machine has been busy for ${Math.round(waited)} s; the busiest processes:`);
      for (const p of last.busiest) say(`  ${String(p.pid).padStart(6)}  ${String(p.cpu_pct).padStart(6)}%  ${p.comm}`);
      say('still waiting');
    }
  }
}

export async function powerAndDisplays() {
  const [batt, pm, disp] = await Promise.all([
    run(TOOLS.pmset, ['-g', 'batt'], { timeout_ms: 20_000 }).catch((e) => ({ code: 1, stdout: '', stderr: String(e) })),
    run(TOOLS.pmset, ['-g'], { timeout_ms: 20_000 }).catch((e) => ({ code: 1, stdout: '', stderr: String(e) })),
    run(TOOLS.systemProfiler, ['SPDisplaysDataType', '-json'], { timeout_ms: 60_000 }).catch((e) => ({ code: 1, stdout: '', stderr: String(e) })),
  ]);
  let displays = null;
  try { displays = JSON.parse(disp.stdout); } catch { displays = { error: cut(disp.stderr || 'unreadable', 300) }; }
  return { power: parsePmsetBatt(batt.stdout), energy: parsePmset(pm.stdout), displays };
}

// The main display's facts, from system_profiler's JSON: its size in points and pixels and its refresh rate.
export function mainDisplay(displays) {
  const gpus = displays?.SPDisplaysDataType || [];
  for (const g of gpus) {
    for (const d of g.spdisplays_ndrvs || []) {
      if (d.spdisplays_main === 'spdisplays_yes') {
        return { name: d._name ?? null, resolution: d._spdisplays_resolution ?? null, pixels: d._spdisplays_pixels ?? null, retina: d.spdisplays_retina ?? null };
      }
    }
  }
  return null;
}

export function writeConditions(dir, conditions) {
  writeFileSync(join(dir, 'conditions.json'), JSON.stringify(conditions, null, 2) + '\n');
}

// The watch for other work during a run. start() begins sampling; stop() resolves
// { samples, mean_pct, max_pct, top: [{ comm, mean_pct }], over: boolean, limit_pct, every_ms,
// series: [[wall_ms, pct], …] } (series: each sample with the wall time it was taken, for the check runs'
// frame-rate rule, rafSlowVerdict below). alsoMine(procs, resp)
// names more processes that are the run's own (m1 safari: Safari and what it is responsible for; Playwright's
// WebKit: its XPC services), each with its tree; procs is this sample's ps list, resp the responsible map.
export function otherWorkWatch({ root = process.pid, every_ms = 10_000, limit_pct = GAPS.idle.cpu_pct, list = psList, respMap = responsibleMap, alsoMine = null } = {}) {
  const n = logicalCpus();
  const samples = [];
  const series = [];
  const perComm = new Map();
  let timer = null, stopped = false, busy = null, resp = new Map(), respAt = 0;
  const tick = async () => {
    if (stopped) return;
    busy = (async () => {
      try {
        const procs = await list();
        if (Date.now() - respAt > 60_000) {
          try { resp = await respMap(); } catch { /* keep the last map */ }
          respAt = Date.now();
        }
        const mine = treeOf(procs, root, resp);
        if (alsoMine) {
          for (const pid of alsoMine(procs, resp) || []) {
            if (mine.has(pid)) continue;
            for (const x of treeOf(procs, pid, resp)) mine.add(x);
          }
        }
        let other = 0;
        for (const p of procs) {
          if (mine.has(p.pid) || RUN_OWN.some((re) => re.test(p.comm))) continue;
          other += p.cpu;
          if (p.cpu > 0) perComm.set(p.comm, (perComm.get(p.comm) || 0) + p.cpu);
        }
        samples.push(other / n);
        series.push([Date.now(), Math.round((other / n) * 100) / 100]);
      } catch { /* a missed sample */ }
    })();
    await busy;
    if (!stopped) timer = setTimeout(tick, every_ms);
  };
  return {
    start() { timer = setTimeout(tick, 0); },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      if (busy) await busy;
      const mean = samples.length ? samples.reduce((s, x) => s + x, 0) / samples.length : null;
      const top = [...perComm].map(([comm, sum]) => ({ comm: cut(comm, 200), mean_pct: Math.round((sum / Math.max(1, samples.length) / n) * 100) / 100 }))
        .sort((a, b) => b.mean_pct - a.mean_pct).slice(0, 8);
      return {
        samples: samples.length, every_ms, limit_pct,
        mean_pct: mean == null ? null : Math.round(mean * 100) / 100,
        max_pct: samples.length ? Math.round(Math.max(...samples) * 100) / 100 : null,
        top, over: mean != null && mean >= limit_pct, series: series.slice(),
      };
    },
  };
}

// The check runs' frame-rate rule (kit/harness/DESIGN.md §7.9; the lead's addendum for kit 1.0.0, 2026-11-06).
// stretches: the probe's raf-slow lines, each a stretch of more than a second in which the browser's own
// requestAnimationFrame rate stayed below the window check's floor ({ wall_from, wall_to, ms, min_hz, … }).
// during: the other-work watch's summary (stop() above). A stretch while the run's conditions show other work
// on the Mac, an other-work sample at or above the idle limit taken within one sampling interval of it, makes
// the run void, to run again; with none, the slow rate counts against the build and the run stands. Resolves
// null when there is no stretch, else { void, why, stretches, longest_ms, busy: [[wall_ms, pct], …] }.
export function rafSlowVerdict(stretches, during) {
  const list = (Array.isArray(stretches) ? stretches : []).filter((x) => x && Number.isFinite(x.wall_from) && Number.isFinite(x.wall_to));
  if (!list.length) return null;
  const series = Array.isArray(during?.series) ? during.series : [];
  const every = Number.isFinite(during?.every_ms) ? during.every_ms : 10_000;
  const limit = Number.isFinite(during?.limit_pct) ? during.limit_pct : null;
  const longest = Math.max(...list.map((x) => Number(x.ms) || 0));
  for (const x of list) {
    const busy = limit === null ? [] : series.filter(([at, pct]) => at >= x.wall_from - every && at <= x.wall_to + every && pct >= limit);
    if (busy.length) {
      const top = Math.max(...busy.map(([, pct]) => pct));
      return {
        void: true, stretches: list.length, longest_ms: longest, busy: busy.slice(0, 5),
        why: `raf-slow: the browser's frame callbacks ran below ${Number.isFinite(x.floor_hz) ? `${x.floor_hz} a second` : 'the window check\'s floor'} (down to ${x.min_hz}) for ${Math.round(x.ms)} ms while other work took ${top}% of the machine (limit ${limit}%)`,
      };
    }
  }
  return {
    void: false, stretches: list.length, longest_ms: longest, busy: [],
    why: `raf-slow: the browser's frame callbacks ran below the window check's floor in ${list.length} stretch${list.length === 1 ? '' : 'es'} of more than a second (the longest ${Math.round(longest)} ms) with no other work on the Mac, so the slow rate counts against the build`,
  };
}

// Playwright's WebKit's processes, as the other-work watch's alsoMine: every process run from Playwright's
// WebKit build (its path in Playwright's cache) whose responsible process is the driver's own, or isn't in the
// map yet (a WebContent process started since the map was read). Another program's Playwright WebKit with
// another responsible process stays other work.
export const PLAYWRIGHT_WEBKIT_PATH = /\/ms-playwright\/webkit-[^/]+\//;
export function playwrightWebkitMine(self = process.pid) {
  return (procs, resp) => {
    const me = resp.get(self);
    return procs.filter((p) => PLAYWRIGHT_WEBKIT_PATH.test(p.comm) && (me === undefined || !resp.has(p.pid) || resp.get(p.pid) === me || resp.get(p.pid) === self)).map((p) => p.pid);
  };
}
