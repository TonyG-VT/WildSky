"""Step 2a: put the capture's climb clips on the character with Auto-Rig Pro (Quick Rig + Remap).

1. Imports the character (read-only input) and turns its armature object to face -Y for the duration (Auto-Rig
   Pro builds humanoid rigs facing -Y). Nothing is applied: the turn is taken off again before saving, so the
   baked bone keys face the character's own forward (the rig map's "forward") as always.
2. Quick Rig, Preserve mode, on the character's own skeleton, with its limbs named by the rig map
   (tools/anim/rigs/): Auto-Rig Pro builds its control rig and binds the character's bones to it with
   constraints. Bones, names, rest pose and skin weights are untouched.
3. Remap: the capture actor's skeleton (the source map, tools/anim/sources/), turned so it faces -Y with its
   ladder at the origin and scaled by the leg-length ratio, is retargeted onto the control rig for every clip of
   the climb in one batch: root motion on c_root_master, FK spine, neck, head, shoulders, arms and all 15 finger
   bones a hand, IK feet with knee poles. Every bone of the actor is either mapped by role or listed by the source
   map as unused; any other bone stops the run.
4. Each remapped action is baked back onto the character's own bones (visual transforms, every frame of the
   capture, at the capture's own frame rate), the control rig and its constraints are removed, the armature's
   turn is undone, and the result is saved as <out>/work/retargeted.blend (actions raw_<source clip>, each with
   its frame rate in act["fps"]) with a report in <out>/work/retarget.json.
Run: Blender -b --python-exit-code 1 --python tools/anim/retarget_arp.py -- --character CHAR.glb
"""
import math
import os
import sys
import time
import traceback

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import rig as RIG  # noqa: E402
import source as SRC  # noqa: E402

C.setup()
log = C.Log("retarget_arp")
WORK = C.out("work", "x")[:-1]
S = SRC.load(C.IN, C.opt("--source"))
CH = C.read_json(C.out("character.json"), "character measurements")
ACTOR = C.read_json(C.out("source", "actor.json"), "source measurements")
LAD = C.read_json(C.out("source", "ladders.json"), "ladder measurements")[S.size]
CHAIN = C.read_json(C.out("source", "chain.json"), "the climb's clips")
# (round 7: and each entry's fallback clip, so fit_climb.py can fall back without another retarget)
SRC_CLIPS = [c["source"] for c in CHAIN["clips"]] + [c["fallback"]["source"] for c in CHAIN["clips"] if c.get("fallback")]
SCALE = CH["leg_length"] / ACTOR["leg_length"]   # the leg-length ratio (hip joint to ankle)
report = dict(scale=SCALE, steps={}, errors=[], clips={})


class RetargetError(RuntimeError):
    pass


def step(name):
    report["steps"][name] = dict(t0=time.time())
    log("\n=== STEP", name)


def step_end(name, **info):
    s = report["steps"][name]
    s["seconds"] = round(time.time() - s.pop("t0"), 2)
    s.update(info)
    log("=== done", name, s)


def activate(obj):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    obj.hide_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def ctx(obj):
    """Only the 3D view is overridden: Auto-Rig Pro switches the active object itself while it works, so the
    active object must come from the view layer (activate()), not be pinned in the override."""
    activate(obj)
    return C.view3d_override()


def yaw_to_minus_y(v):
    """The turn about Z (radians) that points the horizontal direction v along -Y."""
    return math.atan2(-1.0, 0.0) - math.atan2(v[1], v[0])


# ------------------------------------------------------------------------------------------------ character
step("import_character")
sc = C.empty_scene(CHAIN["clips"][0]["fps"])
objs = C.import_glb(C.CHAR)
arm = next(o for o in objs if o.type == "ARMATURE")
mesh = next(o for o in objs if o.type == "MESH" and len(o.vertex_groups))
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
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
fwd = {"+X": (1, 0), "-X": (-1, 0), "+Y": (0, 1), "-Y": (0, -1)}[rg.spec.get("forward", "+X")]
TURN = yaw_to_minus_y(fwd)
arm.rotation_mode = "XYZ"
arm.rotation_euler = (0.0, 0.0, TURN)     # face -Y while Auto-Rig Pro works (undone before saving)
bpy.context.view_layer.update()
rest_world = {pb.name: (arm.matrix_world @ pb.matrix).copy() for pb in arm.pose.bones}
step_end("import_character", bones=len(arm.data.bones), rig=rg.name, turn_deg=round(math.degrees(TURN), 1))

