// G1-roost-end-to-end (kit/m1-roost.yaml gates.list[G1-roost-end-to-end]; kit/harness/DESIGN.md §9.3). Runs: the
// g1-* check runs at the top tier, and g1-roof-barrel-grass at the lowest, as the driver's sequence table lists
// them. Every check below is per run; the gate passes when every run passes them all: done; the seven runaways
// reached the way the piece says (piece.numbers.runaways, their follow events against the bot's own steps and
// state()); the perch events filling the perches in fill order; all ten perches full at the end; the tally's end;
// and the chimes, the bell and the cheer in order. The tally's steps are K10's chalking part (checks/k10.mjs) and
// the stillness during the count K09's measured part, which has no check here yet (letters.mjs UNCHECKED_PARTS).

import { SEQUENCES } from '../../driver/sequences.mjs';
import { eventsOf, stateAt } from '../inputs.mjs';
import { FAIL, KitMissing, LEAD, check, endProblem, gn, groundDist, guard, isNewRoost, isV3, judged, kn, missingEvidence } from '../run-tools.mjs';
import { pick } from '../select.mjs';
import { runawayWays, SpecError } from '../spec.mjs';

export const number = 1;
export const states = true;
export const wants = (r) => r.job === 'check' && /^g1-/.test(r.sequence ?? '');

const startedStates = (run) => run.state.filter((x) => x.s.started === true);

/** The perches full when the piece starts (the home group's), from the first started frame. */
function initialPerched(run) {
  const first = startedStates(run)[0]?.s;
  return new Map((first?.gearlings ?? []).filter((g) => g.state === 'perched').map((g) => [g.id, g.perch]));
}

/** The first frame of the piece an event belongs to: the frame of the last new roost (createRoost) before it in its load, or 0. */
function pieceFrom(run, e) {
  const starts = run.events.filter((x) => x.load === e.load && isNewRoost(x) && typeof x.frame === 'number' && x.frame <= e.frame);
  return starts.length ? starts[starts.length - 1].frame : 0;
}

/** The distance across the ground from p to a convex quad of corners (0 inside it). */
function quadDistance(corners, p) {
  const pts = corners.map((c) => [c[0], c[2]]);
  const q = [p[0], p[2]];
  let sign = 0;
  let inside = true;
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const ab = [b[0] - a[0], b[1] - a[1]];
    const aq = [q[0] - a[0], q[1] - a[1]];
    const cr = ab[0] * aq[1] - ab[1] * aq[0];
    if (cr !== 0) {
      if (sign === 0) sign = Math.sign(cr);
      else if (Math.sign(cr) !== sign) inside = false;
    }
    const l2 = ab[0] * ab[0] + ab[1] * ab[1];
    const u = l2 > 0 ? Math.max(0, Math.min(1, (aq[0] * ab[0] + aq[1] * ab[1]) / l2)) : 0;
    best = Math.min(best, Math.hypot(q[0] - (a[0] + ab[0] * u), q[1] - (a[1] + ab[1] * u)));
  }
  return inside ? 0 : best;
}

const fmt = (p) => p.map((v) => v.toFixed(2)).join(', ');

/**
 * G1's "reached the way the piece says": each runaway's first follow event, against the bot's own steps as state()
 * shows them. The way comes from the spec (piece.numbers.runaways[].reach): climb (the roof pair: the player
 * grounded and not climbing on the roof's walkable part, inside bakery.roof_corners and at their height within
 * g1_roof_m, with a climbing frame earlier in the same piece); push (gearling.06: the player within g1_barrel_m of
 * anchor.barrel across the ground in some frame of the piece up to the follow); near (the long-grass four: the
 * Gearling within follow_m and g1_near_m of the player across the ground, the player grounded and not climbing).
 */
