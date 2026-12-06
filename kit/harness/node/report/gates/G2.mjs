// G2-inputs (kit/m1-roost.yaml gates.list[G2-inputs]; kit/harness/DESIGN.md §9.3, gap 39). Runs: g2-keys,
// g2-pad and g2-touch (the bot finishes the piece with that device alone) and g2-targets (each touch
// target's size, and a tap touch_offset_px from its middle along each axis). The offset taps are the probe's
// (probe/src/sequences.ts g2-targets: start, jump, call_tassel and skip_camera_help, on the touch targets state()
// reports); since 1.0.0 they no longer include tap_tassel's target (player.inputs.mapping; gap 39).

import { SEQUENCES } from '../../driver/sequences.mjs';
import { eventsOf } from '../inputs.mjs';
import { check, endProblem, guard, judged, kn, missingEvidence } from '../run-tools.mjs';
import { pick } from '../select.mjs';

export const number = 2;
export const states = false;
const DEVICE_RUNS = ['g2-keys', 'g2-pad', 'g2-touch'];
export const wants = (r) => r.job === 'check' && (DEVICE_RUNS.includes(r.sequence) || r.sequence === 'g2-targets');

const deviceOf = (seq) => SEQUENCES.find((s) => s.id === seq)?.device ?? seq.replace(/^g2-/, '');

export async function perRun(run, ctx) {
  const checks = [];
  if (DEVICE_RUNS.includes(run.sequence)) {
    const device = deviceOf(run.sequence);
    checks.push(
      ...guard('done', run, () => {
        const fails = [];
        const p = endProblem(run);
        if (p) fails.push(p);
        if (!eventsOf(run, 'done').length) fails.push('the run never reached done');
        const other = [...new Set(run.inputs.map((i) => i.device).filter((d) => d !== device))];
        if (other.length) fails.push(`inputs came from ${other.join(', ')} as well as ${device}`);
        if (!run.inputs.length) fails.push('no inputs were sent');
        return judged('done', run, fails, { device, inputs: run.inputs.length });
      }),
    );
  } else {
    checks.push(
      ...guard('targets', run, () => {
        const minPx = kn(ctx, 'touch_min_px');
        const offset = kn(ctx, 'touch_offset_px');
        const g = run.summary?.g2_targets;
        const p = endProblem(run);
        if (!g) return judged('targets', run, [p ?? 'the probe recorded no g2_targets'], {});
        const fails = p ? [p] : [];
        for (const does of ctx.kit.inputs?.touch ?? []) {
          const s = g.sizes?.[does];
          if (!s) fails.push(`no ${does} target showed`);
          else if (!(s[0] >= minPx && s[1] >= minPx)) fails.push(`the ${does} target is ${s[0]} × ${s[1]} px`);
          // the start target goes once the piece starts, so the probe taps it along x alone
          for (const axis of does === 'start' ? ['x'] : ['x', 'y']) {
            const t = (g.taps ?? []).find((x) => x.does === does && x.axis === axis);
            if (!t) fails.push(`no ${does} tap along ${axis}`);
            else if (!t.sent || !t.answered) fails.push(`the ${does} tap ${offset} px along ${axis} was ${t.sent ? 'not answered' : 'not sent'}`);
          }
        }
        return judged('targets', run, fails, { sizes: g.sizes ?? null, taps: (g.taps ?? []).length }, { min_px: minPx, offset_px: offset });
      }),
    );
  }
  return { checks };
}

export function judge(ctx, per) {
  const checks = [];
  for (const seq of [...DEVICE_RUNS, 'g2-targets']) {
    const runs = pick(ctx.chosen, { job: 'check', sequence: seq, browser: 'chrome', tier: 'top' });
    if (!runs.length) checks.push(missingEvidence(`run ${seq}`, `no ${seq} check run in Chrome at the top tier (m1 run check --sequence ${seq})`));
    for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${seq}: ${c.id}` });
  }
  return { checks };
}

export { check };
