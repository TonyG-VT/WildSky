// G10-feel (kit/m1-roost.yaml gates.list[G10-feel]; kit/harness/DESIGN.md §9.3, §5.5, gaps 43 to 46). Runs:
// g10-response and g10-baseline in Chrome and WebKit; the R7, R8 and R9 check runs and the g1-* runs (the
// view); g10-falls; g10-jump. Each run is read on its own (perRun gives what judge needs); judge reads press
// k of g10-response against no-op k of g10-baseline in the same browser.

import { SEQUENCES } from '../../driver/sequences.mjs';
import { visible } from '../../vis/visible.mjs';
import { eventsOf, stateAt } from '../inputs.mjs';
import { FAIL, LEAD, PASS, check, dist3, endProblem, facingDiff, gn, guard, judged, kn, missingEvidence, runN } from '../run-tools.mjs';
import { pick } from '../select.mjs';

export const number = 10;
export const states = true;

const VIEW_SEQ = /^(R7-playthrough|R8-help|R9-busiest|g1-.+)$/;
export const wants = (r) => r.job === 'check' && (r.sequence === 'g10-response' || r.sequence === 'g10-baseline' || r.sequence === 'g10-falls' || r.sequence === 'g10-jump' || VIEW_SEQ.test(r.sequence ?? ''));

/** The state of a drawn frame by the probe's count (state line n), or, for a run without counts, by the build's frame. */
function drawnState(run, load, n, frame) {
  const byN = typeof n === 'number' ? run.byN.get(`${load}:${n}`)?.s : null;
  if (byN) return byN;
  return typeof frame === 'number' ? stateAt(run, load, frame) : null;
}

/** The latest state of a load drawn before a build frame. */
function stateBefore(run, load, frame) {
  let best = null;
  for (const x of run.state) if (x.load === load && typeof x.s.frame === 'number' && x.s.frame < frame && (!best || x.s.frame > best.frame)) best = x.s;
  return best;
}

// ---- the response (check[0]) -----------------------------------------------------------------------------------

/**
 * What one press (or no-op) shows from its frame N to frame N + g10_frames: { k, kind, moving, none, ok?, delta }
 * where delta holds the move, the turn, the rise, the upward speed, whether grounded turned false, and whether a
 * jump-start or ask-way event has the later frame.
 */
function pressDeltas(run, ctx) {
  const step = kn(ctx, 'g10_frames');
  const out = [];
  for (const i of run.inputs) {
    const d = i.detail;
    if (!d || typeof d !== 'object' || !d.g10 || typeof d.k !== 'number') continue;
    const N = typeof i.after_frame === 'number' ? i.after_frame : null;
    const a = drawnState(run, i.load, N, d.frame);
    const b = drawnState(run, i.load, N === null ? null : N + step, typeof d.frame === 'number' ? d.frame + step : null);
    const rec = { k: d.k, kind: d.g10, moving: d.moving === true, none: d.none === true, after_frame: N, frame: a?.frame ?? d.frame ?? null };
    if (!a?.player || !b?.player) {
      rec.missing = `no state for drawn frame ${N ?? d.frame} or the one after it`;
      out.push(rec);
      continue;
    }
    const f1 = b.frame;
    rec.next_frame = f1;
    rec.delta = {
      pos: dist3(a.player.position, b.player.position),
      turn: facingDiff(a.player.facing, b.player.facing),
      rise: b.player.position[1] - a.player.position[1],
      vy: Array.isArray(b.player.velocity) ? b.player.velocity[1] : 0,
      off: a.player.grounded === true && b.player.grounded === false,
      jump_start: run.events.some((e) => e.type === 'jump-start' && e.load === i.load && e.frame === f1),
      ask_way: run.events.some((e) => e.type === 'ask-way' && e.load === i.load && e.frame === f1),
    };
    out.push(rec);
  }
  return out.sort((x, y) => x.k - y.k);
}

/** Whether press p shows its response against no-op q (§9.3 G10): { ok, why, alike }. alike: the no-op shows the same signal. */
function responds(p, q, ctx) {
  const moveM = kn(ctx, 'g10_move_m');
  const turnDeg = kn(ctx, 'g10_turn_deg');
  const d = p.delta;
  const b = q.delta;
  if (p.kind === 'move') {
    const ok = d.pos - b.pos > moveM || d.turn - b.turn > turnDeg;
    return { ok, why: `moved ${(d.pos * 1000).toFixed(2)} mm and turned ${d.turn.toFixed(2)}° (the baseline ${(b.pos * 1000).toFixed(2)} mm, ${b.turn.toFixed(2)}°)`, alike: false };
  }
  if (p.kind === 'jump') {
    const up = d.vy > 0 || d.rise - b.rise > moveM;
    const ok = d.off || up || d.jump_start;
    const alike = b.off || b.vy > 0 || b.jump_start;
    return { ok, why: `grounded turned false: ${d.off}; moving up: ${up}; jump-start in frame ${p.next_frame}: ${d.jump_start}`, alike };
  }
  if (p.kind === 'call') return { ok: d.ask_way, why: `ask-way in frame ${p.next_frame}: ${d.ask_way}`, alike: b.ask_way };
  return { ok: false, why: `an unknown press ${String(p.kind).slice(0, 40)}`, alike: false };
}

