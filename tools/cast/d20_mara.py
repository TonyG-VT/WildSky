"""d20_mara.py: Mara's clothes, hair, headband and tools, made by script over her base body (separate pieces), from her
passed look (look/cast/mara.jpg and the line-up's sizes).

  blender.sh -b --factory-startup --python d20_mara.py -- RUN
Reads RUN/work/mara/mara_body.blend, RUN/rig-mara/work/joints.json. Writes RUN/work/mara/mara_dressed.blend.
"""
import bpy, os, sys
import numpy as np
RUN = sys.argv[sys.argv.index('--') + 1]
sys.path.insert(0, os.path.join(RUN, 'scripts'))
import glib as G
import dress_lib as D
from dress_common import Body, section_ring, smooth_ring, sole, lift_all, boot_loft, FEET

B = Body(RUN, 'mara')
co, faces, reg = B.co, B.faces, B.reg
SOLE = 0.026
dz = lambda h: h - SOLE
z_hip, z_knee = B.j('hip')[2], B.j('knee')[2]
z_neck0, z_neck1, z_chin = B.j('neck_base')[2], B.j('neck_top')[2], B.j('chin')[2]
eye_z = B.j('eye_L')[2]
z_belt = dz(0.875); z_boot = dz(0.195); z_cuffbot = dz(0.215); z_cufftop = dz(0.262)
mid_y = lambda z: float(np.median(co[(np.abs(co[:, 2] - z) < 0.01) & (np.abs(co[:, 0]) < 0.03), 1]))
M = {k: D.material('mara_' + k, *v) for k, v in {
    'shirt': ('#E3D2B3', 0.95, 0.0, 0.3), 'trousers': ('#3D605D', 0.9, 0.0, 0.2), 'trouser_cuff': ('#62837E', 0.92),
    'patch': ('#A5532F', 0.95), 'boots': ('#8A5332', 0.6), 'sole': ('#3E2A1E', 0.8), 'laces': ('#5A3420', 0.8),
    'belt': ('#B5773D', 0.6), 'pouch': ('#BF8447', 0.62), 'brass': ('#B8913F', 0.35, 1.0), 'steel': ('#9A8A6A', 0.4, 1.0),
    'wood': ('#9C6A3C', 0.7), 'mallet': ('#B98450', 0.7), 'rope': ('#E2D7BF', 0.95), 'band': ('#7A4A30', 0.6),
    'headband': ('#B0553B', 0.9, 0.0, 0.2), 'hair': ('#3A2217', 0.75), 'pencil': ('#D9A441', 0.6), 'graphite': ('#3A3A3A', 0.5)}.items()}
parts = {}

