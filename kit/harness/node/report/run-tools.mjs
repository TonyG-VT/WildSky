// What several gates and checks read the same way from a run's streams (kit/harness/DESIGN.md §9.3, §9.5):
// the roost-core answer each help or line event came from (G12, K10, K19), which line plays in each frame
// (captions, K13), the windows G14 and K13 leave out (falls, climbs and mantles, jumps), the roost frame's
// whole millimetres (K14), and the result records every check gives.

import { PASS, FAIL, LEAD } from './util.mjs';
import { readFileSync } from 'node:fs';
import { stateAt } from './inputs.mjs';

export { PASS, FAIL, LEAD };

/** One check's record (gates/<id>.json: { id, run, result, values, threshold }), plus why it isn't a pass. */
export function check(id, run, result, values = {}, threshold = null, why = null) {
  const out = { id, run: run ? run.id ?? run : null, result, values, threshold };
  if (why) out.why = Array.isArray(why) ? why.slice(0, 12) : why;
  return out;
}

/** A check that passes when `fails` is empty and fails otherwise, listing the first failures. */
export function judged(id, run, fails, values = {}, threshold = null) {
  return check(id, run, fails.length ? FAIL : PASS, { ...values, failures: fails.length }, threshold, fails.length ? fails.slice(0, 12) : null);
}

