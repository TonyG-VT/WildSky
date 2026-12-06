// The contact measure (kit/m1-scoring.yaml feel.measures.list[G15-contact]; kit/harness/DESIGN.md §9.5, gap 59).
// Scored inside the feel score, never a gate (the lead's ruling M5): it never needs the lead, and "a frame that breaks
// either 2 mm fails K23-hands-and-feet's measured part, with the run's evidence" (feeds on each failing check; report.mjs
// writes them into the checklist as `fed`). Its key is the sheet's own id (modules.mjs, by the id's number).
//
// Runs: every check run that records state() every frame, in every browser (WebKit's g10 and g6 check runs too), each
// check named with its run's sequence and browser. In every frame no vis point lies more than contact_mm inside a
// shape of the scene, and while grounded the feet lie no more than contact_mm into the surface beneath them (the
// first a ray straight down from contact_feet_probe_m above them meets). The shapes are contactShapes(scene): every
// collision shape but the barrel, the parts that move in play (the bakery's door) and the trellis, whose rungs K23
// judges by eye. A failure of the harness's own (no scene) fails the measure without failing K23: such a part "never
// decides" an item (feel.checklist.how).

import { contactShapes, deepestIn, surfaceBelow } from '../../vis/visible.mjs';
import { everyFrame } from '../inputs.mjs';
import { FAIL, check, gn, guard, judged, kn, missingEvidence, noLead } from '../run-tools.mjs';
import { itemOf, measuresOf, SpecError } from '../spec.mjs';

export const measureNumber = 15;
export const feedsItem = true;
export const states = true;
export const wants = (r) => r.job === 'check';

const NOTE = 'the contact measure never needs the lead (kit/m1-scoring.yaml feel.measures.why: scored, not gated)';

/** The item this measure feeds, from the sheet: the K-item its feeds names ("fails K23-hands-and-feet's measured part"). */
export function feedItem(scoring) {
  const m = measuresOf(scoring).find((x) => x.number === measureNumber);
  if (!m) throw new SpecError('feel.measures.list', `has no measure numbered ${measureNumber} (G${measureNumber}-…), which report/checks/contact.mjs is`);
  const words = String(m.raw?.feeds ?? '').replace(/\s+/g, ' ');
  const k = /\bfails (K\d+)(?:-[a-z-]+)?'s ([a-z-]+) part\b/.exec(words);
  if (!k) throw new SpecError(`feel.measures.list[${m.id}].feeds`, `no longer says which item's part a frame fails ("fails K<n>-…'s <part> part"): report/checks/contact.mjs reads it from those words`);
  const it = itemOf(scoring, k[1]);
  if (!it) throw new SpecError('feel.checklist.items', `has no ${k[1]}, which feel.measures.list[${m.id}].feeds names`);
  return { item: it.id, part: k[2] };
}

function contactChecks(run, ctx) {
  const contact = kn(ctx, 'contact_mm') / 1000;
  const up = gn(ctx, 'contact_feet_probe_m');
  const objects = contactShapes(ctx.scene);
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
    { ...judged('vis points in shapes', run, visFails, { frames, deepest_mm: mm(worstVis), over: count.vis, shapes: objects.length }, thr), feeds: visFails.length ? ['item'] : [] },
    { ...judged('grounded feet', run, feetFails, { grounded_frames: grounded, deepest_mm: mm(worstFeet), over: count.feet }, { ...thr, probe_from_m: up }), feeds: feetFails.length ? ['item'] : [] },
  ];
  // frames whose hook data can't be read are the build's (test_hook.state_fields), but no frame broke the 2 mm there
  if (unreadable) out.push({ ...judged('hook data', run, [`${unreadable} frame(s) have no vis_points or player position (test_hook.state_fields)`], { frames: unreadable }), feeds: [] });
  return out;
}

export async function perRun(run, ctx) {
  if (!everyFrame(run)) return { checks: [] };
  const checks = guard('contact', run, () => {
    if (!ctx.scene) return { ...check('contact', run, FAIL, {}, null, `the harness can't work out contact: ${(ctx.sceneWhy ?? ['no scene']).join('; ')}`), feeds: [], harness_fault: true };
    return contactChecks(run, ctx);
  });
  return { checks: checks.map((c) => ({ ...noLead(c, NOTE), feeds: c.feeds ?? [] })) };
}

const runTag = (r) => `${r.sequence} ${r.browser}${r.tier && r.tier !== 'top' ? ` ${r.tier}` : ''}`;

export function judge(ctx, per) {
  let fed;
  try {
    fed = feedItem(ctx.scoring);
  } catch (err) {
    if (!(err instanceof SpecError)) throw err;
    return { checks: [check('feeds', null, FAIL, {}, null, err.message)], values: { feeds_read: false } };
  }
  const checks = [];
  const runs = ctx.chosen.filter((r) => wants(r));
  if (!runs.length) checks.push({ ...noLead(missingEvidence('every frame', 'no check run that records state() every frame'), NOTE), feeds: [] });
  for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${runTag(r)}: ${c.id}`, feeds: (c.feeds ?? []).map(() => fed.item) });
  const failed = checks.filter((c) => c.result === FAIL && c.feeds.length);
  const evidence = failed.flatMap((c) => (Array.isArray(c.why) ? c.why : c.why ? [c.why] : []).slice(0, 4).map((w) => `${c.id}: ${w}`));
  return {
    checks,
    values: {
      feeds: fed,
      fed: failed.length ? { [fed.item]: evidence.slice(0, 12) } : {},
      failed_runs: failed.slice(0, 50).map((c) => ({ run: c.run, check: c.id, items: [fed.item], part: fed.part })),
    },
  };
}
