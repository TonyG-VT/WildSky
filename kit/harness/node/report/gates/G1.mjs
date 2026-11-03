// G1-roost-end-to-end (kit/m1-roost.yaml gates.list[G1-roost-end-to-end]; kit/harness/DESIGN.md §9.3, §9.2).
// Runs: the g1-* check runs at the top tier, and g1-roof-barrel-grass at the lowest (gap 37), as the driver's
// sequence table lists them. Every check below is per run; the gate passes when every run passes them all.

import { SEQUENCES } from '../../driver/sequences.mjs';
import { bodyPoints, markInArea, objectPoints, quadPoints, visible } from '../../vis/visible.mjs';
import { eventsOf, stateAt } from '../inputs.mjs';
import { FAIL, LEAD, PASS, check, dist3, endProblem, facingDiff, gn, groundDist, guard, judged, kn, missingEvidence } from '../run-tools.mjs';
import { pick } from '../select.mjs';

export const number = 1;
export const states = true;
export const wants = (r) => r.job === 'check' && /^g1-/.test(r.sequence ?? '');

const startedStates = (run) => run.state.filter((x) => x.s.started === true);

/** The perches full when the piece starts (the home group's), from the first started frame. */
function initialPerched(run) {
  const first = startedStates(run)[0]?.s;
  return new Map((first?.gearlings ?? []).filter((g) => g.state === 'perched').map((g) => [g.id, g.perch]));
}

function bellSound(kit) {
  return (kit.ids?.sounds ?? []).find((s) => /^bell\./.test(s)) ?? 'bell.ten';
}

