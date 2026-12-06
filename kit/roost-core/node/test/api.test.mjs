// The API rules (kit/roost-core/DESIGN.md, Rules, API, Snapshot): the exports and their data from the YAML
// (and the real game's numbers, from 0.12.0), no call throws for any argument, every number is a safe integer,
// answers survive a JSON round trip as the same text, answers are fresh objects, keys come in the documented
// order, createRoost throws only TypeError or RangeError, the classic script sets only globalThis.M1RoostCore,
// and with only the calls builds make and offers false, as in M1, the clock and the help and line state never
// move. Every call is tried, the real game's too (advance, tapTassel, helpTarget and say; roost_core.not_called),
// since roost-core keeps them working.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { readSpec } from '../tools/spec.mjs';
import { API_NAMES, JS, g, jsonSafeProblems, lcg, loadBoth, options, p, readGolden } from './helpers.mjs';

const builds = await loadBoth();
const spec = readSpec();

// The real game's numbers (src/real-game.ts; DESIGN.md, API, The real game's numbers): kit/m1-roost.yaml 0.12.0's
// audio.lines.ids and tassel.help timings, which 1.0.0 no longer holds. Written out again here, so a change shows.
const REAL_GAME_LINES = ['line.rafi.roost.intro', 'line.rafi.roost.found-roof', 'line.rafi.roost.found-barrel', 'line.rafi.roost.found-grass', 'line.rafi.roost.cheer', 'line.tassel.roost.attention', 'line.tassel.roost.strategy'];
const REAL_GAME_TIMINGS = { first_cue_ms: 8000, stuck_ms: 20000, offer_open_ms: 10000, declined_quiet_ms: 90000, tap_gap_ms: 4000 };

// --- exports ---------------------------------------------------------------------------------------------

function deepFrozen(v) {
  if (v === null || typeof v !== 'object') return true;
  return Object.isFrozen(v) && Object.keys(v).every((k) => deepFrozen(v[k]));
}

for (const [name, core] of Object.entries(builds)) {
  test(`${name}: version, spec, IDS's ids and groups and SETUPS come from the YAML, IDS.lines and TIMINGS are the real game's, and all are frozen`, () => {
    assert.equal(core.version, '1.0.0');
    assert.equal(core.spec, spec.version);
    const ids = JSON.parse(JSON.stringify(core.IDS));
    assert.deepEqual(Object.keys(ids), ['gearlings', 'perches', 'groups', 'lines']);
    assert.deepEqual(ids.gearlings, spec.gearlings);
    assert.deepEqual(ids.perches, spec.perches);
    assert.deepEqual(ids.groups, spec.groups);
    assert.deepEqual(ids.lines, REAL_GAME_LINES);
    assert.deepEqual(JSON.parse(JSON.stringify(core.TIMINGS)), REAL_GAME_TIMINGS);
    assert.deepEqual(JSON.parse(JSON.stringify(core.SETUPS)), spec.setups);
    for (const [k, s] of Object.entries(core.SETUPS)) assert.equal(s.offers, false, `${k}: offers is false in every setup`);
    for (const k of ['IDS', 'TIMINGS', 'SETUPS']) assert.ok(deepFrozen(core[k]), `${k} is frozen`);
  });

  test(`${name}: SETUPS gives the calls the setup golden cases make, and every setup has one`, () => {
    const setupCases = readGolden().filter((x) => x.name.startsWith('setup-'));
    assert.deepEqual(setupCases.map((c) => c.name.slice('setup-'.length)).sort(), Object.keys(core.SETUPS).sort());
    for (const c of setupCases) {
      const setup = core.SETUPS[c.name.slice('setup-'.length)];
      assert.ok(setup, c.name);
      assert.equal(setup.offers, c.create.offers, `${c.name} offers`);
      const calls = c.steps.slice(0, setup.calls.length).map((s) => [s.call, ...s.args]);
      assert.deepEqual(calls, JSON.parse(JSON.stringify(setup.calls)), c.name);
    }
  });
}

test('the classic script sets only globalThis.M1RoostCore, and freezes it', () => {
  const ctx = vm.createContext({});
  const before = Object.getOwnPropertyNames(ctx);
  vm.runInContext(readFileSync(JS, 'utf8'), ctx);
  const added = Object.getOwnPropertyNames(ctx).filter((k) => !before.includes(k));
  assert.deepEqual(added, ['M1RoostCore']);
  assert.deepEqual(Object.keys(ctx.M1RoostCore).sort(), [...API_NAMES].sort());
  assert.ok(Object.isFrozen(ctx.M1RoostCore));
});

