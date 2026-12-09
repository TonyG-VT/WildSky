import { expect, it } from 'vitest';
import {
  createJob,
  credit,
  defaultSwitches,
  draw,
  ladder,
  resumeJob,
  slipHint,
} from '../../packages/jobs/depth/index.ts';
import { score } from '../../packages/jobs/depth/progress.ts';
import { evaluate } from '../../packages/jobs/depth/rules.ts';
import { solve, witnesses } from '../../packages/jobs/depth/self-check/solver.ts';
import { finish, single } from './helpers.ts';

it('self-check: both visits at Bea’s scale present the requested equations and weights in order', () => {
  const expected = [
    [
      'bea-weights',
      ['[[7],[3,4]]', '[[5],["?"]]', '[[5],[2,"?"]]', '[["?",3],[8]]', '[["?",2],[9]]', '[[4,3],[5,"?"]]'],
    ],
    ['bea-slate', ['[[7],[8,-1]]', '[[5,2],[2,5]]', '[[4,1],[5,2]]', '[[6,2],["?",5]]']],
  ] as const;
  for (const [id, equations] of expected) {
    const job = createJob(id, { seed: 'bea', sitting: { session: 0, realMs: 0 } });
    for (const equation of equations) {
      const p = job.snapshot().round!.problem;
      if (p.kind !== 'balance') throw new Error();
      expect(JSON.stringify([p.left, p.right])).toBe(equation);
      expect(job.snapshot().world).toBeNull();
      expect(() => job.release()).toThrow();
      job.setPlan(solve(p).plan);
      expect(job.snapshot().world).toBeNull();
      const res = job.release();
      expect(res.correct).toBe(true);
      if (res.world.kind !== 'pans') throw new Error();
      expect(res.world.down).toBe(equation === '[[4,1],[5,2]]' ? 'right' : 'level');
      expect(() => job.release()).toThrow();
      job.next();
    }
    expect(job.snapshot().finished).toBe(true);
  }
});

it('self-check: a slate call binds before the catch and the physical tilt ignores the call', () => {
  const job = single('slate-unequal');
  job.setPlan({ move: 'call', claim: true });
  expect(job.snapshot().world).toBeNull();
  expect(job.release()).toMatchObject({
    correct: false,
    slips: ['answer-comes-next'],
    world: { down: 'right', left: 5, right: 7, notches: 2 },
  });
  const row = finish(job).skills.EQ1!.rows[0];
  expect(row).toMatchObject({ credit: 8, first: { move: 'call', claim: true } });
});

it('self-check N2: previewing Bea preserves the whole save and the first played seven-balances anchor', () => {
  const sitting = { session: 1, realMs: 0 };
  const preview = createJob('bea-weights', { seed: 'peek', sitting });
  const before = preview.save();
  const view = preview.snapshot();
  expect(view.round?.problem).toMatchObject({ left: [7], right: [3, 4] });
  expect(preview.snapshot()).toEqual(view);
  expect(preview.save()).toEqual(before);
  expect(() => preview.release()).toThrow();
  preview.tassel();
  preview.setPlan({ move: 'show' });
  expect(() => preview.release({ session: 0, realMs: 0 })).toThrow();
  expect(preview.evidence()).toEqual(before.ledger);

  const firstPlay = createJob('bea-weights', { seed: 'real-first-play', sitting, ledger: preview.evidence() });
  expect(firstPlay.snapshot().round?.problem).toEqual(view.round?.problem);
  expect(finish(firstPlay).balanceDraws).toEqual({ 'seven-balances': [{ seed: 'real-first-play', index: 0 }] });
});

