// The checks the mock build's end-to-end tests judge runs by (kit/harness/DESIGN.md §9.3 and §9.5), read
// from the probe's own streams in a run's folder. They are the tests' own implementations, written from the
// design's words for the gates each fault must fail (§11), since node/report/ predates 0.12 and holds no
// checks of this data model yet; the report unit's checks are what the build-off uses. Each check gives
// { name, pass, fails: string[], info }.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { cameraFrame, depthIn, geom, groundTop, gridPoints, quadPoints, segmentDepth, surfaceBelow, visible } from './scene.mjs';

const STREAMS = ['env', 'graphics', 'frames', 'phases', 'events', 'state', 'inputs', 'loss', 'captions', 'golden', 'log', 'end'];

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

const stateAt = (run, load, frame) => run.byFrame.get(`${load}:${frame}`)?.s ?? null;
const evOf = (run, type) => run.events.filter((e) => e.type === type);
const groundDist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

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
    if (!(fp.min_m >= kit.n.post_min_m)) fails.push(`the walk at the post came within ${fp.min_m} m (post_min_m ${kit.n.post_min_m})`);
  }
  return result('first-play', fails, { first_play: fp });
}

// ---- G1-roost-end-to-end ---------------------------------------------------------------------------------------

/**
 * G1 on one g1-* run: done; perch events fill perch.04 to perch.10 in fill order; the tally ends at 10 and
 * 10; chimes 1 to 10, the bell, the cheer, in order; 10 distinct Gearlings and perches; tally instances; tally
 * events within tally_ms of each perch and before the next; marks = number in every frame; visibility at the
 * framing's last frame and every chime frame (§9.2); stillness from chime 1 to bell.ten's length after the bell.
 */
