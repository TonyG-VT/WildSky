"""Round 6 diagnostic: the capture's two top clips placed as fit_climb.py places them (its rungs on the trellis's,
its landing on the roof's top, the vertical travel scaled onto the rung spacing), every 5 frames: the hips, the
shoulders, the capture's own hands and feet (x from the rung plane, z from the roof's top, y), the head, and each
shoulder's reach to its rail at a few heights. Not part of the run.
Run: Blender -b --python-exit-code 1 --python tools/anim/diag_top.py -- --character CHAR.glb --out OUT
"""
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import rig as RIG  # noqa: E402

C.setup()
log = C.Log("diag_top")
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
REST_W = sk.rest_world()
H0 = REST_W[rg.hips].translation.z
B = rg.b
ARM = {x: sk.length(B(x, "upperarm"), B(x, "forearm")) + sk.length(B(x, "forearm"), B(x, "hand")) for x in RIG.SIDES}
RZ = sp["roof_z"]
out = {}
for c in CHAIN["clips"]:
    if c["kind"] not in ("end_top", "start_top"):
        continue
    act = bpy.data.actions["raw_" + c["source"]]
    fps_in = float(act["fps"])
    n_in = int(round(act.frame_range[1] - act.frame_range[0])) + 1
    n = int(round((n_in - 1) * FPS / fps_in)) + 1
    frames = L.read_action(act, sk.names, [i / FPS for i in range(n)], fps_in)
    z_off = (sp["rungs"] - c["landing_rung"]) * s_
    rows = []
    log("clip", c["clip"], c["source"], "frames", n, "z_off rungs", sp["rungs"] - c["landing_rung"], "contacts",
        {k: [(d["kind"], d["a"], d["b"], d.get("k")) for d in v] for k, v in c["contacts"].items()})
    for t in range(0, n, 5):
        b = {k: v.copy() for k, v in frames[t].items()}
        M = sk.world(b)
        H = M[rg.hips]
        p = H.translation
        newp = Vector((p.x, p.y, H0 + (p.z - H0) * ZF + z_off))
        sk.set_world(M, b, rg.hips, Matrix.Translation(newp - p) @ H)
        f = lambda v: [round(v.x - sp["rung_x"], 3), round(v.y, 3), round(v.z - RZ, 3)]  # noqa: E731
        row = dict(t=t, hips=f(M[rg.hips].translation), head=f(M[rg.head].translation))
        for x in RIG.SIDES:
            S_ = M[B(x, "upperarm")].translation
            row[x] = dict(sh=f(S_), hand=f(M[B(x, "hand")].translation), ankle=f(M[B(x, "foot")].translation),
                          toe=f(M[B(x, "toe")].translation))
            ry = L.rail_y(sp, x)
            row[x]["rail_reach"] = {str(h): round((Vector((sp["rung_x"], ry, RZ + h)) - S_).length / ARM[x], 2)
                                    for h in (0.2, 0.4, 0.6, 0.7)}
        rows.append(row)
        log(c["clip"], row)
    out[c["clip"]] = rows
C.write_json(C.out("work", "diag_top.json"), dict(scale=SCALE, zf=ZF, arm=ARM, rows=out))
log.done()
