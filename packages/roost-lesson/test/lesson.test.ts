// The lesson's beats and consequences, one by one (DP7; RL sections 4, 5, 8).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GearlingId } from '../src/index.ts';
import { BARREL, Driver, GRASS, ROOF, checkEvents } from './helpers.ts';

/** Plays the dawn and the given trips, and stops at the first child turn after them (or returns false). */
function toTurn(d: Driver, trips: GearlingId[][]): void {
  d.dawn();
  for (let i = 0; i < trips.length; i++) {
    d.until(() => d.phase() === 'finding', 600_000, 'finding');
    d.bring(trips[i] as GearlingId[]);
    if (i < trips.length - 1) while (d.waitTurn()) d.playTurn('board');
  }
  assert.ok(d.waitTurn(), 'a child turn opens');
}

const kindsSaid = (d: Driver, from = 0): string[] => d.since(from).filter((e) => e.type === 'say').map((e) => e['kind'] as string);

test('dawn: the child counts the three and tells Rafi 3; he chalks it; then he asks for the rest', () => {
  const d = new Driver();
  d.act(d.L.reachRoost());
  assert.equal(d.phase(), 'dawn-count');
  assert.equal(d.snap().board.shown, false, "Rafi hasn't chalked his dawn tally");
  d.waitTap('gearling.02');
  d.waitTap('gearling.03');
  d.waitTap('gearling.01');
  const nums = d.events.filter((e) => e.type === 'number').map((e) => e['n']);
  assert.deepEqual(nums, [1, 2, 3]);
  assert.deepEqual(d.events.filter((e) => e.type === 'chime').map((e) => e['n']), [1, 2, 3]);
  d.tell(3);
  d.until(() => d.phase() === 'finding');
  assert.deepEqual(d.snap().board, { shown: true, marks: 3, number: 3, glow: false });
  const said = kindsSaid(d);
  assert.ok(said.includes('rafi.dawn.chalk'));
  assert.ok(!said.includes('rafi.count'), 'Rafi does not count them again after a right answer');
  assert.ok(said.indexOf('rafi.ask') > said.indexOf('rafi.dawn.chalk'));
  const rec = d.L.record();
  assert.deepEqual(rec.facts.dawn, { counted_all: true, told: 3, rafi_counted: false, walked_away: false });
  assert.equal(rec.attempts[0]?.outcome, 'done');
  checkEvents(d.events);
});

for (const n of [2, 4, 7]) {
  test(`dawn: told ${n}, Rafi counts them himself, touching each, says that's how many and chalks 3 (never a wrong number)`, () => {
    const d = new Driver();
    d.dawn(n);
    const said = kindsSaid(d);
    const counts = d.saysOf('rafi.count').map((e) => e['n']);
    assert.deepEqual(counts, [1, 2, 3]);
    assert.ok(said.includes('rafi.thats-how-many'));
    assert.equal(d.snap().board.number, 3);
    const rings = d.events.filter((e) => e.type === 'ring');
    assert.equal(rings.length, Math.max(0, n - 3), 'the bar rings from perch 4 up to the number told');
    for (const r of rings) assert.equal(r['calls'], null, 'nobody is waiting at dawn, so each ring calls nobody');
    assert.equal(d.L.record().facts.dawn?.told, n);
  });
}

test('dawn: a child who never taps is waited for, however long; Tassel ties its knot and gives no help', () => {
  const d = new Driver();
  d.act(d.L.reachRoost());
  d.until(() => d.t >= 3_600_000, 3_700_000);
  assert.equal(d.phase(), 'dawn-count');
  assert.equal(d.saysOf('rafi.count').length, 0, 'Rafi never takes the count over because the child is slow');
  assert.equal(d.events.filter((e) => e.type === 'tassel' && e['do'] === 'offer').length, 0);
  const a = d.L.touch('tassel');
  assert.ok(a.ok);
  assert.ok(a.events.some((e) => e.type === 'tassel' && e['do'] === 'knot'));
  assert.equal(d.snap().help.level, 0);
});

