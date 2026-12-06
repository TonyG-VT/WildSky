// The real game's cases (node/test/real-game.test.mjs): this file as it stood in node/tools/cases/ for
// kit/m1-roost.yaml 0.12.0, when these were golden cases, with only its import paths changed and the
// snapshot's spec following the kit's version. They aren't golden cases now: they make the real game's
// calls (advance, tapTassel, helpTarget and say; roost_core.not_called) or use offers true.
//
// Every setup (test_hook.setups; DESIGN.md, Setups): a new roost made at t 0 with the setup's offers, and
// the setup's calls run through roost.call, as the build does on setup(name). The calls are written out
// here from the YAML's words; a Node test checks that SETUPS gives the same.

import { ROOST, SPOTS, TRELLIS, adv, ask, create, follow, g, goHome, kase, landed, reach, snap, where, xz } from '../../../tools/golden-dsl.mjs';
import { readSpec } from '../../../tools/spec.mjs';

/** The snapshot's spec: the kit's version. */
const SPEC = readSpec().version;

const HOME_PERCHES = [
  { id: 'perch.01', full: true, gearling: g(1) },
  { id: 'perch.02', full: true, gearling: g(2) },
  { id: 'perch.03', full: true, gearling: g(3) },
];
const SEVEN = [follow(4, 1), follow(5, 2), follow(6, 3), follow(7, 4), follow(8, 5), follow(9, 6), follow(10, 7)];

/** The whole snapshot of a roost just made at t 0, worked out by hand. */
function freshSnapshot(offers) {
  const gearlings = [];
  for (let n = 1; n <= 10; n++) {
    const group = n <= 3 ? 'home' : n <= 5 ? 'roof' : n === 6 ? 'barrel' : 'long-grass';
    gearlings.push({ id: g(n), group, state: n <= 3 ? 'perched' : 'lost', order: null, perch: n <= 3 ? `perch.0${n}` : null });
  }
  const perches = [...HOME_PERCHES];
  for (let k = 4; k <= 10; k++) perches.push({ id: `perch.${String(k).padStart(2, '0')}`, full: false, gearling: null });
  return {
    core: '1.0.0',
    spec: SPEC,
    t: 0,
    perch_count: 10,
    offers_on: offers,
    begun: false,
    begun_at: null,
    done: false,
    tally: 3,
    follow_count: 0,
    gearlings,
    perches,
    landing_queue: [],
    found: [],
    help: { level: 0, lasting: [], offer: null, no_offer_until: null, next_offer_at: null, last_progress_at: null, last_tap_at: null, last_offer_taken_at: null },
    line: null,
    line_queue: [],
    quiet: false,
    next_at: null,
    refused_calls: 0,
    refusals: [],
  };
}

