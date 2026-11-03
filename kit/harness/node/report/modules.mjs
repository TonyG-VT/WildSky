// Which module judges what (kit/harness/DESIGN.md §9.3, §9.5). The gates are the spec's own: each gate in
// kit/m1-roost.yaml gates.list is matched to the module for its number (G<n>-…), so a renamed gate keeps its
// checks, a gate the spec drops is no longer judged, and a gate the spec adds that no module covers is
// reported as needing the lead (report.mjs). Each module exports:
//   number | name     its gate number, or its own name (first-play, frame-cap, the §9.5 checks)
//   wants(meta, ctx)  whether it reads a run (by run.json alone)
//   states            whether it needs the state and captions streams
//   perRun(run, ctx)  → { checks: [{ id, run, result, values, threshold, why }], ...what judge reads }
//   judge(ctx, per)   → { checks, needs_lead?, ...extra } across the build's runs (per: Map run id → perRun result)

import * as G1 from './gates/G1.mjs';
import * as G2 from './gates/G2.mjs';
import * as G3 from './gates/G3.mjs';
import * as G4 from './gates/G4.mjs';
import * as G5 from './gates/G5.mjs';
import * as G6 from './gates/G6.mjs';
import * as G8 from './gates/G8.mjs';
import * as G9 from './gates/G9.mjs';
import * as G10 from './gates/G10.mjs';
import * as G11 from './gates/G11.mjs';
import * as G12 from './gates/G12.mjs';
import * as G14 from './gates/G14.mjs';
import * as G15 from './gates/G15.mjs';
import * as firstPlay from './gates/first-play.mjs';
import * as frameCap from './gates/frame-cap.mjs';
import * as captions from './checks/captions.mjs';
import * as k10 from './checks/k10.mjs';
import * as k13 from './checks/k13.mjs';
import * as k14 from './checks/k14.mjs';
import * as k19 from './checks/k19.mjs';
import * as renderSize from './checks/render-size.mjs';

export const GATE_MODULES = [G1, G2, G3, G4, G5, G6, G8, G9, G10, G11, G12, G14, G15];
export const EXTRA_MODULES = [firstPlay, frameCap];
export const CHECK_MODULES = [renderSize, captions, k10, k13, k14, k19];

/** The modules for a spec: { key, kind, gate, ...module } for each spec gate with a module, then the extras and the checks. */
export function modules(spec) {
  const out = [];
  for (const g of spec?.gates ?? []) {
    const m = GATE_MODULES.find((x) => x.number === g.number);
    if (m) out.push({ ...m, key: g.id, kind: 'gate', gate: g });
  }
  for (const m of EXTRA_MODULES) out.push({ ...m, key: m.name, kind: 'extra', gate: null });
  for (const m of CHECK_MODULES) out.push({ ...m, key: m.name, kind: 'check', gate: null });
  return out;
}

/** The spec's gates no module judges. */
export function uncovered(spec) {
  return (spec?.gates ?? []).filter((g) => !GATE_MODULES.some((m) => m.number === g.number));
}
