// The roost's counting rules as pure functions: no state, no clock. lesson.ts calls them; the tests prove them
// on every case. One rule carries everything (RL 4.1): a number sends a Gearling to the perch with that number.
//   - the next empty perch: it lands (the only way a Gearling stays on a perch, so they always fill in order);
//   - a perch with a Gearling on it: it bumps the one sitting there and tumbles back to the line;
//   - an empty perch with an empty perch below it: a gap; it peeks and hops back;
//   - no perch with that number: it finds nowhere to go and comes back.
// A miss ends the count (RL 4.1): the Gearling that missed and every one still waiting to hop in that count go
// back to the line; the ones that already landed stay.

import { BOTTOM_ROW, PERCH_COUNT } from './data.ts';
import type { Code } from './data.ts';

export type HopOutcome = 'land' | 'bump' | 'gap' | 'no-perch';

/** `full[p]` for p = 1..10 says whether perch p has a Gearling on it (index 0 unused). */
export type Perches = readonly boolean[];

export function nextEmpty(full: Perches): number {
  for (let p = 1; p <= PERCH_COUNT; p++) if (!full[p]) return p;
  return PERCH_COUNT + 1;
}

export function homeCount(full: Perches): number {
  let k = 0;
  for (let p = 1; p <= PERCH_COUNT; p++) if (full[p]) k++;
  return k;
}

/** Where a Gearling given number n goes, and what happens there. */
export function hopOutcome(full: Perches, n: number): { outcome: HopOutcome; perch: number | null; below: number | null } {
  if (!Number.isInteger(n) || n < 1 || n > PERCH_COUNT) return { outcome: 'no-perch', perch: null, below: null };
  if (full[n]) return { outcome: 'bump', perch: n, below: null };
  if (n === nextEmpty(full)) return { outcome: 'land', perch: n, below: null };
  // n is past the next empty perch, and every perch from the next empty one up is empty (they fill in order),
  // so the perch just below n is empty: that is the gap the Gearling looks down at.
  return { outcome: 'gap', perch: n, below: n - 1 };
}

/** The perches are full exactly from 1 up to the count of Gearlings home, with no gap. */
export function filledInOrder(full: Perches): boolean {
  const k = homeCount(full);
  for (let p = 1; p <= PERCH_COUNT; p++) if (Boolean(full[p]) !== p <= k) return false;
  return true;
}

// --- told counts: the bell bar rings from the next empty perch up to the told number (RL 4.3; DP7 the bar) ---

export type ToldResult = 'exact' | 'too-few' | 'too-many' | 'nothing';

export interface ReleasePlan {
  /** the perches rung, in order, each with how many it called (1 or 0) */
  readonly rings: readonly { perch: number; calls: boolean }[];
  readonly up: number;
  readonly left: number;
  readonly hollow: number;
  readonly result: ToldResult;
}

/**
 * Telling n with `home` Gearlings on perches and `waiting` in the line: the bar rings each perch from the
 * next empty one up to n, one at a time; each ring calls the first waiting Gearling to that perch, and a
 * ring with nobody left waiting calls nobody (a hollow chime). n at or below home rings nothing.
 */
export function releasePlan(home: number, waiting: number, n: number): ReleasePlan {
  const top = Math.min(n, PERCH_COUNT);
  const rings: { perch: number; calls: boolean }[] = [];
  let left = waiting;
  for (let p = home + 1; p <= top; p++) {
    const calls = left > 0;
    if (calls) left--;
    rings.push({ perch: p, calls });
  }
  const up = waiting - left;
  const hollow = rings.length - up;
  let result: ToldResult;
  if (rings.length === 0) result = 'nothing';
  else if (hollow > 0) result = 'too-many';
  else if (left > 0) result = 'too-few';
  else result = 'exact';
  return { rings, up, left, hollow, result };
}

