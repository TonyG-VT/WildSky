// The way (askWay; tassel.pointing_the_way), and the real game's help, lines and clock: tapTassel, helpTarget,
// say and advance (kit/roost-core/DESIGN.md: The way, Time, Help, Lines). M1's builds never call those four
// (roost_core.not_called); they work as they did for kit/m1-roost.yaml 0.12.0, with the numbers in real-game.ts.
// Whole numbers only: distances are squared, so nothing is ever divided or rounded.

import { ANCHOR_ROOST, ANCHOR_TRELLIS_BOTTOM, GEARLING_IDS, PERCH_IDS, PLAYER_PLACES, ROOF_GROUP, RUNAWAY_GROUPS } from './spec-data';
import { LEVELS, LINE_IDS, TASSEL_LINE_PREFIX, TIMINGS_MS } from './real-game';
import type { AdvanceAnswer, AskWayAnswer, Goal, HelpTarget, HelpTargetAnswer, Refused, RoostEvent, RunawayGroup, SayAnswer, TapAnswer, XZ } from './types';
import { dist2, firstMissing, isDone, maxInt, membersOf, minInt, okLength, okTime, okWhere, playerXZ, refuse, xz } from './core';
import type { State, VWhere } from './core';

// --- timers --------------------------------------------------------------------------------------------

/** When the next offer is due (DESIGN.md, Help), or null when none can come. */
export function nextOfferAt(S: State): number | null {
  if (!S.offersOn || S.begunAt === null || isDone(S) || S.level >= LEVELS.together || S.offer !== null) return null;
  let at = S.begunAt + TIMINGS_MS.first_cue_ms;
  const progress = S.lastProgressAt === null ? S.begunAt : maxInt(S.begunAt, S.lastProgressAt);
  at = maxInt(at, progress + TIMINGS_MS.stuck_ms);
  if (S.noOfferUntil !== null) at = maxInt(at, S.noOfferUntil);
  if (S.lastOfferTakenAt !== null) at = maxInt(at, S.lastOfferTakenAt);
  return at;
}

/** The earliest of the playing line's end, the open offer's close and (while quiet is false) the next offer. */
export function nextAt(S: State): number | null {
  let at: number | null = null;
  const take = (v: number | null): void => {
    if (v !== null) at = at === null ? v : minInt(at, v);
  };
  if (S.line !== null) take(S.line.endsAt);
  if (S.offer !== null) take(S.offer.closesAt);
  if (!S.quiet) take(nextOfferAt(S));
  return at;
}

/** The lasting levels that are on: scaffold (4) up to min(level, together); none below scaffold or after done. */
export function lastingLevels(S: State): number[] {
  const out: number[] = [];
  if (isDone(S)) return out;
  for (let l = LEVELS.scaffold; l <= minInt(S.level, LEVELS.together); l++) out.push(l);
  return out;
}

function isTassel(line: string): boolean {
  return line.slice(0, TASSEL_LINE_PREFIX.length) === TASSEL_LINE_PREFIX;
}

/** Event order at equal times. */
const RANK: { [type: string]: number } = { 'line-end': 0, 'line-start': 1, 'line-pause': 2, 'line-resume': 3, 'offer-declined': 4, 'help-offer': 5 };

function before(a: RoostEvent, b: RoostEvent): boolean {
  return a.at < b.at || (a.at === b.at && RANK[a.type] < RANK[b.type]);
}

/** A stable insertion sort by time, then by RANK. */
function sortEvents(events: RoostEvent[]): void {
  for (let i = 1; i < events.length; i++) {
    const e = events[i];
    let j = i - 1;
    while (j >= 0 && before(e, events[j])) {
      events[j + 1] = events[j];
      j -= 1;
    }
    events[j + 1] = e;
  }
}

function startHead(S: State, at: number, events: RoostEvent[]): void {
  const q = S.lineQueue.shift();
  if (q === undefined) return;
  S.line = { id: q.id, startedAt: at, endsAt: at + q.lengthMs, remainingMs: null };
  events.push({ at, type: 'line-start', line: q.id });
}

/** The playing line ends at `at`; the queue's head starts then, unless it's a Tassel line while quiet. */
function endLine(S: State, at: number, quiet: boolean, events: RoostEvent[]): void {
  if (S.line === null) return;
  events.push({ at, type: 'line-end', line: S.line.id });
  S.line = null;
  const head = S.lineQueue[0];
  if (head !== undefined && !(quiet && isTassel(head.id))) startHead(S, at, events);
}

function declineOffer(S: State, at: number, events: RoostEvent[]): void {
  if (S.offer === null) return;
  events.push({ at, type: 'offer-declined', level: S.offer.level });
  S.offer = null;
  S.noOfferUntil = at + TIMINGS_MS.declined_quiet_ms;
}

