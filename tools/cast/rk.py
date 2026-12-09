"""rk.py: the render kit shared by this folder's step and check scripts (Blender side).

Clay pictures with Blender's Workbench engine from orthographic cameras, an optional wire overlay that shows the
loops, and small helpers to read a mesh into numpy and back. Import it from a step script after putting this
folder on sys.path (every step does: sys.path.insert(0, os.path.dirname(__file__))).
"""
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix

CLAY = (0.62, 0.62, 0.62, 1.0)
WIRE = (0.08, 0.08, 0.10, 1.0)


def empty_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


ENGINE = os.environ.get('RK_ENGINE', 'CYCLES')   # 'WORKBENCH' when the Mac's GPU takes background renders


def _clay_material(rgba, name):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes.get('Principled BSDF')
        b.inputs['Base Color'].default_value = rgba
        b.inputs['Roughness'].default_value = 0.65
        if 'Specular IOR Level' in b.inputs:
            b.inputs['Specular IOR Level'].default_value = 0.25
    m.diffuse_color = rgba
    return m


def cycles_materials():
    """Cycles has no object colours: give every visible mesh a clay material in its object colour."""
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or o.hide_render:
            continue
        rgba = tuple(o.color)
        key = 'clay_%02x%02x%02x' % tuple(int(255 * c) for c in rgba[:3])
        m = _clay_material(rgba, key)
        o.data.materials.clear(); o.data.materials.append(m)
        for p in o.data.polygons:
            p.material_index = 0


def clay_setup(size=1024, transparent=False, bg=(0.86, 0.86, 0.86), cavity=True, color_type='OBJECT',
               light='STUDIO', aa='8', samples=24):
    sc = bpy.context.scene
    if ENGINE == 'CYCLES':
        sc.render.engine = 'CYCLES'
        sc.cycles.device = 'CPU'
        sc.cycles.samples = samples
        sc.cycles.use_adaptive_sampling = True
        sc.cycles.use_denoising = True
        sc.cycles.max_bounces = 3
        sc.cycles.diffuse_bounces = 2
        if isinstance(size, (tuple, list)):
            sc.render.resolution_x, sc.render.resolution_y = size
        else:
            sc.render.resolution_x = sc.render.resolution_y = size
        sc.render.resolution_percentage = 100
        sc.render.film_transparent = transparent
        sc.render.image_settings.file_format = 'PNG'
        sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
        sc.view_settings.view_transform = 'Standard'
        if sc.world is None:
            sc.world = bpy.data.worlds.new('w')
        sc.world.use_nodes = True
        bgn = sc.world.node_tree.nodes.get('Background')
        bgn.inputs['Color'].default_value = (bg[0], bg[1], bg[2], 1.0)
        bgn.inputs['Strength'].default_value = 0.35
        if 'rk_key' not in bpy.data.objects:
            for nm, rot, en in (('rk_key', (0.9, 0.0, -0.6), 1.5), ('rk_fill', (1.2, 0.0, 2.4), 0.45)):
                ld = bpy.data.lights.new(nm, 'SUN'); ld.energy = en; ld.angle = 0.35
                lo = bpy.data.objects.new(nm, ld); lo.rotation_euler = rot
                sc.collection.objects.link(lo)
        bpy.app.handlers.render_pre.clear()
        bpy.app.handlers.render_pre.append(lambda *a: cycles_materials())
        return sc
    sc.render.engine = 'BLENDER_WORKBENCH'
    if isinstance(size, (tuple, list)):
        sc.render.resolution_x, sc.render.resolution_y = size
    else:
        sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = transparent
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    sc.display.render_aa = aa
    sh = sc.display.shading
    sh.light = light
    sh.color_type = color_type
    sh.single_color = CLAY[:3]
    sh.show_cavity = cavity
    sh.cavity_type = 'BOTH' if cavity else 'WORLD'
    sh.show_object_outline = False
    sh.show_specular_highlight = False
    if sc.world is None:
        sc.world = bpy.data.worlds.new('w')
    sc.world.color = bg
    sc.view_settings.view_transform = 'Standard'
    return sc


def ortho_camera(name='cam'):
    sc = bpy.context.scene
    cam = bpy.data.objects.get(name)
    if cam is None:
        cd = bpy.data.cameras.new(name)
        cd.type = 'ORTHO'
        cam = bpy.data.objects.new(name, cd)
        sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.clip_start = 0.001
    cam.data.clip_end = 100.0
    return cam


def persp_camera(name='pcam', lens=50):
    sc = bpy.context.scene
    cam = bpy.data.objects.get(name)
    if cam is None:
        cd = bpy.data.cameras.new(name)
        cd.type = 'PERSP'
        cam = bpy.data.objects.new(name, cd)
        sc.collection.objects.link(cam)
    cam.data.lens = lens
    cam.data.clip_start = 0.01
    cam.data.clip_end = 100.0
    sc.camera = cam
    return cam


def aim(cam, target, direction, dist=5.0, up=(0, 0, 1)):
    """Put cam on the line through target along -direction (it looks along direction), rolled so `up` is up."""
    d = Vector(direction).normalized()
    cam.location = Vector(target) - d * dist
    q = d.to_track_quat('-Z', 'Y')
    cam.rotation_euler = q.to_euler()
    # roll so that world up projects to the picture's up
    bpy.context.view_layer.update()
    upv = Vector(up)
    cam_up = cam.matrix_world.to_3x3() @ Vector((0, 1, 0))
    want = (upv - d * upv.dot(d))
    if want.length > 1e-6:
        want.normalize()
        ang = cam_up.angle(want)
        cross = cam_up.cross(want)
        if cross.dot(d) > 0:
            ang = -ang
        cam.rotation_euler.rotate_axis('Z', ang)
        bpy.context.view_layer.update()


def render(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def set_color(obj, rgba):
    obj.color = rgba


def wire_overlay(obj, thickness=0.0006, color=WIRE, name=None):
    """A copy of obj drawn as thin dark wires just outside its surface (Workbench, object colours)."""
    w = obj.copy()
    w.data = obj.data.copy()
    w.name = name or (obj.name + '_wire')
    bpy.context.scene.collection.objects.link(w)
    for m in list(w.modifiers):
        if m.type not in ('MIRROR',):
            w.modifiers.remove(m)
    disp = w.modifiers.new('push', 'DISPLACE')
    disp.strength = thickness * 0.8
    disp.mid_level = 0.0
    wf = w.modifiers.new('wire', 'WIREFRAME')
    wf.thickness = thickness
    wf.use_even_offset = True
    wf.use_relative_offset = False
    wf.use_replace = True
    w.color = color
    return w


def mesh_arrays(obj, world=True, evaluated=False):
    """Vertices (N,3) and faces as a list of index tuples."""
    if evaluated:
        dg = bpy.context.evaluated_depsgraph_get()
        oe = obj.evaluated_get(dg)
        me = oe.to_mesh()
    else:
        me = obj.data
    co = np.empty(len(me.vertices) * 3, dtype=np.float64)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    if world:
        M = np.array(obj.matrix_world)
        co = co @ M[:3, :3].T + M[:3, 3]
    faces = [tuple(p.vertices) for p in me.polygons]
    if evaluated:
        obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh_clear()
    return co, faces


def new_mesh_object(name, co, faces, collection=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, c)) for c in co], [], [tuple(f) for f in faces])
    me.update()
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    return ob


def set_coords(obj, co):
    me = obj.data
    me.vertices.foreach_set('co', np.asarray(co, dtype=np.float32).ravel())
    me.update()
