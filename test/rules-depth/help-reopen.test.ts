import { expect, it } from 'vitest';
import { solve } from '../../packages/jobs/depth/self-check/solver.ts';
import { finish, single } from './helpers.ts';

it('self-check F10: help accepted before release survives a ledger-only return', () => {
  const job = single('five-is-two-plus');
  for (let i = 0; i < 5; i++) job.tassel();
  const ledger = job.evidence();
  expect(ledger.balanceDraws).toBeUndefined();
  expect(ledger.skills).toEqual({});
  const retry = single('five-is-two-plus', { ledger });
  expect(retry.snapshot().help).toBe('world');
  retry.tassel();
  const row = finish(retry).skills.EQ2!.rows[0]!;
  expect(row).toMatchObject({ highest: 'together', credit: 1, firstSkillCorrect: true });
});

it('self-check F10: an identified gap gets its hint even when another offset is unexplained', () => {
  const job = single('slot-a');
  const plan = solve(job.snapshot().round!.problem).plan;
  if (plan.move !== 'blocks') throw new Error('Expected block bench');
  const blocks = plan.blocks.map((b, i) => i === 0 ? { ...b, x: b.x - 0.5 } : b);
  job.setPlan({ ...plan, blocks });
  expect(job.release().slips).toEqual(expect.arrayContaining(['unknown', 'gap']));
  job.tassel();
  expect(job.tassel()).toEqual({ level: 'strategy', hint: 'Can light get through?' });
});

it('self-check F10: accepting help before trying a spare preserves physical exposure', () => {
  const job = single('pier');
  const plan = solve(job.snapshot().round!.problem).plan;
  if (plan.move !== 'fit') throw new Error('Expected a spare');
  job.tassel();
  expect(job.tryPiece(plan.piece).correct).toBe(true);
  expect(job.evidence().skills.ME1?.rows ?? []).toHaveLength(0);
});

it('self-check F10: another Bea visit cannot replace an assisted draft or its credit on return', () => {
  const template = 'five-is-two-plus';
  const helped = single(template, { seed: 'helped' });
  const original = helped.snapshot().round!;
  for (let i = 0; i < 5; i++) helped.tassel();
  let ledger = helped.evidence();
  expect(ledger.balanceDraws).toBeUndefined();
  ledger = finish(single(template, { seed: 'other', ledger }));
  expect(ledger.balanceDraws?.[template]).toEqual([{ seed: 'other', index: 0 }]);

  const reopened = single(template, { seed: 'helped', ledger });
  expect(reopened.snapshot().round).toEqual(original);
  expect(reopened.evidence().balanceDraws).toEqual(ledger.balanceDraws);
  ledger = finish(reopened);
  expect(ledger.skills.EQ2!.rows.at(-1)).toMatchObject({ task: original.task, highest: 'together', credit: 1 });
  expect(ledger.balanceDraws?.[template]).toEqual([{ seed: 'other', index: 0 }, { seed: 'helped', index: 0 }]);
});
