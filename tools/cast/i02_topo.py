"""i02_topo.py: compare the stylized male and female templates' topology (read only)."""
import bpy, sys
import numpy as np
p = sys.argv[sys.argv.index('--')+1]
names = ['GEO-body_male_stylized', 'GEO-body_female_stylized']
with bpy.data.libraries.load(p, link=False) as (src, dst):
    dst.objects = [n for n in src.objects if n in names]
d = {}
for o in dst.objects:
    me = o.data
    q = np.array([tuple(pp.vertices) for pp in me.polygons])
    co = np.array([v.co[:] for v in me.vertices])
    e = sorted(tuple(sorted(ed.vertices)) for ed in me.edges)
    uvl = me.uv_layers['UVMap'].data
    uv = np.array([l.uv[:] for l in uvl])
    fs = me.attributes.get('.sculpt_face_set')
    fsv = np.array([x.value for x in fs.data]) if fs else None
    d[o.name] = (q, co, e, uv, fsv)
qm, cm, em, um, fm = d[names[0]]
qf, cf, ef, uf, ff = d[names[1]]
print('SAMEQUADS', qm.shape == qf.shape and bool((qm == qf).all()))
print('SAMEEDGES', em == ef)
print('UVMAXDIFF', float(np.abs(um - uf).max()) if um.shape == uf.shape else 'shape differs')
print('FACESETS', None if fm is None else (len(set(fm.tolist())), bool((fm == ff).all()) if ff is not None else None))
print('MALE bbox', cm.min(0).round(4).tolist(), cm.max(0).round(4).tolist())
print('FEMALE bbox', cf.min(0).round(4).tolist(), cf.max(0).round(4).tolist())
