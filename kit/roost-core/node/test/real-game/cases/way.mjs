// The real game's cases (node/test/real-game.test.mjs): this file as it stood in node/tools/cases/ for
// kit/m1-roost.yaml 0.12.0, when these were golden cases, with only its import paths changed. They aren't
// golden cases now: they make the real game's calls (advance, tapTassel, helpTarget and say;
// roost_core.not_called) or use offers true.
//
// The way (tassel.pointing_the_way, BOC-22) and helpTarget (tassel.help.levels[steps].next_group and
// [together].in_turn): before reachRoost, the goal points, the roof goal switching with `on`, ties between
// groups and within one, positions for Gearlings that aren't lost ignored, missing positions, and the
// targets at levels 4, 5 and 6 and with nobody lost. Distances are squared, in mm².

import { ROOST, SPOTS, TRELLIS, adv, ask, create, follow, g, goHome, kase, landed, p, reach, refused, snap, tap, target, where, xz } from '../../../tools/golden-dsl.mjs';

const ALL = [4, 5, 6, 7, 8, 9, 10];
const W0 = where(0, 4000, 'ground', []);

// Ties: the trellis's foot at (-5000, 0) and every runaway 25,000,000 from (0, 0), the roof pair 37,000,000.
const TIE_PLACES = {
  roost: xz(0, -8000),
  trellis_bottom: xz(-5000, 0),
  perches: [-1280, -640, 0, 640, 1280, -1280, -640, 0, 640, 1280].map((x) => xz(x, -8000)),
};
const TIE_SPOTS = {
  [g(4)]: xz(-6000, 1000),
  [g(5)]: xz(-6000, -1000),
  [g(6)]: xz(5000, 0),
  [g(7)]: xz(0, 5000),
  [g(8)]: xz(0, -5000),
  [g(9)]: xz(3000, 4000),
  [g(10)]: xz(4000, -3000),
};
const tw = (on, lost) => where(0, 0, on, lost, TIE_SPOTS);

// The extremes: the furthest positions allowed, so the largest squared distances, 8 × 10^14.
const FAR = 10000000;
const FAR_PLACES = {
  roost: xz(0, 0),
  trellis_bottom: xz(-FAR, -FAR),
  perches: [-1280, -640, 0, 640, 1280, -1280, -640, 0, 640, 1280].map((x) => xz(x, 0)),
};
const FAR_SPOTS = {
  [g(4)]: xz(-FAR, -FAR),
  [g(5)]: xz(-FAR, -FAR),
  [g(6)]: xz(FAR, -FAR),
  [g(7)]: xz(-FAR, FAR),
  [g(8)]: xz(-FAR, FAR),
  [g(9)]: xz(-FAR, FAR),
  [g(10)]: xz(-FAR, FAR),
};

