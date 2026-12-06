// Tassel's help: the contract's timings to within 100 ms on the game clock (C tassel.timings, help_rules), the
// ladder for each problem (RL 9), quiet times, line variants, and the sound-off version (RL 10).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LINE_KINDS, createPicker, standInBank } from '../src/index.ts';
import type { GearlingId, LessonEvent, LineKindId } from '../src/index.ts';
import { BARREL, Driver, GRASS, ROOF, checkEvents } from './helpers.ts';

const offers = (d: Driver, from = 0): LessonEvent[] => d.since(from).filter((e) => e.type === 'tassel' && e['do'] === 'offer');
const begun = (d: Driver, id: string): number => d.events.find((e) => e.type === 'attempt' && e['id'] === id && e['state'] === 'begin')?.at as number;
const near = (a: number, b: number, what: string): void => assert.ok(Math.abs(a - b) <= 100, `${what}: ${a} is not within 100 ms of ${b}`);

function firstTurn(): Driver {
  const d = new Driver();
  d.dawn();
  d.bring(ROOF);
  d.until(() => d.phase() === 'turn' || d.phase() === 'finding');
  if (d.phase() === 'finding') d.bring(BARREL);
  d.until(() => d.phase() === 'turn' && d.snap().line.length > 0);
  return d;
}

test('no cue for the first 8 s; stuck at 20 s with no progress brings an offer; it closes after 10 s; then 90 s of quiet', () => {
  const d = firstTurn();
  const t0 = begun(d, 'roost.turn.1');
  d.until(() => d.t >= t0 + 200_000, 300_000);
  const o = offers(d).filter((e) => e.at >= t0);
  assert.ok(o.length >= 2);
  near(o[0]?.at as number, t0 + 20_000, 'first offer at 20 s');
  assert.equal(o[0]?.['level'], 2, 'an offer starts at attention');
  const close = d.events.find((e) => e.type === 'tassel' && e['do'] === 'offer-close' && e['why'] === 'declined');
  near(close?.at as number, t0 + 30_000, 'an untaken offer closes after 10 s');
  near(o[1]?.at as number, t0 + 30_000 + 90_000, 'after a declined offer, 90 s of quiet');
  const knot = d.events.find((e) => e.type === 'tassel' && e['do'] === 'knot' && e.at >= t0);
  near(knot?.at as number, t0 + 8000, 'the thinking knot at 8 s while Gearlings wait');
  assert.equal(d.snap().help.level, 0, 'nothing climbs until the child takes help');
});

test('two misses in a row count as stuck: the offer comes at 8 s, not 20', () => {
  const d = firstTurn();
  const t0 = begun(d, 'roost.turn.1');
  d.count('from-one');
  d.until(() => !d.busy());
  d.count('from-one');
  d.until(() => !d.busy());
  d.until(() => offers(d, 0).some((e) => e.at >= t0), 60_000);
  const o = offers(d).find((e) => e.at >= t0) as LessonEvent;
  assert.ok((o.at as number) < t0 + 20_000, `offer at ${o.at - t0} ms`);
  assert.ok((o.at as number) >= t0 + 8000);
});

test('an offer that comes due while the child climbs waits, and opens the moment the climb ends', () => {
  const d = new Driver();
  d.dawn();
  const t0 = begun(d, 'roost.find.1');
  d.until(() => d.t >= t0 + 15_000);
  d.act(d.L.setQuiet('climb', true));
  d.until(() => d.t >= t0 + 40_000);
  assert.equal(offers(d).filter((e) => e.at >= t0).length, 0);
  d.act(d.L.setQuiet('climb', false));
  const o = offers(d).find((e) => e.at >= t0);
  assert.equal(o?.at, d.t);
});

