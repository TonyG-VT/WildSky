"""Nugget (gearling.06), the rose-pink knitted egg: the parts of its build the kit's spec fields don't cover.

tools/art/gearling_kit.py loads this module for art/3d/gearlings/specs/nugget.json and calls its hooks. The
spec's "nugget" block holds every value below; places in it are in kit cm as the kit imports the Tripo model,
before this module moves anything (x = Nugget's left, y up, z forward, origin at the floor centre).

after_tripo(kit, ctx), on the Tripo body at the design's scale:
  1. Material pass. The low model's metal-rough bake gives the knit metal of about 0.2 and the brass band and
     face plate metal of about 0.96 with roughness 0.65, so the brass reads as matte tan. Every texel of the
     1024 px metallic-roughness map is rewritten from its base colour: brass (warm yellow, saturated) gets
     metal 1 and satin roughness about 0.38, keeping half of the bake's variation (soft polish); everything
     else (the knit, the rosy cheeks, the painted smile) gets metal 0 and keeps its baked roughness (the knit
     about 0.98, matte). Short ramps between the two keep the edges soft.
  2. The bottom is round again. Tripo cut the egg's bottom flat (a disc about 14 cm across); the design's egg
     has "a heavy rounded bottom so it always rocks back upright". A sphere is fitted to the knit just above
     the cut, the flat disc is taken out and a sphere cap is put in its place. The cap keeps the disc's own
     texture (the disc's planar UV map, extended over the cap) and its rim meets the sides exactly.
  3. A soft dip on top for Plum's bun (the design: "it carries its bun in a soft dip on top of its head").
     The top of the head is pressed down by a smooth cosine dish centred on the head's highest point; normals
     follow the new slope.
  4. Stood on its new bottom and fitted to the design's height: moved so the bottom of the fitted sphere (the
     point it rocks on) is the floor centre, then scaled about it so the head's top is height_cm again. The
     sphere's centre is the rock centre: it is registered as the anchor "rock-centre" for the spec's body
     pivot, and its radius is the roll radius (the spec's personality and move clip are checked against it).
  5. The old collar hole on its left side is knitted over. Tripo put the key on the left side; the kit capped
     the 4.5 cm hole it left with a flat single-colour disc. That cap and the knit round it (to a margin, below
     the band) are replaced by a smooth patch fitted to the surface around it, with its own small UV island in
     the texture's free space. The island is baked from the same egg's knit turned about its upright axis
     (the turn and a small height shift that best continue the stitches round the patch's edge), with base
     colour, metal-rough and normal map (normals carried from the donor's tangent frame to the patch's), and
     cross-faded into the knit that was there at the patch's edge.
  6. The old eye holes are filled. The kit capped each with a flat single-colour cap, but the hole's rim and a
     few faces of the old black eye were left round it (a dark notch showed under the left eye), and the caps'
     facets gave the face kit a crooked surface to stand the eyes on (one eye turned 30 degrees outward). Each
     cap, its rim and those dark faces (whole faces only, so Tripo's long plate triangles can't make spikes)
     are replaced by a smooth patch that continues the face plate (a quadric fitted to the plate round it),
     with its own small UV island: at its edge it takes exactly what the plate has there, fading over
     fade_cm into a fill blended from the brass plate round it (colour, metal-rough, and the plate's own
     final normals carried into the patch's tangent frame, since Tripo's plate keeps its shape in the normal
     map), so no seam shows. The face kit's eyes then stand on the plate itself.
  7. The face plate is set into the knit (set_plate_in, DC-08). Tripo's plate was a shallow dish, flatter than
     the egg, so its sides and upper rim stood up to 1 cm out of the egg's outline with a dark gap under the
     rim, like a visor or an open lid. It is bent onto the egg (fitted from the knit all round it) with its face
     just under the knit's mean surface and its lip level with it, so the knit's stitches roll over the rim and
     the side views show a plain egg; the knit that was tucked under the old overhang is pushed behind it.
  8. Texture padding. The atlas holds over two thousand islands on black; at a distance the game samples
     smaller mip levels, which would pull that black into the islands' edges (dark seams in the knit, and
     metal-rough texels of roughness 0). Every texel no face uses is filled from the nearest used texels.
  Every corner normal is carried through the edits (a corner attribute) and set again at the end, so the
  shading stays Tripo's everywhere the mesh wasn't changed and new faces meet the old ones smoothly.

after_parts(kit, ctx):
  9. The heart key: the kit's heart is a thin loop whose point barely touches the shank. It is rebuilt here
     in the kit's frame and layout (collar, shank and bow from the spec's key values), with a short neck that
     joins the heart's point to the shank, a slightly wider loop (key.params.band) and a lighter outline, so
     the key reads as one chunky brass piece, as in the reference image. The spec's nugget.heart block sets
     its outline tolerance and the shank's and the collar's segment counts (the collar is rebuilt the kit's
     way with its own count), to keep the whole model near 10k triangles.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

NORMALS = "nugget_corner_normal"   # corner attribute that carries every corner normal through the edits
KEY_EPS = 1e-6                     # metres: positions closer than this are the same place

DEFAULTS = {
    "material": {
        "brass_roughness": 0.38, "brass_roughness_range": [0.30, 0.48], "variation": 0.5,
        "bake_brass_roughness": 0.65, "hue_in": [16.0, 24.0], "hue_out": [56.0, 66.0],
        "sat_ramp": [0.24, 0.34], "value_ramp": [0.16, 0.28]},
    "bottom": {"flat_top_cm": 0.45, "fit_cm": [0.6, 6.0], "spacing_cm": 2.2, "blend_cm": 2.5},
    "bun_dip": {"depth_cm": 0.6, "radius_cm": 3.2},
    "side_patch": {"hint": [13.7, 14.39, -1.12], "margin_cm": 1.4, "band_bottom_cm": 18.0, "band_clear_cm": 0.8,
                   "band_guard_cm": 0.3,
                   "spacing_cm": 1.0, "blend_cm": 1.8, "fade_cm": 0.7, "pad_px": 4, "min_turn_deg": 40.0},
    "eye_fill": {"margin_cm": 0.25, "inside": 1.25, "grow": 2.0, "dark_reach": 2.2, "dark_value": 0.2, "ring": 2.4,
                 "spacing_cm": 1.0, "blend_cm": 1.0, "pad_px": 3, "sample_cm": [0.05, 0.6],
                 "fade_cm": 0.35},
    "plate": {"seed_cm": [0.0, 31.0, 11.0], "brass_cut": 0.5, "fit_above_cm": 22.5, "fit_clear_cm": 1.5,
              "top_clear_cm": 1.5, "knit_reach_cm": 1.5, "dish_inner_cm": 1.2, "dish_degree": 3, "set_in_cm": 0.1,
              "lip_max_cm": 0.05, "floor_cm": 0.1, "rim_zone_cm": 1.0, "edge_hi_cm": 0.05, "fill_cm": 0.8,
              "gap_cm": 0.12},
    "padding": {"grow_px": 8},
}


# ------------------------------------------------------------------------------------------------ helpers
def _config(ctx):
    user = ctx.spec.get("nugget") or {}
    out = {}
    for k, d in DEFAULTS.items():
        out[k] = dict(d)
        out[k].update(user.get(k) or {})
    return out


def _kit(co, cm):
    """(n, 3) Blender metres -> kit cm."""
    co = np.asarray(co, dtype=np.float64).reshape(-1, 3)
    return np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / cm


def _bl(kc, cm):
    kc = np.asarray(kc, dtype=np.float64).reshape(-1, 3)
    return np.stack([kc[:, 0], -kc[:, 2], kc[:, 1]], 1) * cm


def _kd(v):
    """Directions Blender -> kit."""
    v = np.asarray(v, dtype=np.float64).reshape(-1, 3)
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)


def _bd(v):
    v = np.asarray(v, dtype=np.float64).reshape(-1, 3)
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)


def _unit(v):
    v = np.asarray(v, dtype=np.float64)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(n, 1e-12)


def _ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _key(co):
    return (round(co[0] / KEY_EPS), round(co[1] / KEY_EPS), round(co[2] / KEY_EPS))


def _verts_by_key(bm):
    out = {}
    for v in bm.verts:
        out.setdefault(_key(v.co), []).append(v)
    return out


def _fit_sphere(P):
    """Least-squares sphere through points (n, 3): centre, radius, rms distance."""
    A = np.c_[2.0 * P, np.ones(len(P))]
    b = (P ** 2).sum(1)
    sol, *_ = np.linalg.lstsq(A, b, rcond=None)
    c = sol[:3]
    R = math.sqrt(max(sol[3] + c @ c, 1e-12))
    for _ in range(20):
        d = P - c
        r = np.linalg.norm(d, axis=1)
        J = np.c_[-d / r[:, None], -np.ones(len(P))]
        step, *_ = np.linalg.lstsq(J, -(r - R), rcond=None)
        c = c + step[:3]
        R = R + step[3]
        if np.abs(step).max() < 1e-9:
            break
    rms = float(np.sqrt(np.mean((np.linalg.norm(P - c, axis=1) - R) ** 2)))
    return c, float(R), rms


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
                raise kit.SpecError(f"nugget material pass: {sock} isn't fed by the map's {want} channel")


def _pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def _sample(img, uv):
    """Bilinear samples (n, c) of an (h, w, c) image at Blender UVs (n, 2) (v up, row 0 at the bottom)."""
    h, w = img.shape[:2]
    x = np.mod(uv[:, 0], 1.0) * w - 0.5
    y = np.mod(uv[:, 1], 1.0) * h - 0.5
    x0 = np.floor(x).astype(np.int64)
    y0 = np.floor(y).astype(np.int64)
    fx = (x - x0)[:, None]
    fy = (y - y0)[:, None]
    x0c, x1c = np.clip(x0, 0, w - 1), np.clip(x0 + 1, 0, w - 1)
    y0c, y1c = np.clip(y0, 0, h - 1), np.clip(y0 + 1, 0, h - 1)
    return ((img[y0c, x0c] * (1 - fx) + img[y0c, x1c] * fx) * (1 - fy)
            + (img[y1c, x0c] * (1 - fx) + img[y1c, x1c] * fx) * fy)


def _raster(tri_uv, w, h):
    """Texels (h, w) whose centre lies in any of the UV triangles (F, 3, 2), or that hold a corner."""
    mask = np.zeros((h, w), dtype=bool)
    P = tri_uv * np.array([w, h]) - 0.5
    corners = np.clip(np.rint(P.reshape(-1, 2)).astype(np.int64), 0, [w - 1, h - 1])
    mask[corners[:, 1], corners[:, 0]] = True
    lo = np.floor(P.min(1)).astype(np.int64)
    hi = np.ceil(P.max(1)).astype(np.int64)
    for t, (x0, y0), (x1, y1) in zip(P, lo, hi):
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
        if x1 < x0 or y1 < y0:
            continue
        (ax, ay), (bx, by), (cx, cy) = t
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-12:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / d
        l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / d
        e = -0.02
        mask[y0:y1 + 1, x0:x1 + 1] |= (l1 >= e) & (l2 >= e) & (1.0 - l1 - l2 >= e)
    return mask


def _shift(a, dy, dx):
    out = np.zeros_like(a)
    h, w = a.shape[:2]
    out[max(dy, 0):h + min(dy, 0), max(dx, 0):w + min(dx, 0)] = \
        a[max(-dy, 0):h + min(-dy, 0), max(-dx, 0):w + min(-dx, 0)]
    return out


def _grow(mask, px):
    m = mask.copy()
    for _ in range(px):
        g = m.copy()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            g |= _shift(m, dy, dx)
        m = g
    return m


def _hex_points(poly, spacing, avoid=None):
    """Points of a hex grid inside a 2-D polygon (m, 2), at least 0.55 x spacing from its edges (and 0.6 x
    spacing from each 'avoid' point)."""
    lo, hi = poly.min(0), poly.max(0)
    dy = spacing * math.sqrt(3) / 2
    pts = []
    for i, y in enumerate(np.arange(lo[1], hi[1] + dy, dy)):
        off = spacing / 2 if i % 2 else 0.0
        for x in np.arange(lo[0] + off, hi[0] + spacing, spacing):
            pts.append((x, y))
    P = np.array(pts)
    P = P[_inside(P, poly)]
    P = P[_edge_dist(P, poly) >= 0.55 * spacing]
    if avoid is not None and len(P):
        A = np.asarray(avoid).reshape(-1, 2)
        P = P[np.linalg.norm(P[:, None, :] - A[None], axis=2).min(1) >= 0.6 * spacing]
    return P


def _inside(P, poly):
    x, y = P[:, 0][:, None], P[:, 1][:, None]
    a = poly
    b = np.roll(poly, -1, axis=0)
    cond = ((a[:, 1] > y) != (b[:, 1] > y)) & (x < (b[:, 0] - a[:, 0]) * (y - a[:, 1]) /
                                                 (b[:, 1] - a[:, 1] + 1e-12) + a[:, 0])
    return (cond.sum(1) % 2) == 1


def _edge_dist(P, poly):
    a = poly[None]
    b = np.roll(poly, -1, axis=0)[None]
    p = P[:, None]
    ab = b - a
    t = np.clip(((p - a) * ab).sum(-1) / np.maximum((ab * ab).sum(-1), 1e-12), 0, 1)
    return np.linalg.norm(p - (a + t[..., None] * ab), axis=-1).min(1)


def _cdt(pts2, m):
    """Constrained Delaunay triangles inside the polygon made by the first m points (the rest are inside it).
    Returns (points, triangles) where new points the triangulation made are appended."""
    verts = [Vector((float(x), float(y))) for x, y in pts2]
    edges = [(i, (i + 1) % m) for i in range(m)]
    vc, _, faces, orig, _, _ = delaunay_2d_cdt(verts, edges, [list(range(m))], 1, 1e-7, True)
    pts = [tuple(p) for p in pts2]
    mp = []
    for i, o in enumerate(orig):
        if len(o):
            mp.append(int(o[0]))
        else:
            mp.append(len(pts))
            pts.append((vc[i].x, vc[i].y))
    tris = [[mp[i] for i in f] for f in faces if len(f) == 3]
    return np.array(pts, dtype=np.float64), np.array(tris, dtype=np.int64)


def _blend_residual(pts, bnd, res, L):
    """Boundary residuals spread inward (inverse-distance weights), fading to 0 at distance L."""
    if not len(pts):
        return np.zeros(0)
    d = np.linalg.norm(pts[:, None, :] - bnd[None, :, :], axis=2)
    w = 1.0 / np.maximum(d, 1e-6) ** 2
    r = (w * res[None]).sum(1) / w.sum(1)
    g = np.clip(1.0 - d.min(1) / L, 0.0, 1.0)
    return r * g * g * (3.0 - 2.0 * g)


def _boundary_loops(faces):
    """Boundary loops of a set of faces, by position (the mesh is split along UV seams, so faces that meet
    may not share vertices). Returns (loops [[key, ...]], positions {key: co}, bad keys)."""
    count = {}
    pos = {}
    for f in faces:
        for e in f.edges:
            a, b = _key(e.verts[0].co), _key(e.verts[1].co)
            if a == b:
                continue
            k = (a, b) if a < b else (b, a)
            count[k] = count.get(k, 0) + 1
            pos[a], pos[b] = e.verts[0].co.copy(), e.verts[1].co.copy()
    nb = {}
    for (a, b), c in count.items():
        if c == 1:
            nb.setdefault(a, []).append(b)
            nb.setdefault(b, []).append(a)
    bad = [k for k, v in nb.items() if len(v) != 2]
    if bad:
        return [], pos, bad
    loops = []
    seen = set()
    for start in nb:
        if start in seen:
            continue
        loop = [start]
        seen.add(start)
        prev, cur = None, start
        while True:
            a, b = nb[cur]
            nxt = a if a != prev else b
            if nxt == start:
                break
            if nxt in seen:
                return [], pos, [nxt]
            loop.append(nxt)
            seen.add(nxt)
            prev, cur = cur, nxt
        loops.append(loop)
    return loops, pos, []


def _kept_normal(by_key, k, gone, layer):
    """Mean normal (Blender) of the corners at position k that belong to faces not in 'gone'."""
    acc = Vector((0.0, 0.0, 0.0))
    for v in by_key.get(k, []):
        if not v.is_valid:
            continue
        for lp in v.link_loops:
            if lp.face not in gone:
                acc += lp[layer]
    return None if acc.length < 1e-9 else acc.normalized()


def _area_normals(P, tris):
    n = np.zeros_like(P)
    fn = np.cross(P[tris[:, 1]] - P[tris[:, 0]], P[tris[:, 2]] - P[tris[:, 0]])
    for j in range(3):
        np.add.at(n, tris[:, j], fn)
    return _unit(n)


def _orient(P, tris, outward):
    """Triangles wound so their normals point along 'outward' (n, 3) per triangle."""
    fn = np.cross(P[tris[:, 1]] - P[tris[:, 0]], P[tris[:, 2]] - P[tris[:, 0]])
    flip = (fn * outward).sum(1) < 0
    t = tris.copy()
    t[flip] = t[flip][:, ::-1]
    return t


def _add_faces(bm, P_bl, tris, uvs, normals_bl, layers, material_index):
    uv_l, n_l = layers
    vs = [bm.verts.new(tuple(p)) for p in P_bl]
    made = []
    for t in tris:
        try:
            f = bm.faces.new([vs[i] for i in t])
        except ValueError:
            continue
        f.smooth = True
        f.material_index = material_index
        for lp, i in zip(f.loops, t):
            lp[uv_l].uv = (float(uvs[i][0]), float(uvs[i][1]))
            lp[n_l] = Vector(tuple(normals_bl[i]))
        made.append(f)
    return made


def _tri_arrays(bm, cm, uv_l, n_l):
    """Per face (all triangles): kit positions (F, 3, 3), UVs (F, 3, 2), kit corner normals (F, 3, 3)."""
    bm.faces.ensure_lookup_table()
    F = len(bm.faces)
    P = np.empty((F, 3, 3))
    U = np.empty((F, 3, 2))
    N = np.empty((F, 3, 3))
    for i, f in enumerate(bm.faces):
        for j, lp in enumerate(f.loops):
            P[i, j] = lp.vert.co
            U[i, j] = lp[uv_l].uv
            N[i, j] = lp[n_l]
    P = _kit(P.reshape(-1, 3), cm).reshape(F, 3, 3)
    N = _kd(N.reshape(-1, 3)).reshape(F, 3, 3)
    return P, U, N


def _bary(P, tri):
    """Barycentric weights (n, 3) of points P (n, 3) in triangles tri (n, 3, 3)."""
    a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
    v0, v1, v2 = b - a, c - a, P - a
    d00 = (v0 * v0).sum(1)
    d01 = (v0 * v1).sum(1)
    d11 = (v1 * v1).sum(1)
    d20 = (v2 * v0).sum(1)
    d21 = (v2 * v1).sum(1)
    den = np.where(np.abs(d00 * d11 - d01 * d01) < 1e-18, 1e-18, d00 * d11 - d01 * d01)
    v = (d11 * d20 - d01 * d21) / den
    w = (d00 * d21 - d01 * d20) / den
    return np.stack([1 - v - w, v, w], 1)


def _tangent_frames(triP, triU):
    """Per triangle tangent (dP/du) and bitangent (dP/dv) directions, kit (n, 3) each."""
    e1 = triP[:, 1] - triP[:, 0]
    e2 = triP[:, 2] - triP[:, 0]
    d1 = triU[:, 1] - triU[:, 0]
    d2 = triU[:, 2] - triU[:, 0]
    r = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    r = np.where(np.abs(r) < 1e-14, 1e-14, r)[:, None]
    T = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / r
    Bt = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / r
    return T, Bt


def _to_object(nts, T, Bt, N):
    """Tangent-space normals (n, 3 in -1..1) -> object space, with frames (T, B) made square to N."""
    N = _unit(N)
    T = _unit(T - (T * N).sum(1, keepdims=True) * N)
    Bt = Bt - (Bt * N).sum(1, keepdims=True) * N - (Bt * T).sum(1, keepdims=True) * T
    Bt = _unit(Bt)
    return _unit(nts[:, 0:1] * T + nts[:, 1:2] * Bt + nts[:, 2:3] * N)


def _rot_y(P, deg, axis_xz=(0.0, 0.0)):
    """Turn kit points (n, 3) about the upright axis through (x, z) by deg (+ turns +z toward +x)."""
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    x = P[:, 0] - axis_xz[0]
    z = P[:, 2] - axis_xz[1]
    return np.stack([c * x + s * z + axis_xz[0], P[:, 1], -s * x + c * z + axis_xz[1]], 1)


# ------------------------------------------------------------------------------------------ 1. materials
def material_pass(kit, ctx, tex, cfg):
    """Brass metal 1 and satin; everything else metal 0 with its baked roughness. Returns the brass weight."""
    c = cfg["material"]
    bc = tex["basecolor"][..., :3].astype(np.float64)
    mr = tex["metallic-roughness"]
    mx = bc.max(-1)
    mn = bc.min(-1)
    d = mx - mn
    sat = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0.0)
    r, g, b = bc[..., 0], bc[..., 1], bc[..., 2]
    dd = np.maximum(d, 1e-6)
    hue = np.where(mx == r, np.mod((g - b) / dd, 6.0), np.where(mx == g, (b - r) / dd + 2.0, (r - g) / dd + 4.0))
    hue = np.where(d > 1e-6, hue * 60.0, 0.0)
    w = (_ss(c["hue_in"][0], c["hue_in"][1], hue) * (1.0 - _ss(c["hue_out"][0], c["hue_out"][1], hue))
         * _ss(c["sat_ramp"][0], c["sat_ramp"][1], sat) * _ss(c["value_ramp"][0], c["value_ramp"][1], mx))
    rough0 = mr[..., 1].astype(np.float64)
    metal0 = mr[..., 2].astype(np.float64)
    lo, hi = c["brass_roughness_range"]
    rough_b = np.clip(c["brass_roughness"] + c["variation"] * (rough0 - c["bake_brass_roughness"]), lo, hi)
    mr[..., 1] = (w * rough_b + (1.0 - w) * rough0).astype(np.float32)
    mr[..., 2] = w.astype(np.float32)
    used = mx > 0.04
    br = used & (w > 0.5)
    rest = used & (w <= 0.5)
    kit.log(f"nugget material pass: brass texels {br.sum() / max(used.sum(), 1):.0%} (metal "
            f"{metal0[br].mean():.2f} -> 1, roughness {rough0[br].mean():.2f} -> {mr[..., 1][br].mean():.2f}); "
            f"knit, cheeks and smile {rest.sum() / max(used.sum(), 1):.0%} (metal {metal0[rest].mean():.2f} -> 0, "
            f"roughness {rough0[rest].mean():.2f} kept)")
    ctx.meta.setdefault("nugget", {})["material_pass"] = {
        "brass_texels": round(float(br.sum() / max(used.sum(), 1)), 3),
        "brass_roughness_mean": round(float(mr[..., 1][br].mean()), 3),
        "other_metal_before": round(float(metal0[rest].mean()), 3)}
    return w


# ------------------------------------------------------------------------------------------- 2. bottom
def round_bottom(kit, ctx, bm, layers, cfg):
    cm = kit.CM
    c = cfg["bottom"]
    uv_l, n_l = layers
    bm.normal_update()
    top = c["flat_top_cm"] * cm
    flat = [f for f in bm.faces if f.normal.z < -0.97 and max(v.co.z for v in f.verts) < top]
    if not flat:
        raise kit.SpecError("nugget: no flat bottom found to round")
    flat_set = set(flat)
    sample = {}
    for v in bm.verts:
        y = v.co.z / cm
        if c["fit_cm"][0] <= y <= c["fit_cm"][1] and not any(f in flat_set for f in v.link_faces):
            sample[_key(v.co)] = tuple(v.co)
    P = _kit(np.array(list(sample.values())), cm)
    centre, R, rms = _fit_sphere(P)
    loops, pos, bad = _boundary_loops(flat)
    if bad or len(loops) != 1:
        raise kit.SpecError(f"nugget: the flat bottom's edge isn't one loop ({len(loops)} loops, {len(bad)} odd points)")
    rim_keys = loops[0]
    rim = _kit(np.array([tuple(pos[k]) for k in rim_keys]), cm)
    X, U = [], []
    for f in flat:
        for lp in f.loops:
            q = _kit(np.array(lp.vert.co), cm)[0]
            X.append((q[0], q[2], 1.0))
            U.append(tuple(lp[uv_l].uv))
    X, U = np.array(X), np.array(U)
    M, *_ = np.linalg.lstsq(X, U, rcond=None)
    uv_rms_px = float(np.sqrt(np.mean((X @ M - U) ** 2)) * 1024)
    material_index = flat[0].material_index
    by_key = _verts_by_key(bm)
    bmesh.ops.delete(bm, geom=flat, context="FACES")
    rim2 = rim[:, [0, 2]]
    pole2 = centre[[0, 2]]
    inner = _hex_points(rim2, c["spacing_cm"], avoid=[pole2])
    pts2, tris = _cdt(np.vstack([rim2, [pole2], inner]), len(rim2))

    def y_sphere(q):
        return centre[1] - np.sqrt(np.maximum(R * R - (q[:, 0] - centre[0]) ** 2 - (q[:, 1] - centre[2]) ** 2, 0.0))

    m = len(rim2)
    Y = y_sphere(pts2)
    Y[m:] += _blend_residual(pts2[m:], rim2, rim[:, 1] - y_sphere(rim2), c["blend_cm"])
    Y[:m] = rim[:, 1]
    Pk = np.c_[pts2[:, 0], Y, pts2[:, 1]]
    tris = _orient(Pk, tris, np.tile([0.0, -1.0, 0.0], (len(tris), 1)))
    Nk = _unit(Pk - centre)
    N_bl = _bd(Nk)
    for i, k in enumerate(rim_keys):
        kn = _kept_normal(by_key, k, flat_set, n_l)
        if kn is not None:
            N_bl[i] = tuple(kn)
    uvs = np.c_[Pk[:, 0], Pk[:, 2], np.ones(len(Pk))] @ M
    cap_faces = _add_faces(bm, _bl(Pk, cm), tris, uvs, N_bl, layers, material_index)
    made = len(cap_faces)
    info = {"sphere_centre_cm": [round(float(x), 3) for x in centre], "sphere_radius_cm": round(R, 3),
            "fit_rms_cm": round(rms, 3), "flat_faces_removed": len(flat), "cap_faces": made,
            "cut_depth_cm": round(float(rim[:, 1].mean() - (centre[1] - R)), 3), "uv_fit_rms_px": round(uv_rms_px, 2)}
    kit.log(f"nugget bottom: sphere {info['sphere_centre_cm']} r {R:.2f} cm (rms {rms:.3f}); {len(flat)} flat faces "
            f"-> {made} cap faces, {info['cut_depth_cm']} cm deep; disc UV map residual {uv_rms_px:.2f} px")
    if uv_rms_px > 2.0:
        ctx.problems.warn(f"nugget: the bottom disc's UVs aren't a flat map (residual {uv_rms_px:.1f} px)")
    ctx.meta.setdefault("nugget", {})["bottom"] = info
    return {"centre": centre, "R": R, "faces": cap_faces, "uv_map": M}


# --------------------------------------------------------------------------------------------- 3. dip
def bun_dip(kit, ctx, bm, layers, cfg):
    cm = kit.CM
    c = cfg["bun_dip"]
    D, rho = float(c["depth_cm"]), float(c["radius_cm"])
    if D <= 0:
        return None
    _, n_l = layers
    verts = list(bm.verts)
    kc = _kit(np.array([tuple(v.co) for v in verts]), cm)
    ymax = kc[:, 1].max()
    top = kc[:, 1] > ymax - 1.5
    wts = (kc[top, 1] - (ymax - 1.5)) ** 2
    x0, z0 = (kc[top][:, [0, 2]] * wts[:, None]).sum(0) / wts.sum()
    moved = 0
    for v, p in zip(verts, kc):
        r = math.hypot(p[0] - x0, p[2] - z0)
        if r >= rho or p[1] < ymax - 3.0:
            continue
        delta = D * 0.5 * (1.0 + math.cos(math.pi * r / rho))
        dr = -D * 0.5 * math.pi / rho * math.sin(math.pi * r / rho)
        gx = dr * (p[0] - x0) / r if r > 1e-9 else 0.0
        gz = dr * (p[2] - z0) / r if r > 1e-9 else 0.0
        v.co.z -= delta * cm
        for lp in v.link_loops:
            n = _kd(np.array(tuple(lp[n_l])))[0]
            if n[1] < 0.2:
                continue
            a, b_, cc = n
            nn = _unit(np.array([a / b_ + gx, 1.0, cc / b_ + gz]))
            lp[n_l] = Vector(tuple(_bd(nn)[0]))
        moved += 1
    info = {"centre_xz_cm": [round(float(x0), 3), round(float(z0), 3)], "depth_cm": D, "radius_cm": rho,
            "vertices_moved": moved}
    kit.log(f"nugget bun dip: {D} cm deep, {rho} cm across its radius, centred at x {x0:.2f} z {z0:.2f}; "
            f"{moved} vertices moved")
    ctx.meta.setdefault("nugget", {})["bun_dip"] = info
    return {"x": float(x0), "z": float(z0)}


# ----------------------------------------------------------------------------------- 4. stand and fit
def stand_and_fit(kit, ctx, bm, sphere, cfg):
    cm = kit.CM
    c, R = sphere["centre"], sphere["R"]
    shift = np.array([-c[0], -(c[1] - R), -c[2]])
    verts = list(bm.verts)
    kc = _kit(np.array([tuple(v.co) for v in verts]), cm) + shift
    s = float(ctx.spec["height_cm"]) / kc[:, 1].max()
    kc *= s
    for v, p in zip(verts, _bl(kc, cm)):
        v.co = tuple(p)

    def xf(p):
        return (np.asarray(p, dtype=np.float64) + shift) * s

    for store in (ctx.anchors_tripo, ctx.raw_boxes):
        for k, (lo, hi) in list(store.items()):
            store[k] = (xf(lo), xf(hi))
    rock = np.array([0.0, R * s, 0.0])
    info = {"shift_cm": [round(float(x), 3) for x in shift], "scale": round(s, 5),
            "rock_centre_cm": [round(float(x), 3) for x in rock], "roll_radius_cm": round(R * s, 3),
            "lowest_cm": round(float(kc[:, 1].min()), 4), "top_cm": round(float(kc[:, 1].max()), 3),
            "width_cm": round(float(np.ptp(kc[:, 0])), 3), "depth_cm": round(float(np.ptp(kc[:, 2])), 3)}
    kit.log(f"nugget stood on its round bottom: moved {info['shift_cm']} cm, scaled x{s:.4f} to {info['top_cm']} cm "
            f"tall; rock centre {info['rock_centre_cm']}, roll radius {R * s:.2f} cm, width {info['width_cm']} cm")
    ctx.meta.setdefault("nugget", {})["stand"] = info
    return xf, (shift, s), rock, R * s


# --------------------------------------------------------------------------------------- 5. side patch
def _flat_group_near(bm, cm, near, max_cm):
    flat = [f for f in bm.faces if not f.smooth]
    seen = set()
    best = None
    for f in flat:
        if f in seen:
            continue
        stack, g = [f], []
        seen.add(f)
        while stack:
            cf = stack.pop()
            g.append(cf)
            for e in cf.edges:
                for nb in e.link_faces:
                    if not nb.smooth and nb not in seen:
                        seen.add(nb)
                        stack.append(nb)
        pts = _kit(np.array([tuple(v.co) for f_ in g for v in f_.verts]), cm)
        d = float(np.linalg.norm(pts.mean(0) - near))
        if d <= max_cm and (best is None or d < best[0]):
            best = (d, g)
    return None if best is None else best[1]


def _free_spot(used, wpx, hpx):
    """Bottom-left texel (row, col) of a free wpx x hpx block of 'used' (h, w), the one with the most free room
    round it, or None."""
    h, w = used.shape
    if wpx >= w or hpx >= h:
        return None
    I = np.zeros((h + 1, w + 1), dtype=np.int64)
    I[1:, 1:] = used.astype(np.int64).cumsum(0).cumsum(1)
    S = I[hpx:, wpx:] - I[:-hpx, wpx:] - I[hpx:, :-wpx] + I[:-hpx, :-wpx]
    ok = np.argwhere(S == 0)
    if not len(ok):
        return None
    g = 6
    best, score = None, None
    for r, c in ok[:: max(1, len(ok) // 400)]:
        r0, c0 = max(r - g, 0), max(c - g, 0)
        r1, c1 = min(r + hpx + g, h), min(c + wpx + g, w)
        sc = I[r1, c1] - I[r0, c1] - I[r1, c0] + I[r0, c0]
        if score is None or sc < score:
            best, score = (int(r), int(c)), sc
    return best


def patch_side(kit, ctx, bm, layers, tex, brass, xf, cfg):
    cm = kit.CM
    c = cfg["side_patch"]
    uv_l, n_l = layers
    hint = xf(c["hint"])
    band_low = float(xf([0.0, c["band_bottom_cm"], 0.0])[1])
    bm.faces.ensure_lookup_table()
    cap = _flat_group_near(bm, cm, hint, 4.0)
    if cap is None:
        ctx.problems.error(f"nugget: no flat cap near {list(np.round(hint, 2))} to knit over")
        return None
    capP = _kit(np.array([tuple(v.co) for f in cap for v in f.verts]), cm)
    Ch = capP.mean(0)
    Nn = np.zeros(3)
    for f in cap:
        Nn += _kd(np.array(tuple(f.normal)))[0] * f.calc_area()
    N = _unit(Nn)
    if N @ np.array([Ch[0], 0.0, Ch[2]]) < 0:
        N = -N
    up = np.array([0.0, 1.0, 0.0])
    V = _unit(up - N * (N @ up))
    U = _unit(np.cross(V, N))
    rel = capP - Ch
    hu, hv = float(np.abs(rel @ U).max()), float(np.abs(rel @ V).max())
    a = hu + c["margin_cm"]
    b_dn = hv + c["margin_cm"]
    b_up = min(hv + c["margin_cm"], band_low - c["band_clear_cm"] - Ch[1])
    if b_up <= hv + 0.3:
        ctx.problems.warn(f"nugget patch: only {b_up - hv:.2f} cm between the hole and the band's clearance")

    def uvw(P):
        r = P - Ch
        return r @ U, r @ V, r @ N

    by_key = _verts_by_key(bm)
    faces = list(bm.faces)
    FC = _kit(np.array([tuple(f.calc_center_median()) for f in faces]), cm)
    FT = np.array([max(v.co.z for v in f.verts) for f in faces]) / cm
    fu, fv, fw = uvw(FC)
    fb = np.where(fv > 0, b_up, b_dn)
    fin = ((fu / a) ** 2 + (fv / fb) ** 2 < 1.0) & (fw > -3.0)
    top_ok = band_low - c["band_guard_cm"]
    region = set(cap) | {f for f, i, t in zip(faces, fin, FT) if i and t < top_ok}
    cap_set = set(cap)
    for _ in range(24):
        loops, pos, bad = _boundary_loops(region)
        if bad:
            for k in bad:
                around = {f for v in by_key.get(k, []) for f in v.link_faces}
                if all(max(v.co.z for v in f.verts) / cm < top_ok for f in around):
                    region |= around
                else:
                    region -= (around - cap_set)
            continue
        if len(loops) > 1:
            def area(lp):
                q = _kit(np.array([tuple(pos[k]) for k in lp]), cm)
                uu, vv, _ = uvw(q)
                return abs(0.5 * np.sum(uu * np.roll(vv, -1) - np.roll(uu, -1) * vv))
            outer = max(loops, key=area)
            q = _kit(np.array([tuple(pos[k]) for k in outer]), cm)
            uu, vv, _ = uvw(q)
            poly = np.c_[uu, vv]
            for f in bm.faces:
                if f in region:
                    continue
                cc = _kit(np.array(tuple(f.calc_center_median())), cm)
                cu, cv, cw = uvw(cc)
                if cw[0] > -3.0 and _inside(np.c_[cu, cv], poly)[0] and \
                        max(v.co.z for v in f.verts) / cm < top_ok:
                    region.add(f)
            continue
        break
    else:
        ctx.problems.error("nugget patch: couldn't find a clean edge round the patch")
        return None
    bkeys = loops[0]
    bP = _kit(np.array([tuple(pos[k]) for k in bkeys]), cm)
    bu, bv, bw = uvw(bP)
    bnd2 = np.c_[bu, bv]
    if np.ptp(bP[:, 1]) <= 0 or bP[:, 1].max() > band_low - 0.2:
        ctx.problems.warn(f"nugget patch: its top {bP[:, 1].max():.2f} cm comes within 0.2 cm of the band ({band_low:.2f})")
    m = len(bnd2)
    # the surface round it: a quadric over the patch's plane, fitted to the knit just outside
    ring = {}
    gone = region
    for f in bm.faces:
        if f in gone:
            continue
        for v in f.verts:
            k = _key(v.co)
            if k in ring:
                continue
            q = _kit(np.array(tuple(v.co)), cm)[0]
            if q[1] > band_low - 0.3:
                continue
            uu, vv, ww = uvw(q[None])
            bbq = b_up if vv[0] > 0 else b_dn
            e = (uu[0] / a) ** 2 + (vv[0] / bbq) ** 2
            if 1.0 <= e < 2.9 and ww[0] > -3.0:
                ring[k] = (uu[0], vv[0], ww[0])
    R_ = np.array(list(ring.values()) + [(x, y, z) for x, y, z in zip(bu, bv, bw)] * 2)
    A = np.stack([np.ones(len(R_)), R_[:, 0], R_[:, 1], R_[:, 0] ** 2, R_[:, 0] * R_[:, 1], R_[:, 1] ** 2], 1)
    coef, *_ = np.linalg.lstsq(A, R_[:, 2], rcond=None)

    def h(q):
        q = np.atleast_2d(q)
        return coef @ np.stack([np.ones(len(q)), q[:, 0], q[:, 1], q[:, 0] ** 2, q[:, 0] * q[:, 1], q[:, 1] ** 2])

    def grad(q):
        q = np.atleast_2d(q)
        return (coef[1] + 2 * coef[3] * q[:, 0] + coef[4] * q[:, 1],
                coef[2] + coef[4] * q[:, 0] + 2 * coef[5] * q[:, 1])

    res_b = bw - h(bnd2)
    fit_rms = float(np.sqrt(np.mean((R_[:, 2] - h(R_[:, :2])) ** 2)))

    def surf(q):
        return h(q) + _blend_residual(q, bnd2, res_b, c["blend_cm"])

    inner = _hex_points(bnd2, c["spacing_cm"])
    pts2, tris = _cdt(np.vstack([bnd2, inner]), m)
    W = surf(pts2)
    W[:m] = bw
    Pk = Ch + pts2[:, 0:1] * U + pts2[:, 1:2] * V + W[:, None] * N
    tris = _orient(Pk, tris, np.tile(N, (len(tris), 1)))
    Nk = _area_normals(Pk, tris)
    N_bl = _bd(Nk)
    for i, k in enumerate(bkeys):
        kn = _kept_normal(by_key, k, gone, n_l)
        if kn is not None:
            N_bl[i] = tuple(kn)
    # texture space for the patch: the free block that fits it at the best density
    img_h, img_w = tex["basecolor"].shape[:2]
    keep_faces = [f for f in bm.faces if f not in gone]
    tri_uv = np.array([[tuple(lp[uv_l].uv) for lp in f.loops] for f in keep_faces])
    used = _grow(_raster(tri_uv, img_w, img_h), 3)
    lo2, hi2 = pts2.min(0), pts2.max(0)
    pad = int(c["pad_px"])
    native = float(c.get("density", 0.0)) or _native_density(keep_faces, uv_l, cm, img_w)
    spot = None
    d = native
    while d >= 4.0:
        wpx = int(math.ceil((hi2[0] - lo2[0]) * d)) + 2 * pad
        hpx = int(math.ceil((hi2[1] - lo2[1]) * d)) + 2 * pad
        spot = _free_spot(used, wpx, hpx)
        if spot is not None:
            break
        d *= 0.95
    if spot is None:
        ctx.problems.error("nugget patch: no free texture space for the patch")
        return None
    r0, c0 = spot

    def to_uv(q):
        return np.c_[(c0 + pad + (q[:, 0] - lo2[0]) * d) / img_w, (r0 + pad + (q[:, 1] - lo2[1]) * d) / img_h]

    uvs = to_uv(pts2)
    # the donor: the same egg's knit turned about its upright axis, matched on the ring round the patch
    bm.faces.index_update()
    bm.faces.ensure_lookup_table()
    triP, triU, triN = _tri_arrays(bm, cm, uv_l, n_l)
    bvh = BVHTree.FromBMesh(bm)
    gone_idx = np.array(sorted(f.index for f in gone))
    cap_idx = {f.index for f in cap}
    bc_img = tex["basecolor"][..., :3]

    def nearest(Q):
        idx = np.empty(len(Q), dtype=np.int64)
        loc = np.empty((len(Q), 3))
        QB = _bl(Q, cm)
        for i, q in enumerate(QB):
            hit = bvh.find_nearest(Vector(tuple(q)))
            if hit[0] is None:
                idx[i] = -1
                loc[i] = q
            else:
                idx[i] = hit[2]
                loc[i] = hit[0]
        return idx, _kit(loc, cm)

    def surface_uv(idx, loc):
        wts = _bary(loc, triP[idx])
        return (wts[:, :, None] * triU[idx]).sum(1), wts

    ring_faces = []
    for f in keep_faces:
        cc = _kit(np.array(tuple(f.calc_center_median())), cm)[0]
        if cc[1] > band_low - 0.4:
            continue
        uu, vv, ww = uvw(cc[None])
        if ww[0] < -3.0:
            continue
        dist = _edge_dist(np.c_[uu, vv], bnd2)[0]
        if not _inside(np.c_[uu, vv], bnd2)[0] and 0.1 <= dist <= 1.3:
            ring_faces.append((f.index, cc))
    if len(ring_faces) < 12:
        ctx.problems.error(f"nugget patch: only {len(ring_faces)} knit faces round the patch to match")
        return None
    ring_idx = np.array([i for i, _ in ring_faces])
    ring_P = np.array([p for _, p in ring_faces])
    ring_uv, _ = surface_uv(ring_idx, ring_P)
    ring_col = _sample(bc_img, ring_uv)
    probe = np.vstack([pts2, inner]) if len(inner) else pts2
    probe_P = Ch + probe[:, 0:1] * U + probe[:, 1:2] * V + surf(probe)[:, None] * N
    gone_set = set(gone_idx.tolist())

    def score(phi, dy):
        Q = _rot_y(ring_P, phi) + [0.0, dy, 0.0]
        idx, loc = nearest(Q)
        if (idx < 0).any():
            return None
        uvq, _ = surface_uv(idx, loc)
        col = _sample(bc_img, uvq)
        Qp = _rot_y(probe_P, phi) + [0.0, dy, 0.0]
        pidx, ploc = nearest(Qp)
        if (pidx < 0).any() or any(i in gone_set for i in pidx.tolist()):
            return None
        puv, _ = surface_uv(pidx, ploc)
        if float((_sample(brass[..., None], puv)[:, 0] > 0.15).mean()) > 0.02:
            return None
        return float(np.mean((col - ring_col) ** 2))

    lim = float(c["min_turn_deg"])
    cands = []
    for phi in np.arange(lim, 360.0 - lim + 1e-6, 5.0):
        for dy in (-0.6, -0.3, 0.0, 0.3, 0.6):
            if bP[:, 1].max() + dy > band_low - 0.4:
                continue
            sc = score(float(phi), dy)
            if sc is not None:
                cands.append((sc, float(phi), dy))
    if not cands:
        ctx.problems.error("nugget patch: no knit donor found for the patch")
        return None
    cands.sort()
    best = cands[0]
    for phi in np.arange(best[1] - 2.5, best[1] + 2.6, 0.5):
        for dy in np.arange(best[2] - 0.15, best[2] + 0.16, 0.05):
            if bP[:, 1].max() + dy > band_low - 0.4:
                continue
            sc = score(float(phi), float(dy))
            if sc is not None and sc < best[0]:
                best = (sc, float(phi), float(dy))
    sc_best, phi, dy = best
    # bake the island's texels
    hpx_, wpx_ = int(math.ceil((hi2[1] - lo2[1]) * d)) + 2 * pad, int(math.ceil((hi2[0] - lo2[0]) * d)) + 2 * pad
    jj, ii = np.meshgrid(np.arange(c0, c0 + wpx_), np.arange(r0, r0 + hpx_))
    tq = np.c_[lo2[0] + (jj.ravel() + 0.5 - c0 - pad) / d, lo2[1] + (ii.ravel() + 0.5 - r0 - pad) / d]
    TW = surf(tq)
    TP = Ch + tq[:, 0:1] * U + tq[:, 1:2] * V + TW[:, None] * N
    gu, gv = grad(tq)
    Np = _unit(N[None] - gu[:, None] * U[None] - gv[:, None] * V[None])
    Tp = _unit(U[None] + gu[:, None] * N[None])
    Tp = _unit(Tp - (Tp * Np).sum(1, keepdims=True) * Np)
    Bp = _unit(np.cross(Np, Tp))
    # donor
    Q = _rot_y(TP, phi) + [0.0, dy, 0.0]
    didx, dloc = nearest(Q)
    duv, dw = surface_uv(didx, dloc)
    dT, dB = _tangent_frames(triP[didx], triU[didx])
    dN = (dw[:, :, None] * triN[didx]).sum(1)
    d_bc = _sample(tex["basecolor"], duv)
    d_mr = _sample(tex["metallic-roughness"], duv)
    d_nt = _sample(tex["normal"], duv)[:, :3] * 2.0 - 1.0
    n_obj = _to_object(d_nt, dT, dB, dN)
    n_obj = _rot_y(n_obj, -phi)
    # what was there, for the cross-fade at the patch's edge
    oidx, oloc = nearest(TP)
    ouv, ow = surface_uv(oidx, oloc)
    oT, oB = _tangent_frames(triP[oidx], triU[oidx])
    oN = (ow[:, :, None] * triN[oidx]).sum(1)
    o_bc = _sample(tex["basecolor"], ouv)
    o_mr = _sample(tex["metallic-roughness"], ouv)
    o_obj = _to_object(_sample(tex["normal"], ouv)[:, :3] * 2.0 - 1.0, oT, oB, oN)
    din = _edge_dist(tq, bnd2) * np.where(_inside(tq, bnd2), 1.0, -1.0)
    wo = 1.0 - _ss(0.0, float(c["fade_cm"]), din)
    wo[np.isin(oidx, list(cap_idx))] = 0.0
    wo = wo[:, None]
    bc = wo * o_bc + (1 - wo) * d_bc
    mr = wo * o_mr + (1 - wo) * d_mr
    nobj = _unit(wo * o_obj + (1 - wo) * n_obj)
    nts = np.stack([(nobj * Tp).sum(1), (nobj * Bp).sum(1), (nobj * Np).sum(1)], 1)
    nts = _unit(nts)
    sl = (slice(r0, r0 + hpx_), slice(c0, c0 + wpx_))
    tex["basecolor"][sl] = bc.reshape(hpx_, wpx_, 4).astype(np.float32)
    tex["metallic-roughness"][sl] = mr.reshape(hpx_, wpx_, 4).astype(np.float32)
    nimg = np.concatenate([nts * 0.5 + 0.5, np.ones((len(nts), 1))], 1)
    tex["normal"][sl] = nimg.reshape(hpx_, wpx_, 4).astype(np.float32)
    material_index = cap[0].material_index
    removed = len(gone)
    bmesh.ops.delete(bm, geom=list(gone), context="FACES")
    made = len(_add_faces(bm, _bl(Pk, cm), tris, uvs, N_bl, layers, material_index))
    info = {"hole_centre_cm": [round(float(x), 2) for x in Ch], "hole_half_cm": [round(hu, 2), round(hv, 2)],
            "patch_half_cm": [round(a, 2), round(b_up, 2), round(b_dn, 2)], "faces_removed": removed,
            "patch_faces": made, "surface_fit_rms_cm": round(fit_rms, 3), "donor_turn_deg": round(phi, 1),
            "donor_shift_cm": round(dy, 2), "donor_mismatch": round(sc_best, 5),
            "texture_block_px": [c0, r0, wpx_, hpx_], "texels_per_cm": round(d, 2),
            "native_texels_per_cm": round(native, 2), "top_cm": round(float(bP[:, 1].max()), 2),
            "band_bottom_cm": round(band_low, 2)}
    kit.log(f"nugget side patch: hole at {info['hole_centre_cm']} ({hu:.2f} x {hv:.2f} cm half), {removed} faces -> "
            f"{made}; donor turned {phi:.1f} deg and {dy:+.2f} cm (mismatch {sc_best:.5f}); island {wpx_}x{hpx_} px at "
            f"({c0}, {r0}), {d:.2f} texels/cm (native {native:.2f}); surface fit rms {fit_rms:.3f} cm")
    ctx.meta.setdefault("nugget", {})["side_patch"] = info
    return info


def _nearest(bvh, Q, cm):
    """Nearest surface points: face index (or -1) and kit position, for kit points Q (n, 3)."""
    idx = np.empty(len(Q), dtype=np.int64)
    loc = np.empty((len(Q), 3))
    for i, q in enumerate(_bl(Q, cm)):
        hit = bvh.find_nearest(Vector(tuple(q)))
        if hit[0] is None:
            idx[i] = -1
            loc[i] = q
        else:
            idx[i] = hit[2]
            loc[i] = tuple(hit[0])
    return idx, _kit(loc, cm)


def _surface_tex(idx, loc, triP, triU, triN, tex):
    """The textures on the surface at face idx, point loc: base colour and metal-rough (n, 4) and the normal
    map's normal in object space (kit, n, 3)."""
    wts = _bary(loc, triP[idx])
    uv = (wts[:, :, None] * triU[idx]).sum(1)
    T, Bt = _tangent_frames(triP[idx], triU[idx])
    N = (wts[:, :, None] * triN[idx]).sum(1)
    bc = _sample(tex["basecolor"], uv)
    mr = _sample(tex["metallic-roughness"], uv)
    nobj = _to_object(_sample(tex["normal"], uv)[:, :3] * 2.0 - 1.0, T, Bt, N)
    return bc, mr, nobj


