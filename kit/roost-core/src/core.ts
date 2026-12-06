// The roost's counting (follow, goHome, landed, reachRoost), the state every call works on, the checks of
// every argument, the log and the snapshot. guide.ts holds the way, and the real game's help, lines and clock
// (advance, tapTassel, helpTarget and say, which M1's builds never call: roost_core.not_called).
//
// Rules (roost_core.rules; kit/roost-core/DESIGN.md, Rules):
// - no clock, no randomness, whole numbers only: no Date, performance, Math or timers anywhere, and every
//   number in and out is a safe integer;
// - calls never throw (createRoost alone throws, TypeError or RangeError, for wrong options);
// - a call that doesn't fit the state changes nothing, answers { ok: false, refused, detail? }, is counted,
//   is kept among the last REFUSALS_KEPT, and is logged like any other call;
// - answers and snapshots are fresh, JSON-safe objects with their keys in a fixed order.
//
// Every argument is first copied, once, into plain JSON data of the shape its call expects (a value of the
// wrong kind becomes null), and only that copy is checked and used. The log holds the copy, so a log replays
// to the same answers whatever the build passed: getters, proxies, -0, extra keys or junk.
//
// core.ts and guide.ts import each other's functions; neither runs the other's code while it loads.

import { SPEC_VERSION, PERCH_COUNT, GEARLING_IDS, PERCH_IDS, HOME_AT_START, GROUPS, RUNAWAY_GROUPS, REFUSALS_KEPT, PLAYER_PLACES } from './spec-data';
import type {
  Answer,
  CallName,
  Entry,
  FollowAnswer,
  GearlingState,
  GoHomeAnswer,
  Group,
  LandedAnswer,
  OkAnswer,
  On,
  Places,
  Reason,
  Refused,
  Roost,
  RunawayGroup,
  Snapshot,
  XZ,
} from './types';
import { advanceCall, askWayCall, helpTargetCall, lastingLevels, nextAt, nextOfferAt, sayCall, tapTasselCall } from './guide';

/** roost-core's own version. */
export const VERSION = '1.0.0';
/** Positions are whole mm, at most this far from anchor.roost either way (DESIGN.md, Rules). */
export const POS_LIMIT = 10_000_000;
/** Times and line lengths are whole ms, at most this many (DESIGN.md, Changes during build). */
export const T_MAX = 1_000_000_000;

export const CALL_NAMES: readonly CallName[] = ['follow', 'goHome', 'landed', 'snapshot', 'reachRoost', 'advance', 'askWay', 'tapTassel', 'helpTarget', 'say'];

// --- small whole-number helpers --------------------------------------------------------------------------

export function maxInt(a: number, b: number): number {
  return a > b ? a : b;
}

export function minInt(a: number, b: number): number {
  return a < b ? a : b;
}

/** Squared distance across the ground. Positions are at most POS_LIMIT either way, so it stays exact. */
export function dist2(a: XZ, b: XZ): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

export function xz(p: XZ): XZ {
  return { x: p.x, z: p.z };
}

/** A deep copy of plain JSON data (the only kind roost-core ever builds). */
export function clone<T>(v: T): T {
  if (Array.isArray(v)) return v.map(clone) as unknown as T;
  if (v !== null && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v)) out[k] = clone((v as Record<string, unknown>)[k]);
    return out as T;
  }
  return v;
}

export function refuse(reason: Reason, detail?: string | number): Refused {
  return detail === undefined ? { ok: false, refused: reason } : { ok: false, refused: reason, detail };
}

// --- the state -----------------------------------------------------------------------------------------

export interface Line {
  id: string;
  startedAt: number;
  /** null while the line is paused */
  endsAt: number | null;
  /** set only while the line is paused */
  remainingMs: number | null;
}

export interface Offer {
  level: number;
  openedAt: number;
  closesAt: number;
}