export async function perRun(run, ctx) {
  const kit = ctx.kit;
  const perches = kit.ids?.perches ?? [];
  const N = perches.length;
  const checks = [];
  const states = startedStates(run);
  const last = states.length ? states[states.length - 1].s : null;
  const perchEvents = eventsOf(run, 'perch');
  const tallies = eventsOf(run, 'tally');
  const init = initialPerched(run);

  checks.push(
    ...guard('done', run, () => {
      const p = endProblem(run);
      const done = eventsOf(run, 'done').length > 0 || last?.done === true;
      return judged('done', run, [...(p ? [p] : []), ...(done ? [] : ['the run never reached done'])], { done });
    }),
  );

  checks.push(
    ...guard('fill-order', run, () => {
      const want = perches.filter((p) => ![...init.values()].includes(p));
      const got = perchEvents.map((e) => e.perch);
      const who = perchEvents.map((e) => e.gearling);
      const runaways = (kit.ids?.gearlings ?? []).filter((g) => !init.has(g));
      const fails = [];
      if (got.join(',') !== want.join(',')) fails.push(`the perch events filled ${got.join(', ') || 'nothing'}, not ${want.join(', ')} in fill order`);
      if (new Set(who).size !== who.length || who.length !== runaways.length || !who.every((g) => runaways.includes(g))) fails.push(`the perch events landed ${who.join(', ') || 'nobody'}, not each runaway once`);
      return judged('fill-order', run, fails, { perches: got, gearlings: who }, { perches: want });
    }),
  );

  checks.push(
    ...guard('tally-end', run, () => {
      const t = last?.tally;
      const ok = t && t.marks === N && t.number === N;
      return judged('tally-end', run, ok ? [] : [`the tally ends at ${t?.marks} marks with the number ${t?.number}, not ${N} and ${N}`], { marks: t?.marks ?? null, number: t?.number ?? null }, { marks: N, number: N });
    }),
  );

  checks.push(
    ...guard('count-order', run, () => {
      const seq = run.events.filter((e) => e.type === 'chime' || e.type === 'bell' || e.type === 'cheer').map((e) => (e.type === 'chime' ? `chime ${e.n}` : e.type));
      const want = [...Array.from({ length: N }, (_, i) => `chime ${i + 1}`), 'bell', 'cheer'];
      return judged('count-order', run, seq.join(',') === want.join(',') ? [] : [`the chimes, the bell and the cheer came as ${seq.join(', ') || 'none'}`], { order: seq }, { order: want });
    }),
  );

  checks.push(
    ...guard('instances', run, () => {
      const fails = [];
      const gs = last?.gearlings ?? [];
      const ps = last?.perches ?? [];
      const perched = gs.filter((g) => g.state === 'perched');
      if (gs.length !== N || new Set(gs.map((g) => g.id)).size !== N) fails.push(`${gs.length} Gearling instances with ${new Set(gs.map((g) => g.id)).size} distinct ids at the end`);
      if (ps.length !== N || new Set(ps.map((p) => p.id)).size !== N) fails.push(`${ps.length} perch instances with ${new Set(ps.map((p) => p.id)).size} distinct ids at the end`);
      if (new Set(perched.map((g) => g.id)).size !== N || new Set(perched.map((g) => g.perch)).size !== N) fails.push(`${new Set(perched.map((g) => g.id)).size} distinct Gearlings perched on ${new Set(perched.map((g) => g.perch)).size} distinct perches at the end`);
      return judged('instances', run, fails, { gearlings: gs.length, perches: ps.length, perched: perched.length }, { each: N });
    }),
  );

  checks.push(
    ...guard('tally-instances', run, () => {
      const fails = [];
      const ids = kit.ids?.tally ?? [];
      for (const x of states) {
        const t = x.s.tally;
        const drawn = (t.drawn ?? []).map((d) => d.id);
        const want = ids.slice(0, t.marks);
        if (drawn.length !== t.marks || drawn.join(',') !== want.join(',')) fails.push(`frame ${x.s.frame}: tally.drawn holds ${drawn.join(', ') || 'nothing'} with ${t.marks} marks`);
      }
      const end = (last?.tally?.drawn ?? []).map((d) => d.id);
      if (end.join(',') !== ids.join(',')) fails.push(`at the end tally.drawn holds ${end.join(', ') || 'nothing'}, not ${ids.join(', ')}`);
      return judged('tally-instances', run, fails, { frames: states.length });
    }),
  );

  checks.push(
    ...guard('tally-events', run, () => {
      const tallyMs = kn(ctx, 'tally_ms');
      const fails = [];
      perchEvents.forEach((p, i) => {
        const next = perchEvents[i + 1];
        const want = init.size + i + 1;
        const ok = tallies.some((t) => t.load === p.load && t.marks === want && t.number === want && t.time_ms >= p.time_ms && t.time_ms - p.time_ms <= tallyMs && (!next || next.load !== p.load || t.time_ms <= next.time_ms));
        if (!ok) fails.push(`no tally of ${want} came within ${tallyMs} ms of the perch event for ${p.gearling}, before the next perch event`);
      });
      return judged('tally-events', run, fails, { perch_events: perchEvents.length, tally_events: tallies.length }, { within_ms: tallyMs });
    }),
  );

  checks.push(
    ...guard('marks-number', run, () => {
      const bad = states.filter((x) => x.s.tally.marks !== x.s.tally.number);
      return judged('marks-number', run, bad.length ? [`the marks and the number differ in ${bad.length} frame(s), first at frame ${bad[0].s.frame}`] : [], { frames: states.length });
    }),
  );

  checks.push(
    ...guard('station', run, () => {
      const stationM = kn(ctx, 'station_m');
      const roost = kit.anchors?.['anchor.roost']?.p;
      const lastPerch = perchEvents[perchEvents.length - 1];
      const cheer = eventsOf(run, 'cheer')[0];
      if (!roost) return check('station', run, LEAD, {}, null, 'kit data has no anchor.roost');
      if (!lastPerch || !cheer) return check('station', run, FAIL, {}, { within_m: stationM }, 'the run has no last landing or no cheer');
      let worst = 0;
      let at = null;
      for (const x of states) {
        if (x.load !== lastPerch.load || x.s.frame < lastPerch.frame || x.s.frame > cheer.frame) continue;
        const d = groundDist(x.s.player.position, roost);
        if (d > worst) {
          worst = d;
          at = x.s.frame;
        }
      }
      // The bot is the harness's: if it strays, the run doesn't test what G1 asks, and the lead looks.
      return check('station', run, worst <= stationM ? PASS : LEAD, { farthest_m: Math.round(worst * 1000) / 1000, at_frame: at }, { within_m: stationM }, worst <= stationM ? null : `the bot was ${worst.toFixed(2)} m from anchor.roost at frame ${at}, between the last landing and the cheer`);
    }),
  );

  checks.push(
    ...guard('seen', run, () => {
      if (!ctx.scene) return check('seen', run, LEAD, {}, null, `the harness can't work out what the camera sees: ${(ctx.sceneWhy ?? ['no scene']).join('; ')}`);
      const seenShare = kn(ctx, 'g1_seen');
      const tallyGrid = gn(ctx, 'tally_grid');
      const shrink = gn(ctx, 'vis_shrink');
      const scene = ctx.scene;
      const fails = [];
      const leadWhy = [];
      const at = [];
      const fe = eventsOf(run, 'framing-end')[0];
      if (fe) at.push({ why: 'the framing\'s last frame', load: fe.load, frame: fe.frame - 1 });
      for (const c of eventsOf(run, 'chime')) at.push({ why: `chime ${c.n}`, load: c.load, frame: c.frame });
      if (!fe) fails.push('no framing-end event, so the framing\'s last frame is unknown');
      let worst = 1;
      const perchObjects = scene.objects.filter((o) => o.kind === 'perch');
      for (const a of at) {
        const s = stateAt(run, a.load, a.frame);
        if (!s) {
          fails.push(`${a.why}: no state for frame ${a.frame}`);
          continue;
        }
        const share = (v) => v.filter(Boolean).length / Math.max(1, v.length);
        for (const po of perchObjects) {
          // a perch's own Gearling sits on it; the gate names what may not hide it: Tassel, Rafi, the player, the frame or another Gearling
          const own = (s.gearlings ?? []).filter((g) => g.state === 'perched' && g.perch === po.id).map((g) => g.id);
          const sh = share(visible(scene, s, objectPoints(scene, po), { exclude: [po.id, ...own] }));
          worst = Math.min(worst, sh);
          if (sh < seenShare) fails.push(`${a.why} (frame ${a.frame}): ${po.id} ${(sh * 100).toFixed(0)}% seen`);
        }
        for (const g of (s.gearlings ?? []).filter((x) => x.state === 'perched')) {
          const body = (s.bodies ?? []).find((b) => b.id === g.id);
          if (!body) {
            fails.push(`${a.why}: no body for ${g.id}`);
            continue;
          }
          const pts = bodyPoints(scene, body);
          if (!pts) {
            leadWhy.push(`no collision shape for ${g.id}`);
            continue;
          }
          const sh = share(visible(scene, s, pts, { exclude: [g.id] }));
          worst = Math.min(worst, sh);
          if (sh < seenShare) fails.push(`${a.why} (frame ${a.frame}): ${g.id} ${(sh * 100).toFixed(0)}% seen`);
        }
        for (const m of s.tally?.drawn ?? []) {
          const sh = share(visible(scene, s, quadPoints(m.corners, tallyGrid, shrink)));
          worst = Math.min(worst, sh);
          if (sh < seenShare) fails.push(`${a.why} (frame ${a.frame}): ${m.id} ${(sh * 100).toFixed(0)}% seen`);
          const inside = markInArea(scene, m.corners);
          if (inside === null) leadWhy.push('the chalk board\'s tally-area rectangle is unknown');
          else if (!inside) fails.push(`${a.why} (frame ${a.frame}): ${m.id} lies outside the chalk board's tally-area`);
        }
      }
      if (!perchObjects.length) leadWhy.push('the scene has no perches');
      const values = { frames: at.length, worst_share: Math.round(worst * 1000) / 1000 };
      if (fails.length) return judged('seen', run, fails, values, { share: seenShare });
      if (leadWhy.length) return check('seen', run, LEAD, values, { share: seenShare }, [...new Set(leadWhy)]);
      return check('seen', run, PASS, values, { share: seenShare });
    }),
  );

  checks.push(
    ...guard('still', run, () => {
      const mm = gn(ctx, 'g1_still_mm') / 1000;
      const deg = gn(ctx, 'g1_still_deg');
      const c1 = eventsOf(run, 'chime').find((c) => c.n === 1);
      const bell = eventsOf(run, 'bell')[0];
      const bellMs = kit.sound_ms?.[bellSound(kit)];
      if (typeof bellMs !== 'number') return check('still', run, LEAD, {}, null, `kit data has no length for ${bellSound(kit)} (sound_ms)`);
      if (!c1 || !bell) return check('still', run, FAIL, {}, null, 'no chime 1 or no bell');
      const until = bell.time_ms + bellMs;
      const first = new Map();
      const fails = [];
      let frames = 0;
      for (const x of states) {
        if (x.load !== c1.load || x.s.frame < c1.frame || x.s.time_ms > until) continue;
        frames++;
        for (const g of (x.s.gearlings ?? []).filter((y) => y.state === 'perched')) {
          const b = (x.s.bodies ?? []).find((y) => y.id === g.id);
          if (!b) continue;
          const f = first.get(g.id);
          if (!f) first.set(g.id, b);
          else if (dist3(f.position, b.position) > mm || facingDiff(f.facing ?? 0, b.facing ?? 0) > deg) {
            fails.push(`${g.id} moved ${(dist3(f.position, b.position) * 1000).toFixed(2)} mm or turned ${facingDiff(f.facing ?? 0, b.facing ?? 0).toFixed(2)}° by frame ${x.s.frame}`);
            first.set(g.id, b);
          }
        }
      }
      return judged('still', run, fails, { frames, until_ms: until }, { mm: mm * 1000, deg });
    }),
  );

  return { checks };
}

/** The runs G1 needs: every g1 sequence of the driver's table, at each of its tiers, in Chrome. */
export function needed() {
  return SEQUENCES.filter((s) => s.job === 'check' && /^g1-/.test(s.id)).flatMap((s) => s.tiers.map((tier) => ({ sequence: s.id, tier, browser: 'chrome' })));
}

export function judge(ctx, per) {
  const checks = [];
  for (const want of needed()) {
    const runs = pick(ctx.chosen, { job: 'check', ...want });
    if (!runs.length) {
      checks.push(missingEvidence(`run ${want.sequence} ${want.tier}`, `no ${want.sequence} check run at the ${want.tier} tier in Chrome (m1 run check --sequence ${want.sequence}${want.tier === 'top' ? '' : ` --tier ${want.tier}`})`));
      continue;
    }
    for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${want.sequence} ${want.tier}: ${c.id}` });
  }
  return { checks };
}

export { FAIL };
