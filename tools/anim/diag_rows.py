"""A development diagnostic (round 7, not part of the run): prints a fit's per-frame rows for one clip, compactly,
from <out>/climb-fit[-TAG].json: the hips (x from the rungs' plane, height over the roof's top), the body's dx, dz,
lean, the knees' bound, the active contacts, the IK misses and the deepest skin.

Run: Blender -b --python-exit-code 1 --python tools/anim/diag_rows.py -- --character CHAR.glb --out OUT --tag T
     --clip climb_off_top [--frames 90-130] [--step 2]
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

C.setup()
TAG = C.opt("--tag", "")
CLIP = C.opt("--clip", "climb_off_top")
FR = C.opt("--frames")
STEP = int(C.opt("--step", "1"))
log = C.Log("diag_rows")
rep = C.read_json(C.out("climb-fit" + ("-" + TAG if TAG else "") + ".json"))
cl = rep["clips"][CLIP]
a, b = (int(v) for v in FR.split("-")) if FR else (0, cl["frames"] - 1)
log(CLIP, "frames", cl["frames"], "body", cl["body"], "top", cl.get("top"))
for r in cl["rows"]:
    if a <= r["t"] <= b and (r["t"] - a) % STEP == 0:
        con = " ".join("%s=%s" % (k[0] + k[2], v) for k, v in r["con"].items() if v)
        log("f%3d hip x %+.3f z %+.3f dx %+.3f dz %+.3f lean %5.1f kb %+.3f | %s | miss %s | worst %s" % (
            r["t"], r["hip"][0], r["hip"][1], r["dx"], r["dz"], r["lean"], r["kb"], con, r["miss"] or "", r["worst"]))
for k in ("notes",):
    for s in cl.get(k) or []:
        log("note", s)
