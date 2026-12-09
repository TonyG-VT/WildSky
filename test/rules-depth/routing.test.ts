import { afterEach, expect, it, vi } from 'vitest';
import visitData from '../../packages/jobs/depth/data/visits.json';
import { newLedger } from '../../packages/jobs/depth/progress.ts';
import { hours } from '../../packages/jobs/depth/types.ts';
import { single, finish } from './helpers.ts';

afterEach(() => {
  vi.doUnmock('../../packages/jobs/depth/data/visits.json');
  vi.doUnmock('../../packages/jobs/depth/data/switches.json');
  vi.resetModules();
});

it('self-check F5: mixed and side routing follow roles when editors reassign and rename visits in JSON', async () => {
  let ledger = newLedger();
  for (let i = 0; i < 8; i++) {
    ledger = finish(
      single(
        'slot-alone',
        { seed: String(i), ledger, sitting: { session: i + 1, realMs: i === 7 ? hours(20) : 0 } },
        i === 6 ? 'another mission' : 'mill',
      ),
    );
  }
  expect(ledger.skills.ME2!.firstSecure).not.toBeNull();
  ledger = JSON.parse(JSON.stringify(ledger));
  ledger.sideMissions.push({ skill: 'ME2', slip: 'gap', tasks: ['one', 'two'] });
  const changed = visitData.map((visit) => ({ ...visit, mixed: false, sideFor: [] as string[] }));
  changed.push({ ...changed.find((v) => v.id === 'dock-mixed')!, id: 'new-mixed-job', mixed: true });
  changed.push({ ...changed.find((v) => v.id === 'rack-side')!, id: 'earlier-flume-job', sideFor: ['ME2'] });
  vi.resetModules();
  vi.doMock('../../packages/jobs/depth/data/visits.json', () => ({ default: changed }));
  const { createJob } = await import('../../packages/jobs/depth/job.ts');
  const j = createJob('mill-board', {
    seed: 'routing',
    ledger,
    sitting: { session: 9, realMs: hours(164) },
    switches: { mixedSecureCheck: true },
  });
  expect(j.snapshot().visit).toBe('new-mixed-job');
  expect(j.sideMissions()[0]?.visit).toBe('earlier-flume-job');
});

it('self-check N4: an ungraded demonstration cannot qualify a replayed seed for a mixed secure check', async () => {
  let ledger = newLedger();
  for (let i = 0; i < 8; i++) {
    ledger = finish(
      single('slot-alone', {
        seed: String(i),
        ledger,
        sitting: { session: i + 1, realMs: i === 7 ? hours(20) : 0 },
      }, i === 6 ? 'dock' : 'mill'),
    );
  }
  expect(ledger.skills.ME2!.firstSecure).not.toBeNull();
  const changed = visitData.map((v) => v.mixed ? { ...v, rounds: ['slot-show', 'slot-alone'] } : v);
  vi.resetModules();
  vi.doMock('../../packages/jobs/depth/data/visits.json', () => ({ default: changed }));
  const { createJob } = await import('../../packages/jobs/depth/job.ts');
  const job = createJob('mill-board', {
    seed: '7',
    ledger,
    sitting: { session: 9, realMs: hours(164) },
    switches: { mixedSecureCheck: true },
  });
  expect(job.snapshot().visit).toBe('dock-mixed');
  finish(job);
  job.next();
  expect(finish(job).skills.ME2!.stage).toBe('secure');
});

it('self-check F5: a JSON default changes the runner while explicit switches still override it', async () => {
  const changed = {
    moveEvidence: false,
    recordStrategy: true,
    repeatedSlipSideMission: false,
    mixedSecureCheck: false,
  };
  vi.resetModules();
  vi.doMock('../../packages/jobs/depth/data/switches.json', () => ({ default: changed }));
  const { createJob } = await import('../../packages/jobs/depth/job.ts');
  const options = { seed: 'config', sitting: { session: 1, realMs: 0 } };
  expect(createJob('mill-board', options).save().switches).toEqual(changed);
  expect(
    createJob('mill-board', { ...options, switches: { recordStrategy: false } }).save().switches
      .recordStrategy,
  ).toBe(false);
});
