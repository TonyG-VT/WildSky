// G1-roost-end-to-end (kit/m1-roost.yaml gates.list; kit/harness/DESIGN.md §9.3).

import { samplePoints, seenShare, visible } from '../../vis/visible.mjs';
import { facingDiff, groundDist, round } from '../util.mjs';
import { FAIL, LEAD, PASS, entry, eventsOf, gapNumber, guarded, n, need, stateIndexByFrame, summarize } from './common.mjs';

export const id = 'G1-roost-end-to-end';
export const number = 1;
const P = 'G1';

/** The runaway groups in kit order, and the token each has in a g1 sequence id (long-grass → grass). */
export function g1Sequences(kit) {
  const groups = Object.keys(kit?.ids?.groups ?? {}).filter((g) => g !== 'home');
  const token = (g) => g.split('-').pop();
  const perms = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
  const orders = perms(groups).map((p) => `g1-${p.map(token).join('-')}`);
  const pairs = groups.slice(0, -1).map((g, i) => `g1-pair-${token(g)}-${token(groups[i + 1])}`);
  return { orders, pairs, lowest: orders[0] ?? null };
}

export function runChecks(run, ctx) {
  if (!/^g1-/.test(run.sequence ?? '')) return [];
  return [
    ...guarded(`${P}/done`, () => checkDone(run)),
    ...guarded(`${P}/fill-order`, () => checkFillOrder(run, ctx)),
    ...guarded(`${P}/tally-final`, () => checkTallyFinal(run, ctx)),
    ...guarded(`${P}/count-order`, () => checkCountOrder(run, ctx)),
    ...guarded(`${P}/ids`, () => checkIds(run, ctx)),
    ...guarded(`${P}/tally-steps`, () => checkTallySteps(run, ctx)),
    ...guarded(`${P}/marks-number`, () => checkMarksNumber(run)),
    ...guarded(`${P}/station`, () => checkStation(run, ctx)),
    ...guarded(`${P}/visible`, () => checkVisible(run, ctx)),
    ...guarded(`${P}/still`, () => checkStill(run, ctx)),
  ];
}

const lastState = (run) => (run.states?.length ? run.states[run.states.length - 1].s : null);

export function checkDone(run) {
  const done = eventsOf(run, 'done');
  const last = lastState(run);
  const values = { done_events: done.length, last_state_done: last ? last.done === true : null };
  const okDone = done.length > 0 && (last ? last.done === true : true);
  return [entry(`${P}/done`, okDone ? PASS : FAIL, { values })];
}

export function checkFillOrder(run, ctx) {
  const perches = ctx.kit.ids.perches;
  const home = ctx.kit.ids.groups.home.length;
  const runaways = ctx.kit.ids.gearlings.filter((g) => !ctx.kit.ids.groups.home.includes(g));
  const ev = eventsOf(run, 'perch');
  const got = ev.map((e) => e.perch);
  const want = perches.slice(home);
  const gearlings = ev.map((e) => e.gearling);
  const distinct = new Set(gearlings).size === gearlings.length && gearlings.length === runaways.length && gearlings.every((g) => runaways.includes(g));
  const okOrder = got.length === want.length && got.every((p, i) => p === want[i]);
  return [entry(`${P}/fill-order`, okOrder && distinct ? PASS : FAIL, { values: { perches: got, gearlings }, threshold: { perches: want, gearlings: 'each runaway once' } })];
}

export function checkTallyFinal(run, ctx) {
  const total = ctx.kit.ids.perches.length;
  const tallies = eventsOf(run, 'tally');
  const lastEv = tallies.length ? tallies[tallies.length - 1] : null;
  const last = lastState(run);
  const evOk = lastEv && lastEv.marks === total && lastEv.number === total;
  const stOk = last ? last.tally?.marks === total && last.tally?.number === total : true;
  return [
    entry(`${P}/tally-final`, evOk && stOk ? PASS : FAIL, {
      values: { last_event: lastEv ? { marks: lastEv.marks, number: lastEv.number } : null, last_state: last?.tally ?? null },
      threshold: { marks: total, number: total },
    }),
  ];
}