/** The codes a told number fits (C error_rules: a pattern the game can see, never a guess at what the child thinks). */
export function toldCodes(which: 'dawn' | 'told', home: number, waiting: number, fence: number, n: number): Code[] {
  const right = home + waiting;
  if (n === right) return [];
  if (which === 'dawn') {
    if (n === right - 1) return ['missed-one'];
    if (n === right + 1) return ['double-counted'];
    return ['unknown'];
  }
  const codes: Code[] = [];
  if (n === waiting && waiting !== right) codes.push('forgot-the-start');
  if (n === home) codes.push('said-the-start');
  if (n === right - 1) codes.push('counted-the-start', 'missed-one');
  if (n === right + 1) codes.push('double-counted', 'skipped-a-number');
  if (fence > 0 && n === right + fence) codes.push('CNT-OVER');
  if (n === PERCH_COUNT && right !== PERCH_COUNT) codes.push('used-the-total');
  return codes.length > 0 ? codes : ['unknown'];
}

// --- count-up turns: what the child's taps show (RL 8.1, "How the game sees it") ---

export type Start = 'board' | 'cover5' | 'one';

export interface CountPattern {
  /** where the count started */
  readonly start: Start;
  /** the home Gearlings tapped before the first newcomer, in tap order (repeats kept), by their perch */
  readonly perchedTaps: readonly number[];
  /** how many were home when the count started */
  readonly home: number;
  /** the cover was down over the top row */
  readonly covered: boolean;
  /** the number the first newcomer got */
  readonly first: number;
}

/**
 * The code a count's taps show, read from where it started and which home Gearlings were counted before the
 * first newcomer. `null` when the first newcomer got the right number.
 */
export function countCode(c: CountPattern): Code | null {
  const right = c.home + 1;
  if (c.first === right) return null;
  if (c.first > right) return 'double-counted';
  const distinct = new Set(c.perchedTaps);
  if (c.start === 'one' && c.perchedTaps.length === 0) return 'forgot-the-start';
  if (c.start === 'cover5' && c.perchedTaps.length === 0 && c.home > 5) return 'left-out-the-ones-in-view';
  if (c.covered && c.home > 5 && c.start === 'one') {
    const bottomHome = BOTTOM_ROW.filter((p) => p <= c.home);
    const onlyBottom = [...distinct].every((p) => p >= 6);
    if (onlyBottom && distinct.size === bottomHome.length && c.perchedTaps.length === bottomHome.length) return 'left-out-the-hidden';
  }
  if (c.first === right - 1) return 'missed-one';
  return 'unknown';
}

/** A miss "past five": the count went wrong where it crossed from the top row to the bottom row (RL 8.1, 8.2). */
export function pastFive(perch: number | null): boolean {
  return perch === 5 || perch === 6;
}

// --- the count of ten (RL 8.2): the bell rings only when ten different Gearlings were each counted once and
// the last number is ten, in any order ---

export type TenVerdict = { done: false } | { done: true; bell: boolean; last: number };

export function tenVerdict(countedDistinct: number, lastNumber: number): TenVerdict {
  if (countedDistinct < PERCH_COUNT) return { done: false };
  return { done: true, bell: lastNumber === PERCH_COUNT, last: lastNumber };
}

// --- routes home: how trips fall into turns (RL 5, "How turns fall on every route") ---

export interface Trip {
  readonly roof: boolean;
  readonly barrel: boolean;
  readonly grass: number;
}

/** Every way to bring the seven home: the roof pair always together, the barrel Gearling, the long-grass four split any way, in any order of trips. */
export function allRoutes(): Trip[][] {
  const out: Trip[][] = [];
  const rec = (roof: boolean, barrel: boolean, grass: number, seq: Trip[]): void => {
    if (!roof && !barrel && grass === 0) {
      out.push(seq);
      return;
    }
    for (const r of roof ? [false, true] : [false]) {
      for (const b of barrel ? [false, true] : [false]) {
        for (let k = 0; k <= grass; k++) {
          if (!r && !b && k === 0) continue;
          rec(roof && !r, barrel && !b, grass - k, [...seq, { roof: r, barrel: b, grass: k }]);
        }
      }
    }
  };
  rec(true, true, 4, []);
  return out;
}

export function tripSize(t: Trip): number {
  return (t.roof ? 2 : 0) + (t.barrel ? 1 : 0) + t.grass;
}