// --- weird arguments -------------------------------------------------------------------------------------

const revoked = Proxy.revocable({}, {});
revoked.revoke();
const cyclic = { player: { x: 0, z: 0, on: 'ground' }, lost: {} };
cyclic.lost.self = cyclic;
cyclic.player.self = cyclic;
const throwingGetter = {
  get player() {
    throw new Error('getter');
  },
  lost: {},
};
const throwingLost = {
  player: { x: 0, z: 0, on: 'ground' },
  lost: {
    get 'gearling.04'() {
      throw new Error('getter');
    },
  },
};
const trapAll = new Proxy(
  {},
  {
    get() {
      throw new Error('trap');
    },
    ownKeys() {
      throw new Error('trap');
    },
    getOwnPropertyDescriptor() {
      throw new Error('trap');
    },
    has() {
      throw new Error('trap');
    },
  },
);
const throwingArray = new Proxy([1, 2], {
  get() {
    throw new Error('trap');
  },
});
const goodWhere = () => ({ player: { x: 0, z: 4000, on: 'ground' }, lost: { [g(4)]: { x: -23000, z: 4000 }, [g(5)]: { x: -24000, z: 5000 }, [g(6)]: { x: 18000, z: -6000 }, [g(7)]: { x: 6000, z: 24000 }, [g(8)]: { x: 7000, z: 26000 }, [g(9)]: { x: 5000, z: 27000 }, [g(10)]: { x: 8000, z: 25000 } } });
const WEIRD = [
  undefined, null, true, false, 0, -0, 1, -1, 7, 1.5, NaN, Infinity, -Infinity, 2 ** 53, -(2 ** 53), 1e9, 1e9 + 1, 4000, 20000,
  '', 'x', 'gearling.04', 'gearling.10', 'gearling.01', 'gearling.11', 'line.tassel.roost.attention', 'line.rafi.roost.intro', 'follow', '__proto__', 'constructor',
  [], [1, 2], {}, Object.create(null), { x: 0, z: 0 }, Symbol('s'), 10n, () => 1, new String('gearling.04'), new Number(5),
  revoked.proxy, cyclic, throwingGetter, throwingLost, trapAll, throwingArray, goodWhere(),
  { player: { x: 0, z: 0, on: 'roof' }, lost: {} }, { player: { x: 10000001, z: 0, on: 'ground' }, lost: {} }, { player: { x: 0, z: 0, on: 'ground' }, lost: [] },
];
const CALLS = ['follow', 'goHome', 'landed', 'snapshot', 'reachRoost', 'advance', 'askWay', 'tapTassel', 'helpTarget', 'say'];

function weirdArgs(rng) {
  const n = rng.int(4);
  const out = [];
  for (let i = 0; i < n; i++) out.push(rng.pick(WEIRD));
  return out;
}

/** A roost in a random state, reached by legal and illegal calls alike. */
function randomRoost(core, rng, extra = {}) {
  const r = core.createRoost(options({ offers: rng.chance(1, 2), ...extra }));
  let t = 0;
  const steps = rng.int(40);
  for (let i = 0; i < steps; i++) {
    const k = rng.int(10);
    if (k === 0) r.reachRoost();
    else if (k === 1) r.follow(g(4 + rng.int(7)));
    else if (k === 2) r.goHome();
    else if (k === 3) {
      const q = r.snapshot().landing_queue;
      if (q.length) r.landed(q[0]);
    } else if (k === 4) {
      t += rng.pick([0, 1, 16, 999, 3999, 4000, 10000, 20000, 90000]);
      r.advance(t, rng.chance(1, 3));
    } else if (k === 5) r.say(rng.pick(core.IDS.lines), 1 + rng.int(5000));
    else if (k === 6) r.tapTassel(goodWhere());
    else if (k === 7) r.askWay(goodWhere());
    else if (k === 8) r.helpTarget(goodWhere());
    else r.call(rng.pick(CALLS), weirdArgs(rng));
  }
  return r;
}

function checkAnswer(a, label) {
  const problems = jsonSafeProblems(a, label);
  assert.deepEqual(problems, [], label);
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(a))), JSON.stringify(a), `${label}: JSON round trip`);
  assert.equal(typeof a.ok === 'boolean' || 'core' in a, true, `${label}: an answer or a snapshot`);
}

