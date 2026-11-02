"""Step 2a: put MoCap Online's ladder clips on the Skywright with Auto-Rig Pro (Quick Rig + Remap).

1. Imports the Skywright (read-only input) and turns its armature object to face -Y for the duration (Auto-Rig
   Pro builds humanoid rigs facing -Y; the capture faces -Y too). Nothing is applied: the turn is taken off
   again before saving, so the baked bone keys face +X as the Skywright always does.
2. Quick Rig, Preserve mode, on the Skywright's own 82-bone skeleton: Auto-Rig Pro builds its control rig
   (IK/FK arms and legs, fingers) and binds the Skywright's bones to it with constraints. Bones, names, rest
   pose and skin weights are untouched. Twist, share, eye, facial and socket bones are left to Quick Rig as
   orphan bones (they follow their parents).
3. Remap: the capture actor's skeleton (MotusMan, from the clip FBX files, scaled by the leg-length ratio
   SCALE) is retargeted onto the control rig for every clip in one batch: root motion on c_root_master,
   FK spine, neck, head, shoulders, arms and all 15 finger bones a hand, IK feet with knee poles.
4. Each remapped action is baked back onto the Skywright's own bones (visual transforms, every frame), the
   control rig and its constraints are removed, the armature's turn is undone, and the result is saved as
   local/out/work/retargeted.blend (actions raw_<source clip>) with a report in local/out/work/retarget.json.
Run: Blender -b --python-exit-code 1 --python tools/anim/retarget_arp.py
"""
import json
import math
import os
import sys
import time
import traceback

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

log = C.Log("retarget_arp")
WORK = C.out("work", "x")[:-1]
SRC_CLIPS = ["LDR_O12_Std_Rlx_To_Ascd_LU", "LDR_O12_Ascd_LU_Loop", "LDR_O12_Ascd_LU_To_Std_Rlx",
             "LDR_O12_Std_Rlx_Rev_To_Dscd_LU", "LDR_O12_Dscd_RU_Loop", "LDR_O12_Dscd_LU_Loop",
             "LDR_O12_Dscd_LU_To_Std_Rlx"]
mm = json.load(open(C.out("source", "motusman.json")))
sk = json.load(open(C.out("source", "skywright.json")))
SCALE = sk["leg_length"] / mm["leg_length"]   # the leg-length ratio (hip joint to ankle)
report = dict(scale=SCALE, steps={}, errors=[], clips={})


def step(name):
    report["steps"][name] = dict(t0=time.time())
    log("\n=== STEP", name)


def step_end(name, **info):
    s = report["steps"][name]
    s["seconds"] = round(time.time() - s.pop("t0"), 2)
    s.update(info)
    log("=== done", name, s)


def fail(where, e):
    tb = traceback.format_exc()
    log("ERROR in", where, repr(e))
    log(tb)
    report["errors"].append(dict(where=where, error=repr(e), traceback=tb[-3000:]))


def ctx(obj):
    """Only the 3D view is overridden: Auto-Rig Pro switches the active object itself while it works, so the
    active object must come from the view layer (activate()), not be pinned in the override."""
    activate(obj)
    return C.view3d_override()


def activate(obj):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    obj.hide_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


# ------------------------------------------------------------------------------------------------ Skywright
step("import_skywright")
sc = C.empty_scene(30)
objs = C.import_glb(C.SKYWRIGHT_GLB)
arm = next(o for o in objs if o.type == "ARMATURE")
mesh = next(o for o in objs if o.type == "MESH" and len(o.vertex_groups))
for o in objs:
    if o.type == "MESH" and o is not mesh:
        bpy.data.objects.remove(o, do_unlink=True)
for pb in arm.pose.bones:
    pb.custom_shape = None
    pb.rotation_mode = "QUATERNION"
ad = arm.animation_data
if ad:
    ad.action = None
    for tr in list(ad.nla_tracks):
        ad.nla_tracks.remove(tr)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
