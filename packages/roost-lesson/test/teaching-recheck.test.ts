// The checkpoints immediately before and after each teaching cue must describe what the child saw.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { migrate, SaveError } from '../src/index.ts';
import { BARREL, Driver, GRASS, ROOF } from './helpers.ts';

function reopen(d: Driver): Driver {
  assert.deepEqual(d.L.save(), d.saves.at(-1)?.data);
  return new Driver({ t: d.t, save: JSON.parse(JSON.stringify(d.L.save())) });
}

function playToTen(): Driver {
  const d = new Driver();
  d.dawn();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) d.playTurn('board');
  }
  d.ten();
  return d;
}

test("Rafi resumes his original worked example with exactly the landings still to show", () => {
  for (const ids of [BARREL, [...ROOF].reverse()]) {
    const d = new Driver();
    d.dawn();
    d.bring(ids);
    d.until(() => d.saysOf('rafi.example.start').length === 1);
    d.bring(GRASS); // later arrivals must never replace the pair Rafi picked
    for (let landed = 0; landed <= ids.length; landed++) {
      d.until(() => d.events.filter((e) => e.type === 'land' && e['by'] === 'rafi').length === landed);
      const r = reopen(d);
      assert.equal(r.snap().perches.filter((p) => p.gearling).length, 3 + landed);
      const example = { from: 3, newcomers: ids.length };
      assert.deepEqual(r.L.record().facts.rafi_example, landed === ids.length ? example : null);
      assert.deepEqual(r.snap().apart, GRASS);
      r.until(() => r.phase() === 'turn');
      const after = r.events.filter((e) => e.type === 'land' && e['by'] === 'rafi');
      assert.deepEqual(after.map((e) => e['id']), ids.slice(landed));
      assert.deepEqual(after.map((e) => e['perch']), ids.slice(landed).map((_, k) => 4 + landed + k));
      assert.deepEqual(r.L.record().facts.rafi_example, example);
      assert.deepEqual(r.snap().line, GRASS);
    }
  }
});

test("a dawn answer of four keeps the unspoken part of Rafi's recount and his chalked three", () => {
  const d = new Driver();
  d.act(d.L.reachRoost());
  for (const id of ['gearling.01', 'gearling.02', 'gearling.03']) d.waitTap(id);
  d.tell(4);
  for (const spoken of [0, 1, 2, 3]) {
    d.until(() => d.saysOf('rafi.count').length === spoken);
    const r = reopen(d);
    assert.equal(r.L.record().facts.dawn?.told, 4);
    r.until(() => r.phase() === 'finding' && !r.snap().speech);
    assert.deepEqual(r.saysOf('rafi.count').map((e) => e['n']), [1, 2, 3].slice(spoken));
    assert.equal(r.saysOf('rafi.thats-how-many').length, 1);
    assert.equal(r.snap().board.number, 3);
    assert.equal(r.saysOf('rafi.dawn.ask').length, 0);
    assert.equal(r.L.record().attempts.filter((a) => a.id === 'roost.dawn').length, 1);
    assert.equal(r.L.record().facts.dawn?.told, 4);
  }
});

test('closing one millisecond before the bell keeps one bell due and never asks for ten again', () => {
  const d = playToTen();
  d.step(799);
  assert.equal(d.events.filter((e) => e.type === 'bell-of-ten').length, 0);
  const r = reopen(d);
  r.until(() => r.phase() === 'check' && r.snap().bar.open);
  assert.equal(r.events.filter((e) => e.type === 'bell-of-ten').length, 1);
  assert.equal(r.saysOf('rafi.reveal').length, 0);
  assert.equal(r.L.record().facts.ten?.tries, 1);

  d.step(1);
  assert.equal(d.events.filter((e) => e.type === 'bell-of-ten').length, 1);
  const after = reopen(d);
  after.until(() => after.phase() === 'check' && after.snap().bar.open);
  assert.equal(after.events.filter((e) => e.type === 'bell-of-ten').length, 0);
  assert.equal(after.saysOf('rafi.reveal').length, 0);
});

test('the last pair also keeps its final bell across a close on either side of delivery', () => {
  const d = playToTen();
  d.tell(8);
  d.until(() => d.phase() === 'last-two' && d.snap().bar.open);
  const mark = d.events.length;
  d.tell(10);
  d.until(() => d.since(mark).some((e) => e.type === 'chime' && e['n'] === 10));
  const tenth = d.since(mark).find((e) => e.type === 'chime' && e['n'] === 10)!;
  d.step(tenth.at + 799 - d.t);
  assert.equal(d.since(mark).filter((e) => e.type === 'bell-of-ten').length, 0);
  for (const due of [true, false]) {
    if (!due) d.step(1);
    const r = reopen(d);
    r.until(() => r.phase() === 'done');
    assert.equal(r.events.filter((e) => e.type === 'bell-of-ten' && e['once'] === true).length, due ? 1 : 0);
    assert.equal(r.L.record().facts.last_two?.tries, 1);
  }
});

test('a damaged teaching checkpoint cannot skip a landing, a recount word or the count of ten', () => {
  const d = new Driver();
  d.dawn();
  d.bring(ROOF);
  d.until(() => d.phase() === 'rafi-shows');
  const base = d.L.save();
  assert.ok(base.example);
  const earlyCredit = { ...base, example: { ...base.example, landed: 1 } };
  const wrongLine = { ...base, example: { ...base.example, ids: [...base.example.ids].reverse() } };
  const brokenCount = { ...base, dawn: { ...base.dawn, recounted: '2' } };
  const earlyBell = { ...base, facts: { ...base.facts, ten: { first: 'bell', tries: 1, help: null } } };
  for (const damaged of [earlyCredit, wrongLine, brokenCount, earlyBell]) {
    assert.throws(() => migrate(damaged), SaveError);
  }
});
