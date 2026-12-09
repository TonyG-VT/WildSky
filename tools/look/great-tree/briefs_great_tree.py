#!/usr/bin/env python3
"""Write the picture briefs for the three great-tree options (plain text, one file per picture).

  briefs_great_tree.py OUT_DIR

Each option is one board of three views, so each option gets three briefs:
  K-main   the great tree as seen from the island's rim (with the pier and the roots under the edge)
  K-pool   the island's own piece of the tree, at the spring pool on the windmill hill
  K-edge   the tree's roots under the island's edge, at the pier's rock shelves
(K is a, b or c.) K-main-fix redraws a main view from its best draft (draft-K-main.jpg) with a short list of
changes; K-main-fix2 does the same once more from that redraw (draft2-K-main.jpg), and K-main-fix3 a third
time (draft3-K-main.jpg) for the options listed in FIXES3. K-edge-fix redraws an under-the-edge view from its
best draft (draft-K-edge.jpg) for the options listed in EDGE_FIXES, and K-pool-fix a spring-pool view from its
best draft (draft-K-pool.jpg) for the options listed in POOL_FIXES.
Also writes OUT_DIR/manifest.json: each brief's reference pictures, in the order the brief
names them, for island/gem_wave.py (file names in the job's refs folder; pick-K-main.jpg is the option's chosen
main view, copied there once it is picked, so the close views keep its tree and roots).

The briefs follow the form the island boards' briefs tested (island/briefs_island.py): what the picture is, what
each reference is for, the view, what is there from near to far, the look, the hard requirements, the size line.
All three options share each view's camera, light and fixed things (the pier on its stone footings and rock
shelves, the windmill, the spring pool, the rim's ivy and vines), so only the tree, the island's piece of it and
the roots change from option to option.
Nothing in a brief names the game, the island or anybody: the picture maker doesn't need them.
"""
import json
import os
import sys

LOOK = (
    "The finish is the references': a frame from a polished 3D animated feature film. Everything is fully "
    "modelled and lit, with real depth: bark with real grooves, foliage in full rounded masses with real leaves "
    "at their edges, stone with weight, thick soft turf. It is not a flat illustration, not a watercolour and not "
    "a drawing with outlines. The world is naturalistic (real light, stone, brass, wood, canvas, clouds) with "
    "storybook-shaped forms: believable sunlight, soft natural shadows, big calm shapes, restrained surface "
    "detail, matte or satin hand-made materials a little worn, saturated but natural colour, clear air. Trees, "
    "roots and leaves are plain wood, bark and leaf and do not glow: only the threads and their beads give off "
    "light. Not allowed anywhere: noisy fake detail, plastic or glossy toy sheen, lens flare, writing, letters or "
    "numbers, logos, watermark, border or frame."
)
NOBODY = "No people, no animals and no birds anywhere in the picture."
WIDE = "A wide 16:9 picture."
HANG = "Nothing reaches up from below: every root hangs down from the island and ends in the air."
FILM = "A finished picture for a 3D adventure game for young children, in the finish of a polished 3D animated feature film: "
WINDMILL = (
    "grey fieldstone below, weathered oak timber above, a cap of rust-red tiles, four big patched canvas sails, a "
    "wooden water wheel on its side"
)

# ---------------------------------------------------------------- the main view

