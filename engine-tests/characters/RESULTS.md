# Engine proof 1, characters: the verdict

Proof job `proof-characters`, 2026-12-06. Pass marks and time limit: `PASS-MARKS.md`, committed first (a5cb658,
04:26 EST). Every run below drew on WebGPU (PlayCanvas 2.24.0, `device.isWebGPU` true, Apple Metal-3) in Playwright's
Chromium (channel `chromium`), with no page errors, no console errors and no request to any other address. The
numbers come from `out/*.json` (the runs of 09:34-10:02 EST; `out/REPORT.md` lists every mark); the evidence copy is in
`~/ai-runs/aetherwild-demo/run/proof-characters/` (films, stills, results, the GPU silhouettes). Time limit: 12 working
hours from the marks' commit, less the 3 h 32 min this job was stopped when the Mac's login session restarted (05:13 to
08:45), so 19:58 EST; finished at about 10:05 EST, inside it.

## In one line

**PlayCanvas: pass.** Nothing PlayCanvas does misses a mark: it plays both 82-joint rigs exactly as the files say,
skins them on the GPU exactly as the bones say, carries 20 of them at 60 frames a second, and runs every runtime
placement the proof asked for (feet on slopes, hands on rungs, a barrel and a ledge, the mantle's root motion, clips
shared between rigs). So the lead stays on PlayCanvas: no Babylon.js build is needed.

**By the letter of the marks the proof is a FAIL**, because four marks (2.2, 2.3, 2.4 and 6.4) miss somewhere, none
of them PlayCanvas's: the built boots' tilt (the file: "engine: pass, file: fail" for 2.4 and 6.4), my own marks
conflicting on 30-degree cross slopes (2.2), and my foot-placement code at the steepest slopes (2.3, and 2.4's knee at
35 degrees down: code the game writes the same way on any engine). Each is below with its numbers and its owner.

## Mark by mark

