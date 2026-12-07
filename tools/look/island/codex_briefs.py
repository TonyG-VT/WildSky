#!/usr/bin/env python3
"""Write Codex prompts for the builder drawings of Highwind Haven's places and things (the island-refs job).

  python3 tools/look/island/codex_briefs.py WORK_DIR JOB [JOB ...]

Each JOB gets WORK_DIR/codex-JOB/prompt.md, and its reference pictures (named in REFS below) are copied into
WORK_DIR/codex-JOB/ref/ from WORK_DIR/refs/ or WORK_DIR/picked/. Start each with start-codex.zsh WS ref/*.
The prompts follow the windmill job's tested form (look5-windmill/work/codex-mill/prompt.md): the references named,
the piece in words, the look, rules for every picture, the list in order, the checks, what to hand back.
"""
import os
import shutil
import sys

HEAD = """You are a helper started by the lead Claude; nobody can answer questions.

## The job

{job}

Work only in this folder: `{ws}/` (call it WS). Write only inside `WS/out/` and `WS/NOTES.md`. Nobody can answer questions: decide, write down why in NOTES.md, and carry on. No network except your own image tool. Never read any account folder (`~/.claude*`, `~/.codex*` apart from copying your own new pictures out of your image folder).

## The reference pictures (in `WS/ref/`, also attached)

{refs}

## {piece_title}, in words (the same in every view)

{words}

## The look

The polished 3D animated-feature look of the approved pictures: storybook shapes, physically believable soft light, tangible hand-made materials that are matte or satin and a little worn (weathered oak, honey-and-grey fieldstone, rust-red clay tiles, whitewash, aged satin brass, iron, rope, patched canvas), big calm shapes, restrained surface detail. Not allowed anywhere: busy noise detail, plastic or glossy toy sheen, any writing, letters or numbers (signs carry pictures only), logos, watermark, border or frame.

## Rules for every picture

{rules}
- The flat views are drawn with no perspective at all, like an architect's drawing but fully painted: the far side lies exactly behind the near side.
- The whole subject inside the picture with a clear margin all round. The largest size your tool offers, in the shape that suits the view.
- No text, labels, arrows, scale bars or grid lines.{scale_rule}

## What to make, in this order

{first}

{items}

## Check every picture before you keep it

Look closely at each picture, enlarged where needed, and redo it if it fails (up to three tries each):
{checks}
- No writing or numbers anywhere. The background is the flat grey right up to the outline.
If a redo fixes one fault and breaks another, keep the better one and say so. If a picture is right except for one part, fix that part with an edit of your best picture rather than starting again.

## What to hand back

- The PNG files above in `WS/out/`, as large as your tool makes them. Keep every earlier try as well, named `..._try2.png` and so on.
- `WS/NOTES.md`: for each file the exact prompt you used and which pictures you attached, its size, the counts you checked, the measurements, and every fault you can still see, honestly (a fault you report is fine, a hidden one is not). End your notes with a part called "Know-how": what worked, what to watch out for, and the checks that prove it.

Use no tools except your image tool, looking at images, and shell or Python commands that inspect, measure or arrange images inside WS (ffmpeg and macOS `sips` are installed; Python has no PIL). Reply with a short summary and the list of files you made.

Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 (the Blender bridge) or to any local server you did not start yourself.
"""

GREY = ("- {subject} alone, nobody there, on a perfectly uniform light-grey background, RGB 220, 220, 220 (#DCDCDC), "
        "right up to the outline: no gradient, vignette, sky, grass beyond its own base, halo or cast shadow on the "
        "background. Soft even light from the upper front.")
CHILD = ("\n- Where a picture says \"with the child for size\", stand a small plain figure of a child 1.25 m tall "
         "(simple clothes, seen from the same side as the view, no face detail needed) on the ground beside the "
         "subject, at the same scale, clear of it.")

J = {}

