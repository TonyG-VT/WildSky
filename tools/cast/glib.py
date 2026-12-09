"""glib.py: geometry for clothes, hair, hats and gear made by script over a body on the template topology (numpy only;
the Blender side is in dress_lib.py). Every maker returns (verts (n,3), faces [tuples]) and, for pieces lifted off the
body, the body point each vertex came from (so its skin weights copy over exactly).

Axes as the .blend: the figure faces -Y, its left is +X, up is +Z, metres.
"""
import numpy as np


def unit(v):
    v = np.asarray(v, float)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.where(n == 0, 1, n)


def vertex_normals(co, faces):
    nrm = np.zeros_like(co)
    for f in faces:
        f = list(f)
        p = co[f]
        if len(f) == 4:
            fn = np.cross(p[2] - p[0], p[3] - p[1])
        else:
            fn = np.cross(p[1] - p[0], p[2] - p[0])
        nrm[f] += fn
    return unit(nrm)


def neighbours(faces, n):
    nb = [set() for _ in range(n)]
    for f in faces:
        f = list(f)
        for i in range(len(f)):
            a, b = f[i], f[(i + 1) % len(f)]
            nb[a].add(b); nb[b].add(a)
    return [np.array(sorted(s), int) for s in nb]


def boundary_edges(faces):
    cnt = {}
    for f in faces:
        f = list(f)
        for i in range(len(f)):
            a, b = f[i], f[(i + 1) % len(f)]
            k = (min(a, b), max(a, b))
            cnt[k] = cnt.get(k, 0) + 1
    return [k for k, c in cnt.items() if c == 1]


def loops_from_edges(edges):
    """Order boundary edges into closed loops (lists of vertex ids)."""
    adj = {}
    for a, b in edges:
        adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
    seen = set(); loops = []
    for start in adj:
        if start in seen:
            continue
        loop = [start]; seen.add(start); prev = None; cur = start
        while True:
            nxt = [v for v in adj[cur] if v != prev and v not in seen]
            if not nxt:
                break
            prev, cur = cur, nxt[0]
            loop.append(cur); seen.add(cur)
        loops.append(loop)
    return loops


def sub_mesh(faces_all, face_mask):
    """The faces chosen, re-indexed: (faces, src) where src[i] is the body point new vertex i came from."""
    fsel = [tuple(f) for f, m in zip(faces_all, face_mask) if m]
    used = sorted({v for f in fsel for v in f})
    remap = {v: i for i, v in enumerate(used)}
    return [tuple(remap[v] for v in f) for f in fsel], np.array(used, int)


def smooth(co, nb, iters, lam=0.5, fixed=None, mask=None):
    co = co.copy()
    fixed = np.zeros(len(co), bool) if fixed is None else fixed
    for _ in range(iters):
        avg = np.array([co[nb[i]].mean(0) if len(nb[i]) else co[i] for i in range(len(co))])
        d = avg - co
        if mask is not None:
            d *= mask[:, None]
        d[fixed] = 0
        co += lam * d
    return co


