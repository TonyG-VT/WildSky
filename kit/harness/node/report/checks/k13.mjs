// K13's quiet part (kit/m1-roost.yaml tassel.quiet_during, BOC-97; kit/harness/DESIGN.md §9.5, gap 57), from
// every check run: no Tassel line plays while the player jumps (from the jump's start, read as G10 reads it,
// until grounded again), climbs, falls (fall-start to fall-return) or during the count (chime 1 until the bell's
// length after the bell). A Tassel line plays when state().tassel.speaking is true, or from its line-start or
// line-resume frame up to its next line-pause or line-end frame. It feeds K13, so it never ends as needs-lead.

import { check, fallFrames, guard, judged, jumpFrames, missingEvidence, noLead, playing } from '../run-tools.mjs';

export const name = 'k13';
export const feedsItem = true;
export const states = true;
export const wants = (r) => r.job === 'check';

/** The bell's sound and length from kit data (ids.sounds, sound_ms). */
export function bellOf(kit) {
  const id = (kit.ids?.sounds ?? Object.keys(kit.sound_ms ?? {})).find((s) => /^bell\./.test(s)) ?? null;
  return { id, ms: id ? kit.sound_ms?.[id] ?? null : null };
}

export async function perRun(run, ctx) {
  const checks = guard('quiet', run, () => {
    const tasselLines = new Set((ctx.kit.ids?.lines ?? Object.keys(ctx.kit.lines ?? {})).filter((l) => /^line\.tassel\./.test(l)));
    const bell = bellOf(ctx.kit);
    const plays = playing(run);
    const falls = fallFrames(run);
    const jumps = jumpFrames(run);
    const fails = [];
    let bad = 0;
    let spoke = 0;
    if (typeof bell.ms !== 'number') fails.push(`kit data has no length for the bell (${bell.id ?? 'no bell.* sound'})`);
    for (const L of run.loads) {
      const c1 = run.events.find((e) => e.load === L && e.type === 'chime' && e.n === 1);
      const b = run.events.find((e) => e.load === L && e.type === 'bell');
      for (const x of run.state) {
        if (x.load !== L || !x.s.player) continue;
        const s = x.s;
        const k = `${L}:${s.frame}`;
        const p = plays.get(k);
        const speaking = (p && tasselLines.has(p.line)) || s.tassel?.speaking === true;
        if (!speaking) continue;
        spoke++;
        const counting = c1 && s.frame >= c1.frame && (!b || s.time_ms <= b.time_ms + (bell.ms ?? 0));
        const why = jumps.has(k) ? 'a jump' : s.player.climbing ? 'a climb' : falls.has(k) ? 'a fall' : counting ? 'the count' : null;
        if (why) {
          bad++;
          if (fails.length < 12) fails.push(`frame ${s.frame}${L > 1 ? ` (load ${L})` : ''}: ${p && tasselLines.has(p.line) ? p.line : 'Tassel'} plays during ${why}`);
        }
      }
    }
    return judged('quiet', run, fails, { tassel_frames: spoke, during: bad });
  });
  return { checks: checks.map((c) => noLead(c)) };
}

export function judge(ctx, per) {
  const runs = ctx.chosen.filter((r) => wants(r));
  const checks = [];
  if (!runs.length) checks.push(noLead(missingEvidence('quiet', 'no check runs')));
  for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.sequence} ${r.browser}${r.tier !== 'top' ? ` ${r.tier}` : ''}: ${c.id}` });
  return { checks };
}

export { check };