# ------------------------------------------------------------------------------------------------- the island
J["island"] = dict(
    job="Paint the builder drawings of a whole floating island for Aetherwild, a 3D adventure game for first graders: Highwind Haven, the island where the game begins. The people who model its ground, its cliffs and its rocky underside will build it from these pictures, and the game's owner will pass or fail them, so the views must agree with each other part by part, and they must be the island in the chosen picture.",
    refs=[("haven-draft-1.jpg", "a first concept draft of Highwind Haven: keep how full of life its town is (many red roofs, gardens, orchards, walls, washing, smoke, carts), its look and its finish; its layout is only roughly right and its underside is hidden by cloud."),
          ("haven-draft-2.jpg", "a second concept draft, seen more from the side: keep how its cliffs and rocky underside look (layered rock, ivy, roots, waterfalls); its layout is only roughly right."),
          ("town-map.png", "the town map, to scale (north is up; the scale bar shows 10 and 20 m): every place on top sits where the map puts it. The labels are for you; draw no words."),
          ("island-water-design.jpg", "the approved windmill and its water: the spring and wheel on the windmill's hill, a stone channel across the island's north side, and one long waterfall over the north rim into the clouds."),
          ("a1-haven-island.png", "Highwind Haven in the approved opening shot, for the look of its rock, roots, ivy and the windmill.")],
    piece_title="Highwind Haven",
    words="""- The island's top is about 150 m across, a rounded shape as on the map, gently rolling green grass with the windmill's hill rising at the north-west corner (the hill about 12 m higher than the town).
- Where things are (map north up): the wooden sky-dock sticks out over the east edge, with the ferry's mooring; west of it the way in (a small grassy rise) and Rafi's roost; north of the roost the long grass and the bank on the east rim; west of the roost Plum's bakery in its walled corner; south-west of that the cobbled square with Bea's market (striped awnings), Orin's clock tower on its west side and Lio's map room south of it; houses scattered over the west and south; low stone walls and gates between the parts; paths joining everything; trees and orchards round the edges. Off the west edge, the end of a folded bridge (a later part of the game: only its stone footing on the rim). A small grassy islet floats off the east side, out of reach.
- The water: the spring on the windmill's hill, the big water wheel, a stone channel along the north side, and the long waterfall over the north rim, falling far down into the clouds.
- The edges: cliffs of grey and honey-coloured rock 4 to 10 m tall below the grass, with grass and flowers spilling over the rim, ivy and roots hanging down.
- The underside: a great mass of layered grey-and-honey rock tapering to a rough point about 110 m below the top, with ledges, a few small caves, long tree roots and ivy hanging from it, moss, and thin trickles of water running down it; it is not perfectly symmetrical: its deepest point is a little east of the middle.
- The whole town on top is busy and lived in: many houses with rust-red roofs (at least twenty), gardens, orchards, washing lines, smoke from chimneys (not from the bakery's), lanterns, carts.""",
    rules=GREY.format(subject="The island (except picture 0, the concept picture, which has its sky)"),
    scale_rule="",
    first="Make picture 1 first, check it against the map and the drafts, and attach it together with `town-map.png` when you make every later picture, so that all of them are the same island.",
    items="""0. `out/hero.png`: the finished concept picture, NOT on grey: Highwind Haven seen whole from the sky-ferry as it comes in at dawn from the east, from a little above the island's top and some way off, the island filling about two thirds of the picture's height, with sky all round it: the town on top laid out as on the map (the dock on the near edge, the windmill's hill at the back right, its long waterfall over the right-hand rim), and the whole rocky underside hanging below it down to its point, with roots, ivy, moss and trickles. Around it the archipelago: many islands near and far of different kinds, fading into blue haze, with fine glowing golden threads of light strung between them (some taut with tiny beads of light gliding along, some slack and sagging, one or two tangled), and a sea of soft clouds far below. Warm low dawn light from behind the viewer. No people. A wide 16:9 picture. Make this one after picture 1, with picture 1 attached.
1. `out/birds_eye.png`: the whole island from high above its south-east, looking down at about 45 degrees, so everything on top reads where the map puts it, and the cliffs and the start of the underside show along the south and east edges. A wide picture.
2. `out/from_east.png`: flat from the east (the dock side): the dock in the middle of the near edge, sticking out toward us; the whole underside below, down to its point.
3. `out/from_north.png`: flat from the north: the windmill's hill at the right, the channel along the rim and the long waterfall pouring over the rim and down past the underside into the clouds below (draw the clouds only at the very bottom, as a soft band).
4. `out/from_west.png`: flat from the west: the bridge's stone footing on the rim, the clock tower and houses above the cliff.
5. `out/from_south.png`: flat from the south: houses, the map room, orchards above the cliff.
6. `out/from_below.png`: from straight below, looking up: the underside's rock mass, its point, its ledges, roots, ivy and trickles; the outline of the island's top edge around it.
7. `out/underside_close.png`: a close view of part of the underside just below the rim, three-quarters from the side: the layered rock, a small cave, roots and ivy hanging, moss, a thin trickle of water, the grass and flowers over the rim above.""",
    checks="""- Put it beside `town-map.png` and picture 1: the same outline, hill, dock, waterfall and places.
- In the four flat side views, measure: the top is the same width as seen from east and west, and from north and south, and the underside's point is at the same depth, within a few pixels after scaling one to the other.
- The dock is on the east edge, the hill at the north-west, the waterfall over the north rim, in every view.""")

