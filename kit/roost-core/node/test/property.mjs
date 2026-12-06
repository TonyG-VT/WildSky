// npm run test:property -- [--seed N] [--runs N] [--twin PATH] [--require-twin] [--out DIR] [--survey N] [--width N]
// (kit/roost-core/DESIGN.md, Tests, and Changes during build 9 to 15). npm test runs it with --require-twin.
//
// The twin is test/twin.mjs, written by Kimi from the spec alone (DESIGN.md, Changes during build 9). Each run
// is one random call sequence, legal and illegal calls mixed, made from the seed below (100,000 runs by
// default) and played through roost-core (roost-core.mjs) and the twin. After every call it compares, as JSON
// text:
//   - the answer;
//   - the log entries the call handed to onCall (each roost's number checked on its own, then left out);
//   - the snapshot.
// At the end of each run it compares what replay, logToCase and runCase make of the run's log. In a quarter of
// the runs it also compares what replay and logToCase make of the log with one entry changed (its answer, t, seq
// or roost, or its answer's keys reversed), one entry dropped or made junk, or the createRoost entry dropped,
// changed or given options that throw. Before the runs it compares the exports, runs every golden case through the
// twin and the classic build (roost-core.js, in node:vm), which the runs leave out, and compares what runJob,
// runCase, replay and logToCase give for jobs, cases and logs of the wrong shape.
//
// What the sequences hold: times within 1 ms of 4000, 8000, 10000, 20000 and 90000 ms past a reference (the
// clock, reaching the roost, the last progress, the last tap, an offer opening or closing, the end of the quiet
// spell, a line's end, next_at), and the time ceiling, from roosts made near it; lines whose ends fall on those
// times; quiet switching on and off while lines play, so lines pause and resume; time going backwards; unknown
// ids, out-of-order landings and bad arguments, with extra arguments and keys, -0, throwing getters and proxies,
// and calls made through call(name, args); loggers that are missing or throw; and positions on a 500 mm grid, so
// ties happen. Each sequence starts from nothing, from the roost reached, with runaways following or home (or
// all but one home), after a help climb, with an offer open, or with a Tassel line paused, so the deep states
// (done among them) come up too. The twin's every answer, snapshot and entry is also checked to be plain JSON
// with safe whole numbers (test/api.test.mjs checks roost-core's), the reference snapshot's own sums are
// checked, and in a quarter of the runs every answer, snapshot and entry is scribbled over after it is read, so
// an implementation that hands out its own state would go wrong.
//
// A mismatch is shrunk by fast-check and written as a golden case (m1-roost-golden/1, with roost-core's
// answers, ending with a snapshot step) to ~/ai-runs/harness/roost-core/, or $M1_HOME/roost-core/, or --out.
// --survey N plays N runs without stopping and groups every mismatch it meets by where it differs, with the
// shortest example of each, so a run of fixes can be planned from one pass; --width N sets how many characters
// of each group's example it prints (1500 unless given).
//
// While the twin isn't there (and --require-twin isn't given) it says so and compares roost-core's two builds.
//
// The twin was written for kit/m1-roost.yaml 0.12.0, and it stays as it is (DESIGN.md, Changes during build 15).
// 1.0.0 changed only what the YAML says roost-core is served from: the spec version, start's offers (false now)
// and the setups (at-roost-help is gone). So against a twin whose spec isn't roost-core's, the comparison leaves
// out exactly those: in everything the twin gives, a snapshot's spec (an object whose first two keys are core and
// spec) is read as roost-core's; its spec export isn't compared; and its SETUPS are compared setup by setup for
// roost-core's setups, in roost-core's order, start's offers aside, the twin's other setups being listed as left
// out. Everything else is compared as before: every call, the real game's (advance, tapTassel, helpTarget and say,
// which builds never call: roost_core.not_called) and roosts made with offers true included, since roost-core
// keeps them working for the real game.

import fc from 'fast-check';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOST_CORE_DIR, API_NAMES, asJobCase, compareCase, g, jsonSafeProblems, loadClassic, loadEsm, options, readGolden } from './helpers.mjs';

/** The seed every run of npm test uses. */
const DEFAULT_SEED = 20261102;
const DEFAULT_RUNS = 100000;

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
}

const SEED = Number(arg('--seed', String(DEFAULT_SEED)));
const RUNS = Number(arg('--runs', String(DEFAULT_RUNS)));
const SURVEY = arg('--survey', null) === null ? null : Number(arg('--survey', '0'));
const SURVEY_WIDTH = Number(arg('--width', '1500'));
const TWIN = resolve(arg('--twin', join(ROOST_CORE_DIR, 'test', 'twin.mjs')));
const OUT = resolve(arg('--out', join(process.env.M1_HOME ?? join(homedir(), 'ai-runs', 'harness'), 'roost-core')));
if (!Number.isSafeInteger(SEED) || !Number.isSafeInteger(RUNS) || RUNS < 1 || (SURVEY !== null && !(Number.isSafeInteger(SURVEY) && SURVEY > 0)) || !(Number.isSafeInteger(SURVEY_WIDTH) && SURVEY_WIDTH > 0)) {
  console.error('test:property: --seed, --runs, --survey and --width take whole numbers');
  process.exit(2);
}

const CALLS = ['follow', 'goHome', 'landed', 'snapshot', 'reachRoost', 'advance', 'askWay', 'tapTassel', 'helpTarget', 'say'];
const RUNAWAYS = [4, 5, 6, 7, 8, 9, 10].map(g);
const HOME = [1, 2, 3].map(g);
const T_MAX = 1_000_000_000; // DESIGN.md, Changes during build 1
const POS_LIMIT = 10_000_000; // DESIGN.md, Rules

// --- what a sequence is made of (JSON values only, so a sequence can be written as a golden case) ------------

const w = (arbitrary, weight) => ({ arbitrary, weight });
const GRID = 500;
const coord = fc
  .oneof(w(fc.integer({ min: -8, max: 8 }).map((k) => k * GRID), 30), w(fc.integer({ min: -60, max: 60 }).map((k) => k * GRID), 10), w(fc.constantFrom(POS_LIMIT, -POS_LIMIT), 1));