/** The snapshot agrees with itself. */
function checkSnapshot(snapshot, label) {
  checkAnswer(snapshot, label);
  const s = JSON.parse(JSON.stringify(snapshot)); // plain arrays of this realm, for the classic build's too
  const perched = s.gearlings.filter((x) => x.state === 'perched').length;
  assert.equal(s.tally, perched, `${label}: tally`);
  assert.equal(s.done, s.tally === 10, `${label}: done`);
  for (const pr of s.perches) {
    const gl = pr.gearling === null ? null : s.gearlings.find((x) => x.id === pr.gearling);
    assert.equal(pr.full, gl !== null && gl.state === 'perched', `${label}: ${pr.id} full`);
    if (gl) assert.equal(gl.perch, pr.id, `${label}: ${pr.id} and its Gearling`);
  }
  const going = s.gearlings.filter((x) => x.state === 'going-home').map((x) => x.id).sort();
  assert.deepEqual([...s.landing_queue].sort(), going, `${label}: landing queue`);
  assert.equal(s.follow_count, s.gearlings.filter((x) => x.order !== null).length, `${label}: follow_count`);
  if (s.next_at !== null) assert.ok(s.next_at >= s.t, `${label}: next_at ${s.next_at} before t ${s.t}`);
  if (s.line !== null) assert.equal(s.line.ends_at === null, s.line.remaining_ms !== null, `${label}: a paused line has remaining_ms`);
  if (s.line !== null && s.line.ends_at === null) assert.ok(s.quiet && s.line.id.startsWith('line.tassel.'), `${label}: only a Tassel line pauses, while quiet`);
  const want = s.done || s.help.level < 4 ? [] : [4, 5, 6].filter((l) => l <= s.help.level);
  assert.deepEqual(s.help.lasting, want, `${label}: lasting`);
  assert.ok(s.refusals.length <= 16 && s.refusals.length <= s.refused_calls, `${label}: refusals kept`);
}

