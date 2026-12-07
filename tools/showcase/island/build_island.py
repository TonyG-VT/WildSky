# build_island.py: builds Highwind Haven's ground and rock in the studio Blender, from hh_fields.py.
#   blender.sh -b --python build_island.py -- --out DIR --tag v1 [--vox 0.5] [--gs 0.4] [--no-rock]
# Makes DIR/island-<tag>.blend (one top collection AW_ISLAND: AW_GROUND, AW_ROCK, ...), DIR/island-<tag>.glb,
# DIR/heightfield.npy and DIR/island-guide.json. Frame: Blender X = layout x, Y = -layout z, Z = layout y.
import bpy
import sys
import os
import json
import math
import time
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import hh_fields as hf
import hh_noise as hn
from hh_noise import smoothstep, smin, smax, vnoise2, vnoise3, fbm2, fbm3, worley3

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None, cast=str):
    if name in argv:
        i = argv.index(name)
        if cast is bool:
            return True
        return cast(argv[i + 1])
    return default


OUT = arg('--out', '/Users/tony.guillaro/ai-runs/aetherwild-demo/showcase/island')
TAG = arg('--tag', 'v1')
VOX = arg('--vox', 0.5, float)
GS = arg('--gs', 0.4, float)
NO_ROCK = arg('--no-rock', False, bool)
T0 = time.time()


def log(*a):
    print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)


# ====================================================================================================== fields
I = hf.build(log=log)
X0, X1, Z0, Z1, HF, HC = hf.X0, hf.X1, hf.Z0, hf.Z1, hf.HF, hf.HC
os.makedirs(OUT, exist_ok=True)
os.makedirs(os.path.join(OUT, 'textures'), exist_ok=True)
os.makedirs(os.path.join(OUT, 'work'), exist_ok=True)
hf.debug_map(I, os.path.join(OUT, 'work', 'debug-map.png'))


def to_b(x, y, z):
    """layout (x, y up, z south) -> Blender (X, Y north, Z up)"""
    return np.stack([np.asarray(x, np.float32), -np.asarray(z, np.float32), np.asarray(y, np.float32)], -1)


# ---------------------------------------------------------------------------------------- guide + heightfield
def write_guide():
    land = I.LAND < 0
    Hn = np.where(land, I.H, np.nan).astype(np.float32)
    hgrid = Hn[::4, ::4][::-1].copy()          # 1 m grid; row 0 = south-most (Blender Y minimum)
    np.save(os.path.join(OUT, 'heightfield.npy'), hgrid)
    np.save(os.path.join(OUT, 'heightfield_25cm.npy'), Hn[::-1].copy())
    np.save(os.path.join(OUT, 'longgrass_25cm.npy'), I.LG[::-1].copy())
    ch = np.array(I.channel, np.float32)
    ch_ground = hf.bilinear(I.H_before_beds, ch[:, 0], ch[:, 1], HF) + 0.55   # the bank's level (the trench is 0.55 deep)
    spots = {}
    guide = {
        'frame': 'Blender: X = layout x (east), Y = -layout z (north), Z = layout y (up); metres; origin = anchor.roost',
        'heightfield': {
            'file': 'heightfield.npy', 'step_m': 1.0, 'shape_rows_cols': list(hgrid.shape),
            'x_of_col0': X0, 'y_of_row0': -Z1, 'note': 'value = ground Z at X = x_of_col0 + col, Y = y_of_row0 + row; NaN = off the island',
            'fine': {'file': 'heightfield_25cm.npy', 'step_m': 0.25, 'x_of_col0': X0, 'y_of_row0': -Z1},
            'long_grass_density': {'file': 'longgrass_25cm.npy', 'step_m': 0.25, 'x_of_col0': X0, 'y_of_row0': -Z1, 'note': '0..1; scatter the long grass by it (also the vertex group long_grass on AW_GROUND)'},
        },
        'bounds_blender': {'x': [float(I.outline[:, 0].min()), float(max(I.outline[:, 0].max(), 25.9))], 'y': [float(-I.outline[:, 1].max()), float(-I.outline[:, 1].min())], 'z_tip': -110.0, 'z_top': float(np.nanmax(Hn))},
        'outline_blender_xy': [[round(float(x), 2), round(float(-z), 2)] for x, z in I.outline[::4]],
        'spur_blender': {'x': [21.0, 25.0], 'y': [-15.5, -10.5], 'z': 0.0, 'note': 'the rock the pier lands on; the cove round it is open sky down to about Z -4'},
        'channel': {
            'note': 'centre line from the wheel pit to the rim; the ground has a trench 0.55 m deep and about 2.3 m wide along it; bank_z is the ground beside the trench; the greybox water level is bank_z - 0.25',
            'points_blender_xyz_bank': [[round(float(x), 2), round(float(-z), 2), round(float(h), 3)] for (x, z), h in zip(ch, ch_ground)],
        },
        'fall': {'rim_blender_xyz': [float(I.fall_rim[0]), float(-I.fall_rim[1]), float(ch_ground[-1] - 0.25)], 'dir_blender_xy': [float(I.fall_dir[0]), float(-I.fall_dir[1])],
                 'note': 'where the channel meets the new rim, and the way the water leaves (the rim moved out from the greybox here)'},
        'spring': {'centre_blender_xy': [I.spring['c'][0], -I.spring['c'][1]], 'brass_rim_z': I.spring['rim_y'], 'ground_z': I.spring['ground_y'], 'inner_radius': I.spring['r'],
                   'note': 'the basin sits on the top of a rocky ridge of the hill behind the mill (no more tower); water surface about rim - 0.1'},
        'garden_beds': [{'house': b['house'], 'centre_blender_xy': [b['c'][0], -b['c'][1]], 'half_size': b['half'], 'yaw_deg_layout': b['yaw_deg']} for b in I.beds],
        'paths': [{'name': p['name'], 'w': p['w'], 'pts_blender_xy': [[round(a, 2), round(-b, 2)] for a, b in p['pts']]} for p in I.main_paths],
        'trails': [{'name': p['name'], 'w': round(p['w'], 2), 'pts_blender_xy': [[round(a, 2), round(-b, 2)] for a, b in p['pts']]} for p in I.trails],
        'clear_ground_to_rim_m': {k: [round(o, 1), round(n, 1)] for k, (o, n) in I.clear.items()},
    }
    json.dump(guide, open(os.path.join(OUT, 'island-guide.json'), 'w'), indent=1)
    return guide