test('dawn: only walking away makes Rafi count them himself; then he chalks 3 and asks', () => {
  const d = new Driver();
  d.act(d.L.reachRoost());
  d.waitTap('gearling.01');
  d.act(d.L.walkAway());
  d.until(() => d.phase() === 'finding');
  assert.deepEqual(d.saysOf('rafi.count').map((e) => e['n']), [1, 2, 3]);
  assert.equal(d.snap().board.number, 3);
  const f = d.L.record().facts;
  assert.equal(f.dawn?.walked_away, true);
  assert.ok(f.notes.includes('walked-away-at-dawn'));
});

test("dawn: a Gearling tapped twice huffs and the count goes on (a double), with no chime for it", () => {
  const d = new Driver();
  d.act(d.L.reachRoost());
  d.waitTap('gearling.01');
  d.tap('gearling.01');
  assert.ok(d.events.some((e) => e.type === 'huff' && e['id'] === 'gearling.01'));
  d.tap('gearling.02');
  d.tap('gearling.03');
  assert.deepEqual(d.events.filter((e) => e.type === 'number').map((e) => e['n']), [1, 2, 3, 4]);
  assert.deepEqual(d.events.filter((e) => e.type === 'chime').map((e) => e['n']), [1, 3, 4]);
});

test("Rafi's worked example counts on from his board, one or two newcomers; taps on them only chirp", () => {
  const d = new Driver();
  d.dawn();
  d.bring(ROOF);
  d.until(() => d.phase() === 'rafi-shows');
  const a = d.L.touch('gearling.04');
  assert.ok(a.ok);
  assert.ok(a.events.some((e) => e.type === 'chirp'));
  assert.ok(!a.events.some((e) => e.type === 'number'), "it's his count");
  d.until(() => d.phase() === 'gust' || d.phase() === 'finding');
  const byRafi = d.events.filter((e) => e.type === 'number' && e['by'] === 'rafi').map((e) => `${String(e['id'])}:${String(e['n'])}`);
  assert.deepEqual(byRafi, ['board:3', 'gearling.04:4', 'gearling.05:5']);
  assert.deepEqual(d.events.filter((e) => e.type === 'land').map((e) => e['perch']), [4, 5]);
  assert.ok(kindsSaid(d).includes('rafi.example.last'));
  assert.ok(kindsSaid(d).includes('rafi.found.roof'), 'the roof pair is home: Rafi says where it was found');
});

test('the cover: once five or more are home, after a turn that ends with five to nine, a gust and the cover with its 5', () => {
  const d = new Driver();
  d.dawn();
  d.bring(ROOF);
  d.until(() => d.phase() === 'gust');
  d.until(() => d.phase() !== 'gust');
  assert.deepEqual(d.snap().cover, { down: true, chalk5: true });
  assert.ok(kindsSaid(d).includes('rafi.gust'));
  assert.equal(d.events.filter((e) => e.type === 'gust').length, 1);
});

test('starting again from one: the first newcomer hops to perch 1 and bumps the one there, then tumbles back', () => {
  const d = new Driver();
  toTurn(d, [BARREL, ROOF]); // Rafi 3+1, then the child's 4+2
  assert.equal(d.snap().perches.filter((p) => p.gearling).length, 4);
  const mark = d.events.length;
  d.count('from-one');
  d.until(() => !d.busy());
  const bump = d.since(mark).find((e) => e.type === 'bump');
  assert.ok(bump);
  assert.equal(bump['perch'], 1);
  assert.equal(bump['other'], 'gearling.01');
  assert.equal(bump['muffled'], false);
  assert.equal(d.since(mark).filter((e) => e.type === 'land').length, 0, 'a miss ends the count: nobody from it lands');
  assert.equal(d.snap().line.length, 2, 'both are back in the line');
  d.until(() => d.saysOf('rafi.bump', mark).length > 0, 5000);
  const r = d.saysOf('rafi.bump', mark)[0] as { at: number };
  assert.ok(r.at >= (bump.at as number) + 1000, 'Rafi reacts about a second later');
  assert.equal(d.L.record().attempts.at(-1)?.codes[0], 'forgot-the-start');
  // another try from the board lands everyone
  d.count('board');
  d.until(() => d.phase() !== 'turn');
  assert.equal(d.snap().perches.filter((p) => p.gearling).length, 6);
  const turn = d.L.record().facts.turns.at(-1);
  assert.equal(turn?.first, 'bump');
  assert.equal(turn?.fixed, 'no-help');
  d.until(() => kindsSaid(d, mark).includes('rafi.fixed'), 30_000, 'Rafi to name what the child fixed');
});

