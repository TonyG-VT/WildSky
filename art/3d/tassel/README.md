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
| Bytes | 12,516,532: images 9,386,776, animation 225,024, geometry and the rest 2,804,898 |
| sha256 | `6847e153a3ab1fb6206dab6e2ea885ab609ba133676a7faf1cecf5848c316e0b` |
| Triangles | 59,063 (the lead's ruling 4: no fixed budget, the whole file up to about 60,000; the kit's `TRI_RANGE` is 8,000 to 60,000); Blender counts the same |
| Vertices | 39,942 (counted in the file, where vertices are split along UV seams and sharp edges) |
| Meshes, nodes | 15 meshes, 41 nodes; the scene has two top-level nodes, `tassel` and `tail` |
| Skin | 1: `tail.rig` (its `skeleton`), 21 joints |
| Clips | 5, reference only |
| Textures | PNG, inside the file: one 2048 x 2048 set, `tassel_color` (colour and alpha, 3,845,694 bytes), `tassel_normal` (4,225,002) and `tassel_mr` (metal and roughness, 385,931), and the thread's glow, `tassel_glow`, at 1024 x 1024 (930,149) |
| Materials | `tassel_body`, `tassel_thread`, `tassel_glass` |
| Check | `gltf-transform validate`: 0 errors, 0 warnings, 0 infos, 0 hints |

The web copy (KTX2 textures, meshopt) is made from this file by `export_web.mjs`, which another job owns.

## Rebuild

From the `aetherwild` folder:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/tassel_kit.py -- --renders RENDERS_DIR
```

This file was made with exactly:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/tassel_kit.py -- --work /Users/tony.guillaro/ai-runs/tassel/fix3/work --renders /Users/tony.guillaro/ai-runs/tassel/fix3/renders
```

It takes about 4.5 minutes for the file (the tail's sweeps take about 2.5 of them; the rest is the bake, the ray
tests and the export) and 1 minute more for the renders on this Mac (Apple M5 Max, Blender 5.2.3). It needs
Blender 5.2 and `gltf-transform`, which the kit finds in `~/.local/share/fnm/aliases/default/bin` by itself. It exits
0 when the file was written and every check passed, and 1 when a check failed (the file is still written, so it can
be looked at); the log then ends with the problems, or with `problems: none`. Leave out `--renders` to build the
file only. It spends no Tripo credits: the kit only reads Tripo's files.

The build is repeatable: four builds of this kit on 2026-11-01 (one with renders, one without them that wrote to
another folder with its own in-between files, and two more with renders, each after some of the kit's comments
were corrected) wrote byte-identical files, with the sha256 above, and logged the same numbers but for their
timings. The last of them, with the kit exactly as it is now, wrote the file in 262 s and the renders in 57 s
(5 min 21 s in all).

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

Kept from Tripo: the bead with its face (its seam, rivets and face plate), and the knot, decimated from 10,802 to
7,952 faces, with textures baked from Tripo's own maps (the knot's from the full-detail model).
Remade as smooth turned brass: the top cap and the bottom knob. Tripo's were faceted and the bake drew hard panels
on them, so the kit drops them and turns new ones (lathes about the knob-cap axis, with the profiles measured
from Tripo's own mesh: the cap 32 round, the knob 24 round). The bead round the knob, out to 20 mm from the axis
(66,957 texels), where Tripo's fine rings crumpled once decimated and baked, is painted the same plain turned
brass. The back port's torn boss ring is remade as a turned flange 36 mm across (a skirt tucked 1 mm into the
bead, a rolled edge, a fine groove and a low dome up to the stem's foot); the 196 bead faces under it are dropped.
Replaced: Tripo's painted eyes (pressed flat, 1,845 vertices moved by up to 5.5 mm, with a round hole of 17.6 mm
radius cut for each new eye) and its mouth (cut out).
Dropped: the nine loose rivets round Tripo's eyes, its little side stub with the tuft and the nut beside it, the
knot's frayed loose end by the stem, and a stair of brass ledges under the face (29 faces).
Made new in code: the eyes, the mouth, three brass patches over the holes the dropped parts left, a brass filler
in the V under the face, seven rope wraps over the knot's bare patches, the stem and the tail.
Tidied: after decimation, 3 repeated faces and 39 faces in ten loose bits (six faces or fewer, or off the face
less than 3 mm across) are dropped, among them two little lumps by the bottom knob and a 9-face speck at the
back-low, and 15 faces are turned to face out like their neighbours; 13 bead points that stood on top of the
knot (up to 4.5 mm; pale flakes) are tucked under it; the 20 knot points that rose over eye.R's rim are pushed
out round it; and any face that a camera can meet from behind first gets a twin facing the other way (see
"Checked by the kit").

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
| `plug` | `body` | (-0.0453, -0.0090, -0.0138): the middle of the patch over the side stub's hole, on Tassel's right | as `body` | nothing; it is three separate patches: the side stub's and the knot's loose end's lie under the wraps, the nut's shows as plain brass between the wraps at the right-back |
| `stem` | `body` | its foot on the back port, (0.0073, -0.0062, -0.0484) | local +Y along the stem to its mouth: straight back, 11.6 deg toward Tassel's left, 5.3 deg down | nothing |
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
| `tail.root` | `tail.rig` | inside the stem, (0.0092, -0.0071, -0.0576) | local +Y along the tail's rest direction (0.19965, -0.09297, -0.97545) | nothing: it holds the strands' roots inside the stem |
| `tail.01` | `tail.root` | 0.02 along +Y: the stem's mouth, (0.0132, -0.0090, -0.0771) from the bead's centre | local +Y along the tail toward the tip | code: stream and point |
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
- The face round the smile is pressed onto the face's sphere (8 vertices, by up to 0.35 mm), and the strip of bead
  out to 3.4 mm from the smile's outline is painted clean face-plate brass (4,434 texels), so no trace of Tripo's
  old lip shows along its top edge; the 183 texels of the old mouth's red left on the face plate are turned to
  brass too. The face plate keeps 25% of the normal map's tilt (97,419 texels), so it reads as smooth polished
  brass. The mouth is its own node and mesh (`mouth`, 423 triangles, `tassel_body`), painted in its own corner of
  the texture.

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
  of the two eyeballs' centres, in `tassel`'s space (+Z straight ahead, +X Tassel's left, +Y up): yaw =
  atan2(d.x, d.z) (positive toward Tassel's left), pitch = atan2(-d.y, hypot(d.x, d.z)) (positive down). Within the
  13 deg limit (sqrt(yaw^2 + pitch^2)), both eyeballs turn by that same yaw and pitch from their rest turns
  (rotation = rest x yaw x pitch). Past it, the eyes hold the limit in the target's direction (yaw and pitch scaled
  down to 13 deg) and code turns `tassel` toward the target by the rest. The clips aim the same way.
- Blinking: each lid is a thin brass shell on the eye's pivot. Open, it sits turned up and back inside the rim,
  out of sight, so the open eye looks as the concept does. A blink turns it 125 deg about local +X, down over the
  eyeball and under the glass, and back: close in 0.10 s, hold one frame, open in 0.17 s, the close and the open
  each eased by smoothstep (3u^2 - 2u^3).
- No knot shows inside either rim: one of Tripo's ropes crossed eye.R's rim at its upper outer edge, so the kit
  pushes the knot's points there (20 of them, from 16.6 mm off the eye's axis) out round it, at their own height,
  to just beyond the rim's outer edge, after the bake, so the texture stays put.

