#!/usr/bin/env python3
"""Write the concept-picture briefs for Highwind Haven's reference pictures (the island-refs job, 2026-12-06).

  python3 tools/look/island/briefs_island.py OUT_DIR

The user's words behind them (docs/decisions.md, 2026-12-06): "We're going to need more reference images for the rest
of this archipelago island and what needs to be built on it." Then, approving the lead's list of 14 pictures: "Yes
that works / It's a large little archipelago island, so make sure it doesn't look sparse and barren, like these
characters and the rest of them aren't living there and being a part of this huge, sprawling archipelago world."

One plain-text brief per concept picture, named NN-piece.concept.txt, and OUT_DIR/manifest.json listing for each
brief the reference pictures (in work/refs/) in the order the brief names them (Gemini's image tool takes three at
most). Facts come from the passed pictures (the roost-by-day frame, the opening-shot guide A1, the town map, the
windmill and ferry boards, the cast picture), the slice contract and the direction; anything they don't give is
written as Claude's suggestion on the boards.
"""
import json
import os
import sys

LOOK = (
    "The look is Aetherwild's, the same as the reference pictures: a naturalistic world (real light, stone, brass, "
    "wool, wood, clouds) with storybook-shaped forms, in the finish of a polished 3D animated feature film: "
    "physically believable sunlight, soft natural shadows, big calm shapes and restrained surface detail. Materials "
    "are matte or satin and look hand-made and a little worn: weathered oak, lichened honey-and-grey fieldstone, "
    "rust-red clay roof tiles, whitewash, patched canvas, rope, aged satin brass, iron. Saturated but natural "
    "colour, clear air. Not allowed anywhere: noisy fake detail, plastic or glossy toy sheen, lens flare, any "
    "writing, letters or numbers (signs carry pictures only), logos, watermark, border or frame."
)
LIVED = (
    "It must look lived-in and full of life, never sparse or bare: the people who live here have just stepped "
    "out of sight. Show their things everywhere: vegetable gardens and flower beds, flower boxes under windows and "
    "pots by doors, washing lines with clothes and sheets, handcarts and wheelbarrows, barrels, crates and sacks, "
    "coils of rope, tools leaning on walls (rakes, brooms, a ladder, a watering can), a bench with a basket or a "
    "folded blanket left on it, stacked firewood, worn dirt paths where feet go most, smoke rising from chimneys, "
    "warm lamplight in some windows, lanterns on posts and walls. Busy with life, but every thing clear and "
    "readable, never noisy clutter."
)
SKY = (
    "Around it, the rest of the archipelago: many floating islands near and far, big and small and of different "
    "kinds (a great tree with a cottage, terraced fields, a rock spire with a lookout, a little village with a "
    "windmill, bare rocky islets), each with its rocky underside and its own waterfalls, fading into blue haze "
    "with distance, so the world feels huge and sprawling. Fine glowing golden threads of light are strung across "
    "the sky between the islands: some taut and bright, with tiny beads of light gliding along them; some slack and "
    "sagging; one or two tangled. A sea of soft clouds far below."
)
NOBODY = "No people and no animals in the picture."

HAVEN = (
    "Highwind Haven: a large floating island, about 150 metres across, with a whole small town on top. Its top is "
    "rolling green grass; its edges are cliffs of grey and honey-coloured rock with grass and flowers spilling over "
    "the rim; underneath, its rocky underside tapers down to a rough point far below, with long tree roots, ivy "
    "and moss hanging from it and thin trickles of water running down it. On one side, the Crooked Windmill (a "
    "windmill and a watermill in one: a tall round tower, grey fieldstone below and timber above, a red tile cap, "
    "four big patched sails, a big wooden water wheel at its side) stands on its own grassy hill, leaning a little; "
    "a stone channel carries its water along the island's edge and over the rim in one long, tall waterfall that "
    "falls away into the clouds. The town: houses of stone and timber with rust-red clay tile roofs, a cobbled "
    "square with striped market awnings and a stone clock tower, a little stone bakery with a striped awning, low "
    "dry-stone walls, wooden gates, cobbled and dirt paths, trees and gardens; a wooden sky-dock with a small cargo "
    "crane sticks out from one edge over the drop."
)


def brief(kind_line, body, ref_lines, size_line):
    refs = "\n".join(ref_lines)
    return f"""{kind_line}

{refs}

{body}

{LOOK}

{size_line}"""


WIDE = "A wide 16:9 picture."
B = {}
M = {}