# ------------------------------------------------------------------------------------------- the dock and the way in
J["dock"] = dict(
    job="Paint the builder drawings of one place for Aetherwild, a 3D adventure game for first graders: Highwind Haven's sky-dock and the way into town from it (a plank gap, crates and a grassy bank). A 3D modeller will build them from these pictures and the game's owner will pass or fail them, so the views must agree with each other part by part, and they must be the dock in the reference pictures.",
    refs=[("dock-concept.jpg", "the chosen concept picture of the dock and the way in: the plank gap, the crates and the grassy bank as they look in the game."),
          ("dock-first-design.png", "the dock's first design picture: draw exactly this dock: its planks, timber posts and braces, stone piers, steps, brass-capped mooring posts with rope, the lamp post with its brass lantern, and the hand-cranked crane with its gear wheel, rope and brass hook."),
          ("barrel-first-design.png", "the oak barrel that stands on the dock near its land end."),
          ("ferry-whole.png", "the approved sky-ferry, which moors alongside the dock (for size: it is about 14 m long)."),
          ("roost-bakery-hill.png", "the approved look of the town (stone, grass, cobbles).")],
    piece_title="The dock and the way in",
    words="""- The dock: a pier of weathered oak planks about 2.8 m wide and 6.8 m long, its deck about 1 m above the ground at the land end, reaching out over the island's edge on timber posts, diagonal braces and big stone piers that go down the cliff. At the land end, a short stair of four steps down to the ground. Low kerbs along both sides and the far end. Brass-capped mooring posts with rope wraps at the corners, a lamp post with a brass lantern on a curled bracket, and the small hand-cranked cargo crane near the far end, its boom reaching out over the drop. Cargo on it: a crate, two sacks and a coil of rope; the oak barrel stands alone about 1.4 m in from the land end.
- The plank gap: as in the concept picture, from the dock's land end a short boardwalk of oak planks (about 2 m wide, 4 m long, with a low rail on one side) crosses a narrow notch in the island's rim, with the sky showing far below through the notch; in its middle two planks are torn away by the wind, leaving a gap about 0.8 m wide, with one broken plank hanging down by a nail.
- The crates: past the boardwalk, big sturdy cargo crates of oak boards with iron corners stacked like three giant steps against the steep side of a grassy rise: each step about 0.6 m higher than the one before, so the top crate's lid is level with the top of the rise, about 1.8 m above the ground.
- The grassy bank: the rise's far side, a smooth steep slope of short grass (about 30 degrees) running about 6 m down to a dirt path toward town.""",
    rules=GREY.format(subject="Each subject") + CHILD,
    scale_rule="",
    first="Make picture 1 first, check it, and attach it together with `dock-first-design.png` and `dock-concept.jpg` when you make every later picture, so that all of them are the same place.",
    items="""1. `out/dock_side.png`: the dock flat from its left-hand side (seen from beside it, the land end at the left): the stair, the deck on its posts, braces and stone piers, the posts, lamp, crane, cargo and barrel; the piers going down the cliff face; with the child for size on the ground by the stair.
2. `out/dock_end.png`: the dock flat from its sea end, looking back toward the land: the crane, the lamp, the mooring posts, the deck's width.
3. `out/dock_top.png`: the dock from straight above: the planks, kerbs, posts, lamp, crane, cargo, the barrel's place and the stair.
4. `out/crane.png`: the crane alone, flat from the side, close: its post, boom, gear wheel and crank, rope, pulley and brass hook.
5. `out/way_in_side.png`: the whole way in, flat from the side, at one scale: the dock's land end at the left, then the boardwalk over the notch with its gap, then the stacked crates up the rise, then the grassy bank sloping down to the path at the right; with the child for size on the boardwalk.
6. `out/plank_gap.png`: the boardwalk close, three-quarters from above: its posts on both sides of the notch, the torn-away planks, the gap, the broken plank hanging into the notch.
7. `out/crates.png`: the crate steps close, three-quarters from the front: the three steps of crates against the rise, their boards, iron corners and rope handles.
8. `out/way_in_top.png`: the whole way in from straight above, at one scale: the dock's land end, the boardwalk over the notch and its gap, the crates, the top of the rise and the bank down to the path.
9. `out/hero.png`: the dock and the way in together, from above and to one side, three-quarters, in the same finish as your other pictures.""",
    checks="""- Put it beside `dock-first-design.png`: the same planks, posts, piers, lamp and crane.
- Count: one crane, one lamp post, four mooring posts, one barrel, one stair of four steps, one gap, three crate steps.
- In the flat views, the deck is the same width and the same height above the ground.""")