const xzArb = fc.record({ x: coord, z: coord });
const idArb = fc.oneof(w(fc.constantFrom(...RUNAWAYS), 10), w(fc.constantFrom(...HOME), 1), w(fc.constantFrom('gearling.11', 'gearling.00', 'gearling.4', '', 'GEARLING.04'), 1), w(fc.constantFrom(4, null, true, ['gearling.04'], { id: 'gearling.04' }), 1));
const BASES = [4000, 8000, 10000, 20000, 90000];
const deltaArb = fc.oneof(
  w(fc.tuple(fc.constantFrom(...BASES), fc.integer({ min: -1, max: 1 })).map(([b, d]) => b + d), 6),
  w(fc.constantFrom(0, 1, 16, 17, 100, 500, 1000, 1800, 2600), 3),
  w(fc.constantFrom(-1, -16, -4000), 1),
);
const REFS = ['clock', 'begun', 'progress', 'tap', 'taken', 'offer-open', 'offer-close', 'no-offer-until', 'line-end', 'next-at'];
// (The time ceiling is reached from a roost made near it, so no advance spans a billion ms of offers.)
const timeArb = fc.record({ ref: fc.constantFrom(...REFS), delta: deltaArb });
const quietArb = fc.oneof(w(fc.constantFrom('same', 'same', 'flip', true, false), 30), w(fc.constantFrom(0, 'yes', null), 1));
const TASSEL_LINES = ['line.tassel.roost.attention', 'line.tassel.roost.strategy'];
const RAFI_LINES = ['line.rafi.roost.intro', 'line.rafi.roost.found-roof', 'line.rafi.roost.found-barrel', 'line.rafi.roost.found-grass', 'line.rafi.roost.cheer'];
const lineArb = fc.oneof(
  w(fc.constantFrom(...TASSEL_LINES), 4),
  w(fc.constantFrom(...RAFI_LINES), 4),
  w(fc.constantFrom('line.rafi.roost.nope', 'line.tassel.roost.attention ', 'line.tassel.', ''), 1),
  w(fc.constantFrom(5, null, ['line.rafi.roost.intro']), 1),
);
// A length is a number (good or bad), or {ref, delta}: long enough for the line to end at that time.
const lengthArb = fc.oneof(
  w(fc.constantFrom(1, 16, 600, 1000, 1800, 2400, 2600, 3000, 3999, 4000, 4001, 10000, 20000), 12),
  w(timeArb, 4),
  w(fc.constantFrom(0, -1, 1.5, '1000', null, T_MAX, T_MAX + 1, 2 ** 53), 1),
);
const whereArb = fc.record({
  x: coord,
  z: coord,
  on: fc.oneof(w(fc.constantFrom('ground', 'ground', 'ground', 'roof', 'trellis'), 30), w(fc.constantFrom('sky', null, 'Ground'), 1)),
  lost: fc.array(xzArb, { minLength: 7, maxLength: 7 }),
  drop: fc.oneof(w(fc.constant(null), 8), w(fc.integer({ min: 0, max: 6 }), 1)),
  junk: fc.oneof(w(fc.constant(null), 40), w(fc.constantFrom('lost-list', 'no-player', 'no-lost', 'too-far', 'fraction', 'other-key', 'home-too', 'lost-null', 'on-missing', 'string-x'), 1)),
});
const WEIRD = [null, true, false, 0, 1, -1, 1.5, 9007199254740992, '', 'x', 'gearling.04', 'line.rafi.roost.intro', [], [1], {}, { x: 0, z: 0 }];
const viaArb = fc.oneof(w(fc.constant('direct'), 4), w(fc.constant('call'), 1));
const exoticArb = fc.oneof(w(fc.constant(null), 40), w(fc.constantFrom('extra-args', 'extra-keys', 'minus-zero', 'getter-throws', 'proxy-args', 'not-list', 'no-args'), 1));
const cmdArb = fc.oneof(
  w(fc.record({ k: fc.constant('follow'), id: idArb, via: viaArb, exotic: exoticArb }), 14),
  w(fc.record({ k: fc.constant('goHome'), via: viaArb, exotic: exoticArb }), 6),
  w(fc.record({ k: fc.constant('landed'), head: fc.boolean(), id: idArb, via: viaArb, exotic: exoticArb }), 10),
  w(fc.record({ k: fc.constant('reachRoost'), via: viaArb, exotic: exoticArb }), 2),
  w(fc.record({ k: fc.constant('advance'), time: timeArb, quiet: quietArb, via: viaArb, exotic: exoticArb }), 26),
  w(fc.record({ k: fc.constant('say'), line: lineArb, length: lengthArb, via: viaArb, exotic: exoticArb }), 10),
  w(fc.record({ k: fc.constantFrom('tapTassel', 'askWay', 'helpTarget'), where: whereArb, via: viaArb, exotic: exoticArb }), 18),
  w(fc.record({ k: fc.constant('snapshot'), via: viaArb, exotic: exoticArb }), 1),
  w(fc.record({ k: fc.constant('bad'), name: fc.constantFrom(...CALLS, 'fly', '', 'call', 'createRoost', 'constructor', 'toString', '__proto__', 7, null), args: fc.array(fc.constantFrom(...WEIRD), { maxLength: 3 }) }), 3),
);
const inputArb = fc.record({
  offers: fc.boolean(),
  t: fc.constantFrom(0, 0, 0, 1, 3999, 4000, 90000, T_MAX - 100000, T_MAX),
  roost: xzArb,
  trellis: xzArb,
  perches: fc.array(xzArb, { minLength: 10, maxLength: 10 }),
  broken: fc.oneof(w(fc.constant(null), 60), w(fc.constantFrom('t-negative', 't-fraction', 't-too-big', 'perch-count', 'home-order', 'home-short', 'offers-type', 'far-perch', 'nine-perches', 'no-places', 'oncall-type', 'type-and-range'), 1)),
  logger: fc.oneof(w(fc.constant('normal'), 18), w(fc.constantFrom('none', 'throws'), 1)),
  scribble: fc.oneof(w(fc.constant(false), 3), w(fc.constant(true), 1)),
  tamper: fc.oneof(
    w(fc.constant(null), 3),
    w(fc.record({ kind: fc.constantFrom('answer', 'answer', 'answer', 't', 't', 'seq', 'roost', 'drop', 'head', 'create', 'junk', 'keys'), pick: fc.nat(), value: fc.constantFrom(-1, null, '0', 10, 'big') }), 1),
  ),
  start: fc.record({ kind: fc.constantFrom('none', 'reach', 'reach', 'following', 'some-home', 'nearly-done', 'climb', 'climb', 'offer', 'paused'), n: fc.integer({ min: 1, max: 7 }), cut: fc.integer({ min: 0, max: 7 }) }),
  cmds: fc.array(cmdArb, { minLength: 1, maxLength: 60, size: 'max' }),
});

/** createRoost's options; a few runs break one on purpose. Never holds onCall (each implementation gets its own). */
function optionsOf(input) {
  const o = { perchCount: 10, homeAtStart: [...HOME], places: { roost: input.roost, trellis_bottom: input.trellis, perches: input.perches }, t: input.t, offers: input.offers };
  const b = input.broken;
  if (b === 't-negative') o.t = -1;
  if (b === 't-fraction') o.t = 0.5;
  if (b === 't-too-big') o.t = T_MAX + 1;
  if (b === 'perch-count') o.perchCount = 9;
  if (b === 'home-order') o.homeAtStart = [g(2), g(1), g(3)];
  if (b === 'home-short') o.homeAtStart = [g(1), g(2)];
  if (b === 'offers-type') o.offers = 'true';
  if (b === 'far-perch') o.places = { ...o.places, perches: [...o.places.perches.slice(0, 9), { x: POS_LIMIT + 500, z: 0 }] };
  if (b === 'nine-perches') o.places = { ...o.places, perches: o.places.perches.slice(0, 9) };
  if (b === 'no-places') delete o.places;
  if (b === 'type-and-range') {
    o.perchCount = 11; // a RangeError on its own, but the TypeError below comes first (Changes during build 5)
    o.offers = 1;
  }
  return JSON.parse(JSON.stringify(o));
}

const CLIMB_WHERE = {
  player: { x: 0, z: 2000, on: 'ground' },
  lost: { [g(4)]: { x: -9000, z: 1500 }, [g(5)]: { x: -9500, z: 2000 }, [g(6)]: { x: 8000, z: -3000 }, [g(7)]: { x: 3000, z: 11000 }, [g(8)]: { x: 3500, z: 12000 }, [g(9)]: { x: 2500, z: 12500 }, [g(10)]: { x: 4000, z: 11500 } },
};

