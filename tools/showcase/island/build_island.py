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
GAME = arg('--game', False, bool)          # a light copy for the browser game: coarser ground and rock, no grass fringe
VOX = arg('--vox', 0.8 if GAME else 0.5, float)
GS = arg('--gs', 1.0 if GAME else 0.4, float)
NO_ROCK = arg('--no-rock', False, bool)
BUDGET = arg('--budget', 250000 if GAME else 1450000, int)      # triangles for the whole island
NO_OPEN = arg('--no-open', False, bool)
RESERVE = arg('--reserve', 70000 if GAME else 265000, int)     # of those, kept for stones, steps, edging and the grass fringe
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
    ch_ground = hf.bilinear(I.H_hill_plain, ch[:, 0], ch[:, 1], HF)          # the bank's level: the plain hill, falling steadily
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
            'note': 'centre line from the wheel pit to the rim; the ground has a trench along it (0.62 m deep, deeper at the lip); bank_z is the ground beside the trench; the water surface is water_line_blender_xyz (bank - 0.18, dropping 0.37 more over the last 5 m)',
            'points_blender_xyz_bank': [[round(float(x), 2), round(float(-z), 2), round(float(h), 3)] for (x, z), h in zip(ch, ch_ground)],
        },
        'fall': {'rim_blender_xyz': [float(I.fall_rim[0]), float(-I.fall_rim[1]), float(ch_ground[-1] - 0.25)], 'dir_blender_xy': [float(I.fall_dir[0]), float(-I.fall_dir[1])],
                 'note': 'where the channel meets the new rim, and the way the water leaves (the rim moved out from the greybox here)'},
        'spring': {'centre_blender_xy': [I.spring['c'][0], -I.spring['c'][1]], 'brass_rim_z': I.spring['rim_y'], 'ground_z': I.spring['ground_y'], 'inner_radius': I.spring['r'],
                   'note': 'the basin sits on the rounded top of one soft grassy mound of the hill behind the mill (no tower, no crag); rock shows only in the narrow notch behind the wheel, under the flume; water surface about rim - 0.1'},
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


# ====================================================================================================== rim grass
def build_rim_grass(bx, bz, by, ox, oz, over):
    """A fringe of thin grass along the whole rim, in tufts: short curved blades (20 to 40 cm, a finger or two wide)
    that hang over the lip or stand at its top, in the lawn's own colour and lit like the lawn. Real geometry."""
    rng = np.random.default_rng(91)
    PER = 36
    n = len(bx) * PER
    vi = np.repeat(np.arange(len(bx)), PER)
    tx = -oz[vi]; tz = ox[vi]                                  # along the rim
    # tufts: blades gather round a few centres per rim vertex
    tuft = rng.integers(0, 4, n)
    tcen = (tuft - 1.5) * 0.11 + vnoise2(bx[vi] * 3.1 + tuft, bz[vi] * 3.1, 93) * 0.05
    u = (tcen + rng.normal(0, 0.028, n)).astype(np.float32)
    hang = rng.uniform(0, 1, n) < 0.55
    clump = np.clip(0.6 + 0.4 * vnoise2(bx[vi] / 1.3 + 4.0, bz[vi] / 1.3 + 8.0, 92) + rng.uniform(-0.12, 0.12, n), 0.3, 1.15).astype(np.float32)
    px = bx[vi] + tx * u; pz = bz[vi] + tz * u; py = by[vi]
    o_x = ox[vi]; o_z = oz[vi]
    r1 = rng.uniform(0, 1, n).astype(np.float32); r2 = rng.uniform(0, 1, n).astype(np.float32); r3 = rng.uniform(0, 1, n).astype(np.float32)
    side = rng.normal(0, 0.05, n).astype(np.float32)
    back = 0.04 + 0.42 * r1
    rootx = px - o_x * back; rootz = pz - o_z * back
    sdv = I.land_sd(rootx, rootz)
    lipw = 1.1
    tt = np.clip((sdv + lipw) / lipw, 0, 1)
    rooty = hf.bilinear(I.H, rootx, rootz, HF) - 0.26 * (1 - np.sqrt(np.maximum(0.0, 1 - tt * tt))) - 0.02
    hx_ = px + o_x * over[vi] * (0.45 + 0.55 * r1); hz_ = pz + o_z * over[vi] * (0.45 + 0.55 * r1)
    rootx = np.where(hang, hx_, rootx); rootz = np.where(hang, hz_, rootz)
    rooty = np.where(hang, py - 0.03 - 0.13 * r2, rooty)
    L = np.where(hang, 0.20 + 0.22 * r3, 0.14 + 0.20 * r3) * clump
    m_out = np.where(hang, 0.07 + 0.08 * r2, 0.02 + 0.05 * r2)
    m_up = np.where(hang, 0.06 * L, 0.60 * L)                   # hanging blades rise a touch, then droop
    t_out = np.where(hang, m_out + 0.06 + 0.07 * r1, m_out + 0.04 + 0.10 * r3)
    t_up = np.where(hang, -0.85 * L, 0.98 * L)
    midx = rootx + o_x * m_out + tx * side * 0.5; midz = rootz + o_z * m_out + tz * side * 0.5; midy = rooty + m_up
    tipx = rootx + o_x * t_out + tx * side; tipz = rootz + o_z * t_out + tz * side; tipy = rooty + t_up
    w = (0.007 + 0.009 * r2)                                    # half width: blades 1.4 to 3.2 cm across
    V = np.empty((n, 5, 3), np.float32)
    V[:, 0] = np.stack([rootx - tx * w, rooty, rootz - tz * w], 1); V[:, 1] = np.stack([rootx + tx * w, rooty, rootz + tz * w], 1)
    V[:, 2] = np.stack([midx - tx * w * 0.65, midy, midz - tz * w * 0.65], 1); V[:, 3] = np.stack([midx + tx * w * 0.65, midy, midz + tz * w * 0.65], 1)
    V[:, 4] = np.stack([tipx, tipy, tipz], 1)
    keepb = (hf.bilinear(I.ch_d, px, pz, HF) > 1.3) & (np.hypot(px - float(I.fall_rim[0]), pz - float(I.fall_rim[1])) > 2.8)   # none in the stream's mouth, its kerbs, or round the fall's lip
    V = V[keepb]; n = int(keepb.sum())
    base = (np.arange(n) * 5)[:, None]
    quads = (base + np.array([0, 1, 3, 2])[None, :]).tolist()
    tris = (base + np.array([2, 3, 4])[None, :]).tolist()
    Vf = V.reshape(-1, 3)
    ob = new_mesh_object('AW_RIM_GRASS', to_b(Vf[:, 0], Vf[:, 1], Vf[:, 2]), quads + tris, smooth=True)
    me = ob.data
    tipv = np.tile(np.array([0.0, 0.0, 0.55, 0.55, 1.0], np.float32), n)
    tint = np.repeat(rng.uniform(0, 1, n).astype(np.float32), 5)
    add_float_attr(me, 'tipv', tipv); add_float_attr(me, 'tint', tint)
    add_color_attr(me, 'Col', np.array([0.16, 0.19, 0.06], np.float32)[None, :] * (0.8 + 0.6 * tipv[:, None]) * (0.85 + 0.3 * tint[:, None]))
    nb = NB('AW_RimGrass')
    tv = nb.attr('tipv'); tn = nb.attr('tint')
    root = nb.mix(tn, (0.135, 0.145, 0.052), (0.200, 0.205, 0.064))
    tip = nb.mix(tn, (0.300, 0.290, 0.085), (0.440, 0.375, 0.118))
    colr = nb.mix(tv, root, tip)
    up = nb.node('ShaderNodeCombineXYZ'); up.inputs[0].default_value = 0.0; up.inputs[1].default_value = 0.0; up.inputs[2].default_value = 1.0
    me.materials.append(nb.finish(colr, 0.9, up.outputs[0], 0.05))       # lit like the lawn it grows from: never a dark fleck
    try:
        ob.visible_shadow = False
    except Exception:
        pass
    log(f'rim grass: {n} blades')
    return ob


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
    lipw = 1.1
    tt = np.clip((vsd + lipw) / lipw, 0, 1)
    vy = vy - 0.26 * (1 - np.sqrt(np.maximum(0.0, 1 - tt * tt)))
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
    n4 = smoothstep(0.55, 0.9, 0.5 + 0.5 * vnoise2(bx / 11.0 + 9.0, bz / 11.0 + 2.0, 74))
    hem = 0.22 + 0.55 * n2 * (0.35 + 0.65 * n3) + 0.45 * n3 * n3 + 1.5 * n4 * (0.5 + 0.5 * n2)
    over = 0.05 + 0.30 * n3 + 0.35 * n4
    rows = [(over, 0.16 + 0.06 * n1 + 0.15 * n4), (over - 0.08, 0.22 + 0.45 * hem), (over - 0.40, 0.20 + hem), (-4.6, 0.05 + hem)]
    nb = len(bverts)
    sk_x = []; sk_y = []; sk_z = []
    tuck = np.full(nb, 0.3, np.float32)
    for tcand in (0.6, 1.0, 1.6, 2.4, 3.4, 4.6):
        ok = (I.land_sd(bx - ox * tcand, bz - oz * tcand) < -0.72 * tcand) & (tuck >= 0.55 * tcand - 0.05) \
            & (hf.bilinear(I.H, bx - ox * tcand, bz - oz * tcand, HF) > by - 0.05) & (hf.bilinear(I.H, bx - ox * tcand * 0.5, bz - oz * tcand * 0.5, HF) > by - 0.05)
        tuck = np.where(ok, tcand, tuck)
    for ri, (off, down) in enumerate(rows):
        o_ = -tuck if ri == len(rows) - 1 else off
        sk_x.append(bx + ox * o_); sk_z.append(bz + oz * o_); sk_y.append(by - down)
    if not GAME:
        build_rim_grass(bx, bz, by, ox, oz, over)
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
    lip = np.concatenate([0.30 * smoothstep(-0.9, 0.0, vsd), np.full(nb, 0.42), np.full(nb, 0.62), np.full(nb, 0.92), np.full(nb, 1.0)]).astype(np.float32)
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
    gn = (0.5 + 0.5 * fbm2(vx / 14.0, vz / 14.0, 3, seed=82))[:, None]
    gcol = np.array([0.150, 0.180, 0.060], np.float32) * (1 - gn) + np.array([0.300, 0.290, 0.090], np.float32) * gn
    gcol = gcol * (1 - lgv[:, None] * 0.85) + np.array([0.520, 0.390, 0.120], np.float32) * lgv[:, None] * 0.85
    def over(cur, m, colr):
        return cur * (1 - m[:, None]) + np.array(colr, np.float32) * m[:, None]
    gcol = over(gcol, path, (0.46, 0.31, 0.12)); gcol = over(gcol, np.maximum(pav, plz), (0.40, 0.29, 0.22)); gcol = over(gcol, beds, (0.10, 0.065, 0.04))
    gcol = over(gcol, rock, (0.38, 0.30, 0.20))
    skc = [np.tile(np.array(c_, np.float32), (nb, 1)) for c_ in [(0.15, 0.18, 0.06), (0.12, 0.15, 0.05), (0.10, 0.11, 0.045), (0.08, 0.06, 0.04)]]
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
    (-24, -21, (9.0, 6.0, 12.0)), (36, -29, (8.0, 5.5, 11.0)), (-63, -36, (10.0, 7.0, 13.0)), (118, -16, (5.5, 3.6, 8.0)), (203, -22, (5.0, 3.4, 7.0)), (-104, -17, (6.0, 4.0, 8.0)),
    (8, -52, (7.0, 5.0, 9.0)),
]
BUTTRESS = [  # angle (deg), how far it stands out (m), half width (deg), lean (deg per 100 m down), from level, to level
    (-58, 12.0, 14, 22, -5, -78), (-22, 7.5, 9, -16, -16, -52), (10, 11.0, 14, 9, -3, -46), (44, 12.0, 11, -24, -12, -92),
    (92, 8.5, 12, 15, -6, -70), (168, 9.5, 15, -12, -8, -84), (-118, 8.0, 12, 20, -10, -64), (-88, 6.5, 8, -10, -34, -96), (22, 6.0, 8, 14, -50, -100),
]
SHELVES = [(18, 52, -4.5, 4.8), (-82, -50, -6.2, 5.2), (96, 132, -3.6, 4.2)]                                 # from angle, to angle (deg), top level, how far it stands out
HANGING = [  # hanging masses under the island: offset from the point's axis (x, z), radius, level where it leaves the body, its own tip
    (18, -14, 9.0, -62, -97), (-16, 10, 8.0, -58, -93), (6, 20, 7.0, -70, -101), (-4, -6, 6.0, -95, -118), (9, 3, 5.0, -92, -110), (-10, -14, 5.5, -88, -106),
    (38, -22, 8.5, -37, -68), (30, 30, 7.5, -40, -66), (-36, -30, 8.0, -36, -63), (-34, 26, 7.0, -42, -66),
]


