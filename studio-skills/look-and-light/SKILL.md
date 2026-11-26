---
name: look-and-light
description: Turn a look the user approved (a painting, a style frame) into targets a job can check, then build and measure it in a 3D game. Covers one sun and one air for every surface, light colour, tone curve, darks and a glow budget, sun shadows, grounding patches, haze and mist, instanced grass, leaf-card trees, glowing glass and numerals, outlines, and each feature's cost per frame. Use it before any job that builds or fixes lighting, shading, materials, shadows, fog, mist, glow, bloom, tone mapping, colour grading, outlines, grass or trees, or that judges the picture against a painting; and whenever a check says black shade, washed-out glow, something outshines what must read first, things float, mist looks like a wall, light snaps or flickers, or the look costs too much. Has tested measuring scripts for gray per region, brightest places, hero check, ink contrast, patch A/B, boxes, flicker.
---

# Look and light

This skill covers the method: reading an approved look as numbers, building the light so every surface shares it, and proving the result on the game's own pictures. It holds no look. What a game looks like (its painting, palette, what glows and why, its bars) is the user's call and the game's own files; Riverheart appears below only as evidence. Other skills own the neighbours: **playcanvas-web** (making the app, devices and fallback, wiring post effects, shader warm-up behind a loading cover, shader rules, leaks, device loss), **build-checks** (the gate, films, frame pulls, contact sheets, and running the check and look jobs as jobs), **world-building** (placing the land and things), **work-spots** and **movement-and-camera** (framing what must be seen), **tripo-blender** (making models). Styling PlayCanvas's own lit material is described here as the look method (what the one material does); the engine calls behind it are in playcanvas-web.

What the user asked of the picture on Riverheart, 2026-11-24 (their words, `~/Code/nerdy-games/docs/decisions.md`): "I also want to make sure we're paying attention to the details that make or break this visually in terms of an immersive experience for the game. We also need to focus on the textures and the lighting, the elements, and how they blend together." and "Also I would like to get as close as possible to the textures, layout and elements in the visual rendering, that is the whole point of creating them and approving the look." For another game, its own approved look and the user's words for it decide.

References (read when you reach that part):
- `references/build-recipes.md`: how each feature was built, with the formulas and the Riverheart file to copy the method from. Read before building any feature in Steps 3 to 6.
- `references/riverheart-evidence.md`: Riverheart's measured numbers, costs and judge results, build by build. Read when you need a comparison, never as a default for another game.

## Steps

### 1. Turn the approved look into a bar (before building)

1. Collect what the user approved: the painting or pictures, its written look, and every later ruling. Where a ruling and the painting differ, the ruling wins; list each case at the top of the bar. Don't add looks, colours or meanings of your own; ask the user, with a recommendation, when something isn't settled.
2. Crop the painting's own pixels, enlarged 2x, one crop per detail that makes or breaks the picture, with plain names (`light-on-a-surface`, `waters-edge`), plus one sheet of all crops with their names. Riverheart's visual bar job made 26 crops and two sheets in about 30 minutes (`~/ai-runs/riverheart/wed/notes/visualbar.md`, 2026-11-24 23:13-23:45).
3. Write the bar as tables by area (light, textures and materials, the elements, how they blend, motion, a clean picture, and whatever else the look needs). Each item: an id, what good looks like, its crop, how to check it (stills tied to camera names, film moments tied to times, numbers from the scripts below), an owner, and a mark on the items the target viewer would notice first. Add a "left out on purpose" list so nobody adds those things back. A small script that checks every item has an owner, every named crop exists and the marks are right keeps it honest (Riverheart's `~/ai-runs/riverheart/wed/visual-bar/work/owners.mjs` checked 81 items, 18 marked; it is tied to that page's format, so copy the idea).
4. Measure the painting's crops with the same scripts you will run on the game (`brightest.mjs`, `regions.mjs`), so a bar can say "the painting shows N% gray here". Example: the monday-math lane compared its waiting glass with the painting's 76% gray (`~/ai-runs/riverheart/wed/notes/monday-math.md`, 2026-11-26).

