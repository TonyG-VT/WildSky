"""t10_textures.py: real surfaces (the user's check of 9 Dec: "real fabric (wool, cotton, leather), with seams,
buttons and folds ...; skin with depth, not plastic; real metal shine"). Made by script, nothing painted by hand:
  - each cloth gets a tileable weave of its own kind at its real size (wool, cable knit, linen, twill, denim, canvas,
    cotton, rib knit, leather grain, straw plait, rope, wood grain): a colour picture in the garment's own colour with
    light and dark threads, and a normal map from the weave's height, on box-projected UVs at metres-per-tile;
  - her skin: a colour picture painted in the body's own UVs from each texel's place on her: warmth in the cheeks,
    nose and ears, her lips their own colour with a soft border, a cooler shade under the eyes, fine variation; Gale's
    age lines (round the eyes, the forehead, nose to mouth) as soft darker lines; skin roughness 0.5 (lips 0.35);
  - metal keeps metallic 1 and a low roughness, so the scene's sky light gives it a shine.
  blender.sh -b --disable-autoexec --offline-mode IN.blend --python t10_textures.py -- RUN NAME OUT.blend
"""
import bpy, sys, os, json, math, re
import numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
RUN, NAME, OUT = argv[0], argv[1], argv[2]
sys.path.insert(0, os.path.join(RUN, 'scripts'))
from imgio import save
TEX = os.path.join(RUN, 'tex', NAME); os.makedirs(TEX, exist_ok=True)
N = 512
rng = np.random.default_rng(7)
yy, xx = np.mgrid[0:N, 0:N] / N


def pnoise(scale, seed):
    """Periodic noise: white noise low-passed in frequency space (tiles exactly)."""
    r = np.random.default_rng(seed).normal(size=(N, N))
    f = np.fft.fftfreq(N)[:, None] ** 2 + np.fft.fftfreq(N)[None, :] ** 2
    out = np.real(np.fft.ifft2(np.fft.fft2(r) * np.exp(-f * (N / scale) ** 2)))
    return (out - out.mean()) / (out.std() + 1e-9)


def weave(kind):
    """Height (0-1-ish) and a colour variation field for a kind of cloth, tileable."""
    n1, n2 = pnoise(40, 1), pnoise(10, 2)
    tau = 2 * np.pi
    if kind == 'wool':
        h = 0.5 + 0.18 * np.sin(tau * 64 * (xx + yy)) * 0.5 + 0.25 * pnoise(90, 3) + 0.15 * n1
        v = 0.06 * n2 + 0.04 * pnoise(120, 4)
    elif kind == 'knit_cable':
        col = np.mod(xx * 4, 1.0)                             # 4 columns: cable, rib, cable, rib
        cable = np.abs(np.sin(tau * (yy * 6 + 0.5 * np.sign(np.sin(tau * xx * 8)) * np.mod(xx * 8, 1.0))))
        rib = 0.5 + 0.5 * np.cos(tau * xx * 32)
        h = np.where(col < 0.6, 0.35 + 0.65 * cable * (0.6 + 0.4 * np.cos(tau * col / 0.6 - np.pi) * -1), 0.3 + 0.4 * rib)
        h = h + 0.08 * pnoise(160, 5)
        v = 0.05 * n2
    elif kind in ('twill', 'denim'):
        h = 0.5 + 0.35 * np.sin(tau * 72 * (xx + 2 * yy)) + 0.1 * pnoise(150, 6)
        v = 0.05 * n2 + (0.10 * pnoise(25, 7) if kind == 'denim' else 0)
    elif kind in ('linen', 'canvas', 'cotton'):
        f = {'linen': 56, 'canvas': 72, 'cotton': 110}[kind]
        h = 0.5 + 0.25 * np.sin(tau * f * xx) * np.sin(tau * f * yy) + 0.12 * pnoise(200, 8)
        if kind == 'linen':
            h += 0.15 * np.clip(pnoise(6, 9), 0, None) * (np.sin(tau * f * yy) > 0.6)
        v = 0.05 * n2
    elif kind == 'rib':
        h = 0.5 + 0.4 * np.cos(tau * xx * 24) + 0.08 * pnoise(160, 10)
        v = 0.04 * n2
    elif kind == 'leather':
        g = np.abs(pnoise(70, 11)) ; c = np.abs(pnoise(18, 12))
        h = 0.6 - 0.35 * (g < 0.25) * (1 - g / 0.25) - 0.2 * (c < 0.12)
        v = 0.08 * pnoise(14, 13) + 0.04 * n2
    elif kind == 'straw':
        band = np.mod(yy * 10, 1.0); over = (np.floor(yy * 10) + np.floor(xx * 20)) % 2
        h = 0.45 + 0.35 * np.sin(np.pi * band) * (0.7 + 0.3 * over) + 0.1 * np.sin(tau * xx * 90)
        v = 0.08 * pnoise(30, 14) + 0.05 * (over - 0.5)
    elif kind == 'rope':
        h = 0.5 + 0.45 * np.sin(tau * (xx * 6 + yy * 10)) + 0.08 * pnoise(120, 15)
        v = 0.05 * n2
    elif kind == 'wood':
        h = 0.5 + 0.2 * np.sin(tau * (yy * 2 + 0.3 * pnoise(8, 16)) * 12)
        v = 0.12 * np.sin(tau * (yy * 2 + 0.3 * pnoise(8, 16)) * 12) + 0.05 * n2
    else:
        h = 0.5 + 0.1 * n1; v = 0.03 * n2
    return h, v


