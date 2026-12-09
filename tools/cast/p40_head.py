"""p40_head.py: the head from the front, three-quarter and behind (Workbench, material colours), at rest pose.
  RK_ENGINE=WORKBENCH blender.sh -b --disable-autoexec --offline-mode FILE.blend --python p40_head.py -- OUT_PREFIX"""
import bpy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rk
OUT = sys.argv[sys.argv.index('--') + 1]
sc = rk.clay_setup(size=(560, 560), bg=(0.94, 0.92, 0.88), cavity=True, color_type='MATERIAL', light='STUDIO')
for m in bpy.data.materials:
    if m.use_nodes and m.node_tree:
        b = m.node_tree.nodes.get('Principled BSDF')
        if b:
            c = b.inputs['Base Color'].default_value; m.diffuse_color = (c[0], c[1], c[2], 1.0)
arm = bpy.data.objects['Armature']
if arm.animation_data:
    arm.animation_data.action = None
    for tr in arm.animation_data.nla_tracks: tr.mute = True
e = arm.data.bones['L_Eye'].head_local
t = (0.0, float(e.y) + 0.03, float(e.z) + 0.01)
cam = rk.persp_camera(lens=70)
for tag, d in (('f', (0.0, 1.0, -0.05)), ('q', (0.75, 1.0, -0.08)), ('b', (-0.5, -1.0, -0.1))):
    rk.aim(cam, t, d, dist=0.95)
    rk.render(f'{OUT}_{tag}.png')