export interface State {
  roostNo: number;
  places: Places;
  offersOn: boolean;
  onCall: ((e: Entry) => void) | null;
  clock: number;
  quiet: boolean;
  begunAt: number | null;
  followCount: number;
  /** per Gearling, in id order */
  gState: GearlingState[];
  gOrder: (number | null)[];
  /** the perch (its index in fill order) a Gearling is perched on or going home to */
  gPerch: (number | null)[];
  /** per perch, in fill order: the Gearling (its index) perched there or going home to it */
  perchG: (number | null)[];
  tally: number;
  /** Gearling indices, in the order they land */
  landing: number[];
  found: RunawayGroup[];
  level: number;
  offer: Offer | null;
  noOfferUntil: number | null;
  lastProgressAt: number | null;
  lastTapAt: number | null;
  lastOfferTakenAt: number | null;
  line: Line | null;
  lineQueue: { id: string; lengthMs: number }[];
  /** the seq of the last logged call */
  seq: number;
  refusedCalls: number;
  refusals: { seq: number; call: string; refused: Reason }[];
}

function groupOfId(id: string): Group {
  const all: Group[] = ['home', ...RUNAWAY_GROUPS];
  for (const g of all) if (GROUPS[g].indexOf(id) >= 0) return g;
  return 'home'; // never: spec.mjs checks that the groups hold every Gearling exactly once
}

/** The group of each Gearling, in id order. */
export const GROUP_OF: readonly Group[] = GEARLING_IDS.map(groupOfId);

/** A group's Gearlings, as indices in id order. */
export function membersOf(group: Group): number[] {
  const out: number[] = [];
  for (let i = 0; i < GEARLING_IDS.length; i++) if (GROUP_OF[i] === group) out.push(i);
  return out;
}

export function isDone(S: State): boolean {
  return S.tally === PERCH_COUNT;
}

// --- arguments -----------------------------------------------------------------------------------------

type Kind = 'id' | 'int' | 'bool' | 'where';

function signature(name: CallName): Kind[] {
  switch (name) {
    case 'follow':
    case 'landed':
      return ['id'];
    case 'advance':
      return ['int', 'bool'];
    case 'askWay':
    case 'tapTassel':
    case 'helpTarget':
      return ['where'];
    case 'say':
      return ['id', 'int'];
    default:
      return [];
  }
}

export function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function hasOwn(o: object, k: string): boolean {
  return Object.prototype.hasOwnProperty.call(o, k);
}

/** A safe integer stays (with -0 made 0); anything else becomes null. */
function canonInt(v: unknown): number | null {
  return typeof v === 'number' && Number.isSafeInteger(v) ? v + 0 : null;
}

interface CXZ {
  x: number | null;
  z: number | null;
}

/** where, as copied: null for anything that isn't the right kind, so the checks below refuse it. */
interface CWhere {
  player: { x: number | null; z: number | null; on: string | null } | null;
  lost: { [gearling: string]: CXZ | null } | null;
}

function canonXZ(v: unknown): CXZ | null {
  if (!isObj(v)) return null;
  const x = v.x;
  const z = v.z;
  return { x: canonInt(x), z: canonInt(z) };
}

function canonWhere(v: unknown): CWhere | null {
  if (!isObj(v)) return null;
  const p = v.player;
  const l = v.lost;
  let player: CWhere['player'] = null;
  if (isObj(p)) {
    const x = p.x;
    const z = p.z;
    const on = p.on;
    player = { x: canonInt(x), z: canonInt(z), on: typeof on === 'string' ? on : null };
  }
  let lost: CWhere['lost'] = null;
  if (isObj(l)) {
    const keys = Object.keys(l);
    // A key that isn't a Gearling id makes the call bad-argument; a null lost keeps it so in the log.
    if (keys.every((k) => GEARLING_IDS.indexOf(k) >= 0)) {
      lost = {};
      for (const id of GEARLING_IDS) if (keys.indexOf(id) >= 0) lost[id] = canonXZ(l[id]);
    }
  }
  return { player, lost };
}

function canon(kind: Kind, v: unknown): unknown {
  switch (kind) {
    case 'id':
      return typeof v === 'string' ? v : null;
    case 'int':
      return canonInt(v);
    case 'bool':
      return typeof v === 'boolean' ? v : null;
    case 'where':
      return canonWhere(v);
  }
}

