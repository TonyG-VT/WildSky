"""Where does hand_grip's bar really sit? Poses the Skywright's hands in hand_grip (rest arms), measures the finger
skin against the README's bar line in each PalmSocket's axes, and fits the 30 mm bar line that the posed fingers
wrap best (no skin inside, every finger's last segments touching). Writes local/out/grip_fit.json.
Run: Blender -b --python-exit-code 1 --python tools/anim/grip_probe.py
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

log = C.Log("grip_probe")
C.empty_scene(30)
objs = C.import_glb(C.SKYWRIGHT_GLB)
arm = next(o for o in objs if o.type == "ARMATURE")
mesh = next(o for o in objs if o.type == "MESH" and len(o.vertex_groups))
acts = {a.name.split(".")[0]: a for a in bpy.data.actions}
log("actions", sorted(acts))
ad = arm.animation_data
log("nla tracks", [(t.name, t.mute, [s.action.name for s in t.strips]) for t in ad.nla_tracks] if ad else None,
    "active", ad.action.name if ad and ad.action else None)
if ad:
    for t in ad.nla_tracks:
        t.mute = True
act = acts["hand_grip"]
cb = L.channelbag(act)
fc = cb.fcurves.find('pose.bones["R_Index2"].rotation_quaternion', index=0)
log("hand_grip R_Index2 quat w keys", [tuple(k.co) for k in fc.keyframe_points] if fc else None, "range", tuple(act.frame_range))
L.assign(arm, act)
bpy.context.scene.frame_set(int(act.frame_range[0]))
bpy.context.view_layer.update()
held = {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}
L.assign(arm, None)            # keep the pose, without the action re-setting it on every update
for pb in arm.pose.bones:
    pb.rotation_mode = "QUATERNION"
    pb.matrix_basis = held[pb.name]
bpy.context.view_layer.update()
for b in ("R_Index1", "R_Index2", "R_Thumb1", "L_Mid2"):
    q = arm.pose.bones[b].matrix_basis.to_quaternion()
    log("posed", b, "angle deg", round(math.degrees(q.angle), 1))
P = L.mesh_points(mesh)
mainb = L.vertex_bones(mesh)
out = {}
for x in "LR":
    Ms = arm.matrix_world @ arm.pose.bones[x + "_PalmSocket"].matrix
    R = Ms.to_quaternion().normalized().to_matrix()
    t = Ms.translation
    Rn = np.array(R)
    hand = np.isin(mainb, L.FINGER_BONES[x] + [x + "_Hand"])
    S = (P[hand] - np.array(t)) @ Rn          # socket axes, metres
    names = mainb[hand]
    tips = {f: np.isin(names, ["%s_%s%d" % (x, f, k) for k in (2, 3)]) for f in ("Thumb", "Index", "Mid", "Ring", "Pinky")}

    def score(c, d, verbose=False):
        d = d / np.linalg.norm(d)
        v = S - c
        dist = np.linalg.norm(v - np.outer(v @ d, d), axis=1) - 0.015
        along = v @ d
        near = np.abs(along) < 0.05
        pen = max(0.0, -dist[near].min()) if near.any() else 0.0
        gaps = {f: float(dist[m & near].min()) if (m & near).any() else 0.1 for f, m in tips.items()}
        if verbose:
            return pen, gaps
        return 400 * pen + sum(max(0.0, g) for g in gaps.values()) + 0.2 * sum(max(0.0, -g) for g in gaps.values())

    bc, bd = L.GRIP_BAR[x]
    c0, d0 = np.array(bc), np.array(bd)
    pen0, gaps0 = score(c0, d0, True)
    log(x, "README bar: skin inside %.1f mm; finger gaps mm" % (1000 * pen0), {k: round(1000 * v, 1) for k, v in gaps0.items()})
    best = (score(c0, d0), c0, d0)
    for it in range(3):
        step = (0.004, 0.0015, 0.0005)[it]
        ang = (0.25, 0.08, 0.03)[it]
        cb_, db_ = best[1], best[2]
        for dy in np.linspace(-5, 5, 11) * step:
            for dz in np.linspace(-5, 5, 11) * step:
                for a1 in np.linspace(-2, 2, 5) * ang:
                    for a2 in np.linspace(-2, 2, 5) * ang:
                        c = cb_ + np.array([0.0, dy, dz])
                        d = db_ + np.array([0.0, a1, a2])
                        sc_ = score(c, d)
                        if sc_ < best[0]:
                            best = (sc_, c, d / np.linalg.norm(d))
    pen, gaps = score(best[1], best[2], True)
    log(x, "fitted bar: centre", np.round(best[1], 4), "dir", np.round(best[2], 3), "skin inside %.2f mm" % (1000 * pen),
        "finger gaps mm", {k: round(1000 * v, 2) for k, v in gaps.items()})
    out[x] = dict(centre=[float(v) for v in best[1]], dir=[float(v) for v in best[2]], inside_mm=1000 * pen,
                  gaps_mm={k: 1000 * v for k, v in gaps.items()}, readme_inside_mm=1000 * pen0,
                  readme_gaps_mm={k: 1000 * v for k, v in gaps0.items()})
    # close the fingers that stop short of that bar: each joint turned a little more about its own bend axis
    # (the bone's direction crossed with the palm's normal), knuckle 1 : middle 1 : end 0.8, until the finger's
    # skin is within 0.6 mm of the bar, never into it
    from mathutils import Quaternion
    c_b, d_b = best[1], best[2]
    n_palm = (arm.matrix_world.to_3x3().inverted() @ (Ms.to_3x3().normalized() @ Vector((0, 0, 1)))).normalized()
    fitted = {}
    for f in ("Thumb", "Index", "Mid", "Ring", "Pinky"):
        if gaps[f] <= 0.0008 or f == "Thumb":
            continue
        bones = ["%s_%s%d" % (x, f, k) for k in (1, 2, 3)]
        base = {b: arm.pose.bones[b].rotation_quaternion.copy() for b in bones}
        axes = {}
        for b in bones:
            bb = arm.data.bones[b]
            dvec = (bb.tail_local - bb.head_local).normalized()
            ax = dvec.cross(n_palm).normalized()
            axes[b] = (bb.matrix_local.to_3x3().inverted() @ ax).normalized()
        done = None
        for step in range(1, 61):
            dg = math.radians(0.5 * step)
            for b, k in zip(bones, (1.0, 1.0, 0.8)):
                arm.pose.bones[b].rotation_quaternion = base[b] @ Quaternion(axes[b], dg * k)
            bpy.context.view_layer.update()
            P2 = L.mesh_points(mesh)
            S2 = (P2[hand] - np.array(t)) @ Rn
            v = S2 - c_b
            dist = np.linalg.norm(v - np.outer(v @ d_b, d_b), axis=1) - 0.015
            near = np.abs(v @ d_b) < 0.05
            fm = tips[f] & near
            g = float(dist[fm].min())
            inside = float(max(0.0, -dist[near].min()))
            if inside > 0.0004:
                dg = math.radians(0.5 * (step - 1))
                for b, k in zip(bones, (1.0, 1.0, 0.8)):
                    arm.pose.bones[b].rotation_quaternion = base[b] @ Quaternion(axes[b], dg * k)
                bpy.context.view_layer.update()
                done = (math.degrees(dg), g, "stopped before going in")
                break
            if g <= 0.0006:
                done = (math.degrees(dg), g, "touching")
                break
        log(x, f, "closed by", done)
    bpy.context.view_layer.update()
    P2 = L.mesh_points(mesh)
    S2 = (P2[hand] - np.array(t)) @ Rn
    S_keep = S
    S = S2
    pen2, gaps2 = score(c_b, d_b, True)
    S = S_keep
    out[x]["closed_gaps_mm"] = {k: 1000 * v for k, v in gaps2.items()}
    out[x]["closed_inside_mm"] = 1000 * pen2
    out[x]["fingers"] = {b: list(arm.pose.bones[b].matrix_basis.to_quaternion()) for b in L.FINGER_BONES[x]}
    log(x, "after closing: skin inside %.2f mm, gaps mm" % (1000 * pen2), {k: round(1000 * v, 2) for k, v in gaps2.items()})
# the pose clip reader used by fit_climb.py, for comparison
poses = L.pose_clip_bases()
for b in ("R_Index2", "R_Thumb1"):
    log("pose_clip_bases hand_grip", b, round(math.degrees(poses["hand_grip"][b].to_quaternion().angle), 1))
C.write_json(C.out("grip_fit.json"), out)
log.done()
