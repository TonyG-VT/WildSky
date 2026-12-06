# roost-core: design

This is the design for the builders, written 2026-10-27 and brought into line on 2026-10-30 and 2026-10-31 with `kit/m1-roost.yaml` 0.11.0 (`roost_core`, BOC-57) and the slice contract 1.4.1, checked against `kit/m1-roost.yaml` 0.12.0 on 2026-11-01, which changes nothing roost-core uses, and brought into line with `kit/m1-roost.yaml` 1.0.0 on 2026-11-06 (Changes during build, 15).

- **The YAML wins.** Where this design and the YAML differ, the YAML is right (`roost_core.design`).
- **Gaps.** Where the spec is silent, this design gives a working answer marked **(gap N)**. N is the number in `kit/harness/DESIGN.md` §16, where the lead settles it.
- **What it serves:**
  - `roost_core`;
  - `tassel.pointing_the_way`;
  - `gearlings.follow.when`, `gearlings.going_home` and `roost.perches`;
  - `test_hook.setups`, `test_hook.golden`, the `roost_core` state field, the `roost-core-call` event and `?route=golden`;
  - gate G8.
- **What builds call.** A build calls only `createRoost`, `follow`, `goHome`, `landed`, `snapshot`, `reachRoost` and `askWay` (`roost_core.interface`), and makes every roost with `offers: false`, at the start and in every setup (`roost_core.interface[createRoost]`). roost-core also has `advance`, `tapTassel`, `helpTarget` and `say`, for the help ladder and the line queue, which the piece leaves out (`piece.out`, BOC-103 and BOC-104). They stay in roost-core for the real game, working as they did for `kit/m1-roost.yaml` 0.12.0, with the numbers that version gave them (API, The real game's numbers). Builds never call them (`roost_core.not_called`, the lead's ruling M2), so in a build no help offer, help level or line ever comes, and roost-core's clock stays at createRoost's `t`. The parts of this design that are about those four alone say so: Time, Help, Lines and The real game's numbers are the real game's.

## Files

| Path | What | Unit |
|---|---|---|
| `src/types.ts`, `src/core.ts` (counting), `src/guide.ts` (the way, and the real game's help, lines and clock), `src/golden.ts` (runCase, runJob, replay, logToCase), `src/index.ts` | the source | roost-core |
| `src/spec-data.ts` | ids, groups, anchors, places, setups and the number of refusals kept. `node/tools/gen-spec-data.mjs` generates it from the YAML, and it is committed | roost-core |
| `src/real-game.ts` | the real game's numbers (API, The real game's numbers): `kit/m1-roost.yaml` 0.12.0's, written by hand, since 1.0.0 doesn't hold them | roost-core |
| `roost-core.mjs`, `roost-core.js`, `roost-core.d.ts` | the shipped builds, committed. They never go in a `dist/` folder, which the root .gitignore ignores | roost-core |
| `golden/*.json` | the golden cases, written by hand from the spec: calls builds make, with offers false | roost-core |
| `node/test/real-game/cases/` | the real game's cases: `kit/m1-roost.yaml` 0.12.0's golden-case sources, which make the real game's calls; a Node test runs them (Tests) | roost-core |
| `twin/roost-twin.mjs`, `twin/NOTES.md` | the independent twin (changed during build: `test/twin.mjs`, by Kimi, with its notes at its top; see Changes during build, 9) | twin (Codex) |
| `node/` | the npm project: `package.json`, `package-lock.json`, `tsconfig.json`, `tools/`, `test/` | roost-core |
| `README.md` | one page for teams | roost-core |

The npm project is in `node/`, not in this folder: the root `package.json` makes every `kit/*` a workspace, and a `package.json` here breaks the root `npm ci` (tested).

Exact dependencies: `typescript` 7.0.2, `esbuild` 0.28.2, `playwright` 1.64.1, `yaml` 2.9.1 and `fast-check` 4.10.2.

The generator reads the YAML and fails, naming the YAML path, when a value is missing or worded differently. `npm test` fails when `src/spec-data.ts` no longer matches the YAML.

## Rules

- **No clocks, no randomness, whole numbers only** (`roost_core.rules`, `roost_core.numbers`):
  - no `Date`, `performance`, `Math.random` or timers;
  - every number in and out is a safe integer;
  - time is whole ms of the piece's clock, which createRoost's `t` gives; only the real game's `advance(t)` moves roost-core's clock on, so in a build it stays at createRoost's `t`;
  - positions are whole mm, as x and z in anchor.roost's frame, with each value at most 10,000,000 either way.
- **Calls never throw.** The one exception is createRoost: it throws a `TypeError` for a missing or wrongly typed option and a `RangeError` for a wrong value (gap 1).
- **A call that doesn't fit the state changes nothing.** It answers `{ ok: false, refused, detail? }`, is counted, is kept among the last 16 in `snapshot().refusals`, and is logged like any other call.
- **Answers and snapshots are fresh, JSON-safe objects**, with their keys in the order written here. A key that is absent is left out; it is never `undefined`.

## API

