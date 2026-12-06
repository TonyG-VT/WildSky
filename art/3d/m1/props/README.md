# M1 shared props and the walkable bakery

Game-ready files for the M1 engine test (the roost piece, `~/ai-runs/m1-min/kit-0.12.0/m1-roost.yaml`, with the
lead's rulings in `~/ai-runs/m1-min/rulings.md`). Every engine team loads the same files. `props.json` is the
manifest: for each prop its files with their sizes (as they are, Brotli and gzip), bounding box, pivot,
footprint, every marker node with its position and rotation, its collision nodes, triangle counts, textures,
source and known flaws. It is measured from the exported `.glb` files, the way an engine reads them.
`checks.json` holds every check's result with its numbers (308 checks, none failed).

The ruling these files follow (P1): "Build clean, correct, real-size game assets with good PBR materials,
quickly. Don't polish past correct, and list known flaws instead of chasing them." The known flaws are in
`props.json` (`known_flaws`, per prop) and below.

## Conventions (every file)

- Metres, glTF +Y up, the prop's front faces glTF +Z. The pivot (the scene's origin) is on the floor at the
  middle of the footprint, unless the prop's `pivot` (in `props.json` and the root node's extras) says otherwise.
- Plain glTF 2.0 binary (`.glb`): no Draco, no meshopt, no KTX2. PNG or JPEG textures inside. PBR
  metallic-roughness.
- Collision: closed convex meshes, each in its own node whose name ends in `.collision` (engines hide these and
  make colliders of them). Every walkable collision top is within 2 mm of the visible surface.
- Markers: empty nodes with exact names. The root node's glTF extras say what each part is and give the key sizes.
- Real size against the Skywright (1.25 m, `~/ai-runs/hands/fix-5/r6/final7/sky_final7.glb`), who stands beside
  each prop in its renders.

## What is here

| Folder | What | Size (m, x × y × z) | Triangles (visible / collision) |
|---|---|---|---|
| `roost-frame/` | The roost frame: two wooden posts on stone footings, two beams, brass plates, rope wraps, a pennant and a lantern. Ten perch spots, `perch-spot.01` to `.10` | 3.87 × 1.68 × 0.53 | 15025 / 84 (7 boxes) |
| `perch/` | The one shared perch: a 0.44 m square wooden pad on a brass plate, 0.06 m deep. Made by script with `tex.wood` and `tex.brass` | 0.45 × 0.06 × 0.45 | 80 / 36 |
| `chalk-board/` | Rafi's chalk board, blank: slate in an oak frame on a post, the tray his chalk clips need, a tin bucket. Markers `tally-area`, `number-area`, `spot.chalk_board` | 0.77 × 1.19 × 0.35 | 7673 / 48 |
| `trellis/` | The brass-rung trellis, exactly to the motion proof's trellis spec. Marker `climb.trellis` | 0.55 × 4.32 × 0.18 | 2708 / 36 |
| `barrel/` | The barrel Nugget hides in: open-topped, iron hoops, a rope loop; 0.95 m tall, cavity 0.47 m deep. Marker `spot.inside` | 0.88 × 0.95 × 0.90 | 6244 / 268 (13 pieces) |
| `dock/` | The sky-dock: deck 2.8 m wide on posts and stone piers, stairs from the land end, low kerbs, mooring posts, lamp post, cargo crane, crate, sacks, rope coil. Marker `spot.barrel` | 4.63 × 4.27 × 6.79 | 18428 / 3340 (48 pieces) |
| `collision-post/` | The collision post: wooden, 0.3 m across, 1.5 m high | 0.30 × 1.50 × 0.30 | 252 / 252 |
| `bakery/` | Plum's bakery, walkable: one room inside with the oven, the yard in front of the door with a low wall and a 1.5 m gate, the trellis wing with its flat stone top (the roof's walkable part), a hinged door | 8.70 × 7.44 × 15.95 | 29713 / 1690 (89 pieces) |
| `textures/` | The shared textures: `tex.brass`, `tex.wood` (PBR sets), `tex.chalk`, `tex.chalk-digits`, `tex.grass-blade` (each with a `.json` saying how it is laid out), and the Poly Haven CC0 maps the props use (`polyhaven/`, with `SOURCE.txt`) | | |

Each prop folder holds the `.glb` (what the engines load), the `.blend` it was exported from (Blender 5.2) and
`renders/` (each beside the Skywright; the bakery's also show its yard, the trellis, the roof part and the
inside, and the dock's and bakery's collision in see-through red). `tex.key-outline` is not made: ruling M13
drops it.

