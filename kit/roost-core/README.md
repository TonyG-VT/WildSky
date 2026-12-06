# roost-core

roost-core decides the M1 roost's numbers and the way (`kit/m1-roost.yaml`, `roost_core`): who is following, which perch each Gearling takes, the tally, when all ten perches are full, and where Tassel points. Your build shows, plays and animates what it says, and never decides these itself. It reads no clock, makes no random choice and uses whole numbers only, so the same calls give the same answers in every browser. `DESIGN.md` has every answer's fields and every refusal; the YAML wins where they differ.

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
  t: 0, offers: false, onCall: (entry) => sendHookEvent('roost-core-call', entry),
});
```

- **Seven calls:** of roost-core's calls, a build makes only `createRoost`, `follow`, `goHome`, `landed`, `snapshot`, `reachRoost` and `askWay`, some of them through `roost.call(name, args)` for a setup (`roost_core.interface`, `roost_core.not_called`); the golden route, below, also uses `runJob`.
- **`offers: false`**, always: at the start and in every setup. No help offer, help level or voice line ever comes: the piece has no help ladder and no lines (`piece.out`, BOC-103 and BOC-104).
- **Nothing every frame.** Time is whole milliseconds of the piece's clock, and you give it once, as createRoost's `t`: the clock when you make the roost (0 at the start control and for a setup). roost-core's clock stays there, since none of the seven calls moves it, so every log entry's `t` is that `t`. Positions are whole millimetres, x and z in anchor.roost's frame (metres times 1000, rounded).
- **The roost:** `reachRoost()` the first time the player comes within 6 m of the roost; `follow(id)` when a runaway starts following; `goHome()` when the player brings followers within 3 m of the roost's front (its answer gives each follower its perch, in order); `landed(id)` as each lands, in that order. `landed` answers the tally, `done` and `found` (the group that landing finished).
- **Tassel:** `askWay(where)` when the child calls Tassel. `where` is `{ player: { x, z, on: 'ground' | 'roof' | 'trellis' }, lost: { [id]: { x, z } } }`, with every runaway still lost. Its answer is the goal, the point and that point's x and z.
- **Refusals:** a call that doesn't fit answers `{ ok: false, refused, detail? }` and changes nothing. Only createRoost throws, and only for wrong options.
- **Setups:** `SETUPS[name]` is `{ offers: false, calls }`. Make a new roost with `t: 0` and `offers: false`, then run each call with `roost.call(name, args)`.
- **State:** `roost.snapshot()` is the hook's `state().roost_core`. Its help and line fields keep the values they start with.
- **Log:** `onCall` gets every call but `snapshot()`; send each entry as the `roost-core-call` hook event, as above.
- **Golden route** (`?route=golden`): `__m1probe.goldenDone(runJob(await __m1probe.golden()))`.

## A port

Every golden case makes only the seven calls, with `offers: false`, so a port needs only those. For each `golden/*.json`: make the roost from `create` (or check that it throws `create_throws`), make each step's call, and compare each answer with the file's, as JSON text: keys in the same order. Every case must pass in all three engines.

## The real game's calls

roost-core also has `advance`, `tapTassel`, `helpTarget` and `say`, the help ladder and the line queue, kept working for the real game with `kit/m1-roost.yaml` 0.12.0's numbers (`DESIGN.md`, The real game's numbers). M1's builds never call them, and no golden case makes them; `node/test/real-game.test.mjs` keeps them checked.

## Building and testing

Node 22.18.0: `export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`, then in `kit/roost-core/node`:

- `npm ci` once;
- `npm test`: checks that `src/spec-data.ts`, the built files and `golden/` match the YAML and `src/`, and that every golden case makes only the seven calls with offers false, type-checks, runs every golden case and the API, log, order, source and real-game tests in Node against both builds, then the property test against the twin (below), then every golden case in Playwright's Chromium, Firefox and WebKit and in Google Chrome (headless, fresh profiles, served by request interception at `http://localhost:9458/`);
- `npm run build` after changing `src/`, the cases in `node/tools/cases/` or the YAML;
- `npm run test:property -- --seed N --runs N`: 100,000 random call sequences (from the seed in `node/test/property.mjs` unless `--seed` names another; 3 to 5 minutes), legal and illegal calls mixed, the real game's included, through roost-core and the twin (`test/twin.mjs`, which Kimi wrote from the 0.12.0 spec alone, so the comparison leaves out its spec version and its setups), comparing every answer, log entry and snapshot, and what replay, logToCase and runCase make of each sequence's log, also with one entry changed, and first what runJob, runCase, replay and logToCase give for jobs, cases and logs of the wrong shape; `--survey N` lists every kind of mismatch in N runs; a mismatch is written as a golden case to `~/ai-runs/harness/roost-core/` (or `$M1_HOME/roost-core/`, or `--out DIR`);
- `node tools/twin-prompt.mjs`: writes the twin's prompt from the spec files, word for word, to `~/ai-runs/harness/twin/prompt.md` (or `$M1_HOME/twin/prompt.md`, or `--out FILE`).