parents = {b.name: (b.parent.name if b.parent else None) for b in arm.data.bones}
log("skywright", arm.name, "scale", C.r(arm.scale), "bones", len(arm.data.bones), "mesh", mesh.name)
log("hierarchy", parents)
arm.rotation_mode = "XYZ"
arm.rotation_euler = (0.0, 0.0, -math.pi / 2)    # face -Y while Auto-Rig Pro works (undone before saving)
bpy.context.view_layer.update()
rest_world = {pb.name: (arm.matrix_world @ pb.matrix).copy() for pb in arm.pose.bones}
step_end("import_skywright", bones=len(arm.data.bones), parents=parents)

# ------------------------------------------------------------------------------------------------ Quick Rig
step("quick_rig")
rig = None
try:
    import addon_utils
    qmod = next(m for m in addon_utils.modules() if m.__name__.endswith("auto_rig_pro_quick_rig"))
    qr = sys.modules[qmod.__name__ + ".auto_rig_quick"]
    scn = bpy.context.scene
    scn.arp_quick_hold_update = True
    while len(scn.limb_map):
        scn.limb_map.remove(0)
    limbs = [
        dict(name="Spine.x", type="SPINE", side="CENTER", spine_amount=4, bone_01="Hip", bone_02="Waist",
             bone_03="Spine01", bone_04="Spine02"),
        dict(name="Head.x", type="HEAD", side="CENTER", bone_01="NeckTwist01", bone_02="Head", bone_04="NeckTwist02",
             neck_bones_amount=2),
    ]
    for s, side in (("L", "LEFT"), ("R", "RIGHT")):
        x = ".l" if s == "L" else ".r"
        limbs.append(dict(name="Arm" + x, type="ARM", side=side, bone_01=s + "_Clavicle", bone_02=s + "_Upperarm",
                          bone_04=s + "_Forearm", bone_06=s + "_Hand", twist_bones_amount=1, fingers="3",
                          thumb=s + "_Thumb1", index=s + "_Index1", middle=s + "_Mid1", ring=s + "_Ring1",
                          pinky=s + "_Pinky1"))
        limbs.append(dict(name="Leg" + x, type="LEG", side=side, bone_01=s + "_Thigh", bone_03=s + "_Calf",
                          bone_05=s + "_Foot", bone_06=s + "_ToeBase", leg_type="2", twist_bones_amount=1))
    for d in limbs:
        it = scn.limb_map.add()
        for k, v in d.items():
            setattr(it, k, v)
    scn.limb_map_index = 0
    scn.arp_quick_hold_update = False
    log("limbs", [(it.name, it.type, it.side, it.bone_01, it.bone_02, it.bone_04, it.bone_06) for it in scn.limb_map])
    # invoke() is a dialog; it stores these on the operator before execute(). Background mode has no dialog,
    # so they are set on the class and execute() is called directly.
    O = qr.ARP_OT_quick_make_rig
    O.base_armature_name = arm.name
    O.base_armature_pos = arm.location.copy()
    O.arp_ver_int = 37914
    O.arp_light = False
    O.error_mess = ""
    O.fingers_ctrl, O.toes_ctrl, O.tail_ctrl, O.spline_ctrl = {}, {}, {}, {}
    O.meshes_parented_to_bones, O.skin_dict = {}, {}
    activate(arm)
    before = set(bpy.data.objects)
    t0 = time.time()
    with bpy.context.temp_override(**ctx(arm)):
        res = bpy.ops.arp.quick_make_rig("EXEC_DEFAULT", mode="PRESERVE", match_to_rig=True, animation="NO_ANIM",
                                         arm_ik_fk="FK", leg_ik_fk="IK", remove_root=False, neck_auto_twist=False,
                                         show_in_front=False, preserve_volume=False, match_origin=True,
                                         hide_base_armature=False)
    log("quick_make_rig ->", res, round(time.time() - t0, 1), "s")
    new = [o for o in bpy.data.objects if o not in before]
    rig = next((o for o in bpy.data.objects if o.type == "ARMATURE" and "c_traj" in o.data.bones), None)
    log("new objects", [(o.name, o.type) for o in new], "rig", rig.name if rig else None)
    if rig:
        cbones = sorted(b.name for b in rig.data.bones if b.name.startswith("c_"))
        log("rig bones", len(rig.data.bones), "controllers", len(cbones))
        log("controllers", cbones)
    cns = {pb.name: [(c.type, getattr(c, "subtarget", "")) for c in pb.constraints] for pb in arm.pose.bones}
    log("skywright constraints", {k: v for k, v in cns.items() if v})
    report["quick_rig"] = dict(result=list(res), rig=rig.name if rig else None,
                               controllers=len([b for b in rig.data.bones if b.name.startswith("c_")]) if rig else 0,
                               constrained_bones=sum(1 for v in cns.values() if v),
                               unconstrained=[k for k, v in cns.items() if not v])
