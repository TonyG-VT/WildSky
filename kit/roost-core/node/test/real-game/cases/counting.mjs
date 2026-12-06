// The real game's cases (node/test/real-game.test.mjs): this file as it stood in node/tools/cases/ for
// kit/m1-roost.yaml 0.12.0, when these were golden cases, with only its import paths changed. They aren't
// golden cases now: they make the real game's calls (advance, tapTassel, helpTarget and say;
// roost_core.not_called) or use offers true.
//
// Counting: fill order across batches, goHome with nobody following, a second landed for the same Gearling,
// what happens at done and after it (roost_core.interface, gearlings.going_home, roost.perches).
// Every answer below is worked out by hand from the spec; the comments give the reasoning where it isn't plain.

import { LINE, ROOST, adv, ask, create, follow, g, goHome, kase, landed, p, reach, refused, refusalsAfter, say, snap, tap, target, where, xz } from '../../../tools/golden-dsl.mjs';

const W = where(0, 4000, 'ground', []);

const fillSteps = [
  reach(),
  follow(7, 1),
  follow(8, 2),
  goHome([[7, 4], [8, 5]]),
  follow(4, 3), // a new follower while the first batch is still going home
  landed(7, 4),
  goHome([[4, 6]]), // the next free perch in fill order, behind the batch still landing
  snap({
    tally: 4,
    follow_count: 3,
    landing_queue: [g(8), g(4)],
    perches: [
      { id: p(1), full: true, gearling: g(1) },
      { id: p(2), full: true, gearling: g(2) },
      { id: p(3), full: true, gearling: g(3) },
      { id: p(4), full: true, gearling: g(7) },
      { id: p(5), full: false, gearling: g(8) },
      { id: p(6), full: false, gearling: g(4) },
      { id: p(7), full: false, gearling: null },
      { id: p(8), full: false, gearling: null },
      { id: p(9), full: false, gearling: null },
      { id: p(10), full: false, gearling: null },
    ],
  }),
  refused('landed', [g(4)], 'out-of-order', g(8)), // the queue's head lands first
  landed(8, 5),
  landed(4, 6),
  follow(6, 4),
  follow(5, 5),
  follow(10, 6),
  follow(9, 7),
  goHome([[6, 7], [5, 8], [10, 9], [9, 10]]),
  landed(6, 7, 'barrel'),
  landed(5, 8, 'roof'),
  landed(10, 9),
  landed(9, 10, 'long-grass'),
];

const secondLanded = [
  reach(),
  follow(4, 1),
  follow(5, 2),
  goHome([[4, 4], [5, 5]]),
  landed(4, 4),
  refused('landed', [g(4)], 'not-going-home', 'perched'),
  landed(5, 5, 'roof'),
  refused('landed', [g(5)], 'not-going-home', 'perched'),
];

const nobodyFollowing = [
  reach(),
  refused('goHome', [], 'no-followers'),
  follow(6, 1),
  goHome([[6, 4]]),
  refused('goHome', [], 'no-followers'), // gearling.06 is going home, not following
  landed(6, 4, 'barrel'),
  refused('goHome', [], 'no-followers'),
];

// All seven at t 0, then done: what every call does once all ten perches are full.
const allHome = [
  reach(),
  follow(4, 1),
  follow(5, 2),
  follow(6, 3),
  follow(7, 4),
  follow(8, 5),
  follow(9, 6),
  follow(10, 7),
  goHome([[4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10]]),
  landed(4, 4),
  landed(5, 5, 'roof'),
  landed(6, 6, 'barrel'),
  landed(7, 7),
  landed(8, 8),
  landed(9, 9),
  landed(10, 10, 'long-grass'),
];
const afterDone = [
  ...allHome,
  refused('tapTassel', [W], 'done'),
  refused('follow', [g(4)], 'not-lost', 'perched'),
  refused('goHome', [], 'no-followers'),
  refused('landed', [g(4)], 'not-going-home', 'perched'),
  ask(W, 'roost', ROOST, xz(0, 0)), // every runaway home: the roost
  target(W, 0, null),
  say(LINE.cheer, 4200, 0, 0),
  adv(4200, false, [[4200, 'line-end', LINE.cheer]], null), // no offers after done
];

