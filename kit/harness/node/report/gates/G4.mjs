// G4-frame-rate (kit/m1-roost.yaml gates.list[G4-frame-rate]; kit/harness/DESIGN.md §9.3, §9.1). Runs: warm,
// in Chrome (m1 run warm / m1 rotate) and Safari (m1 safari, run by the lead). The shares are the medians of
// every R7-playthrough#k phase's shares under G4's two limits, after the 5% rule (repeats.mjs); the graphics
// path is the one the probe recorded (stream graphics) against the team report's build field.

import { shareKeys } from '../frames.mjs';
import { check, kn, LEAD, FAIL, PASS, missingEvidence } from '../run-tools.mjs';
import { measureOf } from '../repeats.mjs';

export const number = 4;
export const states = false;
export const wants = () => false;
export async function perRun() {
  return { checks: [] };
}

export const BROWSERS = ['chrome', 'safari'];

const runHint = (browser) => (browser === 'safari' ? 'the lead runs m1 safari --sequence warm-measure' : 'm1 run warm (or m1 rotate --jobs warm)');

/** The shares over a phase base (R7-playthrough or R9-last15) in one browser, after the 5% rule. */
export function sharesCheck(ctx, browser, base, id) {
  const keys = shareKeys(ctx.kit);
  const want17 = kn(ctx, 'g4_17_share');
  const want20 = kn(ctx, 'g4_20_share');
  const a = measureOf(ctx.fp, `${browser} ${base} ${keys.g4a}`);
  const b = measureOf(ctx.fp, `${browser} ${base} ${keys.g4b}`);
  const runs = ctx.chosen.filter((r) => r.job === 'warm' && r.browser === browser);
  if (!runs.length) return missingEvidence(id, `no warm run in ${browser} (${runHint(browser)})`);
  const values = {
    [keys.g4a]: a?.median ?? null,
    [keys.g4b]: b?.median ?? null,
    repetitions: a ? a.reps.length : 0,
    spread: { [keys.g4a]: a?.spread ?? null, [keys.g4b]: b?.spread ?? null },
    runs: runs.map((r) => r.id),
  };
  const threshold = { [keys.g4a]: want17, [keys.g4b]: want20, ms: [kn(ctx, 'g4_17_ms'), kn(ctx, 'g4_20_ms')] };
  if (!a || !a.reps.length) return check(id, null, FAIL, values, threshold, `the warm runs in ${browser} have no ${base} phase with frames`);
  if (a.rerun_due || b?.rerun_due) return check(id, null, LEAD, values, threshold, `a rerun is due under the 5% rule (reruns.json): the ${base} shares in ${browser} spread by more than ${a.spread_max}`);
  if (a.incomplete) return check(id, null, LEAD, values, threshold, `only ${a.reps.length} ${base} repetitions in ${browser}'s latest warm set, of ${a.repeats}: run the rest`);
  const ok = values[keys.g4a] >= want17 && values[keys.g4b] >= want20;
  const why = ok ? null : `the median shares in ${browser} over ${base} are ${values[keys.g4a]} under ${threshold.ms[0]} ms and ${values[keys.g4b]} under ${threshold.ms[1]} ms`;
  const out = check(id, null, ok ? PASS : FAIL, values, threshold, why);
  if (a.over_after_reruns || b?.over_after_reruns) out.note = 'the spread was still over the 5% rule after every rerun; the median of every run counts';
  return out;
}

/** The team report's graphics API for a browser (build.graphics_api.<browser>; report.fields[build] gives no key names). */
export function namedPath(team, browser) {
  const v = team?.build?.graphics_api?.[browser];
  if (typeof v !== 'string') return null;
  const s = v.toLowerCase().replace(/[^a-z0-9]/g, '');
  return s === 'webgpu' ? 'webgpu' : s === 'webgl2' ? 'webgl2' : s;
}

/** The graphics path the probe recorded in the warm runs of a browser, against the team report. */
export function pathCheck(ctx, browser, id) {
  const runs = ctx.chosen.filter((r) => r.job === 'warm' && r.browser === browser);
  if (!runs.length) return missingEvidence(id, `no warm run in ${browser} (${runHint(browser)})`);
  const paths = runs.map((r) => ({ run: r.id, path: ctx.values.get(r.id)?.path ?? null }));
  const named = namedPath(ctx.team, browser);
  const distinct = [...new Set(paths.map((p) => p.path))];
  const values = { recorded: paths, named: ctx.team?.build?.graphics_api?.[browser] ?? null };
  if (distinct.length !== 1) return check(id, null, FAIL, values, null, `the warm runs in ${browser} recorded different paths: ${distinct.join(', ')}`);
  const path = distinct[0];
  if (path === 'worker') return check(id, null, LEAD, values, null, 'the canvas draws in a worker, where the probe can\'t see which graphics path it set up (gap 53)');
  if (path !== 'webgpu' && path !== 'webgl2') return check(id, null, FAIL, values, null, `the probe recorded the path ${path ?? 'none'}, not webgpu or webgl2`);
  if (!named) return check(id, null, FAIL, values, null, `the team report names no graphics API for ${browser} (build.graphics_api.${browser})`);
  if (named !== path) return check(id, null, FAIL, values, null, `the probe recorded ${path}; the team report names ${values.named}`);
  if (path === 'webgl2') return check(id, null, LEAD, values, null, 'WebGL2 passes only for an engine with no WebGPU web export: the lead checks the answer settled for this engine before the briefs (BOC-98, gates.list[G4-frame-rate].webgpu_web_export) and records its documentation');
  return check(id, null, PASS, values, null);
}

export function judge(ctx) {
  const checks = [];
  for (const b of BROWSERS) {
    checks.push(sharesCheck(ctx, b, 'R7-playthrough', `${b}: R7 shares`));
    checks.push(pathCheck(ctx, b, `${b}: graphics path`));
  }
  return { checks };
}