except Exception as e:  # noqa: BLE001
    fail("quick_rig", e)
if rig is None:
    C.write_json(os.path.join(WORK, "retarget.json"), report)
    raise SystemExit("Quick Rig made no control rig; see local/out/logs/retarget_arp.log")
bpy.context.view_layer.update()
moved = max((rest_world[pb.name].translation - (arm.matrix_world @ pb.matrix).translation).length
            for pb in arm.pose.bones)
log("Skywright rest pose after Quick Rig: largest bone move", round(moved * 1000, 3), "mm")
step_end("quick_rig", rest_moved_mm=round(moved * 1000, 3))

# ------------------------------------------------------------------------------------------------ the source
step("import_source")
src = None
acts = {}
for name in SRC_CLIPS:
    path = os.path.join(C.MOCAP, "Animation", "Root_Motion", name + ".fbx")
    a, meshes, act = C.import_fbx(path)
    for m in meshes:
        bpy.data.objects.remove(m, do_unlink=True)
    act.name = name
    act.use_fake_user = True
    acts[name] = act
    if src is None:
        src = a
        src.name = "MotusMan_src"
    else:
        bpy.data.objects.remove(a, do_unlink=True)
for a in bpy.data.actions:
    a["arp_remap"] = a.name in acts
src.matrix_world = Matrix.Scale(SCALE, 4) @ src.matrix_world   # the capture, scaled by the leg ratio
bpy.context.view_layer.update()
src.animation_data.action = acts[SRC_CLIPS[0]]
if len(acts[SRC_CLIPS[0]].slots):
    src.animation_data.action_slot = acts[SRC_CLIPS[0]].slots[0]
log("source", src.name, "matrix", [C.r(row, 5) for row in src.matrix_world], "actions",
    {n: list(a.frame_range) for n, a in acts.items()})
step_end("import_source", actions=list(acts))

# ------------------------------------------------------------------------------------------------ Remap
step("remap")
MAP = {"Hips": "c_root_master.x", "Spine": "c_spine_01.x", "Spine1": "c_spine_02.x", "Spine2": "c_spine_03.x",
       "Neck": "c_neck.x", "Head": "c_head.x"}
for S, x in (("Left", ".l"), ("Right", ".r")):
    MAP.update({S + "Shoulder": "c_shoulder" + x, S + "Arm": "c_arm_fk" + x, S + "ForeArm": "c_forearm_fk" + x,
                S + "Hand": "c_hand_fk" + x, S + "UpLeg": "c_thigh_fk" + x, S + "Leg": "c_leg_fk" + x,
                S + "Foot": "c_foot_ik" + x, S + "ToeBase": "c_toes_ik" + x if ("c_toes_ik" + x) in rig.data.bones
                else "c_toes_fk" + x})
    for fs, ft in (("Thumb", "thumb"), ("Index", "index"), ("Middle", "middle"), ("Ring", "ring"), ("Pinky", "pinky")):
        for k in (1, 2, 3):
            MAP[S + "Hand" + fs + str(k)] = "c_%s%d%s" % (ft, k, x)