export function checkCountOrder(run, ctx) {
  const total = ctx.kit.ids.perches.length;
  const seq = run.events.filter((e) => e.type === 'chime' || e.type === 'bell' || e.type === 'cheer');
  const chimes = seq.filter((e) => e.type === 'chime').map((e) => e.n);
  const want = Array.from({ length: total }, (_, i) => i + 1);
  const order = seq.map((e) => (e.type === 'chime' ? `chime ${e.n}` : e.type));
  const wantOrder = [...want.map((k) => `chime ${k}`), 'bell', 'cheer'];
  const okOrder = order.length === wantOrder.length && order.every((x, i) => x === wantOrder[i]);
  const okTimes = seq.every((e, i) => i === 0 || !(e.time_ms < seq[i - 1].time_ms));
  return [entry(`${P}/count-order`, okOrder && okTimes ? PASS : FAIL, { values: { order, chimes }, threshold: wantOrder })];
}

export function checkIds(run, ctx) {
  if (!run.states?.length) return [entry(`${P}/ids`, LEAD, { missing: 'no state stream in this run' })];
  const g = [...ctx.kit.ids.gearlings].sort().join(',');
  const p = [...ctx.kit.ids.perches].sort().join(',');
  for (const line of run.states) {
    const s = line.s;
    const gi = (s.gearlings ?? []).map((x) => x.id);
    const pi = (s.perches ?? []).map((x) => x.id);
    const bi = (s.bodies ?? []).map((x) => x.id).filter((x) => ctx.kit.ids.gearlings.includes(x) || /^gearling\./.test(x));
    const bad = [];
    if (new Set(gi).size !== gi.length || [...gi].sort().join(',') !== g) bad.push(`gearlings ${gi.join(',')}`);
    if (new Set(pi).size !== pi.length || [...pi].sort().join(',') !== p) bad.push(`perches ${pi.join(',')}`);
    if (new Set(bi).size !== bi.length || [...bi].sort().join(',') !== g) bad.push(`Gearling bodies ${bi.join(',')}`);
    if (bad.length) return [entry(`${P}/ids`, FAIL, { values: { frame: s.frame, n: line.n, wrong: bad }, threshold: { gearlings: ctx.kit.ids.gearlings.length, perches: ctx.kit.ids.perches.length } })];
  }
  return [entry(`${P}/ids`, PASS, { values: { frames: run.states.length } })];
}

export function checkTallySteps(run, ctx) {
  const tallyMs = n(ctx, 'tally_ms');
  const home = ctx.kit.ids.groups.home.length;
  const perchIdx = [];
  run.events.forEach((e, i) => {
    if (e.type === 'perch') perchIdx.push(i);
  });
  const misses = [];
  perchIdx.forEach((pi, k) => {
    const want = home + k + 1;
    const until = k + 1 < perchIdx.length ? perchIdx[k + 1] : run.events.length;
    const perch = run.events[pi];
    let found = null;
    for (let i = pi + 1; i < until; i++) {
      const e = run.events[i];
      if (e.type === 'tally' && e.marks === want && e.number === want) {
        found = e;
        break;
      }
    }
    const late = found ? found.time_ms - perch.time_ms : null;
    if (!found || late > tallyMs) misses.push({ perch: perch.perch, gearling: perch.gearling, want, tally_after_ms: late === null ? null : round(late, 3) });
  });
  if (!perchIdx.length) return [entry(`${P}/tally-steps`, FAIL, { values: { perch_events: 0 } })];
  return [entry(`${P}/tally-steps`, misses.length ? FAIL : PASS, { values: { perch_events: perchIdx.length, misses }, threshold: { within_ms: tallyMs, before_next_perch: true } })];
}

