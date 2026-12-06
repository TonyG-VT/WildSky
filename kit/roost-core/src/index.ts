// roost-core: the M1 roost's numbers and way, with no engine, no clock, no randomness and whole numbers only,
// and the real game's help and line queue, which M1's builds never call (roost_core.not_called).
// kit/roost-core/DESIGN.md is the design; kit/m1-roost.yaml (roost_core) wins where they differ. The two builds,
// roost-core.mjs (an ES module) and roost-core.js (a classic script that sets only globalThis.M1RoostCore), are
// made from this file by node/tools/build.mjs.

import { GEARLING_IDS, GROUPS, PERCH_IDS, SETUP_DATA, SPEC_VERSION } from './spec-data';
import { LINE_IDS, TIMINGS_MS } from './real-game';
import { VERSION, newRoost } from './core';
import { logToCase as logToCaseImpl, replay as replayImpl, runCase as runCaseImpl, runJob as runJobImpl } from './golden';
import type { CaseInput, CaseResult, Entry, GoldenCase, GoldenJob, GoldenResult, Ids, ReplayResult, Roost, RoostOptions, Setup, Timings } from './types';

export type {
  Group,
  RunawayGroup,
  Goal,
  On,
  GearlingState,
  Reason,
  CallName,
  XZ,
  Places,
  RoostOptions,
  Where,
  Entry,
  Refused,
  OkAnswer,
  FollowAnswer,
  GoHomeAnswer,
  LandedAnswer,
  LineEvent,
  OfferEvent,
  RoostEvent,
  AdvanceAnswer,
  AskWayAnswer,
  TapAnswer,
  HelpTarget,
  HelpTargetAnswer,
  SayAnswer,
  Answer,
  Snapshot,
  Roost,
  CaseStep,
  CaseInput,
  Thrown,
  CaseResult,
  GoldenJob,
  GoldenResult,
  GoldenStep,
  GoldenCase,
  ReplayMismatch,
  ReplayResult,
  Ids,
  Timings,
  Setup,
  RoostCoreApi,
} from './types';

function deepFreeze<T>(v: T): T {
  if (v !== null && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[k]);
    Object.freeze(v);
  }
  return v;
}

/** roost-core's own version. */
export const version: string = VERSION;

/** The kit/m1-roost.yaml version its data came from. */
export const spec: string = SPEC_VERSION;

/** The ids roost-core knows: Gearlings in id order, perches in fill order, the four groups, and the real game's lines (kit/m1-roost.yaml 0.12.0). */
export const IDS: Ids = deepFreeze({
  gearlings: [...GEARLING_IDS],
  perches: [...PERCH_IDS],
  groups: { home: [...GROUPS.home], roof: [...GROUPS.roof], barrel: [...GROUPS.barrel], 'long-grass': [...GROUPS['long-grass']] },
  lines: [...LINE_IDS],
});

/** The real game's help timings, in whole ms (kit/m1-roost.yaml 0.12.0); M1's builds use none of them. */
export const TIMINGS: Timings = deepFreeze({
  first_cue_ms: TIMINGS_MS.first_cue_ms,
  stuck_ms: TIMINGS_MS.stuck_ms,
  offer_open_ms: TIMINGS_MS.offer_open_ms,
  declined_quiet_ms: TIMINGS_MS.declined_quiet_ms,
  tap_gap_ms: TIMINGS_MS.tap_gap_ms,
});

/** test_hook.setups: each setup's offers (false in every one), and the calls to run through roost.call on a new roost made at t 0. */
export const SETUPS: { readonly [name: string]: Setup } = deepFreeze(
  Object.fromEntries(Object.keys(SETUP_DATA).map((k) => [k, { offers: SETUP_DATA[k].offers, calls: SETUP_DATA[k].calls.map((c) => [...c]) }])) as { [name: string]: Setup },
);

/** Makes a roost. Throws a TypeError for a missing or wrongly typed option, and a RangeError for a wrong value. */
export function createRoost(options: RoostOptions): Roost {
  return newRoost(options, true).roost;
}

/** Runs one golden case: makes its roost and makes every step's call, drawing nothing. */
export function runCase(c: CaseInput): CaseResult {
  return runCaseImpl(c);
}

/** Answers a golden job (m1-golden-job/1) as m1-golden-result/1. */
export function runJob(job: GoldenJob): GoldenResult {
  return runJobImpl(job);
}

/** Replays one roost's log and compares every answer, putting back the real game's advances that weren't logged. */
export function replay(entries: Entry[]): ReplayResult {
  return replayImpl(entries);
}

/** Turns one roost's log into a golden case (m1-roost-golden/1). */
export function logToCase(entries: Entry[], name: string): GoldenCase {
  return logToCaseImpl(entries, name);
}
