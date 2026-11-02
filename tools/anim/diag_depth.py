"""Diagnostic (round 5): why the close-ups' labels and climb_check.py disagreed in round 4. For the frames the lead
named (climb_on_bottom f32, right foot on rung 1; f45 and f48, right hand on rung 6), prints the deepest skin of the
whole body in any solid (what render_climb.py's round-4 label showed), each body part's deepest in each solid, and
the contact's own limb in its own rung (what climb_check.py measured): all with supports.depth_into, the one
depth measure the close-ups, the check and the fit share (the referee's: radial inside a rung, the nearest face
inside a box). Not part of the run.
Run: Blender -b --python-exit-code 1 --python tools/anim/diag_depth.py -- --character CHAR.glb --clips GLB --trellis GLB
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import rig as RIG  # noqa: E402
import supports as SU  # noqa: E402

C.setup()
log = C.Log("diag_depth")
CH = C.read_json(C.out("character.json"), "character measurements")
CLIPS = C.opt("--clips") or C.out("%s-climb.glb" % CH["name"])
TRELLIS = C.opt("--trellis") or C.out("test-trellis.glb")
sc = C.empty_scene(CH["fps"])
objs = C.import_glb(TRELLIS)
sp = next(json.loads(o["trellis_spec"]) for o in objs if "trellis_spec" in o.keys())
solids = L.Solids(sp)
import bpy  # noqa: E402
acts_before = set(bpy.data.actions)
objs = C.import_glb(CLIPS)
arm = next(o for o in objs if o.type == "ARMATURE")
mesh = next(o for o in objs if o.type == "MESH" and len(o.vertex_groups))
acts = {a.name.split(".")[0]: a for a in bpy.data.actions if a not in acts_before}
if arm.animation_data:
    for t in arm.animation_data.nla_tracks:
        t.mute = True
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
PART = np.array([rg.part_of(b) for b in L.main_bones(mesh)])
M_FOOT = {x: L.weight_mask(mesh, [rg.b(x, "foot"), rg.b(x, "toe")], 0.5) for x in RIG.SIDES}
M_HAND = {x: L.weight_mask(mesh, [rg.b(x, "hand")] + rg.fingers(x), 0.5) for x in RIG.SIDES}
cases = [("climb_on_bottom", 32, "R", "foot", 1), ("climb_on_bottom", 45, "R", "hand", 6),
         ("climb_on_bottom", 48, "R", "hand", 6)]
out = []
for clip, f, x, limb, k in cases:
    L.assign(arm, acts[clip])
    sc.frame_set(int(acts[clip].frame_range[0]) + f)
    P = L.mesh_points(mesh)
    best, per = SU.deepest(P, solids, PART)
    kind, prm = SU.solid_of(solids, "rung.%02d" % k)
    m = M_FOOT[x] if limb == "foot" else M_HAND[x]
    own = float(SU.depth_into(P[m], kind, prm).max())
    row = dict(clip=clip, frame=f, contact="%s %s on rung %d" % (x, limb, k),
               whole_body_deepest_mm=round(1000 * best[0], 2), whole_body_part=PART[best[2]], whole_body_solid=best[1],
               contact_own_depth_mm=round(1000 * own, 2),
               parts_over_0mm={kk: round(1000 * v[0], 2) for kk, v in per.items() if v[0] > 0})
    out.append(row)
    log(row)
C.write_json(C.out("work", "diag_depth.json"), out)
log.done()