```ts
export const version: string;     // roost-core's own version, "1.0.0"
export const spec: string;        // the YAML version its data came from, "1.0.0"
export const IDS: { gearlings: string[]; perches: string[]; groups: Record<Group, string[]>; lines: string[] /* the real game's */ };
export const TIMINGS: { first_cue_ms: 8000; stuck_ms: 20000; offer_open_ms: 10000; declined_quiet_ms: 90000; tap_gap_ms: 4000 };   // the real game's
export const SETUPS: Record<string, { offers: boolean /* false in every setup */; calls: [string, ...unknown[]][] }>;
export function createRoost(options: RoostOptions): Roost;
export function runCase(c: { name: string; create: object; steps: { call: string; args: unknown[] }[] }): CaseResult;
export function runJob(job: GoldenJob): GoldenResult;
export function replay(entries: Entry[]): { ok: boolean; steps: number; mismatches: { seq: number; call: string; expected: object; actual: object }[]; snapshot: object };
export function logToCase(entries: Entry[], name: string): GoldenCase;

type Group = 'home' | 'roof' | 'barrel' | 'long-grass';
interface XZ { x: number; z: number }
interface Places { roost: XZ; trellis_bottom: XZ; perches: XZ[] }   // perches: perch-spot.01 to .10 in fill order (gap 1)
interface RoostOptions { perchCount: 10; homeAtStart: string[] /* exactly gearling.01, .02, .03 */; places: Places; t: number;
                         offers: boolean /* false in a build */; onCall?: (e: Entry) => void }
interface Where { player: { x: number; z: number; on: 'ground' | 'roof' | 'trellis' }; lost: Record<string, XZ> }
interface Entry { roost: number; seq: number; t: number; call: string; args: unknown[]; answer: object }
interface CaseResult { name: string; threw: null | 'TypeError' | 'RangeError'; answers: object[] }
```

A `Roost` has the calls builds make, `follow(g)`, `goHome()`, `landed(g)`, `snapshot()`, `reachRoost()` and `askWay(where)`; the real game's `advance(t, quiet)`, `tapTassel(where)`, `helpTarget(where)` and `say(line, length_ms)`, which builds never call; and `call(name, args)`, which does the same as `roost[name](...args)`. An unknown name is refused as `bad-argument`.