GUIDE = write_guide()
log('guide and heightfield written')

# ====================================================================================================== scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
col = bpy.data.collections.new('AW_ISLAND')
scene.collection.children.link(col)


def new_mesh_object(name, verts_b, faces, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts_b.tolist() if isinstance(verts_b, np.ndarray) else verts_b, [], faces)
    me.update()
    if smooth:
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


def add_float_attr(me, name, values):
    a = me.attributes.new(name, 'FLOAT', 'POINT')
    a.data.foreach_set('value', np.asarray(values, np.float32))


def add_color_attr(me, name, rgb):
    a = me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
    rgba = np.ones((len(rgb), 4), np.float32); rgba[:, :3] = rgb
    a.data.foreach_set('color', rgba.ravel())
    return a


# ====================================================================================================== ground
def build_ground():
    xs = np.arange(X0 + 2, X1 - 2 + 1e-6, GS, dtype=np.float32); zs = np.arange(Z0 + 2, Z1 - 2 + 1e-6, GS, dtype=np.float32)
    XX, ZZ = np.meshgrid(xs, zs)
    sd = I.land_sd(XX, ZZ)
    keep = sd < 0.5 * GS
    near = keep & (sd > -0.5 * GS)
    eps = 0.06
    for _ in range(2):
        gx = (I.land_sd(XX + eps, ZZ) - I.land_sd(XX - eps, ZZ)) / (2 * eps)
        gz = (I.land_sd(XX, ZZ + eps) - I.land_sd(XX, ZZ - eps)) / (2 * eps)
        gl = gx * gx + gz * gz + 1e-9
        XX = np.where(near, XX - sd * gx / gl, XX); ZZ = np.where(near, ZZ - sd * gz / gl, ZZ)
        sd = np.where(near, I.land_sd(XX, ZZ), sd)
    sd = np.where(near, np.minimum(sd, 0.0), sd)
    nk = int(keep.sum())
    idx = np.full(keep.shape, -1, np.int64); idx[keep] = np.arange(nk)
    vx = XX[keep]; vz = ZZ[keep]; vsd = sd[keep]
    vy = hf.bilinear(I.H, vx, vz, HF)
    # the turf's rolled lip at the rim
    lipw = 1.3
    tt = np.clip((vsd + lipw) / lipw, 0, 1)
    vy = vy - 0.5 * (1 - np.sqrt(np.maximum(0.0, 1 - tt * tt)))
    a = idx[:-1, :-1]; b = idx[:-1, 1:]; c = idx[1:, 1:]; d = idx[1:, :-1]
    cnt = (a >= 0).astype(np.int8) + (b >= 0) + (c >= 0) + (d >= 0)
    q = cnt == 4
    quads = np.stack([a[q], d[q], c[q], b[q]], 1)
    tris = []
    t3 = cnt == 3
    A, B, C, D_ = a[t3], b[t3], c[t3], d[t3]
    cyc = np.stack([A, D_, C, B], 1)
    for row in cyc:
        tris.append([int(v) for v in row if v >= 0])
    faces = quads.tolist() + tris
    # boundary edges (directed, the face on the left)
    def dir_edges(fa):
        fa = np.asarray(fa, np.int64)
        return np.stack([fa, np.roll(fa, -1, axis=1)], 2).reshape(-1, 2)
    E = np.concatenate([dir_edges(quads), dir_edges(np.array(tris, np.int64))]) if tris else dir_edges(quads)
    code = E[:, 0] * nk + E[:, 1]; rcode = E[:, 1] * nk + E[:, 0]
    bmask = ~np.isin(rcode, code)
    BE = E[bmask]
    bverts = np.unique(BE)
    # outward direction at the rim verts
    bx = vx[bverts]; bz = vz[bverts]
    gx = (I.land_sd(bx + eps, bz) - I.land_sd(bx - eps, bz)); gz = (I.land_sd(bx, bz + eps) - I.land_sd(bx, bz - eps))
    gl = np.hypot(gx, gz) + 1e-9; ox = gx / gl; oz = gz / gl
    n1 = 0.5 + 0.5 * vnoise2(bx / 1.4, bz / 1.4, 71); n2 = 0.5 + 0.5 * vnoise2(bx / 0.9 + 3.3, bz / 0.9 + 1.1, 72)
    n3 = 0.5 + 0.5 * vnoise2(bx / 6.0, bz / 6.0, 73)
    by = vy[bverts]
    rows = [(0.10, 0.42 + 0.0 * n1), (-0.10, 0.90 + 0.30 * n1), (-0.48, 1.35 + 0.9 * n2 + 0.9 * n3 * n3)]
    nb = len(bverts)
    sk_x = []; sk_y = []; sk_z = []
    for (off, down) in rows:
        sk_x.append(bx + ox * off); sk_z.append(bz + oz * off); sk_y.append(by - down)
    remap = np.full(nk, -1, np.int64); remap[bverts] = np.arange(nb)
    e0 = remap[BE[:, 0]]; e1 = remap[BE[:, 1]]
    sk_faces = []
    prev0 = BE[:, 0]; prev1 = BE[:, 1]
    for r in range(len(rows)):
        cur0 = nk + r * nb + e0; cur1 = nk + r * nb + e1
        sk_faces.append(np.stack([prev1, prev0, cur0, cur1], 1))
        prev0, prev1 = cur0, cur1
    sk_faces = np.concatenate(sk_faces)
    allx = np.concatenate([vx] + sk_x); ally = np.concatenate([vy] + sk_y); allz = np.concatenate([vz] + sk_z)
    verts = to_b(allx, ally, allz)
    ob = new_mesh_object('AW_GROUND', verts, faces + sk_faces.tolist())
    me = ob.data
    ntop = nk; nall = len(allx)
    # ---- attributes
    lip = np.concatenate([0.30 * smoothstep(-0.9, 0.0, vsd), np.full(nb, 0.62), np.full(nb, 0.88), np.full(nb, 1.0)]).astype(np.float32)
    add_float_attr(me, 'lip', lip)
    # UV (planar, shared with the mask pictures)
    nzf, nxf = I.H.shape
    u = (allx - X0 + 0.5 * HF) / (nxf * HF); v = (Z1 - allz + 0.5 * HF) / (nzf * HF)
    uvl = me.uv_layers.new(name='UVMap')
    loops = np.empty(len(me.loops), np.int64); me.loops.foreach_get('vertex_index', loops)
    uvs = np.stack([u[loops], v[loops]], 1).astype(np.float32)
    uvl.data.foreach_set('uv', uvs.ravel())
    # vertex groups the dressing can scatter by
    def samp(f):
        return hf.bilinear(f, vx, vz, HF)
    path = smoothstep(0.25, -0.15, samp(I.path_sd)); pav = smoothstep(0.3, -0.2, samp(I.paving_sd)); plz = smoothstep(0.3, -0.2, samp(I.plaza_sd))
    beds = smoothstep(0.2, -0.3, samp(I.bed_sd)); rock = samp(I.rockzone); wet = smoothstep(2.0, 1.0, samp(I.ch_d))
    lgv = samp(I.LG); rimv = smoothstep(-8.0, -0.5, hf.bilinear(I.D, vx, vz, HF))
    builds = smoothstep(0.6, 0.0, samp(I.bsd))
    grass = np.clip(1 - np.maximum.reduce([path, pav, plz, beds, rock, wet, builds]), 0, 1) * smoothstep(0.0, -0.6, vsd)
    flowers = grass * smoothstep(0.15, 0.55, fbm2(vx / 9.0 + 3.0, vz / 9.0 + 8.0, 3, seed=81)) * (0.35 + 0.65 * rimv)
    groups = {'grass': grass, 'long_grass': lgv * grass, 'beds': beds, 'paths': np.maximum(path, np.maximum(pav, plz)), 'rim': rimv * grass, 'flowers': flowers, 'rock': rock}
    for name, wts in groups.items():
        vg = ob.vertex_groups.new(name=name)
        wts = np.clip(wts, 0, 1)
        # weights in buckets (vertex_groups.add takes one weight per call)
        qz = np.round(wts * 20).astype(np.int32)
        for lvl in range(1, 21):
            ids = np.nonzero(qz == lvl)[0]
            if len(ids):
                vg.add(ids.tolist(), lvl / 20.0, 'REPLACE')
    # a baked colour for the game file / plain viewers
    gcol = np.array([0.13, 0.27, 0.04], np.float32) * (0.85 + 0.3 * fbm2(vx / 14.0, vz / 14.0, 3, seed=82))[:, None]
    gcol = gcol * (1 - lgv[:, None] * 0.6) + np.array([0.30, 0.31, 0.08], np.float32) * lgv[:, None] * 0.6
    def over(cur, m, colr):
        return cur * (1 - m[:, None]) + np.array(colr, np.float32) * m[:, None]
    gcol = over(gcol, path, (0.36, 0.26, 0.15)); gcol = over(gcol, np.maximum(pav, plz * 0.7), (0.40, 0.35, 0.28)); gcol = over(gcol, beds, (0.10, 0.065, 0.04))
    gcol = over(gcol, rock, (0.30, 0.24, 0.17))
    skc = [np.tile(np.array(c_, np.float32), (nb, 1)) for c_ in [(0.16, 0.22, 0.05), (0.17, 0.12, 0.07), (0.13, 0.09, 0.055)]]
    add_color_attr(me, 'Col', np.concatenate([gcol] + skc))
    log(f'ground: {nall} verts, {len(me.polygons)} faces, rim verts {nb}')
    return ob


