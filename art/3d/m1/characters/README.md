# M1 characters and creatures

The thirteen characters and creatures every M1 engine build uses: the Skywright, Tassel, Rafi and the ten
Gearlings. They are put together from what already existed, as the lead's ruling M12 says ("exported from what
exists, as it is"), then checked and listed. Nothing in them was fixed. Their known flaws are listed, one line
each, in `characters.json`, which is the full record of every file: its sources and how it was made, its clips
(length, whether it loops), its sockets and marked nodes, its size, what the checks found and its known flaws.

The spec they answer to is the kit 0.12.0 (`~/ai-runs/m1-min/kit-0.12.0/m1-roost.yaml`: `assets.list`,
`assets.details`), as cut by the rulings (`~/ai-runs/m1-min/rulings.md`).

## The files

| File | Spec id | What it is | Made from | Height | Clips | Triangles | Bytes |
|---|---|---|---|---|---|---|---|
| `skywright.glb` | skywright | the player | hands fix 5's newest Skywright, plus the motion proof's six trellis climb clips (round 8b), assembled here | 1.25 m | 22 | 20,039 | 42,680,044 |
| `tassel.glb` | tassel | the companion | `art/3d/tassel/tassel.glb`, copied unchanged | 0.136 m (the bead 0.097 m) | 5 | 59,423 | 9,444,280 |
| `rafi.glb` | rafi | the roost keeper with his chalk tally | hands fix 5's Rafi, copied unchanged | 1.10 m | 23 | 19,665 | 40,279,732 |
| `cubby.glb` | gearling.01 | Cubby | `art/3d/gearlings/cubby.glb`, copied unchanged | 0.320 m | 9 | 19,380 | 3,831,052 |
| `yawn.glb` | gearling.02 | Yawn | `art/3d/gearlings/yawn.glb`, copied unchanged | 0.367 m | 11 | 25,212 | 3,874,964 |
| `champ.glb` | gearling.03 | Champ | `art/3d/gearlings/champ.glb`, copied unchanged | 0.334 m | 10 | 26,784 | 10,469,976 |
| `boing.glb` | gearling.04 | Boing | `art/3d/gearlings/boing.glb`, copied unchanged | 0.398 m (body 0.335) | 9 | 13,174 | 5,463,532 |
| `dandy.glb` | gearling.05 | Dandy | `art/3d/gearlings/dandy.glb`, copied unchanged | 0.372 m (body 0.323) | 8 | 11,500 | 5,721,816 |
| `nugget.glb` | gearling.06 | Nugget | `art/3d/gearlings/nugget.glb`, copied unchanged | 0.318 m | 9 | 10,330 | 5,417,316 |
| `zoom.glb` | gearling.07 | Zoom | `art/3d/gearlings/zoom.glb`, copied unchanged | 0.368 m | 9 | 11,458 | 5,030,660 |
| `wag.glb` | gearling.08 | Wag | `art/3d/gearlings/wag.glb`, copied unchanged | 0.321 m | 9 | 10,677 | 4,600,296 |
| `hike.glb` | gearling.09 | Hike | `art/3d/gearlings/hike.glb`, copied unchanged | 0.400 m (body 0.352) | 8 | 8,244 | 4,210,016 |
| `tock.glb` | gearling.10 | Tock | `art/3d/gearlings/tock.glb`, copied unchanged | 0.372 m (body 0.336) | 9 | 8,035 | 4,246,344 |

Heights are the whole file at rest, keys included; "body" is the Gearling without its key. The people's skins have
82 joints (finger bones, a PalmSocket and a PinchSocket in each hand); Tassel's tail has a chain of 21; the Gearlings
have no skin, each part being its own node that code moves. Every copy has the same bytes as its source
(`characters.json`, `source.copied_unchanged`).

Also here: `sheets/` (29 contact sheets, every clip of every file, rendered by Blender in the background),
`checks/` (what every check found, below), `characters.json` and this README. The scripts that made and checked all
of it are in `tools/art/m1/characters/`.

## How each was made

