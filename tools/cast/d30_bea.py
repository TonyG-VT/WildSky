"""d30_bea.py: Bea's clothes, hair, straw hat and scale, made by script over her base body (separate pieces), from her
passed look (look/cast/bea.jpg and the line-up's sizes).

  blender.sh -b --factory-startup --python d30_bea.py -- RUN
Reads RUN/work/bea/bea_body.blend, RUN/rig-bea/work/joints.json. Writes RUN/work/bea/bea_dressed.blend.
"""
import bpy, os, sys
import numpy as np
RUN = sys.argv[sys.argv.index('--') + 1]
sys.path.insert(0, os.path.join(RUN, 'scripts'))
import glib as G
import dress_lib as D
from dress_common import Body, section_ring, smooth_ring, sole, lift_all, boot_loft, FEET

B = Body(RUN, 'bea')
co, faces, reg = B.co, B.faces, B.reg
SOLE = 0.030
dz = lambda h: h - SOLE
z_hip, z_knee, z_ank = B.j('hip')[2], B.j('knee')[2], B.j('ankle')[2]
z_neck0, z_neck1, z_chin = B.j('neck_base')[2], B.j('neck_top')[2], B.j('chin')[2]
eye_z = B.j('eye_L')[2]
z_belt = dz(0.897); z_skirt_hem = dz(0.183); z_apron_hem = dz(0.29); z_bib = dz(1.17); z_sock = dz(0.215)
z_clog = 0.055
mid_y = lambda z: float(np.median(co[(np.abs(co[:, 2] - z) < 0.01) & (np.abs(co[:, 0]) < 0.03), 1]))
M = {k: D.material('bea_' + k, *v) for k, v in {
    'jacket': ('#3D5079', 0.88, 0.0, 0.25), 'apron': ('#7E9466', 0.92, 0.0, 0.2), 'skirt': ('#7D7064', 0.92),
    'socks': ('#E6DCC6', 0.95, 0.0, 0.3), 'clogs': ('#8B5A36', 0.55), 'sole': ('#5E3E26', 0.7), 'belt': ('#6B3A22', 0.6),
    'brass': ('#C49A4E', 0.32, 1.0), 'straw': ('#D2B27A', 0.85), 'hat_band': ('#3A4470', 0.8), 'hair': ('#3A3532', 0.65),
    'wood': ('#8A6040', 0.6), 'string': ('#6B5A44', 0.9)}.items()}
parts = {}
cy = mid_y(0.9)

# ------------------------------------------------------------------ socks and clogs
mask = B.faces_where(lambda k, r, c: (r in (257, 288) and c[2] < z_sock) or (r in FEET and c[2] > 0.03))
V, F, src = G.shell(co, faces, mask, 0.005, smooth_iters=8)
Nv = G.vertex_normals(V, F)
V = V + Nv * (0.0012 * np.sin(V[:, 2] * 300))[:, None]          # knit ribs round the leg
parts['socks'] = D.make('bea_socks', V, F, M['socks'], src); D.solidify(parts['socks'], 0.003, 1.0)
for S in 'LR':
    V, F = boot_loft(B, S, z_clog, grow=0.011, top_grow=0.009, zs=[0.004, 0.012, 0.022, 0.034, 0.045, z_clog])
    ob = D.make('bea_clog_' + S, V, F, M['clogs']); D.solidify(ob, 0.004, -1.0); parts['clog_' + S] = ob
    parts['sole_' + S] = sole(B, S, SOLE, heel=0.0, grow=0.014, name='bea_sole_' + S, mat=M['sole'])

# ------------------------------------------------------------------ jacket: navy, puffy sleeves rolled to mid-forearm
el = {S: B.bone(S + '_Forearm') for S in 'LR'}; wr = {S: B.bone(S + '_Hand') for S in 'LR'}
def on_forearm_upper(c):
    S = 'L' if c[0] > 0 else 'R'
    ax = wr[S] - el[S]
    return ((c - el[S]) @ ax) / (ax @ ax) < 0.45
