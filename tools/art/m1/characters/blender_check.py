"""Blender check and contact sheets for one M1 character file.

Run (Blender 5.2, in the background, never the running app):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender_check.py -- \
      --glb FILE.glb --kind person|tassel|gearling --name NAME --sheets DIR --tiles DIR --report OUT.json \
      [--trellis TRELLIS.glb] [--tile 300] [--rows 6]

What it does:
1. Imports the file with Blender's own glTF importer, default options, the scene at 30 frames a second, and
   records what it made: objects by type, bones, actions, triangles, vertices, and any glTF node it did not make.
2. Plays every clip in Blender (each clip alone: its action and slot on every object it moves, the NLA tracks
   muted, every other object and bone at its rest) and compares Blender with gltf_io.py, a plain reading of the
   glTF 2.0 spec, at each clip's start, middle and end: the world position of every node (bones' heads, objects,
   the vis nodes), and at the middle every skinned vertex (Blender's armature deform against the spec's skinning,
   each glTF vertex to the nearest Blender vertex).
3. Renders a contact sheet with EEVEE: a row of four rest views (front, its left, back, three-quarter), then a row
   for each clip with four moments (evenly spaced). The hand poses get a body view and both hands close up;
   Rafi's chalk clips the touch, the lift from the tray, the touch close up and the lift off the board, with the
   chalk where his README says (on R_PinchSocket from chalk_show_s to chalk_hide_s, in the tray otherwise) and the
   board and tray where the README puts them; the climb clips are shown on the motion proof's test trellis.
   Each tile is labelled (the render stamp's note); the tiles are joined into pages of ROWS rows with numpy.
Axes: glTF (x, y, z) is Blender (x, -z, y). The people face +X; Tassel and the Gearlings face glTF +Z (Blender -Y).
"""

import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.kdtree import KDTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gltf_io  # noqa: E402

A = sys.argv[sys.argv.index("--") + 1:]


def opt(name, default=None):
    return A[A.index(name) + 1] if name in A else default


GLB = opt("--glb")
KIND = opt("--kind")
NAME = opt("--name")
SHEETS = opt("--sheets")
TILES = opt("--tiles")
REPORT = opt("--report")
TRELLIS = opt("--trellis")
TILE = int(opt("--tile", 300))
ROWS = int(opt("--rows", 6))
FPS = 30
os.makedirs(SHEETS, exist_ok=True)
os.makedirs(TILES, exist_ok=True)
C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # glTF to Blender
CI = C.inverted()


def gp(p):
    """glTF point or direction to Blender."""
    return Vector((p[0], -p[2], p[1]))


def gmat(m):
    """glTF column-major 4x4 to a Blender world matrix."""
    M = Matrix([[m[0], m[4], m[8], m[12]], [m[1], m[5], m[9], m[13]], [m[2], m[6], m[10], m[14]],
                [m[3], m[7], m[11], m[15]]])
    return C @ M @ CI


# ---- import ----------------------------------------------------------------------------------------------------
bpy.ops.wm.read_homefile(use_empty=True)
sc = bpy.context.scene
sc.render.fps, sc.render.fps_base = FPS, 1.0
g = gltf_io.GLB(GLB)
js = g.json
nodes = js["nodes"]
t0 = time.time()
res = bpy.ops.import_scene.gltf(filepath=GLB)
rep = {"file": GLB, "name": NAME, "kind": KIND, "blender": bpy.app.version_string,
       "import": {"result": sorted(res), "seconds": round(time.time() - t0, 2)}}
objs = list(sc.objects)
by_type = {}
for o in objs:
    by_type[o.type] = by_type.get(o.type, 0) + 1
tris = verts = 0
for o in objs:
    if o.type == "MESH":
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
        verts += len(o.data.vertices)
gl_tris = gl_verts = 0
for n in nodes:
    if "mesh" not in n:
        continue
    for p in js["meshes"][n["mesh"]]["primitives"]:
        gl_verts += js["accessors"][p["attributes"]["POSITION"]]["count"]
        if p.get("mode", 4) == 4:
            gl_tris += (js["accessors"][p["indices"]]["count"] if "indices" in p
                        else js["accessors"][p["attributes"]["POSITION"]]["count"]) // 3
