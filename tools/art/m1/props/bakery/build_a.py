"""Build A: Plum's bakery built in code from a small modular kit, Poly Haven tiling materials.

Kit pieces (all functions below): thick walls with boolean-cut openings, a round-headed door opening with
stone voussoirs and an oak frame, a door leaf whose origin is its hinge, small-paned windows (frame,
muntins, glass, stone sill, oak lintel, flower box), timber posts/beams/rafters/purlins, a two-slope roof
made of a boarded slab plus stepped tile courses and a broad flat stone ridge, a round brick chimney,
and interior pieces (oven, counter, shelves, table, sacks, lamps). Box colliders end in '-col'.

Run:  Blender -b --factory-startup --python proto/scripts/build_a.py
      Blender -b --factory-startup --python proto/scripts/build_a.py -- --hybrid   (Build C: see build_c.py)

M1 copy (tools/art/m1/props/bakery/, 2026-11-06), run by build_c.py; the changes are marked "M1:".
  - the east gable faces the yard and carries the trellis wing that m1.py adds in front of it: its window (win_e)
    is gone, behind the wing, and so are the strut that would stand on the wing's walkable stone top and the
    gable's verge overhang (OVH_G_FRONT = 0: the roof ends flush with the gable, so nothing of the roof hangs over
    the stone top); the other gable keeps build A's 0.55 m overhang and its bargeboards;
  - collision for everything a player can walk into or stand on, each convex piece its own '-col' object (m1.py
    renames them '<...>.collision'): build A's boxes, plus the plinth, the corner and shop posts, the door's
    jambs and threshold, the window sills and flower box, the shop displays, the planters and pot, the sacks,
    the barrel and the peel; the gable above the walls' boxes; and the roof as it is drawn (each tile course,
    each roof slab and each ridge stone), in place of build A's two slope boxes and ridge box.
"""
import math
import os
import random
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

T0 = time.time()
ARGS = C.args()
LABEL = ARGS[ARGS.index("--label") + 1] if "--label" in ARGS else "a"
SKIP = set(ARGS[ARGS.index("--skip") + 1].split(",")) if "--skip" in ARGS else set()
C.reset()
scn = bpy.context.scene
rnd = random.Random(7)

# ------------------------------------------------------------------ proposed dimensions (metres)
T = 0.35                    # wall thickness
IL, IW = 8.4, 5.6           # inner room: length along X (door gable -> oven gable), width along Y
X1, Y1 = IL / 2 + T, IW / 2 + T
X0, Y0 = -X1, -Y1           # outer faces: 9.1 x 6.3 m footprint
XI0, XI1, YI0, YI1 = -IL / 2, IL / 2, -IW / 2, IW / 2
FL = 0.15                   # floor top (ground outside is z = 0)
EAVE = FL + 3.2             # top of the long walls at their outer face; inner clear height 3.2 m
PITCH = math.radians(30)
TANP = math.tan(PITCH)
OVH_S, OVH_G = 0.75, 0.55   # eave and gable overhangs
OVH_G_FRONT = 0.0           # M1: the yard (east) gable's verge is flush: the trellis wing's stone top meets it
SLAB = 0.16                 # roof boarding slab thickness (perpendicular)
DOOR_Y, DOOR_W, DOOR_H = -0.7, 1.40, 2.40   # clear door opening (round head)
FB = 0.12                   # oak frame band
OV_Y = 1.1                  # oven centre line (y)


def zb(y):
    """Roof underside height above a plan position y (both slopes)."""
    return EAVE + (Y1 - abs(y)) * TANP


RIDGE_Z = zb(0.0)

# ------------------------------------------------------------------ collections
ROOTC = C.coll("bakery_" + LABEL)
SHELL = C.coll("shell_" + LABEL, ROOTC)
INT = C.coll("interior_" + LABEL, ROOTC)
PROPS = C.coll("props_" + LABEL, ROOTC)
COLC = C.coll("collision_" + LABEL, ROOTC)

# ------------------------------------------------------------------ materials (Poly Haven CC0, 1K, ~512 px/m)


