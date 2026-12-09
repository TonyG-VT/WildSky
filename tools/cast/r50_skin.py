"""r50_skin.py: one person's skeleton and skin: the armature from rig-NAME/work/skeleton.json (lifted onto the soles),
the body's weights from the boy's final weights by point index (the same topology: char-proof build/rig/work/
weights.npz), and every other piece's weights by its own rule:
  - lifted off the body (int attribute 'src' >= 0): that body point's weights, exactly;
  - rigid gear (hats, cap, badge, tools, the scale, buckles): wholly on one bone (rule 45: rigid parts don't bend);
  - everything else (boots, soles, cuffs, collars, skirts, aprons, lofted coat tails): the nearest body point's
    weights (searched only among the body parts it can touch), then smoothed over the piece's own surface (more for
    skirts, so they move between the legs instead of tearing), capped at 4 a point and normalised.
Studio Blender: blender.sh -b --factory-startup --python r50_skin.py -- RUN NAME
Reads  RUN/work/NAME/NAME_dressed.blend, RUN/rig-NAME/work/skeleton.json. Writes RUN/work/NAME/NAME_rig.blend and
       RUN/work/NAME/skin.json (per piece: rule, points, bones used, worst point's bone count)."""
import bpy, sys, os, json, re
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index('--') + 1:]
RUN, NAME = argv[0], argv[1]
WSD = os.path.join(RUN, 'work', NAME)
bpy.ops.wm.open_mainfile(filepath=os.path.join(WSD, NAME + '_dressed.blend'))
SOLE = float(bpy.context.scene.get('sole_m', 0.0))
S = json.load(open(os.path.join(RUN, 'rig-' + NAME, 'work', 'skeleton.json')))
W = dict(np.load(os.path.expanduser('~/ai-runs/char-proof/build/rig/work/weights.npz')))
tpl = np.load(os.path.join(RUN, 'work', 'tpl_f.npz'))
# ---- the armature, lifted with the body onto the soles
ad = bpy.data.armatures.new('Armature')
arm = bpy.data.objects.new('Armature', ad)
bpy.context.scene.collection.objects.link(arm)
ad.display_type = 'STICK'
bpy.context.view_layer.objects.active = arm
for o in bpy.context.scene.objects:
    o.select_set(o is arm)
bpy.ops.object.mode_set(mode='EDIT')
eb = ad.edit_bones
lift = Vector((0, 0, SOLE))
for nm in S['order']:
    b = S['bones'][nm]
    e = eb.new(nm)
    M = Matrix((b['x_axis'], b['y_axis'], b['z_axis'])).transposed().to_4x4()
    M.translation = Vector(b['head']) + lift
    e.head = M.translation; e.tail = M.translation + Vector(b['y_axis']) * b['length']
    e.matrix = M
    e.length = b['length']
    e.use_deform = True
for nm in S['order']:
    p = S['bones'][nm]['parent']
    if p:
        eb[nm].parent = eb[p]; eb[nm].use_connect = False
bpy.ops.object.mode_set(mode='OBJECT')
BONES = [b.name for b in ad.bones]

body = bpy.data.objects[NAME + '_body']
bco = np.array([v.co[:] for v in body.data.vertices])
nb = len(bco)
names = sorted(W)
Wm = np.stack([W[k] for k in names], 1)          # (n, bones)
fs = tpl['facesets']
vsets = [set() for _ in range(nb)]
for f, r in zip(tpl['quads'], fs):
    for v in f:
        vsets[v].add(int(r))
HAND = set([272, 273] + list(range(274, 287)) + [359]); HEADS = {27, 28, 29, 37, 44, 45, 46, 47, 48, 49}
LEGS = {256, 257, 258, 288, 316, 317, 318, 319, 320, 321, 322}
ARMS = {260, 262, 263}


def kd_of(mask):
    idx = np.where(mask)[0]
    kd = KDTree(len(idx))
    for j, i in enumerate(idx):
        kd.insert(bco[i], j)
    kd.balance()
    return kd, idx