test('counting all from one is right while every home one is in view; leaving one out bumps the last full perch', () => {
  const d = new Driver();
  toTurn(d, [BARREL, ROOF]);
  const mark = d.events.length;
  d.count('missed-one');
  d.until(() => !d.busy());
  const bump = d.since(mark).find((e) => e.type === 'bump');
  assert.equal(bump?.['perch'], 4);
  assert.equal(d.L.record().attempts.at(-1)?.codes[0], 'missed-one');
  const mark2 = d.events.length;
  d.count('count-all');
  // counted home Gearlings hold still, a glint on each key; no habit plays during the count (DP7)
  assert.equal(d.since(mark2).filter((e) => e.type === 'glint' && e['on'] === true).length, 4);
  assert.ok(!d.since(mark2).some((e) => (e.type as string) === 'nod'));
  d.until(() => d.phase() !== 'turn');
  assert.equal(d.since(mark2).filter((e) => e.type === 'land').length, 2);
  assert.ok(d.snap().gearlings.every((g) => !g.glint), 'the glints clear when the count ends');
});

test('counting a home one again leaves a gap: the newcomer peeks at the empty perch below and hops back', () => {
  const d = new Driver();
  toTurn(d, [BARREL, ROOF]);
  const mark = d.events.length;
  d.count('double');
  d.until(() => !d.busy());
  const gap = d.since(mark).find((e) => e.type === 'gap');
  assert.equal(gap?.['perch'], 6);
  assert.equal(gap?.['below'], 5);
  assert.equal(d.since(mark).filter((e) => e.type === 'land').length, 0);
  assert.equal(d.L.record().attempts.at(-1)?.codes[0], 'double-counted');
});

test('under the cover: leaving out the hidden five bumps under the canvas; leaving out the ones in view bumps perch 6', () => {
  const d = new Driver();
  toTurn(d, [BARREL, GRASS, ROOF]); // Rafi 3+1, child 4+4, gust, then 8+2 under the cover, alone
  let s = d.snap();
  assert.equal(s.cover.down, true);
  assert.equal(s.perches.filter((p) => p.gearling).length, 8);
  const m1 = d.events.length;
  d.count('hidden-left-out'); // taps 6, 7, 8 as 1, 2, 3: the first newcomer gets 4
  d.until(() => !d.busy());
  const b1 = d.since(m1).find((e) => e.type === 'bump');
  assert.equal(b1?.['perch'], 4);
  assert.equal(b1?.['muffled'], true);
  assert.equal(d.L.record().attempts.at(-1)?.codes.at(-1), 'left-out-the-hidden');
  const m2 = d.events.length;
  d.count('in-view-left-out'); // the cover's 5, then the newcomer gets 6
  d.until(() => !d.busy());
  const b2 = d.since(m2).find((e) => e.type === 'bump');
  assert.equal(b2?.['perch'], 6);
  assert.equal(b2?.['muffled'], false);
  assert.equal(d.L.record().attempts.at(-1)?.codes.at(-1), 'left-out-the-ones-in-view');
  // the cover's 5, then the ones in view, then the newcomers: right
  const m3 = d.events.length;
  d.count('count-all');
  d.until(() => d.phase() !== 'turn');
  assert.equal(d.since(m3).filter((e) => e.type === 'land').length, 2);
  s = d.snap();
  assert.equal(s.perches.filter((p) => p.gearling).length, 10);
});

test('past ten there is no perch: the Gearling finds nowhere to go and comes back', () => {
  const d = new Driver();
  toTurn(d, [ROOF, GRASS, BARREL]); // Rafi 3+2, gust, 5+4 with help, then 9+1 alone
  assert.equal(d.snap().perches.filter((p) => p.gearling).length, 9);
  const mark = d.events.length;
  d.count('double'); // the board's 9, perch 9 again, then the newcomer gets 11
  d.until(() => !d.busy());
  const np = d.since(mark).find((e) => e.type === 'no-perch');
  assert.ok(np);
  assert.equal(np['n'], 11);
});

