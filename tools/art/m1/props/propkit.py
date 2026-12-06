"""Shared helpers for the M1 shared props (run inside Blender 5.2 in the background).

Conventions, the same for every prop here (the M1 brief):
- metres; glTF +Y up; a prop's front faces glTF +Z; its pivot (the glTF scene origin) is on the floor at the
  middle of its footprint unless its script says otherwise.
- Blender works Z up. The glTF exporter (export_yup) writes Blender (x, y, z) as glTF (x, z, -y), so in these
  scripts a prop's front faces Blender -Y and glTF +X is Blender +X.
- plain glTF 2.0 .glb, PNG or JPEG textures, no mesh or texture compression, PBR metallic-roughness.
- every collision shape is a closed mesh in a node whose name ends in ".collision"; markers are empty nodes.
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
OUT = os.path.join(REPO, "art", "3d", "m1", "props")
TEX = os.path.join(OUT, "textures")
TRIPO = os.path.join(REPO, "art", "3d", "source", "tripo", "props")
POLYHAVEN_SRC = "/Users/tony.guillaro/Code/nerdy-games/.helpers/bld-proto/proto/textures"
POLYHAVEN = os.path.join(TEX, "polyhaven")
SKYWRIGHT = os.path.join(REPO, "art", "3d", "characters", "skywright.glb")   # hands fix 5's final7, byte for byte
TEST_TRELLIS = os.path.join(REPO, "art", "anim", "climb", "r8c", "skywright-test-trellis.glb")   # round 8b's, byte for byte
TRELLIS_SPEC = os.path.join(REPO, "tools", "anim", "specs", "trellis.json")   # the motion proof's spec, byte for byte
WORK = os.environ.get("M1_PROPS_WORK") or os.path.join(os.environ.get("TMPDIR", "/tmp"), "m1-props-work")

# Blender -> glTF axes, as the exporter writes them
BL2GL = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def args():
    a = sys.argv
    return a[a.index("--") + 1:] if "--" in a else []


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0


def gl(v):
    """Blender point -> glTF point."""
    return [float(v[0]), float(v[2]), float(-v[1])]


def bl(v):
    """glTF point -> Blender point."""
    return Vector((v[0], -v[2], v[1]))


def link(ob, col=None):
    col = col or bpy.context.scene.collection
    for c in list(ob.users_collection):
        c.objects.unlink(ob)
    col.objects.link(ob)
    return ob


# ------------------------------------------------------------------ mesh access

def coords(o):
    me = o.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def set_coords(o, co):
    o.data.vertices.foreach_set("co", np.asarray(co, dtype=np.float64).ravel())
    o.data.update()


def twins(co, tol=1e-6):
    """A group number per vertex, the same for vertices at the same place (a Tripo model comes in with its
    vertices split along its UV seams, and a seam opens if one of a pair moves without the other)."""
    _, grp = np.unique(np.round(np.asarray(co) / tol).astype(np.int64), axis=0, return_inverse=True)
    return grp.ravel()


def with_twins(idx, grp):
    """Vertex indices idx and every vertex at the same place as one of them."""
    return np.nonzero(np.isin(grp, np.unique(grp[np.asarray(idx, dtype=np.int64)])))[0]


def tris(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


def mesh_obj(name, verts, faces, mats=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    ob = bpy.data.objects.new(name, me)
    link(ob)
    for m in mats or []:
        me.materials.append(m)
    return ob


BOX_F = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def box_verts(mn, mx):
    x0, y0, z0 = mn
    x1, y1, z1 = mx
    return [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]


def box(name, mn, mx, mat=None, tile=None):
    ob = mesh_obj(name, box_verts(mn, mx), BOX_F, [mat] if mat else None)
    if mat is not None:
        box_uv(ob, tile or 1.0)
    return ob


def obox(name, center, size, R, mat=None, tile=None):
    """Oriented box: size along the local axes, rotated by the 3x3 matrix R, then moved to center."""
    sx, sy, sz = [s / 2 for s in size]
    ob = mesh_obj(name, box_verts((-sx, -sy, -sz), (sx, sy, sz)), BOX_F, [mat] if mat else None)
    if mat is not None:
        box_uv(ob, tile or 1.0)
    ob.data.transform(Matrix.Translation(center) @ R.to_4x4())
    return ob


def cylinder(name, p0, p1, r, segs=24, mat=None, caps=True, smooth=True, tile=None, u_tile=None):
    """Closed cylinder from p0 to p1. UVs: U around (scaled to metres / tile), V along."""
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    L = d.length
    z = d.normalized()
    x = z.orthogonal().normalized()
    y = z.cross(x)
    verts, faces, uvs = [], [], []
    for k in range(2):
        for i in range(segs):
            a = 2 * math.pi * i / segs
            verts.append(p0 + d * k + (x * math.cos(a) + y * math.sin(a)) * r)
    for i in range(segs):
        j = (i + 1) % segs
        faces.append((i, j, segs + j, segs + i))
    if caps:
        faces.append(tuple(range(segs - 1, -1, -1)))
        faces.append(tuple(range(segs, 2 * segs)))
    ob = mesh_obj(name, verts, faces, [mat] if mat else None)
    me = ob.data
    if smooth:
        for p in me.polygons:
            p.use_smooth = len(p.vertices) == 4
    if mat is not None:
        t = tile or 1.0
        circ = 2 * math.pi * r
        uvl = me.uv_layers.new(name="UVMap").data
        for p in me.polygons:
            for li in p.loop_indices:
                vi = me.loops[li].vertex_index
                i, k = vi % segs, vi // segs
                if len(p.vertices) == 4:
                    # side: unwrap; the last column wraps to 1
                    ii = i
                    if i == 0 and any(me.loops[l2].vertex_index % segs == segs - 1 for l2 in p.loop_indices):
                        ii = segs
                    uvl[li].uv = (ii / segs * circ / t, k * L / t)
                else:
                    a = 2 * math.pi * i / segs
                    uvl[li].uv = (0.5 + math.cos(a) * r / t, 0.5 + math.sin(a) * r / t)
    return ob


def box_uv(ob, tile=1.0, offset=(0.0, 0.0)):
    """World-axis box projection (metres / tile)."""
    me = ob.data
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active.data
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        if ax == 2:
            ua, va, sg = 0, 1, 1.0 if n[2] > 0 else -1.0
        elif ax == 0:
            ua, va, sg = 1, 2, 1.0 if n[0] > 0 else -1.0
        else:
            ua, va, sg = 0, 2, -1.0 if n[1] > 0 else 1.0
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (sg * co[ua] / tile + offset[0], co[va] / tile + offset[1])


def convex_hull(name, points):
    bm = bmesh.new()
    for p in points:
        bm.verts.new(Vector(p))
    res = bmesh.ops.convex_hull(bm, input=bm.verts[:], use_existing_faces=False)
    # drop interior points the hull did not use
    unused = [v for v in res.get("geom_unused", []) if isinstance(v, bmesh.types.BMVert)]
    if unused:
        bmesh.ops.delete(bm, geom=unused, context="VERTS")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    link(ob)
    return ob


def join(objs, name):
    objs = [o for o in objs if o is not None]
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def remove(ob):
    me = ob.data if ob.type == "MESH" else None
    bpy.data.objects.remove(ob, do_unlink=True)
    if me is not None and me.users == 0:
        bpy.data.meshes.remove(me)


# ------------------------------------------------------------------ materials

def _img(path, noncolor=False):
    im = bpy.data.images.load(path, check_existing=True)
    if noncolor:
        im.colorspace_settings.name = "Non-Color"
    return im


def pbr_mat(name, base, mr=None, normal=None, normal_strength=1.0, tint=None, rough=None, metal=None, ao=None):
    """glTF-style material: base colour image (sRGB), metallic-roughness image (G = roughness, B = metal),
    OpenGL normal map. tint multiplies the base colour (exported as baseColorFactor)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    td = nt.nodes.new("ShaderNodeTexImage")
    td.image = _img(base)
    if tint:
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        [s for s in mix.inputs if s.name == "Factor" and s.type == "VALUE"][0].default_value = 1.0
        a_in = [s for s in mix.inputs if s.name == "A" and s.type == "RGBA"][0]
        b_in = [s for s in mix.inputs if s.name == "B" and s.type == "RGBA"][0]
        nt.links.new(td.outputs["Color"], a_in)
        b_in.default_value = (*tint, 1.0)
        nt.links.new([s for s in mix.outputs if s.name == "Result" and s.type == "RGBA"][0], b.inputs["Base Color"])
    else:
        nt.links.new(td.outputs["Color"], b.inputs["Base Color"])
    if mr:
        ta = nt.nodes.new("ShaderNodeTexImage")
        ta.image = _img(mr, True)
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(ta.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], b.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], b.inputs["Metallic"])
    else:
        b.inputs["Roughness"].default_value = 0.6 if rough is None else rough
        b.inputs["Metallic"].default_value = 0.0 if metal is None else metal
    if normal:
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = _img(normal, True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    return m


def flat_mat(name, rgb, rough=0.6, metal=0.0, alpha=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if alpha is not None:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    return m


def tex_set(tex_id):
    """The shared texture files made by textures.py (tex.brass, tex.wood)."""
    return dict(base=os.path.join(TEX, f"{tex_id}_basecolor.png"), mr=os.path.join(TEX, f"{tex_id}_metallic-roughness.png"),
                normal=os.path.join(TEX, f"{tex_id}_normal.png"))


def shared_mat(tex_id, name=None):
    s = tex_set(tex_id)
    return pbr_mat(name or tex_id, s["base"], s["mr"], s["normal"])


# ------------------------------------------------------------------ Tripo sources

def tripo_low(prop):
    d = os.path.join(TRIPO, prop, "low", "tripo-out")
    sub = sorted(x for x in os.listdir(d) if os.path.isdir(os.path.join(d, x)))
    assert len(sub) == 1, (prop, sub)
    return os.path.join(d, sub[0], "model.glb")


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def import_tripo(prop, name):
    """The Tripo low model as one mesh object with its transforms applied (Blender axes, as imported)."""
    new = import_glb(tripo_low(prop))
    meshes = [o for o in new if o.type == "MESH"]
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.data.transform(mw)
        o.matrix_world = Matrix.Identity(4)
    for o in new:
        if o.type != "MESH":
            bpy.data.objects.remove(o)
    ob = join(meshes, name)
    return ob


def shrink_textures(objs, size, tag):
    """Scale every image the objects use to size x size and reload it from a file in WORK, keeping its
    format (JPEG stays JPEG, PNG stays PNG), so the exporter embeds those files as they are."""
    os.makedirs(WORK, exist_ok=True)
    done = {}
    info = []
    for o in objs:
        for m in o.data.materials:
            if not m or not m.use_nodes:
                continue
            for n in m.node_tree.nodes:
                if n.type != "TEX_IMAGE" or not n.image:
                    continue
                im = n.image
                if im.name in done:
                    n.image = done[im.name]
                    continue
                cs = im.colorspace_settings.name
                fmt = "JPEG" if im.file_format == "JPEG" else "PNG"
                ext = "jpg" if fmt == "JPEG" else "png"
                w0 = tuple(im.size)
                if max(im.size) > size:
                    im.scale(size, size)
                role = _image_role(m, n)
                fn = os.path.join(WORK, f"{tag}_{role}.{ext}")
                # Image.save writes the pixels as they are (save_render would put colour data through the view
                # transform); PNG stays lossless, JPEG at quality 90
                im.filepath_raw = fn
                im.file_format = fmt
                im.save(filepath=fn, quality=90)
                new = bpy.data.images.load(fn)
                new.colorspace_settings.name = cs
                new.name = f"{tag}_{role}"
                n.image = new
                done[im.name] = new
                info.append({"role": role, "from": list(w0), "to": list(new.size), "format": fmt})
    for im in list(bpy.data.images):
        if im.users == 0:
            bpy.data.images.remove(im)
    return info


def _image_role(mat, node):
    """basecolor, metallic-roughness, normal or occlusion: follow the node's links to the BSDF."""
    seen = set()
    stack = [node]
    while stack:
        nd = stack.pop()
        for out in nd.outputs:
            for lk in out.links:
                to = lk.to_node
                if to.type == "BSDF_PRINCIPLED":
                    s = lk.to_socket.name
                    return {"Base Color": "basecolor", "Roughness": "metallic-roughness", "Metallic": "metallic-roughness",
                            "Normal": "normal"}.get(s, s.lower().replace(" ", "-"))
                if to.type == "NORMAL_MAP":
                    return "normal"
                if to.name not in seen:
                    seen.add(to.name)
                    stack.append(to)
    return "image"


# ------------------------------------------------------------------ nodes for the glTF scene

def root(name, extras=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "PLAIN_AXES"
    link(e)
    for k, v in (extras or {}).items():
        e[k] = v
    return e


def marker(name, loc, parent, rot=None, extras=None, size=0.15):
    """Empty node at loc (Blender axes, in the parent's frame); rot is a 3x3 matrix or None."""
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "ARROWS"
    e.empty_display_size = size
    link(e)
    M = Matrix.Translation(Vector(loc))
    if rot is not None:
        M = M @ rot.to_4x4()
    e.parent = parent
    e.matrix_parent_inverse = Matrix.Identity(4)
    e.matrix_basis = M
    for k, v in (extras or {}).items():
        e[k] = v
    assert e.name == name, (e.name, name)
    return e


def parent_keep(ob, parent):
    mw = ob.matrix_world.copy()
    ob.parent = parent
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.matrix_world = mw
    return ob


def collision(ob, name, parent):
    """Turn a mesh object into a collision node: no materials, hidden in renders, checked closed."""
    assert name.endswith(".collision"), name
    ob.name = name
    ob.data.name = name
    ob.data.materials.clear()
    if ob.data.uv_layers:
        for l in list(ob.data.uv_layers):
            ob.data.uv_layers.remove(l)
    ob.hide_render = True
    ob.display_type = "WIRE"
    parent_keep(ob, parent)
    rep = closed_report(ob)
    assert rep["closed"], (name, rep)
    assert ob.name == name, (ob.name, name)
    return ob


def closed_report(ob):
    """Closed = every edge has exactly two faces, the winding agrees across every edge, the volume is positive."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    bad_edges = sum(1 for e in bm.edges if len(e.link_faces) != 2)
    inconsistent = 0
    for e in bm.edges:
        if len(e.link_faces) == 2:
            f0, f1 = e.link_faces
            l0 = [l for l in f0.loops if l.edge == e][0]
            l1 = [l for l in f1.loops if l.edge == e][0]
            if l0.vert == l1.vert:
                inconsistent += 1
    vol = bm.calc_volume(signed=True)
    # shells
    bm.verts.ensure_lookup_table()
    seen = set()
    shells = 0
    for v in bm.verts:
        if v.index in seen:
            continue
        shells += 1
        stack = [v]
        seen.add(v.index)
        while stack:
            a = stack.pop()
            for e in a.link_edges:
                b = e.other_vert(a)
                if b.index not in seen:
                    seen.add(b.index)
                    stack.append(b)
    nf = len(bm.faces)
    bm.free()
    return {"closed": bad_edges == 0 and inconsistent == 0 and vol > 0, "open_or_shared_edges": bad_edges,
            "flipped_edges": inconsistent, "volume_m3": round(vol, 6), "shells": shells, "faces": nf}


def collision_box(name, mn, mx, parent):
    """One closed box collision node (each convex piece its own node, so engines that make a convex hull per
    node get the right shapes)."""
    return collision(box(name, tuple(mn), tuple(mx)), name, parent)


# ------------------------------------------------------------------ ray casts over a mesh

class Rays:
    """BVH over a mesh object's triangles (object space = world space here, transforms are applied first).
    hit(origin, direction) -> (location, normal, triangle index, distance) or None; uv(tri, loc) -> the UV there."""

    def __init__(self, ob):
        from mathutils.bvhtree import BVHTree
        me = ob.data
        me.calc_loop_triangles()
        self.co = coords(ob)
        self.tris = np.array([t.vertices[:] for t in me.loop_triangles], dtype=np.int64)
        self.loops = np.array([t.loops[:] for t in me.loop_triangles], dtype=np.int64)
        self.bvh = BVHTree.FromPolygons([tuple(v) for v in self.co], [tuple(t) for t in self.tris])
        self.uvs = None
        if me.uv_layers:
            a = np.empty(len(me.loops) * 2)
            me.uv_layers.active.data.foreach_get("uv", a)
            self.uvs = a.reshape(-1, 2)

    def hit(self, origin, direction):
        loc, nrm, idx, dist = self.bvh.ray_cast(Vector(origin), Vector(direction))
        return None if loc is None else (np.array(loc), np.array(nrm), idx, dist)

    def uv(self, idx, loc):
        a, b, c = self.co[self.tris[idx]]
        v0, v1, v2 = b - a, c - a, np.asarray(loc) - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        w1 = (d11 * d20 - d01 * d21) / den
        w2 = (d00 * d21 - d01 * d20) / den
        w0 = 1 - w1 - w2
        t = self.uvs[self.loops[idx]]
        return w0 * t[0] + w1 * t[1] + w2 * t[2]


def image_array(im):
    """An image's pixels as an (h, w, 4) float array (rows from the bottom, as Blender stores them)."""
    a = np.empty(im.size[0] * im.size[1] * 4, dtype=np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(im.size[1], im.size[0], 4)


def sample(arr, uv):
    h, w = arr.shape[:2]
    x = int(np.clip((uv[0] % 1.0) * w, 0, w - 1))
    y = int(np.clip((uv[1] % 1.0) * h, 0, h - 1))
    return arr[y, x]


def srgb_to_linear(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def base_image(ob):
    """The base colour image of an object's first material."""
    m = ob.data.materials[0]
    for n in m.node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image and _image_role(m, n) == "basecolor":
            return n.image
    return None


def tinted_wood(tag, target_lin, src="weathered_brown_planks"):
    """A Poly Haven wood set (textures/polyhaven) with its base colour lifted or lowered to a target colour
    (linear RGB): its colours, linear, times target / their mean, back to sRGB, saved as WORK/<tag>_basecolor.jpg.
    (A colour factor can only darken, and these planks are darker than the Tripo woods they sit beside.)
    Returns (base colour path, AO-roughness-metal path, OpenGL normal path, gain)."""
    planks = os.path.join(POLYHAVEN, src, src + "_%s_1k.jpg")
    pim = bpy.data.images.load(planks % "diff")
    pa = image_array(pim)
    mean = srgb_to_linear(pa[..., :3].reshape(-1, 3)).mean(0)
    gain = np.asarray(target_lin, dtype=np.float64) / mean
    lin = np.clip(srgb_to_linear(pa[..., :3]) * gain, 0.0, 1.0)
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
    tim = bpy.data.images.new(tag + "_basecolor", pim.size[0], pim.size[1], float_buffer=False)
    tim.pixels.foreach_set(np.concatenate([srgb, pa[..., 3:]], -1).astype(np.float32).ravel())
    tim.update()
    os.makedirs(WORK, exist_ok=True)
    path = os.path.join(WORK, tag + "_basecolor.jpg")
    tim.filepath_raw = path
    tim.file_format = "JPEG"
    tim.save(filepath=path, quality=90)
    bpy.data.images.remove(tim)
    bpy.data.images.remove(pim)
    return path, planks % "arm", planks % "nor_gl", gain


def beam_uv(ob, axis, tile=1.0, offset=(0.0, 0.0)):
    """UVs for a beam along a world axis (0, 1 or 2), in metres / tile: on its long faces u runs along the beam
    (so a planks texture's grain follows it) and v across the face; on its end faces, the two other axes."""
    me = ob.data
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active.data
    for p in me.polygons:
        n = p.normal
        nax = max(range(3), key=lambda i: abs(n[i]))
        others = [i for i in range(3) if i != nax]
        ua, va = (others if nax == axis else (axis, [i for i in others if i != axis][0]))
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (co[ua] / tile + offset[0], co[va] / tile + offset[1])


# ------------------------------------------------------------------ export and save

def hierarchy(rootob):
    out = [rootob]
    for c in rootob.children_recursive:
        out.append(c)
    return out


def export_glb(path, rootob):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    objs = hierarchy(rootob)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                              export_extras=True, export_image_format="AUTO", export_jpeg_quality=90, export_image_quality=90,
                              export_materials="EXPORT", export_cameras=False, export_lights=False, export_animations=False,
                              export_draco_mesh_compression_enable=False, export_meshopt_compression_enable=False,
                              export_tangents=False, export_texcoords=True, export_normals=True)
    return path


def save_blend(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    try:
        bpy.ops.file.pack_all()
    except RuntimeError:
        pass
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=False)


def dump(obj, path):
    with open(path, "w") as f:
        json.dump(obj, f, indent=1)