test('each Tassel tap climbs one step, taps within 4 s merge, and taking an open offer counts as the tap', () => {
  const d = firstTurn();
  const t0 = begun(d, 'roost.turn.1');
  d.until(() => offers(d).some((e) => e.at >= t0));
  const a1 = d.L.touch('tassel');
  assert.ok(a1.ok);
  assert.equal(a1['level'], 2);
  assert.equal(a1['took_offer'], true);
  const help1 = a1.events.find((e) => e.type === 'help');
  assert.equal(help1?.['step'], 'attention');
  assert.equal(help1?.['target'], d.snap().cover.down ? 'cover.5' : 'board');
  const a2 = d.L.touch('tassel');
  assert.equal(a2.ok && a2['merged'], true);
  d.step(4000);
  const a3 = d.L.touch('tassel');
  assert.equal(a3.ok && a3['level'], 3);
  assert.equal(a3.events.find((e) => e.type === 'help')?.['line'], 'tassel.strategy.where-start', 'before any miss: where do we start counting?');
  d.step(4000);
  const a4 = d.L.touch('tassel');
  assert.equal(a4.ok && a4['level'], 4);
  const sc = a4.events.find((e) => e.type === 'scaffold');
  assert.ok((sc?.['what'] as string[]).includes('board-glow'));
  assert.ok((sc?.['what'] as string[]).includes('plates:full'));
  assert.ok(d.snap().perches.filter((p) => p.gearling).every((p) => p.plate === 'lit'), "the full perches' plates light their own numbers");
  d.step(4000);
  const a5 = d.L.touch('tassel');
  assert.equal(a5.ok && a5['level'], 5);
  assert.equal(a5.events.find((e) => e.type === 'help')?.['target'], d.snap().cover.down ? 'cover.5' : 'board', 'steps: start here');
  d.tap(d.snap().cover.down ? 'cover.5' : 'board');
  assert.equal(d.snap().help.target, d.snap().line[0], 'steps: now this one');
  d.step(4000);
  const a6 = d.L.touch('tassel');
  assert.equal(a6.ok && a6['level'], 6);
  d.step(4000);
  const a7 = d.L.touch('tassel');
  assert.ok(a7.ok && a7.events.some((e) => e.type === 'tassel' && e['do'] === 'point'));
  checkEvents(d.events);
});

test("the strategy question follows what the world showed on the last miss (a bump at perch 1: how many are home already?)", () => {
  const d = firstTurn();
  d.count('from-one');
  d.until(() => !d.busy());
  d.step(4000);
  const a = d.L.touch('tassel');
  d.step(4000);
  const b = d.L.touch('tassel');
  assert.ok(a.ok && b.ok);
  assert.equal(b.events.find((e) => e.type === 'help')?.['line'], 'tassel.strategy.home-already');
});

test('after a success, the next offer on that skill starts one step below the highest help used (C help_rules)', () => {
  const d = firstTurn();
  for (let i = 0; i < 3; i++) {
    d.L.touch('tassel');
    d.step(4000);
  }
  assert.equal(d.snap().help.level, 4);
  d.count('board');
  d.until(() => d.phase() !== 'turn');
  const rec = d.L.record().attempts.find((a) => a.id === 'roost.turn.1');
  assert.equal(rec?.highest_help, 4);
  // the next turn on S2: its first offer is at strategy (3), one below scaffold
  d.until(() => d.phase() === 'finding');
  d.bring(GRASS);
  d.until(() => d.phase() === 'turn' && d.snap().line.length > 0);
  const t0 = begun(d, 'roost.turn.2');
  d.until(() => offers(d).some((e) => e.at >= t0), 120_000);
  assert.equal(offers(d).find((e) => e.at >= t0)?.['level'], 3);
});

test('the lasting steps follow the problem; "now this one" is said at most once every 30 s', () => {
  const d = new Driver();
  d.dawn();
  d.bring(BARREL);
  d.until(() => d.phase() === 'finding');
  d.bring([...ROOF, ...GRASS]); // the child's 4 + 6
  d.until(() => d.phase() === 'turn' && d.snap().line.length > 0);
  for (let i = 0; i < 4; i++) {
    d.L.touch('tassel');
    d.step(4000);
  }
  assert.equal(d.snap().help.level, 5);
  d.tap('board');
  for (const id of d.snap().line) d.tap(id);
  d.until(() => d.phase() !== 'turn');
  const lines = d.saysOf('tassel.steps.now-this-one');
  for (let i = 1; i < lines.length; i++) assert.ok((lines[i]?.at as number) - (lines[i - 1]?.at as number) >= 30_000);
  const targets = d.events.filter((e) => e.type === 'help-target').map((e) => e['target']);
  assert.ok(targets.length >= 3, 'the target moved along the line');
});

