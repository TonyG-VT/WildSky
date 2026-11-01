"""Yawn (gearling.02), the sleepy copper kettle in a wool nightcap: the parts of its build the kit's spec fields
don't cover. tools/art/gearling_kit.py loads this file for art/3d/gearlings/specs/yawn.json and calls its hooks;
it is not run on its own.

after_tripo(kit, ctx)
  1. Material pass. The low model's metal-rough bake puts metal about 0.72 on the wool nightcap (it reads grey)
     and roughness 0.73-0.84 on the copper (it reads as matte clay). Every texel of the metallic-roughness map is
     rewritten from its base colour: copper (warm, saturated) gets metal 1 and satin roughness about 0.40, keeping
     half of the bake's variation (the soft hand-polished wear); wool (cream, low saturation) gets metal 0 and
     keeps its matte roughness. A short ramp between the two keeps the cap's brim soft. It works on the 1024 px
     map the kit has already made, so the file keeps one texture set.
  2. Curved patches. The split leaves flat caps where Tripo's eyes, its key collar and its handle mounts were
     (yawn.patch_holes in the spec). A flat cap on a round kettle sits up to a few millimetres below the surface
     and is shaded flat, so it shows as a dent: round the shared eyes (the design: "smooth, with no holes,
     stitching or rims") and where the old key was (the key now sits in the middle of the back, as the design
     says). Each of those caps is rebuilt as a curved patch that carries on the surface round it: a smooth
     surface fitted to the rim, met exactly at the rim, smooth-shaded, with the rim's own normals along its edge.
     It keeps the cap's texel, so its colour matches the rim's.

build_handle(kit, ctx, name, part)
  3. The remade handle (the designs' variety note remakes Yawn's handle as a clean simple part). A bowed walnut
     grip in two brass ferrules, and from each ferrule a flat brass strap that bends down and runs to a brass
     mount on the nightcap's side, where its end lies on a rounded plate that covers Tripo's mount hole and is
     held by a domed pin, as in the reference image. The arch is taller than Tripo's, so Plum's bun can sit on
     the nightcap under the grip (the lead's ruling, in the spec's notes). It is one node, fixed to the body.

after_parts(kit, ctx)
  4. Checks: the straps' clearance from the cap, and the room under the grip above the carry spot (how big a
     bun fits there), logged and kept in ctx.meta.

Spec values this module reads: yawn.material_pass, yawn.patch_holes, yawn.carry_check and the handle part's
params. Lengths are kit centimetres (x = Yawn's left, y up, z forward, origin at the floor centre), at the
design's scale.
"""
import math

import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


# ------------------------------------------------------------------------------------------- material pass
def _smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _tripo_images(obj):
    """{role: image} of the Tripo material on obj: basecolor, metallic-roughness, normal."""
    out = {}
    for m in obj.data.materials:
        if m is None or m.get("kit_material") or not m.use_nodes:
            continue
        for node in m.node_tree.nodes:
            if node.type != "TEX_IMAGE" or node.image is None:
                continue
            for lk in node.outputs["Color"].links:
                to = lk.to_node
                if to.type == "BSDF_PRINCIPLED" and lk.to_socket.name == "Base Color":
                    out["basecolor"] = node.image
                elif to.type == "NORMAL_MAP":
                    out["normal"] = node.image
                elif to.type in ("SEPARATE_COLOR", "SEPRGB", "SEPARATE_RGB"):
                    out["metallic-roughness"] = node.image
    return out


def _check_mr_wiring(kit, obj):
    """The glTF metal-rough map: green feeds roughness, blue feeds metallic."""
    for m in obj.data.materials:
        if m is None or m.get("kit_material") or not m.use_nodes:
            continue
        bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        for sock, want in (("Roughness", "Green"), ("Metallic", "Blue")):
            links = bsdf.inputs[sock].links
            if not links or links[0].from_socket.name not in (want, want[0]):
                raise kit.SpecError(f"yawn material pass: {sock} isn't fed by the map's {want} channel")


def material_pass(kit, ctx):
    cfg = (ctx.spec.get("yawn") or {}).get("material_pass") or {}
    rough_cu = float(cfg.get("copper_roughness", 0.40))
    lo, hi = cfg.get("copper_roughness_range", [0.33, 0.48])
    keep = float(cfg.get("copper_variation_kept", 0.5))
    centre = float(cfg.get("bake_copper_roughness", 0.78))
    s0, s1 = cfg.get("saturation_ramp", [0.26, 0.40])
    obj = ctx.parts["body"]
    _check_mr_wiring(kit, obj)
    imgs = _tripo_images(obj)
    bc_img, mr_img = imgs.get("basecolor"), imgs.get("metallic-roughness")
    if bc_img is None or mr_img is None:
        ctx.problems.error("yawn material pass: the Tripo material has no base colour or metal-rough map")
        return
    if tuple(bc_img.size) != tuple(mr_img.size):
        ctx.problems.error(f"yawn material pass: base colour {tuple(bc_img.size)} and metal-rough "
                           f"{tuple(mr_img.size)} differ in size")
        return
    w, h = mr_img.size
    bc = np.empty(w * h * 4, dtype=np.float32)
    bc_img.pixels.foreach_get(bc)
    bc = bc.reshape(h, w, 4)[..., :3]           # the stored (sRGB) values of an 8-bit image
    mr = np.empty(w * h * 4, dtype=np.float32)
    mr_img.pixels.foreach_get(mr)
    mr = mr.reshape(h, w, 4)
    mx = bc.max(-1)
    mn = bc.min(-1)
    sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
    copper = _smoothstep(s0, s1, sat) * _smoothstep(0.03, 0.08, mx)
    rough0 = mr[..., 1].copy()
    metal0 = mr[..., 2].copy()
    rcu = np.clip(rough_cu + keep * (rough0 - centre), lo, hi)
    mr[..., 1] = copper * rcu + (1.0 - copper) * rough0
    mr[..., 2] = copper
    mr_img.pixels.foreach_set(mr.ravel())
    kit._repack_png(mr_img)
    cu, wo = copper > 0.5, copper <= 0.5
    kit.log(f"yawn material pass: copper texels {cu.mean():.0%} (metal {metal0[cu].mean():.2f} -> 1, rough "
            f"{rough0[cu].mean():.2f} -> {mr[..., 1][cu].mean():.2f}); wool texels {wo.mean():.0%} (metal "
            f"{metal0[wo].mean():.2f} -> {mr[..., 2][wo].mean():.2f}, rough {rough0[wo].mean():.2f} kept)")
    ctx.meta["material_pass"] = {
        "what": "metal-rough map rewritten from the base colour: copper metal 1, roughness about "
                f"{rough_cu} (share {keep} of the bake's variation kept); wool metal 0, its matte roughness kept",
        "copper_roughness": rough_cu, "saturation_ramp": [s0, s1]}


# ------------------------------------------------------------------------------------------- hole repair
def _flat_groups(bm):
    """Groups of connected flat (not smooth) faces: the caps the kit put over the split's holes."""
    flat = [f for f in bm.faces if not f.smooth]
    groups, seen = [], set()
    for f in flat:
        if f.index in seen:
            continue
        stack, g = [f], []
        seen.add(f.index)
        while stack:
            cf = stack.pop()
            g.append(cf)
            for e in cf.edges:
                for nb in e.link_faces:
                    if not nb.smooth and nb.index not in seen:
                        seen.add(nb.index)
                        stack.append(nb)
        groups.append(g)
    return groups


def _edge_loop(edges):
    """Order edges into one closed loop of verts, or None when they aren't one simple loop."""
    adj = {}
    for e in edges:
        a, b = e.verts
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)
    if not adj or any(len(v) != 2 for v in adj.values()):
        return None
    start = next(iter(adj))
    loop, prev, cur = [start], None, start
    while True:
        nb = adj[cur]
        nxt = nb[0] if nb[0] is not prev else nb[1]
        if nxt is start:
            break
        loop.append(nxt)
        prev, cur = cur, nxt
        if len(loop) > len(adj):
            return None
    return loop if len(loop) == len(adj) else None


def _boundary_loop(g):
    """The ordered outer loop of a disc of faces, or None when it isn't one simple loop."""
    gset = set(g)
    return _edge_loop([e for f in g for e in f.edges if sum(1 for lf in e.link_faces if lf in gset) == 1])


def _fit_quadric(S):
    """Least squares h = c0 + c1 u + c2 v + c3 u^2 + c4 uv + c5 v^2 over rows (u, v, h); drops outliers once."""
    def solve(rows):
        A = np.stack([np.ones(len(rows)), rows[:, 0], rows[:, 1], rows[:, 0] ** 2, rows[:, 0] * rows[:, 1],
                      rows[:, 1] ** 2], 1)
        c, *_ = np.linalg.lstsq(A, rows[:, 2], rcond=None)
        return c, A @ c - rows[:, 2]
    c, r = solve(S)
    lim = max(3.0 * float(np.median(np.abs(r))), 0.0004)
    keep = np.abs(r) < lim
    if keep.sum() >= 12 and keep.sum() < len(S):
        c, r = solve(S[keep])
    return c, float(np.sqrt(np.mean(r ** 2)))


def _fit_robust(S, rounds=6, k=2.5, floor=0.0005):
    """The same quadric, refitted while points further than k x rms are dropped (a nose or a brim in the ring).
    Returns (coefficients, rms of the kept points, kept mask)."""
    S = np.asarray(S, dtype=float)
    A = np.stack([np.ones(len(S)), S[:, 0], S[:, 1], S[:, 0] ** 2, S[:, 0] * S[:, 1], S[:, 1] ** 2], 1)
    keep = np.ones(len(S), dtype=bool)
    c = rms = None
    for _ in range(rounds):
        c, *_ = np.linalg.lstsq(A[keep], S[keep, 2], rcond=None)
        r = A @ c - S[:, 2]
        rms = float(np.sqrt(np.mean(r[keep] ** 2)))
        new = np.abs(r) < max(k * rms, floor)
        if new.sum() < 12 or np.array_equal(new, keep):
            break
        keep = new
    return c, rms, keep


def _q(c, u, v):
    return c[0] + c[1] * u + c[2] * v + c[3] * u * u + c[4] * u * v + c[5] * v * v


def _q_grad(c, u, v):
    return c[1] + 2 * c[3] * u + c[4] * v, c[2] + c[4] * u + 2 * c[5] * v


def _sampler(obj):
    """Base colour lookup (the stored values) of the Tripo material on obj: uv -> rgb."""
    img = _tripo_images(obj).get("basecolor")
    if img is None:
        return None
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[..., :3].copy()

    def at(uv):
        x = min(w - 1, max(0, int(uv[0] * w)))
        y = min(h - 1, max(0, int(uv[1] * h)))
        return px[y, x]
    return at


def _colour_class(rgb, dark):
    """'d' dark (a baked shadow), 'c' copper (warm, saturated) or 'w' wool (pale, grey)."""
    mx, mn = float(max(rgb)), float(min(rgb))
    if mx < dark:
        return "d"
    return "c" if (mx - mn) / mx > 0.33 else "w"


def _bary(x, a, b, c):
    v0, v1, v2 = b - a, c - a, x - a
    d00, d01, d11 = v0.dot(v0), v0.dot(v1), v1.dot(v1)
    d20, d21 = v2.dot(v0), v2.dot(v1)
    den = d00 * d11 - d01 * d01
    if abs(den) < 1e-30:
        return (1.0, 0.0, 0.0)
    wb = (d11 * d20 - d01 * d21) / den
    wc = (d00 * d21 - d01 * d20) / den
    return (1.0 - wb - wc, wb, wc)


def _uv_at(f, x, uvl):
    """The texture coordinate of point x on face f (its fan triangle that holds x best)."""
    ls = f.loops
    best = None
    for k in range(1, len(ls) - 1):
        tri = (ls[0], ls[k], ls[k + 1])
        w = _bary(x, *(lp.vert.co for lp in tri))
        if best is None or min(w) > best[0]:
            best = (min(w), w, tri)
    _, w, tri = best
    return (sum(wi * lp[uvl].uv.x for wi, lp in zip(w, tri)), sum(wi * lp[uvl].uv.y for wi, lp in zip(w, tri)))