def _rot_x(P, deg, centre):
    """Turn kit points or directions (n, 3) about the kit x axis through centre (+ tips +y toward +z)."""
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    q = P - centre
    return np.stack([q[:, 0], c * q[:, 1] - s * q[:, 2], s * q[:, 1] + c * q[:, 2]], 1) + centre


def bake_bottom(kit, ctx, bm, layers, tex, bottom, xf_parts, rock, cfg):
    """The bottom disc's texture: Tripo baked it dark (the shadow under the cut), and it shows as a dark band
    at the bottom of the side views and whenever Nugget rocks or rolls. Its island is baked again from the
    egg's own knit lower down the front, tipped about the rock centre's x axis onto the bottom."""
    cm = kit.CM
    c = cfg["bottom"]
    psi = float(c.get("donor_tip_deg", -75.0))
    uv_l, n_l = layers
    faces = [f for f in bottom["faces"] if f.is_valid]
    if not faces:
        return None
    img_h, img_w = tex["basecolor"].shape[:2]
    tri_uv = np.array([[tuple(lp[uv_l].uv) for lp in f.loops] for f in faces])
    mask = _grow(_raster(tri_uv, img_w, img_h), 2)
    rows, cols = np.nonzero(mask)
    uvq = np.c_[(cols + 0.5) / img_w, (rows + 0.5) / img_h]
    M = bottom["uv_map"]
    A = np.array([[M[0, 0], M[1, 0]], [M[0, 1], M[1, 1]]])
    xz = np.linalg.solve(A, (uvq - M[2]).T).T
    shift, s = xf_parts
    X = (xz[:, 0] + shift[0]) * s
    Z = (xz[:, 1] + shift[2]) * s
    bm.faces.index_update()
    bm.faces.ensure_lookup_table()
    triP, triU, triN = _tri_arrays(bm, cm, uv_l, n_l)
    bvh = BVHTree.FromBMesh(bm)
    P = np.empty((len(X), 3))
    Nn = np.empty((len(X), 3))
    ok = np.ones(len(X), dtype=bool)
    up = Vector((0.0, 0.0, 1.0))
    for i, (x, z) in enumerate(zip(X, Z)):
        hit = bvh.ray_cast(Vector((x * cm, -z * cm, -0.05)), up, 0.2)
        if hit[0] is None:
            ok[i] = False
            P[i] = (x, 0.0, z)
            Nn[i] = (0.0, -1.0, 0.0)
            continue
        P[i] = _kit(np.array(tuple(hit[0])), cm)[0]
        n = _kd(np.array(tuple(hit[1])))[0]
        Nn[i] = n if n[1] < 0 else -n
    rows, cols, P, Nn = rows[ok], cols[ok], P[ok], Nn[ok]
    Q = _rot_x(P, psi, rock)
    didx, dloc = _nearest(bvh, Q, cm)
    cap_idx = {f.index for f in faces}
    bad = np.isin(didx, list(cap_idx)) | (didx < 0)
    if bad.mean() > 0.01:
        ctx.problems.warn(f"nugget bottom bake: {bad.mean():.1%} of the donor lands on the bottom itself")
    didx[didx < 0] = 0
    bc, mr, nobj = _surface_tex(didx, dloc, triP, triU, triN, tex)
    nobj = _rot_x(nobj, -psi, np.zeros(3))
    Ainv = np.linalg.inv(A)
    ny = np.minimum(Nn[:, 1], -1e-3)
    fx, fz = Nn[:, 0] / -ny, Nn[:, 2] / -ny
    Tu = np.stack([np.full(len(P), Ainv[0, 0]), fx * Ainv[0, 0] + fz * Ainv[1, 0], np.full(len(P), Ainv[1, 0])], 1)
    Tv = np.stack([np.full(len(P), Ainv[0, 1]), fx * Ainv[0, 1] + fz * Ainv[1, 1], np.full(len(P), Ainv[1, 1])], 1)
    N_ = _unit(Nn)
    T = _unit(Tu - (Tu * N_).sum(1, keepdims=True) * N_)
    Bt = Tv - (Tv * N_).sum(1, keepdims=True) * N_ - (Tv * T).sum(1, keepdims=True) * T
    Bt = _unit(Bt)
    nts = _unit(np.stack([(nobj * T).sum(1), (nobj * Bt).sum(1), (nobj * N_).sum(1)], 1))
    before = float(tex["basecolor"][rows, cols, :3].mean())
    tex["basecolor"][rows, cols] = bc.astype(np.float32)
    tex["metallic-roughness"][rows, cols] = mr.astype(np.float32)
    tex["normal"][rows, cols, :3] = (nts * 0.5 + 0.5).astype(np.float32)
    info = {"donor_tip_deg": psi, "texels": int(len(rows)), "mean_before": round(before, 3),
            "mean_after": round(float(bc[:, :3].mean()), 3)}
    kit.log(f"nugget bottom bake: {len(rows)} texels baked from the knit tipped {psi} deg about the rock centre "
            f"(mean colour {before:.3f} -> {info['mean_after']:.3f})")
    ctx.meta.setdefault("nugget", {})["bottom_bake"] = info
    return info


