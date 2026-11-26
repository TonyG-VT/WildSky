# Where each method lives in Riverheart (examples to read)

Read this when you want to see a method working in a real game before you build it. Paths are in the repo `~/Code/nerdy-games/riverheart` (main 87bc55b, 2026-11-26) unless they start with `~`. Riverheart's own words (lessons, math, characters) are its design, not a default: copy the method, never the content.

## The logic layer and its guards

| Method | Files | Evidence |
|---|---|---|
| Engine-free rules (the "MathCore"): plain TypeScript, frozen plain-JSON items | `src/math/`, `src/math/README.md` | The gate's boundary step in check4 (`~/ai-runs/riverheart/wed/check4/gate.log`): "engine files: 100 (31031 lines), engine-free files: 232 (36263 lines)". |
| Boundary lint | `tools/check/engine-boundary.mjs` (folders `stage, render, actors, world, props, player`) | Every gate; this skill's `engine-boundary.mjs` gives the same counts on a copy of `src/`. |
| Strict compile of the logic folders | `tsconfig.strict.json`: `lib ["ES2022"]`, `types []`, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`; covers `src/core/clock`, `src/core/shapes`, `src/math`, `src/reading/lines` | The gate's typecheck step (4 projects, 1.6 s in check4). |
| Purity test | `test/math/purity.test.ts`: strips comments, bans `Math.random`, `Date`, timers, `window`, `document`, `localStorage`, `globalThis`, `process`, `require`, `fetch`, `eval`, `Function` and more; only relative imports, no `import(`; sanity line `importing > FILES.length - 3`; files under 320 lines; items `Object.isFrozen` and equal after a JSON round trip | The gate's tests step. |
| Shared shapes contract, frozen and only growing | `src/core/shapes/README.md` ("frozen on 24 November 2026. They only grow ... Only the lead changes these files") | Held through four builds. |
| One game clock (pause, speed, step, seek, rewind, marks; waits and tweens on game time) | `src/core/clock/`, its `README.md`; the only wall-time file is `src/core/clock/driver.ts` | Tests in `test/core/clock`, the browser test `test/browser/clock-driver.browser.test.ts`. |
| Timer and date lint | `tools/lint/lint-timers.mjs`, tests `tools/lint/test/` | The gate's timers step: `node tools/lint/lint-timers.mjs src --allow src/core/clock/driver.ts --allow src/core/today.ts --ban Date`. |
| The date read in one file, injected | `src/core/today.ts` (`localDate()`); `createGame({ today })` in `src/core/game.ts:28,117` | `test/core/days.test.ts`: two dates give two days and mastery, two sittings on one date stay one day. |

## Randomness, content and the runner

| Method | Files | Evidence |
|---|---|---|
| Seeded generator | `src/math/rng.ts` (sfc32, SplitMix32, FNV-1a; `fork(label)`) | `test/math/rng.test.ts` pins the first five outputs of seeds 0, "mathcore", "golden#3", and int(7) over 70,000 draws below chi-square 22.5. |
| Seeds named after what they are | `src/lessons/runner.ts:75` (per draw `${session.seed}#${step.id}.${index}.${used}`), `:100` (per session `${child}/${lesson}/day-${day}`) | Same items every run for a fixed child id (`test/helpers/bots.ts`, `makeBotGame`). |
| Content as data, validated in plain words | `content/lessons/*.lesson.json`; `lessonProblems()` and `parseLesson()` in `src/lessons/validate.ts` | `test/lessons/runner.test.ts` plays every lesson file. |
| One runner, a pluggable presenter with a plain fallback | `src/lessons/plays/play.ts` (the `Play` hooks), `src/lessons/plays/index.ts` (`playFor()` falls back to `plainPlay`) | "a new lesson is mostly a new data file" (`play.ts` header). |
| A word list as the contract with the 3D side | `src/lessons/stage-words.ts`, `test/lessons/stage-words.test.ts` | Plays a solver, guessers and a quiet child through every chapter; fails on any unlisted word. |

## Input, answers, help, saves

| Method | Files | Evidence |
|---|---|---|
| One input layer for every answer | `src/lessons/hands.ts` (`createHands`: `touchables`, `touch`, `busy`, `moves`); taps in `src/props/taps.ts` | `test/lessons/levels-by-hand.test.ts`: both lessons answered by hands alone at every reading level. |
| A stray answer refused with a reason | `src/core/router.ts:181` ("nothing is being asked") | Bots fail on a refused answer (`test/helpers/play.ts`). |
| How an ask is answered, decided once when it opens | `src/lessons/answering.ts`, and `way` in `src/player/views.ts` ("a send stays a send once every seat is full") | Fix e7ad6b4, 2026-11-26 11:04, after check3. |
| Timed help on the game clock, reset by the player's moves | `src/lessons/runner.ts:251` (`onRewind: 'cancel'`), `src/lessons/busy.ts` | `runner.test.ts`: no help at 4,900 ms, a pulse 200 ms later; `hands.test.ts`: taps 3 s apart bring no help. |
| Withdrawing an open ask | `AskWithdrawnError` in `src/core/router.ts:124,341` (AbortController) | In the code only: no test names it (checked 2026-11-26). |
| A rewind that undoes the player's moves | moves sent as stage commands between ask and answer (`hands.ts`); props join through `mark`, `rewinding`, `sync` in `src/props/layer.ts` | `hands.test.ts`: the rewind clears her moves. |
| Saves: versioned, migrations, newer-save refusal, memory fallback, day rollover | `src/core/save.ts` (`migrate`, `SaveTooNewError`, `onDate`) | `test/core/save.test.ts`, `test/core/days.test.ts`. |

## Tests in Node

| Method | Files | Evidence |
|---|---|---|
| A stub of the 3D side on the game clock | `src/core/stub-stage.ts` (`STUB_MS` durations, command log, glow, marks, snapshots) | `test/core/stub-stage.test.ts`; every lesson and bot test runs on it. |
| The play loop | `test/helpers/play.ts` (`play(rig, bot, done, limitMs = 900_000)`, 100 ms steps) | Throws "still playing after N ms of game time". |
| Bots | `test/helpers/bots.ts` (`solver`, `misser`, `guesser`, `checkingSpeaker`) | The tests step: 1,692 tests in 120 files in 12.8 s (check4). |
| A recording wrapper around the stub | `test/lessons/pebbles.test.ts` (snapshots the box at every `spawn sentence` and every line) | Guards check3's false sums and the planted miss. |
| Property tests, fixed seed | `test/math/properties.test.ts` (`{ seed: 20261124, numRuns: 100 }`; brute-force single-answer search) | The tests step. |
| Reachability | `test/math/reachability.test.ts` with `test/math/variants.ts` | The tests step. |
| Golden items | `test/math/golden.test.ts`, `test/math/golden/items.json` | Re-pin: `UPDATE_GOLDEN=1 npx vitest run test/math/golden.test.ts`, then review the diff. |
| Bot scenarios | `test/bots/scenarios.ts`, `scenarios.test.ts`, `tools/bots/` | `checks/bots/report.json`; see `bot-scenarios.md`. |
| Browser plays with no server | `test/browser/built-page.ts` (Playwright `context.route` serves `dist/` at `http://localhost`) | 75 browser tests (check4). The browser side belongs to the build-checks skill. |