# ------------------------------------------------------------------ trousers: loose work trousers, rolled at the ankle
mask = B.faces_where(lambda k, r, c: (r in (256, 257) or (r == 258 and c[2] < z_belt + 0.03)) and c[2] > z_boot - 0.03)
offt = lambda P, N: 0.012 + 0.014 * np.clip((z_knee + 0.05 - P[:, 2]) / 0.3, 0, 1)
V, F, src = G.shell(co, faces, mask, 0.012, smooth_iters=10, offset_fn=offt, min_off=0.009)
# cloth folds: soft vertical creases and a little bunching above the cuff
Nv = G.vertex_normals(V, F)
fold = 0.002 * np.sin(np.arctan2(V[:, 1], V[:, 0]) * 9) * (V[:, 2] < z_knee) + 0.003 * np.sin(V[:, 2] * 140) * np.clip((z_cufftop + 0.08 - V[:, 2]) / 0.08, 0, 1)
V = V + Nv * fold[:, None]
parts['trousers'] = D.make('mara_trousers', V, F, M['trousers'], src)
D.solidify(parts['trousers'], 0.003, 1.0)
for S, sg in (('L', 1), ('R', -1)):
    # the rolled cuff: a thick band at the bottom of each leg
    sl = (np.abs(co[:, 2] - z_cuffbot) < 0.02) & (co[:, 0] * sg > 0.01)
    c = co[sl, :2].mean(0)
    rings = []
    for zz, grow in ((z_cuffbot - 0.004, 0.021), (z_cuffbot + 0.004, 0.030), (z_cufftop - 0.006, 0.031), (z_cufftop + 0.002, 0.024)):
        P, r, a = section_ring(co, faces, zz, c, n=32, side=sg)
        r = smooth_ring(r, 2, 3) + grow
        rings.append(np.column_stack([c[0] + r * np.cos(a), c[1] + r * np.sin(a), np.full(len(a), zz)]))
    V, F = G.loft(rings, True)
    ob = D.make('mara_cuff_' + S, V, F, M['trouser_cuff']); D.solidify(ob, 0.004, -1.0); parts['cuff_' + S] = ob
    # the knee patch: a square stitched on the front of each knee
    kz = z_knee + 0.01
    Vt = np.array([v.co[:] for v in parts['trousers'].data.vertices]); Nt = np.array([v.normal[:] for v in parts['trousers'].data.vertices])
    kx = np.median(co[(np.abs(co[:, 2] - kz) < 0.02) & (co[:, 0] * sg > 0.02), 0])
    gx = np.linspace(kx - 0.045, kx + 0.045, 6); gz = np.linspace(kz - 0.055, kz + 0.045, 7)
    grid = np.array([[gx_, -0.3, gz_] for gz_ in gz for gx_ in gx])
    Ft_ = [tuple(p.vertices) for p in parts['trousers'].data.polygons]
    P, _, _ = G.place_on(Vt, Ft_, grid, along=(0, 1, 0), gap=0.0025, back=0.01)
    Fq = [(j * 6 + i, j * 6 + i + 1, (j + 1) * 6 + i + 1, (j + 1) * 6 + i) for j in range(6) for i in range(5)]
    ob = D.make('mara_patch_' + S, P, Fq, M['patch']); D.solidify(ob, 0.002, 0.0); parts['patch_' + S] = ob

# ------------------------------------------------------------------ shirt: cream linen, open collar, sleeves rolled
mask = B.faces_where(lambda k, r, c: (r in (259, 260, 263) or (r == 258 and c[2] > z_belt - 0.05) or (r == 6 and c[2] < z_neck0 + 0.025))
                     and not (r == 6 and c[1] < mid_y(z_neck0) - 0.02 and c[2] > z_neck0 - 0.01))
offs = lambda P, N: 0.013 + 0.006 * np.clip((P[:, 2] - z_belt) / 0.2, 0, 1)
V, F, src = G.shell(co, faces, mask, 0.013, smooth_iters=10, offset_fn=offs, min_off=0.009)
Nv = G.vertex_normals(V, F)
ang = np.arctan2(V[:, 1] - mid_y(1.0), V[:, 0])
folds = 0.003 * np.sin(ang * 7 + V[:, 2] * 30) * (V[:, 2] < z_belt + 0.12) + 0.002 * np.sin(V[:, 2] * 90 + V[:, 0] * 40)
V = V + Nv * folds[:, None]
parts['shirt'] = D.make('mara_shirt', V, F, M['shirt'], src)
D.solidify(parts['shirt'], 0.003, 1.0)
Vsh, Fsh = V, F
# the rolled sleeves: a thick roll at each sleeve's end
for S, sg in (('L', 1), ('R', -1)):
    sh, el = B.bone(S + '_Upperarm'), B.bone(S + '_Forearm')
    ax = G.unit(el - sh)
    p = el - ax * 0.005
    ref = np.array([0, 0, 1.0]); x = G.unit(np.cross(ref, ax)); y = np.cross(ax, x)
    rr = np.linalg.norm(co[np.array([i for i in range(B.n) if 263 in B.vsets[i] and co[i, 0] * sg > 0])] - p, axis=1)
    rad = float(np.percentile(rr[rr < 0.08], 30)) + 0.018
    V, F = G.lathe([(rad - 0.004, -0.03), (rad + 0.006, -0.025), (rad + 0.008, -0.005), (rad + 0.002, 0.004)], 20, centre=p,
                   axis_frame=np.column_stack([x, y, ax]), cap_top=False, cap_bottom=False)
    ob = D.make('mara_sleeve_roll_' + S, V, F, M['shirt']); D.solidify(ob, 0.004, -1.0); parts['roll_' + S] = ob
