# hh_fields.py: Highwind Haven's ground as plain numpy fields, made from the greybox layout
# (art/3d/greybox/layout.json): the grown rim, the height of the ground, and the masks the materials and the
# scatter use. Layout frame throughout: x east, z south, y up, metres. No Blender needed.
import json
import math
import struct
import zlib
import numpy as np
from hh_noise import vnoise2, fbm2, hash01, smoothstep, smin, smax

LAYOUT_PATH = '/Users/tony.guillaro/Code/nerdy-games/aetherwild/art/3d/greybox/layout.json'
X0, X1, Z0, Z1 = -142.0, 46.0, -102.0, 84.0
HC = 0.5      # coarse grid step
HF = 0.25     # fine grid step
CENTRE = (-46.0, -5.0)


def f32(a):
    return np.asarray(a, np.float32)


def catmull_closed(ctrl, step=1.0):
    n = len(ctrl); out = []
    for i in range(n):
        p0 = ctrl[(i - 1) % n]; p1 = ctrl[i]; p2 = ctrl[(i + 1) % n]; p3 = ctrl[(i + 2) % n]
        L = math.hypot(p2[0] - p1[0], p2[1] - p1[1]); k = max(1, math.ceil(L / step))
        for s in range(k):
            t = s / k; t2 = t * t; t3 = t2 * t
            f = lambda a, b, c, d: 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
            out.append([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])])
    return np.array(out, np.float64)


def poly_sdf(px, pz, poly, chunk=4000):
    """Signed distance (negative inside) from points to a closed polygon."""
    px = np.asarray(px, np.float32).ravel(); pz = np.asarray(pz, np.float32).ravel()
    a = poly.astype(np.float32); b = np.roll(a, -1, axis=0)
    ex = (b[:, 0] - a[:, 0])[None, :]; ez = (b[:, 1] - a[:, 1])[None, :]
    el = ex * ex + ez * ez + 1e-12
    out = np.empty(px.shape[0], np.float32)
    for s in range(0, px.shape[0], chunk):
        X = px[s:s + chunk, None]; Z = pz[s:s + chunk, None]
        wx = X - a[None, :, 0]; wz = Z - a[None, :, 1]
        t = np.clip((wx * ex + wz * ez) / el, 0.0, 1.0)
        dx = wx - ex * t; dz = wz - ez * t
        d = np.sqrt((dx * dx + dz * dz).min(axis=1))
        az = a[None, :, 1]; bz = b[None, :, 1]
        cond = ((az > Z) != (bz > Z)) & (X < ex * (Z - az) / (bz - az + 1e-12) + a[None, :, 0])
        inside = (cond.sum(axis=1) % 2) == 1
        out[s:s + chunk] = np.where(inside, -d, d)
    return out


def box_sd(x, z, x0, x1, z0, z1, r=0.0):
    cx = (x0 + x1) / 2; cz = (z0 + z1) / 2; hx = (x1 - x0) / 2 - r; hz = (z1 - z0) / 2 - r
    qx = np.abs(x - cx) - hx; qz = np.abs(z - cz) - hz
    return np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - r


def obox_sd(x, z, cx, cz, hx, hz, ang, r=0.0):
    c = math.cos(ang); s = math.sin(ang)
    lx = (x - cx) * c + (z - cz) * s; lz = -(x - cx) * s + (z - cz) * c
    qx = np.abs(lx) - (hx - r); qz = np.abs(lz) - (hz - r)
    return np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - r


def polyline_dist(x, z, pts, want_t=False):
    """Unsigned distance to an open polyline; with want_t also the arc-length parameter of the closest point."""
    best = np.full(np.shape(x), 1e9, np.float32); bt = np.zeros(np.shape(x), np.float32); acc = 0.0
    for i in range(len(pts) - 1):
        ax, az = pts[i][0], pts[i][1]; bx, bz = pts[i + 1][0], pts[i + 1][1]
        ex = bx - ax; ez = bz - az; L2 = ex * ex + ez * ez + 1e-12; L = math.sqrt(L2)
        t = np.clip(((x - ax) * ex + (z - az) * ez) / L2, 0, 1)
        d = np.hypot(x - (ax + ex * t), z - (az + ez * t))
        m = d < best
        best = np.where(m, d, best)
        if want_t:
            bt = np.where(m, acc + t * L, bt)
        acc += L
    return (best, bt) if want_t else best


def soft_ramp(s, k0, k1):
    return np.where(s <= -k0, 0.0, np.where(s < k0, (s + k0) ** 2 / (4 * k0), np.where(s <= 1 - k1, s, np.where(s < 1 + k1, 1 - (1 + k1 - s) ** 2 / (4 * k1), 1.0))))


def smooth01(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def bilinear(field, x, z, h, x0=X0, z0=Z0):
    fx = (np.asarray(x, np.float32) - x0) / h; fz = (np.asarray(z, np.float32) - z0) / h
    nz, nx = field.shape
    fx = np.clip(fx, 0, nx - 1.001); fz = np.clip(fz, 0, nz - 1.001)
    ix = fx.astype(np.int32); iz = fz.astype(np.int32)
    tx = fx - ix; tz = fz - iz
    a = field[iz, ix]; b = field[iz, ix + 1]; c = field[iz + 1, ix]; d = field[iz + 1, ix + 1]
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz


def resample_polyline(pts, step):
    out = [list(pts[0])]
    for i in range(len(pts) - 1):
        a = pts[i]; b = pts[i + 1]; L = math.hypot(b[0] - a[0], b[1] - a[1]); k = max(1, int(math.ceil(L / step)))
        for s in range(1, k + 1):
            t = s / k; out.append([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    return out


def smooth_polyline(pts, step=1.0):
    """Open Catmull-Rom through the points."""
    P = [pts[0]] + list(pts) + [pts[-1]]; out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        L = math.hypot(p2[0] - p1[0], p2[1] - p1[1]); k = max(1, math.ceil(L / step))
        for s in range(k):
            t = s / k; t2 = t * t; t3 = t2 * t
            f = lambda a, b, c, d: 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
            out.append([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])])
    out.append(list(pts[-1]))
    return out


def write_png(path, rgb):
    """rgb: uint8 array (h, w, 3), row 0 at the top."""
    h, w, _ = rgb.shape
    raw = b''.join(b'\x00' + rgb[r].tobytes() for r in range(h))
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b''))