missing = sorted(t for t in MAP.values() if t not in rig.data.bones)
log("map targets missing in the rig:", missing)
report["remap_missing_targets"] = missing
remapped = {}
try:
    scn = bpy.context.scene
    scn.target_rig = rig.name
    scn.source_rig = src.name
    log("source_action", scn.source_action)
    activate(rig)
    with bpy.context.temp_override(**ctx(rig)):
        r1 = bpy.ops.arp.build_bones_list()
    log("build_bones_list ->", r1, "items", len(scn.bones_map_v2))
    guessed = {it.source_bone: it.name for it in scn.bones_map_v2}
    scn.arp_remap_allow_root_update = False
    for it in scn.bones_map_v2:
        t = MAP.get(it.source_bone, "")
        it.name = t if t in rig.data.bones else ""
        it.set_as_root = it.source_bone == "Hips"
        it.ik = it.source_bone in ("LeftFoot", "RightFoot")
        it.ik_pole = ("c_leg_pole.l" if it.source_bone == "LeftFoot" else "c_leg_pole.r") if it.ik else ""
        it.location = False
    scn.arp_remap_allow_root_update = True
    log("mapping", [(it.source_bone, guessed.get(it.source_bone), it.name, it.set_as_root, it.ik, it.ik_pole,
                     it.ik_auto_pole) for it in scn.bones_map_v2])
    report["mapping"] = {it.source_bone: it.name for it in scn.bones_map_v2 if it.name}
    report["arp_guess"] = guessed
    scn.batch_retarget = True
    scn.arp_retarget_in_place = False
    before = set(a.name for a in bpy.data.actions)
    t0 = time.time()
    activate(rig)
    with bpy.context.temp_override(**ctx(rig)):
        r2 = bpy.ops.arp.retarget("EXEC_DEFAULT", interpolation_type="LINEAR", handle_type="DEFAULT",
                                  fake_user_action=True, only_existing_keyframes=False, clean_fk_rot=False,
                                  clean_ik_pole=False, extract_root_motion=False)
    log("retarget ->", r2, round(time.time() - t0, 1), "s")
    for a in bpy.data.actions:
        if a.name not in before:
            base = a.name[:-6] if a.name.endswith("_remap") else a.name
            remapped[base] = a
    log("remapped actions", {k: (v.name, list(v.frame_range)) for k, v in remapped.items()})
except Exception as e:  # noqa: BLE001
    fail("remap", e)
step_end("remap", actions={k: v.name for k, v in remapped.items()})
if not remapped:
    C.write_json(os.path.join(WORK, "retarget.json"), report)
    raise SystemExit("Remap made no actions; see local/out/logs/retarget_arp.log")

# ------------------------------------------------------------------------------------------------ bake
step("bake")
order = []
seen = set()


def walk(b):
    order.append(b.name)
    seen.add(b.name)
    for c in b.children:
        walk(c)


for b in arm.data.bones:
    if b.parent is None:
        walk(b)
