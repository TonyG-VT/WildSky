// Helpers for writing the golden cases by hand (node/tools/cases/*.mjs). Each step helper takes a call's
// arguments and the answer the spec says it must give, worked out by hand from kit/m1-roost.yaml and
// kit/roost-core/DESIGN.md; write-golden.mjs then checks that roost-core gives exactly that answer before it
// writes golden/<name>.json. A snapshot step holds less than a whole answer, and write-golden says so:
//   snap(partial)      a snapshot step; the fields given are checked, and the file gets the whole snapshot
//
// The golden cases make only the calls builds make (roost_core.interface), with offers false (roost_core.rules;
// write-golden refuses any other). adv, silent, tap, target, say and LINE are for the real game's calls (advance,
// tapTassel, helpTarget and say, roost_core.not_called), which only the cases in node/test/real-game/cases/ use:
//   silent(t, quiet)   an advance whose answer isn't compared (null in the file, as logToCase writes it);
//                      checkCases checks that it gives no events and leaves quiet as it was

export const PARTIAL = Symbol('partial');
export const SILENT = Symbol('silent');

export const g = (n) => `gearling.${String(n).padStart(2, '0')}`;
export const p = (n) => `perch.${String(n).padStart(2, '0')}`;
export const HOME = [g(1), g(2), g(3)];
export const RUNAWAYS = [4, 5, 6, 7, 8, 9, 10];
/** The real game's line ids (kit/m1-roost.yaml 0.12.0), for the cases in node/test/real-game/cases/. */
export const LINE = {
  intro: 'line.rafi.roost.intro',
  foundRoof: 'line.rafi.roost.found-roof',
  foundBarrel: 'line.rafi.roost.found-barrel',
  foundGrass: 'line.rafi.roost.found-grass',
  cheer: 'line.rafi.roost.cheer',
  attention: 'line.tassel.roost.attention',
  strategy: 'line.tassel.roost.strategy',
};
export const ROOST = 'anchor.roost';
export const TRELLIS = 'anchor.trellis_bottom';
export const T_MAX = 1_000_000_000;

const xz = (x, z) => ({ x, z });
export { xz };

/** The perch spots the cases use unless they say otherwise: both rows at the same x and z (the rows differ only in height). */
export const PERCH_X = [-1280, -640, 0, 640, 1280];
export const STD_PLACES = Object.freeze({
  roost: xz(0, 0),
  trellis_bottom: xz(-21000, 3000),
  perches: [...PERCH_X, ...PERCH_X].map((x) => xz(x, 0)),
});

/** Where the runaways wait in the cases unless they say otherwise (test values, as DESIGN.md allows). */
export const SPOTS = Object.freeze({
  [g(4)]: xz(-23000, 4000),
  [g(5)]: xz(-24000, 5000),
  [g(6)]: xz(18000, -6000),
  [g(7)]: xz(6000, 24000),
  [g(8)]: xz(7000, 26000),
  [g(9)]: xz(5000, 27000),
  [g(10)]: xz(8000, 25000),
});

const copy = (v) => JSON.parse(JSON.stringify(v));

/** createRoost's options; offers is false at the start and in every setup (roost_core.interface[createRoost]). */
export function create({ t = 0, offers = false, places = STD_PLACES } = {}) {
  return { perchCount: 10, homeAtStart: [...HOME], places: copy(places), t, offers };
}

/** where: the player at (x, z) on `on`, with the positions of the given runaways (numbers or ids). */
export function where(x, z, on = 'ground', lost = [], spots = SPOTS) {
  const out = {};
  for (const n of lost) {
    const id = typeof n === 'number' ? g(n) : n;
    out[id] = { ...spots[id] };
  }
  return { player: { x, z, on }, lost: out };
}

export const step = (call, args, answer) => ({ call, args, answer });
export const reach = () => step('reachRoost', [], { ok: true });
export const follow = (n, order) => step('follow', [g(n)], { ok: true, order });
export const goHome = (pairs) => step('goHome', [], { ok: true, home: pairs.map(([n, k]) => ({ gearling: g(n), perch: p(k) })) });
export const landed = (n, tally, found = null) => step('landed', [g(n)], { ok: true, tally, done: tally === 10, found });
export const ask = (w, goal, point, at) => step('askWay', [w], { ok: true, goal, point, at });
export const refused = (call, args, reason, detail) => step(call, args, detail === undefined ? { ok: false, refused: reason } : { ok: false, refused: reason, detail });
export const snap = (partial = {}) => ({ call: 'snapshot', args: [], answer: { [PARTIAL]: partial } });

// --- the real game's calls, for node/test/real-game/cases/ only -----------------------------------------

/** An event: [at, type, line id or level]. */
function event([at, type, what]) {
  return type === 'offer-declined' || type === 'help-offer' ? { at, type, level: what } : { at, type, line: what };
}
export const adv = (t, quiet, events, next_at) => step('advance', [t, quiet], { ok: true, events: events.map(event), next_at });
export const silent = (t, quiet) => ({ call: 'advance', args: [t, quiet], answer: null, [SILENT]: true });

/** flags: 'merged', 'took', 'climbed', separated by spaces; perch at attention. */
export function tap(w, level, flags = '', perch = null) {
  const f = new Set(flags.split(/\s+/).filter(Boolean));
  for (const k of f) if (!['merged', 'took', 'climbed'].includes(k)) throw new Error(`tap: unknown flag ${k}`);
  return step('tapTassel', [w], { ok: true, level, merged: f.has('merged'), took_offer: f.has('took'), climbed: f.has('climbed'), perch });
}

/** helpTarget: target is null or [goal, point, at, gearling]. */
export function target(w, level, t = null) {
  return step('helpTarget', [w], { ok: true, level, target: t === null ? null : { goal: t[0], point: t[1], at: t[2], gearling: t[3] } });
}

export const say = (line, lengthMs, starts_at, queued) => step('say', [line, lengthMs], { ok: true, starts_at, queued });

/**
 * refused_calls and the refusals snapshot() keeps after these steps, by the logging rule: every call but
 * snapshot is logged, except (for the real game's cases) an accepted advance that gave no events and left
 * quiet as it was.
 */
export function refusalsAfter(steps, { quiet = false } = {}) {
  let seq = 0;
  let q = quiet;
  let count = 0;
  const kept = [];
  for (const s of steps) {
    if (s.call === 'snapshot') continue;
    const a = s.answer;
    if (s.call === 'advance' && (s[SILENT] || (a && a.ok === true))) {
      const newQ = s.args[1];
      const events = s[SILENT] ? [] : a.events;
      if (events.length === 0 && newQ === q) continue;
      seq += 1;
      q = newQ;
      continue;
    }
    seq += 1;
    if (a && a.ok === false) {
      count += 1;
      kept.push({ seq, call: s.call, refused: a.refused });
      if (kept.length > 16) kept.shift();
    }
  }
  return { refused_calls: count, refusals: kept };
}

/** One golden case. */
export function kase({ name, about, covers, create: c, create_throws = null, steps = [] }) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) throw new Error(`case name ${name} must be lower-case words joined by hyphens`);
  if (!about || !Array.isArray(covers) || !covers.length) throw new Error(`case ${name} needs about and covers`);
  if (create_throws !== null && steps.length) throw new Error(`case ${name}: a case whose createRoost throws has no steps`);
  return { format: 'm1-roost-golden/1', name, about, covers, create: c, create_throws, steps };
}
