# crew_finish: from a built crew to the game files

`crew_finish.py` takes a `Crew` that a body's script built with `crew_kit.py` (templates, copies on joints, the
shell with its `block` shape, materials from `crew_mats.py`, markers, collision, `crew.data`) and writes what the
game and the web export read. It runs inside the studio's Blender. Two helpers do part of the work:

- `finish_uv.py` lays out the texture atlas.
- `finish_glb.py` writes the GLB and reads it back. It uses numpy only, no Blender, so the reader checks the
  writer from the file's own bytes.

`test_body.py` is a made-up machine that uses every feature the finish supports. It is a test object and never
ships.

The first real body through the finish is the digger (`digger.py`, 10 December 2026). How a whole Gearling is
built, checked and filmed, in order, is in the studio skill `gearling-crew-kit`
(`~/.claude/skills/gearling-crew-kit/SKILL.md`); for a real body the run script `run/build.zsh SLUG WORK` runs
the finish for both copies and everything in section 9, and stops if a finish log lacks its `ok` lines.

## 1. Calling it

From a body's script, after it has built the crew:

```python
import crew_finish
res = crew_finish.finish(crew, OUT_DIR, check_poses=CHECK_POSES, normal=False, raw_dir=RAW_DIR, pictures=True)
if not res['ok']:
    raise SystemExit(1)          # res['errors'] says what failed and where
```

Run the full copy first, then the lite copy (`crew_kit.Crew(..., lite=True)`), into the same `OUT_DIR`. The lite
run checks itself against the full run's `rig-map.json` and `.plain.glb`.

```
cd tools/art/gearling-crew
CREW_THREADS=8 ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --offline-mode \
    --python-exit-code 1 --python test_body.py -- OUT_DIR --emit --raw RAW_DIR
CREW_THREADS=8 ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --offline-mode \
    --python-exit-code 1 --python test_body.py -- OUT_DIR --lite --emit --raw RAW_DIR
```

- `CREW_THREADS` sets Cycles' CPU threads.
- A full 2048 finish with pictures takes about 2 minutes. Start it with `nohup` and poll it.
- Auto-Rig Pro prints `load_pre` / `arp_debug_mode` tracebacks in the log. They are harmless.
- test_body's flags:
  - `--lite`
  - `--heavy`: the timing body, 112,476 triangles
  - `--emit`: gives the eye an emission socket
  - `--normal`
  - `--raw DIR`
  - `--tex N`
  - `--no-pictures`
  - `--flat`: no bake, about 8 s
  - `--build-only`: build pictures only

**Check poses.** `check_poses` is a list of `(pose, block)` pairs.

- `pose` maps a joint name to `{translation, rotation, scale}`. It uses the game file's axes (+Y up, facing +Z,
  rotation `[x, y, z, w]`), the same as a clip writes them.
- A pose may also carry the block weight itself, as `{'<slug>-shell': {'weights': [w]}}`.
- `block` is the weight of the `block` morph: 0 is the working shape, 1 is the block.

Give at least these three:

- limbs and wheels turned;
- an uneven scale on a joint whose child is turned, which catches shear;
- a pose that carries the weight itself.

`test_body.py`'s `CHECK_POSES` is a template to copy.

## 2. Options

