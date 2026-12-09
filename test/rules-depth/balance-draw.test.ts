import { expect, it } from 'vitest';
import { draw, visits } from '../../packages/jobs/depth/index.ts';
import type { BalanceDraw } from '../../packages/jobs/depth/content.ts';
import { finish, single } from './helpers.ts';

it('self-check: the public draw and a fresh job open the same balance problem and task', () => {
  const templates = new Set(visits.flatMap((v) =>
    v.rounds.map((slot) => typeof slot === 'string' ? slot : slot.template),
  ));
  for (const seed of ['test-seed-2', 'another-learner']) {
    for (const template of templates) {
      const round = single(template, { seed }).snapshot().round!;
      if (round.problem.kind === 'balance') expect(draw(template, seed).round, template).toEqual(round);
    }
  }
});

it('self-check: supplying public draw history previews the same return as the learner ledger', () => {
  const template = 'five-is-two-plus';
  const ledger = finish(single(template, { seed: 'first' }));
  const history: BalanceDraw[] = ledger.balanceDraws![template]!.slice();
  const revisit = single(template, { seed: 'return', ledger }).snapshot().round!;
  expect(draw(template, 'return', history).round).toEqual(revisit);
  expect(history).toEqual([{ seed: 'first', index: 0 }]);
  expect(draw(template, 'return', history, true).round).toEqual(revisit);
  expect(history).toHaveLength(2);
  expect(draw(template, 'first', history).round).toEqual(draw(template, 'first').round);
});
