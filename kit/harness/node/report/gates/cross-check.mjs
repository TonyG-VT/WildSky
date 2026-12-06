// The frame cross-check (kit/m1-roost.yaml measurement.frame_times: "in Chrome, the lead cross-checks them with the
// browser's own frame trace"; kit/harness/DESIGN.md §7.5, §9.3, gap 29). Runs: gpu. The gpu job traces R7#1 and each
// R9 phase and checks the build's drawn frames against Chrome's presented ones (frame counts within 1%, p95 intervals
// within 1 ms). A failed check is the build's, never a void (§7.9), and the spec doesn't say what it means (gap 29),
// so it needs the lead, naming each run and phase with its counts, and the GPU fields and frame_times_ms carry a line
// for each (measured.yaml; review findings, 2026-11-05). For a build that draws in a worker (gap 53) the line says
// Chrome's trace may not see its canvas, rather than calling it a fail.

import { LEAD, PASS, check, missingEvidence } from '../run-tools.mjs';

export const name = 'cross-check';
export const states = false;
export const wants = () => false;
export async function perRun() {
  return { checks: [] };
}

/** Every failed window of the chosen gpu runs: [{ run, tier, phase, trace_frames, probe_frames, count_share, p95_diff_ms, worker }]. */
export function crossCheckFailures(ctx) {
  const out = [];
  for (const r of ctx.chosen.filter((x) => x.job === 'gpu')) {
    const v = ctx.values.get(r.id) ?? {};
    const worker = v.path === 'worker';
    const seen = new Set();
    for (const f of v.gpu_cross_check?.failed ?? []) {
      seen.add(f.phase);
      out.push({ run: r.id, tier: r.tier ?? null, phase: f.phase, trace_frames: f.trace_frames ?? null, probe_frames: f.probe_frames ?? null, count_share: f.count_share ?? null, p95_diff_ms: f.p95_diff_ms ?? null, worker });
    }
    for (const [phase, g] of Object.entries(v.gpu_ms ?? {})) {
      if (seen.has(phase) || g?.cross_check?.pass !== false) continue;
      out.push({ run: r.id, tier: r.tier ?? null, phase, ...g.cross_check, worker });
    }
  }
  return out;
}

const say = (f) => `${f.run} ${f.phase}: ${f.trace_frames} trace frames against ${f.probe_frames} drawn (count off by ${f.count_share}, p95 off by ${f.p95_diff_ms} ms)${f.worker ? "; the build draws in a worker, whose canvas Chrome's trace may not see (gap 53)" : ''}`;

/** The lines measured.yaml puts above the fields a failed cross-check touches: { field: [line] }. */
export function crossCheckFlags(ctx) {
  const out = {};
  for (const f of crossCheckFailures(ctx)) {
    const field = f.tier === 'lowest' ? 'gpu_time_per_frame_ms_lowest_tier' : 'gpu_time_per_frame_ms_top_tier';
    (out[field] ??= []).push(`frame cross-check failed: ${say(f)}`);
    (out.frame_times_ms ??= []).push(`Chrome's frame cross-check failed in a gpu run: ${say(f)}`);
  }
  return out;
}

export function judge(ctx) {
  const runs = ctx.chosen.filter((r) => r.job === 'gpu');
  if (!runs.length) return { checks: [missingEvidence('cross-check', 'no gpu run, whose traces cross-check the frames (m1 run gpu)')] };
  const tol = runs.map((r) => ctx.values.get(r.id)?.gpu_cross_check?.tolerance).find(Boolean) ?? null;
  const fails = crossCheckFailures(ctx);
  const values = { runs: runs.map((r) => r.id), failed: fails.slice(0, 30) };
  if (!fails.length) return { checks: [check('cross-check', null, PASS, values, tol)] };
  const why = `Chrome's own frame trace disagrees with the build's drawn() frames in ${fails.length} traced window(s): ${fails.slice(0, 6).map(say).join('; ')}${fails.length > 6 ? '; …' : ''}. measurement.frame_times leaves the cross-check to the lead and doesn't say what a failure means (gap 29): the GPU times are split at the build's own frames either way, and measured.yaml flags the fields`;
  return { checks: [check('cross-check', null, LEAD, values, tol, why)] };
}