# ------------------------------------------------------------------------------------------------- the bakery
J["bakery"] = dict(
    job="Paint the builder drawings of one building for Aetherwild, a 3D adventure game for first graders: Plum's bakery in Highwind Haven, from outside, with its yard and its brass-rung trellis. A 3D modeller will build it from these pictures and the game's owner will pass or fail them, so the views must agree with each other part by part, and they must be the bakery in the chosen picture.",
    refs=[("bakery-concept.jpg", "the chosen concept picture of the bakery from outside: draw exactly this bakery, its wing, trellis and yard."),
          ("bakery-first-design.png", "the bakery's first design picture: its stone, beams, roof, awning, window, door, sign, lantern and flower boxes."),
          ("roost-bakery-hill.png", "the bakery as approved in the game's roost picture, with the trellis at its side."),
          ("trellis-first-design.png", "the trellis: two wooden rails with brass rungs and flowering vines.")],
    piece_title="The bakery",
    words="""- A cosy one-storey bakery about 8.7 m wide and 6 m deep: honey-coloured fieldstone walls with dark oak beams and corner posts, a steep roof of rust-red clay tiles, a brick chimney on the left (cold: no smoke), a red-and-cream striped canvas awning over a big shop window of loaves and bread baskets, a rounded oak door (about 1.4 m wide and 2.4 m tall inside its frame) with iron strap hinges, a brass wall lantern, a round wooden hanging sign carved with a loaf on an iron bracket, flower boxes with pink and white flowers under the windows, potted herbs by the door.
- On its right-hand side, a lower wing of the same stone with a flat roof of big stone slabs and a low stone edge round it, about 3.6 m up; the flat roof is about 2.6 m by 2.4 m, big enough for two knee-high creatures to sit on.
- The brass-rung trellis stands against the wing's front wall from the ground to the flat roof and about 0.7 m past it: two wooden rails 0.5 m apart, with seventeen brass rungs about 21 cm apart, wound with flowering vines; it is about 4.3 m tall.
- The yard in front: paved with worn stone, closed by a knee-high dry-stone wall (about 0.8 m) with a gap about 1.5 m wide for a gate; in it a bench with a bread basket, flour sacks, a handcart with bread trays, a barrel, pots of lavender and daisies, a broom, a water butt under the gutter.""",
    rules=GREY.format(subject="The bakery with its yard") + CHILD,
    scale_rule="",
    first="Make picture 1 first, check it, and attach it together with `bakery-concept.jpg` and `bakery-first-design.png` when you make every later picture, so that all of them are the same bakery.",
    items="""1. `out/front.png`: flat from straight in front: the shop window, awning, door, sign, the wing and its trellis at the right, the yard wall and its gap in front; with the child for size by the gate gap.
2. `out/right_side.png`: flat from the right-hand side: the wing's side, the edge of the flat roof, the trellis seen edge-on, the main roof beyond.
3. `out/back.png`: flat from straight behind: the back wall, its small window, the roof, the chimney, the wing's back.
4. `out/left_side.png`: flat from the left-hand side: the chimney side, the gable, the yard wall.
5. `out/top.png`: from straight above: the tiled roof, the chimney, the wing's flat stone roof with its edge, the trellis's top, the yard with its wall and gap.
6. `out/trellis.png`: the trellis close, flat from the front, standing against the wing's wall up to the flat roof's edge: its rails, its seventeen rungs, its vines.
7. `out/roof_top.png`: the wing's flat stone roof close, three-quarters from above: its slabs, its low edge, the top of the trellis, the main roof's tiles rising behind.
8. `out/details.png`: a row of details at one scale: the hanging sign on its bracket, the brass lantern, the door, a flower box, the awning seen from the side.
9. `out/hero.png`: the whole bakery and yard from its front-right quarter, a little above, as in the concept, in the same finish as your other pictures.""",
    checks="""- Put it beside `bakery-concept.jpg` and `bakery-first-design.png`: the same walls, beams, roof, awning, window, door, sign, wing, trellis and yard.
- Count: one chimney (no smoke), one door, one trellis with seventeen rungs, one flat stone roof, one gap in the yard wall.
- In the flat views, the walls, the roof ridge, the wing's flat roof and the trellis's top are at the same heights, within a few pixels after scaling one to the other.""")


# ------------------------------------------------------------------------------------------------- the clock tower
J["clocktower"] = dict(
    job="Paint the builder drawings of one building for Aetherwild, a 3D adventure game for first graders: Orin's clock tower on Highwind Haven's square, with his workshop at its foot. A 3D modeller will build it from these pictures and the game's owner will pass or fail them, so the views must agree with each other part by part, and they must be the tower in the chosen picture.",
    refs=[("clocktower-concept.jpg", "the chosen concept picture of the clock tower: draw exactly this tower, its clock faces, bell loft, roof, weathervane, rungs and the workshop at its foot."),
          ("roost-bakery-hill.png", "the approved look of the town's buildings (stone, oak beams, red tiles)."),
          ("square-concept.jpg", "the square the tower stands on (it is at the left edge of this picture), for the look of the cobbles and the neighbours.")],
    piece_title="The clock tower",
    words="""- A square tower about 16 m tall to the tip of its roof and about 4.5 m wide, of honey-and-grey fieldstone with dark oak beams at each floor and corner and aged brass trim.
- Near the top, a big round clock face on each of the four sides, about 1.8 m across: cream, with brass hour marks (marks only, no numerals) and ornate brass hands. On every face one hand hangs crooked, as if the clock stuttered and stopped.
- Above the clocks, an open bell loft with an arch on each side, where five brass bells of different sizes hang in a row from an oak beam, with three empty hooks between them.
- On top, a steep pointed roof of rust-red tiles with a brass weathervane shaped like a gear wheel with an arrow.
- Up the front-right corner of the tower, from about 0.5 m above the ground to the bell loft's sill, a line of brass rungs set into the stone like a ladder, about 0.5 m wide, rungs about 0.3 m apart.
- At its foot, on the right, Orin's workshop: a lean-to of oak and stone with a red tile roof, a big many-paned window warmly lit, full of clocks and gear wheels, and a shut oak door. Beside it a small wooden handcart holding two spare brass bells, a crate of gear wheels, a long brass winding key leaning by the door, a bench, potted plants.
- The tower's own door, on its front, is a low arched oak door with iron hinges, shut.""",
    rules=GREY.format(subject="The tower with its workshop and its things") + CHILD,
    scale_rule="",
    first="Make picture 1 first, check it, and attach it together with `clocktower-concept.jpg` when you make every later picture, so that all of them are the same tower.",
    items="""1. `out/front.png`: flat from straight in front: the door, the clock face, the bell loft's front arch, the roof and weathervane, the rungs up the right corner, the workshop at the right; with the child for size at the door.
2. `out/right_side.png`: flat from the right-hand side: the workshop's window and door facing us, the rungs seen edge-on at the corner, the clock face on this side.
3. `out/back.png`: flat from straight behind.
4. `out/left_side.png`: flat from the left-hand side.
5. `out/top.png`: from straight above: the pointed roof and weathervane, the workshop's roof, the cart.
6. `out/clock_face.png`: one clock face close, flat from the front: its cream face, brass marks, ornate hands (one crooked), its stone and oak surround.
7. `out/bell_loft.png`: the bell loft close, flat from the front through its arch: the oak beam, the five bells of different sizes and the three empty hooks.
8. `out/workshop.png`: the workshop close, three-quarters from the front: its lit window full of clocks and gears, its shut door, the cart with the spare bells, the crate of gears, the winding key, the bench.
9. `out/hero.png`: the whole tower and workshop from its front-right quarter, looking up a little, as in the concept, in the same finish as your other pictures.""",
    checks="""- Put it beside `clocktower-concept.jpg`: the same tower, faces, loft, roof, rungs and workshop.
- Count: four clock faces (one per side), five bells and three empty hooks, one line of rungs on one corner, one weathervane, two doors (the tower's and the workshop's), both shut.
- In the four flat side views, the tower is the same height and width, and the clock faces, the loft and the roof at the same heights, within a few pixels after scaling one to the other.""")