# ------------------------------------------------------------------------------------------------ Quick Rig
step("quick_rig")
import addon_utils  # noqa: E402

qmod = next(m for m in addon_utils.modules() if m.__name__.endswith("auto_rig_pro_quick_rig"))
qr = sys.modules[qmod.__name__ + ".auto_rig_quick"]
scn = bpy.context.scene
scn.arp_quick_hold_update = True
while len(scn.limb_map):
    scn.limb_map.remove(0)
spine = [rg.hips] + rg.spine
lim_spine = dict(name="Spine.x", type="SPINE", side="CENTER", spine_amount=len(spine))
for i, bn in enumerate(spine):
    lim_spine["bone_%02d" % (i + 1)] = bn
lim_head = dict(name="Head.x", type="HEAD", side="CENTER", bone_01=rg.neck[0], bone_02=rg.head,
                neck_bones_amount=len(rg.neck))
if len(rg.neck) > 1:
    lim_head["bone_04"] = rg.neck[-1]
limbs = [lim_spine, lim_head]
# round 7 (Grok round 6, finding 9): Quick Rig's finger setup from the rig map's own bones per finger (its choices:
# 3 bones a finger, or 4 with the metacarpal), not a fixed "3"
_nf = sorted({len(rg.finger(x, f)) for x in RIG.SIDES for f in ("index", "middle", "ring", "pinky")})
if len(_nf) != 1 or _nf[0] not in (3, 4):
    raise SystemExit("rig map %s: Quick Rig takes 3 or 4 bones a finger (all fingers alike); the map has %s" % (rg.name, _nf))
FINGERS_SETUP = str(_nf[0])
log("fingers: %s bones a finger (from the rig map)" % FINGERS_SETUP)
for x, side in (("L", "LEFT"), ("R", "RIGHT")):
    sfx = ".l" if x == "L" else ".r"
    limbs.append(dict(name="Arm" + sfx, type="ARM", side=side, bone_01=rg.b(x, "clavicle"), bone_02=rg.b(x, "upperarm"),
                      bone_04=rg.b(x, "forearm"), bone_06=rg.b(x, "hand"), twist_bones_amount=1, fingers=FINGERS_SETUP,
                      thumb=rg.finger(x, "thumb")[0], index=rg.finger(x, "index")[0], middle=rg.finger(x, "middle")[0],
                      ring=rg.finger(x, "ring")[0], pinky=rg.finger(x, "pinky")[0]))
    limbs.append(dict(name="Leg" + sfx, type="LEG", side=side, bone_01=rg.b(x, "thigh"), bone_03=rg.b(x, "calf"),
                      bone_05=rg.b(x, "foot"), bone_06=rg.b(x, "toe"), leg_type="2", twist_bones_amount=1))
for d in limbs:
    it = scn.limb_map.add()
    for k, v in d.items():
        setattr(it, k, v)
scn.limb_map_index = 0
scn.arp_quick_hold_update = False
log("limbs", [(it.name, it.type, it.side, it.bone_01, it.bone_02, it.bone_04, it.bone_06) for it in scn.limb_map])
# invoke() is a dialog; it stores these on the operator before execute(). Background mode has no dialog, so they
# are set on the class and execute() is called directly.
O = qr.ARP_OT_quick_make_rig
O.base_armature_name = arm.name
O.base_armature_pos = arm.location.copy()
O.arp_ver_int = 37914
O.arp_light = False
O.error_mess = ""
O.fingers_ctrl, O.toes_ctrl, O.tail_ctrl, O.spline_ctrl = {}, {}, {}, {}
O.meshes_parented_to_bones, O.skin_dict = {}, {}
activate(arm)
t0 = time.time()
with bpy.context.temp_override(**ctx(arm)):
    res = bpy.ops.arp.quick_make_rig("EXEC_DEFAULT", mode="PRESERVE", match_to_rig=True, animation="NO_ANIM",
                                     arm_ik_fk="FK", leg_ik_fk="IK", remove_root=False, neck_auto_twist=False,
                                     show_in_front=False, preserve_volume=False, match_origin=True,
                                     hide_base_armature=False)
log("quick_make_rig ->", res, round(time.time() - t0, 1), "s")
rig = next((o for o in bpy.data.objects if o.type == "ARMATURE" and "c_traj" in o.data.bones), None)
if rig is None:
    C.write_json(os.path.join(WORK, "retarget.json"), report)
    raise SystemExit("Quick Rig made no control rig; see the retarget_arp log")