# ====================================================================================================== rock (voxels -> surface nets)
def surface_nets(F, x0, y0, z0, h):
    inside = F < 0
    nx, ny, nz = F.shape
    cnt = np.zeros((nx - 1, ny - 1, nz - 1), np.uint8)
    for di in (0, 1):
        for dj in (0, 1):
            for dk in (0, 1):
                cnt += inside[di:nx - 1 + di, dj:ny - 1 + dj, dk:nz - 1 + dk]
    active = (cnt > 0) & (cnt < 8)
    del cnt
    ci, cj, ck = np.nonzero(active)
    n = len(ci)
    vid = np.full(active.shape, -1, np.int32); vid[ci, cj, ck] = np.arange(n, dtype=np.int32)
    corners = [(0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 0), (0, 0, 1), (1, 0, 1), (0, 1, 1), (1, 1, 1)]
    vals = [F[ci + a, cj + b, ck + c] for (a, b, c) in corners]
    edges = [(0, 1), (2, 3), (4, 5), (6, 7), (0, 2), (1, 3), (4, 6), (5, 7), (0, 4), (1, 5), (2, 6), (3, 7)]
    pos = np.zeros((n, 3), np.float32); w = np.zeros(n, np.float32)
    for (e0, e1) in edges:
        f0 = vals[e0]; f1 = vals[e1]
        cross = (f0 < 0) != (f1 < 0)
        t = np.where(cross, f0 / (f0 - f1 + 1e-12), 0.0).astype(np.float32)
        p0 = corners[e0]; p1 = corners[e1]
        for ax in range(3):
            pos[:, ax] += np.where(cross, p0[ax] + t * (p1[ax] - p0[ax]), 0.0)
        w += cross
    pos /= w[:, None]
    P = np.empty((n, 3), np.float32)
    P[:, 0] = x0 + (ci + pos[:, 0]) * h; P[:, 1] = y0 + (cj + pos[:, 1]) * h; P[:, 2] = z0 + (ck + pos[:, 2]) * h
    quads = []
    # x-edges: (i,j,k)-(i+1,j,k), j>=1, k>=1
    s0 = inside[:-1, 1:-1, 1:-1]; s1 = inside[1:, 1:-1, 1:-1]
    i, j, k = np.nonzero(s0 != s1); j = j + 1; k = k + 1
    q = np.stack([vid[i, j - 1, k - 1], vid[i, j, k - 1], vid[i, j, k], vid[i, j - 1, k]], 1)
    fl = ~inside[i, j, k]; q[fl] = q[fl][:, ::-1]; quads.append(q)
    # y-edges: (i,j,k)-(i,j+1,k), i>=1, k>=1
    s0 = inside[1:-1, :-1, 1:-1]; s1 = inside[1:-1, 1:, 1:-1]
    i, j, k = np.nonzero(s0 != s1); i = i + 1; k = k + 1
    q = np.stack([vid[i - 1, j, k - 1], vid[i - 1, j, k], vid[i, j, k], vid[i, j, k - 1]], 1)
    fl = ~inside[i, j, k]; q[fl] = q[fl][:, ::-1]; quads.append(q)
    # z-edges: (i,j,k)-(i,j,k+1), i>=1, j>=1
    s0 = inside[1:-1, 1:-1, :-1]; s1 = inside[1:-1, 1:-1, 1:]
    i, j, k = np.nonzero(s0 != s1); i = i + 1; j = j + 1
    q = np.stack([vid[i - 1, j - 1, k], vid[i, j - 1, k], vid[i, j, k], vid[i - 1, j, k]], 1)
    fl = ~inside[i, j, k]; q[fl] = q[fl][:, ::-1]; quads.append(q)
    Q = np.concatenate(quads)
    Q = Q[(Q >= 0).all(axis=1)]
    return P, Q


