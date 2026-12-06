// Extra arguments and extra keys are ignored (DESIGN.md, Arguments), in every call builds make.

import { SPOTS, create, g, kase, snap, step } from '../golden-dsl.mjs';

export default [
  kase({
    name: 'edge-extra-arguments',
    about: 'extra arguments and extra keys in where are ignored',
    covers: ['roost_core.where', 'roost_core.interface'],
    create: create({ offers: false }),
    steps: [
      step('reachRoost', [1, 2], { ok: true }),
      step('follow', [g(4), 'x', 5], { ok: true, order: 1 }),
      // from (0, 4000) with gearling.05 still lost: the barrel 424,000,000, gearling.07 436,000,000, the trellis's foot 442,000,000
      step(
        'askWay',
        [
          {
            player: { x: 0, z: 4000, on: 'ground', y: 900, facing: 'north' },
            lost: { [g(5)]: { ...SPOTS[g(5)], y: 3 }, [g(6)]: SPOTS[g(6)], [g(7)]: SPOTS[g(7)], [g(8)]: SPOTS[g(8)], [g(9)]: SPOTS[g(9)], [g(10)]: SPOTS[g(10)] },
            extra: 'x',
          },
          'extra',
        ],
        { ok: true, goal: 'barrel', point: g(6), at: SPOTS[g(6)] },
      ),
      step('goHome', [true], { ok: true, home: [{ gearling: g(4), perch: 'perch.04' }] }),
      step('landed', [g(4), 'x'], { ok: true, tally: 4, done: false, found: null }),
      { ...snap({ tally: 4, follow_count: 1, refused_calls: 0 }), args: ['x'] },
    ],
  }),
];
