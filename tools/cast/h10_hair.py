"""h10_hair.py: real hair (the user's check of 9 Dec: "layered strands or tufts, not solid blocks"): brows made of
short tapered strands on the brow line, in layers, that move with the face's brow keys (each strand point takes the
nearest skin point's move in every face key, as its own shape key of the same name, and that point's weights); and the
head hair as layered strand ribbons grown over the old hair shell, which stays under them only as a thin, darker
underlayer (so no scalp shows between strands). Mara's curls get tufts along her hairline.
  blender.sh -b --disable-autoexec --offline-mode IN.blend --python h10_hair.py -- RUN NAME OUT.blend
"""
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index('--') + 1:]
RUN, NAME, OUT = argv[0], argv[1], argv[2]
sys.path.insert(0, os.path.join(RUN, 'scripts'))
import glib as G
import dress_lib as D

P = json.load(open(os.path.join(RUN, 'face-' + NAME, 'scripts', 'params.json')))
arm = bpy.data.objects['Armature']
body = bpy.data.objects[NAME + '_body']
bco = np.array([v.co[:] for v in body.data.vertices])
skin_f = [tuple(p.vertices) for p in body.data.polygons if body.material_slots[p.material_index].material.name.endswith('skin')]
bvh = BVHTree.FromPolygons([tuple(map(float, c)) for c in bco], skin_f)
kd = KDTree(len(bco))
for i, c in enumerate(bco):
    kd.insert(c, i)
kd.balance()
keys = body.data.shape_keys.key_blocks
KEYS = [kb.name for kb in keys[1:]]
KD_ = {kb.name: np.array([v.co[:] for v in kb.data]) - bco for kb in keys[1:]}
COL = {'gale': ('#A9A6A0', '#8C8984', '#C9C7C2'), 'mara': ('#24160F', '#1A100B', '#3A2418'), 'bea': ('#2F2925', '#24201D', '#6E6A66')}[NAME]
rng = np.random.default_rng({'gale': 11, 'mara': 12, 'bea': 13}[NAME])


def skin_hit(x, z, y0=-0.6):
    h = bvh.ray_cast(Vector((x, y0, z)), Vector((0, 1, 0)))
    return (np.array(h[0]), np.array(h[1])) if h[0] is not None else (None, None)


def carry_keys_and_weights(ob):
    """Each point takes the nearest skin point's move in every face key (shape keys of the same names) and its weights."""
    V = np.array([v.co[:] for v in ob.data.vertices])
    near = np.array([kd.find(Vector(v))[1] for v in V])
    ob.shape_key_add(name='Basis', from_mix=False)
    for k in KEYS:
        d = KD_[k][near]
        if np.abs(d).max() < 1e-7:
            continue
        kb = ob.shape_key_add(name=k, from_mix=False)
        kb.data.foreach_set('co', (V + d).astype(np.float32).ravel())
    groups = {g.index: g.name for g in body.vertex_groups}
    for g in list(ob.vertex_groups):
        ob.vertex_groups.remove(g)
    for i, j in enumerate(near):
        for ge in body.data.vertices[int(j)].groups:
            nm = groups[ge.group]
            if arm.data.bones.get(nm) is None or ge.weight <= 0:
                continue
            gg = ob.vertex_groups.get(nm) or ob.vertex_groups.new(name=nm)
            gg.add([i], ge.weight, 'REPLACE')
    md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = arm; md.use_deform_preserve_volume = False
    ob.parent = arm; ob.matrix_parent_inverse = arm.matrix_world.inverted()


def ribbon(root, direc, nrm, length, width, segs=6, curl=0.0, lift=0.0006, taper=0.15, bend=None):
    """One tapered strand lying on a surface: from root along direc, its flat side along nrm."""
    pts, W = [], []
    t_ = G.unit(direc); n_ = G.unit(nrm)
    side = G.unit(np.cross(n_, t_))
    p = np.asarray(root, float) + n_ * lift
    for k in range(segs + 1):
        f = k / segs
        pts.append(p.copy()); W.append(width * (1 - (1 - taper) * f))
        step = t_ * length / segs
        if bend is not None:
            step = step + np.asarray(bend) * (length / segs) * f
        step = step + side * curl * math.sin(f * math.pi) * length / segs
        p = p + step
    pts = np.array(pts); W = np.array(W)
    tang = np.gradient(pts, axis=0); sd = G.unit(np.cross(np.tile(n_, (len(pts), 1)), tang))
    L = pts + sd * W[:, None] / 2; R = pts - sd * W[:, None] / 2
    return G.loft([L, R], closed=False)


