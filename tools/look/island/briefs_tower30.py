#!/usr/bin/env python3
"""Write the concept briefs for Orin's clock tower redrawn 30 m tall (the clock-tower-30m job, 2026-12-06).

  python3 tools/look/island/briefs_tower30.py OUT_DIR

The user, about the passed village pictures (docs/decisions.md, 2026-12-06): "But the clock \"Tower\" looks tiny / I
mean it has the word tower in its name"; asked "Should the clock tower be about 30 m tall and slim, with its clocks up
high?", they answered "Yes, make it 30 m". Everything else the user passed about it stays: clock faces with marks
only and one crooked hand, the bell loft with empty hooks, Orin's cart of spare bells, the brass rungs, the workshop
at its foot.

Gemini copies its reference pictures closely (the lead's note of 2026-12-06 4:20 PM), so the old stocky concept is
not a reference here: the shape comes from words and a plain proportion guide (tower30_inputs.mjs), the details from
the passed close-ups of board 24, the houses from the passed square picture cropped to its houses.

Writes OUT_DIR/NAME.concept.txt for each brief and OUT_DIR/manifest.json (reference pictures in work/tower30/refs/).
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from briefs_island import LOOK, LIVED, brief, WIDE  # noqa: E402

REFS = [
    "Reference 1 is only a proportion guide in plain grey shapes, not a picture to copy: the tower, the two-storey "
    "houses either side of it and the small child are drawn at their true sizes against each other, standing on one "
    "ground line. Keep exactly these proportions: the tower is six times as tall as it is wide; the houses beside it "
    "reach less than a third of the way up it; the clock face is high up near the top, just under the bell loft; the "
    "workshop at its foot is small; the child is tiny beside it.",
    "Reference 2 shows the tower's parts close up, as already approved: a clock face (cream, brass marks, no numerals, "
    "one hand hanging crooked), the bell loft (five brass bells of different sizes on an oak beam, with three empty "
    "hooks between them) and Orin's workshop with its cart of two spare bells, a crate of gear wheels, a long brass "
    "winding key and a bench. Draw these parts just like this; take nothing else from it.",
    "Reference 3 shows the houses round the square: match their stone, timber, red tiles, flower boxes and washing, "
    "and how full of life they are.",
]

TOWER = """The tower: 30 metres tall to the tip of its roof, square and slender, about five metres wide, so it is six times as tall as it is wide, like a slim old bell tower. Honey-and-grey fieldstone with dark oak bands at each floor and aged satin brass trim, and a few small narrow windows climbing up it. High up, about two thirds of the way up, a big round clock face on each side, about three metres across: cream, with brass hour marks (marks only, no numerals) and ornate brass hands; on every face one hand hangs crooked, as if the clock stuttered and stopped. Above the clocks, an open bell loft with an arch on each side, where five brass bells of different sizes hang in a row from an oak beam, with three empty hooks between them. On top, a steep pointed spire of rust-red tiles with a brass weathervane shaped like a gear wheel with an arrow. Up one front corner, from near the ground all the way up to the bell loft, runs a long line of brass rungs set into the stone like a ladder. At its foot, a low arched oak door, shut.

At the tower's foot, on its right, Orin's workshop: a small one-storey lean-to of oak and stone against the tower, its roof only about four metres up, so it looks tiny against the tower, with a big many-paned window warmly lit, full of clocks, gear wheels and tools, and a shut oak door. Outside it: a small wooden handcart holding two spare brass bells, a crate of gear wheels, a long brass winding key leaning by the door, a bench, potted plants."""

HOUSES = """The houses: on both sides of the tower and round the square, two-storey houses of stone and timber with rust-red tiled roofs, chimneys, shutters and flower boxes (reference 3). The roof ridges of the houses standing beside the tower reach only about a quarter of the way up it: the tower is about four times as tall as the houses, and rises far above every roof in the picture. Round the edge of the square: a striped market awning, the stone well with its little roof, bunting strung between houses, washing on a line."""

CHILD = """For size: one small child, about six years old and 1.25 metres tall, with tousled auburn hair, a blue hooded jacket, a striped woollen scarf and brown boots, stands on the cobbles near the cart at the tower's foot, seen from behind, looking up at the clock. The child is tiny next to the tower: about half as tall as the workshop's door. No other people and no animals."""

SKY = """Far off in the sky, faint in the blue haze, a few small floating islands. Clear late-morning daylight from the left, a blue sky with a few soft clouds."""


def body(view):
    return f"""{view}

{TOWER}

{HOUSES}

{CHILD}

{LIVED}

{SKY}"""


B = {}
M = {}
KIND = ("A finished concept painting for a 3D adventure game for young children: Orin's clock tower in Highwind Haven, "
        "a very tall, slender stone clock tower rising high above the town square and its houses, by day.")
REF_FILES = ["guide-30m.png", "details.png", "square-houses.png"]

B["10-clock-tower-30m-front"] = brief(
    KIND,
    body("The view: from the cobbled square at a child's eye height, about forty metres from the tower, looking "
         "straight at its front with the camera tilted up only a little, so the whole tower from its foot to the top "
         "of its weathervane is in the picture with clear sky above it. The tower stands in the middle of the picture "
         "at the far side of the square, between the square's houses."),
    REFS, WIDE)
M["10-clock-tower-30m-front"] = REF_FILES

B["10-clock-tower-30m-angle"] = brief(
    KIND,
    body("The view: from a corner of the cobbled square at a child's eye height, about forty metres from the tower, "
         "seeing it a little from one side, so its front and its right-hand side (with the workshop) both show, each "
         "with its clock face. The camera is tilted up only a little, so the whole tower from its foot to the top of "
         "its weathervane is in the picture with clear sky above it, a little right of the middle of the picture, "
         "with the square's houses on both sides of it."),
    REFS, WIDE)
M["10-clock-tower-30m-angle"] = REF_FILES


# Second wave (after the first four): the houses beside the tower must be at the tower's own distance, with open cobbles
# in front, or they look as tall as it; the child stands at its foot, never near the camera.
FAR = ("The view: from the near side of a wide cobbled square at a child's eye height, about sixty metres from the "
       "tower, with the camera tilted up a little. The whole far side of the square is in the picture: the tower in "
       "the middle of it, with a row of two-storey houses on both sides of it, standing at the same distance as the "
       "tower, their roof ridges reaching only about a quarter of the way up it. Between us and the tower lies a wide "
       "stretch of open cobbles, with only a few small things on it (a well, a handcart, a bench), so nothing near us "
       "hides the tower or looks as tall as it. The child for size stands right by the tower's foot, beside the "
       "cart, far from us: a tiny figure.")
B["10-clock-tower-30m-far"] = brief(KIND, body(FAR), REFS, WIDE)
M["10-clock-tower-30m-far"] = REF_FILES
B["10-clock-tower-30m-far-angle"] = brief(
    KIND,
    body(FAR.replace("the tower in the middle of it", "the tower a little right of the middle, seen a little from one "
                     "side so its front and its right-hand side (with the workshop) both show, each with its clock "
                     "face")),
    REFS, WIDE)
M["10-clock-tower-30m-far-angle"] = REF_FILES


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    os.makedirs(out, exist_ok=True)
    for name, text in B.items():
        with open(os.path.join(out, name + ".concept.txt"), "w") as f:
            f.write(text.strip() + "\n")
    with open(os.path.join(out, "manifest.json"), "w") as f:
        json.dump(M, f, indent=1)
    print(len(B), "concept briefs written to", out)


if __name__ == "__main__":
    main()
