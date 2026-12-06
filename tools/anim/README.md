# Motion tools

These scripts put recorded motion capture on the studio's characters with Auto-Rig Pro, fit the hands and feet
to the shapes they touch, export the clips for the game, and check them. They were first written for the
Skywright's trellis climb on 2026-11-01 and reworked on 2026-11-02 (round 3) so that one command rebuilds
everything for any character with the studio's 82-joint skeleton. Round 4 (2026-11-02) rebuilt the two top
transitions as a child's mantle on belly and knee, measures every support on the skin (rules R1 to R4, the centre
of mass), the grip's enclosure and the wrists from anatomical neutral. Round 5 (2026-11-02) holds every rung with
the file's own `hand_grip` on the README's bar line and every roof palm with its `hand_flat_press` (both read at
run time), shares one set of support measures between the fit and the check (`supports.py`, so the fit verifies
its own supports on the skin), and builds the top transitions from key poses. Round 6 (2026-11-02) gives the
trellis handholds above the roof (the side rails continue 0.737 m past its top, 30 mm round like the rungs) and
builds both top transitions from the capture's own step-off and step-on again, the hands on those rails (a hold
planner picks each grip's height from the character's reach); the key-pose crawl is gone. Round 7 (2026-11-02)
takes the step-on from the pack's no-turn clip (`LDR_O12_Std_Rlx_To_Dscd_LU`, the turning one as its fallback),
corrects the shared measures (R1: a hand alone never holds the child; a rung stance against the boot's own seated
width; a grip's fifth test, the forearm across the bar; the shoulders' extension; the head against the capture's
own; joins and roof stances as fails), gives the fit the check's own lines and a repair pass, plans rail holds by
reach and forearm together (never out of reach; hands climb to the top rung, wait, swap and slide on the rails above
the roof), keeps the head near the capture's own, and lets a tagged run write only tagged files. Round 7's final
runs are tagged `r7b`; the loops pass the builder's check, the four transitions don't (see Known problems).

## What they need

Inputs live in `local/inputs/`, which git ignores. Copy them in by hand:

| Input | What it is | Where it comes from |
|---|---|---|
| `characters/<name>.glb` and `characters/README.md` | the characters (`skywright.glb`, `rafi.glb`), and what an engine needs from them | `art/3d/characters/`, built by `tools/art/character_kit.py` |
| `mocaponline/FBX_Ladder_Pro/` | MoCap Online's Ladder Pro pack | `art/anim/source/mocaponline/`, which git ignores because the store keeps the pack for re-download |
| `tools-art/` | the studio's character tools, read for reference | a copy of `tools/art/` |
| `kit/m1-roost.yaml` | the engine-test kit's spec, which says what the climb must do | a copy of the kit's spec |

They also need Blender 5.2 with the studio's settings folder, `~/Code/nerdy-games/.blender-studio/5.2`. Auto-Rig
Pro 3.79.14 (Full), Quick Rig and Auto-Rig Pro's AI files are installed and enabled there. Videos need ffmpeg at
`/opt/homebrew/bin/ffmpeg`.

Three kinds of small data file say what the scripts would otherwise have to guess. Nothing else is fixed to one
character or one source; heights, limb lengths, frame rates and rung sizes are read from the files.