function openOffer(S: State, at: number, events: RoostEvent[]): void {
  const level = maxInt(LEVELS.attention, S.level + 1);
  S.offer = { level, openedAt: at, closesAt: at + TIMINGS_MS.offer_open_ms };
  events.push({ at, type: 'help-offer', level });
}

// --- advance -------------------------------------------------------------------------------------------

export function advanceCall(S: State, t: unknown, quiet: unknown): AdvanceAnswer | Refused {
  if (!okTime(t) || typeof quiet !== 'boolean') return refuse('bad-argument');
  if (t < S.clock) return refuse('time-backwards', S.clock);
  const events: RoostEvent[] = [];
  const wasQuiet = S.quiet;

  // 1. Every timer due at or before t, in time order, under the quiet in force before the call. At equal
  //    times a line's end runs first, then an offer's close, then an offer's opening; the two kinds don't
  //    touch each other's state, and the events are sorted below in any case.
  for (;;) {
    const lineEnd = S.line !== null ? S.line.endsAt : null;
    const close = S.offer !== null ? S.offer.closesAt : null;
    const open = wasQuiet ? null : nextOfferAt(S);
    let at: number | null = null;
    let which = 0;
    if (lineEnd !== null && lineEnd <= t) {
      at = lineEnd;
      which = 1;
    }
    if (close !== null && close <= t && (at === null || close < at)) {
      at = close;
      which = 2;
    }
    if (open !== null && open <= t && (at === null || open < at)) {
      at = open;
      which = 3;
    }
    if (at === null) break;
    if (which === 1) endLine(S, at, wasQuiet, events);
    else if (which === 2) declineOffer(S, at, events);
    else openOffer(S, at, events);
  }

  // 2. The clock and quiet.
  S.clock = t;
  S.quiet = quiet;

  // 3. Quiet has just turned true: a playing Tassel line pauses at t (BOC-97). A Rafi line plays on.
  if (!wasQuiet && quiet && S.line !== null && S.line.endsAt !== null && isTassel(S.line.id)) {
    S.line.remainingMs = S.line.endsAt - t;
    S.line.endsAt = null;
    events.push({ at: t, type: 'line-pause', line: S.line.id });
  }

  // 4. Quiet has just cleared: the paused line resumes at t, or else the held line at the queue's head
  //    starts at t; then an offer that came due while quiet opens at t (gap 5).
  if (wasQuiet && !quiet) {
    if (S.line !== null && S.line.endsAt === null && S.line.remainingMs !== null) {
      S.line.endsAt = t + S.line.remainingMs;
      S.line.remainingMs = null;
      events.push({ at: t, type: 'line-resume', line: S.line.id });
    } else if (S.line === null && S.lineQueue.length > 0) {
      startHead(S, t, events);
    }
    const due = nextOfferAt(S);
    if (due !== null && due <= t) openOffer(S, t, events);
  }

  sortEvents(events);
  return { ok: true, events, next_at: nextAt(S) };
}

// --- the way -------------------------------------------------------------------------------------------

interface Point {
  point: string;
  at: XZ;
}

const ROOST_POINT = (S: State): Point => ({ point: ANCHOR_ROOST, at: xz(S.places.roost) });

function onGround(w: VWhere): boolean {
  return w.player.on === PLAYER_PLACES[0];
}

/** A group's goal point (tassel.pointing_the_way.goal_points), or null when none of it is lost. */
function goalPoint(S: State, w: VWhere, group: RunawayGroup): Point | null {
  const lost = membersOf(group).filter((i) => S.gState[i] === 'lost');
  if (lost.length === 0) return null;
  if (group === ROOF_GROUP && onGround(w)) return { point: ANCHOR_TRELLIS_BOTTOM, at: xz(S.places.trellis_bottom) };
  const player = playerXZ(w);
  let best: Point | null = null;
  let bestD = 0;
  for (const i of lost) {
    const at = xz(w.lost[GEARLING_IDS[i]]);
    const d = dist2(player, at);
    if (best === null || d < bestD) {
      best = { point: GEARLING_IDS[i], at };
      bestD = d;
    }
  }
  return best;
}

interface Way {
  goal: Goal;
  point: string;
  at: XZ;
}

/** askWay's goal after reachRoost: the nearest group with a lost Gearling, else the roost. */
function wayAfterReach(S: State, w: VWhere): Way {
  const player = playerXZ(w);
  let best: Way | null = null;
  let bestD = 0;
  for (const g of RUNAWAY_GROUPS) {
    const p = goalPoint(S, w, g);
    if (p === null) continue;
    const d = dist2(player, p.at);
    if (best === null || d < bestD) {
      best = { goal: g, point: p.point, at: p.at };
      bestD = d;
    }
  }
  if (best !== null) return best;
  const r = ROOST_POINT(S);
  return { goal: 'roost', point: r.point, at: r.at };
}

