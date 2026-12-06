// The way (tassel.pointing_the_way, BOC-22): before reachRoost, the goal points, the roof goal switching with
// `on`, ties between groups and within one, positions for Gearlings that aren't lost ignored, missing
// positions, and positions at the limits. Distances are squared, in mm².

import { ROOST, SPOTS, TRELLIS, ask, create, follow, g, kase, reach, refused, where, xz } from '../golden-dsl.mjs';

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
    create: create({ offers: false }),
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
      // gearling.04 and .05 follow now, so their positions aren't needed; gearling.10's still is
      refused('askWay', [where(0, 4000, 'ground', [6, 7, 8, 9])], 'missing-position', g(10)),
      ask(where(0, 4000, 'ground', [6, 7, 8, 9, 10]), 'barrel', g(6), SPOTS[g(6)]),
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