MAIN_OPEN = (
    FILM + "a great tree of life as big as a mountain range, far across a sky of floating islands, seen from the "
    "rim of one island, with the tree's roots hanging under that island's edge."
)
MAIN_REFS = (
    "Reference 1 is a picture of this same world: match its finish exactly, and keep its rock, turf, ivy and "
    "bark, its roots going over the island's rim, and its fine golden threads with tiny beads of light.\n"
    "Reference 2 is another picture of it: match its finish, and keep its wooden pier (oak planks, timber posts "
    "with brass caps, a lamp post, a small crane), but show no ship and no balloon.\n"
    "Reference 3 is a third picture of it: keep its windmill on the green hill exactly (" + WINDMILL + "), match "
    "its finish and daylight, and ignore its house."
)
MAIN_VIEW = (
    "The view: we stand on a grassy headland at the rim of a large floating island and look along its edge. The "
    "rim curves away round a small cove, so we see the cove's far side side-on, about forty metres away: turf on "
    "top, the layered rock face dropping away under it, and a sea of soft clouds far below. The cloud horizon lies "
    "a little below the middle of the picture, so the upper half is open sky. Along the bottom of the picture: our "
    "headland's turf with daisies and poppies, and its rim rock hung with ivy and flowering vines."
)
MAIN_PIER = (
    "Across the cove, in the lower middle of the picture, an empty wooden pier juts out from the rim over the "
    "clouds: a square deck of dark oak planks with brass-capped posts, a lamp post and a small crane. Its legs "
    "stand on piled-stone footings on three narrow stepped shelves of rock just below the rim, with moss and ferns "
    "on the shelves. Ivy and flowering vines hang off the rim rock on both sides of the pier."
)
MAIN_HILL = (
    "Behind the cove, on the left, the island rises to a round green hill with the windmill of reference 3 on it. "
    "A few red-tiled roofs show between the hill and the pier."
)
MAIN_TREE = (
    "The right half of the sky belongs to the great tree, the farthest and by far the biggest thing in the "
    "picture. It is one single tree as big as a mountain range, many miles away, and everything else is tiny "
    "beside it: whole floating islands hang in front of its trunk and under its boughs and look like pebbles. It "
    "is pale and blue with distance, like a far mountain seen through haze, with soft bands of cloud drifting "
    "across its trunk. It stands on its own vast floating island, whose rocky underside and hanging roots fade "
    "down into the haze over the cloud sea, and its crown reaches almost to the top of the picture."
)
# No thread is described close up. A sentence that brought one thread past the viewer, "near enough that its beads
# show as small round pearls of light", came back in every first draft as a string of party bulbs across the sky,
# and it took a fix list (NO_BULBS, below) to get rid of it.
MAIN_THREADS = (
    "From its boughs, fine golden threads come down to every island in the sky, so that each island hangs from "
    "the tree by a few threads, and more threads tie island to island. The threads are as fine as spider silk and "
    "drawn tight: thin, nearly straight golden lines that never droop and are never hung in loops like strings of "
    "party lights. Tiny beads of warm light glide along them, like dew drops on a spider's thread: glints, never "
    "round lamps."
)
MAIN_LIGHT = (
    "A clear bright morning, the sun low behind our right shoulder, so the cove's far side and the hill are in "
    "warm light with soft shadows, and the far tree is softly lit through the haze."
)
MAIN_HARD = (
    "Hard requirements: (1) the great tree far off and as big as a mountain range, pale with distance, in the "
    "shape described, with whole islands like pebbles beside it; (2) the island's own piece of the tree as "
    "described; (3) the roots under the island's edge as described, among ivy and vines, every root hanging down "
    "and ending in the air; (4) the pier on stone footings on rock shelves; (5) thin tight golden threads with "
    "tiny beads of light from the great tree's boughs to the islands, none drooping; (6) the finish of a polished "
    "3D animated film, never a flat illustration; (7) no people, animals, birds, ship or writing."
)

# ---------------------------------------------------------------- the spring pool view

POOL_OPEN = (
    FILM + "the spring pool on the green hill of a floating island, and the piece of the great tree of life that "
    "grows there."
)
POOL_REFS = (
    "Reference 1 is a picture of this same island and sky: match its finish exactly, and keep its trees, its "
    "roots and its far great tree just as they are there, now seen from another place.\n"
    "Reference 2 is another picture of this world: keep its windmill exactly (" + WINDMILL + "), match its finish, "
    "and ignore its house.\n"
    "Reference 3 is a plain test render, for facts only, never for its look: it shows how the pool lies in a "
    "hollow of turf just below the hill's crest, with the windmill a little way off and lower down, a narrow "
    "channel running from the pool to the mill, and the pool's water spilling out on the left as a river."
)
# Every draft of this view still put the windmill a little above the pool, with its water running toward the pool;
# the words below and the facts render (reference 3) did not turn that round.
POOL_VIEW = (
    "The view: we stand on the grassy crest of the hill, at a child's eye height, and look down across the spring "
    "pool, which lies just below us in a hollow of turf. The pool fills the lower middle of the picture: a natural "
    "pool about ten metres across, with banks of turf, a few stones and reeds, and no wall round it. Its water is "
    "clear and wells up from deep inside the island: in the middle the surface domes and ripples gently, softly "
    "lit from deep below, and a few small beads of warm light rise through the water there. On the left the pool "
    "spills over a lip of stones as a river four or five metres wide, which runs away down the hillside in small "
    "falls. A narrow channel runs from the pool's far bank toward the windmill, which stands about twenty metres "
    "beyond the pool on the left, a little lower down. Beyond the hill on the right: open sky, the cloud sea far "
    "below, far floating islands, and the great tree of reference 1, as huge, pale and far away as it is there."
)
POOL_LIGHT = "A clear bright morning, with warm low sun from the right and soft shadows."
POOL_HARD = (
    "Hard requirements: (1) the natural spring pool in its hollow of turf, with no wall, its water welling up in "
    "the middle; (2) the river leaving the pool on the left, and the windmill beyond the pool; (3) the tree and "
    "the roots at the pool as described; (4) the golden threads with beads of light as described, thin and tight; "
    "(5) the finish of a polished 3D animated film, never a flat illustration; (6) no people, animals, birds or "
    "writing."
)

