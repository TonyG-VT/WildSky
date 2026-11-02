"""Diagnostic (round 4): what does the character's grip pose look like against the README's grip bar? Poses each hand
pose clip, prints each finger joint's bend, and renders the left and right hands with a 3 cm bar on the README's
line (and on the probe's line, from grip_fit.json), looking along the bar and from the side. Not part of the run.
Writes <out>/work/diag_grip/*.png. Run: Blender -b --python-exit-code 1 --python tools/anim/diag_grip.py -- --character C
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import rig as RIG  # noqa: E402

C.setup()
log = C.Log("diag_grip")
CH = C.read_json(C.out("character.json"), "character measurements")
GF = C.read_json(C.out("grip_fit.json"), "grip fit")
sc = C.empty_scene(CH["fps"])
objs = C.import_glb(C.CHAR)
arm = next(o for o in objs if o.type == "ARMATURE")
mesh = next(o for o in objs if o.type == "MESH" and len(o.vertex_groups))
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
acts = {a.name.split(".")[0]: a for a in bpy.data.actions}
log("actions", sorted(acts))
ad = arm.animation_data
if ad:
    for t in ad.nla_tracks:
        t.mute = True
OUTD = C.out("work", "diag_grip", "x")[:-1]


def pose(name):
    act = acts[name]
    L.assign(arm, act)
    sc.frame_set(int(act.frame_range[0]))
    bpy.context.view_layer.update()
    held = {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}
    L.assign(arm, None)
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.matrix_basis = held[pb.name]
    bpy.context.view_layer.update()


# the enclosure measure on known shapes: a tube round the bar (1.0), half a tube (0.5), a tube 8 mm out (0.0), and
# (round 5, the ray counted only when its first hit lies from 2 mm inside the surface to 5 mm outside it) a surface
# 10 mm inside the rung (0.0) and a tube 1 mm inside its surface (1.0)
for name, rr, arc in (("tube 2 mm out", 0.017, 2 * math.pi), ("half tube", 0.017, math.pi), ("tube 8 mm out", 0.023, 2 * math.pi),
                      ("surface 10 mm inside", 0.005, 2 * math.pi), ("tube 1 mm inside", 0.014, 2 * math.pi)):
    n_a, n_l = 48, 12
    pts, tri = [], []
    for i in range(n_l + 1):
        for j in range(n_a + 1):
            th = arc * j / n_a
            pts.append((0.1 * i / n_l - 0.05, rr * math.cos(th), rr * math.sin(th)))
    for i in range(n_l):
        for j in range(n_a):
            a = i * (n_a + 1) + j
            b_ = a + n_a + 1
            tri += [(a, b_, a + 1), (a + 1, b_, b_ + 1)]
    res_ = L.enclosure(np.array(pts), np.array(tri), (0.0, 0.0, 0.0), (1.0, 0.0, 0.0), 0.015, -0.03, 0.03)
    log("enclosure test", name, [round(v, 3) for v in res_[:3]])

# the pose clips straight from the GLB (what an engine plays): each finger joint's turn from its rest rotation
import struct  # noqa: E402
js, bin_ = C.glb_parts(C.CHAR)
nodes = js["nodes"]
nidx = {n.get("name"): i for i, n in enumerate(nodes)}


def acc_vals(ai):
    acc = js["accessors"][ai]
    bv = js["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    k = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[acc["type"]]
    vals = struct.unpack("<%df" % (acc["count"] * k), bin_[off:off + 4 * acc["count"] * k])
    return [vals[i * k:(i + 1) * k] for i in range(acc["count"])]


from mathutils import Quaternion  # noqa: E402
for an in js["animations"]:
    if an["name"] not in ("hand_grip", "hand_soft_fist", "hand_relaxed"):
        continue
    rows = {}
    for ch in an["channels"]:
        nd = nodes[ch["target"]["node"]]
        if ch["target"]["path"] != "rotation" or not nd.get("name", "").startswith(("L_Index", "L_Mid", "L_Thumb")):
            continue
        q = acc_vals(an["samplers"][ch["sampler"]]["output"])[0]
        r0 = nd.get("rotation", [0, 0, 0, 1])
        qa = Quaternion((q[3], q[0], q[1], q[2]))
        qr = Quaternion((r0[3], r0[0], r0[1], r0[2]))
        rows[nd["name"]] = round(math.degrees((qr.inverted() @ qa).angle), 1)
    log("glb", an["name"], "turn from the rest rotation (deg)", dict(sorted(rows.items())))

for nm in ("hand_relaxed", "hand_grip", "hand_soft_fist", "hand_open"):
    if nm not in acts:
        continue
    pose(nm)
    ang = {}
    for x in RIG.SIDES:
        for f in RIG.FINGERS:
            ang["%s %s" % (x, f)] = [round(math.degrees(arm.pose.bones[b].matrix_basis.to_quaternion().angle), 1)
                                     for b in rg.finger(x, f)]
    log(nm, "act frames", tuple(acts[nm].frame_range), "fcurves?", ang)

# render the grip pose with bars (with "fist" in the arguments: the probe's closed fingers instead)
pose("hand_grip")
FIST = C.flag("fist")
if FIST:
    from mathutils import Quaternion as _Q  # noqa: E402
    for x in RIG.SIDES:
        for bn, q in GF[x]["fingers"].items():
            pb = arm.pose.bones[bn]
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = _Q(q)
    bpy.context.view_layer.update()
    OUTD = os.path.join(OUTD, "fist")
    os.makedirs(OUTD, exist_ok=True)
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "STUDIO"
sc.display.shading.color_type = "MATERIAL"
sc.render.resolution_x = sc.render.resolution_y = 600
if sc.world is None:
    sc.world = bpy.data.worlds.new("World")
sc.world.color = (0.75, 0.8, 0.85)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = 0.16
cam.data.clip_start = 0.001
red = L._mat("bar_readme", (0.9, 0.15, 0.1, 1.0), 0.0, 0.5)
blue = L._mat("bar_probe", (0.1, 0.3, 0.9, 1.0), 0.0, 0.5)
coll = sc.collection
for x in RIG.SIDES:
    Ms = arm.matrix_world @ arm.pose.bones[rg.b(x, "palm_socket")].matrix
    R = Ms.to_quaternion().normalized()
    t = Ms.translation
    bars = []
    for key, mat in (("readme", red), ("probe", blue), ("fist", blue)):
        rec = GF[x].get(key)
        if key == "probe" and FIST:
            continue
        if rec is None:
            continue
        c = t + R @ Vector(rec["centre"])
        d = (R @ Vector(rec["dir"])).normalized()
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.015, depth=0.10, location=c)
        o = bpy.context.active_object
        o.rotation_euler = Vector((0, 0, 1)).rotation_difference(d).to_euler()
        o.data.materials.append(mat)
        o.name = "bar_%s_%s" % (key, x)
        bars.append(o)
    for b in bars:
        b.hide_render = True
    for b in bars:
        b.hide_render = False
        d = (R @ Vector(GF[x][b.name.split("_")[1]]["dir"])).normalized()
        c = b.location.copy()
        for view, eye in (("along", c + d * 0.4), ("palm", c + (R @ Vector((0, 0, 1))) * 0.4),
                          ("side", c + (R @ Vector((0, 1, 0))).cross(d).normalized() * 0.4)):
            cam.location = eye
            cam.rotation_euler = (c - eye).to_track_quat("-Z", "Y").to_euler()
            sc.render.filepath = os.path.join(OUTD, "%s_%s_%s.png" % (x, b.name.split("_")[1], view))
            bpy.ops.render.render(write_still=True)
        b.hide_render = True
    # the hand alone, no bar, seen from the thumb side
    c = t + R @ Vector((0, 0.02, 0.02))
    for view, eye in (("thumbside", c + (R @ Vector((1 if x == "L" else -1, 0, 0))) * -0.4),
                      ("fingers", c + (R @ Vector((0, 1, 0))) * 0.4)):
        cam.location = eye
        cam.rotation_euler = (c - eye).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(OUTD, "%s_nobar_%s.png" % (x, view))
        bpy.ops.render.render(write_still=True)
log.done()
