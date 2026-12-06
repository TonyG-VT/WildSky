// Codex's outside review of lane/lesson (2026-12-06, ~/ai-runs/aetherwild-demo/reviews/shell-lesson-codex.md): each
// finding as a test that failed before its fix. A reopen is checked the way the review's Know-how asks: reopen
// mid-reaction and assert the question, the occupied perches, the waiting line, the next accepted answer and the
// grown-up record; and the public save() and the save event give the same resumable checkpoint at every moment.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAVE_FORMAT, SAVE_VERSION, SaveError, createRoostLesson, migrate } from '../src/index.ts';
import type { GearlingId, RoostSave } from '../src/index.ts';
import { BARREL, Driver, GRASS, ROOF, autopilot, checkEvents } from './helpers.ts';

const perched = (d: Driver): number => d.snap().perches.filter((p) => p.gearling !== null).length;
const lastSave = (d: Driver): unknown => {
  const s = d.saves[d.saves.length - 1];
  assert.ok(s, 'a save was made');
  return s.data;
};
const reopen = (d: Driver, data: unknown = lastSave(d)): Driver => new Driver({ t: d.t, save: JSON.parse(JSON.stringify(data)) });
/** The bar is open again and nothing moves: the lesson is waiting for the child's next answer. */
const barWaiting = (d: Driver): boolean => d.snap().bar.open && !d.busy();

function playToTen(): Driver {
  const d = new Driver();
  d.dawn();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) d.playTurn('board');
  }
  d.until(() => d.phase() === 'ten' && d.can('gearling.01'));
  return d;
}

function toCheck(): Driver {
  const d = playToTen();
  d.ten();
  d.until(() => d.phase() === 'check' && d.snap().bar.open);
  return d;
}

/** At the check, the only answer that settles it is 8: a wrong one leaves the same five, three and two. */
function onlyEightSettles(r: Driver, wrong: number): void {
  r.until(() => r.phase() === 'check' && barWaiting(r), 120_000, 'the check to wait for an answer');
  const s = r.snap();
  assert.equal(perched(r), 5, 'five home under the cover');
  assert.equal(s.line.length, 3, 'three waiting in the line');
  assert.equal(s.fence.length, 2, 'two at the fence');
  r.tell(wrong);
  r.until(() => r.phase() !== 'check' || barWaiting(r), 120_000, 'the roost to answer');
  assert.equal(r.phase(), 'check', `${wrong} does not settle the check`);
  assert.equal(perched(r) + r.snap().line.length, 8);
  r.tell(8);
  r.until(() => r.phase() === 'last-two', 120_000, 'the last two');
}

// --- S1 ---------------------------------------------------------------------------------------------------------

test('S1 a wrong answer never passes the check after a reload while Rafi reacts to too many', () => {
  const d = toCheck();
  d.tell(10);
  // the bar rang 6, 7 and 8 (the three land) and 9 and 10 for nobody; close while Rafi reacts, before they hop down
  d.until(() => d.saysOf('rafi.told.hollow').length === 1, 60_000, "Rafi's reaction");
  assert.equal(perched(d), 8, 'live: the three are still up while Rafi reacts');
  for (const data of [lastSave(d), d.L.save()]) {
    const r = reopen(d, data);
    onlyEightSettles(r, 1);
    const rec = r.L.record();
    assert.equal(rec.facts.check?.first, 10, 'the first answer stays the evidence');
    assert.equal(rec.facts.check?.first_result, 'too-many');
    assert.equal(rec.attempts.find((a) => a.id === 'roost.check')?.tries, 3);
    assert.equal(rec.facts.check?.tries, 3);
  }
});

/** Tassel's steps rung (one newcomer at a time) at the question that is open now. */
function stepsRung(d: Driver): void {
  // each tap climbs one step (after a success the first tap starts one below the highest help used then)
  for (let i = 0; i < 5 && d.snap().help.level < 5; i++) {
    d.act(d.L.touch('tassel'));
    d.step(4000);
  }
  assert.equal(d.snap().help.level, 5, 'one newcomer at a time');
  assert.equal(d.snap().help.target, d.snap().line[0], 'Tassel sits on the first in line');
}

