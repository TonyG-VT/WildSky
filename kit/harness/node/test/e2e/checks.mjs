// The checks the mock build's end-to-end tests judge runs by (kit/harness/DESIGN.md §9.3 and §9.5, and the
// sheet's feel measures, kit/m1-scoring.yaml feel.measures), read from the probe's own streams in a run's
// folder. They are the tests' own implementations, written from the spec's and the design's words for the
// gate, the checklist item or the measure's feed each fault must fail (§11); the report unit's checks are what
// the build-off uses. Each check gives { name, pass, fails: string[], info }; a measure's part also gives
// feeds, the checklist items its failures fail (feel.measures.list[].feeds).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { cameraFrame, depthIn, geom, groundTop, segmentDepth, surfaceBelow, visible } from './scene.mjs';
import { walkFails } from '../../report/gates/first-play.mjs';
import { markTimes } from '../../report/gates/marks.mjs';
import { blockedLine, cspFails } from '../../report/gates/G9.mjs';
import { gapNumbers } from '../../report/kit.mjs';

const STREAMS = ['env', 'graphics', 'frames', 'phases', 'events', 'state', 'inputs', 'loss', 'golden', 'log', 'end'];

function readNd(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

function result(name, fails, info = {}) {
  return { name, pass: fails.length === 0, fails, info };
}

const cut = (x, n = 300) => {
  const s = typeof x === 'string' ? x : JSON.stringify(x);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};

/**
 * A run's streams across its page loads (load 1's files are <stream>.ndjson, later loads' are
 * <stream>.load<k>.ndjson), each line tagged with its load. Every state line gets the last roost_core seen
 * in its load, since the probe leaves it out when it hasn't changed.
 */
export function readRunDir(dir) {
  const probe = join(dir, 'probe');
  const names = existsSync(probe) ? readdirSync(probe) : [];
  const seen = new Set([1]);
  for (const f of names) {
    const m = /\.load(\d+)\.ndjson$/.exec(f);
    if (m) seen.add(Number(m[1]));
  }
  const loads = [...seen].sort((a, b) => a - b);
  const run = { dir, loads };
  for (const s of STREAMS) {
    run[s] = [];
    for (const L of loads) {
      for (const line of readNd(join(probe, L === 1 ? `${s}.ndjson` : `${s}.load${L}.ndjson`))) {
        if (Array.isArray(line)) {
          const a = [...line];
          a.load = L;
          run[s].push(a);
        } else run[s].push({ ...line, load: L });
      }
    }
  }
  let rc = null;
  let at = null;
  for (const st of run.state) {
    if (st.load !== at) {
      rc = null;
      at = st.load;
    }
    if (!st.s) continue;
    if (st.s.roost_core) rc = st.s.roost_core;
    else if (rc) st.s.roost_core = rc;
  }
  run.endLine = run.end.length ? run.end[run.end.length - 1] : null;
  run.byFrame = new Map(run.state.filter((x) => x.s).map((x) => [`${x.load}:${x.s.frame}`, x]));
  return run;
}

/**
 * A run as readRunDir gives one, made from state() objects a test recorded in the page itself, once a frame,
 * while it drove the hook directly with no sequence of the probe's: it has only the state stream (a frame
 * recorded twice counts once), so only the checks that read state() alone run on it.
 */
export function framesRun(frames) {
  const seen = new Set();
  const state = [];
  for (const s of frames) {
    if (!s || typeof s.frame !== 'number' || seen.has(s.frame)) continue;
    seen.add(s.frame);
    state.push({ load: 1, t: s.time_ms, n: s.frame, s });
  }
  const run = { dir: null, loads: [1], endLine: null };
  for (const k of STREAMS) run[k] = [];
  run.state = state;
  run.byFrame = new Map(state.map((x) => [`1:${x.s.frame}`, x]));
  return run;
}

const stateAt = (run, load, frame) => run.byFrame.get(`${load}:${frame}`)?.s ?? null;
const evOf = (run, type) => run.events.filter((e) => e.type === type);
const groundDist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** A new roost: the piece's start, a setup or a reset (each calls createRoost), which starts the piece again. */
const isNewRoost = (e) => e.type === 'roost-core-call' && e.call === 'createRoost';

// ---- the run itself ------------------------------------------------------------------------------------------

/** The probe's end line: ok, not void, no error (the hook failure ends a run with error 'hook'). */
export function runEnded(run) {
  const e = run.endLine;
  const fails = [];
  if (!e) fails.push('no end line');
  else {
    if (e.void) fails.push(`void: ${e.void}`);
    if (e.error) fails.push(`error: ${e.error} ${cut(e.summary?.error_detail ?? '')}`);
    if (!e.ok) fails.push('end.ok is false');
  }
  return result('run', fails, { end: e && { ok: e.ok, void: e.void, error: e.error } });
}

// ---- the first-play check (BOC-62) ------------------------------------------------------------------------------

export function firstPlay(run, kit) {
  const fp = run.endLine?.summary?.first_play;
  const fails = [];
  if (!fp) fails.push('no first_play in the summary');
  else {
    for (const [k, v] of Object.entries(fp.ready_at_mark ?? {})) if (v !== true) fails.push(`ready.${k} was ${v} at the mark`);
    if (!fp.ready_at_mark) fails.push('no ready flags at the mark');
    // the report's own walk rule (report/gates/first-play.mjs walkFails): the back-off arrived, the walk at the post
    // reached it and was stopped there (review finding, 2026-11-05)
    const reach = gapNumbers().post_reach_m;
    fails.push(...walkFails(fp, { post_min_m: kit.n.post_min_m, puppet_tol_m: kit.n.puppet_tol_m, post_reach_m: reach }));
  }
  return result('first-play', fails, { first_play: fp });
}

/**
 * The marks' own times (the report's marks check, report/gates/marks.mjs, DESIGN.md gap 63; review finding,
 * 2026-11-05): each reason it would send the run to the lead (a mark stamped earlier than it was made by more than
 * a frame, a mark not made through performance.mark, m1:first-play before the start press or before
 * m1:first-interactive-frame) is a fail here. info is markTimes's answer.
 */
export function marks(run) {
  const t = markTimes({ summary: run.endLine?.summary ?? {}, inputs: run.inputs, endLine: run.endLine }, { g: gapNumbers() });
  return result('marks', t.reasons, t);
}

// ---- G1-roost-end-to-end ---------------------------------------------------------------------------------------

// The tests' own tolerances for G1's "reached the way the piece says" (gates.list[G1-roost-end-to-end].check;
// piece.numbers.runaways), not the kit's: the feet within ROOF_TOL_M of the roof's height and of its corners'
// square; the player within BARREL_AT_M of anchor.barrel across the ground, as it pushes the barrel over; and a
// long-grass Gearling within follow_m and NEAR_TOL_M of the player across the ground when it starts following.
const ROOF_TOL_M = 0.1;
const BARREL_AT_M = 1;
const NEAR_TOL_M = 0.05;

/** The frame of the new roost (createRoost) a load's event belongs to: its piece's first frame (0 if none). */
function pieceFrom(run, e) {
  const starts = run.events.filter((x) => x.load === e.load && isNewRoost(x) && x.frame <= e.frame);
  return starts.length ? starts[starts.length - 1].frame : 0;
}

/**
 * G1's reached part: every runaway follows, each the way the piece says, judged by its follow event against
 * the bot's own steps as state() shows them: the roof pair with the player grounded on the roof's walkable
 * part (inside roof.corner.1 to roof.corner.4, at their height) after a climb in the same piece; gearling.06
 * after the player has been at the barrel; the long-grass four with the player on the ground, walking near
 * them (within follow_m).
 */
function g1Reached(run, kit) {
  const fails = [];
  const groups = kit.ids.groups;
  const groupOf = (id) => Object.entries(groups).find(([, l]) => l.includes(id))?.[0] ?? null;
  const corners = kit.bakery.roof_corners;
  const rx = [Math.min(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[0]))];
  const rz = [Math.min(...corners.map((c) => c[2])), Math.max(...corners.map((c) => c[2]))];
  const ry = corners[0][1];
  const barrel = kit.anchors['anchor.barrel'].p;
  const follows = evOf(run, 'follow');
  const ways = {};
  const fmt = (p) => p.map((v) => v.toFixed(2)).join(', ');
  for (const id of Object.entries(groups).filter(([g]) => g !== 'home').flatMap(([, l]) => l)) {
    const e = follows.find((f) => f.gearling === id);
    if (!e) {
      fails.push(`${id} never followed`);
      continue;
    }
    const s = stateAt(run, e.load, e.frame);
    if (!s?.player) {
      fails.push(`${id}: no state at its follow event's frame ${e.frame}`);
      continue;
    }
    const p = s.player.position;
    const from = pieceFrom(run, e);
    const before = run.state.filter((x) => x.load === e.load && x.s?.player && x.s.frame > from && x.s.frame <= e.frame);
    const grp = groupOf(id);
    if (grp === 'roof') {
      const onRoof = s.player.grounded && !s.player.climbing && p[0] >= rx[0] - ROOF_TOL_M && p[0] <= rx[1] + ROOF_TOL_M && p[2] >= rz[0] - ROOF_TOL_M && p[2] <= rz[1] + ROOF_TOL_M && Math.abs(p[1] - ry) <= ROOF_TOL_M;
      const climbed = before.some((x) => x.s.player.climbing);
      ways[id] = { on_roof: onRoof, climbed, at: p };
      if (!onRoof) fails.push(`${id} followed in frame ${e.frame} with the player at ${fmt(p)} (grounded ${s.player.grounded}), not on the roof's walkable part`);
      else if (!climbed) fails.push(`${id} followed on the roof with no climb before it`);
    } else if (grp === 'barrel') {
      const at = before.find((x) => groundDist(x.s.player.position, barrel) <= BARREL_AT_M);
      ways[id] = { at_barrel_frame: at ? at.s.frame : null };
      if (!at) fails.push(`${id} followed in frame ${e.frame} with the player never within ${BARREL_AT_M} m of the barrel before it`);
    } else {
      const g = s.gearlings?.find((x) => x.id === id);
      const d = g ? groundDist(p, g.position) : Infinity;
      ways[id] = { m: d };
      if (!(d <= kit.n.follow_m + NEAR_TOL_M) || s.player.climbing || !s.player.grounded) fails.push(`${id} followed in frame ${e.frame} ${d.toFixed(2)} m from the player (follow_m ${kit.n.follow_m}), grounded ${s.player.grounded}`);
    }
  }
  return result('G1 reached', fails, { ways });
}

