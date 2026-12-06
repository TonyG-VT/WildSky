// The real game's cases (node/test/real-game.test.mjs): this file as it stood in node/tools/cases/ for
// kit/m1-roost.yaml 0.12.0, when these were golden cases, with only its import paths changed. They aren't
// golden cases now: they make the real game's calls (advance, tapTassel, helpTarget and say;
// roost_core.not_called) or use offers true.
//
// A call log with skipped advances, as logToCase turns one into a case (DESIGN.md, The log, replay and the
// golden route): the advances that gave nothing and left quiet as it was aren't logged, so the case puts
// one back before each call made at a later time, with answer null (not compared). test/log.test.mjs makes
// the same log by playing this frame by frame through onCall and checks that logToCase gives these steps.

import { LINE, SPOTS, adv, ask, create, follow, g, kase, p, reach, say, silent, snap, tap, where } from '../../../tools/golden-dsl.mjs';

export const LOG_W = where(0, 4000, 'ground', [5, 6, 7, 8, 9, 10]);

export const logSteps = [
  reach(),
  silent(1500, false),
  follow(4, 1),
  adv(3000, true, [], null), // a jump starts: quiet changes, so it is logged
  adv(3700, false, [], 21500),
  silent(10000, false),
  say(LINE.attention, 1800, 10000, 0),
  adv(11800, false, [[11800, 'line-end', LINE.attention]], 21500),
  silent(15000, false),
  tap(LOG_W, 2, 'climbed', p(8)),
  adv(21500, false, [[21500, 'help-offer', 3]], 31500),
  silent(25000, false),
  tap(LOG_W, 3, 'took climbed'),
  adv(25016, false, [[25000, 'help-offer', 4]], 35000),
  adv(35008, false, [[35000, 'offer-declined', 4]], 125000),
  silent(40000, false),
  // from (0, 4000): the barrel 424,000,000 is nearest
  ask(LOG_W, 'barrel', g(6), SPOTS[g(6)]),
];

export default [
  kase({
    name: 'log-skipped-advances',
    about: 'a roost-core call log of a build calling advance every frame, as logToCase makes it into a case: the skipped advances come back unchecked before each later call, and the logged ones are checked',
    covers: ['roost_core.rules', 'gates.list[G8-math]', 'test_hook.event_types[roost-core-call]'],
    create: create({ t: 0, offers: true }),
    steps: [...logSteps, snap({ t: 40000, help: { level: 3, no_offer_until: 125000, last_offer_taken_at: 25000 } })],
  }),
];
