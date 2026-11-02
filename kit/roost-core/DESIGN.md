# roost-core: design

This is the design for the builders, written 2026-10-27 and brought into line on 2026-10-30 and 2026-10-31 with `kit/m1-roost.yaml` 0.11.0 (`roost_core`, BOC-57) and the slice contract 1.4.1, and checked against `kit/m1-roost.yaml` 0.12.0 on 2026-11-01, which changes nothing roost-core uses.

- **The YAML wins.** Where this design and the YAML differ, the YAML is right (`roost_core.design`).
- **Gaps.** Where the spec is silent, this design gives a working answer marked **(gap N)**. N is the number in `kit/harness/DESIGN.md` §16, where the lead settles it.
- **What it serves:**
  - `roost_core`;
  - `tassel.asking`, `tassel.pointing_the_way`, `tassel.help`, `tassel.quiet_during` (with `paused_line`, BOC-97) and `tassel.lines_never_overlap`;
  - `gearlings.follow.when`, `gearlings.going_home`, `roost.perches` and `rafi.reactions.when` (BOC-40);
  - `test_hook.setups`, `test_hook.golden`, the `roost_core` state field, the `roost-core-call` event and `?route=golden`;
  - gate G8, and the roost-core calls that G12 checks the help and line events against.

## Files

| Path | What | Unit |
|---|---|---|
| `src/types.ts`, `src/core.ts` (counting), `src/guide.ts` (the way, help, lines), `src/golden.ts` (runCase, runJob, replay, logToCase), `src/index.ts` | the source | roost-core |
| `src/spec-data.ts` | ids, groups, lines, timings and setups. `node/tools/gen-spec-data.mjs` generates it from the YAML, and it is committed | roost-core |
| `roost-core.mjs`, `roost-core.js`, `roost-core.d.ts` | the shipped builds, committed. They never go in a `dist/` folder, which the root .gitignore ignores | roost-core |
| `golden/*.json` | the golden cases, written by hand from the spec | roost-core |
| `twin/roost-twin.mjs`, `twin/NOTES.md` | the independent twin | twin (Codex) |
| `node/` | the npm project: `package.json`, `package-lock.json`, `tsconfig.json`, `tools/`, `test/` | roost-core |
| `README.md` | one page for teams | roost-core |

The npm project is in `node/`, not in this folder: the root `package.json` makes every `kit/*` a workspace, and a `package.json` here breaks the root `npm ci` (tested).

Exact dependencies: `typescript` 7.0.2, `esbuild` 0.28.2, `playwright` 1.64.1, `yaml` 2.9.1 and `fast-check` 4.10.2.

The generator reads the YAML and fails, naming the YAML path, when a value is missing or worded differently. `npm test` fails when `src/spec-data.ts` no longer matches the YAML.

## Rules

- **No clocks, no randomness, whole numbers only** (`roost_core.rules`, `roost_core.numbers`):
  - no `Date`, `performance`, `Math.random` or timers;
  - every number in and out is a safe integer;
  - time is whole ms of the piece's clock, which createRoost's `t` and `advance(t)` give;
  - positions are whole mm, as x and z in anchor.roost's frame, with each value at most 10,000,000 either way.
- **Calls never throw.** The one exception is createRoost: it throws a `TypeError` for a missing or wrongly typed option and a `RangeError` for a wrong value (gap 1).
- **A call that doesn't fit the state changes nothing.** It answers `{ ok: false, refused, detail? }`, is counted, is kept among the last 16 in `snapshot().refusals`, and is logged like any other call.
- **Answers and snapshots are fresh, JSON-safe objects**, with their keys in the order written here. A key that is absent is left out; it is never `undefined`.

## API