arms = [o for o in objs if o.type == "ARMATURE"]
bones = sorted(b.name for a in arms for b in a.data.bones)
gl_joints = sorted({nodes[j]["name"] for s in js.get("skins", []) for j in s["joints"]})
made = {o.name for o in objs} | set(bones)
acts = {a.name: tuple(a.frame_range) for a in bpy.data.actions}
gl_anims = {a["name"]: gltf_io.Clip(g, a) for a in js.get("animations", [])}
range_err = {k: round(abs(acts[k][1] - c.end * FPS), 3) for k, c in gl_anims.items() if k in acts}
rep["import"].update({
    "objects": by_type, "meshes_blender": {o.name: len(o.data.vertices) for o in objs if o.type == "MESH"},
    "triangles_blender": tris, "triangles_gltf": gl_tris,
    "vertices_blender": verts, "vertices_gltf": gl_verts,
    "bones": len(bones), "joints_gltf": len(gl_joints), "bones_match_joints": bones == gl_joints,
    "gltf_nodes_not_made": sorted(n.get("name", "?") for n in nodes if n.get("name") not in made),
    "actions": len(acts), "animations_gltf": len(gl_anims), "actions_match": set(acts) == set(gl_anims),
    "action_end_vs_clip_end_frames_worst": max(range_err.values()) if range_err else 0.0,
})
par = gltf_io.parents_of(js)
vis_objs = sorted((o for o in objs if o.name.startswith("vis.")), key=lambda o: o.name)
if vis_objs:
    want = {n["name"]: nodes[par[i]]["name"] for i, n in enumerate(nodes) if n.get("name", "").startswith("vis.")}
    rep["import"]["vis_nodes"] = len(vis_objs)
    rep["import"]["vis_parented_to_their_bones"] = all(o.parent_type == "BONE" and o.parent_bone == want.get(o.name)
                                                         for o in vis_objs)

# ---- rest and clips ----------------------------------------------------------------------------------------------
node_index = {n.get("name"): i for i, n in enumerate(nodes)}
joint_names = set(gl_joints)
anim_targets = {nodes[c["target"]["node"]].get("name") for a in js.get("animations", []) for c in a["channels"]}
animated = [o for o in objs if o.animation_data]
REST_W = gltf_io.world_matrices(js)


def depth(o):
    d = 0
    while o.parent:
        o, d = o.parent, d + 1
    return d


rest_objs = sorted((o for o in objs if o.name in anim_targets and o.name not in joint_names), key=depth)


def to_rest():
    for o in animated:
        ad = o.animation_data
        ad.action = None
        for t in ad.nla_tracks:
            t.mute = True
    for a in arms:
        for pb in a.pose.bones:
            pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    for o in rest_objs:  # parents first, so each child is placed against its parent's rest
        o.matrix_world = gmat(REST_W[node_index[o.name]])
        bpy.context.view_layer.update()


def use_clip(name):
    to_rest()
    act = bpy.data.actions.get(name)
    if not act:
        return
    for o in animated:
        slot = next((s for s in act.slots if s.identifier == "OB" + o.name), None)
        if slot:
            o.animation_data.action = act
            o.animation_data.action_slot = slot


def at_time(t):
    f = t * FPS
    fi = int(math.floor(f + 1e-6))
    sc.frame_set(fi, subframe=min(max(0.0, f - fi), 0.999999))


# ---- the spec's skinning, with numpy -----------------------------------------------------------------------------
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8, 5122: np.int16, 5120: np.int8}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def acc_np(i):
    a = js["accessors"][i]
    bv = js["bufferViews"][a["bufferView"]]
    dt, comps = np.dtype(DT[a["componentType"]]), NC[a["type"]]
    elem = dt.itemsize * comps
    stride = bv.get("byteStride", elem)
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    n = a["count"]
    raw = np.frombuffer(g.bin, dtype=np.uint8, count=stride * (n - 1) + elem, offset=off)
    rows = np.lib.stride_tricks.as_strided(raw, shape=(n, elem), strides=(stride, 1)).copy()
    out = rows.view(dt).reshape(n, comps).astype(np.float64)
    if a.get("normalized"):
        out /= np.iinfo(dt).max
    return out


SKIN_PRIMS = []  # (node index, positions, [(joints, weights)], skin index)
for i, n in enumerate(nodes):
    if "mesh" in n and "skin" in n:
        for p in js["meshes"][n["mesh"]]["primitives"]:
            at = p["attributes"]
            sets = []
            k = 0
            while f"JOINTS_{k}" in at:
                sets.append((acc_np(at[f"JOINTS_{k}"]).astype(np.int64), acc_np(at[f"WEIGHTS_{k}"])))
                k += 1
            SKIN_PRIMS.append((i, acc_np(at["POSITION"]), sets, n["skin"]))