# 1 Highwind Haven from the sky, as the ferry comes in.
B["01-haven-from-the-sky"] = brief(
    "A finished concept painting for a 3D adventure game for young children: Highwind Haven, the floating island "
    "where the game begins, seen whole from the sky-ferry as it comes in at dawn.",
    f"""The view: from the air, a little above the island's top and some way off, so the whole island fills about two thirds of the picture width with sky all round it, seen three-quarters from the side: the town on top, the cliffs, and the whole rocky underside hanging below it. We look at the side where the wooden sky-dock sticks out over the drop, near the middle of the near edge; the windmill's hill is at the back right, and its long waterfall pours over the island's right-hand rim. The low dawn sun is behind us, so its warm light falls on the island's near face; the sky behind the island is soft pale gold and blue.

{HAVEN}

On top, clearly readable: the dock; behind it a small wooden roost with two rows of perches and a chalk board on a post; a meadow of long waving grass beside it; the little bakery with its striped awning and a brass ladder up to a flat stone roof; lanes between many houses (at least twenty roofs, of a few different shapes and sizes); the cobbled square with the clock tower; orchards and gardens on the slopes; the windmill's hill behind.

{LIVED} At dawn: lamps still lit, a few chimneys smoking (but not the bakery's), washing hung out, gardens and orchards neat.

{SKY}

{NOBODY}""",
    ["Reference 1 is Highwind Haven as it appears in the game's approved opening shot: keep its look (the windmill and its water wheel, the houses, the green top, the rocky underside, the waterfall), but draw it much bigger and closer, with far more town on top.",
     "Reference 2 is the approved windmill on its island with the water's whole way across the island and over the edge: keep the windmill and the long waterfall exactly like this.",
     "Reference 3 shows the approved look of the town's buildings, wall and the windmill's hill: match those materials and colours."],
    WIDE)
M["01-haven-from-the-sky"] = ["a1-haven-island.png", "island-water-design.jpg", "roost-bakery-hill.png"]

# 2 The far islands, a few kinds.
B["02-far-islands"] = brief(
    "A finished concept painting for a 3D adventure game for young children: the floating islands of the "
    "archipelago around Highwind Haven, seen from the edge of Highwind Haven by day.",
    f"""The view: standing at the grassy rim of Highwind Haven, looking out across the sky. In the near foreground, at the bottom of the picture, only the island's rim: a few tufts of grass and wildflowers, the top of a weathered wooden fence with a brass-capped post and a lantern, and a wooden bench with a folded blanket on it; the rest of the picture is sky and islands.

The islands, all different kinds, near and far, every one floating with its own rocky underside tapering to a point, roots and ivy hanging from it and its own small waterfalls:
- near left: a great-tree island, one huge old spreading tree with a cottage and a vegetable garden under it;
- middle: an island of terraced fields and orchards in stripes of green and gold, with a farmhouse, a barn and a row of beehives;
- right: a tall narrow rock spire with a little stone lookout tower on top and steps cut into its side;
- far left: a small village island with a few red roofs and a windmill;
- here and there: little bare rocky islets with a single tree or a few bushes, like stepping stones;
- far away: many more islands fading into blue haze, some just silhouettes, so the world feels endless.

{SKY.replace('Around it, the rest of the archipelago: many floating islands near and far, big and small and of different kinds (a great tree with a cottage, terraced fields, a rock spire with a lookout, a little village with a windmill, bare rocky islets), each with its rocky underside and its own waterfalls, fading into blue haze with distance, so the world feels huge and sprawling. ', '')}

Clear late-morning daylight, a blue sky with big soft clouds. Every inhabited island looks lived in (smoke from a chimney, washing, gardens, a path), at the size you'd see it from far away.

{NOBODY}""",
    ["Reference 1 is the approved great-tree island from the opening shot: keep its look for the near-left island.",
     "Reference 2 shows three earlier island designs (a village island with a windmill, a rock spire with a tower, a tree island): use them for the look of the rock, grass, roots and buildings.",
     "Reference 3 is a far island from the approved roost picture, for the daylight and the haze."],
    WIDE)
M["02-far-islands"] = ["a1-tree-island.png", "ref-islands-originals.jpg", "roost-far-islands.png"]

