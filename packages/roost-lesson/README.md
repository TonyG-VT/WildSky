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

The shell's `src/game/save.ts` discovers this package's exported `migrate` and supplies it to
`openKeeper` in `sectionReaders.roost`. The keeper then checks the lesson before the first write and can
archive an unreadable section under its own database key. On recovery from within the lesson, the keeper
also archives new `roost.unreadable` keys outside the player record so they survive New Player. The hookup
test bundles that production entry with Vite and opens both a good and a damaged checkpoint.

Mount the lesson using `examples/hookup.ts`. It reads the player's roost section, follows the shell's sound
switch and steps the lesson on the real game clock. Each frame may be a fractional number of milliseconds.

```ts
const roost = hookUpRoost(shell, stage);
// After each step of the shell's game clock
roost.frame();
```

This is the hookup's ordinary event handler. The stage receives every event. Each mount keeps the player ID
it opened with. If New Player commits while the old lesson is still leaving, its remaining checkpoints and
recovery retries are discarded. The README test compiles both snippets against the game's `Shell` when
available and runs the hookup on its actual clock.

```ts
const player = shell.save.current().player;
function playLessonEvent(e: LessonEvent): void {
  if (e.type === 'save' && shell.save.current().player === player) {
    shell.save.setSection('roost', e.data).catch(() => {});
  }
  stage.play(e);
}
```

When the roost section cannot be read, the hookup starts the child at dawn. A single keeper write puts the
original section at `sections['roost.unreadable']` and the new checkpoint at `sections.roost`. Existing
backups stay in place, with later ones numbered `.2`, `.3`, and so on. The child's name, look and other
sections carry over. The grown-up page says “We couldn't read the saved roost lesson, so it started again.”
If storage rejects the write, play continues and the next checkpoint retries both parts together.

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
- **Saves** use format 3. Each save event holds the full checkpoint. Rafi's worked example keeps the original
  count, the Gearlings in order and the landings already shown. Dawn keeps the child's answer and Rafi's recount
  progress. Each bell records delivery when it rings. The gust, jolt and decided hop-backs save their end state.
  Followers return to where they were found, an unfinished homecoming count starts fresh and separate groups
  keep their order. An open bell-bar question keeps every try. A pending ring keeps its answer and the Gearling
  Tassel selected. The reader checks that the pending answer, its consequence, the attempt and the grown-up
  record agree before any ring can play.
- **Record**: `lesson.record()` gives the attempts (the contract's per-attempt fields; never names, voices or
  times; only a rough long-pause flag), the facts for the grown-up page (their count of tries is the attempts' own),
  and the stages (S1 and S2 reach "supported" at most: never graded at the roost).
- **Lines**: the lesson asks for lines by kind and number (`LINE_KINDS`, `LINE_NUMBERS`: speaker, intent for the
  writer, and whether it is said more than once, which needs 8 versions). Pass a bank built from the voice index,
  `{ kind: { variants: [{ id, ms }] } }` or `{ kind: { byNumber: { 4: [{ id, ms }] } } }`; `bankProblems(bank)`
  lists what it lacks. Until then `standInBank()` stands in with estimated lengths.
- **Times**: every working time is in `TIMES` and `HELP_TIMES` (`src/data.ts`), each with where it comes from; the
  help clock's are the contract's. Tune the rest in play.

## Changing a released save format

Format 3 is the candidate for the first player copy. Formats 1 and 2 came from unpublished builds. From the first
copy a player receives, keep representative, anonymous checkpoint fixtures emitted by that exact release,
including the release identifier, the open question before and after each answer, and saves between landings
and bell strikes. Keep a record of the next events and the grown-up facts from uninterrupted play.

For each later change, increment `SAVE_VERSION` in `src/data.ts` and the shell's stored database version in
the **same release**. Add a one-version migration in `migrate`, run the complete migration chain on a copy,
then validate the result. Test every supported shipped fixture through the public hookup. Compare the next
events, board, remaining work and original answers with continuous play, and close and reopen the migrated
save again. Also run the shell's two-window test with formats N and N+1. The older window must close its
connection on upgrade, stop writing and ask for a reload. Confirm an attempted old write leaves the newer
save intact. Run tests that need persistence without `?fresh=1`, which is a memory-only shell test run.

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