# ------------------------------------------------------------------------------------------------- the map room
J["maproom"] = dict(
    job="Paint the builder drawings of one building for Aetherwild, a 3D adventure game for first graders: Lio's map room, the map-maker's house on Highwind Haven's square, from outside. A 3D modeller will build it from these pictures and the game's owner will pass or fail them, so the views must agree with each other part by part, and they must be the house in the chosen picture.",
    refs=[("maproom-concept.jpg", "the chosen concept picture of the map room: draw exactly this house, its round window, lookout, telescope, weathervane, balcony, door and the things round it. (Its round window will show a map of this world's floating islands, never the Earth.)"),
          ("roost-bakery-hill.png", "the approved look of the town's buildings."),
          ("islands-approved.jpg", "how this world's floating islands look, for the map seen through the window.")],
    piece_title="The map room",
    words="""- A two-storey house about 7 m wide, 6 m deep and 9 m tall to its ridge, of honey-and-grey fieldstone with dark oak beams, under a steep roof of rust-red tiles with a stone chimney.
- On its front gable, one big round window about 2.2 m across with oak spokes and many small panes, warmly lit inside, through which a big hand-drawn map of the floating islands pinned to the wall shows (little islands with houses and trees, dotted threads between them, no words).
- On the roof, a small round lookout of stone with a tiled cone roof, a brass telescope pointing at the sky, and a brass weathervane shaped like an eight-pointed star.
- A rounded oak door (shut) with a stone surround and iron hinges, a brass wall lantern beside it, a stone step.
- On the right, an upper balcony of oak with a rail, holding a barrel of rolled maps and a little table with a brass sextant.
- Round it: a barrel of rolled maps by the door, a bench with a folded map and a cup left on it, flower boxes and pots, stacked firewood, a wheelbarrow, a ladder against the wall, a lamp post, a washing line from an upper window.""",
    rules=GREY.format(subject="The house with its things") + CHILD,
    scale_rule="",
    first="Make picture 1 first, check it, and attach it together with `maproom-concept.jpg` when you make every later picture, so that all of them are the same house.",
    items="""1. `out/front.png`: flat from straight in front: the round window, the door, the lantern, the lookout on the roof, the balcony at the right; with the child for size at the door.
2. `out/right_side.png`: flat from the right-hand side: the balcony facing us.
3. `out/back.png`: flat from straight behind.
4. `out/left_side.png`: flat from the left-hand side: the chimney side.
5. `out/top.png`: from straight above: the roof, the chimney, the lookout and telescope, the balcony.
6. `out/round_window.png`: the round window close, flat from the front: its oak spokes, panes, glow, and the map of floating islands inside.
7. `out/lookout.png`: the lookout close, three-quarters: its stone, cone roof, brass telescope, weathervane.
8. `out/hero.png`: the whole house from its front-right quarter, a little above, as in the concept, in the same finish as your other pictures.""",
    checks="""- Put it beside `maproom-concept.jpg`: the same walls, beams, roof, round window, lookout, telescope, weathervane, balcony and door.
- The map in the window shows only floating islands, never the Earth's continents, and no words.
- In the four flat side views, the walls, ridge and lookout are at the same heights, within a few pixels after scaling one to the other.""")