def build_rock():
    h = VOX
    ox = I.outline
    xa = math.floor(ox[:, 0].min() - 6); xb = math.ceil(max(ox[:, 0].max(), 26.5) + 6)
    za = math.floor(ox[:, 1].min() - 6); zb = math.ceil(ox[:, 1].max() + 6)
    ya = -122.0; yb = 21.5
    gx = np.arange(xa, xb + 1e-6, h, dtype=np.float32); gy = np.arange(ya, yb + 1e-6, h, dtype=np.float32); gz = np.arange(za, zb + 1e-6, h, dtype=np.float32)
    nx, ny, nz = len(gx), len(gy), len(gz)
    log(f'rock grid {nx} x {ny} x {nz} = {nx * ny * nz / 1e6:.1f} M at {h} m')
    X2, Z2 = np.meshgrid(gx, gz, indexing='ij')
    Dm = hf.bilinear(I.Dc, X2, Z2, HC)
    spur = I.spur_sd(X2, Z2); cove = I.cove_sd(X2, Z2)
    Db = np.minimum(Dm, spur)
    Dcone = np.hypot(X2 - TIP[0], Z2 - TIP[1]) - RC
    theta2 = np.degrees(np.arctan2(Z2 - TIP[1], X2 - TIP[0]))

    def angdiff(a, b):
        return (a - b + 180.0) % 360.0 - 180.0
    rib_noise = 1.6 * vnoise2(theta2 / 9.0, theta2 * 0 + 0.5, 131)

    def ribs_at(yf):
        out = np.full(X2.shape, -3.6, np.float32) + rib_noise
        for (deg, amp, half, lean, y_from, y_to) in BUTTRESS:
            w_ = float(smoothstep(y_from + 7.0, y_from, yf)) * (1 - float(smoothstep(y_to, y_to - 11.0, yf)))
            if w_ <= 0.001:
                continue
            out = out + (amp + 3.6) * w_ * np.exp(-(angdiff(theta2, deg + lean * (-yf) / 100.0) / half) ** 2)
        return out
    und_lat = (0.35 + 0.65 * (0.5 + 0.5 * vnoise2(theta2 / 26.0 + 5.0, theta2 * 0 + 1.5, 132))) * (1 - 0.9 * np.exp(-(angdiff(theta2, 10.0) / 17.0) ** 2))
    bite2 = I.bite_sd(X2, Z2)
    spout2 = I.spout_sd(X2, Z2)
    chp = np.array(I.channel, np.float32)
    Lc = float(np.sum(np.hypot(np.diff(chp[:, 0]), np.diff(chp[:, 1]))))
    lip_lat, lip_t = hf.polyline_dist(X2, Z2, I.channel, want_t=True)                 # sideways distance from the stream's line, and how far along it
    pf = (X2 - float(I.fall_rim[0])) * float(I.fall_dir[0]) + (Z2 - float(I.fall_rim[1])) * float(I.fall_dir[1])     # metres past the rim point
    side_d = np.abs(-(X2 - float(I.fall_rim[0])) * float(I.fall_dir[1]) + (Z2 - float(I.fall_rim[1])) * float(I.fall_dir[0]))
    lip_lat = np.where(pf > 0, side_d, lip_lat)
    lip_arc = np.where(pf > 0, Lc + pf, lip_t)
    wl2 = hf.bilinear(I.H_hill_plain, X2, Z2, HF) - 0.18 - 0.37 * smoothstep(Lc - 5.0, Lc - 0.5, lip_arc)       # the water's level
    lip_top2 = (wl2 - 0.34) + (0.60 + 0.10 * smoothstep(Lc - 1.2, Lc - 0.2, lip_arc)) * smoothstep(0.71, 0.79, lip_lat)       # under the bed stones; a shoulder up behind the kerbs
    lip_back = (Lc - 2.0) - lip_arc
    lip_front = pf - 0.30
    lip_noise = 0.15 * vnoise2(X2 / 0.9, Z2 / 0.9, 141)
    lip_cut = (lip_lat < 1.45) & (lip_arc > Lc - 3.2) & (pf < 3.0)
    rimrock2 = hf.bilinear(I.rimrock, X2, Z2, HF)
    shelf_w = []
    for (a0_, a1_, ytop, wout) in SHELVES:
        mid = (a0_ + a1_) / 2.0; halfw = abs(a1_ - a0_) / 2.0
        win = smoothstep(halfw, halfw * 0.55, np.abs(angdiff(theta2, mid)))
        shelf_w.append((ytop, wout * win * (0.7 + 0.3 * vnoise2(X2 / 6.0, Z2 / 6.0, 133)) - 30.0 * (1 - win), 0.4 * vnoise2(X2 / 9.0 + 2.0, Z2 / 9.0, 134)))
    hang = [(TIP[0] + dx_, TIP[1] + dz_, R_, yt_, yb_) for (dx_, dz_, R_, yt_, yb_) in HANGING]
    hang_d = [np.hypot(X2 - hx_, Z2 - hz_) + 1.2 * vnoise2(X2 / 5.0 + i, Z2 / 5.0, 135) for i, (hx_, hz_, R_, yt_, yb_) in enumerate(hang)]
    # the cap: under the turf on the lawns, standing proud where the ground is steep (crags, faces, outcrops)
    Hf = I.H; rz = I.rockzone

    def dilate(A, rad):
        out = A.copy()
        for dxs in range(-rad, rad + 1):
            for dzs in range(-rad, rad + 1):
                if dxs * dxs + dzs * dzs <= rad * rad and (dxs or dzs):
                    out = np.maximum(out, np.roll(np.roll(A, dxs, 1), dzs, 0))
        return out
    relief_f = dilate(Hf, 10) + dilate(-Hf, 10)                 # how tall the local face is (max - min within 2.5 m)
    Hcap_f = Hf - 0.75
    Hcap = hf.bilinear(Hf, X2, Z2, HF)
    rz2 = smoothstep(0.42, 0.62, hf.bilinear(rz, X2, Z2, HF))
    relief2 = np.clip(hf.bilinear(relief_f, X2, Z2, HF) / 6.5, 0.16, 1.0)
    spring_quiet = smoothstep(2.6, 4.5, hf.bilinear(I.spring_d, X2, Z2, HF))
    wheel_quiet = smoothstep(0.3, 3.0, hf.bilinear(I.wheel_box, X2, Z2, HF))       # the wheel, its pit and the flume keep their room
    capamp = rz2 * relief2 * wheel_quiet * (0.5 + 0.5 * spring_quiet)
    behind = (0.75 - 1.75 * rimrock2) * (1 - rz2) - 0.16 * rz2
    capsmall = np.maximum(rz2 * (0.35 + 0.65 * wheel_quiet) * np.clip(hf.bilinear(relief_f, X2, Z2, HF) / 4.0, 0.22, 1.0), rimrock2)
    capamp = np.maximum(capamp, rimrock2 * 0.55)
    gxc, gzc = np.gradient(Hcap, h)
    capn = 1.0 / np.sqrt(1.0 + np.minimum(gxc * gxc + gzc * gzc, 36.0))
    floor2 = -3.4 - 0.85 * np.clip(X2 - 19.0, 0, 30) + 0.8 * vnoise2(X2 / 3.0, Z2 / 3.0, 91)
    dock_quiet = 1 - 0.10 * smoothstep(17.0, 6.0, np.hypot(X2 - 23.0, Z2 - 13.0))
    F = np.empty((nx, ny, nz), np.float32)
    SL = max(8, int(round(10.0 / h)))
    for j0 in range(0, ny, SL):
        j1 = min(ny, j0 + SL)
        ys = gy[j0:j1]
        slab = np.empty((nx, j1 - j0, nz), np.float32)
        capf = np.empty_like(slab)
        bandw = np.empty(j1 - j0, np.float32)
        for jj, y in enumerate(ys):
            wy = float(smoothstep(-10.0, -78.0, y))
            yf = float(y)
            ins = inset_of(yf)
            radf = max(0.0, min(1.0, (RC - ins) / RC)) ** 0.6
            gy_ = float(smoothstep(-4.0, -20.0, yf))
            undercut = 5.5 * float(smoothstep(-9.0, -14.0, yf)) * (1 - float(smoothstep(-24.0, -36.0, yf)))
            sl = Db * (1 - wy) + Dcone * wy + ins - ribs_at(yf) * (gy_ * radf) + undercut * und_lat
            if yf < -98.0:
                sl = np.maximum(sl, (-104.0 + 3.0 * vnoise2(X2 / 4.0, Z2 / 4.0, 136)) - yf)        # the main point ends broken; prongs hang on below
            for (ytop, wsh, ywob) in shelf_w:
                yt = ytop + ywob
                tout = np.clip(Dm / np.maximum(wsh, 0.5), 0.0, 1.0)
                thick = 7.5 * (1 - 0.72 * tout)
                sl = np.minimum(sl, np.maximum(np.maximum(Dm - wsh, yf - yt), (yt - thick) - yf) * 0.85)
            for (hx_, hz_, R_, yt_, yb_), hd_ in zip(hang, hang_d):
                if yb_ - 2 < yf < yt_ + 14:
                    rr_ = R_ * min(max((yf - yb_) / (yt_ - yb_), 0.0), 1.0) ** 0.75
                    sl = smin(sl, np.maximum(hd_ - rr_, yf - (yt_ + 12.0)), 2.5)
            if yf > -14:
                sl = np.maximum(sl, -(bite2 + 0.28 * max(-yf, 0.0)))
                sl = np.minimum(sl, np.maximum(spout2 - 0.1 + 0.16 * max(-yf, 0.0), yf + np.where(spout2 < -0.95, 1.7, 0.5)))
            if y > -30:
                dpt_ = min(max(-float(y), 0.0), 30.0)
                colm = spur - 0.12 + 0.07 * dpt_ + 0.5 * max(dpt_ - 5.0, 0.0)
                sl = np.minimum(sl, np.maximum(colm, float(y) + 0.5))
            if y > -15:
                c3 = np.maximum(np.maximum(cove, -(spur - 0.12)), floor2 - y)
                sl = np.maximum(sl, -c3)
            slab[:, jj, :] = sl
            capf[:, jj, :] = (y - Hcap) * capn + behind
            bandw[jj] = 8.5 + 15.0 * wy
        F0 = np.maximum(slab, capf)
        band = np.abs(F0) < bandw[None, :, None]
        bi, bj, bk = np.nonzero(band)
        if len(bi):
            x = gx[bi]; y = ys[bj]; z = gz[bk]
            wy = smoothstep(-10.0, -78.0, y)
            topq = 0.62 + 0.38 * smoothstep(0.0, -7.0, y)            # calmer just under the turf, so the lawn's edge is carried
            quiet = dock_quiet[bi, bk]
            nbig = fbm3(x / 41.0, y / 41.0, z / 41.0, 3, seed=101) * (3.2 + 9.0 * np.minimum(wy, 0.7)) + fbm3(x / 19.0, y / 55.0, z / 19.0, 2, seed=113) * (2.2 + 4.5 * wy)
            yb_ = y + 0.07 * x - 0.045 * z + 2.4 * vnoise2(x / 47.0, z / 47.0, 102)
            ybw = yb_ + 1.5 * vnoise2(yb_ / 8.5, x * 0 + 0.37, 103)
            kb = np.floor(ybw / 5.2); fb = ybw / 5.2 - kb
            kbi = kb.astype(np.int32)
            a0 = hn.hash01(kbi, seed=104) * 2 - 1; a1 = hn.hash01(kbi + 1, seed=104) * 2 - 1
            lat0 = 0.5 + 0.5 * vnoise3(x / 22.0, kb * 3.7, z / 22.0, 105); lat1 = 0.5 + 0.5 * vnoise3(x / 22.0, (kb + 1) * 3.7, z / 22.0, 105)
            tb = smoothstep(0.86, 1.0, fb)
            bed = ((a0 * lat0) * (1 - tb) + (a1 * lat1) * tb) * 2.6
            d1, d2, id1 = worley3(x / 8.4 + 0.3 * vnoise3(x / 9.0, y / 9.0, z / 9.0, 106), ybw / 4.4, z / 8.4, seed=107)
            blk = ((id1 >> np.uint32(8)) & np.uint32(0xFFFF)).astype(np.float32) / 65535.0 * 2 - 1
            crack = 1 - smoothstep(0.0, 0.15, d2 - d1)
            del d1, d2, id1
            d1b, d2b, id2 = worley3(x / 3.4, y / 2.1, z / 3.4, seed=108)
            blk2 = ((id2 >> np.uint32(8)) & np.uint32(0xFFFF)).astype(np.float32) / 65535.0 * 2 - 1
            crack2 = 1 - smoothstep(0.0, 0.14, d2b - d1b)
            del d1b, d2b, id2
            d1c, d2c, id3 = worley3(x / 1.25, y / 0.8, z / 1.25, seed=114)
            blk3 = ((id3 >> np.uint32(8)) & np.uint32(0xFFFF)).astype(np.float32) / 65535.0 * 2 - 1
            crack3 = 1 - smoothstep(0.0, 0.16, d2c - d1c)
            del d1c, d2c, id3
            fine = fbm3(x / 2.3, y / 2.3, z / 2.3, 3, seed=109)
            small = (blk2 * 0.55 + crack2 * 0.42 + blk3 * 0.16 + crack3 * 0.16 + fine * 0.22)
            rough = blk * 1.9 + crack * 1.3 + small
            body = slab[bi, bj, bk] + (nbig + bed + rough) * quiet * topq
            b1 = blk * 0.5 + 0.5; b2 = blk2 * 0.5 + 0.5; b3 = blk3 * 0.5 + 0.5
            groove = np.maximum(crack, np.maximum(crack2 * 0.85, crack3 * 0.5))
            kb2 = np.floor(ybw / 1.35); fb2 = ybw / 1.35 - kb2
            led = (hn.hash01(kb2.astype(np.int32), seed=115) * (1 - smoothstep(0.8, 1.0, fb2)) + hn.hash01(kb2.astype(np.int32) + 1, seed=115) * smoothstep(0.8, 1.0, fb2))
            stand_big = (b1 * 1.0 + np.maximum(bed, 0) * 0.3) * (1 - 0.9 * crack)
            stand_small = (b2 * 0.55 + b3 * 0.20 + led * 0.30) * (1 - 0.9 * np.maximum(crack2 * 0.9, crack3 * 0.5))
            cap = capf[bi, bj, bk] - capamp[bi, bk] * stand_big - capsmall[bi, bk] * stand_small
            F0[bi, bj, bk] = np.maximum(body, cap)
        # the cove: open sky between the landing and the spur, down to its floor
        if ys[-1] > -4.5 and ys[0] < 1.0:
            for jj, y in enumerate(ys):
                yf = float(y)
                if yf < -4.5 or yf > 1.0:
                    continue
                # nothing stands above the stones' seat in the stream's last metres; then the seat itself, smooth and exact
                F0[:, jj, :] = np.maximum(F0[:, jj, :], np.where(lip_cut, yf - lip_top2, -1e3))
                dep = np.clip(lip_top2 - yf, 0.0, 3.0)
                seat = np.maximum.reduce([lip_lat - (1.50 - 0.10 * dep) + lip_noise, yf - lip_top2, lip_back, (lip_top2 - 2.4) - yf, lip_front + 0.12 * dep])
                F0[:, jj, :] = np.minimum(F0[:, jj, :], seat)
        if ys[-1] > -12.5 and ys[0] < 0.6:
            # the plunge recess: under the lip the face goes back under the seat, so the water falls clear of the rock
            # (nothing stands out in front of the lip or below it in the water's way)
            for jj, y in enumerate(ys):
                yf = float(y)
                if yf < -12.5 or yf > 0.6:
                    continue
                dc = max(0.0, -0.95 - yf)
                fr = 0.30 - 0.12 * dc - 0.22 * max(dc - 0.6, 0.0)
                w = (1.25 + 0.32 * dc) * float(smoothstep(-12.5, -9.0, yf))
                r = np.maximum(lip_lat - w, fr - pf) + 0.22 * vnoise2(X2 / 1.4 + yf * 0.31, Z2 / 1.4, 151)
                F0[:, jj, :] = np.maximum(F0[:, jj, :], -r)
        F[:, j0:j1, :] = F0
        log(f'  rock field y {ys[0]:.0f}..{ys[-1]:.0f}: {len(bi) / 1e6:.2f} M band points')
    # caves in the cliff
    th = I.rim_theta; rr = I.rim_r
    cave_list = []
    cave_geo = []
    for (deg, y, (cw, chh, cd)) in CAVES:
        a = math.radians(deg % 360); k = int(round(a / (2 * math.pi) * len(th))) % len(th)
        wy = float(smoothstep(-10.0, -78.0, y))
        rs_ = np.arange(float(rr[k]) + 14.0, 8.0, -0.3, dtype=np.float32)
        fv = trilinear(F, xa, ya, za, h, hf.CENTRE[0] + math.cos(a) * rs_, np.full(rs_.shape, y, np.float32), hf.CENTRE[1] + math.sin(a) * rs_)
        hit = np.nonzero(fv < 0)[0]
        rad = float(rs_[hit[0]]) - 0.35 * cd if len(hit) else float(rr[k]) - inset_of(y) - 1.0
        cx = hf.CENTRE[0] + math.cos(a) * rad; cz = hf.CENTRE[1] + math.sin(a) * rad
        i0 = max(0, int((cx - 18 - xa) / h)); i1 = min(nx, int((cx + 18 - xa) / h))
        j0 = max(0, int((y - 12 - ya) / h)); j1 = min(ny, int((y + 12 - ya) / h))
        k0 = max(0, int((cz - 18 - za) / h)); k1 = min(nz, int((cz + 18 - za) / h))
        if i1 <= i0 or k1 <= k0:
            continue
        Xl, Yl, Zl = np.meshgrid(gx[i0:i1], gy[j0:j1], gz[k0:k1], indexing='ij')
        ca = math.cos(a); sa = math.sin(a)
        lr = (Xl - cx) * ca + (Zl - cz) * sa
        lt = -(Xl - cx) * sa + (Zl - cz) * ca
        e = np.sqrt((lr / cd) ** 2 + (lt / cw) ** 2 + ((Yl - y) / chh * np.where(Yl < y, 1.5, 1.0)) ** 2)
        cs = (e - 1.0) * min(cw, chh) + 1.5 * fbm3(Xl / 4.0, Yl / 3.0, Zl / 4.0, 3, seed=111) + 0.5 * vnoise3(Xl / 1.1, Yl / 0.8, Zl / 1.1, 112)
        cave_geo.append((cx, y, cz, ca, sa, cw, chh, cd))
        F[i0:i1, j0:j1, k0:k1] = np.maximum(F[i0:i1, j0:j1, k0:k1], -cs)
        cave_list.append({'mouth_blender_xyz': [round(cx + ca * 0.4 * cd, 2), round(-(cz + sa * 0.4 * cd), 2), round(y - chh * 0.6, 2)], 'out_blender_xy': [round(ca, 3), round(-sa, 3)], 'size_wide_tall_deep': [cw, chh, cd]})
    if VOX <= 0.4 and not NO_OPEN:
        # take off fins, flakes and spikes thinner than two cells (0.6 m): wear the rock back by one cell, then grow it
        # again by one cell (a morphological opening of the solid, as two separable 3-wide filters)
        def box3(A, op):
            for ax in range(3):
                a_ = np.swapaxes(A, 0, ax)
                m_ = a_.copy()
                op(m_[1:], a_[:-1], out=m_[1:])
                op(m_[:-1], a_[1:], out=m_[:-1])
                A = np.swapaxes(m_, 0, ax)
            return A
        F = np.ascontiguousarray(box3(box3(F, np.maximum), np.minimum))
        log('thin fins and spikes worn off')
    log('surface nets...')
    P, Q = surface_nets(F, xa, ya, za, h)
    log(f'rock raw: {len(P)} verts, {len(Q)} quads')
    # drop what the lawn hides: the flat cap under the turf, away from the rim and from any rock face
    hc = hf.bilinear(Hcap_f, P[:, 0], P[:, 2], HF)
    hid = (np.abs(P[:, 1] - hc) < 0.42) & (hf.bilinear(rz, P[:, 0], P[:, 2], HF) < 0.02) & (I.land_sd(P[:, 0], P[:, 2]) < -3.2)
    keepq = ~hid[Q].all(axis=1)
    Q = Q[keepq]
    used = np.zeros(len(P), bool); used[Q.ravel()] = True
    remap = np.cumsum(used) - 1
    P = P[used]; Q = remap[Q]
    parent = np.arange(len(P), dtype=np.int64)
    E = np.concatenate([Q[:, [0, 1]], Q[:, [1, 2]], Q[:, [2, 3]], Q[:, [3, 0]]])
    for _ in range(200):
        pu = parent[E[:, 0]]; pv = parent[E[:, 1]]
        m = np.minimum(pu, pv)
        before = parent.copy()
        np.minimum.at(parent, pu, m); np.minimum.at(parent, pv, m)
        for _ in range(40):
            nxt = parent[parent]
            if np.array_equal(nxt, parent):
                break
            parent = nxt
        if np.array_equal(parent, before):
            break
    sizes = np.bincount(parent, minlength=len(P))
    big = sizes[parent] >= int(2500 * (0.3 / VOX) ** 2)
    keepq = big[Q].all(axis=1)
    Q = Q[keepq]
    used = np.zeros(len(P), bool); used[Q.ravel()] = True
    remap = np.cumsum(used) - 1
    P = P[used]; Q = remap[Q]
    log(f'rock seen: {len(P)} verts, {len(Q)} quads (loose bits dropped: {int((~big).sum())} verts)')
    verts = to_b(P[:, 0], P[:, 1], P[:, 2])
    ob = new_mesh_object('AW_ROCK', verts, Q.tolist())
    me = ob.data
    # ---- thin it where nobody comes close: keep the top band, the dock, the mill's crag and the fall's side fuller
    ground_tris = sum(len(p.vertices) - 2 for p in bpy.data.objects['AW_GROUND'].data.polygons)
    target = BUDGET - ground_tris - RESERVE
    ratio = min(1.0, target / (len(Q) * 2.0))
    if ratio < 0.98:
        y = P[:, 1]
        d_dock = np.hypot(P[:, 0] - 22.0, P[:, 2] - 13.0); d_fall = np.hypot(P[:, 0] + 31.0, P[:, 2] + 72.0)
        keepw = 0.16 + 0.50 * smoothstep(-30.0, -8.0, y)
        keepw = np.maximum(keepw, smoothstep(36.0, 14.0, d_dock) * smoothstep(-42.0, -16.0, y))            # shot 3 passes 3 to 5 m from here
        keepw = np.maximum(keepw, smoothstep(34.0, 12.0, d_fall) * smoothstep(-30.0, -10.0, y))            # shot 6a goes over the lip
        keepw = np.maximum(keepw, 0.62 * smoothstep(95.0, 45.0, d_fall) * smoothstep(-100.0, -40.0, y))    # the farewell looks back at this whole face
        keepw = np.maximum(keepw, 0.95 * smoothstep(9.0, 5.0, np.hypot(P[:, 0] + 80.9, P[:, 2] + 51.5)))   # the notch behind the wheel
        keepw = np.clip(keepw, 0.05, 1.0)
        vg = ob.vertex_groups.new(name='keep')
        qz = np.round(keepw * 10).astype(np.int32)
        for lvl in range(1, 11):
            ids = np.nonzero(qz == lvl)[0]
            if len(ids):
                vg.add(ids.tolist(), lvl / 10.0, 'REPLACE')
        md = ob.modifiers.new('dec', 'DECIMATE'); md.decimate_type = 'COLLAPSE'; md.ratio = ratio
        md.vertex_group = 'keep'; md.invert_vertex_group = True; md.vertex_group_factor = 3.0     # inverted: high weight = kept
        md.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = ob
        for o in bpy.context.view_layer.objects:
            o.select_set(o is ob)
        log(f'thinning the rock to {ratio:.2f}...')
        bpy.ops.object.modifier_apply(modifier='dec')
        me = ob.data
        ob.vertex_groups.remove(ob.vertex_groups['keep'])
        log(f'rock after thinning: {len(me.vertices)} verts, {len(me.polygons)} faces')
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    try:
        me.set_sharp_from_angle(angle=math.radians(58.0))
    except Exception as e:
        log('sharp edges:', e)
    me.update()
    nv = len(me.vertices)
    co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    nrm = np.empty(nv * 3, np.float32); me.vertices.foreach_get('normal', nrm); nrm = nrm.reshape(-1, 3)
    P = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)            # back to layout axes for the field look-ups
    nlx = nrm[:, 0]; nly = nrm[:, 2]; nlz = -nrm[:, 1]

    def ao_at(dist):
        v = trilinear(F, xa, ya, za, h, P[:, 0] + nlx * dist, P[:, 1] + nly * dist, P[:, 2] + nlz * dist)
        return np.clip(v / dist, 0, 1)
    ao = 0.20 + 0.80 * (0.30 * ao_at(1.0) + 0.40 * ao_at(3.5) + 0.30 * ao_at(9.0))
    for (cx_, cy_, cz_, ca_, sa_, cw_, chh_, cd_) in cave_geo:
        lr = (P[:, 0] - cx_) * ca_ + (P[:, 2] - cz_) * sa_; lt = -(P[:, 0] - cx_) * sa_ + (P[:, 2] - cz_) * ca_
        e = np.sqrt((lr / cd_) ** 2 + (lt / cw_) ** 2 + ((P[:, 1] - cy_) / chh_) ** 2)
        inside = smoothstep(1.35, 0.75, e) * smoothstep(0.55 * cd_, -0.2 * cd_, lr)      # darkest at the back
        ao = ao * (1 - 0.72 * inside)
    add_float_attr(me, 'ao', ao)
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
    I.cave_geo = cave_geo
    return ob, cave_list


