import { expect, it } from 'vitest';
import { createJob, resumeJob, newLedger } from '../../packages/jobs/depth/index.ts';
import type { Ledger, Visit } from '../../packages/jobs/depth/index.ts';
import { hours } from '../../packages/jobs/depth/types.ts';
import { solve, witnesses } from '../../packages/jobs/depth/self-check/solver.ts';
import { finish, single } from './helpers.ts';

function check(
  ledger: Ledger,
  seed: string,
  realMs = 0,
  session = 1,
  mission = 'windmill',
  template: Visit['rounds'][number] = 'chalk-number',
) {
  const job = single(template, { seed, ledger, sitting: { session, realMs } }, mission);
  return finish(job);
}
function independent() {
  let l = newLedger();
  for (let i = 0; i < 6; i++) l = check(l, 'first/' + i);
  return check(l, 'other-place', 0, 1, 'dock', 'dock-cut');
}

it('self-check: applied uses four different recent items averaging five, two at six or higher', () => {
  let l = newLedger();
  const stages = [];
  for (const [i, taps] of [2, 2, 2, 2, 1, 1].entries()) {
    const j = single('slot-alone', { seed: 'average/' + i, ledger: l });
    for (let n = 0; n < taps; n++) j.tassel();
    l = finish(j);
    stages.push(l.skills.ME2!.stage);
  }
  expect(l.skills.ME2!.rows.map((r) => r.credit)).toEqual([4, 4, 4, 4, 6, 6]);
  expect(stages).toEqual(['encountered', 'supported', 'supported', 'supported', 'supported', 'applied']);
});

it('self-check: three consecutive full checks require different tasks in two missions, even across visits', () => {
  let l = newLedger();
  for (let i = 0; i < 9; i++)
    l = check(l, 'mill/' + i, 0, 1, 'windmill', i % 2 ? 'chalk-number' : 'slot-alone');
  expect(l.skills.ME2!.stage).toBe('applied');
  expect(check(l, 'mill/8', 0, 1, 'dock', 'slot-alone').skills.ME2!.rows.length).toBe(9);
  const missed = single('slot-alone', { seed: 'miss', ledger: l });
  missed.tassel();
  l = finish(missed);
  l = check(l, 'dock', 0, 1, 'dock', 'dock-cut');
  expect(l.skills.ME2!.stage).toBe('applied');
  l = check(check(l, 'a'), 'b');
  expect(l.skills.ME2!.stage).toBe('independent');
});

it('self-check: the story clock and session labels alone never mature a skill. Both real thresholds are inclusive', () => {
  let l = independent();
  expect(l.skills.ME2!.stage).toBe('independent');
  l = check(l, 'too-early', hours(20) - 1, 2);
  l = check(l, 'same-session', hours(20), 1);
  expect(l.skills.ME2!.firstSecure).toBeNull();
  l = check(l, 'first-secure', hours(20), 2);
  expect(l.skills.ME2!.firstSecure).toEqual({ realMs: hours(20), session: 2 });
  l = check(l, 'six-days-from-independent', hours(144), 3);
  l = check(l, 'just-short', hours(164) - 1, 3);
  expect(l.skills.ME2!.stage).toBe('independent');
  l = check(l, 'second-secure', hours(164), 3);
  expect(l.skills.ME2!.stage).toBe('secure');
});

it('self-check: two missed checks demote independent and secure, clear the streak and allow learning again', () => {
  const independentLog = independent();
  for (const start of [
    independentLog,
    check(check(independentLog, 'first', hours(20), 2), 'second', hours(164), 3),
  ]) {
    let l = start;
    for (let i = 0; i < 2; i++) {
      const j = single('slot-alone', {
        seed: 'supported/' + i,
        ledger: l,
        sitting: { session: 4, realMs: hours(190) },
      });
      j.tassel();
      l = finish(j);
      if (i === 0) expect(l.skills.ME2!.stage).toBe(start.skills.ME2!.stage);
    }
    expect(l.skills.ME2).toMatchObject({
      stage: 'applied',
      streak: [],
      firstSecure: null,
      independent: null,
    });
    // The old successful tasks cannot supply a fresh streak or restart the original clock.
    const demoted = l.skills.ME2;
    l = check(l, 'other-place', hours(190), 4, 'dock', 'dock-cut');
    expect(l.skills.ME2).toEqual(demoted);
    l = check(check(l, 'relearn-a', hours(190), 4), 'relearn-b', hours(190), 4);
    expect(l.skills.ME2!.stage).toBe('applied');
    l = check(l, 'relearn-c', hours(190), 4, 'dock', 'dock-cut');
    expect(l.skills.ME2).toMatchObject({
      stage: 'independent', independent: { session: 4, realMs: hours(190) }, firstSecure: null,
    });
    l = check(l, 'too-soon-again', hours(210) - 1, 5);
    expect(l.skills.ME2!.firstSecure).toBeNull();
    l = check(l, 'first-again', hours(210), 5);
    expect(l.skills.ME2!.firstSecure).toEqual({ session: 5, realMs: hours(210) });
    l = check(l, 'second-again', hours(354), 6);
    expect(l.skills.ME2!.stage).toBe('secure');
  }
});

