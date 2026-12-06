#!/usr/bin/env python3
"""Writes the cast picture's layout spec (cast-spec.json) from the cut-outs' boxes and the heights chosen here.

  cast_spec.py CUT_DIR OUT_JSON

CUT_DIR holds the cut-out PNGs and boxes.json (name -> the cut-out tool's box). Heights are real heights of each
figure's box (hat, hair or pack included), in metres. Everything said under a figure is plain words; the only
names are ones the user's direction and approved plan already hold (the ten Gearling names wait for the user's yes).
"""
import json
import os
import sys

cut, out = sys.argv[1], sys.argv[2]
boxes = json.load(open(os.path.join(cut, "boxes.json")))


def fig(key, metres, name=None, role=None, **kw):
    b = boxes[key]
    d = {"file": os.path.join(cut, key + ".png"),
         "box": {k: b[k] for k in ("x", "y", "w", "h", "width", "height")},
         "metres": metres}
    if name is not None:
        d["name"] = name
    if role is not None:
        d["role"] = role
    d.update(kw)
    return d


# Look 1 is the boy's design sheet the user passed at about 4:16 AM on 2026-12-06 ("They pass"): the front view of
# ~/ai-runs/char-proof/sheets/out/look_v2.png, cut out with tools/look/keycut.py (--crop 0:0:642:960), never redrawn.
# His whole figure as drawn (the standing curl and the boot soles included) is 1.25 m, as before.
LOOK1 = "skywright-look-1-sheet"
# His pupils' centres sit 730 px above his soles in his 869 px box (measured on an 8x crop with a 10 px grid), so his
# eye line is 1.050 m. (His first front picture, used until then: 1208 px at 1132 px a metre, 1.067 m.)
LOOK1_EYE_PX = 730
# The three new looks share one scale: their eye lines sit 996 to 1000 px above their soles. They stand with their
# eye lines on look 1's (one body for all four), so 998 px / 1.050 m = 950 px a metre (935 with the first picture).
KID = 998.0 / (LOOK1_EYE_PX / boxes[LOOK1]["h"] * 1.25)
look = lambda key: boxes[key]["h"] / KID  # noqa: E731

# Tassel: its knot is 0.113 m wide; in the original picture that is 377 px, and its whole box is 600 px high.
TASSEL_M = 600 * 0.113 / 377

HEIGHTS = {  # box heights in metres (headgear, hair and packs included)
    "captain-gale": 1.72, "mara": 1.66, "plum": 1.56, "orin": 1.70, "bea": 1.52,
    "background-trader": 1.92, "background-passenger-1": 1.36, "background-passenger-2": 1.68,
    "rafi-original": 1.10,
}
GEARLINGS = [  # built heights (aetherwild/art/3d/gearlings, 0.8 of the drawn size)
    ("cubby", 0.320, "home"), ("yawn", 0.367, "home"), ("champ", 0.334, "home"),
    ("boing", 0.398, "on Plum's roof"), ("dandy", 0.372, "on Plum's roof"),
    ("nugget", 0.318, "in the barrel by the dock"), ("zoom", 0.368, "in the long grass"),
    ("wag", 0.321, "in the long grass"), ("hike", 0.3995, "in the long grass"),
    ("tock", 0.372, "in the long grass"),
]

tassel_small = fig("tassel-original", TASSEL_M)
cubby_small = fig("gearling-cubby-original", 0.320)

skywrights = [
    fig(LOOK1, 1.25, "Look 1", "the design sheet you passed"),
    fig("skywright-look-2", look("skywright-look-2"), "Look 2", ""),
    fig("skywright-look-3", look("skywright-look-3"), "Look 3", ""),
    fig("skywright-look-4", look("skywright-look-4"), "Look 4", ""),
    # Look 5, added by the user on 2026-12-06 ("Yes add the girl"; their pick "A, blonde braids"): her design
    # picture cut out with cutout.swift (box 147,60 529x1126); her pupils sit 1000 px above her soles, like looks 2-4.
    fig("skywright-look-5", look("skywright-look-5"), "Look 5", "",
        extras=[dict(tassel_small, dx=0.66, up=0.95, label="Tassel|real size")]),
]
people = [
    fig("rafi-original", HEIGHTS["rafi-original"], "Rafi", "7 years old|keeps the Gearlings", gapAfter=190,
        extras=[dict(cubby_small, dx=0.62, label="Cubby|real size")]),
    fig("captain-gale", HEIGHTS["captain-gale"], "Captain Gale", "about 60|sails the sky-ferry", gapAfter=40),
    fig("mara", HEIGHTS["mara"], "Mara", "about 35|the town's engineer"),
    fig("plum", HEIGHTS["plum"], "Plum", "about 45|the baker"),
    fig("orin", HEIGHTS["orin"], "Orin", "about 70|the clockmaker", gapAfter=40),
    fig("bea", HEIGHTS["bea"], "Bea", "about 50|keeps the market"),
]
background = [
    fig("background-trader", HEIGHTS["background-trader"], "", "a trader"),
    fig("background-passenger-1", HEIGHTS["background-passenger-1"], "", "a ferry passenger"),
    fig("background-passenger-2", HEIGHTS["background-passenger-2"], "", "a ferry passenger"),
]
gearlings = [fig(f"gearling-{g}-original", m, g.capitalize(), where) for g, m, where in GEARLINGS]

