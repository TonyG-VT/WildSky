"""Shared helpers for the bakery prototypes (run inside Blender 5.2, headless).

Units are metres, Blender Z up (the glTF exporter turns it into +Y up).

M1 copy (tools/art/m1/props/bakery/, 2026-11-06), changed from ~/Code/nerdy-games/.helpers/bld-proto/proto/scripts/:
  - TEX is the M1 props' copy of the Poly Haven sets (art/3d/m1/props/textures/polyhaven), WORK is the M1 props'
    work folder (M1_PROPS_WORK, or a folder in the temporary folder), EXPORT is art/3d/m1/props/bakery;
  - pbr_mat opens each map by its exact file name (<set>_<map>_1k.jpg), so the grey copy of a colour map that
    sits beside it is never picked by mistake, and takes an optional other colour map (diff=...).
"""
import json
import math
import os
import sys
import time

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", "..", ".."))       # the aetherwild working copy
ROOT = os.path.join(REPO, "art", "3d", "m1", "props")
TEX = os.path.join(ROOT, "textures", "polyhaven")
WORK = os.path.join(os.environ.get("M1_PROPS_WORK") or os.path.join(os.environ.get("TMPDIR", "/tmp"), "m1-props-work"), "bakery")
EXPORT = os.path.join(ROOT, "bakery")
RENDERS = os.path.join(EXPORT, "renders")


def args():
    a = sys.argv
    return a[a.index("--") + 1:] if "--" in a else []


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def coll(name, parent=None):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(c)
    return c


_ACTIVE = {"col": None}


def set_coll(c):
    _ACTIVE["col"] = c


def link(ob, col=None):
    col = col or _ACTIVE["col"] or bpy.context.scene.collection
    for c in list(ob.users_collection):
        c.objects.unlink(ob)
    col.objects.link(ob)
    return ob


def dump(obj, path):
    with open(path, "w") as f:
        json.dump(obj, f, indent=1, default=lambda x: float(x) if hasattr(x, "__float__") else str(x))


# ------------------------------------------------------------------ materials

def _sock(node, name, typ, out=False):
    socks = node.outputs if out else node.inputs
    for s in socks:
        if s.name == name and s.type == typ:
            return s
    for s in socks:
        if s.type == typ:
            return s
    raise KeyError(name)


def _img(path, noncolor=False):
    im = bpy.data.images.load(path, check_existing=True)
    if noncolor:
        im.colorspace_settings.name = "Non-Color"
    return im


