// Bot players for the roost lesson, run as data (the game-mechanics skill, steps 9 and 10), with the skill's
// rules that make quiet failures loud: a play expected to finish that doesn't is stuck and fails; a misser whose
// mistake no count offered fails as not offered; a "never" check fails unless its witness made the same thing
// happen in the same run; the report has no times and is written whole, only when it changed.
//
//   node --disable-warning=ExperimentalWarning packages/roost-lesson/bots/run.ts [--report FILE] [--only id,id]
//
// The scenarios are bots/scenarios/*.json (index.json lists them). The bots act only through the lesson's own
// input layer (touchables() and touch()) and the movement lane's world reports (follow, arrive, walk away),
// exactly as a player's taps and steps reach it.

import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRng } from '../src/index.ts';
import type { GearlingId, LessonEvent, RoostRecord, Rng } from '../src/index.ts';
import { BARREL, Driver, GRASS, ROOF } from '../test/helpers.ts';
import type { TurnWay } from '../test/helpers.ts';

export type BotKind = 'solver' | 'misser' | 'never-tap' | 'fast-tapper' | 'dodger' | 'follow-the-glow' | 'guesser' | 'fill-it-up' | 'quitter' | 'help-taker';
export const BOT_KINDS: readonly BotKind[] = ['solver', 'misser', 'never-tap', 'fast-tapper', 'dodger', 'follow-the-glow', 'guesser', 'fill-it-up', 'quitter', 'help-taker'];
/** The mistakes a misser can make, and where (RL 8). */
export const MISTAKES = {
  'forgot-the-start': 'turn',
  'missed-one': 'turn',
  'double-counted': 'turn',
  'left-out-the-hidden': 'turn',
  'left-out-the-ones-in-view': 'turn',
  'ten-skip': 'ten',
  'ten-double': 'ten',
  'check-forgot-the-start': 'check',
  'check-said-the-start': 'check',
  'check-counted-the-start': 'check',
  'check-double-counted': 'check',
  'check-used-the-total': 'check',
  'dawn-missed-one': 'dawn',
  'dawn-double-counted': 'dawn',
} as const;
export type Mistake = keyof typeof MISTAKES;

interface Scenario {
  id: string;
  bot: { kind: BotKind; mistake?: Mistake; walkAway?: boolean };
  routes: string[];
  seeds?: number[];
  /** start from the check (a solver's save at the jolt), to play many seeds fast */
  from?: 'start' | 'check';
  limitMs?: number;
  expectFinish: boolean;
  expect: Check[];
}

type Check =
  | { check: 'event'; where: Record<string, unknown>; atLeast?: number; count?: number; none?: boolean }
  | { check: 'predicate'; name: string; is: boolean }
  | { check: 'never'; name: string; witness: string }
  | { check: 'rate'; name: string; atLeast?: number; atMost?: number };

interface Play {
  finished: boolean;
  events: LessonEvent[];
  record: RoostRecord;
  made: string[];
  offered: boolean;
}

const HERE = dirname(fileURLToPath(import.meta.url));
const TRIPS: Record<string, GearlingId[]> = { roof: ROOF, barrel: BARREL, grass: GRASS };

/** Predicates the scenarios name: each reads only what the play left (events, record). */
export const PREDICATES: Record<string, (p: Play) => boolean> = {
  finished: (p) => p.finished,
  'check-right-first': (p) => p.record.facts.check?.first === 8,
  'check-settled': (p) => p.record.attempts.some((a) => a.id === 'roost.check' && a.outcome === 'done'),
  'finished-a-count': (p) => p.record.attempts.some((a) => a.template === 'count-on-taps' && a.outcome === 'done'),
  'rafi-counted-for-the-child': (p) => p.events.some((e) => e.type === 'number' && e['by'] === 'rafi' && p.record.facts.rafi_example === null),
  'help-was-offered': (p) => p.events.some((e) => e.type === 'tassel' && e['do'] === 'offer'),
  'used-together': (p) => p.record.attempts.some((a) => a.highest_help === 6),
  'a-count-landed-by-chance-after-a-miss': (p) => {
    // the miss rule (RL 4.1): after a bump, a gap or no perch, no Gearling from that same count lands
    const missed = new Set<number>();
    for (const e of p.events) {
      const c = e['count'];
      if (typeof c !== 'number') continue;
      if (['bump', 'gap', 'no-perch'].includes(e.type)) missed.add(c);
      if (e.type === 'land' && missed.has(c)) return true;
    }
    return false;
  },
  'wrong-said': (p) => p.events.some((e) => e.type === 'say' && String(e['kind']).includes('wrong')),
};

