#!/usr/bin/env python3
"""Write the Codex prompt for the builder drawings of Orin's clock tower redrawn 30 m tall (the clock-tower-30m job).

  python3 tools/look/island/codex_tower30.py WORK_DIR CONCEPT_PICTURE

Makes WORK_DIR/codex-clocktower30/ with ref/ (the picked concept, the proportion guide, the passed close-ups, two of
the passed houses and the Look 1 child) and prompt.md, in the same tested form as codex_briefs.py (whose HEAD and GREY
it uses). Start it with start-codex.zsh WS ref/clocktower30-concept.png ref/guide-30m.png ref/details.png
ref/house-b-front.png ref/look1-child.png (five pictures at most; the rest stay in ref/ for Codex to open).

The user (docs/decisions.md, 2026-12-06): "But the clock \"Tower\" looks tiny / I mean it has the word tower in its
name", then "Yes, make it 30 m". Everything else the user passed about the tower stays as on the passed boards.
"""
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from codex_briefs import HEAD, GREY  # noqa: E402

OUT = os.environ.get("ISLAND_OUT", os.path.expanduser("~/ai-runs/aetherwild-demo/look/island-refs"))
W = os.path.join(OUT, "work")

CHILD30 = ("\n- Where a picture says \"with the child for size\", stand the child of `look1-child.png` (an approved look "
           "of the game's child: auburn hair, blue hooded jacket, striped scarf, brown boots), exactly 1.25 m tall at "
           "the same scale as the tower, on the ground beside the subject, clear of it, seen from the same side as the "
           "view. Next to a 30 m tower the child is tiny: that is the point, it shows the height. Never enlarge it.")