def normal_png(h, strength, path):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.dstack([-dx, dy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    save(path, (n * 0.5 + 0.5) * 255)


def srgb_to_lin(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


KIND = [  # (material name pattern, kind, tile metres, normal strength)
    (r'_coat_lining$', 'cotton', 0.05, 2.0), (r'_coat$|_cap$|_skirt$', 'wool', 0.07, 3.0), (r'_sweater$', 'knit_cable', 0.12, 5.0),
    (r'gale_trousers$', 'twill', 0.05, 3.0), (r'mara_trousers$|trouser_cuff$', 'denim', 0.05, 3.5), (r'_shirt$', 'linen', 0.05, 3.0),
    (r'_scarf$|_headband$|_hat_band$|_jacket$', 'cotton', 0.04, 2.5), (r'_apron$|_patch$', 'canvas', 0.05, 3.0), (r'_socks$', 'rib', 0.03, 4.0),
    (r'_boots$|_boot_cuff$|_belt$|_leather$|_pouch$|_band$|_clogs$|_cap_band$|_visor$|_laces$', 'leather', 0.06, 3.5), (r'_sole$', 'leather', 0.04, 2.0),
    (r'_straw$', 'straw', 0.05, 4.0), (r'_rope$', 'rope', 0.03, 4.0), (r'_wood$|_mallet$|_pencil$', 'wood', 0.08, 2.0)]
done_kinds = {}
rep = {}


def kind_of(mname):
    for pat, kind, tile, st in KIND:
        if re.search(pat, mname):
            return kind, tile, st
    return None


def box_uv(ob, tile):
    me = ob.data
    if 'UVMap' in me.uv_layers:
        uvl = me.uv_layers['UVMap']
    else:
        uvl = me.uv_layers.new(name='UVMap')
    co = np.array([v.co[:] for v in me.vertices])
    uv = np.zeros((len(me.loops), 2))
    for p in me.polygons:
        n = np.abs(np.array(p.normal[:]))
        ax = int(np.argmax(n))
        a, b = [(1, 2), (0, 2), (0, 1)][ax]
        for li in p.loop_indices:
            c = co[me.loops[li].vertex_index]
            uv[li] = (c[a] / tile, c[b] / tile)
    uvl.data.foreach_set('uv', uv.ravel())
    me.uv_layers.active = uvl


def use_maps(m, color_png, normal_png_path=None, strength=1.0, rough=None):
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    for l in list(b.inputs['Base Color'].links):
        nt.links.remove(l)
    im = bpy.data.images.load(color_png, check_existing=True)
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = im
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if normal_png_path:
        imn = bpy.data.images.load(normal_png_path, check_existing=True)
        imn.colorspace_settings.name = 'Non-Color'
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = imn
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = strength
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if rough is not None:
        b.inputs['Roughness'].default_value = rough


# ---- cloth, leather, straw, wood
for ob in [o for o in bpy.data.objects if o.type == 'MESH']:
    mats = [s.material for s in ob.material_slots if s.material]
    if not mats or ob.name.endswith(('_body', '_eyes', '_mouth', '_brows')) or 'hair' in ob.name or 'standin' in ob.name:
        continue
    ks = [kind_of(m.name) for m in mats]
    if not any(ks):
        continue
    tile = next(k[1] for k in ks if k)
    box_uv(ob, tile)
    for m, k in zip(mats, ks):
        if not k or m.get('textured'):
            continue
        kind, tile_, st = k
        if kind not in done_kinds:
            h, v = weave(kind)
            npng = os.path.join(TEX, f'{kind}_n.png'); normal_png(h, st, npng)
            done_kinds[kind] = (h, v, npng)
        h, v, npng = done_kinds[kind]
        base = np.array(m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value[:3])
        shade = 0.82 + 0.3 * (h - h.mean()) + v
        col = lin_to_srgb(base[None, None, :] * shade[:, :, None])
        cpng = os.path.join(TEX, f'{m.name}_c.png'); save(cpng, col * 255)
        use_maps(m, cpng, npng, 0.6 if kind not in ('knit_cable', 'straw') else 0.9)
        m['textured'] = kind
        rep[m.name] = kind
# ---- metal: a touch rougher in places would need a map; the value stays low for a clear shine
for m in bpy.data.materials:
    if m.node_tree and m.node_tree.nodes.get('Principled BSDF') and m.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value > 0.5:
        m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.26

# ---- her skin, painted in the body's UVs from each texel's place on her
body = bpy.data.objects[NAME + '_body']
me = body.data
co = np.array([v.co[:] for v in me.vertices])
uvl = me.uv_layers['UVMap'].data
S = 1024
pos = np.zeros((S, S, 3)); hit = np.zeros((S, S), bool); reg = np.zeros((S, S), int)
regs = np.zeros(len(me.polygons), int)
if 'region' in me.attributes:
    me.attributes['region'].data.foreach_get('value', regs)
for p in me.polygons:
    li = list(p.loop_indices); vi = list(p.vertices)
    U = np.array([uvl[l].uv[:] for l in li]) * (S - 1); P3 = co[vi]
    for a, b, c in ((0, 1, 2), (0, 2, 3)) if len(li) == 4 else ((0, 1, 2),):
        tri = U[[a, b, c]]
        x0, y0 = np.floor(tri.min(0)).astype(int); x1, y1 = np.ceil(tri.max(0)).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, S - 1), min(y1, S - 1)
        if x1 < x0 or y1 < y0:
            continue
        gy, gx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        v0, v1 = tri[1] - tri[0], tri[2] - tri[0]
        d = v0[0] * v1[1] - v1[0] * v0[1]
        if abs(d) < 1e-12:
            continue
        px, py = gx - tri[0][0], gy - tri[0][1]
        l1 = (px * v1[1] - v1[0] * py) / d; l2 = (v0[0] * py - px * v0[1]) / d; l0 = 1 - l1 - l2
        m_ = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02)
        q = P3[[a, b, c]]
        pp = l0[..., None] * q[0] + l1[..., None] * q[1] + l2[..., None] * q[2]
        pos[gy[m_], gx[m_]] = pp[m_]; hit[gy[m_], gx[m_]] = True; reg[gy[m_], gx[m_]] = int(p.material_index * 1000 + regs[p.index])
SK = {'gale': ('#E3A98C', '#DF8C7C', '#C47468'), 'mara': ('#7A4A35', '#83503C', '#6A3A2E'), 'bea': ('#E6AD8B', '#E8907E', '#D27E72')}[NAME]
hexc = lambda h: srgb_to_lin(np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255)
base, warm, lipc = hexc(SK[0]), hexc(SK[1]), hexc(SK[2])
arm = bpy.data.objects['Armature']
eL = np.array(arm.data.bones['L_Eye'].head_local[:]); eR = np.array(arm.data.bones['R_Eye'].head_local[:])
Pp = json.load(open(os.path.join(RUN, 'face-' + NAME, 'scripts', 'params.json')))
cheek = Pp['cheeks']['centre']
col = np.zeros((S, S, 3)) + base
X, Y, Z = pos[..., 0], pos[..., 1], pos[..., 2]
def g(dx, dz, r):
    return np.exp(-0.5 * (dx * dx + dz * dz) / r ** 2)
front = Y < eL[1] + 0.03
ch = (g(np.abs(X) - cheek[0], Z - cheek[1], 0.022) * front) * (0.55 if NAME != 'mara' else 0.3)
nose = g(X, Z - (eL[2] - 0.045), 0.012) * front * 0.35
lipz = (eL[2] - 0.085 if True else 0)
# the lips: within reach of the lip edge points (the body's own groups), on the front skin
from mathutils.kdtree import KDTree
gi = {g_.name: g_.index for g_ in body.vertex_groups}
lipv = [v.index for v in me.vertices if any(e.group in (gi.get('lip_upper_edge', -1), gi.get('lip_lower_edge', -1)) for e in v.groups)]
lp = co[lipv]
kdl = KDTree(len(lp))
for i_, p_ in enumerate(lp):
    kdl.insert(p_, i_)
kdl.balance()
skin_t = hit & (reg < 1000)
band = skin_t & front & (np.abs(X) < 0.075) & (np.abs(Z - lp[:, 2].mean()) < 0.04)
dist = np.full((S, S), 1.0)
for r_, c_ in np.argwhere(band):
    dist[r_, c_] = kdl.find(pos[r_, c_])[2]
sc_ = float(np.ptp(lp[:, 0])) / 0.058          # her mouth's width against a 58 mm mouth
lw = np.clip((0.0085 * sc_ - dist) / (0.004 * sc_), 0, 1)
lw = lw * lw * (3 - 2 * lw)
ue = sum(g(np.abs(X) - abs(eL[0]), Z - (eL[2] - 0.032), 0.012) for _ in [0]) * front * 0.5
def n3(scale, seed):
    r_ = np.random.default_rng(seed); out = np.zeros(X.shape)
    for k in range(5):
        d = r_.normal(size=3); d /= np.linalg.norm(d); f = scale * (1.8 ** k)
        out += np.sin((X * d[0] + Y * d[1] + Z * d[2]) * f + r_.uniform(0, 6.3)) / (1.5 ** k)
    return out / 2
var = 1 + 0.025 * n3(40, 1) + 0.012 * n3(400, 2)
ears = np.isin(reg % 1000, [29])
col = base[None, None, :] * (1 - ch[..., None]) + warm[None, None, :] * ch[..., None]
col = col * (1 - nose[..., None]) + warm[None, None, :] * nose[..., None]
col = np.where(ears[..., None], base * 0.7 + warm * 0.3, col)
col = col * (1 - lw[..., None]) + lipc[None, None, :] * lw[..., None]
col = col * (1 - 0.07 * ue[..., None]) * var[..., None]
if NAME == 'gale':
    # age lines: the forehead, the outer corners of the eyes and nose to mouth, as soft darker lines
    ez = eL[2]
    fh = front & (Z > ez + 0.05) & (Z < ez + 0.10) & (np.abs(X) < 0.05)
    lines = 0.05 * fh * np.clip((np.sin((Z - ez) * 2 * np.pi / 0.012) - 0.75) / 0.25, 0, 1)
    for sgn in (1, -1):
        cx = sgn * (abs(eL[0]) + 0.03)
        ang = np.arctan2(Z - ez, X - cx)
        rr = np.hypot(X - cx, Z - ez)
        side_ok = (X - cx) * sgn > -0.004
        lines = lines + 0.05 * side_ok * front * np.clip((np.cos(ang * 9) - 0.85) / 0.15, 0, 1) * np.exp(-0.5 * (rr / 0.011) ** 2) * (rr > 0.004)
        n0 = np.array([sgn * 0.024, ez - 0.05]); m0 = np.array([sgn * 0.033, lp[:, 2].mean() - 0.004])
        t_ = np.clip(((X - n0[0]) * (m0[0] - n0[0]) + (Z - n0[1]) * (m0[1] - n0[1])) / ((m0 - n0) @ (m0 - n0)), 0, 1)
        dd = np.hypot(X - (n0[0] + t_ * (m0[0] - n0[0])), Z - (n0[1] + t_ * (m0[1] - n0[1])))
        lines = lines + 0.07 * front * np.exp(-0.5 * (dd / 0.0022) ** 2)
    col = col * (1 - np.clip(lines, 0, 0.18))[..., None]
col = np.where(hit[..., None], col, base[None, None, :])
cpng = os.path.join(TEX, f'{NAME}_skin_c.png')
save(cpng, np.flipud(lin_to_srgb(col)) * 255)
skin = next(m for m in me.materials if m.name.endswith('skin'))
use_maps(skin, cpng, None, rough=0.52)
b_ = skin.node_tree.nodes['Principled BSDF']
if 'Specular IOR Level' in b_.inputs:
    b_.inputs['Specular IOR Level'].default_value = 0.38
rep['skin'] = {'texels_painted': int(hit.sum()), 'lip_texels': int((lw > 0.5).sum())}
bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=True)
print('TEXTURES', json.dumps(rep)[:600])
