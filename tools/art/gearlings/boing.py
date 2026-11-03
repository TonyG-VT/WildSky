"""Boing (gearling.04): its own steps for tools/art/gearling_kit.py (the kit loads this file; it is not run alone).

after_tripo
  material pass (spec boing.material_pass): every texel of the metal-rough map is rewritten by the part of the
    model it belongs to: the brass band and the foot pad get metal 1 and roughness about 0.35, the red paint metal
    0 and satin roughness about 0.55, each keeping half of the bake's variation. Each face of the body is brass or
    paint by the majority of its texels' colours, so the paint's pale wear streaks stay paint. The kept brass's
    colour is lifted in linear light to the kit's brass, keeping its variation, so the band and pad match the
    remade spring, key and eyelids.
  dish clean-up (boing.dish): the old spring's shadow baked into the pad's dish is brought back to the pad's
    clean brass (the local mean moved, the fine grain kept).
  hole patches (boing.patches): each hole the kit capped flat where Tripo's eyes, key collar and spring were is
    filled with a curved patch that follows the body's surface (a quadric fitted to the surface round the hole),
    and the patch plus a ring of the surface round it take their texture from a clean piece of the same paint:
    the hole is turned about the head's (or the hips') centre until every point lands on paint with no hole,
    brass, smile or baked shadow, inside one UV island, and the turn that lands on the most even paint wins.
    Patch and ring share that turn, so the texture runs on across the old rim; only the ring's outer edge meets
    the original texture, on clean paint.
after_parts
  face (boing.face): the shared face kit's eyes and lids are moved to Tripo's eyeballs (snapped to the patched
    surface, the kit's 60% proud) and both frames rolled with the head's tilt about the eye's forward axis, so
    the eyes, lids and the carved smile tilt together.
  knuckle (boing.knuckle): a small brass ball on the shank's axis where the ring meets the shank, part of the
    key, so it turns with the key without wobbling.

Every length is in kit cm (x = Boing's left, y = up, z = forward), at the design's scale.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon
from mathutils.interpolate import poly_3d_calc

LUM = np.array([0.2126, 0.7152, 0.0722])


def _cfg(ctx, key, default=None):
    v = (ctx.spec.get("boing") or {}).get(key)
    return default if v is None else v


def _smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _srgb_to_lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _lin_to_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float64), 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1.0 / 2.4) - 0.055)


def _hex_srgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


def _hsv(rgb):
    mx = rgb.max(-1)
    mn = rgb.min(-1)
    d = mx - mn
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0.0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    dd = np.maximum(d, 1e-6)
    h = np.where(mx == r, ((g - b) / dd) % 6.0, np.where(mx == g, (b - r) / dd + 2.0, (r - g) / dd + 4.0)) / 6.0
    return np.where(d > 1e-6, h, 0.0), s, mx


# ============================================================================================= textures
def _images(obj):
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
                raise kit.SpecError(f"boing material pass: {sock} isn't fed by the map's {want} channel")


def _pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def _store(kit, img, a):
    img.pixels.foreach_set(np.clip(a, 0.0, 1.0).astype(np.float32).ravel())
    kit._repack_png(img)


def _kit_co(kit, obj):
    me = obj.data
    co = np.empty(len(me.vertices) * 3, dtype=np.float64)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    mw = np.array(obj.matrix_world)
    co = co @ mw[:3, :3].T + mw[:3, 3]
    return np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / kit.CM


def texel_raster(kit, obj, w, h, extra=None):
    """For each texel (rows from the bottom, as Blender keeps images): the face of obj that uses it (-1 where
    none does) and that point of the surface in kit cm (nan where none); in extra, its loop triangle and the
    barycentric weights of that triangle's corners."""
    me = obj.data
    me.calc_loop_triangles()
    uvs = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uvs)
    uvs = uvs.reshape(-1, 2)
    kc = _kit_co(kit, obj)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    tris = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("loops", tris)
    tris = tris.reshape(-1, 3)
    polys = np.empty(len(me.loop_triangles), dtype=np.int64)
    me.loop_triangles.foreach_get("polygon_index", polys)
    face = np.full((h, w), -1, dtype=np.int32)
    pos = np.full((h, w, 3), np.nan, dtype=np.float32)
    ltid = np.full((h, w), -1, dtype=np.int32)
    bary = np.zeros((h, w, 3), dtype=np.float32)
    for ti in range(len(tris)):
        L = tris[ti]
        t = uvs[L] * [w, h] - 0.5
        x0, x1 = int(max(0, math.floor(t[:, 0].min()))), int(min(w - 1, math.ceil(t[:, 0].max())))
        y0, y1 = int(max(0, math.floor(t[:, 1].min()))), int(min(h - 1, math.ceil(t[:, 1].max())))
        if x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1, dtype=float), np.arange(y0, y1 + 1, dtype=float))
        (ax, ay), (bx, by), (cx, cy) = t
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-12:
            continue
        l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / d
        l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / d
        l3 = 1.0 - l1 - l2
        ins = (l1 >= -1e-4) & (l2 >= -1e-4) & (l3 >= -1e-4)
        if not ins.any():
            continue
        P = kc[lv[L]]
        p = l1[..., None] * P[0] + l2[..., None] * P[1] + l3[..., None] * P[2]
        sub = pos[y0:y1 + 1, x0:x1 + 1]
        sub[ins] = p[ins]
        fs = face[y0:y1 + 1, x0:x1 + 1]
        fs[ins] = polys[ti]
        ls = ltid[y0:y1 + 1, x0:x1 + 1]
        ls[ins] = ti
        bs = bary[y0:y1 + 1, x0:x1 + 1]
        bs[ins] = np.stack([l1[ins], l2[ins], l3[ins]], -1)
    if extra is not None:
        extra["lt"], extra["bary"] = ltid, bary
    return face, pos


def _box_blur(a, r):
    if r < 1:
        return a
    k = 2 * r + 1
    for ax in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(a.ndim)]), axis=ax)
        a = (c[k:] - c[:-k]) / k if ax == 0 else (c[:, k:] - c[:, :-k]) / k
    return a


def _soft_blur(a, mask, sigma):
    """Blur of (h, w, c) over the texels in mask only (normalised), about a Gaussian of sigma px."""
    return _soft_blur_w(a, mask, sigma)[0]


def _soft_blur_w(a, mask, sigma):
    """_soft_blur and its weight: the share of the blur's footprint that is in mask (0 where none of it is, and
    there the blur is black, so callers that can meet such texels check it)."""
    r = max(1, int(round(sigma * 0.9)))
    m = mask.astype(np.float64)
    num = a * m[..., None]
    den = m
    for _ in range(3):
        num = _box_blur(num, r)
        den = _box_blur(den, r)
    return num / np.maximum(den, 1e-9)[..., None], den


def _nearest_on_body(Pq, pos, mask, maps, k=12, step=2):
    """For kit-cm points Pq (n, 3): the mean of each map in maps ((h, w, c) arrays) over the k texels of mask
    nearest each point on the body (pos: each texel's kit-cm point), weighted by inverse distance; every step-th
    mask texel is searched. For texels whose neighbours in the texture are not their neighbours on the body."""
    from mathutils import kdtree
    my, mx = np.nonzero(mask)
    my, mx = my[::step], mx[::step]
    pts = pos[my, mx].astype(np.float64)
    tree = kdtree.KDTree(len(pts))
    for i, p in enumerate(pts):
        tree.insert(p, i)
    tree.balance()
    outs = [np.zeros((len(Pq), m.shape[2])) for m in maps]
    for qi, q in enumerate(Pq):
        hits = tree.find_n(q, k)
        idx = np.array([hh[1] for hh in hits], dtype=np.int64)
        wgt = 1.0 / (np.array([hh[2] for hh in hits]) + 0.05)
        wgt /= wgt.sum()
        for o, m in zip(outs, maps):
            o[qi] = (m[my[idx], mx[idx]] * wgt[:, None]).sum(0)
    return outs


def _spread(cls, steps):
    """Spread non-zero classes into zero texels, one texel a step (gutter padding)."""
    cls = cls.copy()
    for _ in range(steps):
        free = cls == 0
        if not free.any():
            break
        best = np.zeros_like(cls)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sh = np.roll(cls, (dy, dx), (0, 1))
            best = np.where((best == 0) & (sh > 0), sh, best)
        cls = np.where(free, best, cls)
    return cls


def face_colour_classes(R, nfaces):
    """Each body face: brass (True) or paint (False), by the majority of its texels' colours, and each face's
    mean luminance (sRGB values)."""
    col = R["bc"][..., :3].astype(np.float64)
    hue, sat, val = _hsv(col)
    brassy = (hue > 0.055) & (hue < 0.16) & (sat > 0.35) & (val > 0.28)
    reddy = ((hue < 0.045) | (hue > 0.95)) & (sat > 0.45)
    f = R["body_face"]
    m = f >= 0
    nb = np.bincount(f[m], weights=brassy[m], minlength=nfaces)
    nr = np.bincount(f[m], weights=reddy[m], minlength=nfaces)
    cnt = np.bincount(f[m], minlength=nfaces).astype(np.float64)
    lum = np.bincount(f[m], weights=(col @ LUM)[m], minlength=nfaces) / np.maximum(cnt, 1)
    return nb > nr, lum, cnt


def material_pass(kit, ctx, R, face_brass):
    cfg = _cfg(ctx, "material_pass", {})
    bc, mr = R["bc"], R["mr"]
    h, w = mr.shape[:2]
    fb, fp = R["body_face"], R["pad_face"]
    cls = np.zeros((h, w), dtype=np.int8)       # 1 paint, 2 brass band, 3 pad
    mb = fb >= 0
    cls[mb] = np.where(face_brass[fb[mb]], 2, 1)
    both = mb & (fp >= 0)
    cls[fp >= 0] = 3
    cls = _spread(cls, 4)
    R["cls"] = cls
    brass = (cls == 2) | (cls == 3)
    paint = cls == 1
    r0 = mr[..., 1].astype(np.float64).copy()
    m0 = mr[..., 2].astype(np.float64).copy()
    var = float(cfg.get("variation", 0.5))
    rb, rbr = float(cfg.get("brass_roughness", 0.35)), cfg.get("brass_roughness_range", [0.30, 0.42])
    rp, rpr = float(cfg.get("paint_roughness", 0.55)), cfg.get("paint_roughness_range", [0.45, 0.65])
    med_b = float(np.median(r0[brass]))
    med_p = float(np.median(r0[paint]))
    rough = r0.copy()
    rough[brass] = np.clip(rb + var * (r0[brass] - med_b), *rbr)
    rough[paint] = np.clip(rp + var * (r0[paint] - med_p), *rpr)
    metal = m0.copy()
    metal[brass] = 1.0
    metal[paint] = 0.0
    mr[..., 1] = rough
    mr[..., 2] = metal
    # the kept brass's colour toward the kit's brass, in linear light, keeping its variation
    col = bc[..., :3].astype(np.float64)
    lin = _srgb_to_lin(col)
    core = ((fb >= 0) & (cls == 2)) | ((fp >= 0) & (cls == 3))
    med = np.median(lin[core], axis=0)
    target = _srgb_to_lin(_hex_srgb(cfg.get("brass_colour", "#C49A52")))
    gain = np.clip(target / np.maximum(med, 1e-4), 1.0, 2.5)
    lin[brass] = lin[brass] * gain
    col[brass] = _lin_to_srgb(lin[brass])
    bc[..., :3] = col
    info = {
        "brass_texels": int(brass.sum()), "paint_texels": int(paint.sum()),
        "brass_faces_on_body": int(face_brass.sum()),
        "brass_before": {"metal": round(float(m0[brass].mean()), 3), "roughness": round(float(r0[brass].mean()), 3)},
        "brass_after": {"metal": 1.0, "roughness": round(float(rough[brass].mean()), 3)},
        "paint_before": {"metal": round(float(m0[paint].mean()), 3), "roughness": round(float(r0[paint].mean()), 3)},
        "paint_after": {"metal": 0.0, "roughness": round(float(rough[paint].mean()), 3)},
        "brass_colour_before": "#%02X%02X%02X" % tuple(int(round(x * 255)) for x in _lin_to_srgb(med)),
        "brass_gain_linear": [round(float(g), 3) for g in gain],
        "texels_claimed_by_body_and_pad": int(both.sum())}
    ctx.meta["material_pass"] = info
    kit.log("boing material pass:", info)


def clean_dish(kit, ctx, R):
    cfg = _cfg(ctx, "dish")
    if not cfg:
        return
    col = R["bc"][..., :3].astype(np.float64)
    face, pos = R["pad_face"], R["pad_pos"]
    has = face >= 0
    p = np.nan_to_num(pos, nan=1e6)
    cx, cz = cfg.get("centre", [0.0, 0.0])
    rad = float(cfg.get("radius_cm", 4.1))
    feather = float(cfg.get("feather_cm", 0.6))
    r = np.hypot(p[..., 0] - cx, p[..., 2] - cz)
    region = has & (r <= rad) & (p[..., 1] <= float(cfg.get("below_y", 4.1)))
    ref = has & (r >= rad + 0.5)
    if not region.any() or not ref.any():
        ctx.problems.warn("boing dish clean-up: no texels in the dish or round it")
        return
    lum = col @ LUM
    ref &= lum >= np.percentile(lum[ref], 40)
    target = np.median(col[ref], axis=0)
    low = _soft_blur(col, region, float(cfg.get("blur_px", 6)))
    wgt = region * (1.0 - _smoothstep(rad - feather, rad, r))
    before = float((low[region] @ LUM).min())
    col = col + wgt[..., None] * (target[None, None, :] - low)
    R["bc"][..., :3] = np.clip(col, 0.0, 1.0)
    info = {"texels": int(region.sum()), "darkest_local_lum_before": round(before, 3),
            "target": "#%02X%02X%02X" % tuple(int(round(x * 255)) for x in target)}
    ctx.meta["dish_cleanup"] = info
    kit.log("boing dish clean-up:", info)


# ============================================================================================ hole patches
def _vkey(co):
    return (round(co[0] * 1e5), round(co[1] * 1e5), round(co[2] * 1e5))


def _flat_groups(bm):
    """The kit's flat caps: connected groups of flat-shaded faces."""
    seen = set()
    groups = []
    for f in bm.faces:
        if f.smooth or f.index in seen:
            continue
        stack = [f]
        seen.add(f.index)
        grp = []
        while stack:
            g = stack.pop()
            grp.append(g)
            for e in g.edges:
                for o in e.link_faces:
                    if not o.smooth and o.index not in seen:
                        seen.add(o.index)
                        stack.append(o)
        groups.append(grp)
    return groups


def _group_loop(grp):
    """The ordered boundary verts of a cap group."""
    gs = set(grp)
    bedges = [e for f in grp for e in f.edges if sum(1 for o in e.link_faces if o in gs) == 1]
    adj = {}
    for e in bedges:
        a, b = e.verts
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)
    start = bedges[0].verts[0]
    loop = [start]
    prev, cur = None, start
    for _ in range(len(bedges) + 2):
        nxt = [v for v in adj[cur] if v is not prev]
        if not nxt:
            break
        n = nxt[0]
        if n is start:
            return loop
        loop.append(n)
        prev, cur = cur, n
    raise RuntimeError("a cap's boundary isn't one simple loop")


def _region_loop(me, sel):
    """The rim of a region of faces (sel: a bool per face), by position (glTF splits vertices along UV seams):
    the ordered position keys of the one loop between the region and the rest, and a position per key."""
    co = {}
    count = {}
    for p in me.polygons:
        ks = []
        for vi in p.vertices:
            c = me.vertices[vi].co
            k = _vkey(c)
            co[k] = c.copy()
            ks.append(k)
        for i in range(len(ks)):
            a, b = ks[i], ks[(i + 1) % len(ks)]
            e = (a, b) if a < b else (b, a)
            s, o = count.get(e, (0, 0))
            count[e] = (s + 1, o) if sel[p.index] else (s, o + 1)
    rim = [e for e, (s, o) in count.items() if s >= 1 and o >= 1]
    adj = {}
    for a, b in rim:
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)
    if not rim or any(len(v) != 2 for v in adj.values()):
        raise RuntimeError("the region's rim isn't one simple loop")
    start = rim[0][0]
    loop = [start]
    prev, cur = None, start
    while True:
        nxt = [k for k in adj[cur] if k != prev]
        n = nxt[0] if prev is not None else adj[cur][0]
        if n == start:
            break
        loop.append(n)
        prev, cur = cur, n
        if len(loop) > len(rim):
            raise RuntimeError("the region's rim isn't one simple loop")
    if len(loop) != len(rim):
        raise RuntimeError(f"the region's rim has {len(rim)} edges but its loop {len(loop)}: more than one loop")
    return loop, co


def _sphere_fit(p):
    A = np.c_[2 * p, np.ones(len(p))]
    b = (p ** 2).sum(1)
    sol, *_ = np.linalg.lstsq(A, b, rcond=None)
    c = sol[:3]
    return c, math.sqrt(max(sol[3] + (c ** 2).sum(), 0.0))