for (const [name, core] of Object.entries(builds)) {
  test(`${name}: no call throws for any argument, and every answer is JSON-safe whole numbers`, () => {
    const rng = lcg(name === 'esm' ? 1 : 2);
    for (let i = 0; i < 1500; i++) {
      const r = randomRoost(core, rng);
      for (let j = 0; j < 6; j++) {
        const call = rng.pick([...CALLS, 'fly', 'call', '', 'toString']);
        const args = weirdArgs(rng);
        let a;
        assert.doesNotThrow(() => {
          a = typeof r[call] === 'function' && CALLS.includes(call) ? r[call](...args) : r.call(call, args);
        }, `${call}(${args.length} args)`);
        checkAnswer(a, `${call}`);
        let b;
        assert.doesNotThrow(() => {
          b = r.call(rng.pick(WEIRD), rng.pick(WEIRD));
        });
        checkAnswer(b, 'call(weird, weird)');
        checkSnapshot(r.snapshot(), `after ${call}`);
      }
    }
  });

  test(`${name}: createRoost throws only TypeError or RangeError, and never for good options`, () => {
    const rng = lcg(name === 'esm' ? 3 : 4);
    const keys = ['perchCount', 'homeAtStart', 'places', 't', 'offers', 'onCall'];
    let typeErrors = 0;
    let rangeErrors = 0;
    for (let i = 0; i < 4000; i++) {
      const o = options();
      const ownPlaces = o.places; // only ever written into while it is still this fresh object, never a WEIRD one
      const n = 1 + rng.int(2);
      for (let j = 0; j < n; j++) {
        const k = rng.pick(keys);
        const v = rng.pick(WEIRD);
        if (rng.chance(1, 3) && k === 'places' && o.places === ownPlaces) ownPlaces[rng.pick(['roost', 'trellis_bottom', 'perches'])] = v;
        else o[k] = v;
      }
      const arg = rng.chance(1, 20) ? rng.pick(WEIRD) : o;
      try {
        core.createRoost(arg);
      } catch (e) {
        assert.ok(e.name === 'TypeError' || e.name === 'RangeError', `threw ${e.name}: ${e.message}`);
        if (e.name === 'TypeError') typeErrors += 1;
        else rangeErrors += 1;
      }
    }
    assert.ok(typeErrors > 100 && rangeErrors > 100, `both kinds seen: ${typeErrors} TypeErrors, ${rangeErrors} RangeErrors`);
    assert.doesNotThrow(() => core.createRoost(options()));
    assert.doesNotThrow(() => core.createRoost(options({ t: 1000000000, onCall: () => {} })));
  });

  test(`${name}: answers and snapshots are fresh objects, and options and arguments are copied`, () => {
    const o = options({ offers: true });
    const r = core.createRoost(o);
    o.places.roost.x = 999; // changing the options afterwards changes nothing
    o.places.perches[7].x = 5000000;
    r.reachRoost();
    const s1 = r.snapshot();
    s1.gearlings[0].state = 'lost';
    s1.help.lasting.push(9);
    s1.perches.length = 0;
    assert.equal(JSON.stringify(r.snapshot()), JSON.stringify({ ...r.snapshot() }));
    assert.equal(r.snapshot().gearlings[0].state, 'perched');
    assert.equal(r.snapshot().perches.length, 10);
    const w = goodWhere();
    const a1 = r.askWay(w);
    a1.at.x = 5;
    w.lost[g(6)].x = -1; // the where passed in isn't kept
    const a2 = r.askWay(goodWhere());
    assert.deepEqual(JSON.parse(JSON.stringify(a2)), { ok: true, goal: 'barrel', point: g(6), at: { x: 18000, z: -6000 } });
    const tap = r.tapTassel(goodWhere());
    assert.equal(tap.perch, p(8)); // from (0, 4000), with perch.08 still at (0, 0)
    r.follow(g(4));
    const h1 = r.goHome();
    h1.home[0].perch = 'perch.99';
    assert.equal(r.snapshot().gearlings[3].perch, p(4));
    const ev = r.advance(20000, false);
    ev.events.push({ at: 1 });
    assert.equal(r.advance(20000, false).events.length, 0);
    const roof = r.askWay({ player: { x: -21000, z: 3500, on: 'ground' }, lost: goodWhere().lost });
    assert.deepEqual(JSON.parse(JSON.stringify(roof.at)), { x: -21000, z: 3000 });
    roof.at.x = 1;
    assert.equal(r.snapshot().t, 20000);
  });

  test(`${name}: keys come in the documented order`, () => {
    const keys = (v) => Object.keys(v).join(',');
    const r = core.createRoost(options({ offers: true }));
    assert.equal(keys(r.follow(g(4))), 'ok,refused');
    assert.equal(keys(r.reachRoost()), 'ok');
    assert.equal(keys(r.follow(g(4))), 'ok,order');
    assert.equal(keys(r.follow(g(4))), 'ok,refused,detail');
    const home = r.goHome();
    assert.equal(keys(home), 'ok,home');
    assert.equal(keys(home.home[0]), 'gearling,perch');
    assert.equal(keys(r.landed(g(4))), 'ok,tally,done,found');
    r.say('line.tassel.roost.attention', 1800);
    const sayA = r.say('line.rafi.roost.intro', 1000);
    assert.equal(keys(sayA), 'ok,starts_at,queued');
    const adv = r.advance(20000, false);
    assert.equal(keys(adv), 'ok,events,next_at');
    assert.deepEqual(Array.from(adv.events, keys), ['at,type,line', 'at,type,line', 'at,type,line', 'at,type,level']);
    const way = r.askWay(goodWhere());
    assert.equal(keys(way), 'ok,goal,point,at');
    assert.equal(keys(way.at), 'x,z');
    const tap = r.tapTassel(goodWhere());
    assert.equal(keys(tap), 'ok,level,merged,took_offer,climbed,perch');
    const ht = r.helpTarget(goodWhere());
    assert.equal(keys(ht), 'ok,level,target');
    for (const t of [24000, 28000, 32000]) {
      r.advance(t, false);
      r.tapTassel(goodWhere());
    }
    const ht6 = r.helpTarget(goodWhere());
    assert.equal(ht6.level, 5);
    assert.equal(keys(ht6.target), 'goal,point,at,gearling');
    r.say('line.tassel.roost.strategy', 2000);
    r.advance(32100, true);
    const s = r.snapshot();
    assert.equal(keys(s), 'core,spec,t,perch_count,offers_on,begun,begun_at,done,tally,follow_count,gearlings,perches,landing_queue,found,help,line,line_queue,quiet,next_at,refused_calls,refusals');
    assert.equal(keys(s.gearlings[0]), 'id,group,state,order,perch');
    assert.equal(keys(s.perches[0]), 'id,full,gearling');
    assert.equal(keys(s.help), 'level,lasting,offer,no_offer_until,next_offer_at,last_progress_at,last_tap_at,last_offer_taken_at');
    assert.equal(keys(s.line), 'id,started_at,ends_at,remaining_ms');
    assert.equal(keys(s.refusals[0]), 'seq,call,refused');
    r.advance(32200, false);
    r.say('line.rafi.roost.cheer', 100);
    assert.equal(keys(r.snapshot().line_queue[0]), 'id,length_ms');
    r.advance(40000, false);
    const offer = r.snapshot().help.offer;
    assert.ok(offer, 'an offer is open');
    assert.equal(keys(offer), 'level,opened_at,closes_at');
  });

  test(`${name}: the same calls give the same answers, every time and in both builds`, () => {
    for (let seed = 10; seed < 60; seed++) {
      const runs = [builds.esm, builds.classic, core].map((c) => {
        const rng = lcg(seed);
        const r = randomRoost(c, rng);
        const out = [];
        for (let j = 0; j < 30; j++) {
          const call = rng.pick(CALLS);
          out.push(JSON.stringify(r.call(call, weirdArgs(rng))));
        }
        out.push(JSON.stringify(r.snapshot()));
        return out.join('\n');
      });
      assert.equal(runs[0], runs[1], `seed ${seed}: the builds differ`);
      assert.equal(runs[0], runs[2], `seed ${seed}: a second run differs`);
    }
  });

  test(`${name}: Roost.call treats arguments that aren't a list as none, and refuses names that aren't calls`, () => {
    const r = core.createRoost(options());
    r.reachRoost();
    assert.deepEqual(JSON.parse(JSON.stringify(r.call('follow', g(4)))), { ok: false, refused: 'bad-argument' });
    assert.deepEqual(JSON.parse(JSON.stringify(r.call('follow', [g(4)]))), { ok: true, order: 1 });
    assert.deepEqual(JSON.parse(JSON.stringify(r.call('goHome', 'x'))), { ok: true, home: [{ gearling: g(4), perch: p(4) }] });
    for (const bad of ['fly', 'call', 'createRoost', 'hasOwnProperty', '__proto__', '', 5, null, undefined]) {
      assert.deepEqual(JSON.parse(JSON.stringify(r.call(bad, []))), { ok: false, refused: 'bad-argument' }, String(bad));
    }
    assert.equal(r.call('snapshot', [1, 2]).core, '1.0.0');
    const s = r.snapshot();
    assert.deepEqual(Array.from(s.refusals, (x) => x.call), ['follow', 'fly', 'call', 'createRoost', 'hasOwnProperty', '__proto__', '', '?', '?', '?']);
  });
}