# ------------------------------------------------------------------------------------------------- the houses
HOUSE_KINDS = """The four kinds, all of one town and style (honey-and-grey fieldstone, dark oak beams, whitewashed timber panels, rust-red clay tiles, brass and iron fittings), as in the concept picture of the lane:
- House A, the cottage: a low one-storey stone cottage about 7 m wide, 5 m deep, with a rounded oak door, small windows with flower boxes, a deep red tile roof coming down almost to head height, and a big stone chimney; a little front garden.
- House B, the timber house: a narrow two-storey house about 5 m wide, 6 m deep, 8.5 m to its ridge: stone ground floor, an oak-framed whitewashed upper floor that juts out over the street, shutters, a dormer in its steep roof, a chimney.
- House C, the round house: a small round stone house about 5 m across with a cone roof of red tiles, a rounded door, and a curved stone outside stair up to an upper door.
- House D, the balcony house: a wide two-storey house about 8 m wide, 6 m deep: a stone ground floor with an arched door and lit windows, a whitewashed timber upper floor with an oak balcony and a door onto it, a hanging shop sign (a picture only), a chimney."""
J["houses-ab"] = dict(
    job="Paint the builder drawings of two kinds of house for Aetherwild, a 3D adventure game for first graders: two of the four kinds of house Highwind Haven's town is built from. A 3D modeller will build them as a kit from these pictures and the game's owner will pass or fail them, so each house's views must agree with each other part by part, and the houses must be the ones in the chosen picture.",
    refs=[("houses-concept.jpg", "the chosen concept picture of a lane of houses: the four kinds of house are in it; draw them exactly like this."),
          ("roost-bakery-hill.png", "the approved look of the town's buildings."),
          ("bakery-first-design.png", "a building of the same town, for its finish.")],
    piece_title="The houses",
    words=HOUSE_KINDS + "\n\nIn this job: House A and House B. Lived-in touches on each, the same in every view: flower boxes, a bench or a pot by the door, a washing line, a lantern; smoke is not drawn.",
    rules=GREY.format(subject="Each house") + CHILD,
    scale_rule="",
    first="Make picture 1 first, check it, and attach it together with `houses-concept.jpg` when you make every later picture of House A; do the same with picture 6 for House B.",
    items="""1. `out/a_front.png`: House A flat from the front, with the child for size at its door.
2. `out/a_right.png`: House A flat from its right-hand side.
3. `out/a_back.png`: House A flat from behind.
4. `out/a_left.png`: House A flat from its left-hand side.
5. `out/a_top.png`: House A from straight above.
6. `out/b_front.png`: House B flat from the front, with the child for size at its door.
7. `out/b_right.png`: House B flat from its right-hand side.
8. `out/b_back.png`: House B flat from behind.
9. `out/b_left.png`: House B flat from its left-hand side.
10. `out/b_top.png`: House B from straight above.
11. `out/ab_hero.png`: both houses side by side from the front-right quarter, a little above, in the same finish as your other pictures.""",
    checks="""- Put each view beside `houses-concept.jpg`: the same walls, beams, windows, doors, roof and chimney as that house in the lane.
- In each house's four flat side views, the walls, eaves and ridge are at the same heights, within a few pixels after scaling one to the other.""")
J["houses-cd"] = dict(J["houses-ab"])
J["houses-cd"].update(
    words=HOUSE_KINDS + "\n\nIn this job: House C and House D. Lived-in touches on each, the same in every view: flower boxes, a bench or a pot by the door, a washing line, a lantern; smoke is not drawn.",
    first="Make picture 1 first, check it, and attach it together with `houses-concept.jpg` when you make every later picture of House C; do the same with picture 6 for House D.",
    items="""1. `out/c_front.png`: House C flat from the front (its door facing us, the outside stair at the right), with the child for size at its door.
2. `out/c_right.png`: House C flat from its right-hand side (the stair facing us).
3. `out/c_back.png`: House C flat from behind.
4. `out/c_left.png`: House C flat from its left-hand side.
5. `out/c_top.png`: House C from straight above.
6. `out/d_front.png`: House D flat from the front, with the child for size at its door.
7. `out/d_right.png`: House D flat from its right-hand side.
8. `out/d_back.png`: House D flat from behind.
9. `out/d_left.png`: House D flat from its left-hand side.
10. `out/d_top.png`: House D from straight above.
11. `out/cd_hero.png`: both houses side by side from the front-right quarter, a little above, in the same finish as your other pictures.""")

