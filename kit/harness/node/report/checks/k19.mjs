// K19's measured parts (kit/m1-roost.yaml audio.lines; kit/harness/DESIGN.md §9.5, gaps 19 and 57), from every
// check run: no two lines overlap; every line plays whole (its spans add up to its variant's length_ms within one
// frame a span, measured in piece time from the times roost-core's answers gave each event, matched as G12 matches
// them); and the variants take turns since the piece's start, a setup or a reset. The fourth part, captions
// showing while their line plays, is the captions check. It feeds K19, so it never ends as needs-lead.

import { LINE_ORDER, answersOf, check, gn, guard, judged, missingEvidence, noLead, pieces } from '../run-tools.mjs';

export const name = 'k19';
export const feedsItem = true;
export const states = false;
export const wants = (r) => r.job === 'check';

export async function perRun(run, ctx) {
  const checks = guard('lines', run, () => {
    const oneMs = gn(ctx, 'k10_frame_ms');
    const overlap = [];
    const short = [];
    const turns = [];
    const src = answersOf(run);
    let whole = 0;
    let cutOff = 0;
    for (const evs of pieces(run)) {
      const on = new Map();
      const starts = new Map();
      const ordered = evs.filter((e) => e.type in LINE_ORDER).sort((a, b) => (a.frame ?? 0) - (b.frame ?? 0) || LINE_ORDER[a.type] - LINE_ORDER[b.type]);
      for (const e of ordered) {
        const at = src.get(e)?.at ?? null;
        const cur = on.get(e.line);
        if (e.type === 'line-start') {
          for (const other of on.keys()) if (overlap.length < 12) overlap.push(`frame ${e.frame}: ${e.line} starts while ${other} plays`);
          const k = (starts.get(e.line) ?? 0) + 1;
          starts.set(e.line, k);
          const v = ctx.kit.lines?.[e.line]?.variants?.length ?? 0;
          if (!v) turns.push(`frame ${e.frame}: ${e.line} isn't in kit data's lines`);
          else if (e.variant !== ((k - 1) % v) + 1) turns.push(`frame ${e.frame}: start ${k} of ${e.line} plays variant ${e.variant}, not ${((k - 1) % v) + 1}`);
          on.set(e.line, { variant: e.variant, from: at, sum: 0, spans: 0, unknown: at === null });
        } else if (!cur) {
          overlap.push(`frame ${e.frame}: a ${e.type} of ${e.line}, which isn't playing`);
        } else if (e.type === 'line-pause' || e.type === 'line-end') {
          if (cur.from !== null && at !== null) {
            cur.sum += at - cur.from;
            cur.spans++;
          } else cur.unknown = true;
          cur.from = null;
          if (e.type === 'line-end') {
            on.delete(e.line);
            whole++;
            const len = ctx.kit.lines?.[e.line]?.variants?.[cur.variant - 1]?.length_ms;
            if (cur.unknown) short.push(`frame ${e.frame}: ${e.line} has a line event no roost-core answer gave a time for, so its spans can't be measured`);
            else if (typeof len !== 'number') short.push(`frame ${e.frame}: kit data has no length_ms for ${e.line} variant ${cur.variant}`);
            else if (Math.abs(cur.sum - len) > oneMs * Math.max(1, cur.spans)) short.push(`frame ${e.frame}: ${e.line} played ${Math.round(cur.sum)} ms in ${cur.spans} span(s), not its ${len} ms`);
          }
        } else if (e.type === 'line-resume') {
          if (at === null) cur.unknown = true;
          cur.from = at;
        }
      }
      cutOff += on.size;
    }
    return [
      judged('no overlap', run, overlap, {}),
      judged('whole', run, short, { judged: whole, still_playing_at_a_new_roost_or_the_end: cutOff }, { frame_ms: oneMs }),
      judged('variants take turns', run, turns, {}),
    ];
  });
  return { checks: checks.map((c) => noLead(c)) };
}

export function judge(ctx, per) {
  const runs = ctx.chosen.filter((r) => wants(r));
  const checks = [];
  if (!runs.length) checks.push(noLead(missingEvidence('lines', 'no check runs')));
  for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.sequence} ${r.browser}${r.tier !== 'top' ? ` ${r.tier}` : ''}: ${c.id}` });
  return { checks };
}

export { check };
