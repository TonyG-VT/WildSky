// Rafi's roost: the demo's first math lesson, as plain code the engine can't reach.
//
// What it is (DP7, RL): the child counts Rafi's three at dawn and tells him how many; finds the seven runaways
// (the roof pair, the barrel Gearling, the long-grass four) in any order; counts each homecoming up onto the
// perches from the number on Rafi's board (a number sends a Gearling to the perch with that number, so a count
// from one bumps, a double leaves a gap, past ten there is no perch); meets the cover over the top row at five;
// counts all ten to ring the bell of ten; after the windmill's jolt tells how many will be home on the roost's
// brass bell bar (the check, whose first answer is the lesson's evidence); brings the last two home; and Rafi
// thanks the child for what they really did.
//
// How it works (made from kit/roost-core 1.0.0's way, extended): no clock of its own, no randomness but the
// seeded line order, whole numbers only. The game calls advance(t) with its game clock, and every child action
// as a call at that clock; each call answers what happened as events for the 3D side, and snapshot() says what
// should be on screen now. Every timer (hops, lines, Tassel's help clock, the story beats) runs on the times the
// game passes in, so a test plays an hour of lesson in milliseconds and every time is exact.
//
// Calls never throw (createRoostLesson does, only for wrong options): a call that doesn't fit the moment answers
// { ok: false, refused } and changes nothing.

import {
  BOTTOM_ROW,
  CODES,
  GEARLINGS,
  GROUPS,
  GROUP_ORDER,
  HELP_TIMES,
  HOME_AT_START,
  LASTING_FROM,
  LEVEL,
  LINE_KINDS,
  LONG_PAUSE_MS,
  PERCH_COUNT,
  SAVE_FORMAT,
  SAVE_VERSION,
  STEPS,
  TIMES,
  TOP_ROW,
  VERSION,
} from './data.ts';
import type { Code, GearlingId, Group, LineKindId, Skill, Stage, Step } from './data.ts';
import { createPicker, standInBank } from './lines.ts';
import type { LineBank, Picker } from './lines.ts';
import { countCode, homeCount, hopOutcome, pastFive, releasePlan, tenVerdict, toldCodes } from './rules.ts';
import type { HopOutcome, ReleasePlan, Start, ToldResult } from './rules.ts';
import type {
  Answer,
  Attempt,
  Context,
  Facts,
  Json,
  LessonEvent,
  LessonOptions,
  Phase,
  Places,
  RoostRecord,
  Snapshot,
  Speaker,
  ToldWhich,
  Touchable,
  TurnFact,
  Where,
  WhereNow,
  XZ,
} from './types.ts';

// ---------------------------------------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------------------------------------

interface G {
  id: GearlingId;
  group: Group | 'home';
  where: Where;
  perch: number | null;
  /** the number given in the current count, while it waits to hop or hops */
  number: number | null;
  glint: boolean;
  tick: boolean;
}

interface Count {
  id: number;
  start: Start;
  next: number;
  perchedTaps: number[];
  firstNewcomer: number | null;
  home: number;
  covered: boolean;
  /** the Gearlings tapped in this count, in order (for its replay) */
  taps: GearlingId[];
}

interface Turn {
  attempt: number;
  mode: 'with-help' | 'alone';
  home0: number;
  waiting0: number;
  covered0: boolean;
  opened: boolean;
  firstCount: number | null;
  first: 'all-landed' | HopOutcome | null;
  firstCode: Code | null;
  codes: Code[];
  missed: boolean;
  helpAtFix: number;
}

interface Ten {
  attempt: number;
  counted: Partial<Record<GearlingId, number>>;
  last: number;
  taps: GearlingId[];
  tries: number;
  lastTapAt: number;
  wiggled: boolean;
  quietUntil: number;
  first: 'bell' | 'skip' | 'double' | null;
  lastMiss: 'skip' | 'double' | null;
}

export interface ToldTry {
  n: number;
  result: ToldResult;
  codes: Code[];
  help: number;
}

interface Told {
  which: ToldWhich;
  attempt: number;
  home: number;
  fence: number;
  open: boolean;
  cuesOff: boolean;
  /** the check's first try: no help, nothing rings until the child answers */
  noHelp: boolean;
  said: number | null;
  set: number | null;
  tries: ToldTry[];
  /** the steps rung: the one newcomer this tell is about (Tassel sits on it) */
  sub: GearlingId | null;
  /** together: the child's own counting taps, the Skywright saying each number */
  together: { next: number | null; counted: GearlingId[] } | null;
  openedAt: number;
  knotDone: boolean;
  /** the roost settled it (the release landed everyone): Rafi's reaction may still be playing, but it is over */
  settled: boolean;
}

/**
 * Something on screen moving toward an end that is already decided (the gust, the jolt, a told
 * count's consequence). While it plays, every save holds its end, so a reopen finds the end, never the middle
 * (the contract's atomic rule; RL 11: "Closing mid-jolt reopens at its end").
 */
interface Txn {
  name: string;
  /** where each Gearling it moves ends up: a perch number, the line or the fence */
  moves: { id: GearlingId; to: number | 'line' | 'fence' }[];
  /** these lead the line at the end, in this order */
  lineFront?: GearlingId[];
  cover?: { down: boolean; chalk5: boolean; everDown: boolean };
}

interface Release {
  which: ToldWhich;
  n: number;
  /** The one Gearling Tassel sent. Null when this answer calls the whole line. */
  sub: GearlingId | null;
  /** Pairing threads that were visible when one-at-a-time help made this pull. */
  scaffold: 'covered' | 'visible' | null;
  plan: ReleasePlan;
  i: number;
  nextAt: number | null;
  /** the waiting Gearlings the rings call, in order */
  callable: GearlingId[];
  called: GearlingId[];
  lastChimeAt: number;
}

interface Hop {
  g: GearlingId;
  n: number;
  countId: number | null;
  by: 'child' | 'rafi' | 'bar';
  outcome: HopOutcome;
  perch: number | null;
  below: number | null;
  other: GearlingId | null;
  muffled: boolean;
  setOffAt: number;
  arriveAt: number;
  doneAt: number;
  arrived: boolean;
}

interface QueuedLine {
  tok: number;
  speaker: Speaker;
  kind: LineKindId;
  n: number | null;
  line: string;
  ms: number;
  earliestAt: number;
  attempt: number | null;
  prompted: boolean;
  seq: number;
  facts?: unknown;
  /** a paused Tassel line waiting to go on with what was left of it */
  resumed?: boolean;
}

interface PlayingLine extends QueuedLine {
  startedAt: number;
  endsAt: number | null;
  remaining: number | null;
}

interface Wait {
  at?: number;
  line?: number;
  gap?: number;
  hops?: boolean;
}

type BeatName =
  | 'reach'
  | 'dawn-how-many'
  | 'dawn-replay'
  | 'dawn-chalk'
  | 'ask'
  | 'lineup'
  | 'rafi-shows'
  | 'gust'
  | 'turn-open'
  | 'reveal'
  | 'bell'
  | 'ten-replay'
  | 'jolt'
  | 'told-result'
  | 'hop-back-down'
  | 'last-two-call'
  | 'last-two-bell'
  | 'thanks'
  | 'welcome-back'
  | 'resume-told';

interface Beat {
  name: BeatName;
  step: number;
  wait: Wait;
  data: Record<string, unknown>;
}

interface HelpAttempt {
  idx: number;
  context: Context;
  skill: Skill | null;
  beganAt: number;
  noHelp: boolean;
  misses: number;
  missAt: number | null;
  lastProgressAt: number | null;
  lastActionAt: number;
  knotAt: number | null;
}

interface Help {
  a: HelpAttempt | null;
  level: number;
  offer: { level: number; openedAt: number; closesAt: number } | null;
  offerHeld: boolean;
  noOfferUntil: number | null;
  lastTapAt: number | null;
  lastOfferTakenAt: number | null;
  lastUnpromptedAt: number | null;
  lastSuccessLevel: Record<Skill, number>;
  target: string | null;
  scaffold: string[];
}

interface Flags {
  reached: boolean;
  dawnDone: boolean;
  asked: boolean;
  rafiShown: boolean;
  firstTurnDone: boolean;
  gustDone: boolean;
  tenBell: boolean;
  jolted: boolean;
  checkSettled: boolean;
  lastTwoHome: boolean;
  lastTwoBell: boolean;
  thanked: boolean;
}

interface WorkedExample {
  from: number;
  ids: GearlingId[];
  landed: number;
}

interface State {
  clock: number;
  seed: string;
  sound: boolean;
  phase: Phase;
  g: Record<GearlingId, G>;
  perch: (GearlingId | null)[];
  boardShown: boolean;
  boardGlow: boolean;
  cover: { down: boolean; chalk5: boolean; everDown: boolean };
  lineOrder: GearlingId[];
  following: GearlingId[];
  fence: GearlingId[];
  found: Group[];
  flags: Flags;
  example: WorkedExample | null;
  count: Count | null;
  countSeq: number;
  turn: Turn | null;
  ten: Ten | null;
  told: Told | null;
  release: Release | null;
  hops: { active: Hop | null; queue: { g: GearlingId; n: number; countId: number | null; by: 'child' | 'rafi' | 'bar' }[]; lastDoneAt: number };
  litThisCount: number[];
  platesAllLit: boolean;
  greyPlates: { perch: number; until: number }[];
  speech: { playing: PlayingLine | null; queue: QueuedLine[]; lastEnd: { at: number; speaker: Speaker } | null; tok: number; seq: number; endedAt: Record<number, number> };
  engineQuiet: string[];
  away: boolean;
  beat: Beat | null;
  timers: { at: number; seq: number; k: 'wiggle' | 'grey-off' | 'wake'; data: Record<string, unknown> }[];
  timerSeq: number;
  help: Help;
  attempts: Attempt[];
  facts: Facts;
  turnFacts: TurnFact[];
  dawnFacts: { counted: number; last: number; told: number | null; rafiCounted: boolean; walkedAway: boolean; recounted: number };
  /** the dawn count's taps in order, for its replay (never saved: a dawn count in progress starts fresh) */
  dawnTaps: GearlingId[];
  txn: Txn | null;
  lastRafiReactAt: number | null;
  seenCounts: string[];
  session: number;
  day: number;
  visible: string;
  ended: boolean;
}

const QUIET_PHASES: ReadonlySet<Phase> = new Set<Phase>(['gust', 'jolt', 'bell', 'reveal', 'lineup', 'rafi-shows', 'last-two-call', 'thanks', 'dawn-after', 'ask', 'done']);
const HELP_PHASES: ReadonlySet<Phase> = new Set<Phase>(['finding', 'turn', 'ten', 'check', 'last-two', 'dawn-tell']);

const isGearling = (id: string): id is GearlingId => (GEARLINGS as readonly string[]).includes(id);
const groupOf = (id: GearlingId): Group | 'home' => {
  for (const g of GROUP_ORDER) if ((GROUPS[g] as readonly string[]).includes(id)) return g;
  return 'home';
};
const maxN = (a: number, b: number): number => (a > b ? a : b);

/**
 * The game clock as the lesson keeps it: whole ms. The shell's clock gives fractions (an ordinary 60 Hz frame is
 * 16.667 ms), so a finite time of 0 or more is taken down to its whole ms here (Codex's review: passing the shell's
 * clock straight in was refused on every frame); anything else is not a time.
 */
function clockMs(t: unknown): number | null {
  if (typeof t !== 'number' || !Number.isFinite(t) || t < 0) return null;
  const ms = Math.floor(t);
  return Number.isSafeInteger(ms) ? ms : null;
}

function checkOptions(o: unknown): asserts o is LessonOptions {
  if (o === null || typeof o !== 'object') throw new TypeError('createRoostLesson needs an options object');
  const x = o as Record<string, unknown>;
  if (x['t'] !== undefined && clockMs(x['t']) === null) throw new RangeError('t must be the game clock in ms, 0 or more');
  if (x['seed'] !== undefined && typeof x['seed'] !== 'string') throw new TypeError('seed must be text');
  if (x['sound'] !== undefined && typeof x['sound'] !== 'boolean') throw new TypeError('sound must be true or false');
  if (x['onEvent'] !== undefined && typeof x['onEvent'] !== 'function') throw new TypeError('onEvent must be a function');
}

// ---------------------------------------------------------------------------------------------------------
// The lesson
// ---------------------------------------------------------------------------------------------------------

export interface RoostLesson {
  advance(t: number): Answer & { next_at?: number | null };
  touchables(): Touchable[];
  touch(id: string, where?: WhereNow): Answer;
  reachRoost(): Answer;
  follow(id: string): Answer;
  arrive(): Answer;
  walkAway(): Answer;
  walkBack(): Answer;
  setQuiet(reason: string, on: boolean): Answer;
  setSound(on: boolean): Answer;
  progress(): Answer;
  askWay(where?: WhereNow): Answer;
  snapshot(): Snapshot;
  save(): RoostSave;
  record(): RoostRecord;
}

/** Where a Gearling is in a save. Followers are saved where they were found ('lost'); one mid-hop is saved in the line. */
export type SavedWhere = 'perch' | 'lost' | 'line' | 'apart' | 'beside' | 'fence';
export type SavedToldWhich = 'check' | 'last-two';

/**
 * The lesson's save section (sections.roost). A checkpoint holds the world, the teaching cues still due,
 * and the matching record. Some transitions (Txn) explicitly save their end state.
 */
export interface RoostSave {
  format: string;
  v: number;
  lesson: string;
  perches: (GearlingId | null)[];
  where: Record<GearlingId, SavedWhere>;
  /** the line, then the ones waiting apart (the next turn) and beside (found before the ask), each in the order they came */
  lineOrder: GearlingId[];
  boardShown: boolean;
  cover: { down: boolean; chalk5: boolean; everDown: boolean };
  found: Group[];
  flags: Flags;
  example: WorkedExample | null;
  /** the told count that is open (the check or the last two), with every try so far */
  told: { which: SavedToldWhich; tries: ToldTry[] } | null;
  /** a told count's rings that were playing: a reopen plays them once, from this save, recording nothing twice */
  release: { which: SavedToldWhich; n: number; sub: GearlingId | null; scaffold: Release['scaffold'] } | null;
  attempts: Attempt[];
  facts: Facts;
  turnFacts: TurnFact[];
  dawn: State['dawnFacts'];
  seenCounts: string[];
  helpMemory: Record<Skill, number>;
  lines: Record<string, string>;
}

/** Signals the shell hookup to archive this section and restart the roost. */
export class SaveError extends Error {
  override name = 'SaveError';
}