it('self-check N2: a mid-visit peek leaves match-five available on a fresh seed', () => {
  const sitting = { session: 1, realMs: 0 };
  const job = createJob('bea-weights', { seed: 'first', sitting });
  const committed = finish(job);
  job.next();
  const match = job.snapshot().round!;
  expect(match.problem).toMatchObject({ mode: 'weights', left: [5], right: ['?'] });
  expect(job.evidence()).toEqual(committed);
  const later = createJob('bea-weights', { seed: 'later', sitting, ledger: job.evidence() });
  expect(later.snapshot().round!.problem).not.toMatchObject({ left: [7], right: [3, 4] });
  finish(later);
  later.next();
  expect(later.snapshot().round!.problem).toEqual(match.problem);
});

it('self-check N2: a balance draft survives resume and its first wrong release records the shown variant once', () => {
  const anchor = finish(single('match-five', { seed: 'anchor' }));
  const job = single('match-five', { seed: 'variant', ledger: anchor });
  const variant = job.snapshot().round!;
  expect(variant.problem).not.toMatchObject({ left: [5] });
  job.setPlan({ move: 'load', weights: [] });
  expect(job.evidence()).toEqual(anchor);
  const resumed = resumeJob(job.save());
  expect(resumed.snapshot().round).toEqual(variant);
  expect(resumed.release().correct).toBe(false);
  const afterMiss = resumed.evidence();
  const draws = afterMiss.balanceDraws!['match-five']!;
  expect(draws).toHaveLength(2);
  expect(draws[1]).toMatchObject({ seed: 'variant' });
  expect(draws[1]!.index).toBeGreaterThan(0);
  const replay = single('match-five', { seed: 'variant', ledger: afterMiss });
  expect(replay.snapshot().round).toEqual(variant);
  expect(finish(replay).balanceDraws).toEqual(afterMiss.balanceDraws);
  expect(resumed.release().correct).toBe(false);
  expect(finish(resumed).balanceDraws).toEqual(afterMiss.balanceDraws);
});

it('self-check: equal spans at different starts compare by length, with both off-bolt directions observable', () => {
  const p = draw('mound', 'stick').round.problem;
  if (p.mode !== 'stick') throw new Error();
  for (const b of p.pieces) {
    const start = p.end - b.length;
    const res = evaluate(p, { move: 'stick', start, collar: p.end, piece: b.id });
    expect(res.world).toMatchObject({ measured: b.length, length: b.length, start });
    expect(res.slips.includes('stick-off-bolt')).toBe(start !== p.bolt);
    expect(res.correct).toBe(start === p.bolt);
  }
  const spare = p.pieces.find((b) => b.length === p.end - p.bolt)!;
  expect(evaluate(p, { move: 'stick', start: p.bolt + 1, collar: p.end + 1, piece: spare.id })).toMatchObject(
    {
      correct: false,
      world: { fit: 'fits' },
      slips: ['stick-off-bolt'],
    },
  );
});

it('self-check: preserves every block coordinate and the dial through the release, correction and reload', () => {
  const job = single('slot-a');
  const p = job.snapshot().round!.problem;
  const gap = witnesses(p).gap!;
  if (gap.move !== 'blocks') throw new Error();
  for (const b of gap.blocks) job.placeBlock(b);
  job.setMarker(gap.dial);
  expect(job.snapshot().plan).toEqual(gap);
  const miss = job.release();
  expect(miss).toMatchObject({
    correct: false,
    world: { fit: 'too-short', daylight: true, blocks: gap.blocks },
  });
  const resumed = resumeJob(JSON.parse(JSON.stringify(job.save())));
  expect(resumed.snapshot()).toEqual(job.snapshot());
  const row = finish(resumed).skills.ME2!.rows[0];
  expect(row).toMatchObject({ first: gap, firstResult: miss, credit: 8 });
  const repeated = single('slot-a', { ledger: resumed.evidence() });
  expect(finish(repeated).skills.ME2!.rows).toEqual([row]);
});

