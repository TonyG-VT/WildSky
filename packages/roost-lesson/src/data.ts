// The roost lesson's numbers, ids and words for the 3D side, as data. Nothing here runs; lesson.ts reads it.
//
// Sources, in the order they win (the lesson job's brief):
//   DP7  = the demo design, part 7 (aetherwild/docs/superpowers/specs/2026-12-05-playable-demo-design.md)
//   RL   = the merged lesson design (~/ai-runs/aetherwild-demo/design-2026-12-05/roost-lesson.md), section numbers
//   C    = the slice contract (aetherwild/docs/slice/contract.yaml 1.4.1)
//   KIT  = kit/m1-roost.yaml 1.0.0 (its build-off choices, BOC-n): test choices, "tune them in play"
//   CORE = kit/roost-core 1.0.0 (its help clock's numbers, src/real-game.ts)
// A value marked "Claude's call" is a working value nothing settles; it is tuned in play, never a rule.

/** The ten Gearlings, in id order (KIT gearlings.who_is_where; their names wait for the cast picture). */
export const GEARLINGS = [
  'gearling.01',
  'gearling.02',
  'gearling.03',
  'gearling.04',
  'gearling.05',
  'gearling.06',
  'gearling.07',
  'gearling.08',
  'gearling.09',
  'gearling.10',
] as const;
export type GearlingId = (typeof GEARLINGS)[number];

/** The runaway groups and the three home at dawn (C missions.roost.numbers; KIT who_is_where). */
export const HOME_AT_START: readonly GearlingId[] = ['gearling.01', 'gearling.02', 'gearling.03'];
export const GROUPS = {
  roof: ['gearling.04', 'gearling.05'],
  barrel: ['gearling.06'],
  'long-grass': ['gearling.07', 'gearling.08', 'gearling.09', 'gearling.10'],
} as const satisfies Record<string, readonly GearlingId[]>;
export type Group = keyof typeof GROUPS;
/** The groups in their tie order (CORE RUNAWAY_GROUPS). */
export const GROUP_ORDER: readonly Group[] = ['roof', 'barrel', 'long-grass'];

/** Perches 1 to 10 in fill order: the top row 1 to 5 left to right, then the bottom row 6 to 10 (C roost-order). */
export const PERCH_COUNT = 10;
export const TOP_ROW: readonly number[] = [1, 2, 3, 4, 5];
export const BOTTOM_ROW: readonly number[] = [6, 7, 8, 9, 10];

/** What the board, the cover and the bell bar are called as things to tap (the input layer's ids). */
export const TOUCH_IDS = {
  board: 'board',
  cover5: 'cover.5',
  cover: 'cover',
  bar: 'bar',
  tassel: 'tassel',
  bell: (n: number): string => `bell.${n}`,
} as const;