# 3 The sky-dock and the way in.
B["03-dock-way-in"] = brief(
    "A finished concept painting for a 3D adventure game for young children: Highwind Haven's sky-dock and the way "
    "into town, the first place a child steps onto the island.",
    f"""The view: from a little above head height, standing on the end of the dock and looking along it toward the island, in clear morning light.

What is there, from near to far:
- The sky-dock: a pier of weathered oak planks, about three metres wide, on timber posts and big stone piers that go down over the island's edge into the drop, with brass-capped mooring posts with rope wraps, a lamp post with a brass lantern, and a small hand-cranked wooden cargo crane with a gear wheel, a rope and a brass hook. Exactly like reference 1.
- Moored alongside the dock, only the side of the sky-ferry's hull and part of its big patched balloon above, at the left edge of the picture (reference 2), with a rope tied to a mooring post.
- On the dock: cargo waiting to be carried in: a stack of crates, sacks, a coil of rope, a handcart, and one open-topped oak barrel with iron hoops standing by itself near the land end.
- The plank gap: just past the dock's land end, a short wooden boardwalk crosses a narrow dip in the ground; two of its planks have been torn away by the wind, leaving a gap about a metre wide that must be hopped over, with one broken plank dangling.
- The crates: beyond the gap, a few big sturdy wooden cargo crates stacked like giant steps (each about half a metre high) against the steep side of a grassy rise.
- The grassy bank: the rise's far side is a smooth, steep grassy slope going down toward the town, good to slide down.
- Beyond: the first houses with red tile roofs, the roost with its two rows of perches, the bakery's striped awning and the windmill on its hill in the distance, all small.

{LIVED}

{SKY}

{NOBODY}""",
    ["Reference 1 is the approved design of the sky-dock: draw the dock, its piers, posts, lamp and crane like this.",
     "Reference 2 is the approved sky-ferry: show only part of its hull and balloon at the picture's edge, exactly in this design.",
     "Reference 3 shows the approved look of the town's buildings: match them."],
    WIDE)
M["03-dock-way-in"] = ["prop-dock.png", "ferry-whole.png", "roost-bakery-hill.png"]

# 4 Plum's bakery outside, with the trellis.
B["04-bakery-outside"] = brief(
    "A finished concept painting for a 3D adventure game for young children: Plum's bakery in Highwind Haven, from "
    "outside, by day.",
    f"""The view: a three-quarter view of the bakery's front and right-hand side from across its little yard, at a child's eye height a few metres back, so the whole building and its roof are in the picture.

The bakery (reference 1 and the bakery in reference 2, its approved look): a cosy one-storey bakery of honey-coloured fieldstone and dark oak beams, a steep roof of rust-red clay tiles, a brick chimney (cold: no smoke at all), a red-and-cream striped canvas awning over a big shop window full of loaves and baskets of bread, a rounded oak door with iron strap hinges, a brass wall lantern, a round wooden hanging sign carved with a loaf (no words), flower boxes with pink and white flowers under the windows, potted herbs by the door.

On the bakery's right-hand side, a lower wing of the same stone with a flat roof of big stone slabs and a low stone edge round it, about three and a half metres up. Against the wing's wall stands the brass-rung trellis (reference 3, left): two wooden rails with brass rungs like a ladder, wound with flowering vines, from the ground up to that flat stone roof. On the flat stone roof sit two little clockwork creatures, the red spring-bodied one and the mushroom-capped one (reference 3, middle and right), knee-high, peeking over the edge.

The yard: paved with worn stone, closed by a knee-high dry-stone wall with a gap for a gate; inside it a wooden bench with a bread basket left on it, flour sacks stacked by the door, a handcart with wooden bread trays, a barrel, pots of lavender and daisies, a broom leaning on the wall, an old water butt under the gutter.

{LIVED}

Behind: the green hill rising, other red roofs, a tree or two, blue sky.

No people in the picture except the two clockwork creatures on the roof.""",
    ["Reference 1 is the bakery's first design picture: its stone walls, beams, roof, awning, window, door, sign and flower boxes.",
     "Reference 2 shows the bakery as approved in the game's roost picture, with the trellis at its side: match this look.",
     "Reference 3 shows, left to right, the brass-rung trellis, the red spring-bodied clockwork creature and the mushroom-capped clockwork creature: draw all three exactly like this."],
    WIDE)
M["04-bakery-outside"] = ["prop-bakery.png", "roost-bakery-hill.png", "ref-trellis-boing-dandy.jpg"]

# 5 Inside Plum's bakery.
B["05-bakery-inside"] = brief(
    "A finished concept painting for a 3D adventure game for young children: inside Plum's bakery in Highwind "
    "Haven, by day.",
    f"""The view: standing just inside the door, looking across the one big room, at a child's eye height.

The room: honey-coloured stone walls, dark oak beams and posts, a worn flagstone floor, a big window with a flower box outside letting in warm daylight, and two lamps lit.

What is in it:
- At the back, the big domed oven of old red brick with an iron door, its fire out and its mouth dark and cold. Set into the brickwork beside it, a round brass socket where a thread of light should come in, dark and empty, and a long brass lever beside it.
- A long wooden counter across the front with baskets of yesterday's loaves, buns under a glass cover and a set of brass weighing pans.
- Wooden shelves on the walls with loaves, rolls, jars and folded cloths.
- A big flour-dusted work table in the middle with a rolling pin, mixing bowls, a wooden dough trough and bread tins.
- Sacks of flour slumped against the wall, an oak barrel, copper pans and bunches of dried herbs hanging from the beams, a striped apron on a hook, a stool, a broom.

It is a busy working bakery whose baker has just stepped out, but the oven is cold, so the room is a little still.

{NOBODY}""",
    ["Reference 1 is the bakery's first design picture from outside: match its stone, oak beams, colours and warm windows inside.",
     "Reference 2 shows the bakery as approved in the game's roost picture: match the look and the light."],
    WIDE)
