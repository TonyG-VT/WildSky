# Bot scenarios: the runner, the adapter, the format

Read this when you write bot scenarios for a game with `scripts/bot-scenarios.mjs`, or when you build a game's own runner the way Riverheart did (`test/bots/scenarios.ts`).

## Contents
- Running it
- The adapter (what the game gives the runner)
- A scenario
- The bots
- The checks
- The rules that make quiet failures loud
- The report
- Riverheart's own runner (what it has that this one doesn't)

## Running it

```sh
PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" \
  node ~/.claude/skills/game-mechanics/scripts/bot-scenarios.mjs \
  --adapter test/bots/adapter.mjs --scenarios tools/bots/scenarios --report checks/bots/report.json
```

`--only id,id` plays just those (plus the witnesses their `never` checks name) and leaves the report alone. `--json` prints the report. Exit code: 0 all passed, 1 a scenario failed or wasn't offered, 2 usage or format error. The adapter is plain ESM; if the game is TypeScript, either run the runner through the game's test tool (vitest imports TS) or build the engine-free modules first. The toy in `scripts/example/` is a complete adapter and scenario folder.

## The adapter

An ESM module that exports:

| Export | Needed | What it does |
|---|---|---|
| `startSitting({ scenario, variant, seed, day, date, store })` | yes | Makes the game for one sitting on its test clock and its stub of the 3D side, and returns a sitting (below). `date` is `YYYY-MM-DD`, day 1 = `setup.firstDate` (default 2026-01-01); pass it into the game's date option so the game never reads the real date. |
| `right(ask)` | yes | The right answer to an ask. Bots read it, so they are not cold players. |
| `mistake(ask, id)` | for missers | The answer a named mistake gives on this ask, or `undefined` when this ask can't show it. |
| `range(ask)` | for guessers | `[lo, hi]` where a guesser guesses (default `[0, bot.top ?? 10]`). |
| `realWork(ask)` | for dodgers | The touchable ids that would be the real work (the piece that is the answer), which the dodger never touches. Return `[]` if none. |
| `unmet(scenario)` | for skips | Why the content can't offer what `scenario.requires` asks for, or `null` when it can. |
| `predicates` | for checks | `{ name: (play) => boolean }`. `play` holds `events` (the event log at the end), `sittings`, `finished`, `stuck`, `gaveUp`, `errors`, `made`, `variant`, `seed`. |
| `createStore({ scenario, variant, seed })` | no | One store per play, shared by its sittings (the save). Default `{}`. |
| `matches(ask, where)` | no | Whether an ask matches a misser's `where`. Default: every field of `where` equals the ask's. |

A sitting is `{ now(), advance(ms), state(), answer(value), touchables(), touch(id), events(), close?() }`:
- `now()` is game ms; `advance(ms)` steps the game clock (it may return a promise).
- `state()` returns `{ ended, error?, ask? }`; an ask is plain data with an `id` and, when the game counts them, `tries`.
- `answer(value)` returns `{ accepted, reason? }`. A refused answer fails the play.
- `touchables()` and `touch(id)` must be the same layer the player's input goes through (taps and clicks call `touch`), or the dodger proves nothing. `touch` returns false when the touch was refused (a move still running); the dodger tries again next step.
- `events()` is the event log as plain data (it can span days).

## A scenario

`index.json` lists the files and the declared skips; each file is `{ "v": 1, "scenarios": [...] }`.

```json
{ "files": ["door.bots.json"], "skipped": [{ "id": "door.misser.backwards", "why": "no code can show it yet" }] }
```

```json
{
  "id": "door.dodger",
  "requires": { "mistake": "one-up" },
  "setup": { "days": 1, "seeds": [1, 2], "variants": [null], "limitMs": 120000, "stepMs": 100, "firstDate": "2026-01-01" },
  "bot": { "kind": "dodger", "quietMs": 0 },
  "expect": [{ "check": "never", "name": "opened", "witness": "door.solver" }]
}
```