Markers (glTF, metres, from each prop's pivot; all `props.json` → `markers`):

- roost-frame: `perch-spot.01`–`.05` at y 1.2, `.06`–`.10` at y 0.4, x −1.28, −0.64, 0, 0.64, 1.28, z −0.2745
  (fill order: top row left to right, then the bottom row). The pivot is `anchor.roost`: the frame's front
  (the footings' front faces) on z = 0, at deck height.
- chalk-board: `tally-area` (0.045, 0.80, 0.081), 0.34 × 0.12 m; `number-area` 0.105 m below it, 0.14 × 0.09 m;
  `spot.chalk_board` (0.045, 0.822, 0.081); all on the writing face, facing +Z. The tray's top is 0.60 m up,
  0.07 m out from the slate, with the chalk's hole (root extras: `chalk_tray`).
- trellis: `climb.trellis` (0, 1.79, 0), the plane of the rung axes, facing +Z; 17 rungs 0.21064 m apart.
- barrel: `spot.inside` (0, 0.48, 0), the cavity floor's middle.
- dock: `spot.barrel` (−0.042, 1.027, 2.262) on the deck, turned 180° so its +Z faces the stairs.
- bakery: `trellis.mount` and `spot.trellis_bottom` (2.6, 0.03, −3.79); `spot.trellis_top` (2.6, 3.611, −3.835);
  `spot.yard_gate` (0, 0.03, −0.2); `spot.gearling.04` (1.75, 3.611, −4.535); `spot.gearling.05`
  (3.4, 3.611, −4.335); `roof.corner.1`–`.4` (x 1.235 / 3.85, y 3.611, z −3.835 / −6.25); `bakery.door_portal`
  (0, 1.35, −6.425), facing +Z. The door node `bakery.door` has its origin on the hinge (−0.69, 0.155, −6.44): turn
  it +88° about its own +Y to open it, inward; its collision is its child, so it turns with it.

## How to remake them

Blender runs in the background only. From the repo's root (`~/Code/nerdy-games/aetherwild`):

```sh
sh tools/art/m1/props/build_all.sh                     # everything below, in order (about 3 minutes)

B="/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python"
$B tools/art/m1/props/textures.py                      # the shared textures and the Poly Haven copies
$B tools/art/m1/props/perch.py                         # then any prop on its own:
$B tools/art/m1/props/collision_post.py
$B tools/art/m1/props/trellis.py
$B tools/art/m1/props/roost_frame.py
$B tools/art/m1/props/chalk_board.py
$B tools/art/m1/props/barrel.py
$B tools/art/m1/props/dock.py
$B tools/art/m1/props/bakery/build_c.py                # runs bakery/build_a.py and bakery/m1.py
$B tools/art/m1/props/render.py -- tools/art/m1/props/render_specs/dock.json     # renders, one spec at a time

PY=/Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13
$PY -I tools/art/m1/props/checks.py [prop ...]         # the checks, from the .glb files; writes checks.json
$PY -I tools/art/m1/props/report.py                    # props.json (after the checks)
```

`M1_PROPS_WORK` may name a folder for in-between files (default: a folder in the temporary folder). Saving uses
no backup files (`.blend1`).

What the scripts read from outside this folder: the Tripo models in `art/3d/source/tripo/props/` (roost frame,
chalk board, barrel, dock: the `low` models); the Poly Haven sets in
`~/Code/nerdy-games/.helpers/bld-proto/proto/textures/` (copied into `textures/polyhaven/` by `textures.py`); for
the bakery, two Tripo files outside the repo, `~/ai-runs/buildings-research/round2/tripo/t1b-texture/model.glb`
(108 MB) and `~/ai-runs/buildings-research/tripo/t3-interior/model/tripo-out/br-t3-interior-model-aa3e6c90/model.glb`
(87 MB); the motion proof's trellis spec and test scene
(`~/Code/nerdy-games/.helpers/motion-proof/tools/anim/specs/trellis.json`, `local/out/skywright-test-trellis.glb`);
and, for the renders and checks only, the Skywright, Rafi (`art/3d/characters/rafi.glb`) and the Gearlings
(`art/3d/gearlings/`). Nothing is downloaded and no generator is called.

## How they were checked

`checks.py` reads each `.glb` as an engine would and checks, for every prop: plain glTF 2.0, PNG or JPEG
textures, PBR materials, standing on y = 0, every collision node closed and convex, the markers there with the
right names; and each prop's own needs. Among them: the perch's standing surface 0.44 m square at its pivot,
0.06 m deep; the perch spots where the perches rest on the beams; the chalk tray (top 0.60 m, 0.07 m out, 2 cm
thick), the chalk's hole and the writing face's markers where Rafi's clips need them; every rung, rail and
bracket of the trellis within 0.0001 mm of the motion proof's test scene; the barrel open at the top, with room
for every Gearling on its cavity's floor, turned every 30 degrees; the dock's rises at most 0.3 m, the barrel
standing at `spot.barrel` clear of every collision; the bakery's pivot, gate gap, the trellis wing against the
motion proof's test scene (within 0.02 mm), the roof part's size, both Gearlings standing on the stone top in
every quarter turn, the door and its hinge. The walkable check: a grid of vertical lines over each walkable collision node's top; at each, the
collision's top against the highest visible point seen from 1 cm above it, leaving out points where another
collision node stands on the surface; every point must be within 2 mm.

Every render was looked at: the props beside the Skywright from two sides, and the bakery's yard, trellis, roof
part and inside. A full rebuild with `build_all.sh` gives the same bytes for every file but `bakery.glb`, which
differs in bytes only (the same triangles, bounding box, collision and markers).

## Choices made, and why

General:

- Collision is many small convex nodes rather than one mesh per prop: every engine's physics takes convex
  shapes directly, and each piece can be told apart (walkable, solid, the door's, the barrel's). Boxes where
  boxes fit; elsewhere hulls of the model's own points, or of points measured with rays where a hull of the
  vertices would stand over what it covers (the dock's treads and stringers). Groups are in the root extras
  (`collision_groups`) where a prop has several kinds.
- The checks measure the exported `.glb`, not the `.blend`, so they test what the teams get.
- Tripo's textures were shrunk to 2048 px (from 4K and 8K): no size limit applies (BOC-56), but load time
  scores, and 2048 holds the detail at these props' sizes. Base colour and normal maps JPEG, metallic-roughness
  PNG.
- `tex.brass` is made by script (noise: brushed streaks and a sparse darker patina); `tex.wood` is Poly Haven's
  plywood (CC0), as it comes. The shared props made by script (perch, trellis, collision post) use them.
- A few small parts of the bakery keep build A's plain colours (brass, soot, iron, glass, the glowing beads and
  lamps) or vertex colours (the painted props): they are small, and a texture would add nothing there.

Per prop:

- **Roost frame.** Tripo's proportions don't hold the perch layout (its beams 0.56 m apart where the rows are
  0.8 m apart, its span too short), so the script re-fits it without changing its parts: scaled 3×, the span
  stretched so the outer perches stand 2 cm clear of the posts, each beam's top 0.06 m under its perch row
  (0.34 m and 1.14 m), so the 0.06 m deep perch rests on it; the footings squashed to 0.14 m to make room under
  the low beam.
- **Perch.** Flat and open to its edges (no rim a Gearling's feet could catch on), 45 mm of wood on a 15 mm brass
  plate standing 6 mm proud, brass corner caps; its pivot is the standing surface's middle (the perch spot).
- **Chalk board.** Scaled so Tripo's ledge lands at 0.60 m (×1.22), the slate flattened onto one upright plane,
  and a new tray block exactly as Rafi's chalk clips need it (top 0.60 m, 0.07 m deep from the slate, 2 cm
  thick, the chalk's hole 12 mm across and 4 mm deep), 0.56 m wide and centred on the slate.
- **Trellis.** Built with the same primitives, vertex counts and sizes as the motion proof's test scene, then
  turned a quarter turn so the climber stands on +Z (the kit's front); its pivot is the trellis foot. Its
  collision is a solid box from the rungs' front to the wall, so a climber's hands and feet meet the rungs'
  front, and thin boxes round the rails above the roof slab, so nothing stands over the roof's walkable top.
- **Barrel.** 0.95 m tall, so the Skywright's push (palms 0.82 m up on an upright surface) lands on its side
  13 cm under the rim; its cavity deepened from Tripo's 0.19 m to 0.47 m so the largest Gearling (0.40 m tall,
  0.36 m wide) fits below the rim. Its collision is a bottom and twelve wall pieces, so the cavity stays open
  when it is pushed and tipped.
- **Dock.** Scaled 7× (planks 0.25 m wide, the deck 2.8 m × 5.8 m, the crane 2.2 m over the deck): room for the
  0.9 m barrel with 1.1 m to spare on each side and for the Skywright to push it. Squared and levelled, the
  stairs re-spaced into four even rises of 0.257 m (under the 0.3 m step-up; Tripo's were 0.38, 0.17, 0.24 and
  0.24 m). Deck boards laid over Tripo's deck (its planks had gaps and grooves down to the beams), so the deck
  is one flat visible surface with its collision exactly under it. The rope railing's sagging ropes taken out
  (too high to step over, too soft to stop a barrel), its posts kept as mooring posts. Low kerbs added (0.25 m
  high, 0.16 m wide) along both sides and across the far end: they keep the barrel on the deck and the player
  steps over them; the land end stays open for the stairs. `spot.barrel` is 1.4 m in from the land edge, facing
  the stairs, so the barrel's rope loop faces whoever comes up them. The pivot is the stairs' foot, on the
  ground; the dock reaches out along +Z over the island's edge, which is where its stone piers go down.
- **Collision post.** Round, 64 sides (each flat 0.18 mm inside the circle), `tex.wood` with its grain up the post.
- **Bakery.** Devin's build C (ruling M1), copied into `tools/art/m1/props/bakery/` and changed there (each change
  marked "M1:"). Turned so the yard faces +Z, the pivot at the middle of the gate gap on the yard wall's outer
  face line, everything inside the ground's pad (x −7 to 7, z −16 to 0). The yard: cobble paving 0.03 m up, a
  low stone wall 0.8 m high and 0.3 m thick with a grey coping, gate pillars 1.0 m, one gate gap 1.5 m. The
  trellis wing: a solid stone block right of the door, built round `trellis.mount` to the motion proof's spec
  (its face 0.16 m behind the rung axis, the 0.08 m roof slab's top level with the top rung's top, 3.611 m up,
  its coping 0.045 m behind the rung axis), its flat grey stone top 2.615 × 2.415 m the roof's walkable part.
  The gable's window, the strut that would stand on the stone top and the gable's verge overhang are gone, so
  nothing hangs over the walkable top. The door is a hinged node, exported closed, so each build can open it on
  approach or leave it open (the ruling leaves that to the build). The door portal marker, which came through
  the quarter turn, faces +Z again. Collision for everything a player can walk into or stand on, the roof as it
  is drawn (each tile course, slab and ridge stone).

## Known flaws

Listed, not chased (ruling P1). Also in `props.json`, per prop.

- **Roost frame:** the stretched span, plain post and footings stretch their wood texture; the seven collision
  boxes stand slightly proud of the rope wraps and plates; Tripo's textures at 2048 px.
- **Chalk board:** the tray's wood (tinted Poly Haven planks) is cleaner than Tripo's frame; no collision on the
  rope bar and the bucket's hook; four collision boxes.
- **Trellis:** its collision is one solid box (plus the rails above the slab), not the rungs one by one.
- **Barrel:** the inner wall's texture stretched about 2.6× below the rim; thin light lines where the cavity's
  floor meets its wall, seen close from above; the 12-sided collision up to 14 mm proud between its corners,
  the rope loop and hoops 4 to 6 cm outside it at the loop.
- **Dock:** a few small Tripo shards poke through the deck boards by the crane's foot and the land-end mooring
  posts, and two small lumps at the second sack's foot; Tripo's edge beams outside the kerbs (8 to 16 cm) and the
  braces and bracket under the deck have no collision; the stone piers hang 0.76 m below the stairs' foot (for
  the island's edge); the hulls of what stands on the deck start 14 mm above it; the deck boards are cleaner
  than the rest; the treads' rounded nosings (2 to 6 cm) have no collision, nor 2 to 4 cm strips at the upper
  treads' ends, with 1 to 3 cm slots beside them; the stringers' collision stands up to about 0.2 m over their
  uneven tops beside the second and third treads; 332 open edges (139 Tripo's, the rest where the ropes were
  cut out).
- **Bakery:** the main roof can be walked on: a step of 5 to 9 cm from the stone top's back-right corner
  (3.61 m up) gets onto it, and its collision's tile courses slope 23.5° with 4.6 cm steps between them, its
  slabs 30° and its ridge stones and chimney top are flat, all under the 35° walkable limit (the roof's overall
  pitch is 30°), so the ground's `wall.collision` stands 9.5 m high and no jump from it carries over the walls
  (corrected 2026-11-06: this line gave the tiles as 36.5°, over the limit); the 0.8 m yard wall is inside the auto-mantle
  range, so it can be climbed as well as walked through; the pivot is on the gate's outer face, `spot.yard_gate`
  0.2 m inside; the roof slab's back runs 0.1 m into the gable and may show about 1 cm; the front-right corner
  post stands out 0.12 m beside the wing; the doorway's arch is boxed (its upper corners from 1.85 m have no
  collision, the box over the door closes its crown above 2.3 m); the grey stone top is a grey copy of the wall
  texture; a 3 cm paving lip at the gate (the paving has a 5 cm footing below the ground); no collision on the
  hanging sign, lantern, awning, pendant lamps and small loaves; the wing's face is 2.5 m wide where the test
  scene's wall is 3.2 m; its materials `glow_beads` and `lamp_glow` use `KHR_materials_emissive_strength` (10 and
  2.5), an optional extension (not in `extensionsRequired`), so an importer without it draws them 10 and 2.5 times
  dimmer: after import, check their emissive strength and set it to 10 and 2.5 if your importer dropped it;
  rebuilding needs the two Tripo files above.
- **Perch, collision post:** none found.
