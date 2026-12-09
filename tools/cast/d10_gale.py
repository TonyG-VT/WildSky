"""d10_gale.py: Captain Gale's clothes, hair, cap and gear, made by script over her base body (separate pieces, as the
user asked: "like a person puts on clothes"), from her passed look (look/cast/captain-gale.jpg, the line-up's sizes).

  blender.sh -b --factory-startup --python d10_gale.py -- RUN
Reads RUN/work/gale/gale_body.blend, RUN/rig-gale/work/joints.json. Writes RUN/work/gale/gale_dressed.blend.
Heights below are barefoot (her boots' soles lift everything by SOLE at the end); "dressed" numbers are the line-up's.
"""
import bpy, os, sys, json
import numpy as np
RUN = sys.argv[sys.argv.index('--') + 1]
sys.path.insert(0, os.path.join(RUN, 'scripts'))
import glib as G
import dress_lib as D
from dress_common import Body, section_ring, smooth_ring, sole, lift_all, ARMS, HANDS, FEET, HEAD

B = Body(RUN, 'gale')
co, faces, reg, nrm = B.co, B.faces, B.reg, B.nrm
SOLE = 0.028
dz = lambda h: h - SOLE                     # a dressed height on the line-up -> this body's height
z_hip, z_knee, z_ank = B.j('hip')[2], B.j('knee')[2], B.j('ankle')[2]
z_neck0, z_neck1, z_chin = B.j('neck_base')[2], B.j('neck_top')[2], B.j('chin')[2]
z_sh = B.j('shoulder')[2]
z_belt = dz(0.956); z_hem = dz(0.385); z_boot = dz(0.300); z_cuff_b = dz(0.235)
z_sweater_bot = dz(0.875); z_turtle = z_chin - 0.012
mid_y = lambda z: float(np.median(co[(np.abs(co[:, 2] - z) < 0.01) & (np.abs(co[:, 0]) < 0.03), 1]))

M = {k: D.material('gale_' + k, *v) for k, v in {
    'coat': ('#57806F', 0.9, 0.0, 0.25), 'coat_lining': ('#2F4A42', 0.9), 'sweater': ('#E9DCC2', 0.95, 0.0, 0.4),
    'scarf': ('#A43A42', 0.85, 0.0, 0.2), 'trousers': ('#3F2C22', 0.92), 'boots': ('#7A4A2B', 0.62), 'boot_cuff': ('#6A3E25', 0.66),
    'sole': ('#3B2A20', 0.8), 'cap': ('#2D3650', 0.85, 0.0, 0.2), 'cap_band': ('#7A5236', 0.6), 'visor': ('#2B2019', 0.5),
    'brass': ('#C49A48', 0.35, 1.0), 'hair': ('#BEBDB8', 0.6), 'belt': ('#5C3622', 0.6), 'rope': ('#C9A77A', 0.95),
    'leather': ('#6B4026', 0.6)}.items()}

parts = {}
# ------------------------------------------------------------------ trousers: hips to inside the boots
mask = B.faces_where(lambda k, r, c: (r in (256, 257) or (r == 258 and c[2] < z_belt + 0.015)) and c[2] > z_boot - 0.06)
V, F, src = G.shell(co, faces, mask, 0.009, smooth_iters=8)
parts['trousers'] = D.make('gale_trousers', V, F, M['trousers'], src)
D.solidify(parts['trousers'], 0.003, 1.0, rim=True)

# ------------------------------------------------------------------ sweater: chest and middle, turtleneck to the chin
mask = B.faces_where(lambda k, r, c: (r in (259, 260) or (r == 258 and c[2] > z_sweater_bot) or (r == 6 and c[2] < z_turtle)) and r not in (262, 263))
off = lambda P, N: 0.012 + 0.004 * np.clip((P[:, 2] - z_sweater_bot) / 0.2, 0, 1)
V, F, src = G.shell(co, faces, mask, 0.012, smooth_iters=10, offset_fn=off)
# cable-knit ribs: vertical cables down the front (soft bumps that follow the body), the turtleneck rolled
ang = np.arctan2(V[:, 1] - mid_y(1.1), V[:, 0])
front = np.clip(-np.sin(ang), 0, 1)
cab = (0.5 + 0.5 * np.cos(V[:, 0] / 0.028 * np.pi)) * front * 0.003 * (V[:, 2] < z_neck0)
Nv = G.vertex_normals(V, F)
V = V + Nv * cab[:, None]
parts['sweater'] = D.make('gale_sweater', V, F, M['sweater'], src)
D.solidify(parts['sweater'], 0.004, 1.0)