```ts
export const version: string;     // roost-core's own version, "1.0.0"
export const spec: string;        // the YAML version its data came from, "0.12.0"
export const IDS: { gearlings: string[]; perches: string[]; groups: Record<Group, string[]>; lines: string[] };
export const TIMINGS: { first_cue_ms: 8000; stuck_ms: 20000; offer_open_ms: 10000; declined_quiet_ms: 90000; tap_gap_ms: 4000 };
export const SETUPS: Record<string, { offers: boolean; calls: [string, ...unknown[]][] }>;
export function createRoost(options: RoostOptions): Roost;
export function runCase(c: { name: string; create: object; steps: { call: string; args: unknown[] }[] }): CaseResult;
export function runJob(job: GoldenJob): GoldenResult;
export function replay(entries: Entry[]): { ok: boolean; steps: number; mismatches: { seq: number; call: string; expected: object; actual: object }[]; snapshot: object };
export function logToCase(entries: Entry[], name: string): GoldenCase;

type Group = 'home' | 'roof' | 'barrel' | 'long-grass';
interface XZ { x: number; z: number }
interface Places { roost: XZ; trellis_bottom: XZ; perches: XZ[] }   // perches: perch-spot.01 to .10 in fill order (gap 1)
interface RoostOptions { perchCount: 10; homeAtStart: string[] /* exactly gearling.01, .02, .03 */; places: Places; t: number;
                         offers: boolean; onCall?: (e: Entry) => void }
interface Where { player: { x: number; z: number; on: 'ground' | 'roof' | 'trellis' }; lost: Record<string, XZ> }
interface Entry { roost: number; seq: number; t: number; call: string; args: unknown[]; answer: object }
interface CaseResult { name: string; threw: null | 'TypeError' | 'RangeError'; answers: object[] }
```

A `Roost` has `follow(g)`, `goHome()`, `landed(g)`, `snapshot()`, `reachRoost()`, `advance(t, quiet)`, `askWay(where)`, `tapTassel(where)`, `helpTarget(where)`, `say(line, length_ms)`, and `call(name, args)`, which does the same as `roost[name](...args)`. An unknown name is refused as `bad-argument`.