- `setup` is passed whole to the adapter, so a game adds its own fields there (the toy reads `variant` and `tasks`; Riverheart's scenarios had `jump`, `child`, `levels` and `presenter`).
- `variants` repeats each play per value (Riverheart repeated every scenario at each reading level); `seeds` gives guessers and dodgers one play each; `days` plays that many sittings on one store, each on the next date.
- `limitMs` is game time per sitting (default 7,200,000, Riverheart's two hours); `stepMs` is the clock step between bot moves (default 100, as Riverheart).

## The bots

| Bot | What it does | Fields |
|---|---|---|
| `solver` | Answers `right(ask)`. | `quietMs` |
| `misser` | On the first ask with `tries` 0 that `where` matches and that can show `mistake`, answers the mistake `times` times (default 1), then right. If no ask offers it, the scenario is not-offered (fails). | `mistake`, `where`, `times`, `quietMs` |
| `guesser` | Answers at random in `range(ask)` from an LCG, `Math.imul(state, 1664525) + 1013904223`, seeded per play (Riverheart's `guesser`). Never reads the answer. | `top`, setup `seeds` |
| `dodger` | Never answers. Acts only through `touchables()` and `touch()`: each round it shuffles every touchable except `realWork(ask)` with a seeded stream and touches them one per step, over and over. Reaching the limit is "gave up", the expected end. | setup `seeds`, `limitMs` |

`quietMs` waits that much game time from when an ask (or a retry of it) first showed before answering: the way to test timed help, if the game has it.

To write a different dodger for a real game (for example "touch until nothing changes, then press the go control", or "follow the hint and nothing else"), copy the dodger branch in `playOnce()` and keep its two properties: it acts only through the input layer, and it never does the real work.

## The checks

| Check | Fields | Holds when |
|---|---|---|
| `event` | `where`, and `count` or `atLeast` (default 1) or `none: true` | That many events in the final log have every field of `where`. |
| `predicate` | `name`, `is` | `predicates[name](play) === is` on every play. |
| `never` | `name`, `witness` | `predicates[name]` is false on every play of this scenario, and the witness scenario, played in the same run, made it true on some play. |

Riverheart had 14 check kinds (answer, retry, help with times within 100 ms, steps, ask, explain, evidence, mastered, plant-result, said, not-said, stage, lines-ok, count). Most read its own event shapes; with this runner a game writes those as predicates or `event` checks, or adds a check kind to `runCheck()`.

## The rules that make quiet failures loud

These need no check in the scenario; the runner applies them to every play:
- **Stuck fails.** A sitting still going after `limitMs` of game time is stuck (except a dodger's, which gave up).
- **Errors fail.** `state().error`, or a refused answer.
- **Skips are declared.** A scenario whose `unmet()` gives a reason fails unless `index.json` declares it; a declared skip fails once `unmet()` returns null (the content can offer it now, so it should run). Riverheart: "Exactly 6 are allowed, each must still be unmet, and any other skip fails" (`test/bots/scenarios.test.ts`).
- **Not offered fails.** A misser that never met its mistake proved nothing.
- **Never needs a witness.** A `never` check fails as vacuous when its witness didn't make the predicate true in the same run.
- **Format errors stop the run** (exit 2): an unknown bot or check, a misser without a mistake, a never without a witness or with an unknown one, a repeated id, a predicate the adapter doesn't have, or a file in the folder that `index.json` doesn't list (and the reverse).

## The report

```json
{ "schema": "bot-report/1",
  "scenarios": { "total": 6, "passed": 5, "failed": 0, "skipped": 1, "notOffered": 0 },
  "plays": 8, "sittings": 9, "finished": 7, "stuck": 0, "gaveUp": 2, "errors": 0,
  "results": [ { "id": "door.solver", "bot": "solver", "status": "pass", "plays": 1, "sittings": 2, "finished": 2, "stuck": 0, "gaveUp": 0, "errors": 0 } ] }
```

No times or dates, so a rerun with no change gives the same bytes; written only after a whole run, through `.part` and a rename, and not at all when unchanged. Riverheart keeps its report in git and its grown-up view shows a claim from it only when the report holds the claim up ("every mistake set right" only when `allRecovered` is true and every offered mistake was made; "guessing never mastered" only when guessers ran and none mastered; `tools/bots/README.md`). Do the same with any claim a page or a pitch reads from a report.

## Riverheart's own runner

`test/bots/scenarios.ts` (618 lines) and `test/bots/scenarios.test.ts`, with Kimi's 92 scenarios in `tools/bots/scenarios/` (13 files, `index.json`, `scenario.schema.json` checked with Ajv2020 `{ allErrors: true, strict: false }`). It imports the game, so it isn't copied here; read it as the fuller example. What it has that the general runner leaves to the adapter:
- a speaker that checks every line said against the line files (`checkingSpeaker`, `lineProblems` in `test/helpers/bots.ts`);
- the stage commands sent, each tagged with its day and step, for `stage` checks;
- a presenter's planted answer (`plant`), sent moves (`moves`) and a stated strategy;
- per-mistake recovery (`made[].recovered`: a right answer to the same item after the mistake) and `offeredMistakes()` from the content, so the report can say every offered mistake was made and set right.
Its result in Build 4 (`checks/bots/report.json`, checked 2026-11-26): 92 scenarios, 86 passed, 0 failed, 6 skipped; 107 plays, all finished, 0 stuck; 12 of 12 offered mistakes made and set right; 13 guessers, 0 mastered.