# ---------------------------------------------------------------- the under-the-edge view

EDGE_OPEN = (
    FILM + "a close view under the edge of a floating island, where a wooden pier stands on rock shelves and the "
    "roots of a great tree of life hang down among ivy and vines."
)
EDGE_REFS = (
    "Reference 1 is a picture of this same island: match its finish exactly (its light, turf, rock, bark, ivy and "
    "clouds), and keep its roots just as they are there, now seen close.\n"
    "Reference 2 is a plain test render, for facts only, never for its look: each oak leg of the pier, banded "
    "with brass, rests on a flat cap stone on a piled-stone footing about as tall as a child, and the footings "
    "sit on narrow stepped shelves of layered grey rock.\n"
    "Reference 3 is another plain test render, for facts only: the pier from the side, its square deck on timber "
    "legs with cross braces, the legs on stone footings on the stepped rock shelves under the island's grassy rim."
)
EDGE_VIEW = (
    "The view: we float in the air just off the island's edge, a little below the rim and about ten metres from "
    "the pier, and look at the island's rock face. Along the top of the picture runs the grassy rim, with the "
    "pier's dark oak deck jutting out toward us on the right, on timber legs with cross braces. Under the deck: "
    "three stepped shelves of layered grey rock, each a stride or two deep; on each shelf a piled-stone footing "
    "with a flat cap stone, and on each cap an oak leg banded with satin brass. Moss and ferns grow on the "
    "shelves. Ivy with dark leaves and vines with small pale flowers hang off the rim rock. Below the shelves the "
    "rock face drops away in layers, and far below lies the cloud sea, with one far floating island in the haze."
)
EDGE_LIGHT = "A clear bright morning: warm low sun rakes across the rock face from the right, with soft shadows."
EDGE_HARD = (
    "Hard requirements: (1) the pier's oak legs on cap stones on piled-stone footings on three stepped rock "
    "shelves; (2) the roots as described, hanging down and ending in the air; (3) ivy and flowering vines among "
    "the roots; (4) the cloud sea far below; (5) the finish of a polished 3D animated film, never a flat "
    "illustration; (6) no people, animals, birds, ship or writing."
)

