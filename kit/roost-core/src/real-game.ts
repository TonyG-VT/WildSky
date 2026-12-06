// The real game's numbers, not part of M1. kit/m1-roost.yaml 1.0.0 leaves Tassel's help ladder and every voice
// line out of the M1 piece (piece.out, BOC-103 and BOC-104), and M1's builds never call advance, tapTassel,
// helpTarget or say (roost_core.not_called, the lead's ruling M2). Those four calls stay in roost-core for the
// real game, working as they did, and they alone use the numbers below. Each is kit/m1-roost.yaml 0.12.0's, read
// from the path named (0.12.0's src/spec-data.ts was generated from them); 1.0.0 has none of those paths, so this
// file is written by hand and nothing generates it. kit/roost-core/DESIGN.md (API, The real game's numbers)
// lists the same values. How the real game uses them is for the real game to settle.

/** 0.12.0 audio.lines.ids: the lines say takes, Rafi's then Tassel's */
export const LINE_IDS: readonly string[] = [
  'line.rafi.roost.intro',
  'line.rafi.roost.found-roof',
  'line.rafi.roost.found-barrel',
  'line.rafi.roost.found-grass',
  'line.rafi.roost.cheer',
  'line.tassel.roost.attention',
  'line.tassel.roost.strategy',
];

/** 0.12.0 tassel.help.levels[].line and rafi: Tassel's lines are the ids that start with this, and only they pause */
export const TASSEL_LINE_PREFIX = 'line.tassel.';

/** whole milliseconds, from seconds in 0.12.0:
 *   first_cue_ms: tassel.help.offers.first_cue.what (8 s)
 *   stuck_ms: tassel.help.offers.stuck.what (20 s)
 *   offer_open_ms: tassel.help.offers.declined.what (10 s)
 *   declined_quiet_ms: tassel.help.offers.declined.what (90 s)
 *   tap_gap_ms: tassel.asking.what (4 s)
 */
export const TIMINGS_MS = {
  first_cue_ms: 8000,
  stuck_ms: 20000,
  offer_open_ms: 10000,
  declined_quiet_ms: 90000,
  tap_gap_ms: 4000,
} as const;

/** 0.12.0 tassel.help.levels; tassel.help.offers.first_level; tassel.help.offers.lasting.what: an offer starts at attention; attention and strategy play once; scaffold, steps and together last */
export const LEVELS = {
  attention: 2,
  strategy: 3,
  scaffold: 4,
  steps: 5,
  together: 6,
} as const;