# ====================================================================================================== the stone channel
def build_channel():
    """Kerb stones and bed slabs along the stream, to the water job's line: bed 0.30 under its water, kerb tops 0.50
    above it, water 1.5 m wide, kerbs 0.4 m."""
    ch = np.array(hf.resample_polyline(I.channel, 0.25), np.float32)
    seg = np.hypot(np.diff(ch[:, 0]), np.diff(ch[:, 1])); arc = np.concatenate([[0], np.cumsum(seg)])
    tx = np.gradient(ch[:, 0]); tz = np.gradient(ch[:, 1]); tl = np.hypot(tx, tz) + 1e-9; tx /= tl; tz /= tl
    sx_ = -tz; sz_ = tx
    # the bank's own level (the trench is cut into it): the ground to either side of the trench
    bank = hf.bilinear(I.H_hill_plain, ch[:, 0], ch[:, 1], HF)
    ker = np.ones(9) / 9.0
    bank = np.convolve(np.pad(bank, 4, mode='edge'), ker, mode='valid')
    L = float(arc[-1])
    water = bank - 0.18 - 0.37 * smoothstep(L - 5.0, L - 0.5, arc)
    rng = np.random.default_rng(23)
    V = []; Fc = []; tint = []

    def at(s_):
        s_ = min(max(s_, 0.0), L - 1e-3)
        i = int(np.searchsorted(arc, s_) - 1); i = max(0, min(i, len(arc) - 2))
        f = (s_ - arc[i]) / max(arc[i + 1] - arc[i], 1e-6)
        p = ch[i] * (1 - f) + ch[i + 1] * f
        return p, np.array([tx[i], tz[i]]), np.array([sx_[i], sz_[i]]), water[i] * (1 - f) + water[i + 1] * f

    def stone(c, t3, s3, n3, Ls, Ws, Hs, cham, tn):
        """A dressed stone with worn, rounded edges: a block whose top ring and shoulders are pulled in, each a little
        out of true."""
        base = len(V)
        j = rng.normal(0, 0.012, (4, 3))
        rings = [(0.00, -Hs), (0.00, -cham * 1.6), (cham * 0.45, -cham * 0.45), (cham * 1.25, 0.0)]
        for ri, (inset, up) in enumerate(rings):
            for qi, (a_, b_) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
                # corners pulled in a little more than the sides: a rounded plan
                cin = inset + (cham * 0.5 if ri >= 1 else 0.0)
                V.append(c + t3 * a_ * (Ls / 2 - cin) + s3 * b_ * (Ws / 2 - cin) + n3 * up + (j[qi] if ri >= 1 else 0.0))
                tint.append(tn)
        # edge midpoints on the top two rings, so the plan is eight-sided
        for ri, (inset, up) in ((2, rings[2]), (3, rings[3])):
            for qi, (a_, b_) in enumerate([(0, -1), (1, 0), (0, 1), (-1, 0)]):
                V.append(c + t3 * a_ * (Ls / 2 - inset) + s3 * b_ * (Ws / 2 - inset) + n3 * (up + 0.012))
                tint.append(tn)
        for r in range(1):
            for q in range(4):
                a_ = base + r * 4 + q; b_ = base + r * 4 + (q + 1) % 4
                Fc.append((a_, b_, b_ + 4, a_ + 4))
        # ring 1 (4 corners) to ring 2 (8: corners + mids), ring 2 to ring 3 (8), then the top fan
        m2 = base + 16; m3 = base + 20
        for q in range(4):
            c1a = base + 4 + q; c1b = base + 4 + (q + 1) % 4
            c2a = base + 8 + q; c2b = base + 8 + (q + 1) % 4
            c3a = base + 12 + q; c3b = base + 12 + (q + 1) % 4
            Fc.append((c1a, c1b, c2b, m2 + q, c2a))
            Fc.append((c2a, m2 + q, m3 + q, c3a))
            Fc.append((m2 + q, c2b, c3b, m3 + q))
        Fc.append((base + 12, m3 + 0, base + 13, m3 + 1, base + 14, m3 + 2, base + 15, m3 + 3))

    def frame(s_mid):
        p, t2, s2, wz = at(s_mid)
        _, _, _, wz2 = at(s_mid + 0.3); _, _, _, wz1 = at(s_mid - 0.3)
        slope = (wz2 - wz1) / 0.6
        t3 = np.array([t2[0], slope, t2[1]]); t3 /= np.linalg.norm(t3)
        return p, t2, s2, wz, t3

    for side in (-1, 1):
        s_ = float(rng.uniform(0, 0.3))
        while s_ < L:
            Ls = float(rng.uniform(0.42, 0.85))
            if s_ + Ls > L - 0.06:
                Ls = (L - 0.06) - s_
                if Ls < 0.3:
                    break
            p, t2, s2, wz, t3 = frame(s_ + Ls / 2)
            yaw = float(rng.normal(0, 0.07)) * (0.0 if s_ + Ls > L - 1.0 else 1.0)
            s3 = np.array([s2[0] + t2[0] * yaw, 0.0, s2[1] + t2[1] * yaw]); s3 /= np.linalg.norm(s3)
            n3 = np.cross(s3, t3); n3 = n3 if n3[1] > 0 else -n3
            Ws = 0.40 + float(rng.uniform(-0.03, 0.07))
            off = 0.75 + Ws / 2 + float(rng.uniform(-0.02, 0.03))
            top = wz + 0.46 + float(rng.uniform(-0.07, 0.06))
            c = np.array([p[0] + s2[0] * off * side, top, p[1] + s2[1] * off * side])
            stone(c, t3, s3, n3, Ls - float(rng.uniform(0.01, 0.04)), Ws, 0.9, 0.09, float(rng.uniform(0, 1)))
            s_ += Ls
    s_ = 0.0
    while s_ < L:
        Ls = float(rng.uniform(0.5, 0.95))
        if s_ + Ls > L + 0.05:
            Ls = (L + 0.05) - s_
            if Ls < 0.3:
                break
        p, t2, s2, wz, t3 = frame(s_ + Ls / 2)
        s3 = np.array([s2[0], 0.0, s2[1]])
        n3 = np.cross(s3, t3); n3 = n3 if n3[1] > 0 else -n3
        parts = ((-0.39, 0.76), (0.39, 0.76)) if rng.uniform() < 0.55 else ((-0.52, 0.5), (0.0, 0.52), (0.52, 0.5))
        for (o_, w_) in parts:
            c = np.array([p[0] + s2[0] * o_, wz - 0.30 + float(rng.uniform(-0.025, 0.02)), p[1] + s2[1] * o_])
            stone(c + n3 * float(rng.uniform(0.0, 0.035)), t3, s3, n3, Ls - 0.035, w_ - 0.03, 0.5, 0.085, float(rng.uniform(0, 1)))
        s_ += Ls
    Va = np.array(V, np.float32)
    ob = new_mesh_object('AW_CHANNEL', to_b(Va[:, 0], Va[:, 1], Va[:, 2]), Fc, smooth=True)
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(50.0))
    except Exception:
        pass
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects:
        o.select_set(o is ob)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    add_float_attr(ob.data, 'tint', np.array(tint, np.float32))
    tn = np.array(tint, np.float32)[:, None]
    add_color_attr(ob.data, 'Col', np.array([0.36, 0.31, 0.24], np.float32) * (0.8 + 0.4 * tn))
    I.channel_water = [[float(ch[i, 0]), float(-ch[i, 1]), float(water[i])] for i in range(0, len(ch), 4)]
    log(f'channel stones: {len(Fc) // 17}')
    return ob


