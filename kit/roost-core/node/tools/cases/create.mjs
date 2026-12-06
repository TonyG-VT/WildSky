// createRoost throwing (gap 1): a TypeError for a missing or wrongly typed option, a RangeError for a
// wrong value, and a TypeError whenever both kinds are wrong; and the largest values allowed. offers is false
// at the start and in every setup (roost_core.interface[createRoost]), so every roost here is made with offers
// false, but in the cases about offers itself.

import { ROOST, SPOTS, STD_PLACES, TRELLIS, ask, create, follow, g, goHome, kase, landed, reach, snap, where, xz } from '../golden-dsl.mjs';

const C = (patch) => ({ ...create({ t: 0, offers: false }), ...patch });
const placesWith = (patch) => ({ ...JSON.parse(JSON.stringify(STD_PLACES)), ...patch });
const covers = ['roost_core.interface[createRoost]'];

const throwing = [
  ['no-options', 'createRoost with no options at all', null, 'TypeError'],
  ['options-not-object', 'options that are a list, not an object', [], 'TypeError'],
  ['perchcount-type', 'perchCount given as a string', C({ perchCount: '10' }), 'TypeError'],
  ['perchcount-missing', 'perchCount left out', (() => { const c = C({}); delete c.perchCount; return c; })(), 'TypeError'],
  ['perchcount-value', 'perchCount 9', C({ perchCount: 9 }), 'RangeError'],
  ['home-type', 'homeAtStart given as one string', C({ homeAtStart: 'gearling.01' }), 'TypeError'],
  ['home-entry-type', 'homeAtStart holding a number', C({ homeAtStart: ['gearling.01', 2, 'gearling.03'] }), 'TypeError'],
  ['home-value', 'homeAtStart missing gearling.03', C({ homeAtStart: ['gearling.01', 'gearling.02'] }), 'RangeError'],
  ['home-order', 'homeAtStart in another order', C({ homeAtStart: ['gearling.02', 'gearling.01', 'gearling.03'] }), 'RangeError'],
  ['places-type', 'places given as a list', C({ places: [] }), 'TypeError'],
  ['perches-missing', 'places without perches', C({ places: { roost: { x: 0, z: 0 }, trellis_bottom: { x: -21000, z: 3000 } } }), 'TypeError'],
  ['perch-type', 'a perch spot with z as a string', C({ places: placesWith({ perches: [...STD_PLACES.perches.slice(0, 9).map((v) => ({ ...v })), { x: 1280, z: '0' }] }) }), 'TypeError'],
  ['perches-count', 'nine perch spots', C({ places: placesWith({ perches: STD_PLACES.perches.slice(0, 9).map((v) => ({ ...v })) }) }), 'RangeError'],
  ['coordinate-range', 'anchor.roost 10,000,001 mm out', C({ places: placesWith({ roost: { x: 10000001, z: 0 } }) }), 'RangeError'],
  ['coordinate-fraction', 'the trellis’s foot half a millimetre off a whole number', C({ places: placesWith({ trellis_bottom: { x: -21000, z: 0.5 } }) }), 'RangeError'],
  ['t-type', 't given as a string', C({ t: '0' }), 'TypeError'],
  ['t-negative', 't of -1', C({ t: -1 }), 'RangeError'],
  ['t-fraction', 't of 0.5', C({ t: 0.5 }), 'RangeError'],
  ['t-too-big', 't past 1,000,000,000 (DESIGN.md, Changes during build)', C({ t: 1000000001 }), 'RangeError'],
  ['offers-type', 'offers given as 1', C({ offers: 1 }), 'TypeError'],
  ['offers-missing', 'offers left out', (() => { const c = C({}); delete c.offers; return c; })(), 'TypeError'],
  ['oncall-type', 'onCall that is not a function', C({ onCall: 5 }), 'TypeError'],
  ['type-before-range', 'perchCount 9 (a wrong value) with offers "yes" (a wrong type): the TypeError wins', C({ perchCount: 9, offers: 'yes' }), 'TypeError'],
];

// anchor.roost and the trellis's foot as far out as allowed, at opposite corners; the perch spots and the
// runaways where the other cases have them. No call moves roost-core's clock, so it stays at t.
const FAR = 10000000;
const limits = [
  snap({ t: 1000000000, begun: false, begun_at: null }),
  ask(where(0, 0, 'ground', []), 'roost', ROOST, xz(FAR, -FAR)), // before the roost is reached, the roost, where it is
  reach(),
  snap({ t: 1000000000, begun: true, begun_at: 1000000000 }),
  // standing on the trellis's foot: the roof group, 0 away
  ask(where(-FAR, FAR, 'ground', [4, 5, 6, 7, 8, 9, 10]), 'roof', TRELLIS, xz(-FAR, FAR)),
  follow(4, 1),
  follow(5, 2),
  // follow counts as progress at the clock, which stays at t (DESIGN.md, Snapshot); the landings below set it again
  snap({ t: 1000000000, begun: true, begun_at: 1000000000, help: { last_progress_at: 1000000000 } }),
  // from (-10,000,000, 10,000,000), squared: gearling.09 199,560,754,000,000, the nearest long-grass Gearling
  // (.08 199,620,725,000,000; .07 199,640,612,000,000; .10 199,660,689,000,000), and nearer than the barrel's
  // gearling.06, 200,480,360,000,000
  ask(where(-FAR, FAR, 'ground', [6, 7, 8, 9, 10]), 'long-grass', g(9), SPOTS[g(9)]),
  goHome([[4, 4], [5, 5]]),
  landed(4, 4),
  landed(5, 5, 'roof'),
  snap({ t: 1000000000, tally: 5, found: ['roof'], help: { last_progress_at: 1000000000 } }),
];

export default [
  ...throwing.map(([name, what, c, kind]) =>
    kase({ name: `create-throws-${name}`, about: `createRoost throws a ${kind}: ${what}`, covers, create: c, create_throws: kind, steps: [] }),
  ),
  kase({
    name: 'create-limits',
    about: 'the largest values allowed: t 1,000,000,000, and anchor.roost and the trellis’s foot 10,000,000 mm out; the clock stays at t, and the way and the counting work there',
    covers: [...covers, 'roost_core.numbers', 'roost_core.interface[askWay]'],
    create: C({ t: 1000000000, places: placesWith({ roost: { x: 10000000, z: -10000000 }, trellis_bottom: { x: -10000000, z: 10000000 } }) }),
    steps: limits,
  }),
];
