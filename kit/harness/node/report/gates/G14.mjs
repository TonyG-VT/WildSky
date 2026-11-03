// G14-movement (kit/m1-roost.yaml gates.list[G14-movement]; kit/harness/DESIGN.md §9.3, §5.6, gap 58). Runs:
// g14-sweep and g14-spots-* in Chrome; the every-frame checks read every check run that records state() every
// frame, in any browser. The solids, spots and verbs come from kit/routes/g14.json (kit data route_files.g14),
// the shapes from the scene (§9.2). A run that ended bot-stuck is a route fault when every other build's run of
// the same sequence stuck at the same point within route_fault_m: it is set aside for every clause, and the
// lead mends the path. That needs the other builds' runs (m1 report --peers DIR…).

import { depthIn, groundTop, objectForSolid, segmentDepth } from '../../vis/visible.mjs';
import { everyFrame } from '../inputs.mjs';
import { routeFile } from '../kit.mjs';
import { FAIL, LEAD, PASS, botStuck, check, climbMantleFrames, endProblem, fallFrames, groundDist, guard, isNewRoost, judged, kn, missingEvidence } from '../run-tools.mjs';
import { pick, slotKey } from '../select.mjs';

export const number = 14;
export const states = true;
export const wants = (r) => r.job === 'check';

const DEVICES = ['keys', 'pad', 'touch'];
const BOT_REACH_M = 0.6;
const key = (x) => `${x.load}:${x.s.frame}`;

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

/** The every-frame checks on one run: feet in solids, lines through solids, feet under the ground. */
function everyFrameChecks(run, ctx, solids) {
  const contact = kn(ctx, 'contact_mm') / 1000;
  const skip = climbMantleFrames(run);
  const falls = fallFrames(run);
  const losses = lossWindows(run);
  const inLoss = (x) => losses.some((w) => w.load === x.load && typeof x.n === 'number' && x.n >= w.from && x.n <= w.to);
  const roosts = new Map();
  for (const e of run.events) if (isNewRoost(e) && typeof e.frame === 'number') (roosts.get(e.load) ?? roosts.set(e.load, []).get(e.load)).push(e.frame);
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
  for (const x of run.state) {
    const p = x.s.player?.position;
    if (!Array.isArray(p) || p.length !== 3) {
      prev = null;
      continue;
    }
    const k = key(x);
    const skipped = skip.has(k);
    if (!skipped) {
      frames++;
      for (const { solid, object } of solids) {
        const d = depthIn(object, p);
        if (d > worstFeet) worstFeet = d;
        if (d > contact) note(feetFails, 'feet', `frame ${x.s.frame}${x.load > 1 ? ` (load ${x.load})` : ''}: the feet are ${(d * 1000).toFixed(1)} mm inside ${solid.id}`);
      }
    }
    if (!falls.has(k) && ctx.scene.ground) {
      const top = groundTop(ctx.scene, p[0], p[2]);
      if (top !== null && top - p[1] > worstGround) worstGround = top - p[1];
      if (top !== null && top - p[1] > contact) note(groundFails, 'ground', `frame ${x.s.frame}${x.load > 1 ? ` (load ${x.load})` : ''}: the feet are ${((top - p[1]) * 1000).toFixed(1)} mm under the ground's top`);
    }
    if (prev && prev.load === x.load) {
      const pk = key(prev);
      const both = (set) => set.has(pk) && set.has(k);
      const newRoost = (roosts.get(x.load) ?? []).some((f) => f >= prev.s.frame && f <= x.s.frame);
      if (!both(skip) && !both(falls) && !(inLoss(prev) && inLoss(x)) && !newRoost) {
        lines++;
        for (const { solid, object } of solids) {
          const d = segmentDepth(object, prev.s.player.position, p);
          if (d > worstLine) worstLine = d;
          if (d > contact) note(lineFails, 'line', `frames ${prev.s.frame} to ${x.s.frame}${x.load > 1 ? ` (load ${x.load})` : ''}: the feet's path passes ${(d * 1000).toFixed(1)} mm inside ${solid.id}`);
        }
      }
    }
    prev = x;
  }
  const mm = (v) => Math.round(v * 10000) / 10;
  const thr = { contact_mm: kn(ctx, 'contact_mm') };
  return [
    judged('feet in solids', run, feetFails, { frames, frames_left_out: skip.size, deepest_mm: mm(worstFeet), over: count.feet }, thr),
    judged('feet through solids', run, lineFails, { lines, deepest_mm: mm(worstLine), over: count.line }, thr),
    ctx.scene.ground ? judged('feet under the ground', run, groundFails, { deepest_mm: mm(worstGround), over: count.ground }, thr) : check('feet under the ground', run, LEAD, {}, thr, 'the scene has no haven-ground.collision'),
  ];
}

