// The report's measured fields (kit/m1-roost.yaml report.fields; kit/harness/DESIGN.md §9.4, gaps 49 and 50), in
// measured.yaml's shape, and their merge into the team's m1-report.yaml (yaml's Document API, so the team's own
// fields and comments stay as they are). The field names the harness fills are taken from the spec's list at run
// time: a field the spec no longer lists isn't written, and the report says so.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { median, round } from './util.mjs';

/** The fields the harness fills (DESIGN §9.4); every other report field is the team's. */
export const MEASURED = [
  'conditions',
  'build_size',
  'bytes_before_first_interactive_frame',
  'bytes_before_first_play',
  'engine_runtime_bytes',
  'time_to_first_play_s',
  'frame_times_ms',
  'gpu_time_per_frame_ms_lowest_tier',
  'gpu_time_per_frame_ms_top_tier',
  'device_loss_recovery',
  'memory_mb',
  'gates',
  'raw_reports',
];

const med = (xs) => {
  const v = xs.filter((x) => typeof x === 'number' && Number.isFinite(x));
  return v.length ? round(median(v), 6) : null;
};

/** Bytes on disk of everything the build serves: the staged folder, without the team's report and the intake record. */
export function diskBytes(dir) {
  if (!dir) return null;
  let total = 0;
  const walk = (d, top) => {
    let names;
    try {
      names = readdirSync(d, { withFileTypes: true });
    } catch {
      return false;
    }
    for (const e of names) {
      if (top && (e.name === 'm1-report.yaml' || e.name === 'intake.json')) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p, false);
      else if (e.isFile()) total += statSync(p).size;
    }
    return true;
  };
  return walk(dir, true) ? total : null;
}

/** The key time_to_first_play_s gives a speed: mbps_25 for 25 000 000 bit/s, mbps_7_2 for 7 200 000 (from kit data). */
export const speedKey = (bps) => (typeof bps === 'number' ? `mbps_${String(round(bps / 1e6, 3)).replace('.', '_')}` : null);

const ENERGY = { 0: 'automatic', 1: 'low power', 2: 'high power' };

function conditions(ctx) {
  const measured = ctx.chosen.filter((r) => ['warm', 'gpu', 'download'].includes(r.job));
  const valuesOf = (r) => ctx.values.get(r.id) ?? {};
  const warm = measured.filter((r) => r.job === 'warm');
  const first = (warm[0] ?? measured[0]) ? valuesOf(warm[0] ?? measured[0]).conditions ?? null : null;
  const browsers = {};
  for (const b of ['chrome', 'safari']) {
    const vs = [...new Set(measured.filter((r) => r.browser === b).map((r) => valuesOf(r).conditions?.browser_version ?? r.browserVersion).filter(Boolean))];
    browsers[b] = vs.length ? vs.join(', ') : null;
  }
  const soakMin = warm.map((r) => valuesOf(r).phase_ms?.soak).filter((x) => typeof x === 'number');
  const tabsRun = warm.find((r) => typeof valuesOf(r).conditions?.tabs_open === 'boolean');
  const tabs = tabsRun ? (valuesOf(tabsRun).conditions.tabs_open ? ctx.kit?.n?.tabs ?? true : 0) : null;
  const s60 = measured.filter((r) => r.browser === 'safari').map((r) => valuesOf(r).conditions?.safari_60fps).find((x) => x !== null && x !== undefined);
  return {
    date: first?.date ?? null,
    power: first?.power ?? null,
    energy_mode: first ? (first.low_power_mode ? 'low power' : ENERGY[first.powermode] ?? (first.low_power_mode === false ? 'not low power' : null)) : null,
    displays: first?.display ? `${first.display.name ?? '?'} (${first.display.resolution ?? '?'})` : null,
    warm_up_minutes: soakMin.length ? round(med(soakMin) / 60000, 2) : null,
    tabs_open: tabs,
    browsers,
    idle_before_runs: measured.map((r) => ({ run: r.id, cpu: valuesOf(r).conditions?.idle?.cpu ?? null, gpu: valuesOf(r).conditions?.idle?.gpu ?? null })),
    safari_60fps: s60 ?? null,
  };
}