**The Skywright** (`tools/art/m1/characters/assemble_skywright.py`, its log `checks/skywright-assembly.json`).
Ruling M12 names its parts: hands fix 5's newest file (`~/ai-runs/hands/fix-5/r6/final7/sky_final7.glb`, the
same bytes as `art/3d/characters/skywright.glb`), the trellis climb clips from the motion proof's round 8b
(`~/Code/nerdy-games/.helpers/motion-proof/local/out/skywright-climb.glb`, its final tag r8c) and Tripo's ledge
climb as the stand-in mantle. The script first compared the two skeletons: the same 82 joints, order and parents,
rest poses within 0.044 mm and 0.0007 degrees and bind matrices within 0.057 mm, inside the brief's 0.1 mm and
0.01 degrees. So the six climb clips (`climb_on_bottom`, `climb_up`, `climb_off_top`, `climb_on_top`,
`climb_down`, `climb_off_bottom`) were copied onto the newest file's rig byte for byte, extras and all. The newest
file's clip `climb` (Tripo's ledge climb) was renamed `mantle`, keys untouched. The file had no marked nodes, so
the script added the 32 the spec asks for, `vis.00` to `vis.31` (head 5, neck 1, torso 8, arms 8, legs 10): empty
nodes, each a child of a bone and placed on an outside skin vertex of its body part, the vertex and bone pair that
stays closest to the skin over every frame of every clip. Everything else is the newest file's to the byte, and
the script checked that after writing.

**Rafi** is hands fix 5's `rafi_final7.glb` (the same bytes as `art/3d/characters/rafi.glb`), copied unchanged.

**Tassel** is `art/3d/tassel/tassel.glb`, copied unchanged: built by `tools/art/tassel_kit.py` in the Tassel
run's fix round 4, step fix-2 (2026-11-05, 21:00), the same bytes its round-3 critics judged. The run's next step,
fix-3, was cut off and left only an empty folder, so this is its last good build. It loads whole and its contact
sheet looks right.

**The Gearlings** are `art/3d/gearlings/*.glb`, copied unchanged. `tools/art/gearling_kit.py` built each from its
spec (`art/3d/gearlings/specs/`) and module (`tools/art/gearlings/`) in the Gearlings polish run, which then
paused: Cubby, Yawn and Boing in their own polish steps, Champ in its polish round 3, the other six in the run's
motion step (2026-11-02). Two notes:
- **Champ** is the build of 2026-11-05 22:37 (0 errors, 3 warnings), the same bytes as the file its round 3
  checked. Its spec and module were changed at 00:30 on 2026-11-06 and a new build was started, but it was cut off
  before it wrote anything, so the repo's source no longer rebuilds this file. Round 3 left no report, so the
  round-4 findings that were open on Champ are listed as not re-checked.
- **Cubby**'s spec notes were edited after its build; its polish report says a rebuild after the last edits gave
  the same bytes, since the notes are not in the file.

## Axes and sizes

- Metres, glTF's +Y up.
- **The Skywright and Rafi face +X at rest**, not glTF's +Z: in the kit's terms a facing of 90 degrees. Their left
  is -Z and their right +Z, and the origin is on the floor under them at rest. Code turns them to face their way.
- **Tassel** looks along +Z, with +X its own left; its origin is the bead's centre.
- **The Gearlings** face +Z, with +X their own left; the root node, named after the id, stands at the floor centre.
- Sizes against the spec (`assets.details.sizes`): the Skywright 1.25 m and Rafi 1.10 m, as built; every Gearling
  within 0.28 to 0.40 m tall and 0.36 m wide. Tassel's bead is 0.097 m across (about 0.1 m, apple-sized), but its
  tail is 0.30 m from the stem's mouth to its tip (0.2993 m measured), where the kit 0.12.0 says "a tail about 0.5 m
  long". The 0.3 m is the Tassel run's ruling 1; its README leaves the kit's text to the lead. Neither is changed
  here.

## Clips

