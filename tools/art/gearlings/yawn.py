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
  2. Curved patches. The split leaves holes where Tripo's eyes and its key collar sat (yawn.patch_holes in the
     spec), each in a socket with a lip. The design wants the copper round the shared eyes "smooth, with no
     holes, stitching or rims", and the key now sits in the middle of the back, as the design says, so the old
     collar's socket goes too. For each hole the socket and its lip are cut away, a smooth surface is fitted to
     the copper round it, and the hole is filled with a patch on that surface that meets the rim exactly,
     smooth-shaded, with the rim's normals along its edge. The patch gets a square of its own in a free spot of
     the atlas (_fill_textures): the copper's tone carried in from beyond the old lip, and the copper's own grain
     and dents laid across the patch and the band round it, so neither the patch nor its edge shows.
  3. Mount patches (patch_mount_holes, DC-06). Where Tripo's old handle met the nightcap, the split leaves a
     capped hole on each side. The handle's straps now end in pivot bosses on the kettle, so the holes are
     knitted shut: each hole's cap and the socket round it are cut away, the cap's surface round it is fitted,
     and the hole is filled with fresh triangles on that surface; the fill and a thin band of knit round it get
     a tile of their own in the atlas, painted by exemplar inpainting from the knit round the hole, so the
     stitches run on across it, and stray copper or dark texels left on the knit nearby are filled in.
  4. Split clean-up. drop_fins removes faces that share every corner with another face (the body had one: a
     sliver of leg.L's stem the segmentation gave it, doubled by the kit's cap, which stood out of the leg when
     it swung). shade_seam_caps gives the kit's flat one-colour caps on the hinge between the nightcap and its
     floppy tip the normals of the knit round them (yawn.seam_caps), so the cut doesn't show as a dark facet
     when the tip lifts.
  5. The spout's tip (remake_spout, DC-05). Tripo ended the spout's tube in a flat disc inside a beaded lip (an
     open pipe end): the disc and the lip are cut away and a dome closes the tube; the tube and the dome are
     subdivided once (32 sides round) and shaded smooth, and the dome is painted from the tube's copper.

build_handle(kit, ctx, name, part)
  6. The remade handle (the designs' variety note remakes Yawn's handle as a clean simple part). A bowed walnut
     grip in two brass ferrules, and from each ferrule a flat brass strap that curves out and down in one round
     C to a small round brass pivot boss on the kettle's copper just under the nightcap's brim, where a domed
     rivet holds its end, as in the reference image (DC-06). Each strap is one cubic arc from its ferrule's end
     to a bend at the top of its boss, leaving the bend up and out at an angle raised in steps until the whole
     strap stands clearance_cm off the cap (clearance_landing_cm where it lands), the same angle on both sides
     so the arch stays even. The arch is taller than Tripo's, so Plum's bun can sit on the nightcap under the
     grip (the lead's ruling, in the spec's notes). It is one node, fixed to the body.

The carry spot's seat on the crown (MOT-05) and the bun check are the kit's (carry_spot.seat in the spec);
build_handle logs each boss and each strap's clearance from the cap.

Spec values this module reads: yawn.material_pass, yawn.patch_holes, yawn.fill_texture, yawn.spout,
yawn.mount_patches, yawn.seam_caps and the handle part's params.
Lengths are kit centimetres (x = Yawn's left, y up, z forward, origin at the floor centre), at the design's
scale.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree


# ------------------------------------------------------------------------------------------- material pass
def _smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


_M_XYZ = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
_WHITE = np.array([0.95047, 1.0, 1.08883])


def _lab_shift(srgb, lum, hue_deg, chroma, shoulder=None):
    """sRGB values (..., 3) -> the same colours with luminance (Y) x lum, CIELAB hue turned by hue_deg and
    chroma x chroma, back in sRGB (clipped to the gamut). shoulder (knee, top), in linear: a colour whose
    brightest channel passes knee is scaled down along a soft curve that reaches top only at infinity, so
    the brightest texels keep their detail (hue and saturation kept) instead of clipping at 255."""
    lin = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)
    xyz = lin @ _M_XYZ.T / _WHITE
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    a = 500 * (f[..., 0] - f[..., 1])
    b = 200 * (f[..., 1] - f[..., 2])
    y = np.clip(xyz[..., 1] * lum, 0.0, 1.0)
    fy = np.where(y > 0.008856, np.cbrt(y), 7.787 * y + 16 / 116)
    c, s = math.cos(math.radians(hue_deg)), math.sin(math.radians(hue_deg))
    a2 = (a * c - b * s) * chroma
    b2 = (a * s + b * c) * chroma
    fx, fz = fy + a2 / 500, fy - b2 / 200
    inv = lambda t: np.where(t ** 3 > 0.008856, t ** 3, (t - 16 / 116) / 7.787)
    xyz2 = np.stack([inv(fx), inv(fy), inv(fz)], -1) * _WHITE
    lin2 = np.clip(xyz2 @ np.linalg.inv(_M_XYZ).T, 0.0, None)
    if shoulder:
        knee, top = float(shoulder[0]), float(shoulder[1])
        peak = lin2.max(-1, keepdims=True)
        rolled = knee + (top - knee) * (1.0 - np.exp(-(peak - knee) / (top - knee)))
        lin2 = lin2 * np.where(peak > knee, rolled / np.maximum(peak, 1e-9), 1.0)
    lin2 = np.clip(lin2, 0.0, 1.0)
    return np.where(lin2 <= 0.0031308, lin2 * 12.92, 1.055 * np.power(lin2, 1 / 2.4) - 0.055)


def _tripo_images(obj):
    """{role: image} of the Tripo material on obj: basecolor, metallic-roughness, normal."""
    out = {}
    for m in obj.data.materials:
        if m is None or m.get("kit_material") or not m.use_nodes or m.name.startswith("yawn-swatch-"):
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
    shift = cfg.get("copper_shift")
    if shift:
        # the copper's tone (DC-07): Tripo painted it a dark brown copper that renders close to Champ's
        # chestnut. Each copper texel's luminance is scaled and its hue turned (CIELAB), its chroma scaled, so
        # the kettle and its legs (painted a deeper orange) move together; the wool and the ramp between them
        # follow the copper share, so the brim stays soft
        px = np.empty(w * h * 4, dtype=np.float32)
        bc_img.pixels.foreach_get(px)
        px = px.reshape(h, w, 4)
        rgb = px[..., :3].copy().astype(np.float64)
        out = _lab_shift(rgb, float(shift.get("luminance", 1.0)), float(shift.get("hue_deg", 0.0)),
                         float(shift.get("chroma", 1.0)), shift.get("shoulder"))
        k = copper[..., None]
        px[..., :3] = rgb * (1.0 - k) + out * k
        bc_img.pixels.foreach_set(px.ravel())
        kit._repack_png(bc_img)
        kit.log(f"yawn material pass: copper shifted {shift} (luminance x, hue deg, chroma x), mean sRGB "
                f"{np.round(rgb[copper > 0.5].mean(0), 3).tolist()} -> {np.round(out[copper > 0.5].mean(0), 3).tolist()}")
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


def _bilinear(img, fy, fx):
    """img (h, w, c) sampled at fractional texel centres (fy, fx), clamped at its edges."""
    h, w = img.shape[:2]
    fy = np.clip(np.asarray(fy, dtype=float), 0.0, h - 1.0)
    fx = np.clip(np.asarray(fx, dtype=float), 0.0, w - 1.0)
    y0 = np.minimum(np.floor(fy).astype(int), h - 2)
    x0 = np.minimum(np.floor(fx).astype(int), w - 2)
    ty, tx = (fy - y0)[:, None], (fx - x0)[:, None]
    return ((img[y0, x0] * (1 - tx) + img[y0, x0 + 1] * tx) * (1 - ty)
            + (img[y0 + 1, x0] * (1 - tx) + img[y0 + 1, x0 + 1] * tx) * ty)