/** "roof,barrel,grass" is three trips; "barrel,roof+grass" is two, the second with both groups at once. */
function routeOf(name: string): GearlingId[][] {
  return name.split(',').map((t) => t.split('+').flatMap((g) => TRIPS[g.trim()] as GearlingId[]));
}

/** What a save holds that a reopen would find: the same key means nothing new to reopen at. */
function progressKey(data: unknown): string {
  const sv = data as Record<string, unknown>;
  return JSON.stringify([sv['perches'], sv['where'], sv['flags'], sv['check'], sv['release'], sv['found'], sv['boardShown'], sv['cover']]);
}

function rightTell(d: Driver): number {
  const s = d.snap();
  if (s.phase === 'dawn-tell') return 3;
  return s.perches.filter((p) => p.gearling).length + s.line.length;
}

function tellNow(d: Driver, n: number): void {
  const s = d.snap();
  if (!s.bar.open) return;
  if (s.bar.set === n) {
    d.L.touch('bar');
    return;
  }
  d.L.touch(`bell.${n}`);
  d.L.touch(`bell.${n}`);
  d.L.touch('bar');
}

/** Plays one bot through one route. */
export function play(sc: Scenario, route: string, seed: number, start?: unknown): Play {
  const bot = sc.bot;
  const rng: Rng = createRng(`${sc.id}/${route}/${seed}`);
  const limit = sc.limitMs ?? 7_200_000;
  let d = start ? new Driver({ save: start, t: 0, seed: `b${seed}` }) : new Driver({ seed: `b${seed}` });
  d.checks = false;
  const trips = routeOf(route);
  let tripIndex = 0;
  const made: string[] = [];
  let offered = bot.kind !== 'misser';
  let mistakeLeft = bot.kind === 'misser' ? 1 : 0;
  const where = bot.mistake ? MISTAKES[bot.mistake] : null;
  let savesSeen = 0;
  const reopened = new Set<string>();
  const t0 = d.t;
  const startTold = new Set<string>();
  // Remember which bring is next across reopenings: lost Gearlings decide it
  const nextTrip = (): GearlingId[] | null => {
    while (tripIndex < trips.length) {
      const trip = trips[tripIndex] as GearlingId[];
      const lost = trip.filter((id) => d.snap().gearlings.find((g) => g.id === id)?.where === 'lost');
      if (lost.length > 0) return lost;
      tripIndex++;
    }
    return null;
  };
  for (let guard = 0; guard < 2_000_000; guard++) {
    if (d.t - t0 > limit) break;
    const s = d.snap();
    if (s.phase === 'done') break;
    // the quitter closes and reopens at every save point
    if (bot.kind === 'quitter' && d.saves.length > savesSeen) {
      savesSeen = d.saves.length;
      const sv = d.saves[d.saves.length - 1];
      const key = progressKey(sv?.data);
      if (reopened.has(key)) continue;
      reopened.add(key);
      const keep = d.events;
      const at = d.t;
      d = new Driver({ save: sv?.data, t: at, seed: `b${seed}` });
      d.checks = false;
      d.events = [...keep, ...d.events];
      savesSeen = d.saves.length;
      made.push('reopen');
      continue;
    }
    if (s.away) {
      d.L.walkBack();
      continue;
    }
    if (s.phase === 'before') {
      d.L.reachRoost();
      continue;
    }
    if (bot.kind === 'never-tap' && ['dawn-count', 'dawn-tell', 'turn', 'ten', 'check', 'last-two'].includes(s.phase)) {
      if (bot.walkAway && s.phase === 'dawn-count' && d.t - t0 > 60_000) d.L.walkAway();
      else d.step(500);
      continue;
    }
    const checkFirstTry = s.phase === 'check' && !d.L.record().facts.check;
    if (bot.kind === 'help-taker' && checkFirstTry && s.bar.open && !d.busy()) {
      tellNow(d, 1 + rng.int(10));
      d.step(100);
      continue;
    }
    if (bot.kind === 'help-taker' && ['turn', 'ten', 'check', 'last-two'].includes(s.phase) && !d.busy() && !checkFirstTry) {
      // asks Tassel until doing it together, then does exactly what Tassel points at
      if (s.help.level < 6) {
        const a = d.L.touch('tassel');
        if (a.ok && a['climbed'] === true) made.push(`help-${String(a['level'])}`);
        d.step(4000);
        continue;
      }
      const target = s.help.target;
      if (target === 'bar' || (target === null && (s.phase === 'check' || s.phase === 'last-two'))) {
        const said = [...d.events].reverse().find((e) => e.type === 'number' && e['by'] === 'child');
        tellNow(d, Number(said?.['n'] ?? rightTell(d)));
        d.step(100);
        continue;
      }
      if (target && d.can(target)) {
        d.L.touch(target);
        d.step(300);
        continue;
      }
      d.step(100);
      continue;
    }
    if (s.phase === 'dawn-count') {
      const next = s.gearlings.find((g) => g.where === 'perch' && !g.glint && d.can(g.id));
      if (next) {
        if (bot.mistake === 'dawn-double-counted' && mistakeLeft > 0 && s.gearlings.filter((g) => g.glint).length === 1) {
          const counted = s.gearlings.find((g) => g.glint) as { id: string };
          d.L.touch(counted.id);
          made.push('dawn-tapped-one-twice');
        }
        d.L.touch(next.id);
        continue;
      }
    }
    if ((s.phase === 'dawn-tell' || s.phase === 'check' || s.phase === 'last-two') && s.bar.open && !d.busy()) {
      let n = rightTell(d);
      const key = `${s.phase}`;
      const firstHere = !startTold.has(key);
      startTold.add(key);
      if (bot.kind === 'guesser' && s.phase !== 'dawn-tell') n = 1 + rng.int(10);
      if (bot.kind === 'fill-it-up') n = 10;
      if (bot.kind === 'dodger') {
        const list = d.L.touchables();
        const pick = list[rng.int(list.length)];
        if (pick) d.L.touch(pick.id);
        d.step(100);
        continue;
      }
      if (bot.kind === 'misser' && mistakeLeft > 0 && firstHere) {
        const home = s.perches.filter((p) => p.gearling).length;
        const wait = s.line.length;
        const wrong: Partial<Record<Mistake, number>> = {
          'dawn-missed-one': 2,
          'dawn-double-counted': 4,
          'check-forgot-the-start': wait,
          'check-said-the-start': home,
          'check-counted-the-start': home + wait - 1,
          'check-double-counted': home + wait + 1,
          'check-used-the-total': 10,
        };
        const w = bot.mistake ? wrong[bot.mistake] : undefined;
        const fits = (where === 'dawn' && s.phase === 'dawn-tell') || (where === 'check' && s.phase === 'check');
        if (w !== undefined && fits) {
          n = w;
          mistakeLeft = 0;
          offered = true;
          made.push(bot.mistake as string);
        }
      }
      tellNow(d, n);
      d.step(100);
      continue;
    }
    if (s.phase === 'finding' && s.following.length === 0) {
      const trip = nextTrip();
      if (trip) {
        for (const id of trip) d.L.follow(id);
        d.L.arrive();
        tripIndex++;
        continue;
      }
    }
    if (s.phase === 'finding' && s.following.length > 0) {
      d.L.arrive();
      continue;
    }
    if (s.phase === 'turn' && s.line.length > 0 && !d.busy()) {
      if (bot.kind === 'follow-the-glow') {
        // taps only what glows: the board's number in the first turn; never asks Tassel
        if (s.board.glow) d.L.touch('board');
        d.step(500);
        continue;
      }
      if (bot.kind === 'dodger') {
        const list = d.L.touchables();
        const pick = list[rng.int(list.length)];
        if (pick) d.L.touch(pick.id);
        d.step(100);
        continue;
      }
      let way: TurnWay = 'board';
      if (bot.kind === 'misser' && mistakeLeft > 0 && where === 'turn') {
        const home = s.perches.filter((p) => p.gearling).length;
        const covered = s.cover.down;
        const fit: Partial<Record<Mistake, boolean>> = {
          'forgot-the-start': true,
          'missed-one': !covered && home > 1,
          'double-counted': !covered || home > 5,
          'left-out-the-hidden': covered && home > 5,
          'left-out-the-ones-in-view': covered && home > 5,
        };
        const ways: Partial<Record<Mistake, TurnWay>> = {
          'forgot-the-start': 'from-one',
          'missed-one': 'missed-one',
          'double-counted': 'double',
          'left-out-the-hidden': 'hidden-left-out',
          'left-out-the-ones-in-view': 'in-view-left-out',
        };
        if (bot.mistake && fit[bot.mistake]) {
          way = ways[bot.mistake] as TurnWay;
          mistakeLeft = 0;
          offered = true;
          made.push(bot.mistake);
        }
      }
      if (bot.kind === 'fast-tapper') {
        // everything at once, with double taps, and no time between: the first count from one, then from the board
        const first = !made.includes('fast-from-one');
        if (first) made.push('fast-from-one');
        const taps = first ? [...s.line, ...s.line] : ['board', ...s.line, ...s.line];
        for (const id of taps) d.L.touch(id);
        continue;
      }
      d.count(way);
      continue;
    }
    if (s.phase === 'ten' && !d.busy()) {
      if (bot.kind === 'follow-the-glow') {
        d.step(500);
        continue;
      }
      if (bot.kind === 'dodger') {
        const list = d.L.touchables();
        const pick = list[rng.int(list.length)];
        if (pick) d.L.touch(pick.id);
        d.step(100);
        continue;
      }
      const uncounted = s.perches.filter((p) => p.gearling && !s.gearlings.find((g) => g.id === p.gearling)?.glint);
      if (uncounted.length === 0) {
        d.step(100);
        continue;
      }
      const counted = 10 - uncounted.length;
      if (bot.mistake === 'ten-skip' && mistakeLeft > 0 && uncounted.length === 1 && (uncounted[0] as { perch: number }).perch === 6) {
        // left one out: waits, sees it wiggle, then counts it
        mistakeLeft = 0;
        offered = true;
        made.push('ten-skip');
        d.step(3500);
        continue;
      }
      if (bot.mistake === 'ten-skip' && mistakeLeft > 0 && (uncounted[0] as { perch: number }).perch === 6 && uncounted.length > 1) {
        if (!d.L.touch((uncounted[1] as { gearling: string }).gearling).ok) d.step(100);
        continue;
      }
      if (bot.mistake === 'ten-double' && mistakeLeft > 0 && counted === 5) {
        const again = s.perches[4]?.gearling as string;
        if (!d.L.touch(again).ok) {
          d.step(100);
          continue;
        }
        mistakeLeft = 0;
        offered = true;
        made.push('ten-double');
        continue;
      }
      // a tap the lesson refuses (the count replaying, say) costs a moment, as it would a child
      if (!d.L.touch((uncounted[0] as { gearling: string }).gearling).ok) d.step(100);
      continue;
    }
    d.step(100);
  }
  return { finished: d.phase() === 'done', events: d.events, record: d.L.record(), made, offered };
}