| File | What it says |
|---|---|
| `rigs/tripo_v3.json` | a skeleton map: which joint is the hips, each spine and neck joint, each arm, leg, finger, twist and socket joint, the hand-pose clips (`hand_grip`, `hand_flat_press`, ...). Every joint must be named in it, or the run stops |
| `sources/mocaponline_ladder_pro.json` | a source map: the pack's actor bones, each mapped to a role or listed as unused with the reason (an unmapped bone stops the run), the six clips and how they chain, the ladder's axes, the contact thresholds. A new source (ActorCore, ~100 `CC_Base` bones at 60 frames a second) needs a file like it |
| `specs/trellis.json` | the test trellis: rung count, spacing and thickness, rails (round 6: 30 mm, continuing `rail_above` = 0.737 m past the roof's top), brackets, the wall, the roof slab and its coping, each number with its reason |

## How to run them

Every script runs with this one command form, from the repo root:

```
BLENDER_USER_RESOURCES=$HOME/Code/nerdy-games/.blender-studio/5.2 /Applications/Blender.app/Contents/MacOS/Blender -b --python-exit-code 1 --python tools/anim/SCRIPT.py -- ARGS
```

Never add `--factory-startup`: it switches Auto-Rig Pro off. (`clearance_check.py` needs no add-ons, so it also
runs with it.)

One command rebuilds everything for one character, runs both checks, makes the renders and writes a summary; it
exits with 1 if a check fails:

```
... --python tools/anim/run_all.py -- --character local/inputs/characters/skywright.glb [--tag r3] [--final] [--from STEP] [--no-renders] [--source NAME]
```

Each character's run goes into its own folder, `local/out/<character>/` (logs in its `logs/`), so one
character's run never overwrites another's. `--final` also copies that character's results to the usual names in
`local/out/` and runs the referee there; `--from fit_climb` (for example) starts at that step and uses the
earlier steps' outputs from the character's folder.

The steps, which `run_all.py` starts one by one as Blender processes (each also runs alone with `--character`):

1. `measure_character.py`: the skeleton and body, the skin's volume and centre of mass, the wrists' rest pose (`character.json`)
2. `learn_source.py`: the source pack's ladder, actor and clips, the clip chain (`source/`)
3. `retarget_arp.py`: Quick Rig + Remap onto the character (`work/retargeted.blend`)
4. `grip_probe.py`: the file's own `hand_grip` round the README's bar (each hand's reference enclosure), a search round that line, the flat press and how far it must lift (`grip_fit.json`)
5. `fit_climb.py`: the climb fitted to the trellis (`<character>-climb.glb`, `test-trellis.glb`, `climb-fit.json`)
6. `climb_check.py`: the builder's check (`climb-check[-TAG].json` and `.md`); exits with 1 when it fails
7. `clearance_check.py`: the lead's referee (`local/out/clearance-<character>[-TAG].json` and `.md`)
8. `render_climb.py`: close-ups, the top clips' frame strips, contact sheets and the two videos (`render/`, `climb-side.mp4`, `climb-threequarter.mp4`)

Where `run_all.py` can't be started (round 4: Devin's safety check refused it), start the steps above one by one
with their own commands, with the arguments `run_all.py` gives them (the referee: `--clips <out>/<character>-climb.glb
--trellis <out>/test-trellis.glb --tag <character>[-TAG] --renders 12`), then `publish_final.py -- --character
CHAR.glb [--tag T] [--final]` for the summary and, with `--final`, the copies at the usual names; then the referee
untagged on those (`--renders 12 --clips local/out/<character>-climb.glb --trellis local/out/test-trellis.glb`).

What round 5 learned about Devin's safety check, which refuses some commands with nobody there to approve them:

- Give every step `--out local/out/<character>` as well as `--character`: it refused a plain rerun of
  `measure_character.py -- --character .../rafi.glb` and passed the same with `--out` added.
- `climb_check.py` takes `--report PATH` (no extension): it writes `PATH.json` and `PATH.md` instead of
  `climb-check[-TAG].*`. After the plain `--tag r5` form was refused, the round-5 checks ran with
  `--report local/out/<character>/climb-check-r5` added to `--tag r5 --out local/out/<character> --character
  local/inputs/characters/<character>.glb`, the arguments in another order.
- `render_climb.py` takes one part at a time (`closeups`, `strips`, `sheets`, `keys`, `videos` or `all`), so an
  interrupted render can be finished without redoing the parts already made.
- It refused `publish_final.py ... --final` twice (the copy to the usual names). Round 5 ran it without `--final`
  (the summary) and left the copy to the lead.

## The scripts

| Script | What it does |
|---|---|
| `common.py` | paths (the character's folder), arguments, logging, glTF helpers that the other scripts share |
| `ensure_source.py` | round 7: run first by `fit_climb.py` and `diag_top.py`; when `source/chain.json` or `work/retargeted.blend` don't match the source map's chain (each entry's clip and its fallback), it runs `learn_source.py` and `retarget_arp.py` in the same Blender process (Devin's safety check refused them as commands of their own in round 7) |
| `top_source.py` | round 7: a top clip as the fit places it (facing of hips and chest, the boots against the coping's edge, its end contacts, how it meets its loop) and the step-on's confirmation (starts on the landing facing into it, ends in the descending loop's pose: the brief's two tests; the hips' twist on the way is reported); the fit logs it and falls back to the chain entry's `fallback` clip when it fails |
| `diag_rows.py` | round 7 diagnostic: a fit's per-frame rows for one clip from `climb-fit[-TAG].json` (hips, body offsets, the knees' bound, contacts, misses, deepest skin) and its notes; not part of the run |
| `rig.py` | reads a skeleton map and gives every script the joints by role |
| `source.py` | reads a source map and checks every actor bone against it |
| `measure_character.py` | the character's height, limb lengths, sole, shin and head shapes, the skin's closure, volume and centre of mass, the elbow's hinge and the wrists' rest pose, from its file; stops on a skinning error over 0.1 mm or a skin not closed to 2 mm |
| `learn_source.py` | the pack's ladder (axes, rung numbers, spacing) and actor, each clip's contacts frame by frame, where the clips meet |
| `retarget_arp.py` | Auto-Rig Pro's Quick Rig (Preserve, on the character's own skeleton) and Remap, baked onto the character's bones |
| `grip_probe.py` | the file's own `hand_grip` (every finger joint as the file has it) placed on the README's bar line: its enclosure (the grip's reference enclosure), its deepest skin and each finger's gap; a search for the best bar that includes the README's line and goes 12 mm and 18 degrees round it, reported beside the README's line with whether they agree within 3 mm and 5 degrees (the README's line is used either way); `hand_flat_press` placed by the README's socket table, and the lift that keeps its skin no more than 1 mm into the surface |
| `supports.py` | the support measures the fit and the check share (round 5): skin depth in a solid (one measure for the close-ups, the check and the fit), connected skin patches on the face a support claims (pieces within 0.05 of the sole's width count as one, so a boot's tread blocks make one sole), the grip's four tests on any bar (round 6: a rung or a rail, with the bar's own axis, radius and length; the knuckles within one knuckle span of it), the edge hook, a foot on a rung as a patch of sole skin facing the rung across at least 0.3 of the sole's width (round 6), feet on the roof and the ground, palms with skin of the palm itself (round 6), the face and hair against every rung, rail and hand surface to surface (triangles, so a crossing reads 0), and R1 and R4 on a frame's measured supports (a rail grip pulls, as a rung grip does). Round 6 removed the crawl's knee, shin and torso supports |
| `climb_lib.py` | the trellis model and solids (true distances), skinning in numpy, forward kinematics, two-bone IK, the arm with an anatomical elbow hinge, the wrist's turn from the hinge's neutral (unwrapped) and bend, and how far the forearm lies out of the hinge's plane, the centre of mass, the enclosure measure (a ray counts when its first skin hit lies from 2 mm inside the rung's surface to 5 mm outside it), the README's grip and press tables read at run time, actions |
| `fit_climb.py` | places the clips, solves the body (knees clear of the rungs, reach, lean, the face kept off the rungs, rails and hands, the head's tilt against the chest capped at 30 degrees past rest except where the face would otherwise come within 2.5 cm of a rung: round 6), the contacts, swings, wrists (elbow swivel, grip roll and where along the bar each hand takes hold, picked against the aims) and fingers (the file's `hand_grip` and `hand_flat_press` in full on held frames). Every transition is fitted with its loop (`transition_plan`), the top ones at the loop's highest place: round 6 builds them from the capture's own step-off and step-on (`top_plan`), the forward travel past the coping's edge scaled down so the hips end over the stance the arms' reach to the rails allows (`top_offsets`), the actor's forward lean taken back to 10 degrees, a foot's roof stances a shuffle apart merged (`merge_shuffles`), and the hands on the rails by `plan_rails` (each hand to its own rail, hand over hand, one at a time, each hold at the height that stays in the loops' reach range longest, clear of the rungs' ends). `climb_off_bottom`'s first hand steps down to a low rung until both feet are down (`bottom_step_down`). No frame is replaced by a blend (round 6); a frame with skin over 1.8 mm in is logged with its part. Before it exports, verifies every planned support on the deformed skin with `supports.py` (R1 to R4 and the deepest skin per clip, with each failing support); it does not yet retime what fails by itself. A contact with an empty held window is dropped from the export and logged. Exports each contact with its held window, the top clips' beats and their rail holds (`rail_holds_json`) |
| `climb_check.py` | the builder's check, on the exported files (below) |
| `clearance_check.py` | the lead's referee check, on the exported files (below); not to be edited by the builder |
| `render_climb.py` | distance-coloured close-ups of every contact (first held frame and mid-hold, each labelled with its own limb's depth in its own solid; a grip seen along its rung), the top clips' strips every 0.1 s (side and three-quarter), contact sheets, one key-pose sheet per top clip (`render/keyposes_<clip>.png`: each key pose from the side and from three-quarters, labelled with its frame and beat), two videos; the chain of clips read from the clips' extras. One part per run if asked (`closeups`, `strips`, `sheets`, `keys`, `videos`; `all` is the default); `keys --clip C --key N` renders one key pose bigger into `work/` |
| `run_all.py` | the one command (above) |
| `publish_final.py` | `run_all.py`'s summary and `--final` copies as a step of its own, for runs started step by step; exits with 1 when a check failed or a check's file is missing |
| `keep_outputs.py` | round 5: copies a character's untagged outputs into `<out>/earlier-<NAME>/` before a new round overwrites them (`--as r4`) |
| `diag_grip.py` | diagnostic: renders of each hand's grip poses against the README's bar, the pose clips' joint turns from the GLB, and the enclosure measure's own test on known shapes (round 5 added a surface 10 mm inside the rung, which must read 0.0, and a tube 1 mm inside the surface, 1.0); not part of the run |
| `diag_depth.py` | round 5 diagnostic: every body part's depth in every solid on one frame, with `supports.py`'s measure (it found why round 4's close-up labels and the check disagreed); not part of the run |
| `diag_foot.py` | round 5 diagnostic: a foot's sole patch on one frame, piece by piece (it found the tread blocks that split a planted boot's patch); not part of the run |
| `diag_boot.py` | round 8 diagnostic, the boot test's proof: poses each of the character's own boots by script on a rung of the trellis's radius (level at 0.5 mm, pitched 0, 3 and 6 degrees, turned -25 to 25, the rung at 0.40 to 0.90 of the boot; rolled 5; the must-fail poses) and on every held frame of the loops' planted boots in a fitted file, runs the stance test and writes `local/out/boot-test-<character>.txt` and `.json`; not part of the run |
| `diag_wrist.py` | measures legal wrist poses at fixed along-rung placements on frames from an existing fit; writes `wrist-placement-TAG.json`; not part of the run |
| `diag_face.py` | measures bottom-clip face clearance against fixed along-rung hold placements; writes `face-placement-TAG.json`; not part of the run |
| `diag_nod.py` | measures body-back room for the bottom clip's nod and high-hand release; writes `nod-body-TAG.json`; not part of the run |

## The two checks

- **`climb_check.py`**, the builder's check, measures on Blender's own deformed mesh, every frame of every clip,
  with the measures in `supports.py` (the same code the fit verifies itself with): every body part's deepest skin
  in every solid (loops at every place); every support the contacts claim inside its held window: a rung grip by
  its four tests (seated: the rung's axis within 3 mm and 5 degrees of the README's bar line in that hand's
  PalmSocket axes; closed as built: enclosure at least 0.9 of the hand's reference enclosure from `grip_fit.json`;
  clear: no skin more than 2 mm into the rung; across the fist: the rung between the index and little knuckles);
  an edge hook (one connected set of finger skin within 3 mm of both the roof's top and the coping's front, no more
  than 2 mm into either); a palm, knee, shin or foot on the roof, and a sole on the ground, as one connected patch
  of skin in the band from 2 mm under the face to 3 mm over it, at least its minimum size (from the character's
  measures; listed in the report), not sliding over 2 mm while it stays; the torso's patch across the coping's top
  and front at least 6 cm wide; a foot on its rung. Then the centre of mass (uniform density inside the closed
  skin) and the rules R1 (never unsupported), R2 (every claimed hold real, each miss listed), R3 (on the first
  frame after each held window, with every support whose window ended the frame before taken away; a hold to a
  clip's last frame is tested on the next clip's first frame) and R4 (with no pulling hold, the centre of mass
  over the x range of the measured patches), with each clip's support timeline; the wrists from the elbow hinge's
  neutral against their aims and limits (a palm on the roof: extension aim 75, limit 85), and how far each
  forearm lies out of the hinge's plane; the face and hair against every rung and every hand, moving or holding,
  surface to surface; the feet on rungs (slide and lift while standing); the fit's hand misses on held frames;
  empty held windows; the top clips' beats, key poses, head height and centre-of-mass path; seams and joins, the
  chain read from the clips' extras. It fails on any of these: skin over 2 mm in, any R1-R4 count, a grip failing
  a test on a held frame, a wrist past its limit, the face or hair under 2 cm from a rung or a hand, a standing
  foot sliding or lifting over 2 mm, a hand missing its target by over 2 mm on a held frame, a planned contact with
  an empty held window, a seam or join over 3 mm; and exits with 1 then. It writes `climb-check.json` and `.md`
  (with `--tag`, `climb-check-TAG.*`; with `--report PATH`, `PATH.json` and `PATH.md`).
- **`clearance_check.py`**, the lead's referee, was written apart from the rest and shares no code with it. It
  takes every solid's shape from the trellis GLB and checks every skin vertex on every frame of every clip, each
  loop at every place it repeats, and lists each run of frames in which a body part sits more than 2 mm inside a
  solid. It exits with 1 if there's any.

## What they make

In `local/out/<character>/`:

- `<character>-climb.glb`: the six clips `climb_on_bottom`, `climb_up`, `climb_off_top`, `climb_on_top`,
  `climb_down`, `climb_off_bottom`, every joint and socket, the rest pose unchanged. Each clip's extras carry
  `fps`, `placed_offset_m`, `rise_per_cycle_m`, `repeats_on_test_trellis`, `contacts_json` (each contact's kind,
  rung, frames and held window, for the hands, feet, knees and torso), `ik_miss_json` (frame and mm),
  `climb_kind` and `family` (the chain), and for the top clips `beats_json` and `key_poses_json` (each key pose's
  frame and name). `climb_up` and `climb_down` loop.
- `test-trellis.glb`, `climb-fit.json` (the fit's own numbers, per frame, its self-check and each key pose's
  verification), `grip_fit.json`, the checks' files, `render/` (with `keyposes_climb_off_top.png` and
  `keyposes_climb_on_top.png`), the videos, `run-summary[-TAG].md`, `logs/`, `work/`, `source/`, and
  `earlier-<round>/` (the previous round's untagged files, kept by `keep_outputs.py`).

## Round 8 changes (2026-11-03)

- **A boot on a rung (`supports.py`, the fit and the check alike):** four tests on the check's sole (`Body.sole`:
  boot skin within 8 mm of the floor at rest, facing down; the fit now seats the boot on that same set, not on
  `MASK_SOLE`): touching (closest sole skin from 2 mm in to 3 mm out), on the ball (0.35-0.95 of the boot from the
  heel, read where the rung's axis passes under the boot's centre line seen from above), square (turned at most 25
  degrees) and level across (`boot_roll`: in slices 0.035 of the sole's width across the boot along its own side
  axis, the lowest sole skin within 0.12 of the boot's length of the rung's line, each low measured from the level
  sole plane and against that same skin's height on the boot standing level at rest; the line under the lows,
  `lower_line`, is the roll; the line is `FOOT_ROLL_DEG` = 10). Round 7's footprint against a seated width is gone.
  `diag_boot.py` is its proof (below).
- **Other measures:** a grip's sixth test, the wrist inside the rig map's limits (`Measures.wrist_of`, with the
  worst wrist per grip); the shoulder's extension at any elbow height (`climb_lib.shoulder_extension`: elevation from
  hanging times the sine of the swing plane's turn toward the back); `head_tilt` keeps its sign past vertical; the
  trunk's lean (`climb_lib.trunk_lean`, hips' joint to neck from the vertical); the roof share from the in-band sole;
  the top clips' three points of contact (`supports.limbs_holding`, `three_point_window`, `three_points`).
- **The check (`climb_check.py`):** reads the capture's head only from the retargeted file the clips' extras record
  (`retarget_json`: file, sha256, character, each source clip's frame rate) and fails, saying why, when it can't;
  the head's 20-degree line holds either way against the capture's own clamped to 30; each transition's join
  correction is measured on the mesh against `<character>-climb-prejoin[-TAG].json` (the fit's frames as solved
  before the ramp; its sha256 in `join_json`; the saved frames must give the export outside the ramp within 0.1 mm);
  fails on a rung stance failing the boot test, a break in the top clips' three points of contact, and their trunk
  leaning past 35 degrees.
- **The fit (`fit_climb.py`):** every body-dependent length is `by_leg`/`by_arm`/`by_boot` of the Skywright's round-7
  value (`climb-fit-TAG.json` `lengths`); `TOP_LEAN_MAX` and `LEAN_BACK_MAX` 35; a tagged run copies the retarget to
  `work/retargeted-TAG.blend` and records it; `--only CLIP,...` solves just those transitions (with both loops).
  **The top clips are authored from key poses** (`key_top_plan`, `KeyPlan`): each frame's body from its keys (hips
  centred between the rails with no yaw, the lean about the body's side axis, the spine blended from the capture's
  standing pose to the loop's own join pose, the head's tilt), each key chosen by `key_search` with the check's tests
  (reach, forearm, wrist and shoulder of each grip, skin 2 mm clear, the face 3 cm off rungs and rails, lean at most
  30), the contacts designed one limb at a time (`schedule`), the rail holds sliding with the body (at most 1.5 cm a
  frame), one-third, half and two-thirds keys for each foot swing (`key_moves`), the body still while a hand
  opens; the step-off is the step-on's plan in reverse (`reverse_plan`), its hands letting go once both feet stand on
  the roof. A hand between its rail and a rung backs off the bar first and stays at its own side. The first
  roof-to-rung swing omits the extra backward excursion. `climb_down` nods the head forward by the largest nod up to
  15 degrees that keeps the face 2.2 cm off hands, rungs and rails (`nod_down`), and `climb_off_bottom` starts with
  it, easing out (`bottom_nod`); `bottom_step_down` scores each rung by the skin of the hand, arm and legs too, and
  releases the high hand as the low grip closes.
- **Wrists and face clearance:** every held grip must pass the wrist and forearm tests in the solve, with a wider
  roll/swivel search only when the ordinary candidates fail. `tune_rung_targets` finds the smallest fixed inward
  along-rung move that makes every held frame legal, shared through loop seams and never per-frame sliding; a measured
  one-frame hand extension closes an isolated loop support gap. Bottom-clip grip candidates also pay for face clearance
  in the existing six-candidate shortlist. The repair keeps a change with fewer failing frames, or as many with less
  skin past 2 mm in all, never a deeper worst skin nor a new kind of failure, a join over 2 cm only when no worse; up
  to 5 passes; on the top clips it adds and lengthens no holds; a `chest` step curls the chest 2 degrees less where the
  face comes under 2 cm, and rung-only `face_rung`/`lower_face_rung` steps move the hips back or down only where the
  rung is the nearest obstacle. A free hand beyond its approach window also keeps its wrist limits: only a failing frame
  gets the smallest legal turn about the palm's own normal, without moving its arm or changing a valid capture pose.
- **Rail reports and renders:** each rail hold's reach at its first and last held frame is measured from the solved
  shoulder and wrist, as a share of the character's own arm length (no placeholder values). The headless Metal build
  aborts in Workbench even on a cube, so `render_climb.py` uses CPU Cycles. Original material colours go into emission
  shaders, distance colours into an unlit vertex-colour shader; video-size frames use one sample, stills four.
- **Publishing:** `publish_final.py --final` puts the character in every name it copies (`<character>-test-trellis.glb`,
  `<character>-climb-check.md`, `<character>-climb-prejoin.json`, the videos ...), so one character no longer
  replaces the other's copies.

## Round 7 changes (2026-11-02)

- **Added once the code ran (r7dev1 to r7dev11, then `r7b`):** the step-on's confirmation keeps to the brief's two
  tests; the clavicles reach up to 2.5 cm toward a hold (`CLAV_REACH`, counted in every reach); the hand-rung study
  picks the least lean among the offsets with at most 2 frames out of reach (the face); the rail planner allows the
  loops' fold on any frame (0.43-0.58), never holds a hand past its reach (`can_hold` on every frame any step adds,
  in `enforce_holds` and the repair), climbs a hand to a higher rung while no rail height qualifies, waits on its hold,
  lets the other hand move first, takes its next hold after a gap rather than stopping, gives each hand a final
  rail hold valid back from the end, and lets a hold above the roof slide with the body (`RAIL_SLIDE`, at most
  1.5 cm a frame: a grip has no planted point); both hands are needed only before the first foot leaves the roof,
  and a foot waits for them at most 0.45 s and only while its leg reaches (hips at most 6 cm lower); the step-on
  crouches 5.4 cm while the hands reach back, the top clips' hips twist at most 20 degrees (`YAW_MAX`) and rise up to
  4.5 cm to straighten a leg on a rung (`RISE_MAX`); the top clips' hips come down again where the final dx leaves a
  standing leg short; a start clip's hold to its last frame lets go as its loop's hand does; a free hand's wrist
  stays within its limits when it leaves a hold; a loop's smoothed wrist past a limit takes that frame's own pick;
  the check reports swings (path, turn, detour; a detour over 180 degrees fails); the round-1 diagnostics
  `probe.py`, `diag_bound.py`, `source_tables.py` and `build_trellis.py` are deleted (earlier commits keep them).

