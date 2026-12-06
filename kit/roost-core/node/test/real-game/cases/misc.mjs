// The real game's cases (node/test/real-game.test.mjs): this file as it stood in node/tools/cases/ for
// kit/m1-roost.yaml 0.12.0, when these were golden cases, with only its import paths changed. They aren't
// golden cases now: they make the real game's calls (advance, tapTassel, helpTarget and say;
// roost_core.not_called) or use offers true.
//
// Odds and ends: extra arguments and extra keys are ignored; one long advance gives every timer due in its
// span, in time order, with equal times in the order line-end, line-start, line-pause, line-resume,
// offer-declined, help-offer (DESIGN.md, Events).

import { LINE, SPOTS, adv, ask, create, follow, g, goHome, kase, reach, say, snap, step } from '../../../tools/golden-dsl.mjs';

export default [
  kase({
    name: 'edge-extra-arguments',
    about: 'extra arguments and extra keys in where are ignored',
    covers: ['roost_core.where', 'roost_core.interface'],
    create: create({ offers: false }),
    steps: [
      step('reachRoost', [1, 2], { ok: true }),
      step('follow', [g(4), 'x', 5], { ok: true, order: 1 }),
      ask(
        {
          player: { x: 0, z: 4000, on: 'ground', y: 900, facing: 'north' },
          lost: { [g(5)]: { ...SPOTS[g(5)], y: 3 }, [g(6)]: SPOTS[g(6)], [g(7)]: SPOTS[g(7)], [g(8)]: SPOTS[g(8)], [g(9)]: SPOTS[g(9)], [g(10)]: SPOTS[g(10)] },
          extra: 'x',
        },
        'barrel',
        g(6),
        SPOTS[g(6)],
      ),
      step('advance', [1000, false, 'extra'], { ok: true, events: [], next_at: null }),
      step('goHome', [true], { ok: true, home: [{ gearling: g(4), perch: 'perch.04' }] }),
      step('say', [LINE.intro, 1000, 'x'], { ok: true, starts_at: 1000, queued: 0 }),
    ],
  }),
  kase({
    name: 'edge-one-long-advance',
    about: 'one advance across 400 s gives every offer, decline, line end and line start due in it, sorted by time, equal times in the fixed order',
    covers: ['roost_core.interface[advance]', 'tassel.help.offers.declined', 'tassel.lines_never_overlap'],
    create: create({ offers: true }),
    steps: [
      reach(),
      say(LINE.intro, 30000, 0, 0),
      say(LINE.foundRoof, 90000, null, 1),
      say(LINE.cheer, 5000, null, 2),
      adv(400000, false, [
        [20000, 'help-offer', 2],
        [30000, 'line-end', LINE.intro],
        [30000, 'line-start', LINE.foundRoof],
        [30000, 'offer-declined', 2],
        [120000, 'line-end', LINE.foundRoof],
        [120000, 'line-start', LINE.cheer],
        [120000, 'help-offer', 2],
        [125000, 'line-end', LINE.cheer],
        [130000, 'offer-declined', 2],
        [220000, 'help-offer', 2],
        [230000, 'offer-declined', 2],
        [320000, 'help-offer', 2],
        [330000, 'offer-declined', 2],
      ], 420000),
      snap({ t: 400000, help: { offer: null, no_offer_until: 420000, next_offer_at: 420000 }, line: null, next_at: 420000 }),
      follow(6, 1),
      goHome([[6, 4]]),
    ],
  }),
];
