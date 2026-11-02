// Shared pieces for the gate modules. Each gate module exports:
//   id        the gate id it was written for (kit/m1-roost.yaml gates.list[].id)
//   number    its G number, which is how the spec's gate is matched to it
//   runChecks(run, ctx) → check entries for one run (m1 analyze stores them in metrics.json)
//   gate(runs, ctx)     → { checks, needs_lead } over every run (m1 report writes gates/<id>.json)
// A check entry is { id, result: pass|fail|needs-lead, values, threshold, detail, missing }.

import { describeRun } from '../inputs.mjs';
import { FAIL, LEAD, PASS, combine, cut } from '../util.mjs';

export { FAIL, LEAD, PASS, combine };

export function entry(id, result, { values = null, threshold = null, detail = null, missing = null } = {}) {
  const e = { id, result };
  if (values !== null) e.values = values;
  if (threshold !== null) e.threshold = threshold;
  if (detail !== null) e.detail = detail;
  if (missing !== null) e.missing = missing;
  return e;
}

/** A gap number's value (report/gap-numbers.json). */
export function gapNumber(ctx, name) {
  const v = ctx.gap?.[name];
  if (v === undefined) throw new Error(`gap-numbers.json has no ${name}`);
  return v;
}

/** A spec number from kit data (§3). A missing one is a kit-data problem, named for the lead. */
export function n(ctx, name) {
  const v = ctx.kit?.n?.[name];
  if (typeof v !== 'number') throw new KitNumberMissing(name);
  return v;
}

export class KitNumberMissing extends Error {
  constructor(name) {
    super(`kit data has no number ${name} (kit-data.json n.${name}); run m1 kit-data with the current spec`);
    this.number = name;
  }
}

/** Runs a check function, turning a missing kit number into a needs-lead entry instead of a crash. */
export function guarded(id, fn) {
  try {
    return fn();
  } catch (err) {
    if (err instanceof KitNumberMissing) return [entry(id, LEAD, { missing: err.message })];
    throw err;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Runs, as the report sees them: { id, dir, job, sequence, browser, tier, mode, result, why, valid, invalid_why, metrics }

export const ok = (r) => r.result === 'ok' && r.valid !== false;

export function matching(runs, { job, sequence, browser, tier, mode } = {}) {
  const want = (v, w) => w === undefined || (Array.isArray(w) ? w.includes(v) : w instanceof RegExp ? w.test(String(v)) : v === w);
  return runs.filter((r) => want(r.job, job) && want(r.sequence, sequence) && want(r.browser, browser) && want(r.tier, tier) && want(r.mode, mode));
}

/** What a missing set of runs is, in words for the lead, with the runs of that kind that didn't count. */
export function missingText(what, near) {
  const seen = near.length ? ` (found but not counted: ${near.map(describeRun).join('; ')})` : '';
  return `no counted run of ${what}${seen}`;
}

/** The per-run checks of one gate from a run's metrics.json, as gate check entries with the run named. */
export function runEntries(run, prefix) {
  const out = [];
  for (const [id, c] of Object.entries(run.metrics?.checks ?? {})) {
    if (!id.startsWith(`${prefix}/`)) continue;
    out.push({ id, run: run.id, ...c });
  }
  return out;
}

/** Requires at least one counted run of a kind; gives its runs, or a needs-lead entry naming what's missing. */
export function need(runs, filter, what, checkId) {
  const all = matching(runs, filter);
  const counted = all.filter(ok);
  if (counted.length) return { runs: counted, missing: null };
  return { runs: [], missing: entry(checkId, LEAD, { missing: missingText(what, all) }) };
}

export function summarize(checks, extraLead = []) {
  const needs = [];
  for (const c of checks) {
    if (c.result !== LEAD) continue;
    const why = c.missing ?? c.detail?.why ?? c.detail ?? '';
    needs.push(`${c.id}${c.run ? ` (${c.run})` : ''}: ${typeof why === 'string' ? why : JSON.stringify(why)}`);
  }
  return { checks, needs_lead: [...needs, ...extraLead].map((s) => cut(s, 4096)) };
}

// ---------------------------------------------------------------------------------------------------------
// Reading one run's streams.

export function eventsOf(run, type) {
  return run.events.filter((e) => e.type === type);
}

/** The state read for a build frame number (state().frame), or the nearest one after it. */
export function stateIndexByFrame(run) {
  const states = run.states ?? [];
  const frames = states.map((l) => (typeof l.s?.frame === 'number' ? l.s.frame : -Infinity));
  return {
    at(frame) {
      // first state with s.frame >= frame
      let lo = 0;
      let hi = frames.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (frames[mid] < frame) lo = mid + 1;
        else hi = mid;
      }
      return lo < states.length ? states[lo] : null;
    },
    before(frame) {
      // last state with s.frame < frame
      let lo = 0;
      let hi = frames.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (frames[mid] < frame) lo = mid + 1;
        else hi = mid;
      }
      return lo > 0 ? states[lo - 1] : null;
    },
    indexAt(frame) {
      let lo = 0;
      let hi = frames.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (frames[mid] < frame) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    },
  };
}

/** The last state read at or before page time t, and the first after it. */
export function stateAtTime(run, t) {
  const states = run.states ?? [];
  let lo = 0;
  let hi = states.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (states[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return { before: lo > 0 ? states[lo - 1] : null, after: lo < states.length ? states[lo] : null, index: lo };
}

/** The roost-core calls a run logged (roost-core-call events), in order. */
export function coreCalls(run) {
  return run.events.filter((e) => e.type === 'roost-core-call');
}

/** The roost-core parts G6 and G10 compare: each Gearling's state and perch, each perch's fill, and the tally. */
export function roostCounts(core) {
  if (!core || typeof core !== 'object') return null;
  return {
    gearlings: (core.gearlings ?? []).map((g) => [g.id, g.state, g.perch ?? null]),
    perches: (core.perches ?? []).map((p) => [p.id, p.full, p.gearling ?? null]),
    tally: core.tally ?? null,
  };
}

export function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
