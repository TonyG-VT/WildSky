// The log, replay and logToCase (DESIGN.md, The log, replay and the golden route; roost_core.rules): what
// onCall gets, that a log made frame by frame replays exactly and turns into the real game's case
// log-skipped-advances (test/real-game/cases/log.mjs), and that replay catches a log that doesn't match.
// Most of these logs hold the real game's calls (advance, tapTassel and say; roost_core.not_called), which M1's
// builds never make: a build's log holds every call it makes but snapshot. test/golden.test.mjs logs and replays
// every golden case, which make only the calls builds make.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCases, loadCases } from '../tools/write-golden.mjs';
import { REAL_GAME_CASES_DIR, g, jsonSafeProblems, loadBoth, options } from './helpers.mjs';

const builds = await loadBoth();
const realGame = checkCases(builds.esm, (await loadCases(REAL_GAME_CASES_DIR)).filter(({ c }) => c.name === 'log-skipped-advances'));
if (realGame.problems.length || !realGame.files.has('log-skipped-advances.json')) throw new Error(`log-skipped-advances: ${realGame.problems.join('; ')}`);
const golden = JSON.parse(realGame.files.get('log-skipped-advances.json'));
const W = { player: { x: 0, z: 4000, on: 'ground' }, lost: Object.fromEntries([5, 6, 7, 8, 9, 10].map((n) => [g(n), golden.steps.find((s) => s.call === 'askWay').args[0].lost[g(n)]])) };

/** Plays log-skipped-advances as the real game might: advance every 100 ms frame, quiet while jumping. */
function playFrames(core, extra = {}) {
  const entries = [];
  const r = core.createRoost({ ...options({ offers: true }), onCall: (e) => entries.push(e), ...extra });
  const frames = [];
  for (let t = 100; t <= 40000; t += 100) if (t !== 35000) frames.push(t);
  frames.push(25016, 35008);
  frames.sort((a, b) => a - b);
  const quietAt = (t) => t >= 3000 && t < 3700;
  const actions = {
    1500: () => r.follow(g(4)),
    10000: () => r.say('line.tassel.roost.attention', 1800),
    15000: () => r.tapTassel(W),
    25000: () => r.tapTassel(W),
    40000: () => r.askWay(W),
  };
  r.reachRoost();
  for (const t of frames) {
    r.advance(t, quietAt(t));
    if (actions[t]) actions[t]();
    r.snapshot(); // never logged
  }
  return { r, entries };
}

