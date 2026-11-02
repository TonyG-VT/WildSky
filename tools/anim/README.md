# Motion tools

These scripts put recorded motion capture on the studio's characters with Auto-Rig Pro, fit the hands and feet
to the shapes they touch, export the clips for the game, and check them. They were first written for the
Skywright's trellis climb on 2026-11-01 and reworked on 2026-11-02 (round 3) so that one command rebuilds
everything for any character with the studio's 82-joint skeleton. Round 4 (2026-11-02) rebuilt the two top
transitions as a child's mantle on belly and knee, measures every support on the skin (rules R1 to R4, the centre
of mass), the grip's enclosure and the wrists from anatomical neutral. The climb still doesn't pass: see Known
problems.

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
4. `grip_probe.py`: the grip pose's bar against the README's, the closed grip the fit uses, the flat press (`grip_fit.json`)
5. `fit_climb.py`: the climb fitted to the trellis (`<character>-climb.glb`, `test-trellis.glb`, `climb-fit.json`)
6. `climb_check.py`: the builder's check (`climb-check[-TAG].json` and `.md`); exits with 1 when it fails
7. `clearance_check.py`: the lead's referee (`local/out/clearance-<character>[-TAG].json` and `.md`)
8. `render_climb.py`: close-ups, the top clips' frame strips, contact sheets and the two videos (`render/`, `climb-side.mp4`, `climb-threequarter.mp4`)

Where `run_all.py` can't be started (round 4: Devin's safety check refused it), start the steps above one by one
with their own commands, with the arguments `run_all.py` gives them (the referee: `--clips <out>/<character>-climb.glb
--trellis <out>/test-trellis.glb --tag <character>[-TAG] --renders 12`), then `publish_final.py -- --character
CHAR.glb [--tag T] [--final]` for the summary and, with `--final`, the copies at the usual names; then the referee
untagged on those (`--renders 12 --clips local/out/<character>-climb.glb --trellis local/out/test-trellis.glb`).

## The scripts

