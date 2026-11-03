# roost-core

roost-core decides the M1 roost's numbers, help, way and line queue (`kit/m1-roost.yaml`, `roost_core`): who is following, which perch each Gearling takes, the tally, when all ten perches are full, where Tassel points, every help offer, level and timer, and when each voice line plays. Your build shows, plays and animates what it says, and never decides these itself. It reads no clock, makes no random choice and uses whole numbers only, so the same calls give the same answers in every browser. `DESIGN.md` has every answer's fields and every refusal; the YAML wins where they differ.

## Files

| File | What |
|---|---|
| `roost-core.mjs` | ES module, no imports: `import { createRoost } from './roost-core.mjs'` |
| `roost-core.js` | classic script that sets only `globalThis.M1RoostCore` |
| `roost-core.d.ts` | the types |
| `golden/*.json` | the golden cases (`m1-roost-golden/1`): calls with the answers they must give |
| `src/`, `node/` | the TypeScript source, and the npm project that builds and tests it |

Use the built files unchanged; bundle your own copy. An engine whose code isn't JavaScript calls the global through its JavaScript bridge, or ships a port that passes every golden case in Chrome's, Safari's and Firefox's engines (G8).

## Using it

```js
const roost = createRoost({
  perchCount: 10, homeAtStart: ['gearling.01', 'gearling.02', 'gearling.03'],
  places: { roost: { x, z }, trellis_bottom: { x, z }, perches: [/* perch-spot.01 to .10, in fill order */] },
  t: 0, offers: true, onCall: (entry) => sendHookEvent('roost-core-call', entry),
});
```

- **Units:** time is whole milliseconds of the piece's clock; positions are whole millimetres, x and z in anchor.roost's frame (metres times 1000, rounded).
- **Every frame**, call `roost.advance(now, quiet)` before any other call at that time, and act on its events: `help-offer`, `offer-declined`, `line-start`, `line-end`, `line-pause`, `line-resume`. `quiet` is true while Tassel must keep quiet: jumping, climbing, after a fall until back on safe ground, and during the count.
- **The roost:** `reachRoost()` the first time the player comes within 6 m of the roost; `follow(id)` when a runaway starts following; `goHome()` when the player brings followers within 3 m of the roost's front (its answer gives each follower its perch, in order); `landed(id)` as each lands, in that order. `landed` answers the tally, `done` and `found` (the group that landing finished).
- **Tassel:** `askWay(where)` when the child calls Tassel; `tapTassel(where)` when the child taps Tassel; `helpTarget(where)` while steps or together is on, after every follow and landing. `where` is `{ player: { x, z, on: 'ground' | 'roof' | 'trellis' }, lost: { [id]: { x, z } } }`, with every runaway still lost.
- **Lines:** `say(id, length_ms)` with the length of the variant you play (`kit/assets/lines.json`; variants take turns). Play a line when `say` answers `starts_at`, or when `advance` gives its `line-start`; stop it and hide its caption on `line-pause`, and play on from there on `line-resume`. Ask for a group's found line 1 second after the landing that names it.
- **Refusals:** a call that doesn't fit answers `{ ok: false, refused, detail? }` and changes nothing. Only createRoost throws, and only for wrong options.
- **Setups:** `SETUPS[name]` is `{ offers, calls }`. Make a new roost with `t: 0` and those offers, then run each call with `roost.call(name, args)`.
- **State:** `roost.snapshot()` is the hook's `state().roost_core`.
- **Golden route** (`?route=golden`): `__m1probe.goldenDone(runJob(await __m1probe.golden()))`.

## A port

For each `golden/*.json`: make the roost from `create` (or check that it throws `create_throws`), make each step's call, and compare each answer that isn't `null` with the file's, as JSON text: keys in the same order. Every case must pass in all three engines.

## Building and testing

Node 22.18.0: `export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`, then in `kit/roost-core/node`:

- `npm ci` once;
- `npm test`: checks that `src/spec-data.ts`, the built files and `golden/` match the YAML and `src/`, type-checks, runs every golden case and the API, log, order and source tests in Node against both builds, then the property test against the twin (below), then every golden case in Playwright's Chromium, Firefox and WebKit and in Google Chrome (headless, fresh profiles, served by request interception at `http://localhost:9458/`);
- `npm run build` after changing `src/`, the cases in `node/tools/cases/` or the YAML;
- `npm run test:property -- --seed N --runs N`: 100,000 random call sequences (from the seed in `node/test/property.mjs` unless `--seed` names another; 3 to 5 minutes), legal and illegal calls mixed, through roost-core and the twin (`test/twin.mjs`, which Kimi wrote from the spec alone), comparing every answer, log entry and snapshot, and what replay, logToCase and runCase make of each sequence's log, also with one entry changed, and first what runJob, runCase, replay and logToCase give for jobs, cases and logs of the wrong shape; `--survey N` lists every kind of mismatch in N runs; a mismatch is written as a golden case to `~/ai-runs/harness/roost-core/`;
- `node tools/twin-prompt.mjs`: writes the twin's prompt from the spec files, word for word, to `~/ai-runs/harness/twin/prompt.md`.