/** Every argument copied as its call expects it, exactly as many as the call takes. */
function canonArgs(name: CallName, raw: ArrayLike<unknown>): unknown[] {
  const kinds = signature(name);
  try {
    return kinds.map((k, i) => canon(k, raw[i]));
  } catch {
    // a getter or a proxy threw: every argument becomes null, which every call that takes one refuses
    return kinds.map(() => null);
  }
}

export function okTime(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= T_MAX;
}

export function okLength(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= T_MAX;
}

function okCoord(v: unknown): v is number {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= -POS_LIMIT && v <= POS_LIMIT;
}

/** A where that passed the checks. */
export interface VWhere {
  player: { x: number; z: number; on: On };
  lost: { [gearling: string]: XZ };
}

export function okWhere(w: unknown): w is VWhere {
  if (!isObj(w)) return false;
  const c = w as unknown as CWhere;
  if (c.player === null || c.lost === null) return false;
  if (!okCoord(c.player.x) || !okCoord(c.player.z)) return false;
  if (c.player.on === null || PLAYER_PLACES.indexOf(c.player.on as On) < 0) return false;
  for (const k of Object.keys(c.lost)) {
    const v = c.lost[k];
    if (v === null || v === undefined || !okCoord(v.x) || !okCoord(v.z)) return false;
  }
  return true;
}

/** The player's place on the ground. */
export function playerXZ(w: VWhere): XZ {
  return { x: w.player.x, z: w.player.z };
}

/** The first Gearling roost-core counts as lost whose position where.lost lacks, in id order. */
export function firstMissing(S: State, w: VWhere): string | null {
  for (let i = 0; i < GEARLING_IDS.length; i++) {
    if (S.gState[i] === 'lost' && !hasOwn(w.lost, GEARLING_IDS[i])) return GEARLING_IDS[i];
  }
  return null;
}

// --- createRoost's options -----------------------------------------------------------------------------

export interface CanonOptions {
  perchCount: number;
  homeAtStart: string[];
  places: Places;
  t: number;
  offers: boolean;
}

interface RawXZ {
  isObj: boolean;
  x: unknown;
  z: unknown;
}

function rawXZ(v: unknown): RawXZ {
  if (!isObj(v)) return { isObj: false, x: undefined, z: undefined };
  const x = v.x;
  const z = v.z;
  return { isObj: true, x, z };
}

/**
 * Reads each option once. A TypeError when any option is missing or of the wrong type (or the options
 * can't be read); otherwise a RangeError when any value is wrong. Which one comes doesn't depend on the
 * order the options are checked in.
 */