rep = {}
# ====================================================================== brows: 3 layers of short strands on the brow line
BR = P['brows']
def brow_line(S):
    sg = 1 if S == 'L' else -1
    pts = []
    for k in ('inner', 'peak', 'outer'):
        x, z = BR[k]; xl, zl = BR['low'][k]
        pts.append((sg * 0.5 * (x + xl), 0.5 * (z + zl)))
    return pts
brow_mat = D.material(NAME + '_brows', COL[1], 0.7)
brow_mat.use_backface_culling = False
parts = []
thick = {'gale': 1.15, 'mara': 0.95, 'bea': 0.9}[NAME]
for S in 'LR':
    sg = 1 if S == 'L' else -1
    (xi, zi), (xp, zp), (xo, zo) = brow_line(S)
    for layer in range(3):
        n = 26
        for k in range(n):
            f = (k + rng.uniform(-0.3, 0.3)) / (n - 1)
            f = min(max(f, 0), 1)
            if f < 0.5:
                x = xi + (xp - xi) * f / 0.5; z = zi + (zp - zi) * f / 0.5
            else:
                x = xp + (xo - xp) * (f - 0.5) / 0.5; z = zp + (zo - zp) * (f - 0.5) / 0.5
            z += (layer - 1) * 0.0022 + rng.normal(0, 0.0007)
            hit, nrm = skin_hit(x, z)
            if hit is None:
                continue
            # inner hairs point up, the rest along the brow toward its outer end, a little up
            along = np.array([sg * 1.0, 0.0, 0.25 - 0.6 * f])
            up = np.array([0.0, 0.0, 1.0])
            d = G.unit(up * (1 - min(1, f * 3)) + along * min(1, f * 3) + rng.normal(0, 0.12, 3))
            d = G.unit(d - (d @ nrm) * nrm)
            Ln = (0.0075 + 0.0035 * math.sin(math.pi * f)) * thick * rng.uniform(0.8, 1.15)
            parts.append(ribbon(hit, d, nrm, Ln, 0.0016 * thick, segs=3, lift=0.0005 + 0.00035 * layer, taper=0.2))
V, F = G.merge(parts)
ob = D.make(NAME + '_brows', V, F, brow_mat)
carry_keys_and_weights(ob)
rep['brows'] = {'strands': len(parts), 'points': len(V), 'keys': len(ob.data.shape_keys.key_blocks) - 1}