# ------------------------------------------------------------------------------------------------- the square
J["square"] = dict(
    job="Paint the builder drawings of the market things on Highwind Haven's square for Aetherwild, a 3D adventure game for first graders: Bea's market stall, her big balance scale, the other market stalls and the well. A 3D modeller will build them from these pictures and the game's owner will pass or fail them, so each thing's views must agree with each other part by part, and they must be the things in the chosen picture.",
    refs=[("square-concept.jpg", "the chosen concept picture of the square on market day: Bea's stall with its striped awning at the right, her big balance scale in front of it, the other stalls, the well with its little roof; draw them exactly like this."),
          ("roost-bakery-hill.png", "the approved look of the town (stone, oak, red tiles, striped awning).")],
    piece_title="The market things",
    words="""- Bea's stall: a sturdy oak market stall about 3 m wide, 1.6 m deep and 2.6 m tall, its back built against a stone house wall as in the concept, with a counter at about 0.9 m, shelves behind, and a red-and-cream striped canvas awning on oak posts; on the counter and shelves baskets of apples, pears and vegetables, jars of honey, wheels of cheese, bundles of wool, loaves; crates and sacks stacked beside it.
- Bea's balance scale: on a stout oak post about 1.6 m tall with a brass-bound foot, a brass beam about 1.2 m long with a brass pointer at its middle, and two wide brass pans hanging on chains; right now it is tipped, the left pan clearly lower, though both pans hold the same kind of sack.
- The other stalls: a cloth stall with a slate-blue awning and folded cloth and wool; a flower stall with a sage-green awning and pots and bunches of flowers. Each about 2.5 m wide.
- The well: a round stone well about 1.4 m across and 0.8 m tall, with a little roof of red tiles on two oak posts, a winding handle, a rope and a wooden bucket.""",
    rules=GREY.format(subject="Each thing") + CHILD,
    scale_rule="",
    first="Make picture 1 first, check it, and attach it together with `square-concept.jpg` when you make every later picture, so that all of them are the same stall.",
    items="""1. `out/stall_front.png`: Bea's stall flat from the front, with the child for size beside it.
2. `out/stall_side.png`: Bea's stall flat from its right-hand side: the awning's slope, the counter's depth.
3. `out/stall_top.png`: Bea's stall from straight above: the awning's stripes, the counter.
4. `out/scale_front.png`: the balance scale alone, flat from the front, tipped as in the concept: the post, beam, pointer, chains, both pans and their sacks.
5. `out/scale_side.png`: the balance scale alone, flat from its side.
6. `out/scale_level.png`: the balance scale alone, flat from the front, level and balanced, both pans at the same height (how it looks once it is fixed).
7. `out/cloth_stall.png`: the cloth stall, three-quarters from the front.
8. `out/flower_stall.png`: the flower stall, three-quarters from the front.
9. `out/well.png`: the well, flat from the front, and `out/well_top.png`: the well from straight above.
10. `out/hero.png`: Bea's stall with the scale in front of it, three-quarters from the front-left, as in the concept, in the same finish as your other pictures.""",
    checks="""- Put each beside `square-concept.jpg`: the same stall, awning, goods, scale, other stalls and well.
- Count: Bea's scale has one beam, one pointer and two pans; in the tipped pictures the left pan is lower, in the level picture both are level.
- The stall's flat views agree in width, height and awning slope.""")

# ------------------------------------------------------------------------------------------------- the bakery room
J["bakery-room"] = dict(
    job="Paint the builder drawings of one room for Aetherwild, a 3D adventure game for first graders: the inside of Plum's bakery, the room the child walks into. A 3D modeller will build it from these pictures and the game's owner will pass or fail them, so the views must agree with each other part by part, and they must be the room in the chosen picture.",
    refs=[("bakery-inside-concept.jpg", "the chosen concept picture of the room: draw exactly this room and its things: the domed brick oven (cold) with the round brass socket and the long brass lever beside it, the counter with bread baskets, buns under a glass cover and brass weighing pans, the shelves, the work table, the sacks, the barrel, the hanging lamps, pans and herbs."),
          ("bakery-outside-concept.png", "the same bakery from outside: the room is inside these walls (the shop window under the awning, the rounded door)."),
          ("bakery-first-design.png", "the bakery's first design picture, for the stone, beams and colours.")],
    piece_title="The bakery room",
    words="""- One room about 8 m wide and 5.5 m deep inside, about 3 m to the beams: honey-coloured stone walls, dark oak posts and beams, a worn flagstone floor. The front wall has the big shop window (with the awning outside) and the rounded oak door; a small window in the back wall.
- The oven: against the back wall, a big domed oven of old red brick about 2.2 m wide and 2.2 m tall with an arched iron door, its fire out and its mouth dark. Beside it in the brickwork, a round brass socket about 25 cm across (where a thread of light comes in), dark, and a long brass lever on a pivot.
- The counter: across the front of the room, beside the window, oak, about 3 m long and 0.95 m tall, with baskets of loaves, buns under a glass cover and small brass weighing pans.
- The shelves: oak shelves on the side walls with loaves, rolls, jars and folded cloths.
- The work table: oak, about 2 m by 1 m, in the middle, flour-dusted, with a rolling pin, bowls, a dough trough and bread tins, a shelf under it.
- Also: flour sacks against the wall, an oak barrel, a stool, a broom, copper pans and bunches of dried herbs hanging from a rail, a striped apron on a hook, two brass pendant lamps.""",
    rules=GREY.format(subject="Each picture's subject") + CHILD,
    scale_rule="",
    first="Make picture 1 first, check it, and attach it together with `bakery-inside-concept.jpg` when you make every later picture, so that all of them are the same room.",
    items="""1. `out/plan.png`: the room from straight above with its roof and ceiling taken off: the walls cut at about 1.2 m height, the door, the windows, the oven, the counter, the shelves, the table, the sacks and the barrel in their places; with the child for size standing just inside the door.
2. `out/back_wall.png`: the back wall flat from inside the room (the oven, the socket and lever, shelves, pans and herbs), as if the front of the room were cut away.
3. `out/front_wall.png`: the front wall flat from inside (the shop window, the door, the counter).
4. `out/left_wall.png`: the left wall flat from inside.
5. `out/right_wall.png`: the right wall flat from inside.
6. `out/oven.png`: the oven alone, flat from the front: its bricks, dome, iron door, the dark brass socket and the lever beside it; and `out/oven_side.png`: the oven alone, flat from its side.
7. `out/counter.png`: the counter alone with its baskets, glass cover and weighing pans, three-quarters from the front.
8. `out/table.png`: the work table alone with its things, three-quarters from above.
9. `out/hero.png`: the room from just inside the door, as in the concept, in the same finish as your other pictures.""",
    checks="""- Put each beside `bakery-inside-concept.jpg`: the same oven, socket, lever, counter, shelves, table and things.
- The oven's fire is out in every picture: no flames, no glow.
- The plan and the four walls agree: each thing is on the same wall and in the same place.""")


