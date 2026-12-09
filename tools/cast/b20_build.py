"""b20_build.py (cast-gale-mara-bea; char-proof build/mesh/scripts/s40_build.py with the person's name for the boy's and
no height step: b10_shape.py already built the body at its height): the file NAME_body.blend (body, stand-in eyes, named parts, UVs) and boy_body.glb.

Studio Blender, headless:
  blender.sh -b --factory-startup --python s40_build.py -- WS [--height H]
Reads  WS/work/template.blend (s20: the template's topology, UVs, seams), WS/work/doll.npz (s34), WS/work/template.npz,
WS/work/height.json (s01: his height; --height overrides). Built at 1.25 m, then scaled about the origin to his height
as the very last step.
Writes WS/boy_body.blend, WS/boy_body.glb, WS/work/build.json.

In the .blend the boy faces -Y with his left at +X (Blender's front view; X-mirror tools work), feet on z = 0, the
origin on the floor under the middle of his ankles. Objects: 'boy_body' (one mesh: skin, lids, eye sockets and the
inside of the mouth), 'boy_eye_standin.L' and '.R' (stand-in balls; the next job makes the real eyes).
Named parts on boy_body: vertex groups 'mouth_bag' (the inside of the mouth), 'lip_upper_edge', 'lip_lower_edge',
'lid_edge.L/.R' (the lids' inner edges), 'lids.L/.R', 'eye_socket.L/.R', 'ears'; materials 'skin', 'mouth_inside',
'eye_socket'; the template's face sets kept as the integer attribute 'region'.
UVs: one map 'UVMap', unwrapped Angle Based on the template's own seams and packed with a margin.
boy_body.glb: the same, static, turned at export to face +X with +Y up (glTF), metres, his left at -Z.
"""
import bpy, bmesh, sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rk
import numpy as np
from mathutils import Matrix, Vector

RUN = sys.argv[sys.argv.index('--') + 1]
NAME = sys.argv[sys.argv.index('--') + 2]
WS = os.path.join(RUN, 'work', NAME)
bpy.ops.wm.open_mainfile(filepath=os.path.join(RUN, 'work', 'template.blend'))
F = np.load(os.path.join(WS, 'doll.npz'))
tpl = np.load(os.path.join(RUN, 'work', 'tpl_f.npz'))
fs = tpl['facesets']
co = F['co'].copy()
rep = {}
# the origin: on the floor under the middle of his ankles
from_sets = {}
body = bpy.data.objects['tpl_body']; body.name = NAME + '_body'; body.data.name = NAME + '_body'
eyeL = bpy.data.objects['tpl_eye.L']; eyeL.name = NAME + '_eye_standin.L'; eyeL.data.name = NAME + '_eye_standin.L'
eyeR = bpy.data.objects['tpl_eye.R']; eyeR.name = NAME + '_eye_standin.R'; eyeR.data.name = NAME + '_eye_standin.R'
# ankles: the middle of each leg's narrowest slice near 6-11 % of the height (same rule as skel.py)
z = co[:, 2]
ank = []
for s in (1, -1):
    leg = co[(s * co[:, 0] > 0) & (np.abs(co[:, 0]) < 0.2) & (z > 0.04) & (z < 0.13)]
    best = None
    for zz in np.arange(0.045, 0.125, 0.0025):
        sl = leg[np.abs(leg[:, 2] - zz) < 0.004]
        if len(sl) < 6:
            continue
        w = np.ptp(sl[:, 0])
        if best is None or w < best[0]:
            best = (w, sl.mean(0))
    ank.append(best[1])
origin = np.array([0.0, (ank[0][1] + ank[1][1]) / 2, 0.0])
rep['origin_shift_m'] = (-origin).round(5).tolist()
co -= origin
eL = F['eye_L'] - origin; eR = F['eye_R'] - origin
rk.set_coords(body, co)
for o, P in ((eyeL, eL), (eyeR, eR)):
    o.parent = None
    o.matrix_world = Matrix.Identity(4)
    rk.set_coords(o, P)
for o in (body, eyeL, eyeR):
    o.location = (0, 0, 0); o.rotation_euler = (0, 0, 0); o.scale = (1, 1, 1)
    for p in o.data.polygons:
        p.use_smooth = True
# named parts
n = len(co)
vsets = [set() for _ in range(n)]
for f, s in zip(tpl['quads'], fs):
    for v in f:
        vsets[v].add(int(s))
def group(name, pred):
    g = body.vertex_groups.new(name=name)
    idx = [i for i in range(n) if pred(i)]
    g.add(idx, 1.0, 'REPLACE')
    return len(idx)
side = lambda i, S: (co[i, 0] > 0) if S == 'L' else (co[i, 0] < 0)
rep['groups'] = {
    'mouth_bag': group('mouth_bag', lambda i: bool(vsets[i] & {47, 48, 49})),
    'lip_upper_edge': group('lip_upper_edge', lambda i: 44 in vsets[i] and 47 in vsets[i]),
    'lip_lower_edge': group('lip_lower_edge', lambda i: 46 in vsets[i] and 48 in vsets[i]),
    'ears': group('ears', lambda i: 29 in vsets[i]),
}
for S in 'LR':
    rep['groups']['lid_edge.' + S] = group('lid_edge.' + S, lambda i: 28 in vsets[i] and 37 in vsets[i] and side(i, S))
    rep['groups']['lids.' + S] = group('lids.' + S, lambda i: 28 in vsets[i] and side(i, S))
    rep['groups']['eye_socket.' + S] = group('eye_socket.' + S, lambda i: vsets[i] == {37} and side(i, S))
