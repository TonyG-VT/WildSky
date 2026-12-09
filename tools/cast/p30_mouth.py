"""p30_mouth.py: close-ups of a person's mouth on every mouth shape (Rhubarb's X and A-H) and the main expressions,
posed straight from her face set (faces.json: the keys' values and the Jaw's turn), drivers muted, Workbench.
  RK_ENGINE=WORKBENCH blender.sh -b --disable-autoexec --offline-mode FILE.blend --python p30_mouth.py -- FACES.json OUT_DIR NAME
Writes OUT_DIR/mouth_<shape>_{f,q}.png (front and three-quarter, 640x480)."""
import bpy, sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rk
argv = sys.argv[sys.argv.index('--') + 1:]
FACES, OUT, NAME = argv[0], argv[1], argv[2]
os.makedirs(OUT, exist_ok=True)
F = json.load(open(FACES))
sc = rk.clay_setup(size=(640, 480), bg=(0.94, 0.92, 0.88), cavity=True, color_type='MATERIAL', light='STUDIO')
for m in bpy.data.materials:
    if m.use_nodes and m.node_tree:
        b = m.node_tree.nodes.get('Principled BSDF')
        if b:
            c = b.inputs['Base Color'].default_value
            m.diffuse_color = (c[0], c[1], c[2], 1.0)
arm = bpy.data.objects['Armature']
if arm.animation_data:
    arm.animation_data.action = None
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
keyed = [o for o in bpy.data.objects if o.type == 'MESH' and o.data.shape_keys]
for o in keyed:
    ad = o.data.shape_keys.animation_data
    if ad:
        for d in ad.drivers:
            d.mute = True
for pb in arm.pose.bones:
    pb.rotation_mode = 'XYZ'; pb.rotation_euler = (0, 0, 0); pb.location = (0, 0, 0)
jaw = arm.pose.bones['Jaw']
mouth_z = float(json.load(open(os.path.join(os.path.dirname(FACES), 'params.json')))['chin']['z'])
body = bpy.data.objects[NAME + '_body']
import numpy as np
co = np.array([v.co[:] for v in body.data.vertices])
lip = co[np.array([g.index for g in body.vertex_groups if g.name in ('lip_upper_edge',)])] if False else None
eyeL = arm.data.bones['L_Eye'].head_local
target = (0.0, float(eyeL.y) - 0.07, float(eyeL.z) - 0.085)
cam = rk.persp_camera(lens=85)


def value(v, w):
    if isinstance(v, (int, float)):
        return v * w
    for (x0, y0), (x1, y1) in zip(v[:-1], v[1:]):
        if w <= x1:
            return y0 + (y1 - y0) * (w - x0) / max(1e-6, x1 - x0)
    return v[-1][1]


def pose(dial, w=1.0):
    for o in keyed:
        for kb in o.data.shape_keys.key_blocks[1:]:
            kb.value = 0.0
    jaw.rotation_euler = (0, 0, 0)
    if not dial:
        return
    for k, v in dial.get('key', {}).items():
        for o in keyed:
            kb = o.data.shape_keys.key_blocks.get(k)
            if kb:
                kb.slider_min = -2; kb.slider_max = 2
                kb.value = value(v, w)
    t = dial.get('turn', {}).get('Jaw')
    if t:
        jaw.rotation_euler = (math.radians(t[1] * w), 0, 0)


shots = [('shape_' + L, F['mouth_shapes']['shape_' + L]) for L in 'XABCDEFGH'] + [(k, F['expressions'][k]) for k in ('expr_smile', 'expr_laugh', 'expr_surprised')]
for name, dial in shots:
    pose(dial)
    bpy.context.view_layer.update()
    for tag, d in (('f', (0.0, 1.0, 0.0)), ('q', (0.6, 1.0, 0.1))):
        rk.aim(cam, target, d, dist=0.42)
        rk.render(os.path.join(OUT, f'mouth_{name}_{tag}.png'))
print('done', len(shots))