export default [
  kase({
    name: 'setup-start',
    about: 'setup start: as just after the start control, offers on; the whole snapshot of a new roost; nothing comes due before the roost is reached',
    covers: ['test_hook.setups.list[start]', 'roost_core.interface[createRoost]', 'roost_core.interface[snapshot]'],
    create: create({ t: 0, offers: true }),
    steps: [snap(freshSnapshot(true)), adv(100000, false, [], null), ask(where(0, 30000, 'ground', []), 'roost', ROOST, xz(0, 0))],
  }),
  kase({
    name: 'setup-at-roost',
    about: 'setup at-roost: the roost reached, offers off, so nothing ever comes due',
    covers: ['test_hook.setups.list[at-roost]', 'test_hook.setups.every_setup_but_start'],
    create: create({ t: 0, offers: false }),
    steps: [reach(), snap({ offers_on: false, begun: true, begun_at: 0, tally: 3, help: { next_offer_at: null }, next_at: null }), adv(600000, false, [], null)],
  }),
  kase({
    name: 'setup-at-roost-help',
    about: 'setup at-roost-help: as at-roost with the help timers running from the setup, so the first offer comes at 20 s',
    covers: ['test_hook.setups.list[at-roost-help]', 'tassel.help.offers.stuck'],
    create: create({ t: 0, offers: true }),
    steps: [reach(), snap({ offers_on: true, begun: true, begun_at: 0, help: { next_offer_at: 20000 }, next_at: 20000 }), adv(20000, false, [[20000, 'help-offer', 2]], 30000)],
  }),
  kase({
    name: 'setup-grass-four-following',
    about: 'setup grass-four-following: gearling.07 to .10 following in that order, offers off; the long grass is found by its followers, so the way leaves it out',
    covers: ['test_hook.setups.list[grass-four-following]', 'tassel.pointing_the_way.goal'],
    create: create({ t: 0, offers: false }),
    steps: [
      reach(),
      follow(7, 1),
      follow(8, 2),
      follow(9, 3),
      follow(10, 4),
      snap({
        follow_count: 4,
        gearlings: [
          { id: g(1), state: 'perched' },
          { id: g(2), state: 'perched' },
          { id: g(3), state: 'perched' },
          { id: g(4), state: 'lost', order: null },
          { id: g(5), state: 'lost', order: null },
          { id: g(6), state: 'lost', order: null },
          { id: g(7), state: 'following', order: 1, perch: null },
          { id: g(8), state: 'following', order: 2, perch: null },
          { id: g(9), state: 'following', order: 3, perch: null },
          { id: g(10), state: 'following', order: 4, perch: null },
        ],
        help: { last_progress_at: 0, next_offer_at: null },
      }),
      // from (6000, 20000): the barrel 820,000,000; the trellis's foot 1,018,000,000
      ask(where(6000, 20000, 'ground', [4, 5, 6]), 'barrel', g(6), SPOTS[g(6)]),
    ],
  }),
  kase({
    name: 'setup-all-following',
    about: 'setup all-following: all seven runaways following in the order gearling.04 to .10, offers off; the way is the roost; goHome sends all seven',
    covers: ['test_hook.setups.list[all-following]', 'gearlings.going_home'],
    create: create({ t: 0, offers: false }),
    steps: [
      reach(),
      ...SEVEN,
      snap({ follow_count: 7, tally: 3, landing_queue: [] }),
      ask(where(0, 26000, 'ground', []), 'roost', ROOST, xz(0, 0)),
      goHome([[4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10]]),
    ],
  }),
  kase({
    name: 'setup-seven-at-roost',
    about: 'setup seven-at-roost: the same seven following, offers off; they go home and land in follow order, 1.5 s apart, to done',
    covers: ['test_hook.setups.list[seven-at-roost]', 'gearlings.going_home', 'roost.perches'],
    create: create({ t: 0, offers: false }),
    steps: [
      reach(),
      ...SEVEN,
      goHome([[4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10]]),
      adv(1500, false, [], null),
      landed(4, 4),
      adv(3000, false, [], null),
      landed(5, 5, 'roof'),
      adv(4500, false, [], null),
      landed(6, 6, 'barrel'),
      adv(6000, false, [], null),
      landed(7, 7),
      adv(7500, false, [], null),
      landed(8, 8),
      adv(9000, false, [], null),
      landed(9, 9),
      adv(10500, false, [], null),
      landed(10, 10, 'long-grass'),
      snap({ done: true, tally: 10, found: ['roof', 'barrel', 'long-grass'], help: { last_progress_at: 10500, next_offer_at: null }, next_at: null }),
    ],
  }),
  kase({
    name: 'setup-edge-walk',
    about: 'setup edge-walk: the roost reached, nobody following, offers off; from the ground the roof group’s goal is the trellis’s foot',
    covers: ['test_hook.setups.list[edge-walk]'],
    create: create({ t: 0, offers: false }),
    steps: [
      reach(),
      adv(300000, false, [], null),
      // from (-15000, 9000): the trellis's foot 72,000,000; the long grass and the barrel much further
      ask(where(-15000, 9000, 'ground', [4, 5, 6, 7, 8, 9, 10]), 'roof', TRELLIS, xz(-21000, 3000)),
    ],
  }),
];
