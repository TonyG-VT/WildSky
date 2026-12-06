// The movement measure (kit/m1-scoring.yaml feel.measures.list[G14-movement]; kit/harness/DESIGN.md §9.5, §5.6, gaps
// 58 and 70). Scored inside the feel score, never a gate (the lead's ruling M5): it never needs the lead, and each
// failure fails the checklist item its feeds name (feeds on each failing check; report.mjs writes them into the
// checklist as `fed`). Its key is the sheet's own id (modules.mjs, by the id's number).
//
//   - The sweep and the every-frame tests (measured[0]): over g14-sweep and every check run that records state()
//     every frame, the feet never more than contact_mm inside a solid kit/routes/g14.json lists, in a frame or on
//     the straight line between two frames; no line across a setup or reset (a new roost), a page load, a device
//     loss or a fall, and neither test over a climb or a mantle. Fails K05.
//   - The spots (measured[1]): g14-spots-keys, -pad and -touch, each spot reached with each verb it needs and walked
//     back from (the probe counts both within 0.6 m, §5.6). A spot not reached, or a walk back that doesn't arrive,
//     fails the item of the verbs that way uses.
//   - Nothing traps the player (measured[2]): every walk back arrives (the spots); no check run ends bot-stuck; the
//     feet never more than contact_mm under haven-ground's top outside falls. Fails K05. A bot-stuck at the same
//     point (within route_fault_m) of the same sequence in every build is a route fault (m1 report --peers): the run
//     is set aside for every clause and fails nothing, and the lead mends the path (reruns.json route_faults).
//   - The movement numbers (measured[3]): run and walk speeds, jump height, the auto-mantled ledges, the steps
//     stepped up, the steepest slope walked and the highest drop landed on its feet from, each against its range in
//     player.movement (spec.mjs movementRanges; how each is read: gap 70). Only the speeds fail anything: K05
//     ("outside a range costs a build only what K05's own speeds part costs").
//
// A failure of the harness's own (no scene, no g14.json, a run that isn't there) fails the measure without failing
// an item: such a part "never decides" an item (feel.checklist.how).

import { SEQUENCES } from '../../driver/sequences.mjs';
import { depthIn, groundTop, objectForSolid, segmentDepth, surfaceBelow } from '../../vis/visible.mjs';
import { everyFrame } from '../inputs.mjs';
import { routeFile } from '../kit.mjs';
import { FAIL, LEAD, PASS, botStuck, check, climbMantleFrames, endProblem, fallFrames, gn, groundDist, guard, isNewRoost, isV3, judged, kn, missingEvidence, noLead } from '../run-tools.mjs';
import { pick, slotKey } from '../select.mjs';
import { itemOf, measuresOf, movementRanges, SpecError } from '../spec.mjs';

export const measureNumber = 14;
export const feedsItem = true;
export const states = true;
export const wants = (r) => r.job === 'check';

const DEVICES = ['keys', 'pad', 'touch'];
const BOT_REACH_M = 0.6; // the probe's BOT_REACH_M (§5.6)
const key = (x) => `${x.load}:${x.s.frame}`;

// feel.measures.list[G14-movement].feeds, as this measure reads it: the words it must still find there, and the
// item (short id) each kind of failure fails. A verb's item may depend on the input (walking by touch is K04's).
const FEED_WORDS = ['fails K05-walk-and-run', 'K05 for walking and running', 'K04 for walking by touch', 'K02 for climbing and climbing down', 'K01 for auto-mantling', 'K03 for pushing', 'fails K05'];
const VERB_ITEM = { walk: (d) => (d === 'touch' ? 'K04' : 'K05'), run: () => 'K05', climb: () => 'K02', 'climb-down': () => 'K02', 'auto-mantle': () => 'K01', push: () => 'K03' };
const MOVE_ITEM = 'K05';

/**
 * The item ids this measure feeds, by short id, from the sheet: the measure numbered measureNumber in
 * feel.measures.list, whose feeds must still say FEED_WORDS, and each item's id from feel.checklist.items.
 */
export function feedItems(scoring) {
  const m = measuresOf(scoring).find((x) => x.number === measureNumber);
  if (!m) throw new SpecError('feel.measures.list', `has no measure numbered ${measureNumber} (G${measureNumber}-…), which report/checks/movement.mjs is`);
  const words = String(m.raw?.feeds ?? '').replace(/\s+/g, ' ');
  const missing = FEED_WORDS.filter((w) => !words.includes(w));
  if (missing.length) throw new SpecError(`feel.measures.list[${m.id}].feeds`, `no longer says ${missing.map((w) => `"${w}"`).join(', ')}: report/checks/movement.mjs reads its feeds from those words`);
  const out = {};
  for (const short of ['K01', 'K02', 'K03', 'K04', 'K05']) {
    const it = itemOf(scoring, short);
    if (!it) throw new SpecError('feel.checklist.items', `has no ${short}, which feel.measures.list[${m.id}].feeds names`);
    out[short] = it.id;
  }
  return out;
}