export function readOptions(o: unknown): { opts: CanonOptions; onCall: ((e: Entry) => void) | null } {
  let perchCount: unknown, homeAtStart: unknown, places: unknown, t: unknown, offers: unknown, onCall: unknown;
  let home: unknown[] | null = null;
  let roost: RawXZ = { isObj: false, x: undefined, z: undefined };
  let trellis: RawXZ = roost;
  let perches: RawXZ[] | null = null;
  try {
    if (!isObj(o)) throw new TypeError('createRoost: the options must be an object');
    perchCount = o.perchCount;
    homeAtStart = o.homeAtStart;
    places = o.places;
    t = o.t;
    offers = o.offers;
    onCall = o.onCall;
    if (Array.isArray(homeAtStart)) home = Array.from(homeAtStart);
    if (isObj(places)) {
      roost = rawXZ(places.roost);
      trellis = rawXZ(places.trellis_bottom);
      const ps = places.perches;
      if (Array.isArray(ps)) perches = Array.from(ps, rawXZ);
    }
  } catch (e) {
    throw e instanceof TypeError ? e : new TypeError('createRoost: the options could not be read');
  }

  const typed = (v: RawXZ): boolean => v.isObj && typeof v.x === 'number' && typeof v.z === 'number';
  if (typeof perchCount !== 'number') throw new TypeError('createRoost: perchCount must be a number');
  if (home === null || !home.every((h) => typeof h === 'string')) throw new TypeError('createRoost: homeAtStart must be a list of Gearling ids');
  if (!isObj(places)) throw new TypeError('createRoost: places must be an object');
  if (!typed(roost) || !typed(trellis)) throw new TypeError('createRoost: places.roost and places.trellis_bottom must each be { x, z }');
  if (perches === null || !perches.every(typed)) throw new TypeError('createRoost: places.perches must be a list of { x, z }');
  if (typeof t !== 'number') throw new TypeError('createRoost: t must be a number');
  if (typeof offers !== 'boolean') throw new TypeError('createRoost: offers must be true or false');
  if (onCall !== undefined && typeof onCall !== 'function') throw new TypeError('createRoost: onCall must be a function, or left out');

  if (perchCount !== PERCH_COUNT) throw new RangeError(`createRoost: perchCount must be ${PERCH_COUNT}`);
  const homeList = home as string[];
  if (homeList.length !== HOME_AT_START.length || homeList.some((h, i) => h !== HOME_AT_START[i])) {
    throw new RangeError(`createRoost: homeAtStart must be ${HOME_AT_START.join(', ')}`);
  }
  const placed = (v: RawXZ): boolean => okCoord(v.x) && okCoord(v.z);
  if (!placed(roost) || !placed(trellis) || !perches.every(placed)) {
    throw new RangeError(`createRoost: every x and z must be a whole number of mm, at most ${POS_LIMIT} either way`);
  }
  if (perches.length !== PERCH_COUNT) throw new RangeError(`createRoost: places.perches must hold ${PERCH_COUNT} spots`);
  if (!okTime(t)) throw new RangeError(`createRoost: t must be a whole number of ms from 0 to ${T_MAX}`);

  const p = (v: RawXZ): XZ => ({ x: (v.x as number) + 0, z: (v.z as number) + 0 });
  return {
    opts: {
      perchCount,
      homeAtStart: [...homeList],
      places: { roost: p(roost), trellis_bottom: p(trellis), perches: perches.map(p) },
      t: t + 0,
      offers,
    },
    onCall: (onCall as ((e: Entry) => void) | undefined) ?? null,
  };
}

// --- making a roost ------------------------------------------------------------------------------------

/** The roosts the build has made in this page, for entry.roost. */
let pageRoosts = 0;

export interface Made {
  roost: Roost;
  S: State;
}

/**
 * numbered: a roost the build made (createRoost), which takes the page's next roost number for its log.
 * runCase and replay make theirs unnumbered (0), so the golden route never moves the page's numbers on.
 */
export function newRoost(options: unknown, numbered: boolean): Made {
  const { opts, onCall } = readOptions(options);
  const roostNo = numbered ? ++pageRoosts : 0;
  const S: State = {
    roostNo,
    places: opts.places,
    offersOn: opts.offers,
    onCall,
    clock: opts.t,
    quiet: false,
    begunAt: null,
    followCount: 0,
    gState: GEARLING_IDS.map((id) => (HOME_AT_START.indexOf(id) >= 0 ? 'perched' : 'lost')),
    gOrder: GEARLING_IDS.map(() => null),
    gPerch: GEARLING_IDS.map((id) => {
      const h = HOME_AT_START.indexOf(id);
      return h >= 0 ? h : null;
    }),
    perchG: PERCH_IDS.map((_, p) => (p < HOME_AT_START.length ? GEARLING_IDS.indexOf(HOME_AT_START[p]) : null)),
    tally: HOME_AT_START.length,
    landing: [],
    found: [],
    level: 0,
    offer: null,
    noOfferUntil: null,
    lastProgressAt: null,
    lastTapAt: null,
    lastOfferTakenAt: null,
    line: null,
    lineQueue: [],
    seq: 0,
    refusedCalls: 0,
    refusals: [],
  };
  const roost: Roost = Object.freeze({
    follow: (...a: unknown[]) => run(S, 'follow', a) as FollowAnswer | Refused,
    goHome: (...a: unknown[]) => run(S, 'goHome', a) as GoHomeAnswer | Refused,
    landed: (...a: unknown[]) => run(S, 'landed', a) as LandedAnswer | Refused,
    snapshot: () => snapshotOf(S),
    reachRoost: (...a: unknown[]) => run(S, 'reachRoost', a) as OkAnswer | Refused,
    advance: (...a: unknown[]) => run(S, 'advance', a) as ReturnType<Roost['advance']>,
    askWay: (...a: unknown[]) => run(S, 'askWay', a) as ReturnType<Roost['askWay']>,
    tapTassel: (...a: unknown[]) => run(S, 'tapTassel', a) as ReturnType<Roost['tapTassel']>,
    helpTarget: (...a: unknown[]) => run(S, 'helpTarget', a) as ReturnType<Roost['helpTarget']>,
    say: (...a: unknown[]) => run(S, 'say', a) as ReturnType<Roost['say']>,
    call: (name: unknown, args: unknown) => callByName(S, name, args),
  });
  if (onCall !== null) {
    const entry: Entry = { roost: roostNo, seq: 0, t: opts.t, call: 'createRoost', args: [clone(opts)], answer: { ok: true } };
    try {
      onCall(entry);
    } catch {
      // The build's logger failing never breaks the roost.
    }
  }
  return { roost, S };
}