export function g1(run, kit, scene) {
  const n = kit.n;
  const out = {};
  const states = run.state.filter((x) => x.s && x.s.started);
  const last = states.length ? states[states.length - 1].s : null;
  const perches = evOf(run, 'perch');
  const tallies = evOf(run, 'tally');

  // done
  out.done = result('G1 done', evOf(run, 'done').length || last?.done ? [] : ['the run never reached done']);

  // fill order
  {
    const fails = [];
    const want = kit.ids.perches.slice(3);
    const got = perches.map((e) => e.perch);
    if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`perch events ${cut(got)} are not ${cut(want)}`);
    out.fill = result('G1 fill order', fails);
  }

  // the tally's end
  out.tallyEnd = result('G1 tally end', last && last.tally.marks === 10 && last.tally.number === 10 ? [] : [`the tally ends at ${last?.tally.marks} marks, number ${last?.tally.number}`]);

  // chimes, bell, cheer
  {
    const seq = run.events.filter((e) => ['chime', 'bell', 'cheer'].includes(e.type)).map((e) => (e.type === 'chime' ? `chime.${e.n}` : e.type));
    const want = [...Array.from({ length: 10 }, (_, i) => `chime.${i + 1}`), 'bell', 'cheer'];
    out.order = result('G1 order', JSON.stringify(seq) === JSON.stringify(want) ? [] : [`chimes, bell and cheer came as ${cut(seq)}`]);
  }

  // distinct Gearlings and perches
  {
    const fails = [];
    const perched = (last?.gearlings ?? []).filter((g) => g.state === 'perched');
    const gs = new Set(perched.map((g) => g.id));
    const ps = new Set(perched.map((g) => g.perch));
    if (gs.size !== 10 || ps.size !== 10) fails.push(`${gs.size} distinct Gearlings on ${ps.size} distinct perches at the end`);
    out.distinct = result('G1 distinct', fails);
  }

  // tally instances
  {
    const fails = [];
    for (const x of states) {
      const t = x.s.tally;
      const ids = (t.drawn ?? []).map((d) => d.id);
      const want = Array.from({ length: t.marks }, (_, i) => `tally.${String(i + 1).padStart(2, '0')}`);
      if (JSON.stringify(ids) !== JSON.stringify(want)) {
        fails.push(`frame ${x.s.frame}: tally.drawn is ${cut(ids, 160)} with ${t.marks} marks`);
        if (fails.length > 5) break;
      }
    }
    out.instances = result('G1 tally instances', fails);
  }

  // tally events after each perch
  {
    const fails = [];
    perches.forEach((p, i) => {
      const next = perches[i + 1];
      const want = 3 + i + 1;
      const ok = tallies.some((t) => t.marks === want && t.number === want && t.time_ms >= p.time_ms && t.time_ms - p.time_ms <= n.tally_ms && (!next || t.time_ms <= next.time_ms));
      if (!ok) fails.push(`no tally of ${want} within ${n.tally_ms} ms of the perch event for ${p.gearling} (and before the next)`);
    });
    out.tallyEvents = result('G1 tally events', fails);
  }

  // marks = number in every frame
  {
    const bad = states.filter((x) => x.s.tally.marks !== x.s.tally.number);
    out.marksNumber = result('G1 marks = number', bad.length ? [`marks and number differ in ${bad.length} frame(s), first at frame ${bad[0].s.frame}`] : []);
  }

  // visibility at the framing's last frame and every chime frame
  if (scene) {
    const fails = [];
    const at = [];
    const fe = evOf(run, 'framing-end')[0];
    if (fe) at.push({ why: 'framing', load: fe.load, frame: fe.frame - 1 });
    for (const c of evOf(run, 'chime')) at.push({ why: `chime ${c.n}`, load: c.load, frame: c.frame });
    const area = scene.world.tally_area;
    for (const a of at) {
      const s = stateAt(run, a.load, a.frame);
      if (!s) {
        fails.push(`${a.why}: no state for frame ${a.frame}`);
        continue;
      }
      for (const pb of scene.solids.filter((x) => x.role === 'perch')) {
        // the perch's own Gearling sits on it and is left out with the perch itself: the gate names the
        // things that may not hide it as Tassel, Rafi, the player, the frame or another Gearling
        const own = (s.gearlings ?? []).filter((g) => g.state === 'perched' && g.perch === pb.id).map((g) => g.id);
        const v = visible(scene, s, gridPoints(pb.lo, pb.hi), { exclude: [pb.id, ...own] });
        const share = v.filter(Boolean).length / v.length;
        if (share < n.g1_seen) fails.push(`${a.why}: ${pb.id} ${(share * 100).toFixed(0)}% seen`);
      }
      const gb = scene.world.gearling_box;
      for (const g of (s.gearlings ?? []).filter((x) => x.state === 'perched')) {
        const body = (s.bodies ?? []).find((b) => b.id === g.id);
        if (!body) continue;
        const lo = [0, 1, 2].map((k) => body.position[k] + gb.lo[k]);
        const hi = [0, 1, 2].map((k) => body.position[k] + gb.hi[k]);
        const v = visible(scene, s, gridPoints(lo, hi), { exclude: [g.id] });
        const share = v.filter(Boolean).length / v.length;
        if (share < n.g1_seen) fails.push(`${a.why}: ${g.id} ${(share * 100).toFixed(0)}% seen`);
      }
      for (const m of s.tally.drawn ?? []) {
        const v = visible(scene, s, quadPoints(m.corners));
        const share = v.filter(Boolean).length / v.length;
        if (share < n.g1_seen) fails.push(`${a.why}: ${m.id} ${(share * 100).toFixed(0)}% seen`);
        const inside = m.corners.every((c) => Math.abs(c[0] - area.centre[0]) <= area.w / 2 + 0.01 && Math.abs(c[1] - area.centre[1]) <= area.h / 2 + 0.01 && Math.abs(c[2] - area.centre[2]) <= 0.01);
        if (!inside) fails.push(`${a.why}: ${m.id} lies outside the tally-area`);
      }
    }
    if (!at.length) fails.push('no framing end or chime frames to look at');
    out.seen = result('G1 seen', fails.slice(0, 12), { frames: at.length });
  }

  // stillness: no perched body moves more than 1 mm or 0.1° from chime 1 to bell.ten's length after the bell
  {
    const fails = [];
    const c1 = evOf(run, 'chime').find((c) => c.n === 1);
    const bell = evOf(run, 'bell')[0];
    if (c1 && bell) {
      const until = bell.time_ms + (scene?.world.sound_ms?.['bell.ten'] ?? 0);
      const span = states.filter((x) => x.load === c1.load && x.s.frame >= c1.frame && x.s.time_ms <= until);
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
    out.still = result('G1 still', fails.slice(0, 6));
  }
  return out;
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

/** The soak: one load, no crash, no reload. */
export function g6Soak(run) {
  const fails = [];
  const loads = pageLoads(run);
  if (loads !== 1) fails.push(`${loads} page loads`);
  if (run.endLine?.error) fails.push(`the run ended with ${run.endLine.error}`);
  if (!run.endLine) fails.push('no end line (a crash?)');
  return result('G6 soak', fails, { loads });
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

const FETCH_DIRECTIVES = ['default-src', 'connect-src', 'img-src', 'media-src', 'font-src', 'worker-src', 'script-src', 'style-src', 'child-src', 'frame-src', 'manifest-src', 'object-src', 'prefetch-src', 'script-src-elem', 'script-src-attr', 'style-src-elem', 'style-src-attr'];
const ALLOWED = new Set(["'self'", 'blob:', 'data:']);
const KEYWORDS = new Set(["'unsafe-inline'", "'unsafe-eval'", "'wasm-unsafe-eval'"]);

/** The page source's CSP meta tag (§9.3 G9, gap 42). */
export function g9Csp(html, reportText) {
  const fails = [];
  const report = YAML.parse(reportText);
  const exceptions = new Set(report?.build?.csp_exceptions ?? []);
  const head = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? null;
  if (head === null) return result('G9 CSP', ['no head']);
  const els = [...head.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g)].map((m) => ({ tag: m[1].toLowerCase(), attrs: m[2] }));
  const isCsp = (e) => e.tag === 'meta' && /http-equiv\s*=\s*["']?content-security-policy/i.test(e.attrs);
  const isCharset = (e) => e.tag === 'meta' && /\bcharset\s*=/i.test(e.attrs);
  const first = els.find((e) => !isCharset(e));
  if (!first || !isCsp(first)) fails.push(`the first element of the head after any meta charset is <${first?.tag}>, not the CSP meta tag`);
  const meta = els.find(isCsp);
  const content = meta ? /content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(meta.attrs) : null;
  const csp = content ? (content[1] ?? content[2]).replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"') : null;
  if (!csp) return result('G9 CSP', [...fails, 'no CSP meta tag']);
  const dirs = new Map();
  for (const part of csp.split(';').map((x) => x.trim()).filter(Boolean)) {
    const [name, ...src] = part.split(/\s+/);
    dirs.set(name.toLowerCase(), src);
  }
  const def = dirs.get('default-src');
  if (!def || def.join(' ') !== "'self' blob: data:") fails.push(`default-src is ${def ? def.join(' ') : 'missing'}`);
  for (const [name, src] of dirs) {
    for (const s of src) {
      if (ALLOWED.has(s)) continue;
      if (KEYWORDS.has(s) && exceptions.has(s.replace(/'/g, ''))) continue;
      if (FETCH_DIRECTIVES.includes(name) || s.includes(':') || s === '*' || /\./.test(s)) fails.push(`${name} allows ${s}`);
    }
  }
  return result('G9 CSP', fails, { csp });
}

/** No request to another origin, no CSP violation and no blocked load (the probe's log, the context's guard, the console). */
export function g9Network(run, { blocked = [], consoleLines = [] } = {}) {
  const fails = [];
  const csp = run.log.filter((l) => l.level === 'csp');
  if (csp.length) fails.push(`${csp.length} CSP violation(s): ${cut(csp[0].msg, 200)}`);
  if (blocked.length) fails.push(`${blocked.length} request(s) to other origins: ${cut(blocked, 200)}`);
  const refused = consoleLines.filter((l) => /Refused to|blocked|ERR_BLOCKED/i.test(l));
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
 * the frames, and never 0.
 */
export function g10View(run, kit, scene) {
  const n = kit.n;
  const shares = [];
  for (const x of run.state) {
    if (!x.s?.vis_points?.length || !x.s.camera) continue;
    const v = visible(scene, x.s, x.s.vis_points, { exclude: ['player'] });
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

/** The jumps (BOC-70): a coyote press still jumps, in its next frame; a buffered press jumps on landing. */
export function g10Jumps(run, kit) {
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
  return result('G10 jumps', fails, { jumps: jumps.length });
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

// ---- G14-movement ----------------------------------------------------------------------------------------------

/**
 * The frames neither G14 test runs over (climbs and mantles, §9.3 G14): from the last frame with grounded
 * true before climbing turns true, or before grounded turns false with no jump-start in that grounded
 * stretch, to the next frame with grounded true and climbing false. Gives a Set of `${load}:${frame}`.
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
 * G14's every-frame tests (§9.3, gap 58) over one run: the feet never more than contact_mm inside a solid
 * kit/routes/g14.json lists, in any frame or on the straight line between two frames, with no line across a
 * setup, a reset, a page load, a device loss or a fall, and neither test over a climb or a mantle.
 */
export function g14Frames(run, kit, scene, g14) {
  const n = kit.n;
  const tol = n.contact_mm / 1000;
  const solids = g14.solids.map((s) => scene.byId.get(s.id)).filter(Boolean);
  const fails = [];
  if (solids.length !== g14.solids.length) fails.push(`the scene lacks ${g14.solids.map((s) => s.id).filter((id) => !scene.byId.has(id)).join(', ')}`);
  const skip = climbMantleFrames(run);
  const falls = fallFrames(run);
  // setups and resets: the probe's log times; no line across one
  const breaks = run.log.filter((l) => l.level === 'probe' && (l.msg?.kind === 'setup' || l.msg?.kind === 'reset')).map((l) => ({ load: l.load, t: l.t }));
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
    lines++;
    for (const s of solids) {
      const d = segmentDepth(s, feet, y.s.player.position);
      worst = Math.max(worst, d);
      if (d > tol) fails.push(`frames ${x.s.frame} to ${y.s.frame}: the line between the feet passes ${(d * 1000).toFixed(1)} mm inside ${s.id}`);
    }
  }
  return result('G14 sweep', fails.slice(0, 10), { points, lines, worst_mm: worst * 1000, skipped: skip.size, failures: fails.length });
}

/** G14's below-ground rule: outside a fall, the feet never more than contact_mm under haven-ground's top. */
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
  return result('G14 below the ground', fails.slice(0, 10), { checked, failures: fails.length });
}

/**
 * A run's bot-stuck, if it ended so: { sequence, position, point }. The route-fault rule (§5.6): a bot-stuck
 * at the same point, within route_fault_m, of the same sequence in every build of the set is a route fault.
 */
export function botStuck(run) {
  const e = run.endLine;
  if (!e || e.error !== 'bot-stuck') return null;
  const d = e.summary?.error_detail ?? {};
  return { sequence: e.summary?.sequence ?? d.sequence, position: d.position ?? null, point: d.point ?? null, leg: d.leg ?? null };
}

export function routeFault(stucks, kit) {
  // a set of builds: one run on its own can't show that every build stops at the same place
  if (stucks.length < 2 || stucks.some((s) => !s || !s.position)) return false;
  const a = stucks[0];
  return stucks.every((s) => s.sequence === a.sequence && dist3(s.position, a.position) <= kit.n.route_fault_m);
}

/**
 * G14's spots clause for one g14-spots-* run: every spot reached with each verb, and every walk back arrives;
 * and no bot-stuck unless it is a route fault across the set of builds (`peers`: the same sequence's runs in
 * every other build). A route fault sets the run aside.
 */
export function g14Spots(run, kit, g14, device, peers = []) {
  const fails = [];
  const stuck = botStuck(run);
  if (stuck) {
    const all = [stuck, ...peers.map(botStuck)];
    if (routeFault(all, kit)) return { ...result('G14 spots', []), setAside: true, info: { route_fault: stuck } };
    fails.push(`bot-stuck at ${cut(stuck.position)} on ${stuck.leg}`);
  }
  const spots = run.endLine?.summary?.spots ?? [];
  for (const sp of g14.spots) {
    const verbs = sp.verbs?.[device] ?? [];
    if (!verbs.length) continue;
    const got = spots.filter((x) => x.spot === sp.id);
    if (!got.length) fails.push(`${sp.id}: not tried`);
    for (const g of got) {
      if (!g.reached) fails.push(`${sp.id} (${g.pass}): not reached`);
      if (!g.back_arrived) fails.push(`${sp.id} (${g.pass}): the walk back didn't arrive`);
    }
  }
  return { ...result('G14 spots', fails), setAside: false };
}

// ---- G15-contact -----------------------------------------------------------------------------------------------

/**
 * G15 over one run (§9.3, gap 59): no vis point more than contact_mm inside a scene shape (leaving out the
 * barrel, other moving parts and the trellis), and grounded feet no more than contact_mm under the surface a
 * ray straight down from 0.5 m above them meets.
 */
export function g15(run, kit, scene) {
  const tol = kit.n.contact_mm / 1000;
  const shapes = scene.solids.filter((s) => s.role !== 'trellis' && s.role !== 'barrel');
  const skipIds = new Set(scene.solids.filter((s) => s.role === 'trellis' || s.role === 'barrel').map((s) => s.id));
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
    visPoints: result('G15 vis points', vis.slice(0, 10), { frames, failures: vis.length }),
    feet: result('G15 feet', feet.slice(0, 10), { frames, failures: feet.length }),
  };
}

// ---- §9.5: captions, K13, render size ----------------------------------------------------------------------------

const ORDER = { 'line-end': 0, 'line-start': 1, 'line-pause': 2, 'line-resume': 3 };

/** A new roost: the piece's start, a setup or a reset (each calls createRoost), which starts the piece again. */
const isNewRoost = (e) => e.type === 'roost-core-call' && e.call === 'createRoost';

/**
 * Which line plays in each frame (BOC-51), from the line events in roost-core's order: Map key → { line, variant }.
 * A setup or a reset starts the piece again, so a line still playing then stops at the new roost's first frame,
 * with no line-end (roost-core's old roost is gone); the kit doesn't say this (a spec gap the tests report).
 */
function playing(run) {
  const out = new Map();
  for (const L of run.loads) {
    const evs = run.events.filter((e) => e.load === L && (e.type in ORDER || isNewRoost(e))).sort((a, b) => a.frame - b.frame || (isNewRoost(a) ? -1 : ORDER[a.type]) - (isNewRoost(b) ? -1 : ORDER[b.type]));
    const variants = new Map();
    let now = null;
    let paused = null;
    let k = 0;
    for (const x of run.state.filter((y) => y.load === L && y.s)) {
      while (k < evs.length && evs[k].frame <= x.s.frame) {
        const e = evs[k++];
        if (isNewRoost(e)) {
          now = null;
          paused = null;
        } else if (e.type === 'line-start') {
          variants.set(e.line, e.variant);
          now = e.line;
          paused = null;
        } else if (e.type === 'line-end') {
          if (now === e.line) now = null;
          if (paused === e.line) paused = null;
        } else if (e.type === 'line-pause') {
          if (now === e.line) {
            paused = now;
            now = null;
          }
        } else if (e.type === 'line-resume') {
          now = e.line;
          paused = null;
        }
      }
      out.set(`${L}:${x.s.frame}`, now ? { line: now, variant: variants.get(now) } : null);
    }
  }
  return out;
}

/** The captions check (§9.5, gap 56): when, its style, its box. */
export function captions(run, kit, { innerWidth = 1600, innerHeight = 900 } = {}) {
  const n = kit.n;
  const when = [];
  const style = [];
  const box = [];
  const plays = playing(run);
  const nToFrame = new Map(run.state.filter((x) => x.s).map((x) => [`${x.load}:${x.n}`, x]));
  let shown = 0;
  for (const c of run.captions) {
    const x = nToFrame.get(`${c.load}:${c.n}`);
    if (!x) continue;
    const want = plays.get(`${x.load}:${x.s.frame}`) ?? null;
    const found = (c.found ?? []).filter((f) => f.visible);
    const text = want ? kit.lines[want.line]?.variants?.[want.variant - 1]?.caption : null;
    if (want && (found.length !== 1 || found[0].text !== text)) when.push(`frame ${x.s.frame}: ${found.length} caption(s) while ${want.line} plays`);
    if (!want && found.length) when.push(`frame ${x.s.frame}: a caption shows while no line plays (${cut(found[0].text, 60)})`);
    if (x.s.line && x.s.line.caption !== found.length > 0) when.push(`frame ${x.s.frame}: state().line.caption is ${x.s.line.caption}`);
    for (const f of found) {
      shown++;
      const st = f.style ?? {};
      const exp = {
        color: 'rgb(255, 255, 255)',
        'font-weight': '400',
        'font-size': `${n.caption_font_px}px`,
        'line-height': `${n.caption_line_px}px`,
        'text-align': 'center',
        'background-color': 'rgba(0, 0, 0, 0.6)',
        'padding-top': `${n.caption_pad_y_px}px`,
        'padding-bottom': `${n.caption_pad_y_px}px`,
        'padding-left': `${n.caption_pad_x_px}px`,
        'padding-right': `${n.caption_pad_x_px}px`,
        'box-shadow': 'none',
        'animation-name': 'none',
        opacity: '1',
      };
      for (const [k, v] of Object.entries(exp)) if (st[k] !== v) style.push(`frame ${x.s.frame}: ${k} is ${st[k]}, not ${v}`);
      if (String(st['font-family'] ?? '').split(',')[0].trim().replace(/["']/g, '') !== 'system-ui') style.push(`frame ${x.s.frame}: font-family is ${st['font-family']}`);
      for (const side of ['top', 'right', 'bottom', 'left']) {
        if (st[`border-${side}-width`] !== '0px' && st[`border-${side}-style`] !== 'none') style.push(`frame ${x.s.frame}: a ${side} border`);
      }
      for (const c2 of ['top-left', 'top-right', 'bottom-right', 'bottom-left']) if (st[`border-${c2}-radius`] !== '0px') style.push(`frame ${x.s.frame}: border radius ${st[`border-${c2}-radius`]}`);
      if (st['outline-style'] !== 'none' && st['outline-width'] !== '0px') style.push(`frame ${x.s.frame}: an outline`);
      if (!(st['transition-property'] === 'none' || st['transition-duration'] === '0s')) style.push(`frame ${x.s.frame}: a transition`);
      const [rx, ry, rw, rh] = f.rect;
      if (!f.on_top) box.push(`frame ${x.s.frame}: not on top of the canvas`);
      const wantW = Math.min(f.text_w + 2 * n.caption_pad_x_px, n.caption_max_w_px);
      if (f.lines === 1 && Math.abs(rw - wantW) > 1) box.push(`frame ${x.s.frame}: ${rw} px wide, not ${wantW.toFixed(1)}`);
      if (rw > n.caption_max_w_px + 1) box.push(`frame ${x.s.frame}: wider than ${n.caption_max_w_px} px`);
      if (Math.abs(rx + rw / 2 - innerWidth / 2) > 1) box.push(`frame ${x.s.frame}: its middle is at ${(rx + rw / 2).toFixed(1)}`);
      if (Math.abs(ry + rh - (innerHeight - n.caption_bottom_px)) > 1) box.push(`frame ${x.s.frame}: its bottom is at ${(ry + rh).toFixed(1)}`);
    }
  }
  return {
    when: result('captions when', when.slice(0, 8), { failures: when.length }),
    style: result('captions style', [...new Set(style)].slice(0, 8), { shown }),
    box: result('captions box', [...new Set(box)].slice(0, 8), { shown }),
  };
}

/**
 * K13's quiet part (§9.5, BOC-97): no Tassel line plays while the player jumps (from the jump's start until
 * grounded again), climbs, falls (fall-start to fall-return) or during the count (chime 1 to bell.ten's length
 * after the bell).
 */
export function k13(run, kit, world) {
  const fails = [];
  const plays = playing(run);
  const falls = fallFrames(run);
  const bellMs = world?.sound_ms?.['bell.ten'] ?? 0;
  for (const L of run.loads) {
    const st = run.state.filter((x) => x.load === L && x.s?.player);
    const jumpFrames = new Set(run.events.filter((e) => e.load === L && e.type === 'jump-start').map((e) => e.frame));
    const c1 = run.events.find((e) => e.load === L && e.type === 'chime' && e.n === 1);
    const bell = run.events.find((e) => e.load === L && e.type === 'bell');
    let jumping = false;
    for (let i = 0; i < st.length; i++) {
      const s = st[i].s;
      const prev = i > 0 ? st[i - 1].s : null;
      if (jumpFrames.has(s.frame) || (prev && prev.player.grounded && !s.player.grounded && !s.player.climbing && (s.player.velocity[1] > 0 || jumpFrames.has(s.frame)))) jumping = true;
      else if (s.player.grounded) jumping = false;
      const p = plays.get(`${L}:${s.frame}`);
      const tasselLine = (p && /^line\.tassel\./.test(p.line)) || s.tassel?.speaking === true;
      if (!tasselLine) continue;
      const counting = c1 && s.frame >= c1.frame && (!bell || s.time_ms <= bell.time_ms + bellMs);
      const why = jumping ? 'a jump' : s.player.climbing ? 'a climb' : falls.has(`${L}:${s.frame}`) ? 'a fall' : counting ? 'the count' : null;
      if (why) fails.push(`frame ${s.frame}: a Tassel line plays during ${why}`);
    }
  }
  return result('K13 quiet', fails.slice(0, 8), { failures: fails.length });
}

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

// ---- roost-core's answers and the events they give (G12, K10, K19) ---------------------------------------------

/** The events G12 matches to the roost-core answer that gave them (§9.3, gap 48). */
const SOURCED = new Set(['help-offer', 'offer-declined', 'help-level', 'line-start', 'line-end', 'line-pause', 'line-resume']);

/**
 * Each help or line event's roost-core-call, matched as G12 matches them (§9.3, gap 48): an advance answer's
 * events give help-offer, offer-declined and the line events, matched by type, line or level, and order; a say
 * answer with starts_at set gives the line-start of a line that started at once; a tapTassel answer with
 * climbed true gives a help-level. Gives Map event → { call, at }, at being the piece time the answer gave
 * (ms). An answer given before a new roost gives nothing after it.
 */
function answersOf(run) {
  const out = new Map();
  for (const L of run.loads) {
    let open = [];
    for (const e of run.events) {
      if (e.load !== L) continue;
      if (e.type === 'roost-core-call') {
        const a = e.answer ?? {};
        if (isNewRoost(e)) open = [];
        else if (e.call === 'advance' && Array.isArray(a.events)) {
          for (const g of a.events) if (SOURCED.has(g.type)) open.push({ type: g.type, line: g.line ?? null, level: g.level ?? null, call: e, at: g.at ?? null });
        } else if (e.call === 'say' && a.starts_at !== undefined && a.starts_at !== null) {
          open.push({ type: 'line-start', line: e.args?.[0] ?? null, level: null, call: e, at: a.starts_at });
        } else if (e.call === 'tapTassel' && a.climbed === true) {
          open.push({ type: 'help-level', line: null, level: a.level ?? null, call: e, at: e.t ?? null });
        }
        continue;
      }
      if (!SOURCED.has(e.type)) continue;
      const i = open.findIndex((o) => o.type === e.type && (o.line === null || e.line === undefined || o.line === e.line) && (o.level === null || e.level === undefined || o.level === e.level));
      if (i >= 0) out.set(e, open.splice(i, 1)[0]);
    }
  }
  return out;
}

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

/** A perch's spot from kit data (perch_spots, in the order of ids.perches). */
function perchSpot(kit, perch) {
  const i = (kit.ids?.perches ?? []).indexOf(perch);
  return i >= 0 ? kit.perch_spots?.[i] ?? null : null;
}

// ---- §9.5: K10's timings, K19, K14 -----------------------------------------------------------------------------

const isFoundLine = (line) => /^line\.rafi\.roost\.found-/.test(line ?? '');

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
 * K10's timings part (§9.5; rafi.reactions.when, audio.counting_chimes.timing) over a g1-* or R7 check run:
 * each found line's say call comes found_line_ms after the landed call whose answer named the group (the
 * calls' t); each found line's line-start is within one frame of the roost-core-call that started it, matched
 * as G12 matches events; chime 1 comes chime1_ms after the last found line's line-end, and the cheer's say call
 * cheer_ms after the bell (the events' time_ms); each within one frame.
 */
export function k10Timings(run, kit) {
  const n = kit.n;
  const fails = [];
  const src = answersOf(run);
  let groups = 0;
  let counts = 0;
  for (const evs of pieces(run)) {
    const landed = evs.filter((e) => e.type === 'roost-core-call' && e.call === 'landed' && e.answer?.found);
    const says = evs.filter((e) => e.type === 'roost-core-call' && e.call === 'say' && isFoundLine(e.args?.[0]));
    landed.forEach((l, i) => {
      groups++;
      const s = says[i];
      if (!s) return fails.push(`the ${l.answer.found} group was found at frame ${l.frame}, and no found line was asked for`);
      const dt = s.t - l.t;
      if (Math.abs(dt - n.found_line_ms) > 17) fails.push(`${s.args[0]} was asked for ${dt} ms after the landing, not ${n.found_line_ms}`);
    });
    if (says.length > landed.length) fails.push(`${says.length - landed.length} found line(s) asked for with no group found`);
    for (const e of evs.filter((x) => x.type === 'line-start' && isFoundLine(x.line))) {
      const s = src.get(e);
      if (!s) fails.push(`frame ${e.frame}: no roost-core answer started ${e.line}`);
      else if (Math.abs(e.frame - s.call.frame) > 1) fails.push(`frame ${e.frame}: ${e.line} started ${e.frame - s.call.frame} frames from its ${s.call.call} answer`);
    }
    const chime1 = evs.find((e) => e.type === 'chime' && e.n === 1);
    if (chime1) {
      counts++;
      const lastEnd = evs.filter((e) => e.type === 'line-end' && isFoundLine(e.line) && e.frame <= chime1.frame).at(-1);
      if (!lastEnd) fails.push('chime 1 came with no found line ended before it');
      else {
        const dt = chime1.time_ms - lastEnd.time_ms;
        if (Math.abs(dt - n.chime1_ms) > framesOf(run, chime1, lastEnd)) fails.push(`chime 1 came ${dt.toFixed(1)} ms after the last found line ended, not ${n.chime1_ms}`);
      }
    }
    const bell = evs.find((e) => e.type === 'bell');
    if (bell) {
      const cheer = evs.find((e) => e.type === 'roost-core-call' && e.call === 'say' && e.args?.[0] === 'line.rafi.roost.cheer');
      if (!cheer) fails.push('the cheer was never asked for after the bell');
      else {
        const dt = cheer.time_ms - bell.time_ms;
        if (Math.abs(dt - n.cheer_ms) > framesOf(run, cheer, bell)) fails.push(`the cheer was asked for ${dt.toFixed(1)} ms after the bell, not ${n.cheer_ms}`);
      }
    }
  }
  return result('K10 timings', fails.slice(0, 8), { groups, counts, failures: fails.length });
}

/**
 * K19's measured parts (§9.5, gap 57) over one check run:
 * - no two lines overlap: from a line's line-start up to its line-end, in roost-core's order, no other
 *   line-start comes, a paused line counting as playing until its line-end;
 * - every line plays whole: its spans (line-start or line-resume to line-pause or line-end) add up to its
 *   variant's length_ms within one frame a span. The spans are measured in piece time, from the times
 *   roost-core's answers gave each event (as G12 matches them), so stepped runs are measured too;
 * - the variants take turns: the n-th line-start of a line since the piece's start, a setup or a reset has
 *   variant (n − 1) mod v + 1.
 * A line still playing at a new roost or at the run's end isn't judged whole (the kit doesn't say what a
 * setup does to a line playing; a spec gap the tests report).
 */
export function k19(run, kit) {
  const overlap = [];
  const short = [];
  const turns = [];
  const src = answersOf(run);
  let judged = 0;
  let cutOff = 0;
  for (const evs of pieces(run)) {
    const on = new Map();
    const starts = new Map();
    for (const e of evs) {
      if (!(e.type in ORDER)) continue;
      const at = src.get(e)?.at ?? null;
      const cur = on.get(e.line);
      if (e.type === 'line-start') {
        for (const other of on.keys()) overlap.push(`frame ${e.frame}: ${e.line} starts while ${other} plays`);
        const k = (starts.get(e.line) ?? 0) + 1;
        starts.set(e.line, k);
        const v = kit.lines?.[e.line]?.variants?.length ?? 0;
        if (!v) turns.push(`frame ${e.frame}: ${e.line} isn't in kit-data lines`);
        else if (e.variant !== ((k - 1) % v) + 1) turns.push(`frame ${e.frame}: start ${k} of ${e.line} plays variant ${e.variant}, not ${((k - 1) % v) + 1}`);
        on.set(e.line, { variant: e.variant, from: at, sum: 0, spans: 0, unknown: at === null });
      } else if (!cur) {
        overlap.push(`frame ${e.frame}: a ${e.type} of ${e.line}, which isn't playing`);
      } else if (e.type === 'line-pause' || e.type === 'line-end') {
        if (cur.from !== null && at !== null) {
          cur.sum += at - cur.from;
          cur.spans++;
        } else if (cur.from !== null || e.type === 'line-pause') cur.unknown = true;
        cur.from = null;
        if (e.type === 'line-end') {
          on.delete(e.line);
          judged++;
          const len = kit.lines?.[e.line]?.variants?.[cur.variant - 1]?.length_ms;
          if (cur.unknown) short.push(`frame ${e.frame}: ${e.line} has a line event no roost-core answer gave, so its spans can't be measured`);
          else if (typeof len !== 'number') short.push(`frame ${e.frame}: kit-data has no length_ms for ${e.line} variant ${cur.variant}`);
          else if (Math.abs(cur.sum - len) > 17 * Math.max(1, cur.spans)) short.push(`frame ${e.frame}: ${e.line} played ${Math.round(cur.sum)} ms in ${cur.spans} span(s), not its ${len} ms`);
        }
      } else if (e.type === 'line-resume') {
        if (at === null) cur.unknown = true;
        cur.from = at;
      }
    }
    cutOff += on.size;
  }
  return {
    overlap: result('K19 no overlap', overlap.slice(0, 8), { failures: overlap.length }),
    whole: result('K19 whole', short.slice(0, 8), { judged, cut_off: cutOff, failures: short.length }),
    turns: result('K19 variants', turns.slice(0, 8), { failures: turns.length }),
  };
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

// ---- G2, G3, G5, G12 -------------------------------------------------------------------------------------------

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

/**
 * G12-help-ladder (§9.3, gap 48) on one g12-* run, kind 'ladder', 'merge' or 'decline': every help and line
 * event within g12_frames of the roost-core-call whose answer gave it; in the ladder, levels 2 to 6 once each in
 * order, Tassel within 1 m of the attention answer's perch within 3 s, the tail within 30° of the target's
 * direction at steps and together (in every frame while roost-core has level 5 or 6 lasting, against the last
 * helpTarget answer shown by that frame, outside the 3 s after a call of Tassel, which K14 reads: the kit gives
 * the tail no time to turn to a new target, a spec gap the tests report), and done after together; in merge,
 * one help-level; in decline, offer-declined offer_open_ms after the help-offer and no help-offer for
 * declined_quiet_ms, each within one frame. The tail flick and the scaffold's outline are the lead's, by eye.
 */
export function g12(run, kit, kind) {
  const n = kit.n;
  const fails = [];
  const src = answersOf(run);
  let sourced = 0;
  for (const e of run.events) {
    if (!SOURCED.has(e.type)) continue;
    const s = src.get(e);
    if (!s) fails.push(`frame ${e.frame}: no roost-core answer gave this ${e.type}${e.line ? ` of ${e.line}` : ''}`);
    else {
      sourced++;
      if (Math.abs(e.frame - s.call.frame) > n.g12_frames) fails.push(`frame ${e.frame}: the ${e.type} is ${e.frame - s.call.frame} frames from its ${s.call.call} answer`);
    }
  }
  const levels = evOf(run, 'help-level');
  const info = { levels: levels.map((e) => e.level), sourced };
  if (kind === 'ladder') {
    if (info.levels.join(',') !== '2,3,4,5,6') fails.push(`the help levels came as ${info.levels.join(', ') || 'none'}`);
    const att = run.events.find((e) => e.type === 'roost-core-call' && e.call === 'tapTassel' && e.answer?.climbed && e.answer.level === 2);
    const spot = att?.answer?.perch ? perchSpot(kit, att.answer.perch) : null;
    if (!spot) fails.push('no attention answer named a perch kit data places');
    else {
      const near = run.state.filter((x) => x.load === att.load && x.s?.tassel && x.s.time_ms >= att.time_ms && x.s.time_ms <= att.time_ms + 3000).map((x) => dist3(x.s.tassel.position, spot));
      info.attention_m = near.length ? Math.min(...near) : null;
      if (!near.some((d) => d <= 1)) fails.push(`Tassel didn't come within 1 m of ${att.answer.perch} within 3 s (nearest ${info.attention_m?.toFixed(2)} m)`);
    }
    const steps = levels.find((e) => e.level === 5);
    const together = levels.find((e) => e.level === 6);
    const done = evOf(run, 'done').find((e) => !steps || e.load === steps.load);
    if (steps) {
      const answers = run.events.filter((e) => e.type === 'roost-core-call' && e.call === 'helpTarget' && e.load === steps.load);
      const asks = evOf(run, 'ask-way');
      let judged = 0;
      let off = 0;
      let worst = 0;
      for (const x of run.state) {
        if (x.load !== steps.load || !x.s?.tassel || x.s.frame < steps.frame) continue;
        const lasting = x.s.roost_core?.help?.lasting ?? [];
        if (!lasting.includes(5) && !lasting.includes(6)) continue;
        const t = answers.filter((e) => e.frame <= x.s.frame).at(-1);
        if (!t?.answer?.target?.at) continue;
        if (asks.some((a) => a.load === x.load && x.s.time_ms >= a.time_ms && x.s.time_ms <= a.time_ms + 3000)) continue;
        const ang = angleXZ(x.s.tassel.tail, geom.sub(fromRoostMm(kit, t.answer.target.at), x.s.tassel.position));
        judged++;
        worst = Math.max(worst, ang);
        if (ang > 30) off++;
      }
      Object.assign(info, { tail_frames: judged, tail_worst_deg: worst });
      if (!judged) fails.push('no frame at steps or together had a target to point at');
      if (off) fails.push(`at steps and together the tail pointed more than 30° off its target in ${off} of ${judged} frames (worst ${worst.toFixed(1)}°)`);
    }
    if (!together) fails.push('together never came');
    else if (!done || done.frame < together.frame) fails.push('done did not come after together');
  } else if (kind === 'merge') {
    if (levels.length !== 1) fails.push(`${levels.length} help levels came, not one`);
  } else if (kind === 'decline') {
    const offer = evOf(run, 'help-offer')[0];
    const declined = evOf(run, 'offer-declined')[0];
    if (!offer || !declined) fails.push(offer ? 'no offer-declined came' : 'no help-offer came');
    else {
      const dt = declined.time_ms - offer.time_ms;
      info.declined_after_ms = dt;
      if (Math.abs(dt - n.offer_open_ms) > framesOf(run, declined, offer)) fails.push(`offer-declined came ${dt.toFixed(0)} ms after the help-offer, not ${n.offer_open_ms}`);
      const again = evOf(run, 'help-offer').filter((e) => e.time_ms > declined.time_ms && e.time_ms < declined.time_ms + n.declined_quiet_ms - framesOf(run, e, declined));
      if (again.length) fails.push(`a help-offer came ${(again[0].time_ms - declined.time_ms).toFixed(0)} ms after the decline`);
      const last = run.state.at(-1)?.s?.time_ms ?? 0;
      if (last < declined.time_ms + n.declined_quiet_ms) fails.push(`the run ended ${(last - declined.time_ms).toFixed(0)} ms after the decline, before declined_quiet_ms`);
    }
  }
  return result(`G12 ${kind}`, fails.slice(0, 10), info);
}