interface Result {
  id: string;
  bot: string;
  status: 'pass' | 'fail' | 'not-offered';
  plays: number;
  finished: number;
  gaveUp: number;
  made?: string[];
  rates?: Record<string, string>;
  failed?: { check: string; at: string; why: string }[];
}

function hasFields(actual: unknown, expected: unknown): boolean {
  if (expected !== null && typeof expected === 'object') {
    if (actual === null || typeof actual !== 'object') return false;
    return Object.entries(expected as Record<string, unknown>).every(([k, v]) => hasFields((actual as Record<string, unknown>)[k], v));
  }
  return actual === expected;
}

export function loadScenarios(dir = join(HERE, 'scenarios')): Scenario[] {
  const index = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')) as { files: string[] };
  const onDisk = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json').sort();
  if (JSON.stringify(onDisk) !== JSON.stringify([...index.files].sort())) throw new Error(`index.json lists ${JSON.stringify(index.files)} but the folder has ${JSON.stringify(onDisk)}`);
  const all: Scenario[] = [];
  const problems: string[] = [];
  for (const f of index.files) {
    const data = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { v: number; scenarios: Scenario[] };
    if (data.v !== 1) problems.push(`${f}: needs "v": 1`);
    for (const sc of data.scenarios) {
      if (!BOT_KINDS.includes(sc.bot.kind)) problems.push(`${sc.id}: unknown bot ${sc.bot.kind}`);
      if (sc.bot.kind === 'misser' && !(sc.bot.mistake && sc.bot.mistake in MISTAKES)) problems.push(`${sc.id}: a misser needs a known mistake`);
      for (const c of sc.expect) {
        if ((c.check === 'predicate' || c.check === 'never' || c.check === 'rate') && !(c.name in PREDICATES)) problems.push(`${sc.id}: no predicate ${c.name}`);
        if (c.check === 'never' && (!c.witness || c.witness === sc.id)) problems.push(`${sc.id}: a never check needs another scenario as its witness`);
      }
      all.push(sc);
    }
  }
  const ids = all.map((s) => s.id);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) problems.push(`id ${id} is used twice`);
  for (const sc of all) for (const c of sc.expect) if (c.check === 'never' && !ids.includes(c.witness)) problems.push(`${sc.id}: witness ${c.witness} is not a scenario`);
  if (problems.length) throw new Error(problems.join('\n'));
  return all;
}

