// Which module judges what (kit/harness/DESIGN.md §9.3, §9.5). The gates are the spec's own: each gate in
// kit/m1-roost.yaml gates.list is matched to the module for its number (G<n>-…), so a renamed gate keeps its
// checks, a gate the spec drops is no longer judged, and a gate the spec adds that no module covers is
// reported as needing the lead (report.mjs). The measures are the sheet's own the same way: each measure in
// kit/m1-scoring.yaml feel.measures.list is matched to the module for its number (G14-movement, G15-contact) and
// keyed by the sheet's id; a measure the sheet adds that no module covers is reported as failing (report.mjs),
// since a measure never needs the lead. Each module exports:
//   number | name | measureNumber   its gate number, its own name (first-play, frame-cap, the §9.5 checks), or
//                                   the number of the sheet's measure it is
//   wants(meta, ctx)  whether it reads a run (by run.json alone)
//   states            whether it needs the state stream
//   feedsItem         whether its result feeds a checklist item (the §9.5 checks and the measures)
//   perRun(run, ctx)  → { checks: [{ id, run, result, values, threshold, why }], ...what judge reads }
//   judge(ctx, per)   → { checks, values?, ...extra } across the build's runs (per: Map run id → perRun result)
// A measure's failing checks also carry feeds: the checklist item ids they fail (report.mjs writes them as `fed`).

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
import * as firstPlay from './gates/first-play.mjs';
import * as frameCap from './gates/frame-cap.mjs';
import * as crossCheck from './gates/cross-check.mjs';
import { chalking as k10Chalking, timings as k10Timings } from './checks/k10.mjs';
import * as k14 from './checks/k14.mjs';
import * as k26 from './checks/k26.mjs';
import * as renderSize from './checks/render-size.mjs';
import * as movement from './checks/movement.mjs';
import * as contact from './checks/contact.mjs';
import { measuresOf, SpecError } from './spec.mjs';

export const GATE_MODULES = [G1, G2, G3, G4, G5, G6, G8, G9, G10, G11];
export const EXTRA_MODULES = [firstPlay, frameCap, crossCheck];
export const CHECK_MODULES = [renderSize, k10Chalking, k10Timings, k14, k26];
export const MEASURE_MODULES = [movement, contact];

/** The sheet's measures, or [] when it lists none (report.mjs says so). */
function sheetMeasures(scoring) {
  if (!scoring) return [];
  try {
    return measuresOf(scoring);
  } catch (err) {
    if (err instanceof SpecError) return [];
    throw err;
  }
}

/**
 * The modules for a spec and a sheet: { key, kind, gate, ...module } for each spec gate with a module, then the
 * extras, the checks and each sheet measure with a module (kind 'measure', key the sheet's id).
 */
export function modules(spec, scoring = null) {
  const out = [];
  for (const g of spec?.gates ?? []) {
    const m = GATE_MODULES.find((x) => x.number === g.number);
    if (m) out.push({ ...m, key: g.id, kind: 'gate', gate: g });
  }
  for (const m of EXTRA_MODULES) out.push({ ...m, key: m.name, kind: 'extra', gate: null });
  for (const m of CHECK_MODULES) out.push({ ...m, key: m.name, kind: 'check', gate: null });
  for (const s of sheetMeasures(scoring)) {
    const m = MEASURE_MODULES.find((x) => x.measureNumber === s.number);
    if (m) out.push({ ...m, key: s.id, kind: 'measure', gate: null, measure: s });
  }
  return out;
}

/** The spec's gates no module judges. */
export function uncovered(spec) {
  return (spec?.gates ?? []).filter((g) => !GATE_MODULES.some((m) => m.number === g.number));
}

/** The sheet's measures no module measures. */
export function uncoveredMeasures(scoring) {
  return sheetMeasures(scoring).filter((s) => !MEASURE_MODULES.some((m) => m.measureNumber === s.number));
}

/** The key a measure has in checks.json: the sheet's id for that number, or null when the sheet lists none. */
export function measureKey(scoring, number) {
  return sheetMeasures(scoring).find((s) => s.number === number)?.id ?? null;
}