# ------------------------------------------------------------------------------------- 6. eye holes
def _flat_groups(bm):
    flat = [f for f in bm.faces if not f.smooth]
    seen = set()
    groups = []
    for f in flat:
        if f in seen:
            continue
        stack, g = [f], []
        seen.add(f)
        while stack:
            cf = stack.pop()
            g.append(cf)
            for e in cf.edges:
                for nb in e.link_faces:
                    if not nb.smooth and nb not in seen:
                        seen.add(nb)
                        stack.append(nb)
        groups.append(g)
    return groups


def _fill_eye_hole(kit, ctx, bm, layers, tex, cap, c):
    """One old eye hole: the kit's flat cap, the hole's rim and the remnants of the old black eye just outside
    it (faces whose texels are dark) are replaced by a smooth patch that continues the face plate (a quadric
    fitted to the plate round it), with its own small UV island coloured from the plate round its edge."""
    cm = kit.CM
    uv_l, n_l = layers
    bm.faces.ensure_lookup_table()
    cap_set = set(cap)
    capP = _kit(np.array([tuple(v.co) for f in cap for v in f.verts]), cm)
    C0 = capP.mean(0)
    acc = np.zeros(3)
    for f in bm.faces:
        if f in cap_set or not f.smooth:
            continue
        fc = _kit(np.array(tuple(f.calc_center_median())), cm)[0]
        if 2.2 < np.linalg.norm(fc - C0) < 3.4:
            for lp in f.loops:
                acc += _kd(np.array(tuple(lp[n_l])))[0]
    if np.linalg.norm(acc) < 1e-9:
        ctx.problems.error(f"nugget eye fill: no face plate round the hole at {list(np.round(C0, 2))}")
        return None
    N = _unit(acc)
    up = np.array([0.0, 1.0, 0.0])
    V = _unit(up - N * (N @ up))
    U = _unit(np.cross(V, N))
    rel = capP - C0
    Ch = C0 + U * ((rel @ U).max() + (rel @ U).min()) / 2 + V * ((rel @ V).max() + (rel @ V).min()) / 2

    def uvw(P):
        r = np.atleast_2d(P) - Ch
        return r @ U, r @ V, r @ N

    cu, cv, _ = uvw(capP)
    hu, hv = float(np.abs(cu).max()), float(np.abs(cv).max())
    a, b = hu + c["margin_cm"], hv + c["margin_cm"]
    by_key = _verts_by_key(bm)
    faces = list(bm.faces)
    # a face joins only if all its corners are inside (Tripo's long plate triangles would make spikes)
    emax = {}
    for f in faces:
        q_u, q_v, q_w = uvw(_kit(np.array([tuple(v.co) for v in f.verts]), cm))
        emax[f] = float(((q_u / a) ** 2 + (q_v / b) ** 2).max()) if np.abs(q_w).max() < 1.5 else 99.0
    region = set(cap) | {f for f in faces if emax[f] < c["inside"]}
    bc_img = tex["basecolor"][..., :3]
    dark = set()
    for f in faces:
        if f in region or emax[f] > c["dark_reach"]:
            continue
        t = np.array([tuple(lp[uv_l].uv) for lp in f.loops])
        q = np.vstack([t.mean(0), 0.5 * t + 0.5 * t.mean(0)])
        if float(_sample(bc_img, q).max(1).mean()) < c["dark_value"]:
            dark.add(f)
    region |= dark
    keep_out = set()
    for _ in range(24):
        loops, pos, bad = _boundary_loops(region)
        if bad:
            for k in bad:
                around = {f for v in by_key.get(k, []) for f in v.link_faces}
                if all(emax.get(f, 99.0) < c["grow"] for f in around):
                    region |= around
                else:
                    drop = {f for f in around if f in region and f not in cap_set and f not in dark}
                    region -= drop
                    keep_out |= drop
            continue
        if len(loops) > 1:
            def area(lp):
                uu, vv, _ = uvw(_kit(np.array([tuple(pos[k]) for k in lp]), cm))
                return abs(0.5 * np.sum(uu * np.roll(vv, -1) - np.roll(uu, -1) * vv))
            outer = max(loops, key=area)
            uu, vv, _ = uvw(_kit(np.array([tuple(pos[k]) for k in outer]), cm))
            poly = np.c_[uu, vv]
            for f in bm.faces:
                if f in region:
                    continue
                q_u, q_v, q_w = uvw(_kit(np.array(tuple(f.calc_center_median())), cm))
                if abs(q_w[0]) < 1.5 and _inside(np.c_[q_u, q_v], poly)[0]:
                    region.add(f)
            continue
        break
    else:
        ctx.problems.error(f"nugget eye fill: no clean edge round the hole at {list(np.round(Ch, 2))}")
        return None
    reach = max([emax.get(f, 0.0) for f in region if f not in cap_set], default=0.0)
    bkeys = loops[0]
    bP = _kit(np.array([tuple(pos[k]) for k in bkeys]), cm)
    bu, bv, bw = uvw(bP)
    bnd2 = np.c_[bu, bv]
    m = len(bnd2)
    ra = max(float(np.abs(bu).max()), a)
    rb = max(float(np.abs(bv).max()), b)
    ring = {}
    for f in bm.faces:
        if f in region:
            continue
        for v in f.verts:
            k = _key(v.co)
            if k in ring:
                continue
            uu, vv, ww = uvw(_kit(np.array(tuple(v.co)), cm))
            e = (uu[0] / ra) ** 2 + (vv[0] / rb) ** 2
            if 1.0 <= e < c["ring"] and abs(ww[0]) < 1.5:
                ring[k] = (uu[0], vv[0], ww[0])
    Bn = np.c_[bu, bv, bw]
    pts_fit = np.vstack([np.array(list(ring.values())).reshape(-1, 3), Bn, Bn])

    def design(q):
        q = np.atleast_2d(q)
        return np.stack([np.ones(len(q)), q[:, 0], q[:, 1], q[:, 0] ** 2, q[:, 0] * q[:, 1], q[:, 1] ** 2], 1)

    coef, *_ = np.linalg.lstsq(design(pts_fit), pts_fit[:, 2], rcond=None)
    r_ = pts_fit[:, 2] - design(pts_fit) @ coef
    keep = np.abs(r_) < max(2.5 * float(np.sqrt(np.mean(r_ ** 2))), 0.02)
    coef, *_ = np.linalg.lstsq(design(pts_fit[keep]), pts_fit[keep, 2], rcond=None)
    fit_rms = float(np.sqrt(np.mean((pts_fit[keep, 2] - design(pts_fit[keep]) @ coef) ** 2)))

    def h(q):
        return design(q) @ coef

    res_b = bw - h(bnd2)

    def surf(q):
        return h(q) + _blend_residual(q, bnd2, res_b, c["blend_cm"])

    inner = _hex_points(bnd2, c["spacing_cm"])
    pts2, tris = _cdt(np.vstack([bnd2, inner]) if len(inner) else bnd2, m)
    W = surf(pts2)
    W[:m] = bw
    Pk = Ch + pts2[:, 0:1] * U + pts2[:, 1:2] * V + W[:, None] * N
    tris = _orient(Pk, tris, np.tile(N, (len(tris), 1)))
    N_bl = _bd(_area_normals(Pk, tris))
    for i, k in enumerate(bkeys):
        kn = _kept_normal(by_key, k, region, n_l)
        if kn is not None:
            N_bl[i] = tuple(kn)
    # its texture: a free block in the atlas, coloured from the plate just outside its edge
    img_h, img_w = tex["basecolor"].shape[:2]
    keep_faces = [f for f in bm.faces if f not in region]
    tri_uv = np.array([[tuple(lp[uv_l].uv) for lp in f.loops] for f in keep_faces])
    used = _grow(_raster(tri_uv, img_w, img_h), 3)
    lo2, hi2 = pts2.min(0), pts2.max(0)
    pad = int(c["pad_px"])
    native = _native_density(keep_faces, uv_l, cm, img_w)
    d = native
    spot = None
    while d >= 3.0:
        wpx = int(math.ceil((hi2[0] - lo2[0]) * d)) + 2 * pad
        hpx = int(math.ceil((hi2[1] - lo2[1]) * d)) + 2 * pad
        spot = _free_spot(used, wpx, hpx)
        if spot is not None:
            break
        d *= 0.95
    if spot is None:
        ctx.problems.error("nugget eye fill: no free texture space")
        return None
    r0, c0 = spot
    uvs = np.c_[(c0 + pad + (pts2[:, 0] - lo2[0]) * d) / img_w, (r0 + pad + (pts2[:, 1] - lo2[1]) * d) / img_h]
    s_lo, s_hi = c["sample_cm"]
    SP, SBC, SMR, SN = [], [], [], []
    wts = np.array([[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]])
    for f in keep_faces:
        if len(f.loops) != 3:
            continue
        q_u, q_v, q_w = uvw(_kit(np.array(tuple(f.calc_center_median())), cm))
        if abs(q_w[0]) > 1.5:
            continue
        q2 = np.c_[q_u, q_v]
        if _inside(q2, bnd2)[0] or not (s_lo <= _edge_dist(q2, bnd2)[0] <= s_hi):
            continue
        t = np.array([tuple(lp[uv_l].uv) for lp in f.loops])
        Pc = _kit(np.array([tuple(lp.vert.co) for lp in f.loops]), cm)
        Nc = _kd(np.array([tuple(lp[n_l]) for lp in f.loops]))
        vu, vv_, _ = uvw(Pc)
        q_uv = wts @ t
        q_pl = wts @ np.c_[vu, vv_]
        col = _sample(tex["basecolor"], q_uv)
        ok = col[:, :3].max(1) >= c["dark_value"]
        fT, fB = _tangent_frames(Pc[None], t[None])
        nts = _sample(tex["normal"], q_uv)[:, :3] * 2.0 - 1.0
        nobj = _to_object(nts, np.repeat(fT, 4, 0), np.repeat(fB, 4, 0), wts @ Nc)
        SP += list(q_pl[ok])
        SBC += list(col[ok])
        SMR += list(_sample(tex["metallic-roughness"], q_uv)[ok])
        SN += list(nobj[ok])
    if len(SP) < 12:
        ctx.problems.error(f"nugget eye fill: only {len(SP)} plate samples round the hole at {list(np.round(Ch, 2))}")
        return None
    SP, SBC, SMR, SN = np.array(SP), np.array(SBC), np.array(SMR), np.array(SN)
    plate = SMR[:, 2] > 0.5                       # the brass plate only: a cheek's pink would tint the fill
    if plate.sum() >= 12:
        SP, SBC, SMR, SN = SP[plate], SBC[plate], SMR[plate], SN[plate]
    hpx_ = int(math.ceil((hi2[1] - lo2[1]) * d)) + 2 * pad
    wpx_ = int(math.ceil((hi2[0] - lo2[0]) * d)) + 2 * pad
    jj, ii = np.meshgrid(np.arange(c0, c0 + wpx_), np.arange(r0, r0 + hpx_))
    tq = np.c_[lo2[0] + (jj.ravel() + 0.5 - c0 - pad) / d, lo2[1] + (ii.ravel() + 0.5 - r0 - pad) / d]
    D = np.linalg.norm(tq[:, None, :] - SP[None, :, :], axis=2)
    w = 1.0 / np.maximum(D, 0.05) ** 3
    w /= w.sum(1, keepdims=True)
    sl = (slice(r0, r0 + hpx_), slice(c0, c0 + wpx_))
    i_bc, i_mr, i_n = w @ SBC, w @ SMR, _unit(w @ SN)
    # at the edge the fill takes exactly what the plate has there (the nearest point of the kept surface),
    # fading into the smooth fill over fade_cm, so no seam shows where it meets the plate
    kt = [f for f in keep_faces if len(f.loops) == 3]
    KP = _kit(np.array([[tuple(lp.vert.co) for lp in f.loops] for f in kt]).reshape(-1, 3), cm).reshape(-1, 3, 3)
    KU = np.array([[tuple(lp[uv_l].uv) for lp in f.loops] for f in kt])
    KN = _kd(np.array([[tuple(lp[n_l]) for lp in f.loops] for f in kt]).reshape(-1, 3)).reshape(-1, 3, 3)
    kbvh = BVHTree.FromPolygons([Vector(tuple(v)) for v in KP.reshape(-1, 3)],
                                [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(len(kt))])
    TPt = Ch + tq[:, 0:1] * U + tq[:, 1:2] * V + surf(tq)[:, None] * N
    oi = np.empty(len(tq), dtype=np.int64)
    ol = np.empty((len(tq), 3))
    for i, q in enumerate(TPt):
        loc, _, idx, _ = kbvh.find_nearest(Vector(tuple(q)))
        oi[i], ol[i] = idx, tuple(loc)
    ow = _bary(ol, KP[oi])
    ouv = (ow[:, :, None] * KU[oi]).sum(1)
    oT, oB = _tangent_frames(KP[oi], KU[oi])
    o_n = _to_object(_sample(tex["normal"], ouv)[:, :3] * 2.0 - 1.0, oT, oB, (ow[:, :, None] * KN[oi]).sum(1))
    din = _edge_dist(tq, bnd2) * np.where(_inside(tq, bnd2), 1.0, -1.0)
    wo = (1.0 - _ss(0.0, float(c["fade_cm"]), din))[:, None]
    o_bc = _sample(tex["basecolor"], ouv)
    o_mr = _sample(tex["metallic-roughness"], ouv)
    tex["basecolor"][sl] = (wo * o_bc + (1 - wo) * i_bc).reshape(hpx_, wpx_, 4).astype(np.float32)
    tex["metallic-roughness"][sl] = (wo * o_mr + (1 - wo) * i_mr).reshape(hpx_, wpx_, 4).astype(np.float32)
    # the plate's own final normals carried in, put in the patch's tangent frame: its corner normals
    # interpolated over its triangles, its planar UV axes (U, V) for tangent and bitangent
    target = _unit(wo * o_n + (1 - wo) * i_n)
    triP2 = pts2[tris]
    lam = []
    for tr in triP2:
        a2, b2, c2 = tr
        den = (b2[1] - c2[1]) * (a2[0] - c2[0]) + (c2[0] - b2[0]) * (a2[1] - c2[1])
        den = den if abs(den) > 1e-12 else 1e-12
        l1 = ((b2[1] - c2[1]) * (tq[:, 0] - c2[0]) + (c2[0] - b2[0]) * (tq[:, 1] - c2[1])) / den
        l2 = ((c2[1] - a2[1]) * (tq[:, 0] - c2[0]) + (a2[0] - c2[0]) * (tq[:, 1] - c2[1])) / den
        lam.append(np.stack([l1, l2, 1.0 - l1 - l2], 1))
    lam = np.stack(lam, 1)                                    # (texels, triangles, 3)
    best = np.argmax(lam.min(2), axis=1)
    bl = np.clip(lam[np.arange(len(tq)), best], 0.0, None)
    bl /= np.maximum(bl.sum(1, keepdims=True), 1e-12)
    Nv = _kd(N_bl)
    Nf = _unit((bl[:, :, None] * Nv[tris[best]]).sum(1))
    Tt = _unit(U[None] - (Nf @ U)[:, None] * Nf)
    Bt = _unit(V[None] - (Nf @ V)[:, None] * Nf - ((V[None] * Tt).sum(1))[:, None] * Tt)
    nts = _unit(np.stack([(target * Tt).sum(1), (target * Bt).sum(1), (target * Nf).sum(1)], 1))
    tex["normal"][sl] = np.concatenate([nts * 0.5 + 0.5, np.ones((len(nts), 1))], 1).reshape(
        hpx_, wpx_, 4).astype(np.float32)
    material_index = cap[0].material_index
    removed = len(region)
    bmesh.ops.delete(bm, geom=list(region), context="FACES")
    made = len(_add_faces(bm, _bl(Pk, cm), tris, uvs, N_bl, layers, material_index))
    return {"centre_cm": [round(float(x), 3) for x in Ch], "normal": [round(float(x), 3) for x in N],
            "hole_half_cm": [round(hu, 2), round(hv, 2)], "faces_removed": removed, "dark_faces": len(dark),
            "reach": round(float(reach), 2), "kept_out": len(keep_out),
            "patch_faces": made, "surface_fit_rms_cm": round(fit_rms, 3), "plate_samples": int(len(SP)),
            "texture_block_px": [c0, r0, wpx_, hpx_], "texels_per_cm": round(d, 2), "points": bP}


