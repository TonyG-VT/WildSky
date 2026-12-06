// K26-jump-forgiveness's measured check (kit/m1-scoring.yaml feel.checklist.items[K26-jump-forgiveness]; kit/m1-roost.yaml
// player.jump_forgiveness, BOC-70; kit/harness/DESIGN.md §9.5, gap 46), from the g10-jump run in Chrome: "jump
// forgiveness, tested 20 times each way at points the lead picks, all passing". g10_jumps coyote jumps and as many
// buffered ones, one at each of bot.json's jumps.coyote and jumps.buffer points (the lead picks them, BOC-70), all
// passing:
//   - a coyote press (pressed after walking off a ledge) jumps while the probe holds it: a jump-start event in the
//     press's own drawn frame or within k26_press_frames of it (the probe's JUMP_PRESS_FRAMES);
//   - a buffered press (pressed before landing) jumps on landing: a jump-start event within the dry run's landing
//     frames plus two of the press, with the player never grounded two frames running before it.
// Before 1.0.0 these were G10's jumps (the lead's ruling M7). It feeds K26, so it never ends as needs-lead: fewer
// jumps than g10_jumps a way fail it.

import { eventsOf, stateAt } from '../inputs.mjs';
import { endProblem, gn, guard, judged, missingEvidence, noLead, runN } from '../run-tools.mjs';
import { pick } from '../select.mjs';

export const name = 'k26';
export const feedsItem = true;
export const states = true;
export const wants = (r) => r.job === 'check' && r.sequence === 'g10-jump';

const NOTE = "K26's check feeds the checklist, which never ends as needs-lead (kit/m1-scoring.yaml feel.checklist.how; DESIGN §9.5)";
const WAYS = ['coyote', 'buffer'];

/** The g10-jump run's jumps judged: { fails, counts: { coyote, buffer }, passed }. */
export function jumpFails(run, want, held) {
  const fails = [];
  const p = endProblem(run);
  if (p) fails.push(p);
  const jumps = Array.isArray(run.summary?.jumps) ? run.summary.jumps : [];
  const counts = Object.fromEntries(WAYS.map((k) => [k, jumps.filter((j) => j.kind === k).length]));
  for (const k of WAYS) if (counts[k] < want) fails.push(`${counts[k]} ${k} jumps, not ${want} (g10_jumps): the probe makes one at each of bot.json's jumps.${k} points, which the lead picks (BOC-70)`);
  const starts = eventsOf(run, 'jump-start');
  let passed = 0;
  for (const j of jumps) {
    const x = typeof j.press_n === 'number' ? [...run.byN.values()].find((y) => y.n === j.press_n) : null;
    if (!x) {
      fails.push(`${j.kind} ${j.id}: ${j.left === false ? 'the player never left the ground' : j.dry_run === false ? 'the dry run found no landing' : `no state at the press (drawn frame ${j.press_n})`}`);
      continue;
    }
    const load = x.load;
    const f0 = x.s.frame;
    if (j.kind === 'coyote') {
      const ok = starts.some((e) => e.load === load && e.frame >= f0 && e.frame < f0 + held);
      if (!ok) fails.push(`coyote ${j.id}: no jump-start while the press was held (frames ${f0} to ${f0 + held - 1})`);
      else passed++;
      continue;
    }
    if (j.kind !== 'buffer') {
      fails.push(`${String(j.kind).slice(0, 40)} ${j.id}: a jump of no known way (coyote or buffer)`);
      continue;
    }
    const within = j.landing_after - j.press_at + 2;
    const e = Number.isFinite(within) ? starts.find((y) => y.load === load && y.frame >= f0 && y.frame <= f0 + within) : null;
    if (!e) {
      fails.push(`buffer ${j.id}: no jump-start within ${Number.isFinite(within) ? within : 'the dry run\'s'} frames of the press (frame ${f0})`);
      continue;
    }
    // it jumped on landing: never grounded two frames running between the press and the jump-start
    let grounded = 0;
    let stood = false;
    for (let f = f0; f < e.frame; f++) {
      grounded = stateAt(run, load, f)?.player?.grounded ? grounded + 1 : 0;
      if (grounded >= 2) {
        stood = true;
        break;
      }
    }
    if (stood) fails.push(`buffer ${j.id}: stood on the ground before it jumped`);
    else passed++;
  }
  if (!jumps.length) fails.push("no jumps in the run's summary");
  return { fails, counts, passed };
}

export async function perRun(run, ctx) {
  const checks = guard('jumps', run, () => {
    const want = runN(run, ctx, 'g10_jumps');
    const held = gn(ctx, 'k26_press_frames');
    const r = jumpFails(run, want, held);
    return judged('jumps', run, r.fails, { ...r.counts, passed: r.passed }, { per_way: want, press_frames: held });
  });
  return { checks: checks.map((c) => noLead(c, NOTE)) };
}

export function judge(ctx, per) {
  const checks = [];
  const runs = pick(ctx.chosen, { job: 'check', sequence: 'g10-jump', browser: 'chrome' });
  if (!runs.length) checks.push(noLead(missingEvidence('g10-jump', 'no g10-jump run in Chrome (m1 run check --sequence g10-jump)'), NOTE));
  for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `g10-jump: ${c.id}` });
  return { checks };
}
