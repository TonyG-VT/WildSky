// roost-core's public types: every argument, answer and snapshot field. kit/roost-core/DESIGN.md says what
// each one means; kit/m1-roost.yaml (roost_core) wins where the two differ.

/** The four groups of Gearlings (gearlings.who_is_where): the three home at the start, and the runaways' three. */
export type Group = 'home' | 'roof' | 'barrel' | 'long-grass';
export type RunawayGroup = 'roof' | 'barrel' | 'long-grass';
/** Where the player is (roost_core.where). */
export type On = 'ground' | 'roof' | 'trellis';
export type GearlingState = 'lost' | 'following' | 'going-home' | 'perched';
/** The twelve reasons a call can be refused. */
export type Reason =
  | 'bad-argument'
  | 'time-backwards'
  | 'unknown-gearling'
  | 'not-begun'
  | 'already-begun'
  | 'not-lost'
  | 'no-followers'
  | 'not-going-home'
  | 'out-of-order'
  | 'done'
  | 'missing-position'
  | 'unknown-line';
export type CallName =
  | 'follow'
  | 'goHome'
  | 'landed'
  | 'snapshot'
  | 'reachRoost'
  | 'advance'
  | 'askWay'
  | 'tapTassel'
  | 'helpTarget'
  | 'say';

/** A place on the ground: whole millimetres in anchor.roost's frame, each at most 10,000,000 either way. */
export interface XZ {
  x: number;
  z: number;
}

/** anchor.roost, anchor.trellis_bottom and perch-spot.01 to perch-spot.10 in fill order. */
export interface Places {
  roost: XZ;
  trellis_bottom: XZ;
  perches: XZ[];
}

export interface RoostOptions {
  /** 10 */
  perchCount: number;
  /** exactly gearling.01, gearling.02 and gearling.03, in that order */
  homeAtStart: string[];
  places: Places;
  /** the piece's clock now, whole ms, 0 to 1,000,000,000 */
  t: number;
  /** false in every setup but start and at-roost-help */
  offers: boolean;
  /** gets every logged call, as the hook event roost-core-call */
  onCall?: (entry: Entry) => void;
}

export interface Where {
  player: { x: number; z: number; on: On };
  /** the x and z of every runaway still lost, keyed by Gearling id */
  lost: Record<string, XZ>;
}

/** One logged call: the hook event roost-core-call carries these fields. */
export interface Entry {
  /** numbers the roosts 1, 2, 3 ... within the page */
  roost: number;
  /** 0 for createRoost, then 1, 2, 3 ... for each logged call */
  seq: number;
  /** the roost's clock right after the call (for an accepted advance, its t) */
  t: number;
  call: string;
  args: unknown[];
  answer: object;
}

export interface Refused {
  ok: false;
  refused: Reason;
  detail?: string | number;
}

export interface FollowAnswer {
  ok: true;
  order: number;
}

export interface GoHomeAnswer {
  ok: true;
  home: { gearling: string; perch: string }[];
}

export interface LandedAnswer {
  ok: true;
  tally: number;
  done: boolean;
  found: RunawayGroup | null;
}

export interface OkAnswer {
  ok: true;
}

export interface LineEvent {
  at: number;
  type: 'line-end' | 'line-start';
  line: string;
}

export interface OfferEvent {
  at: number;
  type: 'offer-declined' | 'help-offer';
  level: number;
}

export type RoostEvent = LineEvent | OfferEvent;

export interface AdvanceAnswer {
  ok: true;
  events: RoostEvent[];
  next_at: number | null;
}

export type Goal = RunawayGroup | 'roost';

export interface AskWayAnswer {
  ok: true;
  goal: Goal;
  /** 'anchor.roost', 'anchor.trellis_bottom' or a Gearling id */
  point: string;
  at: XZ;
}

export interface TapAnswer {
  ok: true;
  level: number;
  merged: boolean;
  took_offer: boolean;
  climbed: boolean;
  /** at attention, the perch Tassel flies to; otherwise null */
  perch: string | null;
}

export interface HelpTarget {
  goal: Goal;
  point: string;
  at: XZ;
  gearling: string | null;
}

export interface HelpTargetAnswer {
  ok: true;
  /** 0, 4, 5 or 6 */
  level: number;
  target: HelpTarget | null;
}