export function createRoostLesson(options: LessonOptions = {}): RoostLesson {
  checkOptions(options);
  const bank: LineBank = options.lines ?? standInBank();
  const places: Places | null = options.places ?? null;
  const onEvent = options.onEvent ?? null;
  const t0 = clockMs(options.t ?? 0) ?? 0;
  const seed = options.seed ?? 'roost';
  const S = freshState(t0, seed, options.sound ?? true, options.session ?? 1, options.day ?? 1);
  let picker: Picker = createPicker(bank, seed);
  let out: LessonEvent[] = [];
  let guard = 0;

  // --- events ---------------------------------------------------------------------------------------------

  function publish(e: LessonEvent): void {
    out.push(e);
    if (onEvent) onEvent(e);
  }

  function emit(type: Exclude<LessonEvent['type'], 'save'>, fields: Record<string, unknown> = {}): void {
    publish({ at: S.clock, type, ...fields });
  }

  function answer(extra: Record<string, unknown> = {}): Answer {
    const events = out;
    out = [];
    return { ok: true, events, ...extra };
  }

  function refuse(reason: string): Answer {
    const events = out;
    out = [];
    return { ok: false, refused: reason, events };
  }

  // --- small reads ----------------------------------------------------------------------------------------

  const full = (): boolean[] => {
    const f: boolean[] = [false];
    for (let p = 1; p <= PERCH_COUNT; p++) f.push(S.perch[p] !== null);
    return f;
  };
  const home = (): number => homeCount(full());
  const lineNow = (): GearlingId[] => S.lineOrder.filter((id) => S.g[id].where === 'line');
  // the ones waiting apart (the next turn) and beside (found before the ask) keep the order they came in
  const apartNow = (): GearlingId[] => S.lineOrder.filter((id) => S.g[id].where === 'apart');
  const besideNow = (): GearlingId[] => S.lineOrder.filter((id) => S.g[id].where === 'beside');
  const inOrder = (id: GearlingId): void => {
    if (!S.lineOrder.includes(id)) S.lineOrder.push(id);
  };
  const lostNow = (): GearlingId[] => GEARLINGS.filter((id) => S.g[id].where === 'lost');
  const hopsBusy = (): boolean => S.hops.active !== null || S.hops.queue.length > 0;
  const countedEleven = (): boolean => S.count !== null && S.count.next > PERCH_COUNT + 1;
  const countHopsBusy = (id: number): boolean => S.hops.active?.countId === id || S.hops.queue.some(q => q.countId === id);
  const pending = (id: GearlingId): boolean => S.g[id].where === 'hop';
  const visibleUnderCover = (perch: number): boolean => !(S.cover.down && perch <= 5);
  const rafiQueued = (): boolean => S.speech.queue.some((l) => l.speaker === 'rafi');

  function quiet(): boolean {
    if (S.engineQuiet.length > 0) return true;
    if (S.speech.playing && S.speech.playing.speaker === 'rafi') return true;
    if (rafiQueued()) return true;
    if (hopsBusy() || S.release !== null) return true;
    if (S.ten && S.clock < S.ten.quietUntil) return true;
    if (QUIET_PHASES.has(S.phase)) return true;
    return false;
  }

  // --- speech ---------------------------------------------------------------------------------------------

  function say(kind: LineKindId, n: number | null = null, opts: { delay?: number; attempt?: number | null; prompted?: boolean; facts?: unknown } = {}): number {
    const v = picker.pick(kind, n);
    const tok = ++S.speech.tok;
    const q: QueuedLine = {
      tok,
      speaker: LINE_KINDS[kind].speaker,
      kind,
      n,
      line: v.id,
      ms: v.ms,
      earliestAt: S.clock + (opts.delay ?? 0),
      attempt: opts.attempt ?? null,
      prompted: opts.prompted ?? true,
      seq: ++S.speech.seq,
    };
    if (opts.facts !== undefined) q.facts = opts.facts;
    S.speech.queue.push(q);
    return tok;
  }

  function gapBefore(l: QueuedLine): number {
    const last = S.speech.lastEnd;
    if (!last) return 0;
    if (l.kind === 'sky.count' || l.kind === 'sky.think' || l.kind === 'sky.tell') return last.at + TIMES.countWordGapMs;
    return last.at + (last.speaker === l.speaker ? TIMES.sameSpeakerGapMs : TIMES.speakerGapMs);
  }

  function heldTassel(l: QueuedLine): boolean {
    return l.speaker === 'tassel' && quiet();
  }

  /** The line that would start next and when, or null. */
  function nextLine(): { l: QueuedLine; at: number } | null {
    if (S.speech.playing) return null;
    let best: { l: QueuedLine; at: number } | null = null;
    for (const l of S.speech.queue) {
      if (heldTassel(l)) continue;
      const at = maxN(maxN(l.earliestAt, gapBefore(l)), S.clock);
      if (!best || at < best.at || (at === best.at && l.seq < best.l.seq)) best = { l, at };
    }
    return best;
  }

  function startLine(l: QueuedLine): void {
    S.speech.queue = S.speech.queue.filter((x) => x.tok !== l.tok);
    // A Tassel help line for a problem that has ended no longer fits: drop it.
    if (l.speaker === 'tassel' && l.attempt !== null && (!S.help.a || S.help.a.idx !== l.attempt)) {
      S.speech.endedAt[l.tok] = S.clock;
      emit('say-drop', { kind: l.kind, line: l.line });
      return;
    }
    if (l.speaker === 'tassel' && !l.prompted && !l.resumed) S.help.lastUnpromptedAt = S.clock;
    S.speech.playing = { ...l, startedAt: S.clock, endsAt: S.clock + l.ms, remaining: null };
    if (l.resumed) {
      emit('say-resume', { speaker: l.speaker, kind: l.kind, line: l.line, ends_at: S.clock + l.ms });
      return;
    }
    const fields: Record<string, unknown> = { speaker: l.speaker, kind: l.kind, n: l.n, line: l.line, ends_at: S.clock + l.ms };
    if (l.facts !== undefined) fields['facts'] = l.facts;
    emit('say', fields);
    if (S.phase === 'dawn-after') {
      if (l.kind === 'rafi.count' && l.n !== null) {
        S.dawnFacts.recounted = l.n;
        saveNow('dawn-recount');
      } else if (l.kind === 'rafi.dawn.chalk' || l.kind === 'rafi.thats-how-many') {
        S.boardShown = true;
        S.flags.dawnDone = true;
        saveNow('dawn-told');
      }
    }
  }

  function endLine(): void {
    const p = S.speech.playing;
    if (!p) return;
    S.speech.endedAt[p.tok] = S.clock;
    S.speech.lastEnd = { at: S.clock, speaker: p.speaker };
    S.speech.playing = null;
  }

  function lineEnded(tok: number): number | null {
    const v = S.speech.endedAt[tok];
    return v === undefined ? null : v;
  }

  // --- the help clock (CORE guide.ts, extended to the lesson's problems) ---------------------------------------

  function beginAttempt(context: Context, skill: Skill | null, a: Omit<Attempt, 'id' | 'skill' | 'mission' | 'seed' | 'credit' | 'suspected' | 'strategy_seen' | 'strategy_tapped' | 'day' | 'session' | 'outcome' | 'highest_help' | 'help_steps' | 'codes' | 'long_pause' | 'tries' | 'sound_off'> & { id: string; noHelp?: boolean }): number {
    endHelp();
    const attempt: Attempt = {
      id: a.id,
      skill,
      mission: 'roost',
      template: a.template,
      seed: null,
      numbers: a.numbers,
      representation: a.representation,
      cues: a.cues,
      plan: a.plan,
      first_plan: a.first_plan,
      first_result: a.first_result,
      outcome: 'open',
      credit: null,
      highest_help: 0,
      help_steps: [],
      codes: [],
      suspected: null,
      strategy_seen: null,
      strategy_tapped: null,
      long_pause: false,
      tries: 0,
      sound_off: !S.sound,
      day: S.day,
      session: S.session,
    };
    S.attempts.push(attempt);
    const idx = S.attempts.length - 1;
    S.help.a = { idx, context, skill, beganAt: S.clock, noHelp: a.noHelp ?? false, misses: 0, missAt: null, lastProgressAt: null, lastActionAt: S.clock, knotAt: null };
    S.help.level = 0;
    S.help.offer = null;
    S.help.offerHeld = false;
    S.help.noOfferUntil = null;
    S.help.lastOfferTakenAt = null;
    emit('attempt', { id: attempt.id, state: 'begin', context });
    return idx;
  }

  function endHelp(): void {
    if (S.help.offer) {
      emit('tassel', { do: 'offer-close', level: S.help.offer.level, why: 'problem-ended' });
      S.help.offer = null;
    }
    if (S.help.a && (S.help.level >= LASTING_FROM || S.help.target !== null || S.help.scaffold.length > 0)) emit('help-end', { attempt: S.attempts[S.help.a.idx]?.id ?? null });
    S.help.target = null;
    S.help.scaffold = [];
    S.help.offerHeld = false;
    S.help.a = null;
    S.help.level = 0;
  }

  function finishAttempt(outcome: 'done' | 'left'): void {
    const a = S.help.a;
    if (!a) return;
    const rec = S.attempts[a.idx];
    if (rec) {
      rec.outcome = outcome;
      if (outcome === 'done' && a.skill) S.help.lastSuccessLevel[a.skill] = rec.highest_help;
      emit('attempt', { id: rec.id, state: 'end', outcome });
    }
    endHelp();
  }

  function noteAction(isProgress: boolean): void {
    const a = S.help.a;
    if (!a) return;
    const rec = S.attempts[a.idx];
    if (rec && S.clock - a.lastActionAt > LONG_PAUSE_MS) rec.long_pause = true;
    a.lastActionAt = S.clock;
    if (isProgress) {
      a.lastProgressAt = S.clock;
      a.knotAt = null;
    }
  }

  function noteMiss(): void {
    const a = S.help.a;
    if (!a) return;
    a.misses += 1;
    if (a.misses >= HELP_TIMES.stuckMisses && a.missAt === null) a.missAt = S.clock;
  }

  function noteHit(): void {
    const a = S.help.a;
    if (!a) return;
    a.misses = 0;
    a.missAt = null;
  }

  function helpAllowed(): boolean {
    const a = S.help.a;
    if (!a || a.noHelp) return false;
    if (!HELP_PHASES.has(S.phase)) return false;
    if (S.away && a.context !== 'finding') return false;
    return true;
  }

  function floorLevel(): number {
    const a = S.help.a;
    const last = a && a.skill ? S.help.lastSuccessLevel[a.skill] : 0;
    return maxN(LEVEL.attention, last - 1);
  }

  function climbLevel(): number {
    return maxN(floorLevel(), S.help.level + 1);
  }

  function nextOfferAt(): number | null {
    const a = S.help.a;
    if (!helpAllowed() || !a || S.help.offer || S.help.level >= LEVEL.together) return null;
    let at = a.beganAt + HELP_TIMES.firstCueMs;
    const stuck = a.missAt !== null ? a.missAt : maxN(a.beganAt, a.lastProgressAt ?? a.beganAt) + HELP_TIMES.stuckMs;
    at = maxN(at, stuck);
    if (S.help.noOfferUntil !== null) at = maxN(at, S.help.noOfferUntil);
    if (S.help.lastOfferTakenAt !== null) at = maxN(at, S.help.lastOfferTakenAt);
    return at;
  }

  function openOffer(): void {
    const level = climbLevel();
    S.help.offer = { level, openedAt: S.clock, closesAt: S.clock + HELP_TIMES.offerOpenMs };
    S.help.offerHeld = false;
    emit('tassel', { do: 'offer', level, closes_at: S.clock + HELP_TIMES.offerOpenMs });
  }

  function knotDue(): number | null {
    const a = S.help.a;
    if (!a || S.phase === 'finding' || QUIET_PHASES.has(S.phase) || S.away) return null;
    if (a.knotAt !== null) return null;
    if (S.told && S.told.open && !S.told.knotDone) return S.told.openedAt + HELP_TIMES.knotMs;
    if (S.turn && !S.turn.opened && lineNow().length > 0) return maxN(a.beganAt, a.lastProgressAt ?? a.beganAt) + HELP_TIMES.knotMs;
    return null;
  }

  // --- what each help step does, by problem (RL 9; C missions.roost.help for finding) -------------------------

  function strategyLine(): LineKindId {
    const a = S.help.a;
    if (!a) return 'tassel.strategy.still-out';
    if (a.context === 'finding') return 'tassel.strategy.still-out';
    if (a.context === 'ten') return S.ten && S.ten.lastMiss === 'double' ? 'tassel.strategy.two-numbers' : 'tassel.strategy.everyone-turn';
    if (a.context === 'turn') {
      const code = S.turn?.codes[S.turn.codes.length - 1] ?? null;
      switch (code) {
        case 'forgot-the-start':
          return 'tassel.strategy.home-already';
        case 'left-out-the-hidden':
          return 'tassel.strategy.under-cover';
        case 'left-out-the-ones-in-view':
          return 'tassel.strategy.in-view';
        case 'double-counted':
          return 'tassel.strategy.two-numbers';
        case 'missed-one':
          return 'tassel.strategy.everyone-turn';
        default:
          return 'tassel.strategy.where-start';
      }
    }
    // told counts: chosen by what the world showed on the last try (RL 8.3)
    const last = S.told?.tries[S.told.tries.length - 1] ?? null;
    if (!last) return S.cover.down ? 'tassel.strategy.how-many-under' : 'tassel.strategy.first-new';
    if (last.result === 'too-few') return 'tassel.strategy.everyone-turn';
    if (last.result === 'nothing') return S.cover.down ? 'tassel.strategy.how-many-under' : 'tassel.strategy.home-already';
    return 'tassel.strategy.two-numbers';
  }

  function nearestEmptyPerch(where: WhereNow | undefined): number {
    const f = full();
    let best = 0;
    let bestD = 0;
    for (let p = 1; p <= PERCH_COUNT; p++) {
      if (f[p]) continue;
      if (!where || !places || !places.perches[p - 1]) return p; // no positions: the first glowing perch in fill order
      const at = places.perches[p - 1] as XZ;
      const d = dist2(where.player, at);
      if (best === 0 || d < bestD) {
        best = p;
        bestD = d;
      }
    }
    return best === 0 ? 1 : best;
  }

  /**
   * Where Tassel shows a count starts: Rafi's board, whose number is always everyone home. The cover's 5 is a
   * right start only while exactly five are home under it; with any on the bottom row, starting from the 5 and
   * going straight to the newcomers would leave those out (the help-taker bot found Tassel leading a child into
   * that bump at perch 6 when this returned the 5 whenever the cover was down).
   */
  function startTarget(): string {
    return S.cover.down && home() === 5 ? 'cover.5' : 'board';
  }

  /** The target of the lasting steps (5 steps, 6 together) as the problem moves on. */
  function lastingTarget(where?: WhereNow): string | null {
    const a = S.help.a;
    if (!a || S.help.level < LEVEL.steps) return null;
    if (a.context === 'finding') {
      if (S.help.level === LEVEL.together) return togetherRunaway(where);
      return wayGoal(where).point;
    }
    if (a.context === 'turn') {
      if (!S.count) return startTarget();
      const next = lineNow().find((id) => !pending(id));
      return next ?? null;
    }
    if (a.context === 'ten') {
      const ten = S.ten;
      if (!ten) return null;
      for (let p = 1; p <= PERCH_COUNT; p++) {
        const g = S.perch[p];
        if (g && ten.counted[g] === undefined) return S.help.level === LEVEL.steps ? (p <= 5 ? 'row.top' : 'row.bottom') : g;
      }
      return null;
    }
    // told counts
    const told = S.told;
    if (!told) return null;
    if (S.help.level === LEVEL.steps) return told.sub !== null && lineNow().includes(told.sub) ? told.sub : (lineNow()[0] ?? null);
    if (told.together) {
      if (told.together.next === null) return startTarget();
      const next = lineNow().find((id) => !told.together?.counted.includes(id));
      return next ?? 'bar';
    }
    return startTarget();
  }

  function toldScaffold(covered: boolean): string[] {
    return covered ? ['key-outlines:through-cover', 'cover-5-glow', 'pairing-threads'] : ['pairing-threads'];
  }

  function scaffoldFor(): string[] {
    const a = S.help.a;
    if (!a) return [];
    switch (a.context) {
      case 'finding':
        return ['key-outlines:empty-perches'];
      case 'turn':
        return S.cover.down ? ['board-glow', 'plates:full', 'key-outlines:through-cover', 'cover-5-glow'] : ['board-glow', 'plates:full'];
      case 'ten':
        return ['row-frame:top', 'row-frame:bottom'];
      case 'told':
        return toldScaffold(S.cover.down);
      default:
        return [];
    }
  }

  function give(level: number, where?: WhereNow): void {
    const a = S.help.a;
    if (!a) return;
    S.help.level = level;
    const step = STEPS[level - 1] as Step;
    const rec = S.attempts[a.idx];
    if (rec) {
      rec.highest_help = maxN(rec.highest_help, level);
      if (!rec.help_steps.includes(step)) rec.help_steps.push(step);
    }
    bumpHelpFact(a.context, step);
    const fields: Record<string, unknown> = { attempt: rec?.id ?? null, context: a.context, level, step };
    if (level === LEVEL.attention) {
      let target: string;
      if (a.context === 'finding') target = `perch.${nearestEmptyPerch(where)}`;
      else if (a.context === 'ten') {
        const unlit = S.ten ? GEARLINGS.find((id) => S.g[id].where === 'perch' && S.ten?.counted[id] === undefined) : undefined;
        target = unlit ?? 'row.top';
      } else target = startTarget();
      fields['target'] = target;
      fields['line'] = 'tassel.attention';
      emit('help', fields);
      say('tassel.attention', null, { attempt: a.idx });
      return;
    }
    if (level === LEVEL.strategy) {
      const line = strategyLine();
      fields['line'] = line;
      emit('help', fields);
      say(line, null, { attempt: a.idx });
      return;
    }
    if (level === LEVEL.scaffold) {
      S.help.scaffold = scaffoldFor();
      fields['scaffold'] = S.help.scaffold;
      emit('help', fields);
      emit('scaffold', { on: true, what: S.help.scaffold });
      return;
    }
    if (level === LEVEL.steps && a.context === 'told' && S.told && !S.told.sub) {
      S.told.sub = lineNow()[0] ?? null;
    }
    if (level === LEVEL.together && a.context === 'told' && S.told) {
      S.told.sub = null;
      S.told.together = { next: null, counted: [] };
    }
    const target = lastingTarget(where);
    S.help.target = target;
    fields['target'] = target;
    let line: LineKindId;
    if (level === LEVEL.steps) {
      line = a.context === 'ten' ? 'tassel.steps.top-row' : a.context === 'told' ? 'tassel.steps.one-new' : 'tassel.steps.start-here';
      if (a.context === 'finding') line = 'tassel.steps.next-group';
    } else line = 'tassel.together';
    fields['line'] = line;
    emit('help', fields);
    say(line, null, { attempt: a.idx });
  }

  /** Lasting help follows the problem as it moves: the new target, and now and then a wordless hover or a line. */
  function refreshTarget(where?: WhereNow): void {
    const a = S.help.a;
    if (!a || S.help.level < LEVEL.steps) return;
    const t = lastingTarget(where);
    if (t === S.help.target) return;
    S.help.target = t;
    emit('help-target', { level: S.help.level, target: t });
    // "now this one": at most one line every 30 s that the child didn't just ask for (C unprompted_line_gap_s)
    if (t !== null && S.help.level === LEVEL.steps && (S.help.lastUnpromptedAt === null || S.clock - S.help.lastUnpromptedAt >= HELP_TIMES.unpromptedLineGapMs)) {
      let line: LineKindId | null = null;
      if (a.context === 'turn' && isGearling(t)) line = 'tassel.steps.now-this-one';
      if (a.context === 'ten' && t === 'row.bottom') line = 'tassel.steps.bottom-row';
      if (line) {
        say(line, null, { attempt: a.idx, prompted: false });
        S.help.lastUnpromptedAt = S.clock;
      }
    }
  }

  function tapTassel(where?: WhereNow): Answer {
    if (!S.flags.reached) {
      const way = wayGoal(where);
      emit('tassel', { do: 'point-way', goal: way.goal, point: way.point });
      return answer({ way });
    }
    if (!helpAllowed()) {
      emit('tassel', { do: 'knot', why: 'no-help-now' });
      noteAction(false);
      return answer({ level: S.help.level, climbed: false, merged: false, took_offer: false });
    }
    if (S.help.lastTapAt !== null && S.clock - S.help.lastTapAt < HELP_TIMES.tapGapMs) {
      return answer({ level: S.help.level, climbed: false, merged: true, took_offer: false });
    }
    S.help.lastTapAt = S.clock;
    noteAction(false);
    if (S.help.level >= LEVEL.together) {
      emit('tassel', { do: 'point', target: S.help.target });
      return answer({ level: S.help.level, climbed: false, merged: false, took_offer: false });
    }
    const level = climbLevel();
    let took = false;
    if (S.help.offer && S.help.offer.level === level) {
      took = true;
      S.help.offer = null;
      S.help.lastOfferTakenAt = S.clock;
      emit('tassel', { do: 'offer-taken', level });
    } else if (S.help.offer) {
      emit('tassel', { do: 'offer-close', level: S.help.offer.level, why: 'asked' });
      S.help.offer = null;
    }
    give(level, where);
    return answer({ level, climbed: true, merged: false, took_offer: took });
  }

  // --- the way (CORE askWay, for the roost's runaways) -------------------------------------------------------

  function dist2(a: XZ, b: XZ): number {
    const dx = a.x - b.x;
    const dz = a.z - b.z;
    return dx * dx + dz * dz;
  }

  const followersNow = (): boolean => GEARLINGS.some((id) => S.g[id].where === 'following');

  function wayGoal(where?: WhereNow): { goal: Group | 'roost'; point: string } {
    // with followers in tow, the way is home to the roost (RL 9: "With followers in tow, it points home to the roost")
    if (followersNow()) return { goal: 'roost', point: 'anchor.roost' };
    const candidates: { goal: Group; point: string; at: XZ | null }[] = [];
    for (const grp of GROUP_ORDER) {
      const lost = (GROUPS[grp] as readonly GearlingId[]).filter((id) => S.g[id].where === 'lost');
      if (lost.length === 0) continue;
      if (grp === 'roof' && (!where || where.player.on === 'ground')) {
        candidates.push({ goal: grp, point: 'anchor.trellis_bottom', at: places ? places.trellis_bottom : null });
        continue;
      }
      let best: GearlingId = lost[0] as GearlingId;
      let bestD = -1;
      for (const id of lost) {
        const at = where?.lost[id];
        if (!where || !at) continue;
        const d = dist2(where.player, at);
        if (bestD < 0 || d < bestD) {
          best = id;
          bestD = d;
        }
      }
      candidates.push({ goal: grp, point: best, at: where?.lost[best] ?? null });
    }
    if (candidates.length === 0) return { goal: 'roost', point: 'anchor.roost' };
    if (!where) return { goal: (candidates[0] as { goal: Group }).goal, point: (candidates[0] as { point: string }).point };
    let pick = candidates[0] as (typeof candidates)[number];
    let pickD = -1;
    for (const c of candidates) {
      if (!c.at) continue;
      const d = dist2(where.player, c.at);
      if (pickD < 0 || d < pickD) {
        pick = c;
        pickD = d;
      }
    }
    return { goal: pick.goal, point: pick.point };
  }

  function togetherRunaway(where?: WhereNow): string {
    const lost = lostNow();
    // the child leads each one home (C finding ladder, together): while one follows, the way is home
    if (lost.length === 0 || followersNow()) return 'anchor.roost';
    if (!where) return lost[0] as GearlingId;
    let best: GearlingId = lost[0] as GearlingId;
    let bestD = -1;
    for (const id of lost) {
      const at = groupOf(id) === 'roof' && where.player.on === 'ground' && places ? places.trellis_bottom : where.lost[id];
      if (!at) continue;
      const d = dist2(where.player, at);
      if (bestD < 0 || d < bestD) {
        best = id;
        bestD = d;
      }
    }
    return best;
  }

  // --- facts for the grown-up page ---------------------------------------------------------------------------

  function bumpHelpFact(context: Context, step: Step): void {
    const f = S.facts.help.find((x) => x.context === context && x.step === step);
    if (f) f.times += 1;
    else S.facts.help.push({ context, step, times: 1 });
  }

  function addCode(code: Code): void {
    const a = S.help.a;
    const rec = a ? S.attempts[a.idx] : undefined;
    if (rec && !rec.codes.includes(code)) rec.codes.push(code);
    if (code === 'unknown') return;
    const p = S.facts.patterns.find((x) => x.code === code);
    if (p) p.times += 1;
    else S.facts.patterns.push({ code, times: 1 });
  }

  // --- the board, plates and glow: what is drawn follows from the state, and changes are sent as events ------

  function plateOf(p: number): 'dark' | 'lit' | 'grey' {
    if (S.greyPlates.some((x) => x.perch === p)) return 'grey';
    if (S.perch[p] === null) return 'dark';
    if (S.platesAllLit) return 'lit';
    if (S.litThisCount.includes(p)) return 'lit';
    if (S.help.scaffold.includes('plates:full')) return 'lit';
    // Rafi shows and the child's first turn keep the full perches' plates lit between counts (RL 4.5)
    if ((S.phase === 'rafi-shows' || (S.phase === 'turn' && S.turn?.mode === 'with-help')) && S.flags.dawnDone) return 'lit';
    return 'dark';
  }

  function glowOf(p: number): boolean {
    if (S.perch[p] !== null) return false;
    if (S.phase === 'check' || S.phase === 'jolt') return false;
    if (S.phase === 'before') return false;
    return true;
  }

  function visibleKey(): string {
    const plates: string[] = [];
    const glow: number[] = [];
    for (let p = 1; p <= PERCH_COUNT; p++) {
      plates.push(plateOf(p));
      if (glowOf(p)) glow.push(p);
    }
    const marks = S.boardShown ? home() : 0;
    return JSON.stringify({ plates, glow, board: [S.boardShown, marks, S.boardGlow] });
  }

  let lastPlates: string[] = [];
  let lastGlow: number[] = [];
  let lastBoard: [boolean, number, boolean] = [false, 0, false];

  function diffVisible(): void {
    const key = visibleKey();
    if (key === S.visible) return;
    S.visible = key;
    for (let p = 1; p <= PERCH_COUNT; p++) {
      const st = plateOf(p);
      if (lastPlates[p] !== st) {
        lastPlates[p] = st;
        emit('plate', { perch: p, state: st });
      }
    }
    const glow: number[] = [];
    for (let p = 1; p <= PERCH_COUNT; p++) if (glowOf(p)) glow.push(p);
    if (JSON.stringify(glow) !== JSON.stringify(lastGlow)) {
      lastGlow = glow;
      emit('empty-glow', { perches: glow });
    }
    const marks = S.boardShown ? home() : 0;
    const b: [boolean, number, boolean] = [S.boardShown, marks, S.boardGlow];
    if (JSON.stringify(b) !== JSON.stringify(lastBoard)) {
      lastBoard = b;
      emit('board', { shown: S.boardShown, marks, number: S.boardShown ? marks : null, glow: S.boardGlow });
    }
  }

  // --- hops ---------------------------------------------------------------------------------------------------

  function queueHop(g: GearlingId, n: number, by: 'child' | 'rafi' | 'bar', countId: number | null): void {
    S.g[g].where = 'hop';
    S.g[g].number = n;
    S.hops.queue.push({ g, n, countId, by });
  }

  function setOffNext(): void {
    const q = S.hops.queue.shift();
    if (!q) return;
    const f = full();
    const r = hopOutcome(f, q.n);
    const other = r.outcome === 'bump' && r.perch !== null ? S.perch[r.perch] ?? null : null;
    const muffled = r.perch !== null && r.perch <= 5 && S.cover.down;
    const arriveAt = S.clock + TIMES.hopMs;
    let doneAt = arriveAt;
    if (r.outcome === 'bump') doneAt = arriveAt + TIMES.bumpBackMs;
    if (r.outcome === 'gap') doneAt = arriveAt + TIMES.gapPeekMs + TIMES.gapBackMs;
    if (r.outcome === 'no-perch') doneAt = arriveAt + TIMES.noPerchBackMs;
    S.hops.active = { g: q.g, n: q.n, countId: q.countId, by: q.by, outcome: r.outcome, perch: r.perch, below: r.below, other, muffled, setOffAt: S.clock, arriveAt, doneAt, arrived: false };
    emit('hop', { id: q.g, n: q.n, by: q.by, count: q.countId, outcome: r.outcome, perch: r.perch, under_cover: muffled, arrives_at: arriveAt, back_at: r.outcome === 'land' ? null : doneAt });
  }

  function arriveHop(): void {
    const h = S.hops.active;
    if (!h) return;
    h.arrived = true;
    if (h.outcome === 'land' && h.perch !== null) {
      land(h);
      S.hops.active = null;
      S.hops.lastDoneAt = S.clock;
      if (S.turn && countedEleven() && !hopsBusy()) turnCountPastTen(S.turn);
      return;
    }
    // a miss: the world shows it (C ladder level 1)
    if (h.outcome === 'bump') emit('bump', { id: h.g, perch: h.perch, other: h.other, muffled: h.muffled, count: h.countId });
    if (h.outcome === 'gap') emit('gap', { id: h.g, perch: h.perch, below: h.below, count: h.countId });
    if (h.outcome === 'no-perch') emit('no-perch', { id: h.g, n: h.n, count: h.countId });
    if (h.other) emit('chirp', { id: h.other, why: 'bumped', muffled: h.muffled });
    emit('chirp', { id: h.g, why: h.outcome, muffled: h.muffled });
    if (h.by === 'child') missInTurn(h);
  }

  function doneHop(): void {
    const h = S.hops.active;
    if (!h) return;
    S.hops.active = null;
    S.hops.lastDoneAt = S.clock;
    S.g[h.g].where = 'line';
    S.g[h.g].number = null;
    emit('back-in-line', { ids: [h.g] });
    refreshTarget();
  }

  function land(h: Hop): void {
    const p = h.perch as number;
    S.perch[p] = h.g;
    const g = S.g[h.g];
    g.where = 'perch';
    g.perch = p;
    g.number = null;
    g.tick = false;
    S.litThisCount.push(p);
    emit('land', { id: h.g, perch: p, by: h.by, count: h.countId });
    emit('chime', { n: p, muffled: p <= 5 && S.cover.down });
    emit('chirp', { id: h.g, why: 'landed' });
    // the board changes in the same moment (D5: "the marks and the number never disagree, even for a moment")
    diffVisible();
    // a group whose last one is home: Rafi names where it was found (C reactions)
    const grp = groupOf(h.g);
    if (grp !== 'home' && !S.found.includes(grp) && (GROUPS[grp] as readonly GearlingId[]).every((id) => S.g[id].where === 'perch')) {
      S.found.push(grp);
      say(grp === 'roof' ? 'rafi.found.roof' : grp === 'barrel' ? 'rafi.found.barrel' : 'rafi.found.long-grass', null, { delay: 1000 });
    }
    if (h.by === 'child' && S.turn) {
      noteHit();
      noteAction(true);
    }
    if (h.by === 'bar' && S.release) {
      S.release.nextAt = S.clock + TIMES.ringGapMs;
      S.release.lastChimeAt = S.clock;
    }
    if (h.by === 'child') saveNow('land');
    if (h.by === 'rafi' && S.example) {
      const ex = S.example;
      ex.landed++;
      if (ex.landed === ex.ids.length) {
        S.flags.rafiShown = true;
        S.facts.rafi_example = { from: ex.from, newcomers: ex.ids.length };
      }
      saveNow(S.flags.rafiShown ? 'rafi-shown' : 'rafi-land');
    }
    refreshTarget();
  }

  /** A miss in a count-up turn ends that count: the Gearlings still waiting to hop in it go back to the line. */
  function missInTurn(h: Hop): void {
    const turn = S.turn;
    const back: GearlingId[] = [];
    for (const q of S.hops.queue) {
      S.g[q.g].where = 'line';
      S.g[q.g].number = null;
      back.push(q.g);
    }
    S.hops.queue = [];
    if (back.length > 0) emit('back-in-line', { ids: back });
    const c = S.count;
    if (c && countedEleven()) emit('replay', { taps: c.taps.slice(), step_ms: TIMES.replayStepMs });
    S.count = null;
    S.litThisCount = [];
    clearGlints();
    if (!turn) return;
    let code: Code | null = null;
    if (c && c.firstNewcomer !== null) code = countCode({ start: c.start, perchedTaps: c.perchedTaps, home: c.home, covered: c.covered, first: c.firstNewcomer });
    if (code === null) code = h.outcome === 'bump' ? 'unknown' : 'double-counted';
    turn.codes.push(code);
    addCode(code);
    if (turn.first === null && c && c.id === turn.firstCount) {
      turn.first = h.outcome;
      turn.firstCode = code;
    }
    turn.missed = true;
    if (pastFive(h.perch)) addTag('past-five');
    noteMiss();
    const rec = S.help.a ? S.attempts[S.help.a.idx] : undefined;
    if (rec) rec.tries += 1;
    // Rafi reacts to what he sees about a second later, a word or two, never "wrong"; not after every bump if they come fast
    if (S.lastRafiReactAt === null || S.clock - S.lastRafiReactAt >= 6000) {
      const kind: LineKindId = h.outcome === 'bump' ? (h.muffled ? 'rafi.bump-hidden' : 'rafi.bump') : h.outcome === 'gap' ? 'rafi.gap' : 'rafi.no-perch';
      say(kind, null, { delay: TIMES.reactionDelayMs });
      S.lastRafiReactAt = S.clock;
    }
  }

  function clearGlints(): void {
    for (const id of GEARLINGS) if (S.g[id].glint) {
      S.g[id].glint = false;
      emit('glint', { id, on: false });
    }
  }

  function addTag(tag: string): void {
    const a = S.help.a;
    const rec = a ? S.attempts[a.idx] : undefined;
    if (rec && !rec.representation.includes(tag)) rec.representation = `${rec.representation}; ${tag}`;
  }

  // --- timers -------------------------------------------------------------------------------------------------

  function addTimer(at: number, k: State['timers'][number]['k'], data: Record<string, unknown> = {}): void {
    S.timers.push({ at, seq: ++S.timerSeq, k, data });
  }

  // --- the beats (story moments that play on the clock) ---------------------------------------------------------

  function startBeat(name: BeatName, data: Record<string, unknown> = {}): void {
    S.beat = { name, step: 0, wait: { at: S.clock }, data };
  }

  function beatDue(): number | null {
    const b = S.beat;
    if (!b) return null;
    let at = b.wait.at ?? S.clock;
    if (b.wait.line !== undefined) {
      const ended = lineEnded(b.wait.line);
      if (ended === null) return null;
      at = maxN(at, ended + (b.wait.gap ?? 0));
    }
    if (b.wait.hops && (hopsBusy() || S.release !== null)) return null;
    if (b.wait.hops) at = maxN(at, S.hops.lastDoneAt);
    return maxN(at, S.clock);
  }

  function setPhase(p: Phase): void {
    if (S.phase === p) return;
    S.phase = p;
    emit('phase', { phase: p });
  }

  function next(b: Beat, wait: Wait): void {
    b.step += 1;
    b.wait = wait;
  }

  function runBeat(): void {
    const b = S.beat;
    if (!b) return;
    switch (b.name) {
      case 'reach': {
        if (b.step === 0) {
          setPhase('dawn-count');
          emit('camera', { what: 'frame-roost', max_ms: 3000 });
          if (!S.sound) emit('sound-prompt', { where: 'roost' });
          beginAttempt('dawn', 'S1', { id: 'roost.dawn', template: 'count-all', numbers: { home: 3, waiting: 0, fence: 0, covered: false }, representation: 'gearlings on perches', cues: 'on', plan: false, first_plan: null, first_result: null, noHelp: true });
          say('rafi.dawn.ask');
          S.beat = null;
          return;
        }
        S.beat = null;
        return;
      }
      case 'dawn-how-many': {
        if (b.step === 0) {
          setPhase('dawn-tell');
          const tok = say('rafi.dawn.how-many');
          next(b, { line: tok });
          return;
        }
        S.beat = null;
        openTold('dawn');
        return;
      }
      case 'dawn-replay': {
        // the dawn count ran past ten (taps on Gearlings already counted): it is over, as the count of ten's is at
        // eleven (RL 8.2): it replays (each tap's key flashing in turn, a double flashing twice), all go dark, and
        // the child counts them again from the first
        if (b.step === 0) {
          const taps = (b.data['taps'] as GearlingId[]).slice();
          emit('replay', { taps, step_ms: TIMES.replayStepMs });
          next(b, { at: S.clock + taps.length * TIMES.replayStepMs });
          return;
        }
        if (b.step === 1) {
          for (const id of HOME_AT_START) if (S.g[id].glint) {
            S.g[id].glint = false;
            emit('glint', { id, on: false });
          }
          S.dawnFacts.counted = 0;
          S.dawnFacts.last = 0;
          S.dawnTaps = [];
          const tok = say('rafi.dawn.again');
          next(b, { line: tok });
          return;
        }
        S.beat = null;
        return;
      }
      case 'dawn-chalk': {
        // the dawn's told number: right, Rafi chalks it; any other, he counts them himself, out loud, touching
        // each, stops on the last and says that's how many, and chalks 3 (he never chalks a wrong number)
        const right = b.data['right'] === true;
        if (b.step === 0) {
          setPhase('dawn-after');
          if (right) {
            const tok = say('rafi.dawn.chalk', 3);
            next(b, { line: tok, gap: TIMES.speakerGapMs });
            b.step = 99;
            return;
          }
          next(b, { at: S.clock + TIMES.reactionDelayMs });
          return;
        }
        if (b.step >= 1 && b.step < 99) {
          const k = S.dawnFacts.recounted + 1;
          if (k <= 3) {
            const g = S.perch[k] as GearlingId;
            emit('number', { id: g, n: k, by: 'rafi' });
            const tok = say('rafi.count', k);
            next(b, { line: tok });
            return;
          }
          const tok = say('rafi.thats-how-many', 3);
          b.step = 99;
          b.wait = { line: tok, gap: TIMES.speakerGapMs };
          return;
        }
        S.beat = null;
        S.told = null;
        finishAttempt(S.dawnFacts.walkedAway ? 'left' : 'done');
        startBeat('ask');
        return;
      }
      case 'ask': {
        if (b.step === 0) {
          setPhase('ask');
          for (const id of HOME_AT_START) if (S.g[id].glint) {
            S.g[id].glint = false;
            emit('glint', { id, on: false });
          }
          const tok = say('rafi.ask');
          next(b, { line: tok });
          return;
        }
        S.beat = null;
        S.flags.asked = true;
        // the ones found before he asked join the line with this save (afterHomecomingOrAsk lines them up)
        for (const id of besideNow()) {
          S.g[id].where = 'line';
          inOrder(id);
        }
        saveNow('asked');
        emit('tassel', { do: 'tail-point', toward: wayGoal().goal });
        afterHomecomingOrAsk();
        return;
      }
      case 'lineup': {
        if (b.step === 0) {
          setPhase('lineup');
          const ids = lineNow();
          emit('line-up', { ids });
          emit('camera', { what: 'counting-view' });
          saveNow('line-up');
          next(b, { at: S.clock + TIMES.lineUpMs });
          return;
        }
        S.beat = null;
        if (!S.flags.rafiShown) startBeat('rafi-shows');
        else startBeat('turn-open');
        return;
      }
      case 'rafi-shows': {
        // Rafi's worked example (RL beat 4): he taps his board's number and says it, then points at each of the
        // first one or two newcomers and says the next number; each hops to its perch; the last number is how
        // many are home now.
        if (b.step === 0) {
          setPhase('rafi-shows');
          if (!S.example) {
            S.example = { from: home(), ids: lineNow().slice(0, 2), landed: 0 };
            saveNow('rafi-shows');
          }
          if (S.example.landed === 0) {
            emit('number', { id: 'board', n: S.example.from, by: 'rafi' });
            next(b, { line: say('rafi.example.start', S.example.from) });
            return;
          }
          b.step = 1;
        }
        if (b.step === 1 && S.example) {
          const g = S.example.ids[S.example.landed];
          if (g !== undefined) {
            const n = home() + 1;
            emit('number', { id: g, n, by: 'rafi' });
            const tok = say('rafi.count', n);
            queueHop(g, n, 'rafi', null);
            b.wait = { line: tok, hops: true };
            return;
          }
          const tok = say('rafi.example.last', home());
          next(b, { line: tok, gap: TIMES.speakerGapMs });
          return;
        }
        S.beat = null;
        S.example = null;
        saveNow('rafi-handover');
        afterRafi();
        return;
      }
      case 'gust': {
        if (b.step === 0) {
          setPhase('gust');
          S.flags.gustDone = true;
          // saved as it ends: the cover down over the top row with its 5
          S.txn = { name: 'gust', moves: [], cover: { down: true, chalk5: true, everDown: true } };
          saveNow('gust');
          emit('windmill', { what: 'lurch' });
          emit('gust', { ms: TIMES.gustMs });
          emit('tassel', { do: 'tail-whip', toward: 'windmill' });
          b.data['startedAt'] = S.clock;
          next(b, { at: S.clock + TIMES.coverPullMs });
          return;
        }
        if (b.step === 1) {
          S.cover.down = true;
          S.cover.chalk5 = true;
          S.cover.everDown = true;
          S.txn = null;
          emit('cover', { down: true, chalk5: true });
          const tok = say('rafi.gust');
          next(b, { line: tok, at: (b.data['startedAt'] as number) + TIMES.gustMs });
          return;
        }
        S.beat = null;
        if (b.data['then'] === 'after-rafi') afterRafiNoGust();
        else afterTurnNoGust();
        return;
      }
      case 'turn-open': {
        if (b.step === 0) {
          openTurn();
          if (S.turn && S.turn.mode === 'with-help' && !b.data['handoverSaid']) {
            S.boardGlow = true;
            say('rafi.handover');
          }
          S.beat = null;
          return;
        }
        S.beat = null;
        return;
      }
      case 'reveal': {
        if (b.step === 0) {
          setPhase('reveal');
          S.cover.down = false;
          emit('cover', { down: false, chalk5: S.cover.chalk5 });
          const tok = say('rafi.reveal');
          next(b, { line: tok });
          return;
        }
        S.beat = null;
        openTen();
        return;
      }
      case 'bell': {
        if (b.step === 0) {
          setPhase('bell');
          next(b, { at: (b.data['chimeAt'] as number) + TIMES.bellAfterChimeTenMs });
          return;
        }
        if (b.step === 1) {
          emit('bell-of-ten', { plates_light_in_order: true, step_ms: TIMES.platesLightStepMs });
          S.platesAllLit = true;
          S.flags.tenBell = true;
          saveNow('ten-bell');
          next(b, { at: S.clock + TIMES.cheerAfterBellMs });
          return;
        }
        if (b.step === 2) {
          // The bell has rung and been saved. Closing during the cheer reopens at the jolt.
          emit('cheer', { keys_spin: true, ticking_joins_music: true });
          const tok = say('rafi.cheer');
          for (const id of GEARLINGS) if (S.g[id].glint) {
            S.g[id].glint = false;
            emit('glint', { id, on: false });
          }
          next(b, { line: tok, gap: TIMES.joltAfterCheerMs });
          return;
        }
        S.beat = null;
        startBeat('jolt');
        return;
      }
      case 'ten-replay': {
        if (b.step === 0) {
          const taps = (b.data['taps'] as GearlingId[]).slice();
          emit('replay', { taps, step_ms: TIMES.replayStepMs });
          next(b, { at: S.clock + taps.length * TIMES.replayStepMs });
          return;
        }
        if (b.step === 1) {
          for (const id of GEARLINGS) if (S.g[id].glint) {
            S.g[id].glint = false;
            emit('glint', { id, on: false });
          }
          const tok = say('rafi.ten.again', null, { delay: 0 });
          if (S.ten) {
            S.ten.counted = {};
            S.ten.last = 0;
            S.ten.taps = [];
            S.ten.wiggled = false;
          }
          next(b, { line: tok });
          return;
        }
        S.beat = null;
        refreshTarget();
        return;
      }
      case 'jolt':
        runJolt(b);
        return;
      case 'told-result':
        runToldResult(b);
        return;
      case 'hop-back-down':
        runHopBackDown(b);
        return;
      case 'last-two-call': {
        if (b.step === 0) {
          setPhase('last-two-call');
          emit('windmill', { what: 'settle' });
          const tok = say('rafi.last-two.call');
          next(b, { line: tok });
          return;
        }
        if (b.step === 1) {
          for (const id of S.fence.slice()) {
            S.g[id].where = 'line';
            if (!S.lineOrder.includes(id)) S.lineOrder.push(id);
            emit('from-fence', { id, ms: TIMES.lastTwoTrotMs });
          }
          S.fence = [];
          saveNow('fence-to-line');
          next(b, { at: S.clock + TIMES.lastTwoTrotMs });
          return;
        }
        if (b.step === 2) {
          emit('line-up', { ids: lineNow() });
          const tok = say('rafi.last-two.ask');
          next(b, { line: tok });
          return;
        }
        S.beat = null;
        openTold('last-two');
        return;
      }
      case 'last-two-bell': {
        if (b.step === 0) {
          next(b, { at: (b.data['chimeAt'] as number) + TIMES.bellAfterChimeTenMs });
          return;
        }
        if (b.step === 1) {
          emit('bell-of-ten', { once: true });
          S.flags.lastTwoBell = true;
          saveNow('last-two-bell');
          next(b, { line: say('rafi.told.exact', null, { delay: TIMES.reactionDelayMs }) });
          return;
        }
        settleTold('last-two');
        return;
      }
      case 'thanks': {
        if (b.step === 0) {
          setPhase('thanks');
          S.cover.down = false;
          emit('cover', { down: false, chalk5: S.cover.chalk5, for_good: true });
          const tok = say('rafi.thanks', null, { facts: thanksFacts() });
          next(b, { line: tok });
          return;
        }
        S.beat = null;
        S.flags.thanked = true;
        setPhase('done');
        S.ended = true;
        saveNow('done');
        emit('done', { stages: stages() });
        return;
      }
      case 'welcome-back': {
        if (b.step === 0) {
          const tok = say('rafi.welcome-back', maxN(3, home()), { facts: { home: home(), still_out: lostNow().length } });
          next(b, { line: tok });
          return;
        }
        S.beat = null;
        const then = b.data['then'] as () => void;
        then();
        return;
      }
      case 'resume-told': {
        // a told question picked up after a reopen, as it was: its tries kept, and the check's first try still
        // cues-off with no help (RL 11). Rafi asks it again first, so the child knows what he's waiting for (Codex's
        // review: "repeat its question with the same neutral cues"); rings that were playing play once instead
        const which = b.data['which'] as SavedToldWhich;
        const tries = b.data['tries'] as ToldTry[];
        const rel = b.data['release'] as RoostSave['release'];
        if (b.step === 0 && rel === null) {
          if (which === 'last-two' && tries.length === 0) emit('line-up', { ids: lineNow() });
          const kind: LineKindId = tries.length > 0 ? 'rafi.told.try-again' : which === 'check' ? 'rafi.jolt.ask' : 'rafi.last-two.ask';
          const tok = say(kind);
          next(b, { line: tok });
          return;
        }
        S.beat = null;
        openTold(which, tries);
        if (rel !== null && S.told) {
          S.told.said = rel.n;
          S.told.set = rel.n;
          S.told.sub = rel.sub;
          if (rel.sub !== null) {
            S.help.level = LEVEL.steps;
            if (rel.scaffold !== null) {
              S.help.scaffold = toldScaffold(rel.scaffold === 'covered');
              emit('scaffold', { on: true, what: S.help.scaffold });
            }
            refreshTarget();
          }
          pull(true);
        }
        return;
      }
    }
  }

  function thanksFacts(): Record<string, unknown> {
    return {
      found: S.found.slice(),
      trellis: S.found.includes('roof'),
      barrel: S.found.includes('barrel'),
      counted_past_cover: S.turnFacts.some((t) => t.covered && t.first === 'all-landed'),
      fixed_with_no_help: S.turnFacts.filter((t) => t.fixed === 'no-help').length,
      jolt_three_back: S.flags.checkSettled,
    };
  }

  // --- homecomings and turns ----------------------------------------------------------------------------------

  /** After the ask or after a turn: the next homecoming, the reveal, or finding. */
  function afterHomecomingOrAsk(): void {
    // the ones found before Rafi asked join the first homecoming
    for (const id of besideNow()) {
      S.g[id].where = 'line';
      inOrder(id);
    }
    // a gust that is due comes first (a reopen after Rafi's example or a turn that left five to nine home)
    if (gustDue()) {
      startBeat('gust', { then: 'after-turn' });
      return;
    }
    // the ones that waited apart make the next turn, once the line they waited behind is empty (RL 4.2)
    if (lineNow().length === 0) for (const id of apartNow()) {
      S.g[id].where = 'line';
      inOrder(id);
    }
    if (lineNow().length > 0) {
      finishAttempt('done');
      startBeat('lineup');
      return;
    }
    if (home() === PERCH_COUNT) {
      finishAttempt('done');
      startBeat('reveal');
      return;
    }
    setPhase('finding');
    if (!S.help.a || S.help.a.context !== 'finding') {
      const n = S.attempts.filter((x) => x.template === 'find').length + 1;
      beginAttempt('finding', null, { id: `roost.find.${n}`, template: 'find', numbers: { home: home(), waiting: 0, fence: 0, covered: S.cover.down }, representation: 'runaways around town', cues: 'on', plan: false, first_plan: null, first_result: null });
    }
  }

  function gustDue(): boolean {
    const h = home();
    return !S.flags.gustDone && h >= 5 && h < PERCH_COUNT;
  }

  function afterRafi(): void {
    if (gustDue()) {
      startBeat('gust', { then: 'after-rafi' });
      return;
    }
    afterRafiNoGust();
  }

  function afterRafiNoGust(): void {
    if (lineNow().length > 0) {
      S.boardGlow = true;
      say('rafi.handover');
      startBeat('turn-open', { handoverSaid: true });
      return;
    }
    afterHomecomingOrAsk();
  }

  function openTurn(): void {
    setPhase('turn');
    const mode: 'with-help' | 'alone' = S.flags.firstTurnDone ? 'alone' : 'with-help';
    const h = home();
    const waiting = lineNow().length;
    const n = S.attempts.filter((x) => x.template === 'count-on-taps').length + 1;
    const idx = beginAttempt('turn', 'S2', {
      id: `roost.turn.${n}`,
      template: 'count-on-taps',
      numbers: { home: h, waiting, fence: 0, covered: S.cover.down },
      representation: S.cover.down ? 'gearlings on perches, top row under the cover' : 'gearlings on perches',
      cues: mode === 'with-help' ? 'on' : 'off',
      plan: false,
      first_plan: null,
      first_result: null,
    });
    S.turn = { attempt: idx, mode, home0: h, waiting0: waiting, covered0: S.cover.down, opened: false, firstCount: null, first: null, firstCode: null, codes: [], missed: false, helpAtFix: 0 };
    if (mode === 'alone') S.boardGlow = false;
    S.seenCounts.push(`${h}+${waiting}${S.cover.down ? 'c' : ''}`);
    if (!S.sound && !S.flags.firstTurnDone) emit('tassel', { do: 'mime', what: 'count-on', why: 'sound-off' });
  }

  function turnShouldEnd(): boolean {
    return S.phase === 'turn' && S.turn !== null && lineNow().length === 0 && !hopsBusy();
  }

  function endTurn(): void {
    const turn = S.turn;
    if (!turn) return;
    const rec = S.attempts[turn.attempt];
    const fixed: TurnFact['fixed'] = turn.missed ? (S.help.level >= LEVEL.attention ? 'with-help' : 'no-help') : null;
    const help = rec && rec.highest_help > 0 ? (STEPS[rec.highest_help - 1] as Step) : null;
    S.turnFacts.push({
      start: turn.home0,
      waiting: turn.waiting0,
      covered: turn.covered0,
      mode: turn.mode,
      first: turn.first ?? 'all-landed',
      first_code: turn.firstCode,
      fixed,
      help,
      codes: turn.codes.slice(),
    });
    if (fixed === 'no-help') say('rafi.fixed', null, { delay: TIMES.reactionDelayMs });
    finishAttempt('done');
    if (turn.mode === 'with-help') S.flags.firstTurnDone = true;
    S.turn = null;
    S.count = null;
    S.litThisCount = [];
    S.boardGlow = false;
    clearGlints();
    saveNow('turn-done');
    if (gustDue()) {
      startBeat('gust', { then: 'after-turn' });
      return;
    }
    afterTurnNoGust();
  }

  function afterTurnNoGust(): void {
    afterHomecomingOrAsk();
  }

  // --- the count of ten -----------------------------------------------------------------------------------------

  function openTen(): void {
    setPhase('ten');
    const idx = beginAttempt('ten', 'S1', { id: 'roost.ten', template: 'count-all', numbers: { home: 10, waiting: 0, fence: 0, covered: false }, representation: 'gearlings on perches, all ten', cues: 'off', plan: false, first_plan: null, first_result: null });
    S.ten = { attempt: idx, counted: {}, last: 0, taps: [], tries: 1, lastTapAt: S.clock, wiggled: false, quietUntil: 0, first: null, lastMiss: null };
    S.platesAllLit = false;
  }

  function tapTen(id: GearlingId): void {
    const ten = S.ten;
    if (!ten) return;
    noteAction(true);
    ten.last += 1;
    ten.taps.push(id);
    ten.lastTapAt = S.clock;
    ten.wiggled = false;
    const n = ten.last;
    emit('number', { id, n, by: 'child' });
    say('sky.count', n);
    if (ten.counted[id] === undefined) {
      ten.counted[id] = n;
      S.g[id].glint = true;
      emit('glint', { id, on: true, spin: true });
      if (n <= PERCH_COUNT) emit('chime', { n });
      ten.quietUntil = S.clock + TIMES.chimeMs;
      addTimer(ten.quietUntil, 'wake');
    } else {
      emit('huff', { id });
    }
    const counted = Object.keys(ten.counted).length;
    // the count ends at eleven, whoever gets it: there are ten, so the count has gone past them (RL 8.2's "the last
    // unlit one gets eleven"; with two doubles it comes before the last one is lit). So the number shown, the number
    // said and the chime always agree: nothing past eleven, and no chime past ten (Codex's review)
    const v = n > PERCH_COUNT ? ({ done: true, bell: false, last: n } as const) : tenVerdict(counted, n);
    if (v.done) {
      if (v.bell) {
        if (ten.first === null) ten.first = 'bell';
        S.facts.ten = { first: ten.first, tries: ten.tries, help: helpStepOf(ten.attempt) };
        noteHit();
        finishAttempt('done');
        // all ten home and counted is the direction's save point, saved now, as the count completes (Codex's review:
        // saved only at the cheer, a close just after the bell asked for the count of ten again)
        saveNow('ten-counted');
        startBeat('bell', { chimeAt: S.clock });
        return;
      }
      // past ten: no chime for that number; the count replays, then all go dark and the child counts again
      if (ten.first === null) ten.first = 'double';
      ten.lastMiss = 'double';
      addCode('double-counted');
      const doubled = ten.taps.find((x, i) => ten.taps.indexOf(x) !== i) ?? null;
      if (doubled && pastFive(S.g[doubled].perch)) addTag('past-five');
      noteMiss();
      const rec = S.attempts[ten.attempt];
      if (rec) rec.tries += 1;
      ten.tries += 1;
      startBeat('ten-replay', { taps: ten.taps.slice() });
      return;
    }
    if (counted === PERCH_COUNT - 1) addTimer(S.clock + TIMES.skipWiggleMs, 'wiggle', { tapsAt: ten.taps.length });
    refreshTarget();
  }

  function helpStepOf(idx: number): Step | null {
    const rec = S.attempts[idx];
    return rec && rec.highest_help > 0 ? (STEPS[rec.highest_help - 1] as Step) : null;
  }

  // --- told counts and the bell bar ------------------------------------------------------------------------------

  function openTold(which: ToldWhich, resumed: ToldTry[] | null = null): void {
    const h = home();
    const waiting = which === 'dawn' ? 0 : lineNow().length;
    const fence = S.fence.length;
    const prior = S.told && S.told.which === which ? S.told : null;
    if (!prior) {
      if (which === 'dawn') {
        // the dawn count's taps and its told number are one problem (S1, count all)
        const idx = S.help.a ? S.help.a.idx : -1;
        S.told = { which, attempt: idx, home: 3, fence: 0, open: true, cuesOff: false, noHelp: true, said: null, set: null, tries: [], sub: null, together: null, openedAt: S.clock, knotDone: false, settled: false };
      } else {
        const id = which === 'check' ? 'roost.check' : 'roost.last-two';
        // a reopened game picks up the same problem: its attempt, every try so far, and the check's first try kept
        // cues-off with no help (Codex's review: the tries were lost, so the grown-up page counted one)
        const reopened = S.attempts.findIndex((x) => x.id === id && x.outcome === 'open');
        const tries = resumed ? resumed.map((t) => ({ ...t, codes: t.codes.slice() })) : [];
        const triesBefore = reopened >= 0 ? maxN((S.attempts[reopened] as Attempt).tries, tries.length) : 0;
        const firstTry = which === 'check' && triesBefore === 0;
        if (reopened >= 0) {
          endHelp();
          S.help.a = { idx: reopened, context: 'told', skill: 'S2', beganAt: S.clock, noHelp: firstTry, misses: 0, missAt: null, lastProgressAt: null, lastActionAt: S.clock, knotAt: null };
          S.help.level = 0;
          S.help.noOfferUntil = null;
          S.help.lastOfferTakenAt = null;
          S.told = { which, attempt: reopened, home: h, fence, open: true, cuesOff: which === 'check', noHelp: firstTry, said: null, set: null, tries, sub: null, together: null, openedAt: S.clock, knotDone: false, settled: false };
          setPhase(which === 'check' ? 'check' : 'last-two');
          emit('attempt', { id, state: 'resume', context: 'told' });
        } else {
          const idx = beginAttempt('told', 'S2', {
            id,
            template: 'told',
            numbers: { home: h, waiting, fence, covered: S.cover.down },
            representation: S.cover.down ? 'gearlings on perches under the cover, a line waiting' : 'gearlings on perches, a line waiting',
            cues: which === 'check' ? 'off' : 'on',
            plan: true,
            first_plan: null,
            first_result: null,
            noHelp: firstTry,
          });
          S.told = { which, attempt: idx, home: h, fence, open: true, cuesOff: which === 'check', noHelp: firstTry, said: null, set: null, tries: [], sub: null, together: null, openedAt: S.clock, knotDone: false, settled: false };
          if (which === 'check') setPhase('check');
          else setPhase('last-two');
          S.seenCounts.push(`told ${h}+${waiting}`);
        }
      }
    } else {
      prior.open = true;
      prior.home = h;
      prior.said = null;
      prior.set = null;
      prior.openedAt = S.clock;
      prior.knotDone = false;
      prior.settled = false;
      // the steps rung sits on one still in the line: if its Gearling landed, the first one still waiting (Codex's
      // review: Tassel and the bar kept on one already home, so every answer rang for nobody); doing it together
      // starts its count again for the question as it is now
      if (prior.sub !== null && !lineNow().includes(prior.sub)) prior.sub = lineNow()[0] ?? null;
      if (prior.together) prior.together = { next: null, counted: [] };
      if (S.help.a) S.help.a.beganAt = S.clock;
    }
    emit('bar', { open: true, set: null, said: null });
    // with the sound off the question is shown, never said, and neutrally: Rafi points at the 5 (or his board), at
    // the line and at the bar, whose bells pulse once together, never one alone (RL 10)
    if (!S.sound) emit('rafi', { do: 'neutral-point', what: [S.cover.down ? 'cover.5' : 'board', 'line', 'bar'], bells_pulse: 'together' });
  }

  function tapBell(n: number): Answer {
    const told = S.told;
    if (!told || !told.open || S.away) return refuse('not-now');
    noteAction(true);
    if (told.said !== n) {
      told.said = n;
      emit('bell-say', { n, grows: true });
      say('sky.think', n);
      return answer({ said: n });
    }
    told.set = n;
    emit('bar', { open: true, set: n, said: n });
    say('sky.tell', n);
    return answer({ set: n });
  }

  /** The grown-up page's count of tries is the attempt's own, kept in every save (Codex's review: it read one after a reload). */
  function syncToldFacts(told: Told): void {
    const rec = told.attempt >= 0 ? S.attempts[told.attempt] : undefined;
    if (!rec) return;
    if (told.which === 'check' && S.facts.check) S.facts.check.tries = rec.tries;
    if (told.which === 'last-two' && S.facts.last_two) S.facts.last_two.tries = rec.tries;
  }

  /**
   * The bar's pull (or, after a reopen, the rings that were playing, once more: `replay`, which records nothing new).
   * The try, the plan and the world before it go into one save before anything rings (C atomic; RL 11).
   */
  function pull(replay = false): Answer {
    const told = S.told;
    if (!told || !told.open || (S.away && !replay)) return refuse('not-now');
    if (told.set === null) return refuse('not-set');
    const n = told.set;
    told.open = false;
    if (!replay) noteAction(true);
    emit('bar', { open: false, set: n, pulled: true });
    const h = home();
    const waitingAll = told.which === 'dawn' ? [] : lineNow();
    // the steps rung calls only the one Tassel sits on, which is always one still waiting; but the whole right number
    // is always right: told, it rings everyone waiting up (the check-start random play found a child who kept telling
    // 8 while Tassel sat on one newcomer, refused 427 times)
    if (told.sub !== null && !waitingAll.includes(told.sub)) told.sub = waitingAll[0] ?? null;
    const sub = told.sub !== null && n !== h + waitingAll.length ? told.sub : null;
    const callable = sub ? waitingAll.filter((id) => id === sub) : waitingAll;
    const plan = releasePlan(h, callable.length, n);
    const result: ToldResult = told.which === 'dawn' ? (n === 3 ? 'exact' : plan.result) : plan.result;
    const codes = told.which === 'dawn' ? toldCodes('dawn', 3, 0, 0, n) : toldCodes('told', h, callable.length, sub ? 0 : told.fence, n);
    const rec = told.attempt >= 0 && !replay ? S.attempts[told.attempt] : undefined;
    if (!replay) told.tries.push({ n, result, codes, help: rec ? rec.highest_help : 0 });
    if (rec) {
      rec.tries += 1;
      if (rec.first_plan === null) {
        rec.first_plan = n;
        rec.first_result = result;
      }
      if (told.which !== 'dawn') for (const c of codes) addCode(c);
    }
    if (told.which === 'dawn' && !replay) {
      S.dawnFacts.told = n;
      for (const c of codes) if (c !== 'unknown') addCode(c);
      // Keep the child's answer now. The board and Rafi's remaining feedback advance as his lines play.
      finishAttempt('done');
    }
    if (told.which === 'check') {
      told.noHelp = false;
      if (S.help.a) S.help.a.noHelp = false;
      if (!S.facts.check) S.facts.check = { first: n, first_result: plan.result, help_before_first: 'none', tries: 0, help: null, cover_new: S.facts.notes.includes('cover-new-at-check') };
    }
    if (told.which === 'last-two' && !S.facts.last_two) S.facts.last_two = { first: n, tries: 0 };
    syncToldFacts(told);
    for (const id of GEARLINGS) if (S.g[id].tick) {
      S.g[id].tick = false;
      emit('tick', { id, on: false });
    }
    const scaffold = sub !== null && S.help.scaffold.length > 0 ? (S.help.scaffold.includes('cover-5-glow') ? 'covered' : 'visible') : null;
    S.release = { which: told.which, n, sub, scaffold, plan, i: 0, nextAt: S.clock, callable: callable.slice(), called: [], lastChimeAt: S.clock };
    // one transaction (C atomic): the plan, the world's change and the record go into one save before it plays
    saveNow('told');
    return answer({ told: n, result: plan.result });
  }

  function ring(): void {
    const r = S.release;
    if (!r) return;
    const item = r.plan.rings[r.i];
    if (!item) {
      finishRelease();
      return;
    }
    r.i += 1;
    r.nextAt = null;
    if (item.calls) {
      const g = r.callable[r.called.length] as GearlingId;
      r.called.push(g);
      emit('ring', { perch: item.perch, calls: g });
      queueHop(g, item.perch, 'bar', null);
      return;
    }
    emit('ring', { perch: item.perch, calls: null });
    emit('chime', { n: item.perch, hollow: true });
    r.lastChimeAt = S.clock;
    S.greyPlates.push({ perch: item.perch, until: S.clock + TIMES.hollowRingMs });
    addTimer(S.clock + TIMES.hollowRingMs, 'grey-off', { perch: item.perch });
    r.nextAt = S.clock + TIMES.hollowRingMs;
    if (S.fence.length > 0) for (const id of S.fence) emit('chirp', { id, why: 'look-up' });
  }

  /** What a told count's result leads to, decided the moment the roost answers. */
  function toldNext(which: ToldWhich, result: ToldResult): 'settle' | 'back-down' | 'next-one' | 'try-again' {
    if (result === 'too-many' && which === 'check') return 'back-down';
    if (lineNow().length === 0) return 'settle';
    if (result === 'exact') return 'next-one';
    return 'try-again';
  }

  /** The told count is over: the record, the facts and the flag, all at once (saved with the release's end). */
  function settleRecord(which: ToldWhich): void {
    const told = S.told;
    if (told) {
      syncToldFacts(told);
      if (S.facts.check && which === 'check') S.facts.check.help = helpStepOf(told.attempt);
      told.settled = true;
    }
    noteHit();
    finishAttempt('done');
    if (which === 'check') S.flags.checkSettled = true;
    else S.flags.lastTwoHome = true;
  }

  function finishRelease(): void {
    const r = S.release;
    if (!r) return;
    S.release = null;
    // the ones no ring reached stay in the line, looking up at the empty perches above them, keys spinning
    if (r.plan.result === 'too-few') for (const id of r.callable.slice(r.called.length)) emit('chirp', { id, why: 'left-waiting', look_up: true, key_spin: true });
    S.litThisCount = [];
    if (r.which !== 'dawn' && S.told) {
      // the roost has answered, so what follows is decided now and saved as it ends, while Rafi reacts (Codex's
      // review: a reload while he reacted to too many reopened with the three still up and nobody waiting, and any
      // answer then passed the check)
      const nextStep = toldNext(r.which, r.plan.result);
      if (nextStep === 'settle') settleRecord(r.which);
      else if (nextStep === 'back-down') {
        // the ones the bar called hop back down; the same check comes again with the cover lifted for more in view
        S.txn = { name: 'back-down', moves: r.called.map((id) => ({ id, to: 'line' as const })), cover: { ...S.cover, down: false } };
      } else if (nextStep === 'try-again') {
        S.txn = { name: 'try-again', moves: [], cover: { ...S.cover, down: false } };
      }
    }
    saveNow('release-done');
    startBeat('told-result', { which: r.which, n: r.n, result: r.plan.result, called: r.called, left: r.plan.left, lastChimeAt: r.lastChimeAt });
  }

  function runToldResult(b: Beat): void {
    const which = b.data['which'] as ToldWhich;
    const result = b.data['result'] as ToldResult;
    const n = b.data['n'] as number;
    const told = S.told;
    if (which === 'dawn') {
      S.beat = null;
      startBeat('dawn-chalk', { right: n === 3 });
      return;
    }
    if (!told) {
      S.beat = null;
      return;
    }
    if (b.step === 0) {
      if (result === 'exact') noteHit();
      else noteMiss();
      // the last two: the low bell of ten rings once, 0.8 s after the last chime (RL beat 13; KIT BOC-48)
      if (which === 'last-two' && result === 'exact' && home() === PERCH_COUNT) {
        startBeat('last-two-bell', { chimeAt: b.data['lastChimeAt'] });
        return;
      }
      b.step = 1;
    }
    if (b.step === 1) {
      let kind: LineKindId;
      if (result === 'exact') kind = 'rafi.told.exact';
      else if (result === 'too-few') kind = 'rafi.told.waiting';
      else if (result === 'too-many') kind = 'rafi.told.hollow';
      else kind = 'rafi.told.nothing';
      const tok = say(kind, null, { delay: TIMES.reactionDelayMs });
      b.data['saidStart'] = result === 'nothing' && n === told.home;
      b.step = 2;
      b.wait = { line: tok };
      return;
    }
    if (b.step === 2) {
      const nextStep = toldNext(which, result);
      if (nextStep === 'back-down') {
        // so the lesson never ends on a guess (DP7: the same check again, as many times as it takes): the ones the
        // bar called hop back down, and the check comes again with more in view (Claude's call, for the lead)
        S.beat = null;
        startBeat('hop-back-down', { ids: b.data['called'] as GearlingId[] });
        return;
      }
      if (nextStep === 'settle') {
        S.beat = null;
        settleTold(which);
        return;
      }
      if (nextStep === 'next-one') {
        // the steps rung goes one newcomer at a time: the next one is up, until the line is empty
        S.beat = null;
        told.sub = lineNow()[0] as GearlingId;
        emit('help-target', { level: S.help.level, target: told.sub });
        openTold(which);
        return;
      }
      if (b.data['saidStart'] === true) {
        // the cardinal hint (RL 8.3): Rafi lifts the cover, counts the ones at home himself, touching each, stops on
        // the last and says that's how many are home; then: the new ones need numbers too
        liftCover();
        b.data['k'] = 0;
        b.step = 3;
        b.wait = { at: S.clock + TIMES.coverLiftMs };
        return;
      }
      S.beat = null;
      retryTold(which);
      return;
    }
    if (b.step === 3) {
      const k = (b.data['k'] as number) + 1;
      b.data['k'] = k;
      if (k <= home()) {
        const g = S.perch[k] as GearlingId;
        emit('number', { id: g, n: k, by: 'rafi' });
        const tok = say('rafi.count', k);
        b.wait = { line: tok };
        return;
      }
      say('rafi.thats-how-many', home());
      const tok2 = say('rafi.told.need-numbers');
      b.step = 4;
      b.wait = { line: tok2 };
      return;
    }
    S.beat = null;
    retryTold(which);
  }

  function liftCover(): void {
    if (S.cover.down) {
      S.cover.down = false;
      emit('cover', { down: false, chalk5: S.cover.chalk5, lifted_for: 'try-again' });
    }
  }

  function retryTold(which: ToldWhich): void {
    liftCover();
    S.txn = null;
    say('rafi.told.try-again');
    if (S.told) S.told.knotDone = false;
    openTold(which);
  }

  function runHopBackDown(b: Beat): void {
    const ids = b.data['ids'] as GearlingId[];
    const i = b.step;
    if (i < ids.length) {
      const id = ids[ids.length - 1 - i] as GearlingId;
      const g = S.g[id];
      const p = g.perch;
      if (p !== null) S.perch[p] = null;
      g.where = 'line';
      g.perch = null;
      emit('hop-down', { id, from: p, to: 'line' });
      diffVisible();
      next(b, { at: S.clock + TIMES.joltHopDownGapMs });
      return;
    }
    S.beat = null;
    saveNow('hop-back-down');
    retryTold('check');
  }

  function settleTold(which: ToldWhich): void {
    // the record, the facts and the flag were settled when the roost answered (finishRelease); now the story goes on
    if (!(which === 'check' ? S.flags.checkSettled : S.flags.lastTwoHome)) settleRecord(which);
    S.told = null;
    S.txn = null;
    emit('bar', { open: false, set: null, said: null });
    if (which === 'check') {
      saveNow('check-settled');
      startBeat('last-two-call');
      return;
    }
    // The last two are home and their bell has rung.
    saveNow('last-two-home');
    startBeat('thanks');
  }

  // --- the jolt (RL beat 11) -----------------------------------------------------------------------------------

  function runJolt(b: Beat): void {
    if (b.step === 0) {
      setPhase('jolt');
      // one transaction when it starts, saved as it ends (RL 11: "Closing mid-jolt reopens at its end"). They hop
      // down from the far end (perch 10 first), so the perches stay full from 1 up and the board drops one mark at a
      // time; the first two down trot to the fence, and the other three line up in their perches' order (Claude's call)
      const plan = BOTTOM_ROW.slice().reverse().map((p) => S.perch[p] as GearlingId);
      b.data['plan'] = plan;
      S.flags.jolted = true;
      S.platesAllLit = false;
      if (!S.cover.everDown && !S.facts.notes.includes('cover-new-at-check')) S.facts.notes.push('cover-new-at-check');
      S.txn = {
        name: 'jolt',
        moves: plan.map((id, k) => ({ id, to: k < 2 ? ('fence' as const) : ('line' as const) })),
        lineFront: [plan[4] as GearlingId, plan[3] as GearlingId, plan[2] as GearlingId],
        cover: { down: true, chalk5: true, everDown: true },
      };
      saveNow('jolt');
      emit('windmill', { what: 'lurch', groan: true });
      emit('tassel', { do: 'tail-whip', toward: 'windmill' });
      if (!S.sound) emit('sound-prompt', { where: 'jolt' });
      next(b, { at: S.clock + TIMES.joltLurchMs });
      return;
    }
    const plan = b.data['plan'] as GearlingId[];
    if (b.step >= 1 && b.step <= plan.length) {
      const k = b.step - 1;
      const id = plan[k] as GearlingId;
      const g = S.g[id];
      const p = g.perch;
      if (p !== null) S.perch[p] = null;
      g.perch = null;
      const toFence = k < 2;
      g.where = toFence ? 'fence' : 'line';
      if (toFence) S.fence.push(id);
      else {
        S.lineOrder = S.lineOrder.filter((x) => x !== id);
        S.lineOrder.unshift(id);
      }
      emit('hop-down', { id, from: p, to: toFence ? 'fence' : 'line' });
      if (toFence) emit('to-fence', { id, ms: TIMES.fenceTrotMs });
      diffVisible();
      next(b, { at: S.clock + TIMES.joltHopDownGapMs });
      return;
    }
    if (b.step === plan.length + 1) {
      S.cover.down = true;
      const chalkNow = !S.cover.chalk5;
      S.cover.chalk5 = true;
      S.cover.everDown = true;
      emit('cover', { down: true, chalk5: true, chalked_now: chalkNow });
      say('rafi.jolt.groan');
      say('rafi.jolt.fence');
      const t3 = say('rafi.jolt.ask');
      next(b, { line: t3 });
      return;
    }
    S.beat = null;
    S.txn = null;
    openTold('check');
  }

  // --- saves ---------------------------------------------------------------------------------------------------

  /**
   * The checkpoint a reopen plays on from, as one transaction (C atomic): the world, with anything still moving
   * saved where it ends (S.txn), the story so far and the record. Followers go back to where they were found; a
   * count in progress isn't saved, so the ones numbered but not landed wait in the line (RL 11).
   */
  function checkpoint(): RoostSave {
    const where = {} as Record<GearlingId, SavedWhere>;
    for (const id of GEARLINGS) {
      const w = S.g[id].where;
      where[id] = w === 'perch' ? 'perch' : w === 'following' || w === 'lost' ? 'lost' : w === 'beside' ? 'beside' : w === 'apart' ? 'apart' : w === 'fence' ? 'fence' : 'line';
    }
    const perches: (GearlingId | null)[] = [];
    for (let p = 1; p <= PERCH_COUNT; p++) perches.push(S.perch[p] ?? null);
    let lineOrder = S.lineOrder.slice();
    let cover = { ...S.cover };
    const x = S.txn;
    if (x) {
      for (const m of x.moves) {
        const at = perches.indexOf(m.id);
        if (at >= 0) perches[at] = null;
        if (typeof m.to === 'number') {
          perches[m.to - 1] = m.id;
          where[m.id] = 'perch';
        } else where[m.id] = m.to;
      }
      if (x.lineFront) {
        const front = x.lineFront;
        lineOrder = [...front, ...lineOrder.filter((id) => !front.includes(id))];
      }
      if (x.cover) cover = { ...x.cover };
    }
    // the line, then the ones waiting apart and beside, each in the order they came
    const waits = (id: GearlingId): boolean => where[id] === 'line' || where[id] === 'apart' || where[id] === 'beside';
    lineOrder = [...lineOrder.filter(waits), ...GEARLINGS.filter((id) => waits(id) && !lineOrder.includes(id))];
    // a group whose last one is home in this save is found (Rafi names it as it lands)
    const found = S.found.slice();
    for (const grp of GROUP_ORDER) if (!found.includes(grp) && (GROUPS[grp] as readonly GearlingId[]).every((id) => where[id] === 'perch')) found.push(grp);
    const told = S.told && S.told.which !== 'dawn' && !S.told.settled ? { which: S.told.which, tries: S.told.tries.map((t) => ({ ...t, codes: t.codes.slice() })) } : null;
    const release = S.release && S.release.which !== 'dawn' ? { which: S.release.which, n: S.release.n, sub: S.release.sub, scaffold: S.release.scaffold } : null;
    return {
      format: SAVE_FORMAT,
      v: SAVE_VERSION,
      lesson: VERSION,
      perches,
      where,
      lineOrder,
      boardShown: S.boardShown,
      cover,
      found,
      flags: { ...S.flags },
      example: S.example ? { ...S.example, ids: S.example.ids.slice() } : null,
      told,
      release,
      attempts: JSON.parse(JSON.stringify(S.attempts)) as Attempt[],
      facts: JSON.parse(JSON.stringify(S.facts)) as Facts,
      turnFacts: JSON.parse(JSON.stringify(S.turnFacts)) as TurnFact[],
      dawn: { ...S.dawnFacts },
      seenCounts: S.seenCounts.slice(),
      helpMemory: { ...S.help.lastSuccessLevel },
      lines: picker.last(),
    };
  }

  /** The last checkpoint saved: save() answers it, so save() and the latest save event are always the same. */
  let committed = '';

  function saveNow(reason: string): void {
    committed = JSON.stringify(checkpoint());
    publish({ at: S.clock, type: 'save', reason, data: JSON.parse(committed) as Json });
  }

  // --- the main loop -------------------------------------------------------------------------------------------

  interface Candidate {
    at: number;
    rank: number;
    run: () => void;
  }

  function candidates(): Candidate[] {
    const c: Candidate[] = [];
    const sp = S.speech.playing;
    if (sp && sp.endsAt !== null) c.push({ at: sp.endsAt, rank: 0, run: endLine });
    const h = S.hops.active;
    if (h && !h.arrived) c.push({ at: h.arriveAt, rank: 1, run: arriveHop });
    if (h && h.arrived) c.push({ at: h.doneAt, rank: 1, run: doneHop });
    for (const tm of S.timers) {
      c.push({
        at: tm.at,
        rank: 2,
        run: () => {
          S.timers = S.timers.filter((x) => x.seq !== tm.seq);
          runTimer(tm);
        },
      });
    }
    if (S.release && S.release.nextAt !== null && !S.hops.active && S.hops.queue.length === 0) {
      c.push({ at: S.release.nextAt, rank: 3, run: ring });
    }
    const bd = beatDue();
    if (bd !== null) c.push({ at: bd, rank: 4, run: runBeat });
    const nl = nextLine();
    if (nl) c.push({ at: nl.at, rank: 5, run: () => startLine(nl.l) });
    if (!S.hops.active && S.hops.queue.length > 0) c.push({ at: maxN(S.clock, S.hops.lastDoneAt), rank: 6, run: setOffNext });
    if (S.help.offer) {
      const closes = S.help.offer.closesAt;
      c.push({
        at: closes,
        rank: 7,
        run: () => {
          if (!S.help.offer) return;
          emit('tassel', { do: 'offer-close', level: S.help.offer.level, why: 'declined' });
          S.help.offer = null;
          S.help.noOfferUntil = closes + HELP_TIMES.declinedQuietMs;
        },
      });
    }
    if (!S.help.offerHeld) {
      const no = nextOfferAt();
      if (no !== null) {
        c.push({
          at: no,
          rank: 8,
          run: () => {
            if (nextOfferAt() === null) return;
            if (quiet()) S.help.offerHeld = true;
            else openOffer();
          },
        });
      }
    }
    const kd = knotDue();
    if (kd !== null) {
      c.push({
        at: kd,
        rank: 9,
        run: () => {
          if (S.help.a) S.help.a.knotAt = S.clock;
          if (S.told) S.told.knotDone = true;
          emit('tassel', { do: 'knot' });
        },
      });
    }
    if (turnShouldEnd()) c.push({ at: maxN(S.clock, S.hops.lastDoneAt), rank: 10, run: endTurn });
    return c;
  }

  function runTimer(tm: State['timers'][number]): void {
    switch (tm.k) {
      case 'wiggle': {
        const ten = S.ten;
        if (!ten || S.phase !== 'ten' || ten.taps.length !== tm.data['tapsAt']) return;
        const left = GEARLINGS.filter((id) => S.g[id].where === 'perch' && ten.counted[id] === undefined);
        if (left.length !== 1 || ten.wiggled) return;
        ten.wiggled = true;
        const id = left[0] as GearlingId;
        emit('wiggle', { id });
        emit('chirp', { id, why: 'not-counted' });
        if (ten.first === null) ten.first = 'skip';
        ten.lastMiss = 'skip';
        addCode('missed-one');
        if (pastFive(S.g[id].perch)) addTag('past-five');
        noteMiss();
        say('rafi.ten.no-bell', null, { delay: TIMES.reactionDelayMs });
        return;
      }
      case 'grey-off': {
        S.greyPlates = S.greyPlates.filter((x) => x.perch !== tm.data['perch']);
        return;
      }
      default:
        return;
    }
  }

  function afterEach(): void {
    // a Tassel line pauses while it must be quiet (CORE BOC-97), and steps out of the way so Rafi can always
    // speak: it waits at the front of the queue with what is left of it, goes on when it may, and is dropped if
    // its problem has ended by then (the property test found the deadlock the old rule allowed: a paused line
    // that kept the floor while a quiet story moment waited on Rafi)
    const p = S.speech.playing;
    if (p && p.speaker === 'tassel' && p.endsAt !== null && quiet()) {
      const left = maxN(1, p.endsAt - S.clock);
      S.speech.playing = null;
      const back: QueuedLine = { tok: p.tok, speaker: p.speaker, kind: p.kind, n: p.n, line: p.line, ms: left, earliestAt: S.clock, attempt: p.attempt, prompted: p.prompted, seq: p.seq, resumed: true };
      S.speech.queue.unshift(back);
      emit('say-pause', { kind: p.kind, line: p.line });
    }
    // an offer that came due while quiet opens the moment it may
    if (S.help.offerHeld && !quiet()) {
      if (nextOfferAt() !== null) openOffer();
      else S.help.offerHeld = false;
    }
    // lasting help always points at something that is there now (the cover lifted, a Gearling back in line)
    refreshTarget();
    diffVisible();
  }

  function run(target: number): void {
    for (;;) {
      if (++guard > 2_000_000) throw new Error('roost-lesson: the clock loop did not settle');
      const cs = candidates();
      let best: Candidate | null = null;
      for (const c of cs) if (!best || c.at < best.at || (c.at === best.at && c.rank < best.rank)) best = c;
      if (!best || best.at > target) break;
      if (best.at > S.clock) S.clock = best.at;
      best.run();
      afterEach();
    }
    if (target > S.clock) S.clock = target;
    afterEach();
    guard = 0;
  }

  function nextAt(): number | null {
    let at: number | null = null;
    for (const c of candidates()) if (at === null || c.at < at) at = c.at;
    return at;
  }

  // --- the child's taps (the one input layer: taps, clicks, keys and the controller all call touch) -------------

  function touchablesNow(): Touchable[] {
    const list: Touchable[] = [];
    const push = (id: string, does: Touchable['does']): void => {
      list.push({ id, does });
    };
    if (S.ended) return list;
    const phase = S.phase;
    if (phase === 'dawn-count' && S.beat?.name !== 'dawn-replay') {
      for (const id of HOME_AT_START) if (S.g[id].where === 'perch') push(id, 'count');
    }
    if (phase === 'turn' && S.turn) {
      // Eleven ends this count immediately. Hops already numbered still show their consequence.
      if (!countedEleven()) {
        for (const id of lineNow()) if (!pending(id)) push(id, 'count');
        push('board', 'start');
        if (S.cover.down) push('cover.5', 'start');
        for (let p = 1; p <= PERCH_COUNT; p++) {
          const g = S.perch[p];
          if (g && visibleUnderCover(p)) push(g, 'count');
        }
      }
      if (S.cover.down) push('cover', 'sway');
      for (const id of apartNow()) push(id, 'chirp');
    }
    if (phase === 'ten' && S.beat?.name !== 'ten-replay') {
      for (let p = 1; p <= PERCH_COUNT; p++) {
        const g = S.perch[p];
        if (g) push(g, 'count');
      }
    }
    if ((phase === 'dawn-tell' || phase === 'check' || phase === 'last-two') && S.told && S.told.open && !S.away) {
      for (let n = 1; n <= PERCH_COUNT; n++) push(`bell.${n}`, S.told.said === n ? 'set' : 'say');
      if (S.told.set !== null) push('bar', 'pull');
      if (phase !== 'dawn-tell') {
        for (const id of lineNow()) push(id, S.told.together ? 'count' : 'tick');
        for (const id of S.fence) push(id, 'chirp');
        push('board', S.told.together ? 'start' : 'look');
        if (S.cover.down) {
          push('cover.5', S.told.together ? 'start' : 'look');
          push('cover', 'sway');
        }
      }
    }
    if (phase === 'rafi-shows') for (const id of lineNow()) push(id, 'chirp');
    if (S.flags.reached) push('tassel', 'help');
    else push('tassel', 'help');
    return list;
  }

  function touchTurn(id: string): Answer {
    const turn = S.turn as Turn;
    if (id === 'board' || id === 'cover.5') {
      if (id === 'cover.5' && !S.cover.down) return refuse('not-now');
      if (S.count && countHopsBusy(S.count.id)) return refuse('count-in-progress');
      const n = id === 'board' ? home() : 5;
      S.count = { id: ++S.countSeq, start: id === 'board' ? 'board' : 'cover5', next: n + 1, perchedTaps: [], firstNewcomer: null, home: home(), covered: S.cover.down, taps: [] };
      S.litThisCount = [];
      clearGlints();
      turn.opened = true;
      noteAction(true);
      emit('number', { id, n, by: 'child' });
      say('sky.count', n);
      refreshTarget();
      return answer({ n });
    }
    if (id === 'cover') {
      if (!S.cover.down) return refuse('not-now');
      emit('cover-sway', {});
      emit('chirp', { id: 'cover', why: 'muffled' });
      noteAction(false);
      return answer({});
    }
    if (!isGearling(id)) return refuse('not-now');
    const g = S.g[id];
    if (g.where === 'apart') {
      emit('chirp', { id, why: 'waiting-for-next-turn' });
      return answer({});
    }
    if (g.where === 'perch') {
      if (g.perch !== null && !visibleUnderCover(g.perch)) return refuse('under-cover');
      if (!S.count) {
        S.count = { id: ++S.countSeq, start: 'one', next: 1, perchedTaps: [], firstNewcomer: null, home: home(), covered: S.cover.down, taps: [] };
        S.litThisCount = [];
      }
      const n = S.count.next++;
      if (S.count.firstNewcomer === null) S.count.perchedTaps.push(g.perch as number);
      S.count.taps.push(id);
      turn.opened = true;
      noteAction(true);
      emit('number', { id, n, by: 'child' });
      // a counted Gearling holds perfectly still; a glint on its key shows it has had its turn (DP7, fixed after
      // the final critic: its little habits come only after a count)
      if (!g.glint) {
        g.glint = true;
        emit('glint', { id, on: true });
      }
      say('sky.count', n);
      if (n > PERCH_COUNT && !countHopsBusy(S.count.id)) turnCountPastTen(turn);
      return answer({ n });
    }
    if (g.where !== 'line') return refuse(g.where === 'hop' ? 'already-numbered' : 'not-now');
    if (!S.count) {
      S.count = { id: ++S.countSeq, start: 'one', next: 1, perchedTaps: [], firstNewcomer: null, home: home(), covered: S.cover.down, taps: [] };
      S.litThisCount = [];
    }
    const n = S.count.next++;
    if (S.count.firstNewcomer === null) S.count.firstNewcomer = n;
    // the turn's first try is the count that sends its first newcomer to a perch (Codex's review: a count with no
    // newcomer in it, started first, took that place, so a gap on the real first try was recorded as all landed)
    if (turn.firstCount === null) turn.firstCount = S.count.id;
    S.count.taps.push(id);
    turn.opened = true;
    noteAction(true);
    emit('number', { id, n, by: 'child' });
    say('sky.count', n);
    queueHop(id, n, 'child', S.count.id);
    refreshTarget();
    return answer({ n });
  }

  /**
   * A count of the home ones ran past ten (the same home Gearling tapped again and again): at eleven it is over,
   * as the count of ten's is (RL 8.2), so no number goes past eleven. It replays, the ones counted twice flashing
   * twice (the contract's CNT-DOUBLE response, RL 8.1), the glints go dark, and the next tap starts a fresh count.
   */
  function turnCountPastTen(turn: Turn): void {
    emit('replay', { taps: S.count ? S.count.taps.slice() : [], step_ms: TIMES.replayStepMs });
    S.count = null;
    S.litThisCount = [];
    clearGlints();
    turn.codes.push('double-counted');
    addCode('double-counted');
    turn.missed = true;
    noteMiss();
    const rec = S.attempts[turn.attempt];
    if (rec) rec.tries += 1;
  }

  function touchTold(id: string): Answer {
    const told = S.told as Told;
    if (id.startsWith('bell.')) {
      const n = Number(id.slice(5));
      if (!Number.isInteger(n) || n < 1 || n > PERCH_COUNT) return refuse('not-now');
      return tapBell(n);
    }
    if (id === 'bar') return pull(false);
    if (told.which === 'dawn') {
      if (isGearling(id) && S.g[id].where === 'perch') {
        emit('chirp', { id, why: 'counted' });
        return answer({});
      }
      return refuse('not-now');
    }
    if (id === 'cover') {
      if (!S.cover.down) return refuse('not-now');
      emit('cover-sway', {});
      emit('chirp', { id: 'cover', why: 'muffled' });
      noteAction(true);
      return answer({});
    }
    if (id === 'board' || id === 'cover.5') {
      if (id === 'cover.5' && !S.cover.down) return refuse('not-now');
      noteAction(true);
      if (told.together) {
        const n = id === 'board' ? home() : 5;
        told.together.next = n + 1;
        told.together.counted = [];
        emit('number', { id, n, by: 'child' });
        say('sky.count', n);
        refreshTarget();
        return answer({ n });
      }
      return answer({});
    }
    if (!isGearling(id)) return refuse('not-now');
    const g = S.g[id];
    if (g.where === 'fence') {
      emit('chirp', { id, why: 'watching-windmill' });
      return answer({});
    }
    if (g.where !== 'line') return refuse('not-now');
    noteAction(true);
    if (told.together && told.together.next !== null && !told.together.counted.includes(id)) {
      const n = told.together.next++;
      told.together.counted.push(id);
      g.tick = true;
      emit('tick', { id, on: true, n });
      emit('number', { id, n, by: 'child' });
      say('sky.count', n); // at most ten: each one in the line once, after the ones at home
      refreshTarget();
      return answer({ n });
    }
    if (!g.tick) {
      g.tick = true;
      emit('tick', { id, on: true });
      return answer({});
    }
    emit('wiggle', { id });
    return answer({});
  }

  function touch(id: string, where?: WhereNow): Answer {
    if (typeof id !== 'string') return refuse('bad-argument');
    if (S.ended && id !== 'tassel') return refuse('done');
    let a: Answer;
    if (id === 'tassel') a = tapTassel(where);
    else if (!touchablesNow().some((t) => t.id === id)) {
      // a Gearling with a number waits to hop, hops or tumbles back: it can't be tapped again until it lands or is back
      if (isGearling(id) && S.g[id].where === 'hop') return refuse('already-numbered');
      // things that answer even when they are not part of the count: a perched Gearling's chirp between counts
      if (isGearling(id) && S.g[id].where === 'perch' && (S.phase === 'finding' || S.phase === 'dawn-tell')) {
        emit('chirp', { id, why: 'hello' });
        a = answer({});
      } else return refuse('not-now');
    } else if (S.phase === 'dawn-count') a = touchDawn(id);
    else if (S.phase === 'turn') a = touchTurn(id);
    else if (S.phase === 'ten') {
      if (!isGearling(id)) return refuse('not-now');
      tapTen(id);
      a = answer({ n: S.ten?.last ?? null });
    } else if (S.phase === 'dawn-tell' || S.phase === 'check' || S.phase === 'last-two') a = touchTold(id);
    else if (S.phase === 'rafi-shows' && isGearling(id)) {
      emit('chirp', { id, why: 'rafis-count' });
      a = answer({});
    } else return refuse('not-now');
    if (!a.ok) return a;
    const events = a.events;
    run(S.clock);
    const more = out;
    out = [];
    return { ...a, events: [...events, ...more] };
  }

  function touchDawn(id: string): Answer {
    if (!isGearling(id) || S.g[id].where !== 'perch') return refuse('not-now');
    const g = S.g[id];
    S.dawnFacts.last += 1;
    const n = S.dawnFacts.last;
    S.dawnTaps.push(id);
    noteAction(true);
    emit('number', { id, n, by: 'child' });
    say('sky.count', n);
    if (!g.glint) {
      g.glint = true;
      S.dawnFacts.counted += 1;
      emit('glint', { id, on: true });
      if (n <= PERCH_COUNT) emit('chime', { n });
      emit('chirp', { id, why: 'counted' });
    } else {
      emit('huff', { id });
    }
    if (n > PERCH_COUNT) {
      // one rule for running past ten, the count of ten's (RL 8.2): at eleven the count is over, it replays and they
      // count again from the first, so the number shown, the number said and the chime never part (Codex's review:
      // taps at dawn reached a number 12 with a chime 12 asked for and an 11 said)
      addCode('double-counted');
      startBeat('dawn-replay', { taps: S.dawnTaps.slice() });
      return answer({ n });
    }
    if (S.dawnFacts.counted === 3 && !S.beat) {
      const rec = S.help.a ? S.attempts[S.help.a.idx] : undefined;
      if (rec && S.dawnFacts.last > 3) addCode('double-counted');
      S.beat = { name: 'dawn-how-many', step: 0, wait: { at: S.clock + TIMES.chimeMs }, data: {} };
    }
    return answer({ n });
  }

  // --- the calls the game makes ---------------------------------------------------------------------------------

  function advance(t: unknown): Answer & { next_at?: number | null } {
    const ms = clockMs(t);
    if (ms === null) return refuse('bad-argument');
    if (ms < S.clock) return refuse('time-backwards');
    run(ms);
    return answer({ next_at: nextAt() });
  }

  function reachRoost(): Answer {
    if (S.flags.reached) return refuse('already-reached');
    S.flags.reached = true;
    startBeat('reach');
    run(S.clock);
    return answer({});
  }

  function follow(id: unknown): Answer {
    if (typeof id !== 'string' || !isGearling(id)) return refuse('unknown-gearling');
    const g = S.g[id];
    if (g.where !== 'lost') return refuse('not-lost');
    g.where = 'following';
    S.following.push(id);
    emit('follow', { id });
    if (S.help.a && S.help.a.context === 'finding') noteAction(true);
    run(S.clock);
    return answer({ order: S.following.length });
  }

  function arrive(): Answer {
    if (!S.flags.reached) return refuse('not-reached');
    const ids = S.following.filter((id) => S.g[id].where === 'following');
    if (ids.length === 0) return refuse('no-followers');
    S.following = [];
    const groups: Group[] = [];
    for (const id of ids) {
      const grp = groupOf(id);
      if (grp !== 'home' && !groups.includes(grp)) groups.push(grp);
    }
    S.facts.trips.push({ groups, count: ids.length });
    const phase = S.phase;
    const welcoming = S.beat !== null && S.beat.name === 'welcome-back';
    if (!S.flags.asked) {
      for (const id of ids) {
        S.g[id].where = 'beside';
        inOrder(id);
        emit('wait-beside', { id });
      }
      saveNow('beside');
    } else if (welcoming && !S.example) {
      // back in a reopened game while Rafi welcomes the child: they join the line, and the homecoming follows his welcome
      for (const id of ids) {
        S.g[id].where = 'line';
        inOrder(id);
      }
      emit('line-up', { ids: lineNow() });
      saveNow('line-up');
    } else if (phase === 'finding' || phase === 'lineup' || (phase === 'turn' && S.turn && !S.turn.opened)) {
      for (const id of ids) {
        S.g[id].where = 'line';
        inOrder(id);
      }
      if (phase === 'finding') {
        finishAttempt('done');
        startBeat('lineup');
      } else {
        emit('line-up', { ids: lineNow() });
        if (S.turn) S.turn.waiting0 = lineNow().length;
        const rec = S.turn ? S.attempts[S.turn.attempt] : undefined;
        if (rec) rec.numbers.waiting = lineNow().length;
        saveNow('line-up');
      }
    } else {
      // a turn (or Rafi's count, or the gust) is under way: they wait apart, in the order they came, for the next turn
      for (const id of ids) {
        S.g[id].where = 'apart';
        inOrder(id);
        emit('wait-apart', { id });
      }
      saveNow('apart');
    }
    run(S.clock);
    return answer({ ids });
  }

  function walkAway(): Answer {
    if (S.away) return refuse('already-away');
    S.away = true;
    if ((S.phase === 'dawn-count' || S.phase === 'dawn-tell') && !S.flags.dawnDone && S.dawnFacts.told === null && !S.release) {
      // only walking away makes Rafi count them himself (DP7)
      S.dawnFacts.walkedAway = true;
      S.dawnFacts.rafiCounted = true;
      if (!S.facts.notes.includes('walked-away-at-dawn')) S.facts.notes.push('walked-away-at-dawn');
      if (S.told) S.told.open = false;
      for (const id of HOME_AT_START) if (S.g[id].glint) {
        S.g[id].glint = false;
        emit('glint', { id, on: false });
      }
      finishAttempt('left');
      saveNow('dawn-walked-away');
      startBeat('dawn-chalk', { right: false });
    }
    if (S.told && S.told.open) emit('bar', { open: false, hidden: true, set: S.told.set, said: S.told.said });
    run(S.clock);
    return answer({});
  }

  function walkBack(): Answer {
    if (!S.away) return refuse('not-away');
    S.away = false;
    if (S.told && S.told.open) emit('bar', { open: true, set: S.told.set, said: S.told.said });
    run(S.clock);
    return answer({});
  }

  function setQuiet(reason: unknown, on: unknown): Answer {
    if (typeof reason !== 'string' || typeof on !== 'boolean') return refuse('bad-argument');
    const has = S.engineQuiet.includes(reason);
    if (on && !has) S.engineQuiet.push(reason);
    if (!on && has) S.engineQuiet = S.engineQuiet.filter((x) => x !== reason);
    run(S.clock);
    return answer({ quiet: quiet() });
  }

  function setSound(on: unknown): Answer {
    if (typeof on !== 'boolean') return refuse('bad-argument');
    S.sound = on;
    if (!on) {
      const rec = S.help.a ? S.attempts[S.help.a.idx] : undefined;
      if (rec) rec.sound_off = true;
      if (!S.facts.notes.includes('sound-off')) S.facts.notes.push('sound-off');
    }
    run(S.clock);
    return answer({ sound: on });
  }

  function progress(): Answer {
    if (!S.help.a || S.help.a.context !== 'finding') return refuse('not-finding');
    noteAction(true);
    run(S.clock);
    return answer({});
  }

  function askWay(where?: WhereNow): Answer {
    const way = wayGoal(where);
    return answer({ goal: way.goal, point: way.point });
  }

  function stages(): Record<Skill, Stage> {
    const done = (skill: Skill): Set<string> => {
      const set = new Set<string>();
      for (const a of S.attempts) if (a.skill === skill && a.outcome === 'done') set.add(`${a.template}:${a.numbers.home}+${a.numbers.waiting}`);
      return set;
    };
    const st = (skill: Skill): Stage => {
      const any = S.attempts.some((a) => a.skill === skill);
      if (!any) return 'none';
      return done(skill).size >= 2 ? 'supported' : 'encountered';
    };
    return { S1: st('S1'), S2: st('S2') };
  }

  function snapshot(): Snapshot {
    const perches: Snapshot['perches'] = [];
    for (let p = 1; p <= PERCH_COUNT; p++) perches.push({ perch: p, gearling: S.perch[p] ?? null, plate: plateOf(p), glow: glowOf(p) });
    const sp = S.speech.playing;
    return {
      version: VERSION,
      t: S.clock,
      phase: S.phase,
      sound: S.sound,
      away: S.away,
      quiet: quiet(),
      perches,
      gearlings: GEARLINGS.map((id) => ({ id, group: S.g[id].group, where: S.g[id].where, perch: S.g[id].perch, number: S.g[id].number, glint: S.g[id].glint, tick: S.g[id].tick })),
      line: lineNow(),
      apart: apartNow(),
      beside: besideNow(),
      fence: S.fence.slice(),
      following: GEARLINGS.filter((id) => S.g[id].where === 'following'),
      board: { shown: S.boardShown, marks: S.boardShown ? home() : 0, number: S.boardShown ? home() : 0, glow: S.boardGlow },
      cover: { down: S.cover.down, chalk5: S.cover.chalk5 },
      bar: { open: Boolean(S.told && S.told.open && !S.away), said: S.told ? S.told.said : null, set: S.told ? S.told.set : null },
      count: S.count && !countedEleven() ? { start: S.count.start, next: S.count.next } : null,
      help: {
        context: S.help.a ? S.help.a.context : null,
        level: S.help.level,
        offer: S.help.offer ? { level: S.help.offer.level, closes_at: S.help.offer.closesAt } : null,
        lasting: STEPS.filter((s) => LEVEL[s] >= LASTING_FROM && LEVEL[s] <= S.help.level),
        target: S.help.target,
        scaffold: S.help.scaffold.slice(),
      },
      speech: sp ? { speaker: sp.speaker, kind: sp.kind, n: sp.n, line: sp.line, ends_at: sp.endsAt } : null,
      found: S.found.slice(),
      stages: stages(),
      next_at: nextAt(),
    };
  }

  function record(): RoostRecord {
    const facts: Facts = JSON.parse(JSON.stringify(S.facts)) as Facts;
    facts.turns = JSON.parse(JSON.stringify(S.turnFacts)) as TurnFact[];
    facts.dawn = S.flags.dawnDone || S.dawnFacts.told !== null ? { counted_all: S.dawnFacts.counted === 3 && !S.dawnFacts.rafiCounted, told: S.dawnFacts.told, rafi_counted: S.dawnFacts.rafiCounted, walked_away: S.dawnFacts.walkedAway } : null;
    facts.patterns = facts.patterns.filter((p) => p.times >= 2);
    if (!S.sound && !facts.notes.includes('sound-off')) facts.notes.push('sound-off');
    if (S.seenCounts.includes('5+3c') && !facts.notes.includes('check-numbers-met-earlier')) facts.notes.push('check-numbers-met-earlier');
    return { attempts: JSON.parse(JSON.stringify(S.attempts)) as Attempt[], facts, stages: stages() };
  }

  // --- restore from a save ---------------------------------------------------------------------------------------

  /** Picks the lesson up from a save; answers the save as it was read, before anything here changed it. */
  function restore(raw: unknown): string {
    const sv = migrate(raw);
    const asRead = JSON.stringify(sv);
    for (let p = 1; p <= PERCH_COUNT; p++) S.perch[p] = sv.perches[p - 1] ?? null;
    for (const id of GEARLINGS) {
      const g = S.g[id];
      g.where = sv.where[id];
      g.perch = null;
      g.number = null;
      g.glint = false;
      g.tick = false;
    }
    for (let p = 1; p <= PERCH_COUNT; p++) {
      const id = S.perch[p];
      if (id) S.g[id].perch = p;
    }
    S.lineOrder = sv.lineOrder.slice();
    S.fence = GEARLINGS.filter((id) => S.g[id].where === 'fence');
    S.boardShown = sv.boardShown;
    S.cover = { ...sv.cover };
    S.found = sv.found.slice();
    S.flags = { ...sv.flags };
    S.example = sv.example;
    S.attempts = sv.attempts;
    for (const a of S.attempts) if (a.outcome === 'open' && a.template !== 'told') a.outcome = 'left';
    S.facts = sv.facts;
    S.turnFacts = sv.turnFacts;
    S.dawnFacts = sv.dawn;
    S.seenCounts = sv.seenCounts;
    S.help.lastSuccessLevel = { ...sv.helpMemory };
    picker = createPicker(bank, seed, sv.lines);
    if (!S.flags.reached) {
      setPhase('before');
      return asRead;
    }
    if (!S.flags.dawnDone && S.dawnFacts.told === null && !S.dawnFacts.walkedAway) {
      // closed during the dawn count, before the child told Rafi: it starts fresh, with Rafi's own ask (his board
      // is still blank, so there is nothing for a welcome back to say yet)
      S.dawnFacts = { counted: 0, last: 0, told: null, rafiCounted: false, walkedAway: false, recounted: 0 };
      setPhase('before');
      startBeat('reach');
      return asRead;
    }
    // where to pick up, after Rafi's welcome back (RL 11): the checkpoint the save holds. While he welcomes the
    // child, the roost shows that moment's cues: at the check, cues off (Codex's review: perches 6 to 10 glowed)
    let then: () => void;
    let phase: Phase = 'finding';
    const told = (which: SavedToldWhich): (() => void) => () => startBeat('resume-told', { which, tries: sv.told && sv.told.which === which ? sv.told.tries : [], release: sv.release?.which === which ? sv.release : null });
    if (!S.flags.dawnDone) {
      phase = 'dawn-after';
      then = () => startBeat('dawn-chalk', { right: S.dawnFacts.told === 3 });
    } else if (!S.flags.asked) then = () => startBeat('ask');
    else if (!S.flags.jolted) {
      if (S.flags.tenBell) then = () => startBeat('jolt');
      else if (S.facts.ten) {
        phase = 'bell';
        then = () => startBeat('bell', { chimeAt: S.clock });
      } else if (S.example) {
        phase = 'rafi-shows';
        then = () => startBeat('rafi-shows');
      } else if (home() === PERCH_COUNT) then = () => startBeat('reveal');
      else then = () => afterHomecomingOrAsk();
    } else if (!S.flags.checkSettled) {
      then = told('check');
      phase = 'check';
    } else if (S.fence.length > 0) then = () => startBeat('last-two-call');
    else if (!S.flags.lastTwoHome) {
      then = told('last-two');
      phase = 'last-two';
    } else if (!S.flags.lastTwoBell) {
      phase = 'last-two';
      then = () => startBeat('last-two-bell', { chimeAt: S.clock });
    } else if (!S.flags.thanked) then = () => startBeat('thanks');
    else {
      setPhase('done');
      S.ended = true;
      return asRead;
    }
    setPhase(phase);
    S.beat = { name: 'welcome-back', step: 0, wait: { at: S.clock }, data: { then } };
    return asRead;
  }

  const opened = options.save !== undefined ? restore(options.save) : null;
  // save() answers the last checkpoint: the one it opened from until the first save point, then the latest
  committed = opened ?? JSON.stringify(checkpoint());
  run(S.clock);

  return {
    advance,
    touchables: () => touchablesNow(),
    touch: (id: string, where?: WhereNow) => touch(id, where),
    reachRoost,
    follow,
    arrive,
    walkAway,
    walkBack,
    setQuiet,
    setSound,
    progress,
    askWay,
    snapshot,
    // the same checkpoint as the latest save event, at every moment (Codex's review: called mid-jolt it gave ten
    // perched and nobody in the line, and during the rings it dropped the release)
    save: () => JSON.parse(committed) as RoostSave,
    record,
  };
}

