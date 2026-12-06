#!/usr/bin/env python3
"""Write the picture briefs for the windmill and the new sky-ferry (look checkpoint 1, the user's changes of
2026-12-06), and for the two style frames redrawn with them.

  python3 tools/look/turnarounds/briefs_mill_ferry.py OUT_DIR

The user's words behind them (docs/decisions.md, 2026-12-06):
- the windmill: "I want the windmill to be a little bit more grandiose. It needs to have water, and the water will
  overflow over the archipelago and fall into the openness. So basically, like a windmill and watermill in one",
  then "E's Big mill, D's fall" and "The water source is magical and bubbles up from within the island";
- the ferry: "I also think we need to make the Sky ferry cooler looking, something that would fit the world",
  then "Im thinking C1 / We can always change the camera angle or hide anything that gets in the way of the shot,
  we have full control. / We could also raise the ballon up and back some so the view is unobstructed".

How the spring's magic looks is Claude's suggestion (marked so on every board). One plain-text brief per picture,
named PIECE.KIND.txt; each says which reference picture is which, and the caller attaches them in that order
(Gemini's image tool takes at most three).
"""
import os
import sys

LOOK = (
    "The look is Aetherwild's: a naturalistic world (real light, stone, brass, wool, wood, clouds) with "
    "storybook-shaped forms, in the finish of a polished 3D animated feature film: physically believable light, "
    "soft natural shadows, big calm shapes and restrained surface detail. Materials are matte or satin and look "
    "hand-made and a little worn: weathered oak, lichened fieldstone, patched canvas, rope, aged satin brass. Not "
    "allowed anywhere: noisy fake detail or clutter, plastic or glossy toy sheen, lens flare, any writing, letters "
    "or numbers, logos, watermark, border or frame."
)
PLATE = (
    "Background: one perfectly uniform light grey, #DCDCDC, right up to the silhouette: no gradient, vignette, "
    "floor, horizon, halo or cast shadow. Soft even studio light from the front. No text, letters, numbers, "
    "labels, arrows, colour swatches, grid lines, frames or watermark anywhere."
)

# ---------------------------------------------------------------------------------------------- the windmill
MILL = (
    "the Crooked Windmill of Highwind Haven, a windmill and a watermill in one, grand and tall: a round tower whose "
    "lower half is thick, rough grey fieldstone with lichen and a low arched wooden door, and whose upper half is "
    "weathered oak timber framing and planks, with small arched windows; on top a cap of rust-red clay tiles with a "
    "small brass finial; four big lattice sails of weathered wood with patched cream canvas, on a brass hub with a "
    "brass-banded wooden windshaft; the whole tower leans very slightly. On one side of the tower a big wooden "
    "overshot water wheel, about as tall as the stone half of the tower, with wooden spokes and buckets and brass "
    "fittings and hub, set on a stone pier, its axle going into the tower. A wooden flume on a timber trestle brings "
    "water onto the top of the wheel; the water spills from the buckets at the bottom into a channel with stone "
    "walls and oak edging held by brass brackets, which runs away downhill. On the other side of the tower a timber "
    "work scaffold with a ladder and plank platforms stands against the tower up to the timber half"
)
# Claude's suggestion for how the magic looks (the user: "The water source is magical and bubbles up from within
# the island"). A: beads of light rise with the water (the plan's threads "carry wind, water and power as countable
# beads of light"); B: a plain glow from deep below, no beads.
SPRING = {
    "a": (
        "the spring: on the hilltop just behind and above the water wheel, a round basin about three metres across, "
        "ringed with old mossy fieldstones and a low rim of aged brass. In it clear water wells up from deep inside "
        "the island and bubbles gently at the middle. The water in the basin is lit softly from far below with a "
        "pale gold and sky-blue light, and small round beads of soft light, the size of marbles, rise slowly "
        "through the water with the bubbles and fade as they reach the surface. The basin overflows on its lower "
        "side into the wooden flume that carries the water onto the top of the wheel. The light is gentle and "
        "calm, like sunlight seen up through deep water: no sparkles, no rays, no fire"
    ),
    "b": (
        "the spring: on the hilltop just behind and above the water wheel, a round basin about three metres across, "
        "ringed with old mossy fieldstones and a low rim of aged brass. In it clear water wells up from deep inside "
        "the island and bubbles gently at the middle, where it is lit from far below by a soft, calm pale-blue "
        "glow, as if the light came up from the heart of the island; there are no beads or specks of light, only "
        "the glow and the bubbles. The basin overflows on its lower side into the wooden flume that carries the "
        "water onto the top of the wheel. No sparkles, no rays, no fire"
    ),
}