M["05-bakery-inside"] = ["prop-bakery.png", "roost-bakery-hill.png"]

# 6 Inside the ferry's cabin.
B["06-ferry-cabin-inside"] = brief(
    "A finished concept painting for a 3D adventure game for young children: inside the cabin of Captain Gale's "
    "sky-ferry, at dawn, while it sails.",
    f"""The cabin is the small room under the ferry's raised back deck (reference 1 shows its front wall from outside: plank walls, a round brass porthole, a lantern and a rounded door, with steps up beside it to the wheel deck above). Inside it is about five metres wide and four metres deep, with a low ceiling of oak beams, curved plank walls following the hull, and round brass portholes showing pink and gold dawn clouds outside.

The view: from just inside the door, looking toward the back of the cabin, at a child's eye height.

What is in it (cosy, practical, a working ship that carries passengers):
- Padded benches along both side walls for passengers, with cushions and a folded blanket, and a net above them holding bags and parcels.
- A chart table at the back under the portholes with a big hand-drawn map of the islands held flat by brass weights, a brass lamp and a pair of dividers (the map shows only pictures of islands, no words).
- A small round iron stove with a kettle on it and its pipe going up through the ceiling.
- A brass speaking tube coming down from the deck above.
- Coils of rope, a spare lantern, a sea chest, a coat hook with an oilskin coat, a small shelf of jars held in by a rail.
- A brass gauge with a needle on the wall (no numbers on it).
Warm lamplight inside, cool dawn light through the portholes.

{NOBODY}""",
    ["Reference 1 is the approved front wall of the cabin, from outside on the deck.",
     "Reference 2 is the approved sky-ferry: the cabin is under its raised back deck, below the wheel."],
    WIDE)
M["06-ferry-cabin-inside"] = ["ferry-cabin-front.png", "ferry-whole.png"]

# 8 The long grass.
B["08-long-grass"] = brief(
    "A finished concept painting for a 3D adventure game for young children: the long grass beside Rafi's roost in "
    "Highwind Haven, where four little clockwork runaways are hiding, by day.",
    f"""The view: from the edge of a meadow of long grass, at a child's eye height, with the meadow stretching away about twenty metres to a low dry-stone wall at its far side; the green hill with the windmill beyond it; blue sky with floating islands.

The long grass: soft, tall meadow grass about as high as a child's waist (about 60 centimetres), green with golden seed heads, mixed with wildflowers (daisies, poppies, cornflowers, buttercups), bending in big soft waves in the wind, with lighter streaks where the wind presses it. It is thick enough that a knee-high clockwork creature is hidden in it, but each one's top shows above the grass:
- the little sailboat creature's white sail, near the left;
- the blue clockwork puppy's two floppy ears, in the middle;
- the silver can-shaped creature's round top and wind-up key, on its thin legs, farther back;
- the lavender metronome-shaped creature's pointed top, at the right.
The four are the ones in the reference picture; draw each one just like it, three quarters hidden in the grass, a few metres apart.

At the meadow's near edge, on the right, a corner of the wooden roost frame with its brass bands and a chalk board on a post (reference 1).

Lived-in touches: a worn path along the meadow's edge, a wooden gate in the far wall, a forgotten straw hat on a fence post.

No people.""",
    ["Reference 1 shows the approved roost with the long grass behind it: match the grass, the light and the roost's wood and brass.",
     "Reference 2 shows, left to right, the four clockwork creatures hiding in the grass: the sailboat, the blue puppy, the silver can on thin legs and the lavender metronome. Draw each exactly like this, only their tops showing above the grass."],
    WIDE)
M["08-long-grass"] = ["roost-roost.png", "ref-grass-gearlings.jpg"]

