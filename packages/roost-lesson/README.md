# roost-lesson: Rafi's roost, the demo's first math lesson, as plain code

The lesson's rules, built from the demo design's part 7 (`docs/superpowers/specs/2026-12-05-playable-demo-design.md`)
and the full lesson design (`~/ai-runs/aetherwild-demo/design-2026-12-05/roost-lesson.md`), in the way of
`kit/roost-core` 1.0.0 (its counting and help clock): no clock of its own, no randomness but the seeded order of
line versions, whole numbers only, nothing from the engine, the browser or Node. The 3D side shows, plays and
animates what it says, and never decides these itself.

In short: the child counts Rafi's three at dawn and tells him how many on the roost's brass bell bar; finds the
seven runaways; counts each homecoming up onto the perches from the number on Rafi's board (a number sends a
Gearling to the perch with that number, so a count from one bumps, a double leaves a gap, past ten there is no
perch, and a miss ends that count); meets the cover over the top row at five; counts all ten to ring the bell of
ten; after the windmill's jolt tells how many will be home (the check, whose first answer is the lesson's
evidence, with no help before it); brings the last two home; and Rafi thanks the child for what they really did.

## Using it

```ts
import { createRoostLesson } from '../packages/roost-lesson/src/index.ts';

const lesson = createRoostLesson({
  t: clock.now(),              // the game clock (rh-game-clock), whole ms
  sound: shell.sound.on(),     // false: the game's own sound is off, at zero, or couldn't start
  save: shell.save.read().sections.roost,   // undefined for a first play
  lines: bankFromVoiceIndex,   // optional; stand-in lengths until the voices exist
  places,                      // optional perch and trellis positions, for "the nearest"
  onEvent: (e) => stage.play(e),
});
// every frame
lesson.advance(clock.now());
// every tap, click, Enter on the ring of light, or controller button: one input layer
lesson.touch(id, where);       // ids: board, cover.5, cover, gearling.01..10, bell.1..10, bar, tassel
lesson.touchables();           // what can be tapped now, and what a tap does
// what the movement lane sees
lesson.reachRoost();           // the child first comes within about 6 m
lesson.follow(id);             // a runaway starts following (walked near, came down the trellis, rolled out)
lesson.arrive();               // followers within about 3 m of the roost's front
lesson.walkAway(); lesson.walkBack();      // about 6 m
lesson.setQuiet('climb', true);           // jump, climb, push, carry, fall: Tassel stays quiet
lesson.setSound(false); lesson.progress(); lesson.askWay(where);
// for reloads and lost devices: everything that should be on screen now
lesson.snapshot();
```

Every call answers `{ ok, events, ... }` or `{ ok: false, refused, events }` and never throws. A refused call
changes nothing. Only `createRoostLesson` throws: a `TypeError` or `RangeError` for wrong options, and a
`SaveError` for a save it can't read (one from a newer copy of the game included): keep that save, never
overwrite it, and say so.

- **Events** (`src/data.ts`, `EVENT_TYPES`, `TASSEL_DOES`, `RAFI_DOES`: the word list, which a test holds every
  play to): `say` (speaker, kind, number, line id, `ends_at`), `hop` (with `arrives_at` and `back_at`), `land`,
  `bump`, `gap`, `no-perch`, `back-in-line`, `chime` (hollow, muffled), `plate`, `board` (marks and number, always
  equal to the Gearlings on perches), `empty-glow`, `cover`, `ring`, `bell-of-ten`, `cheer`, `help`,
  `help-target`, `scaffold`, `tassel`, `rafi`, `save`, `attempt`, `done`, and the rest in the list.
- **Saves**: each `save` event carries the whole lesson section; write it to `sections.roost` at once (one
  transaction each, the contract's atomic rule). `migrate(raw)` reads it, and refuses a save from a newer copy.
  Followers go back to where they were found; a count in progress isn't saved; the check stays cues-off with no
  help until its first answer; a reload while the bar rings plays it once from what was saved.
- **Record**: `lesson.record()` gives the attempts (the contract's per-attempt fields; never names, voices or
  times; only a rough long-pause flag), the facts for the grown-up page, and the stages (S1 and S2 reach
  "supported" at most: never graded at the roost).
- **Lines**: the lesson asks for lines by kind and number (`LINE_KINDS`, `LINE_NUMBERS`: speaker, intent for the
  writer, and whether it is said more than once, which needs 8 versions). Pass a bank built from the voice index,
  `{ kind: { variants: [{ id, ms }] } }` or `{ kind: { byNumber: { 4: [{ id, ms }] } } }`; `bankProblems(bank)`
  lists what it lacks. Until then `standInBank()` stands in with estimated lengths.
- **Times**: every working time is in `TIMES` and `HELP_TIMES` (`src/data.ts`), each with where it comes from; the
  help clock's are the contract's. Tune the rest in play.

## Checks

```
PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node packages/roost-lesson/gate.mjs
```

Strict types; the engine-boundary and timer lints (game-mechanics skill); the tests (`test/`): every counting
rule on every case, all 368 routes home (their turns match the design's own simulation number for number), every
beat and consequence, Tassel's timings to within 100 ms and its ladder in each problem, saves at every save point,
the record's privacy, seeded random play with every invariant after every call and the end always reachable, the
bot players (`bots/`, report in `bots/report.json`) and a purity scan; the problem set made from the lesson's own
code (`math/`), the math-feedback check and a fresh agent's cold solve. About 8 seconds. Deeper random play:
`ROOST_PROPERTY_RUNS=3000 node --disable-warning=ExperimentalWarning --test packages/roost-lesson/test/property.test.ts`.

`test/debug-run.mjs` and `bots/debug-play.mjs` replay one random run or one bot and print where it ended.