def mill_hero():
    """The design picture for the modellers. References: 1 E (the big mill the user picked), 2 D (the island and
    the fall the user picked)."""
    return f"""A design picture of a building for a 3D animated game for young children: the whole windmill, alone, standing on a round, cut-out piece of its own grassy hilltop. It is the modelling reference for the windmill, so every part must be clear and solid.

Reference 1 is the windmill the game's owner picked: keep its tall shape, its stone lower half and timber upper half, its tiled cap, its four patched lattice sails, its big water wheel on a stone pier with the flume above it, its scaffold and ladder, and its channel. Reference 2 shows the same kind of mill on its floating island, with the water running across the island and over its edge; use it only for how the water leaves the mill in a channel.

The windmill: {MILL}.
And {SPRING['a']}.

View: from the front-right quarter, from a little above the ground, so the arched door, the water wheel and the spring on the hilltop behind it, the flume, the channel and the scaffold all show; the sails turned so that none of them hides the wheel. The piece of hilltop it stands on is a round slab of grass and earth with a clean, plain cut edge showing a little soil and rock, and the channel runs off its edge. The picture is wide: the whole mill fits, from the bottom of the slab to the tip of the highest sail, with a clear margin of plain grey all round.

{PLATE}

{LOOK}
"""


MILL_VIEWS = {
    "front": ("seen from STRAIGHT IN FRONT, flat on: the arched door faces the viewer, the water wheel stands at "
              "picture-right seen edge-on, the scaffold at picture-left seen edge-on; the sails face the viewer"),
    "wheel": ("seen from the WHEEL SIDE, flat on: the whole water wheel faces the viewer, with the flume coming "
              "over its top from the spring and the channel leaving from its foot; the door is at picture-left, "
              "seen edge-on; the sails are seen edge-on"),
    "back": ("seen from STRAIGHT BEHIND, flat on: the back of the tower and the back of the sails; the water wheel "
             "at picture-left and the scaffold at picture-right, each seen edge-on; the spring on the hilltop "
             "behind the wheel"),
    "scaffold": ("seen from the SCAFFOLD SIDE, flat on: the timber scaffold with its ladder and plank platforms "
                 "faces the viewer against the tower; the door is at picture-right, seen edge-on; the sails are "
                 "seen edge-on"),
}


def mill_view(view):
    """One flat view. References: 1 the picked design picture (mill.hero), 2 E."""
    desc = MILL_VIEWS[view]
    return f"""A design picture of a building for a 3D animated game for young children: the windmill, {desc}. It is one of the flat views of the windmill's modelling reference, so it must agree with the other views exactly.

Reference 1 is the finished design picture of this windmill, seen from its front-right quarter. Reference 2 is the painting it was made from. Draw exactly this windmill: the same tower, stone, timber, cap, sails, water wheel, flume, spring, channel, scaffold and ladder, in the same proportions.

The windmill: {MILL}.

View: the windmill, alone, standing on its round slab of grassy hilltop, {desc}. Drawn with no perspective at all, as if with a very long lens, the camera level with the middle of the tower, so the far side lies exactly behind the near side. A clear margin of plain grey all round.

{PLATE}

{LOOK}
"""


def mill_spring(option):
    """A close view of the spring, in daylight on the hilltop. References: 1 the picked design picture, 2 E."""
    return f"""A concept painting for a 3D animated game for young children: a close view of the magic spring beside the windmill, on the grassy hilltop of a floating island, at mid-morning in soft sunlight.

Reference 1 is the design picture of this windmill with its spring. Reference 2 is the painting it was made from. Keep the same mill, water wheel, flume, stone, wood and brass, in the same look.

The subject, in the middle of the picture: {SPRING[option]}.

Which way the water goes matters most: no water falls or pours into the basin from anywhere; the water only wells up from below, in the middle of the basin. On the basin's far side there is one notch in the brass rim, and the water spills out through it into the wooden flume, which runs away from the viewer on its timber trestle to the top of the big wooden water wheel in the middle distance, where the water falls onto the wheel. Behind, a little out of focus, the stone foot of the windmill and its sails. Grass and a few small wild flowers round the basin.

View: from the hillside behind the basin, a little above it, looking past the basin toward the mill, close enough that the water, the bubbles and the light in it fill the lower middle of the picture. No people, no animals.

{LOOK}
"""