| Mark | Result | Numbers | Whose |
|---|---|---|---|
| 1.1 WebGPU | pass | every run `isWebGPU` true, `deviceType` webgpu | |
| 1.2 Load whole | pass | 82 bones, all 246 curves of all 22 and 23 clips bound, no errors | |
| 1.3 Faithful playback | pass | within 0.036 mm and 0.008 degrees of a glTF-spec reference evaluator, every 1/30 s of every clip (1,729 and 3,442 frames); lean tracks 0.035 mm | |
| 1.4 GPU skinning | pass | IoU 1.0 on all 12 poses (GPU silhouette against CPU skinning from the engine's bone matrices) | |
| 1.5 Cost | pass | 20 characters (10 of each, each on its own clip) at 1920 x 1080: animation and skin palette 0.65 ms p95 (bar 2.0), frame 16.67 ms p95 (bar 17), 0 of 600 frames over 17 ms, GPU 1.06 ms p50 and 1.16 p95, 1.17 GB of texture memory (the files' 8K and 4K textures). Run at a load average of 58 (other jobs); it passed there, so no rerun was needed | |
| 2.1 Contact on slopes | pass | both, every slope 0-35 degrees, standing and walking: the planted boot's lowest point between 0.18 mm into and 0.84 mm above the ground | |
| 2.2 Flat on the slope | miss at 30-degree cross slopes only | 4.4 to 6.1 degrees against 4 (every other slope up to 30: worst 2.8) | **the marks**: a flat sole on a 30-degree cross slope needs 30 degrees of roll, and mark 2.4 caps added roll at 25 |
| 2.3 No slide | Rafi pass everywhere (worst 8.7 of 11 mm); Skywright miss walking down 30 and 35 degrees | 13.3 and 14.2 mm against 12.5 | **our foot placement**: in the first four frames of each downhill stance the foot pitches onto the slope about its pinned toe (the ankle moves under 1 mm); the measure counts the skin rolling into contact |
| 2.4 Natural limits | miss everywhere on the built files | the planted boots are tilted 33 (Skywright) and 27 (Rafi) degrees toes-up in the files, so taking that out alone adds 32 degrees of pitch on flat ground | **the file**: the feet fixes in `~/ai-runs/feet/integration.md` aren't in the built characters. On the feet-fixed test builds (tilt 0-7 degrees) the same placement passes on walks up to 30 degrees |
| 2.4 (the slope's own turn) | pass except 35-degree downhill walks | slope turn at most 30 pitch and 25 roll; legs at most 0.995; knees within 43 degrees, except walking down 35 degrees: 56 (Skywright) and 50 (Rafi) | **our foot placement** at the walkable limit (the leading leg nearly straight) |
| 2.5 No pops | pass | worst leg joint 17.6 degrees a frame, hips' drop 14.5 mm a frame | |
| 3.1 Grip | pass at 60 and at 30 a second | 2,342 held hand-frames, 0 misses; worst 0.89 mm into a bar, palm within 2.4 mm, fingers within 2.9 mm. Between the clip's keys, 10 of the 4,000 hand-frames take the nearer key's placed hand (a blend would cut a bar) | |
| 3.2 Clear | pass | nothing more than 1.4 mm into a rung, rail, the wall or the roof (0.8 at the clip's keys) | |
| 3.3 No drift | pass | the five loops up and down change by 0 mm | |
| 3.4 No pop at a join | pass | worst join 10.6 mm over its neighbours (bar 20) | |
| 4.1-4.5 Barrel | pass, both | Skywright: 0 hand misses, 0.79 mm in, palm 1.84 mm, elbows 41-68 degrees, arm 0.94 of its reach, feet slide 3.3 mm. Rafi with the Skywright's push: 0 misses, 0.79 mm, palm 2.7 mm, elbows 31-67, arm 0.96, feet 7.6 mm | |
| 5.1-5.4 Mantle | pass, both | root motion within 0.0003 mm of the clip as authored; pop at the hand-over 0.04 mm (Rafi 0.24); planted foot slides 3.7 mm over the fade (Rafi 2.4); feet end on the top at 0 mm; nothing more than 0.87 mm into the ledge; palms on the top in all 42 window frames, 0.76 mm in at worst | |
| 6.1-6.3, 6.5 Shared clips | pass, both ways | 14 and 15 body clips, every curve bound; bone lengths kept within 0.0003 mm; bones point within 0.13 degrees of the source; the 8 hand poses move only their hand's 15 finger joints | |
| 6.4 Same contacts | pass except 2.4 | Rafi on the Skywright's walk, idle and push: every mark; the Skywright on Rafi's walk and idle: every mark but 2.4 | **the file** (the Skywright's boot tilt, as in 2.4) |

## Films (1920 x 1080, 30 frames a second, frame-stepped on the game clock)

| Film | What it shows | Length | Shake check |
|---|---|---|---|
| `rigs.mp4` | both rigs playing their clips side by side (P1) | 15 s | pass: jitter 0.25, 0 reversals, 0 repeated |
| `slopes.mp4` | the Skywright walking up 20, across 20 and down 30 degrees, a fixed close shot of the feet, Rafi up 20 (P2) | 27 s | pass: jitter 0.12, 0 reversals, 0 repeated |
| `climb.mp4` | the whole climb chain on the game's trellis, from the side, then three-quarter at the top (P3) | 45 s | pass: jitter 0.14, 0.7 reversals a second, 0 repeated |
| `barrel.mp4` | the Skywright's push, then Rafi with it shared, each 3 m with the barrel (P4) | 16 s | pass: jitter 0.007, 0 reversals, 0 repeated |
| `mantle.mp4` | both mantling onto their ledges and standing on top (P5); the stand-in clip's run-up on the spot is labelled | 9 s | pass: jitter 0.13, 0.1 reversals a second, 0 repeated |
| `shared.mp4` | the same clips on both rigs side by side (P6) | 18 s | pass: jitter 0.28, 0.2 reversals a second, 0 repeated |

All 1920 x 1080 at 30 frames a second, each picture posed on the game clock, the camera fixed or moved smoothly; one
black picture marks each change of shot. The test stage has a neutral light of its own (no Aetherwild look is
approved): a sun from the camera's side and a plain sky-over-ground environment so metal parts reflect something.
Stills from the middle of each shot sit beside the films; the films were watched as strips at the mantle's climb and
hand-over and the push's steps.

## What the engine side had to do (these are game code, and they carry to the game)

`page/lib/ik.js`, `rig.js`, `p4.js`, `p5.js`, `p3.js`, `p6.js` are written to be lifted into the game:

- **PlayCanvas's AnimEvaluator re-applies stale values** to joints a playing clip doesn't cover; a three-line
  subclass skips targets nothing wrote this update (`rig.js` `Evaluator`). Needed for lean tracks, finger masks and
  shared clips.
- **Feet:** the file's boot tilt taken out per clip (or per contact window), each foot turned with the slope under it,
  pinned at its lowest sole point, the hips lowered only by what the placement adds, the skinned boot put exactly on
  the ground.
- **Hands:** a body stood where its own push clip puts its palms (measured from the clip: the Skywright 0.311 m ahead,
  as the README's 0.309 says; Rafi 0.257 m); palms pinned where they land on a moving barrel; a flat palm fitted to a surface by a small tilt (the
  ball of the thumb sits under the palm's plane); fingers curled down without pushing any point they move into it;
  on the trellis, hands placed and checked at the clip's keys and blended in the trellis's space between them (the
  clip's own joint blend swung hands through rungs at 60 frames a second).
- **Root motion:** the root follows the hips' own track, so the capsule rises with the body and nothing steps.
- **Shared clips:** one bake per clip (`p6.js` `bake`), rest poses and bone directions matched, the hips' travel
  scaled by the hip heights; the 8 hand poses through one-hand finger masks.

## For the owners

- **The characters' files (the faces-and-feet lane, then the cast builds):** the boots' 27-33 degree toes-up tilt
  (2.4, 6.4); the stand-in mantle runs up on the spot with its feet sliding (frames 0-30); Rafi's proportions differ
  from the Skywright's beyond hip height (the shared mantle puts his left toe 50 mm into a ledge scaled by hip height
  before placement fixes it); the climb's top clips move a free hand 6 cm between two keys while it turns over a rung,
  so its keys are too far apart for 60 frames a second there; with the Skywright's push shared to him, Rafi's face
  comes very close to the barrel's bulge (seen in the film, not measured; nothing goes into the barrel, 4.2 reads 0 mm),
  the README's known issue of the push bringing the face 2.5 cm from a flat wall.
- **The movement lane (foot placement on slopes):** 2.3 and the knee on 30-35 degree downhill walks, and the marks'
  conflict at 30-degree cross slopes (stand on a slope that steep with the ankle rolled and the weight on the sole's
  edge, or keep walkable cross slopes under 30).
- **The Safari copy:** Playwright's WebKit loads both characters whole on WebGPU (82 bones, every curve bound); the
  proof gates nothing on it.
