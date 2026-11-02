"""Where does the character's grip pose really close? Poses its hands in its grip clip (rig map: hand_poses.grip),
finds the bar line (the rig map's grip bar diameter) in each PalmSocket's axes that the posed fingers wrap best (no
skin inside, every finger's last segments touching), then closes any finger that stops short of that bar the last
few degrees. Writes <out>/grip_fit.json, which fit_climb.py and climb_check.py read for this character only.
Run: Blender -b --python-exit-code 1 --python tools/anim/grip_probe.py -- --character CHAR.glb
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import rig as RIG  # noqa: E402

C.setup()
log = C.Log("grip_probe")
CH = C.read_json(C.out("character.json"), "character measurements")
C.empty_scene(CH["fps"])
objs = C.import_glb(C.CHAR)
arm = next(o for o in objs if o.type == "ARMATURE")
mesh = next(o for o in objs if o.type == "MESH" and len(o.vertex_groups))
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
RAD = rg.grip_bar_d / 2
acts = {a.name.split(".")[0]: a for a in bpy.data.actions}
ad = arm.animation_data
if ad:
    for t in ad.nla_tracks:
        t.mute = True
act = acts[rg.hand_poses["grip"]]
L.assign(arm, act)
bpy.context.scene.frame_set(int(act.frame_range[0]))
bpy.context.view_layer.update()
held = {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}
L.assign(arm, None)            # keep the pose, without the action re-setting it on every update
for pb in arm.pose.bones:
    pb.rotation_mode = "QUATERNION"
    pb.matrix_basis = held[pb.name]
bpy.context.view_layer.update()
P = L.mesh_points(mesh)
mainb = L.main_bones(mesh)
out = {}
FING = ("thumb", "index", "middle", "ring", "pinky")
for x in RIG.SIDES:
    Ms = arm.matrix_world @ arm.pose.bones[rg.b(x, "palm_socket")].matrix
    Rn = np.array(Ms.to_quaternion().normalized().to_matrix())
    t = np.array(Ms.translation)
    hand = np.isin(mainb, rg.fingers(x) + [rg.b(x, "hand")])
    S = (P[hand] - t) @ Rn          # in the socket's axes, metres
    names = mainb[hand]
    tips = {f: np.isin(names, rg.finger(x, f)[1:]) for f in FING}

    def score(c, d, verbose=False, S_=None):
        S_ = S if S_ is None else S_
        d = d / np.linalg.norm(d)
        v = S_ - c
        dist = np.linalg.norm(v - np.outer(v @ d, d), axis=1) - RAD
        near = np.abs(v @ d) < 0.05
        pen = max(0.0, -dist[near].min()) if near.any() else 0.0
        gaps = {f: float(dist[m & near].min()) if (m & near).any() else 0.1 for f, m in tips.items()}
        if verbose:
            return pen, gaps
        return 400 * pen + sum(max(0.0, g) for g in gaps.values()) + 0.2 * sum(max(0.0, -g) for g in gaps.values())

    # a coarse search over the bar's place and slant in the socket's axes (it runs across the palm, along X), then
    # finer ones round the best
    best = None
    for cy in np.linspace(0.0, 0.06, 13):
        for cz in np.linspace(0.005, 0.045, 9):
            for a1 in np.radians(np.linspace(-30, 30, 7)):
                for a2 in np.radians(np.linspace(-30, 30, 7)):
                    c = np.array([0.0, cy, cz])
                    d = np.array([1.0 if x == "R" else -1.0, math.tan(a1), math.tan(a2)])
                    s_ = score(c, d)
                    if best is None or s_ < best[0]:
                        best = (s_, c, d / np.linalg.norm(d))
    for it in range(3):
        step = (0.002, 0.0008, 0.0003)[it]
        ang = (0.06, 0.02, 0.008)[it]
        cb_, db_ = best[1], best[2]
        for dy in np.linspace(-5, 5, 11) * step:
            for dz in np.linspace(-5, 5, 11) * step:
                for a1 in np.linspace(-2, 2, 5) * ang:
                    for a2 in np.linspace(-2, 2, 5) * ang:
                        c = cb_ + np.array([0.0, dy, dz])
                        d = db_ + np.array([0.0, a1, a2])
                        s_ = score(c, d)
                        if s_ < best[0]:
                            best = (s_, c, d / np.linalg.norm(d))
    pen, gaps = score(best[1], best[2], True)
    log(x, "fitted bar: centre", np.round(best[1], 4), "dir", np.round(best[2], 3), "skin inside %.2f mm" % (1000 * pen),
        "finger gaps mm", {k: round(1000 * v, 2) for k, v in gaps.items()})
    out[x] = dict(centre=[float(v) for v in best[1]], dir=[float(v) for v in best[2]], radius=RAD, inside_mm=1000 * pen,
                  gaps_mm={k: 1000 * v for k, v in gaps.items()})
    # close the fingers that stop short of that bar: each joint turned a little more about its own bend axis (the
    # bone's direction crossed with the palm's normal), knuckle 1 : middle 1 : end 0.8, until the finger's skin is
    # within 0.6 mm of the bar, never into it
    c_b, d_b = best[1], best[2]
    n_palm = (arm.matrix_world.to_3x3().inverted() @ (Ms.to_3x3().normalized() @ Vector((0, 0, 1)))).normalized()
    for f in FING:
        if gaps[f] <= 0.0008 or f == "thumb":
            continue
        bones = rg.finger(x, f)
        base = {b: arm.pose.bones[b].rotation_quaternion.copy() for b in bones}
        axes = {}
        for b in bones:
            bb = arm.data.bones[b]
            dvec = (bb.tail_local - bb.head_local).normalized()
            axes[b] = (bb.matrix_local.to_3x3().inverted() @ dvec.cross(n_palm).normalized()).normalized()
        done = None
        for stp in range(1, 61):
            dg = math.radians(0.5 * stp)
            for b, k in zip(bones, (1.0, 1.0, 0.8)):
                arm.pose.bones[b].rotation_quaternion = base[b] @ Quaternion(axes[b], dg * k)
            bpy.context.view_layer.update()
            S2 = (L.mesh_points(mesh)[hand] - t) @ Rn
            v = S2 - c_b
            dist = np.linalg.norm(v - np.outer(v @ d_b, d_b), axis=1) - RAD
            near = np.abs(v @ d_b) < 0.05
            g = float(dist[tips[f] & near].min())
            if float(max(0.0, -dist[near].min())) > 0.0004:
                dg = math.radians(0.5 * (stp - 1))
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
    S2 = (L.mesh_points(mesh)[hand] - t) @ Rn
    pen2, gaps2 = score(c_b, d_b, True, S2)
    out[x]["closed_gaps_mm"] = {k: 1000 * v for k, v in gaps2.items()}
    out[x]["closed_inside_mm"] = 1000 * pen2
    out[x]["fingers"] = {b: list(arm.pose.bones[b].matrix_basis.to_quaternion()) for b in rg.fingers(x)}
    log(x, "after closing: skin inside %.2f mm, gaps mm" % (1000 * pen2), {k: round(1000 * v, 2) for k, v in gaps2.items()})

# the flat press: the plane the press pose's palm and fingertips lie on (rig map: hand_poses.press), in the socket's
# axes: the direction straight into the surface and how far the socket is from it, with no skin past the plane
act = acts[rg.hand_poses["press"]]
L.assign(arm, act)
bpy.context.scene.frame_set(int(act.frame_range[0]))
bpy.context.view_layer.update()
held = {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}
L.assign(arm, None)
for pb in arm.pose.bones:
    pb.matrix_basis = held[pb.name]
bpy.context.view_layer.update()
P = L.mesh_points(mesh)
for x in RIG.SIDES:
    Ms = arm.matrix_world @ arm.pose.bones[rg.b(x, "palm_socket")].matrix
    Rn = np.array(Ms.to_quaternion().normalized().to_matrix())
    t = np.array(Ms.translation)
    hand = np.isin(mainb, rg.fingers(x) + [rg.b(x, "hand")])
    S = (P[hand] - t) @ Rn
    names = mainb[hand]
    palm = names == rg.b(x, "hand")
    tipm = {f: np.isin(names, rg.finger(x, f)[-1:]) for f in FING}
    best = None
    for a1 in np.radians(np.arange(-10, 41, 1.0)):          # tipped toward the fingers (about socket X)
        for a2 in np.radians(np.arange(-20, 21, 1.0)):      # tipped sideways (about socket Y)
            n = np.array([math.sin(a2), math.sin(a1) * math.cos(a2), math.cos(a1) * math.cos(a2)])
            h = S @ n
            sup = h.max()
            d = sup - h
            pg = float(d[palm].min())
            tg = [float(d[m].min()) for m in tipm.values() if m.any()]
            sc_ = pg + 0.5 * float(np.mean(tg)) + 0.25 * float(np.max(tg))
            if best is None or sc_ < best[0]:
                best = (sc_, n, float(sup), pg, tg)
    _, n, sup, pg, tg = best
    out[x]["press"] = dict(into=[float(v) for v in n], socket_to_surface=sup, palm_gap_mm=1000 * pg,
                           tip_gaps_mm=[round(1000 * v, 2) for v in tg])
    log(x, "press plane: into", np.round(n, 3), "socket %.1f mm short of it, palm %.1f mm off, fingertips mm" %
        (1000 * sup, 1000 * pg), [round(1000 * v, 1) for v in tg])
C.write_json(C.out("grip_fit.json"), out)
log.done()