# ------------------------------------------------------------------ boots: lofted round the foot and leg (one toe box)
from dress_common import boot_loft
for S in 'LR':
    V, F = boot_loft(B, S, z_boot, grow=0.008, top_grow=0.012)
    ob = D.make('gale_boot_' + S, V, F, M['boots'])
    D.solidify(ob, 0.003, -1.0)
    parts['boot_' + S] = ob
for S, sg in (('L', 1), ('R', -1)):
    # the turned-down cuff: a wider ring band between z_cuff_b and z_boot
    c = np.array([B.bone(S + '_Calf')[0] * 0 + np.median(co[(np.abs(co[:, 2] - z_boot) < 0.01) & (co[:, 0] * sg > 0.01), 0]),
                  np.median(co[(np.abs(co[:, 2] - z_boot) < 0.01) & (co[:, 0] * sg > 0.01), 1])])
    rings = []
    for zz, grow in ((z_cuff_b, 0.020), (z_cuff_b + 0.012, 0.022), (z_boot - 0.006, 0.020), (z_boot + 0.004, 0.012)):
        res = section_ring(co, faces, zz, c, n=32, side=sg)
        P, r, a = res
        r = smooth_ring(r, 2, 3) + grow
        rings.append(np.column_stack([c[0] + r * np.cos(a), c[1] + r * np.sin(a), np.full(len(a), zz)]))
    V, F = G.loft(rings, True)
    ob = D.make('gale_bootcuff_' + S, V, F, M['boot_cuff'])
    D.solidify(ob, 0.004, -1.0)
    parts['bootcuff_' + S] = ob
    parts['sole_' + S] = sole(B, S, SOLE, heel=0.0, grow=0.011, name='gale_sole_' + S, mat=M['sole'])

# ------------------------------------------------------------------ the coat: open front, long skirt, lapels, cuffs
def gap(z):
    """Half the width of the open front at height z (from the line-up: close at the collar, the belt shows 16 cm,
    the trousers 30 cm at the knee)."""
    return float(np.interp(z, [z_hem, z_knee, z_hip, z_belt, dz(1.15), z_neck0], [0.15, 0.13, 0.085, 0.075, 0.07, 0.05]))

cy = mid_y(1.05)
mask = B.faces_where(lambda k, r, c: (r in (259, 260, 263, 262) or (r == 258 and c[2] > z_hip - 0.02))
                     and not (c[1] < cy and abs(c[0]) < gap(c[2]) and r in (258, 259)))
offc = lambda P, N: 0.024 + 0.008 * np.clip((P[:, 2] - z_belt) / 0.3, 0, 1) * (np.abs(P[:, 0]) < 0.2)
V, F, src = G.shell(co, faces, mask, 0.024, smooth_iters=14, offset_fn=offc, min_off=0.02)
coat_top = (V, F, src)
# the skirt: from the torso shell's own lower edge (an open chain from one front edge round the back to the other),
# lofted down to the hem, opening wider to the front
Vt, Ft, st = coat_top
chain = G.bottom_chain(Vt, Ft)
legF = [f for f, r in zip(faces, reg) if r in (256, 257, 258, 288)]       # the legs and hips only (not the hands)
if Vt[chain[0], 0] > Vt[chain[-1], 0]:
    chain = chain[::-1]                      # start at her right (-X) front edge