export function askWayCall(S: State, where: unknown): AskWayAnswer | Refused {
  if (!okWhere(where)) return refuse('bad-argument');
  if (S.begunAt === null) {
    const r = ROOST_POINT(S);
    return { ok: true, goal: 'roost', point: r.point, at: r.at };
  }
  const missing = firstMissing(S, where);
  if (missing !== null) return refuse('missing-position', missing);
  const way = wayAfterReach(S, where);
  return { ok: true, goal: way.goal, point: way.point, at: way.at };
}

// --- help ----------------------------------------------------------------------------------------------

/** The nearest perch not yet full, from the player (BOC-23); ties go to the first in fill order. */
function nearestOpenPerch(S: State, w: VWhere): string | null {
  const player = playerXZ(w);
  let best: number | null = null;
  let bestD = 0;
  for (let p = 0; p < PERCH_IDS.length; p++) {
    const g = S.perchG[p];
    if (g !== null && S.gState[g] === 'perched') continue;
    const d = dist2(player, S.places.perches[p]);
    if (best === null || d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best === null ? null : PERCH_IDS[best];
}

export function tapTasselCall(S: State, where: unknown): TapAnswer | Refused {
  if (!okWhere(where)) return refuse('bad-argument');
  if (S.begunAt === null) return refuse('not-begun');
  if (isDone(S)) return refuse('done');
  if (S.lastTapAt !== null && S.clock - S.lastTapAt < TIMINGS_MS.tap_gap_ms) {
    return { ok: true, level: S.level, merged: true, took_offer: false, climbed: false, perch: null };
  }
  S.lastTapAt = S.clock;
  if (S.level >= LEVELS.together) {
    return { ok: true, level: LEVELS.together, merged: false, took_offer: false, climbed: false, perch: null };
  }
  const level = maxInt(LEVELS.attention, S.level + 1);
  S.level = level;
  let tookOffer = false;
  if (S.offer !== null && S.offer.level === level) {
    tookOffer = true;
    S.offer = null; // taken: it closes with no event
    S.lastOfferTakenAt = S.clock;
  }
  const perch = level === LEVELS.attention ? nearestOpenPerch(S, where) : null;
  return { ok: true, level, merged: false, took_offer: tookOffer, climbed: true, perch };
}

/** The lasting level that is on for helpTarget: 0 below scaffold and after done, else min(level, together). */
function targetLevel(S: State): number {
  if (isDone(S) || S.level < LEVELS.scaffold) return 0;
  return minInt(S.level, LEVELS.together);
}

/** At together: the nearest lost runaway, measured to its goal point (tassel.help.levels[together].in_turn). */
function togetherTarget(S: State, w: VWhere): HelpTarget {
  const player = playerXZ(w);
  let best: HelpTarget | null = null;
  let bestD = 0;
  for (const g of RUNAWAY_GROUPS) {
    for (const i of membersOf(g)) {
      if (S.gState[i] !== 'lost') continue;
      const id = GEARLING_IDS[i];
      const p: Point = g === ROOF_GROUP && onGround(w) ? { point: ANCHOR_TRELLIS_BOTTOM, at: xz(S.places.trellis_bottom) } : { point: id, at: xz(w.lost[id]) };
      const d = dist2(player, p.at);
      if (best === null || d < bestD) {
        best = { goal: g, point: p.point, at: p.at, gearling: id };
        bestD = d;
      }
    }
  }
  if (best !== null) return best;
  const r = ROOST_POINT(S);
  return { goal: 'roost', point: r.point, at: r.at, gearling: null };
}

export function helpTargetCall(S: State, where: unknown): HelpTargetAnswer | Refused {
  if (!okWhere(where)) return refuse('bad-argument');
  const level = targetLevel(S);
  if (level >= LEVELS.steps) {
    const missing = firstMissing(S, where);
    if (missing !== null) return refuse('missing-position', missing);
  }
  let target: HelpTarget | null = null;
  if (level === LEVELS.together) target = togetherTarget(S, where);
  else if (level === LEVELS.steps) {
    const way = wayAfterReach(S, where);
    target = { goal: way.goal, point: way.point, at: way.at, gearling: null };
  }
  return { ok: true, level, target };
}

// --- lines ---------------------------------------------------------------------------------------------

export function sayCall(S: State, line: unknown, lengthMs: unknown): SayAnswer | Refused {
  if (typeof line !== 'string' || !okLength(lengthMs)) return refuse('bad-argument');
  if (LINE_IDS.indexOf(line) < 0) return refuse('unknown-line');
  // A paused line counts as playing (BOC-97).
  if (S.line === null && S.lineQueue.length === 0 && !(S.quiet && isTassel(line))) {
    S.line = { id: line, startedAt: S.clock, endsAt: S.clock + lengthMs, remainingMs: null };
    return { ok: true, starts_at: S.clock, queued: 0 };
  }
  S.lineQueue.push({ id: line, lengthMs });
  return { ok: true, starts_at: null, queued: S.lineQueue.length };
}