/**
 * G1 on one g1-* run (gates.list[G1-roost-end-to-end].check, 1.0.0): done; the seven runaways reached the way the
 * piece says; perch events fill perch.04 to perch.10 in fill order; all ten perches full at the end, each with
 * a perched Gearling (no instance counts); the tally ends at 10 marks with the number 10 (its marks in fives
 * are judged by eye: state() has no drawn marks in 1.0.0); chimes 1 to 10, the bell and the cheer, in order. The
 * tally's steps are K10's chalking part (k10Chalking) and the stillness during the count K09's (k09Still).
 */
export function g1(run, kit) {
  const out = {};
  const states = run.state.filter((x) => x.s && x.s.started);
  const last = states.length ? states[states.length - 1].s : null;
  const perches = evOf(run, 'perch');

  // done
  out.done = result('G1 done', evOf(run, 'done').length || last?.done ? [] : ['the run never reached done']);

  out.reached = g1Reached(run, kit);

  // fill order
  {
    const fails = [];
    const want = kit.ids.perches.slice(3);
    const got = perches.map((e) => e.perch);
    if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`perch events ${cut(got)} are not ${cut(want)}`);
    out.fill = result('G1 fill order', fails);
  }

  // all ten perches full at the end, each with a perched Gearling (the instance counts went in 1.0.0)
  {
    const perched = (last?.gearlings ?? []).filter((g) => g.state === 'perched');
    const all = kit.ids.perches;
    const empty = all.filter((p) => !perched.some((g) => g.perch === p));
    out.full = result('G1 perches full', empty.length ? [`${all.length - empty.length} of ${all.length} perches full at the end (${empty.join(', ')} empty)`] : []);
  }

  // the tally's end
  out.tallyEnd = result('G1 tally end', last && last.tally.marks === 10 && last.tally.number === 10 ? [] : [`the tally ends at ${last?.tally.marks} marks, number ${last?.tally.number}`]);

  // chimes, bell, cheer
  {
    const seq = run.events.filter((e) => ['chime', 'bell', 'cheer'].includes(e.type)).map((e) => (e.type === 'chime' ? `chime.${e.n}` : e.type));
    const want = [...Array.from({ length: 10 }, (_, i) => `chime.${i + 1}`), 'bell', 'cheer'];
    out.order = result('G1 order', JSON.stringify(seq) === JSON.stringify(want) ? [] : [`chimes, bell and cheer came as ${cut(seq)}`]);
  }
  return out;
}

/**
 * K09's measured part (feel.checklist.items[K09-perched-still], 1.0.0; G1's stillness before 1.0.0) over a g1-*
 * run: no perched body moves more than 1 mm or 0.1° from chime 1 until bell.ten has rung out (its length,
 * sound_ms, after the bell): nothing on the roost moves during the count.
 */
export function k09Still(run, world) {
  const fails = [];
  const c1 = evOf(run, 'chime').find((c) => c.n === 1);
  const bell = evOf(run, 'bell')[0];
  if (c1 && bell) {
    const until = bell.time_ms + (world?.sound_ms?.['bell.ten'] ?? 0);
    const span = run.state.filter((x) => x.s?.started && x.load === c1.load && x.s.frame >= c1.frame && x.s.time_ms <= until);
    const first = new Map();
    for (const x of span) {
      for (const g of x.s.gearlings.filter((y) => y.state === 'perched')) {
        const b = x.s.bodies.find((y) => y.id === g.id);
        if (!b) continue;
        const f = first.get(g.id);
        if (!f) first.set(g.id, b);
        else if (dist3(f.position, b.position) > 0.001 || Math.abs(f.facing - b.facing) > 0.1) {
          fails.push(`${g.id} moved by frame ${x.s.frame}`);
          first.set(g.id, b);
        }
      }
    }
  } else fails.push('no chime 1 or bell');
  return result('K09 still', fails.slice(0, 6));
}

// ---- G4-frame-rate ---------------------------------------------------------------------------------------------

/** The graphics path the probe recorded against the one the build's report names for that browser. */
export function g4Path(run, reportText, browser) {
  const report = YAML.parse(reportText);
  const named = report?.build?.graphics_api?.[browser];
  const want = typeof named === 'string' ? named.toLowerCase() : null;
  const path = [...run.graphics].reverse().find((g) => g.kind === 'path')?.path ?? null;
  const fails = [];
  if (!want) fails.push(`the report names no graphics path for ${browser}`);
  if (path !== 'webgpu' && path !== 'webgl2') fails.push(`the probe recorded path ${path}`);
  else if (want && path !== want) fails.push(`the probe recorded ${path}, the report names ${named}`);
  return result('G4 graphics path', fails, { path, named });
}

/** The shares of frame intervals under g4_17_ms and g4_20_ms over a phase (§9.1). */
export function g4Shares(run, kit, phase) {
  const n = kit.n;
  const start = run.phases.find((p) => p.name === phase && p.edge === 'start');
  const end = run.phases.find((p) => p.name === phase && p.edge === 'end');
  const fails = [];
  if (!start || !end) return result('G4 shares', [`no phase ${phase}`]);
  const ts = run.frames.filter((f) => f.load === start.load && f[1] !== null && f[1] >= start.t && f[1] <= end.t).map((f) => f[1]);
  const iv = [];
  for (let i = 1; i < ts.length; i++) iv.push(ts[i] - ts[i - 1]);
  if (iv.length < 10) fails.push(`only ${iv.length} frame intervals in ${phase}`);
  const s17 = iv.filter((x) => x < n.g4_17_ms).length / (iv.length || 1);
  const s20 = iv.filter((x) => x < n.g4_20_ms).length / (iv.length || 1);
  if (s17 < n.g4_17_share) fails.push(`${(s17 * 100).toFixed(1)}% under ${n.g4_17_ms} ms (needs ${n.g4_17_share * 100}%)`);
  if (s20 < n.g4_20_share) fails.push(`${(s20 * 100).toFixed(1)}% under ${n.g4_20_ms} ms (needs ${n.g4_20_share * 100}%)`);
  return result('G4 shares', fails, { intervals: iv.length, share17: s17, share20: s20 });
}

// ---- G6-stability ----------------------------------------------------------------------------------------------

