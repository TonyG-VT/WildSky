# Build recipes: how each look feature was built

The methods behind SKILL.md Steps 3 to 6, each with the Riverheart file that holds a working example (paths under `~/Code/nerdy-games/riverheart/` unless given in full; main at 87bc55b, Build 4, 2026-11-26). The code is TypeScript on PlayCanvas 2.24.0; copy the method and strip the game's names. Numbers are Riverheart's and only show scale.

Contents: 1 the one lit material, 2 light and shade, 3 haze, 4 mist, 5 shadows, 6 grounding, 7 grass, 8 trees, 9 glass and numerals, 10 outlines, 11 costing, 12 splash water.

## 1. The one lit material (PlayCanvas's own, through its hook points)

`src/render/chunks.ts` (`applyStyleChunks`, `setSurfaceStyle`); ENGINE-CHECK.md "What worked". Engine details (chunk versions, both shader languages, passes, `material.update()`) are in the playcanvas-web skill. In short:
- Pixel hooks: `litUserDeclarationPS`, `lightDiffuseLambertPS` (replaced), `litUserCodePS`, `litUserMainEndPS`; vertex hooks for grass: `litUserDeclarationVS`, `litUserCodeVS`, `litUserMainEndVS`. Set each through `material.getShaderChunks(SHADERLANGUAGE_GLSL)` and the same for `SHADERLANGUAGE_WGSL` (`.set(name, src)`), then `material.shaderChunksVersion = '2.24'` and `material.update()`. Main-end code is skipped in `SHADOW_PASS`, `PICK_PASS` and `PREPASS_PASS`.
- The diffuse that replaced Lambert (wrap and toon bands, mixed by a style uniform):
  ```glsl
  float d = dot(worldNormal, -lightDirNorm); float lambert = max(d, 0.0);
  float w = clamp((d + 0.5) / 1.5, 0.0, 1.0); float wrapped = w * w * (3.0 - 2.0 * w);
  float bands = smoothstep(-0.02, 0.04, d) * 0.55 + smoothstep(0.5, 0.56, d) * 0.45;
  return mix(mix(lambert, wrapped, rh_style.x), bands, rh_style.y);
  ```
- Main end adds: a rim of (1 - N.V)^3 with a per-material mask, biased toward the sun; grain (none on what must read cleanly); light through thin parts (fins, cloth, fingers); glow from nearby lights onto what sits over them; the shared air.
- Every material carrying the code gets every custom uniform set (`setSurfaceStyle`), since a shader otherwise reads what the last material left.
- A StandardMaterial's `emissive`, `emissiveIntensity`, `diffuse` and `opacity` reach the shader only on `material.update()`; `setParameter('material_emissiveIntensity', ...)` is ignored (`src/world/README.md`).
- ShaderMaterials of your own (glass, outlines): write the shader once and convert to WGSL by rules (`dialect()` in `src/render/lantern-glass.ts`).

## 2. Light and shade

- One function writes the scene light per frame from a daylight record (sun azimuth, elevation, colour, strength, shadow strength, sky and ground ambient, haze, mist): `applyDaylight` in `src/world/world.ts`; records per time of day in `src/world/daylight.ts`; glides between them on game time (`DaylightGlide`).
- Colours linear in code; the engine gets `new Color(r, g, b).gamma()`.
- Fill for non-world things: `shadeLight(d)` = mean of sky and ground ambient, lifted toward a floor (0.4 luma) by at most 2.2x, and greyed by up to 0.35 of the lift. The look's materials take about 0.62 of the ambient.
- Bounce under trees and on stone: `up = sunIntensity * max(sunDir.y, 0.25) * 0.4`; colour nearer white than the sun (`sunColor * 0.4 + 0.6`), stone 1.5x warmer (`world.ts`).

## 3. Haze (the game's own, engine fog at FOG_NONE)