/** Whole milliseconds of the game clock. */
export const TIMES = {
  // Gearlings (KIT BOC-35: 1.5 s from setting off to landing, however it moves)
  hopMs: 1500,
  /** After a bump, the tumble back to the line (Claude's call). */
  bumpBackMs: 1200,
  /** At a gap: looking down at the empty perch below, then the hop back (Claude's call). */
  gapPeekMs: 800,
  gapBackMs: 1000,
  /** No perch for that number: the hop back (Claude's call). */
  noPerchBackMs: 1000,
  /** Followers hop into the line in front of the roost (Claude's call). */
  lineUpMs: 1500,
  /** How long a counting chime keeps the count "in progress" after a tap in the count of ten (Claude's call). */
  chimeMs: 700,
  // The bell of ten (RL beat 10; KIT BOC-48: the bell 0.8 s after chime ten, the cheer 1 s after the bell)
  bellAfterChimeTenMs: 800,
  cheerAfterBellMs: 1000,
  /** The plates light 1 to 10 in fill order after the bell (Claude's call). */
  platesLightStepMs: 150,
  /** The count of ten: one key left unlit and no tap for about 3 s, and it wiggles (RL 8.2). */
  skipWiggleMs: 3000,
  /** The count of ten's replay after a double: each tap flashes (Claude's call). */
  replayStepMs: 400,
  // Told counts: the bell bar rings one perch at a time; a ring calls the first waiting Gearling (RL 4.3)
  /** After a landing, the next ring (Claude's call). */
  ringGapMs: 300,
  /** A ring that calls nobody: its plate's grey stutter (Claude's call). */
  hollowRingMs: 900,
  // Speech pacing (the user's approved pacing for Riverheart: about a second between speakers, never back to back)
  speakerGapMs: 1000,
  sameSpeakerGapMs: 300,
  /** The Skywright's own counting numbers follow the line before them closely (Claude's call). */
  countWordGapMs: 150,
  /** Rafi reacts to what the roost did about a second later (RL 8, step 2). */
  reactionDelayMs: 1000,
  // Story beats (RL section 5)
  gustMs: 7000, // 6 to 8 s
  coverPullMs: 2000,
  /** The jolt: the bottom row's five hop down one after another (Claude's call). */
  joltLurchMs: 1200,
  joltHopDownGapMs: 700,
  fenceTrotMs: 2000,
  lastTwoTrotMs: 2000,
  /** The thanks waits this long after the bell before the jolt ("a few seconds after the cheer", RL beat 11). */
  joltAfterCheerMs: 3000,
  /** Rafi lifts the cover for a try again (Claude's call). */
  coverLiftMs: 1500,
  /** Rafi counts the home ones himself (dawn, cardinal hint): one touch per Gearling (Claude's call). */
  rafiTouchMs: 700,
} as const;

/**
 * Tassel's help clock (C tassel.timings and help_rules; CORE TIMINGS_MS): no cue for the first 8 s after a new
 * problem appears; stuck is 20 s with no progress or two misses in a row; an offer that nobody takes closes
 * after 10 s; after a declined offer, 90 s of quiet; asked-for help climbs one step per tap, at least 4 s
 * apart; at most one unprompted line every 30 s; Tassel ties its thinking knot 8 s into a told question.
 */
export const HELP_TIMES = {
  firstCueMs: 8000,
  stuckMs: 20000,
  stuckMisses: 2,
  offerOpenMs: 10000,
  declinedQuietMs: 90000,
  tapGapMs: 4000,
  unpromptedLineGapMs: 30000,
  knotMs: 8000,
} as const;

/** The record's rough "paused a long time" flag (C speed-never-counts): Claude's call, never shown as a time. */
export const LONG_PAUSE_MS = 60000;

/** The help ladder (C tassel.ladder). Attention and strategy play once; scaffold, steps and together last (CORE LEVELS). */
export const STEPS = ['world', 'attention', 'strategy', 'scaffold', 'steps', 'together'] as const;
export type Step = (typeof STEPS)[number];
export const LEVEL: Record<Step, number> = { world: 1, attention: 2, strategy: 3, scaffold: 4, steps: 5, together: 6 };
export const LASTING_FROM = 4;

/**
 * The named mistakes the record uses (RL 8 and appendix A). Seven are ids from the library's rh-math-rules
 * 1.0.0 (files/mistakes.ts, MISTAKE_IDS), read, not copied; CNT-OVER is the contract's code; the last two
 * are lesson-arc's proposed ids (the second a guess, not seen in children yet).
 */
export const CODES = [
  'forgot-the-start',
  'said-the-start',
  'counted-the-start',
  'missed-one',
  'double-counted',
  'skipped-a-number',
  'used-the-total',
  'CNT-OVER',
  'left-out-the-hidden',
  'left-out-the-ones-in-view',
  'unknown',
] as const;
export type Code = (typeof CODES)[number];
/** The contract's own codes for the library ids that have one (C errors), for the record. */
export const CONTRACT_CODE: Partial<Record<Code, string>> = {
  'missed-one': 'CNT-SKIP',
  'double-counted': 'CNT-DOUBLE',
  'counted-the-start': 'CNTON-START',
  'said-the-start': 'OP-GIVEN',
  'CNT-OVER': 'CNT-OVER',
};

/** The skills (C skills): S1 count to 20, S2 count on and back. Never graded at the roost: encountered and supported only. */
export type Skill = 'S1' | 'S2';
export const STAGES = ['none', 'encountered', 'supported'] as const;
export type Stage = (typeof STAGES)[number];

