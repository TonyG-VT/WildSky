# Tassel's game file

Tassel is the companion: an apple-sized brass bead in a knot of glowing cream thread, with big eyes behind
brass-rimmed glass, a small open smile, a brass cap, and a long cream tail with pale-blue strands on a brass stem
that streams with the wind and points the way. This folder holds the game file. It is built from Tripo's model by
`tools/art/tassel_kit.py`, every time, so don't edit the .glb by hand: change the kit and rebuild.

## The file

| | |
|---|---|
| File | `art/3d/tassel/tassel.glb` (glTF 2.0, binary) |
| Bytes | 12,960,740 |
| Triangles | 14,684 (the brief's budget: 8,000 to 15,000); Blender counts the same |
| Vertices | 13,404 (counted in the file, where vertices are split along UV seams and sharp edges) |
| Meshes, nodes | 15 meshes, 41 nodes |
| Skin | 1: `tail.rig` (its `skeleton`), 21 joints |
| Clips | 5, reference only |
| Textures | one 2048 x 2048 set, PNG, inside the file: `tassel_color` (colour and alpha, 4.3 MB), `tassel_normal` (4.3 MB), `tassel_mr` (metal and roughness, 1.5 MB), `tassel_glow` (the thread's glow, 1.6 MB) |
| Check | `gltf-transform validate`: 0 errors, 0 warnings, 0 infos, 0 hints |

The web copy (KTX2 textures, meshopt) is made from this file by `export_web.mjs`, which another job owns.

## Rebuild

From the `aetherwild` folder:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/tassel_kit.py -- --renders RENDERS_DIR
```

This build was made with exactly:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/tassel_kit.py -- --work /Users/tony.guillaro/ai-runs/tassel/fix-1/work --renders /Users/tony.guillaro/ai-runs/tassel/fix-1/renders
```

It takes about 25 seconds for the file and 40 seconds more for the renders on this Mac. It needs Blender 5.2 and
`gltf-transform`, which the kit finds in `~/.local/share/fnm/aliases/default/bin` by itself. It exits 0 when the
file was written and every check passed, and 1 when a check failed (the file is still written, so it can be looked
at). Leave out `--renders` to build the file only.

The command rebuilds an equivalent file, not a byte-identical one. Two runs give the same geometry, UVs, skin,
clips and extras, and the same colour, normal and glow maps; the metal-and-roughness map can differ by 1/255 in a
handful of its 4.2 million texels (4 in the last check), because Cycles bakes on the GPU. So the bytes, and the
sha256, can differ.

| Option | What it does |
|---|---|
| `--out GLB` | where the file goes (default `art/3d/tassel/tassel.glb`) |
| `--work DIR` | keeps the in-between files: the four texture PNGs, the built scene as a .blend and `stats.json` (default `/tmp/tassel-kit`) |
| `--renders DIR` | after the export, loads the exported file into a fresh scene and makes the check renders (listed below) |
| `--renders-only` | renders the file at `--out` without building it |
| `--quick` | skips the texture bake, for layout checks only |
| `--stop-after STAGE` | `parts`, `atlas`, `bake` or `rig`: saves the .blend at that point and stops |
| `--no-validate` | skips `gltf-transform validate` |

The inputs, in `art/3d/source/tripo/tassel/`:

- `low/tripo-out/tassel-low-decimate-9c04881e/model.glb`: Tripo's 19,000-triangle model (bead, knot, eyes, mouth
  and top cap in one mesh) with an 8K colour map and 4K metal, roughness and normal maps.
- `segment/segv2-detailed/tripo-out/tassel-segv2-292eaa19/model.glb`: Tripo's mesh segmentation (v2,
  "detailed") of the same mesh, 138 parts. Tripo's smartsegment failed on this model seven times ("Segmentation
  pipeline failed (code 1001)", refunded), so the kit uses segment v2's parts plus its own split by colour,
  metal and place.

