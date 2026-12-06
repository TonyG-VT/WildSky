# M1 world: the haven ground, the islet and the far islands

The world assets for the M1 engine test (kit 0.12.0, `m1-roost.yaml`, with the lead's rulings): the haven's
ground with its paths, deck, bank, edge, rocky underside and stone wall; the small islet off the edge; and four
far islands. Everything is made by script from the numbers in `tools/art/m1/world/layout.py`, the Poly Haven
CC0 texture sets already on disk, a rock texture made by script, and the Tripo islands already in the repo.
Nothing was downloaded and no generator was called.

**Frame.** Metres, glTF axes (+Y up). The origin is anchor.roost, the front middle of the roost at deck height.
The roost faces +Z, and +X is on the right of someone standing in front of the roost and facing it (kit
`layout.frame`). A node's facing is its +Z.

## Files

| File | What it is |
|---|---|
| `haven-ground.glb` (16.1 MB) | One root node, `haven-ground`, at the origin. Meshes: `haven-ground.surface` (the ground, the paths, the plaza and the pads, with the grass amounts in COLOR_0), `haven-ground.deck` (the roost's wooden deck), `haven-ground.underside` (the soil lip and the rock under the island), `wall` (the stone wall and its two rock buttresses), and the two closed collision meshes `haven-ground.collision` and `wall.collision`. Also 27 anchor nodes and 8 placement nodes (empty nodes, each with a `what` note in its extras; nine of them come from the props' own markers, see below), and in the root's extras `m1_world` (notes) and `m1_edge_points` (112 points, one every metre along the walkable rim). |
| `islet.glb` (8.5 MB) | Root node `islet`, its origin the middle of the islet's top: put it at `place.islet`. Meshes `islet.top` (with its own grass in COLOR_0) and `islet.underside`. No collision: it is out of reach. |
| `far-islands.glb` (5.8 MB) | Root node `far-islands` at the origin, with `far.1` to `far.4`, each standing at its `anchor.far.N` with that anchor's rotation (each origin is the middle of that island's top). |
| `haven-ground.blend`, `islet.blend`, `far-islands.blend` | The Blender 5.2 scenes each .glb is exported from. Saved with `--factory-startup`, so no add-on or key is in them (the tripo-blender key check finds none). |
| `world.json` | Every anchor and placement node (position, rotation as a quaternion and as a yaw, its +Z), the pads, flat areas, paths, long grass, bank, edge, wall and islet, the grass rules, the edge points' summary, the far islands, the undersides, triangle counts per mesh, materials and textures, the known flaws, the files' sizes and sha256, and the results of every check. |
| `textures/` | Copies of the Poly Haven sets used (1K: base colour, OpenGL normal, ARM), the rock maps made by `make_textures.py`, and `far/` (the Tripo islands' maps, cut down). `SOURCE.txt` says where each came from. |
| `renders/` | The review renders (below). |

Scripts, in `tools/art/m1/world/`:

| Script | What it does |
|---|---|
| `layout.py` | Every number and shape: deck, plaza, pads, flat areas, paths, long grass, bank, outline, wall, islet, sun, wind, far islands, Gearling spots, edge points. Pure Python and numpy; the builder, the checks and the renders all read it, and every random-looking value comes from a fixed hash, so each run builds the same world. |
| `make_textures.py` | Copies the Poly Haven sets from `~/Code/nerdy-games/.helpers/bld-proto/proto/textures/`, makes the rock maps and writes `textures/SOURCE.txt`. |
| `build_world.py` | Builds the meshes, materials and nodes in Blender, saves the .blend files, exports the .glb files, cuts the far islands' textures and writes `world.json`. |
| `check_world.py` | 53 checks, reading only the .glb files (what the teams get), including the Khronos glTF validator. It writes the results into `world.json` and exits with 1 if any check fails. |
| `glbio.py`, `validate.mjs` | A small .glb reader for the checks, and the validator run (`aetherwild/node_modules/gltf-validator`). |
| `render_world.py` | The world's own review renders (the props as stand-ins). |
| `prop_nodes.py` | The nine nodes that come from the props: each is a place node of the ground composed with a marker of the prop's exported .glb, in float64. `build_world.py` writes them; `check_world.py` and `assemble.py` check them. |
| `assemble.py` | The whole piece put together in Blender, every prop at its node, with the perches, the Gearlings and the Skywright: its checks, its renders (`art/3d/m1/renders/`) and its report (`art/3d/m1/assembly.json`, `art/3d/m1/ASSEMBLY.md`). |

## How to remake it

From `aetherwild/`, in this order (about 15 seconds in all):

```
tools/art/m1/props/build_all.sh      # the props first: build_world.py reads their markers (prop_nodes.py)
/Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 -I tools/art/m1/world/make_textures.py
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/m1/world/build_world.py -- --part all
/Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 -I tools/art/m1/world/check_world.py
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/m1/world/render_world.py
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/m1/world/assemble.py
```

- `--part ground`, `islet` or `far` rebuilds one file; `world.json` keeps the other parts' entries. `--part all` starts `world.json` afresh, so run `check_world.py` after it.
- `render_world.py -- --shots top,grass,start,edge,underside,islet,far,farzoom,far4` renders only the shots named, and `--scale 0.5` renders at half size.
- They need: Blender 5.2 at `/Applications/Blender.app`, ffmpeg at `/opt/homebrew/bin/ffmpeg` (it cuts the far islands' textures), node at `~/.local/share/fnm/aliases/default/bin` with `npm ci` run once in `aetherwild/` (for the validator), and the Tripo islands in `art/3d/source/tripo/props/island-{a,b,c}/low/`. The renders also use the Skywright (`~/ai-runs/hands/fix-5/r6/final7/sky_final7.glb`), the kit's sky map (`kit/assets/env/day-sky.hdr`) and, when they are there, the props job's roost frame, chalk board and post.
- Blender runs only in the background, never in the app that may be open.

## The renders

All are rendered with EEVEE from the three .glb files (so they show what the teams get), lit by the kit's day-sky map, turned so its sun glow sits where anchor.sun is, and a sun lamp along anchor.sun. The Skywright stands in for scale. The bakery, the dock and the barrel are plain grey stand-ins here, and the cloud sea is a stand-in plane 150 m below the deck. The assembled piece, with every prop, is rendered by `assemble.py` into `art/3d/m1/renders/` (`art/3d/m1/ASSEMBLY.md`).

| Render | What it shows |
|---|---|
| `top.png` | The whole area from straight above (112 m across, a 10 m scale bar), every anchor and placement node labelled, with an arrow for its +Z. The four far anchors are 480 m to 2 km away, too far for this view: the legend names them and `far.png` shows them. |
| `grass-map.png` | The same view, coloured by the grass amounts: brown 0, green 0.5 (lawn), yellow 1 (long grass). |
| `start.png` | From the player's start toward the roost, with the Skywright on the path and the post on the left. |
| `edge.png` | The right-hand edge and the cliff under it, the Skywright at the top, and the islet beyond. |
| `underside.png` | The island's whole underside from out over the cloud sea. |
| `islet.png` | The islet from the bank, with the Skywright on the slope. |
| `far.png` | The far islands from the roost's deck. |
| `far-zoom.png` | far.1 and far.3 through a 70 mm lens from the roost. |
| `far-from-the-dock.png` | far.4 through a 100 mm lens from beside the dock. |

## Choices, and why

Where the spec and the rulings left a size or a look open, these are the picks.

**Layout** (every distance from anchor.roost):
- **Deck:** x -4 to 4, z -3 to 3, its top at y 0, as the brief says. It is weathered planks.
- **Plaza:** a cobbled apron round the deck (x -5.5 to 5.5, z -5 to 4.2), so the no-grass ring 3 m round the roost reads as a made place, and the four paths start from it.
- **Roost footprint:** x -2.1 to 2.1, z -1.2 to 0.3. This is the props job's roost-frame.glb, which spans x -1.89 to 1.98 and z -0.54 to 0, plus a margin. A check re-reads that file each run.
- **Start and post:** the start is (0, 0, 12), facing -Z. The post is at (-2, 0, 12) and is 0.3 m across. They stand on a flat disc 2.8 m in radius, centred between them at (-1, 0, 12).
- **Rafi and the chalk board:** Rafi is at (2.6, 0, 0.6), facing +Z. The board is at (3.6, 0, 0.2), turned 15 degrees toward the start, so its face reads from there (straight at the start would be 17 degrees). It stands on a flat 2 x 1.5 m.
- **Bakery:** the pad is exactly 14 x 16 m (x -33 to -17, z -7 to 7). `place.bakery` is the middle of its front edge, (-17, 0, 0), at yaw 90, so the yard (+Z) faces the roost. That puts the gate 17 m from the roost and the pad's middle 25 m away.
- **Dock:** a flat 4 x 4 m pad (x 21 to 25, z 11 to 15), its right side on the rim. `place.dock` is (24, 0, 13), the middle of the land end, 27.3 m to the front right, at yaw 90, so its +Z reaches out over the edge.
- **Long grass:** x -10 to 10, z -27.5 to -12.5 (20 x 15 m, with rounded corners), so its middle is 20 m behind the roost. The four Gearling spots are 3.5 to 5.7 m apart inside it. The lawn thickens into long grass over 1.2 m at the field's edge.
- **Paths:** 2 m wide, of cobbles, on smooth curves: start to roost, roost to the bakery's gate, roost to the dock and roost to the long grass.
- **Bank:** the ground falls 3 m toward +X between x 11 and 22, eased over 2 m at each end. That is 18.4 degrees in the middle (18.1 measured at anchor.bank). The bank starts at z -2 and is full by z -16, beside the long grass, running on to the back rim. Its foot lies flat at y -3 out to the rim.
- **Edge:** the island is a rounded rectangle (x -51.5 to 25, z -39.5 to 32.5), its rim pushed in and out a little by noise, open behind and to the right. The ground rounds down 10 cm over its last 1.2 m, so the edge reads as a worn lip. The edge walk runs from (23, 0, -1) to (23, -3, -20) along the right rim, 2 to 2.4 m in from it, and ends at the bank's foot.
- **Wall:** 0.6 m thick, its coping 2.7 m above the ground, so it stands at least 2.5 m (the mantle's 1.3 m plus the jump's 1.0 m plus 0.2 m, the lead's assembly brief) over the highest ground within 3 m of it (0.143 m), closing the left (x -38.3) and the front (z 20.3), joined at the corner. Its collision, `wall.collision`, stands 9.5 m high (`WALL_COLLISION_TOP` in `layout.py`), 6.8 m over the coping: the bakery's main roof and chimney can be walked on, and perhaps the dock's crane climbed (its tops are 0.27 to 0.30 m wide), and a running jump from them carried over a collision of the drawn wall's height into the hills past the walls, which have no collision. 9.5 m is the same rule over the highest of them, the chimney's 7.0 m top (S1-1, 2026-11-06). Each end runs 1 m past the rim over a rock buttress, so nothing can slip round it. Past the wall, the land rises 3.2 m over 10 m toward the town, which is out of this piece, so the wall holds back land rather than standing on the island's edge.
- **Ground:** a gentle undulation (0.22 m over about 16 m) everywhere except the flat places, so the island doesn't look machined.

**Collision.** `haven-ground.collision` is one closed shell. Its top is the visible ground and deck themselves (0 mm apart), with a skirt down to y -4.5 at the rim and a closed bottom. `wall.collision` is a closed shell along the wall, 1 cm outside the wall's body and piers, from y -0.6 to 9.5 m. The islet has none.

**Underside.** Each underside is built by `cliff_underside` and hangs from its top's own outer rim, so there is no gap and nothing sticks out past the rim seen from above. From the top down it has:
- a soil lip 0.45 to 0.9 m deep;
- below it, rock tucked in 0.35 to 0.8 m;
- six strata, 2.6 to 5.2 m tall, each swelling out a little and stepping in under a shelf;
- vertical ribs and gullies, lobes that grow with depth, five hanging spurs, and a tip 94 m below the deck, 56 m above the cloud sea.

Each stratum takes one of two rock materials made from one texture, one of them darker and cooler. This shape was picked because the brief wants the rock to look good both from the edge, where the ledges and ribs read, and from the islet's side, where the whole tapering mass and its spurs read. The islet's underside is the same code at a small scale: 10.4 m deep, four strata and two spurs.

**Islet.** 8.1 m across, the middle of its top at (40, -11.5, -24), turned 20 degrees. It is 10.5 m out from the rim (14.8 m to its middle), 8.4 m below the nearest rim (the bank's foot) and 11.5 m below the deck. It sits beside the bank's foot, in full view from the bank. It has its own grass: lawn round its edge, long grass in its middle.

**Far islands.** There are four. far.1 to far.3 are the Tripo islands already in the repo (island-c, island-a and island-b), cut to about 3,500 triangles each and to textures of 1024 (base colour) and 512 (the rest). far.4 is a plainer rock island made by the underside code (3,894 triangles), so one island is low with its foot in the cloud sea.

| Node | Island | Distance | Height | Across |
|---|---|---|---|---|
| far.1 | island-c | 484 m | 25 m up | 46 m |
| far.2 | island-a | 949 m | 30 m down | 48 m |
| far.3 | island-b | 1,990 m | 120 m up | 56 m |
| far.4 | made by script | 817 m | 105 m down | 42 m |

They lie beyond the open edges: far.1 to far.3 over the back edge, seen past the roost (`far.png`), and far.4 off the right edge, seen from the dock (`far-from-the-dock.png`). Some are higher and some lower than the area, all 400 m to 3 km away, as the brief says. Hiding them partly in cloud is left to each build's clouds and cloud sea.

**Sun and wind:**
- anchor.sun is 50 degrees up. The kit's sky setup and its shared map use about 50; the brief says about 45.
- It shines from azimuth -45 (a turn about +Y from +Z toward -X): from the front left of someone standing in front of the roost and facing it, as the kit says ("lighting the roost's front from the front left") and as the shared sky map `kit/assets/env/day-sky.hdr` has it. This is the lead's ruling M15 (2026-11-06), which withdrew the brief's "and the bakery's yard". The bakery's yard wall and the trellis, which face +X, are in shade, lit by the sky.
- anchor.wind blows along (-0.8, 0, -0.6). It comes in off the cloud sea past the right edge, by the dock and the bank, crosses the island and the long grass, and goes out over the back edge.

**Grass.** COLOR_0 is linear grey with alpha 1: the amount is in all three channels, and the spec reads the red one. It is only on `haven-ground.surface` and `islet.top`; no other mesh has COLOR_0.
- 0: the paths, the plaza, the pads, the post's foot, the wall's foot and everything within 3 m of the roost's footprint;
- 0.5: lawn everywhere else;
- 1: long grass in the field and in the islet's middle.

**Materials.** All single-sided, each with a base colour map, an OpenGL normal map and one ORM map (occlusion, roughness, metal):

| Material | Texture | One tile covers | Used on |
|---|---|---|---|
| m1-ground | coast_sand_rocks_02 | 2.5 m | the ground |
| m1-path | cobblestone_floor_04 | 1.6 m | the paths, the plaza and the pads |
| m1-deck | weathered_brown_planks | 1.6 m | the deck (boards about 12 cm wide) |
| m1-stone-wall | rustic_stone_wall_02 | 2 m | the wall |
| m1-rock | rock maps made by `make_textures.py` | 6 m | the cliffs and the buttresses |
| m1-rock-b | the same rock maps, base colour factor (0.76, 0.77, 0.80) | 6 m | the darker strata |

- The rock is made by script because no photographed rock set was on disk. It has layered beds, blocks, cracks and water streaks; its beds run along the cliff, the same way as the strata.
- Each stratum gets its own texture offset, so the bands don't line up.
- far.1 to far.3 keep their Tripo materials (double-sided). far.4 has plain turf and rock colours.

**Edge points.** 112 points, one every metre along the walkable rim at its height. They are left out only where the harness's straight walk from 3 m inland to 2 m past the point would run into a solid (measured with a 0.3 m capsule against `wall.collision` and the placed props' collision; `assemble.py` runs the fall test from every point with all of them):
- the back rim's first 2.1 m, by the left wall's end and its end pier (x -38.6 to -36.5);
- the right rim from z 10.6 to 14.85, at the dock's land end with its kerbs and bollards;
- the right rim from z 18.8 to the front wall's outer face, by its end and pier.

That leaves 6.95 m of the 118.9 m of open rim between the walls' inner faces without points.

**From the props.** place.trellis, place.barrel and the anchors of the trellis's foot and top, the yard gate, Gearlings 04 and 05, the barrel and the chalk board are each the ground's place node composed with the prop's own marker (`prop_nodes.py`; the bakery's trellis.mount and spot nodes, the dock's spot.barrel and the chalk board's spot.chalk_board). `build_world.py` writes them and `check_world.py` checks them against the props' files, within 0.01 mm. So the props' .glb files must be built before the ground.

## Checks

`check_world.py` runs 53 checks on the .glb files. On the last build all 53 passed. They cover:
- every anchor and placement node, where it is and which way it faces, and the nine from the props against the props' files;
- the pads, the flat areas, the paths' widths and the bank's slope;
- whether the collision meshes are closed, and whether every walkable point lies within 2 mm of the visible ground;
- the harness's fall tests at the edge points;
- the wall's height and that it has no gaps;
- where the grass amounts are;
- the islet's size, gap and height;
- both undersides: no holes, and nothing past the rim;
- the far islands, the sun, the wind, triangle counts and materials;
- the Khronos validator, which finds 0 errors and 0 warnings in all three files.

The results, with their numbers, are under `checks` in `world.json`.

## Known flaws

These are also in `world.json` under `known_flaws`.

- **COLOR_0 is data, but glTF treats it as colour.** glTF says COLOR_0 multiplies the base colour, and three.js's GLTFLoader turns `vertexColors` on for any mesh that has it. Unless the build turns that off on `haven-ground.surface` and `islet.top`, the paths, the plaza and the bare ground render black, and the lawn at half brightness.
- **The Tripo far islands are cut down.** far.1 shows jagged shards close up through a long lens, island-a's waterfall is a stub, and their materials stay double-sided. far.4 has plain colours.
- **Textures repeat.** The ground (2.5 m), the cobbles (1.6 m) and the rock (6 m) repeat visibly over big areas, most of all on the underside seen from far off. No larger-scale layer breaks this up.
- **The rock maps are soft up close.** They are made by script at about 170 px per metre, and look a little soft and regular close up.
- **The strata are even.** They run as even bands all round the island, and the underside's lower half (below about 45 m) is smoother and plainer than its top.
- **The collision skirt stands outside the rock.** It drops straight down 4.5 m at the rim, while the visible rock tucks in 0.35 to 0.8 m under the soil lip, so anything sliding down the cliff can touch an invisible wall for its first few metres.
- **Some wall details have no collision.** The wall ends' rock buttresses have none.
- **`wall.collision` is mostly unseen.** It stands 9.5 m high over the drawn wall's 2.7 m, so a jump or a camera high over the coping meets a wall it can't see.
- **Edge points are missing in three places:** 6.95 m of the 118.9 m of open rim (1.5 m by the left wall's end, 4.25 m at the dock's land end, 1.2 m by the front wall's end), where the harness's straight walk out would hit a solid.
- **The ground looks dark without grass.** It reads dark and even where no grass is drawn; the renders show no grass blades.
- **The files are large.** The .glb files carry JPEG and PNG textures: 16, 8.5 and 5.8 MB. The KTX2 and meshopt copies are the kit's step, and `islet.glb` holds its own copies of the ground and rock maps.
- **The renders are simplified.** They have stand-ins, no haze and no clouds, so the far islands look sharper than a build with distance fog will show them.