OPTIONS = {
    "a": {
        "shape": (
            "Its shape: broad and spreading like an ancient oak, the crown far wider than it is tall, with long "
            "level boughs reaching out for miles to both sides, one of them toward us. Threads hang down from "
            "those boughs in long straight rows, like the threads hanging from the beam of a loom, and the far "
            "islands hang at their ends."
        ),
        "main_piece": (
            "On top of the hill, a little behind the windmill, stands the island's own piece of that tree: one "
            "huge old tree of the same kind, with the same broad spreading crown and long level boughs, as tall as "
            "the windmill and twice as wide, in brown furrowed bark, its great roots spreading over the hilltop "
            "turf."
        ),
        "main_roots": (
            "Its roots run down through the island and come out at its edge. On the cove's far side, three or "
            "four enormous roots push out of the rock face just below the turf and hang straight down into the "
            "open air: each one as thick as an old tree's trunk, far thicker than the pier's legs, twenty metres "
            "long, tapering slowly to fine ends, in the same brown furrowed bark as the tree. Ivy climbs them and "
            "vines hang beside them. One of them grips the rock right beside the pier's three shelves like a great "
            "hand, and the stone footings stand clear on their shelves. " + HANG
        ),
        "main_land": (
            "Three threads slope down out of the sky from the great tree's nearest bough into the crown of the old "
            "tree on the hill."
        ),
        "pool": (
            "On the pool's right bank stands the island's own piece of the great tree: one huge old tree, its "
            "trunk as wide as a cart is long, with brown furrowed bark and great roots like low walls spreading "
            "across the turf. Two of those roots reach round the pool like arms, so the pool lies in the hollow "
            "between them: the water wells up between the roots, and their sides dip into it, wet and mossy. Under "
            "the clear water more roots show, going down into the deep. The tree's broad crown and long level "
            "boughs fill the top right of the picture and shade part of the pool. Three golden threads come down "
            "out of the sky into its crown, thin and tight, with tiny beads of warm light gliding down them."
        ),
        "edge": (
            "Beside the shelves, an enormous root comes out of the rock face just under the turf: as thick as an "
            "old tree's trunk, far thicker than the pier's legs. It grips the rock like a hand with a few thick "
            "fingers, and then hangs straight down for twenty metres into the open air, tapering slowly to fine "
            "hanging ends. Two more such roots hang further along the rock face. Their bark is brown and furrowed "
            "like an old oak's. Ivy climbs the nearest root and a flowering vine winds round it. The stone "
            "footings stand clear on their shelves, and no root touches the pier's legs. " + HANG
        ),
    },
    "b": {
        "shape": (
            "Its shape: tall and towering like an old cedar, far taller than it is wide, a straight trunk with its "
            "boughs in clear level tiers one above another, eight or nine tiers. From the ends of every tier, "
            "threads go out and down in level rows, one row above another, like the rows of threads on a tall "
            "upright loom, and the far islands hang in rings around it, ring below ring."
        ),
        "main_piece": (
            "The island's own pieces of that tree are a ring of old trees along its rim, well spaced, each "
            "standing at the very edge: small copies of the great tree, each a straight trunk with tiers of level "
            "boughs, about as tall as the windmill. One stands close at the far right edge of the picture, on our "
            "own headland, only its trunk and lowest boughs in view, with a rope swing on a bough and a plain "
            "wooden bench beside it. Three more stand along the cove's far side, one on each side of the pier and "
            "one beyond, and the ring carries on round the island out of sight. There is no big tree on the hill."
        ),
        "main_roots": (
            "From every one of these trees, roots pour over the rim and hang down the rock face: a great many "
            "slim roots together, none thicker than an arm, side by side like a long fringe all along the "
            "island's edge, ten to fifteen metres long, with ivy and flowering vines woven through them. At the "
            "pier the fringe parts: roots drape over the three rock shelves between the stone footings and hang "
            "on below, and the footings and legs stay clear. " + HANG
        ),
        "main_land": (
            "One thread comes down out of the sky from the great tree's boughs to the top of each tree on the "
            "rim, so the island hangs from its ring of trees."
        ),
        "pool": (
            "No tree stands at the pool. Under the clear water, the pool's whole bowl is lined with slim brown "
            "roots woven together like a nest, and the water wells up through them. Along the bank their bare "
            "tops show through the turf and dip into the water like the knuckles of a hand, mossy and wet. They "
            "are the roots of the island's rim trees, come all this way under the ground to the spring. Far behind "
            "on the right, along the island's rim, stand three of the rim trees of reference 1, each a straight "
            "trunk with tiers of level boughs, and to the top of each one a golden thread comes down out of the "
            "sky, thin and tight, with tiny beads of warm light gliding down it."
        ),
        "edge": (
            "A long fringe of slim roots pours over the rim from the old tree that stands at the very edge just "
            "left of the pier (its trunk and lowest boughs show at the top left). The roots are brown, none "
            "thicker than an arm, a great many side by side, hanging ten metres and more down the rock face, "
            "with ivy and flowering vines woven through them like the threads of a cloth. They drape over the "
            "three rock shelves between the stone footings and hang on below. The footings and the pier's legs "
            "stand clear. " + HANG
        ),
    },
    "c": {
        "shape": (
            "Its shape: a great round crown above, and beneath its island a hanging mass of roots as big as the "
            "crown itself, so that it looks like a tree above its own reflection: as much tree below as above, "
            "with the long root tips trailing down into the cloud sea. Among its boughs, threads are strung "
            "straight from bough to bough in close rows, like the threads on the frame of a loom, so the crown "
            "glitters with fine gold lines, and from the boughs they run on out to the islands."
        ),
        "main_piece": (
            "On the hill, beside the windmill, stands the island's own piece of that tree, and it looks small: "
            "one young, slender tree of the same kind, a third as tall as the windmill, with pale smooth bark and "
            "a small round crown."
        ),
        "main_roots": (
            "Its roots are enormous, and the island's edge shows it. Pale smooth roots as thick as tree trunks "
            "wrap the island's rock like a woven basket: they come over the rim and cross over and under one "
            "another in a wide open lattice down the rock face, with rock, ivy and flowering vines showing "
            "through the gaps, and lower down they gather and hang in long braided tails. Under the pier the "
            "woven roots pass beneath the three rock shelves like a cradle, and the stone footings stand clear on "
            "their shelves. " + HANG
        ),
        "main_land": (
            "Three threads slope down out of the sky from the great tree's boughs to the island's rim on the "
            "cove's far side, and tie on where the great roots come over the edge."
        ),
        "pool": (
            "On the pool's right bank stands the island's own piece of the great tree, and it is small: one "
            "young, slender tree about five metres tall, with pale smooth bark and a small round crown of fresh "
            "leaves. Its roots are enormous. All round the pool they rise out of the turf as big, smooth, pale "
            "arching roots, some taller than a child, like the handles of a great basket, and the pool wells up "
            "in the middle of them, with wet moss where they dip into the water. Beyond the hill's edge on the "
            "right, one golden thread comes down out of the sky to the island's rim, thin and tight, with tiny "
            "beads of warm light gliding down it."
        ),
        "edge": (
            "Pale smooth roots as thick as tree trunks wrap the rock face like a woven basket: they come over "
            "the rim and cross over and under one another in a wide open lattice, with the grey rock, ivy and "
            "flowering vines showing through the gaps. They pass beneath the three rock shelves like a cradle, "
            "and below the shelves they gather and hang down in long braided tails. The stone footings stand "
            "clear on their shelves. " + HANG
        ),
    },
}