# 9 The square with Bea's market stall and her scale.
B["09-square-market"] = brief(
    "A finished concept painting for a 3D adventure game for young children: the town square of Highwind Haven on "
    "market day, with Bea's market stall and her big balance scale.",
    f"""The view: from one corner of the square, at a child's eye height, looking across it, in bright late-morning light.

The square: about thirty metres across, paved with worn cobbles in soft greys and honey colours, with a round stone well with a little wooden roof and a bucket near the middle. Around it, two-storey houses of stone and timber with rust-red tile roofs, flower boxes and shutters; on the far left side, the foot of a tall stone clock tower with a big clock face (marks, no numerals); on the far side, a house with a big round window.

Bea's market stall, the biggest and nearest, on the right: a sturdy wooden stall with a striped red-and-cream canvas awning, its counter piled with baskets of apples, pears and vegetables, jars of honey, wheels of cheese and bundles of wool, crates stacked beside it. In front of it stands Bea's big brass balance scale on a wooden post: two wide brass pans hanging from a beam, and right now it is tipped, one pan clearly lower than the other, though both hold the same kind of sack. Bea herself (reference 1) stands behind the scale looking at it, puzzled.

Two or three more smaller stalls with awnings in other colours (a cloth stall, a flower stall), strings of little triangle bunting across the square, benches, barrels, a handcart, crates of produce, potted trees.

{LIVED}

Only Bea in the picture; nobody else.""",
    ["Reference 1 is Bea, the market keeper: draw her exactly like this.",
     "Reference 2 shows the approved look of the town's buildings (stone, oak beams, red tiles, striped awning): match it."],
    WIDE)
M["09-square-market"] = ["ref-bea.jpg", "roost-bakery-hill.png"]

# 10 Orin's clock tower.
B["10-clock-tower"] = brief(
    "A finished concept painting for a 3D adventure game for young children: Orin's clock tower in Highwind Haven, "
    "from outside, by day.",
    f"""The view: from the square at a child's eye height, a few metres away, looking up so the whole tower is in the picture.

The tower: about sixteen metres tall, square, of honey-and-grey fieldstone with dark oak and brass trim, standing at one side of the cobbled square. Near the top, a big round clock face on each side, cream with brass hour marks (no numerals) and ornate brass hands; one hand hangs crooked, as if the clock has stuttered and stopped. Above the clock, an open bell loft with arches, where several brass bells hang in a row from an oak beam, with two or three empty hooks between them. On top, a steep pointed roof of rust-red tiles with a brass weathervane shaped like a gear. Up one corner of the tower, from the ground to the bell loft, runs a line of brass rungs set into the stone, like a ladder.

At the tower's foot, Orin's workshop: a lean-to of oak and stone with a big many-paned window, warmly lit inside, full of clocks, gear wheels and tools on a bench; its wooden door is shut. Outside it, a small wooden handcart holding two spare brass bells, a crate of gear wheels, a long-handled winding key leaning by the door, a bench, potted plants.

{LIVED}

No people.""",
    ["Reference 1 shows an earlier design of a tall stone clock tower on an island: use its clock tower for the tower's shape and stone.",
     "Reference 2 shows the approved look of the town's buildings: match its stone, oak beams and red tiles."],
    WIDE)
M["10-clock-tower"] = ["prop-island-b.png", "roost-bakery-hill.png"]

# 11 Lio's map room, outside.
B["11-map-room"] = brief(
    "A finished concept painting for a 3D adventure game for young children: Lio's map room in Highwind Haven, the "
    "house of the town's map-maker, from outside, by day.",
    f"""The view: from the cobbled square at a child's eye height, a few metres away, the whole house in the picture.

The map room: a two-storey house of honey-and-grey fieldstone and dark oak beams on the square, with a rust-red tile roof. On its front, one big round window of many small panes, lit warmly inside, through which a huge map of the islands pinned to the wall can be seen (pictures of islands only, no words). On the roof, a little round lookout with a brass telescope pointing at the sky and a brass weathervane shaped like a compass star. Its rounded oak door is shut. A little balcony with rolled maps in a barrel and a brass sextant on a table.

Lived-in touches: a barrel by the door full of rolled-up maps, a bench with a folded map and a cup left on it, flower boxes, a lantern, a washing line from an upper window.

{LIVED}

No people.""",
    ["Reference 1 shows the approved look of the town's buildings: match its stone, oak beams, red tiles and windows.",
     "Reference 2 is the bakery's design picture, the same town's style: match its finish."],
    WIDE)
M["11-map-room"] = ["roost-bakery-hill.png", "prop-bakery.png"]

# 12 The houses.
B["12-houses"] = brief(
    "A finished concept painting for a 3D adventure game for young children: a lane of houses in Highwind Haven, "
    "showing the few kinds of houses the town is built from, by day.",
    f"""The view: standing in a gently curving cobbled lane at a child's eye height, houses on both sides, the lane leading toward the windmill on its hill in the distance.

The kinds of house, all of the same town and style (honey-and-grey fieldstone, dark oak beams, whitewash, rust-red clay tiles, brass and iron fittings):
1. a tall narrow two-storey house with an oak-framed upper floor that sticks out over the lane, a little wooden balcony and a steep roof;
2. a low one-storey stone cottage with a rounded door, a deep tile roof coming down almost to head height and a big chimney;
3. a wide two-storey house with a stone ground floor, a whitewashed timber upper floor, shutters and a dormer window in the roof;
4. a small round-ended house with a stone outside stair up to its upper door.

{LIVED} Washing lines strung between the houses across the lane, smoke from most chimneys, window boxes overflowing with flowers, a vegetable garden behind a picket fence, a bench by a door, a wheelbarrow, potted trees.

{NOBODY}""",
    ["Reference 1 shows the approved look of the town's buildings (the bakery, the wall, the hill): match it.",
     "Reference 2 shows an earlier design of a village island: use its little houses for the kind of buildings.",
     "Reference 3 is the bakery's design picture: match its finish."],
    WIDE)