def _quad_terms(u, v):
    return np.stack([np.ones_like(u), u, v, u * u, u * v, v * v], -1)


def _fit_quadric(u, v, hh, wt):
    """h(u, v) as a quadric, least squares, dropping outliers (the smile's groove, socket rims) twice."""
    keep = np.ones(len(u), dtype=bool)
    sol = np.zeros(6)
    for _ in range(3):
        A = _quad_terms(u[keep], v[keep]) * wt[keep, None]
        sol, *_ = np.linalg.lstsq(A, hh[keep] * wt[keep], rcond=None)
        res = np.abs(_quad_terms(u, v) @ sol - hh)
        s = max(float(np.sqrt(np.mean(res[keep] ** 2))), 0.02)
        keep = res < 2.5 * s
    return sol


def _quadric_fn(sol):
    def f(u, v):
        return (_quad_terms(u, v) @ sol, sol[1] + 2 * sol[3] * u + sol[4] * v,
                sol[2] + sol[4] * u + 2 * sol[5] * v)
    return f


def _profile_fn(frame, axis_xz, rr, yy):
    """Heights along the frame's normal (straight up) of a surface of revolution about a vertical axis: the
    pad's dish, y(r) sampled at rr."""
    c, e1, e2, _n = frame
    dy_dr = np.gradient(yy, rr)

    def f(u, v):
        p = c[None] + u[:, None] * e1[None] + v[:, None] * e2[None]
        dx, dz = p[:, 0] - axis_xz[0], p[:, 2] - axis_xz[1]
        r = np.maximum(np.hypot(dx, dz), 1e-6)
        g = np.interp(r, rr, dy_dr)
        return (np.interp(r, rr, yy) - c[1], g * (dx * e1[0] + dz * e1[2]) / r, g * (dx * e2[0] + dz * e2[2]) / r)
    return f


def _seg_dist(p, a, b):
    """Distance from points p (n, 3) to the closest of the segments a[i]-b[i] (m, 3)."""
    out = np.empty(len(p))
    ab = b - a
    ll = np.maximum((ab ** 2).sum(-1), 1e-12)
    for s in range(0, len(p), 4096):
        q = p[s:s + 4096]
        t = np.clip(((q[:, None, :] - a[None]) * ab[None]).sum(-1) / ll[None], 0, 1)
        out[s:s + 4096] = np.linalg.norm(q[:, None, :] - (a[None] + t[..., None] * ab[None]), axis=-1).min(1)
    return out


def _fill(P, frame, hfun, rim_n, edge_cm=0.75, fade_cm=1.0, rim_blend=True):
    """Triangles filling the closed rim loop P (n, 3 kit cm) on the surface hfun(u, v) -> (height, dh/du, dh/dv)
    over the frame (centre, e1, e2, normal). Returns verts (m, 3), triangles (facing the normal), each vert's
    rim index (-1 inside) and each vert's normal (unit, kit): the surface's, or with rim_blend the rim's own
    normals fading into the surface's."""
    c, e1, e2, n = frame
    d = P - c
    uv = np.stack([d @ e1, d @ e2], 1)
    hh = d @ n
    area = 0.5 * float(np.sum(uv[:, 0] * np.roll(uv[:, 1], -1) - np.roll(uv[:, 0], -1) * uv[:, 1]))
    order = list(range(len(P))) if area > 0 else list(range(len(P)))[::-1]
    tris = tessellate_polygon([[Vector((float(uv[i, 0]), float(uv[i, 1]), 0.0)) for i in order]])
    bm2 = bmesh.new()
    vs = [bm2.verts.new((float(uv[i, 0]), float(uv[i, 1]), 0.0)) for i in order]
    for v in vs:
        v.tag = True
    # by place: bmesh operators leave older Python references to the verts unequal to fresh ones
    rim_of = {(v.co.x, v.co.y): i for v, i in zip(vs, order)}
    for t in tris:
        a, b, cc = (vs[k] for k in t)
        sa = (b.co.x - a.co.x) * (cc.co.y - a.co.y) - (b.co.y - a.co.y) * (cc.co.x - a.co.x)
        try:
            bm2.faces.new([a, b, cc] if sa > 0 else [a, cc, b])
        except ValueError:
            pass
    for _ in range(8):
        long = [e for e in bm2.edges if not e.is_boundary and e.calc_length() > edge_cm]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm2, edges=long, cuts=1, use_grid_fill=False)
        bmesh.ops.triangulate(bm2, faces=bm2.faces[:])
    inner = [e for e in bm2.edges if not e.is_boundary]
    if inner:
        bmesh.ops.beautify_fill(bm2, faces=bm2.faces[:], edges=inner)

    def flipped():
        for f in bm2.faces:
            a, b, cc = (lp.vert.co for lp in f.loops)
            if (b.x - a.x) * (cc.y - a.y) - (b.y - a.y) * (cc.x - a.x) <= 1e-9:
                return True
        return False

    for _ in range(4):     # relax the inner verts
        saved = {v: v.co.copy() for v in bm2.verts if not v.tag}
        for v in saved:
            nb = [e.other_vert(v).co for e in v.link_edges]
            if nb:
                avg = sum(nb, Vector((0, 0, 0))) / len(nb)
                v.co = v.co.lerp(avg, 0.5)
        if flipped():
            for v, co in saved.items():
                v.co = co
            break
    bm2.verts.index_update()
    V2 = np.array([[v.co.x, v.co.y] for v in bm2.verts])
    rim_idx = np.array([rim_of.get((v.co.x, v.co.y), -1) if v.tag else -1 for v in bm2.verts])
    tri = [[lp.vert.index for lp in f.loops] for f in bm2.faces]
    bm2.free()
    # heights: the surface model, plus the rim's own offset from it, fading in from the rim
    dev = hh - hfun(uv[:, 0], uv[:, 1])[0]
    du = V2[:, None, :] - uv[None, :, :]
    dist = np.linalg.norm(du, axis=-1)
    wgt = 1.0 / (dist ** 2 + 1e-4)
    idw = (wgt * dev[None]).sum(1) / wgt.sum(1)
    dmin = dist.min(1)
    Hm, Hu, Hv = hfun(V2[:, 0], V2[:, 1])
    H = Hm + idw * np.exp(-(dmin / fade_cm) ** 2)
    V = c + V2[:, :1] * e1 + V2[:, 1:2] * e2 + H[:, None] * n
    N = -Hu[:, None] * e1 - Hv[:, None] * e2 + n
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    # rim verts: exactly the rim; with rim_blend, the rim's own normals blend in from the rim over 0.8 cm
    nearest = dist.argmin(1)
    for k in range(len(V)):
        if rim_idx[k] >= 0:
            V[k] = P[rim_idx[k]]
            if rim_blend:
                N[k] = rim_n[rim_idx[k]]
        elif rim_blend:
            t = min(1.0, dmin[k] / 0.8)
            m = rim_n[nearest[k]] * (1 - t) + N[k] * t
            N[k] = m / np.linalg.norm(m)
    return V, tri, rim_idx, N


def _frame_of(P, rim_n):
    """A frame for a hole: its centre, two axes across it and its normal (outward, by the rim's normals)."""
    c = P.mean(0)
    n = np.linalg.svd(P - c)[2][2]
    if np.dot(n, rim_n.mean(0)) < 0:
        n = -n
    e1 = np.cross(n, [0.0, 1.0, 0.0])
    if np.linalg.norm(e1) < 1e-6:
        e1 = np.cross(n, [1.0, 0.0, 0.0])
    e1 /= np.linalg.norm(e1)
    return c, e1, np.cross(n, e1), n


# --------------------------------------------------------------------------------------- texture helpers
def _grow(mask, r):
    """Dilate a bool mask by r texels (a square)."""
    if r <= 0:
        return mask.copy()
    return _box_blur(mask.astype(np.float64), int(r)) > 1e-9


def _bary(p, a, b, c):
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11 = (v0 * v0).sum(1), (v0 * v1).sum(1), (v1 * v1).sum(1)
    d20, d21 = (v2 * v0).sum(1), (v2 * v1).sum(1)
    den = np.where(np.abs(d00 * d11 - d01 * d01) < 1e-18, 1e-18, d00 * d11 - d01 * d01)
    v = (d11 * d20 - d01 * d21) / den
    w = (d00 * d21 - d01 * d20) / den
    out = np.clip(np.stack([1.0 - v - w, v, w], 1), 0.0, 1.0)
    return out / np.maximum(out.sum(1, keepdims=True), 1e-12)


def _tri_frames(P0, P1, P2, U0, U1, U2):
    """Each triangle's tangent frame from its UVs: unit tangent (along +u), unit normal, and the sign that
    makes the bitangent (along +v) = sign * normal x tangent, as glTF's tangent w."""
    d1, d2 = P1 - P0, P2 - P0
    a1, a2 = U1 - U0, U2 - U0
    det = a1[:, 0] * a2[:, 1] - a2[:, 0] * a1[:, 1]
    det = np.where(np.abs(det) < 1e-14, 1e-14, det)
    T = (d1 * a2[:, 1:2] - d2 * a1[:, 1:2]) / det[:, None]
    B = (d2 * a1[:, 0:1] - d1 * a2[:, 0:1]) / det[:, None]
    N = np.cross(d1, d2)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    T = T - N * (T * N).sum(1, keepdims=True)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
    s = np.where((np.cross(N, T) * B).sum(1) >= 0, 1.0, -1.0)
    return T, N, s


def _orth(T, N):
    T = T - N * (T * N).sum(1, keepdims=True)
    return T / np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)


def _unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)


def _uv_islands(me, uvs, lv):
    """Each face's UV island: faces joined where they share a vertex at the same UV."""
    nfc = len(me.polygons)
    ls = np.empty(nfc, dtype=np.int64)
    me.polygons.foreach_get("loop_start", ls)
    lc = np.empty(nfc, dtype=np.int64)
    me.polygons.foreach_get("loop_total", lc)
    lface = np.empty(len(lv), dtype=np.int64)
    for f in range(nfc):
        lface[ls[f]:ls[f] + lc[f]] = f
    parent = list(range(nfc))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    q = np.round(uvs * 1e5).astype(np.int64)
    first = {}
    for li in range(len(lv)):
        f = int(lface[li])
        g = first.setdefault((int(lv[li]), int(q[li, 0]), int(q[li, 1])), f)
        if g != f:
            ra, rb = find(f), find(g)
            if ra != rb:
                parent[ra] = rb
    return np.array([find(i) for i in range(nfc)], dtype=np.int64)


def _true_normals(R, part, donor):
    """The normal the texture shows at every texel of a part (its normal map over the normals the mesh
    interpolates there), kit space, and each texel's UV island; kept on the donor."""
    face = R[f"{part}_face"]
    ys, xs = np.nonzero(face >= 0)
    t = R[f"{part}_x"]["lt"][ys, xs]
    b = R[f"{part}_x"]["bary"][ys, xs]
    N, T, sg = _frames_at(donor.lt_all, donor.lt_tan, donor.lt_sgn, donor.cn, t, b)
    img = np.zeros(face.shape + (3,))
    img[ys, xs] = _decode(R["nm"][ys, xs, :3] * 2.0 - 1.0, N, T, sg)
    isl = np.full(face.shape, -1, dtype=np.int64)
    isl[ys, xs] = donor.face_isl[face[ys, xs]]
    donor.ntrue, donor.isl = img, isl


def _isl_avg(img, isl, uv, want, radius, sigma):
    """Gaussian means of img (h, w, 3) round UVs, over the texels of each point's own UV island only; the
    weight found (0 where none)."""
    h, w = isl.shape
    x = uv[:, 0] * w - 0.5
    y = uv[:, 1] * h - 0.5
    xi, yi = np.round(x).astype(int), np.round(y).astype(int)
    acc = np.zeros((len(uv), 3))
    ws = np.zeros(len(uv))
    for dy in range(-radius, radius + 1):
        yy = np.clip(yi + dy, 0, h - 1)
        for dx in range(-radius, radius + 1):
            xx = np.clip(xi + dx, 0, w - 1)
            wt = np.exp(-((yy - y) ** 2 + (xx - x) ** 2) / (2.0 * sigma * sigma)) * (isl[yy, xx] == want)
            acc += img[yy, xx] * wt[:, None]
            ws += wt
    return acc / np.maximum(ws, 1e-12)[:, None], ws


def _detail_world(nt, nl, Td, Rm, Na):
    """The donor's fine detail (its shown normal nt over that normal's local mean nl, in a frame on its
    tangent Td) laid over the target's smooth normal Na: the normal the target should show (kit axes). The
    donor sits at Rm @ (target - pivot) + pivot."""
    Ta_d = _orth(Td, nl)
    Wa_d = np.cross(nl, Ta_d)
    a, b, c = (nt * Ta_d).sum(1), (nt * Wa_d).sum(1), (nt * nl).sum(1)
    Ta = _orth(Td @ Rm, Na)             # the donor's tangent carried back to the target
    Wa = np.cross(Na, Ta)
    return _unit(a[:, None] * Ta + b[:, None] * Wa + c[:, None] * Na)


def _mikk(me, T_tri, lt):
    """Each loop's MikkTSpace tangent and bitangent sign, as Blender renders and exports them (kit axes). A loop
    Blender leaves without one takes its triangle's own tangent."""
    try:
        me.calc_tangents(uvmap=me.uv_layers.active.name)
    except RuntimeError:
        tg, sg = None, None
    else:
        tg = np.empty(len(me.loops) * 3)
        me.loops.foreach_get("tangent", tg)
        sg = np.empty(len(me.loops))
        me.loops.foreach_get("bitangent_sign", sg)
        me.free_tangents()
        tg = _b_to_kit(tg.reshape(-1, 3))
    own = np.zeros((len(me.loops), 3))
    for i in range(3):
        own[lt[:, i]] = T_tri
    if tg is None:
        return own, np.ones(len(me.loops))
    bad = np.linalg.norm(tg, axis=1) < 1e-6
    tg[bad] = own[bad]
    return tg, np.where(sg < 0, -1.0, 1.0)


def _frames_at(lt_all, tan, sgn, cn, lt, bary):
    """The normal, tangent and bitangent sign a renderer interpolates at texels (their loop triangles and
    weights) from each loop's normal, tangent and sign."""
    L = lt_all[np.maximum(lt, 0)]
    b = np.asarray(bary, dtype=np.float64)
    N = _unit((b[:, :, None] * cn[L]).sum(1))
    T = (b[:, :, None] * tan[L]).sum(1)
    T = T - N * (T * N).sum(1, keepdims=True)
    weak = np.linalg.norm(T, axis=1) < 1e-4
    if weak.any():          # tangents that cancel out: the corner with the strongest one
        Lw = L[weak]
        kk = np.argmax(np.linalg.norm(tan[Lw], axis=2), axis=1)
        tw = tan[Lw[np.arange(len(Lw)), kk]]
        T[weak] = tw - N[weak] * (tw * N[weak]).sum(1, keepdims=True)
    return N, _unit(T), sgn[L[:, 0]]


def _decode(ts, N, T, sg):
    """The normals tangent-space values show in the basis (T, sign * N x T, N)."""
    B = sg[:, None] * np.cross(N, T)
    return _unit(ts[:, :1] * T + ts[:, 1:2] * B + ts[:, 2:3] * N)


def _encode(n, N, T, sg):
    """The tangent-space values (unit, on the outside) that the basis (T, sign * N x T, N) turns into n."""
    B = sg[:, None] * np.cross(N, T)
    BN, NT, TB = np.cross(B, N), np.cross(N, T), np.cross(T, B)
    det = (T * BN).sum(1)
    det = np.where(np.abs(det) < 1e-6, np.where(det < 0, -1e-6, 1e-6), det)
    ts = np.stack([(n * BN).sum(1), (n * NT).sum(1), (n * TB).sum(1)], 1) / det[:, None]
    ts = _unit(ts)
    ts[:, 2] = np.maximum(ts[:, 2], 0.02)
    return _unit(ts)


def _sample(img, uv, mask):
    """Bilinear samples of img (h, w, c) at UVs, from the texels in mask only (the nearest texel where none
    of the four is)."""
    h, w = mask.shape
    x = uv[:, 0] * w - 0.5
    y = uv[:, 1] * h - 0.5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - x0, y - y0
    acc = np.zeros((len(uv), img.shape[2]))
    ws = np.zeros(len(uv))
    for dy, dx, wt in ((0, 0, (1 - fx) * (1 - fy)), (0, 1, fx * (1 - fy)), (1, 0, (1 - fx) * fy), (1, 1, fx * fy)):
        yy, xx = np.clip(y0 + dy, 0, h - 1), np.clip(x0 + dx, 0, w - 1)
        m = mask[yy, xx] * wt
        acc += img[yy, xx] * m[:, None]
        ws += m
    out = acc / np.maximum(ws, 1e-12)[:, None]
    none = ws < 1e-9
    if none.any():
        yy = np.clip(np.round(y[none]).astype(int), 0, h - 1)
        xx = np.clip(np.round(x[none]).astype(int), 0, w - 1)
        out[none] = img[yy, xx]
    return out