# ====================================================================================================== boulders
def _icosphere(sub):
    t = (1 + 5 ** 0.5) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
         (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    v = [np.array(p, np.float64) / np.linalg.norm(p) for p in v]
    for _ in range(sub):
        cache = {}; nf = []

        def mid(a, b):
            k = (min(a, b), max(a, b))
            if k not in cache:
                m = (v[a] + v[b]) / 2; v.append(m / np.linalg.norm(m)); cache[k] = len(v) - 1
            return cache[k]
        for (a, b, c) in f:
            ab = mid(a, b); bc = mid(b, c); ca = mid(c, a)
            nf += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        f = nf
    return np.array(v, np.float32), f


def make_boulder_mesh(name, seed, sub=3):
    """A chiselled stone: a ball cut by random planes into flat faces, a little rough, flatter than wide."""
    rng = np.random.default_rng(seed)
    V, Fs = _icosphere(sub)
    V = V.astype(np.float64)
    for _ in range(int(rng.integers(11, 17))):
        n = rng.normal(size=3); n /= np.linalg.norm(n)
        d = float(rng.uniform(0.58, 0.93))
        over = V @ n - d
        m = over > 0
        V[m] -= np.outer(over[m], n)
    V += 0.035 * np.stack([vnoise3(V[:, 0] * 2.1 + seed, V[:, 1] * 2.1, V[:, 2] * 2.1, 7 + k) for k in range(3)], 1)
    V *= np.array([1.0, float(rng.uniform(0.72, 1.0)), float(rng.uniform(0.5, 0.78))])
    V[:, 2] -= V[:, 2].min()                       # sits on its base at z = 0 (Blender axes: Z up)
    me = bpy.data.meshes.new(name)
    me.from_pydata(V.astype(np.float32).tolist(), [], Fs)
    me.update()
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    try:
        me.set_sharp_from_angle(angle=math.radians(24.0))
    except Exception:
        pass
    h = V[:, 2] / max(V[:, 2].max(), 1e-6)
    add_color_attr(me, 'Col', np.array([0.36, 0.27, 0.16], np.float32)[None, :] * (0.75 + 0.35 * h[:, None]))
    return me


def build_boulders():
    """Loose stones in groups: along the rim, on the hill's flanks, beside the stream, here and there in the meadows."""
    rng = np.random.default_rng(41)
    sub = bpy.data.collections.new('AW_ISLAND_boulders'); col.children.link(sub)
    mat = rock_material('AW_Boulder', use_ao=False, bedding=False)
    meshes = [make_boulder_mesh(f'AW_BoulderMesh.{i + 1}', 300 + i, 3 if i < 2 else 2) for i in range(8)]
    for m in meshes:
        m.materials.append(mat)
    S = I.layout['sizes']
    placed = []; out = []

    def val(f, x, z):
        return float(hf.bilinear(f, np.array([x], np.float32), np.array([z], np.float32), HF)[0])
    kinds = [('rim', 15), ('hillfoot', 6), ('stream', 6), ('longgrass', 3)]
    for kind, count in kinds:
        n = 0; tries = 0
        while n < count and tries < 20000:
            tries += 1
            x = float(rng.uniform(X0 + 8, X1 - 8)); z = float(rng.uniform(Z0 + 8, Z1 - 8))
            d = val(I.D, x, z)
            if d > -1.3 or val(I.fr, x, z) > 0.03 or (kind != 'longgrass' and val(I.lgk, x, z) < 3.0) or val(I.path_sd, x, z) < 1.2 or val(I.bed_sd, x, z) < 1.0:
                continue
            if x > 5.0 and -8.0 < z < 30.0:
                continue                                  # the dock's side stays as built
            if val(I.ridge_lift, x, z) > 0.3 or val(I.spring_d, x, z) < 9.0:
                continue
            hh = val(I.H_hill_plain, x, z)
            if kind == 'rim' and not (-4.6 < d < -1.3):
                continue
            if kind == 'hillfoot' and not (0.25 < hh < 2.4 and val(I.bsd, x, z) > 9.0):
                continue
            if kind == 'longgrass' and not (val(I.LG, x, z) > 0.35 and val(I.lgk, x, z) > 3.5):
                continue
            if kind == 'stream' and not (2.3 < val(I.ch_d, x, z) < 5.5):
                continue
            if any(math.hypot(x - a, z - b) < 6.5 for a, b in placed):
                continue
            placed.append((x, z)); n += 1
            big = float(rng.uniform(0.6, 1.6)) * (1.2 if kind in ('rim', 'hill') else 0.62)
            group = [(x, z, big)]
            for _ in range(int(rng.integers(1, 5))):
                a = float(rng.uniform(0, 2 * math.pi)); r = big * float(rng.uniform(0.9, 1.9))
                group.append((x + math.cos(a) * r, z + math.sin(a) * r, big * float(rng.uniform(0.22, 0.55))))
            for (bx, bz, rad) in group:
                if val(I.LAND, bx, bz) > -0.6 or val(I.fr, bx, bz) > 0.2 or val(I.ridge_lift, bx, bz) > 0.3 or val(I.ch_d, bx, bz) < 1.9:
                    continue
                me = meshes[int(rng.integers(0, 4 if rad > 0.7 else 8))]
                ob = bpy.data.objects.new('AW_Boulder', me)
                sub.objects.link(ob)
                gy = val(I.H, bx, bz)
                sc = rad * float(rng.uniform(0.9, 1.15))
                ob.scale = (sc, sc * float(rng.uniform(0.85, 1.1)), sc * float(rng.uniform(0.8, 1.2)))
                ob.rotation_euler = (float(rng.normal(0, 0.12)), float(rng.normal(0, 0.12)), float(rng.uniform(0, 2 * math.pi)))
                ob.location = (bx, -bz, gy - sc * float(rng.uniform(0.28, 0.40)))
                out.append({'centre_blender_xy': [round(bx, 2), round(-bz, 2)], 'radius': round(sc, 2)})
    for (bx, bz, rad) in [(-77.2, -59.9, 0.9), (-82.5, -63.9, 1.15), (-75.5, -62.7, 0.6), (-83.4, -64.7, 0.42), (-78.0, -60.8, 0.34), (-84.9, -55.4, 0.8), (-84.6, -58.7, 0.55), (-85.5, -54.6, 0.3)]:
        me = meshes[int(rng.integers(0, 4 if rad > 0.7 else 8))]
        ob = bpy.data.objects.new('AW_Boulder', me); sub.objects.link(ob)
        gy = val(I.H, bx, bz); sc = rad
        ob.scale = (sc, sc * 0.95, sc * 0.9)
        ob.rotation_euler = (float(rng.normal(0, 0.1)), float(rng.normal(0, 0.1)), float(rng.uniform(0, 2 * math.pi)))
        ob.location = (bx, -bz, gy - sc * 0.42)
        out.append({'centre_blender_xy': [round(bx, 2), round(-bz, 2)], 'radius': round(sc, 2)})
    log(f'boulders: {len(out)} stones in {len(placed)} groups (8 of them set by hand on and round the spring\'s mound)')
    return out


# ====================================================================================================== garden beds' edging
def build_bed_edging():
    """Weathered boards round every garden bed (the soil inside is the dressing's to plant)."""
    rng = np.random.default_rng(57)
    V = []; Fc = []; tint = []

    def board(c, ax, ay, L_, W_, H_, tn):
        base = len(V)
        up = np.array([0.0, 1.0, 0.0])
        for dy in (0.0, H_):
            for (a_, b_) in [(-1, -1), (1, -1), (1, 1), (-1, 1)]:
                V.append(c + ax * a_ * L_ / 2 + ay * b_ * W_ / 2 + up * dy)
                tint.append(tn)
        Fc.extend([(base + 4, base + 5, base + 6, base + 7)])
        for q in range(4):
            a_ = base + q; b_ = base + (q + 1) % 4
            Fc.append((a_, b_, b_ + 4, a_ + 4))
    for b in I.beds:
        cx, cz = b['c']; hw, hd = b['half']; yaw = math.radians(b['yaw_deg'])
        ax = np.array([math.cos(yaw), 0.0, math.sin(yaw)]); az = np.array([-math.sin(yaw), 0.0, math.cos(yaw)])
        gy = float(hf.bilinear(I.H, np.array([cx], np.float32), np.array([cz], np.float32), HF)[0])
        c0 = np.array([cx, gy - 0.16, cz])
        Hh = 0.36
        for (o, along, half_len) in [(az * hd, ax, hw), (-az * hd, ax, hw), (ax * hw, az, hd), (-ax * hw, az, hd)]:
            # two boards per side, butted, a little out of true
            n = 2 if half_len > 1.9 else 1
            for k in range(n):
                seg = 2 * half_len / n
                mid = (-half_len + seg * (k + 0.5))
                jitter = float(rng.normal(0, 0.012))
                c = c0 + o * (1.0 + jitter) + along * mid + np.array([0.0, float(rng.uniform(-0.02, 0.02)), 0.0])
                side_axis = o / np.linalg.norm(o)
                board(c, along, side_axis, seg - 0.02, 0.07, Hh + float(rng.uniform(-0.02, 0.03)), float(rng.uniform(0, 1)))
        for (sx_, sz_) in [(1, 1), (1, -1), (-1, 1), (-1, -1)]:
            c = c0 + ax * hw * sx_ + az * hd * sz_
            board(c, ax, az, 0.11, 0.11, Hh + 0.12, float(rng.uniform(0, 1)))
    if not V:
        return None
    Va = np.array(V, np.float32)
    ob = new_mesh_object('AW_BED_EDGING', to_b(Va[:, 0], Va[:, 1], Va[:, 2]), Fc, smooth=False)
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects:
        o.select_set(o is ob)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    add_float_attr(ob.data, 'tint', np.array(tint, np.float32))
    tn = np.array(tint, np.float32)[:, None]
    add_color_attr(ob.data, 'Col', np.array([0.20, 0.14, 0.09], np.float32) * (0.8 + 0.4 * tn))
    nb = NB('AW_BedTimber')
    tc = nb.node('ShaderNodeTexCoord'); pos = tc.outputs['Object']
    t = nb.attr('tint')
    base = nb.ramp(t, [(0.0, (0.105, 0.070, 0.042)), (0.5, (0.170, 0.118, 0.070)), (1.0, (0.215, 0.165, 0.110))])
    grain = nb.noise(nb.mapping(pos, (1.0, 1.0, 14.0)), 3.0, 4.0, 0.6)
    base = nb.mix(1.0, base, nb.ramp(grain, [(0.3, (0.82, 0.82, 0.82)), (0.7, (1.12, 1.12, 1.12))]), 'MULTIPLY')
    nrm = nb.bump(grain, 0.5, 0.02)
    ob.data.materials.append(nb.finish(base, 0.78, nrm, 0.25))
    log(f'bed edging: {len(I.beds)} beds')
    return ob


# ====================================================================================================== steps on the hill's path
def build_hill_steps():
    """Worn stone steps set across the path where it climbs the windmill's hill, and up the trail on the spring's
    mound (a riser every stride on the steep parts), each of one to three stones a little out of line. They lie on
    the ground as it is (no height changes)."""
    rng = np.random.default_rng(77)
    V = []; Fc = []; tint = []
    n_steps = 0

    def stone(c, t3, s3, n3, Ls, Ws, Hs, cham, tn):
        base = len(V)
        j = rng.normal(0, 0.01, (4, 3))
        for ri, (inset, up) in enumerate([(0.0, -Hs), (0.0, -cham), (cham, 0.0)]):
            for qi, (a_, b_) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
                V.append(c + t3 * a_ * (Ls / 2 - inset) + s3 * b_ * (Ws / 2 - inset) + n3 * up + (j[qi] if ri else 0.0))
                tint.append(tn)
        for r in range(2):
            for q in range(4):
                a_ = base + r * 4 + q; b_ = base + r * 4 + (q + 1) % 4
                Fc.append((a_, b_, b_ + 4, a_ + 4))
        Fc.append((base + 8, base + 9, base + 10, base + 11))

    ways = [p for p in I.main_paths if p['name'] == 'path.square-hill'] + [t for t in I.trails if t['name'] == 'trail.spring-mound']
    for path in ways:
        wide = path['w'] > 1.2
        pts = np.array(hf.resample_polyline(path['pts'], 0.1), np.float32)
        seg = np.hypot(np.diff(pts[:, 0]), np.diff(pts[:, 1])); arc = np.concatenate([[0], np.cumsum(seg)])
        hgt = hf.bilinear(I.H, pts[:, 0], pts[:, 1], HF)
        half_w = path['w'] / 2
        s_ = 2.0 if wide else 0.8
        while s_ < arc[-1] - (1.0 if wide else 0.4):
            i = int(np.searchsorted(arc, s_)); i = min(max(i, 3), len(pts) - 4)
            slope = float((hgt[i + 3] - hgt[i - 3]) / max(arc[i + 3] - arc[i - 3], 1e-6))
            if abs(slope) < 0.16:
                s_ += 0.6
                continue
            t2 = pts[i + 2] - pts[i - 2]; t2 = t2 / (np.linalg.norm(t2) + 1e-9)
            s2 = np.array([-t2[1], t2[0]])
            t3 = np.array([t2[0], 0.0, t2[1]]); s3 = np.array([s2[0], 0.0, s2[1]]); n3 = np.array([0.0, 1.0, 0.0])
            k = int(rng.integers(2, 4)) if wide else 1
            edges = np.sort(rng.uniform(-half_w * 0.5, half_w * 0.5, k - 1))
            cuts = np.concatenate([[-half_w * 0.95], edges, [half_w * 0.95]])
            for a_, b_ in zip(cuts[:-1], cuts[1:]):
                wst = float(b_ - a_) - 0.03
                if wst < 0.25:
                    continue
                mid = (a_ + b_) / 2
                dep = float(rng.uniform(0.34, 0.5))
                cx = float(pts[i][0] + s2[0] * mid + t2[0] * rng.normal(0, 0.03)); cz = float(pts[i][1] + s2[1] * mid + t2[1] * rng.normal(0, 0.03))
                gy = float(hf.bilinear(I.H, np.array([cx], np.float32), np.array([cz], np.float32), HF)[0])
                stone(np.array([cx, gy + 0.075 + float(rng.uniform(-0.015, 0.02)), cz]), t3, s3, n3, dep, wst, 0.4, 0.035, float(rng.uniform(0, 1)))
            n_steps += 1
            s_ += max(0.17 / max(abs(slope), 0.16), 0.44 if wide else 0.50) + float(rng.uniform(-0.04, 0.08))      # a riser of about 17 cm, a tread never shorter than a foot's length
    if not V:
        return None
    Va = np.array(V, np.float32)
    ob = new_mesh_object('AW_HILL_STEPS', to_b(Va[:, 0], Va[:, 1], Va[:, 2]), Fc, smooth=True)
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(50.0))
    except Exception:
        pass
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.view_layer.objects:
        o.select_set(o is ob)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    add_float_attr(ob.data, 'tint', np.array(tint, np.float32))
    tn = np.array(tint, np.float32)[:, None]
    add_color_attr(ob.data, 'Col', np.array([0.42, 0.35, 0.25], np.float32) * (0.8 + 0.4 * tn))
    ob.data.materials.append(bpy.data.materials['AW_ChannelStone'])
    log(f'hill steps: {n_steps}')
    return ob


