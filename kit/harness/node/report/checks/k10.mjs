// K10's timings part (kit/m1-roost.yaml rafi.reactions.when, audio.counting_chimes.timing; kit/harness/DESIGN.md
// §9.5), from the g1-* and R7 check runs: each found line is asked for found_line_ms after the landing that
// found its group (the calls' piece time t), and starts within one frame of the answer that started it; chime 1
// comes chime1_ms after the last found line ends, and the cheer is asked for cheer_ms after the bell (the
// events' time_ms), each within one frame. It feeds the feel checklist's K10, so it never ends as needs-lead.

import { answersOf, check, gn, guard, judged, kn, missingEvidence, noLead, oneFrame, pieces } from '../run-tools.mjs';

export const name = 'k10';
export const feedsItem = true;
export const states = true;
export const wants = (r) => r.job === 'check' && (/^g1-/.test(r.sequence ?? '') || r.sequence === 'R7-playthrough');

/** The found lines and the cheer, by their ids in kit data (ids.lines). */
export function rafiLines(kit) {
  const ids = kit.ids?.lines ?? Object.keys(kit.lines ?? {});
  return { found: new Set(ids.filter((l) => /\.found-/.test(l))), cheer: ids.find((l) => /\.cheer$/.test(l)) ?? null };
}

export async function perRun(run, ctx) {
  const checks = guard('timings', run, () => {
    const foundMs = kn(ctx, 'found_line_ms');
    const chimeMs = kn(ctx, 'chime1_ms');
    const cheerMs = kn(ctx, 'cheer_ms');
    const within = kn(ctx, 'g12_frames');
    const oneMs = gn(ctx, 'k10_frame_ms');
    const { found, cheer } = rafiLines(ctx.kit);
    const isFound = (l) => found.has(l);
    const src = answersOf(run);
    const fails = [];
    let groups = 0;
    let counts = 0;
    for (const evs of pieces(run)) {
      const landed = evs.filter((e) => e.type === 'roost-core-call' && e.call === 'landed' && e.answer?.found);
      const says = evs.filter((e) => e.type === 'roost-core-call' && e.call === 'say' && isFound(e.args?.[0]));
      landed.forEach((l, i) => {
        groups++;
        const s = says[i];
        if (!s) return void fails.push(`the ${l.answer.found} group was found at frame ${l.frame}, and no found line was asked for`);
        const dt = s.t - l.t;
        if (!(Math.abs(dt - foundMs) <= oneMs)) fails.push(`${s.args[0]} was asked for ${dt} ms after the landing (piece time), not ${foundMs}`);
      });
      if (says.length > landed.length) fails.push(`${says.length - landed.length} found line(s) asked for with no group found`);
      for (const e of evs.filter((x) => x.type === 'line-start' && isFound(x.line))) {
        const s = src.get(e);
        if (!s) fails.push(`frame ${e.frame}: no roost-core answer started ${e.line}`);
        else if (Math.abs(e.frame - s.call.frame) > within) fails.push(`frame ${e.frame}: ${e.line} started ${e.frame - s.call.frame} frames from its ${s.call.call} answer`);
      }
      const chime1 = evs.find((e) => e.type === 'chime' && e.n === 1);
      if (chime1) {
        counts++;
        const lastEnd = evs.filter((e) => e.type === 'line-end' && isFound(e.line) && e.frame <= chime1.frame).at(-1);
        if (!lastEnd) fails.push('chime 1 came with no found line ended before it');
        else {
          const dt = chime1.time_ms - lastEnd.time_ms;
          const tol = Math.max(oneFrame(run, chime1, oneMs), oneFrame(run, lastEnd, oneMs));
          if (!(Math.abs(dt - chimeMs) <= tol)) fails.push(`chime 1 came ${dt.toFixed(1)} ms after the last found line ended, not ${chimeMs}`);
        }
      }
      const bell = evs.find((e) => e.type === 'bell');
      if (bell) {
        const ch = evs.find((e) => e.type === 'roost-core-call' && e.call === 'say' && e.args?.[0] === cheer);
        if (!ch) fails.push('the cheer was never asked for after the bell');
        else {
          const dt = ch.time_ms - bell.time_ms;
          const tol = Math.max(oneFrame(run, ch, oneMs), oneFrame(run, bell, oneMs));
          if (!(Math.abs(dt - cheerMs) <= tol)) fails.push(`the cheer was asked for ${dt.toFixed(1)} ms after the bell, not ${cheerMs}`);
        }
      }
    }
    if (!groups) fails.push('no group was found in the run');
    return judged('timings', run, fails, { groups, counts }, { found_line_ms: foundMs, chime1_ms: chimeMs, cheer_ms: cheerMs, frame_ms: oneMs });
  });
  return { checks: checks.map((c) => noLead(c)) };
}

export function judge(ctx, per) {
  const runs = ctx.chosen.filter((r) => wants(r));
  const checks = [];
  if (!runs.some((r) => /^g1-/.test(r.sequence))) checks.push(noLead(missingEvidence('g1 runs', 'no g1-* check run (m1 run check --sequence g1-…)')));
  if (!runs.some((r) => r.sequence === 'R7-playthrough')) checks.push(noLead(missingEvidence('R7 check run', 'no R7-playthrough check run (m1 run check --sequence R7-playthrough)')));
  for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.sequence}${r.tier !== 'top' ? ` ${r.tier}` : ''}: ${c.id}` });
  return { checks };
}

export { check };
