// G15-contact (kit/m1-roost.yaml gates.list[G15-contact]; kit/harness/DESIGN.md §9.3, gap 59). Runs: every
// check run that records state() every frame, g15-close included, in Chrome. In every frame no vis point lies
// more than contact_mm inside a shape of the scene (the barrel, the trellis and the parts that move left
// out), and while grounded the feet lie no more than contact_mm under the surface beneath them. The review's
// lines are the critics' (a pack of kind gate, §9.6).

import { deepestIn, g15Objects, surfaceBelow } from '../../vis/visible.mjs';
import { everyFrame } from '../inputs.mjs';
import { g15Moments } from '../kit.mjs';
import { LEAD, check, gn, guard, judged, kn, missingEvidence } from '../run-tools.mjs';
import { pick } from '../select.mjs';

export const number = 15;
export const states = true;
export const wants = (r) => r.job === 'check' && r.browser === 'chrome';

function contactChecks(run, ctx) {
  const contact = kn(ctx, 'contact_mm') / 1000;
  const up = gn(ctx, 'g15_feet_probe_m');
  const objects = g15Objects(ctx.scene);
  const visFails = [];
  const feetFails = [];
  const count = { vis: 0, feet: 0 };
  let worstVis = 0;
  let worstFeet = 0;
  let frames = 0;
  let grounded = 0;
  let unreadable = 0;
  for (const x of run.state) {
    const s = x.s;
    if (!Array.isArray(s.vis_points) || !s.player || !Array.isArray(s.player.position)) {
      unreadable++;
      continue;
    }
    frames++;
    const d = deepestIn(objects, s.vis_points);
    if (d.depth > worstVis) worstVis = d.depth;
    if (d.depth > contact) {
      count.vis++;
      if (visFails.length < 12) visFails.push(`frame ${s.frame}${x.load > 1 ? ` (load ${x.load})` : ''}: vis point ${s.vis_points.indexOf(d.point)} is ${(d.depth * 1000).toFixed(1)} mm inside ${d.object.id}`);
    }
    if (s.player.grounded === true) {
      grounded++;
      const p = s.player.position;
      const below = surfaceBelow(ctx.scene, p[0], p[2], p[1] + up, objects);
      if (below && below.y - p[1] > worstFeet) worstFeet = below.y - p[1];
      if (below && below.y - p[1] > contact) {
        count.feet++;
        if (feetFails.length < 12) feetFails.push(`frame ${s.frame}${x.load > 1 ? ` (load ${x.load})` : ''}: the grounded feet are ${((below.y - p[1]) * 1000).toFixed(1)} mm into ${below.object.id}`);
      }
    }
  }
  const mm = (v) => Math.round(v * 10000) / 10;
  const thr = { contact_mm: kn(ctx, 'contact_mm') };
  const out = [
    judged('vis points in shapes', run, visFails, { frames, deepest_mm: mm(worstVis), over: count.vis, shapes: objects.length }, thr),
    judged('grounded feet', run, feetFails, { grounded_frames: grounded, deepest_mm: mm(worstFeet), over: count.feet }, { ...thr, probe_from_m: up }),
  ];
  if (unreadable) out.push(judged('hook data', run, [`${unreadable} frame(s) have no vis_points or player position (test_hook.state_fields)`], { frames: unreadable }));
  return out;
}

export async function perRun(run, ctx) {
  if (!everyFrame(run)) return { checks: [] };
  return {
    checks: guard('contact', run, () => {
      if (!ctx.scene) return check('contact', run, LEAD, {}, null, `the harness can't work out contact: ${(ctx.sceneWhy ?? ['no scene']).join('; ')}`);
      return contactChecks(run, ctx);
    }),
  };
}

export function judge(ctx, per) {
  const checks = [];
  const runs = ctx.chosen.filter((r) => wants(r));
  if (!runs.length) checks.push(missingEvidence('every frame', 'no check run in Chrome that records state() every frame'));
  if (!pick(ctx.chosen, { job: 'check', sequence: 'g15-close', browser: 'chrome' }).length) checks.push(missingEvidence('g15-close', `no g15-close run in Chrome (m1 run check --sequence g15-close), whose stills the review judges (moments: ${g15Moments(ctx.kit).join(', ') || 'none in kit data'})`));
  for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.sequence}${r.tier && r.tier !== 'top' ? ` ${r.tier}` : ''}: ${c.id}` });
  const review = ctx.gateReview ? ctx.gateReview('G15') : null;
  checks.push(review ? { id: 'visual review', run: null, threshold: null, ...review } : missingEvidence('visual review', "G15's visual review: no verdicts recorded yet (m1 letters --pack gate --gate G15, then m1 verdict --gate G15 --line N for each session)"));
  return { checks };
}
