# Mock build (harness test fixture)

**This is a test fixture for the harness, not an example of good work.** It is not a build of the game, its
looks and feel are not what any team should aim for, and nothing in it is a game decision. It exists so the
harness (kit/harness/) has a build it can prove its own checks on: every check must pass on it with no fault
switched on, and each fault below must fail the check named for it (kit/harness/DESIGN.md §11; backdate-marks
must send the marks check to the lead, since that check never fails a build on its own).

## What it is

- A small page (`index.html`, `mock.css` and `src/`) that draws flat-shaded stand-in boxes and cylinders
  through WebGPU, falling back to WebGL2 (`?m1-gpu=webgl2` forces WebGL2). It loads `/m1-kit/probe.js` as its
  first script, after the CSP meta tag, calls the probe's `drawn()` once for every frame it draws, and caps
  itself at one frame per `frame_cap_ms` of rAF time (60 frames a second).
- It implements the whole test hook of kit 1.0.0 (`window.__m1`, kit/m1-roost.yaml `test_hook`) from its
  running state: every function, state field, event, setup, switch and mark, both quality tiers, the start
  screen, device loss and recovery (inside the page, or with `?m1-recover=reload` by one reload from a
  `sessionStorage` snapshot), and `?route=golden`, which runs the golden job through roost-core and draws
  nothing. As 1.0.0 has it, the tally is its marks and number, Tassel its position and tail, and there are no
  lines, captions or help (the lead's rulings M2 to M4 and M7): the page shows no captions, plays no lines and
  has no tap on Tassel.
- Its roost math is `kit/roost-core/roost-core.mjs`, copied in unchanged, which it calls only through
  `roost_core.interface` (createRoost with offers off, follow, goHome, landed, snapshot, reachRoost and
  askWay), never through the help and line calls `roost_core.not_called` names. The build logs every
  roost-core call as a `roost-core-call` event, so its runs replay exactly.
- Its player is a capsule of the kit's player size that walks and runs (keys, gamepad, touch), jumps (with
  coyote time and a jump buffer of `jump_grace_ms`), climbs the trellis, auto-mantles onto the roof and onto
  the ground's 1 m ledges, climbs down, pushes the barrel over, falls off the edge and is returned to safe
  ground. Ten Gearling stand-ins wait, follow, go home through roost-core, hop onto their perches and are
  chalked on the tally (marks and number together); then the ten chimes, the bell and Rafi's cheer, timed from
  the tenth mark's tally event. A Tassel stand-in follows the player and, when called, points its tail the way
  roost-core's askWay answer gives.
- The world is laid out from kit data (anchors, perch spots, edge points, the placeholder ground's nodes).
  While kit data is a placeholder there are no collision shapes in the kit, so `build.mjs` makes stand-ins
  (TEST VALUES) named after the kit's collision nodes, the walkable bakery's among them (kit/m1-roost.yaml
  `piece.walk_in`: its walls with the door's gap, the door leaf standing open, the one room's floor and
  furniture, the trellis on the yard-facing wall, the roof's walkable part and the rest of the roof, and the
  yard with its low wall and gate gap). Each solid carries the kit's word on whether it moves (kit data
  `colliders[].moves`: the door) and whether the movement measure's sweep walks into it (one of `g14.json`'s
  solids). `dist/world.json` holds them, with everything else the page reads.
- The page shows a "test fixture" label in its top-left corner from the first frame on, and says so in an
  HTML comment at the top of `index.html`. The label's words are CSS content (`#fixture-label::before` in
  `mock.css`), so they aren't part of the page's text, which G6 compares before and after a loss that can
  come before the first frame.