/** The item a verb's failure fails with an input (VERB_ITEM), as a short id. */
const verbItem = (verb, device) => VERB_ITEM[verb]?.(device) ?? MOVE_ITEM;

/**
 * The verbs one of the probe's passes at a spot uses on the way there and on the way back: a walk or a run pass its
 * own verb both ways; the one pass of a spot's other verbs ('verbs') all of them but climbing down on the way there,
 * and climbing down, where the spot has it, on the way back (spots_and_solids: "climbing the trellis and
 * auto-mantling for the roof's walkable part, and climbing down for the way back").
 */
export function passVerbs(spot, device, pass) {
  if (pass === 'walk' || pass === 'run') return { there: [pass], back: [pass] };
  const verbs = spot.verbs?.[device] ?? [];
  const there = verbs.filter((v) => v !== 'climb-down');
  return { there, back: verbs.includes('climb-down') ? ['climb-down'] : there };
}

/** The passes the probe makes for a spot with a device (DESIGN §5.7 g14-spots-*): walk and run, walk alone by touch, or one pass for the other verbs. */
export function passesFor(spot, device) {
  const verbs = spot.verbs?.[device] ?? [];
  if (!verbs.length) return [];
  const ground = verbs.filter((v) => v === 'walk' || v === 'run');
  return ground.length ? (device === 'touch' ? ['walk'] : ground) : ['verbs'];
}

/**
 * A check record whose failures feed items: fed { short id: [why…] } becomes feeds (the item short ids it fails)
 * and values.fed. A pass feeds nothing.
 */
function feeding(c, fed) {
  const items = Object.keys(fed).filter((k) => fed[k].length);
  return { ...c, feeds: c.result === FAIL ? items : [], values: { ...c.values, ...(c.result === FAIL && items.length ? { fed: Object.fromEntries(items.map((k) => [k, fed[k].slice(0, 8)])) } : {}) } };
}

/** The device-loss windows of a run (§5.7), as { load, from, to } over the probe's drawn counts (n). */
function lossWindows(run) {
  const out = [];
  const lost = run.loss.filter((l) => l.edge === 'lost');
  for (const l of lost) {
    const live = run.loss.find((x) => x.edge === 'live' && (x.load > l.load || (x.load === l.load && x.n >= l.n)));
    if (!live) out.push({ load: l.load, from: l.n, to: Infinity });
    else if (live.load === l.load) out.push({ load: l.load, from: l.n, to: live.n });
    else {
      out.push({ load: l.load, from: l.n, to: Infinity });
      out.push({ load: live.load, from: -Infinity, to: live.n });
    }
  }
  return out;
}

/** What breaks a run's frames apart for lines and stretches: device losses, new roosts and falls. */
function breaks(run) {
  const losses = lossWindows(run);
  const inLoss = (x) => losses.some((w) => w.load === x.load && typeof x.n === 'number' && x.n >= w.from && x.n <= w.to);
  const roosts = new Map();
  for (const e of run.events) if (isNewRoost(e) && typeof e.frame === 'number') (roosts.get(e.load) ?? roosts.set(e.load, []).get(e.load)).push(e.frame);
  const newRoost = (a, b) => (roosts.get(b.load) ?? []).some((f) => f >= a.s.frame && f <= b.s.frame);
  return { inLoss, newRoost, falls: fallFrames(run) };
}

