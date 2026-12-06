// K10-rafi's two measured parts (kit/m1-scoring.yaml feel.checklist.items[K10-rafi]; kit/m1-roost.yaml
// rafi.tally.each_gearling_home, audio.counting_chimes.timing; kit/harness/DESIGN.md §9.5, gap 71), from the g1-*
// and R7 check runs. Each part is its own check (checks/k10-chalking.json and checks/k10-timings.json), and each
// feeds K10's part of that name, so neither ever ends as needs-lead.
//
//   chalking: after each perch event, a tally event whose marks and number both equal the Gearlings perched
//     (state() in the perch event's frame) comes within tally_ms and before the next perch event (one in the perch
//     event's own frame counts, whichever the build sent first), and in no frame do state().tally's marks and number
//     differ. Before 1.0.0 this was G1's tally step.
//   timings: chime 1's chime event comes chime1_ms after the tally event whose marks are the tenth (kit data's
//     Gearlings), and the cheer event cheer_ms after the bell event, by the events' time_ms.
//
// Each time is allowed one frame (gap 71: the spec gives none): each event shows in the first frame drawn after its
// moment, so each can be up to its own frame late; the longer of the two events' frames, at least k10_frame_ms.

import { endProblem, gn, guard, judged, KitMissing, kn, missingEvidence, noLead, oneFrame, pieces } from '../run-tools.mjs';
import { stateAt } from '../inputs.mjs';

const wants = (r) => r.job === 'check' && (/^g1-/.test(r.sequence ?? '') || r.sequence === 'R7-playthrough');
const between = (run, a, b, oneMs) => Math.max(oneFrame(run, a, oneMs), oneFrame(run, b, oneMs));
const NOTE = "K10's measured parts feed the checklist, which never ends as needs-lead (kit/m1-scoring.yaml feel.checklist.how; DESIGN §9.5)";

function chalkingChecks(run, ctx) {
  return guard('chalking', run, () => {
    const tallyMs = kn(ctx, 'tally_ms');
    const oneMs = gn(ctx, 'k10_frame_ms');
    const fails = [];
    const p = endProblem(run);
    if (p) fails.push(p);
    let perches = 0;
    let worst = null;
    for (const evs of pieces(run)) {
      const list = evs.filter((e) => e.type === 'perch' || e.type === 'tally');
      const ps = list.filter((e) => e.type === 'perch');
      ps.forEach((pe, i) => {
        perches++;
        const s = stateAt(run, pe.load, pe.frame);
        if (!Array.isArray(s?.gearlings)) return void fails.push(`the perch of ${pe.gearling} in frame ${pe.frame}: no state() in its frame`);
        const want = s.gearlings.filter((g) => g.state === 'perched').length;
        const next = ps[i + 1];
        const from = list.indexOf(pe);
        const upTo = next ? list.indexOf(next) : list.length;
        const sameFrame = list.slice(0, from).filter((e) => e.type === 'tally' && e.frame === pe.frame);
        const after = list.slice(from + 1, upTo).filter((e) => e.type === 'tally');
        const ok = [...sameFrame, ...after].find((t) => t.marks === want && t.number === want);
        if (!ok) {
          const late = evs.find((e) => e.type === 'tally' && e.frame >= pe.frame && e.marks === want && e.number === want);
          return void fails.push(`the perch of ${pe.gearling} in frame ${pe.frame}: no tally event with marks and number ${want} before ${next ? `the next perch event (frame ${next.frame})` : "the piece's end"}${late ? `; it came in frame ${late.frame}` : ''}`);
        }
        const dt = ok.time_ms - pe.time_ms;
        if (worst === null || dt > worst) worst = dt;
        if (dt > tallyMs + between(run, ok, pe, oneMs)) fails.push(`the perch of ${pe.gearling} in frame ${pe.frame}: the tally event of ${want} came ${dt.toFixed(0)} ms after it, not within ${tallyMs} ms`);
      });
    }
    if (!perches) fails.push('no perch event in the run');
    let differ = 0;
    for (const x of run.state) {
      const t = x.s?.tally;
      if (!t || t.marks === t.number) continue;
      differ++;
      if (differ <= 3) fails.push(`frame ${x.s.frame}${x.load > 1 ? ` (load ${x.load})` : ''}: the tally shows ${t.marks} marks and the number ${t.number}`);
    }
    return judged('chalking', run, fails, { perches, latest_tally_ms: worst === null ? null : Math.round(worst * 10) / 10, frames_differ: differ }, { tally_ms: tallyMs, frame_ms: oneMs });
  }).map((c) => noLead(c, NOTE));
}