it('self-check: two distinct held-out stand-ins after secure, one new context and one plain numeral', () => {
  const base = check(check(independent(), 'first', hours(20), 2), 'second', hours(164), 3);
  const held = (template: string, context: string, heldOut: 'context' | 'numerals') => ({
    template,
    context,
    heldOut,
  });
  for (const reverse of [false, true]) {
    let l = base;
    const add = (name: string, r: ReturnType<typeof held>) => {
      l = check(l, name, hours(165), 4, 'stand-in', r);
    };
    add('familiar', held('slot-alone', 'chalk-board', 'context'));
    add('objects', held('slot-a', 'stand-in with objects', 'numerals'));
    expect(l.skills.ME2!.transfer).toEqual([]);
    const context = held('slot-alone', 'unpractised stand-in slot', 'context');
    const number = held('chalk-number', 'stand-in dial', 'numerals');
    add('held-A', reverse ? number : context);
    expect(l.skills.ME2!.stage).toBe('secure');
    add('held-A', reverse ? number : context);
    expect(l.skills.ME2!.stage).toBe('secure');
    add('held-B', reverse ? context : number);
    expect(l.skills.ME2!.stage).toBe('transferred');
  }
});

it('self-check: mixed placement changes where the second due check happens, with the same secure threshold', () => {
  const l = check(independent(), 'first', hours(20), 2);
  const make = (enabled: boolean, realMs: number) =>
    createJob('mill-board', {
      seed: 'return',
      ledger: l,
      sitting: { session: 3, realMs },
      switches: { mixedSecureCheck: enabled },
      secureFor: 'ME2',
    });
  expect(make(true, hours(164) - 1).snapshot().visit).toBe('mill-board');
  for (const enabled of [false, true]) {
    const j = make(enabled, hours(164));
    expect(j.snapshot().visit).toBe(enabled ? 'dock-mixed' : 'mill-board');
    const kinds = new Set<string>();
    while (!j.snapshot().finished) {
      kinds.add(j.snapshot().round!.problem.kind);
      finish(j);
      j.next();
    }
    if (enabled) expect(kinds).toEqual(new Set(['length', 'balance']));
    expect(j.evidence().skills.ME2!.stage).toBe('secure');
  }
});

it('self-check: a repeated slip unlocks a playable side job only on distinct tasks with its switch enabled', () => {
  for (const enabled of [true, false]) {
    let l = newLedger();
    for (const [i, seed] of ['A', 'A', 'B'].entries()) {
      const j = single('slot-a', { seed, ledger: l, switches: { repeatedSlipSideMission: enabled } });
      const wrong = witnesses(j.snapshot().round!.problem).gap!;
      j.setPlan(wrong);
      j.release();
      j.release();
      expect(j.sideMissions()).toHaveLength(i === 2 && enabled ? 1 : 0);
      if (i === 2 && enabled) {
        const trip = j.sideMissions()[0]!;
        expect(trip).toMatchObject({ skill: 'ME2', slip: 'gap', visit: 'rack-side' });
        const side = createJob(trip.visit, {
          seed: 'side',
          sitting: { session: 1, realMs: 0 },
          ledger: j.evidence(),
        });
        while (!side.snapshot().finished) {
          finish(side);
          side.next();
        }
      }
      l = finish(j);
    }
  }
});

it('self-check: move evidence credits an exact block layout separately from a counting slip', () => {
  for (const enabled of [true, false]) {
    const j = single('slot-b', { switches: { moveEvidence: enabled } });
    j.setPlan(witnesses(j.snapshot().round!.problem)['counting-slip']!);
    j.release();
    j.tassel();
    const l = finish(j);
    expect(l.skills.ME2!.rows[0]!.credit).toBe(enabled ? 10 : 6);
    expect(l.skills.CN1?.rows[0]?.credit).toBe(enabled ? 6 : undefined);
    const gauge = single('brake', { switches: { moveEvidence: enabled } });
    expect(finish(gauge).skills).toEqual({});
  }
});