/** The every-frame tests on one run: feet in listed solids, lines through them, feet under the ground. Each fails K05. */
function everyFrameChecks(run, ctx, solids) {
  const contact = kn(ctx, 'contact_mm') / 1000;
  const skip = climbMantleFrames(run);
  const { inLoss, newRoost, falls } = breaks(run);
  const feetFails = [];
  const lineFails = [];
  const groundFails = [];
  const count = { feet: 0, line: 0, ground: 0 };
  const note = (arr, kind, msg) => {
    count[kind]++;
    if (arr.length < 12) arr.push(msg);
  };
  let worstFeet = 0;
  let worstLine = 0;
  let worstGround = 0;
  let frames = 0;
  let lines = 0;
  let prev = null;
  const loadTag = (x) => (x.load > 1 ? ` (load ${x.load})` : '');
  for (const x of run.state) {
    const p = x.s.player?.position;
    if (!isV3(p)) {
      prev = null;
      continue;
    }
    const k = key(x);
    if (!skip.has(k)) {
      frames++;
      for (const { solid, object } of solids) {
        const d = depthIn(object, p);
        if (d > worstFeet) worstFeet = d;
        if (d > contact) note(feetFails, 'feet', `frame ${x.s.frame}${loadTag(x)}: the feet are ${(d * 1000).toFixed(1)} mm inside ${solid.id}`);
      }
    }
    if (!falls.has(k) && ctx.scene.ground) {
      const top = groundTop(ctx.scene, p[0], p[2]);
      if (top !== null && top - p[1] > worstGround) worstGround = top - p[1];
      if (top !== null && top - p[1] > contact) note(groundFails, 'ground', `frame ${x.s.frame}${loadTag(x)}: the feet are ${((top - p[1]) * 1000).toFixed(1)} mm under the ground's top`);
    }
    if (prev && prev.load === x.load) {
      const pk = key(prev);
      const both = (set) => set.has(pk) && set.has(k);
      if (!both(skip) && !both(falls) && !(inLoss(prev) && inLoss(x)) && !newRoost(prev, x)) {
        lines++;
        for (const { solid, object } of solids) {
          const d = segmentDepth(object, prev.s.player.position, p);
          if (d > worstLine) worstLine = d;
          if (d > contact) note(lineFails, 'line', `frames ${prev.s.frame} to ${x.s.frame}${loadTag(x)}: the feet's path passes ${(d * 1000).toFixed(1)} mm inside ${solid.id}`);
        }
      }
    }
    prev = x;
  }
  const mm = (v) => Math.round(v * 10000) / 10;
  const thr = { contact_mm: kn(ctx, 'contact_mm') };
  const out = [
    feeding(judged('feet in solids', run, feetFails, { frames, frames_left_out: skip.size, deepest_mm: mm(worstFeet), over: count.feet }, thr), { [MOVE_ITEM]: feetFails }),
    feeding(judged('feet through solids', run, lineFails, { lines, deepest_mm: mm(worstLine), over: count.line }, thr), { [MOVE_ITEM]: lineFails }),
  ];
  out.push(ctx.scene.ground ? feeding(judged('feet under the ground', run, groundFails, { deepest_mm: mm(worstGround), over: count.ground }, thr), { [MOVE_ITEM]: groundFails }) : check('feet under the ground', run, FAIL, {}, thr, 'the scene has no haven-ground.collision'));
  return out;
}

/**
 * The spots of one g14-spots-* run (measured[1]): each spot the device has verbs for, in each of its passes, reached
 * and walked back from, with the climbs its verbs need showing in state(). A run that ended bot-stuck is judged by
 * its bot-stuck check (judge), which also fails the spot the bot was on (its plan, spots:<spot>:<pass>); the spots
 * it left untried aren't judged, since the probe writes the spots' results only when the sequence ends.
 */
function spotsCheck(run, g14, device) {
  const fed = {};
  const fails = [];
  const fail = (msg, items) => {
    fails.push(msg);
    for (const i of new Set(items)) (fed[i] ??= []).push(msg);
  };
  const notes = [];
  const stuck = botStuck(run);
  const p = endProblem(run);
  if (p && !stuck) fails.push(p);
  const got = Array.isArray(run.summary.spots) ? run.summary.spots : [];
  // the passes, one piece each: the last got.length new roosts of load 1 start them
  const starts = run.events.filter((e) => isNewRoost(e) && e.load === 1).map((e) => e.frame);
  const bounds = starts.slice(-got.length);
  const pieceOf = (i) => {
    if (bounds.length !== got.length) return null;
    const a = bounds[i];
    const b = i + 1 < bounds.length ? bounds[i + 1] : Infinity;
    return run.state.filter((x) => x.load === 1 && x.s.frame >= a && x.s.frame < b);
  };
  const speedOf = (st) => Math.max(0, ...st.map((x) => (Array.isArray(x.s.player?.velocity) ? Math.hypot(x.s.player.velocity[0], x.s.player.velocity[2]) : 0)));
  const climbs = (st) => {
    let n = 0;
    let was = false;
    for (const x of st) {
      const c = x.s.player?.climbing === true;
      if (c && !was) n++;
      was = c;
    }
    return n;
  };
  const speeds = new Map();
  let untried = 0;
  for (const spot of g14.spots ?? []) {
    for (const pass of passesFor(spot, device)) {
      const way = passVerbs(spot, device, pass);
      const i = got.findIndex((g) => g.spot === spot.id && g.pass === pass);
      const g = got[i];
      if (!g) {
        if (stuck) untried++;
        else fail(`${spot.id} (${pass}): never tried`, [...way.there, ...way.back].map((v) => verbItem(v, device)));
        continue;
      }
      if (!g.reached) fail(`${spot.id} (${pass}): the bot didn't come within ${BOT_REACH_M} m of it`, way.there.map((v) => verbItem(v, device)));
      if (!g.back_arrived) fail(`${spot.id} (${pass}): the walk back didn't come within ${BOT_REACH_M} m of anchor.player_start`, way.back.map((v) => verbItem(v, device)));
      const st = pieceOf(i);
      if (!st) {
        notes.push(`${spot.id} (${pass}): the run's setups don't split it into its passes, so its verbs weren't read from state()`);
        continue;
      }
      const verbs = spot.verbs[device];
      if (verbs.includes('climb') || verbs.includes('climb-down')) {
        const need = (verbs.includes('climb') ? 1 : 0) + (verbs.includes('climb-down') ? 1 : 0);
        const n = climbs(st);
        if (n < need) fail(`${spot.id} (${pass}): state() shows ${n} climb(s), not ${need} (${verbs.filter((v) => v.startsWith('climb')).join(' and ')})`, verbs.filter((v) => v.startsWith('climb')).map((v) => verbItem(v, device)));
      }
      if (pass === 'walk' || pass === 'run') speeds.set(`${spot.id}|${pass}`, speedOf(st));
      for (const v of verbs) if (v === 'push' || v === 'auto-mantle') notes.push(`${spot.id}: ${v} isn't read from state() (the barrel's position and a mantle aren't in it); reaching the spot is the evidence`);
    }
  }
  for (const spot of g14.spots ?? []) {
    const w = speeds.get(`${spot.id}|walk`);
    const r = speeds.get(`${spot.id}|run`);
    if (typeof w === 'number' && typeof r === 'number' && !(r > w)) fail(`${spot.id}: running (top speed ${r.toFixed(2)} m/s) was no faster than walking (${w.toFixed(2)} m/s)`, [MOVE_ITEM]);
  }
  const extra = got.filter((g) => !(g14.spots ?? []).some((s) => s.id === g.spot));
  if (extra.length) notes.push(`the run tried spots g14.json doesn't list: ${extra.map((g) => g.spot).join(', ')}`);
  if (stuck && untried) notes.push(`the run ended bot-stuck: ${untried} pass(es) after it weren't tried, and its bot-stuck check judges the spot it was on`);
  const c = check('spots', run, fails.length ? FAIL : PASS, { tried: got.length, failures: fails.length, untried, notes: notes.slice(0, 8) }, { reach_m: BOT_REACH_M }, fails.length ? fails.slice(0, 12) : null);
  // the spot a stuck bot was on (its plan, spots:<spot>:<pass>; its leg says whether on the way back), for judge
  let stuckSpot = null;
  const m = stuck ? /^spots:([^:]+):(.+)$/.exec(stuck.plan ?? '') : null;
  const spot = m ? (g14.spots ?? []).find((s) => s.id === m[1]) : null;
  if (spot) {
    const pass = m[2] === 'walk' || m[2] === 'run' ? m[2] : 'verbs';
    const way = passVerbs(spot, device, pass);
    const back = /^back\b/.test(stuck.leg ?? '') || stuck.leg === 'climb-down';
    const msg = back ? `${spot.id} (${pass}): the walk back didn't arrive (the bot stuck on it)` : `${spot.id} (${pass}): not reached (the bot stuck on the way)`;
    stuckSpot = { spot: spot.id, pass, back, msg, items: [...new Set((back ? way.back : way.there).map((v) => verbItem(v, device)))] };
  }
  return { check: feeding(c, fed), stuckSpot };
}