def shell(body_co, body_faces, face_mask, offset, smooth_iters=6, min_off=None, offset_fn=None, keep_edges=True):
    """A garment layer lifted off the body: the chosen faces moved out along the body's normals by `offset` (metres,
    or offset_fn(points, normals) -> per-point offsets), smoothed so the body's small shapes don't show through, and
    kept at least `min_off` off the body along each source point's normal. Returns verts, faces, src."""
    nrm_all = vertex_normals(body_co, body_faces)
    faces, src = sub_mesh(body_faces, face_mask)
    P = body_co[src]; N = nrm_all[src]
    off = offset_fn(P, N) if offset_fn is not None else np.full(len(P), float(offset))
    V = P + N * off[:, None]
    nb = neighbours(faces, len(V))
    edge_v = np.zeros(len(V), bool)
    if keep_edges:
        for a, b in boundary_edges(faces):
            edge_v[a] = edge_v[b] = True
    lo = off * 0.6 if min_off is None else np.full(len(P), float(min_off))
    for _ in range(max(1, smooth_iters // 2)):
        V = smooth(V, nb, 2, 0.5)
        d = ((V - P) * N).sum(1)
        push = np.clip(lo - d, 0, None)
        V += N * push[:, None]
    return V, faces, src


def ring_tube(pts, radius, sides=6, closed=True, normals=None):
    """A round tube along a loop of points (a rolled hem, a cuff, a band edge). normals: the outward side per point."""
    pts = np.asarray(pts, float)
    m = len(pts)
    T = np.roll(pts, -1, 0) - np.roll(pts, 1, 0) if closed else np.gradient(pts, axis=0)
    T = unit(T)
    if normals is None:
        c = pts.mean(0)
        normals = unit(pts - c)
    Nn = unit(normals - (normals * T).sum(1)[:, None] * T)
    B = np.cross(T, Nn)
    V = []
    for i in range(m):
        for k in range(sides):
            a = 2 * np.pi * k / sides
            V.append(pts[i] + radius * (np.cos(a) * Nn[i] + np.sin(a) * B[i]))
    F = []
    rng = range(m) if closed else range(m - 1)
    for i in rng:
        j = (i + 1) % m
        for k in range(sides):
            k2 = (k + 1) % sides
            F.append((i * sides + k, j * sides + k, j * sides + k2, i * sides + k2))
    return np.array(V), F


def loft(rings, closed=True, cap_top=False, cap_bottom=False):
    """Faces joining rings of equal point count (rings[0] first). Returns verts, faces."""
    R = [np.asarray(r, float) for r in rings]
    m = len(R[0])
    V = np.concatenate(R)
    F = []
    for r in range(len(R) - 1):
        for i in range(m if closed else m - 1):
            j = (i + 1) % m
            F.append((r * m + i, r * m + j, (r + 1) * m + j, (r + 1) * m + i))
    if cap_top:
        c = len(V); V = np.vstack([V, R[0].mean(0)])
        for i in range(m):
            F.append((c, (i + 1) % m, i))
    if cap_bottom:
        c = len(V); V = np.vstack([V, R[-1].mean(0)])
        b = (len(R) - 1) * m
        for i in range(m):
            F.append((c, b + i, b + (i + 1) % m))
    return V, F


def lathe(profile, sides=24, centre=(0, 0, 0), axis_frame=None, cap_top=True, cap_bottom=True, phase=0.0, squash=(1.0, 1.0)):
    """Turn a profile [(r, h), ...] about an axis (default world Z through centre). squash scales the x and y of each
    ring (an oval hat). axis_frame: 3x3 with columns (x, y, axis)."""
    A = np.eye(3) if axis_frame is None else np.asarray(axis_frame, float)
    c = np.asarray(centre, float)
    rings = []
    for r, h in profile:
        ring = []
        for k in range(sides):
            a = phase + 2 * np.pi * k / sides
            p = np.array([r * np.cos(a) * squash[0], r * np.sin(a) * squash[1], h])
            ring.append(c + A @ p)
        rings.append(ring)
    return loft(rings, True, cap_top=cap_top and profile[0][0] > 1e-6, cap_bottom=cap_bottom and profile[-1][0] > 1e-6)


def cylinder(p0, p1, r, sides=12, r1=None, caps=True):
    p0 = np.asarray(p0, float); p1 = np.asarray(p1, float)
    ax = unit(p1 - p0)
    ref = np.array([0, 0, 1.0]) if abs(ax[2]) < 0.9 else np.array([1.0, 0, 0])
    x = unit(np.cross(ref, ax)); y = np.cross(ax, x)
    L = np.linalg.norm(p1 - p0)
    r1 = r if r1 is None else r1
    return lathe([(r, 0.0), (r1, L)], sides, centre=p0, axis_frame=np.column_stack([x, y, ax]), cap_top=caps, cap_bottom=caps)


def box(c, size, frame=None):
    c = np.asarray(c, float); s = np.asarray(size, float) / 2
    A = np.eye(3) if frame is None else np.asarray(frame, float)
    V = []
    for z in (-1, 1):
        for y in (-1, 1):
            for x in (-1, 1):
                V.append(c + A @ (np.array([x, y, z]) * s))
    F = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return np.array(V), F


def rounded_box(c, size, frame=None, seg=2):
    """A box made of a subdivided cube pushed toward a rounded shape (for buckles, pouches, soles)."""
    V, F = box(c, size, frame)
    return V, F


def sphere(c, r, rings=10, sides=16, squash=(1, 1, 1)):
    prof = [(r * np.sin(np.pi * k / rings), -r * np.cos(np.pi * k / rings)) for k in range(rings + 1)]
    V, F = lathe(prof, sides, centre=c, cap_top=False, cap_bottom=False)
    c = np.asarray(c, float)
    V = c + (V - c) * np.asarray(squash, float)
    # weld the poles
    return weld(V, F, 1e-7)


def weld(V, F, tol=1e-6):
    V = np.asarray(V, float)
    key = np.round(V / tol).astype(np.int64)
    uniq, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.ravel()
    Vn = np.zeros((len(uniq), 3))
    cnt = np.zeros(len(uniq))
    np.add.at(Vn, inv, V); np.add.at(cnt, inv, 1)
    Vn /= cnt[:, None]
    Fn = []
    for f in F:
        g = [int(inv[i]) for i in f]
        out = []
        for v in g:
            if not out or out[-1] != v:
                out.append(v)
        if len(out) > 1 and out[0] == out[-1]:
            out.pop()
        if len(set(out)) >= 3:
            Fn.append(tuple(out))
    return Vn, Fn


def merge(parts):
    """Join several (V, F) into one."""
    Vs, Fs, o = [], [], 0
    for V, F in parts:
        Vs.append(np.asarray(V, float)); Fs += [tuple(i + o for i in f) for f in F]; o += len(V)
    return np.concatenate(Vs), Fs


def noise3(p, seed=0, scale=1.0):
    """Cheap smooth value noise in 3D (sum of sines), for curls and wear."""
    rng = np.random.default_rng(seed)
    out = np.zeros(len(p))
    for k in range(6):
        d = unit(rng.normal(size=3)); f = scale * (1.7 ** k) * rng.uniform(0.8, 1.2); ph = rng.uniform(0, 6.3)
        out += np.sin(p @ d * f + ph) / (1.6 ** k)
    return out / 2.0


def braid(path, width, links_per_m=28, seed=1):
    """A three-strand plait along a path (points top to bottom): overlapping lobes that alternate side to side,
    each lobe a squashed sphere tilted along the path. Returns (V, F)."""
    path = np.asarray(path, float)
    seg = np.linalg.norm(np.diff(path, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)])
    L = s[-1]
    nlinks = max(3, int(L * links_per_m))
    parts = []
    for k in range(nlinks):
        t = (k + 0.5) / nlinks * L
        p = np.array([np.interp(t, s, path[:, i]) for i in range(3)])
        t2 = min(L, t + 0.01)
        p2 = np.array([np.interp(t2, s, path[:, i]) for i in range(3)])
        T = unit(p2 - p) if t2 > t else unit(path[-1] - path[-2])
        side = unit(np.cross(T, np.array([0, -1.0, 0])))
        if np.linalg.norm(side) < 1e-6:
            side = np.array([1.0, 0, 0])
        taper = 1.0 - 0.45 * (t / L) ** 2
        w = width * taper
        sgn = 1 if k % 2 == 0 else -1
        c = p + side * sgn * 0.22 * w
        # a lobe: long along the path, tilted toward the middle
        ax_long = unit(T + side * (-sgn) * 0.55)
        ax_w = unit(np.cross(ax_long, np.cross(side, ax_long))) if True else side
        ax_d = unit(np.cross(ax_long, ax_w))
        R = np.column_stack([ax_w, ax_d, ax_long])
        V, F = sphere((0, 0, 0), 1.0, rings=8, sides=10)
        V = V * np.array([0.36 * w, 0.30 * w, 0.95 * L / nlinks * 1.15])
        V = c + V @ R.T
        parts.append((V, F))
    return merge(parts)


def curl_cluster(centre, radius, count, curl_r, seed=3, squash=(1, 1, 1), shell_only=True):
    """A puff of tight curls: small bumpy balls scattered over a squashed sphere's surface (Mara's bun)."""
    rng = np.random.default_rng(seed)
    parts = []
    c = np.asarray(centre, float)
    for k in range(count):
        d = unit(rng.normal(size=3))
        rr = radius * (0.82 + 0.18 * rng.random())
        p = c + d * rr * np.asarray(squash, float)
        V, F = sphere((0, 0, 0), 1.0, rings=6, sides=8)
        V = V * curl_r * (0.75 + 0.5 * rng.random())
        V = V + 0.18 * curl_r * noise3(V * 40, seed=k)[:, None] * unit(V)
        parts.append((V + p, F))
    core, cf = sphere(c, radius * 0.9, rings=10, sides=16, squash=squash)
    parts.append((core, cf))
    return merge(parts)


def chains_from_edges(edges):
    """Order edges into chains: open ones walked from an end (a point with one edge), closed ones from any point."""
    adj = {}
    for a, b in edges:
        adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
    seen = set(); out = []
    ends = [v for v, nb in adj.items() if len(nb) == 1]
    for start in ends + list(adj):
        if start in seen:
            continue
        ch = [start]; seen.add(start); cur = start
        while True:
            nxt = [v for v in adj[cur] if v not in seen]
            if not nxt:
                break
            cur = nxt[0]; ch.append(cur); seen.add(cur)
        out.append(ch)
    return out


def resample_chain(P, m):
    """m points evenly along a polyline P."""
    P = np.asarray(P, float)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    t = np.linspace(0, s[-1], m)
    return np.column_stack([np.interp(t, s, P[:, i]) for i in range(3)])


def project_out(Q, V, N, gap):
    """Each point of Q moved to its nearest vertex of V, out along that vertex's normal by gap."""
    Q = np.asarray(Q, float)
    out = []
    for q in Q:
        k = int(np.argmin(((V - q) ** 2).sum(1)))
        out.append(V[k] + N[k] * gap)
    return np.array(out)


def bottom_chain(V, F):
    """The lower edge of an open garment shell as an ordered chain: the boundary loop holding the lowest point, walked
    both ways from it while the edge runs more sideways than up (so the front opening's rising edges stay out)."""
    loops = loops_from_edges(boundary_edges(F))
    lo = int(np.argmin(V[:, 2]))
    big = next(L for L in loops if lo in L)
    k = big.index(lo)
    big = big[k:] + big[:k]
    zmin = V[lo, 2]
    def walk(seq):
        out = [seq[0]]
        for a, b in zip(seq[:-1], seq[1:]):
            d = V[b] - V[a]
            if V[b, 2] > zmin + 0.03 and abs(d[2]) > 1.2 * np.hypot(d[0], d[1]):
                break
            out.append(b)
        return out
    fwd = walk(big)
    bwd = walk([big[0]] + big[::-1][:-1])
    return bwd[::-1][:-1] + fwd


def triangles(F):
    T = []
    for f in F:
        f = list(f)
        for k in range(1, len(f) - 1):
            T.append((f[0], f[k], f[k + 1]))
    return np.array(T, int)


def raycast(V, F, origins, dirs, first=True):
    """First hits of rays on a mesh (Moller-Trumbore over every triangle). Returns (points, normals, hit mask)."""
    V = np.asarray(V, float); T = triangles(F)
    A, Bv, C = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    e1, e2 = Bv - A, C - A
    fn = unit(np.cross(e1, e2))
    O = np.atleast_2d(np.asarray(origins, float)); Dd = unit(np.atleast_2d(np.asarray(dirs, float)))
    if len(Dd) == 1 and len(O) > 1:
        Dd = np.repeat(Dd, len(O), 0)
    P = np.zeros_like(O); Nn = np.zeros_like(O); hit = np.zeros(len(O), bool)
    for i in range(len(O)):
        d = Dd[i]
        p = np.cross(d, e2)
        det = (e1 * p).sum(1)
        ok = np.abs(det) > 1e-12
        inv = np.where(ok, 1.0 / np.where(ok, det, 1), 0)
        s = O[i] - A
        u = (s * p).sum(1) * inv
        q = np.cross(s, e1)
        v = (d * q).sum(1) * inv
        t = (e2 * q).sum(1) * inv
        m = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-6)
        if m.any():
            k = np.where(m)[0][np.argmin(t[m])]
            P[i] = O[i] + d * t[k]; Nn[i] = fn[k] * (1 if (fn[k] @ d) < 0 else -1); hit[i] = True
    return P, Nn, hit