/** The calls a sequence starts with, before its random part. */
function startCalls(start, t0, broken) {
  const out = [];
  if (start.kind === 'none') return out;
  out.push(['reachRoost', []]);
  if (start.kind === 'reach') return out;
  // t0 near the ceiling (or broken) leaves no room for the timed starts; they then stay at the roost reached.
  const room = broken === null && t0 + 200000 <= T_MAX;
  if (start.kind === 'climb' && room) {
    // a tap every 4 s, n of them, so the help climbs as far as together; then cut runaways follow
    for (let k = 1; k <= start.n; k++) {
      out.push(['advance', [t0 + 4000 * k, false]]);
      out.push(['tapTassel', [CLIMB_WHERE]]);
    }
    for (const id of RUNAWAYS.slice(0, start.cut)) out.push(['follow', [id]]);
    return out;
  }
  if (start.kind === 'offer' && room) {
    out.push(['advance', [t0 + 20000, false]]); // the first offer, when offers are on
    for (const id of RUNAWAYS.slice(0, start.cut)) out.push(['follow', [id]]);
    return out;
  }
  if (start.kind === 'paused' && room) {
    out.push(['say', [TASSEL_LINES[start.n % 2], 2000 + 500 * start.n]]);
    out.push(['advance', [t0 + 1000, true]]); // the Tassel line pauses
    out.push(['say', [RAFI_LINES[start.cut % 5], 1500]]); // and waits behind it
    return out;
  }
  if (start.kind === 'climb' || start.kind === 'offer' || start.kind === 'paused') return out;
  const n = start.kind === 'following' ? start.n : 7;
  for (const id of RUNAWAYS.slice(0, n)) out.push(['follow', [id]]);
  if (start.kind === 'some-home' || start.kind === 'nearly-done') {
    out.push(['goHome', []]);
    for (const id of RUNAWAYS.slice(0, start.kind === 'some-home' ? start.cut : 6)) out.push(['landed', [id]]);
  }
  return out;
}

/** The time a step names, from roost-core's snapshot just before it. */
function timeOf(s, time) {
  const h = s.help;
  const base = {
    clock: s.t,
    begun: s.begun_at,
    progress: h.last_progress_at ?? s.begun_at,
    tap: h.last_tap_at,
    taken: h.last_offer_taken_at,
    'offer-open': h.offer && h.offer.opened_at,
    'offer-close': h.offer && h.offer.closes_at,
    'no-offer-until': h.no_offer_until,
    'line-end': s.line && s.line.ends_at,
    'next-at': s.next_at,
  }[time.ref];
  return (base ?? s.t) + time.delta;
}

function whereOf(c) {
  const lost = {};
  RUNAWAYS.forEach((id, i) => {
    if (c.drop !== i) lost[id] = c.lost[i];
  });
  const where = { player: { x: c.x, z: c.z, on: c.on }, lost };
  if (c.junk === 'lost-list') where.lost = Object.values(lost);
  if (c.junk === 'no-player') delete where.player;
  if (c.junk === 'no-lost') delete where.lost;
  if (c.junk === 'too-far') where.player.x = POS_LIMIT + 1;
  if (c.junk === 'fraction') where.player.z = 0.5;
  if (c.junk === 'other-key') where.lost['gearling.11'] = { x: 0, z: 0 };
  if (c.junk === 'home-too') where.lost[g(1)] = { x: 0, z: 0 };
  if (c.junk === 'lost-null') where.lost[RUNAWAYS[0]] = null;
  if (c.junk === 'on-missing') delete where.player.on;
  if (c.junk === 'string-x') where.player.x = String(where.player.x);
  return where;
}

/**
 * The concrete call of a step, worked out against roost-core's snapshot just before it:
 * { call, args, via, exotic } with args as plain JSON.
 */
function concrete(cmd, s) {
  const base = { via: cmd.via ?? 'call', exotic: cmd.exotic ?? null };
  switch (cmd.k) {
    case 'follow':
      return { ...base, call: 'follow', args: [cmd.id] };
    case 'goHome':
      return { ...base, call: 'goHome', args: [] };
    case 'landed':
      return { ...base, call: 'landed', args: [cmd.head && s.landing_queue.length ? s.landing_queue[0] : cmd.id] };
    case 'reachRoost':
      return { ...base, call: 'reachRoost', args: [] };
    case 'snapshot':
      return { ...base, call: 'snapshot', args: [] };
    case 'advance': {
      const quiet = cmd.quiet === 'same' ? s.quiet : cmd.quiet === 'flip' ? !s.quiet : cmd.quiet;
      return { ...base, call: 'advance', args: [timeOf(s, cmd.time), quiet] };
    }
    case 'say': {
      const length = cmd.length !== null && typeof cmd.length === 'object' && !Array.isArray(cmd.length) ? timeOf(s, cmd.length) - s.t : cmd.length;
      return { ...base, call: 'say', args: [cmd.line, length] };
    }
    case 'bad':
      return { via: 'call', exotic: null, call: cmd.name, args: cmd.args };
    default:
      return { ...base, call: cmd.k, args: [whereOf(cmd.where)] };
  }
}

/** -0 for every 0 in a JSON value. */
function minusZero(v) {
  if (v === 0) return -0;
  if (Array.isArray(v)) return v.map(minusZero);
  if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, minusZero(x)]));
  return v;
}

/** Extra keys on every object in a JSON value. */
function extraKeys(v) {
  if (Array.isArray(v)) return v.map(extraKeys);
  if (v !== null && typeof v === 'object') return { ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, extraKeys(x)])), extra: 1, y: 7 };
  return v;
}

/** A fresh copy of a step's arguments for one implementation, with its exotic twist. */
function argsFor(step) {
  const args = JSON.parse(JSON.stringify(step.args));
  switch (step.exotic) {
    case 'extra-args':
      return [...args, ...(args.length ? [] : [undefined]), 'extra', { x: 1 }];
    case 'extra-keys':
      return args.map(extraKeys);
    case 'minus-zero':
      return args.map(minusZero);
    case 'getter-throws':
      return args.map((a) =>
        a !== null && typeof a === 'object'
          ? Object.defineProperty(Array.isArray(a) ? [...a] : { ...a }, Array.isArray(a) ? 0 : 'player', {
              enumerable: true,
              get() {
                throw new Error('a getter that throws');
              },
            })
          : a,
      );
    case 'proxy-args':
      return new Proxy(args, {
        get(target, key) {
          if (key === 'length') return target.length;
          throw new Error('a proxy that throws');
        },
      });
    default:
      return args;
  }
}

function invoke(roost, step) {
  const args = argsFor(step);
  if (step.exotic === 'not-list') return roost.call(step.call, step.args.length ? step.args[0] : 'not a list');
  if (step.exotic === 'no-args') return CALLS.includes(step.call) ? roost[step.call]() : roost.call(step.call);
  if (step.exotic === 'proxy-args' || step.via === 'call' || !CALLS.includes(step.call)) return roost.call(step.call, args);
  return roost[step.call](...args);
}

/** A golden case as text, with about and covers (free words, which the spec doesn't fix) kept only as their kinds. */
function caseText(c) {
  const words = typeof c.about === 'string' ? '(words)' : c.about;
  const paths = Array.isArray(c.covers) && c.covers.every((p) => typeof p === 'string') ? '(paths)' : c.covers;
  return text({ ...c, about: words, covers: paths });
}

function text(v) {
  return JSON.stringify(v);
}

/** An output's JSON text as the comparison reads it: the twin's through its read (the header's narrowing). */
function readText(m, t) {
  return m.read ? m.read(t) : t;
}

