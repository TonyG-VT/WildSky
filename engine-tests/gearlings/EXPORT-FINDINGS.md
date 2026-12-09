# What the export did to a skinned Gearling with a morph target

Measured 2026-12-08 on the stand-in (`models/standin/`), job gearling-digger. Nothing failed: both models passed every
check the export runs, so it wrote its out folder (it writes nothing unless every asset passed). Its report says
`complete: true`, `partial: false`, no errors, no warnings, no flags. The run took 36 s. Its exit code wasn't captured,
but the out folder being written means it passed.

## What ran

- The tool: `aetherwild/tools/art/export_web.mjs` from the main working copy, tool sha256 `dd1116d1…`. It used
  gltf-transform 4.5.1, meshoptimizer 1.2.0, KTX-Software 4.4.2 and Blender 5.2.3 for the renders.
- The config: `tools/export-standin.yaml`, a copy of the one that ran from the scratchpad. It uses the example
  config's `gearling` preset with `detail_views: [eye.L]`, `seen_from_m: 1.5`, and the geometry settings
  `meshopt: true, position_bits: 14, position_grid: file, texcoord_bits: 16, weight_bits: 8`.
- The models: `standin` (from `standin.plain.glb`) and `standin.lite` (from `standin.lite.plain.glb`). Both list
  `expect_nodes` (root, 17 joints, both mesh nodes and the collision node) and `expect_markers`.
- The command: `node aetherwild/tools/art/export_web.mjs export.yaml --cache cache`.
- How I checked: the tool's own report (`evidence/report.json`), its `--compare A B --structure-only`
  (`"diffs": []`), and `tools/inspect-export.mjs SOURCE OUT`. The inspector decodes meshopt and turns quantized values
  back into floats. Because the export reorders the vertices, it matches each vertex by place, UV, normal and morph
  deltas, then compares values.

## Results (the full copy; the lite copy gives the same answers)

| What | Web copy (`standin.glb`, 139,532 bytes; 28,839 Brotli) | Plain copy (`plain/standin.glb`) |
|---|---|---|
| Skin | Kept: `standin-skin`, 17 joints with the same names in the same order, skeleton `gearling.standin`, inverse bind matrices bit for bit (max difference 0) | Same |
| Morph target POSITION deltas | Kept exactly: float32, meshopt ATTRIBUTES mode with no filter, which is lossless (max difference 0; the biggest delta is 8.7 cm) | Same |
| Morph target NORMAL deltas | Kept exactly: float32, no filter (max difference 0) | Same |
| Morph target name | Kept: mesh `standin-shell` has `extras.targetNames: ["block"]` and mesh `weights: [0]` | Same |
| `weights` channel | Kept bit for bit in all 7 clips. Output is float32, not compressed; key times go through meshopt, lossless. Interpolation is unchanged: STEP stays STEP (2 keys), and LINEAR stays LINEAR in fold and unfold (79 keys, 0 to 1 and 1 to 0) | Same |
| Other channels | 46 channels per clip, as in the source; no key added, dropped or moved (time difference 0); no STEP turned to LINEAR. Lossy, small: rotation int16 with the meshopt QUATERNION filter, at most 0.0030°; translation float32 with the EXPONENTIAL filter, at most 0.060 mm; scale with the EXPONENTIAL filter, at most 0.00023 (scale 1 stays exactly 1; 0.4 moves by up to 0.00023) | Exact |
| Node names | All 25 nodes keep the same names, order and parents, with rest transforms exact (max difference 0) | Same |
| Node extras | Kept: `gearling.standin {standin: true}`, and the 4 markers (`carry-spot`, `chirp`, `socket.top`, `socket.bottom`) `{marker: true}`. The manifest lists them, the mesh's `targetNames` included | Same |
| Collision node | Kept: `standin.collision`, with no material. The manifest lists it under `collision_nodes` | Same |
| Base POSITION | float32 kept, but snapped, at most 0.025 mm off | Exact |
| Base NORMAL | int8 normalized, meshopt OCTAHEDRAL filter, at most 0.91° off | Exact |
| TEXCOORD_0 | uint16 normalized, at most 7.6e-6 off | Exact |
| JOINTS_0 / WEIGHTS_0 | uint8 / uint8 normalized; exact (the stand-in is rigid: each vertex goes 100% to one joint) | Exact |
| Vertex order | **Changed** (meshopt reorders for the GPU cache); vertex counts are the same | Body kept; collision reordered |
| Texture | 256 px source, halved to 128 px UASTC KTX2, judged against Blender renders (worst view SSIM 0.9995, 54.6 dB). Reported "below target", as the stand-in's 256 px atlas is below the texel target | PNG |

Validator (gltf-validator inside the tool): no errors in either copy.

- Plain copy: 2 warnings, both `NODE_SKINNED_MESH_NON_ROOT` on `/nodes/22` and `/nodes/23`, the two skinned mesh
  nodes. They sit under the root, which has no transform, so no transform is ignored. My source gets the same
  warning.
- Web copy: the same 2 warnings, plus `VALUE_NOT_IN_LIST` (`image/ktx2`) and `IMAGE_UNRECOGNIZED_FORMAT`. Both come
  from the validator not knowing KHR_texture_basisu.
- Web copy infos: `UNSUPPORTED_EXTENSION` for EXT_meshopt_compression and KHR_texture_basisu, and `UNUSED_OBJECT` on
  image 0, which only the basisu extension uses.

## What this means for the digger

- The skin, the morph target (positions and normals), its name, the `weights` channel, the node names and the extras
  all go through the export unchanged. Nothing needs a workaround.
- Anything that refers to vertices by index has to read the same copy it checks: the export reorders the vertices.
  This harness never maps vertex indices across copies. Its CPU checks read the plain copy, and the engine reads
  whichever copy it loads.
- Checks on the web copy need these tolerances: scale 1e-3, translation 0.1 mm, rotation 0.01°. The export's own
  error is under those (above). `PASS-MARKS.md` uses them.
- The engine side: PlayCanvas names the morph curve `weight.name.block`, because `mesh.extras.targetNames` exists.
  Its DefaultAnimBinder drops that path, so `page/lib/gearling.js` binds it itself. Whether the web copy morphs
  correctly in the engine is proven separately, by the `checks` part and the `fold` film.