# ====================================================================================================== small falls
SMALL_FALLS = [0, 1, 3, 5]        # which of CAVES pour a thin fall (east-north-east, east-south-east, south, north-west)


def build_small_falls(cave_geo):
    """Thin falls that pour from four of the cliff's cave mouths into the cloud (boards 1 and 2): each a few crossed
    ribbons along the water's own arc, widening and fading as they drop, their streaks sliding down by a frame driver.
    Meshes only (no volumes); dithered, casting no shadow."""
    rng = np.random.default_rng(131)
    V = []; Fc = []; UV = []; fade = []
    sources = []
    for ci in SMALL_FALLS:
        if ci >= len(cave_geo):
            continue
        cx, cy, cz, ca, sa, cw, chh, cd = cave_geo[ci]
        out = np.array([ca, 0.0, sa]); side = np.array([-sa, 0.0, ca])
        p0 = np.array([cx + ca * (0.35 * cd + 0.35), cy - chh * 0.62, cz + sa * (0.35 * cd + 0.35)])       # on the cave's floor, at its lip
        y_end = -99.0
        drop = p0[1] - y_end
        sources.append({'source_blender_xyz': [round(float(p0[0]), 2), round(float(-p0[2]), 2), round(float(p0[1]), 2)], 'out_blender_xy': [round(ca, 3), round(-sa, 3)], 'drop_m': round(float(drop), 1)})
        for strand in range(3):
            off = (strand - 1) * 0.22 * (0.6 + 0.4 * rng.uniform()) + rng.normal(0, 0.04)
            v0 = 1.7 + 0.6 * rng.uniform(); w0 = 0.15 + 0.10 * rng.uniform(); ph = rng.uniform(0, 6.28); v_shift = rng.uniform(0, 50)
            N = 44
            for axis_i, wax in enumerate((side, out)):
                base = len(V)
                for k in range(N + 1):
                    f = k / N
                    d = drop * f ** 1.6                                 # more points near the top, where it bends
                    tt = math.sqrt(2.0 * d / 9.8)
                    c = p0 + out * (v0 * tt) + side * (off * (1 + 2.6 * f) + 0.3 * math.sin(ph + f * 5.0) * f) + np.array([0.0, -d, 0.0])
                    w = w0 * (1.0 + 4.0 * f) * (0.75 if axis_i else 1.0)
                    V.append(c - wax * w / 2); V.append(c + wax * w / 2)
                    UV.append((0.0, d * 0.5 + v_shift)); UV.append((1.0, d * 0.5 + v_shift))
                    fd = min(1.0, f * 30.0) * (1.0 - 0.9 * float(smoothstep(0.30, 1.0, f))) * (1.0 - float(smoothstep(0.85, 1.0, f))) * (1.0 if axis_i == 0 else 0.8)
                    fade.append(fd); fade.append(fd)
                for k in range(N):
                    a_ = base + 2 * k
                    Fc.append((a_, a_ + 1, a_ + 3, a_ + 2))
    if not V:
        return None, []
    Va = np.array(V, np.float32)
    ob = new_mesh_object('AW_SMALL_FALLS', to_b(Va[:, 0], Va[:, 1], Va[:, 2]), Fc, smooth=True)
    me = ob.data
    uvl = me.uv_layers.new(name='UVMap')
    loops = np.empty(len(me.loops), np.int64); me.loops.foreach_get('vertex_index', loops)
    uva = np.array(UV, np.float32)[loops]
    uvl.data.foreach_set('uv', uva.ravel())
    add_float_attr(me, 'fade', np.array(fade, np.float32))
    add_color_attr(me, 'Col', np.tile(np.array([0.85, 0.93, 1.0], np.float32), (len(V), 1)))
    mat = bpy.data.materials.new('AW_SmallFall'); mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping'); mp.name = 'FallSlide'
    mp.inputs[3].default_value = (5.0, 0.55, 1.0)
    nt.links.new(tc.outputs['UV'], mp.inputs[0])
    n1 = nt.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 1.0; n1.inputs['Detail'].default_value = 3.0; n1.inputs['Roughness'].default_value = 0.6
    nt.links.new(mp.outputs[0], n1.inputs['Vector'])
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'
    mr.inputs[1].default_value = 0.42; mr.inputs[2].default_value = 0.66; mr.inputs[3].default_value = 0.0; mr.inputs[4].default_value = 1.0
    nt.links.new(n1.outputs[0], mr.inputs[0])
    at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'fade'
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['UV'], sep.inputs[0])
    fr = nt.nodes.new('ShaderNodeMath'); fr.operation = 'FRACT'; nt.links.new(sep.outputs[0], fr.inputs[0])
    e1 = nt.nodes.new('ShaderNodeMath'); e1.operation = 'SUBTRACT'; e1.inputs[0].default_value = 1.0; nt.links.new(fr.outputs[0], e1.inputs[1])
    e2 = nt.nodes.new('ShaderNodeMath'); e2.operation = 'MULTIPLY'; nt.links.new(fr.outputs[0], e2.inputs[0]); nt.links.new(e1.outputs[0], e2.inputs[1])
    e3 = nt.nodes.new('ShaderNodeMath'); e3.operation = 'MULTIPLY'; e3.inputs[1].default_value = 4.0; e3.use_clamp = True; nt.links.new(e2.outputs[0], e3.inputs[0])
    a1 = nt.nodes.new('ShaderNodeMath'); a1.operation = 'MULTIPLY'; nt.links.new(mr.outputs[0], a1.inputs[0]); nt.links.new(e3.outputs[0], a1.inputs[1])
    a2 = nt.nodes.new('ShaderNodeMath'); a2.operation = 'MULTIPLY'; nt.links.new(a1.outputs[0], a2.inputs[0]); nt.links.new(at.outputs[2], a2.inputs[1])
    a3 = nt.nodes.new('ShaderNodeMath'); a3.operation = 'MULTIPLY'; a3.inputs[1].default_value = 0.85; a3.use_clamp = True; nt.links.new(a2.outputs[0], a3.inputs[0])
    b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (0.86, 0.93, 1.0, 1.0); b.inputs['Roughness'].default_value = 0.35
    b.inputs['Emission Color'].default_value = (0.72, 0.84, 1.0, 1.0); b.inputs['Emission Strength'].default_value = 0.3
    nt.links.new(a3.outputs[0], b.inputs['Alpha'])
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(b.outputs[0], o.inputs[0])
    try:
        mat.surface_render_method = 'DITHERED'
    except Exception as e:
        log('fall render method:', e)
    try:
        mat.use_backface_culling = False
    except Exception:
        pass
    try:
        fcu = nt.driver_add('nodes["FallSlide"].inputs[1].default_value', 1)
        fcu.driver.type = 'SCRIPTED'; fcu.driver.expression = '-frame*0.07'
    except Exception as e:
        log('fall driver:', e)
    me.materials.append(mat)
    try:
        ob.visible_shadow = False
    except Exception:
        pass
    log(f'small falls: {len(sources)}')
    return ob, sources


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
    wet = np.clip(1 - I.ch_d / 8.0, 0, 1); rim = np.clip(1 + I.D / 12.0, 0, 1); wear = np.clip(1 - (I.door_d - 0.8) / 3.2, 0, 1)
    m1 = make_image('AW_ground_masks_1', np.stack([pathv, I.LG, bedv, pav], -1))
    m2 = make_image('AW_ground_masks_2', np.stack([wet, rim, wear, np.clip(0.5 - I.main_path_sd / 4.0, 0, 1)], -1))
    tc = nb.node('ShaderNodeTexCoord'); pos = tc.outputs['Object']; uv = tc.outputs['UV']

    def tex(img):
        n = nb.node('ShaderNodeTexImage', image=img, interpolation='Linear', extension='EXTEND')
        nb.set(n.inputs[0], uv)
        s = nb.node('ShaderNodeSeparateColor'); nb.set(s.inputs[0], n.outputs[0])
        return s.outputs[0], s.outputs[1], s.outputs[2], n.outputs[1]
    t_path, t_lg, t_bed, t_pav = tex(m1)
    t_wet, t_rim, t_wear, t_main = tex(m2)
    geo = nb.node('ShaderNodeNewGeometry'); nz = nb.sep(geo.outputs['Normal'])[2]
    lip = nb.attr('lip')
    n_big = nb.noise(pos, 0.045, 3.0, 0.55); n_mid = nb.noise(pos, 0.42, 4.0, 0.6); n_fine = nb.noise(pos, 5.5, 2.0, 0.6)
    n_edge = nb.noise(pos, 1.6, 3.0, 0.6)
    gfac = nb.math('ADD', nb.math('ADD', nb.math('MULTIPLY', n_big, 0.55), nb.math('MULTIPLY', n_mid, 0.30)), nb.math('MULTIPLY', n_fine, 0.15))
    grass = nb.ramp(gfac, [(0.30, (0.135, 0.145, 0.052)), (0.45, (0.200, 0.205, 0.064)), (0.57, (0.265, 0.258, 0.074)), (0.68, (0.340, 0.310, 0.088)), (0.80, (0.440, 0.375, 0.118))])
    # meadow patches: darker clover, sun-bleached straw
    patch = nb.noise(nb.mapping(pos, (1.0, 1.0, 1.0), (37.0, 11.0, 0.0)), 0.11, 4.0, 0.62)
    grass = nb.mix(nb.math('MULTIPLY', nb.maprange(patch, 0.55, 0.68), 0.50), grass, (0.135, 0.160, 0.066))
    grass = nb.mix(nb.math('MULTIPLY', nb.maprange(patch, 0.46, 0.30), 0.75), grass, (0.420, 0.370, 0.130))
    patch2 = nb.noise(nb.mapping(pos, (1.0, 1.0, 1.0), (-13.0, 71.0, 0.0)), 0.30, 3.0, 0.6)
    grass = nb.mix(nb.math('MULTIPLY', nb.maprange(patch2, 0.60, 0.72), 0.45), grass, (0.330, 0.320, 0.095))
    # the long grass's ground: golden-olive
    lg_col = nb.mix(n_mid, (0.44, 0.34, 0.10), (0.62, 0.45, 0.14))
    col = nb.mix(nb.math('MULTIPLY', t_lg, 0.9), grass, lg_col)
    # damp, richer green beside the stream
    col = nb.mix(nb.math('MULTIPLY', nb.maprange(t_wet, 0.25, 0.85), 0.45), col, nb.mix(n_mid, (0.150, 0.185, 0.062), (0.215, 0.245, 0.074)))
    # worn, drier grass along the paths and by the doors
    pathw = nb.math('ADD', t_path, nb.math('MULTIPLY', nb.math('SUBTRACT', n_edge, 0.5), 0.16))
    fringe = nb.math('MULTIPLY', nb.maprange(pathw, 0.36, 0.5), 0.55)
    col = nb.mix(fringe, col, (0.36, 0.32, 0.11))
    col = nb.mix(nb.math('MULTIPLY', nb.maprange(nb.math('ADD', t_wear, nb.math('MULTIPLY', nb.math('SUBTRACT', n_edge, 0.5), 0.25)), 0.45, 0.95), 0.55), col, (0.40, 0.31, 0.15))
    # dirt paths with pebbles
    peb = nb.voronoi(pos, 9.0, 'F1')
    dirt = nb.mix(n_mid, (0.400, 0.265, 0.105), (0.520, 0.355, 0.140))
    dirt = nb.mix(nb.math('MULTIPLY', nb.maprange(nb.noise(pos, 0.9, 3.0, 0.6), 0.45, 0.62), 0.5), dirt, (0.580, 0.420, 0.190))
    dirt = nb.mix(nb.math('MULTIPLY', nb.maprange(peb, 0.0, 0.16, 1.0, 0.0), 0.7), dirt, (0.440, 0.360, 0.270))
    set_e = nb.voronoi(pos, 2.1, 'DISTANCE_TO_EDGE'); set_c = nb.sep(nb.voronoi(pos, 2.1, 'F1', out=1))
    set_on = nb.math('MULTIPLY', nb.maprange(set_c[0], 0.70, 0.74), nb.maprange(set_e, 0.03, 0.09))
    dirt = nb.mix(set_on, dirt, nb.mix(set_c[1], (0.330, 0.270, 0.215), (0.450, 0.350, 0.250)))
    kerb_band = nb.math('MULTIPLY', nb.maprange(t_main, 0.492, 0.512), nb.maprange(t_main, 0.560, 0.535))
    kerb_e = nb.voronoi(pos, 3.2, 'DISTANCE_TO_EDGE'); kerb_c = nb.sep(nb.voronoi(pos, 3.2, 'F1', out=1))
    kerb_on = nb.math('MULTIPLY', kerb_band, nb.maprange(kerb_e, 0.02, 0.07))
    kerb_col = nb.mix(kerb_c[0], (0.300, 0.255, 0.210), (0.460, 0.365, 0.265))
    p_fac = nb.maprange(pathw, 0.475, 0.535)
    col = nb.mix(p_fac, col, dirt)
    col = nb.mix(kerb_on, col, kerb_col)
    # the square's setts and the roost's yard
    # the square: rounded river cobbles set in earth (the passed picture), each its own warm grey or tan
    cobn = nb.node('ShaderNodeTexVoronoi', feature='F1'); nb.set(cobn.inputs['Vector'], pos); cobn.inputs['Scale'].default_value = 4.6; cobn.inputs['Randomness'].default_value = 0.72
    cobd = nb.node('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE'); nb.set(cobd.inputs['Vector'], pos); cobd.inputs['Scale'].default_value = 4.6; cobd.inputs['Randomness'].default_value = 0.72
    cob_f = cobn.outputs[0]; cob_c = nb.sep(cobn.outputs[1])
    cob_e = nb.math('MULTIPLY', nb.maprange(cob_f, 0.56, 0.70, 1.0, 0.0), nb.maprange(cobd.outputs[0], 0.025, 0.085))             # 1 on the stone, 0 in the earth between
    cob = nb.ramp(cob_c[0], [(0.0, (0.400, 0.355, 0.325)), (0.12, (0.450, 0.340, 0.270)), (0.36, (0.530, 0.380, 0.300)), (0.56, (0.600, 0.430, 0.305)), (0.76, (0.480, 0.360, 0.300)), (0.9, (0.640, 0.480, 0.350))], 'CONSTANT')
    cob = nb.mix(1.0, cob, nb.ramp(cob_c[1], [(0.0, (0.80, 0.80, 0.80)), (1.0, (1.16, 1.16, 1.16))]), 'MULTIPLY')
    cob = nb.mix(1.0, cob, nb.ramp(n_fine, [(0.3, (0.9, 0.9, 0.9)), (0.7, (1.08, 1.08, 1.08))]), 'MULTIPLY')
    earth_between = nb.mix(n_mid, (0.290, 0.200, 0.105), (0.410, 0.290, 0.155))
    cob = nb.mix(cob_e, earth_between, cob)
    earthy = nb.maprange(nb.noise(pos, 0.16, 4.0, 0.62), 0.52, 0.66)
    cob = nb.mix(nb.math('MULTIPLY', earthy, 0.8), cob, nb.mix(n_mid, (0.440, 0.310, 0.150), (0.570, 0.415, 0.205)))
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
    steep = nb.math('MULTIPLY', nb.maprange(nz, 0.30, 0.18), nb.maprange(lip, 0.25, 0.05))
    col = nb.mix(steep, col, nb.mix(n_mid, (0.085, 0.060, 0.038), (0.20, 0.15, 0.095)))
    # the turf's hanging edge: soil and roots
    soil_edge = nb.mix(nb.noise(pos, 3.0, 4.0, 0.7), (0.065, 0.040, 0.024), (0.17, 0.115, 0.07))
    col = nb.mix(nb.math('MULTIPLY', nb.maprange(lip, 0.30, 0.70), 0.50), col, nb.mix(n_fine, (0.110, 0.125, 0.045), (0.190, 0.200, 0.062)))
    col = nb.mix(nb.maprange(nb.math('ADD', lip, nb.math('MULTIPLY', nb.math('SUBTRACT', n_edge, 0.5), 0.12)), 0.93, 0.99), col, soil_edge)
    col = nb.mix(geo.outputs['Backfacing'], col, (0.050, 0.032, 0.020))
    # bumps
    hgt = nb.math('ADD', nb.math('MULTIPLY', n_fine, 0.05), nb.math('MULTIPLY', nb.noise(pos, 22.0, 2.0, 0.6), 0.025))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', nb.math('MULTIPLY', nb.maprange(peb, 0.0, 0.16, 1.0, 0.0), p_fac), 0.03))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', nb.math('MULTIPLY', set_on, p_fac), 0.035))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', kerb_on, 0.07))
    dome = nb.math('MULTIPLY', nb.math('SQRT', nb.math('MAXIMUM', nb.math('SUBTRACT', 1.0, nb.math('POWER', nb.math('DIVIDE', cob_f, 0.72), 2.0)), 0.0)), nb.math('SUBTRACT', 1.0, nb.math('MULTIPLY', earthy, 0.8)))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', nb.math('MULTIPLY', dome, v_fac), 0.16))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', nb.math('MULTIPLY', rows.outputs[1], b_fac), 0.10))
    nrm = nb.bump(hgt, 0.6, 1.0)
    rough = nb.math('SUBTRACT', 0.92, nb.math('MULTIPLY', p_fac, 0.06))
    return nb.finish(col, rough, nrm, 0.10)


