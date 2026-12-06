// The real game's cases (node/test/real-game.test.mjs): this file as it stood in node/tools/cases/ for
// kit/m1-roost.yaml 0.12.0, when these were golden cases, with only its import paths changed. They aren't
// golden cases now: they make the real game's calls (advance, tapTassel, helpTarget and say;
// roost_core.not_called) or use offers true.
//
// createRoost throwing (gap 1): a TypeError for a missing or wrongly typed option, a RangeError for a
// wrong value, and a TypeError whenever both kinds are wrong; and the largest values allowed.

import { LINE, STD_PLACES, adv, create, kase, refused, say, snap } from '../../../tools/golden-dsl.mjs';

const C = (patch) => ({ ...create({ t: 0, offers: true }), ...patch });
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

const limits = [
  snap({ t: 1000000000, begun: false }),
  adv(1000000000, false, [], null),
  refused('advance', [1000000001, false], 'bad-argument'),
  say(LINE.intro, 1000000000, 1000000000, 0),
  snap({ line: { id: LINE.intro, started_at: 1000000000, ends_at: 2000000000, remaining_ms: null }, next_at: 2000000000 }),
];

export default [
  ...throwing.map(([name, what, c, kind]) =>
    kase({ name: `create-throws-${name}`, about: `createRoost throws a ${kind}: ${what}`, covers, create: c, create_throws: kind, steps: [] }),
  ),
  kase({
    name: 'create-limits',
    about: 'the largest values allowed: t 1,000,000,000 and places 10,000,000 mm out; a line as long as allowed ends at 2,000,000,000',
    covers: [...covers, 'roost_core.numbers'],
    create: C({ t: 1000000000, places: placesWith({ roost: { x: 10000000, z: -10000000 }, trellis_bottom: { x: -10000000, z: 10000000 } }) }),
    steps: limits,
  }),
];