export const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const groundDist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const isV3 = (v) => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/** The angle across the ground between two directions, in degrees (180 when either has no length). */
export function angleXZ(a, b) {
  const la = Math.hypot(a[0], a[2]);
  const lb = Math.hypot(b[0], b[2]);
  if (la < 1e-9 || lb < 1e-9) return 180;
  const c = (a[0] * b[0] + a[2] * b[2]) / (la * lb);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

export function facingDiff(a, b) {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

// ---- the roost frame (test_hook.frame, roost_core.where) ---------------------------------------------------------

/** anchor.roost's place and turn from kit data (the ground's origin, so [0, 0, 0] and 0 in the kit itself). */
function roostAnchor(kit) {
  const r = kit.anchors?.['anchor.roost'];
  if (!r || !isV3(r.p)) throw new Error('kit data has no anchor.roost');
  return { p: r.p, yaw: ((r.yaw ?? 0) * Math.PI) / 180 };
}

/** A hook-frame point as roost-core's whole millimetres across the ground: [x, z] in anchor.roost's frame. */
export function toRoostMm(kit, p) {
  const { p: o, yaw } = roostAnchor(kit);
  const dx = p[0] - o[0];
  const dz = p[2] - o[2];
  // undo the anchor's turn about +Y (from +Z toward +X)
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [(dx * c - dz * s) * 1000, (dx * s + dz * c) * 1000];
}

/** roost-core's { x, z } (whole mm) as a hook-frame point at the roost's height. */
export function fromRoostMm(kit, at) {
  const { p: o, yaw } = roostAnchor(kit);
  const x = at.x / 1000;
  const z = at.z / 1000;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [o[0] + x * c + z * s, o[1], o[2] - x * s + z * c];
}

/** A perch's spot from kit data (perch_spots, in the order of ids.perches). */
export function perchSpot(kit, perch) {
  const i = (kit.ids?.perches ?? []).indexOf(perch);
  return i >= 0 ? kit.perch_spots?.[i] ?? null : null;
}

// ---- roost-core's answers and the events they give ---------------------------------------------------------------

export const LINE_ORDER = { 'line-end': 0, 'line-start': 1, 'line-pause': 2, 'line-resume': 3 };
export const isLineEvent = (e) => e.type in LINE_ORDER;
/** A new roost: the piece's start, a setup or a reset each call createRoost. */
export const isNewRoost = (e) => e.type === 'roost-core-call' && e.call === 'createRoost';
const SOURCED = new Set(['help-offer', 'offer-declined', 'help-level', 'line-start', 'line-end', 'line-pause', 'line-resume']);
export const isSourced = (e) => SOURCED.has(e.type);

/**
 * Each help or line event's roost-core-call, matched as G12 matches them (§9.3, gap 48): an advance answer's
 * events give help-offer, offer-declined and the line events, matched by type, line or level, and order; a say
 * answer with starts_at set gives the line-start of a line that started at once; a tapTassel answer with
 * climbed true gives a help-level. Gives Map event → { call, at } (at: the piece time the answer gave, ms).
 * An answer given before a new roost gives nothing after it.
 */
export function answersOf(run) {
  const out = new Map();
  for (const L of run.loads) {
    let open = [];
    for (const e of run.events) {
      if (e.load !== L) continue;
      if (e.type === 'roost-core-call') {
        const a = e.answer && typeof e.answer === 'object' ? e.answer : {};
        if (isNewRoost(e)) open = [];
        else if (e.call === 'advance' && Array.isArray(a.events)) {
          for (const g of a.events) if (g && SOURCED.has(g.type)) open.push({ type: g.type, line: g.line ?? null, level: g.level ?? null, call: e, at: typeof g.at === 'number' ? g.at : null });
        } else if (e.call === 'say' && typeof a.starts_at === 'number') {
          open.push({ type: 'line-start', line: e.args?.[0] ?? null, level: null, call: e, at: a.starts_at });
        } else if (e.call === 'tapTassel' && a.climbed === true) {
          open.push({ type: 'help-level', line: null, level: a.level ?? null, call: e, at: typeof e.t === 'number' ? e.t : null });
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

/** A load's events cut at each new roost: the piece's start, each setup and each reset. */
export function pieces(run) {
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
 * Which line plays in each frame (BOC-51): Map `${load}:${frame}` → { line, variant } | null. A line plays from
 * the frame of its line-start or line-resume up to, not including, the frame of its line-end or line-pause;
 * several line events in one frame are taken in roost-core's order (line-end, line-start, line-pause,
 * line-resume). A new roost (setup, reset) stops any line still playing (the kit doesn't say what a setup does
 * to a playing line: a gap the reply lists).
 */
export function playing(run) {
  const out = new Map();
  for (const L of run.loads) {
    const rank = (e) => (isNewRoost(e) ? -1 : LINE_ORDER[e.type]);
    const evs = run.events.filter((e) => e.load === L && typeof e.frame === 'number' && (isLineEvent(e) || isNewRoost(e))).sort((a, b) => a.frame - b.frame || rank(a) - rank(b));
    const variants = new Map();
    let now = null;
    let k = 0;
    for (const x of run.state) {
      if (x.load !== L) continue;
      while (k < evs.length && evs[k].frame <= x.s.frame) {
        const e = evs[k++];
        if (isNewRoost(e)) now = null;
        else if (e.type === 'line-start') {
          variants.set(e.line, e.variant);
          now = e.line;
        } else if (e.type === 'line-end' || e.type === 'line-pause') {
          if (now === e.line) now = null;
        } else if (e.type === 'line-resume') now = e.line;
      }
      out.set(`${L}:${x.s.frame}`, now ? { line: now, variant: variants.get(now) } : null);
    }
  }
  return out;
}

// ---- windows: falls, climbs and mantles, jumps --------------------------------------------------------------------

/** The `${load}:${frame}` keys from each fall-start's frame to its fall-return's (or the load's end). */
export function fallFrames(run) {
  const out = new Set();
  for (const s of run.events) {
    if (s.type !== 'fall-start') continue;
    const r = run.events.find((e) => e.type === 'fall-return' && e.load === s.load && e.frame >= s.frame);
    const end = r ? r.frame : Infinity;
    for (const x of run.state) if (x.load === s.load && x.s.frame >= s.frame && x.s.frame <= end) out.add(`${x.load}:${x.s.frame}`);
  }
  return out;
}

/**
 * The frames neither G14 test runs over (§9.3 G14): from the last frame with grounded true before climbing
 * turns true, or before grounded turns false with no jump-start event in that grounded stretch (a mantle or a
 * step off a ledge), to the next frame with grounded true and climbing false. A take-off after a jump-start in
 * the same grounded stretch belongs to that jump, unless climbing turns true before it lands. Set of keys.
 */
export function climbMantleFrames(run) {
  const skip = new Set();
  for (const L of run.loads) {
    const st = run.state.filter((x) => x.load === L && x.s.player && typeof x.s.player === 'object');
    const jumpFrames = new Set(run.events.filter((e) => e.load === L && e.type === 'jump-start').map((e) => e.frame));
    let stretchStart = null;
    let inJump = false;
    for (let i = 0; i < st.length; i++) {
      const p = st[i].s.player;
      const prev = i > 0 ? st[i - 1].s.player : null;
      if (p.grounded && (!prev || !prev.grounded)) stretchStart = st[i].s.frame;
      const climbStarts = p.climbing && (!prev || !prev.climbing);
      const takeOff = prev && prev.grounded && !p.grounded && !p.climbing;
      if (takeOff) {
        let jumped = false;
        for (let f = stretchStart ?? st[i].s.frame; f <= st[i].s.frame; f++) if (jumpFrames.has(f)) jumped = true;
        if (jumped) {
          inJump = true;
          continue;
        }
      }
      if (inJump && p.grounded && !p.climbing) inJump = false;
      if (!(climbStarts || takeOff)) continue;
      inJump = false;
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

/**
 * The frames in which the player jumps (gap 57; read as G10 reads a jump's start): from the first of
 * grounded turning false, the player starting to move up, or a jump-start event, until grounded is true again.
 * A take-off with no jump-start and no upward speed (a step off a ledge) isn't a jump. Set of keys.
 */
export function jumpFrames(run) {
  const out = new Set();
  for (const L of run.loads) {
    const st = run.state.filter((x) => x.load === L && x.s.player && typeof x.s.player === 'object');
    const starts = new Set(run.events.filter((e) => e.load === L && e.type === 'jump-start').map((e) => e.frame));
    let jumping = false;
    for (let i = 0; i < st.length; i++) {
      const s = st[i].s;
      const prev = i > 0 ? st[i - 1].s : null;
      const up = Array.isArray(s.player.velocity) && s.player.velocity[1] > 0;
      if (starts.has(s.frame)) jumping = true;
      else if (prev && prev.player.grounded && !s.player.grounded && !s.player.climbing && up) jumping = true;
      else if (jumping && s.player.grounded && !starts.has(s.frame)) jumping = false;
      if (jumping) out.add(`${L}:${s.frame}`);
    }
  }
  return out;
}

/** The time between a frame and the one before it on the page's clock (ms), or null. */
export function frameMsAt(run, load, frame) {
  const a = stateAt(run, load, frame);
  const b = stateAt(run, load, frame - 1);
  return a && b && typeof a.time_ms === 'number' && typeof b.time_ms === 'number' ? a.time_ms - b.time_ms : null;
}

/** One frame of tolerance for a time measured on the page's clock at an event's frame: the frame's own length, at least oneMs. */
export function oneFrame(run, e, oneMs) {
  return Math.max(oneMs, frameMsAt(run, e.load, e.frame) ?? oneMs);
}

// ---- the roost --------------------------------------------------------------------------------------------------

/** The groups found as BOC-22 counts them: every Gearling in the group following, going home or perched (roost_core.gearlings). */
export function groupsFound(rc) {
  const by = new Map();
  for (const g of rc?.gearlings ?? []) {
    if (!by.has(g.group)) by.set(g.group, []);
    by.get(g.group).push(g.state);
  }
  return [...by.entries()]
    .filter(([, st]) => st.every((x) => x === 'following' || x === 'going-home' || x === 'perched'))
    .map(([grp]) => grp)
    .sort();
}

export const perchedMap = (s) => Object.fromEntries((s?.gearlings ?? []).filter((g) => g.state === 'perched').map((g) => [g.id, g.perch]).sort());

/** A run's bot-stuck end, if it ended so: { sequence, position, point, leg }. */
export function botStuck(run) {
  const e = run.endLine;
  if (!e || e.error !== 'bot-stuck') return null;
  const d = e.summary?.error_detail ?? {};
  return { sequence: e.summary?.sequence ?? d.sequence ?? run.sequence, position: isV3(d.position) ? d.position : null, point: d.point ?? null, leg: d.leg ?? null };
}

/** The probe's end line as a run fault: null when the run ended well. */
export function endProblem(run) {
  const e = run.endLine;
  if (!e) return 'no end line from the probe';
  if (e.void) return `void: ${String(e.void).slice(0, 200)}`;
  if (e.error) return `error: ${String(e.error).slice(0, 200)}`;
  if (!e.ok) return 'the probe reported not ok';
  return null;
}

// ---- numbers, guards and missing runs -----------------------------------------------------------------------------

/** A number or field kit data lacks: the lead runs m1 kit-data with the current spec. Checks give needs-lead. */
export class KitMissing extends Error {
  constructor(what) {
    super(`kit data has no ${what}: run m1 kit-data with the current spec`);
    this.name = 'KitMissing';
  }
}

/** A spec number from kit data (kit.n). */
export function kn(ctx, name) {
  const v = ctx.kit?.n?.[name];
  if (typeof v !== 'number') throw new KitMissing(`n.${name}`);
  return v;
}

/** One of the harness's working answers (gap-numbers.json). */
export function gn(ctx, name) {
  const v = ctx.g?.[name];
  if (v === undefined) throw new KitMissing(`working answer ${name} in report/gap-numbers.json`);
  return v;
}

const servedCache = new Map();
/**
 * A count the run was made with: a test run shortened by --test-overrides carries its own kit-data.json, and
 * its repetitions are counted against that copy's number (the harness's own tests only); every other run
 * against the kit's.
 */
export function runN(run, ctx, name) {
  const base = kn(ctx, name);
  if (!run?.test || !run.kitPath) return base;
  if (!servedCache.has(run.kitPath)) {
    let n = null;
    try {
      n = JSON.parse(readFileSync(run.kitPath, 'utf8'))?.n ?? null;
    } catch {
      n = null;
    }
    servedCache.set(run.kitPath, n);
  }
  const v = servedCache.get(run.kitPath)?.[name];
  return typeof v === 'number' ? v : base;
}

/**
 * Runs a check function. A missing kit number gives needs-lead; anything the run's data makes throw (hook data
 * missing or malformed, which the build owes) gives a fail that names the error.
 */
export function guard(id, run, fn) {
  try {
    const r = fn();
    return Array.isArray(r) ? r : [r];
  } catch (err) {
    if (err instanceof KitMissing) return [check(id, run, LEAD, {}, null, err.message)];
    return [check(id, run, FAIL, { error: String(err?.message ?? err).slice(0, 300) }, null, `the run's hook data couldn't be read as test_hook's shapes say: ${String(err?.message ?? err).slice(0, 300)}`)];
  }
}

/** A needs-lead record for evidence that isn't there: { id, result, why } where why names exactly what's missing. */
export function missingEvidence(id, what) {
  return { id, run: null, result: LEAD, values: {}, threshold: null, why: what };
}

/** For the checks that feed a checklist item (§9.5): needs-lead becomes fail, keeping why. */
export function noLead(c, note = 'this check feeds a checklist item, which never ends as needs-lead (DESIGN §9.5)') {
  if (c.result !== LEAD) return c;
  const why = Array.isArray(c.why) ? c.why : c.why ? [c.why] : [];
  return { ...c, result: FAIL, why: [...why, note].slice(0, 12) };
}

/** The window's inner size in CSS pixels for a run: run.json window.inner, the env line, or kit data's window. */
export function innerSize(run, kit) {
  const w = run.meta?.window?.inner ?? run.env?.[0]?.inner ?? (kit?.window ? [kit.window.w, kit.window.h] : null);
  return Array.isArray(w) && w.length === 2 ? w : [1600, 900];
}