/** A copy of a JSON value with every object's keys in the reverse order. */
function keysReversed(v) {
  if (Array.isArray(v)) return v.map(keysReversed);
  if (v === null || typeof v !== 'object') return v;
  return Object.fromEntries(Object.keys(v).reverse().map((k) => [k, keysReversed(v[k])]));
}

/** JSON text back to a value, or the text itself when it isn't JSON (a throw or a note). */
function parseOr(t) {
  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
}

/** Overwrites a value an implementation handed out, so one that kept a reference to it goes wrong later. */
function scribble(v, depth = 0) {
  if (depth > 8 || v === null || typeof v !== 'object' || Object.isFrozen(v)) return;
  try {
    if (Array.isArray(v)) {
      for (const x of v) scribble(x, depth + 1);
      v.push('scribbled');
      v.reverse();
      return;
    }
    for (const k of Object.keys(v)) {
      scribble(v[k], depth + 1);
      v[k] = typeof v[k] === 'number' ? v[k] + 12345 : typeof v[k] === 'boolean' ? !v[k] : typeof v[k] === 'string' ? `${v[k]}!` : v[k];
    }
    v.scribbled = true;
  } catch {
    // a value that can't be changed can't be shared wrongly either
  }
}

// --- coverage, so the run shows what the sequences reached -------------------------------------------------

const seen = { runs: 0, calls: 0, created: 0, threw: 0, done: 0, refused: {}, events: {}, levels: {}, merged: 0, tookOffer: 0, paused: 0, found: 0, replayed: 0, tampered: 0 };
function count(answer, s) {
  seen.calls += 1;
  if (answer && answer.ok === false) seen.refused[answer.refused] = (seen.refused[answer.refused] ?? 0) + 1;
  if (answer && Array.isArray(answer.events)) for (const e of answer.events) seen.events[e.type] = (seen.events[e.type] ?? 0) + 1;
  if (answer && answer.merged) seen.merged += 1;
  if (answer && answer.took_offer) seen.tookOffer += 1;
  if (answer && typeof answer.found === 'string') seen.found += 1;
  if (s) {
    seen.levels[s.help.level] = (seen.levels[s.help.level] ?? 0) + 1;
    if (s.line && s.line.ends_at === null) seen.paused += 1;
  }
}

// --- the snapshot's own sums ---------------------------------------------------------------------------------

function snapshotProblems(s) {
  const out = [];
  const perched = s.gearlings.filter((x) => x.state === 'perched').length;
  if (s.tally !== perched) out.push(`tally ${s.tally}, perched ${perched}`);
  if (s.done !== (s.tally === 10)) out.push('done');
  for (const pr of s.perches) {
    const gl = pr.gearling === null ? null : s.gearlings.find((x) => x.id === pr.gearling);
    if (pr.full !== (gl !== null && gl.state === 'perched')) out.push(`${pr.id} full`);
    if (gl && gl.perch !== pr.id) out.push(`${pr.id} and ${gl.id}`);
  }
  const going = s.gearlings.filter((x) => x.state === 'going-home').map((x) => x.id).sort();
  if (text([...s.landing_queue].sort()) !== text(going)) out.push('landing queue');
  if (s.follow_count !== s.gearlings.filter((x) => x.order !== null).length) out.push('follow_count');
  if (s.next_at !== null && s.next_at < s.t) out.push(`next_at ${s.next_at} before t ${s.t}`);
  if (s.line !== null && (s.line.ends_at === null) !== (s.line.remaining_ms !== null)) out.push('a paused line has remaining_ms');
  if (s.line !== null && s.line.ends_at === null && !(s.quiet && s.line.id.startsWith('line.tassel.'))) out.push('only a Tassel line pauses, while quiet');
  // with nothing playing, only a Tassel line held while quiet can wait at the head of the queue
  if (s.line === null && s.line_queue.length && !(s.quiet && s.line_queue[0].id.startsWith('line.tassel.'))) out.push('a queue with no line playing');
  const lasting = s.done || s.help.level < 4 ? [] : [4, 5, 6].filter((l) => l <= s.help.level);
  if (text(s.help.lasting) !== text(lasting)) out.push('lasting');
  if (s.help.offer !== null && (s.help.next_offer_at !== null || s.help.offer.level < 2 || s.done)) out.push('the open offer');
  if (s.help.level < 0 || s.help.level > 6) out.push('level');
  if (s.refusals.length > 16 || s.refusals.length > s.refused_calls) out.push('refusals kept');
  return out;
}

// --- comparing ------------------------------------------------------------------------------------------------

class Mismatch extends Error {
  constructor(info) {
    super(info.message);
    this.info = info;
  }
}

/** The first place two JSON texts differ, as a path such as .help.offer.level (key order counts). */
function firstDiff(aText, bText) {
  let a;
  let b;
  try {
    a = JSON.parse(aText);
    b = JSON.parse(bText);
  } catch {
    return '(not JSON)';
  }
  const walk = (x, y, path) => {
    if (x === y) return null;
    if (Array.isArray(x) && Array.isArray(y)) {
      for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const d = walk(x[i], y[i], `${path}[${i}]`);
        if (d !== null) return d;
      }
      return null;
    }
    if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !Array.isArray(y)) {
      const kx = Object.keys(x);
      const ky = Object.keys(y);
      if (kx.join() !== ky.join()) return `${path} keys ${kx.join(',')} | ${ky.join(',')}`;
      for (const k of kx) {
        const d = walk(x[k], y[k], `${path}.${k}`);
        if (d !== null) return d;
      }
      return null;
    }
    return path || '(top)';
  };
  return walk(a, b, '') ?? '(same JSON, different text)';
}

/** One log entry for comparing: its roost checked against the implementation's own, then left out. */
function entryText(m, e) {
  const t = text(e);
  const lead = `{"roost":${m.roostNo},`;
  if (typeof t === 'string' && t.startsWith(lead)) return readText(m, `{"roost":"(this roost)",${t.slice(lead.length)}`);
  let c;
  try {
    c = JSON.parse(JSON.stringify(e));
  } catch (err) {
    return `an entry that isn't JSON: ${err && err.message}`;
  }
  if (c && typeof c === 'object' && 'roost' in c) {
    if (c.roost === m.roostNo) c.roost = '(this roost)';
  }
  return readText(m, text(c));
}

function check(kind, made, outs, at) {
  for (let k = 1; k < made.length; k++) {
    if (outs[k] !== outs[0]) {
      const path = firstDiff(outs[0], outs[k]);
      throw new Mismatch({
        kind,
        impl: made[k].name,
        step: at.step,
        call: at.call,
        args: at.args,
        path,
        ref: outs[0],
        other: outs[k],
        message: `${kind} of step ${at.step} ${at.call}(${text(at.args ?? []).slice(1, -1).slice(0, 300)}), at ${path}: ${made[0].name} ${outs[0].slice(0, 700)} | ${made[k].name} ${outs[k].slice(0, 700)}`,
      });
    }
  }
}

/** An output as JSON text; for the twin, first checked to be plain JSON with safe whole numbers (roost-core's own
 * builds are checked so in test/api.test.mjs), since JSON text hides -0, NaN and undefined, then read as the
 * header's narrowing says. */
function safeText(m, f) {
  try {
    const v = f();
    const p = m.checkJson ? jsonSafeProblems(v) : [];
    if (p.length) return `not plain JSON with safe whole numbers: ${p.slice(0, 3).join('; ')}`;
    return readText(m, text(v));
  } catch (e) {
    return `threw ${e && e.name}: ${e && e.message}`;
  }
}

// --- one sequence -------------------------------------------------------------------------------------------

