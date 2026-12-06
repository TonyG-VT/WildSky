"""Measures a character from its own file, for the fit and the checks: <out>/character.json.

Its skeleton map (tools/anim/rigs/), its clips' frame rate, its height, the lengths of its legs, arms and hands,
where its shoulders, eyes, chin and face are, the boot's sole (heel, ball, toe) in the foot bone's frame, and how
thick each leg is along its length (the fit keeps the knees and shins clear of the rungs with these). Also checks
the numpy skinning (climb_lib.Skin) against Blender's own deformed mesh on one of the character's clips.
Run: Blender -b --python-exit-code 1 --python tools/anim/measure_character.py -- --character CHAR.glb [--out DIR]
"""
import math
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
# round 5: the torso's front and back along its height (the belly on the coping is placed from these), the knuckle
# span (a palm's patch on the roof), and whether the sole set the supports use covers the boot skin that touches
# the floor at rest (the soles are on the floor there)
hz = head(rg.hips).z
sz = (head(rg.b("L", "upperarm")).z + head(rg.b("R", "upperarm")).z) / 2
tm2 = mask([rg.hips] + ([rg.pelvis] if rg.pelvis else []) + rg.spine, 0.5)
T2 = P[tm2]
prof = []
for i in range(10):
    z0 = hz - 0.08 + (sz - hz + 0.08) * i / 10.0
    z1 = hz - 0.08 + (sz - hz + 0.08) * (i + 1) / 10.0
    sel = (T2[:, 2] >= z0) & (T2[:, 2] < z1)
    if sel.any():
        prof.append([round(float((z0 + z1) / 2 - hz), 4), round(float(T2[sel, 0].max() - head(rg.hips).x), 4),
                     round(float(T2[sel, 0].min() - head(rg.hips).x), 4)])
res["torso_profile"] = dict(about="[height over the hip joint, front x, back x] of the torso's skin, metres from the "
                                  "hips joint, at rest", rows=prof)
res["knuckle_span"] = {x: C.r((head(rg.finger(x, "index")[0]) - head(rg.finger(x, "pinky")[0])).length) for x in RIG.SIDES}
me = mesh.data
me.calc_loop_triangles()
tris = np.array([t.vertices[:] for t in me.loop_triangles], dtype=np.int64)
fn = np.cross(P[tris[:, 1]] - P[tris[:, 0]], P[tris[:, 2]] - P[tris[:, 0]])
_, weld = np.unique(np.round(P * 1e5).astype(np.int64), axis=0, return_inverse=True)
weld = weld.ravel()
vn = np.zeros((weld.max() + 1, 3))
for k in range(3):
    np.add.at(vn, weld[tris[:, k]], fn)
vn = vn[weld]                                          # (shared across the glTF seams' welded copies)
vn /= np.maximum(np.linalg.norm(vn, axis=1), 1e-12)[:, None]
cov = {}
for x in RIG.SIDES:
    boot = mask([rg.b(x, "foot"), rg.b(x, "toe")], 0.5)
    sole = boot & (P[:, 2] <= P[:, 2].min() + 0.008) & (vn[:, 2] < -0.5)
    touch = boot & (P[:, 2] <= P[:, 2].min() + 0.003)
    cov[x] = dict(touching=int(touch.sum()), sole=int(sole.sum()), touching_in_sole=int((touch & sole).sum()),
                  share=round(float((touch & sole).sum()) / max(1, int(touch.sum())), 3))
res["sole_cover"] = cov
log("torso profile", prof, "knuckle span", res["knuckle_span"], "sole cover", cov)

# ------------------------------------------------------------------------------------------------ mass
# the centre of mass at uniform density from the closed skin (climb_lib.Mass); how closed the skin is decides
# whether that works: the centre found from two reference points a metre apart must agree
mass = L.Mass(mesh)
V, com = mass.volume_centre(P)
part_v = np.array([rg.part_of(b) for b in skin.main])
pv = mass.part_volumes(P, part_v)
tot = sum(pv.values())
res["mass"] = dict(method="uniform density inside the closed skin (signed tetrahedra, divergence theorem; the skin's "
                          "few holes capped by fans to each hole's centre)",
                   edges=mass.edges, open_edges=mass.open_edges, nonmanifold_edges=mass.nonmanifold_edges,
                   holes=len(mass.caps),
                   closure_mm=round(mass.closure_mm(P), 4), volume_l=round(1000 * V, 3), rest_com=C.r(com),
                   rest_com_over_ankles=C.r(com - (head(rg.b("L", "foot")) + head(rg.b("R", "foot"))) / 2),
                   rest_com_height_share=round(float(com[2] - P[:, 2].min()) / float(P[:, 2].max() - P[:, 2].min()), 3),
                   part_volume_share={k: round(v / tot, 3) for k, v in sorted(pv.items())})