function frameTimes(ctx) {
  const out = {};
  for (const b of ['chrome', 'safari']) {
    const runs = ctx.chosen.filter((r) => r.job === 'warm' && r.browser === b);
    const part = {};
    for (const [key, base] of [['R7', 'R7-playthrough'], ['R9_last_15s', 'R9-last15']]) {
      const reps = [];
      for (const r of runs) for (const [name, st] of Object.entries(ctx.values.get(r.id)?.frames ?? {})) if (name.replace(/#\d+(@load\d+)?$/, '') === base) reps.push(st);
      part[key] = reps.length ? { p50: med(reps.map((s) => s.p50)), p95: med(reps.map((s) => s.p95)), p99: med(reps.map((s) => s.p99)), repetitions: reps.length } : {};
    }
    out[b] = part;
  }
  return out;
}

function gpuTier(ctx, tier) {
  const reps = [];
  for (const r of ctx.chosen.filter((x) => x.job === 'gpu' && x.tier === tier)) {
    for (const [name, g] of Object.entries(ctx.values.get(r.id)?.gpu_ms ?? {})) if (/^R9-busiest#\d+$/.test(name) && (!g.tier || g.tier === tier)) reps.push(g);
  }
  if (!reps.length) return { median: null, p95: null, method: null };
  return { median: med(reps.map((g) => g.median)), p95: med(reps.map((g) => g.p95)), method: [...new Set(reps.map((g) => g.method).filter(Boolean))].join(', ') || null, repetitions: reps.length };
}

function memory(ctx) {
  const out = {};
  for (const b of ['chrome', 'safari']) {
    const runs = ctx.chosen.filter((r) => r.job === 'warm' && r.browser === b).map((r) => ctx.values.get(r.id)?.memory_bytes).filter(Boolean);
    const part = (k) => ({ resident: runs.length ? mb(med(runs.map((m) => m[k]?.resident))) : null, peak: runs.length ? mb(med(runs.map((m) => m[k]?.peak))) : null });
    out[b] = { tab: part('tab'), gpu: part('gpu') };
  }
  return out;
}
const mb = (bytes) => (typeof bytes === 'number' ? round(bytes / 1e6, 1) : null);

function recoveries(list) {
  const out = { chrome: {}, webkit: {}, safari: {} };
  for (const r of list ?? []) {
    const b = (out[r.browser] ??= {});
    b[r.moment] = { seconds: r.way === 'none' ? null : r.seconds ?? null, way: r.way ?? null };
  }
  return out;
}

/**
 * The measured fields for one build. ctx: { kit, spec, chosen, values, staged? }; extra: { gates: { id: { result,
 * evidence } }, recoveries, r7Network }. Gives { fields, skipped: [field], problems: [] }.
 */
export function measuredFields(ctx, extra) {
  const v = (r) => ctx.values.get(r.id) ?? {};
  const fast = ctx.chosen.filter((r) => r.job === 'download' && r.speed === 'fast');
  const slow = ctx.chosen.filter((r) => r.job === 'download' && r.speed === 'slow');
  const ttfp = (runs) => ({ median: med(runs.map((r) => v(r).ttfp_s)), runs: runs.map((r) => (typeof v(r).ttfp_s === 'number' ? v(r).ttfp_s : null)) });
  const r7 = ctx.chosen.find((r) => r.job === 'check' && r.sequence === 'R7-playthrough' && r.browser === 'chrome');
  const n = ctx.kit?.n ?? {};
  const all = {
    conditions: conditions(ctx),
    build_size: { disk_bytes: diskBytes(ctx.staged ?? null), network_bytes: r7 ? v(r7).bytes?.playthrough ?? null : null },
    bytes_before_first_interactive_frame: med(fast.map((r) => v(r).bytes?.first_interactive_frame)),
    bytes_before_first_play: med(fast.map((r) => v(r).bytes?.first_play)),
    engine_runtime_bytes: med(fast.map((r) => v(r).bytes?.engine_runtime)),
    time_to_first_play_s: { [speedKey(n.fast_down_bps) ?? 'fast']: ttfp(fast), [speedKey(n.slow_down_bps) ?? 'slow']: ttfp(slow) },
    frame_times_ms: frameTimes(ctx),
    gpu_time_per_frame_ms_lowest_tier: gpuTier(ctx, 'lowest'),
    gpu_time_per_frame_ms_top_tier: gpuTier(ctx, 'top'),
    device_loss_recovery: recoveries(extra.recoveries),
    memory_mb: memory(ctx),
    gates: extra.gates ?? {},
    raw_reports: ctx.chosen.map((r) => r.dir),
  };
  const listed = new Set((ctx.spec?.reportFields ?? []).map((f) => f.field));
  const fields = {};
  const skipped = [];
  for (const k of MEASURED) {
    if (listed.has(k)) fields[k] = all[k];
    else skipped.push(k);
  }
  const problems = skipped.map((k) => `the spec's report.fields no longer lists ${k}, so it isn't written`);
  for (const r of ctx.chosen) {
    const d = v(r).decoded_rows;
    if (d) problems.push(`${r.id}: ${d.n} of the build's requests are counted at their decoded bytes (${d.bytes} bytes; no total and no known encoding, first ${d.first}), which may overcount them`);
  }
  return { fields, skipped, problems };
}

/**
 * The 5% rule's flags on the measured fields (measurement.repeats; DESIGN §9.1): for each field a measure feeds,
 * a line for each measure whose latest set spreads more than `spread` (a rerun due, or still over once the reruns
 * allowed are done, when the median of every run stands) or has fewer than `repeats` repetitions. Gives { field:
 * [line] }. time_to_first_play_s takes the download measures, the GPU fields their tier's, and frame_times_ms the
 * warm runs' shares under G4's limits, which come from the same frames.
 */
export function fivePercentFlags(fp) {
  const out = {};
  for (const m of fp?.measures ?? []) {
    const pct = (x) => `${round(x * 100, 1)}%`;
    let state = null;
    if (m.rerun_due) state = `spread ${pct(m.spread)} over ${pct(m.spread_max)}: rerun ${m.reruns_done + 1} of ${m.reruns_max} is due (reruns.json)`;
    else if (m.over_after_reruns) state = `spread ${pct(m.spread)} over ${pct(m.spread_max)} after ${m.reruns_done} rerun(s): the median of every run stands`;
    else if (m.incomplete) state = `only ${m.reps.filter((r) => r.set === m.latest_set).length} of ${m.repeats} repetitions`;
    if (!state) continue;
    const field = m.job === 'download' ? 'time_to_first_play_s' : m.job === 'gpu' ? (m.tier === 'lowest' ? 'gpu_time_per_frame_ms_lowest_tier' : 'gpu_time_per_frame_ms_top_tier') : 'frame_times_ms';
    (out[field] ??= []).push(`5% rule: ${m.id}: ${state}`);
  }
  return out;
}

/** measured.yaml's text: the fields, each flagged by the 5% rule with a comment above it. */
export function measuredYaml(build, fields, flags = {}) {
  const doc = new YAML.Document(fields);
  for (const pair of doc.contents?.items ?? []) {
    const k = YAML.isScalar(pair.key) ? pair.key.value : pair.key;
    if (!flags[k]?.length) continue;
    if (!YAML.isScalar(pair.key)) pair.key = doc.createNode(k);
    pair.key.commentBefore = flags[k].map((l) => ` ${l}`).join('\n');
  }
  doc.commentBefore = ` m1 report: the measured fields of ${build}'s m1-report.yaml (kit/harness/DESIGN.md §9.4)`;
  return doc.toString({ lineWidth: 0 });
}

const emptyNode = (n) => n == null || (YAML.isScalar(n) && (n.value === null || n.value === '' || n.value === 0)) || ((YAML.isMap(n) || YAML.isSeq(n)) && n.items.every((it) => emptyNode(YAML.isPair(it) ? it.value : it)));

/**
 * Writes the measured fields into the team's m1-report.yaml, keeping every other field and its comments. A
 * measured field the team left empty is filled; one where the team wrote something of its own is kept, word for
 * word, under team_<name> (report.who: "a team may add its own numbers, marked as its own"), and the harness's
 * value goes under the field's own name, with MARK (and any 5% rule flags) in a comment above it, so a later
 * --write knows the field is the harness's and replaces it. Gives { path, kept: [field] }.
 */
export function mergeIntoTeamReport(teamPath, fields, flags = {}) {
  const text = readFileSync(teamPath, 'utf8');
  const doc = YAML.parseDocument(text);
  if (doc.errors.length) throw new Error(`the team report ${teamPath} isn't valid YAML: ${doc.errors[0].message}`);
  if (doc.contents === null) doc.contents = doc.createNode({});
  if (!YAML.isMap(doc.contents)) throw new Error(`the team report ${teamPath} isn't a YAML map`);
  const kept = [];
  const pairOf = (k) => doc.contents.items.find((p) => (YAML.isScalar(p.key) ? p.key.value : p.key) === k) ?? null;
  // a key's comment lines: the harness's own (MARK and its 5% rule flags) and the team's
  const linesOf = (pair) => (pair && YAML.isScalar(pair.key) && pair.key.commentBefore ? String(pair.key.commentBefore).split('\n') : []);
  const harnessLine = (l) => l.trim() === MARK || l.trim().startsWith('5% rule: ');
  for (const [k, val] of Object.entries(fields)) {
    const old = doc.get(k, true);
    const before = pairOf(k);
    const lines = linesOf(before);
    const ours = lines.some((l) => l.trim() === MARK);
    const teamLines = lines.filter((l) => !harnessLine(l));
    let keepLines = teamLines;
    if (doc.has(k) && !ours && !emptyNode(old)) {
      let name = `team_${k}`;
      for (let i = 2; doc.has(name); i++) name = `team_${k}_${i}`;
      doc.set(name, old);
      // the team's comment above its value goes with it
      if (teamLines.length) {
        const moved = pairOf(name);
        if (!YAML.isScalar(moved.key)) moved.key = doc.createNode(name);
        moved.key.commentBefore = teamLines.join('\n');
      }
      keepLines = [];
      kept.push(k);
    }
    doc.set(k, doc.createNode(val));
    const pair = pairOf(k);
    if (!YAML.isScalar(pair.key)) pair.key = doc.createNode(k);
    pair.key.commentBefore = [...keepLines, ...[MARK, ...(flags[k] ?? [])].map((l) => ` ${l}`)].join('\n');
  }
  writeFileSync(teamPath, doc.toString({ lineWidth: 0 }));
  return { path: teamPath, kept };
}

/** The comment m1 report puts above each field it writes, so a later --write knows the field is its own. */
export const MARK = 'measured by the harness (m1 report)';