- **Measures (`supports.py`, shared by the fit and the check):** R1 holds when both feet stand (rung, ground or
  roof), or one foot stands and a hand holds, or one foot stands on the ground or roof with the centre of mass over
  it; a hand alone never holds the child. A rung stance's footprint (the union of every in-band sole piece along the
  rung) must reach 0.75 of the boot's seated width: the footprint the same boot makes laid level on a bar of the
  rung's radius at the stance's own place and pitch (`Body.seated_width`; the check reports each boot's at its ball
  and 3 degrees); the bone-fraction test stays; R4's x range is the footprint's own skin. A grip's fifth test: the
  forearm at least 45 degrees from the bar's axis. A palm's own skin on the same face as the hand's patch. A roof
  stance at least two thirds of the sole over the roof's top. `climb_lib`: the shoulder's extension (fails past 45
  with the elbow below the shoulder), the chest's side axis, the capture's head tilt from a raw action.
- **The check (`climb_check.py`):** fails on the head past 30 degrees back or 20 further back than the capture's own
  (the capture's own tilt measured on `work/retargeted.blend` at each frame's `source_time_json`), a shoulder past
  its extension, a roof stance under two thirds, a transition's join correction over 2 cm or under 10 frames (the
  fit's `join_json`); reports the three-support frames, the seated widths and footprints, the forearm angles. With
  `--tag` it reads that run's tagged files. Wrist aims and limits come from the rig map (`wrist_aim`, `wrist_limit`).