for (const [name, core] of Object.entries(builds)) {
  test(`${name}: onCall gets createRoost as seq 0, then every call but snapshot and the advances that gave nothing`, () => {
    const { r, entries } = playFrames(core);
    assert.equal(entries.length, 13);
    const first = entries[0];
    assert.deepEqual(Object.keys(first), ['roost', 'seq', 't', 'call', 'args', 'answer']);
    assert.equal(first.seq, 0);
    assert.equal(first.call, 'createRoost');
    assert.equal(first.t, 0);
    assert.deepEqual(JSON.parse(JSON.stringify(first.args)), [options({ offers: true })]);
    assert.deepEqual(JSON.parse(JSON.stringify(first.answer)), { ok: true });
    assert.deepEqual(
      entries.map((e) => `${e.seq}:${e.call}@${e.t}`),
      ['0:createRoost@0', '1:reachRoost@0', '2:follow@1500', '3:advance@3000', '4:advance@3700', '5:say@10000', '6:advance@11800', '7:tapTassel@15000', '8:advance@21500', '9:tapTassel@25000', '10:advance@25016', '11:advance@35008', '12:askWay@40000'],
    );
    for (const e of entries) {
      assert.equal(e.roost, first.roost);
      assert.deepEqual(jsonSafeProblems(e, `entry ${e.seq}`), []);
    }
    assert.equal(r.snapshot().t, 40000);
  });

  test(`${name}: the frame-by-frame log replays exactly`, () => {
    const { r, entries } = playFrames(core);
    const result = core.replay(JSON.parse(JSON.stringify(entries)));
    assert.deepEqual(JSON.parse(JSON.stringify(result.mismatches)), []);
    assert.equal(result.ok, true);
    assert.equal(result.steps, 12);
    assert.equal(JSON.stringify(result.snapshot), JSON.stringify(r.snapshot()));
  });

  test(`${name}: logToCase turns that log into the real game's case log-skipped-advances`, () => {
    const { entries } = playFrames(core);
    const c = JSON.parse(JSON.stringify(core.logToCase(entries, 'log-skipped-advances')));
    assert.equal(c.format, 'm1-roost-golden/1');
    assert.equal(c.name, 'log-skipped-advances');
    assert.equal(c.create_throws, null);
    assert.deepEqual(c.create, golden.create);
    const want = golden.steps.filter((s) => s.call !== 'snapshot');
    assert.deepEqual(c.steps, want);
    // and the golden route gives every logged answer back
    const result = core.runJob({ format: 'm1-golden-job/1', id: 'log', cases: [{ name: c.name, create: c.create, steps: c.steps.map(({ call, args }) => ({ call, args })) }] });
    c.steps.forEach((s, i) => {
      if (s.answer !== null) assert.equal(JSON.stringify(result.cases[0].answers[i]), JSON.stringify(s.answer), `step ${i}`);
      else assert.equal(result.cases[0].answers[i].events.length, 0, `silent step ${i}`);
    });
  });

  test(`${name}: replay catches a changed answer, a missing entry, another roost's entry and a wrong time`, () => {
    const { entries } = playFrames(core);
    const fresh = () => JSON.parse(JSON.stringify(entries));

    const changed = fresh();
    changed[2].answer.order = 2;
    let r = core.replay(changed);
    assert.equal(r.ok, false);
    assert.deepEqual(Array.from(r.mismatches, (m) => [m.seq, m.call]), [[2, 'follow']]);

    const missing = fresh();
    missing.splice(5, 1); // the say: the next advance's line-end can't be replayed
    r = core.replay(missing);
    assert.equal(r.ok, false);
    assert.ok(r.mismatches.some((m) => m.seq === 6 && JSON.stringify(m.expected) === JSON.stringify({ seq: 5 })), 'the seq gap');
    assert.ok(r.mismatches.some((m) => m.seq === 6 && m.call === 'advance' && m.expected && m.expected.ok === true), 'the advance that gave the line end');

    const skipped = fresh();
    skipped.splice(8, 1); // the advance that gave the offer at 21500: the advance put back before the tap gives it
    r = core.replay(skipped);
    assert.ok(r.mismatches.some((m) => m.seq === 9 && m.call === 'advance' && m.expected === null), 'a put-back advance with events');

    const other = fresh();
    other[3].roost += 1;
    r = core.replay(other);
    assert.ok(r.mismatches.some((m) => m.seq === 3 && m.expected && m.expected.roost === entries[0].roost));

    const late = fresh();
    late[7].t = 11000; // the tap logged at 11000, before the clock (11800) it can have run at
    r = core.replay(late);
    // expected: the clock the tap ran at; actual: the t its entry holds (DESIGN.md, Changes during build 12)
    assert.deepEqual(JSON.parse(JSON.stringify(r.mismatches)), [{ seq: 7, call: 'tapTassel', expected: { t: 11800 }, actual: { t: 11000 } }]);

    r = core.replay(fresh().slice(1));
    assert.equal(r.ok, false);
    assert.equal(r.snapshot, null);
    assert.equal(r.steps, 0);

    const badCreate = fresh();
    badCreate[0].args[0].perchCount = 9;
    r = core.replay(badCreate);
    assert.equal(r.ok, false);
    assert.deepEqual(JSON.parse(JSON.stringify(r.mismatches[0].actual)), { threw: 'RangeError' });

    for (const junk of [undefined, null, 5, 'x', {}, [null], [{ call: 'createRoost', seq: 0 }]]) {
      assert.doesNotThrow(() => core.replay(junk));
      assert.equal(core.replay(junk).ok, false);
    }
    assert.doesNotThrow(() => core.logToCase(undefined, undefined));
    assert.equal(core.logToCase([], 'x').create, null);

    // a log logToCase can't replay gives a case that throws, with no steps (Golden case files; Changes during build 13)
    const keep = (c) => ({ create: c.create, create_throws: c.create_throws, steps: c.steps });
    assert.deepEqual(JSON.parse(JSON.stringify(keep(core.logToCase(fresh().slice(1), 'no-create')))), { create: null, create_throws: 'TypeError', steps: [] });
    const throwing = keep(core.logToCase(badCreate, 'bad-create'));
    assert.deepEqual([throwing.create.perchCount, throwing.create_throws, throwing.steps.length], [9, 'RangeError', 0]);
    assert.equal(core.runCase({ name: 'bad-create', create: throwing.create, steps: [] }).threw, 'RangeError');
  });

  test(`${name}: refusals are logged and replay; a refused advance logs the clock as t`, () => {
    const entries = [];
    const r = core.createRoost({ ...options({ offers: false, t: 500 }), onCall: (e) => entries.push(e) });
    r.goHome();
    r.advance(400, false);
    r.advance(1000, false); // silent
    r.call('fly', [1]);
    r.follow(7);
    r.landed('gearling.04');
    r.advance(900, true);
    assert.deepEqual(entries.map((e) => [e.seq, e.call, e.t, e.answer.refused ?? 'ok']), [
      [0, 'createRoost', 500, 'ok'],
      [1, 'goHome', 500, 'not-begun'],
      [2, 'advance', 500, 'time-backwards'],
      [3, 'fly', 1000, 'bad-argument'],
      [4, 'follow', 1000, 'bad-argument'],
      [5, 'landed', 1000, 'not-going-home'],
      [6, 'advance', 1000, 'time-backwards'],
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(entries[3].args)), []); // the arguments as read: none for an unknown call
    assert.deepEqual(JSON.parse(JSON.stringify(entries[4].args)), [null]); // a number where an id goes, read as null
    const result = core.replay(entries);
    assert.equal(result.ok, true, JSON.stringify(result.mismatches));
    assert.equal(JSON.stringify(result.snapshot), JSON.stringify(r.snapshot()));
  });

  test(`${name}: the advances skipped before a refused advance come back, since a refused advance logs the clock`, () => {
    const entries = [];
    const r = core.createRoost({ ...options({ offers: false }), onCall: (e) => entries.push(e) });
    r.reachRoost();
    r.advance(10, false); // gives nothing: not logged
    r.advance(5, false); // time-backwards, logged at the clock, 10
    r.advance(20, true); // quiet changes: logged
    r.advance(30, true); // gives nothing: not logged
    r.advance(25, true); // time-backwards (30)
    r.advance('x', true); // bad-argument, at 30
    assert.deepEqual(entries.map((e) => [e.call, e.t, e.answer.refused ?? 'ok']), [
      ['createRoost', 0, 'ok'],
      ['reachRoost', 0, 'ok'],
      ['advance', 10, 'time-backwards'],
      ['advance', 20, 'ok'],
      ['advance', 30, 'time-backwards'],
      ['advance', 30, 'bad-argument'],
    ]);
    const rep = core.replay(JSON.parse(JSON.stringify(entries)));
    assert.equal(rep.ok, true, JSON.stringify(rep.mismatches));
    assert.equal(JSON.stringify(rep.snapshot), JSON.stringify(r.snapshot()));
    const c = JSON.parse(JSON.stringify(core.logToCase(entries, 'skipped-before-refused')));
    assert.deepEqual(
      c.steps.map((s) => [s.call, s.args, s.answer === null ? null : s.answer.refused ?? 'ok']),
      [
        ['reachRoost', [], 'ok'],
        ['advance', [10, false], null],
        ['advance', [5, false], 'time-backwards'],
        ['advance', [20, true], 'ok'],
        ['advance', [30, true], null],
        ['advance', [25, true], 'time-backwards'],
        ['advance', [null, true], 'bad-argument'],
      ],
    );
    const res = JSON.parse(JSON.stringify(core.runCase({ name: c.name, create: c.create, steps: c.steps })));
    c.steps.forEach((s, i) => {
      if (s.answer !== null) assert.deepEqual(res.answers[i], s.answer, `step ${i}`);
    });
  });

  test(`${name}: entry.roost numbers the build's roosts; runCase, runJob and replay take no number; a failing onCall changes nothing`, () => {
    const a = [];
    const b = [];
    core.createRoost({ ...options(), onCall: (e) => a.push(e) });
    core.runCase({ name: 'x', create: options(), steps: [] });
    core.replay([{ roost: 1, seq: 0, t: 0, call: 'createRoost', args: [options()], answer: { ok: true } }]);
    core.createRoost(options()); // no onCall: it still takes a number
    core.createRoost({ ...options(), onCall: (e) => b.push(e) });
    assert.equal(b[0].roost, a[0].roost + 2);
    const r = core.createRoost({
      ...options(),
      onCall: () => {
        throw new Error('the logger failed');
      },
    });
    assert.deepEqual(JSON.parse(JSON.stringify(r.reachRoost())), { ok: true });
    assert.deepEqual(JSON.parse(JSON.stringify(r.follow(g(6)))), { ok: true, order: 1 });
  });

  test(`${name}: the args logged are what roost-core read, so odd arguments replay the same`, () => {
    const entries = [];
    const r = core.createRoost({ ...options(), onCall: (e) => entries.push(e) });
    r.reachRoost();
    const odd = { player: { x: -0, z: 4000, on: 'ground', y: 7 }, lost: { [g(10)]: { x: 8000, z: 25000, w: 1 }, [g(4)]: { x: -23000, z: 4000 }, [g(5)]: { x: -24000, z: 5000 }, [g(6)]: { x: 18000, z: -6000 }, [g(7)]: { x: 6000, z: 24000 }, [g(8)]: { x: 7000, z: 26000 }, [g(9)]: { x: 5000, z: 27000 } }, extra: [1] };
    r.askWay(odd);
    r.follow(g(4), 'extra');
    r.advance(10, false, 'x');
    r.tapTassel({
      get player() {
        throw new Error('getter');
      },
    });
    const ask = entries.find((e) => e.call === 'askWay');
    assert.deepEqual(Object.keys(ask.args[0]), ['player', 'lost']);
    assert.deepEqual(Object.keys(ask.args[0].player), ['x', 'z', 'on']);
    assert.ok(Object.is(ask.args[0].player.x, 0));
    assert.deepEqual(Object.keys(ask.args[0].lost), [4, 5, 6, 7, 8, 9, 10].map(g)); // id order
    assert.deepEqual(JSON.parse(JSON.stringify(entries.find((e) => e.call === 'follow').args)), [g(4)]);
    assert.deepEqual(JSON.parse(JSON.stringify(entries.find((e) => e.call === 'tapTassel').args)), [null]);
    const result = core.replay(JSON.parse(JSON.stringify(entries)));
    assert.equal(result.ok, true, JSON.stringify(result.mismatches));
  });

  test(`${name}: a number that isn't a safe integer is logged as null, so every number in a log is one (Rules; Changes during build 4 and 12)`, () => {
    const entries = [];
    const r = core.createRoost({ ...options(), onCall: (e) => entries.push(e) });
    r.reachRoost();
    r.advance(1.5, false);
    r.say('line.rafi.roost.intro', 2 ** 53);
    r.tapTassel({ player: { x: 0.5, z: 4000, on: 'ground' }, lost: { [g(4)]: { x: 1e300, z: -0 } } });
    assert.deepEqual(JSON.parse(JSON.stringify(entries.slice(2).map((e) => e.args))), [
      [null, false],
      ['line.rafi.roost.intro', null],
      [{ player: { x: null, z: 4000, on: 'ground' }, lost: { [g(4)]: { x: null, z: 0 } } }],
    ]);
    assert.deepEqual(entries.slice(2).map((e) => e.answer.refused), ['bad-argument', 'bad-argument', 'bad-argument']);
    const result = core.replay(JSON.parse(JSON.stringify(entries)));
    assert.equal(result.ok, true, JSON.stringify(result.mismatches));
    assert.equal(result.steps, 4, 'steps counts the entries after createRoost');
  });

  test(`${name}: replay reports an entry that isn't an object as one of another roost, and compares answers whatever their keys' order (Changes during build 12)`, () => {
    const { entries } = playFrames(core);
    const roost = entries[0].roost;
    for (const junk of [null, 5, 'x', [1], {}, { seq: 2 }]) {
      const list = JSON.parse(JSON.stringify(entries));
      list[2] = junk;
      const r = core.replay(list);
      assert.equal(r.ok, false);
      const seq = junk !== null && typeof junk === 'object' && !Array.isArray(junk) && junk.seq === 2 ? 2 : -1;
      assert.deepEqual(JSON.parse(JSON.stringify(r.mismatches[0])), { seq, call: '?', expected: { roost }, actual: { roost: null } }, JSON.stringify(junk));
    }
    const reversed = JSON.parse(JSON.stringify(entries)).map((e, k) => (k === 0 ? e : { ...e, answer: Object.fromEntries(Object.entries(e.answer).reverse()) }));
    const r = core.replay(reversed);
    assert.equal(r.ok, true, JSON.stringify(r.mismatches));
  });

  test(`${name}: logToCase puts skipped advances back from the clock and quiet of a roost it replays the log on, as replay does (Changes during build 13)`, () => {
    // An advance the log refused (it ran at 9000, after a skipped advance) but whose t was lost, so nothing is put back
    // before it: replayed at 5000 it is accepted and switches quiet off, so the advance put back before the next entry
    // goes to 9000 with quiet off, as in replay. Worked out from the log's answers instead, it would keep quiet on.
    const opts = options();
    const log = [
      { roost: 1, seq: 0, t: 0, call: 'createRoost', args: [opts], answer: { ok: true } },
      { roost: 1, seq: 1, t: 0, call: 'reachRoost', args: [], answer: { ok: true } },
      { roost: 1, seq: 2, t: 5000, call: 'advance', args: [5000, true], answer: { ok: true, events: [], next_at: null } },
      { roost: 1, seq: 3, t: 'lost', call: 'advance', args: [8984, false], answer: { ok: false, refused: 'time-backwards', detail: 9000 } },
      { roost: 1, seq: 4, t: 9000, call: 'follow', args: [g(4)], answer: { ok: true, order: 1 } },
    ];
    const c = core.logToCase(JSON.parse(JSON.stringify(log)), 'replayed-clock');
    assert.deepEqual(JSON.parse(JSON.stringify(c.steps.map((s) => [s.call, s.args]))), [['reachRoost', []], ['advance', [5000, true]], ['advance', [8984, false]], ['advance', [9000, false]], ['follow', [g(4)]]]);
    assert.equal(c.steps[3].answer, null);
  });
}