def rock_material(name='AW_Rock', use_ao=True, bedding=True):
    """Layered stone: honey beds and cooler grey beds of very different thickness, partings that waver and stop, pale
    lichen, olive moss on the ledges, dark wet streaks under the rim and under the fall. With bedding=False: one worn
    mossy lump (loose boulders). Works in EEVEE and Cycles (no Cycles-only nodes)."""
    nb = NB(name)
    tc = nb.node('ShaderNodeTexCoord'); pos = tc.outputs['Object']
    geo = nb.node('ShaderNodeNewGeometry'); nrm_w = geo.outputs['Normal']; nz = nb.sep(nrm_w)[2]
    p = nb.sep(pos)
    grain = nb.noise(pos, 3.2, 5.0, 0.65)
    if bedding:
        # beds of tone: by height, tilted, warped at two sizes so beds swell, pinch and waver
        warp = nb.noise(pos, 0.021, 2.0, 0.5)
        warp2 = nb.noise(pos, 0.19, 3.0, 0.6)
        zb = nb.math('ADD', nb.math('ADD', p[2], nb.math('MULTIPLY', p[0], 0.07)), nb.math('ADD', nb.math('MULTIPLY', p[1], 0.045), nb.math('ADD', nb.math('MULTIPLY', warp, 5.0), nb.math('MULTIPLY', warp2, 0.55))))
        comb = nb.node('ShaderNodeCombineXYZ'); nb.set(comb.inputs[0], nb.math('MULTIPLY', p[0], 0.012)); nb.set(comb.inputs[1], nb.math('MULTIPLY', p[1], 0.012)); nb.set(comb.inputs[2], nb.math('MULTIPLY', zb, 0.26))
        tone = nb.noise(comb.outputs[0], 1.0, 3.0, 0.55)
        base = nb.ramp(tone, [(0.20, (0.190, 0.125, 0.080)), (0.33, (0.450, 0.305, 0.140)), (0.43, (0.330, 0.290, 0.240)), (0.52, (0.530, 0.390, 0.195)),
                              (0.60, (0.330, 0.220, 0.125)), (0.69, (0.400, 0.360, 0.300)), (0.80, (0.570, 0.465, 0.300))])
        slabv = nb.mapping(pos, (0.55, 0.55, 3.2))
        cellA = nb.sep(nb.voronoi(slabv, 0.55, 'F1', out=1))[0]
        base = nb.mix(1.0, base, nb.ramp(cellA, [(0.0, (0.84, 0.84, 0.86)), (1.0, (1.14, 1.11, 1.05))]), 'MULTIPLY')
        # partings: where a slow, uneven noise along the beds crosses its middle (so spacing runs from a hand to a metre), faded in and out
        bedn = nb.noise(nb.mapping(comb.outputs[0], (1.0, 1.0, 5.0)), 1.0, 4.0, 0.62)
        parting = nb.math('MULTIPLY', nb.maprange(nb.math('ABSOLUTE', nb.math('SUBTRACT', bedn, 0.5)), 0.0, 0.012, 1.0, 0.0), nb.maprange(nb.noise(pos, 0.27, 3.0, 0.6), 0.47, 0.62))
        lam = nb.noise(nb.mapping(comb.outputs[0], (2.0, 2.0, 46.0)), 1.0, 2.0, 0.55)
        cuts = parting
        base = nb.mix(nb.math('MULTIPLY', cuts, 0.30), base, (0.090, 0.065, 0.050))
    else:
        tone = nb.noise(pos, 0.35, 3.0, 0.55)
        base = nb.ramp(tone, [(0.3, (0.300, 0.240, 0.165)), (0.5, (0.400, 0.330, 0.230)), (0.7, (0.340, 0.310, 0.265))])
        cellA = grain; lam = grain; cuts = None
    base = nb.mix(1.0, base, nb.ramp(grain, [(0.25, (0.86, 0.86, 0.86)), (0.75, (1.10, 1.10, 1.10))]), 'MULTIPLY')
    # pale lichen on the faces that look up and out
    lich_n = nb.noise(pos, 0.55, 5.0, 0.72)
    lich = nb.math('MULTIPLY', nb.maprange(lich_n, 0.56, 0.70), nb.maprange(nz, -0.25, 0.45))
    base = nb.mix(nb.math('MULTIPLY', lich, 0.55), base, nb.mix(grain, (0.50, 0.50, 0.36), (0.66, 0.64, 0.48)))
    n_moss = nb.noise(pos, 0.5, 4.0, 0.65)
    if bedding:
        # dark wet streaks: under the rim, and all down the face under the fall
        streakv = nb.mapping(pos, (0.55, 0.55, 0.045))
        streak = nb.maprange(nb.noise(streakv, 1.0, 3.0, 0.6), 0.50, 0.68)
        under_rim = nb.maprange(p[2], -16.0, -1.0)
        fx = nb.math('SUBTRACT', p[0], -30.9); fy = nb.math('SUBTRACT', p[1], 72.4)
        fall_d = nb.math('SQRT', nb.math('ADD', nb.math('MULTIPLY', fx, fx), nb.math('MULTIPLY', fy, fy)))
        under_fall = nb.math('MULTIPLY', nb.maprange(fall_d, 13.0, 3.0), nb.maprange(p[2], -85.0, -3.0, 0.25, 1.0))
        wet = nb.math('MULTIPLY', nb.math('MAXIMUM', nb.math('MULTIPLY', streak, under_rim), nb.math('MULTIPLY', nb.math('ADD', nb.math('MULTIPLY', streak, 0.5), 0.5), under_fall)), nb.maprange(nz, 0.75, 0.2))
        base = nb.mix(nb.math('MULTIPLY', wet, 0.62), base, (0.050, 0.040, 0.036))
        ledge = nb.math('MULTIPLY', nb.maprange(nz, 0.40, 0.80), nb.maprange(n_moss, 0.26, 0.58))
    else:
        wet = None
        ledge = nb.math('MULTIPLY', nb.maprange(nz, 0.05, 0.70), nb.maprange(n_moss, 0.22, 0.52))       # mossy over the top and shoulders
    moss = nb.mix(nb.noise(pos, 2.2, 3.0, 0.6), (0.150, 0.190, 0.050), (0.270, 0.310, 0.080))
    base = nb.mix(ledge, base, moss)
    if bedding:
        sdx = nb.math('SUBTRACT', p[0], -80.0); sdy = nb.math('SUBTRACT', p[1], 54.6)
        spr_d = nb.math('SQRT', nb.math('ADD', nb.math('MULTIPLY', sdx, sdx), nb.math('MULTIPLY', sdy, sdy)))
        by_spring = nb.math('MULTIPLY', nb.math('MULTIPLY', nb.maprange(spr_d, 11.0, 5.0), nb.maprange(p[2], 9.0, 11.5)), nb.maprange(n_moss, 0.15, 0.50, 0.45, 0.92))
        base = nb.mix(by_spring, base, moss)
    if use_ao:
        ao = nb.attr('ao')
        base = nb.mix(1.0, base, nb.mix(ao, (0.17, 0.145, 0.165), (1.0, 1.0, 1.0)), 'MULTIPLY')
    if bedding:
        deep = nb.math('MULTIPLY', nb.maprange(p[2], -35.0, -105.0), 0.26)
        base = nb.mix(deep, base, (0.17, 0.15, 0.17))
    # relief
    hgt = nb.math('MULTIPLY', cellA, 0.10)
    if cuts is not None:
        hgt = nb.math('SUBTRACT', hgt, nb.math('MULTIPLY', cuts, 0.16))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', nb.noise(pos, 0.8, 6.0, 0.62), 0.42))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', nb.noise(pos, 7.0, 4.0, 0.7), 0.05))
    hgt = nb.math('ADD', hgt, nb.math('MULTIPLY', grain, 0.07))
    nrm = nb.bump(hgt, 1.0, 0.55)
    rough = nb.math('ADD', 0.82, nb.math('MULTIPLY', ledge, 0.10))
    if wet is not None:
        rough = nb.math('SUBTRACT', rough, nb.math('MULTIPLY', wet, 0.38))
    return nb.finish(base, rough, nrm, 0.3)