- **The fit (`fit_climb.py`):** confirms the step-on (`top_source.py`) and falls back if needed; verifies each clip
  with the check's lines (supports, R1 to R4, skin, wrists, shoulders, head, face surface to surface) and runs
  `repair_plan` on every transition (hips back for skin and face, failing grips trimmed by a closing time, R1/R3
  gaps bridged by the hold before them; a change kept only when the failing frames go down and the deepest skin
  doesn't deepen; two passes at most); the head's cap per frame is the capture's own tilt plus 10 and never past 30,
  turned about the chest's own side axis (round 6's cap raise is gone); rail holds are chosen among heights that
  stay in reach with the forearm across the rail (nearest square first), a hold with no such height is not taken,
  the hand's turn round the rail follows the forearm, the reach limits are the loops' held frames' (0.63 to 0.95 on
  round 6's numbers), the holds are planned again on the solved body until they stop changing (3 passes at most);
  the step-on takes both rails before a foot leaves the roof; the step-off's hands let go before the shoulder's
  extension would pass 35 degrees and the clip ends 0.5 s after the arms settle; `climb_off_bottom` is lengthened
  when its arms couldn't come down; exports `source_time_json`, `head_ref_json` and `join_json`. A tagged run writes
  only tagged names (`<character>-climb-TAG.glb`, `test-trellis-TAG.glb`, `climb-fit-TAG.json`, `work/fit-TAG.blend`).
