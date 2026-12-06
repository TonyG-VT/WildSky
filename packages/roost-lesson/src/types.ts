// The lesson's public shapes: what the game passes in, what each call answers, the events it sends to the 3D
// side, the snapshot of what should be on screen, the save section and the record. Plain JSON everywhere.

import type { Code, EventType, GearlingId, Group, LineKindId, Skill, Stage, Step } from './data.ts';
import type { LineBank } from './lines.ts';
import type { HopOutcome, Start, ToldResult } from './rules.ts';

export type Phase =
  | 'before'
  | 'dawn-count'
  | 'dawn-tell'
  | 'dawn-after'
  | 'ask'
  | 'finding'
  | 'lineup'
  | 'rafi-shows'
  | 'turn'
  | 'gust'
  | 'reveal'
  | 'ten'
  | 'bell'
  | 'jolt'
  | 'check'
  | 'last-two-call'
  | 'last-two'
  | 'thanks'
  | 'done';

export type Speaker = 'rafi' | 'tassel' | 'skywright';
export type Where = 'perch' | 'lost' | 'following' | 'beside' | 'line' | 'apart' | 'hop' | 'fence';
export type Context = 'dawn' | 'finding' | 'turn' | 'ten' | 'told';
export type ToldWhich = 'dawn' | 'check' | 'last-two';

export interface XZ {
  x: number;
  z: number;
}

/** Optional positions (whole mm, anchor.roost's frame), for "the nearest" in help and the way (CORE askWay). */
export interface Places {
  roost: XZ;
  trellis_bottom: XZ;
  /** perch 1 to 10 in fill order */
  perches: XZ[];
}

/** Where the child and the lost runaways are, passed with a Tassel tap or askWay (CORE's `where`). */
export interface WhereNow {
  player: { x: number; z: number; on: 'ground' | 'roof' | 'trellis' };
  lost: Partial<Record<GearlingId, XZ>>;
}

export interface LessonOptions {
  /** the game clock when the lesson is made, whole ms (default 0) */
  t?: number;
  /** names the line-variant order (default "roost"); never the time */
  seed?: string;
  /** the game's own sound is on (the direction: off, at zero, or unable to start counts as off) */
  sound?: boolean;
  /** recordings and their lengths; default: stand-ins (lines.ts) */
  lines?: LineBank;
  places?: Places;
  /** a save section to pick up from (sections.roost in the shell's save) */
  save?: unknown;
  session?: number;
  day?: number;
  onEvent?: (e: LessonEvent) => void;
}

/** Values a shell save section can store. */
export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };

export type LessonEvent = {
  at: number;
  [k: string]: unknown;
} & (
  | { type: 'save'; reason: string; data: Json }
  | { type: Exclude<EventType, 'save'> }
);

export type Answer = { ok: true; events: LessonEvent[]; [k: string]: unknown } | { ok: false; refused: string; events: LessonEvent[] };

export interface Touchable {
  id: string;
  does: 'count' | 'start' | 'tick' | 'say' | 'set' | 'pull' | 'sway' | 'chirp' | 'help' | 'look';
}

export interface Snapshot {
  version: string;
  t: number;
  phase: Phase;
  sound: boolean;
  away: boolean;
  quiet: boolean;
  perches: { perch: number; gearling: GearlingId | null; plate: 'dark' | 'lit' | 'grey'; glow: boolean }[];
  gearlings: { id: GearlingId; group: Group | 'home'; where: Where; perch: number | null; number: number | null; glint: boolean; tick: boolean }[];
  line: GearlingId[];
  apart: GearlingId[];
  beside: GearlingId[];
  fence: GearlingId[];
  following: GearlingId[];
  board: { shown: boolean; marks: number; number: number; glow: boolean };
  cover: { down: boolean; chalk5: boolean };
  bar: { open: boolean; said: number | null; set: number | null };
  count: { start: Start; next: number } | null;
  help: {
    context: Context | null;
    level: number;
    offer: { level: number; closes_at: number } | null;
    lasting: Step[];
    target: string | null;
    scaffold: string[];
  };
  speech: { speaker: Speaker; kind: LineKindId; n: number | null; line: string; ends_at: number | null } | null;
  found: Group[];
  stages: Record<Skill, Stage>;
  next_at: number | null;
}

export interface Attempt {
  id: string;
  skill: Skill | null;
  mission: 'roost';
  template: 'count-all' | 'find' | 'count-on-taps' | 'told';
  seed: null;
  numbers: { home: number; waiting: number; fence: number; covered: boolean };
  representation: string;
  cues: 'on' | 'off';
  plan: boolean;
  first_plan: number | null;
  first_result: string | null;
  outcome: 'done' | 'open' | 'left';
  credit: null;
  highest_help: number;
  help_steps: Step[];
  codes: Code[];
  suspected: null;
  strategy_seen: null;
  strategy_tapped: null;
  long_pause: boolean;
  tries: number;
  sound_off: boolean;
  day: number;
  session: number;
}

export interface TurnFact {
  start: number;
  waiting: number;
  covered: boolean;
  mode: 'with-help' | 'alone';
  first: 'all-landed' | HopOutcome;
  first_code: Code | null;
  fixed: 'no-help' | 'with-help' | null;
  help: Step | null;
  codes: Code[];
}

export interface Facts {
  trips: { groups: Group[]; count: number }[];
  dawn: { counted_all: boolean; told: number | null; rafi_counted: boolean; walked_away: boolean } | null;
  rafi_example: { from: number; newcomers: number } | null;
  turns: TurnFact[];
  ten: { first: 'bell' | 'skip' | 'double'; tries: number; help: Step | null } | null;
  check: { first: number | null; first_result: ToldResult | null; help_before_first: 'none'; tries: number; help: Step | null; cover_new: boolean } | null;
  last_two: { first: number | null; tries: number } | null;
  help: { context: Context; step: Step; times: number }[];
  patterns: { code: Code; times: number }[];
  notes: ('sound-off' | 'cover-new-at-check' | 'check-numbers-met-earlier' | 'walked-away-at-dawn')[];
}

export interface RoostRecord {
  attempts: Attempt[];
  facts: Facts;
  stages: Record<Skill, Stage>;
}
