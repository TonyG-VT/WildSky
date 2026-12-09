"""r00_dump_body.py (cast-gale-mara-bea copy, by name; the template is RUN/work/tpl_f.npz): read a base body (a copy in WS/in) into numpy for the rig steps.

Studio Blender: blender.sh -b --factory-startup --python r00_dump_body.py -- WS
Reads  WS/in/boy_body.blend (a copy of build/mesh/boy_body.blend; never saved)
Writes WS/work/body.npz: co (n,3) rest points in the .blend's axes (he faces -Y, his left is +X, up +Z, metres),
       quads (f,4), the template's face sets per face (from build/mesh/work/template.npz, same topology), vertex
       groups (one array of weights per named group), the stand-in eyes' points and their stored centres and radii.
       WS/work/body.json: names, counts, eye data.
"""
import bpy, sys, os, json
import numpy as np

WS = sys.argv[sys.argv.index('--') + 1]
NAME = sys.argv[sys.argv.index('--') + 2]
RUN = sys.argv[sys.argv.index('--') + 3]
bpy.ops.wm.open_mainfile(filepath=os.path.join(WS, 'in', NAME + '_body.blend'))
body = bpy.data.objects[NAME + '_body']
me = body.data
co = np.array([body.matrix_world @ v.co for v in me.vertices], float)
quads = np.array([list(p.vertices) for p in me.polygons], int)
tpl = np.load(os.path.join(RUN, 'work', 'tpl_f.npz'))
assert len(tpl['quads']) == len(quads) and (tpl['quads'] == quads).all(), 'template topology differs'
groups = {}
for g in body.vertex_groups:
    w = np.zeros(len(co))
    for v in me.vertices:
        for ge in v.groups:
            if ge.group == g.index:
                w[v.index] = ge.weight
    groups[g.name] = w
eyes = {}
for S in 'LR':
    e = bpy.data.objects[f'{NAME}_eye_standin.{S}']
    pts = np.array([e.matrix_world @ v.co for v in e.data.vertices], float)
    tri = np.array([list(p.vertices) for p in e.data.polygons], dtype=object)
    eyes[S] = {'centre': [float(v) for v in e['eye_centre']], 'radius': float(e['eye_radius']), 'points': len(pts),
               'matrix_world_is_identity': bool(np.allclose(np.array(e.matrix_world), np.eye(4)))}
    np.save(os.path.join(WS, 'work', f'eye_{S}_co.npy'), pts)
mats = [m.name for m in me.materials]
mat_idx = np.array([p.material_index for p in me.polygons], int)
region = None
if 'region' in me.attributes:
    a = me.attributes['region']
    region = np.array([d.value for d in a.data])
np.savez_compressed(os.path.join(WS, 'work', 'body.npz'), co=co, quads=quads, facesets=tpl['facesets'],
                    mat_idx=mat_idx, **{'g_' + k: v for k, v in groups.items()})
info = {'points': len(co), 'faces': len(quads), 'groups': {k: int((v > 0).sum()) for k, v in groups.items()},
        'materials': mats, 'eyes': eyes, 'height': float(co[:, 2].max() - co[:, 2].min()),
        'zmin': float(co[:, 2].min()), 'objects': [(o.name, o.type) for o in bpy.data.objects],
        'body_matrix_identity': bool(np.allclose(np.array(body.matrix_world), np.eye(4))),
        'modifiers': [m.type for m in body.modifiers], 'shape_keys': bool(me.shape_keys),
        'uv_layers': [u.name for u in me.uv_layers], 'region_attr': region is not None}
json.dump(info, open(os.path.join(WS, 'work', 'body.json'), 'w'), indent=1)
print(json.dumps(info, indent=1))