IBM = {si: acc_np(s["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1) if "inverseBindMatrices" in s
       else np.tile(np.eye(4), (len(s["joints"]), 1, 1)) for si, s in enumerate(js.get("skins", []))}


def spec_skin_points(wm):
    out = []
    for i, P, sets, si in SKIN_PRIMS:
        J = js["skins"][si]["joints"]
        W = np.array([np.array(wm[j]).reshape(4, 4).T for j in J])
        S = W @ IBM[si]
        Ph = np.c_[P, np.ones(len(P))]
        acc = np.zeros((len(P), 4))
        for jj, ww in sets:
            for k in range(jj.shape[1]):
                acc += ww[:, k, None] * np.einsum("nij,nj->ni", S[jj[:, k]], Ph)
        out.append(acc[:, :3])
    if not out:
        return None
    Q = np.concatenate(out)
    return np.c_[Q[:, 0], -Q[:, 2], Q[:, 1]]


skinned_objs = [o for o in objs if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]


def blender_skin_points():
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in skinned_objs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        buf = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", buf)
        M = np.array(ev.matrix_world)
        pts.append(buf.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3])
        ev.to_mesh_clear()
    return np.concatenate(pts) if pts else None


# ---- compare Blender's playback with gltf_io's --------------------------------------------------------------------
def node_world_blender():
    out = {}
    for o in objs:
        out[o.name] = o.matrix_world.translation.copy()
    for a in arms:
        for pb in a.pose.bones:
            out[pb.name] = a.matrix_world @ pb.head
    return out


def category(i):
    """joints (Blender bones), children of joints that are not joints (Blender objects parented to a bone, such as
    the Skywright's vis nodes), and every other node."""
    nm = nodes[i].get("name")
    if nm in joint_names:
        return "joints"
    if i in par and nodes[par[i]].get("name") in joint_names:
        return "children_of_joints"
    return "other_nodes"


CAT = {i: category(i) for i in range(len(nodes))}
worst_by = {}  # category -> (mm, where)
skin_worst = (0.0, None)
per_clip = {}
for name, clip in gl_anims.items():
    use_clip(name)
    cw = {}
    for t in (clip.start, 0.5 * (clip.start + clip.end), clip.end):
        at_time(t)
        bw = node_world_blender()
        wm = clip.pose(t)
        for i, n in enumerate(nodes):
            nm = n.get("name")
            if nm in bw and "skin" not in n:
                d = (bw[nm] - gp(wm[i][12:15])).length * 1000
                c = CAT[i]
                cw[c] = max(cw.get(c, 0.0), d)
                if d >= worst_by.get(c, (-1.0, None))[0]:
                    worst_by[c] = (d, f"{name} t={t:.3f} {nm}")
        if t == 0.5 * (clip.start + clip.end) and SKIN_PRIMS:
            Q = spec_skin_points(wm)
            B = blender_skin_points()
            kd = KDTree(len(B))
            for k, p in enumerate(B):
                kd.insert(p, k)
            kd.balance()
            d = max(kd.find(q)[2] for q in Q) * 1000
            if d > skin_worst[0] or skin_worst[1] is None:
                skin_worst = (d, f"{name} t={t:.3f}")
    per_clip[name] = {c: round(v, 3) for c, v in sorted(cw.items())}
rep["playback_vs_gltf_io"] = {
    "worst_node_mm": {c: round(v[0], 3) for c, v in sorted(worst_by.items())},
    "where": {c: v[1] for c, v in sorted(worst_by.items())},
    "per_clip_worst_node_mm": per_clip,
    "nodes_what": "world position of every node at each clip's start, middle and end: the joints (Blender's bones' "
                  "heads), the children of joints that are not joints (objects Blender parents to a bone) and the "
                  "other nodes",
}
if SKIN_PRIMS:
    rep["playback_vs_gltf_io"].update({
        "worst_skin_vertex_mm": round(skin_worst[0], 4), "skin_where": skin_worst[1],
        "skin_what": "at each clip's middle, every skinned vertex by the spec's skinning, to the nearest vertex of "
                     "Blender's armature-deformed mesh",
        "skinned_vertices_gltf": sum(len(P) for _, P, _, _ in SKIN_PRIMS),
    })

# ---- scene for renders -------------------------------------------------------------------------------------------
engines = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
eng = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
sc.render.engine = eng
try:
    sc.eevee.taa_render_samples = 16
except AttributeError:
    pass
sc.render.resolution_x = sc.render.resolution_y = TILE
sc.render.resolution_percentage = 100
sc.render.film_transparent = False
sc.render.image_settings.file_format = "PNG"
sc.render.use_stamp = True
for k in ("date", "time", "render_time", "frame", "frame_range", "memory", "hostname", "camera", "lens", "scene",
          "marker", "filename", "sequencer_strip", "note"):
    if hasattr(sc.render, "use_stamp_" + k):
        setattr(sc.render, "use_stamp_" + k, k == "note")
sc.render.stamp_font_size = 13
sc.render.stamp_background = (0, 0, 0, 0.6)
world = bpy.data.worlds.new("m1check.world")
sc.world = world
if world.node_tree is None:
    world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.62, 0.70, 0.80, 1)