// ---------------------------------------------------------------------------------------------------------
// The fresh state and save versions
// ---------------------------------------------------------------------------------------------------------

function freshState(t: number, seed: string, sound: boolean, session: number, day: number): State {
  const g = {} as Record<GearlingId, G>;
  for (const id of GEARLINGS) g[id] = { id, group: groupOfId(id), where: 'lost', perch: null, number: null, glint: false, tick: false };
  const perch: (GearlingId | null)[] = [null];
  for (let p = 1; p <= PERCH_COUNT; p++) perch.push(null);
  HOME_AT_START.forEach((id, i) => {
    g[id].where = 'perch';
    g[id].perch = i + 1;
    perch[i + 1] = id;
  });
  return {
    clock: t,
    seed,
    sound,
    phase: 'before',
    g,
    perch,
    boardShown: false,
    boardGlow: false,
    cover: { down: false, chalk5: false, everDown: false },
    lineOrder: [],
    following: [],
    fence: [],
    found: [],
    flags: { reached: false, dawnDone: false, asked: false, rafiShown: false, firstTurnDone: false, gustDone: false, tenBell: false, jolted: false, checkSettled: false, lastTwoHome: false, lastTwoBell: false, thanked: false },
    count: null,
    countSeq: 0,
    turn: null,
    ten: null,
    told: null,
    release: null,
    hops: { active: null, queue: [], lastDoneAt: t },
    litThisCount: [],
    platesAllLit: false,
    greyPlates: [],
    speech: { playing: null, queue: [], lastEnd: null, tok: 0, seq: 0, endedAt: {} },
    engineQuiet: [],
    away: false,
    beat: null,
    timers: [],
    timerSeq: 0,
    help: { a: null, level: 0, offer: null, offerHeld: false, noOfferUntil: null, lastTapAt: null, lastOfferTakenAt: null, lastUnpromptedAt: null, lastSuccessLevel: { S1: 0, S2: 0 }, target: null, scaffold: [] },
    attempts: [],
    facts: { trips: [], dawn: null, rafi_example: null, turns: [], ten: null, check: null, last_two: null, help: [], patterns: [], notes: [] },
    turnFacts: [],
    example: null,
    dawnFacts: { counted: 0, last: 0, told: null, rafiCounted: false, walkedAway: false, recounted: 0 },
    dawnTaps: [],
    txn: null,
    lastRafiReactAt: null,
    seenCounts: [],
    session,
    day,
    visible: '',
    ended: false,
  };
}