## The knot: what I chose

The lead's ruling 11: a round, twisted, softly glowing rope, never creased paper.

- The knot is Tripo's, decimated from 10,802 to 7,952 faces (`DEC_TARGET` 8,000, about three quarters of them), so
  its ropes keep their round outline. It is shaded smooth but for folds sharper than 90 deg (`KNOT_SHARP_DEG`):
  1,075 creases inside the knot are made smooth and 953 sharp edges remain, so the ropes no longer break into
  flat, paper-like facets.
- Baked from the 8K source: the knot's colour, normals and occlusion come from Tripo's full-detail model
  (1,876,767 triangles, 8K maps; 1,291,626 of its triangles lie over the kept knot). Of the knot's 946,326 texels,
  877,600 (92.7%) took that bake, 41,392 a thin bake of it and 27,334 kept the low model's bake; the kit fails the
  build if under 90% take the main bake. So the plies' twist, the grooves between them and the fibres are Tripo's
  finest, and the knot reads as round, twisted rope.
- The occlusion (median 0.91 over the knot, darkest tenth 0.45) darkens the knot's colour in its crevices (x 0.45
  where fully occluded, `KNOT_AO` 0.55; the median factor is 0.95) and lights its glow there (the full glow where
  the occlusion is 0.45 deep, `KNOT_GLOW_AO`), so the rope looks lit from within between its turns.
- Fewer, larger UV islands: the knot is unwrapped rope by rope. Tripo's 64 segment parts on the knot are its
  islands (905 seam edges between them), unwrapped angle-based and packed larger, so the baked bead and knot cover
  52.8% of their 1536 px square of the texture (1,246,653 texels). Faces the unwrap folded over each other are
  unwrapped again on their own (53, 8 and 2 faces in three passes), so no texel lies under two faces.
- The thread's colour is graded from Tripo's (median sRGB 211, 171, 116) toward the concept's warm pale gold
  (`YARN_SRGB`): its median is now 230, 189, 117 (per-channel gains 1.21, 1.24 and 1.02, highlights rolled off
  smoothly above 0.8 so they keep their detail). The wraps and the tail follow it.
