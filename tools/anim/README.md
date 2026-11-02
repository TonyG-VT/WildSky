# Motion tools

These scripts put recorded motion capture on the studio's characters with Auto-Rig Pro, fit the hands and feet
to the shapes they touch, export the clips for the game, and check them. They were first written for the
Skywright's trellis climb on 2026-11-01 (by Devin, then checked by the lead), and the climb doesn't pass yet:
see Known problems.

## What they need

Inputs live in `local/inputs/`, which git ignores. Copy them in by hand:

| Input | What it is | Where it comes from |
|---|---|---|
| `characters/skywright.glb` and `characters/README.md` | the character, and what an engine needs from it | `art/3d/characters/`, built by `tools/art/character_kit.py` |
| `mocaponline/FBX_Ladder_Pro/` | MoCap Online's Ladder Pro pack | `art/anim/source/mocaponline/`, which git ignores because the store keeps the pack for re-download |
| `tools-art/` | the studio's character tools, read for reference | a copy of `tools/art/` |
| `kit/m1-roost.yaml` | the engine-test kit's spec, which says what the climb must do | a copy of the kit's spec |

They also need Blender 5.2 with the studio's settings folder, `~/Code/nerdy-games/.blender-studio/5.2`. Auto-Rig
Pro 3.79.14 (Full), Quick Rig and Auto-Rig Pro's AI files are installed and enabled there, and its README says how
to use them in background mode. Videos need ffmpeg at `/opt/homebrew/bin/ffmpeg`.

## How to run them

Every script runs with this one command form, from the repo root:

```
BLENDER_USER_RESOURCES=$HOME/Code/nerdy-games/.blender-studio/5.2 /Applications/Blender.app/Contents/MacOS/Blender -b --python-exit-code 1 --python tools/anim/SCRIPT.py -- ARGS
```

Never add `--factory-startup`: it switches Auto-Rig Pro off. (`clearance_check.py` needs no add-ons, so it also
runs with it.) Each script writes its log to `local/out/logs/`.

To rebuild the climb from the inputs, run these in order (SCRIPT and ARGS):

1. `learn_source.py -- --sizes O12,I230,I400`, then `source_tables.py`
2. `retarget_arp.py`
3. `grip_probe.py`
4. `fit_climb.py -- --round 1`, then `climb_check.py -- --tag r1`
5. `fit_climb.py -- --round 2`, then `climb_check.py -- --tag r2`
6. `render_climb.py -- all` (or `sheets` or `videos`)
7. `clearance_check.py -- --renders 12`

Step 5 only rebuilds the published trellis if `local/out/fix_round2.json` is there, and no script writes that file
(Known problems).

## The scripts

| Script | What it does |
|---|---|
| `common.py` | paths, logging and small helpers that the other scripts share |
| `probe.py` | a first look: Blender, Auto-Rig Pro and FBX import in background mode |
| `learn_source.py` | measures the pack's three ladders, the capture actors and the character; reads the pack's PDF; finds, frame by frame, where each hand and foot touches a rung; writes `local/out/source/` |
| `source_tables.py` | readable frame-by-frame tables of the six chosen clips (`local/out/source/tables/`) |
| `retarget_arp.py` | Auto-Rig Pro's Quick Rig (Preserve mode, on the character's own skeleton) and Remap, baked back onto the character's own bones (`local/out/work/retargeted.blend`) |
| `diag_bound.py` | checks the Quick Rig binding (the rest pose kept) and the remapped feet |
| `climb_lib.py` | the trellis's numbers and model, forward kinematics, two-bone IK, the forearm's twist, reading and writing actions |
| `fit_climb.py` | the contacts, IK, fingers, loops and joins; writes both GLBs |
| `build_trellis.py` | rebuilds `test-trellis.glb` alone, from `local/out/trellis.json` |
| `grip_probe.py` | measures where the character's hand_grip pose really closes (`local/out/grip_fit.json`) |
| `climb_check.py` | the builder's check, on the exported files (below) |
| `clearance_check.py` | the lead's referee check, on the exported files (below) |
| `render_climb.py` | contact sheets of each clip and two videos of the whole climb |

## The two checks

- **`climb_check.py`**, the builder's check, measures what the climb is meant to do: each grip (hand_grip's bar
  line against the rung's axis, and the fingers closed round the rung), each standing foot (its gap to the rung,
  and how far it moves along it and round it), the feet on the roof and the ground, the two step-off landings, the
  loop seams and the joins between clips. It writes `local/out/climb-check.json` and `climb-check.md`.
- **`clearance_check.py`**, the lead's referee, was written apart from the rest and shares no code with it, so a
  change to the scripts it checks can't change what it measures. It takes every solid's shape from the trellis
  GLB: rungs, rails and brackets as cylinders, and the wall, the roof slab and the ground as boxes. Then it checks
  every skin vertex on every frame of every clip, with each loop at every place it repeats on the trellis. It
  lists each run of frames in which one body part sits more than 2 mm (`--tol-mm`) inside one solid, and it exits
  with 1 if there's any. It writes `local/out/clearance.json` and `clearance.md`, and with `--renders N`, side-view
  close-ups of the worst runs.

## What they make

All of it goes in `local/out/`:

- `skywright-climb.glb` holds the six clips: `climb_on_bottom`, `climb_up`, `climb_off_top`, `climb_on_top`,
  `climb_down` and `climb_off_bottom`. It has every joint and the four sockets, with the rest pose unchanged. Each
  clip's extras carry `placed_offset_m`, `rise_per_cycle_m`, `repeats_on_test_trellis` and `contacts_json`.
  `climb_up` and `climb_down` loop.
- `test-trellis.glb` and `trellis.json`: the test trellis and its numbers.
- The two checks' files, `render/` (the contact sheets), `climb-side.mp4` and `climb-threequarter.mp4`, `logs/`,
  `work/` (blend files) and `source/`.

## Known problems (found 2026-11-01)

- `clearance_check.py` fails: 249 runs of frames with skin more than 2 mm inside the trellis. The worst: fingers
  and hands up to 40 mm into the roof's coping in both top transitions; calves and thighs 12.5 to 14.8 mm into the
  rung above in every clip; and the arms, head and body into rungs at the top.
- In the two top transitions the hands don't hold the roof, and the body folds over at its edge.
- The arms make short strokes in front of the face, and the hand's twist about the forearm reaches 102 degrees.
- Two joins between clips are patched, with corrections of 7.4 cm and 6.4 cm.
- Grok's code review found:
  - some of `climb_check.py`'s rows give a stand's first frame instead of its worst frame;
  - the chain test assumes an 8-rung shift;
  - round 2's trellis numbers come from a file that no script writes;
  - one character, one capture source and 30 frames a second are built into the scripts.
- No clip turns the character round on the roof.