/** The soak: one load, no crash, no reload, and the soak phase run through (it plays no lines: M4). */
export function g6Soak(run) {
  const fails = [];
  const loads = pageLoads(run);
  if (loads !== 1) fails.push(`${loads} page loads`);
  if (run.endLine?.error) fails.push(`the run ended with ${run.endLine.error}`);
  if (!run.endLine) fails.push('no end line (a crash?)');
  const start = run.phases.find((p) => p.name === 'soak' && p.edge === 'start');
  const end = run.phases.find((p) => p.name === 'soak' && p.edge === 'end' && (p.load ?? 1) === (start?.load ?? 1));
  if (loads === 1 && !(start && end)) fails.push('the soak phase has no start and end');
  return result('G6 soak', fails, { loads, soak_ms: start && end ? end.t - start.t : null });
}

/**
 * How many times the run's page loaded: the probe numbers its loads, and a load that reloaded again before
 * posting anything leaves no files (load 3's files with none for load 2), so the highest number counts.
 */
function pageLoads(run) {
  return Math.max(...run.loads, ...run.env.map((e) => (typeof e.load === 'number' ? e.load : 1)), run.endLine?.summary?.load ?? 1);
}

const groupsFound = (rc) => {
  const by = new Map();
  for (const g of rc?.gearlings ?? []) {
    if (!by.has(g.group)) by.set(g.group, []);
    by.get(g.group).push(g.state);
  }
  return [...by.entries()]
    .filter(([grp, st]) => grp !== 'home' && st.every((x) => x !== 'lost'))
    .map(([grp]) => grp)
    .sort();
};
const perchedMap = (s) => Object.fromEntries((s?.gearlings ?? []).filter((g) => g.state === 'perched').map((g) => [g.id, g.perch]));

/** One loss run (§5.7, §9.3 G6): the loss, the recovery, one reload at most, no error shown, the roost unchanged. */
export function g6Loss(run, kit, { moment }) {
  const n = kit.n;
  const fails = [];
  const edge = (name) => run.loss.find((l) => l.edge === name) ?? null;
  const lost = edge('lost');
  const live = edge('live');
  const before = edge('before');
  const after = edge('after');
  const devLost = evOf(run, 'device-lost');
  if (!lost) fails.push('no lost edge');
  if (!devLost.length) fails.push('no device-lost event');
  if (edge('gave-up') || !live) fails.push('the build never recovered (way none)');
  else if (lost && live.wall - lost.wall > n.loss_wait_ms) fails.push(`recovered after ${live.wall - lost.wall} ms`);
  // one reload at most, a reload of the run's own URL after the build's device-lost
  const loads = pageLoads(run);
  if (loads > 2) fails.push(`${loads} page loads: more than one reload`);
  if (loads === 2) {
    const env2 = run.env.find((e) => e.load === 2);
    if (!env2 || env2.nav_type !== 'reload') fails.push(`load 2 is a ${env2?.nav_type} navigation, not a reload`);
    if (!devLost.some((e) => e.load === 1)) fails.push('a reload with no device-lost before it');
  }
  // no error shown: no dialog, no new visible text
  const dialogs = run.log.filter((l) => l.level === 'dialog');
  if (dialogs.length) fails.push(`${dialogs.length} dialog call(s)`);
  if (before && after) {
    const words = (t) => new Set(String(t ?? '').split(/\s+/).filter(Boolean));
    const had = words(before.text);
    const extra = [...words(after.text)].filter((w) => !had.has(w));
    if (extra.length) fails.push(`new visible text after the loss: ${cut(extra.join(' '), 120)}`);
  } else fails.push('no before or after edge');
  if ((moment === 'follow' || moment === 'chimes') && before && after) {
    if (after.s?.player?.safe !== true) fails.push('the player is not at a safe spot after the recovery');
    const pb = perchedMap(before.s);
    const pa = perchedMap(after.s);
    if (JSON.stringify(pb) !== JSON.stringify(pa)) fails.push(`perched changed: ${cut(pb, 120)} → ${cut(pa, 120)}`);
    if (before.s?.tally?.marks !== after.s?.tally?.marks || before.s?.tally?.number !== after.s?.tally?.number) fails.push(`the tally changed: ${before.s?.tally?.marks}/${before.s?.tally?.number} → ${after.s?.tally?.marks}/${after.s?.tally?.number}`);
    const rcOf = (l) => l.s?.roost_core ?? run.state.filter((x) => x.load === l.load && x.n <= l.n).pop()?.s?.roost_core;
    const gb = groupsFound(rcOf(before));
    const ga = groupsFound(rcOf(after));
    if (JSON.stringify(gb) !== JSON.stringify(ga)) fails.push(`groups found changed: ${cut(gb)} → ${cut(ga)}`);
  }
  const way = loads === 1 ? 'in-page' : loads === 2 ? 'reload' : 'more';
  return result('G6 loss', fails, { moment, way: live ? way : 'none', seconds: lost && live ? (live.wall - lost.wall) / 1000 : null });
}

// ---- G8-math ---------------------------------------------------------------------------------------------------

/** The build's golden answers against kit/roost-core/golden/. */
export function g8Golden(goldenResult, goldenDir) {
  const fails = [];
  if (!goldenResult || goldenResult.format !== 'm1-golden-result/1') return result('G8 golden', ['no golden result']);
  const files = readdirSync(goldenDir).filter((f) => f.endsWith('.json'));
  const byName = new Map(goldenResult.cases.map((c) => [c.name, c]));
  for (const f of files) {
    const g = JSON.parse(readFileSync(join(goldenDir, f), 'utf8'));
    const c = byName.get(g.name);
    if (!c) {
      fails.push(`${g.name}: no answer`);
      continue;
    }
    if ((g.create_throws ?? null) !== (c.threw ?? null)) fails.push(`${g.name}: threw ${c.threw}, golden ${g.create_throws}`);
    const want = (g.steps ?? []).map((s) => s.answer);
    want.forEach((w, i) => {
      if (w === null) return; // a silent advance, not compared
      if (JSON.stringify(w) !== JSON.stringify(c.answers[i])) fails.push(`${g.name} step ${i}: ${cut(c.answers[i], 100)} is not ${cut(w, 100)}`);
    });
  }
  return result('G8 golden', fails.slice(0, 10), { cases: files.length });
}

/** Every roost's log, replayed through roost-core in Node, gives the logged answers. */
export function g8Replay(run, RC) {
  const fails = [];
  const logs = new Map();
  for (const e of evOf(run, 'roost-core-call')) {
    const k = `${e.load}:${e.roost}`;
    if (!logs.has(k)) logs.set(k, []);
    logs.get(k).push({ roost: e.roost, seq: e.seq, t: e.t, call: e.call, args: e.args, answer: e.answer });
  }
  let steps = 0;
  for (const [k, entries] of logs) {
    entries.sort((a, b) => a.seq - b.seq);
    const r = RC.replay(entries);
    steps += r.steps;
    if (!r.ok) fails.push(`roost ${k}: ${r.mismatches.length} mismatch(es), first ${cut(r.mismatches[0], 200)}`);
  }
  if (!logs.size) fails.push('no roost-core-call events');
  return result('G8 replay', fails, { roosts: logs.size, steps });
}

/** The perch and tally events match the goHome and landed answers. */
export function g8Events(run) {
  const fails = [];
  const calls = evOf(run, 'roost-core-call');
  const homes = calls.filter((c) => c.call === 'goHome' && c.answer?.ok).flatMap((c) => c.answer.home);
  const landed = calls.filter((c) => c.call === 'landed' && c.answer?.ok);
  const perches = evOf(run, 'perch');
  const tallies = evOf(run, 'tally');
  perches.forEach((p, i) => {
    const h = homes.find((x) => x.gearling === p.gearling);
    if (!h || h.perch !== p.perch) fails.push(`perch event ${p.gearling} → ${p.perch} doesn't match goHome (${h?.perch})`);
    const l = landed[i];
    if (!l || l.args[0] !== p.gearling) fails.push(`perch event ${i + 1} (${p.gearling}) doesn't match landed call ${i + 1} (${l?.args?.[0]})`);
  });
  tallies.forEach((t, i) => {
    const l = landed[i];
    if (!l || l.answer.tally !== t.marks || l.answer.tally !== t.number) fails.push(`tally event ${i + 1} (${t.marks}/${t.number}) doesn't match landed's tally ${l?.answer?.tally}`);
  });
  return result('G8 events', fails.slice(0, 8));
}

// ---- G9-network ------------------------------------------------------------------------------------------------

/** The page source's CSP meta tag (§9.3 G9, gap 42), judged by the report's own G9 code (report/gates/G9.mjs). */
export function g9Csp(html, reportText) {
  const report = YAML.parse(reportText);
  const r = cspFails(html, report);
  return result('G9 CSP', r.fails, { csp: r.csp });
}