# ====================================================================== head hair: strands over the old shell
old = bpy.data.objects.get(NAME + '_hair')
if old is not None and NAME in ('gale', 'bea'):
    hv = np.array([v.co[:] for v in old.data.vertices])
    hf = [tuple(p.vertices) for p in old.data.polygons]
    hbvh = BVHTree.FromPolygons([tuple(map(float, c)) for c in hv], hf)
    hn = G.vertex_normals(hv, hf)
    # the shell becomes a thin, darker underlayer
    under = D.material(NAME + '_hair_under', COL[1], 0.8)
    old.data.materials.clear(); old.data.materials.append(under)
    top = hv[:, 2].max(); cz = float(np.median(hv[:, 1]))
    eye = arm.data.bones['L_Eye'].head_local
    if NAME == 'gale':
        sink = np.array([-0.085, float(eye.y) + 0.095, float(eye.z) - 0.06])     # toward the braid, behind her right ear
    else:
        sink = np.array([0.0, float(hv[:, 1].max()) + 0.01, float(eye.z) - 0.08])  # toward the bun at the nape
    strands = {0: [], 1: [], 2: []}
    outward = hn @ np.array([0, 0, 1.0])
    cand = np.where(hn[:, 1] > -0.6)[0]                # not the front-facing hairline points
    pick = rng.choice(cand, size=min(len(cand), {'gale': 420, 'bea': 360}[NAME]), replace=False)
    def grow(root, layer, Ln, width, curl):
        """A strand combed toward the sink, each step snapped back onto the shell (lift by layer), so it hugs the head."""
        lift = 0.0015 + 0.0016 * layer
        segs = 8
        pts = []
        p = np.asarray(root, float)
        loc, n_, idx, dist = hbvh.find_nearest(Vector(p))
        n_ = np.array(n_)
        p = np.array(loc) + n_ * lift
        side0 = None
        for k in range(segs + 1):
            pts.append(p.copy())
            d = sink - p
            d = d + np.array([0, 0, -0.05])
            d = d - (d @ n_) * n_
            if np.linalg.norm(d) < 1e-6:
                break
            d = G.unit(d)
            sd = G.unit(np.cross(n_, d))
            wave = curl * math.sin((k + 1) / segs * math.pi * 1.5)
            q = p + d * Ln / segs + sd * wave * Ln / segs
            loc, n2, idx, dist = hbvh.find_nearest(Vector(q))
            if loc is None:
                break
            n_ = np.array(n2)
            p = np.array(loc) + n_ * lift
        pts = np.array(pts)
        if len(pts) < 3:
            return None
        W = width * (1 - 0.75 * np.linspace(0, 1, len(pts)))
        tang = np.gradient(pts, axis=0)
        nr = np.array([np.array(hbvh.find_nearest(Vector(q))[1]) for q in pts])
        sdv = G.unit(np.cross(nr, tang))
        return G.loft([pts + sdv * W[:, None] / 2, pts - sdv * W[:, None] / 2], closed=False)
    for i in pick:
        layer = int(rng.integers(0, 3))
        Ln = float(rng.uniform(0.05, 0.09))
        curl = float(rng.normal(0, 0.10)) + (0.18 if NAME == 'gale' else 0.04)
        r_ = grow(hv[i], layer, Ln, float(rng.uniform(0.007, 0.011)), curl)
        if r_ is not None:
            strands[layer].append(r_)
    for layer, lst in strands.items():
        if not lst:
            continue
        V, F = G.merge(lst)
        m = D.material(f'{NAME}_hair_{layer}', COL[layer], 0.55 + 0.05 * layer)
        m.use_backface_culling = False
        o = D.make(f'{NAME}_hair_strands_{layer}', V, F, m)
        for g in list(o.vertex_groups):
            o.vertex_groups.remove(g)
        gg = o.vertex_groups.new(name='Head'); gg.add(list(range(len(V))), 1.0, 'REPLACE')
        md = o.modifiers.new('Armature', 'ARMATURE'); md.object = arm; md.use_deform_preserve_volume = False
        o.parent = arm; o.matrix_parent_inverse = arm.matrix_world.inverted()
    rep['hair_strands'] = {k: len(v) for k, v in strands.items()}
if NAME == 'mara':
    # tufts of small curls round her hairline, under the headband and at the nape
    hv = np.array([v.co[:] for v in bpy.data.objects['mara_hair'].data.vertices])
    eye = arm.data.bones['L_Eye'].head_local
    edge = hv[(hv[:, 2] < float(eye.z) + 0.085) & (hv[:, 2] > float(eye.z) - 0.02)]
    pick = edge[rng.choice(len(edge), size=min(len(edge), 70), replace=False)]
    lst = []
    for p in pick:
        Vc, Fc = G.curl_cluster(p, 0.006, 5, 0.006, seed=int(abs(p[0]) * 1e5) % 9999, squash=(1, 1, 1))
        lst.append((Vc, Fc))
    V, F = G.merge(lst)
    m = D.material('mara_curl_tufts', COL[0], 0.75)
    o = D.make('mara_hair_tufts', V, F, m)
    gg = o.vertex_groups.new(name='Head'); gg.add(list(range(len(V))), 1.0, 'REPLACE')
    md = o.modifiers.new('Armature', 'ARMATURE'); md.object = arm; md.use_deform_preserve_volume = False
    o.parent = arm; o.matrix_parent_inverse = arm.matrix_world.inverted()
    rep['tufts'] = len(pick)
bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=True)
print('HAIR', json.dumps(rep))
