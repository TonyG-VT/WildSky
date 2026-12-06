// G5-busiest-scene (kit/m1-roost.yaml gates.list[G5-busiest-scene]; kit/harness/DESIGN.md §9.3). Runs: warm
// (the R9-last15#k phases, in Chrome and Safari, on the same graphics path as G4), plus the R9 check run, whose
// every frame of R9-last15 must hold every body and the player on screen. "The same as G4", so the frame cap is
// G5's too over R9's last 15 seconds (G4.mjs capCheck; gap 21, settled by 1.0.0).

import { inView } from '../../vis/visible.mjs';
import { phaseWindows } from '../frames.mjs';
import { check, endProblem, guard, judged, missingEvidence } from '../run-tools.mjs';
import { pick } from '../select.mjs';
import { BROWSERS, capCheck, pathCheck, sharesCheck } from './G4.mjs';
import { R9_LAST15 } from './frame-cap.mjs';

export const number = 5;
export const states = true;
export const wants = (r) => r.job === 'check' && r.sequence === 'R9-busiest';

export async function perRun(run, ctx) {
  const checks = guard('on-screen', run, () => {
    const p = endProblem(run);
    const w = phaseWindows(run.phases, run.frames).find((x) => x.name.replace(/#\d+$/, '') === 'R9-last15');
    if (!w) return judged('on-screen', run, [p ?? 'no R9-last15 phase in the R9 check run'], {});
    const want = ['tassel', 'rafi', ...(ctx.kit.ids?.gearlings ?? [])];
    const fails = p ? [p] : [];
    let frames = 0;
    for (const x of run.state) {
      if (x.load !== w.load || typeof x.t !== 'number' || x.t < w.start || x.t > w.end) continue;
      frames++;
      const s = x.s;
      const bodies = new Map((s.bodies ?? []).map((b) => [b.id, b]));
      const off = [];
      if (!inView(s.camera, s.player.position)) off.push('the player');
      for (const id of want) {
        const b = bodies.get(id);
        if (!b) off.push(`${id} (no body)`);
        else if (!inView(s.camera, b.position)) off.push(id);
      }
      if (off.length) fails.push(`frame ${s.frame}: ${off.join(', ')} off screen`);
    }
    if (!frames) fails.push('no frames inside R9-last15');
    return judged('on-screen', run, fails, { frames });
  });
  return { checks };
}

export function judge(ctx, per) {
  const checks = [];
  for (const b of BROWSERS) {
    checks.push(sharesCheck(ctx, b, 'R9-last15', `${b}: R9 last 15 s shares`));
    checks.push(capCheck(ctx, b, `${b}: frame cap over R9's last 15 s`, R9_LAST15));
    checks.push({ ...pathCheck(ctx, b, `${b}: graphics path (the same as G4's)`) });
  }
  const runs = pick(ctx.chosen, { job: 'check', sequence: 'R9-busiest', browser: 'chrome', tier: 'top' });
  if (!runs.length) checks.push(missingEvidence('R9 check run: on screen', 'no R9-busiest check run in Chrome at the top tier (m1 run check --sequence R9-busiest)'));
  for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `R9 check run: ${c.id}` });
  return { checks };
}

export { check };