def pbr_mat(name, tex, tile_m, tint=None, normal_strength=1.0, rough_add=None, cull=True, diff=None):
    """Poly Haven material: diffuse (optionally multiplied by a tint, exported as baseColorFactor),
    ARM map used as glTF metallicRoughness (G = roughness, B = metal), OpenGL normal map.
    M1: each map by its exact name; diff names another colour map in the set's folder (its file name)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    d = os.path.join(TEX, tex)

    def f(key):
        p = os.path.join(d, diff if (key == "diff" and diff) else f"{tex}_{key}_1k.jpg")
        assert os.path.exists(p), p
        return p

    td = nt.nodes.new("ShaderNodeTexImage")
    td.image = _img(f("diff"))
    if tint:
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        _sock(mix, "Factor", "VALUE").default_value = 1.0
        a_in = [s for s in mix.inputs if s.name == "A" and s.type == "RGBA"][0]
        b_in = [s for s in mix.inputs if s.name == "B" and s.type == "RGBA"][0]
        nt.links.new(td.outputs["Color"], a_in)
        b_in.default_value = (*tint, 1.0)
        nt.links.new(_sock(mix, "Result", "RGBA", out=True), b.inputs["Base Color"])
    else:
        nt.links.new(td.outputs["Color"], b.inputs["Base Color"])
    ta = nt.nodes.new("ShaderNodeTexImage")
    ta.image = _img(f("arm"), True)
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(ta.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], b.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], b.inputs["Metallic"])
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = _img(f("nor_gl"), True)
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = normal_strength
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    m["tile_m"] = tile_m
    m["source"] = f"Poly Haven {tex} (CC0), 1K" + (f", colour map {diff}" if diff else "")
    m.use_backface_culling = cull
    return m


def flat_mat(name, rgb, rough=0.7, metal=0.0, emit=None, alpha=None, cull=True):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit[0], 1.0)
        b.inputs["Emission Strength"].default_value = emit[1]
    if alpha is not None:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    m.use_backface_culling = cull
    m["tile_m"] = 1.0
    return m


# ------------------------------------------------------------------ UVs

def box_uv_mesh(me, M, tile, grain=None, offset=(0.0, 0.0)):
    """World-space box projection. grain: world axis (0,1,2) that U follows when it lies in the face."""
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active.data
    R = M.to_3x3()
    for p in me.polygons:
        n = R @ p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        a, b = [i for i in range(3) if i != ax]
        if ax == 2:
            u_ax, v_ax = 0, 1
        else:
            u_ax, v_ax = (a if a != 2 else b), 2
        if grain is not None and grain != ax and grain in (a, b) and grain != u_ax:
            u_ax, v_ax = grain, u_ax
        sgn = 1.0
        if ax != 2 and n[ax] < 0:
            sgn = -1.0
        for li in p.loop_indices:
            co = M @ me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (sgn * co[u_ax] / tile + offset[0], co[v_ax] / tile + offset[1])


def box_uv(ob, tile=None, grain=None, offset=(0.0, 0.0)):
    if tile is None:
        mats = [m for m in ob.data.materials if m]
        tile = mats[0].get("tile_m", 2.0) if mats else 2.0
    box_uv_mesh(ob.data, ob.matrix_world, tile, grain, offset)


def cyl_uv(ob, center, tile, axis=2):
    """Cylindrical projection around a vertical axis through center (world)."""
    me = ob.data
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active.data
    M = ob.matrix_world
    c = Vector(center)
    for p in me.polygons:
        us, vs = [], []
        for li in p.loop_indices:
            co = M @ me.vertices[me.loops[li].vertex_index].co - c
            ang = math.atan2(co.y, co.x)
            r = max(0.05, math.hypot(co.x, co.y))
            us.append((ang, r))
            vs.append(co.z / tile)
        angs = [u[0] for u in us]
        if max(angs) - min(angs) > math.pi:
            angs = [a + 2 * math.pi if a < 0 else a for a in angs]
        rr = sum(u[1] for u in us) / len(us)
        for k, li in enumerate(p.loop_indices):
            uv[li].uv = (angs[k] * rr / tile, vs[k])


# ------------------------------------------------------------------ mesh builders

def mesh_obj(name, verts, faces, mats=None, face_mat=None, col=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    ob = bpy.data.objects.new(name, me)
    link(ob, col)
    for m in (mats or []):
        me.materials.append(m)
    if face_mat:
        for i, p in enumerate(me.polygons):
            p.material_index = face_mat[i]
    return ob


BOX_F = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def box(name, mn, mx, mat=None, grain=None, tile=None, col=None, uv=True):
    x0, y0, z0 = mn
    x1, y1, z1 = mx
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    ob = mesh_obj(name, v, BOX_F, [mat] if mat else None, col=col)
    if uv and mat:
        box_uv(ob, tile, grain)
    return ob


def obox(name, center, size, rot=(0, 0, 0), mat=None, grain=0, tile=None, col=None, local_uv=True, uv_offset=(0, 0)):
    """Oriented box. UVs are box-projected in the box's own frame (no stretching on slopes), then rotated."""
    sx, sy, sz = [s / 2 for s in size]
    v = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz), (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    ob = mesh_obj(name, v, BOX_F, [mat] if mat else None, col=col)
    if mat:
        t = tile or mat.get("tile_m", 2.0)
        box_uv_mesh(ob.data, Matrix.Translation(center), t, grain, uv_offset)
    R = Matrix.Translation(center) @ rot_matrix(rot)
    ob.data.transform(R)
    ob.data.update()
    return ob


def rot_matrix(rot):
    from mathutils import Euler
    return Euler(rot, "XYZ").to_matrix().to_4x4()


def prism(name, outline, axis, a0, a1, mat=None, col=None, uv=True, tile=None, grain=None):
    """Closed prism: 2D outline (CCW, in the two world axes other than `axis`, in increasing order) from a0 to a1."""
    other = [i for i in range(3) if i != axis]
    n = len(outline)
    verts = []
    for a in (a0, a1):
        for p in outline:
            v = [0.0, 0.0, 0.0]
            v[axis] = a
            v[other[0]] = p[0]
            v[other[1]] = p[1]
            verts.append(v)
    faces = [list(range(n))[::-1], list(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append([i, j, n + j, n + i])
    ob = mesh_obj(name, verts, faces, [mat] if mat else None, col=col)
    fix_normals(ob)
    if uv and mat:
        box_uv(ob, tile, grain)
    return ob


def fix_normals(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()


def arch_outline(cx, w, h, base=0.0, n=12):
    """Round-headed arch outline in (u, v): width w, total height h, bottom at v=base, centred on u=cx. CCW."""
    r = w / 2
    spring = base + h - r
    pts = [(cx - r, base), (cx + r, base)]
    for i in range(n + 1):
        a = math.pi * i / n
        pts.append((cx + r * math.cos(a), spring + r * math.sin(a)))
    # remove duplicates of the springing points
    out = [pts[0], pts[1]]
    for p in pts[2:]:
        if (abs(p[0] - out[-1][0]) > 1e-6) or (abs(p[1] - out[-1][1]) > 1e-6):
            out.append(p)
    return out


def uvsphere(name, center, radii, segs=12, rings=8, mat=None, col=None, jitter=0.0, seed=0):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    import random
    rnd = random.Random(seed)
    for v in bm.verts:
        j = 1.0 + (rnd.uniform(-jitter, jitter) if jitter else 0.0)
        v.co = Vector((v.co.x * radii[0] * j, v.co.y * radii[1] * j, v.co.z * radii[2] * j)) + Vector(center)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    link(ob, col)
    if mat:
        me.materials.append(mat)
        box_uv(ob, mat.get("tile_m", 1.0))
    return ob


def cylinder(name, center, r, h, segs=16, mat=None, col=None, r_top=None, axis="Z", smooth=True, caps=True, uv="cyl"):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=segs, radius1=r,
                          radius2=(r if r_top is None else r_top), depth=h)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            if abs(p.normal.z) < 0.7:
                p.use_smooth = True
    R = Matrix.Identity(4)
    if axis == "X":
        R = Matrix.Rotation(math.pi / 2, 4, "Y")
    elif axis == "Y":
        R = Matrix.Rotation(math.pi / 2, 4, "X")
    me.transform(Matrix.Translation(center) @ R)
    ob = bpy.data.objects.new(name, me)
    link(ob, col)
    if mat:
        me.materials.append(mat)
        t = mat.get("tile_m", 1.0)
        if uv == "cyl" and axis == "Z":
            cyl_uv(ob, center, t)
        else:
            box_uv(ob, t)
    return ob


def boolean(target, cutter, op="DIFFERENCE", solver="MANIFOLD"):
    m = target.modifiers.new("b", "BOOLEAN")
    m.operation = op
    m.object = cutter
    m.solver = solver
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.modifier_apply(modifier=m.name)


def apply_mods(ob):
    bpy.context.view_layer.objects.active = ob
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def remove(ob):
    me = ob.data if ob.type == "MESH" else None
    bpy.data.objects.remove(ob, do_unlink=True)
    if me and me.users == 0:
        bpy.data.meshes.remove(me)


def join(objs, name):
    objs = [o for o in objs if o]
    if not objs:
        return None
    ctx = bpy.context
    for o in ctx.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    ctx.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = ctx.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def collider(name, mn, mx, col, parent=None):
    """Box collider named <name>-col (hidden in renders, exported in the GLB)."""
    ob = box(name + "-col", mn, mx, None, col=col, uv=False)
    ob.hide_render = True
    ob.display_type = "WIRE"
    ob["collision"] = "box"
    if parent:
        mw = ob.matrix_world.copy()
        ob.parent = parent
        ob.matrix_parent_inverse = parent.matrix_world.inverted()
    return ob


def ocollider(name, center, size, rot, col):
    ob = obox(name + "-col", center, size, rot, None, col=col)
    ob.hide_render = True
    ob.display_type = "WIRE"
    ob["collision"] = "box"
    return ob


def tris(objs):
    n = 0
    for o in objs:
        if o.type != "MESH":
            continue
        o.data.calc_loop_triangles()
        n += len(o.data.loop_triangles)
    return n


# ------------------------------------------------------------------ export

def export_glb(path, cols, variant="plain", jpeg_quality=85):
    """Export every object in the given collections (incl. hidden-in-render colliders) as one GLB."""
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    n = 0
    for c in cols:
        for o in c.all_objects:
            if o.type in ("MESH", "EMPTY"):
                o.hide_set(False)
                o.select_set(True)
                n += 1
    kw = dict(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
              export_image_format="JPEG", export_materials="EXPORT", export_cameras=False, export_lights=False,
              export_extras=True, export_jpeg_quality=jpeg_quality)
    if variant == "draco":
        kw.update(export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6)
    elif variant == "meshopt":
        kw.update(export_meshopt_compression_enable=True)
    t = time.time()
    bpy.ops.export_scene.gltf(**kw)
    return {"path": path, "objects_selected": n, "seconds": round(time.time() - t, 2), "MB": round(os.path.getsize(path) / 1e6, 3)}