function sweepCheck(run, g14) {
  const fails = [];
  const p = endProblem(run);
  if (p) fails.push(p);
  const got = Array.isArray(run.summary.sweep) ? run.summary.sweep : [];
  for (const solid of g14.solids ?? []) {
    (solid.walks ?? []).forEach((_, i) => {
      const w = got.find((x) => x.solid === solid.id && x.walk === i + 1);
      if (!w) fails.push(`${solid.id} walk ${i + 1}: never walked`);
      else if (!['arrived', 'blocked', 'timed-out'].includes(w.settled)) fails.push(`${solid.id} walk ${i + 1}: puppet.walk settled as ${String(w.settled).slice(0, 60)}`);
    });
  }
  return feeding(judged('sweep walks', run, fails, { walks: got.length }), { [MOVE_ITEM]: fails });
}

// ---- the movement numbers (measured[3]; gap 70) ------------------------------------------------------------------

/** The kind of a move input: run, walk, none or other (the pad's stick by its length; the keys by Shift, detail.walk). */
function moveKind(row, g) {
  if (row.device === 'pad') {
    const s = row.detail?.stick;
    if (!Array.isArray(s) || s.length !== 2) return 'other';
    const m = Math.hypot(s[0], s[1]);
    if (m === 0) return 'none';
    if (m >= g.run_stick_min) return 'run';
    if (m <= g.walk_stick_max) return 'walk';
    return 'other';
  }
  if (row.device === 'keys') {
    const keys = row.detail?.keys;
    if (!Array.isArray(keys) || !keys.length) return 'none';
    return row.detail?.walk === true ? 'walk' : 'run';
  }
  return 'other';
}

