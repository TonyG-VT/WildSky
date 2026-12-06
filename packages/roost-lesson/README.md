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

The game hooks the lesson to the shell (lane/game-shell's `src/game/shell.ts`) as `examples/hookup.ts` does; these
are its lines, and `test/readme.test.ts` runs them on the shell's real game clock (rh-game-clock), whose `now` is a
property in fractions of a millisecond (an ordinary 60 Hz frame is 16.667 ms):

```ts
lesson = createRoostLesson({
  t: Math.floor(shell.clock.now), // the game clock, in whole ms
  sound: !shell.sound.off(),
  save: shell.save.section('roost'), // undefined for a first play
  onEvent: (e) => {
    // each save event is the whole section, written at once (one transaction each); lesson.save() is the same
    if (e.type === 'save') shell.save.setSection('roost', e['data']).catch(() => {});
    stage.play(e);
  },
});
// every frame, after the shell steps its clock (and lesson.setSound(...) when the menu's Sound switch changes)
lesson.advance(Math.floor(shell.clock.now));
```

`createRoostLesson` throws a `SaveError` for a save it can't read: a damaged one, or one from a newer copy of the
game. Then open no lesson over it and write nothing to `sections.roost`: keep the save exactly as it is and let the
shell say so (the example returns `{ lesson: null, unreadable }`). Fractions of a millisecond are taken down to whole
ms by the lesson too, so a clock value passed straight in still works.

The rest of the calls:

```ts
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
lesson.save();                 // the latest checkpoint: the same data as the latest save event, at every moment
```

Every call answers `{ ok, events, ... }` or `{ ok: false, refused, events }` and never throws. A refused call
changes nothing. Only `createRoostLesson` throws: a `TypeError` or `RangeError` for wrong options, and a
`SaveError` for a save it can't read (above).

- **Events** (`src/data.ts`, `EVENT_TYPES`, `TASSEL_DOES`, `RAFI_DOES`: the word list, which a test holds every
  play to): `say` (speaker, kind, number, line id, `ends_at`), `hop` (with `arrives_at` and `back_at`), `land`,
  `bump`, `gap`, `no-perch`, `back-in-line`, `chime` (hollow, muffled), `plate`, `board` (marks and number, always
  equal to the Gearlings on perches), `empty-glow`, `cover`, `ring`, `bell-of-ten`, `cheer`, `help`,
  `help-target`, `scaffold`, `tassel`, `rafi`, `save`, `attempt`, `done`, and the rest in the list.
- **Saves** (version 2; `migrate(raw)` reads version 1 too): each `save` event carries the whole lesson section;
  write it to `sections.roost` at once (one transaction each, the contract's atomic rule). Every save is a checkpoint
  a reopen plays on from: what is moving when it is made is saved where it ends (Rafi's example, the gust, the jolt,
  the Gearlings hopping back down after too many at the check), and the record is saved with it. The dawn is saved
  the moment the child tells Rafi a number; all ten counted is saved as the count completes. Followers go back to
  where they were found; a count in progress isn't saved; Gearlings waiting apart stay apart, in the order they came.
  A reopened told question (the check, the last two) keeps every try, Rafi asks it again, and the check stays
  cues-off with no help until its first answer; a reload while the bar rings plays it once from what was saved.
  `migrate` checks every field and the world in it (one Gearling on one perch, perches full from 1 up, the line's
  order, the check's five, three and two) and refuses anything else with a `SaveError`, never changing what it was
  given.
- **Record**: `lesson.record()` gives the attempts (the contract's per-attempt fields; never names, voices or
  times; only a rough long-pause flag), the facts for the grown-up page (their count of tries is the attempts' own),
  and the stages (S1 and S2 reach "supported" at most: never graded at the roost).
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

The gate exits 0 only when every check ran and passed: a check that can't run here (its tool, or the studio skill
script it uses, is missing) fails it, and so does one that exits 0 without saying its result. `--dry-run` only says
whether every check can run; `--partial` runs what can and says it is partial, not the gate. The game's own gate
runs this file.

Strict types (the examples too); the engine-boundary and timer lints (game-mechanics skill); the tests (`test/`):
every counting rule on every case, all 368 routes home (their turns match the design's own simulation number for
number), every beat and consequence, Tassel's timings to within 100 ms and its ladder in each problem, saves at every
save point, each finding of Codex's review reopened mid-reaction (`test/review.test.ts`), the record's privacy,
seeded random play from the start and from the check with every invariant after every call (save() always the latest
save event, every save read back) and the end always reachable, the bot players (`bots/`, report in
`bots/report.json`), the README's hookup on the real game clock, and a purity scan; the problem set made from the
lesson's own code (`math/`), the math-feedback check and a fresh agent's cold solve. About 20 seconds. Deeper random
play: `ROOST_PROPERTY_RUNS=3000 ROOST_PROPERTY_CHECK_RUNS=3000 node --disable-warning=ExperimentalWarning --test packages/roost-lesson/test/property.test.ts`.

`test/debug-run.mjs RUN [SEED] [jolt]` and `bots/debug-play.mjs` replay one random run or one bot and print where it
ended.
