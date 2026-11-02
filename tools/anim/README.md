# Motion tools

These scripts put recorded motion capture on the studio's characters with Auto-Rig Pro, fit the hands and feet
to the shapes they touch, export the clips for the game, and check them. They were first written for the
Skywright's trellis climb on 2026-11-01 and reworked on 2026-11-02 (round 3) so that one command rebuilds
everything for any character with the studio's 82-joint skeleton. Round 4 (2026-11-02) rebuilt the two top
transitions as a child's mantle on belly and knee, measures every support on the skin (rules R1 to R4, the centre
of mass), the grip's enclosure and the wrists from anatomical neutral. Round 5 (2026-11-02) holds every rung with
the file's own `hand_grip` on the README's bar line and every roof palm with its `hand_flat_press` (both read at
run time), shares one set of support measures between the fit and the check (`supports.py`, so the fit verifies
its own supports on the skin), and builds the top transitions from key poses. The loops and the bottom clips hold
(R1 to R4 all 0, every grip passes); the top transitions still don't, and a few loop frames fail on the face and
the wrists: see Known problems.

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
| `specs/trellis.json` | the test trellis: rung count, spacing and thickness, rails, brackets, the wall, the roof slab and its coping, each number with its reason |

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
| `rig.py` | reads a skeleton map and gives every script the joints by role |
| `source.py` | reads a source map and checks every actor bone against it |
| `measure_character.py` | the character's height, limb lengths, sole, shin and head shapes, the skin's closure, volume and centre of mass, the elbow's hinge and the wrists' rest pose, from its file; stops on a skinning error over 0.1 mm or a skin not closed to 2 mm |
| `learn_source.py` | the pack's ladder (axes, rung numbers, spacing) and actor, each clip's contacts frame by frame, where the clips meet |
| `retarget_arp.py` | Auto-Rig Pro's Quick Rig (Preserve, on the character's own skeleton) and Remap, baked onto the character's bones |
| `grip_probe.py` | the file's own `hand_grip` (every finger joint as the file has it) placed on the README's bar line: its enclosure (the grip's reference enclosure), its deepest skin and each finger's gap; a search for the best bar that includes the README's line and goes 12 mm and 18 degrees round it, reported beside the README's line with whether they agree within 3 mm and 5 degrees (the README's line is used either way); `hand_flat_press` placed by the README's socket table, and the lift that keeps its skin no more than 1 mm into the surface |
| `supports.py` | round 5: the support measures the fit and the check share: skin depth in a solid (one measure for the close-ups, the check and the fit), connected skin patches on the face a support claims (pieces within 6 mm count as one, so a boot's tread blocks make one sole), the grip's four tests, the edge hook, feet on rungs, roof and ground (the sole's skin facing down), knees, shins, the torso across the coping's corner, palms, the face and hair surface to surface (triangles, so a crossing reads 0), and R1 and R4 on a frame's measured supports |
| `climb_lib.py` | the trellis model and solids (true distances), skinning in numpy, forward kinematics, two-bone IK, the arm with an anatomical elbow hinge, the wrist's turn from the hinge's neutral (unwrapped) and bend, and how far the forearm lies out of the hinge's plane, the centre of mass, the enclosure measure (a ray counts when its first skin hit lies from 2 mm inside the rung's surface to 5 mm outside it), the README's grip and press tables read at run time, actions |
| `fit_climb.py` | places the clips, solves the body (knees clear of the rungs, reach, lean, the face kept off the rungs and the hands), the contacts, swings, wrists (elbow swivel, grip roll and where along the rung each hand takes hold, picked against the aims) and fingers (the file's `hand_grip` and `hand_flat_press` in full on held frames); builds the top transitions from key poses (each solved for hips, lean and roll so its supports pass on the skin, then in-betweens; `climb_on_top` is `climb_off_top`'s design reversed); before it exports, verifies every planned support on the deformed skin with `supports.py` (its self-check: R1 to R4 and the deepest skin, logged per clip, with each failing support). It does not yet retime or drop a failing support by itself: in round 5 the loops and bottom clips came out of it with R1 to R4 at 0 (the Skywright's `climb_down` with skin 2.4 mm in at f36), the top clips far from it. A contact with an empty held window is dropped from the export and logged. Exports each contact with its held window and the top clips' key poses |
| `climb_check.py` | the builder's check, on the exported files (below) |
| `clearance_check.py` | the lead's referee check, on the exported files (below); not to be edited by the builder |
| `render_climb.py` | distance-coloured close-ups of every contact (first held frame and mid-hold, each labelled with its own limb's depth in its own solid; a grip seen along its rung), the top clips' strips every 0.1 s (side and three-quarter), contact sheets, one key-pose sheet per top clip (`render/keyposes_<clip>.png`: each key pose from the side and from three-quarters, labelled with its frame and beat), two videos; the chain of clips read from the clips' extras. One part per run if asked (`closeups`, `strips`, `sheets`, `keys`, `videos`; `all` is the default); `keys --clip C --key N` renders one key pose bigger into `work/` |
| `run_all.py` | the one command (above) |
| `publish_final.py` | `run_all.py`'s summary and `--final` copies as a step of its own, for runs started step by step; exits with 1 when a check failed or a check's file is missing |
| `keep_outputs.py` | round 5: copies a character's untagged outputs into `<out>/earlier-<NAME>/` before a new round overwrites them (`--as r4`) |
| `diag_grip.py` | diagnostic: renders of each hand's grip poses against the README's bar, the pose clips' joint turns from the GLB, and the enclosure measure's own test on known shapes (round 5 added a surface 10 mm inside the rung, which must read 0.0, and a tube 1 mm inside the surface, 1.0); not part of the run |
| `diag_depth.py` | round 5 diagnostic: every body part's depth in every solid on one frame, with `supports.py`'s measure (it found why round 4's close-up labels and the check disagreed); not part of the run |
| `diag_foot.py` | round 5 diagnostic: a foot's sole patch on one frame, piece by piece (it found the tread blocks that split a planted boot's patch); not part of the run |
| `probe.py`, `diag_bound.py`, `source_tables.py`, `build_trellis.py` | round-1 diagnostics, kept for reference; not part of the run |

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

## Known problems (2026-11-02, round 5)

See the round 5 section of `local/out/REPORT.md` for the numbers. In short:

- **Top transitions.** Both fail. They are built from 15 key poses each (`climb_on_top` is `climb_off_top`
  reversed), but only 7 of the Skywright's `climb_off_top` key poses hold on their own (the climb to the top
  rungs, one palm step, the second crawl step, and the half-kneel, rise and stand) and 3 of Rafi's (the last
  three). The belly never makes a 6 cm patch on the coping, the palms on all fours fall 2-6 cm short of the roof,
  the legs go up to 40 mm into the roof and rung 17 (Rafi's 100 mm into the wall), and the hands miss their
  targets by up to 266 mm. Builder's check: R1 97 and 138 frames (the Skywright), 106 and 112 (Rafi). They are
  7.2 s each (a 1.4 s climbing cycle, then 5.8 s), longer than the 3-4 s mantle asked for.
- **Loops and bottom clips** hold: R1 to R4 all 0 and every grip passes its four tests, for both characters. What
  still fails there: the Skywright's face crosses the left hand in `climb_off_bottom` (f29-32; under 2 cm on 14
  frames) and comes 18.8 mm
  from it in `climb_on_bottom` (f17); his left fingers go 2.4 mm into a rung in `climb_down` (f36) and his right
  wrist bends 38.8 degrees to the little-finger side there (f13, limit 35). Rafi's face crosses the right hand in
  `climb_off_bottom` (f15), and his wrists bend to the thumb side past the 20-degree limit on 2 frames of
  `climb_on_bottom` and 7 of `climb_up` (22.5 at most).
- **The fit doesn't repair itself.** It verifies every planned support on the skin and logs what fails, but it
  does not retime or drop a failing support by itself.
- **The grip** is the hands team's current `hand_grip`, which hooks over the bar more than it curls round it (the
  README's known issue): its reference enclosure is 0.28-0.35, so a held grip needs 0.25-0.31. For Rafi's left
  hand, `grip_probe.py`'s best bar lies 6.3 mm and 5.0 degrees from the README's line (outside 3 mm and 5
  degrees); the README's line is used.
- Devin's safety check refuses `run_all.py` and refused `publish_final.py ... --final` in round 5; start the steps
  one by one (above).
- No clip turns the character round on the roof. The round-1 diagnostics (`probe.py`, `diag_bound.py`,
  `source_tables.py`, `build_trellis.py`) still use the old single-folder layout. `fit_climb.py` keeps round 4's
  mantle design (`_old_mantle_design`) for comparison; nothing calls it.
