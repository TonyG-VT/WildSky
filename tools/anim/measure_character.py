"""Measures a character from its own file, for the fit and the checks: <out>/character.json.

Its skeleton map (tools/anim/rigs/), its clips' frame rate, its height, the lengths of its legs, arms and hands,
where its shoulders, eyes, chin and face are, the boot's sole (heel, ball, toe) in the foot bone's frame, and how
thick each leg is along its length (the fit keeps the knees and shins clear of the rungs with these). Also checks
the numpy skinning (climb_lib.Skin) against Blender's own deformed mesh on one of the character's clips.
Run: Blender -b --python-exit-code 1 --python tools/anim/measure_character.py -- --character CHAR.glb [--out DIR]
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import rig as RIG  # noqa: E402

C.setup()
log = C.Log("measure_character")
fps = C.glb_anim_fps(C.CHAR)
sc = C.empty_scene(fps)
objs = C.import_glb(C.CHAR)
arm = next(o for o in objs if o.type == "ARMATURE")
mesh = next(o for o in objs if o.type == "MESH" and len(o.vertex_groups))
rg = RIG.find([b.name for b in arm.data.bones], C.opt("--rig"))
log("character", C.rel(C.CHAR), "rig map", rg.name, "bones", len(arm.data.bones), "clip rate", round(fps, 3))
ad = arm.animation_data
if ad:
    for t in ad.nla_tracks:
        t.mute = True
    ad.action = None
for pb in arm.pose.bones:
    pb.rotation_mode = "QUATERNION"
    pb.matrix_basis.identity()
bpy.context.view_layer.update()
sk = L.Skel(arm)
Mr = sk.rest_world()
P = L.mesh_points(mesh)
skin = L.Skin(mesh, arm, sk)
err_rest = float(np.abs(skin.points(Mr) - P).max())


def head(b):
    return Mr[b].translation.copy()


def mask(names, w=0.5):
    return skin.mask_of(names, w)


res = dict(file=C.rel(C.CHAR), name=C.CHAR_NAME, rig=rg.name, fps=fps, bones=len(arm.data.bones),
           armature_scale=C.r(arm.matrix_world.to_scale()), vertices=len(P))
res["height"] = C.r(P[:, 2].max() - P[:, 2].min())
res["floor"] = C.r(P[:, 2].min())
res["hip_height"] = C.r(head(rg.hips).z - P[:, 2].min())
sides = {}
for x in RIG.SIDES:
    b = lambda role: rg.b(x, role)  # noqa: E731
    th, ca, ft, toe = head(b("thigh")), head(b("calf")), head(b("foot")), head(b("toe"))
    ua, fa, hd = head(b("upperarm")), head(b("forearm")), head(b("hand"))
    tips = [Mr[f[-1]] @ Vector((0, arm.data.bones[f[-1]].length, 0)) for f in [rg.finger(x, "middle")]]
    d = dict(hip=C.r(th), knee=C.r(ca), ankle=C.r(ft), ball=C.r(toe), shoulder=C.r(ua), elbow=C.r(fa), wrist=C.r(hd),
             thigh=C.r((ca - th).length), shin=C.r((ft - ca).length), leg=C.r((ca - th).length + (ft - ca).length),
             upperarm=C.r((fa - ua).length), forearm=C.r((hd - fa).length),
             arm=C.r((fa - ua).length + (hd - fa).length), hand_to_mid_tip=C.r((tips[0] - hd).length),
             palm_socket_from_wrist=C.r((head(b("palm_socket")) - hd).length))
    # the boot's sole in the foot bone's frame (rest: the sole on the floor)
    Mf = Mr[b("foot")]
    Mi = Mf.inverted()
    fm = mask([b("foot"), b("toe")])
    Q = P[fm]
    lowz = Q[:, 2].min()
    S = Q[Q[:, 2] < lowz + 0.006]
    fwd_l = (Mi.to_3x3() @ Vector((1, 0, 0))).normalized()
    up_l = (Mi.to_3x3() @ Vector((0, 0, 1))).normalized()
    u = [(Mi @ Vector(q)).dot(fwd_l) for q in S]
    p_sole = Mi @ Vector((ft.x, ft.y, lowz))
    d["sole"] = dict(point=C.r(p_sole, 5), down=C.r(-up_l, 5), forward=C.r(fwd_l, 5), heel_u=C.r(min(u), 5),
                     toe_u=C.r(max(u), 5), ball_u=C.r((Mi @ toe).dot(fwd_l), 5), ankle_over_sole=C.r(ft.z - lowz),
                     boot_top=C.r(Q[:, 2].max() - lowz), width=C.r(Q[:, 1].max() - Q[:, 1].min()),
                     length=C.r(Q[:, 0].max() - Q[:, 0].min()))
    # leg thickness along the shin and the thigh: the largest distance of the leg's skin from the bone's line, in
    # 10 bins from the upper joint to the lower one, all round and toward the front (+X at rest)
    prof = {}
    for nm, a, c, bones in (("shin", ca, ft, [b("calf"), b("knee_share")] + b("calf_twist")),
                            ("thigh", th, ca, [b("thigh")] + b("thigh_twist"))):
        m = mask(bones, 0.3)
        V = P[m]
        ax = (c - a)
        ln = ax.length
        ax = np.array(ax.normalized())
        rel = V - np.array(a)
        t = rel @ ax / ln
        radial = rel - np.outer(rel @ ax, ax)
        rad = np.linalg.norm(radial, axis=1)
        front = radial[:, 0]
        bins = []
        for i in range(10):
            sel = (t >= i / 10.0) & (t < (i + 1) / 10.0)
            bins.append([round(float(rad[sel].max()), 4) if sel.any() else None,
                         round(float(front[sel].max()), 4) if sel.any() else None])
        prof[nm] = dict(from_to=[nm == "shin" and "knee" or "hip", nm == "shin" and "ankle" or "knee"], bins=bins,
                        max_radius=round(float(rad.max()), 4))
    d["leg_profile"] = prof
    sides[x] = d
res["side"] = sides
res["leg_length"] = C.r((sides["L"]["leg"] + sides["R"]["leg"]) / 2)
res["arm_length"] = C.r((sides["L"]["arm"] + sides["R"]["arm"]) / 2)
res["shoulder_height"] = C.r((head(rg.b("L", "upperarm")).z + head(rg.b("R", "upperarm")).z) / 2 - P[:, 2].min())
res["shoulder_half_width"] = C.r(abs(head(rg.b("L", "upperarm")).y - head(rg.b("R", "upperarm")).y) / 2)
hm = mask([rg.head] + rg.head_parts + rg.neck[-1:], 0.5)
H = P[hm]
eye = sum((head(e) for e in rg.eyes), Vector()) / max(1, len(rg.eyes)) if rg.eyes else head(rg.head)
res["head"] = dict(top=C.r(H[:, 2].max()), front=C.r(H[:, 0].max()), back=C.r(H[:, 0].min()),
                   half_width=C.r(max(abs(H[:, 1].min()), abs(H[:, 1].max()))),
                   chin=C.r(H[H[:, 0] > np.percentile(H[:, 0], 80)][:, 2].min()),
                   bone=C.r(head(rg.head)), eyes=C.r(eye))
res["eye_height"] = C.r(eye.z - P[:, 2].min())
res["torso"] = C.r((head(rg.b("L", "upperarm")) + head(rg.b("R", "upperarm"))).z / 2 - head(rg.hips).z)
tm = mask(rg.spine, 0.5)
T = P[tm]
res["chest_front"] = C.r(T[:, 0].max())
res["back"] = C.r(T[:, 0].min())
res["joints_rest"] = {n: C.r(Mr[n].translation) for n in sk.names}

# the skinning model against Blender's armature modifier, on a clip frame
acts = [a for a in bpy.data.actions]
test = None
for a in acts:
    if a.name.split(".")[0] not in rg.hand_poses.values() and a.frame_range[1] - a.frame_range[0] > 10:
        test = a
        break
if test is not None:
    L.assign(arm, test)
    f = int(test.frame_range[0] + (test.frame_range[1] - test.frame_range[0]) * 0.4)
    sc.frame_set(f)
    bpy.context.view_layer.update()
    basis = {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}
    M = sk.world(basis)
    Pb = L.mesh_points(mesh)
    res["skin_check"] = dict(action=test.name, frame=f, max_error_mm=round(1000 * float(np.abs(skin.points(M) - Pb).max()), 4),
                             rest_error_mm=round(1000 * err_rest, 4))
    log("skinning check", res["skin_check"])
C.write_json(C.out("character.json"), res)
log("height", res["height"], "hip", res["hip_height"], "leg", res["leg_length"], "arm", res["arm_length"],
    "shoulder", res["shoulder_height"], "eyes", res["eye_height"], "torso", res["torso"])
for x in RIG.SIDES:
    s = sides[x]
    log(x, "sole", s["sole"], "\n   shin", s["leg_profile"]["shin"], "\n   thigh", s["leg_profile"]["thigh"])
log("head", res["head"], "chest front", res["chest_front"], "back", res["back"])
log.done()
