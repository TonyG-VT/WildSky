# Motion tools

These scripts put recorded motion capture on the studio's characters with Auto-Rig Pro, fit the hands and feet
to the shapes they touch, export the clips for the game, and check them. They were first written for the
Skywright's trellis climb on 2026-11-01 and reworked on 2026-11-02 (round 3) so that one command rebuilds
everything for any character with the studio's 82-joint skeleton. The climb still doesn't pass: see Known problems.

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

1. `measure_character.py`: the skeleton and body (`character.json`)
2. `learn_source.py`: the source pack's ladder, actor and clips, the clip chain (`source/`)
3. `retarget_arp.py`: Quick Rig + Remap onto the character (`work/retargeted.blend`)
4. `grip_probe.py`: where the character's grip pose closes, and its flat press (`grip_fit.json`)
5. `fit_climb.py`: the climb fitted to the trellis (`<character>-climb.glb`, `test-trellis.glb`, `climb-fit.json`)
6. `climb_check.py`: the builder's check (`climb-check[-TAG].json` and `.md`)
7. `clearance_check.py`: the lead's referee (`local/out/clearance-<character>[-TAG].json` and `.md`)
8. `render_climb.py`: close-ups, contact sheets and the two videos (`render/`, `climb-side.mp4`, `climb-threequarter.mp4`)

## The scripts

| Script | What it does |
|---|---|
| `common.py` | paths (the character's folder), arguments, logging, glTF helpers that the other scripts share |
| `rig.py` | reads a skeleton map and gives every script the joints by role |
| `source.py` | reads a source map and checks every actor bone against it |
| `measure_character.py` | the character's height, limb lengths, sole, shin and head shapes, from its file |
| `learn_source.py` | the pack's ladder (axes, rung numbers, spacing) and actor, each clip's contacts frame by frame, where the clips meet |
| `retarget_arp.py` | Auto-Rig Pro's Quick Rig (Preserve, on the character's own skeleton) and Remap, baked onto the character's bones |
| `grip_probe.py` | the grip bar the character's `hand_grip` pose really closes round, and the plane its `hand_flat_press` lies on |
| `climb_lib.py` | the trellis model and solids, skinning in numpy, forward kinematics, two-bone IK, the wrist's twist and bend, actions |
| `fit_climb.py` | places the clips, solves the body (knees clear of the rungs, reach, lean), the contacts, swings, wrists and fingers, builds the top transitions, exports |
| `climb_check.py` | the builder's check, on the exported files (below) |
| `clearance_check.py` | the lead's referee check, on the exported files (below); not to be edited by the builder |
| `render_climb.py` | distance-coloured close-ups of every contact, contact sheets, two videos |
| `run_all.py` | the one command (above) |
| `probe.py`, `diag_bound.py`, `source_tables.py`, `build_trellis.py` | round-1 diagnostics, kept for reference; not part of the run |

## The two checks

- **`climb_check.py`**, the builder's check, measures on Blender's own deformed mesh what the climb is meant to do,
  with the same vertex sets the fit uses: every body part's deepest skin in every solid (loops at every place);
  each grip (the grip bar against the rung's axis, its angle, the fingers closed round the rung); each roof hold
  (the palm's skin over the roof top); the always-held rule (frames with nothing on the ground or roof and no hand
  holding; feet leaving the ground or roof before a hand holds); each hand's and foot's IK miss; the arms as each
  grip takes hold; the wrists' twist, extension and side bend; where the rung sits along each standing boot and the
  sole's pitch; the top clips' head height and spine bend; seams and joins (from each clip's extras). It writes
  `climb-check.json` and `.md` (with `--tag`, only `climb-check-TAG.*`) and a pass or fail verdict.
- **`clearance_check.py`**, the lead's referee, was written apart from the rest and shares no code with it. It
  takes every solid's shape from the trellis GLB and checks every skin vertex on every frame of every clip, each
  loop at every place it repeats, and lists each run of frames in which a body part sits more than 2 mm inside a
  solid. It exits with 1 if there's any.

## What they make

In `local/out/<character>/`:

- `<character>-climb.glb`: the six clips `climb_on_bottom`, `climb_up`, `climb_off_top`, `climb_on_top`,
  `climb_down`, `climb_off_bottom`, every joint and socket, the rest pose unchanged. Each clip's extras carry
  `fps`, `placed_offset_m`, `rise_per_cycle_m`, `repeats_on_test_trellis`, `contacts_json`, `ik_miss_json`.
  `climb_up` and `climb_down` loop.
- `test-trellis.glb`, `climb-fit.json` (the fit's own numbers, per frame), the checks' files, `render/`, the videos,
  `run-summary[-TAG].md`, `logs/`, `work/`, `source/`.

## Known problems (2026-11-02, round 3)

See the round 3 section of `local/out/REPORT.md` for the numbers. In short: the referee finds 2 runs (round 2:
249), both single frames in the top transitions (a leg 5-6.5 mm into the top rung); the climbing loops and the two
bottom transitions are clear of the trellis at every place and always held. The two top transitions are not always
held (13 and 47 frames) because with the Skywright's short arms nothing at the roof's edge stays in reach while its
knees clear the top rungs. The wrists go past the twist and side-bend aims. Rafi's grip pose leaves his little
finger open round a 30 mm rung, so none of his grips count as held. No clip turns the character round on the roof.
The round-1 diagnostics (`probe.py`, `diag_bound.py`, `source_tables.py`, `build_trellis.py`) still use the old
single-folder layout and were not run in round 3.