/**
 * Every line kind the lesson asks for: who says it, whether it carries a number (each number its own whole
 * recording, C "voiced whole with its numbers"), and its intent from RL section 12 for the writer. These are
 * intents, never game lines: the story room writes the words, at least 8 versions of each kind said more
 * than once (C line_variants), and the voices lane records them.
 */
export interface LineKind {
  readonly speaker: 'rafi' | 'tassel' | 'skywright';
  readonly number: boolean;
  readonly intent: string;
  /** Said more than once in a run, so it needs at least 8 versions (C tassel.line_variants). */
  readonly repeats: boolean;
}

export const LINE_KINDS = {
  // Rafi (RL 12)
  'rafi.dawn.ask': { speaker: 'rafi', number: false, repeats: false, intent: 'his Gearlings blew off; some made it home; he has not chalked them yet; will the child help him count who made it home' },
  'rafi.dawn.how-many': { speaker: 'rafi', number: false, repeats: false, intent: 'after the child has counted them: how many should he put on his board (the bell bar is how the child tells him)' },
  'rafi.dawn.chalk': { speaker: 'rafi', number: true, repeats: false, intent: 'the child told him the right number: glad, he chalks it (says the number)' },
  'rafi.dawn.again': { speaker: 'rafi', number: false, repeats: true, intent: 'the dawn count ran past ten (somebody was counted again and again): count them again from the first (no number)' },
  'rafi.count': { speaker: 'rafi', number: true, repeats: true, intent: 'one number, said as he points at or touches a Gearling (his own counts)' },
  'rafi.thats-how-many': { speaker: 'rafi', number: true, repeats: true, intent: 'after his own count: he stops on the last one and says that is how many' },
  'rafi.ask': { speaker: 'rafi', number: false, repeats: false, intent: "the contract's line as the starting point: some of my Gearlings made it home, can you find the rest" },
  'rafi.example.start': { speaker: 'rafi', number: true, repeats: false, intent: "his worked example: he taps his board's number with his chalk and says it" },
  'rafi.example.last': { speaker: 'rafi', number: true, repeats: false, intent: 'his worked example: the last number he said is how many are home now' },
  'rafi.handover': { speaker: 'rafi', number: false, repeats: true, intent: "the child's first turn: your turn; start from my number" },
  'rafi.found.roof': { speaker: 'rafi', number: false, repeats: false, intent: "the roof pair's last one landed: where they were found (Plum's roof)" },
  'rafi.found.barrel': { speaker: 'rafi', number: false, repeats: false, intent: "the barrel Gearling landed: where it was found (the contract's 'You found my Gearling in the barrel!')" },
  'rafi.found.long-grass': { speaker: 'rafi', number: false, repeats: false, intent: "the long-grass four's last one landed: where they were found" },
  'rafi.bump': { speaker: 'rafi', number: false, repeats: true, intent: "a Gearling bumped one already home: that spot's taken (a laugh; never 'wrong')" },
  'rafi.bump-hidden': { speaker: 'rafi', number: false, repeats: true, intent: 'a muffled bump under the cover: something bumped under there' },
  'rafi.gap': { speaker: 'rafi', number: false, repeats: true, intent: "a Gearling found an empty perch below it: there's a gap" },
  'rafi.no-perch': { speaker: 'rafi', number: false, repeats: true, intent: "a Gearling's number had no perch: there's no perch for that one" },
  'rafi.gust': { speaker: 'rafi', number: false, repeats: false, intent: 'not again (that windmill); he pulls the cover over the top row so they stay put, and chalks a 5 so he knows how many are under there' },
  'rafi.reveal': { speaker: 'rafi', number: false, repeats: false, intent: "they're all here; after that gust he wants to be sure; you count them all" },
  'rafi.ten.no-bell': { speaker: 'rafi', number: false, repeats: true, intent: 'the count of ten stopped with one not counted: no bell yet' },
  'rafi.ten.again': { speaker: 'rafi', number: false, repeats: true, intent: 'the count of ten went past ten: somebody was counted again; count them again from the first' },
  'rafi.cheer': { speaker: 'rafi', number: false, repeats: false, intent: 'his cheer at the bell of ten, then thanks for what the child did, never their traits' },
  'rafi.jolt.groan': { speaker: 'rafi', number: false, repeats: false, intent: "that windmill again" },
  'rafi.jolt.fence': { speaker: 'rafi', number: false, repeats: false, intent: 'the two at the fence just want to watch (so it is clear they are not in the line)' },
  'rafi.jolt.ask': { speaker: 'rafi', number: false, repeats: false, intent: "the three are too jumpy to hop up one by one, so he'll ring them up all at once: how many will be home when they're up" },
  'rafi.told.exact': { speaker: 'rafi', number: false, repeats: true, intent: 'a told count came out exactly: glad, naming what happened (all of them up)' },
  'rafi.told.waiting': { speaker: 'rafi', number: false, repeats: true, intent: "someone's still down there (pointing)" },
  'rafi.told.hollow': { speaker: 'rafi', number: false, repeats: true, intent: 'nobody came for that chime (peering at the empty perch)' },
  'rafi.told.nothing': { speaker: 'rafi', number: false, repeats: true, intent: 'nothing rang: those are home already, or more, and the new ones are still waiting' },
  'rafi.told.need-numbers': { speaker: 'rafi', number: false, repeats: true, intent: 'after counting the ones at home himself: the new ones need numbers too' },
  'rafi.told.try-again': { speaker: 'rafi', number: false, repeats: true, intent: 'he lifts the cover (or wipes the bar): ask again how many will be home' },
  'rafi.fixed': { speaker: 'rafi', number: false, repeats: true, intent: 'the child fixed a count with no help: names what they did in the world, never their traits' },
  'rafi.last-two.call': { speaker: 'rafi', number: false, repeats: false, intent: 'the windmill settles; he calls the two at the fence over to the line' },
  'rafi.last-two.ask': { speaker: 'rafi', number: false, repeats: false, intent: 'asks again how many will be home when these go up' },
  'rafi.thanks': { speaker: 'rafi', number: false, repeats: false, intent: 'rolls the cover up for good; thanks the child for one or two things they really did on this run (the facts come with the line)' },
  'rafi.welcome-back': { speaker: 'rafi', number: true, repeats: true, intent: "the game reopened: welcome back; how many his board says are home (the number) and what's still out" },
  // Tassel (RL 12, Tassel's line types; C: attention lines at most 6 words and no numbers)
  'tassel.attention': { speaker: 'tassel', number: false, repeats: true, intent: 'look here; this one (at most 6 words, no numbers)' },
  'tassel.strategy.still-out': { speaker: 'tassel', number: false, repeats: true, intent: "the contract's 'How many are still out?'" },
  'tassel.strategy.where-start': { speaker: 'tassel', number: false, repeats: true, intent: 'where do we start counting?' },
  'tassel.strategy.home-already': { speaker: 'tassel', number: false, repeats: true, intent: 'how many are home already?' },
  'tassel.strategy.under-cover': { speaker: 'tassel', number: false, repeats: true, intent: 'what about the ones under the cover?' },
  'tassel.strategy.in-view': { speaker: 'tassel', number: false, repeats: true, intent: 'what about the ones you can see?' },
  'tassel.strategy.two-numbers': { speaker: 'tassel', number: false, repeats: true, intent: 'did one get two numbers? (say "counted again", never a number word)' },
  'tassel.strategy.everyone-turn': { speaker: 'tassel', number: false, repeats: true, intent: 'did everyone get a turn?' },
  'tassel.strategy.how-many-under': { speaker: 'tassel', number: false, repeats: true, intent: 'how many are under the cover?' },
  'tassel.strategy.first-new': { speaker: 'tassel', number: false, repeats: true, intent: 'who gets the first new number?' },
  'tassel.steps.start-here': { speaker: 'tassel', number: false, repeats: true, intent: 'start here (hovering at the board or the cover)' },
  'tassel.steps.now-this-one': { speaker: 'tassel', number: false, repeats: true, intent: 'now this one (hovering at the next Gearling)' },
  'tassel.steps.top-row': { speaker: 'tassel', number: false, repeats: true, intent: 'the count of ten: the top row first' },
  'tassel.steps.bottom-row': { speaker: 'tassel', number: false, repeats: true, intent: 'the count of ten: now the bottom row' },
  'tassel.steps.next-group': { speaker: 'tassel', number: false, repeats: true, intent: 'finding, one group at a time: its tail points to the next group' },
  'tassel.steps.one-new': { speaker: 'tassel', number: false, repeats: true, intent: 'told counts, one newcomer at a time: it sits on the first in line (never says the number after)' },
  'tassel.together': { speaker: 'tassel', number: false, repeats: true, intent: 'one at a time (pointing as the child does each move)' },
  // The Skywright (RL 12, Claude's proposal in the approved design: it says the child's count as the child taps)
  'sky.count': { speaker: 'skywright', number: true, repeats: true, intent: 'one number as counting, 1 to 11 (11 only for an over-count in the count of ten); two or three takes each' },
  'sky.think': { speaker: 'skywright', number: true, repeats: true, intent: 'a first tap on a bell of the bell bar: the number said softly, as if thinking' },
  'sky.tell': { speaker: 'skywright', number: true, repeats: true, intent: 'a second tap on a bell: the number told to Rafi' },
} as const satisfies Record<string, LineKind>;
export type LineKindId = keyof typeof LINE_KINDS;

