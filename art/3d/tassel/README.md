# Tassel's game file

Tassel is the companion: an apple-sized brass bead in a knot of softly glowing cream rope, with big eyes behind
brass-rimmed glass, a small open smile, a brass cap, and a full, soft plume of cream yarn with a band of thin
pale-blue strands on a brass stem, that streams with the wind and points the way. This folder holds the game file.
It is built from Tripo's models by `tools/art/tassel_kit.py`, every time, so don't edit the .glb by hand: change the
kit and rebuild.

## The file

| | |
|---|---|
| File | `art/3d/tassel/tassel.glb` (glTF 2.0, binary) |
| Bytes | 9,710,500: images 6,579,191, animation 225,024, geometry and skin 2,802,860, padding between them 13, the JSON chunk 103,384, and the headers 28 (the file's 12 and each chunk's 8) |
| sha256 | `5abf0b27b96914263c6c148895d26c9fe531d8f2cb07c9faee9426e3784f44b4` |
| Triangles | 59,062 (the lead's ruling 4: no fixed budget, the whole file up to about 60,000; the kit's `TRI_RANGE` is 8,000 to 60,000); Blender counts the same |
| Vertices | 39,968 (counted in the file, where vertices are split along UV seams and sharp edges) |
| Meshes, nodes | 15 meshes, 41 nodes; the scene has two top-level nodes, `tassel` and `tail` |
| Skin | 1: `tail.rig` (its `skeleton`), 21 joints |
| Clips | 5, reference only |
| Textures | PNG, inside the file: one 2048 x 2048 set, `tassel_color` (colour and alpha, 2,868,373 bytes), `tassel_normal` (2,806,443) and `tassel_mr` (metal and roughness, 362,001), and the glow, `tassel_glow`, at 1024 x 1024 (542,374) |
| Materials | `tassel_body`, `tassel_thread`, `tassel_glass` |
| Check | `gltf-transform validate`: 0 errors, 0 warnings, 0 infos, 0 hints |

The web copy (KTX2 textures, meshopt) is made from this file by `export_web.mjs`, which another job owns.

## Rebuild

From the `aetherwild` folder:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python tools/art/tassel_kit.py -- --renders RENDERS_DIR
```

This file was made with exactly:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python tools/art/tassel_kit.py -- --work /Users/tony.guillaro/ai-runs/tassel/fix3/fix-1/work3 --renders /Users/tony.guillaro/ai-runs/tassel/fix3/fix-1/renders
```

It wrote the file in 365 s (the tail's sweeps took 231 s of that; the rest is the bake, the ray tests and the
export) and the renders in 54 s, 7 min 1 s in all, on this Mac (Apple M5 Max, Blender 5.2.3), with a second build
running beside it. It needs Blender 5.2 and `gltf-transform`, which the kit finds in
`~/.local/share/fnm/aliases/default/bin` by itself. It exits 0 when the file was written and every check passed,
and 1 when a check failed (the file is still written, so it can be looked at); the log then ends with the problems,
or with `problems: none`. Leave out `--renders` to build the file only. It spends no Tripo credits: the kit only
reads Tripo's files.

Repeating a build: this file and a second build made beside it into another folder (its own `--work` folder,
`--out` elsewhere, no renders) are byte-identical, with the sha256 above, and so were the two builds before them.
An earlier pair on 2026-11-02 differed only in 2 of the tail's tangent numbers, by 0.0001: Blender's exporter rounds
normals and tangents to 4 decimals, and a value on a rounding border can land either side. The asset critic's
rebuild of an earlier kit differed in 3 texels of the colour map and 3 of the glow map, by 1/255 each. So the
geometry, the clips and the JSON rebuild exactly, but the tangents and the colour and glow maps can differ that
little: to check a rebuild, compare the JSON, the decoded accessors (within 0.0001) and the decoded texels (within
1/255), not the sha256.

| Option | What it does |
|---|---|
| `--out GLB` | where the file goes (default `art/3d/tassel/tassel.glb`) |
| `--work DIR` | keeps the in-between files: the four texture PNGs, the built scene as a .blend and `stats.json` (default `/tmp/tassel-kit`) |
| `--renders DIR` | after the export, loads the exported file into a fresh scene and makes the check renders (listed below) |
| `--renders-only` | renders the file at `--out` without building it |
| `--quick` | skips the Cycles bake (flat colour where Tripo's maps go) and runs lighter sweeps and ray tests, for layout checks only |
| `--stop-after STAGE` | `parts`, `atlas`, `bake` or `rig`: saves the .blend at that point and stops |
| `--no-validate` | skips `gltf-transform validate` |

To run the kit from a copy outside the repo, set `TASSEL_REPO=/path/to/aetherwild`: the sources and the default
`--out` are then found there.

The inputs, in `art/3d/source/tripo/tassel/`:

- `low/tripo-out/tassel-low-decimate-9c04881e/model.glb`: Tripo's 19,000-triangle model (bead, knot, eyes, mouth
  and top cap in one mesh) with an 8K colour map and 4K metal, roughness and normal maps.
- `segment/segv2-detailed/tripo-out/tassel-segv2-292eaa19/model.glb`: Tripo's mesh segmentation (v2,
  "detailed") of the same mesh, 138 parts. Tripo's smartsegment failed on this model seven times ("Segmentation
  pipeline failed (code 1001)", refunded), so the kit uses segment v2's parts plus its own split by colour,
  metal and place.
- `tripo-out/tassel-hi-5c91f107/model.glb`: Tripo's full-detail model of the same Tassel (1,876,767 triangles, 8K
  maps). The knot's colour, normals and occlusion are baked from it.

Kept from Tripo: the bead with its face (its seam, rivets and face plate; the face keeps all of Tripo's faces and
the back is decimated from 2,464 to 1,400), and the knot, decimated from 10,802 to 7,953 faces (7,952 after one
loose face is dropped), with textures baked from Tripo's own maps (the knot's from the full-detail model).
Remade as smooth turned brass: the top cap and the bottom knob. Tripo's were faceted and the bake drew hard panels
on them, so the kit drops them and turns new ones (lathes about the knob-cap axis, with the profiles measured from
Tripo's own mesh: the cap 32 round, the knob 24 round). The bead round the knob, out to 20 mm from the axis (65,608
texels), where Tripo's fine rings crumpled once decimated and baked, is painted the same plain turned brass. The
back port's torn boss ring is remade as a turned flange 36 mm across (a skirt tucked 1 mm into the bead, a rolled
edge, a fine groove and a low dome up to the stem's foot); the 183 bead faces under it are dropped.
Replaced: Tripo's painted eyes (pressed flat, 1,845 vertices moved by up to 5.5 mm, with a round hole of 17.6 mm
radius cut for each new eye) and its mouth (cut out).
Dropped: the nine loose rivets round Tripo's eyes, its little side stub with the tuft and the nut beside it, the
knot's frayed loose end by the stem, and a stair of brass ledges under the face (29 faces).
Made new in code: the eyes, the mouth, three patches over the holes the dropped parts left, a brass filler in the V
under the face, seven rope wraps over the knot's bare patches, 16 caps over the knot's own small holes, the stem and
the tail.
Tidied: after decimation, 3 repeated faces and 56 faces in loose bits and pieces are dropped: ten loose bits of 1 to
9 faces (among them two little lumps by the bottom knob and a 9-face speck at the back-low) and a 17-face piece of
bead, 7.7 mm across, that stood at least 5.1 mm off the bead's shell among the ropes at the upper back on Tassel's
right (it read as crumpled foil between the ropes; the kit now drops any such piece under 10 mm across, at least
3 mm off the shell and within 2.5 mm of a rope, and logs it). 15 faces are turned to face out like their
neighbours; 13 bead points that stood on top of the knot (up to 4.5 mm; pale flakes) are tucked under it; the 20
knot points that rose over eye.R's rim are pushed out round it; and any face that a camera can meet from behind
first gets a twin facing the other way (see "Checked by the kit"). No two faces in the file share the same corners.

## Axes and the root

- Metres. glTF axes: +Y up, +Z forward (where the face looks), +X Tassel's own left (on the right of the
  picture when you face it).
- The root node `tassel` sits at the bead's centre with no rotation or scale. Code moves and turns it.
- The scene has two top-level nodes: `tassel` and `tail`. `tail` is the skinned tail mesh; glTF ignores the
  transforms above a skinned mesh, so it is kept at the top. Its joints are under `tassel`, so it goes wherever
  `tassel` goes. Add the whole scene, not only the `tassel` node.
- A node's transform in the file is its rest pose, and motion goes on top: rotation = rest rotation x motion.
  Angles follow the right-hand rule: about +X, positive tips the top forward (an eye looks down, a lid closes);
  about +Y, positive turns the front toward Tassel's left.

## Nodes

Each node's origin is its pivot. Positions are in the parent's frame, in metres.