function responseCheck(ctx, resp, base, rp, bp, browser) {
  const id = `${browser}: the response`;
  const fails = [];
  const lead = [];
  const want = 3 * runN(resp, ctx, 'g10_inputs');
  const presses = rp.presses.filter((p) => !p.none);
  const noops = new Map(bp.presses.filter((p) => p.none).map((p) => [p.k, p]));
  // judge has the runs' metadata only: perRun read each run's end line (endProblem)
  const pe = rp.endProblem === undefined ? 'the harness has no reading of this run' : rp.endProblem;
  if (pe) fails.push(`g10-response: ${pe}`);
  const be = bp.endProblem === undefined ? 'the harness has no reading of this run' : bp.endProblem;
  if (be) lead.push(`g10-baseline ended badly (${be}): it runs again`);
  if (presses.length !== want) fails.push(`${presses.length} presses were sent, not ${want} (3 × g10_inputs)`);
  let found = 0;
  for (const p of presses) {
    const q = noops.get(p.k);
    if (p.missing) {
      fails.push(`press ${p.k} (${p.kind}): ${p.missing}`);
      continue;
    }
    if (!q || q.missing) {
      lead.push(`press ${p.k}: the baseline has no no-op ${p.k} to read it against${q?.missing ? ` (${q.missing})` : ''}`);
      continue;
    }
    const r = responds(p, q, ctx);
    if (!r.ok) fails.push(`press ${p.k} (${p.kind}) after drawn frame ${p.after_frame}: nothing in the next drawn frame (${r.why})`);
    else found++;
    if (p.moving || q.moving) lead.push(`press ${p.k} (${p.kind}) went out with the player still moving (detail.moving, gap 43)`);
    if (r.alike) lead.push(`no-op ${p.k} (${p.kind}) shows the same signal with no input, so press ${p.k} can't be told from it`);
  }
  const values = { presses: presses.length, responded: found, wanted: want, baseline_run: base.id };
  if (fails.length) return check(id, resp, FAIL, { ...values, failures: fails.length }, { g10_frames: kn(ctx, 'g10_frames'), g10_move_m: kn(ctx, 'g10_move_m'), g10_turn_deg: kn(ctx, 'g10_turn_deg') }, fails.slice(0, 12));
  if (lead.length) return check(id, resp, LEAD, values, null, lead.slice(0, 12));
  return check(id, resp, PASS, values, { g10_frames: kn(ctx, 'g10_frames') });
}

// ---- the view (check[1]) ------------------------------------------------------------------------------------------

function viewOf(run, ctx) {
  if (!ctx.scene) return { lead: `the harness can't work out what the camera sees: ${(ctx.sceneWhy ?? ['no scene']).join('; ')}` };
  const share = kn(ctx, 'view_share');
  const frames = [];
  let unreadable = 0;
  let firstBad = null;
  for (const x of run.state) {
    const s = x.s;
    if (!Array.isArray(s.vis_points) || !s.vis_points.length || !s.camera) {
      unreadable++;
      if (firstBad === null) firstBad = s.frame ?? x.n;
      continue;
    }
    const v = visible(ctx.scene, s, s.vis_points, { exclude: ['player'] });
    frames.push([x.load, s.frame, Math.round((v.filter(Boolean).length / v.length) * 1000) / 1000]);
  }
  return { frames, unreadable, firstBad, ok: frames.filter((f) => f[2] >= share).length, zero: frames.filter((f) => f[2] === 0).slice(0, 5) };
}