- The wraps: Tripo's knot left bare brass on Tassel's right and back-right (where the side stub and its nut sat)
  and on its left-back (where the knot's frayed loose end came out of its socket). Seven rope wraps made in code
  (1,344 triangles, joined into the `knot` mesh) cover them: four cross the right side (three side by side across
  the gap and a short one by the stem) and three sweep down and back on the left-back. Each follows its own path
  over the bead: an arched rope 15 mm wide and 5.2 mm high whose edges sink 1.2 mm into what lies under it,
  closed underneath by a flat strip between its two edges, and whose ends dive under the knot's ropes over their
  last 7.5 mm, so it reads as a rope of the same knot. They are 85, 91, 92, 55, 88, 76 and 78 mm long. Their rope
  is painted from the knot's own colours: seven strands twisting at about 32 deg to its length, with fibres and
  soft shading, repeating every 63 mm with no seam.
- The holes the dropped parts left are closed by three brass patches (`plug`, 290 triangles: 39, 94 and 157),
  each following the bead's round surface from the hole's own edge. The side stub's and the loose end's lie under
  the wraps; the nut's shows as plain brass between the wraps at the right-back.
- Under the face on Tassel's left, where Tripo's bead ended in a stair of ledges that caught the sky like loose
  flakes, a brass filler (27 triangles, part of the `bead` mesh) closes the V between two ropes. It is painted
  from the face plate's own brass round its 15 edge points (median sRGB 231, 183, 96), darkening by up to 8% toward
  its middle, so it reads as the face plate curving in under the rope, not as a hole.

## The brass: what I chose

The lead's ruling 12: polished warm golden brass, keeping the seam, rivets, face and mouth.

- Tripo's brass was dull orange (median sRGB 195, 144, 76, roughness 0.46). The kit scales every channel of the
  bead's colour so the brass's median becomes sRGB 235, 194, 107 (`BRASS_SRGB`; gains 1.52, 1.92 and 2.04), and
  centres its roughness on 0.26, keeping every texel of Tripo's brass within 0.20 to 0.34 (`BRASS_ROUGH`), so it
  shines like polished brass, never a mirror and without a plastic sheen. The new brass parts (rims, lids, stem
  and flange, cap, knob and patches) share a swatch of the same colour and roughness with a faint brushed grain,
  darker and rougher in cavities such as the stem's inside.
- The face plate keeps Tripo's seam, rivets, face and the new mouth.
- Judged with an environment map: in Blender EEVEE with sky and sun (the look critic's r4 setup) and in three.js
  r186 with a RoomEnvironment map, AgX tone mapping and a sun (`three_bead_0p3m_q34L.png`, `three_face_0p3m.png`,
  `i_face_concept_0p3m_2m.jpg`).

## The tail: what I chose

The lead's rulings 1 to 4 set the tail: about 0.3 m from the stem's mouth (1); a full, soft plume, its side
profile about 0.55, 0.7, 0.85, 1.0 and 0.6 of the knot's height at 20, 30, 50, 70 and 90% of its length, no 5 cm
stretch growing by more than about 25%, one soft rounded mass at the end with the strands' ends as wisps within
its last 4 to 6 cm, 60 to 120 strands of 3 to 6 mm in overlapping bundles, each with its own twist, with no
facets, and a band of thin pale-blue strands through the upper middle from the collar to the tip (2); solid,
closed geometry only, no alpha cards (3); and no fixed triangle budget (4). The tail is prototype 2's, the one all
three judges chose, with the grafts they named from prototype 1: its gentler ramp out of the collar and its profile
near the collar (`TAIL_ENV`), a fuller end (about 0.95 of the knot's height at 80%), its tail-shape checks (the
profile targets `TAIL_TARGETS`, the collar check `TAIL_COLLAR_BY`, the 5 cm growth limit `TAIL_GROWTH_MAX` 0.27
and the strand count `TAIL_STRANDS`), its soft tapered strand tips, its twisted two-ply strand section with a ply
texture that runs on unbroken along each strand, its curved lift toward steep goals (`pole_deg`) and its
`TASSEL_REPO` setting. Prototype 2's own blue band and frayed plies stay.

- The shape: one full plume of yarn, 0.30 m from the stem's mouth to its tip. Its strands leave the stem's mouth
  (27.2 mm across inside its lip) as wide as the mouth lets them, 26.3 mm tall at the lip, are 33.3 mm tall 6 mm out
  (past the collar's 31 mm ring) and widen at once, with no neck anywhere: 0.40 of the knot's height 1.5 cm out,
  0.45 at 3 cm, 0.49 at 4.5 cm. Seen straight from the side, its full height as a share of the knot's 101.9 mm is:
  0% 0.26, 10% 0.45, 20% 0.54, 30% 0.69, 40% 0.77, 50% 0.84, 60% 0.92, 70% 1.01, 80% 0.97, 90% 0.62, 95% 0.35. It
  is fullest, 103 mm tall and 90 mm wide, at 0.22 m (73% of its length), then rounds off like a dome into one soft
  mass: its side silhouette is one piece out to 90%. `tail.look_checks` in the extras holds these numbers, and
  `tail_profile_rest.png` and `a_silhouette_side.png` in the renders show the silhouette.
- No sudden swelling: no 5 cm stretch grows by more than 0.247 of the knot's height (the largest is the first 5 cm
  from the stem's mouth; the kit's limit is 0.27). Against the plume's own height there, that first 5 cm nearly
  doubles: see "Left for the lead".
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
  draws in toward the middle (up to 32%), thins evenly over its last 2.2 to 3.2 cm to a soft point 0.7 mm thick
  (`TAIL_TIP_R` 0.35 mm), and curls 0.8 to 2 mm round the mass, its own way. 36 strands inside the mass part into
  their two plies over their last 20 mm, each ply a closed tube of 5 sides thinning to its own point, so the end
  has fine wisps inside the mass and none sticking out of its outline: one soft rounded mass, not a brush or a row
  of fingers.
- No gaps: a hidden core (a 20-sided tube, 720 triangles), 0.74 of the strands' envelope, fills the plume and ends
  rounded at 0.240 m, under the strands' ends, so no gap between strands shows the sky. It is painted as yarn.
- The pale-blue band: 19 thin pale-blue strands (3.1 to 4.0 mm) run in one group from the collar to the tip
  through the plume's upper middle, centred 38 deg toward Tassel's right of the top at the collar (the side the
  concept shows) and turning with the mass: 17 among the outside strands and 2 under them, all within 40 deg of
  the band's middle and none alone. So it reads as fine blue lines mixed into the cream, not as a flat stripe or a
  lone blue lock. With the glow on it stays pale blue (saturation 0.18 in sun and 0.25 in shade, hue 207 deg).
- Colour and texture: cream (sRGB 235, 194, 121, the knot's graded colour) and pale blue (sRGB 0.50, 0.69, 0.83,
  its highlights 0.74, 0.86, 0.94). Each strand is painted as soft yarn of three plies twisting once round it every
  36 mm, continuous along the strand, with fibres lying mostly along it and a little fuzz, low in contrast, with
  matching soft grooves in the normal map. The fuzz is in the texture and the normal map, never in cards.
- All of it is solid, closed geometry (ruling 3): every strand, ply and the core is a closed tube; the mesh has no
  open edge, no edge shared by more than two faces and no edge under 0.05 mm (the shortest is 0.29 mm). It is
  opaque: no hair cards and no alpha, so nothing shimmers.
- One mesh (41,912 triangles in 185 closed pieces: the 112 strands, the 72 fine plies and the core), skinned to
  21 joints: `tail.root`, fixed inside the stem, and 20 moving joints, from `tail.01` at the stem's mouth to
  `tail.20`, 1.5 cm apart: 0.30 m in all.
- Why 20 moving joints, and why 13 of them bend in a turn (`tail.joints_note`): a turn round the side (up to about
  194 deg with the overshoot) spread over the first 13 joints (`bend_joints`, 0.195 m) is under 15 deg a joint, and
  the strands' points lie about a joint apart along the tail, so the bend and the wave stay smooth curves. The last
  seven joints (`tail.14` to `tail.20`, the plume's fullest part and its end) run straight on, so the plume keeps
  its shape while it points.
- Clean weights: each vertex follows at most two neighbouring joints, blended linearly between the joints' middles
  by its ring's place along the stem's axis (every vertex of a strand's ring alike, so each ring moves as one);
  inside the stem it follows `tail.root` alone.
- At rest the chain is straight along its rest direction, the stem's axis (11.6 deg toward Tassel's left of
  straight back, 5.3 deg down). Streaming and pointing are done by code, by the rules below; the clips follow the
  same rules exactly.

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
- The side zone: within 5 deg (`side_zone_deg`) of the seam, |yaw_g| over 175 deg (straight ahead turned 11.6 deg
  toward Tassel's right, at every pitch), the turn goes round the side kept from last frame (Tassel's left to
  start, `default_side`), the long way round if it must, up to 185 deg. The side to keep for the next frame is the
  goal's own outside the zone and the kept one inside it.
- The bend is spread: joint i (`tail.01` = 1) has made the share f = min(i / 13, 1) of the turn. With w =
  smoothstep(45, 90, |pitch_g|) (`pitch_yaw_order_deg`), f1 = 1 - w (1 - 0.5) and f2 = w 0.5
  (`pitch_first_share`), its pitch = pitch0 + (pitch_g - pitch0) min(f / f1, 1) and its yaw = yaw x clamp((f - f2) /
  (1 - f2), 0, 1); it points along cos(pitch) (cos(yaw) B + sin(yaw) L) + sin(pitch) up. Toward a goal near level
  the tail turns and tips together; toward one high above or far below it tips first and turns at the end, where
  turning hardly moves it, so nothing jumps at straight up or down. `tail.13` to `tail.20` point straight at the
  goal.
- Steep goals lift instead (`pole_deg` 60, 80): with q = 1 - smoothstep(60, 80, |pitch_g|), each joint's lift is the
  rest direction turned toward the goal about normalise(rest direction x goal) (L when they are parallel) by
  f (1 + overshoot) of the angle between them, and its direction is that lift slerped toward the path rule's by q.
  A goal steeper than 80 deg only lifts, in one even arc behind the head; between 60 and 80 deg the two blend.
- Joint rotations come from the joint directions with least twist: walking from `tail.01` to the tip, each joint
  takes the shortest turn from where its parent carried it (all joints share `tail.01`'s rest frame).
- Streaming to pointing (the lead's ruling 10): blend each joint's local rotation (slerp, the shorter way) from the
  stream's pose to the point's over 0.6 s (`swing_s`), eased by f(u) = 3u^2 - 2u^3 + k (u^3 - u^2), u = time /
  swing_s, k = swing_s a c = 0.624 (`arrival_k`). f(0) = 0, f(1) = 1, f'(0) = 0 and f'(1) = k, so the tail reaches
  the goal moving at the speed the overshoot starts at and carries straight on into it, with no stop and no hitch.
- The overshoot: from the arrival, the yaw and pitch turn are multiplied by 1 + a e^(-b t) sin(c t), t in seconds
  from the arrival, (a, b, c) = (0.08, 5.0, 13.0) (`overshoot_abc`); its peak is x 1.047. The largest turn, with the
  overshoot, is about 194 deg, about 15 deg a joint.
- Pointing back to streaming, and every change of side (the goal or the air leaving the side zone on the far
  side; the wave's side near straight up or down likewise), blend the same way over `swing_s`, eased by smoothstep
  (3u^2 - 2u^3): the tail swings back behind Tassel and round the other side, never across the face. Measured by the
  kit on the joints' ends: without the blend they would jump up to 24.7 cm in one frame; blended they move at most
  10.7 cm a frame at 30 frames a second (the wave's side near straight up or down: 4.7 cm unblended, 0.4 cm a frame
  blended). The yarn's own vertices move a little more than the joints' ends.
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
  catches up 95% of a change of air in 0.5 s). The stream's direction w = normalise(a + rest direction x 0.5)
  (`air_rest_mps`): along the rest direction in still air, along the air in a steady breeze. The swings' scale =
  0.25 + 0.75 smoothstep(0, 4, |a|) (`air_calm_share` 0.25, `air_full_mps` 4.0): a small wave in calm air, all of it
  by 4 m/s. The clips keep a fixed air instead: `air_direction` (0, -0.21486, -0.97664), straight back and a little
  down, at scale 1.
- The happy wiggle's swish doubles both swings at 2.5 waves a second (its whole period 0.8 s), faded the same way.
- No flick (the lead's ruling 9): the file has no flick rule or clip (`tail.flick`).
- Reading where it points (as a child sees it, `tail.reads_as`): the direction from the end of `tail.13` to the
  tip of `tail.20` in world space, not the goal the code aimed at.
- In an engine, the tail's bounds must follow its joints: it is skinned and swings up to 0.3 m from where it was
  exported, so a bounding volume computed once goes stale. In three.js set `frustumCulled = false` on the tail mesh
  (one mesh) or recompute its bounding sphere after posing each frame; in Unity use the root bone and Update When
  Offscreen; in Babylon call `refreshBoundingInfo` after posing (`tail.engine_notes`).

## Checked by the kit

On every build (the numbers are this build's; any failure makes the build exit 1):

- The tail's shape against ruling 2 (`tail.look_checks`): the knot is measured as built (101.9 mm) and must agree
  with `TAIL_KNOT_H`, the profile's unit, within 1 mm; the side profile must be within 0.06 of 0.55, 0.70, 0.85,
  1.0, 0.95 and 0.60 of the knot's height at 20, 30, 50, 70, 80 and 90% (0.544, 0.693, 0.843, 1.007, 0.967, 0.617);
  6 mm past the lip the yarn must be at least the collar's 31 mm ring tall (33.3 mm); no step of the profile may
  drop by more than 0.01 of the knot's height between the collar and its fullest (no neck); no 5 cm stretch may
  grow by more than 0.27 of the knot's height (0.247); the side silhouette at 90% must be at most two pieces (one);
  60 to 120 strands (112) of 3 to 6 mm (3.1 to 5.6), all ending within 6 cm of the tip (4.5 cm); and the pale-blue
  band at least 8 strands (19), none alone (0), all within 45 deg of its middle (40.4).
- The tail mesh: closed (0 open edges, 0 shared by more than two faces) and no edge under 0.05 mm (the shortest
  0.29 mm). At rest it touches nothing: no vertex inside the head, no crossing, none over the cap or in front of the
  face.
- The tail's poses (ruling 5, `tail.point.checked`): the tail is posed toward 240 directions spread over the
  sphere; toward goals in the side zone (straight against the rest direction, and rings 1, 2, 3, 4 and 4.9 deg
  from it, 24 round each, each with the default side, the side toward the goal and the far side; at the middle,
  every side) and just outside it (5.1 and 6 deg); and along the whole seam (pitches -80 to 80 deg every 20, on it
  and 4.95 deg either side, round both sides): 727 goals and air directions, 483 of them in the side zone. Each is
  posed by the point rule (plain, and at the overshoot's peak), by the stream rule with it as the air at its
  largest swings (scale 1, the most the air rule gives) at 16 moments of the wave's whole 4.0 s period, and by the
  swish at 16 moments of its whole 0.8 s period; in the zone every change of side is posed at 0.25, 0.5 and 0.75 of
  its blend, pointing and streaming. Against the bead, knot, cap, plug, mouth and eye parts the kit tests tail
  vertices inside a part and tail triangles crossing a part's triangles; no joint may come over the cap (within
  45 mm of its axis and 50 mm above the bead's centre) and no tail vertex in front of the face (within 45 mm across
  of its middle line, glTF z above 0.042 m, between heights -0.045 and 0.040 m); every tail triangle must keep at
  least 15% of its rest area, and plain pointing must end within 0.5 deg of the goal. Any hit anywhere fails the
  build, the side zone and the swish included.
- This build's sweeps, 26,626 poses, none of them touching the head, over the cap or in front of the face:

  | Sweep | Poses | Smallest triangle (share of its rest area) |
  |---|---|---|
  | point, in the side zone | 966 | 29.5% |
  | point, outside it | 488 | 35.6% |
  | side change, pointing | 954 | 36.6% |
  | side change, streaming | 954 | 36.6% |
  | stream, in the side zone | 7,728 | 32.8% |
  | stream, outside it | 3,904 | 37.8% |
  | swish, in the side zone | 7,728 | 32.8% |
  | swish, outside it | 3,904 | 29.4% |

  Plain pointing ends on the goal to 0.000 deg.
- The clips, every frame (30 a second): no tail vertex inside the head, no crossing, no joint over the cap and no
  vertex in front of the face in any of them; the smallest triangle 37.9% of its rest area (in `point`); the idle
  clip matches the stream formula to 0.000 deg, and the point clip ends on its goal to 0.000 deg.
- The arrival (ruling 10): in the point clip the tip's step in the frame just after the arrival must be at most 1.2
  times its step in the frame before (`POINT_ARRIVAL_RATIO`). This build: arrival at frame 18 (0.6 s), the tip's
  steps 35.91, 31.79, 27.02, 21.64 mm before it and 14.04, 7.47, 1.49, 3.04, 5.76 mm after (the overshoot turning at
  its peak): 0.65 times.
- Loops: a looping clip's last frame must come back to its first no further than the largest step inside it.
  `idle` and `look_left_right` come back exactly for the body, eyeballs and lids (0.000 mm and 0.000 deg) and for
  the tail's vertices (0.000 mm); the tail's joint turns come back to within 0.040 deg, against 0.599 deg as their
  largest step inside.
- The head as an engine draws it: rays 0.8 mm apart from 96 directions, with back faces culled and the tail and
  glass left out (1,511,583 rays; 271 met a face from behind first and 21 passed right through). Any face a ray
  meets from behind first gets a twin facing the other way, 0.05 mm off it; the test runs again from 103 directions
  shifted half a step and mends again, then checks a last time from 109 directions shifted a quarter step. Mended:
  15 faces on the bead, 64 on the knot, 30 on the stem, 5 on eye.L's rim and 6 on eye.R's. Left at the last check:
  207 of 1,716,165 rays meet a face from behind first, and 3 pass right through the head; the kit allows 0.02% and
  0.002%.
- The bake: every baked texel's ray is cast again, as Cycles casts it, to see what it met. A ray that starts inside
  Tripo's surface (between overlapping ropes, or under a rope's overhang at the knot's edge) meets a face from
  behind and would bake that face's inside, so those texels take a thin bake (a 0.5 mm cage and 2 mm rays, where
  its own ray meets a face from the front), or else their part's nearest good texel. This build: on the bead 36,227
  of 300,327 texels met a face from behind and 3,250 met nothing (20,497 taken from the thin bakes, 18,980 from the
  nearest good texel); on the knot 62,883 of 946,326 and 438 (49,902 and 13,419). Under 90% of the knot's texels
  taking the full-detail bake fails the build (92.7%).
- The normal map: no more than 2% of the baked texels may still tip behind their surface (0.48%, 6,025 texels);
  then every texel's normal is kept at least 0.1 in front of its surface.
- The PNGs: each is re-encoded losslessly at its smallest and must read back as the same pixels.
- The pale-blue yarn, rendered with the glow on, must keep a saturation of 0.15 or more at a blue hue (180 to 235
  deg) in sun and in shade (`blue_check.jpg`, `blue_check.json`): 0.176 in sun and 0.249 in shade, hue 207 deg in
  both.
- And: Tripo's parts are where they should be (the back port, the side stub, the nut, the loose end, the knob under
  the cap, the stair, four holes); flattening the eyes leaves the mouth in place; the mouth's cut edge is one clean
  loop and its pocket faces out and keeps clear of the eyes; each eye's lid covers the opening closed and hides
  open, its glass clears the lid's path, and its iris stays in the lens (at the limit toward the nose it may slip
  up to 6 deg under the rim; it slips 4); the catchlights land alike; the patches and lathes face out; no texel lies
  under more than one face; the triangles are inside `TRI_RANGE`, with Blender's count and the file's agreeing;
  every node code needs is in the file; `body`, the lids and `tail.01` to `tail.20` have no rest rotation; and
  `gltf-transform validate` is clean.

## Names in engines

The parts and joints are named with dots (`eye.L.ball`, `eyelid.L`, `tail.rig`, `tail.01`), and the lead's ruling
8 keeps them. Two engines change them on import (`engine_notes.names` in the extras):

- three.js (GLTFLoader, checked in r186) strips the dots from node and bone names (`eyeLball`, `eyelidL`, `tailrig`,
  `tail01`) and keeps each original in `object.userData.name`: find them by `userData.name`, not by
  `getObjectByName` or `getBoneByName`. The root, `tassel`, has no dot: `getObjectByName('tassel')` finds it, and
  its `userData.name` is `tassel` too, since its display name is `extras.display_name`, not `extras.name`, which
  three.js would have copied over `userData.name` (checked: `three_info.json`).
- Godot 4.7 turns the dots in node names into underscores (`eye_L_ball`, `eyelid_L`, `tail_rig`), while the
  Skeleton3D's bones keep theirs (`find_bone("tail.01")`), so the same file needs both spellings there.
- Unity, Babylon and PlayCanvas were not checked.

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
| `tail.mouth_position`, `tail.rest_direction` | (0.01319, -0.00898, -0.07713); (0.19965, -0.09297, -0.97545) |
| `tail.rest_length_m`, `tail.segment_length_m` | 0.3; 0.015 |
| `tail.joint_axis`, `tail.weights` | each joint's local +Y runs toward the tip, the chain straight along `rest_direction` at rest; at most two neighbouring joints per vertex, each strand's ring as one |
| `tail.space` | the rules work in body space: turn the world goal and air into it every frame |
| `tail.joints_note` | why 20 joints of 1.5 cm, and why the first 13 share a turn |
| `tail.shape` | the plume in words, with its measured sizes, its strands, its end and its pale-blue band |
| `tail.look_checks` | ruling 2's numbers as built: `knot_height_m` 0.1019; `targets` (want and got at 20, 30, 50, 70, 80 and 90%); `height_at_lip_m` 0.0263 and `height_past_collar_m` 0.0333; `growth_5cm_max` 0.247 (from 0.0) and `growth_5cm_max_relative` 0.954 (from 0.0); `runs_at_90` 1; `strands` 112, `strand_diameter_m` (0.0031, 0.0056), `strand_ends_m` (0.2554, 0.3), `tip_radius_m` 0.00035, `frayed` 36; `blue` 19, `blue_outer` 17, `blue_from_band_middle_deg` 40.4, `blue_alone` 0, `blue_diameter_m` (0.0031, 0.004); `knot_height_built_m` 0.1019 |
| `tail.flick` | "none for now (the lead's ruling)" |
| `tail.stream` | between asks, the chain trails downwind in the air (the world wind minus Tassel's own velocity) with a travelling wave root to tip, stronger toward the tip |
| `tail.stream_wave` | `how` (the formula, the fade and the swish); `air` (ruling 6, in words) and its numbers beside it, `air_follow_s` 0.5, `air_calm_share` 0.25, `air_full_mps` 4.0 and `air_rest_mps` 0.5; `air_direction` (0, -0.21486, -0.97664) and `air_direction_note` (the clips' air); `wave_hz` 0.5, `waves_along_tail` 0.95, `side_swing_ab` (0.06, 0.3), `up_swing_ab` (0.03, 0.12), `up_phase_rad` 1.1, `swing_fade_deg` (60, 180), `side_zone_deg` 5; `side_change` (the blend, with its measured speeds) |
| `tail.point` | `how` (the path rule, the side zone, the bend, steep goals, the streaming-to-pointing blend and its arrival ease, the overshoot, the side-change blend, and the arrival check); `bend_joints` 13, `side_zone_deg` 5, `default_side` (1, 0, 0) (Tassel's left), `pitch_yaw_order_deg` (45, 90), `pitch_first_share` 0.5, `pole_deg` (60, 80), `swing_s` 0.6, `arrival_k` 0.624, `overshoot_abc` (0.08, 5.0, 13.0); `side_change`; `checked` (what the kit checks on every build) |
| `tail.reads_as` | read where the tail points from the end of `tail.13` to the tip of `tail.20` in world space |
| `tail.engine_notes` | keep the tail's bounds following its joints (three.js, Unity, Babylon) |
| `eyes.L`, `eyes.R` | `centre` (+/-0.014, 0.00002, 0.03253), `socket_axis` (+/-0.43476, 0.0007, 0.90055) |
| `eyes.look` | `node`, `rule` (rest x yaw x pitch), `yaw_axis` (local +Y), `pitch_axis` (local +X), `rest_turn_deg` L -15, R +15 and `rest_turn_note`, `look_limit_deg` 13 and `look_limit_note`, `iris_radius_deg` 33, `pupil_radius_deg` 18, `aim` (ruling 7: one shared gaze, the body turning past the limit, the rest gaze not re-centred) and `clips_aim` |
| `eyes.blink` | `node` (`eyelid.L`, `eyelid.R`, about local +X), `open_deg` 0, `closed_deg` 125, `close_s` 0.1, `hold_s` 0.0333, `open_s` 0.17, `ease` (smoothstep) and a note |
| `engine_notes` | `names` (how three.js and Godot change the dotted names, and the root's name) and `tail_bounds` (as `tail.engine_notes`) |
| `glow` | `material` `tassel_thread`, `emissive_texture` `tassel_glow`, `emissive_factor` 0.85, and a note |
| `materials` | which parts use which material |
| `clips` | `reference_only` true, `note` (the fixed air, and what each clip keys), `fps` 30, and per clip `seconds`, `loop`, `what` and `keys` |
| `triangles`, `built_by`, `sources` | 59063; `tools/art/tassel_kit.py`; the three Tripo files |

`asset.extras.built_by` names the kit too, and each clip's own extras say `reference_only: true`.

## Clips (reference only)

Each clip's extras say `reference_only: true`: the game moves the parts by code, and these only show the
intended motion, made by the rules above. 30 frames a second. The tail in them follows `tail.stream_wave` and
`tail.point` with a fixed air (`air_direction`, scale 1) held in body space, as if the wind turned with `body`;
code turns the world air into body space every frame instead, so its tail differs from a clip's while `body` sways.

| Clip | Seconds | Frames | Loops | What it shows | Keys (channels) |
|---|---|---|---|---|---|
| `idle` | 4.0 | 121 | yes | a gentle float: `body` bobs 6 mm each way every 2 s and sways 2.5 deg each way about +Z every 4 s and 1.5 deg about +X every 2 s; the tail streams back with the stream formula's slow travelling wave (two whole waves a loop, so the loop has no seam) | `body` (translation and rotation) and the tail (65) |
| `point` | 2.5 | 76 | no | the tail swings round Tassel's left side to point straight ahead (+Z) in 0.6 s, arriving at the speed the overshoot starts at (no stop at the goal), overshoots a little, settles and holds; meanwhile both eyeballs turn 7.8 deg toward Tassel's left (the side the tail swings round) and 3 deg down from their rest turns, so eye.L ends looking 18.6 deg left of straight ahead and eye.R 3.0 deg right | `body` (translation), both eyeballs and the tail (66) |
| `blink` | 0.4 | 13 | no | both lids close (0.10 s, from 0.02 s), hold a frame and open (0.17 s), each move eased by smoothstep; it keys only the lids, so it layers over any other clip | both lids (2) |
| `look_left_right` | 4.0 | 121 | yes | both eyes look to Tassel's left (to the limit), back through the middle to its right, and home, `body` turning a quarter as far and bobbing 4 mm every 4 s; the tail streams as in `idle` (two whole waves a loop) | `body` (translation and rotation), both eyeballs and the tail (67) |
| `happy_wiggle` | 1.6 | 49 | no | two quick hops with a side-to-side wiggle, the tail swishing, a blink at the end | `body` (translation and rotation), both lids and the tail (67) |

A clip that keys the tail carries all 21 joints' translation, rotation and scale (63 channels): the translations,
the scales and `tail.root`'s rotation stay constant at their rest values (Blender's exporter writes every channel
of a keyed skeleton), so a clip layered over another holds those.

## Sizes

| | Metres |
|---|---|
| Brass bead | 0.10 across |
| Head (bead, knot, cap, eyes and stem) | 0.110 wide; 0.136 tall from the bottom knob (-0.063) to the top of the cap (0.073); 0.134 deep from the front of the lenses (0.054) to the stem's lip (-0.080); the knot itself 0.102 tall |
| Cap, bottom knob | 0.042 and 0.024 across at their widest |
| Eyes | rims 0.039 across, lenses 0.0332, eyeballs 0.0199 in radius; centres 0.028 apart, 0.0325 in front of the bead's centre |
| Mouth | 0.0127 wide, 0.0079 tall |
| Stem | its foot on the back port 0.049 behind the bead's centre, its mouth 0.079 from it; the flange 0.036 across; the collar's broad ring 0.031 across (0.3 of the knot's height); 0.027 across inside its lip |
| Tail | 0.30 from the stem's mouth to the tip (its strands end 0.255 to 0.300 along). Tall x wide at rest: 0.027 x 0.028 at the stem's mouth, 0.046 x 0.043 at 0.03 m, 0.056 x 0.048 at 0.06 m, 0.071 x 0.062 at 0.09 m, 0.086 x 0.078 at 0.15 m, 0.102 x 0.090 at 0.21 m, fullest 0.103 x 0.090 at 0.22 m, 0.098 x 0.087 at 0.24 m, 0.061 x 0.056 at 0.27 m |
| All of Tassel at rest | 0.164 wide (x -0.059 to 0.105: the plume's side reaches 0.105 toward Tassel's left), 0.160 tall (y -0.087 to 0.073: the plume hangs to 0.087 below the bead's centre), 0.422 long (z -0.368 to 0.054); the tail runs back 11.6 deg toward Tassel's left and 5.3 deg down, its joint chain ending at (0.073, -0.037, -0.370) |

From 2 m (a 60 deg tall view at 1920 x 1080) the bead is 47 px across, and the whole of Tassel with its tail is
196 x 79 px from the side, 165 x 92 from the back-side and 62 x 96 from behind; from 4 m, half that.

## Triangles

Counted in the file; Blender counts the same 59,063.

| Mesh | Triangles |
|---|---|
| `bead` | 1,589 (Tripo's bead 1,163, where the face keeps all of Tripo's faces; the bottom knob 384; the V filler 27; twins 15) |
| `cap` | 1,024 |
| `knot` | 9,399 (Tripo's knot 7,952, the wraps 1,344, twins 103) |
| `mouth` | 423 |
| `stem` | 1,092 (the stem with its flange 1,032, twins 60) |
| `plug` | 290 (three patches: 39, 94 and 157) |
| `eye.L.ball`, `eye.R.ball` | 532 each |
| `eye.L.glass`, `eye.R.glass` | 288 each |
| `eye.L.rim`, `eye.R.rim` | 586 and 588 (576 each, plus twins 10 and 12) |
| `eyelid.L`, `eyelid.R` | 260 each |
| `tail` | 41,912 (112 strands and 72 fine plies, and the core 720) |
| All | 59,063 |

The twins are the faces the visibility test mended (above): each sits 0.05 mm off the face it backs, and a mended
four-sided face makes two triangles.

## Materials, textures and the glow

| Material | Parts | How |
|---|---|---|
| `tassel_body` | bead, cap, rims, lids, stem with its flange, plug, the mouth's inside, eyeballs | opaque; polished warm golden brass (see "The brass"); satin eyeballs |
| `tassel_thread` | knot with its wraps, tail | opaque; glows softly from within: emissive = its own glow map (`tassel_glow`) x 0.85, no light needed |
| `tassel_glass` | the two lenses | clear glass with the painted catchlight, sky band and brighter rim; alpha blend, so it draws after the opaque parts |

All three share the one 2048 px texture set (linear filtering with mipmaps). Its top-left 1536 px hold the bead
and the knot, baked from Tripo's maps (the knot's from the full-detail model). They cover 52.8% of that square,
and no texel lies under two faces. Every other texel of the square, in all four maps, takes its nearest covered
texel's value (1,112,643 texels), so smaller mip levels don't darken the islands' edges or dim the glow. Along the
bottom are the eyeball (white, iris and pupil), a square for each lens (alpha, catchlight and sky band), a brass
swatch for the new brass parts (with the V filler's own corner), the mouth's inside and the wraps' rope; the
right-hand strips are the tail's cream and pale-blue yarn.

The glow map is 1024 px, on the same UVs (a soft glow needs half the detail and a quarter of the bytes). It is warm
cream-gold (sRGB 1.0, 0.80, 0.47) on the cream thread and pale blue (0.58, 0.79, 1.0) on the pale-blue yarn. On the
knot and its wraps it is full deep in the crevices between the plies and turns (found from the baked occlusion and
the shading), 20% on plain thread and a little less on the outer highlights, so the thread looks lit from within
rather than evenly paler. On the tail it is 20% on the yarn, rising in the dark gaps between the fibres and a
little in the soft grooves between the plies, so the plume glows evenly and softly along its fibres, never in
stripes. Its peak emitted luminance is about 0.56: warm and soft, never blooming (ruling 11). With the glow on, the
pale-blue yarn stays pale blue (above). The glow's strength still needs tuning in the real web build, under the
game's tone mapping and below its bloom threshold; that is the web job's.

## UV stretch

The asset critic's measure, taken on this file by `/Users/tony.guillaro/ai-runs/tassel/fix3/final/uvstretch.py`:
for each triangle, the ratio of the two singular values of the map from the triangle (in metres) to its UVs,
weighted by the triangle's area. "Off its median" counts only the area whose ratio is more than twice or less than
half its part's median, so a part painted for an even stretch (the yarn along a strand, the rope along a wrap)
counts only uneven stretch.

| Part | Median ratio | Area over 2x | Area off its median by over 2x |
|---|---|---|---|
| knot, Tripo's ropes | 1.08 | 2.0% | 1.7% |
| knot, the wraps | 1.70 | 47.9% | 10.6% |
| bead | 1.30 | 10.3% | 4.5% |
| tail | 5.03 | 98.5% | 4.1% |
| eyeballs, lenses, mouth | 1.06 to 1.42 | 0 to 2.5% | 0% |
| cap, stem, rims, lids, plug | 1.91 to 5.09 | 33 to 100% | 1.4 to 75% |

The tail's yarn is painted for its long, narrow strands, so its median of about 5 is its design; 2,040 of its
triangles, the strands' caps and points, have no UV area. The brass parts (the cap, stem, rims, lids and plug) are
mapped onto the plain brass swatch, whose faint grain hides any stretch.

## Renders

`--renders DIR` makes these from the exported file, loaded into a fresh scene. This build's are in
`/Users/tony.guillaro/ai-runs/tassel/fix3/renders` (outside the repo); `raw/` there holds every single frame.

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

The same folder holds the look critic's renders, made from this file with the critic's r4 setup (Blender EEVEE,
sky, sun and ground, AgX, a 60 deg tall view at 1920 x 1080 as a child sees it) by
`/Users/tony.guillaro/ai-runs/tassel/fix3/final/final_renders.py`, and the three.js renders, made by
`/Users/tony.guillaro/ai-runs/tassel/fix3/final/three/shoot.js` (three.js r186's GLTFLoader in headless Chromium on
the GPU through ANGLE Metal; a RoomEnvironment map, AgX and a sun; the tail's `frustumCulled` off, as the engine
notes say). `r4raw/` holds their single frames.

| File | What it shows |
|---|---|
| `a_silhouette_side.png`, `a_silhouette_side_stations.png`, `a_profile.txt` | (a) the tail at rest, an orthographic black silhouette from Tassel's right, with the stations marked, and its height every 10% of its length as a share of the knot's, measured from the render: 0.25, 0.45, 0.54, 0.68, 0.76, 0.84, 0.92, 1.01, 0.96, 0.63 from 0 to 90% |
| `b_backR_2p5m_full.jpg`, `b_backR_2p5m_idle_6frames.jpg` | (b) from behind on Tassel's right, 2.5 m away, and six frames of the idle clip |
| `c_behind_3m.jpg`, `c_behind_3m_middle.jpg` | (c) from straight behind, 3 m away |
| `d_thirdperson_4m_full.jpg`, `d_thirdperson_4m_idle_6frames.jpg` | (d) a third-person camera 4 m behind and above, and six frames of the idle clip |
| `e_front_2m.jpg`, `e_front_2m_middle.jpg` | (e) from the front, 2 m away |
| `f_tail_points_4ways.jpg` | (f) the tail pointing straight ahead (round the side), to Tassel's left, its right and up, by the kit's own path rule |
| `g_tail_root_end_0p3m.jpg` | (g) close-ups 0.3 m from the tail's root (from the side and behind on the right) and its end (from the side and behind) |
| `i_concept_side_by_side.jpg`, `i_face_concept_0p3m_2m.jpg` | (i) the concept next to a render from a like view in the concept's warm low light, and the face at 0.3 m and from 2 m |
| `three_backq_2m_idle.png`, `three_backq_2m_idle_zoom.png`, `three_backq_2m_idle_zoomL.png` | (h) three.js: from behind at a quarter, 2 m away, in the idle clip, and two enlargements |
| `three_front_2m.png`, `three_face_0p3m.png`, `three_bead_0p3m_q34L.png` | (h) three.js: the front at 2 m, the face at 0.3 m and the bead three-quarters from Tassel's left at 0.3 m |
| `three_knot_0p3m_back.png`, `three_port_0p3m_backL.png`, `three_port_0p12m_backL.png`, `three_port_0p12m_backlow.png` | (h) three.js: the knot from behind at 0.3 m, and the back port, its flange and the stem at 0.3 and 0.12 m |
| `three_info.json` | (h) what three.js made of the names (each dotted name and its three.js name), the root found by name with `userData.name` `tassel` and `display_name` `Tassel`, the five clips, and the renderer |

## The lead's rulings: what was done

1. The tail is 0.30 m from the stem's mouth (`TAIL_LENGTH`; `tail.rest_length_m` and `sizes_m.tail_rest_length`
   0.3), its strands ending 0.255 to 0.300 m along. `kit/` is untouched; `kit/m1-roost.yaml` still says about 0.5 m
   (see "Left for the lead").
2. A full, soft plume: the profile, growth, end, strands and blue band above, each checked on every build
   (`tail.look_checks`), and looked at in `a_silhouette_side.png`, `tail_profile_rest.png`,
   `g_tail_root_end_0p3m.jpg`, `turnaround.jpg` and the child's-view renders.
3. Solid, closed geometry: the tail mesh is closed (0 open edges, checked every build) and opaque; the lenses are the
   file's only alpha.
4. No fixed budget: 59,063 triangles in the whole file, inside the kit's `TRI_RANGE` of 8,000 to 60,000.
5. Big turns round the side away from the face, the bend spread over 13 joints, the swings fading to nothing toward
   180 deg, and side changes blended over 0.6 s with a smoothstep slerp; every sweep fails the build on any hit, the
   side zone and the swish included (26,626 poses, no hit).
6. The air: the world wind minus Tassel's velocity, the swings scaled by its speed with a quarter of them left in
   calm air, a change of air followed over 0.5 s; in `tail.stream_wave.air` and above. The clips keep a fixed air.
7. The eyes: one shared gaze, the body turning toward anything past the 13 deg limit, the rest gaze as built; in
   `eyes.look.aim` and above.
8. The dotted names stay; `engine_notes.names` says how three.js and Godot read them.
9. No tail flick (`tail.flick`).
10. The arrival: eased by f(u) = 3u^2 - 2u^3 + k (u^3 - u^2) with k = 0.624, the point clip keyed with it, written in
    `tail.point.how` and above; the kit checks the tip's step after the arrival is at most 1.2 times the step before
    (0.65 in this build).
11. The knot: round, twisted, softly glowing rope: more of Tripo's faces kept and shaded smooth, its colour, normals
    and occlusion baked from the full-detail model, unwrapped rope by rope into 64 larger islands (52.8% of the
    square), a warm soft glow (peak luminance about 0.56). Looked at in `three_knot_0p3m_back.png`,
    `g_tail_root_end_0p3m.jpg` and `close_ups.jpg`.
12. The bead: polished warm golden brass (median sRGB 235, 194, 107, roughness 0.26), the seam, rivets, face and
    mouth kept; judged in EEVEE with sky and sun and in three.js with an environment map.
13. The cheap fixes: the back port's ring is a designed turned flange; the loose bits, specks (among them the 9-face
    one at the back-low) and repeated faces are dropped; the plug's pivot is the side stub's patch, as its extras
    say; this README is rewritten to match the file; the root's display name is `display_name`, not `name`; the
    clips' note says what each keys, the constant joint channels and the fixed air; the UV stretch is measured
    (above) and the knot's is down to 1.7% of its area off its median.

## Differences from the concept

- The tail is one full plume of 112 solid strands that leaves the stem's mouth as wide as it lets them and swells
  to about the knot's height 0.22 m along, then rounds off into one soft mass with fine wisps at its end. The
  concept's tail is a looser sweep of separate wavy locks with flyaway fibres; solid strands with the fibres in the
  texture and the normal map (ruling 3) give a tidier, more combed plume.
- At rest the tail runs straight back, with one soft S of 6 mm; the concept draws it in a lazy S. In the game the
  stream's wave bends it.
- The thread is the concept's warm pale gold, but in the concept's own sunset light it still reads paler than the
  concept's golden, backlit thread: the concept's rim light and glow are far stronger than the soft glow ruling 11
  allows.
- The pale blue is 19 thin strands in one band over the plume's upper right, the side the concept shows, so it
  shows as fine blue lines from Tassel's right and from behind on the right, and little from its left or from below.
- The wraps are rounder and more even than Tripo's ropes, so up close they read as newer rope than the knot's.
- Below the knot a band of the brass bead shows round the bottom knob, and round the back port's flange where the
  stem stands, as Tripo made it.
- The bead mesh is only the pieces Tripo made visible: under the knot it has gaps, which show only in the exploded
  view.

## Left for the lead

- `kit/m1-roost.yaml` (line 1493) still gives Tassel "a tail about 0.5 m long"; the file's is 0.3 m (ruling 1).
  `kit/` is the lead's to update.
- `tools/art/export-example.yaml` (another job's) lists in Tassel's `expect_nodes` the eye frames, the lids and the
  tail's joints, but not `eye.L.ball` and `eye.R.ball` (the parts code turns to look) or `body` and `tassel`.
  Recommendation: add them, so the web export checks every node code moves.
- How to read "no 5 cm stretch grows by more than about 25%" (ruling 2). Against the knot's height, as the kit
  checks it, the largest growth is 0.247 (the first 5 cm, from 26.3 mm at the lip to about 51.5 mm). Against the
  plume's own height where a stretch starts, that first 5 cm nearly doubles (95%): the yarn has to leave a 27 mm
  mouth, and the ruling's own targets grow by about 36% over the 5 cm after 20% of the length (from 0.55 to about
  0.75 of the knot's height). Recommendation: read the 25% against the knot's height, as the kit does.
- The glow's strength in the web build, under the game's tone mapping and below its bloom threshold, is the web
  job's to tune.
- A change of side swings the plume behind the head and round in 0.6 s, its joints' ends moving up to 10.7 cm a
  frame, which is quick. Recommendation: if it reads as a snap in play, give side changes a longer blend of their
  own; the sweeps already cover every point of the blend.
- The stem is not part of the tail's crossing tests (the strands start inside it).

Known leftovers in the asset itself, seen in the renders: at 0.12 m the edge where the port's flange meets the
knot's rope looks jagged (`three_port_0p12m_backL.png`); at 0.3 m a few wrap edges look like torn flaps where they
dive under Tripo's ropes, and 10.6% of the wraps' area is stretched unevenly in their UVs; at 0.1 m faint seam
lines show under the smile; and the few rays the last visibility check still reports (above) are slivers too small
to see at play distance.
