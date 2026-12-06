"""Diagnostic (round 5): how a boot standing on the ground lies in a clip, against its rest pose (soles flat on the
floor). Prints, for the given clip and frame, each boot's sole vertices (the support set) by height over the floor,
the sole's tilt (a plane fitted to them) and the foot and toe bones' turn from rest. Not part of the run.
Run: Blender -b --python-exit-code 1 --python tools/anim/diag_foot.py -- --character CHAR.glb --clip NAME --frame F
"""
import json
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import rig as RIG  # noqa: E402
import supports as SU  # noqa: E402
import bpy  # noqa: E402

C.setup()
log = C.Log("diag_foot")
CH = C.read_json(C.out("character.json"), "character measurements")
CLIPS = C.opt("--clips") or C.out("%s-climb.glb" % CH["name"])
clip, frame = C.opt("--clip", "climb_on_bottom"), int(C.opt("--frame", "2"))
sc = C.empty_scene(CH["fps"])
acts_before = set(bpy.data.actions)
objs = C.import_glb(CLIPS)
arm = next(o for o in objs if o.type == "ARMATURE")
mesh = next(o for o in objs if o.type == "MESH" and len(o.vertex_groups))
acts = {a.name.split(".")[0]: a for a in bpy.data.actions if a not in acts_before}
if arm.animation_data:
    for t in arm.animation_data.nla_tracks:
        t.mute = True
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
L.assign(arm, None)
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.context.view_layer.update()
P0 = L.mesh_points(mesh)
topo = SU.Topology(mesh)
J = {b.name: tuple(arm.matrix_world @ b.head_local) for b in arm.data.bones}
body = SU.Body(topo, rg, lambda n, w=0.5: L.weight_mask(mesh, n, w), P0, J, CH)
R0 = {b.name: (arm.matrix_world @ b.matrix).to_quaternion() for b in arm.pose.bones}
L.assign(arm, acts[clip])
sc.frame_set(int(acts[clip].frame_range[0]) + frame)
P = L.mesh_points(mesh)
nrm = topo.normals(P)
for x in RIG.SIDES:
    m = body.sole[x]
    Q = P[m]
    z = Q[:, 2]
    A = np.c_[Q[:, 0], Q[:, 1], np.ones(len(Q))]
    coef = np.linalg.lstsq(A, z, rcond=None)[0]
    tilt = math.degrees(math.atan(math.hypot(coef[0], coef[1])))
    turns = {}
    for role in ("foot", "toe"):
        bn = rg.b(x, role)
        q = (arm.matrix_world @ arm.pose.bones[bn].matrix).to_quaternion()
        d = R0[bn].rotation_difference(q)
        turns[role] = dict(angle_deg=round(math.degrees(d.angle), 1), axis=[round(v, 2) for v in d.axis])
    row = dict(side=x, sole_vertices=int(m.sum()), z_mm=[round(1000 * float(z.min()), 2), round(1000 * float(np.median(z)), 2),
                                                        round(1000 * float(z.max()), 2)],
               within_3mm=int((z <= z.min() + 0.003).sum()), facing_down=int((nrm[m][:, 2] < SU.FACING_DOWN).sum()),
               plane_tilt_deg=round(tilt, 2), plane_dz_dx=round(float(coef[0]), 4), plane_dz_dy=round(float(coef[1]), 4),
               turn_from_rest=turns)
    sel = m & (P[:, 2] >= -SU.BAND_IN) & (P[:, 2] <= SU.BAND_OUT) & (nrm[:, 2] < SU.FACING_DOWN)
    comps = topo.components(sel)
    row["band"] = int(sel.sum())
    row["components"] = [len(c) for c in comps[:8]]
    row["component_sizes_mm"] = [round(1000 * SU.diameter(P[c]), 1) for c in comps[:4]]
    w = topo.weld[np.nonzero(sel)[0]]
    row["welded_in_band"] = int(len(np.unique(w)))
    e = topo.edges
    inb = np.zeros(topo.weld.max() + 1, dtype=bool)
    inb[w] = True
    row["edges_in_band"] = int((inb[e[:, 0]] & inb[e[:, 1]]).sum())
    log(row)
log.done()