tail_a = fig("tassel-original", TASSEL_M)
tail_b = {"file": os.path.join(cut, "tassel-tail-30-1.png"),
          "box": {"x": 51, "y": 113, "w": 1145, "h": 492, "width": 1264, "height": 848}}
tail_c = {"file": os.path.join(cut, "tassel-tail-50.png"),
          "box": {"x": 96, "y": 122, "w": 1482, "h": 405, "width": 1673, "height": 768}}

spec = {
    "title": "Aetherwild: the cast",
    "subtitle": "Everyone at real size beside the Skywright, who is 1.25 m tall. The child picks one of the five looks.",
    "lineup": {
        "pxPerM": 316, "groundY": 1005, "left": 222, "groupY": 232,  # 336 with four looks; 316 fits five
        "ticks": [{"metres": 0.5, "label": "50 cm"}, {"metres": 1.0, "label": "1 m"},
                  {"metres": 1.25, "label": "1.25 m"}, {"metres": 1.5, "label": "1.5 m"}],
        "groups": [
            {"title": "The Skywright: five looks", "gap": 4, "gapAfter": 150, "figures": skywrights},
            {"title": "The people the child meets", "gap": 16, "gapAfter": 60, "figures": people},
            {"title": "In the background", "gap": 14, "figures": background},
        ],
    },
    "gearlings": {
        "title": "The ten Gearlings, with the names Rafi gave them",
        "note": "Shown bigger than in the line-up. Each is knee-high, about 35 cm, like Cubby at Rafi's feet. "
                "Under each name: where it is when the child arrives.",
        "left": 100, "top": 1215, "perRow": 5, "cellW": 430, "pxPerM": 640,
        "firstGroundY": 1602, "rowH": 392, "figures": gearlings,
    },
    "tassel": {
        "title": "Tassel",
        "note": "The child's companion: a loose end of the Skyloom that woke up.<br>Its bead is the size of an apple.",
        "left": 2330, "top": 1210, "width": 1430, "height": 912,
        "portrait": {"file": tail_a["file"], "box": tail_a["box"], "width": 520, "dx": 866, "dy": 20},
        "choice": {
            "title": "How long should its tail be?", "dy": 436, "pxPerM": 800,
            "child": {"file": os.path.join(cut, LOOK1 + ".png"),
                      "box": boxes[LOOK1], "metres": 1.25, "showMetres": 0.44, "showWidthMetres": 0.46},
            "childDx": 1010, "childDy": 6, "headRightDx": 950, "firstRowDy": 52, "rowH": 126,
            "options": [
                {"file": tail_a["file"], "box": tail_a["box"], "headPx": 377, "headMetres": 0.113, "headCy": 363,
                 "label": "A&nbsp; 15 cm", "detail": "as first drawn"},
                {"file": tail_b["file"], "box": tail_b["box"], "headPx": 315, "headMetres": 0.113, "headCy": 300,
                 "label": "B&nbsp; 30 cm", "detail": "as the 3D model has it"},
                {"file": tail_c["file"], "box": tail_c["box"], "headPx": 270, "headMetres": 0.113, "headCy": 285,
                 "label": "C&nbsp; 50 cm", "detail": "as the test notes say"},
            ],
            "pick": "I'd pick B: long enough to point the way, short enough not to cover the child.",
        },
    },
    "closeUps": [
        {"file": "cast-skywright-looks.png", "title": "The Skywright: five looks",
         "subtitle": "The child picks one. All five share one body, one set of clothes and the same moves; each has its own face, hair and colours.",
         "pxPerM": 520, "groundY": 960, "gap": 30,  # 610 and 46 with four looks
         "ticks": [{"metres": 0.5, "label": "50 cm"}, {"metres": 1.0, "label": "1 m"}, {"metres": 1.25, "label": "1.25 m"}],
         "figures": [dict(f, extras=[]) for f in skywrights]},
        {"file": "cast-people.png", "title": "The people the child meets",
         "subtitle": "Rafi is as first drawn. Captain Gale, Mara, Plum, Orin and Bea are new: age and look are proposals for your yes.",
         "pxPerM": 372, "groundY": 915, "gap": 18, "minLeft": 160,
         "ticks": [{"metres": 0.5, "label": "50 cm"}, {"metres": 1.0, "label": "1 m"}, {"metres": 1.5, "label": "1.5 m"}],
         "figures": [dict(f, extras=[], closeGap=18) for f in people]},
        {"file": "cast-background-people.png", "title": "People in the background",
         "subtitle": "A trader and two ferry passengers, each different. They have no names.",
         "pxPerM": 392, "groundY": 930, "gap": 110,
         "ticks": [{"metres": 0.5, "label": "50 cm"}, {"metres": 1.0, "label": "1 m"}, {"metres": 1.5, "label": "1.5 m"}],
         "figures": background + [fig(LOOK1, 1.25, "", "the Skywright, for size")]},
        {"file": "cast-gearlings.png", "title": "The ten Gearlings",
         "subtitle": "As first drawn, with the names Rafi gave them (yours to change). Each is knee-high, about 35 cm.",
         "rows": [
             {"pxPerM": 800, "groundY": 520, "gap": 110, "figures": gearlings[:5]},
             {"pxPerM": 800, "groundY": 950, "gap": 110, "figures": gearlings[5:]},
         ]},
        {"file": "cast-tassel.png", "title": "", "panel": "tassel", "scale": 1.14, "dx": 145, "dy": 20},
    ],
}
json.dump(spec, open(out, "w"), indent=1)
print("wrote", out)