`src/world/haze.ts`, `src/render/chunks.ts` (`rhAirAmount`, `rhAirTint`):
- density = 3 / (end - start); haze = 1 - exp(-past * density), past = distance beyond the start.
- low mist: h = clamp((top - height) / thickness); low = h^2 * (1 - exp(-past / 1800)) * strength.
- total = min(1 - (1 - haze)(1 - low), most).
- tint = mix(airColour, sunColour, s^2), s = max(dot(viewDir, toSun), 0), so haze toward the sun warms.
- The haze starts some way out (12 units on Riverheart's look test), so the near view stays clean.

## 4. Mist

`src/world/mist.ts`, `mist-field.ts` (`MistPainter`): one top-down map painted on the CPU per state (time of day, banks, lanes), uploaded as a small texture; every lit surface reads it as a veil, and soft cards sample it for the visible banks; low cards thin when the camera looks down on them. Tests in `test/world/mist.test.ts`: neighbouring cells never differ by more than 0.4 of full; a bank only thickens, by under 0.1 per 10 units, and reaches over 0.95; river mist in bands (some cells over 0.6, some under 0.2); a plain function of game time.

## 5. Sun shadows

- `world.ts`: one directional light, `SHADOW_PCF3_16F`, `shadowResolution` 4096, `shadowDistance` 1600, `numCascades` 4, `cascadeDistribution` 0.9, `shadowBias` 0.3, `normalOffsetBias` 0.12. Shadow strength per time of day 0.5 to 0.86 (`daylight.ts`).
- Shade-only casters for tree crowns: plain balls drawn only into the shadow maps (`applyShadeOnlyChunks`, `src/world/leaf-cards.ts`).
- PCSS (if used): `light.penumbraSize = 0.02; light.penumbraFalloff = 1.5` (`src/stage/look-rig.ts`). Riverheart dropped PCSS and SSAO as the dearest parts (ENGINE-CHECK.md: the look with them cost 2.3x the cheapest on WebGPU, 2.9x on WebGL2).

## 6. Grounding

- `src/world/standing.ts` (`patchColour`, `Underfoot.applyDaylight`), `src/player/ground-shadow.ts` (`deepUnder`): a soft patch per standing thing, round under round things and reaching past them, a board's corners kept; colour a deep blue-violet share of the sky light (blue > red > green, every channel over the black line by day, under 0.015 at night). Tests in `test/world/standing.test.ts`.
- A/B pictures for the check: pause the game, take the frame, set the patch materials' opacity to 0 and `update()`, take it again (`checks/build-4/light/probe.mjs --hide=NAMES`), then `patchdiff.mjs`.

## 7. Instanced grass on the lit material

`docs/GRASS.md`, `src/world/meadow.ts`, `src/world/influence.ts`:
- One instance per blade; its matrix carries place, facing, height and width, and the free axis carries a rank 0..1 in planting order: `[c*w,0,-s*w,0, 0,h,0,0, s*rank,0,c*rank,0, x,y,z,1]`, then `mi.setInstancing(vb, true)`.
- The vertex shader keeps low ranks with distance and widens the kept blades, so thinning follows a circle round the camera and never pops; tiles store blades in rank order and draw `instancingCount = ceil(full * keep)`. Blade meshes of 7, 3 and 1 triangles by distance.
- Wind: gust noise travelling with the wind plus per-blade flutter; blades keep their length as they bend. Parting: a top-down influence texture the hand and characters stamp soft rings into (128x128 cells in the engine check), fading over about a second.
- Colour per blade, darker at the root, in patches; sun through the blades from behind "is most of what makes a low sun look right".
- `castShadows: false`, `receiveShadows: true`, then `tile.mi.setCustomAabb(tile.box)` for every tile after the render component is made.

## 8. Trees from leaf cards

`src/world/leaf-atlas.ts`, `leaf-cards.ts`, `bark-shader.ts`; the trees job's notes `~/ai-runs/riverheart/wed/notes/trees.md` (2026-11-25, done 18:20):
- Atlas drawn in code, 1024 square, 2x2 tiles (sprays, a bunch, a far canopy). Channels: R lightness, G warmth, B twig, A distance to the nearest leaf edge (0.5 on the edge). Cutting at A = 0.5 keeps edges sharp up close while the smaller mip levels melt into soft masses far off.
- Cards lie on their clump like shingles, leaned toward the viewer only enough never to show edge-on; lit as the clump's round surface (light on top, dark beneath), with a darker inside and light through the outer shell.
- Bark per pixel in the limb's own coordinates (around in ridges, along in ridge widths): plates, wandering furrows, flakes, knots, moss at the foot on the shaded side; "Each layer fades to its average before it would be finer than a pixel".
- Tests (`test/world/trees.test.ts`): the atlas is the same every run; each tile's cover between 0.15 and 0.5; tile edges under alpha 64; ridges in fours; the seam meets itself; no knots on thin limbs; card and wood-corner budgets.
- The job's own checks: before and after views, a contact sheet with the painting on top, a 36 s film, 60 fps in nine views; the world build went from 1,100 to 1,170 ms.

## 9. Glowing glass and numerals

`src/render/lantern-glass.ts`, `src/render/numerals.ts`:
- Glass as ShaderMaterial lathe meshes; the halo drawn as a sprite so the glow reads with bloom off.
- Frost from a UV hash grid, faded where it would shimmer: `1.0 - smoothstep(0.25, 0.7, fwidth(fq.x) + fwidth(fq.y))`.
- Numerals from an SDF atlas made in code from a canvas font: 96x128 cells, exact Felzenszwalb-Huttenlocher distance transform. Ship the font file, or another machine draws a different face (LOOK-TEST.md).
- An emissive disc with no normals broke the outline pass on WebGPU: give every mesh normals.

## 10. Outlines

`src/render/outlines.ts`: an inverted hull (a copy with `CULLFACE_FRONT`, pushed along the normals in the vertex shader, on a child entity), only on characters and what must read. Skinned and morphing meshes get a copy built on the engine's `transformCoreVS` and `normalCoreVS` so it bends with them; a per-mesh step back keeps lines out of folds. Skip open or flat surfaces (a hull paints over the inside of an open boat). Null the borrowed `_morphInstance` before destroying a copy. Until Build 5 the width was `setting * distance`, which grew to 10 to 13 px in long-lens shots. Since Build 5 (`src/render/outlines.ts`, the characters lane, 26 Nov) both outline shaders divide by the lens: width = the look's width x depth x zoom / `matrix_projection[1][1]`, zoom = 1 / tan(`OUTLINE_LENS` / 2) with `OUTLINE_LENS` = 44, the lens the old width was tuned through, so a line is 2 to 3 px at 1080 high through every lens. The engine check's cheapest look (hard 1-tap shadows plus outlines on 140 shapes) cost 2.1 ms on WebGPU.

## 11. Costing a feature

- GPU: `device.gpuProfiler.enabled = true`, then read `device.gpuProfiler.frameTime`; CPU: `app.stats.frame.updateTime + renderTime` (`src/stage/stage.ts`, `src/world/preview.ts`).
- Unlocked: Playwright's Chromium with `--disable-gpu-vsync --disable-frame-rate-limit`, fps sampled per step (`~/Code/nerdy-games/.helpers/riverheart-fix1-land/checks/tmp/land/fps-run.mjs`, scratch).
- One part at a time: `?hide=ground,river,trees,rocks,quay,meadow,mist,sky,falls,places`, `?grass=0`, `?cards=0` on the world's preview page (`src/world/README.md`).

## 12. Splash water (Build 5)

`src/render/effects.ts` (the math-splash lane, 530b847, merged in Build 5; `~/ai-runs/riverheart/wed/notes/math-splash.md`). What made the thrown-up water read as cotton: round sprites lit as balls (sphere normals, soft grey undersides), near-opaque everywhere, growing as they rose and falling slowly. What made it read as water:
- each piece stretched along its own screen velocity (up to 3.6 times), its head at the particle and its tail trailing the way it came, with strand noise stretched along that axis;
- alpha from a thickness field (body x strands x cover): up to 0.4 while thin, near 1 only where thick; thin is clear water with the sky in it (and the sun through it against the sun), thick is white with blue-grey shade between strands (sun x (0.12 + 0.8 lit^2) + sky x 0.6), glints on the strand crests;
- crisp broken outlines, a faster fall (0.55 g, drag 0.6), break-up into strands as it falls (age pushed up by fall speed), and froth where spray lands;
- fine noise faded by how many pixels a sprite covers (size / (pixels a unit x distance)), or far shots shimmer.
The big splash used 240 pieces (half of them a thinner fringe) and 260 drops. Before and after were shot at the same moments from the cutscene camera (fov 12 at 120 units), from above (38 degrees up) and from a far stand-in (71 units off, fov 34), on WebGPU and WebGL2.