| option | default | what it does |
|---|---|---|
| `check_poses` | `()` | extra poses the read-back checks, besides rest and block (section 1) |
| `normal` | `False` | Bakes a tangent-space normal map (OpenGL, green up) and puts it in the GLB. With pictures on, it also renders the baked body with and without the map (section 8). |
| `raw_dir` | `None` | Where the raw `.blend`, the maps as PNG and the masks EXR go. Without it, the maps go to a temp folder and no `.blend` is saved (a warning says so). |
| `pictures` | `True` | Renders the baked-beside-live pairs into `OUT_DIR/pictures/` (about 40 s) |
| `bake` | `True` | `False` skips every bake: each material's nominal colour, flat, and no occlusion. It is a quick look at meshes and file, never a game file. |
| `trace` | `None` | `{template: copy index or instance name}`: which copy of a template its masks are traced on (section 4) |
| `mask_samples` | `16` | Cycles samples for the masks (edges and shade) |
| `map_samples` | `4` | Cycles samples for the map bakes, which read the baked masks, so few are needed |
| `margin_px` | `max(4, tex//256)` | The gap kept between islands, and half the bleed: the bleed runs `2*margin_px` rings |
| `picture_views` | `[('hero',0), ('back',0), ('hero',1)]` | `(view, block)` pairs for the picture pairs |
| `picture_size` | `(640, 480)` | |
| `picture_samples` | `32` | |
| `look` | `True` | Runs prop-modeling's `look_check.py` on the saved raw scene (needs `raw_dir`) |
| `log` | `print` | |

**Returns** `{ok, glb, rig_map, report, errors, warns, seconds, numbers}`. `rig_map` is `None` on the lite run.
`numbers` is the whole report.

**Writes:**

| file | run | what |
|---|---|---|
| `OUT_DIR/<slug>.plain.glb` | full | The game file: root, joints, markers, `<slug>-body`, `<slug>-shell` (with the `block` morph), `<slug>.collision`, and one material with the maps inside. It has the same layout as the stand-in's `standin.plain.glb`. |
| `OUT_DIR/<slug>.lite.plain.glb` | lite | The same nodes, fewer triangles, a smaller atlas |
| `OUT_DIR/rig-map.json` | full | The rig map (section 6) |
| `OUT_DIR/<slug>[.lite].finish.json` | both | Every number, check, warning and time |
| `OUT_DIR/pictures/` | both | The picture pairs, the atlas sheet and the look_check sheets |
| `RAW_DIR/<slug>[.lite].{colour,orm,normal,emissive}.png` | both | The maps as written into the GLB |
| `RAW_DIR/<slug>[.lite].masks.exr` | both | The masks: R edge, G close shade, B wide shade. Half float with ZIP: 6.9 MB at 2048 (67 MB as plain float). |
| `RAW_DIR/<slug>[.lite].finish.blend` | both | The raw scene, key-stripped, with no `.blend1`. It holds the templates with their live crew materials, the masks EXR (fake user) and the body staged at rest (`raw-*`) wearing the baked maps. |

## 3. The stages, in order