# ------------------------------------------------------------------------------------------------- the ferry cabin
J["cabin"] = dict(
    job="Paint the builder drawings of one room for Aetherwild, a 3D adventure game for first graders: the cabin inside Captain Gale's sky-ferry, which the child walks into while the ferry sails. A 3D modeller will build it from these pictures and the game's owner will pass or fail them, so the views must agree with each other part by part, and they must be the room in the chosen picture.",
    refs=[("cabin-concept.png", "the chosen concept picture of the cabin, from just inside its door: draw exactly this room and its things."),
          ("ferry-cabin-front.png", "the approved front wall of the cabin from outside on the deck: the door and porthole are in this wall."),
          ("ferry-whole.png", "the approved sky-ferry: the cabin is the room under its raised back deck, below the wheel; the hull curves in at the stern.")],
    piece_title="The cabin",
    words="""- A small room about 5 m wide and 4 m deep, about 2.3 m to its oak ceiling beams, under the ferry's raised back deck. The front wall (toward the bow) is the one with the rounded door and a round porthole, as in `ferry-cabin-front.png`. The back wall and the two side walls follow the hull's curve: planks of warm oak on curved oak ribs, narrowing a little toward the back.
- The back wall: two big round brass portholes side by side, and under them the chart table: an oak table about 1.4 m wide with a big parchment map of floating islands held down by four brass weights, a brass lamp, a pair of brass dividers; under it a sea chest, a coil of rope and a spare lantern; a box lantern on a little shelf at its left.
- The left wall: a padded bench along it (about 2.2 m long, cushions and folded blankets), a small porthole, a net hammock of bags and parcels above, two tied sacks on a shelf.
- The right wall: a padded bench along it with a cushion, a net of bags and parcels above, a small porthole, a round brass gauge with a needle (no numbers), a coil of rope on a hook, a coat hook with a yellow oilskin coat, a shelf of jars held in by a brass rail; and in the back-right corner a small round iron stove on legs with a kettle on top and its pipe going up through the ceiling.
- A brass speaking tube comes down from the deck above near the back wall, ending in a bell mouth.
- A round braided rug on the plank floor.""",
    rules=GREY.format(subject="Each picture's subject") + CHILD,
    scale_rule="",
    first="Make picture 1 first, check it, and attach it together with `cabin-concept.png` when you make every later picture, so that all of them are the same room.",
    items="""1. `out/plan.png`: the cabin from straight above with the deck above it taken off: the walls cut at about 1.2 m height, the door in the front wall, the portholes, the benches, the chart table, the stove, the chest, the rug in their places; with the child for size standing just inside the door.
2. `out/back_wall.png`: the back wall flat from inside the room: the two big portholes, the chart table and everything under and around it, the speaking tube.
3. `out/front_wall.png`: the front wall flat from inside: the rounded door, the round porthole beside it.
4. `out/left_wall.png`: the left wall flat from inside: the bench, the net of bags, the porthole, the sacks.
5. `out/right_wall.png`: the right wall flat from inside: the bench, the net, the porthole, the gauge, the coat, the jars, the stove in the corner.
6. `out/stove.png`: the stove alone with its kettle and pipe, flat from the front; and `out/stove_side.png` flat from its side.
7. `out/chart_table.png`: the chart table alone with its map, weights, lamp and dividers, three-quarters from above.
8. `out/bench.png`: one bench with its cushion and blanket and the net above it, flat from the front.
9. `out/hero.png`: the room from just inside the door, as in the concept, in the same finish as your other pictures.""",
    checks="""- Put each beside `cabin-concept.png`: the same walls, portholes, benches, table, stove, gauge, coat, jars and nets.
- The plan and the four walls agree: each thing is on the same wall and in the same place.
- The gauge has no numbers; the map shows only islands, no words.""")


def main():
    work = sys.argv[1]
    for job in sys.argv[2:]:
        spec = J[job]
        ws = os.path.join(work, "codex-" + job)
        os.makedirs(os.path.join(ws, "ref"), exist_ok=True)
        os.makedirs(os.path.join(ws, "out"), exist_ok=True)
        for name, _ in spec["refs"]:
            if not os.path.exists(os.path.join(ws, "ref", name)):
                print("missing reference (copy it in before starting):", os.path.join(ws, "ref", name))
        refs = "\n".join(f"- `{n}`: {d}" for n, d in spec["refs"])
        text = HEAD.format(ws=ws, job=spec["job"], refs=refs, piece_title=spec["piece_title"], words=spec["words"],
                           rules=spec["rules"], scale_rule=spec["scale_rule"], first=spec["first"],
                           items=spec["items"], checks=spec["checks"])
        open(os.path.join(ws, "prompt.md"), "w").write(text)
        print("wrote", os.path.join(ws, "prompt.md"))


if __name__ == "__main__":
    main()
