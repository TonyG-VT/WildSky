// Test helpers: a driver that plays the lesson on its own clock, the ways a child counts (right and each likely
// mistake), and the invariants every moment must keep. Used by the unit, property, route and bot tests.

import assert from 'node:assert/strict';
import { EVENT_TYPES, GEARLINGS, LINE_KINDS, PERCH_COUNT, RAFI_DOES, TASSEL_DOES, createRoostLesson } from '../src/index.ts';
import type { GearlingId, LessonEvent, LessonOptions, RoostLesson, Snapshot } from '../src/index.ts';

export type TurnWay =
  | 'board'
  | 'from-one'
  | 'count-all'
  | 'hidden-left-out'
  | 'in-view-left-out'
  | 'double'
  | 'missed-one'
  | 'fast-double-tap';

export interface Saved {
  reason: string;
  data: unknown;
  at: number;
}

export class Driver {
  L: RoostLesson;
  t: number;
  events: LessonEvent[] = [];
  saves: Saved[] = [];
  checks = true;
  /** the number on the bar when it was last pulled (or its rings replayed after a reopen) */
  lastPulled: number | null = null;
  constructor(opts: LessonOptions = {}) {
    this.t = opts.t ?? 0;
    this.L = createRoostLesson({ ...opts, onEvent: (e) => this.take(e) });
    if (this.checks) checkInvariants(this.L.snapshot());
  }
  private take(e: LessonEvent): void {
    this.events.push(e);
    if (e.type === 'save') this.saves.push({ reason: e['reason'] as string, data: e['data'], at: e.at });
    if (e.type === 'bar' && e['pulled'] === true) this.lastPulled = e['set'] as number;
    // a told count settles only on its right number: 8 at the check (5 + 3), 10 for the last two (Codex's review: after
    // a reload a 1 passed the check)
    if (this.checks && e.type === 'attempt' && e['state'] === 'end' && e['outcome'] === 'done') {
      if (e['id'] === 'roost.check') assert.equal(this.lastPulled, 8, `the check settled on ${String(this.lastPulled)}`);
      if (e['id'] === 'roost.last-two') assert.equal(this.lastPulled, 10, `the last two settled on ${String(this.lastPulled)}`);
    }
  }
  snap(): Snapshot {
    return this.L.snapshot();
  }
  phase(): string {
    return this.L.snapshot().phase;
  }
  step(ms = 100): void {
    this.t += ms;
    const a = this.L.advance(this.t);
    assert.ok(a.ok, `advance refused: ${a.ok ? '' : a.refused}`);
    if (this.checks) checkInvariants(this.L.snapshot());
  }
  act<T extends { ok: boolean }>(a: T, what = ''): T {
    assert.ok(a.ok, `refused ${what}: ${(a as unknown as { refused?: string }).refused} in phase ${this.phase()} at ${this.t}`);
    if (this.checks) checkInvariants(this.L.snapshot());
    return a;
  }
  until(pred: () => boolean, maxMs = 600_000, what = 'a condition'): void {
    const t0 = this.t;
    while (!pred()) {
      this.step(100);
      if (this.t - t0 > maxMs) throw new Error(`timed out after ${maxMs} ms waiting for ${what} (phase ${this.phase()})`);
    }
  }
  can(id: string): boolean {
    return this.L.touchables().some((x) => x.id === id);
  }
  tap(id: string): void {
    this.act(this.L.touch(id), `tap ${id}`);
  }
  waitTap(id: string, maxMs = 600_000): void {
    this.until(() => this.can(id), maxMs, `${id} to be tappable`);
    this.tap(id);
  }
  /** The bell bar: first tap says the number, second tap sets it, then the pull. */
  tell(n: number, maxMs = 600_000): void {
    this.until(() => this.can(`bell.${n}`), maxMs, `bell ${n}`);
    this.tap(`bell.${n}`);
    this.tap(`bell.${n}`);
    this.tap('bar');
  }
  dawn(n = 3, order: GearlingId[] = ['gearling.01', 'gearling.02', 'gearling.03']): void {
    if (this.phase() === 'before') this.act(this.L.reachRoost(), 'reach');
    for (const g of order) this.waitTap(g);
    this.tell(n);
    this.until(() => ['finding', 'lineup', 'rafi-shows', 'turn'].includes(this.phase()), 600_000, 'the ask to end');
  }
  /** Follows these (and keeps any already following), then arrives at the roost with all of them. */
  bring(ids: readonly GearlingId[]): void {
    for (const id of ids) this.act(this.L.follow(id), `follow ${id}`);
    this.act(this.L.arrive(), 'arrive');
  }
  /** Waits until the child can count (a turn with a line), or the lesson moved past counting up. */
  waitTurn(): boolean {
    this.until(() => (this.phase() === 'turn' && this.snap().line.length > 0) || this.phase() === 'finding' || this.phase() === 'ten', 600_000, 'a turn or finding');
    return this.phase() === 'turn';
  }
  /** One count, the way given; returns the taps made. */
  count(way: TurnWay): string[] {
    const s = this.snap();
    const home = s.perches.filter((p) => p.gearling !== null).length;
    const covered = s.cover.down;
    const inView = (p: number): boolean => !(covered && p <= 5);
    const perchedInView = s.perches.filter((p) => p.gearling !== null && inView(p.perch)).map((p) => p.gearling as GearlingId);
    const line = s.line.slice();
    let taps: string[];
    switch (way) {
      case 'board':
        taps = ['board', ...line];
        break;
      case 'from-one':
        taps = [...line];
        break;
      case 'count-all':
        taps = covered ? ['cover.5', ...perchedInView, ...line] : [...perchedInView, ...line];
        break;
      case 'hidden-left-out':
        taps = [...perchedInView, ...line];
        break;
      case 'in-view-left-out':
        taps = ['cover.5', ...line];
        break;
      case 'double':
        if (perchedInView.length === 0) throw new Error('no home Gearling in view to count again');
        taps = ['board', perchedInView[perchedInView.length - 1] as string, ...line];
        break;
      case 'missed-one':
        taps = covered ? ['cover.5', ...perchedInView.slice(1), ...line] : [...perchedInView.slice(1), ...line];
        break;
      case 'fast-double-tap':
        taps = ['board', line[0] as string, line[0] as string, ...line.slice(1)];
        break;
    }
    void home;
    const made: string[] = [];
    for (const id of taps) {
      const a = this.L.touch(id);
      made.push(id);
      if (!a.ok && !['already-numbered', 'count-in-progress', 'not-now'].includes(a.refused)) assert.fail(`tap ${id} refused: ${a.refused}`);
      if (this.checks) checkInvariants(this.L.snapshot());
    }
    return made;
  }
  /** Plays the current turn to its end: first the way given, then from the board until the line is empty. */
  playTurn(first: TurnWay = 'board'): { outcomes: string[] } {
    const outcomes: string[] = [];
    const mark = this.events.length;
    this.count(first);
    for (let tries = 0; tries < 20; tries++) {
      this.until(() => !this.busy(), 600_000, 'hops to finish');
      if (this.phase() !== 'turn' || this.snap().line.length === 0) break;
      this.count('board');
    }
    this.until(() => this.phase() !== 'turn', 600_000, 'the turn to end');
    for (const e of this.events.slice(mark)) if (['land', 'bump', 'gap', 'no-perch'].includes(e.type)) outcomes.push(e.type);
    return { outcomes };
  }
  busy(): boolean {
    const s = this.snap();
    return s.gearlings.some((g) => g.where === 'hop');
  }
  /** The count of ten in the order given (perch numbers), then waits for the bell or the replay. */
  ten(order: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]): void {
    this.until(() => this.phase() === 'ten' && this.can('gearling.01'), 600_000, 'the count of ten');
    for (const p of order) {
      const g = this.snap().perches[p - 1]?.gearling as GearlingId;
      this.tap(g);
    }
  }
  since(mark: number): LessonEvent[] {
    return this.events.slice(mark);
  }
  saysOf(kind: string, from = 0): LessonEvent[] {
    return this.events.slice(from).filter((e) => e.type === 'say' && e['kind'] === kind);
  }
}