def _raster_tris(px, tris, h, w):
    """The texels inside triangles given in pixel coordinates (texel j's centre at j): rows, cols, triangle and
    barycentric weights, each texel once."""
    rows, cols, tid, bary = [], [], [], []
    for ti, (a, b, c) in enumerate(tris):
        t = px[[a, b, c]]
        x0, x1 = int(max(0, math.floor(t[:, 0].min()))), int(min(w - 1, math.ceil(t[:, 0].max())))
        y0, y1 = int(max(0, math.floor(t[:, 1].min()))), int(min(h - 1, math.ceil(t[:, 1].max())))
        if x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1, dtype=float), np.arange(y0, y1 + 1, dtype=float))
        (ax, ay), (bx, by), (cx, cy) = t
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-12:
            continue
        l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / d
        l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / d
        l3 = 1.0 - l1 - l2
        ins = (l1 >= -1e-3) & (l2 >= -1e-3) & (l3 >= -1e-3)
        if not ins.any():
            continue
        rows.append(Y[ins].astype(int))
        cols.append(X[ins].astype(int))
        tid.append(np.full(int(ins.sum()), ti))
        bary.append(np.clip(np.stack([l1[ins], l2[ins], l3[ins]], 1), 0, 1))
    if not rows:
        return (np.zeros(0, int),) * 3 + (np.zeros((0, 3)),)
    rows, cols, tid, bary = np.concatenate(rows), np.concatenate(cols), np.concatenate(tid), np.concatenate(bary)
    _, first = np.unique(rows * w + cols, return_index=True)
    bary = bary[first] / np.maximum(bary[first].sum(1, keepdims=True), 1e-12)
    return rows[first], cols[first], tid[first], bary


class _Atlas:
    """Free texture space for the patches' own UVs, outside every texel the body and pad use (with a
    margin for gutters)."""

    def __init__(self, used, margin):
        self.m = int(margin)
        self.occ = _grow(used, self.m)
        self.taken = []

    def take(self, rows, cols):
        h, w = self.occ.shape
        bh, bw = rows + 2 * self.m, cols + 2 * self.m
        if bh > h or bw > w:
            return None
        S = np.zeros((h + 1, w + 1), dtype=np.int64)
        S[1:, 1:] = self.occ.astype(np.int64).cumsum(0).cumsum(1)
        tot = S[bh:, bw:] - S[:-bh, bw:] - S[bh:, :-bw] + S[:-bh, :-bw]
        free = tot == 0
        if not free.any():
            return None
        g = 3        # snug against what is already there, to keep big spaces whole
        occ_p = np.pad(self.occ, g, constant_values=True)
        Sp = np.zeros((h + 2 * g + 1, w + 2 * g + 1), dtype=np.int64)
        Sp[1:, 1:] = occ_p.astype(np.int64).cumsum(0).cumsum(1)
        BH, BW = bh + 2 * g, bw + 2 * g
        snug = Sp[BH:, BW:] - Sp[:-BH, BW:] - Sp[BH:, :-BW] + Sp[:-BH, :-BW]
        snug = np.where(free, snug, -1)
        y, x = np.unravel_index(int(np.argmax(snug)), snug.shape)
        self.occ[y:y + bh, x:x + bw] = True
        self.taken.append((int(y), int(x), int(bh), int(bw)))
        return int(y) + self.m, int(x) + self.m


class _Donor:
    """A part's surface for reading texture at points: a BVH over its triangles (some faces left out), each
    triangle's UVs, face and tangent frame (kit cm)."""

    def __init__(self, kit, obj, leave_out=()):
        me = obj.data
        me.calc_loop_triangles()
        self.kc = _kit_co(kit, obj)
        uvs = np.empty(len(me.loops) * 2)
        me.uv_layers.active.data.foreach_get("uv", uvs)
        uvs = uvs.reshape(-1, 2)
        lv = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get("vertex_index", lv)
        lt = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
        me.loop_triangles.foreach_get("loops", lt)
        lt = lt.reshape(-1, 3)
        lp = np.empty(len(me.loop_triangles), dtype=np.int64)
        me.loop_triangles.foreach_get("polygon_index", lp)
        # every face's frame, by its first triangle (for texels of this part read as targets)
        T, N, s = _tri_frames(*(self.kc[lv[lt[:, i]]] for i in range(3)), *(uvs[lt[:, i]] for i in range(3)))
        first = np.full(len(me.polygons), -1, dtype=np.int64)
        first[lp[::-1]] = np.arange(len(lp))[::-1]
        self.face_T, self.face_N, self.face_s = T[first], N[first], s[first]
        cn = np.empty(len(me.loops) * 3)
        me.corner_normals.foreach_get("vector", cn)
        self.cn = _b_to_kit(cn.reshape(-1, 3))
        self.lt_all, self.T_all, self.s_all = lt, T, s
        self.face_isl = _uv_islands(me, uvs, lv)
        self.lt_tan, self.lt_sgn = _mikk(me, T, lt)
        self.ntrue = self.isl = None
        out = set(int(i) for i in leave_out)
        keep = np.array([i for i in range(len(lp)) if int(lp[i]) not in out], dtype=np.int64)
        self.tv = lv[lt[keep]]
        self.tuv = uvs[lt[keep]]
        self.tpoly = lp[keep]
        self.T, self.N, self.s = T[keep], N[keep], s[keep]
        self.bvh = BVHTree.FromPolygons([Vector(p) for p in self.kc], self.tv.tolist(), all_triangles=True)

    def lookup(self, Q):
        """Nearest points on the surface: triangle index (-1 where none), UV, distance (cm)."""
        n = len(Q)
        ti = np.full(n, -1, dtype=np.int64)
        loc = np.zeros((n, 3))
        dist = np.full(n, np.inf)
        fn = self.bvh.find_nearest
        for i in range(n):
            lo, _nr, idx, d = fn(Vector(Q[i]))
            if lo is not None:
                ti[i], loc[i], dist[i] = idx, lo, d
        uv = np.zeros((n, 2))
        ok = ti >= 0
        if ok.any():
            t = ti[ok]
            P = self.kc[self.tv[t]]
            b = _bary(loc[ok], P[:, 0], P[:, 1], P[:, 2])
            uv[ok] = (b[:, :, None] * self.tuv[t]).sum(1)
        return ti, uv, dist


def _rotations(pivot, centre, turn=(15, 125), step=5, psi_step=15):
    """Turns about axes through the pivot square to the line from the pivot to the hole (kit): (deg, psi, R)."""
    r = centre - pivot
    r = r / np.linalg.norm(r)
    s1 = np.cross(r, [0.0, 1.0, 0.0])
    if np.linalg.norm(s1) < 1e-6:
        s1 = np.cross(r, [1.0, 0.0, 0.0])
    s1 /= np.linalg.norm(s1)
    s2 = np.cross(r, s1)
    out = []
    for psi in range(0, 360, psi_step):
        a = s1 * math.cos(math.radians(psi)) + s2 * math.sin(math.radians(psi))
        for ang in range(int(turn[0]), int(turn[1]) + 1, step):
            out.append((ang, psi, np.array(Matrix.Rotation(math.radians(ang), 3, Vector(a)))))
    return out


def _turns_about_y(turn=(90, 270), step=5):
    out = []
    for ang in range(int(turn[0]), int(turn[1]) + 1, step):
        out.append((ang, 0, np.array(Matrix.Rotation(math.radians(ang), 3, Vector((0.0, 1.0, 0.0))))))
    return out


def _highpass(R, cls, used, sigma):
    """Fine detail of the base colour and metal-rough maps: each texel minus a soft blur over the texels of
    its own kind (paint, band brass, pad), so no kind bleeds into another's detail."""
    out = {}
    for key in ("bc", "mr"):
        a = R[key][..., :3]
        low = np.zeros_like(a)
        for c in (1, 2, 3):
            m = (cls == c) & used
            if m.any():
                low[m] = _soft_blur(a, m, sigma)[m]
        out[key] = a - low
    return out


def _idw(pos, S, vals, power=2.0):
    """Inverse-distance weighted values at pos (n, 3) from samples S (m, 3)."""
    out = np.empty((len(pos), vals.shape[1]))
    for s in range(0, len(pos), 2048):
        d2 = ((pos[s:s + 2048, None, :] - S[None]) ** 2).sum(-1)
        wt = 1.0 / (d2 + 1e-4) ** (power / 2)
        out[s:s + 2048] = (wt @ vals) / wt.sum(1, keepdims=True)
    return out


def _uv_block(atlas, V, frame, density, h, w):
    """A free texture block for a patch and its UVs: a planar projection across the hole at the surface's own
    texel density. Returns the UVs (n, 2) or None."""
    c, e1, e2, _n = frame
    u, v = (V - c) @ e1, (V - c) @ e2
    cols = int(math.ceil((u.max() - u.min()) * density)) + 2
    rows = int(math.ceil((v.max() - v.min()) * density)) + 2
    at = atlas.take(rows, cols)
    if at is None:
        return None
    y0, x0 = at
    X = x0 + 1.0 + (u - u.min()) * density
    Y = y0 + 1.0 + (v - v.min()) * density
    return np.stack([(X + 0.5) / w, (Y + 0.5) / h], 1)


def _density(donor, polys, h, w):
    """Texels per cm on the given faces (their UV area over their surface area)."""
    m = np.isin(donor.tpoly, polys)
    if not m.any():
        return None
    P = donor.kc[donor.tv[m]]
    U = donor.tuv[m] * [w, h]
    a3 = 0.5 * np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1).sum()
    d1, d2 = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]
    a2 = 0.5 * np.abs(d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]).sum()
    return math.sqrt(a2 / max(a3, 1e-9))


def _content(R, hp, tgt, low, donor, dmask, piv, Rm):
    """What each target texel becomes, worked out before anything is written: the clean colour round the hole
    (low, smooth) plus the donor's fine detail, the donor's metal, and the normal to show (the donor's normal
    detail over the smooth normal). Returns that, with the texel's weight and rim distance, and the farthest
    the donor points sat from the donor's surface."""
    Q = piv + (tgt["pos"] - piv) @ Rm.T
    ti, uv, dist = donor.lookup(Q)
    ok = ti >= 0
    t = np.where(ok, ti, 0)
    hb = _sample(hp["bc"], uv, dmask)
    hm = _sample(hp["mr"], uv, dmask)
    mr_d = _sample(R["mr"][..., :3], uv, dmask)
    want = donor.face_isl[donor.tpoly[t]]
    nt, wt = _isl_avg(donor.ntrue, donor.isl, uv, want, 1, 0.7)
    nl, wl = _isl_avg(donor.ntrue, donor.isl, uv, want, int(math.ceil(2.0 * donor.nsig)), donor.nsig)
    nt = np.where(wt[:, None] > 1e-9, nt, donor.N[t])
    nl = np.where(wl[:, None] > 1e-9, nl, nt)
    nf = _detail_world(_unit(nt), _unit(nl), donor.T[t], Rm, tgt["Na"])
    bc = np.clip(low["bc"] + hb, 0, 1)
    mr = np.clip(np.c_[low["mr"][:, 0] + hm[:, 0], low["mr"][:, 1] + hm[:, 1], mr_d[:, 2]], 0, 1)
    out = {"ys": tgt["ys"], "xs": tgt["xs"], "w": tgt["w"] * ok, "d": tgt["d"], "new": tgt["new"],
           "bc": bc, "mr": mr, "nf": nf}
    return out, (float(np.nanmax(np.where(ok, dist, np.nan))) if ok.any() else None)


class _Frames:
    """A part's mesh as it is now, as a renderer reads its maps: each texel's face, loop triangle and weights,
    and each loop's normal, MikkTSpace tangent and sign (kit axes)."""

    def __init__(self, kit, obj, w, h):
        ex = {}
        self.face, self.pos = texel_raster(kit, obj, w, h, ex)
        self.lt, self.bary = ex["lt"], ex["bary"]
        me = obj.data
        lt = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
        me.loop_triangles.foreach_get("loops", lt)
        self.lt_all = lt.reshape(-1, 3)
        cn = np.empty(len(me.loops) * 3)
        me.corner_normals.foreach_get("vector", cn)
        self.cn = _b_to_kit(cn.reshape(-1, 3))
        uvs = np.empty(len(me.loops) * 2)
        me.uv_layers.active.data.foreach_get("uv", uvs)
        uvs = uvs.reshape(-1, 2)
        lv = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get("vertex_index", lv)
        kc = _kit_co(kit, obj)
        T, _N, _s = _tri_frames(*(kc[lv[self.lt_all[:, i]]] for i in range(3)),
                                *(uvs[self.lt_all[:, i]] for i in range(3)))
        self.tan, self.sgn = _mikk(me, T, self.lt_all)

    def at(self, ys, xs):
        lt = self.lt[ys, xs]
        N, T, sg = _frames_at(self.lt_all, self.tan, self.sgn, self.cn, lt, self.bary[ys, xs])
        return lt >= 0, N, T, sg


def _write_patches(R, part, donor, fr, outs, written):
    """Write the worked-out patches into the maps. A texel of the part whose normal or tangent changed with the
    mesh is first rewritten to show what it showed before. Where two holes' rings overlap, each hole's values
    are blended by closeness to its own rim (so every rim meets its own patch), and the ring fades back to the
    old texel by its weight. Normals are written against the finished mesh's own normals and tangents."""
    h, w = R["bc"].shape[:2]
    ys, xs = np.nonzero((R[f"{part}_face"] >= 0) & (fr.face >= 0))
    N0, T0, s0 = _frames_at(donor.lt_all, donor.lt_tan, donor.lt_sgn, donor.cn, R[f"{part}_x"]["lt"][ys, xs],
                            R[f"{part}_x"]["bary"][ys, xs])
    _ok, N1, T1, s1 = fr.at(ys, xs)
    moved = ((N0 * N1).sum(1) < 0.999999) | ((T0 * T1).sum(1) < 0.999999) | (s0 != s1)
    ys, xs = ys[moved], xs[moved]
    shown = _decode(R["nm"][ys, xs, :3] * 2.0 - 1.0, N0[moved], T0[moved], s0[moved])
    R["nm"][ys, xs, :3] = (_encode(shown, N1[moved], T1[moved], s1[moved]) + 1.0) * 0.5
    refit = int(moved.sum())
    if not outs:
        return refit, 0
    cat = {k: np.concatenate([o[k] for o in outs]) for k in ("ys", "xs", "w", "d", "new", "bc", "mr", "nf")}
    key = cat["ys"].astype(np.int64) * w + cat["xs"]
    uk, inv = np.unique(key, return_inverse=True)
    om = 1.0 / (cat["d"] + 0.05) ** 2
    som = np.bincount(inv, om, len(uk))

    def blend(v):
        return np.stack([np.bincount(inv, om * v[:, c], len(uk)) for c in range(v.shape[1])], 1) / som[:, None]

    bc, mr, nf = blend(cat["bc"]), blend(cat["mr"]), _unit(blend(cat["nf"]))
    W = np.zeros(len(uk))
    np.maximum.at(W, inv, cat["w"])
    new = np.zeros(len(uk), dtype=bool)
    np.logical_or.at(new, inv, cat["new"])
    uy, ux = uk // w, uk % w
    ok, N1, T1, s1 = fr.at(uy, ux)
    m = ok & (W > 0)
    uy, ux, W, bc, mr, nf, new, N1, T1, s1 = (a[m] for a in (uy, ux, W, bc, mr, nf, new, N1, T1, s1))
    Wc = W[:, None]
    shown = _decode(R["nm"][uy, ux, :3] * 2.0 - 1.0, N1, T1, s1)
    R["nm"][uy, ux, :3] = (_encode(_unit(Wc * nf + (1 - Wc) * shown), N1, T1, s1) + 1.0) * 0.5
    R["bc"][uy, ux, :3] = Wc * bc + (1 - Wc) * R["bc"][uy, ux, :3]
    R["mr"][uy, ux, :3] = Wc * mr + (1 - Wc) * R["mr"][uy, ux, :3]
    for k in ("bc", "mr", "nm"):
        R[k][uy, ux, 3] = np.where(new, 1.0, R[k][uy, ux, 3])
    written[uy, ux] = True
    return refit, int(len(uy))


def _pick_turn(donor, bad_tri, pts, piv, turns, max_cm, hp, dmask, lowmask_fn):
    """The turn whose donor points all land on clean surface, with the most typical fine detail."""
    best = None
    feasible = 0
    for ang, psi, Rm in turns:
        Q = piv + (pts - piv) @ Rm.T
        ti, uv, dist = donor.lookup(Q)
        if (ti < 0).any() or (dist > max_cm).any() or bad_tri[ti].any():
            continue
        feasible += 1
        hb = _sample(hp["bc"], uv, dmask) @ LUM
        cost = abs(math.log(max(float(hb.std()), 1e-6) / hp["typ"])) + 0.15 * math.radians(ang) \
            + 5.0 * float(lowmask_fn(uv).mean())
        if best is None or cost < best[0]:
            best = (cost, ang, psi, Rm)
    return best, feasible


