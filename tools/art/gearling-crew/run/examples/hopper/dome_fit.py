"""Fit the hopper's dome to the picture's outline. The dome: a round-cornered plan that shrinks in proportion
toward its own middle as it climbs (so the crown has no crease), by the profile G(u) = (1 - u^p)^(1/q).

Run in a folder holding camera.json and outline.py's outline_rows.npy and outline_cols.npy:
~/.local/opt/coacd-1.0.14/bin/python -I dome_fit.py HX CY RMAX FRONT QMIN LEAN OUT.json
The numbers hopper.py uses are fit_d.json: HX 0.101 (the clasp plate's place), CY 0.006 (the socket ring and the
band round the foot), q held at 2 or more (below 2 the crown creases).
"""
import json, sys
import numpy as np
from scipy.optimize import least_squares
from scipy.spatial import ConvexHull
cam = json.load(open('camera.json'))
M = np.array(cam['pixel_projection'])
rows = np.load('outline_rows.npy'); cols = np.load('outline_cols.npy')
ZF = 0.218
NAMES = ['hx', 'hy', 'r_front', 'r_back', 'cy', 'z0', 'z_r', 'lean', 'p', 'q', 'brim']

def gauge(x, y, hx, hy, rf, rb):
    """1 on the plan's outline (a rectangle hx by hy with corner radii rf in front, rb behind), in proportion inside."""
    ax, ay = np.abs(x), np.abs(y)
    r = np.where(y < 0, rf, rb)
    cx, cy = hx - r, hy - r
    A, B, C = ax * ax + ay * ay, ax * cx + ay * cy, cx * cx + cy * cy - r * r
    corner = A / np.maximum(B + np.sqrt(np.maximum(B * B - A * C, 0.0)), 1e-12)
    return np.where(ay * hx <= cy * ax, ax / hx, np.where(ax * hy <= cx * ay, ay / hy, corner))

def sdf(P, q):
    hx, hy, rf, rb, cy, z0, zr, lean, p, q2, brim = P
    z = q[..., 2]
    u = np.clip((z - z0) / (zr - z0), 0, 1)
    G = np.maximum(0, 1 - u ** p) ** (1 / q2)
    # the shoulder leans back: the plan's middle moves back by up to `lean` half way in, and returns at the crown
    x, y = q[..., 0], q[..., 1] - cy - lean * 4.0 * G * (1.0 - G)
    return np.maximum.reduce(((gauge(x, y, hx, hy, rf, rb) - G) * hx, z - zr, ZF - z))

def surface(P, na=180, ne=70, steps=34):
    c = np.array([0.0, P[4], 0.262])
    az = np.linspace(0, 2 * np.pi, na, endpoint=False)
    el = np.linspace(-0.25, np.pi / 2, ne)
    A, E = np.meshgrid(az, el)
    d = np.stack([np.cos(E) * np.cos(A), np.cos(E) * np.sin(A), np.sin(E)], -1).reshape(-1, 3)
    lo = np.zeros(len(d)); hi = np.full(len(d), 0.3)
    for _ in range(steps):
        mid = (lo + hi) / 2
        inside = sdf(P, c + d * mid[:, None]) < 0
        lo = np.where(inside, mid, lo); hi = np.where(inside, hi, mid)
    pts = c + d * ((lo + hi) / 2)[:, None]
    hx, hy, brim = P[0], P[1], P[10]
    t = np.linspace(0, 2 * np.pi, 240, endpoint=False)
    rs = np.where(np.sin(t) < 0, P[2], P[3])
    # the band round the foot: the plan grown by `brim`, from 2 mm under the foot to 12 mm up
    ex, ey = (hx - rs) * np.sign(np.cos(t)) , (hy - rs) * np.sign(np.sin(t))
    ring = np.stack([ex + (rs + brim) * np.cos(t), P[4] + ey + (rs + brim) * np.sin(t)], -1)
    band = [np.c_[ring, np.full(len(t), z)] for z in (ZF - 0.002, ZF + 0.012)]
    return np.vstack([pts] + band)

def project(pts):
    q = np.c_[pts, np.ones(len(pts))] @ M.T
    return q[:, :2] / q[:, 2:3]

def outline(P):
    uv = project(surface(P))
    hull = uv[ConvexHull(uv).vertices]
    return np.vstack([hull, hull[:1]])

