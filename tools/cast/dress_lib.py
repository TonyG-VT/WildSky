"""dress_lib.py: the Blender side of the clothes, hair, hats and gear (glib.py makes the shapes). Import from a dress
script running in the studio Blender. Objects get exact names, one material each (or a lining on the inside), smooth
shading, and their own record of where their points came from (an int attribute 'src' = body point, -1 for none)."""
import bpy, bmesh, json, os
import numpy as np


def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def material(name, hexcol, rough=0.85, metal=0.0, sheen=0.0, spec=0.35):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    c = srgb(hexcol)
    b.inputs['Base Color'].default_value = (*c, 1.0)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if 'Specular IOR Level' in b.inputs:
        b.inputs['Specular IOR Level'].default_value = spec
    if sheen and 'Sheen Weight' in b.inputs:
        b.inputs['Sheen Weight'].default_value = sheen
    m.diffuse_color = (*c, 1.0)
    m['hex'] = hexcol
    return m


def body_arrays(body):
    me = body.data
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    M = np.array(body.matrix_world)
    co = co @ M[:3, :3].T + M[:3, 3]
    faces = [tuple(p.vertices) for p in me.polygons]
    reg = np.zeros(len(faces), int)
    if 'region' in me.attributes:
        me.attributes['region'].data.foreach_get('value', reg)
    return co, faces, reg


def make(name, V, F, mats, src=None, smooth=True, coll=None, mat_index=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in V], [], [tuple(int(i) for i in f) for f in F])
    me.validate(clean_customdata=False)
    me.update()
    ob = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(ob)
    for m in (mats if isinstance(mats, (list, tuple)) else [mats]):
        me.materials.append(m)
    if mat_index is not None and len(mat_index) == len(me.polygons):
        me.polygons.foreach_set('material_index', np.asarray(mat_index, np.int32))
    for p in me.polygons:
        p.use_smooth = smooth
    a = me.attributes.new('src', 'INT', 'POINT')
    s = np.full(len(me.vertices), -1, np.int32) if src is None else np.asarray(src, np.int32)
    if len(s) == len(me.vertices):
        a.data.foreach_set('value', s)
    return ob


def apply_mods(ob):
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.scene.objects:
        o.select_set(o is ob)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def solidify(ob, thickness, offset=1.0, rim=True, inner_mat=None, even=False):
    """Thickness outward (offset 1: the given surface is the inside). inner_mat: a lining material for the inside."""
    m = ob.modifiers.new('solid', 'SOLIDIFY')
    m.thickness = thickness; m.offset = offset; m.use_rim = rim; m.use_even_offset = even
    m.use_quality_normals = True
    m.thickness_clamp = 1.0
    if inner_mat is not None:
        if inner_mat.name not in [x.name for x in ob.data.materials]:
            ob.data.materials.append(inner_mat)
        m.material_offset = len(ob.data.materials) - 1
        m.material_offset_rim = 0
    apply_mods(ob)
    return ob


def subdivide(ob, levels=1):
    m = ob.modifiers.new('sub', 'SUBSURF'); m.levels = levels; m.render_levels = levels
    m.quality = 3
    apply_mods(ob)
    return ob


def shade_smooth_by_angle(ob, deg=40):
    me = ob.data
    for p in me.polygons:
        p.use_smooth = True
    try:
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.shade_smooth_by_angle(angle=np.radians(deg))
    except Exception:
        pass


def tag(ob, **kw):
    for k, v in kw.items():
        ob[k] = v