it('self-check: observed hands distinguish counting every block, counting on, direct setting and ambiguous touches', () => {
  for (const enabled of [true, false])
    for (const style of ['touched-every-block', 'counted-on', 'set-at-once', 'ambiguous']) {
      const j = single('slot-c', { switches: { recordStrategy: enabled } });
      const plan = solve(j.snapshot().round!.problem).plan;
      if (plan.move !== 'blocks') throw new Error();
      for (const b of plan.blocks) j.placeBlock(b);
      if (style === 'touched-every-block') for (const b of plan.blocks) j.touchBlock(b.id);
      if (style === 'counted-on') {
        j.countOnFrom(2);
        for (const b of plan.blocks.slice(2)) j.touchBlock(b.id);
      }
      if (style === 'ambiguous') j.touchBlock(plan.blocks[0]!.id);
      j.setMarker(plan.dial);
      j.release();
      const row = j.evidence().skills.ME2!.rows[0]!;
      expect(row.strategy).toBe(enabled && style !== 'ambiguous' ? style : undefined);
      expect(row.credit).toBe(10);
      expect(JSON.stringify(row)).not.toMatch(/duration|speed|responseMs|elapsed|realMs/);
    }
});

it('self-check: switching on mixed placement also schedules a due skill when the presenter asks only for its ordinary visit', () => {
  const ledger = check(independent(), 'spaced', hours(20), 2);
  const j = createJob('mill-board', {
    seed: 'due',
    ledger,
    sitting: { session: 3, realMs: hours(164) },
    switches: { mixedSecureCheck: true },
  });
  expect(j.snapshot().visit).toBe('dock-mixed');
});

it('self-check F11: six days in the same session neither schedules nor completes the second secure check', () => {
  const first = check(independent(), 'first-secure', hours(20), 2);
  const sitting = { session: 2, realMs: hours(164) };
  const job = createJob('mill-board', {
    seed: 'same-session',
    ledger: first,
    switches: { mixedSecureCheck: true },
    sitting,
  });
  expect.soft(job.snapshot().visit).toBe('mill-board');
  const ordinary = single('slot-alone', { seed: 'ordinary', ledger: first, sitting });
  expect(finish(ordinary).skills.ME2!.stage).toBe('independent');
});

it('self-check F11: a return becoming due at release earns credit there and promotes only in the mixed visit', () => {
  const ledger = check(independent(), 'first-secure', hours(20), 2);
  const switches = { mixedSecureCheck: true };
  const sitting = { session: 3, realMs: hours(164) };
  const job = createJob('mill-board', {
    seed: 'crossing',
    ledger,
    switches,
    sitting: { ...sitting, realMs: sitting.realMs - 1 },
  });
  expect(job.snapshot().visit).toBe('mill-board');
  job.setPlan(solve(job.snapshot().round!.problem).plan);
  job.release(sitting);
  const after = job.evidence();
  expect(after.skills.ME2!.rows.at(-1)?.credit).toBe(10);
  expect(after.skills.ME2!.stage).toBe('independent');

  const mixed = createJob('mill-board', { seed: 'return', ledger: after, switches, sitting });
  expect(mixed.snapshot().visit).toBe('dock-mixed');
  while (mixed.snapshot().round!.skill !== 'ME2') {
    finish(mixed);
    mixed.next();
  }
  expect(finish(mixed).skills.ME2!.stage).toBe('secure');
});

it('self-check: the presenter may supply the real release time for a visit spanning the boundary', () => {
  const j = single('slot-alone', {
    ledger: independent(),
    seed: 'clock',
    sitting: { session: 2, realMs: hours(20) - 1 },
  });
  j.setPlan(solve(j.snapshot().round!.problem).plan);
  expect(() => j.release({ session: 2, realMs: 0 })).toThrow();
  j.release({ session: 2, realMs: hours(20) });
  expect(j.evidence().skills.ME2!.firstSecure).toEqual({ session: 2, realMs: hours(20) });
});

