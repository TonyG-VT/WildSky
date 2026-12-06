// Saves (RL 11; C saves, atomic) and the grown-up record (RL 13; C evidence_record).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAVE_FORMAT, SAVE_VERSION, migrate } from '../src/index.ts';
import type { RoostSave } from '../src/index.ts';
import { BARREL, Driver, GRASS, ROOF, autopilot, checkEvents } from './helpers.ts';

function fullPlayWithMisses(): Driver {
  const d = new Driver();
  d.dawn(4);
  d.until(() => d.phase() === 'finding');
  d.bring(ROOF);
  while (d.waitTurn()) d.playTurn('from-one');
  d.until(() => d.phase() === 'finding');
  d.bring(BARREL);
  while (d.waitTurn()) d.playTurn('in-view-left-out');
  d.until(() => d.phase() === 'finding');
  d.bring(GRASS);
  while (d.waitTurn()) d.playTurn('hidden-left-out');
  d.ten([1, 2, 3, 4, 5, 5, 6, 7, 8, 9, 10]);
  d.until(() => d.phase() === 'ten' && d.snap().gearlings.every((g) => !g.glint) && !d.snap().speech);
  d.ten();
  d.until(() => d.phase() === 'check' && d.snap().bar.open);
  d.tell(10);
  d.until(() => d.phase() === 'check' && d.snap().bar.open && !d.busy() && d.snap().perches.filter((p) => p.gearling).length === 5);
  d.tell(8);
  d.until(() => d.phase() === 'last-two' && d.snap().bar.open);
  d.tell(9);
  d.until(() => d.snap().bar.open && !d.busy());
  d.tell(10);
  d.until(() => d.phase() === 'done');
  return d;
}

test('every save reads back; closing and reopening at every save point always finishes, keeping what was saved', { timeout: 600_000 }, () => {
  const d = fullPlayWithMisses();
  checkEvents(d.events);
  const reasons = new Set(d.saves.map((s) => s.reason));
  for (const r of ['dawn-told', 'asked', 'line-up', 'land', 'rafi-shown', 'gust', 'turn-done', 'told', 'release-done', 'ten-bell', 'jolt', 'hop-back-down', 'check-settled', 'fence-to-line', 'last-two-home', 'done']) assert.ok(reasons.has(r), `no ${r} save`);
  let n = 0;
  for (const s of d.saves) {
    const sv = migrate(s.data);
    assert.equal(sv.format, SAVE_FORMAT);
    const r = new Driver({ t: s.at, save: s.data });
    autopilot(r);
    assert.equal(r.phase(), 'done');
    const rec = r.L.record();
    // what was saved stays: the dawn's told number, Rafi's example, and the check's first answer once told
    if (sv.flags.dawnDone) assert.equal(rec.facts.dawn?.told, 4);
    if (sv.flags.rafiShown) assert.deepEqual(rec.facts.rafi_example, { from: 3, newcomers: 2 });
    if (sv.facts.check) assert.equal(rec.facts.check?.first, 10);
    if (sv.flags.reached && !sv.flags.thanked) assert.ok(r.events.some((e) => e.type === 'say' && e['kind'] === 'rafi.welcome-back'), `no welcome back after ${s.reason}`);
    checkEvents(r.events);
    n++;
  }
  assert.ok(n >= 30, `${n} save points`);
});

test('followers out in town go back to where they were found when the game closes; the line stays the line', () => {
  const d = new Driver();
  d.dawn();
  d.act(d.L.follow('gearling.07'));
  d.act(d.L.follow('gearling.08'));
  const sv = d.L.save();
  assert.equal(sv.where['gearling.07'], 'lost');
  const r = new Driver({ t: d.t, save: sv });
  assert.equal(r.snap().gearlings.find((g) => g.id === 'gearling.07')?.where, 'lost');
  // a count in progress isn't saved: the ones numbered but not landed wait in the line on reopen
  d.bring(['gearling.09', 'gearling.10']); // four arrive: Rafi shows two, the gust, then the child's 5 + 2
  d.until(() => d.phase() === 'turn' && d.snap().line.length > 0);
  d.tap('board');
  d.tap(d.snap().line[0] as string);
  d.tap(d.snap().line[0] as string);
  d.until(() => d.events.some((e) => e.type === 'land' && e['by'] === 'child'));
  const mid = d.saves.filter((s) => s.reason === 'land').at(-1)?.data as RoostSave;
  const lineIn = Object.entries(mid.where).filter(([, w]) => w === 'line').length;
  assert.equal(lineIn, 1, 'the one numbered but still waiting to hop is saved in the line');
  const r2 = new Driver({ t: d.t, save: mid });
  r2.until(() => r2.phase() === 'turn' && r2.snap().line.length > 0);
  assert.equal(r2.snap().line.length, lineIn);
  assert.equal(r2.snap().count, null, 'the next tap starts a fresh count');
});