function groupOfId(id: GearlingId): Group | 'home' {
  for (const g of GROUP_ORDER) if ((GROUPS[g] as readonly string[]).includes(id)) return g;
  return 'home';
}

/**
 * Reads the first playable format. Add migrations here when a shipped format changes (README).
 * Every field the lesson reads is checked, and the world in it must be one the lesson could have saved (Codex's
 * review: a save with one Gearling on two perches opened, and one with no `found` passed and then broke the
 * restore). Anything else is a SaveError, before any of it is used; the save given is never changed.
 */
export function migrate(raw: unknown): RoostSave {
  if (!isRecord(raw)) throw new SaveError('the roost save is not an object');
  if (raw['format'] !== SAVE_FORMAT) throw new SaveError('the roost save has an unknown format');
  const v = raw['v'];
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1) throw new SaveError('the roost save has no version');
  if (v > SAVE_VERSION) throw new SaveError(`the roost save is version ${v}, made by a newer copy of the game (this one reads up to ${SAVE_VERSION})`);
  if (v !== SAVE_VERSION) throw new SaveError(`the roost save is from an unsupported version (${v})`);

  try {
    const copy = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
    // Obsolete voice choices do not affect lesson progress.
    const lines = copy['lines'];
    if (isRecord(lines)) for (const [k, l] of Object.entries(lines)) if (typeof l !== 'string' || !(k.replace(/\.\d+$/, '') in LINE_KINDS)) delete lines[k];
    checkSave(copy);
    return copy as unknown as RoostSave;
  } catch (error) {
    if (error instanceof SaveError) throw error;
    throw new SaveError('the roost save could not be read');
  }
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