test('S1 one-at-a-time help never refuses the right answer: 10 at the last two, 8 at the check, bring everyone up', () => {
  const d = toCheck();
  d.tell(3); // the check's first try; help comes after it
  d.until(() => d.phase() === 'check' && barWaiting(d) && !d.snap().speech, 120_000);
  stepsRung(d);
  d.tell(8);
  d.until(() => d.phase() === 'last-two' && barWaiting(d), 120_000);
  assert.equal(d.L.record().attempts.find((a) => a.id === 'roost.check')?.tries, 2);
  stepsRung(d);
  d.tell(10); // the right number for both, though Tassel sits on one: both go up
  d.until(() => d.phase() === 'done', 120_000);
  assert.equal(perched(d), 10);
  assert.equal(d.L.record().facts.last_two?.tries, 1);
});

test('S1 one at a time, the way Tassel shows: after the first lands, Tassel and the bar move on to the one still waiting', () => {
  const d = toCheck();
  d.tell(8);
  d.until(() => d.phase() === 'last-two' && barWaiting(d), 120_000);
  stepsRung(d);
  const [, b] = d.snap().line as [GearlingId, GearlingId];
  d.tell(9); // with just that one
  d.until(() => barWaiting(d) || d.phase() !== 'last-two', 120_000);
  assert.equal(perched(d), 9);
  assert.deepEqual(d.snap().line, [b]);
  assert.equal(d.snap().help.target, b, 'Tassel sits on the one still waiting');
  d.tell(10);
  d.until(() => d.phase() === 'done', 120_000);
  assert.equal(perched(d), 10);
  assert.equal(d.L.record().facts.last_two?.tries, 2);
});

test('S1 save() and the save event are the same checkpoint at every moment of a whole lesson', () => {
  const d = new Driver();
  let compared = 0;
  const same = (): void => {
    if (d.saves.length === 0) return;
    assert.deepEqual(d.L.save(), lastSave(d), `save() differs from the last save event at ${d.t} (phase ${d.phase()})`);
    compared++;
  };
  d.dawn();
  same();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => {
      same();
      return d.phase() === 'finding';
    });
    d.bring(trip);
    same();
    while (d.waitTurn()) {
      d.playTurn('board');
      same();
    }
  }
  d.until(() => {
    same();
    return d.phase() === 'ten' && d.can('gearling.01');
  });
  d.ten();
  d.until(() => {
    same();
    return d.phase() === 'check' && d.snap().bar.open;
  });
  d.tell(9);
  d.until(() => {
    same();
    return d.phase() === 'check' && barWaiting(d) && perched(d) === 5;
  });
  d.tell(8);
  d.until(() => {
    same();
    return d.phase() === 'last-two' && d.snap().bar.open;
  });
  d.tell(10);
  d.until(() => {
    same();
    return d.phase() === 'done';
  });
  assert.ok(compared > 100, `${compared} moments compared`);
});

test('S1 reopening from save() between the gust, the jolt and the bar ring steps shows the end of each', () => {
  // the gust (roof first: Rafi 3 + 2 fills the top row, then the gust and the cover)
  const g = new Driver();
  g.dawn();
  g.bring(ROOF);
  g.until(() => g.phase() === 'gust');
  let n = 0;
  while (g.phase() === 'gust') {
    const r = reopen(g, g.L.save());
    r.until(() => r.phase() === 'finding' && !r.snap().speech, 60_000);
    assert.deepEqual(r.snap().cover, { down: true, chalk5: true }, `reopened mid-gust at ${g.t}`);
    assert.equal(perched(r), 5);
    g.step(500);
    n++;
  }
  assert.ok(n >= 5);
  // the jolt: every moment reopens at its end, five home, three in the line, two at the fence, Rafi asking
  const d = playToTen();
  d.ten();
  d.until(() => d.phase() === 'jolt');
  n = 0;
  while (d.phase() === 'jolt') {
    const r = reopen(d, d.L.save());
    onlyEightSettles(r, 7);
    d.step(300);
    n++;
  }
  assert.ok(n >= 5);
  // the bar's release: closed while the bells ring, it plays once from what was saved
  d.until(() => d.phase() === 'check' && d.snap().bar.open);
  d.tell(9);
  n = 0;
  while (d.events.filter((e) => e.type === 'ring').length < 4) {
    const r = reopen(d, d.L.save());
    r.until(() => r.events.filter((e) => e.type === 'ring').length === 4 && !r.busy(), 60_000, 'the replayed rings');
    assert.deepEqual(
      r.events.filter((e) => e.type === 'ring').map((e) => [e['perch'], e['calls'] !== null]),
      [
        [6, true],
        [7, true],
        [8, true],
        [9, false],
      ],
    );
    assert.equal(r.L.record().attempts.find((a) => a.id === 'roost.check')?.tries, 1);
    d.step(200);
    n++;
  }
  assert.ok(n >= 3);
});