`characters.json` gives every clip's length, keys, key rate and interpolation and whether it loops, measured on
the files (`checks/clips.json`, made by `clip_report.py`). A clip **loops** when every drawn vertex, skin included,
is within 1 mm at its last moment of where it was at its first. Where a part fails that but still ends on its own
shape (a key turned half a turn, a wheel), the clip is marked **loops_in_shape**: that sees shape only, not texture.
For clips that travel, the loop is also measured with the root part's travel taken out (the people's Hip, the
others' body).

- **The Skywright:** walk, run, idle, push and the eight held hand poses loop. jump, fall, turn and the climb's
  four on and off clips are one-shots. `climb_up` and `climb_down` loop once their 0.42 m rise or drop per cycle
  (two rungs) is taken out: the game repeats them. The climb goes `climb_on_bottom`, then `climb_up` repeated, then
  `climb_off_top`; and back down `climb_on_top`, `climb_down` repeated, `climb_off_bottom`. `mantle` (Tripo's ledge
  climb) rises 1.36 m and moves 0.82 m forward onto a 1.335 m ledge; the game follows its root motion.
- **Rafi:** his three chalk gestures start and end on the first frame of `idle`; most of his clips loop, while
  `greet_01`, `jump` and `turn` are one-shots.
- **Tassel:** five reference clips (engines move its parts by code). `point` is a one-shot; `happy_wiggle` and
  `blink` say `loop: false` in their extras though their first and last poses match.
- **The Gearlings:** each file's extras mark its clips as reference only, with their own loop flags; Cubby's
  `turn_on_spot` and six of Boing's clips loop in shape only.
- How the Skywright's verbs map to clips (the spec's `player.verbs`): walk and run → `walk`, `run`; jump → `jump`;
  auto-mantle → `mantle`; climb → the six climb clips; push → `push`; call Tassel has no clip. Rafi's part (ruling
  M3): `idle`, `chalk_mark` (one tally mark), `chalk_cross` (the stroke across four that makes five), `chalk_write`
  (the number underneath) and `cheer`.

**Rafi's chalk** has no mesh in the file, where the spec's list says "a piece of chalk in his hand". The characters
README describes it as a stick 1 cm thick and 6 cm long that the game draws on `R_PinchSocket` between each chalk
clip's `chalk_show_s` and `chalk_hide_s`, and in the tray otherwise; the clips' extras give the times and the
board's and tray's places (in Blender's axes: glTF (x, y, z) = Blender (x, z, -y)). Measured on this file with that
stick: the pinch pads stay within -0.52 to +0.58 mm of its surface, and its end stays 0.35 mm from the board's plane
(glTF x = 0.291 m) from `chalk_touch_s` to `chalk_lift_s` in all three clips. `chalk_write` writes a small 3; the
number under the tally follows roost-core's count (ruling M3), so other numbers have no strokes of their own.

## Sockets and marked nodes

- The people: `L_PalmSocket`, `R_PalmSocket`, `L_PinchSocket` and `R_PinchSocket`, bones under each hand, with
  their rest places and axes in `characters.json`.
- The Skywright: `vis.00` to `vis.31` for the camera test. Each rides one bone, while the skin around it blends
  several, so in motion some leave the skin point they were placed on: up to 47 mm at the waist and 32 mm at the
  shoulders; 16 of the 32 stay within 5 mm.
- Tassel and the Gearlings: their part nodes (eyes, lids, key, wheels, legs, carry-spot, chirp, collision and the
  rest) with their parents and rest places in `characters.json`. The Gearlings' root extras (motion family,
  personality, perch pose, sizes and the rest) are not repeated there; `kit/assets/manifest.json`, the lead's file,
  repeats them for engines whose importers drop glTF extras.

## The checks

Run from the `aetherwild` folder: `zsh tools/art/m1/characters/check_all.sh WORK_DIR [validate] [khronos]
[blender] [feet] [climb] [clips] [manifest]`. WORK_DIR takes the in-between files; with no stage named, all run.
Blender runs only in the background.