| Call | Accepted answer | Refused: reason (detail) | Effect |
|---|---|---|---|
| `follow(g)` | `{ ok, order }`: the n-th accepted follow in this roost, counting from 1 (gap 2) | `bad-argument`, `unknown-gearling`, `not-begun`, `not-lost` (its state) | lost → following; counts as progress |
| `goHome()` | `{ ok, home: [{ gearling, perch }] }`: every follower in follow order, each taking the next free perch in fill order | `not-begun`, `no-followers` | following → going-home, joining the landing queue |
| `landed(g)` | `{ ok, tally, done, found }`: `found` is the group this landing completed, or `null` | `bad-argument`, `unknown-gearling`, `not-going-home` (its state), `out-of-order` (the queue's head) (gap 3) | going-home → perched; counts as progress. At done, an open offer closes with no event, offers stop and the lasting levels end |
| `snapshot()` | the snapshot | never | none; not logged |
| `reachRoost()` | `{ ok }` | `already-begun` | begun; `begun_at` = the clock |
| `advance(t, quiet)` | `{ ok, events, next_at }` | `bad-argument`, `time-backwards` (the clock) | see Time |
| `askWay(where)` | `{ ok, goal, point, at }` | `bad-argument`, `missing-position` (the id) | none |
| `tapTassel(where)` | `{ ok, level, merged, took_offer, climbed, perch }` | `bad-argument`, `not-begun`, `done` | see Help |
| `helpTarget(where)` | `{ ok, level, target }` | `bad-argument`, `missing-position` (the id) | none |
| `say(line, length_ms)` | `{ ok, starts_at, queued }`: `starts_at` is the clock if the line starts now, else `null`; `queued` is 0 if it started, else its place (1 is next) | `bad-argument`, `unknown-line` | see Lines |

**Reasons.** There are exactly 12: `bad-argument`, `time-backwards`, `unknown-gearling`, `not-begun`, `already-begun`, `not-lost`, `no-followers`, `not-going-home`, `out-of-order`, `done`, `missing-position` and `unknown-line`. `detail` appears only where the table names it.

**Arguments.** Each of these must hold, or the call is refused as `bad-argument`:
- a Gearling or a line must be a string (an unknown string gets its own reason);
- `t` must be a safe integer of at least 0;
- `quiet` must be a boolean;
- `length_ms` must be a safe integer of at least 1;
- `where.player` needs `x` and `z` in range and `on` set to one of the three places;
- `where.lost` must be an object whose keys are Gearling ids and whose values are XZ.

Extra keys and extra arguments are ignored.

**Order of checks.** Arguments come first, then the state (`not-begun`, `done` and the rest), then `missing-position`.

**Positions (gap 4).** Two calls need `where.lost` to hold every Gearling that roost-core counts as lost:
- `askWay` after reachRoost;
- `helpTarget` while steps or together is on.

The first one missing, in id order, makes the call refused as `missing-position`. Positions given for Gearlings that aren't lost are ignored.

### Time: advance(t, quiet)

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

The build turns each into the hook event of the same type, with that type's own fields (`test_hook.event_types`): a line-start gains its `variant` (Lines below), and an offer-declined carries no fields.

**next_at.** It is the earliest of: the playing line's `ends_at` (a paused line has no `ends_at`), the open offer's `closes_at`, and `next_offer_at` while quiet is false. With none of these, it is `null`.

Every call can change `next_at`. A build learns the new value from its next advance or from `snapshot().next_at`, so the simplest way is to call `advance(now, quiet)` every frame (gap 7). The build calls advance before any other call made at a new time.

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

### Help: BOC-21 and BOC-23 to BOC-26, BOC-84, BOC-85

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

### Lines: say(line, length_ms), BOC-28 and BOC-97

**The queue** is strictly first in, first out.

**say** starts the line at once (`starts_at` is the clock, `queued` is 0) when nothing is playing (a paused line counts as playing), the queue is empty, and the line isn't a Tassel line while quiet. Otherwise the line joins the queue: `starts_at` is `null`, and `queued` is the queue's new length.

**When a line ends**, the head of the queue starts at that exact time. The exception is a Tassel line while quiet: it waits, with every line behind it, until the advance that clears quiet. A line is never cut: a Rafi line plays on whatever quiet does, and a Tassel line playing when quiet turns true pauses (below).

**Which lines are Tassel's:** the ids that start with `line.tassel.`.

**Pauses** (`tassel.quiet_during.paused_line`, BOC-97):
- When quiet turns true while a Tassel line plays, the line pauses at that advance's `t`, with a `line-pause` event. roost-core keeps its remaining milliseconds (`ends_at − t`), which `snapshot().line.remaining_ms` gives. The build stops the line's voice and hides its caption.
- When quiet clears, the line resumes at that advance's `t`, with a `line-resume` event, and its `ends_at` becomes `t` plus the remaining milliseconds, so its end moves later by exactly the time it was paused. The build plays the voice on from where it stopped and shows the caption again.
- While it is paused, the line counts as playing: lines asked for wait behind it in the queue, in order, Rafi's included.
- A line can pause and resume more than once. Rafi's lines never pause.

**Lengths.** The build passes the length of the variant it plays. Variants take turns in `lines.json` order, starting again from the first at the piece's start, at every setup and at reset (gap 19). roost-core's own events don't name the variant: the build adds it to its line-start hook event (`variant`, counting from 1 in `lines.json` order).

**The found lines** (`rafi.reactions.when`, BOC-40). Once per group, the build calls `say` for the group's found line 1 second after the landing that finishes the group (the `landed` answer's `found` names the group). The line starts when roost-core starts it: at once (`starts_at`), or later, after the lines playing or waiting, with a line-start event from advance. K10 compares each found line's line-start hook event with the start time roost-core gave it, within 1 frame, never with the landing's time plus 1 second. The last found line's end is the line-end that advance gives, and chime 1 starts 0.5 seconds after it (BOC-48).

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

In `line`, `started_at` is when the line first started; `ends_at` is `null` while the line is paused, and `remaining_ms` is the paused line's remaining milliseconds, `null` while it plays (BOC-97).

`state().roost_core` is this object. Its `done` means only that all ten perches are full; the hook's `done` comes after the chimes, the bell and the cheer.

## Setups (SETUPS, test_hook.setups)

| Setup | offers | Calls |
|---|---|---|
| start | true | none |
| at-roost, edge-walk | false | reachRoost |
| at-roost-help | true | reachRoost |
| grass-four-following | false | reachRoost; follow 07, 08, 09, 10 |
| all-following, seven-at-roost | false | reachRoost; follow 04 to 10 |

On `setup(name)` the build:
1. makes a new roost with `createRoost({ …, t: 0, offers })`, since a setup restarts the piece's clock at 0;
2. runs each call through `roost.call`.

Setups say no line.

## The log, replay and the golden route

### Logging

`onCall` receives:
- `createRoost`, as seq 0, with `args: [options without onCall]` and `answer: { ok: true }`;
- every later call, except `snapshot()` and the advance calls that gave no events and left quiet unchanged.