mask = B.faces_where(lambda k, r, c: r in (259, 260, 263) or (r == 258 and c[2] > z_hip + 0.02) or (r == 262 and on_forearm_upper(c))
                     or (r == 6 and c[2] < z_neck0 + 0.03))
offj = lambda P, N: 0.016 + 0.012 * np.isin(np.arange(len(P)), []) + 0.01 * (np.abs(P[:, 0]) > 0.16)
V, F, src = G.shell(co, faces, mask, 0.016, smooth_iters=10, offset_fn=offj, min_off=0.012)
Nv = G.vertex_normals(V, F)
V = V + Nv * (0.003 * np.sin(np.arctan2(V[:, 2] - 1.0, V[:, 1]) * 10 + V[:, 0] * 25) * (np.abs(V[:, 0]) > 0.15))[:, None]
parts['jacket'] = D.make('bea_jacket', V, F, M['jacket'], src); D.solidify(parts['jacket'], 0.004, 1.0)
Vj, Fj = V, F
for S, sg in (('L', 1), ('R', -1)):
    ax = G.unit(wr[S] - el[S])
    p = el[S] + (wr[S] - el[S]) * 0.45
    ref = np.array([0, 0, 1.0]); x = G.unit(np.cross(ref, ax)); y = np.cross(ax, x)
    rr = np.linalg.norm((Vj - p) - np.outer((Vj - p) @ ax, ax), axis=1)
    near = np.abs((Vj - p) @ ax) < 0.02
    rad = float(np.median(rr[near & (rr < 0.09)])) if (near & (rr < 0.09)).any() else 0.05
    V, F = G.lathe([(rad - 0.004, -0.045), (rad + 0.008, -0.04), (rad + 0.010, -0.004), (rad + 0.002, 0.004)], 20, centre=p,
                   axis_frame=np.column_stack([x, y, ax]), cap_top=False, cap_bottom=False)
    ob = D.make('bea_sleeve_roll_' + S, V, F, M['jacket']); D.solidify(ob, 0.004, -1.0); parts['roll_' + S] = ob
# the mandarin collar and the wooden toggle at the throat
c0 = (0.0, mid_y(z_neck0 + 0.02))
P, r, a = section_ring(co, faces, z_neck0 + 0.02, c0, n=40)
r = smooth_ring(r, 2, 3)
rings = [np.column_stack([c0[0] + (r + g) * np.cos(a), c0[1] + (r + g) * np.sin(a), np.full(40, zz)]) for zz, g in
         ((z_neck0 + 0.004, 0.02), (z_neck0 + 0.03, 0.016), (z_neck0 + 0.05, 0.013))]
opn = np.sin(a) < -0.93
ordr = np.argsort(np.mod(a + np.pi / 2 + 0.2, 2 * np.pi)); sel = ~opn[ordr]
V, F = G.loft([rg[ordr][sel] for rg in rings], closed=False)
ob = D.make('bea_collar', V, F, M['jacket']); D.solidify(ob, 0.004, 0.0); parts['collar'] = ob
yt = rings[0][:, 1].min()
V1, F1 = G.cylinder((-0.028, yt - 0.012, z_neck0 - 0.02), (0.028, yt - 0.012, z_neck0 - 0.02), 0.0055, 10)
V2, F2 = G.sphere((-0.03, yt - 0.012, z_neck0 - 0.02), 0.008, 6, 10)
V3, F3 = G.sphere((0.03, yt - 0.012, z_neck0 - 0.02), 0.008, 6, 10)
parts['toggle'] = D.make('bea_toggle', *G.merge([(V1, F1), (V2, F2), (V3, F3)]), M['wood'])