### 2. Build one style frame in the engine first, and measure it

Before the world exists, build one frame of the look with stand-in shapes and judge it beside the painting. Riverheart did this as its look test (`~/Code/nerdy-games/riverheart/checks/look/LOOK-TEST.md`, 2026-11-24 about 18:40; runner `tools/look/look-test.mjs`).
1. Take it at the size you judge at, and also: in a gray copy, with bloom off (nothing may need bloom to read), on the low tier, on the fallback device, from a cold shader cache, and at a few real screen sizes, timed. Hold any animated glow at its hardest moment (a breathing glow at the top of its breath, when "dimmer" is hardest).
2. Make the gray copy and the beside-the-painting pictures with ffmpeg (proven on Riverheart's frame and painting, 2026-11-26; the gray copy's mean matched the frame's own gray, 55.4%):
   ```
   ffmpeg -v error -y -i FRAME.png -vf "format=rgb24,colorchannelmixer=.2126:.7152:.0722:0:.2126:.7152:.0722:0:.2126:.7152:.0722:0" FRAME-gray.png
   ffmpeg -v error -y -i FRAME.png -i PAINTING.jpg -filter_complex "[0]format=rgb24,scale=-2:1080,pad=iw+24:ih:0:0:color=0x1b1f24[a];[1]format=rgb24,scale=-2:1080[b];[a][b]hstack=inputs=2[c];[c]split[c1][c2];[c2]colorchannelmixer=.2126:.7152:.0722:0:.2126:.7152:.0722:0:.2126:.7152:.0722:0[g]" -map "[c1]" -frames:v 1 -q:v 2 beside.jpg -map "[g]" -frames:v 1 -q:v 2 beside-gray.jpg
   ```
   (ffmpeg's own `format=gray` uses other weights; the mixer above is Rec. 709, the studio's "gray".)
3. Measure it with the scripts: `hero.mjs` (is the thing that must read first the brightest?), `contrast.mjs` (do marks on it read?), `brightest.mjs`, `regions.mjs`. Inside the game, get each thing's screen box from the engine in the same frame (project its bounds with the camera's world-to-screen) and save them beside the picture.
4. Turn the numbers into a light budget in code with unit tests (Step 3.6), and write the frame's report: what matches the painting, what doesn't, the numbers, the timings.

### 3. Build the light: one sun and one air

1. **One owner writes the scene light every frame:** sun direction, colour and strength, sky, haze, mist and the engine's ambient light. Everything else reads it. On Riverheart `applyDaylight` in `src/world/world.ts` does this, and the world README warns that `scene.ambientLight` set from outside "lasts one frame". Styled shaders read the sun from shared uniforms set each frame (`followDaylight`, `src/stage/lantern-look.ts`).
2. **Every lit material joins one haze.** Keep the set of materials that read the air as weak references, so characters made and destroyed per chapter can still be freed (`setAir`/`takesAir`, `src/render/chunks.ts`). Give each system's uniforms its own prefix (`rh_airA` beside the world's `rh_mistSun`) so two systems on one material never clash (`src/render/README.md`).
3. **Light colours:** do the maths in linear light and hand the engine sRGB (`new Color(r, g, b).gamma()` in PlayCanvas), as `world.ts` does for the sun and ambient.
4. **Shade:** lift the shade instead of pushing shadow strength toward 1. Riverheart's fill for characters is the mean of the sky and ground light, lifted toward a floor when the sun is low (at most 2.2 times) and greyed a little (`shadeLight`, `src/world/daylight.ts`); stone and wood get a bounce term from the sunlit ground on their undersides (`world.ts`).
5. **Darks:** the tone curve and grade crush low channels, so measure what survives in your game: draw a dark ramp in shade at each time of day and read it with `regions.mjs`. Riverheart's grade took about 0.065 off every channel and nearly all of one under 0.1, so nothing that stands in shade could have a channel under about `0x61` (about `0x75` for a grey in the later, darker shade), and drawn light of about 0.04 and under showed as black (draw intended darks at 0.06 or more) (`src/world/README.md`; `~/ai-runs/riverheart/wed/notes/fix2-land.md`). The lasting fix for a black surface is a paler base colour; a shader "keep dark" lift is a stopgap (`land.md`, 2026-11-25).
6. **Glow budget:** set every glow level in one unit, scene light before tone mapping with 1.0 about a white wall in full sun, and check the budget with a pure function and unit tests: rank order (what must read first is brightest), margins for the others, a bloom threshold that only the top rank passes, slow and gentle pulses. Riverheart: `checkBudget` in `src/render/light-budget.ts`, tests in `test/render/look.test.ts`; its margins are its own (evidence file).
7. **Tone curve and bloom:** a neutral curve turns anything well above white toward cream, so keep a coloured glow's body about 1.2 to 1.6 times white with only a hot core near white (Riverheart's gold read cream at 2.4; `fix1-math.md`, commit 90a7d8b). Draw halos as sprites or shapes so the picture reads with bloom off; keep bloom for the high tier with a threshold only the top rank passes (`src/stage/look-rig.ts`). Fade a glow when the camera comes within about three of its radii, or a close camera gets a screen-wide wash (`fix1-math.md`).