/** Runs a sequence through every implementation; throws a Mismatch at the first difference. */
function runSequence(impls, input, record = null) {
  const options = optionsOf(input);
  const made = impls.map((impl) => {
    const m = { ...impl, log: [], raw: [], roost: null, threw: null, roostNo: null };
    // The log keeps a JSON copy of each entry (or a note of why it isn't plain JSON); the entry itself is kept
    // apart, so it can be scribbled over once the call's outputs are read.
    const keep = (e) => {
      const p = m.checkJson ? jsonSafeProblems(e, 'entry') : [];
      m.log.push(p.length ? { not_plain_json: p.slice(0, 3) } : JSON.parse(JSON.stringify(e)));
      m.raw.push(e);
    };
    const onCall =
      input.logger === 'none'
        ? undefined
        : input.logger === 'throws'
          ? (e) => {
              keep(e);
              throw new Error('a logger that throws');
            }
          : keep;
    const opts = JSON.parse(JSON.stringify(options));
    if (onCall !== undefined) opts.onCall = onCall;
    if (input.broken === 'oncall-type') opts.onCall = 'log';
    try {
      m.roost = impl.core.createRoost(opts);
    } catch (e) {
      m.threw = e && e.name ? e.name : String(e);
    }
    return m;
  });
  if (record) {
    record.create = options;
    record.create_throws = made[0].threw;
  }
  // Each implementation's own roost numbers: a roost that was made takes one more than the last numbered roost
  // (Changes during build 5), which only its createRoost entry shows.
  const numbering = [];
  for (const m of made) {
    if (m.roost === null) continue;
    if (input.logger === 'none') {
      m.state.lastRoost = null; // it took a number nobody saw
      continue;
    }
    const e = m.log[0];
    const no = e && typeof e === 'object' ? e.roost : undefined;
    const want = m.state.lastRoost === null ? null : m.state.lastRoost + 1;
    if (!Number.isSafeInteger(no) || no < 1 || (want !== null && no !== want)) numbering.push(`${m.name}: createRoost's entry has roost ${no}, expected ${want ?? 'a whole number from 1'}`);
    m.roostNo = no;
    m.state.lastRoost = Number.isSafeInteger(no) ? no : null;
  }
  check('createRoost', made, made.map((m) => (m.threw === null ? 'made a roost' : `threw ${m.threw}`)), { step: -1, call: 'createRoost', args: [options] });
  seen.runs += 1;
  if (made[0].threw !== null) {
    seen.threw += 1;
    return;
  }
  seen.created += 1;
  if (numbering.length) throw new Mismatch({ kind: 'roost number', impl: numbering.join('; ').split(':')[0], step: -1, call: 'createRoost', path: '.roost', ref: '', other: '', message: numbering.join('; ') });
  check('entries', made, made.map((m) => text(m.log.map((e) => entryText(m, e)))), { step: -1, call: 'createRoost', args: [options] });

  const head = made[0];
  const steps = [...startCalls(input.start, options.t, input.broken).map(([call, args]) => ({ fixed: { call, args, via: 'direct', exotic: null } })), ...input.cmds];
  for (let i = 0; i < steps.length; i++) {
    const before = head.roost.snapshot();
    const step = steps[i].fixed ?? concrete(steps[i], before);
    const at = { step: i, call: step.call, args: step.args };
    const outs = made.map((m) => {
      const n0 = m.log.length;
      let answerObj;
      const answer = safeText(m, () => (answerObj = invoke(m.roost, step)));
      let snapObj;
      const snap = safeText(m, () => (snapObj = m.roost.snapshot()));
      const entries = text(m.log.slice(n0).map((e) => entryText(m, e)));
      if (input.scribble) {
        scribble(answerObj);
        scribble(snapObj);
        for (const e of m.raw.slice(n0)) scribble(e); // the log's own copies stay as given
      }
      return { answer, snap, entries };
    });
    const answer = parseOr(outs[0].answer);
    const snap = parseOr(outs[0].snap);
    if (record) record.steps.push({ call: step.call, args: step.args, exotic: step.exotic, via: step.via, answer, snapshot: snap });
    if (typeof answer === 'string' || typeof snap === 'string') {
      throw new Mismatch({ kind: 'reference', impl: head.name, step: i, call: step.call, args: step.args, path: '', ref: '', other: '', message: `${head.name} itself went wrong at step ${i} ${step.call}: ${String(answer).slice(0, 300)} ${String(snap).slice(0, 300)}` });
    }
    check('answer', made, outs.map((o) => o.answer), at);
    check('entries', made, outs.map((o) => o.entries), at);
    check('snapshot', made, outs.map((o) => o.snap), at);
    count(answer, snap);
    const p = snapshotProblems(snap);
    if (p.length) throw new Mismatch({ kind: 'sums', impl: head.name, step: i, call: step.call, args: step.args, path: p.join('; '), ref: '', other: '', message: `the snapshot after step ${i} ${step.call} doesn't add up: ${p.join('; ')}` });
  }
  if (head.roost.snapshot().done) seen.done += 1;
  if (input.logger !== 'normal') return;

  // The log: one last logged call (so the advances skipped at the end come back), then replay, logToCase and
  // runCase of each implementation's own log.
  const end = { step: steps.length, call: 'fly', args: [] };
  check('end call', made, made.map((m) => {
    const n0 = m.log.length;
    const a = safeText(m, () => m.roost.call('fly', []));
    return `${a} ${text(m.log.slice(n0).map((e) => entryText(m, e)))}`;
  }), end);
  const logs = made.map((m) => JSON.parse(JSON.stringify(m.log)));
  check('replay', made, made.map((m, k) => safeText(m, () => m.core.replay(JSON.parse(JSON.stringify(logs[k]))))), { ...end, call: 'replay' });
  const rep = head.core.replay(JSON.parse(JSON.stringify(logs[0])));
  if (!rep.ok || text(rep.snapshot) !== text(head.roost.snapshot())) {
    throw new Mismatch({ kind: 'replay', impl: head.name, step: steps.length, call: 'replay', path: '.ok', ref: 'ok', other: text(rep.mismatches).slice(0, 600), message: `${head.name}: the log doesn't replay to the same snapshot: ${text(rep.mismatches).slice(0, 600)}` });
  }
  seen.replayed += 1;
  const cases = made.map((m, k) => {
    try {
      return m.core.logToCase(JSON.parse(JSON.stringify(logs[k])), 'property');
    } catch (e) {
      return { threw: `${e && e.name}: ${e && e.message}` };
    }
  });
  check('logToCase', made, cases.map((c, k) => readText(made[k], caseText(c))), { ...end, call: 'logToCase' });
  check('runCase', made, made.map((m, k) => safeText(m, () => m.core.runCase({ name: 'property', create: cases[k].create, steps: cases[k].steps.map((s) => ({ call: s.call, args: s.args })) }))), { ...end, call: 'runCase' });
  const res = head.core.runCase({ name: 'property', create: cases[0].create, steps: cases[0].steps.map((s) => ({ call: s.call, args: s.args })) });
  cases[0].steps.forEach((s, j) => {
    if (s.answer !== null && text(res.answers[j]) !== text(s.answer)) {
      throw new Mismatch({ kind: 'logToCase', impl: head.name, step: j, call: s.call, path: '', ref: text(s.answer), other: text(res.answers[j]), message: `${head.name}: logToCase step ${j} ${s.call}: logged ${text(s.answer)}, runCase ${text(res.answers[j])}` });
    }
  });
  // A log with one entry changed: one answer (on a call that isn't advance), one t (to a time no call can run
  // at: before the clock, past the time ceiling, or not a number), one seq or roost, one entry dropped, one entry
  // made junk (null, {}, only its roost and seq, a call that isn't a string, or args that aren't a list), or one
  // answer's keys put in the reverse order; or its createRoost entry changed (dropped, its seq, answer or t
  // changed) or its options made wrong, so createRoost throws. The implementations' replays must agree; for a
  // changed answer or t, roost-core's replay must report exactly that one entry, and for reversed keys it must
  // give what the log itself gives, since replay compares answers as JSON, in which key order doesn't count.
  const tamper = input.tamper;
  const later = logs[0].map((e, k) => k).filter((k) => k > 0);
  const notAdvance = later.filter((k) => logs[0][k].call !== 'advance');
  const manyKeys = later.filter((k) => Object.keys(logs[0][k].answer).length > 1);
  const pool = tamper === null ? [] : tamper.kind === 'answer' ? notAdvance : tamper.kind === 'keys' ? manyKeys : tamper.kind === 'head' || tamper.kind === 'create' ? [0] : later;
  if (pool.length) {
    const j = pool[tamper.pick % pool.length];
    const v = tamper.value;
    const tampered = logs.map((log) => {
      const copy = JSON.parse(JSON.stringify(log));
      if (tamper.kind === 'answer') copy[j].answer = { ok: false, refused: 'tampered' };
      if (tamper.kind === 't') copy[j].t = v === 10 ? -10 : v === 'big' ? T_MAX + 1 : v;
      if (tamper.kind === 'seq') copy[j].seq = v === 10 || v === 'big' ? copy[j].seq + 10 : v;
      if (tamper.kind === 'roost') copy[j].roost = v === 10 || v === 'big' ? copy[j].roost + 1 : v;
      if (tamper.kind === 'drop') copy.splice(j, 1);
      if (tamper.kind === 'head') {
        if (v === null) copy.splice(0, 1);
        else if (v === 10) copy[0].answer = { ok: false, refused: 'tampered' };
        else if (v === 'big') copy[0].t += 1;
        else copy[0].seq = v;
      }
      if (tamper.kind === 'create') copy[0].args[0].perchCount = typeof v === 'number' ? 9 : '10';
      if (tamper.kind === 'junk') {
        if (v === -1) copy[j] = null;
        else if (v === null) copy[j] = {};
        else if (v === '0') copy[j] = { roost: copy[j].roost, seq: copy[j].seq };
        else if (v === 10) copy[j].call = 7;
        else copy[j].args = 'x';
      }
      if (tamper.kind === 'keys') copy[j].answer = keysReversed(copy[j].answer);
      return copy;
    });
    const what = tamper.kind === 'head' || tamper.kind === 'create' ? `replay with its createRoost entry changed (${tamper.kind}, ${v})` : tamper.kind === 'junk' ? `replay with entry ${j} made junk (${v})` : tamper.kind === 'keys' ? `replay with entry ${j}'s answer keys reversed` : `replay with entry ${j}'s ${tamper.kind === 'drop' ? 'removal' : tamper.kind} changed`;
    check('tampered replay', made, made.map((m, k) => safeText(m, () => m.core.replay(tampered[k]))), { step: steps.length, call: what, args: [] });
    // logToCase of the changed log: the implementations must agree, and roost-core's case must keep the golden
    // case rules: create_throws is what createRoost does with create, and a case whose createRoost throws has no
    // steps (DESIGN.md, Golden case files).
    const tcases = made.map((m, k) => {
      try {
        return m.core.logToCase(JSON.parse(JSON.stringify(tampered[k])), 'property');
      } catch (err) {
        return { threw: `${err && err.name}: ${err && err.message}` };
      }
    });
    check('tampered logToCase', made, tcases.map((c, k) => readText(made[k], caseText(c))), { step: steps.length, call: what.replace('replay', 'logToCase'), args: [] });
    const tc = tcases[0];
    const tr0 = head.core.runCase({ name: 'property', create: tc.create, steps: (tc.steps ?? []).map((s) => ({ call: s.call, args: s.args })) });
    if (tr0.threw !== tc.create_throws || (tc.create_throws !== null && tc.steps.length !== 0)) {
      throw new Mismatch({ kind: 'tampered logToCase', impl: head.name, step: steps.length, call: what.replace('replay', 'logToCase'), path: '.create_throws', ref: String(tr0.threw), other: String(tc.create_throws), message: `${head.name}: ${what.replace('replay', 'logToCase')}: create_throws ${tc.create_throws} with ${tc.steps.length} steps, but createRoost ${tr0.threw === null ? 'returns' : `throws a ${tr0.threw}`}` });
    }
    // A changed t gives exactly one mismatch only where replay puts no advance back before the entry anyway: an
    // accepted advance, or an entry logged at the same t as the one before it.
    const e = logs[0][j];
    const alone = tamper.kind === 't' && v !== 'big' && ((e.call === 'advance' && e.answer.ok === true) || e.t === logs[0][j - 1].t);
    if (tamper.kind === 'answer' || alone) {
      const tr = head.core.replay(tampered[0]);
      if (tr.ok || tr.mismatches.length !== 1 || tr.mismatches[0].seq !== j) {
        throw new Mismatch({ kind: 'tampered replay', impl: head.name, step: steps.length, call: 'replay', path: '', ref: '', other: text(tr.mismatches).slice(0, 600), message: `${head.name}: ${what}: ${text(tr.mismatches).slice(0, 600)}` });
      }
    }
    if (tamper.kind === 'keys') {
      const tr = head.core.replay(tampered[0]);
      if (text(tr) !== text(rep)) {
        throw new Mismatch({ kind: 'tampered replay', impl: head.name, step: steps.length, call: 'replay', path: '', ref: text(rep).slice(0, 300), other: text(tr).slice(0, 600), message: `${head.name}: ${what}: it gave ${text(tr.mismatches).slice(0, 600)}, not what the log itself gives` });
      }
    }
    seen.tampered += 1;
  }
}

