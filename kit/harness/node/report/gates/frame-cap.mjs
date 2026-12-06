// The frame cap (kit/m1-roost.yaml quality_tiers.frame_cap, gates.list[G4-frame-rate].check; kit/harness/DESIGN.md
// §9.3, gap 21): a build draws only in a requestAnimationFrame callback at least frame_cap_ms after the last drawn
// frame's timestamp. The probe records the same rAF timestamps the rule names, so a build that follows it has no
// interval under frame_cap_ms and no drawn() outside a rAF callback. Every repetition of every measured warm phase
// (R7-playthrough#k, R9-busiest#k, R9-last15#k and the soak) in every browser is checked, not their median, which
// would hide one repetition's breach (review findings, 2026-11-05).
//
// 1.0.0's G4 settles gap 21: "A run in which the build draws two frames less than 15 ms apart, by the
// requestAnimationFrame timestamps the probe records, breaks the frame cap (quality_tiers.frame_cap) and fails G4."
// A drawn() outside a rAF callback (outside_raf) breaks it too, since the rule says a build draws only in such a
// callback. A second drawn() at a timestamp already drawn at (same_raf) is no second frame (§9.1 counts one frame a
// timestamp): it is reported, never a breach. G4 fails a browser's warm runs on any breach (G4.mjs capCheck), and G5
// on one over R9's last 15 seconds; this record (frame-cap.json, gates.json's frame_cap) keeps the median share under
// the cap per browser and phase, every breach and the same_raf counts.

import { shareKeys } from '../frames.mjs';
import { FAIL, PASS, check, kn, missingEvidence } from '../run-tools.mjs';
import { median, round } from '../util.mjs';

export const name = 'frame-cap';
export const states = false;
export const wants = () => false;
export async function perRun() {
  return { checks: [] };
}

export const MEASURED = /^(R7-playthrough|R9-last15|R9-busiest|soak)$/;
// G5's phases: R9's last 15 seconds
export const R9_LAST15 = /^R9-last15$/;
const baseOf = (phase) => phase.replace(/#\d+(@load\d+)?$/, '');

/** Each measured warm phase of the chosen runs, as { browser, run, phase, share, under, same_raf, outside_raf, n }. */
function capRows(ctx, browser = null, phases = MEASURED) {
  const key = shareKeys(ctx.kit).cap;
  const out = [];
  for (const r of ctx.chosen.filter((x) => x.job === 'warm' && (browser === null || x.browser === browser))) {
    for (const [phase, st] of Object.entries(ctx.values.get(r.id)?.frames ?? {})) {
      if (!phases.test(baseOf(phase))) continue;
      const share = typeof st[key] === 'number' ? st[key] : null;
      const under = share !== null && typeof st.n === 'number' ? Math.round(share * st.n) : 0;
      out.push({ browser: r.browser, run: r.id, phase, share, under, same_raf: st.same_raf ?? 0, outside_raf: st.outside_raf ?? 0, n: st.n ?? null });
    }
  }
  return out;
}

/**
 * Every breach of the cap in the warm runs: [{ browser, run, phase, share, under, same_raf, outside_raf, n }], where
 * share is the phase's share of intervals under frame_cap_ms and under their count. A phase breaks it with an
 * interval under the cap or a drawn() outside a rAF callback; same_raf alone is no breach. browser limits it to one
 * browser, phases to some phase bases (G5: R9_LAST15).
 */
export function capBreaches(ctx, browser = null, phases = MEASURED) {
  return capRows(ctx, browser, phases).filter((b) => b.under > 0 || b.outside_raf > 0);
}

/** The phases with a second drawn() at a timestamp already drawn at (same_raf): reported, never a breach. */
export function sameRafPhases(ctx, browser = null, phases = MEASURED) {
  return capRows(ctx, browser, phases).filter((b) => b.same_raf > 0);
}

/** The phases the cap was read over (any with frame stats), for a browser and phase bases. */
export function capPhases(ctx, browser = null, phases = MEASURED) {
  return capRows(ctx, browser, phases);
}

/** { key, ms, browsers: { <browser>: { <phase base>: { median, reps } } }, breaches, same_raf } of the share under frame_cap_ms. */
export function frameCap(ctx) {
  const key = shareKeys(ctx.kit).cap;
  const out = {};
  for (const r of ctx.chosen.filter((x) => x.job === 'warm')) {
    for (const [phase, st] of Object.entries(ctx.values.get(r.id)?.frames ?? {})) {
      const base = baseOf(phase);
      if (!MEASURED.test(base) || typeof st[key] !== 'number') continue;
      const b = (out[r.browser] ??= {});
      (b[base] ??= { reps: [] }).reps.push(st[key]);
    }
  }
  for (const b of Object.values(out)) for (const p of Object.values(b)) p.median = round(median(p.reps), 6);
  return { key, ms: ctx.kit?.n?.frame_cap_ms ?? null, browsers: out, breaches: capBreaches(ctx), same_raf: sameRafPhases(ctx).map((b) => ({ browser: b.browser, run: b.run, phase: b.phase, same_raf: b.same_raf })) };
}

/** One breach in words. */
export const sayBreach = (b) => {
  const parts = [];
  if (b.under) parts.push(`${b.under} of ${b.n} intervals (${b.share}) under the cap`);
  if (b.outside_raf) parts.push(`${b.outside_raf} drawn() call(s) outside a rAF callback`);
  return `${b.browser} ${b.phase} (${b.run}): ${parts.join(', ')}`;
};

/** What the cap rule says, in words, with its number. */
export const capRule = (ms) => `quality_tiers.frame_cap: draw only in a requestAnimationFrame callback at least ${ms} ms after the last drawn frame's timestamp`;

export function judge(ctx) {
  const fc = frameCap(ctx);
  const ms = kn(ctx, 'frame_cap_ms');
  const threshold = { frame_cap_ms: ms, under: 0, outside_raf: 0 };
  if (!ctx.chosen.some((x) => x.job === 'warm')) return { checks: [missingEvidence('frame cap', 'no warm run with frames (m1 run warm)')], frame_cap: fc };
  if (!Object.keys(fc.browsers).length && !fc.breaches.length) return { checks: [missingEvidence('frame cap', 'no warm run with frames (m1 run warm)')], frame_cap: fc };
  const same = fc.same_raf.length ? { same_raf_note: `${fc.same_raf.reduce((t, b) => t + b.same_raf, 0)} drawn() call(s) at a timestamp already drawn at, in ${fc.same_raf.length} phase(s): no second frame (§9.1), so reported, not failed` } : {};
  if (fc.breaches.length) {
    const browsers = [...new Set(fc.breaches.map((b) => b.browser))];
    const why = `the build broke the frame cap (${capRule(ms)}) in ${fc.breaches.length} warm phase(s): ${fc.breaches.slice(0, 8).map(sayBreach).join('; ')}${fc.breaches.length > 8 ? '; …' : ''}. It fails G4 in ${browsers.join(' and ')} (gates.list[G4-frame-rate].check; gap 21), and G5 where the breach is in R9's last 15 seconds`;
    return { checks: [check('frame cap', null, FAIL, { ...fc, breaches: fc.breaches.slice(0, 100), same_raf: fc.same_raf.slice(0, 100), ...same }, threshold, why)], frame_cap: fc };
  }
  return { checks: [check('frame cap', null, PASS, { ...fc, same_raf: fc.same_raf.slice(0, 100), ...same }, threshold)], frame_cap: fc };
}