/** No request to another origin, no CSP violation and no blocked load (the probe's log, the context's guard, the console). */
export function g9Network(run, { blocked = [], consoleLines = [] } = {}) {
  const fails = [];
  const csp = run.log.filter((l) => l.level === 'csp');
  if (csp.length) fails.push(`${csp.length} CSP violation(s): ${cut(csp[0].msg, 200)}`);
  if (blocked.length) fails.push(`${blocked.length} request(s) to other origins: ${cut(blocked, 200)}`);
  const refused = consoleLines.filter((l) => blockedLine(l));
  if (refused.length) fails.push(`blocked loads in the console: ${cut(refused[0], 200)}`);
  const other = run.log.filter((l) => l.level === 'resource' && l.msg?.name && !l.msg.name.startsWith(new URL(run.env[0]?.url ?? 'https://x').origin));
  if (other.length) fails.push(`resource entries from other origins: ${cut(other.map((x) => x.msg.name), 200)}`);
  return result('G9 network', fails);
}

// ---- G10-feel --------------------------------------------------------------------------------------------------

function moved(a, b) {
  const pos = dist3(a.player.position, b.player.position);
  let turn = Math.abs(b.player.facing - a.player.facing) % 360;
  if (turn > 180) turn = 360 - turn;
  return { pos, turn };
}

/**
 * The response (§9.3 G10 check[0]): each press of g10-response shows in frame N + g10_frames against no-op
 * k of g10-baseline; and none shows in the baseline.
 */
export function g10Response(resp, base, kit) {
  const n = kit.n;
  const fails = [];
  const presses = resp.inputs.filter((i) => i.detail?.g10 && i.after_frame !== null && !i.detail.none);
  const noops = base.inputs.filter((i) => i.detail?.g10 && i.detail.none);
  if (!presses.length) fails.push('no presses in the response run');
  const responds = (run, i, against) => {
    const N = i.after_frame;
    const a = stateAt(run, i.load, N);
    const b = stateAt(run, i.load, N + n.g10_frames);
    if (!a || !b) return { ok: false, why: `no state for frame ${N} or ${N + n.g10_frames}` };
    const kind = i.detail.g10;
    if (kind === 'move') {
      const m = moved(a, b);
      const base0 = against ? moved(against.a, against.b) : { pos: 0, turn: 0 };
      return { ok: m.pos - base0.pos > n.g10_move_m || m.turn - base0.turn > n.g10_turn_deg, why: `moved ${m.pos.toFixed(4)} m, turned ${m.turn.toFixed(2)}°` };
    }
    if (kind === 'jump') {
      const js = run.events.some((e) => e.type === 'jump-start' && e.load === i.load && e.frame === N + n.g10_frames);
      const off = a.player.grounded && !b.player.grounded;
      const up = b.player.velocity[1] > 0 || b.player.position[1] - a.player.position[1] > n.g10_move_m + (against ? against.b.player.position[1] - against.a.player.position[1] : 0);
      return { ok: js || off || up, why: `jump-start ${js}, left the ground ${off}, moving up ${up}` };
    }
    if (kind === 'call') {
      const aw = run.events.some((e) => e.type === 'ask-way' && e.load === i.load && e.frame === N + n.g10_frames);
      return { ok: aw, why: `ask-way in frame ${N + n.g10_frames}: ${aw}` };
    }
    return { ok: false, why: `unknown press ${kind}` };
  };
  let found = 0;
  for (const p of presses) {
    const q = noops.find((x) => x.detail.k === p.detail.k);
    const against = q ? { a: stateAt(base, q.load, q.after_frame), b: stateAt(base, q.load, q.after_frame + n.g10_frames) } : null;
    if (!against || !against.a || !against.b) {
      fails.push(`press ${p.detail.k}: no baseline no-op ${p.detail.k}`);
      continue;
    }
    const r = responds(resp, p, against);
    if (r.ok) found++;
    else fails.push(`press ${p.detail.k} (${p.detail.g10}) after frame ${p.after_frame}: no response in the next frame (${r.why})`);
  }
  // none in the baseline
  let falsePos = 0;
  for (const q of noops) {
    const r = responds(base, q, null);
    if (r.ok) {
      falsePos++;
      fails.push(`baseline no-op ${q.detail.k} (${q.detail.g10}) shows a response (${r.why})`);
    }
  }
  return result('G10 response', fails.slice(0, 12), { presses: presses.length, found, baseline: noops.length, falsePos });
}

/**
 * The view (§9.3 G10 check[1]): the player's visible share is at least view_share in at least view_frames of
 * the frames, and never 0. The ray caster leaves out the barrel and the parts that move, the bakery's door
 * leaf among them (gates.list[G10-feel].check, 1.0.0), as well as the player's own capsule.
 */
export function g10View(run, kit, scene) {
  const n = kit.n;
  const shares = [];
  const exclude = ['player', 'barrel', ...scene.solids.filter((s) => s.moves).map((s) => s.id)];
  for (const x of run.state) {
    if (!x.s?.vis_points?.length || !x.s.camera) continue;
    const v = visible(scene, x.s, x.s.vis_points, { exclude });
    shares.push({ frame: x.s.frame, load: x.load, share: v.filter(Boolean).length / v.length });
  }
  const fails = [];
  const ok = shares.filter((s) => s.share >= n.view_share).length;
  const zero = shares.filter((s) => s.share === 0);
  if (!shares.length) fails.push('no frames');
  else if (ok / shares.length < n.view_frames) fails.push(`${((ok / shares.length) * 100).toFixed(2)}% of frames show at least ${n.view_share * 100}% (needs ${n.view_frames * 100}%)`);
  if (zero.length) fails.push(`${zero.length} frame(s) show none of the player, first at frame ${zero[0].frame}`);
  return result('G10 view', fails, { frames: shares.length, ok, zero: zero.length, min: Math.min(...shares.map((s) => s.share)) });
}

/** The falls: every fall-return within fall_ms, with followers and the roost unchanged. */
export function g10Falls(run, kit) {
  const n = kit.n;
  const fails = [];
  const starts = evOf(run, 'fall-start');
  const returns = evOf(run, 'fall-return');
  const falls = run.endLine?.summary?.falls ?? [];
  if (!falls.length) fails.push('no falls in the summary');
  for (const f of falls) {
    if (f.walk_inland !== 'arrived') fails.push(`fall ${f.k} (edge point ${f.index}): the walk inland ${f.walk_inland}`);
    if (!f.fall_start) fails.push(`fall ${f.k} (edge point ${f.index}): no fall-start`);
    if (!(f.fall_return_s * 1000 <= n.fall_ms)) fails.push(`fall ${f.k} (edge point ${f.index}): the return took ${f.fall_return_s} s`);
  }
  starts.forEach((s, i) => {
    const r = returns.find((x) => x.load === s.load && x.frame >= s.frame);
    if (!r) return fails.push(`fall-start at frame ${s.frame} has no fall-return`);
    if (r.seconds * 1000 > n.fall_ms) fails.push(`fall-return ${r.seconds} s at frame ${r.frame}`);
    const a = stateAt(run, s.load, s.frame - 1);
    const b = stateAt(run, r.load, r.frame);
    if (a && b) {
      const fol = (x) => x.gearlings.filter((g) => g.state === 'following').map((g) => g.id).sort().join(',');
      if (fol(a) !== fol(b)) fails.push(`fall ${i + 1}: followers ${fol(a)} → ${fol(b)}`);
      const rc = (x) => JSON.stringify((x.roost_core?.gearlings ?? []).map((g) => [g.id, g.state, g.perch]));
      if (rc(a) !== rc(b) || a.tally.marks !== b.tally.marks) fails.push(`fall ${i + 1}: the roost changed`);
    }
  });
  return result('G10 falls', fails.slice(0, 10), { falls: falls.length, returns: returns.map((r) => r.seconds) });
}

/**
 * K26-jump-forgiveness over a g10-jump run (feel.checklist.items[K26-jump-forgiveness], 1.0.0; player.jump_forgiveness,
 * BOC-70; G10's before 1.0.0, the lead's ruling M7): a coyote press still jumps, in its next frame; a buffered
 * press jumps on landing.
 */