/** The invariants every moment keeps (RL 19's roost-count-fits, and the lesson's own bookkeeping). */
export function checkInvariants(s: Snapshot): void {
  const full = s.perches.map((p) => p.gearling !== null);
  const k = full.filter(Boolean).length;
  // the perches are full exactly from 1 up: a Gearling stays only on the next empty perch
  for (let p = 1; p <= PERCH_COUNT; p++) assert.equal(full[p - 1], p <= k, `perches not filled in order at ${s.t}: ${JSON.stringify(full)}`);
  // the board shows how many are on perches, marks and number together
  if (s.board.shown) {
    assert.equal(s.board.marks, k, `board marks ${s.board.marks} but ${k} perched at ${s.t}`);
    assert.equal(s.board.number, k, `board number ${s.board.number} but ${k} perched at ${s.t}`);
  }
  // a lit plate always has its own Gearling; a grey one never does
  for (const p of s.perches) {
    if (p.plate === 'lit') assert.ok(p.gearling !== null, `plate ${p.perch} lit with nobody on it at ${s.t}`);
    if (p.plate === 'grey') assert.equal(p.gearling, null, `plate ${p.perch} grey with someone on it at ${s.t}`);
    if (p.glow) assert.equal(p.gearling, null, `perch ${p.perch} glows while full at ${s.t}`);
  }
  // every Gearling is in exactly one place, and the perches agree
  const seen = new Set<string>();
  for (const g of s.gearlings) {
    assert.ok(!seen.has(g.id));
    seen.add(g.id);
    if (g.where === 'perch') {
      assert.ok(g.perch !== null);
      assert.equal(s.perches[(g.perch as number) - 1]?.gearling, g.id);
    } else assert.equal(g.perch, null, `${g.id} is ${g.where} with a perch`);
  }
  assert.equal(seen.size, GEARLINGS.length);
  for (const id of s.line) assert.equal(s.gearlings.find((g) => g.id === id)?.where, 'line');
  for (const g of s.gearlings) if (g.where === 'line') assert.ok(s.line.includes(g.id), `${g.id} is in the line but not in its order at ${s.t}`);
  // the help level is on the ladder
  assert.ok(s.help.level >= 0 && s.help.level <= 6);
  if (s.help.offer) assert.ok(s.help.offer.level >= 2 && s.help.offer.level <= 6);
  // an open told question always has its whole problem in view: at dawn the three; at the check five home, three
  // waiting (some may have landed on a try) and two at the fence; at the last two everyone but the ones waiting
  if (s.bar.open) {
    const waiting = s.line.length;
    if (s.phase === 'dawn-tell') assert.equal(k, 3, `the dawn question with ${k} home at ${s.t}`);
    if (s.phase === 'check') {
      assert.ok(waiting >= 1, `the check open with nobody waiting at ${s.t}`);
      assert.equal(k + waiting, 8, `the check open with ${k} home and ${waiting} waiting at ${s.t}`);
      assert.equal(s.fence.length, 2, `the check open with ${s.fence.length} at the fence at ${s.t}`);
    }
    if (s.phase === 'last-two') {
      assert.ok(waiting >= 1, `the last two open with nobody waiting at ${s.t}`);
      assert.equal(k + waiting, PERCH_COUNT, `the last two open with ${k} home and ${waiting} waiting at ${s.t}`);
    }
  }
}