// An offer open at done closes with no event, and the lasting levels end (DESIGN.md, landed).
const doneClosesOffer = [
  reach(),
  follow(4, 1),
  follow(5, 2),
  follow(6, 3),
  follow(7, 4),
  follow(8, 5),
  follow(9, 6),
  goHome([[4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9]]),
  landed(4, 4),
  landed(5, 5, 'roof'),
  landed(6, 6, 'barrel'),
  landed(7, 7),
  landed(8, 8),
  landed(9, 9),
  // last progress at 0, so the first offer is due at 20000
  adv(1000, false, [], 20000),
  tap(W, 2, 'climbed', p(10)), // the only perch not yet full
  adv(5000, false, [], 20000),
  tap(W, 3, 'climbed'),
  adv(9000, false, [], 20000),
  tap(W, 4, 'climbed'),
  adv(13000, false, [], 20000),
  tap(W, 5, 'climbed'),
  adv(20000, false, [[20000, 'help-offer', 6]], 30000), // the level just above the highest used
  snap({ help: { level: 5, lasting: [4, 5], offer: { level: 6, opened_at: 20000, closes_at: 30000 }, next_offer_at: null }, next_at: 30000 }),
  follow(10, 7), // progress doesn't close an open offer
  goHome([[10, 10]]),
  adv(21500, false, [], 30000),
  landed(10, 10, 'long-grass'),
  snap({ done: true, help: { level: 5, lasting: [], offer: null, next_offer_at: null }, next_at: null }),
  adv(30000, false, [], null), // the closed offer gives no offer-declined
  target(W, 0, null),
];

export default [
  kase({
    name: 'fill-order-across-batches',
    about: 'perches fill in fill order across three goHome batches, one sent while the first is still landing; landings must follow the queue across batches',
    covers: ['roost.perches', 'gearlings.going_home', 'roost_core.interface[goHome]', 'roost_core.interface[landed]', 'gates.list[G1-roost-end-to-end]'],
    create: create({ offers: false }),
    steps: [
      ...fillSteps,
      snap({
        done: true,
        tally: 10,
        follow_count: 7,
        found: ['barrel', 'roof', 'long-grass'],
        landing_queue: [],
        gearlings: [
          { id: g(1), order: null, perch: p(1) },
          { id: g(2), order: null, perch: p(2) },
          { id: g(3), order: null, perch: p(3) },
          { id: g(4), state: 'perched', order: 3, perch: p(6) },
          { id: g(5), state: 'perched', order: 5, perch: p(8) },
          { id: g(6), state: 'perched', order: 4, perch: p(7) },
          { id: g(7), state: 'perched', order: 1, perch: p(4) },
          { id: g(8), state: 'perched', order: 2, perch: p(5) },
          { id: g(9), state: 'perched', order: 7, perch: p(10) },
          { id: g(10), state: 'perched', order: 6, perch: p(9) },
        ],
        ...refusalsAfter(fillSteps),
      }),
    ],
  }),
  kase({
    name: 'edge-gohome-nobody-following',
    about: 'goHome with nobody following is refused, before any follow and after the followers have gone home',
    covers: ['roost_core.rules', 'roost_core.interface[goHome]'],
    create: create({ offers: false }),
    steps: [...nobodyFollowing, snap({ tally: 4, ...refusalsAfter(nobodyFollowing) })],
  }),
  kase({
    name: 'edge-second-landed',
    about: 'a second landed for the same Gearling is refused with its state, perched, and changes nothing',
    covers: ['roost_core.rules', 'roost_core.interface[landed]'],
    create: create({ offers: false }),
    steps: [...secondLanded, snap({ tally: 5, found: ['roof'], ...refusalsAfter(secondLanded) })],
  }),
  kase({
    name: 'edge-after-done',
    about: 'once all ten perches are full: taps are refused as done, follow, goHome and landed have nothing to act on, the way is the roost, helpTarget gives level 0, lines still play and no offer comes',
    covers: ['roost_core.interface[landed]', 'roost_core.interface[tapTassel]', 'tassel.asking', 'tassel.pointing_the_way.goal', 'rafi.cheer'],
    create: create({ offers: true }),
    steps: [...afterDone, snap({ done: true, tally: 10, help: { next_offer_at: null, lasting: [], offer: null }, next_at: null, ...refusalsAfter(afterDone) })],
  }),
  kase({
    name: 'edge-done-closes-offer',
    about: 'an offer open at done closes with no event, offers stop, and the lasting levels end',
    covers: ['roost_core.interface[landed]', 'tassel.help.offers.lasting', 'tassel.help.offers.climbing'],
    create: create({ offers: true }),
    steps: doneClosesOffer,
  }),
];