// --- S2 ---------------------------------------------------------------------------------------------------------

test("S2 Rafi's example is kept whole: closed after either of his landings, it reopens with 3 + 2 and the child's 5 + 5 under the cover", () => {
  for (const landings of [1, 2]) {
    const d = new Driver();
    d.dawn();
    d.bring([...ROOF, ...BARREL, ...GRASS]);
    d.until(() => d.events.filter((e) => e.type === 'land' && e['by'] === 'rafi').length === landings, 60_000);
    for (const data of [lastSave(d), d.L.save()]) {
      const r = reopen(d, data);
      r.until(() => r.phase() === 'turn' && r.snap().line.length > 0, 120_000, "the child's turn");
      assert.equal(r.events.filter((e) => e.type === 'land' && e['by'] === 'rafi').length, 2 - landings, 'Rafi finishes only the remaining landings');
      assert.equal(perched(r), 5);
      assert.equal(r.snap().line.length, 5);
      assert.equal(r.snap().cover.down, true, 'the gust came before the turn');
      assert.deepEqual(r.L.record().facts.rafi_example, { from: 3, newcomers: 2 });
      r.playTurn('board');
      assert.equal(r.L.record().facts.turns[0]?.start, 5, "the child's own turn counts on from 5");
      assert.equal(r.L.record().facts.turns[0]?.waiting, 5);
    }
  }
});

test("S2 the dawn's told number is kept: told 4, closed while Rafi recounts, it reopens past the dawn with 4 recorded", () => {
  const d = new Driver();
  d.act(d.L.reachRoost());
  for (const g of ['gearling.01', 'gearling.02', 'gearling.03']) d.waitTap(g);
  d.tell(4);
  d.until(() => d.saysOf('rafi.count').length === 2, 60_000, 'Rafi recounting');
  const r = reopen(d);
  r.until(() => r.phase() === 'finding' && !r.snap().speech, 120_000);
  assert.equal(r.saysOf('rafi.dawn.ask').length, 0, 'he does not ask the child to count the three again');
  assert.equal(r.L.touchables().some((t) => t.id.startsWith('bell.')), false);
  assert.equal(r.snap().board.number, 3);
  assert.equal(r.L.record().facts.dawn?.told, 4);
  autopilot(r);
  assert.equal(r.L.record().facts.dawn?.told, 4, 'still 4 at the end');
});

test("S2 the check's tries survive a reload: 3, 3, reload, 8 is three tries in the attempt and on the grown-up page", () => {
  const d = toCheck();
  d.tell(3);
  d.until(() => d.phase() === 'check' && barWaiting(d) && !d.snap().speech, 120_000);
  d.tell(3);
  d.until(() => d.phase() === 'check' && barWaiting(d) && !d.snap().speech, 120_000);
  const r = reopen(d);
  r.until(() => r.phase() === 'check' && barWaiting(r), 120_000);
  r.tell(8);
  r.until(() => r.phase() === 'last-two', 120_000);
  const rec = r.L.record();
  assert.equal(rec.attempts.find((a) => a.id === 'roost.check')?.tries, 3);
  assert.equal(rec.facts.check?.tries, 3);
  assert.equal(rec.facts.check?.first, 3);
});

test('S2 the check stays cues-off across a reload: nothing glows during the welcome, and Rafi asks the same question again', () => {
  const d = toCheck();
  const r = reopen(d);
  let moments = 0;
  while (!(r.phase() === 'check' && r.snap().bar.open)) {
    const s = r.snap();
    assert.ok(
      s.perches.every((p) => !p.glow && p.plate === 'dark'),
      `a cue at ${s.t} in ${s.phase}: ${JSON.stringify(s.perches.map((p) => [p.glow, p.plate]))}`,
    );
    r.step(100);
    if (++moments > 2000) assert.fail('the check never reopened');
  }
  assert.equal(r.events.filter((e) => e.type === 'empty-glow' && (e['perches'] as number[]).length > 0).length, 0, 'no glow event');
  assert.equal(r.saysOf('rafi.jolt.ask').length, 1, 'he asks how many will be home again');
  const open = r.t;
  r.until(() => r.t >= open + 60_000, 120_000);
  assert.equal(r.events.filter((e) => e.type === 'tassel' && e['do'] === 'offer').length, 0, 'still no help before the first answer');
  r.tell(8);
  r.until(() => r.phase() === 'last-two', 120_000);
  assert.equal(r.L.record().facts.check?.first, 8);
});