ring0 = Vt[chain]
m0 = len(ring0)
a0 = np.unwrap(np.arctan2(ring0[:, 1] - cy, ring0[:, 0]))
r0 = np.hypot(ring0[:, 0], ring0[:, 1] - cy)
z0 = ring0[:, 2]
NR = 10
rings = [ring0]
for k in range(1, NR + 1):
    t = k / NR
    zz = z0 * (1 - t) + z_hem * t
    zm = float(zz.mean())
    res = section_ring(co, legF, zm, (0.0, cy), n=96)
    aa = -np.pi + (np.arange(96) + 0.5) * 2 * np.pi / 96
    rleg = np.interp(np.mod(a0 + np.pi, 2 * np.pi) - np.pi, aa, smooth_ring(res[1], 4, 4), period=2 * np.pi)
    flare = 0.03 + 0.07 * t
    r = np.maximum(r0 * (1 - t) + (rleg + flare) * t, rleg + 0.025)
    back = np.clip(np.sin(a0), 0, 1)
    r = np.maximum(r, r0 * (1 - 0.15 * t) * (back > 0.3))
    x = r * np.cos(a0); y = cy + r * np.sin(a0)
    # the front edges: out to the opening's line at that height
    for end in (0, m0 - 1):
        g = gap(zz[end])
        if abs(x[end]) < g:
            x[end] = np.sign(x[end] if abs(x[end]) > 1e-4 else (1 if end else -1)) * g
    # the next points in from each end follow, so the edge stays straight
    for end, step in ((0, 1), (m0 - 1, -1)):
        for j in range(1, 3):
            i = end + step * j
            g = gap(zz[i]) + 0.012 * j
            if abs(x[i]) < g and y[i] < cy:
                x[i] = np.sign(x[end]) * g
    rings.append(np.column_stack([x, y, zz - 0.006 * np.sin(np.clip(a0, -np.pi, 0)) * t]))
Vs, Fs = G.loft(rings, closed=False)
nt = len(Vt)
remap = {i: int(chain[i]) for i in range(m0)}
Vall = np.vstack([Vt, Vs[m0:]])
def vid(i):
    return remap[i] if i < m0 else nt + i - m0
Fall = list(Ft) + [tuple(vid(i) for i in f) for f in Fs]
srcall = np.concatenate([st, np.full(len(Vs) - m0, -1)])
coat = D.make('gale_coat', Vall, Fall, M['coat'], srcall)
D.solidify(coat, 0.006, 1.0, rim=True, inner_mat=M['coat_lining'])
parts['coat'] = coat

# lapels: the coat's front edges turned back: a raised band 7 cm wide at the collar narrowing to nothing at the belt,
# with a rolled fold along the edge
Vc = np.array([v.co[:] for v in coat.data.vertices]); Nc = np.array([v.normal[:] for v in coat.data.vertices])
for S, sg in (('L', 1), ('R', -1)):
    zz = np.linspace(z_belt + 0.05, z_neck0 - 0.005, 14)
    edge = []
    for z_ in zz:
        g = gap(z_)
        sel = (np.abs(Vc[:, 2] - z_) < 0.012) & (Vc[:, 1] < cy) & (Vc[:, 0] * sg > 0)
        if not sel.any():
            continue
        cand = np.where(sel)[0]
        k_ = cand[np.argmin(np.abs(Vc[cand, 0]) )]
        edge.append(Vc[k_] + Nc[k_] * 0.004)
    edge = np.array(edge)
    if len(edge) > 3:
        V, F = G.ring_tube(edge, 0.006, 6, closed=False, normals=np.tile([sg, -1.0, 0], (len(edge), 1)))
        ob = D.make('gale_lapel_' + S, V, F, M['coat']); parts['lapel_' + S] = ob
# collar: a band standing round the neck base, open at the front
c0 = (0.0, mid_y(z_neck0))
res = section_ring(co, faces, z_neck0 + 0.01, c0, n=36)
P, r, a = res
r = smooth_ring(r, 2, 3)
opn = np.sin(a) < -0.85
rings = []
for zz, grow in ((z_neck0 - 0.01, 0.045), (z_neck0 + 0.035, 0.05), (z_neck0 + 0.055, 0.062)):
    rings.append(np.column_stack([c0[0] + (r + grow) * np.cos(a), c0[1] + (r + grow) * np.sin(a), np.full(len(a), zz)]))
