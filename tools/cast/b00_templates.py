"""b00_templates.py: copy Blender Studio's stylized female and male base meshes (Human Base Meshes 1.4.1, CC0; same
topology, UVs and face sets, checked by i02_topo.py) into our own files. The bundle is read with libraries.load,
never opened or saved. Same layout as the boy's s20_template.py (char-proof build/mesh), for both bodies.

  blender.sh -b --factory-startup --python b00_templates.py -- RUN
Writes RUN/work/tpl_f.npz and tpl_m.npz (co in the body's own frame: x = 0 its mirror plane, faces -Y, its left +X,
feet on z = 0; quads; uv per corner; seam edges; face sets; mirror partner; each eye's points, faces, centre, radius,
front pole), RUN/work/template.blend (the female as 'tpl_body' with 'tpl_eye.L'/'tpl_eye.R'), RUN/work/templates.json.
"""
import bpy, sys, os, json
import numpy as np
from mathutils.kdtree import KDTree

RUN = sys.argv[sys.argv.index('--') + 1]
sys.path.insert(0, os.path.join(RUN, 'scripts'))
import rk

BUNDLE = os.path.expanduser('~/ai-runs/char-proof/templates/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend')
rk.empty_scene()
want = {}
for sex in ('female', 'male'):
    want[sex] = ['GEO-body_%s_stylized' % sex, 'GEO-body_%s_stylized.eye.L' % sex, 'GEO-body_%s_stylized.eye.R' % sex]
allnames = sum(want.values(), [])
with bpy.data.libraries.load(BUNDLE, link=False) as (src, dst):
    dst.objects = [n for n in src.objects if n in allnames]
objs = {o.name: o for o in dst.objects}
for o in dst.objects:
    bpy.context.scene.collection.objects.link(o)
    for m in list(o.modifiers):
        o.modifiers.remove(m)
    o.animation_data_clear()
bpy.context.view_layer.update()
info = {}
for sex, (bn, eLn, eRn) in want.items():
    body = objs[bn]
    off = np.array(body.matrix_world.translation)
    me = body.data
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    co = co @ np.array(body.matrix_world)[:3, :3].T
    quads = np.array([tuple(p.vertices) for p in me.polygons], dtype=np.int64)
    uvl = me.uv_layers['UVMap'].data
    uv = np.empty(len(uvl) * 2); uvl.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    ls = np.array([p.loop_start for p in me.polygons])
    uvq = np.stack([uv[ls + k] for k in range(4)], 1)
    seams = np.array([tuple(e.vertices) for e in me.edges if e.use_seam], dtype=np.int64)
    fsa = me.attributes.get('.sculpt_face_set')
    fsets = np.array([d.value for d in fsa.data], dtype=np.int64)
    kd = KDTree(len(co))
    for i, c in enumerate(co):
        kd.insert(c, i)
    kd.balance()
    mirror = np.array([kd.find((-c[0], c[1], c[2]))[1] for c in co])
    mgap = np.array([kd.find((-c[0], c[1], c[2]))[2] for c in co])
    out = dict(co=co, quads=quads, uv=uvq, seams=seams, mirror=mirror, facesets=fsets)
    inf = {'verts': len(co), 'quads': len(quads), 'mirror_max_gap_m': float(mgap.max()),
           'bbox_min': co.min(0).round(4).tolist(), 'bbox_max': co.max(0).round(4).tolist()}
    for side, en in (('L', eLn), ('R', eRn)):
        e = objs[en]
        M = np.array(e.matrix_world)
        ec = np.empty(len(e.data.vertices) * 3); e.data.vertices.foreach_get('co', ec); ec = ec.reshape(-1, 3)
        ec = ec @ M[:3, :3].T + M[:3, 3] - off
        ef = [tuple(p.vertices) for p in e.data.polygons]
        keep = np.ones(len(ec), bool)
        for _ in range(3):
            A = np.c_[2 * ec[keep], np.ones(keep.sum())]
            b = (ec[keep] ** 2).sum(1)
            sol = np.linalg.lstsq(A, b, rcond=None)[0]
            c = sol[:3]; r = float(np.sqrt(sol[3] + (c ** 2).sum()))
            res = np.abs(np.linalg.norm(ec - c, axis=1) - r)
            keep = res < 0.0008 * (r / 0.025)
        front = ec[np.argmin(ec[:, 1])]
        out['eye_%s_co' % side] = ec
        out['eye_%s_centre' % side] = c
        out['eye_%s_radius' % side] = np.array([r])
        out['eye_%s_front' % side] = front
        sizes = np.array([len(f) for f in ef]); flat = np.concatenate([np.array(f) for f in ef])
        out['eye_%s_fsizes' % side] = sizes; out['eye_%s_fflat' % side] = flat
        inf['eye_' + side] = {'centre': c.round(5).tolist(), 'radius': r, 'front_pole': front.round(5).tolist()}
    np.savez_compressed(os.path.join(RUN, 'work', 'tpl_%s.npz' % sex[0]), **out)
    info[sex] = inf
    if sex == 'female':
        tb = rk.new_mesh_object('tpl_body', co, [tuple(q) for q in quads])
        uvl2 = tb.data.uv_layers.new(name='UVMap')
        uvl2.data.foreach_set('uv', uvq.reshape(-1, 2).ravel())
        seamset = set(map(tuple, np.sort(seams, 1)))
        for ed in tb.data.edges:
            ed.use_seam = tuple(sorted(ed.vertices)) in seamset
        for side in ('L', 'R'):
            sizes = out['eye_%s_fsizes' % side]; flat = out['eye_%s_fflat' % side]
            fl, k = [], 0
            for s in sizes:
                fl.append(tuple(flat[k:k + s])); k += s
            rk.new_mesh_object('tpl_eye.' + side, out['eye_%s_co' % side], fl)
for o in dst.objects:
    bpy.context.scene.collection.objects.unlink(o)
    o.use_fake_user = False
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(RUN, 'work', 'template.blend'), compress=True)
json.dump(info, open(os.path.join(RUN, 'work', 'templates.json'), 'w'), indent=1)
print(json.dumps(info, indent=1))