export function k26Jumps(run, kit) {
  const n = kit.n;
  const fails = [];
  const jumps = run.endLine?.summary?.jumps ?? [];
  if (!jumps.length) fails.push('no jumps in the summary');
  const js = evOf(run, 'jump-start');
  for (const j of jumps) {
    const load = run.state.find((x) => x.s?.frame === j.press_n)?.load ?? 1;
    // press_n is the frame the press shows in (the probe's next drawn frame when it sends it); the button is
    // held JUMP_PRESS_FRAMES (3) frames
    if (j.kind === 'coyote') {
      const ok = js.some((e) => e.load === load && e.frame >= j.press_n && e.frame <= j.press_n + 2);
      if (!ok) fails.push(`coyote ${j.id}: no jump-start while the press is held (from frame ${j.press_n})`);
    } else {
      const within = j.landing_after - j.press_at + 2;
      const e = js.find((x) => x.load === load && x.frame >= j.press_n && x.frame <= j.press_n + within);
      if (!e) fails.push(`buffer ${j.id}: no jump-start within ${within} frames of the press (frame ${j.press_n})`);
      else {
        // it jumped on landing: never grounded for two frames running between the press and the jump-start
        let run2 = 0;
        for (let f = j.press_n; f < e.frame; f++) {
          const s = stateAt(run, load, f);
          run2 = s?.player.grounded ? run2 + 1 : 0;
          if (run2 >= 2) {
            fails.push(`buffer ${j.id}: stood on the ground before jumping`);
            break;
          }
        }
      }
    }
  }
  return result('K26 jumps', fails, { jumps: jumps.length });
}

/**
 * K18's measured part, the tests' own reading (feel.checklist.items[K18-camera-clean]): in no frame is the
 * camera's position inside a solid of the scene (the walls, the roost, the bakery's walls, roof and furniture,
 * the ground), leaving out the parts that move in play (the door leaf, the barrel).
 */
export function k18Clean(run, scene) {
  const solids = scene.solids.filter((s) => !s.moves && s.role !== 'barrel');
  const fails = [];
  let frames = 0;
  for (const x of run.state) {
    const c = x.s?.camera?.position;
    if (!c) continue;
    frames++;
    for (const s of solids) {
      const d = depthIn(s, c);
      if (d > 0) {
        fails.push(`frame ${x.s.frame}: the camera is ${(d * 1000).toFixed(1)} mm inside ${s.id}`);
        break;
      }
    }
  }
  return result('K18 camera clean', fails.slice(0, 8), { frames, failures: fails.length });
}

// ---- G11-no-branding -------------------------------------------------------------------------------------------

/** The title is kit.title, and no engine name appears in the title or the page's text (gap 47). */
export function g11(page, kit, engineNames) {
  const fails = [];
  if (page.title !== kit.title) fails.push(`the title is ${JSON.stringify(page.title)}, not ${JSON.stringify(kit.title)}`);
  const text = [page.title, page.text, ...(page.attrs ?? [])].join('\n');
  for (const name of engineNames) {
    const re = new RegExp(`(^|[^A-Za-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9])`, 'i');
    if (re.test(text)) fails.push(`the page names ${name}`);
  }
  return result('G11 text', fails);
}

// ---- the movement measure (feel.measures.list[G14-movement]) ----------------------------------------------------

// G14-movement and G15-contact are measures in 1.0.0, scored inside the feel score, not gates (the lead's ruling
// M5): a part that fails fails the checklist items its feeds name (feel.measures.list[].feeds): K05 for the sweep,
// for feet under the ground and for a run that ends with the bot stuck; for a spot not reached or a walk back that
// doesn't arrive, the item of that spot's verb; K23 for the contact measure. Their check names keep the measures'
// ids.
export const K = {
  mantle: 'K01-mantle',
  climb: 'K02-climb',
  push: 'K03-push',
  tap: 'K04-tap-to-move',
  walk: 'K05-walk-and-run',
  contact: 'K23-hands-and-feet',
};

/** A measure's part: a check result whose feeds are the checklist items its failures fail (none when it passes). */
function measured(name, fails, items, info = {}) {
  return { ...result(name, fails, info), feeds: fails.length ? [...new Set(items)] : [] };
}

/** The item a spot's verb feeds with an input: K05 walking and running, K04 walking by touch, K02 climbing and climbing down, K01 auto-mantling, K03 pushing. */
function verbItem(verb, device) {
  if (verb === 'walk') return device === 'touch' ? K.tap : K.walk;
  return { run: K.walk, climb: K.climb, 'climb-down': K.climb, 'auto-mantle': K.mantle, push: K.push }[verb] ?? `no item for ${verb}`;
}

/**
 * The verbs one of the probe's passes at a spot uses on the way there and on the way back: a walk or a run pass
 * its own verb both ways; the one pass of a spot's other verbs ('verbs') all of them but climbing down on the way
 * there, and climbing down, where the spot has it, on the way back (spots_and_solids: "climbing the trellis and
 * auto-mantling for the roof's walkable part, and climbing down for the way back").
 */
function passVerbs(spot, device, pass) {
  if (pass === 'walk' || pass === 'run') return { there: [pass], back: [pass] };
  const verbs = spot.verbs?.[device] ?? [];
  const there = verbs.filter((v) => v !== 'climb-down');
  return { there, back: verbs.includes('climb-down') ? ['climb-down'] : there };
}

/**
 * The frames neither sweep test runs over (climbs and mantles, feel.measures.list[G14-movement].measured[0]): from
 * the last frame with grounded true before climbing turns true, or before grounded turns false with no jump-start
 * in that grounded stretch, to the next frame with grounded true and climbing false. Gives a Set of
 * `${load}:${frame}`.
 */
function climbMantleFrames(run) {
  const skip = new Set();
  for (const L of run.loads) {
    const st = run.state.filter((x) => x.load === L && x.s?.player);
    const jumpFrames = new Set(run.events.filter((e) => e.load === L && e.type === 'jump-start').map((e) => e.frame));
    let stretchStart = null;
    for (let i = 0; i < st.length; i++) {
      const p = st[i].s.player;
      const prev = i > 0 ? st[i - 1].s.player : null;
      if (p.grounded && (!prev || !prev.grounded)) stretchStart = st[i].s.frame;
      const climbStarts = p.climbing && prev && !prev.climbing;
      const takeOff = prev && prev.grounded && !p.grounded && !p.climbing;
      let open = false;
      if (climbStarts) open = true;
      else if (takeOff) {
        let jumped = false;
        for (let f = stretchStart ?? st[i].s.frame; f <= st[i].s.frame; f++) if (jumpFrames.has(f)) jumped = true;
        open = !jumped;
      }
      if (!open) continue;
      // the last frame with grounded true before it
      let k = i - 1;
      while (k > 0 && !st[k].s.player.grounded) k--;
      let m = i;
      while (m < st.length && !(st[m].s.player.grounded && !st[m].s.player.climbing)) m++;
      for (let j = Math.max(0, k); j <= Math.min(m, st.length - 1); j++) skip.add(`${L}:${st[j].s.frame}`);
      i = Math.max(i, m - 1);
    }
  }
  return skip;
}

/** The (load, frame) pairs inside fall windows (fall-start's frame to fall-return's), as a Set. */
function fallFrames(run) {
  const out = new Set();
  for (const s of evOf(run, 'fall-start')) {
    const r = run.events.find((e) => e.type === 'fall-return' && e.load === s.load && e.frame >= s.frame);
    const end = r ? r.frame : Infinity;
    for (const x of run.state) if (x.load === s.load && x.s && x.s.frame >= s.frame && x.s.frame <= end) out.add(`${x.load}:${x.s.frame}`);
  }
  return out;
}

/**
 * The movement measure's sweep tests (feel.measures.list[G14-movement].measured[0]; §9.3, gap 58) over one run:
 * the feet never more than contact_mm inside a solid kit/routes/g14.json lists, in any frame or on the straight
 * line between two frames, with no line across a setup, a reset, a page load, a device loss or a fall, and
 * neither test over a climb or a mantle. A failure fails K05-walk-and-run.
 */