class Island:
    pass


def build(layout_path=LAYOUT_PATH, log=print):
    L = json.load(open(layout_path)); S = L['sizes']; P = L['places']; SP = L['spots']
    I_moved = {}
    _sv = SP['mill.spring-view']['pos']; _sc = S['mill']['spring']['c']
    _dx = _sv[0] - _sc[0]; _dz = _sv[2] - _sc[1]; _dl = math.hypot(_dx, _dz)
    I_moved['mill.spring-view'] = {'was': list(_sv), 'why': "1.5 m further from the spring, so the spring's rise can be a soft mound here"}
    SP['mill.spring-view']['pos'] = [round(_sv[0] + _dx / _dl * 1.5, 3), _sv[1], round(_sv[2] + _dz / _dl * 1.5, 3)]
    I = Island(); I.layout = L
    I.moved_spots = I_moved
    gxc = np.arange(X0, X1 + 1e-6, HC, dtype=np.float32); gzc = np.arange(Z0, Z1 + 1e-6, HC, dtype=np.float32)
    GXc, GZc = np.meshgrid(gxc, gzc)
    gxf = np.arange(X0, X1 + 1e-6, HF, dtype=np.float32); gzf = np.arange(Z0, Z1 + 1e-6, HF, dtype=np.float32)
    GX, GZ = np.meshgrid(gxf, gzf)
    I.gxf, I.gzf, I.GX, I.GZ = gxf, gzf, GX, GZ

    # ------------------------------------------------------------------ the town map's rim, without the dock's notch
    ctrl = [[25, -38], [27, -12], [24.6, -1.5], [24.4, 6], [23.6, 20], [23.2, 27], [22, 38], [8, 57], [-20, 65], [-55, 63],
            [-88, 51], [-110, 27], [-119, -4], [-113, -37], [-97, -63], [-70, -78], [-40, -73], [-18, -58], [2, -45]]
    P0 = catmull_closed(ctrl, 1.5)
    S0 = poly_sdf(GXc, GZc, P0).reshape(GXc.shape)
    I.old_outline = P0

    # ------------------------------------------------------------------ grow it: everything keeps clear ground to the rim
    G = S0.copy()
    keep = []   # (name, sd field, margin)
    houses = S['houses']; kinds = S['house_kinds']
    bnames = [k for k in P if k.startswith('house.')] + ['clock-tower', 'map-room', 'bakery', 'square']
    I.buildings = {k: (P[k]['lo'][0], P[k]['hi'][0], P[k]['lo'][2], P[k]['hi'][2]) for k in bnames}
    for k, (x0, x1, z0, z1) in I.buildings.items():
        keep.append((k, box_sd(GXc, GZc, x0, x1, z0, z1), 9.5))
    rp = S['roost']['plaza']; keep.append(('roost', box_sd(GXc, GZc, rp['x0'], rp['x1'], rp['z0'], rp['z1']), 8.0))
    lg = S['roost']['longGrass']; keep.append(('long-grass', box_sd(GXc, GZc, lg['x0'], lg['x1'], lg['z0'], lg['z1']), 9.0))
    hc = S['hill']['c']
    keep.append(('hill', np.hypot(GXc - hc[0], GZc - hc[1]) - 25.5, 0.0))
    wl = S['walls']
    keep.append(('wall.west', polyline_dist(GXc, GZc, [[wl['west']['x'], wl['west']['z0']], [wl['west']['x'], wl['west']['z1']]]), 5.0))
    keep.append(('wall.south', polyline_dist(GXc, GZc, [[wl['south']['x0'], wl['south']['z']], [wl['south']['x1'], wl['south']['z']]]), 5.0))
    oc = S['orchard']; keep.append(('orchard', box_sd(GXc, GZc, oc['x0'], oc['x1'], oc['z0'], oc['z1']), 7.5))
    for i, t in enumerate(S['trees']):
        old = len(t) > 3
        keep.append((f'tree.{i + 1:02d}', np.hypot(GXc - t[0], GZc - t[1]) - t[2], 2.6 if old else 5.0))
    for p in S['paths']:
        pts = p['pts']
        if p['name'] == 'path.square-bridge':
            pts = pts[:-1]
        keep.append((p['name'], polyline_dist(GXc, GZc, pts) - p['w'] / 2, 5.5))
    ch = S['channel']['points']
    keep.append(('channel', polyline_dist(GXc, GZc, ch[:-3]) - 1.2, 6.0))
    keep.append(('bridge-footing', box_sd(GXc, GZc, -118.8, -114.8, 0.0, 3.2), 1.3))
    feat = np.full(GXc.shape, 1e9, np.float32)
    for name, sd, m in keep:
        G = smin(G, sd - m, 5.0)
        if name not in ('hill', 'bridge-footing', 'channel'):
            feat = np.minimum(feat, sd)
    # the fall's spout: the rim reaches out under the channel's last metres
    spout = polyline_dist(GXc, GZc, [ch[-2], [ch[-1][0] + 0.25, ch[-1][1] - 0.35]]) - 1.75
    # soft lobes, outward only, so the rim wanders like the passed board's
    lob = 3.2 * smoothstep(-0.25, 0.65, vnoise2(GXc / 37.0 + 3.1, GZc / 37.0 + 8.7, 11)) + 1.3 * smoothstep(-0.1, 0.7, vnoise2(GXc / 12.0 + 1.7, GZc / 12.0 + 4.2, 12))
    G = G - lob
    G = smin(G, spout, 1.0)
    # the dock's side keeps the town map's line (the pier, the ferry's berth and the way in were built to it)
    wd = smoothstep(7, 17, GXc) * smoothstep(-40, -10, GZc) * (1 - smoothstep(24, 38, GZc))
    G = G * (1 - wd) + S0 * wd
    # ------------------------------------------------------------------ the new rim as one smooth loop (rays from the middle)
    NA = 2400
    th = np.linspace(0, 2 * np.pi, NA, endpoint=False)
    dx = np.cos(th); dz = np.sin(th)
    lo = np.full(NA, 12.0); hi = np.full(NA, 125.0)
    for _ in range(26):
        mid = (lo + hi) / 2
        v = bilinear(G, CENTRE[0] + dx * mid, CENTRE[1] + dz * mid, HC)
        ins = v < 0
        lo = np.where(ins, mid, lo); hi = np.where(ins, hi, mid)
    r = (lo + hi) / 2
    ker = np.exp(-0.5 * (np.arange(-15, 16) / 5.0) ** 2); ker /= ker.sum()
    rs = np.convolve(np.concatenate([r[-15:], r, r[:15]]), ker, mode='valid')
    PM = np.stack([CENTRE[0] + dx * rs, CENTRE[1] + dz * rs], 1)
    I.rim_r = rs; I.rim_theta = th; I.outline = PM
    Dc = poly_sdf(GXc, GZc, PM[::2]).reshape(GXc.shape)
    I.Dc = Dc
    D = bilinear(Dc, GX, GZ, HC)             # fine grid: distance to the main rim (negative inside)
    I.D = D
    log(f'rim: old across x {P0[:,0].min():.1f}..{P0[:,0].max():.1f}, z {P0[:,1].min():.1f}..{P0[:,1].max():.1f}; new x {PM[:,0].min():.1f}..{PM[:,0].max():.1f}, z {PM[:,1].min():.1f}..{PM[:,1].max():.1f}')

    # ------------------------------------------------------------------ the dock's cove and spur
    def cove_sd(x, z):
        a = 19.0 - x
        b = (7.5 - 0.27 * (x - 19.0)) - z
        c = z - (18.5 + 0.27 * (x - 19.0))
        return smax(smax(a, b * 0.96, 0.8), c * 0.96, 0.8) + 0.30 * vnoise2(x / 2.3 + 5.0, z / 2.3 + 1.0, 22)

    def spur_sd(x, z):
        return box_sd(x, z, 21.0, 25.0, 9.4, 16.6, 1.0) + 0.28 * vnoise2(x / 1.9, z / 1.9, 21)
    I.cove_sd = cove_sd; I.spur_sd = spur_sd

    rngb = np.random.default_rng(29)
    bites = []
    for ia in rngb.permutation(NA)[:900]:
        px, pz = PM[ia]
        if float(bilinear(wd, np.array([px]), np.array([pz]), HC)[0]) > 0.02:
            continue
        cfeat = float(bilinear(feat, np.array([px]), np.array([pz]), HC)[0])
        if cfeat < 11.5 or math.hypot(px - ch[-1][0], pz - ch[-1][1]) < 10.0 or math.hypot(px + 117.0, pz - 1.6) < 9.0:
            continue
        if math.hypot(px - hc[0], pz - hc[1]) < 31.0:
            continue                      # the hill's back keeps its ground
        if any(math.hypot(px - b[0], pz - b[1]) < 15.0 for b in bites):
            continue
        r_ = float(rngb.uniform(2.0, min(4.6, cfeat - 7.5)))
        ox_ = (px - CENTRE[0]); oz_ = (pz - CENTRE[1]); ol = math.hypot(ox_, oz_)
        bites.append((px + ox_ / ol * 0.35 * r_, pz + oz_ / ol * 0.35 * r_, r_))
        if len(bites) >= 13:
            break
    I.bites = bites
    log(f'bites in the rim: {len(bites)}')

    def bite_sd(x, z):
        out = np.full(np.shape(x), 1e9, np.float32)
        for (bx_, bz_, r_) in bites:
            out = np.minimum(out, np.hypot(x - bx_, z - bz_) - r_)
        return out + 0.55 * vnoise2(x / 1.8, z / 1.8, 23) + 0.25 * vnoise2(x / 0.7, z / 0.7, 24)
    I.bite_sd = bite_sd

    def land_sd(x, z, Dm=None):
        Dm = bilinear(Dc, x, z, HC) if Dm is None else Dm
        if hasattr(I, 'fall_rim'):
            pfm = (x - I.fall_rim[0]) * I.fall_dir[0] + (z - I.fall_rim[1]) * I.fall_dir[1]
            mouth = polyline_dist(x, z, [[I.fall_rim[0] - I.fall_dir[0] * 1.3, I.fall_rim[1] - I.fall_dir[1] * 1.3], [I.fall_rim[0] + I.fall_dir[0] * 3.0, I.fall_rim[1] + I.fall_dir[1] * 3.0]]) - (0.74 + 1.5 * smoothstep(-0.45, 0.2, pfm))
        else:
            mouth = 1e9
        return np.minimum(np.maximum(np.maximum(np.maximum(Dm, -cove_sd(x, z)), -bite_sd(x, z)), -mouth), spur_sd(x, z))
    I.land_sd = land_sd
    LAND = land_sd(GX, GZ, D)
    I.LAND = LAND

    # ------------------------------------------------------------------ the layout's things, as distance fields (fine grid)
    bsd = np.full(GX.shape, 1e9, np.float32)                      # buildings
    for k, (x0, x1, z0, z1) in I.buildings.items():
        if k == 'square':
            continue
        bsd = np.minimum(bsd, box_sd(GX, GZ, x0, x1, z0, z1))
    sq = S['square']; sq_sd = box_sd(GX, GZ, sq['x0'], sq['x1'], sq['z0'], sq['z1'], 2.5)
    plaza_sd = box_sd(GX, GZ, rp['x0'], rp['x1'], rp['z0'], rp['z1'], 1.2)
    wall_d = np.minimum(polyline_dist(GX, GZ, [[wl['west']['x'], wl['west']['z0']], [wl['west']['x'], wl['west']['z1']]]),
                        polyline_dist(GX, GZ, [[wl['south']['x0'], wl['south']['z']], [wl['south']['x1'], wl['south']['z']]]))
    # main paths (smoothed) and the little trodden trails from every door
    main_paths = []
    path_sd = np.full(GX.shape, 1e9, np.float32)
    net_pts = []
    for p in S['paths']:
        pts = smooth_polyline(p['pts'], 1.0)
        main_paths.append({'name': p['name'], 'w': p['w'], 'pts': pts})
        path_sd = np.minimum(path_sd, polyline_dist(GX, GZ, pts) - p['w'] / 2)
        net_pts += resample_polyline(pts, 0.5)
    # the square's edge joins the net too
    for t in np.linspace(0.14, 0.86, 50):
        net_pts += [[sq['x0'] + (sq['x1'] - sq['x0']) * t, sq['z0']], [sq['x0'] + (sq['x1'] - sq['x0']) * t, sq['z1']],
                    [sq['x0'], sq['z0'] + (sq['z1'] - sq['z0']) * t], [sq['x1'], sq['z0'] + (sq['z1'] - sq['z0']) * t]]
    net = np.array(net_pts, np.float32)
    trails = []
    trail_sd = np.full(GX.shape, 1e9, np.float32)
    rng = np.random.default_rng(5)

    def blocked(px, pz, own):
        for k, (x0, x1, z0, z1) in I.buildings.items():
            if k == own or k == 'square':
                continue
            if np.any(box_sd(px, pz, x0, x1, z0, z1) < 0.8):
                return True
        return False
    # a worn trail up the gentle north side of the spring's mound to the basin (the art director's fix 98)
    _sv2 = SP['mill.spring-view']['pos']
    mound_trail = smooth_polyline([[_sv2[0], _sv2[2]], [-85.6, -59.6], [-83.3, -61.7], [-80.6, -61.0], [-79.4, -58.6], [-79.3, -57.1]], 0.5)
    trails.append({'name': 'trail.spring-mound', 'w': 0.8, 'pts': [[float(a_), float(b_)] for a_, b_ in mound_trail]})
    trail_sd = np.minimum(trail_sd, polyline_dist(GX, GZ, mound_trail) - 0.4)
    doors = []
    for k in sorted(SP):
        if k.startswith('house.') and k.endswith('.door'):
            d0 = np.array([SP[k]['pos'][0], SP[k]['pos'][2]], np.float32)
            doors.append((float(np.hypot(net[:, 0] - d0[0], net[:, 1] - d0[1]).min()), k, d0))
    doors.sort(key=lambda t: t[0])
    for _, k, d0 in doors:
        own = k[:-5]
        dist = np.hypot(net[:, 0] - d0[0], net[:, 1] - d0[1])
        order = np.argsort(dist)
        for j in order[::25][:16]:
            tgt = net[j]; Ld = float(dist[j])
            if Ld < 1.2 or Ld > 30:
                break
            mid = (d0 + tgt) / 2; nrm = np.array([-(tgt[1] - d0[1]), tgt[0] - d0[0]]) / max(Ld, 1e-6)
            mid = mid + nrm * float(rng.uniform(-0.16, 0.16)) * Ld
            ts = np.linspace(0, 1, max(8, int(Ld / 0.7)))
            cx = (1 - ts) ** 2 * d0[0] + 2 * ts * (1 - ts) * mid[0] + ts ** 2 * tgt[0]
            cz = (1 - ts) ** 2 * d0[1] + 2 * ts * (1 - ts) * mid[1] + ts ** 2 * tgt[1]
            if blocked(cx[2:], cz[2:], own):
                continue
            pts = [[float(a), float(b)] for a, b in zip(cx, cz)]
            w = float(rng.uniform(0.9, 1.25))
            trails.append({'name': f'trail.{own}', 'w': w, 'pts': pts})
            trail_sd = np.minimum(trail_sd, polyline_dist(GX, GZ, pts[::2] + [pts[-1]]) - w / 2)
            net = np.concatenate([net, np.array(resample_polyline(pts[len(pts) // 3:], 0.5), np.float32)])
            break
    door_d = np.full(GX.shape, 1e9, np.float32)
    for k_ in SP:
        if k_.endswith('.door') or k_ in ('bakery.door-out', 'tower.door', 'maproom.door', 'mill.door', 'bakery.shop-front', 'gate.south', 'gate.west'):
            door_d = np.minimum(door_d, np.hypot(GX - SP[k_]['pos'][0], GZ - SP[k_]['pos'][2]))
    I.door_d = door_d
    I.main_paths = main_paths; I.trails = trails
    log(f'trails from doors: {len(trails)}')

    # the channel, carried on straight to the new rim
    chs = smooth_polyline(ch, 1.0)
    dirv = np.array(chs[-1]) - np.array(chs[-3]); dirv /= np.linalg.norm(dirv)
    a = np.array(chs[-1], np.float64); t_lo = 0.0; t_hi = 40.0
    if float(bilinear(Dc, np.array([a[0]]), np.array([a[1]]), HC)[0]) > 0:
        # the old end is already past the new rim (it should not be): walk back
        while float(bilinear(Dc, np.array([chs[-1][0]]), np.array([chs[-1][1]]), HC)[0]) > -0.2 and len(chs) > 4:
            chs.pop()
        a = np.array(chs[-1], np.float64)
    for _ in range(40):
        m = (t_lo + t_hi) / 2; q = a + dirv * m
        if float(bilinear(Dc, np.array([q[0]]), np.array([q[1]]), HC)[0]) < 0:
            t_lo = m
        else:
            t_hi = m
    rim_pt = a + dirv * t_lo
    chs += [[float(a[0] + dirv[0] * t), float(a[1] + dirv[1] * t)] for t in np.arange(1.0, t_lo, 1.0)] + [[float(rim_pt[0]), float(rim_pt[1])]]
    over = rim_pt + dirv * 2.5
    ch_ext = chs + [[float(over[0]), float(over[1])]]
    I.channel = chs; I.fall_rim = rim_pt; I.fall_dir = dirv
    LAND = land_sd(GX, GZ, D); I.LAND = LAND
    I.spout_sd = lambda x, z: polyline_dist(x, z, [ch[-2], [float(rim_pt[0]), float(rim_pt[1])]]) - 1.75
    ch_d, ch_t = polyline_dist(GX, GZ, ch_ext, want_t=True)
    I.ch_d = ch_d

    # trees and orchard
    tree_d = np.full(GX.shape, 1e9, np.float32)
    for t in S['trees']:
        tree_d = np.minimum(tree_d, np.hypot(GX - t[0], GZ - t[1]) - 0.8)
    orch_sd = box_sd(GX, GZ, oc['x0'] - 1, oc['x1'] + 1, oc['z0'] - 1, oc['z1'] + 1, 2.0)
    # every named spot in the world keeps its ground
    spot_d = np.full(GX.shape, 1e9, np.float32)
    for k, s in SP.items():
        if s.get('frame') != 'world':
            continue
        spot_d = np.minimum(spot_d, np.hypot(GX - s['pos'][0], GZ - s['pos'][2]))

    # ------------------------------------------------------------------ the hill, the ridge behind the mill, the spring
    hl = S['hill']; mill = S['mill']; sp = mill['spring']
    hx, hz = hl['c']
    r_h = np.hypot(GX - hx, GZ - hz)
    hillpath = [p for p in main_paths if p['name'] == 'path.square-hill'][0]
    hp_d = polyline_dist(GX, GZ, hillpath['pts'])
    frh = np.maximum.reduce([1 - smoothstep(10.5, 16.0, r_h), 1 - smoothstep(3.0, 9.0, hp_d), 1 - smoothstep(2.5, 7.0, ch_d)])
    wx_ = 3.4 * vnoise2(GX / 27.0 + 11.3, GZ / 27.0 + 5.1, 31) * (1 - frh)
    wz_ = 3.4 * vnoise2(GX / 27.0 + 31.7, GZ / 27.0 + 17.9, 32) * (1 - frh)
    r_w = np.hypot(GX + wx_ - hx, GZ + wz_ - hz)
    H_hill = hl['h'] * soft_ramp((hl['foot'] - r_w) / (hl['foot'] - hl['top']), hl['k0'], hl['k1'])
    H_hill_exact = hl['h'] * soft_ramp((hl['foot'] - r_h) / (hl['foot'] - hl['top']), hl['k0'], hl['k1'])
    # the spring's rise (the art director's fix 58): one soft green mound of the hill behind the mill, turf all
    # over, the basin on its rounded top. It is steep only where the mill's tower, the wheel and the stream leave no
    # room; bare rock shows only in the narrow notch behind the wheel, under the flume.
    sx, sz = sp['c']
    rim_y = 18.9                       # as the water job's layout.json has it (hill 12 + 6.9)
    basin_ground = rim_y - 0.55        # the models' ring stands 0.6 m tall on it
    crest = [[sx, sz, basin_ground, 2.05, 2.0],
             [sx + 2.4, sz - 4.0, basin_ground - 1.0, 1.7, 1.8]]
    I.crest = crest
    H_ridge = np.full(GX.shape, -99.0, np.float32)
    for i in range(len(crest) - 1):
        ax, az, ah, aw, ak = crest[i]; bx, bz, bh, bw, bk = crest[i + 1]
        ex = bx - ax; ez = bz - az; L2 = ex * ex + ez * ez
        t = np.clip(((GX - ax) * ex + (GZ - az) * ez) / L2, 0, 1)
        cx = ax + ex * t; cz = az + ez * t
        d = np.hypot(GX - cx, GZ - cz) + 1e-6
        top = ah + (bh - ah) * t; wtop = aw + (bw - aw) * t; kin = ak + (bk - ak) * t
        inx = hx - cx; inz = hz - cz; inl = np.hypot(inx, inz) + 1e-6
        cosp = ((GX - cx) * inx + (GZ - cz) * inz) / (d * inl)
        sidew = smoothstep(-0.35, 0.45, cosp)
        dd = np.maximum(d - wtop, 0.0)
        dd = np.sqrt(dd * dd + 0.6 * 0.6) - 0.6                # a rounded shoulder, no edge
        drop = (0.50 * dd + 0.010 * dd * dd) * (1 - sidew) + kin * dd * sidew
        H_ridge = np.maximum(H_ridge, top - drop)
    # room for the mill's tower, the wheel in its pit, the viewing spots and the stream
    r_mill = np.hypot(GX - hx, GZ - hz)
    H_ridge = np.minimum(H_ridge, hl['h'] - 1.5 + 2.9 * np.maximum(r_mill - 4.0, 0.0))
    wheel_box = box_sd(GX, GZ, -82.0, -79.7, -51.35, -43.0)
    H_ridge = np.minimum(H_ridge, hl['h'] - 1.5 + 9.0 * np.maximum(wheel_box + 0.1, 0.0))
    for k_, s_ in SP.items():
        if k_.startswith('mill.') and k_ != 'mill.mara':
            dsp = np.hypot(GX - s_['pos'][0], GZ - s_['pos'][2])
            H_ridge = np.minimum(H_ridge, s_['pos'][1] - 1.5 + 2.0 * np.maximum(dsp - 0.4, 0.0))
    tch = np.clip((ch_d - 1.2) / 3.7, 0.0, 1.0)
    clear_ch = 0.5 * (tch + tch * tch * (3 - 2 * tch))
    H_ridge = (H_hill_exact - 1.5) * (1 - clear_ch) + H_ridge * clear_ch
    H_hill = smax(H_hill, H_ridge, 0.9)
    H_hill_exact_ridge = smax(H_hill_exact, H_ridge, 0.9)
    I.H_hill_plain = H_hill_exact.astype(np.float32)

    # ------------------------------------------------------------------ the east bank (the built corner's own), the way in
    bk = {'x0': 11.0, 'x1': 22.0, 'drop': 3.0, 'z0': -36.0, 'z1': -3.0}
    wbank = smooth01((GZ - (bk['z0'] - 4)) / 4) * smooth01(((bk['z1'] + 4) - GZ) / 4)
    H_bank = -bk['drop'] * smooth01((GX - bk['x0']) / (bk['x1'] - bk['x0'])) * wbank * (GX > bk['x0'])
    W = S['way_in']; R = W['rise']
    top = R['top']
    slope = math.tan(math.radians(W['bank']['deg']))
    # a horseshoe of turf (the layout's rise and its two arms) with a rounded crest and grass on every face (fix 54):
    # outside it falls away gently; inside, its banks run down to the crates (too steep to walk up), and the crates
    # stand on a grass slope that climbs with them (0.6 m up every 1.2 m)
    ax1 = W['arms']['x1']
    crest_sd = np.minimum.reduce([box_sd(GX, GZ, R['x0'], R['x1'], R['z0'], R['z1'], 0.5),
                                  box_sd(GX, GZ, R['x1'] - 0.5, ax1 + 0.6, W['arms']['n'][0], W['arms']['n'][1], 0.5),
                                  box_sd(GX, GZ, R['x1'] - 0.5, ax1 + 0.6, W['arms']['s'][0], W['arms']['s'][1], 0.5)])
    dd_w = np.maximum(crest_sd, 0.0)
    dd_r = np.sqrt(dd_w * dd_w + 0.2 * 0.2) - 0.2
    pocket = (GX > R['x1']) & (GZ > W['arms']['n'][1]) & (GZ < W['arms']['s'][0])
    w_west = smoothstep(R['x0'] + 0.5, R['x0'] - 1.0, GX)
    k_out = (0.40 + 0.16 * smoothstep(11.0, 15.0, GZ)) * (1 - w_west) + slope * w_west
    dd_mix = dd_r * (1 - w_west) + dd_w * w_west
    h_out = top - k_out * dd_mix                                             # west: the layout's 27 degree slide bank
    floor = np.clip(top - 0.5 * (GX - R['x1']), 0.0, top)                    # under the crates
    h_in = np.maximum(floor, top - 2.2 * dd_r)                               # the arms' inner banks
    H_way = np.clip(np.where(pocket, h_in, h_out), 0.0, top).astype(np.float32)
    H_way = (H_way * (1 - smoothstep(19.3, 20.6, GX))).astype(np.float32)
    way_zone = box_sd(GX, GZ, 4.5, 27.0, 4.0, 22.0, 2.0)
    I.way_zone = way_zone

    # ------------------------------------------------------------------ flat-kept ground, the gentle roll of the rest
    fr = np.maximum.reduce([
        1 - smoothstep(0.0, 3.0, bsd), 1 - smoothstep(0.0, 3.0, sq_sd), 1 - smoothstep(0.0, 3.0, plaza_sd),
        1 - smoothstep(0.2, 2.6, path_sd), 1 - smoothstep(0.3, 2.6, wall_d), 1 - smoothstep(0.5, 3.0, tree_d),
        0.8 * (1 - smoothstep(0.0, 2.5, orch_sd)), 1 - smoothstep(1.0, 3.2, spot_d), 1 - smoothstep(0.0, 2.5, way_zone),
        1 - smoothstep(1.5, 5.0, ch_d),
        0.85 * (1 - smoothstep(0.0, 2.5, box_sd(GX, GZ, lg['x0'], lg['x1'], lg['z0'], lg['z1'], 3.0))),
    ]).astype(np.float32)
    outer = smoothstep(-20.0, -5.0, D)
    und = 0.17 * fbm2(GX / 21.0, GZ / 21.0, 3, seed=41) + outer * 0.55 * fbm2(GX / 33.0 + 5.3, GZ / 33.0 + 9.1, 3, seed=42)
    rimn = 0.5 + 0.5 * vnoise2(GX / 24.0, GZ / 24.0, 43)
    roll = -(0.2 + 1.0 * rimn) * smoothstep(-10.0, 0.0, D) ** 2
    hillzone = smoothstep(0.02, 0.4, H_hill_exact_ridge)
    H = (np.maximum(H_hill, 0) + H_bank + H_way) + (1 - fr) * (und * (1 - 0.6 * hillzone) + roll)
    # the stream's bed: a trench the stone channel sits in
    ch_len = float(ch_t.max())
    trench = (0.62 + 0.45 * smoothstep(ch_len - 7.0, ch_len - 2.0, ch_t)) * (1 - smoothstep(0.80, 1.28, ch_d))
    H = H - trench
    I.trench_depth_at_lip = 1.07
    rng2 = np.random.default_rng(17)
    outcrops = []
    tries = 0
    lgk = box_sd(GX, GZ, lg['x0'], lg['x1'], lg['z0'], lg['z1'])
    while len(outcrops) < 34 and tries < 6000:
        tries += 1
        ox_ = float(rng2.uniform(X0 + 10, X1 - 10)); oz_ = float(rng2.uniform(Z0 + 10, Z1 - 10))
        dv = float(bilinear(D, np.array([ox_]), np.array([oz_]), HF)[0])
        hillside = float(bilinear(H_hill_exact_ridge, np.array([ox_]), np.array([oz_]), HF)[0])
        near_rim = -11.0 < dv < -2.2
        on_hill = (1.5 < hillside < 10.5) and dv < -3
        if not (near_rim or (on_hill and rng2.uniform() < 0.5)):
            continue
        if float(bilinear(fr, np.array([ox_]), np.array([oz_]), HF)[0]) > 0.02 or float(bilinear(lgk, np.array([ox_]), np.array([oz_]), HF)[0]) < 4.0:
            continue
        if 6.0 < ox_ and -6.0 < oz_ < 30.0:
            continue
        if any(math.hypot(ox_ - o[0], oz_ - o[1]) < 7.0 for o in outcrops):
            continue
        outcrops.append((ox_, oz_, float(rng2.uniform(1.1, 2.9)), float(rng2.uniform(0.5, 1.7)), float(rng2.uniform(0, math.pi)), float(rng2.uniform(0.55, 1.0))))
    oc_h = np.zeros(GX.shape, np.float32)
    for (ox_, oz_, rad, hgt, ang_, asp) in outcrops:
        ca = math.cos(ang_); sa = math.sin(ang_)
        lx_ = (GX - ox_) * ca + (GZ - oz_) * sa; lz_ = -(GX - ox_) * sa + (GZ - oz_) * ca
        dn = np.hypot(lx_ / rad, lz_ / (rad * asp))
        oc_h = np.maximum(oc_h, hgt * (1 - smoothstep(0.45, 1.0, dn)))
    oc_h = oc_h * 0.0
    outcrops = []
    I.outcrops = [{'c': [o[0], o[1]], 'r': o[2], 'h': o[3]} for o in outcrops]
    log(f'outcrops: {len(outcrops)}')
    I.H_before_beds = H.copy()

    # ------------------------------------------------------------------ garden beds behind the houses
    beds = []
    bed_sd = np.full(GX.shape, 1e9, np.float32)
    free = np.minimum.reduce([bsd - 1.0, sq_sd - 1.5, path_sd - 0.8, trail_sd - 0.5, wall_d - 1.0, tree_d - 2.0, orch_sd - 0.5,
                              ch_d - 3.0, plaza_sd - 2.0, -D - 5.0, way_zone - 1.0, spot_d - 1.2,
                              box_sd(GX, GZ, lg['x0'], lg['x1'], lg['z0'], lg['z1']) - 2.5])
    free = np.minimum(free, 0.6 - np.abs(H_hill_exact_ridge) * 2.0)     # not on the hill's slope
    for hs in houses:
        kd = kinds[hs['kind']]
        w = kd.get('w', kd.get('r', 2.5) * 2); dpt = kd.get('d', kd.get('r', 2.5) * 2)
        ang = math.radians(hs['door'])
        fwd = np.array([math.sin(ang), math.cos(ang)])              # the door's way (door 0 faces +z)
        side = np.array([fwd[1], -fwd[0]])
        cands = []
        for (dirn, half_along, bw, bd) in [(-fwd, dpt / 2, min(w, 6.0), 3.4), (side, w / 2, min(dpt, 5.0), 3.2), (-side, w / 2, min(dpt, 5.0), 3.2)]:
            c = np.array([hs['x'], hs['z']]) + dirn * (half_along + 1.6 + bd / 2)
            cands.append((c, bw / 2, bd / 2, math.atan2(dirn[0], dirn[1])))
        for c, hw_, hd_, a_ in cands:
            # sample the plot against everything else
            ca = math.cos(-a_ + math.pi / 2); sa = math.sin(-a_ + math.pi / 2)
            us = np.linspace(-1, 1, 7)
            uu, vv = np.meshgrid(us * hw_, us * hd_)
            # local axes: across = perpendicular to dirn, along = dirn
            dirn = np.array([math.sin(a_), math.cos(a_)]); acr = np.array([dirn[1], -dirn[0]])
            px = c[0] + uu * acr[0] + vv * dirn[0]; pz = c[1] + uu * acr[1] + vv * dirn[1]
            if float(bilinear(free, px, pz, HF).min()) > 0.0:
                own = hs['id']
                ang_box = math.atan2(acr[1], acr[0])
                sd = obox_sd(GX, GZ, c[0], c[1], hw_, hd_, ang_box, 0.5)
                bed_sd = np.minimum(bed_sd, sd)
                free = np.minimum(free, sd - 1.0)
                beds.append({'house': own, 'c': [float(c[0]), float(c[1])], 'half': [float(hw_), float(hd_)], 'yaw_deg': float(math.degrees(ang_box))})
                break
    I.beds = beds
    log(f'garden beds: {len(beds)}')
    H = H + 0.14 * (1 - smoothstep(-0.5, 0.15, bed_sd))
    I.H = H.astype(np.float32)

    # ------------------------------------------------------------------ the long grass: a core that keeps the layout's patch, grown out wild
    core = box_sd(GX, GZ, lg['x0'] - 1.5, lg['x1'] + 1.5, lg['z0'] - 2.0, lg['z1'] + 0.5, 6.0)
    core = core + 2.0 * vnoise2(GX / 6.5 + 2.2, GZ / 6.5 + 7.7, 51) + 0.8 * vnoise2(GX / 2.3, GZ / 2.3, 52)
    ex_c = (5.0, -36.0); ang = math.radians(-18)
    lx = (GX - ex_c[0]) * math.cos(ang) + (GZ - ex_c[1]) * math.sin(ang); lz = -(GX - ex_c[0]) * math.sin(ang) + (GZ - ex_c[1]) * math.cos(ang)
    ext = (np.sqrt((lx / 21.0) ** 2 + (lz / 14.0) ** 2) - 1.0) * 12.0 + 3.5 * vnoise2(GX / 9.0 + 4.4, GZ / 9.0 + 1.9, 53)
    clump = smoothstep(-0.45, 0.2, fbm2(GX / 4.6, GZ / 4.6, 3, seed=54))
    LG = np.maximum(smoothstep(1.8, -2.2, core), 0.9 * smoothstep(2.5, -5.0, ext) * (0.45 + 0.55 * clump))
    LG = LG * smoothstep(-0.1, 0.9, np.minimum(path_sd, trail_sd)) * smoothstep(0.3, 1.6, wall_d) * smoothstep(0.0, 1.5, plaza_sd) * smoothstep(0.0, 1.2, bsd)
    LG = LG * (LAND < 0)
    I.LG = LG.astype(np.float32)
    for k in ['grass.gearling-07', 'grass.gearling-08', 'grass.gearling-09', 'grass.gearling-10', 'grass.far-side']:
        s = SP[k]['pos']; v = float(bilinear(I.LG, np.array([s[0]]), np.array([s[2]]), HF)[0])
        log(f'  long grass at {k}: {v:.2f}')

    # ------------------------------------------------------------------ rock shows where the ground is steep
    gz_, gx_ = np.gradient(I.H, HF)
    slope_t = np.hypot(gx_, gz_)
    rz = smoothstep(3.3, 4.2, slope_t)
    mound_m = smoothstep(0.4, 1.2, H_hill_exact_ridge - H_hill_exact)
    flume_corr = 1 - smoothstep(2.1, 4.3, polyline_dist(GX, GZ, [[-80.2, -53.6], [-80.9, -49.8]]) + 1.0 * vnoise2(GX / 1.9 + 7.0, GZ / 1.9 + 2.0, 161) + 0.45 * vnoise2(GX / 0.8, GZ / 0.8, 162))     # a ragged edge where rock meets turf
    rz = np.maximum(rz, smoothstep(1.55, 2.1, slope_t) * mound_m * flume_corr)        # the steep face under the flume, between the wheel and the basin: bedded rock (fix 113); the rest of the mound stays turf (fix 58)
    I.mound_mask = mound_m.astype(np.float32)
    # widen by ~0.75 m (max filter) and soften
    rzd = rz.copy()
    for dxs in range(-2, 3):
        for dzs in range(-2, 3):
            if dxs * dxs + dzs * dzs <= 4 and (dxs or dzs):
                rzd = np.maximum(rzd, np.roll(np.roll(rz, dxs, 1), dzs, 0))
    rzd = rzd * smoothstep(1.5, 2.6, ch_d) * smoothstep(0.0, 2.5, way_zone)
    I.ridge_lift = (H_hill_exact_ridge - H_hill_exact).astype(np.float32)
    I.spring_d = np.hypot(GX - sx, GZ - sz).astype(np.float32)
    I.rockzone = rzd.astype(np.float32)
    I.slope = slope_t.astype(np.float32)

    # ------------------------------------------------------------------ masks
    I.path_sd = np.minimum(np.minimum(path_sd, trail_sd), I.door_d - 1.25).astype(np.float32)
    I.main_path_sd = path_sd.astype(np.float32)
    I.bed_sd = bed_sd.astype(np.float32)
    I.paving_sd = sq_sd.astype(np.float32)
    I.plaza_sd = plaza_sd.astype(np.float32)
    I.bsd = bsd.astype(np.float32); I.wall_d = wall_d.astype(np.float32); I.tree_d = tree_d.astype(np.float32)
    I.fr = fr
    I.rimrock = (smoothstep(0.30, 0.52, vnoise2(GX / 8.5 + 3.0, GZ / 8.5 + 7.0, 61)) * smoothstep(-5.5, -1.2, D) * (1 - np.clip(fr * 4, 0, 1)) * smoothstep(0.0, 4.0, way_zone) * smoothstep(2.0, 5.0, ch_d)).astype(np.float32)
    I.lgk = lgk.astype(np.float32)
    I.wheel_box = wheel_box.astype(np.float32)
    I.spring = {'c': [float(sx), float(sz)], 'rim_y': float(rim_y), 'ground_y': float(basin_ground), 'r': float(sp['r'])}

    # ------------------------------------------------------------------ checks
    worst = 0.0
    for k, s in SP.items():
        if s.get('frame') != 'world':
            continue
        if k.startswith('bakery.') or k.startswith('dock.') or k.startswith('way.') or k in ('mill.mara',):
            continue          # on built pieces, crates, the pier or a deck, not on the ground
        hh = float(bilinear(I.H, np.array([s['pos'][0]]), np.array([s['pos'][2]]), HF)[0])
        dv = hh - s['pos'][1]
        if abs(dv) > 0.08:
            log(f'  spot {k}: ground {hh:.2f} vs layout {s["pos"][1]:.2f} ({dv:+.2f})')
        worst = max(worst, abs(dv))
    log(f'spots: worst ground difference {worst:.2f} m')
    clear = {}
    for k, (x0, x1, z0, z1) in I.buildings.items():
        xs = np.concatenate([np.linspace(x0, x1, 9), np.linspace(x0, x1, 9), np.full(9, x0), np.full(9, x1)])
        zs = np.concatenate([np.full(9, z0), np.full(9, z1), np.linspace(z0, z1, 9), np.linspace(z0, z1, 9)])
        new = -float(bilinear(Dc, xs, zs, HC).max()); old = -float(poly_sdf(xs, zs, P0).max())
        clear[k] = (old, new)
    I.clear = clear
    near = sorted(clear.items(), key=lambda kv: kv[1][0])[:8]
    log('closest to the old rim (old -> new clear ground, m): ' + ', '.join(f'{k} {o:.1f}->{n:.1f}' for k, (o, n) in near))
    log(f'least clear ground now: {min(v[1] for v in clear.values()):.1f} m')
    return I


def debug_map(I, path, scale=2):
    """A plain top-down picture of the fields (north up) to check the layout before any mesh is built."""
    H = I.H; land = I.LAND < 0
    g = np.clip((H + 4) / 24.0, 0, 1)
    rgb = np.zeros(H.shape + (3,), np.float32)
    rgb[..., 0] = 0.30 + 0.35 * g; rgb[..., 1] = 0.50 + 0.30 * g; rgb[..., 2] = 0.20 + 0.25 * g
    def tint(mask, col, a=1.0):
        m = np.clip(mask, 0, 1)[..., None] * a
        rgb[...] = rgb * (1 - m) + np.array(col, np.float32) * m
    tint(I.LG, (0.75, 0.70, 0.25), 0.8)
    tint(I.path_sd < 0, (0.70, 0.58, 0.40))
    tint(I.bed_sd < 0, (0.35, 0.22, 0.12))
    tint(I.paving_sd < 0, (0.72, 0.68, 0.60), 0.8)
    tint(I.rockzone, (0.45, 0.40, 0.38), 0.9)
    tint(I.ch_d < 0.75, (0.25, 0.5, 0.9))
    tint(I.bsd < 0, (0.75, 0.3, 0.2))
    tint(np.abs(I.wall_d) < 0.3, (0.3, 0.3, 0.3))
    tint(I.tree_d < 0.5, (0.1, 0.3, 0.1))
    old = poly_sdf(I.GX[::2, ::2], I.GZ[::2, ::2], I.old_outline).reshape(I.GX[::2, ::2].shape)
    oldf = np.repeat(np.repeat(np.abs(old) < 0.35, 2, 0), 2, 1)[:H.shape[0], :H.shape[1]]
    pad = np.zeros(H.shape, bool); pad[:oldf.shape[0], :oldf.shape[1]] = oldf
    rgb[~land] = (0.80, 0.86, 0.95)
    tint(pad, (0.9, 0.1, 0.1))
    img = (np.clip(rgb, 0, 1) * 255).astype(np.uint8)
    write_png(path, np.ascontiguousarray(img))


if __name__ == '__main__':
    import sys, time
    t0 = time.time()
    I = build()
    print('built fields in', round(time.time() - t0, 1), 's')
    out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '.'
    debug_map(I, out + '/debug-map.png')