// --- the implementations ------------------------------------------------------------------------------------

// The runs compare roost-core (the ES module) with the twin. The classic build joins the exports and golden
// checks below; the runs leave it out, since it is made from the same source and test/orders.test.mjs and the
// golden tests already run it on every case. Without a twin, the runs compare the two builds instead.
const esm = await loadEsm();
const REF = { name: 'roost-core', core: esm, state: { lastRoost: null }, checkJson: false, read: null };
const CLASSIC = { name: 'roost-core.js', core: loadClassic().api, state: { lastRoost: null }, checkJson: false, read: null };
let impls;
let checked;
if (existsSync(TWIN)) {
  const core = await import(pathToFileURL(TWIN).href);
  const twin = { name: 'twin', core, state: { lastRoost: null }, checkJson: true, read: null };
  if (core.spec !== esm.spec) {
    // The header's narrowing. In JSON text a key's quotes can't be inside a string, so this finds the objects whose
    // first two keys are core and spec, with the twin's own version and spec (its snapshots), and nothing else.
    const from = `{"core":${text(core.version)},"spec":${text(core.spec)},`;
    const to = `{"core":${text(core.version)},"spec":${text(esm.spec)},`;
    twin.read = (t) => (typeof t === 'string' ? t.replaceAll(from, to) : t);
  }
  impls = [REF, twin];
  checked = [CLASSIC, twin];
  console.log(`test:property: roost-core against the twin (${TWIN}); seed ${SEED}`);
  if (twin.read) {
    console.log(`test:property: the twin was written for kit/m1-roost.yaml ${core.spec} and roost-core is from ${esm.spec}, so the comparison leaves out what ${esm.spec} changed (DESIGN.md, Changes during build 15): the twin's snapshots' spec is read as ${text(esm.spec)}, its spec export isn't compared, and its SETUPS are compared setup by setup, start's offers aside`);
  }
} else if (process.argv.includes('--require-twin')) {
  console.error(`test:property: the twin isn't there (${TWIN})`);
  process.exit(1);
} else {
  impls = [REF, CLASSIC];
  checked = [CLASSIC];
  console.log(`test:property: the twin isn't there yet (${TWIN}), so this compares roost-core's two builds; seed ${SEED}`);
}