# ---------------------------------------------------------------- the main view, redrawn from its best draft
# A first full brief gets the layout; the misses that are left (a string of big round lights, a far tree that is
# too small, roots too thin) are then fixed one list at a time, with the best draft as reference 1.

FIX_OPEN = (
    FILM + "the finished version of an earlier draft: a great tree of life far across a sky of floating islands, "
    "seen from the rim of one island, with the tree's roots hanging under that island's edge."
)
FIX_REFS = (
    "Reference 1 is the earlier draft of this picture. Keep its view, its layout and everything in it just as it "
    "is (the grassy headland with its flowers, the wooden pier with its lamp post and crane on stone footings on "
    "rock shelves, the windmill on its hill, the roofs, the trees, the far islands and the great tree), and make "
    "only the changes listed below.\n"
    "Reference 2 is a finished picture of this same world: match its finish, its light and its richness (its "
    "bark, turf, rock, ivy and clouds), and draw the golden threads the way it does: hair-thin lines with beads "
    "of light so tiny they are only glints."
)
FIX_LIGHT = "A clear bright morning: a blue sky, white clouds, warm sunlight from the right, soft shadows."
FIX_HARD = (
    "Hard requirements: (1) every change in the list is made; (2) no string of big round lights anywhere, and no "
    "thread with beads like lamps or bulbs; (3) the great tree as described, the biggest thing in the picture; "
    "(4) the pier still on its stone footings on rock shelves; (5) every root hangs down and ends in the air; "
    "(6) the finish of a polished 3D animated film, never a flat illustration; (7) no people, animals, birds, "
    "ship or writing."
)
NO_BULBS = (
    "Take away the string of big round lights that crosses the top of the picture, completely. Nothing crosses "
    "that part of the sky but clouds. No thread anywhere carries big round lights like lamps or bulbs."
)
FIXES = {
    "a": [
        NO_BULBS,
        "The golden threads stay where they are: the straight threads that hang from the great tree's boughs "
        "with the far islands at their ends, and the three threads from the crown of the old tree on the hill to "
        "the great tree's nearest bough. Every one of them is hair-thin and tight, with tiny glinting beads, as "
        "in reference 2.",
        "The roots under the island's edge become much bigger. Under the pier's rock shelves and along the rock "
        "face on both sides of them, four enormous roots push out of the rock just below the turf and hang "
        "straight down into the open air: each one as thick as an old tree's trunk, far thicker than the pier's "
        "legs, twenty metres long, tapering slowly to fine ends, in the same brown furrowed bark as the old tree. "
        "Ivy climbs them and flowering vines hang beside them. They are the biggest things on the rock face. The "
        "thick root that comes over the turf beside the pier stays, and the stone footings stand clear on their "
        "shelves. " + HANG,
        "The great tree keeps its place and its shape: broad and spreading like an ancient oak, its long level "
        "boughs reaching out of the picture. Make it read as even bigger and farther away: a soft blue haze over "
        "its trunk and its island, bands of cloud drifting across its trunk, and its island's rocky underside and "
        "hanging roots fading down into the mist over the cloud sea.",
    ],
    "b": [
        NO_BULBS,
        "Tidy the golden threads. Exactly one thread comes down out of the sky to the top of each tree on the "
        "island's rim (the near tree with the swing, and the trees across the cove), each one running nearly "
        "straight, up and away to the great tree's boughs. Take away every other thread that crosses the near "
        "sky. Far off, fine threads hang from the ends of the great tree's tiers to the small islands round it, "
        "and tie island to island. Every thread is hair-thin and tight, with tiny glinting beads, as in "
        "reference 2.",
        "The great tree becomes far bigger and taller, three times as tall as in the draft: its trunk rises out "
        "of the haze on the cloud sea, and its top reaches the top of the picture. It stays tall and narrow like "
        "an old cedar, with eight or nine clear level tiers of boughs one above another. The far islands hang "
        "round it in rings, ring below ring, on threads from the ends of the tiers, and they look like pebbles "
        "beside it. A soft blue haze and bands of cloud across its trunk show how far away and how big it is.",
        "The roots: from every tree on the rim, a great many slim brown roots pour over the edge and hang down "
        "the rock face side by side, like one long fringe all along the island's edge, ten to fifteen metres "
        "long, none thicker than an arm, with ivy and flowering vines woven through them. At the pier the fringe "
        "drapes over the rock shelves between the stone footings and hangs on below. The footings and the pier's "
        "legs stay clear. " + HANG,
        "Show less of the near tree on the right: its trunk stands at the very right edge of the picture, with "
        "one low bough that carries the rope swing, and the bench beside it. Its other boughs are out of the "
        "picture, so the sky round the great tree is open.",
    ],
    "c": [
        NO_BULBS,
        "The great tree keeps its round crown and the fine golden threads strung from bough to bough inside it, "
        "like the threads on the frame of a loom. Beneath its island, its roots become a hanging mass as big as "
        "the crown itself, so that it looks like a tree above its own reflection: as much tree below as above, "
        "with long root tips trailing down into the cloud sea. A soft blue haze and a band of cloud across its "
        "trunk show how far away and how big it is.",
        "The golden threads: three threads run from the great tree's boughs to our island's rim beside the pier, "
        "and tie on where the pale roots come over the edge. More threads run from its boughs to each far "
        "island. Every thread is hair-thin and tight, with tiny glinting beads, as in reference 2.",
        "Our island's roots stay as they are: the young slender tree by the windmill, and the pale smooth roots "
        "as thick as tree trunks that come over the rim and wrap the rock under the pier like a woven basket. "
        "Below the pier's rock shelves the woven roots gather and hang down in long braided tails into the open "
        "air. " + HANG,
        "The light: the clouds are white and the sky is blue all the way across, with no golden glow.",
    ],
}
FIX_PICS = ["draft-{k}-main.jpg", "ref-1-rim-tree-look.png"]

