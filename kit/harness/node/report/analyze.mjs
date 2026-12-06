// m1 analyze (kit/harness/DESIGN.md §8 metrics.json, §12): one run folder read into its measured values and
// the per-run checks of every gate and §9.5 check that reads it. m1 report does the same in memory for each
// run it reads, so metrics.json is a record for the lead, never an input the report trusts.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { phaseFrameStats, phaseWindows } from './frames.mjs';
import { aliasOf, graphicsPath, loadRun, loadRunMeta, pageLoads } from './inputs.mjs';
import { modules } from './modules.mjs';
import { round } from './util.mjs';

/** The bytes a run's page fetched from the build's own files, as served (network.ndjson; the harness's own requests left out). */
export function buildBytes(network) {
  if (!Array.isArray(network)) return null;
  let total = 0;
  for (const r of network) {
    if (!r || r.harness || r.from_cache) continue;
    const b = typeof r.encoded_bytes === 'number' ? r.encoded_bytes : typeof r.received_bytes === 'number' ? r.received_bytes : 0;
    total += b;
  }
  return total;
}

/** What the report's conditions field takes from one run's conditions.json (Driver-and-measure item 7). */
export function conditionsOf(c, run) {
  const idle = c.idle ?? (c.idle_before?.last ? { cpu: c.idle_before.last.cpu_pct ?? null, gpu: c.idle_before.last.gpu_pct ?? null } : null);
  return {
    date: c.date ?? c.taken ?? null,
    power: c.power?.source ?? null,
    low_power_mode: c.low_power_mode ?? c.energy?.low_power ?? null,
    powermode: c.energy?.powermode ?? null,
    display: c.main_display ? { name: c.main_display.name ?? null, resolution: c.main_display.resolution ?? null } : null,
    tabs_open: c.tabs_open ?? run.meta?.harness_run?.other_tabs ?? null,
    idle: idle ? { cpu: idle.cpu ?? null, gpu: idle.gpu ?? null } : null,
    browser: c.browser?.name ?? run.browser ?? null,
    browser_version: c.browser?.version ?? run.browserVersion ?? null,
    safari_60fps: c.safari_60fps ?? null,
  };
}

/** The values §8's metrics.json holds for one run. */
export function runValues(run, kit) {
  const v = {};
  if (run.frames.length && run.phases.length) v.frames = phaseFrameStats(run, kit);
  const gpu = run.files.gpu;
  if (gpu && !gpu.__unreadable && gpu.phases && typeof gpu.phases === 'object') {
    const out = {};
    for (const [name, p] of Object.entries(gpu.phases)) {
      if (!p || typeof p.median !== 'number') continue;
      out[name] = { median: p.median, p95: typeof p.p95 === 'number' ? p.p95 : null, method: p.method ?? gpu.method ?? null, tier: p.tier ?? gpu.tier ?? run.tier ?? null, n: p.n ?? null };
      // each window's frame cross-check, and the other method's number beside it (review findings, 2026-11-05)
      if (p.cross_check) out[name].cross_check = { pass: p.cross_check.pass ?? null, trace_frames: p.cross_check.trace_frames ?? null, probe_frames: p.cross_check.probe_frames ?? null, count_share: p.cross_check.count_share ?? null, p95_diff_ms: p.cross_check.p95_diff_ms ?? null };
      if (p.frames_by) out[name].frames_by = p.frames_by;
      if (p.also && typeof p.also === 'object') out[name].also = Object.fromEntries(Object.entries(p.also).map(([k, x]) => [k, { median: x?.median ?? null, p95: x?.p95 ?? null, n: x?.n ?? null, ...(x?.error ? { error: String(x.error).slice(0, 200) } : {}) }]));
    }
    v.gpu_ms = out;
    if (gpu.cross_check) {
      v.gpu_cross_check = { pass: gpu.cross_check.pass ?? null, tolerance: gpu.tolerance ?? null };
      if (Array.isArray(gpu.cross_check.failed)) v.gpu_cross_check.failed = gpu.cross_check.failed.slice(0, 20);
    }
  }
  const mem = run.files.memory;
  if (mem && !mem.__unreadable && (mem.tab || mem.gpu)) {
    const part = (x) => ({ resident: typeof x?.resident === 'number' ? x.resident : null, peak: typeof x?.peak === 'number' ? x.peak : null });
    v.memory_bytes = { tab: part(mem.tab), gpu: part(mem.gpu) };
  }
  const dl = run.files.download;
  const bytes = {};
  if (dl && !dl.__unreadable && dl.bytes) {
    bytes.first_interactive_frame = dl.bytes.first_interactive_frame ?? null;
    bytes.first_play = dl.bytes.first_play ?? null;
    bytes.engine_runtime = dl.bytes.engine_runtime ?? null;
    bytes.total = dl.bytes.total ?? null;
  }
  if (run.network) bytes.playthrough = buildBytes(run.network);
  if (Object.keys(bytes).length) v.bytes = bytes;
  // the build's rows whose bytes are its decoded ones (no total, and an encoding the log doesn't know): they may
  // overcount, so the report says so (network.mjs chunkBytes; review finding, 2026-11-05)
  if (Array.isArray(run.network)) {
    const decoded = run.network.filter((r) => r && !r.harness && !r.from_cache && r.chunk_bytes === 'decoded' && (r.received_bytes ?? 0) > 0);
    if (decoded.length) v.decoded_rows = { n: decoded.length, bytes: decoded.reduce((t, r) => t + r.received_bytes, 0), first: String(decoded[0].path ?? decoded[0].url ?? '').slice(0, 200) };
    const borrowed = run.network.filter((r) => r && r.kit_borrowed);
    if (borrowed.length) v.kit_borrowed = [...new Set(borrowed.map((r) => String(r.path ?? '').slice(0, 200)))].slice(0, 20);
  }
  const marks = dl?.marks_ms ?? null;
  const sm = run.summary?.marks ?? {};
  v.marks_ms = {
    first_interactive_frame: marks?.first_interactive_frame ?? sm['m1:first-interactive-frame'] ?? null,
    first_play: marks?.first_play ?? sm['m1:first-play'] ?? null,
  };
  if (dl && typeof dl.ttfp_s === 'number') v.ttfp_s = dl.ttfp_s;
  v.loads = pageLoads(run);
  v.crashed = run.result === 'error' && /crash/i.test(String(run.why ?? '')) ? true : !run.endLine;
  v.path = graphicsPath(run);
  const pw = phaseWindows(run.phases, run.frames);
  if (pw.length) v.phase_ms = Object.fromEntries(pw.map((w) => [w.name, Number.isFinite(w.end - w.start) ? round(w.end - w.start, 3) : null]));
  const c = run.files.conditions;
  if (c && !c.__unreadable) v.conditions = conditionsOf(c, run);
  if (run.summary?.loss) {
    const l = run.summary.loss;
    v.loss = { moment: l.moment ?? run.summary.loss_moment ?? null, way: l.way ?? null, seconds: typeof l.seconds === 'number' ? round(l.seconds, 3) : null };
  }
  return v;
}

