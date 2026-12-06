"""Builds the M1 world assets: haven-ground, the islet and the far islands (.blend and .glb), and world.json.

From aetherwild/, after make_textures.py:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/m1/world/build_world.py -- [--part all|ground|islet|far]

Writes art/3d/m1/world/{haven-ground,islet,far-islands}.{blend,glb}, textures/far/ and world.json. Everything is
made from layout.py's numbers, the texture sets in textures/ and the Tripo islands island-a, island-b and island-c.
The nine nodes that come from the props (place.trellis, place.barrel and seven anchors) are composed by
prop_nodes.py from the props job's .glb files in art/3d/m1/props/, so those must be there before the ground is built.
Nothing is downloaded and no generator is called.

Axes: layout.py and the .glb files use glTF's (+Y up); Blender's are (x, -z, y) of those. A glTF node's +Z is the
Blender object's local -Y, and a glTF yaw (a turn about +Y from +Z toward +X) is a Blender turn about +Z by the
same angle.
"""
import hashlib
import json
import math
import os
import subprocess
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.geometry import delaunay_2d_cdt

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import glbio  # noqa: E402
import layout as L  # noqa: E402
import prop_nodes  # noqa: E402

REPO =os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
OUT = os.path.join(REPO, "art", "3d", "m1", "world")
TEX = os.path.join(OUT, "textures")
TRIPO = os.path.join(REPO, "art", "3d", "source", "tripo", "props")
FFMPEG = "/opt/homebrew/bin/ffmpeg"
TRIPO_SOURCES = {
    "island-a": "island-a/low/tripo-out/island-a-low-decimate-88982918/model.glb",
    "island-b": "island-b/low/tripo-out/island-b-low-decimate-570fd9b2/model.glb",
    "island-c": "island-c/low/tripo-out/island-c-low-decimate-c6f44ac2/model.glb",
}
FAR_TRIANGLES = 3500

TILE = {"m1-ground": 2.5, "m1-path": 1.6, "m1-deck": 1.6, "m1-stone-wall": 2.0, "m1-rock": 6.0, "m1-rock-b": 6.0}
SETS = {
    "m1-ground": ("coast_sand_rocks_02", "jpg"),
    "m1-path": ("cobblestone_floor_04", "jpg"),
    "m1-deck": ("weathered_brown_planks", "jpg"),
    "m1-stone-wall": ("rustic_stone_wall_02", "jpg"),
    "m1-rock": ("rock", "png"),
    "m1-rock-b": ("rock", "png"),        # the same maps, a cooler and darker stratum (baseColorFactor)
}
TINT = {"m1-rock-b": (0.76, 0.77, 0.80)}
COLLISION_BOTTOM_Y = -4.5

# The rocky undersides (cliff_underside). Strata: (height m, stride, bulge m, step m) from the top down; lower rings:
# (depth m, stride); profile: (depth m, fraction of the distance from the axis); spurs: (top depth m, length m,
# top radius m, where round the rim 0-1).
HAVEN_UNDERSIDE = dict(
    bands=[(2.6, 1, 0.35, 0.0), (3.0, 1, 0.45, 0.7), (3.4, 1, 0.5, 0.8), (3.8, 2, 0.55, 0.9), (4.4, 2, 0.6, 1.0), (5.2, 2, 0.7, 1.1)],
    lower=[(27.0, 4), (31.5, 4), (36.5, 4), (42.0, 4), (48.0, 8), (55.0, 8), (62.0, 8), (69.0, 16), (76.0, 16), (83.0, 16), (89.0, 32)],
    profile=[(0, 1.0), (6, 0.995), (14, 0.975), (23, 0.93), (30, 0.86), (38, 0.75), (47, 0.60), (57, 0.43), (67, 0.29),
             (77, 0.17), (86, 0.08), (94, 0.0)],
    tip_depth=94.0, seed=400, soil=(0.45, 0.45), lip_in=(0.05, 0.10), tuck=(0.35, 0.45), rib=(0.25, 1.0, 2.5), lobe=0.2,
    drift=(6.0, -4.0), rock_tile=TILE["m1-rock"], soil_tile=TILE["m1-ground"], y_ref=0.0, follow=(8.0, 40.0),
    spurs=[(32.0, 30.0, 7.0, 0.06), (36.0, 36.0, 8.0, 0.27), (50.0, 22.0, 5.0, 0.45), (34.0, 28.0, 6.5, 0.63), (52.0, 20.0, 4.5, 0.83)],
)
ISLET_UNDERSIDE = dict(
    bands=[(0.9, 1, 0.07, 0.0), (1.1, 1, 0.09, 0.16), (1.3, 1, 0.1, 0.18), (1.5, 2, 0.11, 0.2)],
    lower=[(6.2, 2), (7.2, 2), (8.2, 4), (9.2, 4)],
    profile=[(0, 1.0), (1.5, 0.985), (3.0, 0.94), (4.5, 0.86), (5.4, 0.79), (6.2, 0.69), (7.2, 0.54), (8.2, 0.38), (9.2, 0.21), (10.4, 0.0)],
    tip_depth=10.4, seed=700, soil=(0.25, 0.2), lip_in=(0.03, 0.05), tuck=(0.12, 0.15), rib=(0.04, 0.12, 0.2), lobe=0.12,
    drift=(0.6, -0.4), rock_tile=TILE["m1-rock"], soil_tile=TILE["m1-ground"], y_ref=0.0, follow=(2.0, 6.0),
    spurs=[(4.6, 3.6, 1.1, 0.15), (5.2, 3.0, 0.9, 0.62)],
)

INFO = {}   # what each part reports into world.json

KNOWN_FLAWS = [
    "COLOR_0 holds the grass amounts as data (grey, the amount in all three channels). glTF says COLOR_0 multiplies the base colour, and "
    "three.js's GLTFLoader turns vertexColors on for any mesh that has it, so unless the build turns that off on haven-ground.surface and "
    "islet.top, the paths, the plaza and the bare ground there render black and the lawn at half brightness.",
    "far.1 to far.3 are the Tripo islands decimated to 3500 triangles: far.1 (island-c) shows jagged shards close up through a long lens, "
    "island-a's waterfall is a stub, their materials stay double-sided and their textures are cut to 1024 (base colour) and 512 (the rest). far.4 has plain colours.",
    "Texture repetition: the ground (2.5 m tile), the cobbles (1.6 m) and the rock (6 m) repeat visibly over big areas, most in the underside seen from "
    "far off; there is no second, larger-scale layer to break it up (the darker strata material and per-band offsets help only on the rock).",
    "The rock maps are made by script (textures/rock/, 1024 px over 6 m, about 170 px per metre): layered rock at mid range, soft and a little "
    "regular close up. No photographed rock set was on disk.",
    "The underside's strata run as even bands all round the island, and its lower half (below about 45 m) is smoother and plainer than the top.",
    "haven-ground.collision's skirt drops straight down 4.5 m at the rim while the visible rock tucks in 0.35 to 0.8 m under the soil lip, so "
    "something sliding off the edge can touch an invisible wall just outside the rock for its first few metres.",
    "The wall ends' rock buttresses are scenery only (no collision).",
    "wall.collision stands 9.5 m high over the drawn wall's 2.7 m (6.8 m of it unseen), so nothing can jump or mantle over it from the "
    "bakery's walkable main roof and chimney, or from the dock's crane if a build lets the player climb it; a jump or a camera high "
    "over the coping meets it.",
    "Edge points leave out 6.95 m of the 118.9 m of open rim, where the harness's straight fall walk would run into a solid: 1.5 m by the "
    "left wall's end, 4.25 m at the dock's land end (z 10.6 to 14.85) and 1.2 m by the front wall's end.",
    "The islet has no collision (it is out of reach by design).",
    "Where no grass is drawn, the ground texture reads dark and even; the renders show no grass blades (the builds draw them from COLOR_0; see renders/grass-map.png).",
    "The .glb files carry JPEG and PNG textures (haven-ground about 16 MB, islet 8.5 MB, far-islands 5.8 MB); the KTX2 and meshopt copies are the kit's "
    "step. islet.glb holds its own copies of the ground and rock maps.",
    "The ground's own review renders (renders/) use grey stand-ins for the bakery, the dock and the barrel (the assembled piece, with the real "
    "props, is rendered by assemble.py into art/3d/m1/renders/), a stand-in cloud sea and no haze or clouds, so the far islands look sharper "
    "than a build with distance fog will show them.",
]


def log(*a):
    print("[m1-world]", *a, flush=True)


# ------------------------------------------------------------------------------------------------------------
# Small helpers
# ------------------------------------------------------------------------------------------------------------

def to_b(P):
    P = np.asarray(P, np.float64).reshape(-1, 3)
    return np.stack([P[:, 0], -P[:, 2], P[:, 1]], axis=1)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def link(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def yaw_quat(yaw_deg):
    return Quaternion((0.0, 0.0, 1.0), math.radians(yaw_deg))


def new_empty(name, parent=None, p=(0.0, 0.0, 0.0), yaw=None, z_axis=None, size=0.5, what=None, quat_xyzw=None):
    """quat_xyzw: a glTF rotation (x, y, z, w); in Blender's axes, (x, -z, y) of glTF, it is (w, x, -z, y)."""
    o = bpy.data.objects.new(name, None)
    o.empty_display_type = "ARROWS"
    o.empty_display_size = size
    link(o, parent)
    o.location = Vector(to_b([p])[0])
    o.rotation_mode = "QUATERNION"
    if quat_xyzw is not None:
        x, y, z, w = quat_xyzw
        o.rotation_quaternion = Quaternion((w, x, -z, y))
    elif z_axis is not None:
        zb = to_b([z_axis])[0]
        o.rotation_quaternion = Vector(zb).to_track_quat("-Y", "Z")
    elif yaw is not None:
        o.rotation_quaternion = yaw_quat(yaw)
    if what:
        o["what"] = what
    return o


def new_mesh(name, V, F, parent=None, mats=(), mat_index=None, uv=None, grass=None, smooth=True, obj_name=None):
    """V: glTF positions (N x 3); F: triangles (M x 3), front = counter-clockwise; uv: per corner (M x 3 x 2);
    grass: per-vertex amounts for COLOR_0 (only on the grass-bearing ground meshes)."""
    V = np.asarray(V, np.float64)
    F = np.asarray(F, np.int64)
    me = bpy.data.meshes.new(name)
    me.from_pydata(to_b(V).tolist(), [], F.tolist())
    if uv is not None:
        layer = me.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", np.asarray(uv, np.float32).reshape(-1))
    for m in mats:
        me.materials.append(m)
    if mat_index is not None:
        me.polygons.foreach_set("material_index", np.asarray(mat_index, np.int32))
    if grass is not None:
        attr = me.color_attributes.new(name="grass", type="FLOAT_COLOR", domain="POINT")
        c = np.ones((len(V), 4), np.float32)
        g = np.asarray(grass, np.float32)
        c[:, 0], c[:, 1], c[:, 2] = g, g, g
        attr.data.foreach_set("color", c.reshape(-1))
        me.color_attributes.active_color = attr
    if smooth:
        me.shade_smooth()
    else:
        me.shade_flat()
    me.update()
    obj = bpy.data.objects.new(obj_name or name, me)
    return link(obj, parent)


def tri_cross_xz(P2, F):
    a, b, c = P2[F[:, 0]], P2[F[:, 1]], P2[F[:, 2]]
    return (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])