def fill_eye_holes(kit, ctx, bm, layers, tex, cfg):
    """The kit capped each old eye hole with a flat single-colour cap; the hole's rim and a few faces of the old
    black eye were left round it (a dark notch shows under the left eye), and the caps' facets give the face
    kit a crooked surface to set the eyes on. Each hole is filled with a smooth patch of face plate instead."""
    cm = kit.CM
    c = cfg["eye_fill"]
    caps = []
    for g in _flat_groups(bm):
        cen = _kit(np.array([tuple(v.co) for f in g for v in f.verts]), cm).mean(0)
        if cen[1] >= 20.0 and cen[2] >= 0:
            caps.append((float(cen[0]), g))
    if len(caps) != 2:
        ctx.problems.warn(f"nugget eye fill: {len(caps)} flat caps on the face, expected 2")
    out = []
    for _, cap in sorted(caps, key=lambda t: -t[0]):
        info = _fill_eye_hole(kit, ctx, bm, layers, tex, cap, c)
        if info is not None:
            out.append(info)
    ctx.nugget_eye_caps = out
    kit.log("nugget eye holes filled: " + "; ".join(
        f"centre {o['centre_cm']} ({o['hole_half_cm'][0]} x {o['hole_half_cm'][1]} cm half), {o['faces_removed']} "
        f"faces ({o['dark_faces']} dark, reach {o['reach']}, {o['kept_out']} kept out) -> {o['patch_faces']}, fit "
        f"rms {o['surface_fit_rms_cm']} cm, "
        f"{o['plate_samples']} plate samples, island {o['texture_block_px']} at {o['texels_per_cm']} texels/cm"
        for o in out))
    ctx.meta.setdefault("nugget", {})["eye_holes"] = [{k: v for k, v in o.items() if k != "points"} for o in out]
    return out