let checkStart: unknown = null;
function startAtCheck(): unknown {
  if (checkStart) return checkStart;
  const sc: Scenario = { id: 'setup', bot: { kind: 'solver' }, routes: ['roof,barrel,grass'], expectFinish: true, expect: [] };
  const d = new Driver({ seed: 'setup' });
  d.checks = false;
  // a solver's play up to the jolt; its save is the start of every check-only play
  void sc;
  d.dawn();
  for (const trip of [ROOF, BARREL, GRASS]) {
    d.until(() => d.phase() === 'finding');
    d.bring(trip);
    while (d.waitTurn()) d.playTurn('board');
  }
  d.ten();
  d.until(() => d.phase() === 'jolt');
  checkStart = d.saves.find((s) => s.reason === 'jolt')?.data;
  return checkStart;
}

export function runAll(scenarios: Scenario[], only: string[] | null = null): { results: Result[]; report: unknown } {
  const want = only ? new Set(only) : null;
  if (want) for (const sc of scenarios) if (want.has(sc.id)) for (const c of sc.expect) if (c.check === 'never') want.add(c.witness);
  const results = new Map<string, Result>();
  const truth = new Map<string, boolean>();
  for (const sc of scenarios) {
    if (want && !want.has(sc.id)) continue;
    const r: Result = { id: sc.id, bot: sc.bot.kind + (sc.bot.mistake ? `:${sc.bot.mistake}` : ''), status: 'pass', plays: 0, finished: 0, gaveUp: 0 };
    const failed: { check: string; at: string; why: string }[] = [];
    const counts = new Map<string, number>();
    let offered = true;
    const made = new Set<string>();
    for (const route of sc.routes) {
      for (const seed of sc.seeds ?? [1]) {
        const start = sc.from === 'check' ? startAtCheck() : undefined;
        const p = play(sc, route, seed, start);
        const at = `${route} seed ${seed}`;
        r.plays++;
        if (p.finished) r.finished++;
        else r.gaveUp++;
        if (!p.offered) offered = false;
        for (const m of p.made) made.add(m);
        if (sc.expectFinish && !p.finished) failed.push({ check: 'not-stuck', at, why: `still going after ${sc.limitMs ?? 7_200_000} ms of game time` });
        if (!sc.expectFinish && p.finished) failed.push({ check: 'gave-up', at, why: 'expected not to finish, but it did' });
        for (const [name, fn] of Object.entries(PREDICATES)) if (fn(p)) {
          truth.set(`${sc.id}|${name}`, true);
          counts.set(name, (counts.get(name) ?? 0) + 1);
        }
        for (const c of sc.expect) {
          if (c.check === 'event') {
            const n = p.events.filter((e) => hasFields(e, c.where)).length;
            if (c.none && n > 0) failed.push({ check: 'event', at, why: `${n} events matched ${JSON.stringify(c.where)}, not none` });
            else if (c.count !== undefined && n !== c.count) failed.push({ check: 'event', at, why: `${n} events matched ${JSON.stringify(c.where)}, not ${c.count}` });
            else if (!c.none && c.count === undefined && n < (c.atLeast ?? 1)) failed.push({ check: 'event', at, why: `${n} events matched ${JSON.stringify(c.where)}, not at least ${c.atLeast ?? 1}` });
          }
          if (c.check === 'predicate') {
            const got = (PREDICATES[c.name] as (p: Play) => boolean)(p);
            if (got !== c.is) failed.push({ check: 'predicate', at, why: `${c.name} is ${got}, not ${c.is}` });
          }
          if (c.check === 'never' && (PREDICATES[c.name] as (p: Play) => boolean)(p)) failed.push({ check: `never ${c.name}`, at, why: `${c.name} was true` });
        }
      }
    }
    for (const c of sc.expect) {
      if (c.check !== 'rate') continue;
      const rate = (counts.get(c.name) ?? 0) / Math.max(1, r.plays);
      r.rates = { ...(r.rates ?? {}), [c.name]: `${counts.get(c.name) ?? 0} of ${r.plays}` };
      if (c.atLeast !== undefined && rate < c.atLeast) failed.push({ check: `rate ${c.name}`, at: 'all plays', why: `${(rate * 100).toFixed(1)}% is under ${c.atLeast * 100}%` });
      if (c.atMost !== undefined && rate > c.atMost) failed.push({ check: `rate ${c.name}`, at: 'all plays', why: `${(rate * 100).toFixed(1)}% is over ${c.atMost * 100}%` });
    }
    if (made.size > 0) r.made = [...made].filter((m) => m !== 'reopen' || sc.bot.kind === 'quitter').sort();
    if (!offered) r.status = 'not-offered';
    else if (failed.length > 0) r.status = 'fail';
    if (failed.length > 0) r.failed = failed.slice(0, 5);
    results.set(sc.id, r);
  }
  for (const sc of scenarios) {
    const r = results.get(sc.id);
    if (!r) continue;
    for (const c of sc.expect) {
      if (c.check !== 'never') continue;
      const w = results.get(c.witness);
      const why = !w ? `its witness ${c.witness} did not run` : !truth.get(`${c.witness}|${c.name}`) ? `vacuous: its witness ${c.witness} never made ${c.name} true` : null;
      if (why) {
        r.status = 'fail';
        r.failed = [...(r.failed ?? []), { check: `never ${c.name}`, at: 'the run', why }];
      }
    }
  }
  const list = scenarios.filter((s) => results.has(s.id)).map((s) => results.get(s.id) as Result);
  const count = (st: string): number => list.filter((x) => x.status === st).length;
  const report = {
    schema: 'roost-bot-report/1',
    scenarios: { total: list.length, passed: count('pass'), failed: count('fail'), notOffered: count('not-offered') },
    plays: list.reduce((n, x) => n + x.plays, 0),
    finished: list.reduce((n, x) => n + x.finished, 0),
    gaveUp: list.reduce((n, x) => n + x.gaveUp, 0),
    results: list,
  };
  return { results: list, report };
}