# ------------------------------------------------------------------ skirt: long, wide, from the waist to the calf
legF = [f for f, rr_ in zip(faces, reg) if rr_ in (256, 257, 258, 288)]
c0 = (0.0, cy)
NS = 64
zs = np.linspace(z_belt + 0.01, z_skirt_hem, 12)
rings = []
for k, zz in enumerate(zs):
    t = k / (len(zs) - 1)
    res = section_ring(co, legF, zz, c0, n=NS)
    rr = smooth_ring(res[1], 4, 4)
    base = rr + 0.012 if k == 0 else np.maximum(rings_r_prev + 0.0045, rr + 0.025)
    if k > 0:
        base = np.maximum(smooth_ring(base, 2, 2), rings_r_prev + 0.003)
    rings_r_prev = base
    a = res[2]
    rings.append(np.column_stack([c0[0] + base * np.cos(a), c0[1] + base * np.sin(a), np.full(NS, zz) + 0.004 * np.sin(a * 5) * t]))
V, F = G.loft(rings, True)
Nv = G.vertex_normals(V, F)
fold = 0.006 * np.sin(np.arctan2(V[:, 1] - cy, V[:, 0]) * 11) * np.clip((z_belt - V[:, 2]) / 0.5, 0, 1)
V = V + Nv * fold[:, None]
parts['skirt'] = D.make('bea_skirt', V, F, M['skirt']); D.solidify(parts['skirt'], 0.004, -1.0)
Vsk, Fsk = V, F

# ------------------------------------------------------------------ apron: the front over the skirt, the bib, straps, pocket
NA = 24
a_front = np.linspace(-np.pi + 0.55, -0.55, NA)        # the front half
zsa = np.linspace(z_belt + 0.005, z_apron_hem, 10)
rings = []
for zz in zsa:
    P, r, a = section_ring(Vsk, Fsk, zz, c0, n=NS)
    rr = np.interp(a_front, a, r, period=2 * np.pi) + 0.008
    rings.append(np.column_stack([c0[0] + rr * np.cos(a_front), c0[1] + rr * np.sin(a_front), np.full(NA, zz)]))
V, F = G.loft(rings, closed=False)
parts['apron'] = D.make('bea_apron', V, F, M['apron']); D.solidify(parts['apron'], 0.003, 0.0)
Va, Fa = V, F
# the bib: on the jacket's front from the waist up to the chest
bx = np.linspace(-0.09, 0.09, 9)
bzs = np.linspace(z_belt, z_bib, 8)
grid = np.array([[x_ * (1 - 0.18 * (z_ - z_belt) / (z_bib - z_belt)), -0.5, z_] for z_ in bzs for x_ in bx])
P, Nn, hit = G.place_on(Vj, Fj, grid, along=(0, 1, 0), gap=0.006, back=0.05)
Fq = [(j * 9 + i, j * 9 + i + 1, (j + 1) * 9 + i + 1, (j + 1) * 9 + i) for j in range(7) for i in range(8)]
ob = D.make('bea_apron_bib', P, Fq, M['apron']); D.solidify(ob, 0.003, 0.0); parts['bib'] = ob
# straps: from the bib's top corners over the shoulders
for sg in (1, -1):
    top = P[7 * 9 + (8 if sg == 1 else 0)]
    sh = B.bone(('L' if sg == 1 else 'R') + '_Upperarm')
    path = np.array([top, top + [sg * 0.012, 0.03, 0.05], [sh[0] - sg * 0.055, sh[1] - 0.02, sh[2] + 0.075], [sh[0] - sg * 0.06, sh[1] + 0.07, sh[2] + 0.05]])
    path, _, _ = G.place_on(Vj, Fj, path, along=G.unit([-sg * 0.2, 0.3, -1]), gap=0.005, back=0.08)
    sp = G.resample_chain(path, 10)
    w = 0.012
    side = G.unit(np.cross(np.gradient(sp, axis=0), np.tile([0, 0, 1.0], (10, 1))))
    V, F = G.loft([sp + side * w, sp - side * w], closed=False)
    ob = D.make('bea_strap_' + ('L' if sg == 1 else 'R'), V, F, M['apron']); D.solidify(ob, 0.003, 0.0); parts['strap' + str(sg)] = ob
