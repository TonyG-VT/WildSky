# Close-up renders of a character's hands, for judging finger poses, motion and skinning.
#
# Each shot is framed on the vertices skinned to one hand (the hand bone and its fingers). The near clip
# plane sits just in front of the nearest hand vertex, so the body and clothes between the camera and the
# hand never block the view. If other geometry still hides more than an eighth of the hand (a hand resting
# on a thigh, say), that shot is rendered again with only the hand and forearm, and its label says "iso".
# The "out" view looks from the body's vertical axis out through the hand, so its background is open space.
# Whatever the near clip plane cuts open (a thigh, a sleeve, a pocket's contents, the other hand) shows its
# inside, and the back faces of everything but the hand being shot are drawn flat pink-purple, so those
# insides never pass for tears or holes in the skin. The hand's own back faces keep their normal look: a
# fold or a flipped triangle in its skin still shows dark. One case shows both: when the wrist bends far
# back (the push), the forearm lies between the camera and the back of the hand, so the "back" view cuts
# the forearm open; the cut sleeve shows as a pink-purple ring and the inside of the wrist beyond it, which
# is skinned to the hand, shows dark. That is the cut, not a hole: the "thumb" view shows the same wrist whole.
#
# Run (Blender 5.2; always --factory-startup):
#   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
#     --python tools/art/hand_renders.py -- MODEL.glb OUT_DIR [options]
#
# Options:
#   --actions a,b,c    actions to render (default: every action except the hand_* pose clips); "none" for none
#   --moments N        moments per action, spread evenly through each clip (default 3; 0 for none)
#   --frames a:12,b:3  extra exact frames (action:frame, comma separated)
#   --views V,...      views per hand: back, palm, thumb, side, pinky, out, front, tip, wrist, wrist_thumb
#                      (default back,thumb,palm; for --stress back,thumb,palm,tip,wrist,wrist_thumb);
#                      side looks straight from the thumb side, so the finger bends read in profile;
#                      wrist and wrist_thumb frame the wrist with the outer half of the forearm and the palm
#                      (from the back of the hand, and from the thumb side), for a twisted or pinched wrist;
#                      they look across the forearm, square to it, however far the wrist bends, with the
#                      forearm upright in the frame and the whole hand in front of the near clip plane
#   --strips           motion strips: frames spread across each clip in one row per hand, with the camera
#                      locked to the hand, so the fingers' own motion reads against a steady frame
#   --strip-frames N   frames per strip (default 8)
#   --strip-view V     view for strips (default thumb)
#   --poses            render the named hand pose clips (actions named hand_*) on the rest body
#   --pose-names a,b   only these pose clips (hand_grip or grip)
#   --rest             render the rest (bind) pose
#   --stress           skinning stress poses made with tools/art/hands.py (full fist, full spread, flat hand,
#                      wrist twist and bend), from six sides, two of them framed on the wrist
#   --isolate          render every shot with only the hand and forearm
#   --hands L,R        which hands (default both)
#   --size PX          image size (default 400)
#   --no-sheets        skip the contact sheets
#   --no-props         don't show the held objects (by default hand_grip shows the 3 cm bar and hand_pinch
#                      and the chalk_* actions a 1 cm chalk stick, placed by tools/art/hands.py; in a chalk_*
#                      action the stick shows only from its chalk_show_s to its chalk_hide_s, the times in the
#                      animation's extras that the game shows it over, and a shot without it says "chalk hidden")
#   --fps N            scene frame rate for the import, so frame numbers match the file's rate (character_kit.py's
#                      --fps 30 builds); default Blender's 24
#
# Output: one PNG per shot in OUT_DIR, labelled in the image (action, frame, hand, view), and contact
# sheets OUT_DIR/sheet_*.jpg: one per action (rows = moments, columns = hand x view), one per motion strip
# (rows = hands), and one each for the poses, the rest pose and the stress poses. OUT_DIR/manifest.json lists
# every shot (file, label, kind, action or pose, frame, seconds, hand, view, whether it was shot isolated) and
# every sheet with its rows.
import argparse
import json
import math
import os
import sys

sys.dont_write_bytecode = True  # no __pycache__ in tools/art from importing hands.py

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