bg.inputs[1].default_value = 0.9
sun = bpy.data.objects.new("m1check.sun", bpy.data.lights.new("m1check.sun", "SUN"))
sun.data.energy = 3.5
sun.rotation_euler = (math.radians(50), 0, math.radians(30))
sc.collection.objects.link(sun)
cam = bpy.data.objects.new("m1check.cam", bpy.data.cameras.new("m1check.cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.lens_unit = "FOV"
cam.data.angle = math.radians(30)
cam.data.clip_start = 0.005


def flat_material(name, color):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = color
    return m


bpy.ops.mesh.primitive_plane_add(size=30)
ground = bpy.context.active_object
ground.name = "m1check.ground"
ground.data.materials.append(flat_material("m1check.ground", (0.42, 0.40, 0.36, 1)))

mesh_node_names = {n.get("name") for n in nodes if "mesh" in n}
shown = [o for o in objs if o.type == "MESH" and o.name in mesh_node_names and not o.name.endswith(".collision")]
for o in objs:
    if o.type == "MESH" and o not in shown:
        o.hide_render = True  # the Gearlings' collision shapes, and the importer's own bone shape ("Icosphere")
if KIND == "person":
    for o in shown:
        if o not in skinned_objs:
            o.hide_render = True
    shown = skinned_objs
FWD = Vector((1, 0, 0)) if KIND == "person" else Vector((0, -1, 0))

trellis_objs = []
if TRELLIS and KIND == "person":
    before = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=TRELLIS)
    trellis_objs = [o for o in sc.objects if o not in before]
    for o in trellis_objs:
        o.hide_render = True

chalk_objs = {}
if NAME == "rafi":
    def box(name, lo, hi, color):
        bpy.ops.mesh.primitive_cube_add(size=1)
        b = bpy.context.active_object
        b.name = name
        b.location = [(a + c) / 2 for a, c in zip(lo, hi)]
        b.scale = [(c - a) for a, c in zip(lo, hi)]
        b.data.materials.append(flat_material(name, color))
        b.hide_render = True
        return b

    # Rafi's board as art/3d/characters/README.md ("Rafi's chalk board") gives it, in Blender's axes (forward, his
    # left, up): the writing surface the plane x = 0.291 facing him, 0.56 m wide centred on the anchor (y 0.0625),
    # 0.60 to 0.92 m up as in the README's check renders; the tray a block along its foot, top at 0.60 m, 0.07 m out
    # from the slate, 2 cm thick
    chalk_objs["slate"] = box("m1check.slate", (0.291, 0.0625 - 0.28, 0.60), (0.311, 0.0625 + 0.28, 0.92),
                              (0.08, 0.10, 0.09, 1))
    chalk_objs["tray"] = box("m1check.tray", (0.221, 0.0625 - 0.28, 0.58), (0.291, 0.0625 + 0.28, 0.60),
                             (0.35, 0.22, 0.12, 1))
    bpy.ops.mesh.primitive_cylinder_add(radius=0.005, depth=0.06, vertices=24)
    ch = bpy.context.active_object
    ch.name = "m1check.chalk"
    ch.data.materials.append(flat_material("m1check.chalk", (0.95, 0.95, 0.92, 1)))
    ch.hide_render = True
    chalk_objs["chalk"] = ch

surfaces = {}  # clip -> objects shown only in it: the surfaces the README says the Skywright's clips expect
if NAME == "skywright":
    def slab(name, lo, hi, color):
        bpy.ops.mesh.primitive_cube_add(size=1)
        b = bpy.context.active_object
        b.name = name
        b.location = [(a + c) / 2 for a, c in zip(lo, hi)]
        b.scale = [(c - a) for a, c in zip(lo, hi)]
        b.data.materials.append(flat_material(name, color))
        b.hide_render = True
        return b

    # art/3d/characters/README.md: "the push's wall is the upright plane 0.309 m in front of the origin", "the
    # climb's ledge is a block whose top is 1.335 m above the ground and whose front face ... is the upright plane
    # 0.45 m in front of the origin" (the ledge clip is `mantle` here)
    surfaces["push"] = [slab("m1check.wall", (0.309, -0.8, 0.0), (0.329, 0.8, 2.2), (0.55, 0.52, 0.48, 1))]
    surfaces["mantle"] = [slab("m1check.ledge", (0.45, -0.9, 0.0), (1.9, 0.9, 1.335), (0.50, 0.47, 0.42, 1))]


def place_chalk(clipname, t):
    """The 1 x 6 cm stick, as the README says: on R_PinchSocket along its +Y, centred on it, from chalk_show_s to
    chalk_hide_s; otherwise upright in the tray centred on chalk_tray_m (Blender axes)."""
    ex = next(a for a in js["animations"] if a["name"] == clipname).get("extras", {})
    ch = chalk_objs["chalk"]
    if ex["chalk_show_s"] <= t <= ex["chalk_hide_s"]:
        m = gl_anims[clipname].pose(t)[node_index["R_PinchSocket"]]
        c, y = gp(m[12:15]), gp(m[4:7]).normalized()
    else:
        c, y = Vector(ex["chalk_tray_m"]), Vector((0, 0, 1))
    ch.location = c
    ch.rotation_mode = "QUATERNION"
    ch.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(y)


def bbox_now(objs_):
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in objs_:
        if o.hide_render:
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        if len(me.vertices):
            buf = np.empty(len(me.vertices) * 3)
            me.vertices.foreach_get("co", buf)
            M = np.array(ev.matrix_world)
            pts.append(buf.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3])
        ev.to_mesh_clear()
    P = np.concatenate(pts)
    return Vector(P.min(0)), Vector(P.max(0))