/** The passes the probe makes for a spot with a device (DESIGN §5.7 g14-spots-*): walk and run, walk alone by touch, or one pass for the other verbs. */
export function passesFor(spot, device) {
  const verbs = spot.verbs?.[device] ?? [];
  if (!verbs.length) return [];
  const ground = verbs.filter((v) => v === 'walk' || v === 'run');
  return ground.length ? (device === 'touch' ? ['walk'] : ground) : ['verbs'];
}

function spotsCheck(run, ctx, g14, device) {
  // the probe counts a spot reached, and a walk back arrived, within 0.6 m (§5.6; its BOT_REACH_M), not the camera's
  // reach_m (Changes during build, Integration item 11)
  const reach = BOT_REACH_M;
  const fails = [];
  const notes = [];
  // A bot-stuck end is judged once, by judge()'s bot-stuck check: a route fault set aside (--peers), the lead's
  // without the other builds' runs, or a fail. The spots it left untried wait on that check here rather than
  // failing G14 on their own (§5.6; Changes during build, Integration item 7).
  const stuck = botStuck(run) !== null;
  const untried = [];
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
  for (const spot of g14.spots ?? []) {
    for (const pass of passesFor(spot, device)) {
      const i = got.findIndex((g) => g.spot === spot.id && g.pass === pass);
      const g = got[i];
      if (!g) {
        if (stuck) untried.push(`${spot.id} (${pass})`);
        else fails.push(`${spot.id} (${pass}): never tried`);
        continue;
      }
      if (!g.reached) fails.push(`${spot.id} (${pass}): the bot didn't come within ${reach} m of it`);
      if (!g.back_arrived) fails.push(`${spot.id} (${pass}): the walk back didn't come within ${reach} m of anchor.player_start`);
      const st = pieceOf(i);
      if (!st) {
        notes.push(`${spot.id} (${pass}): the run's setups don't split it into its passes, so its verbs weren't read from state()`);
        continue;
      }
      const verbs = spot.verbs[device];
      if (verbs.includes('climb') || verbs.includes('climb-down')) {
        const need = (verbs.includes('climb') ? 1 : 0) + (verbs.includes('climb-down') ? 1 : 0);
        const n = climbs(st);
        if (n < need) fails.push(`${spot.id} (${pass}): state() shows ${n} climb(s), not ${need} (${verbs.filter((v) => v.startsWith('climb')).join(' and ')})`);
      }
      if (pass === 'walk' || pass === 'run') speeds.set(`${spot.id}|${pass}`, speedOf(st));
      for (const v of verbs) if (v === 'push' || v === 'auto-mantle') notes.push(`${spot.id}: ${v} isn't read from state() (the barrel's position and a mantle aren't in it); reaching the spot is the evidence`);
    }
  }
  for (const spot of g14.spots ?? []) {
    const w = speeds.get(`${spot.id}|walk`);
    const r = speeds.get(`${spot.id}|run`);
    if (typeof w === 'number' && typeof r === 'number' && !(r > w)) fails.push(`${spot.id}: running (top speed ${r.toFixed(2)} m/s) was no faster than walking (${w.toFixed(2)} m/s)`);
  }
  const extra = got.filter((g) => !(g14.spots ?? []).some((s) => s.id === g.spot));
  if (extra.length) notes.push(`the run tried spots g14.json doesn't list: ${extra.map((g) => g.spot).join(', ')}`);
  const result = fails.length ? FAIL : untried.length ? LEAD : PASS;
  const why = fails.length ? fails.slice(0, 12) : untried.length ? `the run ended bot-stuck before ${untried.slice(0, 8).join(', ')}${untried.length > 8 ? ' …' : ''}: its bot-stuck check decides them` : null;
  return check('spots', run, result, { tried: got.length, failures: fails.length, untried: untried.length, notes: notes.slice(0, 8) }, { reach_m: reach }, why);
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
  const stills = run.captureFrames.filter((f) => f.still?.file).map((f) => f.still.file);
  return judged('sweep walks', run, fails, { walks: got.length, stills: stills.length });
}