def orient(P2, F, up=True):
    """Face +Y (clockwise in x, z) when up, else -Y; drops degenerate triangles."""
    cr = tri_cross_xz(P2, F)
    F = F[np.abs(cr) > 1e-12].copy()
    cr = cr[np.abs(cr) > 1e-12]
    flip = cr > 0 if up else cr < 0
    F[flip] = F[flip][:, [0, 2, 1]]
    return F


def compact(F, *arrays):
    used, inv = np.unique(F.ravel(), return_inverse=True)
    return used, inv.reshape(F.shape)


def boundary_loops(F):
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    have = set(map(tuple, e.tolist()))
    nxt = {}
    for a, b in e.tolist():
        if (b, a) not in have:
            if a in nxt:
                raise RuntimeError(f"boundary pinches at vertex {a}")
            nxt[a] = b
    loops, seen = [], set()
    for a in list(nxt):
        if a in seen:
            continue
        loop, c = [a], nxt[a]
        seen.add(a)
        while c != a:
            loop.append(c)
            seen.add(c)
            c = nxt[c]
        loops.append(loop)
    return loops


def signed_area(P2):
    x, z = P2[:, 0], P2[:, 1]
    return 0.5 * float(np.sum(x * np.roll(z, -1) - np.roll(x, -1) * z))


def sample_polyline(pts, step, closed=False):
    p = np.asarray(pts, np.float64)
    if closed:
        p = np.vstack([p, p[:1]])
    out = []
    for a, b in zip(p[:-1], p[1:]):
        n = max(1, int(math.ceil(np.linalg.norm(b - a) / step)))
        for i in range(n):
            out.append(a + (b - a) * (i / n))
    if not closed:
        out.append(p[-1])
    q = np.array(out)
    keep = np.ones(len(q), bool)
    keep[1:] = np.linalg.norm(np.diff(q, axis=0), axis=1) > 1e-9
    q = q[keep]
    if closed and len(q) > 1 and np.linalg.norm(q[0] - q[-1]) < 1e-9:
        q = q[:-1]
    return q


def rect_loop(x0, x1, z0, z1, step):
    return sample_polyline([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], step, closed=True)


def round_rect_loop(x0, x1, z0, z1, r, step):
    pts = []
    for (cx, cz), a0, a1 in (((x1 - r, z0 + r), -90, 0), ((x1 - r, z1 - r), 0, 90), ((x0 + r, z1 - r), 90, 180), ((x0 + r, z0 + r), 180, 270)):
        n = max(2, int(math.ceil(math.radians(a1 - a0) * r / step)))
        for i in range(n + 1):
            a = math.radians(a0 + (a1 - a0) * i / n)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return sample_polyline(pts, step, closed=True)


def path_outline(line, w, step=0.3):
    p = np.asarray(line, np.float64)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    n = np.stack([-t[:, 1], t[:, 0]], axis=1)

    def cap(c, a0, a1):
        k = max(4, int(math.ceil(abs(a1 - a0) * w / step)))
        a = np.linspace(a0, a1, k + 1)[1:-1]
        return c + w * np.stack([np.cos(a), np.sin(a)], axis=1)

    ae = math.atan2(n[-1, 1], n[-1, 0])
    a0 = math.atan2(n[0, 1], n[0, 0])
    poly = np.vstack([p + n * w, cap(p[-1], ae, ae - math.pi), (p - n * w)[::-1], cap(p[0], a0 + math.pi, a0)])
    return sample_polyline(poly, step, closed=True)


def constraint_set(cons):
    """Unique points and edges from (points, closed) pieces."""
    key, pts, edges = {}, [], []

    def idx(x, z):
        k = (round(float(x), 6), round(float(z), 6))
        if k not in key:
            key[k] = len(pts)
            pts.append(k)
        return key[k]

    for P, closed in cons:
        ids = [idx(x, z) for x, z in P]
        pairs = list(zip(ids[:-1], ids[1:])) + ([(ids[-1], ids[0])] if closed else [])
        edges += [(a, b) for a, b in pairs if a != b]
    return np.array(pts), edges


def cdt(points, edges):
    """Constrained Delaunay triangulation of the convex hull. mathutils works in 32-bit floats, so every output
    vertex that is an input point gets its exact input coordinates back; src[i] is that input's index (-1 for
    a vertex the triangulation added where constraint edges cross)."""
    pts = np.asarray(points, np.float64)
    vs = [Vector((float(x), float(z))) for x, z in pts]
    out_v, _e, faces, orig_v, _oe, _of = delaunay_2d_cdt(vs, edges, [], 0, 1e-6, True)
    P = np.array([[v[0], v[1]] for v in out_v], np.float64)
    src = np.full(len(P), -1, np.int64)
    for i, o in enumerate(orig_v):
        if len(o):
            src[i] = o[0]
            P[i] = pts[o[0]]
    F = np.array([f for f in faces if len(f) == 3], np.int64)
    return P, F, src


def surface_y(P2, F, Y, q, tol=1e-7):
    """Heights of a triangulated height field (P2 x/z, F, Y) at the points q (k x 2), by barycentric weights."""
    a, b, c = P2[F[:, 0]], P2[F[:, 1]], P2[F[:, 2]]
    v0, v1 = c - a, b - a
    d00, d01, d11 = (v0 * v0).sum(1), (v0 * v1).sum(1), (v1 * v1).sum(1)
    den = d00 * d11 - d01 * d01
    out = []
    for x, z in np.asarray(q, np.float64):
        v2 = np.array([x, z]) - a
        d20, d21 = (v2 * v0).sum(1), (v2 * v1).sum(1)
        u = (d11 * d20 - d01 * d21) / den
        v = (d00 * d21 - d01 * d20) / den
        ok = np.nonzero((u >= -tol) & (v >= -tol) & (u + v <= 1 + tol))[0]
        if not len(ok):
            raise RuntimeError(f"no ground triangle under ({x}, {z})")
        i = ok[0]
        out.append(Y[F[i, 0]] * (1 - u[i] - v[i]) + Y[F[i, 1]] * v[i] + Y[F[i, 2]] * u[i])
    return np.array(out)


def box_uv(V, F, tile):
    """Per-corner UVs projected along each triangle's main axis (x faces: z, y; z faces: x, y; y faces: x, -z)."""
    c = V[F]
    n = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    ax = np.argmax(np.abs(n), axis=1)[:, None]
    u = np.where(ax == 0, c[..., 2], c[..., 0])
    v = np.where(ax == 1, -c[..., 2], c[..., 1])
    return np.stack([u / tile, v / tile], axis=-1)


def check_closed(F):
    """True when every edge is in exactly two triangles, once each way."""
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    d = {}
    for a, b in e.tolist():
        d[(a, b)] = d.get((a, b), 0) + 1
    ok = all(c == 1 for c in d.values()) and all((b, a) in d for (a, b) in d)
    return ok


def signed_volume(V, F):
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    return float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6.0)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ------------------------------------------------------------------------------------------------------------
# Materials
# ------------------------------------------------------------------------------------------------------------