to_rest()
sc.frame_set(0)
rest_lo, rest_hi = bbox_now(shown)
ext = rest_hi - rest_lo
REST_SIZE = max(ext.x, ext.y, ext.z)
if rest_lo.z < -0.005:  # a file whose origin is not on the ground (Tassel floats): put the floor 0.25 m below it
    ground.location.z = rest_lo.z - 0.25
rep["rest_bbox_blender_m"] = {"min": [round(x, 4) for x in rest_lo], "max": [round(x, 4) for x in rest_hi]}


def aim(target, az_deg, el_deg, dist):
    d = FWD.copy()
    d.rotate(Quaternion((0, 0, 1), math.radians(az_deg)))
    ce, se = math.cos(math.radians(el_deg)), math.sin(math.radians(el_deg))
    d = Vector((d.x * ce, d.y * ce, se))
    cam.location = target + d * dist
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (target - cam.location).to_track_quat("-Z", "Y")


def body_view(az=35, el=10, box=None):
    """Frame the body (or a given box, such as the union over a clip's moments, so travel shows)."""
    lo, hi = box or bbox_now(shown)
    s = max(REST_SIZE, (hi - lo).length * 0.8)
    aim((lo + hi) / 2, az, el, 0.5 * s / math.tan(cam.data.angle / 2) * 1.15)


def union_box(clip_times):
    los, his = [], []
    for t in clip_times:
        at_time(t)
        lo, hi = bbox_now(shown)
        los.append(lo)
        his.append(hi)
    return (Vector([min(v[i] for v in los) for i in range(3)]), Vector([max(v[i] for v in his) for i in range(3)]))


def render(path, note):
    sc.render.stamp_note_text = note
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def bone_world(name):
    for a in arms:
        pb = a.pose.bones.get(name)
        if pb:
            return a.matrix_world @ pb.head
    return None


