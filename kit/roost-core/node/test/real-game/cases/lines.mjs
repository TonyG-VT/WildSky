// The real game's cases (node/test/real-game.test.mjs): this file as it stood in node/tools/cases/ for
// kit/m1-roost.yaml 0.12.0, when these were golden cases, with only its import paths changed. They aren't
// golden cases now: they make the real game's calls (advance, tapTassel, helpTarget and say;
// roost_core.not_called) or use offers true.
//
// The line queue (tassel.lines_never_overlap, BOC-28) and quiet (tassel.quiet_during, BOC-97): first in,
// first out; Tassel's lines held while quiet; a jump, a climb and a fall each pausing a Tassel line, which
// resumes with its end moved later by the time it was paused; Rafi's lines playing on; lines asked for while
// a line is paused; the found lines 1 second after the landing that finishes their group (BOC-40).
// The quiet spans are test values the cases choose: a 750 ms jump, a 4200 ms climb with a 700 ms jump on
// the roof, and a 2000 ms fall back to safe ground.

import { LINE, adv, create, follow, goHome, kase, landed, p, reach, say, snap, tap, where } from '../../../tools/golden-dsl.mjs';

const W = where(0, 4000, 'ground', []);

export default [
  kase({
    name: 'lines-queue-fifo',
    about: 'lines wait in the order they were asked for, whoever speaks them, and each starts at the exact time the one before ends',
    covers: ['tassel.lines_never_overlap', 'roost_core.interface[say]'],
    create: create({ offers: false }),
    steps: [
      say(LINE.intro, 5000, 0, 0),
      say(LINE.attention, 1800, null, 1),
      say(LINE.foundRoof, 2600, null, 2),
      say(LINE.strategy, 2100, null, 3),
      snap({
        line: { id: LINE.intro, started_at: 0, ends_at: 5000, remaining_ms: null },
        line_queue: [
          { id: LINE.attention, length_ms: 1800 },
          { id: LINE.foundRoof, length_ms: 2600 },
          { id: LINE.strategy, length_ms: 2100 },
        ],
        next_at: 5000,
      }),
      adv(4999, false, [], 5000),
      adv(5000, false, [[5000, 'line-end', LINE.intro], [5000, 'line-start', LINE.attention]], 6800),
      adv(20000, false, [
        [6800, 'line-end', LINE.attention],
        [6800, 'line-start', LINE.foundRoof],
        [9400, 'line-end', LINE.foundRoof],
        [9400, 'line-start', LINE.strategy],
        [11500, 'line-end', LINE.strategy],
      ], null),
      say(LINE.cheer, 1000, 20000, 0),
    ],
  }),
  kase({
    name: 'lines-tassel-held-while-quiet',
    about: 'a Tassel line asked for while quiet waits, and the lines behind it wait too, until the advance that clears quiet; a Tassel line at the head when a line ends while quiet waits the same way',
    covers: ['tassel.quiet_during.held_by', 'tassel.lines_never_overlap', 'roost_core.interface[advance]'],
    create: create({ offers: false }),
    steps: [
      adv(1000, true, [], null),
      say(LINE.attention, 1800, null, 1),
      say(LINE.intro, 5000, null, 2),
      snap({ line: null, line_queue: [{ id: LINE.attention, length_ms: 1800 }, { id: LINE.intro, length_ms: 5000 }], next_at: null, quiet: true }),
      adv(3000, false, [[3000, 'line-start', LINE.attention]], 4800),
      adv(4800, false, [[4800, 'line-end', LINE.attention], [4800, 'line-start', LINE.intro]], 9800),
      adv(6000, true, [], 9800), // a Rafi line plays on: no pause
      say(LINE.strategy, 2100, null, 1),
      adv(10000, true, [[9800, 'line-end', LINE.intro]], null), // strategy waits while quiet
      say(LINE.foundBarrel, 2400, null, 2),
      adv(11000, false, [[11000, 'line-start', LINE.strategy]], 13100),
      adv(14000, false, [[13100, 'line-end', LINE.strategy], [13100, 'line-start', LINE.foundBarrel]], 15500),
    ],
  }),
  kase({
    name: 'lines-pause-jump',
    about: 'a 750 ms jump interrupts a Tassel line: it pauses with 1200 ms left, resumes as the jump ends, and ends 750 ms later than it would have; the Rafi line queued behind it waits',
    covers: ['tassel.quiet_during.paused_line', 'roost_core.rules', 'test_hook.event_types[line-pause]', 'test_hook.event_types[line-resume]'],
    create: create({ offers: false }),
    steps: [
      say(LINE.attention, 1800, 0, 0),
      say(LINE.foundRoof, 2600, null, 1),
      adv(600, true, [[600, 'line-pause', LINE.attention]], null),
      snap({ line: { id: LINE.attention, started_at: 0, ends_at: null, remaining_ms: 1200 }, line_queue: [{ id: LINE.foundRoof, length_ms: 2600 }], quiet: true, next_at: null }),
      adv(1000, true, [], null),
      adv(1350, false, [[1350, 'line-resume', LINE.attention]], 2550),
      snap({ line: { id: LINE.attention, started_at: 0, ends_at: 2550, remaining_ms: null }, next_at: 2550 }),
      adv(2550, false, [[2550, 'line-end', LINE.attention], [2550, 'line-start', LINE.foundRoof]], 5150),
    ],
  }),
  kase({
    name: 'lines-pause-climb',
    about: 'a 4200 ms climb pauses a Tassel line and a 700 ms jump on the roof pauses it again; lines asked for while it is paused wait behind it, Rafi’s included, and start in order',
    covers: ['tassel.quiet_during.paused_line', 'tassel.lines_never_overlap'],
    create: create({ offers: false }),
    steps: [
      say(LINE.strategy, 2100, 0, 0),
      adv(500, true, [[500, 'line-pause', LINE.strategy]], null),
      say(LINE.attention, 1800, null, 1), // a paused line counts as playing
      say(LINE.foundBarrel, 2400, null, 2),
      adv(4700, false, [[4700, 'line-resume', LINE.strategy]], 6300),
      adv(5200, true, [[5200, 'line-pause', LINE.strategy]], null),
      snap({ line: { id: LINE.strategy, started_at: 0, ends_at: null, remaining_ms: 1100 } }),
      adv(5900, false, [[5900, 'line-resume', LINE.strategy]], 7000),
      adv(7000, false, [[7000, 'line-end', LINE.strategy], [7000, 'line-start', LINE.attention]], 8800),
      adv(8800, false, [[8800, 'line-end', LINE.attention], [8800, 'line-start', LINE.foundBarrel]], 11200),
      snap({ line: { id: LINE.foundBarrel, started_at: 8800, ends_at: 11200, remaining_ms: null }, line_queue: [] }),
    ],
  }),
  kase({
    name: 'lines-pause-fall',
    about: 'a fall keeps Tassel quiet until the player is back on safe ground 2 s later: the line pauses at the fall and plays on from there',
    covers: ['tassel.quiet_during.paused_line', 'tassel.fall_return'],
    create: create({ offers: false }),
    steps: [
      adv(10000, false, [], null),
      say(LINE.attention, 1800, 10000, 0),
      adv(10400, true, [[10400, 'line-pause', LINE.attention]], null),
      adv(12400, false, [[12400, 'line-resume', LINE.attention]], 13800),
      adv(14000, false, [[13800, 'line-end', LINE.attention]], null),
    ],
  }),
  kase({
    name: 'lines-same-time-edges',
    about: 'quiet turning true at the moment one line ends and a Tassel line starts: the timers run first, so it starts and pauses at once; quiet clearing at the moment a Rafi line ends: the held Tassel line starts then',
    covers: ['tassel.quiet_during.paused_line', 'roost_core.interface[advance]'],
    create: create({ offers: false }),
    steps: [
      say(LINE.intro, 1000, 0, 0),
      say(LINE.attention, 1800, null, 1),
      adv(1000, true, [[1000, 'line-end', LINE.intro], [1000, 'line-start', LINE.attention], [1000, 'line-pause', LINE.attention]], null),
      snap({ line: { id: LINE.attention, started_at: 1000, ends_at: null, remaining_ms: 1800 } }),
      adv(2000, false, [[2000, 'line-resume', LINE.attention]], 3800),
      adv(3800, true, [[3800, 'line-end', LINE.attention]], null),
      say(LINE.foundRoof, 1000, 3800, 0), // a Rafi line starts while quiet
      say(LINE.strategy, 2100, null, 1),
      adv(4800, false, [[4800, 'line-end', LINE.foundRoof], [4800, 'line-start', LINE.strategy]], 6900),
    ],
  }),
  kase({
    name: 'lines-rafi-through-quiet',
    about: 'a Rafi line never pauses: it plays on through quiet and ends while quiet, and the Tassel line behind it waits until quiet clears',
    covers: ['tassel.quiet_during.paused_line', 'tassel.quiet_during.held_by'],
    create: create({ offers: false }),
    steps: [
      say(LINE.intro, 5000, 0, 0),
      adv(1000, true, [], 5000),
      say(LINE.attention, 1800, null, 1),
      adv(6000, true, [[5000, 'line-end', LINE.intro]], null),
      adv(7000, false, [[7000, 'line-start', LINE.attention]], 8800),
    ],
  }),
  kase({
    name: 'lines-found-lines',
    about: 'the found lines asked for 1 second after the landing that finishes each group: the roof line starts at once, the barrel line waits for it, and the long-grass line waits for a Tassel line; the count and the cheer follow',
    covers: ['rafi.reactions.when', 'tassel.lines_never_overlap', 'audio.counting_chimes.timing', 'rafi.cheer'],
    create: create({ offers: false }),
    steps: [
      reach(),
      follow(4, 1),
      follow(5, 2),
      follow(6, 3),
      goHome([[4, 4], [5, 5], [6, 6]]),
      adv(1500, false, [], null),
      landed(4, 4),
      adv(3000, false, [], null),
      landed(5, 5, 'roof'),
      adv(4000, false, [], null),
      say(LINE.foundRoof, 2600, 4000, 0),
      adv(4500, false, [], 6600),
      landed(6, 6, 'barrel'),
      adv(5500, false, [], 6600),
      say(LINE.foundBarrel, 2400, null, 1),
      adv(6600, false, [[6600, 'line-end', LINE.foundRoof], [6600, 'line-start', LINE.foundBarrel]], 9000),
      adv(10000, false, [[9000, 'line-end', LINE.foundBarrel]], null),
      follow(7, 4),
      follow(8, 5),
      follow(9, 6),
      follow(10, 7),
      goHome([[7, 7], [8, 8], [9, 9], [10, 10]]),
      adv(11500, false, [], null),
      landed(7, 7),
      adv(13000, false, [], null),
      landed(8, 8),
      adv(14500, false, [], null),
      landed(9, 9),
      adv(15000, false, [], null),
      tap(W, 2, 'climbed', p(10)), // perch.10 is the only one not yet full: gearling.10 is still on its way
      say(LINE.attention, 3000, 15000, 0),
      adv(16000, false, [], 18000),
      landed(10, 10, 'long-grass'),
      adv(17000, false, [], 18000),
      say(LINE.foundGrass, 3000, null, 1),
      adv(18000, false, [[18000, 'line-end', LINE.attention], [18000, 'line-start', LINE.foundGrass]], 21000),
      adv(21000, false, [[21000, 'line-end', LINE.foundGrass]], null),
      adv(21500, true, [], null), // chime 1, 0.5 s after the last found line ends; quiet for the count
      adv(32000, false, [], null),
      say(LINE.cheer, 4200, 32000, 0),
      adv(36200, false, [[36200, 'line-end', LINE.cheer]], null),
    ],
  }),
];