def _poly_area_2d(pts):
    s = 0.0
    for i in range(len(pts)):
        x0, y0 = pts[i]
        x1, y1 = pts[(i + 1) % len(pts)]
        s += x0 * y1 - x1 * y0
    return 0.5 * s


def _atlas_occupancy(obj_faces_uv, size, tol_px=1.5):
    """Texels of a size x size atlas covered by any of the given UV triangles: centres within tol_px texels of one
    (about; 0 takes only the centres inside)."""
    occ = np.zeros((size, size), dtype=bool)
    for tri in obj_faces_uv:
        t = np.asarray(tri, dtype=float) * size
        x0, y0 = np.floor(t.min(0) - 1.0).astype(int)
        x1, y1 = np.ceil(t.max(0) + 1.0).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0)
        x1, y1 = min(x1, size - 1), min(y1, size - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        a, b, c = t
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            occ[y0:y1 + 1, x0:x1 + 1] |= True
            continue
        l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / d
        l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d
        l3 = 1.0 - l1 - l2
        # a texel counts when its centre is within about one texel of the triangle
        tol = tol_px / max(np.linalg.norm(b - a), np.linalg.norm(c - b), np.linalg.norm(a - c), 1e-6)
        inside = (l1 >= -tol) & (l2 >= -tol) & (l3 >= -tol)
        occ[y0:y1 + 1, x0:x1 + 1] |= inside
    return occ


def _box_sums(a, B):
    """Sums of a over every B x B window: out[y, x] is the window whose corner is (y, x)."""
    S = np.zeros((a.shape[0] + 1, a.shape[1] + 1))
    S[1:, 1:] = np.cumsum(np.cumsum(a, 0), 1)
    return S[B:, B:] - S[:-B, B:] - S[B:, :-B] + S[:-B, :-B]


def _resample(src, n):
    """Square image block src (h, w, c) resized to n x n: a light blur first when it shrinks, then bilinear."""
    a = src.astype(np.float64)
    f = a.shape[0] / float(n)
    if f > 1.25:
        k = np.array([0.25, 0.5, 0.25])
        a = (np.pad(a, ((1, 1), (0, 0), (0, 0)), mode="edge")[:-2] * k[0] + a * k[1]
             + np.pad(a, ((1, 1), (0, 0), (0, 0)), mode="edge")[2:] * k[2])
        a = (np.pad(a, ((0, 0), (1, 1), (0, 0)), mode="edge")[:, :-2] * k[0] + a * k[1]
             + np.pad(a, ((0, 0), (1, 1), (0, 0)), mode="edge")[:, 2:] * k[2])
    x = (np.arange(n) + 0.5) * f - 0.5
    i0 = np.clip(np.floor(x).astype(int), 0, a.shape[0] - 1)
    i1 = np.clip(i0 + 1, 0, a.shape[0] - 1)
    t = np.clip(x - np.floor(x), 0.0, 1.0)
    rows = a[i0] * (1 - t)[:, None, None] + a[i1] * t[:, None, None]
    out = rows[:, i0] * (1 - t)[None, :, None] + rows[:, i1] * t[None, :, None]
    return out.astype(np.float32)


def _blur(a, sigma):
    """Separable Gaussian blur of an (h, w) or (h, w, c) array, the edges clamped."""
    r = max(1, int(math.ceil(3.0 * sigma)))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / float(sigma)) ** 2)
    k /= k.sum()
    out = np.asarray(a, dtype=np.float64)
    for ax in (0, 1):
        n = out.shape[ax]
        pw = [(0, 0)] * out.ndim
        pw[ax] = (r, r)
        p = np.pad(out, pw, mode="edge")
        acc = np.zeros_like(out)
        for i, wt in enumerate(k):
            sl = [slice(None)] * out.ndim
            sl[ax] = slice(i, i + n)
            acc += wt * p[tuple(sl)]
        out = acc
    return out


def _blur_masked(a, m, sigma):
    """The Gaussian mean of a over the texels where m is set (a normalised convolution), at every texel."""
    mf = m.astype(np.float64)
    den = np.maximum(_blur(mf, sigma), 1e-9)
    if a.ndim == 3:
        return _blur(a * mf[..., None], sigma) / den[..., None]
    return _blur(a * mf, sigma) / den


def _erode(m, r):
    """m with every texel within r texels (a square) of an unset one cleared."""
    B = 2 * r + 1
    return _box_sums(np.pad(m.astype(np.float64), r), B) >= B * B - 0.5


def _tri_raster(tri_px, W, H, margin=0.0):
    """Texels of a W x H atlas whose centres lie in a triangle given in texel units, with their barycentric
    weights. margin also takes centres up to that many texels outside it, their weights clamped onto it.
    Returns (ys, xs, weights (n, 3), inside)."""
    t = np.asarray(tri_px, dtype=float)
    empty = (np.zeros(0, dtype=int), np.zeros(0, dtype=int), np.zeros((0, 3)), np.zeros(0, dtype=bool))
    lo = np.floor(t.min(0) - margin - 0.5).astype(int)
    hi = np.ceil(t.max(0) + margin + 0.5).astype(int)
    x0, y0 = max(int(lo[0]), 0), max(int(lo[1]), 0)
    x1, y1 = min(int(hi[0]), W - 1), min(int(hi[1]), H - 1)
    if x1 < x0 or y1 < y0:
        return empty
    a, b, c = t
    d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(d) < 1e-12:
        return empty
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
    xs, ys = xs.ravel(), ys.ravel()
    px, py = xs + 0.5, ys + 0.5
    l1 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / d
    l2 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / d
    L = np.stack([l1, l2, 1.0 - l1 - l2], 1)
    inside = (L >= 0.0).all(1)
    if margin > 0:
        # a weight of -m/h is m texels outside the edge facing that corner (h: the corner's height over it)
        edges = np.array([np.linalg.norm(b - c), np.linalg.norm(c - a), np.linalg.norm(a - b)])
        tol = margin * edges / abs(d)
        keep = (L >= -tol[None, :]).all(1)
    else:
        keep = inside
    L = np.clip(L[keep], 0.0, None)
    L /= np.maximum(L.sum(1, keepdims=True), 1e-12)
    return ys[keep], xs[keep], L, inside[keep]


def _texels_of(tris, W, H, margin=0.0):
    """The texels of a list of triangles given as (world positions (3, 3), uvs (3, 2), face normal, corner
    normals (3, 3)), each once (a texel inside a triangle wins over one in another's margin): arrays ys, xs, world
    positions (n, 3), inside, the index of the triangle each came from, and its shading normal (the corner
    normals blended)."""
    parts = []
    for ti, tr in enumerate(tris):
        ys, xs, L, ins = _tri_raster(np.asarray(tr[1]) * (W, H), W, H, margin)
        if len(ys):
            nc = L @ np.asarray(tr[3]) if len(tr) > 3 else np.zeros((len(ys), 3))
            parts.append((ys, xs, L @ np.asarray(tr[0]), ins, np.full(len(ys), ti), nc))
    if not parts:
        z = np.zeros(0, dtype=int)
        return z, z, np.zeros((0, 3)), np.zeros(0, dtype=bool), z, np.zeros((0, 3))
    ys, xs, X, ins, ti, NC = (np.concatenate([p[k] for p in parts]) for k in range(6))
    key = ys.astype(np.int64) * W + xs
    order = np.lexsort((~ins, key))
    first = np.ones(len(order), dtype=bool)
    first[1:] = key[order][1:] != key[order][:-1]
    sel = order[first]
    NC = NC[sel]
    NC /= np.maximum(np.linalg.norm(NC, axis=1, keepdims=True), 1e-12)
    return ys[sel], xs[sel], X[sel], ins[sel], ti[sel], NC


def _tri_frames(tris):
    """The tangent frame a normal map is read in on each of a list of (positions (3, 3), uvs (3, 2), face normal)
    triangles: unit tangent (along u), bitangent (along v, with the uv map's handedness) and normal, as arrays."""
    P = np.array([t[0] for t in tris], dtype=float)
    Q = np.array([t[1] for t in tris], dtype=float)
    N = np.array([t[2] for t in tris], dtype=float)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-18)
    e1, e2 = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]
    d1, d2 = Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    r = np.where(np.abs(det) > 1e-18, 1.0 / np.where(np.abs(det) > 1e-18, det, 1.0), 0.0)
    T = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) * r[:, None]
    Bt = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) * r[:, None]
    T = T - N * (T * N).sum(1, keepdims=True)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-18)
    sgn = np.sign((np.cross(N, T) * Bt).sum(1))
    sgn[sgn == 0] = 1.0
    return T, np.cross(N, T) * sgn[:, None], N


def _polyline_nearest(X, Pts):
    """For each row of X (n, 3): distance to the closed polyline through Pts (m, 3), the nearest segment's index
    and the parameter along it."""
    A = np.asarray(Pts, dtype=float)
    B = np.roll(A, -1, axis=0)
    AB = B - A
    AX = X[:, None, :] - A[None, :, :]
    t = np.clip((AX * AB[None]).sum(-1) / np.maximum((AB * AB).sum(-1), 1e-18)[None], 0.0, 1.0)
    d = np.linalg.norm(AX - t[..., None] * AB[None], axis=-1)
    j = np.argmin(d, axis=1)
    r = np.arange(len(X))
    return d[r, j], j, t[r, j]


def _robust_std(a):
    """Per-column spread that ignores outliers (1.4826 x the median absolute deviation)."""
    a = np.asarray(a, dtype=float)
    if len(a) < 8:
        return np.zeros(a.shape[1:])
    return 1.4826 * np.median(np.abs(a - np.median(a, 0)), 0)


def _dilate(vals, have, rounds=400):
    """Fill the texels of vals (h, w, c) that lack a value (have False) from their neighbours, outward."""
    vals, have = vals.copy(), have.copy()
    h, w = have.shape
    for _ in range(rounds):
        if have.all():
            break
        vp = np.pad(vals * have[..., None], ((1, 1), (1, 1), (0, 0)))
        hp = np.pad(have.astype(np.float64), 1)
        acc = np.zeros_like(vals)
        cnt = np.zeros((h, w))
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                acc += vp[1 + dy:1 + dy + h, 1 + dx:1 + dx + w]
                cnt += hp[1 + dy:1 + dy + h, 1 + dx:1 + dx + w]
        new = (~have) & (cnt > 0)
        vals[new] = acc[new] / cnt[new][:, None]
        have |= new
    return vals


def _rim_fill_in(T, ok):
    """Values along a closed rim: the points without one (ok False) take a linear blend of the nearest points
    with one on either side, by index."""
    T = T.copy()
    m = len(T)
    idx = np.nonzero(ok)[0]
    if len(idx) == 0:
        return None
    for i in range(m):
        if ok[i]:
            continue
        nxt = min(idx, key=lambda j: (j - i) % m)
        prv = min(idx, key=lambda j: (i - j) % m)
        a, b = (i - prv) % m, (nxt - i) % m
        T[i] = T[prv] if a + b == 0 else (T[prv] * b + T[nxt] * a) / (a + b)
    return T


def _harmonic(verts, edges, fixed):
    """Values on a little mesh: the given ones fixed ({index: vector}), every other the mean of its neighbours."""
    nb = [[] for _ in range(verts)]
    for a, b in edges:
        nb[a].append(b)
        nb[b].append(a)
    first = next(iter(fixed.values()))
    mean = np.mean(np.array(list(fixed.values())), axis=0)
    val = [fixed.get(i, mean).astype(np.float64) if i in fixed else mean.copy() for i in range(verts)]
    free = [i for i in range(verts) if i not in fixed and nb[i]]
    for _ in range(500):
        for i in free:
            val[i] = sum((val[j] for j in nb[i]), np.zeros_like(first, dtype=np.float64)) / len(nb[i])
    return np.array(val)