# --------------------------------------------------------------------------------- 7. face plate set in
def _egg_terms(P, axis, y0, ys):
    dx, dz = P[:, 0] - axis[0], P[:, 2] - axis[1]
    th = np.arctan2(dx, dz)
    y = (P[:, 1] - y0) / ys
    cols = [y ** k for k in range(5)]
    for f in (np.cos(2.0 * th), np.sin(2.0 * th), np.cos(th), np.sin(th)):
        cols += [f * y ** k for k in range(3)]
    return np.stack(cols, 1), np.hypot(dx, dz)


class _Egg:
    """The egg's knitted surface as r = R(y, theta) about an upright axis: a profile that changes with height,
    with an oval section and a lean that change with it too. Least squares, trimmed twice at 2.5 sd."""

    def __init__(self, P):
        self.y0 = float(P[:, 1].mean())
        self.ys = max(float(np.ptp(P[:, 1])) / 2.0, 1.0)
        keep = np.ones(len(P), bool)
        for _ in range(3):
            best = None
            for x0 in np.arange(-2.0, 2.01, 0.5):
                for z0 in np.arange(-2.0, 2.01, 0.5):
                    X, r = _egg_terms(P[keep], (x0, z0), self.y0, self.ys)
                    co, *_ = np.linalg.lstsq(X, r, rcond=None)
                    sd = float((r - X @ co).std())
                    if best is None or sd < best[0]:
                        best = (sd, (float(x0), float(z0)), co)
            self.sd, self.axis, self.co = best
            res = self.F(P)
            keep = np.abs(res) < 2.5 * self.sd
        self.used = int(keep.sum())

    def F(self, P):
        X, r = _egg_terms(P, self.axis, self.y0, self.ys)
        return r - X @ self.co

    def dist(self, P):
        """Signed distance from the surface (out positive) and the outward normal, both first order."""
        P = np.asarray(P, dtype=np.float64).reshape(-1, 3)
        h = 0.01
        g = np.stack([(self.F(P + h * e) - self.F(P - h * e)) / (2.0 * h) for e in np.eye(3)], 1)
        gn = np.maximum(np.linalg.norm(g, axis=1), 1e-9)
        return self.F(P) / gn, g / gn[:, None]