# the pocket on her right front (the picture's left)
gx = np.linspace(-0.15, -0.05, 6); gz = np.linspace(dz(0.52), dz(0.64), 6)
grid = np.array([[x_, -0.5, z_] for z_ in gz for x_ in gx])
Pp, _, hit = G.place_on(Va, Fa, grid, along=(0, 1, 0), gap=0.004, back=0.05)
Fq = [(j * 6 + i, j * 6 + i + 1, (j + 1) * 6 + i + 1, (j + 1) * 6 + i) for j in range(5) for i in range(5)]
ob = D.make('bea_pocket', Pp, Fq, M['apron']); D.solidify(ob, 0.003, 0.0); parts['pocket'] = ob

# ------------------------------------------------------------------ belt over the apron, its buckle, and the brass scale
rings = []
for zz in (z_belt - 0.02, z_belt + 0.02):
    P, r, a = section_ring(Vj, Fj, zz, c0, n=48)
    rr = smooth_ring(r, 2, 2) + 0.012
    rings.append(np.column_stack([c0[0] + rr * np.cos(a), c0[1] + rr * np.sin(a), np.full(48, zz)]))
V, F = G.loft(rings, True)
ob = D.make('bea_belt', V, F, M['belt']); D.solidify(ob, 0.004, 1.0); parts['belt'] = ob
yb = rings[0][:, 1].min()
V, F = G.box((0.0, yb - 0.006, z_belt), (0.05, 0.008, 0.045))
parts['buckle'] = D.make('bea_buckle', V, F, M['brass'])
V, F = G.box((-0.015, yb - 0.004, z_belt - 0.07), (0.03, 0.005, 0.1))
parts['belt_end'] = D.make('bea_belt_end', V, F, M['belt'])
# the scale hangs from the belt at her left front: a hook, a post, a beam and two pans on strings
k = int(np.argmin(np.abs(rings[0][:, 0] - 0.09) + 10 * (rings[0][:, 1] > cy)))
hp = rings[0][k] + [0.0, -0.012, -0.01]
# hang it clear in front of the apron
fr_ap, _, hit_ = G.place_on(Va, Fa, np.array([[0.09, -0.5, hp[2] - 0.1], [0.09, -0.5, hp[2] - 0.05]]), along=(0, 1, 0), gap=0.0, back=0.05)
y_ap = float(fr_ap[:, 1].min()) if hit_.any() else hp[1]
hp[1] = min(hp[1], y_ap - 0.03)
post_top, post_bot = hp, hp + [0.0, -0.005, -0.12]
# it hangs from a brass ring on the belt by a short link (nothing floats)
bring = rings[0][k] + [0.0, -0.004, -0.004]
sc0 = [G.torus(bring, (1, 0, 0), 0.010, 0.0022, 14, 6), G.cylinder(bring + [0, -0.006, -0.008], post_top + [0, 0, 0.004], 0.0022, 6),
       G.torus(post_top + [0, 0, 0.006], (1, 0, 0), 0.006, 0.0018, 12, 6)]
sc = []
sc.append(G.cylinder(post_top, post_bot, 0.004, 8))
beam_c = post_top + [0, -0.006, -0.028]
sc.append(G.cylinder(beam_c + [-0.06, 0, 0], beam_c + [0.06, 0, 0], 0.003, 8))
sc.append(G.sphere(beam_c, 0.007, 6, 10))
pans = []
for sx in (-0.06, 0.06):
    pc = beam_c + [sx, 0, -0.07]
    for ang in (0, 2.1, 4.2):
        q = pc + [0.022 * np.cos(ang), 0.022 * np.sin(ang), 0.003]
        sc.append(G.cylinder(beam_c + [sx, 0, 0], q, 0.0009, 4))
    pans.append(G.lathe([(0.0, -0.004), (0.016, -0.004), (0.024, 0.002), (0.025, 0.004)], 16, centre=pc, cap_top=True, cap_bottom=False))
parts['scale'] = D.make('bea_scale', *G.merge(sc0 + sc + pans), M['brass'])

