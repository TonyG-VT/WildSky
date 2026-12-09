"""p10_compare.py: our model's front (and side) view at the passed line-up's own scale, for a side-by-side with the
passed picture (look/4k/cast-people-4k.png at half size: 371.25 px a metre, the crop's top at 2.0557 m and bottom at
-0.0996 m). Workbench (fast), orthographic, flat studio light; object colours from each material's base colour.

  RK_ENGINE=WORKBENCH blender.sh -b --factory-startup FILE.blend --python p10_compare.py -- OUT_PREFIX WIDTH_PX [--hide PATTERN ...] [--pose CLIP:FRAME]
Writes OUT_PREFIX_front.png and OUT_PREFIX_side.png (800 px tall).
"""
import bpy, sys, os, math, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rk
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, WPX = argv[0], int(argv[1])
hide = [argv[i + 1] for i, a in enumerate(argv) if a == '--hide']
pose = argv[argv.index('--pose') + 1] if '--pose' in argv else None
sc = rk.clay_setup(size=(WPX, 800), bg=(0.94, 0.92, 0.88), cavity=True, color_type='MATERIAL', light='STUDIO')
sc.display.shading.studio_light = 'basic.sl' if 'basic.sl' in [l.name for l in bpy.context.preferences.studio_lights] else sc.display.shading.studio_light
for o in bpy.data.objects:
    if any(re.search(h, o.name) for h in hide):
        o.hide_render = True
for m in bpy.data.materials:
    if m.use_nodes and m.node_tree:
        b = m.node_tree.nodes.get('Principled BSDF')
        if b:
            c = b.inputs['Base Color'].default_value
            m.diffuse_color = (c[0], c[1], c[2], 1.0)
if pose:
    clip, fr = pose.split(':')
    arm = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
    act = bpy.data.actions.get(clip)
    if arm and act:
        arm.animation_data_create(); arm.animation_data.action = act
        sc.frame_set(int(fr))
cam = rk.ortho_camera()
H_TOP, H_BOT = 2.0557, -0.0996
cam.data.ortho_scale = (H_TOP - H_BOT)          # the taller side (800 px) spans this many metres
cz = 0.5 * (H_TOP + H_BOT)
rk.aim(cam, (0, 0, cz), (0, 1, 0), dist=6.0)     # looking along +Y at her front (she faces -Y)
rk.render(OUT + '_front.png')
rk.aim(cam, (0, 0, cz), (-1, 0, 0), dist=6.0)    # from her left side (+X), looking along -X
rk.render(OUT + '_side.png')
print('wrote', OUT)