def _poly(UV, deg):
    u, v = UV[:, 0], UV[:, 1]
    return np.stack([u ** i * v ** j for i in range(deg + 1) for j in range(deg + 1 - i)], 1)


def _seg_dist(Q, A, B):
    """Distance from each point Q (n, 2) to the nearest of the segments A-B (m, 2)."""
    d = np.full(len(Q), np.inf)
    for a, b in zip(A, B):
        ab = b - a
        t = np.clip(((Q - a) @ ab) / max(float(ab @ ab), 1e-12), 0.0, 1.0)
        d = np.minimum(d, np.linalg.norm(Q - (a + t[:, None] * ab), axis=1))
    return d


def _inside_segs(Q, A, B):
    """Even-odd test of points Q (n, 2) against a closed outline given as segments A-B."""
    c = np.zeros(len(Q), bool)
    for a, b in zip(A, B):
        if a[1] == b[1]:
            continue
        cross = (a[1] > Q[:, 1]) != (b[1] > Q[:, 1])
        xi = a[0] + (Q[:, 1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1])
        c ^= cross & (Q[:, 0] < xi)
    return c


def _turn(n_from, n_to):
    """(n, 3, 3) rotations that turn unit vectors n_from onto n_to the shortest way."""
    v = np.cross(n_from, n_to)
    s = np.linalg.norm(v, axis=1)
    cth = np.clip((n_from * n_to).sum(1), -1.0, 1.0)
    k = v / np.maximum(s, 1e-12)[:, None]
    Kx = np.zeros((len(k), 3, 3))
    Kx[:, 0, 1], Kx[:, 0, 2], Kx[:, 1, 0] = -k[:, 2], k[:, 1], k[:, 2]
    Kx[:, 1, 2], Kx[:, 2, 0], Kx[:, 2, 1] = -k[:, 0], -k[:, 1], k[:, 0]
    R = np.eye(3)[None] + s[:, None, None] * Kx + (1.0 - cth)[:, None, None] * (Kx @ Kx)
    R[s < 1e-9] = np.eye(3)
    return R


