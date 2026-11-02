# The ten Gearlings

This folder holds the ten Gearlings' game files, one binary glTF (`.glb`) per Gearling, and the specs they
are built from (`specs/`). `tools/art/gearling_kit.py` built all ten on 2026-11-02 from each spec, its two
Tripo models (`art/3d/source/tripo/gearlings/<slug>/`) and its module (`tools/art/gearlings/<slug>.py`).
The kit (`kit/m1-roost.yaml`) says what the Gearlings do in the game: `gearlings`, `roost.perches`,
`assets.details.gearling_parts` and `assets.details.sizes`. This page says what is in each file and how code
moves it.

Everything here was read from the files (their nodes, extras and animations) or measured from them in
Blender 5.2. Where a value is in a file's extras, the file is the source and this page repeats it.

**Contents:** [The ten at a glance](#the-ten-at-a-glance) · [Conventions](#conventions) ·
[Moving the parts by code](#moving-the-parts-by-code) · [The five motion families](#the-five-motion-families) ·
[Each Gearling](#each-gearling) · [On the roost: perch size](#on-the-roost-perch-size) ·
[Silhouettes](#silhouettes) · [Triangles, textures and file sizes](#triangles-textures-and-file-sizes) ·
[Rebuilding a file](#rebuilding-a-file) · [Known issues](#known-issues) · [Renders](#renders)

## The ten at a glance

Sizes are in game metres (0.8 of the drawn size). Width x depth is at rest with keys. Perched is the height
in the perch pose and the footprint on the perch with keys left out (with keys in brackets when they reach
further).

| # | Gearling | File | Family | Height | Width x depth | Perched: height, footprint |
|---|---|---|---|---|---|---|
| 01 | Cubby (`gearling.01`) | `cubby.glb` | wheels | 0.320 m | 0.318 x 0.377 m | 0.320 m; 0.318 x 0.320 m (0.318 x 0.377) |
| 02 | Yawn (`gearling.02`) | `yawn.glb` | legs | 0.367 m | 0.276 x 0.332 m | 0.358 m; 0.276 x 0.264 m (0.276 x 0.332) |
| 03 | Champ (`gearling.03`) | `champ.glb` | rocking | 0.334 m | 0.134 x 0.331 m | 0.334 m; 0.134 x 0.331 m |
| 04 | Boing (`gearling.04`) | `boing.glb` | spring | 0.335 m to the top of the body, 0.398 m with its key | 0.140 x 0.138 m | 0.350 m; 0.140 x 0.138 m |
| 05 | Dandy (`gearling.05`) | `dandy.glb` | float | 0.322 m to the top of the body, 0.372 m with its key | 0.307 x 0.303 m | 0.372 m; 0.254 x 0.248 m |
| 06 | Nugget (`gearling.06`) | `nugget.glb` | rocking | 0.318 m | 0.221 x 0.287 m | 0.318 m; 0.221 x 0.222 m (0.221 x 0.287) |
| 07 | Zoom (`gearling.07`) | `zoom.glb` | wheels | 0.368 m | 0.193 x 0.340 m | 0.253 m; 0.244 x 0.279 m (0.244 x 0.340) |
| 08 | Wag (`gearling.08`) | `wag.glb` | legs | 0.321 m | 0.267 x 0.338 m | 0.309 m; 0.267 x 0.260 m (0.267 x 0.319) |
| 09 | Hike (`gearling.09`) | `hike.glb` | legs | 0.352 m to the top of the body, 0.3995 m with its key | 0.291 x 0.257 m | 0.390 m; 0.316 x 0.279 m |
| 10 | Tock (`gearling.10`) | `tock.glb` | wheels | 0.336 m to the top of the body, 0.372 m with its pendulum | 0.242 x 0.163 m | 0.336 m; 0.184 x 0.255 m (0.242 x 0.255) |

All ten are inside the kit's limits (0.28 to 0.40 m tall, at most 0.36 m wide). The tallest is Hike with its
key, 0.3995 m; Boing with its key is 0.398 m. Every file stands on y = 0 at rest (Wag's lowest point 0.6 mm above).

## Conventions

These are the kit's conventions (the header of `tools/art/gearling_kit.py` gives them in full), in glTF terms,
which is what engines read:

- **Units** are metres. Every Gearling is 0.8 of its drawn size (`GAME_SCALE`), so the ten keep their relative
  sizes. The specs are written in the design's centimetres; the files are in game metres.
- **Axes:** +Y is up, +Z is the Gearling's forward (where its face looks), +X is the Gearling's own left (on the
  right of the picture when you face it).
- **Root:** each file has one root node named after its id (`gearling.01` ... `gearling.10`), at the floor
  centre, with no rotation or scale. Code moves and turns the root.
- **Parts:** every part is its own node, named for code, with its origin at its joint. The node transforms in
  the file are the rest pose. Motion goes on top of the rest pose:
  - a turn is `node rotation = rest rotation x rotation about the named local axis` (the node's own X, Y or Z);
  - a move is along the parent's axes, added to the rest translation;
  - a scale multiplies the rest scale along the named local axis.
- **Angles** follow the right-hand rule: a positive turn about +X tips the top forward (+Y toward +Z); about +Y
  it turns the front toward the Gearling's left (+Z toward +X); about +Z it lifts the left side, leaning the
  Gearling to its right (+X toward +Y).
- **Node extras:** every part node has `part` (its name), `kind`, `source` (tripo, remade, module, face-kit or
  kit) and `motion`: every axis the node turns about, moves along or scales along, in code or in any of its
  clips (`{}` on a node that never moves). Many also have `joint`, which says in words where the pivot is.
- **Motion words:** in `motion`, the word (`lean`, `tilt`, `sway`, `rock`, `nod`, `hop` ...) is a name and the
  axis is the fact, so code reads the axis from each file. The same word can name different axes: `lean` is a
  forward tip about X for Boing's and Hike's bodies but a side lean about Z for Dandy's and Wag's, and `tilt`
  is a forward tip about X for Dandy's and Wag's bodies but a side tilt about Z for Boing's body and Champ's
  and Wag's heads.
- **Root extras:** `id`, `name`, `slug`, `motion_family`, `personality` (every value with its reason in
  `personality.why`), `chirp_sound`, `sounds`, `perch_pose`, `parts`, `key`, `eyelids`, `clips`,
  `carry_spot_node`, `chirp_node`, `collision_node`, `sizes`, `conventions` and `kit` (the spec it was built
  from, the scale and the date). The kit says `kit/assets/manifest.json` will repeat every Gearling's extras
  for engines whose importers drop glTF extras; that file is not in the repo yet.
- **Values and notes:** values named `_m` are game metres and `_deg` degrees. Centimetres written in
  the extras' notes, and values named `_cm`, are in the design's scale: multiply by 0.8 for game metres (Yawn's
  perch note says 1.2 cm lower; its `perch_pose` moves the body 0.0096 m).
- **Materials** are plain glTF metal-roughness PBR, with no extensions and no emission. Textures are embedded
  PNGs (see [Triangles, textures and file sizes](#triangles-textures-and-file-sizes)). A primitive carries
  texture coordinates only when its material has a texture, and tangents only when it has a normal map.
- **Colour:** the kit's check renders and the lineup renders use Blender's Khronos PBR Neutral view transform,
  the one closest to the references. The colours were tuned under it (Dandy's canvas, Yawn's copper), so an
  engine shows the same colours with the same tone mapping (three.js calls it `NeutralToneMapping`); an engine
  without it should match the check renders (see [Renders](#renders)) by eye. `kit/m1-roost.yaml` doesn't name
  a tone mapping yet; that is the lead's to add (see [Known issues](#known-issues)).
- **Left-handed engines:** glTF is right-handed. An importer that brings it into a left-handed engine mirrors
  one axis, and that also flips the sign of turns about some axes. After import, play the reference clips and
  check each part turns the way its clip shows before writing motion code.

## Moving the parts by code

The Gearlings are rigid parts moved by code (the kit's `gearlings.walking.motion`, quoting
`docs/architecture.md`: "Clockwork creatures are rigid parts that walk procedurally"). Each Gearling moves
its own way, from its motion family, its personality values and its reference clips. In pseudo-code, for a
part that turns about its local X by an angle `a`:

```
part.rotation = part.restRotation * quaternionFromAxisAngle((1, 0, 0), a)   // local X; (0,1,0) for Y, (0,0,1) for Z
part.position = part.restPosition + parentAxis * d                          // a move of d metres along a parent axis
```

The walk and lap times are the same for every Gearling (the lead's decision): code picks the steps, rocks,
bounces or wheel turns per second from that time and the Gearling's `stride_m` (Hike's lap uses its own
`lap_stride_m`, because its lap swings shorter). That works at a walk. At the kit's running speed, 3.5 to 5.0 m/s
(`movement.run_speed_m_per_s`, which followers keep up with), the same rule would ask for 3.5 to 5 wheel turns
a second from Cubby and up to 117 to 167 rocks a second from Nugget, far more than these gaits can show; how
followers keep up at a run is open (see [Known issues](#known-issues)). The habits (each file's other
clips) are only for show (the kit's `gearlings.following`): whatever its habits, a follower goes around the
others, the player and obstacles, never blocks or hides the player and never points the way.

### What every Gearling has

- **The wind-up key.** `key` is a child of `key-collar`, at the same origin. The collar's local +Y runs along
  the shank, out of the body; the collar is static. The key's rest rotation is zero and it turns about its
  local Y (positive is counter-clockwise seen from the bow end). The root extras' `key.turn` says how it turns
  (the `key_turn` clip shows it), and the personality says how the turning goes with the motion. The kit:
  every key turns while its Gearling moves and is still while it is perched, apart from the one quick spin
  Yawn's key gives when it wakes on its perch.
- **The blink.** Every Gearling has the shared face kit: `eye.L` and `eye.R` (static; local +Z out of the face,
  local X along the lid's hinge) and `eyelid.L` and `eyelid.R`, each a child of its eye at the same origin.
  A lid turns about its local X, and its angle is the whole rotation: 0° is wide open, 162° is closed for all
  ten (`eyelids.closed_deg`), and each Gearling's own lids rest at `eyelids.rest_deg` (its rest rotation in the
  file). One blink starts from the angle `a` the lid holds when it starts (its rest angle at rest, or what a
  pose holds it at: Yawn's perch pose holds its lids 12° further shut, at 76°), closes and comes back to `a`:
  how closed is 0 at 0 s, 1 at 0.09 s, 1 at 0.15 s and 0 at 0.36 s, eased between those (smoothstep), and the
  angle is `a + (162 - a) x how closed`. The `blink` clip is that blink from rest in 0.6 s. No blink starts
  while a clip is turning the lids (Yawn's `perch` ease, `lap`, `doze`, `snore`, `wake` and `yawn`, Dandy's
  `breeze`, Zoom's `oops` and Hike's `stretch_peer`) or while Yawn sleeps; the extras' `eyelids.note` says the
  same. A perched Gearling plays only its blink, and not even that during the count; Yawn alone dozes, snores
  and wakes on its perch, between counts (the kit's `on_the_perch.still`).
- **The carry spot.** `carry-spot` is an empty where Plum's bun sits, local +Y up from the surface, a child of
  the part it rides on. Every build checks it with two bun sizes, 4 x 2.5 cm and 5.6 x 3.5 cm in the game
  (the real bun's size is the mission's to set), with the key turning through its whole sweep, and flags any
  part that reaches into either. Where the surface slopes or domes under the spot, the part has a shallow
  seat pressed into it, shaped to the buns' round undersides, so the bun sits nested and level (Yawn, Champ,
  Boing, Nugget and Wag; without a bun it reads as a soft dip). The other five spots sit on their flat or
  gently curved tops, or a fraction of a millimetre above them (Cubby, Dandy, Zoom, Hike and Tock). Each
  section gives its spot's place.
- **The chirp node.** `chirp` is an empty where the Gearling's sound comes from. Each Gearling chirps its own
  chirp when it starts following and when it lands on its perch (the kit's `gearlings.chirps`). The kit's ids
  are `chirp.gearling.01` to `chirp.gearling.10`; the files are `audio/game/gearlings/<slug>-chirp.wav`,
  48 kHz 16-bit mono. The chirps job's target is -20 LUFS integrated with the true peak at or under -1 dBTP;
  measured on 2026-11-01 (ffmpeg's ebur128), all twelve Gearling sounds are -20.0 LUFS with true peaks of
  -1.5 to -9.0 dBTP.
- **Collision.** `<slug>.collision` is a simple mesh for collision only (a 12-triangle box or a 64-triangle
  cylinder), a child of the root. glTF has no hidden flag, so its extras say `render: false` and give the
  shape's numbers (`collision`), and its material, `collision-hidden`, is fully transparent (alpha 0, blended),
  so a stock viewer or importer that ignores the extras still draws nothing. Engines build the collider from
  the node or from `extras.collision` and never draw it. The shape covers the body; a spec can add parts to it
  (Wag's covers its ears, so they can be tapped).
- **The perch pose.** `perch_pose` in the root extras is relative to the rest pose, per node:
  `rotate_deg` turns about the node's local axis (on top of its rest rotation), `move_m` moves along its
  parent's axis in game metres, and `scale` multiplies the node's scale along its local axis. Where a node
  turns about two axes, `rotate_order` lists them in the order they apply, each about the local axis the turn
  before it left (rest x first x second, as clip channels do; the turns don't commute): Wag's hind legs turn
  about X, then Z (the other way round, the folded hind paws sink further into the front paws), and Nugget's
  body lists Z, then X, both 0. A file's
  `perch` clip (1 s) eases each node from rest into its pose over that node's `ease_s` (smoothstep), 0 to 0.5 s
  unless the spec stages it, and holds. Two files stage it: Wag folds its hind legs in the first 0.35 s while
  its body sits back from 0.1 to 0.6 s, and Zoom swings its sail across in 0 to 0.45 s before its mast folds
  back in 0.45 to 0.95 s (to leave the perch, the mast comes up first, then the sail swings back). The clip's
  last frame matches `perch_pose` applied this way to within 0.00000006 m (measured). Cubby's, Champ's and Nugget's
  perch poses are their rest poses (every value 0); their `perch` animation holds the rest pose, so code that
  plays `perch` by name finds one in every file.
  To perch a Gearling, put its root on its perch spot with no turn of its own, so it faces +Z like the perch,
  then apply its perch pose.
- **Reference clips.** Every file has `key_turn`, `blink`, `move` and `perch` (holding the rest pose where the
  perch pose is rest), and the Gearling's own habits. They are node animations sampled at 30 frames a second,
  and each animation's extras say `reference_only`: engines move the parts by code, and the clips show the intended
  motion. The root extras' `clips` give each clip's channels, so code can rebuild it:
  - `rotate` (an axis) with `turns`: steady turns over the clip; with `steps` and `hold`, that many clicks,
    each holding still for `hold` of its share; with `wave: pulse` and `cycles`, the speed rises and falls:
    with x = cycles x t / seconds and f = x - floor(x), the angle is
    `(floor(x) + f - sin(2πf) / 2π) / cycles x turns x 360°`;
  - `rotate` with `deg`: `deg x wave(cycles x t / seconds + phase) + offset_deg`;
  - `move` (along the parent's axis) with `m` and `offset_m`, the same way; `scale` with `amount`: `1 + amount x wave`;
  - `wave` is `sin` (the default, sin 2πx), `cos` (cos 2πx), `bounce` (|sin πx|) or `ease` (smoothstep from
    0 to 1, then hold);
  - several channels on one node apply in the order the clip lists them: each turn is about the node's local
    axis as the turns before it left it (rest x first x second ...), moves add up along the parent's axes and
    scales multiply;
  - a lid's angle is its whole angle (its rest plus the clip's turn) and stays between 0 and 162°: the build
    fails a clip that would turn a lid past closed or open.

  Sampled every 1/120 s and rebuilt from the extras, every clip keeps every drawn part within 2 mm of the floor
  or above it (the deepest: Dandy's `breeze`, 1.8 mm, and `float_down`, 1.5 mm, then Champ's `excited`, 1.3 mm).

### The five motion families

| Family | Gearlings | How code moves it |
|---|---|---|
| wheels | Cubby, Zoom, Tock | Each wheel spins about its local X (along the axle) by distance / radius, in radians; positive rolls forward. One wheel turn rolls `stride_m`. |
| legs | Yawn, Wag, Hike | Each leg swings about its local X at its hinge. Positive swings the foot toward the leg's local -Z: back, for Yawn's and Wag's legs, and in under the body for Hike's three splayed legs. The body bobs `bounce_m` per step. Code moves the root `stride_m` per step (Yawn, Hike) or per two-step cycle (Wag); the clips show the steps in place. Time the root's advance so the planted foot's contact stays put on the floor: a leg's sweep isn't even through a step, so a root moving at a steady speed lets a planted foot drift back and forth within the step (Hike's by about 1.5 cm) even where the totals match. |
| rocking | Champ, Nugget | The body turns about one local axis at the centre of its rocking curve, `R` above the floor. To roll instead of slide, move the body along the root's axis in the direction the top tips, by `R` x the angle in radians: +Z for a turn about X (Champ), -X for a turn about Z (Nugget). Code moves the root `stride_m` per rock (Nugget) or rock cycle (Champ). The rolling itself goes nowhere over a cycle, so the advance is a scoot, and when it comes changes the look: Champ's rockers roll on the forward rock and scoot on the back rock (its `gait`), so code advances its root during each back rock, as fast as the rockers would roll it back, and the pony holds its place while it rocks back and moves on as it rocks forward; Nugget rolls side to side and scoots forward a little with each rock (its `gait`). |
| spring | Boing | Scale the spring's local Y by `s` and move the body along the root's Y by `(s - 1) x spring_rest_m`. Hops lift the root. |
| float | Dandy | It shuffles on two feet like a walker; from up high it floats down under its canopy at `float_fall_m_per_s`, turning `float_turns_per_s`, its six canopy panels always tipped together. |

## Each Gearling

Each section gives the file's facts, its parts, how code moves it, its key, sounds, perch pose, carry spot,
chirp node, collision, personality values and reference clips. The design lines in quotes are from the
lead's lineup (`docs/concepts/2026-10-26/gearlings.md`).

In the parts tables, a pivot is the node's origin at rest, in metres in the root's frame (x, y, z). In the
Moves column, the square brackets after an axis say where that local axis points at rest, in the root's
frame: a name such as [+X, its left] when it lines up with one of the root's axes, otherwise its x, y and z
(such as [0.98, -0.14, -0.16] for a lid's hinge that follows the curve of the face).

### 01 Cubby: `cubby.glb` (`gearling.01`)

"A sensible little green block on two heavy stone wheels that always parks perfectly straight."

- **File:** 4,225,280 bytes (4.23 MB), 9,682 triangles drawn (+12 collision), textures 3 x 1024 px, 5 materials.
- **Motion family:** wheels. **Height:** 0.320 m (drawn 40 cm to the top of the body). **Rest:** 0.318 m wide, 0.377 m deep with keys.
- **Perched:** 0.320 m tall; footprint 0.318 x 0.320 m without keys, 0.318 x 0.377 m with them.

| Node | Parent | Pivot at rest (m) | Moves | Triangles |
|---|---|---|---|---|
| `body` | `gearling.01` | (0.000, 0.160, 0.000) | rotate about local X [+X, its left] | 3,906 |
| `wheel.L` | `gearling.01` | (0.128, 0.160, 0.000) | spin about local X [+X, its left] | 1,876 |
| `wheel.R` | `gearling.01` | (-0.128, 0.160, 0.000) | spin about local X [+X, its left] | 1,876 |
| `key-collar` | `body` | (0.000, 0.168, -0.100) | static | 160 |
| `key` | `key-collar` | (0.000, 0.168, -0.100) | turn about local Y [-Z, back] | 612 |
| `eye.L` | `body` | (0.052, 0.195, 0.105) | static | 256 |
| `eye.R` | `body` | (-0.052, 0.195, 0.108) | static | 256 |
| `eyelid.L` | `eye.L` | (0.052, 0.195, 0.105) | rotate about local X [1.00, 0.00, -0.02]; rest 28°; closed 162° | 370 |
| `eyelid.R` | `eye.R` | (-0.052, 0.195, 0.108) | rotate about local X [+X, its left]; rest 28°; closed 162° | 370 |
| `carry-spot` | `body` | (0.000, 0.272, 0.007) | empty; rides on its parent | - |
| `chirp` | `body` | (0.000, 0.170, 0.007) | empty; rides on its parent | - |
| `cubby.collision` | `gearling.01` | (0.000, 0.000, 0.000) | never drawn | 12 |

**How code moves it:**

- Roll: turn `wheel.L` and `wheel.R` about their local X by distance / 0.16 m (radians); one turn rolls 1.005 m (`stride_m`). Positive rolls forward.
- Turn on the spot: the wheels roll opposite ways while code turns the root. The wheels sit 0.128 m either side of the middle, so a turn of the root by an angle a rolls each wheel by a x 0.128 / 0.16 = 0.8 a; turning toward Cubby's right, `wheel.L` rolls forward and `wheel.R` back (clip `turn_on_spot`).
- Body: tips forward 4° about its local X while rolling (`roll_tip_deg`), tips back 3° to stop (`stop_tip_back_deg`) and settles with one 3° nod (clip `park`). If it parks crooked it backs up with a fussy ratchet and parks again, at most twice (clip `repark` backs it up 0.12 wheel turns, about 0.12 m).
- Key: crisp quarter-turn clicks that always stop square: two clicks (half a turn) per wheel turn in `move`.

**Key:** a rounded square bow on `body`, collar at (0.000, 0.168, -0.100), shank pointing back (-Z). `key_turn`: 1 turn in 2.4 s, in 4 clicks, each holding still for the last 0.7 of its share.

**Sounds:** chirp `chirp.gearling.01` (the kit's id), `sfx.gearling.cubby.chirp` (the sound list's id), `audio/game/gearlings/cubby-chirp.wav` (0.70 s).

**Perch pose:** its rest pose (every value 0).

**Carry spot:** `carry-spot` on `body` at (0.000, 0.272, 0.007). **Chirp node:** `chirp` on `body` at (0.000, 0.170, 0.007).

**Collision:** `cubby.collision`, a box 0.318 x 0.320 x 0.320 m (width x height x depth) centred at (0.000, 0.160, 0.000), 12 triangles.

**Personality values** (each one's reason is in `personality.why`):

- `stride_m`: 1.005
- `wheel_radius_m`: 0.16
- `bounce_m`: 0
- `hop_height_m`: 0
- `idle_style`: "parks square: tips back to stop and settles with one small satisfied nod; if it ends up even a little crooked it backs up with a fussy ratchet and parks again, sometimes twice"
- `roll_tip_deg`: 4
- `stop_tip_back_deg`: 3
- `settle_nod_deg`: 3
- `settle_nods`: 1
- `turn_style`: "on the spot, its wheels rolling opposite ways"
- `key_style`: "crisp quarter-turn clicks that always stop square"
- `key_step_deg`: 90
- `repark_tries_max`: 2

**Reference clips:**

| Clip | Seconds | Moves | Note |
|---|---|---|---|
| `key_turn` | 2.4 | `key` |  |
| `blink` | 0.6 | `eyelid.L`, `eyelid.R` |  |
| `move` | 2 | `wheel.L`, `wheel.R`, `body`, `key` |  |
| `perch` | 1 | `body`, `wheel.L`, `wheel.R`, `key` | eases from rest into the perch pose and holds: each node eases (smoothstep) over its perch_pose ease_s (0.0-0.5 s) |
| `turn_on_spot` | 2 | `wheel.L`, `wheel.R`, `key` | wheels rolling opposite ways; code turns the root (here toward Cubby's right) |
| `park` | 1.6 | `wheel.L`, `wheel.R`, `body`, `key` | rolls in tipped forward, tips back to stop, settles with one small nod; the key gives its last two clicks and stops square, back as in the perch pose (the loop looks the same after a half turn) |
| `repark` | 1.2 | `wheel.L`, `wheel.R`, `body` | the fussy ratchet back-up before it parks again |

### 02 Yawn: `yawn.glb` (`gearling.02`)

"A sleepy copper kettle in a wool nightcap that dozes off whenever it stops, then wakes with a jolt as if it had been awake all along."

- **File:** 5,037,472 bytes (5.04 MB), 11,404 triangles drawn (+64 collision), textures 3 x 1024 px, 5 materials.
- **Motion family:** legs. **Height:** 0.367 m (drawn 46 cm to the top of the body). **Rest:** 0.276 m wide, 0.332 m deep with keys.
- **Perched:** 0.358 m tall; footprint 0.276 x 0.264 m without keys, 0.276 x 0.332 m with them.

| Node | Parent | Pivot at rest (m) | Moves | Triangles |
|---|---|---|---|---|
| `body` | `gearling.02` | (-0.008, 0.059, 0.005) | rock about local Z [+Z, forward]; nod about local X [+X, its left]; turn about local Y [+Y, up]; moves along its parent's X and Y | 6,909 |
| `leg.L` | `body` | (0.045, 0.059, 0.009) | rotate about local X [+X, its left]; moves along its parent's Y | 275 |
| `leg.R` | `body` | (-0.062, 0.059, 0.002) | rotate about local X [+X, its left]; moves along its parent's Y | 238 |
| `cap-tip` | `body` | (-0.121, 0.177, 0.061) | rotate about local X [-0.47, 0.24, -0.85] | 322 |
| `handle` | `body` | (0.000, 0.208, 0.013) | static | 1,568 |
| `key-collar` | `body` | (0.000, 0.112, -0.102) | static | 160 |
| `key` | `key-collar` | (0.000, 0.112, -0.102) | turn about local Y [-Z, back] | 680 |
| `eye.L` | `body` | (0.044, 0.178, 0.076) | static | 256 |
| `eye.R` | `body` | (-0.044, 0.180, 0.082) | static | 256 |
| `eyelid.L` | `eye.L` | (0.044, 0.178, 0.076) | rotate about local X [0.98, -0.14, -0.16]; rest 64°; closed 162° | 370 |
| `eyelid.R` | `eye.R` | (-0.044, 0.180, 0.082) | rotate about local X [0.98, 0.14, 0.11]; rest 64°; closed 162° | 370 |
| `carry-spot` | `body` | (0.028, 0.266, -0.012) | empty; rides on its parent | - |
| `chirp` | `body` | (0.000, 0.124, 0.120) | empty; rides on its parent | - |
| `yawn.collision` | `gearling.02` | (0.000, 0.000, 0.000) | never drawn | 64 |

Pivots and motion, in the file's own words (its node extras):

- `body`: midway between the two hips, level with the legs' hinges: it rocks side to side about local z for the waddle, nods about x and turns about y
- `leg.L`, `leg.R`: the hip: the middle of the leg's top, where it meets the kettle
- `cap-tip`: the middle of the seam where the nightcap's floppy tip meets the rest of the cap; local x runs along the hinge, local y down the tip; positive lifts the tip up and away from the face
- `handle`: fixed to the body; it never moves (the design's rigid parts: body with spout, handle and nightcap)

**How code moves it:**

- Waddle: `leg.L` and `leg.R` swing ±18° about their local X in opposite phase. The body rides on the planted foot: it rocks ±6° about its local Z a tenth of a cycle ahead of the legs, sways 0.0062 m along X over the planted foot and rides 0.0083 to 0.0102 m above its rest height (`bounce_m` 0.0102), so the lower foot's toe, heel or edge stays on the floor. The cap's tip bobs 8°. Code moves the root 0.037 m forward per step, two steps per `move` cycle; timed so the planted foot stays put, it slides under 2.5 mm a step. The key turns 0.4 turns per cycle.
- Habits: `doze` when it stops, `snore` while asleep (its sound, `yawn-snore.wav`, is left out of the M1 kit's sounds), `wake` with a jolt, its cap's tip flipping up 25° and one quick key spin, and now and then a slow `yawn`; `lap` is its yawning waddle. On its perch it dozes, snores and wakes only between counts (the kit's `on_the_perch.still`). Those three are written from its perch pose: `doze` starts in it, `wake` ends in it, and each one's values include it (body 0.0096 m down, legs 0.0096 m up, lids 12° further shut than at rest), so they play straight from the perch with no jump. `doze` has no key channel: on the perch the key stays still, as the kit has every perched key (the one spin is `wake`'s). Off the perch (`personality.doze`): when Yawn stops after walking, code eases it from the walk into the perch pose over `ease_in_s` (0.5 s, the perch clip's own ease) and plays `doze`, and from the moment it stops winds the key down from its walking rate to a stop over `key_wind_down_s` (2 s), slowing evenly; after `wake`, code eases it from the perch pose back to rest over the same 0.5 s before it walks. Their lids close only as far as the blink's closed angle, 162° (rest plus the clip's turn), never past it.

**Key:** a crescent moon bow on `body`, collar at (0.000, 0.112, -0.102), shank pointing back (-Z). `key_turn`: 1 turn in 2.5 s, steadily.

**Sounds:** chirp `chirp.gearling.02` (the kit's id), `sfx.gearling.yawn.chirp` (the sound list's id), `audio/game/gearlings/yawn-chirp.wav` (0.90 s). Habit sound: `sfx.gearling.yawn.snore`, `audio/game/gearlings/yawn-snore.wav` (1.70 s).

**Perch pose:** `body` move 0.0096 m down (along its parent's Y); `leg.L` move 0.0096 m up (along its parent's Y); `leg.R` move 0.0096 m up (along its parent's Y); `eyelid.L` turn 12° about its local X; `eyelid.R` turn 12° about its local X. "settled low on its legs (1.2 cm lower), eyes half closed (lids 12 degrees lower than its rest), perfectly still and never snoring while anything is counted; the same in a line-up at the gate"

**Carry spot:** `carry-spot` on `body` at (0.028, 0.266, -0.012). **Chirp node:** `chirp` on `body` at (0.000, 0.124, 0.120).

**Collision:** `yawn.collision`, a cylinder of radius 0.145 m, 0.367 m tall, centred at (-0.012, 0.184, 0.020), 64 triangles.

**Personality values** (each one's reason is in `personality.why`):

- `stride_m`: 0.037
- `steps_per_move_cycle`: 2
- `bounce_m`: 0.0102
- `hop_height_m`: 0
- `idle_style`: "dozes off whenever it stops: its lids close and it settles and nods (clip doze), and after a walk its key winds down to a stop; asleep it snores, the cap's tip lifting on each 'hrrr' and dropping on each 'pff' (clip snore); when the child comes close it wakes with a jolt, cap tip flipping up, key giving one quick spin, eyes popping wide, and it looks left and right as if it had been awake all along (clip wake), then dozes again; now and then a big slow yawn (clip yawn)"
- `gait`: "a rocking side-to-side waddle on two stiff stubby legs: it rocks onto one foot, the other lifts and swings forward, then it rocks onto that one; the cap's tip bobs with each step and the key turns slowly"
- `waddle_roll_deg`: 6
- `leg_swing_deg`: 18
- `cap_tip_bob_deg`: 8
- `key_turns_per_move_cycle`: 0.4
- `doze`: {seconds 2, settle_cm 0.6, nod_deg 4, key_wind_down_s 2, ease_in_s 0.5}
- `snore`: {seconds 2.4, cap_tip_lift_deg 14, breath_rise_cm 0.3}
- `wake`: {seconds 2, cap_tip_flip_deg 25, key_spin_turns 1, lids_open_extra_deg 40, jolt_cm 1, look_deg 20}
- `yawn`: {seconds 2, lean_back_deg 6, cap_tip_lift_deg 20}
- `perch`: "settled low on its legs (1.2 cm lower), eyes half closed (lids 12 degrees lower than its rest), perfectly still and never snoring while anything is counted; the same in a line-up at the gate"
- `lap`: "a yawning waddle (clip lap): the same waddle, slower and rocking further, with its lids heavier"

**Reference clips:**

| Clip | Seconds | Moves | Note |
|---|---|---|---|
| `key_turn` | 2.5 | `key` |  |
| `blink` | 0.6 | `eyelid.L`, `eyelid.R` |  |
| `move` | 1 | `leg.L`, `leg.R`, `body`, `cap-tip`, `key` | one waddle cycle, two steps in place: code adds stride_m of travel per step. The body rides on the planted foot: it rocks 6 degrees onto that foot a tenth of a cycle ahead of the legs (so the weight is on the landing foot as each step ends), sways 0.78 cm over it (the rock turning about the planted foot, not the hips: 7.41 cm hip height x sin 6) and rides 1.0 to 1.3 cm above its rest height on the foot's toe, heel or outer edge, so the lower foot's lowest point stays on the floor and, with the root moving stride_m a step, the planted foot slides under 2.5 mm a step |
| `perch` | 1 | `body`, `leg.L`, `leg.R`, `eyelid.L`, `eyelid.R` | eases from rest into the perch pose and holds: each node eases (smoothstep) over its perch_pose ease_s (0.0-0.5 s) |
| `lap` | 1.4 | `leg.L`, `leg.R`, `body`, `cap-tip`, `eyelid.L`, `eyelid.R`, `key` | the lap's yawning waddle: slower, rocking further (8 degrees, swaying 1.03 cm over the planted foot), riding 1.1 to 1.5 cm above rest on the planted foot the same way as move, lids heavier (12-16 degrees below rest, sagging a little with each step; a lid channel that held still for the whole clip would be left out by the exporter) |
| `doze` | 2 | `eyelid.L`, `eyelid.R`, `body`, `leg.L`, `leg.R` | plays once when it stops and holds its end. Like snore and wake it is written from the perch pose (body 1.2 cm down, legs 1.2 cm up, lids 12 degrees below rest), and its values include that pose: it starts exactly in it. The lids close from 12 to 98 degrees below rest (162 degrees, the closed angle, never past it), it settles 0.6 cm further and nods 4 degrees (its legs keep the feet flat). It has no key channel: on the perch the key holds still (kit/m1-roost.yaml, gearlings.on_the_perch.still); after walking, code winds the key down itself (personality.doze) |
| `snore` | 2.4 | `eyelid.L`, `eyelid.R`, `body`, `leg.L`, `leg.R`, `cap-tip` | loops while it sleeps, from doze's end pose (the perch pose plus doze: lids shut at 162 degrees, settled 1.8 cm, nodded 4 degrees); the snore sound starts with the clip: the cap's tip lifts through the 'hrrr' (0-1.1 s) and drops on the 'pff' (1.25-1.7 s), the body rising 0.3 cm and lifting its nod 1 degree with the breath, the shut lids easing 2 degrees with the breath and shutting again on the puff (160 degrees still covers the eye; they never pass 162). Every node in it moves a little: the exporter leaves out a channel that holds still for a whole clip, and the lids and nod would then spring back to rest |
| `wake` | 2 | `eyelid.L`, `eyelid.R`, `body`, `leg.L`, `leg.R`, `cap-tip`, `key` | plays once from the sleeping pose (snore's) and ends exactly in the perch pose (lids 12 degrees below rest, settled 1.2 cm): a jolt up, cap tip flipping up and falling back, one quick spin of the key, eyes popping 40 degrees wider than the perch pose then settling, a look left and right |
| `yawn` | 2 | `body`, `leg.L`, `leg.R`, `eyelid.L`, `eyelid.R`, `cap-tip` | a big slow yawn with the yawn-hum chirp: it leans back, squeezes its lids shut and lifts its cap tip, then settles back to rest (its legs keep the feet flat) |

### 03 Champ: `champ.glb` (`gearling.03`)

"An eager painted rocking pony that rocks as hard as it can to get places, and sometimes gets nowhere at all."

- **File:** 4,718,056 bytes (4.72 MB), 12,223 triangles drawn (+12 collision), textures 3 x 1024 px + 1 x 512 px (champ-leaves), 6 materials.
- **Motion family:** rocking. **Height:** 0.334 m (drawn 42 cm to the top of the body). **Rest:** 0.134 m wide, 0.331 m deep with keys.
- **Perched:** 0.334 m tall; footprint 0.134 x 0.331 m without keys, 0.134 x 0.331 m with them.

| Node | Parent | Pivot at rest (m) | Moves | Triangles |
|---|---|---|---|---|
| `body` | `gearling.03` | (0.000, 0.306, -0.002) | rotate about local X [+X, its left]; moves along its parent's Z | 5,545 |
| `head` | `body` | (0.004, 0.188, 0.070) | rotate about local X [+X, its left]; turn about local Y [0.00, 0.88, 0.48]; tilt about local Z [0.00, -0.48, 0.88] | 3,604 |
| `tail` | `body` | (0.001, 0.177, -0.089) | rotate about local Y [0.00, 0.43, -0.90]; lift about local X [+X, its left] | 798 |
| `key-collar` | `body` | (0.005, 0.197, -0.025) | static | 288 |
| `key` | `key-collar` | (0.005, 0.197, -0.025) | turn about local Y [+Y, up] | 736 |
| `eye.L` | `head` | (0.032, 0.261, 0.116) | static | 256 |
| `eye.R` | `head` | (-0.034, 0.261, 0.117) | static | 256 |
| `eyelid.L` | `eye.L` | (0.032, 0.261, 0.116) | rotate about local X [0.89, -0.09, -0.45]; rest 26°; closed 162° | 370 |
| `eyelid.R` | `eye.R` | (-0.034, 0.261, 0.117) | rotate about local X [0.89, 0.09, 0.44]; rest 26°; closed 162° | 370 |
| `carry-spot` | `body` | (0.002, 0.195, -0.071) | empty; rides on its parent | - |
| `chirp` | `head` | (0.000, 0.224, 0.150) | empty; rides on its parent | - |
| `champ.collision` | `gearling.03` | (0.000, 0.000, 0.000) | never drawn | 12 |

Pivots and motion, in the file's own words (its node extras):

- `body`: the centre of the rockers' arc (radius 0.306 m); the rockers rest level straight below it; roll: move along the root's z by rocker_radius_m x the rock angle in radians, so the rockers roll instead of sliding
- `head`: the centre of the neck seam ring; local y runs up the neck (29 degrees forward of vertical), so turning about it keeps the seam in its plane; `never_above_rest_deg`: 0
- `tail`: the knob's seam on the rump; local y runs out of the body along the knob (straight back, 25 degrees up), so it swings on its pin about y

**How code moves it:**

- Rock: turn the body about its local X at the centre of the rockers' arc, 0.306 m above the floor: ±10° for its rocking gallop (`rock_deg`), ±18° when excited, never past 21° (`rocker_limit_deg`).
- Roll the rockers instead of sliding them: move the body along the root's Z by +0.306 m x the rock angle in radians (clip `move`: 10° with 0.0534 m). That rolling goes nowhere over a cycle. Its `gait` says the rockers roll on the forward rock and scoot on the back rock, so code moves the root forward 0.107 m per rock cycle (`stride_m`, the forward rock's roll) during each back rock, as fast as the rockers would roll the body back: the pony holds its place as it rocks back and travels as it rocks forward (the design: "each forward rock scoots it a little way, like a slow gallop").
- Head: nods 0 to 7° down about its local X, never up past its rest pose (`head_up_max_deg` 0: lifting it sinks the lowest mane curls into the back), turns up to 25° about its local Y, greets with a 12° nod and tosses 14°, each dipping the face and coming back to rest; the tail swings 15° on its pin. The neck is closed both ways: the body's opening under the head is filled and domed up into the head, and the head's underside is filled and domed down into the body, each painted like the wood round it, so a nod or a turn shows painted wood in the seam, never the hollow inside.
- Key: half a turn on each forward rock, still on the back rock.

**Key:** a tulip bow on `body`, collar at (0.005, 0.197, -0.025), shank pointing up (+Y). `key_turn`: 0.5 turns in 1 s, in one click, holding still for the last 0.5 of the clip.

**Sounds:** chirp `chirp.gearling.03` (the kit's id), `sfx.gearling.champ.chirp` (the sound list's id), `audio/game/gearlings/champ-chirp.wav` (1.50 s).

**Perch pose:** its rest pose (every value 0): "rockers level, head up at rest, perfectly still".

**Carry spot:** `carry-spot` on `body` at (0.002, 0.195, -0.071). **Chirp node:** `chirp` on `head` at (0.000, 0.224, 0.150).

**Collision:** `champ.collision`, a box 0.134 x 0.334 x 0.331 m (width x height x depth) centred at (0.000, 0.167, 0.000), 12 triangles.

**Personality values** (each one's reason is in `personality.why`):

- `stride_m`: 0.107
- `bounce_m`: 0
- `hop_height_m`: 0
- `idle_style`: "stands level and still, head up and proud; between counts, now and then a burst of excited rocking on the spot (clip excited), then a head toss (clip toss) and a proud look around (clip look_around)"
- `gait`: "rocking gallop: rock forward and back about the rockers' arc centre; the rockers roll on the forward rock and scoot on the back rock"
- `rock_deg`: 10
- `rock_excited_deg`: 18
- `rocker_limit_deg`: 21
- `rocker_radius_m`: 0.306
- `head_nod_deg`: 7
- `head_up_max_deg`: 0
- `head_turn_max_deg`: 25
- `greet_nod_deg`: 12
- `toss_deg`: 14
- `tail_swing_deg`: 15
- `key_turns_per_rock`: 0.5
- `key_turns_while`: "the forward rock (still on the back rock)"
- `perch`: "rockers level, head up at rest, perfectly still"

**Reference clips:**

| Clip | Seconds | Moves | Note |
|---|---|---|---|
| `key_turn` | 1 | `key` |  |
| `blink` | 0.6 | `eyelid.L`, `eyelid.R` |  |
| `move` | 1 | `body`, `head`, `key` |  |
| `perch` | 1 | `body`, `head` | eases from rest into the perch pose and holds: each node eases (smoothstep) over its perch_pose ease_s (0.0-0.5 s) |
| `excited` | 1.8 | `body`, `head`, `key` |  |
| `toss` | 0.6 | `head`, `tail` |  |
| `look_around` | 2.4 | `head` |  |
| `greet_nod` | 0.8 | `head` |  |

### 04 Boing: `boing.glb` (`gearling.04`)

"A red jumping bean on one big spring: a copycat who's brave going up and nervous coming down."

- **File:** 3,993,060 bytes (3.99 MB), 8,374 triangles drawn (+64 collision), textures 3 x 1024 px, 4 materials.
- **Motion family:** spring. **Height:** 0.335 m to the top of the body, 0.398 m with its key (drawn 42 cm to the top of the body). **Rest:** 0.140 m wide, 0.138 m deep with keys.
- **Perched:** 0.350 m tall; footprint 0.140 x 0.138 m without keys, 0.140 x 0.138 m with them.

| Node | Parent | Pivot at rest (m) | Moves | Triangles |
|---|---|---|---|---|
| `body` | `gearling.04` | (0.000, 0.111, 0.000) | moves along its parent's Y; lean about local X [+X, its left]; tilt about local Z [+Z, forward]; turn about local Y [+Y, up] | 4,138 |
| `pad` | `gearling.04` | (0.000, 0.000, 0.000) | moves along its parent's Y | 648 |
| `spring` | `gearling.04` | (0.000, 0.027, 0.000) | scales along local Y [+Y, up]; moves along its parent's Y | 1,160 |
| `key-collar` | `body` | (-0.002, 0.331, -0.016) | static | 160 |
| `key` | `key-collar` | (-0.002, 0.331, -0.016) | turn about local Y [0.00, 0.85, -0.53] | 1,016 |
| `eye.L` | `body` | (0.015, 0.285, 0.059) | static | 256 |
| `eye.R` | `body` | (-0.027, 0.276, 0.058) | static | 256 |
| `eyelid.L` | `eye.L` | (0.015, 0.285, 0.059) | rotate about local X [0.96, 0.21, -0.19]; rest 26°; closed 162° | 370 |
| `eyelid.R` | `eye.R` | (-0.027, 0.276, 0.058) | rotate about local X [0.98, 0.21, 0.06]; rest 26°; closed 162° | 370 |
| `carry-spot` | `body` | (-0.001, 0.332, 0.022) | empty; rides on its parent | - |
| `chirp` | `body` | (-0.005, 0.254, 0.059) | empty; rides on its parent | - |
| `boing.collision` | `gearling.04` | (0.000, 0.000, 0.000) | never drawn | 64 |

Pivots and motion, in the file's own words (its node extras):

- `body`: the top of the spring, on the spring's axis straight above the pad's centre; the body rides the spring: when code scales the spring's local y by s, the body moves along the root's y by (s - 1) x personality.spring_rest_m, so it stays on the spring's top. lean: it leans forward about local x, the way it hops (positive tips the face forward; personality.lean_deg and boing_lean_deg, as the move and boing clips show); tilt: it tips to the side about local z
- `pad`: the pad's bottom centre on the floor, under the spring's axis; it doesn't move against the root (code moves the root for hops); hop: move y: the reference clips lift the pad, spring and body together to show each hop; in the game code moves the root instead and the pad stays put against it
- `spring`: the spring's bottom, standing on the pad's flat dish floor; local y runs up its axis to the body's joint. Code squashes and stretches it by scaling local y: 0.427 is the design's 36 cm squash, 1.573 its 48 cm full stretch; hop: move y: the reference clips lift the pad, spring and body together to show each hop; in the game code moves the root instead; `length_m`: 0.08384, `squash_scale`: 0.427, `stretch_scale`: 1.573
- `eye.L`, `eye.R`: placed by `tools/art/gearlings/boing.py (boing.face)`; `head_tilt_deg`: 12 (both eyes are rolled 12° about their forward axis, lifting its left side, to match the head's tilt)

**How code moves it:**

- Spring: `spring` stands on the pad with its origin at its bottom and its local Y up its axis, 0.08384 m long at rest. Scale its local Y by s (0.427 full squash, 1.573 full stretch) and move `body` along the root's Y by (s - 1) x 0.08384 m so the body stays on the spring's top.
- Hops: code lifts the root, 0.04 m for a small wander bounce (`bounce_m`, 0.16 m of ground each) and 0.20 m for a big boing (`hop_height_m`). The spring squashes on landing (to 0.75 on a wander bounce, 0.427 on a big boing) and stretches in the air; the body leans 6° forward about its local X (10° for a big boing).
- Key: flips a quarter-turn on each landing, with a 6° jiggle over 0.25 s.
- It follows the child down the trellis one bounce per rung (the kit's `follow.roof`); it is brave going up and nervous coming down.

**Key:** a ring bow on `body`, collar at (-0.002, 0.331, -0.016), shank pointing (0.00, 0.85, -0.53). `key_turn`: 1 turn in 2 s, in 4 clicks, each holding still for the last 0.7 of its share.

**Sounds:** chirp `chirp.gearling.04` (the kit's id), `sfx.gearling.boing.chirp` (the sound list's id), `audio/game/gearlings/boing-chirp.wav` (1.00 s).

**Perch pose:** `body` move 0.048 m down (along its parent's Y); `spring` scale its local Y by 0.427. "squashed down on its spring (0.427, the design's 36 cm), perfectly still, as if holding its breath; the same in a line-up at the gate"

**Carry spot:** `carry-spot` on `body` at (-0.001, 0.332, 0.022). **Chirp node:** `chirp` on `body` at (-0.005, 0.254, 0.059).

**Collision:** `boing.collision`, a cylinder of radius 0.077 m, 0.335 m tall, centred at (0.005, 0.168, 0.006), 64 triangles.

**Personality values** (each one's reason is in `personality.why`):

- `stride_m`: 0.16
- `bounce_m`: 0.04
- `hop_height_m`: 0.2
- `idle_style`: "out and about it can't keep still: small bounces on the spot while it waits (clip idle); on a perch or in a line-up it squashes down on its spring and holds perfectly still, holding its breath (perch_pose)"
- `gait`: "hops only, leaning the way it wants to go: squash on landing, stretch as it springs off, the key flipping a quarter-turn on every landing (clip move); a run of quick bounces for its lap"
- `spring_rest_m`: 0.08384
- `spring_squash_scale`: 0.427
- `spring_stretch_scale`: 1.573
- `body_travel_m`: 0.048
- `wander_squash_scale`: 0.75
- `lean_deg`: 6
- `boing_lean_deg`: 10
- `key_turns_per_landing`: 0.25
- `key_jiggle_deg`: 6
- `key_jiggle_s`: 0.25
- `bun_hop_m`: 0.02
- `copycat`: "it copies the child: the child jumps and it does a huge boing (clip boing, hop_height_m), the child stops and it freezes mid-pose, the child turns and it turns"
- `brave_up_nervous_down`: "brave going up, nervous coming down: up the trellis and roof it springs straight off; going down it squashes and wobbles a moment before each bounce"
- `trellis_down`: "follows the child down the trellis, one bounce per rung, each bounce dropping it one rung"
- `going_home_s`: 1.5
- `perch`: "squashed down on its spring (0.427, the design's 36 cm), perfectly still, as if holding its breath; the same in a line-up at the gate"

**Reference clips:**

| Clip | Seconds | Moves | Note |
|---|---|---|---|
| `key_turn` | 2 | `key` |  |
| `blink` | 0.6 | `eyelid.L`, `eyelid.R` |  |
| `move` | 1 | `pad`, `spring`, `body`, `key` | two small wander bounces; the rise off the floor is the root's in code (bounce_m), shown here by moving the pad, spring and body together; the spring squashes on each landing and stretches in the air, the body riding its top; the body leans forward 6 degrees (lean_deg), rocking 1.5 degrees further as it lands and back as it rises (a lean that never changes would be dropped from the file by Blender's glTF exporter); the key flips a quarter-turn on each landing |
| `perch` | 1 | `body`, `spring` | eases from rest into the perch pose and holds: each node eases (smoothstep) over its perch_pose ease_s (0.0-0.5 s) |
| `boing` | 1.6 | `pad`, `spring`, `body`, `key` | two big excited boings (the copycat's answer to a jump): full squash (0.427) on each landing, full stretch (1.573) at the top, the pad 25 cm off the floor (hop_height_m; the root's rise in code), leaning 10 degrees (boing_lean_deg), rocking 2.5 degrees further on each landing; a quarter-turn flip of the key on each landing |
| `idle` | 1.2 | `pad`, `spring`, `body`, `key` | bouncing on the spot while it waits: two little hops (2.5 cm) with a small squash, the key flipping on each landing |

### 05 Dandy: `dandy.glb` (`gearling.05`)

"A dreamy yellow umbrella-cap who watches the clouds and floats gently down from anywhere high, like a dandelion seed."

- **File:** 5,482,968 bytes (5.48 MB), 11,500 triangles drawn (+64 collision), textures 3 x 1024 px + 2 x 512 px (dandy-canvas-normal, dandy-canvas-weave), 8 materials.
- **Motion family:** float. **Height:** 0.322 m to the top of the body, 0.372 m with its key (drawn 40 cm to the top of the body). **Rest:** 0.307 m wide, 0.303 m deep with keys.
- **Perched:** 0.372 m tall; footprint 0.254 x 0.248 m without keys, 0.254 x 0.248 m with them.

| Node | Parent | Pivot at rest (m) | Moves | Triangles |
|---|---|---|---|---|
| `body` | `gearling.05` | (-0.005, 0.033, 0.005) | tilt about local X [+X, its left]; lean about local Z [+Z, forward]; turn about local Y [+Y, up]; moves along its parent's Y | 1,180 |
| `foot.L` | `body` | (0.036, 0.033, 0.013) | rotate about local X [+X, its left] | 190 |
| `foot.R` | `body` | (-0.046, 0.033, -0.002) | rotate about local X [+X, its left] | 190 |
| `canopy` | `body` | (-0.004, 0.249, 0.010) | tilt about local X [+X, its left]; lean about local Z [+Z, forward] | 1,432 |
| `canopy.panel.1` | `canopy` | (-0.004, 0.317, 0.076) | rotate about local X [+X, its left]; open 0°; perch 18°; close max 22°; its middle 0° round from forward (`azimuth_deg`) | 1,008 |
| `canopy.panel.2` | `canopy` | (0.053, 0.317, 0.043) | rotate about local X [0.50, 0.00, -0.87]; open 0°; perch 18°; close max 22°; its middle 60° round from forward (`azimuth_deg`) | 1,008 |
| `canopy.panel.3` | `canopy` | (0.053, 0.317, -0.023) | rotate about local X [-0.50, 0.00, -0.87]; open 0°; perch 18°; close max 22°; its middle 120° round from forward (`azimuth_deg`) | 1,008 |
| `canopy.panel.4` | `canopy` | (-0.004, 0.317, -0.057) | rotate about local X [-X, its right]; open 0°; perch 18°; close max 22°; its middle 180° round from forward (`azimuth_deg`) | 1,008 |
| `canopy.panel.5` | `canopy` | (-0.061, 0.317, -0.023) | rotate about local X [-0.50, 0.00, 0.87]; open 0°; perch 18°; close max 22°; its middle 240° round from forward (`azimuth_deg`) | 1,008 |
| `canopy.panel.6` | `canopy` | (-0.061, 0.317, 0.043) | rotate about local X [0.50, 0.00, 0.87]; open 0°; perch 18°; close max 22°; its middle 300° round from forward (`azimuth_deg`) | 1,008 |
| `key-collar` | `canopy` | (-0.004, 0.320, 0.010) | static | 160 |
| `key` | `key-collar` | (-0.004, 0.320, 0.010) | turn about local Y [+Y, up] | 1,048 |
| `eye.L` | `body` | (0.035, 0.183, 0.081) | static | 256 |
| `eye.R` | `body` | (-0.035, 0.183, 0.082) | static | 256 |
| `eyelid.L` | `eye.L` | (0.035, 0.183, 0.081) | rotate about local X [0.99, 0.00, -0.17]; rest 64°; closed 162° | 370 |
| `eyelid.R` | `eye.R` | (-0.035, 0.183, 0.082) | rotate about local X [0.99, 0.00, 0.16]; rest 64°; closed 162° | 370 |
| `carry-spot` | `canopy` | (0.036, 0.319, 0.033) | empty; rides on its parent | - |
| `chirp` | `body` | (0.000, 0.174, 0.088) | empty; rides on its parent | - |
| `dandy.collision` | `gearling.05` | (0.000, 0.000, 0.000) | never drawn | 64 |

Pivots and motion, in the file's own words (its node extras):

- `body`: midway between the two foot hinges, on the hip line: it bobs and sways over its feet as it shuffles and turns about y as it floats down
- `foot.L`, `foot.R`: the top of the foot's brass stem, where it meets the body; positive swings the foot back
- `canopy`: the breeze habit tilts it into the wind; the neck's collar stays seated in the head up to 8 degrees each way
- `canopy.panel.1`, `canopy.panel.2`, `canopy.panel.3`, `canopy.panel.4`, `canopy.panel.5`, `canopy.panel.6`: tips about its hinge on the hub; positive closes (outer edge down); never below 0; tip all six by the same angle (an over-edge clears its neighbour by only 0 to 1.25 degrees of extra tip); checked clear of each other from 0 to 22 degrees; `azimuth_deg` is the panel's middle, degrees from forward (+z) toward Dandy's left (+x)

**How code moves it:**

- Shuffle: `foot.L` and `foot.R` swing ±18° about their local X; the body bobs 0.004 m a step, the panels bob between 0° and 4° (`canopy_bob_deg`) and the hub nods 1.5°. Code moves the root 0.064 m per stepping cycle (two steps). The key turns 0.42 turns a second.
- Feet: they don't plant. Measured on `move` with the root moving 0.064 m a cycle, each foot is down (within 2 mm of the floor) for 0.37 s (`foot.L`) or 0.44 s (`foot.R`) of each 0.6 s cycle, around the forward end of its swing, where it hardly sweeps back, so it slides about 4 to 4.6 cm forward along the floor while it is down, more than the 0.032 m step: the feet drag (the reason for its `stride_m` says so). Planting them is a change to the shuffle, for the lead (see Known issues).
- Float down (from the roof, the kit's `follow.roof`): code lowers the root at 0.45 m/s and turns it 0.25 turns a second; the body sways 3°, the panels flutter together, the feet dangle and the key whirls at 3 turns a second (clip `float_down`).
- Canopy: the six panels tip together about their local X, positive closing: 0° open (never less), 18° perched, at most 22°. Always tip all six by the same angle: they were checked clear of each other that way from 0° to 22° (at 25° they cross). The hub `canopy` tilts into a breeze, 8° (clip `breeze`).

**Key:** an acorn bow on `canopy`, collar at (-0.004, 0.320, 0.010), shank pointing up (+Y). `key_turn`: 1 turn in 2.4 s, steadily.

**Sounds:** chirp `chirp.gearling.05` (the kit's id), `sfx.gearling.dandy.chirp` (the sound list's id), `audio/game/gearlings/dandy-chirp.wav` (0.90 s).

**Perch pose:** `canopy.panel.1` turn 18° about its local X; `canopy.panel.2` turn 18° about its local X; `canopy.panel.3` turn 18° about its local X; `canopy.panel.4` turn 18° about its local X; `canopy.panel.5` turn 18° about its local X; `canopy.panel.6` turn 18° about its local X. "canopy panels tipped 18 degrees, like a half-closed umbrella; body upright, eyes at rest, perfectly still"

**Carry spot:** `carry-spot` on `canopy` at (0.036, 0.319, 0.033). **Chirp node:** `chirp` on `body` at (0.000, 0.174, 0.088).

**Collision:** `dandy.collision`, a cylinder of radius 0.154 m, 0.320 m tall, centred at (-0.004, 0.160, 0.010), 64 triangles.

**Personality values** (each one's reason is in `personality.why`):

- `stride_m`: 0.064
- `bounce_m`: 0.004
- `hop_height_m`: 0
- `idle_style`: "stands still and dreamy under its open canopy, gazing up at the clouds; between counts, now and then a breeze (clip breeze): it tilts its canopy into the wind and closes its eyes"
- `gait`: "shuffle: quick little steps with the feet low, each foot swinging about its hinge while the body bobs and sways a little over it and the canopy bobs"
- `step_swing_deg`: 18
- `canopy_bob_deg`: 4
- `canopy_open_deg`: 0
- `canopy_perch_deg`: 18
- `canopy_close_max_deg`: 22
- `key_turns_per_s_walking`: 0.42
- `key_turns_per_s_floating`: 3
- `float_fall_m_per_s`: 0.45
- `float_turns_per_s`: 0.25
- `float_sway_deg`: 3
- `breeze_tilt_deg`: 8
- `perch`: "canopy panels tipped 18 degrees, like a half-closed umbrella; body upright, eyes at rest, perfectly still"

**Reference clips:**

| Clip | Seconds | Moves | Note |
|---|---|---|---|
| `key_turn` | 2.4 | `key` |  |
| `blink` | 0.6 | `eyelid.L`, `eyelid.R` |  |
| `move` | 2.4 | `foot.L`, `foot.R`, `body`, `canopy`, `canopy.panel.1`, `canopy.panel.2`, `canopy.panel.3`, `canopy.panel.4`, `canopy.panel.5`, `canopy.panel.6`, `key` | four stepping cycles of the quick shuffle (eight steps), the canopy bobbing, the key turning once, lazily |
| `perch` | 1 | `canopy.panel.1`, `canopy.panel.2`, `canopy.panel.3`, `canopy.panel.4`, `canopy.panel.5`, `canopy.panel.6` | eases from rest into the perch pose and holds: each node eases (smoothstep) over its perch_pose ease_s (0.0-0.5 s) |
| `float_down` | 4 | `body`, `key`, `canopy`, `canopy.panel.1`, `canopy.panel.2`, `canopy.panel.3`, `canopy.panel.4`, `canopy.panel.5`, `canopy.panel.6`, `foot.L`, `foot.R` | drifting down after stepping off something high: the canopy spread, its six panels fluttering together, the body turning slowly like a seed, the feet dangling, the key whirling (code moves the root down and turns it) |
| `breeze` | 3 | `canopy`, `body`, `eyelid.L`, `eyelid.R` | the habit, between counts only: a breeze from Dandy's left; the canopy tilts into it and the eyes close, then both come back |

### 06 Nugget: `nugget.glb` (`gearling.06`)

"A shy, giggly, rose-pink knitted egg that rocks instead of walking and loves snug, echoey places."

- **File:** 5,340,640 bytes (5.34 MB), 10,330 triangles drawn (+64 collision), textures 3 x 1024 px, 4 materials.
- **Motion family:** rocking. **Height:** 0.318 m (drawn 40 cm to the top of the body). **Rest:** 0.221 m wide, 0.287 m deep with keys.
- **Perched:** 0.318 m tall; footprint 0.221 x 0.222 m without keys, 0.221 x 0.287 m with them.

| Node | Parent | Pivot at rest (m) | Moves | Triangles |
|---|---|---|---|---|
| `body` | `gearling.06` | (0.000, 0.112, 0.000) | rock about local Z [+Z, forward]; tip about local X [+X, its left]; moves along its parent's X | 8,474 |
| `key-collar` | `body` | (0.000, 0.126, -0.110) | static | 120 |
| `key` | `key-collar` | (0.000, 0.126, -0.110) | turn about local Y [-Z, back] | 484 |
| `eye.L` | `body` | (0.026, 0.265, 0.062) | static | 256 |
| `eye.R` | `body` | (-0.025, 0.265, 0.062) | static | 256 |
| `eyelid.L` | `eye.L` | (0.026, 0.265, 0.062) | rotate about local X [0.98, 0.00, -0.18]; rest 34°; closed 162° | 370 |
| `eyelid.R` | `eye.R` | (-0.025, 0.265, 0.062) | rotate about local X [0.98, 0.00, 0.19]; rest 34°; closed 162° | 370 |
| `carry-spot` | `body` | (0.007, 0.315, -0.001) | empty; rides on its parent | - |
| `chirp` | `body` | (0.000, 0.240, 0.072) | empty; rides on its parent | - |
| `nugget.collision` | `gearling.06` | (0.000, 0.000, 0.000) | never drawn | 64 |

Pivots and motion, in the file's own words (its node extras):

- `body`: roll: move along the root's x by -roll_radius_m x the rock angle in radians, so the round bottom rolls instead of sliding

**How code moves it:**

- Rock: turn the body about its local Z (side to side) at the centre of its round bottom, 0.1116 m above the floor: ±10° walking (two rocks per 0.8 s), ±16° when happy (0.55 s), ±4° idle (2.4 s), never past 20°.
- Roll the round bottom instead of sliding it: move the body along the root's X by -0.1116 m x the rock angle in radians (clip `move`: 10° with -0.0195 m). Code moves the root forward 0.03 m per rock.
- Peek (clip `peek`): when shy it leans 15° out to one side about its local Z, rolling on its bottom the same way, and back. Its body can also tip about its local X (its `motion` extras), which no clip uses.
- Key: an eighth of a turn (45°) on each rock, pausing between rocks.

**Key:** a heart bow on `body`, collar at (0.000, 0.126, -0.110), shank pointing back (-Z). `key_turn`: 0.5 turns in 1.6 s, in 4 clicks, each holding still for the last 0.5 of its share.

**Sounds:** chirp `chirp.gearling.06` (the kit's id), `sfx.gearling.nugget.chirp` (the sound list's id), `audio/game/gearlings/nugget-chirp.wav` (1.00 s). Habit sound: `sfx.gearling.nugget.boom`, `audio/game/gearlings/nugget-boom.wav` (1.20 s).

**Perch pose:** its rest pose (every value 0): "settled into its perch, upright and still, not rocking; the same in a line-up at the gate".

**Carry spot:** `carry-spot` on `body` at (0.007, 0.315, -0.001). **Chirp node:** `chirp` on `body` at (0.000, 0.240, 0.072).

**Collision:** `nugget.collision`, a cylinder of radius 0.114 m, 0.318 m tall, centred at (-0.001, 0.159, -0.002), 64 triangles.

**Personality values** (each one's reason is in `personality.why`):

- `stride_m`: 0.03
- `bounce_m`: 0
- `hop_height_m`: 0
- `idle_style`: "settles upright and still on its round bottom; now and then a small slow rock on the spot, the key ticking round with it (clip idle); on a perch or in a line-up it sits settled, not rocking (perch_pose)"
- `gait`: "rocks from side to side on its round bottom, rolling, not sliding, and scoots forward a little with each rock; the key turns a little on each rock and pauses between rocks (clip move); rocks harder and faster when happy (clip happy); its lap at the Gearling wheel is a happy rock-and-scoot"
- `rock_deg`: 10
- `rock_deg_happy`: 16
- `rock_deg_idle`: 4
- `rock_deg_max`: 20
- `rock_cycle_s`: 0.8
- `rock_cycle_s_happy`: 0.55
- `rock_cycle_s_idle`: 2.4
- `rocks_per_cycle`: 2
- `roll_radius_m`: 0.1116
- `rock_centre`: "the body node's origin: the centre of the round bottom, 0.1116 m above the floor at game size. Rock = turn the body about its local z there; roll = move the body along the root's x by -roll_radius_m x that angle in radians"
- `key_turn_per_rock_deg`: 45
- `peek_lean_deg`: 15
- `bun_wobble_deg`: 6
- `going_home_s`: 1.5
- `boom`: "booms 'bwoomp' into anything hollow to hear the echo (sounds.boom_audio_id), with one slow rock toward it"
- `giggle`: "giggles when it's happy (the chirp's giggle) while it rocks harder (clip happy)"
- `shy_peek`: "when it feels shy it rocks round behind the child's legs and peeks out: a slow lean out to one side and back (clip peek)"
- `first_play`: "starts inside the barrel by the dock, now and then rocking it so the barrel wobbles on its own; when the child pushes the barrel over, it rolls out on its round bottom, rocks upright and giggles"
- `perch`: "settled into its perch, upright and still, not rocking; the same in a line-up at the gate"

**Reference clips:**

| Clip | Seconds | Moves | Note |
|---|---|---|---|
| `key_turn` | 1.6 | `key` |  |
| `blink` | 0.6 | `eyelid.L`, `eyelid.R` |  |
| `move` | 0.8 | `body`, `key` | one rock left and one right, rolling on the round bottom; the key clicks an eighth of a turn on each rock and pauses; code moves the root forward stride_m per rock |
| `perch` | 1 | `body` | eases from rest into the perch pose and holds: each node eases (smoothstep) over its perch_pose ease_s (0.0-0.5 s) |
| `happy` | 0.55 | `body`, `key` | rocks harder and faster when it's happy (and giggles: the chirp) |
| `idle` | 2.4 | `body`, `key` | a small slow rock on the spot while it waits |
| `peek` | 1.6 | `body`, `key` | shy: leans out to one side to peek from behind the child's legs, and back |

### 07 Zoom: `zoom.glb` (`gearling.07`)

"A little land sailboat with a big white sail that sets off with every breeze."

- **File:** 4,911,964 bytes (4.91 MB), 11,458 triangles drawn (+12 collision), textures 3 x 1024 px + 2 x 512 px (zoom-sail-normal, zoom-sail-basecolor), 7 materials.
- **Motion family:** wheels. **Height:** 0.368 m (drawn 46 cm to the top of the body). **Rest:** 0.193 m wide, 0.340 m deep with keys.
- **Perched:** 0.253 m tall; footprint 0.244 x 0.279 m without keys, 0.244 x 0.340 m with them.

| Node | Parent | Pivot at rest (m) | Moves | Triangles |
|---|---|---|---|---|
| `body` | `gearling.07` | (0.000, 0.028, -0.083) | rotate about local Z [+Z, forward] | 3,762 |
| `wheel.front` | `fork.front` | (0.000, 0.017, 0.109) | spin about local X [+X, its left] | 884 |
| `wheel.rear.L` | `gearling.07` | (0.070, 0.028, -0.083) | spin about local X [+X, its left] | 884 |
| `wheel.rear.R` | `gearling.07` | (-0.070, 0.028, -0.083) | spin about local X [+X, its left] | 884 |
| `fork-mount` | `body` | (0.000, 0.046, 0.109) | static | 128 |
| `fork.front` | `body` | (0.000, 0.038, 0.109) | rotate about local Y [+Y, up] | 652 |
| `axle.rear` | `gearling.07` | (0.000, 0.028, -0.083) | static | 376 |
| `sail` | `mast` | (-0.011, 0.161, 0.066) | rotate about local Y [+Y, up] | 612 |
| `mast` | `body` | (-0.011, 0.161, 0.066) | rotate about local X [+X, its left] | 496 |
| `mast-step` | `body` | (-0.011, 0.153, 0.066) | static | 632 |
| `smile` | `body` | (0.000, 0.085, 0.134) | static | 152 |
| `key-collar` | `body` | (0.000, 0.107, -0.131) | static | 160 |
| `key` | `key-collar` | (0.000, 0.107, -0.131) | turn about local Y [-Z, back] | 584 |
| `eye.L` | `body` | (0.034, 0.107, 0.120) | static | 256 |
| `eye.R` | `body` | (-0.034, 0.107, 0.128) | static | 256 |
| `eyelid.L` | `eye.L` | (0.034, 0.107, 0.120) | rotate about local X [0.97, 0.00, -0.24]; rest 30°; closed 162° | 370 |
| `eyelid.R` | `eye.R` | (-0.034, 0.107, 0.128) | rotate about local X [0.96, 0.00, 0.27]; rest 30°; closed 162° | 370 |
| `carry-spot` | `body` | (0.000, 0.136, 0.108) | empty; rides on its parent | - |
| `chirp` | `sail` | (-0.004, 0.226, 0.003) | empty; rides on its parent | - |
| `zoom.collision` | `gearling.07` | (0.000, 0.000, 0.000) | never drawn | 12 |

Pivots and motion, in the file's own words (its node extras):

- `body`: leans into turns and heels in a gust, about the fore-and-aft line at the rear axle's height; the rear wheels stay upright on the root
- `fork.front`: steers the front wheel; positive turns it toward Zoom's left
- `sail`: swings to catch the wind; -90 lays it across to Zoom's left before the mast folds
- `mast`: folds back over the hull for the perch (-65, so it lies 25 degrees above the hull and the sail's face shows)

**How code moves it:**

- Roll: turn the rear wheels by distance / 0.02758 m and the front wheel by distance / 0.01723 m (1.6 front turns per rear turn); one rear-wheel turn rolls 0.1733 m (`stride_m`).
- Steer: `fork.front` turns about its local Y, positive toward Zoom's left, at most 30°. Lean into the turn: turn the body about its local Z by -0.5 x the steer angle (at most 5°; a negative angle about Z leans it to its left); in a gust the hull heels 4°. The rear wheels stay upright on the root.
- Sail: `sail` swings about its local Y, 8° while rolling, 30° in a gust, 35° on its lap, 90° at most.
- Perch: the sail swings 90° across first, then the mast folds 65° back over the hull, so the sail's white face shows to the station camera (folded as it stands, the sail's clew would swing down through the hull); leaving the perch, the mast comes up first, then the sail swings back.
- Key: one turn per rear-wheel turn.

**Key:** a fish tail bow on `body`, collar at (0.000, 0.107, -0.131), shank pointing back (-Z). `key_turn`: 1 turn in 1 s, steadily.

**Sounds:** chirp `chirp.gearling.07` (the kit's id), `sfx.gearling.zoom.chirp` (the sound list's id), `audio/game/gearlings/zoom-chirp.wav` (0.70 s).

**Perch pose:** `sail` turn -90° about its local Y; `mast` turn -65° about its local X. "sail swung across to its left, then mast folded back over the hull to 25 degrees above it, so the white canvas faces up and forward: it sits low, about 0.25 m tall, and holds still; it leaves the perch the other way round, mast up first, then the sail swings back"

**Carry spot:** `carry-spot` on `body` at (0.000, 0.136, 0.108). **Chirp node:** `chirp` on `sail` at (-0.004, 0.226, 0.003).

**Collision:** `zoom.collision`, a box 0.193 x 0.368 x 0.279 m (width x height x depth) centred at (0.000, 0.184, 0.005), 12 triangles.

**Personality values** (each one's reason is in `personality.why`):

- `stride_m`: 0.1733
- `wheel_radius_m`: 0.02758
- `front_wheel_radius_m`: 0.01723
- `front_turns_per_rear_turn`: 1.6
- `bounce_m`: 0
- `hop_height_m`: 0
- `idle_style`: "stops square on its three wheels, sail still, eyes eager; when a breeze ripples the grass its sail fills, it shoots ahead and swings back in a wide circle to check the child is still there (clip gust, then a circle); now and then it forgets to lower its sail and a gust rolls it backwards, looking embarrassed (clip oops)"
- `gait`: "a smooth, quick roll on three wheels: the front wheel steers, the hull leans into each turn and the sail swings a little to catch the wind; the key spins with the rear wheels"
- `key_turns_per_rear_turn`: 1
- `lean_per_steer`: 0.5
- `lean_max_deg`: 5
- `steer_max_deg`: 30
- `sail_swing_deg`: {rolling 8, gust 30, lap 35, max 90}
- `gust_heel_deg`: 4
- `gust_speed_peak`: 1.7
- `check_circle_radius_m`: 0.6
- `oops_roll_back_m`: 0.26
- `embarrassed_lid_deg`: 70
- `lap`: "a leaning roll with its sail full: hull leaned 5 degrees into the turn, sail swung out 35 degrees, front wheel steered 10 degrees (clip lap, shown as a left-hand turn)"
- `perch`: "sail swung across to its left, then mast folded back over the hull to 25 degrees above it, so the white canvas faces up and forward: it sits low, about 0.25 m tall, and holds still; it leaves the perch the other way round, mast up first, then the sail swings back"
- `carry`: "Plum's bun on the deck in front of the mast"

**Reference clips:**

| Clip | Seconds | Moves | Note |
|---|---|---|---|
| `key_turn` | 1 | `key` |  |
| `blink` | 0.6 | `eyelid.L`, `eyelid.R` |  |
| `move` | 2 | `wheel.rear.L`, `wheel.rear.R`, `wheel.front`, `key`, `fork.front`, `body`, `sail` |  |
| `perch` | 1 | `sail`, `mast` | eases from rest into the perch pose and holds: each node eases (smoothstep) over its perch_pose ease_s, in the order those times give |
| `gust` | 2.4 | `wheel.rear.L`, `wheel.rear.R`, `wheel.front`, `key`, `sail`, `body` | a breeze fills the sail and it surges ahead: the sail swings out, the hull heels toward it and the wheels and key speed up and settle back |
| `oops` | 2 | `wheel.rear.L`, `wheel.rear.R`, `wheel.front`, `key`, `sail`, `eyelid.L`, `eyelid.R` | it forgot to lower its sail: a gust from ahead rolls it backwards and its lids droop, embarrassed |
| `lap` | 2 | `wheel.rear.L`, `wheel.rear.R`, `wheel.front`, `key`, `fork.front`, `body`, `sail` | the lap at the Gearling wheel: a leaning roll with its sail full, shown as a left-hand turn (mirror the lean, steer and sail for a right-hand turn) |

### 08 Wag: `wag.glb` (`gearling.08`)

"A sky-blue tin puppy whose wind-up key is its tail, spinning faster the happier it is."

- **File:** 4,466,300 bytes (4.47 MB), 10,677 triangles drawn (+12 collision), textures 3 x 1024 px, 4 materials.
- **Motion family:** legs. **Height:** 0.321 m (drawn 40 cm to the top of the body). **Rest:** 0.267 m wide, 0.338 m deep with keys.
- **Perched:** 0.309 m tall; footprint 0.267 x 0.260 m without keys, 0.267 x 0.319 m with them.

| Node | Parent | Pivot at rest (m) | Moves | Triangles |
|---|---|---|---|---|
| `body` | `gearling.08` | (0.000, 0.104, -0.016) | tilt about local X [+X, its left]; lean about local Z [+Z, forward]; turn about local Y [+Y, up]; bounces along its parent's Y; moves along its parent's Y and Z | 2,556 |
| `head` | `body` | (0.000, 0.166, 0.047) | nod about local X [+X, its left]; tilt about local Z [+Z, forward]; turn about local Y [+Y, up] | 1,968 |
| `leg.BL` | `body` | (0.073, 0.097, -0.083) | rotate about local X [+X, its left] and local Z [+Z, forward]; moves along its parent's Y | 384 |
| `leg.BR` | `body` | (-0.073, 0.097, -0.083) | rotate about local X [+X, its left] and local Z [+Z, forward]; moves along its parent's Y | 384 |
| `leg.FL` | `body` | (0.069, 0.102, 0.050) | rotate about local X [+X, its left]; moves along its parent's Y | 384 |
| `leg.FR` | `body` | (-0.069, 0.102, 0.050) | rotate about local X [+X, its left]; moves along its parent's Y | 384 |
| `ear.L` | `head` | (0.049, 0.285, 0.019) | flap about local Z [+Z, forward]; swing about local X [+X, its left] | 1,290 |
| `ear.R` | `head` | (-0.050, 0.282, 0.016) | flap about local Z [+Z, forward]; swing about local X [+X, its left] | 1,387 |
| `key-collar` | `body` | (0.001, 0.152, -0.149) | static | 160 |
| `key` | `key-collar` | (0.001, 0.152, -0.149) | turn about local Y [0.00, 0.74, -0.67] | 528 |
| `eye.L` | `head` | (0.034, 0.270, 0.071) | static | 256 |
| `eye.R` | `head` | (-0.032, 0.272, 0.074) | static | 256 |
| `eyelid.L` | `eye.L` | (0.034, 0.270, 0.071) | rotate about local X [0.98, 0.00, -0.20]; rest 12°; closed 162° | 370 |
| `eyelid.R` | `eye.R` | (-0.032, 0.272, 0.074) | rotate about local X [0.91, 0.00, 0.42]; rest 12°; closed 162° | 370 |
| `carry-spot` | `body` | (0.000, 0.180, -0.070) | empty; rides on its parent | - |
| `chirp` | `head` | (0.000, 0.238, 0.122) | empty; rides on its parent | - |
| `wag.collision` | `gearling.08` | (0.000, 0.000, 0.000) | never drawn | 12 |

Pivots and motion, in the file's own words (its node extras):

- `body`: the middle of the four leg hinges; the haunch line for sitting is the back hinges' line
- `head`: the centre of the neck where it sits in the body's socket (the socket rim's fitted circle; the head's neck stub stays centred on it)
- `ear.L`: the ear's brass pin where it meets the head; `flap_out_sign`: 1
- `ear.R`: the ear's brass pin where it meets the head; `flap_out_sign`: -1

**How code moves it:**

- Trot: diagonal pairs swing together about their local X, from 22° forward to 23° back: `leg.FL` with `leg.BR`, then `leg.FR` with `leg.BL`. A pair is on the floor only while it sweeps back, about 0.15 s of the 0.5 s cycle, and swings forward through the air, so with the root moving 0.16 m per trot cycle (two steps) a planted paw slides under 2.5 mm. The body rides 0.002 to 0.014 m above its rest height, the head nods 4° and the ears flap 14°. The shared walk time sets how many trot cycles a second that takes (the design's own trot, `trot_cycles_per_s`, is 2). Between the pairs' stances all four paws are off the floor together, up to 5.5 mm, for about 37% of each cycle (about 0.09 s a step at 2 cycles a second): a quick trot at about 2 cycles a second or faster. Much slower, that moment reads as hovering, so below about 2 cycles a second the pairs' down times would have to overlap (a walk) or the moment become a visible bound.
- Bound (clip `bound`, in long grass): a 0.08 m hop with the ears popping up 40°.
- Tail key: spins faster the happier it is: 0.5 turns a second unsure, 2 content, 4 happy, 8 overjoyed (`tail_spin_turns_per_s`).

**Key:** a dog bone bow on `body`, collar at (0.001, 0.152, -0.149), shank pointing (0.00, 0.74, -0.67). `key_turn`: 2 turns in 1 s, steadily.

**Sounds:** chirp `chirp.gearling.08` (the kit's id), `sfx.gearling.wag.chirp` (the sound list's id), `audio/game/gearlings/wag-chirp.wav` (0.70 s).

**Perch pose:** `body` turn -25.49° about its local X, move 0.02848 m down (along its parent's Y), move 0.0056 m forward (along its parent's Z); `head` turn 15.49° about its local X; `leg.FL` turn 21° about its local X; `leg.FR` turn 21° about its local X; `leg.BL` turn -50.6° about its local X, turn 6° about its local Z; `leg.BR` turn -50.6° about its local X, turn -6° about its local Z. "sits on its haunches, tail key still, blinking only"

**Carry spot:** `carry-spot` on `body` at (0.000, 0.180, -0.070). **Chirp node:** `chirp` on `head` at (0.000, 0.238, 0.122).

**Collision:** `wag.collision`, a box 0.267 x 0.320 x 0.286 m (width x height x depth) centred at (0.000, 0.161, -0.013), 12 triangles.

**Personality values** (each one's reason is in `personality.why`):

- `stride_m`: 0.16
- `bounce_m`: 0.012
- `hop_height_m`: 0.08
- `idle_style`: "stands square and eager, ears hanging, tail key turning slowly; tilts its head when the child stops (clip tilt), sniffs at the child's shoes when close (clip sniff), and trots after anyone who comes near"
- `gait`: "a busy wind-up trot: diagonal pairs of legs swing together (front-left with back-right), the body bobs at every step, the head nods and the ears flap; in long grass it bounds (clip bound) and its ears pop up"
- `trot_cycles_per_s`: 2
- `leg_swing_deg`: 23
- `head_nod_deg`: 4
- `ear_flap_deg`: 14
- `ear_pop_deg`: 40
- `ear_pop_forward_deg`: 40
- `head_tilt_deg`: 18
- `tail_spin_turns_per_s`: {unsure 0.5, content 2, happy 4, overjoyed 8}
- `perch`: "sits on its haunches, tail key still, blinking only"

**Reference clips:**

| Clip | Seconds | Moves | Note |
|---|---|---|---|
| `key_turn` | 1 | `key` |  |
| `blink` | 0.6 | `eyelid.L`, `eyelid.R` |  |
| `move` | 0.5 | `leg.FL`, `leg.BR`, `leg.FR`, `leg.BL`, `body`, `head`, `ear.L`, `ear.R`, `key` |  |
| `perch` | 1 | `body`, `head`, `leg.FL`, `leg.FR`, `leg.BL`, `leg.BR` | eases from rest into the perch pose and holds: each node eases (smoothstep) over its perch_pose ease_s, in the order those times give |
| `bound` | 0.6 | `body`, `leg.FL`, `leg.FR`, `leg.BL`, `leg.BR`, `head`, `ear.L`, `ear.R`, `key` |  |
| `tilt` | 1.2 | `head`, `ear.L`, `key` |  |
| `sniff` | 1 | `head`, `key` |  |

### 09 Hike: `hike.glb` (`gearling.09`)

"A curious little explorer on three long legs that stops at every bump, stretches up tall and peers around."

- **File:** 4,090,656 bytes (4.09 MB), 8,244 triangles drawn (+12 collision), textures 3 x 1024 px, 4 materials.
- **Motion family:** legs. **Height:** 0.352 m to the top of the body, 0.3995 m with its key (drawn 44 cm to the top of the body). **Rest:** 0.291 m wide, 0.257 m deep with keys.
- **Perched:** 0.390 m tall; footprint 0.316 x 0.279 m without keys, 0.316 x 0.279 m with them.

| Node | Parent | Pivot at rest (m) | Moves | Triangles |
|---|---|---|---|---|
| `body` | `gearling.09` | (0.000, 0.200, 0.000) | turn about local Y [+Y, up]; sway about local Z [+Z, forward]; lean about local X [+X, its left]; moves along its parent's X and Y | 2,172 |
| `leg.B` | `body` | (0.000, 0.195, -0.047) | rotate about local X [-X, its right]; stretch 30°; perch -5° | 464 |
| `leg.FL` | `body` | (0.041, 0.195, 0.024) | rotate about local X [0.50, 0.00, -0.87]; stretch 30°; perch -5° | 464 |
| `leg.FR` | `body` | (-0.041, 0.195, 0.024) | rotate about local X [0.50, 0.00, 0.87]; stretch 30°; perch -5° | 464 |
| `foot.B` | `leg.B` | (0.000, 0.024, -0.146) | rotate about local X [-X, its right] | 600 |
| `foot.FL` | `leg.FL` | (0.126, 0.024, 0.073) | rotate about local X [0.50, 0.00, -0.87] | 600 |
| `foot.FR` | `leg.FR` | (-0.126, 0.024, 0.073) | rotate about local X [0.50, 0.00, 0.87] | 600 |
| `key-collar` | `body` | (-0.008, 0.350, -0.022) | static | 160 |
| `key` | `key-collar` | (-0.008, 0.350, -0.022) | turn about local Y [+Y, up] | 1,468 |
| `eye.L` | `body` | (0.028, 0.303, 0.059) | static | 256 |
| `eye.R` | `body` | (-0.028, 0.304, 0.059) | static | 256 |
| `eyelid.L` | `eye.L` | (0.028, 0.303, 0.059) | rotate about local X [0.98, 0.00, -0.22]; rest 25°; closed 162° | 370 |
| `eyelid.R` | `eye.R` | (-0.028, 0.304, 0.059) | rotate about local X [0.97, 0.00, 0.23]; rest 25°; closed 162° | 370 |
| `carry-spot` | `body` | (0.000, 0.351, 0.036) | empty; rides on its parent | - |
| `chirp` | `body` | (0.000, 0.288, 0.068) | empty; rides on its parent | - |
| `hike.collision` | `gearling.09` | (0.000, 0.000, 0.000) | never drawn | 12 |

Pivots and motion, in the file's own words (its node extras):

- `body`: the canister's bottom centre, straight above the root; its legs hang from it; rise: move along the root's y; pivot walk: turn about y and sway about z together with moves along x and y, so the planted foot stays put (clips move and lap)
- `leg.B`, `leg.FL`, `leg.FR`: positive: draws the foot in under the body (local -z)
- `foot.B`, `foot.FL`, `foot.FR`: keep level: turn by minus its leg's angle; a ball swivel

**How code moves it:**

- Pivot walk: it rocks onto one front foot and swings round it: the body turns ±15° about its local Y and sways ±5° about its local Z, with moves along X and Y that keep the planted foot still (clip `move`); the other legs lift 4°. Code moves the root 0.072 m per step (`stride_m`), the planted front foot's measured sweep, timed so that foot stays put. Its lap (clip `lap`) turns the body ±10° instead, so the planted front foot sweeps about 0.05 m and code moves the root 0.047 m per lap step (`lap_stride_m`). The key turns one turn per step.
- Feet: each foot stays level by turning about its local X by minus its leg's angle (a ball swivel).
- Stretch and peer (clip `stretch_peer`): the legs draw in 30° straight under the body (feet flat) so it rises 0.0264 m to 0.378 m tall, and it looks 25° each way.

**Key:** a clover bow on `body`, collar at (-0.008, 0.350, -0.022), shank pointing up (+Y). `key_turn`: 1 turn in 0.6 s, in one click, holding still for the last 0.2 of the clip.

**Sounds:** chirp `chirp.gearling.09` (the kit's id), `sfx.gearling.hike.chirp` (the sound list's id), `audio/game/gearlings/hike-chirp.wav` (1.40 s).

**Perch pose:** `leg.FL` turn -5° about its local X; `leg.FR` turn -5° about its local X; `leg.B` turn -5° about its local X; `foot.FL` turn 5° about its local X; `foot.FR` turn 5° about its local X; `foot.B` turn 5° about its local X; `body` move 0.0092 m down (along its parent's Y). "legs splayed 5 degrees wider, body 1.15 cm lower, perfectly still; the same in a line-up at the gate"

**Carry spot:** `carry-spot` on `body` at (0.000, 0.351, 0.036). **Chirp node:** `chirp` on `body` at (0.000, 0.288, 0.068).

**Collision:** `hike.collision`, a box 0.291 x 0.352 x 0.257 m (width x height x depth) centred at (0.000, 0.176, -0.036), 12 triangles.

**Personality values** (each one's reason is in `personality.why`):

- `stride_m`: 0.072
- `lap_stride_m`: 0.047
- `bounce_m`: 0.011
- `hop_height_m`: 0
- `idle_style`: "stands still and steady on its three splayed legs, eyes wide open and curious; at a bump or a rock on the way it stops and stretches up to peer (clip stretch_peer)"
- `gait`: "pivot walk: it rocks onto one front foot and swings round on it, the other front foot and the back foot lifting and swinging forward, then rocks onto the other front foot and swings back the other way; it sways left and right and always turns back to face forward"
- `pivot_turn_deg`: 15
- `sway_deg`: 5
- `swing_leg_lift_deg`: 4
- `key_turns_per_step`: 1
- `stretch_height_cm`: 47.3
- `stretch_height_m`: 0.378
- `stretch_leg_deg`: 30
- `stretch_rise_m`: 0.0264
- `look_deg`: 25
- `perch`: "legs splayed 5 degrees wider, body 1.15 cm lower, perfectly still; the same in a line-up at the gate"
- `lap`: "the same pivot walk, quicker and with smaller swings (clip lap), lap_stride_m a step"

**Reference clips:**

| Clip | Seconds | Moves | Note |
|---|---|---|---|
| `key_turn` | 0.6 | `key` |  |
| `blink` | 0.6 | `eyelid.L`, `eyelid.R` |  |
| `move` | 1.2 | `body`, `leg.FR`, `leg.FL`, `leg.B`, `key` | two steps in place: code adds stride_m of forward travel per step; the planted foot stays put |
| `perch` | 1 | `leg.FL`, `leg.FR`, `leg.B`, `foot.FL`, `foot.FR`, `foot.B`, `body` | eases from rest into the perch pose and holds: each node eases (smoothstep) over its perch_pose ease_s (0.0-0.5 s) |
| `lap` | 0.8 | `body`, `leg.FR`, `leg.FL`, `leg.B`, `key` | the lap's quick three-legged walk: the same pivot walk, quicker, with smaller swings |
| `stretch_peer` | 3 | `leg.FL`, `leg.FR`, `leg.B`, `foot.FL`, `foot.FR`, `foot.B`, `body`, `eyelid.L`, `eyelid.R` | the habit at a bump: legs draw in straight under the body (feet staying flat) to stretch up tall, a look left and right with the eyelids wide open, and back down |

### 10 Tock: `tock.glb` (`gearling.10`)

"A lavender wooden metronome on one wheel whose pendulum ticks in time with the child's footsteps."

- **File:** 4,148,800 bytes (4.15 MB), 8,035 triangles drawn (+12 collision), textures 3 x 1024 px, 6 materials.
- **Motion family:** wheels. **Height:** 0.336 m to the top of the body, 0.372 m with its pendulum (drawn 42 cm to the top of the body). **Rest:** 0.242 m wide, 0.163 m deep with keys.
- **Perched:** 0.336 m tall; footprint 0.184 x 0.255 m without keys, 0.242 x 0.255 m with them.

| Node | Parent | Pivot at rest (m) | Moves | Triangles |
|---|---|---|---|---|
| `body` | `gearling.10` | (0.000, 0.064, 0.000) | rotate about local X [+X, its left]; sway about local Z [+Z, forward] | 1,991 |
| `wheel` | `gearling.10` | (0.000, 0.064, 0.000) | spin about local X [+X, its left] | 2,112 |
| `pendulum` | `body` | (0.000, 0.172, -0.079) | swing about local Z [+Z, forward]; fold about local X [+X, its left] | 480 |
| `pendulum-mount` | `body` | (0.000, 0.172, -0.065) | static | 672 |
| `key-collar` | `body` | (-0.062, 0.204, -0.005) | static | 160 |
| `key` | `key-collar` | (-0.062, 0.204, -0.005) | turn about local Y [-0.99, 0.16, -0.04] | 1,368 |
| `eye.L` | `body` | (0.024, 0.254, 0.053) | static | 256 |
| `eye.R` | `body` | (-0.024, 0.254, 0.054) | static | 256 |
| `eyelid.L` | `eye.L` | (0.024, 0.254, 0.053) | rotate about local X [1.00, 0.00, 0.04]; rest 25°; closed 162° | 370 |
| `eyelid.R` | `eye.R` | (-0.024, 0.254, 0.054) | rotate about local X [+X, its left]; rest 25°; closed 162° | 370 |
| `carry-spot` | `body` | (-0.002, 0.335, 0.016) | empty; rides on its parent | - |
| `chirp` | `body` | (0.000, 0.216, 0.061) | empty; rides on its parent | - |
| `tock.collision` | `gearling.10` | (0.000, 0.000, 0.000) | never drawn | 12 |

Pivots and motion, in the file's own words (its node extras):

- `body`: the wheel's axle: the body leans forward and back about local x and sways side to side about local z on it, while the wheel stays upright
- `wheel`: the axle centre; local x along the axle; positive spin rolls forward
- `pendulum`: the ball knuckle at the hinge, on the boss behind the back face; it swings side to side about local z and folds down behind about local x
- `pendulum-mount`: static: the brass plate and boss the pendulum hangs from

**How code moves it:**

- Roll: turn `wheel` about its local X by distance / 0.064 m; one turn rolls 0.402 m. The body leans about its local X and sways about its local Z on the axle (2.5°, never past 3.5°) while the wheel stays upright.
- Pendulum: swings ±22° about its local Z, one tick for each of the child's footsteps (not tied to the wheel), and the body sways in time with it. The key turns half a turn per swing.
- Listen (clip `listen`): when counting chimes ring it stops and leans 3°.

**Key:** a violin scroll bow on `body`, collar at (-0.062, 0.204, -0.005), shank pointing (-0.99, 0.16, -0.04). `key_turn`: 1 turn in 1 s, its speed rising and falling 2 times.

**Sounds:** chirp `chirp.gearling.10` (the kit's id), `sfx.gearling.tock.chirp` (the sound list's id), `audio/game/gearlings/tock-chirp.wav` (0.70 s).

**Perch pose:** `pendulum` turn -148.9° about its local X. "pendulum folded down behind as a kickstand resting on the floor, body upright and still"

**Carry spot:** `carry-spot` on `body` at (-0.002, 0.335, 0.016). **Chirp node:** `chirp` on `body` at (0.000, 0.216, 0.061).

**Collision:** `tock.collision`, a box 0.184 x 0.336 x 0.163 m (width x height x depth) centred at (0.002, 0.168, -0.011), 12 triangles.

**Personality values** (each one's reason is in `personality.why`):

- `stride_m`: 0.402
- `bounce_m`: 0
- `hop_height_m`: 0
- `idle_style`: "stands balanced on its wheel, upright and still, pendulum at rest while the child stands still; when the child steps near it, it ticks on the spot (clip tick); when counting chimes ring it stops still and listens (clip listen)"
- `gait`: "a smooth swaying roll on its one wheel: the body sways side to side in time with the pendulum, which ticks once for each of the child's footsteps, and the key turns half a turn on each swing"
- `wheel_radius_m`: 0.064
- `pendulum_swing_deg`: 22
- `pendulum_ticks_per_child_step`: 1
- `pendulum_fold_deg`: -148.9
- `key_turns_per_swing`: 0.5
- `sway_deg`: 2.5
- `sway_limit_deg`: 3.5
- `listen_lean_deg`: 3
- `perch`: "pendulum folded down behind as a kickstand resting on the floor, body upright and still"

**Reference clips:**

| Clip | Seconds | Moves | Note |
|---|---|---|---|
| `key_turn` | 1 | `key` |  |
| `blink` | 0.6 | `eyelid.L`, `eyelid.R` |  |
| `move` | 1 | `wheel`, `body`, `pendulum`, `key` |  |
| `perch` | 1 | `pendulum`, `body` | eases from rest into the perch pose and holds: each node eases (smoothstep) over its perch_pose ease_s (0.0-0.5 s) |
| `tick` | 1 | `pendulum`, `key` |  |
| `listen` | 1.2 | `body` |  |

## On the roost: perch size

The kit's layout (`roost.perches.layout`): perches 0.44 m wide and 0.44 m deep, in columns at x = -1.28, -0.64,
0, 0.64 and 1.28 m, the top row at 1.2 m and the bottom row at 0.4 m, all facing +Z; each perch spot is the
middle of the perch's standing surface, and the perches fill top row left to right, then the bottom row.
The perches were 0.36 m deep until the lead deepened them on 2026-11-01, so the table gives both depths.
I stood each Gearling in its perch pose with its root on its spot, in fill order, and measured every part
against its perch (glTF terms: x to the Gearling's left, z forward; a negative margin hangs over the edge).

| Perch | Gearling | Reaches, x | Reaches, z | Touches the perch, z | 0.44 x 0.36 (the old size): closest edge | 0.44 x 0.44 (the kit's size): closest edge |
|---|---|---|---|---|---|---|
| perch.01 | Cubby | -0.159 to 0.159 | -0.217 to 0.160 | -0.033 to 0.033 | back -3.7 cm (key); touching parts left 7.4 cm | back 0.27 cm (key); touching parts left 7.4 cm |
| perch.02 | Yawn | -0.150 to 0.126 | -0.180 to 0.152 | -0.023 to 0.057 | back 0.05 cm (key); touching parts right 11.3 cm | back 4.0 cm (key); touching parts right 11.3 cm |
| perch.03 | Champ | -0.067 to 0.067 | -0.165 to 0.166 | -0.057 to 0.052 | front 1.4 cm (head); touching parts back 12.3 cm | front 5.4 cm (head); touching parts left 15.4 cm |
| perch.04 | Boing | -0.065 to 0.075 | -0.063 to 0.075 | -0.053 to 0.053 | front 10.5 cm (eye.L); touching parts back 12.7 cm | left 14.5 cm (body); touching parts back 16.7 cm |
| perch.05 | Dandy | -0.131 to 0.123 | -0.114 to 0.134 | -0.017 to 0.028 | front 4.6 cm (canopy.panel.6); touching parts front 15.2 cm | front 8.6 cm (canopy.panel.6); touching parts right 15.8 cm |
| perch.06 | Nugget | -0.111 to 0.109 | -0.178 to 0.109 | -0.029 to 0.018 | back 0.20 cm (key); touching parts back 15.1 cm | back 4.2 cm (key); touching parts back 19.1 cm |
| perch.07 | Zoom | -0.096 to 0.148 | -0.196 to 0.144 | -0.098 to 0.119 | back -1.6 cm (key); touching parts front 6.1 cm | back 2.4 cm (key); touching parts front 10.1 cm |
| perch.08 | Wag | -0.134 to 0.134 | -0.213 to 0.106 | -0.090 to 0.103 | back -3.3 cm (key); touching parts front 7.7 cm | back 0.75 cm (key); touching parts front 11.7 cm |
| perch.09 | Hike | -0.158 to 0.158 | -0.179 to 0.099 | -0.179 to 0.099 | back 0.06 cm (foot.B); touching parts back 0.06 cm | back 4.1 cm (foot.B); touching parts back 4.1 cm |
| perch.10 | Tock | -0.148 to 0.094 | -0.184 to 0.071 | -0.184 to 0.024 | back -0.44 cm (pendulum); touching parts back -0.44 cm | back 3.6 cm (pendulum); touching parts back 3.6 cm |

What this shows (the sheet `roost-perch-fit.png` shows each perch from above and from the side, with the old
0.44 x 0.36 m perch in wood and the kit's 0.44 x 0.44 m size in orange):

- **Width:** 0.44 m is right. The widest Gearlings, Cubby (its wheels) and Hike (its feet), leave 6.1 cm and
  6.2 cm each side.
- **Depth:** 0.36 m was too shallow. Seven of the ten reach further back than forward (keys, tails and Tock's
  kickstand point back). On a 0.36 m perch Tock's folded pendulum, its kickstand, rested 0.44 cm past the back
  edge, on air; Hike's back foot was 0.06 cm inside the back edge; Wag's tail key hung 3.3 cm over and Zoom's
  key 1.6 cm.
- **The kit's 0.44 x 0.44 m perch** (`perch_width_m: 0.44`, `perch_depth_m: 0.44`) leaves at least 3.6 cm round
  every part that touches the perch (Tock's kickstand 3.6 cm from the back edge, Hike's back foot 4.1 cm) and keeps
  every part over the perch (the nearest, Cubby's `key`, 0.27 cm inside the back edge).
- With 0.44 m perches 0.64 m apart, the gaps between perches are 0.20 m and the gaps between perched
  Gearlings at least 33.1 cm (Cubby and Yawn). The bottom row's tops reach at most 0.790 m (Hike's key), 0.370 m
  below the underside of a top-row perch at 1.2 m (the placeholder perches are 0.04 m thick).
- Cubby's `repark` habit backs it up about 0.12 m. The kit plays only the blink on a perch, so it never
  plays there; if a team ever plays it on a perch, the perch is too small for it.

**The roost frame doesn't fit this layout yet.** The renders use the decimated Tripo roost frame
(`art/3d/source/tripo/props/roost-frame/low/`), turned to face +Z, scaled to the kit's "about 3.4 m" wide and
centred on its posts. At that size its posts stand at |x| = 1.23 to about 1.45 m (their feet spread to 1.20 to
1.48 m), and its rails are 0.63 to 0.77 m and 1.18 to 1.32 m off the ground; the kit's perch span is |x| <= 1.50 m
(3.00 m), with the rows at 0.4 m and 1.2 m. So the outer perches (|x| 1.06 to 1.50 m) overlap the posts, and
the rails don't sit under the rows. In the renders the perches stand in front of the frame, and the outer four
Gearlings (Cubby, Dandy, Nugget, Tock) stand in front of the posts, the rope, the lantern and the pennant.
For the posts' inner faces to clear the perches by 5 cm (|x| = 1.55 m), this model would have to be scaled as
a whole by 1.26, to about 4.3 m wide, and that would raise its rails to about 0.80 to 0.97 m and 1.49 to 1.67 m,
still not under the rows. A wider frame, or perches mounted another way, is the lead's call; the frame asset
also still needs its `perch-spot.01` to `perch-spot.10` nodes.

## Silhouettes

The flat black silhouettes (`silhouettes-3m.png`, `silhouettes-6m.png`) show each Gearling alone from a child's
eye height (1 m) at 3 m and 6 m, at the size it covers on a 1080-pixel-tall screen with a 60° vertical field
of view: front, three-quarter and side at rest, and front in the perch pose. All ten read as different shapes
at both distances. Two notes for the lead:

- At rest, from straight in front, Zoom's sail is edge-on and only its mast shows; from three-quarter and side
  views it is the clearest of the ten. The design has the sail swung a little to one side
  (`sail_swing_deg.rolling` 8) while rolling. Perched, its folded sail's white face shows from the front too.
- From the side, Cubby reads as a disc with its key's square loop standing clear behind the wheel; Nugget's
  egg is the nearest shape, and the egg's taper and Cubby's key tell them apart.

## Triangles, textures and file sizes

The kit's aim is 5,000 to 10,000 triangles and one 1024 px texture set per Gearling, as a starting point; there
is no byte limit (the user dropped download limits on 2026-10-27; the kit's `assets.file_sizes`).

| File | Triangles drawn | Collision | Textures | File size |
|---|---|---|---|---|
| `cubby.glb` | 9,682 | 12 | 3 x 1024 | 4,225,280 bytes (4.23 MB) |
| `yawn.glb` | 11,404 (over the aim) | 64 | 3 x 1024 | 5,037,472 bytes (5.04 MB) |
| `champ.glb` | 12,223 (over the aim) | 12 | 3 x 1024 + 1 x 512 | 4,718,056 bytes (4.72 MB) |
| `boing.glb` | 8,374 | 64 | 3 x 1024 | 3,993,060 bytes (3.99 MB) |
| `dandy.glb` | 11,500 (over the aim) | 64 | 3 x 1024 + 2 x 512 | 5,482,968 bytes (5.48 MB) |
| `nugget.glb` | 10,330 (over the aim) | 64 | 3 x 1024 | 5,340,640 bytes (5.34 MB) |
| `zoom.glb` | 11,458 (over the aim) | 12 | 3 x 1024 + 2 x 512 | 4,911,964 bytes (4.91 MB) |
| `wag.glb` | 10,677 (over the aim) | 12 | 3 x 1024 | 4,466,300 bytes (4.47 MB) |
| `hike.glb` | 8,244 | 12 | 3 x 1024 | 4,090,656 bytes (4.09 MB) |
| `tock.glb` | 8,035 | 12 | 3 x 1024 | 4,148,800 bytes (4.15 MB) |
| all ten | 101,927 | | | 46,415,196 bytes (46.4 MB) |

Every file's three 1024 px textures are Tripo's baked base colour, normal and metal-roughness maps for the parts
kept from Tripo; remade parts have plain materials, and three files have small textures of their own, named
below. Six files go over the triangle aim; the kit flags the counts as warnings, not errors. Where they go, and
why:

- **Yawn, 11,404:** the kept Tripo kettle, spout and nightcap are 6,909, including the spout's open end closed by a
  rounded dome and its tube doubled to 32 sides and shaded smooth (so the spout reads round), the old handle
  holes in the nightcap knitted shut and the carry seat. The remade handle with its
  round pivot bosses is 1,568, the shared face kit 1,252, the crescent key and collar 840, the cap's tip 322 and the
  legs 513.
- **Champ, 12,223:** the kept Tripo body, head and tail are 9,947 (its Tripo model was decimated to 9,594 for
  the carved mane, tail and rockers), with the four leaves laid back onto the body and repainted, the neck
  closed by two painted domes of 192 triangles each, one filling the body's opening up into the head and one
  the head's underside down into the body (so a nod or a turn never shows the hollow inside), and the carry
  seat. The shared face kit (1,252) and the tulip key and collar (1,024) come
  on top. Its 512 px texture, `champ-leaves`, is the repainted leaf patches' own paint: Tripo's atlas had no
  room left for them.
- **Dandy, 11,500:** its canopy was remade so the six panels can tip on hinges without gaps: six scalloped
  panels with ribs (1,008 each) and the hub (1,432), deep enough that the hem hangs just above the eyes.
  Its 512 px pair (`dandy-canvas-weave` and `dandy-canvas-normal`) is
  one tiling canvas weave and its normal map, shared by the yellow canvas and the cream trim, so the remade
  canopy reads as woven cloth.
- **Nugget, 10,330:** the kept Tripo egg is 8,474, with the knit under the carry seat split finer (about 330
  more) so the seat keeps its shape; the face plate is sunk into the knit by moving vertices, not adding them.
- **Zoom, 11,458:** the remade and re-placed wheels (2,652) and the remade fork, fork mount and rear axle (1,156)
  and mast, mast step and sail (1,740), so the wheels roll true, the front wheel steers and the sail swings and
  folds. The hull was lengthened by stretching it, without adding triangles. Its 512 px pair
  (`zoom-sail-basecolor` and `zoom-sail-normal`) is the remade sail's cloth, with its hems and stitching.
- **Wag, 10,677:** the kept Tripo body, head and ears are 7,201, with a rounded neck on the head (about 500
  more) and the carry seat on the back (about 190); the module legs are 1,536, the face
  kit 1,252 and the bone key and collar 688.

I recommend keeping all six as they are: they are 3 to 22% over a starting aim, for parts that show or move
on screen. Moving triangles from parts that don't show to outlines that look faceted (see Known issues) is a
rebuild of those parts, for the lead to call.

## Rebuilding a file

Each file rebuilds byte for byte from the repo: on 2026-11-02, after the last change to the kit and the specs,
all ten were rebuilt into a scratch folder with the command below and every build matched the file here
(SHA-256); earlier rounds checked each file the same way at least twice. The build walks its meshes in a
fixed order, so its result doesn't depend on Python's set order. From the repo folder (`aetherwild/`):

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
    --python tools/art/gearling_kit.py -- cubby
```

- The last word is the slug (cubby, yawn, champ, boing, dandy, nugget, zoom, wag, hike, tock) or a spec's path.
  With no `--out`, the kit writes `art/3d/gearlings/<slug>.glb` over the file here. `--out FILE` writes
  elsewhere (a relative path is taken from the folder you run it in).
- `--renders DIR` also renders the file (turnaround, exploded parts with names, pivots, a strip per clip and
  silhouettes) and `--size PX` sets the render size (512 unless given); `--blend FILE` saves the built scene;
  `--no-validate` skips gltf-transform's check. `--inspect DIR` builds nothing: it renders the Tripo low model
  coloured by its parts, for writing a spec.
- Exit codes: 0 when the file was written with no errors; 1 when a check failed (the file is still written so
  it can be looked at); 2 when the spec or a source file can't be used. All ten exit 0, and gltf-transform's
  check finds 0 errors and 0 warnings in each. Yawn, Champ, Dandy, Nugget, Zoom and Wag print warnings for their triangle counts
  (and Champ for its perched depth, 0.331 m, against the designs' 0.32 m).
- It needs Blender 5.2 (always with `--factory-startup`), and gltf-transform for the validation: `npm ci` in
  the repo, or the fnm Node on the PATH. Each file takes 4 to 19 seconds.
- What each file is built from:

| Slug | Spec | Module | Tripo models (`art/3d/source/tripo/gearlings/<slug>/`) |
|---|---|---|---|
| cubby | `specs/cubby.json` | `tools/art/gearlings/cubby.py` | `low/tripo-out/gearling-cubby-low-f12000-decima-ed805f63/model.glb`, `segment/tripo-out/gearling-cubby-seg-v2-507d0e0b/model.glb` |
| yawn | `specs/yawn.json` | `tools/art/gearlings/yawn.py` | `low/tripo-out/gearling-yawn-low-f8000-decimate-e457d20f/model.glb`, `segment/tripo-out/gearling-yawn-smartseg-48024156/seg_model.glb` |
| champ | `specs/champ.json` | `tools/art/gearlings/champ.py` | `low/tripo-out/gearling-champ-low-f10000-decima-da8438d9/model.glb`, `segment/tripo-out/gearling-champ-segv2d-2-68bb229a/model.glb` |
| boing | `specs/boing.json` | `tools/art/gearlings/boing.py` | `low/tripo-out/gearling-boing-low-f8000-decimat-d149b3e3/model.glb`, `segment/tripo-out/gearling-boing-smartseg2-bbe19c87/seg_model.glb` |
| dandy | `specs/dandy.json` | `tools/art/gearlings/dandy.py` | `low/tripo-out/gearling-dandy-low-f8000-decimat-1e209242/model.glb`, `segment/tripo-out/gearling-dandy-smartseg2-5e37d1c0/seg_model.glb` |
| nugget | `specs/nugget.json` | `tools/art/gearlings/nugget.py` | `low/tripo-out/gearling-nugget-low-f8000-decima-3-34f77e22/model.glb`, `segment/tripo-out/gearling-nugget-smartseg-3-9eef9945/seg_model.glb` |
| zoom | `specs/zoom.json` | `tools/art/gearlings/zoom.py` | `low/tripo-out/gearling-zoom-low-f10000-decimat-2-394e50c3/model.glb`, `segment/tripo-out/gearling-zoom-smartseg1-754789ee/seg_model.glb` |
| wag | `specs/wag.json` | `tools/art/gearlings/wag.py` | `low/tripo-out/gearling-wag-low-f10000-decimate-59e5ac09/model.glb`, `segment/tripo-out/gearling-wag-seg-841aebbe/seg_model.glb` |
| hike | `specs/hike.json` | `tools/art/gearlings/hike.py` | `low/tripo-out/gearling-hike-low-f8000-decimate-7e9fb730/model.glb`, `segment/tripo-out/gearling-hike-smartseg2-ff0900ae/seg_model.glb` |
| tock | `specs/tock.json` | `tools/art/gearlings/tock.py` | `low/tripo-out/gearling-tock-low-f5000-decimate-ccc19d4f/model.glb`, `segment/tripo-out/gearling-tock-segv2-detailed-30a794a1/model.glb` |

## Known issues

Severity as the project uses it: S1 blocks, S2 must be fixed before the milestone ends, S3 can wait. The
review findings' ids are in brackets, for tracking. The lead's calls come first, then what the files still
get wrong.

**The lead's calls**

- **S2, keeping up at a run [MOT2-01]:** the kit has followers keep up with the player at running speed, 3.5 to
  5.0 m/s, and within 3 m of the roost each takes 1.5 s from setting off to landing on its perch. Steps, rocks,
  hops and wheel turns set from `stride_m` can't reach that (see
  [Moving the parts by code](#moving-the-parts-by-code)): at 3.5 to 5.0 m/s Cubby's wheels would turn 3.5 to
  5.0 times a second, Boing would hop 22 to 31 times a second and Nugget rock 117 to 167 times. A faster gait or
  a leap for each Gearling, a top rate with a rule for catching up, or a slower follow is a choice about how
  the game plays, for the lead (and the user, where it changes the kit).
- **S2, the view transform [DC-03]:** `kit/m1-roost.yaml` doesn't name a tone mapping yet. Recommended: name
  Khronos PBR Neutral (three.js `NeutralToneMapping`) next to its list of allowed effects, and have any team
  whose engine lacks it match the check renders; the colours here were tuned under it (see
  [Conventions](#conventions)).
- **S2, the roost frame:** at 3.4 m wide its posts overlap the outer perches and its rails don't sit under the
  rows (see [On the roost](#on-the-roost-perch-size)).
- **S3, the sky the metals are judged under [DC-19]:** the kit's render rig lights the Gearlings with three suns
  and a flat world colour, with no environment map, so the copper, pewter and brass were judged reflecting a
  flat beige, and each engine's own sky will shift them. One shared environment map for every team (the yaml
  allows it), or a named sky, would let Yawn's copper and Hike's pewter be judged again against their
  references.
- **S3, Champ's perched depth [AQ-11, AQ-25]:** 0.331 m (its rockers), over the designs' 0.32 m footprint, so
  its build warns; on the kit's 0.44 m deep perch its nearest part is 5.4 cm inside the edge. Accepting it is the
  lead's call. (The perches themselves are settled: the kit's are now 0.44 m deep and all ten fit; see
  [On the roost](#on-the-roost-perch-size).)
- **S3, Cubby's key from the front [DC-18]:** on its 8 cm (drawn) shank the whole loop stands behind the wheel
  rims, out to 0.217 m behind the axle, so it shows in profile and from behind (`silhouettes-3m.png`, the side
  row; `roost-perch-fit.png`). From straight in front and from the three-quarter front the body and the 0.32 m
  wheels still hide it: to clear the near wheel seen from 35° round, the loop would have to stand about twice as
  far back. Accepting that is the lead's call.
- **S3, the bun's size [MOT-16, MOT2-13]:** the kit doesn't set the real bun's size yet. Every build checks each
  carry spot with two buns, 4 x 2.5 cm and 5.6 x 3.5 cm in the game, through the key's whole turn. The smaller
  one clears all ten in every clip; with the larger one, Wag's head in `bound` comes to 0.95 and Champ's tail in
  `toss` to 1.02 (1 is touching). Once the mission sets the bun, put its size in the specs' `carry_check.buns_cm`
  (or the kit's `CARRY_BUNS_CM`) and rebuild.
- **S3, Wag's carry spot [MOT-20]:** the design has the bun between its shoulders, but the big puppy head covers
  them, so the spot is on the back behind the head, 1.7 cm (drawn) in front of the hips. Both buns stay clear of
  the head at rest and through the trot, tilt, sniff and perch; in `bound` the head's toss at the top of the
  leap just reaches the 5.6 cm bun (0.95, where 1 is touching).
- **S3, Dandy's canopy, stem and feet [DC-02, DC-09, MOT-10, MOT2-05]:** perched, its panels tip 18°, not the
  design's "halfway down": with the deep canopy any more tip covers the eyes from the higher roost camera. Its
  stem is 27.6 cm (drawn) tall against the design's stout one of about 22, so the canopy is about a third of its
  height, against about 44% in the reference. Its feet drag rather than plant (see its section); planting them
  means changing the shuffle, for example shifting the body's roll and bob a quarter cycle against the feet's
  swing, so each foot carries the weight while it sweeps back.
- **S3, Zoom's sail and mast [DC-04, DC-22, AQ-24]:** at rest the sail is edge-on in the straight-front
  silhouette (see [Silhouettes](#silhouettes)). Perched, the mast folds 65°, lying 25° above the hull, and the
  sail swings 90° to the side, so from straight in front against a pale ground the folded sail can read as a
  small flag; swinging it less than 90°, so it lies over the deck (the design's "folded back along its
  hull"), is the open fold-angle call. The mast, its step and the sail stand 1.08 cm (game) to Zoom's right
  of the hull's middle, on Tripo's off-centre mast ring; centring them means covering that ring on the deck.
- **S3, Yawn's face and legs [AQ-24]:** the legs' hinges are centred 0.83 cm (game) to Yawn's right of its face
  and key, as Tripo made the kettle, so from straight in front the face sits a little to Yawn's left of its legs.
  Keeping Tripo's asymmetry or centring the face kit on the legs is the lead's call.
- **S3, the sound ids:** the ids (`sfx.gearling.<slug>.chirp` and the two habit sounds) are not in
  `audio/manifest.yaml` yet: the chirps job wrote the entries for the lead to merge.

**What the files still get wrong** (all S3)

- **Champ's neck, leaves and flanks [AQ-20, AQ-21, DC-20]:** up close, the neck's front seam shows a 1 to 2 mm
  dark ledge, which reads as the carved seam line. The leaf patches keep ghost outlines of Tripo's old leaf
  paint round each sprig and have no normal or metal-roughness map, so up close they read as lighter, smoother
  decals. Star-shaped creases on the flanks show thin inside-out slivers in an editor, and three spots have open
  edges: a 0.5 cm flap below the front-left leaf and two slits about 1 mm long where the mane meets the back of
  the head; they show only as thin red lines in back-face close-ups.
- **Champ's mane and tail [DC-17]:** the mane is rolled ropes and the tail a puffy curl, so they read as piped
  icing more than carved, painted wood; carving them is a new model job.
- **Yawn's cap tip in `wake` [MOT-24, MOT2-10]:** the tip is a rigid part joined to the cap along a seam ring,
  so its flip tilts that ring, one side into the cap and the other off it. The flip is 25°: at the top, for a
  moment, the tip's root goes about 0.3 cm into the cap and the seam opens up to 0.7 cm on the other side,
  which renders from every side don't show. A tip that bends in two segments, or a knit sleeve under the seam,
  would close it.
- **Yawn's hips [MOT-23, AQ-08, MOT2-09]:** as the legs swing ±18°, each hip shows a dark ring and a ragged
  wedge where the leg's top leaves the body, and `leg.L` has a flat olive cap where it enters the body (12
  triangles with no texture area) and a few flipped faces, with a 3 cm hole in the body beside it, seen from
  below. They are mostly hidden under the body from the game's cameras; round hip caps centred on the pivots
  would close them. The cap's tip has a few flipped faces and a shading seam where it meets the cap.
- **Yawn's finish [DC-21]:** on its left side the nightcap's lower edge meets the copper as a ragged edge (the
  reference has a neat rolled brim), the outline at the left cheek is faceted, and the kept Tripo smile is a cut
  slot that up close reads more like an opening than a closed smile (at the roost it reads as a smile).
- **Nugget's face plate [AQ-22]:** sinking the plate into the knit left 22 flipped faces on its rim (1.4 cm²):
  a thin sliver at about 4 o'clock in an editor's back-face view, and a ragged gold fringe outside the rim up
  close, where the knit should roll over it.
- **Wag's finish [DC-14, AQ-09, AQ-16]:** the blue enamel reads a little like vinyl (Tripo's baked roughness,
  about 0.4, with no wear); the outlines of the head, muzzle, ears and legs are faceted, while the ears take 2,677
  of its 10,677 triangles; Tripo's dark crease lines cross the head, and a small dark notch shows where the neck
  enters the body at the front left. Back faces show at the key collar and the hip sockets in an editor; with
  the back-face culling engines use for its single-sided materials, nothing is see-through.
- **Zoom's deck and wheels [DC-11, AQ-10]:** Tripo's black crack lines run across the deck planks, the deck
  renders pale peach against the reference's honey, and the hull's plank seams make a row of 4 to 5 dark
  stripes in profile. The three wheel meshes have a few non-manifold rim edges and flipped faces (tiny dark
  specks at the front hub), and the hull has two 1 cm slits.
- **Tock [DC-13, AQ-07, MOT-14, MOT2-11]:** the flat plate on top of the pendulum rod reads as a little sign more
  than a metronome weight, and a few single Tripo rivets are left low on the back and the left side. The
  wheel-well lining isn't stitched to the shell: a thin sliver shows at the well mouth's right corner up close
  (nothing is see-through with back-face culling). The design's "leans forward to roll and back to stop" has
  no angle, timing or clip yet.
- **Hike's canister [DC-15]:** 17.1 x 19.1 cm drawn against the design's 20 x 22, so its legs look a little
  longer than in the reference; its top edge is soft, its hammered dents read as leather more than pewter, and
  it is darker and more khaki than the reference's light pewter.
- **Boing on the trellis [MOT-15, MOT2-12]:** its personality says it squashes and wobbles a moment before each
  bounce down, one bounce per rung, but no clip shows the descent and there are no squash or wobble values for
  it.
- **Textures and triangles [AQ-16, AQ-17]:** the base-colour atlases are Tripo's own layouts: they keep islands
  for parts the kit replaced and give some parts little texture, worst Wag's module legs (about 5 pixels a
  centimetre, against 12.5 on its body) and Cubby's wheels (about 7, so their hubs look blotchy up close, with a
  light speck about 1 mm across where hub meets tyre at 12 o'clock). Some triangles go where they don't show
  (Wag's ears, Dandy's panels, Zoom's small brass fittings) while some outlines show facets. A fresh unwrap and
  bake, and moving triangles from those parts to the outlines, would even both out.
- **Held channels:** Blender's glTF exporter drops a channel that holds still for a whole clip, so the builders
  gave such channels a small movement of 1° to 4° (Yawn's lids and nod in `snore`, its lids in `lap`, Boing's
  lean in `move` and `boing`; the clip notes say so).

## Renders

The check renders are outside the repo, in `~/ai-runs/gearlings/lineup-3/` (2026-11-02, rendered with
Blender's Khronos PBR Neutral view transform):

- `lineup-rest-front.png`, `lineup-rest-34.png`: the ten in a row at their real sizes, at rest, straight from
  the front (orthographic, against a wall marked every 0.1 m and at the kit's 0.28 m and 0.40 m) and from
  three-quarter front.
- `lineup-perch-front.png`, `lineup-perch-34.png`: the same in the perch pose.
- `silhouettes-3m.png`, `silhouettes-6m.png` (and `silhouettes-6m-x2.png`, doubled): flat black silhouettes at
  screen size from 1 m high at 3 m and 6 m.
- `roost-front-child.png` (from 3 m at a child's eye height), `roost-front-high.png` and `roost-34.png`: the ten
  perched in fill order on placeholder perches of the kit's size, 0.44 x 0.44 m, in front of the Tripo roost
  frame (`old-perch-0.36/` has the same views on the old 0.36 m deep perches).
- `roost-perch-fit.png`: each perch from above (front at the bottom) and from the side (facing left): the old
  0.44 x 0.36 m perch in wood and the kit's 0.44 x 0.44 m perch in orange.
- `measure.json` and `roost-check.json`: the measurements behind the tables here.