def mill_spring_close(option):
    """The spring's water alone, filling the picture (no flume in view, so nothing seems to pour in).
    References: 1 the picked design picture, 2 the first spring painting (for the basin and the light)."""
    return f"""A concept painting for a 3D animated game for young children: a close view of a magic spring on the grassy hilltop of a floating island, at mid-morning in soft sunlight.

Reference 1 is the design picture of the windmill with this spring; reference 2 is an earlier painting of the same spring. Keep the same basin, stones, brass rim and look.

The subject, filling most of the picture: {SPRING[option]}.

The water only wells up from below, in the middle of the basin: nothing falls or pours into it from anywhere, and there is no pipe, trough or flume above it. At the far side of the basin there is one notch in the brass rim, and the water spills out through it, away from the viewer, and drops out of sight behind the rim.

View: from just outside the basin's near rim, a little above it, looking down into the water, so the welling water, the bubbles and the light in it fill the middle of the picture; behind the basin only a little of the grassy hilltop and the sky with clouds far below. No windmill, no wheel, no people, no animals.

{LOOK}
"""


def mill_wheel():
    """The water wheel close up, flat on, on grey. References: 1 the picked design picture, 2 E."""
    return f"""A design picture for a 3D animated game for young children: the windmill's big water wheel, alone, seen flat from the side, with the end of the wooden flume above it and the start of the stone channel below it. It is the modelling and surface reference for the wheel.

Reference 1 is the finished design picture of this windmill; reference 2 is the painting it was made from. Draw exactly this wheel.

The wheel: a big wooden overshot water wheel on its stone pier: two wooden rims joined by many wooden buckets round the edge, wooden spokes, a brass-banded hub and a brass axle cap, brass brackets and bolts, the wood weathered and dark where the water runs; water falls from the end of the flume into the topmost buckets and pours out of the lowest ones into the channel below.

Drawn with no perspective, the camera level with the hub. A clear margin of plain grey all round.

{PLATE}

{LOOK}
"""


def mill_island():
    """The water's whole path: D redrawn with the big mill. References: 1 D, 2 the picked design picture."""
    return f"""Repaint reference 1 as the same painting: the same floating island seen from the open sky, the same camera, light, clouds, far islands and rainbow, the same houses, trees, paths, little bridge, stone channel and the same one long waterfall pouring over the island's edge into the clouds far below. Change only the windmill and where its water comes from:

1. The windmill becomes the one in reference 2, the windmill's finished design: {MILL}. It stands where the windmill stands in reference 1, on the top of the island, big and grand, clearly the largest building on the island.
2. Where its water comes from: {SPRING['a']}. The basin shows on the hilltop beside the mill, its soft light clear even at this distance.
3. The water's way: from the spring onto the wheel, from the wheel into the stone channel, along the channel across the whole island, under the little bridge, and over the edge in the one long waterfall, as in reference 1.

No people, no text, no letters.

{LOOK}
"""


# ---------------------------------------------------------------------------------------------- the ferry
FERRY = (
    "Captain Gale's sky-ferry, a small sky galleon of warm weathered oak planks with brass bands, about 14 m long "
    "and 5 m wide: a tubby, round-bellied hull with a rail all round its deck, capped with brass; a walkable main "
    "deck of planks; at the stern a raised deck with the ship's wheel on a post, reached by a flight of wooden steps "
    "on the ferry's right-hand side; under the raised deck a small cabin with an arched wooden door with a round "
    "window in it, a brass lantern beside the door and small lit windows; rope-handled crates and a coil of rope on "
    "the deck; a brass horn on its own post near the steps. At the bow a brass figurehead shaped like a bird with "
    "gear-toothed wings. Two long timber outriggers stick out from the sides, one at each side, each ending in a "
    "big spinning brass rotor with six blades; translucent glass-and-brass fins like a fish's stand out from the "
    "hull near the stern and under it. Pipes, gears and brass fittings show along the hull's sides. Above it all a "
    "big round cloth balloon, cream canvas sewn from many patches in cream, tan and pale orange, held in a rope net, "
    "with a riveted brass band round its middle; ropes from the net come down to brass hoops on the rail. The "
    "balloon is raised high and set well back over the stern, so that from the main deck the open sky overhead and "
    "ahead is clear; its ropes rise steeply from the rail at the stern half of the ferry"
)


