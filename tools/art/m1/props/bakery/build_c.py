"""Build C: hybrid. Build A's code-built shell and interior, dressed with Tripo-made hero details:
- the oven, cut out of the Tripo interior room (image-to-model), decimated, its texture re-baked into its own
  1K map (Cycles, selected-to-active) so it does not drag the room's whole 8K atlas along;
- the hanging sign, the striped awning and the chimney top, taken from the Tripo generate_parts bakery
  (the same parts Build B uses), decimated, textures downscaled.
The glowing beads, the door and every collider stay code-built (they are interactive or gameplay-critical).

Run: Blender -b --factory-startup --python proto/scripts/build_c.py

M1 copy (tools/art/m1/props/bakery/, 2026-11-06): runs the M1 copy of build_a.py, then steps 1 and 2 as build C
does; step 3 (report, save, export) is m1.py's: the yard, its wall and gate, the trellis wing with the walkable
stone top, the markers, the collision nodes, the turn into the M1 frame (yard to +Z, pivot at the gate), the
plain .glb and the .blend in art/3d/m1/props/bakery/.
  Blender -b --factory-startup --python tools/art/m1/props/bakery/build_c.py
"""
import math
import os
import runpy
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
T0 = time.time()
TT = {}
sys.argv = [sys.argv[0], "--", "--label", "c", "--skip", "export,oven,sign,awning,chimney_top"]
runpy.run_path(os.path.join(HERE, "build_a.py"), run_name="__main__")
TT["shell_from_build_a"] = round(time.time() - T0, 2)

import common as C  # noqa: E402

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

SHELL_GLB = "/Users/tony.guillaro/ai-runs/buildings-research/round2/tripo/t1b-texture/model.glb"
ROOM_GLB = "/Users/tony.guillaro/ai-runs/buildings-research/tripo/t3-interior/model/tripo-out/br-t3-interior-model-aa3e6c90/model.glb"
scn = bpy.context.scene
ROOTC = bpy.data.collections["bakery_c"]
HERO = C.coll("tripo_hero_c", ROOTC)
REP = {"label": "c", "hero": {}}
# Build A's numbers (same script, same values)
T, IL, IW = 0.35, 8.4, 5.6
X1, Y1 = IL / 2 + T, IW / 2 + T
X0, Y0 = -X1, -Y1
XI0 = -IL / 2
FL = 0.15
OV_Y = 1.1
SHOP_A0, SHOP_A1 = -0.8, 2.0
CH_X, CH_Y = XI0 + 0.65, OV_Y + 0.1


def tick(name, t):
    TT[name] = round(time.time() - t, 2)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.data.transform(mw)
        o.matrix_world = Matrix.Identity(4)
        o.rotation_mode = "XYZ"
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    return meshes


def coords(o):
    me = o.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def ntris(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


def decimate(o, target):
    n0 = ntris(o)
    if n0 > target:
        m = o.modifiers.new("dec", "DECIMATE")
        m.ratio = max(1e-4, target / n0)
        m.use_collapse_triangulate = True
        C.apply_mods(o)
    return n0, ntris(o)


def place(o, scale, rotz, anchor_from, anchor_to):
    """Scale and rotate a part about the origin, then move so that the point anchor_from(bbox) lands on anchor_to."""
    o.data.transform(Matrix.Rotation(rotz, 4, "Z") @ Matrix.Diagonal((scale, scale, scale, 1)))
    c = coords(o)
    p = anchor_from(c.min(0), c.max(0))
    o.data.transform(Matrix.Translation(Vector(anchor_to) - Vector(p)))
    c = coords(o)
    return c.min(0), c.max(0)


def downscale_images(objs, color_max=512, data_max=256):
    seen = set()
    for o in objs:
        for m in o.data.materials:
            if not m or not m.node_tree:
                continue
            for n in m.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image and n.image.name not in seen:
                    im = n.image
                    seen.add(im.name)
                    cap = color_max if im.colorspace_settings.name.lower().startswith("srgb") else data_max
                    if im.size[0] > cap:
                        im.scale(cap, cap)


# ------------------------------------------------------------------ 1. exterior hero parts from the Tripo bakery
t = time.time()
parts = import_glb(SHELL_GLB)
P = {o.name.split("tripo_part_")[-1].split(".")[0]: o for o in parts}
# same alignment as Build B: walls on the axes, door leaf 2.39 m tall
me0 = P["0"].data
me0.calc_loop_triangles()
nrm = np.array([tr.normal[:] for tr in me0.loop_triangles])
ar = np.array([tr.area for tr in me0.loop_triangles])
msk = np.abs(nrm[:, 2]) < 0.3
angs = np.degrees(np.arctan2(nrm[msk, 1], nrm[msk, 0])) % 90.0
h, e = np.histogram(angs, bins=180, range=(0, 90), weights=ar[msk])
hs = np.convolve(np.concatenate([h[-3:], h, h[:3]]), np.ones(5) / 5, mode="same")[3:-3]
ang = float((e[int(np.argmax(hs))] + e[int(np.argmax(hs)) + 1]) / 2)
for o in parts:
    o.data.transform(Matrix.Rotation(math.radians(-ang), 4, "Z"))
allc = np.concatenate([coords(o) for o in parts])
mn, mx = allc.min(0), allc.max(0)
dco = coords(P["10"])
S = 2.39 / float(dco[:, 2].max() - dco[:, 2].min())
M = Matrix.Diagonal((S, S, S, 1.0)) @ Matrix.Translation((-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2]))
for o in parts:
    o.data.transform(M)
