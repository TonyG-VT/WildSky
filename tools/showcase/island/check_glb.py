# check_glb.py: reads an island .glb back into an empty Blender and proves what a game would get: objects, triangles,
# bounds (in the layout's frame after import: Blender X east, Y north, Z up), vertex colours, and one picture drawn
# from the vertex colours alone.   blender.sh -b --python check_glb.py -- FILE.glb OUT.png
import bpy, sys, json, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=argv[0])
tris = 0; lo = Vector((1e9, 1e9, 1e9)); hi = Vector((-1e9, -1e9, -1e9)); nocol = []; names = {}
for ob in bpy.context.scene.objects:
    if ob.type != 'MESH':
        continue
    me = ob.data
    t = sum(len(p.vertices) - 2 for p in me.polygons); tris += t
    names[ob.name.split('.')[0]] = names.get(ob.name.split('.')[0], 0) + t
    for c in ob.bound_box:
        w = ob.matrix_world @ Vector(c)
        lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    if not len(me.color_attributes):
        nocol.append(ob.name)
    m = bpy.data.materials.new('vc'); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = me.color_attributes[0].name if len(me.color_attributes) else 'Col'
    nt.links.new(a.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 0.9
    me.materials.clear(); me.materials.append(m)
print('GLB CHECK', json.dumps({'triangles': tris, 'by_object': names, 'lo': [round(v, 2) for v in lo], 'hi': [round(v, 2) for v in hi], 'meshes_without_colour': nocol}))
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x = 1920; sc.render.resolution_y = 1080
w = bpy.data.worlds.new('w'); w.use_nodes = True; sc.world = w; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.65, 0.85, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
L = bpy.data.lights.new('s', 'SUN'); L.energy = 4.0; so = bpy.data.objects.new('s', L); sc.collection.objects.link(so)
so.rotation_euler = (-Vector((0.6, -0.45, 0.6)).normalized()).to_track_quat('-Z', 'Y').to_euler()
cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); sc.collection.objects.link(cam); sc.camera = cam
cd.lens = 32; cd.clip_end = 3000
cam.location = (95, -175, 95); cam.rotation_euler = (Vector((-45, 0, -12)) - Vector(cam.location)).to_track_quat('-Z', 'Y').to_euler()
sc.render.filepath = argv[1]; bpy.ops.render.render(write_still=True)