function reachedCheck(run, ctx, states) {
  const kit = ctx.kit;
  let ways;
  try {
    ways = runawayWays(ctx.spec);
  } catch (err) {
    if (err instanceof SpecError) return check('reached', run, LEAD, {}, null, err.message);
    throw err;
  }
  const groups = kit.ids?.groups;
  if (!groups || typeof groups !== 'object') throw new KitMissing('ids.groups');
  const need = new Set(ways.map((w) => w.way));
  const corners = kit.bakery?.roof_corners;
  if (need.has('climb') && !(Array.isArray(corners) && corners.length >= 3 && corners.every(isV3))) throw new KitMissing('bakery.roof_corners');
  const barrel = kit.anchors?.['anchor.barrel']?.p;
  if (need.has('push') && !isV3(barrel)) throw new KitMissing('anchors.anchor.barrel');
  const followM = need.has('near') ? kn(ctx, 'follow_m') : null;
  const roofM = gn(ctx, 'g1_roof_m');
  const barrelM = gn(ctx, 'g1_barrel_m');
  const nearM = gn(ctx, 'g1_near_m');
  const ys = need.has('climb') ? corners.map((c) => c[1]) : [];
  const follows = eventsOf(run, 'follow');
  const fails = [];
  const reached = {};
  for (const w of ways) {
    const ids = groups[w.group];
    if (!Array.isArray(ids)) throw new KitMissing(`ids.groups.${w.group}`);
    for (const id of ids) {
      const e = follows.find((f) => f.gearling === id);
      if (!e) {
        fails.push(`${id} never followed`);
        reached[id] = null;
        continue;
      }
      const s = stateAt(run, e.load, e.frame);
      if (!s?.player || !isV3(s.player.position)) {
        fails.push(`${id}: no state with the player for its follow event's frame ${e.frame}`);
        continue;
      }
      const p = s.player.position;
      const from = pieceFrom(run, e);
      const before = states.filter((x) => x.load === e.load && x.s.player && x.s.frame >= from && x.s.frame <= e.frame);
      if (w.way === 'climb') {
        const off = quadDistance(corners, p);
        const high = p[1] >= Math.min(...ys) - roofM && p[1] <= Math.max(...ys) + roofM;
        const onRoof = s.player.grounded === true && s.player.climbing !== true && off <= roofM && high;
        const climbed = before.some((x) => x.s.player.climbing === true);
        reached[id] = { way: w.way, frame: e.frame, at: p, on_roof: onRoof, climbed };
        if (!onRoof) fails.push(`${id} followed in frame ${e.frame} with the player at ${fmt(p)} (grounded ${s.player.grounded}, climbing ${s.player.climbing}), not on the roof's walkable part (${w.reach})`);
        else if (!climbed) fails.push(`${id} followed on the roof with no climb in the piece before it (${w.reach})`);
      } else if (w.way === 'push') {
        const at = before.find((x) => isV3(x.s.player.position) && groundDist(x.s.player.position, barrel) <= barrelM);
        reached[id] = { way: w.way, frame: e.frame, at_barrel_frame: at ? at.s.frame : null };
        if (!at) fails.push(`${id} followed in frame ${e.frame} with the player never within ${barrelM} m of anchor.barrel before it in its piece (${w.reach})`);
      } else {
        const g = (s.gearlings ?? []).find((x) => x.id === id);
        const d = g && isV3(g.position) ? groundDist(p, g.position) : Infinity;
        reached[id] = { way: w.way, frame: e.frame, m: Number.isFinite(d) ? Math.round(d * 1000) / 1000 : null };
        if (!(d <= followM + nearM) || s.player.climbing === true || s.player.grounded !== true) fails.push(`${id} followed in frame ${e.frame} ${Number.isFinite(d) ? d.toFixed(2) : '?'} m from the player across the ground (follow_m ${followM}), grounded ${s.player.grounded}, climbing ${s.player.climbing} (${w.reach})`);
      }
    }
  }
  return judged('reached', run, fails, { reached }, { roof_m: roofM, barrel_m: barrelM, near_m: nearM, follow_m: followM });
}

export async function perRun(run, ctx) {
  const kit = ctx.kit;
  const perches = kit.ids?.perches ?? [];
  const N = perches.length;
  const checks = [];
  const states = startedStates(run);
  const last = states.length ? states[states.length - 1].s : null;
  const perchEvents = eventsOf(run, 'perch');
  const init = initialPerched(run);

  checks.push(
    ...guard('done', run, () => {
      const p = endProblem(run);
      const done = eventsOf(run, 'done').length > 0 || last?.done === true;
      return judged('done', run, [...(p ? [p] : []), ...(done ? [] : ['the run never reached done'])], { done });
    }),
  );

  checks.push(...guard('reached', run, () => reachedCheck(run, ctx, states)));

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
    ...guard('full', run, () => {
      const ps = last?.perches ?? [];
      const perched = (last?.gearlings ?? []).filter((g) => g.state === 'perched');
      const notFull = perches.filter((p) => !ps.some((x) => x && x.id === p && x.full === true));
      const empty = perches.filter((p) => !perched.some((g) => g.perch === p));
      const fails = [];
      if (notFull.length) fails.push(`${N - notFull.length} of ${N} perches full at the end (state().perches: ${notFull.join(', ')} not full)`);
      if (empty.length) fails.push(`no Gearling perched on ${empty.join(', ')} at the end`);
      return judged('full', run, fails, { full: N - notFull.length, perched: perched.length }, { perches: N });
    }),
  );

  checks.push(
    ...guard('tally-end', run, () => {
      const t = last?.tally;
      const ok = t && t.marks === N && t.number === N;
      // "ten tally marks in fives": state().tally has the marks and the number only, so how they are drawn is
      // for the lead's eye on the captures (DESIGN.md gap 69)
      return judged('tally-end', run, ok ? [] : [`the tally ends at ${t?.marks} marks with the number ${t?.number}, not ${N} and ${N}`], { marks: t?.marks ?? null, number: t?.number ?? null, in_fives: 'not in state() (test_hook.state_fields[tally]: marks and number only)' }, { marks: N, number: N });
    }),
  );

  checks.push(
    ...guard('count-order', run, () => {
      const seq = run.events.filter((e) => e.type === 'chime' || e.type === 'bell' || e.type === 'cheer').map((e) => (e.type === 'chime' ? `chime ${e.n}` : e.type));
      const want = [...Array.from({ length: N }, (_, i) => `chime ${i + 1}`), 'bell', 'cheer'];
      return judged('count-order', run, seq.join(',') === want.join(',') ? [] : [`the chimes, the bell and the cheer came as ${seq.join(', ') || 'none'}`], { order: seq }, { order: want });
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