keep = {"4": "tripo_sign", "15": "tripo_awning", "7": "tripo_chimney_top"}
for k, o in list(P.items()):
    if k not in keep:
        C.remove(o)
for k, nm in keep.items():
    P[k].name = nm
    C.link(P[k], HERO)
tick("import_exterior_parts", t)
t = time.time()
budget = {"4": 2500, "15": 4000, "7": 3000}
for k in keep:
    REP["hero"][keep[k]] = {"tris_in_out": list(decimate(P[k], budget[k]))}
downscale_images([P[k] for k in keep], 512, 256)
# awning over the shop window (south side), 3.3 m wide
aw = P["15"]
REP["hero"]["tripo_awning"]["bbox_m"] = [list(map(float, b)) for b in place(
    aw, 3.3 / float(np.ptp(coords(aw)[:, 0])), 0.0,
    lambda a, b: ((a[0] + b[0]) / 2, b[1], b[2]), ((SHOP_A0 + SHOP_A1) / 2, Y0 - 0.02, FL + 2.83))]
# hanging sign at the north-east corner, arm along +Y (rotated a quarter turn), 1.5 m arm
sg = P["4"]
REP["hero"]["tripo_sign"]["bbox_m"] = [list(map(float, b)) for b in place(
    sg, 1.5 / float(np.ptp(coords(sg)[:, 0])), math.pi / 2,
    lambda a, b: ((a[0] + b[0]) / 2, a[1], b[2]), (X1 + 0.06, Y1 + 0.02, FL + 3.08))]
# chimney top on Build A's stone stack (0.9 m wide), sunk 0.25 m into the stack
ch = P["7"]
REP["hero"]["tripo_chimney_top"]["bbox_m"] = [list(map(float, b)) for b in place(
    ch, 0.95 / float(np.ptp(coords(ch)[:, 0])), 0.0,
    lambda a, b: ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]), (CH_X, CH_Y, 6.0))]
tick("place_exterior_parts", t)

# ------------------------------------------------------------------ 2. the oven, cut from the Tripo interior room
t = time.time()
room = import_glb(ROOM_GLB)[0]
me = room.data
n = len(me.polygons)
ctr = np.empty(n * 3)
me.polygons.foreach_get("center", ctr)
ctr = ctr.reshape(-1, 3)
nr = np.empty(n * 3)
me.polygons.foreach_get("normal", nr)
nr = nr.reshape(-1, 3)
x, y, z = ctr[:, 0], ctr[:, 1], ctr[:, 2]
in_box = (x > -0.30) & (x < -0.085) & (y > -0.205) & (y < 0.112) & (z > -0.172) & (z < 0.228)
dome = ((x + 0.205) ** 2 + (y + 0.054) ** 2 < 0.165 ** 2) & (z < 0.09)
stack = (x > -0.285) & (x < -0.165) & (y > -0.125) & (y < 0.015)
front_zone = x >= -0.222
wall_face = (nr[:, 0] > 0.75) & (x < -0.215) & ~stack
floor_face = (z < -0.163) & (nr[:, 2] > 0.8)
beam_zone = (z > 0.165) & ~stack
take = in_box & (front_zone | dome | stack) & ~wall_face & ~floor_face & ~beam_zone
bm = bmesh.new()
bm.from_mesh(me)
bm.faces.ensure_lookup_table()
drop = [bm.faces[i] for i in np.where(~take)[0]]
bmesh.ops.delete(bm, geom=drop, context="FACES")
bm.to_mesh(me)
bm.free()
room.name = "tripo_oven_hi"
REP["hero"]["tripo_oven"] = {"faces_cut_from_room": int(take.sum()), "room_faces": n}
oc = coords(room)
k_ov = 2.1 / float(np.ptp(oc[:, 1]))         # 2.1 m wide like Build A's oven
lo_b = place(room, k_ov, 0.0, lambda a, b: (a[0], (a[1] + b[1]) / 2, a[2]), (XI0 - 0.04, OV_Y, FL))
REP["hero"]["tripo_oven"]["bbox_m"] = [list(map(float, b)) for b in lo_b]
REP["hero"]["tripo_oven"]["m_per_unit"] = round(k_ov, 3)
tick("cut_oven", t)

