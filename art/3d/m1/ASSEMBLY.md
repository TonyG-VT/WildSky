# M1 roost piece: the assembly

The whole M1 piece put together and checked by `tools/art/m1/world/assemble.py` (made 2026-11-06): the ground with every prop at its placement node, the perches, the Gearlings and the Skywright for scale. The numbers below are copied from `assembly.json`, which the script writes with them.

## What the piece holds

| What | File | At (x, y, z) | Yaw | Drawn triangles | Collision nodes |
|---|---|---|---|---|---|
| haven-ground | `art/3d/m1/world/haven-ground.glb` | [0.0, 0.0, 0.0] | 0.0 | 55240 | 2 |
| islet | `art/3d/m1/world/islet.glb` | [40.0, -11.5, -24.0] | 20.0 | 3308 | 0 |
| far-islands | `art/3d/m1/world/far-islands.glb` | [0.0, 0.0, 0.0] | 0.0 | 14392 | 0 |
| roost-frame | `art/3d/m1/props/roost-frame/roost-frame.glb` | [0.0, 0.0, 0.0] | 0.0 | 15025 | 7 |
| chalk-board | `art/3d/m1/props/chalk-board/chalk-board.glb` | [3.6, 0.0, 0.2] | -15.0 | 7673 | 4 |
| bakery | `art/3d/m1/props/bakery/bakery.glb` | [-17.0, 0.0, 0.0] | 90.0 | 29713 | 89 |
| trellis | `art/3d/m1/props/trellis/trellis.glb` | [-20.79, 0.03, -2.6] | 90.0 | 2708 | 3 |
| barrel | `art/3d/m1/props/barrel/barrel.glb` | [26.2624, 1.0269, 13.0421] | -90.0 | 6244 | 13 |
| dock | `art/3d/m1/props/dock/dock.glb` | [24.0, 0.0, 13.0] | 90.0 | 18428 | 48 |
| collision-post | `art/3d/m1/props/collision-post/collision-post.glb` | [-2.0, 0.0, 12.0] | 0.0 | 252 | 1 |
| perch.01 | `art/3d/m1/props/perch/perch.glb` | [-1.28, 1.2, -0.2745] | 0.0 | 80 | 1 |
| perch.02 | `art/3d/m1/props/perch/perch.glb` | [-0.64, 1.2, -0.2745] | 0.0 | 80 | 1 |
| perch.03 | `art/3d/m1/props/perch/perch.glb` | [0.0, 1.2, -0.2745] | 0.0 | 80 | 1 |
| perch.04 | `art/3d/m1/props/perch/perch.glb` | [0.64, 1.2, -0.2745] | 0.0 | 80 | 1 |
| perch.05 | `art/3d/m1/props/perch/perch.glb` | [1.28, 1.2, -0.2745] | 0.0 | 80 | 1 |
| perch.06 | `art/3d/m1/props/perch/perch.glb` | [-1.28, 0.4, -0.2745] | 0.0 | 80 | 1 |
| perch.07 | `art/3d/m1/props/perch/perch.glb` | [-0.64, 0.4, -0.2745] | 0.0 | 80 | 1 |
| perch.08 | `art/3d/m1/props/perch/perch.glb` | [0.0, 0.4, -0.2745] | 0.0 | 80 | 1 |
| perch.09 | `art/3d/m1/props/perch/perch.glb` | [0.64, 0.4, -0.2745] | 0.0 | 80 | 1 |
| perch.10 | `art/3d/m1/props/perch/perch.glb` | [1.28, 0.4, -0.2745] | 0.0 | 80 | 1 |
| gearling.01 (perch, at roost-frame:perch-spot.01) | `art/3d/gearlings/cubby.glb` | [-1.28, 1.2, -0.2745] | 0.0 | 19380 | 1 |
| gearling.02 (perch, at roost-frame:perch-spot.02) | `art/3d/gearlings/yawn.glb` | [-0.64, 1.2, -0.2745] | 0.0 | 25212 | 1 |
| gearling.03 (perch, at roost-frame:perch-spot.03) | `art/3d/gearlings/champ.glb` | [0.0, 1.2, -0.2745] | 0.0 | 26784 | 1 |
| gearling.04 (rest, at anchor.gearling.04) | `art/3d/gearlings/boing.glb` | [-21.535, 3.6109, -1.75] | 90.0 | 13174 | 1 |
| gearling.05 (rest, at anchor.gearling.05) | `art/3d/gearlings/dandy.glb` | [-21.335, 3.6109, -3.4] | 90.0 | 11500 | 1 |
| gearling.06 (rest, at barrel:spot.inside) | `art/3d/gearlings/nugget.glb` | [26.2624, 1.5069, 13.0421] | -90.0 | 10330 | 1 |
| gearling.07 (rest, at anchor.gearling.07) | `art/3d/gearlings/zoom.glb` | [-2.5, -0.0283, -17.5] | 20.0 | 11458 | 1 |
| gearling.08 (rest, at anchor.gearling.08) | `art/3d/gearlings/wag.glb` | [1.5, 0.0327, -17.0] | -25.0 | 10677 | 1 |
| gearling.09 (rest, at anchor.gearling.09) | `art/3d/gearlings/hike.glb` | [2.0, 0.088, -21.0] | 10.0 | 8244 | 1 |
| gearling.10 (rest, at anchor.gearling.10) | `art/3d/gearlings/tock.glb` | [-1.5, 0.0953, -21.5] | -15.0 | 8035 | 1 |
| the Skywright, for scale | `/Users/tony.guillaro/ai-runs/hands/fix-5/r6/final7/sky_final7.glb` | moved for each render | | | |