src_feet = {}
baked = {}
rig.animation_data_create()
for base in SRC_CLIPS:
    act = remapped.get(base)
    if act is None:
        log("no remap for", base)
        continue
    rig.animation_data.action = act
    if len(act.slots):
        rig.animation_data.action_slot = act.slots[0]
    src.animation_data.action = acts[base]
    if len(acts[base].slots):
        src.animation_data.action_slot = acts[base].slots[0]
    f0, f1 = (int(round(v)) for v in acts[base].frame_range)
    frames = list(range(f0, f1 + 1))
    data = {n: [] for n in order}
    diag = []
    for f in frames:
        sc.frame_set(f)
        for n in order:
            pb = arm.pose.bones[n]
            M = arm.convert_space(pose_bone=pb, matrix=pb.matrix, from_space="POSE", to_space="LOCAL")
            loc, rot, scl = M.decompose()
            data[n].append((loc.copy(), rot.copy(), scl.copy()))
        row = {}
        for s, S in (("L", "Left"), ("R", "Right")):
            a_sky = (arm.matrix_world @ arm.pose.bones[s + "_Foot"].matrix).translation
            a_src = (src.matrix_world @ src.pose.bones[S + "Foot"].matrix).translation
            h_sky = (arm.matrix_world @ arm.pose.bones[s + "_Hand"].matrix).translation
            h_src = (src.matrix_world @ src.pose.bones[S + "Hand"].matrix).translation
            row[s] = dict(foot_err=(a_sky - a_src).length, hand_err=(h_sky - h_src).length)
        diag.append(row)
    new = bpy.data.actions.new("raw_" + base)
    new.use_fake_user = True
    slot = new.slots.new("OBJECT", arm.name)
    lay = new.layers.new("Layer")
    strip = lay.strips.new(type="KEYFRAME")
    cb = strip.channelbag(slot, ensure=True)
    lin = bpy.types.Keyframe.bl_rna.properties["interpolation"].enum_items["LINEAR"].value
    ts = [float(f - f0) for f in frames]          # every clip starts at frame 0
    for n in order:
        grp = cb.groups.new(n)
        rows = data[n]
        prev = None
        for i, (l, q, s_) in enumerate(rows):
            if prev is not None and q.dot(prev) < 0:
                q.negate()
            prev = q
        for path, comp, k in (("location", 0, 3), ("rotation_quaternion", 1, 4), ("scale", 2, 3)):
            for j in range(k):
                fc = cb.fcurves.new('pose.bones["%s"].%s' % (n, path), index=j)
                fc.group = grp
                fc.keyframe_points.add(len(ts))
                co = []
                for t, rr in zip(ts, rows):
                    co += [t, rr[comp][j]]
                fc.keyframe_points.foreach_set("co", co)
                fc.keyframe_points.foreach_set("interpolation", [lin] * len(ts))
                fc.update()
    new["source_clip"] = base
    new["source_frames"] = [f0, f1]
    baked[base] = new
    fe = {s: max(d[s]["foot_err"] for d in diag) for s in "LR"}
    he = {s: max(d[s]["hand_err"] for d in diag) for s in "LR"}
    report["clips"][base] = dict(frames=[f0, f1], remap_action=act.name, baked=new.name,
                                 ankle_vs_source_max_mm={s: round(1000 * v, 1) for s, v in fe.items()},
                                 wrist_vs_source_max_mm={s: round(1000 * v, 1) for s, v in he.items()})
    log("baked", base, "frames", f0, f1, "ankle vs scaled source (max mm)", report["clips"][base]["ankle_vs_source_max_mm"],
        "wrist vs scaled source (max mm)", report["clips"][base]["wrist_vs_source_max_mm"])
step_end("bake", clips=list(baked))

# ------------------------------------------------------------------------------------------------ clean and save
step("save")
try:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "arp_bound.blend"), copy=True)
except Exception as e:  # noqa: BLE001
    fail("save arp_bound", e)
for pb in arm.pose.bones:
    for c in list(pb.constraints):
        pb.constraints.remove(c)
for o in list(bpy.data.objects):
    if o not in (arm, mesh):
        bpy.data.objects.remove(o, do_unlink=True)
for a in list(bpy.data.actions):
    if not a.name.startswith("raw_"):
        bpy.data.actions.remove(a)
for coll in list(bpy.data.collections):
    if not coll.objects and not coll.children:
        bpy.data.collections.remove(coll)
arm.rotation_euler = (0.0, 0.0, 0.0)
arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.location = (0, 0, 0)
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.scale = (1, 1, 1)
mod = next((m for m in mesh.modifiers if m.type == "ARMATURE"), None)
if mod:
    mod.object = arm
mesh.parent = arm
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, "retargeted.blend"))
report["saved"] = os.path.join(WORK, "retargeted.blend")
step_end("save")
C.write_json(os.path.join(WORK, "retarget.json"), report)
log.done()