/** The numbers each numbered line kind is said with (whole recordings, one per number). */
export const LINE_NUMBERS: Partial<Record<LineKindId, readonly number[]>> = {
  'rafi.dawn.chalk': [3],
  'rafi.count': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  'rafi.thats-how-many': [3, 4, 5, 6, 7, 8, 9, 10],
  'rafi.example.start': [3],
  'rafi.example.last': [4, 5],
  'rafi.welcome-back': [3, 4, 5, 6, 7, 8, 9, 10],
  'sky.count': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  'sky.think': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  'sky.tell': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
};

/**
 * Every event type the lesson sends to the 3D side: the word list that is the contract with the drawing
 * lanes (the game-mechanics skill, step 5). A test plays bots through everything and fails on any event
 * type not listed here.
 */
export const EVENT_TYPES = [
  'phase',
  'say',
  'say-pause',
  'say-resume',
  'say-drop',
  'camera',
  'sound-prompt',
  'line-up',
  'wait-apart',
  'wait-beside',
  'follow',
  'back-to-where-found',
  'number',
  'hop',
  'land',
  'bump',
  'gap',
  'no-perch',
  'back-in-line',
  'chime',
  'plate',
  'board',
  'huff',
  'chirp',
  'wiggle',
  'glint',
  'tick',
  'cover',
  'cover-sway',
  'windmill',
  'gust',
  'hop-down',
  'to-fence',
  'from-fence',
  'bar',
  'bell-say',
  'ring',
  'bell-of-ten',
  'cheer',
  'replay',
  'tassel',
  'rafi',
  'help',
  'help-target',
  'scaffold',
  'help-end',
  'empty-glow',
  'save',
  'attempt',
  'done',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** What Tassel does, as the `do` of its events (part of the word list). */
export const TASSEL_DOES = [
  'offer',
  'offer-close',
  'offer-taken',
  'knot',
  'point-way',
  'point',
  'tail-point',
  'tail-whip',
  'mime',
] as const;

/** What Rafi does, as the `do` of his events, besides speaking, chalking (board) and the cover (part of the word list). */
export const RAFI_DOES = ['neutral-point'] as const;

/**
 * The lesson's own save version (inside the shell's save, sections.roost). 2 (2026-12-06, the review fixes): the open
 * told count's tries (`told`), Gearlings waiting apart saved as 'apart', and `lineOrder` holding the line and the ones
 * waiting apart or beside, each in the order they came. migrate() reads version 1.
 */
export const SAVE_VERSION = 2;
export const SAVE_FORMAT = 'aetherwild/roost-lesson-save';
/** This package's version. */
export const VERSION = '1.0.0';