# ------------------------------------------------------------------ hair: dark, parted, a low bun at the nape
top = co[:, 2].max()
hb = co[(co[:, 2] > top - 0.02)].mean(0)
def hairpred(k, r, c):
    if r not in (44,):
        return False
    if c[1] < hb[1] - 0.035 and c[2] < eye_z + 0.06:
        return False
    return c[2] > z_neck1 + 0.0
mask = B.faces_where(hairpred)
offh = lambda P, N: 0.007 + 0.008 * np.clip((np.abs(P[:, 0]) - 0.05) / 0.04, 0, 1)
V, F, src = G.shell(co, faces, mask, 0.008, smooth_iters=8, offset_fn=offh, min_off=0.005)
Nh = G.vertex_normals(V, F)
V = V + Nh * (0.0015 * np.sin(np.arctan2(V[:, 0], V[:, 1] - hb[1]) * 30))[:, None]
parts['hair'] = D.make('bea_hair', V, F, M['hair'], src); D.solidify(parts['hair'], 0.004, -1.0)
back = co[np.array([i for i in range(B.n) if 44 in B.vsets[i]])]
nape = np.array([0.0, back[:, 1].max() + 0.015, z_neck1 + 0.035])
V, F = G.sphere(nape, 0.04, 8, 14, squash=(1.1, 0.8, 0.75))
Nb = G.vertex_normals(V, F)
V = V + Nb * (0.004 * np.sin(np.arctan2(V[:, 2] - nape[2], V[:, 0]) * 6))[:, None]
parts['bun'] = D.make('bea_bun', V, F, M['hair'])

# ------------------------------------------------------------------ the straw hat: a wide brim and a crown with a navy band
hc = np.array([0.0, hb[1] + 0.004, 0.0])
z_hat = eye_z + 0.085
P, r, a = section_ring(co, faces, z_hat, hc[:2], n=48)
r = smooth_ring(r, 2, 3) + 0.014
rb = float(r.mean())
crown_prof = [(rb, z_hat - 0.004), (rb + 0.004, z_hat + 0.03), (rb + 0.002, z_hat + 0.07), (rb - 0.01, z_hat + 0.095),
              (rb - 0.03, z_hat + 0.105), (0.0, z_hat + 0.108)]
V, F = G.lathe(crown_prof, 40, centre=hc, cap_top=False, cap_bottom=True)
Nn_ = G.vertex_normals(V, F)
V = V + Nn_ * (0.0015 * np.sin(np.arctan2(V[:, 1] - hc[1], V[:, 0]) * 60) * np.sin(V[:, 2] * 400))[:, None]
ob = D.make('bea_hat_crown', V, F, M['straw']); D.solidify(ob, 0.004, -1.0); parts['crown'] = ob
V, F = G.lathe([(rb + 0.002, z_hat + 0.002), (rb + 0.004, z_hat + 0.026)], 40, centre=hc, cap_top=False, cap_bottom=False)
ob = D.make('bea_hat_band', V, F, M['hat_band']); D.solidify(ob, 0.003, -1.0); parts['band'] = ob
brim_prof = [(rb - 0.004, z_hat + 0.0), (rb + 0.06, z_hat - 0.004), (rb + 0.14, z_hat - 0.012), (0.27, z_hat - 0.03)]
V, F = G.lathe(brim_prof, 56, centre=hc, cap_top=False, cap_bottom=False)
ripple = 0.006 * np.sin(np.arctan2(V[:, 1] - hc[1], V[:, 0]) * 3) * np.clip((np.hypot(V[:, 0], V[:, 1] - hc[1]) - rb) / 0.15, 0, 1)
V[:, 2] += ripple
ob = D.make('bea_hat_brim', V, F, M['straw']); D.solidify(ob, 0.005, 0.0); parts['brim'] = ob

skin = D.material('bea_skin', '#E6AD8B', 0.55, 0.0, 0.45)
B.ob.data.materials[0] = skin
lift_all(SOLE)
bpy.context.scene['sole_m'] = SOLE
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(RUN, 'work', 'bea', 'bea_dressed.blend'), compress=True)
print('parts', sorted(parts), 'tris', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'))
