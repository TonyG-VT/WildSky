import { expect, it } from 'vitest';
import { resumeJob } from '../../packages/jobs/depth/index.ts';
import { solve } from '../../packages/jobs/depth/self-check/solver.ts';
import { single } from './helpers.ts';

it('self-check F8: an unmarked layout survives editing and reload without committing a first cut', () => {
  const job = single('slot-b');
  const solution = solve(job.snapshot().round!.problem).plan;
  if (solution.move !== 'blocks') throw new Error('Expected a block plan');
  for (const block of solution.blocks) job.placeBlock(block);
  const last = solution.blocks.at(-1)!;
  job.liftBlock(last.id);
  job.placeBlock(last);

  const draft = job.save();
  for (const attempt of [job, resumeJob(JSON.parse(JSON.stringify(draft)))]) {
    expect(() => attempt.release()).toThrow(RangeError);
    expect(attempt.save()).toEqual(draft);
    expect(attempt.snapshot()).toMatchObject({ blocks: solution.blocks, plan: null, world: null });
    attempt.setMarker(solution.dial);
    expect(attempt.release().correct).toBe(true);
    expect(attempt.evidence().skills.ME2!.rows[0]).toMatchObject({ first: solution, credit: 10 });
  }
});

it('self-check F8: an explicitly set zero is a real cut even when set before placing any blocks', () => {
  const job = single('slot-b');
  const solution = solve(job.snapshot().round!.problem).plan;
  if (solution.move !== 'blocks') throw new Error('Expected a block plan');
  job.setMarker(0);
  for (const block of solution.blocks) job.placeBlock(block);
  const resumed = resumeJob(job.save());
  expect(resumed.release()).toMatchObject({ correct: false, slips: ['counting-slip'], world: { length: 0 } });
  resumed.setMarker(solution.dial);
  resumed.release();
  expect(resumed.evidence().skills.ME2!.rows[0]).toMatchObject({ first: { dial: 0 }, credit: 8 });
});

it('self-check F9: lifting and replacing a block keeps both dial settings and clears earlier touches', () => {
  const job = single('slot-c', { switches: { recordStrategy: true } });
  const solution = solve(job.snapshot().round!.problem).plan;
  if (solution.move !== 'blocks') throw new Error('Expected a block plan');
  for (const block of solution.blocks) job.placeBlock(block);
  for (const block of solution.blocks) job.touchBlock(block.id);
  job.setMarker(solution.dial + 1);
  const last = solution.blocks.at(-1)!;
  job.liftBlock(last.id);
  job.placeBlock(last);
  job.setMarker(solution.dial);
  job.release();
  const row = job.evidence().skills.ME2!.rows[0]!;
  expect(row.credit).toBe(10);
  expect(row.strategy).toBeUndefined();
});

it.each(['slot-c', 'chalk-row'])(
  'self-check F9: %s recognizes counted groups and each remaining touch in either order',
  (template) => {
    for (const style of ['counted-on', 'touched-every-block', 'ambiguous', 'duplicate'] as const) {
      const job = single(template, { switches: { recordStrategy: true } });
      const problem = job.snapshot().round!.problem;
      const solution = solve(problem).plan;
      let ids: readonly string[];
      if (solution.move === 'blocks') {
        for (const block of solution.blocks) job.placeBlock(block);
        ids = solution.blocks.map((b) => b.id);
      } else if (problem.mode === 'squares' && solution.move === 'dial') {
        ids = problem.squares;
      } else throw new Error('Expected countable units');
      expect(() => job.touchBlock('absent')).toThrow();
      if (style === 'counted-on') job.countOnFrom(1);
      const touched = style === 'counted-on' ? ids.slice(1) : style === 'ambiguous' ? ids.slice(0, 1) : ids;
      for (const id of [...touched].reverse()) job.touchBlock(id);
      if (style === 'duplicate') job.touchBlock(ids[0]!);
      job.setMarker(solution.dial);
      job.release();
      expect(job.evidence().skills.ME2!.rows[0]!.strategy).toBe(
        style === 'ambiguous' || style === 'duplicate' ? undefined : style,
      );
    }
  },
);