// --- the calls builds make, with offers false, as in M1 ----------------------------------------------------

const BUILD_STEPS = ['follow', 'goHome', 'landed', 'snapshot', 'reachRoost', 'askWay'];

/** The help state of a roost given only the calls builds make, with offers false: as made, the last progress aside. */
const stillHelp = (progress) => ({ level: 0, lasting: [], offer: null, no_offer_until: null, next_offer_at: null, last_progress_at: progress, last_tap_at: null, last_offer_taken_at: null });

for (const [name, core] of Object.entries(builds)) {
  test(`${name}: with only the calls builds make and offers false, the clock stays at createRoost's t and the help and line state never move`, () => {
    const rng = lcg(name === 'esm' ? 7 : 8);
    let begun = 0;
    let progressed = 0;
    for (let i = 0; i < 1500; i++) {
      const t0 = rng.pick([0, 0, 1, 4000, 20000, 1000000000]);
      const log = [];
      const r = core.createRoost(options({ offers: false, t: t0, onCall: (e) => log.push(e) }));
      const steps = rng.int(60);
      for (let j = 0; j < steps; j++) {
        const k = rng.int(10);
        if (k < 3) r.follow(g(1 + rng.int(10)));
        else if (k === 3) r.goHome();
        else if (k < 6) {
          const q = r.snapshot().landing_queue;
          r.landed(q.length && rng.chance(4, 5) ? q[0] : g(1 + rng.int(10)));
        } else if (k === 6) r.reachRoost();
        else if (k === 7) r.askWay(goodWhere());
        else if (k === 8) r.call(rng.pick(BUILD_STEPS), weirdArgs(rng));
        else r.snapshot();
        const s = JSON.parse(JSON.stringify(r.snapshot()));
        assert.equal(s.t, t0, 'the clock');
        assert.ok(s.begun_at === null || s.begun_at === t0, 'begun_at');
        assert.ok(s.help.last_progress_at === null || s.help.last_progress_at === t0, 'last_progress_at');
        assert.deepEqual(s.help, stillHelp(s.help.last_progress_at), 'the help state');
        assert.deepEqual([s.offers_on, s.line, s.line_queue, s.quiet, s.next_at], [false, null, [], false, null], 'the line state and next_at');
      }
      const s = r.snapshot();
      if (s.begun) begun += 1;
      if (s.help.last_progress_at !== null) progressed += 1;
      assert.ok(log.every((e) => e.t === t0), "every entry is logged at createRoost's t");
      assert.ok(log.every((e) => e.call !== 'snapshot'), 'snapshot is never logged');
    }
    assert.ok(begun > 500 && progressed > 300, `coverage: ${begun} roosts reached, ${progressed} with progress`);
  });
}