def set_plate_in(kit, ctx, bm, layers, brass, cfg):
    """DC-08. Tripo's face plate is a shallow dish, flatter than the egg, so its sides and its upper rim stood out
    of the egg's outline (up to about 1 cm) with a dark gap under the rim: from the side it read as a visor or an
    open lid. The plate (the brass faces round the face, and the pink cheeks and painted smile they enclose) is
    bent onto the egg and set into the knit:
      - the egg under it is fitted from the knit all round it above the band, clear of the plate and of the bun
        dip (_Egg: about 0.22 cm rms, the stitches' own relief);
      - the plate's own dish is fitted as a height over that egg (a cubic over the plate, from its faces more than
        dish_inner_cm from its edge), and every plate vertex is moved along the egg's normal by the dish's height
        plus set_in_cm, so the plate follows the egg's curve with its face set_in_cm under the knit's mean
        surface, and keeps its own relief (the lip, the eye fills);
      - within rim_zone_cm of its edge nothing of the plate stands above lip_max_cm over the egg or sinks more
        than floor_cm under the face, so the wall that stood out round it becomes a small step, and where it
        meets the knit the edge stays between those heights (edge_hi_cm at most), so the knit's stitches stand
        over the lip: the knit rolls over the rim;
      - knit next to the plate that had sunk into the old gap comes up to the plate's edge within fill_cm;
      - whatever the plate covered (knit tucked under the old overhang, the foot of the rim's wall) stays behind
        it, gap_cm behind the first plate face along the egg's normal.
    Moved corners keep Tripo's shading, turned with their vertex; the eye fills' outlines move with the plate."""
    cm = kit.CM
    c = cfg["plate"]
    uv_l, n_l = layers
    bm.verts.index_update()
    bm.faces.index_update()
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    verts = list(bm.verts)
    P = _kit(np.array([tuple(v.co) for v in verts]), cm)
    keys = {}
    kid = np.array([keys.setdefault(_key(v.co), len(keys)) for v in verts], dtype=np.int64)
    nk = len(keys)
    PK = np.zeros((nk, 3))
    PK[kid] = P
    faces = list(bm.faces)
    fv = [[int(kid[v.index]) for v in f.verts] for f in faces]
    uvs, owner = [], []
    for i, f in enumerate(faces):
        luv = [tuple(l[uv_l].uv) for l in f.loops]
        luv.append(tuple(np.mean(np.array(luv), 0)))
        uvs += luv
        owner += [i] * len(luv)
    wv = _sample(brass[..., None].astype(np.float64), np.array(uvs))[:, 0]
    fw = np.bincount(owner, weights=wv, minlength=len(faces)) / np.bincount(owner, minlength=len(faces))
    is_brass = fw > float(c["brass_cut"])
    edge_faces = {}
    for i, ks in enumerate(fv):
        for a, b in zip(ks, ks[1:] + ks[:1]):
            edge_faces.setdefault((min(a, b), max(a, b)), []).append(i)
    nbr = [[] for _ in faces]
    for fs in edge_faces.values():
        for i in fs:
            nbr[i] += [j for j in fs if j != i]
    cent = np.array([PK[ks].mean(0) for ks in fv])
    cand = np.where(is_brass)[0]
    seed = int(cand[np.argmin(np.linalg.norm(cent[cand] - np.array(c["seed_cm"], dtype=np.float64), axis=1))])
    plate = np.zeros(len(faces), bool)
    plate[seed] = True
    st = [seed]
    while st:
        for j in nbr[st.pop()]:
            if not plate[j] and is_brass[j]:
                plate[j] = True
                st.append(j)
    reach = np.zeros(len(faces), bool)
    s0 = int(np.argmin(cent[:, 2]))
    reach[s0] = True
    st = [s0]
    while st:
        for j in nbr[st.pop()]:
            if not reach[j] and not plate[j]:
                reach[j] = True
                st.append(j)
    # the plate's frame: its mean normal, and across and up on it
    tri = [ks for ks in fv]
    fn = np.array([np.cross(PK[ks[1]] - PK[ks[0]], PK[ks[2]] - PK[ks[0]]) for ks in tri])
    fa = np.linalg.norm(fn, axis=1) / 2.0
    n0 = _unit((fn[plate]).sum(0))
    c0 = (cent[plate] * fa[plate, None]).sum(0) / fa[plate].sum()
    eu = _unit(np.array([1.0, 0.0, 0.0]) - n0[0] * n0)
    ev = np.cross(n0, eu)
    UV = np.stack([(PK - c0) @ eu, (PK - c0) @ ev], 1)
    W = (PK - c0) @ n0
    # faces the plate encloses (the pink cheeks, the painted smile) belong to it: those no path from the back
    # reaches without crossing the plate, near the plate
    cent_uv = np.stack([(cent - c0) @ eu, (cent - c0) @ ev], 1)
    lo, hi = cent_uv[plate].min(0), cent_uv[plate].max(0)
    enclosed = ~reach & ~plate & (np.abs((cent - c0) @ n0) < 4.0) & (cent_uv >= lo).all(1) & (cent_uv <= hi).all(1)
    plate |= enclosed
    seg = np.array([k for k, fs in edge_faces.items() if any(plate[i] for i in fs) and not all(plate[i] for i in fs)])
    A, B = UV[seg[:, 0]], UV[seg[:, 1]]
    kp = np.zeros(nk, bool)
    kn = np.zeros(nk, bool)
    for i, ks in enumerate(fv):
        (kp if plate[i] else kn)[ks] = True
    kb = np.zeros(nk, bool)
    for i, ks in enumerate(fv):
        if is_brass[i] and not plate[i]:
            kb[ks] = True
    edge = kp & kn
    front = (W > -6.0) & (np.abs(UV[:, 0]) < 14.0) & (np.abs(UV[:, 1]) < 14.0)
    dout = np.full(nk, np.inf)
    dout[front] = _seg_dist(UV[front], A, B)
    inside = np.zeros(nk, bool)
    inside[front] = _inside_segs(UV[front], A, B)
    # the egg, from the knit all round above the band, clear of the plate and of the bun dip on top
    PP = PK[kp]
    dpl = np.full(nk, np.inf)
    for i in range(0, nk, 2048):
        q = PK[i:i + 2048]
        dpl[i:i + 2048] = np.sqrt(((q[:, None, :] - PP[None, :, :]) ** 2).sum(-1)).min(1)
    top = PK[:, 1].max()
    fit = kn & ~kp & ~kb & (dpl > float(c["fit_clear_cm"])) & (PK[:, 1] > float(c["fit_above_cm"])) \
        & (PK[:, 1] < top - float(c["top_clear_cm"]))
    egg = _Egg(PK[fit])
    near = front & ((kp) | (dout < float(c["knit_reach_cm"])) | inside)
    idx = np.where(near)[0]
    dE, nE = egg.dist(PK[idx])
    dEk = np.zeros(nk)
    nEk = np.zeros((nk, 3))
    dEk[idx], nEk[idx] = dE, nE
    # the dish's height over the egg
    dish = kp & ~edge & (dout > float(c["dish_inner_cm"]))
    keep = dish.copy()
    deg = int(c["dish_degree"])
    for _ in range(3):
        co, *_ = np.linalg.lstsq(_poly(UV[keep], deg), dEk[keep], rcond=None)
        res = dEk - _poly(UV, deg) @ co
        sd = float(res[keep].std())
        keep = dish & (np.abs(res) < 2.5 * max(sd, 1e-6))
    s_over = _poly(UV, deg) @ co
    h0 = -float(c["set_in_cm"])
    lip_max, floor = float(c["lip_max_cm"]), h0 - float(c["floor_cm"])
    dnew = dEk.copy()
    body = kp & ~edge
    dnew[body] = h0 + dEk[body] - s_over[body]
    rim = body & (dout < float(c["rim_zone_cm"]))
    dnew[rim] = np.clip(dnew[rim], floor, lip_max)
    dnew[edge] = np.clip(dEk[edge], floor, float(c["edge_hi_cm"]))
    # knit next to the plate that sank into the old gap under the rim comes up to the plate's edge
    fill = float(c["fill_cm"])
    near_knit = kn & ~edge & front & (dout < float(c["knit_reach_cm"])) & (np.abs(dEk) < 3.0)
    lift = near_knit & ~inside & (dout < fill)
    dnew[lift] = np.maximum(dEk[lift], floor - 0.6 * dout[lift] / fill)
    PK2 = PK + nEk * (dnew - dEk)[:, None]
    # whatever the plate covered (the knit tucked under the old overhang, the foot of the rim's wall) stays
    # behind it: along the egg's normal, gap_cm behind the first plate face in its way
    pfaces = [fv[i] for i in np.where(plate)[0]]
    gap = float(c["gap_cm"])
    old_tree = BVHTree.FromPolygons([Vector(p) for p in PK], pfaces)
    check = np.where((edge | rim | near_knit) & front)[0]
    covered = []
    for k in check:
        hit = old_tree.ray_cast(Vector(PK[k] + nEk[k] * 1e-3), Vector(nEk[k]), 2.5)
        if hit[0] is not None and k not in pfaces[hit[2]]:
            covered.append(k)
    new_tree = BVHTree.FromPolygons([Vector(p) for p in PK2], pfaces)
    pushed = 0
    for k in covered:
        o = PK2[k] - 3.0 * nEk[k]
        t = 0.0
        while True:
            hit = new_tree.ray_cast(Vector(o + nEk[k] * (t + 1e-4)), Vector(nEk[k]), 6.0 - t)
            if hit[0] is None:
                break
            t += hit[3] + 1e-4
            if k not in pfaces[hit[2]]:
                break
        if hit[0] is not None and 3.0 > t - gap:
            PK2[k] = o + nEk[k] * (t - gap)
            pushed += 1
    dnew = dEk + ((PK2 - PK) * nEk).sum(1)
    moved = np.where(np.linalg.norm(PK2 - PK, axis=1) > 1e-7)[0]
    tuck = np.zeros(nk, bool)
    tuck[covered] = True
    # corner normals turn with their vertex
    def vnorm(X):
        fnx = np.array([np.cross(X[ks[1]] - X[ks[0]], X[ks[2]] - X[ks[0]]) for ks in tri])
        acc = np.zeros((nk, 3))
        for i, ks in enumerate(tri):
            acc[ks] += fnx[i]
        return _unit(acc)
    R = _turn(vnorm(PK), vnorm(PK2))
    mv = np.zeros(nk, bool)
    mv[moved] = True
    for v in verts:
        k = int(kid[v.index])
        if not mv[k]:
            continue
        v.co = tuple(_bl(PK2[k], cm)[0])
        for lp in v.link_loops:
            n = _kd(np.array(tuple(lp[n_l])))[0]
            lp[n_l] = Vector(tuple(_bd(R[k] @ n)[0]))
    # the eye fills' outlines (the eye cover check) move with the plate
    for cap in getattr(ctx, "nugget_eye_caps", []) or []:
        pts = np.asarray(cap["points"], dtype=np.float64)
        d, nrm = egg.dist(pts)
        uvp = np.stack([(pts - c0) @ eu, (pts - c0) @ ev], 1)
        cap["points"] = pts + nrm * ((h0 - _poly(uvp, deg) @ co))[:, None]
        cc = np.asarray(cap["centre_cm"], dtype=np.float64)[None]
        d1, n1 = egg.dist(cc)
        uv1 = np.stack([(cc - c0) @ eu, (cc - c0) @ ev], 1)
        cap["centre_cm"] = [round(float(x), 3) for x in (cc + n1 * (h0 - _poly(uv1, deg) @ co)[:, None])[0]]
    after = dnew[kp]
    info = {
        "plate_faces": int(plate.sum()), "enclosed_faces": int(enclosed.sum()),
        "egg_fit": {"knit_points": egg.used, "rms_cm": round(egg.sd, 3), "axis_xz_cm": list(egg.axis)},
        "dish_over_egg_cm": [round(float(s_over[kp].min()), 3), round(float(s_over[kp].max()), 3)],
        "dish_fit_rms_cm": round(sd, 3),
        "plate_over_egg_before_cm": [round(float(dEk[kp].min()), 3), round(float(dEk[kp].max()), 3)],
        "plate_over_egg_after_cm": [round(float(after.min()), 3), round(float(after.max()), 3)],
        "moved_back_max_cm": round(float(-(dnew - dEk)[kp].min()), 3),
        "edge_points": int(edge.sum()), "edge_clamped": int((np.abs(dnew - dEk)[edge] > 1e-7).sum()),
        "covered_points": int(tuck.sum()), "pushed_behind": int(pushed), "points_moved": int(len(moved))}
    kit.log(f"nugget face plate set in: {info['plate_faces']} faces ({info['enclosed_faces']} enclosed), egg fit rms "
            f"{info['egg_fit']['rms_cm']} cm from {egg.used} knit points; the dish stood "
            f"{info['dish_over_egg_cm'][0]:+.2f} to {info['dish_over_egg_cm'][1]:+.2f} cm over the egg; plate over the "
            f"egg {info['plate_over_egg_before_cm']} -> {info['plate_over_egg_after_cm']} cm (moved back up to "
            f"{info['moved_back_max_cm']} cm); {info['edge_clamped']} of {info['edge_points']} edge points held, "
            f"{info['pushed_behind']} of {info['covered_points']} points the plate covered pushed behind it")
    ctx.meta.setdefault("nugget", {})["plate_set_in"] = info
    return info


def _native_density(faces, uv_l, cm, img_w):
    a3 = 0.0
    a2 = 0.0
    for f in faces:
        if not f.smooth:
            continue
        a3 += f.calc_area() / (cm * cm)
        uv = [lp[uv_l].uv for lp in f.loops]
        for i in range(1, len(uv) - 1):
            e1, e2 = uv[i] - uv[0], uv[i + 1] - uv[0]
            a2 += abs(e1.x * e2.y - e1.y * e2.x) / 2.0
    return math.sqrt(a2 / max(a3, 1e-9)) * img_w