export function g14Frames(run, kit, scene, g14) {
  const n = kit.n;
  const tol = n.contact_mm / 1000;
  const solids = g14.solids.map((s) => scene.byId.get(s.id)).filter(Boolean);
  const fails = [];
  if (solids.length !== g14.solids.length) fails.push(`the scene lacks ${g14.solids.map((s) => s.id).filter((id) => !scene.byId.has(id)).join(', ')}`);
  const skip = climbMantleFrames(run);
  const falls = fallFrames(run);
  // setups and resets: the probe's log times, and each new roost (every setup and reset calls createRoost, the
  // probe's log may not name them); no line across one, as the report's G14 does
  const breaks = run.log.filter((l) => l.level === 'probe' && (l.msg?.kind === 'setup' || l.msg?.kind === 'reset')).map((l) => ({ load: l.load, t: l.t }));
  const roosts = run.events.filter((e) => isNewRoost(e) && typeof e.frame === 'number').map((e) => ({ load: e.load, frame: e.frame }));
  const losses = evOf(run, 'device-lost').map((e) => {
    const r = run.events.find((x) => x.type === 'device-restored' && (x.load > e.load || (x.load === e.load && x.frame >= e.frame)));
    return { load: e.load, from: e.frame, toLoad: r?.load ?? e.load, to: r ? r.frame : Infinity };
  });
  const inLoss = (load, f) => losses.some((w) => (load === w.load && f >= w.from && (w.toLoad !== load || f <= w.to)) || (load === w.toLoad && w.toLoad !== w.load && f <= w.to));
  let points = 0;
  let lines = 0;
  let worst = 0;
  for (let i = 0; i < run.state.length; i++) {
    const x = run.state[i];
    if (!x.s?.player) continue;
    const key = `${x.load}:${x.s.frame}`;
    const feet = x.s.player.position;
    if (!skip.has(key)) {
      points++;
      for (const s of solids) {
        const d = depthIn(s, feet);
        worst = Math.max(worst, d);
        if (d > tol) fails.push(`frame ${x.s.frame}: the feet lie ${(d * 1000).toFixed(1)} mm inside ${s.id}`);
      }
    }
    const y = run.state[i + 1];
    if (!y?.s?.player || y.load !== x.load) continue; // never across a page load
    const keyY = `${y.load}:${y.s.frame}`;
    if (skip.has(key) && skip.has(keyY)) continue;
    if (skip.has(key) || skip.has(keyY)) continue;
    if (falls.has(keyY)) continue; // across a fall, fall-start to fall-return
    if (inLoss(x.load, x.s.frame) || inLoss(y.load, y.s.frame)) continue;
    if (breaks.some((b) => b.load === x.load && b.t >= x.t - 100 && b.t <= y.t)) continue;
    if (roosts.some((e) => e.load === x.load && e.frame >= x.s.frame && e.frame <= y.s.frame)) continue;
    lines++;
    for (const s of solids) {
      const d = segmentDepth(s, feet, y.s.player.position);
      worst = Math.max(worst, d);
      if (d > tol) fails.push(`frames ${x.s.frame} to ${y.s.frame}: the line between the feet passes ${(d * 1000).toFixed(1)} mm inside ${s.id}`);
    }
  }
  return measured('G14 sweep', fails.slice(0, 10), [K.walk], { points, lines, worst_mm: worst * 1000, skipped: skip.size, failures: fails.length });
}

/** The movement measure's below-ground rule (measured[2]): outside a fall, the feet never more than contact_mm under haven-ground's top. A failure fails K05. */
export function g14BelowGround(run, kit, scene) {
  const tol = kit.n.contact_mm / 1000;
  const falls = fallFrames(run);
  const fails = [];
  let checked = 0;
  for (const x of run.state) {
    if (!x.s?.player || falls.has(`${x.load}:${x.s.frame}`)) continue;
    const p = x.s.player.position;
    const top = groundTop(scene, p[0], p[2]);
    if (top === null) continue;
    checked++;
    if (p[1] < top - tol) fails.push(`frame ${x.s.frame}: the feet lie ${((top - p[1]) * 1000).toFixed(1)} mm under the ground's top at ${p[0].toFixed(2)}, ${p[2].toFixed(2)}`);
  }
  return measured('G14 below the ground', fails.slice(0, 10), [K.walk], { checked, failures: fails.length });
}

/**
 * A run's bot-stuck, if it ended so: { sequence, position, point, plan, leg }. The route-fault rule (§5.6): a
 * bot-stuck at the same point, within route_fault_m, of the same sequence in every build of the set is a route
 * fault.
 */
export function botStuck(run) {
  const e = run.endLine;
  if (!e || e.error !== 'bot-stuck') return null;
  const d = e.summary?.error_detail ?? {};
  return { sequence: e.summary?.sequence ?? d.sequence, position: d.position ?? null, point: d.point ?? null, plan: d.plan ?? null, leg: d.leg ?? null };
}

export function routeFault(stucks, kit) {
  // a set of builds: one run on its own can't show that every build stops at the same place
  if (stucks.length < 2 || stucks.some((s) => !s || !s.position)) return false;
  const a = stucks[0];
  return stucks.every((s) => s.sequence === a.sequence && dist3(s.position, a.position) <= kit.n.route_fault_m);
}

/**
 * The movement measure's spots and its "nothing traps the player" clause (measured[1] and [2]) for one
 * g14-spots-* run: every spot reached with each verb, and every walk back arrives; and no bot-stuck unless it is
 * a route fault across the set of builds (`peers`: the same sequence's runs in every other build), which sets the
 * run aside and fails nothing. Feeds: a spot not reached, or its walk back not arriving, fails the item of the
 * verbs that way uses (verbItem, passVerbs); a run that ends with the bot stuck fails K05, and the spot its plan
 * was on (the bot's plan is spots:<spot>:<pass>) counts as not reached, or as not back on a leg of the way back.
 * The probe writes the spots' results when the sequence ends, so a stuck run's other spots aren't judged.
 */
export function g14Spots(run, kit, g14, device, peers = []) {
  const fails = [];
  const items = [];
  const fail = (msg, verbs) => {
    fails.push(msg);
    for (const v of verbs) items.push(verbItem(v, device));
  };
  const stuck = botStuck(run);
  const info = {};
  if (stuck) {
    const all = [stuck, ...peers.map(botStuck)];
    if (routeFault(all, kit)) return { ...measured('G14 spots', [], []), setAside: true, info: { route_fault: stuck } };
    fails.push(`bot-stuck at ${cut(stuck.position)} on ${stuck.leg}`);
    items.push(K.walk);
    const m = /^spots:([^:]+):(.+)$/.exec(stuck.plan ?? '');
    const spot = m ? g14.spots.find((s) => s.id === m[1]) : null;
    if (spot) {
      const pass = m[2] === 'walk' || m[2] === 'run' ? m[2] : 'verbs';
      const way = passVerbs(spot, device, pass);
      const back = /^back /.test(stuck.leg ?? '') || stuck.leg === 'climb-down';
      if (back) fail(`${spot.id} (${pass}): the walk back didn't arrive (the bot stuck on it)`, way.back);
      else fail(`${spot.id} (${pass}): not reached (the bot stuck on the way)`, way.there);
      info.stuck_spot = { spot: spot.id, pass, back };
    } else info.stuck_spot = null;
    return { ...measured('G14 spots', fails, items, info), setAside: false };
  }
  const spots = run.endLine?.summary?.spots ?? [];
  for (const sp of g14.spots) {
    const verbs = sp.verbs?.[device] ?? [];
    if (!verbs.length) continue;
    const got = spots.filter((x) => x.spot === sp.id);
    if (!got.length) fail(`${sp.id}: not tried`, verbs);
    for (const g of got) {
      const way = passVerbs(sp, device, g.pass);
      if (!g.reached) fail(`${sp.id} (${g.pass}): not reached`, way.there);
      if (!g.back_arrived) fail(`${sp.id} (${g.pass}): the walk back didn't arrive`, way.back);
    }
  }
  return { ...measured('G14 spots', fails, items, info), setAside: false };
}

// ---- the contact measure (feel.measures.list[G15-contact]) ------------------------------------------------------

/**
 * The contact measure over one run (measured[0]; §9.3, gap 59): no vis point more than contact_mm inside a scene
 * shape, and grounded feet no more than contact_mm under the surface a ray straight down from 0.5 m above them
 * meets, leaving out the barrel, the parts that move in play (the bakery's door among them: solids whose moves
 * kit data sets) and the trellis. A frame that breaks either fails K23-hands-and-feet's measured part.
 */
export function g15(run, kit, scene) {
  const tol = kit.n.contact_mm / 1000;
  const left = (s) => s.role === 'trellis' || s.role === 'barrel' || !!s.moves;
  const shapes = scene.solids.filter((s) => !left(s));
  const skipIds = new Set(scene.solids.filter(left).map((s) => s.id));
  const vis = [];
  const feet = [];
  let frames = 0;
  for (const x of run.state) {
    if (!x.s?.player) continue;
    frames++;
    for (const p of x.s.vis_points ?? []) {
      for (const s of shapes) {
        const d = depthIn(s, p);
        if (d > tol) {
          vis.push(`frame ${x.s.frame}: a vis point lies ${(d * 1000).toFixed(1)} mm inside ${s.id}`);
          break;
        }
      }
    }
    if (x.s.player.grounded) {
      const f = x.s.player.position;
      const below = surfaceBelow(scene.solids, f[0], f[2], f[1] + 0.5, skipIds);
      if (below && below.y - f[1] > tol) feet.push(`frame ${x.s.frame}: the feet lie ${((below.y - f[1]) * 1000).toFixed(1)} mm under ${below.solid.id}`);
    }
  }
  return {
    visPoints: measured('G15 vis points', vis.slice(0, 10), [K.contact], { frames, failures: vis.length, left_out: [...skipIds] }),
    feet: measured('G15 feet', feet.slice(0, 10), [K.contact], { frames, failures: feet.length }),
  };
}