# A second list, for the draft the first list made (draft2-K-main.jpg): what was still off after it.
FIXES2 = {
    "a": [
        "The three golden threads at the left now end behind the windmill. Move their left ends: they pass above "
        "the windmill's cap, clear of its sails, and tie on in the crown of the big old tree on the hill at the "
        "left. No thread touches the windmill.",
        "Add two more hanging roots under the island's edge: one out of the rock face just left of the pier's "
        "stone steps, and one from under the rock shelf at the pier's far corner. Each is as thick as the old "
        "tree's trunk, in the same brown furrowed bark, and hangs straight down for fifteen metres into the open "
        "air, tapering to fine ends, with ivy climbing it. The two thick roots that are already there stay as "
        "they are. " + HANG,
    ],
    "b": [
        "The small things that hang from the great tree's boughs now look like lanterns. Turn each one into a "
        "floating island: wider than it is tall, with a flat top of green turf that carries tiny trees and a few "
        "tiny roofs, and rough grey rock beneath that tapers to a point. Hang them in a level ring round each "
        "tier of boughs, each on one long straight hair-thin thread from the end of a bough, and tie neighbouring "
        "islands to one another with fine threads.",
        "Give the great tree its own floating island. At the foot of its trunk lies a broad island of turf and "
        "grey rock, which its flared roots grip. The island floats above the cloud sea, with hazy open air "
        "between its rocky underside and the cloud, and long fine roots hang beneath it and end in the air. The "
        "tree does not rise out of the cloud.",
        "Take away the long thread that crosses the sky from the upper left corner. The threads that stay: one "
        "from the great tree's boughs to the top of each tree on our island's rim, and the fine threads among "
        "the far islands. Every one is hair-thin, with beads that are only tiny glints.",
    ],
    "c": [
        "Beneath the great tree's island the hanging roots become far longer and fuller: one huge tapering beard "
        "of roots, as wide as the island where it starts, hanging down as far as the crown is tall, so that the "
        "tree has as much below its island as above it. The root tips trail down into the top of the cloud sea.",
        "The great tree's wood becomes pale: its trunk, its boughs and its hanging roots are smooth and pale "
        "silver-grey, like an old beech's, the same pale wood as the roots that wrap the rock on our island. Its "
        "leaves stay green.",
        "The three strings of light that leave the great tree at the upper right are too bright, like party "
        "lights. Make their beads tiny glints, and fewer, on hair-thin threads, as in reference 2. Keep the fans "
        "of fine threads strung from bough to bough inside the crown just as they are.",
    ],
}
FIX2_PICS = ["draft2-{k}-main.jpg", "ref-1-rim-tree-look.png"]

