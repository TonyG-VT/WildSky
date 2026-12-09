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