// --- the exports and the golden cases -----------------------------------------------------------------------

let failures = 0;
for (const m of checked) {
  const missing = API_NAMES.filter((k) => !(k in m.core));
  const extra = Object.keys(m.core).filter((k) => !API_NAMES.includes(k) && k !== 'default');
  if (missing.length || extra.length) {
    failures += 1;
    console.log(`  ${m.name}: exports differ: missing ${missing.join(', ') || 'none'}, extra ${extra.join(', ') || 'none'}`);
  }
  for (const k of ['version', 'spec', 'IDS', 'TIMINGS', 'SETUPS']) {
    if (m.read && (k === 'spec' || k === 'SETUPS')) continue; // the narrowing: below
    if (text(m.core[k]) !== text(esm[k])) {
      failures += 1;
      console.log(`  ${m.name}: ${k} differs: ${text(m.core[k]).slice(0, 300)} | roost-core ${text(esm[k]).slice(0, 300)}`);
    }
  }
  if (m.read) {
    const { problems, leftOut } = narrowedSetups(m.core.SETUPS, esm.SETUPS);
    for (const p of problems) console.log(`  ${m.name}: ${p}`);
    failures += problems.length;
    console.log(`test:property: ${m.name}: left out of the comparison: its spec, ${text(m.core.spec)} (roost-core's is ${text(esm.spec)}), as its export and in every snapshot; ${leftOut.join('; ')}`);
  }
}

/**
 * The narrowing's SETUPS check (header): every one of roost-core's setups must be in the twin's, in the same order,
 * with the same keys and calls, and with the same offers but start's. Gives the problems, and what was left out.
 */
function narrowedSetups(twins, ours) {
  const problems = [];
  const leftOut = [];
  if (twins === null || typeof twins !== 'object') return { problems: [`SETUPS is ${text(twins)}`], leftOut };
  const names = Object.keys(ours);
  const shared = Object.keys(twins).filter((k) => names.includes(k));
  if (text(shared) !== text(names)) problems.push(`SETUPS: roost-core's setups, in the twin's order: ${text(shared)} | roost-core ${text(names)}`);
  for (const k of names) {
    const a = twins[k];
    const b = ours[k];
    if (a === null || typeof a !== 'object') {
      if (a === undefined) continue; // reported just above
      problems.push(`SETUPS['${k}'] is ${text(a)}`);
      continue;
    }
    if (text(Object.keys(a)) !== text(Object.keys(b))) problems.push(`SETUPS['${k}'] keys: ${text(Object.keys(a))} | roost-core ${text(Object.keys(b))}`);
    if (text(a.calls) !== text(b.calls)) problems.push(`SETUPS['${k}'].calls: ${text(a.calls)} | roost-core ${text(b.calls)}`);
    if (a.offers !== b.offers) {
      if (k === 'start') leftOut.push(`SETUPS.start.offers, ${text(a.offers)} (roost-core's is ${text(b.offers)})`);
      else problems.push(`SETUPS['${k}'].offers: ${text(a.offers)} | roost-core ${text(b.offers)}`);
    }
  }
  for (const k of Object.keys(twins)) if (!names.includes(k)) leftOut.push(`SETUPS['${k}'], ${text(twins[k])}, a setup roost-core's spec doesn't have`);
  return { problems, leftOut };
}

const golden = readGolden();
const job = { format: 'm1-golden-job/1', id: 'property', cases: golden.map(asJobCase) };
for (const m of checked) {
  let bad = 0;
  for (const c of golden) {
    let problems;
    try {
      const result = m.core.runCase(asJobCase(c));
      problems = compareCase(c, m.read ? JSON.parse(m.read(text(result))) : result);
    } catch (e) {
      problems = [`runCase threw ${e && e.name}: ${e && e.message}`];
    }
    if (problems.length) {
      bad += 1;
      if (bad <= 40) console.log(`  ${m.name}: golden/${c.file}: ${problems.slice(0, 3).join(' / ').slice(0, 900)}`);
    }
  }
  let jobText;
  try {
    jobText = readText(m, text(m.core.runJob(JSON.parse(JSON.stringify(job)))));
  } catch (e) {
    jobText = `threw ${e && e.name}`;
  }
  if (jobText !== text(esm.runJob(JSON.parse(JSON.stringify(job))))) {
    bad += 1;
    console.log(`  ${m.name}: runJob of every golden case differs from roost-core's, at ${firstDiff(text(esm.runJob(JSON.parse(JSON.stringify(job)))), jobText)}`);
  }
  console.log(`test:property: ${m.name}: ${golden.length - Math.min(bad, golden.length)} of ${golden.length} golden cases give every answer${bad ? ` (${bad} problems)` : ''}`);
  failures += bad;
}

// --- jobs, cases and logs of the wrong shape ---------------------------------------------------------------

// runJob, runCase, replay and logToCase given jobs, cases and logs of the wrong shape, which the runs make only some
// of: each implementation must give what roost-core gives, logToCase's about and covers aside (DESIGN.md, Changes
// during build 12 and 14).
function wrongShapes() {
  const out = [];
  const copy = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const junk = [undefined, null, 5, 'x', {}, [], [null], [5], [{}], [{ call: 'createRoost', seq: 0 }], { id: 'j' }, { id: 'j', cases: 5 }, { id: 'j', cases: [null] },
    { id: 7, cases: [{ name: 3, create: null, steps: 'x' }] }, { name: 'a', create: options(), steps: 'x' }, { name: 'a', create: {}, steps: [null, 5, { call: 'follow' }] }];
  for (const fn of ['runJob', 'runCase', 'replay', 'logToCase']) {
    for (const v of junk) out.push([`${fn}(${text(v) ?? 'undefined'})`, (core) => core[fn](copy(v), 'wrong-shape')]);
  }
  const steps = [null, 5, 'x', [], {}, { call: 7 }, { call: 'follow' }, { call: 'follow', args: g(4) }, { call: 'reachRoost', args: null }, { call: 'reachRoost' }, { call: 'nope', args: [] }, { call: 'snapshot' }, { args: [] }];
  out.push(['runCase with steps of the wrong shape', (core) => core.runCase({ name: 'n', create: options(), steps: copy(steps) })]);
  out.push(['runJob with cases and steps of the wrong shape', (core) => core.runJob({ id: 'j', cases: [{ name: 'a', create: options(), steps: copy(steps) }, null, { name: 'b', create: options(), steps: 'x' }, 5] })]);
  // a real log, made once through roost-core, then changed
  const log = [];
  const r = esm.createRoost(options({ onCall: (e) => log.push(e) }));
  r.reachRoost();
  r.follow(g(4));
  r.follow(g(5));
  r.advance(9000, false);
  r.goHome();
  r.landed(g(4));
  r.tapTassel({ player: { x: 0, z: 0, on: 'ground' }, lost: {} });
  r.advance(40000, true);
  r.say(esm.IDS.lines[0], 3000);
  const base = copy(log);
  const entries = [() => null, () => 5, () => 'x', () => [], () => [1], () => ({}), () => ({ roost: base[1].roost }), () => ({ roost: base[1].roost, seq: 2 }),
    () => ({ ...copy(base[2]), args: 'x' }), () => ({ ...copy(base[2]), args: null }), () => ({ ...copy(base[2]), call: 7 }), () => ({ ...copy(base[2]), answer: undefined }),
    () => ({ ...copy(base[2]), t: '0' }), () => ({ ...copy(base[2]), seq: 'two' })];
  for (const make of entries) {
    for (const fn of ['replay', 'logToCase']) {
      out.push([`${fn} with entry 2 = ${text(make()) ?? 'undefined'}`, (core) => { const list = copy(base); list[2] = make(); return core[fn](list, 'wrong-shape'); }]);
      out.push([`${fn} with entry 2 = ${text(make()) ?? 'undefined'} and no roost on the createRoost entry`, (core) => { const list = copy(base); delete list[0].roost; list[2] = make(); return core[fn](list, 'wrong-shape'); }]);
    }
  }
  out.push(['replay with every answer\'s keys reversed', (core) => core.replay(copy(base).map((e, k) => (k === 0 ? e : { ...e, answer: keysReversed(e.answer) })))]);
  out.push(['logToCase with every answer\'s keys reversed', (core) => core.logToCase(copy(base).map((e, k) => (k === 0 ? e : { ...e, answer: keysReversed(e.answer) })), 'wrong-shape')]);
  return out;
}

