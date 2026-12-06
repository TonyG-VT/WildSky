"""Render exported props (the .glb files, as the teams get them) beside the Skywright, for review.

  Blender -b --factory-startup --python tools/art/m1/props/render.py -- SPEC.json

SPEC (Blender axes, metres, Z up):
  {"out_dir": "...", "res": [1600, 1000],
   "items": [{"glb": "...", "loc": [x, y, z], "rot_z_deg": 0}],
   "skywright": {"loc": [x, y, z], "rot_z_deg": 0, "clip": "idle", "frame": 1},
   "extra": [{"glb": "...", "loc": [...], "rot_z_deg": 0, "clip": "perch", "frame": 1 or "time_s": 1.43,
              "chalk_at": "R_PinchSocket"}],
   "views": [{"name": "front", "loc": [...], "target": [...], "lens": 35 or "ortho": 10, "res": [w, h] (optional)}],
   "show_collision": false, "collision_inflate": 0.0 (m: push collision vertices out along their normals, so a
   collision face that lies exactly on a visible face draws in front of it instead of flickering behind),
   "ground": true, "ground_z": 0.0, "ground_box": [x0, y0, x1, y1] (default 120 m square),
   "rects": [[x0, y0, x1, y1, z]] (thin white outlines on the ground, such as the ground's pad),
   "hide": ["node name prefix", ...],
   "lights": [{"type": "POINT" or "AREA", "loc": [...], "energy": 200, "size": 1.0, "color": [1, 0.9, 0.8]}]}
Collision nodes (names ending in .collision) are hidden, or drawn see-through red with show_collision.
"""
import json
import math
import os
import re
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import propkit as K  # noqa: E402


def place(objs, loc, rot_z_deg):
    roots = [o for o in objs if o.parent is None]
    M = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(math.radians(rot_z_deg), 4, "Z")
    for r in roots:
        r.matrix_world = M @ r.matrix_world
    return roots


def pose(objs, clip, frame, time_s=None):
    """Put the armature in a clip at a frame (or at time_s seconds, at the scene's frame rate)."""
    arms = [o for o in objs if o.type == "ARMATURE"]
    acts = [a for a in bpy.data.actions if a.name == clip or a.name.startswith(clip + "_") or a.name.startswith(clip + ".")]
    if not arms or not acts:
        return False
    for arm in arms:
        if arm.animation_data is None:
            arm.animation_data_create()
        arm.animation_data.action = acts[0]
        try:
            if acts[0].slots:
                arm.animation_data.action_slot = acts[0].slots[0]
        except AttributeError:
            pass
    scn = bpy.context.scene
    if time_s is not None:
        f = time_s * scn.render.fps / scn.render.fps_base
        scn.frame_set(int(math.floor(f)), subframe=f - math.floor(f))
    else:
        scn.frame_set(frame)
    return True


def chalk_at(objs, socket):
    """A stick of chalk 1 cm thick and 6 cm long along the socket bone's +Y, centred on it (as the clips say)."""
    arm = [o for o in objs if o.type == "ARMATURE"][0]
    bpy.context.view_layer.update()
    M = arm.matrix_world @ arm.pose.bones[socket].matrix
    c = M.translation
    yax = (M.to_3x3() @ Vector((0, 1, 0))).normalized()
    K.cylinder("chalk_view", c - yax * 0.03, c + yax * 0.03, 0.005, segs=16,
               mat=K.flat_mat("chalk_view", (0.92, 0.92, 0.88), rough=0.9))


def is_collision(o):
    """A collision node, also when Blender renamed a second copy (name.collision.001)."""
    return o.type == "MESH" and re.search(r"\.collision(\.\d+)?$", o.name) is not None


def P(p):
    """Paths in a spec are relative to art/3d/m1/props/ unless absolute."""
    return p if os.path.isabs(p) else os.path.join(K.OUT, p)


