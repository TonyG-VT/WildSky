import { expect, it } from 'vitest';
import { draw, newLedger, resumeJob } from '../../packages/jobs/depth/index.ts';
import { helpAt, ladder, slipHint } from '../../packages/jobs/depth/help.ts';
import { auditItem } from '../../packages/jobs/depth/self-check/math.ts';
import { finish, single } from './helpers.ts';

it('self-check N4: the number order accepts a wrong permutation but rejects incomplete, duplicate and foreign numerals', () => {
  const job = single('dock-order');
  const p = job.snapshot().round!.problem;
  if (p.mode !== 'numeral-order') throw new Error('Expected a number order');
  const wrong = [...p.numerals].sort((a, b) => b - a);
  const before = job.save();
  for (const values of [wrong.slice(1), [wrong[0]!, ...wrong.slice(0, -1)], [...wrong.slice(0, -1), 99]]) {
    expect(() => job.setPlan({ move: 'numeral-order', values })).toThrow(RangeError);
    expect(job.save()).toEqual(before);
  }
  job.setPlan({ move: 'numeral-order', values: wrong });
  expect(job.release()).toEqual({
    correct: false,
    slips: ['unknown'],
    world: { kind: 'number-order', values: wrong },
  });
  expect(finish(job).skills.ME1!.rows[0]?.credit).toBe(8);
});

it('self-check N4: every number-order help rung rejects a planted dial even when the hint mentions the order', () => {
  const item = draw('dock-order', 'audit');
  for (const rung of ladder.slice(1)) {
    const planted: typeof helpAt = (p, level) => level === rung ? 'Look at the order dial.' : helpAt(p, level);
    expect(() => auditItem(item, slipHint, planted)).toThrow(/dial/i);
  }
});

it.each(['both-sides', 'slate-missing'])('self-check N4: fresh %s visits require balancing different pairs', (template) => {
  let ledger = newLedger();
  const pairs = new Set<string>();
  for (let i = 0; i < 8; i++) {
    const job = single(template, { ledger, seed: 'practice/' + i });
    const p = job.snapshot().round!.problem;
    if (p.kind !== 'balance') throw new Error('Expected a balance');
    const pair = [...p.left].sort().join('+');
    expect.soft(pairs.has(pair)).toBe(false);
    expect.soft(p.left.some((n) => p.right.includes(n))).toBe(false);
    pairs.add(pair);
    ledger = finish(job);
  }
  expect(pairs.size).toBe(8);
});

it.each([
  ['both-sides', 'weights', [5, '?']],
  ['slate-missing', 'missing', ['?', 5]],
] as const)('self-check N4: old %s draft and release indexes keep their saved equations and task IDs', (template, mode, right) => {
  const oldPairs = [[3, 3], [3, 5], [5, 2], [4, 5], [6, 4], [3, 4], [5, 5]];
  for (const [i, left] of oldPairs.entries()) {
    const seed = 'existing/' + i;
    const savedPick = { seed, index: i + 1 };
    const task = JSON.stringify([template, seed, { kind: 'balance', mode, left, right }]);
    const saved = single(template, { seed }).save();
    const draft = resumeJob({ ...saved, attempt: { ...saved.attempt, pendingBalanceDraw: savedPick } });
    expect(draft.snapshot().round!.task).toBe(task);
    const ledger = finish(draft);
    const replay = single(template, { seed, ledger });
    expect(replay.snapshot().round!.task).toBe(task);
    expect(finish(replay).skills.EQ2!.rows).toHaveLength(1);
  }
});