def _gutters(R, written, used, steps=4):
    """Spread the changed texels' values into the empty texels next to them, a texel a step."""
    have = written.copy()
    free = ~(used | written)
    for _ in range(steps):
        grow = np.zeros_like(have)
        acc = {k: np.zeros(R[k].shape) for k in ("bc", "mr", "nm")}
        cnt = np.zeros(have.shape)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sh = np.roll(have, (dy, dx), (0, 1))
            for k in acc:
                acc[k] += np.roll(R[k], (dy, dx), (0, 1)) * sh[..., None]
            cnt += sh
        grow = free & (cnt > 0) & ~have
        if not grow.any():
            break
        for k in acc:
            R[k][grow] = acc[k][grow] / cnt[grow][:, None]
        have |= grow
        free &= ~grow
    return int((have & ~written).sum())


# ------------------------------------------------------------------------------------------ the body's holes
def _corner_normals(me, flat_faces, drop=()):
    """The mesh's corner normals by (vertex place, face centre), and each place's mean over the smooth faces
    that stay."""
    cn = np.empty(len(me.loops) * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    orig_n = {}
    place = {}
    drop = set(int(i) for i in drop)
    for p in me.polygons:
        fk = _vkey(p.center)
        for li in p.loop_indices:
            vk = _vkey(me.vertices[me.loops[li].vertex_index].co)
            orig_n[(vk, fk)] = Vector(cn[li])
            if p.use_smooth and p.index not in flat_faces and p.index not in drop:
                place.setdefault(vk, []).append(cn[li])
    return orig_n, {k: np.mean(v, axis=0) for k, v in place.items()}


def _set_normals(ctx, me, orig_n, patch_n, what):
    normals = []
    missing = 0
    for p in me.polygons:
        fk = _vkey(p.center)
        for li in p.loop_indices:
            vk = _vkey(me.vertices[me.loops[li].vertex_index].co)
            nn = orig_n.get((vk, fk))
            if nn is None:
                nn = patch_n.get(vk)
            if nn is None:
                missing += 1
                nn = p.normal.copy()
            normals.append(tuple(nn))
    me.normals_split_custom_set(normals)
    if missing:
        ctx.problems.warn(f"boing {what}: {missing} corners had no normal to keep and took their face's")


def _close_region(grown, cap, adj, forbid, fcent, centre, radius, tries=6):
    """Add every face the region encloses (within radius of the hole), so its rim is one loop; where an enclosed
    piece holds a face that must stay (the smile), the region is pulled back from it instead."""
    cap = set(cap)
    d = np.linalg.norm(fcent - centre, axis=1)
    ball = set(np.nonzero(d <= radius)[0].tolist())
    edge = [f for f in ball if d[f] > radius - 1.0]
    for _ in range(tries):
        seen = set(f for f in edge if f not in grown)
        stack = list(seen)
        while stack:
            f = stack.pop()
            for g in adj[f]:
                if g in ball and g not in grown and g not in seen:
                    seen.add(g)
                    stack.append(g)
        enclosed = [f for f in ball if f not in grown and f not in seen]
        if not enclosed:
            return grown
        left = set(enclosed)
        retry = False
        while left:
            comp = {left.pop()}
            stack = list(comp)
            while stack:
                f = stack.pop()
                for g in adj[f]:
                    if g in left:
                        left.discard(g)
                        comp.add(g)
                        stack.append(g)
            if any(forbid[f] for f in comp):
                grown = grown - ({g for f in comp for g in adj[f]} - cap)
                retry = True
            else:
                grown = grown | comp
        if not retry:
            return grown
    return None


def _pinch_faces(me, sel):
    """Faces outside a region that touch it at a rim vertex where the rim meets itself (by position)."""
    keys = [[_vkey(me.vertices[vi].co) for vi in p.vertices] for p in me.polygons]
    count = {}
    for fi, ks in enumerate(keys):
        for i in range(len(ks)):
            a, b = ks[i], ks[(i + 1) % len(ks)]
            e = (a, b) if a < b else (b, a)
            s_, o = count.get(e, (0, 0))
            count[e] = (s_ + 1, o) if sel[fi] else (s_, o + 1)
    deg = {}
    for (a, b), (s_, o) in count.items():
        if s_ >= 1 and o >= 1:
            deg[a] = deg.get(a, 0) + 1
            deg[b] = deg.get(b, 0) + 1
    bad = {k for k, d in deg.items() if d != 2}
    return [fi for fi, ks in enumerate(keys) if not sel[fi] and any(k in bad for k in ks)]


def _analytic_normals(frame, hfun, pts):
    c, e1, e2, n = frame
    d = pts - c
    _h, hu, hv = hfun(d @ e1, d @ e2)
    N = n[None] - hu[:, None] * e1[None] - hv[:, None] * e2[None]
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


def _b_to_kit(n):
    return np.stack([n[..., 0], n[..., 2], -n[..., 1]], -1)


def _add_patch_faces(kit, bm, obj, V, N, tri, uv, mat, patch_n, rim_idx=None, rim_co=None):
    """The patch's faces in the bmesh. Rim verts (rim_idx >= 0) take the kept rim vertex's own place (rim_co,
    object space) bit for bit, so the seam has no crack."""
    uvl = bm.loops.layers.uv.active
    inv = obj.matrix_world.inverted()
    bverts = []
    for k, (x, nn) in enumerate(zip(V, N)):
        if rim_idx is not None and rim_co is not None and rim_idx[k] >= 0:
            bv = bm.verts.new(rim_co[rim_idx[k]].copy())
        else:
            bv = bm.verts.new(inv @ kit.B(x))
        bverts.append(bv)
        patch_n[_vkey(bv.co)] = Vector(kit.Bd(nn))
    made = 0
    for t in tri:
        try:
            f = bm.faces.new([bverts[i] for i in t])
        except ValueError:
            continue
        f.smooth = True
        f.material_index = mat
        for lp, i in zip(f.loops, t):
            lp[uvl].uv = (float(uv[i, 0]), float(uv[i, 1]))
        made += 1
    return made


def _patch_targets(R, part, frame, hfun, V, N, tri, uv, rim_a, rim_b, band, feather, keep_face, donor, smile_soft):
    """The texels a patch writes: its own block (weight 1) and the part's texels round the rim (weight 1
    out to band cm, fading to 0 by band + feather), each with its place (kit cm), its tangent, the normal its
    mesh interpolates there (N) and the surface model's normal (Na)."""
    h, w = R["bc"].shape[:2]
    rows, cols, tid, bary = _raster_tris(uv * [w, h] - 0.5, tri, h, w)
    tri = np.asarray(tri)
    pos = (bary[:, :, None] * V[tri[tid]]).sum(1)
    Nn = (bary[:, :, None] * N[tri[tid]]).sum(1)
    Nn /= np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-9)
    Tt = np.repeat(frame[1][None], len(rows), axis=0)
    face, ppos = R[f"{part}_face"], R[f"{part}_pos"]
    c = frame[0]
    reach = float(np.linalg.norm(rim_a - c, axis=1).max()) + band + feather + 0.3
    near = (face >= 0) & (np.linalg.norm(np.nan_to_num(ppos, nan=1e6) - c, axis=-1) < reach)
    by, bx = np.nonzero(near)
    bf = face[by, bx]
    ok = keep_face[bf]
    by, bx, bf = by[ok], bx[ok], bf[ok]
    bp = ppos[by, bx].astype(np.float64)
    d = _seg_dist(bp, rim_a, rim_b)
    facing = (donor.face_N[bf] @ frame[3]) > 0.0
    sel = (d <= band + feather) & facing
    by, bx, bf, bp, d = by[sel], bx[sel], bf[sel], bp[sel], d[sel]
    wb = 1.0 - _smoothstep(band, band + feather, d)
    if smile_soft is not None:
        wb = wb * (1.0 - smile_soft[by, bx])
    lt = R[f"{part}_x"]["lt"][by, bx]
    bb = R[f"{part}_x"]["bary"][by, bx].astype(np.float64)
    Nb = _unit((bb[:, :, None] * donor.cn[donor.lt_all[lt]]).sum(1))
    allpos = np.r_[pos, bp]
    tgt = {"ys": np.r_[rows, by], "xs": np.r_[cols, bx], "pos": allpos,
           "T": np.r_[Tt, donor.T_all[lt]], "N": np.r_[Nn, Nb], "Na": _analytic_normals(frame, hfun, allpos),
           "s": np.r_[np.ones(len(rows)), donor.s_all[lt]], "w": np.r_[np.ones(len(rows)), wb],
           "d": np.r_[np.zeros(len(rows)), d],
           "new": np.r_[np.ones(len(rows), dtype=bool), np.zeros(len(by), dtype=bool)]}
    return tgt, len(rows), int((wb > 0).sum())


def _ring_samples(R, part, cls_ok, rim_a, rim_b, d0, d1, centre, reach, keep_face, extra=None, n_max=500, seed=7,
                  avoid=()):
    """Clean texels just outside the blended ring, for the smooth colour across the hole: places (kit cm) and
    their colour and metal-rough with the fine detail taken out (only texels of faces that stay, outside the
    rings of the other holes: avoid is (rim a, rim b, reach) of each)."""
    face, ppos = R[f"{part}_face"], R[f"{part}_pos"]
    near = (face >= 0) & (np.linalg.norm(np.nan_to_num(ppos, nan=1e6) - centre, axis=-1) < reach)
    near &= keep_face[np.maximum(face, 0)]
    if extra is not None:
        near &= extra
    near &= cls_ok
    ys, xs = np.nonzero(near)
    p = ppos[ys, xs].astype(np.float64)
    d = _seg_dist(p, rim_a, rim_b)
    m = (d >= d0) & (d <= d1)
    for oa, ob, od in avoid:
        m &= _seg_dist(p, oa, ob) > od
    ys, xs, p = ys[m], xs[m], p[m]
    if len(ys) < 12:
        return None
    lb = R["bc"][ys, xs, :3] - R["hp"]["bc"][ys, xs]
    lm = R["mr"][ys, xs, :3] - R["hp"]["mr"][ys, xs]
    lum = lb @ LUM
    med = float(np.median(lum))
    keep = (lum > 0.8 * med) & (lum < 1.25 * med)
    ys, xs, p, lb, lm = ys[keep], xs[keep], p[keep], lb[keep], lm[keep]
    if len(ys) > n_max:
        idx = np.random.default_rng(seed).choice(len(ys), n_max, replace=False)
        p, lb, lm = p[idx], lb[idx], lm[idx]
    return p, lb, lm


def _ring_normals(R, part, donor, frame, hfun, rim_a, rim_b, d0, d1, centre, reach, keep_face, extra=None,
                  n_max=600, seed=3, avoid=()):
    """The smooth normal the texture shows just outside the blended ring (the shown normal's local mean),
    as offsets from the surface model's normal there: places (kit cm), offsets, and their median angle (deg)."""
    face, ppos = R[f"{part}_face"], R[f"{part}_pos"]
    h, w = face.shape
    near = (face >= 0) & (np.linalg.norm(np.nan_to_num(ppos, nan=1e6) - centre, axis=-1) < reach)
    near &= keep_face[np.maximum(face, 0)]
    if extra is not None:
        near &= extra
    ys, xs = np.nonzero(near)
    p = ppos[ys, xs].astype(np.float64)
    d = _seg_dist(p, rim_a, rim_b)
    m = (d >= d0) & (d <= d1) & ((donor.face_N[face[ys, xs]] @ frame[3]) > 0.2)
    for oa, ob, od in avoid:
        m &= _seg_dist(p, oa, ob) > od
    ys, xs, p = ys[m], xs[m], p[m]
    if len(ys) < 12:
        return None
    if len(ys) > n_max:
        idx = np.random.default_rng(seed).choice(len(ys), n_max, replace=False)
        ys, xs, p = ys[idx], xs[idx], p[idx]
    uvt = np.stack([(xs + 0.5) / w, (ys + 0.5) / h], 1)
    nl, wl = _isl_avg(donor.ntrue, donor.isl, uvt, donor.isl[ys, xs], int(math.ceil(2.0 * donor.nsig)), donor.nsig)
    nl = _unit(nl)
    na = _analytic_normals(frame, hfun, p)
    ang = np.degrees(np.arccos(np.clip((nl * na).sum(1), -1.0, 1.0)))
    return p, nl - na, float(np.median(ang))