DIGITS = ("Thumb", "Index", "Mid", "Ring", "Pinky")

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser(prog="hand_renders.py")
ap.add_argument("model")
ap.add_argument("out")
ap.add_argument("--actions", default="")
ap.add_argument("--moments", type=int, default=3)
ap.add_argument("--frames", default="")
ap.add_argument("--views", default="")
ap.add_argument("--strips", action="store_true")
ap.add_argument("--strip-frames", type=int, default=8)
ap.add_argument("--strip-view", default="thumb")
ap.add_argument("--poses", action="store_true")
ap.add_argument("--pose-names", default="")
ap.add_argument("--rest", action="store_true")
ap.add_argument("--stress", action="store_true")
ap.add_argument("--isolate", action="store_true")
ap.add_argument("--hands", default="L,R")
ap.add_argument("--size", type=int, default=400)
ap.add_argument("--no-sheets", action="store_true")
ap.add_argument("--no-props", action="store_true")
ap.add_argument("--fps", type=int, default=0)
args = ap.parse_args(argv)

os.makedirs(args.out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
if args.fps:
    bpy.context.scene.render.fps = args.fps
    bpy.context.scene.render.fps_base = 1.0
bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.model))
scene = bpy.context.scene
FPS = scene.render.fps / scene.render.fps_base
MANIFEST = {"model": os.path.abspath(args.model), "fps": FPS, "shots": [], "sheets": []}
arm = next(o for o in scene.objects if o.type == "ARMATURE")

# The glTF importer adds a hidden bone-shape sphere; drop it so it never renders or counts
shape_objs = {pb.custom_shape for pb in arm.pose.bones if pb.custom_shape}
for pb in arm.pose.bones:
    pb.custom_shape = None
for o in list(scene.objects):
    if o.type == "MESH" and (o in shape_objs or (o.parent is None and o.name.startswith("Icosphere"))):
        bpy.data.objects.remove(o, do_unlink=True)
meshes = [o for o in scene.objects if o.type == "MESH" and not o.hide_render]
for pb in arm.pose.bones:
    pb.rotation_mode = "QUATERNION"
if not arm.animation_data:
    arm.animation_data_create()
ad = arm.animation_data
for tr in list(ad.nla_tracks):
    ad.nla_tracks.remove(tr)
SIDES = [s for s in args.hands.split(",") if s in ("L", "R")]


def chalk_windows(path):
    """{action name: (chalk_show_s, chalk_hide_s)} from a .glb's animation extras (the importer doesn't keep
    them), for showing the chalk only while the game does."""
    try:
        import struct
        with open(path, "rb") as fh:
            head = fh.read(20)
            if head[:4] != b"glTF":
                return {}
            n = struct.unpack_from("<I", head, 12)[0]
            js = json.loads(fh.read(n))
    except Exception as e:  # without the times the stick shows on every frame, as before
        print("CHALK_TIMES unavailable:", e)
        return {}
    out = {}
    for a in js.get("animations", []):
        ex = a.get("extras") or {}
        if "chalk_show_s" in ex and "chalk_hide_s" in ex:
            out[a.get("name")] = (float(ex["chalk_show_s"]), float(ex["chalk_hide_s"]))
    return out


CHALK_SHOWN = chalk_windows(os.path.abspath(args.model))


# ---------------------------------------------------------------- hand vertices, isolation copies, frames
def weighted_verts(m, names, minimum=0.5):
    idx = {g.index for g in m.vertex_groups if g.name in names}
    return [v.index for v in m.data.vertices if sum(g.weight for g in v.groups if g.group in idx) >= minimum]


def hand_names(side):
    return {f"{side}_Hand"} | {f"{side}_{d}{i}" for d in DIGITS for i in (1, 2, 3)}


HAND_SETS = {s: [(m, weighted_verts(m, hand_names(s))) for m in meshes] for s in SIDES}
for s in SIDES:
    print("HAND_VERTS", s, sum(len(v) for _, v in HAND_SETS[s]))
# polygons that touch no hand vertex, per side (for the occlusion test)
OTHER_POLYS = {}
for s in SIDES:
    lst = []
    for m, vids in HAND_SETS[s]:
        hv = set(vids)
        lst.append([tuple(p.vertices) for p in m.data.polygons if not hv.intersection(p.vertices)])
    OTHER_POLYS[s] = lst

# Forearm vertices, for the wrist views
FOREARM_SETS = {s: [(m, weighted_verts(m, {f"{s}_Forearm", f"{s}_ForearmTwist01", f"{s}_ForearmTwist02"}))
                    for m in meshes] for s in SIDES}