test('a miss ends the count: tapped fast from one, 4 + 5 never lands a Gearling by chance (the design sim finding)', () => {
  const d = new Driver();
  toTurn(d, [BARREL, [...ROOF, 'gearling.07', 'gearling.08', 'gearling.09']]); // Rafi 3+1, then 4+5
  assert.equal(d.snap().line.length, 5);
  const mark = d.events.length;
  for (const id of d.snap().line) d.tap(id);
  d.until(() => !d.busy());
  assert.equal(d.since(mark).filter((e) => e.type === 'land').length, 0);
  assert.equal(d.since(mark).filter((e) => e.type === 'bump').length, 1);
  assert.equal(d.snap().line.length, 5);
});

test('fast taps queue one hop at a time; a Gearling with a number cannot be tapped again until it lands or comes back', () => {
  const d = new Driver();
  toTurn(d, [BARREL, ROOF]);
  d.tap('board');
  const w = d.snap().line[0] as string;
  d.tap(w);
  const again = d.L.touch(w);
  assert.equal(again.ok, false);
  assert.equal(again.ok ? '' : again.refused, 'already-numbered');
  d.tap(d.snap().line[0] as string);
  d.until(() => d.phase() !== 'turn');
  const hops = d.events.filter((e) => e.type === 'hop' && e['by'] === 'child');
  assert.equal(hops.length, 2);
  assert.ok((hops[1]?.at as number) >= (hops[0]?.['arrives_at'] as number), 'the second sets off when the first has landed');
});

test('Gearlings that arrive while a turn is open wait apart and make the next turn', () => {
  const d = new Driver();
  toTurn(d, [BARREL, ROOF]);
  d.tap('board');
  d.bring(['gearling.07']);
  assert.ok(d.events.some((e) => e.type === 'wait-apart' && e['id'] === 'gearling.07'));
  assert.equal(d.snap().apart.length, 1);
  const a = d.L.touch('gearling.07');
  assert.ok(a.ok && a.events.some((e) => e.type === 'chirp'));
  for (const id of d.snap().line) d.tap(id);
  d.until(() => d.phase() === 'turn' && d.snap().line.includes('gearling.07' as GearlingId) && !d.busy());
  assert.deepEqual(d.snap().line, ['gearling.07']);
});

test('the count of ten: in any order, ten different Gearlings each once ring the bell 0.8 s after chime ten; Rafi cheers 1 s later', () => {
  const d = playToTen();
  d.ten([7, 2, 9, 1, 10, 4, 3, 8, 6, 5]);
  d.until(() => d.phase() === 'jolt');
  const lastChime = d.events.filter((e) => e.type === 'chime' && e['n'] === 10).at(-1) as { at: number };
  const bell = d.events.find((e) => e.type === 'bell-of-ten') as { at: number };
  const cheer = d.events.find((e) => e.type === 'cheer') as { at: number };
  assert.equal(bell.at - lastChime.at, 800);
  assert.equal(cheer.at - bell.at, 1000);
  assert.equal(d.events.filter((e) => e.type === 'hop').length > 0, true);
  const duringCount = d.events.filter((e) => e.at >= (d.events.find((x) => x.type === 'phase' && x['phase'] === 'ten')?.at as number) && e.at <= bell.at);
  assert.equal(duringCount.filter((e) => ['hop', 'land', 'hop-down'].includes(e.type)).length, 0, 'nothing on the perches moves during the count');
  assert.equal(d.L.record().facts.ten?.first, 'bell');
});

test('the count of ten: one left out, and after about 3 s it wiggles; no bell until it is counted', () => {
  const d = playToTen();
  d.ten([1, 2, 3, 4, 5, 7, 8, 9, 10]);
  const mark = d.events.length;
  d.step(2900);
  assert.equal(d.since(mark).filter((e) => e.type === 'wiggle').length, 0);
  d.step(200);
  const w = d.since(mark).find((e) => e.type === 'wiggle');
  assert.equal(w?.['id'], d.snap().perches[5]?.gearling);
  assert.equal(d.events.filter((e) => e.type === 'bell-of-ten').length, 0);
  d.tap(d.snap().perches[5]?.gearling as string);
  d.until(() => d.phase() === 'jolt');
  assert.equal(d.L.record().facts.ten?.first, 'skip');
});