test('a Tassel line pauses while the child climbs and goes on after, ending later by exactly the pause', () => {
  const d = new Driver();
  d.dawn();
  d.until(() => d.phase() === 'finding');
  d.act(d.L.touch('tassel'));
  d.until(() => d.snap().speech?.speaker === 'tassel', 10_000);
  const said = d.events.filter((e) => e.type === 'say' && e['speaker'] === 'tassel').at(-1) as LessonEvent;
  d.step(300);
  d.act(d.L.setQuiet('climb', true));
  assert.ok(d.events.some((e) => e.type === 'say-pause'));
  d.step(5000);
  d.act(d.L.setQuiet('climb', false));
  const resume = d.events.find((e) => e.type === 'say-resume') as LessonEvent;
  assert.equal(resume['ends_at'], (said['ends_at'] as number) + 5000);
});

test('the finding ladder (C missions.roost.help): the nearest glowing perch, how many are still out, outlines, the next group, each runaway', () => {
  const d = new Driver();
  d.dawn();
  const steps: unknown[] = [];
  for (let i = 0; i < 5; i++) {
    const a = d.L.touch('tassel', { player: { x: 0, z: 0, on: 'ground' }, lost: { 'gearling.06': { x: 1000, z: 0 }, 'gearling.07': { x: 9000, z: 0 }, 'gearling.08': { x: 9500, z: 0 }, 'gearling.09': { x: 9800, z: 0 }, 'gearling.10': { x: 9900, z: 0 }, 'gearling.04': { x: 5000, z: 0 }, 'gearling.05': { x: 5000, z: 100 } } });
    assert.ok(a.ok);
    const h = a.events.find((e) => e.type === 'help');
    steps.push([h?.['step'], h?.['target'] ?? h?.['line'] ?? h?.['scaffold']]);
    d.step(4000);
  }
  assert.deepEqual(steps, [
    ['attention', 'perch.4'],
    ['strategy', 'tassel.strategy.still-out'],
    ['scaffold', ['key-outlines:empty-perches']],
    ['steps', 'gearling.06'],
    ['together', 'gearling.06'],
  ]);
});

test('no help step ever lights a bell of the bar, and no Tassel line ever says a number', () => {
  const d = new Driver();
  d.dawn();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) d.playTurn('board');
  }
  d.ten();
  d.until(() => d.phase() === 'check' && d.snap().bar.open);
  d.tell(6); // too few: one lands, two still wait; the same check again, with help now
  d.until(() => d.phase() === 'check' && d.snap().bar.open && !d.busy());
  for (let i = 0; i < 5; i++) {
    d.step(4000);
    d.L.touch('tassel');
  }
  d.step(4000);
  for (const e of d.events) if (e.type === 'help' || e.type === 'help-target') assert.ok(!String(e['target'] ?? '').startsWith('bell.'), `a help target was a bell: ${String(e['target'])}`);
  checkEvents(d.events);
});

test('told counts, the steps rung: one newcomer at a time, Tassel sitting on the first in line', () => {
  const d = new Driver();
  d.dawn();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) d.playTurn('board');
  }
  d.ten();
  d.until(() => d.phase() === 'check' && d.snap().bar.open);
  d.tell(5); // nothing rings; the same check again
  d.until(() => d.phase() === 'check' && d.snap().bar.open && !d.busy() && !d.snap().speech, 60_000);
  for (let i = 0; i < 4; i++) {
    d.L.touch('tassel');
    d.step(4000);
  }
  assert.equal(d.snap().help.level, 5);
  const first = d.snap().line[0] as GearlingId;
  assert.equal(d.snap().help.target, first);
  d.tell(6); // just that one
  d.until(() => d.snap().bar.open && !d.busy(), 60_000);
  assert.equal(d.snap().perches.filter((p) => p.gearling).length, 6);
  assert.equal(d.snap().line.length, 2);
  d.tell(7);
  d.until(() => d.snap().bar.open && !d.busy(), 60_000);
  d.tell(8);
  d.until(() => d.phase() === 'last-two', 60_000);
  assert.equal(d.L.record().facts.check?.first, 5);
});

test('told counts, together: the child taps the 5 and each newcomer, the Skywright saying each number, then tells', () => {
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
  d.until(() => d.phase() === 'check' && d.snap().bar.open && !d.busy() && !d.snap().speech, 60_000);
  for (let i = 0; i < 5; i++) {
    d.L.touch('tassel');
    d.step(4000);
  }
  assert.equal(d.snap().help.level, 6);
  const start = d.snap().cover.down ? 'cover.5' : 'board';
  const mark = d.events.length;
  d.tap(start);
  for (const id of d.snap().line) d.tap(id);
  const nums = d.since(mark).filter((e) => e.type === 'number').map((e) => e['n']);
  assert.deepEqual(nums, [5, 6, 7, 8]);
  assert.equal(d.since(mark).filter((e) => e.type === 'hop').length, 0, 'nothing hops until the bar is pulled');
  assert.equal(d.snap().help.target, 'bar', 'Tassel points at the bar, never at one bell');
  d.tell(8);
  d.until(() => d.phase() === 'last-two', 60_000);
});