# the face sets as an integer attribute
att = body.data.attributes.new('region', 'INT', 'FACE')
att.data.foreach_set('value', fs.astype(np.int32))
# materials: skin, the inside of the mouth, the sockets
def mat(name, rgb):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb, 1.0); b.inputs['Roughness'].default_value = 0.6
    m.diffuse_color = (*rgb, 1.0)
    return m
body.data.materials.clear()
for m in (mat('skin', (0.8, 0.62, 0.52)), mat('mouth_inside', (0.45, 0.12, 0.14)), mat('eye_socket', (0.55, 0.42, 0.38))):
    body.data.materials.append(m)
mi = np.zeros(len(fs), np.int32)
mi[np.isin(fs, [47, 48, 49])] = 1
mi[fs == 37] = 2
body.data.polygons.foreach_set('material_index', mi)
for o, nm in ((eyeL, 'eye_standin'), (eyeR, 'eye_standin')):
    o.data.materials.clear()
    m = bpy.data.materials.get(nm) or mat(nm, (0.92, 0.92, 0.94))
    o.data.materials.append(m)
# UVs: the template's seams, less those inside the face (the face's skin, lids, nose and lips unwrap as one
# piece), unwrapped Angle Based and packed with a margin
face_sets = {27, 44, 45, 46}         # the lids (28) keep their own islands round the eye openings
cleared = 0
for e in body.data.edges:
    if not e.use_seam:
        continue
    fa = [p.index for p in []]
bmu = bmesh.new(); bmu.from_mesh(body.data)
for e in bmu.edges:
    if e.seam and len(e.link_faces) == 2:
        r_ = [int(fs[f.index]) for f in e.link_faces]
        mid = (e.verts[0].co + e.verts[1].co) / 2
        if all(x in face_sets for x in r_) and mid.y < -0.0 and mid.z > float(F['eye_centre_L'][2]) - 0.15:
            e.seam = False; cleared += 1
bmu.to_mesh(body.data); bmu.free()
rep['face_seams_cleared'] = cleared
bpy.context.view_layer.objects.active = body
for o in bpy.data.objects:
    o.select_set(o is body)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=True, correct_aspect=True, margin=0.004)
bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
bpy.ops.object.mode_set(mode='OBJECT')
body.data.update()
# normals out: recalculate on a copy check (the template is consistent); Blender keeps them as built
bm = bmesh.new(); bm.from_mesh(body.data)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
flipped = sum(1 for f_new, p in zip(bm.faces, body.data.polygons) if f_new.normal.dot(p.normal) < 0)
bm.free()
rep['faces_flipped_by_recalc'] = flipped
# his size, as the last step: the game's scale is the dressed boy at 1.25 m (look_v2, curl tip to boot soles); his
# bald, barefoot base body is shorter by the sheets' own proportions (s01_height.py measures them: work/height.json).
# Everything scales about the origin on the floor, so his feet stay on it. --height H overrides.
f = 1.0
h0 = float(co[:, 2].max() - co[:, 2].min()); H = h0
rep['scale'] = f; rep['height_built_m'] = h0; rep['height_target_m'] = H
# each stand-in ball's own centre and radius, kept on it (its point mean is not its centre: its cornea and iris rings
# are dense with points, so the mean sits about 9 mm in front of the centre)
for o, S in ((eyeL, 'L'), (eyeR, 'R')):
    o['eye_centre'] = [float(v) for v in (F['eye_centre_' + S] - origin) * f]
    o['eye_radius'] = float(F['eye_radius'][0] * f)
rep['eye_centres_m'] = {S: [float(v) for v in o['eye_centre']] for o, S in ((eyeL, 'L'), (eyeR, 'R'))}
rep['eye_radius_m'] = float(eyeL['eye_radius'])
rep['height_m'] = float(co[:, 2].max() - co[:, 2].min())
rep['bbox_min'] = co.min(0).round(4).tolist(); rep['bbox_max'] = co.max(0).round(4).tolist()
bpy.context.scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WS, NAME + '_body.blend'), compress=True)

# the GLB: copies turned to face +X (glTF +X; his left -Z), exported, then removed again (the .blend stays as saved)
turn = Matrix.Rotation(math.radians(90), 4, 'Z')
copies = []
for o in (body, eyeL, eyeR):
    nm = o.name
    o.name = nm + '_keep'; o.data.name = nm + '_keep'             # (after the .blend is saved: only the GLB sees this)
    c = o.copy(); c.data = o.data.copy(); c.name = nm              # the copy takes the names for the file:
    c.data.name = nm                                               # node and mesh both 'boy_body', not '.001'
    bpy.context.scene.collection.objects.link(c)
    c.data.transform(turn)
    copies.append(c)
for o in bpy.data.objects:
    o.select_set(o in copies)
bpy.ops.export_scene.gltf(filepath=os.path.join(WS, NAME + '_body.glb'), export_format='GLB', use_selection=True,
                          export_yup=True, export_apply=False, export_normals=True, export_tangents=True,
                          export_texcoords=True, export_materials='EXPORT', export_extras=False)
rep['glb_bytes'] = os.path.getsize(os.path.join(WS, NAME + '_body.glb'))
json.dump(rep, open(os.path.join(WS, 'build.json'), 'w'), indent=1)
print(json.dumps(rep, indent=1))