// ---- §9.5: render size ---------------------------------------------------------------------------------------

/** The render size (§9.5): at least render_top at the top tier, exactly render_low at the lowest, never changing. */
export function renderSize(run, kit) {
  const n = kit.n;
  const fails = [];
  const sizes = new Set();
  for (const x of run.state) {
    if (!x.s?.render_size) continue;
    const [w, h] = x.s.render_size;
    sizes.add(`${w}x${h}`);
    if (x.s.tier === 'top' && (w < n.render_top_w || h < n.render_top_h)) fails.push(`frame ${x.s.frame}: ${w} × ${h} at the top tier`);
    if (x.s.tier === 'lowest' && (w !== n.render_low_w || h !== n.render_low_h)) fails.push(`frame ${x.s.frame}: ${w} × ${h} at the lowest tier`);
  }
  if (sizes.size > 1) fails.push(`the render size changed: ${[...sizes].join(', ')}`);
  return result('render size', fails.slice(0, 5), { sizes: [...sizes] });
}

// ---- times and places (K10, K14) ----------------------------------------------------------------------------

/** The time between a frame and the one before it, on the page's clock (ms), or 1000/60 when unknown. */
function frameMsAt(run, load, frame) {
  const a = stateAt(run, load, frame);
  const b = stateAt(run, load, frame - 1);
  return a && b ? a.time_ms - b.time_ms : 1000 / 60;
}

/** One frame of tolerance (17 ms, as K10 counts it), or the frame's own length when it took longer. */
const oneFrame = (run, load, frame) => Math.max(17, frameMsAt(run, load, frame));

/**
 * The tolerance for a time between two events on the page's clock: each shows in the first frame drawn after
 * its moment, so each can be up to its own frame late; one frame, or the longer of the two frames.
 */
const framesOf = (run, a, b) => Math.max(oneFrame(run, a.load, a.frame), oneFrame(run, b.load, b.frame));

/**
 * anchor.roost's frame (test_hook.frame): whole millimetres across the ground. The tests' checks only handle
 * an anchor.roost with yaw 0, as the placeholder kit has, and say so otherwise.
 */
function roostFrame(kit) {
  const r = kit.anchors?.['anchor.roost'];
  if (!r) throw new Error('kit data has no anchor.roost');
  if ((r.yaw ?? 0) !== 0) throw new Error(`the e2e checks handle anchor.roost with yaw 0 only, not ${r.yaw}`);
  return r.p;
}
const toRoostMm = (kit, p) => {
  const o = roostFrame(kit);
  return [(p[0] - o[0]) * 1000, (p[2] - o[2]) * 1000];
};
const fromRoostMm = (kit, at) => {
  const o = roostFrame(kit);
  return [o[0] + at.x / 1000, o[1], o[2] + at.z / 1000];
};