def patch_body_holes(kit, ctx, body, R, atlas, written, face_brass, face_lum):
    jobs = _cfg(ctx, "patches", [])
    if not jobs:
        return []
    me = body.data
    nf = len(me.polygons)
    h, w = R["bc"].shape[:2]
    mw = body.matrix_world
    feather = float(_cfg(ctx, "patch_feather_cm", 0.6))
    flat_faces = {p.index for p in me.polygons if not p.use_smooth}
    _o, place_all = _corner_normals(me, flat_faces)
    kc = _kit_co(kit, body)
    fcent = np.array([kit.K(mw @ p.center) for p in me.polygons])
    fnk = np.array([kit.Kd(mw.to_3x3() @ p.normal) for p in me.polygons])
    fverts = [kc[list(p.vertices)] for p in me.polygons]
    adj = kit.face_adjacency(me)
    paint_lum = float(np.median(face_lum[(~face_brass) & (face_lum > 0)]))
    vn = _b_to_kit(np.array([place_all.get(_vkey(x.co), np.zeros(3)) for x in me.vertices]))

    def grow(mask, rings):
        mask = mask.copy()
        for _ in range(rings):
            add = [j for i in np.nonzero(mask)[0] for j in adj[i]]
            mask[add] = True
        return mask

    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    faces0 = list(bm.faces)
    groups = []
    for grp in _flat_groups(bm):
        loop = _group_loop(grp)
        P = np.array([kit.K(mw @ v.co) for v in loop])
        rn = _b_to_kit(np.array([place_all.get(_vkey(v.co), np.zeros(3)) for v in loop]))
        rn /= np.maximum(np.linalg.norm(rn, axis=1, keepdims=True), 1e-9)
        groups.append({"cap": [f.index for f in grp], "mat": grp[0].material_index, "P": P, "rim_n": rn,
                       "centre": P.mean(0), "a": P, "b": np.roll(P, -1, axis=0)})
    holes = []
    for job in jobs:
        for near in job["near"]:
            d = [np.linalg.norm(g["centre"] - np.array(near)) for g in groups]
            if not d or min(d) > 4.0:
                raise kit.SpecError(f"boing patches: no capped hole within 4 cm of {near} ({job['name']})")
            g = groups[int(np.argmin(d))]
            if g.get("job"):
                raise kit.SpecError(f"boing patches: two holes in the spec take the same cap at {near}")
            g["job"] = job
            holes.append(g)
    cand_smile = ((face_lum < 0.62 * paint_lum) & (fcent[:, 1] > 29.0) & (fcent[:, 1] < 34.6) &
                  (fcent[:, 2] > 3.0))
    for g in groups:
        if g["centre"][1] > 30 and g["centre"][2] > 3:
            cand_smile &= _seg_dist(fcent, g["a"], g["b"]) > 0.45
    cand_smile[list(flat_faces)] = False
    # each hole: the surface round it as a quadric (fitted beyond the socket's lip), and the hole grown over the
    # lip or recess round the kit's cap until the rim sits on that surface
    forbid_all = grow(cand_smile, 1) | face_brass
    forbid_all[list(flat_faces)] = True
    for g in holes:
        job = g["job"]
        forbid = forbid_all.copy() if job.get("keep_brass", True) else (grow(cand_smile, 1) | np.isin(
            np.arange(nf), list(flat_faces)))
        forbid[g["cap"]] = False
        P = g["P"]
        frame = _frame_of(P, g["rim_n"])
        c, e1, e2, n = frame
        dv = kc - c
        u, v, hh = dv @ e1, dv @ e2, dv @ n
        rho = np.hypot(u, v)
        r_max = float(np.linalg.norm(P - c, axis=1).max())
        gap = float(job.get("lip_cm", 0.6))
        sel = (rho >= r_max + gap) & (rho <= r_max + gap + 2.4) & (np.abs(hh) < 3.0) & (vn @ n > 0.3)
        sol = _fit_quadric(u[sel], v[sel], hh[sel], np.exp(-((rho[sel] - r_max - gap) / 1.6) ** 2))
        q = _quadric_fn(sol)
        rim_dev = (P - c) @ n - q((P - c) @ e1, (P - c) @ e2)[0]
        d_cap = _seg_dist(fcent, g["a"], g["b"])
        grow_cm, tol = float(job.get("grow_cm", 1.0)), float(job.get("lip_tol_cm", 0.05))
        max_deg = float(job.get("lip_deg", 20.0))
        grown = set(g["cap"])
        for _ in range(8):
            add = []
            for f in {j for i in grown for j in adj[i]} - grown:
                if forbid[f] or d_cap[f] > grow_cm:
                    continue
                d = fverts[f] - c
                fu, fv, fh = d @ e1, d @ e2, d @ n
                dev = np.abs(fh - q(fu, fv)[0]).max()
                cu, cv = float((fcent[f] - c) @ e1), float((fcent[f] - c) @ e2)
                _hq, gu, gv = q(np.array([cu]), np.array([cv]))
                nq = n - gu[0] * e1 - gv[0] * e2
                ang = math.degrees(math.acos(max(-1.0, min(1.0, float(fnk[f] @ nq / np.linalg.norm(nq))))))
                if dev > tol or ang > max_deg:
                    add.append(f)
            if not add:
                break
            grown.update(add)
        mask = np.zeros(nf, dtype=bool)
        loop = None
        err = "the grown region encloses a face that must stay"
        for _ in range(4):
            closed = _close_region(grown, g["cap"], adj, forbid, fcent, c, r_max + grow_cm + 2.5)
            if closed is None:
                break
            mask[:] = False
            mask[list(closed)] = True
            try:
                loop, co = _region_loop(me, mask)
                break
            except RuntimeError as e:
                err = str(e)
                pinch = _pinch_faces(me, mask)
                grown = set(closed) | {f for f in pinch if not forbid[f]}
                if not pinch:
                    break
        if loop is None:
            e = err
            ctx.problems.warn(f"boing patches: the {job['name']} hole grown over its lip has no single rim ({e}); "
                              "only the kit's cap is replaced")
            mask = np.zeros(nf, dtype=bool)
            mask[g["cap"]] = True
            loop, co = _region_loop(me, mask)
        g.update({"frame": frame, "sol": sol, "mask": mask, "loop": loop, "co": co, "r_max": r_max,
                  "rim_dev_cm": [round(float(rim_dev.min()), 2), round(float(rim_dev.max()), 2)],
                  "lip_faces": int(mask.sum()) - len(g["cap"])})
    drop = np.zeros(nf, dtype=bool)
    for g in holes:
        drop |= g["mask"]
    orig_n, place_n = _corner_normals(me, flat_faces, drop=np.nonzero(drop)[0])
    for g in holes:
        g["P"] = np.array([kit.K(mw @ g["co"][k]) for k in g["loop"]])
        g["rim_n"] = _unit(_b_to_kit(np.array([place_n.get(k, place_all.get(k, np.zeros(3))) for k in g["loop"]])))
        g["a"], g["b"] = g["P"], np.roll(g["P"], -1, axis=0)
    # faces a donor must not be: in or near any hole, brass and next to it, the smile, dark or pale, the caps
    dirty = drop.copy()
    for g in groups:
        dirty |= _seg_dist(fcent, g["a"], g["b"]) <= 1.0
    dirty |= grow(face_brass, 2)
    dirty |= grow(cand_smile, 3)
    dirty |= (face_lum < 0.75 * paint_lum) | (face_lum > 1.5 * paint_lum)
    dirty[list(flat_faces)] = True
    donor = _Donor(kit, body, flat_faces)
    donor.nsig = float(_cfg(ctx, "normal_detail_px", 5.0))
    _true_normals(R, "body", donor)
    bad_tri = dirty[donor.tpoly]
    # the smile's texels (kept as they are wherever a ring reaches them)
    lum = R["bc"][..., :3] @ LUM
    sb = _cfg(ctx, "smile_box")
    smile_soft = None
    if sb:
        pos = np.nan_to_num(R["body_pos"], nan=1e6)
        lo, hi = np.array(sb[0]), np.array(sb[1])
        inbox = (R["body_face"] >= 0) & np.all((pos >= lo) & (pos <= hi), axis=-1)
        ys, xs = np.nonzero(inbox)
        far = np.ones(len(ys), dtype=bool)
        for g in holes:
            far &= _seg_dist(pos[ys, xs].astype(np.float64), g["a"], g["b"]) > 0.6
        dark = np.zeros(lum.shape, dtype=bool)
        dark[ys[far], xs[far]] = lum[ys[far], xs[far]] < 0.55 * float(np.median(lum[R["cls"] == 1]))
        smile_soft = np.clip(_box_blur(_grow(dark, 2).astype(np.float64), 2) * 1.6, 0.0, 1.0)
        ctx.meta["smile_texels"] = int(dark.sum())
    paint_tex = (R["cls"] == 1) & (R["body_face"] >= 0)
    low_lum = ((R["bc"][..., :3] - R["hp"]["bc"]) @ LUM)[..., None]
    low_med = float(np.median(low_lum[paint_tex]))

    def low_bad(uv):
        x = _sample(low_lum, uv, paint_tex)[:, 0]
        return (x < 0.7 * low_med) | (x > 1.4 * low_med)

    hp = dict(R["hp"])
    hp["typ"] = 1.4826 * float(np.median(np.abs(R["hp"]["bc"][paint_tex] @ LUM)))
    pivots = {"head": _sphere_fit(kc[kc[:, 1] > 33.5])[0], "hips": _sphere_fit(kc[kc[:, 1] < 18.5])[0]}
    keep_face = ~drop & ~face_brass
    keep_face[list(flat_faces)] = False
    report = []
    patch_n = {}
    outs = []
    rng = np.random.default_rng(11)
    for g in holes:
        job = g["job"]
        band = float(job.get("band_cm", 1.0))
        P, rim_n, frame = g["P"], g["rim_n"], g["frame"]
        c = frame[0]
        V, tri, rim_idx, N = _fill(P, frame, _quadric_fn(g["sol"]), rim_n, edge_cm=float(job.get("edge_cm", 1.0)),
                                   rim_blend=False)
        ring_faces = np.nonzero(keep_face & (_seg_dist(fcent, g["a"], g["b"]) <= band + 1.0))[0]
        dens = _density(donor, ring_faces, h, w) or 17.0
        uv = _uv_block(atlas, V, frame, dens, h, w)
        if uv is None:
            ctx.problems.error(f"boing patches: no free texture space for the {job['name']} patch; the cap stays")
            g["keep"] = True
            continue
        tgt, n_new, n_ring = _patch_targets(R, "body", frame, _quadric_fn(g["sol"]), V, N, tri, uv, g["a"],
                                            g["b"], band, feather, keep_face, donor, smile_soft)
        reach = float(np.linalg.norm(P - c, axis=1).max()) + band + feather + 1.5
        avoid = [(o["a"], o["b"], float(o["job"].get("band_cm", 1.0)) + feather) for o in holes if o is not g]
        smp = _ring_samples(R, "body", (R["cls"] == 1), g["a"], g["b"], band + feather, band + feather + 0.6, c,
                            reach, keep_face, extra=None if smile_soft is None else smile_soft < 0.05, avoid=avoid)
        if smp is None:
            ctx.problems.error(f"boing patches: no clean paint round the {job['name']}; the cap stays")
            g["keep"] = True
            continue
        S, lb, lm = smp
        low = {"bc": _idw(tgt["pos"], S, lb), "mr": _idw(tgt["pos"], S, lm)}
        ring_ok = (R["cls"] == 1) if smile_soft is None else (R["cls"] == 1) & (smile_soft < 0.05)
        rn = _ring_normals(R, "body", donor, frame, _quadric_fn(g["sol"]), g["a"], g["b"], band + feather,
                           band + feather + 0.6, c, reach, keep_face, extra=ring_ok, avoid=avoid)
        ring_deg = None
        if rn is not None:
            tgt["Na"] = _unit(tgt["Na"] + _idw(tgt["pos"], rn[0], rn[1]))
            N = _unit(N + _idw(V, rn[0], rn[1]))
            ring_deg = round(rn[2], 1)
        piv = pivots[job.get("pivot", "head")]
        idx = np.nonzero(tgt["w"] > 0.3)[0]
        if len(idx) > 300:
            idx = rng.choice(idx, 300, replace=False)
        best, feasible = _pick_turn(donor, bad_tri, tgt["pos"][idx], piv,
                                    _rotations(piv, c, job.get("turn_deg", [15, 125])), 1.5, hp, paint_tex, low_bad)
        if best is None:
            ctx.problems.error(f"boing patches: no clean donor for the {job['name']} at {np.round(c, 1).tolist()}; "
                               "the cap stays")
            g["keep"] = True
            continue
        cost, ang, psi, Rm = best
        content, far = _content(R, hp, tgt, low, donor, paint_tex, piv, Rm)
        outs.append(content)
        made = _add_patch_faces(kit, bm, body, V, N, tri, uv, g["mat"], patch_n, rim_idx,
                                [g["co"][k] for k in g["loop"]])
        report.append({"name": job["name"], "centre_cm": np.round(c, 2).tolist(), "cap_faces": len(g["cap"]),
                       "lip_faces": g["lip_faces"], "cap_rim_below_surface_cm": g["rim_dev_cm"],
                       "patch_tris": made, "patch_texels": n_new, "ring_texels": n_ring,
                       "texels_per_cm": round(dens, 1), "donor_turn_deg": ang, "donor_axis_psi_deg": psi,
                       "pivot": job.get("pivot", "head"), "feasible_turns": feasible, "cost": round(cost, 3),
                       "donor_max_offset_cm": None if far is None else round(far, 2), "ring_samples": len(S),
                       "ring_normal_vs_model_deg": ring_deg})
        kit.log("boing patch:", report[-1])
    gone = [faces0[i] for g in holes if not g.get("keep") for i in np.nonzero(g["mask"])[0]]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(me)
    bm.free()
    me.update()
    _set_normals(ctx, me, orig_n, patch_n, "patches")
    R["body_fr"] = _Frames(kit, body, w, h)
    refit, wrote = _write_patches(R, "body", donor, R["body_fr"], outs, written)
    ctx.meta["patch_texels_written"] = wrote
    ctx.meta["kept_texels_refit_to_new_tangents"] = refit
    return report


# ---------------------------------------------------------------------------------------- the pad's dish
def rebuild_dish(kit, ctx, pad, R, atlas, written):
    """The old spring's foot fused into the pad's dish (and the kit's cap over it) goes: a sector of the dish
    is cut out and remade as the dish's own surface of revolution, textured from the clean dish turned about
    its axis."""
    cfg = _cfg(ctx, "dish_rebuild")
    if not cfg:
        return None
    me = pad.data
    h, w = R["bc"].shape[:2]
    cx, cz = cfg.get("centre", [0.0, 0.0])
    a0, a1 = cfg["angles_deg"]
    r0, r1 = cfg.get("r_cm", [0.0, 4.25])
    ymin = float(cfg.get("y_min_cm", 3.0))
    band = float(cfg.get("band_cm", 0.3))
    feather = float(cfg.get("feather_cm", 0.4))
    fc = np.array([kit.K(pad.matrix_world @ p.center) for p in me.polygons])
    r = np.hypot(fc[:, 0] - cx, fc[:, 2] - cz)
    ang = np.degrees(np.arctan2(fc[:, 0] - cx, fc[:, 2] - cz))
    in_sector = ((ang - a0) % 360.0) <= (a1 - a0)
    flat = np.array([not p.use_smooth for p in me.polygons])
    sel = (in_sector & (r >= r0) & (r <= r1) & (fc[:, 1] > ymin)) | flat
    loop, co = _region_loop(me, sel)
    mw = pad.matrix_world
    P = np.array([kit.K(mw @ co[k]) for k in loop])
    orig_n, place_n = _corner_normals(me, set(np.nonzero(flat)[0].tolist()), drop=np.nonzero(sel)[0])
    # the dish's profile, read by rays straight down onto the part of it the foot never touched
    donor = _Donor(kit, pad, np.nonzero(sel)[0])
    donor.nsig = float(cfg.get("normal_detail_px", _cfg(ctx, "normal_detail_px", 5.0)))
    _true_normals(R, "pad", donor)
    span = 360.0 - (a1 - a0) - 40.0
    rr = np.arange(0.0, r1 + 0.5, 0.05)
    yy = []
    for r_ in rr:
        hits = []
        for k in range(24):
            th = math.radians(a1 + 20.0 + span * (k + 0.5) / 24)
            hit = donor.bvh.ray_cast(Vector((cx + r_ * math.sin(th), 30.0, cz + r_ * math.cos(th))),
                                     Vector((0.0, -1.0, 0.0)))
            if hit[0] is not None and hit[0].y > ymin:
                hits.append(hit[0].y)
        yy.append(float(np.median(hits)) if len(hits) >= 6 else np.nan)
    yy = np.array(yy)
    ok = ~np.isnan(yy)
    if ok.sum() < 20:
        raise kit.SpecError("boing dish rebuild: too little of the dish left to read its profile from")
    rr, yy = rr[ok], yy[ok]
    c = P.mean(0)
    n = np.array([0.0, 1.0, 0.0])
    e1 = np.array([1.0, 0.0, 0.0])
    frame = (c, e1, np.cross(n, e1), n)
    prof = _profile_fn(frame, (cx, cz), rr, yy)
    rim_n = _unit(_b_to_kit(np.array([place_n.get(k, np.array([0.0, 0.0, 1.0])) for k in loop])))
    V, tri, rim_idx, N = _fill(P, frame, prof, rim_n, edge_cm=float(cfg.get("edge_cm", 0.35)),
                               fade_cm=float(cfg.get("fade_cm", 0.4)), rim_blend=False)
    a, b = P, np.roll(P, -1, axis=0)
    fd = np.array([kit.K(mw @ p.center) for p in me.polygons])
    bad = np.zeros(len(me.polygons), dtype=bool)
    bad |= sel
    bad |= _seg_dist(fd, a, b) <= 0.35
    bad_tri = bad[donor.tpoly]
    ring_faces = np.nonzero((~sel) & (_seg_dist(fd, a, b) <= 1.5))[0]
    dens = _density(donor, ring_faces, h, w) or 12.0
    uv = _uv_block(atlas, V, frame, dens, h, w)
    if uv is None:
        ctx.problems.error("boing dish rebuild: no free texture space; the dish keeps the kit's cap")
        return None
    keep_face = ~sel
    tgt, n_new, n_ring = _patch_targets(R, "pad", frame, prof, V, N, tri, uv, a, b, band, feather, keep_face, donor,
                                        None)
    pad_tex = (R["pad_face"] >= 0)
    pp = np.nan_to_num(R["pad_pos"], nan=1e6)
    inside = np.hypot(pp[..., 0] - cx, pp[..., 2] - cz) <= r1 + 0.1
    smp = _ring_samples(R, "pad", pad_tex, a, b, band + feather, band + feather + 0.6, c, 8.0, keep_face,
                        extra=inside)
    if smp is None:
        ctx.problems.error("boing dish rebuild: no clean dish round the cut; the dish keeps the kit's cap")
        return None
    S, lb, lm = smp
    low = {"bc": _idw(tgt["pos"], S, lb), "mr": _idw(tgt["pos"], S, lm)}
    rn = _ring_normals(R, "pad", donor, frame, prof, a, b, band + feather, band + feather + 0.6, c, 8.0, keep_face,
                       extra=inside)
    ring_deg = None
    if rn is not None:
        tgt["Na"] = _unit(tgt["Na"] + _idw(tgt["pos"], rn[0], rn[1]))
        N = _unit(N + _idw(V, rn[0], rn[1]))
        ring_deg = round(rn[2], 1)
    hp = dict(R["hp"])
    hp["typ"] = 1.4826 * float(np.median(np.abs(R["hp"]["bc"][pad_tex & inside] @ LUM))) + 1e-6
    piv = np.array([cx, 0.0, cz])
    idx = np.nonzero(tgt["w"] > 0.3)[0]
    if len(idx) > 300:
        idx = np.random.default_rng(5).choice(idx, 300, replace=False)
    best, feasible = _pick_turn(donor, bad_tri, tgt["pos"][idx], piv, _turns_about_y(cfg.get("turn_deg", [90, 270])),
                                float(cfg.get("max_offset_cm", 0.6)), hp, pad_tex, lambda uv: np.zeros(len(uv)))
    if best is None:
        ctx.problems.error("boing dish rebuild: no turn of the dish lands on clean dish; it keeps the kit's cap")
        return None
    cost, ang, _psi, Rm = best
    content, far = _content(R, hp, tgt, low, donor, pad_tex, piv, Rm)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    mat = me.polygons[int(np.nonzero(sel & ~flat)[0][0])].material_index if (sel & ~flat).any() else 0
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(sel)[0]], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    patch_n = {}
    made = _add_patch_faces(kit, bm, pad, V, N, tri, uv, mat, patch_n, rim_idx, [co[k] for k in loop])
    bm.to_mesh(me)
    bm.free()
    me.update()
    _set_normals(ctx, me, orig_n, patch_n, "dish rebuild")
    R["pad_fr"] = _Frames(kit, pad, w, h)
    refit, wrote = _write_patches(R, "pad", donor, R["pad_fr"], [content], written)
    info = {"faces_cut": int(sel.sum()), "rim_verts": len(loop), "new_tris": made, "patch_texels": n_new, "texels_written": wrote,
            "kept_texels_refit_to_new_tangents": refit,
            "ring_texels": n_ring, "texels_per_cm": round(dens, 1), "turn_deg": ang, "feasible_turns": feasible,
            "donor_max_offset_cm": None if far is None else round(far, 2), "ring_normal_vs_model_deg": ring_deg,
            "profile_cm": [[round(float(x), 2), round(float(y), 2)] for x, y in zip(rr[::8], yy[::8])]}
    kit.log("boing dish rebuild:", info)
    return info


