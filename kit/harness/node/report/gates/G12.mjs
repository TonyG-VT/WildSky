// G12-help-ladder (kit/m1-roost.yaml gates.list[G12-help-ladder]; kit/harness/DESIGN.md §9.3, gap 48). Runs:
// g12-ladder, g12-merge and g12-decline, in Chrome. Every help and line event is matched to the roost-core
// answer that gave it (run-tools.mjs answersOf); the tail flick and the scaffold's outline, which state()
// doesn't show, are the lead's, on the screenshots g12-ladder saves.

import { eventsOf } from '../inputs.mjs';
import { LEAD, angleXZ, check, dist3, endProblem, fromRoostMm, gn, guard, isSourced, judged, kn, missingEvidence, oneFrame, perchSpot, answersOf } from '../run-tools.mjs';
import { pick } from '../select.mjs';

export const number = 12;
export const states = true;
const KINDS = { 'g12-ladder': 'ladder', 'g12-merge': 'merge', 'g12-decline': 'decline' };
export const wants = (r) => r.job === 'check' && r.sequence in KINDS;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export async function perRun(run, ctx) {
  const kind = KINDS[run.sequence];
  const checks = [];
  const frameMs = () => gn(ctx, 'k10_frame_ms');
  const tol = (a, b) => Math.max(oneFrame(run, a, frameMs()), oneFrame(run, b, frameMs()));

  checks.push(
    ...guard('sourced', run, () => {
      const within = kn(ctx, 'g12_frames');
      const src = answersOf(run);
      const fails = [];
      const p = endProblem(run);
      if (p) fails.push(p);
      let n = 0;
      for (const e of run.events) {
        if (!isSourced(e)) continue;
        const s = src.get(e);
        if (!s) fails.push(`frame ${e.frame}: no roost-core answer gave this ${e.type}${e.line ? ` of ${e.line}` : ''}`);
        else {
          n++;
          if (Math.abs(e.frame - s.call.frame) > within) fails.push(`frame ${e.frame}: the ${e.type} is ${e.frame - s.call.frame} frames from its ${s.call.call} answer`);
        }
      }
      return judged('sourced', run, fails, { matched: n }, { frames: within });
    }),
  );

  if (kind === 'ladder') {
    const levels = eventsOf(run, 'help-level');
    checks.push(
      ...guard('levels', run, () => {
        const got = levels.map((e) => e.level);
        return judged('levels', run, got.join(',') === '2,3,4,5,6' ? [] : [`the help levels came as ${got.join(', ') || 'none'}, not 2, 3, 4, 5, 6 once each`], { levels: got });
      }),
    );
    checks.push(
      ...guard('attention', run, () => {
        const nearM = gn(ctx, 'g12_attention_m');
        const withinMs = gn(ctx, 'g12_attention_ms');
        const att = run.events.find((e) => e.type === 'roost-core-call' && e.call === 'tapTassel' && e.answer?.climbed && e.answer.level === 2);
        const spot = att?.answer?.perch ? perchSpot(ctx.kit, att.answer.perch) : null;
        if (!att) return judged('attention', run, ['no tapTassel answer climbed to attention'], {});
        if (!spot) return judged('attention', run, [`the attention answer names ${att.answer?.perch ?? 'no perch'}, which kit data doesn't place`], {});
        const near = run.state.filter((x) => x.load === att.load && x.s.tassel && x.s.time_ms >= att.time_ms && x.s.time_ms <= att.time_ms + withinMs).map((x) => dist3(x.s.tassel.position, spot));
        const best = near.length ? Math.min(...near) : null;
        return judged('attention', run, best !== null && best <= nearM ? [] : [`Tassel came no nearer than ${best?.toFixed(2) ?? '—'} m to ${att.answer.perch} within ${withinMs} ms`], { nearest_m: best, perch: att.answer.perch }, { m: nearM, ms: withinMs });
      }),
    );
    checks.push(
      ...guard('tail', run, () => {
        const maxDeg = gn(ctx, 'g12_tail_deg');
        const steps = levels.find((e) => e.level === 5);
        if (!steps) return judged('tail', run, ['steps never came'], {});
        const answers = run.events.filter((e) => e.type === 'roost-core-call' && e.call === 'helpTarget' && e.load === steps.load);
        const asks = eventsOf(run, 'ask-way');
        let judgedFrames = 0;
        let off = 0;
        let worst = 0;
        for (const x of run.state) {
          if (x.load !== steps.load || !x.s.tassel || x.s.frame < steps.frame) continue;
          const lasting = x.s.roost_core?.help?.lasting ?? [];
          if (!lasting.includes(5) && !lasting.includes(6)) continue;
          const t = answers.filter((e) => e.frame <= x.s.frame).at(-1);
          if (!t?.answer?.target?.at) continue;
          // a call of Tassel turns the tail to the way (K14), for the 3 s after it
          if (asks.some((a) => a.load === x.load && x.s.time_ms >= a.time_ms && x.s.time_ms <= a.time_ms + 3000)) continue;
          const ang = angleXZ(x.s.tassel.tail, sub(fromRoostMm(ctx.kit, t.answer.target.at), x.s.tassel.position));
          judgedFrames++;
          worst = Math.max(worst, ang);
          if (ang > maxDeg) off++;
        }
        const fails = [];
        if (!judgedFrames) fails.push('no frame at steps or together had a target to point at');
        if (off) fails.push(`at steps and together the tail pointed more than ${maxDeg}° off its target in ${off} of ${judgedFrames} frames (worst ${worst.toFixed(1)}°)`);
        return judged('tail', run, fails, { frames: judgedFrames, worst_deg: Math.round(worst * 10) / 10 }, { deg: maxDeg });
      }),
    );
    checks.push(
      ...guard('done-after-together', run, () => {
        const together = levels.find((e) => e.level === 6);
        const done = eventsOf(run, 'done').find((e) => !together || e.load === together.load);
        if (!together) return judged('done-after-together', run, ['together never came'], {});
        return judged('done-after-together', run, done && done.frame >= together.frame ? [] : ['done did not come after together'], {});
      }),
    );
    checks.push(
      ...guard('by-eye', run, () => {
        const shots = run.screens.filter((s) => /^screens\/g12-/.test(String(s.file ?? ''))).map((s) => s.file);
        return check('by-eye', run, LEAD, { screenshots: shots }, null, shots.length ? `the lead passes the tail flick and the scaffold's outline on ${shots.length} screenshots in ${run.id}/screens/` : 'g12-ladder saved no screenshots for the tail flick and the outline');
      }),
    );
  } else if (kind === 'merge') {
    checks.push(
      ...guard('one-level', run, () => {
        const n = eventsOf(run, 'help-level').length;
        return judged('one-level', run, n === 1 ? [] : [`${n} help levels came, not one`], { levels: n });
      }),
    );
  } else {
    checks.push(
      ...guard('decline', run, () => {
        const openMs = kn(ctx, 'offer_open_ms');
        const quietMs = kn(ctx, 'declined_quiet_ms');
        const offer = eventsOf(run, 'help-offer')[0];
        const declined = eventsOf(run, 'offer-declined')[0];
        if (!offer || !declined) return judged('decline', run, [offer ? 'no offer-declined came' : 'no help-offer came'], {});
        const fails = [];
        const dt = declined.time_ms - offer.time_ms;
        if (Math.abs(dt - openMs) > tol(declined, offer)) fails.push(`offer-declined came ${dt.toFixed(0)} ms after the help-offer, not ${openMs}`);
        const again = eventsOf(run, 'help-offer').filter((e) => e.time_ms > declined.time_ms && e.time_ms < declined.time_ms + quietMs - tol(e, declined));
        if (again.length) fails.push(`a help-offer came ${(again[0].time_ms - declined.time_ms).toFixed(0)} ms after the decline`);
        const last = run.state.at(-1)?.s?.time_ms ?? 0;
        if (last < declined.time_ms + quietMs) fails.push(`the run ended ${(last - declined.time_ms).toFixed(0)} ms after the decline, before ${quietMs} ms had passed`);
        return judged('decline', run, fails, { declined_after_ms: Math.round(dt) }, { offer_open_ms: openMs, declined_quiet_ms: quietMs });
      }),
    );
  }
  return { checks };
}

export function judge(ctx, per) {
  const checks = [];
  for (const seq of Object.keys(KINDS)) {
    const runs = pick(ctx.chosen, { job: 'check', sequence: seq, browser: 'chrome', tier: 'top' });
    if (!runs.length) checks.push(missingEvidence(`run ${seq}`, `no ${seq} check run in Chrome (m1 run check --sequence ${seq})`));
    for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${seq}: ${c.id}` });
  }
  return { checks };
}
