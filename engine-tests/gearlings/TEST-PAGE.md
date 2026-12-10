# The Gearlings' engine test page

One page proves any Gearling in PlayCanvas from its model folder: it loads the files, runs the checks, takes
pictures, measures size, light and cost, and makes the films. The page and the films read clips, nodes, eyes,
boxes and clasp spacing from the rig map (`models/<slug>/rig-map.json`); they look up only the schema's own
clip names (`hold`, `blink`, `clasp`, `unclasp`) by name, and find the fold and unfold by `ends_in` /
`starts_in: "block"`.

How to build a Gearling and take it through this page, step by step, is in the studio skill `gearling-crew-kit`
(`~/.claude/skills/gearling-crew-kit/SKILL.md`). The kit's run scripts call this page for you:
`tools/art/gearling-crew/run/gate.zsh` (the 19 checks five ways, the films made, checked and delivered, sheets) and
`run/shoot.zsh` (pictures at the design picture's camera).

- `page/index.html` and `page/main.js`: the page. PlayCanvas 2.24.0 (release build) on WebGPU; `--gl` asks for
  the WebGL2 fallback on purpose (the same shaders in the engine's other language), and the run fails if the
  device isn't the one asked for. The
  engine on the game clock (`rh-game-clock`): every `frame()` is one 1/30 s step of the clock and one draw,
  so a picture or film doesn't depend on the machine's speed or load (the eight stills taken twice, at load
  16.0 and 12.2, were byte-identical, and so was the clasp film made twice, at load 6.9 and 22.7). Only the `cost` part reads the wall clock, to measure.
- `page/lib/`: the Gearling's runtime (`gearling.js`: clips on a clock the caller steps, cross-fades, eyes,
  lids, blinks, the `block` morph, and the eye's catchlight and lid shade with their numbers, `WET_EYE`), the
  glTF reader (`glb.js`), skinning on the CPU (`skin.js`), maths (`m.js`) and the `--studio` light
  (`studio-light.js`).
- `run.mjs`: the runner. It serves the page to Playwright's Chromium through routes (no server, no port),
  aborts every request to another address and lists it, and writes `out/<slug>/<part>.json`.
- `film.mjs`: the films, frame by frame on the game clock.
- `wet-check.mjs`: the 19th check, `wetEyes`, run by `run.mjs checks`: it measures the catchlight and the lid's
  shade in pictures (below).

## Before the first run

From the root of the lane (the worktree that holds `tools/` and `engine-tests/`), after `npm ci` there:

```
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"
engine-tests/gearlings/setup.sh
```

`setup.sh` copies the library parts into `library/` (git ignores it) and checks them against
`library.lock.json`: aw-env-sky 1.0.0 (sky and sun), aw-rafi 1.0.0 (the size pictures), rh-game-clock 1.0.0,
rh-camera-curve 1.0.0 and rh-camera-motion 1.0.0 (the films' camera moves and their measure).

A model folder `models/<slug>/` holds `<slug>.plain.glb` (the plain copy), `<slug>.glb` (web: meshopt,
quantized, KTX2), `<slug>.lite.glb`, `rig-map.json`, `reference.png`, and `<slug>.size.json` for the size
check. (The stand-in's folder also has `standin.lite.plain.glb`, which the page doesn't load.)

Run one heavy browser at a time (films, size, cost). Note `sysctl -n vm.loadavg` before `cost`.

## Parts

Every command runs from the worktree root with the PATH above:
`node engine-tests/gearlings/run.mjs PART [ARGS_JSON] --model SLUG [--copy plain|web|lite] [--tag NAME]`.
The web copy is the default; another copy or a tag adds its name to the output file (`checks-lite.json`,
`checks-spoil.json`). Exit 1 means a page error, a request to another address or a device that isn't the one
asked for (WebGPU, or WebGL2 with `--gl`); exit 2 means the run couldn't start. A failed check doesn't change
the exit code: read `result.failed`, `result.allPass`, `result.passed` and `result.skipped`.

More options: `--model-dir DIR` (the model's files and rig map from another folder, such as a job's
`WORK/model`), `--out DIR` (where the results go, instead of `out/<slug>/`), `--gl` (the WebGL2 fallback),
`--studio` (the review light, below), `--size WxH` (the page's size; 1920x1080 without it), `--view JSON` (a
camera of your own, as under "Matched model pictures"), `--uncapped` (a browser with its frame rate uncapped)
and, for `cost`, `--quick`.

| Part | Command | Writes | What the result means |
|---|---|---|---|
| load | `run.mjs load --model SLUG --copy plain` (and web, lite) | `load.json` | The file in the engine on WebGPU: bytes, nodes, skins, joints, meshes, primitives, vertices, triangles, morph targets, textures, clips and extensions; rig-map nodes missing from the file (`missingNodes`) or the engine (`engineMissing`), duplicate names, clip channels the engine couldn't bind (`unbound`), the culling boxes and the game camera used. |
| checks | `run.mjs checks --model SLUG` | `checks.json`, `wet-eyes[-copy][-tag]/` (the wet-eye check's pictures, about 16 MB a run) | 19 checks (below), each PASS, FAIL or SKIP with its numbers; `tolerances` lists the bars, `summary` gives one line each. |
| checks, spoiled | `run.mjs checks '{"spoil":true}' --model SLUG --tag spoil` | `checks-spoil.json` | The checks' own negative test: every custom culling box shrunk to 60%, a cube 10 mm smaller asked for, and the eye, lid, turn-in and wet-eye numbers spoiled. `fold`, `culling`, `eyes`, `lids`, `turnIn` and `wetEyes` must all fail; `ok: true` says they did. |
| pose | `run.mjs pose '{"clip":"idle","t":1.5,"camera":"close"}' --model SLUG` | `pose/<clip>-<t>s-<camera>.png` | One still. Arguments: `clip` and `t`, or `fold` (0 working body to 1 the block, on the clip that ends in the block); `camera` (game, close, front, side, back, top, face); `look` ([x,y,z] or "camera") or `gaze` ([degrees to its left, degrees up, metres], from the middle of the eyes); `lids` (0 open to 1 shut, both eyes held there); `wink` ("L" or "R": that eye held shut alone); `still` (default true: no automatic blinks or glances); `box` ("rest" or "block", for the framing). To tell a dent from a shadow: `shadows: false` (the sun casts none) and `sun: "mirror"` (the same sun from the Gearling's other side); a mark that goes with the shadows or changes sides with the sun is a cast shadow, one that stays is in the surface or its baked shade. `sky: false` draws the picture with no sky at all; `wet: {...}` puts numbers over `WET_EYE`'s for this picture. |
| sheet | `run.mjs sheet '{"clip":"fold","camera":"close","n":8}' --model SLUG` | `sheet/<clip>-<camera>/`, `sheets/sheet-01.jpg` | n stills across a clip on one contact sheet: a loop at k/n of its length, a one-shot from its first frame to its last. |
| size | `run.mjs size --model SLUG` | `size.json`, `size/{working,block}-{front,side}.png`, `size/pc_size_check/` | Level orthographic pictures of the working body and the block beside Rafi (aw-rafi 1.0.0, 1.10 m), with marks at 0.20 m and 0.40 m and at his 1.10 m. `working` and `block` are the boxes as drawn (engine pose, collision mesh left out, metres); `pcSizeCheck` runs prop-modeling's `pc_size_check` against `<slug>.size.json`. |
| light | `run.mjs light --model SLUG` | `light.json`, `light/matte-sphere.png` | The page's sky, sun and tone curve against aw-env-sky's matte-sphere table: 7 points, pass when every 8-bit channel is within 3. It leaves the Gearling out: it proves the page lights like the game. |
| cost | `run.mjs cost --model SLUG` (`--quick`: 1920x1080 and the iPad size for the selected copy, e.g. `--quick --copy lite`) | `cost.json` | Uncapped frame, CPU and GPU times (p50, p95), GPU time per pass (`gpuPassMsP50`), draw calls, triangles and joints for 1 and 10 Gearlings at 1920x1080 and 1280x720 (web, lite) and 2160x1620 (selected copy, web by default); three readings each, the quickest frame kept, the load average beside each. `ipad` is an [estimate] for a 2020 iPad: Mac GPU ms at 2160x1620 x 30 (range x 25 to x 40), CPU ms x 3.3, and / 0.83 after heat. |

### The 19 checks

- nodes: every `expect_nodes` node is in the file and in the engine.
- rest: every skin joint rests with no turn and scale 1 (file and engine).
- meshes: both rig-map meshes are in the file and drawn; each rig-map morph exists and moves vertices.
- clips: every rig-map clip is in the file and the engine, its length as the rig map says (within half a frame).
- eyeChannels: no clip has a channel on an eye joint (the runtime aims the eyes).
- loops: every loop clip ends where it starts (drawn vertices).
- hold: the `hold` clip is perfectly still; SKIP when the rig map has none.
- fold: the end of the clip that ends in the block is a `block_edge_m` cube within 2 mm, centred on the root,
  on the floor (file and engine).
- unfold: the clip that starts in the block ends at rest.
- eyes: the eyes turn to targets inside the rig limits and stop at the limits outside them; two eyes also turn
  in toward each other by no more than their `max_converge_deg` each, when the rig map gives that number (0.5
  degree for an aim, 0.05 degree at a limit).
- lids: both lids of each eye shut to the rig-map angle and open again, and follow the eye's pitch by the rig
  map's rule: with `iris_gap_deg` the upper lid keeps its edge on the coloured part of the eye
  (`upper_follow_up`, `iris_cover_deg`, `settle_deg`) and the lower lid follows by `lower_follow`; without it,
  both follow by `lid_follow` (the older rule).
- blink: a blink plays at 30 fps on the game clock: the lids reach shut and are open again by its end.
- autoBlink: the automatic blinks fire on the game clock (25.6 s at 60 steps a second, glances on): every lid
  reaches shut and is open again after each one.
- wink: one eye shuts while the other stays open, each eye in turn (`blinkAt(t, { eye })`): the lid joints
  against the rig-map angles, and drawn vertices move at the shut eye only.
- lookBlink: eyes that move. A change of look of 20 degrees or more takes a blink with it (the lids are at
  least half shut while the eyes cross), a small one does not, `lookAt(point, { blink: false })` turns it off,
  and the eyes dart (2.5 frames at 24 a second at most). The rules are character-motion's
  `look_blink_check.py` and `eye_dart_check.py`.
- markers: every marker and the collision node are there; the collision node is not drawn.
- culling: every drawn vertex stays inside its mesh instance's culling box at every sampled pose.
- nan: no NaN or infinity in any node's world matrix or any skinned vertex at any sampled pose.
- wetEyes (`wet-check.mjs`): the eye's catchlight and the lid's shade, measured in pictures. Every pose is
  drawn three times (as it is, without the catchlight, without the catchlight and the shade), so a difference
  between two pictures is the catchlight alone or the shade alone, whatever the paint and the light. Its parts:
  `soft` (the spot's brightest level 235 or less of 255, a flat top's share 0.15 or less, its width 0.05 to
  0.14 of the iris's, its middle where its numbers put it, the same picture twice within 1 level), `fixed`
  (one spot an eye, and it stays put within 0.04 eyeball radii when the eye turns 8 degrees), `out` (the spot
  is gone under the lid's shade), `shade` (it darkens the eye by 8 levels or more, stays above the eye's
  middle with the lids at rest, and comes down with half-shut lids) and `noSky` (with no sky at all there is
  still one spot an eye, in its place). The look's numbers are `WET_EYE` in `page/lib/gearling.js`; a rig map
  can change them under `wet_eye`.

The checks have been through one real body, the digger, which has a fold, a clasp, two eyes and four lids.
Only `hold` is known to skip (a rig map with no hold clip). What the eye, lid and fold checks do with a body
that lacks one of those has not been tried.

## Films

`node engine-tests/gearlings/run.mjs film NAME --model SLUG`, NAME one of:

| Film | What it shows |
|---|---|
| turntable | A full turn round the working body idling and blinking, then the fold, then a full turn round the block. |
| moves | Every clip in the rig map from the game camera, its name on screen, cross-faded as the runtime does (drive played in place). |
| fold | Fold and unfold, once close and once from the game distance, with an eased dolly between. |
| face | The eyes follow a moving target, dart, blink, and the lids half-close (three-quarter camera). |
| blink | Close on the eyes, camera still: two blinks, each eye shut alone, a big glance with its blink, a slow look up and down with the lids following. |
| idle | Two idle loops with the runtime's eye darts and blinks, filmed with a stationary camera. |
| clasp | Two blocks spaced as the rig map's `clasp` block says (or the fallback) play clasp, then unclasp. |
| stills | PNGs from the game distance and close: front three-quarter, side, back, the block (`stills/`). |

Each film is 1920x1080, 30 fps, H.264, with the reference picture in a panel on the right quarter. It writes
`films/NAME.mp4`, `films/NAME-strip.jpg` (look at it), `films/NAME-camera.json` and `film-NAME.json`, which
holds the build-checks shake verdict (`shakePass`, `shake.jitter`, `shake.peak`) and the camera log measured
by rh-camera-motion (`camera.mostJoltM`, `camera.mostTurnDegPerFrame`).

## Matched model pictures

`--studio` lights the review stage with a neutral reflection panorama, broad highlights and contact shadows.
The default stage uses the game's sky. `--model-dir DIR` loads an archived model and its matching rig map
from that directory so a previous version can be photographed with the same setup as the current one.

The digger in Look C faces screen right. Its two track axes give a camera about 47 degrees to the right of
the front and 17 degrees above the track bed. A narrow field of view keeps the tracks nearly parallel.

```sh
view='{"yaw":-47,"pitch":17,"distance":2.83,"fov":16,"target":[0,0.30,0.14],"clipDistances":{"dig":3.5}}'
node engine-tests/gearlings/run.mjs pose "$view" --model digger --studio --out "$review"
node engine-tests/gearlings/run.mjs film moves --model digger --studio --view "$view" --out "$review"
```

Use the same `--view` for the opening angle of the turntable. The orbit includes extra room around the moving boom and tracks. In the moves film, `clipDistances` gives a longer stroke its own framing distance; the lens eases back before the stroke. The face film takes its close-up distance and target
from the two eyeballs in the rig. Stills use the web copy. The 19 engine checks use the normal game lighting.
Each film report records the shake verdict in `result.shakePass`.

## What the page reads from the rig map

Everything in the stand-in's schema (`aetherwild-gearling-rig/1`), plus these when they are there:

- `look.game_camera.distance_m`, `pitch_deg`, `fov_deg`: the game camera. Without them (the stand-in has
  `null`) the page uses the game's own camera from `src/game/index.ts` (6.21 m, 14.93 degrees down, fov 50).
- `clasp.hooks.L`, `clasp.hooks.R`, `clasp.gap_m`, `clasp.pitch_m`: the clasp spacing and hooks. Without them
  the gap is 0.1 x `block_edge_m` and `film-clasp.json` says it used the fallback.
- Each eye's `max_converge_deg`: how far it may turn in toward the other eye. Without it there is no such
  limit.
- Each eye's lid rule: `iris_gap_deg`, `iris_cover_deg`, `settle_deg`, `upper_follow_up` and `lower_follow`
  (the rule in `gearling.js`'s `lidRest`); without `iris_gap_deg`, `lid_follow`.
- `wet_eye`: numbers that go over `WET_EYE`'s for this body's catchlight and lid shade. The digger's rig map
  has none.
- Also accepted: `collision` as `{ "node": ... }`, `markers` as an object.

## The digger's numbers (2026-12-10)

- checks: 19 of 19 on the plain, the web and the light copy on WebGPU and on the web copy on WebGL2; the
  spoiled run fails in `fold`, `culling`, `eyes`, `lids`, `turnIn` and `wetEyes`.
- size: `pc_size_check` PASS (depth 0.7071 m against the spec's 0.705 m, allowed ±8.5 mm; 0 mm off the floor).
- films: blink (360 frames), idle (360), face (507), turntable (690) and moves (1,655), each shake PASS.
- `cost`, `light` and the films `fold`, `clasp` and `stills` were not run again after the digger's texture.

## The stand-in's numbers (2026-12-09)

These are from the page as it was that day, when it had fewer checks (14 passed and 1 skipped).

- load and checks, all three copies: 14 pass, 0 fail, 1 skip (no hold clip). Spoiled run: fold and culling fail.
- size: working 0.27 x 0.332 x 0.375 m, block a 0.2 m cube; pc_size_check PASS. Rafi 1.100 m at rest.
- light: pass, worst channel off by 2.
- cost: 1 Gearling 12 draw calls, 4,662 triangles (lite 1,094), 17 joints; 10 Gearlings 102 draw calls.
  iPad [estimate] from two runs: GPU 5.6 to 8.9 ms for 1 and 9.9 to 12.3 ms for 10, CPU 0.2 to 0.8 ms
  (full run at load 31 to 35; quick run at load 12 to 14).
- films: turntable, moves, fold, face, clasp all shake PASS.

## Know-how

What worked:
- One `frame()` = one game-clock step + one draw (`app.timeScale = 0`, `autoRender = false`). Proof: the
  eight stills taken twice, at load 16.0 and 12.2, and the clasp film's mp4 made twice, at load 6.9 and
  22.7, came out byte-identical.
- Measuring size from the drawn vertices (skinned on the CPU from the engine's own joint matrices, the
  collision mesh left out) rather than the file's bounds, then checking the pictures by pixel: tops within
  1.5 px at 795 px per metre.
- A level orthographic camera for size pictures, with the marks behind the figures: heights read straight
  off the picture.
- The matte-sphere check from the sky's README proves the page lights like the game before any picture of a
  Gearling is judged.
- A spoiled run for the checks: without it a check that can't fail looks like a pass.
- GPU time from `app.stats.gpuFrameTime` with `device.gpuProfiler.enabled = true`, one sample per new
  `gpuProfiler.renderVersion`; `passTimingsInOrder` gives each pass's time.

Watch out for:
- In the release build `app.stats.primitiveCount` is undefined and `device._drawCallsPerFrame` reads 0: use
  `app.stats.drawCallCount`.
- Tiny scenes run so fast uncapped (0.25 ms a frame) that the GPU's clock may not rise: warm up by time
  (at least 1.5 s), not only by frames. Without that, 1 Gearling at 2160x1620 read 0.614 ms and 10 read 0.242.
- A tiny scene's GPU time also swings between readings seconds apart (0.188 to 0.45 ms at 2160x1620 in one
  run, load near 13), and the two cost runs' iPad estimates crossed (5.6 vs 8.9 for 1 Gearling, 12.3 vs 9.9
  for 10). Report the cost as a range from more than one run, not one number. The load average counts the
  CPU queue, not other programs' GPU work [not checked as the cause].
- Pass times overlap on this Mac's GPU: Forward and Compose each read about the whole frame, and their sum is
  more than the frame. Compare frames, not summed passes.
- A clip's frame 0 can stand off its node's origin (Rafi's idle is 0.11 m to his left, soles 16 mm under the
  floor): place marks by the drawn box, not the node.
- `gearling.js`'s `setFold` holds the clip named `fold`. The page's pose and act parts go through `foldTo`
  instead, which finds the clip that ends in the block, as checks, size and the films do.
- A label inside the pixel columns a cross-check scans throws the reading off: keep labels out of them.

Checks that prove it: `checks` (and its spoiled run), `pc_size_check`, the size pictures' pixel cross-check,
`light` within 3, each film's shake PASS and its strip looked at, two stills runs and two clasp films compared byte for byte, and
`cost` from two runs with the load beside each number.
