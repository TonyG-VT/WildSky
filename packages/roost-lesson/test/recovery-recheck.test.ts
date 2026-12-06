// Exercise the same entry point Copy A mounts, including the shell's whole-save transaction and grown-up page.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hookUpRoost } from '../examples/hookup.ts';
import { SAVE_FORMAT, SAVE_VERSION, SaveError, createRoostLesson, migrate } from '../src/index.ts';
import type { RoostSave } from '../src/index.ts';
import { BARREL, Driver, GRASS, ROOF } from './helpers.ts';

function keeperWith(raw: unknown, rejectFirst = false) {
  const original = { player: 'test-player', name: 'Mira', look: 'look-b', sections: { ferry: { docked: true }, roost: raw } as Record<string, unknown> };
  let saved = structuredClone(original);
  const writes: typeof original[] = [];
  const page: (() => readonly string[])[] = [];
  const store = {
    current: () => saved,
    section: (key: string) => saved.sections[key],
    async write(change: (s: typeof saved) => typeof saved) {
      const next = change(structuredClone(saved));
      if (rejectFirst) {
        rejectFirst = false;
        throw new Error('disk busy');
      }
      saved = structuredClone(next);
      writes.push(saved);
    },
    setSection: (key: string, value: unknown) => store.write((s) => ({ ...s, sections: { ...s.sections, [key]: value } })),
  };
  const shell = { save: store, sound: { off: () => false }, clock: { now: 0 }, grownUpFacts: (provider: () => readonly string[]) => page.push(provider) };
  return { shell, original, writes, saved: () => saved, notices: () => page.flatMap((p) => p()) };
}

test('the first playable save format rejects the unshipped version instead of translating it', () => {
  const v1 = { ...createRoostLesson().save(), v: 1, check: null };
  assert.throws(() => migrate(v1), SaveError);
});

test('unreadable roosts restart at dawn, preserve the player and every backup, and tell the grown-up once', async () => {
  const old = { format: SAVE_FORMAT, v: 1, check: { first: 8 } };
  for (const raw of [old, { v: SAVE_VERSION + 1, format: SAVE_FORMAT }, false, null, { format: { toString: null } }]) {
    const k = keeperWith(raw);
    k.saved().sections['roost.unreadable'] = 'an earlier backup';
    const open = () => hookUpRoost(k.shell, { play() {} });
    const recovered = open();
    assert.ok(recovered.lesson, 'the child can play immediately');
    assert.equal(recovered.lesson.snapshot().phase, 'before');
    assert.ok(recovered.unreadable instanceof SaveError);
    await Promise.resolve();
    assert.equal(k.writes.length, 1, 'one atomic replacement, including the backup');
    const one = k.writes[0]!;
    assert.deepEqual(one.sections['roost.unreadable.2'], raw);
    assert.equal(one.sections['roost.unreadable'], 'an earlier backup');
    assert.deepEqual(one.sections['ferry'], k.original.sections['ferry']);
    assert.deepEqual([one.player, one.name, one.look], ['test-player', 'Mira', 'look-b']);
    assert.deepEqual(one.sections['roost'], recovered.lesson.save());
    assert.ok(recovered.lesson.reachRoost().ok);
    assert.equal(open().unreadable, null, 'a second open reads a healthy checkpoint');
    assert.deepEqual(k.notices(), ["We couldn't read the saved roost lesson, so it started again."]);
  }
});

test('a failed backup write leaves the raw save intact and the next checkpoint retries both parts', async () => {
  const raw = { v: SAVE_VERSION + 1, format: SAVE_FORMAT };
  const k = keeperWith(raw, true);
  const hook = hookUpRoost(k.shell, { play() {} });
  assert.ok(hook.lesson);
  await Promise.resolve();
  assert.deepEqual(k.saved().sections['roost'], raw);
  assert.deepEqual(k.notices(), ["We couldn't read the saved roost lesson, so it started again."]);
  assert.ok(hook.lesson.reachRoost().ok);
  assert.ok(hook.lesson.follow('gearling.06').ok && hook.lesson.arrive().ok);
  await Promise.resolve();
  assert.deepEqual(k.saved().sections['roost.unreadable'], raw);
  assert.deepEqual(k.saved().sections['roost'], hook.lesson.save());
});

function pendingPull(): RoostSave {
  const d = new Driver();
  d.dawn();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) d.playTurn('board');
  }
  d.ten();
  d.until(() => d.phase() === 'check' && d.snap().bar.open);
  d.tell(3);
  d.until(() => d.snap().bar.open && !d.busy());
  d.tell(7);
  return d.L.save();
}

test('a pending answer must agree with the latest try, original answer, attempt and grown-up record', () => {
  const good = pendingPull();
  assert.doesNotThrow(() => migrate(good));
  const damage: Record<string, (s: RoostSave) => void> = {
    'release says 8 when the latest answer was 7': s => { s.release!.n = 8; },
    'latest try claims the wrong outcome': s => { s.told!.tries.at(-1)!.result = 'exact'; },
    'release has no saved tries': s => { s.told!.tries.length = 0; },
    'first plan is now 8': s => { s.attempts.find(a => a.id === 'roost.check')!.first_plan = 8; },
    'recorded result disagrees': s => { s.attempts.find(a => a.id === 'roost.check')!.first_result = 'exact'; },
    'try count disagrees': s => { s.attempts.find(a => a.id === 'roost.check')!.tries++; },
    'open attempt missing': s => { s.attempts = s.attempts.filter(a => a.id !== 'roost.check'); },
    'open attempt duplicated': s => { s.attempts.push(structuredClone(s.attempts.find(a => a.id === 'roost.check')!)); },
    'family summary changes the first answer': s => { s.facts.check!.first = 8; },
    'family summary changes the first result': s => { s.facts.check!.first_result = 'exact'; },
    'family summary invents a try': s => { s.facts.check!.tries++; },
  };
  for (const [why, mutate] of Object.entries(damage)) {
    const edited = structuredClone(good);
    mutate(edited);
    assert.throws(() => migrate(edited), SaveError, why);
  }
  const corrupt = structuredClone(good);
  corrupt.release!.n = 8;
  const k = keeperWith(corrupt);
  const replayed: string[] = [];
  const recovered = hookUpRoost(k.shell, { play: e => replayed.push(e.type) });
  assert.equal(recovered.lesson?.snapshot().phase, 'before');
  assert.deepEqual(k.saved().sections['roost.unreadable'], corrupt);
  assert.ok(!replayed.includes('ring'));
});

test('a saved question cannot drop its answer history or change the original five-plus-three plan', () => {
  const good = pendingPull();
  const lostHistory = { ...good, told: null, release: null };
  assert.throws(() => migrate(lostHistory), SaveError, 'the attempt is still open with two answers');
  const wrongStart = structuredClone(good);
  wrongStart.attempts.find(a => a.id === 'roost.check')!.numbers.home = 4;
  assert.throws(() => migrate(wrongStart), SaveError, 'the check always began with five at home');
  const r = new Driver({ save: good });
  r.until(() => r.snap().bar.open && !r.busy());
  r.tell(8);
  r.until(() => r.phase() === 'last-two' && r.snap().bar.open);
  const finished = r.L.save();
  assert.doesNotThrow(() => migrate(finished));
  finished.facts.check!.first = 8;
  assert.throws(() => migrate(finished), SaveError, 'a finished question keeps its original evidence too');
});