# Copies of the meshes holding only one hand and its forearm, for shots the body would otherwise block
ISO = {}
for s in SIDES:
    region = hand_names(s) | {f"{s}_Forearm", f"{s}_ForearmTwist01", f"{s}_ForearmTwist02"}
    objs = []
    for m in meshes:
        keep = set(weighted_verts(m, region, 0.5))
        if not keep:
            continue
        o = m.copy()
        o.data = m.data.copy()
        o.name = f"iso_{s}_{m.name}"
        scene.collection.objects.link(o)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(v.index in keep for v in f.verts)],
                         context="FACES")
        bm.to_mesh(o.data)
        bm.free()
        o.hide_render = True
        objs.append(o)
    ISO[s] = objs


# Each material gets a twin that draws back faces flat pink-purple; before a shot, the polygons that touch no
# vertex of the hand being shot take the twin, so the insides the near clip plane cuts open read as cuts
CUT_TINT = (0.78, 0.22, 0.66, 1.0)


def _cut_twin(mat):
    twin = mat.copy()
    twin.name = mat.name + "_cut"
    nt = twin.node_tree
    if nt is None:
        return twin
    outs = [n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"]
    out = next((n for n in outs if n.is_active_output), outs[0] if outs else None)
    link = next((lk for lk in nt.links if out is not None and lk.to_node == out
                 and lk.to_socket.name == "Surface"), None)
    if link is None:
        return twin
    src = link.from_socket
    nt.links.remove(link)
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = CUT_TINT
    em.inputs["Strength"].default_value = 0.6
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(geo.outputs["Backfacing"], mix.inputs[0])
    nt.links.new(src, mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return twin


CUTS = []  # (mesh object, original material index per polygon, twin offset, {side: polygon touches that hand})
for m in meshes:
    me = m.data
    n_mat = len(me.materials)
    if not n_mat or not len(me.polygons):
        continue
    for i in range(n_mat):
        me.materials.append(_cut_twin(me.materials[i]) if me.materials[i] else None)
    orig = np.empty(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get("material_index", orig)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    ls = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_start", ls)
    touch = {}
    for s in SIDES:
        hv = np.zeros(len(me.vertices), dtype=bool)
        hv[next(v for mm, v in HAND_SETS[s] if mm == m)] = True
        touch[s] = np.add.reduceat(hv[lv].astype(np.int64), ls) > 0
    CUTS.append((m, orig, n_mat, touch))


def tint_cuts(side):
    """Before a shot of one hand: everything else draws its back faces in the tint."""
    for m, orig, n_mat, touch in CUTS:
        idx = np.where(touch[side], orig, orig + n_mat).astype(np.int32)
        m.data.polygons.foreach_set("material_index", idx)
        m.data.update()


def show_isolated(side):
    """side None: the full body. Otherwise only that hand's isolation copy renders."""
    for m in meshes:
        m.hide_render = side is not None
    for s, objs in ISO.items():
        for o in objs:
            o.hide_render = s != side


def evaluated():
    """World positions of every vertex of the original meshes for the current frame."""
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    data = []
    for m in meshes:
        ev = m.evaluated_get(deps)
        me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3, dtype=np.float64)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        mw = np.array(ev.matrix_world)
        data.append(co @ mw[:3, :3].T + mw[:3, 3])
        ev.to_mesh_clear()
    return data


def world_head(name):
    return arm.matrix_world @ arm.pose.bones[name].head


def hand_frame(side):
    """along (wrist to middle knuckle), radial (toward the thumb), normal (out of the palm), world space."""
    h = world_head(f"{side}_Hand")
    along = (world_head(f"{side}_Mid1") - h).normalized()
    across = world_head(f"{side}_Index1") - world_head(f"{side}_Pinky1")
    radial = (across - along * across.dot(along)).normalized()
    # Left hand: along x radial points out of the palm; the right hand is its mirror image
    normal = along.cross(radial) if side == "L" else radial.cross(along)
    return along, radial, normal


def body_axis_point(z):
    p = world_head("Hip") if "Hip" in arm.pose.bones else arm.matrix_world.translation
    return Vector((p.x, p.y, z))


def hand_points(data, side):
    pts = [co[vids] for co, (m, vids) in zip(data, HAND_SETS[side]) if vids]
    return np.concatenate(pts) if pts else np.zeros((0, 3))


def wrist_points(data, side):
    """The skin within half a forearm's length of the wrist (hand and forearm vertices), and that radius."""
    w = world_head(f"{side}_Hand")
    rad = 0.5 * (w - world_head(f"{side}_Forearm")).length
    sets = [co[vids] for co, (m, vids) in zip(data, HAND_SETS[side]) if vids]
    sets += [co[vids] for co, (m, vids) in zip(data, FOREARM_SETS[side]) if vids]
    pts = np.concatenate(sets) if sets else np.zeros((0, 3))
    pts = pts[np.linalg.norm(pts - np.array(w), axis=1) <= rad]
    return pts, w, rad


# ---------------------------------------------------------------- camera, lights, stamp
W = H = args.size
cam_data = bpy.data.cameras.new("cam")
cam_data.lens = 60
cam_data.sensor_fit = "VERTICAL"
cam_data.sensor_height = 24
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
HALF = math.atan(12 / 60)
for name, rot, energy in (("key", (50, 0, 30), 3.5), ("fill", (60, 0, -120), 1.5),
                          ("rim", (20, 0, 180), 2.0), ("under", (150, 0, 70), 1.0)):
    ld = bpy.data.lights.new(name, "SUN")
    ld.energy = energy
    lo = bpy.data.objects.new(name, ld)
    lo.rotation_euler = [math.radians(a) for a in rot]
    scene.collection.objects.link(lo)
world = bpy.data.worlds.new("w")
scene.world = world
try:
    world.use_nodes = True
except Exception:
    pass
bg = world.node_tree.nodes.get("Background") if world.node_tree else None
if bg:
    bg.inputs[0].default_value = (0.42, 0.47, 0.55, 1)
    bg.inputs[1].default_value = 0.9
engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
scene.render.resolution_x = W
scene.render.resolution_y = H
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False
rs = scene.render
rs.use_stamp = True
for attr in dir(rs):
    if attr.startswith("use_stamp_") and attr != "use_stamp_note":
        try:
            if isinstance(getattr(rs, attr), bool):
                setattr(rs, attr, False)
        except Exception:
            pass
rs.use_stamp_note = True
rs.stamp_font_size = max(12, W // 26)
rs.stamp_foreground = (1, 1, 1, 1)
rs.stamp_background = (0, 0, 0, 0.55)


def view_vectors(side, view, c):
    """(view direction from camera to hand, up vector) for a named view."""
    along, radial, normal = hand_frame(side)
    if view == "back":      # camera on the back of the hand
        return normal.copy(), along
    if view == "palm":
        return -normal, along
    if view == "thumb":     # from the thumb side, a little toward the back of the hand
        return (-radial + normal * 0.35).normalized(), along
    if view == "pinky":
        return (radial + normal * 0.35).normalized(), along
    if view == "side":      # straight from the thumb side: the fingers' bends in profile
        return -radial, along
    if view == "tip":       # looking at the fingertips, palm down in frame
        return -along, -normal
    if view == "front":     # from in front of the character
        return Vector((-1, 0, 0)), Vector((0, 0, 1))
    if view == "out":       # from the body's vertical axis out through the hand
        d = c - body_axis_point(c.z)
        d.z = 0
        if d.length < 1e-6:
            d = Vector((0, 1 if side == "L" else -1, 0))
        return d.normalized(), Vector((0, 0, 1))
    raise ValueError(f"unknown view {view}")


def place_camera(c, view_dir, up, dist):
    view_dir = view_dir.normalized()
    cam.location = c - view_dir * dist
    q = view_dir.to_track_quat("-Z", "Y")
    cam_up = q @ Vector((0, 1, 0))
    want = up - view_dir * up.dot(view_dir)
    if want.length < 1e-6:
        want = cam_up
    want.normalize()
    # signed angle from the camera's up to the wanted up, about the camera's local +Z (pointing back at us)
    ang = math.atan2(-view_dir.dot(cam_up.cross(want)), cam_up.dot(want))
    cam.rotation_euler = (q @ Quaternion((0, 0, 1), ang)).to_euler()


def frame_on(side, view, data, fixed_radius=None):
    """Aim the camera at one hand, with the near clip just in front of the nearest hand vertex.

    Returns the hand's vertex positions and the view direction."""
    if view.startswith("wrist"):
        pts, c, rad = wrist_points(data, side)
        rad = fixed_radius or rad
        vd, up = view_vectors(side, "back" if view == "wrist" else "thumb", c)
        fa = world_head(f"{side}_Hand") - world_head(f"{side}_Forearm")
        if fa.length > 1e-9:
            fa.normalize()
            across = vd - fa * vd.dot(fa)   # square to the forearm: a bent wrist must not turn the view down it
            if across.length > 0.2:
                vd, up = across, fa
        # the whole hand in the frame stays in front of the near clip plane (a thumb reaching toward the
        # camera would otherwise be cut open)
        hp = hand_points(data, side)
        rel = hp - np.array(c)
        lat = rel - np.outer(rel @ np.array(vd.normalized()), np.array(vd.normalized()))
        clip_pts = np.concatenate([pts, hp[np.linalg.norm(lat, axis=1) <= 1.65 * rad]])
    else:
        pts = hand_points(data, side)
        c = Vector(pts.mean(axis=0))
        rad = fixed_radius or float(np.max(np.linalg.norm(pts - np.array(c), axis=1)))
        vd, up = view_vectors(side, view, c)
        clip_pts = pts
    vd.normalize()
    dist = rad * 1.15 / math.tan(HALF)
    place_camera(c, vd, up, dist)
    depth = (clip_pts - np.array(cam.location)) @ np.array(vd)
    cam_data.clip_start = max(1e-4, float(depth.min()) - 0.06 * rad)
    cam_data.clip_end = dist * 60 + 10
    return pts, vd


def occluded_fraction(data, side, pts, fwd):
    """Share of the hand's vertices hidden by other geometry lying beyond the near clip plane."""
    verts, polys, off = [], [], 0
    for co, plist in zip(data, OTHER_POLYS[side]):
        verts.extend(Vector(v) for v in co)
        polys.extend(tuple(i + off for i in p) for p in plist)
        off += len(co)
    if not polys or len(pts) == 0:
        return 0.0
    tree = BVHTree.FromPolygons(verts, polys, all_triangles=False)
    camv = cam.location.copy()
    near = cam_data.clip_start
    hidden = total = 0
    for p in pts[::max(1, len(pts) // 160)]:
        pv = Vector(p)
        d = pv - camv
        length = d.length
        d.normalize()
        start_t = near / max(1e-6, d.dot(fwd))  # where this ray crosses the near clip plane
        if start_t >= length:
            continue
        hit = tree.ray_cast(camv + d * start_t, d, length - start_t - 1e-4)
        total += 1
        hidden += hit[0] is not None
    return hidden / max(1, total)


def shot(path, label):
    rs.stamp_note_text = label
    rs.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


# ---------------------------------------------------------------- held objects (bar, chalk) from hands.py
PROPS = []  # (object, side, rest-space start, rest-space end)
_RIG = []
PROP_WINDOW = [None]  # (show s, hide s) of the action whose chalk is in the hand, else None (always shown)


def hands_rig():
    if not _RIG:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import hands  # noqa: E402
        _RIG.append((hands, hands.analyze(arm, verbose=False)))
    return _RIG[0]


def clear_props():
    for o, *_ in PROPS:
        bpy.data.objects.remove(o, do_unlink=True)
    PROPS.clear()


def add_prop(side, kind, colour):
    hands, rig = hands_rig()
    p0, p1, radius = hands.hold_geometry(rig, side, kind)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=radius, radius2=radius, depth=1.0)
    me = bpy.data.meshes.new(f"prop_{kind}_{side}")
    bm.to_mesh(me)
    bm.free()
    mat = bpy.data.materials.new(f"prop_{kind}")
    mat.diffuse_color = colour
    try:
        mat.use_nodes = True
        mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = colour
    except Exception:
        pass
    me.materials.append(mat)
    o = bpy.data.objects.new(me.name, me)
    scene.collection.objects.link(o)
    PROPS.append((o, side, p0, p1))


def update_props():
    """Carry each held object with its hand bone (props are made in the hand's rest space); a chalk stick shows
    only inside its action's show window (PROP_WINDOW; a millisecond either way for the times' rounding)."""
    win = PROP_WINDOW[0]
    t = (scene.frame_current + scene.frame_subframe) / FPS
    shown = win is None or win[0] - 0.001 <= t <= win[1] + 0.001
    for o, side, p0, p1 in PROPS:
        o.hide_render = not shown
        pb = arm.pose.bones[f"{side}_Hand"]
        M = arm.matrix_world @ pb.matrix @ arm.data.bones[f"{side}_Hand"].matrix_local.inverted()
        a, b = M @ p0, M @ p1
        axis = b - a
        rot = axis.to_track_quat("Z", "Y").to_matrix().to_4x4()
        sc = M.to_scale()[0]
        o.matrix_world = (Matrix.Translation((a + b) / 2) @ rot
                          @ Matrix.Diagonal((sc, sc, axis.length, 1.0)))


def props_for(act_name):
    clear_props()
    PROP_WINDOW[0] = CHALK_SHOWN.get(act_name) if act_name else None
    if args.no_props or act_name is None:
        return
    try:
        if act_name == "hand_grip":
            for sd in SIDES:
                add_prop(sd, "grip", (0.15, 0.35, 0.75, 1.0))
        elif act_name == "hand_pinch":
            for sd in SIDES:
                add_prop(sd, "pinch", (0.95, 0.95, 0.92, 1.0))
        elif act_name.startswith("chalk_") and "R" in SIDES:
            add_prop("R", "pinch", (0.95, 0.95, 0.92, 1.0))
    except Exception as e:  # the renders still work without props
        print("PROPS unavailable:", e)
        clear_props()


def render_hand(side, view, path, label, data, fixed_radius=None, meta=None):
    if PROPS:
        update_props()
        if PROP_WINDOW[0] is not None and all(o.hide_render for o, *_ in PROPS):
            label += " chalk hidden"
    tint_cuts(side)
    pts, vd = frame_on(side, view, data, fixed_radius)
    frac = None
    if args.isolate:
        label += " iso"
    else:
        frac = occluded_fraction(data, side, pts, vd)
        if frac > 0.12:
            label = f"{label} iso ({int(frac * 100)}% hidden)"
    iso = args.isolate or frac > 0.12
    if iso:
        show_isolated(side)
    shot(path, label)
    if iso:
        show_isolated(None)
    entry = {"file": os.path.basename(path), "label": label, "side": side, "view": view, "isolated": bool(iso),
             "hidden": None if frac is None else round(frac, 3)}
    entry.update(meta or {})
    if PROPS and PROP_WINDOW[0] is not None:
        entry["chalk_shown"] = not all(o.hide_render for o, *_ in PROPS)
    if entry.get("frame") is not None:
        entry["seconds"] = round(entry["frame"] / FPS, 4)
    MANIFEST["shots"].append(entry)
    return path


# ---------------------------------------------------------------- actions
def set_action(act):
    """Play one action from the rest pose: bones it has no keys for (all but the fingers, in the hand_* pose
    clips and the stress poses) stay at rest instead of keeping the last action's pose."""
    ad.action = None
    for pb in arm.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    ad.action = act
    if act is not None and hasattr(ad, "action_slot") and len(getattr(act, "slots", ())):
        ad.action_slot = act.slots[0]


def set_frame(f):
    i = math.floor(f)
    scene.frame_set(int(i), subframe=float(f - i))


def safe(s):
    return "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in s)[:48]


all_actions = list(bpy.data.actions)
pose_actions = [a for a in all_actions if a.name.startswith("hand_")]
body_actions = [a for a in all_actions if not a.name.startswith("hand_")]
if args.actions in ("none", "-"):
    chosen = []
elif args.actions:
    want = args.actions.split(",")
    chosen = [a for a in body_actions if a.name in want]
else:
    chosen = body_actions
views = [v for v in args.views.split(",") if v] or ["back", "thumb", "palm"]
pose_views = [v for v in args.views.split(",") if v] or ["back", "thumb", "palm"]
stress_views = [v for v in args.views.split(",") if v] or ["back", "thumb", "palm", "tip", "wrist", "wrist_thumb"]
if args.pose_names:
    pose_actions = [a for a in pose_actions if a.name in args.pose_names.split(",") or a.name[5:] in args.pose_names.split(",")]
extra = {}
for item in [x for x in args.frames.split(",") if x]:
    a, f = item.rsplit(":", 1)
    extra.setdefault(a, []).append(float(f))

sheets = []  # (sheet name, rows of image paths)

if args.rest:
    arm.data.pose_position = "REST"
    data = evaluated()
    rows = []
    for side in SIDES:
        rows.append([render_hand(side, v, os.path.join(args.out, f"rest_{side}_{v}.png"), f"rest {side} {v}", data,
                                 meta={"kind": "rest"})
                     for v in ("back", "thumb", "palm", "pinky")])
    sheets.append(("rest", rows))
    arm.data.pose_position = "POSE"

for act in chosen:
    set_action(act)
    props_for(act.name)
    f0, f1 = act.frame_range
    frames = [f0 + (f1 - f0) * (i + 0.5) / args.moments for i in range(args.moments)] + extra.get(act.name, [])
    rows = []
    for k, f in enumerate(frames):
        set_frame(f)
        data = evaluated()
        rows.append([render_hand(side, v, os.path.join(args.out, f"{safe(act.name)}_{k}_{side}_{v}.png"),
                                 f"{act.name} f{f:.1f} {side} {v}", data,
                                 meta={"kind": "moment", "action": act.name, "frame": round(f, 3), "moment": k})
                     for side in SIDES for v in views])
    if rows:
        sheets.append((f"act_{safe(act.name)}", rows))
    if args.strips:
        n = args.strip_frames
        fs = [f0 + (f1 - f0) * i / n for i in range(n)]
        datas = []
        for f in fs:
            set_frame(f)
            datas.append(evaluated())
        srows = []
        for side in SIDES:
            rad = 0.0
            for d in datas:
                pts = hand_points(d, side)
                rad = max(rad, float(np.max(np.linalg.norm(pts - pts.mean(axis=0), axis=1))))
            row = []
            for i, (f, d) in enumerate(zip(fs, datas)):
                set_frame(f)
                row.append(render_hand(side, args.strip_view, os.path.join(args.out, f"strip_{safe(act.name)}_{side}_{i}.png"),
                                       f"{act.name} {side} f{f:.1f}", d, fixed_radius=rad,
                                       meta={"kind": "strip", "action": act.name, "frame": round(f, 3), "index": i}))
            srows.append(row)
        sheets.append((f"strip_{safe(act.name)}", srows))
set_action(None)
clear_props()

if args.poses and pose_actions:
    rows = []
    for act in pose_actions:
        set_action(act)
        props_for(act.name)
        set_frame(act.frame_range[0])
        data = evaluated()
        rows.append([render_hand(side, v, os.path.join(args.out, f"pose_{safe(act.name)}_{side}_{v}.png"),
                                 f"{act.name} {side} {v}", data, meta={"kind": "pose", "action": act.name})
                     for side in SIDES for v in pose_views])
    sheets.append(("poses", rows))
    set_action(None)
    clear_props()

if args.stress:
    hands, rig = hands_rig()
    rows = []
    for name, act in hands.stress_actions(arm, rig).items():
        set_action(act)
        set_frame(act.frame_range[0])
        data = evaluated()
        rows.append([render_hand(side, v, os.path.join(args.out, f"stress_{name}_{side}_{v}.png"),
                                 f"stress {name} {side} {v}", data, meta={"kind": "stress", "pose": name})
                     for side in SIDES for v in stress_views])
        set_action(None)
    sheets.append(("stress", rows))


# ---------------------------------------------------------------- contact sheets
def contact_sheet(name, rows):
    rows = [r for r in rows if r]
    if not rows:
        return None
    cols = max(len(r) for r in rows)
    sheet = np.full((len(rows) * H, cols * W, 4), 0.35, dtype=np.float32)
    sheet[..., 3] = 1.0
    for ri, row in enumerate(rows):
        for ci, path in enumerate(row):
            img = bpy.data.images.load(path, check_existing=False)
            w, h = img.size
            px = np.empty(w * h * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            bpy.data.images.remove(img)
            px = px.reshape(h, w, 4)
            y0 = (len(rows) - 1 - ri) * H  # Blender images are stored bottom row first
            sheet[y0:y0 + min(h, H), ci * W:ci * W + min(w, W)] = px[:H, :W]
    out = bpy.data.images.new("sheet_" + name, cols * W, len(rows) * H, alpha=False)
    out.pixels.foreach_set(sheet.ravel())
    path = os.path.join(args.out, f"sheet_{name}.jpg")
    out.filepath_raw = path
    out.file_format = "JPEG"
    out.save()
    bpy.data.images.remove(out)
    return path


if not args.no_sheets:
    for name, rows in sheets:
        p = contact_sheet(name, rows)
        if p:
            print("SHEET", p)
            MANIFEST["sheets"].append({"file": os.path.basename(p), "name": name,
                                       "rows": [[os.path.basename(x) for x in r] for r in rows if r]})
with open(os.path.join(args.out, "manifest.json"), "w") as f:
    json.dump(MANIFEST, f, indent=1)
print("HAND_RENDERS_DONE", args.out)
