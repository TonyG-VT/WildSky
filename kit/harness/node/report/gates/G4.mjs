// G4-frame-rate (kit/m1-roost.yaml gates.list; measurement.frame_times, measurement.repeats; DESIGN.md §9.3).

import { BROWSERS, crossCheck, reportNamesWebGPU, sharesCheck, webgpuChecks } from './framerate.mjs';
import { summarize } from './common.mjs';

export const id = 'G4-frame-rate';
export const number = 4;
const P = 'G4';
export const PHASE = 'R7-playthrough';

export function runChecks() {
  return []; // G4 is worked out over the warm runs' frame statistics (metrics.values.frames), in gate().
}

export function gate(runs, ctx) {
  const checks = [];
  for (const browser of BROWSERS) checks.push(sharesCheck(ctx, P, browser, PHASE, ctx.measures));
  checks.push(...webgpuChecks(ctx, P, runs));
  checks.push(reportNamesWebGPU(ctx, P));
  checks.push(crossCheck(ctx, P, runs, PHASE));
  return summarize(checks);
}
