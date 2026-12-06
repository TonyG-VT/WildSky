"""Diagnostic (round 6; round 7 adds the facing, the feet against the coping's edge and the step-on's confirmation,
top_source.py, which fit_climb.py also runs and logs): the capture's top clips placed as fit_climb.py places them, every
5 frames: the hips, the shoulders, the capture's own hands and feet (x from the rung plane, z from the roof's top, y),
the head, and each shoulder's reach to its rail at a few heights. Not part of the run.
Run: Blender -b --python-exit-code 1 --python tools/anim/diag_top.py -- --character CHAR.glb --out OUT
"""
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import ensure_source  # noqa: E402
import rig as RIG  # noqa: E402
import top_source as TS  # noqa: E402

C.setup()
log = C.Log("diag_top")
log("ran first (the chain's clips measured and retargeted):", ensure_source.ensure(log) or "nothing")
CH = C.read_json(C.out("character.json"))
ACTOR = C.read_json(C.out("source", "actor.json"))
CHAIN = C.read_json(C.out("source", "chain.json"))
sp = L.load_trellis_spec()
FPS = float(CH["fps"])
s_ = sp["spacing"]
SCALE = CH["leg_length"] / ACTOR["leg_length"]
ZF = s_ / (CHAIN["spacing"] * SCALE)
bpy.ops.wm.open_mainfile(filepath=C.out("work", "retargeted.blend"))
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
L.assign(arm, None)
for pb in arm.pose.bones:
    pb.matrix_basis = Matrix()
bpy.context.view_layer.update()
sk = L.Skel(arm)
H0 = sk.rest_world()[rg.hips].translation.z
B = rg.b
ARM = {x: sk.length(B(x, "upperarm"), B(x, "forearm")) + sk.length(B(x, "forearm"), B(x, "hand")) for x in RIG.SIDES}
RZ = sp["roof_z"]
out = {}
entries = [c for c in CHAIN["clips"] if c["kind"] in ("end_top", "start_top")]
entries += [c["fallback"] for c in entries if c.get("fallback")]
for c in entries:
    act = bpy.data.actions.get("raw_" + c["source"])
    if act is None:
        log("clip", c["source"], "is not in work/retargeted.blend")
        continue
    fps_in = float(act["fps"])
    n_in = int(round(act.frame_range[1] - act.frame_range[0])) + 1
    n = int(round((n_in - 1) * FPS / fps_in)) + 1
    frames = L.read_action(act, sk.names, [i / FPS for i in range(n)], fps_in)
    d = TS.describe(sk, rg, CH, c, frames, sp, H0, ZF)
    if c["kind"] == "start_top":
        d["confirmed"] = TS.confirm_step_on(d)
    log("clip", c["clip"], c["source"], d)
    z_off = (sp["rungs"] - c["landing_rung"]) * s_
    rows = []
    for t in range(0, n, 5):
        M = TS.placed(sk, rg, frames[t], z_off, H0, ZF)
        f = lambda v: [round(v.x - sp["rung_x"], 3), round(v.y, 3), round(v.z - RZ, 3)]  # noqa: E731
        row = dict(t=t, hips=f(M[rg.hips].translation), head=f(M[rg.head].translation))
        for x in RIG.SIDES:
            S_ = M[B(x, "upperarm")].translation
            row[x] = dict(sh=f(S_), hand=f(M[B(x, "hand")].translation), ankle=f(M[B(x, "foot")].translation),
                          toe=f(M[B(x, "toe")].translation))
            row[x]["rail_reach"] = {str(h): round((Vector((sp["rung_x"], L.rail_y(sp, x), RZ + h)) - S_).length / ARM[x], 2)
                                    for h in (0.2, 0.4, 0.6, 0.7)}
        rows.append(row)
        log(c["source"], row)
    d["rows"] = rows
    out[c["source"]] = d
C.write_json(C.out("work", "diag_top.json"), dict(scale=SCALE, zf=ZF, arm=ARM, clips=out))
log.done()