Kept from Tripo: the bead with its face, the top cap and the knot, with textures baked from Tripo's own maps.
Replaced: Tripo's painted eyes (pressed flat, with a round hole cut for each new eye) and its mouth (cut out).
Dropped: the loose rivets round Tripo's eyes, its little side stub with the tuft and the nut beside it, the knot's
frayed loose end by the stem, and a stair of brass ledges under the face. Made new in code: the eyes, the mouth,
brass patches over the holes the dropped parts left, seven rope wraps over the knot's bare patches, the tail stem
and the tail.
Tidied: repeated faces and loose bits of three faces or fewer are dropped after decimation and every Tripo part's
faces are wound to face out like their neighbours; ten bead points that stood on top of the knot (pale flakes) are
tucked under it; and the few knot points that rose over eye.R's rim are pushed out round it.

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
| `bead` | `body` | the bead's centre | as `body` | nothing |
| `cap` | `body` | its foot on the bead, (0.0005, 0.0431, 0.0012) | as `body`; +Y up through the cap | nothing; code may spin it about +Y |
| `knot` | `body` | the bead's centre | as `body` | nothing |
| `mouth` | `body` | the bead's centre | as `body` | nothing |
| `plug` | `body` | (-0.0338, -0.0015, -0.0440): the middle of the patch over the side stub's hole, on Tassel's right-back | as `body` | nothing |
| `stem` | `body` | its foot on the back port, (0.0073, -0.0062, -0.0484) | local +Y along the stem to its mouth: straight back, 12 deg toward Tassel's left, 5 deg down | nothing |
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
| `tail.root` | `tail.rig` | inside the stem, (0.0092, -0.0071, -0.0576) | local +Y along the tail's rest direction | nothing: it holds the threads inside the stem |
| `tail.01` | `tail.root` | 0.02 along +Y: the stem's mouth, (0.0132, -0.0090, -0.0771) from the bead's centre | local +Y along the tail toward the tip | code: stream and point |
| `tail.02` to `tail.20` | the joint before | 0.025 along the parent's +Y | local +Y along the tail toward the tip | code: stream and point |
| `tail` | scene | no transform | | its joints: one mesh skinned to `tail.root` and `tail.01` to `tail.20` |

Every node, all 41, carries its own extras: `part`, `kind`, `source` (`tripo` or `remade`) and `moves`; the eye
frames add `axes` and the eyeballs `rest_turn_deg`.

## The mouth: what I chose

- Tripo painted its mouth into the bead's texture, and the kit's re-bake smeared it: a pale band with a stepped
  edge ran across the top, and the new eyeballs and socket cups poked through its upper corners as white wedges,
  so up close it read as a mouth full of teeth. So the kit cuts Tripo's mouth out and builds a new one in code,
  where Tripo placed it.
- A clean open smile, 12.7 mm wide and 7.9 mm tall at its middle, its corners 0.7 mm up, over its own closed
  pocket: dark red inside with a small pink tongue, 3.3 mm deep at most. The pocket keeps at least 1 mm from both
  eyeballs and socket cups (it clears them by 1.1 mm), so nothing behind it can show through, in any look or blink.
- The face round the smile is pressed onto the face's sphere and cleaned to plain brass. The mouth is its own
  node and mesh (`mouth`, 423 triangles, `tassel_body`), painted in its own corner of the texture.

## The eyes: what I chose

