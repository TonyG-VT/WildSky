import { expect, it } from 'vitest';
import { createJob, newLedger, resumeJob } from '../../packages/jobs/depth/index.ts';
import { witnesses } from '../../packages/jobs/depth/self-check/solver.ts';
import { finish, single } from './helpers.ts';

it('self-check F12: a reopened guided attempt keeps the cues the child saw until it advances', () => {
  const job = single('slot-b');
  const round = job.snapshot().round!;
  expect(job.snapshot().cuesOff).toBe(false);
  job.setPlan(witnesses(round.problem).gap!);
  job.release();
  let ledger = job.evidence();
  for (let i = 0; i < 4; i++) ledger = finish(single('chalk-number', { seed: 'practice/' + i, ledger }));
  expect(ledger.skills.ME2!.stage).toBe('applied');

  const reopened = single('slot-b', { ledger });
  expect(reopened.snapshot().cuesOff).toBe(false);
  const resumed = resumeJob(reopened.save());
  expect(resumed.snapshot().cuesOff).toBe(false);
  expect(finish(resumed).skills.ME2!.rows.at(-1)).toMatchObject({ task: round.task, cuesOff: false });
  expect(resumed.snapshot().cuesOff).toBe(false);
  expect(single('slot-b', { seed: 'new', ledger }).snapshot().cuesOff).toBe(true);
});

it('self-check F12: one block move preserves separate measuring and counting cues on return', () => {
  const switches = { moveEvidence: true };
  let ledger = newLedger();
  for (let i = 0; i < 4; i++) ledger = finish(single('chalk-number', { seed: 'board/' + i, ledger }));
  const job = single('slot-b', { ledger, switches });
  expect(job.snapshot()).toMatchObject({ cuesOff: true, cuesOffBySkill: { ME2: true, CN1: false } });
  job.setPlan(witnesses(job.snapshot().round!.problem)['counting-slip']!);
  job.release();
  ledger = job.evidence();
  for (let i = 0; i < 4; i++) ledger = finish(single('slot-a', { seed: 'count/' + i, ledger, switches }));
  expect(ledger.skills.CN1!.stage).toBe('applied');
  const reopened = single('slot-b', { ledger, switches });
  expect(reopened.snapshot().cuesOffBySkill).toEqual({ ME2: true, CN1: false });
  ledger = finish(reopened);
  expect(ledger.skills.ME2!.rows.at(-1)).toMatchObject({ cuesOff: true, check: true, credit: 10 });
  expect(ledger.skills.CN1!.rows.at(-1)).toMatchObject({ cuesOff: false, check: false, credit: 8 });
  expect(single('slot-b', { seed: 'new', switches, ledger }).snapshot().cuesOffBySkill)
    .toEqual({ ME2: true, CN1: true });
});

it('self-check F12: a version-one open task with a single cue flag keeps that setting for both skills', () => {
  const job = single('slot-b', { switches: { moveEvidence: true } });
  const round = job.snapshot().round!;
  job.setPlan(witnesses(round.problem)['counting-slip']!);
  job.release();
  const saved = job.save();
  const { first, highest, explored } = saved.ledger.open[round.task]!;
  const ledger = {
    ...saved.ledger,
    open: { [round.task]: { first, highest, explored, cuesOff: true } },
  };
  const resumed = resumeJob({ ...saved, ledger });
  expect(resumed.snapshot().cuesOffBySkill).toEqual({ ME2: true, CN1: true });
  const result = finish(resumed);
  expect(result.skills.CN1!.rows[0]?.check).toBe(true);
  expect(result.skills.ME2!.rows[0]?.check).toBe(true);
});

it('self-check F12: Bea guides the first three missing weights and leaves the final one for an alone check', () => {
  const job = createJob('bea-weights', { seed: 'morning', sitting: { session: 1, realMs: 0 } });
  const observed = [];
  while (job.snapshot().round) {
    const { round, cuesOff } = job.snapshot();
    if (round!.skill === 'EQ2') observed.push([round!.template, cuesOff]);
    finish(job);
    job.next();
  }
  expect(observed).toEqual([
    ['five-is-two-plus', false], ['box-plus-three', false], ['covered-sack', false], ['both-sides', true],
  ]);
});