start = int(np.argmax(np.where(opn, -1, a)))
ordr = np.argsort(np.mod(a - (-np.pi / 2) - 0.6, 2 * np.pi))
sel = ~opn[ordr]
rings = [rg[ordr][sel] for rg in rings]
V, F = G.loft(rings, closed=False)
ob = D.make('gale_collar', V, F, M['coat'])
D.solidify(ob, 0.006, 0.0)
parts['collar'] = ob
# cuffs: wide turned-up cuffs at the wrists
for S, sg in (('L', 1), ('R', -1)):
    e, w = B.bone(S + '_Forearm'), B.bone(S + '_Hand')
    ax = G.unit(w - e)
    prof = [(0.050, -0.075), (0.054, -0.06), (0.056, -0.004), (0.052, 0.006)]
    ref = np.array([0, 0, 1.0])
    x = G.unit(np.cross(ref, ax)); y = np.cross(ax, x)
    V, F = G.lathe(prof, 20, centre=w - ax * 0.012, axis_frame=np.column_stack([x, y, ax]), cap_top=False, cap_bottom=False)
    ob = D.make('gale_cuff_' + S, V, F, M['coat'])
    D.solidify(ob, 0.005, -1.0)
    parts['cuff_' + S] = ob

# buttons (double-breasted, brass) and a flap pocket on her right hip
btn = []
for (x_, h_) in ((0.125, 1.02), (0.125, 0.90), (-0.125, 1.02), (-0.125, 0.90), (0.15, 0.80), (-0.15, 0.80)):
    z_ = dz(h_)
    sel = (np.abs(co[:, 2] - z_) < 0.015) & (co[:, 1] < cy) & (np.abs(co[:, 0] - x_) < 0.02)
    y_ = co[sel, 1].min() - 0.032 if sel.any() else cy - 0.16
    V, F = G.lathe([(0.0, 0.0), (0.011, 0.0), (0.012, 0.003), (0.008, 0.006), (0.0, 0.0065)], 16,
                   centre=(x_, y_, z_), axis_frame=np.column_stack([[1, 0, 0], [0, 0, 1], [0, -1, 0]]))
    btn.append((V, F))
V, F = G.merge(btn)
parts['buttons'] = D.make('gale_buttons', V, F, M['brass'])
Vc = np.array([v.co[:] for v in coat.data.vertices]); Nc = np.array([v.normal[:] for v in coat.data.vertices])
for S, sg in (('L', 1), ('R', -1)):
    zz = dz(0.86)
    xs = np.linspace(0.13, 0.22, 7) * sg
    top = G.project_out(np.column_stack([xs, np.full(7, cy - 0.2), np.full(7, zz + 0.022)]), Vc, Nc, 0.003)
    bot = G.project_out(np.column_stack([xs, np.full(7, cy - 0.2), np.full(7, zz - 0.022)]), Vc, Nc, 0.007)
    V, F = G.loft([top, bot], closed=False)
    ob = D.make('gale_pocket_' + S, V, F, M['coat']); D.solidify(ob, 0.004, 0.0); parts['pocket_' + S] = ob

# ------------------------------------------------------------------ belt (on the sweater) and its brass buckle
Vsw = np.array([v.co[:] for v in parts['sweater'].data.vertices])
Fsw = [tuple(p.vertices) for p in parts['sweater'].data.polygons]
c0 = (0.0, mid_y(z_belt))
rings = []
for zz in (z_belt - 0.022, z_belt + 0.022):
    P, r, a = section_ring(Vsw, Fsw, zz, c0, n=48)
    r = smooth_ring(r, 2, 2) + 0.003
    rings.append(np.column_stack([c0[0] + r * np.cos(a), c0[1] + r * np.sin(a), np.full(len(a), zz)]))
V, F = G.loft(rings, True)
ob = D.make('gale_belt', V, F, M['belt'])
D.solidify(ob, 0.004, 1.0)
parts['belt'] = ob
belt_rings = [r_.copy() for r_ in rings]
yb = rings[0][:, 1].min()
V1, F1 = G.box((0, yb - 0.006, z_belt), (0.058, 0.008, 0.05))
V2, F2 = G.box((0, yb - 0.010, z_belt), (0.040, 0.004, 0.032))
parts['buckle'] = D.make('gale_buckle', *G.merge([(V1, F1)]), M['brass'])
parts['belt_hole'] = D.make('gale_buckle_inner', V2, F2, M['belt'])