bpy.context.view_layer.update()
rig.animation_data_create()
rig.animation_data.action = None
for pb in rig.pose.bones:
    pb.location = (0, 0, 0)
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.rotation_euler = (0, 0, 0)
    pb.scale = (1, 1, 1)
bpy.context.view_layer.update()
moved = max((rest_world[pb.name].translation - (arm.matrix_world @ pb.matrix).translation).length for pb in arm.pose.bones)
step_end("quick_rig", controllers=len([b for b in rig.data.bones if b.name.startswith("c_")]),
         rest_moved_mm=round(moved * 1000, 3))

# ------------------------------------------------------------------------------------------------ the source
step("import_source")
src = None
acts = {}
fps_of = {}
for name in SRC_CLIPS:
    a, meshes, act, fps = C.import_fbx(S.clip_path(name))
    S.check([b.name for b in a.data.bones])
    for m in meshes:
        bpy.data.objects.remove(m, do_unlink=True)
    act.name = name
    act.use_fake_user = True
    acts[name] = act
    fps_of[name] = fps
    if src is None:
        src = a
        src.name = "actor_src"
    else:
        bpy.data.objects.remove(a, do_unlink=True)
C.set_fps(sc, fps_of[SRC_CLIPS[0]])
for a in bpy.data.actions:
    a["arp_remap"] = a.name in acts
ax = LAD["axes"]
face = [0.0, 0.0]
face[ax["out"]] = ax["wall_side"]                 # the climber faces the wall, across the rung plane
centre = [0.0, 0.0, 0.0]
centre[ax["along"]] = LAD["centre_along"]
centre[ax["out"]] = ax["plane"]
src.matrix_world = Matrix.Scale(SCALE, 4) @ Matrix.Rotation(yaw_to_minus_y(face), 4, "Z") @ \
    Matrix.Translation(-Vector(centre)) @ src.matrix_world
bpy.context.view_layer.update()
src.animation_data.action = acts[SRC_CLIPS[0]]
if len(acts[SRC_CLIPS[0]].slots):
    src.animation_data.action_slot = acts[SRC_CLIPS[0]].slots[0]
step_end("import_source", actions=list(acts), fps=fps_of, scale=SCALE)

# ------------------------------------------------------------------------------------------------ Remap
step("remap")
MAP = {S.hips: "c_root_master.x", S.head: "c_head.x"}
arp_spine = sorted(b.name for b in rig.data.bones if b.name.startswith("c_spine_") and b.name.endswith(".x")
                   and b.name[8:10].isdigit())
for bn, tgt in zip(S.spine, arp_spine):
    MAP[bn] = tgt
if len(S.spine) > len(arp_spine):
    raise RetargetError("the actor has %d spine bones, the control rig %d spine controls" % (len(S.spine), len(arp_spine)))
arp_neck = ["c_neck.x"] + sorted(b.name for b in rig.data.bones if b.name.startswith("c_subneck_"))
for bn, tgt in zip(S.neck, arp_neck):
    MAP[bn] = tgt
ARP_FINGER = {"thumb": "thumb", "index": "index", "middle": "middle", "ring": "ring", "pinky": "pinky"}
for x in S.sides:
    sfx = ".l" if x == "L" else ".r"
    MAP.update({S.b(x, "shoulder"): "c_shoulder" + sfx, S.b(x, "upperarm"): "c_arm_fk" + sfx,
                S.b(x, "forearm"): "c_forearm_fk" + sfx, S.b(x, "hand"): "c_hand_fk" + sfx,
                S.b(x, "upleg"): "c_thigh_fk" + sfx, S.b(x, "leg"): "c_leg_fk" + sfx, S.b(x, "foot"): "c_foot_ik" + sfx,
                S.b(x, "toe"): ("c_toes_ik" + sfx) if ("c_toes_ik" + sfx) in rig.data.bones else "c_toes_fk" + sfx})
    for f, af in ARP_FINGER.items():
        for k, bn in enumerate(S.side[x]["fingers"][f]):
            MAP[bn] = "c_%s%d%s" % (af, k + 1, sfx)
IK_FEET = {S.b(x, "foot"): "c_leg_pole" + (".l" if x == "L" else ".r") for x in S.sides}
missing = sorted(t for t in MAP.values() if t not in rig.data.bones)
if missing:
    raise RetargetError("the control rig lacks these targets: %s" % missing)