1. **Layout** (`finish_uv.layout`):
   - Each template in use is unwrapped once, and all its copies share its texels.
   - `uv='smart'` gets an angle-based unwrap. `uv='keep'` keeps the body's own map, which the packer may not
     turn. `uv='swatch'` puts every face on a flat patch of its material.
   - Islands are sized from their real area (at the largest copy's scale) and the template's importance.
   - Blender's CONCAVE packer packs them into one square atlas. It repacks, up to 4 tries, until the measured
     gap is between `margin_px` and `1.5*margin_px+1`.
   - If a relaxed unwrap folds over itself, that template is unwrapped again by plain projection and packed again.
   - Swatch patches go in a strip along the bottom.
2. **Meshes**: one mesh per template, deduplicated on point, normal, UV and (for the shell) the block normal.
   - Each copy is placed by `inst.matrix`, with normals transformed by the inverse transpose and the winding
     flipped for mirrored copies. The result is the body mesh and the shell mesh.
   - The shell's morph `block` holds `block - work` for points and normals.
3. **Maps**: first the masks bake, then the map bake (section 4).
   - Swatch patches take each material's nominal values.
   - The bleed then runs `2*margin_px` rings outward from the island edges, and a coarse-to-fine fill covers the
     rest. No mip level ever reads an empty texel.
   - The fill inside ring-shaped islands looks blocky in the atlas sheet. That is the fill, shown dimmed, not a
     fault.
4. **GLB** (`finish_glb.write_glb`):
   - Bone weights are rigid: one joint per point.
   - Indices are 16-bit where a mesh has 65,535 points or fewer.
   - The ORM picture is used for both occlusion and metal/roughness.
   - With an emissive map, the file gets `KHR_materials_emissive_strength`, from the largest Emission Strength
     among the materials that have an `emit` socket.
5. **Rig map**: the full run writes `rig-map.json`; the lite run checks itself against it.
6. **Read-back and checks** (section 7).
7. **Files beside it**: the maps, the masks EXR and the atlas sheet.
8. **Pictures** (section 8).
9. **Save raw**, then the `.blend` key check, then `look_check`.

## 4. The bakes

All bakes use Cycles on the CPU, with no denoise. Every target image starts at alpha 0, so a texel the bake never
reached shows up as unbaked: it is counted, never guessed. `only_staged` hides everything else from the rays.

**Masks** (one float picture: R edge, G close shade, B wide shade). They are traced per `ao_group` on each
template's traced copy, with the other parts present by these rules:

| ao_group | block weight | parts present that cast shade |
|---|---|---|
| `body` | 0 | all |
| `shell` | 0 | the shell only; its edge is also traced on the block shape, and the stronger edge is kept |
| `cap` | 1 (seen only on the block) | shell and cap |
| `trim` | 0 | shell and trim |

Any other `ao_group` stops the finish with an error that names the template. Swatch patches get edge 0 and
shade 1. The colours come from the crew's own `masks` node group, through an emission swap, so the finish bakes
exactly what the live materials show.

**The trace rule.** Each template is traced on its first copy, in `crew.place` order. That gives one bake per
template and the same answer every run. If another copy's surroundings matter more, a body script can name it:
`trace={'wheel': 2}` or `trace={'wheel': 'wheel.br'}`. A mirrored copy is measured unmirrored (same size, same
texels). The report's `trace.copies` lists which copy each template used.

**Maps.** `crew.mats.use_baked(masks)` switches every crew material to read the baked masks. The maps are then
baked through an emission swap, at each template's own shape (work, or block for `cap`), so every map agrees with
the masks texel for texel:

- base colour (written as sRGB);
- roughness and metal;
- emission, when any material has an `emit` socket;
- the normal map (tangent space), with `normal=True`.

The ORM picture is linear: R is the wide shade (masks B), G roughness, B metal. With `bake=False`, R is 1 and the
file has no occlusion.

**Surface texture goes through the same bakes.** Grain, soft patches and chips set in the materials (`README.md`,
section 5) reach the game files only as far as the base colour and the ORM picture can hold them:

- The bake's texel is the limit. The digger's full copy has 1.5 mm texels at 2048, and grain finer than about two
  texels bakes to nothing (its specks are about 4 mm for that reason). The light copy's map is coarser still: its
  512 colour map keeps the soft patches and chips, not the fine grain.
- Texture that needs a normal map is not in the digger's recipe: it was built with `normal=False`.
- The texture costs bytes. With the grain the web export kept the digger's whole 2048 colour map (it shipped 1024
  before), and the web copy grew from 4,226,516 to 6,288,132 bytes.

## 5. The texture layout numbers (`report['uv']`)

- `coverage`: the share of the atlas islands own. The test body's full copy is 0.604, the lite 0.537, the heavy
  0.627.
- `px_per_cm_lowest`, `px_per_cm_median` and `px_per_cm_p05`: the base-colour texel density on the body, with
  `px_per_cm_lowest_in` naming the template. The drop-in spec's yardstick is 12.3 px/cm for something seen from
  1.5 m.
  - The full copy at 2048 gives 17.57 / 17.62.
  - The lite copy at 512 gives 4.19 / 4.2.
- `stretch_worst_p99` and `stretch_worst_in`: how far the unwrap stretches texels.
- `gap_px`, `mips_the_gap_survives`, `overlap_texels`, `islands`, `islands_grown`, `packs`.
- `islands_without_a_texel`: islands too small to own a texel. They take a neighbour's colour, and a warning names
  them.