function viewChecks(ctx, per, runs) {
  const checks = [];
  if (!runs.length) return [missingEvidence('the view', 'no R7, R8, R9 or g1-* check run, whose every frame G10 reads for the view')];
  const leads = [];
  let total = 0;
  let ok = 0;
  let zero = [];
  const fails = [];
  const all = [];
  for (const r of runs) {
    const v = per.get(r.id)?.view;
    if (!v) continue;
    if (v.lead) {
      leads.push(v.lead);
      continue;
    }
    if (v.unreadable) fails.push(`${r.sequence}: ${v.unreadable} frame(s) have no vis_points or camera, first frame ${v.firstBad}`);
    total += v.frames.length;
    ok += v.ok;
    zero = zero.concat(v.zero.map((z) => `${r.sequence} load ${z[0]} frame ${z[1]}`));
    for (const f of v.frames) all.push([r.id, ...f]);
  }
  if (leads.length) return [check('the view', null, LEAD, {}, null, [...new Set(leads)])];
  const needShare = kn(ctx, 'view_share');
  const needFrames = kn(ctx, 'view_frames');
  if (!total) fails.push('no frames to read');
  else if (ok / total < needFrames) fails.push(`${((ok / total) * 100).toFixed(2)}% of ${total} frames show at least ${needShare * 100}% of the player, not ${needFrames * 100}%`);
  if (zero.length) fails.push(`${zero.length >= 5 ? 'frames' : `${zero.length} frame(s)`} show none of the player: ${zero.slice(0, 5).join('; ')}`);
  const min = all.length ? Math.min(...all.map((f) => f[3])) : null;
  checks.push(judged('the view', null, fails, { frames: total, at_least_share: ok, share_of_frames: total ? Math.round((ok / total) * 100000) / 100000 : null, lowest_share: min, runs: runs.map((r) => r.id) }, { view_share: needShare, view_frames: needFrames }));
  // the sample frames for the lead's eyes, spread evenly over every frame read
  const n = gn(ctx, 'g10_view_samples');
  const samples = [];
  if (all.length) for (let i = 0; i < Math.min(n, all.length); i++) samples.push(all[Math.floor(((i + 0.5) * all.length) / Math.min(n, all.length))]);
  checks.push(
    check('the view: sample frames', null, LEAD, { samples: samples.map(([run, load, frame, share]) => ({ run, load, frame, share })) }, null, `the lead checks these ${samples.length} frames by eye (gates.list[G10-feel].check[1]); this stays needs-lead until the lead records them in the decision record`),
  );
  return checks;
}

// ---- falls (check[2]) and jumps (check[3]) -----------------------------------------------------------------------

function fallsCheck(run, ctx) {
  const fallMs = kn(ctx, 'fall_ms');
  const want = runN(run, ctx, 'g10_falls');
  const fails = [];
  const p = endProblem(run);
  if (p) fails.push(p);
  const falls = Array.isArray(run.summary.falls) ? run.summary.falls : [];
  if (falls.length !== want) fails.push(`${falls.length} falls in the run's summary, not ${want} (g10_falls)`);
  for (const f of falls) {
    if (f.walk_inland !== 'arrived') fails.push(`fall ${f.k} (edge point ${f.index}): the walk inland ended ${f.walk_inland}`);
    if (!f.fall_start) fails.push(`fall ${f.k} (edge point ${f.index}): no fall-start came`);
    if (!(typeof f.fall_return_s === 'number' && f.fall_return_s * 1000 <= fallMs)) fails.push(`fall ${f.k} (edge point ${f.index}): the return took ${f.fall_return_s ?? 'no'} s`);
  }
  const starts = eventsOf(run, 'fall-start');
  const returns = eventsOf(run, 'fall-return');
  const fol = (s) => (s.gearlings ?? []).filter((g) => g.state === 'following').map((g) => g.id).sort().join(',');
  const roost = (s) => JSON.stringify([(s.roost_core?.gearlings ?? []).map((g) => [g.id, g.state, g.perch ?? null]), s.tally?.marks ?? null, s.tally?.number ?? null]);
  starts.forEach((s, i) => {
    const r = returns.find((x) => x.load === s.load && x.frame >= s.frame);
    if (!r) return void fails.push(`the fall-start at frame ${s.frame} has no fall-return`);
    if (!(typeof r.seconds === 'number' && r.seconds * 1000 <= fallMs)) fails.push(`the fall-return at frame ${r.frame} says ${r.seconds} s`);
    const a = stateBefore(run, s.load, s.frame);
    const b = stateAt(run, r.load, r.frame);
    if (!a || !b) return void fails.push(`fall ${i + 1}: no state before frame ${s.frame} or at frame ${r.frame}`);
    if (fol(a) !== fol(b)) fails.push(`fall ${i + 1}: the followers went from ${fol(a) || 'none'} to ${fol(b) || 'none'}`);
    if (roost(a) !== roost(b)) fails.push(`fall ${i + 1}: the roost changed across the fall`);
  });
  if (starts.length !== falls.length) fails.push(`${starts.length} fall-start events and ${falls.length} falls in the summary`);
  return judged('falls', run, fails, { falls: falls.length, returns_s: returns.map((r) => r.seconds) }, { fall_ms: fallMs, falls: want });
}