def cross_rows(poly, ys):
    out = []
    for y in ys:
        xs = []
        for (x0, y0), (x1, y1) in zip(poly[:-1], poly[1:]):
            if (y0 - y) * (y1 - y) <= 0 and y0 != y1:
                xs.append(x0 + (x1 - x0) * (y - y0) / (y1 - y0))
        out.append((min(xs), max(xs)) if xs else (np.nan, np.nan))
    return np.array(out)

def cross_cols(poly, xs):
    out = []
    for x in xs:
        ys = []
        for (x0, y0), (x1, y1) in zip(poly[:-1], poly[1:]):
            if (x0 - x) * (x1 - x) <= 0 and x0 != x1:
                ys.append(y0 + (y1 - y0) * (x - x0) / (x1 - x0))
        out.append(min(ys) if ys else np.nan)
    return np.array(out)

clear = (rows[:, 0] < 284) | (rows[:, 0] > 289)          # the dotted 40 cm line
RL = rows[clear & (rows[:, 0] >= 282) & (rows[:, 0] <= 382) & (rows[:, 0] % 2 == 0)]
RR = rows[clear & (((rows[:, 0] >= 282) & (rows[:, 0] <= 326)) | ((rows[:, 0] >= 374) & (rows[:, 0] <= 382))) & (rows[:, 0] % 2 == 0)]
CT = cols[((cols[:, 0] >= 340) & (cols[:, 0] <= 408)) | ((cols[:, 0] >= 466) & (cols[:, 0] <= 524))]

def resid(P, show=False):
    poly = outline(P)
    a = cross_rows(poly, RL[:, 0])[:, 0] - (RL[:, 1] - 0.5)
    b = cross_rows(poly, RR[:, 0])[:, 1] - (RR[:, 2] + 0.5)
    c = cross_cols(poly, CT[:, 0]) - (CT[:, 1] - 0.5)
    if show:
        print('left  (row: model - picture, px):', ' '.join('%d:%+.1f' % (y, v) for y, v in zip(RL[::4, 0], a[::4])))
        print('right :', ' '.join('%d:%+.1f' % (y, v) for y, v in zip(RR[::2, 0], b[::2])))
        print('top (col):', ' '.join('%d:%+.1f' % (x, v) for x, v in zip(CT[::4, 0], c[::4])))
        print('rms px: left %.2f right %.2f top %.2f; worst %.2f' % (np.sqrt(np.mean(a ** 2)), np.sqrt(np.mean(b ** 2)),
                                                                     np.sqrt(np.mean(c ** 2)), np.abs(np.r_[a, b, c]).max()))
    front = (P[4] - P[1] - FRONT) * 3000.0 if FRONT is not None else 0.0
    return np.nan_to_num(np.r_[a, b, c, front], nan=20.0)

FRONT = None
if __name__ == '__main__':
    FRONT = float(sys.argv[4]) if len(sys.argv) > 4 else None
    P0 = np.array([0.105, 0.102, 0.070, 0.070, 0.0, 0.245, 0.328, 0.005, 2.6, 2.2, 0.002])
    print('start'); resid(P0, True)
    HX = float(sys.argv[1]) if len(sys.argv) > 1 else 0.103
    P0[0] = HX
    CY = float(sys.argv[2]) if len(sys.argv) > 2 else 0.002
    RMAX = float(sys.argv[3]) if len(sys.argv) > 3 else 0.085
    P0[4] = CY
    QMIN = float(sys.argv[5]) if len(sys.argv) > 5 else 2.0
    LEAN = float(sys.argv[6]) if len(sys.argv) > 6 else 0.02
    lo = [HX - 1e-4, 0.085, 0.04, 0.04, 0.0, 0.222, 0.315, 0.0, 1.4, QMIN, 0.0]
    hi = [HX + 1e-4, 0.125, RMAX, RMAX, max(CY, 1e-4), 0.290, 0.345, LEAN, 6.0, 5.0, 0.008]
    P0 = np.clip(P0, np.array(lo) + 1e-6, np.array(hi) - 1e-6)
    fit = least_squares(resid, P0, bounds=(lo, hi), diff_step=2e-3, max_nfev=40, ftol=1e-5, xtol=1e-5,
                        x_scale=[0.01, 0.01, 0.01, 0.01, 0.005, 0.01, 0.01, 0.005, 0.3, 0.3, 0.002])
    print('fit', dict(zip(NAMES, fit.x.round(4))))
    resid(fit.x, True)
    json.dump(dict(zip(NAMES, [float(v) for v in fit.x])), open(sys.argv[7] if len(sys.argv) > 7 else 'dome_fit.json', 'w'), indent=1)