def main():
    spec = json.load(open(K.args()[0]))
    spec["out_dir"] = P(spec["out_dir"])
    K.reset()
    scn = bpy.context.scene
    for item in spec.get("items", []):
        objs = K.import_glb(P(item["glb"]))
        place(objs, item.get("loc", (0, 0, 0)), item.get("rot_z_deg", 0))
    red = K.flat_mat("collision_view", (1.0, 0.05, 0.03), rough=0.9, alpha=0.35)
    for o in list(bpy.data.objects):
        if is_collision(o):
            if spec.get("show_collision"):
                o.data.materials.clear()
                o.data.materials.append(red)
                o.show_wire = True
                d = spec.get("collision_inflate", 0.0)
                if d:
                    bm = bmesh.new()
                    bm.from_mesh(o.data)
                    bm.normal_update()
                    for vv in bm.verts:
                        vv.co += vv.normal * d
                    bm.to_mesh(o.data)
                    bm.free()
            else:
                o.hide_render = True
        for pre in spec.get("hide", []):
            if o.name.startswith(pre):
                o.hide_render = True
    for ex in ([spec["skywright"]] if spec.get("skywright") else []) + spec.get("extra", []):
        path = P(ex.get("glb", K.SKYWRIGHT))
        objs = K.import_glb(path)
        place(objs, ex.get("loc", (0, 0, 0)), ex.get("rot_z_deg", 0))
        if ex.get("clip"):
            pose(objs, ex["clip"], ex.get("frame", 1), ex.get("time_s"))
        if ex.get("chalk_at"):
            chalk_at(objs, ex["chalk_at"])
        for o in objs:
            if is_collision(o):
                o.hide_render = True
    if spec.get("ground", True):
        gx0, gy0, gx1, gy1 = spec.get("ground_box", (-60, -60, 60, 60))
        g = K.box("ground_plane", (gx0, gy0, spec.get("ground_z", 0.0) - 0.05), (gx1, gy1, spec.get("ground_z", 0.0) - 0.002),
                  K.flat_mat("ground_view", (0.30, 0.36, 0.22), rough=0.95))
        g.hide_select = True
    white = K.flat_mat("outline_view", (0.95, 0.95, 0.95), rough=0.8)
    for i, (x0, y0, x1, y1, z) in enumerate(spec.get("rects", [])):
        w = 0.04
        for j, (a, b) in enumerate((((x0 - w, y0 - w), (x1 + w, y0)), ((x0 - w, y1), (x1 + w, y1 + w)),
                                    ((x0 - w, y0), (x0, y1)), ((x1, y0), (x1 + w, y1)))):
            K.box("outline_%d_%d" % (i, j), (a[0], a[1], z - 0.002), (b[0], b[1], z + 0.004), white)
    scn.render.engine = "BLENDER_EEVEE"
    res = spec.get("res", (1600, 1000))
    scn.render.resolution_percentage = 100
    scn.view_settings.view_transform = "AgX"
    w = bpy.data.worlds.new("sky")
    scn.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.55, 0.68, 0.86, 1)
    bg.inputs[1].default_value = 1.0
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    scn.collection.objects.link(sun)
    sun.data.energy = spec.get("sun_energy", 4.0)
    sun.data.angle = math.radians(2.0)
    el, az = spec.get("sun", (48, 35))
    sun.rotation_euler = (math.radians(90 - el), 0, math.radians(az))
    for i, L in enumerate(spec.get("lights", [])):
        ld = bpy.data.lights.new("light_%d" % i, L.get("type", "POINT"))
        ld.energy = L.get("energy", 200.0)
        ld.color = L.get("color", (1.0, 0.92, 0.8))
        if ld.type == "AREA":
            ld.size = L.get("size", 1.0)
        else:
            ld.shadow_soft_size = L.get("size", 0.25)
        lo = bpy.data.objects.new("light_%d" % i, ld)
        scn.collection.objects.link(lo)
        lo.location = Vector(L["loc"])
    for v in spec["views"]:
        cam = bpy.data.objects.new("cam_" + v["name"], bpy.data.cameras.new("cam_" + v["name"]))
        scn.collection.objects.link(cam)
        cam.location = Vector(v["loc"])
        d = Vector(v["target"]) - cam.location
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        if v.get("ortho"):
            cam.data.type = "ORTHO"
            cam.data.ortho_scale = v["ortho"]
        else:
            cam.data.lens = v.get("lens", 35)
        cam.data.clip_start = 0.02
        cam.data.clip_end = 500
        scn.camera = cam
        scn.render.resolution_x, scn.render.resolution_y = v.get("res", res)
        os.makedirs(spec["out_dir"], exist_ok=True)
        scn.render.filepath = os.path.join(spec["out_dir"], v["name"] + ".png")
        bpy.ops.render.render(write_still=True)
        print("RENDERED", scn.render.filepath)


if __name__ == "__main__":
    main()