### 4. Shadows and grounding

1. **Sun shadows:** one directional light with cascades. Riverheart held `SHADOW_PCF3_16F`, 4096, distance 1600, 4 cascades, distribution 0.9, bias 0.3, normal offset 0.12 from Build 1 (2026-11-24) to Build 4 (2026-11-26) (`world.ts`); those are in its units, so tune for yours.
2. **Leave expensive casters out:** cut-out leaf cards, grass blades and small props cast nothing. A tree crown's shade comes from dark balls inside its clumps plus plain balls only the shadow maps see (`src/world/leaf-cards.ts`: "cut-out cards cost the sun's shadow maps far too much"; `docs/GRASS.md`: blade shadows "cost a lot and mostly add noise").
3. **Keep the fog type, shadow type and material features the same at every time of day,** so one shader warm-up covers all of them (`src/render/README.md`; the warm-up itself is in playcanvas-web).
4. **Ground every standing thing:** one soft patch per object at its real footprint (a board keeps its corners), darkening toward a deep blue-violet share of the sky light, never toward black, and dimming with the sky so no patch glows at night (`patchColour` in `src/world/standing.ts`, 5b67c2c; `deepUnder` in `src/player/ground-shadow.ts`, 587626a, 2026-11-26). Prove each with an A/B pair and `patchdiff.mjs` (Checks).
5. **Where water meets things:** rings, a wandering wet band and a bright line at the edge; look4 judged "the water's edge and rings" as holding in Build 4 (`~/ai-runs/riverheart/wed/notes/look4.md`).

### 5. Haze, mist and materials

1. **Use your own haze with the engine's fog off,** so the air can change with the time of day without rebuilding shaders, and start it some way out so near things stay clear. The formula is in `references/build-recipes.md` (`src/world/haze.ts`, `chunks.ts`).
2. **Paint mist once into one map on the CPU** and let every lit surface and the soft mist cards read it; thin low cards when seen from above. Test the map, not the picture: no steep steps between cells, banks that only thicken, bands not sheets (`test/world/mist.test.ts`). This fixed look2's "wall or sheet" must (cc4601c, 2026-11-25).
3. **One lit material for everything** (ground, grass, trees, buildings, characters), so all take the same sun, shadows, haze and style. On PlayCanvas this is the engine's own lit material with code at its hook points: wrapped diffuse, a rim with a per-material mask biased to the sun, grain, light through thin parts, glow from nearby lights, the shared air (`src/render/chunks.ts`; ENGINE-CHECK.md "What worked"). Set every custom uniform on every material that carries the code, "because a shader reads whatever the last material left behind otherwise" (`setSurfaceStyle`). The hook names and engine calls are in playcanvas-web and `references/build-recipes.md`.

### 6. Grass, trees, glass, outlines