def _clipped_std(a, k):
    """Per-column standard deviation after clipping each column at k robust spreads from its median: seams and stray
    lines are cut down, while sparse strong features such as the copper's dents still count in full."""
    a = np.asarray(a, dtype=float)
    if len(a) < 8:
        return np.zeros(a.shape[1:])
    med = np.median(a, 0)
    r = _robust_std(a)
    return np.clip(a, med - k * r, med + k * r).std(0)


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

    For each fill (band_cm, far_cm, clean_cm and normal_base can be set per hole in yawn.patch_holes):
      - the copper round it is read texel by texel through its faces (where each texel sits on the kettle, how
        far it is from the rim, its final shading normal: Tripo's own leaning vertex normals turned by the
        normal map): the grain beyond the old socket's lip (high-passed, its spread a standard deviation clipped
        only at grain_clip_robust robust spreads, so the dents count), and at each rim point the tone of the
        copper beyond the lip (band_cm to band_cm + far_cm from the rim): colour with the brim's contact shadow
        taken out, roughness, and the shading normal's tilt from the mesh's smooth geometric normal (or from the
        fitted surface's, normal_base "quadric");
      - the fill gets a square of its own in a free spot of the atlas. Its tone is the rim points' tones and
        geometric normals carried across it (a harmonic blend over its triangles); its normal map is that normal
        turned by the tilt, written in the frame the render will use (the interpolated vertex normal and the uv
        map's tangents), so it meets the band's shading at the rim;
      - the grain is a field over the fill and the copper out to clean_cm round it, at the fill's texel size:
        half-overlapping patches of the clean copper squares whose spread is nearest the ring's, under a full
        taper and blended so the strength holds, scaled to the ring's spread. The fill takes it, and so does
        the band round it, at each texel's place in the fill's plane, so the texture runs on across the rim;
      - within band_cm of the rim the copper fades from that tone and grain (the lip's curl and baked shading
        gone) to its own texture at band_cm; out to clean_cm its lines and edges are clipped at band_clip_robust
        robust spreads of its fine grain. The brim's shadow, a ratio against the distance to the wool, goes back
        on the fill and band. The wool is left alone.
    Returns ({fill name: report or the reason it failed}, None) or (None, reason)."""
    cfg = (ctx.spec.get("yawn") or {}).get("fill_texture") or {}
    CM = kit.CM
    sig = float(cfg.get("lowpass_px", 8))
    sig_g = float(cfg.get("grain_lowpass_px", 16))
    sig_n = float(cfg.get("grain_lowpass_normal_px", sig_g))
    clip_k = float(cfg.get("grain_clip_robust", 6.0))
    band_k = float(cfg.get("band_clip_robust", 5.0))
    g_lo, g_hi = (float(v) for v in cfg.get("grain_scale", [0.5, 1.5]))
    gn_lo, gn_hi = (float(v) for v in cfg.get("grain_scale_normal", [0.5, 1.5]))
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
    hpg = F - _blur_masked(F, copper, sig_g)       # the grain with the copper's mid-scale dents, for the fills
    if sig_n != sig_g:                             # the normal map's dents reach further than the colour's
        hpg[..., 4:6] = F[..., 4:6] - _blur_masked(F[..., 4:6], copper, sig_n)
    lum = hpg[..., :3].mean(-1)
    nrm2 = 0.5 * (hpg[..., 4] ** 2 + hpg[..., 5] ** 2)
    reports = {}
    pad, gap = 4, 2
    jobs = []
    for x in fills:
        ff = [f for f in bm.faces if f[ftag] == x["pi"]]
        if not ff:
            continue
        verts = list(dict.fromkeys(v for f in ff for v in f.verts))      # ordered (see repair_holes' gcent)
        uv_of = {v: x["frame"](v.co)[:2] for v in verts}
        us = np.array([uv_of[v][0] for v in verts])
        vs = np.array([uv_of[v][1] for v in verts])
        ext = max(us.max() - us.min(), vs.max() - vs.min()) / 2.0
        dens = x["density"] or 1.0
        jobs.append({"x": x, "ff": ff, "verts": verts, "uv_of": uv_of, "u0": (us.min() + us.max()) / 2.0,
                     "v0": (vs.min() + vs.max()) / 2.0, "ext": ext, "dens": dens,
                     "want": int(min(160, math.ceil(2.0 * ext * dens * W) + 2))})
    # the mesh's smooth geometric normal at each point (every face round the position, area-weighted; Tripo splits
    # its vertices along texture seams): the base both sides of each rim are measured and drawn against. At a rim
    # point it is also the shading normal the render will have (_patch_normals sets it the same way)
    def pkey(pt):
        return tuple(int(round(float(c) * 1e6)) for c in pt)

    bm.normal_update()
    geoN = {}
    for f in bm.faces:
        w = np.array(tuple(f.normal)) * f.calc_area()
        for v in f.verts:
            k = pkey(v.co)
            geoN[k] = geoN[k] + w if k in geoN else w.copy()
    for k, n in geoN.items():
        ln = np.linalg.norm(n)
        geoN[k] = n / ln if ln > 0 else None
    rimN = {pkey(pt): geoN.get(pkey(pt)) for x in fills for pt in x["rim_pts"]}

    def unit(a):
        return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)

    def qnormals(x, X):
        """The fitted surface's normal (the shape the fill takes) at world points X (n, 3)."""
        D = X - x["C"]
        u, v = D @ x["U"], D @ x["V"]
        gu, gv = _q_grad(x["cq"], u, v)
        return unit(-gu[:, None] * x["U"] + -gv[:, None] * x["V"] + x["N"][None, :])

    tilt_cap = math.sin(math.radians(float(cfg.get("tilt_cap_deg", 15.0))))
    # the wool's surface (faces whose texture is wool), for the brim's contact shadow on the copper
    wool_pts = []
    for f in bm.faces:
        if f[ftag] > 0:
            continue
        uvs = [lp[uvl].uv for lp in f.loops]
        tx = min(W - 1, max(0, int(sum(t.x for t in uvs) / len(uvs) * W)))
        ty = min(H - 1, max(0, int(sum(t.y for t in uvs) / len(uvs) * H)))
        if wool[ty, tx]:
            wool_pts.extend(v.co.copy() for v in f.verts)
    wool_kd = None
    if wool_pts:
        wool_kd = KDTree(len(wool_pts))
        for i, co in enumerate(wool_pts):
            wool_kd.insert(co, i)
        wool_kd.balance()

    def wool_dist(X):
        if wool_kd is None:
            return np.full(len(X), 1.0)
        return np.array([wool_kd.find(tuple(p))[2] for p in X])

    shade_edges = np.array([0.0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0]) * CM
    # the copper round each fill, texel by texel
    for j in jobs:
        x = j["x"]
        ov = x.get("tex") or {}
        band = float(ov.get("band_cm", cfg.get("band_cm", 1.0))) * CM
        far = float(ov.get("far_cm", cfg.get("far_cm", 1.0))) * CM
        clean = max(float(ov.get("clean_cm", cfg.get("clean_cm", 1.8))) * CM, band)
        nbase = ov.get("normal_base", cfg.get("normal_base", "geometric"))
        j.update({"band_w": band, "clean_w": clean, "nbase": nbase})
        rim = np.asarray(x["rim_pts"])
        m = len(rim)
        ring, ring_g = [], []
        for tr in x["ring_tris"]:
            cn = np.array(tr[3], dtype=float)
            gn = cn.copy()
            for c in range(3):
                n = rimN.get(pkey(tr[0][c]))
                if n is not None:
                    cn[c] = n
                g = geoN.get(pkey(tr[0][c]))
                if g is not None:
                    gn[c] = g
            ring.append((tr[0], tr[1], tr[2], cn))
            ring_g.append((tr[0], tr[1], tr[2], gn))
        ys, xs, X, ins, ti, NC = _texels_of(ring, W, H, margin=1.0)
        if not len(ys):
            continue
        NG = _texels_of(ring_g, W, H, margin=1.0)[5]
        Tf, Bf, Nf = _tri_frames(ring)
        # the render's tangent frame at each texel: the uv map's tangent and bitangent squared to the shading normal
        Tt = unit(Tf[ti] - NC * (Tf[ti] * NC).sum(1, keepdims=True))
        Bt = unit(Bf[ti] - NC * (Bf[ti] * NC).sum(1, keepdims=True) - Tt * (Bf[ti] * Tt).sum(1, keepdims=True))
        d, seg, t = _polyline_nearest(X, rim)
        is_cu, is_dk = copper[ys, xs], darkpx[ys, xs]
        Fr = F[ys, xs]
        # the copper's look in the light: its final shading normal (Tripo's own leaning vertex normals turned by the
        # normal map), measured against the mesh's smooth geometric normal, as a tilt in the world
        nz = np.sqrt(np.maximum(1.0 - Fr[:, 4] ** 2 - Fr[:, 5] ** 2, 0.0))
        nfin = unit(Fr[:, 4:5] * Tt + Fr[:, 5:6] * Bt + nz[:, None] * NC)
        Nref = qnormals(x, X)
        # texels whose surface turns away from the fitted one (the copper under the brim) aren't measured
        facing = (NC * Nref).sum(1) > math.cos(math.radians(25.0))
        # the base the tilt is measured from and the band and fill are drawn on: the mesh's smooth geometric normal,
        # or the fitted surface's (normal_base "quadric", for a hole whose copper round it is smooth and whole)
        Nbase = Nref if nbase == "quadric" else NG
        tilt = nfin - Nbase * (nfin * Nbase).sum(1, keepdims=True)
        # the brim's contact shadow: how the copper darkens toward the wool (beyond the lip), as a ratio to the
        # copper 2 cm or more from it; the tone is measured with it taken out, and the fill and band get it back
        Dw = wool_dist(X)
        lum_r = Fr[:, :3].mean(1)
        sh_m = ins & is_cu & (d >= band) & facing
        ref = sh_m & (Dw >= shade_edges[-1])
        ratios = []
        if ref.sum() >= 50:
            lref = float(np.median(lum_r[ref]))
            for lo, hi in zip(shade_edges[:-1], shade_edges[1:]):
                bm_bin = sh_m & (Dw >= lo) & (Dw < hi)
                ratios.append(float(np.median(lum_r[bm_bin])) / lref if bm_bin.sum() >= 30 else np.nan)
        ratios = np.array(ratios + [1.0]) if ratios else np.ones(len(shade_edges))
        ok_r = ~np.isnan(ratios)
        centres = np.concatenate([(shade_edges[:-1] + shade_edges[1:]) / 2.0, [shade_edges[-1]]])
        ratios = np.interp(centres, centres[ok_r], ratios[ok_r])
        ratios = np.minimum(np.maximum.accumulate(ratios), 1.0)
        ratios = np.maximum(ratios, 0.35)

        def shade(D, centres=centres, ratios=ratios):
            return np.interp(D, centres, ratios)
        G = np.concatenate([Fr[:, :4], tilt], 1)
        G[:, :3] /= shade(Dw)[:, None]
        stats_m = ins & (is_cu | is_dk) & (d >= band) & (d < band + far) & facing
        T = np.zeros((m, 7))
        ok = np.zeros(m, dtype=bool)
        Xs, Gs = X[stats_m], G[stats_m]
        sw = max(1.0 * CM, band + 0.5 * far - 0.5 * CM)    # the window reaches the copper read beyond a wide band
        for i in range(m):
            dd = np.linalg.norm(Xs - rim[i], axis=1)
            wgt = np.exp(-0.5 * (dd / sw) ** 2) * (dd < 2.5 * sw)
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

        def spread(hh, k):
            """luminance, roughness and normal (x and y pooled) spreads: clipped at k robust spreads, or robust"""
            if len(hh) < 8:
                return np.array([0.03, 0.01, 0.08, 0.08]) if k else np.array([0.015, 0.006, 0.02, 0.02])
            a = np.stack([hh[:, :3].mean(1), hh[:, 3], hh[:, 4], hh[:, 5]], 1)
            s4 = _clipped_std(a, k) if k else _robust_std(a)
            return np.array([s4[0], s4[1], 0.5 * (s4[2] + s4[3]), 0.5 * (s4[2] + s4[3])])
        gs = spread(hpg[ys, xs][grain_m], clip_k)
        gs_fine = spread(hp[ys, xs][grain_m], 0)
        cu_ring = ins & is_cu & (d < band + far)
        own = ins | ~occ_strict[ys, xs]          # margin texels (the island's gutter) only where no island lies
        bm_ = own & (is_cu | is_dk) & (d < clean)
        j.update({"rim": rim, "T": Tfill, "ok": int(ok.sum()), "grain": gs, "grain_fine": gs_fine,
                  "mrR": float(np.median(mr[ys, xs][cu_ring][:, 0])) if cu_ring.any() else 1.0,
                  "mrB": float(np.median(mr[ys, xs][cu_ring][:, 2])) if cu_ring.any() else 1.0,
                  "band": (ys[bm_], xs[bm_], d[bm_], seg[bm_], t[bm_], is_dk[bm_], Tt[bm_], Bt[bm_], X[bm_],
                           (_smoothstep(math.cos(math.radians(40.0)), math.cos(math.radians(20.0)),
                                        (NC[bm_] * Nref[bm_]).sum(1)) if nbase == "quadric" else
                            _smoothstep(math.cos(math.radians(75.0)), math.cos(math.radians(60.0)),
                                        (NC[bm_] * NG[bm_]).sum(1))),
                           Nbase[bm_], shade(Dw[bm_])),
                  "shade": shade, "shade_ratios": [round(float(v), 2) for v in ratios],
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
        # the grain covers the fill and the copper out to clean_cm round it (the band takes the same grain at
        # the rim, so the texture runs on across it), at the fill's texel size, in the fill's own plane
        pxu = k_uv * W                          # fill texels per unit of the fill's plane
        Bg = int(math.ceil(2.0 * (j["ext"] + j["clean_w"]) * pxu)) + 4
        Bg += (Bg - Bs) % 2                     # the block is then a whole-texel crop of its middle
        Bg_src = int(math.ceil(Bg / ratio))
        cu_c, cv_c = (dx + Bs / 2.0) / W, (dy + Bs / 2.0) / H
        for f in j["ff"]:
            f.material_index = x["mat"]
            for lp in f.loops:
                u, vv = j["uv_of"][lp.vert]
                lp[uvl].uv = (cu_c + (u - j["u0"]) * k_uv, cv_c + (vv - j["v0"]) * k_uv)
        # the grain: patches of clean copper whose spread is nearest the ring's, laid overlapping across the
        # field and blended with tapered weights that keep its strength (no mirrored copies, whose seams crease)
        S0, good = None, None
        for S0 in range(min(96, Bg_src, W // 2), 23, -8):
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
        score = np.abs(np.log(sd_c / max(j["grain"][0], 1e-4))) + np.abs(np.log(sd_n / max(j["grain"][2], 1e-4)))
        picks = []
        for q in np.argsort(score):
            py, px_ = int(gy[q]), int(gx[q])
            if all(abs(py - a) >= S0 // 2 or abs(px_ - b) >= S0 // 2 for a, b in picks):
                picks.append((py, px_))
            if len(picks) >= 12:
                break
        patches = []
        for py, px_ in picks:
            pt = hpg[py:py + S0, px_:px_ + S0].copy()
            patches.append(pt - pt.reshape(-1, 6).mean(0))
        stride = max(8, S0 // 2)              # half-overlapping patches under a full taper: no square shows
        ramp = np.sin(math.pi * (np.arange(S0) + 0.5) / S0) ** 2
        win = ramp[:, None] * ramp[None, :]
        n_cells = int(math.ceil((Bg_src + stride) / stride)) + 1
        span = (n_cells - 1) * stride + S0
        acc = np.zeros((span, span, 6))
        wsum = np.zeros((span, span))
        rng = np.random.default_rng(sum(ord(ch) for ch in x["name"]))
        grid = {}
        for cy in range(n_cells):
            for cx in range(n_cells):
                avoid = {grid.get((cy - 1, cx)), grid.get((cy, cx - 1)), grid.get((cy - 1, cx - 1))}
                opts = [k for k in range(len(patches)) if k not in avoid] or list(range(len(patches)))
                k = int(opts[rng.integers(len(opts))])
                grid[(cy, cx)] = k
                y0_, x0_ = cy * stride, cx * stride
                acc[y0_:y0_ + S0, x0_:x0_ + S0] += win[..., None] * patches[k]
                wsum[y0_:y0_ + S0, x0_:x0_ + S0] += win ** 2
        blk = (acc / np.sqrt(np.maximum(wsum, 1e-12))[..., None])[stride // 2:stride // 2 + Bg_src,
                                                                   stride // 2:stride // 2 + Bg_src]
        blk -= blk.reshape(-1, 6).mean(0)       # the tone alone sets the fill's mean
        sy, sx = picks[0]
        blk = blk if Bg_src == Bg else _resample(blk, Bg).astype(np.float64)

        def cols_of(b):
            return np.stack([b[..., :3].mean(-1).ravel(), b[..., 3].ravel(), b[..., 4].ravel(), b[..., 5].ravel()], 1)
        lim = clip_k * np.maximum(_robust_std(cols_of(blk)), 1e-5)
        blk[..., :3] = np.clip(blk[..., :3], -lim[0], lim[0])
        for c, li in ((3, 1), (4, 2), (5, 3)):
            blk[..., c] = np.clip(blk[..., c], -lim[li], lim[li])
        bs = cols_of(blk).std(0)
        bs = np.maximum(np.array([bs[0], bs[1], 0.5 * (bs[2] + bs[3]), 0.5 * (bs[2] + bs[3])]), 1e-5)
        s = np.clip(j["grain"] / bs, [g_lo, g_lo, gn_lo, gn_lo], [g_hi, g_hi, gn_hi, gn_hi])
        blk[..., :3] *= s[0]
        for c, si in ((3, 1), (4, 2), (5, 3)):
            blk[..., c] *= s[si]
        j["gfield"] = (blk, Bg, pxu)
        off = (Bg - Bs) // 2
        blk = blk[off:off + Bs, off:off + Bs]
        # the normals the render will interpolate over the fill (_patch_normals sets them after this): a rim
        # point's from every face round it, an inner vertex's from the fill's faces round it
        vidx = {v: i for i, v in enumerate(j["verts"])}
        nr_v = np.zeros((len(j["verts"]), 3))
        for v in j["verts"]:
            n = rimN.get(pkey(v.co)) if v[vtag] == 1 else None
            if n is None:
                n = np.zeros(3)
                for f in v.link_faces:
                    if f[ftag] > 0:
                        n = n + np.array(tuple(f.normal)) * f.calc_area()
            nr_v[vidx[v]] = n / max(np.linalg.norm(n), 1e-12)
        co_v = np.array([tuple(v.co) for v in j["verts"]])
        # the tone, and the copper's geometric normal at the rim, carried across the fill's triangles (a harmonic
        # blend: on a round kettle the normal varies linearly, which such a blend keeps)
        fixed = {}
        rim = j["rim"]
        for v in j["verts"]:
            if v[vtag] == 1:
                dd = np.linalg.norm(rim - np.array(v.co), axis=1)
                i = int(np.argmin(dd))
                if dd[i] < 1e-5:
                    fixed[vidx[v]] = np.concatenate([j["T"][i], nr_v[vidx[v]]])
        edges = {tuple(sorted((vidx[e.verts[0]], vidx[e.verts[1]]))) for f in j["ff"] for e in f.edges}
        tone_v = _harmonic(len(j["verts"]), edges, fixed) if fixed else \
            np.concatenate([np.repeat(np.mean(j["T"], 0)[None], len(j["verts"]), 0), nr_v], 1)
        tone = np.zeros((Bs, Bs, 16))
        have = np.zeros((Bs, Bs), dtype=bool)
        vals_v = np.concatenate([tone_v, nr_v, co_v], 1)
        for f in j["ff"]:
            lps = list(f.loops)
            tri = [(lp[uvl].uv.x * W - dx, lp[uvl].uv.y * H - dy) for lp in lps]
            ys, xs, L, _ = _tri_raster(tri, Bs, Bs, margin=1.0)
            if not len(ys):
                continue
            tone[ys, xs] = L @ vals_v[[vidx[lp.vert] for lp in lps]]
            have[ys, xs] = True
        tone = _dilate(tone, have)
        # the normal: the rim's geometric normal carried in (it meets the band's at the rim, and is smooth where the
        # fill's own triangles are not) turned by the tilt carried in from beyond the lip, written in the frame the
        # render will use at each texel: the interpolated vertex normal and the uv map's tangents squared to it
        # (u runs along U, v along V)
        Nr = unit(tone[..., 10:13].reshape(-1, 3))
        Xb = tone[..., 13:16].reshape(-1, 3)
        Nh = qnormals(x, Xb) if j["nbase"] == "quadric" else unit(tone[..., 7:10].reshape(-1, 3))
        Tr = unit(x["U"][None, :] - Nr * (Nr @ x["U"])[:, None])
        Br = unit(x["V"][None, :] - Nr * (Nr @ x["V"])[:, None] - Tr * (Tr @ x["V"])[:, None])
        aim = unit(Nh + tone[..., 4:7].reshape(-1, 3))
        sh_b = j["shade"](wool_dist(Xb)).reshape(Bs, Bs)
        out_bc = np.clip(tone[..., :3] * sh_b[..., None] + blk[..., :3], 0.0, 1.0)
        out_r = np.clip(tone[..., 3] + blk[..., 3], 0.05, 1.0)
        nx = (aim * Tr).sum(1).reshape(Bs, Bs) + blk[..., 4]
        ny = (aim * Br).sum(1).reshape(Bs, Bs) + blk[..., 5]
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
            "grain_from_px": [sx, sy], "grain_square_px": S0, "grain_patches": len(picks), "grain_scale": [round(float(v), 2) for v in s],
            "ring_grain": [round(float(v), 4) for v in j["grain"]],
            "rim_points_with_a_tone": f"{j['ok']} of {len(rim)}",
            "tone_rgb_rough": [round(float(v), 3) for v in np.mean(j["T"], 0)[:4]],
            "ring_tilt_deg": j["tilt_far_deg"], "brim_shadow_ratios": j["shade_ratios"]}
    # the band round each fill: from the rim's tone (no lip) and grain to the copper's own texture at band_cm
    for j in jobs:
        if "T" not in j or not isinstance(reports.get(j["x"]["name"]), dict):
            continue
        ys, xs, d, seg, t, is_dk, Tt, Bt, Xn, s_face, NG, sh = j["band"]
        band, clean = j["band_w"], j["clean_w"]
        if not len(ys):
            continue
        T = j["T"]
        m = len(T)
        tone = T[seg] * (1.0 - t)[:, None] + T[(seg + 1) % m] * t[:, None]
        w = 1.0 - (1.0 - _smoothstep(0.0, band, d)) * s_face     # surfaces turned away keep their own
        g = j["grain_fine"]
        h = hp[ys, xs].copy()
        for c, gi in ((0, 0), (1, 0), (2, 0), (3, 1), (4, 2), (5, 3)):
            h[:, c] = np.clip(h[:, c], -band_k * g[gi], band_k * g[gi])
        h[is_dk, :4] = 0.0                        # a shadow texel has no copper grain to keep
        orig = F[ys, xs]
        # beyond the band, out to clean_cm: the copper's own texture with its lines and edges clipped to its grain
        lowb = low[ys, xs]
        cl = ((1.0 - _smoothstep(band, clean, d)) * s_face)[:, None]
        orig = orig + cl * ((lowb + h) - orig)
        aim = unit(NG + tone[:, 4:7])
        aim_n = np.stack([(aim * Tt).sum(1), (aim * Bt).sum(1)], 1)
        # the fill's grain where each texel lies in the fill's plane (its normal part turned from the plane's
        # axes into the texel's own tangent frame), weighted so its strength holds while it fades out
        x = j["x"]
        field, Bg, pxu = j["gfield"]
        D = Xn - x["C"]
        fu = (D @ x["U"] - j["u0"]) * pxu + Bg / 2.0 - 0.5
        fv = (D @ x["V"] - j["v0"]) * pxu + Bg / 2.0 - 0.5
        gq = _bilinear(field, fv, fu)
        gw = gq[:, 4:5] * x["U"][None, :] + gq[:, 5:6] * x["V"][None, :]
        gn = np.stack([(gw * Tt).sum(1), (gw * Bt).sum(1)], 1)
        a = np.sqrt(np.maximum(1.0 - w, 0.0))[:, None]
        new_c = (1.0 - w)[:, None] * tone[:, :3] * sh[:, None] + a * gq[:, :3] + w[:, None] * orig[:, :3]
        new_r = (1.0 - w) * tone[:, 3] + a[:, 0] * gq[:, 3] + w * orig[:, 3]
        new_n = (1.0 - w)[:, None] * aim_n + a * gn + w[:, None] * orig[:, 4:6]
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
      - the fill gets a square of its own in a free spot of the same atlas (base colour, metal-rough and normal
        maps alike), mapped at up to the kettle's own texel size, and the copper round it is mended
        (_fill_textures), so the worn copper carries on across the rim;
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
        groups = _flat_groups(bm)
        # sets of mesh elements below are only asked "is it in?"; anything walked in order is a list (a set of
        # mesh elements iterates by memory address, which changes from run to run: the fill would join a
        # different copy of a seam-split rim vertex, its faces would come out in another order and the normals,
        # summed in that order, would differ in their last digits, so the file would not rebuild byte for byte)
        gcent = [np.mean([kit.K(v.co) for v in dict.fromkeys(v for f in g for v in f.verts)], axis=0) for g in groups]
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
            rows = []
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

            vicinity = list(dict.fromkeys([f for v in bm.verts if (v.co - C).length < R + 2.5 * CM
                                           for f in v.link_faces] + list(g)))     # ordered (see gcent)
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
            # keep_off_wool_cm: the socket stays this far from the wool (the copper turning in under the brim)
            wool_gap = float(hdef.get("keep_off_wool_cm", 0.0)) * CM
            wool_kd = None
            if wool_gap > 0:
                wool_pts = [v.co.copy() for f in vicinity if f.smooth and fclass(f) == "w" for v in f.verts]
                if wool_pts:
                    wool_kd = KDTree(len(wool_pts))
                    for i, co in enumerate(wool_pts):
                        wool_kd.insert(co, i)
                    wool_kd.balance()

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
                if wool_kd is not None and wool_kd.find(centre_of[f])[2] < wool_gap:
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
            # notches: a copper face with two or more sides on the region goes too (a smoother rim), out to
            # notch_cm beyond R (a wedge of old copper between two lobes of the cut reaches past it)
            notch_r = R + float(hdef.get("notch_cm", 1.0)) * CM
            for _c in range(4):
                add = []
                for f in near_faces:
                    if f in region or fclass(f) == "w":
                        continue
                    u, vv, _ = frame(centre_of[f])
                    if math.hypot(u, vv) > notch_r:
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
            dead_l = [f for f in vicinity if f in dead]          # the same faces, in a fixed order (see gcent)
            rim_keys = set()
            for f in dead_l:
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
            rim_all = list(dict.fromkeys(v for k in rim_pk for v in at_pos[k]))
            # the copper colour and texel size round the rim (for the fill's texture)
            rim_faces = list(dict.fromkeys(f for v in rim_all for f in v.link_faces if f not in dead))
            dens = []
            for f in rim_faces:
                uvs = [(lp[uvl].uv.x, lp[uvl].uv.y) for lp in f.loops]
                a3 = f.calc_area()
                if a3 > 1e-12 and fclass(f) == "c":
                    dens.append(math.sqrt(abs(_poly_area_2d(uvs)) / a3))
            removed = len(region)
            bmesh.ops.delete(bm, geom=dead_l, context="FACES")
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
                # ordered by the faces (a set of mesh elements iterates by memory address, which changes from
                # run to run, and the file would not rebuild byte for byte)
                return list(dict.fromkeys(e for f in ff for e in f.edges if frozenset(e.verts) not in rim_edges))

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
                interior = list(dict.fromkeys(v for f in ff for v in f.verts if v not in rimset))     # ordered, as above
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
            interior = list(dict.fromkeys(v for f in ff for v in f.verts if v not in rimset))     # ordered, as above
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
            tex = {k: hdef[k] for k in ("band_cm", "far_cm", "clean_cm", "normal_base") if k in hdef}
            reach_h = (float(tex.get("band_cm", ft_cfg.get("band_cm", 1.0)))
                       + float(tex.get("far_cm", ft_cfg.get("far_cm", 1.0))) + 0.6) * CM
            ring_tris = []
            # in a fixed order (by position): a set of faces iterates by memory address, which changes from run to
            # run, and where the triangles' margins meet the first one claims the texel
            near = {f for v in bm.verts if (v.co - C).length < r_rim + reach_h for f in v.link_faces}
            for f in sorted(near, key=lambda f: tuple(round(c, 7) for c in f.calc_center_median())):
                if f[ftag] > 0:
                    continue
                pts = np.array([tuple(v.co) for v in f.verts])
                if float(_polyline_nearest(pts, rim_np)[0].min()) > reach_h:
                    continue
                uvs = np.array([(lp[uvl].uv.x, lp[uvl].uv.y) for lp in f.loops])
                fn = tuple(f.normal)
                cns = np.array([tuple(lp[cnl]) for lp in f.loops])
                for k in range(1, len(pts) - 1):
                    ring_tris.append((pts[[0, k, k + 1]], uvs[[0, k, k + 1]], fn, cns[[0, k, k + 1]]))
            fills.append({"pi": pi, "name": name, "frame": frame, "rim_pts": rim_np, "ring_tris": ring_tris, "tex": tex,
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
                            f"{r['texel_size_vs_kettle']}x the kettle's), grain from {r['grain_patches']} {r['grain_square_px']} px "
                            f"patches (best at {r['grain_from_px']}) scaled "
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


# ---------------------------------------------------------------------------------------- mount patches
def _coincident(me):
    """Each vertex's position group (Tripo splits its mesh along texture seams, so one point can be several
    vertices): (group index per vertex, {group: [vertex indices]})."""
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    _, inv = np.unique(np.round(co.reshape(-1, 3) * 1e6).astype(np.int64), axis=0, return_inverse=True)
    inv = np.asarray(inv).reshape(-1)
    groups = {}
    for i, g in enumerate(inv):
        groups.setdefault(int(g), []).append(i)
    return inv, groups

def _corner_frame(f, x, uvl, cnl):
    """At point x on face f (kit cm): its texture coordinate, and the frame its normal map is read in there: the
    tangent (along u), the bitangent (along v, with the map's handedness) and the corner normals blended."""
    ls = f.loops
    best = None
    for k in range(1, len(ls) - 1):
        tri = (ls[0], ls[k], ls[k + 1])
        w = _bary(x, *(lp.vert.co for lp in tri))
        if best is None or min(w) > best[0]:
            best = (min(w), w, tri)
    _, w, tri = best
    uv = (sum(wi * lp[uvl].uv.x for wi, lp in zip(w, tri)), sum(wi * lp[uvl].uv.y for wi, lp in zip(w, tri)))
    n = sum((wi * Vector(lp[cnl]) for wi, lp in zip(w, tri)), Vector())
    n = n.normalized() if n.length > 1e-9 else f.normal.copy()
    p0, p1, p2 = (lp.vert.co for lp in tri)
    q0, q1, q2 = (lp[uvl].uv for lp in tri)
    e1, e2 = p1 - p0, p2 - p0
    d1, d2 = q1 - q0, q2 - q0
    det = d1.x * d2.y - d2.x * d1.y
    if abs(det) < 1e-18:
        t = n.orthogonal().normalized()
        return uv, t, n.cross(t), n
    t = (e1 * d2.y - e2 * d1.y) / det
    bt = (e2 * d1.x - e1 * d2.x) / det
    t = t - n * t.dot(n)
    t = t.normalized() if t.length > 1e-12 else n.orthogonal().normalized()
    b = n.cross(t)
    if b.dot(bt) < 0:
        b = -b
    return uv, t, b, n


def _hull2d(P):
    """Convex hull (counter-clockwise) of points P (n, 2): Andrew's monotone chain."""
    pts = sorted(set(map(tuple, np.round(np.asarray(P, dtype=float), 6))))
    if len(pts) < 3:
        return np.array(pts)

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return np.array(lo[:-1] + hi[:-1])


def _in_poly(P, poly):
    """Points P (n, 2) inside the closed polygon poly (m, 2): crossing test."""
    x, y = P[:, 0], P[:, 1]
    a = np.asarray(poly, dtype=float)
    b = np.roll(a, -1, axis=0)
    inside = np.zeros(len(P), dtype=bool)
    for (x0, y0), (x1, y1) in zip(a, b):
        cross = (y0 > y) != (y1 > y)
        xi = x0 + (y - y0) * (x1 - x0) / ((y1 - y0) if y1 != y0 else 1e-18)
        inside ^= cross & (x < xi)
    return inside


def _rim_dist(UV, poly):
    """Signed distance (cm) from points UV (n, 2) to the closed polygon poly (m, 2) in the plane, negative inside."""
    d, _, _ = _polyline_nearest(np.c_[UV, np.zeros(len(UV))], np.c_[np.asarray(poly), np.zeros(len(poly))])
    return np.where(_in_poly(UV, poly), -d, d)


def _inpaint(I, F, known, target, r):
    """Exemplar inpainting (after Criminisi, Perez and Toyama 2004): fill the target pixels of image I (h, w, c)
    with (2r+1)-square patches copied from wholly known parts of it, matched on the features F (h, w, k) over each
    patch's filled pixels, one patch at a time at the point of the fill front with the most confidence times the
    strength of the structure (brightness edges) running into it. Returns (filled I, steps, pixels left)."""
    h, w = known.shape
    P = 2 * r + 1
    Ip = np.pad(I, ((r, r), (r, r), (0, 0)))
    Fp = np.pad(F, ((r, r), (r, r), (0, 0)))
    K = np.pad(known, r)
    T = np.pad(target & ~known, r)
    filled = K.copy()
    conf = K.astype(np.float64)
    S = np.zeros((K.shape[0] + 1, K.shape[1] + 1))
    S[1:, 1:] = np.cumsum(np.cumsum(K.astype(np.float64), 0), 1)
    full = np.zeros_like(K)
    full[r:-r, r:-r] = (S[P:, P:] - S[:-P, P:] - S[P:, :-P] + S[:-P, :-P])[:h, :w] > P * P - 0.5
    cy, cx = np.nonzero(full)
    if not len(cy):
        return I, 0, int(T.sum()), np.zeros((h, w), dtype=np.int32), np.zeros((h, w), dtype=np.int32)
    oy, ox = np.mgrid[-r:r + 1, -r:r + 1]
    Q = Fp[cy[:, None, None] + oy[None], cx[:, None, None] + ox[None]].reshape(len(cy), -1).astype(np.float32)
    Q2 = Q * Q
    kf = F.shape[2]
    steps = 0
    todo = T.copy()
    OY = np.zeros(K.shape, dtype=np.int32)
    OX = np.zeros(K.shape, dtype=np.int32)
    while todo.any() and steps < 20000:
        nb = np.zeros_like(filled)
        nb[1:, :] |= filled[:-1, :]
        nb[:-1, :] |= filled[1:, :]
        nb[:, 1:] |= filled[:, :-1]
        nb[:, :-1] |= filled[:, 1:]
        fy, fx = np.nonzero(todo & nb)
        if not len(fy):
            break
        Sc = np.zeros((conf.shape[0] + 1, conf.shape[1] + 1))
        Sc[1:, 1:] = np.cumsum(np.cumsum(conf, 0), 1)
        y0, x0 = fy - r, fx - r
        cs = (Sc[y0 + P, x0 + P] - Sc[y0, x0 + P] - Sc[y0 + P, x0] + Sc[y0, x0]) / (P * P)
        lum = Fp[..., 0] * filled
        gy, gx = np.gradient(lum)
        my, mx_ = np.gradient(filled.astype(np.float64))
        nn = np.hypot(my[fy, fx], mx_[fy, fx]) + 1e-9
        dterm = np.abs(-gy[fy, fx] * mx_[fy, fx] / nn + gx[fy, fx] * my[fy, fx] / nn)
        k = int(np.argmax(cs * (dterm + 0.05)))
        y, x = int(fy[k]), int(fx[k])
        m = filled[y - r:y + r + 1, x - r:x + r + 1]
        mk = np.repeat(m[..., None], kf, axis=2).reshape(-1).astype(np.float32)
        tv = Fp[y - r:y + r + 1, x - r:x + r + 1].reshape(-1).astype(np.float32) * mk
        j = int(np.argmin(Q2 @ mk - 2.0 * (Q @ tv)))
        sy, sx = int(cy[j]), int(cx[j])
        hole = todo[y - r:y + r + 1, x - r:x + r + 1].copy()
        Ip[y - r:y + r + 1, x - r:x + r + 1][hole] = Ip[sy - r:sy + r + 1, sx - r:sx + r + 1][hole]
        Fp[y - r:y + r + 1, x - r:x + r + 1][hole] = Fp[sy - r:sy + r + 1, sx - r:sx + r + 1][hole]
        conf[y - r:y + r + 1, x - r:x + r + 1][hole] = cs[k]
        OY[y - r:y + r + 1, x - r:x + r + 1][hole] = sy - y
        OX[y - r:y + r + 1, x - r:x + r + 1][hole] = sx - x
        filled[y - r:y + r + 1, x - r:x + r + 1][hole] = True
        todo[y - r:y + r + 1, x - r:x + r + 1][hole] = False
        steps += 1
    return Ip[r:-r, r:-r], steps, int(todo.sum()), OY[r:-r, r:-r], OX[r:-r, r:-r]


def _clean_strays(kit, me, BC, MR, NM, centres, radius_cm, kettle=None):
    """Copper or dark texels on the knit near the old mounts (the old strap's colour baked along the floppy
    tip's fold, which the old plate hid): on every face of the mesh within radius_cm of a centre (kit cm) whose
    texels are mostly knit, the ones that aren't are filled in from the knit texels round them, in all three
    maps. kettle (centre, radius, margin in kit cm): a face that lies more than margin outside the kettle's
    sphere is on the nightcap, so its copper texels are strays even where they cover most of it (a small face
    of the fold painted copper all over shows as a copper slit in the knit). Returns how many texels changed."""
    H, W = BC.shape[:2]
    uv_me = me.uv_layers.active.data
    cover = np.zeros((H, W), dtype=bool)
    stray = np.zeros((H, W), dtype=bool)
    cents = [np.array(c, dtype=float) for c in centres]
    for poly in me.polygons:
        x = np.array(kit.K(poly.center), dtype=float)
        if min(np.linalg.norm(x - c) for c in cents) > radius_cm:
            continue
        uvs = [tuple(uv_me[li].uv) for li in poly.loop_indices]
        ys_, xs_ = [], []
        for k in range(1, len(uvs) - 1):
            ys, xs, _, _ = _tri_raster(np.array([uvs[0], uvs[k], uvs[k + 1]]) * (W, H), W, H, 0.0)
            ys_.append(ys)
            xs_.append(xs)
        if not ys_:
            continue
        ys, xs = np.concatenate(ys_), np.concatenate(xs_)
        if not len(ys):
            continue
        rgb = BC[ys, xs, :3].astype(np.float64)
        mx, mn = rgb.max(1), rgb.min(1)
        wool = (mx >= 0.22) & ((mx - mn) / np.maximum(mx, 1e-6) <= 0.33)
        if wool.mean() < 0.6 and (kettle is None
                                  or np.linalg.norm(x - kettle[0]) < kettle[1] + kettle[2]):
            continue                                  # a copper face (the kettle under the brim), left alone
        cover[ys, xs] = True
        stray[ys[~wool], xs[~wool]] = True
    if not stray.any():
        return 0
    have = cover & ~stray
    ys, xs = np.nonzero(stray)
    lab = np.zeros((H, W), dtype=np.int32)
    n = 0
    for y, x in zip(ys, xs):                          # clusters: strays within 6 texels of each other
        if lab[y, x]:
            continue
        n += 1
        st = [(y, x)]
        lab[y, x] = n
        while st:
            cy, cx = st.pop()
            y0, y1, x0, x1 = max(cy - 6, 0), min(cy + 7, H), max(cx - 6, 0), min(cx + 7, W)
            sub = stray[y0:y1, x0:x1] & (lab[y0:y1, x0:x1] == 0)
            for dy, dx in zip(*np.nonzero(sub)):
                lab[y0 + dy, x0 + dx] = n
                st.append((y0 + dy, x0 + dx))
    for k in range(1, n + 1):
        ky, kx = np.nonzero(lab == k)
        y0, y1 = max(int(ky.min()) - 8, 0), min(int(ky.max()) + 9, H)
        x0, x1 = max(int(kx.min()) - 8, 0), min(int(kx.max()) + 9, W)
        sl = (slice(y0, y1), slice(x0, x1))
        if not have[sl].any():
            continue
        m = lab[sl] == k
        for arr_ in (BC, MR, NM):
            filled = _dilate(arr_[sl].astype(np.float64), have[sl])
            arr_[sl][m] = filled[m].astype(np.float32)
    return int(stray.sum())


def patch_mount_holes(kit, ctx):
    """DC-06: the handle no longer meets the nightcap (its straps end in pivot bosses on the kettle), so the holes
    where Tripo's old handle met the cap, which the kit had capped with flat one-colour faces, are knitted shut.
    For each hole (yawn.mount_patches.holes, the capped hole nearest `near`):
      1. the cap's surface round it is fitted: a quadric, by robust least squares, to rays onto an annulus
         fit_r_in_cm to fit_r_out_cm round the hole that land on knit (on the right only those behind the floppy
         tip's fold, fit_skip_u_above); the socket round the hole (the faces within cut_cm of it, the copper and
         the old strap's pad within grow_cm more, never the brim's underside below deep_cm) is found, and the
         surface fitted again without it;
      2. the cap and the socket are cut away, with any faces they enclosed, leaving one hole rimmed by knit; it is
         filled with triangles refined to about edge_cm, their inner corners spread evenly (Tutte) and laid on the
         fitted surface plus the rim's own offset from it carried smoothly inward, so the fill meets the rim with
         no step; the fill, a band of knit band_cm round it and the faces touching them are shaded smooth;
      3. the fill and that band get a tile of their own (tile_px) in a free spot of the atlas, at the knit's own
         texel size, mapped by a projection on the hole's plane;
      4. the tile is painted by exemplar inpainting (patches patch_half_px across, taken from the knit within
         source_cm round the hole, in the plane picture), so the stitches run on across the fill, and the
         picture is carried back into the atlas through the tile's own mapping; the tiles are dilated past their
         edges so mip-maps don't bleed;
      5. stray copper or dark texels left on the knit within stray_cm of the holes (from Tripo's old pads) are
         filled in from the knit round them."""
    cfg = (ctx.spec.get("yawn") or {}).get("mount_patches")
    if not cfg:
        return
    o = ctx.parts.get("body")
    imgs = _tripo_images(o)
    bc_img, mr_img, nm_img = imgs.get("basecolor"), imgs.get("metallic-roughness"), imgs.get("normal")
    if bc_img is None or mr_img is None or nm_img is None:
        ctx.problems.error("yawn mount patches: the body's Tripo material lacks a base colour, metal-rough or "
                           "normal map")
        return
    W, H = bc_img.size

    def read(img):
        a_ = np.empty(W * H * 4, dtype=np.float32)
        img.pixels.foreach_get(a_)
        return a_.reshape(H, W, 4)
    BC, MR, NM = read(bc_img), read(mr_img), read(nm_img)
    BC0, MR0, NM0 = BC.copy(), MR.copy(), NM.copy()
    axx, axz = (float(x) for x in cfg["axis_xz"])
    max_cm = float(cfg.get("max_cm", 3.0))
    edge_cm = float(cfg.get("edge_cm", 0.7))
    band_cm = float(cfg.get("band_cm", 0.35))
    parts_tripo = [p for p in ctx.parts.values() if p.type == "MESH" and
                   any(m is not None and not m.get("kit_material") for m in p.data.materials)]
    occ = kit.uv_owner_mask(parts_tripo, (H, W))
    ed = kit.MeshEdit(o, tags=("yawn_mount",))
    bm, uvl, cnl = ed.bm, ed.uv, ed.cn
    lay = bm.faces.layers.int.get("yawn_mount")
    bm.normal_update()
    bmd = bm.copy()
    bmd.faces.ensure_lookup_table()
    bmd.normal_update()
    uvd = bmd.loops.layers.uv.active
    cnd = bmd.loops.layers.float_vector.get("kit_cn")
    bvh_d = BVHTree.FromBMesh(bmd)
    groups = _flat_groups(bm)
    up = Vector((0.0, 1.0, 0.0))
    holes = []
    for hi, hdef in enumerate(cfg.get("holes") or []):
        near = Vector(hdef["near"])
        best = None
        for g in groups:
            cg = sum((f.calc_center_median() for f in g), Vector()) / len(g)
            d = (cg - near).length
            if best is None or d < best[0]:
                best = (d, g, cg)
        if best is None or best[0] > max_cm:
            ctx.problems.error(f"yawn mount patches: no capped hole within {max_cm} cm of {hdef['name']} {list(near)}")
            continue
        holes.append({"i": hi, "name": hdef["name"], "def": hdef, "caps": best[1], "cg": best[2],
                      "cap_idx": {f.index for f in best[1]}})
    excluded = set()
    for h in holes:
        excluded |= h["cap_idx"]

    def fit_hole(h, ignore, Nv):
        """The cap's surface round a hole: a quadric fitted by robust least squares to rays along -N onto an
        annulus fit_r_in_cm to fit_r_out_cm round the cap's middle, missing the faces in 'ignore' and the kettle's
        copper (on the right only behind the floppy tip's fold, fit_skip_u_above); N is re-aimed along the fitted
        surface's normal at the middle each round."""
        hdef = h["def"]
        r_in = float(hdef.get("fit_r_in_cm", cfg.get("fit_r_in_cm", 2.0)))
        r_out = float(hdef.get("fit_r_out_cm", cfg.get("fit_r_out_cm", 5.5)))
        skip = hdef.get("fit_skip_u_above")
        skip_v = hdef.get("fit_skip_v_below")
        C = h["cg"].copy()
        fit = None
        for _ in range(3):
            V = (up - Nv * up.dot(Nv)).normalized()
            U = V.cross(Nv).normalized()
            rows = []
            for uu in np.arange(-r_out, r_out + 1e-6, 0.4):
                for vv in np.arange(-r_out, r_out + 1e-6, 0.4):
                    r = math.hypot(uu, vv)
                    if r < r_in or r > r_out or (skip is not None and uu > float(skip)):
                        continue
                    if skip_v is not None and vv < float(skip_v):
                        continue
                    hit = bvh_d.ray_cast(C + U * float(uu) + V * float(vv) + Nv * 6.0, -Nv, 14.0)
                    if hit[0] is None or hit[2] in ignore:
                        continue
                    if not wool_at(bmd.faces[hit[2]], hit[0], uvd):
                        continue                    # copper (the kettle under the brim, the old strap) or a shadow
                    rows.append((float(uu), float(vv), float((hit[0] - C).dot(Nv))))
            if len(rows) < 24:
                return fit
            c, rms, keep = _fit_robust(np.array(rows), rounds=8, k=2.5, floor=0.03)
            fit = {"C": C.copy(), "U": U.copy(), "V": V.copy(), "N": Nv.copy(), "c": c, "rms": float(rms),
                   "kept": int(keep.sum()), "rays": len(rows)}
            gu, gv = _q_grad(c, 0.0, 0.0)
            Nv = (Nv - U * float(gu) - V * float(gv)).normalized()
        return fit

    def wool_at(f, x, layer):
        uvc = _uv_at(f, x, layer)
        rgb = _bilerp(BC0, np.array([uvc[0]]), np.array([uvc[1]]))[0][:3]
        return _colour_class(rgb, 0.22) == "w"

    def is_knit(f):
        return wool_at(f, f.calc_center_median(), uvl)

    max_rms = float(cfg.get("max_fit_rms_cm", 0.3))
    deep_cm = float(cfg.get("deep_cm", 0.3))
    grow_cm = float(cfg.get("grow_cm", 1.5))
    # 1. the cap's surface round each hole, first fitted round the cap alone
    for h in holes:
        cg = h["cg"]
        fit = fit_hole(h, h["cap_idx"], Vector((cg.x - axx, 0.0, cg.z - axz)).normalized())
        if fit is None:
            ctx.problems.error(f"yawn mount patches: too few rays round {h['name']} to fit the cap's surface")
            h["bad"] = True
            continue
        h.update(fit)
    holes = [h for h in holes if not h.get("bad")]
    # the socket round each cap: Tripo curled the knit down into the old mount, a lip and walls round the kit's
    # cap at the bottom, and left some of the old handle's own faces with the body (the knob of its strap on the
    # right, copper with its dark shadow). It is laid back onto the cap's surface with the fill. It is grown out
    # from the cap across shared edges: a face joins when its middle, seen square on the hole's plane, lies within
    # cut_cm of the cap's outline (but not the floppy tip's fold beyond keep_u_above, nor the brim's roll below
    # keep_v_below), or within cut_cm + grow_cm when it isn't knit (the old handle's faces); never the kettle's
    # copper. Then notches (a face with two sides on it) and islands (faces it encloses) join too.
    for h in holes:
        C, U, V, N, c = h["C"], h["U"], h["V"], h["N"], h["c"]
        hdef = h["def"]
        keep_u, keep_v = hdef.get("keep_u_above"), hdef.get("keep_v_below")
        cut_cm = float(hdef.get("cut_cm", cfg.get("cut_cm", 0.8)))
        capset = set(h["caps"])
        hull = _hull2d(np.array([((v.co - C).dot(U), (v.co - C).dot(V)) for f in capset for v in f.verts]))
        place = {}

        def where(f):
            if f not in place:
                d = f.calc_center_median() - C
                u, w_ = d.dot(U), d.dot(V)
                place[f] = (u, w_, float(_rim_dist(np.array([[u, w_]]), hull)[0]), d.dot(N) - float(_q(c, u, w_)))
            return place[f]

        def takes(f):
            u, w_, dr, hh = where(f)
            if dr > cut_cm + grow_cm:
                return False
            knit = is_knit(f)
            if hh < -deep_cm and (not knit or f.normal.dot(N) < 0.2):
                return False                   # the brim's roll curling under, or the kettle's copper under it
            kept = (keep_v is not None and w_ < float(keep_v)) or (keep_u is not None and u > float(keep_u))
            return (dr <= cut_cm and not kept) or (not knit and not kept)
        sock = set()
        front = list(capset)
        seen = set(capset)
        while front:
            f = front.pop()
            for e in f.edges:
                for g2 in e.link_faces:
                    if g2 in seen:
                        continue
                    seen.add(g2)
                    if takes(g2):
                        sock.add(g2)
                        front.append(g2)
        dead = sock | capset

        def under(f):
            return where(f)[3] < -deep_cm and (not is_knit(f) or f.normal.dot(N) < 0.2)
        for _ in range(4):
            near = {g2 for f in dead for e in f.edges for g2 in e.link_faces if g2 not in dead}
            add = [f for f in near if where(f)[2] <= cut_cm + 0.6 and not under(f)
                   and sum(1 for e in f.edges if any(g2 in dead for g2 in e.link_faces if g2 is not f)) >= 2]
            if not add:
                break
            sock.update(add)
            dead.update(add)
        # islands: up to 40 faces next to the socket that it encloses (no way out beyond cut_cm + grow_cm)
        near = {g2 for f in dead for e in f.edges for g2 in e.link_faces if g2 not in dead}
        outside = set()
        for f0 in near:
            if f0 in outside or f0 in dead:
                continue
            comp, st2, out = {f0}, [f0], False
            while st2 and not out:
                cf = st2.pop()
                for e in cf.edges:
                    for g2 in e.link_faces:
                        if g2 in dead or g2 in comp:
                            continue
                        if g2 in outside or where(g2)[2] > cut_cm + grow_cm or len(comp) >= 40:
                            out = True
                            break
                        comp.add(g2)
                        st2.append(g2)
                    if out:
                        break
            if out:
                outside |= comp
            else:
                sock.update(comp)
                dead.update(comp)
        h["socket"] = sock
        h["reach"] = float(np.abs(hull).max()) + cut_cm + grow_cm + 1.0
        h["socket_v"] = [round(min(where(f)[1] for f in sock), 2), round(max(where(f)[1] for f in sock), 2)] \
            if sock else []
        excluded |= {f.index for f in dead}
    # ... then fitted again with the socket left out too, so its lip can't pull the surface
    for h in holes:
        fit = fit_hole(h, {f.index for f in h["caps"]} | {f.index for f in h["socket"]}, h["N"].copy())
        if fit is None or fit["rms"] > max_rms:
            ctx.problems.error(f"yawn mount patches: the cap's surface round {h['name']} doesn't fit "
                               f"(rms {None if fit is None else round(fit['rms'], 3)} cm, most {max_rms})")
            h["bad"] = True
            continue
        h.update(fit)
    holes = [h for h in holes if not h.get("bad")]
    # 2. each hole's cap and socket go, then any faces they enclosed (on the right, the underside of the old
    # strap's pad), so one hole is left, rimmed by knit lying on the cap's surface; it is filled with a fresh mesh
    # (bmesh operators drop every Python reference into the mesh they rebuild, so faces are found again by their
    # tags after each one)
    def frame_of(h):
        C, U, V, N = h["C"], h["U"], h["V"], h["N"]

        def frame(p):
            d = p - C
            return d.dot(U), d.dot(V), d.dot(N)
        return frame

    def loops_at(h):
        frame = frame_of(h)
        out = []
        for vs, es in ed.boundary_loops(undirected=True):
            pts = [frame(v.co) for v in vs]
            cu = sum(p[0] for p in pts) / len(pts)
            cv = sum(p[1] for p in pts) / len(pts)
            ch = sum(p[2] - float(_q(h["c"], p[0], p[1])) for p in pts) / len(pts)
            if math.hypot(cu, cv) < h["reach"] and abs(ch) < 3.0:
                out.append((vs, es))
        return out
    for h in holes:
        h["tag_fill"] = 10 * (h["i"] + 1) + 1
        h["tag_ring"] = 10 * (h["i"] + 1) + 2
    # in a fixed order (by position): a set of mesh elements iterates by memory address, which changes from run
    # to run, and the order they go in decides the order the new faces come out in (see repair_holes' gcent)
    bmesh.ops.delete(bm, geom=list(dict.fromkeys(
        [f for h in holes for f in h["caps"]]
        + [f for h in holes for f in sorted(h["socket"], key=lambda f: (
            tuple(round(c, 6) for c in f.calc_center_median()), f.index))])), context="FACES_ONLY")
    ed._clean_loose()
    for h in holes:
        frame = frame_of(h)
        h["island_faces"] = 0
        for _ in range(8):
            lp = loops_at(h)
            if len(lp) <= 1:
                break
            areas = [abs(_poly_area_2d([frame(v.co)[:2] for v in vs])) for vs, es in lp]
            k = int(np.argmax(areas))
            outer = np.array([frame(v.co)[:2] for v in lp[k][0]])
            gone = None
            for j, (vs, es) in enumerate(lp):
                if j == k:
                    continue
                seed = {f for e in es for f in e.link_faces}
                comp, st2, out = set(seed), list(seed), False
                while st2:
                    f = st2.pop()
                    u, w_, _ = frame(f.calc_center_median())
                    if float(_rim_dist(np.array([[u, w_]]), outer)[0]) > 0.3 or len(comp) > 600:
                        out = True
                        break
                    for e in f.edges:
                        for g2 in e.link_faces:
                            if g2 not in comp:
                                comp.add(g2)
                                st2.append(g2)
                if not out:
                    gone = comp
                    break
            if gone is None:
                break
            for f in gone:
                hit = bvh_d.find_nearest(f.calc_center_median())
                if hit[2] is not None:
                    excluded.add(hit[2])
            h["island_faces"] += len(gone)
            bmesh.ops.delete(bm, geom=sorted(gone, key=lambda f: (tuple(round(c, 6) for c in f.calc_center_median()),
                                                                  f.index)), context="FACES_ONLY")    # ordered, as above
            ed._clean_loose()
    for h in holes:
        lp = loops_at(h)
        if len(lp) != 1:
            ctx.problems.error(f"yawn mount patches: {len(lp)} open loops at {h['name']} once its cap and socket "
                               f"went (want 1)")
            h["bad"] = True
        else:
            h["loop"] = lp[0]
    holes = [h for h in holes if not h.get("bad")]
    for h in holes:
        frame = frame_of(h)
        vs, es = h["loop"]
        uvh = [frame(v.co) for v in vs]
        if _poly_area_2d([(a_, b_) for a_, b_, _ in uvh]) < 0:
            vs = vs[::-1]
            uvh = uvh[::-1]
        mat = next((f.material_index for e in es for f in e.link_faces), 0)
        for a_, b_, c_ in _ear_clip([(a_, b_) for a_, b_, _ in uvh]):
            try:
                tf = bm.faces.new((vs[a_], vs[b_], vs[c_]))
            except ValueError:
                continue
            tf.material_index = mat
            tf.smooth = True
            tf[lay] = h["tag_fill"]
        h["rim_n"] = len(vs)
        h["poly"] = np.array([(a_, b_) for a_, b_, _ in uvh])
    for h in holes:
        tag_fill = h["tag_fill"]
        for _ in range(6):
            fill = [f for f in bm.faces if f[lay] == tag_fill]
            fset = set(fill)
            long_e = [e for e in dict.fromkeys(e for f in fill for e in f.edges)      # ordered, as above
                      if len(e.link_faces) == 2 and all(g in fset for g in e.link_faces) and e.calc_length() > edge_cm]
            if not long_e:
                break
            bmesh.ops.subdivide_edges(bm, edges=long_e, cuts=1, use_grid_fill=False)
            ng = [f for f in bm.faces if f[lay] == tag_fill and len(f.verts) > 3]
            if ng:
                bmesh.ops.triangulate(bm, faces=ng, quad_method="BEAUTY", ngon_method="BEAUTY")
    # each fill on the fitted surface: its inner points spread evenly (Tutte) inside the hole's rim, which stays
    # where it is, and lifted onto the surface plus the rim's own offset from it carried smoothly inward
    for h in holes:
        c, N = h["c"], h["N"]
        C, U, V = h["C"], h["U"], h["V"]
        frame = frame_of(h)
        reg = [f for f in bm.faces if f[lay] == h["tag_fill"]]
        fset = set(reg)
        verts = list(dict.fromkeys(v for f in reg for v in f.verts))        # ordered, as above
        fixed = {v for v in verts if any(g not in fset for g in v.link_faces) or
                 any(len(e.link_faces) < 2 for e in v.link_edges)}
        inner = [v for v in verts if v not in fixed]     # (new vertices' indices aren't set, so not by index)
        idx = {v: i for i, v in enumerate(inner)}
        m_ = len(inner)
        if m_:
            L = np.zeros((m_, m_))
            rhs = np.zeros((m_, 3))
            for v, i in idx.items():
                nb = list(dict.fromkeys(e.other_vert(v) for e in v.link_edges if any(g in fset for g in e.link_faces)))
                L[i, i] = len(nb)
                for w2 in nb:
                    if w2 in idx:
                        L[i, idx[w2]] -= 1.0
                    else:
                        u, w_, hh = frame(w2.co)
                        rhs[i] += (u, w_, hh - float(_q(c, u, w_)))
            sol = np.linalg.lstsq(L, rhs, rcond=None)[0]
            for v, i in idx.items():
                u, w_, r = (float(x) for x in sol[i])
                v.co = C + U * u + V * w_ + N * (float(_q(c, u, w_)) + r)
        bm.normal_update()
        h["flipped"] = sum(1 for f in reg if f.normal.dot(N) < 0)
        if h["flipped"]:
            ctx.problems.error(f"yawn mount patches: {h['flipped']} faces of the fill at {h['name']} fold over")
        h.update({"fill_n": len(reg), "inner_n": m_})
    # the ring of knit round each outline that the inpainting's band repaints, in place
    for h in holes:
        c, N, poly = h["c"], h["N"], h["poly"]
        frame = frame_of(h)
        ring = []
        for f in bm.faces:
            if f[lay] != 0:
                continue
            mc = f.calc_center_median()
            u, w_, hh = frame(mc)
            if math.hypot(u, w_) > float(np.abs(poly).max()) + band_cm + 2.0:
                continue
            if abs(hh - float(_q(c, u, w_))) > 0.8 or f.normal.dot(N) < 0.2:
                continue
            if float(_rim_dist(np.array([[u, w_]]), poly)[0]) > band_cm + 0.6:
                continue
            uvc = _uv_at(f, mc, uvl)
            rgb = _bilerp(BC0, np.array([uvc[0]]), np.array([uvc[1]]))[0][:3]
            if _colour_class(rgb, 0.22) == "c":
                continue                                    # the copper under the brim keeps its own texture
            ring.append(f)
        for f in ring:
            f[lay] = h["tag_ring"]
        h["ring_n"] = len(ring)
    # the fill, the ring and every face at the rim's corners take the smooth normals of the surface as it now is
    # (the knit's own normals at the rim still leaned into the old socket, which showed as a dent round the fill)
    shade = {f for f in bm.faces if f[lay] % 10 in (1, 2)}
    shade |= {g for f in bm.faces if f[lay] % 10 == 1 for v in f.verts for g in v.link_faces}
    ed.reshaded.update(shade)
    holes = [h for h in holes if not h.get("bad")]
    # 3. the fill's texture: tiles of a projection on the hole's plane, at the knit's own texel size, each in a
    # free spot of the atlas (Tripo's atlas has no free square much over 60 texels); the ring keeps its own
    tile_px = int(cfg.get("tile_px", 56))
    pad = 3
    for h in holes:
        C, U, V = h["C"], h["U"], h["V"]
        dens = []
        for f in bm.faces:
            if f[lay] != h["tag_ring"]:
                continue
            a3 = f.calc_area()
            uvs = [(lp[uvl].uv.x * W, lp[uvl].uv.y * H) for lp in f.loops]
            if a3 > 1e-6:
                dens.append(math.sqrt(abs(_poly_area_2d(uvs)) / a3))
        px_cm = float(cfg.get("texels_per_cm") or (np.median(dens) if dens else 10.0))
        fill = [f for f in bm.faces if f[lay] == h["tag_fill"]]
        cen = np.array([((f.calc_center_median() - C).dot(U), (f.calc_center_median() - C).dot(V)) for f in fill])
        allp = np.array([((v.co - C).dot(U), (v.co - C).dot(V)) for f in fill for v in f.verts])
        lo, hi = allp.min(0), allp.max(0)
        step = (tile_px - 2 * pad - 2 * edge_cm * px_cm) / px_cm        # a tile's share of the plane, cm
        nx = max(1, int(math.ceil((hi[0] - lo[0]) / step)))
        ny = max(1, int(math.ceil((hi[1] - lo[1]) / step)))
        ix = np.clip(((cen[:, 0] - lo[0]) / step).astype(int), 0, nx - 1)
        iy = np.clip(((cen[:, 1] - lo[1]) / step).astype(int), 0, ny - 1)
        boxes = []
        for tx in range(nx):
            for ty in range(ny):
                tf = [f for f, a_, b_ in zip(fill, ix, iy) if a_ == tx and b_ == ty]
                if not tf:
                    continue
                pts = np.array([((v.co - C).dot(U), (v.co - C).dot(V)) for f in tf for v in f.verts])
                tlo, thi = pts.min(0), pts.max(0)
                bw = int(math.ceil((thi[0] - tlo[0]) * px_cm)) + 2 * pad
                bh = int(math.ceil((thi[1] - tlo[1]) * px_cm)) + 2 * pad
                free = _rect_free(occ, bh, bw)
                if not free.any():
                    ctx.problems.error(f"yawn mount patches: no free {bw} x {bh} px room in the atlas for a tile of "
                                       f"{h['name']}")
                    h["bad"] = True
                    break
                ys, xs = np.nonzero(free)
                k = int(np.argmin(ys * W + xs))
                y0, x0 = int(ys[k]), int(xs[k])
                occ[y0:y0 + bh, x0:x0 + bw] = True
                for f in tf:
                    for lp in f.loops:
                        d = lp.vert.co - C
                        lp[uvl].uv = ((x0 + pad + (d.dot(U) - tlo[0]) * px_cm) / W,
                                      (y0 + pad + (d.dot(V) - tlo[1]) * px_cm) / H)
                boxes.append([x0, y0, bw, bh])
            if h.get("bad"):
                break
        h.update({"px_cm": px_cm, "box": boxes})
    holes = [h for h in holes if not h.get("bad")]
    ed.close()

    # 4. the knit for each hole: a picture of the cap round it, seen square on its plane at the knit's own texel
    # size, with the hole and a band round its rim filled by exemplar inpainting from the knit round it
    me = o.data
    la = me.attributes.get("yawn_mount")
    tags = np.zeros(len(me.polygons), dtype=np.int32)
    la.data.foreach_get("value", tags)
    me.attributes.remove(la)
    for h in holes:
        C, U, V, N, c, poly = h["C"], h["U"], h["V"], h["N"], h["c"], h["poly"]
        px_cm = h["px_cm"]
        span = float(np.abs(poly).max()) + float(cfg.get("source_cm", 3.5))
        n_px = int(math.ceil(2 * span * px_cm)) + 1
        g = (np.arange(n_px) - (n_px - 1) / 2.0) / px_cm                 # plane coordinates of the pixels, cm
        GU, GV = np.meshgrid(g, g)                                         # rows run along V, columns along U
        img = np.zeros((n_px, n_px, 8))                                    # rgb, rough, metal, normal x y z
        state = np.zeros((n_px, n_px), dtype=np.int8)                      # 0 off the knit, 1 knit, 2 in the hole
        cls_dark = np.zeros((n_px, n_px), dtype=bool)
        uvs = np.zeros((n_px * n_px, 2))
        frs = np.zeros((n_px * n_px, 3, 3))
        okk = np.zeros(n_px * n_px, dtype=bool)
        for k_ in range(n_px * n_px):
            iy_, ix_ = divmod(k_, n_px)
            u, w_ = float(GU[iy_, ix_]), float(GV[iy_, ix_])
            q = float(_q(c, u, w_))
            hit = bvh_d.ray_cast(C + U * u + V * w_ + N * (q + 3.0), -N, 6.0)
            if hit[0] is None:
                continue
            if hit[2] in excluded:
                state[iy_, ix_] = 2
                continue
            if abs((hit[0] - C).dot(N) - q) > 0.6:
                continue                                                   # the fold, or under the brim
            uv, T, B, Nn = _corner_frame(bmd.faces[hit[2]], hit[0], uvd, cnd)
            eu = (U - Nn * U.dot(Nn)).normalized()
            ev = Nn.cross(eu)
            uvs[k_] = uv
            frs[k_] = np.array([[T.dot(eu), B.dot(eu), Nn.dot(eu)], [T.dot(ev), B.dot(ev), Nn.dot(ev)],
                                [T.dot(Nn), B.dot(Nn), Nn.dot(Nn)]])
            okk[k_] = True
        col = _bilerp(BC0, uvs[:, 0], uvs[:, 1])
        mrs = _bilerp(MR0, uvs[:, 0], uvs[:, 1])
        tn = _bilerp(NM0, uvs[:, 0], uvs[:, 1])[:, :3] * 2.0 - 1.0
        nl = np.einsum("nij,nj->ni", frs, tn)
        nl /= np.maximum(np.linalg.norm(nl, axis=1, keepdims=True), 1e-9)
        mx, mn = col[:, :3].max(1), col[:, :3].min(1)
        sat = (mx - mn) / np.maximum(mx, 1e-6)
        wool = okk & (sat <= 0.33) & (mx > 0.22)
        dark = okk & (mx <= 0.22)
        flat = np.c_[col[:, :3], mrs[:, 1:3], nl].reshape(n_px, n_px, 8)
        img[:] = flat
        st = state.ravel()
        st[wool.ravel() & (st == 0)] = 1
        state = st.reshape(n_px, n_px)
        cls_dark = dark.reshape(n_px, n_px)
        dr = _rim_dist(np.c_[GU.ravel(), GV.ravel()], poly).reshape(n_px, n_px)
        target = (dr <= 0.0) | ((dr <= band_cm) & ((state == 1) | cls_dark | (state == 2)))
        known = (state == 1) & ~target
        lum = img[..., :3].mean(-1)
        kn = known
        sl = max(float(lum[kn].std()), 1e-3)
        sn = max(float(img[..., 5:7][kn].std()), 1e-3)
        F = np.stack([lum / sl, img[..., 5] / sn, img[..., 6] / sn], -1)
        filled_img, n_steps, left, OY, OX = _inpaint(img, F, known, target, int(cfg.get("patch_half_px", 7)))
        h.update({"plane": filled_img, "plane_g": g, "target": target, "steps": n_steps, "unfilled": left,
                  "plane_px": n_px, "oy": OY, "ox": OX})

    # 5. paint: the fill's tiles take the filled picture; the knit round the rim takes it in the band only
    tbox = []
    for hk, h in enumerate(holes):
        for x0, y0, bw, bh in h["box"]:
            tbox.append((hk, x0, y0, bw, bh))

    def source_at(h, u, w_):
        """The knit's own texture at plane point (u, w_) of a hole: (rgb, rough and metal, the normal in the
        surface's frame there (along U, across, out)) or None off the knit."""
        C, U, V, N, c = h["C"], h["U"], h["V"], h["N"], h["c"]
        q = float(_q(c, u, w_))
        hit = bvh_d.ray_cast(C + U * u + V * w_ + N * (q + 3.0), -N, 6.0)
        if hit[0] is None or hit[2] in excluded or abs((hit[0] - C).dot(N) - q) > 0.6:
            return None
        uv, T, B, Nn = _corner_frame(bmd.faces[hit[2]], hit[0], uvd, cnd)
        return uv, T, B, Nn

    def colour(P, rows_, cols_):
        n = len(P)
        bc = BC0[rows_, cols_].astype(np.float64).copy()
        mr = MR0[rows_, cols_].astype(np.float64).copy()
        nm = NM0[rows_, cols_].astype(np.float64).copy()
        cents = np.array([tuple(h["C"]) for h in holes])
        which = np.argmin(np.linalg.norm(P[:, None, :] - cents[None], axis=-1), axis=1)
        is_fill = np.zeros(n, dtype=bool)
        for hk, x0, y0, bw, bh in tbox:
            is_fill |= (cols_ >= x0) & (cols_ < x0 + bw) & (rows_ >= y0) & (rows_ < y0 + bh)
        src_uv = np.zeros((n, 2))
        src_M = np.zeros((n, 3, 3))       # tangent-space normal at the source -> the target texel's own frame
        use = np.zeros(n, dtype=bool)
        alpha = np.zeros(n)
        for hk, h in enumerate(holes):
            sel = np.nonzero(which == hk)[0]
            if not len(sel):
                continue
            C, U, V, N, c = h["C"], h["U"], h["V"], h["N"], h["c"]
            g = h["plane_g"]
            pxc = h["px_cm"]
            rel = P[sel] - np.array(C)
            uu, vv = rel @ np.array(U), rel @ np.array(V)
            fx = (uu - g[0]) * pxc
            fy = (vv - g[0]) * pxc
            t = _bilinear(h["target"][..., None].astype(np.float64), fy, fx)[:, 0]
            t = np.where(is_fill[sel], 1.0, np.clip(t * 1.5, 0.0, 1.0))
            npx = h["plane_px"]
            iy = np.clip(np.rint(fy).astype(int), 0, npx - 1)
            ix = np.clip(np.rint(fx).astype(int), 0, npx - 1)
            for j, k in enumerate(sel):
                if t[j] <= 1e-4:
                    continue
                us = float(uu[j]) + float(h["ox"][iy[j], ix[j]]) / pxc
                vs_ = float(vv[j]) + float(h["oy"][iy[j], ix[j]]) / pxc
                src = source_at(h, us, vs_)
                if src is None:
                    continue
                uv, T, B, Nn = src
                eu = (U - Nn * U.dot(Nn)).normalized()
                ev = Nn.cross(eu)
                Fs = np.array([tuple(T), tuple(B), tuple(Nn)]).T            # tangent space -> world at the source
                Ls = np.array([tuple(eu), tuple(ev), tuple(Nn)])            # world -> the source's surface frame
                if is_fill[k]:
                    src_M[k] = Ls @ Fs        # the fill's island is the hole's plane: its frame is the surface's
                else:
                    p = Vector(P[k])
                    hit = bvh_d.find_nearest(p)
                    if hit[0] is None or hit[2] in excluded:
                        continue
                    _, T2, B2, N2 = _corner_frame(bmd.faces[hit[2]], hit[0], uvd, cnd)
                    eu2 = (U - N2 * U.dot(N2)).normalized()
                    ev2 = N2.cross(eu2)
                    Lt = np.array([tuple(eu2), tuple(ev2), tuple(N2)]).T    # the surface frame here -> world
                    Et = np.array([tuple(T2), tuple(B2), tuple(N2)])        # world -> this face's tangent space
                    src_M[k] = Et @ Lt @ Ls @ Fs
                src_uv[k] = uv
                use[k] = True
                alpha[k] = float(t[j])
        if use.any():
            ks = np.nonzero(use)[0]
            a_ = alpha[ks][:, None]
            sb = _bilerp(BC0, src_uv[ks, 0], src_uv[ks, 1])
            sm = _bilerp(MR0, src_uv[ks, 0], src_uv[ks, 1])
            sn = _bilerp(NM0, src_uv[ks, 0], src_uv[ks, 1])[:, :3] * 2.0 - 1.0
            sn = np.einsum("nij,nj->ni", src_M[ks], sn)
            sn /= np.maximum(np.linalg.norm(sn, axis=1, keepdims=True), 1e-9)
            bc[ks, :3] = sb[:, :3] * a_ + bc[ks, :3] * (1.0 - a_)
            mr[ks, :3] = sm[:, :3] * a_ + mr[ks, :3] * (1.0 - a_)
            ne = sn * a_ + (nm[ks, :3] * 2.0 - 1.0) * (1.0 - a_)
            ne /= np.maximum(np.linalg.norm(ne, axis=1, keepdims=True), 1e-9)
            nm[ks, :3] = ne * 0.5 + 0.5
        bc[:, 3] = 1.0
        nm[:, 3] = 1.0
        return {"bc": bc.astype(np.float32), "mr": mr.astype(np.float32), "nm": nm.astype(np.float32)}

    mask = tags > 0
    images = {"bc": BC, "mr": MR, "nm": NM}
    protect = kit.uv_owner_mask([p for p in parts_tripo if p is not o], (H, W)) | \
        kit.uv_owner_mask([o], (H, W), skip={o: mask})
    painted = kit.paint_faces(o, mask, images, colour, margin_px=2.0, protect=protect)
    # each fill tile is then filled out to its edges from the texels its faces painted, so filtering at a
    # distance (mipmaps) blends knit with knit, not with what the atlas held there (the old handle's walnut grip
    # and brass straps, whose islands are free now)
    uv_me = me.uv_layers.active.data
    cover = np.zeros((H, W), dtype=bool)
    for pi in np.nonzero(tags % 10 == 1)[0]:
        uvs = [tuple(uv_me[li].uv) for li in me.polygons[int(pi)].loop_indices]
        for k in range(1, len(uvs) - 1):
            ys, xs, _, _ = _tri_raster(np.array([uvs[0], uvs[k], uvs[k + 1]]) * (W, H), W, H, 1.0)
            cover[ys, xs] = True
    for hk, x0, y0, bw, bh in tbox:
        sl = (slice(y0, y0 + bh), slice(x0, x0 + bw))
        if not cover[sl].any():
            continue
        for arr_ in (BC, MR, NM):
            arr_[sl] = _dilate(arr_[sl].astype(np.float64), cover[sl]).astype(np.float32)
    sp = (ctx.spec.get("yawn") or {}).get("spout") or {}
    kettle = None
    if "kettle_centre" in sp and "kettle_radius_cm" in sp:
        kettle = (np.array(sp["kettle_centre"], dtype=float), float(sp["kettle_radius_cm"]),
                  float(cfg.get("stray_off_kettle_cm", 1.0)))
    strays = _clean_strays(kit, me, BC, MR, NM, [tuple(h["C"]) for h in holes], float(cfg.get("stray_cm", 7.0)),
                           kettle)
    for img, arr_ in ((bc_img, BC), (mr_img, MR), (nm_img, NM)):
        img.pixels.foreach_set(arr_.ravel())
        kit._repack_png(img)
    bmd.free()
    _drop_bvh(ctx, {"body"})
    rep = {}
    for h in holes:
        rep[h["name"]] = {"hole_centre_cm": [round(float(x), 2) for x in h["C"]], "fit_rms_cm": round(h["rms"], 3),
                          "rays_kept": f"{h['kept']} of {h['rays']}", "rim_points": h["rim_n"],
                          "fill_and_socket_faces": h["fill_n"], "socket_faces": len(h["socket"]),
                          "socket_v_cm": h["socket_v"], "enclosed_faces_removed": h["island_faces"],
                          "ring_faces": h["ring_n"], "texels_per_cm": round(h["px_cm"], 2), "island_px": list(h["box"]),
                          "inpaint_steps": h["steps"], "inpaint_pixels_left": h["unfilled"],
                          "plane_px": h["plane_px"]}
    ctx.meta["yawn_mount_patches"] = rep
    kit.log("yawn mount patches: " + "; ".join(
        f"{k}: fit rms {v['fit_rms_cm']} cm ({v['rays_kept']} rays), {v['socket_faces']} socket faces cut "
        f"(v {v['socket_v_cm']} cm about the cap's middle), {v['rim_points']} rim points, {v['fill_and_socket_faces']} "
        f"faces in the fill ({v['enclosed_faces_removed']} enclosed faces removed), {v['ring_faces']} ring faces, fill tiles "
        f"{v['island_px']} at {v['texels_per_cm']} px/cm, knit inpainted on a {v['plane_px']} px square of the "
        f"cap round it in {v['inpaint_steps']} patches ({v['inpaint_pixels_left']} pixels left)"
        for k, v in rep.items()) + f"; {painted} texels painted, {strays} stray copper or dark texels on the "
        f"knit near them filled in")


# ------------------------------------------------------------------------------------------ split clean-up
def _drop_bvh(ctx, names):
    """Ctx.bvh caches a tree per part by its vertex count, not its positions: drop the named parts' trees."""
    cache = getattr(ctx, "_bvh", None)
    if isinstance(cache, dict):
        for k in [k for k in cache if k and k[0] in names]:
            del cache[k]


def drop_fins(kit, ctx):
    """Faces of a Tripo part whose corners all sit where another face's corners sit: a fin with no thickness.
    Yawn's body had one, a sliver of leg.L's stem that the segmentation gave the body (1.9 cm long, its point
    1.4 cm under the kettle), with the kit's cap over its edge: at rest it lies along the stem, and when the leg
    swings it stands out of it. Both faces of each such pair go."""
    out = {}
    for name in ("body", "cap-tip", "leg.L", "leg.R"):
        o = ctx.parts.get(name)
        if o is None:
            continue
        bm = bmesh.new()
        bm.from_mesh(o.data)
        seen = {}
        for f in bm.faces:
            k = tuple(sorted(tuple(int(round(c * 1e6)) for c in v.co) for v in f.verts))
            seen.setdefault(k, []).append(f)
        drop = [f for fs in seen.values() if len(fs) > 1 for f in fs]
        if drop:
            bmesh.ops.delete(bm, geom=drop, context="FACES")
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
            bm.to_mesh(o.data)
            o.data.update()
            out[name] = len(drop)
        bm.free()
    _drop_bvh(ctx, set(out))
    ctx.meta["yawn_fins_dropped"] = out
    kit.log("yawn fins: " + (", ".join(f"dropped {n} faces of {k}" for k, n in out.items()) or "none"))


def shade_seam_caps(kit, ctx):
    """The kit closes each cut the split leaves with a flat cap in one colour (one texel), flat-shaded. The caps
    where the nightcap meets its floppy tip show when the tip lifts (the wake clip flips it up 55 degrees): a
    flat dark facet in the knit, as the body's cap faces down into the tip's shadow. Each corner of those caps
    takes the normal of the knit round it at the same point, so a cap shades like the knit beside it and its
    edge doesn't show; its colour stays the kit's knit texel (texture coordinates taken from the rim stretch
    across Tripo's atlas, where the rim crosses a seam of it)."""
    cfg = (ctx.spec.get("yawn") or {}).get("seam_caps") or {}
    tip = ((ctx.spec.get("parts") or {}).get("cap-tip") or {}).get("pivot")
    if tip is None:
        return
    centre = np.array(kit.B(tip))
    radius = float(cfg.get("radius_cm", 7.0)) * kit.CM
    report = {}
    for name in ("body", "cap-tip"):
        o = ctx.parts.get(name)
        if o is None or o.data.uv_layers.active is None:
            continue
        me = o.data
        uvl = me.uv_layers.active
        nl, nf = len(me.loops), len(me.polygons)
        uv = np.empty(nl * 2)
        uvl.data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        lv = np.empty(nl, dtype=np.int64)
        me.loops.foreach_get("vertex_index", lv)
        cn = np.empty(nl * 3)
        me.corner_normals.foreach_get("vector", cn)
        cn = cn.reshape(-1, 3)
        inv, _ = _coincident(me)
        smooth = np.empty(nf, dtype=bool)
        me.polygons.foreach_get("use_smooth", smooth)
        caps = [p.index for p in me.polygons
                if np.linalg.norm(np.array(p.center) - centre) <= radius and not smooth[p.index]
                and float(np.ptp(uv[list(p.loop_indices)], axis=0).max()) < 1e-9]
        if not caps:
            continue
        cap_loop = np.zeros(nl, dtype=bool)
        for fi in caps:
            cap_loop[list(me.polygons[fi].loop_indices)] = True
        groups = {int(inv[lv[l]]) for l in np.nonzero(cap_loop)[0]}
        acc = {}
        for l in np.nonzero(~cap_loop)[0]:
            g = int(inv[lv[l]])
            if g in groups:
                acc[g] = acc.get(g, 0.0) + cn[l]
        new_cn = cn.copy()
        done = 0
        lf = np.empty(nl, dtype=np.int64)          # each corner's face
        for p_ in me.polygons:
            lf[list(p_.loop_indices)] = p_.index
        for l in np.nonzero(cap_loop)[0]:
            n = acc.get(int(inv[lv[l]]))
            if n is None or float(np.linalg.norm(n)) < 1e-12:
                continue
            n = n / float(np.linalg.norm(n))
            fn = np.array(me.polygons[int(lf[l])].normal)
            d = float(n @ fn)
            if d < 0.15:                          # leaned toward the cap's own facing, so it never faces away
                n = n + (0.2 - d) * fn
                n = n / float(np.linalg.norm(n))
            new_cn[l] = n
            done += 1
        for fi in caps:
            me.polygons[fi].use_smooth = True
        me.normals_split_custom_set([tuple(v) for v in new_cn])
        me.update()
        report[name] = {"cap_faces": len(caps), "corners": int(cap_loop.sum()), "corners_given_knit_normal": done}
    ctx.meta["yawn_seam_caps"] = report
    kit.log("yawn seam caps: " + ("; ".join(f"{k} {v['cap_faces']} cap faces, {v['corners_given_knit_normal']} of "
                                           f"{v['corners']} corners take the knit's normal" for k, v in report.items())
                                 or "none found"))


def _rect_free(occ, bh, bw):
    """(y, x) corners of every bh x bw window of occ with nothing in it."""
    S = np.zeros((occ.shape[0] + 1, occ.shape[1] + 1))
    S[1:, 1:] = np.cumsum(np.cumsum(occ.astype(np.float64), 0), 1)
    tot = S[bh:, bw:] - S[:-bh, bw:] - S[bh:, :-bw] + S[:-bh, :-bw]
    return tot < 0.5


def _bilerp(img, u, v):
    """Bilinear samples of img (h, w, c) at UVs u, v (arrays), texel centres at (i + 0.5) / size."""
    h, w = img.shape[:2]
    x = np.clip(u * w - 0.5, 0, w - 1.001)
    y = np.clip(v * h - 0.5, 0, h - 1.001)
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    a = img[y0, x0] * (1 - fx) + img[y0, x0 + 1] * fx
    b = img[y0 + 1, x0] * (1 - fx) + img[y0 + 1, x0 + 1] * fx
    return a * (1 - fy) + b * fy


# --------------------------------------------------------------------------------- swatches for new faces
# New faces (the spout, the fill over the old one, the hips, the cap tip's sleeve, the brim's roll) are painted
# through small square swatches cut from the kettle's own atlas: a plain stretch of copper, a stretch of knit.
# Each swatch is a texture set of its own on a copy of the kettle's Tripo material, read with mirrored
# repeats (so any span of UVs tiles without a seam), at the atlas's own texel size. The bake at the end of
# after_tripo (rebake_all) draws every face, old and new, into one fresh atlas, so the swatches never reach
# the file.
SWATCH_PX = 96


def _img_arr(img):
    W, H = img.size
    a = np.empty(W * H * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(H, W, 4)


def _copper_share(rgb):
    mx = rgb.max(-1)
    mn = rgb.min(-1)
    sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
    return _smoothstep(0.26, 0.40, sat) * _smoothstep(0.03, 0.08, mx)


def _sat_table(a):
    S = np.zeros((a.shape[0] + 1, a.shape[1] + 1))
    S[1:, 1:] = np.cumsum(np.cumsum(np.asarray(a, dtype=np.float64), 0), 1)
    return S


def _win_sum(S, h, w):
    return S[h:, w:] - S[:-h, w:] - S[h:, :-w] + S[:-h, :-w]


def _plain_window(lum, ok, size, margin=4, blur=4.0):
    """(row, col, score) of the size-px square whose blurred luminance varies least, the square and a margin
    round it all inside ok; None if there is none."""
    k = size + 2 * margin
    H, W = lum.shape
    if H < k or W < k:
        return None
    full = _win_sum(_sat_table(ok), k, k) >= k * k - 0.5
    L = _blur(lum, blur)
    n = float(size * size)
    m1 = _win_sum(_sat_table(L), size, size)[margin:margin + H - k + 1, margin:margin + W - k + 1] / n
    m2 = _win_sum(_sat_table(L * L), size, size)[margin:margin + H - k + 1, margin:margin + W - k + 1] / n
    var = np.where(full, m2 - m1 * m1, np.inf)
    if not np.isfinite(var).any():
        return None
    r, c = np.unravel_index(int(np.argmin(var)), var.shape)
    return int(r) + margin, int(c) + margin, float(var[r, c])


def _atlas_px_per_cm(bm, uvl, W, H, faces=None):
    """Texels per design cm over faces of a MeshEdit bmesh (kit cm)."""
    a_uv = a_3d = 0.0
    for f in (faces if faces is not None else bm.faces):
        uvs = [(lp[uvl].uv.x * W, lp[uvl].uv.y * H) for lp in f.loops]
        a_uv += abs(_poly_area_2d(uvs))
        a_3d += f.calc_area()
    return math.sqrt(a_uv / a_3d) if a_3d > 1e-12 else 0.0


def _swatch(kit, ctx, o, kind, box_cm=None, region=None):
    """The material index on o of the swatch material `kind` ("copper" or "knit"), made on first use: a
    SWATCH_PX square of the kettle's atlas where that paint is plainest (its blurred luminance varies least),
    with its slow light-and-shade divided out so it tiles evenly. box_cm: the same swatch laid on by box
    projection (three planar projections blended by the surface's direction, one swatch per box_cm), for a
    curved shape where any one unwrap would stretch it (the spout), with the swatch's normal map left out
    there (the shape's own normals shade it). region: {"centre": [x, y], "ring_cm": [r0, r1], "y_min_cm",
    "z_min_cm"}: look for the square first among the kettle's faces in that ring round the front (so the copper
    it repeats has the face's own mottling), at SWATCH_PX and then 64 px, before the whole atlas. Returns
    (index, info)."""
    store = ctx.meta.setdefault("yawn_swatches", {})
    if box_cm:
        base_i, info = _swatch(kit, ctx, o, kind)
        name = f"yawn-swatch-{kind}-box"
        mat = bpy.data.materials.get(name)
        if mat is None:
            mat = o.data.materials[base_i].copy()
            mat.name = name
            nt = mat.node_tree
            tc = nt.nodes.new("ShaderNodeTexCoord")
            mp = nt.nodes.new("ShaderNodeMapping")
            sc = 1.0 / (float(box_cm) * kit.CM)
            mp.inputs["Scale"].default_value = (sc, sc, sc)
            nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
            for n in nt.nodes:
                if n.type == "TEX_IMAGE" and n.image is not None and not n.image.name.endswith("-normal"):
                    n.projection = "BOX"
                    n.projection_blend = 0.35
                    for lk in list(n.inputs["Vector"].links):
                        nt.links.remove(lk)
                    nt.links.new(mp.outputs["Vector"], n.inputs["Vector"])
                if n.type == "NORMAL_MAP":
                    n.inputs["Strength"].default_value = 0.0
            kit.log(f"yawn swatch {kind}: box-projected copy, {float(box_cm):.2f} cm per swatch")
        me = o.data
        for i, m in enumerate(me.materials):
            if m is mat:
                return i, info
        me.materials.append(mat)
        return len(me.materials) - 1, info
    name = f"yawn-swatch-{kind}"
    mat = bpy.data.materials.get(name)
    if mat is None:
        imgs = _tripo_images(ctx.parts["body"])
        src = next(m for m in ctx.parts["body"].data.materials
                   if m is not None and not m.get("kit_material") and m.use_nodes)
        BC = _img_arr(imgs["basecolor"])
        H, W = BC.shape[:2]
        own = kit.uv_owner_mask([ctx.parts["body"]], (H, W))
        share = _copper_share(BC[..., :3].astype(np.float64))
        if kind == "copper":
            ok = own & (share > 0.9)
        else:
            mx = BC[..., :3].max(-1)
            ok = own & (share < 0.12) & (mx > 0.3)
        lum = BC[..., :3].astype(np.float64) @ np.array([0.2126, 0.7152, 0.0722])
        tries = []
        if region:
            me_ = ctx.parts["body"].data
            me_.calc_loop_triangles()
            uvl_ = me_.uv_layers.active.data
            co = np.empty(len(me_.vertices) * 3)
            me_.vertices.foreach_get("co", co)
            co = co.reshape(-1, 3)
            kco = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / kit.CM
            cxr, cyr = (float(v) for v in region["centre"])
            r0, r1 = (float(v) for v in region["ring_cm"])
            tris = []
            for t in me_.loop_triangles:
                P = kco[list(t.vertices)]
                c_ = P.mean(0)
                if (c_[2] > float(region.get("z_min_cm", 6.0)) and c_[1] > float(region.get("y_min_cm", -99.0))
                        and r0 <= math.hypot(c_[0] - cxr, c_[1] - cyr) <= r1):
                    tris.append((P, np.array([uvl_[lp].uv[:] for lp in t.loops]), (0.0, 0.0, 1.0)))
            ry, rx = _texels_of(tris, W, H, 0.0)[:2]
            near = np.zeros((H, W), dtype=bool)
            near[ry, rx] = True
            tries = [(ok & near, SWATCH_PX, "the face ring"), (ok & near, 64, "the face ring")]
        tries += [(ok, SWATCH_PX, "the whole atlas"), (ok, 64, "the whole atlas")]
        win = None
        for okm, size, where in tries:
            win = _plain_window(lum, okm, size)
            if win is not None:
                break
        if win is None:
            raise kit.SpecError(f"yawn swatch {kind}: no plain {SWATCH_PX} px square of it in the atlas")
        r, c, score = win
        mat = src.copy()
        mat.name = name
        made = {}
        for role, img in imgs.items():
            A = _img_arr(img)[r:r + size, c:c + size].astype(np.float64).copy()
            if role == "basecolor":
                L = A[..., :3] @ np.array([0.2126, 0.7152, 0.0722])
                Lb = _blur(L, size / 6.0)
                A[..., :3] *= (float(np.mean(L)) / np.maximum(Lb, 1e-4))[..., None]
                A[..., :3] = np.clip(A[..., :3], 0.0, 1.0)
            new = bpy.data.images.new(f"{name}-{role}", size, size, alpha=False)
            new.colorspace_settings.name = img.colorspace_settings.name
            px = np.ones((size, size, 4), dtype=np.float32)
            px[..., :3] = A[..., :3]
            new.pixels.foreach_set(px.ravel())
            new.update()
            made[img.name] = new
        for n in mat.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image is not None and n.image.name in made:
                n.image = made[n.image.name]
                n.extension = "MIRROR"
        store[kind] = {"atlas_px": [int(c), int(r)], "size_px": size, "plainness": round(score, 6), "from": where}
        kit.log(f"yawn swatch {kind}: {size} px square from {where} at atlas [{c}, {r}] (blurred luminance variance "
                f"{score:.2e})")
    me = o.data
    for i, m in enumerate(me.materials):
        if m is mat:
            return i, store.get(kind)
    me.materials.append(mat)
    return len(me.materials) - 1, store.get(kind)


# ---------------------------------------------------------------------------------- a planar fill of a rim
def _fill_rim(bm, rim, to2d, height, target, rounds, layer, tag):
    """Close an open rim (BMVerts in order) with triangles laid in the plane to2d(co) -> (u, v) and lifted by
    height(u, v) -> point: ear-clipped, then refined (edges longer than target split, flipped toward a Delaunay
    triangulation, relaxed in the plane without folding), with the rim's own offset from the surface eased
    smoothly inward (a harmonic blend), so the fill meets the rim exactly. Faces get `tag` in the int face
    layer `layer`. Returns the fill faces (in mesh order)."""
    n = len(rim)
    P2 = [to2d(v.co) for v in rim]
    if _poly_area_2d(P2) < 0:
        rim = rim[::-1]
        P2 = P2[::-1]
    res_of = {}
    for v, (u, w) in zip(rim, P2):
        res_of[v] = v.co - height(u, w)
    for i in range(n):
        a_, b_ = rim[i], rim[(i + 1) % n]
        if bm.edges.get((a_, b_)) is None:
            bm.edges.new((a_, b_))
    made = 0
    for a_, b_, c_ in _ear_clip(P2):
        try:
            tf = bm.faces.new((rim[a_], rim[b_], rim[c_]))
        except ValueError:
            continue
        tf[layer] = tag
        made += 1
    rimset = set(rim)
    rim_edges = {frozenset((rim[i], rim[(i + 1) % n])) for i in range(n)}

    def fill_faces():
        return [f for f in bm.faces if f[layer] == tag]

    def inner_edges(ff):
        return list(dict.fromkeys(e for f in ff for e in f.edges if frozenset(e.verts) not in rim_edges))

    def uv2(v):
        return to2d(v.co)

    def signed_area(f):
        return _poly_area_2d([uv2(lp.vert) for lp in f.loops])

    def opposite(f, e):
        return next(v for v in f.verts if v not in e.verts)

    def orient(a_, b_, c_):
        (ax, ay), (bx, by), (cx_, cy_) = uv2(a_), uv2(b_), uv2(c_)
        return (bx - ax) * (cy_ - ay) - (by - ay) * (cx_ - ax)

    def angle_at(c_, a_, b_):
        (cx_, cy_), (ax, ay), (bx, by) = uv2(c_), uv2(a_), uv2(b_)
        x1, y1, x2, y2 = ax - cx_, ay - cy_, bx - cx_, by - cy_
        return abs(math.atan2(x1 * y2 - y1 * x2, x1 * x2 + y1 * y2))

    def tri_pair(e):
        lf = [f for f in e.link_faces if f[layer] == tag]
        return lf if len(lf) == 2 and all(len(f.verts) == 3 for f in lf) else None

    def lift(verts):
        for v in verts:
            u, w = uv2(v)
            v.co = height(u, w) + res_of.get(v, Vector())

    for _ in range(int(rounds)):
        ff = fill_faces()
        long_e = sorted((e for e in inner_edges(ff) if e.calc_length() > target), key=lambda e: -e.calc_length())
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
        for _p in range(6):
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
                    continue
                if bmesh.utils.edge_rotate(e, False) is not None:
                    flips += 1
            if not flips:
                break
        ff = fill_faces()
        interior = list(dict.fromkeys(v for f in ff for v in f.verts if v not in rimset))
        for v in interior:
            res_of.setdefault(v, Vector())
        for _it in range(60):
            for v in interior:
                nbs = [e.other_vert(v) for e in v.link_edges if any(f[layer] == tag for f in e.link_faces)]
                if nbs:
                    res_of[v] = sum((res_of.get(x, Vector()) for x in nbs), Vector()) / len(nbs)
        for _it in range(4):
            for v in interior:
                nbs = [e.other_vert(v) for e in v.link_edges if any(f[layer] == tag for f in e.link_faces)]
                if not nbs:
                    continue
                old = v.co.copy()
                u0, w0 = uv2(v)
                mu = sum(uv2(x)[0] for x in nbs) / len(nbs)
                mw = sum(uv2(x)[1] for x in nbs) / len(nbs)
                v.co = height(u0 + 0.6 * (mu - u0), w0 + 0.6 * (mw - w0))
                if any(signed_area(f) <= 0 for f in v.link_faces if f[layer] == tag):
                    v.co = old
        lift(interior)
    ff = fill_faces()
    for f in ff:
        f.smooth = True
    return ff, made


def _cubic_terms(u, v):
    return np.stack([np.ones_like(u), u, v, u * u, u * v, v * v, u ** 3, u * u * v, u * v * v, v ** 3], -1)


# --------------------------------------------------------------------------------- the front: spout, smile
def _spout_shell(cfg, base_pt, base_n):
    """The spout as rings round a curved axis, kit cm: a dict of rings [[Vector]], their normals, each ring's
    distance along the axis (s) and along the surface (m), the apex, and the axis frames. base_pt: where the
    axis meets the kettle; base_n: the kettle's normal there.

    Its profile (radius against s): a wide foot whose wall stands square to the kettle (radius base_cm, so it
    meets the copper in one thin line, as the reference's does), a rounded shoulder from shoulder_cm[0] to
    shoulder_cm[1] (a smoothstep, so the foot's round top runs into the tube with no edge), and a tube that
    tapers gently from neck_cm to end_cm, turning up from the foot's direction (the kettle's normal raised by
    base_tilt_deg) to tip_tilt_deg above level. The tip is rounded shut: a superellipse of power end_power and
    depth dome_cm, a flat end with a rounded rim (power 2 would be a half-ellipse), which meets the tube square
    so there is no ring, plug or seam."""
    sides = int(cfg.get("sides", 40))
    bury = float(cfg.get("bury_cm", 1.4))
    r_base = float(cfg.get("base_cm", 2.9))
    r_neck = float(cfg.get("neck_cm", 1.35))
    r_end = float(cfg.get("end_cm", 1.2))
    s_a, s_b = (float(x) for x in cfg.get("shoulder_cm", [0.2, 3.0]))
    dome = float(cfg.get("dome_cm", 0.6))
    npow = float(cfg.get("end_power", 3.0))
    tilt0 = math.radians(float(cfg.get("base_tilt_deg", 5.0)))
    tilt1 = math.radians(float(cfg.get("tip_tilt_deg", 35.0)))
    tip = Vector(cfg["tip"])
    n0 = Vector(base_n).normalized()
    side = Vector((1.0, 0.0, 0.0))
    d0 = Quaternion(side, -tilt0) @ n0                  # the normal raised by tilt0 (kit x is Yawn's left)
    d0.normalize()
    d3 = Vector((0.0, math.sin(tilt1), math.cos(tilt1)))
    te = tip - d3 * dome                                 # where the tube ends and the rounded tip begins
    sb = Vector(base_pt)
    h1 = float(cfg.get("h1_cm", 2.0))
    h2 = float(cfg.get("h2_cm", 1.5))
    p0, p1, p2, p3 = sb, sb + d0 * h1, te - d3 * h2, te
    N = 400
    pts = []
    for i in range(N + 1):
        t = i / N
        pts.append(p0 * (1 - t) ** 3 + p1 * (3 * (1 - t) ** 2 * t) + p2 * (3 * (1 - t) * t * t) + p3 * t ** 3)
    cum = [0.0]
    for i in range(N):
        cum.append(cum[-1] + (pts[i + 1] - pts[i]).length)
    L = cum[-1]

    def at(s):
        """axis point and tangent at arc length s (s < 0: straight back along d0, buried)"""
        if s <= 0:
            return sb + d0 * s, d0.copy()
        if s >= L:
            return te + d3 * (s - L), d3.copy()
        k = max(0, min(N - 1, int(np.searchsorted(cum, s)) - 1))
        f = (s - cum[k]) / max(cum[k + 1] - cum[k], 1e-12)
        p = pts[k].lerp(pts[k + 1], f)
        t = (pts[k + 1] - pts[k]).normalized()
        return p, t

    def rad(s):
        x = min(max(s, 0.0), L)
        tube = r_neck + (r_end - r_neck) * (x / L)
        u = min(max((x - s_a) / max(s_b - s_a, 1e-6), 0.0), 1.0)
        return tube + (r_base - tube) * (1.0 - u * u * (3.0 - 2.0 * u))

    def radius(s):
        h = 1e-3
        return rad(s), (rad(s + h) - rad(s - h)) / (2 * h) if 0 < s < L else 0.0

    ring_cm = float(cfg.get("ring_cm", 0.3))
    fine_cm = float(cfg.get("fine_ring_cm", 0.15))
    ss = [-bury, -0.6 * bury]
    s = -0.35
    while s < L - 1e-6:
        ss.append(s)
        s += fine_cm if s < s_b else ring_cm
    ss.append(L)
    rings_k = int(cfg.get("dome_rings", 8))
    # parallel-transported frames along the axis, starting from "down" across the base direction
    ref = Vector((0.0, -1.0, 0.0))
    t0 = at(ss[0])[1]
    Nf = (ref - t0 * ref.dot(t0)).normalized()
    rings, normals, frames, svals, mvals = [], [], [], [], []
    m = 0.0
    prev = None
    for s in ss:
        p, t = at(s)
        Nf = (Nf - t * Nf.dot(t)).normalized()
        Bf = t.cross(Nf).normalized()
        r, dr = radius(s)
        row, nrow = [], []
        for j in range(sides):
            a = 2 * math.pi * j / sides
            radial = Nf * math.cos(a) + Bf * math.sin(a)
            row.append(p + radial * r)
            nrow.append((radial - t * dr).normalized())
        if prev is not None:
            m += (row[sides // 4] - prev).length          # distance along the surface (a side meridian)
        prev = row[sides // 4]
        rings.append(row)
        normals.append(nrow)
        frames.append((p, t, Nf.copy(), Bf.copy()))
        svals.append(s)
        mvals.append(m)
    # the rounded tip: a superellipse quarter from the tube's end to a point on its axis
    p, t, Nf_e, Bf_e = frames[-1]
    e = 2.0 / npow
    for k in range(1, rings_k):
        ph = 0.5 * math.pi * k / rings_k
        cr, sr = math.cos(ph) ** e, math.sin(ph) ** e
        c = p + t * (dome * sr)
        r = r_end * cr
        # the superellipse's normal: (rho^(n-1) / r_end^n, a^(n-1) / dome^n) in (radial, axis)
        gr = cr ** (npow - 1) / r_end ** npow
        ga = sr ** (npow - 1) / dome ** npow
        row, nrow = [], []
        for j in range(sides):
            a = 2 * math.pi * j / sides
            radial = Nf_e * math.cos(a) + Bf_e * math.sin(a)
            row.append(c + radial * r)
            nrow.append((radial * gr + t * ga).normalized())
        m += (row[sides // 4] - prev).length
        prev = row[sides // 4]
        rings.append(row)
        normals.append(nrow)
        svals.append(L + dome * sr)
        mvals.append(m)
    apex = p + t * dome
    m += (apex - prev).length
    return {"rings": rings, "normals": normals, "s": svals, "m": mvals, "apex": apex, "apex_n": t.copy(),
            "apex_m": m, "length": L, "frames": frames, "sides": sides, "axis_end": p, "d0": d0, "d3": d3,
            "radius": rad}


def rebuild_front(kit, ctx):
    """Y-2, DC-21 and L7 at the front: the old spout and the old smile slot are cut out of the kettle, the hole
    is filled with a smooth patch on the kettle's own curve, and a new spout is laid on the patch, on the legs'
    middle (yawn.face_centre). The new spout is one smooth shell: a wide flared foot pressed into the copper, a
    tube that tapers smoothly and turns up, and a tip rounded shut as an elliptical quarter that meets the tube
    with no edge (the tube's taper flattens out to meet it), so there is no ring, plug or seam; its normals are
    the shell's own exact ones. The fill and the spout are painted from the copper swatch (_swatch); the smile
    is a separate engraved line (build_smile)."""
    cfg = (ctx.spec.get("yawn") or {}).get("front")
    if not cfg:
        return
    o = ctx.parts["body"]
    ed = kit.MeshEdit(o, tags=("yawn_front",))
    bm = ed.bm
    uvl = ed.uv
    lay = bm.faces.layers.int.get("yawn_front")
    bm.normal_update()
    cut = cfg["cut"]
    cx, cy = float(cut["centre"][0]), float(cut["centre"][1])
    rx, ry = (float(x) for x in cut["radii_cm"])
    boxes = [tuple(float(x) for x in b) for b in cut.get("boxes", [])]       # [x0, x1, y0, y1]
    brim_y = float(cut.get("below_y_cm", 23.2))

    def in_cut(x, y):
        if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0:
            return True
        return any(b[0] <= x <= b[1] and b[2] <= y <= b[3] for b in boxes)

    # the kettle's own curve round the hole: a cubic height field z(x, y) fitted to the copper in a ring round
    # it (the hole's own faces, the brim above and anything standing off the curve left out)
    fr = cfg.get("fit_ring_cm", [1.0, 3.6])
    pts = []
    for v in bm.verts:
        x, y, z = v.co
        if z < 4.0 or y > brim_y or v.normal.z < 0.45 or in_cut(x, y):
            continue
        dmin = 9.0
        for k in range(48):
            a_ = 2 * math.pi * k / 48
            qx, qy = cx + rx * math.cos(a_), cy + ry * math.sin(a_)
            dmin = min(dmin, math.hypot(x - qx, y - qy))
        for b in boxes:
            ddx = max(b[0] - x, 0.0, x - b[1])
            ddy = max(b[2] - y, 0.0, y - b[3])
            dmin = min(dmin, math.hypot(ddx, ddy))
        if fr[0] <= dmin <= fr[1]:
            pts.append((x, y, z))
    P = np.array(pts)
    if len(P) < 40:
        ctx.problems.error(f"yawn front: only {len(P)} points round the hole to fit the kettle's curve to")
        ed.close()
        return
    keep = np.ones(len(P), dtype=bool)
    A = _cubic_terms(P[:, 0] - cx, P[:, 1] - cy)
    coef = None
    for _ in range(6):
        coef = np.linalg.lstsq(A[keep], P[keep, 2], rcond=None)[0]
        r = A @ coef - P[:, 2]
        rms = float(np.sqrt(np.mean(r[keep] ** 2)))
        new = np.abs(r) < max(2.5 * rms, 0.03)
        if new.sum() < 30 or np.array_equal(new, keep):
            break
        keep = new

    def zfit(x, y):
        return float(_cubic_terms(np.array(x - cx), np.array(y - cy)) @ coef)

    def height(u, w):
        return Vector((u, w, zfit(u, w)))

    # the cut: every face in front whose middle lies in the region, plus notches (a face with two sides on it)
    dead = set()
    for f in bm.faces:
        c = f.calc_center_median()
        if c.z > zfit(c.x, c.y) - 1.6 and c.y < brim_y + 1.0 and in_cut(c.x, c.y):
            dead.add(f)
    for _r in range(4):
        add = [f for f in bm.faces if f not in dead and f.calc_center_median().z > 4.0
               and sum(1 for e in f.edges for g in e.link_faces if g is not f and g in dead) >= 2]
        if not add:
            break
        dead.update(add)
    # islands left inside go too, so the hole keeps one rim
    rest = [f for f in bm.faces if f not in dead]
    near = [f for f in rest if math.hypot(f.calc_center_median().x - cx, f.calc_center_median().y - cy)
            < max(rx, ry) + 3.0 and f.calc_center_median().z > 4.0]
    nearset = set(near)
    seen = set()
    for f in near:
        if f in seen:
            continue
        comp, stack, out = [f], [f], False
        seen.add(f)
        while stack:
            g = stack.pop()
            cc = g.calc_center_median()
            if math.hypot(cc.x - cx, cc.y - cy) > max(rx, ry) + 2.0:
                out = True
            for e in g.edges:
                for h in e.link_faces:
                    if h in nearset and h not in seen:
                        seen.add(h)
                        stack.append(h)
                        comp.append(h)
        if not out:
            dead.update(comp)
    dead_l = [f for f in bm.faces if f in dead]
    n_cut = len(dead_l)
    bmesh.ops.delete(bm, geom=dead_l, context="FACES")
    ed._clean_loose()
    loops = [(vs, es) for vs, es in ed.boundary_loops(undirected=True)
             if math.hypot(sum(v.co.x for v in vs) / len(vs) - cx, sum(v.co.y for v in vs) / len(vs) - cy)
             < max(rx, ry) + 2.0]
    if len(loops) != 1:
        ctx.problems.error(f"yawn front: cutting the old spout and smile left {len(loops)} open rims (want one)")
        ed.close()
        return
    rim = loops[0][0]
    rim_res = [v.co.z - zfit(v.co.x, v.co.y) for v in rim]
    fill, first = _fill_rim(bm, rim, lambda co: (co.x, co.y), height, float(cfg.get("fill_edge_cm", 0.45)),
                            int(cfg.get("fill_rounds", 6)), lay, 1)
    # the fill's normals: the fitted curve's own, eased into the kettle's at the rim (a harmonic blend, like
    # its shape), so its shading runs on from the copper round it with no crease
    def nfit(x, y):
        h = 1e-3
        gx = (zfit(x + h, y) - zfit(x - h, y)) / (2 * h)
        gy = (zfit(x, y + h) - zfit(x, y - h)) / (2 * h)
        return Vector((-gx, -gy, 1.0)).normalized()
    fillset = set(fill)
    rimv = set(rim)
    skin_n = {}
    for v in rim:
        ns = [lp[ed.cn] for g in v.link_faces if g not in fillset for lp in g.loops if lp.vert is v]
        skin_n[v] = sum(ns, Vector()).normalized() if ns else nfit(v.co.x, v.co.y)
    fverts = list(dict.fromkeys(v for f in fill for v in f.verts))
    dn = {v: (skin_n[v] - nfit(v.co.x, v.co.y)) if v in rimv else Vector() for v in fverts}
    inner = [v for v in fverts if v not in rimv]
    nbs = {v: [e.other_vert(v) for e in v.link_edges if any(g in fillset for g in e.link_faces)] for v in inner}
    for _it in range(int(cfg.get("normal_blend_rounds", 400))):
        for v in inner:
            if nbs[v]:
                dn[v] = sum((dn[x] for x in nbs[v]), Vector()) / len(nbs[v])
    for f in fill:
        for lp in f.loops:
            v = lp.vert
            lp[ed.cn] = skin_n[v] if v in rimv else (nfit(v.co.x, v.co.y) + dn[v]).normalized()
    ed.own_normals.update(fill)
    # the new spout: its axis meets the patch at (x, base_y)
    sp = cfg["spout"]
    bm.normal_update()
    bm.faces.index_update()
    tree = BVHTree.FromBMesh(bm)
    xs = float(sp["x_cm"])
    hit = tree.ray_cast(Vector((xs, float(sp["base_y_cm"]), 40.0)), Vector((0.0, 0.0, -1.0)), 60.0)
    if hit[0] is None:
        ctx.problems.error("yawn front: the spout's base ray missed the kettle")
        ed.close()
        return
    base_pt, base_n = hit[0], hit[1]
    if base_n.z < 0:
        base_n = -base_n
    sh = _spout_shell(sp, base_pt, base_n)
    W, H = _tripo_images(o)["basecolor"].size
    pxcm = _atlas_px_per_cm(bm, uvl, W, H, [f for f in bm.faces if f[lay] == 0 and f.calc_center_median().z > 6.0
                                             and abs(f.calc_center_median().x - cx) < 9.0])
    mi, sw = _swatch(kit, ctx, o, "copper", region=cfg.get("swatch_region"))
    tile = sw["size_px"] / max(pxcm, 1e-6)                # cm per swatch, at the kettle's own texel size
    mi_box, _ = _swatch(kit, ctx, o, "copper", box_cm=tile)
    rings, nrm = sh["rings"], sh["normals"]
    sides = sh["sides"]
    V = [[bm.verts.new(p) for p in row] for row in rings]
    apex = bm.verts.new(sh["apex"])
    svals = sh["m"]
    spout_faces = []

    def uv_of(i, j):
        return (j * 2.0 / sides, svals[i] / tile)

    def add_face(vs, uvs, ns):
        f = bm.faces.new(vs)
        f.material_index = mi_box
        f.smooth = True
        f[lay] = 2
        for lp, u, n_ in zip(f.loops, uvs, ns):
            lp[uvl].uv = u
            lp[ed.cn] = n_
        spout_faces.append(f)
    for i in range(len(V) - 1):
        for j in range(sides):
            j2 = (j + 1) % sides
            u_j2 = (j + 1) * 2.0 / sides
            add_face([V[i][j], V[i][j2], V[i + 1][j2], V[i + 1][j]],
                     [uv_of(i, j), (u_j2, svals[i] / tile), (u_j2, svals[i + 1] / tile), uv_of(i + 1, j)],
                     [nrm[i][j], nrm[i][j2], nrm[i + 1][j2], nrm[i + 1][j]])
    last = len(V) - 1
    for j in range(sides):
        j2 = (j + 1) % sides
        u_j2 = (j + 1) * 2.0 / sides
        add_face([V[last][j], V[last][j2], apex],
                 [uv_of(last, j), (u_j2, svals[last] / tile), ((j + 0.5) * 2.0 / sides, sh["apex_m"] / tile)],
                 [nrm[last][j], nrm[last][j2], sh["apex_n"]])
    # the buried end, closed (it never shows: it lies inside the kettle)
    back = bm.verts.new(sum(rings[0], Vector()) / sides)
    for j in range(sides):
        j2 = (j + 1) % sides
        add_face([V[0][j2], V[0][j], back], [uv_of(0, j2), uv_of(0, j), uv_of(0, j)], [-sh["d0"]] * 3)
    ed.own_normals.update(spout_faces)
    bm.normal_update()
    inward = sum(1 for f in spout_faces[:-sides] if f.normal.dot(sum((lp[ed.cn] for lp in f.loops), Vector())) < 0)
    # the fill: the copper swatch, laid flat across the front
    for f in fill:
        f.material_index = mi
        for lp in f.loops:
            lp[uvl].uv = (lp.vert.co.x / tile, lp.vert.co.y / tile)
    # where the spout's foot meets the patch, for the log: the lowest and highest point of that outline
    foot = []
    for j in range(sides):
        for i in range(len(rings) - 1):
            a_, b_ = rings[i][j], rings[i + 1][j]
            za, zb = a_.z - zfit(a_.x, a_.y), b_.z - zfit(b_.x, b_.y)
            if za <= 0 < zb:
                t = za / (za - zb)
                foot.append(a_.lerp(b_, t))
                break
    log = ed.close()
    fy = [p.y for p in foot] or [0.0]
    fx = [p.x for p in foot] or [0.0]
    info = {"faces_cut": n_cut, "rim_vertices": len(rim), "fit_rms_cm": round(rms, 3),
            "rim_off_fit_cm": [round(min(rim_res), 2), round(max(rim_res), 2)], "fill_triangles": len(fill),
            "spout_faces": len(spout_faces), "spout_axis_cm": round(sh["length"], 2),
            "foot_cm": {"x": [round(min(fx), 2), round(max(fx), 2)], "y": [round(min(fy), 2), round(max(fy), 2)]},
            "apex_cm": [round(c, 2) for c in sh["apex"]], "base_cm": [round(c, 2) for c in base_pt],
            "inward_faces": inward, "swatch_cm": round(tile, 2)}
    ctx.meta["yawn_front"] = info
    kit.log(f"yawn front: old spout and smile cut ({n_cut} faces), rim {len(rim)} points ({min(rim_res):+.2f} to "
            f"{max(rim_res):+.2f} cm off the kettle's curve, fitted to {rms:.3f} cm), {len(fill)} fill triangles; "
            f"new spout {len(spout_faces)} faces along a {sh['length']:.2f} cm axis from {info['base_cm']} to "
            f"its tip {info['apex_cm']}, foot x {info['foot_cm']['x']} y {info['foot_cm']['y']}; {inward} faces "
            f"inward; {log}")


def build_smile(kit, ctx):
    """DC-21: the smile as a closed line engraved in the copper (the reference's thin dark smile), on the legs'
    middle: a flat dark strip that follows the kettle's surface along a gentle arc, thickest in the middle and
    rounded at its tapered ends, sunk into the copper so only its face shows, flush (a separate part, smile,
    on the face kit's dark smile paint)."""
    cfg = (ctx.spec.get("yawn") or {}).get("smile")
    if not cfg:
        return
    xc = float(cfg["x_cm"])
    y_low = float(cfg["y_cm"])
    wdt = float(cfg["width_cm"])
    rise = float(cfg["rise_cm"])
    line = float(cfg.get("line_cm", 0.24))
    ends = float(cfg.get("end_line_cm", 0.12))
    top = float(cfg.get("proud_cm", 0.02))
    sink = float(cfg.get("sink_cm", 0.12))
    n = int(cfg.get("samples", 41))
    pts, nrms = [], []
    for i in range(n):
        u = -1 + 2 * i / (n - 1)
        x = xc + u * wdt / 2
        y = y_low + rise * u * u
        hit = ctx.snap([x, y, 40.0], [0, 0, -1], "body")
        if hit is None:
            ctx.problems.error(f"yawn smile: the ray at x {x:.2f} missed the body")
            return
        pts.append(Vector(hit[0]))
        nrms.append(Vector(hit[1]).normalized())
    # arc length and frames along the line
    cum = [0.0]
    for i in range(n - 1):
        cum.append(cum[-1] + (pts[i + 1] - pts[i]).length)
    Lw = cum[-1]
    verts, faces = [], []
    half = []
    for i in range(n):
        u = -1 + 2 * i / (n - 1)
        half.append(0.5 * (ends + (line - ends) * (1 - u * u)))
    # outline in (s, t): along the top edge, round the end, back along the bottom edge, round the other end
    k_end = 6
    outline = []
    for i in range(n):
        outline.append((cum[i], half[i]))
    for k in range(1, k_end):
        a = math.pi / 2 - math.pi * k / k_end
        outline.append((Lw + half[-1] * math.cos(a), half[-1] * math.sin(a)))
    for i in range(n - 1, -1, -1):
        outline.append((cum[i], -half[i]))
    for k in range(1, k_end):
        a = -math.pi / 2 - math.pi * k / k_end
        outline.append((0.0 + half[0] * math.cos(a), half[0] * math.sin(a)))

    def frame_at(s):
        s = min(max(s, 0.0), Lw)
        k = max(0, min(n - 2, int(np.searchsorted(cum, s)) - 1))
        f = (s - cum[k]) / max(cum[k + 1] - cum[k], 1e-12)
        p = pts[k].lerp(pts[k + 1], f)
        nn = nrms[k].lerp(nrms[k + 1], f).normalized()
        t = (pts[k + 1] - pts[k]).normalized()
        b = nn.cross(t).normalized()
        return p, t, b, nn

    m = len(outline)
    for s, tt in outline:
        sc = min(max(s, 0.0), Lw)
        p, t, b, nn = frame_at(sc)
        q = p + t * (s - sc) + b * tt
        verts.append(tuple(q + nn * top))
    for s, tt in outline:
        sc = min(max(s, 0.0), Lw)
        p, t, b, nn = frame_at(sc)
        q = p + t * (s - sc) + b * tt
        verts.append(tuple(q - nn * sink))
    # top and bottom as fans from the middle line, then the walls
    cen_top = len(verts)
    for i in range(n):
        p, t, b, nn = frame_at(cum[i])
        verts.append(tuple(p + nn * top))
    cen_bot = len(verts)
    for i in range(n):
        p, t, b, nn = frame_at(cum[i])
        verts.append(tuple(p - nn * sink))
    # the outline's top edge is outline[0:n], the end cap outline[n:n+k_end-1], bottom edge reversed after
    top_edge = list(range(0, n))
    end1 = list(range(n, n + k_end - 1))
    bot_edge = list(range(n + k_end - 1, n + k_end - 1 + n))      # runs from i = n-1 down to 0
    end0 = list(range(n + k_end - 1 + n, m))
    for i in range(n - 1):
        a_, b_ = top_edge[i], top_edge[i + 1]
        c_, d_ = bot_edge[n - 1 - i], bot_edge[n - 2 - i]
        faces.append((cen_top + i, b_, a_))
        faces.append((cen_top + i, cen_top + i + 1, b_))
        faces.append((cen_top + i, d_, cen_top + i + 1))
        faces.append((cen_top + i, c_, d_))
    ring1 = [top_edge[-1]] + end1 + [bot_edge[0]]
    for k in range(len(ring1) - 1):
        faces.append((cen_top + n - 1, ring1[k + 1], ring1[k]))
    ring0 = [bot_edge[-1]] + end0 + [top_edge[0]]
    for k in range(len(ring0) - 1):
        faces.append((cen_top + 0, ring0[k + 1], ring0[k]))
    for fc in list(faces):
        faces.append(tuple(m + x if x < m else cen_bot + (x - cen_top) for x in fc[::-1]))
    for k in range(m):
        k2 = (k + 1) % m
        faces.append((k, k2, m + k2, m + k))
    obj = kit.mesh_object("smile", [(verts, faces, cfg.get("material", "smile"))], smooth_deg=60.0)
    mid = list(pts[n // 2])
    kit.set_frame(obj, kit.frame_matrix(mid, [1, 0, 0], [0, 1, 0], [0, 0, 1]))
    ctx.parts["smile"] = obj
    ctx.kinds["smile"] = "face-kit"
    ctx.meta["yawn_smile"] = {"centre_cm": [round(c, 2) for c in mid], "length_cm": round(Lw, 2),
                              "line_cm": [ends, line], "proud_cm": top, "sunk_cm": sink}
    kit.log(f"yawn smile: an engraved line {Lw:.2f} cm long along the copper, {ends}-{line} cm wide, centred "
            f"{[round(c, 2) for c in mid]}, standing {top} cm proud")


# ------------------------------------------------------------------------------ one fresh atlas, and its paint
def _atlas_texels(kit, objs, W, H, margin=2.0):
    """Every texel of a shared W x H atlas under the parts' faces (and margin texels round them): rows, cols,
    points in kit cm, inside (not a margin texel), the part's index in objs, and the face index."""
    tris, owner, fidx = [], [], []
    for oi, o in enumerate(objs):
        me = o.data
        me.calc_loop_triangles()
        uvl = me.uv_layers.active.data
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        M = np.array(o.matrix_world)
        wco = co @ M[:3, :3].T + M[:3, 3]
        kco = np.stack([wco[:, 0], wco[:, 2], -wco[:, 1]], 1) / kit.CM
        for t in me.loop_triangles:
            tris.append((kco[list(t.vertices)], np.array([uvl[lp].uv[:] for lp in t.loops]), (0.0, 0.0, 1.0)))
            owner.append(oi)
            fidx.append(t.polygon_index)
    ys, xs, X, ins, ti, _ = _texels_of(tris, W, H, margin)
    return ys, xs, X, ins, np.array(owner, dtype=np.int64)[ti], np.array(fidx, dtype=np.int64)[ti]


def _srgb_to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _lin_to_srgb(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def _grid_lowpass(X, val, w, cell, sigma):
    """A Gaussian mean of val (weights w) over points X (n, 3) in 3D, read back at every point: the values
    binned in cubes of side cell, blurred (normalised) with sigma, interpolated trilinearly."""
    lo = X.min(0) - 3 * sigma - cell
    idx = np.floor((X - lo) / cell).astype(np.int64)
    shape = idx.max(0) + int(math.ceil(3 * sigma / cell)) + 3
    S = np.zeros(shape)
    Wt = np.zeros(shape)
    np.add.at(S, (idx[:, 0], idx[:, 1], idx[:, 2]), val * w)
    np.add.at(Wt, (idx[:, 0], idx[:, 1], idx[:, 2]), w)
    sg = sigma / cell
    r = max(1, int(math.ceil(3 * sg)))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sg) ** 2)
    k /= k.sum()

    def conv(A):
        for ax in range(3):
            pw = [(0, 0)] * 3
            pw[ax] = (r, r)
            P = np.pad(A, pw)
            out = np.zeros_like(A)
            n = A.shape[ax]
            for i, wt in enumerate(k):
                sl = [slice(None)] * 3
                sl[ax] = slice(i, i + n)
                out += wt * P[tuple(sl)]
            A = out
        return A
    Sb, Wb = conv(S), conv(Wt)
    G = np.where(Wb > 1e-9, Sb / np.maximum(Wb, 1e-12), 0.0)
    Gw = Wb
    f = (X - lo) / cell - 0.5
    i0 = np.clip(np.floor(f).astype(np.int64), 0, np.array(shape) - 2)
    t = np.clip(f - i0, 0.0, 1.0)
    out = np.zeros(len(X))
    wsum = np.zeros(len(X))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                wgt = ((t[:, 0] if dx else 1 - t[:, 0]) * (t[:, 1] if dy else 1 - t[:, 1]) *
                       (t[:, 2] if dz else 1 - t[:, 2]))
                gi = (i0[:, 0] + dx, i0[:, 1] + dy, i0[:, 2] + dz)
                have = Gw[gi] > 1e-6
                out += np.where(have, wgt * G[gi], 0.0)
                wsum += np.where(have, wgt, 0.0)
    return np.where(wsum > 1e-9, out / np.maximum(wsum, 1e-12), np.nan)


def _grid_field(Xs, V, w, Xe, cell, sigma):
    """A Gaussian mean of the values V (n, c) at points Xs (n, 3), weights w, read at the points Xe (m, 3):
    the samples binned in cubes of side cell, blurred with sigma, interpolated trilinearly. Returns (values
    (m, c), the blurred weight at each point (m,)), the values NaN where no sample reaches."""
    lo = np.minimum(Xs.min(0), Xe.min(0)) - 3 * sigma - cell
    hi = np.maximum(Xs.max(0), Xe.max(0)) + 3 * sigma + cell
    shape = np.floor((hi - lo) / cell).astype(np.int64) + 3
    idx = np.floor((Xs - lo) / cell).astype(np.int64)
    C = V.shape[1]
    S = np.zeros(tuple(shape) + (C,))
    Wt = np.zeros(tuple(shape))
    for k in range(C):
        np.add.at(S[..., k], (idx[:, 0], idx[:, 1], idx[:, 2]), V[:, k] * w)
    np.add.at(Wt, (idx[:, 0], idx[:, 1], idx[:, 2]), w)
    sg = sigma / cell
    r = max(1, int(math.ceil(3 * sg)))
    kern = np.exp(-0.5 * (np.arange(-r, r + 1) / sg) ** 2)
    kern /= kern.sum()

    def conv(A):
        for ax in range(3):
            pw = [(0, 0)] * A.ndim
            pw[ax] = (r, r)
            P = np.pad(A, pw)
            out = np.zeros_like(A)
            n = A.shape[ax]
            for i, wt in enumerate(kern):
                sl = [slice(None)] * A.ndim
                sl[ax] = slice(i, i + n)
                out += wt * P[tuple(sl)]
            A = out
        return A
    Sb, Wb = conv(S), conv(Wt)
    f = (Xe - lo) / cell - 0.5
    i0 = np.clip(np.floor(f).astype(np.int64), 0, shape - 2)
    t = np.clip(f - i0, 0.0, 1.0)
    num = np.zeros((len(Xe), C))
    den = np.zeros(len(Xe))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                wgt = ((t[:, 0] if dx else 1 - t[:, 0]) * (t[:, 1] if dy else 1 - t[:, 1]) *
                       (t[:, 2] if dz else 1 - t[:, 2]))
                gi = (i0[:, 0] + dx, i0[:, 1] + dy, i0[:, 2] + dz)
                num += wgt[:, None] * Sb[gi]
                den += wgt * Wb[gi]
    val = np.where(den[:, None] > 1e-9, num / np.maximum(den, 1e-12)[:, None], np.nan)
    return val, den


def rebake_all(kit, ctx):
    """AQ-17: one fresh, even atlas for every Tripo-painted part (the kettle with its spout and nightcap, the
    cap's tip and both legs), baked from what they look like now (the module's paint, the swatches on the new
    faces), then de-lit and cleaned (delight, clean_knit). Returns the rebake's info."""
    cfg = (ctx.spec.get("yawn") or {}).get("rebake")
    if not cfg:
        return None
    info = kit.rebake(ctx, list(cfg["parts"]), px_per_cm=cfg.get("px_per_cm"), name=cfg.get("name", "kettle"),
                      size=int(cfg.get("size", 1024)), margin_px=int(cfg.get("margin_px", 4)),
                      supersample=int(cfg.get("supersample", 2)), angle_deg=float(cfg.get("angle_deg", 66.0)))
    ctx.meta["yawn_rebake"] = {k: info[k] for k in ("parts", "side", "px_per_cm", "before_px_per_cm", "material",
                                                     "images")}
    bleed_islands(kit, ctx, info)       # first, so no pass reads the bake's empty black round a sliver island
    match_new_copper(kit, ctx, info)
    brim_line(kit, ctx, info)
    delight(kit, ctx, info)
    clean_knit(kit, ctx, info)
    clean_copper(kit, ctx, info)
    bleed_islands(kit, ctx, info)
    me = ctx.parts["body"].data
    if me.attributes.get("yawn_front") is not None:
        me.attributes.remove(me.attributes["yawn_front"])
    return info


def bleed_islands(kit, ctx, info):
    """Each island of the fresh atlas spread outward into the gaps round it, all islands at once, so two
    neighbours meet halfway across the gap and no island's paint (the cap's wool beside the kettle's copper)
    reaches into another's edge when the texture is filtered or shrunk for distance (it showed as a pale
    outline round a copper island beside the smile). Run straight after the bake too: Cycles leaves a sliver
    island it can't paint (no texel centre inside it) black all round, and the paint passes read the texels
    round each face. In all three maps."""
    cfg = (ctx.spec.get("yawn") or {}).get("rebake") or {}
    imgs = _baked_images(info)
    W, H = imgs["basecolor"].size
    objs = [ctx.parts[n] for n in info["parts"]]
    ys, xs, X, ins, part, _ = _atlas_texels(kit, objs, W, H, margin=0.0)
    inside = np.zeros((H, W), dtype=bool)
    inside[ys[ins], xs[ins]] = True
    rounds = 2 * int(cfg.get("margin_px", 4)) + 2
    for role, img in imgs.items():
        A = _img_arr(img)
        A[..., :3] = np.where(inside[..., None], A[..., :3], _dilate(A[..., :3].astype(np.float64), inside, rounds))
        img.pixels.foreach_set(A.ravel())
        img.update()
        kit._repack_png(img)
    kit.log(f"yawn atlas islands spread {rounds} px into the gaps round them")


def match_new_copper(kit, ctx, info):
    """The copper laid on the new faces (the fill over the old spout and smile, the new spout, the hips' round
    caps and the ring round them) brought to the colour of each part's own copper round it: each channel
    (linear) scaled so the part's new faces' median meets the median of its copper within ring_cm of them;
    then the fill's slow tone eased into the copper's round its edge (fill faces, tag 1), so the patch shows no
    edge or lighter ground. A part's new faces carry the face tag yawn_front (1 fill, 2 the spout)."""
    cfg = (ctx.spec.get("yawn") or {}).get("match_copper")
    if not cfg:
        return
    imgs = _baked_images(info)
    bc_img = imgs["basecolor"]
    W, H = bc_img.size
    objs = [ctx.parts[n] for n in info["parts"]]
    ys, xs, X, ins, part, face = _atlas_texels(kit, objs, W, H, margin=float(cfg.get("margin_px", 3.0)))
    BC = _img_arr(bc_img)
    rgb = BC[ys, xs, :3].astype(np.float64)
    share = _copper_share(rgb)
    lin = _srgb_to_lin(rgb)
    out = lin.copy()
    ring = float(cfg.get("ring_cm", 2.5))
    sig = float(cfg.get("edge_sigma_cm", 0.6))
    cell = float(cfg.get("edge_cell_cm", 0.3))
    rep = {}
    for pi, o in enumerate(objs):
        att = o.data.attributes.get("yawn_front")
        if att is None:
            continue
        tag = np.zeros(len(o.data.polygons), dtype=np.int64)
        att.data.foreach_get("value", tag)
        isb = part == pi
        t = np.where(isb, tag[np.where(isb, face, 0)], 0)
        new = isb & (t > 0)
        old = isb & (t == 0) & (share > 0.6)
        if new.sum() < 50:
            continue
        kd = KDTree(int(new.sum()))
        for i, q in enumerate(X[new]):
            kd.insert(q, i)
        kd.balance()
        near = np.zeros(len(X), dtype=bool)
        for i in np.nonzero(old)[0]:
            near[i] = kd.find(X[i])[2] < ring
        if near.sum() < 50:
            continue
        want = np.median(lin[near & ins], 0)
        have = np.median(lin[new & ins], 0)
        gain = want / np.maximum(have, 1e-6)
        out[new] = lin[new] * gain
        # the fill's slow tone eased into the copper's round its edge: the copper's local mean (a Gaussian of
        # edge_sigma_cm over the copper within ring_cm) against the fill's own, the difference applied in full
        # at the edge and fading inward as the copper's reach does; both means from texels under the faces only
        # (a margin texel can hold another island's paint)
        fill = isb & (t == 1)
        r_ = {"new_texels": int(new.sum()), "ring_texels": int(near.sum()),
              "gain_rgb": [round(float(g), 3) for g in gain]}
        if fill.sum() > 50:
            lg = np.log(np.maximum(out, 1e-4))
            nin, fin = near & ins, fill & ins
            lo_v, lo_w = _grid_field(X[nin], lg[nin], np.ones(int(nin.sum())), X[fill], cell, sig)
            in_v, in_w = _grid_field(X[fin], lg[fin], np.ones(int(fin.sum())), X[fill], cell, sig)
            k = np.clip(2.0 * lo_w / np.maximum(lo_w + in_w, 1e-9), 0.0, 1.0)
            d = np.where(np.isfinite(lo_v) & np.isfinite(in_v), lo_v - in_v, 0.0) * k[:, None]
            out[fill] = np.exp(lg[fill] + d)
            r_["edge_shift_log_p99"] = round(float(np.percentile(np.abs(d), 99)), 3)
        rep[o.name] = r_
    if not rep:
        return
    BC[ys, xs, :3] = _lin_to_srgb(out).astype(np.float32)
    bc_img.pixels.foreach_set(BC.ravel())
    bc_img.update()
    kit._repack_png(bc_img)
    ctx.meta["yawn_match_copper"] = rep
    kit.log(f"yawn new copper matched to each part's own round it: {rep}")


def brim_line(kit, ctx, info):
    """Where the nightcap's wool ends on the kettle: at each bearing round the kettle's axis (bearings of them,
    from straight ahead), the height (kit cm) of the wool's lowest edge on the kettle part, read from the
    fresh atlas (the percentile-th lowest of the woollen texels: copper share under wool_share, luminance over
    wool_lum, so the shaded underside of the brim's roll counts), with a
    bearing far below its neighbours (a pale glint on the copper) left out and filled from them. delight,
    clean_knit and clean_copper use it to keep the copper's paint and the wool's apart. Returns
    (heights per bearing, axis x, axis z)."""
    cfg = (ctx.spec.get("yawn") or {}).get("brim")
    if not cfg:
        return None
    imgs = _baked_images(info)
    W, H = imgs["basecolor"].size
    objs = [ctx.parts[n] for n in info["parts"]]
    names = [o.name for o in objs]
    kb = names.index(cfg.get("part", "body"))
    ys, xs, X, ins, part, _ = _atlas_texels(kit, objs, W, H, margin=0.0)
    rgb = _img_arr(imgs["basecolor"])[ys, xs, :3].astype(np.float64)
    share = _copper_share(rgb)
    lum = rgb @ np.array([0.2126, 0.7152, 0.0722])
    axx, axz = (float(v) for v in cfg.get("axis_xz", [-1.72, -1.4]))
    nb = int(cfg.get("bearings", 36))
    bear = ((np.degrees(np.arctan2(X[:, 0] - axx, X[:, 2] - axz)) % 360.0) / (360.0 / nb)).astype(np.int64) % nb
    knit = (part == kb) & ins & (share < float(cfg.get("wool_share", 0.08))) & (lum > float(cfg.get("wool_lum", 0.25)))
    brim = np.full(nb, np.nan)
    for k in range(nb):
        m = knit & (bear == k)
        if m.sum() > 50:
            brim[k] = np.percentile(X[m, 1], float(cfg.get("percentile", 3.0)))
    okb = np.isfinite(brim)
    if okb.sum() >= 3:
        med = np.array([np.nanmedian(np.take(brim, range(k - 2, k + 3), mode="wrap")) for k in range(nb)])
        okb &= ~(brim < med - 1.5)
    if okb.sum() < nb // 2:
        ctx.problems.warn(f"yawn brim: the wool's edge was found at only {int(okb.sum())} of {nb} bearings")
    kk = np.arange(nb)
    brim = np.interp(kk, np.concatenate([kk[okb] - nb, kk[okb], kk[okb] + nb]), np.concatenate([brim[okb]] * 3))
    ctx.meta["yawn_brim"] = {"axis_xz": [axx, axz], "heights_cm": [round(float(v), 2) for v in brim]}
    kit.log(f"yawn brim: the wool ends at y {[round(float(v), 1) for v in brim]} cm (every {360 // nb} deg from "
            f"straight ahead)")
    return brim, axx, axz


def _bearing_heights(ctx, X):
    """The brim's height (kit cm) at the bearing of each point of X (n, 3), from brim_line; None without it."""
    b = ctx.meta.get("yawn_brim")
    if not b:
        return None
    brim = np.array(b["heights_cm"])
    nb = len(brim)
    axx, axz = b["axis_xz"]
    bear = ((np.degrees(np.arctan2(X[:, 0] - axx, X[:, 2] - axz)) % 360.0) / (360.0 / nb)).astype(np.int64) % nb
    return brim[bear]


def _baked_images(info):
    out = {}
    for n in info["images"]:
        for role in ("basecolor", "metallic-roughness", "normal"):
            if n.endswith("-" + role):
                out[role] = bpy.data.images[n]
    return out


def delight(kit, ctx, info):
    """Y-3: the copper's baked light and shade taken out. Tripo painted light into the copper (pale blotches
    on the forehead and cheeks, a dark band under the brim, darker sides), so it read as painted clay rather
    than metal that takes its light from the world. Each group of parts (the kettle; the two legs) has its
    copper's luminance low-passed over the surface in 3D (a Gaussian of sigma_cm over cubes of cell_cm,
    weighted by how coppery each texel is), and every copper texel is scaled by (the group's median /
    that low-pass) ^ strength, so slow light and shade go and the grain, scratches and hammer marks (finer
    than sigma) stay. The wool, and the soft ramp between the two, keep their paint."""
    cfg = (ctx.spec.get("yawn") or {}).get("delight")
    if not cfg:
        return
    imgs = _baked_images(info)
    bc_img = imgs["basecolor"]
    W, H = bc_img.size
    objs = [ctx.parts[n] for n in info["parts"]]
    ys, xs, X, ins, part, _ = _atlas_texels(kit, objs, W, H, margin=float(cfg.get("margin_px", 3.0)))
    BC = _img_arr(bc_img)
    rgb = BC[ys, xs, :3].astype(np.float64)
    share = _copper_share(rgb)
    lin = _srgb_to_lin(rgb)
    Y = np.maximum(lin @ np.array([0.2126, 0.7152, 0.0722]), 1e-4)
    out = lin.copy()
    rep = {}
    names = [o.name for o in objs]
    yb = _bearing_heights(ctx, X)
    pad = float(cfg.get("brim_pad_cm", 0.3))
    # the copper's highlights came through material_pass's shoulder (its brightest channel rolled off toward
    # top instead of clipping): each texel is taken back up that curve before its gain and down it after, so
    # a gain over 1 never clips the red channel at 255 (it did on 10% of the legs' copper) and a texel the
    # gain leaves alone comes back as it was
    sh = (((ctx.spec.get("yawn") or {}).get("material_pass") or {}).get("copper_shift") or {}).get("shoulder")
    knee, top = (float(sh[0]), float(sh[1])) if sh else (None, None)

    def unroll(c):
        if knee is None:
            return c
        peak = c.max(-1, keepdims=True)
        t = np.clip((peak - knee) / (top - knee), 0.0, 0.999)
        up = knee - (top - knee) * np.log(1.0 - t)
        return c * np.where(peak > knee, up / np.maximum(peak, 1e-9), 1.0)

    def roll(c):
        if knee is None:
            return c
        peak = c.max(-1, keepdims=True)
        down = knee + (top - knee) * (1.0 - np.exp(-(peak - knee) / (top - knee)))
        return c * np.where(peak > knee, down / np.maximum(peak, 1e-9), 1.0)
    touched = np.zeros(len(rgb), dtype=bool)
    for gname, members in cfg["groups"].items():
        sel = np.isin(part, [names.index(m) for m in members if m in names])
        cu = sel & (share > 0.3)
        if yb is not None and gname in cfg.get("below_brim", []):
            cu &= X[:, 1] < yb + pad          # the wool's warm specks are clean_knit's, not light to take out
        if cu.sum() < 100:
            continue
        logY = np.log(Y)
        low = _grid_lowpass(X[cu], logY[cu], share[cu], float(cfg.get("cell_cm", 0.6)), float(cfg["sigma_cm"]))
        target = float(np.median(logY[cu & (share > 0.8)]))
        a = float(cfg.get("strength", 0.85))
        lo_g, hi_g = cfg.get("gain_range", [0.55, 1.8])
        gain = np.exp(a * (target - low))
        gain = np.where(np.isfinite(gain), np.clip(gain, lo_g, hi_g), 1.0)
        k = share[cu][:, None]
        out[cu] = unroll(lin[cu]) * (1.0 + k * (gain[:, None] - 1.0))
        touched |= cu
        spread0 = float(np.std(low[np.isfinite(low)]))
        rep[gname] = {"texels": int(cu.sum()), "median_luminance": round(math.exp(target), 4),
                      "slow_spread_log": round(spread0, 3), "gain": [round(float(np.percentile(gain, 1)), 3),
                                                                      round(float(np.percentile(gain, 99)), 3)]}
    out[touched] = roll(out[touched])
    rep["texels_over_250"] = int((out[touched].max(-1) >= 0.956).sum())     # 250 of 255 in sRGB
    BC[ys, xs, :3] = _lin_to_srgb(out).astype(np.float32)
    bc_img.pixels.foreach_set(BC.ravel())
    bc_img.update()
    kit._repack_png(bc_img)
    ctx.meta["yawn_delight"] = rep
    kit.log(f"yawn delight: {rep}")


def _components(mask):
    """Connected pieces of a 2D bool mask (8-neighbours): (index image, -1 off the mask; root label of each
    masked pixel in mask order)."""
    H, W = mask.shape
    idx = -np.ones((H, W), dtype=np.int64)
    ys, xs = np.nonzero(mask)
    n = len(ys)
    idx[ys, xs] = np.arange(n)
    us, vs = [], []
    for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
        if dx >= 0:
            a_, b_ = idx[0:H - dy, 0:W - dx], idx[dy:, dx:]
        else:
            a_, b_ = idx[0:H - dy, -dx:], idx[dy:, :W + dx]
        ok = (a_ >= 0) & (b_ >= 0)
        us.append(a_[ok])
        vs.append(b_[ok])
    u = np.concatenate(us) if us else np.zeros(0, dtype=np.int64)
    v = np.concatenate(vs) if vs else np.zeros(0, dtype=np.int64)
    parent = np.arange(n)
    while len(u):
        pu, pv = parent[u], parent[v]
        lo, hi = np.minimum(pu, pv), np.maximum(pu, pv)
        ch = lo != hi
        if not ch.any():
            break
        np.minimum.at(parent, hi[ch], lo[ch])
        while True:
            pp = parent[parent]
            if np.array_equal(pp, parent):
                break
            parent = pp
    return idx, parent


def _grow_mask(m, r):
    out = m.copy()
    for _ in range(int(r)):
        g = out.copy()
        g[1:] |= out[:-1]
        g[:-1] |= out[1:]
        g[:, 1:] |= out[:, :-1]
        g[:, :-1] |= out[:, 1:]
        out = g
    return out


def _patch_tiles(maps, lum, target, good, pm, prt, tile, shift, order=None):
    """Paint the texels of target (a bool atlas mask on part prt) tile by tile (tile px squares) with copies of
    nearby good texels of the same part, in all maps: for each tile the offset (up to shift px) whose source is
    all good and whose border best matches the tile's own border (the good texels round it, by luminance),
    so the paint's grain runs on across the edge. order: a per-texel key (smallest first) for the tiles, so
    each can lean on the ones done before it (they turn good). Returns (tiles patched, tiles left)."""
    H, W = target.shape
    ty_all, tx_all = np.nonzero(target)
    if not len(ty_all):
        return 0, 0
    cells = {}
    for k, (y_, x_) in enumerate(zip(ty_all, tx_all)):
        cells.setdefault((y_ // tile, x_ // tile), []).append(k)
    keys = list(cells)
    if order is not None:
        keys.sort(key=lambda c: min(order[ty_all[k], tx_all[k]] for k in cells[c]))
    done = left = 0
    todo = target.copy()
    for c in keys:
        ks = np.array(cells[c])
        ty, tx = ty_all[ks], tx_all[ks]
        tm = np.zeros((H, W), dtype=bool)
        tm[ty, tx] = True
        ring = _grow_mask(tm, 3) & ~todo & (pm == prt)
        ry, rx = np.nonzero(ring)
        best = None
        for dy in range(-shift, shift + 1, 2):
            for dx in range(-shift, shift + 1, 2):
                if not (dy or dx):
                    continue
                sy, sx = ty + dy, tx + dx
                if sy.min() < 0 or sy.max() >= H or sx.min() < 0 or sx.max() >= W:
                    continue
                if not (good[sy, sx].all() and (pm[sy, sx] == prt).all()):
                    continue
                qy, qx = ry + dy, rx + dx
                inb = (qy >= 0) & (qy < H) & (qx >= 0) & (qx < W)
                okr = np.zeros(len(ry), dtype=bool)
                okr[inb] = good[ry[inb], rx[inb]] & (pm[qy[inb], qx[inb]] == prt)
                sc = (float(np.mean((lum[ry, rx][okr] - lum[qy, qx][okr]) ** 2)) if okr.sum() >= 4
                      else 1.0 + 0.001 * (dy * dy + dx * dx))
                if best is None or sc < best[0]:
                    best = (sc, dy, dx)
        if best is None:
            left += 1
            continue
        _, dy, dx = best
        for A in maps.values():
            A[ty, tx, :3] = A[ty + dy, tx + dx, :3]
        lum[ty, tx] = lum[ty + dy, tx + dx]
        good[ty, tx] = True
        todo[ty, tx] = False
        done += 1
    return done, left


def clean_knit(kit, ctx, info):
    """MOT2-15 and DC-21's specks: copper-coloured, brown or peach paint on the wool (Tripo's copper bleeding
    across a seam into the crease under the folded tip, and stray specks), found as warm islands in the atlas
    (copper share above warm_share, inside one UV island) that lie on the nightcap: on the kettle part, above
    the brim (most of their texels more than above_brim_cm over the wool's lowest edge at their bearing round
    the kettle's axis, so the kettle's own copper is never touched); on a part that is all wool (wool_parts),
    anywhere. Each is painted over in all three maps, tile by tile (tile_px), with a patch of the knit beside
    it (the offset whose border matches best, so the stitches run on), or a masked blur of the wool round it
    where no clean patch fits; specks under min_patch_px are blurred over."""
    cfg = (ctx.spec.get("yawn") or {}).get("clean_knit")
    if not cfg:
        return
    imgs = _baked_images(info)
    bc_img = imgs["basecolor"]
    W, H = bc_img.size
    objs = [ctx.parts[n] for n in info["parts"]]
    names = [o.name for o in objs]
    ys, xs, X, ins, part, _ = _atlas_texels(kit, objs, W, H, margin=float(cfg.get("margin_px", 3.0)))
    BC = _img_arr(bc_img)
    rgb = BC[ys, xs, :3].astype(np.float64)
    share = _copper_share(rgb)
    lum_t = rgb @ np.array([0.2126, 0.7152, 0.0722])
    texel_cm2 = 1.0 / max(float(info["px_per_cm"]) * 0.8, 1e-6) ** 2      # design cm^2 per texel
    pm = -np.ones((H, W), dtype=np.int64)
    pm[ys, xs] = part
    pt = np.full((H, W, 3), np.nan)
    pt[ys, xs] = X
    kb = names.index(ctx.spec["yawn"].get("brim", {}).get("part", "body"))
    yb = _bearing_heights(ctx, X)
    if yb is None:
        ctx.problems.warn("yawn knit clean-up: no brim line (yawn.brim) to tell the wool from the copper")
        return
    above = (part == kb) & (X[:, 1] > yb + float(cfg.get("above_brim_cm", 0.4)))
    ab = np.zeros((H, W), dtype=bool)
    ab[ys, xs] = above
    warm = np.zeros((H, W), dtype=bool)
    warm[ys, xs] = (share > float(cfg.get("warm_share", 0.12))) & ins      # islands' own texels: margins would
    idx, root = _components(warm)                                            # join neighbouring islands
    sizes = np.bincount(root, minlength=len(root))
    wy, wx = np.nonzero(warm)
    wool_parts = {names.index(n) for n in cfg.get("wool_parts", []) if n in names}
    max_px = float(cfg.get("max_cm2", 12.0)) / texel_cm2
    found = []
    cand = np.nonzero(sizes[root] <= max_px)[0]
    order = cand[np.argsort(root[cand], kind="stable")]
    cuts = np.nonzero(np.diff(root[order]))[0] + 1
    for sel in np.split(order, cuts):
        if not len(sel):
            continue
        py, px = wy[sel], wx[sel]
        own = pm[py, px]
        if not (own >= 0).any():
            continue
        prt = int(np.bincount(own[own >= 0]).argmax())
        if prt in wool_parts or (prt == kb and ab[py, px].mean() > 0.5):
            found.append((py, px, prt))
    good = (pm >= 0) & ~_grow_mask(warm, 2)
    maps = {role: _img_arr(img) for role, img in imgs.items()}
    lum = BC[..., :3].astype(np.float64) @ np.array([0.2126, 0.7152, 0.0722])
    rep = {"spots": len(found), "tiny": 0, "texels": 0, "patched": 0, "blurred": 0, "where_cm": []}
    shift = int(cfg.get("max_shift_px", 40))
    min_patch = int(cfg.get("min_patch_px", 6))
    tile = int(cfg.get("tile_px", 16))
    sig = float(cfg.get("sigma_px", 4.0))
    tiny = [f for f in found if len(f[0]) < min_patch]
    found = [f for f in found if len(f[0]) >= min_patch]
    if tiny:
        tm = np.zeros((H, W), dtype=bool)
        for py, px, prt in tiny:
            tm[py, px] = True
        tm = _grow_mask(tm, 1) & (pm >= 0)
        ty, tx = np.nonzero(tm)
        for role, A in maps.items():
            if role == "normal":
                A[ty, tx, :3] = (0.5, 0.5, 1.0)
            else:
                Fm = _blur_masked(A[..., :3].astype(np.float64), good, sig)
                A[ty, tx, :3] = Fm[ty, tx]
        rep["tiny"] = len(tiny)
        rep["texels"] += len(ty)
    for py, px, prt in found:
        whole = np.zeros((H, W), dtype=bool)
        whole[py, px] = True
        whole = _grow_mask(whole, 2) & (pm == prt)
        done, left = _patch_tiles(maps, lum, whole, good, pm, prt, tile, shift)
        if left:
            rest = whole & ~good
            ty, tx = np.nonzero(rest)
            for role, A in maps.items():
                if role == "normal":
                    A[ty, tx, :3] = (0.5, 0.5, 1.0)
                else:
                    Fm = _blur_masked(A[..., :3].astype(np.float64), good & (pm == prt), sig)
                    A[ty, tx, :3] = Fm[ty, tx]
        rep["patched"] += done
        rep["blurred"] += left
        rep["texels"] += int(whole.sum())
        P = pt[py, px]
        P = P[np.isfinite(P[:, 0])]
        if len(P):
            rep["where_cm"].append([names[prt]] + [round(float(c), 1) for c in P.mean(0)] +
                                   [round(len(py) * texel_cm2, 2)])
    if found or tiny:
        for role, img in imgs.items():
            img.pixels.foreach_set(maps[role].ravel())
            img.update()
            kit._repack_png(img)
    ctx.meta["yawn_clean_knit"] = rep
    kit.log(f"yawn knit clean-up: {rep['spots']} spots ({rep['tiny']} specks blurred "
            f"over), {rep['texels']} texels ({rep['patched']} tiles patched from the knit beside them, "
            f"{rep['blurred']} blurred): {sorted(rep['where_cm'], key=lambda w: -w[-1])[:12]}")


def _circ_smooth(a, sigma):
    """A closed sequence of values (n,) or points (n, k) smoothed with a Gaussian of sigma samples, wrapping."""
    a = np.asarray(a, dtype=np.float64)
    n = len(a)
    r = max(1, int(math.ceil(3 * sigma)))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / max(sigma, 1e-6)) ** 2)
    k /= k.sum()
    out = np.zeros_like(a)
    for i, w in zip(range(-r, r + 1), k):
        out += w * np.roll(a, -i, axis=0)
    return out


def build_brim_roll(kit, ctx):
    """DC-21: the nightcap's neat rolled brim all round. Tripo's cap meets the copper as a torn, bumpy edge on
    Yawn's left; a roll of knit is laid along the wool's lower edge all the way round and covers it, the way the
    reference's cap ends in a folded brim. The edge is found by rays round the kettle's axis (every step_deg,
    the lowest height where the paint turns to wool and stays wool), steadied (a running median, then a
    Gaussian of smooth_deg), and the roll's middle runs lift_cm above it, out_cm off the cap's surface; its
    cross-section is an ellipse radius_cm out by height_cm tall (inner_cm on its buried side). It is painted
    from the knit swatch, its
    stitches running round the cap, a whole even number of swatches round so the pattern meets itself."""
    cfg = (ctx.spec.get("yawn") or {}).get("brim_roll")
    if not cfg:
        return
    o = ctx.parts["body"]
    imgs = _tripo_images(o)
    BC = _img_arr(imgs["basecolor"])
    H, W = BC.shape[:2]
    ed = kit.MeshEdit(o, tags=("yawn_roll",))
    bm = ed.bm
    uvl = ed.uv
    lay = bm.faces.layers.int.get("yawn_roll")
    bm.normal_update()
    bm.faces.ensure_lookup_table()
    tree = BVHTree.FromBMesh(bm)
    axx, axz = (float(v) for v in cfg.get("axis_xz", [-1.72, -1.4]))
    step = float(cfg.get("step_deg", 2.5))
    nb = int(round(360.0 / step))
    y0, y1 = (float(v) for v in cfg.get("search_y_cm", [13.0, 31.0]))
    dy = 0.1

    def colour_at(f, p):
        # the paint at a point on face f: barycentric over its first fan triangle that holds it
        ls = list(f.loops)
        for k in range(1, len(ls) - 1):
            a_, b_, c_ = ls[0], ls[k], ls[k + 1]
            v0, v1, v2 = b_.vert.co - a_.vert.co, c_.vert.co - a_.vert.co, p - a_.vert.co
            d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
            den = d00 * d11 - d01 * d01
            if abs(den) < 1e-12:
                continue
            bv = (d11 * d20 - d01 * d21) / den
            bw = (d00 * d21 - d01 * d20) / den
            bu = 1 - bv - bw
            if min(bu, bv, bw) >= -0.02 or k == len(ls) - 2:
                uv = a_[uvl].uv * bu + b_[uvl].uv * bv + c_[uvl].uv * bw
                x_ = min(max(int(uv.x * W), 0), W - 1)
                y_ = min(max(int(uv.y * H), 0), H - 1)
                return BC[y_, x_, :3].astype(np.float64)
        return None

    edge = np.full(nb, np.nan)
    ys_ = np.arange(y0, y1 + 1e-9, dy)
    for i in range(nb):
        az = math.radians(i * step)
        d = Vector((math.sin(az), 0.0, math.cos(az)))
        wool = []
        for y in ys_:
            loc, nrm, fi, dist = tree.ray_cast(Vector((axx, y, axz)) + d * 30.0, -d, 40.0)
            if loc is None:
                wool.append(None)
                continue
            c = colour_at(bm.faces[fi], loc)
            if c is None:
                wool.append(None)
                continue
            sh = float(_copper_share(c[None])[0])
            wool.append(sh < 0.15 and float(c.max()) > 0.3)
        run = int(cfg.get("run", 6))
        for j in range(len(wool) - run):
            if all(wool[j + k] for k in range(run)):
                edge[i] = ys_[j]
                break
    ok = np.isfinite(edge)
    if ok.sum() < nb // 2:
        ctx.problems.error(f"yawn brim roll: the wool's edge was found at only {int(ok.sum())} of {nb} bearings")
        ed.close()
        return
    kk = np.arange(nb)
    edge = np.interp(kk, np.concatenate([kk[ok] - nb, kk[ok], kk[ok] + nb]), np.concatenate([edge[ok]] * 3))
    med = int(cfg.get("median_samples", 5))
    edge_m = np.array([np.median(np.take(edge, range(i - med, i + med + 1), mode="wrap")) for i in range(nb)])
    line = _circ_smooth(edge_m, float(cfg.get("smooth_deg", 10.0)) / step)
    lift = float(cfg.get("lift_cm", 0.3))
    out_cm = float(cfg.get("out_cm", 0.15))
    C, Nn = [], []
    for i in range(nb):
        az = math.radians(i * step)
        d = Vector((math.sin(az), 0.0, math.cos(az)))
        y = float(line[i]) + lift
        loc, nrm, fi, dist = tree.ray_cast(Vector((axx, y, axz)) + d * 30.0, -d, 40.0)
        if loc is None:
            ctx.problems.error(f"yawn brim roll: no cap at bearing {i * step:.1f} deg, height {y:.2f} cm")
            ed.close()
            return
        C.append(np.array(loc[:]))
        Nn.append(np.array(d[:]))
    C = np.array(C)
    # the surface's distance from the axis, steadied, then the roll's middle out_cm beyond it
    rad = np.hypot(C[:, 0] - axx, C[:, 2] - axz)
    rad = _circ_smooth(rad, float(cfg.get("smooth_deg", 10.0)) / step)
    P = np.stack([axx + (rad + out_cm) * np.array([n[0] for n in Nn]),
                  line + lift,
                  axz + (rad + out_cm) * np.array([n[2] for n in Nn])], 1)
    P = _circ_smooth(P, float(cfg.get("path_smooth_deg", 5.0)) / step)
    sides = int(cfg.get("sides", 16))
    rn, rv = float(cfg.get("radius_cm", 0.95)), float(cfg.get("height_cm", 0.85))
    rin = float(cfg.get("inner_cm", rn))         # the half buried in the cap: thinner, so it takes less texture
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    rings, nrms = [], []
    for i in range(nb):
        t = Vector(T[i])
        out = Vector((P[i][0] - axx, 0.0, P[i][2] - axz)).normalized()
        out = (out - t * out.dot(t)).normalized()
        up = t.cross(out).normalized()
        if up.y < 0:
            up = -up
        row, nrow = [], []
        for j in range(sides):
            a = 2 * math.pi * j / sides
            ro = rn if math.cos(a) >= 0 else rin
            row.append(Vector(P[i]) + out * (ro * math.cos(a)) + up * (rv * math.sin(a)))
            nrow.append((out * (math.cos(a) / ro) + up * (math.sin(a) / rv)).normalized())
        rings.append(row)
        nrms.append(nrow)
    seg = np.linalg.norm(np.roll(P, -1, 0) - P, axis=1)
    L = float(seg.sum())
    mi, sw = _swatch(kit, ctx, o, "knit")
    pxcm = _atlas_px_per_cm(bm, uvl, W, H, [f for f in bm.faces if f[lay] == 0 and f.calc_center_median().y > 24.0])
    tile = sw["size_px"] / max(pxcm, 1e-6)
    n_u = max(2, 2 * int(round(L / tile / 2.0)))
    per = math.pi * (math.sqrt((rn * rn + rv * rv) / 2.0) + math.sqrt((rin * rin + rv * rv) / 2.0))
    n_v = max(2, 2 * int(round(per / tile / 2.0)))
    cum = np.concatenate([[0.0], np.cumsum(seg)])
    V = [[bm.verts.new(p) for p in row] for row in rings]
    made = []
    for i in range(nb):
        i2 = (i + 1) % nb
        u0 = cum[i] / L * n_u
        u1 = cum[i + 1] / L * n_u
        for j in range(sides):
            j2 = (j + 1) % sides
            v0 = j / sides * n_v
            v1 = (j + 1) / sides * n_v
            f = bm.faces.new((V[i][j], V[i2][j], V[i2][j2], V[i][j2]))
            f.material_index = mi
            f.smooth = True
            f[lay] = 1
            for lp, uv, nn in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1)),
                                  (nrms[i][j], nrms[i2][j], nrms[i2][j2], nrms[i][j2])):
                lp[uvl].uv = uv
                lp[ed.cn] = nn
            made.append(f)
    ed.own_normals.update(made)
    bm.normal_update()
    inward = sum(1 for f in made if f.normal.dot(sum((lp[ed.cn] for lp in f.loops), Vector())) < 0)
    log = ed.close()
    info = {"bearings": nb, "edge_cm": [round(float(edge.min()), 2), round(float(edge.max()), 2)],
            "line_cm": [round(float(line.min()), 2), round(float(line.max()), 2)],
            "steadied_by_cm": round(float(np.abs(edge - line).max()), 2), "length_cm": round(L, 1),
            "edge_every_10_deg": [round(float(edge[i]), 1) for i in range(0, nb, max(1, int(round(10 / step))))],
            "line_every_10_deg": [round(float(line[i]), 1) for i in range(0, nb, max(1, int(round(10 / step))))],
            "faces": len(made), "swatches_round": n_u, "inward_faces": inward}
    ctx.meta["yawn_brim_roll"] = info
    kit.log(f"yawn brim roll: {info}; {log}")


def _taubin(wgt, rounds):
    """Taubin's shrink-free smoothing of the vertices in wgt ({vertex: weight}, in a fixed order): each moves
    its weight's share of the way toward the middle of its neighbours (0.5, then back 0.53), rounds times, so
    a spike or a pinch goes and the surface's own curve stays."""
    for _ in range(int(rounds)):
        for f in (0.5, -0.53):
            new = {}
            for v, w in wgt.items():
                nb = [e.other_vert(v) for e in v.link_edges]
                if nb:
                    avg = sum((x.co for x in nb), Vector()) / len(nb)
                    new[v] = v.co + (avg - v.co) * (f * w)
            for v, q in new.items():
                v.co = q


def smooth_spots(kit, ctx):
    """Y-3's dark dent under the brim above Yawn's right eye: a pinch in Tripo's copper (and the edge of the
    module's patch over its eye socket) that held a shadow. Round each spot (centre, radius_cm) the copper's
    vertices (those whose paint is copper; the knit stays where it is) are smoothed in place (Taubin's
    shrink-free smoothing, rounds times, fading out to nothing at the radius), and the faces round them shaded
    from their new shape. A spot with any_paint moves its vertices whatever their paint (under the kettle,
    where Tripo painted the leg sockets dark and the hips repaint them copper later)."""
    spots = (ctx.spec.get("yawn") or {}).get("smooth_spots")
    if not spots:
        return
    o = ctx.parts["body"]
    BC = _img_arr(_tripo_images(o)["basecolor"])
    H, W = BC.shape[:2]
    ed = kit.MeshEdit(o)
    bm = ed.bm
    uvl = ed.uv
    out = []
    for sp in spots:
        c = Vector(sp["centre"])
        R = float(sp["radius_cm"])

        def copper(v):
            if not v.link_loops:
                return False
            u, w = v.link_loops[0][uvl].uv
            px = BC[min(max(int(w * H), 0), H - 1), min(max(int(u * W), 0), W - 1), :3].astype(np.float64)
            return float(_copper_share(px[None])[0]) > 0.5
        move = [v for v in bm.verts if (v.co - c).length < R and (sp.get("any_paint") or copper(v))]
        wgt = {v: float(_smoothstep(R, 0.45 * R, (v.co - c).length)) for v in move}
        start = {v: v.co.copy() for v in move}
        _taubin(wgt, sp.get("rounds", 12))
        faces = {f for v in move for f in v.link_faces}
        ed.reshaded.update(faces)
        ed.own_normals.difference_update(faces)
        moved = max(((v.co - start[v]).length for v in move), default=0.0)
        out.append({"name": sp.get("name", ""), "vertices": len(move), "most_moved_cm": round(moved, 3)})
    log = ed.close()
    ctx.meta["yawn_smooth_spots"] = out
    kit.log(f"yawn smoothed spots: {out}; {log}")


def clean_copper(kit, ctx, info):
    """Y-3's baked white spot under the brim, and any like it: small pale spots on the kettle's copper (texels
    much paler and greyer than the copper round them: copper share under pale_share and luminance over
    pale_rel times the local copper's), below the brim line clean_knit found (more than below_brim_cm under
    it), smaller than max_cm2, painted over with the copper beside them (_patch_tiles), in all three maps."""
    cfg = (ctx.spec.get("yawn") or {}).get("clean_copper")
    if not cfg or not ctx.meta.get("yawn_brim"):
        return
    imgs = _baked_images(info)
    W, H = imgs["basecolor"].size
    objs = [ctx.parts[n] for n in info["parts"]]
    names = [o.name for o in objs]
    kb = names.index("body")
    ys, xs, X, ins, part, _ = _atlas_texels(kit, objs, W, H, margin=3.0)
    maps = {role: _img_arr(img) for role, img in imgs.items()}
    BC = maps["basecolor"]
    rgb = BC[ys, xs, :3].astype(np.float64)
    share = _copper_share(rgb)
    lumv = rgb @ np.array([0.2126, 0.7152, 0.0722])
    below = (part == kb) & (X[:, 1] < _bearing_heights(ctx, X) - float(cfg.get("below_brim_cm", 0.5)))
    pm = -np.ones((H, W), dtype=np.int64)
    pm[ys, xs] = part
    L = np.zeros((H, W))
    L[ys, xs] = lumv
    cu = np.zeros((H, W), dtype=bool)
    cu[ys, xs] = below & ins & (share > 0.6)
    Lm = _blur_masked(L, cu, float(cfg.get("sigma_px", 6.0)))
    pale = np.zeros((H, W), dtype=bool)
    pale[ys, xs] = (below & ins & (share < float(cfg.get("pale_share", 0.45))) &
                    (lumv > float(cfg.get("pale_rel", 1.15)) * Lm[ys, xs]))
    idx, root = _components(pale)
    sizes = np.bincount(root, minlength=len(root))
    py_all, px_all = np.nonzero(pale)
    texel_cm2 = 1.0 / max(float(info["px_per_cm"]) * 0.8, 1e-6) ** 2
    max_px = float(cfg.get("max_cm2", 1.0)) / texel_cm2
    target = np.zeros((H, W), dtype=bool)
    keep = sizes[root] <= max_px
    target[py_all[keep], px_all[keep]] = True
    target = _grow_mask(target, 1) & (pm == kb)
    good = cu & ~target
    lum = BC[..., :3].astype(np.float64) @ np.array([0.2126, 0.7152, 0.0722])
    done, left = _patch_tiles(maps, lum, target, good, pm, kb, int(cfg.get("tile_px", 8)),
                              int(cfg.get("max_shift_px", 24)))
    if target.any():
        for role, img in imgs.items():
            img.pixels.foreach_set(maps[role].ravel())
            img.update()
            kit._repack_png(img)
    rep_ = {"spots": int(len(np.unique(root[keep]))) if keep.any() else 0, "texels": int(target.sum()),
            "tiles_patched": done, "tiles_left": left}
    ctx.meta["yawn_clean_copper"] = rep_
    kit.log(f"yawn copper clean-up (pale specks): {rep_}")


def _circle_fit(P):
    """Least-squares circle through points P (n, 2) (Kasa's fit, refitted once without points more than
    0.4 cm off it): (centre (2,), radius)."""
    P = np.asarray(P, dtype=np.float64)

    def fit(Q):
        A = np.c_[2 * Q, np.ones(len(Q))]
        c, *_ = np.linalg.lstsq(A, (Q ** 2).sum(1), rcond=None)
        cen = c[:2]
        return cen, math.sqrt(max(float(c[2] + cen @ cen), 1e-9))
    cen, r = fit(P)
    keep = np.abs(np.hypot(*(P - cen).T) - r) < 0.4
    if 8 <= keep.sum() < len(P):
        cen, r = fit(P[keep])
    return cen, r


def _orient_out(bm, faces, inside_of):
    """Turn each of the faces whose normal points toward inside_of(centre) (a point inside the shape there).
    Returns how many were turned."""
    turn = []
    for f in faces:
        f.normal_update()
        c = f.calc_center_median()
        if f.normal.dot(c - inside_of(c)) < 0:
            turn.append(f)
    if turn:
        bmesh.ops.reverse_faces(bm, faces=turn)
    return len(turn)


def _zip_loops(bm, lo, hi, ang_lo, ang_hi):
    """Triangles between two closed loops of vertices, each listed by ascending angle round the same axis
    (ang_lo, ang_hi in radians, ascending, within [a0, a0 + 2 pi)): a zipper that steps along whichever loop's
    next corner comes first by angle. Returns the new faces (wound any way; orient them after)."""
    m, n = len(lo), len(hi)
    A = list(ang_lo) + [ang_lo[0] + 2 * math.pi]
    B = list(ang_hi) + [ang_hi[0] + 2 * math.pi]
    i = j = 0
    made = []
    while i < m or j < n:
        if j >= n or (i < m and A[i + 1] <= B[j + 1]):
            made.append(bm.faces.new((lo[i], lo[(i + 1) % m], hi[j % n])))
            i += 1
        else:
            made.append(bm.faces.new((lo[i % m], hi[(j + 1) % n], hi[j])))
            j += 1
    return made


def round_hips(kit, ctx):
    """AQ-08, MOT2-09: round hip caps centred on the pivots. Each leg's stem ran up into the kettle and
    stopped in a ragged top with a flat cap, and where the kettle's round bottom curves up on the outside the
    top showed, so as the leg swung its top's edge and cap came and went at the hip (a dark ring and a ragged
    wedge). Each leg is cut across its stem at cut_y_cm, and from the cut a clean stem rises to the hip's
    height and closes in a dome: a half sphere centred on the hinge (the leg's pivot height and depth, the
    stem's own middle across, since the leg turns about its local x), radius the stem's. The stem's shape at
    the cut eases into the dome's circle over the top of the stem (from blend_from of the way up), so its
    sides run on unchanged where they show. A sphere about the hinge looks the same at every swing, so the
    hip shows the same clean round top whatever the leg does. A notch the cut opens (leg.L's slit, where the
    segmentation gave a sliver of its stem to the body) is closed first. The new faces are painted from the
    copper swatch by box projection (one swatch a tile, as on the spout) and matched to the leg's copper after
    the rebake.

    The body: its stray faces (drop_faces: the sliver of leg.L's stem it was given, hanging below its
    underside, whose edges were the 1.5 cm slit) are dropped, and the kettle's faces round each stem (within
    ring_cm of its side, under the hips) are repainted from the copper swatch too (Tripo's dark socket paint,
    which the de-light turned into a pale halo)."""
    cfg = (ctx.spec.get("yawn") or {}).get("hips")
    if not cfg:
        return
    body = ctx.parts["body"]
    rep = {}
    stems = {}
    tile = None
    for leg, lc in cfg["legs"].items():
        o = ctx.parts[leg]
        piv = Vector(ctx.spec["parts"][leg]["pivot"])
        y_cut = float(lc["cut_y_cm"])
        ed = kit.MeshEdit(o, tags=("yawn_front",))
        bm = ed.bm
        uvl = ed.uv
        lay = bm.faces.layers.int.get("yawn_front")
        # the stem's circle where the cut crosses it (the points where its faces' edges cross the plane)
        pts = []
        for f in bm.faces:
            vv = [v.co for v in f.verts]
            for i in range(len(vv)):
                p_, q_ = vv[i], vv[(i + 1) % len(vv)]
                if (p_.y - y_cut) * (q_.y - y_cut) < 0:
                    t_ = (y_cut - p_.y) / (q_.y - p_.y)
                    pts.append((p_.x + (q_.x - p_.x) * t_, p_.z + (q_.z - p_.z) * t_))
        c0, r0 = _circle_fit(np.array(pts))
        # sheets inside the stem and fins across its skin (faces facing in toward its middle, or upright and
        # facing round it, left by the segmentation and the kit's cut) go first, so the cut meets only the
        # stem's skin; the notch a fin leaves is closed below
        inner = []
        for f in bm.faces:
            c = f.calc_center_median()
            rr = math.hypot(c.x - c0[0], c.z - c0[1])
            if c.y > y_cut - float(lc.get("inner_below_cm", 1.5)) and rr < r0 + 1.0 and rr > 1e-6:
                radial = Vector(((c.x - c0[0]) / rr, 0.0, (c.z - c0[1]) / rr))
                d_ = f.normal.dot(radial)
                if d_ < -0.2 or (abs(d_) < 0.35 and abs(f.normal.y) < 0.5):
                    inner.append(f)
        if inner:
            bmesh.ops.delete(bm, geom=inner, context="FACES_ONLY")
            ed._clean_loose()
        R = float(lc.get("radius_cm", r0))
        cc = np.array([c0[0], piv.z])                 # the dome's middle across: on the hinge's line
        yp = piv.y
        imgs = _tripo_images(o)
        W_, H_ = imgs["basecolor"].size
        _, sw = _swatch(kit, ctx, o, "copper")
        tile = sw["size_px"] / max(_atlas_px_per_cm(bm, uvl, W_, H_), 1e-6)    # the spout's: one swatch a tile
        mi, _ = _swatch(kit, ctx, o, "copper", box_cm=tile)
        # cut, keeping what lies below
        res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-4,
                                     plane_co=(0.0, y_cut, 0.0), plane_no=(0.0, 1.0, 0.0), clear_outer=True)
        ed._clean_loose()
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])     # one winding, outward (Tripo's slit had both)
        ed.split_bowties()                                        # a corner two holes share becomes two corners
        filled = ed.fill_holes(max_perimeter_cm=float(lc.get("small_hole_cm", 4.0)))
        loops = ed.boundary_loops()
        if not loops:
            odd = {}
            for e in bm.edges:
                if e.is_boundary:
                    for v in e.verts:
                        odd[v] = odd.get(v, 0) + 1
            ctx.problems.error(f"yawn hips: no cut loop on {leg} ({sum(1 for e in bm.edges if e.is_boundary)} open "
                               f"edges; corners with other than two: "
                               f"{[(tuple(round(x, 2) for x in v.co), n) for v, n in odd.items() if n != 2]})")
            ed.close()
            continue
        vs, es = max(loops, key=lambda L: sum(e.calc_length() for e in L[1]))
        # close any notch below the cut (an ear at a time, the lowest first)
        made, ears = [], 0
        vs = list(vs)
        while True:
            low = [k for k, v in enumerate(vs) if v.co.y < y_cut - 0.02]
            if not low or len(vs) < 4:
                break
            k = min(low, key=lambda q: vs[q].co.y)
            a_, b_, c_ = vs[k - 1], vs[k], vs[(k + 1) % len(vs)]
            try:
                f = bm.faces.new((a_, b_, c_))
            except ValueError:
                break
            made.append(f)
            vs.pop(k)
            ears += 1
        # the loop by angle round the stem's middle
        ang = np.array([math.atan2(v.co.z - c0[1], v.co.x - c0[0]) for v in vs])
        steps = np.angle(np.exp(1j * (np.roll(ang, -1) - ang)))
        if steps.sum() < 0:
            vs, ang = vs[::-1], ang[::-1]
            steps = np.angle(np.exp(1j * (np.roll(ang, -1) - ang)))
        if (steps <= 0).any():
            ctx.problems.error(f"yawn hips: {leg}'s cut doesn't go once round the stem ({int((steps <= 0).sum())} "
                               f"steps back)")
            for v, a_ in zip(vs, ang):
                kit.log(f"yawn hips: {leg} cut loop {tuple(round(x, 2) for x in v.co)} at {math.degrees(a_):.1f} deg, "
                        f"{math.hypot(v.co.x - c0[0], v.co.z - c0[1]):.2f} cm out")
            ed.close()
            continue
        k0 = int(np.argmin(np.mod(ang, 2 * math.pi)))
        vs = vs[k0:] + vs[:k0]
        ang = np.mod(np.concatenate([ang[k0:], ang[:k0]]), 2 * math.pi)
        ang = np.concatenate([[ang[0]], ang[0] + np.cumsum(np.mod(np.diff(ang), 2 * math.pi))])
        rad = np.array([math.hypot(v.co.x - c0[0], v.co.z - c0[1]) for v in vs])

        def r_lo(th):
            return float(np.interp(th, np.concatenate([ang - 2 * math.pi, ang, ang + 2 * math.pi]),
                                   np.concatenate([rad, rad, rad])))
        N = int(lc.get("sides", 32))
        th = ang[0] + np.arange(N) * 2 * math.pi / N
        y0 = y_cut + float(lc.get("first_ring_cm", 0.25))
        K = max(2, int(math.ceil((yp - y0) / float(lc.get("ring_cm", 0.35)))))
        bf = float(lc.get("blend_from", 0.35))
        rings = []
        for k in range(K + 1):
            t = k / K
            sm = float(_smoothstep(bf, 1.0, t))
            y = y0 + (yp - y0) * t
            cx = c0[0] + (cc[0] - c0[0]) * sm
            cz = c0[1] + (cc[1] - c0[1]) * sm
            rings.append([bm.verts.new((cx + (r_lo(a) * (1 - sm) + R * sm) * math.cos(a), y,
                                        cz + (r_lo(a) * (1 - sm) + R * sm) * math.sin(a))) for a in th])
        M_ = int(lc.get("dome_rings", 6))
        for m_ in range(1, M_):
            ph = m_ * (math.pi / 2) / M_
            rings.append([bm.verts.new((cc[0] + R * math.cos(ph) * math.cos(a), yp + R * math.sin(ph),
                                        cc[1] + R * math.cos(ph) * math.sin(a))) for a in th])
        top = bm.verts.new((cc[0], yp + R, cc[1]))
        made += _zip_loops(bm, vs, rings[0], ang, th)
        for k in range(len(rings) - 1):
            for j in range(N):
                j2 = (j + 1) % N
                made.append(bm.faces.new((rings[k][j], rings[k][j2], rings[k + 1][j2], rings[k + 1][j])))
        for j in range(N):
            made.append(bm.faces.new((rings[-1][j], rings[-1][(j + 1) % N], top)))

        def inside(c, c0=c0, cc=cc, yp=yp):
            if c.y >= yp:
                return Vector((cc[0], yp, cc[1]))
            return Vector((c0[0], c.y, c0[1]))
        turned = _orient_out(bm, made, inside)
        # the stem's own skin below the cut down to the boot (its Tripo paint and baked relief ended in a dark
        # ankle groove just under the cut) is repainted with the new copper too, so the join is the boot's top
        band = float(lc.get("repaint_below_cm", 1.2))
        below = []
        for f in bm.faces:
            if f in made:
                continue
            c = f.calc_center_median()
            if y_cut - band < c.y < y_cut and abs(f.normal.y) < 0.6 and \
                    abs(math.hypot(c.x - c0[0], c.z - c0[1]) - r0) < 0.5:
                below.append(f)
        for f in below:
            f.material_index = mi
            f[lay] = 1
        for f in made:
            f.material_index = mi
            f.smooth = True
            f[lay] = 1
            for lp in f.loops:
                lp[uvl].uv = (math.atan2(lp.vert.co.z - cc[1], lp.vert.co.x - cc[0]) * 0.05, lp.vert.co.y * 0.05)
        # the shape's own normals on the new stem and dome and on the old skin below the cut: out from the
        # stem's axis below the hinge, out from the dome's middle above it (the boot keeps its own, so its top
        # stays a crisp edge)
        for f in made + below:
            f.smooth = True
            for lp in f.loops:
                q = lp.vert.co
                if q.y >= yp:
                    n_ = Vector((q.x - cc[0], q.y - yp, q.z - cc[1]))
                else:
                    t = min(max((q.y - y0) / max(yp - y0, 1e-6), 0.0), 1.0)
                    sm = float(_smoothstep(bf, 1.0, t))
                    n_ = Vector((q.x - (c0[0] + (cc[0] - c0[0]) * sm), 0.0, q.z - (c0[1] + (cc[1] - c0[1]) * sm)))
                if n_.length > 1e-9:
                    lp[ed.cn] = n_.normalized()
        ed.own_normals.update(made + below)
        log = ed.close()
        stems[leg] = (c0, r0)
        rep[leg] = {"stem_centre_cm": [round(float(c0[0]), 2), round(float(c0[1]), 2)], "stem_radius_cm": round(r0, 2),
                    "dome_centre_cm": [round(float(cc[0]), 2), round(yp, 2), round(float(cc[1]), 2)],
                    "dome_radius_cm": round(R, 2), "small_holes_filled": filled, "notch_ears": ears,
                    "faces": len(made), "turned": turned, "inner_faces_dropped": len(inner),
                    "stem_faces_repainted_below": len(below)}
        kit.log(f"yawn hip {leg}: {rep[leg]}; {log}")
    # the body: stray faces dropped, the ring round each stem repainted
    ed = kit.MeshEdit(body)
    bm = ed.bm
    lay = bm.faces.layers.int.get("yawn_front")
    gone = []
    for d in cfg.get("drop_faces", []):
        c = Vector(d["centre"])
        gone += [f for f in bm.faces if (f.calc_center_median() - c).length < float(d.get("radius_cm", 0.3))]
    if gone:
        bmesh.ops.delete(bm, geom=gone, context="FACES_ONLY")
        ed._clean_loose()
    mi, _ = _swatch(kit, ctx, body, "copper", box_cm=tile)
    ring = float(cfg.get("ring_cm", 1.2))
    painted = 0
    for leg, (c0, r0) in stems.items():
        yp = float(ctx.spec["parts"][leg]["pivot"][1])
        for f in bm.faces:
            c = f.calc_center_median()
            if (c.y < yp + float(cfg.get("above_hip_cm", 2.5)) and f.normal.y < 0.3
                    and math.hypot(c.x - c0[0], c.z - c0[1]) < r0 + ring):
                if lay is not None and f[lay] == 0:
                    f[lay] = 1
                f.material_index = mi
                painted += 1
    open_after = sum(1 for e in bm.edges if len(e.link_faces) != 2)
    log = ed.close()
    rep["body"] = {"stray_faces_dropped": len(gone), "faces_repainted": painted, "open_or_odd_edges": open_after}
    ctx.meta["yawn_hips"] = rep
    kit.log(f"yawn hips, body: {rep['body']}; {log}")


def sleeve_tip(kit, ctx):
    """MOT2-10, Y-4: a knit sleeve under the seam where the nightcap's floppy tip meets the cap. The tip is a
    rigid part on a hinge: when it flips up (wake, 25 degrees) the seam ring tilts, one side into the cap and
    the other opening up to 0.7 cm. The kit's flat cap on the tip's root is taken off and the tip's rim runs
    on as a sleeve (kit MeshEdit.sleeve): stepping in shrink_cm and running length_cm into the cap along the
    tip's axis, closed by a dome, so where the seam opens it shows knit, never a gap or a flat facet. The
    sleeve is painted from the knit swatch by box projection, one swatch a tile at the tip's own density."""
    cfg = (ctx.spec.get("yawn") or {}).get("tip_sleeve")
    if not cfg:
        return
    o = ctx.parts["cap-tip"]
    pc = ctx.spec["parts"]["cap-tip"]
    piv = Vector(pc["pivot"])
    down = Vector(pc["axes"]["y"]).normalized()          # down the tip, away from the cap
    ed = kit.MeshEdit(o)
    bm = ed.bm
    uvl = ed.uv
    caps = []
    for f in bm.faces:
        if f.smooth or (f.calc_center_median() - piv).length > float(cfg.get("radius_cm", 4.0)):
            continue
        uvs = [lp[uvl].uv for lp in f.loops]
        if max((u - uvs[0]).length for u in uvs) < 1e-7:
            caps.append(f)
    bmesh.ops.delete(bm, geom=caps, context="FACES_ONLY")
    ed._clean_loose()
    before = set(bm.faces)
    out = ed.sleeve(piv, -down, float(cfg.get("length_cm", 1.2)), float(cfg.get("shrink_cm", 0.15)),
                    dome_cm=cfg.get("dome_cm"), segments=int(cfg.get("segments", 32)),
                    max_dist_cm=float(cfg.get("max_dist_cm", 4.0)))
    new = [f for f in bm.faces if f not in before]
    imgs = _tripo_images(o)
    W_, H_ = imgs["basecolor"].size
    _, sw = _swatch(kit, ctx, o, "knit")
    tile = sw["size_px"] / max(_atlas_px_per_cm(bm, ed.uv, W_, H_, [f for f in bm.faces if f not in new]), 1e-6)
    mi, _ = _swatch(kit, ctx, o, "knit", box_cm=tile)
    for f in new:
        f.material_index = mi
    log = ed.close()
    rep = {"cap_faces_taken_off": len(caps), "sleeve_faces": len(new), "made": out is not None}
    ctx.meta["yawn_tip_sleeve"] = rep
    kit.log(f"yawn tip sleeve: {rep}; {log}")
    if out is None:
        ctx.problems.error("yawn tip sleeve: no open rim at the tip's root after taking its cap off")


def unfold(kit, ctx):
    """AQ-08: faces whose winding disagrees with their own normals (the critic's 'flipped' faces: a culled
    face where the skin should show, or a facet folded against the smooth skin round it). On each part listed
    (yawn.unfold.parts), a face turned right round (its winding against its normals by more than turn_below)
    is re-wound, keeping its normals; then the corners of the faces still folded over are eased toward their
    neighbours (half way, up to rounds times) until the facets lie with the skin. Tripo's knit has a few such
    wrinkles a fraction of a square centimetre each; the moves are well under a millimetre. Last, a lone corner
    whose normal points against its own face (corner_below) takes the normals of the corners round it that
    agree with the face."""
    cfg = (ctx.spec.get("yawn") or {}).get("unfold")
    if not cfg:
        return
    rep = {}
    for name in cfg.get("parts", ["body"]):
        o = ctx.parts.get(name)
        if o is None:
            continue
        ed = kit.MeshEdit(o)
        bm = ed.bm
        cnl = ed.cn

        def agree(f):
            m = sum((lp[cnl] for lp in f.loops), Vector())
            return f.normal.dot(m.normalized()) if m.length > 1e-9 else 1.0
        def wound_with(f):
            """How many of f's edges its neighbours run the other way (wound the same way as f)."""
            n = 0
            for lp in f.loops:
                for l2 in lp.edge.link_loops:
                    if l2.face is not f:
                        n += 1 if l2.vert is not lp.vert else -1
            return n
        bm.normal_update()
        before = sum(1 for f in bm.faces if agree(f) < 0)
        turned, renormed = [], []
        for f in [f for f in bm.faces if agree(f) < float(cfg.get("turn_below", -0.7))]:
            if wound_with(f) < 0:
                turned.append(f)            # wound against its neighbours: turn it
            else:                           # wound with them, its normals wrong: take its neighbours' at each corner
                for lp in f.loops:
                    keep = [l2[cnl] for g in lp.vert.link_faces if g is not f for l2 in g.loops if l2.vert is lp.vert]
                    lp[cnl] = sum(keep, Vector()).normalized() if keep else f.normal.copy()
                renormed.append(f)
        if turned:
            bmesh.ops.reverse_faces(bm, faces=turned)
        bm.normal_update()
        start = {}
        for _ in range(int(cfg.get("rounds", 8))):
            bad = [f for f in bm.faces if agree(f) < 0]
            if not bad:
                break
            new = {}
            for v in {v for f in bad for v in f.verts}:
                nb = [e.other_vert(v) for e in v.link_edges]
                if nb:
                    start.setdefault(v, v.co.copy())
                    new[v] = v.co + (sum((x.co for x in nb), Vector()) / len(nb) - v.co) * 0.5
            for v, q in new.items():
                v.co = q
            bm.normal_update()
        # a lone corner whose normal points against its own face (dot under corner_below: a normal made for a
        # face folded the other way) shades the facet dark however the face lies; it takes the mean of the
        # normals at its vertex's corners that agree with the face, or the face's own
        lone = []
        if cfg.get("corner_below") is not None:
            for f in bm.faces:
                for lp in f.loops:
                    if lp[cnl].dot(f.normal) < float(cfg["corner_below"]):
                        m = sum((l2[cnl] for l2 in lp.vert.link_loops if l2[cnl].dot(f.normal) > 0.0), Vector())
                        lp[cnl] = m.normalized() if m.length > 1e-6 else f.normal.copy()
                        lone.append([round(x, 2) for x in lp.vert.co])
        left = sum(1 for f in bm.faces if agree(f) < 0)
        moved = max(((v.co - c).length for v, c in start.items()), default=0.0)
        big = [[round(x, 2) for x in v.co] for v, c in start.items() if (v.co - c).length > 0.1]
        log = ed.close()
        rep[name] = {"folded_before": before, "turned": len(turned), "normals_mended": len(renormed),
                     "eased_corners": len(start), "most_moved_cm": round(moved, 3), "moved_over_1mm_at": big,
                     "lone_corners_mended_at": lone, "left": left}
    ctx.meta["yawn_unfold"] = rep
    kit.log(f"yawn unfold: {rep}")


def after_tripo(kit, ctx):
    material_pass(kit, ctx)
    repair_holes(kit, ctx)
    patch_mount_holes(kit, ctx)
    drop_fins(kit, ctx)
    sleeve_tip(kit, ctx)
    shade_seam_caps(kit, ctx)
    rebuild_front(kit, ctx)
    smooth_spots(kit, ctx)
    build_brim_roll(kit, ctx)
    round_hips(kit, ctx)
    unfold(kit, ctx)
    rebake_all(kit, ctx)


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

def _signed_gap(kit, ctx, X, part="body"):
    """Distance from a kit point to a part's surface, negative inside it."""
    hit = ctx.bvh(part).find_nearest(kit.B(list(X)))
    if hit[0] is None:
        return 99.0
    qs = _v(kit.K(hit[0]))
    d = float(np.linalg.norm(_v(X) - qs))
    return -d if float((_v(X) - qs).dot(_v(kit.Kd(hit[1])))) < 0.0 else d


# ------------------------------------------------------------------------------------------------- handle
def _kettle_spot(kit, ctx, az_deg, y_cm, axis_xz, part="body"):
    """The body's outer surface at height y_cm, seen from azimuth az_deg round the kettle's upright axis (0 = the
    front, +z; 90 = Yawn's left, +x): a ray in toward the axis. Returns (point, U, V, N), N the surface's
    normal averaged over rays 0.6 cm round the point, V up along the surface, U = V x N; or None."""
    ax, az_ = (float(x) for x in axis_xz)

    def ray(a_deg, y):
        d = _v([math.sin(math.radians(a_deg)), 0.0, math.cos(math.radians(a_deg))])
        return ctx.snap(list(_v([ax, y, az_]) + d * 30.0), list(-d), part, max_cm=40.0)
    hit = ray(az_deg, y_cm)
    if hit is None:
        return None
    P = _v(hit[0])
    ns = [_v(hit[1])]
    r = math.hypot(P[0] - ax, P[2] - az_)
    for da, dy in ((0.6 / max(r, 1e-6), 0.0), (-0.6 / max(r, 1e-6), 0.0), (0.0, 0.6), (0.0, -0.6)):
        h2 = ray(az_deg + math.degrees(da), y_cm + dy)
        if h2 is not None:
            ns.append(_v(h2[1]))
    N = _unit(np.mean(ns, 0))
    up = _v([0.0, 1.0, 0.0])
    V = _unit(up - N * up.dot(N))
    U = _unit(np.cross(V, N))
    return P, U, V, N


def _handle_plane(p):
    """The handle's plane holds kit x and leans back by lean_deg from upright (its top toward -z), through
    (0, base_y, base_z). Returns (W, at): W is the plane's normal (forward and a little up), at(x, y) the point of
    the plane at kit x and height y."""
    lean = math.radians(float(p.get("lean_deg", 0.0)))
    by, bz = float(p["base_y"]), float(p["base_z"])
    W = _v([0.0, math.sin(lean), math.cos(lean)])

    def at(x, y):
        return _v([x, y, bz - (y - by) * math.tan(lean)])
    return W, at


def _strap_frames(path, wdirs):
    """(width, thickness) unit vectors at each path point, square to the path, as strap_sweep makes them."""
    P = [_v(q) for q in path]
    n = len(P)
    out = []
    for i in range(n):
        t = _unit(P[min(i + 1, n - 1)] - P[max(i - 1, 0)])
        wv = _v(wdirs[i])
        wv = _unit(wv - t * wv.dot(t))
        out.append((wv, _unit(np.cross(t, wv))))
    return out


def _strap_gap(kit, ctx, path, frames, half_w, half_t, idx):
    """The least distance from the body to the strap: six points round its section (corners and edge middles) at
    the path points idx, negative inside the body (kit cm). Returns (gap, path index, point)."""
    worst = (99.0, None, None)
    for i in idx:
        w, h = frames[i]
        for su in (-1.0, 0.0, 1.0):
            for sv in (-1.0, 1.0):
                X = _v(path[i]) + w * (su * half_w) + h * (sv * half_t)
                d = _signed_gap(kit, ctx, X)
                if d < worst[0]:
                    worst = (d, i, X)
    return worst


def _value_noise(rng, u, v, cu, cv):
    """Smooth value noise in [0, 1] on a grid of cu x cv cells over u, v in [0, 1), wrapping round in v (the bar's
    girth) and in u. u, v: arrays of the same shape."""
    g = rng.random((cu + 1, cv + 1))
    g[cu, :] = g[0, :]
    g[:, cv] = g[:, 0]
    x, y = u * cu, v * cv
    i, j = np.floor(x).astype(np.int64) % cu, np.floor(y).astype(np.int64) % cv
    fx, fy = x - np.floor(x), y - np.floor(y)
    sx, sy_ = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b = g[i, j], g[i + 1, j]
    c, d = g[i, j + 1], g[i + 1, j + 1]
    return (a * (1 - sx) + b * sx) * (1 - sy_) + (c * (1 - sx) + d * sx) * sy_


def _grain_grip(kit, o, rings, sides, mat_name, cfg):
    """Y-5: the walnut grip's grain. The bar's corners get texture coordinates along it (u, ring by ring) and
    round it (v, side by side; the end caps take their ring's), and its material a walnut texture made here
    (size_px square): long grain lines running along the bar (lines_round of them round its girth), wandering
    a little with smooth noise, darker by line_dark at their middles, over a slow lighter and darker drift
    (drift); seeded, so every build makes the same pixels. The colour is the material's own walnut."""
    me = o.data
    if len(me.vertices) != rings * sides + 2:
        kit.log(f"yawn grip grain: {len(me.vertices)} corners, not the bar's {rings * sides + 2}; left plain")
        return
    uvl = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        vids = [me.loops[li].vertex_index for li in poly.loop_indices]
        ss = [vid % sides if vid < rings * sides else None for vid in vids]
        known = [q for q in ss if q is not None]
        wrap = bool(known) and max(known) == sides - 1 and min(known) == 0
        for li, vid in zip(poly.loop_indices, vids):
            if vid < rings * sides:
                r_, s_ = divmod(vid, sides)
                v_ = s_ / sides
                if wrap and s_ == 0:
                    v_ = 1.0
            else:
                r_ = 0 if vid == rings * sides else rings - 1
                v_ = 0.5
            uvl.data[li].uv = (r_ / max(rings - 1, 1), v_)
    n = int(cfg.get("size_px", 256))
    rng = np.random.default_rng(int(cfg.get("seed", 7)))
    v, u = np.meshgrid((np.arange(n) + 0.5) / n, (np.arange(n) + 0.5) / n, indexing="ij")   # rows: v, cols: u
    wander = (0.55 * _value_noise(rng, u, v, 3, 6) + 0.25 * _value_noise(rng, u, v, 7, 12)
              + 0.08 * _value_noise(rng, u, v, 16, 24))
    f = v * float(cfg.get("lines_round", 14)) + float(cfg.get("wander", 1.6)) * wander
    line = np.abs(np.sin(math.pi * f)) ** float(cfg.get("line_sharp", 6.0))
    drift = 1.0 + float(cfg.get("drift", 0.08)) * (2.0 * _value_noise(rng, u, v, 2, 3) - 1.0)
    shade = drift * (1.0 - float(cfg.get("line_dark", 0.3)) * line)
    m = kit.material(mat_name)
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    base = np.array(bsdf.inputs["Base Color"].default_value[:3])          # linear
    lin = np.clip(base[None, None, :] * shade[..., None], 0.0, 1.0)
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
    img = bpy.data.images.new(f"{mat_name}-grain-basecolor", n, n, alpha=False)
    px = np.ones((n, n, 4), dtype=np.float32)
    px[..., :3] = srgb
    img.pixels.foreach_set(px.ravel())
    img.update()
    kit._repack_png(img)
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Linear"
    m.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    kit.log(f"yawn grip grain: {n} px walnut texture, {cfg.get('lines_round', 14)} grain lines round the bar")


def build_handle(kit, ctx, name, part):
    """The remade handle, one node fixed to the body: a bowed walnut grip in two brass ferrules, and from each
    ferrule a flat brass strap that curves out and down in one smooth arc to a small round brass pivot boss on
    the kettle's copper just under the nightcap's brim, where a domed rivet holds its end, as in the reference
    image (DC-06: the old rectangular plates on the cap read as headphones). The arch leans back a little, like
    Tripo's, and stands tall enough for Plum's bun on the nightcap under the grip (the lead's ruling, in the
    spec's notes).

    Each boss sits where the copper shows below the brim on its side (boss_L / boss_R: az_deg round the kettle's
    axis and y_cm; the nightcap hangs lower on the right, so the right boss is lower), square to the copper. Each
    strap is one cubic arc from its ferrule's end to a bend at the top of its boss; the arc leaves the bend going
    up and out at strap_out_deg, raised in steps of strap_out_step_deg (up to strap_out_max_deg) until the whole
    strap stands clearance_cm off the nightcap, so it stays one clean curve with no pushed kinks."""
    p = part.get("params") or {}
    W, at = _handle_plane(p)
    top = float(p["top_cm"])
    g_half = float(p["grip_half_cm"])
    bow = float(p["grip_bow_cm"])
    r_mid = float(p["grip_radius_mid_cm"])
    r_end = float(p["grip_radius_end_cm"])
    f_len = float(p["ferrule_cm"])
    f_rad = r_end + float(p["ferrule_wall_cm"])
    s_w = float(p["strap_width_cm"])
    s_t = float(p["strap_thick_cm"])
    clear = float(p.get("clearance_cm", 0.4))
    pin_r = float(p.get("rivet_radius_cm", 0.7))
    grip_mat = p.get("grip_material", "walnut")
    metal = p.get("metal_material", "brass")
    reach = float(p["strap_reach_cm"])
    rise = float(p["strap_rise_cm"])
    land = float(p.get("strap_land", 0.5))
    nb = int(p.get("strap_points", 14))
    clear_land = float(p.get("clearance_landing_cm", 0.1))
    land_zone = float(p.get("strap_landing_cm", 1.2))
    a0 = float(p.get("strap_out_deg", 8.0))
    a_step = float(p.get("strap_out_step_deg", 4.0))
    a_max = float(p.get("strap_out_max_deg", 48.0))
    y_mid = top - r_mid
    pieces = []

    def grip_y(x):
        return y_mid - bow * (x / g_half) ** 2

    def grip_r(x):
        f = max(0.0, 1.0 - (x / g_half) ** 2)
        return r_end + (r_mid - r_end) * f ** 0.7

    def gpt(x):
        return at(x, grip_y(x))

    # the grip: a bowed walnut bar, fullest in the middle; each end runs 0.4 cm into its ferrule
    xs = np.linspace(-(g_half + 0.4), g_half + 0.4, int(p.get("grip_points", 13)))
    gv, gf = ring_sweep([gpt(float(x)) for x in xs], [grip_r(min(abs(float(x)), g_half)) for x in xs],
                        int(p.get("grip_sides", 16)))
    pieces.append(("grip", (gv, gf, grip_mat), 45))
    meta, sides = {}, {}
    for side, key in ((1.0, "mount_L"), (-1.0, "mount_R")):
        tag = key[-1]
        E = gpt(side * g_half)                                    # where the walnut meets the ferrule
        t = _unit(gpt(side * (g_half + 0.05)) - gpt(side * (g_half - 0.05)))   # out along the grip's end
        prof = [(0.0, -0.1), (f_rad - 0.08, -0.1), (f_rad + 0.1, 0.12), (f_rad + 0.1, f_len - 0.4),
                (f_rad - 0.15, f_len), (0.0, f_len)]
        pieces.append((f"ferrule.{tag}", lathe(kit, E, t, prof, int(p.get("ferrule_segments", 16)), metal), 35))
        F = E + t * f_len                                         # the ferrule's outer end
        # the round pivot boss on the kettle's copper, just under the nightcap's brim (boss_L / boss_R: az_deg and
        # y_cm, where the copper shows below the brim on that side)
        bc = dict(p.get(f"boss_{tag}") or {})
        spot = _kettle_spot(kit, ctx, float(bc["az_deg"]), float(bc["y_cm"]), p["kettle_axis_xz"])
        if spot is None:
            ctx.problems.error(f"yawn handle: no kettle surface for the {key} boss")
            continue
        Pb, U, V, Nn = spot
        b_r = float(bc.get("radius_cm", p["boss_radius_cm"]))
        b_h = float(p["boss_height_cm"])
        b_sink = float(p.get("boss_sink_cm", 0.2))
        bev = float(p.get("boss_bevel_cm", 0.18))
        prof = [(0.0, 0.0), (b_r, 0.0), (b_r, b_sink + b_h - bev), (b_r - bev, b_sink + b_h), (0.0, b_sink + b_h)]
        # Y-5: a bracket, not a button: the round boss stretched up the kettle (bracket_stretch) round a middle
        # bracket_drop_cm below the rivet, so the strap's end and its rivet sit in its upper half
        sy = float(p.get("bracket_stretch", 1.0))
        drop = float(p.get("bracket_drop_cm", 0.0))
        Pc = Pb - V * drop
        bv, bf, bm_ = lathe(kit, Pc - Nn * b_sink, Nn, prof, int(p.get("boss_segments", 20)), metal)
        bv = [tuple(Pc + U * float(np.dot(_v(q) - Pc, U)) + V * (float(np.dot(_v(q) - Pc, V)) * sy)
                    + Nn * float(np.dot(_v(q) - Pc, Nn))) for q in bv]
        pieces.append((f"boss.{tag}", (bv, bf, bm_), 40))

        def ptop(u, w, Pb=Pb, U=U, V=V, Nn=Nn):
            return Pb + U * u + V * w + Nn * b_h
        rim = [Pb + (U * math.cos(t_) + V * math.sin(t_)) * b_r + Nn * (b_h * 0.5)
               for t_ in np.linspace(0.0, 2.0 * math.pi, 24, endpoint=False)]
        b_gap = min(_signed_gap(kit, ctx, X) for X in rim)          # how far the boss's side stands off the body
        # the strap: from inside the ferrule out through its end, one convex arc down to the boss, where its end
        # is bent to lie flat on the boss from the bend (Pa) to the rivet in the boss's middle (Pp)
        lift = s_t / 2.0 - 0.04
        Pa = ptop(0.0, b_r * land) + Nn * lift
        Pp = ptop(0.0, 0.0) + Nn * lift
        out_h = _unit(_v([Nn[0], 0.0, Nn[2]]))
        S0 = E + t * (f_len * 0.35)
        w_boss = _unit(W - Nn * Nn.dot(W))

        def make_path(a_out, n_arc, F=F, t=t, Pa=Pa, Pp=Pp, out_h=out_h, S0=S0, w_boss=w_boss):
            T0 = _unit(_v([0.0, 1.0, 0.0]) * math.cos(a_out) + out_h * math.sin(a_out))
            arc = bezier(F, F + t * reach, Pa + T0 * rise, Pa, n_arc)
            path = [S0] + arc + [Pa + (Pp - Pa) * 0.5, Pp]
            wd = []
            for i in range(len(path)):
                f = 0.0 if i <= 1 else (_smoothstep(0.55, 1.0, (i - 1) / n_arc) if i <= n_arc + 1 else 1.0)
                wd.append(_unit(W * (1.0 - f) + w_boss * f))
            return path, wd

        def gaps(a_deg, make_path=make_path):
            """(least gap along the arc, least gap where it lands on the boss, worst point) at an angle out."""
            n_arc = 48
            dpath, dwd = make_path(math.radians(a_deg), n_arc)  # a fine copy of the path for the check
            fr = _strap_frames(dpath, dwd)
            back = [0.0] * len(dpath)                              # arc length back from the bend on the boss
            for i in range(n_arc, 0, -1):
                back[i] = back[i + 1] + float(np.linalg.norm(_v(dpath[i + 1]) - _v(dpath[i])))
            arc_i = [i for i in range(2, n_arc + 1) if back[i] >= land_zone]
            land_i = [i for i in range(2, n_arc + 1) if back[i] < land_zone]
            g_arc = _strap_gap(kit, ctx, dpath, fr, s_w / 2.0, s_t / 2.0, arc_i)
            g_land = _strap_gap(kit, ctx, dpath, fr, s_w / 2.0, s_t / 2.0, land_i)
            return g_arc, g_land

        def ok(g):
            return g[0][0] >= clear and g[1][0] >= clear_land

        a_deg, tries, need = a0, [], None
        while a_deg <= a_max + 1e-6:
            g = gaps(a_deg)
            tries.append([round(a_deg, 1), round(g[0][0], 2), round(g[1][0], 2)])
            if ok(g):
                need = a_deg
                break
            a_deg += a_step
        sides[key] = {"tag": tag, "make_path": make_path, "gaps": gaps, "need": need, "tries": tries, "Pp": Pp,
                      "Nn": Nn, "lift": lift}
        meta[key] = {"boss_centre_cm": [round(float(x), 2) for x in Pb], "boss_normal": [round(float(x), 3) for x in Nn],
                     "boss_radius_cm": b_r, "boss_height_cm": b_h, "boss_side_off_body_cm": round(b_gap, 2)}
    # one angle for both straps when strap_out_same, so the arch stays even: the larger that either side needs
    needs = [s["need"] if s["need"] is not None else a_max for s in sides.values()]
    same = bool(p.get("strap_out_same", True))
    for key, s in sides.items():
        a_use = max(needs) if same else (s["need"] if s["need"] is not None else a_max)
        g = s["gaps"](a_use)
        path, wdirs = s["make_path"](math.radians(a_use), nb)
        tag, Pp, Nn, lift = s["tag"], s["Pp"], s["Nn"], s["lift"]
        sv, sf = strap_sweep(path, wdirs, s_w, s_t, float(p.get("strap_corner_cm", 0.25)),
                             int(p.get("strap_corner_steps", 1)))
        pieces.append((f"strap.{tag}", (sv, sf, metal), 40))
        # the strap's round end on the boss, and the domed rivet through it
        lb = Pp - Nn * (lift + 0.05)
        R = s_w / 2.0
        lug = [(0.0, 0.0), (R, 0.0), (R, s_t - 0.12), (R - 0.12, s_t), (0.0, s_t)]
        pieces.append((f"lug.{tag}", lathe(kit, lb, Nn, lug, int(p.get("lug_segments", 12)), metal), 50))
        rb = lb + Nn * (s_t - 0.05)
        rivet = [(0.0, 0.0), (pin_r, 0.0), (pin_r, 0.15), (pin_r * 0.7, 0.4), (0.0, 0.5)]
        pieces.append((f"rivet.{tag}", lathe(kit, rb, Nn, rivet, int(p.get("rivet_segments", 10)), metal), 50))
        meta[key].update({"strap_out_deg": a_use, "strap_out_needed_deg": s["need"],
                          "strap_gap_cm": round(g[0][0], 2), "strap_landing_gap_cm": round(g[1][0], 2),
                          "strap_tries_deg_gap_landing": s["tries"],
                          "widest_x_cm": round(float(max(abs(q[0]) for q in path)), 2)})
        if g[0][0] < clear - 0.05 or g[1][0] < clear_land - 0.02:
            ctx.problems.warn(f"yawn handle: the {key} strap comes within {g[0][0]:.2f} cm of the cap (aim {clear} cm),"
                              f" {g[1][0]:.2f} cm where it lands (aim {clear_land} cm), at {a_use} degrees out")
        ctx.meta.setdefault("yawn_strap_paths", {})[key] = [list(map(float, q)) for q in path]
    objs = [kit.mesh_object(f"{name}-{nm}", [pc], smooth_deg=ang) for nm, pc, ang in pieces]
    grain = p.get("grain")
    if grain:
        _grain_grip(kit, objs[0], len(xs), int(p.get("grip_sides", 16)), grip_mat, grain)
    under = grip_y(0.0) - r_mid
    meta.update({"top_cm": round(top, 2), "grip_underside_middle_cm": round(under, 2),
                 "grip_length_cm": round(2 * g_half, 2), "lean_deg": float(p.get("lean_deg", 0.0)),
                 "grip_centre_z_cm": round(float(gpt(0.0)[2]), 2)})
    ctx.meta["yawn_handle"] = meta
    parts_log = []
    for key in ("mount_L", "mount_R"):
        mk = meta.get(key) or {}
        parts_log.append(f"{key}: boss at {mk.get('boss_centre_cm')} ({2 * mk.get('boss_radius_cm', 0):.1f} cm across, "
                         f"its side {mk.get('boss_side_off_body_cm')} cm off the body); strap {mk.get('strap_out_deg')} deg out "
                         f"(needs {mk.get('strap_out_needed_deg')}), {mk.get('strap_gap_cm')} cm off the cap, "
                         f"{mk.get('strap_landing_gap_cm')} cm where it lands (tries deg/gap/landing "
                         f"{mk.get('strap_tries_deg_gap_landing')})")
    kit.log(f"yawn handle: top {top:.2f} cm, grip underside at its middle {under:.2f} cm (z {gpt(0.0)[2]:.2f}); "
            + "; ".join(parts_log))
    return objs


# ------------------------------------------------------------------------------- the face over the legs (L7)
def centre_face(kit, ctx):
    """L7 (AQ-24): the face kit lays the eyes out about x = 0, but Tripo's legs are centred at x = -1.035 (their
    hinges at 5.63 and -7.70). Each eye and its lid are laid again about yawn.face_centre.x_cm exactly as the kit
    lays them (build_face): a ray straight back from in front of the body onto the copper, the eye sunk to the
    kit's proud fraction along the surface normal, facing the normal turned toward straight ahead by look, the
    lids tilted by tilt_deg (mirrored). The eye's mesh is in its own frame, so only the frame moves."""
    cfg = (ctx.spec.get("yawn") or {}).get("face_centre") or {}
    if "x_cm" not in cfg:
        return
    cx = float(cfg["x_cm"])
    f = ctx.spec["face"]
    on = f.get("on", "body")
    e = f.get("eyes", {})
    look = float(e.get("look", 0.5))
    tilt = math.radians(float(e.get("tilt_deg", 0.0)))
    lo, hi = kit.world_box([ctx.parts[on]])
    zfront = e.get("z", kit.K(Vector((0, lo[1], 0)))[2] + 10.0)
    moved = {}
    for side, s in (("L", 1.0), ("R", -1.0)):
        eye, lid = ctx.parts.get(f"eye.{side}"), ctx.parts.get(f"eyelid.{side}")
        if eye is None or lid is None:
            ctx.problems.error(f"yawn face: no eye.{side} or eyelid.{side} to centre")
            return
        start = Vector((cx + s * float(e["x"]), float(e["y"]), float(zfront)))
        hit = ctx.snap(start, Vector((0, 0, -1)), on)
        if hit is None:
            ctx.problems.error(f"yawn face: the ray for eye.{side} from {list(start)} missed '{on}'")
            return
        point, normal = Vector(hit[0]), Vector(hit[1])
        fwd = (normal * (1 - look) + Vector((0, 0, 1)) * look).normalized()
        centre = point + normal * (kit.EYE_RADIUS_CM * (2 * kit.EYE_PROUD - 1))
        X, Y, Z = kit.basis_from(fwd)
        if tilt:
            q = Quaternion(Vector(Z), -s * tilt)
            X, Y = list(q @ Vector(X)), list(q @ Vector(Y))
        M = kit.frame_matrix(list(centre), X, Y, Z)
        eye.matrix_world = M
        lid.matrix_world = M
        moved[side] = [round(float(c), 3) for c in centre]
    ctx.meta["yawn_face_centre"] = {"x_cm": cx, "eye_centres_cm": moved}
    kit.log(f"yawn face: eyes laid about x = {cx} cm (L7): centres {moved}")


def round_outlines(kit, ctx):
    """DC-21, AQ-16: the faceted outline at the cheeks and round the kettle and the boots. Tripo's kettle was cut
    to about 7,000 triangles, so its round copper shows straight runs and corners against the sky. The kit's
    refine adds triangles where the smooth surface bends more than bend_deg between faces, lifting each new
    point onto the curve its ends' normals describe, rounds times; on the kettle only its copper below the
    nightcap's brim (below_brim_cm under the brim line, not the brim's roll), on the legs all of it. After the
    rebake, so the texture coordinates follow."""
    cfg = (ctx.spec.get("yawn") or {}).get("refine")
    if not cfg:
        return
    def sole_faces(o, pc):
        # the faces whose lowest corner is at least above_sole_cm over the part's lowest point: a boot's sole
        # is shaded smooth into its sides, so a split along its rim lifts the new point onto that curve, below
        # the flat sole and through the floor (3.4 mm at rest in an earlier build); the sole and its rim stay
        # as they are
        me = o.data
        n = len(me.polygons)
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        M = np.array(o.matrix_world)
        z = (co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3])[:, 2] / kit.CM
        lv = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get("vertex_index", lv)
        ls = np.empty(n, dtype=np.int64)
        lt = np.empty(n, dtype=np.int64)
        me.polygons.foreach_get("loop_start", ls)
        me.polygons.foreach_get("loop_total", lt)
        face_of = np.repeat(np.arange(n), lt)
        loop_at = np.repeat(ls, lt) + (np.arange(int(lt.sum())) - np.repeat(np.cumsum(lt) - lt, lt))
        low = np.full(n, np.inf)
        np.minimum.at(low, face_of, z[lv[loop_at]])
        return low >= z.min() + float(pc["above_sole_cm"])

    def work_faces(o, pc):
        # the faces refine may split, picked again before every round (each round adds faces)
        me = o.data
        if pc.get("above_sole_cm") is not None:
            return sole_faces(o, pc)
        if pc.get("below_brim_cm") is None:
            return None
        cen = np.empty(len(me.polygons) * 3)
        me.polygons.foreach_get("center", cen)
        cen = cen.reshape(-1, 3)
        M = np.array(o.matrix_world)
        w = cen @ M[:3, :3].T + M[:3, 3]
        X = np.stack([w[:, 0], w[:, 2], -w[:, 1]], 1) / kit.CM
        yb = _bearing_heights(ctx, X)
        if yb is None:
            ctx.problems.error(f"yawn refine: {o.name} needs the brim line (brim) for below_brim_cm")
            return np.zeros(len(me.polygons), dtype=bool)
        faces = X[:, 1] < yb - float(pc["below_brim_cm"])
        roll = me.attributes.get("yawn_roll")
        if roll is not None:
            t = np.zeros(len(me.polygons), dtype=np.int64)
            roll.data.foreach_get("value", t)
            faces &= t == 0
        return faces

    out = {}
    for name, pc in cfg["parts"].items():
        o = ctx.parts[name]
        # one round per call: the kit sizes its face mask once, so a second round inside one call would look up
        # the faces the first one made
        tri0, split, flat, done = None, 0, 0, 0
        for _ in range(int(pc.get("rounds", 2))):
            r = kit.refine(ctx, o, bend_deg=float(pc.get("bend_deg", 12.0)), rounds=1, faces=work_faces(o, pc),
                           min_edge_cm=float(pc.get("min_edge_cm", 0.3)), shape=float(pc.get("shape", 0.75)))
            tri0 = r["triangles"][0] if tri0 is None else tri0
            split += r["split"]
            flat += r["straight"]
            done += 1
            if not r["split"]:
                break
        out[name] = {"triangles": [tri0, sum(len(q.vertices) - 2 for q in o.data.polygons)], "split": split,
                     "straight": flat, "rounds": done}
    ctx.meta["yawn_refine"] = out
    kit.log(f"yawn outlines refined: {out}")


def after_parts(kit, ctx):
    round_outlines(kit, ctx)
    centre_face(kit, ctx)
    build_smile(kit, ctx)