export default [
  kase({
    name: 'way-before-reach',
    about: 'before the roost is reached the way is the roost, from anywhere and needing no positions; just after it, the nearest group',
    covers: ['tassel.pointing_the_way.goal', 'roost_core.interface[askWay]'],
    create: create({ offers: true }),
    steps: [
      ask(where(5000, 30000, 'ground', []), 'roost', ROOST, xz(0, 0)),
      ask(where(-23000, 4000, 'roof', []), 'roost', ROOST, xz(0, 0)),
      ask(where(0, 0, 'trellis', [4]), 'roost', ROOST, xz(0, 0)),
      reach(),
      // from (0, 4000): barrel 424,000,000; gearling.07 436,000,000; the trellis's foot 442,000,000
      ask(where(0, 4000, 'ground', ALL), 'barrel', g(6), SPOTS[g(6)]),
    ],
  }),
  kase({
    name: 'way-roof-switching-with-on',
    about: 'the roof group’s goal is the trellis’s foot while the player is on the ground, and the nearer lost roof Gearling on the trellis or the roof (ties: the lower id); once both follow, the next group',
    covers: ['tassel.pointing_the_way.goal_points', 'tassel.pointing_the_way.nearest'],
    create: create({ offers: false }),
    steps: [
      reach(),
      // at the trellis's foot: 250,000 to it
      ask(where(-21000, 3500, 'ground', ALL), 'roof', TRELLIS, xz(-21000, 3000)),
      // on the trellis: gearling.04 4,250,000, gearling.05 11,250,000
      ask(where(-21000, 3500, 'trellis', ALL), 'roof', g(4), SPOTS[g(4)]),
      // on the roof near gearling.05: .05 80,000, .04 1,280,000
      ask(where(-23800, 4800, 'roof', ALL), 'roof', g(5), SPOTS[g(5)]),
      // between them: 500,000 each, so the lower id
      ask(where(-23500, 4500, 'roof', ALL), 'roof', g(4), SPOTS[g(4)]),
      follow(4, 1),
      ask(where(-23500, 4500, 'roof', [5, 6, 7, 8, 9, 10]), 'roof', g(5), SPOTS[g(5)]),
      ask(where(-23500, 4500, 'ground', [5, 6, 7, 8, 9, 10]), 'roof', TRELLIS, xz(-21000, 3000)),
      follow(5, 2),
      // from (-21000, 3500): gearling.07 1,149,250,000, the barrel 1,611,250,000
      ask(where(-21000, 3500, 'ground', [6, 7, 8, 9, 10]), 'long-grass', g(7), SPOTS[g(7)]),
    ],
  }),
  kase({
    name: 'way-ties',
    about: 'equal distances: roof, then barrel, then long grass, and the lower id within a group; a group stays a goal until its last Gearling follows; positions given for Gearlings that aren’t lost are ignored; with every runaway following, the roost',
    covers: ['tassel.pointing_the_way.nearest', 'tassel.pointing_the_way.goal', 'roost_core.where'],
    create: create({ offers: false, places: TIE_PLACES }),
    steps: [
      reach(),
      ask(tw('ground', ALL), 'roof', TRELLIS, xz(-5000, 0)), // three groups at 25,000,000
      ask(tw('trellis', ALL), 'barrel', g(6), xz(5000, 0)), // roof 37,000,000; barrel and long grass tie
      follow(6, 1),
      // gearling.06 is given at (0, 0) but is following, so it is ignored
      ask({ player: { x: 0, z: 0, on: 'trellis' }, lost: { ...tw('trellis', ALL).lost, [g(6)]: xz(0, 0) } }, 'long-grass', g(7), xz(0, 5000)),
      follow(7, 2),
      ask(tw('trellis', [4, 5, 8, 9, 10]), 'long-grass', g(8), xz(0, -5000)), // .08, .09 and .10 tie
      ask(tw('ground', [4, 5, 8, 9, 10]), 'roof', TRELLIS, xz(-5000, 0)),
      follow(8, 3),
      ask(tw('ground', [4, 5, 9, 10]), 'roof', TRELLIS, xz(-5000, 0)),
      follow(4, 4),
      ask(tw('roof', [5, 9, 10]), 'long-grass', g(9), xz(3000, 4000)), // .05 37,000,000
      follow(5, 5),
      ask(tw('ground', [9, 10]), 'long-grass', g(9), xz(3000, 4000)),
      follow(9, 6),
      ask(tw('ground', [10]), 'long-grass', g(10), xz(4000, -3000)),
      follow(10, 7),
      ask(tw('ground', []), 'roost', ROOST, xz(0, -8000)), // every runaway following: the roost
      ask(tw('ground', ALL), 'roost', ROOST, xz(0, -8000)),
    ],
  }),
  kase({
    name: 'way-missing-position',
    about: 'askWay after reachRoost needs every lost runaway’s position, and names the first missing in id order; positions for Gearlings that aren’t lost are ignored',
    covers: ['roost_core.where', 'roost_core.interface[askWay]'],
    create: create({ offers: false }),
    steps: [
      ask(W0, 'roost', ROOST, xz(0, 0)),
      reach(),
      refused('askWay', [where(0, 4000, 'ground', [4, 5, 7, 8, 9, 10])], 'missing-position', g(6)),
      refused('askWay', [where(0, 4000, 'ground', [5, 6, 7, 8, 10])], 'missing-position', g(4)),
      ask({ player: { x: 0, z: 4000, on: 'ground' }, lost: { ...where(0, 0, 'ground', ALL).lost, [g(1)]: xz(0, 3999) } }, 'barrel', g(6), SPOTS[g(6)]),
      follow(4, 1),
      follow(5, 2),
      ask(where(0, 4000, 'ground', [6, 7, 8, 9, 10]), 'barrel', g(6), SPOTS[g(6)]),
      target(where(0, 4000, 'ground', []), 0, null),
    ],
  }),
  kase({
    name: 'help-target-levels',
    about: 'helpTarget: 0 below scaffold, 4 with no target, 5 with askWay’s goal, 6 with the nearest lost runaway measured to its goal point (a roof runaway at the trellis’s foot from the ground; ties roof, barrel, long grass, then the lower id), the roost with nobody lost, and 0 after done; positions needed at 5 and 6 only',
    covers: ['tassel.help.levels[steps].next_group', 'tassel.help.levels[together].in_turn', 'roost_core.interface[helpTarget]', 'roost_core.where'],
    create: create({ offers: false }),
    steps: [
      reach(),
      target(where(0, 4000, 'ground', ALL), 0, null),
      tap(W0, 2, 'climbed', p(8)),
      target(W0, 0, null),
      adv(4000, false, [], null),
      tap(W0, 3, 'climbed'),
      target(W0, 0, null),
      adv(8000, false, [], null),
      tap(W0, 4, 'climbed'),
      target(W0, 4, null), // scaffold: no target, and no positions needed
      adv(12000, false, [], null),
      tap(W0, 5, 'climbed'),
      refused('helpTarget', [W0], 'missing-position', g(4)),
      target(where(0, 4000, 'ground', ALL), 5, ['barrel', g(6), SPOTS[g(6)], null]),
      adv(16000, false, [], null),
      tap(W0, 6, 'climbed'),
      refused('helpTarget', [where(0, 4000, 'ground', [4, 5, 6, 7, 8, 9])], 'missing-position', g(10)),
      // from (0, 4000): gearling.06 424,000,000; .07 436,000,000; the roof pair at the trellis's foot 442,000,000
      target(where(0, 4000, 'ground', ALL), 6, ['barrel', g(6), SPOTS[g(6)], g(6)]),
      follow(6, 1),
      target(where(0, 4000, 'ground', [4, 5, 7, 8, 9, 10]), 6, ['long-grass', g(7), SPOTS[g(7)], g(7)]),
      follow(7, 2),
      // both roof runaways count at the trellis's foot: a tie, so the lower id
      target(where(0, 4000, 'ground', [4, 5, 8, 9, 10]), 6, ['roof', TRELLIS, xz(-21000, 3000), g(4)]),
      // on the roof each counts where it is: from (-23500, 4500) both are 500,000 away, so the lower id
      target(where(-23500, 4500, 'roof', [4, 5, 8, 9, 10]), 6, ['roof', g(4), SPOTS[g(4)], g(4)]),
      target(where(-23800, 4800, 'roof', [4, 5, 8, 9, 10]), 6, ['roof', g(5), SPOTS[g(5)], g(5)]),
      follow(4, 3),
      follow(5, 4),
      follow(8, 5),
      follow(9, 6),
      follow(10, 7),
      target(W0, 6, ['roost', ROOST, xz(0, 0), null]),
      goHome([[6, 4], [7, 5], [4, 6], [5, 7], [8, 8], [9, 9], [10, 10]]),
      landed(6, 4, 'barrel'),
      landed(7, 5),
      landed(4, 6),
      landed(5, 7, 'roof'),
      landed(8, 8),
      landed(9, 9),
      target(W0, 6, ['roost', ROOST, xz(0, 0), null]),
      landed(10, 10, 'long-grass'),
      target(W0, 0, null),
      snap({ help: { level: 6, lasting: [] } }),
    ],
  }),
  kase({
    name: 'help-target-steps',
    about: 'at steps (5) the target follows askWay’s goal as groups follow, then the roost',
    covers: ['tassel.help.levels[steps].next_group'],
    create: create({ offers: false }),
    steps: [
      reach(),
      tap(W0, 2, 'climbed', p(8)),
      adv(4000, false, [], null),
      tap(W0, 3, 'climbed'),
      adv(8000, false, [], null),
      tap(W0, 4, 'climbed'),
      adv(12000, false, [], null),
      tap(W0, 5, 'climbed'),
      snap({ help: { level: 5, lasting: [4, 5] } }),
      target(where(0, 4000, 'ground', ALL), 5, ['barrel', g(6), SPOTS[g(6)], null]),
      follow(6, 1),
      target(where(0, 4000, 'ground', [4, 5, 7, 8, 9, 10]), 5, ['long-grass', g(7), SPOTS[g(7)], null]),
      follow(7, 2),
      follow(8, 3),
      follow(9, 4),
      follow(10, 5),
      target(where(0, 4000, 'ground', [4, 5]), 5, ['roof', TRELLIS, xz(-21000, 3000), null]),
      follow(4, 6),
      follow(5, 7),
      target(W0, 5, ['roost', ROOST, xz(0, 0), null]),
    ],
  }),
  kase({
    name: 'edge-far-positions',
    about: 'positions at the limits, 10,000,000 mm either way: squared distances up to 8 × 10^14 stay exact; ties between the barrel and the long grass at the far corner go to the barrel',
    covers: ['roost_core.numbers', 'tassel.pointing_the_way.nearest'],
    create: create({ offers: false, places: FAR_PLACES }),
    steps: [
      reach(),
      // from (FAR, FAR): the trellis's foot 8 × 10^14; the barrel and the long grass 4 × 10^14 each
      ask(where(FAR, FAR, 'ground', ALL, FAR_SPOTS), 'barrel', g(6), xz(FAR, -FAR)),
      ask(where(-FAR, FAR, 'roof', ALL, FAR_SPOTS), 'long-grass', g(7), xz(-FAR, FAR)), // distance 0
      ask(where(FAR, -FAR, 'trellis', ALL, FAR_SPOTS), 'barrel', g(6), xz(FAR, -FAR)),
      ask(where(-FAR, -FAR, 'trellis', ALL, FAR_SPOTS), 'roof', g(4), xz(-FAR, -FAR)), // the two roof Gearlings tie
    ],
  }),
];