# ------------------------------------------------------------------ neckerchief: band, knot, two tails
c0 = (0.0, mid_y(z_neck0 + 0.03))
P, r, a = section_ring(co, faces, z_neck0 + 0.03, c0, n=32)
r = smooth_ring(r, 2, 2) + 0.016
band = np.column_stack([c0[0] + r * np.cos(a), c0[1] + r * np.sin(a), np.full(len(a), z_neck0 + 0.03) + 0.025 * np.clip(np.sin(a), 0, 1)])
V, F = G.ring_tube(band, 0.012, 8, closed=True)
yk = band[:, 1].min()
Vk, Fk = G.sphere((0, yk - 0.008, z_neck0 + 0.012), 0.022, 8, 12, squash=(1.1, 0.75, 0.9))
tails = []
for sg in (1, -1):
    t0 = np.array([0.012 * sg, yk - 0.012, z_neck0 + 0.0])
    pts = np.array([t0, t0 + [0.025 * sg, -0.012, -0.05], t0 + [0.04 * sg, -0.016, -0.10], t0 + [0.03 * sg, -0.018, -0.135]])
    w = np.array([0.03, 0.045, 0.04, 0.0])
    left = pts + np.column_stack([w * 0.5, np.zeros(4), np.zeros(4)])
    right = pts - np.column_stack([w * 0.5, np.zeros(4), np.zeros(4)])
    tails.append(G.loft([left, right], closed=False))
Vn, Fn = G.merge([(V, F), (Vk, Fk)] + tails)
ob = D.make('gale_scarf', Vn, Fn, M['scarf'])
parts['scarf'] = ob

# ------------------------------------------------------------------ hair: grey, swept back under the cap, a long braid
top = co[:, 2].max()
hb = co[(co[:, 2] > top - 0.02)].mean(0)
eye_z = B.j('eye_L')[2]
# the scalp from the brow back, down over the ears to the jaw at the sides, to the nape behind
ears = np.array([i for i in range(B.n) if 29 in B.vsets[i]])
for S, sg in (('L', 1), ('R', -1)):
    e_ = ears[co[ears, 0] * sg > 0]
    root = co[e_][np.argsort(np.abs(co[e_, 0]))[:12]].mean(0)
    co[e_] = root + (co[e_] - root) * np.array([0.35, 0.6, 0.75])
B.ob.data.vertices.foreach_set('co', co.astype(np.float32).ravel()); B.ob.data.update()
nrm = G.vertex_normals(co, faces)
def hairpred(k, r, c):
    if r not in (44,):
        return False
    front = c[1] < hb[1] - 0.04
    if front and c[2] < eye_z + 0.055:          # leave the forehead and face bare
        return False
    if c[2] < z_chin + 0.03 and c[1] < hb[1] + 0.02:
        return False
    return c[2] > z_neck1 - 0.02
mask = B.faces_where(hairpred)
offh = lambda P, N: 0.008 + 0.016 * np.clip((np.abs(P[:, 0]) - 0.05) / 0.04, 0, 1) * np.clip((eye_z + 0.07 - P[:, 2]) / 0.05, 0, 1)
V, F, src = G.shell(co, faces, mask, 0.009, smooth_iters=10, offset_fn=offh, min_off=0.006)
Nh = G.vertex_normals(V, F)
wav = 0.0025 * np.sin(V[:, 2] / 0.012 + V[:, 0] * 40)
V = V + Nh * wav[:, None]
parts['hair'] = D.make('gale_hair', V, F, M['hair'], src)
D.solidify(parts['hair'], 0.004, -1.0)
# the braid: from behind her right ear down over the front of her right shoulder to her chest (line-up: its end
# at about 1.126 m dressed)
ear_R = co[np.array([i for i in range(B.n) if 29 in B.vsets[i] and co[i, 0] < 0])].mean(0)
p0 = ear_R + [-0.012, 0.02, -0.03]
sh = B.bone('R_Upperarm')
path = np.array([p0, p0 + [-0.02, -0.01, -0.06], [sh[0] + 0.03, sh[1] - 0.075, z_sh + 0.02],
                 [sh[0] + 0.05, sh[1] - 0.10, z_sh - 0.07], [sh[0] + 0.065, sh[1] - 0.11, dz(1.135)]])
# over the coat: every point below the neck kept 2.2 cm in front of the coat's outside
Vco = coat_top[0]; Nco = G.vertex_normals(coat_top[0], coat_top[1])
for k_ in range(2, len(path)):
    q = G.project_out(path[k_:k_ + 1], Vco, Nco, 0.024)[0]
    path[k_] = q
