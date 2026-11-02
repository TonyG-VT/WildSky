"""Diagnostics for the Auto-Rig Pro binding (local/out/work/arp_bound.blend): which Skywright bones leave their
rest pose when the control rig is at rest, and how far the baked feet and hands are from the scaled capture.
Run: Blender -b --python-exit-code 1 --python tools/anim/diag_bound.py
"""
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

log = C.Log("diag_bound")
bpy.ops.wm.open_mainfile(filepath=C.out("work", "arp_bound.blend"))
sc = bpy.context.scene
arm = bpy.data.objects["Armature"]
rig = bpy.data.objects["rig"]
src = bpy.data.objects["MotusMan_src"]
log("arm", C.r(arm.matrix_world.to_euler()), C.r(arm.scale), "rig", C.r(rig.matrix_world.translation),
    C.r(rig.matrix_world.to_euler()), C.r(rig.scale))
rig.animation_data.action = None
for pb in rig.pose.bones:
    pb.location = (0, 0, 0)
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.rotation_euler = (0, 0, 0)
    pb.scale = (1, 1, 1)
sc.frame_set(1)
bpy.context.view_layer.update()
rows = []
for pb in arm.pose.bones:
    rest = arm.matrix_world @ pb.bone.matrix_local
    pose = arm.matrix_world @ pb.matrix
    d = (rest.translation - pose.translation).length
    ang = rest.to_quaternion().rotation_difference(pose.to_quaternion()).angle
    rows.append((d, pb.name, C.r(rest.translation), C.r(pose.translation), round(ang * 57.3, 1)))
rows.sort(reverse=True)
for rw in rows[:30]:
    log("rest vs bound", "%.1f mm" % (1000 * rw[0]), rw[1], rw[2], rw[3], "deg", rw[4])
# where the rig's deform bones are
for n in ("root.x", "c_root_master.x", "c_traj", "foot.l", "c_foot_ik.l", "thigh_stretch.l", "leg_stretch.l", "Hip_qr_offset",
          "L_Foot_qr_offset", "L_Thigh_qr_offset", "L_Hand_qr_offset", "hand.l"):
    if n in rig.pose.bones:
        pb = rig.pose.bones[n]
        log("rig bone", n, "head", C.r(rig.matrix_world @ pb.head), "rest head", C.r(rig.matrix_world @ pb.bone.head_local))
for n in ("Hip", "L_Thigh", "L_Calf", "L_Foot", "L_ToeBase", "L_Upperarm", "L_Hand"):
    pb = arm.pose.bones[n]
    log("sky bone", n, "rest head", C.r(arm.matrix_world @ pb.bone.head_local), "bound head", C.r(arm.matrix_world @ pb.head))
    cns = [(c.type, c.target.name if c.target else None, c.subtarget, c.influence, getattr(c, "owner_space", ""),
            getattr(c, "target_space", ""), getattr(c, "mix_mode", "")) for c in pb.constraints]
    log("   constraints", cns)
# remapped clip: per-frame errors for one clip
act = bpy.data.actions.get("LDR_O12_Ascd_LU_Loop_remap")
rig.animation_data.action = act
if len(act.slots):
    rig.animation_data.action_slot = act.slots[0]
sa = bpy.data.actions["LDR_O12_Ascd_LU_Loop"]
src.animation_data.action = sa
if len(sa.slots):
    src.animation_data.action_slot = sa.slots[0]
for f in range(1, 44, 6):
    sc.frame_set(f)
    out = []
    for s, S in (("L", "Left"), ("R", "Right")):
        a_sky = arm.matrix_world @ arm.pose.bones[s + "_Foot"].head
        a_src = src.matrix_world @ src.pose.bones[S + "Foot"].head
        ik = rig.matrix_world @ rig.pose.bones["c_foot_ik" + (".l" if s == "L" else ".r")].head
        out.append("%s ankle sky %s src %s cfootik %s err %.1f" % (s, C.r(a_sky, 3), C.r(a_src, 3), C.r(ik, 3),
                                                                    1000 * (a_sky - a_src).length))
    hips_sky = arm.matrix_world @ arm.pose.bones["Hip"].head
    hips_src = src.matrix_world @ src.pose.bones["Hips"].head
    log("f", f, "hip sky", C.r(hips_sky, 3), "src", C.r(hips_src, 3), "|", " | ".join(out))
log.done()