| Node | Parent | Pivot | Axes | What moves it |
|---|---|---|---|---|
| `tassel` | scene | the bead's centre (0, 0, 0) | +Y up, +Z forward | code: moves and turns all of Tassel |
| `body` | `tassel` | the bead's centre | as `tassel` | the reference clips bob and wiggle it; code may too |
| `bead` | `body` | the bead's centre | as `body` | nothing; it holds the bottom knob and the brass filler in the V under the face too |
| `cap` | `body` | on its axis at the collar's lower rim, (-0.0015, 0.0459, 0) | as `body`: +Y up along the knob-cap axis | nothing; code may spin it about +Y |
| `knot` | `body` | the bead's centre | as `body` | nothing |
| `mouth` | `body` | the bead's centre | as `body` | nothing |
| `plug` | `body` | (-0.0453, -0.0090, -0.0138): the middle of the patch over the side stub's hole, on Tassel's right | as `body` | nothing; it is three separate patches, painted as the deep shade between ropes: the side stub's and the knot's loose end's lie under the wraps, the nut's shows between the wraps at the right-back |
| `stem` | `body` | its foot on the back port, (0.0073, -0.0062, -0.0484) | local +Y along the stem to its mouth: 3.0 deg toward Tassel's right of straight back, 5.9 deg down | nothing |
| `eye.L` | `body` | the eyeball's centre, (0.0140, 0.0000, 0.0325) | turned 25.8 deg about +Y: local +Z out of the socket, +Y up, +X toward Tassel's left | nothing |
| `eye.L.ball` | `eye.L` | the eyeball's centre | rest: turned 15 deg toward the nose (-15 deg about local +Y) | code: looks (yaw about local +Y, positive toward Tassel's left; pitch about local +X, positive down), within 13 deg of rest |
| `eye.L.glass` | `eye.L` | the eyeball's centre | as `eye.L` | nothing |
| `eye.L.rim` | `eye.L` | the eyeball's centre | as `eye.L` | nothing |
| `eyelid.L` | `eye.L` | the eyeball's centre | as `eye.L` | code: blinks, turning about local +X from 0 (open, hidden in the rim) to 125 deg (closed) |
| `eye.R` | `body` | the eyeball's centre, (-0.0140, 0.0000, 0.0325) | turned 25.8 deg toward Tassel's right; otherwise as `eye.L` | nothing |
| `eye.R.ball` | `eye.R` | the eyeball's centre | rest: turned 15 deg toward the nose (+15 deg about local +Y) | code: looks, as `eye.L.ball` |
| `eye.R.glass`, `eye.R.rim` | `eye.R` | the eyeball's centre | as `eye.R` | nothing |
| `eyelid.R` | `eye.R` | the eyeball's centre | as `eye.R` | code: blinks, as `eyelid.L` |
| `tail.rig` | `body` | the bead's centre | as `body` | nothing; it holds the joints (the skin's `skeleton`) |
| `tail.root` | `tail.rig` | inside the stem, (0.0068, -0.0072, -0.0578) | local +Y along the tail's rest direction (-0.05205, -0.10357, -0.99326) | nothing: it holds the strands' roots inside the stem |
| `tail.01` | `tail.root` | 0.02 along +Y: the stem's mouth, (0.0058, -0.0093, -0.0776) from the bead's centre | local +Y along the tail toward the tip | code: stream and point |
| `tail.02` to `tail.20` | the joint before | 0.015 along the parent's +Y | local +Y along the tail toward the tip | code: stream and point |
| `tail` | scene | no transform | | its joints: one mesh skinned to `tail.root` and `tail.01` to `tail.20` |

Every node, all 41, carries its own extras: `part`, `kind`, `source` (`tripo` or `remade`) and `moves`; the eye
frames add `axes` and the eyeballs `rest_turn_deg`. No node but the eye frames, the eyeballs, the stem and
`tail.root` has a rest rotation (the kit checks `body`, the lids and `tail.01` to `tail.20`). The dotted names change
in some engines: see "Names in engines". `pivots_parts.png`, `pivots_eye.png` and `pivots_tail.png` in the renders
draw every pivot with its axes.

## The mouth: what I chose

- Tripo painted its mouth into the bead's texture, and the kit's re-bake smeared it: a pale band with a stepped
  edge ran across the top, and the new eyeballs and socket cups poked through its upper corners as white wedges,
  so up close it read as a mouth full of teeth. So the kit cuts Tripo's mouth out and builds a new one in code,
  where Tripo placed it (1.5 mm to Tassel's right of the middle).
- A clean open smile, 12.7 mm wide and 7.9 mm tall at its middle, its corners 0.7 mm up, over its own closed
  pocket (263 faces on a 23-point rim): dark red inside with a small pink tongue, 3.3 mm deep at most. The pocket
  keeps at least 1 mm (`MOUTH_EYE_CLEAR`) from both eyeballs and socket cups, and clears that by 0.11 mm more, so
  nothing behind it can show through, in any look or blink.
- The face round the smile is pressed onto the face's sphere (8 vertices, by up to 0.35 mm), and the bead is painted
  clean face-plate brass out to 2.2 mm from the smile's outline, fading back into Tripo's texture by 3.4 mm (4,353
  texels), so no trace of Tripo's old lip shows along its top edge; the 178 texels of the old mouth's red left on
  the face plate are turned to brass too. The face plate keeps 25% of the normal map's tilt (95,592 texels), so it
  reads as smooth polished brass. Under the smile, from 2.5 mm below its lowest point (fading in over 1.5 mm), the
  face plate's colour is softened and its normal made flat (`FACE_LOW_CLEAN`, 9,393 texels), so Tripo's pale
  squiggles there are softened away and the brass stays smooth down to the ropes. The mouth is its own node and
  mesh (`mouth`, 423 triangles, `tassel_body`), painted in its own corner of the texture.

## The eyes: what I chose

- Tripo's eyes were flat paint on the face, so they couldn't move. The kit presses them flat, cuts a round hole
  for each eye and builds a new eye in code from four parts on one pivot at the eyeball's centre: a brass rim
  with its socket cup (the eye's own rim, no goggles), a clear glass lens, an eyeball (white, iris and pupil)
  that turns behind the glass, and a brass lid.
- Big and friendly: the rim is 39 mm across on a 100 mm bead, the lens 33.2 mm, the eyeball 19.9 mm in radius
  (its opening 53 deg, the white seen to 56.6 deg). The iris is warm amber shading to brown with a darker ring at
  its edge, 33 deg in radius on the eyeball (about 65% of the lens's width, as the concept draws it); the pupil is
  round and big, 18 deg (about half the iris).
- The glass shows: the lens is 4% opaque in the middle and rises to 30% at its rim, where glass catches more
  light, and a faint curved band of sky crosses the dome's upper part, so the eyes read as behind domed glass
  without hiding the iris. Its apex is 9.1 mm over the lip, 0.26 mm clear of the lid's path.
- The highlight: a soft oval catchlight and a small glint, painted on each lens, so they stay put while the
  eyeball turns, the way a reflection does. Each lens's pair is placed so that, seen from the front, both eyes
  show it on the same side of the pupil, as one light would: the catchlight 5.0 mm above each pupil and 3.9 mm
  toward Tassel's right (the picture's left), the glint 3.6 mm below the pupil and 2.4 mm toward Tassel's right.
  The eyeballs are satin (roughness 0.40 on the iris and pupil, 0.45 on the white), so they add no sharp glint of
  their own to disagree with the painted one.
- The rest gaze: Tripo's face puts the sockets 25.8 deg out from straight ahead, and each eyeball rests turned
  15 deg toward the nose, so each gaze points 11 deg out. At rest the irises therefore sit a little toward the
  outer side of each lens. The lead's ruling 7: the rest gaze stays as built; it is not re-centred.
- Looking: code turns `eye.L.ball` and `eye.R.ball` up to 13 deg from rest, any way. At the limit toward the
  nose the iris slips up to 4 deg under the rim, as an eye does at its corner; every other way it stays in the
  lens.
- Aiming (the lead's ruling 7, `eyes.look.aim`): one shared gaze. Take the target's direction d from the midpoint
  of the two eyeballs' centres, in `body`'s space (the eyeballs ride on `body`: +Z straight ahead, +X Tassel's left,
  +Y up), every frame after any bob, sway or turn of `body` and `tassel`: yaw = atan2(d.x, d.z) (positive toward
  Tassel's left), pitch = atan2(-d.y, hypot(d.x, d.z)) (positive down). Within the 13 deg limit (sqrt(yaw^2 +
  pitch^2)), both eyeballs turn by that same yaw and pitch from their rest turns (rotation = rest x yaw x pitch).
  Past it, the eyes hold the limit in the target's direction (yaw and pitch scaled down to 13 deg) and code turns
  `tassel` by the remaining yaw and pitch past the limit. The clips aim the same way.
- Blinking: each lid is a thin brass shell on the eye's pivot. Open, it sits turned up and back inside the rim,
  out of sight, so the open eye looks as the concept does. A blink turns it 125 deg about local +X, down over the
  eyeball and under the glass, and back: close in 0.10 s, hold one frame, open in 0.17 s, the close and the open
  each eased by smoothstep (3u^2 - 2u^3). The lids are satin brass (roughness 0.44, `LID_ROUGH`, from their own
  band of the brass swatch), so a closed eye reads as a soft lid under the glass, not a mirror dome.
- No knot shows inside either rim: one of Tripo's ropes crossed eye.R's rim at its upper outer edge, so the kit
  pushes the knot's points there (20 of them, from 16.6 mm off the eye's axis) out round it, at their own height,
  to just beyond the rim's outer edge, after the bake, so the texture stays put.

## The knot: what I chose

The lead's ruling 11: a round, twisted, softly glowing rope, never creased paper.

- The knot is Tripo's, decimated from 10,802 to 7,953 faces (`DEC_TARGET` 8,000), so its ropes keep their round
  outline. It is shaded smooth but for folds sharper than 90 deg (`KNOT_SHARP_DEG`): 1,075 creases inside the knot
  are made smooth and 940 sharp edges remain, so the ropes don't break into flat, paper-like facets.
- Baked from the 8K source: the knot's colour, normals and occlusion come from Tripo's full-detail model
  (1,876,767 triangles, 8K maps; 1,291,626 of its triangles lie over the kept knot). Of the knot's 928,623 texels,
  861,101 (92.7%) took that bake, 41,122 a thin bake of it and 26,400 kept the low model's bake; the kit fails the
  build if under 90% take the main bake. So the plies' twist, the grooves between them and the fibres are Tripo's
  finest.
- The occlusion (median 0.91 over the knot, darkest tenth 0.45) darkens the knot's colour in its crevices (x 0.45
  where fully occluded, `KNOT_AO` 0.55; the median factor is 0.95).
- The glow lies in the grooves only: the occlusion, averaged over about 0.6 mm of thread (`KNOT_GLOW_BLUR`), sets
  it, from none where a groove starts (1 - occlusion 0.16) to 55% of the warm cream-gold deep in it (0.58;
  `KNOT_GLOW_GROOVE`, `KNOT_GLOW_SCALE`), and the crowns of the ropes get none (`KNOT_GLOW_FLOOR` 0). Its median over
  the knot is 0 and its 90th percentile 0.52; 19.8% of the knot's texels lie more than half way into a groove. So in
  sun the ropes keep all their light and shade, and in shade the grooves glow warm between darker crowns: lit from
  within, never evenly paler like paper.