Each was built and judged on Riverheart; read `references/build-recipes.md` for the method and files before building one:
- Instanced grass on the lit material: one blade per instance, rank in the free matrix axis, thinning by rank with distance, three blade meshes, wind and a parting map, colour per blade, back light; set each tile's own bounds after joining (Pitfalls).
- Trees from leaf cards: a code-drawn atlas with a distance-to-edge alpha cut at 0.5, cards as shingles lit as the clump's round surface, bark shaded per pixel in limb coordinates, every layer fading out before it gets finer than a pixel.
- Glowing glass and numerals: halo drawn as a sprite, frost faded by its screen-space derivative, numerals from an SDF atlas made in code.
- Outlines: an inverted hull on a child entity, only on what must read; a bending copy for skinned and morphing meshes; skip open or flat surfaces.

### 7. Cost every feature

1. Measure with the frame rate unlocked: at a locked 60 fps the GPU timer is "no measure on this Mac (the chip clocks down when it has time to spare)" (`fix1-land.md`). Launch Chromium with `--disable-gpu-vsync --disable-frame-rate-limit` and compare fps before and after a change (Riverheart's land fixes: 277-310 fps against 306-326, about 0.2-0.4 ms).
2. Cost parts one at a time: hide one part in a fixed view (Riverheart's world page takes `?hide=trees,meadow,mist,...` and `?grass=0`) and read the GPU timer (`device.gpuProfiler.frameTime`; CPU is `updateTime + renderTime`; WebKit's WebGL2 has no GPU timer).
3. Expect run-to-run drift (the same view gave 8.8 and 11.5 ms on two runs); a steadier sign of headroom is holding 60 fps at a bigger size (Riverheart's widest views held it at 2560x1440; `src/world/README.md`).

## Checks that prove it worked

Measure on the game's own page, under the game's own light, in settled frames (see Pitfalls for why). "Gray" is Rec. 709 luma of the picture's sRGB values in %; contrast is worked on linear luminance.

| Check | How | Pass bar |
|---|---|---|
| Brightness against the painting | Gray copies side by side (Step 2); `brightest.mjs`, `regions.mjs`, `boxes.mjs` on the same feature in the game and in the painting's crop | The bar's own number per item, from the painting or a ruling |
| What must read first is brightest | `hero.mjs` on every still where it matters, not only the style frame | Riverheart's look test: 100% of the top 0.1% on the hero, peak on the hero, the brightest thing off the hero named and under the bar |
| Marks read | `contrast.mjs` round each mark and its ground, also at a glow's dimmest moment | The game's bar (`--min`); Riverheart's in the evidence file |
| Light budget | Unit tests on the budget, palette and levels, at the hardest moment, no engine needed | All rules hold (`test/render/look.test.ts` is the example) |
| No black shade | `regions.mjs --under=10,5` on shaded regions at every time of day | The game's bar; record before and after |
| Grounding patches | An A/B pair of the same paused frame with the patches' materials at opacity 0 (Riverheart's `checks/build-4/light/probe.mjs --hide=...`), then `patchdiff.mjs` | No pixel lighter with the patch; shares under 5% and 10% within the bar; checked at night too |
| Mist, haze, daylight | Unit tests on the mist map and the haze and daylight functions (`test/world/mist.test.ts`, `haze.test.ts`, `daylight.test.ts`) | Near things and the main view clear in every light; far things fade; mist in bands with no steep step; every light a real colour; the sun swings the short way; light moves on game time only |
| No flicker, no snap | Film the move at 60 fps; `flicker.mjs`, and again on the same move with the light held still (`--compare`) | No single-frame jump; busy frames match the held-light film (camera, not light). Riverheart's Build 4 sunrise: 0.3% largest jump |
| Speed | Unlocked fps before and after; the game's perf gate (build-checks) | No frame over the gate's limit; the feature's cost written down |
| The look judge | A judge job watches the game's own film at full speed and frame by frame and reads every settled still beside the painting, the bar and its crops; returns JSON fixes `{owner, must, what, where}` (`~/ai-runs/riverheart/demo/demo.js`, `lookPrompt`) | A build passes the look when the judge lists no musts. Riverheart: 32 musts in Build 2, 23 in Build 3, 8 in Build 4 |

Running the judge as a job, with its rounds and owners, is build-checks' part. What it learned on Riverheart: round 1 fixes everything listed, later rounds only musts, at most 12 per owner; each run took 52 to 81 minutes and cost $23 to $34 on Fable at max effort (`~/ai-runs/riverheart/wfrun/demo/out/raw/look2.1.json` to `look4.1.json`). The judges' own first mistakes (a still that caught a fade, wrong film times) were caught by their own re-checks (`look4.md` "Things I got wrong first"), so ask the judge to re-check each must at its time in the film.

## Pitfalls

- **A sine hash goes blocky on WebKit's WebGPU.** `fract(sin(x)*43758.5453)` breaks into blocks there, because WebGPU only promises `sin()` from -pi to pi. Use a sine-free hash: `p=fract(p*0.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z);`. Found: `~/Code/nerdy-games/riverheart/ENGINE-CHECK.md` item 1 (2026-11-24); more shader rules in playcanvas-web.
- **Soft shadows vanish with PCSS's default penumbra.** The engine multiplies it by the shadow's depth range; 0.02 with falloff 1.5 worked. Found: ENGINE-CHECK.md item 2; `src/stage/look-rig.ts`.
- **One rim strength turns grass tips and the ground white.** Give each material its own rim mask. Found: ENGINE-CHECK.md item 3.
- **A model turned black under its outline:** its hull was built inside out. Check winding before adding hulls. Found: ENGINE-CHECK.md item 4 (fixed in `tools/assets/make-ferry.mjs`).
- **Instanced tiles culled by a tiny box.** PlayCanvas replaces each mesh instance's bounds with the render component's when instances join it, so every grass tile was judged by one blade's box at the origin; call `tile.mi.setCustomAabb(tile.box)` after joining. It also cut the dock view's cost by about a third. Found: `docs/GRASS.md` (2026-11-24).
- **Black shade in a new place each build.** Causes found: drawn light of 0.04 or less; colour channels under about `0x61`; shadow strength 0.9 (a beach went navy-black; 0.86 plus a shade floor held); patches drawn toward black on a deck already in shadow (22% of the jetty under 10% gray, against Build 3's 7.7%; toward blue-violet it was 5.8%). Found: `fix2-land.md` (2026-11-26 about 10:39). Still open in Build 4: a sunset roof at `#130101` (look4), bush leaf undersides near-black and a russet sweater at rgb(105, 0, 0) in shade (`checks/build-4/BUILD-4.md`). Measure darks at every time of day, every build.
- **Skin went flat orange in shade** (rgb(153,78,14), look3): the grade crushed its blue. A skin-only lift kept green and blue shares (a spot at (140,73,12) read (139,84,49) after). Found: `~/ai-runs/riverheart/wed/notes/fix2-characters.md`, commit a1527ef (2026-11-26 09:26).
- **Measuring under the wrong light.** The cast's viewer page lit characters at about (0.23,0.27,0.34) against the valley's (0.35,0.42,0.47) (`land.md`); the look test's sun was 1.28 against the world's 2.1 to 2.75 (`src/render/looks.ts`, `src/world/daylight.ts`). Glass that passed the look test read grey, steel or china in Builds 2, 3 and 4 (look2, look3, look4). Measure on the game's own page.
- **A metric that doesn't measure what its name says.** The look test's "rim" is the 95th percentile of the whole cup's disc; once the rim became a thin line it read 80% while the line's own pixels were about 93%. Measure thin features at their own pixels (`boxes.mjs`'s top band). Found: `fix1-math.md`.
- **Other things outshine the hero** in later stills, though the style frame passed: a cream sweater at 95-97% and a caption card at 94% with its highlighted word at 100% (against gold seats peaking at 86%), a mist bank at 91%, a second-rank glow at 92% against its bar of 80% (look3), lamps at 95% with a white haze at 94% (look4) (`~/ai-runs/riverheart/wfrun/demo/out/raw/look3.1.json`, `look4.1.json`). Run `hero.mjs` or `brightest.mjs` on every still of every build.
- **A hero shape drawn too small** leaves part of the hero (or its glow) "off the hero", and it then shows as the brightest thing off it. Proving `hero.mjs` hit this: without the scales' area the brightest pixel off the hero was a scale at 94.4%. Draw every hero part with its glow. Found: this skill's proof, 2026-11-26.
- **A mesh without normals broke every WebGPU frame** in the outline pass ("Vertex attribute slot 1"): give it normals or leave it without an outline. Found: `fix1-math.md`.
- **Outline width from distance alone** made 10-13 px lines in a long-lens shot (look4 must). See To try for a width that holds for any lens.
- **Meshes made at run time cast no sun shadow** in Riverheart through Build 4: "She is in the sun's shadow list in all four of its shadow maps, and nothing tried changed it... A plain box made at run time doesn't cast either, while the world's own meshes do." Cause not found; soft patches stand in. Found: `checks/build-2/BUILD-2.md` item 3. If your game makes meshes at run time, check their shadows on day one.
- **Light that snaps in one cut** to a new time of day (look3, look4; still open in Build 4). Glide the light on game time, and film every change of time.
- **Moving the sun's resting angle changes every glide** between times of day (moving the morning sun's azimuth from -50 to 38 made the sunrise glide swing the sun 112 degrees). Check glides in motion with `flicker.mjs` after any sun change (Build 4 did: 0.3%). Found: `fix2-land.md` (2026-11-26); `checks/build-4/light/README.md`.
- **Judging scenes alone.** A report said "Works" for an effect the film never showed, and a cutscene check that played each scene alone passed one the game never played ("All seven cutscenes play"; six did). Judge the game's own film, and take stills only once the frame has settled. Found: look2's musts on `checks/build-2/BUILD-2.md`.
- **Low-detail parts up close:** hexagon or cube flowers, faceted boulders, stair-stepped far crowns, blob crowns beside leaf cards (look2, look3, look4 polish). One level of detail everywhere is a bar item; check the closest view of each thing.
- **Sparkles on soft-sheen shapes:** fine bumps catch low light and bloom spreads them; anisotropic filtering didn't help. Not fixed (ENGINE-CHECK.md item 8; ideas in To try).
- **A bought package's licence can forbid reading its source with an AI.** Riverheart's grass was built from public methods and the vendor's feature list only, so it could become studio know-how (`docs/GRASS.md`, ENGINE-CHECK.md "The Grassworks license"). Read the licence first.

## Scripts

All in `scripts/`, Node 22 and ffmpeg/ffprobe only (no npm packages; `/opt/homebrew/bin` by default, or set `FFMPEG`/`FFPROBE`). Run with `PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node SCRIPT ...`. Each reads PNG, JPEG or a film frame (`--at=SECONDS`) and writes nothing unless asked. Regions are `name:x,y,w,h`, `name:disc:cx,cy,r` or `name:poly:x1,y1,...` (convex hull), in the picture's own pixels.

- `regions.mjs PICTURE REGION... [--under=10,5] [--json]`: per region n, mean, p5-p95, shares under the dark limits, mean colour. Proven: identical output to Riverheart's `checks/build-4/light/measure.mjs` (sharp) on Build 4's PNGs, and within 0.1 points on a JPEG (decoder rounding).
- `patchdiff.mjs WITH WITHOUT [--min=2] [--box=] [--under=5,8,10] [--mark=OUT.png] [--dark=8]`: what a patch (or shadow, or glow) does to the picture; `--mark` tints darkened pixels cyan and those left under `--dark` magenta. Proven: identical numbers to the original `patchdiff.mjs` on two Build 4 A/B pairs (opening: 18,267 px, p1 5.8, under5 0.6%; lesson: 41,855 px, under5 2.0%); the mark matched an exact recomputation byte for byte.
- `brightest.mjs PICTURE [--cell=96] [--top=8] | x y w h`: the frame's mean gray and its brightest 5x5 spots per cell, or one box. Proven: identical to the visual bar's `gray.mjs` on the style frame (mean 55.4%, top place 94.1%, the look test's own numbers).
- `hero.mjs PICTURE SHAPE... [--shapes=FILE.json] [--top=0.001]`: share of the brightest pixels on the hero, the peak and whether it is on the hero, the brightest pixel off it. Proven: on Riverheart's saved style frame, with the cups' discs rebuilt from `checks/look/measure.json` and a box over the scales, it gave the look test's numbers exactly: 55.4% mean, top 0.1% from 94.1%, 100% on the hero, peak 96.9% on it, brightest off it 91.9% at 1285,872.
- `contrast.mjs PICTURE REGION... [--hi=0.70] [--lo=0.04] [--min=RATIO]`: ink-on-ground contrast per region; exit 1 under `--min`. Proven by the self-test; on the style frame's first cup it read 12.9 to 1 against the look test's 13.06 (the exact numeral box wasn't saved).
- `boxes.mjs PICTURE BOXES.json [--body=l,t,r,b] [--top=0.4]`: body gray and colour, top-band brightest 3x3 (a rim) and peak 5x5 per named box. Proven: identical to the fix2-math lane's `cupgray.mjs` on all ten boxes of the style frame.
- `flicker.mjs FILM [--compare=FILM2] [--width=240] [--changed=2]`: the biggest frame-to-frame jump in mean gray, the top jumps, and per second the busiest frame. Proven: on the Build 4 light lane's own sunrise film (858 frames at 60 fps) it found 0.29% (the README's 0.3%), and the sun-held-still film was as busy at 3-6 s (54-60% against 60-65%), as that lane wrote.
- `selftest.mjs`: makes pictures and a lossless film of known values and checks every script. Run it after any change; it must print "selftest passed".

Game-bound tools to copy the method from (they import the game, so they aren't here): Riverheart's `tools/look/look-test.mjs` (the style-frame run: lab-canvas gray copies, timed runs, cold compiles via `?shadertag=N`), `tools/look/shot.mjs` (a tuning picture without code edits: `--tune='{"sun":{"azimuth":150}}'`), `tools/look/page.mjs` (serves a built `dist/` through Playwright's `context.route`, no port), and `checks/build-4/light/probe.mjs` and `burst.mjs` (set the time of day instantly, pause, hide named patches for an A/B pair, bare pictures with the page's layers hidden, world points projected to the screen, a picture every `--gap` ms).

## To try (not yet proven)

- **Waiting glass lit by the sun** so it reads in daylight from every view: `frostDay = rh_sunColor*(0.28+0.5*lit*lit)+...`, desaturated, body lifted; its notes say 56% to about 72% gray against the painting's 76%. Committed on lane/monday-math (26787fb) only; not merged or built (`monday-math.md`).
- **Outline width that holds for any lens:** width = setting x clip depth x ZOOM / |projection[1][1]|, with ZOOM = 1/tan(22 degrees), so 0.0019 is 2.5 px at 1080 high; orthographic cameras keep distance scaling. Uncommitted in `~/Code/nerdy-games/.helpers/riverheart-monday-characters/src/render/outlines.ts`.
- **A big effect that reads from far away** (a splash): small or missing in Builds 2-4 (look2, look3, look4).
- **The cause of run-time meshes casting no shadow** (above).
- **Far crowns' edges and blobs; flowers at higher detail** (`addBall` detail 1) (look4).
- **Darks by paler base colours instead of shader lifts** (stone about `#a9a59f`, `land.md`); Build 4's open darks.
- **Time-of-day glides instead of cuts; soft-edged water rings** (look4).
- **Sparkle fixes:** smoother bumps, less sheen in low light, or a highlight cap before bloom (ENGINE-CHECK.md item 8).
- **Ship the numeral font:** Riverheart's numerals use the Mac's own rounded font, so another machine draws a plain one (LOOK-TEST.md).
- **A lighter tier that turns on only on weak devices** (the user's call on Riverheart, 2026-11-26, not built), and the visual bar's claim that mist costs most as the picture grows (no measurement found).
- **Tripo for missing detail**, as the user asked on 2026-11-25 ("we should also utilize Tripo where needed"): no look lane used it through Build 4.
- **Colour tables, film grain and KTX2 textures** passed only in browser tests (ENGINE-CHECK.md; playcanvas-web), not in a look yet.