log("mass", res["mass"])
if res["mass"]["closure_mm"] > 2.0:
    raise SystemExit("the skin is not closed enough (the centre of mass moves %.1f mm when the reference point moves "
                     "25 cm): the uniform-density centre of mass can't be used; add a segment-mass table"
                     % res["mass"]["closure_mm"])

# ------------------------------------------------------------------------------------------------ wrists, elbows
# is the rest pose the forearm's neutral mid-position (palms down, thumbs forward)? and the elbow's hinge axis at
# rest: anatomically square to the forearm and the palm (the elbow bends the forearm forward); measured here from
# the character's own clips (the bend axis as each upper arm carries it, mapped back to the rest pose)
wr = {}
for x in RIG.SIDES:
    Ms = Mr[rg.b(x, "palm_socket")]
    R = Ms.to_quaternion().normalized()
    n = R @ Vector((0, 0, 1))
    th = R @ Vector((1, 0, 0)) * (1 if x == "R" else -1)
    u0, f0 = L.arm_rest(sk, rg, x)
    wr[x] = dict(palm_normal=C.r(n), thumb=C.r(th), forearm=C.r(f0),
                 palm_from_down_deg=round(math.degrees(n.angle(Vector((0, 0, -1)))), 1),
                 thumb_from_forward_deg=round(math.degrees(th.angle(Vector((1, 0, 0)))), 1))
res["wrist_rest"] = wr
log("rest wrists (neutral = palm down, thumb forward)", wr)

acts = [a for a in bpy.data.actions]
hinge = {x: [] for x in RIG.SIDES}
for a in acts:
    if a.name.split(".")[0] in rg.hand_poses.values() or a.frame_range[1] - a.frame_range[0] < 10:
        continue
    L.assign(arm, a)
    f0_, f1_ = int(a.frame_range[0]), int(a.frame_range[1])
    for f in range(f0_, f1_ + 1, 3):
        sc.frame_set(f)
        Mk = sk.world({pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones})
        for x in RIG.SIDES:
            ua, fa, hd = rg.b(x, "upperarm"), rg.b(x, "forearm"), rg.b(x, "hand")
            u = Mk[fa].translation - Mk[ua].translation
            v = Mk[hd].translation - Mk[fa].translation
            if u.angle(v) < math.radians(25):
                continue
            nrm = u.cross(v).normalized()
            Aq = L.rot_of(Mk[ua]) @ L.rest_world_rot(sk, ua).inverted()
            hinge[x].append(Aq.inverted() @ nrm)
hinge_out = {}
for x in RIG.SIDES:
    u0, f0 = L.arm_rest(sk, rg, x)
    anat = u0.cross(Vector((1.0, 0.0, 0.0))).normalized()     # bending forward: forearm toward +X
    if hinge[x]:
        m = sum(hinge[x], Vector()).normalized()
        spread = sorted(math.degrees(h.angle(m)) for h in hinge[x])
        hinge_out[x] = dict(measured=C.r(m), samples=len(hinge[x]), spread_median_deg=round(spread[len(spread) // 2], 1),
                            anatomical=C.r(anat), measured_from_anatomical_deg=round(math.degrees(m.angle(anat)), 1))
    else:
        hinge_out[x] = dict(measured=None, samples=0, anatomical=C.r(anat))
    # used: the anatomical axis (square to the rest arm, the forearm bending forward), unless the clips clearly
    # disagree (then their axis, reported)
    use = anat
    if hinge[x] and hinge_out[x]["measured_from_anatomical_deg"] > 25 and hinge_out[x]["spread_median_deg"] < 15:
        use = Vector(hinge_out[x]["measured"])
    use = (use - u0 * use.dot(u0)).normalized()
    hinge_out[x]["used"] = C.r(use, 5)
res["elbow_hinge"] = hinge_out
log("elbow hinge at rest", hinge_out)

# the skinning model against Blender's armature modifier, on a clip frame
test = None
for a in acts:
    if a.name.split(".")[0] not in rg.hand_poses.values() and a.frame_range[1] - a.frame_range[0] > 10:
        test = a
        break
if test is None:
    raise SystemExit("no body clip in the character's file to test the skinning model on")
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
if max(res["skin_check"]["max_error_mm"], res["skin_check"]["rest_error_mm"]) > 0.1:
    raise SystemExit("the numpy skinning model is %.3f mm off Blender's own deformation: the fit's tests would be "
                     "wrong" % max(res["skin_check"]["max_error_mm"], res["skin_check"]["rest_error_mm"]))
C.write_json(C.out("character.json"), res)
log("height", res["height"], "hip", res["hip_height"], "leg", res["leg_length"], "arm", res["arm_length"],
    "shoulder", res["shoulder_height"], "eyes", res["eye_height"], "torso", res["torso"])
for x in RIG.SIDES:
    s = sides[x]
    log(x, "sole", s["sole"], "\n   shin", s["leg_profile"]["shin"], "\n   thigh", s["leg_profile"]["thigh"])
log("head", res["head"], "chest front", res["chest_front"], "back", res["back"])
log.done()