M["12-houses"] = ["roost-bakery-hill.png", "prop-island-a.png", "prop-bakery.png"]

# 13 Gates, walls, paths, fences, lanterns and signs.
B["13-town-kit"] = brief(
    "A finished concept painting for a 3D adventure game for young children: a corner of Highwind Haven where its "
    "gates, walls, paths, fences, lanterns and signs can all be seen clearly, by day.",
    f"""The view: at a child's eye height, where a cobbled lane meets a dirt path, with a little green behind.

What is there, each clearly readable:
- A knee-high dry-stone wall of honey-and-grey fieldstone with a capping of flat stones, a stone gatepost at each side of a wooden gate (oak boards, iron strap hinges, a brass latch), the gate standing a little open.
- A taller stone wall with an arched opening and a heavy oak door.
- A rail fence of weathered oak posts and two rails, posts with brass caps and rope wraps (like the roost's posts in reference 1), and a white-painted picket fence round a vegetable garden.
- Paths: a lane of worn rounded cobbles, a dirt path worn by feet with grass at its edges, flagstone stepping stones, and a short flight of stone steps worn in the middle.
- Lanterns: a tall wooden lamp post with a brass lantern hanging from a curled bracket (like reference 2's), a brass lantern on a wall bracket, and a small lantern on a fence post.
- Signs with pictures only, no words: a wooden signpost with arrow-shaped boards carved with little pictures (a windmill, a loaf, a bell, a boat), and a round hanging shop sign with a picture of a loaf.

{LIVED}

{NOBODY}""",
    ["Reference 1 is the approved roost frame's design: its oak posts, brass bands, rope wraps, stone footings and lantern set the style of every post, fence and lantern.",
     "Reference 2 is the approved sky-dock's design: its lamp post and brass lantern.",
     "Reference 3 shows the approved look of the town (stone wall, cobbles, sign): match it."],
    WIDE)
M["13-town-kit"] = ["prop-roost-frame.png", "prop-dock.png", "roost-bakery-hill.png"]

# 14 Trees and plants.
B["14-trees-plants"] = brief(
    "A finished concept painting for a 3D adventure game for young children: the trees and plants of Highwind "
    "Haven, at the island's grassy rim, by day.",
    f"""The view: at a child's eye height along the island's edge, where a garden and an orchard run out to the rim, with the drop, the clouds and far islands beyond.

The planting, each kind clearly readable:
- big round-crowned oaks with thick trunks, like the trees on the approved hill;
- a gnarled old tree right at the rim whose roots grip the rock and hang down over the edge into the air;
- a little orchard of apple and pear trees with fruit;
- tall slim dark cypress trees;
- clipped hedges and round bushes, and flowering shrubs (hydrangea, lavender);
- flower beds and wildflowers (daisies, poppies, foxgloves, cornflowers, buttercups) and tall meadow grass;
- ivy and flowering climbing roses on a stone wall;
- a vegetable garden with neat rows and a bean frame;
- under the rim, long roots and ivy hanging down from the island's rocky underside.

Lived-in touches: a wooden bench under the old tree, a watering can, a basket of picked apples, a rope swing hanging from a branch, a wheelbarrow of cuttings.

{SKY}

{NOBODY}""",
    ["Reference 1 is the approved great-tree island from the opening shot: match the look of its tree and the roots under its rock.",
     "Reference 2 shows the approved look of the hill's trees, grass and flowers: match it.",
     "Reference 3 is the trellis's flowering vines: use them for the climbing plants."],
    WIDE)
M["14-trees-plants"] = ["a1-tree-island.png", "roost-bakery-hill.png", "prop-trellis.png"]


# ----------------------------------------------------------------------------------------- builder sheets (kits)
# One picture per sheet: several objects of one kind laid out in rows on flat grey, each shown from the front and
# from the side (and from above where the brief says), all at one scale, for the people who model them.
PLATE = (
    "Background: one perfectly uniform light grey, #DCDCDC, right up to every outline: no floor, horizon, gradient, "
    "vignette, halo or cast shadow. Soft even studio light from the upper front. The objects stand apart from each "
    "other in neat rows with clear space between them, none overlapping. Each object is shown in flat views with no "
    "perspective, like an architect's drawing but fully painted (front view and side view next to each other, and "
    "a view from straight above where asked). All objects at one scale. On the far left of the top row stands a "
    "small plain figure of a child, 1.25 m tall, for size. No text, letters, numbers, labels, arrows, colour "
    "swatches, grid lines, frames or watermark anywhere."
)
SHEET_KIND = "A builder's design sheet for a 3D adventure game for young children:"
S = {}
SM = {}

