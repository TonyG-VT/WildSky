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

The file is built by `tools/art/character_kit.py` from the same Tripo sources as `art/3d/characters/rafi.glb`,
with these changes (each with its proof in `~/ai-runs/aetherwild-demo/run/faces-and-feet/`):

| fix the direction asked for | what changed | measured |
|---|---|---|
| "his feet" (the fixes in `~/ai-runs/feet/integration.md` were never applied) | the feet run's 11 blocks in `character_kit.py` (`--parts --feet --part-attribute`): boots bend only at the ball, planted boots lie flat and still, heel strike and toe push-off; `rafi.motion.json` beside the file gives each clip's travel speed and foot contacts for foot locking in the engine | the studio foot check 1.8: S1 0, S2 4, S3 87 (the old file: S1 248, S2 73, S3 358); in PlayCanvas on WebGPU, moved at each clip's recorded speed, a planted ball joint moves at most 2.27 mm over the floor in the walk and 1.43 mm in the run (limit 3 mm) |
| "his raised arm goes into his head when he cheers, greets or celebrates" | the hand system's whole-arm test against his hair counted solid (`arm_solid` in `hands.BEHAVIORS`) for cheer, greet_01 and victory_celebration, with passes at the end on the skin as it then is | by ARM_HAIR_CHECK, the hair counted solid: greet_01 0 mm (was 20.5 mm on 14 frames), cheer 2.2 mm on 10 frames (was 24.7 mm on 140), victory_celebration 4.6 mm on 4 frames (was 23.5 mm on 73): sleeve skin at the raised shoulder touching his curls; nothing shows in close renders from six sides |
| grips that hold (the job's words; Rafi's one grip in the lesson is his chalk pinch) | `hands.py` measures one finger inside another the way the contact critics do, and spreads the pinch by it | `hand_pinch` R 0.4 mm, L 0 (was 4.13 and 3.6 mm; limit 2 mm) |
| "no chalk stick" | `chalk-stick/`: a 1 x 6 cm stick, the size his pinch and clips were made for | size spec sound; `glb_size` PASS; PlayCanvas on WebGPU PASS beside a 1.25 m figure |
| "his chalk motion takes about 4 seconds a mark while Gearlings land about 1.5 seconds apart" and "where he'd stand to chalk, he hides the tally" | chalk clips for a station beside the board: see "The chalk station" | see there |

What it still has, from the file it was built from (`aw-rafi@1.0.0`'s pitfalls): the sweater stretches thin under
the raised right arm; his fingertips are narrow and low-poly; `wave_goodbye_01` is seated and needs a seat 0.21 m
high; the foot check's 4 S2s are knee speed (`knee_whip`) in the jump (twice), the turn and the walk.

### The chalk station

(Filled in when the station clips are built: the clips, their timing, the station's place beside the board, what
covers the tally when, and how the game plays them.)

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