# the collar: two wide points folded over the shoulders, open at the front
c0 = (0.0, mid_y(z_neck0))
P, r, a = section_ring(co, faces, z_neck0 + 0.012, c0, n=40)
r = smooth_ring(r, 2, 3)
fr = np.sin(a)
rings = []
for zz, grow, drop in ((z_neck0 + 0.012, 0.016, 0.0), (z_neck0 + 0.028, 0.03, 0.0), (z_neck0 + 0.006, 0.065, 0.03)):
    z_ = np.full(len(a), zz) - drop * np.clip(-fr, 0, 1) * 0.8
    rings.append(np.column_stack([c0[0] + (r + grow) * np.cos(a), c0[1] + (r + grow) * np.sin(a), z_]))
opn = fr < -0.8
ordr = np.argsort(np.mod(a + np.pi / 2 + 0.35, 2 * np.pi))
sel = ~opn[ordr]
V, F = G.loft([rg[ordr][sel] for rg in rings], closed=False)
ob = D.make('mara_collar', V, F, M['shirt']); D.solidify(ob, 0.003, 0.0); parts['collar'] = ob

# ------------------------------------------------------------------ boots: brown lace-up work boots, thick soles
for S in 'LR':
    V, F = boot_loft(B, S, z_boot, grow=0.010, top_grow=0.013)
    ob = D.make('mara_boot_' + S, V, F, M['boots']); D.solidify(ob, 0.003, -1.0); parts['boot_' + S] = ob
    parts['sole_' + S] = sole(B, S, SOLE, heel=0.0, grow=0.013, name='mara_sole_' + S, mat=M['sole'])
    # laces: short crossings up the front of the boot
    sg = 1 if S == 'L' else -1
    Vb = np.array([v.co[:] for v in ob.data.vertices]); Nb = np.array([v.normal[:] for v in ob.data.vertices])
    xs = float(np.median(Vb[:, 0]))
    lac = []
    Fb_ = [tuple(p.vertices) for p in ob.data.polygons]
    for k, zz in enumerate(np.linspace(0.07, z_boot - 0.012, 6)):
        q, _, hit = G.place_on(Vb, Fb_, np.array([[xs - 0.013, -0.4, zz], [xs + 0.013, -0.4, zz + 0.010]]), along=(0, 1, 0), gap=0.0015, back=0.01)
        if hit.all():
            lac.append(G.cylinder(q[0], q[1], 0.0022, 6))
    V, F = G.merge(lac)
    parts['laces_' + S] = D.make('mara_laces_' + S, V, F, M['laces'])

# ------------------------------------------------------------------ the tool belt, pouch, hammer, rope, wrench, ruler
c0 = (0.0, mid_y(z_belt))
rings = []
for zz in (z_belt - 0.025, z_belt + 0.025):
    P, r, a = section_ring(Vsh, Fsh, zz, c0, n=48)
    r = smooth_ring(r, 2, 2) + 0.004
    rings.append(np.column_stack([c0[0] + r * np.cos(a), c0[1] + r * np.sin(a), np.full(len(a), zz)]))
V, F = G.loft(rings, True)
ob = D.make('mara_belt', V, F, M['belt']); D.solidify(ob, 0.005, 1.0); parts['belt'] = ob
ring_b = rings[0]
yb = ring_b[:, 1].min()
V, F = G.box((0, yb - 0.008, z_belt), (0.05, 0.008, 0.044))
parts['buckle'] = D.make('mara_buckle', V, F, M['brass'])
# pouch on her left hip (the picture's right): a leather box with a flap, the wrench and a folding ruler in it
def on_belt(x, zoff=0.0):
    k = int(np.argmin(np.abs(ring_b[:, 0] - x) + 10 * (ring_b[:, 1] > c0[1])))
    return ring_b[k] + [0, 0, zoff]