const onFoot = (s) => s?.player?.grounded === true && s.player.climbing !== true && isV3(s.player.position);
const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * One run's movement samples: { run: [m/s], walk: [m/s], jumps: [m], mantles: [{ m, kind, frame }], steps: [{ m, from,
 * frame }], slope_deg, drops: [{ m, frame }] }. Speeds come only from runs the piece ran in real time (not stepped)
 * that the pad or the keys moved: each pair of consecutive frames on foot (grounded, not climbing) while the move
 * input has been run, or walk, for at least move_steady_ms, its distance across the ground over its time. The rest
 * from the stretches off foot between two frames on foot (no fall, loss or new roost in them): a climb that ends
 * higher than its last climbing frame by more than step_min_m is a mantle from a climb (its height above that
 * frame's feet); a stretch with a jump-start event (in it, or in the grounded stretch before it, but not in its
 * landing frame, which a buffered jump's is) is a jump (its top above the feet at the jump-start's frame); one
 * without ends higher (a mantle from the ground when more than the step-up range's top, else a step); and any
 * that lands lower than it left is a drop (from its top to the landing). Steps on foot and the steepest slope come from the scene: the
 * surface beneath the feet, sampled every surface_sample_m along each frame's path (a rise between neighbouring
 * samples of more than step_min_m is a step), and the slope of the triangle met beneath the feet (walls, from
 * wall_slope_deg, left out).
 */
function numbersOf(run, ctx) {
  const g = { run_stick_min: gn(ctx, 'run_stick_min'), walk_stick_max: gn(ctx, 'walk_stick_max'), steady: gn(ctx, 'move_steady_ms'), stepMin: gn(ctx, 'step_min_m'), sample: gn(ctx, 'surface_sample_m'), probe: gn(ctx, 'contact_feet_probe_m'), wall: gn(ctx, 'wall_slope_deg') };
  const stepMax = movementRanges(ctx.spec).step_up_m.max;
  const out = { run: [], walk: [], jumps: [], mantles: [], steps: [], slope_deg: null, drops: [] };
  const stepped = SEQUENCES.find((s) => s.id === run.sequence)?.stepped === true;
  const { inLoss, newRoost, falls } = breaks(run);
  const scene = ctx.scene;
  const ground = scene ? scene.objects.filter((o) => !o.leftOutView) : null;
  const support = (x, z, fromY) => surfaceBelow(scene, x, z, fromY, ground);
  for (const L of run.loads) {
    const st = run.state.filter((x) => x.load === L && x.s?.player);
    // the move input in effect at each frame, with the time its kind began: the probe logs each move (the pad's
    // stick, the keys held) at its page time t, the clock state().time_ms is on
    const moves = run.inputs.filter((i) => i.load === L && i.action === 'move' && (i.device === 'pad' || i.device === 'keys') && typeof i.t === 'number').sort((a, b) => a.t - b.t);
    let mi = 0;
    let kind = 'none';
    let since = -Infinity;
    const jumpFrames = run.events.filter((e) => e.load === L && e.type === 'jump-start' && typeof e.frame === 'number').map((e) => e.frame);
    const fallStarts = run.events.filter((e) => e.load === L && e.type === 'fall-start' && typeof e.frame === 'number').map((e) => e.frame);
    let footStart = null; // the first frame of the current grounded stretch
    let lastFoot = null; // the last line on foot
    let air = []; // the lines off foot since it
    for (let i = 0; i < st.length; i++) {
      const x = st[i];
      const s = x.s;
      while (mi < moves.length && typeof s.time_ms === 'number' && moves[mi].t <= s.time_ms) {
        const k = moveKind(moves[mi], g);
        if (k !== kind) {
          kind = k;
          since = moves[mi].t;
        }
        mi++;
      }
      const prev = i > 0 ? st[i - 1] : null;
      const here = onFoot(s);
      const broken = prev && (inLoss(prev) || inLoss(x) || newRoost(prev, x) || falls.has(key(x)));
      // speeds
      if (!stepped && here && prev && onFoot(prev.s) && s.frame === prev.s.frame + 1 && !broken && (kind === 'run' || kind === 'walk') && typeof s.time_ms === 'number' && typeof prev.s.time_ms === 'number' && prev.s.time_ms - since >= g.steady) {
        const dt = (s.time_ms - prev.s.time_ms) / 1000;
        if (dt > 0) out[kind].push(groundDist(prev.s.player.position, s.player.position) / dt);
      }
      // steps on foot and the slope beneath the feet, from the scene
      if (scene && here) {
        const p = s.player.position;
        const b = support(p[0], p[2], p[1] + g.probe);
        if (b && typeof b.slope_deg === 'number' && b.slope_deg < g.wall && (out.slope_deg === null || b.slope_deg > out.slope_deg)) out.slope_deg = b.slope_deg;
        if (prev && onFoot(prev.s) && !broken && s.frame === prev.s.frame + 1) {
          const a = prev.s.player.position;
          const d = groundDist(a, p);
          const n = Math.min(200, Math.max(1, Math.ceil(d / g.sample)));
          const top = Math.max(a[1], p[1]) + g.probe;
          let last = null;
          let rise = 0;
          for (let k = 0; k <= n; k++) {
            const u = k / n;
            const y = support(a[0] + (p[0] - a[0]) * u, a[2] + (p[2] - a[2]) * u, top)?.y ?? null;
            if (y !== null && last !== null && y - last > rise) rise = y - last;
            if (y !== null) last = y;
          }
          if (rise > g.stepMin) out.steps.push({ m: r3(rise), from: 'scene', frame: s.frame });
        }
      }
      // stretches off foot
      if (here) {
        if (lastFoot && air.length && !air.broken) {
          const a = lastFoot.s;
          const y0 = a.player.position[1];
          const y1 = s.player.position[1];
          const climbsIn = air.filter((z) => z.s.player.climbing === true);
          const from = footStart ?? a.frame;
          // a jump-start in the landing frame itself is the next jump's (a buffered press jumps on landing)
          const jumped = jumpFrames.find((f) => f >= from && f < s.frame);
          const fell = fallStarts.some((f) => f >= a.frame && f <= s.frame);
          const apex = Math.max(y0, y1, ...air.map((z) => z.s.player.position[1]));
          if (!fell) {
            if (climbsIn.length) {
              const c = climbsIn[climbsIn.length - 1].s.player.position[1];
              if (y1 - c > g.stepMin && y1 > y0 + stepMax) out.mantles.push({ m: r3(y1 - c), kind: 'from a climb', frame: s.frame });
            } else if (jumped !== undefined) {
              const at = st.find((z) => z.s.frame === jumped)?.s.player.position[1] ?? y0;
              out.jumps.push(r3(apex - at));
            } else if (y1 - y0 > stepMax) out.mantles.push({ m: r3(y1 - y0), kind: 'from the ground', frame: s.frame });
            else if (y1 - y0 > g.stepMin) out.steps.push({ m: r3(y1 - y0), from: 'feet', frame: s.frame });
            // a drop: landing lower than it left, by the height from its top to the landing
            if (!climbsIn.length && y0 - y1 > g.stepMin) out.drops.push({ m: r3(apex - y1), frame: s.frame });
          }
        }
        if (!prev || !onFoot(prev.s) || broken) footStart = s.frame;
        lastFoot = x;
        air = [];
      } else if (lastFoot) {
        if (broken || !isV3(s.player.position)) air.broken = true;
        air.push(x);
      }
    }
  }
  if (out.slope_deg !== null) out.slope_deg = Math.round(out.slope_deg * 10) / 10;
  out.run = out.run.map(r3);
  out.walk = out.walk.map(r3);
  return out;
}

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const within = (v, r) => (v === null ? null : (r.min === null || v >= r.min) && (r.max === null || v <= r.max));