JOB = dict(
    job="Paint the builder drawings of one building for Aetherwild, a 3D adventure game for first graders: Orin's clock tower on Highwind Haven's square, redrawn much taller (30 m, slim, its clock faces high up), with his workshop at its foot. A 3D modeller will build it from these pictures and the game's owner will pass or fail them, so the views must agree with each other part by part, they must be the tower in the chosen picture, and they must be the sizes below: the owner asked for this tower because the old one (16 m) looked tiny.",
    refs=[("clocktower30-concept.png", "the chosen concept picture of the tall clock tower on the square: draw exactly this tower, its clock faces, bell loft, spire, weathervane, rungs and the workshop at its foot."),
          ("guide-30m.png", "a proportion guide in plain grey shapes (not a picture to copy): the tower, two of the square's houses and the 1.25 m child at their true sizes on one ground line. Every view keeps these proportions."),
          ("details.png", "the tower's parts close up as already approved on the old boards: a clock face (cream, brass marks, no numerals, one hand crooked), the bell loft (five bells, three empty hooks) and the workshop with its cart of two spare bells, crate of gear wheels, winding key, bench and pots. Draw these parts just like this; the old tower's shape is gone."),
          ("house-b-front.png", "House B, the timber house of the town, flat from the front: 8.5 m from the ground to its ridge (its child is 1.25 m). For picture 6."),
          ("house-d-front.png", "House D, the balcony house of the town, flat from the front: about 8.8 m to its ridge, 8 m wide. For picture 6."),
          ("look1-child.png", "the child for size (1.25 m tall).")],
    piece_title="The clock tower",
    words="""- A square tower 30 m tall from the ground to the tip of its roof and 5 m wide, so six times as tall as it is wide: slim, like an old bell tower. It stands on a stone plinth 0.6 m high, a little wider than the tower. Honey-and-grey fieldstone with dark oak bands at each floor (at about 6.5 m and 12.5 m above the ground) and aged satin brass trim; small narrow slit windows up each side (one at about 8.5 m and one at about 14.5 m).
- The clock stage, from 18.6 m to 22.6 m above the ground, between two dark oak bands, flush with the stone below it: on each of the four sides a big round clock face 3 m across, its middle 20.5 m up: cream, with twelve brass hour marks (marks only, no numerals) and ornate brass hands. On every face one hand hangs crooked, as if the clock stuttered and stopped.
- Above it, from 22.6 m to 25.6 m, the open bell loft with a round-topped arch on each of its four sides. One oak beam runs from left to right across the loft (seen whole through the front and back arches, end-on through the side arches); from it hang five brass bells of different sizes in a row, the biggest about 1 m across its mouth, with three empty hooks between them.
- On top, from 25.6 m to 30 m, a steep four-sided pointed spire of rust-red clay tiles, its eaves a little wider than the loft; on its tip a brass weathervane shaped like a gear wheel with an arrow, about 1.6 m tall.
- Up the right-hand corner of the front, from 0.6 m above the ground to the bell loft's sill at 22.6 m, a line of brass rungs set into the stone like a ladder, about 0.5 m wide, rungs about 0.3 m apart.
- In the middle of the front, the tower's own door: a low arched oak door, 1.4 m wide and 2.4 m tall, with iron hinges, shut.
- At its foot, on its right, Orin's workshop, as in the concept: a one-storey shed of oak and stone built against the tower's right-hand side, about 4.5 m wide along the square and 3.5 m deep, under one red-tile roof that slopes down toward the front, from about 3.8 m at the back to 2.6 m at its front eave. Its front wall faces the square, the same way as the tower's door: at its left, next to the tower, boards with a diagonal oak brace; then a shut plank door; then a big many-paned window, warmly lit, full of clocks and gear wheels. In front of it: a small wooden handcart holding two spare brass bells (at the left, by the tower's corner), a long brass winding key leaning by the door, a crate of gear wheels, a bench with a folded cloth under the window, potted flowers. Next to the 30 m tower the workshop is small.""",
    rules=GREY.format(subject="The tower with its workshop and its things") + CHILD30,
    scale_rule="",
    first="Make picture 1 first, measure it (below), and attach it together with `clocktower30-concept.png` and `guide-30m.png` when you make every later picture, so that all of them are the same tower at the same sizes.",
    items="""1. `out/front.png`: flat from straight in front, a tall picture: the door, the brass rungs up the right-hand corner, the clock face, the bell loft's front arch with its bells, the spire and weathervane, the workshop's front wall at the right (its braced boards, shut door and lit window facing us) with the cart, key, bench and pots; with the child for size by the door.
2. `out/right_side.png`: flat from the right-hand side, a tall picture: the workshop's right-hand end wall in front of the tower's foot, its roof sloping down toward the left (the front), the rungs seen edge-on at the left-hand corner, the clock face on this side, the bell loft's side arch with the beam end-on.
3. `out/back.png`: flat from straight behind, a tall picture: the back wall with its slit windows, the clock face, the loft's back arch, the spire; the workshop's plain back wall at the left.
4. `out/left_side.png`: flat from the left-hand side, a tall picture.
5. `out/top.png`: from straight above, a square picture: the spire's four tile faces meeting under the weathervane, the workshop's roof on the right sloping toward the front (the bottom of the picture), the cart, bench and pots in front of it, the plinth.
6. `out/with_houses.png`: the tower's height against the square's houses, flat from the front at one scale, a square picture: House B (`house-b-front.png`) at the left and House D (`house-d-front.png`) at the right, each a few metres from the tower, all on one ground line, the tower as in picture 1 in the middle, the child for size by the tower's door. The houses keep their own sizes (8.5 m and about 8.8 m to their ridges), so their ridges reach only between a quarter and a third of the way up the tower.
7. `out/clock_face.png`: one clock face close, flat from the front: its cream face, twelve brass marks, ornate hands (one crooked), its stone and oak surround, the brass rungs passing at its right edge.
8. `out/bell_loft.png`: the bell loft close, flat from the front through its arch: the oak beam, the five bells of different sizes and the three empty hooks.
9. `out/workshop.png`: the workshop close, three-quarters from the front: its braced boards, shut door and lit window full of clocks and gears, the cart with the two spare bells, the crate of gears, the winding key, the bench and pots, and at the left the tower's foot with its door and the first brass rungs; with the child for size beside the cart.
10. `out/hero.png`: the whole tower and workshop from its front-right quarter, looking up a little, as in the concept, in the same finish as your other pictures, a tall picture.""",
    checks="""- Put it beside `clocktower30-concept.png`: the same tower, faces, loft, spire, rungs and workshop.
- Measure picture 1 and every flat side view in pixels, and write the numbers in NOTES.md: the height from the ground to the tip of the roof against the tower's width below the clock stage (6 to 1, within 5%); the middle of the clock face at 20.5/30 of that height; the bell loft from 22.6/30 to 25.6/30; the child 1.25/30 of the tower's height. Redo a view whose tower is less than 5.7 or more than 6.3 times as tall as it is wide.
- In `with_houses.png`, measure the houses' ridges against the tip of the tower's roof (between 0.27 and 0.31) and the child against the tower (1.25/30).
- Count: four clock faces (one per side), each with one crooked hand and no numerals; five bells and three empty hooks; one line of rungs on one corner; one weathervane; two doors (the tower's and the workshop's), both shut; two spare bells in the cart.
- In the four flat side views, the tower is the same height and width, and the clock faces, the loft and the roof at the same heights, within a few pixels after scaling one to the other.""",
)


def main():
    work, concept = sys.argv[1], sys.argv[2]
    ws = os.path.join(work, "codex-clocktower30")
    os.makedirs(os.path.join(ws, "ref"), exist_ok=True)
    os.makedirs(os.path.join(ws, "out"), exist_ok=True)
    src = {
        "clocktower30-concept.png": concept,
        "guide-30m.png": os.path.join(work, "refs", "guide-30m.png"),
        "details.png": os.path.join(work, "refs", "details.png"),
        "house-b-front.png": os.path.join(W, "codex-houses-ab", "out", "b_front.png"),
        "house-d-front.png": os.path.join(W, "codex-houses-cd", "out", "d_front.png"),
        "look1-child.png": os.path.join(work, "refs", "look1-child.png"),
    }
    for name, _ in JOB["refs"]:
        shutil.copyfile(src[name], os.path.join(ws, "ref", name))
    refs = "\n".join(f"- `{n}`: {d}" for n, d in JOB["refs"])
    text = HEAD.format(ws=ws, job=JOB["job"], refs=refs, piece_title=JOB["piece_title"], words=JOB["words"],
                       rules=JOB["rules"], scale_rule=JOB["scale_rule"], first=JOB["first"], items=JOB["items"],
                       checks=JOB["checks"])
    text = text.replace("(in `WS/ref/`, also attached)", "(in `WS/ref/`; the first five are also attached)")
    open(os.path.join(ws, "prompt.md"), "w").write(text)
    print(ws)


if __name__ == "__main__":
    main()