## 6. The rig map and `crew.data`

The finish sets these keys itself:

- schema, id, slug, skill, colour, root;
- forward `+Z`, up `+Y`, left `+X`, units `m`;
- `height_m`, `block_edge_m` and `size_working_m`, measured from the meshes;
- meshes, the `block` morph, markers, collision and `expect_nodes`.

A body's value for any of these is ignored, with a warning.

It reads and checks these `crew.data` keys:

- `note`;
- `eyes`: each side's `joint`, `upper_lid` and `lower_lid` must be joints of the crew, or the run fails;
- `clips`: must be a table of clip name to `{length, loop, ...}`;
- `look`: defaults to `{reference: None, game_camera: None}`.

Every other `crew.data` key passes straight through into `rig-map.json`. The report's `rig_map_data` lists which
keys were read, passed through and missing. `crew.extras` goes onto the root node's extras.

**The lite run** (`lite copy fits the rig map`) checks:

- the same joints, meshes, morph and nodes (name, parent, extras, mesh, skin);
- node places within 1e-6 m;
- the same rig map apart from the three sizes, and each size at most 2 mm larger than the full copy's;
- fewer triangles, and a smaller atlas (read from the PNG header).

## 7. The checks

A check that fails sets `ok` to false and is listed in `errors`.

| check | what it means | limit |
|---|---|---|
| `read-back points` | The GLB is read back from its own bytes and drawn in numpy as an engine does (morph first, then skin). This happens at rest, at each check pose and as the block, and is compared with `crew.stage()` at the same pose. | worst point < 0.05 mm |
| `read-back normals` | the same, for normals | < 1.0° |
| `nodes` | every node the rig map expects (root, joints, both meshes), every marker and the collision node, each exactly once | none missing, none twice |
| `markers` | each marker is an empty node with `extras.marker` | all |
| `morph` | the only morph is `block`, on `<slug>-shell` | exact |
| `morph weights` | the shell's default weights are `[0]` (working shape) | exact |
| `bind matrices` | the inverse bind matrices are translation only | exact |
| `joints at rest` | joint nodes carry a translation only, no turn and no scale | all |
| `collision` | `<slug>.collision` is a closed box with no skin | closed |
| `every island painted` | No texel an island owns is unbaked, Blender pink (a missing texture), pure black in the base colour, or NaN, in any map. | all zero |
| `masks traced` | every mask texel was baked | 0 unbaked |
| `layout` | no two islands share a texel, and the gap is at least `margin_px` | overlap 0 |
| `16-bit indices where they fit` | a mesh with at most 65,535 points uses 16-bit indices | |
| `lite copy fits the rig map` | lite run only (section 6) | |
| `.blend key check` | tripo-blender's `blend_key_check.py` on `raw_dir` | exit 0, nothing listed |

**Warnings.** These don't fail the run, but read them:

- `crew.stage()` could not hold a sheared placement. Section 10 has the details: the file is right, but Blender
  pictures of that pose are off.
- `raw_dir` sits in a working copy that git doesn't ignore. Keep its `.blend` out of every commit.
- `crew.collision()` was never called, so the collision box is the rest bounds.
- A `crew.data` key was overridden by the finish.
- The packer turned a kept map, so no island was turned.
- An unwrap folded, so that template keeps the plain projection.
- Texels are shared by two faces of one template, under the limit.
- An island is too small to own a texel.

A layout fault stops the run with a message that names the template and what to change. The faults are:

- a `uv='keep'` map whose faces lie on top of each other;
- an unwrap that folds even as a plain projection;
- every template is a swatch.

## 8. Pictures and look_check

Pictures go in `OUT_DIR/pictures/<stem>.*`:

- `live-vs-baked.png`: one row per view. On the left is the crew's live materials; on the right, the staged body
  wearing the baked maps, with the same camera and light. The report gives the mean difference per view (0-255
  sRGB) in `pictures.mean_diff_live_vs_baked`.
- `normal-off-vs-on.png` (with `normal=True`): the baked body without the normal map on the left, with it on the
  right, and the mean difference.
- `atlas.png`: six panels:
  - the islands, by template;
  - the masks;
  - colour;
  - ORM;
  - normal;
  - emissive.

  Texels no island owns are shown at a third of their brightness.
- `look-ao.png` / `look-ao_crew_reach.png`: look_check's occlusion picture against the shape's own shade. The
  first uses look_check's reach (a quarter of the body); the second uses the reach the crew traces with. These are
  numbers to watch, not pass or fail: the crew's shade is traced per ao_group with a 3 cm reach on purpose.
- `look-normal.png` / `look-normal_without_map.png`: the baked normals against a copy with every hard edge rounded
  1.5 mm, and the same body without the map as a control.

**The normal switch.** On the test body the normal map adds little, because its edges are modelled:

| copy | live vs baked, mean diff (hero, back, block) | normal off vs on | normals over 25°, with map / without |
|---|---|---|---|
| full, 2048 | 0.22 / 0.15 / 0.28 | 0.05 / 0.03 / 0.04 | 1.19% / 1.35% |
| lite, 512 | 0.26 / 0.15 / 0.30 | 0.06 / 0.03 / 0.07 | 1.33% / 1.42% |
| heavy, 2048 | 0.22 / 0.15 / 0.27 | 0.05 / 0.03 / 0.04 | 0.90% / 0.99% |

The map raises the mean angle (full: 1.35° to 1.51°) because it also carries the chip bump. On the web copy it
costs:

- full: 676,908 B of download (a fifth of the file) and 1.4 MB of GPU memory, at 1024²;
- lite: 197,786 B (a third of the file) and 0.35 MB, at 512².

Leave `normal=False` unless the pictures show what it adds. The two sheets for the test are in
`~/ai-runs/aetherwild-demo/look/gearlings-3d/work/finish-test/full/pictures/` (a job's work folder, not part of
the kit: it was still there on 10 December 2026).

## 9. After the finish: clips, the web copy and its checks

Run these from the worktree, with Node from fnm (`PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`). The
lite copy uses the full copy's `rig-map.json`.