| Call | Accepted answer | Refused: reason (detail) | Effect |
|---|---|---|---|
| `follow(g)` | `{ ok, order }`: the n-th accepted follow in this roost, counting from 1 (gap 2) | `bad-argument`, `unknown-gearling`, `not-begun`, `not-lost` (its state) | lost → following; counts as progress |
| `goHome()` | `{ ok, home: [{ gearling, perch }] }`: every follower in follow order, each taking the next free perch in fill order | `not-begun`, `no-followers` | following → going-home, joining the landing queue |
| `landed(g)` | `{ ok, tally, done, found }`: `found` is the group this landing completed, or `null` | `bad-argument`, `unknown-gearling`, `not-going-home` (its state), `out-of-order` (the queue's head) (gap 3) | going-home → perched; counts as progress. At done, the real game's open offer closes with no event, offers stop and the lasting levels end |
| `snapshot()` | the snapshot | never | none; not logged |
| `reachRoost()` | `{ ok }` | `already-begun` | begun; `begun_at` = the clock |
| `askWay(where)` | `{ ok, goal, point, at }` | `bad-argument`, `missing-position` (the id) | none |
| `advance(t, quiet)`, the real game's | `{ ok, events, next_at }` | `bad-argument`, `time-backwards` (the clock) | see Time |
| `tapTassel(where)`, the real game's | `{ ok, level, merged, took_offer, climbed, perch }` | `bad-argument`, `not-begun`, `done` | see Help |
| `helpTarget(where)`, the real game's | `{ ok, level, target }` | `bad-argument`, `missing-position` (the id) | none |
| `say(line, length_ms)`, the real game's | `{ ok, starts_at, queued }`: `starts_at` is the clock if the line starts now, else `null`; `queued` is 0 if it started, else its place (1 is next) | `bad-argument`, `unknown-line` | see Lines |

**Reasons.** There are exactly 12: `bad-argument`, `time-backwards`, `unknown-gearling`, `not-begun`, `already-begun`, `not-lost`, `no-followers`, `not-going-home`, `out-of-order`, `done`, `missing-position` and `unknown-line`. `detail` appears only where the table names it. The calls builds make can give 9 of them: `time-backwards`, `done` and `unknown-line` come only from the real game's advance, tapTassel and say.

**Arguments.** Each of these must hold, or the call is refused as `bad-argument`:
- a Gearling must be a string, and so must the real game's line (an unknown string gets its own reason);
- `where.player` needs `x` and `z` in range and `on` set to one of the three places;
- `where.lost` must be an object whose keys are Gearling ids and whose values are XZ;
- in the real game's calls, `t` must be a safe integer of at least 0, `quiet` a boolean, and `length_ms` a safe integer of at least 1.

Extra keys and extra arguments are ignored.

**Order of checks.** Arguments come first, then the state (`not-begun`, `done` and the rest), then `missing-position`.

**Positions (gap 4).** Two calls need `where.lost` to hold every Gearling that roost-core counts as lost:
- `askWay` after reachRoost;
- the real game's `helpTarget` while steps or together is on.

The first one missing, in id order, makes the call refused as `missing-position`. Positions given for Gearlings that aren't lost are ignored.

### Time: advance(t, quiet), the real game's

Builds never call advance (`roost_core.not_called`), so in a build roost-core's clock stays at createRoost's `t` and no timer ever runs. For the real game:

**Timers.** There are three:
- the playing line's end (a paused line has none until it resumes);
- the open offer's close, as declined, at `opened_at + offer_open_ms`;
- the next offer, at `next_offer_at`, counted only while quiet is false.

**What advance does.**
1. It runs every timer due at or before `t`, in time order, under the `quiet` that was in force before the call.
2. It sets the clock to `t` and `quiet` to the new value.
3. If quiet has just turned true (false → true) while a Tassel line plays, that line pauses at `t` (BOC-97, Lines below). A Rafi line plays on.
4. If quiet has just cleared (true → false), a paused Tassel line resumes at `t`; with no paused line, a held Tassel line at the head of the queue starts at `t`. Either way, an offer held because it came due while quiet opens at `t` (gap 5).

An open offer's time keeps running while quiet.

**Events.** Events come in time order. At equal times the order is line-end, line-start, line-pause, line-resume, offer-declined, help-offer:

`{ at, type: 'line-end', line }` · `{ at, type: 'line-start', line }` · `{ at, type: 'line-pause', line }` · `{ at, type: 'line-resume', line }` · `{ at, type: 'offer-declined', level }` · `{ at, type: 'help-offer', level }`

`kit/m1-roost.yaml` 1.0.0's `test_hook.event_types` has no hook event for any of them, since builds never call advance.

**next_at.** It is the earliest of: the playing line's `ends_at` (a paused line has no `ends_at`), the open offer's `closes_at`, and `next_offer_at` while quiet is false. With none of these, it is `null`, as it always is in a build. Every call can change `next_at`; the next advance, or `snapshot().next_at`, gives the new value. A call runs at the clock, which only advance moves.

### The way: askWay(where), BOC-22

**Before reachRoost** the goal is the roost.

**After reachRoost** the candidate groups are roof, barrel and long-grass, each while it has a lost Gearling. Their goal points are:

| Group | Goal point |
|---|---|
| roof | `places.trellis_bottom` while `player.on` is ground; otherwise the nearer lost roof Gearling (ties: the lower id) |
| barrel | `gearling.06` |
| long-grass | the nearest lost long-grass Gearling (ties: the lower id) |

- **Nearest** means the smallest squared x/z distance from the player; ties between groups go roof, barrel, long-grass.
- **When no group has a lost Gearling**, the goal is the roost.

**The answer:**
- `goal` is `roof`, `barrel`, `long-grass` or `roost`;
- `point` is `'anchor.trellis_bottom'`, `'anchor.roost'` or a Gearling id;
- `at` is that point's x/z.

**How the answer is checked** (`tassel.pointing_the_way.goal`; `kit/m1-scoring.yaml` K14; R5):
- The tail points within 15 degrees, measured across the ground, of the direction from Tassel to the answer's `at`, read from that call's `roost-core-call` event. The harness looks for it in the 3 s after the ask-way event, for at least 0.5 s (gap 55).
- kit/routes/ lists the expected goal for each of K14's spots and for R5, only at spots where the long-grass Gearlings' wander (about 2 m, BOC-30) can't change which group is nearest. There, the answer's `goal` must equal the goal kit/routes/ gives.
- The `where` the build passes must match `state()` in the frame of the call: the player's position and every lost runaway's position, as whole mm (Rules above), within 1 mm (gap 55).

### Help: BOC-21 and BOC-23 to BOC-26, BOC-84, BOC-85, the real game's

Builds make every roost with offers false and never call tapTassel or helpTarget (`roost_core.not_called`), so in a build no offer ever comes and the level stays 0; `last_progress_at` is the only help field that changes. For the real game:

**The state:**
- `level`: the highest level used so far, 0 if none;
- `offer`: `null`, or `{ level, opened_at, closes_at }`;
- `no_offer_until`;
- `last_progress_at`: the last accepted follow or landed;
- `last_tap_at`: the last tap that counted;
- `last_offer_taken_at`.

**When the next offer comes.** `next_offer_at` is `null` when offers are off, before reachRoost, at done, at level 6, or while an offer is open. Otherwise it is the latest of:
- `begun_at + first_cue_ms`;
- `max(begun_at, last_progress_at) + stuck_ms`;
- `no_offer_until`;
- `last_offer_taken_at`.

Giving help doesn't restart the stuck clock (gap 6).

**An offer** opens at `next_offer_at`, or at the advance that clears quiet if it came due while quiet. Its level is `max(2, level + 1)`. If nobody takes it, it closes as declined at `opened_at + offer_open_ms`, and then `no_offer_until` is that time plus `declined_quiet_ms`.

**A tap** is an accepted tapTassel.
- **Merged:** when `last_tap_at` is set and the clock minus `last_tap_at` is less than `tap_gap_ms`, the tap is merged. It answers `{ level, merged: true, took_offer: false, climbed: false, perch: null }`, and nothing changes.
- **Otherwise** `last_tap_at` becomes the clock, and then:
  - **At level 6:** it answers `{ level: 6, merged: false, took_offer: false, climbed: false, perch: null }`.
  - **Below level 6:** `level` becomes `max(2, level + 1)`, with `climbed: true`.
    - **Taking an offer:** that new level is also an open offer's level, so the tap takes the offer: `took_offer: true`, the offer closes with no event, and `last_offer_taken_at` becomes the clock.
    - **The perch:** when the new level is 2, `perch` is the nearest perch not yet full (squared x/z from the player; ties: fill order); otherwise it is `null`.

**helpTarget.** Its `level` is 0 below level 4 and after done; otherwise it is `min(level, 6)`, the highest lasting level that is on.

| Level | Target |
|---|---|
| 6 | the nearest lost runaway, measured to its goal point. A roof runaway counts at `places.trellis_bottom` while `player.on` is ground. Ties go roof, barrel, long-grass, then the lower id. The target is `{ goal, point, at, gearling }`; with no runaway lost, it is `{ goal: 'roost', point: 'anchor.roost', at: places.roost, gearling: null }` |
| 5 | askWay's goal, as `{ goal, point, at, gearling: null }` |
| 4 or 0 | `null` |

### Lines: say(line, length_ms), BOC-28 and BOC-97, the real game's

Builds never call say (`roost_core.not_called`), and the piece has no voice lines (`piece.out`, BOC-104), so in a build no line ever plays. For the real game:

**The queue** is strictly first in, first out.

**say** starts the line at once (`starts_at` is the clock, `queued` is 0) when nothing is playing (a paused line counts as playing), the queue is empty, and the line isn't a Tassel line while quiet. Otherwise the line joins the queue: `starts_at` is `null`, and `queued` is the queue's new length.

**When a line ends**, the head of the queue starts at that exact time. The exception is a Tassel line while quiet: it waits, with every line behind it, until the advance that clears quiet. A line is never cut: a Rafi line plays on whatever quiet does, and a Tassel line playing when quiet turns true pauses (below).

**Which lines are Tassel's:** the ids that start with `line.tassel.`.

**Pauses** (BOC-97):
- When quiet turns true while a Tassel line plays, the line pauses at that advance's `t`, with a `line-pause` event. roost-core keeps its remaining milliseconds (`ends_at − t`), which `snapshot().line.remaining_ms` gives.
- When quiet clears, the line resumes at that advance's `t`, with a `line-resume` event, and its `ends_at` becomes `t` plus the remaining milliseconds, so its end moves later by exactly the time it was paused.
- While it is paused, the line counts as playing: lines asked for wait behind it in the queue, in order, Rafi's included.
- A line can pause and resume more than once. Rafi's lines never pause.

**Lengths.** `length_ms` is the length of the line as it will play. roost-core's events name the line, never a variant of it.

**Found lines.** `landed`'s `found` names the group a landing finished. For 0.12.0, builds asked for that group's found line 1 second after it (BOC-40); 1.0.0 leaves every voice line out (BOC-104).

### The real game's numbers

`kit/m1-roost.yaml` 1.0.0 holds none of these, since they are used only by advance, tapTassel, helpTarget and say, which builds never call (`roost_core.not_called`). roost-core keeps 0.12.0's values as its own constants, so those four calls work as they did. How the real game uses them is for the real game to settle.

| Value | Where 0.12.0 gave it |
|---|---|
| `IDS.lines`, the ids say takes: `line.rafi.roost.intro`, `line.rafi.roost.found-roof`, `line.rafi.roost.found-barrel`, `line.rafi.roost.found-grass`, `line.rafi.roost.cheer`, `line.tassel.roost.attention` and `line.tassel.roost.strategy` | `audio.lines.ids` |
| Tassel's lines: the ids that start with `line.tassel.` | `tassel.help.levels[].line` and `rafi` |
| `TIMINGS.first_cue_ms`: 8000 | `tassel.help.offers.first_cue` (8 s) |
| `TIMINGS.stuck_ms`: 20000 | `tassel.help.offers.stuck` (20 s) |
| `TIMINGS.offer_open_ms`: 10000 | `tassel.help.offers.declined` (10 s) |
| `TIMINGS.declined_quiet_ms`: 90000 | `tassel.help.offers.declined` (90 s) |
| `TIMINGS.tap_gap_ms`: 4000 | `tassel.asking` (4 s) |
| the levels: attention 2, strategy 3, scaffold 4, steps 5 and together 6; an offer starts at attention; attention and strategy play once, and scaffold, steps and together last | `tassel.help.levels`, `tassel.help.offers.first_level` and `tassel.help.offers.lasting` |

## Snapshot

```ts
{ core, spec, t, perch_count: 10, offers_on, begun, begun_at /* null */, done /* all ten perches full */, tally, follow_count,
  gearlings: [{ id, group, state /* lost | following | going-home | perched */, order /* null */, perch /* null */ }],   // id order
  perches: [{ id, full, gearling /* perched there or going home to it, else null */ }],                                // fill order
  landing_queue: [id], found: [group],
  help: { level, lasting /* 4 up to min(level, 6); [] below 4 and after done */, offer /* null | { level, opened_at, closes_at } */,
          no_offer_until, next_offer_at, last_progress_at, last_tap_at, last_offer_taken_at /* each null until set */ },
  line /* null | { id, started_at, ends_at, remaining_ms } */, line_queue: [{ id, length_ms }], quiet, next_at,
  refused_calls, refusals: [{ seq, call, refused }] /* the last 16, oldest first */ }
```

In a build, with only the calls builds make and offers false: `t`, and `begun_at` once begun, are createRoost's `t`; `offers_on` is false; `help` keeps the values it starts with (`level` 0, `lasting` `[]`, the rest `null`) but `last_progress_at`, which is createRoost's `t` from the first accepted follow or landing; `line` is `null`, `line_queue` `[]`, `quiet` false and `next_at` `null`. The help and line fields are the real game's.

In the real game's `line`, `started_at` is when the line first started; `ends_at` is `null` while the line is paused, and `remaining_ms` is the paused line's remaining milliseconds, `null` while it plays (BOC-97).

`state().roost_core` is this object. Its `done` means only that all ten perches are full; the hook's `done` comes after the chimes, the bell and the cheer.

## Setups (SETUPS, test_hook.setups)

| Setup | offers | Calls |
|---|---|---|
| start | false | none |
| at-roost, edge-walk | false | reachRoost |
| grass-four-following | false | reachRoost; follow 07, 08, 09, 10 |
| all-following, seven-at-roost | false | reachRoost; follow 04 to 10 |

On `setup(name)` the build:
1. makes a new roost with `createRoost({ …, t: 0, offers: false })`, since a setup restarts the piece's clock at 0;
2. runs each call through `roost.call`.

A setup makes no other call, so no help offer or line ever comes.

## The log, replay and the golden route

### Logging

`onCall` receives:
- `createRoost`, as seq 0, with `args: [options without onCall]` and `answer: { ok: true }`;
- every later call except `snapshot()` (`roost_core.rules`), so in a build every call it makes but snapshot. The real game's advance calls that gave no events and left quiet unchanged aren't logged either.

`entry.roost` numbers the roosts 1, 2, 3 … within the page, and `entry.t` is roost-core's clock at the call. In a build that is always createRoost's `t`, since only the real game's advance moves the clock (an accepted advance's `t` is its `args[0]`, and a refused one's is the clock; see Changes during build, 2). The build sends each entry as the hook event `roost-core-call`.

### replay(entries)

It handles one roost:
1. It makes the roost from seq 0.
2. For each later entry:
   - unless the call is advance, it first runs a silent `advance(entry.t, quiet so far)` when `entry.t` is past the clock (changed during build: unless the entry is an accepted advance; see Changes during build, 2);
   - then it makes the call and compares the answer with `entry.answer` as JSON.

This is exact: a skipped advance changed nothing but the clock. A build's log has no advance and every entry's `t` is createRoost's, so replay puts nothing back into it; the silent advances are for the real game's logs.

`logToCase(entries, name)` turns a log into a case in the golden case format. In the real game's logs, the silent advances become steps whose `answer` is `null`, which means not compared; a build's log has none.

### Golden case files: golden/<name>.json

```json
{ "format": "m1-roost-golden/1", "name": "order-roof-barrel-long-grass", "about": "G1, order 1 of 6",
  "covers": ["gates.list[G1-roost-end-to-end]"],
  "create": { "perchCount": 10, "homeAtStart": ["gearling.01", "gearling.02", "gearling.03"],
              "places": { "roost": { "x": 0, "z": 0 }, "trellis_bottom": { "x": -21000, "z": 3000 }, "perches": [] }, "t": 0, "offers": false },
  "create_throws": null,
  "steps": [ { "call": "reachRoost", "args": [], "answer": { "ok": true } } ] }
```

The `places` in a case are test values that the case chooses (to make ties, for example), not the real layout. The `perches` list holds ten XZ values.

- **Calls:** a golden case makes only the calls builds make (`roost_core.interface`), never those of `roost_core.not_called`, and makes its roost with offers false (`roost_core.rules`). So no step moves the clock, which stays at `create`'s `t`, and every answer is compared.
- **create_throws:** `null`, `"TypeError"` or `"RangeError"`. When it isn't `null`, `steps` is `[]`.
- **snapshot steps:** a `snapshot` step compares the whole snapshot.
- **Ports:** ports to other languages use the same files.

### The golden route (?route=golden; `test_hook.golden`, `test_hook.switches`; harness DESIGN.md §5.1)

Under `?route=golden` the build gets the job from `window.__m1probe.golden()`, which gives a promise of the job (`m1-golden-job/1`), runs it through the roost math it ships (roost-core, or its port), drawing nothing, and passes the answers to `window.__m1probe.goldenDone(result)` (`m1-golden-result/1`). These are the two formats:

```ts
interface GoldenJob { format: 'm1-golden-job/1'; id: string; cases: { name: string; create: object; steps: { call: string; args: unknown[] }[] }[] }
interface GoldenResult { format: 'm1-golden-result/1'; job: string; impl: { name: string /* 'roost-core' or 'port:<language>' */; version: string };
                         cases: CaseResult[] }
```

- **The job** holds every golden case and every call log from the build's runs (each turned into a case by `logToCase`), without answers; the harness does the comparing.
- **The result** has one `CaseResult` per case of the job, in the job's order.
- **The page** must start and answer in Chrome, Safari and Firefox, whatever graphics the browser offers (G8).
- **How** is the team's choice. A build that ships roost-core can answer with `__m1probe.goldenDone(runJob(await __m1probe.golden()))`. A port of roost-core that runs inside its engine's runtime stays allowed (OQ-12): it answers with its own runner, as `port:<language>`.

### What the cases cover

All with offers false and only the calls builds make:
- the six group orders, and G1's two runs with two groups following at once, with the way asked before the roost is reached, from the roost's front, on the roof and in the long grass;
- fill order across batches, a second landed, and goHome with nobody following;
- every refusal reason and detail those calls can give, arguments checked before the state and before `missing-position`, and the last 16 refusals kept;
- the way before reachRoost, its ties, the roof goal switching with `on`, a missing position, and positions at the edges;
- every setup;
- the largest `t` and anchors allowed, and calls after done;
- extra arguments and keys;
- createRoost throwing.

The real game's calls and roosts with offers true are in no golden case (`roost_core.rules`). Their cases, 0.12.0's golden-case sources (the help timeline, held offers and lines under quiet, pauses, the found lines, helpTarget, a log with skipped advances, `time-backwards`, `done` and `unknown-line`), are in `node/test/real-game/cases/`, and a Node test runs them (Tests).

## Shipping

esbuild builds two files from `src/`:
- **`roost-core.mjs`:** an ES2020 module with no imports;
- **`roost-core.js`:** a classic script that sets only `globalThis.M1RoostCore = { version, spec, IDS, TIMINGS, SETUPS, createRoost, runCase, runJob, replay, logToCase }`.

Both carry a header with `version`, `spec` and the SHA-256 of `src/`, and neither is minified. `tsc` 7.0.2 type-checks the source and writes `roost-core.d.ts`.

A team bundles its own copy. An engine whose code isn't JavaScript can call the global through its JavaScript bridge, or ship a port of roost-core in its own language that passes the same golden cases in Chrome's, Safari's and Firefox's engines (`roost_core.what`, OQ-12, G8).

## Tests (kit/roost-core/node)

- **`npm test`:**
  - spec-data matches the YAML;
  - `tsc --noEmit`;
  - the API rules: no call throws for any argument, every number is an integer, a JSON round trip gives the same object, answers are fresh objects, and keys come in order; and with only the calls builds make and offers false, the clock and the help and line state never move;
  - every golden case in Node, against both builds (the classic one through `node:vm`), and the golden rule in the files;
  - the real game's cases (`node/test/real-game/cases/`), against both builds, each also logged and replayed.
- **`npm run test:browsers`:**
  - **Where:** Playwright's Chromium, Firefox and WebKit, plus Google Chrome.
  - **What:** every golden case, against both builds.
  - **How:** files are served by request interception at `http://localhost:9458/`, where nothing listens. Runs are headless, and every browser is closed.
- **`npm run test:property -- --seed N --runs N`** (100,000 runs by default; changed during build: `npm test` runs it too, and it compares more; see Changes during build, 10, 11 and 15):
  - **Runs:** seeded random sequences of 1 to 60 calls, the real game's included, through roost-core and the twin.
  - **Compares:** every answer, and the snapshot after every call.
  - **What the sequences hold:**
    - times within ±1 ms of 4000, 8000, 10000, 20000 and 90000 ms past a reference;
    - quiet switching on and off while lines play, so lines pause and resume, and time going backwards;
    - unknown ids, out-of-order landings and bad arguments;
    - positions on a 500 mm grid, so ties happen.
  - **A mismatch** is shrunk by fast-check and written as a golden case to `~/ai-runs/harness/roost-core/`.

## The twin (unit twin, by Codex)

(Changed during build: Kimi wrote it, as `test/twin.mjs`, for `kit/m1-roost.yaml` 0.12.0; the lead settled the disagreements and fixed the twin by hand; and the property test compares more than this section says; see Changes during build, 9 to 15.)

Codex writes `twin/roost-twin.mjs`: plain JavaScript with the same exports and behaviour. It works from:
- `kit/m1-roost.yaml`;
- the contract's `missions.roost` and `tassel`;
- this file, which the spec's `roost_core.design` names for every field and reason.

It never sees `src/`, `golden/` or the built files. `twin/NOTES.md` lists the spec lines it relied on and every ambiguity it met.

When the property test finds a disagreement:
1. The lead settles it against the spec.
2. Whichever side is wrong is fixed; the twin is fixed by a new Codex run.
3. The case joins `golden/` when it makes only the calls builds make, with offers false, and `node/test/real-game/cases/` otherwise.

## Changes during build

Made while building roost-core 1.0.0 on 2026-11-02, each as small as the problem allowed, and on 2026-11-06 for kit 1.0.0 (15). The code, the golden cases and the tests follow them.

1. **Times and lengths have a ceiling, `T_MAX` = 1,000,000,000 ms** (about 11.6 days). createRoost throws a `RangeError` for a `t` above it, and advance's `t` and say's `length_ms` above it are refused as `bad-argument`. Why: neither the YAML (`roost_core.numbers`) nor this design bounds them, and without a bound `opened_at + offer_open_ms`, `closes_at + declined_quiet_ms` or `t + length_ms` can pass 2^53 and stop being exact. With it, and with `node/tools/spec.mjs` refusing a YAML timing over an hour (since kit 1.0.0 the timings are roost-core's own constants, the largest 90 s; API, The real game's numbers), every time roost-core makes stays below 2^31.
2. **A refused advance logs the clock, and replay puts skipped advances back before it.** `entry.t` is the clock after the call: an accepted advance's `args[0]`, and for every other call, a refused advance included, the clock the call left as it was (a refused advance's `args[0]` can be earlier than the clock, or not a number at all). replay and logToCase put a silent advance back before every entry whose `t` is past the clock except an accepted advance; this design said "unless the call is advance". Why: with the old rule, a log in which a skipped advance comes just before a refused one (`time-backwards`) didn't replay, since the replayed advance found the clock earlier and was accepted. The browsers' replay of `golden/refusals-kept-16`'s own log found it. An accepted advance needs nothing put back: a skipped advance gave no events and left quiet as it was, so advancing over it gives the same answer.
3. **replay checks the entries too, and never throws.** Besides each answer it checks that every entry is the createRoost entry's roost (one that isn't is reported and skipped), that `seq` counts on by one, and that `t` is the clock the call ran at; each is a mismatch `{ seq, call, expected: { roost | seq | t }, actual }`. A put-back advance that gives events is a mismatch whose `expected` is `null`. A log that doesn't start with createRoost at seq 0 gives `{ ok: false, steps: 0, snapshot: null }` with one mismatch, and so does one whose createRoost throws (`actual: { threw }`).
4. **The log holds the arguments as roost-core read them.** Each argument is copied once into plain JSON of its call's shape: a value of the wrong kind becomes `null`, extra arguments and extra keys are dropped, `where.lost`'s keys come in id order, `-0` becomes `0`, and when reading one throws (a getter or a proxy), every argument becomes `null`, which the call refuses. So every entry is JSON and replays to the same answer whatever the build passed. `call(name, args)` counts args that aren't a list as none; an unknown name is refused as `bad-argument` and logged under that name (`?` when it isn't a string) with `args: []`.
5. **createRoost:** a `TypeError` comes before any `RangeError`, whatever order the options are written in. Only a createRoost that returns takes a roost number; runCase, runJob and replay number their roosts 0, so the golden route never moves the page's numbers on.
6. **`npm test` runs everything but the property test:** `npm run check` (spec-data against the YAML, `tsc --noEmit`, `build.mjs --check`, `write-golden.mjs --check`), `npm run test:node` (`node --test test/*.test.mjs`: the golden cases in both builds, each golden case's own log replayed and turned back into a case, the API rules, the log, every follow order with every batching, and the source rules) and `npm run test:browsers`. One command then covers Node and the four browsers.
7. **`npm run test:property` before the twin exists:** while `twin/roost-twin.mjs` is missing it says so and compares the two builds instead, checking each snapshot's own sums and replaying each sequence's log; `--require-twin` makes a missing twin an error, `--twin PATH` names another file, and `--out DIR` (or `M1_HOME`) moves where a mismatch is written. Each sequence starts from nothing, from the roost reached, with runaways following or home, or after a help climb, so the deep states come up too.
8. **How the golden files were made:** the case sources in `node/tools/cases/` give every answer worked out by hand, except two kinds of step. A `snapshot` step may name only some fields: write-golden checks those and writes the whole snapshot roost-core gives, so a snapshot's other fields are roost-core's own output. An advance written as silent has `answer: null` (not compared), as logToCase writes it; write-golden checks that it gives no events and leaves quiet as it was. (Since 1.0.0 only the real game's cases have silent advances: 15.)
9. **The twin is Kimi's, at `test/twin.mjs`** (so 7's `twin/roost-twin.mjs` is now `test/twin.mjs`). Codex was out of room, so Kimi (kimi-code/k3.1-pro at thinking effort max, headless in the studio sandbox, in its own clone of the repo, which held no roost-core code) wrote it on 2026-11-02, in 29 minutes. Its prompt is made by `node/tools/twin-prompt.mjs`, which copies word for word the YAML paths roost-core serves, this design's rules, API, snapshot, setups, log, replay and golden-case parts and its changes 1 to 5, the harness design's roost_core gaps, and the contract's roost mission and Tassel's timings, ladder and help rules; it refuses to write a prompt that holds a line of `src/` (other than the public `types.ts`) or names a source or built file. The twin's own notes (the passages it relied on and every ambiguity it met) are at its top, under a header giving Kimi's file's size and SHA-256. Its roosts gave the same answers and snapshots as roost-core in every call of every run; the disagreements were in the log, replay, logToCase and SETUPS' key order, and, given jobs, cases and logs of the wrong shape, in runCase and runJob too. The lead settled each one against the spec (12 to 14 below) and fixed the twin by hand rather than by a new run, since each fix was a few lines; each is marked `lead fix N` in the code and listed in its header. No case joined `golden/`: golden cases hold answers and snapshots, and none of the disagreements was in one. `node/test/log.test.mjs` covers roost-core's fixes and the logged numbers.
10. **`npm test` runs the property test too**, between the Node tests and the browsers, with `--require-twin`, so a missing twin fails it (this changes 6). Its 100,000 runs take 3 to 5 minutes on this Mac, depending on what else is running (174 s, 197 s and 290 s in three runs, the whole `npm test` 195 s, 221 s and 325 s).
11. **What the property test compares.** After every call: the answer, the log entries the call handed to onCall (each implementation's roost number checked on its own, from the createRoost entry, then left out) and the snapshot, all as JSON text, so key order counts. At the end of each run: what replay, logToCase (with `about` and `covers` kept only as their kinds) and runCase make of each implementation's own log, roost-core's replay giving back the live snapshot. In a quarter of the runs, what replay and logToCase make of the log with one entry changed: an answer, a `t` (before the clock, past the ceiling or not a number), a `seq` or `roost`, an entry dropped or made junk (`null`, `{}`, only its `roost` and `seq`, a call that isn't a string or args that aren't a list), an answer's keys put in the reverse order, or the createRoost entry dropped or changed or its options made wrong; for a changed answer, and a changed `t` where nothing is put back, roost-core's replay must name exactly that entry, for reversed keys it must give what the log itself gives, and roost-core's case must keep the golden case rules. The twin's every answer, snapshot and entry must be plain JSON with safe integers, the reference snapshot's sums are checked, and in a quarter of the runs every object handed out is scribbled over after it is read. Before the runs it compares the exports, runs every golden case through the twin and the classic build, and compares what they and roost-core give for 124 calls of runJob, runCase, replay and logToCase with jobs, cases and logs of the wrong shape (14). The classic build is left out of the runs, since it is made from the same source and the Node tests run every case through both builds. `--survey N` plays N runs without stopping and groups every mismatch, with the shortest input of each, and `--width N` sets how much of each it prints.
12. **What replay reports and the log holds, where 3 and 4 leave it open.** Settled with the twin, each as roost-core did it unless it says roost-core changed:
    - **`t`:** a `t` mismatch's `expected` is the clock the call ran at and `actual` the `t` the entry holds, as for `roost` and `seq`, where `expected` is what the entry should hold (3: "that `t` is the clock the call ran at"). roost-core had the two the wrong way round, and now doesn't.
    - **`actual`** has `expected`'s shape: `{ roost }`, `{ seq }` or `{ t }`, and a value that can't be read is `null`, as JSON has it.
    - **An entry that isn't an object** is reported as one of another roost and skipped: `{ seq: -1, call: '?', expected: { roost }, actual: { roost: null } }`. roost-core reported it with `expected: 'a log entry'` and the entry itself as `actual`, which is neither the API's `expected: object` nor one of 3's `{ roost | seq | t }`, and for an entry with no `roost` gave `actual: { roost: undefined }`; it does neither now.
    - **Answers are compared as JSON values**, so the order of an object's keys doesn't count (replay, step 2: "as JSON"; JSON objects are unordered, and a port of roost-core, which the golden route allows, may write keys in its own order). Kimi's twin compared JSON texts.
    - **`steps`** counts the log's entries replayed, not the advances put back before them, as `roost-core.d.ts` says.
    - **`seq`** counts on by one from the entry before: after a wrong `seq` the count goes on from that entry's own, an entry skipped for its roost isn't counted, and a `seq` that isn't a whole number of at least 0 counts as the one expected.
    - **A mismatch's own `seq` and `call`** are the entry's when they are a safe integer and a string, else -1 and `?` (the API declares them a number and a string).
    - **The advance put back** runs whenever the entry's `t` is a number past the clock (replay, step 2), and one that is refused is reported like one that gives events (`expected: null`), since a skipped advance can't have been refused.
    - **One entry's mismatches** come in the order `seq`, the advance put back, the answer, `t`.
    - **The createRoost entry** is checked only for being createRoost at seq 0 and for createRoost not throwing; its `t` and answer aren't compared (step 2 compares the later entries' answers). When it is missing, the one mismatch is `{ seq, call: 'createRoost', expected: { seq: 0, call: 'createRoost' }, actual: { seq, call } }` with the first entry's `seq` and `call` (-1 and `?` as above; `actual` is `null` for an empty log); when it throws, `expected` is its logged answer.
    - **A logged number** of the wrong kind (4) is one that isn't a safe integer, since every number in and out is one (Rules), so a fraction or 2^53 is logged as `null`.
13. **logToCase keeps the golden case rules for a log it can't replay.** A log whose createRoost entry is missing gives `create: null` and `create_throws: "TypeError"`, and one whose createRoost options throw gives those options and the error, each with no steps, since a case whose createRoost throws has none (Golden case files). Before, it gave `create_throws: null` with the log's entries as steps, a case that fails its own check. Kimi's logToCase already gave such cases, and the property test now checks roost-core's against the rules. logToCase also puts skipped advances back as replay does, from the clock and quiet of a roost it runs each step on, since 2 gives the two one rule (and replay's step 2 says "quiet so far"), so for any log its case makes the calls replay makes. roost-core worked them out from the log's answers instead, which gives the same for a log that replays, but not for one that doesn't: an advance put back past the time ceiling moved its clock, where replay's is refused; and where the log refused an advance that replays as accepted (its entry's `t` lost, so the skipped advance before it wasn't put back), the next advance put back kept the quiet the log had, where replay's takes the quiet that advance set. The property test found the second; Kimi's twin already did it replay's way. Entries of another roost are left out, as before.
14. **runCase, runJob and logToCase with a job, case or log of the wrong shape.** What can't be read counts as missing, so none of them throws (3 says so only of replay); a name or id that isn't a string gives `''`, since the API declares `CaseResult`'s `name` and `GoldenResult`'s `job` strings; and logToCase writes a step's `call` as `?` when the entry's isn't a string, as replay's mismatches do, and its `args` as `[]` when they aren't a list, as `call(name, args)` reads them, since a golden job's steps hold a string and a list (The golden route), and leaves out an entry that isn't an object, as replay skips it. This was roost-core's way; Kimi's twin threw or passed the values through, and was fixed to match. The property test checks 124 such calls before its runs.
15. **Kit 1.0.0 (2026-11-06): builds call seven functions, and the real game's four keep 0.12.0's numbers.** `kit/m1-roost.yaml` 1.0.0 leaves Tassel's help ladder and every voice line out of the piece (`piece.out`, BOC-103 and BOC-104). Builds call only createRoost, follow, goHome, landed, snapshot, reachRoost and askWay (`roost_core.interface`), with offers false at the start and in every setup, and never advance, tapTassel, helpTarget or say, which stay in roost-core for the real game (`roost_core.not_called`, the lead's ruling M2). No call behaves differently. What changed:
    - **The data.** `spec` and every snapshot's `spec` are "1.0.0". `SETUPS` follows 1.0.0's `test_hook.setups`: start has offers false, and at-roost-help is gone. The YAML no longer holds the help timings, the levels or the line ids, so they are roost-core's own constants, 0.12.0's values, in `src/real-game.ts`, written by hand (API, The real game's numbers); `IDS.lines` and `TIMINGS` give them as before. `node/tools/spec.mjs` no longer reads them, nor the wording of the help and the lines, and checks 1.0.0's instead: the seven calls, the four not called, offers false everywhere and the golden rule.
    - **The golden cases** make only the calls builds make, with offers false (`roost_core.rules`); write-golden refuses a case that doesn't, or that covers a path the YAML lacks, and a Node test checks the files. Of 0.12.0's 75 cases, 13 stay as they were but for the snapshots' `spec` (create-throws-no-options, -offers-missing, -offers-type, -options-not-object and -type-before-range, edge-far-positions, edge-gohome-nobody-following, edge-second-landed, fill-order-across-batches, setup-all-following, setup-grass-four-following, way-roof-switching-with-on and way-ties). 38 are remade with offers false and without the real game's calls, since they cover something a correct build needs: the other 18 create-throws cases; create-limits (the largest `t` and anchors, now with the way and the counting there); edge-after-done (refusals and the way after done); edge-extra-arguments; the six orders and the two pairs runs; refusals-state, refusals-arguments and refusals-kept-16; setup-start, setup-at-roost, setup-seven-at-roost and setup-edge-walk; way-before-reach and way-missing-position. 24 went, since what they cover is the real game's alone: edge-done-closes-offer, edge-one-long-advance, the 11 help cases (help-climb-to-together, help-first-offer-and-decline, help-held-offer-quiet, help-merged-tap-keeps-offer, help-offer-open-through-quiet, help-offers-off, help-progress-and-stuck, help-tap-without-offer, help-taps-gap, help-target-levels and help-target-steps), the 8 lines cases (lines-found-lines, lines-pause-climb, lines-pause-fall, lines-pause-jump, lines-queue-fifo, lines-rafi-through-quiet, lines-same-time-edges and lines-tassel-held-while-quiet), log-skipped-advances, refusals-time-backwards and setup-at-roost-help. 0.12.0's case sources, all 75 cases, are kept in `node/test/real-game/cases/`, unchanged but for a note at the top, their imports and the setups' snapshot `spec`, which follows the kit's version, and `node/test/real-game.test.mjs` runs each through both builds and replays its log, so the real game's calls stay checked; `node/test/log.test.mjs` takes log-skipped-advances from there.
    - **The property test** still plays every call, the real game's included, and roosts with offers true, against the twin, which stays as Kimi and the lead left it, written for 0.12.0. Its `spec` is "0.12.0" and its `SETUPS` are 0.12.0's, so the comparison leaves out exactly those: in all the twin gives, a snapshot's `spec` is read as roost-core's, its `spec` export isn't compared, and its `SETUPS` are compared setup by setup for roost-core's setups, start's offers aside, with at-roost-help listed as left out.
    - **The clock.** With no advance, roost-core's clock, and so every entry's `t`, the snapshot's `t`, `begun_at` and `help.last_progress_at`, stays at createRoost's `t`: 0 at the start control and in every setup. Nothing builds are asked for depends on it; `roost_core.numbers` still calls time the piece's clock, which the build keeps itself.