pp = on_belt(0.13)
fr_ = np.column_stack([G.unit([1, -0.6, 0]), G.unit([0.6, 1, 0]), [0, 0, 1]])
# the pouch hangs on the belt by a leather loop over it (nothing floats): its top just over the belt's lower edge
pc_ = pp + [0.012, -0.030, -0.040]
V, F = G.box(pc_, (0.11, 0.05, 0.11), frame=fr_)
parts['pouch'] = D.make('mara_pouch', V, F, M['pouch'])
V, F = G.box(pc_ + fr_ @ np.array([0.0, -0.027, 0.03]), (0.112, 0.006, 0.05), frame=fr_)
parts['pouch_flap'] = D.make('mara_pouch_flap', V, F, M['belt'])
loop_pts = [pp + [0.012, -0.006, -0.012], pp + [0.012, -0.010, 0.030], pp + [0.012, -0.004, 0.056]]
V, F = G.strap(loop_pts, 0.034, 0.004, face=(0, -1, 0))
parts['pouch_loop'] = D.make('mara_pouch_loop', V, F, M['belt'])
w0 = pc_ + [-0.02, 0.0, 0.0]; w1 = w0 + [0.004, -0.002, 0.11]
V1, F1 = G.cylinder(w0, w1, 0.006, 8)
V2, F2 = G.lathe([(0.0, -0.012), (0.016, -0.012), (0.018, 0.0), (0.016, 0.012), (0.0, 0.012)], 10, centre=w1 + [0, 0, 0.012])
parts['wrench'] = D.make('mara_wrench', *G.merge([(V1, F1), (V2, F2)]), M['steel'])
V, F = G.box(pc_ + [0.02, 0.0, 0.045], (0.018, 0.008, 0.13), frame=fr_)
parts['ruler'] = D.make('mara_ruler', V, F, M['wood'])
# the hammer on her right hip: a wooden mallet head and a long handle, hanging from a loop
hp = on_belt(-0.14)
h_top = hp + [-0.012, -0.030, -0.040]; h_bot = h_top + [-0.012, -0.004, -0.23]
V1, F1 = G.cylinder(h_top, h_bot, 0.010, 10)
V2, F2 = G.box(h_top + [0.0, 0.0, 0.015], (0.09, 0.045, 0.045))
parts['hammer_handle'] = D.make('mara_hammer_handle', V1, F1, M['wood'])
parts['hammer_head'] = D.make('mara_hammer_head', V2, F2, M['mallet'])
# its leather hammer loop: a ring round the handle under the head, hung from the belt by a short strap
hax = G.unit(h_bot - h_top)
ring_c = h_top + hax * 0.018
V1, F1 = G.torus(ring_c, hax, 0.0165, 0.004, 16, 6)
V2, F2 = G.strap([hp + [0.0, -0.004, 0.008], hp + [-0.006, -0.016, -0.012], ring_c + [0.0, 0.012, 0.004]], 0.02, 0.004, face=(0, -1, 0))
parts['hammer_loop'] = D.make('mara_hammer_loop', *G.merge([(V1, F1), (V2, F2)]), M['belt'])
# a coil of rope hanging from a hook in front of her right hip
coils = []
rc = on_belt(-0.075) + [0.0, -0.05, -0.12]
for k in range(5):
    th = np.linspace(0, 2 * np.pi, 33)[:-1]
    rr_ = 0.042 + 0.003 * k
    pts = np.column_stack([rc[0] + rr_ * 0.6 * np.cos(th) + 0.003 * k, np.full(32, rc[1] - 0.004 * k), rc[2] + rr_ * np.sin(th) - 0.003 * k])
    coils.append(G.ring_tube(pts, 0.0055, 6, True, normals=G.unit(np.column_stack([np.cos(th), np.zeros(32), np.sin(th)]))))
V, F = G.merge(coils)
parts['rope'] = D.make('mara_rope', V, F, M['rope'])
V, F = G.cylinder(on_belt(-0.075) + [0, -0.012, -0.02], rc + [0, 0, 0.045], 0.004, 8)
parts['hook'] = D.make('mara_rope_hook', V, F, M['brass'])

# ------------------------------------------------------------------ leather wrist bands
for S in 'LR':
    e, w = B.bone(S + '_Forearm'), B.bone(S + '_Hand')
    ax = G.unit(w - e)
    sg = 1 if S == 'L' else -1
    pts = co[np.array([i for i in range(B.n) if 262 in B.vsets[i] and co[i, 0] * sg > 0])]
    d = (pts - w) @ ax
    near = pts[(d > -0.06) & (d < -0.02)]
    rad = float(np.median(np.linalg.norm((near - w) - np.outer((near - w) @ ax, ax), axis=1))) + 0.006
    ref = np.array([0, 0, 1.0]); x = G.unit(np.cross(ref, ax)); y = np.cross(ax, x)
    V, F = G.lathe([(rad, -0.065), (rad + 0.002, -0.06), (rad + 0.002, -0.028), (rad, -0.023)], 20, centre=w,
                   axis_frame=np.column_stack([x, y, ax]), cap_top=False, cap_bottom=False)
    ob = D.make('mara_wristband_' + S, V, F, M['band']); D.solidify(ob, 0.003, -1.0); parts['wrist_' + S] = ob

