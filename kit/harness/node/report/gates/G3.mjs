// G3-camera (kit/m1-roost.yaml gates.list[G3-camera]; kit/harness/DESIGN.md §9.3, gap 40). Runs: g2-pad
// (the bot finishes with camera input off) and g3-skip (the framing's length, Escape during it, and a move
// during it).

import { eventsOf } from '../inputs.mjs';
import { check, endProblem, guard, judged, kn, missingEvidence } from '../run-tools.mjs';
import { pick } from '../select.mjs';

export const number = 3;
export const states = false;
export const wants = (r) => r.job === 'check' && (r.sequence === 'g2-pad' || r.sequence === 'g3-skip');

/** The actions the kit maps (keys, pad, any, stick, touch), plus the probe's own move and touch-walk tap. None moves the camera. */
function playActions(kit) {
  const i = kit.inputs ?? {};
  return new Set(['move', 'tap', 'start', ...Object.keys(i.keys ?? {}), ...Object.keys(i.pad ?? {}), ...(i.any?.keys ?? []), ...(i.any?.pad ?? []), ...Object.keys(i.stick ?? {}), ...(i.touch ?? [])]);
}

const CAMERA_WORDS = /camera|look|orbit|right_stick|stick_right|pointer_lock|mouse_move/i;

export async function perRun(run, ctx) {
  const checks = [];
  if (run.sequence === 'g2-pad') {
    checks.push(
      ...guard('no-camera-input', run, () => {
        const allowed = playActions(ctx.kit);
        const fails = [];
        const p = endProblem(run);
        if (p) fails.push(p);
        if (!eventsOf(run, 'done').length) fails.push('the run never reached done');
        const camera = run.inputs.filter((x) => !allowed.has(x.action) || CAMERA_WORDS.test(Object.keys(x.detail ?? {}).join(' ')));
        if (camera.length) fails.push(`${camera.length} input(s) that aren't the kit's play inputs, first ${JSON.stringify(camera[0]).slice(0, 200)}`);
        return judged('no-camera-input', run, fails, { inputs: run.inputs.length });
      }),
    );
  } else {
    checks.push(
      ...guard('framing', run, () => {
        const maxMs = kn(ctx, 'framing_max_ms');
        const moveM = kn(ctx, 'g10_move_m');
        const g = run.summary?.g3;
        const p = endProblem(run);
        if (!g) return judged('framing', run, [p ?? 'the probe recorded no g3 summary'], {});
        const fails = p ? [p] : [];
        if (!g.whole?.started || !g.whole?.ended) fails.push('the framing left alone did not both start and end');
        else {
          if (g.whole.skipped !== false) fails.push('the framing left alone ended as skipped');
          if (!(g.whole.ms <= maxMs)) fails.push(`framing-start to framing-end took ${g.whole.ms} ms`);
        }
        if (!g.escape?.started || g.escape.skipped !== true) fails.push(`Escape during the framing gave skipped ${g.escape?.skipped}`);
        if (!g.move?.started || !(g.move.moved_m > moveM)) fails.push(`a move during the framing moved the player ${g.move?.moved_m} m`);
        return judged('framing', run, fails, { whole_ms: g.whole?.ms ?? null, escape_skipped: g.escape?.skipped ?? null, moved_m: g.move?.moved_m ?? null }, { framing_max_ms: maxMs, move_m: moveM });
      }),
    );
  }
  return { checks };
}

export function judge(ctx, per) {
  const checks = [];
  for (const seq of ['g2-pad', 'g3-skip']) {
    const runs = pick(ctx.chosen, { job: 'check', sequence: seq, browser: 'chrome', tier: 'top' });
    if (!runs.length) checks.push(missingEvidence(`run ${seq}`, `no ${seq} check run in Chrome at the top tier (m1 run check --sequence ${seq})`));
    for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${seq}: ${c.id}` });
  }
  return { checks };
}

export { check };