# low-poly copy + own UVs + baked colour map (falls back to the downscaled room atlas if baking fails)
t = time.time()
lo = room.copy()
lo.data = room.data.copy()
lo.name = "tripo_oven"
C.link(lo, HERO)
C.link(room, HERO)
REP["hero"]["tripo_oven"]["tris_in_out"] = list(decimate(lo, 9000))
baked = False
try:
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    lo.select_set(True)
    bpy.context.view_layer.objects.active = lo
    uvl = lo.data.uv_layers.new(name="bake")
    lo.data.uv_layers.active = uvl
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    img = bpy.data.images.new("tripo_oven_baked_color", 1024, 1024)
    mat = bpy.data.materials.new("tripo_oven_baked")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = img
    uvn = nt.nodes.new("ShaderNodeUVMap")
    uvn.uv_map = "bake"
    nt.links.new(uvn.outputs["UV"], tn.inputs["Vector"])
    nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.85
    nt.nodes.active = tn
    lo.data.materials.clear()
    lo.data.materials.append(mat)
    scn.render.engine = "CYCLES"
    scn.cycles.device = "CPU"
    scn.cycles.samples = 4
    scn.render.bake.use_selected_to_active = True
    scn.render.bake.cage_extrusion = 0.04
    scn.render.bake.max_ray_distance = 0.15
    scn.render.bake.margin = 6
    room.select_set(True)
    lo.select_set(True)
    bpy.context.view_layer.objects.active = lo
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, use_selected_to_active=True, cage_extrusion=0.04,
                        max_ray_distance=0.15, margin=6)
    img.pack()
    # keep only the bake UV layer on the low-poly oven
    for layer in list(lo.data.uv_layers):
        if layer.name != "bake":
            lo.data.uv_layers.remove(layer)
    baked = True
except Exception as ex:  # noqa: BLE001
    REP["hero"]["tripo_oven"]["bake_error"] = str(ex)
    try:
        bpy.ops.object.mode_set(mode="OBJECT")
    except Exception:  # noqa: BLE001
        pass
    downscale_images([lo], 2048, 1024)
REP["hero"]["tripo_oven"]["texture"] = "baked 1024 colour map (own UVs)" if baked else "room atlas downscaled to 2048"
C.remove(room)
tick("oven_lowpoly_and_bake", t)

# glow: a warm emissive disc in the oven's mouth so it reads as lit (the Tripo texture is only painted fire)
lo_mn, lo_mx = coords(lo).min(0), coords(lo).max(0)
oven_front = float(lo_mx[0])
REP["hero"]["tripo_oven"]["front_x"] = round(oven_front, 3)
# move Build A's ledge, bead bowl and glowing beads to the new oven front, and refit the oven collider
shift = oven_front - (XI0 + 1.63)
for nm in ("oven_ledge", "bead_bowl", "interior_c_glow_beads"):
    ob = bpy.data.objects.get(nm)
    if ob:
        ob.data.transform(Matrix.Translation((shift, 0, 0)))
col = bpy.data.objects.get("oven-col")
if col:
    cc = coords(col)
    v = cc.copy()
    v[:, 0] = np.where(cc[:, 0] > cc[:, 0].mean(), oven_front + 0.52, XI0)
    v[:, 2] = np.where(cc[:, 2] > cc[:, 2].mean(), float(lo_mx[2]), FL)
    col.data.vertices.foreach_set("co", v.ravel())
    col.data.update()
scn["oven_focus"] = (oven_front + 0.2, OV_Y, FL + 1.1)

# ------------------------------------------------------------------ 3. M1: the yard, the trellis wing, markers, collision, export
scn.render.engine = "BLENDER_EEVEE"
import m1  # noqa: E402

TT["before_m1"] = round(time.time() - T0, 1)
m1.finish(REP, TT)