# a smooth path through those points
tt = np.linspace(0, 1, 40)
from numpy.polynomial import polynomial as Pn
kk = np.linspace(0, 1, len(path))
sp = np.column_stack([np.interp(tt, kk, path[:, i]) for i in range(3)])
for _ in range(6):
    sp[1:-1] = 0.25 * sp[:-2] + 0.5 * sp[1:-1] + 0.25 * sp[2:]
V, F = G.braid(sp, 0.042, links_per_m=30)
parts['braid'] = D.make('gale_braid', V, F, M['hair'])
V, F = G.cylinder(sp[-4] , sp[-6], 0.011, 12)
parts['braid_tie'] = D.make('gale_braid_tie', V, F, M['leather'])
Vt_, Ft_ = G.sphere(sp[-1] + [0, 0, -0.01], 0.014, 6, 10, squash=(1, 1, 1.6))
parts['braid_tip'] = D.make('gale_braid_tip', Vt_, Ft_, M['hair'])

# ------------------------------------------------------------------ the captain's cap
head_pts = co[np.array([i for i in range(B.n) if B.vsets[i] & {44} and co[i, 2] > eye_z + 0.03])]
hc = np.array([0.0, np.median(head_pts[:, 1]), 0.0])
z_band = eye_z + 0.072
P, r, a = section_ring(co, faces, z_band, hc[:2], n=40)
r = smooth_ring(r, 2, 3) + 0.016
tilt = lambda pts: pts            # worn level
band_lo = np.column_stack([hc[0] + r * np.cos(a), hc[1] + r * np.sin(a), np.full(40, z_band - 0.004)])
band_hi = np.column_stack([hc[0] + (r + 0.004) * np.cos(a), hc[1] + (r + 0.004) * np.sin(a), np.full(40, z_band + 0.040)])
V, F = G.loft([band_lo, band_hi], True)
ob = D.make('gale_cap_band', V, F, M['cap_band']); D.solidify(ob, 0.004, -1.0); parts['cap_band'] = ob
# the crown: puffs out wider than the band, flat on top, a little higher at the front
crown = []
for zz, grow, lift in ((z_band + 0.038, 0.004, 0.0), (z_band + 0.062, 0.030, 0.006), (z_band + 0.090, 0.046, 0.012),
                       (z_band + 0.112, 0.040, 0.014), (z_band + 0.122, 0.020, 0.012), (z_band + 0.125, -0.03, 0.01)):
    rr = np.maximum(r + grow, 0.01)
    fr = np.clip(-np.sin(a), 0, 1)
    crown.append(np.column_stack([hc[0] + rr * np.cos(a), hc[1] + rr * np.sin(a) - 0.008 * fr * (grow > 0), zz + lift * fr]))
V, F = G.loft(crown, True, cap_bottom=True)
ob = D.make('gale_cap', V, F, M['cap']); D.solidify(ob, 0.003, -1.0); parts['cap'] = ob
# the visor: a curved plate out from the band's front, dipping a little
front = np.where(np.sin(a) < -0.45)[0]
front = front[np.argsort(a[front])]
inner = band_lo[front] + [0, 0, 0.004]
outer = inner + np.column_stack([np.cos(a[front]) * 0.035, np.sin(a[front]) * 0.055, np.full(len(front), -0.018)])
V, F = G.loft([inner, outer], closed=False)
ob = D.make('gale_visor', V, F, M['visor']); D.solidify(ob, 0.004, 0.0); parts['visor'] = ob
# the brass badge on the crown's front: a disc with a raised sail
yb = (crown[2][:, 1]).min()
V, F = G.lathe([(0.0, 0.0), (0.018, 0.0), (0.019, 0.002), (0.016, 0.004), (0.0, 0.0045)], 20,
               centre=(0.0, yb + 0.004, z_band + 0.070), axis_frame=np.column_stack([[1, 0, 0], [0, 0, 1], [0, -1, 0]]))