def trilinear(F, x0, y0, z0, h, px, py, pz):
    fx = np.clip((px - x0) / h, 0, F.shape[0] - 1.001); fy = np.clip((py - y0) / h, 0, F.shape[1] - 1.001); fz = np.clip((pz - z0) / h, 0, F.shape[2] - 1.001)
    ix = fx.astype(np.int32); iy = fy.astype(np.int32); iz = fz.astype(np.int32)
    tx = fx - ix; ty = fy - iy; tz = fz - iz
    def g(a, b, c):
        return F[ix + a, iy + b, iz + c]
    c00 = g(0, 0, 0) * (1 - tx) + g(1, 0, 0) * tx; c10 = g(0, 1, 0) * (1 - tx) + g(1, 1, 0) * tx
    c01 = g(0, 0, 1) * (1 - tx) + g(1, 0, 1) * tx; c11 = g(0, 1, 1) * (1 - tx) + g(1, 1, 1) * tx
    return (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz


RC = 70.0
TIP = (-42.0, 2.0)
Y_TIP = -110.0


def inset_of(y):
    t = -y
    if t <= 0:
        return 0.9
    if t < 7:
        return 0.9 + 0.12 * t
    u = min((t - 7) / (-Y_TIP - 7), 1.3)
    return 1.74 + (RC - 1.74) * u ** 1.12


CAVES = [  # angle round the island (deg, 0 = east, 90 = south), depth below the town, size (wide, tall, deep)
    (-28, -17, (5.0, 3.6, 7.0)), (38, -24, (4.2, 3.0, 6.0)), (118, -15, (5.5, 3.4, 7.0)), (203, -21, (4.6, 3.2, 6.5)), (282, -30, (6.0, 4.2, 8.0)), (335, -44, (5.0, 3.8, 7.0)),
]


def build_rock():
    h = VOX
    ox = I.outline
    xa = math.floor(ox[:, 0].min() - 6); xb = math.ceil(max(ox[:, 0].max(), 26.5) + 6)
    za = math.floor(ox[:, 1].min() - 6); zb = math.ceil(ox[:, 1].max() + 6)
    ya = -121.0; yb = 21.5
    gx = np.arange(xa, xb + 1e-6, h, dtype=np.float32); gy = np.arange(ya, yb + 1e-6, h, dtype=np.float32); gz = np.arange(za, zb + 1e-6, h, dtype=np.float32)
    nx, ny, nz = len(gx), len(gy), len(gz)
    log(f'rock grid {nx} x {ny} x {nz} = {nx * ny * nz / 1e6:.1f} M at {h} m')
    X2, Z2 = np.meshgrid(gx, gz, indexing='ij')
    Dm = hf.bilinear(I.Dc, X2, Z2, HC)
    spur = I.spur_sd(X2, Z2); cove = I.cove_sd(X2, Z2)
    Db = np.minimum(Dm, spur)
    Dcone = np.hypot(X2 - TIP[0], Z2 - TIP[1]) - RC
    # the cap: under the turf on the lawns, standing proud where the ground is steep (crags, faces)
    Hf = I.H; rz = I.rockzone
    Hd = Hf.copy()
    for dxs in range(-4, 5):
        for dzs in range(-4, 5):
            if dxs * dxs + dzs * dzs <= 16 and (dxs or dzs):
                Hd = np.maximum(Hd, np.roll(np.roll(Hf, dxs, 1), dzs, 0))
    Hcap_f = (Hf - 0.75) * (1 - rz) + (Hd + 0.22) * rz
    Hcap = hf.bilinear(Hcap_f, X2, Z2, HF)
    rz2 = hf.bilinear(rz, X2, Z2, HF)
    gxc, gzc = np.gradient(Hcap, h)
    capn = 1.0 / np.sqrt(1.0 + np.minimum(gxc * gxc + gzc * gzc, 36.0))
    floor2 = -3.2 - 0.85 * np.clip(X2 - 19.0, 0, 30) + 0.8 * vnoise2(X2 / 3.0, Z2 / 3.0, 91)
    dock_quiet = 1 - 0.6 * smoothstep(16.0, 6.0, np.hypot(X2 - 23.0, Z2 - 13.0))
    F = np.empty((nx, ny, nz), np.float32)
    BAND = 5.5
    SL = 24
    for j0 in range(0, ny, SL):
        j1 = min(ny, j0 + SL)
        ys = gy[j0:j1]
        slab = np.empty((nx, j1 - j0, nz), np.float32)
        capf = np.empty_like(slab)
        for jj, y in enumerate(ys):
            wy = float(smoothstep(-10.0, -78.0, y))
            slab[:, jj, :] = Db * (1 - wy) + Dcone * wy + inset_of(float(y))
            capf[:, jj, :] = (y - Hcap) * capn
        F0 = np.maximum(slab, capf)
        band = np.abs(F0) < BAND
        bi, bj, bk = np.nonzero(band)
        if len(bi):
            x = gx[bi]; y = ys[bj]; z = gz[bk]
            wy = smoothstep(-10.0, -78.0, y)
            quiet = dock_quiet[bi, bk]
            nbig = fbm3(x / 41.0, y / 41.0, z / 41.0, 3, seed=101) * (3.2 + 11.0 * wy) + fbm3(x / 19.0, y / 55.0, z / 19.0, 2, seed=113) * (2.2 + 4.5 * wy)
            yb_ = y + 0.07 * x - 0.045 * z + 2.4 * vnoise2(x / 47.0, z / 47.0, 102)
            ybw = yb_ + 1.5 * vnoise2(yb_ / 8.5, x * 0 + 0.37, 103)
            kb = np.floor(ybw / 5.2); fb = ybw / 5.2 - kb
            kbi = kb.astype(np.int32)
            a0 = hn.hash01(kbi, seed=104) * 2 - 1; a1 = hn.hash01(kbi + 1, seed=104) * 2 - 1
            lat0 = 0.5 + 0.5 * vnoise3(x / 22.0, kb * 3.7, z / 22.0, 105); lat1 = 0.5 + 0.5 * vnoise3(x / 22.0, (kb + 1) * 3.7, z / 22.0, 105)
            tb = smoothstep(0.84, 1.0, fb)
            bed = ((a0 * lat0) * (1 - tb) + (a1 * lat1) * tb) * 2.6
            d1, d2, id1 = worley3(x / 8.4 + 0.3 * vnoise3(x / 9.0, y / 9.0, z / 9.0, 106), ybw / 4.4, z / 8.4, seed=107)
            blk = ((id1 >> np.uint32(8)) & np.uint32(0xFFFF)).astype(np.float32) / 65535.0 * 2 - 1
            crack = 1 - smoothstep(0.0, 0.17, d2 - d1)
            d1b, d2b, id2 = worley3(x / 3.4, y / 2.1, z / 3.4, seed=108)
            blk2 = ((id2 >> np.uint32(8)) & np.uint32(0xFFFF)).astype(np.float32) / 65535.0 * 2 - 1
            crack2 = 1 - smoothstep(0.0, 0.15, d2b - d1b)
            fine = fbm3(x / 2.3, y / 2.3, z / 2.3, 3, seed=109)
            rough = (blk * 1.9 + crack * 1.3 + blk2 * 0.50 + crack2 * 0.40 + fine * 0.28)
            body = slab[bi, bj, bk] + (nbig + bed + rough) * quiet
            cap = capf[bi, bj, bk] + rz2[bi, bk] * (rough * 0.55 + 0.15) - 0.0
            F0[bi, bj, bk] = np.maximum(body, cap)
        # the cove: open sky between the landing and the spur, down to its floor
        for jj, y in enumerate(ys):
            if y > -14:
                c3 = np.maximum(np.maximum(cove, -(spur - 0.15)), floor2 - y)
                F0[:, jj, :] = np.maximum(F0[:, jj, :], -c3)
        F[:, j0:j1, :] = F0
        log(f'  rock field y {ys[0]:.0f}..{ys[-1]:.0f}: {len(bi) / 1e6:.2f} M band points')
    # caves in the cliff
    th = I.rim_theta; rr = I.rim_r
    cave_list = []
    for (deg, y, (cw, chh, cd)) in CAVES:
        a = math.radians(deg % 360); k = int(round(a / (2 * math.pi) * len(th))) % len(th)
        wy = float(smoothstep(-10.0, -78.0, y))
        rad = rr[k] - inset_of(y) * (1 - 0.35 * wy) - 1.0
        cx = hf.CENTRE[0] + math.cos(a) * rad; cz = hf.CENTRE[1] + math.sin(a) * rad
        # local box round the cave
        i0 = max(0, int((cx - 12 - xa) / h)); i1 = min(nx, int((cx + 12 - xa) / h))
        j0 = max(0, int((y - 8 - ya) / h)); j1 = min(ny, int((y + 8 - ya) / h))
        k0 = max(0, int((cz - 12 - za) / h)); k1 = min(nz, int((cz + 12 - za) / h))
        if i1 <= i0 or k1 <= k0:
            continue
        Xl, Yl, Zl = np.meshgrid(gx[i0:i1], gy[j0:j1], gz[k0:k1], indexing='ij')
        ca = math.cos(a); sa = math.sin(a)
        lr = (Xl - cx) * ca + (Zl - cz) * sa            # along the radius (out of the cliff)
        lt = -(Xl - cx) * sa + (Zl - cz) * ca           # along the cliff
        e = np.sqrt((lr / cd) ** 2 + (lt / cw) ** 2 + ((Yl - y) / chh * np.where(Yl < y, 1.5, 1.0)) ** 2)
        cs = (e - 1.0) * min(cw, chh) + 0.5 * vnoise3(Xl / 2.0, Yl / 2.0, Zl / 2.0, 111)
        F[i0:i1, j0:j1, k0:k1] = np.maximum(F[i0:i1, j0:j1, k0:k1], -cs)
        cave_list.append({'mouth_blender_xyz': [round(cx + ca * 2.0, 2), round(-(cz + sa * 2.0), 2), round(y - chh * 0.6, 2)], 'out_blender_xy': [round(ca, 3), round(-sa, 3)]})
    log('surface nets...')
    P, Q = surface_nets(F, xa, ya, za, h)
    log(f'rock: {len(P)} verts, {len(Q)} quads')
    verts = to_b(P[:, 0], P[:, 1], P[:, 2])
    ob = new_mesh_object('AW_ROCK', verts, Q.tolist())
    me = ob.data
    nrm = np.empty(len(P) * 3, np.float32); me.vertices.foreach_get('normal', nrm); nrm = nrm.reshape(-1, 3)
    # back to layout axes for the field look-ups: n_layout = (nx, nz_b, -ny_b)
    nlx = nrm[:, 0]; nly = nrm[:, 2]; nlz = -nrm[:, 1]
    def ao_at(dist):
        v = trilinear(F, xa, ya, za, h, P[:, 0] + nlx * dist, P[:, 1] + nly * dist, P[:, 2] + nlz * dist)
        return np.clip(v / dist, 0, 1)
    ao = 0.22 + 0.78 * (0.45 * ao_at(1.2) + 0.55 * ao_at(3.5))
    add_float_attr(me, 'ao', ao)
    # baked colour for plain viewers / the game file: beds of tone by height, moss on ledges, the creases darker
    y = P[:, 1]; x = P[:, 0]; z = P[:, 2]
    yb_ = y + 0.07 * x - 0.045 * z + 2.4 * vnoise2(x / 47.0, z / 47.0, 102)
    tone = 0.5 + 0.5 * vnoise2(yb_ / 3.1, x * 0 + 0.7, 121)
    pal = np.array([[0.40, 0.30, 0.18], [0.31, 0.21, 0.12], [0.46, 0.37, 0.24], [0.36, 0.22, 0.13]], np.float32)
    t4 = np.clip(tone * 3, 0, 2.999); i4 = t4.astype(np.int32); f4 = (t4 - i4)[:, None]
    rc = pal[i4] * (1 - f4) + pal[i4 + 1] * f4
    moss = smoothstep(0.55, 0.9, nly)[:, None] * (0.6 + 0.4 * vnoise3(x / 3.0, y / 3.0, z / 3.0, 122))[:, None]
    rc = rc * (1 - moss) + np.array([0.12, 0.22, 0.04], np.float32) * moss
    rc = rc * ao[:, None]
    add_color_attr(me, 'Col', rc)
    return ob, cave_list


# ====================================================================================================== materials
class NB:
    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.nt = self.mat.node_tree
        for n in list(self.nt.nodes):
            self.nt.nodes.remove(n)
        self.col = 0

    def node(self, kind, **props):
        n = self.nt.nodes.new(kind)
        self.col += 1
        n.location = (self.col * 40 % 2400, -(self.col // 60) * 300)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def set(self, sock, v):
        if v is None:
            return
        if isinstance(v, bpy.types.NodeSocket):
            self.nt.links.new(v, sock)
        else:
            try:
                sock.default_value = v
            except Exception:
                sock.default_value = (v, v, v) if not hasattr(v, '__len__') else tuple(v) + (1.0,) * (4 - len(v))

    def math(self, op, a, b=None, clamp=False):
        n = self.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        self.set(n.inputs[0], a)
        if b is not None:
            self.set(n.inputs[1], b)
        return n.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        n.clamp_factor = True
        self.set(n.inputs[0], fac); self.set(n.inputs[6], a if isinstance(a, bpy.types.NodeSocket) else tuple(a) + (1.0,) if len(a) == 3 else a)
        self.set(n.inputs[7], b if isinstance(b, bpy.types.NodeSocket) else tuple(b) + (1.0,) if len(b) == 3 else b)
        return n.outputs[2]

    def noise(self, vec, scale, detail=2.0, rough=0.5, dist=0.0, color=False):
        n = self.node('ShaderNodeTexNoise')
        self.set(n.inputs['Vector'], vec); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = dist
        return n.outputs[1] if color else n.outputs[0]

    def voronoi(self, vec, scale, feature='F1', rand=1.0, out=0):
        n = self.node('ShaderNodeTexVoronoi', feature=feature)
        self.set(n.inputs['Vector'], vec); n.inputs['Scale'].default_value = scale; n.inputs['Randomness'].default_value = rand
        return n.outputs[out]

    def maprange(self, v, a, b, c=0.0, d=1.0, interp='SMOOTHSTEP'):
        n = self.node('ShaderNodeMapRange', interpolation_type=interp)
        self.set(n.inputs[0], v); n.inputs[1].default_value = a; n.inputs[2].default_value = b; n.inputs[3].default_value = c; n.inputs[4].default_value = d
        return n.outputs[0]

    def ramp(self, fac, stops, interp='LINEAR'):
        n = self.node('ShaderNodeValToRGB')
        cr = n.color_ramp; cr.interpolation = interp
        while len(cr.elements) < len(stops):
            cr.elements.new(0.5)
        for e, (p, c) in zip(cr.elements, stops):
            e.position = p; e.color = tuple(c) + (1.0,) if len(c) == 3 else c
        self.set(n.inputs[0], fac)
        return n.outputs[0]

    def mapping(self, vec, scale=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0)):
        n = self.node('ShaderNodeMapping')
        self.set(n.inputs[0], vec); n.inputs[1].default_value = loc; n.inputs[2].default_value = rot; n.inputs[3].default_value = scale
        return n.outputs[0]

    def bump(self, height, strength, distance, normal=None):
        n = self.node('ShaderNodeBump')
        n.inputs['Strength'].default_value = strength; n.inputs['Distance'].default_value = distance
        self.set(n.inputs['Height'], height)
        if normal is not None:
            self.set(n.inputs['Normal'], normal)
        return n.outputs[0]

    def attr(self, name, out=2):
        n = self.node('ShaderNodeAttribute', attribute_name=name)
        return n.outputs[out]

    def sep(self, vec):
        n = self.node('ShaderNodeSeparateXYZ'); self.set(n.inputs[0], vec)
        return n.outputs

    def finish(self, base, rough, normal=None, spec=0.3):
        b = self.node('ShaderNodeBsdfPrincipled')
        self.set(b.inputs['Base Color'], base); self.set(b.inputs['Roughness'], rough)
        b.inputs['Specular IOR Level'].default_value = spec
        if normal is not None:
            self.set(b.inputs['Normal'], normal)
        o = self.node('ShaderNodeOutputMaterial')
        self.nt.links.new(b.outputs[0], o.inputs[0])
        return self.mat


def make_image(name, arr_rgba):
    """arr_rgba: (rows, cols, 4) float32 in layout row order (row 0 = north); stored for UVs with v up = north."""
    a = np.ascontiguousarray(arr_rgba[::-1]).astype(np.float32)
    img = bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=True, float_buffer=True, is_data=True)
    img.pixels.foreach_set(a.ravel())
    img.filepath_raw = os.path.join(OUT, 'textures', name + '.exr'); img.file_format = 'OPEN_EXR'
    img.save()
    img.pack()
    return img


def ground_material():
    nb = NB('AW_Ground')
    # masks
    pathv = np.clip(0.5 - I.path_sd / 4.0, 0, 1); pav = np.clip(0.5 - np.minimum(I.paving_sd, I.plaza_sd + 0.3) / 2.0, 0, 1)
    bedv = np.clip(0.5 - I.bed_sd / 2.0, 0, 1)
    wet = np.clip(1 - I.ch_d / 6.0, 0, 1); rim = np.clip(1 + I.D / 12.0, 0, 1); wear = np.clip(1 - I.bsd / 3.0, 0, 1)
    m1 = make_image('AW_ground_masks_1', np.stack([pathv, I.LG, bedv, pav], -1))
    m2 = make_image('AW_ground_masks_2', np.stack([wet, rim, wear, I.rockzone], -1))
    tc = nb.node('ShaderNodeTexCoord'); pos = tc.outputs['Object']; uv = tc.outputs['UV']

    def tex(img):
        n = nb.node('ShaderNodeTexImage', image=img, interpolation='Linear', extension='EXTEND')
        nb.set(n.inputs[0], uv)
        s = nb.node('ShaderNodeSeparateColor'); nb.set(s.inputs[0], n.outputs[0])
        return s.outputs[0], s.outputs[1], s.outputs[2], n.outputs[1]
    t_path, t_lg, t_bed, t_pav = tex(m1)
    t_wet, t_rim, t_wear, t_rock = tex(m2)
    geo = nb.node('ShaderNodeNewGeometry'); nz = nb.sep(geo.outputs['Normal'])[2]
    lip = nb.attr('lip')
    n_big = nb.noise(pos, 0.045, 3.0, 0.55); n_mid = nb.noise(pos, 0.42, 4.0, 0.6); n_fine = nb.noise(pos, 5.5, 2.0, 0.6)
    n_edge = nb.noise(pos, 1.6, 3.0, 0.6)
    gfac = nb.math('ADD', nb.math('ADD', nb.math('MULTIPLY', n_big, 0.55), nb.math('MULTIPLY', n_mid, 0.30)), nb.math('MULTIPLY', n_fine, 0.15))
    grass = nb.ramp(gfac, [(0.30, (0.055, 0.135, 0.022)), (0.47, (0.095, 0.215, 0.030)), (0.60, (0.160, 0.300, 0.045)), (0.74, (0.270, 0.360, 0.065))])
    # the long grass's ground: golden-olive
    lg_col = nb.mix(n_mid, (0.20, 0.25, 0.05), (0.36, 0.33, 0.085))
    col = nb.mix(nb.math('MULTIPLY', t_lg, 0.75), grass, lg_col)
    # damp, richer green beside the stream
    col = nb.mix(nb.math('MULTIPLY', nb.maprange(t_wet, 0.45, 0.85), 0.5), col, (0.05, 0.15, 0.03))
    # worn, drier grass along the paths and by the doors
    pathw = nb.math('ADD', t_path, nb.math('MULTIPLY', nb.math('SUBTRACT', n_edge, 0.5), 0.16))
    fringe = nb.math('MULTIPLY', nb.maprange(pathw, 0.36, 0.5), 0.55)
    col = nb.mix(fringe, col, (0.26, 0.25, 0.075))
    col = nb.mix(nb.math('MULTIPLY', nb.maprange(t_wear, 0.55, 1.0), 0.35), col, (0.25, 0.22, 0.09))
    # dirt paths with pebbles
    peb = nb.voronoi(pos, 7.0, 'F1')
    dirt = nb.mix(n_mid, (0.215, 0.135, 0.070), (0.36, 0.255, 0.140))
    dirt = nb.mix(nb.maprange(peb, 0.0, 0.22, 1.0, 0.0), dirt, (0.40, 0.35, 0.28))
    p_fac = nb.maprange(pathw, 0.475, 0.535)
    col = nb.mix(p_fac, col, dirt)
    # the square's setts and the roost's yard
    cob_e = nb.voronoi(pos, 2.4, 'DISTANCE_TO_EDGE'); cob_c = nb.voronoi(pos, 2.4, 'F1', out=1)
    cob = nb.mix(nb.sep(cob_c)[0], (0.30, 0.25, 0.19), (0.47, 0.42, 0.34))
    cob = nb.mix(nb.maprange(cob_e, 0.0, 0.05, 1.0, 0.0), cob, (0.12, 0.10, 0.08))
    pavw = nb.math('ADD', t_pav, nb.math('MULTIPLY', nb.math('SUBTRACT', n_edge, 0.5), 0.10))
    v_fac = nb.maprange(pavw, 0.47, 0.53)
    col = nb.mix(v_fac, col, cob)
    # garden beds: dark tilled soil in rows
    rows = nb.node('ShaderNodeTexWave', wave_type='BANDS', bands_direction='X'); nb.set(rows.inputs['Vector'], pos); rows.inputs['Scale'].default_value = 1.7; rows.inputs['Distortion'].default_value = 0.6
    soil = nb.mix(rows.outputs[1], (0.050, 0.030, 0.018), (0.115, 0.072, 0.042))
    bedw = nb.math('ADD', t_bed, nb.math('MULTIPLY', nb.math('SUBTRACT', n_edge, 0.5), 0.08))
    b_fac = nb.maprange(bedw, 0.46, 0.54)
    col = nb.mix(b_fac, col, soil)
    # steep ground shows earth and stone
    steep = nb.maprange(nz, 0.80, 0.62)
    col = nb.mix(steep, col, nb.mix(n_mid, (0.20, 0.15, 0.10), (0.33, 0.27, 0.19)))
    # the turf's hanging edge: soil and roots
    soil_edge = nb.mix(nb.noise(pos, 3.0, 4.0, 0.7), (0.065, 0.040, 0.024), (0.17, 0.115, 0.07))
    col = nb.mix(nb.maprange(lip, 0.45, 0.8), col, soil_edge)
    # bumps
    hgt = nb.math('ADD', nb.math('MULTIPLY', n_fine, 0.05), nb.math('MULTIPLY', nb.noise(pos, 22.0, 2.0, 0.6), 0.025))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', nb.math('MULTIPLY', peb, p_fac), -0.05))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', nb.math('MULTIPLY', nb.maprange(cob_e, 0.0, 0.09), v_fac), 0.05))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', nb.math('MULTIPLY', rows.outputs[1], b_fac), 0.10))
    nrm = nb.bump(hgt, 0.6, 1.0)
    rough = nb.math('SUBTRACT', 0.92, nb.math('MULTIPLY', p_fac, 0.06))
    return nb.finish(col, rough, nrm, 0.25)