function callByName(S: State, name: unknown, args: unknown): Answer | Snapshot {
  let raw: ArrayLike<unknown> = [];
  try {
    if (Array.isArray(args)) raw = args; // anything else counts as no arguments
  } catch {
    raw = []; // a revoked proxy
  }
  if (typeof name !== 'string' || CALL_NAMES.indexOf(name as CallName) < 0) {
    const answer = refuse('bad-argument');
    record(S, typeof name === 'string' ? name : '?', [], answer);
    return answer;
  }
  return run(S, name as CallName, raw);
}

function run(S: State, name: CallName, raw: ArrayLike<unknown>): Answer | Snapshot {
  if (name === 'snapshot') return snapshotOf(S);
  const args = canonArgs(name, raw);
  const quietBefore = S.quiet;
  const answer = handle(S, name, args);
  // The real game's advance: one that was accepted, gave no events and left quiet as it was changes nothing but
  // the clock, so it isn't logged. M1's builds never call advance, so every call they make but snapshot() is
  // logged (roost_core.rules).
  const silent = name === 'advance' && answer.ok && (answer as { events: unknown[] }).events.length === 0 && S.quiet === quietBefore;
  if (!silent) record(S, name, args, answer);
  return answer;
}

function record(S: State, call: string, args: unknown[], answer: Answer): void {
  S.seq += 1;
  if (!answer.ok) {
    S.refusedCalls += 1;
    S.refusals.push({ seq: S.seq, call, refused: answer.refused });
    while (S.refusals.length > REFUSALS_KEPT) S.refusals.shift();
  }
  if (S.onCall !== null) {
    const entry: Entry = { roost: S.roostNo, seq: S.seq, t: S.clock, call, args: clone(args), answer: clone(answer) };
    try {
      S.onCall(entry);
    } catch {
      // as above
    }
  }
}

function handle(S: State, name: CallName, a: unknown[]): Answer {
  switch (name) {
    case 'follow':
      return follow(S, a[0]);
    case 'goHome':
      return goHome(S);
    case 'landed':
      return landed(S, a[0]);
    case 'reachRoost':
      return reachRoost(S);
    case 'advance':
      return advanceCall(S, a[0], a[1]);
    case 'askWay':
      return askWayCall(S, a[0]);
    case 'tapTassel':
      return tapTasselCall(S, a[0]);
    case 'helpTarget':
      return helpTargetCall(S, a[0]);
    case 'say':
      return sayCall(S, a[0], a[1]);
    default:
      return refuse('bad-argument');
  }
}

// --- counting ------------------------------------------------------------------------------------------

function follow(S: State, g: unknown): FollowAnswer | Refused {
  if (typeof g !== 'string') return refuse('bad-argument');
  const i = GEARLING_IDS.indexOf(g);
  if (i < 0) return refuse('unknown-gearling');
  if (S.begunAt === null) return refuse('not-begun');
  if (S.gState[i] !== 'lost') return refuse('not-lost', S.gState[i]);
  S.followCount += 1;
  S.gState[i] = 'following';
  S.gOrder[i] = S.followCount;
  S.lastProgressAt = S.clock;
  return { ok: true, order: S.followCount };
}