def lift_bottom_shade(kit, ctx, R):
    """Tripo baked the old spring's shadow into the body's bottom as a dark smudge round its socket. The
    paint's texels below below_y_cm have their local mean moved to the clean paint's (in proportion to how much
    darker than it they are, fading in over feather_cm), their fine grain kept and brought up with them."""
    cfg = _cfg(ctx, "bottom_shade")
    if not cfg:
        return None
    y0 = float(cfg.get("below_y_cm", 16.5))
    fe = float(cfg.get("feather_cm", 1.5))
    r0, r1 = cfg.get("reference_y_cm", [17.0, 22.0])
    face, pos = R["body_face"], R["body_pos"]
    paint = (R["cls"] == 1) & (face >= 0)
    yy = np.nan_to_num(pos[..., 1].astype(np.float64), nan=1e6)
    hp = R["hp"]["bc"]
    low = R["bc"][..., :3] - hp
    lum = low @ LUM
    ref = paint & (yy >= r0) & (yy <= r1)
    med = float(np.median(lum[ref]))
    ref &= (lum > 0.85 * med) & (lum < 1.2 * med)
    target = np.median(low[ref], axis=0)
    lt = float(target @ LUM)

    def profile():
        out = []
        for y in range(8, 24):
            m = paint & (yy >= y) & (yy < y + 1)
            if m.any():
                v = (R["bc"][..., :3] - R["hp"]["bc"])[m] @ LUM
                out.append([y, round(float(np.percentile(v, 5)) / lt, 2), round(float(np.median(v)) / lt, 2)])
        return out

    before = profile()
    wy = 1.0 - _smoothstep(y0 - fe, y0, yy)
    ys, xs = np.nonzero(paint & (wy > 0))
    lo = low[ys, xs]
    lv = lum[ys, xs]
    a = wy[ys, xs] * np.clip((lt - lv) / (0.25 * lt), 0.0, 1.0)
    g = 1.0 + a * (np.clip(lt / np.maximum(lv, 1e-3), 1.0, 2.5) - 1.0)
    new_hp = hp[ys, xs] * g[:, None]
    R["bc"][ys, xs, :3] = np.clip(lo + a[:, None] * (target - lo) + new_hp, 0.0, 1.0)
    R["hp"]["bc"][ys, xs] = new_hp
    info = {"texels_lifted": int((a > 0.02).sum()),
            "clean_paint": "#%02X%02X%02X" % tuple(int(round(x * 255)) for x in np.clip(target, 0.0, 1.0)),
            "low_lum_p5_and_median_over_clean_by_y_cm_before": before,
            "after": profile()}
    kit.log("boing bottom shade:", info)
    return info


# ==================================================================================== polish round (2026-11-03)
# Deterministic noise in kit cm: an integer hash of the lattice, smooth value noise and fBm. The same point always
# gives the same value, so every build paints the same texels.
_M32 = np.uint64(0xFFFFFFFF)


def _hash3(ix, iy, iz, seed):
    x = (((ix % 4294967296).astype(np.uint64) * np.uint64(0x8DA6B343)) ^
         ((iy % 4294967296).astype(np.uint64) * np.uint64(0xD8163841)) ^
         ((iz % 4294967296).astype(np.uint64) * np.uint64(0xCB1AB31F)) ^
         np.uint64((seed * 0x9E3779B1) & 0xFFFFFFFF)) & _M32
    x = (((x >> np.uint64(16)) ^ x) * np.uint64(0x45D9F3B)) & _M32
    x = (((x >> np.uint64(16)) ^ x) * np.uint64(0x45D9F3B)) & _M32
    x = (x >> np.uint64(16)) ^ x
    return x.astype(np.float64) / 4294967296.0


def _vnoise3(P, seed=0):
    """Smooth value noise in [0, 1) at points P (..., 3), one lattice cell per unit."""
    P = np.asarray(P, dtype=np.float64)
    fl = np.floor(P)
    f = P - fl
    i = fl.astype(np.int64)
    u = f * f * (3.0 - 2.0 * f)
    out = np.zeros(P.shape[:-1])
    for dx in (0, 1):
        wx = u[..., 0] if dx else 1.0 - u[..., 0]
        for dy in (0, 1):
            wy = u[..., 1] if dy else 1.0 - u[..., 1]
            for dz in (0, 1):
                wz = u[..., 2] if dz else 1.0 - u[..., 2]
                out += wx * wy * wz * _hash3(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed)
    return out


def _fbm3(P, octaves=4, seed=0, gain=0.5):
    P = np.asarray(P, dtype=np.float64)
    tot = np.zeros(P.shape[:-1])
    amp, norm = 1.0, 0.0
    for k in range(octaves):
        tot += amp * _vnoise3(P * (2.0 ** k) + 7.31 * k, seed + 101 * k)
        norm += amp
        amp *= gain
    return tot / norm


def _z(v, sd=0.12):
    """fBm (mean 0.5) as a rough standard score, clipped to +-2.5."""
    return np.clip((v - 0.5) / sd, -2.5, 2.5)


def _patina_base(cb, part):
    """How tarnished a brass part is before its hollows and polish: boing.brass patina_base_by_part for that part
    (its own name, then its name without the .L/.R side), else patina_base."""
    by = cb.get("patina_base_by_part") or {}
    v = by.get(part, by.get(part.split(".")[0]))
    return float(cb.get("patina_base", 0.22) if v is None else v)


def aged_brass(P, cav, polish, cfg, seed=11, base=None):
    """Aged, polished brass at kit-cm points P (n, 3): cav (0..1) where tarnish collects (crevices, seams, the
    sides that face another part), polish (0..1) where wear and hands keep it bright, base the part's own
    tarnish before those (default patina_base). The patina is mottled (soft patches a few cm across), darker
    and browner where it is thick, partly not metal there (tarnish is an oxide film, so it shows its own warm
    colour in the sun instead of mirroring the sky), rougher, and dotted with a few small dark specks. Returns
    sRGB colour (n, 3), metal (n,), roughness (n,)."""
    lin = _srgb_to_lin
    c_pol = lin(_hex_srgb(cfg.get("colour_polished", "#CFA75C")))
    c_mid = lin(_hex_srgb(cfg.get("colour_aged", "#A9843F")))
    c_pat = lin(_hex_srgb(cfg.get("colour_patina", "#5C4A2A")))
    c_spk = lin(_hex_srgb(cfg.get("colour_speck", "#3A2D1C")))
    fm = float(cfg.get("mottle_per_cm", 0.6))
    mot = _z(_fbm3(P * fm, int(cfg.get("mottle_octaves", 4)), seed))
    fine = _z(_fbm3(P * fm * 5.0, 3, seed + 7))
    A = ((float(cfg.get("patina_base", 0.22)) if base is None else float(base))
         + float(cfg.get("cavity_patina", 0.75)) * cav
         + float(cfg.get("mottle_patina", 0.14)) * mot - float(cfg.get("polish_clean", 0.3)) * polish + 0.03 * fine)
    A = np.clip(A, 0.0, 1.0)
    sp = _vnoise3(P * float(cfg.get("speck_per_cm", 7.0)), seed + 31)
    spk = _smoothstep(float(cfg.get("speck_from", 0.87)), float(cfg.get("speck_to", 0.95)), sp) * (0.35 + 0.65 * A)
    t1 = _smoothstep(0.0, float(cfg.get("aged_at", 0.55)), A)[:, None]
    t2 = (_smoothstep(0.45, 1.0, A) * float(cfg.get("patina_depth", 0.8)))[:, None]
    c = c_pol * (1 - t1) + c_mid * t1
    c = c * (1 - t2) + c_pat * t2
    k = float(cfg.get("speck_depth", 0.65)) * spk[:, None]
    c = c * (1 - k) + c_spk * k
    metal = (1.0 - float(cfg.get("patina_dielectric", 0.45)) * _smoothstep(float(cfg.get("dielectric_from", 0.4)), 1.0, A)
             - float(cfg.get("speck_dielectric", 0.3)) * spk)
    r0, r1 = cfg.get("roughness", [0.3, 0.62])
    rough = (r0 + (r1 - r0) * A + float(cfg.get("fine_roughness", 0.035)) * fine
             + float(cfg.get("speck_roughness", 0.12)) * spk)
    return _lin_to_srgb(c), np.clip(metal, 0.0, 1.0), np.clip(rough, 0.05, 1.0), A


def _fib_dirs(n):
    """n directions over the hemisphere about +z, cosine-spread (Fibonacci spiral), fixed."""
    i = np.arange(n) + 0.5
    z = np.sqrt(1.0 - i / n)
    r = np.sqrt(np.maximum(1.0 - z * z, 0.0))
    phi = i * math.pi * (3.0 - math.sqrt(5.0))
    return np.stack([r * np.cos(phi), r * np.sin(phi), z], 1)


def vertex_ao(kit, occluders, obj, rays=40, reach_cm=3.0):
    """How open each vertex of obj is (1 = nothing within reach_cm over it): the share of rays from it,
    spread over its hemisphere by cosine, that miss every occluder."""
    tree, _ = kit.bvh_of(occluders)
    me = obj.data
    mw = obj.matrix_world
    nm = mw.to_3x3().inverted().transposed()
    D = _fib_dirs(rays)
    reach = reach_cm * kit.CM
    eps = 0.02 * kit.CM
    out = np.empty(len(me.vertices))
    for v in me.vertices:
        p = mw @ v.co
        n = (nm @ v.normal).normalized()
        t = n.orthogonal().normalized()
        b = n.cross(t)
        q = p + n * eps
        free = 0
        for dx, dy, dz in D:
            if tree.ray_cast(q, t * dx + b * dy + n * dz, reach)[0] is None:
                free += 1
        out[v.index] = free / len(D)
    return out


def _texel_geometry(kit, obj, w, h, vert_vals=()):
    """Each texel of obj (its active UV layer): its face, its point in kit cm, its normal (kit axes, from the
    corner normals) and, for each per-vertex array in vert_vals, the value interpolated there."""
    ex = {}
    face, pos = texel_raster(kit, obj, w, h, ex)
    me = obj.data
    lt_all = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("loops", lt_all)
    lt_all = lt_all.reshape(-1, 3)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    cn = np.empty(len(me.loops) * 3)
    me.corner_normals.foreach_get("vector", cn)
    rot = np.array(obj.matrix_world.to_3x3().inverted().transposed())
    cn = _b_to_kit(cn.reshape(-1, 3) @ rot.T)
    ys, xs = np.nonzero(face >= 0)
    lt = ex["lt"][ys, xs]
    bw = ex["bary"][ys, xs].astype(np.float64)
    corners = lt_all[lt]
    N = (cn[corners] * bw[..., None]).sum(1)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    vals = [(np.asarray(v)[lv[corners]] * bw).sum(1) for v in vert_vals]
    return ys, xs, face, pos[ys, xs].astype(np.float64), N, vals


def _fourier(th, K):
    cols = [np.ones_like(th)]
    for k in range(1, K + 1):
        cols += [np.cos(k * th), np.sin(k * th)]
    return np.stack(cols, -1)


def fit_band(kit, ctx, R):
    """The brass band's two edges as smooth curves round the body: for each 5-degree slice round the band's
    middle, the height where the texture turns from brass to red (the threshold that best splits the slice's
    brass-coloured texels from its red ones), at the band's top and at its bottom, then a Fourier series in the
    angle through those heights. The texture's own edge follows the band's raised step; the face-by-face split
    the material pass makes zigzags along the triangles."""
    cfg = _cfg(ctx, "band", {})
    col = R["bc"][..., :3]
    hue, sat, _val = _hsv(col)
    pos = R["body_pos"]
    has = R["body_face"] >= 0
    yy = np.nan_to_num(pos[..., 1].astype(np.float64), nan=-1e6)
    y0, y1 = cfg.get("y_range_cm", [18.0, 32.0])
    zone = has & (yy > y0) & (yy < y1)
    brassy = (hue > 0.055) & (hue < 0.17) & (sat > 0.3)
    core = zone & (R["cls"] == 2) & brassy
    cx, cz = float(np.mean(pos[core][:, 0])), float(np.mean(pos[core][:, 2]))
    th = np.arctan2(-(pos[..., 2].astype(np.float64) - cz), pos[..., 0].astype(np.float64) - cx)
    step = math.radians(float(cfg.get("slice_deg", 5.0)))
    nb = int(round(2 * math.pi / step))
    bins = np.clip(((th + math.pi) / step).astype(np.int64), 0, nb - 1)
    tops, bots = [], []
    for k in range(nb):
        m = zone & (bins == k)
        c = m & core
        if c.sum() < 30:
            continue
        lo, hi = np.percentile(yy[c], [2, 98])
        tc = -math.pi + (k + 0.5) * step
        for which, centre, out in (("top", hi, tops), ("bot", lo, bots)):
            s = m & (np.abs(yy - centre) < 0.9)
            y = yy[s]
            b = brassy[s]
            o = np.argsort(y)
            y, b = y[o], b[o]
            if which == "top":    # brass below, red above
                score = np.cumsum(b) - np.cumsum(~b)
            else:                 # red below, brass above
                score = np.cumsum(~b) - np.cumsum(b)
            i = int(np.argmax(score))
            if 0 < i < len(y) - 1:
                out.append((tc, 0.5 * (y[i] + y[i + 1]), float(len(y))))
    K = int(cfg.get("harmonics", 6))
    fit = {}
    for which, pts in (("top", tops), ("bot", bots)):
        P = np.array(pts)
        F = _fourier(P[:, 0], K)
        sw = np.sqrt(P[:, 2])
        coef = np.linalg.lstsq(F * sw[:, None], P[:, 1] * sw, rcond=None)[0]
        res = P[:, 1] - F @ coef
        fit[which] = coef
        fit[which + "_resid_cm"] = [round(float(np.sqrt(np.mean(res ** 2))), 3), round(float(np.abs(res).max()), 3)]
        fit[which + "_slices"] = len(pts)
    band = {"cx": cx, "cz": cz, "K": K, "top": fit["top"], "bot": fit["bot"],
            "offset_cm": float(cfg.get("edge_offset_cm", 0.0)), "aa_cm": float(cfg.get("aa_cm", 0.04))}
    info = {"centre_cm": [round(cx, 2), round(cz, 2)], "harmonics": K,
            "top_slices": fit["top_slices"], "bottom_slices": fit["bot_slices"],
            "top_fit_rms_and_max_cm": fit["top_resid_cm"], "bottom_fit_rms_and_max_cm": fit["bot_resid_cm"]}
    return band, info


def band_edges(band, P):
    """At kit-cm points P (n, 3): the band's weight (1 on the brass, 0 on the paint, a texel-wide soft edge), and
    each point's height above the band's top edge and below its bottom edge (negative inside)."""
    th = np.arctan2(-(P[:, 2] - band["cz"]), P[:, 0] - band["cx"])
    F = _fourier(th, band["K"])
    yt = F @ band["top"] + band["offset_cm"]
    yb = F @ band["bot"] - band["offset_cm"]
    e = band["aa_cm"]
    y = P[:, 1]
    wgt = _smoothstep(yb - e, yb + e, y) * (1.0 - _smoothstep(yt - e, yt + e, y))
    return wgt, y - yt, yb - y


def _streak_clean(col, mask, cfg):
    """Tripo's paint has thin pale yellow-orange scratches (lighter and yellower than the red round them); each
    such texel is moved back to the clean paint's local colour by how far it stands out, so the scratches go
    and the paint's own soft variation stays. Returns the cleaned colour and the local clean paint."""
    sig = float(cfg.get("streak_blur_px", 6.0))
    ref = _soft_blur(col, mask, sig)
    lum, rl = col @ LUM, ref @ LUM
    hue, _s, _v = _hsv(col)
    rh, _rs, _rv = _hsv(ref)
    odd = mask & ((lum - rl > 0.03) | (hue - rh > 0.01) | (rl - lum > 0.08))
    ref, wref = _soft_blur_w(col, mask & ~odd, sig)
    rl = ref @ LUM
    rh, _rs, _rv = _hsv(ref)
    s = np.clip((lum - rl - float(cfg.get("streak_lum", 0.008))) / 0.035, 0.0, 1.0)
    s *= np.clip((hue - rh + 0.004) / float(cfg.get("streak_hue", 0.012)), 0.0, 1.0)
    s *= _smoothstep(0.002, 0.02, wref)   # no clean paint near it in the texture: nothing to clean it toward
    grow = s.copy()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        grow = np.maximum(grow, 0.6 * np.roll(s, (dy, dx), (0, 1)))
    s = np.where(mask, grow, 0.0)
    out = col + s[..., None] * (ref - col)
    return out, ref, s