function timingsChecks(run, ctx) {
  return guard('timings', run, () => {
    const chimeMs = kn(ctx, 'chime1_ms');
    const cheerMs = kn(ctx, 'cheer_ms');
    const oneMs = gn(ctx, 'k10_frame_ms');
    const ten = ctx.kit?.ids?.gearlings?.length;
    if (!ten) throw new KitMissing('ids.gearlings');
    const fails = [];
    const p = endProblem(run);
    if (p) fails.push(p);
    let counts = 0;
    const chime1 = [];
    const cheer = [];
    for (const evs of pieces(run)) {
      const c1 = evs.find((e) => e.type === 'chime' && e.n === 1);
      if (c1) {
        counts++;
        const last = evs.find((e) => e.type === 'tally' && e.marks === ten);
        if (!last) fails.push(`chime 1 (frame ${c1.frame}) came with no tally event of the ${ten}th mark before it`);
        else {
          const dt = c1.time_ms - last.time_ms;
          chime1.push(Math.round(dt * 10) / 10);
          if (Math.abs(dt - chimeMs) > between(run, c1, last, oneMs)) fails.push(`chime 1 came ${dt.toFixed(1)} ms after the tally event of the ${ten}th mark, not ${chimeMs}`);
        }
      }
      const bell = evs.find((e) => e.type === 'bell');
      if (bell) {
        const ch = evs.find((e) => e.type === 'cheer' && evs.indexOf(e) > evs.indexOf(bell));
        if (!ch) fails.push(`no cheer event came after the bell (frame ${bell.frame})`);
        else {
          const dt = ch.time_ms - bell.time_ms;
          cheer.push(Math.round(dt * 10) / 10);
          if (Math.abs(dt - cheerMs) > between(run, ch, bell, oneMs)) fails.push(`the cheer came ${dt.toFixed(1)} ms after the bell, not ${cheerMs}`);
        }
      }
    }
    if (!counts) fails.push('no chime 1 in the run: the count never started');
    return judged('timings', run, fails, { counts, chime1_after_tally_ms: chime1, cheer_after_bell_ms: cheer }, { chime1_ms: chimeMs, cheer_ms: cheerMs, frame_ms: oneMs });
  }).map((c) => noLead(c, NOTE));
}

function judgeOf(part) {
  return (ctx, per) => {
    const runs = ctx.chosen.filter((r) => wants(r));
    const checks = [];
    if (!runs.some((r) => /^g1-/.test(r.sequence))) checks.push(noLead(missingEvidence('g1 runs', 'no g1-* check run (m1 run check --sequence g1-…)'), NOTE));
    if (!runs.some((r) => r.sequence === 'R7-playthrough')) checks.push(noLead(missingEvidence('R7 check run', 'no R7-playthrough check run (m1 run check --sequence R7-playthrough)'), NOTE));
    for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.sequence} ${r.browser}${r.tier && r.tier !== 'top' ? ` ${r.tier}` : ''}: ${c.id}` });
    return { checks, values: { part } };
  };
}

/** K10's chalking part: checks/k10-chalking.json. */
export const chalking = {
  name: 'k10-chalking',
  feedsItem: true,
  states: true,
  wants,
  perRun: async (run, ctx) => ({ checks: chalkingChecks(run, ctx) }),
  judge: judgeOf('chalking'),
};

/** K10's timings part: checks/k10-timings.json. */
export const timings = {
  name: 'k10-timings',
  feedsItem: true,
  states: true,
  wants,
  perRun: async (run, ctx) => ({ checks: timingsChecks(run, ctx) }),
  judge: judgeOf('timings'),
};
