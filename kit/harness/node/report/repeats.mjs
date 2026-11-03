// The 5% rule (kit/m1-roost.yaml measurement.repeats; kit/harness/DESIGN.md §9.1, gap 25). The measures it
// checks: the time to first play (per speed, one value per download run), the GPU-time median (per tier, one
// value per R9-busiest#k phase of the gpu runs) and the shares of frames under G4's two limits (per browser
// and phase, R7-playthrough#k and R9-last15#k of the warm runs). A job's repetitions are its runs (download)
// or the phases inside its run (warm, gpu); a rerun of the job adds a new set, marked by run.json rerun_of.
// When (max − min) / median over the latest set exceeds `spread`, the whole job is due again, at most
// `reruns` more times; the value is then the median over every repetition of every set.

import { shareKeys } from './frames.mjs';
import { kn } from './run-tools.mjs';
import { median, round, spread } from './util.mjs';

const instanceOf = (r) => r.rerunOf ?? 'first';

/** The sets of a job's runs, first the original, then each rerun in the order they started. */
function instances(runs) {
  const order = [];
  for (const r of [...runs].sort((a, b) => String(a.started ?? a.id).localeCompare(String(b.started ?? b.id)))) {
    const k = instanceOf(r);
    if (!order.includes(k)) order.push(k);
  }
  order.sort((a, b) => (a === 'first' ? -1 : b === 'first' ? 1 : 0));
  return order;
}

function measure(id, { job, browser = null, tier = null, speed = null, phase = null, reps, repeats, spreadMax, rerunsMax }) {
  const sets = instances(reps.map((x) => x.meta));
  const latest = sets.length ? reps.filter((x) => instanceOf(x.meta) === sets[sets.length - 1]) : [];
  const values = latest.map((x) => x.value).filter((v) => typeof v === 'number' && Number.isFinite(v));
  const s = values.length >= 2 ? spread(values) : 0;
  const over = values.length >= 2 && s > spreadMax;
  const rerunsDone = Math.max(0, sets.length - 1);
  const all = reps.map((x) => x.value).filter((v) => typeof v === 'number' && Number.isFinite(v));
  return {
    id,
    job,
    browser,
    tier,
    speed,
    phase,
    reps: reps.map((x) => ({ run: x.meta.id, phase: x.phase ?? null, value: typeof x.value === 'number' ? round(x.value, 6) : null, set: instanceOf(x.meta) })),
    latest_set: sets[sets.length - 1] ?? null,
    spread: round(s, 6),
    spread_max: spreadMax,
    over,
    reruns_done: rerunsDone,
    reruns_max: rerunsMax,
    rerun_due: over && rerunsDone < rerunsMax,
    over_after_reruns: over && rerunsDone >= rerunsMax,
    incomplete: latest.length < repeats,
    repeats,
    median: all.length ? round(median(all), 6) : null,
  };
}

/** Every measure of the 5% rule for one build, and the reruns due. ctx: { kit, chosen, values (Map run id → values), build }. */
export function fivePercent(ctx) {
  const repeats = kn(ctx, 'repeats');
  const spreadMax = kn(ctx, 'spread');
  const rerunsMax = kn(ctx, 'reruns');
  const keys = shareKeys(ctx.kit);
  const opts = { repeats, spreadMax, rerunsMax };
  const out = [];
  const valuesOf = (r) => ctx.values.get(r.id) ?? {};

  for (const browser of ['chrome', 'safari']) {
    const runs = ctx.chosen.filter((r) => r.job === 'warm' && r.browser === browser);
    for (const base of ['R7-playthrough', 'R9-last15']) {
      for (const key of [keys.g4a, keys.g4b]) {
        const reps = [];
        for (const r of runs) {
          for (const [name, st] of Object.entries(valuesOf(r).frames ?? {})) {
            if (name.replace(/#\d+(@load\d+)?$/, '') !== base) continue;
            reps.push({ meta: r, phase: name, value: st[key] });
          }
        }
        if (runs.length) out.push(measure(`${browser} ${base} ${key}`, { job: 'warm', browser, phase: base, reps, ...opts }));
      }
    }
  }
  for (const tier of ['top', 'lowest']) {
    const runs = ctx.chosen.filter((r) => r.job === 'gpu' && r.tier === tier);
    const reps = [];
    for (const r of runs) {
      for (const [name, g] of Object.entries(valuesOf(r).gpu_ms ?? {})) {
        if (!/^R9-busiest#\d+$/.test(name)) continue;
        if (g.tier && g.tier !== tier) continue;
        reps.push({ meta: r, phase: name, value: g.median });
      }
    }
    if (runs.length) out.push(measure(`gpu ${tier} R9-busiest median`, { job: 'gpu', tier, phase: 'R9-busiest', reps, ...opts }));
  }
  for (const speed of ['fast', 'slow']) {
    const runs = ctx.chosen.filter((r) => r.job === 'download' && r.speed === speed);
    const reps = runs.map((r) => ({ meta: r, value: valuesOf(r).ttfp_s ?? null }));
    if (runs.length) out.push(measure(`download ${speed} time to first play`, { job: 'download', speed, reps, ...opts }));
  }

  // The reruns: the whole job again. Chrome's runs go to m1 rotate (reruns.json due); Safari's are the lead's (m1 safari).
  const due = [];
  const lead = [];
  for (const m of out.filter((x) => x.rerun_due)) {
    const label = `5% rule: ${m.job} rerun ${m.reruns_done + 1}`;
    const entry = { build: ctx.build, job: m.job, rerun_of: label };
    if (m.browser === 'safari') {
      if (!lead.some((x) => x.job === m.job && x.rerun_of === label)) lead.push({ ...entry, browser: 'safari', why: [m.id] });
      else lead.find((x) => x.job === m.job && x.rerun_of === label).why.push(m.id);
    } else if (!due.some((x) => x.job === m.job && x.rerun_of === label)) due.push({ ...entry, why: [m.id] });
    else due.find((x) => x.job === m.job && x.rerun_of === label).why.push(m.id);
  }
  const done = [];
  for (const job of ['warm', 'gpu', 'download']) {
    const runs = ctx.chosen.filter((r) => r.job === job && r.rerunOf);
    for (const label of [...new Set(runs.map((r) => r.rerunOf))]) done.push({ build: ctx.build, job, rerun_of: label, runs: runs.filter((r) => r.rerunOf === label).map((r) => r.id) });
  }
  return { measures: out, due, lead, done };
}

/** The measure with this id, or null. */
export const measureOf = (fp, id) => fp.measures.find((m) => m.id === id) ?? null;