def _fill_textures(kit, ctx, o, bm, uvl, ftag, vtag, fills, dark):
    """Texture the fills and mend the copper round them, in the base colour, metal-rough and normal maps alike.

    For each fill:
      - the copper round it is read texel by texel through its faces (where each texel sits on the kettle, how
        far it is from the rim, which way its normal map tilts in the world): the grain beyond the old socket's
        lip (the texture less its blur, robust spread), and at each rim point the tone of the copper just beyond
        the lip (band_cm to band_cm + far_cm from the rim): colour, roughness and the normal map's broad tilt;
      - the fill gets a square of its own in a free spot of the atlas. Its texture is the rim points' tones
        carried smoothly across it (a harmonic blend over its triangles, the tilt turned into the fill's own
        tangent frame) plus the copper's own grain, taken from the cleanest matching copper square (high-passed,
        so no baked light or curl comes with it; averaged with itself turned a quarter, so it has no streaks;
        mirrored out, shrunk to the fill's texel size and scaled to the grain round the hole);
      - within band_cm of the rim the copper round the fill fades from that tone (with the lip's curl and baked
        shading gone) and its own grain at the rim to its own texture at band_cm. The wool is left alone.
    Returns ({fill name: report or the reason it failed}, None) or (None, reason)."""
    cfg = (ctx.spec.get("yawn") or {}).get("fill_texture") or {}
    CM = kit.CM
    band = float(cfg.get("band_cm", 1.0)) * CM
    far = float(cfg.get("far_cm", 1.0)) * CM
    sig = float(cfg.get("lowpass_px", 8))
    sig_g = float(cfg.get("grain_lowpass_px", 16))
    clean = max(float(cfg.get("clean_cm", 1.8)) * CM, band)
    g_lo, g_hi = (float(v) for v in cfg.get("grain_scale", [0.5, 4.0]))
    gn_lo, gn_hi = (float(v) for v in cfg.get("grain_scale_normal", [0.3, 1.0]))
    imgs = _tripo_images(o)
    roles = ("basecolor", "metallic-roughness", "normal")
    ims = [imgs.get(r) for r in roles]
    if any(im is None for im in ims):
        return None, "the Tripo material lacks a base colour, metal-rough or normal map"
    W, H = ims[0].size
    if W != H or any(tuple(im.size) != (W, H) for im in ims):
        return None, "the maps differ in size"
    arr = []
    for im in ims:
        a = np.empty(W * H * 4, dtype=np.float32)
        im.pixels.foreach_get(a)
        arr.append(a.reshape(H, W, 4).astype(np.float64))
    bc, mr, nm = arr
    # F: the channels worked on (base colour rgb, roughness, normal x and y)
    F = np.concatenate([bc[..., :3], mr[..., 1:2], nm[..., :2] * 2.0 - 1.0], axis=-1)
    fill_set = {f for f in bm.faces if f[ftag] > 0}
    tris = []
    mats = {m for m in o.data.materials if m is not None and not m.get("kit_material")}
    for f in bm.faces:
        if f in fill_set:
            continue
        uvs = [lp[uvl].uv for lp in f.loops]
        for k in range(1, len(uvs) - 1):
            tris.append(((uvs[0].x, uvs[0].y), (uvs[k].x, uvs[k].y), (uvs[k + 1].x, uvs[k + 1].y)))
    for p in ctx.parts.values():
        if p is o or p.type != "MESH" or not ({m for m in p.data.materials if m is not None} & mats):
            continue
        ul = p.data.uv_layers.active
        if ul is None:
            continue
        p.data.calc_loop_triangles()
        for lt in p.data.loop_triangles:
            tris.append(tuple((ul.data[li].uv.x, ul.data[li].uv.y) for li in lt.loops))
    occ = _atlas_occupancy(tris, W)
    occ_strict = _atlas_occupancy(tris, W, tol_px=0.0)
    rgb = bc[..., :3]
    mx, mn = rgb.max(-1), rgb.min(-1)
    sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
    copper = occ & (mx >= dark) & (sat > 0.33)
    wool = occ & (mx >= dark) & (sat <= 0.33) & (mx >= float(cfg.get("wool_min_value", 0.40)))
    darkpx = occ & ~copper & ~wool                 # baked shadow: very dark, or dark and grey
    copper_in = _erode(copper, 2)
    low = _blur_masked(F, copper, sig)
    hp = F - low                                   # the fine grain (and lines), for the band
    low_g = _blur_masked(F, copper, sig_g)
    hpg = F - low_g                                # the grain with the copper's mid-scale dents, for the fills
    lum = hpg[..., :3].mean(-1)
    nrm2 = 0.5 * (hpg[..., 4] ** 2 + hpg[..., 5] ** 2)
    reports = {}
    pad, gap = 4, 2
    jobs = []
    for x in fills:
        ff = [f for f in bm.faces if f[ftag] == x["pi"]]
        if not ff:
            continue
        verts = list({v for f in ff for v in f.verts})
        uv_of = {v: x["frame"](v.co)[:2] for v in verts}
        us = np.array([uv_of[v][0] for v in verts])
        vs = np.array([uv_of[v][1] for v in verts])
        ext = max(us.max() - us.min(), vs.max() - vs.min()) / 2.0
        dens = x["density"] or 1.0
        jobs.append({"x": x, "ff": ff, "verts": verts, "uv_of": uv_of, "u0": (us.min() + us.max()) / 2.0,
                     "v0": (vs.min() + vs.max()) / 2.0, "ext": ext, "dens": dens,
                     "want": int(min(160, math.ceil(2.0 * ext * dens * W) + 2))})
    # the shading normal at each rim point as the render will have it (_patch_normals: every face round it)
    def pkey(pt):
        return tuple(int(round(float(c) * 1e6)) for c in pt)

    bm.normal_update()
    rimN = {pkey(pt): np.zeros(3) for x in fills for pt in x["rim_pts"]}
    for v in bm.verts:
        k = pkey(v.co)
        if k in rimN:
            for f in v.link_faces:
                rimN[k] += np.array(tuple(f.normal)) * f.calc_area()
    for k, n in rimN.items():
        ln = np.linalg.norm(n)
        rimN[k] = n / ln if ln > 0 else None

    def unit(a):
        return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)

    def qnormals(x, X):
        """The fitted surface's normal (the shape the fill takes) at world points X (n, 3)."""
        D = X - x["C"]
        u, v = D @ x["U"], D @ x["V"]
        gu, gv = _q_grad(x["cq"], u, v)
        return unit(-gu[:, None] * x["U"] + -gv[:, None] * x["V"] + x["N"][None, :])

    tilt_cap = math.sin(math.radians(float(cfg.get("tilt_cap_deg", 15.0))))
    # the copper round each fill, texel by texel
    for j in jobs:
        x = j["x"]
        rim = np.asarray(x["rim_pts"])
        m = len(rim)
        ring = []
        for tr in x["ring_tris"]:
            cn = np.array(tr[3], dtype=float)
            for c in range(3):
                n = rimN.get(pkey(tr[0][c]))
                if n is not None:
                    cn[c] = n
            ring.append((tr[0], tr[1], tr[2], cn))
        ys, xs, X, ins, ti, NC = _texels_of(ring, W, H, margin=1.0)
        if not len(ys):
            continue
        Tf, Bf, Nf = _tri_frames(ring)
        # the render's tangent frame at each texel: the uv map's tangent and bitangent squared to the shading normal
        Tt = unit(Tf[ti] - NC * (Tf[ti] * NC).sum(1, keepdims=True))
        Bt = unit(Bf[ti] - NC * (Bf[ti] * NC).sum(1, keepdims=True) - Tt * (Bf[ti] * Tt).sum(1, keepdims=True))
        d, seg, t = _polyline_nearest(X, rim)
        is_cu, is_dk = copper[ys, xs], darkpx[ys, xs]
        Fr = F[ys, xs]
        # the copper's look in the light: its final shading normal (shading normal turned by the normal map),
        # measured against the fitted surface's normal (the fill's shape), as a tilt in the world
        nz = np.sqrt(np.maximum(1.0 - Fr[:, 4] ** 2 - Fr[:, 5] ** 2, 0.0))
        nfin = unit(Fr[:, 4:5] * Tt + Fr[:, 5:6] * Bt + nz[:, None] * NC)
        Nref = qnormals(x, X)
        # texels whose surface turns away from the fitted one (the copper under the brim) aren't measured
        facing = (NC * Nref).sum(1) > math.cos(math.radians(25.0))
        tilt = nfin - Nref * (nfin * Nref).sum(1, keepdims=True)
        G = np.concatenate([Fr[:, :4], tilt], 1)
        stats_m = ins & (is_cu | is_dk) & (d >= band) & (d < band + far) & facing
        T = np.zeros((m, 7))
        ok = np.zeros(m, dtype=bool)
        Xs, Gs = X[stats_m], G[stats_m]
        for i in range(m):
            dd = np.linalg.norm(Xs - rim[i], axis=1)
            wgt = np.exp(-0.5 * (dd / (1.0 * CM)) ** 2) * (dd < 2.5 * CM)
            if wgt.sum() >= 25.0:
                T[i] = (Gs * wgt[:, None]).sum(0) / wgt.sum()
                ok[i] = True
        Tfill = _rim_fill_in(T, ok)
        if Tfill is None:
            base = np.median(G[ins & is_cu], 0) if (ins & is_cu).any() else np.array([0.62, 0.39, 0.25, 0.42, 0, 0, 0])
            Tfill = np.repeat(base[None], m, 0)
        tl = np.linalg.norm(Tfill[:, 4:7], axis=1, keepdims=True)
        Tfill[:, 4:7] *= np.minimum(1.0, tilt_cap / np.maximum(tl, 1e-9))
        grain_m = ins & copper_in[ys, xs] & (d >= band) & (d < band + far) & facing
        if grain_m.sum() < 50:
            grain_m = ins & copper_in[ys, xs] & (d < band + far)

        def spread(hh):
            if len(hh) < 8:
                return np.array([0.015, 0.006, 0.02, 0.02])
            s4 = _robust_std(np.stack([hh[:, :3].mean(1), hh[:, 3], hh[:, 4], hh[:, 5]], 1))
            return np.array([s4[0], s4[1], 0.5 * (s4[2] + s4[3]), 0.5 * (s4[2] + s4[3])])
        gs = spread(hpg[ys, xs][grain_m])
        gs_fine = spread(hp[ys, xs][grain_m])
        cu_ring = ins & is_cu & (d < band + far)
        own = ins | ~occ_strict[ys, xs]          # margin texels (the island's gutter) only where no island lies
        bm_ = own & (is_cu | is_dk) & (d < clean)
        j.update({"rim": rim, "T": Tfill, "ok": int(ok.sum()), "grain": gs, "grain_fine": gs_fine,
                  "mrR": float(np.median(mr[ys, xs][cu_ring][:, 0])) if cu_ring.any() else 1.0,
                  "mrB": float(np.median(mr[ys, xs][cu_ring][:, 2])) if cu_ring.any() else 1.0,
                  "band": (ys[bm_], xs[bm_], d[bm_], seg[bm_], t[bm_], is_dk[bm_], Tt[bm_], Bt[bm_],
                           _smoothstep(math.cos(math.radians(40.0)), math.cos(math.radians(20.0)),
                                       (NC[bm_] * Nref[bm_]).sum(1)),
                           Nref[bm_]),
                  "tilt_far_deg": round(math.degrees(math.asin(min(1.0, float(np.linalg.norm(Tfill[:, 4:7], axis=1).mean())))), 1)})
    # a square of the atlas for each fill, the biggest first
    occf = occ.astype(np.float64)
    for j in sorted(jobs, key=lambda j: -j["want"]):
        x = j["x"]
        if "T" not in j:
            reports[x["name"]] = "no copper texels round it"
            continue
        placed = None
        for core in sorted({j["want"], 160, 144, 128, 112, 104, 96, 88, 80, 72, 64, 56, 48, 40}, reverse=True):
            if core > j["want"]:
                continue
            Bs = core + 2 * pad
            Bf = Bs + 2 * gap
            if Bf >= W:
                continue
            free = _box_sums(occf, Bf) == 0
            if not free.any():
                continue
            fy, fx = np.nonzero(free)
            if len(fy) > 4000:
                sel = np.linspace(0, len(fy) - 1, 4000).astype(int)
                fy, fx = fy[sel], fx[sel]
            Mg = min(16, (W - Bf) // 2)
            occm = _box_sums(np.pad(occf, Mg), Bf + 2 * Mg)
            k = int(np.argmin(occm[fy, fx]))
            placed = (int(fy[k]) + gap, int(fx[k]) + gap, core, Bs)
            occf[int(fy[k]):int(fy[k]) + Bf, int(fx[k]):int(fx[k]) + Bf] = 1.0
            break
        if placed is None:
            reports[x["name"]] = "no free square in the atlas"
            continue
        dy, dx, core, Bs = placed
        k_uv = min(j["dens"], (core / 2.0 - 0.5) / W / max(j["ext"], 1e-6))
        ratio = k_uv / j["dens"]
        Bsrc = int(math.ceil(Bs / ratio))
        cu_c, cv_c = (dx + Bs / 2.0) / W, (dy + Bs / 2.0) / H
        for f in j["ff"]:
            f.material_index = x["mat"]
            for lp in f.loops:
                u, vv = j["uv_of"][lp.vert]
                lp[uvl].uv = (cu_c + (u - j["u0"]) * k_uv, cv_c + (vv - j["v0"]) * k_uv)
        # the grain: the clean copper square whose grain is nearest the ring's
        S0, good = None, None
        for S0 in range(min(Bsrc, W // 2), 23, -8):
            good = _box_sums(copper_in.astype(np.float64), S0) >= S0 * S0 - 0.5
            if good.any():
                break
        if good is None or not good.any():
            reports[x["name"]] = "no clean copper square to take grain from"
            continue
        gy, gx = np.nonzero(good)
        if len(gy) > 20000:
            sel = np.linspace(0, len(gy) - 1, 20000).astype(int)
            gy, gx = gy[sel], gx[sel]
        nsq = float(S0 * S0)
        m1 = _box_sums(lum, S0)[gy, gx] / nsq
        sd_c = np.sqrt(np.maximum(_box_sums(lum ** 2, S0)[gy, gx] / nsq - m1 ** 2, 1e-12))
        sd_n = np.sqrt(np.maximum(_box_sums(nrm2, S0)[gy, gx] / nsq, 1e-12))
        lowvar = sum(np.sqrt(np.maximum(_box_sums(low[..., c] ** 2, S0)[gy, gx] / nsq
                                        - (_box_sums(low[..., c], S0)[gy, gx] / nsq) ** 2, 0.0)) for c in (4, 5))
        score = (np.abs(np.log(sd_c / max(j["grain"][0], 1e-4))) + np.abs(np.log(sd_n / max(j["grain"][2], 1e-4)))
                 + 4.0 * lowvar)
        q = int(np.argmin(score))
        sy, sx = int(gy[q]), int(gx[q])
        blk = hpg[sy:sy + S0, sx:sx + S0].copy()
        while blk.shape[0] < Bsrc:              # mirrored copies meet without a seam (the normal's x or y turns)
            flip = blk[::-1].copy()
            flip[..., 5] *= -1.0
            blk = np.concatenate([blk, flip], 0)
            flip = blk[:, ::-1].copy()
            flip[..., 4] *= -1.0
            blk = np.concatenate([blk, flip], 1)
        blk = blk[:Bsrc, :Bsrc]
        blk = blk if Bsrc == Bs else _resample(blk, Bs).astype(np.float64)
        bs = _robust_std(np.stack([blk[..., :3].mean(-1).ravel(), blk[..., 3].ravel(), blk[..., 4].ravel(),
                                   blk[..., 5].ravel()], 1))
        bs = np.maximum(bs, 1e-5)
        s = np.clip(j["grain"] / bs, [g_lo, g_lo, gn_lo, gn_lo], [g_hi, g_hi, gn_hi, gn_hi])
        lim = 3.0 * bs
        blk[..., :3] = np.clip(blk[..., :3], -lim[0], lim[0]) * s[0]
        blk[..., 3] = np.clip(blk[..., 3], -lim[1], lim[1]) * s[1]
        blk[..., 4] = np.clip(blk[..., 4], -lim[2], lim[2]) * s[2]
        blk[..., 5] = np.clip(blk[..., 5], -lim[3], lim[3]) * s[3]
        # the tone: the rim points' tones carried across the fill's triangles
        vidx = {v: i for i, v in enumerate(j["verts"])}
        fixed = {}
        rim = j["rim"]
        for v in j["verts"]:
            if v[vtag] == 1:
                dd = np.linalg.norm(rim - np.array(v.co), axis=1)
                i = int(np.argmin(dd))
                if dd[i] < 1e-5:
                    fixed[vidx[v]] = j["T"][i]
        edges = {tuple(sorted((vidx[e.verts[0]], vidx[e.verts[1]]))) for f in j["ff"] for e in f.edges}
        tone_v = _harmonic(len(j["verts"]), edges, fixed) if fixed else \
            np.repeat(np.mean(j["T"], 0)[None], len(j["verts"]), 0)
        tone = np.zeros((Bs, Bs, 7))
        have = np.zeros((Bs, Bs), dtype=bool)
        for f in j["ff"]:
            lps = list(f.loops)
            tri = [(lp[uvl].uv.x * W - dx, lp[uvl].uv.y * H - dy) for lp in lps]
            ys, xs, L, _ = _tri_raster(tri, Bs, Bs, margin=1.0)
            if not len(ys):
                continue
            tone[ys, xs] = L @ tone_v[[vidx[lp.vert] for lp in lps]]
            have[ys, xs] = True
        tone = _dilate(tone, have)
        # the normal: the carried tilt on the fitted surface, in the fill's own tangent frame at each texel
        pxs = (np.arange(Bs) + dx + 0.5) / W
        pys = (np.arange(Bs) + dy + 0.5) / H
        gu_, gv_ = np.meshgrid(j["u0"] + (pxs - cu_c) / k_uv, j["v0"] + (pys - cv_c) / k_uv)
        Xb = (x["C"][None, None, :] + gu_[..., None] * x["U"] + gv_[..., None] * x["V"]).reshape(-1, 3)
        Nb = qnormals(x, Xb)
        Tb = unit(x["U"][None, :] - Nb * (Nb @ x["U"])[:, None])
        Bb = unit(x["V"][None, :] - Nb * (Nb @ x["V"])[:, None] - Tb * (Tb @ x["V"])[:, None])
        aim = unit(Nb + tone[..., 4:7].reshape(-1, 3))
        out_bc = np.clip(tone[..., :3] + blk[..., :3], 0.0, 1.0)
        out_r = np.clip(tone[..., 3] + blk[..., 3], 0.05, 1.0)
        nx = (aim * Tb).sum(1).reshape(Bs, Bs) + blk[..., 4]
        ny = (aim * Bb).sum(1).reshape(Bs, Bs) + blk[..., 5]
        nz = np.sqrt(np.maximum(1.0 - nx * nx - ny * ny, 0.04))
        bc[dy:dy + Bs, dx:dx + Bs, :3] = out_bc
        bc[dy:dy + Bs, dx:dx + Bs, 3] = 1.0
        mr[dy:dy + Bs, dx:dx + Bs, 0] = j["mrR"]
        mr[dy:dy + Bs, dx:dx + Bs, 1] = out_r
        mr[dy:dy + Bs, dx:dx + Bs, 2] = j["mrB"]
        nm[dy:dy + Bs, dx:dx + Bs, 0] = nx * 0.5 + 0.5
        nm[dy:dy + Bs, dx:dx + Bs, 1] = ny * 0.5 + 0.5
        nm[dy:dy + Bs, dx:dx + Bs, 2] = nz * 0.5 + 0.5
        nm[dy:dy + Bs, dx:dx + Bs, 3] = 1.0
        reports[x["name"]] = {
            "square_px": core, "at_px": [dx + pad, dy + pad], "texel_size_vs_kettle": round(1.0 / ratio, 2),
            "grain_from_px": [sx, sy], "grain_square_px": S0, "grain_scale": [round(float(v), 2) for v in s],
            "ring_grain": [round(float(v), 4) for v in j["grain"]],
            "rim_points_with_a_tone": f"{j['ok']} of {len(rim)}",
            "tone_rgb_rough": [round(float(v), 3) for v in np.mean(j["T"], 0)[:4]],
            "ring_tilt_deg": j["tilt_far_deg"]}
    # the band round each fill: from the rim's tone (no lip) and grain to the copper's own texture at band_cm
    for j in jobs:
        if "T" not in j or not isinstance(reports.get(j["x"]["name"]), dict):
            continue
        ys, xs, d, seg, t, is_dk, Tt, Bt, s_face, Nref = j["band"]
        if not len(ys):
            continue
        T = j["T"]
        m = len(T)
        tone = T[seg] * (1.0 - t)[:, None] + T[(seg + 1) % m] * t[:, None]
        w = 1.0 - (1.0 - _smoothstep(0.0, band, d)) * s_face     # surfaces turned away keep their own
        g = j["grain_fine"]
        h = hp[ys, xs].copy()
        for c, gi in ((0, 0), (1, 0), (2, 0), (3, 1), (4, 2), (5, 3)):
            h[:, c] = np.clip(h[:, c], -2.5 * g[gi], 2.5 * g[gi])
        h[is_dk, :4] = 0.0                        # a shadow texel has no copper grain to keep
        orig = F[ys, xs]
        # beyond the band, out to clean_cm: the copper's own texture with its lines and edges clipped to its grain
        lowb = low[ys, xs]
        cl = ((1.0 - _smoothstep(band, clean, d)) * s_face)[:, None]
        orig = orig + cl * ((lowb + h) - orig)
        aim = unit(Nref + tone[:, 4:7])
        aim_n = np.stack([(aim * Tt).sum(1), (aim * Bt).sum(1)], 1)
        new_c = (1.0 - w)[:, None] * (tone[:, :3] + h[:, :3]) + w[:, None] * orig[:, :3]
        new_r = (1.0 - w) * (tone[:, 3] + h[:, 3]) + w * orig[:, 3]
        new_n = (1.0 - w)[:, None] * (aim_n + h[:, 4:6]) + w[:, None] * orig[:, 4:6]
        nz = np.sqrt(np.maximum(1.0 - (new_n ** 2).sum(1), 0.04))
        bc[ys, xs, :3] = np.clip(new_c, 0.0, 1.0)
        mr[ys, xs, 1] = np.clip(new_r, 0.05, 1.0)
        mr[ys, xs, 2] = np.where(is_dk, j["mrB"], mr[ys, xs, 2])
        nm[ys, xs, 0] = new_n[:, 0] * 0.5 + 0.5
        nm[ys, xs, 1] = new_n[:, 1] * 0.5 + 0.5
        nm[ys, xs, 2] = nz * 0.5 + 0.5
        reports[j["x"]["name"]]["band_texels_mended"] = int(len(ys))
    for im, a in zip(ims, (bc, mr, nm)):
        im.pixels.foreach_set(a.astype(np.float32).ravel())
        kit._repack_png(im)
    return reports, None


def _ear_clip(pts):
    """Triangles (index triples, counter-clockwise) of a simple counter-clockwise polygon in the plane."""
    idx = list(range(len(pts)))

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    def inside(p, a, b, c):
        return cross(a, b, p) >= -1e-12 and cross(b, c, p) >= -1e-12 and cross(c, a, p) >= -1e-12

    out = []
    guard = 0
    while len(idx) > 3 and guard < 10000:
        guard += 1
        best = None
        m = len(idx)
        for k in range(m):
            i0, i1, i2 = idx[k - 1], idx[k], idx[(k + 1) % m]
            a, b, c = pts[i0], pts[i1], pts[i2]
            cr = cross(a, b, c)
            if cr <= 1e-14:
                continue
            if any(inside(pts[j], a, b, c) for j in idx if j not in (i0, i1, i2)):
                continue
            # the ear whose smallest angle is largest: rounder triangles
            la, lb, lc = math.dist(b, c), math.dist(a, c), math.dist(a, b)
            q = cr / max(la * la + lb * lb + lc * lc, 1e-18)
            if best is None or q > best[0]:
                best = (q, k)
        if best is None:                      # not simple after all: cut the most convex corner
            m = len(idx)
            k = max(range(m), key=lambda k: cross(pts[idx[k - 1]], pts[idx[k]], pts[idx[(k + 1) % m]]))
        else:
            k = best[1]
        m = len(idx)
        out.append((idx[k - 1], idx[k], idx[(k + 1) % m]))
        idx.pop(k)
    if len(idx) == 3:
        out.append(tuple(idx))
    return out


def repair_holes(kit, ctx):
    """Close the holes the spec names (yawn.patch_holes) so the kettle reads smooth where Tripo's eyes and key
    collar were.

    Tripo modelled each old eye in a socket: the copper curls in at a lip round the hole and runs down a wall to
    where the split cut it, and the texture there is painted with the socket's shadow. For each hole:
      - the copper round it (rays onto a ring beyond the socket, copper hits only, the nose or the brim dropped
        as outliers) is fitted with a smooth quadric surface: the kettle's own curve there;
      - the socket is the faces near the hole that sit below that surface, turn away from it (the lip and the
        wall) or carry the dark baked shadow, flooded out from the hole; the wool brim stays. Tripo's mesh is
        split along its texture seams, so faces are joined by position;
      - those faces and the kit's flat cap go, and the hole is filled: one polygon on the remaining rim, cut into
        triangles, refined to about edge_cm, relaxed, and lifted onto the fitted surface, plus the rim's own
        offset from it eased smoothly inward, so the fill meets the rim exactly (welded to it) with no step;
      - the fill's texture is a square of clean copper grain copied into a free spot of the same atlas (base
        colour, metal-rough and normal maps alike) and mapped at about the kettle's own texel size, so the worn
        copper carries on instead of a flat colour;
      - normals: each rim point gets the average of all the faces round it, the fill its own smooth ones."""
    holes = (ctx.spec.get("yawn") or {}).get("patch_holes") or []
    if not holes:
        return
    by_part = {}
    for hdef in holes:
        by_part.setdefault(hdef.get("part", "body"), []).append(hdef)
    report = {}
    CM = kit.CM
    up = Vector((0.0, 0.0, 1.0))
    for part, hdefs in by_part.items():
        o = ctx.parts.get(part)
        if o is None:
            ctx.problems.error(f"yawn holes: no part '{part}'")
            continue
        me = o.data
        if not np.allclose(np.array(o.matrix_world), np.eye(4), atol=1e-9):
            ctx.problems.error(f"yawn holes: part '{part}' isn't in world space yet")
            continue
        sample = _sampler(o)
        if sample is None:
            ctx.problems.error(f"yawn holes: part '{part}' has no base colour texture")
            continue
        cn0 = np.empty(len(me.loops) * 3)
        me.corner_normals.foreach_get("vector", cn0)
        cn0 = cn0.reshape(-1, 3)
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.verts.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        bm.normal_update()
        uvl = bm.loops.layers.uv.active
        cnl = bm.loops.layers.float_vector.new("yawn_cn")    # the stored (shading) normals, corner by corner
        for f, poly in zip(bm.faces, me.polygons):
            for k, lp in enumerate(f.loops):
                lp[cnl] = cn0[poly.loop_start + k]
        ftag = bm.faces.layers.int.new("yawn_patch")
        vtag = bm.verts.layers.int.new("yawn_rim")
        bmd = bm.copy()                                  # untouched copy, for rays onto the original surface
        bmd.faces.ensure_lookup_table()
        bmd.normal_update()
        bvh_d = BVHTree.FromBMesh(bmd)
        uvd = bmd.loops.layers.uv.active
        ft_cfg = (ctx.spec.get("yawn") or {}).get("fill_texture") or {}
        reach = (float(ft_cfg.get("band_cm", 1.0)) + float(ft_cfg.get("far_cm", 1.0)) + 0.6) * CM
        groups = _flat_groups(bm)
        gcent = [np.mean([kit.K(v.co) for v in {v for f in g for v in f.verts}], axis=0) for g in groups]
        used = set()
        fills = []
        for pi, hdef in enumerate(hdefs, start=1):
            name = hdef["name"]
            dark = float(hdef.get("dark_below", 0.13))
            near = np.array(hdef["near"], dtype=float)
            dists = [float(np.linalg.norm(c - near)) for c in gcent]
            if not dists or min(dists) > float(hdef.get("max_cm", 4.0)):
                ctx.problems.error(f"yawn holes: no capped hole within {hdef.get('max_cm', 4.0)} cm of {hdef['near']}"
                                   f" ({name})")
                continue
            gi = int(np.argmin(dists))
            if gi in used:
                ctx.problems.error(f"yawn holes: hole {name} was already repaired")
                continue
            used.add(gi)
            g = groups[gi]
            capset = set(g)
            loop0 = _boundary_loop(g)
            if loop0 is None:
                ctx.problems.error(f"yawn holes: the cap at {hdef['near']} ({name}) isn't one simple loop")
                continue
            N = sum((f.normal * f.calc_area() for f in g), Vector()).normalized()
            C = sum((v.co for v in loop0), Vector()) / len(loop0)
            V = up - N * up.dot(N)
            V = V.normalized() if V.length > 1e-6 else N.orthogonal().normalized()
            U = V.cross(N).normalized()

            def frame(p, C=C, U=U, V=V, N=N):
                d = p - C
                return d.dot(U), d.dot(V), d.dot(N)

            hole_r = max(math.hypot(*frame(v.co)[:2]) for v in loop0)
            R = float(hdef.get("radius_cm", 3.2)) * CM
            r0, r1 = (float(x) * CM for x in hdef.get("fit_annulus_cm", [3.4, 5.2]))
            fcls = {}

            def fclass(f, fcls=fcls, dark=dark):
                c = fcls.get(f)
                if c is None:
                    uvs = [lp[uvl].uv for lp in f.loops]
                    c = _colour_class(sample((sum(x.x for x in uvs) / len(uvs), sum(x.y for x in uvs) / len(uvs))),
                                      dark)
                    fcls[f] = c
                return c

            # the kettle's curve round the hole: rays onto the untouched copy on a ring beyond the socket, copper
            # hits only (Tripo's mesh is much denser on the wool, so vertices would undersample the copper)
            rows, cols = [], []
            for rr in np.linspace(r0, r1, 6):
                for t in np.radians(np.arange(0.0, 360.0, 7.5)):
                    q = C + U * (rr * math.cos(t)) + V * (rr * math.sin(t))
                    hit = bvh_d.ray_cast(q + N * (6 * CM), -N, 12 * CM)
                    if hit[0] is None:
                        continue
                    rgbh = sample(_uv_at(bmd.faces[hit[2]], hit[0], uvd))
                    if _colour_class(rgbh, dark) != "c":
                        continue
                    rows.append(frame(hit[0]))
                    cols.append(rgbh)
            if len(rows) < 24:
                ctx.problems.error(f"yawn holes: only {len(rows)} copper points round {name} to fit the surface to")
                continue
            cq, rms, keep = _fit_robust(np.array(rows))

            def qnormal(u, v, cq=cq, U=U, V=V, N=N):
                gu, gv = _q_grad(cq, u, v)
                return (U * (-gu) + V * (-gv) + N).normalized()

            # Tripo's mesh is split along its texture seams, so neighbours are found by position
            def pk(co):
                return (round(co.x * 1e6), round(co.y * 1e6), round(co.z * 1e6))

            def ek(e):
                a_, b_ = pk(e.verts[0].co), pk(e.verts[1].co)
                return (a_, b_) if a_ <= b_ else (b_, a_)

            vicinity = {f for v in bm.verts if (v.co - C).length < R + 2.5 * CM for f in v.link_faces}
            vicinity |= capset
            ekmap = {}
            for f in vicinity:
                for e in f.edges:
                    ekmap.setdefault(ek(e), []).append(f)

            def neighbours(f, ekmap=ekmap):
                for e in f.edges:
                    for nb in ekmap.get(ek(e), ()):
                        if nb is not f:
                            yield nb

            dip = float(hdef.get("dip_cm", 0.1)) * CM
            dark_reach = float(hdef.get("dark_reach_cm", 0.5)) * CM
            cos_steep = math.cos(math.radians(float(hdef.get("steep_deg", 30.0))))
            near_faces = {f for f in vicinity if f not in capset and f.smooth}
            centre_of = {f: f.calc_center_median() for f in near_faces}

            vdip = {}

            def vertex_dip(v):
                d = vdip.get(v)
                if d is None:
                    u, vv, hh = frame(v.co)
                    d = vdip[v] = hh - _q(cq, u, vv)
                return d

            def socket(f):
                u, vv, hh = frame(centre_of[f])
                if math.hypot(u, vv) > R:
                    return False
                d = hh - _q(cq, u, vv)
                if d < -dip:
                    return True                       # below the kettle's curve: the socket's wall and floor
                cl = fclass(f)
                if cl == "w" or d > 0.35 * CM:
                    return False                      # the wool brim
                if cl == "d" and math.hypot(u, vv) < hole_r + dark_reach:
                    return True                       # the socket's baked shadow (not the brim's, further out)
                return f.normal.dot(qnormal(u, vv)) < cos_steep   # the lip turning in

            seeds = {nb for f in capset for nb in neighbours(f) if nb in near_faces}
            region = {f for f in seeds if socket(f)}
            stack = list(region)
            while stack:
                f = stack.pop()
                for nb in neighbours(f):
                    if nb in near_faces and nb not in region and socket(nb):
                        region.add(nb)
                        stack.append(nb)
            # notches: a copper face inside R with two or more sides on the region goes too (a smoother rim)
            for _c in range(4):
                add = []
                for f in near_faces:
                    if f in region or fclass(f) == "w":
                        continue
                    u, vv, _ = frame(centre_of[f])
                    if math.hypot(u, vv) > R:
                        continue
                    if sum(1 for nb in neighbours(f) if nb in region or nb in capset) >= 2:
                        add.append(f)
                if not add:
                    break
                region.update(add)
            # faces left as islands inside the region go too, so the hole keeps one rim
            disc = {f for f in near_faces if f not in region and math.hypot(*frame(centre_of[f])[:2]) < R + 1.5 * CM}
            seen = set()
            for f in list(disc):
                if f in seen:
                    continue
                comp, stack2, out = [f], [f], False
                seen.add(f)
                while stack2:
                    cf = stack2.pop()
                    if math.hypot(*frame(centre_of[cf])[:2]) > R + 0.5 * CM:
                        out = True
                    for nb in neighbours(cf):
                        if nb in disc and nb not in seen:
                            seen.add(nb)
                            stack2.append(nb)
                            comp.append(nb)
                if not out:
                    region.update(comp)
            dead = region | capset
            rim_keys = set()
            for f in dead:
                for e in f.edges:
                    k = ek(e)
                    if any(x not in dead for x in ekmap.get(k, ())):
                        rim_keys.add(k)
            adj = {}
            for a_, b_ in rim_keys:
                adj.setdefault(a_, []).append(b_)
                adj.setdefault(b_, []).append(a_)
            rim_pk = None
            if adj and all(len(x) == 2 for x in adj.values()):
                start = next(iter(adj))
                rim_pk, prev, cur = [start], None, start
                while True:
                    nb = adj[cur]
                    nxt = nb[0] if nb[0] != prev else nb[1]
                    if nxt == start:
                        break
                    rim_pk.append(nxt)
                    prev, cur = cur, nxt
                    if len(rim_pk) > len(adj):
                        break
                if len(rim_pk) != len(adj):
                    rim_pk = None
            if rim_pk is None:
                hist = {}
                for x in adj.values():
                    hist[len(x)] = hist.get(len(x), 0) + 1
                ctx.problems.error(f"yawn holes: the socket round {name} doesn't leave one simple rim ({len(seeds)} "
                                   f"seeds, {len(region)} socket faces, {len(rim_keys)} rim edges, vertex degrees "
                                   f"{sorted(hist.items())})")
                continue
            at_pos = {}
            for f in vicinity:
                if f in dead:
                    continue
                for v in f.verts:
                    at_pos.setdefault(pk(v.co), []).append(v)
            if any(k not in at_pos for k in rim_pk):
                ctx.problems.error(f"yawn holes: a rim point of {name} has no face left on it")
                continue
            rim = [at_pos[k][0] for k in rim_pk]
            rim_all = {v for k in rim_pk for v in at_pos[k]}
            # the copper colour and texel size round the rim (for the fill's texture)
            rim_faces = {f for v in rim_all for f in v.link_faces if f not in dead}
            dens = []
            for f in rim_faces:
                uvs = [(lp[uvl].uv.x, lp[uvl].uv.y) for lp in f.loops]
                a3 = f.calc_area()
                if a3 > 1e-12 and fclass(f) == "c":
                    dens.append(math.sqrt(abs(_poly_area_2d(uvs)) / a3))
            removed = len(region)
            bmesh.ops.delete(bm, geom=list(dead), context="FACES")
            P = [v.co.copy() for v in rim]
            nl = Vector()
            for i in range(len(P)):
                p, q = P[i], P[(i + 1) % len(P)]
                nl += Vector(((p.y - q.y) * (p.z + q.z), (p.z - q.z) * (p.x + q.x), (p.x - q.x) * (p.y + q.y)))
            if nl.dot(N) < 0:
                rim.reverse()
                P.reverse()
            n = len(rim)
            uvh = [frame(p) for p in P]
            a2 = cx = cy = 0.0
            for i in range(n):
                x0, y0 = uvh[i][:2]
                x1, y1 = uvh[(i + 1) % n][:2]
                cr = x0 * y1 - x1 * y0
                a2 += cr
                cx += (x0 + x1) * cr
                cy += (y0 + y1) * cr
            uc, vc = cx / (3 * a2), cy / (3 * a2)
            res_of = {v: hh - _q(cq, u, vv) for v, (u, vv, hh) in zip(rim, uvh)}
            # one polygon on the rim, cut into triangles, refined, relaxed and lifted onto the surface
            for i in range(n):
                a_, b_ = rim[i], rim[(i + 1) % n]
                if bm.edges.get((a_, b_)) is None:
                    bm.edges.new((a_, b_))
            tris = _ear_clip([(u, v) for u, v, _ in uvh])
            made = 0
            for a_, b_, c_ in tris:
                try:
                    tf = bm.faces.new((rim[a_], rim[b_], rim[c_]))
                except ValueError:
                    continue
                tf[ftag] = pi
                made += 1
            if made != n - 2:
                ctx.problems.warn(f"yawn holes: the fill of {name} has {made} of {n - 2} first triangles")
            rimset = set(rim)
            rim_edges = {frozenset((rim[i], rim[(i + 1) % n])) for i in range(n)}

            def fill_faces(pi=pi):
                return [f for f in bm.faces if f[ftag] == pi]

            def inner_edges(ff, rim_edges=rim_edges):
                return list({e for f in ff for e in f.edges if frozenset(e.verts) not in rim_edges})

            target = float(hdef.get("edge_cm", 0.9)) * CM

            def uv2(v, frame=frame):
                u, vv, _ = frame(v.co)
                return u, vv

            def signed_area(f):
                pts = [uv2(lp.vert) for lp in f.loops]
                return _poly_area_2d(pts)

            def lift(verts, cq=cq, C=C, U=U, V=V, N=N):
                for v in verts:
                    u, vv = uv2(v)
                    v.co = C + U * u + V * vv + N * (_q(cq, u, vv) + res_of.get(v, 0.0))

            def opposite(f, e):
                return next(v for v in f.verts if v not in e.verts)

            def orient(a_, b_, c_):
                (ax, ay), (bx, by), (cx_, cy_) = uv2(a_), uv2(b_), uv2(c_)
                return (bx - ax) * (cy_ - ay) - (by - ay) * (cx_ - ax)

            def angle_at(c_, a_, b_):
                (cx_, cy_), (ax, ay), (bx, by) = uv2(c_), uv2(a_), uv2(b_)
                x1, y1, x2, y2 = ax - cx_, ay - cy_, bx - cx_, by - cy_
                return abs(math.atan2(x1 * y2 - y1 * x2, x1 * x2 + y1 * y2))

            def tri_pair(e, pi=pi):
                lf = [f for f in e.link_faces if f[ftag] == pi]
                return lf if len(lf) == 2 and all(len(f.verts) == 3 for f in lf) else None

            # (bmesh's operators would invalidate the vertex references here, so the refinement uses its utilities)
            for _ in range(int(hdef.get("refine_rounds", 4))):
                ff = fill_faces()
                long_e = sorted((e for e in inner_edges(ff) if e.calc_length() > target), key=lambda e: -e.calc_length())
                if not long_e:
                    break
                for e in long_e:
                    if not e.is_valid or e.calc_length() <= target:
                        continue
                    lf = tri_pair(e)
                    if lf is None:
                        continue
                    opp = [opposite(f, e) for f in lf]
                    _, nv = bmesh.utils.edge_split(e, e.verts[0], 0.5)
                    for f, ov in zip(lf, opp):
                        bmesh.utils.face_split(f, nv, ov)
                for _p in range(4):                       # flips toward a Delaunay triangulation
                    flips = 0
                    for e in inner_edges(fill_faces()):
                        if not e.is_valid:
                            continue
                        lf = tri_pair(e)
                        if lf is None:
                            continue
                        a_, b_ = e.verts
                        c_, d_ = opposite(lf[0], e), opposite(lf[1], e)
                        if angle_at(c_, a_, b_) + angle_at(d_, a_, b_) <= math.pi + 1e-6:
                            continue
                        if orient(c_, d_, a_) * orient(c_, d_, b_) >= 0 or orient(a_, b_, c_) * orient(a_, b_, d_) >= 0:
                            continue                      # the quad isn't convex: the flip would fold
                        if bmesh.utils.edge_rotate(e, False) is not None:
                            flips += 1
                    if not flips:
                        break
                ff = fill_faces()
                interior = list({v for f in ff for v in f.verts if v not in rimset})
                # residual: a harmonic blend of the rim's offsets from the surface
                for v in interior:
                    res_of.setdefault(v, 0.0)
                for _it in range(40):
                    for v in interior:
                        nbs = [e.other_vert(v) for e in v.link_edges if any(f[ftag] == pi for f in e.link_faces)]
                        if nbs:
                            res_of[v] = sum(res_of.get(x, 0.0) for x in nbs) / len(nbs)
                # relax in the plane, never folding a triangle
                for _it in range(3):
                    for v in interior:
                        nbs = [e.other_vert(v) for e in v.link_edges if any(f[ftag] == pi for f in e.link_faces)]
                        if not nbs:
                            continue
                        old = v.co.copy()
                        u0, v0 = uv2(v)
                        mu = sum(uv2(x)[0] for x in nbs) / len(nbs)
                        mv = sum(uv2(x)[1] for x in nbs) / len(nbs)
                        u1, v1 = u0 + 0.6 * (mu - u0), v0 + 0.6 * (mv - v0)
                        v.co = C + U * u1 + V * v1 + N * frame(v.co)[2]
                        if any(signed_area(f) <= 0 for f in v.link_faces if f[ftag] == pi):
                            v.co = old
                lift(interior)
            ff = fill_faces()
            interior = list({v for f in ff for v in f.verts if v not in rimset})
            flipped_uv = sum(1 for f in ff if signed_area(f) <= 0)
            flipped = 0
            for f in ff:
                f.normal_update()
                u, vv, _ = frame(f.calc_center_median())
                if f.normal.dot(qnormal(u, vv)) < -0.1:
                    flipped += 1
            if flipped:
                ctx.problems.warn(f"yawn holes: {flipped} fill triangles of {name} face into the kettle")
            for v in rim_all:
                v[vtag] = 1
            for v in interior:
                v[vtag] = 2
            for f in ff:
                f.smooth = True
            rr = [math.hypot(u - uc, v - vc) for u, v, _ in uvh]
            # the faces round the rim as plain data, for the texture pass once every hole is cut
            rim_np = np.array([tuple(p) for p in P])
            r_rim = float(np.max(np.linalg.norm(rim_np - np.array(tuple(C)), axis=1)))
            ring_tris = []
            for f in {f for v in bm.verts if (v.co - C).length < r_rim + reach for f in v.link_faces}:
                if f[ftag] > 0:
                    continue
                pts = np.array([tuple(v.co) for v in f.verts])
                if float(_polyline_nearest(pts, rim_np)[0].min()) > reach:
                    continue
                uvs = np.array([(lp[uvl].uv.x, lp[uvl].uv.y) for lp in f.loops])
                fn = tuple(f.normal)
                cns = np.array([tuple(lp[cnl]) for lp in f.loops])
                for k in range(1, len(pts) - 1):
                    ring_tris.append((pts[[0, k, k + 1]], uvs[[0, k, k + 1]], fn, cns[[0, k, k + 1]]))
            fills.append({"pi": pi, "name": name, "frame": frame, "rim_pts": rim_np, "ring_tris": ring_tris,
                          "U": np.array(tuple(U)), "V": np.array(tuple(V)), "N": np.array(tuple(N)),
                          "C": np.array(tuple(C)), "cq": np.array(cq),
                          "density": float(np.median(dens)) if dens else None,
                          "mat": next((f.material_index for f in rim_faces if f.is_valid), 0)})
            res_all = [res_of[v] for v in rim]
            report[name] = {"part": part, "socket_faces_removed": removed, "rim_vertices": n,
                            "fill_triangles": len(ff), "rim_radius_cm": [round(min(rr) / CM, 2), round(max(rr) / CM, 2)],
                            "old_hole_radius_cm": round(hole_r / CM, 2),
                            "surface_fit_rms_cm": round(rms / CM, 3), "fit_points": int(keep.sum()),
                            "rim_off_surface_cm": [round(min(res_all) / CM, 2), round(max(res_all) / CM, 2)],
                            "inward_triangles": flipped, "triangles_folded_in_plan": flipped_uv}
            kit.log(f"yawn hole {name} on {part}: {removed} socket faces out, rim {n} points at "
                    f"{min(rr) / CM:.2f}-{max(rr) / CM:.2f} cm (old hole {hole_r / CM:.2f}), surface fit rms "
                    f"{rms / CM:.3f} cm over {int(keep.sum())} points, rim {min(res_all) / CM:+.2f} to "
                    f"{max(res_all) / CM:+.2f} cm off it; {len(ff)} fill triangles")
        # the fills' texture, and the copper round them mended
        if fills:
            reps, why = _fill_textures(kit, ctx, o, bm, uvl, ftag, vtag, fills,
                                       float(hdefs[0].get("dark_below", 0.13)))
            for x in fills:
                r = reps.get(x["name"]) if reps is not None else why
                if isinstance(r, dict):
                    report[x["name"]]["texture"] = r
                    kit.log(f"yawn hole {x['name']}: texture {r['square_px']} px at {r['at_px']} (texel "
                            f"{r['texel_size_vs_kettle']}x the kettle's), grain from {r['grain_from_px']} scaled "
                            f"{r['grain_scale']} to the ring's {r['ring_grain']}, tone {r['tone_rgb_rough']} "
                            f"({r['rim_points_with_a_tone']} rim points, the copper beyond the lip tilted "
                            f"{r['ring_tilt_deg']} deg), {r.get('band_texels_mended', 0)} band texels mended")
                    continue
                ctx.problems.warn(f"yawn holes: {r or 'no texture'}; {x['name']} takes one copper texel")
                ff = [f for f in bm.faces if f[ftag] == x["pi"]]
                rimf = None
                for f in bm.faces:
                    if f[ftag] == 0 and any(v[vtag] == 1 for v in f.verts):
                        uvs = [lp[uvl].uv for lp in f.loops]
                        uvc = (sum(t.x for t in uvs) / len(uvs), sum(t.y for t in uvs) / len(uvs))
                        if _colour_class(sample(uvc), 0.13) == "c":
                            rimf = (f, uvc)
                            break
                for f in ff:
                    if rimf is not None:
                        f.material_index = rimf[0].material_index
                        for lp in f.loops:
                            lp[uvl].uv = rimf[1]
                report[x["name"]]["texture"] = "one copper texel from the rim"
        bmd.free()
        bm.loops.layers.float_vector.remove(cnl)
        bm.to_mesh(me)
        bm.free()
        me.update()
        _patch_normals(kit, ctx, me)
    ctx.meta["yawn_patches"] = report


def _patch_normals(kit, ctx, me):
    """Custom normals: each rim vertex gets the area-weighted average of every face round it (the old normals there
    leaned into the socket), each fill vertex the average of the fill's faces; all other corners keep theirs."""
    fa, va = me.attributes.get("yawn_patch"), me.attributes.get("yawn_rim")
    if fa is None or va is None:
        return
    nf, nv, nl = len(me.polygons), len(me.vertices), len(me.loops)
    ft = np.empty(nf, dtype=np.int64)
    fa.data.foreach_get("value", ft)
    vt = np.empty(nv, dtype=np.int64)
    va.data.foreach_get("value", vt)
    cn = np.empty(nl * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    lv = np.empty(nl, dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    totals = np.empty(nf, dtype=np.int64)
    me.polygons.foreach_get("loop_total", totals)
    lf = np.repeat(np.arange(nf), totals)
    fn = np.empty(nf * 3)
    me.polygons.foreach_get("normal", fn)
    fn = fn.reshape(-1, 3)
    area = np.empty(nf)
    me.polygons.foreach_get("area", area)
    w = fn * area[:, None]
    acc_all = np.zeros((nv, 3))
    np.add.at(acc_all, lv, w[lf])
    pl = ft[lf] > 0
    acc_fill = np.zeros((nv, 3))
    np.add.at(acc_fill, lv[pl], w[lf[pl]])
    rim_l = vt[lv] == 1
    fill_l = vt[lv] == 2
    # a rim point can be several vertices (Tripo splits its mesh along texture seams): one normal per position
    co = np.empty(nv * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    rim_v = np.nonzero(vt == 1)[0]
    gid = np.full(nv, -1, dtype=np.int64)
    if len(rim_v):
        _, inv = np.unique(np.round(co[rim_v] * 1e6).astype(np.int64), axis=0, return_inverse=True)
        gid[rim_v] = np.asarray(inv).reshape(-1)
        acc_g = np.zeros((int(gid.max()) + 1, 3))
        np.add.at(acc_g, gid[lv[rim_l]], w[lf[rim_l]])
        acc_rim = np.zeros((nv, 3))
        acc_rim[rim_v] = acc_g[gid[rim_v]]
    else:
        acc_rim = acc_all
    for mask, acc in ((rim_l, acc_rim), (fill_l, acc_fill)):
        a = acc[lv[mask]]
        ln = np.linalg.norm(a, axis=1)
        ok = ln > 1e-15
        idx = np.nonzero(mask)[0][ok]
        cn[idx] = a[ok] / ln[ok][:, None]
    me.normals_split_custom_set([tuple(v) for v in cn])
    me.attributes.remove(me.attributes["yawn_patch"])
    me.attributes.remove(me.attributes["yawn_rim"])
    me.update()


def after_tripo(kit, ctx):
    material_pass(kit, ctx)
    repair_holes(kit, ctx)


# ------------------------------------------------------------------------------------------------ geometry
def _v(a):
    return np.asarray(a, dtype=float)


def _unit(a):
    a = _v(a)
    n = np.linalg.norm(a)
    return a / n if n > 1e-12 else a


def _rounded_rect(a, b, c, k=3):
    """Outline of a rounded rectangle, half sizes a (along u) and b (along v), corner radius c: [(u, v)...],
    counter-clockwise."""
    c = min(c, a * 0.999, b * 0.999)
    pts = []
    for cx, cy, a0 in ((a - c, b - c, 0), (-(a - c), b - c, 90), (-(a - c), -(b - c), 180), (a - c, -(b - c), 270)):
        for i in range(k + 1):
            t = math.radians(a0 + 90.0 * i / k)
            pts.append((cx + c * math.cos(t), cy + c * math.sin(t)))
    return pts


def strap_sweep(path, width_dirs, width, thick, corner, k=1):
    """A bar of rounded-rectangle section (width x thick, corner radius) swept along kit points; width_dirs
    gives the width direction at each point (made square to the path). Closed at both ends. (verts, faces)"""
    P = [_v(p) for p in path]
    n = len(P)
    sec = _rounded_rect(width / 2.0, thick / 2.0, corner, k)
    verts, faces = [], []
    for i in range(n):
        t = _unit(P[min(i + 1, n - 1)] - P[max(i - 1, 0)])
        wv = _v(width_dirs[i])
        wv = _unit(wv - t * wv.dot(t))
        hv = _unit(np.cross(t, wv))
        for u, v in sec:
            verts.append(tuple(P[i] + wv * u + hv * v))
    m = len(sec)
    for i in range(n - 1):
        for j in range(m):
            a, b = i * m + j, i * m + (j + 1) % m
            faces.append((a, b, b + m, a + m))
    faces.append(tuple(range(m - 1, -1, -1)))
    faces.append(tuple((n - 1) * m + j for j in range(m)))
    return verts, faces


def ring_sweep(path, radii, sides):
    """A round bar along kit points with a radius per point (parallel-transported frames), closed at both ends."""
    P = [_v(p) for p in path]
    n = len(P)
    T = [_unit(P[min(i + 1, n - 1)] - P[max(i - 1, 0)]) for i in range(n)]
    ref = np.array([0.0, 0.0, 1.0]) if abs(T[0][2]) < 0.9 else np.array([1.0, 0.0, 0.0])
    Nf = [_unit(ref - T[0] * ref.dot(T[0]))]
    for i in range(1, n):
        Nf.append(_unit(Nf[-1] - T[i] * Nf[-1].dot(T[i])))
    verts, faces = [], []
    for i in range(n):
        Bi = np.cross(T[i], Nf[i])
        for s in range(sides):
            a = 2 * math.pi * s / sides
            verts.append(tuple(P[i] + radii[i] * (math.cos(a) * Nf[i] + math.sin(a) * Bi)))
    for i in range(n - 1):
        for s in range(sides):
            a, b = i * sides + s, i * sides + (s + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    c0 = len(verts)
    verts.append(tuple(P[0]))
    c1 = len(verts)
    verts.append(tuple(P[-1]))
    for s in range(sides):
        faces.append((c0, (s + 1) % sides, s))
        faces.append((c1, (n - 1) * sides + s, (n - 1) * sides + (s + 1) % sides))
    return verts, faces


def bezier(p0, p1, p2, p3, n):
    p0, p1, p2, p3 = _v(p0), _v(p1), _v(p2), _v(p3)
    out = []
    for i in range(n + 1):
        t = i / n
        out.append((1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3)
    return out


def lathe(kit, base, axis, profile, segments, material):
    return kit.shape({"shape": "lathe", "base": [float(x) for x in base], "axis": [float(x) for x in axis],
                      "profile": profile, "segments": int(segments), "material": material})


def hug_plate(kit, ctx, centre, normal, up, half_u, half_v, corner, thick, part="body", sink=0.25, inset=0.2,
              k=3):
    """A plate that hugs a part's surface: a rounded rectangle centred at 'centre' (kit cm) on the surface whose
    outward normal is 'normal', 'up' giving its v direction. Its underside sits 'sink' cm inside the surface so no
    gap shows; its top edge is bevelled by 'inset'. The surface under it is a quadric fitted to rays cast onto the
    part. Returns (verts, faces, top(u, v) -> kit point on its top face, (U, V, N))."""
    N = _unit(normal)
    V = _unit(_v(up) - N * _v(up).dot(N))
    U = _unit(np.cross(V, N))
    C = _v(centre)
    samples = []
    for fu in np.linspace(-1.25, 1.25, 9):
        for fv in np.linspace(-1.25, 1.25, 9):
            p = C + U * fu * half_u + V * fv * half_v
            hit = ctx.snap(list(p + N * 6.0), list(-N), part, max_cm=14.0)
            if hit is not None:
                d = float((_v(hit[0]) - p).dot(N))
                if abs(d) < 3.0:
                    samples.append((fu * half_u, fv * half_v, d))
    if len(samples) < 12:
        raise kit.SpecError(f"yawn hug_plate at {list(np.round(C, 2))}: the rays missed '{part}'")
    c, _ = _fit_quadric(np.array(samples))

    def at(u, v, off):
        return C + U * u + V * v + N * (_q(c, u, v) + off)

    outline = _rounded_rect(half_u, half_v, corner, k)
    inner = _rounded_rect(half_u - inset, half_v - inset, max(corner - inset, 0.05), k)
    m = len(outline)
    verts, faces, rings = [], [], []
    for pts, off in ((outline, -sink), (outline, thick - inset * 0.8), (inner, thick)):
        rings.append(len(verts))
        verts.extend(tuple(at(u, v, off)) for u, v in pts)
    rings.append(len(verts))
    verts.extend(tuple(at(u * 0.6, v * 0.6, thick)) for u, v in inner)
    ci = len(verts)
    verts.append(tuple(at(0.0, 0.0, thick)))
    for r0, r1 in zip(rings[:-1], rings[1:]):
        for j in range(m):
            a, b = r0 + j, r0 + (j + 1) % m
            faces.append((a, b, r1 + (j + 1) % m, r1 + j))
    last = rings[-1]
    for j in range(m):
        faces.append((last + j, last + (j + 1) % m, ci))
    faces.append(tuple(rings[0] + j for j in range(m - 1, -1, -1)))
    return verts, faces, (lambda u, v: at(u, v, thick)), (U, V, N)


def _find_cap(kit, ctx, part, near, max_cm=4.0):
    """The flat cap nearest a point on a part: (centre, outward normal, rim points), kit cm."""
    o = ctx.parts[part]
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    best = None
    for g in _flat_groups(bm):
        pts = np.array([kit.K(o.matrix_world @ v.co) for v in {v for f in g for v in f.verts}])
        c = pts.mean(0)
        d = float(np.linalg.norm(c - _v(near)))
        if d <= max_cm and (best is None or d < best[0]):
            nrm = sum((f.normal * f.calc_area() for f in g), Vector())
            best = (d, c, _unit(kit.Kd((o.matrix_world.to_3x3() @ nrm).normalized())), pts)
    bm.free()
    return None if best is None else best[1:]


# ------------------------------------------------------------------------------------------------- handle
def build_handle(kit, ctx, name, part):
    """The remade handle: grip, ferrules, straps, mount plates and pins; one node fixed to the body."""
    p = part.get("params") or {}
    zh = float(p["plane_z"])                     # the handle's plane (kit z)
    top = float(p["top_cm"])                     # the top of the grip
    g_half = float(p["grip_half_cm"])            # half the walnut's visible length
    bow = float(p["grip_bow_cm"])                # how much the grip's middle rises above its ends
    r_mid = float(p["grip_radius_mid_cm"])
    r_end = float(p["grip_radius_end_cm"])
    f_len = float(p["ferrule_cm"])
    f_rad = r_end + float(p["ferrule_wall_cm"])
    s_w = float(p["strap_width_cm"])
    s_t = float(p["strap_thick_cm"])
    bend_r = float(p["strap_bend_radius_cm"])
    plate_t = float(p["plate_thick_cm"])
    plate_half = p["plate_half_cm"]
    pin_r = float(p["pin_radius_cm"])
    grip_mat = p.get("grip_material", "walnut")
    metal = p.get("metal_material", "brass")
    sides = int(p.get("grip_sides", 16))
    y_mid = top - r_mid
    pieces = []

    def grip_y(x):
        return y_mid - bow * (x / g_half) ** 2

    def grip_r(x):
        f = max(0.0, 1.0 - (x / g_half) ** 2)
        return r_end + (r_mid - r_end) * f ** 0.7

    # the grip: a bowed walnut bar, fullest in the middle; its ends run 0.5 cm into the ferrules
    xs = np.linspace(-(g_half + 0.5), g_half + 0.5, int(p.get("grip_points", 23)))
    gpath = [[float(x), grip_y(float(x)), zh] for x in xs]
    gradii = [grip_r(min(abs(float(x)), g_half)) for x in xs]
    gv, gf = ring_sweep(gpath, gradii, sides)
    pieces.append(("grip", (gv, gf, grip_mat), 45))
    meta = {}
    slope = 2.0 * bow / g_half
    for side, key in ((1.0, "mount_L"), (-1.0, "mount_R")):
        tag = key[-1]
        t = _unit([side, -slope, 0.0])                       # out along the grip's end, a little down
        E = _v([side * g_half, grip_y(g_half), zh])           # where the walnut meets the ferrule
        prof = [(0.0, -0.1), (f_rad - 0.06, -0.1), (f_rad + 0.1, 0.04), (f_rad + 0.12, 0.26), (f_rad, 0.4),
                (f_rad - 0.04, f_len - 0.45), (f_rad, f_len - 0.3), (f_rad - 0.12, f_len - 0.05),
                (f_rad - 0.55, f_len + 0.08), (0.0, f_len + 0.1)]
        pieces.append((f"ferrule.{tag}", lathe(kit, E, t, prof, int(p.get("ferrule_segments", 18)), metal), 35))
        # the mount plate over Tripo's mount hole
        cap = _find_cap(kit, ctx, "body", p[key], max_cm=3.0)
        if cap is None:
            ctx.problems.error(f"yawn handle: no capped mount hole near {p[key]} for {key}")
            continue
        c_hole, n_hole, hole_pts = cap
        n_tab = _unit(n_hole)
        up_tab = _unit(_v([0.0, 1.0, 0.0]) - n_tab * n_tab[1])
        hu, hv = float(plate_half[0]), float(plate_half[1])
        Uh = _unit(np.cross(up_tab, n_tab))
        rel = hole_pts - c_hole
        need_u = float(np.abs(rel @ Uh).max())
        need_v = float(np.abs(rel @ up_tab).max())
        pv, pf, ptop, (U, V, Nn) = hug_plate(kit, ctx, c_hole, n_tab, up_tab, hu, hv, float(p["plate_corner_cm"]),
                                             plate_t, k=int(p.get("plate_corner_steps", 3)))
        pieces.append((f"plate.{tag}", (pv, pf, metal), 50))
        # the strap: out of the ferrule's end, a bend down, a straight run, then onto the plate
        S0 = E + t * (f_len * 0.5)
        S1 = E + t * (f_len + 0.15)
        n_in = _v([t[1], -t[0], 0.0]) if side > 0 else _v([-t[1], t[0], 0.0])
        Cb = S1 + n_in * bend_r
        th0 = math.atan2(-n_in[1], -n_in[0])                 # angle of S1 seen from the bend's centre
        th1 = 0.0 if side > 0 else math.pi                    # straight down: the run is level with the centre
        if side < 0 and th0 < 0:
            th0 += 2 * math.pi
        path = [S0, S1]
        nb = int(p.get("bend_points", 7))
        for i in range(1, nb + 1):
            a = th0 + (th1 - th0) * i / nb
            path.append(Cb + bend_r * _v([math.cos(a), math.sin(a), 0.0]))
        Q = path[-1]
        Pp = ptop(0.0, 0.0) + Nn * (s_t / 2 - 0.05)          # the strap's middle where it lies on the plate
        d_end = -V                                             # down the plate
        y_b = float(Pp[1] + float(p.get("strap_flare_cm", 3.0)))
        Vb = _v([Q[0], y_b, zh])
        L1 = (y_b - Pp[1]) * 0.45
        flare = bezier(Vb, Vb + _v([0.0, -L1, 0.0]), Pp - d_end * L1, Pp, int(p.get("flare_points", 9)))
        path.append(Vb)
        path.extend(flare[1:])
        tail = float(p.get("strap_tail_cm", 1.0))
        Le = Pp + d_end * tail
        path.append(Pp + d_end * (tail * 0.5))
        path.append(Le)
        path = [_v(q).copy() for q in path]
        z_plate = float(Pp[2])
        for q in path:
            if q[1] < y_b:
                f = min(1.0, (y_b - q[1]) / max(y_b - Pp[1], 1e-6))
                q[2] = zh + (z_plate - zh) * (f * f * (3 - 2 * f))
        w_plate = _unit(_v([0.0, 0.0, 1.0]) - Nn * Nn[2])
        wdirs = []
        for q in path:
            if q[1] >= y_b:
                wdirs.append(_v([0.0, 0.0, 1.0]))
            else:
                f = min(1.0, (y_b - q[1]) / max(y_b - Pp[1], 1e-6))
                wdirs.append(_unit(_v([0.0, 0.0, 1.0]) * (1 - f) + w_plate * f))
        sv, sf = strap_sweep(path, wdirs, s_w, s_t, float(p.get("strap_corner_cm", 0.22)),
                             int(p.get("strap_corner_steps", 1)))
        pieces.append((f"strap.{tag}", (sv, sf, metal), 40))
        # a round end on the strap, and the pin through it at the plate's middle
        lug = [(0.0, -s_t / 2 + 0.02), (s_w / 2 - 0.12, -s_t / 2 + 0.02), (s_w / 2, -s_t / 2 + 0.14),
               (s_w / 2, s_t / 2 - 0.14), (s_w / 2 - 0.12, s_t / 2 - 0.02), (0.0, s_t / 2 - 0.02)]
        pieces.append((f"lug.{tag}", lathe(kit, Le, Nn, lug, 16, metal), 50))
        pin_base = Pp + Nn * (s_t / 2 - 0.1)
        pin = [(0.0, 0.0), (pin_r, 0.0), (pin_r, 0.18), (pin_r * 0.86, 0.36), (pin_r * 0.55, 0.5), (0.0, 0.55)]
        pieces.append((f"pin.{tag}", lathe(kit, pin_base, Nn, pin, 16, metal), 50))
        margin = min(hu - need_u, hv - need_v)
        meta[key] = {"hole_centre_cm": [round(float(x), 2) for x in c_hole],
                     "hole_half_cm": [round(need_u, 2), round(need_v, 2)],
                     "plate_half_cm": [hu, hv],
                     "covered_margin_cm": round(margin, 2),
                     "strap_run_x_cm": round(float(Q[0]), 2),
                     "strap_run_y_cm": [round(float(Q[1]), 2), round(y_b, 2)]}
        if margin < 0.25:
            ctx.problems.warn(f"yawn handle: the {key} plate covers its hole by only {margin:.2f} cm")
        ctx.meta.setdefault("yawn_strap_paths", {})[key] = [list(map(float, q)) for q in path]
    objs = [kit.mesh_object(f"{name}-{nm}", [pc], smooth_deg=ang) for nm, pc, ang in pieces]
    under = grip_y(0.0) - r_mid
    meta.update({"top_cm": round(top, 2), "grip_underside_middle_cm": round(under, 2), "plane_z_cm": zh,
                 "grip_length_cm": round(2 * g_half, 2)})
    ctx.meta["yawn_handle"] = meta
    kit.log(f"yawn handle: top {top:.2f} cm, grip underside at its middle {under:.2f} cm, plane z {zh}; plates "
            f"cover the mount holes by {meta.get('mount_L', {}).get('covered_margin_cm')} (left) and "
            f"{meta.get('mount_R', {}).get('covered_margin_cm')} (right) cm")
    return objs


# -------------------------------------------------------------------------------------------------- checks
def _strap_clearance(kit, ctx):
    """Nearest distance (cm) from each strap's run to the body, leaving out the end that lies on the plate."""
    paths = ctx.meta.get("yawn_strap_paths") or {}
    out = {}
    bvh = ctx.bvh("body")
    p = (ctx.spec["parts"].get("handle") or {}).get("params") or {}
    s_t = float(p.get("strap_thick_cm", 0.6))
    s_w = float(p.get("strap_width_cm", 1.5))
    flare = float(p.get("strap_flare_cm", 3.0))
    for key, path in paths.items():
        y_plate = path[-3][1]
        best = None
        for q in path[2:]:
            if q[1] < y_plate + flare * 0.6:
                continue
            hit = bvh.find_nearest(kit.B(q))
            if hit[0] is None:
                continue
            d = hit[3] / kit.CM - math.hypot(s_t / 2, s_w / 2)
            if best is None or d < best[0]:
                best = (d, q)
        if best is not None:
            out[key] = {"gap_cm_at_least": round(best[0], 2), "where_cm": [round(x, 2) for x in best[1]]}
    return out


def _carry_room(kit, ctx):
    """Room above the carry spot: rays straight up from a disc round it to the handle."""
    cfg = (ctx.spec.get("yawn") or {}).get("carry_check") or {}
    cs = ctx.spec.get("carry_spot") or {}
    if not cs or "handle" not in ctx.parts:
        return None
    at = ctx.point(cs["at"])
    onto = cs.get("onto", cs.get("parent", "body"))
    hit = ctx.snap([at[0], at[1] + 30.0, at[2]], [0, -1, 0], onto)
    if hit is None:
        return None
    spot, nrm = _v(hit[0]), _v(hit[1])
    rad = float(cfg.get("radius_cm", 3.0))
    rows = []
    for r in (0.0, rad * 0.5, rad):
        for a in range(0, 360, 30 if r > 0 else 360):
            q = spot + _v([r * math.cos(math.radians(a)), 0.0, r * math.sin(math.radians(a))])
            down = ctx.snap([q[0], q[1] + 30.0, q[2]], [0, -1, 0], onto)
            base = _v(down[0]) if down is not None else q
            up = ctx.snap(list(base + _v([0, 0.05, 0])), [0, 1, 0], "handle", max_cm=40.0)
            room = None if up is None else float(up[0][1] - base[1])
            rows.append((r, a, room, float(base[1])))
    hits = [x for x in rows if x[2] is not None]
    slope = math.degrees(math.acos(max(-1.0, min(1.0, float(nrm[1])))))
    return {"spot_cm": [round(float(x), 2) for x in spot], "slope_deg": round(slope, 1), "disc_radius_cm": rad,
            "room_above_spot_cm": next((round(x[2], 2) for x in rows if x[0] == 0.0 and x[2] is not None), None),
            "least_room_under_grip_cm": round(min(x[2] for x in hits), 2) if hits else None,
            "points_under_grip": len(hits), "points": len(rows)}


def after_parts(kit, ctx):
    gaps = _strap_clearance(kit, ctx)
    room = _carry_room(kit, ctx)
    ctx.meta["yawn_checks"] = {"strap_gaps": gaps, "carry_room": room}
    for key, g in gaps.items():
        kit.log(f"yawn check: {key} strap at least {g['gap_cm_at_least']} cm off the cap (at {g['where_cm']})")
        if g["gap_cm_at_least"] < 0.15:
            ctx.problems.warn(f"yawn handle: the {key} strap comes within {g['gap_cm_at_least']} cm of the cap")
    if room:
        kit.log(f"yawn check: carry spot {room['spot_cm']} (slope {room['slope_deg']} deg); room up to the grip "
                f"straight above it {room['room_above_spot_cm']} cm, least under the grip within "
                f"{room['disc_radius_cm']} cm {room['least_room_under_grip_cm']} cm "
                f"({room['points_under_grip']} of {room['points']} points are under the grip), design cm")