function shapeText(f, m) {
  try {
    const v = f(m.core);
    return readText(m, v && v.format === 'm1-roost-golden/1' ? caseText(v) : text(v));
  } catch (e) {
    return `threw ${e && e.name}: ${e && e.message}`;
  }
}

const shapes = wrongShapes();
// wrongShapes made one roost through roost-core's page numbering; making one through each other implementation keeps
// their numbers in step, since a replay's roost mismatches name them.
for (const m of checked) m.core.createRoost(options());
for (const m of checked) {
  let bad = 0;
  for (const [what, f] of shapes) {
    const want = shapeText(f, REF);
    const got = shapeText(f, m);
    if (got !== want) {
      bad += 1;
      if (bad <= 20) console.log(`  ${m.name}: ${what}: ${got.slice(0, 400)} | roost-core ${want.slice(0, 400)}`);
    }
  }
  console.log(`test:property: ${m.name}: ${shapes.length - bad} of ${shapes.length} calls with jobs, cases or logs of the wrong shape give what roost-core gives`);
  failures += bad;
}

// --- a survey: every mismatch in N runs, grouped -----------------------------------------------------------

if (SURVEY !== null) {
  const inputs = fc.sample(inputArb, { seed: SEED, numRuns: SURVEY });
  const groups = new Map();
  let clean = 0;
  for (const input of inputs) {
    try {
      runSequence(impls, input);
      clean += 1;
    } catch (e) {
      if (!(e instanceof Mismatch)) throw e;
      const i = e.info;
      const key = `${i.kind} | ${i.impl} | ${String(i.call).replace(/\d+/g, 'N')} | ${String(i.path).replace(/\[\d+\]/g, '[]')}`;
      const g0 = groups.get(key);
      const size = input.cmds.length;
      if (!g0) groups.set(key, { n: 1, size, input, info: i });
      else {
        g0.n += 1;
        if (size < g0.size) Object.assign(g0, { size, input, info: i });
      }
    }
  }
  console.log(`test:property: survey of ${SURVEY} runs (seed ${SEED}): ${clean} clean, ${SURVEY - clean} with a mismatch, in ${groups.size} groups`);
  const sorted = [...groups.entries()].sort((a, b) => b[1].n - a[1].n);
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `survey-seed-${SEED}.json`);
  writeFileSync(file, `${JSON.stringify(sorted.map(([key, v]) => ({ key, n: v.n, message: v.info.message, input: v.input })), null, 1)}\n`);
  for (const [key, v] of sorted) console.log(`  ${v.n} × ${key}\n      ${v.info.message.slice(0, SURVEY_WIDTH)}`);
  console.log(`  each group's shortest input is in ${file}`);
  process.exit(groups.size || failures ? 1 : 0);
}

// --- the run ------------------------------------------------------------------------------------------------

const started = Date.now();
const details = fc.check(
  fc.property(inputArb, (input) => {
    runSequence(impls, input);
  }),
  { seed: SEED, numRuns: RUNS },
);
const seconds = Math.round((Date.now() - started) / 100) / 10;

if (!details.failed) {
  const top = (o) =>
    Object.entries(o)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${v}`)
      .join(', ');
  console.log(`test:property: ${details.numRuns} runs passed in ${seconds} s: ${seen.calls} calls, each compared in ${impls.length} implementations by answer, log entries and the snapshot after it`);
  console.log(`  roosts made ${seen.created}, createRoost threw ${seen.threw}, runs reaching done ${seen.done}, logs replayed ${seen.replayed}, changed logs replayed ${seen.tampered}`);
  console.log(`  refusals: ${top(seen.refused)}`);
  console.log(`  events: ${top(seen.events)}`);
  console.log(`  help levels seen after a call: ${top(seen.levels)}; merged taps ${seen.merged}, offers taken ${seen.tookOffer}, groups found ${seen.found}, calls with a paused line ${seen.paused}`);
  process.exit(failures ? 1 : 0);
}

// A mismatch: run the shrunk sequence again through roost-core alone, to write it as a golden case.
const input = details.counterexample[0];
const record = { create: null, create_throws: null, steps: [] };
let message = details.errorInstance ? details.errorInstance.message : String(details.error);
for (const m of impls) m.state.lastRoost = null;
try {
  runSequence([impls[0]], input, record);
} catch (e) {
  message += ` (and again alone: ${e.message})`;
}
mkdirSync(OUT, { recursive: true });
let n = 1;
let file;
do {
  file = join(OUT, `property-seed-${SEED}-${n}.json`);
  n += 1;
} while (existsSync(file));
const steps = record.steps.map((s) => ({ call: s.call, args: s.args, answer: s.answer }));
const odd = record.steps.filter((s) => s.exotic !== null || s.via === 'call').length;
if (record.steps.length) steps.push({ call: 'snapshot', args: [], answer: record.steps[record.steps.length - 1].snapshot });
const goldenCase = {
  format: 'm1-roost-golden/1',
  name: `property-seed-${SEED}-${n - 1}`,
  about: `found by test:property (seed ${SEED}, path ${details.counterexamplePath}, shrunk ${details.numShrinks} times${odd ? `; ${odd} steps were made with odd arguments or through call(), written here as plain JSON` : ''}${input.logger !== 'normal' ? `; logger ${input.logger}` : ''}): ${message}`.slice(0, 2000),
  covers: ['roost_core.rules'],
  create: record.create,
  create_throws: record.create_throws,
  steps: record.create_throws === null ? steps : [],
};
writeFileSync(file, `${JSON.stringify(goldenCase, null, 1)}\n`);
console.log(`test:property: FAILED after ${details.numRuns} runs (${seconds} s), shrunk ${details.numShrinks} times`);
console.log(`  ${message.slice(0, 2000)}`);
console.log(`  the shrunk sequence, with roost-core's answers, is ${file}`);
console.log(`  to run it again: node test/property.mjs --seed ${SEED} --runs ${RUNS}`);
process.exit(1);