| Check | What it found |
|---|---|
| `gltf_validate.py`, a reader written against the glTF 2.0 spec (`checks/validate.json`) | 13 of 13 valid; no NaN or infinite value; every animation channel on a node that exists |
| The Khronos glTF-Validator (`checks/khronos.json`) | 0 errors in all 13. The two people have 2 warnings each: no tangents, so engines generate them for the normal map, and the skinned mesh is a child of the Armature node. The rest have none |
| Blender 5.2's glTF importer and playback (`checks/blender/`) | every file imports whole: every node made, every clip an action, the people's 82 bones matching their joints. Its playback matches the spec's within 0.004 mm at the joints and 0.0043 mm on the skin. One importer quirk: it places the bone-parented `vis` nodes 9 to 32 mm off under the scaled armature; glTF-Transform and `gltf_io.py` agree on their true places, so the file is right |
| glTF-Transform 4.5.1's node positions against `gltf_io.py`'s | within 0.00016 mm in every file |
| Contact sheets (`sheets/`) | 29 sheets, every clip of every file; looked at, tile by tile |
| The studio foot check, `tools/art/foot_check.py` 1.8, run as the feet run ran it (`checks/feet/`) | the Skywright S1 208, S2 46, S3 210; Rafi S1 248, S2 73, S3 358 (below) |
| The motion proof's clearance referee, 2 mm (`checks/climb/`) | pass on the Skywright's climb clips here and on round 8b's own published file: on no frame is skin more than 2 mm inside the trellis or another solid; the largest vertex jump is 0.002 and 0.001 mm at the two loops' seams and 0.0 mm at the four joins. `clearance-m1.json`'s clips path is the scratch copy `climb_only.py` made of this file's climb clips |
| `clip_report.py` (`checks/clips.json`) | the clips, sizes, sockets, Rafi's chalk, the mantle's travel and the vis nodes, as above |

## Known flaws

`characters.json` lists 179 lines, each with the report it comes from and its severity where that report gives one
(S1 blocks, S2 must be fixed before the milestone ends, S3 can wait). They come from the paused runs' last reports
and critiques: hands review 6 and the characters README, the motion proof's round 8b report, the feet run's
integration notes and its fix-6 foot checks, the Tassel run's round-3 critics and README, and the Gearlings' open
findings with the polish run's reports. A few are this folder's own measures. None is fixed, as M12 and the rulings'
first principle say. The main ones:

- **The climb's bottom clips:** the motion proof's own builder check still fails its face line in `climb_on_bottom`
  (the left hand 19.4 mm from the face) and `climb_off_bottom` (the left hand crossing it at f18); round 8b
  published the files with `--force-final`.
- **The feet:** the feet run's fixes are not in these files. Its notes give them as changes to
  `tools/art/character_kit.py` for the lead to make once the hands workflow is done. With them its own foot check
  read S1 0; without them, on its builds, S1 198 (Skywright) and 214 (Rafi), close to the 208 and 248 measured here.
- **The hands:** two S2s are open on the Skywright: `hand_grip` holds the 3 cm bar as a hook (the lead's call), and
  in the fall his right thumb rests 7.6 to 22.8 mm off his left sleeve.
- **Tassel:** one S1 and four S2s, among them the tail held toward a goal ahead reading sideways from every play
  camera, which its README leaves for the lead.
- **The Gearlings:** the kit names no one tone mapping or environment (DC-03, S2), and the stride rule asks more
  steps a second at a walk than the seven without wheels can show (MOT2-01, S2).

Two stale texts outside this folder are listed, not changed: the Gearlings README's row for Yawn (0.276 x 0.332 m
at rest, where the file is 0.281 x 0.309 m) and its known issues from before the polish, and its line "That works
at a walk.".

## Not yet

- These are the source files: the textures are PNG and JPEG, not KTX2, and the meshes are not meshopt-compressed.
  Ruling M12 puts every shared asset through the web export tool once fix 6b lands, which is a later step. The
  compressed sizes the spec's `assets.file_sizes` asks for come then.
- `kit/assets/manifest.json` is the lead's file and is not written here; `characters.json` is its input.