test('the count of ten: one counted twice reaches eleven at the last one; the count replays, goes dark, and they count again', () => {
  const d = playToTen();
  d.ten([1, 2, 3, 4, 5, 5, 6, 7, 8, 9, 10]);
  assert.ok(d.events.some((e) => e.type === 'huff'));
  d.until(() => d.events.some((e) => e.type === 'replay'));
  const replay = d.events.find((e) => e.type === 'replay');
  assert.equal((replay?.['taps'] as string[]).length, 11);
  assert.equal(d.events.filter((e) => e.type === 'chime' && e['n'] === 11).length, 0, 'no chime for eleven');
  const during = d.L.touch(d.snap().perches[0]?.gearling as string);
  assert.equal(during.ok, false, 'no tap counts while the count replays');
  d.until(() => d.saysOf('rafi.ten.again').length > 0 && d.snap().gearlings.every((g) => !g.glint));
  d.until(() => !d.snap().speech);
  d.ten();
  d.until(() => d.phase() === 'jolt');
  const f = d.L.record().facts.ten;
  assert.equal(f?.first, 'double');
  assert.equal(f?.tries, 2);
});

test('the jolt: five hop down from the bottom row, the board drops one at a time, three line up, two go to the fence, the cover goes back on', () => {
  const d = playToTen();
  d.ten();
  d.until(() => d.phase() === 'check');
  const s = d.snap();
  assert.equal(s.perches.filter((p) => p.gearling).length, 5);
  assert.equal(s.line.length, 3);
  assert.equal(s.fence.length, 2);
  assert.deepEqual(s.cover, { down: true, chalk5: true });
  const boards = d.events.filter((e) => e.type === 'board').map((e) => e['marks']);
  assert.deepEqual(boards.slice(-5), [9, 8, 7, 6, 5]);
  assert.ok(s.perches.every((p) => !p.glow), 'at the check the empty perches do not glow');
  assert.ok(s.perches.every((p) => p.plate === 'dark'), 'at the check the plates are dark');
});

for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
  test(`the check, first answer ${n}: the roost does what ${n} says, and the child tries the same check again until 8`, () => {
    const d = playToTen();
    d.ten();
    d.until(() => d.phase() === 'check');
    d.tell(n);
    const expectUp = n <= 5 ? 0 : Math.min(3, n - 5);
    d.until(() => d.phase() !== 'check' || (d.snap().bar.open && !d.busy()), 600_000);
    const facts = d.L.record().facts.check;
    assert.equal(facts?.first, n);
    assert.equal(d.L.record().attempts.find((a) => a.id === 'roost.check')?.first_plan, n);
    const hollow = d.events.filter((e) => e.type === 'ring' && e['calls'] === null).length;
    assert.equal(hollow, Math.max(0, n - 8));
    assert.equal(d.events.filter((e) => e.type === 'ring' && e['calls'] !== null).length, expectUp);
    if (n === 8) {
      d.until(() => d.phase() === 'last-two');
    } else {
      // the same check again, with the cover lifted for more in view
      assert.equal(d.phase(), 'check');
      assert.equal(d.snap().cover.down, false);
      if (n > 8) {
        assert.equal(d.events.filter((e) => e.type === 'hop-down' && e['to'] === 'line').length, 3 + 3, 'the three called up hop back down');
        assert.equal(d.snap().perches.filter((p) => p.gearling).length, 5);
      }
      const home = d.snap().perches.filter((p) => p.gearling).length;
      d.tell(home + d.snap().line.length);
      d.until(() => d.phase() === 'last-two');
      assert.equal(d.L.record().facts.check?.first, n, 'the record keeps the first answer');
    }
    d.tell(10);
    d.until(() => d.phase() === 'done');
    assert.equal(d.events.filter((e) => e.type === 'bell-of-ten').length, 2);
  });
}

