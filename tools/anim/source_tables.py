"""Readable per-frame tables of the source clips measured by learn_source.py (local/out/source/clips/*.json).

Writes local/out/source/tables/<clip>.txt: one line every STEP frames with the hips, each palm (position, speed,
skin gap to the nearest rung and to a rail, finger curl) and each foot (ball position, sole height, speed, skin gap
to the nearest rung). Run: Blender -b --python-exit-code 1 --python tools/anim/source_tables.py -- [STEP] [FILTER]
"""
import glob
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

A = C.args()
STEP = int(A[0]) if A else 2
FILT = A[1] if len(A) > 1 else "O12"


def f3(v):
    return "(" + ",".join("%6.3f" % x for x in v) + ")"


for path in sorted(glob.glob(os.path.join(C.OUT, "source", "clips", "*.json"))):
    name = os.path.basename(path)[:-5]
    if FILT not in name:
        continue
    cd = json.load(open(path))
    L = ["%s frames %s" % (name, cd["frames"]),
         "  f  | hips(y,z) yaw | Lpalm xyz spd gap rung rail curl | Rpalm ... | Lball xyz sole spd gap rung | Rball ... "
         "| shoulderL z head z"]
    for i, rw in enumerate(cd["rows"]):
        if i % STEP and i != len(cd["rows"]) - 1:
            continue
        s = "%4d | %6.3f %6.3f %6.1f" % (rw["f"], rw["hips"][1], rw["hips"][2], rw.get("hips_yaw", 0))
        for h in ("Lhand", "Rhand"):
            d = rw[h]
            s += " | %s %5.2f %6.1f %2d %6.1f %5.0f" % (f3(d["palm"]), d["speed"], 1000 * d["gap"], d["rung"],
                                                        1000 * d.get("rail_gap", 9), d["curl"])
        for ft in ("Lfoot", "Rfoot"):
            d = rw[ft]
            s += " | %s %6.3f %5.2f %6.1f %2d" % (f3(d["ball"]), d["sole"][2], d["speed"], 1000 * d["gap"], d["rung"])
        if "Larm" in rw:
            s += " | %6.3f %6.3f" % (rw["Larm"]["shoulder"][2], rw["head"][2])
        L.append(s)
    p = C.out("source", "tables", name + ".txt")
    with open(p, "w") as f:
        f.write("\n".join(L) + "\n")
    print("wrote", p)