def ferry_hero():
    """The design picture for the modellers. References: 1 C1 (the user's pick), 2 the old ferry's outside view
    (for the deck's layout the game needs), 3 the old ferry's top view."""
    return f"""A design picture of a vehicle for a 3D animated game for young children: the whole sky-ferry seen from outside. It is the modelling reference for the ferry's outside, so every part must be clear and solid.

Reference 1 is the sky-ferry the game's owner picked: keep its hull, brass, pipes and gears, its gear-winged bird figurehead, its two outriggers with spinning brass rotors, its fins, its patched balloon in a rope net with its brass band, its raised stern deck with the wheel, its steps, cabin door, round window and lantern. Change one thing: the balloon is raised higher and set further back, over the stern, so the sky above the main deck is open. Reference 2 is an older design of the same ferry's deck: keep its deck layout (the steps up to the raised deck on the right-hand side, the cabin under it, the horn on its post, the crates and the rope). Reference 3 is that older design seen from above.

The ferry: {FERRY}.

View: the whole ferry, alone, seen from outside from its front-right quarter (the bow toward picture-right, the right-hand side of the hull facing the viewer), from a little above the rail so that the main deck, the steps, the cabin front and the raised deck are seen, and the gap of open sky between the deck and the raised balloon shows clearly. The picture is wide: the whole ferry fits in it from the bottom of the lowest fin to the top of the balloon, with a clear margin of plain grey all round. The rotors are still, so their blades are sharp.

{PLATE.replace('Background:', 'Background (the ferry hangs in it with no clouds, sky, stand or people):')}

{LOOK}
"""


# ---------------------------------------------------------------------------------------------- the style frames
def frame_ferry():
    """The ferry at dawn, redrawn with the new ferry. References: 1 the approved dawn style frame (its layout),
    2 C1, 3 the new ferry's design picture."""
    return f"""Repaint reference 1 as the same painting at the same moment of dawn: the same warm painterly 3D style and light, the same low sun at the horizon, the same sea of clouds and floating islands, the same child at the rail in front at picture-left with the little thread-and-brass companion floating beside them, the same captain at the ship's wheel on the raised deck at picture-right. Change the ship, and open up the sky:

1. The ship is now the sky galleon of references 2 and 3, seen from its own main deck: the same oak deck and brass-capped rail, the raised stern deck with the wheel, the wooden steps up to it, the cabin's arched door with its round window and the lantern beside it, the crates and the coil of rope, the brass horn on its post. There is no mast and no sail. The ferry's big patched balloon is raised high and set well back over the stern: only its lower curve and its net show at the top-right corner of the picture, with its ropes rising steeply from the rail at the stern. The spinning brass rotor on its outrigger shows past the rail on the left-hand side; a glass-and-brass fin shows at the stern.
2. The sky over the deck is open, and the glowing threads of light are clear in it: several threads of soft gold light run across the sky above and between the floating islands, high over the deck as well as far off; most are taut and bright, a few hang slack and dim. They are the clearest thing in the sky after the sun.
3. The captain keeps both hands on the wheel and tips her chin up toward the threads overhead; the child and the companion look up at them too.

Keep everything else as it is in reference 1. No text, no letters.

{LOOK}
"""


def frame_roost():
    """The roost by day with the new windmill. References: 1 the approved roost style frame, 2 the windmill's
    design picture, 3 the water's path (the island from the sky)."""
    return f"""Repaint reference 1 as the same painting: the same scene, camera, light and style, with every person, toy, post, perch, plank, stone, sign, chalkboard (with its chalk marks and its number exactly as they are), lantern, path, wall, flower and cloud exactly where they are and as they are. Change only the hill in the upper-left background:

1. The small windmill on the hilltop at the upper left is replaced by the grand windmill of reference 2, the same mill on the same hilltop, set a little further back, so it stands taller than before but still small beside the roost in front: {MILL}. Its water wheel is on the side facing picture-right. The small fence beside the old windmill is gone; the scaffold stands against the mill's left side.
2. Its water, as in reference 3: a soft gold-and-blue glow on the hilltop just behind the wheel where the spring wells up, the water pouring from a flume onto the wheel, then running in a stone channel down the right shoulder of the hill and over the island's edge just right of the hill, in one long, thin waterfall that drops into the clouds, seen in the gap between the hill and the roost's left post, behind the cottage.

The roost, the toys on it, the children, the companion and the chalkboard stay the subject and stay unchanged. No new text, letters or numbers.

{LOOK}
"""