- Its start screen is the kit's: the plain background until the first frame, then the scene with the start
  control over it (a white circle 160 CSS px across with a #333333 triangle) until a tap, click, key or
  controller button starts the piece. The pad is still read while the device is lost, so a press made then
  is kept for the first frame after the recovery.
- It plays no kit sounds. For the sound proof (`proofs_before_1_0_0`, `measurement.sound`) it plays one
  short generated tone (440 Hz, a quarter of a second, quiet) when the piece starts, or, where the browser
  allows sound only after a tap, click or key, at the first one after the start (a controller button never
  counts), and none with `?sound=mute`. The page's root element says how its sound stands, as
  `data-m1-sound`: `off` before the start, `muted`, `starting` (asked to play, no answer from the browser
  yet), `waiting` (held back by the browser), `played`, or `none` (the browser can't play it). No timing in
  the piece comes from sound. The tone is a WAV the page makes, played by an `<audio>` element from a `blob:`
  URL, not through Web Audio: in headless Chrome a fresh browser's first `AudioContext` blocks the page for a
  quarter of a second while Chrome starts its audio service (270 ms measured), and that stall at the start
  control voided the download job's window check (`window-raf`, 54.5 Hz against 60), which counts rAF over
  the page's first 2 s. An `<audio>` element's `play()` waits for the service without blocking.

## Files

| File | What it holds |
|---|---|
| `index.html` | the page: the CSP meta tag first in the head, then the probe, the title, the canvas, the start control, the touch buttons and the corner label |
| `mock.css` | the page's style: the start screen, the label and the touch buttons |
| `src/main.js` | starts the page, runs the frame loop and the 60 fps cap, shows the start screen and the label, loses and recovers the graphics device, and the reload snapshot |
| `src/gpu.js` | the WebGPU renderer and its WebGL2 fallback, and how each loses and gets back its device |
| `src/world.js` | `world.json`, the collision world and what is drawn |
| `src/player.js` | the player's capsule: walking, running, jumping, climbing, mantling, falling, touch walks, puppet walks and the 32 vis points |
| `src/piece.js` | the roost through roost-core, the Gearlings, the tally and the ending, Tassel, the chase camera, camera paths and the piece's part of `state()` |
| `src/hook.js` | `window.__m1`: every function, `state()` in its shape, and the pause and step clock |
| `src/input.js` | keys, the gamepad and touch, as the kit's input table maps them |
| `src/audio.js` | the generated tone, played by an `<audio>` element |
| `src/faults.js` | the fault switch, and the faults that change the page as a whole |
| `src/collide.js`, `src/shapes.js`, `src/util.js` | collision queries, the stand-in meshes (shared with `build.mjs`) and vector maths |
| `build.mjs` | `npm run build:mock`: `dist/` and `dist/csp-wide/`, with `world.json` made from kit data and the stand-in solids |

## Build and run

```sh
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"
cd kit/harness/node
npm run build:mock      # writes ../fixtures/mock-build/dist/ (git-ignored)
npm run test:e2e        # the end-to-end tests, through the real build server and probe
```

The end-to-end tests (`node/test/e2e/`, about 30 minutes) build the mock, serve it with the server unit's
build server and the real probe, and run it headless in Google Chrome (a fresh profile) and Playwright's
WebKit (and Firefox for the golden job) through the probe's own switches, up to four runs at a time on
ports 9442 to 9445 (`M1_TEST_PORT_E2E` moves them). They play every sequence the probe knows and judge each
run from the probe's streams with their own checks (`checks.mjs`, `scene.mjs`, written from the spec's words
and DESIGN.md §9.3 and §9.5): the mock with no fault passes the gates' checks that can run headless (G1 to G6
and G8 to G11), the movement and contact measures (kit/m1-scoring.yaml `feel.measures`, scored, not gated, in
1.0.0) and the spec's own (K09's stillness, K10's chalking and timings, K14, K18's camera, K26's jumps, the
render size), and each fault fails the check named below; a measure's part fails the checklist item its feeds
name. R10-bakery's walk is also driven through the hook in the page, into the bakery and back out. In Chrome a
device loss is a real GPU process crash (the driver's `crash-gpu`, as CDP `Browser.crashGpuProcess`). Their
runs go to `H/scratch/e2e-tests/` and are removed when a test passes. A test that waits on another part's
1.0.0 work (the probe's R10-bakery sequence, and its G2 offset taps with no tap_tassel target) is skipped as
pending; `M1_E2E_PENDING=run` runs it.

`build:mock` writes `dist/index.html`, `dist/mock.css`, `dist/src/`, `dist/roost-core.mjs`,
`dist/world.json`, `dist/m1-report.yaml` (a test report naming the graphics path, WebGPU) and
`dist/csp-wide/` (the same build with `connect-src *`, the csp-wide fault).

## Switches

Besides the spec's and the harness's switches: `?m1-gpu=webgl2`, `?m1-recover=reload` and
`?m1-fault=<name>`, one of:

| Fault | What it does | Check it must fail |
|---|---|---|
| slow | a 25 ms busy wait in every frame | G4 shares |
| no-webgpu | draws through WebGL2 while its test report names WebGPU | G4 graphics path |
| tally-lag | each tally 1.5 s late | K10's chalking part |
| tally-wrong | marks and number differ in one frame (at the fifth mark) | K10's chalking part |
| skip-chime | chime 7 never sounds (9 chimes) | G1 order |
| roof-from-ground | the roof pair follow the player from the ground below them, within 4.5 m, not from the roof | G1 reached (the way the piece says) |
| outside | one fetch to another origin | G9 network |
| csp-wide (`dist/csp-wide/`) | `connect-src *` | G9 CSP |
| reload | one `location.reload()` 5 s after the start or a setup, once a session | G6 soak |
| no-recover | the device is never restored | G6 recovery |
| reload-twice | recovers by two reloads | G6 one reload |
| lost-roost | after a recovery by reload, the roost starts again (tally 3) | G6 roost unchanged |
| error-text | shows "Graphics error" after a loss | G6 no error |
| hide-player | the camera inside the ground in 1 frame in 100 | G10 view |
| slow-fall | the fall return takes 2.5 s | G10 falls |
| late-input | every input lands one frame late | G10 response |
| brand | an engine name in the title | G11 text |
| bad-golden | one golden answer changed | G8 golden |
| walk-through | the collision post has no collision | the movement measure's sweep (K05) |
| fall-through | no ground collision within 1 m of anchor.grass_near, and no fall-start until 1 m under | the movement measure's below-ground rule (K05) |
| no-reach | the trellis can't be climbed | the movement measure's spots: bot-stuck on the way to the roof (K05, and K02 and K01) |
| sink | grounded feet 5 mm under the surface | the contact measure's feet (K23) |
| clip | a vis point 5 mm inside the collision post while the player stands against it | the contact measure's vis points (K23) |
| frozen-start | for 5 s after the start control the player walks nowhere (a puppet walk settles 'blocked') | the first-play check's walks |
| backdate-marks | `m1:first-play` stamped 500 ms before it is made (`performance.mark`'s `startTime`) | the marks check (the lead) |

## Stand-in numbers (TEST VALUES)

These are the fixture's own, chosen so the placeholder's routes, bot paths, jump spots and fall tests work
on it. None of them is a game decision.

- The ground: a plateau at y 0 from x -40 to the edge points' x 23 and from their z -34 to z 24; a terrace
  1 m down east of x 14 between z -28 and the ledge at z -12.5 (0.5 m past bot.json's jump spots); a strip
  along x 21 to 23 that ramps down from z -4 to the terrace at the edge walk's slope.
- The player: run 4 m/s, walk 1.8 m/s, a 0.9 m jump, steps up 0.3 m, auto-mantles ground ledges up to 1.1 m.
- Tassel, "at head height" beside the player (the setups): 0.15 m under the top of the player's capsule, the
  middle of its head.
- The wind: kit data has no gust curve yet (kit/assets/wind.json), so `state().wind` follows a stand-in curve
  with the shape `sky.wind` gives (lulls at 0.3, gusts peaking at 0.72 to 0.95 every 8 or 9 s, ten samples a
  second, looping every 60 s, from the piece's clock 0), blowing along `anchor.wind`'s -Z. Tassel's tail
  streams with it between asks.
- The Gearling stand-in: a 0.24 x 0.3 x 0.24 m box on its feet. The tally area is 0.6 x 0.3 m.
- The bakery (boxes at place.bakery, turned by its quarter turns): walls 0.2 m thick up to 0.1 m under the
  roof's height; the door's gap 1.1 m wide and 2.2 m high, from the hinge `bakery.door` gives toward the wall's
  middle; the door leaf 1.1 m long and 2.1 m high, standing open into the room along the gap's hinge side; the
  floor's top flush with the ground; the oven 0.8 x 1.4 x 0.8 m, the counter 1.4 x 0.9 x 0.6 m, the shelves
  0.4 x 1.8 x 1.2 m and the table 0.6 x 0.75 x 0.9 m (local x, height, local z) at the props' places; the
  roof's walkable part a 0.1 m slab between the roof corners, with 0.3 m eaves on the other three sides as the
  rest of the roof.
- The yard: paved from the door's wall out to the gate wall's far face. Its low wall, 0.8 m high and 0.2 m
  thick, runs out from the bakery's wall 0.5 m beyond the bakery's sides (1.5 m on the trellis's side, where
  the followers wait while the player is up the trellis, inside the wall) and across at the gate's x, with
  one gap 1.6 m wide (the kit's "about 1.5 m": at 1.5 m the placeholder's walks would pass 8 cm from its side)
  centred on anchor.yard_gate. The placeholder gate is 3 m from the door's wall, so the yard is 3 m deep, not
  the spec's "about 6 m" (the real bakery file brings its own yard).
- The dock: a deck between the barrel and the edge, with rails 0.23 m above it (low enough to step over).
- The trellis: the player holds on 0.15 m off its face, at its middle. The probe's bot climbs with the
  trellis's directions (into it to go up, away to go down) only within 0.3 m on the ground of its route
  point, and steers by the ground direction farther off, so a hold much farther from the kit's trellis
  points sends it the wrong way at the climb-down.
- The chase camera: 5.5 m behind and 1.8 m above a point 1 m over the player's feet, and in front of any
  solid on its line to that point. It keeps to its side while it sees 60% of the player's vis points, counted
  the way G10's view counts them (the solids and the moving bodies, a Gearling, Tassel or Rafi, as occluders);
  when it sees less, it swings round the player, 40° at a time, to the first side that sees 60%, or else to
  the side that sees the most. Testing only its line to the player, as it first did, left it inside the chalk
  board, or pulled in against a Gearling hopping past, with none of the player in view (G10's "never 0"), or
  looking under the roost frame's top bar at a fifth of the player (G10's 99.5% of frames).
- Following Gearlings: a line along the player's trail, the first 1.5 m back and the rest at most 1 m apart
  and within 4.5 m of the player (gearlings.following: a loose group about 1 to 5 m away). At the setups' 1 m
  spacing the tenth is 10.5 m back, and R9's last 15 s lost it off the screen (G5).
- The hook head start: the page draws its first frame no sooner than 80 ms after setting `window.__m1`. The
  probe looks for the hook every 50 ms and reads the ready flags at `m1:first-play` from the hook it has
  found by then, and this page is fast enough to reach first play inside that gap, which leaves load-check
  with no ready flags (a probe race, reported to the lead).
- The reload recovery: with `?m1-recover=reload` the page reloads 1.5 s after a loss. At 0.4 s a loading
  loss in WebKit reloaded the page before the probe had posted anything from its first load, its pagehide
  post included, and the run lost the loss's first lines (also reported to the lead).