/** The per-run checks as metrics.json keeps them: { "<module>/<check id>": { result, detail } }. */
function flatChecks(per) {
  const out = {};
  for (const [key, res] of Object.entries(per)) {
    for (const c of res?.checks ?? []) out[`${key}/${c.id}`] = { result: c.result, detail: { values: c.values ?? {}, threshold: c.threshold ?? null, why: c.why ?? null } };
  }
  return out;
}

/**
 * Reads one run and gives { meta, run (only when keep), values, per: { <module key>: perRun result }, metrics }.
 * ctx: { kit, g, scene, sceneWhy, spec, scoring } (report.mjs and cli.mjs make it; the scoring sheet keys the measures).
 */
export async function analyzeRun(dir, ctx, { write = true, keep = false } = {}) {
  const meta = await loadRunMeta(dir);
  // --chromium-as-chrome and --webkit-as-safari (tests only): the report reads Chromium runs as Chrome's and the
  // Safari stand-in's as Safari's, here as in its run list
  const as = aliasOf(meta, ctx.browserAlias);
  if (as) { meta.browserRan = meta.browser; meta.browser = as; }
  const mods = modules(ctx.spec, ctx.scoring ?? null).filter((m) => m.wants(meta, ctx));
  const states = mods.some((m) => m.states);
  const run = await loadRun(dir, { states });
  if (as) { run.browserRan = run.browser; run.browser = as; }
  const values = runValues(run, ctx.kit);
  // a check run that stood with stretches of a slow rAF rate and no other work on the Mac (driver session.mjs;
  // the lead's addendum: "On an idle Mac a slow rate counts against the build"): kept for the report's notes
  const slow = meta.meta?.raf_slow;
  if (slow && slow.void === false) values.raf_slow = { stretches: slow.stretches ?? null, longest_ms: slow.longest_ms ?? null };
  const per = {};
  for (const m of mods) {
    try {
      per[m.key] = await m.perRun(run, ctx);
    } catch (err) {
      per[m.key] = { checks: [{ id: 'error', run: run.id, result: 'fail', values: {}, threshold: null, why: `the harness couldn't read this run for ${m.key}: ${String(err?.message ?? err).slice(0, 400)}` }], error: String(err?.stack ?? err).slice(0, 2000) };
    }
  }
  const metrics = { format: 'm1-metrics/1', run: run.id, values, checks: flatChecks(per) };
  if (write) writeFileSync(join(dir, 'metrics.json'), `${JSON.stringify(metrics, null, 1)}\n`);
  return { meta, values, per, metrics, run: keep ? run : null };
}