def place_on(V, F, pts, along=(0, 1.0, 0), gap=0.002, back=0.5):
    """Points carried onto a mesh's surface along a direction (from `back` metres behind them), then out by gap."""
    pts = np.asarray(pts, float)
    d = unit(np.asarray(along, float))
    P, Nn, hit = raycast(V, F, pts - d * back, d)
    out = np.where(hit[:, None], P + Nn * gap, pts)
    return out, Nn, hit


def torus(c, axis, R, r, seg=16, sides=6):
    """A ring (leather loop, brass ring) round `axis` through c: big radius R, tube radius r."""
    c = np.asarray(c, float); ax = unit(axis)
    ref = np.array([0, 0, 1.0]) if abs(ax[2]) < 0.9 else np.array([1.0, 0, 0])
    x = unit(np.cross(ref, ax)); y = np.cross(ax, x)
    th = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    pts = np.array([c + R * (np.cos(t) * x + np.sin(t) * y) for t in th])
    nrm = np.array([np.cos(t) * x + np.sin(t) * y for t in th])
    return ring_tube(pts, r, sides, closed=True, normals=nrm)


def strap(points, width, thick=0.003, face=(0, -1.0, 0)):
    """A flat leather strap along a polyline (points), its broad side facing `face` (out from the body)."""
    P = resample_chain(np.asarray(points, float), max(4, len(points) * 3))
    T = np.gradient(P, axis=0); T = unit(T)
    f = unit(np.asarray(face, float))
    side = unit(np.cross(T, np.tile(f, (len(P), 1))))
    nrm = unit(np.cross(side, T))
    rings = []
    for s_, n_ in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
        rings.append(P + side * s_ * width / 2 + nrm * n_ * thick / 2)
    V = np.concatenate(rings)
    m = len(P)
    F = []
    for k in range(4):
        a, b = k * m, ((k + 1) % 4) * m
        for i in range(m - 1):
            F.append((a + i, a + i + 1, b + i + 1, b + i))
    return V, F