`entry.roost` numbers the roosts 1, 2, 3 … within the page, and `entry.t` is the clock at the call (for advance, `args[0]`). The build sends each entry as the hook event `roost-core-call`.

### replay(entries)

It handles one roost:
1. It makes the roost from seq 0.
2. For each later entry:
   - unless the call is advance, it first runs a silent `advance(entry.t, quiet so far)` when `entry.t` is past the clock;
   - then it makes the call and compares the answer with `entry.answer` as JSON.

This is exact: a skipped advance changed nothing but the clock.

`logToCase(entries, name)` turns a log into a golden case. The silent advances become steps whose `answer` is `null`, which means not compared.

### Golden case files: golden/<name>.json

```json
{ "format": "m1-roost-golden/1", "name": "order-roof-barrel-long-grass", "about": "G1, order 1 of 6",
  "covers": ["gates.list[G1-roost-end-to-end]"],
  "create": { "perchCount": 10, "homeAtStart": ["gearling.01", "gearling.02", "gearling.03"],
              "places": { "roost": { "x": 0, "z": 0 }, "trellis_bottom": { "x": -21000, "z": 3000 }, "perches": [] }, "t": 0, "offers": true },
  "create_throws": null,
  "steps": [ { "call": "reachRoost", "args": [], "answer": { "ok": true } } ] }
```

The `places` in a case are test values that the case chooses (to make ties, for example), not the real layout. The `perches` list holds ten XZ values.

- **Time:** steps carry no time; only advance moves the clock.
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

- the six group orders, and G1's two runs with two groups following at once;
- fill order across batches;
- every refusal reason and detail;
- the help timeline:
  - the first offer at 20 s;
  - declined at 10 s, then the 90 s with no offer;
  - taps at 3999 and 4000 ms;
  - the climb to together, and no offers after it;
  - done ending the lasting levels;
  - offers off in setups;
- held offers and held Tassel lines under quiet;
- a jump, a climb and a fall each interrupting a Tassel line (`roost_core.rules`, BOC-97): quiet turns true while the line plays and clears again, held for as long as each lasts (test values the cases choose, as with `places`); the line pauses and resumes, its end moves later by the time it was paused, and the lines queued behind it wait;
- a Rafi line playing on through quiet, and a line asked for while a Tassel line is paused;
- the found lines asked for 1 second after the landing that finishes their group, starting at once or from the queue (BOC-40);
- the way's ties, and the roof goal switching with `on`;
- helpTarget at levels 4, 5 and 6, and with nobody lost;
- every setup;
- a log with skipped advances;
- createRoost throwing.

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
  - the API rules: no call throws for any argument, every number is an integer, a JSON round trip gives the same object, answers are fresh objects, and keys come in order;
  - every golden case in Node, against both builds (the classic one through `node:vm`).
- **`npm run test:browsers`:**
  - **Where:** Playwright's Chromium, Firefox and WebKit, plus Google Chrome.
  - **What:** every golden case, against both builds.
  - **How:** files are served by request interception at `http://localhost:9458/`, where nothing listens. Runs are headless, and every browser is closed.
- **`npm run test:property -- --seed N --runs N`** (100,000 runs by default):
  - **Runs:** seeded random sequences of 1 to 60 calls, through roost-core and the twin.
  - **Compares:** every answer, and the snapshot after every call.
  - **What the sequences hold:**
    - times within ±1 ms of 4000, 8000, 10000, 20000 and 90000 ms past a reference;
    - quiet switching on and off while lines play, so lines pause and resume, and time going backwards;
    - unknown ids, out-of-order landings and bad arguments;
    - positions on a 500 mm grid, so ties happen.
  - **A mismatch** is shrunk by fast-check and written as a golden case to `~/ai-runs/harness/roost-core/`.

## The twin (unit twin, by Codex)

Codex writes `twin/roost-twin.mjs`: plain JavaScript with the same exports and behaviour. It works from:
- `kit/m1-roost.yaml`;
- the contract's `missions.roost` and `tassel`;
- this file, which the spec's `roost_core.design` names for every field and reason.

It never sees `src/`, `golden/` or the built files. `twin/NOTES.md` lists the spec lines it relied on and every ambiguity it met.

When the property test finds a disagreement:
1. The lead settles it against the spec.
2. Whichever side is wrong is fixed; the twin is fixed by a new Codex run.
3. The case joins `golden/`.