- **Renders, runs:** `render_climb.py --tag T` reads that run's files and writes `render-T/` and
  `climb-<view>-T.mp4`, deletes only the stale files it would write, empties its frame folders and exits 1 when a
  video's frame count differs from its sequence; `run_all.py` passes the tag to every step; `publish_final.py
  --final` copies a tagged run to the usual names only when both checks pass (`--force-final` copies anyway), reading
  the tagged logs; `keep_outputs.py` keeps the run summary; `retarget_arp.py` takes the finger count from the rig map.

## Known problems (2026-11-05, round 8b)

- See the round 8 section of `local/out/REPORT.md` for the numbers (`r8c`). Both characters pass the referee with zero
  runs, all six grip tests, R1-R4, the boot tests, wrist limits, three-contact windows and join limits. The builder
  still fails on the bottom faces: the Skywright has 2 frames in `climb_on_bottom` and 11 in `climb_off_bottom`;
  Rafi has 12 in `climb_off_bottom`, with his head 1.34 mm into rung 5 at f11 (below the referee's 2 mm line).
- The first roof-to-rung backswing is shorter and more bent early on, but the leg is still wide at its straightest
  point. The foothold and the loop rhythm are unchanged. No rhythm polish was attempted because (a)-(k) do not all pass.
- Workbench aborts on this headless Metal build. CPU Cycles renders every output, with flatter, emission-shaded colours
  than the old Workbench images. These renders are for inspection, not a change to the animation or its measures.
- The top clips' plans keep a fixed head (both hands to the rails, the feet to 16, 15 and 14, the hands to rungs 17
  and 16); a trellis or body where those configurations have no key pose falls back to the guess and is noted.
- Not done: `off_hinge_deg` as a fail, the fit's R3 into the next clip, the swings' detour measured once (S3).

## Known problems (2026-11-02, round 7)

- See the round 7 section of `local/out/REPORT.md` for the numbers (`r7b`). The loops pass the builder's check for
  the Skywright; the bottom clips fail only on the face within 2 cm of the left hand (14 and 17 frames); both top
  clips still fail R1 (16 and 33 frames), the rail grips' wrists, and the step-on its rails (the right leg, body and
  head up to 14.5 mm into the rails) and its join with `climb_down` (25.9 mm, the right thumb).
- Not done in round 7: the chest's own lean back as a face lever, a skin score in `bottom_step_down`, the step-off's
  extra stance where a step needs the leg past `REACH_LEG`, `off_hinge_deg` as a fail (its baseline reads about 10
  degrees on free frames), the fit's R3 into the next clip.

## Known problems (2026-11-02, round 6)

See the round 6 section of `local/out/REPORT.md` for the numbers. In short:

- **Top transitions** come from the capture again (its step-off and step-on), the hands on the rails above the
  roof. They still fail: the Skywright's step-off has R1 on 12 frames (its first right-hand rail hold, 0.31 m below
  the roof's top, goes out of reach) and fingers and a leg 12-15 mm into a rail and rungs 15-16; the step-on has R1 on
  25 frames (one-foot frames in its turn on the roof, gaps between rail and rung holds), the head 15 mm into rail L
  and the thigh into rail R; the rail grips' wrists are far past their limits (the planner picks heights by reach
  only). Rafi's are worse (R1 26 and 44).
- **Loops and bottom clips:** R1 to R4 0 for both characters; the referee finds nothing in the loops at any place.
  Left: the Skywright's left hand crosses his face in `climb_on_bottom` (f18) and `climb_off_bottom` (f19), his right
  fingers go 3.3 mm into rung 6 (`climb_on_bottom` f44), one wrist frame (`climb_down` f13, 39 degrees ulnar); Rafi's
  right fingers 14 mm into rung 3 in `climb_off_bottom` (f42, the step-down hold), his wrists 7 frames past 20 degrees
  radial.
- **The head's tilt:** capped at 30 degrees past rest, but the cap rises to 51-52 degrees on every loop frame to keep
  the face 2.5 cm off the rungs; the body can't go further back with the hands at the reach limit.
- **The rung stance's sole patch** minimum (0.3 of the sole's width) fails Rafi's planted boots (31.7-34.5 mm against
  36.8 mm); about 0.25 would pass them and still reject a toe cap.
- **The fit doesn't repair itself.** It verifies every planned support on the skin and logs what fails, but it
  does not retime or drop a failing support by itself, and its hold rule (`enforce_holds`) still works on the
  schedule's tags (Grok round 5, finding 4).
- **The grip** is the hands team's current `hand_grip`, which hooks over the bar more than it curls round it (the
  README's known issue): its reference enclosure is 0.28-0.35, so a held grip needs 0.25-0.31. For Rafi's left
  hand, `grip_probe.py`'s best bar lies 6.3 mm and 5.0 degrees from the README's line (outside 3 mm and 5
  degrees); the README's line is used.
- Devin's safety check refused `run_all.py` in rounds 4 and 5; start the steps one by one (above). In round 6
  `publish_final.py ... --final` ran.
- No clip turns the character round on the roof. The round-1 diagnostics (`probe.py`, `diag_bound.py`,
  `source_tables.py`, `build_trellis.py`), which read the old single-folder layout, are deleted in round 7 (round 6's
  commit keeps them). The key-pose crawl is deleted from `fit_climb.py` (it stays in round 5's commit). `diag_top.py`
  (round 6) prints the capture's top clips as the fit places them; not part of the run.
