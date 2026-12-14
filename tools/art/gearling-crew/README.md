# The Gearling crew kit: how a body is built, finished and proven

Every Look C Gearling is built by one body script on these shared parts. The digger (`digger.py`,
`clips/digger.mjs`) is the worked example: copy its shape, change the body. The user passed the digger's look and
moves on 10 December 2026. The whole way from a design picture to the films, what each step must prove, and the
pitfalls of the digger's ten fix rounds are in the studio skill `gearling-crew-kit`
(`~/.claude/skills/gearling-crew-kit/SKILL.md`): read it first.

| file | what it is |
|---|---|
| `crew_kit.py` | `Crew`: joints, part templates and their copies, shell parts, markers, collision, staging, previews |
| `crew_mats.py` | the shared materials (paint with chips, brass, steel, gunmetal, rubber, dark, the eye) |
| `paint_kit.py` | worn paint over bare metal and aged brass as node groups, with the texture's arguments (section 5) |
| `eye_kit.py` | the built eye's surfaces: the white and the set-in iris |
| `crew_parts.py` | the parts all ten share: the block's skin and its warp into a body's cover, eyes and lids, clasps, sockets, corner caps, the fold places of the mounts |
| `digger_cover.py` | the digger's fitted hatch, hinges and rolled panel edges, which retract inside the shared block |
| `crew_finish.py`, `finish_uv.py`, `finish_glb.py` | from a built crew to the game file: atlas, bakes, the GLB, the rig map, the read-back checks (`FINISH.md`) |
| `test_body.py` | the finish's own test body, a small made-up machine that never ships |
| `write_clips.mjs`, `clips/lib.mjs` | clips written as code, written into the GLB and checked key by key |
| `clips/pose_dump.mjs` | samples a clips module on a body's preview rig, for Blender preview pictures of any pose |
| `sheet.mjs` | lays pictures side by side on one labelled 1920 x 1080 page (Look C beside the 3D) |
| `run/` | the run scripts: the build, the install, the engine gate, pictures at the design picture's camera, sheets and measures (section 3) |
| `run/examples/digger/` | the digger's own `export.yaml`, `landmarks.json` and `camera.json`, its four game files' `sha256.txt`, and its eye proof (`eye_iter.py`, `measure_eye.py`) |

## 1. The body script (copy `digger.py`)

```python
crew = CK.Crew(SLUG, 'gearling.NN', skill=..., colour=..., paint_rgb=..., eye_rgb=..., lite=lite, tex=..., seed=NN)
crew.shell_joints = ['cowl']                    # the joint the cover follows
crew.joint('chassis', None, ...); ...; crew.joint('cowl', 'house', COWL_CENTRE)   # your joints, parents first
warp = CP.Loaf(centre, half_sizes, r_side=, r_top=, r_bottom=, dome=, spread=, z_shift=)  # or your own callable
skin = CP.Skin(crew, warp, place={...}, axes={...}, slits=[...], cap_hide=(point, 0.2))
CP.bezel_fit(skin, EYE_GEO)                     # the cover's pads and holes for the collar eyes
skin.build()
eyes = CP.add_bezel_eyes(crew, skin, 'cowl', EYE_GEO, gaze_up=...)   # joints eye-mount.X > eye.X, eyelid.X, eyelid.low.X
clasp = CP.add_clasps(crew, skin, 'cowl')       # joints clasp.X > hook.X
# ... your working parts: crew.template / crew.place / crew.part, on your joints ...
crew.marker(...); crew.collision(lo, hi)
crew.data.update({'note': ..., 'eyes': eyes, 'clasp': clasp,
                  'fold': {'mounts': CP.fold_mounts(crew, skin, 'cowl'), 'block_box_m': {...}},
                  'clips': clip_table(), 'look': {'reference': 'reference.png', 'game_camera': None}})
```

- **The cover is the block's skin.** `Skin` builds the 20 cm block's six painted faces once (cross seams as grooves,
  rivet rows, holes for the fittings, sockets, the eight caps) and warps them into your cover with `warp`: any callable
  that takes plain cube points (N x 3, Blender, absolute) and returns your cover's points. `Loaf` is a rounded box
  (half sizes, edge radii, a dome; `spread` pushes the eyes out toward the corners, `z_shift` moves the block's
  mid-height line); the digger has its own (`cowl_warp`). Round each fitting the skin stays rigid (a pad), so rims,
  plates and collars stay round.