def gltf_output_group():
    ng = bpy.data.node_groups.get("glTF Material Output")
    if ng is None:
        ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
        ng.interface.new_socket(name="Thickness", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def load_image(path, colorspace):
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def pbr_material(name):
    folder, ext = SETS[name]
    stem = "m1_rock" if folder == "rock" else folder
    base = os.path.join(TEX, folder, f"{stem}_%s_1k.{ext}")
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True       # exported as single-sided (every surface is seen from its front)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    td = nt.nodes.new("ShaderNodeTexImage")
    td.image = load_image(base % "diff", "sRGB")
    if name in TINT:      # texture x factor: the exporter writes it as baseColorFactor
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs[7].default_value = (*TINT[name], 1.0)
        nt.links.new(td.outputs["Color"], mix.inputs[6])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    else:
        nt.links.new(td.outputs["Color"], bsdf.inputs["Base Color"])
    ta = nt.nodes.new("ShaderNodeTexImage")
    ta.image = load_image(base % "arm", "Non-Color")
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(ta.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    g = nt.nodes.new("ShaderNodeGroup")
    g.node_tree = gltf_output_group()
    nt.links.new(sep.outputs["Red"], g.inputs["Occlusion"])
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = load_image(base % "nor_gl", "Non-Color")
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def flat_material(name, rgb, rough):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True       # exported as single-sided (every surface is seen from its front)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def planar_uv(P, F, tile):
    """Per-corner UVs from x and z (u along +x, v along -z, so the texture's up is the kit's -Z)."""
    c = P[F]
    return np.stack([c[..., 0] / tile, -c[..., 2] / tile], axis=-1)


# ------------------------------------------------------------------------------------------------------------
# Floating-island undersides (rings tapering down to a tip)
# ------------------------------------------------------------------------------------------------------------

def cliff_underside(ring0, bands, lower, profile, tip_depth, seed, soil=(0.45, 0.45), lip_in=(0.05, 0.10),
                    tuck=(0.35, 0.45), rib=(0.25, 1.0, 2.5), lobe=0.12, drift=(0.0, 0.0), tip_offset=(0.0, 0.0),
                    rock_tile=6.0, soil_tile=2.5, y_ref=0.0, follow=(8.0, 40.0), spurs=()):
    """A floating island's rocky underside, hung from its rim (ring0: (N, 3), counter-clockwise in x, z).

    Under a soil lip the rock tucks in (an overhang under the grass), then runs down in strata (`bands`, from the
    top: height m, stride, bulge m, step m): each a near-vertical face that swells out a little and tucks in at
    its foot, with a shelf stepping in under it. Vertical ribs and gullies run down the faces, and big lobes grow
    with depth. Below the bands, `lower` rings ((depth m below y_ref, stride)) taper to the tip along `profile`
    ((depth, fraction of the distance from the axis) knots). Depths near the top follow the rim's own height and
    level out between `follow` depths. `spurs` hang extra rock points from the lower part ((depth of the top,
    length, top radius, side 0-1 along the rim)). Strides never decrease downward.
    Returns V, F, per-corner UVs and per-triangle material (0 soil, 1 rock, 2 the darker rock)."""
    N = len(ring0)
    xz = ring0[:, [0, 2]]
    top_y = ring0[:, 1]
    seg = np.linalg.norm(np.roll(xz, -1, axis=0) - xz, axis=1)
    s = np.concatenate([[0.0], np.cumsum(seg)[:-1]])
    per = float(seg.sum())
    s01 = s / per
    d_prev = xz - np.roll(xz, 1, axis=0)
    d_next = np.roll(xz, -1, axis=0) - xz
    tng = d_prev / np.maximum(np.linalg.norm(d_prev, axis=1), 1e-9)[:, None] + d_next / np.maximum(np.linalg.norm(d_next, axis=1), 1e-9)[:, None]
    tng /= np.maximum(np.linalg.norm(tng, axis=1), 1e-9)[:, None]
    nout = np.stack([tng[:, 1], -tng[:, 0]], axis=1)          # outward for a counter-clockwise ring
    area = signed_area(xz)
    cx = float(np.sum((xz[:, 0] + np.roll(xz[:, 0], -1)) * (xz[:, 0] * np.roll(xz[:, 1], -1) - np.roll(xz[:, 0], -1) * xz[:, 1])) / (6 * area))
    cz = float(np.sum((xz[:, 1] + np.roll(xz[:, 1], -1)) * (xz[:, 0] * np.roll(xz[:, 1], -1) - np.roll(xz[:, 0], -1) * xz[:, 1])) / (6 * area))
    R_med = float(np.median(np.hypot(xz[:, 0] - cx, xz[:, 1] - cz)))
    kD = np.array([k[0] for k in profile], np.float64)
    kF = np.array([k[1] for k in profile], np.float64)

    def frac(D):
        return np.interp(D, kD, kF)

    # noise along the rim is sampled on a circle as long as the rim, so it closes without a seam
    Rc = per / (2.0 * math.pi)
    ex, ez = Rc * np.cos(2.0 * math.pi * s01), Rc * np.sin(2.0 * math.pi * s01)

    def n1(scale, sd, off=0.0):
        return np.clip(L.noise3(ex, np.full(N, off), ez, scale, sd), -1.0, 1.0)

    def n2(idx, depth_coord, scale, sd):
        return np.clip(L.noise3(ex[idx], depth_coord, ez[idx], scale, sd), -1.0, 1.0)

    def u01(scale, sd):
        return 0.5 + 0.5 * n1(scale, sd)

    lobes = n1(max(per / 7.0, 2.0), seed + 5)
    joints = [n1(max(R_med / 12.0, 0.4), seed + 80 + k, off=17.0 * k) for k in range(len(bands) + len(lower) + 2)]

    def ring_at(D, extra, idx, band_k):
        """Positions of the columns idx at depth D (per column), pushed in by `extra` metres along -nout."""
        D = np.asarray(D, np.float64)
        f = frac(D)
        k = np.clip(D / tip_depth, 0.0, 1.0)
        c = np.stack([cx + drift[0] * k, cz + drift[1] * k], axis=-1)
        g = f * (1.0 + lobe * L.smoothstep(10.0 * R_med / 38.0, 50.0 * R_med / 38.0, D) * lobes[idx])
        base = c + g[:, None] * (xz[idx] - c)
        A = rib[0] + rib[1] * L.smoothstep(0.05 * tip_depth, 0.27 * tip_depth, D) + rib[2] * L.smoothstep(0.27 * tip_depth, 0.75 * tip_depth, D)
        A = np.minimum(A, 0.18 * f * R_med)
        r = A * (0.55 * n2(idx, D * 0.25, max(R_med / 8.0, 0.5), seed + 60)       # ribs and gullies, 4x longer than wide
                 + 0.25 * n2(idx, D * 0.25, max(R_med / 20.0, 0.25), seed + 61)
                 + 0.30 * joints[band_k][idx])
        push = extra + r
        # nothing stands out past the rim near the top: at least 12 cm in from the rim's line
        inset = np.einsum("ij,ij->i", xz[idx] - base, nout[idx])
        push = np.maximum(push, 0.12 * (1.0 - L.smoothstep(0.1 * tip_depth, 0.3 * tip_depth, D)) - inset)
        p = np.zeros((len(idx), 3))
        p[:, [0, 2]] = base - nout[idx] * push[:, None]
        w = 1.0 - L.smoothstep(follow[0], follow[1], D)
        p[:, 1] = -D + top_y[idx] * w + y_ref * (1.0 - w)
        return p

    all_idx = np.arange(N)
    rings = [dict(idx=all_idx, pos=ring0.copy(), band=-1, mat=0)]
    # the soil lip: straight down, a little in
    lip = ring0.copy()
    lip[:, [0, 2]] -= nout * (lip_in[0] + lip_in[1] * u01(2.7, seed + 1))[:, None]
    lip_drop = soil[0] + soil[1] * u01(4.1, seed + 2)
    lip[:, 1] = top_y - lip_drop
    rings.append(dict(idx=all_idx, pos=lip, band=0, mat=0))
    # strata
    D_cur = lip_drop + 0.12                     # per column, below the rim's own height
    cum = tuck[0] + tuck[1] * u01(3.3, seed + 3)
    band_mats = [1 if L.hash01(seed + 90, k) < 0.6 else 2 for k in range(len(bands) + len(lower) + 2)]
    for k, (H, stride, bulge, step) in enumerate(bands):
        idx = np.arange(0, N, stride)
        if k > 0:
            cum = cum + step * (0.35 + 1.0 * u01(max(R_med / 6.0, 0.6), seed + 40 + k))
        b = bulge * (0.3 + 0.9 * u01(max(R_med / 7.0, 0.6), seed + 50 + k))
        Dt = D_cur                                # the shelf under the band above is 0.1 to 0.22 m tall
        Dn = D_cur + H + n1(max(R_med / 3.0, 1.0), seed + 21 + k) * min(0.5, 0.18 * H)   # wavy bedding
        bk = k + 1
        mat = band_mats[k]
        for t, bulge_t in ((0.0, 0.0), (0.4, -1.0), (None, 0.2)):
            Dd = Dt + (Dn - Dt) * t if t is not None else Dn - 0.22 * min(1.0, H / 2.0)
            Dd = np.maximum(Dd, D_cur + 0.02)
            rings.append(dict(idx=idx, pos=ring_at(Dd[idx], cum[idx] + bulge_t * b[idx], idx, bk), band=bk, mat=mat))
        D_cur = Dn
    D_last = float(np.median(D_cur))
    f_last = float(frac(D_last))
    nb = len(bands)
    for j, (D, stride) in enumerate(lower):
        idx = np.arange(0, N, stride)
        scale = float(frac(D)) / max(f_last, 1e-6)
        notch = (0.6 * R_med / 38.0) * (j % 2) * (0.5 + u01(max(R_med / 5.0, 0.5), seed + 70 + j)) * float(frac(D))
        bk = nb + 1 + j // 2
        Dd = np.full(len(idx), float(D))
        rings.append(dict(idx=idx, pos=ring_at(Dd, (cum[idx] * scale + notch[idx]), idx, bk), band=bk, mat=band_mats[nb + j // 2]))
    tip = np.array([cx + drift[0] + tip_offset[0], y_ref - tip_depth, cz + drift[1] + tip_offset[1]])

    # vertices, and each ring's distance down the face (for the texture's v)
    starts = np.cumsum([0] + [len(r["idx"]) for r in rings])
    V = np.vstack([r["pos"] for r in rings] + [tip[None, :]])
    tip_id = int(starts[-1])
    vd = [np.zeros(N)]
    for k in range(1, len(rings)):
        prev, cur = rings[k - 1], rings[k]
        where = np.searchsorted(prev["idx"], cur["idx"])
        if not np.array_equal(prev["idx"][where], cur["idx"]):
            raise RuntimeError("cliff_underside: a ring's columns must be a subset of the ring above it")
        vd.append(vd[k - 1][where] + np.linalg.norm(cur["pos"] - prev["pos"][where], axis=1))
    # each band's texture mapping: its own repeat count round the ring and its own offsets
    band_map = {}
    for r in rings:
        bk = r["band"]
        if bk in band_map:
            continue
        p = r["pos"][:, [0, 2]]
        per_b = float(np.linalg.norm(np.roll(p, -1, axis=0) - p, axis=1).sum())
        tile = soil_tile if r["mat"] == 0 else rock_tile
        band_map[bk] = (max(1, round(per_b / tile)), float(L.hash01(seed + 95, bk + 5)), float(L.hash01(seed + 96, bk + 5)) * tile, tile)

    tri, uvs, mats = [], [], []

    def corner_uv(kk, ii, bk):
        ring = rings[kk]
        n = len(ring["idx"])
        col = ring["idx"][ii % n]
        su = s01[col] + (1.0 if ii >= n else 0.0)
        reps, ou, ov, tile = band_map[bk]
        return (su * reps + ou, -(vd[kk][ii % n] + ov) / tile)

    for k in range(len(rings) - 1):
        A_, B_ = rings[k], rings[k + 1]
        ia, ib = A_["idx"], B_["idx"]
        sa = np.append(s01[ia], 1.0 + s01[ia[0]])
        sb = np.append(s01[ib], 1.0 + s01[ib[0]])
        na, nb_ = len(ia), len(ib)
        bk, mat = B_["band"], B_["mat"]
        i = j = 0
        while i < na or j < nb_:
            adv_a = j >= nb_ or (i < na and sa[i + 1] <= sb[j + 1])
            a0 = starts[k] + (i % na)
            b0 = starts[k + 1] + (j % nb_)
            if adv_a:
                a1 = starts[k] + ((i + 1) % na)
                tri.append((a0, a1, b0))
                uvs.append([corner_uv(k, i, bk), corner_uv(k, i + 1, bk), corner_uv(k + 1, j, bk)])
                i += 1
            else:
                b1 = starts[k + 1] + ((j + 1) % nb_)
                tri.append((a0, b1, b0))
                uvs.append([corner_uv(k, i, bk), corner_uv(k + 1, j + 1, bk), corner_uv(k + 1, j, bk)])
                j += 1
            mats.append(mat)
    last = len(rings) - 1
    il = rings[last]["idx"]
    bk, mat = rings[last]["band"], rings[last]["mat"]
    reps, ou, ov, tile = band_map[bk]
    for i in range(len(il)):
        a0 = starts[last] + i
        a1 = starts[last] + (i + 1) % len(il)
        tri.append((a0, a1, tip_id))
        u0, v0 = corner_uv(last, i, bk)
        u1_, v1 = corner_uv(last, i + 1, bk)
        vt = -(vd[last].max() + np.linalg.norm(tip - rings[last]["pos"][i]) + ov) / tile
        uvs.append([(u0, v0), (u1_, v1), ((u0 + u1_) / 2, vt)])
        mats.append(mat)
    V = list(V)
    F = list(tri)
    UV = list(uvs)
    M = list(mats)
    # hanging spurs: each a tapering rock point whose top is buried in the mass above it
    for n_sp, (Dtop, length, rtop, side) in enumerate(spurs):
        col = int(round(side * N)) % N
        f = float(frac(Dtop))
        k = min(1.0, Dtop / tip_depth)
        c = np.array([cx + drift[0] * k, cz + drift[1] * k])
        p = c + f * (xz[col] - c)
        out = (p - c) / max(np.linalg.norm(p - c), 1e-9)
        top = c + 0.6 * (p - c)
        rt = min(rtop, 0.27 * float(np.linalg.norm(p - c)))
        sides = 9
        ang = np.arange(sides) * (2 * math.pi / sides) + L.hash01(seed + 200, n_sp) * 2 * math.pi
        levels_t = [0.0, 0.22, 0.45, 0.66, 0.84]
        base_i = len(V)
        rings_sp = []
        for lt, t in enumerate(levels_t):
            ctr = top + out * (0.14 * length * t) + np.array([0.04, -0.03]) * length * t
            rad = rt * (1.0 - t ** 1.25) ** 0.85
            jr = 1.0 + 0.22 * L.noise1(np.arange(sides) * 1.0 + 11.0 * lt, 2.0, seed + 210 + n_sp)
            y = y_ref - Dtop + 1.5 - (length + 1.5) * t
            pts = np.column_stack([ctr[0] + rad * jr * np.cos(ang), np.full(sides, y), ctr[1] + rad * jr * np.sin(ang)])
            rings_sp.append(pts)
            V.extend(list(pts))
        tip_sp = top + out * (0.14 * length) + np.array([0.04, -0.03]) * length
        V.append(np.array([tip_sp[0], y_ref - Dtop - length, tip_sp[1]]))
        tip_i = len(V) - 1
        circ = 2 * math.pi * rt
        reps = max(1, round(circ / rock_tile))
        ou = float(L.hash01(seed + 220, n_sp))
        mat = 1 if L.hash01(seed + 230, n_sp) < 0.6 else 2
        vdist = [0.0]
        for lt in range(1, len(levels_t)):
            vdist.append(vdist[-1] + float(np.mean(np.linalg.norm(rings_sp[lt] - rings_sp[lt - 1], axis=1))))
        for lt in range(len(levels_t) - 1):
            for i in range(sides):
                a, b = base_i + lt * sides + i, base_i + lt * sides + (i + 1) % sides
                c_, d = base_i + (lt + 1) * sides + i, base_i + (lt + 1) * sides + (i + 1) % sides
                ua, ub = i / sides * reps + ou, (i + 1) / sides * reps + ou
                va, vb = -vdist[lt] / rock_tile, -vdist[lt + 1] / rock_tile
                # the quad a b d c_ as (upper i, upper i+1, lower i) and (upper i+1, lower i+1, lower i): outward,
                # as the main rings' zipper
                F.append((a, b, c_))
                UV.append([(ua, va), (ub, va), (ua, vb)])
                F.append((b, d, c_))
                UV.append([(ub, va), (ub, vb), (ua, vb)])
                M += [mat, mat]
        lt = len(levels_t) - 1
        vtip = -(vdist[-1] + float(np.linalg.norm(V[tip_i] - rings_sp[-1].mean(axis=0)))) / rock_tile
        for i in range(sides):
            a, b = base_i + lt * sides + i, base_i + lt * sides + (i + 1) % sides
            ua, ub = i / sides * reps + ou, (i + 1) / sides * reps + ou
            F.append((a, b, tip_i))
            UV.append([(ua, -vdist[lt] / rock_tile), (ub, -vdist[lt] / rock_tile), ((ua + ub) / 2, vtip)])
            M.append(mat)
        for i in range(1, sides - 1):          # a cap over the buried top, facing up
            F.append((base_i, base_i + i + 1, base_i + i))
            UV.append([(0.0, 0.0), (0.0, 0.0), (0.0, 0.0)])
            M.append(mat)
    V = np.array(V, np.float64)
    F = np.array(F, np.int64)
    # every face outward: the spurs' winding is checked against their own axis
    return V, F, np.array(UV, np.float64), np.array(M, np.int64)


def box_faces(x0, x1, y0, y1, z0, z1, tile, skip=()):
    """Six outward quads of a box as triangles, with box-mapped UVs (glTF coords)."""
    V, F, UV = [], [], []
    faces = {
        "+x": ([(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)], (1, 0, 0)),
        "-x": ([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], (-1, 0, 0)),
        "+z": ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
        "-z": ([(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)], (0, 0, -1)),
        "+y": ([(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], (0, 1, 0)),
        "-y": ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
    }
    for key, (c, n) in faces.items():
        if key in skip:
            continue
        c = np.array(c, np.float64)
        nn = np.cross(c[1] - c[0], c[2] - c[0])
        if np.dot(nn, n) < 0:
            c = c[::-1]
        base = len(V)
        V.extend(c.tolist())
        for t in ((0, 1, 2), (0, 2, 3)):
            F.append((base + t[0], base + t[1], base + t[2]))
            uv = []
            for q in t:
                x, y, z = c[q]
                if key in ("+x", "-x"):
                    uv.append((z / tile * (1 if key == "-x" else -1), y / tile))
                elif key in ("+z", "-z"):
                    uv.append((x / tile * (1 if key == "+z" else -1), y / tile))
                else:
                    uv.append((x / tile, -z / tile))
            UV.append(uv)
    return np.array(V), np.array(F), np.array(UV)


def extrude_union(rects, y0, y1, inflate=0.0):
    """A closed solid: the union of rectangles (x0, x1, z0, z1) extruded from y0 to y1."""
    cons = [(rect_loop(r[0] - inflate, r[1] + inflate, r[2] - inflate, r[3] + inflate, 10.0), True) for r in rects]
    pts, edges = constraint_set(cons)
    P, F, _src = cdt(pts, edges)
    C = P[F].mean(axis=1)
    inside = np.zeros(len(F), bool)
    for r in rects:
        inside |= (C[:, 0] > r[0] - inflate) & (C[:, 0] < r[1] + inflate) & (C[:, 1] > r[2] - inflate) & (C[:, 1] < r[3] + inflate)
    F = orient(P, F[inside], up=True)
    used, Fc = compact(F)
    P = P[used]
    loops = boundary_loops(Fc)
    n = len(P)
    V = np.vstack([np.column_stack([P[:, 0], np.full(n, y1), P[:, 1]]), np.column_stack([P[:, 0], np.full(n, y0), P[:, 1]])])
    tris = [Fc, Fc[:, [0, 2, 1]] + n]
    for loop in loops:
        for a, b in zip(loop, loop[1:] + loop[:1]):
            tris.append(np.array([[b, a, a + n], [b, a + n, b + n]]))
    return V, np.vstack(tris)


# ------------------------------------------------------------------------------------------------------------
# haven-ground
# ------------------------------------------------------------------------------------------------------------

def build_ground():
    t0 = time.time()
    mats = {k: pbr_material(k) for k in ("m1-ground", "m1-path", "m1-deck", "m1-stone-wall", "m1-rock", "m1-rock-b")}
    root = new_empty("haven-ground", size=2.0)
    root["m1_world"] = {
        "frame": "metres, glTF axes (+Y up); the origin is anchor.roost; the roost faces +Z; +X is on the right of someone in front of the roost facing it",
        "grass": "COLOR_0 red (linear) on haven-ground.surface only: 0 none, 0.5 full lawn, 1 long grass (kit grass.amounts)",
        "collisions": "haven-ground.collision (everything walkable, closed) and wall.collision (the stone wall, closed)",
        "edge_points": "m1_edge_points: [x, y, z] every metre along the walkable rim (layout.edge_points)",
        "made_by": "tools/art/m1/world/build_world.py",
    }
    O = L._OUTLINE
    plaza_loop = round_rect_loop(*L.PLAZA, 0.3)
    path_loops = [path_outline(line, L.PATH_HALF_WIDTH) for line in L.path_lines().values()]
    bakery_loop = rect_loop(*L.BAKERY_PAD, 0.5)
    dock_loop = rect_loop(*L.DOCK_PAD, 0.5)
    dx0, dx1, dz0, dz1 = L.DOCK_PAD
    cons = [(O, True)]
    cons.append((sample_polyline([(L.WALL_OUT_X, L.OUTLINE_Z0), (L.WALL_OUT_X, L.WALL_OUT_Z), (L.OUTLINE_X1, L.WALL_OUT_Z)], 0.5), False))
    cons.append((rect_loop(*L.DECK, 0.5), True))
    cons.append((plaza_loop, True))
    cons += [(p, True) for p in path_loops]
    cons.append((bakery_loop, True))
    cons.append((sample_polyline([(dx1, dz0), (dx0, dz0), (dx0, dz1), (dx1, dz1)], 0.5), False))   # its right side is the rim
    cpts, cedges = constraint_set(cons)
    segs = (cpts[[a for a, _ in cedges], 0], cpts[[a for a, _ in cedges], 1], cpts[[b for _, b in cedges], 0], cpts[[b for _, b in cedges], 1])
    gx, gz = np.meshgrid(np.arange(-38.75, 25.8, 0.5), np.arange(-39.75, 20.8, 0.5))
    W = np.stack([gx.ravel(), gz.ravel()], axis=1)
    W = W[L.walkable_xz(W[:, 0], W[:, 1])]
    W = W[L.dist_to_segments(W[:, 0], W[:, 1], segs) > 0.2]
    hx, hz = np.meshgrid(np.arange(-51.5, 26.6, 1.0), np.arange(-39.5, 33.6, 1.0))
    Hh = np.stack([hx.ravel(), hz.ravel()], axis=1)
    Hh = Hh[L.inside_outline(Hh[:, 0], Hh[:, 1]) & ((Hh[:, 0] < L.WALL_OUT_X - 0.4) | (Hh[:, 1] > L.WALL_OUT_Z + 0.4))]
    Hh = Hh[L.dist_to_segments(Hh[:, 0], Hh[:, 1], segs) > 0.45]
    P2, F, _src = cdt(np.vstack([cpts, W, Hh]), cedges)
    C = P2[F].mean(axis=1)
    F = F[L.inside_outline(C[:, 0], C[:, 1])]
    F = orient(P2, F, up=True)
    C = P2[F].mean(axis=1)
    # every class boundary is a constraint, so a triangle's centroid says which side it is on
    deck = (C[:, 0] > L.DECK[0]) & (C[:, 0] < L.DECK[1]) & (C[:, 1] > L.DECK[2]) & (C[:, 1] < L.DECK[3])
    hill = (C[:, 0] < L.WALL_OUT_X) | (C[:, 1] > L.WALL_OUT_Z)
    paved = np.zeros(len(F), bool)
    for loop in [plaza_loop, bakery_loop, dock_loop] + path_loops:
        paved |= L.point_in_polygon(C[:, 0], C[:, 1], loop)
    paved &= ~deck & ~hill
    log("ground cdt", len(P2), "points", len(F), "triangles", round(time.time() - t0, 1), "s")
    Y = L.height(P2[:, 0], P2[:, 1])
    P3 = np.column_stack([P2[:, 0], Y, P2[:, 1]])

    # the visible ground (lawn, long grass, paths, the hill beyond the walls), with the grass amounts
    vis = ~deck
    used, Fv = compact(F[vis])
    Pv = P3[used]
    mi = paved[vis].astype(np.int64)
    uv = np.where(mi[:, None, None] == 1, planar_uv(Pv, Fv, TILE["m1-path"]), planar_uv(Pv, Fv, TILE["m1-ground"]))
    g = L.grass(Pv[:, 0], Pv[:, 2])
    new_mesh("haven-ground.surface", Pv, Fv, root, [mats["m1-ground"], mats["m1-path"]], mi, uv, grass=g)
    INFO.setdefault("meshes", {})["haven-ground.surface"] = {"vertices": int(len(Pv)), "triangles": int(len(Fv)), "materials": ["m1-ground", "m1-path"],
                                                           "triangles_by_material": {"m1-ground": int((mi == 0).sum()), "m1-path": int((mi == 1).sum())}}
    INFO["grass_stats"] = {"vertices": int(len(g)), "zero": int((g == 0).sum()), "lawn_0.5": int((np.abs(g - 0.5) < 1e-9).sum()),
                           "long_1.0": int((np.abs(g - 1.0) < 1e-9).sum())}

    # the rocky underside, from the visible ground's outer rim
    loops = boundary_loops(Fv)
    outer = max(loops, key=lambda lp: abs(signed_area(Pv[lp][:, [0, 2]])))
    ring0 = Pv[outer]
    if signed_area(ring0[:, [0, 2]]) < 0:
        ring0 = ring0[::-1]
    Vu, Fu, UVu, Mu = cliff_underside(ring0, **HAVEN_UNDERSIDE)
    new_mesh("haven-ground.underside", Vu, Fu, root, [mats["m1-ground"], mats["m1-rock"], mats["m1-rock-b"]], Mu, UVu)
    INFO["meshes"]["haven-ground.underside"] = {"vertices": int(len(Vu)), "triangles": int(len(Fu)),
                                                "materials": ["m1-ground", "m1-rock", "m1-rock-b"],
                                                "depth_m": HAVEN_UNDERSIDE["tip_depth"],
                                                "strata": len(HAVEN_UNDERSIDE["bands"]), "spurs": len(HAVEN_UNDERSIDE["spurs"])}

    # the deck
    Vd, Fd, UVd = deck_geometry()
    new_mesh("haven-ground.deck", Vd, Fd, root, [mats["m1-deck"]], None, UVd, smooth=False)
    INFO["meshes"]["haven-ground.deck"] = {"vertices": int(len(Vd)), "triangles": int(len(Fd)), "materials": ["m1-deck"]}

    # haven-ground.collision: every walkable triangle (the deck's too), closed with a skirt and a flat bottom
    walk = ~hill
    used, Fc = compact(F[walk])
    Pc = P3[used]
    loops = boundary_loops(Fc)
    if len(loops) != 1:
        raise RuntimeError(f"the walkable ground has {len(loops)} boundary loops")
    loop = loops[0]
    n = len(Pc)
    bottom_pts = Pc[loop][:, [0, 2]]
    edges_b = [(k, (k + 1) % len(loop)) for k in range(len(loop))]
    Pb2, Fb, src_b = cdt(bottom_pts, edges_b)
    if len(Pb2) != len(loop) or (src_b < 0).any():
        raise RuntimeError("the bottom's triangulation merged or added points")
    Cb = Pb2[Fb].mean(axis=1)
    Fb = Fb[L.point_in_polygon(Cb[:, 0], Cb[:, 1], bottom_pts)]
    Fb = orient(Pb2, Fb, up=False)
    Vb = np.column_stack([bottom_pts[:, 0], np.full(len(loop), COLLISION_BOTTOM_Y), bottom_pts[:, 1]])
    Vcol = np.vstack([Pc, Vb])
    skirt = []
    for k, (a, b) in enumerate(zip(loop, loop[1:] + loop[:1])):
        a2, b2 = n + k, n + (k + 1) % len(loop)
        skirt += [(b, a, a2), (b, a2, b2)]
    Fcol = np.vstack([Fc, np.array(skirt), src_b[Fb] + n])
    if not check_closed(Fcol):
        raise RuntimeError("haven-ground.collision is not closed")
    vol = signed_volume(Vcol, Fcol)
    if vol <= 0:
        raise RuntimeError(f"haven-ground.collision faces inward (volume {vol})")
    new_mesh("haven-ground.collision", Vcol, Fcol, root, smooth=True)   # smooth keeps every vertex shared (welded) in the .glb
    INFO["meshes"]["haven-ground.collision"] = {"vertices": int(len(Vcol)), "triangles": int(len(Fcol)), "closed": True,
                                                "volume_m3": round(vol, 1), "walkable_triangles": int(len(Fc)),
                                                "bottom_y": COLLISION_BOTTOM_Y}

    # the stone wall, its rock buttresses where its ends stand out past the rim, and wall.collision
    Vw, Fw, UVw, Mw = [], [], [], []
    for name, x0, x1, z0, z1, y0, y1 in L.wall_parts():
        v, f, u = box_faces(x0, x1, y0, y1, z0, z1, TILE["m1-stone-wall"])
        Fw.append(f + sum(len(a) for a in Vw))
        Vw.append(v)
        UVw.append(u)
        Mw.append(np.zeros(len(f), np.int64))
    for spec in buttress_specs():
        v, f, u = rock_buttress(*spec)
        Fw.append(f + sum(len(a) for a in Vw))
        Vw.append(v)
        UVw.append(u)
        Mw.append(np.ones(len(f), np.int64))
    Vw, Fw, UVw, Mw = np.vstack(Vw), np.vstack(Fw), np.vstack(UVw), np.concatenate(Mw)
    new_mesh("wall", Vw, Fw, root, [mats["m1-stone-wall"], mats["m1-rock"]], Mw, UVw, smooth=False)
    INFO["meshes"]["wall"] = {"vertices": int(len(Vw)), "triangles": int(len(Fw)), "materials": ["m1-stone-wall", "m1-rock"]}
    rects = [(x0, x1, z0, z1) for name, x0, x1, z0, z1, y0, y1 in L.wall_parts() if "coping" not in name]
    Vwc, Fwc = extrude_union(rects, L.WALL_BASE, L.WALL_COLLISION_TOP, inflate=0.01)   # 6.8 m over the coping (layout.py)
    if not check_closed(Fwc) or signed_volume(Vwc, Fwc) <= 0:
        raise RuntimeError("wall.collision is not a closed, outward-facing solid")
    new_mesh("wall.collision", Vwc, Fwc, root, smooth=True)
    INFO["meshes"]["wall.collision"] = {"vertices": int(len(Vwc)), "triangles": int(len(Fwc)), "closed": True,
                                        "volume_m3": round(signed_volume(Vwc, Fwc), 2), "top_y": L.WALL_COLLISION_TOP, "bottom_y": L.WALL_BASE,
                                        "drawn_wall_top_y": L.WALL_TOP}

    # anchors and placement nodes; those on the ground sit on the built surface (the collision's own triangles)
    P2c = Pc[:, [0, 2]]
    Yc = Pc[:, 1]
    table = L.anchor_table()
    for name, a in table.items():
        if a["ground"]:
            x, _y, z = a["p"]
            y = float(surface_y(P2c, Fc, Yc, [(x, z)])[0])
            a["height_fn_y"] = a["p"][1]
            a["p"] = (x, round(y, 6), z)
        new_empty(name, root, a["p"], yaw=a["yaw"], z_axis=a.get("z_axis"), size=0.6, what=a["what"])
    # the nodes the props bring: each place node (as built) x the prop's own marker, exactly where the prop puts it
    for name, a in prop_nodes.compose_from_table(table).items():
        new_empty(name, root, a["p"], size=0.6, what=a["what"], quat_xyzw=a["quat_xyzw"])
        table[name] = {"p": a["p"], "yaw": a["yaw"], "what": a["what"], "ground": False, "from_prop": a["source"]}
    INFO["anchor_table"] = table
    # edge points: on the walkable rim, at the rim's built height
    edge = L.edge_points()
    edge[:, 1] = surface_y(P2c, Fc, Yc, edge[:, [0, 2]], tol=1e-4)   # the rim is rounded to 1e-6 m in the mesh
    INFO["edge_points"] = {"count": int(len(edge)), "spacing_m": L.EDGE_STEP_M, "where": "haven-ground node extras, key m1_edge_points"}
    log("ground built", round(time.time() - t0, 1), "s")
    blend = os.path.join(OUT, "haven-ground.blend")
    glb = os.path.join(OUT, "haven-ground.glb")
    save_blend(blend)
    export_glb(glb)
    js, binary = glbio.read_glb(glb)
    idx = glbio.by_name(js)["haven-ground"]
    js["nodes"][idx].setdefault("extras", {})["m1_edge_points"] = [[round(float(v), 6) for v in p] for p in edge]
    glbio.write_glb(glb, js, binary)
    log("ground exported", round(time.time() - t0, 1), "s")


def deck_geometry():
    x0, x1, z0, z1 = L.DECK
    b, t = 0.18, TILE["m1-deck"]
    quads = [  # (corners in x, z), rotated planks?
        ([(x0 + b, z0 + b), (x1 - b, z0 + b), (x1 - b, z1 - b), (x0 + b, z1 - b)], False, 0.0),
        ([(x0, z1 - b), (x1, z1 - b), (x1, z1), (x0, z1)], False, 0.31),
        ([(x0, z0), (x1, z0), (x1, z0 + b), (x0, z0 + b)], False, 0.31),
        ([(x0, z0 + b), (x0 + b, z0 + b), (x0 + b, z1 - b), (x0, z1 - b)], True, 0.31),
        ([(x1 - b, z0 + b), (x1, z0 + b), (x1, z1 - b), (x1 - b, z1 - b)], True, 0.31),
    ]
    V, F, UV = [], [], []
    for corners, rot, off in quads:
        c = np.array([(x, 0.0, z) for x, z in corners])
        base = len(V)
        V.extend(c.tolist())
        for tri in ((0, 1, 2), (0, 2, 3)):
            q = [base + i for i in tri]
            F.append(q)
            uv = []
            for i in tri:
                x, _, z = c[i]
                uv.append((-z / t, x / t + off) if rot else (x / t, -z / t + off))
            UV.append(uv)
    F = np.array(F)
    P2 = np.array(V)[:, [0, 2]]
    cr = tri_cross_xz(P2, F)
    F[cr > 0] = F[cr > 0][:, [0, 2, 1]]
    UV = np.array(UV)
    UV[cr > 0] = UV[cr > 0][:, [0, 2, 1]]
    v2, f2, u2 = box_faces(x0, x1, -0.25, 0.0, z0, z1, t, skip=("+y", "-y"))
    F = np.vstack([F, f2 + len(V)])
    V = np.vstack([np.array(V), v2])
    UV = np.vstack([UV, u2])
    return V, F, UV


def buttress_specs():
    """Rock under each wall end that stands out past the rim: (top rect x0, x1, z0, z1, top y, bottom centre x, z,
    bottom y)."""
    t = L.WALL_THICK / 2
    left = (L.WALL_LEFT_X - t - 0.35, L.WALL_LEFT_X + t + 0.35, L.WALL_LEFT_END_Z - 0.3, L.OUTLINE_Z0 + 0.6, -0.5,
            L.WALL_LEFT_X + 0.4, L.OUTLINE_Z0 + 1.6, -7.5)
    front = (L.OUTLINE_X1 - 0.6, L.WALL_FRONT_END_X + 0.3, L.WALL_FRONT_Z - t - 0.35, L.WALL_FRONT_Z + t + 0.35, -0.5,
             L.OUTLINE_X1 - 1.6, L.WALL_FRONT_Z - 0.4, -7.5)
    return [left, front]


def rock_buttress(x0, x1, z0, z1, ytop, bx, bz, ybot):
    """A tapering rock corbel: an 8-sided ring at the top rectangle, one bulging ring in the middle, a small one at
    the bottom, and caps. Rock material, box-ish UVs."""
    def ring(cx, cz, hx, hz, y, jitter, seed):
        a = np.arange(8) * (math.pi / 4) + math.pi / 8
        r = 1.0 / np.maximum(np.abs(np.cos(a)), np.abs(np.sin(a)))
        px = cx + hx * np.cos(a) * r * (1 + jitter * L.noise1(np.arange(8) * 1.0, 2.0, seed))
        pz = cz + hz * np.sin(a) * r * (1 + jitter * L.noise1(np.arange(8) * 1.0 + 9.0, 2.0, seed))
        return np.column_stack([px, np.full(8, y), pz])

    cx, cz, hx, hz = (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2
    r0 = ring(cx, cz, hx, hz, ytop, 0.0, 1)
    ym = ytop + 0.45 * (ybot - ytop)
    r1 = ring(cx * 0.6 + bx * 0.4, cz * 0.6 + bz * 0.4, hx * 0.8, hz * 0.8, ym, 0.12, 2)
    r2 = ring(bx, bz, 0.35, 0.35, ybot, 0.2, 3)
    V = np.vstack([r0, r1, r2])
    F = []
    for k in range(2):
        for i in range(8):
            a, b = k * 8 + i, k * 8 + (i + 1) % 8
            c, d = (k + 1) * 8 + i, (k + 1) * 8 + (i + 1) % 8
            F += [(a, b, d), (a, d, c)]
    F = np.array(F)
    centre = V.mean(axis=0)
    # orient outward
    for i, f in enumerate(F):
        n = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
        if np.dot(n, V[f].mean(axis=0) - centre) < 0:
            F[i] = f[[0, 2, 1]]
    caps = [(0, i, i + 1) for i in range(1, 7)] + [(16, 16 + i + 1, 16 + i) for i in range(1, 7)]
    caps = np.array(caps)
    for i, f in enumerate(caps):
        n = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
        want = 1 if f[0] == 0 else -1
        if n[1] * want < 0:
            caps[i] = f[[0, 2, 1]]
    F = np.vstack([F, caps])
    return V, F, box_uv(V, F, TILE["m1-rock"])


# ------------------------------------------------------------------------------------------------------------
# The islet
# ------------------------------------------------------------------------------------------------------------

def islet_top(outline_xz, height_fn, grid, min_d):
    O = np.asarray(outline_xz)
    pts, edges = constraint_set([(O, True)])
    r = np.max(np.abs(O)) + grid
    gx, gz = np.meshgrid(np.arange(-r, r + 1e-9, grid) + grid / 4, np.arange(-r, r + 1e-9, grid) + grid / 4)
    G = np.stack([gx.ravel(), gz.ravel()], axis=1)
    G = G[L.point_in_polygon(G[:, 0], G[:, 1], O)]
    seg = L.polyline_segments(O, closed=True)
    G = G[L.dist_to_segments(G[:, 0], G[:, 1], seg) > min_d]
    P2, F, _src = cdt(np.vstack([pts, G]), edges)
    C = P2[F].mean(axis=1)
    F = orient(P2, F[L.point_in_polygon(C[:, 0], C[:, 1], O)], up=True)
    used, F = compact(F)
    P2 = P2[used]
    P3 = np.column_stack([P2[:, 0], height_fn(P2[:, 0], P2[:, 1]), P2[:, 1]])
    return P3, F


def build_islet():
    mats = {k: pbr_material(k) for k in ("m1-ground", "m1-rock", "m1-rock-b")}
    root = new_empty("islet", size=1.0)
    root["m1_world"] = {"what": "the small grassy islet off the haven's edge (BOC-12); its origin is the middle of its top, placed at place.islet",
                        "grass": "COLOR_0 red (linear) on islet.top: 0.5 lawn round its edge, 1 long grass in its middle"}
    P, F = islet_top(L._ISLET_OUTLINE, L.islet_height, 0.35, 0.15)
    g = L.islet_grass(P[:, 0], P[:, 2])
    new_mesh("islet.top", P, F, root, [mats["m1-ground"]], None, planar_uv(P, F, TILE["m1-ground"]), grass=g)
    loops = boundary_loops(F)
    ring0 = P[loops[0]]
    if signed_area(ring0[:, [0, 2]]) < 0:
        ring0 = ring0[::-1]
    Vu, Fu, UVu, Mu = cliff_underside(ring0, **ISLET_UNDERSIDE)
    new_mesh("islet.underside", Vu, Fu, root, [mats["m1-ground"], mats["m1-rock"], mats["m1-rock-b"]], Mu, UVu)
    INFO.setdefault("meshes", {})["islet.top"] = {"vertices": int(len(P)), "triangles": int(len(F)), "materials": ["m1-ground"]}
    INFO["meshes"]["islet.underside"] = {"vertices": int(len(Vu)), "triangles": int(len(Fu)), "materials": ["m1-ground", "m1-rock", "m1-rock-b"],
                                         "depth_m": ISLET_UNDERSIDE["tip_depth"]}
    xz = L._ISLET_OUTLINE
    INFO["islet"] = {"across_m": round(float(2 * np.mean(np.hypot(xz[:, 0], xz[:, 1]))), 2),
                     "top_y_local": 0.0, "depth_m": ISLET_UNDERSIDE["tip_depth"], "grass": {"lawn_vertices": int((np.abs(g - 0.5) < 1e-9).sum()), "long_vertices": int((np.abs(g - 1.0) < 1e-9).sum())}}
    save_blend(os.path.join(OUT, "islet.blend"))
    export_glb(os.path.join(OUT, "islet.glb"))


# ------------------------------------------------------------------------------------------------------------
# The far islands
# ------------------------------------------------------------------------------------------------------------

def ffmpeg_scale(data, size, fmt):
    """Downscale an image held in memory with ffmpeg (area filter), returning JPEG or PNG bytes; no temp files."""
    args = [FFMPEG, "-loglevel", "error", "-i", "pipe:0", "-vf", f"scale={size}:{size}:flags=area"]
    if fmt == "jpg":
        args += ["-q:v", "2", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"]
    else:
        args += ["-pix_fmt", "rgb24", "-f", "image2pipe", "-vcodec", "png", "pipe:1"]
    return subprocess.run(args, input=data, stdout=subprocess.PIPE, check=True).stdout


def tripo_island(key, anchor, yaw, width, parent, folder):
    src = os.path.join(TRIPO, TRIPO_SOURCES[key])
    js, binary = glbio.read_glb(src)
    mat = js["materials"][0]
    pbr = mat.get("pbrMetallicRoughness", {})
    roles = {}
    if "baseColorTexture" in pbr:
        roles["basecolor"] = js["textures"][pbr["baseColorTexture"]["index"]]["source"]
    if "metallicRoughnessTexture" in pbr:
        roles["metalrough"] = js["textures"][pbr["metallicRoughnessTexture"]["index"]]["source"]
    if "normalTexture" in mat:
        roles["normal"] = js["textures"][mat["normalTexture"]["index"]]["source"]
    files = {}
    for role, im in roles.items():
        bv = js["bufferViews"][js["images"][im]["bufferView"]]
        data = binary[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
        fmt = "jpg" if role == "basecolor" else "png"
        out = os.path.join(folder, f"far_{key}_{role}.{fmt}")
        with open(out, "wb") as f:
            f.write(ffmpeg_scale(data, 1024 if role == "basecolor" else 512, fmt))
        files[role] = out
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=src)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    for o in meshes:
        o.data.transform(o.matrix_world)
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    if len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for o in meshes:
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
    obj = meshes[0]
    me = obj.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)          # Blender axes, Z up
    zmin, zmax = co[:, 2].min(), co[:, 2].max()
    cx, cy = (co[:, 0].min() + co[:, 0].max()) / 2, (co[:, 1].min() + co[:, 1].max()) / 2
    r = np.hypot(co[:, 0] - cx, co[:, 1] - cy)
    bins = np.linspace(zmin, zmax, 41)
    ext = np.array([np.percentile(r[(co[:, 2] >= bins[i]) & (co[:, 2] < bins[i + 1])], 98) if np.any((co[:, 2] >= bins[i]) & (co[:, 2] < bins[i + 1])) else 0.0 for i in range(40)])
    k = int(np.argmax(ext))
    rim = (co[:, 2] >= bins[max(0, k - 1)]) & (co[:, 2] < bins[min(40, k + 2)])
    z_rim = float(np.median(co[rim, 2]))
    # the top's middle: the middle of the widest slice (the rim), not of the whole model (a waterfall or a dock
    # would pull that off)
    cx, cy = (co[rim, 0].min() + co[rim, 0].max()) / 2, (co[rim, 1].min() + co[rim, 1].max()) / 2
    across = float(((co[rim, 0].max() - co[rim, 0].min()) + (co[rim, 1].max() - co[rim, 1].min())) / 2)
    s = width / across
    pivot = np.array([cx, cy, z_rim])
    co = (co - pivot) * s
    me.vertices.foreach_set("co", co.ravel())
    me.update()
    tris_before = sum(len(p.vertices) - 2 for p in me.polygons)
    mod = obj.modifiers.new("decimate", "DECIMATE")
    mod.ratio = min(1.0, FAR_TRIANGLES / max(1, tris_before))
    mod.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get()
    dec = bpy.data.meshes.new_from_object(obj.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    obj.modifiers.remove(mod)
    old_me = obj.data
    obj.data = dec
    bpy.data.meshes.remove(old_me)
    obj.data.validate(verbose=False, clean_customdata=False)   # the collapse can leave a degenerate face
    tris_after = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    # swap the images for the cut-down copies
    for m in obj.data.materials:
        nt = m.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        for node in [n for n in nt.nodes if n.type == "TEX_IMAGE"]:
            role = image_role(node, bsdf)
            if role in files:
                node.image = load_image(files[role], "sRGB" if role == "basecolor" else "Non-Color")
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img)
    obj.name = anchor.replace("anchor.", "")
    obj.data.name = obj.name
    for m in obj.data.materials:
        m.name = f"m1-{obj.name}-{key}"
    pos = [a for a in L.FAR_ISLANDS if a[0] == anchor][0][2]
    obj.location = Vector(to_b([pos])[0])
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = yaw_quat(yaw)
    obj.parent = parent
    zs = co[:, 2]
    return obj, {"source": os.path.relpath(src, REPO), "triangles_source": int(tris_before), "triangles": int(tris_after),
                 "across_m": round(width, 1), "scale": round(float(s), 4),
                 "top_to_bottom_m": round(float((zs.max() - zs.min())), 1), "above_pivot_m": round(float(zs.max()), 1),
                 "below_pivot_m": round(float(-zs.min()), 1),
                 "textures": {k: os.path.relpath(v, OUT) for k, v in files.items()}}


def image_role(node, bsdf):
    """basecolor, metalrough or normal, from where the image node's colour goes."""
    stack = [l.to_node for l in node.outputs["Color"].links]
    seen = set()
    while stack:
        n = stack.pop()
        if n in seen:
            continue
        seen.add(n)
        if n.type == "NORMAL_MAP":
            return "normal"
        if n.type in ("SEPRGB", "SEPARATE_COLOR", "SEPXYZ"):
            return "metalrough"
        if n == bsdf:
            for l in node.outputs["Color"].links:
                if l.to_node == bsdf and l.to_socket.name == "Base Color":
                    return "basecolor"
            return "metalrough"
        for o in n.outputs:
            stack += [l.to_node for l in o.links]
    return None


def rock_island(anchor, yaw, width, parent):
    """far.4: a bare rock islet made here, lighter in detail, plain colours (it is never seen up close)."""
    R = width / 2.0
    n = 120
    a = np.arange(n) * (2 * math.pi / n)
    s = a * R
    r = R * (1.0 + 0.10 * L.noise1(s, R * 1.3, 901) + 0.04 * L.noise1(s, R * 0.4, 902))
    O = np.stack([r * np.cos(a), r * np.sin(a)], axis=1)

    def h(x, z):
        rr = np.hypot(x, z)
        return 1.6 * (1.0 - (rr / R) ** 2) + 0.9 * L.noise2(x, z, R * 0.6, 903) * np.clip(rr / R, 0, 1) - 1.6 + 0.0 * x

    P, F = islet_top(O, lambda x, z: h(x, z) - h(np.zeros(1), np.zeros(1))[0], R / 10.0, R / 25.0)
    loops = boundary_loops(F)
    ring0 = P[loops[0]]
    if signed_area(ring0[:, [0, 2]]) < 0:
        ring0 = ring0[::-1]
    depth = width * 1.15
    k = depth / 48.3                       # the strata and spurs below are for a 42 m island; scale them with it
    sc = lambda knots: [(d * k, f) for d, f in knots]   # noqa: E731
    Vu, Fu, UVu, Mu = cliff_underside(
        ring0, bands=[(1.6 * k, 1, 0.25 * k, 0.0), (2.0 * k, 1, 0.3 * k, 0.45 * k), (2.4 * k, 2, 0.35 * k, 0.5 * k), (2.8 * k, 2, 0.4 * k, 0.55 * k)],
        lower=[(12 * k, 2), (15.5 * k, 2), (19.5 * k, 4), (24 * k, 4), (29 * k, 4), (34.5 * k, 8), (40 * k, 8), (45 * k, 8)],
        profile=sc([(0, 1.0), (3, 0.99), (7, 0.96), (10, 0.91), (14, 0.82), (19, 0.69), (25, 0.53), (31, 0.38), (37, 0.24), (43, 0.11), (48.3, 0.0)]),
        tip_depth=depth, seed=910, soil=(0.8 * k, 0.6 * k), tuck=(0.3 * k, 0.4 * k), rib=(0.2 * k, 0.8 * k, 1.6 * k), lobe=0.2,
        drift=(R * 0.2, -R * 0.1), y_ref=float(np.median(ring0[:, 1])), follow=(4 * k, 20 * k), spurs=[(16 * k, 14 * k, 3.5 * k, 0.1), (19 * k, 12 * k, 3.0 * k, 0.55)])
    top_m = flat_material("m1-far-turf", (0.105, 0.150, 0.048), 0.95)
    rock_m = flat_material("m1-far-rock", (0.26, 0.235, 0.20), 0.9)
    rock_b = flat_material("m1-far-rock-b", (0.19, 0.18, 0.17), 0.9)
    V = np.vstack([P, Vu])
    Fall = np.vstack([F, Fu + len(P)])
    M = np.concatenate([np.zeros(len(F), np.int64), np.where(Mu == 1, 1, 2)])   # the soil lip takes the darker rock
    name = anchor.replace("anchor.", "")
    obj = new_mesh(name, V, Fall, None, [top_m, rock_m, rock_b], M, None)
    pos = [x for x in L.FAR_ISLANDS if x[0] == anchor][0][2]
    obj.location = Vector(to_b([pos])[0])
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = yaw_quat(yaw)
    obj.parent = parent
    return obj, {"source": "made by build_world.py (rock_island)", "triangles": int(len(Fall)), "across_m": round(width, 1),
                 "below_pivot_m": round(depth, 1), "materials": ["m1-far-turf", "m1-far-rock", "m1-far-rock-b"]}


def build_far():
    root = new_empty("far-islands", size=20.0)
    root["m1_world"] = {"what": "the far islands; each node far.N stands at anchor.far.N (its origin is the middle of the island's top) with the anchor's rotation"}
    folder = os.path.join(TEX, "far")
    os.makedirs(folder, exist_ok=True)
    info = {}
    for anchor, src, p, yaw, width in L.FAR_ISLANDS:
        if src == "rock":
            obj, i = rock_island(anchor, yaw, width, root)
        else:
            obj, i = tripo_island(src, anchor, yaw, width, root, folder)
        i.update({"node": obj.name, "anchor": anchor, "position": list(p), "yaw_deg": yaw,
                  "distance_m": round(float(np.linalg.norm(p)), 1)})
        info[obj.name] = i
        INFO.setdefault("meshes", {})[obj.name] = {"triangles": i["triangles"]}
    INFO["far_islands"] = info
    save_blend(os.path.join(OUT, "far-islands.blend"))
    export_glb(os.path.join(OUT, "far-islands.glb"))


# ------------------------------------------------------------------------------------------------------------
# Saving and exporting
# ------------------------------------------------------------------------------------------------------------

def save_blend(path):
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=False, relative_remap=True)
    try:
        bpy.ops.file.make_paths_relative()
    except RuntimeError:
        pass
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=False, relative_remap=True)
    if os.path.exists(path + "1"):
        os.remove(path + "1")


def export_glb(path):
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=False, export_extras=True, export_yup=True,
        export_apply=False, export_texcoords=True, export_normals=True, export_tangents=True,
        export_materials="EXPORT", export_image_format="AUTO",
        export_vertex_color="NAME", export_vertex_color_name="grass", export_all_vertex_colors=False,
        export_active_vertex_color_when_no_material=False,
        export_cameras=False, export_lights=False, export_animations=False, export_skins=False, export_morph=False)
    log("wrote", os.path.relpath(path, REPO), os.path.getsize(path), "bytes")


# ------------------------------------------------------------------------------------------------------------
# world.json
# ------------------------------------------------------------------------------------------------------------

def write_world_json(parts):
    path = os.path.join(OUT, "world.json")
    old = {}
    if os.path.exists(path):
        with open(path) as f:
            old = json.load(f)
    w = old if set(parts) != {"ground", "islet", "far"} else {}
    w["format"] = "m1-world/1"
    w["made_by"] = "tools/art/m1/world/build_world.py (numbers in tools/art/m1/world/layout.py)"
    w["frame"] = ("metres, glTF axes (+Y up). The origin is anchor.roost, the front middle of the roost at deck height; the roost "
                  "faces +Z; +X is on the right of someone standing in front of the roost and facing it (kit layout.frame)")
    files = {}
    for stem in ("haven-ground", "islet", "far-islands"):
        for ext in ("glb", "blend"):
            p = os.path.join(OUT, f"{stem}.{ext}")
            if os.path.exists(p):
                files[f"{stem}.{ext}"] = {"bytes": os.path.getsize(p), "sha256": sha256(p)}
    w["files"] = files
    if "ground" in parts:
        js, _ = glbio.read_glb(os.path.join(OUT, "haven-ground.glb"))
        mats, _parent = glbio.world_matrices(js)
        anchors, places = {}, {}
        table = INFO["anchor_table"]
        for i, n in enumerate(js["nodes"]):
            name = n.get("name", "")
            if not (name.startswith("anchor.") or name.startswith("place.")):
                continue
            m = mats[i]
            e = {"position": [round(float(v), 6) for v in m[:3, 3]],
                 "rotation_xyzw": [round(float(v), 6) for v in n.get("rotation", [0, 0, 0, 1])],
                 "yaw_deg": round(glbio.yaw_deg(m), 3),
                 "z_axis": [round(float(v), 6) for v in m[:3, 2]],
                 "on_ground": bool(table[name]["ground"]),
                 "what": table[name]["what"]}
            if "from_prop" in table[name]:
                e["from_prop"] = table[name]["from_prop"]
            (anchors if name.startswith("anchor.") else places)[name] = e
        w["anchors"] = dict(sorted(anchors.items()))
        w["placements"] = dict(sorted(places.items()))
        w["anchors_from_props"] = {
            "what": ("nodes the props bring, written by prop_nodes.py: the place node (as built) x the prop's own marker node, read "
                     "from the props job's .glb files, so each sits exactly where the prop puts it"),
            "nodes": {n: table[n]["from_prop"] for n in prop_nodes.NAMES}}
        w["layout"] = {
            "deck": {"x": [L.DECK[0], L.DECK[1]], "z": [L.DECK[2], L.DECK[3]], "top_y": 0.0, "material": "m1-deck",
                     "note": "flush with the plaza round it; no grass"},
            "plaza": {"x": [L.PLAZA[0], L.PLAZA[1]], "z": [L.PLAZA[2], L.PLAZA[3]], "corner_radius_m": L.PLAZA[4], "y": 0.0,
                      "material": "m1-path", "note": "cobbles round the deck, covering the no-grass zone within 3 m of the roost's footprint"},
            "roost_footprint_assumed": {"x": [L.ROOST_FOOTPRINT[0], L.ROOST_FOOTPRINT[1]], "z": [L.ROOST_FOOTPRINT[2], L.ROOST_FOOTPRINT[3]]},
            "pads": {
                "bakery": {"x": [L.BAKERY_PAD[0], L.BAKERY_PAD[1]], "z": [L.BAKERY_PAD[2], L.BAKERY_PAD[3]], "y": 0.0, "size_m": [16.0, 14.0],
                           "note": "exactly 14 m along the bakery's X (world Z) by 16 m along its Z (world X); place.bakery is the middle of its front edge (x = -17)"},
                "dock": {"x": [L.DOCK_PAD[0], L.DOCK_PAD[1]], "z": [L.DOCK_PAD[2], L.DOCK_PAD[3]], "y": 0.0, "size_m": [4.0, 4.0],
                         "note": "flat land end of the dock; its right side is the rim (x = 25), straight from z 8.5 to 17.5"},
            },
            "flat_areas": {
                "chalk_board": {"centre": [L.CHALK_FLAT[0], L.CHALK_FLAT[1]], "size_m": [2.0, 1.5], "yaw_deg": L.CHALK_FLAT[4], "y": 0.0},
                "start_and_post": {"centre": [L.START_FLAT[0], L.START_FLAT[1]], "radius_m": L.START_FLAT[2], "y": 0.0},
            },
            "paths": {k: {"through": [list(p) for p in v], "width_m": 2 * L.PATH_HALF_WIDTH, "material": "m1-path"} for k, v in L.PATHS.items()},
            "long_grass": {"x": [L.FIELD[0], L.FIELD[1]], "z": [L.FIELD[2], L.FIELD[3]], "corner_radius_m": L.FIELD[4],
                           "edge": "pushed in and out up to about 0.7 m by noise, but not at grass_near and grass_far; lawn to long grass over 1.2 m"},
            "bank": {"x": [L.BANK_X0, L.BANK_X1], "drop_m": L.BANK_DROP, "falls_toward": "+X",
                     "slope_mid_deg": round(math.degrees(math.atan(L.BANK_DROP / (L.BANK_X1 - L.BANK_X0 - L.BANK_EASE))), 2),
                     "fades_in_z": [L.BANK_Z_START, L.BANK_Z_FULL], "foot": "x 22 to the rim, at y -3"},
            "edge": {"open": "behind (-Z, the rim at about z -39.5) and to the right (+X, the rim at about x 25)",
                     "cloud_sea": "about 150 m below the deck (the teams' own; not in these files)",
                     "rim_lip": f"the ground rounds down {L.LIP_DEPTH} m over the last {L.LIP_WIDTH} m (not on the dock pad)"},
            "wall": {"left_centre_x": L.WALL_LEFT_X, "left_z": [L.WALL_LEFT_END_Z, L.WALL_FRONT_Z], "front_centre_z": L.WALL_FRONT_Z,
                     "front_x": [L.WALL_LEFT_X, L.WALL_FRONT_END_X], "thickness_m": L.WALL_THICK, "top_y": L.WALL_TOP,
                     "piers_top_y": L.WALL_TOP + 0.12, "collision_top_y": L.WALL_COLLISION_TOP, "ends": f"each end runs {L.WALL_PAST_RIM} m past the rim, on a rock buttress",
                     "beyond": f"the land rises about {L.HILL_HEIGHT} m toward the town (unwalkable, no collision, lawn)"},
            "islet": {"place": list(L.ISLET), "yaw_deg": L.ISLET_YAW, "radius_m": L.ISLET_RADIUS},
        }
        w["grass"] = {
            "where": "COLOR_0 red channel (linear, as glTF defines it) on haven-ground.surface and on islet.top; no other mesh has COLOR_0 or grows grass",
            "values": {"0": "no grass", "0 to 0.5": "lawn thickening from none to full", "0.5": "full lawn", "0.5 to 1": "lawn height growing to long-grass height", "1": "long grass"},
            "long_grass": "the field (layout.long_grass), 1.0 inside",
            "lawn": "0.5 everywhere else on the ground, the hill beyond the walls included",
            "none": ["the deck (its own mesh, no COLOR_0)", "the plaza and within 3 m of the roost's assumed footprint",
                     "the paths: 0 to 0.15 m past their edges, back to full by 0.9 m",
                     "the bakery pad and the dock pad: back to full 1 m past their edges",
                     "the collision post: 0 within 0.45 m of its middle, full by 1.0 m",
                     "the wall's foot: 0 within 0.3 m of its footprint, full by 1.0 m"],
            "stats": INFO.get("grass_stats"),
        }
        w["edge_points"] = INFO["edge_points"] | {
            "skipped": (f"only where the harness's straight walk 2 m out past a point would run into a solid (a 0.3 m capsule round the walk, "
                        f"against wall.collision and the placed props): the back rim by the left wall's end (x up to {L.EDGE_SKIP_LEFT_X}), "
                        f"the right rim at the dock's land end (z {L.EDGE_SKIP_DOCK_Z[0]} to {L.EDGE_SKIP_DOCK_Z[1]}) and by the front wall's end "
                        f"(z {L.EDGE_SKIP_FRONT_Z} on): 8.15 m of the 120.1 m rim, 1.2 m of it under the walls")}
    if "islet" in parts:
        w["islet"] = INFO["islet"]
    if "far" in parts:
        w["far_islands"] = INFO["far_islands"]
    w["undersides"] = {
        "how": ("hung from the top's own outer rim (no gap, nothing past it seen from above): a soil lip, the rock tucked in under it, "
                "then strata that each swell out a little and step in under a shelf, vertical ribs and gullies, lobes growing with depth, "
                "a tapering tip and hanging spurs (build_world.cliff_underside)"),
        "haven-ground.underside": {"strata": len(HAVEN_UNDERSIDE["bands"]), "strata_heights_m": [b[0] for b in HAVEN_UNDERSIDE["bands"]],
                                   "tip_depth_below_deck_m": HAVEN_UNDERSIDE["tip_depth"], "spurs": len(HAVEN_UNDERSIDE["spurs"]),
                                   "tuck_under_lip_m": [HAVEN_UNDERSIDE["tuck"][0], round(sum(HAVEN_UNDERSIDE["tuck"]), 2)]},
        "islet.underside": {"strata": len(ISLET_UNDERSIDE["bands"]), "tip_depth_m": ISLET_UNDERSIDE["tip_depth"], "spurs": len(ISLET_UNDERSIDE["spurs"])},
    }
    w["known_flaws"] = KNOWN_FLAWS
    meshes = w.get("meshes", {})
    meshes.update(INFO.get("meshes", {}))
    w["meshes"] = meshes
    w["materials"] = {
        "m1-ground": {"textures": "textures/coast_sand_rocks_02/ (diff, nor_gl, arm)", "tile_m": TILE["m1-ground"], "texels_per_m": round(1024 / TILE["m1-ground"]),
                      "on": "the ground (lawn, long grass, the hill), the soil lip under the rim, the islet's top"},
        "m1-path": {"textures": "textures/cobblestone_floor_04/", "tile_m": TILE["m1-path"], "texels_per_m": round(1024 / TILE["m1-path"]), "on": "paths, plaza, pads"},
        "m1-deck": {"textures": "textures/weathered_brown_planks/", "tile_m": TILE["m1-deck"], "texels_per_m": round(1024 / TILE["m1-deck"]), "on": "the roost's deck (boards about 12 cm wide)"},
        "m1-stone-wall": {"textures": "textures/rustic_stone_wall_02/", "tile_m": TILE["m1-stone-wall"], "texels_per_m": round(1024 / TILE["m1-stone-wall"]), "on": "the wall"},
        "m1-rock": {"textures": "textures/rock/ (made by make_textures.py)", "tile_m": TILE["m1-rock"], "texels_per_m": round(1024 / TILE["m1-rock"]),
                    "on": "the undersides of the haven and the islet (its lighter strata), the wall's buttresses"},
        "m1-rock-b": {"textures": "textures/rock/ (the same maps as m1-rock)", "tile_m": TILE["m1-rock-b"], "base_color_factor": list(TINT["m1-rock-b"]),
                      "on": "the darker, cooler strata of the undersides"},
        "m1-far-turf, m1-far-rock, m1-far-rock-b": {"textures": None, "on": "far.4 only (plain colours)"},
        "far.1 to far.3": {"textures": "textures/far/ (the Tripo islands' own maps, cut to 1024 base colour and 512 metal-roughness and normal)"},
        "all": "glTF metallic-roughness; occlusion shares the ORM map (R AO, G roughness, B metal); normal maps are OpenGL (+Y up), as glTF expects",
    }
    with open(path, "w") as f:
        json.dump(w, f, indent=1)
    log("wrote", os.path.relpath(path, REPO))


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    part = "all"
    if "--part" in argv:
        part = argv[argv.index("--part") + 1]
    parts = ["ground", "islet", "far"] if part == "all" else [part]
    if not os.path.isdir(os.path.join(TEX, "rock")):
        raise SystemExit("run make_textures.py first")
    for p in parts:
        reset()
        {"ground": build_ground, "islet": build_islet, "far": build_far}[p]()
    write_world_json(set(parts))


if __name__ == "__main__":
    main()