def finish_atlas(kit, ctx):
    """The body's and the pad's look, finished on the maps the hole patches left (boing.paint and boing.brass):
    the band's edges made crisp along its fitted curves (B-1), the paint's scratches taken out and soft wood
    grain and edge wear put in (B-1), and the band and the pad turned to aged brass (B-2)."""
    R = getattr(ctx, "_boing_R", None)
    if R is None:
        return
    cp, cb = _cfg(ctx, "paint", {}), _cfg(ctx, "brass", {})
    band, binfo = fit_band(kit, ctx, R)
    bfr, pfr = R["body_fr"], R["pad_fr"]
    h, w = R["bc"].shape[:2]
    col = R["bc"][..., :3].copy()
    mr = R["mr"]
    # ---- the body: band weight, paint clean-up
    ys, xs = np.nonzero(bfr.face >= 0)
    P = bfr.pos[ys, xs].astype(np.float64)
    wb, above, below = band_edges(band, P)
    d_out = np.where(above > 0, above, np.where(below > 0, below, 0.0))     # paint side: distance to the edge
    d_in = np.where(wb > 0.5, np.minimum(-above, -below), 0.0)             # brass side
    paint = np.zeros((h, w), dtype=bool)
    paint[ys, xs] = wb < 0.5
    sb = _cfg(ctx, "smile_box")
    face_zone = np.zeros(len(ys), dtype=bool)
    if sb:
        fz = cp.get("face_zone_cm", [[-7.5, 28.5, 2.0], [7.0, 39.5, 12.0]])
        face_zone = np.all((P >= np.array(fz[0])) & (P <= np.array(fz[1])), axis=1)
    clean, ref, streak = _streak_clean(col, paint, cp)
    far = paint.copy()
    far[ys, xs] &= d_out > float(cp.get("edge_repaint_cm", 0.3)) + 0.05
    ref_far, w_far = _soft_blur_w(clean, far, float(cp.get("edge_blur_px", 8.0)))
    r_far, w_rfar = _soft_blur_w(mr[..., :3], far, 6.0)
    rf = ref_far[ys, xs]
    r_ref = r_far[ys, xs, 1]
    c_p = clean[ys, xs]
    k = (1.0 - _smoothstep(0.6 * float(cp.get("edge_repaint_cm", 0.3)), float(cp.get("edge_repaint_cm", 0.3)),
                           d_out))[:, None]
    # texels by the band whose neighbours in the texture hold no far paint (thin islands along the band's raised
    # step, packed away from the paint they meet on the body) take the far paint nearest them on the body: the
    # texture blur alone left them black, a dashed dark line along the band's top edge
    f_c = _smoothstep(0.02, 0.2, w_far[ys, xs])
    f_r = _smoothstep(0.02, 0.2, w_rfar[ys, xs])
    lone = (np.minimum(f_c, f_r) < 1.0) & (k[:, 0] > 0) & (wb < 1.0)
    if lone.any():
        cn, rn = _nearest_on_body(P[lone], bfr.pos, far, [clean, mr[..., :3]])
        rf[lone] = rf[lone] * f_c[lone, None] + cn * (1.0 - f_c[lone, None])
        r_ref[lone] = r_ref[lone] * f_r[lone] + rn[:, 1] * (1.0 - f_r[lone])
    c_p = c_p * (1 - k) + rf * k
    lin = _srgb_to_lin(c_p)
    # soft wood grain under the paint: long streaks along the bean (a straight blank's grain is vertical)
    ga = cp.get("grain_per_cm", [2.2, 0.12])
    g = _z(_fbm3(P * np.array([ga[0], ga[1], ga[0]]), 3, 23))
    gf = _z(_fbm3(P * np.array([ga[0] * 3.0, ga[1] * 2.0, ga[0] * 3.0]), 2, 29))
    gamp = float(cp.get("grain", 0.04)) * np.where(face_zone, 0.5, 1.0)
    lin *= (1.0 + gamp * (0.75 * g + 0.25 * gf))[:, None]
    # soft wear: paler, thinner paint by the band's edges, round the key's collar, on the crown and the
    # bottom, broken into streaks along the grain
    kat = np.array(ctx.spec["key"]["at"], dtype=np.float64)
    dk = np.linalg.norm(P - kat, axis=1)
    e_band = np.exp(-np.maximum(d_out, 0.0) / float(cp.get("wear_band_cm", 0.45))) * (wb < 0.5)
    e_key = np.exp(-np.maximum(dk - float(ctx.spec["key"].get("collar_radius_cm", 1.9)), 0.0)
                   / float(cp.get("wear_collar_cm", 0.7)))
    yv = P[:, 1]
    wc = cp.get("wear_crown", [39.0, 42.0, 0.25])
    wbt = cp.get("wear_bottom", [13.0, 15.5, 0.4])
    e_dome = (float(wc[2]) * _smoothstep(float(wc[0]), float(wc[1]), yv)
              + float(wbt[2]) * (1.0 - _smoothstep(float(wbt[0]), float(wbt[1]), yv)))
    # streaks along the grain, from each point carried out to an upright cylinder round the bean's middle: on
    # the sides they run up and down the bean, and on the crown they run in to the top instead of breaking into
    # round blots (the old noise, stretched along y, turned to blots where the surface lies flat)
    ax, az = float(np.median(P[:, 0])), float(np.median(P[:, 2]))
    rad = np.maximum(np.hypot(P[:, 0] - ax, P[:, 2] - az), 1e-6)
    r_cyl = float(cp.get("wear_cylinder_cm", 6.0))
    Pc = np.stack([(P[:, 0] - ax) / rad * r_cyl, P[:, 1], (P[:, 2] - az) / rad * r_cyl], 1)
    sf = cp.get("wear_streak_per_cm", [2.6, 0.22])
    st = _smoothstep(0.42, 0.72, _fbm3(Pc * np.array([float(sf[0]), float(sf[1]), float(sf[0])]), 3, 41))
    wear = np.clip(np.maximum(np.maximum(0.9 * e_band, 0.8 * e_key), e_dome) * st * 1.5, 0.0, 1.0)
    wear = _smoothstep(0.25, 0.85, wear) * float(cp.get("wear", 0.55)) * (~face_zone)
    worn = _srgb_to_lin(_hex_srgb(cp.get("worn_paint", "#C46A4A")))
    wood = _srgb_to_lin(_hex_srgb(cp.get("wood", "#B98F66")))
    t1 = (0.75 * wear)[:, None]
    lin = lin * (1 - t1) + worn * t1
    t2 = (0.5 * _smoothstep(0.6, 1.0, wear))[:, None]
    lin = lin * (1 - t2) + wood * t2
    # a thin shadow line where the paint meets the band's raised edge
    seam = float(cp.get("seam", 0.3)) * np.exp(-(d_out / float(cp.get("seam_cm", 0.07))) ** 2) * (wb < 0.999)
    lin *= (1.0 - seam)[:, None]
    ch = float(cp.get("chroma", 1.0))
    if abs(ch - 1.0) > 1e-6:
        L = (lin @ LUM)[:, None]
        lin = L + ch * (lin - L)
    c_paint = _lin_to_srgb(lin)
    r_paint = mr[ys, xs, 1].astype(np.float64)
    r_paint = r_paint * (1 - k[:, 0]) + r_ref * k[:, 0]
    r_paint = np.clip(r_paint + 0.025 * g + float(cp.get("wear_roughness", 0.12)) * wear, 0.4, 0.8)
    # ---- the band: aged brass, its tarnish thickest along its edges
    cav_b = float(cb.get("band_edge_cavity", 0.7)) * np.exp(-np.maximum(d_in, 0.0) / float(cb.get("band_edge_cm", 0.22)))
    pol_b = np.full(len(ys), float(cb.get("band_polish", 0.45)))
    c_b, m_b, r_b, A_b = aged_brass(P, cav_b, pol_b, cb, base=_patina_base(cb, "band"))
    wbc = wb[:, None]
    col[ys, xs] = c_b * wbc + c_paint * (1 - wbc)
    mr[ys, xs, 2] = m_b * wb
    mr[ys, xs, 1] = r_b * wb + r_paint * (1 - wb)
    # ---- the pad: aged brass, tarnish where the spring and the body shade it, bright on its rims
    occ = [ctx.parts[n] for n in ("pad", "spring", "body") if n in ctx.parts]
    ao_v = vertex_ao(kit, occ, ctx.parts["pad"], int(cb.get("ao_rays", 40)), float(cb.get("ao_reach_cm", 3.0)))
    pys, pxs = np.nonzero(pfr.face >= 0)
    ok, Np, _T, _s = pfr.at(pys, pxs)
    me = ctx.parts["pad"].data
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    lt = pfr.lt[pys, pxs]
    bw = pfr.bary[pys, pxs].astype(np.float64)
    ao = (ao_v[lv[pfr.lt_all[lt]]] * bw).sum(1)
    Pp = pfr.pos[pys, pxs].astype(np.float64)
    rr = np.hypot(Pp[:, 0], Pp[:, 2])
    nr = (Np[:, 0] * Pp[:, 0] + Np[:, 2] * Pp[:, 2]) / np.maximum(rr, 1e-6)
    rim = np.clip(4.0 * np.clip(Np[:, 1], 0, 1) * np.clip(nr, 0, 1), 0.0, 1.0)
    cav_p = np.clip((1.0 - ao) * float(cb.get("pad_cavity", cb.get("ao_cavity", 1.6))), 0.0, 1.0)
    pol_p = np.clip(0.35 + 0.65 * rim, 0.0, 1.0) * np.clip(ao * 1.2, 0.0, 1.0)
    c_pp, m_p, r_p, A_p = aged_brass(Pp, cav_p, pol_p, cb, base=_patina_base(cb, "pad"))
    col[pys, pxs] = c_pp
    mr[pys, pxs, 2] = m_p
    mr[pys, pxs, 1] = r_p
    R["bc"][..., :3] = col
    written = np.zeros((h, w), dtype=bool)
    written[ys, xs] = True
    written[pys, pxs] = True
    filled = _gutters(R, written, written, int(_cfg(ctx, "gutter_px", 4)))
    imgs = _images(ctx.parts["body"])
    _store(kit, imgs["basecolor"], R["bc"])
    _store(kit, imgs["metallic-roughness"], R["mr"])
    _store(kit, imgs["normal"], R["nm"])
    info = {"band": binfo,
            "paint_texels": int((wb < 0.5).sum()), "band_texels": int((wb >= 0.5).sum()), "pad_texels": int(len(pys)),
            "streak_texels_cleaned": int((streak > 0.25).sum()),
            "edge_texels_from_body": int(lone.sum()),
            "worn_texels": int((wear > 0.2).sum()), "worn_share": round(float((wear > 0.2).mean()), 4),
            "pad_ao_p5_p50": [round(float(np.percentile(ao, 5)), 3), round(float(np.median(ao)), 3)],
            "band_patina_p50_p90": [round(float(np.median(A_b[wb >= 0.5])), 2),
                                    round(float(np.percentile(A_b[wb >= 0.5], 90)), 2)],
            "pad_patina_p50_p90": [round(float(np.median(A_p)), 2), round(float(np.percentile(A_p, 90)), 2)],
            "gutter_texels": filled}
    ctx.meta["finish_atlas"] = info
    kit.log("boing finish (paint, band, pad):", info)
    delattr(ctx, "_boing_R")


def _strip_rows(bands, circ_cm, size, margin, ppcm, scale):
    """Lay a strip (bands in order along its length, each (start, end) in design cm) out in rows across a
    texture of size (w, h) px: a band never splits, a row ends where the next band would pass its end, rows are
    stacked from the bottom, margin px round each. The density starts at ppcm (pixels per game cm) and comes
    down 2% at a time until the rows fit. Returns (density, row of each band, each row's start in cm, row
    height in px)."""
    W, H = size
    d = float(ppcm)
    for _ in range(200):
        cap = W - 2 * margin
        rh = int(math.ceil(circ_cm * scale * d)) + 2 * margin
        rows, starts = [], []
        for lo, hi in bands:
            if not starts or (hi - starts[-1]) * scale * d > cap:
                starts.append(lo)
            rows.append(len(starts) - 1)
        if len(starts) * rh <= H:
            return d, rows, starts, rh
        d *= 0.98
    raise ValueError("spring strip: no density fits the texture")


def build_spring(kit, ctx, name, ps):
    """The spring, remade (B-2): one round brass wire coiled round the spring's axis, as chunky as the
    reference's. Its first and last turns lie flat (the bottom one on the pad, the top one with its top on the
    body's joint plane, pressed into the bean's bottom), easing into the steady pitch between, so it stands and
    carries like a real closed-end spring. The bottom end is rounded; the top end tapers as it rises into the
    bean, its top staying on the joint plane, so no cut end shows and nothing stands above the plane (code scales
    the spring along its length from the pad: a point above the plane would sink deeper into the body as it
    stretches). Smooth, exact normals (the wire's own round), so no facet shows. Its UVs are the wire's own
    strip (along the wire by arc length, round it by angle, the strip's seam on the coil's inner side), cut
    into rows across coil.uv's texture, so no two parts of the wire share texels (a projected unwrap folds a
    coil's turns onto each other)."""
    c = ps["coil"]
    a = np.array(c["from"], dtype=np.float64)
    L = float(c["to"][1] - c["from"][1])
    Rc, w = float(c["radius_cm"]), float(c["wire_cm"])
    T = float(c["turns"])
    f0, f1 = (float(x) for x in c.get("flat_turns", [0.35, 0.35]))
    ease = float(c.get("ease_turns", 0.3))
    tap = c.get("top_taper") or {}
    tap_t, r_end = float(tap.get("turns", 0.0)), float(tap.get("radius_cm", w))
    spt, sides = int(c.get("segments_per_turn", 48)), int(c.get("sides", 16))
    K = int(c.get("cap_rings", 4))
    Th = 2.0 * math.pi * T
    n = int(round(T * spt))
    th = np.linspace(0.0, Th, n + 1)
    E = 2.0 * math.pi * ease
    t0, t1 = 2.0 * math.pi * f0, Th - 2.0 * math.pi * f1
    win = _smoothstep(t0, t0 + E, th) * (1.0 - _smoothstep(t1 - E, t1, th))
    rise = np.concatenate([[0.0], np.cumsum((win[1:] + win[:-1]) * 0.5 * np.diff(th))])
    rise = rise / rise[-1] * (L - 2.0 * w)
    if tap_t > 0:
        rr = w - (w - r_end) * _smoothstep(Th - 2.0 * math.pi * tap_t, Th, th)
    else:
        rr = np.full_like(th, w)
    hgt = w + rise + (w - rr)
    ang = th + math.radians(float(c.get("top_end_deg", 135.0))) - Th
    C = np.stack([a[0] + Rc * np.cos(ang), a[1] + hgt, a[2] - Rc * np.sin(ang)], 1)
    dh = np.gradient(hgt, th)
    Tn = np.stack([-Rc * np.sin(ang), dh, -Rc * np.cos(ang)], 1)
    sp = np.linalg.norm(Tn, axis=1)
    Tn /= sp[:, None]
    E1 = np.stack([np.cos(ang), np.zeros_like(ang), -np.sin(ang)], 1)
    E2 = np.cross(Tn, E1)
    E2 /= np.linalg.norm(E2, axis=1, keepdims=True)
    slope = np.gradient(rr, th) / sp
    psi = 2.0 * math.pi * np.arange(sides) / sides
    cs, sn = np.cos(psi), np.sin(psi)
    ring_dir = cs[None, :, None] * E1[:, None, :] + sn[None, :, None] * E2[:, None, :]
    V = C[:, None, :] + rr[:, None, None] * ring_dir
    NV = ring_dir - slope[:, None, None] * Tn[:, None, :]
    NV /= np.linalg.norm(NV, axis=2, keepdims=True)
    verts = list(V.reshape(-1, 3))
    norms = list(NV.reshape(-1, 3))
    # the strip's coordinates: s along the wire's middle (design cm, from the bottom cap's tip), and round it
    # the share of a turn from the coil's inner side (psi = 180 degrees), so the strip's seam faces the axis
    s_ring = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]) + 0.5 * math.pi * rr[0]
    half = sides // 2

    def ph(j):      # round the wire at the face from corner j to corner j + 1
        a0 = (j + half) % sides
        return a0 / sides, (a0 + 1) / sides

    faces, corners, bands, band_of = [], [], [], []
    for i in range(n):
        bands.append((s_ring[i], s_ring[i + 1]))
        for j in range(sides):
            j1 = (j + 1) % sides
            p0, p1 = ph(j)
            faces.append((i * sides + j, i * sides + j1, (i + 1) * sides + j1, (i + 1) * sides + j))
            corners.append([(s_ring[i], p0), (s_ring[i], p1), (s_ring[i + 1], p1), (s_ring[i + 1], p0)])
            band_of.append(len(bands) - 1)

    def cap(i, sgn):
        ctr, t, r = C[i], Tn[i] * sgn, rr[i]
        prev = [i * sides + j for j in range(sides)]
        s_prev = s_ring[i]
        for k in range(1, K + 1):
            al = 0.5 * math.pi * k / K
            s_cur = s_ring[i] + sgn * r * al
            bands.append((min(s_prev, s_cur), max(s_prev, s_cur)))
            if k < K:
                cur = []
                for j in range(sides):
                    d = ring_dir[i, j] * math.cos(al) + t * math.sin(al)
                    verts.append(ctr + r * d)
                    norms.append(d)
                    cur.append(len(verts) - 1)
                for j in range(sides):
                    j1 = (j + 1) % sides
                    p0, p1 = ph(j)
                    f = (prev[j], prev[j1], cur[j1], cur[j])
                    cn = [(s_prev, p0), (s_prev, p1), (s_cur, p1), (s_cur, p0)]
                    faces.append(f if sgn > 0 else f[::-1])
                    corners.append(cn if sgn > 0 else cn[::-1])
                    band_of.append(len(bands) - 1)
                prev, s_prev = cur, s_cur
            else:
                verts.append(ctr + r * t)
                norms.append(t)
                pole = len(verts) - 1
                for j in range(sides):
                    j1 = (j + 1) % sides
                    p0, p1 = ph(j)
                    f = (prev[j], prev[j1], pole)
                    cn = [(s_prev, p0), (s_prev, p1), (s_cur, 0.5 * (p0 + p1))]
                    faces.append(f if sgn > 0 else f[::-1])
                    corners.append(cn if sgn > 0 else cn[::-1])
                    band_of.append(len(bands) - 1)

    cap(n, 1.0)
    cap(0, -1.0)
    # rows: the bands in order along the wire (the bottom cap's from its tip, then the tube, then the top cap)
    order = sorted(range(len(bands)), key=lambda b: (bands[b][0], bands[b][1]))
    u = c.get("uv") or {}
    size = [int(x) for x in u.get("size", [1024, 512])]
    margin = int(u.get("margin_px", 6))
    dens, rows_sorted, starts, rh = _strip_rows([bands[b] for b in order], 2.0 * math.pi * w, size, margin,
                                                float(u.get("px_per_cm", 32.0)), kit.GAME_SCALE)
    row_of = {b: rows_sorted[k] for k, b in enumerate(order)}
    W, H = size
    uv = []
    for fi, cn in enumerate(corners):
        rw = row_of[band_of[fi]]
        for s, p in cn:
            uv.append(((margin + (s - starts[rw]) * kit.GAME_SCALE * dens) / W,
                       (rw * rh + margin + p * (rh - 2 * margin)) / H))
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(kit.B(v)) for v in verts], [], faces)
    uvl = me.uv_layers.new(name="UVMap")
    uvl.data.foreach_set("uv", np.array(uv, dtype=np.float64).ravel())
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=bool))
    me.materials.append(kit.material(c.get("material", "brass")))
    me.normals_split_custom_set_from_vertices([tuple(kit.Bd(nv)) for nv in norms])
    me.update()
    obj = kit.link(bpy.data.objects.new(name, me))
    steady_turns = float(np.sum((win[1:] + win[:-1]) * 0.5 * np.diff(th))) / (2.0 * math.pi)
    pitch = (L - 2.0 * w) / max(1e-6, steady_turns)
    ctx.meta["spring_built"] = {"turns": T, "coil_radius_cm": Rc, "wire_radius_cm": w,
                                "outer_diameter_cm": round(2 * (Rc + w), 2), "steady_pitch_cm": round(pitch, 2),
                                "gap_between_coils_cm": round(pitch - 2 * w, 2), "triangles": int(
                                    sum(len(f) - 2 for f in faces)), "top_end_deg": float(c.get("top_end_deg", 135.0)),
                                "uv": {"size": size, "margin_px": margin, "rows": len(starts), "px_per_game_cm": round(dens, 2),
                                       "wire_length_cm": round(float(s_ring[-1] + 0.5 * math.pi * rr[-1]), 2)}}
    kit.log("boing spring:", ctx.meta["spring_built"])
    return [obj]