- `place` puts a fitting's centre where you say and `axes` sets its frame (the digger's eyes: `eye_frames`); `turn`
  turns a fitting's frame on the cover. `slits=[(face, a, b0, b1, w)]` opens a seam into a slot on the cover that
  closes back into the seam on the block (the digger's front slot, `w` in block units, ends must sit on the seam).
- **The eyes** are `CP.add_bezel_eyes` on `CP.bezel_fit`: a ball seated in one smooth collar, a set-in iris, the pupil
  as its own part, a clear cornea and two thick pale lids that turn about the ball's centre. Their sizes are one
  table in the body script (the digger's `EYE_GEO`; `CP.bezel_geometry` derives the rest), and `rest_cover` is the
  one number for how much of the opening the upper lid covers at rest. This is the eye the digger was passed with.
  The older `CP.add_eyes` (a ball in a cup, with `work_scale`, `cup_extension` and `gaze_up`) is still in the file;
  it has not been through the digger's fix rounds or the page's 19 checks.
- Everything in the block must end inside the 20 cm cube (scale parts down where they must), and every part you
  attach to the cover's joint must move down into the block in your fold clip (the cover's own skin moves by the
  morph; joints don't). The digger's clip code also interpolates a mount's `fold.mounts[joint].scale` when the rig
  map gives one; the digger's own four mounts carry a position and a rotation only.
- `fold.block_box_m` is the folded block as drawn, in the game's axes (the eyes stand proud of the front face):
  measure it on the test page's fold check and write it in.
- **The light copy** (`lite=True`): same joints and names. The digger's bakes at 1024 where the full copy bakes at
  2048 (`--tex`), and thin parts take `uv='swatch'` there (a small atlas can leave a thin part's texel unbaked, which
  the finish refuses). Its lower point counts all came back as notes: on anything a camera sees it now has the full
  copy's counts (89,078 triangles against 93,246), so it is light by its map, not by its shape.
- `trace=` in the finish call says at which copy of a repeated part its shade is traced (the digger's `TRACE`: a
  track shoe out in the open). The shade traced there is painted on every copy.

## 2. Clips as code (copy `clips/digger.mjs`)

`makeClips(rig, extra)` returns `{noKeys: [root, eye.L, eye.R], clips: [...]}`; lengths and fields come from the rig
map's `clips` table (whole frames at 30 a second). glTF axes: +Y up, facing +Z, +X its own left; a positive turn
about +X tips the front down. The fold: move each mount from rest to `fold.mounts[joint]` with the same weight as the
shell's `block` morph (`pose['<slug>-shell'] = {weights: [w]}`); lids turn about `eyes.X.lid_axis` by
`upper_shut_deg`/`lower_shut_deg`; hooks about `clasp.hook_axis.X` by `clasp.open_deg`. Never key `eye.X` (the game
aims the eyes).

## 3. Commands (from the worktree; Node from fnm on PATH; one heavy run at a time)

```
B=~/Code/nerdy-games/.blender-studio/blender.sh; F="-b --disable-autoexec --offline-mode --python-exit-code 1"
# quick look while modelling (GPU, ~25 s a shot):
$B $F --python tools/art/gearling-crew/BODY.py -- /tmp/b --rig-only
node tools/art/gearling-crew/clips/pose_dump.mjs /tmp/b/preview-rig.json tools/art/gearling-crew/clips/BODY.mjs SHOTS.json POSED.json
$B $F --python tools/art/gearling-crew/BODY.py -- /tmp/b --preview POSED.json

# the game files and their proof, through run/ (each script's first lines say how to call it). WORK is the job's own
# work folder; it needs WORK/web/export.yaml (copy run/examples/digger/export.yaml and change the names),
# WORK/ref/camera.json (run/calibrate_camera.py), WORK/model/reference.png and WORK/model/SLUG.size.json:
zsh tools/art/gearling-crew/run/build.zsh SLUG WORK          # both copies, clips, the films' camera, the web export, the read-back
zsh tools/art/gearling-crew/run/install.zsh SLUG WORK        # the game files into WORK/model (the old ones kept beside it)
zsh tools/art/gearling-crew/run/gate.zsh SLUG WORK checks    # 19 engine checks: plain, web and light copy, WebGL2, the spoiled run
node engine-tests/gearlings/run.mjs size --model SLUG --model-dir WORK/model --out WORK/size
zsh tools/art/gearling-crew/run/shoot.zsh SLUG WORK WORK/model OUT six rear     # pictures at the design picture's camera
zsh tools/art/gearling-crew/run/gate.zsh SLUG WORK films blink idle face turntable moves

# what build.zsh runs, by hand (full, then lite, into the same folder):
CREW_THREADS=10 $B $F --python tools/art/gearling-crew/BODY.py -- OUT --raw RAW --no-pictures
CREW_THREADS=10 $B $F --python tools/art/gearling-crew/BODY.py -- OUT --raw RAW --no-pictures --lite --tex 1024
node tools/art/gearling-crew/write_clips.mjs OUT/SLUG.plain.glb tools/art/gearling-crew/clips/BODY.mjs OUT/SLUG.clips.glb --rig OUT/rig-map.json
node tools/art/gearling-crew/write_clips.mjs OUT/SLUG.lite.plain.glb tools/art/gearling-crew/clips/BODY.mjs OUT/SLUG.lite.clips.glb --rig OUT/rig-map.json
AETHERWILD_BLENDER="$B" node tools/art/export_web.mjs EXPORT.yaml --cache CACHE
# a model kept in the lane: engine-tests/gearlings/models/SLUG/ gets SLUG.plain.glb (= the clips copy), SLUG.glb (web),
# SLUG.lite.glb, rig-map.json, reference.png, SLUG.size.json; then run.mjs needs no --model-dir (TEST-PAGE.md).
```

The other run scripts: `calibrate_camera.py` (the design picture's camera from three points), `grid_sheet.mjs`
(pictures side by side on one labelled sheet), `film_sheet.py` and `blink_peaks.py` (film frames on a sheet; the
frames in which an eye is shut), `texture_measure.py` (section 5), `poselogs.py` (the eyes and lids in every
picture's log), and `outline/` (the first digger job's outline match, not run since it moved here).

## 4. Checks that prove a body

- `crew_finish`: each finish log ends `finish SLUG: ok` (`finish SLUG.lite: ok` for the light copy), with read-back
  to 0.05 mm and 1 degree, `check every island painted ... ok`, `check masks traced ... ok`, the layout and the
  .blend key check. `build.zsh` looks for those lines in both logs.
- `write_clips: PASS` on both copies; `--check --tolerance web` on the web copies.
- The same bytes: a second build of unchanged files gives the same sha256 for the plain copy with its clips, the web
  copy, the light copy and the rig map (`build.zsh` prints the four last; the digger's are in
  `run/examples/digger/sha256.txt`). After a change to a shared file that is meant to leave the digger as it was,
  build the digger and compare.
- The test page: `gate.zsh SLUG WORK checks` must end `PART checks exit 0`: 19 checks pass (nodes, rest, meshes,
  clips, eyeChannels, loops, hold, fold, unfold, eyes, lids, blink, autoBlink, wink, lookBlink, markers, culling,
  nan, wetEyes) on the plain, the web and the light copy on WebGPU and on the web copy on WebGL2, and the spoiled
  run fails in every part. `run.mjs` itself exits 0 with failed checks: read the gate's lines, not the exit code.
- Every film's report clean and `shakePass: true`, as made and as delivered (`gate.zsh ... films`); `size` with
  `pc_size_check` PASS beside Rafi.
- Look at the pictures and film strips beside the Look C picture, at the same camera and scale, like a critic.

## 5. A little texture (grain, soft patches, a few chips)

The digger got "a little texture" after its look was passed: more surface wear and grain, as its design picture
has, with no change of colour. Whether another body gets any is its own job's call. It is three things in the
paint's and the metals' tone only (lighter and darker, never another hue), all baked, so the game needs no shader:
fine grain in specks about 4 mm across, soft patches about 13 mm across, and a few small chips on the flats.

Every argument defaults to off, so a body that doesn't ask is built exactly as before (the digger's four sha256 are
the proof for a change to these files).

| What | Where | The digger's numbers |
|---|---|---|
| paint | `paint_kit.py`'s paint group; the body's `LESSON_PAINT.update(...)` | `grain=0.08, grain_scale=250.0, mottle=0.09, mottle_scale=75.0, speck_amount=1.0, speck_scale=130.0, speck_cut=0.68` |
| brass | `paint_kit.py`'s brass group; the last line of the body's `LESSON_BRASS` | `grain=0.20, grain_scale=250.0, mottle=0.10, mottle_scale=75.0` |
| other metals | `crew_mats.py`, through `crew.mats.grain.update(METAL_GRAIN)` | `{'worn-steel': (0.16, 220.0), 'dark-iron': (0.30, 220.0)}`: share, then scale per metre |
| lids | the body's `LESSON_LID` | none: no grain, patches, chips or dirt (a mark on a lid reads as a stain when the eye shuts) |

- `grain` and `mottle` are shares of the tone (0.08 is 8% lighter or darker, as much up as down, so the average
  colour stays); a scale is per metre: specks are about 1 / `grain_scale` m across, patches 1 / `mottle_scale` m.
- The bake's texel is the limit: the full copy's 2048 map has 1.5 mm texels, and grain finer than about two texels
  bakes to nothing. The light copy's 1024 bake (512 in its web file) keeps the patches and chips, little of the grain.
- Measure it against the design picture, before and after, with `run/texture_measure.py` (its colour classes are
  the digger's orange and brass). The digger: paint grain 0.67 before, 1.48 after, 1.84 in its design picture; the
  paint's mean colour moved 0.4 of a level.
- It costs bytes: with grain in it the exporter keeps the whole 2048 colour map, and the digger's web copy grew from
  4,226,516 to 6,288,132 bytes (the light copy from 3,430,992 to 3,468,520).

The steps, the measure's numbers and what to watch for are in the skill's `references/texture.md`.