S["k1-gates-walls"] = f"""{SHEET_KIND} the gates and walls of Highwind Haven's town, so a modeller can build them as a kit.

The objects, each in a front view and a side view:
- a straight piece of knee-high dry-stone wall (about 0.8 m tall, 2 m long) of honey-and-grey fieldstone with a capping of flat stones;
- a corner piece of the same wall;
- an end piece with a square stone gatepost;
- a wooden gate for it (oak boards and a diagonal brace, iron strap hinges, a brass latch), about 1.5 m wide, closed;
- a short flight of three stone steps worn in the middle;
- a taller stone wall piece (about 2.2 m) with an arched opening and a heavy oak door with iron hinges, shut.

They must match the walls, gate and door in the reference pictures (the town in the approved look).

{LOOK}

{PLATE}"""
SM["k1-gates-walls"] = ["13-town-kit.png", "roost-bakery-hill.png"]

S["k2-fences-paths"] = f"""{SHEET_KIND} the fences and paths of Highwind Haven's town, so a modeller can build them as a kit.

Top row, each in a front view and a side view:
- a piece of rail fence: two weathered oak posts with brass caps and rope wraps (like the roost's posts in the reference) and two oak rails, about 1 m tall and 2 m long;
- a corner post of it;
- a piece of white-painted picket fence about 0.9 m tall, with a little picket gate.

Bottom row, each a square tile about 2 m across seen from straight above, then the same tile seen from the side as a thin slab:
- worn rounded cobbles in soft greys and honey colours;
- a dirt path worn smooth by feet, with grass creeping in at its edges;
- big flat flagstones with grass between them;
- stepping stones set in grass.

{LOOK}

{PLATE}"""
SM["k2-fences-paths"] = ["13-town-kit.png", "prop-roost-frame.png"]

S["k3-lanterns-signs"] = f"""{SHEET_KIND} the lanterns and signs of Highwind Haven's town, so a modeller can build them as a kit.

Each in a front view and a side view:
- a tall wooden lamp post (about 2.8 m) with a brass lantern hanging from a curled iron bracket (like the dock's lamp post in reference 2);
- a brass lantern on a wall bracket;
- a small brass lantern hanging from a fence post's hook;
- a wooden signpost about 2 m tall with three arrow-shaped boards, each carved and painted with a little picture only (a windmill, a loaf, a bell), no words;
- four round hanging shop signs on iron brackets, each with a picture only and no words: a loaf (the bakery), a bell (the clock tower), a star (the map room), an apple (the market).

{LOOK}

{PLATE}"""
SM["k3-lanterns-signs"] = ["13-town-kit.png", "prop-dock.png"]

S["k4-lived-in-1"] = f"""{SHEET_KIND} the everyday things the people of Highwind Haven leave about their town, so a modeller can build them as a kit that makes the town look lived in.

Each in a front view and a side view:
- a wooden handcart with two big spoked wheels and a load of crates;
- a wooden wheelbarrow;
- an oak barrel with iron hoops, a wooden crate with iron corners, a tied burlap sack, a coil of rope;
- a stack of split firewood;
- a wooden bench with a folded blanket on it;
- a washing line between two wooden posts with clothes, a sheet and a scarf pegged on it;
- a ladder leaning on nothing (just the ladder), a rake, a broom and a watering can standing side by side.

They must match the things in the reference pictures of the town (the approved look).

{LOOK}

{PLATE}"""
SM["k4-lived-in-1"] = ["12-houses.jpg", "04-bakery-outside.png"]

S["k5-lived-in-2"] = f"""{SHEET_KIND} the gardens and flowers people keep around their homes in Highwind Haven, so a modeller can build them as a kit that makes the town look lived in.

Each in a front view and a side view, and a view from straight above for the beds:
- a window flower box of oak with pink and white flowers trailing over;
- three clay flower pots of different sizes (lavender, daisies, a little round bay tree);
- a raised vegetable bed of oak boards with cabbages, carrots and lettuces in rows (also from above);
- a bean frame of thin poles with climbing beans;
- a water butt (an old barrel under a gutter spout);
- a wicker basket of apples and a basket of bread loaves;
- a small wooden handcart of bread trays (the baker's).

{LOOK}

{PLATE}"""
SM["k5-lived-in-2"] = ["04-bakery-outside.png", "12-houses.jpg"]