it('self-check: trying a spare cannot be turned into unseen evidence by reopening the same task', () => {
  for (const moveEvidence of [false, true]) {
    const j = single('pier', { switches: { moveEvidence } });
    const p = j.snapshot().round!.problem;
    if (p.mode !== 'fit') throw new Error();
    const ordered = p.pieces.slice().sort((a, b) => a.length - b.length);
    j.tryPiece(ordered[0]!.id);
    const retry = single('pier', { ledger: j.evidence(), switches: { moveEvidence } });
    expect(finish(retry).skills.ME1).toBeUndefined();
    const replay = single('pier', { ledger: retry.evidence(), switches: { moveEvidence } });
    expect(finish(replay).skills.ME1).toBeUndefined();
  }
});

it('self-check: all credit values, first release and maximum help survive a new try and a new session', () => {
  expect(credit).toEqual({
    world: 10,
    'self-corrected': 8,
    attention: 6,
    strategy: 4,
    scaffold: 3,
    steps: 2,
    together: 1,
  });
  for (const [i, level] of ladder.entries()) {
    const j = single('chalk-number');
    const p = j.snapshot().round!.problem;
    if (p.mode !== 'numeral') throw new Error();
    for (let n = 0; n < i; n++) j.tassel();
    j.setMarker(0);
    j.release();
    expect(j.snapshot().help).toBe('world');
    const r = single('chalk-number', { ledger: j.evidence(), sitting: { session: 2, realMs: 86400000 } });
    const row = finish(r).skills.ME2!.rows[0];
    expect(row).toMatchObject({
      highest: level,
      credit: i === 0 ? 8 : credit[level],
      first: { move: 'dial', dial: 0 },
    });
    const alone = single('chalk-number');
    for (let n = 0; n < i; n++) alone.tassel();
    expect(finish(alone).skills.ME2!.rows[0]!.credit).toBe(credit[level]);
  }
});

it('self-check: incomplete, mismatched and nonfinite inputs cannot release a result or change the first plan', () => {
  const j = single('slot-a');
  const original = j.save();
  expect(() => j.release()).toThrow();
  expect(() => j.placeBlock({ id: 'unit-0', x: NaN, y: 0 })).toThrow();
  expect(() => j.setPlan({ move: 'dial', dial: 4 })).toThrow();
  expect(() => j.setMarker(Infinity)).toThrow();
  expect(() =>
    j.setPlan({
      move: 'blocks',
      blocks: [
        { id: 'unit-0', x: 0, y: 0 },
        { id: 'unit-0', x: 1, y: 0 },
      ],
      dial: 2,
    }),
  ).toThrow();
  expect(j.save()).toEqual(original);
  const b = single('covered-sack');
  expect(() => b.setPlan({ move: 'load', weights: [-4, 11] })).toThrow();
  expect(() => b.setPlan({ move: 'load', weights: [0.5] })).toThrow();
});

it('self-check: the four proposals start off and the actual Tassel strategy hint follows the observed slip', () => {
  expect(defaultSwitches).toEqual({
    moveEvidence: false,
    recordStrategy: false,
    repeatedSlipSideMission: false,
    mixedSecureCheck: false,
  });
  const j = single('slot-b');
  j.setPlan(witnesses(j.snapshot().round!.problem).gap!);
  j.release();
  expect(j.tassel().level).toBe('attention');
  expect(j.tassel()).toEqual({ level: 'strategy', hint: slipHint.gap });
  expect(j.evidence().sideMissions).toEqual([]);
  expect(finish(j).skills.ME2!.rows[0]).not.toHaveProperty('strategy');
});