## How to remake it

From `aetherwild/`, with `B=/Applications/Blender.app/Contents/MacOS/Blender` and `PY=/Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13`:

```
tools/art/m1/props/build_all.sh                                        # the props first (their README)
$PY -I tools/art/m1/world/make_textures.py                             # the world (art/3d/m1/world/README.md)
$B -b --factory-startup --python tools/art/m1/world/build_world.py -- --part all
$PY -I tools/art/m1/world/check_world.py
$B -b --factory-startup --python tools/art/m1/world/assemble.py        # this: checks, renders, report
```

`assemble.py -- --checks-only` runs the checks without building the Blender scene (its report then has no C2b and lists no renders); `-- --shots overview,dock` renders only the shots named and keeps the others in the report, and `--scale 0.5` renders at half size.

## The checks: 18 passed, 0 failed

| | Check | Result | Numbers |
|---|---|---|---|
| C1 | every anchor in the spec's layout.anchors (with anchor.far.2 and on, as placed) and every placement node in layout.placing is in haven-ground.glb once, with exactly its name, and no other file of the piece has a node of that name | pass | `{"anchors": 27, "far_islands": ["anchor.far.1", "anchor.far.2", "anchor.far.3", "anchor.far.4"], "placement_nodes": ["place.roost-frame", "place.chalk-board", "place.bakery", "place.trellis", "place.barrel", "place.dock", "place.collision-post", "place.islet"], "missing": [], "more_than_once": [], "other_place_nodes": [], "other_anchor_nodes": [], "in_other_files": []}` |
| C2 | the nine nodes that come from the props sit exactly where the props put them (place node x the prop's marker, in float64) | pass | `{"nodes": {"place.trellis": {"at": [-20.79, 0.03, -2.6], "yaw_deg": 90.0, "from": "place.bakery x bakery.glb trellis.mount", "off_mm": 0.0002}, "anchor.trellis_bottom": {"at": [-20.79, 0.03, -2.6], "yaw_deg": 90.0, "from": "place.bakery x bakery.glb spot.trellis_bottom", "off_mm": 0.0002}, "anchor.trellis_top": {"at": [-20.835, 3.61088, -2.6], "yaw_deg": 90.0, "from": "place.bakery x bakery.glb spot.trellis_top", "of ...` |
| C3 | every collision node in every file of the piece (ground, props, perch, Gearlings) is closed: every edge has its opposite, none repeated, the volume positive (it faces outward) | pass | `{"closed_collision_nodes_per_file": {"art/3d/m1/world/haven-ground.glb": 2, "art/3d/m1/world/islet.glb": 0, "art/3d/m1/world/far-islands.glb": 0, "art/3d/m1/props/roost-frame/roost-frame.glb": 7, "art/3d/m1/props/chalk-board/chalk-board.glb": 4, "art/3d/m1/props/bakery/bakery.glb": 89, "art/3d/m1/props/trellis/trellis.glb": 3, "art/3d/m1/props/barrel/barrel.glb": 13, "art/3d/m1/props/dock/dock.glb": 48, "art/3d/m1/pr ...` |
| C4 | nothing floats or sinks: every base point of every prop (its collision's vertices at its base level), each perch's underside where its beam is under it (a plate on a beam), and every Gearling's lowest points are within 2 cm of what they stand on | pass | `{"largest_gap_or_depth_m": 0.0068, "pieces": {"roost-frame": {"on": "the deck", "base_points": 8, "highest_gap_m": 0.0, "deepest_m": 0.0, "with_nothing_under": 0, "standing_on": {"haven-ground": 8}}, "chalk-board": {"on": "the deck and the plaza", "base_points": 4, "highest_gap_m": 0.0, "deepest_m": 0.0, "with_nothing_under": 0, "standing_on": {"haven-ground": 4}}, "bakery": {"on": "its pad", "base_points": 73, "high ...` |
| C5 | every pad is flat under its prop: over each prop's footprint (its base's extent, every 0.1 m) the ground's collision and its drawn surface vary by at most 2 cm | pass | `{"largest_range_m": 0.0, "props": {"roost-frame": {"footprint_m": [3.8, 0.53], "samples": 234, "on_ground": 234, "collision_height_range_m": 0.0, "surface_height_range_m": null, "height_m": 0.0}, "chalk-board": {"footprint_m": [0.35, 0.35], "samples": 16, "on_ground": 16, "collision_height_range_m": 0.0, "surface_height_range_m": null, "height_m": 0.0}, "bakery": {"footprint_m": [7.19, 15.41], "samples": 11160, "on_g ...` |
| C6 | the paths meet the yard's gate gap and the dock's land end: path cobbles across the whole 1.5 m gap just outside the gate, the gap clear, and the roost-dock path running onto the dock's paved pad in front of the stairs | pass | `{"gate": {"samples": 93, "materials": {"m1-path": 93}, "clear_width_m_at_0.3_0.6_0.9_m": [1.5, 1.5, 1.5]}, "dock": {"samples_before_the_stairs_foot": 39, "materials": {"m1-path": 39}, "stairs_width_m": 1.897, "path_end": [21.8, 13.0], "path_end_inside_the_pad_by_m": 0.8}}` |
| C7 | walkable slopes: the paths, the plaza, the roost's deck, the pads, the yard, the roof part, the bakery's floor and the dock's deck and treads are at most 30 degrees; the bank's slope is 15 to 20 degrees | pass | `{"at_most_30": {"paths": {"samples": 1600, "steepest_deg": 2.88}, "plaza": {"samples": 1522, "steepest_deg": 0.0}, "deck (under the roost)": {"samples": 713, "steepest_deg": 0.0}, "pads (bakery, dock)": {"samples": 3690, "steepest_deg": 0.0}, "yard": {"nodes": ["bakery.yard.collision"], "top_faces": 2, "steepest_deg": 0.0}, "roof part (the stone top)": {"nodes": ["bakery.roof_part.collision"], "top_faces": 2, "steepe ...` |
| C8 | the stone wall is too high to jump or mantle over: wall.collision's top at least 2.5 m (mantle 1.3 + jump 1.0 + 0.2) over the highest ground within 3 m of its inner faces, and no prop within 12 m of them from which a running jump and a mantle reach that top (with 0.2 m to spare) | pass | `{"wall_collision_top_y": 9.5, "drawn_wall_top_y": 2.7, "highest_ground_within_3_m_y": 0.143, "over_it_m": 9.357, "needs_m": 2.5, "props_that_reach_over_it": {}, "highest_reach_at_the_walls": {"prop": "bakery", "node": "bakery.ridge.01.collision", "top_y": 5.569, "to_the_wall_m": 5.11, "feet_at_the_wall_y": 4.97, "feet_plus_mantle_y": 6.27, "under_the_wall_top_by_m": 3.23}, "highest_standable_prop_top_within_12_m": {" ...` |
| C9 | the dock's low rails can be stepped over (at most the 0.3 m step-up; the spec leaves them off the solids for that) and the yard's low wall cannot (the spec lists it among the solids) | pass | `{"step_up_m": 0.3, "dock_rails_over_the_deck_m": {"dock.rail.1.collision": 0.25, "dock.rail.2.collision": 0.25, "dock.rail.3.collision": 0.25}, "yard_wall_and_gate": {"bakery.gate_pillar.left.collision": {"over_the_paving_m": 0.97, "over_the_ground_m": 1.0}, "bakery.gate_pillar.right.collision": {"over_the_paving_m": 0.97, "over_the_ground_m": 1.0}, "bakery.yard_wall.front-left.collision": {"over_the_paving_m": 0.77, ...` |
| C10 | the placed trellis matches the trellis spec within 1 mm: its 17 rungs, the two rails and their run past the roof, the brackets, the wall face behind it and the stone top with its coping (in place.trellis's frame, the bakery measured by ray casts on its drawn meshes and its collision) | pass | `{"largest_off_mm": {"rungs": 0.0, "rails": 0.0, "brackets": 0.0, "wall face (drawn)": 0.0, "roof top (drawn)": 0.0, "roof slab underside over the wall face (drawn)": 0.0, "coping's front face (drawn)": 0.0, "wall face (collision)": 0.0, "roof top (collision)": 0.0, "roof slab underside over the wall face (collision)": 0.0, "coping's front face (collision)": 0.0}, "measured": 182, "sizes": {"stone_top_open_depth_m": 2 ...` |
| C11 | the roof's walkable part is reached from the trellis's top as the spec's roof is: the top rung's top level with the stone top, the coping 0.045 m behind the rungs (C10), the rails standing 0.737 m above it with the spec's opening between them, and a clear landing behind the coping (no collision 1.6 m up, the stone top under it) | pass | `{"opening_between_the_rails_collision_m": 0.47, "spec_opening_m": 0.47, "rails_above_the_top_m": [0.737, 0.737], "landing_points": 40, "landing_blocked": [], "landing_on": ["bakery.roof_part.collision"], "roof_part_m": [2.415, 2.615], "roof_part_area_m2": 6.32, "spec_test_roof_m": [3.2, 2.4], "anchor.trellis_top_y": 3.61088, "spot.trellis_top_y": 3.61088}` |
| C12 | the two roof Gearling anchors sit on the stone top (within 1 mm of its collision), each Gearling's footprint at least 0.2 m from every edge, clear of the trellis's landing and with 2 m of headroom | pass | `{"gearlings": {"gearling.04": {"anchor": [-21.535, 3.6109, -1.75], "on": "bakery.roof_part.collision", "height_off_mm": 0.0, "footprint_m": [0.14, 0.138], "margins_to_the_edges_m": {"left": 0.45, "right": 2.025, "front (the coping)": 0.625, "back (the gable)": 1.652}, "headroom_2_m_clear": true, "to_the_trellis_axis_m": 0.775, "clear_of_the_landing": true}, "gearling.05": {"anchor": [-21.335, 3.6109, -3.4], "on": "ba ...` |
| C13 | the islet is out of reach: 6 to 12 m lower than the edge and 10 to 15 m out from it, farther than a running jump carries, and with no collision | pass | `{"across_m": 8.31, "gap_from_the_rim_m": 10.54, "middle_from_the_rim_m": 14.81, "lower_than_the_rim_m": 8.37, "jump_reach_m": 9.17, "jump": "5.0 m/s, 1.0 m high, gravity 9.81 m/s2, falling 8.37 m", "gravity_at_which_it_would_reach_m_s2": 7.43, "islet_collision_nodes": 0}` |
| C14 | the edge points run every metre along the whole walkable edge, apart from the three stretches where the harness's straight walk out would hit a solid; the harness's fall test passes from every point with every prop's collision in place (3 m inland is walkable ground, the walk 2 m out past the edge is clear for a 0.3 m capsule, nothing within 3 m below) | pass | `{"points": 112, "same_as_layout": true, "spacing_m": [1.0, 1.0], "gaps_along_the_rim_m": [[109.5, 114.5]], "rim_m": 120.14, "left_out": {"by the left wall's end": [0.0, 2.1], "at the dock's land end (z)": [10.6, 14.85], "by the front wall's end (z)": [18.8, 20.6]}, "fall_tests": 112, "failing": [], "setup_walk_in_from_anchor.grass_far_blocked": [], "note": "the walk in is the setup's straight line from anchor.grass_f ...` |
| C15 | the ten perch spots sit at the spec's layout (roost.perches.layout: columns x -1.28 to 1.28, rows 1.2 and 0.4 m) within 1 cm, in fill order, each facing +Z, in anchor.roost's frame (the ground's origin) | pass | `{"largest_off_cm": 0.0, "largest_yaw_deg": 0.0, "anchor.roost_is_the_origin": true, "z_m": -0.2745, "spots": {"perch-spot.01": {"at": [-1.28, 1.2, -0.2745], "spec_x_y": [-1.28, 1.2], "off_cm": [0.0, 0.0], "yaw_deg": 0.0}, "perch-spot.02": {"at": [-0.64, 1.2, -0.2745], "spec_x_y": [-0.64, 1.2], "off_cm": [0.0, 0.0], "yaw_deg": 0.0}, "perch-spot.03": {"at": [0.0, 1.2, -0.2745], "spec_x_y": [0.0, 1.2], "off_cm": [0.0, 0 ...` |
| C16 | the barrel holds every Gearling, the largest included, inside its cavity (clear of its staves, drawn and collision, at every height, and below the rim) | pass | `{"cavity_floor_y": 1.5069, "depth_m": 0.47, "inner_radius_m": {"collision": {"floor": 0.348, "min": 0.2821, "rim": 0.2821}, "drawn": {"floor": 0.355, "min": 0.2797, "rim": 0.2846}}, "largest_by_box_volume": "gearling.01", "gearlings": {"gearling.04": {"height_m": 0.398, "widest_from_its_axis_m": 0.08, "clear_of_the_staves_m": {"collision": 0.228, "drawn": 0.229}, "below_the_rim_m": 0.072, "fits": true}, "gearling.03" ...` |
| C2b | in Blender, after importing the .glb files, every prop's root sits on its place node's empty and every prop marker on its anchor's empty | pass | `{"props_root_vs_place_node_largest": 1.19e-07, "prop_markers_vs_their_anchors_largest_m": 1.97e-06}` |
| C17 | the bakery's door and room take the Skywright with room for the camera (the bakery report's rig: a 0.56 m capsule, the camera 3 m behind and 2 m above the feet): the door's clear width and height, the room's size and clear height, the clear run toward the oven, and the boom line clear at the door and down the room (door open) | pass | `{"skywright": {"pose": "idle (frame 10 of its idle clip), facing +Z", "height_m": 1.254, "width_m": 0.471, "depth_m": 0.312}, "door_clear_width_m_by_height_over_the_floor": {"at the hinge line, the leaf open": {"collision": {"0.1": 1.31, "0.5": 1.31, "1.0": 1.31, "1.25": 1.31, "1.5": 1.31, "1.8": 1.31, "2.0": 1.31, "2.1": 1.31}, "drawn": {"0.1": 1.31, "0.5": 1.31, "1.0": 1.31, "1.25": 1.31, "1.5": 1.31, "1.8": 1.38,  ...` |

Every number is in `assembly.json`, under `checks.results`.

## The renders

- `renders/overview.png`: the whole piece from above the front right: the roost and its deck, the paths, the bakery, the dock, the long grass, the bank, the wall, the islet.
- `renders/start.png`: the view from the start, as the game's camera sees it (3 m behind and 2 m above the Skywright, 22 mm): the roost, the chalk board, the collision post.
- `renders/roost.png`: the roost close up: the ten perches at their spots, Cubby, Yawn and Champ perched, the chalk board, the Skywright in front of it.
- `renders/bakery-yard.png`: the bakery's yard from the path: the gate gap, the low wall, the trellis on the wing, the door.
- `renders/roof-part.png`: the roof's walkable part: the stone top with Boing and Dandy, the rails, the coping, the Skywright stepped off the trellis.
- `renders/bakery-inside.png`: inside the bakery with the door open, from the camera's place 3 m behind and 2 m above the Skywright.
- `renders/dock.png`: the dock with the barrel (Nugget inside), the stairs from the pad, the low rails and the crane.
- `renders/long-grass.png`: the long grass with the four runaways (gearling.07 to .10) and the Skywright at its near side.
- `renders/bank-edge.png`: the bank from the side, falling toward the right edge (+X), with the Skywright at anchor.bank in the middle of its slope, its flat foot and the open rim beyond.
- `renders/islet.png`: the islet from the edge at the bank's foot, with the Skywright on the rim.
- `renders/far.png`: out to the far islands from behind the roost.

![overview](renders/overview.png)

## Choices

- The nine nodes the props bring (place.trellis, place.barrel and seven anchors) are composed in float64 from the ground's place node and the prop's own marker in its exported .glb (prop_nodes.py) and written by build_world.py, so a rebuild of either side keeps them exact.
- Every prop stands at its place node with the node's position and rotation, as the spec's layout.placing says: the trellis at place.trellis, the barrel at place.barrel, the perches at the roost frame's perch spots.
- The ten perches are the props job's shared perch.glb, the real perch mesh, used as the brief's placeholder perches.
- Gearlings 01 to 03 (Cubby, Yawn, Champ: the anchors list has no spot for them) sit on perches 01 to 03 in their perch pose (the last frame of their perch clip); 04 and 05 stand at their roof anchors, 06 in the barrel at its spot.inside, 07 to 10 at their long-grass anchors, in their rest pose.
- The Skywright is ~/ai-runs/hands/fix-5/r6/final7/sky_final7.glb (ruling M12), in its idle pose, moved for each render.
- The bakery's door is open (+88 degrees, as its extras say) in the renders and in the door and room check; every other check uses the file as exported (closed).
- Renders use render_world.py's light: the kit's day sky turned to the sun, the sun lamp along anchor.sun, Khronos PBR Neutral, EEVEE; the cloud sea is the same stand-in plane 150 m down. Only the inside shot adds one warm point light in the room (the bakery report's renders did the same), since EEVEE's glowing lamps light little.
- Jump arcs use 9.81 m/s2 gravity, since the spec sets the jump's height (at most 1.0 m) and the run's speed (at most 5.0 m/s) but not gravity; C13 also gives the gravity at which a jump would reach the islet.
- No assembly .blend is saved (the brief names no such output): assemble.py rebuilds the scene from the .glb files.
- wall.collision stands 9.5 m high over the drawn wall's 2.7 m (layout.WALL_COLLISION_TOP; S1-1). The bakery's main roof can be walked on from the stone top (23.5 degree tile courses with 4.6 cm steps, 30 degree slabs, a flat ridge), and perhaps the dock's crane climbed (its tops are 0.27 to 0.30 m wide); a running jump from them carried over the old 2.71 m top into the hills past the walls, which have no collision. 9.5 m is the chimney's 7.0 m top plus the jump's 1.0 m, the mantle's 1.3 m and 0.2 m, so no jump reaches over it at any run speed or gravity. The bakery and the spec are unchanged.

## Known flaws

- Rafi (S1-2, for the lead's ruling): the chalk board's rafi_chalk_anchor stands his origin at [3.608, 0.0, 0.587], facing the board (yaw 165.0), 1.01 m from anchor.rafi [2.6, 0.0, 0.6], where the spec has him stand for the whole piece (BOC-38, ruling M3). His chalk clips reach the board only from that spot, and standing there he would hide the tally from the station camera (G1). Played whole, his clips can't keep up with marks due within 1 s of landings 1.5 s apart: chalk_mark lasts 4.0 s, its chalk touching the board at 1.4333 s and lifting at 1.9 s. anchor.rafi is not moved here: where Rafi stands to chalk, and how the clips are cut, is the lead's ruling.
- The yard's low wall (0.77 m over its paving, 0.8 m over the ground) is inside the 0.5 to 1.3 m auto-mantle range, so a player can climb onto it as well as walk in through the gate (the props report lists it; the spec doesn't forbid it).
- The trellis wing's face is 2.5 m wide where the test scene's wall is 3.2 m, and the stone top 2.615 m; its open depth is 2.415 m (2.4 m in the test scene), the slab running 0.1 m on under the gable (the props report). Everything the climb touches (rungs, rails, brackets, the wall face, the stone top, the slab and its coping) matches the trellis spec within 1 mm (C10).
- The door's arch is 1.259 m wide at the camera's height (2.0 m over the floor), where the bakery report gives 1.39 m: the boom line still clears it from every spot checked (C17). With the leaf open the clear width at the hinge line is 1.31 m (1.40 m between the frames).
- The islet is out of a running jump's reach (9.17 m against a 10.54 m gap at 9.81 m/s2) only while a build's gravity is at least 7.43 m/s2; it has no collision, so no build can stand on it either way.
- Edge points: 6.95 m of the 118.9 m of open rim carry none (1.5 m by the left wall's end, 4.25 m at the dock's land end, 1.2 m by the front wall's end), where the harness's straight walk out would hit a solid; all 112 fall tests pass with every prop in place (C14).
- The renders show no grass blades (the grass amounts are data for the builds), so the long grass reads as bare ground; the cloud sea is the world job's flat stand-in plane with no haze, so the edge and the far islands look starker than a build with fog will show them; inside the bakery the sacks read as white jugs and outside the flower boxes as green blobs (the props report).
- bakery.glb's materials glow_beads and lamp_glow use KHR_materials_emissive_strength (10 and 2.5), an optional extension (the only glTF extension in the piece's files): an importer that drops it draws them 10 and 2.5 times dimmer. After import, check their emissive strength and set it to 10 and 2.5 if the importer dropped it (S1-3: a note for every build, for the lead's M16 and the briefs).
- The props' and the world's own known flaws stand as their reports list them (art/3d/m1/props/README.md, art/3d/m1/world/README.md), among them the dock's Tripo shards and the braces with no collision, the bakery's boxed arch collision, the collision skirt at the rim and wall.collision's unseen 6.8 m over the drawn wall.