S["k6-trees"] = f"""{SHEET_KIND} the trees of Highwind Haven, so a modeller can build them.

Top row, each tree in a front view and a side view, standing on a small patch of grass, all at one scale:
- a big round-crowned oak with a thick trunk (about 9 m tall);
- a gnarled old tree that grows at the island's very edge, its roots gripping a chunk of rock and hanging down below it (about 6 m tall plus its hanging roots);
- an apple tree with red apples and a pear tree with pears (about 4 m tall);
- a tall slim dark cypress (about 8 m tall).

Bottom row: each of the same trees seen from straight above, showing the shape of its crown.

They must match the trees in the reference pictures (the approved look).

{LOOK}

{PLATE}"""
SM["k6-trees"] = ["14-trees-plants.png", "a1-tree-island.png", "roost-bakery-hill.png"]

S["k7-plants"] = f"""{SHEET_KIND} the plants of Highwind Haven, so a modeller can build them.

Each in a front view and a side view:
- a round bush, a clipped hedge piece about 2 m long and 1.2 m tall, a hydrangea bush with blue and pink flowers, a lavender clump;
- clumps of wildflowers: daisies, red poppies, blue cornflowers, yellow buttercups, purple foxgloves;
- climbing roses and ivy growing up a short piece of stone wall;
- a curtain of long tree roots, ivy and moss hanging down from a ledge of rock (as they hang from the island's underside), about 4 m long.

They must match the plants in the reference pictures (the approved look).

{LOOK}

{PLATE}"""
SM["k7-plants"] = ["14-trees-plants.png", "roost-bakery-hill.png", "prop-trellis.png"]

S["k8-long-grass"] = f"""{SHEET_KIND} the long grass beside Rafi's roost in Highwind Haven, where four little clockwork creatures hide, so a modeller can build it.

Top row, in side view, all at one scale beside the child figure (1.25 m) and one knee-high clockwork creature (about 35 cm tall, the blue puppy from reference 2):
- a clump of the long meadow grass, about 60 cm tall, green with golden seed heads, about as high as the child's waist, so that it hides the creature up to the top of its head;
- the same clump bent over by a gust of wind;
- a clump of grass mixed with wildflowers (daisies, poppies, cornflowers, buttercups).

Bottom row: a square patch of the meadow about 3 m across seen from straight above, showing how thick the grass is and how the flowers are scattered; and the meadow's edge in side view, where the long grass meets short lawn and a worn dirt path.

{LOOK}

{PLATE}"""
SM["k8-long-grass"] = ["08-long-grass.jpg", "ref-grass-gearlings.jpg"]

for kind, desc in [
    ("tree", "a great-tree island: one huge old spreading tree with a stone cottage and a vegetable garden under it"),
    ("farm", "a farm island: terraced fields and orchards in stripes of green and gold, a farmhouse, a barn and haystacks"),
    ("spire", "a rock-spire island: a tall narrow spire of rock with steps cut into its side and a little stone lookout tower on top"),
    ("village", "a village island: a few houses with red roofs around a small windmill, with gardens and a path"),
    ("islets", "a cluster of three small bare rocky islets, like stepping stones, each with a single small tree or a few bushes"),
]:
    S[f"i-{kind}"] = f"""{SHEET_KIND} one kind of far floating island seen around Highwind Haven: {desc}. A modeller will build it to be seen from far away.

Three views of the same island side by side, at one scale: from the front, from its right-hand side, and from straight below (looking up at its rocky underside). The island floats: its top is grass and its life ({desc}); its edges are cliffs of grey and honey-coloured rock; its underside tapers down to a rough point, with long roots, ivy and moss hanging from it and one thin waterfall running off its edge and down past it.

It must match that island in the reference picture of the archipelago (the approved look).

{LOOK}

Background: one perfectly uniform light grey, #DCDCDC, right up to every outline: no sky, clouds, gradient, halo or cast shadow (the waterfall simply fades out below the island). Soft even light from the upper front. No text, letters, numbers, labels, arrows, grid lines, frames or watermark anywhere."""
    SM[f"i-{kind}"] = ["02-far-islands.jpg", "ref-islands-originals.jpg"]


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    os.makedirs(out, exist_ok=True)
    for name, text in B.items():
        with open(os.path.join(out, name + ".concept.txt"), "w") as f:
            f.write(text.strip() + "\n")
    with open(os.path.join(out, "manifest.json"), "w") as f:
        json.dump({k: M[k] for k in B}, f, indent=1)
    for name, text in S.items():
        with open(os.path.join(out, name + ".sheet.txt"), "w") as f:
            f.write(text.strip() + "\n")
    with open(os.path.join(out, "manifest-sheets.json"), "w") as f:
        json.dump({k: SM[k] for k in S}, f, indent=1)
    print(len(B), "concept briefs and", len(S), "sheet briefs written to", out)


if __name__ == "__main__":
    main()