- The deep shade between ropes: where the knot left small gaps, 16 caps close them (their edges on average 0.8 to
  4.4 mm from their middles, 113 triangles, one hollowed by up to 1.5 mm), so no sky or bare inside shows through. They, and the three patches
  (`plug`), are painted the deep shade between ropes (`REG_GROOVE`: plain dark thread, sRGB 171, 129, 68, glowing at
  0.275 of the glow colour), so they read as the shadowed gaps between ropes.
- Fewer, larger UV islands: the knot is unwrapped rope by rope. Tripo's 64 segment parts on the knot are its
  islands (905 seam edges between them), unwrapped angle-based and packed larger, so the baked bead and knot cover
  51.8% of their 1536 px square of the texture (1,222,486 texels). Faces the unwrap folds over each other, or
  squeezes to almost nothing (under a quarter of their part's median texels per mm, `UV_SQUEEZE`), are unwrapped
  again on their own (53 folded and 226 squeezed in the first pass, 10 squeezed in the second), so no texel lies
  under two faces and no face is painted from a sliver of texels: after packing, 0 faces on the bead, cap and knot
  are under that quarter (the kit fails the build above 12). Before this, 207 faces on the knot's upper left had
  been squeezed so that they showed as one flat glowing patch; they now read as rope like the rest.
- The thread's colour is graded from Tripo's (median sRGB 211, 171, 116) toward the concept's warm pale gold
  (`YARN_SRGB`): its median is now 230, 189, 117 (per-channel gains 1.21, 1.24 and 1.02, highlights rolled off
  smoothly above 0.8 so they keep their detail). The wraps and the tail follow it.
- The wraps: Tripo's knot left bare patches on Tassel's right and back-right (where the side stub and its nut sat)
  and on its left-back (where the knot's frayed loose end came out of its socket). Seven rope wraps made in code
  (1,428 triangles, joined into the `knot` mesh) cover them: four cross the right side (three side by side across
  the gap and a short one by the stem) and three sweep down and back on the left-back. Each follows its own path
  over the bead: an arched rope 15 mm wide and 5.2 mm high whose edges sink 1.2 mm into what lies under it,
  closed underneath by a flat strip between its two edges, and whose ends dive under the knot's ropes over their
  last 7.5 mm. They are 85, 91, 92, 55, 88, 76 and 78 mm long. Each is unwrapped along its own length (u round
  the rope, v along it) and painted from the knot's own colours: three plies twisting at 40 deg to its length,
  repeating every 33 mm with no seam, with fibres and soft shading, and the glow in their grooves as on the knot
  (90th percentile 0.53).
- Under the face on Tassel's left, where Tripo's bead ended in a stair of ledges that caught the sky like loose
  flakes, a brass filler (27 triangles, part of the `bead` mesh) closes the V between two ropes. It is painted
  from the face plate's own brass round its 15 edge points (median sRGB 231, 158, 65), darkening by up to 8% toward
  its middle, so it reads as the face plate curving in under the rope, not as a hole.
- Judged in three.js r186 (the look critic's setup: an environment map, AgX, a sun; the knot 0.3 m away from ten
  directions, the glow on and off, in sun and in shade; `sheet_knot_sun.jpg`, `sheet_knot_shade.jpg`): every side
  reads as round, twisted rope. The knot's contrast (90th over 10th percentile of its luminance) with the glow on is
  0.93 to 0.97 of the contrast with it off in sun and 0.96 to 1.08 in shade; in shade the grooves (the most
  emissive tenth of its pixels) are 1.22 to 1.45 times as bright as the crowns (the brightest third, with the glow
  off, of its least emissive half) and warmer (red over blue 1.58 to 1.66, the crowns' 1.36 to 1.58), where with the
  glow off they are darker (0.58 to 0.76 of the crowns); the brightest pixel is sRGB 218 in sun and 185 in shade, so
  nothing blooms.

## The brass: what I chose

The lead's ruling 12: polished warm golden brass, keeping the seam, rivets, face and mouth.

- Tripo's brass was dull orange (median sRGB 195, 144, 76, roughness 0.46). The kit scales every channel of the
  bead's colour so the brass's median becomes sRGB 235, 168, 74 (`BRASS_SRGB`; gains 1.52, 1.40 and 0.95), and
  centres its roughness on 0.26, keeping every texel of Tripo's brass within 0.20 to 0.34 (`BRASS_ROUGH`), so it
  shines like polished brass, never a mirror and without a plastic sheen. The new brass parts (rims, stem and
  flange, cap, knob) share a swatch of the same colour and roughness with a faint brushed grain, darker and rougher
  in cavities such as the stem's inside; the lids are satin (above).
- The brass has a faint warm glow of its own (the body material's emissive map, `BRASS_GLOW`): 0.055 of a warm
  orange (sRGB 1.0, 0.62, 0.30) on all of it, and up to 0.135 where the bead meets the knot's ropes (median 0.10
  there), as if lit by them. three.js can't reflect the knot's light onto the brass, so without it the brass read
  khaki-olive under a blue sky over grass.
- Along the knot's ropes the bake left pale specks, dashes and stair-steps on the bead, so the bead's texels within
  1.2 mm of a rope (39,607) take the plain brass round them, a little darker right at the rope.
- The face plate keeps Tripo's seam, rivets, face and the new mouth.
- Judged with an environment map in three.js r186 (AgX, a sun; `sheet_brass.jpg`): the face plate's median is hue
  36 to 37 deg at saturation 0.66 to 0.68 under the day sky, and hue 33 deg at saturation 0.53 in the
  RoomEnvironment: warm golden brass, not orange-copper and not olive.

## The tail: what I chose

The lead's rulings 1 to 4 set the tail: about 0.3 m from the stem's mouth (1); a full, soft plume, its side
profile about 0.55, 0.7, 0.85, 1.0 and 0.6 of the knot's height at 20, 30, 50, 70 and 90% of its length, no 5 cm
stretch growing by more than about 25%, one soft rounded mass at the end with the strands' ends as wisps within
its last 4 to 6 cm, 60 to 120 strands of 3 to 6 mm in overlapping bundles, each with its own twist, with no
facets, and a band of thin pale-blue strands through the upper middle from the collar to the tip (2); solid,
closed geometry only, no alpha cards (3); and no fixed triangle budget (4).

- The shape: one full plume of yarn, 0.30 m from the stem's mouth to its tip. Its strands leave the stem's mouth
  (27.2 mm across inside its lip) as wide as the mouth lets them, 26.6 mm tall at the lip, are 34.0 mm tall 6 mm out
  (past the collar's 31 mm ring) and widen at once, with no neck anywhere. Seen straight from the side, its full
  height as a share of the knot's 101.9 mm is: 0% 0.26, 10% 0.44, 20% 0.54, 30% 0.69, 40% 0.76, 50% 0.85, 60%
  0.92, 70% 1.01, 80% 0.97, 90% 0.60. It is fullest, 103 mm tall and 91 mm wide, at 0.22 m (73% of its length),
  then rounds off like a dome into one soft mass. `tail.look_checks` in the extras holds these numbers, and
  `tail_profile_rest.png` in the renders shows the silhouette.
- No sudden swelling: no 5 cm stretch grows by more than 0.241 of the knot's height (the largest is the first 5 cm
  from the stem's mouth; the kit's limit is 0.27). Against the plume's own height there, that first 5 cm grows by
  92%: see "Left for the lead".
- 112 strands of yarn, 3.1 to 5.6 mm thick, in 19 overlapping bundles: 50 round the outside, 38 in a second layer
  under them and 24 in the middle. They are grown as Blender hair curves and shaped by Blender's own hair node
  groups: Clump (each bundle gathers a little toward its guide), Noise (a slow wander per strand, least at its
  end, so the ends stay in one mass), Frizz (fine wisps, only toward the ends) and Smooth. Each bundle sways gently
  across the mass (2 to 4.5 mm over 10 to 18 cm), the whole mass turns 0.35 rad (20 deg) about its middle from the
  collar to the tip with one soft S of 6 mm, and each strand's section is a soft two-ply oval (7% out of round)
  that turns once every 5 to 9 cm, its own way. Every strand is a closed tube of 7 sides, capped at its root inside
  the stem, its points 1.6 cm apart along it (about a joint), so a bend shows as a smooth curve and the plume's
  outline shows no facets.
- The end: the strands end at different lengths over the last 4.5 cm (0.255 to 0.300 m: the outermost about
  0.25 m along, the middle's at 0.30 m, rounding off between them like a dome). Over its last 4.5 cm each strand
  draws in toward the middle (up to 32%), thins evenly over its last 2.2 to 3.2 cm to a point 0.7 mm thick
  (`TAIL_TIP_R` 0.35 mm), and curls 0.8 to 2 mm round the mass, its own way. 36 strands inside the mass part into
  their two plies over their last 20 mm, each ply a closed tube of 5 sides thinning to its own point. So the end is
  one rounded mass whose last few centimetres break into fine wisps. In the side silhouette at rest it is one piece
  at 84% and at 90% of the length (the kit checks 90%: at most two pieces); at 86 to 89% and at 91% a few strands
  stand apart from the rest as a second piece, 5 to 12 mm tall and 0.5 to 1.5 mm off the mass; and from 92% on the
  strands' points stand out as 5 or 6 separate wisps, about 15 of them up to about 1 cm out of the mass's outline
  (the look critic measured 7 to 12 mm). At 0.3 m they read as fine, pointed wisps, like a brush's tip.
- No gaps: a hidden core (a 20-sided tube, 640 triangles), 0.74 of the strands' envelope, fills the plume. Its end
  is rounded, from about 0.22 m to its tip at 0.240 m along the rest axis, under the outer strands' ends (from about
  0.25 m), so no gap between strands shows the sky and the core never shows past the strands' ends. It is painted
  as yarn and wound outward like every other piece.
- The pale-blue band: 11 thin pale-blue strands (3.1 to 4.0 mm) run in one group from the collar to the tip
  through the plume's upper middle, centred 38 deg toward Tassel's right of the top at the collar (the side the
  concept shows; `TAIL_BAND`) and turning with the mass: 7 in the second layer, 2 in the outermost and 2 in the
  middle under them, all within 40.3 deg of the band's middle and none alone. So it reads as a body of fine blue
  strands inside the yarn, seen between the cream outer strands, not as a flat stripe, a row of pinstripes along
  the top or a lone blue lock. With the glow on it stays pale blue (saturation 0.18 in sun and 0.24 in shade, hue
  207 deg).
- Colour and texture: cream (sRGB 234, 188, 99: the knot's graded colour with its chroma x 1.15, `TAIL_CREAM`) and
  pale blue (sRGB 0.50, 0.69, 0.83, its highlights 0.74, 0.86, 0.94). Each strand is painted as soft yarn of three
  plies twisting once round it every 36 mm, continuous along the strand, with fibres lying mostly along it and a
  little fuzz, low in contrast, with matching soft grooves in the normal map; the glow sits in the gaps between the
  fibres. Each yarn region is cut into columns, one turn round a strand to a column (`TAIL_UV_COLS`), so from a
  few metres away (a coarse mip) a strand samples only its own yarn: before, the GPU blended the cream with the
  pale blue and the baked parts beside it, and from behind the tail read grey. In three.js the tail's median
  colour from behind is now hue 39 deg at saturation 0.24 to 0.28 (0.267 from a third-person camera 4 m behind and
  above, `sheet_tp.jpg`). The fuzz is in the texture and the normal map, never in cards.
- All of it is solid, closed geometry (ruling 3): every strand, ply and the core is a closed tube, wound outward
  (positive volume); the mesh has no open edge, no edge shared by more than two faces and no edge under 0.05 mm (the
  shortest is 0.29 mm). It is opaque: no hair cards and no alpha, so nothing shimmers. Every triangle has some area
  in the UVs, the strands' caps and points included, so its tangents are defined.
- One mesh (41,832 triangles in 185 closed pieces: the 112 strands, the 72 fine plies and the core), skinned to
  21 joints: `tail.root`, fixed inside the stem, and 20 moving joints, from `tail.01` at the stem's mouth to
  `tail.20`, 1.5 cm apart: 0.30 m in all.
- Why 20 moving joints, and why 15 of them bend in a turn (`tail.joints_note`): a turn round the side (up to about
  194 deg with the overshoot) spread over the first 15 joints (`bend_joints`, 0.225 m) is under 15 deg a joint, and
  the strands' points lie about a joint apart along the tail, so the bend and the wave stay smooth curves. The last
  six joints (`tail.15` to `tail.20`, the plume's fullest part and its end) run straight on, so the plume keeps its
  shape while it points.
- Clean weights: each vertex follows at most two neighbouring joints, blended linearly between the joints' middles
  by its ring's place along the stem's axis (every vertex of a strand's ring alike, so each ring moves as one);
  inside the stem it follows `tail.root` alone.
- At rest the chain is straight along its rest direction, the stem's axis (3.0 deg toward Tassel's right of
  straight back, 5.9 deg down: the stem's foot sits 7 mm to Tassel's left of the middle, so turned this way the
  plume's fullest part lies behind the head's middle). Streaming and pointing are done by code, by the rules
  below; the clips follow those rules with a fixed air held in body space (see "Clips").

## How the tail streams and points

These rules are in the root extras (`tail.point` and `tail.stream_wave`) with their numbers. All of them work in
body space (the `tail.rig`'s, which is `body`'s): the rest direction, the stem's mouth, the goal, the air and +Y.
So code turns the world goal and air into body space every frame, after any bob, sway or turn of `body` and
`tassel` (`tail.space`).

- The path rule (the lead's ruling 5, `tail.point.how`): big turns go round Tassel's side, away from the face,
  never over the cap and never in front of the face. B is the rest direction with its +Y part removed (straight
  back, level), L = B x +Y (Tassel's left of it), up = +Y. A direction v's heading: yaw = atan2(v.L, v.B) (positive
  round Tassel's left) and pitch = asin(v.up); the goal's are yaw_g and pitch_g, the rest direction's pitch is
  pitch0. The turn is yaw_g itself, round the side the goal lies on.
- The side zone: within 5 deg (`side_zone_deg`) of the seam, |yaw_g| over 175 deg (straight ahead turned 3.0 deg
  toward Tassel's left, at every pitch), the turn goes round the side kept from last frame (Tassel's left to
  start, `default_side`), the long way round if it must, up to 185 deg. The side to keep for the next frame is the
  goal's own outside the zone and the kept one inside it.
- The bend is spread: joint i (`tail.01` = 1) has made the share f = min(i / 15, 1) of the turn. With w =
  smoothstep(45, 90, |pitch_g|) (`pitch_yaw_order_deg`), f1 = 1 - w (1 - 0.5) and f2 = w 0.5
  (`pitch_first_share`), its pitch = pitch0 + (pitch_g - pitch0) min(f / f1, 1) and its yaw = yaw x clamp((f - f2) /
  (1 - f2), 0, 1); it points along cos(pitch) (cos(yaw) B + sin(yaw) L) + sin(pitch) up. Toward a goal near level
  the tail turns and tips together; toward one high above or far below it tips first and turns at the end, where
  turning hardly moves it, so nothing jumps at straight up or down. `tail.15` to `tail.20` point straight at the
  goal.
- Steep goals lift instead (`pole_deg` 60, 80): with q = 1 - smoothstep(60, 80, |pitch_g|), each joint's lift is the
  rest direction turned toward the goal about normalise(rest direction x goal) (L when they are parallel) by
  f (1 + overshoot) of the angle between them, and its direction is that lift slerped toward the path rule's by q.
  A goal steeper than 80 deg only lifts, in one even arc behind the head; between 60 and 80 deg the two blend.
- Joint rotations come from the joint directions with least twist: walking from `tail.01` to the tip, each joint
  takes the shortest turn from where its parent carried it (all joints share `tail.01`'s rest frame).
- Streaming to pointing (the lead's ruling 10): blend each joint's local rotation (slerp, the shorter way) from the
  stream's pose (still running under the blend) to the point's over 0.6 s (`swing_s`), eased by f(u) = 3u^2 - 2u^3
  + k (u^3 - u^2), u = time / swing_s, k = swing_s a c = 0.624 (`arrival_k`). f(0) = 0, f(1) = 1, f'(0) = 0 and
  f'(1) = k, so the tail reaches the goal moving at the speed the overshoot starts at and carries straight on into
  it, with no stop and no hitch.
- The overshoot carries the same slerp on past the point's pose: after the arrival each joint's local rotation =
  slerp(S, P, 1 + a e^(-b t) sin(c t)), where S is the stream's pose at the moment of arriving (held from then on),
  P the point's pose, t seconds from the arrival and (a, b, c) = (0.08, 5.0, 13.0) (`overshoot_abc`); slerp(S, P, x)
  = S (S^-1 P)^x, the shorter way, so past x = 1 it turns on beyond P the way it came, then settles on P. Its peak
  is x 1.047. So the tail overshoots in the direction it was already moving, for every air and goal, not only the
  clips' air: the kit checks it on a grid of airs and goals (below).
- Pointing back to streaming, and every change of side (the goal or the air leaving the side zone on the far
  side; the wave's side near straight up or down likewise), blend the same way over `swing_s`, eased by smoothstep
  (3u^2 - 2u^3): the tail swings back behind Tassel and round the other side, never across the face. Measured by the
  kit on the joints' ends: without the blend they would jump up to 28.5 cm in one frame; blended they move at most
  9.9 cm a frame at 30 frames a second (the wave's side near straight up or down: 4.8 cm unblended, 0.4 cm a frame
  blended). The yarn's own vertices move a little more than the joints' ends.
- Start any new blend (a change of side, a new goal, pointing back to streaming) from the pose on screen at that
  moment, even when another blend is still running: never from a pose the tail has already left.
- Streaming (`tail.stream_wave.how`): the path rule turns the rest direction onto the stream's direction w (the
  base), and a travelling wave runs root to tip on top of it, stronger toward the tip. With k = 0 at `tail.01` to 1
  at `tail.20` and phase = 2 pi (0.5 t - 0.95 k) (`wave_hz` 0.5, `waves_along_tail` 0.95), joint k points along
  normalise(base_k + side A (0.06 + 0.3 k) sin(phase) + up A (0.03 + 0.12 k) sin(phase / 2 + 1.1)) (`side_swing_ab`,
  `up_swing_ab`, `up_phase_rad`), where side = normalise(w x +Y) and up = side x w, except within 5 deg of straight
  up or down, where side is last frame's (+X to start) made square to w. The side swing repeats every 2 s and the up
  swing every 4 s, so the 4 s looping clips hold whole waves.
- The swings shrink toward 180 deg (ruling 5): A = scale x fade, where fade = 1 - smoothstep(60, 180, the base's
  whole bend in degrees) (`swing_fade_deg`; the whole bend is the angle from the rest direction to the base's first
  joint plus the angles between each base joint and the next), so as the base turn nears straight round, the
  swings shrink to nothing.
- The air (the lead's ruling 6, `tail.stream_wave.air`): air = the world's wind minus Tassel's own velocity, both in
  m/s in world space, turned into body space every frame, so the tail trails behind as Tassel flies. The tail
  follows a smoothed air a: each frame a moves 1 - e^(-3 dt / 0.5) of the way to the air (`air_follow_s` 0.5: it
  catches up 95% of a change of air in 0.5 s). The stream's direction w is where the path rule points a joint that
  has made the share smoothstep(0, 1, |a|) (`air_turn_mps` 1.0) of the turn from the rest direction onto a's
  direction (round the side kept from last frame in the side zone, as pointing does): the rest direction in still
  air, a's direction from 1 m/s on, and in between part of the way round the side. So w moves smoothly as the air
  rises and never flips, even with the air straight against the rest direction (Tassel flying backward). The
  swings' scale = 0.25 + 0.75 smoothstep(0, 4, |a|) (`air_calm_share` 0.25, `air_full_mps` 4.0): a small wave in
  calm air, all of it by 4 m/s. The clips keep a fixed air instead: `air_direction` (0, -0.21486, -0.97664), straight
  back and a little down, at scale 1, held in body space.
- The happy wiggle's swish doubles both swings at 2.5 waves a second (its whole period 0.8 s), faded the same way,
  and scaled by the air like the wave (so in calm air it is a quarter of the clip's: see "Left for the lead").
- No flick (the lead's ruling 9): the file has no flick rule or clip (`tail.flick`).
- Reading where it points (as a child sees it, `tail.reads_as`): the direction from the end of `tail.15` to the
  tip of `tail.20` in world space, not the goal the code aimed at.
- In an engine, the tail's bounds must follow its joints: it is skinned and swings up to 0.3 m from where it was
  exported, so a bounding volume computed once goes stale. In three.js set `frustumCulled = false` on the tail mesh
  (one mesh) or recompute its bounding sphere after posing each frame; in Unity use the root bone and Update When
  Offscreen; in Babylon call `refreshBoundingInfo` after posing (`tail.engine_notes`).

## Checked by the kit

On every build (the numbers are this build's; any failure makes the build exit 1):

- The tail's shape against ruling 2 (`tail.look_checks`): the knot is measured as built (101.9 mm) and must agree
  with `TAIL_KNOT_H`, the profile's unit, within 1 mm; the side profile must be within 0.06 of 0.55, 0.70, 0.85,
  1.0, 0.95 and 0.60 of the knot's height at 20, 30, 50, 70, 80 and 90% (0.540, 0.692, 0.854, 1.013, 0.973, 0.604);
  6 mm past the lip the yarn must be at least the collar's 31 mm ring tall (34.0 mm); no step of the profile may
  drop by more than 0.01 of the knot's height between the collar and its fullest (no neck); no 5 cm stretch may
  grow by more than 0.27 of the knot's height (0.241); the side silhouette at 90% must be at most two pieces (one);
  60 to 120 strands (112) of 3 to 6 mm (3.1 to 5.6), all ending within 6 cm of the tip (4.5 cm); and the pale-blue
  band at least 8 strands (11), none alone (0), all within 45 deg of its middle (40.3).
- The tail mesh: closed (0 open edges, 0 shared by more than two faces), every piece wound outward, and no edge
  under 0.05 mm (the shortest 0.29 mm). At rest it touches nothing: no vertex inside the head, no crossing, none
  over the cap or in front of the face, and no yarn crossing the stem more than 6 mm past its mouth (29 crossings
  within those 6 mm, where the strands leave the ferrule over its lip).
- The tail's poses (ruling 5, `tail.point.checked`): the tail is posed toward 240 directions spread over the
  sphere; toward goals in the side zone (straight against the rest direction, and rings 1, 2, 3, 4 and 4.9 deg
  from it, 24 round each, each with the default side, the side toward the goal and the far side; at the middle,
  every side) and just outside it (5.1 and 6 deg); and along the whole seam (pitches -80 to 80 deg every 20, on it
  and 4.95 deg either side, round both sides): 727 goals and air directions, 481 of them in the side zone. Each is
  posed by the point rule (plain, and at the overshoot's peak carried on past the point's pose along the swing from
  the stream in each of 6 airs: the clips', toward Tassel's left and right, up, down and forward), by the swing to
  pointing from the clips' air at 0.25, 0.5 and 0.75 of it, by the stream rule with it as the air at its largest
  swings (scale 1, the most the air rule gives) at 16 moments of the wave's whole 4.0 s period, and by the swish at
  16 moments of its whole 0.8 s period; in the zone every change of side is posed at 0.25, 0.5 and 0.75 of its
  blend, pointing and streaming. Against the bead, knot, cap, plug, mouth and eye parts the kit tests tail vertices inside a part and
  tail triangles crossing a part's triangles, and against the stem tail triangles crossing it more than 6 mm past
  its mouth; no joint may come over the cap (within 45 mm of its axis and 50 mm above the bead's centre) and no tail
  vertex in front of the face (within 45 mm across of its middle line, glTF z above 0.042 m, between heights -0.045
  and 0.040 m); every tail triangle must keep at least 15% of its rest area, and plain pointing must end within
  0.5 deg of the goal. Any hit anywhere fails the build, the side zone and the swish included.
- This build's sweeps, 32,442 poses in 231 s, none of them touching the head or the stem, over the cap or in front
  of the face:

  | Sweep | Poses | Smallest triangle (share of its rest area) |
  |---|---|---|
  | point, in the side zone | 3,367 | 29.8% |
  | point, outside it | 1,722 | 34.7% |
  | side change, pointing | 954 | 37.1% |
  | side change, streaming | 954 | 37.1% |
  | the swing to pointing, in the side zone | 1,443 | 46.0% |
  | the swing to pointing, outside it | 738 | 49.6% |
  | stream, in the side zone | 7,696 | 34.1% |
  | stream, outside it | 3,936 | 38.2% |
  | swish, in the side zone | 7,696 | 34.1% |
  | swish, outside it | 3,936 | 16.5% |

  Plain pointing ends on the goal to 0.000 deg.
- The clips, every frame (30 a second): no tail vertex inside the head, no crossing, no yarn crossing the stem more
  than 6 mm past its mouth, no joint over the cap and no vertex in front of the face in any of them; the smallest
  triangle 33.4% of its rest area (in `point`); the idle clip matches the stream formula to 0.000 deg, and the
  point clip ends 0.001 deg off its goal.
- The arrival (ruling 10): in the point clip the tip's step in the frame just after the arrival must be at most 1.2
  times its step in the frame before (`POINT_ARRIVAL_RATIO`). This build: arrival at frame 18 (0.6 s), the tip's
  steps 31.39, 27.69, 23.46, 18.75 mm before it and 13.22, 7.02, 1.40, 2.85, 5.41 mm after (the overshoot turning at
  its peak): 13.22 / 18.75 = 0.705 times (the log rounds it to 0.71, the extras' `tail.point.how` to 0.70). And for
  every air: 40 airs x 80 goals spread over the sphere, at 30 frames a second, the step just after the arrival must
  be 0.5 to 1.2 times the step just before (`POINT_ARRIVAL_RANGE`): 3,002 cases (198 left out, where the tip moves
  under 4 mm a frame), 0.691 to 0.726, median 0.71.
- Flying backward (ruling 6): Tassel speeding up from still to 1 m/s over 3 s, then holding it 1 s, in still air,
  straight along the rest direction and 3 deg off it either side, the tail by these rules with the smoothed air: the
  joints' ends must move no more in a frame than a blended change of side (9.9 cm). This build: at most 1.0 cm a
  frame. (The rule before, w = normalise(a + rest direction x 0.5), turned w round at once at 0.5 m/s: a 41.6 cm
  jump in one frame.)
- Loops: a looping clip's last frame must come back to its first no further than the largest step inside it.
  `idle` and `look_left_right` come back exactly (0.000 mm and 0.000 deg) for the body, eyeballs and lids, the tail's
  vertices and the tail's joints.
- The head as an engine draws it: rays 0.8 mm apart, with back faces culled and the tail and glass left out. Any
  face a ray meets from behind first gets a twin facing the other way, 0.05 mm off it, unless a face already backs
  it there. The test runs from 96 directions, then 103, 115 and 119 (the rays shifted a half, three quarters and an
  eighth of a step), mending after each, then checks a last time from 109 directions shifted a quarter step.
  Mended: 12 faces on the bead, 34 on the knot, 8 on eye.L's rim, 3 on eyelid.L and 9 on eye.R's rim. Left at the
  last check: 54 of 1,714,621 rays meet a face from behind first, and 3 pass right through the head; the kit allows
  0.02% and 0.002%. The tail at rest, on its own from 40 directions: 1 of 260,731 rays.
- The bake: every baked texel's ray is cast again, as Cycles casts it, to see what it met. A ray that starts inside
  Tripo's surface (between overlapping ropes, or under a rope's overhang at the knot's edge) meets a face from
  behind and would bake that face's inside, so those texels take a thin bake (a 0.5 mm cage and 2 mm rays, where
  its own ray meets a face from the front), or else their part's nearest good texel. This build: on the bead 36,486
  of 293,863 texels met a face from behind and 2,921 met nothing (21,063 taken from the thin bakes, 18,344 from the
  nearest good texel); on the knot 63,533 of 928,623 and 404 (50,524 and 13,413). Under 90% of the knot's texels
  taking the full-detail bake fails the build (92.7%).
- The UVs: no texel under two faces, and at most 12 faces of the bead, cap and knot under a quarter of their part's
  median texels per mm (0).
- The normal map: no more than 2% of the baked texels may still tip behind their surface (0.32%, 3,919 texels);
  then every texel's normal is kept at least 0.1 in front of its surface.
- The PNGs: each is re-encoded losslessly at its smallest and must read back as the same pixels.
- The pale-blue yarn, rendered with the glow on, must keep a saturation of 0.15 or more at a blue hue (180 to 235
  deg) in sun and in shade (`blue_check.jpg`, `blue_check.json`): 0.177 in sun and 0.242 in shade, hue 207 deg in
  both.
- And: Tripo's parts are where they should be (the back port, the side stub, the nut, the loose end, the knob under
  the cap, the stair, four holes); flattening the eyes leaves the mouth in place; the mouth's cut edge is one clean
  loop and its pocket faces out and keeps clear of the eyes; each eye's lid covers the opening closed and hides
  open, its glass clears the lid's path, and its iris stays in the lens (at the limit toward the nose it may slip
  up to 6 deg under the rim; it slips 4); the catchlights land alike; the patches, caps and lathes face out; the
  triangles are inside `TRI_RANGE`, with Blender's count and the file's agreeing; every node code needs is in the
  file; `body`, the lids and `tail.01` to `tail.20` have no rest rotation; and `gltf-transform validate` is clean.

## Names in engines

The parts and joints are named with dots (`eye.L.ball`, `eyelid.L`, `tail.rig`, `tail.01`), and the lead's ruling
8 keeps them. Two engines change them on import (`engine_notes.names` in the extras):

- three.js (GLTFLoader, checked in r186) strips the dots from node and bone names (`eyeLball`, `eyelidL`, `tailrig`,
  `tail01`) and keeps each original in `object.userData.name`: find them by `userData.name`, not by
  `getObjectByName` or `getBoneByName`. The root, `tassel`, has no dot: `getObjectByName('tassel')` finds it, and
  its `userData.name` is `tassel` too, since its display name is `extras.display_name`, not `extras.name`, which
  three.js would have copied over `userData.name`.
- Godot 4.7 turns the dots in node names into underscores (`eye_L_ball`, `eyelid_L`, `tail_rig`), while the
  Skeleton3D's bones keep theirs (`find_bone("tail.01")`), so the same file needs both spellings there.
- Unity, Babylon and PlayCanvas were not checked.

Playing the clips (`engine_notes.clips`): glTF keeps no loop setting for a clip, and three.js plays every clip on
repeat unless told otherwise. Play `point`, `blink` and `happy_wiggle` once and hold their last frame (three.js:
`action.setLoop(THREE.LoopOnce)` and `action.clampWhenFinished = true`), or `point` jumps back to its first frame at
2.5 s; `idle` and `look_left_right` loop. Each clip's own extras carry its `loop` (true or false).

## Extras on the root node `tassel`

| Key | Value |
|---|---|
| `part`, `kind`, `source`, `moves` | as on every node: `root`, the bead's centre, `remade`, code moves and turns it |
| `id`, `display_name` | `"tassel"`, `"Tassel"` |
| `units`, `axes`, `root`, `rotation_rule` | metres; +Y up, +Z forward, +X Tassel's left; the root is the bead's centre with no rotation or scale, and the clips move `body`; rotation = rest x motion, right-hand rule |
| `scene_roots`, `scene_roots_note` | `["tassel", "tail"]`, and why: add the whole scene |
| `sizes_m` | `bead_diameter` 0.1, `tail_rest_length` 0.3, `eye_rim_diameter` 0.039, `eye_lens_diameter` 0.0332, `eyeball_radius` 0.01988 |
| `parts` | the node names: `body`, `bead`, `cap`, `knot`, `mouth`, `stem`, `plug`; per eye `frame`, `rim`, `glass`, `ball`, `lid`; `tail_mesh`, `tail_skeleton` |
| `tail.joints`, `tail.root_joint`, `tail.root_joint_note`, `tail.moving_joints` | `tail.root` and `tail.01` to `tail.20`; `tail.root` sits inside the stem and never moves, `tail.01` starts at the stem's mouth; `tail.01` to `tail.20` |
| `tail.mouth_position`, `tail.rest_direction` | (0.00579, -0.00929, -0.07765); (-0.05205, -0.10357, -0.99326) |
| `tail.rest_length_m`, `tail.segment_length_m` | 0.3; 0.015 |
| `tail.joint_axis`, `tail.weights` | each joint's local +Y runs toward the tip, the chain straight along `rest_direction` at rest; at most two neighbouring joints per vertex, each strand's ring as one |
| `tail.space` | the rules work in body space: turn the world goal and air into it every frame |
| `tail.joints_note` | why 20 joints of 1.5 cm, and why the first 15 share a turn |
| `tail.shape` | the plume in words, with its measured sizes, its strands, its end and its pale-blue band |
| `tail.look_checks` | ruling 2's numbers as built: `knot_height_m` 0.1019; `targets` (want and got at 20, 30, 50, 70, 80 and 90%); `height_at_lip_m` 0.0266 and `height_past_collar_m` 0.034; `growth_5cm_max` 0.241 (from 0.0) and `growth_5cm_max_relative` 0.921 (from 0.0); `runs_at_90` 1; `strands` 112, `strand_diameter_m` (0.0031, 0.0056), `strand_ends_m` (0.2554, 0.3), `tip_radius_m` 0.00035, `frayed` 36; `blue` 11, `blue_outer` 9, `blue_outermost` 2, `blue_from_band_middle_deg` 40.3, `blue_alone` 0, `blue_diameter_m` (0.0031, 0.004); `knot_height_built_m` 0.1019 |
| `tail.flick` | "none for now (the lead's ruling)" |
| `tail.stream` | between asks, the chain trails downwind in the air (the world wind minus Tassel's own velocity) with a travelling wave root to tip, stronger toward the tip |
| `tail.stream_wave` | `how` (the formula, the fade and the swish); `air` (ruling 6, in words, with the flying-backward check) and its numbers beside it, `air_follow_s` 0.5, `air_calm_share` 0.25, `air_full_mps` 4.0 and `air_turn_mps` 1.0; `air_direction` (0, -0.21486, -0.97664) and `air_direction_note` (the clips' air); `wave_hz` 0.5, `waves_along_tail` 0.95, `side_swing_ab` (0.06, 0.3), `up_swing_ab` (0.03, 0.12), `up_phase_rad` 1.1, `swing_fade_deg` (60, 180), `side_zone_deg` 5; `side_change` (the blend, with its measured speeds, and starting any new blend from the pose on screen) |
| `tail.point` | `how` (the path rule, the side zone, the bend, steep goals, the streaming-to-pointing blend and its arrival ease, the overshoot carried on along the swing, the side-change blend, and the arrival checks); `bend_joints` 15, `side_zone_deg` 5, `default_side` (1, 0, 0) (Tassel's left), `pitch_yaw_order_deg` (45, 90), `pitch_first_share` 0.5, `pole_deg` (60, 80), `swing_s` 0.6, `arrival_k` 0.624, `overshoot_abc` (0.08, 5.0, 13.0); `side_change`; `checked` (what the kit checks on every build) |
| `tail.reads_as` | read where the tail points from the end of `tail.15` to the tip of `tail.20` in world space |
| `tail.engine_notes` | keep the tail's bounds following its joints (three.js, Unity, Babylon) |
| `eyes.L`, `eyes.R` | `centre` (+/-0.014, 0.00002, 0.03253), `socket_axis` (+/-0.43476, 0.0007, 0.90055) |
| `eyes.look` | `node`, `rule` (rest x yaw x pitch), `yaw_axis` (local +Y), `pitch_axis` (local +X), `rest_turn_deg` L -15, R +15 and `rest_turn_note`, `look_limit_deg` 13 and `look_limit_note`, `iris_radius_deg` 33, `pupil_radius_deg` 18, `aim` (ruling 7: one shared gaze taken in body space, `tassel` turning by the remaining yaw and pitch past the limit, the rest gaze not re-centred) and `clips_aim` |
| `eyes.blink` | `node` (`eyelid.L`, `eyelid.R`, about local +X), `open_deg` 0, `closed_deg` 125, `close_s` 0.1, `hold_s` 0.0333, `open_s` 0.17, `ease` (smoothstep) and a note |
| `engine_notes` | `names` (how three.js and Godot change the dotted names, and the root's name), `tail_bounds` (as `tail.engine_notes`) and `clips` (play `point`, `blink` and `happy_wiggle` once) |
| `glow` | `material` `tassel_thread`, `emissive_texture` `tassel_glow`, `emissive_factor` 0.85, and a note (where the glow lies, and the brass's own faint glow) |
| `materials` | which parts use which material |
| `clips` | `reference_only` true, `note` (the fixed air held in body space, what each clip keys, the constant joint channels, and which clips play once), `fps` 30, and per clip `seconds`, `loop`, `what` and `keys` (`body.translation`, `body.rotation`, `eyeballs`, `eyelids`, `tail`) |
| `triangles`, `built_by`, `sources` | 59062; `tools/art/tassel_kit.py`; the three Tripo files |

`asset.extras.built_by` names the kit too, and each clip's own extras say `reference_only: true`, its `clip` name
and its `loop`.

## Clips (reference only)

Each clip's extras say `reference_only: true`: the game moves the parts by code, and these only show the
intended motion. 30 frames a second. The tail in them follows the rules of `tail.stream_wave` and `tail.point` with a
fixed air (`air_direction`, scale 1) held in body space, as if the wind turned with `body`; code turns the world air
into body space every frame instead, so its tail differs from a clip's while `body` sways.

| Clip | Seconds | Frames | Loops | What it shows | Keys (channels) |
|---|---|---|---|---|---|
| `idle` | 4.0 | 121 | yes | a gentle float: `body` bobs 6 mm each way every 2 s and sways 2.5 deg each way about +Z every 4 s and 1.5 deg about +X every 2 s; the tail streams back with the stream formula's slow travelling wave (two whole waves a loop, so the loop has no seam) | `body.translation`, `body.rotation` and the tail (65) |
| `point` | 2.5 | 76 | no: play once and hold | the tail swings round Tassel's left side to point straight ahead (+Z) in 0.6 s, arriving at the speed the overshoot starts at (no stop at the goal), overshoots a little on along the swing it came by, settles and holds; meanwhile both eyeballs turn 7.8 deg toward Tassel's left (the side the tail swings round) and 3 deg down from their rest turns, so eye.L ends looking 18.6 deg left of straight ahead and eye.R 3.0 deg right | `body.translation`, both eyeballs and the tail (66) |
| `blink` | 0.4 | 13 | no: play once | both lids close (0.10 s, from 0.02 s), hold a frame and open (0.17 s), each move eased by smoothstep; it keys only the lids, so it layers over any other clip | both lids (2) |
| `look_left_right` | 4.0 | 121 | yes | both eyes look to Tassel's left (to the limit), back through the middle to its right, and home, `body` turning a quarter as far and bobbing 4 mm every 4 s; the tail streams as in `idle` (two whole waves a loop) | `body.translation`, `body.rotation`, both eyeballs and the tail (67) |
| `happy_wiggle` | 1.6 | 49 | no: play once | two quick hops with a side-to-side wiggle, the tail swishing, a blink at the end | `body.translation`, `body.rotation`, both lids and the tail (67) |

A clip that keys the tail carries all 21 joints' translation, rotation and scale (63 channels): the translations,
the scales and `tail.root`'s rotation stay constant at their rest values (Blender's exporter writes every channel
of a keyed skeleton), so a clip layered over another holds those.

## Sizes

| | Metres |
|---|---|
| Brass bead | 0.10 across |
| Head (bead, knot, cap, eyes and stem) | 0.110 wide (x -0.059 to 0.051); 0.136 tall from the bottom knob (-0.063) to the top of the cap (0.073); 0.133 deep from the front of the lenses (0.054) to the stem's lip (-0.079); the knot itself 0.102 tall |
| Cap, bottom knob | 0.042 and 0.024 across at their widest |
| Eyes | rims 0.039 across, lenses 0.0332, eyeballs 0.0199 in radius; centres 0.028 apart, 0.0325 in front of the bead's centre |
| Mouth | 0.0127 wide, 0.0079 tall |
| Stem | its foot on the back port 0.049 from the bead's centre, its mouth 0.078 from it; the flange 0.036 across; the collar's broad ring 0.031 across (0.3 of the knot's height); 0.027 across inside its lip |
| Tail | 0.30 from the stem's mouth to the tip (its strands end 0.255 to 0.300 along). Tall x wide at rest: 0.028 x 0.028 at the stem's mouth, 0.046 x 0.043 at 0.03 m, 0.056 x 0.049 at 0.06 m, 0.071 x 0.062 at 0.09 m, 0.086 x 0.078 at 0.15 m, 0.102 x 0.091 at 0.21 m, fullest 0.103 x 0.091 at 0.22 m, 0.098 x 0.087 at 0.24 m, 0.061 x 0.057 at 0.27 m |
| All of Tassel at rest | 0.110 wide (x -0.059 to 0.051: the plume stays within the head's width), 0.163 tall (y -0.0895 to 0.073: the plume hangs to 0.0895 below the bead's centre), 0.429 long (z -0.375 to 0.054); the tail runs back 3.0 deg toward Tassel's right and 5.9 deg down, its joint chain ending at (-0.0098, -0.0404, -0.3756) |

From 2 m (a 60 deg tall view at 1920 x 1080) the bead is 47 px across, and the whole of Tassel with its tail is
196 x 80 px from the side, 155 x 95 from the back-side and 48 x 97 from behind; from 4 m, half that (98 x 40, 77 x 47
and 24 x 48).

## Triangles

Counted in the file; Blender counts the same 59,062.

| Mesh | Triangles |
|---|---|
| `bead` | 1,582 (Tripo's bead 1,159, where the face keeps all of Tripo's faces; the bottom knob 384; the V filler 27; twins 12) |
| `cap` | 1,024 |
| `knot` | 9,527 (Tripo's knot 7,952, the wraps 1,428, the caps on its holes 113, twins 34) |
| `mouth` | 423 |
| `stem` | 1,032 (the stem with its flange; no twins) |
| `plug` | 290 (three patches: 39, 94 and 157) |
| `eye.L.ball`, `eye.R.ball` | 532 each |
| `eye.L.glass`, `eye.R.glass` | 288 each |
| `eye.L.rim`, `eye.R.rim` | 592 and 594 (576 each, plus 8 and 9 twins of four-sided faces) |
| `eyelid.L`, `eyelid.R` | 266 and 260 (260 each, plus 3 twins of four-sided faces on `eyelid.L`) |
| `tail` | 41,832 (112 strands and 72 fine plies, and the core 640) |
| All | 59,062 |

The twins are the faces the visibility test mended (above): each sits 0.05 mm off the face it backs, and a mended
four-sided face makes two triangles. No two faces share the same corners: a face that a twin already backs is not
twinned again.

## Materials, textures and the glow

| Material | Parts | How |
|---|---|---|
| `tassel_body` | bead, cap, rims, lids, stem with its flange, the mouth's inside, eyeballs | opaque; polished warm golden brass (see "The brass"), satin lids and eyeballs; a faint warm emissive map on the brass (`tassel_glow`, factor 1) |
| `tassel_thread` | knot with its wraps and the caps on its holes, the plug (the deep shade between ropes), tail | opaque; glows softly from within: emissive = its own glow map (`tassel_glow`) x 0.85, no light needed |
| `tassel_glass` | the two lenses | clear glass with the painted catchlight, sky band and brighter rim; alpha blend, so it draws after the opaque parts |

All three share the one 2048 px texture set (linear filtering with mipmaps). Its top-left 1536 px hold the bead
and the knot, baked from Tripo's maps (the knot's from the full-detail model). They cover 51.8% of that square,
and no texel lies under two faces. Every other texel of the square, in all four maps, takes its nearest covered
texel's value (1,136,810 texels), so smaller mip levels don't darken the islands' edges or dim the glow. Along the
bottom are the eyeball (white, iris and pupil), a square for each lens (alpha, catchlight and sky band), a brass
swatch for the new brass parts (with the V filler's own corner and the lids' satin band), the mouth's inside, the
deep shade between ropes and the wraps' rope; the right-hand strips are the tail's cream and pale-blue yarn, each
in columns, one turn round a strand to a column.

The glow map is 1024 px, on the same UVs (a soft glow needs half the detail and a quarter of the bytes). It is warm
cream-gold (sRGB 1.0, 0.80, 0.47) on the cream thread and pale blue (0.58, 0.79, 1.0) on the pale-blue yarn. On the
knot and its wraps it lies only in the grooves between the plies and turns, up to 55% of the cream-gold deep in a
groove and none on the crowns (see "The knot"); the deep shade between ropes glows at 0.275. On the tail it is 26%
on the yarn outside its grooves and all of it in them, so the plume glows evenly and softly along its fibres, never
in stripes. On the brass it is the faint warm glow (see "The brass"). The knot's peak emitted luminance is about
0.31 (0.85 x 55% of the cream-gold, deep in a groove) and the tail's about 0.56 (0.85 x all of it, deep in its
yarn's grooves): warm and soft, never blooming (ruling 11; in three.js the knot's brightest pixel is sRGB 218 in sun
and 185 in shade). With the glow on, the pale-blue yarn stays pale blue (above). The
glow's strength still needs tuning in the real web build, under the game's tone mapping and below its bloom
threshold; that is the web job's.

## UV stretch

The asset critic's measure, taken on this file by `/Users/tony.guillaro/ai-runs/tassel/fix3/final/uvstretch.py`
(the wraps' arch and underside apart by `/Users/tony.guillaro/ai-runs/tassel/fix3/fix-1/geo/wrapstretch.py`, the
same measure): for each triangle, the ratio of the two singular values of the map from the triangle (in metres) to
its UVs, weighted by the triangle's area. "Off its median" counts only the area whose ratio is more than twice or
less than half its part's median, so a part painted for an even stretch (the yarn along a strand, the rope along a
wrap) counts only uneven stretch.

| Part | Median ratio | Area over 2x | Area off its median by over 2x | Triangles with no UV area |
|---|---|---|---|---|
| knot, Tripo's ropes | 1.07 | 1.2% | 1.2% | 0 |
| knot, the wraps' arched tops | 1.53 | 19.0% | 7.6% | 0 |
| knot, the wraps' flat undersides (hidden) | 15.58 | 100% | 7.8% | 0 |
| the wraps as one (as the critic's measure counts them) | 1.57 | 48.9% | 41.7% | 0 |
| bead | 1.30 | 10.4% | 4.6% | 1 |
| tail | 1.31 | 6.7% | 3.7% | 0 |
| eyeballs, lenses, mouth | 1.06 to 1.42 | 0 to 2.5% | 0% | 0 |
| cap, stem, rims, lids, plug | 1.25 to 7.13 | 23 to 100% | 1.4 to 77% | 0 |

The wraps are unwrapped along their length: their arched tops, all that shows, are the table's second row. Each
wrap's flat underside, which lies on the bead or the knot under the arch and never shows (37% of the wraps' area),
is mapped to a thin strip of the rope on purpose, so it takes few texels; counted with the arches, as the critic's
measure counts the wraps, that strip is most of the wraps' area off their median. The bead's one triangle with no
UV area has no area in 3D either (its corners lie within 0.0003 mm of each other, so it draws nothing). Every other
triangle in the file has some UV area, so its tangents are defined: the strands' caps and points, the lids and the
stem's straight band included. The cap, stem, rims and lids are mapped onto the brass swatch, whose faint grain hides
any stretch, and the plug onto the deep shade between ropes, one flat colour, where stretch can't show.

## Renders

`--renders DIR` makes these from the exported file, loaded into a fresh scene (Blender EEVEE). This build's are in
`/Users/tony.guillaro/ai-runs/tassel/fix3/fix-1/renders` (outside the repo); `raw/` there holds every single frame.

| File | What it shows |
|---|---|
| `turnaround.jpg` | eight views round Tassel at rest |
| `face_big.jpg` | the face, front and three-quarter, close up |
| `face_2m_front_x8.png`, `face_2m_q34_x8.png` | the face as a child sees it from 2 m (a 60 deg tall view at 1920 x 1080, where the bead is 47 px across), blown up 8 times so the pixels show |
| `close_ups.jpg` | the V under the face, the face from below, the cap (from the front and the side) and the bottom knob (from below and the side), close up |
| `clip_idle.jpg`, `clip_point.jpg`, `clip_blink.jpg`, `clip_look_left_right.jpg`, `clip_happy_wiggle.jpg` | six frames of each clip: all of Tassel with the tail (top row) and the face (bottom row) |
| `tail_points.jpg` | the tail pointing forward, to Tassel's left, to its right and up |
| `tail_profile_rest.png` | the tail at rest, straight from the side (orthographic), as the critics measure it |
| `tail_child_views.jpg` | the concept's tail, then Tassel as a child sees it while it leads: from the side, the back-side and behind, at 2 m (top) and 4 m (bottom), cropped and enlarged with the pixels kept |
| `blue_check.jpg`, `blue_check.json` | the pale-blue yarn with the glow on, in sun and in shade, with the mask the saturation and hue are measured in |
| `pivots_parts.png`, `pivots_eye.png`, `pivots_tail.png` | every pivot as small named axes (red +X, green +Y, blue +Z) |
| `parts_exploded.png` | the parts pulled apart, with their names |
| `parts_colours.jpg` | each part in its own flat colour, to check the split |
| `silhouette.jpg` | flat black silhouettes from six directions: the front, both sides, the back, three-quarter and the top |
| `concept_side_by_side.jpg`, `concept_face_side_by_side.jpg` | the concept (`docs/concepts/2026-10-26/tassel.jpg`) next to a matching render (a like view, warm light from behind, the tail in a lazy S), whole and face |

The three.js renders of this file are in `/Users/tony.guillaro/ai-runs/tassel/fix3/fix-1/three_final3`, made by
`/Users/tony.guillaro/ai-runs/tassel/fix3/fix-1/three/shoot_all.sh` (three.js r186's GLTFLoader in headless Chromium
on the GPU through ANGLE Metal; an environment map, AgX and a sun; the tail's `frustumCulled` off, as the engine
notes say), with their numbers in `measure.txt`, `grooves.txt` and `contrast.txt` there:

| File | What it shows |
|---|---|
| `sheet_knot_sun.jpg`, `sheet_knot_shade.jpg` | the knot 0.3 m away from eight directions, the top and below, the glow off and on side by side, in sun and in shade |
| `sheet_brass.jpg` | the face at 0.3 m and the front at 1 m, under the day sky and in the RoomEnvironment |
| `sheet_close.jpg` | the mouth at 0.12 m, the back at 0.15 m, the back port at 0.12 and 0.3 m, in both lights |
| `sheet_backred.jpg`, `sheet_ids.jpg`, `sheet_hole.jpg` | back faces drawn magenta and each part in a flat colour, from all round at 0.3 m (and the back port and the right-side wraps up close), and the upper back where the 17-face piece of bead was dropped, at 0.12 and 0.3 m |
| `sheet_lids.jpg` | the closed lids (the blink clip's middle) at 0.3 and 1 m |
| `sheet_peek.jpg`, `peek_*` | the face from the front at 0.3, 1 and 2 m, from level to 15 deg up, with masks of the head and the tail |
| `sheet_tp.jpg`, `tp_*` | a third-person camera 4 m behind and above, behind at 2 m, behind on the right at 2.5 m and the right side at 2 m |

## The lead's rulings: what was done

1. The tail is 0.30 m from the stem's mouth (`TAIL_LENGTH`; `tail.rest_length_m` and `sizes_m.tail_rest_length`
   0.3), its strands ending 0.255 to 0.300 m along. `kit/` is untouched; `kit/m1-roost.yaml` still says about 0.5 m
   (see "Left for the lead").
2. A full, soft plume: the profile, growth, end, strands and blue band above, each checked on every build
   (`tail.look_checks`), and looked at in `tail_profile_rest.png`, `turnaround.jpg`, `tail_child_views.jpg` and the
   three.js renders. The blue band is now 11 strands, most of them one layer in, a body of fine blue lines inside the yarn.
3. Solid, closed geometry: the tail mesh is closed (0 open edges, checked every build), every piece wound outward,
   and opaque; the lenses are the file's only alpha.
4. No fixed budget: 59,062 triangles in the whole file, inside the kit's `TRI_RANGE` of 8,000 to 60,000.
5. Big turns round the side away from the face, the bend spread over 15 joints, the swings fading to nothing toward
   180 deg, and side changes blended over 0.6 s with a smoothstep slerp; every sweep fails the build on any hit, the
   side zone, the swing to pointing, the swish and the stem included (32,442 poses, no hit).
6. The air: the world wind minus Tassel's velocity, the stream turning smoothly onto it as it rises (never flipping,
   checked flying backward), the swings scaled by its speed with a quarter of them left in calm air, a change of air
   followed over 0.5 s; in `tail.stream_wave.air` and above. The clips keep a fixed air held in body space.
7. The eyes: one shared gaze taken in body space, `tassel` turning by what lies past the 13 deg limit, the rest gaze
   as built; in `eyes.look.aim` and above.
8. The dotted names stay; `engine_notes.names` says how three.js and Godot read them.
9. No tail flick (`tail.flick`).
10. The arrival: eased by f(u) = 3u^2 - 2u^3 + k (u^3 - u^2) with k = 0.624, the overshoot carrying the same slerp on
    past the point's pose, so the speeds match for every air; the point clip keyed with it, written in
    `tail.point.how` and above; the kit checks the tip's step after the arrival against the step before, in the clip
    (0.705, at most 1.2) and for 40 airs x 80 goals (0.691 to 0.726, kept within 0.5 to 1.2).
11. The knot: round, twisted, softly glowing rope: more of Tripo's faces kept and shaded smooth, its colour, normals
    and occlusion baked from the full-detail model, unwrapped rope by rope with no folded or squeezed faces, its
    small holes capped, and its glow only in the grooves (none on the crowns), warm and soft (peak luminance about
    0.31). Measured and looked at in three.js from ten directions (see "The knot").
12. The bead: polished warm golden brass (median sRGB 235, 168, 74, roughness 0.26, a faint warm glow), the seam,
    rivets, face and mouth kept; judged in three.js with an environment map under a day sky and in a room.
13. The cheap fixes: the back port's ring is a designed turned flange; the loose bits, the specks, the 17-face bead
    piece among the ropes and every repeated face are dropped; the plug's pivot is the side stub's patch, as its
    extras say; the closed lids are satin; the pale squiggles under the smile are softened away and the pale specks
    along the ropes painted out (the faint traces left are listed below); every triangle but one speck has UV area;
    the clips' extras say which play once; this README is rewritten to match the file.

## Differences from the concept

- The tail is one full plume of 112 solid strands that leaves the stem's mouth as wide as it lets them and swells
  to about the knot's height 0.22 m along, then rounds off into one soft mass with fine wisps at its end. The
  concept's tail is a looser sweep of separate wavy locks with flyaway fibres; solid strands with the fibres in the
  texture and the normal map (ruling 3) give a tidier, more combed plume.
- At rest the tail runs straight back, with one soft S of 6 mm; the concept draws it in a lazy S. In the game the
  stream's wave bends it.
- The thread is the concept's warm pale gold, but in the concept's own sunset light it still reads paler than the
  concept's golden, backlit thread: the concept's rim light and glow are far stronger than the soft glow ruling 11
  allows, and the knot's crowns don't glow at all.
- The pale blue is 11 thin strands in one band inside the plume's upper right, the side the concept shows, so it
  shows as fine blue lines from Tassel's right and from behind on the right, and little from its left or from
  below; the concept's blue is a thicker bundle.
- The wraps are rounder and more even than Tripo's ropes, so up close they read as newer rope than the knot's.
- Below the knot a band of the brass bead shows round the bottom knob, and round the back port's flange where the
  stem stands, as Tripo made it.
- The bead mesh is only the pieces Tripo made visible: under the knot it has gaps, which show only in the exploded
  view.

## Left for the lead

- From the front at 2 m the plume shows past the head: level, a fringe of its strands' ends under the chin (10.8%
  of the head's area in three.js); 15 deg up, a halo of them over the cap (11.6%). At 0.3 m none shows, at 1 m at
  most 3.9%, and at 2 m from 5 and 10 deg up 0 and 0.3% (`sheet_peek.jpg`). The look critic's pass is about 5% at
  0.3, 1 and 2 m from level to 15 deg up, or else that what shows reads as one soft mass, never a fringe of
  strings. Rulings 1 and 2 set the plume 0.3 m long and as tall as the knot, so its fullest part lies about 0.3 m
  behind the bead's centre, and from 2 m away it moves about 7 cm up the picture, against the head, between a
  level view and one 15 deg up: more than the room the plume has inside the head's outline (it looks about 9 cm
  tall from there, the head 13.6 cm). So no rest direction hides it at both, and the stem is turned to the best
  balance found (3.0 deg toward Tassel's right, 5.9 deg down: level and 15 deg up about equal). Recommendation:
  accept it; it is the tail's own end showing round the head from the front, as a tassel behind a bead would.
  Otherwise, tilting the stream's direction with the camera's height is a rule about how Tassel moves, so it is
  the lead's (or the user's) to make; a shorter or slimmer plume would go against rulings 1 and 2.
- The end's side silhouette at rest is one piece at 90% of the length, as the kit checks (it allows two), but two
  at 86 to 89% and at 91%, and five or six from 92%, where the strands' points are the wisps ruling 2 allows within
  the last 4 to 6 cm. If "one soft rounded end mass" is meant to hold as one piece further out than 90%, the
  strands' ends need gathering more tightly, and the kit's check should then count more stations than 90%.
- The happy wiggle's swish, done by code, scales with the air like the wave: hovering in still air it sweeps about
  a quarter of the clip's (the motion critic's numbers: the tip 18.7 mm against 68.3 mm). Ruling 6 asks for a small
  wave in calm air, but doesn't say whether a happy gesture shrinks too. The motion critic's recommendation: leave
  the swish out of the calm share (A = 2 x fade). The file follows the rules as written.
- `kit/m1-roost.yaml` (line 1500) still gives Tassel "a tail about 0.5 m long"; the file's is 0.3 m (ruling 1).
  `kit/` is the lead's to update.
- `tools/art/export-example.yaml` (another job's) lists in Tassel's `expect_nodes` the eye frames, the lids and the
  tail's joints, but not `eye.L.ball` and `eye.R.ball` (the parts code turns to look) or `body` and `tassel`.
  Recommendation: add them, so the web export checks every node code moves.
- How to read "no 5 cm stretch grows by more than about 25%" (ruling 2). Against the knot's height, as the kit
  checks it, the largest growth is 0.241 (the first 5 cm, from 26.6 mm at the lip to about 51 mm). Against the
  plume's own height where a stretch starts, that first 5 cm nearly doubles (92%): the yarn has to leave a 27 mm
  mouth, and the ruling's own targets grow by about 36% over the 5 cm after 20% of the length (from 0.55 to about
  0.75 of the knot's height). Recommendation: read the 25% against the knot's height, as the kit does.
- The glow's strength in the web build, under the game's tone mapping and below its bloom threshold, is the web
  job's to tune.
- A change of side swings the plume behind the head and round in 0.6 s, its joints' ends moving up to 9.9 cm a
  frame, which is quick. Recommendation: if it reads as a snap in play, give side changes a longer blend of their
  own; the sweeps already cover every point of the blend.
- `art/3d/tassel/tassel.glb.uvstretch.json` (dated 2026-11-01 22:30) is not the kit's: the UV stretch measure writes
  it next to whatever file it measures, so a critic's run left it there. It describes an earlier file. It can be
  deleted.

Known leftovers in the asset itself, seen in the renders: at 0.12 m the edge where the port's flange meets the
knot's rope looks jagged (`close_*_port_0p12m_backL.png`); at 0.3 m a few wrap ends look like torn flaps where they
dive under Tripo's ropes; at 0.12 m, on the brass under eye.R beside the smile, one short faint pale streak, three
tiny pale dots, a faint curved crease and a stepped edge where the rope meets the brass (gone by 0.3 m); at 0.3 m
from behind on Tassel's left, a slit of sky one pixel high and about 6 mm long shows under the cap's rim
(`backred_knot03_az+135.png`: 35 pixels; 3 more from Tassel's left, 1 from behind on its right and 2 from below,
and none from the other six directions); one bead face (9 mm2, on Tassel's left below the middle) and four plug
faces (5 mm2, under or between the wraps) are wound against their own normals, and none of them shows in the
renders; and the few rays the last visibility check still reports (above) are slivers too small to see at play
distance.
