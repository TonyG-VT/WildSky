// m1 run warm (kit/harness/DESIGN.md §5.7 warm-measure, §7.1, §7.3; measurement.warm_runs): headed Chrome as
// shipped, the three other tabs open first, the build tab frontmost at the kit's window; the probe's burst,
// the soak, then R7 and R9 three times. The driver adds memory (memory.json: the tab's and the GPU process's
// footprint, resident at the end of the measured routes and peak), the console and network logs, and the
// conditions. No trace runs here: the gpu job traces, so nothing disturbs G4 and G5's frames.
import { withRetries } from './session.mjs';

export async function warmJob(env, o) {
  const spec = { job: 'warm', seq: 'warm-measure', tier: o.tier ?? 'top', browser: o.browser ?? 'chrome', input: o.input ?? null, round: o.round ?? null, rerun_of: o.rerun_of ?? null };
  const res = await withRetries(env, spec);
  return { runs: res.runs, void: res.void };
}