For a real body, `run/build.zsh SLUG WORK` runs this whole section with the body's own clips
(`clips/SLUG.mjs`) and its config `WORK/web/export.yaml` (the digger's is `run/examples/digger/export.yaml`), and
`run/gate.zsh SLUG WORK checks` then runs the engine's 19 checks (`engine-tests/gearlings/TEST-PAGE.md`). The
commands below are the test body's, to show what each step is.

**Clips** (the test's are in `clips/finish-test.mjs`: `spin` turns the wheels 360° in a 1.0 s loop; `fold` takes
the block from 0 to 1 over 0.8 s):

```
node tools/art/gearling-crew/write_clips.mjs OUT/testbody.plain.glb tools/art/gearling-crew/clips/finish-test.mjs \
    OUT/testbody.clips.glb --rig OUT/rig-map.json --report OUT/testbody.clips-report.json
node tools/art/gearling-crew/write_clips.mjs OUT/testbody.lite.plain.glb tools/art/gearling-crew/clips/finish-test.mjs \
    OUT/testbody.lite.clips.glb --rig OUT/rig-map.json --report OUT/testbody.lite.clips-report.json
node tools/art/gearling-crew/write_clips.mjs --check OUT/testbody.clips.glb tools/art/gearling-crew/clips/finish-test.mjs \
    --rig OUT/rig-map.json                       # exit 0 = PASS; the same for the lite copy
```

**The web copy** (`export_web.mjs`, with one model entry each for the full and lite clip files):

```
node tools/art/export_web.mjs CONFIG.yaml --cache CACHE_DIR
```

The test's config is `~/ai-runs/aetherwild-demo/look/gearlings-3d/work/finish-test/web/export.yaml` (a job's work
folder; a config kept in the kit is the digger's, `run/examples/digger/export.yaml`). It uses the
stand-in's `gearling` preset unchanged, except `detail_views: [eye.l]`. Each model entry lists `source`,
`preset`, `before_first_play`, `manifest_extras: all`, `expect_markers` and `expect_nodes`.

**The emissive flag.** A sparse emissive map (black except two small eye islands) fails the tool's mip-chain
guard at its 2×2 and 1×1 levels:

| copy | 2×2 | 1×1 | limit |
|---|---|---|---|
| full | 28.63 dB | 30.14 dB | 31 |
| lite | 26.51 dB | 29.68 dB | 31 |

`mipmap_filter: lanczos3` changes nothing. When the guard fails, nothing is written (exit 4). The test waives it
per entry, with a comment saying why:

```yaml
quality_thresholds: { mip: { chainColorPsnr: 26 } }
```

A real Gearling with glowing eyes will meet the same flag. Section 10 has the options.

**The web checks:**

```
node engine-tests/gearlings/tools/inspect-export.mjs OUT/testbody.clips.glb WEB/testbody.glb --json > inspect-full.json
node tools/art/gearling-crew/write_clips.mjs --check WEB/testbody.glb tools/art/gearling-crew/clips/finish-test.mjs \
    --rig OUT/rig-map.json --tolerance web       # exit 0 = PASS; the same for the lite copy
```

`inspect-export` always exits 0, because it measures and doesn't judge. Read four things:

- nodes `sameNamesInOrder`;
- `extrasDiffer` empty;
- `restTransformMaxDiff` 0;
- the position, normal, UV, morph and clip errors.

The test body's results:

- **Nodes:** 18 nodes, in the same order and with the same extras; rest exact.
- **Skin:** 12 joints; the inverse bind matrices differ by 0.
- **Positions, normals and UVs:** positions at most 0.025 mm off, normals at most 1.06°, UVs 7.6e-6.
- **Morph:** `block` exact.
- **Clips:** the fold's weights exact; the spin's turn at most 0.0019°.
- **Clip checks:** `--check --tolerance web` passes on both copies.

**Sizes and times for the test body** (2026-12-09):

| | full | lite | heavy |
|---|---|---|---|
| triangles | 9,916 | 4,892 | 112,476 |
| atlas | 2048 | 512 | 2048 |
| read-back worst | 0.000171 mm | 0.000166 mm | 0.000172 mm |
| plain GLB | 6,364,348 B | 939,696 B | 10,460,940 B |
| web GLB (Brotli) | 3,300,832 B (3,232,915) | 616,832 B (559,526) | not exported |
| finish, total | 111.3 s | 56.4 s | 107.5 s |
| of which pictures + look_check | 55.0 s | 50.1 s | 58.3 s |

- The web copies need 14.9 MB of GPU memory together, as ASTC/BC7.
- Where the full copy's time went:
  - layout 15.4 s, of which 14.7 s was two CONCAVE packs;
  - masks 25.3 s;
  - map bakes 8.9 s;
  - maps 4.8 s;
  - GLB 0.04 s;
  - read-back 0.07 s.
- The heavy copy's layout took 4.6 s, because one pack was enough.
- The export took about 15 s for both copies with its cache.
- Two runs of the same body give byte-identical GLBs (the same sha256), so a rerun never changes a file that
  nothing changed.

## 10. Known limits, and what crew_kit / crew_mats should change

- **Shear in `crew.stage()`.** An uneven scale on a joint with a turned child makes a sheared placement. A
  Blender object can't hold one, so the staged picture of such a pose is off (test pose 2: 3.02 mm). The
  read-back compares against what `stage()` means (`delta @ inst.matrix` from `crew.joint_mats`) and reports
  `stage_lost_mm`. The file is right. The fix belongs in `crew_kit.stage()`: bake a sheared placement into a mesh
  copy, as it already does for the shell.
- **Emission.** `crew_mats` has no call for emission, so `test_body.py` wires the BSDF's Emission Color and
  Strength and `socks['emit']` by hand. A `mats.emit(material, rgb, strength)` that does the same would keep
  bodies from hand-wiring it.
- **ao_group names.** These are checked only when the finish starts. `crew_kit` could refuse an ao_group outside
  `MASK_RULES` when the part is made.
- **The collision node has no material**, which follows the stand-in's `standin.plain.glb`. The drop-in spec
  (rule 31) asks for a fully transparent material for viewers that ignore extras. Which one wins is the lane's
  call. Adding it is a few lines in `finish_glb.write_glb`.
- **Emissive in the web copy.** The emissive map trips the mip-chain guard (section 9), and at 2048 it costs about
  5.6 MB of GPU memory for 30 KB of download. Pick one of three:
  - an emissive `max_size` of 512 in the preset;
  - a preset-level waiver for the emissive's mips;
  - eyes on their own material with an emissive factor and no texture.

## Know-how

**What worked:**

- **Read-back.** The finish reads the written GLB back from its own bytes (numpy, no Blender) and draws it the way
  an engine does. Comparing that with the crew's own staging at rest, at the check poses and as the block catches
  wrong axes, wrong winding, a lost morph or a wrong skin, to 0.0002 mm. Put a sheared pose among the check poses.
- **Mask ownership.** Masks go in one picture, baked per ao_group with explicit rules for who casts shade. The
  maps are then baked through those baked masks, so colour, ORM and masks agree texel for texel. The baked
  picture comes within 0.15 to 0.30 of 255, mean, of the live one.
- **Finding unbaked texels.** Target images start at alpha 0, so a texel the bake missed is found by alpha. Every
  map reports `unbaked = 0`, with no guessing. Then come the bleed rings and a coarse-to-fine fill, so no mip ever
  reads an empty texel.
- **The trace rule.** Each template is traced on its first copy, and the rule is overridable. That makes the bake
  deterministic: two runs gave byte-identical GLBs.
- **Packing to a measured gap.** The gap is measured on the rastered owner picture, and the margin is retuned
  until it lands in `[margin, 1.5*margin+1]`. The packer's own margin is not to be trusted.
- **Masks EXR.** Saved as half float with ZIP: 6.9 MB at 2048 instead of 67 MB.

**What to watch out for:**

- A sparse emissive map fails `export_web.mjs`'s mip-chain guard at the tiny mips, and nothing is written. Decide
  the emissive policy before the first real Gearling export (section 10).
- `crew.stage()` loses shear, so Blender pictures of sheared poses are off. The file isn't.
- The CONCAVE packer is the slowest step: 3.5 to 7 s a pack at 2048, and 1 to 4 packs a layout.
- `raw_dir` under `aetherwild/art/3d/` is untracked but not git-ignored. A `git add -A` would take the `.blend`.
- `--heavy` in `test_body.py` makes 112k triangles, not 60k. Use it as an upper bound for timing.
- `import crew_kit` writes a `__pycache__` beside it unless the importing script sets
  `sys.dont_write_bytecode = True` first. `test_body.py` does now.

**Checks that prove it:**

- `res['ok']`, and every entry in `report['checks']`.
- Look at `pictures/<stem>.live-vs-baked.png`, beside the live render: the same colours, with nothing missing,
  pink or black.
- Look at `atlas.png`: no island edge bleeding a foreign colour.
- `write_clips --check` exits 0 on the plain and the web copies.
- `inspect-export` shows the same nodes in the same order, exact rest and morph, and errors within the numbers
  above.
- `blend_key_check.py RAW_DIR` exits 0 and lists nothing.