test('the check: no help and nothing rings before the first answer; Tassel ties its knot at 8 s', () => {
  const d = playToTen();
  d.ten();
  d.until(() => d.phase() === 'check' && d.snap().bar.open);
  const open = d.t;
  d.until(() => d.t >= open + 300_000, 400_000);
  assert.equal(d.events.filter((e) => e.type === 'tassel' && e['do'] === 'offer' && e.at > open).length, 0);
  assert.equal(d.events.filter((e) => e.type === 'ring').length, 0);
  const knot = d.events.find((e) => e.type === 'tassel' && e['do'] === 'knot' && e.at >= open);
  assert.ok(knot);
  assert.ok(Math.abs((knot.at as number) - (open + 8000)) <= 100);
  const a = d.L.touch('tassel');
  assert.ok(a.ok && a.events.some((e) => e.type === 'tassel' && e['do'] === 'knot'));
  assert.equal(d.snap().help.level, 0);
  // the two at the fence never follow during the check
  const f = d.L.follow(d.snap().fence[0] as string);
  assert.equal(f.ok, false);
  const t = d.L.touch(d.snap().fence[0] as string);
  assert.ok(t.ok && t.events.some((e) => e.type === 'chirp'));
});

test("the check's ticks: a tap on a waiting Gearling leaves a tick and says no number; the ticks clear when the bar rings", () => {
  const d = playToTen();
  d.ten();
  d.until(() => d.phase() === 'check' && d.snap().bar.open);
  const [a, b] = d.snap().line;
  d.tap(a as string);
  d.tap(b as string);
  d.tap(a as string);
  assert.ok(d.events.some((e) => e.type === 'tick' && e['id'] === a && e['on'] === true));
  assert.ok(d.events.some((e) => e.type === 'wiggle' && e['id'] === a));
  assert.equal(d.events.filter((e) => e.type === 'number' && e.at >= d.t - 10).length, 0);
  d.tell(8);
  assert.ok(d.snap().gearlings.every((g) => !g.tick));
});

test('the last two: 9 leaves one waiting and the child tells again; 10 rings the bell of ten once; Rafi thanks; done', () => {
  const d = playToTen();
  d.ten();
  d.until(() => d.phase() === 'check');
  d.tell(8);
  d.until(() => d.phase() === 'last-two');
  assert.equal(d.snap().line.length, 2);
  d.tell(9);
  d.until(() => d.snap().bar.open && !d.busy());
  assert.equal(d.snap().line.length, 1);
  d.tell(10);
  d.until(() => d.phase() === 'done');
  assert.equal(d.events.filter((e) => e.type === 'bell-of-ten' && e['once'] === true).length, 1);
  const thanks = d.saysOf('rafi.thanks')[0];
  assert.ok(thanks && typeof thanks['facts'] === 'object');
  assert.equal(d.L.record().facts.last_two?.first, 9);
  assert.ok(d.events.some((e) => e.type === 'done'));
  checkEvents(d.events);
});

test('one then six: no gust before the roost is full, so the cover comes first at the jolt, and the record says so', () => {
  const d = new Driver();
  d.dawn();
  d.bring(BARREL);
  d.until(() => d.phase() === 'finding');
  d.bring([...ROOF, ...GRASS]);
  while (d.waitTurn()) d.playTurn('board');
  assert.equal(d.events.filter((e) => e.type === 'gust').length, 0);
  d.ten();
  d.until(() => d.phase() === 'check');
  assert.deepEqual(d.snap().cover, { down: true, chalk5: true });
  d.tell(8);
  d.until(() => d.phase() === 'last-two');
  assert.ok(d.L.record().facts.notes.includes('cover-new-at-check'));
  assert.equal(d.L.record().facts.check?.cover_new, true);
});

test('a Gearling found before Rafi has asked waits beside the roost and joins the first homecoming', () => {
  const d = new Driver();
  d.act(d.L.reachRoost());
  d.bring(BARREL);
  assert.ok(d.events.some((e) => e.type === 'wait-beside'));
  for (const g of ['gearling.01', 'gearling.02', 'gearling.03']) d.waitTap(g);
  d.tell(3);
  d.until(() => d.phase() === 'rafi-shows');
  d.until(() => d.phase() === 'finding');
  assert.equal(d.snap().perches.filter((p) => p.gearling).length, 4);
  assert.deepEqual(d.L.record().facts.rafi_example, { from: 3, newcomers: 1 });
});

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