# A third short round, only where the second redraw still had one thing wrong.
FIXES3 = {
    "b": [
        "The big tree at the right edge has a long bough that crosses the top of the picture and covers the top of "
        "the great tree. Cut that bough short: it ends well to the right of the great tree, and no leaf of the near "
        "tree covers any part of the great tree. The great tree's whole crown then stands clear against the blue "
        "sky, up to its topmost tier of boughs near the top of the picture. The near tree's trunk, its short bough "
        "with the rope swing, and the bench stay just as they are, and the thread that runs to the near tree ends "
        "in its leaves at the right edge of the picture.",
    ],
}
FIX3_PICS = ["draft3-{k}-main.jpg", "ref-1-rim-tree-look.png"]

# The same way of working for an under-the-edge view: its best draft as reference 1, a short list of changes.
EDGE_FIX_OPEN = (
    FILM + "the finished version of an earlier draft: a close view under the edge of a floating island, where a "
    "wooden pier stands on rock shelves and the roots of a great tree of life hang down among ivy and vines."
)
EDGE_FIX_REFS = (
    "Reference 1 is the earlier draft of this picture. Keep its view, its layout, its light and everything in it "
    "just as it is (the tree on the grassy rim, the roots and the ivy down the rock face, the pier on its oak "
    "legs, the piled-stone footings on the stepped rock shelves, the ferns and the cloud sea), and make only the "
    "changes listed below.\n"
    "Reference 2 is another picture of this same island: match its finish and its richness (its bark, turf, rock, "
    "ivy and clouds)."
)
EDGE_FIX_HARD = (
    "Hard requirements: (1) every change in the list is made; (2) the pier's oak legs still on cap stones on "
    "piled-stone footings on stepped rock shelves; (3) every root hangs down and ends in the air; (4) the finish "
    "of a polished 3D animated film, never a flat illustration; (5) no people, animals, birds, ship or writing."
)
EDGE_FIXES = {
    "b": [
        "Carry the fringe of slim roots on to the right, along the pier's rock shelves. From the front lip of each "
        "shelf, in the gaps between the stone footings, slim brown roots and ivy hang down like a curtain of "
        "cords, two to four metres long, with small pale flowers among them. No root touches or covers a stone "
        "footing or an oak leg.",
        "The two longest root strands at the left now run out of the bottom of the picture. Shorten them so that "
        "each ends in the open air, in fine tips, well above the bottom edge.",
        "At the far left a rocky peak and blue hills stand on the horizon. Take them away and put one small "
        "floating island there instead, far off in the haze: flat turf on top, rock tapering to a point beneath, "
        "open sky all round it and the cloud sea below it.",
    ],
}
EDGE_FIX_PICS = ["draft-{k}-edge.jpg", "pick-{k}-main.jpg"]

# And for a spring-pool view: its best draft as reference 1, the option's main view as reference 2.
POOL_FIX_OPEN = (
    FILM + "the finished version of an earlier draft: a view across a spring pool on the grassy hilltop of a "
    "floating island, with a windmill beyond the pool and a great tree of life far off across the cloud sea."
)
POOL_FIX_REFS = (
    "Reference 1 is the earlier draft of this picture. Keep its view, its layout, its light and everything in it "
    "just as it is (the pool with the water welling up in its middle, its banks and stones, the river spilling "
    "away on the left, the windmill, the turf and the flowers, the trees and the roots), and make only the "
    "changes listed below.\n"
    "Reference 2 is this same island seen from its rim. It shows how the far great tree and the threads look: "
    "each thread a fine, gently curved line with tiny beads of warm light spaced along it."
)
POOL_FIX_HARD = (
    "Hard requirements: (1) every change in the list is made; (2) every thread starts in the far great tree's "
    "boughs and ends in a tree or a root on this island, never in the open air; (3) no beam, ray, sparkle, star "
    "or glow of light anywhere but the threads' tiny beads and the soft light deep in the pool; (4) the finish of "
    "a polished 3D animated film, never a flat illustration; (5) no people, animals, birds, ship or writing."
)
POOL_FIXES = {
    "a": [
        "Three short strings of light hang straight down inside the big tree's crown and end in the air. Take all "
        "three away.",
        "Draw two fine threads instead. Each starts in the crown of the far great tree at the right, rises across "
        "the sky in one long gentle curve and ends among the leaves of the big tree's boughs at the upper right. "
        "Tiny beads of warm light sit along each thread, far apart.",
        "The far great tree at the right is now a pale shape standing in the cloud. Draw it as in reference 2, "
        "small and far off but clear: a broad spreading tree on its own floating island, with turf on top, rock "
        "tapering beneath and roots hanging under it, open air between that island and the cloud sea, and three or "
        "four small islands hanging from its long level boughs on fine straight threads. No hills or land on the "
        "horizon: only cloud and sky.",
    ],
    "b": [
        "Three bright straight lines of light stand above the three trees on the knoll and run up out of the "
        "picture. Take all three away, with their glints.",
        "Draw three fine threads instead. Each starts among the boughs of the far great tree at the right, "
        "crosses the sky in a gentle sagging curve and ends at the very top of one of the three trees on the "
        "knoll, one thread to each tree. Tiny beads of warm light sit along each thread, far apart. The threads "
        "are thin and quiet, never bright beams.",
    ],
    "c": [
        "One thread comes down from the top right corner of the picture to the young tree's roots. Move its far "
        "end: the thread now starts in the crown of the far great tree at the right, crosses the sky in one gentle "
        "sagging curve and ends at the young tree's pale roots, where it ends now. Nothing comes from the top "
        "right corner any more. The thread stays fine, with tiny beads of warm light far apart.",
    ],
}
POOL_FIX_PICS = ["draft-{k}-pool.jpg", "pick-{k}-main.jpg"]