export function checkMarksNumber(run) {
  if (!run.states?.length) return [entry(`${P}/marks-number`, LEAD, { missing: 'no state stream in this run' })];
  const bad = run.states.filter((l) => l.s.tally?.marks !== l.s.tally?.number);
  return [
    entry(`${P}/marks-number`, bad.length ? FAIL : PASS, {
      values: { frames: run.states.length, differing: bad.length, first: bad[0] ? { frame: bad[0].s.frame, tally: bad[0].s.tally } : null },
    }),
  ];
}

function roostAnchor(ctx) {
  return ctx.kit.anchors?.['anchor.roost']?.p ?? [0, 0, 0];
}

/** The bot keeps within station_m of anchor.roost from the last landing until the cheer: a rule for the bot. */
export function checkStation(run, ctx) {
  const station = n(ctx, 'station_m');
  const perches = eventsOf(run, 'perch');
  const cheer = eventsOf(run, 'cheer')[0];
  if (!perches.length || !cheer || !run.states?.length) return [entry(`${P}/station`, LEAD, { missing: 'no last landing, cheer or state stream to check the station against' })];
  const from = perches[perches.length - 1].frame;
  const to = cheer.frame;
  const anchor = roostAnchor(ctx);
  let worst = 0;
  for (const l of run.states) {
    if (l.s.frame < from || l.s.frame > to) continue;
    worst = Math.max(worst, groundDist(l.s.player.position, anchor));
  }
  // A bot that wanders off is the harness's fault, not the build's: the lead looks.
  return [
    entry(`${P}/station`, worst <= station ? PASS : LEAD, {
      values: { farthest_m: round(worst, 4) },
      threshold: { within_m: station },
      detail: worst <= station ? null : { why: 'the bot left the station camera between the last landing and the cheer, so the counted objects may not be in view through no fault of the build' },
    }),
  ];
}

export function checkVisible(run, ctx) {
  const seen = n(ctx, 'g1_seen');
  const { scene, why } = ctx.getScene();
  if (!scene) return [entry(`${P}/visible`, LEAD, { missing: why })];
  if (!run.states?.length) return [entry(`${P}/visible`, LEAD, { missing: 'no state stream in this run' })];
  const idx = stateIndexByFrame(run);
  const moments = [];
  const fend = eventsOf(run, 'framing-end')[0];
  if (fend) moments.push({ at: 'framing last frame', line: idx.before(fend.frame) });
  for (const c of eventsOf(run, 'chime')) moments.push({ at: `chime ${c.n}`, line: idx.at(c.frame) });
  if (!fend) return [entry(`${P}/visible`, FAIL, { values: { why: 'no framing-end event' } })];
  const low = [];
  let checked = 0;
  for (const m of moments) {
    if (!m.line) {
      low.push({ at: m.at, what: 'no state read at that frame' });
      continue;
    }
    const s = m.line.s;
    const perched = (s.gearlings ?? []).filter((g) => g.state === 'perched');
    const onPerch = new Map(perched.map((g) => [g.perch, g.id]));
    const things = [
      ...ctx.kit.ids.perches.map((p) => ({ name: p, pts: samplePoints(scene, s, { perch: p }), exclude: [p, onPerch.get(p)].filter(Boolean) })),
      ...perched.map((g) => ({ name: g.id, pts: samplePoints(scene, s, { gearling: g.id }), exclude: [g.id] })),
      { name: 'tally', pts: samplePoints(scene, s, 'tally'), exclude: scene.tallyOwner ? [scene.tallyOwner] : [] },
    ];
    for (const t of things) {
      checked += 1;
      const share = seenShare(visible(scene, s, t.pts, { exclude: t.exclude }));
      if (share < seen) low.push({ at: m.at, frame: s.frame, what: t.name, seen: round(share, 4) });
    }
  }
  return [entry(`${P}/visible`, low.length ? FAIL : PASS, { values: { moments: moments.length, things_checked: checked, below: low.slice(0, 50) }, threshold: { seen_share_at_least: seen } })];
}