const SAVED_WHERE: readonly SavedWhere[] = ['perch', 'lost', 'line', 'apart', 'beside', 'fence'];
const FLAG_KEYS: readonly (keyof Flags)[] = ['reached', 'dawnDone', 'asked', 'rafiShown', 'firstTurnDone', 'gustDone', 'tenBell', 'jolted', 'checkSettled', 'lastTwoHome', 'lastTwoBell', 'thanked'];
const TOLD_RESULTS: readonly ToldResult[] = ['exact', 'too-few', 'too-many', 'nothing'];
const NOTES: readonly string[] = ['sound-off', 'cover-new-at-check', 'check-numbers-met-earlier', 'walked-away-at-dawn'];

/** Throws a SaveError naming the first thing in a save that the lesson can't use. */
function checkSave(s: Record<string, unknown>): void {
  const bad = (what: string): never => {
    throw new SaveError(`the roost save ${what}`);
  };
  const isInt = (n: unknown, lo = 0, hi = Number.MAX_SAFE_INTEGER): n is number => Number.isSafeInteger(n) && (n as number) >= lo && (n as number) <= hi;
  const isGid = (id: unknown): id is GearlingId => typeof id === 'string' && (GEARLINGS as readonly string[]).includes(id);
  const isGroup = (g: unknown): g is Group => typeof g === 'string' && (GROUP_ORDER as readonly string[]).includes(g);
  const isCode = (c: unknown): boolean => typeof c === 'string' && (CODES as readonly string[]).includes(c);
  const isStep = (c: unknown): boolean => typeof c === 'string' && (STEPS as readonly string[]).includes(c);
  const list = (k: string, from: Record<string, unknown> = s): unknown[] => {
    const a = from[k];
    if (!Array.isArray(a)) bad(`has no ${k}`);
    return a as unknown[];
  };
  const obj = (k: string, from: Record<string, unknown> = s): Record<string, unknown> => {
    const o = from[k];
    if (!isRecord(o)) bad(`has no ${k}`);
    return o as Record<string, unknown>;
  };
  const objOrNull = (k: string, from: Record<string, unknown>): Record<string, unknown> | null => {
    const o = from[k];
    if (o === null) return null;
    if (!isRecord(o)) bad(`has a ${k} that is neither empty nor a record`);
    return o as Record<string, unknown>;
  };
  const flag = (o: Record<string, unknown>, k: string, what: string): boolean => {
    if (typeof o[k] !== 'boolean') bad(`has a ${what}.${k} that is not true or false`);
    return o[k] as boolean;
  };
  if (typeof s['lesson'] !== 'string') bad('has no lesson version');

  // the world: perches from 1 up, every Gearling in exactly one place
  const perches = list('perches');
  if (perches.length !== PERCH_COUNT) bad(`has ${perches.length} perches, not ${PERCH_COUNT}`);
  const onPerch = new Set<GearlingId>();
  let home = 0;
  for (let p = 0; p < PERCH_COUNT; p++) {
    const id = perches[p];
    if (id === null) continue;
    if (!isGid(id)) bad(`has something unknown on perch ${p + 1}`);
    if (onPerch.has(id as GearlingId)) bad(`has ${String(id)} on two perches`);
    onPerch.add(id as GearlingId);
    if (p !== home) bad(`has perch ${p + 1} full with perch ${home + 1} empty (they fill from 1 up)`);
    home++;
  }
  for (let i = 0; i < HOME_AT_START.length; i++) if (perches[i] !== HOME_AT_START[i]) bad(`has perch ${i + 1} without the Gearling that was home at dawn`);
  const where = obj('where');
  for (const k of Object.keys(where)) if (!isGid(k)) bad(`places an unknown Gearling, ${k}`);
  const at = (id: GearlingId): SavedWhere => where[id] as SavedWhere;
  for (const id of GEARLINGS) {
    const w = where[id];
    if (typeof w !== 'string' || !(SAVED_WHERE as readonly string[]).includes(w)) bad(`has ${id} somewhere that doesn't exist (${String(w)})`);
    if ((w === 'perch') !== onPerch.has(id)) bad(`has ${id} ${w === 'perch' ? 'saved on a perch but on none' : `on a perch but saved as ${String(w)}`}`);
    if (groupOfId(id) === 'home' && w !== 'perch') bad(`has ${id}, home since dawn, off its perch`);
  }
  const order = list('lineOrder');
  const seen = new Set<string>();
  for (const id of order) {
    if (!isGid(id)) bad(`has an unknown Gearling in the line's order`);
    if (seen.has(id as string)) bad(`has ${String(id)} twice in the line's order`);
    seen.add(id as string);
    const w = at(id as GearlingId);
    if (w !== 'line' && w !== 'apart' && w !== 'beside') bad(`has ${String(id)} in the line's order but ${w}`);
  }
  for (const id of GEARLINGS) {
    const w = at(id);
    if ((w === 'line' || w === 'apart' || w === 'beside') && !seen.has(id)) bad(`has ${id} ${w === 'line' ? 'in the line' : `waiting ${w}`} but not in the line's order`);
  }
  const count = (w: SavedWhere): number => GEARLINGS.filter((id) => at(id) === w).length;
  const line = count('line');
  const fence = count('fence');

  // the story so far, in its order
  const flags = obj('flags');
  for (const k of FLAG_KEYS) flag(flags, k, 'flags');
  const f = flags as unknown as Flags;
  const chain: [boolean, boolean, string][] = [
    [f.dawnDone, f.reached, 'the dawn count done before the roost was reached'],
    [f.asked, f.dawnDone, 'Rafi asked before the dawn count was done'],
    [f.rafiShown, f.asked, "Rafi's example before he asked"],
    [f.firstTurnDone, f.rafiShown, "the child's first turn before Rafi's example"],
    [f.gustDone, f.asked, 'the gust before Rafi asked'],
    [f.tenBell, f.asked, 'the bell of ten before Rafi asked'],
    [f.jolted, f.tenBell, 'the jolt before the bell of ten'],
    [f.checkSettled, f.jolted, 'the check settled before the jolt'],
    [f.lastTwoHome, f.checkSettled, 'the last two home before the check'],
    [f.lastTwoBell, f.lastTwoHome, 'the final bell before the last two are home'],
    [f.thanked, f.lastTwoBell, 'the thanks before the final bell'],
  ];
  for (const [later, earlier, what] of chain) if (later && !earlier) bad(`has ${what}`);
  if (typeof s['boardShown'] !== 'boolean') bad('has no boardShown');
  if ((s['boardShown'] as boolean) !== f.dawnDone) bad(f.dawnDone ? "has the dawn count done and Rafi's board blank" : 'has the board chalked before the dawn count');
  const cover = obj('cover');
  for (const k of ['down', 'chalk5', 'everDown']) flag(cover, k, 'cover');
  if ((cover['down'] as boolean) && !(cover['everDown'] as boolean)) bad('has the cover down but never down');
  const found = list('found');
  if (new Set(found).size !== found.length || !found.every(isGroup)) bad('has a found list that is not the groups, once each');

  // the world each moment of the story allows (RL 5 and 11)
  if (!f.asked && (line > 0 || count('apart') > 0)) bad('has Gearlings in the line before Rafi asked');
  if (f.asked && count('beside') > 0) bad('has Gearlings waiting beside after Rafi asked');
  if (!f.jolted && fence > 0) bad('has Gearlings at the fence before the jolt');
  if (f.tenBell && GEARLINGS.some((id) => ['lost', 'apart', 'beside'].includes(at(id)))) bad('has Gearlings still out after the bell of ten');
  if (f.tenBell && !f.jolted && home !== PERCH_COUNT) bad('has the bell of ten with the roost not full');
  if (f.jolted && !f.checkSettled && (fence !== 2 || line < 1 || home + line !== 8)) bad(`has the check open with ${home} home, ${line} in the line and ${fence} at the fence (it is 5 and 3, with 2 watching)`);
  if (f.checkSettled && !f.lastTwoHome) {
    const ok = fence === 2 ? home === 8 && line === 0 : fence === 0 && line >= 1 && home + line === PERCH_COUNT;
    if (!ok) bad(`has the last two with ${home} home, ${line} in the line and ${fence} at the fence`);
  }
  if (f.lastTwoHome && home !== PERCH_COUNT) bad('has the last two home with the roost not full');

  // the open told count and rings that were playing
  const told = objOrNull('told', s);
  if (told) {
    const which = told['which'];
    if (which !== 'check' && which !== 'last-two') bad('has a told count that is neither the check nor the last two');
    if (which === 'check' && !(f.jolted && !f.checkSettled)) bad('has the check open outside the check');
    if (which === 'last-two' && !(f.checkSettled && fence === 0 && !f.lastTwoHome)) bad('has the last two open outside the last two');
    for (const t of list('tries', told)) {
      if (!isRecord(t) || !isInt(t['n'], 1, PERCH_COUNT) || !TOLD_RESULTS.includes(t['result'] as ToldResult) || !Array.isArray(t['codes']) || !t['codes'].every(isCode) || !isInt(t['help'], 0, 6)) bad('has a told try it cannot read');
    }
  }
  const rel = objOrNull('release', s);
  if (rel) {
    const which = rel['which'];
    if (!isInt(rel['n'], 1, PERCH_COUNT)) bad('has rings for a number not on the bar');
    if (!told || told['which'] !== which) bad('has rings playing for a question that is not open');
    if (rel['sub'] !== null && (!isGid(rel['sub']) || rel['sub'] !== order.find(id => where[id as GearlingId] === 'line') || rel['n'] === home + line)) {
      bad("has a one-at-a-time ring that doesn't match the line and answer");
    }
    if (rel['scaffold'] !== null && (rel['sub'] === null || (rel['scaffold'] !== 'covered' && rel['scaffold'] !== 'visible'))) {
      bad('has an unreadable one-at-a-time scaffold');
    }
  }

  // the record
  for (const a of list('attempts')) {
    if (!isRecord(a)) bad('has an attempt that is not a record');
    const r = a as Record<string, unknown>;
    if (typeof r['id'] !== 'string' || !['count-all', 'find', 'count-on-taps', 'told'].includes(r['template'] as string) || !['done', 'open', 'left'].includes(r['outcome'] as string)) bad('has an attempt it cannot read');
    if (r['skill'] !== null && r['skill'] !== 'S1' && r['skill'] !== 'S2') bad(`has an attempt (${String(r['id'])}) with an unknown skill`);
    const nums = r['numbers'];
    if (!isRecord(nums) || !isInt(nums['home']) || !isInt(nums['waiting']) || !isInt(nums['fence']) || typeof nums['covered'] !== 'boolean') bad(`has an attempt (${String(r['id'])}) without its numbers`);
    if (!isInt(r['tries']) || !isInt(r['highest_help'], 0, 6) || !Array.isArray(r['help_steps']) || !r['help_steps'].every(isStep) || !Array.isArray(r['codes']) || !r['codes'].every(isCode)) bad(`has an attempt (${String(r['id'])}) it cannot read`);
    if (r['first_plan'] !== null && !isInt(r['first_plan'], 1, PERCH_COUNT)) bad(`has an attempt (${String(r['id'])}) with a first answer not on the bar`);
    for (const k of ['long_pause', 'sound_off', 'plan']) if (typeof r[k] !== 'boolean') bad(`has an attempt (${String(r['id'])}) without ${k}`);
  }
  const facts = obj('facts');
  for (const k of ['trips', 'turns', 'help', 'patterns', 'notes']) list(k, facts);
  for (const k of ['dawn', 'rafi_example', 'ten', 'check', 'last_two']) objOrNull(k, facts);
  for (const t of list('trips', facts)) if (!isRecord(t) || !Array.isArray(t['groups']) || !t['groups'].every(isGroup) || !isInt(t['count'], 1, 7)) bad('has a trip it cannot read');
  if (!list('notes', facts).every((n) => typeof n === 'string' && NOTES.includes(n))) bad('has a note it cannot read');
  for (const p of list('patterns', facts)) if (!isRecord(p) || !isCode(p['code']) || !isInt(p['times'], 1)) bad('has a pattern it cannot read');
  for (const h of list('help', facts)) if (!isRecord(h) || !isStep(h['step']) || !isInt(h['times'], 1)) bad('has a help fact it cannot read');
  const ex = objOrNull('rafi_example', facts);
  if (ex && (!isInt(ex['from'], 3, 9) || !isInt(ex['newcomers'], 1, 2))) bad("has Rafi's example in numbers it cannot read");
  if (f.rafiShown !== (ex !== null)) bad("has Rafi's example and its record at different stages");
  const example = objOrNull('example', s);
  if (example) {
    const ids = list('ids', example);
    const landed = example['landed'];
    const from = example['from'];
    if (!f.asked || f.gustDone || from !== HOME_AT_START.length || !isInt(landed, 0, ids.length) ||
        !isInt(ids.length, 1, 2) || new Set(ids).size !== ids.length || !ids.every(isGid)) {
      return bad("has a worked example that cannot be shown");
    }
    const waiting = order.filter(id => at(id as GearlingId) === 'line');
    if (home !== from + landed || f.rafiShown !== (landed === ids.length) ||
        (ex && (ex['from'] !== from || ex['newcomers'] !== ids.length)) ||
        !ids.slice(0, landed).every((id, i) => id === perches[from + i]) ||
        !ids.slice(landed).every((id, i) => id === waiting[i])) {
      bad("has a worked example that disagrees with the landings or the line");
    }
  } else if (!f.rafiShown && home > HOME_AT_START.length) bad("has new landings without Rafi's worked example");

  const ten = objOrNull('ten', facts);
  const countedTen = (s['attempts'] as Attempt[]).some(a => a.id === 'roost.ten' && a.outcome === 'done');
  if (countedTen !== (ten !== null) || (f.tenBell && !countedTen) ||
      (countedTen && !f.jolted && (home !== PERCH_COUNT || !f.rafiShown))) bad('has a bell that disagrees with the count of ten');
  if (ten && (!['bell', 'skip', 'double'].includes(ten['first'] as string) || !isInt(ten['tries'], 1) ||
      (ten['help'] !== null && !isStep(ten['help'])))) bad('has an unreadable record of the count of ten');
  const check = objOrNull('check', facts);
  if (check && (!isInt(check['tries']) || (check['first'] !== null && !isInt(check['first'], 1, PERCH_COUNT)))) bad("has the check's facts in numbers it cannot read");
  const lastTwo = objOrNull('last_two', facts);
  if (lastTwo && (!isInt(lastTwo['tries']) || (lastTwo['first'] !== null && !isInt(lastTwo['first'], 1, PERCH_COUNT)))) bad("has the last two's facts in numbers it cannot read");
  // A question, its attempt, and the family record describe the same original plan.
  // A retry can change the latest answer but never the first one.
  for (const which of ['check', 'last-two'] as const) {
    const isCheck = which === 'check';
    const attempts = (s['attempts'] as Attempt[]).filter(a => a.id === `roost.${which}`);
    const attempt = attempts[0];
    const family = isCheck ? check : lastTwo;
    const settled = isCheck ? f.checkSettled : f.lastTwoHome;
    const open = told?.['which'] === which;
    if (!attempt) {
      if (open || settled || family) bad(`has a ${which} question with no attempt`);
      continue;
    }
    const start = isCheck ? 5 : 8;
    const waiting = isCheck ? 3 : 2;
    if (attempts.length !== 1 || attempt.template !== 'told' || !attempt.plan ||
        attempt.numbers.home !== start || attempt.numbers.waiting !== waiting || attempt.numbers.fence !== (isCheck ? 2 : 0) ||
        attempt.outcome !== (settled ? 'done' : 'open') || open === settled) {
      bad(`has a ${which} attempt that disagrees with its question`);
    }
    if (attempt.tries === 0) {
      if (family !== null || attempt.first_plan !== null || attempt.first_result !== null || settled) bad(`has an unanswered ${which} with recorded evidence`);
    } else {
      if (!family || attempt.first_plan === null || family['first'] !== attempt.first_plan || family['tries'] !== attempt.tries ||
          !TOLD_RESULTS.includes(attempt.first_result as ToldResult)) bad(`has contradictory first answers or try counts for ${which}`);
      // The first five-plus-three question always runs without assistance.
      if (isCheck && (family?.['first_result'] !== attempt.first_result ||
          releasePlan(start, waiting, attempt.first_plan as number).result !== attempt.first_result)) bad('has a contradictory first check result');
    }
    if (open) {
      const tries = told['tries'] as ToldTry[];
      const first = tries[0];
      if (attempt.tries !== tries.length || attempt.first_plan !== (first?.n ?? null) ||
          attempt.first_result !== (first?.result ?? null)) bad(`has a ${which} answer history that disagrees with its attempt`);
    }
  }

  if (rel && told) {
    const latest = (told['tries'] as ToldTry[]).at(-1);
    const n = rel['n'] as number;
    const oneAtATime = rel['sub'] !== null;
    const callable = oneAtATime ? 1 : line;
    const codes = toldCodes('told', home, callable, oneAtATime ? 0 : fence, n);
    if (!latest || (oneAtATime && latest.help < LEVEL.steps) || latest.n !== n || latest.result !== releasePlan(home, callable, n).result ||
        latest.codes.length !== codes.length || !codes.every((code, i) => latest.codes[i] === code)) {
      bad("has pending rings that disagree with the answer or its result");
    }
  }
  for (const t of list('turnFacts')) {
    if (!isRecord(t) || !isInt(t['start'], 3, 9) || !isInt(t['waiting'], 1, 7) || typeof t['covered'] !== 'boolean' || !Array.isArray(t['codes']) || !t['codes'].every(isCode)) bad('has a turn it cannot read');
  }
  const dawn = obj('dawn');
  if (!isInt(dawn['counted'], 0, 3) || !isInt(dawn['last'], 0, 11) || (dawn['told'] !== null && !isInt(dawn['told'], 1, PERCH_COUNT))) bad("has the dawn count's numbers in a form it cannot read");
  flag(dawn, 'rafiCounted', 'dawn');
  flag(dawn, 'walkedAway', 'dawn');
  const needsRecount = dawn['walkedAway'] || (dawn['told'] !== null && dawn['told'] !== 3);
  if (!isInt(dawn['recounted'], 0, needsRecount ? HOME_AT_START.length : 0) ||
      (f.dawnDone && needsRecount && dawn['recounted'] !== HOME_AT_START.length)) bad("has an unreadable dawn recount");
  if (f.dawnDone && dawn['told'] === null && !(dawn['walkedAway'] as boolean)) bad('has the dawn count done with no number told');
  if (!list('seenCounts').every((c) => typeof c === 'string')) bad('has a seen count it cannot read');
  const mem = obj('helpMemory');
  if (!isInt(mem['S1'], 0, 6) || !isInt(mem['S2'], 0, 6)) bad('has a help memory it cannot read');
  obj('lines');
}

export { TOP_ROW };