def channel_material():
    nb = NB('AW_ChannelStone')
    tc = nb.node('ShaderNodeTexCoord'); pos = tc.outputs['Object']
    tint = nb.attr('tint')
    base = nb.ramp(tint, [(0.0, (0.330, 0.265, 0.195)), (0.45, (0.450, 0.355, 0.245)), (0.75, (0.400, 0.335, 0.265)), (1.0, (0.520, 0.425, 0.305))])
    grain = nb.noise(pos, 6.0, 5.0, 0.65)
    base = nb.mix(1.0, base, nb.ramp(grain, [(0.25, (0.84, 0.84, 0.84)), (0.75, (1.12, 1.12, 1.12))]), 'MULTIPLY')
    lich = nb.math('MULTIPLY', nb.maprange(nb.noise(pos, 2.4, 5.0, 0.7), 0.58, 0.72), 0.45)
    base = nb.mix(lich, base, (0.47, 0.47, 0.33))
    mossn = nb.maprange(nb.noise(pos, 1.3, 4.0, 0.7), 0.50, 0.68)
    base = nb.mix(nb.math('MULTIPLY', mossn, 0.28), base, (0.150, 0.200, 0.055))
    hgt = nb.math('ADD', nb.math('MULTIPLY', nb.noise(pos, 4.0, 5.0, 0.7), 0.3), nb.math('MULTIPLY', grain, 0.08))
    nrm = nb.bump(hgt, 0.7, 0.12)
    return nb.finish(base, 0.72, nrm, 0.35)