rows = []  # (label, [tile paths])
to_rest()
sc.frame_set(0)
tiles = []
for k, (az, what) in enumerate(((0, "front"), (90, "its left"), (180, "back"), (35, "3/4"))):
    body_view(az=az, el=8)
    tiles.append(render(os.path.join(TILES, f"{NAME}_rest_{k}.png"), f"{NAME} rest, {what}"))
rows.append(("rest", tiles))

for ci, a in enumerate(js.get("animations", [])):
    name, ex = a["name"], a.get("extras", {})
    clip = gl_anims[name]
    use_clip(name)
    climb = name.startswith("climb_")
    for o in trellis_objs:
        o.hide_render = not climb
    chalk = NAME == "rafi" and "chalk_touch_s" in ex
    for o in chalk_objs.values():
        o.hide_render = not chalk
    for k_, objs_ in surfaces.items():
        for o in objs_:
            o.hide_render = k_ != name
    tiles = []
    base = os.path.join(TILES, f"{NAME}_{ci:02d}_{name}")
    if name.startswith("hand_"):
        at_time(clip.start)
        body_view()
        tiles.append(render(base + "_0.png", f"{name} {clip.start:.2f}s"))
        for side, az, el, what in (("L", 60, 25, "L hand"), ("R", -60, 25, "R hand"), ("R", -60, -35, "R palm side")):
            h, m1 = bone_world(side + "_Hand"), bone_world(side + "_Mid1")
            aim((h + m1) / 2, az, el, 0.35 * ext.z)
            tiles.append(render(base + f"_{side}{el}.png", f"{name} {what}"))
    elif chalk:
        # seen from his right: the body from behind his right shoulder, the hand close up from his right, the camera
        # on his side of the slate's face, so the chalk's tip and the board show edge-on
        moments = [("body", ex["chalk_touch_s"][0], "touch"), ("close", ex["chalk_tray_s"][1], "lifts it from tray"),
                   ("close", ex["chalk_touch_s"][0], "touch"), ("close", ex["chalk_lift_s"][-1], "lift off board")]
        for k, (view, t, what) in enumerate(moments):
            at_time(t)
            place_chalk(name, t)
            if view == "body":
                body_view(az=-125, el=20)
            else:
                aim(bone_world("R_PinchSocket"), -95, 10, 0.45)
            tiles.append(render(base + f"_{k}.png", f"{name} {t:.2f}s {what}"))
    else:
        times = [clip.start + (clip.end - clip.start) * k / 3 for k in range(4)]
        box_ = union_box(times)  # one camera for the clip, so its travel shows
        for k, t in enumerate(times):
            at_time(t)
            body_view(az=110 if climb or name in surfaces else 35, el=10, box=box_)
            tiles.append(render(base + f"_{k}.png", f"{name} {t:.2f}s"))
    rows.append((name, tiles))


# ---- pages -------------------------------------------------------------------------------------------------------
def load_px(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    px = np.empty(w * h * 4, dtype=np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    return px.reshape(h, w, 4)


pages = []
cols = 4
for p0 in range(0, len(rows), ROWS):
    chunk = rows[p0:p0 + ROWS]
    H, W = TILE * len(chunk), TILE * cols
    sheet = np.full((H, W, 4), 0.15, dtype=np.float32)
    sheet[..., 3] = 1
    for r, (label, tl) in enumerate(chunk):
        for c, tp in enumerate(tl[:cols]):
            y0 = H - (r + 1) * TILE  # Blender images start at the bottom row
            sheet[y0:y0 + TILE, c * TILE:(c + 1) * TILE] = load_px(tp)[:TILE, :TILE]
    im = bpy.data.images.new(f"sheet{p0}", W, H)
    im.pixels.foreach_set(sheet.ravel())
    out = os.path.join(SHEETS, f"{NAME}_{p0 // ROWS + 1}.jpg")
    im.filepath_raw = out
    im.file_format = "JPEG"
    try:
        im.save(filepath=out, quality=90)
    except TypeError:
        im.save()
    pages.append(out)
    bpy.data.images.remove(im)
rep["sheets"] = pages
rep["sheet_rows"] = [label for label, _ in rows]
rep["tiles"] = sum(len(t) for _, t in rows)
rep["engine"] = eng
with open(REPORT, "w") as f:
    json.dump(rep, f, indent=1)
print("BLENDER_CHECK_DONE", json.dumps({k: rep[k] for k in ("import", "playback_vs_gltf_io")})[:2500])