test('S2 the count of ten is saved when it is complete: closed after the bell, before the cheer, it reopens at the jolt', () => {
  const d = playToTen();
  d.ten();
  d.until(() => d.events.some((e) => e.type === 'bell-of-ten'), 60_000);
  assert.equal(d.events.some((e) => e.type === 'cheer'), false, 'before the cheer');
  assert.equal((lastSave(d) as RoostSave).flags.tenBell, true);
  for (const data of [lastSave(d), d.L.save()]) {
    const r = reopen(d, data);
    r.until(() => r.phase() === 'check' && r.snap().bar.open, 120_000);
    assert.equal(r.saysOf('rafi.reveal').length, 0, 'Rafi does not ask for the count of ten again');
    assert.equal(r.L.record().facts.ten?.first, 'bell');
  }
});

test('S2 Gearlings that wait apart stay apart across a reload, in the order they came, and make the next turn', () => {
  const d = new Driver();
  d.dawn();
  d.bring(ROOF); // Rafi 3 + 2, the gust
  d.until(() => d.phase() === 'finding');
  d.bring(['gearling.07', 'gearling.08']);
  d.until(() => d.phase() === 'turn' && d.snap().line.length === 2 && d.can('board'));
  d.tap('board'); // the child's turn has begun
  d.bring(['gearling.10', 'gearling.06']);
  assert.deepEqual(d.snap().apart, ['gearling.10', 'gearling.06']);
  const r = reopen(d);
  r.until(() => r.phase() === 'turn' && r.snap().line.length > 0, 120_000);
  assert.deepEqual(r.snap().line, ['gearling.07', 'gearling.08'], "the question the child started: 5 and these two");
  assert.deepEqual(r.snap().apart, ['gearling.10', 'gearling.06']);
  r.playTurn('board');
  r.until(() => r.phase() === 'turn' && r.snap().line.length > 0, 120_000);
  assert.deepEqual(r.snap().line, ['gearling.10', 'gearling.06'], 'the next turn, in the order they came');
});

test('S2 the first try is the count that sent the first newcomer: board, board, a home one, then a newcomer finds a gap', () => {
  const d = new Driver();
  d.dawn();
  d.bring(BARREL); // Rafi 3 + 1
  d.until(() => d.phase() === 'finding');
  d.bring(ROOF); // the child's 4 + 2, with help, nothing covered
  d.until(() => d.phase() === 'turn' && d.snap().line.length === 2 && d.can('board'));
  const home4 = d.snap().perches[3]?.gearling as GearlingId;
  d.tap('board');
  d.tap('board');
  d.tap(home4);
  d.tap(d.snap().line[0] as string);
  d.until(() => d.events.some((e) => e.type === 'gap'), 30_000);
  d.until(() => !d.busy());
  d.playTurn('board');
  const t = d.L.record().facts.turns[0];
  assert.equal(t?.first, 'gap');
  assert.equal(t?.first_code, 'double-counted');
  assert.equal(t?.fixed, 'no-help');
});

test('S2 over-counting has one consequence: the number shown is the number said, never past eleven, no chime past ten', () => {
  const agree = (d: Driver): void => {
    d.step(20_000);
    const shown = d.events.filter((e) => e.type === 'number' && e['by'] === 'child').map((e) => e['n'] as number);
    const said = d.saysOf('sky.count').map((e) => e['n'] as number);
    assert.deepEqual(said, shown, 'every number shown is said, the same number');
    assert.ok(shown.every((n) => n >= 1 && n <= 11), `a number past eleven: ${shown.join(' ')}`);
    assert.ok(d.events.filter((e) => e.type === 'chime' && e['hollow'] !== true).every((e) => (e['n'] as number) <= 10), 'a chime past ten');
    checkEvents(d.events);
  };
  // the dawn: one Gearling tapped again and again, then the other two
  const d = new Driver();
  d.act(d.L.reachRoost());
  d.until(() => d.can('gearling.01'));
  for (let i = 0; i < 14; i++) if (d.can('gearling.01')) d.tap('gearling.01');
  if (d.can('gearling.02')) d.tap('gearling.02');
  if (d.can('gearling.03')) d.tap('gearling.03');
  agree(d);
  // it is still the dawn count, and counting the three once each goes on to Rafi's question
  assert.equal(d.phase(), 'dawn-count');
  for (const g of ['gearling.01', 'gearling.02', 'gearling.03']) d.waitTap(g);
  d.tell(3);
  d.until(() => d.phase() === 'finding');
  // the count of ten: one Gearling tapped again and again
  const t = playToTen();
  const mark = t.events.length;
  for (let i = 0; i < 14; i++) if (t.can('gearling.01')) t.tap('gearling.01');
  agree(t);
  assert.ok(t.since(mark).some((e) => e.type === 'replay'), 'the count replays and they count again');
  t.ten();
  t.until(() => t.phase() === 'check', 120_000);
});

