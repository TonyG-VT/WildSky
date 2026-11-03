// Generated from kit/m1-roost.yaml 0.12.0 by kit/roost-core/node/tools/gen-spec-data.mjs. Do not edit by
// hand: after the YAML changes, run `npm run build` in kit/roost-core/node. `npm test` fails while this file
// no longer matches the YAML. Each value names the YAML path it was read from.

import type { Group, On, RunawayGroup } from './types';

/** version */
export const SPEC_VERSION = "0.12.0";

/** piece.numbers.perches; roost_core.interface[createRoost].what */
export const PERCH_COUNT = 10;

/** gearlings.count, in id order */
export const GEARLING_IDS: readonly string[] = ["gearling.01","gearling.02","gearling.03","gearling.04","gearling.05","gearling.06","gearling.07","gearling.08","gearling.09","gearling.10"];

/** roost.perches.what, in fill order */
export const PERCH_IDS: readonly string[] = ["perch.01","perch.02","perch.03","perch.04","perch.05","perch.06","perch.07","perch.08","perch.09","perch.10"];

/** gearlings.who_is_where.home; roost_core.interface[createRoost].what: they take the first perches in fill order */
export const HOME_AT_START: readonly string[] = ["gearling.01","gearling.02","gearling.03"];

/** gearlings.who_is_where; piece.numbers.runaways */
export const GROUPS: { readonly [G in Group]: readonly string[] } = {
  "home": ["gearling.01","gearling.02","gearling.03"],
  "roof": ["gearling.04","gearling.05"],
  "barrel": ["gearling.06"],
  "long-grass": ["gearling.07","gearling.08","gearling.09","gearling.10"],
};

/** piece.numbers.runaways; tassel.pointing_the_way.nearest: the runaway groups, in their tie order */
export const RUNAWAY_GROUPS: readonly RunawayGroup[] = ["roof","barrel","long-grass"];

/** tassel.pointing_the_way.goal_points: the group whose goal point is anchor.trellis_bottom while the player is on the ground */
export const ROOF_GROUP: RunawayGroup = "roof";

/** audio.lines.ids */
export const LINE_IDS: readonly string[] = ["line.rafi.roost.intro","line.rafi.roost.found-roof","line.rafi.roost.found-barrel","line.rafi.roost.found-grass","line.rafi.roost.cheer","line.tassel.roost.attention","line.tassel.roost.strategy"];

/** tassel.help.levels[].line; rafi (kit/roost-core/DESIGN.md: the ids that start with line.tassel.) */
export const TASSEL_LINE_PREFIX = "line.tassel.";

/** whole milliseconds, read from seconds in the YAML:
 *   first_cue_ms: tassel.help.offers.first_cue.what
 *   stuck_ms: tassel.help.offers.stuck.what
 *   offer_open_ms: tassel.help.offers.declined.what
 *   declined_quiet_ms: tassel.help.offers.declined.what
 *   tap_gap_ms: tassel.asking.what
 */
export const TIMINGS_MS = {
  first_cue_ms: 8000,
  stuck_ms: 20000,
  offer_open_ms: 10000,
  declined_quiet_ms: 90000,
  tap_gap_ms: 4000,
} as const;

/** tassel.help.levels; tassel.help.offers.first_level; tassel.help.offers.lasting.what: an offer starts at attention; attention and strategy play once; scaffold, steps and together last */
export const LEVELS = {
  attention: 2,
  strategy: 3,
  scaffold: 4,
  steps: 5,
  together: 6,
} as const;

/** layout.anchors; tassel.pointing_the_way.goal_points: the anchors askWay and helpTarget point at */
export const ANCHOR_ROOST = "anchor.roost";
export const ANCHOR_TRELLIS_BOTTOM = "anchor.trellis_bottom";

/** roost_core.where: where the player can be; the first is the ground, where the roof group's goal point is the trellis's foot */
export const PLAYER_PLACES: readonly On[] = ["ground","roof","trellis"];

/** roost_core.rules: how many refusals snapshot() keeps */
export const REFUSALS_KEPT = 16;

/** test_hook.setups.list; test_hook.setups.every_setup_but_start; roost_core.interface[createRoost].what, in the YAML's order */
export const SETUP_DATA: { readonly [name: string]: { readonly offers: boolean; readonly calls: readonly (readonly [string, ...unknown[]])[] } } = {
  "start": { offers: true, calls: [] },
  "at-roost": { offers: false, calls: [["reachRoost"]] },
  "at-roost-help": { offers: true, calls: [["reachRoost"]] },
  "grass-four-following": { offers: false, calls: [["reachRoost"],["follow","gearling.07"],["follow","gearling.08"],["follow","gearling.09"],["follow","gearling.10"]] },
  "all-following": { offers: false, calls: [["reachRoost"],["follow","gearling.04"],["follow","gearling.05"],["follow","gearling.06"],["follow","gearling.07"],["follow","gearling.08"],["follow","gearling.09"],["follow","gearling.10"]] },
  "seven-at-roost": { offers: false, calls: [["reachRoost"],["follow","gearling.04"],["follow","gearling.05"],["follow","gearling.06"],["follow","gearling.07"],["follow","gearling.08"],["follow","gearling.09"],["follow","gearling.10"]] },
  "edge-walk": { offers: false, calls: [["reachRoost"]] },
};
