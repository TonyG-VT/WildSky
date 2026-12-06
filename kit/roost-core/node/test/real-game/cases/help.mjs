// The real game's cases (node/test/real-game.test.mjs): this file as it stood in node/tools/cases/ for
// kit/m1-roost.yaml 0.12.0, when these were golden cases, with only its import paths changed. They aren't
// golden cases now: they make the real game's calls (advance, tapTassel, helpTarget and say;
// roost_core.not_called) or use offers true.
//
// The help timeline (tassel.help, tassel.asking; DESIGN.md, Help): the first offer at 20 s, a declined offer
// and the 90 s after it, progress restarting the stuck clock, taps 3999 and 4000 ms apart, taking offers,
// the climb to together and no offers after it, offers off, and offers held while quiet.
// From (0, 4000), the nearest perch not yet full while only perch.01 to perch.03 are full is perch.08 at
// (0, 0), 16,000,000 away squared; perch.04, .07 and .09 are 16,409,600 away.

import { adv, create, follow, g, goHome, kase, landed, p, reach, snap, tap, where } from '../../../tools/golden-dsl.mjs';

const W = where(0, 4000, 'ground', []);

export default [
  kase({
    name: 'help-first-offer-and-decline',
    about: 'with no progress the first offer comes 20 s after reaching the roost (the 8 s first cue is already past), is declined 10 s later, and the next comes 90 s after that, at the same level',
    covers: ['tassel.help.offers.stuck', 'tassel.help.offers.first_cue', 'tassel.help.offers.declined', 'tassel.help.offers.first_level'],
    create: create({ offers: true }),
    steps: [
      reach(),
      snap({ help: { level: 0, offer: null, no_offer_until: null, next_offer_at: 20000, last_progress_at: null }, next_at: 20000 }),
      adv(7999, false, [], 20000),
      adv(8000, false, [], 20000),
      adv(19999, false, [], 20000),
      adv(20000, false, [[20000, 'help-offer', 2]], 30000),
      snap({ help: { offer: { level: 2, opened_at: 20000, closes_at: 30000 }, next_offer_at: null }, next_at: 30000 }),
      adv(29999, false, [], 30000),
      adv(30000, false, [[30000, 'offer-declined', 2]], 120000),
      snap({ help: { level: 0, offer: null, no_offer_until: 120000, next_offer_at: 120000 } }),
      adv(119999, false, [], 120000),
      adv(120000, false, [[120000, 'help-offer', 2]], 130000),
      adv(130000, false, [[130000, 'offer-declined', 2]], 220000),
    ],
  }),
  kase({
    name: 'help-progress-and-stuck',
    about: 'a follow and a landing each restart the 20 s stuck clock; a goHome does not; progress while an offer shows leaves it open',
    covers: ['tassel.help.offers.stuck', 'tassel.help.offers.declined'],
    create: create({ offers: true }),
    steps: [
      reach(),
      adv(15000, false, [], 20000),
      follow(6, 1),
      snap({ help: { last_progress_at: 15000, next_offer_at: 35000 }, next_at: 35000 }),
      adv(20000, false, [], 35000),
      goHome([[6, 4]]),
      adv(21500, false, [], 35000),
      landed(6, 4, 'barrel'),
      snap({ help: { last_progress_at: 21500, next_offer_at: 41500 }, next_at: 41500 }),
      adv(41499, false, [], 41500),
      adv(41500, false, [[41500, 'help-offer', 2]], 51500),
      adv(45000, false, [], 51500),
      follow(4, 2),
      snap({ help: { offer: { level: 2, opened_at: 41500, closes_at: 51500 }, next_offer_at: null, last_progress_at: 45000 } }),
      // declined at 51500: the next is the latest of 51500 + 90000 and 45000 + 20000
      adv(51500, false, [[51500, 'offer-declined', 2]], 141500),
    ],
  }),
  kase({
    name: 'help-taps-gap',
    about: 'a tap 3999 ms after the last tap that counted is merged and changes nothing; at 4000 ms it counts; merged taps never move the gap on',
    covers: ['tassel.asking', 'tassel.help.offers.taking', 'tassel.help.levels[attention].nearest'],
    create: create({ offers: false }),
    steps: [
      reach(),
      tap(W, 2, 'climbed', p(8)),
      adv(3999, false, [], null),
      tap(W, 2, 'merged'),
      adv(4000, false, [], null),
      tap(W, 3, 'climbed'),
      adv(7999, false, [], null),
      tap(W, 3, 'merged'),
      adv(8000, false, [], null),
      tap(W, 4, 'climbed'),
      adv(10000, false, [], null),
      tap(W, 4, 'merged'),
      adv(11999, false, [], null),
      tap(W, 4, 'merged'), // 3999 ms after the tap at 8000, the last that counted
      adv(12000, false, [], null),
      tap(W, 5, 'climbed'),
      snap({ help: { level: 5, lasting: [4, 5], last_tap_at: 12000, offer: null, next_offer_at: null } }),
    ],
  }),
  kase({
    name: 'help-climb-to-together',
    about: 'each offer taken by a tap; giving help does not restart the stuck clock, so the next offer, one level up, is due at once (gap 6); once together is used no offer comes, and taps at together stay at 6',
    covers: ['tassel.help.offers.taking', 'tassel.help.offers.climbing', 'tassel.help.offers.lasting', 'tassel.help.levels'],
    create: create({ offers: true }),
    steps: [
      reach(),
      adv(20000, false, [[20000, 'help-offer', 2]], 30000),
      tap(W, 2, 'took climbed', p(8)),
      snap({ help: { level: 2, offer: null, last_offer_taken_at: 20000, next_offer_at: 20000, lasting: [] }, next_at: 20000 }),
      adv(20016, false, [[20000, 'help-offer', 3]], 30000),
      adv(24000, false, [], 30000),
      tap(W, 3, 'took climbed'),
      adv(24016, false, [[24000, 'help-offer', 4]], 34000),
      adv(28000, false, [], 34000),
      tap(W, 4, 'took climbed'),
      adv(28000, false, [[28000, 'help-offer', 5]], 38000), // t equal to the clock
      adv(32000, false, [], 38000),
      tap(W, 5, 'took climbed'),
      adv(32016, false, [[32000, 'help-offer', 6]], 42000),
      adv(36000, false, [], 42000),
      tap(W, 6, 'took climbed'),
      snap({ help: { level: 6, lasting: [4, 5, 6], offer: null, next_offer_at: null, last_offer_taken_at: 36000, last_tap_at: 36000 }, next_at: null }),
      adv(200000, false, [], null),
      tap(W, 6, ''),
      adv(202000, false, [], null),
      tap(W, 6, 'merged'),
    ],
  }),
  kase({
    name: 'help-merged-tap-keeps-offer',
    about: 'a tap less than 4 s after the last tap that counted is merged even while an offer shows, so it takes nothing and the offer stays open; the first tap 4 s on takes it, and the next offer is due at once (gap 6)',
    covers: ['tassel.asking', 'tassel.help.offers.taking', 'tassel.help.offers.climbing'],
    create: create({ offers: true }),
    steps: [
      reach(),
      adv(17000, false, [], 20000),
      tap(W, 2, 'climbed', p(8)),
      snap({ help: { level: 2, offer: null, next_offer_at: 20000, last_tap_at: 17000 }, next_at: 20000 }),
      adv(20000, false, [[20000, 'help-offer', 3]], 30000),
      adv(20999, false, [], 30000),
      tap(W, 2, 'merged'), // 3999 ms after the tap at 17000
      snap({ help: { level: 2, offer: { level: 3, opened_at: 20000, closes_at: 30000 }, last_tap_at: 17000, last_offer_taken_at: null } }),
      adv(21000, false, [], 30000),
      tap(W, 3, 'took climbed'),
      snap({ help: { level: 3, offer: null, last_tap_at: 21000, last_offer_taken_at: 21000, next_offer_at: 21000 }, next_at: 21000 }),
      adv(21000, false, [[21000, 'help-offer', 4]], 31000),
    ],
  }),
  kase({
    name: 'help-tap-without-offer',
    about: 'a tap with no offer showing gives the next level too; a later offer offers the level just above the highest used, and a declined offer leaves the level where it was',
    covers: ['tassel.help.offers.taking', 'tassel.help.offers.climbing', 'tassel.help.offers.declined'],
    create: create({ offers: true }),
    steps: [
      reach(),
      adv(5000, false, [], 20000),
      tap(W, 2, 'climbed', p(8)),
      adv(20000, false, [[20000, 'help-offer', 3]], 30000),
      adv(30000, false, [[30000, 'offer-declined', 3]], 120000),
      adv(31000, false, [], 120000),
      tap(W, 3, 'climbed'),
      adv(120000, false, [[120000, 'help-offer', 4]], 130000),
      adv(125000, false, [], 130000),
      tap(W, 4, 'took climbed'),
      adv(125000, false, [[125000, 'help-offer', 5]], 135000),
      adv(135000, false, [[135000, 'offer-declined', 5]], 225000),
      snap({ help: { level: 4, lasting: [4], offer: null, no_offer_until: 225000, next_offer_at: 225000, last_offer_taken_at: 125000, last_tap_at: 125000 } }),
    ],
  }),
  kase({
    name: 'help-offers-off',
    about: 'with offers off (every setup but start and at-roost-help) no offer ever comes, and taps still ask for help',
    covers: ['roost_core.interface[createRoost]', 'test_hook.setups.every_setup_but_start'],
    create: create({ offers: false }),
    steps: [
      reach(),
      adv(1000000, false, [], null),
      tap(W, 2, 'climbed', p(8)),
      snap({ offers_on: false, help: { level: 2, next_offer_at: null, offer: null }, next_at: null }),
    ],
  }),
  kase({
    name: 'help-held-offer-quiet',
    about: 'an offer that comes due while quiet waits and opens at the advance that clears quiet (gap 5); a tap while quiet still gives help at once',
    covers: ['tassel.quiet_during.held_by', 'roost_core.interface[advance]', 'tassel.help.offers.first_cue'],
    create: create({ offers: true }),
    steps: [
      reach(),
      adv(19000, true, [], null),
      adv(21000, true, [], null), // due at 20000: held
      snap({ quiet: true, help: { offer: null, next_offer_at: 20000 }, next_at: null }),
      tap(W, 2, 'climbed', p(8)),
      adv(23000, false, [[23000, 'help-offer', 3]], 33000),
      adv(33000, false, [[33000, 'offer-declined', 3]], 123000),
    ],
  }),
  kase({
    name: 'help-offer-open-through-quiet',
    about: 'an open offer keeps its 10 s while quiet and is declined during it; the 90 s count from its close',
    covers: ['tassel.quiet_during.held_by', 'tassel.help.offers.declined'],
    create: create({ offers: true }),
    steps: [
      reach(),
      adv(20000, false, [[20000, 'help-offer', 2]], 30000),
      adv(25000, true, [], 30000),
      adv(31000, true, [[30000, 'offer-declined', 2]], null),
      adv(32000, false, [], 120000),
    ],
  }),
];