def rock_material():
    nb = NB('AW_Rock')
    tc = nb.node('ShaderNodeTexCoord'); pos = tc.outputs['Object']
    geo = nb.node('ShaderNodeNewGeometry'); nz = nb.sep(geo.outputs['Normal'])[2]
    p = nb.sep(pos)
    # beds of tone: mostly by height, tilted and warped a little
    warp = nb.noise(pos, 0.021, 2.0, 0.5)
    zb = nb.math('ADD', nb.math('ADD', p[2], nb.math('MULTIPLY', p[0], 0.07)), nb.math('ADD', nb.math('MULTIPLY', p[1], 0.045), nb.math('MULTIPLY', warp, 5.0)))
    comb = nb.node('ShaderNodeCombineXYZ'); nb.set(comb.inputs[0], nb.math('MULTIPLY', p[0], 0.012)); nb.set(comb.inputs[1], nb.math('MULTIPLY', p[1], 0.012)); nb.set(comb.inputs[2], nb.math('MULTIPLY', zb, 0.30))
    tone = nb.noise(comb.outputs[0], 1.0, 3.0, 0.55)
    base = nb.ramp(tone, [(0.22, (0.170, 0.105, 0.060)), (0.38, (0.340, 0.225, 0.115)), (0.50, (0.450, 0.325, 0.185)), (0.60, (0.300, 0.180, 0.095)), (0.70, (0.400, 0.280, 0.150)), (0.82, (0.540, 0.440, 0.290))])
    # blocks differ a little in brightness; a few fine cracks are darker
    blk = nb.sep(nb.voronoi(nb.mapping(pos, (1.0, 1.0, 1.9)), 0.119, 'F1', out=1))[0]
    base = nb.mix(1.0, base, nb.ramp(blk, [(0.0, (0.80, 0.80, 0.82)), (1.0, (1.16, 1.13, 1.06))]), 'MULTIPLY')
    cr1 = nb.voronoi(nb.mapping(pos, (1.0, 1.0, 2.2)), 0.34, 'DISTANCE_TO_EDGE')
    crack = nb.maprange(cr1, 0.0, 0.022, 1.0, 0.0)
    base = nb.mix(nb.math('MULTIPLY', crack, 0.40), base, (0.075, 0.050, 0.034))
    lines = nb.noise(nb.mapping(comb.outputs[0], (1.0, 1.0, 9.0)), 1.0, 2.0, 0.6)
    base = nb.mix(nb.math('MULTIPLY', nb.maprange(lines, 0.52, 0.62), 0.22), base, (0.10, 0.065, 0.04))
    # moss and grass on the ledges, lichen on the faces
    n_moss = nb.noise(pos, 0.5, 4.0, 0.65)
    ledge = nb.math('MULTIPLY', nb.maprange(nz, 0.45, 0.85), nb.maprange(n_moss, 0.30, 0.62))
    moss = nb.mix(nb.noise(pos, 2.2, 3.0, 0.6), (0.060, 0.130, 0.022), (0.150, 0.270, 0.045))
    base = nb.mix(ledge, base, moss)
    lichen = nb.math('MULTIPLY', nb.maprange(nb.noise(pos, 0.9, 5.0, 0.7), 0.60, 0.74), 0.30)
    base = nb.mix(lichen, base, (0.42, 0.43, 0.30))
    # the creases and caves darker (baked), the deep underside a touch cooler
    ao = nb.attr('ao')
    base = nb.mix(1.0, base, nb.mix(ao, (0.20, 0.17, 0.19), (1.0, 1.0, 1.0)), 'MULTIPLY')
    deep = nb.math('MULTIPLY', nb.maprange(p[2], -35.0, -105.0), 0.28)
    base = nb.mix(deep, base, (0.16, 0.14, 0.16))
    # bump: chunks, grain, bedding lines
    hgt = nb.math('ADD', nb.math('MULTIPLY', nb.noise(pos, 0.75, 6.0, 0.62), 0.55), nb.math('MULTIPLY', nb.noise(pos, 5.0, 4.0, 0.6), 0.10))
    hgt = nb.math('SUBTRACT', hgt, nb.math('MULTIPLY', crack, 0.30))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', lines, 0.10))
    nrm = nb.bump(hgt, 0.75, 0.6)
    rough = nb.math('ADD', 0.80, nb.math('MULTIPLY', ledge, 0.12))
    return nb.finish(base, rough, nrm, 0.3)