def pool_fix_brief(changes):
    numbered = "\n".join(f"{i}. {c}" for i, c in enumerate(changes, 1))
    return [POOL_FIX_OPEN, POOL_FIX_REFS, "The changes:\n" + numbered, LOOK, NOBODY, POOL_FIX_HARD, WIDE]


def fix_brief(changes):
    numbered = "\n".join(f"{i}. {c}" for i, c in enumerate(changes, 1))
    return [FIX_OPEN, FIX_REFS, "The changes:\n" + numbered, FIX_LIGHT, LOOK, NOBODY, FIX_HARD, WIDE]


def edge_fix_brief(changes):
    numbered = "\n".join(f"{i}. {c}" for i, c in enumerate(changes, 1))
    return [EDGE_FIX_OPEN, EDGE_FIX_REFS, "The changes:\n" + numbered, LOOK, NOBODY, EDGE_FIX_HARD, WIDE]


# Reference pictures, in the order each brief names them (file names in the job's refs folder).
MAIN_PICS = ["ref-1-rim-tree-look.png", "ref-2-pier-and-windmill.jpg", "ref-4-windmill-hill.png"]
POOL_PICS = ["pick-{k}-main.jpg", "ref-4-windmill-hill.png", "ref-5-pool-facts.jpg"]
EDGE_PICS = ["pick-{k}-main.jpg", "ref-3-pier-footings.jpg", "ref-6-pier-side-facts.jpg"]


def main_brief(o):
    return [
        MAIN_OPEN, MAIN_REFS, MAIN_VIEW, MAIN_PIER, MAIN_HILL,
        MAIN_TREE + " " + o["shape"],
        MAIN_THREADS + " " + o["main_land"],
        o["main_piece"], o["main_roots"],
        MAIN_LIGHT, LOOK, NOBODY, MAIN_HARD, WIDE,
    ]


def pool_brief(o):
    return [POOL_OPEN, POOL_REFS, POOL_VIEW, o["pool"], POOL_LIGHT, LOOK, NOBODY, POOL_HARD, WIDE]


def edge_brief(o):
    return [EDGE_OPEN, EDGE_REFS, EDGE_VIEW, o["edge"], EDGE_LIGHT, LOOK, NOBODY, EDGE_HARD, WIDE]


def main():
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    manifest = {}
    for key, o in OPTIONS.items():
        made = {
            key + "-main": (main_brief(o), MAIN_PICS),
            key + "-pool": (pool_brief(o), POOL_PICS),
            key + "-edge": (edge_brief(o), EDGE_PICS),
            key + "-main-fix": (fix_brief(FIXES[key]), FIX_PICS),
            key + "-main-fix2": (fix_brief(FIXES2[key]), FIX2_PICS),
        }
        if key in FIXES3:
            made[key + "-main-fix3"] = (fix_brief(FIXES3[key]), FIX3_PICS)
        if key in EDGE_FIXES:
            made[key + "-edge-fix"] = (edge_fix_brief(EDGE_FIXES[key]), EDGE_FIX_PICS)
        if key in POOL_FIXES:
            made[key + "-pool-fix"] = (pool_fix_brief(POOL_FIXES[key]), POOL_FIX_PICS)
        for name, (parts, pics) in made.items():
            text = "\n\n".join(parts) + "\n"
            with open(os.path.join(out, name + ".concept.txt"), "w") as f:
                f.write(text)
            manifest[name] = [p.format(k=key) for p in pics]
            print(name, len(text.split()), "words")
    with open(os.path.join(out, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)


if __name__ == "__main__":
    main()