- Tripo's eyes were flat paint on the face, so they couldn't move. The kit presses them flat, cuts a round hole
  for each eye and builds a new eye in code from four parts on one pivot at the eyeball's centre: a brass rim
  with its socket cup (the eye's own rim, no goggles), a clear glass lens, an eyeball (white, iris and pupil)
  that turns behind the glass, and a brass lid.
- Big and friendly: the rim is 39 mm across on a 100 mm bead, the lens 33.2 mm, the eyeball 19.9 mm in radius.
  The iris is warm amber shading to brown with a darker ring at its edge, 33 deg in radius on the eyeball (about
  65% of the lens's width, as the concept draws it); the pupil is round and big, 18 deg (about half the iris).
- The glass shows: the lens is 4% opaque in the middle and rises to 30% at its rim, where glass catches more
  light, and a faint curved band of sky crosses the dome's upper part, so the eyes read as behind domed glass
  without hiding the iris.
- The highlight: a soft oval catchlight and a small glint, painted on the lens, so they stay put while the
  eyeball turns, the way a reflection does. Both lenses use the same image, the same way round: the catchlight
  sits just above the lens's middle, a little toward Tassel's right in the lens's own plane. Each lens faces
  25.8 deg out and is domed, so from the front the catchlight lands up and toward the outer side of each eye.
  The eyeballs are satin (roughness 0.40 on the iris and pupil, 0.45 on the white), so they add no sharp glint of
  their own to disagree with the painted one.
- The rest gaze: Tripo's face puts the sockets 25.8 deg out from straight ahead, and each eyeball rests turned
  15 deg toward the nose, so each gaze points 11 deg out. At rest the irises therefore sit a little toward the
  outer side of each lens; they look centred only with both eyes turned about 11 deg toward the nose.
- Looking: code turns `eye.L.ball` and `eye.R.ball` up to 13 deg from rest, any way. At the limit toward the
  nose the iris slips up to 4 deg under the rim, as an eye does at its corner; every other way it stays in the
  lens. The clips give both eyeballs the same yaw and pitch from their rest turns. How code aims the eyes at a
  point in the world (one shared gaze or each eye on its own, and when the body turns instead) is not decided:
  see "Left for the lead".
- Blinking: each lid is a thin brass shell on the eye's pivot. Open, it sits turned up and back inside the rim,
  out of sight, so the open eye looks as the concept does. A blink turns it 125 deg about local +X, down over the
  eyeball and under the glass (it passes 0.26 mm clear of it), and back: close in 0.10 s, hold one frame, open in
  0.17 s.
- No knot shows inside either rim: one of Tripo's ropes crossed eye.R's rim at its upper outer edge, so the kit
  pushes the knot's points there out from the eye's axis, at their own height, to 0.4 mm beyond the rim's outer
  edge (12 points). From the front no rope lies inside either rim; seen along eye.R's own axis, a sliver of rope
  still lies on the rim's outer bevel, 18.6 mm or more from the axis, where it tucks under the rim.

## The knot: what I chose

- The knot is Tripo's, decimated to 2,626 faces, plus seven rope wraps made in code (1,692 triangles) and joined
  into the same mesh. Tripo's knot left bare brass on Tassel's right and back-right (where the side stub and its
  nut sat) and on its left-back (where the knot's frayed loose end came out of its socket). Four wraps cross the
  right side (three side by side across the gap and a short one by the stem) and three sweep down and back on
  the left-back. From the side, at rest, the knot now covers the bead but for thin slivers between ropes; a band of
  the bead shows round the bottom knob and round the back port, as Tripo made it.
- Each wrap follows its own path over the bead, never over the knot: an arched rope 15 mm wide and 5.2 mm high
  whose edges sink 1.2 mm into what lies under it, and whose ends dive under the knot's ropes over their last
  7.5 mm, so it reads as a rope of the same knot. The wraps are 55 to 92 mm long.
- The wraps' rope is painted from the knot's own colours (a ramp of 64 steps taken from the knot's texels, dark
  to light): seven strands twisting at about 32 deg to its length, as twisted rope does, with fibres and soft
  shading, repeating every 63 mm with no seam.
- The holes the dropped parts left are closed by four brass patches (`plug`, 367 triangles), each following the
  bead's round surface from the hole's own edge: three lie under the wraps, and the fourth fills the V under the
  face on Tassel's left, where Tripo's bead ended in a stair of ledges that caught the sky like loose flakes; that
  one, and the loose end's deep socket, are in the darker brass of a cavity.

## The tail: what I chose

- Seven soft clumps of yarn bound in the brass stem's mouth: six round the outside (8 sides each) and a thinner
  one in the core (6 sides). They spread a little, fullest about 0.25 to 0.30 m along (7.3 cm wide and 5.6 cm
  tall there, 2.6 cm by 2.4 cm by the stem), and gather in again toward the end (3.2 cm by 2.8 cm), so the tail
  reads as one soft tassel, and as a pointer when it points.
- Each clump has its own gentle S-wave and slow twist, out of step with its neighbours, its own length (the
  longest reaches exactly the 0.5 m rest length), a soft oval section and a rounded end cap. Five clumps are
  cream, taken from the knot's own colour; two are pale blue, one over the top and one low on Tassel's left, as
  in the concept. Each is painted with a soft plied-yarn pattern running along it.
- All of it is solid, closed geometry: each clump's start is closed inside the stem's ferrule and its end is a
  rounded cap, so the mesh has no open edge at all. No hair cards, so nothing shimmers.
- One mesh (2,105 vertices in the file, 3,536 triangles) skinned to 21 joints: `tail.root`, fixed inside the stem,
  and 20 moving joints, from `tail.01` at the stem's mouth to `tail.20`, 2.5 cm apart: 0.5 m in all.
- Rings: two per joint over the first 0.20 m (`tail.01` to `tail.08`, where pointing bends it), at each joint's
  quarter points, and one per joint after that, so a bend shows as a smooth curve, not as corners.
- Why 20 moving joints: at 2.5 cm a joint, the streaming wave (about one wavelength along the tail) gets about 20
  joints per wave, so it reads as a smooth curve; the point spreads its turn over the first 8 joints (20 cm), so
  even the largest possible turn, 180 deg, bends each of them 22.5 deg and still reads as one bend; and the tail
  stays light to skin. The fixed root keeps the threads in the stem whatever the chain does.
- Clean weights: each vertex follows at most two neighbouring joints, blended linearly between the joints'
  middles; inside the stem it follows `tail.root` alone.
- At rest the chain is straight along its rest direction. Streaming and pointing are done by code, by the rules
  below; the clips follow the same rules exactly.

## How the tail streams and points

These rules are in the root extras (`tail.point` and `tail.stream_wave`) with their numbers.

- Pointing, the path rule: the turn that carries the rest direction onto the goal is the shortest arc (axis =
  rest direction x goal). `tail.01` to `tail.08` each take 1/8 of its angle, so `tail.08` to `tail.20` point
  straight at the goal. Only near straight against the rest direction (ahead, about 11.5 deg to Tassel's right and
  5 deg up) is the side of the shortest arc ambiguous: within 5 deg of that point (`side_zone_deg`) the tail keeps
  the side it went round last frame, or Tassel's left (+X, `default_side`) if there is none.
- Streaming: the same path rule turns the rest direction onto the direction the air goes, and a travelling wave
  runs root to tip on top of that, stronger toward the tip (the formula and numbers are in `stream_wave.how`).
  Its side axis is the air direction x +Y, except within 5 deg of straight up or down, where it keeps last
  frame's side. Joint rotations come from the joint directions with least twist: from `tail.01` to the tip, each
  joint takes the shortest turn from where its parent carried it, so the flat fan never rolls. The happy wiggle's
  swish doubles both swings at 2.5 waves a second.
- Switching: from streaming to pointing and back, blend each joint's local rotation (slerp, the shorter way) over
  0.6 s (`swing_s`), eased by smoothstep. On arriving at a point, the turn overshoots and settles: angle x (1 + a
  e^(-b t) sin(c t)), with (a, b, c) = (0.08, 5.0, 13.0).
- Reading where it points (as a child sees it): the direction from `tail.08` to `tail.20` in world space.
- Checked by the kit on every build: the tail posed toward 240 directions spread over the sphere, by the point
  rule (tip on the goal every time), the stream rule (four moments of the wave each) and the swish, plus every
  clip at every frame (30 a second): no tail vertex inside the bead or knot, and no triangle under 15% of its rest
  area (the smallest was 36.9%, in the swish). The idle clip matches the stream formula and the point clip ends
  on its goal, both to 0.000 deg.
- In an engine, the tail's bounds must follow its joints: it is skinned and swings up to 0.5 m from where it was
  exported, so a bounding volume computed once goes stale and the tail gets culled once Tassel flies off. In
  three.js set `frustumCulled = false` on the tail mesh (one mesh) or recompute its bounding sphere after posing
  each frame; in Unity use the root bone and Update When Offscreen; in Babylon call `refreshBoundingInfo` after
  posing. (`tail.engine_notes` says the same.)

## Extras on the root node `tassel`

| Key | Value |
|---|---|
| `id`, `name` | `"tassel"`, `"Tassel"` |
| `units`, `axes`, `root`, `rotation_rule` | metres; +Y up, +Z forward, +X Tassel's left; the root is the bead's centre; rotation = rest x motion, right-hand rule |
| `scene_roots`, `scene_roots_note` | `["tassel", "tail"]`, and why: add the whole scene |
| `sizes_m` | `bead_diameter` 0.1, `tail_rest_length` 0.5, `eye_rim_diameter` 0.039, `eye_lens_diameter` 0.0332, `eyeball_radius` 0.01988 |
| `parts` | the node names: `body`, `bead`, `cap`, `knot`, `mouth`, `stem`, `plug`; per eye `frame`, `rim`, `glass`, `ball`, `lid`; `tail_mesh`, `tail_skeleton` |
| `tail.joints`, `tail.root_joint`, `tail.moving_joints` | `tail.root`, `tail.01` to `tail.20`; `tail.root` never moves; `tail.01` to `tail.20` |
| `tail.mouth_position`, `tail.rest_direction` | (0.01319, -0.00898, -0.07713); (0.19965, -0.09297, -0.97545) |
| `tail.rest_length_m`, `tail.segment_length_m` | 0.5; 0.025 |
| `tail.joint_axis`, `tail.weights` | each joint's local +Y runs toward the tip; at most two joints per vertex |
| `tail.stream` | between asks, the chain trails downwind with the shared wind (`sky.wind`), with a travelling wave root to tip, stronger toward the tip |
| `tail.stream_wave` | the formula in `how`, with the idle clip's numbers: `air_direction` (0, -0.21486, -0.97664) and its note, `wave_hz` 0.45, `waves_along_tail` 0.95, `side_swing_ab` (0.06, 0.3), `up_swing_ab` (0.03, 0.12), `up_phase_rad` 1.1, `side_zone_deg` 5; and `not_decided` (see "Left for the lead") |
| `tail.point` | the path rule and the switching rule in `how`, `bend_joints` 8, `side_zone_deg` 5, `default_side` (1, 0, 0), `swing_s` 0.6, `overshoot_abc` (0.08, 5.0, 13.0), and `checked` (what the kit checks) |
| `tail.reads_as` | read where the tail points from `tail.08` to `tail.20` in world space |
| `tail.engine_notes` | keep the tail's bounds following its joints (three.js, Unity, Babylon) |
| `eyes.L`, `eyes.R` | `centre` (+/-0.014, 0.00002, 0.03253), `socket_axis` (+/-0.43476, 0.0007, 0.90055) |
| `eyes.look` | `node`, `rule` (rest x yaw x pitch), `yaw_axis` (local +Y), `pitch_axis` (local +X), `rest_turn_deg` L -15, R +15, `look_limit_deg` 13, `iris_radius_deg` 33, `pupil_radius_deg` 18, notes on each, and `clips_aim` (both eyes take the same yaw and pitch in the clips; the aim rule is not decided) |
| `eyes.blink` | `node` (`eyelid.L`, `eyelid.R`, about local +X), `open_deg` 0, `closed_deg` 125, `close_s` 0.1, `hold_s` 0.0333, `open_s` 0.17 |
| `glow` | `material` `tassel_thread`, `emissive_texture` `tassel_glow`, `emissive_factor` 0.85, and a note |
| `materials` | which parts use which material |
| `clips` | `reference_only` true, `fps` 30, and each clip's `seconds`, `loop` and `what` |
| `triangles`, `built_by`, `sources` | 14684; `tools/art/tassel_kit.py`; the two Tripo files |

## Clips (reference only)

Each clip's extras say `reference_only: true`: the game moves the parts by code, and these only show the
intended motion, made by the rules above. 30 frames a second. Every clip keys `body` and the tail joints; the last
column says what else.

| Clip | Seconds | Loops | What it shows | Also keys |
|---|---|---|---|---|
| `idle` | 4.0 | yes | a gentle float bob (6 mm each way) and sway, the tail streaming back with a slow travelling wave | |
| `point` | 2.5 | no | the tail swings round Tassel's left side to point straight ahead (+Z) in 0.6 s, overshoots a little, settles and holds; the eyes glance the same way | the eyeballs |
| `blink` | 0.4 | no | both lids close (0.10 s), hold a frame and open (0.17 s) | the lids |
| `look_left_right` | 3.0 | yes | both eyes look to Tassel's left (to the limit), back through the middle to its right, and home | the eyeballs |
| `happy_wiggle` | 1.6 | no | two quick hops with a side-to-side wiggle, the tail swishing, a blink at the end | the lids |

## Sizes

| | Metres |
|---|---|
| Brass bead | 0.10 across |
| Bead with its knot | 0.110 wide, 0.109 deep; 0.136 tall from the bottom knob (-0.063) to the top of the cap (0.073) |
| Eyes | rims 0.039 across, centres 0.028 apart, 0.0325 in front of the bead's centre |
| Mouth | 0.0127 wide, 0.0079 tall |
| Stem | from the back port to its mouth, 0.079 from the bead's centre |
| Tail | 0.50 from the stem's mouth to the tip; 0.073 wide and 0.056 tall at its fullest |
| All of Tassel at rest | 0.18 wide, 0.14 tall, 0.62 long (the tail streams back 12 deg to Tassel's left and 5 deg down) |

## Triangles

Counted in the file; Blender counts the same 14,684.

| Mesh | Triangles |
|---|---|
| `bead` | 1,389 (the face keeps all of Tripo's faces) |
| `cap` | 759 |
| `knot` | 4,318 (Tripo's knot 2,626, the wraps 1,692) |
| `mouth` | 423 |
| `stem` | 580 |
| `plug` | 367 (four patches: 79, 94, 157 and 37) |
| `eye.L.ball`, `eye.R.ball` | 532 each |
| `eye.L.glass`, `eye.R.glass` | 288 each |
| `eye.L.rim`, `eye.R.rim` | 576 each |
| `eyelid.L`, `eyelid.R` | 260 each |
| `tail` | 3,536 |
| All | 14,684 |

## Materials, textures and the glow

| Material | Parts | How |
|---|---|---|
| `tassel_body` | bead, cap, rims, lids, stem, plug, mouth, eyeballs | opaque; satin brass from Tripo's own brass (roughness about 0.39); satin eyeballs |
| `tassel_thread` | knot with its wraps, tail | opaque; glows softly from within: emissive = its own glow map (`tassel_glow`) x 0.85, no light needed |
| `tassel_glass` | the two lenses | clear glass with the painted catchlight, sky band and brighter rim; alpha blend, so it draws after the opaque parts |

All three share the one 2048 px texture set. Its top-left 1536 px hold the bead, cap and knot, baked from
Tripo's maps (they cover 22% of that square; no texel lies under two faces, since the few faces that Blender's
unwrap folded over each other are unwrapped again on their own); along the bottom are the eyeball (white, iris
and pupil), the lens (alpha, catchlight and sky band), a brass swatch for the new brass parts and the mouth's
inside; the right-hand strips are the tail's cream and pale-blue yarn and, at the bottom, the wraps' rope.

The glow map is warm cream-gold, full deep in the crevices between the plies and turns, 20% on plain thread and a
little less on the outer highlights, so the thread looks lit from within rather than evenly paler. Its peak
emitted luminance is about 0.56. In test renders of the face (EEVEE, glow on against glow off) it lifts the
thread's brightness by about 7% on average in sun (up to about 30% in the crevices) and 36% in shade. It still needs tuning in the real web build, under the
game's tone mapping, below the game's bloom threshold; that is the web job's.

## Renders

`--renders DIR` makes these from the exported file, loaded into a fresh scene. This build's are in
`/Users/tony.guillaro/ai-runs/tassel/fix-1/renders` (outside the repo); `raw/` there holds every single frame.

| File | What it shows |
|---|---|
| `turnaround.jpg` | eight views round Tassel at rest |
| `face_big.jpg` | the face, front and three-quarter, close up |
| `face_2m_front_x8.png`, `face_2m_q34_x8.png` | the face as a child sees it from 2 m (a 60 deg tall view at 1920 x 1080, where the bead is 47 px across), blown up 8 times so the pixels show |
| `clip_idle.jpg`, `clip_point.jpg`, `clip_blink.jpg`, `clip_look_left_right.jpg`, `clip_happy_wiggle.jpg` | six frames of each clip: all of Tassel with the tail bending (top row) and the face (bottom row) |
| `tail_points.jpg` | the tail pointing forward, to Tassel's left, to its right and up |
| `pivots_parts.png`, `pivots_eye.png`, `pivots_tail.png` | every pivot as small named axes (red +X, green +Y, blue +Z) |
| `parts_exploded.png` | the parts pulled apart, with their names |
| `parts_colours.jpg` | each part in its own flat colour, to check the split |
| `silhouette.jpg` | flat black silhouettes: front, side, three-quarter and top |
| `concept_side_by_side.jpg`, `concept_face_side_by_side.jpg` | the concept (`docs/concepts/2026-10-26/tassel.jpg`) next to a matching render, whole and face |

## Differences from the concept

- The tail is seven soft clumps of solid yarn, not the concept's fluffy, fibrous yarn: fine fibres would need
  hair cards, which the brief rules out.
- The thread is a paler cream with a softer glow than the concept's golden, backlit thread.
- The pale blue is two of the seven clumps, one over the top and one low on Tassel's left, so it shows less from
  the side than the concept's band.
- The stem is a slim brass cone with a flange; the concept's is a chunkier ringed collar.
- The tail is longer next to the bead than the concept draws it, because the kit sets it at 0.5 m.
- Below the knot a band of the brass bead shows round the bottom knob, and round the back port where the stem
  stands, as Tripo made it.
- Under the face on Tassel's left a small patch of darker brass fills the V between two ropes, where Tripo's bead
  ended in a stair of ledges.
- Up close the wraps are rounder and more even than Tripo's ropes, and some of Tripo's ropes keep flat, paper-like
  edges.
- The bead mesh is only the pieces Tripo made visible: under the knot it has gaps, which show only in the
  exploded view.

## Left for the lead

These are choices about how Tassel behaves, so the kit doesn't make them; its clips assume none of them.

- The tail in the wind (`tail.stream_wave.not_decided`): how wind strength changes the swings and what a calm
  tail does; whether the air is the world wind alone or the wind minus Tassel's own velocity; and how fast the
  tail follows a change of air.
- The eyes' aim rule (`eyes.look.clips_aim`): one shared gaze or each eye aimed on its own (aimed on its own, each
  eye runs past the 13 deg limit for a point a few degrees to one side), and when the body turns instead; and
  whether to re-centre the rest gaze, which would change the look.
- A tail flick: the file has no flick rule or clip. The happy wiggle's swish (both swings doubled, at 2.5 waves a
  second) is a starting point.

Known leftovers in the asset itself: the baked parts use 22% of their square of the texture (more, larger UV
islands would make them sharper); some of Tripo's ropes have flat, paper-like flaps; up close the knot's outline
shows facets and its plies are softer than in Tripo's 8K source.