/** The angle across the ground between two directions, in degrees (180 when either has no length). */
function angleXZ(a, b) {
  const la = Math.hypot(a[0], a[2]);
  const lb = Math.hypot(b[0], b[2]);
  if (la < 1e-9 || lb < 1e-9) return 180;
  const c = (a[0] * b[0] + a[2] * b[2]) / (la * lb);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

// ---- §9.5: K10, K14 ---------------------------------------------------------------------------------------------

/** A load's events cut at each new roost: the piece's start, each setup and each reset. */
function pieces(run) {
  const out = [];
  for (const L of run.loads) {
    let cur = [];
    for (const e of run.events) {
      if (e.load !== L) continue;
      if (isNewRoost(e) && cur.length) {
        out.push(cur);
        cur = [];
      }
      cur.push(e);
    }
    if (cur.length) out.push(cur);
  }
  return out;
}

/**
 * K10's chalking part (feel.checklist.items[K10-rafi], 1.0.0) over a g1-* or R7 check run: after each perch event,
 * a tally event whose marks and number both equal the Gearlings perched (state() in the perch event's frame)
 * comes within tally_ms, one frame's tolerance added, and before the next perch event; and in no frame do
 * state().tally's marks and number differ. A tally event in the perch event's own frame counts, whichever the
 * build sent first.
 */
export function k10Chalking(run, kit) {
  const n = kit.n;
  const fails = [];
  let perches = 0;
  for (const evs of pieces(run)) {
    const list = evs.filter((e) => e.type === 'perch' || e.type === 'tally');
    const ps = list.filter((e) => e.type === 'perch');
    ps.forEach((p, i) => {
      perches++;
      const s = stateAt(run, p.load, p.frame);
      if (!s?.gearlings) return fails.push(`perch of ${p.gearling} in frame ${p.frame}: no state() in its frame`);
      const want = s.gearlings.filter((g) => g.state === 'perched').length;
      const next = ps[i + 1];
      const from = list.indexOf(p);
      const upTo = next ? list.indexOf(next) : list.length;
      const sameFrame = list.slice(0, from).filter((e) => e.type === 'tally' && e.frame === p.frame);
      const after = list.slice(from + 1, upTo).filter((e) => e.type === 'tally');
      const ok = [...sameFrame, ...after].find((t) => t.marks === want && t.number === want);
      if (!ok) {
        const late = evs.find((e) => e.type === 'tally' && e.frame >= p.frame && e.marks === want && e.number === want);
        return fails.push(`perch of ${p.gearling} in frame ${p.frame}: no tally event with marks and number ${want} before ${next ? `the next perch event (frame ${next.frame})` : "the piece's end"}${late ? `; it came in frame ${late.frame}` : ''}`);
      }
      const dt = ok.time_ms - p.time_ms;
      if (dt > n.tally_ms + framesOf(run, ok, p)) fails.push(`perch of ${p.gearling} in frame ${p.frame}: the tally event of ${want} came ${dt.toFixed(0)} ms after it (tally_ms ${n.tally_ms})`);
    });
  }
  let differ = 0;
  for (const x of run.state) {
    const t = x.s?.tally;
    if (!t || t.marks === t.number) continue;
    differ++;
    if (differ <= 3) fails.push(`frame ${x.s.frame}: the tally shows ${t.marks} marks and the number ${t.number}`);
  }
  return result('K10 chalking', fails.slice(0, 8), { perches, frames_differ: differ, failures: fails.length });
}

/**
 * K10's timings part (feel.checklist.items[K10-rafi], 1.0.0; audio.counting_chimes.timing, BOC-48) over a g1-* or
 * R7 check run: chime 1 starts chime1_ms after the tally event of the tenth mark, and the cheer cheer_ms after the
 * bell (the events' time_ms), each within one frame.
 */
export function k10Timings(run, kit) {
  const n = kit.n;
  const ten = kit.ids.perches.length;
  const fails = [];
  let counts = 0;
  for (const evs of pieces(run)) {
    const chime1 = evs.find((e) => e.type === 'chime' && e.n === 1);
    if (chime1) {
      counts++;
      const last = evs.find((e) => e.type === 'tally' && e.marks === ten);
      if (!last) fails.push('chime 1 came with no tally event of the tenth mark');
      else {
        const dt = chime1.time_ms - last.time_ms;
        if (Math.abs(dt - n.chime1_ms) > framesOf(run, chime1, last)) fails.push(`chime 1 came ${dt.toFixed(1)} ms after the tally event of the tenth mark, not ${n.chime1_ms}`);
      }
    }
    const bell = evs.find((e) => e.type === 'bell');
    if (bell) {
      const cheer = evs.find((e) => e.type === 'cheer' && evs.indexOf(e) > evs.indexOf(bell));
      if (!cheer) fails.push('no cheer came after the bell');
      else {
        const dt = cheer.time_ms - bell.time_ms;
        if (Math.abs(dt - n.cheer_ms) > framesOf(run, cheer, bell)) fails.push(`the cheer came ${dt.toFixed(1)} ms after the bell, not ${n.cheer_ms}`);
      }
    }
  }
  return result('K10 timings', fails.slice(0, 8), { counts, failures: fails.length });
}

/**
 * K14's measured parts (§9.5, gap 55) for each call of Tassel in a k14-pointing or R5 run: the askWay answer
 * has the goal the route gives (goals, in call order); the where the build passed matches state() in the
 * frame of that event (the player's x and z, and every runaway still lost, within 1 mm of the state's metres
 * × 1000); and the tail points within point_deg, across the ground, of the direction from Tassel to the
 * answer's at for at least 0.5 s in the 3 s after the ask-way event. stepped: the run steps the piece a
 * sixtieth of a second a frame (capture), so its frames count the time, not the page's clock.
 */
export function k14(run, kit, goals, { stepped = false } = {}) {
  const n = kit.n;
  const fails = [];
  const calls = run.events.filter((e) => e.type === 'roost-core-call' && e.call === 'askWay' && e.answer?.ok);
  const asks = evOf(run, 'ask-way');
  if (calls.length !== goals.length) fails.push(`${calls.length} askWay answers for ${goals.length} calls of Tassel`);
  const held = [];
  calls.forEach((c, i) => {
    const tag = `call ${i + 1}`;
    if (goals[i] !== undefined && c.answer.goal !== goals[i]) fails.push(`${tag}: the goal is ${c.answer.goal}, not ${goals[i]}`);
    const s = stateAt(run, c.load, c.frame);
    const w = c.args?.[0];
    if (!s?.player || !w?.player) fails.push(`${tag}: no state or no where at frame ${c.frame}`);
    else {
      const p = toRoostMm(kit, s.player.position);
      if (Math.abs(w.player.x - p[0]) > 1 || Math.abs(w.player.z - p[1]) > 1) fails.push(`${tag}: where has the player at ${w.player.x}, ${w.player.z}; the state at ${p.map((x) => x.toFixed(1)).join(', ')}`);
      const lost = (s.gearlings ?? []).filter((g) => g.state === 'lost');
      for (const g of lost) {
        const q = toRoostMm(kit, g.position);
        const wg = w.lost?.[g.id];
        if (!wg) fails.push(`${tag}: ${g.id} is lost and not in where`);
        else if (Math.abs(wg.x - q[0]) > 1 || Math.abs(wg.z - q[1]) > 1) fails.push(`${tag}: where has ${g.id} at ${wg.x}, ${wg.z}; the state at ${q.map((x) => x.toFixed(1)).join(', ')}`);
      }
      for (const id of Object.keys(w.lost ?? {})) if (!lost.some((g) => g.id === id)) fails.push(`${tag}: where has ${id} lost and the state doesn't`);
    }
    const ev = asks.find((a) => a.load === c.load && a.frame >= c.frame);
    if (!ev) return fails.push(`${tag}: no ask-way event`);
    const at = fromRoostMm(kit, c.answer.at);
    const frames = run.state.filter((x) => x.load === ev.load && x.s?.tassel && x.s.frame >= ev.frame);
    let ms = 0;
    for (let k = 0; k < frames.length; k++) {
      const a = frames[k].s;
      const since = stepped ? ((a.frame - ev.frame) * 1000) / 60 : a.time_ms - ev.time_ms;
      if (since >= 3000) break;
      const b = frames[k + 1]?.s;
      const until = b ? (stepped ? ((b.frame - ev.frame) * 1000) / 60 : b.time_ms - ev.time_ms) : 3000;
      if (angleXZ(a.tassel.tail, geom.sub(at, a.tassel.position)) <= n.point_deg) ms += Math.min(until, 3000) - since;
    }
    held.push(Math.round(ms));
    if (ms < 500) fails.push(`${tag}: the tail pointed within ${n.point_deg}° of the answer for ${Math.round(ms)} ms of the 3 s`);
  });
  return result('K14 pointing', fails.slice(0, 10), { calls: calls.length, held_ms: held });
}

// ---- G2, G3, G5 -------------------------------------------------------------------------------------------------

/** G2's device runs (§9.3): the run reaches done, with its one device. */
export function g2Device(run, device) {
  const fails = [];
  if (!evOf(run, 'done').length) fails.push('the run never reached done');
  const other = [...new Set(run.inputs.map((i) => i.device).filter((d) => d !== device))];
  if (other.length) fails.push(`inputs came from ${other.join(', ')} as well as ${device}`);
  if (!run.inputs.length) fails.push('no inputs were sent');
  return result(`G2 ${device}`, fails, { inputs: run.inputs.length });
}

/** G2's targets (§9.3, gap 39): each touch target at least touch_min_px on both sides, and every offset tap answered. */
export function g2Targets(run, kit) {
  const n = kit.n;
  const g = run.endLine?.summary?.g2_targets;
  if (!g) return result('G2 targets', ['no g2_targets in the summary']);
  const fails = [];
  for (const does of kit.inputs.touch) {
    const s = g.sizes?.[does];
    if (!s) fails.push(`no ${does} target showed`);
    else if (s[0] < n.touch_min_px || s[1] < n.touch_min_px) fails.push(`the ${does} target is ${s[0]} × ${s[1]} px (touch_min_px ${n.touch_min_px})`);
    // the start target goes once the piece starts, so the probe taps it along x alone
    for (const axis of does === 'start' ? ['x'] : ['x', 'y']) {
      const t = (g.taps ?? []).find((x) => x.does === does && x.axis === axis);
      if (!t) fails.push(`no ${does} tap along ${axis}`);
      else if (!t.sent || !t.answered) fails.push(`the ${does} tap ${n.touch_offset_px} px along ${axis} was ${t.sent ? 'not answered' : 'not sent'}`);
    }
  }
  return result('G2 targets', fails, { sizes: g.sizes, taps: (g.taps ?? []).length });
}

/** G3 on g2-pad (§9.3): no camera input was sent, and the run reached done. */
export function g3NoCamera(run, kit) {
  const fails = [];
  const ours = new Set(['start', 'move', ...Object.keys(kit.inputs.keys), ...Object.keys(kit.inputs.pad)]);
  const camera = run.inputs.filter((i) => !ours.has(i.action) || /camera|look|orbit|right/i.test(Object.keys(i.detail ?? {}).join(' ')));
  if (camera.length) fails.push(`${camera.length} input(s) beside the kit's moves and buttons, first ${cut(camera[0], 120)}`);
  if (!evOf(run, 'done').length) fails.push('the run never reached done');
  return result('G3 no camera input', fails, { inputs: run.inputs.length });
}

/** G3 on g3-skip (§9.3, gap 40): the framing's length, Escape during it, a move during it. */
export function g3Skip(run, kit) {
  const n = kit.n;
  const g = run.endLine?.summary?.g3;
  if (!g) return result('G3 skip', ['no g3 in the summary']);
  const fails = [];
  if (!g.whole?.started || !g.whole?.ended) fails.push('the whole framing did not both start and end');
  else {
    if (g.whole.skipped !== false) fails.push('the framing left alone ended as skipped');
    if (!(g.whole.ms <= n.framing_max_ms)) fails.push(`framing-start to framing-end took ${g.whole.ms} ms (framing_max_ms ${n.framing_max_ms})`);
  }
  if (!g.escape?.started || g.escape.skipped !== true) fails.push(`Escape during the framing gave skipped ${g.escape?.skipped}`);
  if (!g.move?.started || !(g.move.moved_m > n.g10_move_m)) fails.push(`a move during the framing moved the player ${g.move?.moved_m} m (g10_move_m ${n.g10_move_m})`);
  return result('G3 skip', fails, g);
}

/** G5's on-screen part (§9.3): every body and the player inside the view in each frame of a phase. */
export function g5OnScreen(run, phase) {
  const start = run.phases.find((p) => p.name === phase && p.edge === 'start');
  const end = run.phases.find((p) => p.name === phase && p.edge === 'end');
  if (!start || !end) return result('G5 on screen', [`no phase ${phase}`]);
  const fails = [];
  let frames = 0;
  for (const x of run.state) {
    if (x.load !== start.load || !x.s?.camera || !x.s.player || x.t < start.t || x.t > end.t) continue;
    frames++;
    const cf = cameraFrame(x.s.camera);
    const inView = (p) => {
      const v = geom.sub(p, cf.o);
      const z = geom.dot(v, cf.f);
      return z > cf.near && Math.abs(geom.dot(v, cf.r)) <= z * cf.tanX && Math.abs(geom.dot(v, cf.u)) <= z * cf.tanY;
    };
    const off = [{ id: 'the player', position: x.s.player.position }, ...(x.s.bodies ?? [])].filter((b) => !inView(b.position)).map((b) => b.id);
    if (off.length) fails.push(`frame ${x.s.frame}: ${off.join(', ')} off screen`);
  }
  if (!frames) fails.push(`no frames in ${phase}`);
  return result('G5 on screen', fails.slice(0, 8), { frames, failures: fails.length });
}
