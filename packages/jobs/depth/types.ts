// Length coordinates are measured in block widths. The bolt is an absolute coordinate.
export type Skill = 'ME1' | 'ME2' | 'CN1' | 'AS1' | 'AM1' | 'EQ1' | 'EQ2';
export type LengthMode =
  'order' | 'numeral-order' | 'fit' | 'stick' | 'blocks' | 'squares' | 'numeral' | 'gauge';
export type BalanceMode = 'show' | 'weights' | 'sack' | 'slate' | 'missing';
export type Slip =
  | 'ends-not-lined-up'
  | 'stick-off-bolt'
  | 'gap'
  | 'overlap'
  | 'middle'
  | 'wavy'
  | 'mixed-units'
  | 'counting-slip'
  | 'counted-the-start'
  | 'answer-comes-next'
  | 'total-first'
  | 'too-short'
  | 'too-long'
  | 'unknown';
export type Fit = 'too-short' | 'fits' | 'too-long';
export type Help = 'world' | 'attention' | 'strategy' | 'scaffold' | 'steps' | 'together';
export type Strategy = 'touched-every-block' | 'counted-on' | 'set-at-once';
export type Expression = readonly (number | '?')[]; // Signed terms. A negative weight means subtraction on the slate.
export type Piece = { id: string; start: number; length: number };
export type Block = { id: string; x: number; y: number };
export type RackPosition = { id: string; start: number };
export type Plan =
  | { move: 'numeral-order'; values: readonly number[] }
  | { move: 'order'; rack: readonly RackPosition[] }
  | { move: 'fit'; piece: string }
  | { move: 'stick'; start: number; collar: number; piece: string }
  | { move: 'blocks'; blocks: readonly Block[]; dial: number }
  | { move: 'dial'; dial: number }
  | { move: 'load'; weights: readonly number[] }
  | { move: 'call'; claim: boolean }
  | { move: 'show' };

export type Span = { bolt: number; end: number };
export type Length = { kind: 'length' } & (
  | { mode: 'numeral-order'; numerals: readonly number[] }
  | { mode: 'order'; pieces: readonly Piece[] }
  | ({ mode: 'fit' | 'stick'; pieces: readonly Piece[] } & Span)
  | ({ mode: 'blocks'; units: readonly { id: string; size: number }[] } & Span)
  | { mode: 'squares'; squares: readonly string[] }
  | { mode: 'numeral'; numeral: number }
  | { mode: 'gauge'; inPlace: number; found: number }
);
export type Balance = { kind: 'balance'; mode: BalanceMode; left: Expression; right: Expression };
export type Problem = Length | Balance;
export type Key = number | boolean | readonly string[] | readonly number[];
export interface Visit {
  id: string;
  mission: string;
  storyTime: string;
  mixed: boolean;
  rounds: readonly (string | { template: string; context: string; heldOut: 'context' | 'numerals' })[];
}
export interface Round {
  template: string;
  level: string;
  task: string;
  context: string;
  skill: Skill;
  graded: boolean;
  check: boolean;
  heldOut: 'context' | 'numerals' | null;
  optional: boolean;
  brace: boolean;
  problem: Problem;
}
// Keys and diagnostic metadata are separate from the round given to the player or the blind solver.
export interface Item {
  round: Round;
  key: Key;
  slips: readonly Slip[];
}
export type World =
  | { kind: 'number-order'; values: readonly number[] }
  | { kind: 'rack'; rack: readonly RackPosition[]; reaches: boolean }
  | {
      kind: 'brace';
      fit: Fit;
      length: number;
      measured: number | null;
      start: number | null;
      collar: number | null;
    }
  | { kind: 'cut'; fit: Fit; length: number; blocks: readonly Block[]; daylight: boolean }
  | { kind: 'gauge'; set: number; lamps: number }
  | { kind: 'pans'; left: number; right: number; down: 'left' | 'right' | 'level'; notches: number };
export interface Result {
  correct: boolean;
  slips: readonly Slip[];
  world: World;
}
export const defaultSwitches = Object.freeze({
  moveEvidence: false,
  recordStrategy: false,
  repeatedSlipSideMission: false,
  mixedSecureCheck: false,
});
export type Switches = { [K in keyof typeof defaultSwitches]: boolean };
export interface Sitting {
  session: number;
  realMs: number;
}
export const hours = (hours: number): number => hours * 3_600_000;

export function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

export function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