export interface SayAnswer {
  ok: true;
  starts_at: number | null;
  queued: number;
}

export type Answer =
  | FollowAnswer
  | GoHomeAnswer
  | LandedAnswer
  | OkAnswer
  | AdvanceAnswer
  | AskWayAnswer
  | TapAnswer
  | HelpTargetAnswer
  | SayAnswer
  | Refused;

export interface Snapshot {
  core: string;
  spec: string;
  t: number;
  perch_count: number;
  offers_on: boolean;
  begun: boolean;
  begun_at: number | null;
  /** all ten perches full */
  done: boolean;
  tally: number;
  follow_count: number;
  gearlings: { id: string; group: Group; state: GearlingState; order: number | null; perch: string | null }[];
  perches: { id: string; full: boolean; gearling: string | null }[];
  landing_queue: string[];
  found: RunawayGroup[];
  help: {
    level: number;
    lasting: number[];
    offer: { level: number; opened_at: number; closes_at: number } | null;
    no_offer_until: number | null;
    next_offer_at: number | null;
    last_progress_at: number | null;
    last_tap_at: number | null;
    last_offer_taken_at: number | null;
  };
  line: { id: string; started_at: number; ends_at: number } | null;
  line_queue: { id: string; length_ms: number }[];
  quiet: boolean;
  next_at: number | null;
  refused_calls: number;
  refusals: { seq: number; call: string; refused: Reason }[];
}

export interface Roost {
  follow(gearling: string): FollowAnswer | Refused;
  goHome(): GoHomeAnswer | Refused;
  landed(gearling: string): LandedAnswer | Refused;
  snapshot(): Snapshot;
  reachRoost(): OkAnswer | Refused;
  advance(t: number, quiet: boolean): AdvanceAnswer | Refused;
  askWay(where: Where): AskWayAnswer | Refused;
  tapTassel(where: Where): TapAnswer | Refused;
  helpTarget(where: Where): HelpTargetAnswer | Refused;
  say(line: string, length_ms: number): SayAnswer | Refused;
  /** the same as roost[name](...args); an unknown name is refused as bad-argument */
  call(name: string, args: unknown[]): Answer | Snapshot;
}

export interface CaseStep {
  call: string;
  args: unknown[];
}

export interface CaseInput {
  name: string;
  create: unknown;
  steps: CaseStep[];
}

export type Thrown = null | 'TypeError' | 'RangeError';

export interface CaseResult {
  name: string;
  threw: Thrown;
  answers: (Answer | Snapshot)[];
}

export interface GoldenJob {
  format: 'm1-golden-job/1';
  id: string;
  cases: CaseInput[];
}

export interface GoldenResult {
  format: 'm1-golden-result/1';
  job: string;
  impl: { name: string; version: string };
  cases: CaseResult[];
}

export interface GoldenStep {
  call: string;
  args: unknown[];
  /** null: not compared (a skipped advance put back by logToCase) */
  answer: Answer | Snapshot | null;
}

export interface GoldenCase {
  format: 'm1-roost-golden/1';
  name: string;
  about: string;
  covers: string[];
  create: unknown;
  create_throws: Thrown;
  steps: GoldenStep[];
}

export interface ReplayMismatch {
  seq: number;
  call: string;
  /** the logged answer; null for an advance the log skipped, which should have given nothing */
  expected: unknown;
  actual: unknown;
}

export interface ReplayResult {
  ok: boolean;
  steps: number;
  mismatches: ReplayMismatch[];
  snapshot: Snapshot | null;
}

export interface Ids {
  readonly gearlings: readonly string[];
  readonly perches: readonly string[];
  readonly groups: { readonly [G in Group]: readonly string[] };
  readonly lines: readonly string[];
}

export interface Timings {
  readonly first_cue_ms: number;
  readonly stuck_ms: number;
  readonly offer_open_ms: number;
  readonly declined_quiet_ms: number;
  readonly tap_gap_ms: number;
}

export interface Setup {
  readonly offers: boolean;
  /** each call as [name, ...args], to run through roost.call on a new roost made with t 0 */
  readonly calls: readonly (readonly [string, ...unknown[]])[];
}