function jumpsCheck(run, ctx) {
  const want = runN(run, ctx, 'g10_jumps');
  const held = gn(ctx, 'g10_jump_press_frames');
  const fails = [];
  const lead = [];
  const p = endProblem(run);
  if (p) fails.push(p);
  const jumps = Array.isArray(run.summary.jumps) ? run.summary.jumps : [];
  for (const kind of ['coyote', 'buffer']) {
    const n = jumps.filter((j) => j.kind === kind).length;
    if (n < want) lead.push(`${n} ${kind} jumps, not ${want} (g10_jumps): the probe makes one at each of bot.json's jumps.${kind} spots, and the lead picks the points (BOC-70)`);
  }
  const starts = eventsOf(run, 'jump-start');
  for (const j of jumps) {
    const x = typeof j.press_n === 'number' ? [...run.byN.values()].find((y) => y.n === j.press_n) : null;
    if (!x) {
      fails.push(`${j.kind} ${j.id}: ${j.left === false ? 'the player never left the ground' : j.dry_run === false ? 'the dry run found no landing' : `no state at the press (drawn frame ${j.press_n})`}`);
      continue;
    }
    const load = x.load;
    const f0 = x.s.frame;
    if (j.kind === 'coyote') {
      const ok = starts.some((e) => e.load === load && e.frame >= f0 && e.frame < f0 + held);
      if (!ok) fails.push(`coyote ${j.id}: no jump-start while the press was held (from frame ${f0})`);
    } else {
      const within = j.landing_after - j.press_at + 2;
      const e = starts.find((y) => y.load === load && y.frame >= f0 && y.frame <= f0 + within);
      if (!e) {
        fails.push(`buffer ${j.id}: no jump-start within ${within} frames of the press (frame ${f0})`);
        continue;
      }
      // it jumped on landing: never grounded two frames running between the press and the jump-start
      let grounded = 0;
      for (let f = f0; f < e.frame; f++) {
        grounded = stateAt(run, load, f)?.player?.grounded ? grounded + 1 : 0;
        if (grounded >= 2) {
          fails.push(`buffer ${j.id}: stood on the ground before it jumped`);
          break;
        }
      }
    }
  }
  if (!jumps.length) fails.push('no jumps in the run\'s summary');
  if (fails.length) return judged('jumps', run, fails, { jumps: jumps.length }, { per_way: want });
  if (lead.length) return check('jumps', run, LEAD, { jumps: jumps.length }, { per_way: want }, lead);
  return check('jumps', run, PASS, { jumps: jumps.length }, { per_way: want });
}

export async function perRun(run, ctx) {
  const out = { checks: [] };
  if (run.sequence === 'g10-response' || run.sequence === 'g10-baseline') {
    out.endProblem = endProblem(run);
    out.checks.push(
      ...guard('presses', run, () => {
        out.presses = pressDeltas(run, ctx);
        return [];
      }),
    );
    out.presses ??= [];
  } else if (run.sequence === 'g10-falls') out.checks.push(...guard('falls', run, () => fallsCheck(run, ctx)));
  else if (run.sequence === 'g10-jump') out.checks.push(...guard('jumps', run, () => jumpsCheck(run, ctx)));
  else {
    const r = guard('view', run, () => {
      out.view = viewOf(run, ctx);
      return [];
    });
    out.checks.push(...r);
  }
  return out;
}

export function judge(ctx, per) {
  const checks = [];
  const browsers = SEQUENCES.find((s) => s.id === 'g10-response')?.browsers ?? ['chrome', 'webkit'];
  for (const b of browsers) {
    const resp = pick(ctx.chosen, { job: 'check', sequence: 'g10-response', browser: b })[0];
    const base = pick(ctx.chosen, { job: 'check', sequence: 'g10-baseline', browser: b })[0];
    if (!resp || !base) {
      checks.push(missingEvidence(`${b}: the response`, `no ${!resp ? 'g10-response' : 'g10-baseline'} run in ${b} (m1 run check --sequence ${!resp ? 'g10-response' : 'g10-baseline'} --browser ${b})`));
      continue;
    }
    const rp = per.get(resp.id);
    const bp = per.get(base.id);
    for (const c of [...(rp?.checks ?? []), ...(bp?.checks ?? [])]) checks.push({ ...c, id: `${b}: ${c.id}` });
    checks.push(...guard(`${b}: the response`, resp, () => responseCheck(ctx, resp, base, rp ?? { presses: [] }, bp ?? { presses: [] }, b)));
  }
  const viewRuns = ctx.chosen.filter((r) => r.job === 'check' && VIEW_SEQ.test(r.sequence ?? ''));
  for (const r of viewRuns) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.sequence}: ${c.id}` });
  checks.push(...guard('the view', null, () => viewChecks(ctx, per, viewRuns)));
  for (const seq of ['g10-falls', 'g10-jump']) {
    const runs = pick(ctx.chosen, { job: 'check', sequence: seq, browser: 'chrome' });
    if (!runs.length) checks.push(missingEvidence(seq, `no ${seq} run in Chrome (m1 run check --sequence ${seq})`));
    for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${seq}: ${c.id}` });
  }
  return { checks };
}