export async function perRun(run, ctx) {
  const out = { checks: [], stuck: botStuck(run) };
  const g14 = routeFile(ctx.kit, 'g14');
  if (everyFrame(run)) {
    out.checks.push(
      ...guard('every frame', run, () => {
        if (!ctx.scene) return check('every frame', run, LEAD, {}, null, `the harness can't work out contact: ${(ctx.sceneWhy ?? ['no scene']).join('; ')}`);
        if (!g14) return check('every frame', run, LEAD, {}, null, "kit data names no readable kit/routes/g14.json, which lists G14's solids");
        const solids = (g14.solids ?? []).map((solid) => ({ solid, object: objectForSolid(ctx.scene, solid) }));
        const missing = solids.filter((s) => !s.object).map((s) => s.solid.id);
        const res = everyFrameChecks(run, ctx, solids.filter((s) => s.object));
        if (missing.length) res.push(check('solids in the scene', run, LEAD, { missing }, null, `the scene has no collision shape for ${missing.join(', ')}`));
        return res;
      }),
    );
  }
  const m = /^g14-spots-(keys|pad|touch)$/.exec(run.sequence ?? '');
  if (m) out.checks.push(...guard('spots', run, () => (g14 ? spotsCheck(run, ctx, g14, m[1]) : check('spots', run, LEAD, {}, null, 'no kit/routes/g14.json to read the spots from'))));
  if (run.sequence === 'g14-sweep') out.checks.push(...guard('sweep walks', run, () => (g14 ? sweepCheck(run, g14) : check('sweep walks', run, LEAD, {}, null, 'no kit/routes/g14.json to read the solids from'))));
  return out;
}

/**
 * Whether a bot-stuck run is a route fault: every other build's latest run in the same slot stuck at the same
 * point within route_fault_m (§5.6). Gives { fault: true | false | null, why } (null: the other builds' runs aren't known).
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

export function judge(ctx, per) {
  const checks = [];
  const g14 = routeFile(ctx.kit, 'g14');
  const setAside = new Set();
  for (const r of ctx.chosen.filter((x) => x.job === 'check')) {
    const stuck = per.get(r.id)?.stuck;
    if (!stuck) continue;
    const f = guard(`${r.sequence}: bot-stuck`, r, () => {
      const rf = routeFault(r, stuck, ctx);
      if (rf.fault === true) {
        setAside.add(r.id);
        return check(`${r.sequence} ${r.browser}: route fault`, r, LEAD, { position: stuck.position, point: stuck.point }, null, `${rf.why}: set aside in every build; the lead mends the path's points in kit/routes/, records it, and runs ${r.sequence} again for every build`);
      }
      if (rf.fault === null) return check(`${r.sequence} ${r.browser}: bot-stuck`, r, LEAD, { position: stuck.position, point: stuck.point }, null, `the run ended bot-stuck at ${JSON.stringify(stuck.position)}; ${rf.why}`);
      return check(`${r.sequence} ${r.browser}: bot-stuck`, r, FAIL, { position: stuck.position, point: stuck.point }, null, `the run ended bot-stuck at ${JSON.stringify(stuck.position)}, and it isn't a route fault (${rf.why})`);
    });
    checks.push(...f);
  }
  for (const r of ctx.chosen.filter((x) => x.job === 'check')) {
    if (setAside.has(r.id)) continue;
    for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.sequence} ${r.browser}${r.tier && r.tier !== 'top' ? ` ${r.tier}` : ''}: ${c.id}` });
  }
  const sweep = pick(ctx.chosen, { job: 'check', sequence: 'g14-sweep', browser: 'chrome' });
  if (!sweep.length) checks.push(missingEvidence('g14-sweep', 'no g14-sweep run in Chrome (m1 run check --sequence g14-sweep)'));
  for (const d of DEVICES) {
    if (g14 && !(g14.spots ?? []).some((s) => passesFor(s, d).length)) continue;
    if (!pick(ctx.chosen, { job: 'check', sequence: `g14-spots-${d}`, browser: 'chrome' }).length) checks.push(missingEvidence(`g14-spots-${d}`, `no g14-spots-${d} run in Chrome (m1 run check --sequence g14-spots-${d})`));
  }
  const everyRuns = ctx.chosen.filter((r) => r.job === 'check');
  if (!everyRuns.length) checks.push(missingEvidence('every frame', 'no check runs that record state() every frame'));
  const review = ctx.gateReview ? ctx.gateReview('G14') : null;
  checks.push(review ? { id: 'visual review', run: null, threshold: null, ...review } : missingEvidence('visual review', "G14's visual review: no verdicts recorded yet (m1 letters --pack gate --gate G14, then m1 verdict --gate G14 --line N for each session)"));
  return { checks };
}