function goHome(S: State): GoHomeAnswer | Refused {
  if (S.begunAt === null) return refuse('not-begun');
  const followers: number[] = [];
  for (let i = 0; i < GEARLING_IDS.length; i++) if (S.gState[i] === 'following') followers.push(i);
  if (followers.length === 0) return refuse('no-followers');
  // in follow order (the orders are distinct, so a simple insertion sort is exact and stable)
  for (let a = 1; a < followers.length; a++) {
    const g = followers[a];
    let b = a - 1;
    while (b >= 0 && (S.gOrder[followers[b]] as number) > (S.gOrder[g] as number)) {
      followers[b + 1] = followers[b];
      b -= 1;
    }
    followers[b + 1] = g;
  }
  const home: { gearling: string; perch: string }[] = [];
  for (const g of followers) {
    const p = S.perchG.indexOf(null); // the next free perch in fill order; there is one for every runaway
    S.perchG[p] = g;
    S.gPerch[g] = p;
    S.gState[g] = 'going-home';
    S.landing.push(g);
    home.push({ gearling: GEARLING_IDS[g], perch: PERCH_IDS[p] });
  }
  return { ok: true, home };
}

function landed(S: State, g: unknown): LandedAnswer | Refused {
  if (typeof g !== 'string') return refuse('bad-argument');
  const i = GEARLING_IDS.indexOf(g);
  if (i < 0) return refuse('unknown-gearling');
  if (S.gState[i] !== 'going-home') return refuse('not-going-home', S.gState[i]);
  if (S.landing[0] !== i) return refuse('out-of-order', GEARLING_IDS[S.landing[0]]);
  S.landing.shift();
  S.gState[i] = 'perched';
  S.tally += 1;
  S.lastProgressAt = S.clock;
  const group = GROUP_OF[i];
  let found: RunawayGroup | null = null;
  if (group !== 'home' && membersOf(group).every((m) => S.gState[m] === 'perched')) {
    found = group;
    S.found.push(group);
  }
  const done = isDone(S);
  if (done) S.offer = null; // at done an open offer closes with no event; offers stop and the lasting levels end
  return { ok: true, tally: S.tally, done, found };
}

function reachRoost(S: State): OkAnswer | Refused {
  if (S.begunAt !== null) return refuse('already-begun');
  S.begunAt = S.clock;
  return { ok: true };
}

// --- the snapshot --------------------------------------------------------------------------------------

export function snapshotOf(S: State): Snapshot {
  return {
    core: VERSION,
    spec: SPEC_VERSION,
    t: S.clock,
    perch_count: PERCH_COUNT,
    offers_on: S.offersOn,
    begun: S.begunAt !== null,
    begun_at: S.begunAt,
    done: isDone(S),
    tally: S.tally,
    follow_count: S.followCount,
    gearlings: GEARLING_IDS.map((id, i) => {
      const p = S.gPerch[i];
      return { id, group: GROUP_OF[i], state: S.gState[i], order: S.gOrder[i], perch: p === null ? null : PERCH_IDS[p] };
    }),
    perches: PERCH_IDS.map((id, p) => {
      const g = S.perchG[p];
      return { id, full: g !== null && S.gState[g] === 'perched', gearling: g === null ? null : GEARLING_IDS[g] };
    }),
    landing_queue: S.landing.map((i) => GEARLING_IDS[i]),
    found: [...S.found],
    help: {
      level: S.level,
      lasting: lastingLevels(S),
      offer: S.offer === null ? null : { level: S.offer.level, opened_at: S.offer.openedAt, closes_at: S.offer.closesAt },
      no_offer_until: S.noOfferUntil,
      next_offer_at: nextOfferAt(S),
      last_progress_at: S.lastProgressAt,
      last_tap_at: S.lastTapAt,
      last_offer_taken_at: S.lastOfferTakenAt,
    },
    line: S.line === null ? null : { id: S.line.id, started_at: S.line.startedAt, ends_at: S.line.endsAt, remaining_ms: S.line.remainingMs },
    line_queue: S.lineQueue.map((q) => ({ id: q.id, length_ms: q.lengthMs })),
    quiet: S.quiet,
    next_at: nextAt(S),
    refused_calls: S.refusedCalls,
    refusals: S.refusals.map((r) => ({ seq: r.seq, call: r.call, refused: r.refused })),
  };
}
