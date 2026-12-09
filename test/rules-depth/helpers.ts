import { createJob } from '../../packages/jobs/depth/index.ts';
import type { JobOptions, Visit } from '../../packages/jobs/depth/index.ts';
import { solve } from '../../packages/jobs/depth/self-check/solver.ts';

export type Job = ReturnType<typeof createJob>;
export function single(
  template: Visit['rounds'][number],
  options: Partial<JobOptions> = {},
  mission = 'windmill',
) {
  return createJob(
    { id: 'one', rounds: [template], mission, mixed: false, storyTime: 'a week later' },
    { seed: 'sample', sitting: { session: 1, realMs: 0 }, ...options },
  );
}
export function finish(job: Job) {
  job.setPlan(solve(job.snapshot().round!.problem).plan);
  if (!job.release().correct) throw new Error('Blind plan did not finish');
  return job.evidence();
}
