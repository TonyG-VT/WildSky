// K14's measured parts (kit/m1-roost.yaml tassel.pointing_the_way.goal, BOC-22; kit/harness/DESIGN.md §9.5, gap
// 55), from k14-pointing and the R5 capture run, for each call of Tassel: the askWay answer's goal is the one
// kit/routes/ gives (bot.json k14_spots[].goal in order, or R5's expected.ask_way_goal); the where the build
// passed matches state() in that frame (the player and every runaway still lost, within k14_where_mm of the
// state's metres × 1000); and the tail points within point_deg of the answer's at for at least k14_hold_ms in the
// k14_window_ms after the ask-way event. The ripple and the absence of an arrow are the critics'. It feeds K14,
// so it never ends as needs-lead.

import { stateAt } from '../inputs.mjs';
import { botFile, routeFile } from '../kit.mjs';
import { angleXZ, check, fromRoostMm, gn, guard, judged, kn, missingEvidence, noLead, toRoostMm } from '../run-tools.mjs';

export const name = 'k14';
export const feedsItem = true;
export const states = true;
export const wants = (r) => (r.job === 'check' && r.sequence === 'k14-pointing') || (r.job === 'capture' && r.sequence === 'R5-tassel');

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** The goals of a run's calls of Tassel, in order, from kit/routes/. */
export function goalsFor(run, kit) {
  if (run.sequence === 'k14-pointing') {
    const bot = botFile(kit);
    return { goals: (bot?.k14_spots ?? []).map((s) => s.goal), source: kit.bot_file ?? null };
  }
  const r5 = routeFile(kit, 'R5-tassel');
  const g = r5?.expected?.ask_way_goal;
  return { goals: g === undefined ? [] : Array.isArray(g) ? g : [g], source: kit.route_files?.['R5-tassel'] ?? null };
}

export async function perRun(run, ctx) {
  const checks = guard('pointing', run, () => {
    const pointDeg = kn(ctx, 'point_deg');
    const whereMm = gn(ctx, 'k14_where_mm');
    const holdMs = gn(ctx, 'k14_hold_ms');
    const windowMs = gn(ctx, 'k14_window_ms');
    // a capture run steps the piece at capture_fps, so its frames count piece time, not the page's clock
    const stepped = run.job === 'capture' || run.summary?.mode === 'capture';
    const fps = stepped ? kn(ctx, 'capture_fps') : null;
    const { goals, source } = goalsFor(run, ctx.kit);
    const fails = [];
    const calls = run.events.filter((e) => e.type === 'roost-core-call' && e.call === 'askWay' && e.answer?.ok);
    const asks = run.events.filter((e) => e.type === 'ask-way');
    if (!goals.length) fails.push(`kit/routes/ gives no goals for ${run.sequence} (${source ?? 'no file'})`);
    if (calls.length !== goals.length) fails.push(`${calls.length} askWay answers for ${goals.length} calls of Tassel`);
    const held = [];
    calls.forEach((c, i) => {
      const tag = `call ${i + 1}`;
      if (goals[i] !== undefined && c.answer.goal !== goals[i]) fails.push(`${tag}: the goal is ${c.answer.goal}, not ${goals[i]}`);
      const s = stateAt(run, c.load, c.frame);
      const w = c.args?.[0];
      if (!s?.player || !w?.player) fails.push(`${tag}: no state or no where at frame ${c.frame}`);
      else {
        const p = toRoostMm(ctx.kit, s.player.position);
        if (Math.abs(w.player.x - p[0]) > whereMm || Math.abs(w.player.z - p[1]) > whereMm) fails.push(`${tag}: where has the player at ${w.player.x}, ${w.player.z}; the state at ${p.map((x) => x.toFixed(1)).join(', ')}`);
        const lost = (s.gearlings ?? []).filter((g) => g.state === 'lost');
        for (const g of lost) {
          const q = toRoostMm(ctx.kit, g.position);
          const wg = w.lost?.[g.id];
          if (!wg) fails.push(`${tag}: ${g.id} is lost and not in where`);
          else if (Math.abs(wg.x - q[0]) > whereMm || Math.abs(wg.z - q[1]) > whereMm) fails.push(`${tag}: where has ${g.id} at ${wg.x}, ${wg.z}; the state at ${q.map((x) => x.toFixed(1)).join(', ')}`);
        }
        for (const id of Object.keys(w.lost ?? {})) if (!lost.some((g) => g.id === id)) fails.push(`${tag}: where has ${id} lost and the state doesn't`);
      }
      const ev = asks.find((a) => a.load === c.load && a.frame >= c.frame);
      if (!ev) return void fails.push(`${tag}: no ask-way event`);
      if (!c.answer.at || typeof c.answer.at.x !== 'number') return void fails.push(`${tag}: the askWay answer has no at`);
      const at = fromRoostMm(ctx.kit, c.answer.at);
      const frames = run.state.filter((x) => x.load === ev.load && x.s.tassel && x.s.frame >= ev.frame);
      const since = (s2) => (stepped ? ((s2.frame - ev.frame) * 1000) / fps : s2.time_ms - ev.time_ms);
      let ms = 0;
      for (let k = 0; k < frames.length; k++) {
        const a = frames[k].s;
        const t0 = since(a);
        if (t0 >= windowMs) break;
        const b = frames[k + 1]?.s;
        const t1 = b ? Math.min(since(b), windowMs) : windowMs;
        if (Array.isArray(a.tassel.tail) && angleXZ(a.tassel.tail, sub(at, a.tassel.position)) <= pointDeg) ms += t1 - t0;
      }
      held.push(Math.round(ms));
      if (ms < holdMs) fails.push(`${tag}: the tail pointed within ${pointDeg}° of the answer's at for ${Math.round(ms)} ms of the ${windowMs} ms`);
    });
    return judged('pointing', run, fails, { calls: calls.length, held_ms: held, stepped }, { point_deg: pointDeg, hold_ms: holdMs, window_ms: windowMs, where_mm: whereMm });
  });
  return { checks: checks.map((c) => noLead(c)) };
}

export function judge(ctx, per) {
  const runs = ctx.chosen.filter((r) => wants(r));
  const checks = [];
  if (!runs.some((r) => r.sequence === 'k14-pointing')) checks.push(noLead(missingEvidence('k14-pointing', 'no k14-pointing check run (m1 run check --sequence k14-pointing)')));
  if (!runs.some((r) => r.sequence === 'R5-tassel')) checks.push(noLead(missingEvidence('R5 capture', 'no R5-tassel capture run (m1 run capture --sequence R5-tassel)')));
  for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.sequence}: ${c.id}` });
  return { checks };
}

export { check };