test('line variants: at least the versions the bank has, never the same one twice in a row', () => {
  const bank = standInBank();
  const p = createPicker(bank, 'roost');
  for (const kind of Object.keys(LINE_KINDS) as LineKindId[]) {
    const info = LINE_KINDS[kind];
    const n = info.number ? 3 : null;
    if (info.number && !bank[kind]?.byNumber?.[3]) continue;
    let last = '';
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const v = p.pick(kind, n);
      const size = info.number ? (bank[kind]?.byNumber?.[3]?.length ?? 1) : (bank[kind]?.variants?.length ?? 1);
      if (size > 1) assert.notEqual(v.id, last, `${kind} repeated ${v.id}`);
      last = v.id;
      seen.add(v.id);
    }
    if (info.repeats && !info.number) assert.ok(seen.size >= 8, `${kind}: ${seen.size} versions`);
  }
  // the same seed gives the same order; another seed another
  const a = createPicker(bank, 'x');
  const b = createPicker(bank, 'x');
  const c = createPicker(bank, 'y');
  const seqA = Array.from({ length: 8 }, () => a.pick('rafi.bump', null).id).join();
  assert.equal(seqA, Array.from({ length: 8 }, () => b.pick('rafi.bump', null).id).join());
  assert.notEqual(seqA, Array.from({ length: 8 }, () => c.pick('rafi.bump', null).id).join());
});

test('with the sound off: the sound-on picture at the roost and at the jolt, the count-on mime once, neutral pointing at told questions', () => {
  const d = new Driver({ sound: false });
  d.dawn();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) d.playTurn('board');
  }
  d.ten();
  d.until(() => d.phase() === 'check' && d.snap().bar.open);
  d.tell(8);
  d.until(() => d.phase() === 'last-two');
  d.tell(10);
  d.until(() => d.phase() === 'done');
  assert.deepEqual(d.events.filter((e) => e.type === 'sound-prompt').map((e) => e['where']), ['roost', 'jolt']);
  assert.equal(d.events.filter((e) => e.type === 'tassel' && e['do'] === 'mime').length, 1);
  assert.ok(d.events.filter((e) => e.type === 'rafi' && e['do'] === 'neutral-point' && e['bells_pulse'] === 'together').length >= 2);
  const rec = d.L.record();
  assert.ok(rec.facts.notes.includes('sound-off'));
  assert.ok(rec.attempts.every((a) => a.sound_off));
  // the bell of ten and the chimes are still events, for the engine's pulses
  assert.ok(d.events.some((e) => e.type === 'bell-of-ten'));
});

test('doing it together under the cover with some home on the bottom row: Tassel points at the board, and following it lands everyone', () => {
  const d = new Driver();
  d.dawn();
  d.bring(BARREL);
  d.until(() => d.phase() === 'finding');
  d.bring(GRASS); // the child's 4 + 4, then the gust: 8 home, the cover down
  while (d.waitTurn()) d.playTurn('board');
  d.until(() => d.phase() === 'finding');
  d.bring(ROOF); // 8 + 2 under the cover, alone
  d.until(() => d.phase() === 'turn' && d.snap().line.length > 0);
  assert.equal(d.snap().cover.down, true);
  for (let i = 0; i < 5; i++) {
    d.L.touch('tassel');
    d.step(4000);
  }
  assert.equal(d.snap().help.level, 6);
  const mark = d.events.length;
  for (let k = 0; k < 10 && d.phase() === 'turn'; k++) {
    const target = d.snap().help.target;
    assert.ok(target, 'Tassel points at something');
    if (k === 0) assert.equal(target, 'board');
    d.tap(target as string);
    d.until(() => !d.busy(), 30_000);
  }
  d.until(() => d.phase() !== 'turn');
  assert.equal(d.since(mark).filter((e) => ['bump', 'gap', 'no-perch'].includes(e.type)).length, 0);
  assert.equal(d.snap().perches.filter((p) => p.gearling).length, 10);
});