export function writeReport(file: string, report: unknown): 'written' | 'unchanged' {
  const text = `${JSON.stringify(report, null, 2)}\n`;
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return 'unchanged';
  writeFileSync(`${file}.part`, text);
  renameSync(`${file}.part`, file);
  return 'written';
}

const isMain = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = process.argv.slice(2);
  const reportAt = args.indexOf('--report');
  const onlyAt = args.indexOf('--only');
  const only = onlyAt >= 0 ? (args[onlyAt + 1] ?? '').split(',').filter(Boolean) : null;
  const { results, report } = runAll(loadScenarios(), only);
  for (const r of results) {
    console.log(`${r.status.toUpperCase().padEnd(11)} ${r.id}  plays ${r.plays}, finished ${r.finished}, gave up ${r.gaveUp}${r.rates ? `  ${JSON.stringify(r.rates)}` : ''}`);
    for (const f of r.failed ?? []) console.log(`            ${f.check} at ${f.at}: ${f.why}`);
  }
  const s = (report as { scenarios: { total: number; passed: number; failed: number; notOffered: number } }).scenarios;
  console.log(`roost bots: ${s.total} scenarios: ${s.passed} passed, ${s.failed} failed, ${s.notOffered} not offered`);
  if (reportAt >= 0 && !only) console.log(`report ${writeReport(args[reportAt + 1] as string, report)}`);
  process.exitCode = s.failed + s.notOffered === 0 ? 0 : 1;
}