def vc_mat(name, rough=0.75, cull=True):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    ca = nt.nodes.new("ShaderNodeVertexColor")
    ca.layer_name = "Col"
    nt.links.new(ca.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    m.use_backface_culling = cull
    m["tile_m"] = 1.0
    return m


M = dict(
    stone=C.pbr_mat("stone_wall", "rustic_stone_wall_02", 2.0, tint=(1.0, 0.86, 0.64)),
    stone_pale=C.pbr_mat("stone_dressed", "rustic_stone_wall_02", 2.0, tint=(1.0, 1.0, 0.95)),
    plinth=C.pbr_mat("stone_plinth", "cobblestone_floor_04", 2.0, tint=(0.86, 0.82, 0.76)),
    plaster=C.pbr_mat("plaster_inside", "painted_plaster_wall", 2.0, tint=(1.0, 0.86, 0.66)),
    roof=C.pbr_mat("roof_tiles", "roof_09", 2.4, tint=(1.0, 0.7, 0.52)),
    timber=C.pbr_mat("oak_timber", "weathered_brown_planks", 2.0, tint=(0.78, 0.64, 0.5)),
    boards=C.pbr_mat("roof_boards", "brown_planks_03", 2.0, tint=(0.82, 0.64, 0.46)),
    floor=C.pbr_mat("floor_planks", "weathered_brown_planks", 2.0, tint=(1.0, 0.86, 0.7)),
    door=C.pbr_mat("door_planks", "weathered_brown_planks", 2.0, tint=(0.95, 0.7, 0.48)),
    brick=C.pbr_mat("brick_chimney", "red_brick", 2.0, tint=(1.0, 0.9, 0.85)),
    oven=C.pbr_mat("brick_oven", "castle_brick_02_red", 2.0),
    paving=C.pbr_mat("paving", "cobblestone_floor_04", 2.0),
    iron=C.flat_mat("iron", (0.045, 0.04, 0.035), rough=0.55, metal=0.85),
    brass=C.flat_mat("brass", (0.75, 0.52, 0.22), rough=0.3, metal=1.0),
    glass=C.flat_mat("glass", (0.72, 0.8, 0.84), rough=0.05, alpha=0.22),
    fire=C.flat_mat("oven_fire", (1.0, 0.35, 0.08), rough=0.9, emit=((1.0, 0.3, 0.06), 4.0)),
    beads=C.flat_mat("glow_beads", (1.0, 0.8, 0.35), rough=0.3, emit=((1.0, 0.62, 0.22), 10.0)),
    lamp=C.flat_mat("lamp_glow", (1.0, 0.85, 0.6), rough=0.4, emit=((1.0, 0.6, 0.3), 2.5)),
    soot=C.flat_mat("soot", (0.025, 0.02, 0.018), rough=0.95),
    painted=vc_mat("painted_props", 0.7),
    cloth=vc_mat("cloth_awning", 0.9, cull=False),
)
COLORS = dict(bread=(0.70, 0.42, 0.17), bread2=(0.52, 0.29, 0.11), crust=(0.80, 0.55, 0.26), leaf=(0.15, 0.30, 0.08),
              leaf2=(0.22, 0.38, 0.10), pink=(0.92, 0.40, 0.58), white=(0.92, 0.90, 0.86), yellow=(0.95, 0.72, 0.22),
              terracotta=(0.60, 0.28, 0.15), red=(0.60, 0.10, 0.08), cream=(0.86, 0.80, 0.66), sack=(0.78, 0.71, 0.56),
              basket=(0.55, 0.38, 0.18), flour=(0.93, 0.91, 0.86))
COLORS["sack"] = (0.58, 0.47, 0.31)


def paint(ob, rgb, mat="painted"):
    me = ob.data
    if not me.materials:
        me.materials.append(M[mat])
    ca = me.color_attributes.get("Col") or me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    for d in ca.data:
        d.color = (*rgb, 1.0)
    return ob


# ------------------------------------------------------------------ kit: generic helpers


def beam(name, p0, p1, w, h, mat, up=(0, 0, 1), col=None, tile=None):
    """Timber/iron beam from p0 to p1, cross-section w x h; wood grain runs along the beam."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    L = d.length
    X = d.normalized()
    U = Vector(up)
    Z = U - X * U.dot(X)
    if Z.length < 1e-6:
        Z = Vector((0, 1, 0)) - X * X.y
    Z.normalize()
    Y = Z.cross(X)
    R = Matrix(((X.x, Y.x, Z.x, 0), (X.y, Y.y, Z.y, 0), (X.z, Y.z, Z.z, 0), (0, 0, 0, 1)))
    sx, sy, sz = L / 2, w / 2, h / 2
    v = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz), (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    ob = C.mesh_obj(name, v, C.BOX_F, [mat] if mat else None, col=col)
    if mat:
        C.box_uv_mesh(ob.data, Matrix.Identity(4), tile or mat.get("tile_m", 2.0), grain=0,
                      offset=(rnd.random(), rnd.random()))
    ob.data.transform(Matrix.Translation((p0 + p1) / 2) @ R)
    ob.data.update()
    return ob


def m1_col(name, objs=(), pts=()):
    """M1: a closed convex collider '<name>-col' in the collision collection: the convex hull of the objects'
    vertices (world space) and of the points."""
    P = [o.matrix_world @ v.co for o in objs for v in o.data.vertices] + [Vector(p) for p in pts]
    bm = bmesh.new()
    for p in P:
        bm.verts.new(p)
    res = bmesh.ops.convex_hull(bm, input=bm.verts[:], use_existing_faces=False)
    unused = [v for v in res.get("geom_unused", []) if isinstance(v, bmesh.types.BMVert)]
    if unused:
        bmesh.ops.delete(bm, geom=unused, context="VERTS")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name + "-col")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name + "-col", me)
    C.link(ob, COLC)
    ob.hide_render = True
    ob.display_type = "WIRE"
    ob["collision"] = "convex"
    return ob


WALLS = {
    "south": dict(axis=1, sign=-1, outer=Y0),
    "north": dict(axis=1, sign=1, outer=Y1),
    "east": dict(axis=0, sign=1, outer=X1),
    "west": dict(axis=0, sign=-1, outer=X0),
}


def wb(wall, a0, a1, d0, d1, z0, z1):
    """Box corners from an along-wall range, a depth range (0 = outer face, + = inward) and a z range."""
    w = WALLS[wall]
    ax = w["axis"]
    al = 1 - ax
    c0, c1 = w["outer"] - w["sign"] * d0, w["outer"] - w["sign"] * d1
    mn, mx = [0.0, 0.0, z0], [0.0, 0.0, z1]
    mn[al], mx[al] = min(a0, a1), max(a0, a1)
    mn[ax], mx[ax] = min(c0, c1), max(c0, c1)
    return tuple(mn), tuple(mx)


def wpt(wall, a, d, z):
    w = WALLS[wall]
    ax = w["axis"]
    p = [0.0, 0.0, z]
    p[1 - ax] = a
    p[ax] = w["outer"] - w["sign"] * d
    return p


def wradii(wall, r_along, r_depth, r_z):
    return (r_along, r_depth, r_z) if WALLS[wall]["axis"] == 1 else (r_depth, r_along, r_z)


def foliage(name, center, radii, n_flowers, col, seed=0):
    r = random.Random(seed)
    f = C.uvsphere(name, center, radii, segs=10, rings=6, col=col, jitter=0.18, seed=seed)
    paint(f, COLORS["leaf"] if seed % 2 else COLORS["leaf2"])
    out = [f]
    for i in range(n_flowers):
        u, v = r.uniform(0, 2 * math.pi), r.uniform(0.25, 1.1)
        p = (center[0] + math.cos(u) * radii[0] * 0.75 * min(1, v), center[1] + math.sin(u) * radii[1] * 0.75 * min(1, v),
             center[2] + radii[2] * (0.55 + 0.35 * r.random()))
        fl = C.uvsphere(f"{name}_fl{i}", p, (0.045, 0.045, 0.035), segs=6, rings=4, col=col)
        paint(fl, COLORS[r.choice(["pink", "white", "yellow", "pink"])])
        out.append(fl)
    return out


def loaf(name, p, size=1.0, kind="round", col=None, rot=0.0):
    if kind == "round":
        ob = C.uvsphere(name, p, (0.13 * size, 0.11 * size, 0.075 * size), segs=10, rings=6, col=col)
    else:
        ob = C.uvsphere(name, p, (0.30 * size, 0.055 * size, 0.05 * size), segs=10, rings=6, col=col)
    if rot:
        c = Vector(p)
        ob.data.transform(Matrix.Translation(c) @ Matrix.Rotation(rot, 4, "Z") @ Matrix.Translation(-c))
    return paint(ob, COLORS[random.Random(hash(name) & 0xFFFF).choice(["bread", "bread2", "crust"])])


def torus(name, center, R, r, axis="X", segs=14, rsegs=6, mat=None, col=None):
    verts, faces = [], []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        for j in range(rsegs):
            b = 2 * math.pi * j / rsegs
            x = (R + r * math.cos(b)) * math.cos(a)
            y = (R + r * math.cos(b)) * math.sin(a)
            z = r * math.sin(b)
            verts.append((x, y, z))
    for i in range(segs):
        for j in range(rsegs):
            a = i * rsegs + j
            b = ((i + 1) % segs) * rsegs + j
            c = ((i + 1) % segs) * rsegs + (j + 1) % rsegs
            d = i * rsegs + (j + 1) % rsegs
            faces.append((a, b, c, d))
    ob = C.mesh_obj(name, verts, faces, [mat] if mat else None, col=col)
    Rm = Matrix.Rotation(math.pi / 2, 4, "Y") if axis == "X" else (Matrix.Rotation(math.pi / 2, 4, "X") if axis == "Y" else Matrix.Identity(4))
    ob.data.transform(Matrix.Translation(center) @ Rm)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def horseshoe(outer, inner):
    """Band polygon between two arch outlines (open at the bottom)."""
    return [outer[1]] + outer[2:] + [outer[0], inner[0]] + list(reversed(inner[2:])) + [inner[1]]


CUT = {k: [] for k in WALLS}
TIM = []          # timber pieces (joined later)

# ------------------------------------------------------------------ walls
C.set_coll(SHELL)
t = time.time()
wall_s = C.prism("wall_south", [(Y0, 0.0), (YI0, 0.0), (YI0, zb(YI0)), (Y0, EAVE)], 0, X0, X1, M["stone"], uv=False)
wall_n = C.prism("wall_north", [(YI1, 0.0), (Y1, 0.0), (Y1, EAVE), (YI1, zb(YI1))], 0, X0, X1, M["stone"], uv=False)
gable = [(YI0, 0.0), (YI1, 0.0), (YI1, zb(YI1)), (0.0, RIDGE_Z), (YI0, zb(YI0))]
wall_e = C.prism("wall_east", gable, 0, XI1, X1, M["stone"], uv=False)
wall_w = C.prism("wall_west", gable, 0, X0, XI0, M["stone"], uv=False)
WOBJ = {"south": wall_s, "north": wall_n, "east": wall_e, "west": wall_w}

# door opening (round head) through the east gable
SPRING = FL + DOOR_H - DOOR_W / 2
cut_door = C.prism("cut_door", C.arch_outline(DOOR_Y, DOOR_W + 2 * FB, DOOR_H + FB, base=FL, n=16), 0, XI1 - 0.3, X1 + 0.3, uv=False)
CUT["east"].append(cut_door)

# ------------------------------------------------------------------ windows


def window(wall, name, ca, w, z0, z1, cols, rows, flower=False, seed=0):
    al = 1 - WALLS[wall]["axis"]
    CUT[wall].append(C.box("cut_" + name, *wb(wall, ca - w / 2, ca + w / 2, -0.3, T + 0.3, z0, z1), uv=False))
    fw, d0, d1 = 0.08, 0.05, 0.19
    a0, a1 = ca - w / 2, ca + w / 2
    TIM.append(C.box(name + "_fl", *wb(wall, a0, a0 + fw, d0, d1, z0, z1), M["timber"], grain=2))
    TIM.append(C.box(name + "_fr", *wb(wall, a1 - fw, a1, d0, d1, z0, z1), M["timber"], grain=2))
    TIM.append(C.box(name + "_fb", *wb(wall, a0 + fw, a1 - fw, d0, d1, z0, z0 + fw), M["timber"], grain=al))
    TIM.append(C.box(name + "_ft", *wb(wall, a0 + fw, a1 - fw, d0, d1, z1 - fw, z1), M["timber"], grain=al))
    for i in range(1, cols):
        a = a0 + fw + (w - 2 * fw) * i / cols
        TIM.append(C.box(f"{name}_mv{i}", *wb(wall, a - 0.022, a + 0.022, d0 + 0.04, d1 - 0.04, z0 + fw, z1 - fw), M["timber"], grain=2))
    for j in range(1, rows):
        z = z0 + fw + (z1 - z0 - 2 * fw) * j / rows
        TIM.append(C.box(f"{name}_mh{j}", *wb(wall, a0 + fw, a1 - fw, d0 + 0.04, d1 - 0.04, z - 0.022, z + 0.022), M["timber"], grain=al))
    C.box(name + "_glass", *wb(wall, a0 + fw, a1 - fw, 0.115, 0.125, z0 + fw, z1 - fw), M["glass"])
    C.box(name + "_sill", *wb(wall, a0 - 0.1, a1 + 0.1, -0.09, 0.06, z0 - 0.07, z0), M["stone_pale"])
    TIM.append(C.box(name + "_lintel", *wb(wall, a0 - 0.16, a1 + 0.16, -0.07, 0.04, z1, z1 + 0.18), M["timber"], grain=al))
    if flower:
        C.set_coll(PROPS)
        TIM.append(C.box(name + "_fbox", *wb(wall, a0 - 0.04, a1 + 0.04, -0.34, -0.06, z0 - 0.33, z0 - 0.1), M["timber"], grain=al))
        foliage(name + "_plants", wpt(wall, ca, -0.2, z0 - 0.08), wradii(wall, w / 2 + 0.05, 0.17, 0.13), int(w * 9), PROPS, seed)
        C.set_coll(SHELL)


# M1: win_e (east gable, 1.75 m north of the middle) is gone: the trellis wing stands in front of that part of the gable
window("south", "win_s_small", -3.2, 0.8, FL + 1.0, FL + 2.0, 2, 3, flower=True, seed=2)
SHOP_A0, SHOP_A1 = -0.8, 2.0
window("south", "win_shop", (SHOP_A0 + SHOP_A1) / 2, SHOP_A1 - SHOP_A0, FL + 0.85, FL + 2.2, 4, 2)
window("north", "win_n", -1.4, 0.9, FL + 1.0, FL + 2.1, 2, 3)

# cut every wall, then outer faces = stone, inner faces = plaster, reveals = stone
OUTV = {"south": Vector((0, -1, 0)), "north": Vector((0, 1, 0)), "east": Vector((1, 0, 0)), "west": Vector((-1, 0, 0))}
for k, ob in WOBJ.items():
    for c in CUT[k]:
        C.boolean(ob, c)
        C.remove(c)
    ob.data.materials.clear()
    ob.data.materials.append(M["stone"])
    ob.data.materials.append(M["plaster"])
    for p in ob.data.polygons:
        p.material_index = 1 if p.normal.dot(OUTV[k]) < -0.5 else 0
    C.box_uv(ob, 2.0)
T_WALLS = time.time() - t

# plinth band (big grey stones at the foot of the walls), door gap left open
C.box("plinth_s", (X0 - 0.06, Y0 - 0.06, 0), (X1 + 0.06, Y0 + 0.02, 0.55), M["plinth"])
C.box("plinth_n", (X0 - 0.06, Y1 - 0.02, 0), (X1 + 0.06, Y1 + 0.06, 0.55), M["plinth"])
C.box("plinth_w", (X0 - 0.06, Y0 - 0.06, 0), (X0 + 0.02, Y1 + 0.06, 0.55), M["plinth"])
C.box("plinth_e1", (X1 - 0.02, Y0 - 0.06, 0), (X1 + 0.06, DOOR_Y - DOOR_W / 2 - FB - 0.3, 0.55), M["plinth"])
C.box("plinth_e2", (X1 - 0.02, DOOR_Y + DOOR_W / 2 + FB + 0.3, 0), (X1 + 0.06, Y1 + 0.06, 0.55), M["plinth"])

# ------------------------------------------------------------------ door: voussoirs, oak frame, threshold, leaf
R_IN, R_OUT = DOOR_W / 2 + FB, DOOR_W / 2 + FB + 0.3
nb = 9
for i in range(nb):
    a0 = math.pi * i / nb + 0.012
    a1 = math.pi * (i + 1) / nb - 0.012
    ro = R_OUT + (0.08 if i == nb // 2 else 0.0)
    q = [(DOOR_Y + R_IN * math.cos(a0), SPRING + R_IN * math.sin(a0)), (DOOR_Y + ro * math.cos(a0), SPRING + ro * math.sin(a0)),
         (DOOR_Y + ro * math.cos(a1), SPRING + ro * math.sin(a1)), (DOOR_Y + R_IN * math.cos(a1), SPRING + R_IN * math.sin(a1))]
    proud = 0.09 if i == nb // 2 else 0.06
    C.prism(f"voussoir_{i}", q, 0, X1 - 0.03, X1 + proud, M["stone_pale"])
zs = [FL, FL + 0.58, FL + 1.16, SPRING]
for side in (-1, 1):
    for j in range(3):
        wdt = 0.3 if j % 2 == 0 else 0.22
        y_in = DOOR_Y + side * R_IN
        y_out = y_in + side * wdt
        C.box(f"jamb_{side}_{j}", (X1 - 0.03, min(y_in, y_out), zs[j] + 0.01), (X1 + 0.06, max(y_in, y_out), zs[j + 1] - 0.01), M["stone_pale"])
outer = C.arch_outline(DOOR_Y, DOOR_W + 2 * FB, DOOR_H + FB, base=FL, n=16)
inner = C.arch_outline(DOOR_Y, DOOR_W, DOOR_H, base=FL, n=16)
TIM.append(C.prism("door_frame", horseshoe(outer, inner), 0, XI1 + 0.04, X1 + 0.03, M["timber"], grain=2))
TIM.append(C.box("door_threshold", (XI1, DOOR_Y - R_IN, FL - 0.02), (X1 + 0.05, DOOR_Y + R_IN, FL + 0.025), M["timber"], grain=1))

# door leaf: built around its hinge (origin = hinge line, bottom), opens inward with +rotation about Z
LW, LH, LT = DOOR_W - 0.02, DOOR_H - 0.01, 0.08
HINGE = Vector((XI1 + 0.16, DOOR_Y - LW / 2, FL + 0.005))
leaf = C.prism("door_leaf", C.arch_outline(LW / 2, LW, LH, base=0.0, n=16), 0, 0.0, LT, M["door"], grain=2)
straps = [C.box("strap_lo", (LT, 0.03, 0.40), (LT + 0.015, 0.98, 0.47), M["iron"]),
          C.box("strap_hi", (LT, 0.03, 1.52), (LT + 0.015, 0.98, 1.59), M["iron"]),
          torus("door_ring", (LT + 0.03, LW - 0.25, 1.12), 0.075, 0.012, "X", mat=M["iron"]),
          C.box("door_ring_plate", (LT, LW - 0.31, 1.15), (LT + 0.012, LW - 0.19, 1.27), M["iron"])]
leaf = C.join([leaf] + straps, "door_leaf")
leaf.location = HINGE
leaf["pivot"] = "hinge"
leaf["hinge_axis"] = [0, 0, 1]
leaf["open_deg"] = 88
leaf["opens"] = "inward"

# ------------------------------------------------------------------ timber frame (outside)
C.set_coll(SHELL)
for (cx, cy) in ((X0, Y0), (X1, Y0), (X0, Y1), (X1, Y1)):
    sx, sy = (1 if cx > 0 else -1), (1 if cy > 0 else -1)
    TIM.append(C.box(f"post_{sx}_{sy}", (cx - 0.16 if sx > 0 else cx - 0.12, cy - 0.16 if sy > 0 else cy - 0.12, 0.5),
                     (cx + 0.12 if sx > 0 else cx + 0.16, cy + 0.12 if sy > 0 else cy + 0.16, zb(Y1 + 0.12) - 0.02), M["timber"], grain=2))
for sy in (-1, 1):
    yo = sy * (Y1 + 0.12)
    TIM.append(C.box(f"eave_beam_{sy}", (X0 - 0.1, min(sy * Y1, yo), zb(Y1 + 0.12) - 0.28), (X1 + 0.1, max(sy * Y1, yo), zb(Y1 + 0.12) - 0.01), M["timber"], grain=0))
for sx in (-1, 1):
    xo, xi = sx * (X1 + 0.12), sx * (X1 - 0.02)
    xa, xb = min(xo, xi), max(xo, xi)
    xm = (xa + xb) / 2
    TIM.append(C.box(f"gable_tie_{sx}", (xa, Y0 + 0.08, EAVE - 0.18), (xb, Y1 - 0.08, EAVE + 0.1), M["timber"], grain=1))
    TIM.append(C.box(f"king_post_{sx}", (xa, -0.13, EAVE + 0.1), (xb, 0.13, zb(0.13) - 0.03), M["timber"], grain=2))
    for sy in (-1, 1):
        if not (sx > 0 and sy > 0):     # M1: the yard gable's north strut would stand on the wing's stone top
            TIM.append(beam(f"strut_{sx}_{sy}", (xm, sy * 1.75, EAVE + 0.06), (xm, sy * 0.1, EAVE + 1.05), 0.2, 0.14, M["timber"], up=(sx, 0, 0)))
        # bargeboard along the verge
        if sx > 0 and OVH_G_FRONT <= 0:  # M1: the yard gable has no verge overhang to carry one
            continue
        ovh = OVH_G if sx < 0 else OVH_G_FRONT
        ye = sy * (Y1 + OVH_S)
        p_e = (sx * (X1 + ovh - 0.03), ye, zb(ye) - 0.12)
        p_r = (sx * (X1 + ovh - 0.03), 0.0, RIDGE_Z - 0.12)
        TIM.append(beam(f"barge_{sx}_{sy}", p_e, p_r, 0.08, 0.3, M["timber"], up=(0, 0, 1)))
# shop-front posts and lintel beam (south side)
for a in (SHOP_A0 - 0.35, SHOP_A1 + 0.35):
    TIM.append(C.box(f"shop_post_{a:.1f}", (a - 0.12, Y0 - 0.13, 0.5), (a + 0.12, Y0 + 0.03, zb(Y1 + 0.12) - 0.28), M["timber"], grain=2))

# ------------------------------------------------------------------ roof: boarded slabs, rafters, purlins, tile courses, ridge
t = time.time()
XR0, XR1 = X0 - OVH_G, X1 + OVH_G_FRONT     # M1: the yard gable's verge is flush
XT0, XT1 = XR0 - 0.05, XR1 + (0.05 if OVH_G_FRONT > 0 else 0.0)   # M1: the tile courses' ends (build A: XR -+ 0.05)
roof_parts = []
for sy in (-1, 1):
    ye = sy * (Y1 + OVH_S)
    n = Vector((0, sy * math.sin(PITCH), math.cos(PITCH)))
    top_r = RIDGE_Z + SLAB / math.cos(PITCH)
    poly = [(0.0, RIDGE_Z), (ye, zb(ye)), (ye + n.y * SLAB, zb(ye) + n.z * SLAB), (0.0, top_r)]
    if sy > 0:
        poly = list(reversed(poly))
    slab = C.prism(f"roof_slab_{sy}", poly, 0, XR0, XR1, M["boards"], uv=False)
    m1_col(f"roof_slab_{sy}", [slab])           # M1
    slab.data.materials.append(M["roof"])
    uvl = slab.data.uv_layers.new(name="UVMap").data
    for p in slab.data.polygons:
        p.material_index = 1 if p.normal.z > 0.5 else 0
        for li in p.loop_indices:
            co = slab.data.vertices[slab.data.loops[li].vertex_index].co
            s = abs(co.y) / math.cos(PITCH)
            if abs(p.normal.x) > 0.5:
                uvl[li].uv = (co.y / 2.0, co.z / 2.0)
            else:
                uvl[li].uv = (s / 2.0, co.x / 2.0)   # boards run parallel to the ridge
    roof_parts.append(slab)
    # rafters every ~0.9 m (inside: exposed; outside: rafter ends under the eaves)
    nr = int((XR1 - XR0 - 0.4) / 0.9) + 1
    for i in range(nr):
        x = XR0 + 0.2 + i * (XR1 - XR0 - 0.4) / (nr - 1)
        off = Vector((0, 0, -0.08 / math.cos(PITCH)))
        p0 = Vector((x, sy * 0.06, RIDGE_Z)) + off
        p1 = Vector((x, ye - sy * 0.03, zb(ye - sy * 0.03))) + off
        TIM.append(beam(f"rafter_{sy}_{i}", p0, p1, 0.12, 0.16, M["timber"], up=tuple(n)))
    # purlin at mid-slope
    yp = sy * 1.7
    zp = zb(yp) - 0.18 / math.cos(PITCH) - 0.11
    TIM.append(C.box(f"purlin_{sy}", (XR0 + 0.1, yp - 0.1, zp - 0.11), (XR1 - 0.1, yp + 0.1, zp + 0.11), M["timber"], grain=0))
    # stepped tile courses: each course is one texture row (0.40 m), lifted at its lower edge
    slope_len = (Y1 + OVH_S) / math.cos(PITCH)
    up = Vector((0, -sy * math.cos(PITCH), math.sin(PITCH)))
    e_top = Vector((0, ye + n.y * SLAB, zb(ye) + n.z * SLAB))
    delta = math.radians(6.5)
    CW, CT, EXP = 0.56, 0.05, 0.40
    k = 0
    s_i = 0.0
    while s_i < slope_len - 0.45:
        u2 = up * math.cos(delta) - n * math.sin(delta)
        n2 = up * math.sin(delta) + n * math.cos(delta)
        p_up = e_top + up * min(s_i + CW, slope_len - 0.02)
        cw = (p_up - e_top).dot(up) - s_i
        ctr = p_up - u2 * (cw / 2) + n2 * (CT / 2)
        hx = (XT1 - XT0) / 2            # M1: from XT0 to XT1 (build A: centred, (XR1 - XR0) / 2 + 0.05)
        xc = (XT0 + XT1) / 2
        corners = []
        for (lx, ly, lz) in [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]:
            corners.append(Vector((xc + lx * hx, 0, 0)) + u2 * (ly * cw / 2) + n2 * (lz * CT / 2) + ctr)
        m1_col(f"roof_tiles_{sy}_{k}", pts=corners)   # M1: each course as drawn
        ob = C.mesh_obj(f"tiles_{sy}_{k}", corners, C.BOX_F, [M["roof"]])
        C.fix_normals(ob)
        uvl = ob.data.uv_layers.new(name="UVMap").data
        for p in ob.data.polygons:
            nn = p.normal
            for li in p.loop_indices:
                co = ob.data.vertices[ob.data.loops[li].vertex_index].co
                along = (co - ctr).dot(u2) + cw / 2
                if nn.dot(n2) > 0.5:
                    uvl[li].uv = (co.x / 2.4, 0.126 + (k + along / EXP) / 6.0)
                elif abs(nn.x) > 0.5:
                    uvl[li].uv = (along / 2.4, (co - ctr).dot(n2) / 2.4)
                else:
                    uvl[li].uv = (co.x / 2.4, 0.126 + k / 6.0 + (co - ctr).dot(n2) / 2.4)
        roof_parts.append(ob)
        s_i += EXP
        k += 1
# ridge beam inside, under the ridge
TIM.append(C.box("ridge_beam", (XR0 + 0.1, -0.12, RIDGE_Z - 0.42), (XR1 - 0.1, 0.12, RIDGE_Z - 0.05), M["timber"], grain=0))
# tie beams across the room
for x in (-1.6, 1.6):
    TIM.append(C.box(f"tie_beam_{x}", (x - 0.12, YI0 - 0.1, EAVE - 0.1), (x + 0.12, YI1 + 0.1, EAVE + 0.16), M["timber"], grain=1))
# broad flat ridge of big pale stones (a child can stand on it)
nblk = 9
for i in range(nblk):
    xa = XR0 + (XR1 - XR0) * i / nblk + 0.015
    xb = XR0 + (XR1 - XR0) * (i + 1) / nblk - 0.015
    h = 0.42 + rnd.uniform(-0.03, 0.04)
    roof_parts.append(C.box(f"ridge_{i}", (xa, -0.5 - rnd.uniform(0, 0.04), RIDGE_Z - 0.05), (xb, 0.5 + rnd.uniform(0, 0.04), RIDGE_Z + h), M["stone_pale"]))
    m1_col(f"ridge_{i}", [roof_parts[-1]])         # M1
T_ROOF = time.time() - t

# chimney: stone stack from the north slope + round brick top
CH_X, CH_Y = XI0 + 0.65, OV_Y + 0.1
C.box("chimney_stack", (CH_X - 0.45, CH_Y - 0.45, 4.0), (CH_X + 0.45, CH_Y + 0.45, 6.25), M["stone"])
if "chimney_top" not in SKIP:
    C.cylinder("chimney_top", (CH_X, CH_Y, 6.6), 0.36, 0.7, 18, M["brick"])
    torus("chimney_rim", (CH_X, CH_Y, 6.97), 0.36, 0.07, "Z", segs=18, rsegs=6, mat=M["brick"])
    C.box_uv(bpy.data.objects["chimney_rim"], 2.0)
    C.cylinder("chimney_flue", (CH_X, CH_Y, 6.93), 0.31, 0.04, 12, M["soot"])

# ------------------------------------------------------------------ interior
C.set_coll(INT)
C.box("floor", (XI0, YI0, 0.0), (XI1, YI1, FL), M["floor"], grain=0)
# oven: stone base with a log alcove, brick dome, arched mouth with fire, ledge, beads, chimney breast
OB_X1 = XI0 + 1.65
if "oven" not in SKIP:
    base = C.box("oven_base", (XI0, OV_Y - 1.1, FL), (OB_X1, OV_Y + 1.1, FL + 0.9), M["stone_pale"])
    alc = C.prism("cut_alcove", C.arch_outline(OV_Y, 1.0, 0.62, base=FL + 0.08, n=10), 0, OB_X1 - 0.5, OB_X1 + 0.2, uv=False)
    C.boolean(base, alc)
    C.remove(alc)
    base.data.materials.clear()
    base.data.materials.append(M["stone_pale"])
    for p in base.data.polygons:
        p.material_index = 0
    C.box_uv(base, 2.0)
    dome = C.uvsphere("oven_dome", (XI0 + 0.78, OV_Y, FL + 0.9), (0.9, 1.08, 1.02), segs=20, rings=12)
    bm = bmesh.new()
    bm.from_mesh(dome.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < FL + 0.88], context="VERTS")
    bm.to_mesh(dome.data)
    bm.free()
    dome.data.materials.append(M["oven"])
    C.cyl_uv(dome, (XI0 + 0.78, OV_Y, FL + 0.9), 2.0)
    o_out = C.arch_outline(OV_Y, 1.05, 0.9, base=FL + 0.9, n=12)
    o_in = C.arch_outline(OV_Y, 0.72, 0.64, base=FL + 0.9, n=12)
    C.prism("oven_mouth_arch", horseshoe(o_out, o_in), 0, XI0 + 1.54, XI0 + 1.80, M["oven"])
    C.prism("oven_fire", o_in, 0, XI0 + 1.645, XI0 + 1.67, M["fire"])
    for i in range(6):
        r_ = 0.075
        C.set_coll(INT)
        lg = C.cylinder(f"log_{i}", (OB_X1 - 0.25, OV_Y - 0.33 + (i % 3) * 0.22 + (0.11 if i >= 3 else 0), FL + 0.16 + (0.15 if i >= 3 else 0)), r_, 0.62, 8, None, axis="X")
        paint(lg, COLORS["basket"])
LEDGE_X0 = float(ARGS[ARGS.index("--ledge-x0") + 1]) if "--ledge-x0" in ARGS else OB_X1 - 0.02
C.box("oven_ledge", (LEDGE_X0, OV_Y - 0.75, FL + 0.84), (LEDGE_X0 + 0.52, OV_Y + 0.75, FL + 0.93), M["stone_pale"])
BX, BY = LEDGE_X0 + 0.32, OV_Y + 0.42
C.cylinder("bead_bowl", (BX, BY, FL + 0.98), 0.17, 0.1, 16, M["brass"], r_top=0.21)
for i in range(8):
    a = 2 * math.pi * i / 8
    C.uvsphere(f"bead_{i}", (BX + 0.1 * math.cos(a), BY + 0.1 * math.sin(a), FL + 1.06), (0.055, 0.055, 0.055), 10, 6, M["beads"])
C.uvsphere("bead_c", (BX, BY, FL + 1.1), (0.06, 0.06, 0.06), 10, 6, M["beads"])
C.box("chimney_breast", (XI0, CH_Y - 0.62, FL + 1.55), (XI0 + 1.25, CH_Y + 0.62, zb(CH_Y - 0.62) + 0.1), M["oven"])
peel = [beam("peel_blade", (XI0 + 0.52, -1.0, FL + 0.01), (XI0 + 0.44, -1.0, FL + 0.46), 0.42, 0.03, M["door"], up=(1, 0, 0.18)),
        beam("peel_handle", (XI0 + 0.45, -1.0, FL + 0.42), (XI0 + 0.05, -1.0, FL + 1.85), 0.05, 0.05, M["timber"])]

# counter (customers on the room side, baker between counter and shop window)
CX0, CX1, CY0, CY1 = -1.6, 1.6, -1.75, -1.0
C.box("counter_body", (CX0, CY0, FL), (CX1, CY1, FL + 0.9), M["timber"], grain=2)
C.box("counter_top", (CX0 - 0.05, CY0 - 0.05, FL + 0.9), (CX1 + 0.05, CY1 + 0.06, FL + 0.97), M["boards"], grain=0)
C.box("counter_kick", (CX0 + 0.03, CY1 - 0.01, FL), (CX1 - 0.03, CY1 + 0.02, FL + 0.12), M["soot"])
for i in range(4):
    a = CX0 + 0.12 + i * (CX1 - CX0 - 0.24) / 4
    C.box(f"counter_panel_{i}", (a + 0.05, CY1, FL + 0.22), (a + (CX1 - CX0 - 0.24) / 4 - 0.05, CY1 + 0.025, FL + 0.8), M["door"], grain=2)
C.set_coll(PROPS)
for i, (x, kind) in enumerate([(-1.2, "round"), (-0.85, "round"), (-0.5, "long"), (0.6, "round"), (0.95, "round")]):
    loaf(f"counter_loaf_{i}", (x, -1.38, FL + 1.04), 1.0, kind, PROPS, rot=0.3 * i)
bk = C.cylinder("counter_basket", (1.3, -1.38, FL + 1.04), 0.2, 0.14, 14, None, r_top=0.24)
paint(bk, COLORS["basket"])
for i in range(3):
    loaf(f"basket_loaf_{i}", (1.25 + 0.06 * i, -1.38 + 0.05 * (i - 1), FL + 1.14), 0.8, "long", PROPS, rot=0.6 * i)
C.cylinder("scale_base", (0.1, -1.38, FL + 0.99), 0.1, 0.05, 12, M["brass"])
C.cylinder("scale_post", (0.1, -1.38, FL + 1.14), 0.015, 0.28, 6, M["brass"])
C.cylinder("scale_pan", (0.1, -1.38, FL + 1.29), 0.16, 0.02, 14, M["brass"])

# back-wall shelves with bread
C.set_coll(INT)
SX0, SX1 = 0.6, 3.6
for z in (FL + 0.85, FL + 1.45, FL + 2.05):
    C.box(f"shelf_{z:.2f}", (SX0, YI1 - 0.42, z - 0.05), (SX1, YI1, z), M["boards"], grain=0)
for x in (SX0 + 0.03, (SX0 + SX1) / 2, SX1 - 0.03):
    C.box(f"shelf_side_{x:.2f}", (x - 0.03, YI1 - 0.42, FL), (x + 0.03, YI1, FL + 2.1), M["timber"], grain=2)
C.set_coll(PROPS)
for zi, z in enumerate((FL + 0.85, FL + 1.45, FL + 2.05)):
    for i in range(7):
        x = SX0 + 0.25 + i * 0.42 + rnd.uniform(-0.05, 0.05)
        loaf(f"shelf_loaf_{zi}_{i}", (x, YI1 - 0.2, z + 0.07), rnd.uniform(0.85, 1.15), "round" if (i + zi) % 3 else "long", PROPS, rot=rnd.uniform(-0.3, 0.3))
# dough table under the north window, flour sacks, barrel
C.set_coll(INT)
TX0, TX1, TY0, TY1 = -2.2, -0.6, 1.65, 2.45
C.box("table_top", (TX0, TY0, FL + 0.82), (TX1, TY1, FL + 0.9), M["boards"], grain=0)
for (x, y) in ((TX0 + 0.08, TY0 + 0.08), (TX1 - 0.08, TY0 + 0.08), (TX0 + 0.08, TY1 - 0.08), (TX1 - 0.08, TY1 - 0.08)):
    C.box(f"table_leg_{x:.1f}_{y:.1f}", (x - 0.05, y - 0.05, FL), (x + 0.05, y + 0.05, FL + 0.82), M["timber"], grain=2)
C.set_coll(PROPS)
dough = C.uvsphere("dough", (-1.5, 2.05, FL + 0.95), (0.22, 0.17, 0.07), 10, 6, col=PROPS)
paint(dough, COLORS["flour"])
for i, (x, y) in enumerate(((0.12, 2.32), (-0.28, 2.4), (-0.06, 1.98))):
    s = C.uvsphere(f"sack_{i}", (x, y, FL + 0.3), (0.22, 0.19, 0.3), 10, 7, col=PROPS, jitter=0.07, seed=i)
    nk = C.cylinder(f"sack_neck_{i}", (x, y, FL + 0.66), 0.07, 0.16, 8, None, r_top=0.11)
    paint(s, COLORS["sack"])
    paint(nk, COLORS["sack"])
brl = C.cylinder("barrel_in", (3.7, 1.7, FL + 0.4), 0.3, 0.8, 16, M["timber"], r_top=0.3)
C.box_uv(brl, 2.0, grain=2)
for z in (FL + 0.12, FL + 0.68):
    C.cylinder(f"barrel_in_hoop_{z:.2f}", (3.7, 1.7, z), 0.31, 0.05, 16, M["iron"])
# pendant lamps over the counter
for x in (-0.8, 0.8):
    ztop = zb(-1.38)
    C.cylinder(f"lamp_cord_{x}", (x, -1.38, (ztop + FL + 2.75) / 2), 0.008, ztop - FL - 2.75, 6, M["iron"])
    C.cylinder(f"lamp_shade_{x}", (x, -1.38, FL + 2.68), 0.2, 0.14, 14, M["brass"], r_top=0.05)
    C.uvsphere(f"lamp_bulb_{x}", (x, -1.38, FL + 2.58), (0.07, 0.07, 0.07), 8, 6, M["lamp"])
# inside the shop window: display shelf with bread (seen from outside)
C.set_coll(INT)
C.box("display_in", (SHOP_A0, YI0, FL + 0.8), (SHOP_A1, YI0 + 0.38, FL + 0.85), M["boards"], grain=0)
C.set_coll(PROPS)
for i in range(6):
    loaf(f"display_in_loaf_{i}", (SHOP_A0 + 0.3 + i * 0.44, YI0 + 0.2, FL + 0.92), 1.0, "round" if i % 2 else "long", PROPS, rot=0.4 * i)

# ------------------------------------------------------------------ outside dressing
C.set_coll(PROPS)
# paving platform at the door (floor level), cobbles
C.box("door_paving", (X1 + 0.0, DOOR_Y - 1.35, 0.0), (X1 + 1.6, DOOR_Y + 1.3, FL), M["paving"])
# display shelf with bread under the shop window + brackets
C.box("display_out", (SHOP_A0 - 0.1, Y0 - 0.45, FL + 0.8), (SHOP_A1 + 0.1, Y0 + 0.02, FL + 0.86), M["boards"], grain=0)
for a in (SHOP_A0 + 0.1, (SHOP_A0 + SHOP_A1) / 2, SHOP_A1 - 0.1):
    TIM.append(beam(f"display_bracket_{a:.1f}", (a, Y0 - 0.01, FL + 0.45), (a, Y0 - 0.38, FL + 0.79), 0.05, 0.06, M["timber"], up=(0, -1, 1)))
for i in range(7):
    x = SHOP_A0 + 0.15 + i * 0.4
    loaf(f"display_out_loaf_{i}", (x, Y0 - 0.22, FL + 0.93), rnd.uniform(0.9, 1.1), "round" if i % 3 else "long", PROPS, rot=rnd.uniform(-0.5, 0.5))
# striped awning: 12 stripes with a gentle sag and a scalloped valance
AW0, AW1 = SHOP_A0 - 0.2, SHOP_A1 + 0.2
ns = 12
prof = []
for j in range(5):
    tt = j / 4
    prof.append((Y0 - 0.04 - 1.1 * tt, FL + 2.75 - 0.55 * tt - 0.05 * math.sin(math.pi * tt)))
for i in range(ns if "awning" not in SKIP else 0):
    xa = AW0 + (AW1 - AW0) * i / ns
    xb = AW0 + (AW1 - AW0) * (i + 1) / ns
    verts, faces = [], []
    for (y, z) in prof:
        verts += [(xa, y, z), (xb, y, z)]
    for j in range(len(prof) - 1):
        faces.append((2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2))
    yv, zv = prof[-1]
    base_i = len(verts)
    nsc = 6
    for q in range(nsc + 1):
        x = xa + (xb - xa) * q / nsc
        verts += [(x, yv, zv), (x, yv, zv - 0.13 - 0.07 * math.sin(math.pi * q / nsc))]
    for q in range(nsc):
        a = base_i + 2 * q
        faces.append((a, a + 2, a + 3, a + 1))
    st = C.mesh_obj(f"awning_{i}", verts, faces, [M["cloth"]])
    paint(st, COLORS["red"] if i % 2 == 0 else COLORS["cream"], mat="cloth")
if "awning" not in SKIP:
    TIM.append(C.box("awning_roller", (AW0 - 0.05, Y0 - 0.12, FL + 2.72), (AW1 + 0.05, Y0, FL + 2.86), M["timber"], grain=0))
    for a in (AW0 + 0.05, AW1 - 0.05):
        beam(f"awning_arm_{a:.1f}", (a, Y0, FL + 2.2), (a, prof[-1][0] + 0.02, prof[-1][1] - 0.02), 0.025, 0.025, M["iron"], up=(0, 1, 1))
# lantern left of the door
LX, LY, LZ = X1, DOOR_Y - R_OUT - 0.32, FL + 2.45
beam("lantern_arm", (LX, LY, LZ), (LX + 0.42, LY, LZ), 0.03, 0.04, M["iron"])
beam("lantern_brace", (LX, LY, LZ - 0.3), (LX + 0.3, LY, LZ - 0.01), 0.025, 0.025, M["iron"], up=(-1, 0, 1))
C.box("lantern_cap", (LX + 0.28, LY - 0.13, LZ - 0.16), (LX + 0.56, LY + 0.13, LZ - 0.1), M["iron"])
C.box("lantern_glass", (LX + 0.32, LY - 0.09, LZ - 0.44), (LX + 0.52, LY + 0.09, LZ - 0.16), M["lamp"])
C.box("lantern_base", (LX + 0.3, LY - 0.11, LZ - 0.48), (LX + 0.54, LY + 0.11, LZ - 0.44), M["iron"])
# empty round sign on an iron bracket at the north-east corner
SXP = X1 + 0.06
if "sign" not in SKIP:
    beam("sign_arm", (SXP, Y1, FL + 2.95), (SXP, Y1 + 1.35, FL + 2.95), 0.04, 0.05, M["iron"], up=(1, 0, 0))
    beam("sign_brace", (SXP, Y1, FL + 2.35), (SXP, Y1 + 0.85, FL + 2.93), 0.03, 0.03, M["iron"], up=(1, 0, 0))
    C.cylinder("sign_board", (SXP, Y1 + 0.85, FL + 2.3), 0.42, 0.05, 24, M["door"], axis="X", uv="box")
    C.cylinder("sign_rim", (SXP, Y1 + 0.85, FL + 2.3), 0.44, 0.03, 24, M["iron"], axis="X", uv="box")
    for y in (Y1 + 0.62, Y1 + 1.08):
        C.cylinder(f"sign_chain_{y:.2f}", (SXP, y, FL + 2.83), 0.01, 0.24, 6, M["iron"])
# barrel planter and pot by the door, barrel with flowers at the far corner
for nm, (x, y), z0 in (("planter_door", (X1 + 0.42, DOOR_Y + 1.05), FL), ("planter_corner", (X0 + 0.55, Y0 - 0.55), 0.0)):
    C.box_uv(C.cylinder(nm, (x, y, z0 + 0.28), 0.28, 0.56, 16, M["timber"], r_top=0.3), 2.0, grain=2)
    for z in (z0 + 0.1, z0 + 0.45):
        C.cylinder(f"{nm}_hoop_{z:.2f}", (x, y, z), 0.3, 0.04, 16, M["iron"])
    foliage(nm + "_plant", (x, y, z0 + 0.66), (0.32, 0.32, 0.26), 10, PROPS, seed=len(nm))
pot = C.cylinder("pot_door", (X1 + 0.38, DOOR_Y - 1.05, FL + 0.17), 0.16, 0.34, 14, None, r_top=0.2)
paint(pot, COLORS["terracotta"])
foliage("pot_plant", (X1 + 0.38, DOOR_Y - 1.05, FL + 0.42), (0.2, 0.2, 0.17), 8, PROPS, seed=5)

# ------------------------------------------------------------------ M1: colliders for the parts a player can walk into
# (made before the batch joins below merge these pieces; each its own convex hull, so each is exact)
OBJ = bpy.data.objects
for nm in ("plinth_s", "plinth_n", "plinth_w", "plinth_e1", "plinth_e2", "door_threshold", "display_in"):
    m1_col(nm, [OBJ[nm]])
for o in [o for o in OBJ if o.name.startswith(("post_", "shop_post_", "jamb_")) or o.name.endswith(("_sill", "_fbox"))]:
    m1_col(o.name, [o])
m1_col("display_out", [OBJ["display_out"]] + [o for o in OBJ if o.name.startswith("display_bracket_")])
for nm in ("planter_door", "planter_corner"):
    m1_col(nm, [o for o in OBJ if o.name == nm or o.name.startswith(nm + "_")])
m1_col("pot_door", [OBJ["pot_door"], OBJ["pot_plant"]] + [o for o in OBJ if o.name.startswith("pot_plant_fl")])
m1_col("sacks", [o for o in OBJ if o.name.startswith(("sack_", "sack_neck_"))])
m1_col("barrel_in", [o for o in OBJ if o.name.startswith("barrel_in")])
m1_col("peel", [OBJ["peel_blade"], OBJ["peel_handle"]])

# ------------------------------------------------------------------ batch: join static pieces per material set
C.set_coll(SHELL)
for p in TIM:
    if p.name in bpy.data.objects:
        C.link(p, SHELL)


def batch(col, keep=("door_leaf",)):
    groups = {}
    for o in list(col.objects):
        if o.type != "MESH" or o.name in keep or o.name.endswith("-col"):
            continue
        key = tuple(m.name if m else "NONE" for m in o.data.materials)
        if "NONE" in key or not key:
            print("WARN material-less object", o.name, key)
        groups.setdefault(key, []).append(o)
    for key, objs in groups.items():
        if len(objs) > 1:
            C.join(objs, f"{col.name}_{'+'.join(key)}"[:60])


t = time.time()
for c in (SHELL, INT, PROPS):
    batch(c)
T_BATCH = time.time() - t

# ------------------------------------------------------------------ collision boxes ('-col')
C.set_coll(COLC)
H = EAVE + 0.2
C.collider("floor", (XI0, YI0, 0.0), (XI1, YI1, FL), COLC)
C.collider("wall_south", (X0, Y0, 0), (X1, YI0, H), COLC)
C.collider("wall_north", (X0, YI1, 0), (X1, Y1, H), COLC)
C.collider("wall_west", (X0, YI0, 0), (XI0, YI1, H), COLC)
C.collider("wall_east_left", (XI1, YI0, 0), (X1, DOOR_Y - R_IN, H), COLC)
C.collider("wall_east_right", (XI1, DOOR_Y + R_IN, 0), (X1, YI1, H), COLC)
C.collider("wall_east_over_door", (XI1, DOOR_Y - R_IN, FL + DOOR_H - 0.25), (X1, DOOR_Y + R_IN, H), COLC)
C.collider("doorframe_left", (XI1 + 0.04, DOOR_Y - R_IN, FL), (X1 + 0.03, DOOR_Y - DOOR_W / 2, FL + DOOR_H - 0.25), COLC)
C.collider("doorframe_right", (XI1 + 0.04, DOOR_Y + DOOR_W / 2, FL), (X1 + 0.03, DOOR_Y + R_IN, FL + DOOR_H - 0.25), COLC)
C.collider("counter", (CX0 - 0.05, CY0 - 0.05, FL), (CX1 + 0.05, CY1 + 0.06, FL + 0.97), COLC)
C.collider("oven", (XI0, OV_Y - 1.1, FL), (OB_X1 + 0.5, OV_Y + 1.1, FL + 1.92), COLC)
C.collider("shelves", (SX0, YI1 - 0.42, FL), (SX1, YI1, FL + 2.1), COLC)
C.collider("table", (TX0, TY0, FL), (TX1, TY1, FL + 0.9), COLC)
C.collider("door_paving", (X1, DOOR_Y - 1.35, 0.0), (X1 + 1.6, DOOR_Y + 1.3, FL), COLC)
# M1: the roof's colliders are its tile courses, slabs and ridge stones as drawn (m1_col above), in place of
# build A's two slope boxes and ridge box; and the yard gable above the walls' boxes (H) gets its own
g = C.prism("gable_east-col", [(YI0, H), (YI1, H), (YI1, zb(YI1)), (0.0, RIDGE_Z), (YI0, zb(YI0))], 0, XI1, X1, None, col=COLC, uv=False)
g.hide_render = True
g.display_type = "WIRE"
g["collision"] = "convex"
C.collider("chimney", (CH_X - 0.45, CH_Y - 0.45, 4.0), (CH_X + 0.45, CH_Y + 0.45, 7.0), COLC)
lc = C.box("door_leaf-col", (0.0, 0.0, 0.0), (LT, LW, LH), None, col=COLC, uv=False)
lc.hide_render = True
lc.display_type = "WIRE"
lc.parent = bpy.data.objects["door_leaf"]
# portal marker for engines (zone switch outside <-> inside at the door)
portal = bpy.data.objects.new("door_portal", None)
C.link(portal, ROOTC)
portal.location = (XI1 + T / 2, DOOR_Y, FL + DOOR_H / 2)
portal["portal"] = {"connects": ["outside", "inside"], "size_m": [DOOR_W, DOOR_H]}

# ------------------------------------------------------------------ scene metadata for the walk-in renders
scn["door_point"] = (X1, DOOR_Y, FL)
scn["door_in"] = (-1.0, 0.0)
scn["oven_focus"] = (OB_X1 + 0.2, OV_Y, FL + 1.1)
scn["interior_bounds"] = (XI0, YI0, FL, XI1, YI1, RIDGE_Z)
scn["warm_light"] = (0.4, 0.0, FL + 2.75)
scn["door_object"] = "door_leaf"
scn["door_open_sign"] = 1.0
scn["door_closed_rz"] = 0.0
scn["build_label"] = LABEL

# ------------------------------------------------------------------ report + save + export
vis = [o for o in ROOTC.all_objects if o.type == "MESH" and not o.name.endswith("-col")]
cols = [o for o in ROOTC.all_objects if o.type == "MESH" and o.name.endswith("-col")]
mats = sorted({m.name for o in vis for m in o.data.materials if m})
imgs = sorted({n.image.name for m in bpy.data.materials if m.node_tree for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image})
REP = {
    "label": LABEL,
    "dimensions_m": {"footprint_outer": [round(X1 - X0, 2), round(Y1 - Y0, 2)], "room_inner": [IL, IW], "wall_thickness": T,
                     "floor_z": FL, "eave_inner_clear": round(EAVE - FL, 2), "ridge_inner_clear": round(RIDGE_Z - FL, 2),
                     "door_clear_w_h": [DOOR_W, DOOR_H], "pitch_deg": 30, "overhangs": [OVH_S, OVH_G],
                     "tie_beam_clear": round(EAVE - 0.1 - FL, 2)},
    "triangles_visual": C.tris(vis), "triangles_collision": C.tris(cols), "objects_visual": len(vis), "colliders": len(cols),
    "materials": mats, "images": imgs, "seconds": {"walls_and_cuts": round(T_WALLS, 2), "roof": round(T_ROOF, 2), "batch": round(T_BATCH, 2)},
}
os.makedirs(C.WORK, exist_ok=True)
blend = os.path.join(C.WORK, f"build_{LABEL}.blend")
if "export" not in SKIP:
    for v in ("plain", "meshopt", "draco"):
        suffix = "" if v == "plain" else "." + v
        REP.setdefault("exports", []).append(C.export_glb(os.path.join(C.EXPORT, f"bakery_{LABEL}{suffix}.glb"), [ROOTC], v))
REP["seconds"]["total_script"] = round(time.time() - T0, 2)
bpy.ops.wm.save_as_mainfile(filepath=blend)
C.dump(REP, os.path.join(C.WORK, f"build_{LABEL}_report.json"))
print("BUILD_DONE", LABEL, REP["triangles_visual"], "tris", len(vis), "objects", len(mats), "materials", REP["seconds"])