Vs_ = np.array([[0.0, yb - 0.003, z_band + 0.060], [0.0, yb - 0.003, z_band + 0.083], [0.010, yb - 0.003, z_band + 0.062]])
Vsail, Fsail = Vs_, [(0, 1, 2)]
parts['badge'] = D.make('gale_badge', *G.merge([(V, F)]), M['brass'])

# ------------------------------------------------------------------ the spyglass and the rope coil, both hung from the belt
# (the user's check: nothing floats; every prop hangs from a belt, ring or chain, or sits in a hand)
def belt_point(x):
    lo = belt_rings[0]
    k = int(np.argmin(np.abs(lo[:, 0] - x) + 10 * (lo[:, 1] > cy)))
    return lo[k].copy()
bp = belt_point(0.085)
p_top = np.array([0.108, bp[1] - 0.036, z_belt - 0.040]); p_bot = p_top + np.array([0.034, 0.004, -0.205])
segs = [(0.0, 0.017, M['brass']), (0.22, 0.015, M['leather']), (0.42, 0.0155, M['brass']), (0.62, 0.0135, M['brass']), (0.82, 0.012, M['brass'])]
sp_parts = {}
for k, (t, rad, mat) in enumerate(segs):
    t1 = segs[k + 1][0] if k + 1 < len(segs) else 1.0
    V, F = G.cylinder(p_top + (p_bot - p_top) * t, p_top + (p_bot - p_top) * t1, rad, 16)
    sp_parts.setdefault(mat.name, []).append((V, F))
for mn, lst in sp_parts.items():
    V, F = G.merge(lst)
    parts['spyglass_' + mn] = D.make('gale_spyglass' + ('' if 'brass' in mn else '_grip'), V, F, bpy.data.materials[mn])
# its leather loop round the barrel near the top, and the strap from the belt's lower edge down to the loop
ax_sg = G.unit(p_bot - p_top)
loop_c = p_top + (p_bot - p_top) * 0.12
V1, F1 = G.torus(loop_c, ax_sg, 0.0205, 0.0035, 18, 6)
loop_top = loop_c + np.array([-0.012, -0.004, 0.012])
V2, F2 = G.strap([bp + [0.0, -0.004, 0.006], bp + [0.008, -0.018, -0.012], loop_top], 0.016, 0.003, face=(0, -1, 0))
parts['spyglass_strap'] = D.make('gale_spyglass_strap', *G.merge([(V1, F1), (V2, F2)]), M['leather'])
# rope: a few coils hanging from a leather tie on the belt, at her left front inside the coat's opening
bp2 = belt_point(0.035)
rc = bp2 + np.array([0.008, -0.034, -0.078])
coils = []
for k in range(4):
    th = np.linspace(0, 2 * np.pi, 33)
    rr_ = 0.045 + 0.004 * k
    pts = np.column_stack([rc[0] + rr_ * 0.55 * np.cos(th) + 0.004 * k, rc[1] - 0.004 * k + 0.0 * th, rc[2] + rr_ * np.sin(th) - 0.004 * k])
    V, F = G.ring_tube(pts[:-1], 0.0065, 6, closed=True, normals=G.unit(np.column_stack([np.cos(th[:-1]), np.zeros(32), np.sin(th[:-1])])))
    coils.append((V, F))
V, F = G.merge(coils)
parts['rope'] = D.make('gale_rope', V, F, M['rope'])
coil_top = rc + np.array([0.0, -0.006, 0.046])
V1, F1 = G.torus(coil_top, (1, 0, 0), 0.016, 0.0035, 14, 6)
V2, F2 = G.strap([bp2 + [0.0, -0.004, 0.006], bp2 + [0.0, -0.02, -0.012], coil_top + [0.0, 0.0, 0.014]], 0.014, 0.003, face=(0, -1, 0))
parts['rope_tie'] = D.make('gale_rope_tie', *G.merge([(V1, F1), (V2, F2)]), M['leather'])

# ------------------------------------------------------------------ the body: skin material; hide what clothes cover
skin = D.material('gale_skin', '#E3A98C', 0.55, 0.0, 0.45)
B.ob.data.materials[0] = skin
# finally, everything up onto the soles
lift_all(SOLE)
bpy.context.scene['sole_m'] = SOLE
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(RUN, 'work', 'gale', 'gale_dressed.blend'), compress=True)
print('parts', sorted(parts), 'tris', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'))