it('self-check F7: demo and replay slips are ineligible, completion clears one side job, and two fresh tasks can reopen it', () => {
  let ledger = newLedger();
  const switches = { repeatedSlipSideMission: true };
  function miss(template: string, seed: string) {
    const j = single(template, { seed, ledger, switches });
    j.setPlan(witnesses(j.snapshot().round!.problem).gap!);
    j.release();
    ledger = finish(j);
    return j.sideMissions();
  }
  expect(miss('slot-show', 'demo')).toHaveLength(0);
  expect(miss('slot-a', 'a')).toHaveLength(0);
  expect(miss('slot-a', 'a')).toHaveLength(0);
  const first = miss('slot-b', 'b');
  expect(first).toHaveLength(1);
  const side = createJob(first[0]!.visit, {
    seed: 'side',
    ledger,
    switches,
    sitting: { session: 2, realMs: 1 },
  });
  finish(side);
  side.next();
  expect(side.sideMissions()).toHaveLength(1);
  const optionalEnd = resumeJob(side.save());
  optionalEnd.leaveRack();
  expect(optionalEnd.snapshot().finished).toBe(true);
  expect(optionalEnd.sideMissions()).toEqual(first);
  expect(optionalEnd.evidence().slipTasks.ME2?.gap).toEqual(first[0]!.tasks);
  const resumed = resumeJob(side.save());
  finish(resumed);
  resumed.next();
  expect(resumed.sideMissions()).toHaveLength(0);
  ledger = resumed.evidence();
  expect(miss('slot-a', 'a')).toHaveLength(0);
  expect(miss('slot-b', 'b')).toHaveLength(0);
  expect(miss('slot-a', 'c')).toHaveLength(0);
  const next = miss('slot-b', 'd');
  expect(next).toHaveLength(1);
  expect(next[0]!.tasks.every((task) => !first[0]!.tasks.includes(task))).toBe(true);
});

it('self-check F7: finishing the side visit resolves its original triggers and leaves other visits pending', () => {
  let ledger = newLedger();
  for (const [id, slip] of [
    ['slot-a', 'gap'],
    ['slot-b', 'gap'],
    ['both-sides', 'answer-comes-next'],
    ['covered-sack', 'answer-comes-next'],
  ] as const) {
    const j = single(id, { seed: id, ledger, switches: { repeatedSlipSideMission: true } });
    j.setPlan(witnesses(j.snapshot().round!.problem)[slip]!);
    j.release();
    ledger = finish(j);
  }
  const j = createJob('rack-side', { seed: 'side', ledger, sitting: { session: 3, realMs: 2 } });
  expect(j.sideMissions().map((s) => s.visit)).toEqual(['rack-side', 'balance-side']);
  while (!j.snapshot().finished) {
    finish(j);
    j.next();
  }
  expect(j.sideMissions().map((s) => s.visit)).toEqual(['balance-side']);
});

it.each([
  { skip: [true, true], played: 0 },
  { skip: [true, false], played: 1 },
  { skip: [false, true], played: 1 },
])('self-check N1: leaving rack rounds $skip keeps the side mission pending after $played played', ({ skip, played }) => {
  const switches = { repeatedSlipSideMission: true };
  const sitting = { session: 1, realMs: 0 };
  let ledger = newLedger();
  for (const template of ['slot-a', 'slot-b']) {
    const job = single(template, { ledger, switches });
    job.setPlan(witnesses(job.snapshot().round!.problem).gap!);
    job.release();
    ledger = finish(job);
  }
  const pending = ledger.sideMissions;
  expect(pending).toHaveLength(1);
  const start = (ledger: Ledger, seed: string) => createJob('rack-side', { seed, ledger, switches, sitting });
  let side = start(ledger, 'first-side');
  for (const leave of skip) {
    if (leave) side.leaveRack();
    else {
      finish(side);
      side.next();
    }
    side = resumeJob(side.save());
  }
  expect(side.snapshot().finished).toBe(true);
  const partial = side.evidence();
  expect(partial.skills.ME1?.rows.length ?? 0).toBe(played);
  expect(partial.sideMissions).toEqual(pending);
  expect(partial.slipTasks.ME2?.gap).toEqual(pending[0]!.tasks);

  const retry = start(partial, 'return-side');
  while (!retry.snapshot().finished) {
    finish(retry);
    retry.next();
  }
  expect(retry.evidence().skills.ME1?.rows).toHaveLength(played + 2);
  expect(retry.sideMissions()).toEqual([]);
  expect(retry.evidence().slipTasks.ME2?.gap).toBeUndefined();
});