# ------------------------------------------------------------------------------------------ 8. padding
def pad_textures(kit, ctx, obj, tex, cfg):
    me = obj.data
    img_h, img_w = tex["basecolor"].shape[:2]
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    starts = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_start", starts)
    totals = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_total", totals)
    tris = []
    for s, t in zip(starts.tolist(), totals.tolist()):
        for i in range(1, t - 1):
            tris.append((s, s + i, s + i + 1))
    tri_uv = uv[np.array(tris)]
    covered = _grow(_raster(tri_uv, img_w, img_h), 1)
    for role, arr in tex.items():
        tex[role] = _fill(arr, covered, int(cfg["padding"]["grow_px"]))
    share = float(covered.mean())
    kit.log(f"nugget texture padding: {share:.0%} of each map is used; the rest filled from the nearest used texels")
    ctx.meta.setdefault("nugget", {})["padding"] = {"used_share": round(share, 3)}


def _fill(arr, covered, grow):
    out = arr.copy()
    m = covered.copy()
    for _ in range(grow):
        if m.all():
            break
        acc = np.zeros_like(out)
        cnt = np.zeros(m.shape, dtype=np.float32)
        mf = m.astype(np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            acc += _shift(out * mf[..., None], dy, dx)
            cnt += _shift(mf, dy, dx)
        new = (~m) & (cnt > 0)
        out[new] = acc[new] / cnt[new][:, None]
        m |= new
    if not m.all():
        h, w = m.shape
        levels = [(out * m[..., None], m.astype(np.float32))]
        while levels[-1][1].shape[0] > 1 and levels[-1][1].shape[1] > 1:
            s, cn = levels[-1]
            hh, ww = cn.shape
            s2 = s[: hh // 2 * 2, : ww // 2 * 2].reshape(hh // 2, 2, ww // 2, 2, -1).sum((1, 3))
            c2 = cn[: hh // 2 * 2, : ww // 2 * 2].reshape(hh // 2, 2, ww // 2, 2).sum((1, 3))
            levels.append((s2, c2))
        s, cn = levels[-1]
        val = s / np.maximum(cn[..., None], 1e-9)
        for s, cn in reversed(levels[:-1]):
            up = np.repeat(np.repeat(val, 2, 0), 2, 1)[: cn.shape[0], : cn.shape[1]]
            val = np.where(cn[..., None] > 0, s / np.maximum(cn[..., None], 1e-9), up)
        out = np.where(m[..., None], out, val)
    return out.astype(np.float32)


# ----------------------------------------------------------------------------------------------- hooks
def _store_normals(me):
    cn = np.empty(len(me.loops) * 3, dtype=np.float32)
    me.corner_normals.foreach_get("vector", cn)
    if NORMALS in me.attributes:
        me.attributes.remove(me.attributes[NORMALS])
    attr = me.attributes.new(NORMALS, "FLOAT_VECTOR", "CORNER")
    attr.data.foreach_set("vector", cn)


def _apply_normals(me):
    attr = me.attributes[NORMALS]
    cn = np.empty(len(me.loops) * 3, dtype=np.float32)
    attr.data.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    cn /= np.maximum(np.linalg.norm(cn, axis=1, keepdims=True), 1e-12)
    me.attributes.remove(me.attributes[NORMALS])
    me.normals_split_custom_set([tuple(v) for v in cn])
    me.update()


def _check_motion(kit, ctx, roll_radius_cm):
    """The spec's roll radius and its clips' roll moves against the measured bottom."""
    pers = ctx.spec.get("personality") or {}
    want_m = roll_radius_cm * kit.CM * kit.GAME_SCALE
    if "roll_radius_m" in pers and abs(pers["roll_radius_m"] - want_m) > 0.002:
        ctx.problems.warn(f"nugget: personality.roll_radius_m {pers['roll_radius_m']} differs from the measured "
                          f"{want_m:.4f} m")
    for cname, clip in (ctx.spec.get("clips") or {}).items():
        chans = clip.get("channels", [])
        rots = [ch for ch in chans if ch.get("node") == "body" and ch.get("rotate") == "z" and "deg" in ch]
        moves = [ch for ch in chans if ch.get("node") == "body" and ch.get("move") == "x"]
        for r in rots:
            mv = [m for m in moves if m.get("cycles", 1) == r.get("cycles", 1) and m.get("phase", 0) == r.get("phase", 0)]
            want = -roll_radius_cm * math.radians(float(r["deg"]))
            if not mv:
                ctx.problems.warn(f"nugget: clip {cname} rocks the body {r['deg']} deg with no roll move "
                                  f"(move x {want:.2f} cm keeps it rolling, not sliding)")
            elif abs(float(mv[0].get("cm", 0.0)) - want) > 0.05:
                ctx.problems.warn(f"nugget: clip {cname}'s roll move is {mv[0].get('cm')} cm; rolling "
                                  f"{r['deg']} deg on a {roll_radius_cm:.2f} cm bottom needs {want:.2f}")


def after_tripo(kit, ctx):
    cfg = _config(ctx)
    cm = kit.CM
    body = ctx.parts["body"]
    if not np.allclose(np.array(body.matrix_world), np.eye(4), atol=1e-9):
        raise kit.SpecError("nugget: the Tripo body isn't at the identity transform")
    _check_mr_wiring(kit, body)
    imgs = _images(body)
    for role in ("basecolor", "metallic-roughness", "normal"):
        if role not in imgs:
            raise kit.SpecError(f"nugget: the Tripo material has no {role} map")
    tex = {role: _pixels(img) for role, img in imgs.items()}
    brass = material_pass(kit, ctx, tex, cfg)
    me = body.data
    _store_normals(me)
    bm = bmesh.new()
    bm.from_mesh(me)
    big = [f for f in bm.faces if len(f.verts) > 3]
    if big:
        bmesh.ops.triangulate(bm, faces=big)
    uv_l = bm.loops.layers.uv.active
    n_l = bm.loops.layers.float_vector.get(NORMALS)
    layers = (uv_l, n_l)
    sphere = round_bottom(kit, ctx, bm, layers, cfg)
    bun_dip(kit, ctx, bm, layers, cfg)
    xf, xf_parts, rock, roll_r = stand_and_fit(kit, ctx, bm, sphere, cfg)
    patch_side(kit, ctx, bm, layers, tex, brass, xf, cfg)
    bake_bottom(kit, ctx, bm, layers, tex, sphere, xf_parts, rock, cfg)
    fill_eye_holes(kit, ctx, bm, layers, tex, cfg)
    set_plate_in(kit, ctx, bm, layers, brass, cfg)
    bm.to_mesh(me)
    bm.free()
    _apply_normals(me)
    pad_textures(kit, ctx, body, tex, cfg)
    for role, img in imgs.items():
        img.pixels.foreach_set(tex[role].ravel())
        kit._repack_png(img)
    ctx.anchors_tripo["rock-centre"] = (rock.copy(), rock.copy())
    meta = ctx.meta.setdefault("nugget", {})
    meta["rock_centre_cm"] = [round(float(x), 3) for x in rock]
    meta["roll_radius_cm"] = round(float(roll_r), 3)
    meta["roll_radius_m"] = round(float(roll_r) * cm * kit.GAME_SCALE, 4)
    ctx.nugget_xf = xf
    _check_motion(kit, ctx, float(roll_r))
    kit.log(f"nugget: rock centre {meta['rock_centre_cm']} cm (anchor rock-centre), roll radius "
            f"{meta['roll_radius_m']} m at game size")


# --------------------------------------------------------------------------------------------- 9. key
def _heart_loops(kit, size, band, bevel, neck_r_cm, tol_cm):
    """Outline loops (cm) of the heart loop with a neck at its point, the heart 'size' across (as the kit sizes
    its bows). Unit space as the kit's: the point at (0, 0), the heart growing toward +y."""
    def heart(X, Y):
        h = kit.sd_heart(X, Y, 0.0, 0.0, 0.83)
        return np.maximum(h, -(h + band))

    probe = kit.field_loops(heart, -0.8, 0.8, -0.2, 1.4, 0.0, 0.004, res=220)
    allp = np.vstack(probe)
    lo, hi = allp.min(0), allp.max(0)
    unit = size / max(hi - lo)
    nr = neck_r_cm / unit

    def full(X, Y):
        neck = kit.sd_capsule(X, Y, (0.0, -0.6 * nr), (0.0, 0.16), nr)
        return kit.smin(heart(X, Y), neck, 0.06)

    loops = kit.field_loops(full, lo[0] - 0.05, hi[0] + 0.05, -0.6 * nr - nr - 0.08, hi[1] + 0.05, -bevel / unit,
                            tol_cm / unit, res=300)
    return [lp * unit for lp in loops], unit


def _eye_cover(kit, ctx):
    """Where the face kit's eyes sit on the filled holes: for each eye, how far the fill's edge reaches past the
    eye's sphere (the fill is plate-coloured, so this is only how much of it shows beside the eye)."""
    caps = getattr(ctx, "nugget_eye_caps", [])
    out = {}
    for side in ("L", "R"):
        eye = ctx.parts.get(f"eye.{side}")
        if eye is None or not caps:
            continue
        cen = np.array(kit.K(eye.matrix_world.translation))
        cap = min(caps, key=lambda o: np.linalg.norm(np.array(o["centre_cm"]) - cen))
        rel = cap["points"] - cen
        d = np.linalg.norm(rel, axis=1)
        worst = int(np.argmax(d))
        over = float(d[worst] - kit.EYE_RADIUS_CM)
        out[side] = {"eye_centre_cm": [round(float(x), 2) for x in cen], "hole_centre_cm": cap["centre_cm"],
                     "rim_past_eye_cm": round(over, 3), "where": [round(float(x), 2) for x in rel[worst]]}
    kit.log("nugget eyes over the filled holes: " + "; ".join(
        f"{s} at {o['eye_centre_cm']}, the fill's edge reaches {o['rim_past_eye_cm']:+.2f} cm past the eye (towards "
        f"{o['where']})" for s, o in out.items()))
    ctx.meta.setdefault("nugget", {})["eye_cover"] = out
    return out


def after_parts(kit, ctx):
    _eye_cover(kit, ctx)
    key = ctx.parts.get("key")
    k = ctx.spec.get("key") or {}
    if key is None or k.get("bow") != "heart":
        return
    cfg = (ctx.spec.get("nugget") or {}).get("heart") or {}
    size = float(k.get("size_cm", 7.0))
    thick = float(k.get("thickness_cm", 0.16 * size))
    shank = float(k.get("shank_cm", 2.4))
    rs = float(k.get("shank_radius_cm", 0.5))
    lc = float(k.get("collar_cm", 1.0))
    band = float((k.get("params") or {}).get("band", 0.17))
    mat = k.get("material", "brass")
    bevel = min(0.3 * thick, 0.03 * size)
    loops, unit = _heart_loops(kit, size, band, bevel, float(cfg.get("neck_radius_cm", 0.9 * rs)),
                               float(cfg.get("outline_tolerance_cm", 0.05)))
    v, f = kit.flat_solid(loops, thick, bevel, resolution=int(cfg.get("bevel_resolution", 1)))
    base = lc * 0.35 + shank
    pieces = []
    sv, sf = kit.lathe_pieces(kit.rounded_disc_profile(rs, shank + lc * 0.6, 0.12), int(cfg.get("shank_segments", 12)))
    sv = [(x, y + (shank + lc * 0.6) / 2 - lc * 0.3, z) for x, y, z in sv]
    pieces.append((sv, sf, k.get("shank_material", mat)))
    pieces.append(([(x, y + base - 0.15, z) for x, y, z in v], f, mat))
    tmp = kit.mesh_object("key-nugget-heart", pieces, frame=key.matrix_world.copy(), local=True, smooth_deg=50)
    old = key.data
    key.data = tmp.data
    bpy.data.objects.remove(tmp, do_unlink=True)
    if old.users == 0:
        bpy.data.meshes.remove(old)
    key.data.name = "key"
    collar = ctx.parts.get("key-collar")
    nseg = int(cfg.get("collar_segments", 16))
    if collar is not None and nseg != 16:
        rc = float(k.get("collar_radius_cm", 1.3))
        prof = kit.rounded_disc_profile(rc, lc, min(0.3, lc * 0.4), steps=2)
        cv, cf = kit.lathe_pieces([(r, y) for r, y in prof], nseg)
        cv = [(x, y + lc * 0.15, z) for x, y, z in cv]
        tmp = kit.mesh_object("key-collar-nugget", [(cv, cf, k.get("collar_material", "brass"))],
                              frame=collar.matrix_world.copy(), local=True)
        old = collar.data
        collar.data = tmp.data
        bpy.data.objects.remove(tmp, do_unlink=True)
        if old.users == 0:
            bpy.data.meshes.remove(old)
        collar.data.name = "key-collar"
    allv = np.array(v)
    tris = sum(len(p.vertices) - 2 for p in key.data.polygons)
    kit.log(f"nugget heart key: {np.ptp(allv[:, 0]):.2f} cm across x {np.ptp(allv[:, 1]):.2f} cm tall x "
            f"{np.ptp(allv[:, 2]):.2f} cm thick, band {band}, neck radius {float(cfg.get('neck_radius_cm', 0.9 * rs)):.2f} "
            f"cm; {tris} triangles with the shank")
    ctx.meta.setdefault("nugget", {})["heart_key"] = {"size_cm": size, "band": band, "triangles": tris}