# ====================================================================================================== run
ground = build_ground()
ground.data.materials.append(ground_material())
caves = []
if not NO_ROCK:
    rock, caves = build_rock()
    rock.data.materials.append(rock_material())
fall_sources = []
if not NO_ROCK and not GAME:
    _falls, fall_sources = build_small_falls(I.cave_geo)
GUIDE['small_falls'] = fall_sources
chan = build_channel()
chan.data.materials.append(channel_material())
boulders = build_boulders()
build_bed_edging()
build_hill_steps()
GUIDE['caves'] = caves
GUIDE['channel']['stones'] = "AW_CHANNEL: kerb stones and bed slabs to the water job's line (bed 0.30 under the water, kerb tops 0.50 above it)"
GUIDE['channel']['water_line_blender_xyz'] = I.channel_water
GUIDE['outcrops'] = [{'centre_blender_xy': [round(o['c'][0], 2), round(-o['c'][1], 2)], 'radius': round(o['r'], 2), 'height': round(o['h'], 2)} for o in I.outcrops]
GUIDE['objects'] = {'AW_GROUND': 'the ground: sit things on it; vertex groups grass, long_grass, beds, paths, rim, flowers, rock; UVMap = planar; attribute lip', 'AW_ROCK': 'the cliffs, crags, outcrops and the underside down to the point', 'AW_CHANNEL': "the stream's stone kerbs and bed", 'AW_Boulder.*': 'loose stones and boulder groups on the ground (list in boulders)', 'AW_RIM_GRASS': 'thin grass blades along the rim (no shadow)', 'AW_HILL_STEPS': 'stone steps on the hill path', 'AW_BED_EDGING': 'boards round the garden beds', 'AW_SMALL_FALLS': 'four thin falls from cave mouths into the cloud; their streaks slide by a frame driver on the material AW_SmallFall (node FallSlide); dithered, no shadow'}
GUIDE['boulders'] = boulders
json.dump(GUIDE, open(os.path.join(OUT, 'island-guide.json'), 'w'), indent=1)


def write_layout_changes():
    """The new outline and everything that moved, in the layout's own frame (x east, y up, z south), for the game."""
    S = I.layout['sizes']
    ch = I.channel
    out = {
        'format': 'aetherwild.island.layout-changes/1',
        'made_by': 'tools/showcase/island/build_island.py (lane showcase-island), ' + TAG,
        'frame': "the layout's frame: metres, glTF axes (+Y up), x east, z south, origin anchor.roost",
        'why': 'The user on the island, 2026-12-06/07: "The island is too small in places with houses and other objects falling over the edge or right on it"; "Where the water comes up near the mill looks like some type of tall tower instead of being part of the island itself"; "the shapes are so rudimentary and jagged"; the long grass should be "a tall grass area that blends and extends into the island like it over grown on that part of the island".',
        'nothing_moved': 'No building, tree, path, wall or gate moved. One named spot moved (windmill_hill.moved_spots). The rim grew round everything. Ground under every other named world spot is within 1 cm of the layout.',
        'island': {
            'outline': [[round(float(x), 2), round(float(z), 2)] for x, z in I.outline[::4]],
            'outline_note': 'the new rim, one loop (about every 0.9 m); the cove at the dock and the bites below cut into it',
            'bounds': {'x': [round(float(I.outline[:, 0].min()), 1), round(float(I.outline[:, 0].max()), 1)], 'z': [round(float(I.outline[:, 1].min()), 1), round(float(I.outline[:, 1].max()), 1)]},
            'was_bounds': {'x': [-119.1, 27.6], 'z': [-78.4, 65.4]},
            'bites': [{'c': [round(b[0], 2), round(b[1], 2)], 'r': round(b[2], 2)} for b in I.bites],
            'underside': {'tip_y': -110, 'prongs_to_y': -118, 'note': 'buttresses, shelves under the rim, caves and hanging masses: see island-guide.json'},
            'clear_ground_to_rim_m': {k: {'was': round(o, 1), 'now': round(n, 1)} for k, (o, n) in I.clear.items()},
        },
        'ground': {
            'heightfield': 'heightfield_25cm.npy / heightfield.npy beside the .blend (Blender frame: rows run south to north; see island-guide.json)',
            'rules': 'the layout\'s own ground (town 0, the hill, the east bank, the way in) kept under every building, path, wall, the square and every named spot; between them a gentle roll (a few cm in town, up to about 0.5 m in the outer meadows, down to about -1 m at the rim)',
        },
        'dock': {
            'spur': {'x0': 21.0, 'x1': 25.0, 'z0': 9.4, 'z1': 16.6, 'y': 0.0, 'was': S['spur'], 'note': 'a rock stack with its own turf; clefts about 2 m wide round it instead of the wide rectangular notch'},
            'cove': {'west_wall_x': 19.0, 'north_wall_z_at_x19': 7.5, 'south_wall_z_at_x19': 18.5, 'splay_per_m': 0.27, 'floor_y_about': -3.4, 'note': 'the walls open outward a little; the boardwalk, landing, crates and pier keep their places'},
            'way_in_rise': 'the layout\'s rise and its two arms as one horseshoe of turf (crest 1.8 m, rounded): grass banks of about 65 degrees round the landing (too steep to walk up, so the crates stay the way up), the crates on a grass slope that climbs 0.6 m every 1.2 m, the 27 degree slide bank to the west unchanged, gentle grass falls outside (walkable from the island side)',
        },
        'windmill_hill': {
            'terrace': 'unchanged (y 12, radius 9.5), with the path, the wheel pit and every spot',
            'spring': {'c': S['mill']['spring']['c'], 'brass_rim_y': I.spring['rim_y'], 'ground_y': I.spring['ground_y'], 'mound': 'the greybox cone is gone: the basin sits on the rounded top of one soft grassy mound of the hill (turf all over; gentle to the north and east, steep toward the mill, the wheel and the stream)',
                       'ridge_crest': [{'x': c[0], 'z': c[1], 'top_y': c[2]} for c in I.crest], 'sheer_face': 'only the notch behind the wheel, under the flume (the box x -82.0..-79.7, z -51.35..-43.0 stays at terrace level): about 2.3 m wide, mossy rock'},
            'moved_spots': {k: {'was': v['was'], 'now': I.layout['spots'][k]['pos'], 'why': v['why']} for k, v in I.moved_spots.items()},
        },
        'water': {
            'channel': {'points': [[round(a, 2), round(b, 2)] for a, b in ch], 'note': 'the layout\'s line, carried on to the new rim on a rock spout; trench 0.62 m deep (deeper at the lip); stones: kerb 0.4 m, water 1.5 m'},
            'fall': {'rim': [round(float(I.fall_rim[0]), 3), round(float(I.channel_water[-1][2]), 3), round(float(I.fall_rim[1]), 3)], 'dir': [round(float(I.fall_dir[0]), 4), round(float(I.fall_dir[1]), 4)], 'was': S['fall']},
        },
        'long_grass': {'core': S['roost']['longGrass'], 'grown': 'longgrass_25cm.npy (0..1): the core plus a patchy spread toward the north-east rim, soft edges everywhere', 'gearling_spots_inside': True},
        'added_for_a_lived_in_island': {
            'door_trails': [{'name': p['name'], 'w': round(p['w'], 2), 'pts': [[round(a, 2), round(b, 2)] for a, b in p['pts']]} for p in I.trails],
            'garden_beds': I.beds,
            'boulders': 'island-guide.json (boulders)', 'worn_earth_at_doors': 'radius about 1.3 m',
        },
    }
    json.dump(out, open(os.path.join(OUT, 'layout-changes.json'), 'w'), indent=1)


write_layout_changes()
for ob in col.all_objects:
    if ob.type == 'MESH' and ob.data.color_attributes.get('Col'):
        ob.data.color_attributes.active_color = ob.data.color_attributes['Col']

NAME = f'island-game-{TAG}' if GAME else f'island-{TAG}'
blend_path = os.path.join(OUT, NAME + '.blend')
try:
    bpy.ops.file.pack_all()
except Exception as e:
    log('pack_all:', e)
bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
log('saved', blend_path)
tri = 0
for ob in col.all_objects:
    me = ob.data
    tri += sum(len(p.vertices) - 2 for p in me.polygons)
log('triangles in AW_ISLAND:', tri)
try:
    for ob in scene.objects:
        ob.select_set(ob.name in [o.name for o in col.all_objects])
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, NAME + '.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_image_format='NONE')
    log('glb written')
except Exception as e:
    log('GLB export failed:', repr(e))
json.dump({'tag': TAG, 'triangles': tri, 'blend': blend_path, 'seconds': round(time.time() - T0, 1), 'game': bool(GAME)}, open(os.path.join(OUT, 'work', f'build-{NAME}.json' if GAME else f'build-{TAG}.json'), 'w'))
log('done')