scn = bpy.context.scene
scn.target_rig = rig.name
scn.source_rig = src.name
activate(rig)
with bpy.context.temp_override(**ctx(rig)):
    r1 = bpy.ops.arp.build_bones_list()
log("build_bones_list ->", r1, "items", len(scn.bones_map_v2))
guessed = {it.source_bone: it.name for it in scn.bones_map_v2}
loose = [it.source_bone for it in scn.bones_map_v2 if it.source_bone not in MAP and it.source_bone not in S.unused]
if loose:
    raise RetargetError("source bones with no target that the source map doesn't list as unused: %s" % loose)
scn.arp_remap_allow_root_update = False
for it in scn.bones_map_v2:
    t = MAP.get(it.source_bone, "")
    it.name = t
    it.set_as_root = it.source_bone == S.hips
    it.ik = it.source_bone in IK_FEET
    it.ik_pole = IK_FEET.get(it.source_bone, "")
    it.location = False
scn.arp_remap_allow_root_update = True
unmapped_left = [it.source_bone for it in scn.bones_map_v2 if not it.name and it.source_bone not in S.unused]
if unmapped_left:
    raise RetargetError("source bones left without a target: %s" % unmapped_left)
log("mapping", [(it.source_bone, guessed.get(it.source_bone), it.name, it.set_as_root, it.ik, it.ik_pole)
                for it in scn.bones_map_v2])
report["mapping"] = {it.source_bone: it.name for it in scn.bones_map_v2 if it.name}
report["unused"] = [it.source_bone for it in scn.bones_map_v2 if not it.name]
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
remapped = {}
for a in bpy.data.actions:
    if a.name not in before:
        base = a.name[:-6] if a.name.endswith("_remap") else a.name
        remapped[base] = a
step_end("remap", actions={k: v.name for k, v in remapped.items()})
if not all(n in remapped for n in SRC_CLIPS):
    C.write_json(os.path.join(WORK, "retarget.json"), report)
    raise SystemExit("Remap made no action for %s" % [n for n in SRC_CLIPS if n not in remapped])

# ------------------------------------------------------------------------------------------------ bake
step("bake")
order = []


def walk(b):
    order.append(b.name)
    for c in b.children:
        walk(c)


for b in arm.data.bones:
    if b.parent is None:
        walk(b)
baked = {}
for base in SRC_CLIPS:
    act = remapped[base]
    rig.animation_data.action = act
    if len(act.slots):
        rig.animation_data.action_slot = act.slots[0]
    src.animation_data.action = acts[base]
    if len(acts[base].slots):
        src.animation_data.action_slot = acts[base].slots[0]
    C.set_fps(sc, fps_of[base])
    f0, f1 = (int(round(v)) for v in acts[base].frame_range)
    frames = list(range(f0, f1 + 1))
    data = {n: [] for n in order}
    for f in frames:
        sc.frame_set(f)
        for n in order:
            pb = arm.pose.bones[n]
            M = arm.convert_space(pose_bone=pb, matrix=pb.matrix, from_space="POSE", to_space="LOCAL")
            loc, rot, scl = M.decompose()
            data[n].append((loc.copy(), rot.copy(), scl.copy()))
    new = bpy.data.actions.new("raw_" + base)
    new.use_fake_user = True
    slot = new.slots.new("OBJECT", arm.name)
    strip = new.layers.new("Layer").strips.new(type="KEYFRAME")
    cb = strip.channelbag(slot, ensure=True)
    lin = bpy.types.Keyframe.bl_rna.properties["interpolation"].enum_items["LINEAR"].value
    ts = [float(f - f0) for f in frames]          # every clip starts at frame 0
    for n in order:
        grp = cb.groups.new(n)
        rows = data[n]
        prev = None
        for i, (l_, q, s_) in enumerate(rows):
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
    new["fps"] = fps_of[base]
    baked[base] = new
    report["clips"][base] = dict(frames=len(frames), fps=fps_of[base], baked=new.name)
    log("baked", base, "frames", len(frames), "fps", fps_of[base])
step_end("bake", clips=list(baked))

# ------------------------------------------------------------------------------------------------ clean and save
step("save")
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
report["saved"] = C.rel(os.path.join(WORK, "retargeted.blend"))
step_end("save")
C.write_json(os.path.join(WORK, "retarget.json"), report)
log.done()