test('S2 a damaged save is refused with a SaveError, never half-read, and the original is left as it was', () => {
  const d = new Driver();
  d.dawn();
  d.bring(BARREL);
  d.until(() => d.phase() === 'finding');
  const good = d.L.save();
  assert.doesNotThrow(() => migrate(good));
  const cases: [string, (s: Record<string, unknown>) => void][] = [
    ['the same Gearling on perches 1 and 4', (s) => ((s['perches'] as unknown[])[3] = 'gearling.01')],
    ['a gap in the perches', (s) => ((s['perches'] as unknown[])[1] = null)],
    ['no found', (s) => delete s['found']],
    ['found not a list', (s) => (s['found'] = 'roof')],
    ['no cover', (s) => delete s['cover']],
    ['no flags', (s) => delete s['flags']],
    ['a flag that is not true or false', (s) => ((s['flags'] as Record<string, unknown>)['asked'] = 'yes')],
    ['a perched Gearling saved as lost', (s) => ((s['where'] as Record<string, unknown>)['gearling.06'] = 'lost')],
    ['a Gearling saved in a place that does not exist', (s) => ((s['where'] as Record<string, unknown>)['gearling.07'] = 'moon')],
    ['a Gearling in the line but not in its order', (s) => ((s['where'] as Record<string, unknown>)['gearling.07'] = 'line')],
    ['an unknown Gearling', (s) => ((s['perches'] as unknown[])[4] = 'gearling.11')],
    ['no attempts', (s) => delete s['attempts']],
    ['attempts not a list', (s) => (s['attempts'] = {})],
    ['no facts', (s) => delete s['facts']],
    ['facts missing its trips', (s) => delete (s['facts'] as Record<string, unknown>)['trips']],
    ['no dawn', (s) => delete s['dawn']],
    ['no help memory', (s) => delete s['helpMemory']],
    ['a release for a question that is not open', (s) => (s['release'] = { which: 'check', n: 8 })],
    ['the board shown before the dawn count', (s) => ((s['flags'] as Record<string, unknown>)['dawnDone'] = false)],
  ];
  for (const [what, damage] of cases) {
    const bad = JSON.parse(JSON.stringify(good)) as Record<string, unknown>;
    damage(bad);
    const before = JSON.stringify(bad);
    assert.throws(() => migrate(bad), SaveError, `migrate accepted ${what}`);
    assert.equal(JSON.stringify(bad), before, `migrate changed the save it refused (${what})`);
    let events = 0;
    assert.throws(() => createRoostLesson({ save: bad, onEvent: () => events++ }), SaveError, `the lesson opened ${what}`);
    assert.equal(events, 0, 'nothing is played or saved from a save it refused');
  }
  assert.throws(() => migrate({ ...good, v: SAVE_VERSION + 1 }), /newer copy/);
  assert.equal(good.format, SAVE_FORMAT);
});

test('S2 asking the way with a follower in tow points home to the roost', () => {
  const d = new Driver();
  d.dawn();
  d.act(d.L.follow('gearling.06'));
  const where = { player: { x: 0, z: 0, on: 'ground' as const }, lost: { 'gearling.04': { x: 1000, z: 0 }, 'gearling.05': { x: 1200, z: 0 }, 'gearling.07': { x: 9000, z: 0 } } };
  const a = d.act(d.L.askWay(where));
  assert.equal(a.ok && a['goal'], 'roost');
  assert.equal(a.ok && a['point'], 'anchor.roost');
  // and the finding ladder's next-group step leads home too while one follows
  for (let i = 0; i < 4; i++) {
    d.L.touch('tassel', where);
    d.step(4000);
  }
  assert.equal(d.snap().help.level, 5);
  assert.equal(d.snap().help.target, 'anchor.roost');
});