/** The grown-up page counts the same tries as the attempts it is made from (Codex's review: 3 tries read as 1). */
export function checkRecord(L: RoostLesson): void {
  const rec = L.record();
  const tries = (id: string): number | undefined => rec.attempts.find((a) => a.id === id)?.tries;
  if (rec.facts.check) assert.equal(rec.facts.check.tries, tries('roost.check'), 'the check: the facts and the attempt count different tries');
  if (rec.facts.last_two) assert.equal(rec.facts.last_two.tries, tries('roost.last-two'), 'the last two: the facts and the attempt count different tries');
}

/** The event word list (data.ts): every event type and every Tassel move is listed; Tassel never says a number. */
export function checkEvents(events: readonly LessonEvent[]): void {
  for (const e of events) {
    assert.ok((EVENT_TYPES as readonly string[]).includes(e.type), `unlisted event type ${e.type}`);
    if (e.type === 'tassel') assert.ok((TASSEL_DOES as readonly string[]).includes(e['do'] as string), `unlisted tassel move ${String(e['do'])}`);
    if (e.type === 'rafi') assert.ok((RAFI_DOES as readonly string[]).includes(e['do'] as string), `unlisted Rafi move ${String(e['do'])}`);
    if (e.type === 'say') {
      const kind = e['kind'] as keyof typeof LINE_KINDS;
      assert.ok(kind in LINE_KINDS, `unknown line kind ${String(kind)}`);
      if (LINE_KINDS[kind].speaker === 'tassel') assert.equal(e['n'], null, `Tassel said a number: ${String(kind)}`);
    }
    assert.ok(Number.isSafeInteger(e.at) && e.at >= 0);
  }
  // events come in time order
  for (let i = 1; i < events.length; i++) assert.ok((events[i] as LessonEvent).at >= (events[i - 1] as LessonEvent).at, `events out of order at ${i}`);
}

