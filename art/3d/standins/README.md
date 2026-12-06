# Copy A's stand-ins: Rafi and Tassel, ready to play the lesson

Made by the demo's faces-and-feet job on 2026-12-06. Rafi and Tassel here are **stand-ins**: the built Tripo-based
characters, fixed so the roost lesson can be played in Copy A, not the studio's own builds of them. Their own
builds come after the user's yes on the cast picture (the design's part 10). The Skywright boy is not here: his
body, face and rig come from the studio's character proof (`~/ai-runs/char-proof/`).

## What a player would notice, said plainly (for Copy A's notes)

- **Rafi's eyes are painted on.** They are part of Tripo's texture on his head, and his eye bones move no skin,
  so they never look anywhere. The user said: "No painted eyes, they look dead and weird in a game / We need real
  eyes". Real eyes and a rigged face need the face method the character proof is proving on the boy; that method
  doesn't exist yet, so Rafi can't have them in Copy A, and nothing was painted or faked here to hide it.
- **Rafi's mouth doesn't move.** He has no mouth shapes and no face rig. When he talks in Copy A, his lines play
  with his face still. Same reason as his eyes.
- **Tassel has real eyes, and its smile is fixed.** Its eyes are modelled eyeballs (iris and pupil) behind domed
  glass with brass lids; the runtime in `src/actors/tassel/` now turns them, blinks them and darts them. Its
  mouth is a fixed open smile with no shapes, so it doesn't move with its lines.
- Tassel's tail is 0.30 m as built; the kit's text says about 0.5 m. The user settles its length by eye in the cast
  picture.

## Rafi (`rafi/`)

`rafi/rafi.glb` (sha256 acecfd66...; 1.10 m, 82 joints, faces glTF +X) and `rafi/rafi.motion.json` (each clip's
travel speed and foot contacts) are built by `tools/art/character_kit.py` at commit fad1b8a from the same Tripo
sources as `art/3d/characters/rafi.glb`, with exactly:

```
character_kit.py -- --height 1.1 --fps 30 --start-at-zero --hands --knuckles 0.30,12 --wrist-loop 8 \
   --parts --feet --part-attribute --chalk-station \
   --retarget art/3d/source/tripo/rafi/anim-a/tripo-out/rafi-anim-a-ab6b888d/model.glb \
   --retarget art/3d/source/tripo/rafi/anim-b/tripo-out/rafi-anim-b-2700988f/model.glb \
   --retarget-actions cheer,clap,greet_01,look_around,standing_relax,victory_celebration,wave_goodbye_01 \
   --out rafi.glb art/3d/source/tripo/rafi/anim3/tripo-out/rafi-anim3-45a9e079/model.glb
```

(`~/ai-runs/aetherwild-demo/run/faces-and-feet/snap_kit.sh` and `build_rafi_snap.sh` run it from a frozen copy of
the kit; about 13 minutes.) Its clips: the 12 of the old file without the three old chalk clips (they need the old
spot in front of the board), plus the 13 station clips, plus the 8 hand poses. The changes, each with its proof in
`~/ai-runs/aetherwild-demo/run/faces-and-feet/`:

| fix the direction asked for | what changed | measured |
|---|---|---|
| "his feet" (the fixes in `~/ai-runs/feet/integration.md` were never applied) | the feet run's 11 blocks in `character_kit.py` (`--parts --feet --part-attribute`): boots bend only at the ball, planted boots lie flat and still, heel strike and toe push-off; `rafi.motion.json` beside the file gives each clip's travel speed and foot contacts for foot locking in the engine | the studio foot check 1.8 on the whole file: S1 0, S2 4, S3 89 (the old file: S1 248, S2 73, S3 358); in PlayCanvas on WebGPU, moved at each clip's recorded speed, a planted ball joint moves at most 2.27 mm over the floor in the walk and 1.43 mm in the run (limit 3 mm) |
| "his raised arm goes into his head when he cheers, greets or celebrates" | the hand system's whole-arm test against his hair counted solid (`arm_solid` in `hands.BEHAVIORS`) for cheer, greet_01 and victory_celebration, with passes at the end on the skin as it then is | by ARM_HAIR_CHECK, the hair counted solid: greet_01 and victory_celebration 0 mm (were 20.5 mm on 14 frames and 23.5 mm on 73), cheer 2.4 mm on 10 frames (was 24.7 mm on 140): sleeve skin at the raised shoulder touching his curls; nothing shows in close renders from six sides or in the films |
| grips that hold (the job's words; Rafi's one grip in the lesson is his chalk pinch) | `hands.py` measures one finger inside another the way the contact critics do, and spreads the pinch by it | `hand_pinch` R 0.4 mm, L 0 (was 4.13 and 3.6 mm; limit 2 mm) |
| "no chalk stick" | `chalk-stick/`: a 1 x 6 cm stick, the size his pinch and clips were made for | size spec sound; `glb_size` PASS; PlayCanvas on WebGPU PASS beside a 1.25 m figure |
| "his chalk motion takes about 4 seconds a mark while Gearlings land about 1.5 seconds apart" and "where he'd stand to chalk, he hides the tally" | chalk clips for a station beside the board: see "The chalk station" | see there |