/** The build's movement numbers from its runs' samples, each against its range (player.movement), and what fails K05. */
function movementNumbers(ctx, samples) {
  const ranges = movementRanges(ctx.spec);
  const shareMax = gn(ctx, 'walk_share_max');
  const all = (k) => samples.flatMap((x) => x[k]);
  const runs = all('run');
  const walks = all('walk');
  const runSpeed = median(runs);
  const walkSpeed = median(walks);
  const share = runSpeed && walkSpeed !== null ? walkSpeed / runSpeed : null;
  const jumps = all('jumps');
  const mantles = all('mantles');
  const steps = all('steps');
  const drops = all('drops');
  const slopes = samples.map((x) => x.slope_deg).filter((v) => typeof v === 'number');
  const maxOf = (xs) => (xs.length ? Math.max(...xs) : null);
  const n2 = (v) => (v === null ? null : Math.round(v * 100) / 100);
  const numbers = {
    run_speed_m_per_s: { value: n2(runSpeed), frames: runs.length, range: ranges.run_speed_m_per_s, within: within(runSpeed, ranges.run_speed_m_per_s) },
    walk_speed_m_per_s: { value: n2(walkSpeed), frames: walks.length, share_of_run: n2(share), range: { share_max: ranges.walk_share.max, about: ranges.walk_share.about, read_as_max: shareMax }, within: share === null ? null : share <= shareMax },
    jump_height_m: { value: n2(median(jumps)), jumps: jumps.length, lowest: n2(jumps.length ? Math.min(...jumps) : null), highest: n2(maxOf(jumps)), range: ranges.jump_height_m, within: within(median(jumps), ranges.jump_height_m) },
    auto_mantle_ledge_m: { ledges: mantles.slice(0, 20), lowest: n2(mantles.length ? Math.min(...mantles.map((m) => m.m)) : null), highest: n2(maxOf(mantles.map((m) => m.m))), range: ranges.auto_mantle_ledge_m, within: mantles.length ? mantles.every((m) => within(m.m, ranges.auto_mantle_ledge_m)) : null },
    step_up_m: { value: n2(maxOf(steps.map((s) => s.m))), steps: steps.length, range: ranges.step_up_m, within: within(maxOf(steps.map((s) => s.m)), ranges.step_up_m) },
    walkable_slope_deg: { value: maxOf(slopes), range: ranges.walkable_slope_deg, within: within(maxOf(slopes), ranges.walkable_slope_deg), ...(ctx.scene ? {} : { why: 'no scene, so the surface beneath the feet is unknown' }) },
    drop_m: { value: n2(maxOf(drops.map((d) => d.m))), drops: drops.length, range: ranges.drop_m, within: within(maxOf(drops.map((d) => d.m)), ranges.drop_m) },
  };
  if (!ctx.scene) numbers.step_up_m.note = 'without a scene, only the steps the feet rose across off foot';
  const fed = [];
  if (numbers.run_speed_m_per_s.within === false) fed.push(`the run speed is ${numbers.run_speed_m_per_s.value} m/s, outside ${ranges.run_speed_m_per_s.min} to ${ranges.run_speed_m_per_s.max} (player.movement.run_speed_m_per_s)`);
  if (numbers.walk_speed_m_per_s.within === false) fed.push(`the walk speed is ${numbers.walk_speed_m_per_s.value} m/s, ${numbers.walk_speed_m_per_s.share_of_run} of the run speed, not about half or less (player.movement.walk_speed; read as at most ${shareMax})`);
  const notMeasured = [];
  if (runSpeed === null) notMeasured.push('no steady run frames on foot in the runs the pad or the keys moved, so no run speed');
  if (walkSpeed === null) notMeasured.push('no steady walk frames on foot in the runs the pad or the keys moved, so no walk speed');
  return { numbers, fed, notMeasured };
}