region_mask = {
    'all_but_hands_head': np.array([not (vs & HAND) and not (vs & HEADS) for vs in vsets]),
    'legs': np.array([bool(vs & LEGS) for vs in vsets]),
    'feet': np.array([bool(vs & {288, 316, 317, 318, 319, 320, 321, 322}) or (bco[i, 2] < 0.12 + SOLE) for i, vs in enumerate(vsets)]),
    'arms': np.array([bool(vs & ARMS) for vs in vsets]),
    'torso_neck': np.array([bool(vs & {6, 258, 259, 260}) for vs in vsets]),
    'head': np.array([bool(vs & HEADS) or bool(vs & {6}) for vs in vsets]),
}
KD = {k: kd_of(m) for k, m in region_mask.items()}


def nearest_weights(P, region):
    kd, idx = KD[region]
    out = np.zeros((len(P), len(names)))
    for i, p in enumerate(P):
        hits = kd.find_n(Vector(p), 4)
        ws, tot = np.zeros(len(names)), 0.0
        for co_, j, d in hits:
            k = 1.0 / max(d, 1e-4) ** 2
            ws += k * Wm[idx[j]]; tot += k
        out[i] = ws / tot
    return out


def smooth_weights(ob, Wp, iters, fixed=None):
    me = ob.data
    n = len(me.vertices)
    nbh = [[] for _ in range(n)]
    for e in me.edges:
        a, b = e.vertices
        nbh[a].append(b); nbh[b].append(a)
    Wp = Wp.copy()
    for _ in range(iters):
        avg = np.array([Wp[nbh[i]].mean(0) if nbh[i] else Wp[i] for i in range(n)])
        if fixed is not None:
            avg[fixed] = Wp[fixed]
        Wp = 0.5 * Wp + 0.5 * avg
    return Wp


def cap4(Wp):
    Wp = Wp.copy()
    order = np.argsort(-Wp, 1)
    keep = np.zeros_like(Wp, bool)
    np.put_along_axis(keep, order[:, :4], True, 1)
    Wp[~keep] = 0
    Wp[Wp < 0.005] = 0
    s = Wp.sum(1, keepdims=True)
    return Wp / np.where(s == 0, 1, s)


def put(ob, Wp, extra=None):
    for g in list(ob.vertex_groups):
        if g.name in BONES:
            ob.vertex_groups.remove(g)
    cols = {}
    for j, nm in enumerate(names):
        idx = np.where(Wp[:, j] > 0)[0]
        if len(idx) == 0:
            continue
        g = ob.vertex_groups.new(name=nm)
        for i in idx:
            g.add([int(i)], float(Wp[i, j]), 'REPLACE')
        cols[nm] = int(len(idx))
    if extra:
        for nm, idx_w in extra.items():
            g = ob.vertex_groups.get(nm) or ob.vertex_groups.new(name=nm)
            for i, w in idx_w:
                g.add([int(i)], float(w), 'REPLACE')
    md = ob.modifiers.new('Armature', 'ARMATURE')
    md.object = arm; md.use_deform_preserve_volume = False; md.use_vertex_groups = True; md.use_bone_envelopes = False
    ob.parent = arm
    ob.matrix_parent_inverse = arm.matrix_world.inverted()
    return cols


def one_bone(ob, bone):
    n = len(ob.data.vertices)
    for g in list(ob.vertex_groups):
        ob.vertex_groups.remove(g)
    g = ob.vertex_groups.new(name=bone)
    g.add(list(range(n)), 1.0, 'REPLACE')
    md = ob.modifiers.new('Armature', 'ARMATURE')
    md.object = arm; md.use_deform_preserve_volume = False
    ob.parent = arm
    ob.matrix_parent_inverse = arm.matrix_world.inverted()


RIGID_HEAD = r'(cap|visor|badge|hat_|brim|crown|puff|bow|pencil|headband|bun$|_band$)'
RIGID_PELVIS = r'(spyglass|rope|hammer|pouch|wrench|ruler|hook|scale|buckle|belt_end|belt_hole|toggle)'
SKIRTY = r'(skirt|apron$|coat)'
rep = {}
# ---- the body
Wb = cap4(Wm)
rep[body.name] = {'rule': 'the boy\'s weights by index', 'points': nb, 'bones': len(put(body, Wb))}
for Sd in 'LR':
    e = bpy.data.objects[f'{NAME}_eye_standin.{Sd}']
    one_bone(e, f'{Sd}_Eye')
    rep[e.name] = {'rule': f'wholly on {Sd}_Eye'}
