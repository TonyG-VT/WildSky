// The counting rules, on every case (RL 4.1, 4.3, 8; appendix A).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allRoutes, countCode, filledInOrder, hopOutcome, releasePlan, tenVerdict, toldCodes, tripSize } from '../src/index.ts';

const roostWith = (k: number): boolean[] => [false, ...Array.from({ length: 10 }, (_, i) => i < k)];

test('a number sends a Gearling to the perch with that number: land, bump, gap or no perch, on every roost and number', () => {
  for (let k = 0; k <= 10; k++) {
    const f = roostWith(k);
    assert.ok(filledInOrder(f));
    for (let n = -1; n <= 13; n++) {
      const r = hopOutcome(f, n);
      if (n < 1 || n > 10) assert.equal(r.outcome, 'no-perch', `k=${k} n=${n}`);
      else if (n <= k) assert.deepEqual(r, { outcome: 'bump', perch: n, below: null });
      else if (n === k + 1) assert.deepEqual(r, { outcome: 'land', perch: n, below: null });
      else assert.deepEqual(r, { outcome: 'gap', perch: n, below: n - 1 });
    }
  }
  assert.equal(hopOutcome(roostWith(3), 2.5).outcome, 'no-perch');
});

test('the bell bar rings from the next empty perch up to the number told (every home, waiting and number)', () => {
  for (let home = 0; home <= 10; home++) {
    for (let waiting = 0; waiting + home <= 10; waiting++) {
      for (let n = 1; n <= 10; n++) {
        const r = releasePlan(home, waiting, n);
        assert.equal(r.rings.length, Math.max(0, n - home));
        assert.equal(r.up + r.left, waiting);
        assert.equal(r.up + r.hollow, r.rings.length);
        // each ring calls the first waiting Gearling while any wait; after that, a chime for nobody
        let calledSoFar = 0;
        for (const ring of r.rings) {
          if (calledSoFar < waiting) assert.ok(ring.calls);
          else assert.ok(!ring.calls);
          if (ring.calls) calledSoFar++;
        }
        const exact = n === home + waiting && waiting > 0;
        if (exact) assert.equal(r.result, 'exact', `${home}+${waiting} told ${n}`);
        else if (n <= home) assert.equal(r.result, 'nothing');
        else if (n > home + waiting) assert.equal(r.result, waiting === 0 ? 'too-many' : 'too-many');
        else assert.equal(r.result, 'too-few');
      }
    }
  }
});

test("the check (5 under the cover, 3 waiting, 2 at the fence): only 8 settles it; every number gives one result (RL 8.3)", () => {
  const got = Array.from({ length: 10 }, (_, i) => {
    const r = releasePlan(5, 3, i + 1);
    return `${i + 1}:${r.result}:${r.up}up:${r.left}left:${r.hollow}hollow`;
  });
  assert.deepEqual(got, [
    '1:nothing:0up:3left:0hollow',
    '2:nothing:0up:3left:0hollow',
    '3:nothing:0up:3left:0hollow',
    '4:nothing:0up:3left:0hollow',
    '5:nothing:0up:3left:0hollow',
    '6:too-few:1up:2left:0hollow',
    '7:too-few:2up:1left:0hollow',
    '8:exact:3up:0left:0hollow',
    '9:too-many:3up:0left:1hollow',
    '10:too-many:3up:0left:2hollow',
  ]);
  // the last two (8 home, 2 waiting): only 10
  assert.deepEqual(
    Array.from({ length: 10 }, (_, i) => releasePlan(8, 2, i + 1).result),
    ['nothing', 'nothing', 'nothing', 'nothing', 'nothing', 'nothing', 'nothing', 'nothing', 'too-few', 'exact'],
  );
});