# ------------------------------------------------------------------ hair: short curls round the head, a big curly puff on top
top = co[:, 2].max()
hb = co[(co[:, 2] > top - 0.02)].mean(0)
def hairpred(k, r, c):
    if r not in (44,):
        return False
    if c[1] < hb[1] - 0.035 and c[2] < eye_z + 0.06:
        return False
    return c[2] > z_neck1 + 0.01
mask = B.faces_where(hairpred)
V, F, src = G.shell(co, faces, mask, 0.010, smooth_iters=6, min_off=0.007)
Nh = G.vertex_normals(V, F)
bump = 0.006 * np.clip(G.noise3(V, seed=5, scale=180) + 0.3, 0, None)
V = V + Nh * bump[:, None]
parts['hair'] = D.make('mara_hair', V, F, M['hair'], src)
D.solidify(parts['hair'], 0.004, -1.0)
# the puff: tight curls in a round bun on the crown (the line-up: its top at 1.657 m dressed, 16 cm across)
pc = np.array([0.0, hb[1] + 0.005, dz(1.595)])
V, F = G.curl_cluster(pc, 0.072, 70, 0.020, seed=11, squash=(1.05, 1.0, 0.85))
parts['puff'] = D.make('mara_puff', V, F, M['hair'])
# the headband: a rust band round the head under the puff, tied in a bow on top at the front
c0 = (0.0, hb[1])
zb = eye_z + 0.09
P, r, a = section_ring(co, faces, zb, c0, n=40)
r = smooth_ring(r, 2, 3) + 0.017
tiltz = 0.012 * np.sin(a)          # higher at the back
band_lo = np.column_stack([c0[0] + r * np.cos(a), c0[1] + r * np.sin(a), zb - 0.022 + tiltz])
band_hi = np.column_stack([c0[0] + (r - 0.006) * np.cos(a), c0[1] + (r - 0.006) * np.sin(a), zb + 0.032 + tiltz])
V, F = G.loft([band_lo, 0.5 * (band_lo + band_hi) + np.column_stack([0.004 * np.cos(a), 0.004 * np.sin(a), np.zeros(40)]), band_hi], True)
ob = D.make('mara_headband', V, F, M['headband']); D.solidify(ob, 0.004, -1.0); parts['headband'] = ob
kf = band_hi[np.argmin(band_hi[:, 1])] + [0, 0.012, 0.012]
bow = [G.sphere(kf, 0.016, 6, 10, squash=(1.0, 0.8, 0.9))]
for sg in (1, -1):
    bow.append(G.sphere(kf + [sg * 0.042, 0.005, 0.012], 0.03, 6, 10, squash=(1.3, 0.45, 0.6)))
V, F = G.merge(bow)
parts['bow'] = D.make('mara_bow', V, F, M['headband'])
# the pencil tucked behind her right ear
ear = co[np.array([i for i in range(B.n) if 29 in B.vsets[i] and co[i, 0] < 0])]
ec = ear.mean(0)
p0 = ec + [-0.012, -0.03, 0.035]; p1 = p0 + [0.004, 0.055, -0.07]
V1, F1 = G.cylinder(p0, p1, 0.0042, 6)
V2, F2 = G.cylinder(p0, p0 + (p0 - p1) * 0.12, 0.0042, 6, r1=0.0008)
parts['pencil'] = D.make('mara_pencil', V1, F1, M['pencil'])
parts['pencil_tip'] = D.make('mara_pencil_tip', V2, F2, M['graphite'])

skin = D.material('mara_skin', '#7A4A35', 0.5, 0.0, 0.45)
B.ob.data.materials[0] = skin
lift_all(SOLE)
bpy.context.scene['sole_m'] = SOLE
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(RUN, 'work', 'mara', 'mara_dressed.blend'), compress=True)
print('parts', sorted(parts), 'tris', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'))