# ---- every other piece
for ob in [o for o in bpy.data.objects if o.type == 'MESH' and o.parent is None]:
    nm = ob.name.replace(NAME + '_', '')
    me = ob.data
    V = np.array([v.co[:] for v in me.vertices])
    src = np.full(len(V), -1, int)
    if 'src' in me.attributes:
        me.attributes['src'].data.foreach_get('value', src)
    if re.search(RIGID_HEAD, nm) and 'standin' not in nm:
        one_bone(ob, 'Head'); rep[ob.name] = {'rule': 'rigid on Head'}; continue
    if re.search(RIGID_PELVIS, nm):
        one_bone(ob, 'Pelvis'); rep[ob.name] = {'rule': 'rigid on Pelvis'}; continue
    if nm.startswith('braid'):
        # the top rides the head, the lower part the chest it lies on
        zt = V[:, 2]
        z_sh = float(np.array(S['bones']['R_Upperarm']['head'])[2] + SOLE)
        z_ear = z_sh + 0.22
        t = np.clip((zt - z_sh) / (z_ear - z_sh), 0, 1)
        Wp = np.zeros((len(V), len(names)))
        Wp[:, names.index('Head')] = t
        Wp[:, names.index('Spine02')] = 1 - t
        rep[ob.name] = {'rule': 'Head over the shoulder, Spine02 below', 'bones': len(put(ob, cap4(Wp)))}
        continue
    has = src >= 0
    Wp = np.zeros((len(V), len(names)))
    if has.any():
        Wp[has] = Wm[src[has]]
    rest = ~has
    if rest.any():
        if re.search(r'(boot|sole|clog|laces|sock)', nm):
            region = 'feet'
        elif re.search(r'(cuff|roll|wrist)', nm) and not re.search(r'boot', nm) and 'trouser' not in nm:
            region = 'arms' if not (NAME == 'mara' and nm.startswith('cuff')) else 'legs'
        elif re.search(r'(skirt|apron|coat|patch|pocket|trouser)', nm):
            region = 'legs' if np.median(V[rest, 2]) < float(S['bones']['Hip']['head'][2]) + SOLE else 'all_but_hands_head'
        elif re.search(r'(collar|scarf|lapel|strap|bib)', nm):
            region = 'torso_neck'
        elif re.search(r'(hair)', nm):
            region = 'head'
        else:
            region = 'all_but_hands_head'
        Wp[rest] = nearest_weights(V[rest], region)
        iters = 25 if re.search(SKIRTY, nm) else (4 if region in ('legs', 'all_but_hands_head', 'torso_neck') else 2)
        if re.search(r'(boot|sole|clog)', nm):
            iters = 2
        Wp = smooth_weights(ob, Wp, iters, fixed=np.where(has)[0] if has.any() else None)
        # skirts: a share of the pelvis, more at the top, so the cloth between the legs stays whole
        if re.search(SKIRTY, nm):
            zt = V[:, 2]
            ztop = float(S['bones']['Hip']['head'][2] + SOLE) + 0.05
            zbot = zt.min()
            share = 0.15 + 0.35 * np.clip((zt - zbot) / max(ztop - zbot, 1e-3), 0, 1)
            share[has] = 0
            pel = np.zeros(len(names)); pel[names.index('Pelvis')] = 1
            Wp = Wp * (1 - share[:, None]) + share[:, None] * pel[None, :]
        rule = f'nearest {region} point, smoothed x{iters}' + ('; source points exact' if has.any() else '')
    else:
        rule = 'its source body points'
    Wp = cap4(Wp)
    rep[ob.name] = {'rule': rule, 'points': len(V), 'bones': len(put(ob, Wp))}
bpy.context.scene['sole_m'] = SOLE
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WSD, NAME + '_rig.blend'), compress=True)
json.dump(rep, open(os.path.join(WSD, 'skin.json'), 'w'), indent=1)
print('skinned', len(rep), 'pieces; bones', len(BONES))