BRIEFS = {
    "mill.hero": mill_hero,
    "mill.wheel": mill_wheel,
    "mill.island": mill_island,
    "mill.spring-a": lambda: mill_spring("a"),
    "mill.spring-b": lambda: mill_spring("b"),
    "mill.spring-close-a": lambda: mill_spring_close("a"),
    "mill.spring-close-b": lambda: mill_spring_close("b"),
    "ferry2.hero": ferry_hero,
    "frame.ferry-dawn": frame_ferry,
    "frame.roost-day": frame_roost,
}
for _v in MILL_VIEWS:
    BRIEFS[f"mill.{_v}"] = (lambda v=_v: mill_view(v))

# ---------------------------------------------------------------------------------------------- "change only this" edits
EDITS = {
    # of mill/hero-a-2 (the picked mill): the spring feeds the flume, and its magic shows
    "mill.hero-fix": (
        "Reference 1 is a finished design picture of a windmill. Make the same picture again with exactly the same "
        "windmill, camera, light, grey background and slab of hilltop, and change only the spring and the way its "
        "water reaches the wheel:\n\n"
        "1. Move the round spring basin (the ring of mossy stones with a brass rim) from the front-left of the slab "
        "to a raised grassy mound just behind and to the left of the water wheel, so that the basin's brass rim is "
        "level with the top of the wheel.\n"
        "2. The wooden flume on its timber trestle now starts at a notch in the basin's rim and carries the water "
        "straight from the basin onto the top of the wheel. No other water comes out of the basin. The water falls "
        "from the wheel's lowest buckets into the stone channel, which runs to the slab's edge and pours off it, as "
        "now.\n"
        "3. The spring's magic: in the basin clear water wells up from deep inside the island and bubbles gently at "
        "the middle; it is lit softly from far below with a pale gold and sky-blue light, and small round beads of "
        "soft light, the size of marbles, rise slowly through the water and fade as they reach the surface. Gentle "
        "and calm, like sunlight seen up through deep water: no sparkles, no rays, no jets or droplets in the air.\n\n"
        "Keep everything else exactly as it is: the tower, its stone and timber, the cap, the four sails, the wheel, "
        "the scaffold and ladder, the channel and the slab. No text, letters or numbers."
    ),
    # of ferry2/hero-a-1 (the picked ferry): the balloon as big as the user's pick, still up and back
    "ferry2.hero-big": (
        "Reference 1 is a finished design picture of a sky-ferry. Make the same picture again with exactly the same "
        "ferry, camera, light and grey background, and change only the balloon: make it as big as the balloon in "
        "reference 2 (the design the game's owner picked), so that its length is about two thirds of the hull's "
        "length, and keep it as high and as far back as it is now: its lowest point stays high above the raised "
        "stern deck, its front edge no further forward than the front of the cabin, so the sky above the main deck "
        "stays open. Keep its patched cream, tan and pale-orange canvas, its rope net and its riveted brass band, "
        "with its ropes coming down to brass hoops on the rail at the stern half of the ferry. If the bigger "
        "balloon would reach past the top of the picture, make the whole picture a little smaller in the frame so "
        "the whole ferry still fits, with a clear margin of grey all round. Keep everything else exactly as it is. "
        "No text, letters or numbers."
    ),
    # of the upper-left part of the approved roost-by-day frame (x 0-640, y 0-360 of 1920x1080, enlarged): only the
    # windmill on the hilltop changes; the part is put back onto the frame with a mask, so the rest stays as it was
    "frame.roost-hill": (
        "Reference 1 is one part of a finished painting: a cottage bakery in front of a grassy hill under a blue sky, "
        "with a small windmill on the hilltop and, at the right edge, the top of a wooden post. Paint exactly the same "
        "picture again, the same size, camera, light and style, and change only the windmill and the hilltop around "
        "it:\n\n"
        "1. The small windmill and the little fence beside it are replaced by the grand windmill of reference 2, a "
        "windmill and watermill in one: a tall round tower, rough grey fieldstone below and weathered oak timber "
        "above, a cap of rust-red tiles, four big patched sails, a big wooden water wheel on its right-hand side "
        "(the side toward the right edge of the picture), and a timber work scaffold with a ladder on its left-hand "
        "side. It stands on the same hilltop, a little further back, and is a little bigger than the old windmill; "
        "all four sails stay inside the picture.\n"
        "2. Its water, as in reference 3: just behind the wheel a soft gold-and-blue glow on the hilltop where the "
        "magic spring wells up; the water falls onto the wheel and runs away in a stone channel down the right "
        "shoulder of the hill toward the right, and where the hill meets the sky at the right, it spills over the "
        "island's edge as a thin waterfall with a little mist, dropping out of sight behind the hill.\n\n"
        "Keep everything else exactly as it is: the cottage, its tiled roof, chimney, striped awning, windows, door, "
        "trellis, hanging sign and flower pots, the stone wall, the path, the trees, the grass, the clouds, the sky "
        "and the wooden post at the right edge. No text, letters or numbers."
    ),
    # of one small part of the new dawn frame (x 340-660, y 120-300 of 1376x768, enlarged): Highwind Haven's island
    # far off, its windmill becoming the new one; the part is put back with a mask
    "frame.dawn-island": (
        "Reference 1 is one small part of a finished painting at dawn, enlarged: the top of a far floating island "
        "with cottages, trees and a small windmill, glowing threads of light in the sky, clouds behind. Paint exactly "
        "the same picture again, the same size, camera, warm dawn light and style, and change only the windmill: it "
        "becomes the grand windmill of reference 2, a windmill and watermill in one, seen small and far off: a tall "
        "round tower, grey stone below and timber above, a rust-red tiled cap, four patched sails, a big wooden water "
        "wheel on its right-hand side with a faint soft glow just behind it where the magic spring wells up, and a "
        "thin line of water running from the wheel toward the island's right edge. It stands where the small "
        "windmill stands and is a little bigger. Keep everything else exactly as it is: the cottages, trees, rocks, "
        "threads of light, sky and clouds. No text, letters or numbers."
    ),
    # of gen/frames/roosthill-b-1: the fall moved left, clear of where the roost's post stands in the full frame
    "frame.roost-hill-fall": (
        "Reference 1 is a finished painting of a cottage bakery in front of a grassy hill with a windmill and water "
        "wheel on top. Paint exactly the same picture again, the same size, camera, light and style, and change only "
        "where the water leaves the hill: the stone channel that runs down the hill's right shoulder now ends sooner, "
        "about three quarters of the way across the picture, just to the right of the round hanging sign, and there "
        "the water spills over the island's edge as a thin waterfall with a little mist, falling straight down behind "
        "the hill. The right-hand eighth of the picture, from top to bottom, shows only sky, clouds and the grassy "
        "slope: no channel, no water and no waterfall there. Keep everything else exactly as it is: the windmill, its "
        "sails, scaffold, water wheel and glowing spring, the cottage, its roof, chimney, awning, lantern, trellis "
        "and sign, the trees, the grass and the clouds. No text, letters or numbers."
    ),
    # of the lead's A1 (frames3/sheet-in/A1-from-behind-Gale.jpg), the opening shot's guide the user took at about
    # 4:30 PM: balloon up and back, threads overhead, Gale's chin up; everything else kept
    "frame.a1-fix": (
        "Reference 1 is a finished painting of a dawn arrival aboard a sky galleon, seen from just behind the captain "
        "at the ship's wheel, with the child at the bow looking ahead over the bird figurehead. Paint the same picture "
        "again with the same camera, light, sun, clouds, islands, deck, rail, rotors, lantern, crates, rope, horn, "
        "captain, child and companion, all in the same places, and change only these:\n\n"
        "1. The balloon is raised much higher and set further back, over the stern behind the camera, as in reference "
        "2 (the ship's design picture): in this picture only a thin sliver of its lower edge and net shows along the "
        "very top edge, with its ropes rising steeply from the rail beside the captain. The sky above and ahead of the "
        "ship is open.\n"
        "2. In that open sky the glowing threads of light are clear: five or six threads of soft gold light run high "
        "across the sky overhead and on between the floating islands ahead; most are taut and bright, one or two hang "
        "slack and dim. After the sun they are the clearest thing in the sky.\n"
        "3. The captain keeps both hands on the wheel and tips her chin up toward the threads overhead, as if pointing "
        "at them with it.\n\n"
        "Keep everything else as it is. No text, letters or numbers."
    ),
    # of gen/frames/a1fix-a-1: the rope net at the right becomes plain ropes, as in the lead's A1
    "frame.a1-ropes": (
        "Reference 1 is a finished painting. Paint exactly the same picture again, the same camera, light, sky, "
        "glowing threads, balloon, islands, deck, captain, child and companion, and change only this: remove the net "
        "of crossed ropes (like a rope ladder) at the right edge of the picture. In its place there are only two or "
        "three single ropes rising steeply from the rail at the right toward the balloon above, as in reference 2. "
        "Where the net was, show the sky, the clouds, the far island and the rotor behind it. Change nothing else. "
        "No text, letters or numbers."
    ),
    # of mill/spring2-a-1 and spring2-b-1: the water must leave the basin, not fall into it
    "mill.spring-flow-fix": (
        "Reference 1 is a finished painting of a magic spring beside a windmill. Paint the same picture again with "
        "the same camera, light, basin, stones, brass rim, glowing water, grass, mill and wheel, and change only "
        "this: remove the stream of water that falls from the end of the wooden flume into the basin. No water "
        "falls or pours into the basin from anywhere: the water only wells up in the middle of the basin. Instead, "
        "the water leaves the basin: where the end of the wooden flume meets the basin's brass rim, there is a notch "
        "in the rim, and the basin's water spills smoothly over that notch into the flume, which carries it away from "
        "the basin toward the water wheel. Change nothing else. No text, letters or numbers."
    ),
    # of ferry2/hero-a-1 (the picked ferry), second try: a bigger balloon that grows only up and back
    "ferry2.hero-grow": (
        "Reference 1 is a finished design picture of a sky-ferry. Make the same picture again with exactly the same "
        "ferry, camera, light and grey background, and change only the balloon: make it about one and a half times "
        "as big as it is now, growing it only upward and backward. Its front end stays where it is now, above the "
        "front of the cabin; its lowest point stays as high above the raised stern deck as it is now, or higher; it "
        "may reach back past the stern. Keep its round egg shape like the balloon in reference 2 (the design the "
        "game's owner picked), its patched cream, tan and pale-orange canvas, its rope net and its riveted brass "
        "band, with its ropes coming down to brass hoops on the rail beside the cabin and the raised deck. If the "
        "bigger balloon would reach past the top of the picture, make the whole picture a little smaller in the "
        "frame so the whole ferry still fits, with a clear margin of grey all round. Keep everything else exactly as "
        "it is. No text, letters or numbers."
    ),
    # of frames2/dawn-ferry/dawn-ferry-1 (the lead's redraw): balloon up and back, threads overhead, chins up
    "frame.ferry-dawn-fix": (
        "Reference 1 is a finished painting of a dawn on a sky-ferry's deck. Paint the same picture again with the "
        "same camera, light, sun, clouds, islands, deck, rail, steps, cabin, lantern, crates, rope, horn, rotor and "
        "bird figurehead, and the same child, companion and captain in the same places, and change only these:\n\n"
        "1. The balloon is raised high and set well back over the stern, as in reference 2 (the ferry's design "
        "picture): in this picture only the lower curve of the balloon and its rope net show, in the top-right "
        "corner, with its ropes rising steeply from the rail beside the raised deck. The sky over the deck and over "
        "the captain is open.\n"
        "2. In that open sky, the glowing threads of light are clear: five or six threads of soft gold light run "
        "high across the sky over the deck and on between the floating islands; most are taut and bright, one or "
        "two hang slack and dim. After the sun they are the clearest thing in the sky.\n"
        "3. The captain keeps both hands on the wheel and tips her chin up toward the threads overhead, as if "
        "pointing at them with it. The child and the little companion look up at the threads too.\n"
        "4. There is no sail anywhere.\n\n"
        "Keep everything else as it is. No text, letters or numbers."
    ),
}
for _k, _t in EDITS.items():
    BRIEFS[_k] = (lambda t=_t: t)



def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for name, fn in BRIEFS.items():
        with open(os.path.join(out, name + ".txt"), "w") as fh:
            fh.write(fn().strip() + "\n")
    print(f"{len(BRIEFS)} briefs in {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