// ---- the route-fault rule -------------------------------------------------------------------------------------------

/**
 * Whether a bot-stuck run is a route fault: every other build's latest run in the same slot stuck at the same point
 * within route_fault_m (§5.6). Gives { fault: true | false | null, why } (null: the other builds' runs aren't known).
 */
export function routeFault(run, stuck, ctx) {
  const peers = ctx.peers ?? null;
  if (!peers || !peers.length) return { fault: null, why: `whether it is a route fault needs every other build's ${run.sequence} run (m1 report --peers DIR…)` };
  const near = kn(ctx, 'route_fault_m');
  const slot = slotKey(run);
  const misses = [];
  for (const b of peers) {
    const r = b.runs.find((x) => slotKey(x) === slot);
    if (!r) return { fault: null, why: `build ${b.build} has no ${run.sequence} run to compare` };
    const s = r.stuck;
    if (!s) misses.push(`${b.build} didn't stick`);
    else if (!stuck.position || !s.position || groundDist(stuck.position, s.position) > near || (stuck.point !== null && s.point !== null && stuck.point !== s.point)) misses.push(`${b.build} stuck elsewhere`);
  }
  return misses.length ? { fault: false, why: misses.join('; ') } : { fault: true, why: `every build stuck at the same point of ${run.sequence}, within ${near} m` };
}

// ---- per run, and across the build's runs -------------------------------------------------------------------------

export async function perRun(run, ctx) {
  const out = { checks: [], stuck: botStuck(run), stuckSpot: null, numbers: null };
  const g14 = routeFile(ctx.kit, 'g14');
  if (everyFrame(run)) {
    out.checks.push(
      ...guard('every frame', run, () => {
        if (!ctx.scene) return check('every frame', run, FAIL, {}, null, `the harness can't work out contact: ${(ctx.sceneWhy ?? ['no scene']).join('; ')}`);
        if (!g14) return check('every frame', run, FAIL, {}, null, "kit data names no readable kit/routes/g14.json, which lists the measure's solids");
        const solids = (g14.solids ?? []).map((solid) => ({ solid, object: objectForSolid(ctx.scene, solid) }));
        const missing = solids.filter((s) => !s.object).map((s) => s.solid.id);
        const res = everyFrameChecks(run, ctx, solids.filter((s) => s.object));
        if (missing.length) res.push(check('solids in the scene', run, FAIL, { missing }, null, `the scene has no collision shape for ${missing.join(', ')}`));
        return res;
      }),
    );
    try {
      out.numbers = numbersOf(run, ctx);
    } catch (err) {
      out.checks.push(...guard('movement numbers', run, () => {
        throw err;
      }));
    }
  }
  const m = /^g14-spots-(keys|pad|touch)$/.exec(run.sequence ?? '');
  if (m) {
    out.checks.push(
      ...guard('spots', run, () => {
        if (!g14) return check('spots', run, FAIL, {}, null, 'no kit/routes/g14.json to read the spots from');
        const r = spotsCheck(run, g14, m[1]);
        out.stuckSpot = r.stuckSpot;
        return r.check;
      }),
    );
  }
  if (run.sequence === 'g14-sweep') out.checks.push(...guard('sweep walks', run, () => (g14 ? sweepCheck(run, g14) : check('sweep walks', run, FAIL, {}, null, 'no kit/routes/g14.json to read the solids from'))));
  out.checks = out.checks.map((c) => noLead(c, "the movement measure never needs the lead (kit/m1-scoring.yaml feel.measures.why: scored, not gated)"));
  return out;
}

const runTag = (r) => `${r.sequence} ${r.browser}${r.tier && r.tier !== 'top' ? ` ${r.tier}` : ''}`;

