// The frame cap (kit/harness/DESIGN.md §9.3, gap 21): the share of frame intervals under frame_cap_ms in the
// warm runs, reported for each browser and phase (median over the repetitions). It is a report, not a gate:
// gates.json carries it as frame_cap, and its result is pass whenever the warm runs have the phases.

import { shareKeys } from '../frames.mjs';
import { PASS, check, kn, missingEvidence } from '../run-tools.mjs';
import { median, round } from '../util.mjs';

export const name = 'frame-cap';
export const states = false;
export const wants = () => false;
export async function perRun() {
  return { checks: [] };
}

/** { <browser>: { <phase base>: { median, reps } } } of the share under frame_cap_ms. */
export function frameCap(ctx) {
  const key = shareKeys(ctx.kit).cap;
  const out = {};
  for (const r of ctx.chosen.filter((x) => x.job === 'warm')) {
    for (const [phase, st] of Object.entries(ctx.values.get(r.id)?.frames ?? {})) {
      const base = phase.replace(/#\d+(@load\d+)?$/, '');
      if (!/^(R7-playthrough|R9-last15|R9-busiest|soak)$/.test(base) || typeof st[key] !== 'number') continue;
      const b = (out[r.browser] ??= {});
      (b[base] ??= { reps: [] }).reps.push(st[key]);
    }
  }
  for (const b of Object.values(out)) for (const p of Object.values(b)) p.median = round(median(p.reps), 6);
  return { key, ms: ctx.kit?.n?.frame_cap_ms ?? null, browsers: out };
}

export function judge(ctx) {
  const fc = frameCap(ctx);
  if (!Object.keys(fc.browsers).length) return { checks: [missingEvidence('frame cap', 'no warm run with frames (m1 run warm)')], frame_cap: fc };
  return { checks: [check('frame cap', null, PASS, fc, { frame_cap_ms: kn(ctx, 'frame_cap_ms') })], frame_cap: fc };
}
