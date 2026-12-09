# The Gearling crew kit: how a body is built, finished and proven

Every Look C Gearling is built by one body script on these shared parts. The digger (`digger.py`,
`clips/digger.mjs`) is the worked example: copy its shape, change the body.

| file | what it is |
|---|---|
| `crew_kit.py` | `Crew`: joints, part templates and their copies, shell parts, markers, collision, staging, previews |
| `crew_mats.py` | the shared materials (paint with chips, brass, steel, gunmetal, rubber, dark, the eye) |
| `crew_parts.py` | the parts all ten share: the block's skin and its warp into a body's cover, eyes and lids, clasps, sockets, corner caps, the fold places of the mounts |
| `digger_cover.py` | the digger's fitted hatch, hinges and rolled panel edges, which retract inside the shared block |
| `crew_finish.py` | from a built crew to the game file: atlas, bakes, the GLB, the rig map, the read-back checks (`FINISH.md`) |
| `write_clips.mjs`, `clips/lib.mjs` | clips written as code, written into the GLB and checked key by key |
| `clips/pose_dump.mjs` | samples a clips module on a body's preview rig, for Blender preview pictures of any pose |
| `sheet.mjs` | lays pictures side by side on one labelled 1920 x 1080 page (Look C beside the 3D) |

## 1. The body script (copy `digger.py`)

```python
crew = CK.Crew(SLUG, 'gearling.NN', skill=..., colour=..., paint_rgb=..., eye_rgb=..., lite=lite, seed=NN)
crew.shell_joints = ['cowl']                    # the joint the cover follows
crew.joint('chassis', None, ...); ...; crew.joint('cowl', 'house', COWL_CENTRE)   # your joints, parents first
warp = CP.Loaf(centre, half_sizes, r_side=, r_top=, r_bottom=, dome=, spread=, z_shift=)  # or your own callable
skin = CP.Skin(crew, warp, turn={'eye.L': R, 'eye.R': R}, slits=[...], cap_hide=(point, 0.2)).build()
eyes = CP.add_eyes(crew, skin, 'cowl')          # joints eye-mount.X > eye.X, eyelid.X, eyelid.low.X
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
  mid-height line). Round each fitting the skin stays rigid (a pad), so rims, plates and collars stay round.
- `turn` turns a fitting's frame on the cover (the digger's eyes look 8 degrees out); `place` puts a fitting's centre
  where you say. `slits=[(face, a, b0, b1, w)]` opens a seam into a slot on the cover that closes back into the seam on
  the block (the digger's front slot, `w` in block units, ends must sit on the seam).
- Everything in the block must end inside the 20 cm cube (scale parts down where they must), and every part you
  attach to the cover's joint must move down into the block in your fold clip (the cover's own skin moves by the
  morph; joints don't).
- `fold.block_box_m` is the folded block as drawn, in the game's axes (the eyes stand proud of the front face):
  measure it on the test page's fold check and write it in.
- The light copy (`lite=True`): same joints and names, fewer points; thin parts take `uv='swatch'` there (a 512 atlas
  can leave a thin part's texel unbaked, which the finish refuses).
- For projecting eyes like the digger's, `add_eyes` accepts `work_scale`, `cup_extension` (metres) and
  `gaze_up` (degrees). Interpolate each eye mount's optional `fold.mounts[joint].scale` along with its position
  and rotation during the fold. This brings the enlarged working eye back into the common block socket.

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
# the game files (full, then lite, into the same folder; RAW under ~/Code/nerdy-games/aetherwild/art/3d/gearlings/<body>/):
CREW_THREADS=10 $B $F --python tools/art/gearling-crew/BODY.py -- OUT --raw RAW
CREW_THREADS=10 $B $F --python tools/art/gearling-crew/BODY.py -- OUT --lite --raw RAW
node tools/art/gearling-crew/write_clips.mjs OUT/SLUG.plain.glb tools/art/gearling-crew/clips/BODY.mjs OUT/SLUG.clips.glb --rig OUT/rig-map.json
node tools/art/gearling-crew/write_clips.mjs OUT/SLUG.lite.plain.glb tools/art/gearling-crew/clips/BODY.mjs OUT/SLUG.lite.clips.glb --rig OUT/rig-map.json
AETHERWILD_BLENDER="$B" node tools/art/export_web.mjs EXPORT.yaml --cache CACHE
# Example export.yaml: ~/ai-runs/aetherwild-demo/look/gearlings-3d/work/digger/fix1-part2/final/web/export.yaml
# into the test page: engine-tests/gearlings/models/SLUG/ gets SLUG.plain.glb (= the clips copy), SLUG.glb (web),
# SLUG.lite.glb, rig-map.json, reference.png, SLUG.size.json; then (engine-tests/gearlings/TEST-PAGE.md):
node engine-tests/gearlings/run.mjs checks --model SLUG          # 15 checks, all must pass
node engine-tests/gearlings/run.mjs film stills|turntable|fold|moves|face|clasp --model SLUG
node engine-tests/gearlings/run.mjs size --model SLUG; node engine-tests/gearlings/run.mjs cost --model SLUG
```

## 4. Checks that prove a body

- `crew_finish`: `finish SLUG: ok` (read-back to 0.05 mm and 1 degree, every island painted, layout, the .blend key
  check), full and lite.
- `write_clips: PASS` on both copies; `--check --tolerance web` on the web copies.
- The digger uses a 2048-pixel full atlas and a 1024-pixel light atlas by default. Run the page's `checks` with `--copy plain`, `--copy web` and `--copy lite` to verify the compressed arm still unfolds to its rest pose.
- The test page: `checks` 15 pass (nodes, rest, meshes, clips, eyeChannels, loops, hold, fold, unfold, eyes, lids,
  blink, markers, culling, nan); every film `shakePass: true`; `size` with `pc_size_check` PASS beside Rafi.
- Look at the stills and film strips beside the Look C picture, like a critic.
