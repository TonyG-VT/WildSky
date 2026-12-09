"""i01_bodies.py: measure the bundle's stylized bodies (read only, libraries.load, nothing saved)."""
import bpy, sys
p = sys.argv[sys.argv.index('--')+1]
want = [l for l in sys.argv[sys.argv.index('--')+2:]]
with bpy.data.libraries.load(p, link=False) as (src, dst):
    dst.objects = [n for n in src.objects if any(n.startswith(w) for w in want)]
for o in dst.objects:
    if o is None: continue
    bpy.context.scene.collection.objects.link(o)
bpy.context.view_layer.update()
for o in dst.objects:
    if o is None or o.type != 'MESH': 
        if o is not None: print('NONMESH', o.name, o.type, o.parent.name if o.parent else None)
        continue
    me = o.data
    import mathutils
    ws = [o.matrix_world @ v.co for v in me.vertices]
    zs = [w.z for w in ws]; xs=[w.x for w in ws]; ys=[w.y for w in ws]
    sk = [k.name for k in me.shape_keys.key_blocks] if me.shape_keys else []
    print('MESH', o.name, 'v', len(me.vertices), 'f', len(me.polygons), 'z', round(min(zs),4), round(max(zs),4), 'x', round(min(xs),4), round(max(xs),4), 'y', round(min(ys),4), round(max(ys),4),
          'mods', [m.type for m in o.modifiers], 'uv', [u.name for u in me.uv_layers], 'sk', sk[:8], 'parent', o.parent.name if o.parent else None, 'mats', [m.name for m in me.materials if m])