def _fill_gutters(maps, have, steps):
    """Spread painted texels (have) into the empty ones round them, one texel a step, each new texel the mean of
    its painted neighbours, in every map of maps (h, w, c), so filtering never picks up the empty space."""
    have = have.copy()
    h, w = have.shape
    for _ in range(steps):
        cnt = np.zeros((h, w))
        acc = [np.zeros_like(m) for m in maps]
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sh = np.roll(have, (dy, dx), (0, 1))
            cnt += sh
            for a, m in zip(acc, maps):
                a += np.roll(m, (dy, dx), (0, 1)) * sh[..., None]
        grow = (~have) & (cnt > 0)
        if not grow.any():
            break
        for a, m in zip(acc, maps):
            m[grow] = a[grow] / cnt[grow][:, None]
        have |= grow
    return have


def _paint_brass(kit, objs, w, h, ao_v, cb, scale, bc, mr, used, stats):
    """Paint each part's texels (its active UV layer, at w x h) with aged brass, its tarnish where the parts shade
    each other (each vertex's openness)."""
    for n, o in objs:
        ys, xs, _f, P, _N, (ao,) = _texel_geometry(kit, o, w, h, [ao_v[n]])
        cav = np.clip((1.0 - ao) * float(cb.get("ao_cavity", 1.6)), 0.0, 1.0)
        pol = np.clip((ao - 0.55) / 0.45, 0.0, 1.0)
        sc = scale.get(n.split(".")[0], 1.0)
        cav = cav * sc
        pol = 1.0 - (1.0 - pol) * sc
        c, m, r, A = aged_brass(P, cav, pol, cb, seed=11, base=_patina_base(cb, n))
        bc[ys, xs, :3] = c
        mr[ys, xs, 1] = r
        mr[ys, xs, 2] = m
        used[ys, xs] = True
        stats[n] = {"texels": int(len(ys)), "patina_p50_p90": [round(float(np.median(A)), 2),
                                                               round(float(np.percentile(A, 90)), 2)],
                    "open_p10_p50": [round(float(np.percentile(ao, 10)), 2), round(float(np.median(ao)), 2)]}


def brass_parts(kit, ctx):
    """The kit-made brass (spring, key ring, shank, knuckle, collar and eyelids) gets aged-brass textures of its
    own (B-2): every texel painted with the same aged brass as the band and pad, its tarnish where the parts
    shade each other (each vertex's openness, rest pose). The key, collar and eyelids share one set on a fresh
    layout from the kit's rebake; the parts in own_layout (the spring) keep the UVs their builder made and get a
    set of that layout's size (a projected unwrap folds a coil's turns onto each other, so turns would share
    texels)."""
    cfg = _cfg(ctx, "brass_parts")
    if not cfg:
        return
    cb = _cfg(ctx, "brass", {})
    names = [n for n in cfg["parts"] if n in ctx.parts]
    own = [n for n in (cfg.get("own_layout") or []) if n in names]
    shared = [n for n in names if n not in own]
    objs = [ctx.parts[n] for n in names]
    occ = objs + [ctx.parts[n] for n in ("body", "pad", "eye.L", "eye.R") if n in ctx.parts]
    ao_v = {n: vertex_ao(kit, occ, ctx.parts[n], int(cb.get("ao_rays", 40)), float(cb.get("ao_reach_cm", 3.0)))
            for n in names}
    scale = {n: float(s) for n, s in (cfg.get("patina_scale") or {}).items()}
    margin = int(cfg.get("margin_px", 4))
    stats = {}
    info = kit.rebake(ctx, shared, px_per_cm=float(cfg.get("px_per_cm", 24.0)), name=cfg.get("name", "brass"),
                      angle_deg=float(cfg.get("angle_deg", 66.0)), margin_px=margin,
                      supersample=int(cfg.get("supersample", 1)))
    mat = bpy.data.materials[info["material"]]
    bc_img = bpy.data.images[info["images"][0]]
    w, h = bc_img.size
    bc = np.ones((h, w, 4))
    bc[..., :3] = _pixels(bc_img)[..., :3]
    mr = np.ones((h, w, 4))
    used = np.zeros((h, w), dtype=bool)
    _paint_brass(kit, [(n, ctx.parts[n]) for n in shared], w, h, ao_v, cb, scale, bc, mr, used, stats)
    _fill_gutters([bc, mr], used, margin + 2)
    _store(kit, bc_img, bc)
    mr_img = bpy.data.images.new(f"{ctx.slug}-{cfg.get('name', 'brass')}-metallic-roughness", w, h, alpha=False)
    mr_img.colorspace_settings.name = "Non-Color"
    _store(kit, mr_img, mr)
    nt = mat.node_tree
    bsdf = next(nd for nd in nt.nodes if nd.type == "BSDF_PRINCIPLED")
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = mr_img
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    own_info = {}
    for n in own:
        o = ctx.parts[n]
        lay = (ctx.meta.get(f"{n}_built") or {}).get("uv") or {}
        if "size" not in lay:
            raise kit.SpecError(f"brass_parts: {n} is in own_layout but its builder made no UV layout")
        W, H = lay["size"]
        m2 = mat.copy()
        m2.name = f"{ctx.slug}-{n}"
        bc2 = bpy.data.images.new(f"{ctx.slug}-{n}-basecolor", W, H, alpha=False)
        mr2 = bpy.data.images.new(f"{ctx.slug}-{n}-metallic-roughness", W, H, alpha=False)
        mr2.colorspace_settings.name = "Non-Color"
        for nd in m2.node_tree.nodes:
            if nd.type == "TEX_IMAGE" and nd.image == bc_img:
                nd.image = bc2
            elif nd.type == "TEX_IMAGE" and nd.image == mr_img:
                nd.image = mr2
        o.data.materials.clear()
        o.data.materials.append(m2)
        b2 = np.ones((H, W, 4))
        r2 = np.ones((H, W, 4))
        u2 = np.zeros((H, W), dtype=bool)
        _paint_brass(kit, [(n, o)], W, H, ao_v, cb, scale, b2, r2, u2, stats)
        _fill_gutters([b2, r2], u2, int(lay.get("margin_px", 6)) + 2)
        _store(kit, bc2, b2)
        _store(kit, mr2, r2)
        own_info[n] = {"material": m2.name, **lay}
    ctx.meta["brass_parts"] = {"rebake": {k: info[k] for k in ("parts", "side", "px_per_cm", "material")},
                               "own_layout": own_info, "parts": stats}
    kit.log("boing brass parts:", ctx.meta["brass_parts"])


def refine_outlines(kit, ctx):
    """AQ-16: more triangles where the body's bottom and the pad's rims bend sharply enough to show as corners
    on the outline (the kit's refine), after every texture step (the new points take their UVs from their
    edges)."""
    out = []
    for r in _cfg(ctx, "refine", []) or []:
        o = ctx.parts[r["part"]]
        tri0 = sum(len(p.vertices) - 2 for p in o.data.polygons)
        split = 0
        for _ in range(int(r.get("rounds", 2))):     # one round at a time: the face mask is per round
            faces = None
            if "below_y_cm" in r or "above_y_cm" in r:
                fc = kit.face_centres(o)
                ky = fc[:, 2] / kit.CM
                faces = (ky < float(r.get("below_y_cm", 1e9))) & (ky > float(r.get("above_y_cm", -1e9)))
            res = kit.refine(ctx, r["part"], bend_deg=float(r.get("bend_deg", 10.0)), rounds=1, faces=faces,
                             min_edge_cm=float(r.get("min_edge_cm", 0.3)), shape=float(r.get("shape", 0.75)))
            split += res["split"]
            if not res["split"]:
                break
        out.append({"part": r["part"], "triangles": [tri0, sum(len(p.vertices) - 2 for p in o.data.polygons)],
                    "split": split})
    if out:
        ctx.meta["refined"] = out


def after_tripo(kit, ctx):
    body, pad = ctx.parts["body"], ctx.parts["pad"]
    _check_mr_wiring(kit, body)
    imgs = _images(body)
    if _images(pad) != imgs:
        raise kit.SpecError("boing: the body and the pad don't share one Tripo texture set")
    bc_img, mr_img, nm_img = imgs.get("basecolor"), imgs.get("metallic-roughness"), imgs.get("normal")
    if bc_img is None or mr_img is None or nm_img is None or not (
            tuple(bc_img.size) == tuple(mr_img.size) == tuple(nm_img.size)):
        raise kit.SpecError("boing: the Tripo material needs base colour, metal-rough and normal maps of one size")
    w, h = bc_img.size
    R = {"bc": _pixels(bc_img).astype(np.float64), "mr": _pixels(mr_img).astype(np.float64),
         "nm": _pixels(nm_img).astype(np.float64)}
    R["body_x"], R["pad_x"] = {}, {}
    R["body_face"], R["body_pos"] = texel_raster(kit, body, w, h, R["body_x"])
    R["pad_face"], R["pad_pos"] = texel_raster(kit, pad, w, h, R["pad_x"])
    face_brass, face_lum, _cnt = face_colour_classes(R, len(body.data.polygons))
    clean_dish(kit, ctx, R)
    material_pass(kit, ctx, R, face_brass)
    used = (R["body_face"] >= 0) | (R["pad_face"] >= 0)
    R["hp"] = _highpass(R, R["cls"], used, float(_cfg(ctx, "detail_px", 4.0)))
    shade = lift_bottom_shade(kit, ctx, R)
    if shade:
        ctx.meta["bottom_shade"] = shade
    atlas = _Atlas(used, int(_cfg(ctx, "gutter_px", 4)))
    written = np.zeros((h, w), dtype=bool)
    report = patch_body_holes(kit, ctx, body, R, atlas, written, face_brass, face_lum)
    dish = rebuild_dish(kit, ctx, pad, R, atlas, written)
    used_now = (R["body_fr"].face >= 0 if "body_fr" in R else R["body_face"] >= 0) | (
        R["pad_fr"].face >= 0 if "pad_fr" in R else R["pad_face"] >= 0)
    filled = _gutters(R, written, used_now, int(_cfg(ctx, "gutter_px", 4)))
    ctx.meta["patches"] = report
    ctx.meta["dish_rebuild"] = dish
    ctx.meta["patch_blocks_px"] = atlas.taken
    kit.log(f"boing patches: {len(report)} holes patched, {len(atlas.taken)} texture blocks, {filled} gutter texels")
    _store(kit, bc_img, R["bc"])
    _store(kit, mr_img, R["mr"])
    _store(kit, nm_img, R["nm"])
    ctx._boing_R = R        # finish_atlas (after_parts) finishes the paint and brass once the spring stands


# ================================================================================================ face, key
def place_face(kit, ctx):
    cfg = _cfg(ctx, "face")
    if not cfg:
        return
    body = ctx.parts[ctx.spec["face"].get("on", "body")]
    look = float(cfg.get("look", ctx.spec["face"].get("eyes", {}).get("look", 0.5)))
    tilt = math.radians(float(cfg.get("head_tilt_deg", 0.0)))
    zfront = float(_kit_co(kit, body)[:, 2].max()) + 10.0
    out = {}
    for side in ("L", "R"):
        x, y = cfg[f"eye_{side}"]
        hit = ctx.snap(Vector((float(x), float(y), zfront)), Vector((0, 0, -1)), ctx.spec["face"].get("on", "body"))
        if hit is None:
            raise kit.SpecError(f"boing face: the ray for eye.{side} at ({x}, {y}) missed the body")
        point, normal = Vector(hit[0]), Vector(hit[1])
        fwd = (normal * (1 - look) + Vector((0, 0, 1)) * look).normalized()
        centre = point + normal * (kit.EYE_RADIUS_CM * (2 * kit.EYE_PROUD - 1))
        X, Y, Z = kit.basis_from(fwd)
        q = Quaternion(Vector(Z), tilt)     # positive lifts Boing's left side: the head's tilt, both eyes alike
        X, Y = list(q @ Vector(X)), list(q @ Vector(Y))
        M = kit.frame_matrix(list(centre), X, Y, Z)
        ctx.parts[f"eye.{side}"].matrix_world = M
        ctx.parts[f"eyelid.{side}"].matrix_world = M
        out[side] = {"centre": [round(float(a), 2) for a in centre], "forward": [round(float(a), 3) for a in Z],
                     "hinge_x": [round(float(a), 3) for a in X]}
        ctx.spec["parts"].setdefault(f"eye.{side}", {})["extras"] = {
            "placed_by": "tools/art/gearlings/boing.py (boing.face)", "head_tilt_deg": float(cfg.get("head_tilt_deg", 0))}
    ctx.meta["face_placed"] = out
    kit.log("boing face:", out)


def add_knuckle(kit, ctx):
    cfg = _cfg(ctx, "knuckle")
    if not cfg:
        return
    k = ctx.spec["key"]
    key = ctx.parts["key"]
    lc = float(k.get("collar_cm", 1.0))
    shank = float(k.get("shank_cm", 2.4))
    r = float(cfg.get("radius_cm", 0.8))
    y = 0.35 * lc + shank - 0.15 + float(cfg.get("lift_cm", 0.1))   # where the ring's bottom meets the shank
    piece = kit.shape({"shape": "sphere", "center": [0.0, y, 0.0], "radius": r, "segments": 16, "rings": 10,
                       "material": k.get("shank_material", k.get("material", "brass"))})
    ball = kit.mesh_object("key-knuckle", [piece], frame=key.matrix_world.copy(), local=True)
    ctx.parts["key"] = kit.join_objects([key, ball], "key")
    ctx.meta["knuckle"] = {"radius_cm": r, "centre_cm_along_shank": round(y, 2)}
    kit.log("boing knuckle:", ctx.meta["knuckle"])


def after_parts(kit, ctx):
    place_face(kit, ctx)
    add_knuckle(kit, ctx)
    finish_atlas(kit, ctx)
    brass_parts(kit, ctx)
    refine_outlines(kit, ctx)