# ====================================================================================================== run
ground = build_ground()
ground.data.materials.append(ground_material())
caves = []
if not NO_ROCK:
    rock, caves = build_rock()
    rock.data.materials.append(rock_material())
GUIDE['caves'] = caves
GUIDE['objects'] = {'AW_GROUND': 'the ground: sit things on it; vertex groups grass, long_grass, beds, paths, rim, flowers, rock; UVMap = planar; attribute lip', 'AW_ROCK': 'the cliffs, crags and the underside down to the point'}
json.dump(GUIDE, open(os.path.join(OUT, 'island-guide.json'), 'w'), indent=1)

for ob in col.objects:
    ob.data.color_attributes.active_color = ob.data.color_attributes.get('Col') or ob.data.color_attributes[0] if len(ob.data.color_attributes) else None

blend_path = os.path.join(OUT, f'island-{TAG}.blend')
try:
    bpy.ops.file.pack_all()
except Exception as e:
    log('pack_all:', e)
bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
log('saved', blend_path)
tri = 0
for ob in col.objects:
    me = ob.data
    tri += sum(len(p.vertices) - 2 for p in me.polygons)
log('triangles in AW_ISLAND:', tri)
try:
    for ob in scene.objects:
        ob.select_set(ob.name in [o.name for o in col.objects])
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f'island-{TAG}.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_image_format='NONE')
    log('glb written')
except Exception as e:
    log('GLB export failed:', repr(e))
json.dump({'tag': TAG, 'triangles': tri, 'blend': blend_path, 'seconds': round(time.time() - T0, 1)}, open(os.path.join(OUT, 'work', f'build-{TAG}.json'), 'w'))
log('done')