What it still has, from the file it was built from (`aw-rafi@1.0.0`'s pitfalls): his raised right arm's sleeve
touches his curls by 2.4 mm on 10 frames of cheer (by the hair counted solid; nothing shows); the sweater stretches thin under
the raised right arm; his fingertips are narrow and low-poly; `wave_goodbye_01` is seated and needs a seat 0.21 m
high; the foot check's 4 S2s are knee speed (`knee_whip`) in the jump (twice), the turn and the walk.

### The chalk station

Rafi stands at the board's right edge, turned along the board toward the roost and opened toward the camera, so his
body is clear of the tally while he waits, and his right hand reaches each mark from the side where no marks are
yet. Every station clip's extras carry the spot: `chalk_station_m` (0.2349, 0, 0.2238) m in the board's glTF frame
and `chalk_station_yaw_deg` -135 about its +Y. In today's roost layout (`art/3d/m1/assembly.json`: the board at
(3.6, 0, 0.2) turned -15 degrees) that is (3.769, 0, 0.477) turned -150 degrees.

| clip | seconds | what |
|---|---|---|
| `chalk_take` | 1.800 | from the idle's first frame: takes the chalk out of the tray's hole and rises to the ready pose |
| `chalk_hold` | 4.800, loops | the ready pose, chalk in the pinch below the tally, breathing, a small sway, a glance up the roost |
| `chalk_mark_01` to `_10` | 1.133 to 1.200 | from the ready pose: mark NN at its own place and back; 05 and 10 are the crosses; the chalk is off the slate by 0.73 to 0.83 s |
| `chalk_put` | 1.600 | from the ready pose: the chalk back into its hole, back to the idle's first frame |

Measured on this file (the chalk job's notes, `run/faces-and-feet/chalk/NOTES.md`, have every number):
- **Nothing hidden at rest:** by rays from the 3 m square-on camera and from the roost camera through a 5 mm grid
  on the tally and number areas, 0 % of either is covered on the idle's first frame and on every frame of
  `chalk_hold`, by his body or the stick.
- **Fast enough:** a mark clip started as a Gearling lands is off the slate within 0.83 s and done within 1.2 s,
  so marks 1.5 s apart never overlap.
- **The chalk meets the slate:** the rim of the stick's end 0.18 to 0.19 mm off it on every stroke frame, at most
  30 degrees off square; no skin within 4.96 mm of the slate, none in the board, tray or bucket; his head 56 mm or
  more from the slate. The pinch: pads -0.13 to +0.66 mm from the stick, no finger more than 0.41 mm into another.
- Every kit check passes (no CHALK WARNING; HAND_BODY_CHECK 0 mm with the tray; the feet records); the studio foot
  check on the whole file: S1 0, S2 4, S3 89; validator 0 errors.

What a player could still notice: while a cross is drawn, his arm covers the four marks it crosses for 5 to 11
frames beyond the stroke itself, and marks 08 and 09 cover their left neighbour for 3 frames; while he reaches
for marks 01 to 05 his arm covers up to 65 % of the number area, so the number reads best changed after the mark's
lift. His right leg at the first frame of `chalk_take` and the last of `chalk_put` sits up to 50 mm off the
idle's first frame (the same step the old chalk clips have; feet.py's), so those joins need a cross-fade.

How the game plays them: idle -> `chalk_take` (cross-fade about 0.3 s) -> `chalk_hold` (loops) -> at each landing
`chalk_mark_NN`, NN the count (cross-fade about 0.2 s from the hold; the mark ends exactly on the hold's first
frame) -> `chalk_hold` -> when the count is done, `chalk_put` -> idle (cross-fade about 0.3 s). The stick stands in
the tray until `chalk_take`'s `chalk_show_s`, is on `R_PinchSocket` until `chalk_put`'s `chalk_hide_s`, then back
in the tray (`src/actors/rafi/chalk-facts.ts` reads this). Each stroke is drawn from `chalk_touch_s` to
`chalk_lift_s` where the stick's tip goes, or from the stroke's ends in the clip's extras.

### Placing Rafi and his chalk in the game

- His file faces glTF +X (his left is -Z), origin on the floor; the game turns him.
- The stick: `src/actors/rafi/chalk-stick.ts` places it each frame, in his `R_PinchSocket` while he holds it and
  standing in the board's tray otherwise, from each chalk clip's extras (`src/actors/rafi/chalk-facts.ts`). It is
  never parented under the socket: his Armature node is scaled 1.12758, which would draw it that much too big.
- Feet: an in-place cycle (walk, run) is moved by the game at the clip's `travel_speed_mps` in `rafi.motion.json`,
  so his planted feet stay put; the record's contacts give each planted foot's frames for foot locking.
- The test page `engine-tests/standins/rafi/run.mjs` shows all of it in PlayCanvas 2.24.0 on WebGPU (its header
  says how).

## Tassel

The file is unchanged: `aw-tassel@1.0.0` (bring it in with `library use aw-tassel GAME_DIR`). What's new is the
code that moves it, `src/actors/tassel/` (its README says how the game makes a Tassel and what each call does):
the tail streaming in the wind and pointing at goals by the file's own written rules, the eyes looking with one
shared gaze inside their 13 degree limit, blinking and darting on a seeded game-clock schedule, the body's float,
a tail flick, the happy wiggle and a show-the-way helper. Not built: the thinking knot, the mimes, the glow effects,
the tangle-to-Tassel entrance, and any talking mouth.
