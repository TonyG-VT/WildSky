"""The built right eye, measured on the built mesh (eye_iter.py's snapshot.npz), not predicted.
coacd python -I measure_eye.py RENDER_DIR [GRID_MM]

Adapted from the earlier job's measure_lids.py for the eye built from parts: the eye is the white (eye-r), the iris,
the pupil and the cornea together. Each view is an orthographic depth render of the eye's parts, the bezel and the
two lids at 0.1 mm pixels; in each pixel the nearest part wins.
  opening    the eye's pixels seen through the bezel with the lids taken away (how far the ball fills its cup)
  through    pixels inside the bezel's ring where nothing at all is hit (a hole right through; must be 0)
  slot       pixels where the dark inside of the housing shows between the white and the bezel's lip, and how wide
             that crescent is at its widest (measured away from the eye's middle)
  rest cover the share of the opening the lids hide at rest (upper, lower, total); iris: the share of the iris and
             pupil still seen
  shut       the eye's pixels still seen with both lids turned to a full blink (must be 0)
from the bezel's own axis, 20 degrees above and below it, 25 degrees to each side, and 40 degrees to each side.
  gap        the eye and both lids turn about one point, the ball's centre, so a point's distance from that centre
             never changes as they turn. The smallest distance from the centre to any face of a lid, less the
             largest distance to any corner of the eye (its faces lie inside its corners), is therefore a gap that
             holds at every frame of a blink and every look. GRID_MM (0.0092: the web copies' 16-bit grid) is
             taken off twice over, once for each surface.
  share      the lower lid's share of the travelling, from the lids' edges at rest and shut
Writes RENDER_DIR/eye-measure.json.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np

PX = 0.0001
HALF = 0.050
EYE = ('eye-r', 'iris-r', 'pupil-r', 'cornea-r')
LIDS = ('lid-upper-r', 'lid-lower-r')


def frame(view, up):
    w = -np.asarray(view, float)
    w /= np.linalg.norm(w)
    u = np.cross(up, w)
    u /= np.linalg.norm(u)
    return u, np.cross(w, u), w


def raster(V, F, c, axes):
    """Depth buffer (larger = nearer the viewer) of triangles F over V, orthographic along -w."""
    u, v, w = axes
    P = V - c
    X, Y, D = P @ u, P @ v, P @ w
    n = int(2 * HALF / PX)
    depth = np.full((n, n), -np.inf)
    gx = (X + HALF) / PX - 0.5
    gy = (Y + HALF) / PX - 0.5
    for a, b, d in F:
        xs, ys = gx[[a, b, d]], gy[[a, b, d]]
        x0, x1 = max(0, int(math.floor(xs.min()))), min(n - 1, int(math.ceil(xs.max())))
        y0, y1 = max(0, int(math.floor(ys.min()))), min(n - 1, int(math.ceil(ys.max())))
        if x1 < x0 or y1 < y0:
            continue
        den = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2])
        if abs(den) < 1e-12:
            continue
        yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        l0 = ((ys[1] - ys[2]) * (xx - xs[2]) + (xs[2] - xs[1]) * (yy - ys[2])) / den
        l1 = ((ys[2] - ys[0]) * (xx - xs[2]) + (xs[0] - xs[2]) * (yy - ys[2])) / den
        l2 = 1 - l0 - l1
        inside = (l0 >= -1e-9) & (l1 >= -1e-9) & (l2 >= -1e-9)
        if not inside.any():
            continue
        z = l0 * D[a] + l1 * D[b] + l2 * D[d]
        sub = depth[y0:y1 + 1, x0:x1 + 1]
        np.maximum(sub, np.where(inside, z, -np.inf), out=sub)
    return depth


def turn(V, c, axis, deg):
    """Rotate points V about the line through c along axis by deg (right hand)."""
    k = np.asarray(axis, float) / np.linalg.norm(axis)
    t = math.radians(deg)
    P = V - c
    return c + P * math.cos(t) + np.cross(k, P) * math.sin(t) + np.outer(P @ k, k) * (1 - math.cos(t))


def nearest_to_origin(A, B, C):
    """The distance from the origin to each triangle (A, B, C: n x 3), and the nearest points."""
    ab, ac = B - A, C - A
    n = np.cross(ab, ac)
    nn = np.einsum('ij,ij->i', n, n)
    ok = nn > 1e-30
    t = np.where(ok, np.einsum('ij,ij->i', A, n) / np.where(ok, nn, 1.0), 0.0)
    Q = t[:, None] * n                                   # the origin dropped onto the triangle's plane

    def bary(P):
        v2 = P - A
        d00, d01, d11 = (np.einsum('ij,ij->i', x, y) for x, y in ((ab, ab), (ab, ac), (ac, ac)))
        d20, d21 = np.einsum('ij,ij->i', v2, ab), np.einsum('ij,ij->i', v2, ac)
        den = d00 * d11 - d01 * d01
        den = np.where(np.abs(den) > 1e-30, den, 1.0)
        v = (d11 * d20 - d01 * d21) / den
        w = (d00 * d21 - d01 * d20) / den
        return v, w

    v, w = bary(Q)
    inside = ok & (v >= 0) & (w >= 0) & (v + w <= 1)
    best = np.where(inside, np.linalg.norm(Q, axis=1), np.inf)
    near = Q.copy()
    for P0, P1 in ((A, B), (B, C), (C, A)):               # else the nearest point lies on an edge
        e = P1 - P0
        s = np.clip(-np.einsum('ij,ij->i', P0, e) / np.maximum(np.einsum('ij,ij->i', e, e), 1e-30), 0.0, 1.0)
        X = P0 + s[:, None] * e
        dist = np.linalg.norm(X, axis=1)
        take = ~inside & (dist < best)
        best = np.where(take, dist, best)
        near[take] = X[take]
    return best, near


def main():
    d = Path(sys.argv[1])
    grid_mm = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0092
    z = np.load(d / 'snapshot.npz')
    names = list(z['names'])
    V, Fa, ids = z['vertices'].astype(np.float64), z['faces'], z['objects']
    c = z['eye_center_r'].astype(np.float64)
    M = z['lid_matrix_r'].astype(np.float64)
    axis = M[:3, 0] / np.linalg.norm(M[:3, 0])
    fwd = -M[:3, 1] / np.linalg.norm(M[:3, 1])
    up = M[:3, 2] / np.linalg.norm(M[:3, 2])
    up_shut, low_shut = float(z['upper_shut_deg']), float(z['lower_shut_deg'])
    h_lip, open_r = float(z['h_lip']), float(z['open_r'])
    lip_sphere = math.hypot(h_lip, open_r)

    def part(name):
        return Fa[ids[Fa[:, 0]] == names.index(name)]

    F = {n: part(n) for n in EYE + ('eye-rim-r',) + LIDS}
    res = {'triangles': {n: int(len(F[n])) for n in F}}

    # ---- the gap that holds at every frame and every look
    radius = lambda n: np.linalg.norm(V[np.unique(F[n])] - c, axis=1)
    eye_max = {n: float(radius(n).max()) for n in EYE}
    far = max(eye_max.values())
    gap = {'eye_farthest_mm': {n: round(v * 1e3, 4) for n, v in eye_max.items()}}
    for n in LIDS:
        T = V[F[n]] - c
        dist, near = nearest_to_origin(T[:, 0], T[:, 1], T[:, 2])
        k = int(np.argmin(dist))
        p = near[k]
        gap[n] = {'nearest_face_mm': round(float(dist[k]) * 1e3, 4), 'gap_mm': round(float(dist[k] - far) * 1e3, 4),
                  'gap_after_grid_mm': round(float(dist[k] - far) * 1e3 - 2 * 0.866 * grid_mm, 4),
                  'where_deg': {'side': round(math.degrees(math.asin(float(p @ axis) / float(dist[k]))), 1),
                                'above_axis': round(math.degrees(math.atan2(float(p @ up), float(p @ fwd))), 1)}}
    # the white against the cornea (both turn together): the cornea's nearest face less the white's farthest corner
    T = V[F['cornea-r']] - c
    dist, _ = nearest_to_origin(T[:, 0], T[:, 1], T[:, 2])
    gap['cornea_over_white_mm'] = round(float(dist.min() - eye_max['eye-r']) * 1e3, 4)
    gap['smallest_mm'] = min(gap[n]['gap_mm'] for n in LIDS)
    gap['smallest_after_grid_mm'] = min(gap[n]['gap_after_grid_mm'] for n in LIDS)
    gap['pass'] = gap['smallest_after_grid_mm'] > 0
    res['gap'] = gap
    print('gap  eye farthest %.4f mm; nearest lid face: upper %.4f, lower %.4f mm; smallest gap %.4f mm '
          '(%.4f after the web grid)  %s' % (far * 1e3, gap['lid-upper-r']['nearest_face_mm'],
                                             gap['lid-lower-r']['nearest_face_mm'], gap['smallest_mm'],
                                             gap['smallest_after_grid_mm'], 'PASS' if gap['pass'] else 'FAIL'))
    print('     cornea over the white: %.4f mm' % gap['cornea_over_white_mm'])

    # ---- the lids' edges and the lower lid's share of the travelling
    def edge(name, Vx):
        idx = np.unique(F[name])
        P = Vx[idx] - c
        mid = np.abs(P @ axis) < 0.012
        el = np.degrees(np.arctan2(P[mid] @ up, P[mid] @ fwd))
        return float(el.min() if 'upper' in name else el.max())

    Vs = V.copy()
    for name, deg in (('lid-upper-r', up_shut), ('lid-lower-r', low_shut)):
        idx = np.unique(F[name])
        Vs[idx] = turn(V[idx], c, axis, deg)
    e = {'upper_rest': edge('lid-upper-r', V), 'lower_rest': edge('lid-lower-r', V),
         'upper_shut': edge('lid-upper-r', Vs), 'lower_shut': edge('lid-lower-r', Vs)}
    up_travel, low_travel = e['upper_rest'] - e['upper_shut'], e['lower_shut'] - e['lower_rest']
    res['edges_deg'] = {k: round(v, 3) for k, v in e.items()}
    res['lower_share'] = round(low_travel / (up_travel + low_travel), 4)
    res['overlap_shut_deg'] = round(e['lower_shut'] - e['upper_shut'], 3)
    print('lid edges (deg above the bezel axis): upper rest %+.2f shut %+.2f   lower rest %+.2f shut %+.2f   '
          'lower share %.3f   overlap shut %.2f deg' % (e['upper_rest'], e['upper_shut'], e['lower_rest'],
                                                       e['lower_shut'], res['lower_share'], res['overlap_shut_deg']))

    def first(bufs):
        stack = np.stack([b for _, b in bufs])
        top = np.argmax(stack, axis=0)
        anyhit = np.isfinite(stack.max(axis=0))
        return {n: (top == i) & anyhit for i, (n, _) in enumerate(bufs)}

    n_px = int(2 * HALF / PX)
    g = (np.arange(n_px) + 0.5) * PX - HALF
    GX, GY = np.meshgrid(g, g)
    views = {}
    tilts = [('axis', 0, 0), ('up 20', 20, 0), ('down 20', -20, 0), ('left 25', 0, 25), ('right 25', 0, -25),
             ('left 40', 0, 40), ('right 40', 0, -40)]
    for label, pitch, yaw in tilts:
        view = turn(turn(-fwd[None], np.zeros(3), axis, pitch), np.zeros(3), up, yaw)[0]
        axes = frame(view, up)
        u, v, w = axes
        buf = {n: raster(V, F[n], c, axes) for n in F}
        sh = {n: raster(Vs, F[n], c, axes) for n in LIDS}
        eye = np.maximum.reduce([buf[n] for n in EYE])
        rim = buf['eye-rim-r']
        no_lids = first([('eye', eye), ('rim', rim)])
        rest = first([('eye', eye), ('rim', rim), ('up', buf['lid-upper-r']), ('low', buf['lid-lower-r'])])
        shut = first([('eye', eye), ('rim', rim), ('up', sh['lid-upper-r']), ('low', sh['lid-lower-r'])])
        opening = no_lids['eye']
        a0 = int(opening.sum())
        # where the rim's pixel is the inside of the housing, behind the lip
        P = GX[..., None] * u + GY[..., None] * v + np.where(np.isfinite(rim), rim, 0)[..., None] * w
        slot = no_lids['rim'] & (np.linalg.norm(P, axis=-1) < lip_sphere + 0.0003) & (P @ fwd < h_lip - 0.00002)
        widest = 0.0
        if slot.any():
            ang = np.floor(np.degrees(np.arctan2(GY[slot], GX[slot]))).astype(int)
            rad = np.hypot(GX[slot], GY[slot])
            for k in np.unique(ang):
                r_ = rad[ang == k]
                widest = max(widest, float(r_.max() - r_.min()) + PX)
        # inside the ring: pixels with nothing behind them, bounded by rim pixels on their row
        hit = np.isfinite(np.maximum(eye, rim))
        rows = np.where(no_lids['rim'].any(axis=1))[0]
        through = 0
        for y in rows:
            xs = np.where(no_lids['rim'][y])[0]
            through += int((~hit[y, xs[0]:xs[-1] + 1]).sum())
        iris = np.isfinite(np.maximum(buf['iris-r'], buf['pupil-r']))
        row = {'opening_mm2': round(a0 * PX * PX * 1e6, 1), 'through_px': through,
               'slot_mm2': round(float(slot.sum()) * PX * PX * 1e6, 2), 'slot_widest_mm': round(widest * 1e3, 2),
               'upper': float((rest['up'] & opening).sum()) / max(a0, 1),
               'lower': float((rest['low'] & opening).sum()) / max(a0, 1),
               'iris_seen': float((iris & rest['eye']).sum()) / max(1, int(iris.sum())),
               'shut_eye_px': int(shut['eye'].sum())}
        row['total'] = row['upper'] + row['lower']
        views[label] = row
        print('%-9s opening %6.0f mm2  through %d px  slot %5.2f mm2, widest %.2f mm  cover upper %5.1f%% lower '
              '%4.1f%%  iris seen %5.1f%%  shut: %d eye px' % (
                  label, row['opening_mm2'], through, row['slot_mm2'], row['slot_widest_mm'], row['upper'] * 100,
                  row['lower'] * 100, row['iris_seen'] * 100, row['shut_eye_px']))
    res['views'] = views
    res['pass'] = bool(gap['pass'] and all(r['shut_eye_px'] == 0 and r['through_px'] == 0 for r in views.values()))
    (d / 'eye-measure.json').write_text(json.dumps(res, indent=1))
    print('PASS' if res['pass'] else 'FAIL')


if __name__ == '__main__':
    main()