export function checkStill(run, ctx) {
  const mm = gapNumber(ctx, 'g1_still_mm');
  const deg = gapNumber(ctx, 'g1_still_deg');
  const bellId = (ctx.kit.ids?.sounds ?? Object.keys(ctx.kit.sound_ms ?? {})).find((s) => /^bell\./.test(s));
  const bellMs = bellId ? ctx.kit.sound_ms?.[bellId] : undefined;
  if (typeof bellMs !== 'number') return [entry(`${P}/still`, LEAD, { missing: 'kit data has no length for the low bell of ten (sound_ms)' })];
  if (!run.states?.length) return [entry(`${P}/still`, LEAD, { missing: 'no state stream in this run' })];
  const chime1 = eventsOf(run, 'chime').find((c) => c.n === 1);
  const bell = eventsOf(run, 'bell')[0];
  if (!chime1 || !bell) return [entry(`${P}/still`, FAIL, { values: { why: 'no chime 1 or no bell' } })];
  const untilMs = bell.time_ms + bellMs;
  const idx = stateIndexByFrame(run);
  const startLine = idx.at(chime1.frame);
  if (!startLine) return [entry(`${P}/still`, LEAD, { missing: 'no state read at chime 1' })];
  const perchedIds = new Set((startLine.s.gearlings ?? []).filter((g) => g.state === 'perched').map((g) => g.id));
  const ref = new Map((startLine.s.bodies ?? []).filter((b) => perchedIds.has(b.id)).map((b) => [b.id, b]));
  let worstM = 0;
  let worstDeg = 0;
  let worstAt = null;
  let lastT = null;
  for (let i = idx.indexAt(chime1.frame); i < run.states.length; i++) {
    const s = run.states[i].s;
    if (typeof s.time_ms === 'number' && s.time_ms > untilMs) break;
    lastT = s.time_ms;
    for (const b of s.bodies ?? []) {
      const r = ref.get(b.id);
      if (!r) continue;
      const dm = Math.hypot(b.position[0] - r.position[0], b.position[1] - r.position[1], b.position[2] - r.position[2]);
      const dd = facingDiff(b.facing ?? 0, r.facing ?? 0);
      if (dm > worstM || dd > worstDeg) worstAt = { frame: s.frame, body: b.id };
      worstM = Math.max(worstM, dm);
      worstDeg = Math.max(worstDeg, dd);
    }
  }
  const coversEnd = typeof lastT === 'number' && run.states[run.states.length - 1].s.time_ms >= untilMs;
  const okStill = worstM * 1000 <= mm && worstDeg <= deg;
  return [
    entry(`${P}/still`, !okStill ? FAIL : coversEnd ? PASS : LEAD, {
      values: { bodies: ref.size, moved_mm: round(worstM * 1000, 4), turned_deg: round(worstDeg, 4), worst: worstAt },
      threshold: { mm, deg, from: 'chime 1', until: `the bell plus ${bellMs} ms` },
      detail: okStill && !coversEnd ? { why: 'the state stream ends before the bell has rung out' } : null,
    }),
  ];
}

export function gate(runs, ctx) {
  const seqs = g1Sequences(ctx.kit);
  const checks = [];
  const wanted = [...seqs.orders.map((s) => [s, 'top']), ...seqs.pairs.map((s) => [s, 'top']), ...(seqs.lowest ? [[seqs.lowest, 'lowest']] : [])];
  for (const [sequence, tier] of wanted) {
    const got = need(runs, { sequence, tier }, `${sequence} at the ${tier} tier`, `${P}/runs`);
    if (got.missing) {
      checks.push(got.missing);
      continue;
    }
    for (const r of got.runs) {
      for (const [cid, c] of Object.entries(r.metrics?.checks ?? {})) if (cid.startsWith(`${P}/`)) checks.push({ id: cid, run: r.id, ...c });
    }
  }
  return summarize(checks);
}