test("a told number's codes are the patterns it fits (RL 8.3 table; appendix A)", () => {
  assert.deepEqual(toldCodes('told', 5, 3, 2, 8), []);
  assert.deepEqual(toldCodes('told', 5, 3, 2, 3), ['forgot-the-start']);
  assert.deepEqual(toldCodes('told', 5, 3, 2, 5), ['said-the-start']);
  assert.deepEqual(toldCodes('told', 5, 3, 2, 7), ['counted-the-start', 'missed-one']);
  assert.deepEqual(toldCodes('told', 5, 3, 2, 9), ['double-counted', 'skipped-a-number']);
  assert.deepEqual(toldCodes('told', 5, 3, 2, 10), ['CNT-OVER', 'used-the-total']);
  assert.deepEqual(toldCodes('told', 5, 3, 2, 6), ['unknown']);
  assert.deepEqual(toldCodes('told', 8, 2, 0, 2), ['forgot-the-start']);
  assert.deepEqual(toldCodes('told', 8, 2, 0, 8), ['said-the-start']);
  assert.deepEqual(toldCodes('told', 8, 2, 0, 9), ['counted-the-start', 'missed-one']);
  assert.deepEqual(toldCodes('told', 8, 2, 0, 10), []);
  assert.deepEqual(toldCodes('dawn', 3, 0, 0, 3), []);
  assert.deepEqual(toldCodes('dawn', 3, 0, 0, 2), ['missed-one']);
  assert.deepEqual(toldCodes('dawn', 3, 0, 0, 4), ['double-counted']);
  assert.deepEqual(toldCodes('dawn', 3, 0, 0, 7), ['unknown']);
});

test("a count's taps show its mistake, on every kind of count-up turn (RL 8.1; appendix A)", () => {
  const kinds: [number, number, boolean][] = [];
  for (let n = 1; n <= 6; n++) kinds.push([4, n, false]);
  for (let n = 1; n <= 5; n++) kinds.push([5, n, true]);
  for (const [s, max] of [[6, 4], [7, 3], [8, 2], [9, 1]] as const) for (let n = 1; n <= max; n++) kinds.push([s, n, true]);
  assert.equal(kinds.length, 21);
  for (const [s, , covered] of kinds) {
    const right = s + 1;
    const bottom = Array.from({ length: Math.max(0, s - 5) }, (_, i) => 6 + i);
    const all = Array.from({ length: s }, (_, i) => i + 1);
    // right: from the board
    assert.equal(countCode({ start: 'board', perchedTaps: [], home: s, covered, first: right }), null);
    // from one: the first newcomer is 1
    assert.equal(countCode({ start: 'one', perchedTaps: [], home: s, covered, first: 1 }), 'forgot-the-start');
    // the board then a home one again: one too many
    const inView = covered ? bottom : all;
    if (inView.length > 0) assert.equal(countCode({ start: 'board', perchedTaps: [inView[inView.length - 1] as number], home: s, covered, first: right + 1 }), 'double-counted');
    if (!covered) {
      // counting all from one, right
      assert.equal(countCode({ start: 'one', perchedTaps: all, home: s, covered, first: right }), null);
      // counting all, one left out
      assert.equal(countCode({ start: 'one', perchedTaps: all.slice(1), home: s, covered, first: s }), 'missed-one');
    } else if (s > 5) {
      // the ones in view and the new ones from one: the five under the cover left out
      assert.equal(countCode({ start: 'one', perchedTaps: bottom, home: s, covered, first: s - 5 + 1 }), 'left-out-the-hidden');
      // from the cover's 5 straight to the new ones: the ones in view left out
      assert.equal(countCode({ start: 'cover5', perchedTaps: [], home: s, covered, first: 6 }), 'left-out-the-ones-in-view');
      // from the cover's 5 and the ones in view: right
      assert.equal(countCode({ start: 'cover5', perchedTaps: bottom, home: s, covered, first: right }), null);
      if (bottom.length > 1) assert.equal(countCode({ start: 'cover5', perchedTaps: bottom.slice(1), home: s, covered, first: s }), 'missed-one');
    }
  }
});

test('the count of ten rings the bell only for ten different Gearlings each counted once, last number ten', () => {
  assert.deepEqual(tenVerdict(10, 10), { done: true, bell: true, last: 10 });
  assert.deepEqual(tenVerdict(10, 11), { done: true, bell: false, last: 11 });
  assert.deepEqual(tenVerdict(9, 9), { done: false });
  assert.deepEqual(tenVerdict(9, 10), { done: false });
});

test('there are 368 ways to bring the seven home (the roof pair together, the barrel one, the long grass split any way)', () => {
  const r = allRoutes();
  assert.equal(r.length, 368);
  for (const route of r) assert.equal(route.reduce((n, t) => n + tripSize(t), 0), 7);
  assert.equal(new Set(r.map((x) => JSON.stringify(x))).size, 368);
});