export const ROOF: GearlingId[] = ['gearling.04', 'gearling.05'];
export const BARREL: GearlingId[] = ['gearling.06'];
export const GRASS: GearlingId[] = ['gearling.07', 'gearling.08', 'gearling.09', 'gearling.10'];

/** Plays a whole lesson along a route of trips with a solver; returns the driver. */
export function playRoute(trips: GearlingId[][], opts: LessonOptions = {}, firstWay: TurnWay = 'board'): Driver {
  const d = new Driver(opts);
  d.dawn();
  let first = true;
  for (const trip of trips) {
    d.until(() => d.phase() === 'finding', 600_000, 'finding');
    d.bring(trip);
    while (d.waitTurn()) {
      d.playTurn(first ? firstWay : 'board');
      first = false;
    }
  }
  d.until(() => d.phase() === 'ten', 600_000, 'the count of ten');
  d.ten();
  d.until(() => d.phase() === 'check', 600_000, 'the check');
  d.tell(8);
  d.until(() => d.phase() === 'last-two', 600_000, 'the last two');
  d.tell(10);
  d.until(() => d.phase() === 'done', 600_000, 'the end');
  return d;
}

/**
 * One move of a child who knows the way, from whatever state the lesson is in (used after random play and after
 * every reopen): count what's asked, tell the right number, bring the next group home. Returns false when done.
 */
export function autopilotStep(d: Driver): boolean {
  const s = d.snap();
  if (s.phase === 'done') return false;
  const can = (id: string): boolean => d.can(id);
  if (s.away) {
    d.act(d.L.walkBack());
    return true;
  }
  if (s.phase === 'before') {
    d.act(d.L.reachRoost());
    return true;
  }
  if (s.phase === 'dawn-count') {
    const next = s.gearlings.find((g) => g.where === 'perch' && !g.glint && can(g.id));
    if (next) {
      d.tap(next.id);
      return true;
    }
  }
  if ((s.phase === 'dawn-tell' || s.phase === 'check' || s.phase === 'last-two') && s.bar.open && !d.busy()) {
    const home = s.perches.filter((p) => p.gearling).length;
    const right = s.phase === 'dawn-tell' ? 3 : home + s.line.length;
    if (can(`bell.${right}`)) {
      if (s.bar.set === right) d.tap('bar');
      else d.tap(`bell.${right}`);
      return true;
    }
  }
  if (s.phase === 'finding' && s.following.length === 0) {
    const lost = s.gearlings.filter((g) => g.where === 'lost');
    if (lost.length > 0) {
      const group = lost[0]?.group;
      for (const g of lost.filter((x) => x.group === group)) d.act(d.L.follow(g.id));
      d.act(d.L.arrive());
      return true;
    }
  }
  if (s.phase === 'finding' && s.following.length > 0) {
    d.act(d.L.arrive());
    return true;
  }
  if (s.phase === 'turn' && s.line.length > 0 && !d.busy()) {
    const free = s.line.filter((id) => can(id));
    if (free.length === s.line.length) {
      d.tap('board');
      for (const id of free) d.tap(id);
      return true;
    }
  }
  if (s.phase === 'ten') {
    const next = s.perches.find((p) => p.gearling && !s.gearlings.find((g) => g.id === p.gearling)?.glint);
    if (next && can(next.gearling as string)) {
      d.tap(next.gearling as string);
      return true;
    }
  }
  d.step(100);
  return true;
}

export function autopilot(d: Driver, maxMs = 3_600_000): void {
  const t0 = d.t;
  while (autopilotStep(d)) if (d.t - t0 > maxMs) throw new Error(`the autopilot did not finish in ${maxMs} ms (phase ${d.phase()})`);
}