it('self-check: the collar stays at the measurement while choosing a spare, including across a mid-measure save', () => {
  const j = single('mound');
  const p = j.snapshot().round!.problem;
  if (p.mode !== 'stick') throw new Error();
  expect(() => j.slideCollar(p.end)).toThrow();
  j.placeStick(p.bolt + 1);
  j.slideCollar(p.end);
  expect(j.snapshot().world).toBeNull();
  expect(() => j.release()).toThrow();
  const carried = resumeJob(JSON.parse(JSON.stringify(j.save())));
  const short = p.pieces.find((b) => b.length === p.end - p.bolt - 1)!;
  carried.pickSpare(short.id);
  expect(carried.release()).toMatchObject({ correct: false, slips: ['stick-off-bolt', 'too-short'] });
  carried.placeStick(p.bolt);
  expect(carried.snapshot().stick?.collar).toBe(p.end - 1);
  carried.slideCollar(p.end);
  carried.pickSpare(p.pieces.find((b) => b.length === p.end - p.bolt)!.id);
  expect(carried.release()).toMatchObject({
    correct: true,
    world: { measured: p.end - p.bolt, fit: 'fits' },
  });
});

it('self-check: a child can lift a weight or a block and repair the same arrangement by hand', () => {
  const pan = single('both-sides');
  for (const weight of [1, 1, 5]) pan.placeWeight(weight);
  expect(pan.release()).toMatchObject({
    correct: false,
    slips: ['answer-comes-next'],
    world: { down: 'right', notches: 5 },
  });
  pan.liftWeight(2);
  expect(pan.release()).toMatchObject({ correct: true, world: { down: 'level' } });
  const slot = single('slot-a');
  const p = slot.snapshot().round!.problem;
  const overlap = witnesses(p).overlap!;
  if (overlap.move !== 'blocks') throw new Error();
  for (const b of overlap.blocks) slot.placeBlock(b);
  slot.setMarker(overlap.dial);
  expect(slot.release().slips).toEqual(['overlap']);
  slot.liftBlock(overlap.blocks[0]!.id);
  slot.setMarker(overlap.dial - 1);
  expect(slot.release().correct).toBe(true);
});

it('self-check: only the contract’s three-picture prediction has the zero-credit correction exception', () => {
  for (const level of ladder) {
    expect(score(false, level, 'three-picture')).toBe(0);
    expect(score(true, level, 'three-picture')).toBe(credit[level]);
  }
});

it.each(['mound', 'flume'])(
  'self-check F3: a physical fit after a missed %s measurement cannot release the stick check',
  (template) => {
    const job = single(template);
    const p = job.snapshot().round!.problem;
    if (p.mode !== 'stick') throw new Error();
    const wrong = witnesses(p)['stick-off-bolt']!;
    const right = solve(p).plan;
    if (right.move !== 'stick') throw new Error();
    job.setPlan(wrong);
    expect(job.release().correct).toBe(false);
    const retry = resumeJob(job.save());
    const fit = retry.tryPiece(right.piece);
    expect(fit.world).toMatchObject({ kind: 'brace', fit: 'fits' });
    expect(retry.snapshot().finishedRound).toBe(false);
    expect(retry.evidence().skills.ME1?.rows).toHaveLength(0);
    expect(() => retry.release()).toThrow();
    const reopened = single(template, { ledger: retry.evidence() });
    expect(finish(reopened).skills.ME1?.rows).toHaveLength(0);
    expect(finish(retry).skills.ME1?.rows).toHaveLength(0);
    const measured = single(template);
    measured.setPlan(wrong);
    measured.release();
    expect(finish(measured).skills.ME1!.rows[0]!.credit).toBe(8);
  },
);

it('self-check F6: calling a slate true diagnoses using the first term after equals only when it matches the left total', () => {
  const job = single('slate-unequal');
  job.setPlan({ move: 'call', claim: true });
  expect(job.release().slips).toEqual(['answer-comes-next']);
  job.tassel();
  expect(job.tassel().hint).toBe(slipHint['answer-comes-next']);
  const other = { kind: 'balance' as const, mode: 'slate' as const, left: [2, 2], right: [3, 2] };
  expect(evaluate(other, { move: 'call', claim: true }).slips).toEqual(['unknown']);
  expect(evaluate(other, { move: 'call', claim: false }).slips).toEqual([]);
});