export function judge(ctx, per) {
  const checks = [];
  const lead = "the movement measure never needs the lead (kit/m1-scoring.yaml feel.measures.why: scored, not gated)";
  let items;
  try {
    items = feedItems(ctx.scoring);
  } catch (err) {
    if (!(err instanceof SpecError)) throw err;
    return { checks: [check('feeds', null, FAIL, {}, null, err.message)], values: { feeds_read: false } };
  }
  const g14 = routeFile(ctx.kit, 'g14');
  const runs = ctx.chosen.filter((x) => wants(x));
  const setAside = new Set();
  const routeFaults = [];
  const noPeers = [];
  for (const r of runs) {
    const res = per.get(r.id);
    const stuck = res?.stuck;
    if (!stuck) continue;
    const f = guard('bot-stuck', r, () => {
      const rf = routeFault(r, stuck, ctx);
      if (rf.fault === true) {
        setAside.add(r.id);
        routeFaults.push({ run: r.id, sequence: r.sequence, browser: r.browser, tier: r.tier, position: stuck.position, point: stuck.point, why: rf.why });
        return { ...check('route fault', r, PASS, { position: stuck.position, point: stuck.point, set_aside: true }, null, `${rf.why}: set aside in every build, for every clause; the lead mends the path's points in kit/routes/, records it, and runs ${r.sequence} again for every build`), feeds: [] };
      }
      if (rf.fault === null) noPeers.push(r.id);
      const why = [`the run ended bot-stuck at ${JSON.stringify(stuck.position)}${stuck.leg ? ` on ${stuck.leg}` : ''}, and it isn't a route fault (${rf.why})`];
      const fed = { [MOVE_ITEM]: [why[0]] };
      if (res.stuckSpot) {
        why.push(res.stuckSpot.msg);
        for (const i of res.stuckSpot.items) (fed[i] ??= []).push(res.stuckSpot.msg);
      }
      return feeding(check('bot-stuck', r, FAIL, { position: stuck.position, point: stuck.point, plan: stuck.plan, leg: stuck.leg }, null, why), fed);
    });
    checks.push(...f.map((c) => ({ ...noLead(c, lead), id: `${runTag(r)}: ${c.id}` })));
  }
  for (const r of runs) {
    if (setAside.has(r.id)) continue;
    for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${runTag(r)}: ${c.id}` });
  }
  const sweep = pick(ctx.chosen, { job: 'check', sequence: 'g14-sweep', browser: 'chrome' });
  if (!sweep.length) checks.push(noLead(missingEvidence('g14-sweep', 'no g14-sweep run in Chrome (m1 run check --sequence g14-sweep)'), lead));
  for (const d of DEVICES) {
    if (g14 && !(g14.spots ?? []).some((s) => passesFor(s, d).length)) continue;
    if (!pick(ctx.chosen, { job: 'check', sequence: `g14-spots-${d}`, browser: 'chrome' }).length) checks.push(noLead(missingEvidence(`g14-spots-${d}`, `no g14-spots-${d} run in Chrome (m1 run check --sequence g14-spots-${d})`), lead));
  }
  if (!runs.length) checks.push(noLead(missingEvidence('every frame', 'no check runs that record state() every frame'), lead));
  // the movement numbers, from every run that isn't set aside
  const samples = runs.filter((r) => !setAside.has(r.id)).map((r) => per.get(r.id)?.numbers).filter(Boolean);
  let numbers = null;
  checks.push(
    ...guard('movement numbers', null, () => {
      const m = movementNumbers(ctx, samples);
      numbers = m.numbers;
      if (m.fed.length) return feeding(check('movement numbers', null, FAIL, { numbers: m.numbers }, null, m.fed), { [MOVE_ITEM]: m.fed });
      if (m.notMeasured.length && m.numbers.run_speed_m_per_s.value === null) return { ...check('movement numbers', null, FAIL, { numbers: m.numbers }, null, m.notMeasured), feeds: [] };
      return { ...check('movement numbers', null, PASS, { numbers: m.numbers, ...(m.notMeasured.length ? { not_measured: m.notMeasured } : {}) }), feeds: [] };
    }).map((c) => noLead(c, lead)),
  );
  // what the measure fails, item by item, with the runs and checks that failed it (decision_record)
  const fed = {};
  const failedRuns = [];
  for (const c of checks) {
    if (c.result !== FAIL || !c.feeds?.length) continue;
    for (const s of c.feeds) {
      const id = items[s] ?? s;
      (fed[id] ??= []).push(...(c.values?.fed?.[s] ?? (Array.isArray(c.why) ? c.why : c.why ? [c.why] : [])).slice(0, 4).map((w) => `${c.id}: ${w}`));
    }
    failedRuns.push({ run: c.run, check: c.id, items: c.feeds.map((s) => items[s] ?? s) });
  }
  for (const c of checks) if (c.feeds) c.feeds = c.feeds.map((s) => items[s] ?? s);
  return {
    checks,
    values: { numbers, route_faults: routeFaults, judged_without_peers: noPeers, fed: Object.fromEntries(Object.entries(fed).map(([k, v]) => [k, v.slice(0, 12)])), failed_runs: failedRuns.slice(0, 50) },
    route_faults: routeFaults,
  };
}

export { LEAD };