| Script | What it does |
|---|---|
| `common.py` | paths (the character's folder), arguments, logging, glTF helpers that the other scripts share |
| `rig.py` | reads a skeleton map and gives every script the joints by role |
| `source.py` | reads a source map and checks every actor bone against it |
| `measure_character.py` | the character's height, limb lengths, sole, shin and head shapes, the skin's closure, volume and centre of mass, the elbow's hinge and the wrists' rest pose, from its file; stops on a skinning error over 0.1 mm or a skin not closed to 2 mm |
| `learn_source.py` | the pack's ladder (axes, rung numbers, spacing) and actor, each clip's contacts frame by frame, where the clips meet |
| `retarget_arp.py` | Auto-Rig Pro's Quick Rig (Preserve, on the character's own skeleton) and Remap, baked onto the character's bones |
| `grip_probe.py` | the bar the file's `hand_grip` surrounds most (by enclosure) against the README's table; the closed grip the fit holds rungs with (the soft fist, each finger wrapped round a 30 mm bar, the bar's place searched for the most enclosure); the plane `hand_flat_press` lies on |
| `climb_lib.py` | the trellis model and solids (true distances), skinning in numpy, forward kinematics, two-bone IK, the arm with an anatomical elbow hinge, the wrist's turn from neutral (unwrapped) and bend, the centre of mass, the enclosure measure, the README's grip table, actions |
| `fit_climb.py` | places the clips, solves the body (knees clear of the rungs, reach, lean), the contacts, swings, wrists (elbow swivel and grip roll picked against the aims) and fingers; builds the top transitions (one climbing cycle and a designed mantle on belly and knee from the character's and the trellis's measures); exports each contact with its held window |
| `climb_check.py` | the builder's check, on the exported files (below) |
| `clearance_check.py` | the lead's referee check, on the exported files (below); not to be edited by the builder |
| `render_climb.py` | distance-coloured close-ups of every contact (first held frame and mid-hold), the top clips' strips every 0.1 s (side and three-quarter), contact sheets, two videos |
| `run_all.py` | the one command (above) |
| `publish_final.py` | `run_all.py`'s summary and `--final` copies as a step of its own, for runs started step by step |
| `diag_grip.py` | round-4 diagnostic: renders of each hand's grip poses against the README's bar and the closed grip, the pose clips' joint turns from the GLB, and the enclosure measure's own test on known tubes; not part of the run |
| `probe.py`, `diag_bound.py`, `source_tables.py`, `build_trellis.py` | round-1 diagnostics, kept for reference; not part of the run |

## The two checks

- **`climb_check.py`**, the builder's check, measures on Blender's own deformed mesh, every frame of every clip:
  every body part's deepest skin in every solid (loops at every place); every support the contacts claim inside
  its held window (a rung grip by enclosure, 0.75 or more with the knuckles either side on the rung; an edge hook;
  a palm, knee or shin on the roof within 3 mm and not 2 mm in, a palm not sliding over 2 mm; the torso's patch on
  the roof or the coping's front at least 6 cm across; a foot on its rung, the roof or the ground); the centre of
  mass (uniform density inside the closed skin); the rules R1 (never unsupported), R2 (every claimed hold real,
  each miss listed), R3 (let go only where R1 holds without it), R4 (with no pulling hold, the centre of mass
  between the outermost supports), with each clip's support timeline, and the same rules with grips counted when
  merely seated on their rung (beside the verdict, not in it); the wrists' turn from neutral, extension, flexion
  and side bend against their aims and limits; the face and hair against every rung and every holding hand; the
  feet on rungs; the arms as each grip takes hold; the top clips' beats, head height and centre-of-mass path;
  seams and joins, the chain read from the clips' extras. It fails on skin over 2 mm in, any R1-R4 count, a grip
  under 0.75 on a held frame, a wrist past its limits, a seam or join over 3 mm or a join it can't test, and
  exits with 1 then. It writes `climb-check.json` and `.md` (with `--tag`, only `climb-check-TAG.*`).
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
  `climb_kind` and `family` (the chain), and for the top clips `beats_json`. `climb_up` and `climb_down` loop.
- `test-trellis.glb`, `climb-fit.json` (the fit's own numbers, per frame), the checks' files, `render/`, the videos,
  `run-summary[-TAG].md`, `logs/`, `work/`, `source/`.

## Known problems (2026-11-02, round 4)

See the round 4 section of `local/out/REPORT.md` for the numbers. In short:

- **Grips.** The characters' own `hand_grip` is an open hook, not a fist: it surrounds no 30 mm bar anywhere
  (enclosure 0.04-0.06 for the Skywright, 0.06-0.18 for Rafi), and the README's bar line lies 11-15 mm inside the
  ball of the thumb in both characters. The closed grip `grip_probe.py` builds from the file's soft fist reaches
  0.19 (Skywright) and 0.35-0.39 (Rafi), under the 0.75 a held grip needs, so every grip fails the measure and R1
  fails on every ladder frame. With grips counted when seated on their rung, the loops and `climb_on_bottom` have
  no R1, R3 or R4 frame.
- **Top transitions.** Built to the lead's mantle design and they read as its beats in the strips, but they are
  not finished: legs up to 36.6 mm into the roof and the top rung (the referee's 41 Skywright runs there), palms
  floating over the roof on all fours, hand IK misses up to 260 mm, wrists past their limits, a trailing leg that
  kicks up behind. They are 5.0 s each (one climbing cycle plus a 3.6 s mantle).
- **Wrists** in the loops are near the aims (turn at most 74.4 degrees, a few frames of ulnar bend just past the
  35-degree limit); the top clips are far past.
- **Face.** The face is not yet kept 4 cm from the holding hand in `climb_on_bottom` (1.2 mm) and
  `climb_off_bottom` (11.6 mm); Rafi's head reaches rung 7 (0.9 mm in) in `climb_up`.
- `render_climb.py` still names the six clips for the videos (the strips and the checks read the chain from the
  clips' extras). Devin's safety check refuses `run_all.py`; start the steps one by one (above).
- No clip turns the character round on the roof. The round-1 diagnostics (`probe.py`, `diag_bound.py`,
  `source_tables.py`, `build_trellis.py`) still use the old single-folder layout.
