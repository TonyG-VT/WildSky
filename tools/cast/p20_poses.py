"""p20_poses.py: a sheet of poses from a keyed rig file (clip:frame each), Workbench, a three-quarter front view and a
side view each, for looking at how the clips and the skin hold up.
  RK_ENGINE=WORKBENCH blender.sh -b --factory-startup NAME_keyed.blend --python p20_poses.py -- OUT_DIR clip:frame ...
Writes OUT_DIR/pose_<clip>_<frame>_{q,s}.png (480x720)."""
import bpy, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rk
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]; os.makedirs(OUT, exist_ok=True)
sc = rk.clay_setup(size=(480, 720), bg=(0.94, 0.92, 0.88), cavity=True, color_type='MATERIAL', light='STUDIO')
for m in bpy.data.materials:
    if m.use_nodes and m.node_tree:
        b = m.node_tree.nodes.get('Principled BSDF')
        if b:
            c = b.inputs['Base Color'].default_value
            m.diffuse_color = (c[0], c[1], c[2], 1.0)
arm = bpy.data.objects['Armature']
ad = arm.animation_data or arm.animation_data_create()
for tr in ad.nla_tracks:
    tr.mute = True
cam = rk.persp_camera(lens=50)
H = max(o.dimensions.z for o in bpy.data.objects if o.type == 'MESH')
for spec in argv[1:]:
    clip, fr = spec.split(':')
    act = bpy.data.actions.get(clip)
    if act is None:
        print('no clip', clip); continue
    ad.action = act
    sc.frame_set(int(fr))
    bpy.context.view_layer.update()
    for tag, d in (('q', (0.55, 1.0, -0.12)), ('s', (-1.0, 0.0, -0.05))):
        rk.aim(cam, (0, 0, 0.88 * H / 1.7 + 0.1), d, dist=4.2)
        rk.render(os.path.join(OUT, f'pose_{clip}_{fr}_{tag}.png'))
print('done')