test('closing mid-jolt reopens at its end: five home under the cover, three in the line, two at the fence, Rafi asking', () => {
  const d = new Driver();
  d.dawn();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) d.playTurn('board');
  }
  d.ten();
  d.until(() => d.phase() === 'jolt');
  const jolt = d.saves.find((s) => s.reason === 'jolt');
  assert.ok(jolt);
  const r = new Driver({ t: d.t, save: jolt.data });
  r.until(() => r.phase() === 'check' && r.snap().bar.open);
  const s = r.snap();
  assert.equal(s.perches.filter((p) => p.gearling).length, 5);
  assert.equal(s.line.length, 3);
  assert.equal(s.fence.length, 2);
  assert.equal(s.cover.down, true);
  assert.equal(s.board.number, 5);
  // still the first try: no help, nothing rings until the child answers
  const t0 = r.t;
  r.until(() => r.t > t0 + 120_000, 200_000);
  assert.equal(r.events.filter((e) => e.type === 'tassel' && e['do'] === 'offer').length, 0);
  r.tell(8);
  r.until(() => r.phase() === 'last-two');
  assert.equal(r.L.record().facts.check?.first, 8);
});

test('a reload while the bar rings plays it once from what was saved: nobody called twice, no ring lost, one try recorded', () => {
  const d = new Driver();
  d.dawn();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) d.playTurn('board');
  }
  d.ten();
  d.until(() => d.phase() === 'check' && d.snap().bar.open);
  d.tell(9);
  const told = d.saves.find((s) => s.reason === 'told' && (s.data as RoostSave).release?.which === 'check');
  assert.ok(told);
  const r = new Driver({ t: d.t + 500, save: told.data });
  r.until(() => r.events.filter((e) => e.type === 'ring').length === 4 && !r.busy(), 60_000);
  const rings = r.events.filter((e) => e.type === 'ring');
  assert.deepEqual(rings.map((e) => e['perch']), [6, 7, 8, 9]);
  assert.deepEqual(rings.map((e) => e['calls'] !== null), [true, true, true, false]);
  const check = r.L.record().attempts.filter((a) => a.id === 'roost.check');
  assert.equal(check.length, 1);
  assert.equal(check[0]?.tries, 1);
  assert.equal(check[0]?.first_plan, 9);
  autopilot(r);
  assert.equal(r.phase(), 'done');
});

test('a save from a newer copy of the game is refused, never overwritten; a broken one says what is wrong', () => {
  const d = new Driver();
  d.dawn();
  const sv = d.L.save();
  assert.throws(() => migrate({ ...sv, v: SAVE_VERSION + 1 }), /newer copy/);
  assert.throws(() => migrate({ ...sv, format: 'something-else' }), /format/);
  assert.throws(() => migrate(null), /not an object/);
  const { attempts, ...noAttempts } = sv;
  void attempts;
  assert.throws(() => migrate(noAttempts), /no attempts/);
  assert.doesNotThrow(() => migrate(JSON.parse(JSON.stringify(sv))));
});

test('the record: the contract per-attempt fields, never names, voices or exact times; a rough long-pause flag only', () => {
  const d = new Driver();
  d.dawn();
  d.bring(BARREL);
  d.until(() => d.phase() === 'finding');
  d.bring(ROOF);
  d.until(() => d.phase() === 'turn' && d.snap().line.length > 0);
  d.step(61_000);
  d.tap('board');
  for (const id of d.snap().line) d.tap(id);
  d.until(() => d.phase() !== 'turn');
  const rec = d.L.record();
  const turn = rec.attempts.find((a) => a.id === 'roost.turn.1');
  assert.equal(turn?.long_pause, true);
  const keys = new Set<string>();
  const walk = (x: unknown): void => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) {
      keys.add(k);
      walk(v);
    }
  };
  walk(rec);
  for (const k of keys) assert.ok(!/name|voice|email|device|photo|typed|transcript|time|_at$|^at$|ms$/i.test(k), `the record holds ${k}`);
  for (const a of rec.attempts) {
    assert.equal(a.credit, null, 'never graded');
    assert.equal(a.mission, 'roost');
  }
  assert.ok(['encountered', 'supported'].includes(rec.stages.S2));
});

test('the grown-up facts after a full play with mistakes: trips, dawn, each turn, the ten, the check first answer, patterns', () => {
  const d = fullPlayWithMisses();
  const f = d.L.record().facts;
  assert.deepEqual(f.trips, [{ groups: ['roof'], count: 2 }, { groups: ['barrel'], count: 1 }, { groups: ['long-grass'], count: 4 }]);
  assert.deepEqual(f.dawn, { counted_all: true, told: 4, rafi_counted: false, walked_away: false });
  assert.deepEqual(f.turns.map((t) => [t.start, t.waiting, t.covered, t.mode, t.first, t.first_code, t.fixed]), [
    [5, 1, true, 'with-help', 'all-landed', null, null],
    [6, 4, true, 'alone', 'bump', 'left-out-the-hidden', 'no-help'],
  ]);
  assert.equal(f.ten?.first, 'double');
  assert.equal(f.ten?.tries, 2);
  assert.equal(f.check?.first, 10);
  assert.equal(f.check?.first_result, 'too-many');
  assert.equal(f.check?.tries, 2);
  assert.equal(f.last_two?.first, 9);
  assert.equal(f.last_two?.tries, 2);
  assert.deepEqual(d.L.record().stages, { S1: 'supported', S2: 'supported' });
});
