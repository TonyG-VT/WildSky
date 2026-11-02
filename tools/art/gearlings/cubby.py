"""Cubby (gearling.01): its own steps for tools/art/gearling_kit.py (the kit loads this file; it is not run alone).

after_tripo, on the kept Tripo body and its one texture set:
  1. Rebuilds the front face round both eye sockets and the back face round the old key collar. The shared face
     kit and the kit key replace Tripo's eyes, eyelids and collar, but the holes they leave have rims that are
     not flat (the kit's flat caps over them come out crumpled and one flat colour), and the shell texels round
     them still carry the old lids' brass crescents and the old collar's brass ring. Each region (the caps and
     the shell faces inside an outline round the hole) is replaced by a patch that follows the face's own gentle
     curve (a quadratic fitted to the shell round it), triangulated inside the hole's rim (constrained
     Delaunay), mapped into the same UV island as the shell round it (its UVs continue the island's), and its
     texels repainted with clean verdigris from elsewhere on the shell by Poisson blending: the donor's texture
     detail, matched to the colours along the rim, in base colour, roughness and normal map, so no seam shows.
     Small UV islands of other parts that Tripo's packer set inside those texels (a sliver of the smile, a bit
     of brass) first move, texels and padding with them, to free texels. The patch takes the curve's normals,
     eased into the shell's own along the rim; the rest of the body keeps Tripo's normals exactly.
  2. Material pass on the metal-rough map, by Tripo part (the art director's notes): verdigris shell and the
     smile metal 0 (the bake has about 0.25) with their matte roughness kept; copper corner caps metal 1 with
     satin roughness about 0.38; brass axle bushings metal 1 with roughness about 0.34 and their base colour
     brightened toward the kit's brass, so they match the lids, the key collar and the hubs. Half of the bake's
     roughness variation is kept on the metals (their soft wear).
  3. Paints the new wheels' texels into the atlas rings the removed Tripo wheels used: smooth slate (#62666D, so the
     stone averages about #5A5E63: DC-16 found the art director's #6E737A read as pale grey felt beside the
     reference's dark stone) with soft mottling, faint fine grain and lighter worn edges, no sparkle, made from 3D
     noise at each texel's place on the wheel so it has no seams; and Tripo's own worn brass (the old hub plates'
     texels, which nothing else uses now) for the hub plates and domes, set to metal 1 and satin roughness.
build_wheel: one round stone wheel on the axle: a disc with rounded edges and a brass hub plate with a domed
  boss, mapped onto the texels after_tripo paints, with exact lathe normals. Both wheels share Tripo's material,
  so Cubby keeps one texture set. Faces nothing can see (the disc's face under the plate, the plate's back) are
  left out.
after_parts: checks the wheels are round about their pivots, so they roll true.
CUBBY_DEBUG=DIR (environment) saves the repaint's masks and the atlas before and after into DIR.

Lengths are kit cm (x = Cubby's left, y = up, z = forward) at the design's scale; texel places are pixels of the
1024 px atlas with v up (Blender's pixel rows).
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

# ------------------------------------------------------------------------------------------- face classes
SHELL, COPPER, BRASS, SMILE, CAP, PATCH = 0, 1, 2, 3, 4, 5
PART_CLASS = {"tripo_part_0": SHELL, "tripo_part_19": SMILE, "tripo_part_9": BRASS, "tripo_part_12": BRASS}
for _n in (14, 15, 16, 17, 24, 25, 26, 27):
    PART_CLASS[f"tripo_part_{_n}"] = COPPER

# ------------------------------------------------------------------------------------------ rebuilt regions
# Outline of each region (an ellipse in the face's plane, kit x and y): it holds the old eye or collar hole, the
# old lid's or collar's footprint on the shell texels and a margin; it stays clear of the smile and the caps.
REGIONS = (
    {"name": "eye.L", "side": 1.0, "centre": (7.15, 25.2), "radii": (4.1, 4.4)},
    {"name": "eye.R", "side": 1.0, "centre": (-6.05, 25.2), "radii": (4.1, 4.4)},
    {"name": "collar", "side": -1.0, "centre": (-0.2, 20.4), "radii": (5.6, 5.6)},
)
CAP_MARGIN_CM = 0.8        # shell faces this near a removed part's cap go too (the old part's shading on them)
MARGIN_GROW_CM = 1.0       # ... but only inside the outline grown by this much
SMALL_ISLAND = 40          # a UV island of at most this many faces is a small one set into the face's island
PATCH_GRID_CM = 1.5        # spacing of the patch's inner vertices (the face is nearly flat there)
FIT_RING_CM = 2.6          # shell vertices this far round a region shape its surface

# ------------------------------------------------------------------------------------------- material pass
COPPER_ROUGH, COPPER_RANGE = 0.38, (0.30, 0.48)
BRASS_ROUGH, BRASS_RANGE = 0.34, (0.28, 0.44)
METAL_VARIATION = 0.5      # share of the bake's roughness variation kept on the metals
BRASS_BRIGHTEN = 1.3       # the bushings' baked brass is darker than the kit's brass (#C49A52)
DILATE_PX = 3

# ------------------------------------------------------------------------------------------------ wheels
# Atlas rings of the removed Tripo wheels (centre px; nothing kept uses radii 80-150 px of them) and the old hub
# plates' brass annuli (radii 37-74 px): wheel.L's outer face, its tread and inner face, its hub; then wheel.R's.
WHEEL_ATLAS = {
    "wheel.L": {"face": (161.2, 622.7), "rim": (391.2, 388.9), "hub": (86.9, 953.4)},
    "wheel.R": {"face": (161.2, 165.3), "rim": (615.0, 618.7), "hub": (942.5, 652.1)},
}
FACE_BAND = (83.0, 147.0)      # outer face, from under the hub plate to the edge's rounding
TREAD_BAND = (118.0, 147.0)    # both rounded edges and the tread
INNER_BAND = (84.0, 114.0)     # inner face (its middle is inside the axle bushing)
HUB_FACE_BAND = (41.0, 68.0)   # the hub plate's front, dome foot to rim
HUB_EDGE_BAND = (68.0, 71.5)   # its rounded rim
DOME_AT, DOME_PX = (54.5, 0.0), 13.0   # the boss: a disc of 13 px at radius 54.5 px, angle 0, of the hub annulus
SLATE = "#62666D"         # DC-16: darker, cool slate (the stone reads about #5A5E63 on average)
SLATE_ROUGH = 0.78


# ============================================================================================== helpers
def _images(obj):
    out = {}
    for m in obj.data.materials:
        if m is None or m.get("kit_material") or not m.node_tree:
            continue
        for node in m.node_tree.nodes:
            if node.type != "TEX_IMAGE" or node.image is None:
                continue
            for lk in node.outputs["Color"].links:
                to = lk.to_node
                if to.type == "BSDF_PRINCIPLED" and lk.to_socket.name == "Base Color":
                    out["bc"] = node.image
                elif to.type == "NORMAL_MAP":
                    out["nm"] = node.image
                elif to.type in ("SEPARATE_COLOR", "SEPRGB", "SEPARATE_RGB"):
                    out["mr"] = node.image
    return out


def _check_mr_wiring(kit, obj):
    """The glTF metal-rough map: green feeds roughness, blue feeds metallic."""
    for m in obj.data.materials:
        if m is None or m.get("kit_material") or not m.node_tree:
            continue
        bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            raise kit.SpecError(f"cubby: material {m.name} has no Principled BSDF")
        for sock, want in (("Roughness", "Green"), ("Metallic", "Blue")):
            links = bsdf.inputs[sock].links
            if not links or links[0].from_socket.name not in (want, want[0]):
                raise kit.SpecError(f"cubby: {sock} isn't fed by the metal-rough map's {want} channel")


def _read(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4).astype(np.float64)


def _write(kit, img, arr):
    img.pixels.foreach_set(np.clip(arr, 0.0, 1.0).astype(np.float32).ravel())
    kit._repack_png(img)


def _srgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


def _kit_np(co, cm):
    """Blender coordinates (n, 3) -> kit cm."""
    return np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / cm


def _blender(p, cm):
    return Vector((p[0] * cm, -p[2] * cm, p[1] * cm))


def _blender_dir(n):
    return Vector((n[0], -n[2], n[1]))


def _raster(tris, H, W, pad=0.0, ids=None, out=None):
    """Texels whose centres lie inside each triangle (grown by pad px). tris (N, 3, 2) in px (x right, y up =
    the pixel row). Writes True into a new mask, or ids[i] into out."""
    if out is None:
        out = np.zeros((H, W), dtype=bool)
    for i in range(len(tris)):
        a, b, c = tris[i]
        x0 = max(0, int(math.floor(min(a[0], b[0], c[0]) - pad - 1)))
        x1 = min(W - 1, int(math.ceil(max(a[0], b[0], c[0]) + pad + 1)))
        y0 = max(0, int(math.floor(min(a[1], b[1], c[1]) - pad - 1)))
        y1 = min(H - 1, int(math.ceil(max(a[1], b[1], c[1]) + pad + 1)))
        if x1 < x0 or y1 < y0:
            continue
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d
        l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d
        l3 = 1.0 - l1 - l2
        if pad > 0:
            ha = abs(d) / max(math.hypot(b[0] - c[0], b[1] - c[1]), 1e-9)
            hb = abs(d) / max(math.hypot(c[0] - a[0], c[1] - a[1]), 1e-9)
            hc = abs(d) / max(math.hypot(a[0] - b[0], a[1] - b[1]), 1e-9)
            m = (l1 >= -pad / ha) & (l2 >= -pad / hb) & (l3 >= -pad / hc)
        else:
            m = (l1 >= 0) & (l2 >= 0) & (l3 >= 0)
        if ids is None:
            out[y0:y1 + 1, x0:x1 + 1][m] = True
        else:
            out[y0:y1 + 1, x0:x1 + 1][m] = ids[i]
    return out


def _dilate(mask, n):
    m = mask.copy()
    for _ in range(n):
        g = m.copy()
        g[1:, :] |= m[:-1, :]
        g[:-1, :] |= m[1:, :]
        g[:, 1:] |= m[:, :-1]
        g[:, :-1] |= m[:, 1:]
        m = g
    return m


def _erode(mask, n):
    return ~_dilate(~mask, n)


def _mesh_tris(me, size):
    """Every polygon fanned into triangles: (face index per triangle, UV px (N, 3, 2))."""
    nl = len(me.loops)
    uv = np.empty(nl * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2) * np.array(size, dtype=np.float64)
    fidx, tris = [], []
    for p in me.polygons:
        s, t = p.loop_start, p.loop_total
        for k in range(1, t - 1):
            fidx.append(p.index)
            tris.append((uv[s], uv[s + k], uv[s + k + 1]))
    return np.array(fidx, dtype=np.int64), np.array(tris, dtype=np.float64).reshape(-1, 3, 2)


# ===================================================================================== face classes
def _body_classes(kit, ctx, me):
    """Each body face's class from its Tripo part. The split keeps the body's own faces in the low model's
    order; the caps it adds (one texel each, so no texture area) can sit anywhere among them."""
    src = ctx.spec["source"]
    labmap = src.get("labels") or {}
    unlisted = src.get("unlisted", "body")
    raw = np.asarray(ctx.tripo_raw).astype(str)
    rb = raw[np.array([labmap.get(r, unlisted) == "body" for r in raw])]
    nf = len(me.polygons)
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    area = np.zeros(nf)
    for p in me.polygons:
        s, t = p.loop_start, p.loop_total
        q = uv[s:s + t]
        for k in range(1, t - 1):
            area[p.index] += 0.5 * abs((q[k][0] - q[0][0]) * (q[k + 1][1] - q[0][1]) -
                                       (q[k + 1][0] - q[0][0]) * (q[k][1] - q[0][1]))
    cap = area < 1e-12
    kept = np.nonzero(~cap)[0]
    if len(rb) != len(kept):
        raise kit.SpecError(f"cubby: {len(rb)} low faces are labelled body but the body keeps {len(kept)} "
                            f"textured faces")
    cls = np.full(nf, CAP, dtype=np.int64)
    cls[kept] = [PART_CLASS.get(r, SHELL) for r in rb]
    # check: every kept face lies in its Tripo part's box
    cen = _kit_np(kit.face_centres(ctx.parts["body"]), kit.CM)
    bad = 0
    for i, r in zip(kept, rb):
        lo, hi = ctx.raw_boxes[r]
        if np.any(cen[i] < np.asarray(lo) - 0.02) or np.any(cen[i] > np.asarray(hi) + 0.02):
            bad += 1
    if bad:
        raise kit.SpecError(f"cubby: {bad} body faces lie outside their Tripo part's box; the face order "
                            f"assumption failed")
    return cls


# ================================================================================ rebuilding regions
def _fit_quadratic(P, cx, cy):
    dx, dy = P[:, 0] - cx, P[:, 1] - cy
    A = np.stack([np.ones_like(dx), dx, dy, dx * dx, dx * dy, dy * dy], 1)
    c, *_ = np.linalg.lstsq(A, P[:, 2], rcond=None)
    res = A @ c - P[:, 2]
    return c, res


def _quad_eval(c, cx, cy, x, y):
    dx, dy = x - cx, y - cy
    z = c[0] + c[1] * dx + c[2] * dy + c[3] * dx * dx + c[4] * dx * dy + c[5] * dy * dy
    zx = c[1] + 2 * c[3] * dx + c[4] * dy
    zy = c[2] + c[4] * dx + 2 * c[5] * dy
    return z, zx, zy


def _inside_polygon(px, py, poly):
    """Even-odd test of points (arrays) against a polygon [(x, y), ...]."""
    inside = np.zeros(px.shape, dtype=bool)
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        cond = (y1 > py) != (y2 > py)
        with np.errstate(divide="ignore", invalid="ignore"):
            xint = x1 + (py - y1) * (x2 - x1) / (y2 - y1)
        inside ^= cond & (px < xint)
    return inside


def _seg_distance(px, py, poly):
    d = np.full(px.shape, np.inf)
    n = len(poly)
    for i in range(n):
        ax, ay = poly[i]
        bx, by = poly[(i + 1) % n]
        vx, vy = bx - ax, by - ay
        L2 = vx * vx + vy * vy
        t = np.clip(((px - ax) * vx + (py - ay) * vy) / max(L2, 1e-12), 0.0, 1.0)
        d = np.minimum(d, np.hypot(px - ax - t * vx, py - ay - t * vy))
    return d


def _rebuild_regions(kit, ctx, body, cls):
    """Replace each region's faces with a patch. Returns per-loop normals for the whole new mesh and the
    patches' info."""
    CM = kit.CM
    me = body.data
    if any(abs(body.matrix_world[i][j] - (1.0 if i == j else 0.0)) > 1e-9 for i in range(4) for j in range(4)):
        raise kit.SpecError("cubby: the body is expected untransformed after the split")
    # Tripo's normals, keyed by corner (vertex place, the face's vertex places), to give back after the edit
    nl = len(me.loops)
    cn = np.empty(nl * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    loops_v = np.empty(nl, dtype=np.int64)
    me.loops.foreach_get("vertex_index", loops_v)
    orig_n = {}
    for p in me.polygons:
        vs = [tuple(co[loops_v[li]]) for li in range(p.loop_start, p.loop_start + p.loop_total)]
        fk = tuple(sorted(vs))
        for k, li in enumerate(range(p.loop_start, p.loop_start + p.loop_total)):
            orig_n[(vs[k], fk)] = tuple(cn[li])

    bm = bmesh.new()
    bm.from_mesh(me)
    uvl = bm.loops.layers.uv.active
    cl = bm.faces.layers.int.new("cubby_class")
    pl = bm.faces.layers.int.new("cubby_patch")
    il = bm.faces.layers.int.new("cubby_island")
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        f[cl] = int(cls[f.index])
        f[pl] = 0
    # UV islands: Tripo's mesh is split along its UV seams, so faces that share a vertex share an island
    parent = list(range(len(bm.faces)))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for v in bm.verts:
        fs = [f.index for f in v.link_faces]
        for f2 in fs[1:]:
            ra, rb = find(fs[0]), find(f2)
            if ra != rb:
                parent[ra] = rb
    isl_size = {}
    for f in bm.faces:
        r = find(f.index)
        f[il] = r
        isl_size[r] = isl_size.get(r, 0) + 1

    def kit_of(v):
        return np.array((v.x / CM, v.z / CM, -v.y / CM))

    def kit_n(n):
        return np.array((n.x, n.z, -n.y))

    patches = []
    patch_normals = {}      # (vertex place, face vertex places) -> normal, for the patch's corners
    for ri, reg in enumerate(REGIONS, start=1):
        side = reg["side"]
        cx, cy = reg["centre"]
        ax, ay = reg["radii"]

        def in_ellipse(x, y, grow=0.0):
            return ((x - cx) / (ax + grow)) ** 2 + ((y - cy) / (ay + grow)) ** 2 <= 1.0

        bm.faces.ensure_lookup_table()
        # the region's own UV island: the one most of the shell faces inside its outline belong to
        votes = {}
        for f in bm.faces:
            c = kit_of(f.calc_center_median())
            if f[cl] == SHELL and c[2] * side > 8.0 and in_ellipse(c[0], c[1]):
                votes[f[il]] = votes.get(f[il], 0) + 1
        main = max(votes, key=votes.get)

        def ours(f):
            """A face of the region's island, or of a small island set into it."""
            return f[il] == main or isl_size.get(f[il], 1 << 30) <= SMALL_ISLAND

        caps, sel = [], set()
        for f in bm.faces:
            c = kit_of(f.calc_center_median())
            if c[2] * side < 8.0:
                continue
            if f[cl] == CAP and in_ellipse(c[0], c[1], 1.5):
                caps.append(f)
                sel.add(f)
            elif (f[cl] == SHELL and ours(f) and kit_n(f.normal)[2] * side > 0.5 and c[2] * side > 10.0
                  and in_ellipse(c[0], c[1])):
                sel.add(f)
        if not caps:
            ctx.problems.warn(f"cubby: no caps found for region {reg['name']}")
        cap_pts = np.array([kit_of(v.co) for f in caps for v in f.verts]) if caps else np.zeros((0, 3))
        if len(cap_pts):
            for f in bm.faces:
                if f in sel or f[cl] != SHELL or not ours(f) or kit_n(f.normal)[2] * side < 0.3:
                    continue
                vp = np.array([kit_of(v.co) for v in f.verts])
                if vp[:, 2].mean() * side < 8.0 or not in_ellipse(vp[:, 0].mean(), vp[:, 1].mean(), MARGIN_GROW_CM):
                    continue
                d = np.min(np.linalg.norm(vp[:, None, :] - cap_pts[None, :, :], axis=2))
                if d < CAP_MARGIN_CM:
                    sel.add(f)
        # small islands: all of one or none of it, so the hole's rim runs through the region's own island
        small = {}
        for f in bm.faces:
            if f[il] != main and isl_size.get(f[il], 1 << 30) <= SMALL_ISLAND:
                small.setdefault(f[il], []).append(f)
        for r, fs in small.items():
            if all(f[cl] == CAP for f in fs) or not any(f in sel for f in fs) or all(f in sel for f in fs):
                continue
            cs = np.array([kit_of(f.calc_center_median()) for f in fs])
            whole = (all(f[cl] in (SHELL, CAP) for f in fs) and np.all(cs[:, 2] * side > 8.0)
                     and all(in_ellipse(c[0], c[1], MARGIN_GROW_CM) for c in cs))
            for f in fs:
                if whole:
                    sel.add(f)
                elif f[cl] != CAP:
                    sel.discard(f)
        # never take a face of another part: refuse a region that would
        for f in sel:
            if f[cl] not in (SHELL, CAP):
                raise kit.SpecError(f"cubby: region {reg['name']} takes a face of class {f[cl]}")
        sel_list = list(sel)
        xs = np.array([kit_of(v.co) for f in sel_list for v in f.verts])
        bb_lo, bb_hi = xs.min(0) - 0.5, xs.max(0) + 0.5
        removed = len(sel_list)
        bmesh.ops.delete(bm, geom=sel_list, context="FACES")
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context="VERTS")

        # the hole's rim: boundary edges with no twin at the same place, inside the region's box
        def vkey(v):
            return (round(v.co.x / 1e-6), round(v.co.y / 1e-6), round(v.co.z / 1e-6))

        def rims():
            bnd = [e for e in bm.edges if e.is_boundary]
            count = {}
            for e in bnd:
                k = frozenset((vkey(e.verts[0]), vkey(e.verts[1])))
                count[k] = count.get(k, 0) + 1
            nxt, info = {}, {}
            for e in bnd:
                k = frozenset((vkey(e.verts[0]), vkey(e.verts[1])))
                if count[k] != 1:
                    continue
                m = kit_of((e.verts[0].co + e.verts[1].co) * 0.5)
                if np.any(m < bb_lo) or np.any(m > bb_hi):
                    continue
                f = e.link_faces[0]
                lp = next(l for l in f.loops if l.edge == e)
                a, b = lp.vert, lp.link_loop_next.vert
                ka, kb = vkey(a), vkey(b)
                nxt.setdefault(ka, []).append(kb)
                info.setdefault(ka, (a, tuple(lp[uvl].uv), f))
                info.setdefault(kb, (b, tuple(lp.link_loop_next[uvl].uv), f))
            loops = []
            seen = set()
            for start in list(nxt):
                if start in seen:
                    continue
                loop = [start]
                seen.add(start)
                k = start
                ok = True
                while True:
                    outs = nxt.get(k, [])
                    if len(outs) != 1:
                        ok = False
                        break
                    k = outs[0]
                    if k == start:
                        break
                    if k in seen:
                        ok = False
                        break
                    loop.append(k)
                    seen.add(k)
                if ok and len(loop) >= 3:
                    loops.append(loop)
            return loops, info, nxt, seen

        loops, info, nxt, seen = rims()
        for _ in range(3):
            if len(loops) < 2:
                break
            # faces left inside the outer rim (islands the outline missed): take them too, if they are shell
            def span(lp_):
                pp = np.array([kit_of(info[k][0].co) for k in lp_])
                return np.prod(pp.max(0)[:2] - pp.min(0)[:2])
            outer = max(loops, key=span)
            opoly = [tuple(kit_of(info[k][0].co)[:2]) for k in outer]
            inner = []
            for f in bm.faces:
                c = kit_of(f.calc_center_median())
                if c[2] * side < 8.0 or not _inside_polygon(np.array([c[0]]), np.array([c[1]]), opoly)[0]:
                    continue
                if f[cl] not in (SHELL, CAP):
                    raise kit.SpecError(f"cubby: region {reg['name']} encloses a face of class {f[cl]} at "
                                        f"{np.round(c, 2).tolist()}")
                inner.append(f)
            if not inner:
                break
            removed += len(inner)
            bmesh.ops.delete(bm, geom=inner, context="FACES")
            loose = [v for v in bm.verts if not v.link_faces]
            if loose:
                bmesh.ops.delete(bm, geom=loose, context="VERTS")
            kit.log(f"cubby: region {reg['name']}: also took {len(inner)} faces left inside its rim")
            loops, info, nxt, seen = rims()
        if len(loops) != 1:
            desc = []
            for lp_ in loops:
                pp = np.array([kit_of(info[k][0].co) for k in lp_])
                desc.append(f"{len(lp_)} vertices from {np.round(pp.min(0), 2).tolist()} to "
                            f"{np.round(pp.max(0), 2).tolist()}")
            raise kit.SpecError(f"cubby: region {reg['name']} leaves {len(loops)} rims (want one): "
                                + "; ".join(desc) + f"; {len(nxt)} rim keys, {len(seen)} walked")
        loop = loops[0]
        P_b = np.array([kit_of(info[k][0].co) for k in loop])
        poly = [(p[0], p[1]) for p in P_b]
        area = 0.5 * sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1]
                         for i in range(len(poly)))
        if area < 0:
            loop = loop[::-1]
            P_b = P_b[::-1]
            poly = poly[::-1]
        # every copy of each rim vertex (the mesh is split along its UV seams)
        rim_keys = set(loop)
        copies = {}
        for v in bm.verts:
            if v.link_faces:
                k = vkey(v)
                if k in rim_keys:
                    copies.setdefault(k, []).append(v)
        # the face's curve, from the shell round the region (and the rim)
        ring = []
        uvfit = []
        for f in bm.faces:
            if f[cl] != SHELL or f[il] != main or kit_n(f.normal)[2] * side < 0.9:
                continue
            vp = np.array([kit_of(v.co) for v in f.verts])
            if vp[:, 2].mean() * side < 8.0:
                continue
            dmin = _seg_distance(vp[:, 0], vp[:, 1], poly).min()
            if dmin > FIT_RING_CM:
                continue
            ring.extend(vp.tolist())
            for l in f.loops:
                uvfit.append((*kit_of(l.vert.co)[:2], *l[uvl].uv))
        ring = np.array(ring + P_b.tolist())
        c, res = _fit_quadratic(ring, cx, cy)
        zb, _, _ = _quad_eval(c, cx, cy, P_b[:, 0], P_b[:, 1])
        rim_dev = np.abs(zb - P_b[:, 2])
        # inner vertices on a grid, clear of the rim
        gx = np.arange(cx - ax - 1.0, cx + ax + 1.0, PATCH_GRID_CM)
        gy = np.arange(cy - ay - 1.0, cy + ay + 1.0, PATCH_GRID_CM * math.sqrt(3) / 2)
        pts = []
        for j, y in enumerate(gy):
            off = PATCH_GRID_CM / 2 if j % 2 else 0.0
            for x in gx:
                pts.append((x + off, y))
        pts = np.array(pts)
        keep = _inside_polygon(pts[:, 0], pts[:, 1], poly)
        keep &= _seg_distance(pts[:, 0], pts[:, 1], poly) > 0.45 * PATCH_GRID_CM
        pts = pts[keep]
        nb = len(poly)
        verts2 = [Vector(p) for p in poly] + [Vector(tuple(p)) for p in pts]
        vo, eo, fo, ov, oe, of_ = delaunay_2d_cdt(verts2, [], [list(range(nb))], 1, 1e-6, True)
        # UVs: the island's affine map near the region (fitted robustly), corrected to the rim's own UVs
        U = np.array(uvfit)
        A = np.stack([U[:, 0], U[:, 1], np.ones(len(U))], 1)
        keep_fit = np.ones(len(U), dtype=bool)
        for _ in range(5):
            M, *_ = np.linalg.lstsq(A[keep_fit], U[keep_fit, 2:4], rcond=None)
            err = np.linalg.norm(A @ M - U[:, 2:4], axis=1) * 1024
            new_keep = err < max(6.0, 4.0 * float(np.median(err)))
            if (new_keep == keep_fit).all():
                break
            keep_fit = new_keep
        fit_err_px = float(np.median(err[keep_fit]))
        pred_b = np.stack([P_b[:, 0], P_b[:, 1], np.ones(nb)], 1) @ M
        # each rim vertex: its copy and UV in the region's island (where the rim meets a small island of its
        # own, the island's map carries on there)
        rim_v, uv_b, seam = [], [], 0
        for i, k in enumerate(loop):
            best, best_d = None, None
            for v in copies[k]:
                for l in v.link_loops:
                    if l.face[il] != main:
                        continue
                    d = float(np.linalg.norm(np.array(l[uvl].uv) - pred_b[i])) * 1024
                    if best_d is None or d < best_d:
                        best, best_d = (v, tuple(l[uvl].uv)), d
            if best is None or best_d > 12.0:
                seam += 1
                rim_v.append(copies[k][0])
                uv_b.append(tuple(pred_b[i]))
            else:
                rim_v.append(best[0])
                uv_b.append(best[1])
        uv_b = np.array(uv_b)
        res_uv = uv_b - pred_b
        uv_res_px = float(np.abs(res_uv).max() * 1024)

        # normals along the rim: the shell's own (Tripo's) at each rim vertex, over all its copies
        n_b = []
        for i, k in enumerate(loop):
            ns = []
            for v in copies[k]:
                for f in v.link_faces:
                    fk = tuple(sorted(tuple(x.co) for x in f.verts))
                    n = orig_n.get((tuple(v.co), fk))
                    if n is not None:
                        ns.append(n)
            if ns:
                n = np.mean(np.array(ns), 0)
                n_b.append(kit_n(Vector(n / max(np.linalg.norm(n), 1e-9))))
            else:
                n_b.append(kit_n(rim_v[i].normal))
        n_b = np.array(n_b)
        _, zxb, zyb = _quad_eval(c, cx, cy, P_b[:, 0], P_b[:, 1])
        nfit_b = np.stack([-zxb * side, -zyb * side, np.full(nb, side)], 1)
        nfit_b /= np.linalg.norm(nfit_b, axis=1, keepdims=True)
        dn_b = n_b - nfit_b

        new_v = {}
        made = []
        for tri in fo:
            ids = []
            for oi in tri:
                src = ov[oi]
                if not src:
                    raise kit.SpecError(f"cubby: region {reg['name']}: the triangulation made a new vertex")
                ids.append(src[0])
            if len(set(ids)) < 3:
                continue
            P3 = []
            for i in ids:
                if i < nb:
                    P3.append(P_b[i])
                else:
                    x, y = pts[i - nb]
                    z, _, _ = _quad_eval(c, cx, cy, x, y)
                    P3.append(np.array((x, y, z)))
            nrm = np.cross(P3[1] - P3[0], P3[2] - P3[0])
            if nrm[2] * side < 0:
                ids = ids[::-1]
            bv = []
            for i in ids:
                if i < nb:
                    bv.append(rim_v[i])
                else:
                    if i not in new_v:
                        x, y = pts[i - nb]
                        z, _, _ = _quad_eval(c, cx, cy, x, y)
                        new_v[i] = bm.verts.new(_blender((x, y, z), CM))
                    bv.append(new_v[i])
            try:
                f = bm.faces.new(bv)
            except ValueError:
                continue
            f.smooth = True
            f.material_index = 0
            f[cl] = SHELL
            f[pl] = ri
            f[il] = -ri
            made.append((f, ids))
        bm.verts.index_update()
        # UVs and normals of the patch's corners
        for f, ids in made:
            fk = tuple(sorted(tuple(v.co) for v in f.verts))
            for l, i in zip(f.loops, ids):
                if i < nb:
                    l[uvl].uv = uv_b[i]
                    n = n_b[i]
                else:
                    x, y = pts[i - nb]
                    d2 = (P_b[:, 0] - x) ** 2 + (P_b[:, 1] - y) ** 2
                    w = 1.0 / (d2 + 0.01)
                    w /= w.sum()
                    uv = np.array((x, y, 1.0)) @ M + w @ res_uv
                    l[uvl].uv = (float(uv[0]), float(uv[1]))
                    _, zx, zy = _quad_eval(c, cx, cy, x, y)
                    nf_ = np.array((-zx * side, -zy * side, side))
                    nf_ /= np.linalg.norm(nf_)
                    fall = math.exp(-(math.sqrt(d2.min()) / 1.2) ** 2)
                    n = nf_ + fall * (w @ dn_b)
                    n /= np.linalg.norm(n)
                patch_normals[(tuple(l.vert.co), fk)] = tuple(_blender_dir(n))
        info_out = {"name": reg["name"], "faces": len(made), "rim_vertices": nb, "inner_vertices": len(new_v),
                    "removed_faces": removed, "caps": len(caps),
                    "fit_rms_cm": float(np.sqrt(np.mean(res ** 2))), "rim_off_curve_max_cm": float(rim_dev.max()),
                    "uv_correction_max_px": uv_res_px, "uv_map_fit_px": fit_err_px, "rim_vertices_off_island": seam}
        kit.log(f"cubby: rebuilt {reg['name']}: removed {removed} faces ({len(caps)} caps), patch "
                f"{len(made)} triangles on {nb} rim and {len(new_v)} inner vertices; the face's curve fits the "
                f"shell to {info_out['fit_rms_cm']:.3f} cm rms (rim off it at most {rim_dev.max():.2f} cm); the "
                f"island's map fits to {fit_err_px:.2f} px and is corrected to the rim by at most {uv_res_px:.1f} px; "
                f"{seam} rim vertices have no corner in the island")
        patches.append(info_out)

    bm.to_mesh(me)
    bm.free()
    me.update()
    # normals: Tripo's on every kept corner, the patches' own on theirs
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    nl = len(me.loops)
    loops_v = np.empty(nl, dtype=np.int64)
    me.loops.foreach_get("vertex_index", loops_v)
    normals = [None] * nl
    missing = 0
    for p in me.polygons:
        vs = [tuple(co[loops_v[li]]) for li in range(p.loop_start, p.loop_start + p.loop_total)]
        fk = tuple(sorted(vs))
        for k, li in enumerate(range(p.loop_start, p.loop_start + p.loop_total)):
            n = orig_n.get((vs[k], fk)) or patch_normals.get((vs[k], fk))
            if n is None:
                missing += 1
                n = tuple(p.normal)
            normals[li] = n
    if missing:
        ctx.problems.warn(f"cubby: {missing} body corners kept no normal through the rebuild")
    me.normals_split_custom_set(normals)
    me.update()
    return patches


# ========================================================================================= texture work
def _poisson(target, donor, omega, known, iters=1500, tol=1e-6):
    """Seamless clone: lap(f) = lap(donor) inside omega, f = target on known texels next to it (other
    neighbours are left free). target and donor are (H, W, C) arrays on the same pixel grid."""
    H, W = omega.shape
    ys, xs = np.nonzero(omega)
    N = len(ys)
    if N == 0:
        return 0
    C = target.shape[2]
    index = -np.ones((H, W), dtype=np.int64)
    index[ys, xs] = np.arange(N)
    diag = np.zeros(N)
    rhs = np.zeros((N, C))
    links = []
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        qy, qx = ys + dy, xs + dx
        inb = (qy >= 0) & (qy < H) & (qx >= 0) & (qx < W)
        qy, qx = np.clip(qy, 0, H - 1), np.clip(qx, 0, W - 1)
        in_om = inb & omega[qy, qx]
        is_kn = inb & ~in_om & known[qy, qx]
        valid = in_om | is_kn
        diag += valid
        g = donor[ys, xs] - donor[qy, qx]
        rhs += np.where(valid[:, None], g, 0.0)
        rhs += np.where(is_kn[:, None], target[qy, qx], 0.0)
        rows = np.nonzero(in_om)[0]
        links.append((rows, index[qy[rows], qx[rows]]))
    eps = 1e-3
    diag = diag + eps
    rhs += eps * donor[ys, xs]

    def A(x):
        y = diag[:, None] * x
        for rows, cols in links:
            y[rows] -= x[cols]
        return y

    x = donor[ys, xs].copy()
    r = rhs - A(x)
    p = r.copy()
    rs = (r * r).sum(0)
    it = 0
    for it in range(iters):
        Ap = A(p)
        alpha = rs / np.maximum((p * Ap).sum(0), 1e-30)
        x += alpha * p
        r -= alpha * Ap
        rs_new = (r * r).sum(0)
        if math.sqrt(rs_new.max() / N) < tol:
            break
        p = r + (rs_new / np.maximum(rs, 1e-30)) * p
        rs = rs_new
    target[ys, xs] = x
    return it + 1


def _corr(A, K):
    """Correlation of an image A (H, W) with a kernel K (h, w): C[y, x] = sum of K[i, j] A[y + i, x + j], for the
    offsets that keep K inside A."""
    H, W = A.shape
    h, w = K.shape
    Kp = np.zeros((H, W))
    Kp[:h, :w] = K
    C = np.fft.irfft2(np.fft.rfft2(A) * np.conj(np.fft.rfft2(Kp)), s=(H, W))
    return C[:H - h + 1, :W - w + 1]


def _find_donor(bad, om, rgb, ring_mean, ring_std, taken):
    """Where to copy a patch's texels from: the offset (dy, dx) that puts the patch's own shape (and the texels
    round it) on clean shell texels whose colour is nearest the rim's. None if there is no such place."""
    H, W = om.shape
    ys, xs = np.nonzero(om)
    y0, y1 = max(int(ys.min()) - 1, 0), min(int(ys.max()) + 2, H)
    x0, x1 = max(int(xs.min()) - 1, 0), min(int(xs.max()) + 2, W)
    K = _dilate(om, 1)[y0:y1, x0:x1].astype(np.float64)
    n = K.sum()
    nbad = _corr((bad | taken).astype(np.float64), K)
    ok = nbad < 0.5
    if not ok.any():
        return None
    score = np.zeros(ok.shape)
    for ch in range(3):
        m = _corr(rgb[..., ch], K) / n
        sq = _corr(rgb[..., ch] ** 2, K) / n
        sd = np.sqrt(np.maximum(sq - m * m, 0.0))
        score += (m - ring_mean[ch]) ** 2 + 0.5 * (sd - ring_std[ch]) ** 2
    score[~ok] = np.inf
    ty, tx = np.unravel_index(np.argmin(score), score.shape)
    return int(ty) - y0, int(tx) - x0, float(score[ty, tx])


def _wheel_texels(ctx, H, W):
    """Texels the new wheels will be painted on (with a margin)."""
    yy, xx = np.mgrid[0:H, 0:W]
    out = np.zeros((H, W), dtype=bool)
    for name, lay in WHEEL_ATLAS.items():
        part = ctx.spec["parts"].get(name)
        if not part or part.get("build") != "build_wheel":
            continue
        for key, lo, hi in (("face", FACE_BAND[0] - 5, FACE_BAND[1] + 5),
                            ("rim", INNER_BAND[0] - 5, TREAD_BAND[1] + 5),
                            ("hub", HUB_FACE_BAND[0] - 6, HUB_EDGE_BAND[1] + 4)):
            cx, cy = lay[key]
            rho = np.hypot(xx + 0.5 - cx, yy + 0.5 - cy)
            out |= (rho >= lo) & (rho <= hi)
    return out


def _mesh_islands(me):
    """Each face's UV island: faces that share a vertex (the mesh is split along its UV seams)."""
    nf = len(me.polygons)
    parent = list(range(nf))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    loops_v = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", loops_v)
    first = {}
    for p in me.polygons:
        for li in range(p.loop_start, p.loop_start + p.loop_total):
            v = int(loops_v[li])
            if v in first:
                ra, rb = find(p.index), find(first[v])
                if ra != rb:
                    parent[ra] = rb
            else:
                first[v] = p.index
    return np.array([find(i) for i in range(nf)], dtype=np.int64)


def _relocate_guests(kit, ctx, me, patch_face, bc, mr, nm):
    """Tripo's packer set small UV islands of other parts (a sliver of the smile, a bit of brass) inside the face's
    island where the old eyes and collar were, so they lie under the patches' texels. Move each such island, its
    texels and the padding round them, to free texels; then each patch has texels of its own."""
    H, W = bc.shape[:2]
    isl = _mesh_islands(me)
    fidx, tris = _mesh_tris(me, (W, H))
    e1, e2 = tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0]
    area = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) * 0.5
    pt = patch_face[fidx]
    kept = (pt == 0) & (area > 1e-6)

    def under_patches():
        facemap = np.full((H, W), -1, dtype=np.int64)
        _raster(tris[kept], H, W, pad=0.0, ids=fidx[kept], out=facemap)
        found = {}
        for ri, reg in enumerate(REGIONS, start=1):
            mine = pt == ri
            if not mine.any():
                continue
            home = set(isl[fidx[mine]].tolist())
            cover = _raster(tris[mine], H, W, pad=1.5)
            hit = facemap[cover]
            hit = hit[hit >= 0]
            for g in set(isl[hit].tolist()) - home:
                found.setdefault(g, []).append(reg["name"])
        return found, facemap

    guests, facemap = under_patches()
    if not guests:
        return []
    used = _dilate(facemap >= 0, 3) | _wheel_texels(ctx, H, W)
    for ri in range(1, len(REGIONS) + 1):
        if (pt == ri).any():
            used |= _raster(tris[pt == ri], H, W, pad=4.0)
    used[:3, :] = used[-3:, :] = True
    used[:, :3] = used[:, -3:] = True
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    moved = []
    for g, regs in sorted(guests.items()):
        gt = (isl[fidx] == g) & (area > 1e-6)
        foot = _raster(tris[gt], H, W, pad=3.0)
        ys, xs = np.nonzero(foot)
        y0, y1, x0, x1 = int(ys.min()), int(ys.max()) + 1, int(xs.min()), int(xs.max()) + 1
        K = foot[y0:y1, x0:x1].astype(np.float64)
        ok = _corr(used.astype(np.float64), K) < 0.5
        if not ok.any():
            ctx.problems.error(f"cubby: no free texels for the island under patch {regs[0]}")
            continue
        ty, tx = np.nonzero(ok)
        k = int(np.argmin((ty - y0) ** 2 + (tx - x0) ** 2))
        dy, dx = int(ty[k]) - y0, int(tx[k]) - x0
        for arr in (bc, mr, nm):
            arr[ys + dy, xs + dx] = arr[ys, xs]
        faces = np.unique(fidx[isl[fidx] == g])
        for f in faces:
            p = me.polygons[int(f)]
            uv[p.loop_start:p.loop_start + p.loop_total] += (dx / W, dy / H)
        dst = np.zeros((H, W), dtype=bool)
        dst[ys + dy, xs + dx] = True
        used |= _dilate(dst, 3)
        moved.append({"faces": int(len(faces)), "under": regs, "texels": int(foot.sum()), "moved_px": [dx, dy]})
        kit.log(f"cubby: moved a UV island of {len(faces)} faces from under patch {', '.join(regs)} by "
                f"({dx:+d}, {dy:+d}) px, {int(foot.sum())} texels with its padding")
    me.uv_layers.active.data.foreach_set("uv", uv.ravel())
    me.update()
    # check: no kept island of another part is left under a patch
    fidx, tris = _mesh_tris(me, (W, H))
    left, _ = under_patches()
    if left:
        ctx.problems.error(f"cubby: {len(left)} UV islands still lie under the patches")
    return moved


def _repaint_patches(kit, ctx, me, cls_face, patch_face, bc, mr, nm):
    """Poisson-repaint each patch's texels from a clean donor window of verdigris shell."""
    H, W = bc.shape[:2]
    fidx, tris = _mesh_tris(me, (W, H))
    patch_of_tri = patch_face[fidx]
    cls_of_tri = cls_face[fidx]
    kept = patch_of_tri == 0
    known = _raster(tris[kept], H, W, pad=0.0)
    known_shell = _raster(tris[kept & (cls_of_tri == SHELL)], H, W, pad=0.0)
    omegas = []
    for ri, reg in enumerate(REGIONS, start=1):
        cover = _raster(tris[patch_of_tri == ri], H, W, pad=1.5)
        omegas.append(cover & ~known)
    om_all = np.zeros((H, W), dtype=bool)
    for o in omegas:
        om_all |= o
    # clean donor texels: shell texels away from other parts, island edges, the patches and odd colours
    rgb = bc[..., :3]
    before = rgb.copy()
    sh = rgb[known_shell]
    lum = rgb.mean(-1)
    med_l = float(np.median(sh.mean(-1)))
    mad_l = float(np.median(np.abs(sh.mean(-1) - med_l))) * 1.4826
    odd = (lum < med_l - 6.0 * mad_l) | (lum > med_l + 6.0 * mad_l) | (rgb[..., 0] > rgb[..., 1] + 0.06)
    clean = _erode(known_shell, 3) & ~_dilate(om_all, 6) & ~_dilate(odd & known_shell, 2)
    bad = ~clean
    taken = {}
    nm_xy = nm[..., :2] * 2.0 - 1.0
    out = []
    for ri, (reg, om) in enumerate(zip(REGIONS, omegas), start=1):
        if not om.any():
            ctx.problems.error(f"cubby: patch {reg['name']} covers no texels")
            continue
        rim = _dilate(om, 2) & ~om & known_shell
        ring_mean, ring_std = rgb[rim].mean(0), rgb[rim].std(0)
        # patches on the same face of Cubby (seen together) take different donors; front and back may share
        tk = taken.setdefault(reg["side"], np.zeros((H, W), dtype=bool))
        found = _find_donor(bad, om, rgb, ring_mean, ring_std, tk)
        if found is None:
            ctx.problems.error(f"cubby: no clean donor place for patch {reg['name']} ({int(om.sum())} texels)")
            continue
        oy, ox, score = found
        foot = _dilate(om, 4)
        tk |= np.roll(np.roll(foot, oy, axis=0), ox, axis=1)
        bad |= foot        # no later donor from this patch's place

        def shifted(a):
            return np.roll(np.roll(a, -oy, axis=0), -ox, axis=1)

        # the rim: shell texels only (copper, smile and island edges are left free)
        it1 = _poisson(rgb, shifted(rgb), om, known_shell)
        mr_rg = mr[..., :2].copy()
        it2 = _poisson(mr_rg, shifted(mr_rg), om, known_shell)
        mr[..., :2] = mr_rg
        xy = nm_xy.copy()
        it3 = _poisson(xy, shifted(xy), om, known_shell)
        nm_xy[om] = xy[om]
        out.append({"name": reg["name"], "texels": int(om.sum()), "donor_offset_px": [ox, oy],
                    "colour_score": score, "cg_iterations": [it1, it2, it3]})
        kit.log(f"cubby: repainted patch {reg['name']}: {int(om.sum())} texels from clean shell {ox:+d}, {oy:+d} px "
                f"away (colour score {score:.5f}; CG {it1}/{it2}/{it3} iterations)")
    dbg = os.environ.get("CUBBY_DEBUG")
    if dbg:
        os.makedirs(dbg, exist_ok=True)
        m = np.zeros((H, W, 3))
        m[..., 1] = clean * 0.8
        m[..., 2] = known_shell * 0.35
        m[om_all] = (1.0, 0.1, 0.1)
        for tk in taken.values():
            m[tk & ~om_all] = (1.0, 0.2, 1.0)
        kit.save_png(m[::-1], os.path.join(dbg, "masks.png"))
        kit.save_png(np.concatenate([before, rgb], 1)[::-1], os.path.join(dbg, "repaint.png"))
    bc[..., :3] = np.clip(rgb, 0, 1)
    xy = np.clip(nm_xy, -1, 1)
    z = np.sqrt(np.clip(1.0 - (xy ** 2).sum(-1), 0.0, 1.0))
    nm[..., 0] = xy[..., 0] * 0.5 + 0.5
    nm[..., 1] = xy[..., 1] * 0.5 + 0.5
    nm[..., 2] = z * 0.5 + 0.5
    return out, known


def _material_pass(kit, ctx, me, cls_face, bc, mr):
    H, W = bc.shape[:2]
    fidx, tris = _mesh_tris(me, (W, H))
    cf = cls_face[fidx].copy()
    cf[cf == PATCH] = SHELL
    keep = cf != CAP
    cmap = np.zeros((H, W), dtype=np.int64)
    _raster(tris[keep], H, W, pad=0.0, ids=cf[keep] + 1, out=cmap)
    cmap -= 1                  # -1: no face
    # grow every class a few texels into unused texels (filtering at the islands' edges)
    for _ in range(DILATE_PX):
        grown = cmap.copy()
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            sh = np.roll(np.roll(cmap, dy, 0), dx, 1)
            fill = (grown < 0) & (sh >= 0)
            grown[fill] = sh[fill]
        cmap = grown
    rough, metal = mr[..., 1], mr[..., 2]
    stats = {}
    for c, name in ((SHELL, "shell"), (SMILE, "smile"), (COPPER, "copper"), (BRASS, "brass")):
        m = cmap == c
        if not m.any():
            continue
        r0, m0 = float(np.median(rough[m])), float(metal[m].mean())
        if c in (SHELL, SMILE):
            metal[m] = 0.0
        elif c == COPPER:
            rough[m] = np.clip(COPPER_ROUGH + METAL_VARIATION * (rough[m] - r0), *COPPER_RANGE)
            metal[m] = 1.0
        else:
            rough[m] = np.clip(BRASS_ROUGH + METAL_VARIATION * (rough[m] - r0), *BRASS_RANGE)
            metal[m] = 1.0
            bc[m, :3] = np.clip(bc[m, :3] * BRASS_BRIGHTEN, 0, 1)
        stats[name] = {"texels": int(m.sum()), "metal": [round(m0, 3), float(metal[m].mean())],
                       "roughness": [round(r0, 3), round(float(np.median(rough[m])), 3)]}
    kit.log("cubby: material pass " + "; ".join(f"{k} metal {v['metal'][0]:.2f} -> {v['metal'][1]:.0f}, roughness "
                                                f"{v['roughness'][0]:.2f} -> {v['roughness'][1]:.2f}"
                                                for k, v in stats.items()))
    return stats


# ---------------------------------------------------------------------------------------------- noise
_ROT = None


def _rot():
    global _ROT
    if _ROT is None:
        a, b, c = 0.61, 1.13, 0.37
        Rx = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
        Ry = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
        Rz = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
        _ROT = Rz @ Ry @ Rx
    return _ROT


def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.uint64) * np.uint64(0x9E3779B1)) ^ (iy.astype(np.uint64) * np.uint64(0x85EBCA77)) ^ \
        (iz.astype(np.uint64) * np.uint64(0xC2B2AE3D)) ^ (np.uint64(seed) * np.uint64(0x27D4EB2F))
    h ^= h >> np.uint64(15)
    h *= np.uint64(0x2C1B3C6D)
    h ^= h >> np.uint64(12)
    h *= np.uint64(0x297A2D39)
    h ^= h >> np.uint64(15)
    return (h & np.uint64(0xFFFFFF)).astype(np.float64) / float(0xFFFFFF)


def _vnoise(P, seed):
    Pf = np.floor(P)
    f = P - Pf
    i = Pf.astype(np.int64)
    w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0)
    out = np.zeros(len(P))
    for dx in (0, 1):
        wx = w[:, 0] if dx else 1.0 - w[:, 0]
        for dy in (0, 1):
            wy = w[:, 1] if dy else 1.0 - w[:, 1]
            for dz in (0, 1):
                wz = w[:, 2] if dz else 1.0 - w[:, 2]
                out += wx * wy * wz * _hash(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed)
    return out * 2.0 - 1.0


def _fbm(P, octaves, seed):
    total = np.zeros(len(P))
    amp, norm = 1.0, 0.0
    Q = P
    R = _rot()
    for o in range(octaves):
        total += amp * _vnoise(Q, seed + 101 * o)
        norm += amp
        Q = (Q @ R.T) * 2.0
        amp *= 0.5
    return total / norm


def _slate(P, wear, seed):
    """Slate at kit points P (cm): (sRGB colour (n, 3), roughness (n,), height (n,))."""
    M = _fbm(P / 6.5, 3, seed)
    m = _fbm(P / 1.7, 3, seed + 7)
    g = _vnoise(P / 0.3, seed + 13)
    hue = _fbm(P / 9.0 + 17.3, 2, seed + 19)
    lum = 1.0 + 0.10 * M + 0.045 * m + 0.022 * g + 0.075 * wear
    col = _srgb(SLATE)[None, :] * lum[:, None]
    col += np.stack([0.010 * hue, 0.002 * hue, -0.012 * hue], 1)
    rough = np.clip(SLATE_ROUGH - 0.05 * m - 0.035 * M + 0.025 * g - 0.10 * wear, 0.6, 0.9)
    height = 0.7 * m + 0.3 * g
    return np.clip(col, 0, 1), rough, height


def _slate_height(P, seed):
    return 0.7 * _fbm(P / 1.7, 3, seed + 7) + 0.3 * _vnoise(P / 0.3, seed + 13)


# ------------------------------------------------------------------------------------------- the wheel
def _wheel_geom(name, part):
    w = part.get("wheel") or {}
    side = 1.0 if name.endswith(".L") else -1.0
    R = float(w.get("radius_cm", 20.0))
    x_in = float(w.get("inner_x_cm", 13.8))
    T = float(w.get("thickness_cm", 4.4))
    g = {
        "side": side, "R": R, "T": T, "b": float(w.get("edge_cm", 1.0)),
        "xc": side * (x_in + T / 2), "yc": float(w.get("axle_y_cm", 20.0)), "zc": float(w.get("axle_z_cm", 0.0)),
        "r_hole": float(w.get("face_hole_cm", 8.4)), "r_inner": float(w.get("inner_hole_cm", 5.0)),
        "hub_r": float(w.get("hub_radius_cm", 8.9)), "dome_r": float(w.get("dome_radius_cm", 3.6)),
        "hub_t": float(w.get("hub_thickness_cm", 0.55)), "dome_h": float(w.get("dome_height_cm", 1.15)),
        "segments": int(w.get("segments", 60)), "hub_segments": int(w.get("hub_segments", 40)),
    }
    g["a_out"], g["a_in"] = T / 2, -T / 2
    g["S"] = math.pi * g["b"] + (T - 2 * g["b"])
    return g


def _rim_profile(g, s):
    """Along the rounded edges and the tread, by arc length s from where the outer face ends: (r, a, nr, na,
    dr/ds, da/ds, wear)."""
    b, R, a_out, a_in = g["b"], g["R"], g["a_out"], g["a_in"]
    q = math.pi * b / 2
    Lt = g["T"] - 2 * b
    s = np.asarray(s, dtype=np.float64)
    r = np.empty_like(s)
    a = np.empty_like(s)
    nr = np.empty_like(s)
    na = np.empty_like(s)
    tr = np.empty_like(s)
    ta = np.empty_like(s)
    m1 = s <= q
    t = s[m1] / b
    r[m1], a[m1] = R - b + b * np.sin(t), a_out - b + b * np.cos(t)
    nr[m1], na[m1] = np.sin(t), np.cos(t)
    tr[m1], ta[m1] = np.cos(t), -np.sin(t)
    m2 = (s > q) & (s <= q + Lt)
    r[m2], a[m2] = R, a_out - b - (s[m2] - q)
    nr[m2], na[m2] = 1.0, 0.0
    tr[m2], ta[m2] = 0.0, -1.0
    m3 = s > q + Lt
    t = (s[m3] - q - Lt) / b
    r[m3], a[m3] = R - b + b * np.cos(t), a_in + b - b * np.sin(t)
    nr[m3], na[m3] = np.cos(t), -np.sin(t)
    tr[m3], ta[m3] = -np.sin(t), -np.cos(t)
    sw = 0.35 * q
    wear = np.maximum(np.exp(-((s - q / 2) / sw) ** 2), np.exp(-((s - (q + Lt + q / 2)) / sw) ** 2))
    return r, a, nr, na, tr, ta, wear


def _arc(cr, ca, rad, t0, t1, steps):
    """Profile points round an arc (angles in degrees, 0 = +r, 90 = +a) with their outward normals."""
    out = []
    for i in range(steps + 1):
        t = math.radians(t0 + (t1 - t0) * i / steps)
        out.append((cr + rad * math.cos(t), ca + rad * math.sin(t), math.cos(t), math.sin(t)))
    return out


def _profiles(g, lay):
    """The disc's and the hub's profiles: lists of segments, each (points [(r, a, nr, na)], ("polar", texel
    centre, radius function of (r, a, arc length)), exact arc lengths or None)."""
    R, b, a_out, a_in = g["R"], g["b"], g["a_out"], g["a_in"]
    rh, ri = g["r_hole"], g["r_inner"]
    face_c, rim_c, hub_c = lay["face"], lay["rim"], lay["hub"]
    fo0, fo1 = FACE_BAND
    t0, t1 = TREAD_BAND
    i0, i1 = INNER_BAND

    def face_rho(r, a, s):
        return fo0 + (fo1 - fo0) * (max(r, rh) - rh) / (R - b - rh)

    def rim_rho(r, a, s):
        return t1 - (t1 - t0) * s / g["S"]

    def inner_rho(r, a, s):
        return i0 + (i1 - i0) * (max(r, ri) - ri) / (R - b - ri)

    disc = []
    # the outer face starts at r_hole: the hub plate (which sinks 0.05 cm into the disc) covers the middle
    disc.append(([(rh, a_out, 0.0, 1.0), (R - b, a_out, 0.0, 1.0)], ("polar", face_c, face_rho), None))
    edge = _arc(R - b, a_out - b, b, 90, 0, 3) + _arc(R - b, a_in + b, b, 0, -90, 3)
    q, Lt = math.pi * b / 2, g["T"] - 2 * b
    edge_s = [q * k / 3 for k in range(4)] + [q + Lt + q * k / 3 for k in range(4)]   # exact arc lengths
    disc.append((edge, ("polar", rim_c, rim_rho), edge_s))
    disc.append(([(R - b, a_in, 0.0, -1.0), (ri, a_in, 0.0, -1.0), (0.0, a_in, 0.0, -1.0)],
                 ("polar", rim_c, inner_rho), None))

    hr, dr, ht, dh = g["hub_r"], g["dome_r"], g["hub_t"], g["dome_h"]
    h0 = a_out - 0.05
    e0, e1 = HUB_EDGE_BAND
    f0, f1 = HUB_FACE_BAND
    rr = 0.25          # the plate's rounded rim

    def hub_edge_rho(r, a, s):
        return e0 + (e1 - e0) * min(s / max(edge_len, 1e-9), 1.0)

    def hub_face_rho(r, a, s):
        return f0 + (f1 - f0) * (r - dr) / (hr - rr - dr)

    hub = []
    # no back face: it lies inside the disc, where nothing can see it
    # a small chamfer at the back, a short upright rim and a rounded front edge
    rim_pts = [(hr - rr, h0, 0.7071, -0.7071), (hr, h0 + rr * 0.8, 1.0, 0.0)]
    rim_pts += _arc(hr - rr, h0 + ht - rr, rr, 0, 90, 2)
    edge_len = (math.hypot(rr, rr * 0.8) + (ht - rr - rr * 0.8) + math.pi * rr / 2)
    hub.append((rim_pts, ("polar", hub_c, hub_edge_rho), None))
    hub.append(([(hr - rr, h0 + ht, 0.0, 1.0), (dr, h0 + ht, 0.0, 1.0)], ("polar", hub_c, hub_face_rho), None))
    # the boss: a short upright side, a rounded shoulder and a shallow domed top
    side_h = 0.3
    sh_r = 0.5
    top = h0 + ht + dh
    shoulder_top = h0 + ht + side_h + sh_r
    rc = dr - sh_r
    # the domed top: a sphere through (rc, shoulder_top) and (0, top) with its centre on the axis
    zc = (rc * rc + shoulder_top ** 2 - top ** 2) / (2 * (shoulder_top - top))
    Rs = top - zc
    boss = [(dr, h0 + ht, 1.0, 0.0), (dr, h0 + ht + side_h, 1.0, 0.0)]
    boss += _arc(rc, h0 + ht + side_h, sh_r, 0, 90, 3)[1:]
    t_top0 = math.degrees(math.atan2(shoulder_top - zc, rc))
    cap = _arc(0.0, zc, Rs, t_top0, 90, 3)
    boss[-1] = (boss[-1][0], boss[-1][1], (boss[-1][2] + cap[0][2]) / 2, (boss[-1][3] + cap[0][3]) / 2)
    boss += cap[1:]
    boss[-1] = (0.0, top, 0.0, 1.0)
    s_tot = sum(math.hypot(boss[i][0] - boss[i - 1][0], boss[i][1] - boss[i - 1][1]) for i in range(1, len(boss)))
    dome_c = (hub_c[0] + DOME_AT[0] * math.cos(math.radians(DOME_AT[1])),
              hub_c[1] + DOME_AT[0] * math.sin(math.radians(DOME_AT[1])))

    def dome_rho(r, a, s):
        return DOME_PX * (s_tot - s) / s_tot     # by arc length to the top, so the upright side has texels too

    hub.append((boss, ("polar", dome_c, dome_rho), None))
    return disc, hub


def _lathe(kit, bm, uvl, g, segments, n, normals_out, size):
    """Revolve profile segments about the wheel's axle into bm, with per-corner normals and UVs."""
    CM = kit.CM
    sgn, xc, yc, zc = g["side"], g["xc"], g["yc"], g["zc"]
    th = [2 * math.pi * j / n for j in range(n + 1)]
    W, H = size

    def pos(r, a, t):
        return _blender((xc + sgn * a, yc + r * math.sin(t), zc + r * math.cos(t)), CM)

    def nrm(nr, na, t):
        v = np.array((sgn * na, nr * math.sin(t), nr * math.cos(t)))
        return tuple(_blender_dir(v / np.linalg.norm(v)))

    for pts, mapper, s_exact in segments:
        # arc length along this segment's points (exact where the profile gives it)
        s = [0.0]
        for i in range(1, len(pts)):
            s.append(s[-1] + math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
        if s_exact is not None:
            s = list(s_exact)
        ring = []
        for (r, a, _, _) in pts:
            if r < 1e-9:
                ring.append([bm.verts.new(pos(0.0, a, 0.0))] * n)
            else:
                vs = [bm.verts.new(pos(r, a, th[j])) for j in range(n)]
                ring.append(vs)

        def uv_at(i, t):
            """Polar texel place: the mapper's centre, at the angle round the axle and its own radius."""
            c, fn = mapper[1], mapper[2]
            rho = fn(pts[i][0], pts[i][1], s[i])
            return ((c[0] + rho * math.cos(t)) / W, (c[1] + rho * math.sin(t)) / H)

        flip = None
        for i in range(len(pts) - 1):
            for j in range(n):
                j1 = (j + 1) % n
                corner = [(i, j, th[j]), (i, j1, th[j + 1]), (i + 1, j1, th[j + 1]), (i + 1, j, th[j])]
                verts, use = [], []
                for (pi, pj, t) in corner:
                    v = ring[pi][pj]
                    if v in verts:
                        continue
                    verts.append(v)
                    use.append((pi, t))
                if len(verts) < 3:
                    continue
                if flip is None:
                    p0, p1, p2 = (np.array(v.co) for v in verts[:3])
                    gn = np.cross(p1 - p0, p2 - p0)
                    pi, t = use[0]
                    want = np.array(nrm(pts[pi][2], pts[pi][3], t))
                    if np.linalg.norm(gn) < 1e-12:
                        continue
                    flip = float(np.dot(gn, want)) < 0
                if flip:
                    verts, use = verts[::-1], use[::-1]
                f = bm.faces.new(verts)
                f.smooth = True
                fn_ = []
                for l, (pi, t) in zip(f.loops, use):
                    r = pts[pi][0]
                    tt = t
                    if r < 1e-9:      # a centre: its corner takes the middle of the face's angles
                        tt = (th[j] + th[j + 1]) / 2
                    l[uvl].uv = uv_at(pi, tt)
                    fn_.append(nrm(pts[pi][2], pts[pi][3], tt))
                normals_out.append(fn_)


def build_wheel(kit, ctx, name, part):
    """A round stone wheel on the axle with a brass hub plate and domed boss (see the module's notes)."""
    g = _wheel_geom(name, part)
    lay = WHEEL_ATLAS[name]
    body = ctx.parts["body"]
    mat = body.data.materials[0]
    img = _images(body).get("bc")
    size = tuple(img.size) if img is not None else (1024, 1024)
    disc, hub = _profiles(g, lay)
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    face_normals = []
    _lathe(kit, bm, uvl, g, disc, g["segments"], face_normals, size)
    _lathe(kit, bm, uvl, g, hub, g["hub_segments"], face_normals, size)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if len(face_normals) != len(me.polygons):
        raise kit.SpecError(f"cubby: {name}: {len(face_normals)} face normal lists for {len(me.polygons)} faces")
    loop_n = [None] * len(me.loops)
    for p, fl in zip(me.polygons, face_normals):
        for k in range(p.loop_total):
            loop_n[p.loop_start + k] = fl[k]
    me.normals_split_custom_set(loop_n)
    me.update()
    o = kit.link(bpy.data.objects.new(name, me))
    co = kit.mesh_np(o)
    kc = _kit_np(co, kit.CM)
    rad = np.hypot(kc[:, 1] - g["yc"], kc[:, 2] - g["zc"])
    kit.log(f"cubby: {name}: {len(me.polygons)} faces, radius {rad.max():.3f} cm round its axle at "
            f"x {g['xc']:.2f} cm, from x {kc[:, 0].min():.2f} to {kc[:, 0].max():.2f} cm")
    return [o]


# --------------------------------------------------------------------------------------- wheel texels
def _paint_wheels(kit, ctx, bc, mr, nm, known):
    H, W = bc.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]
    painted = {}
    for wi, name in enumerate(("wheel.L", "wheel.R")):
        part = ctx.spec["parts"].get(name)
        if not part or part.get("build") != "build_wheel":
            continue
        g = _wheel_geom(name, part)
        lay = WHEEL_ATLAS[name]
        sgn, R, b = g["side"], g["R"], g["b"]
        seed = 1000 + 37 * wi
        jobs = []
        # outer face
        cx, cy = lay["face"]
        rho = np.hypot(xx + 0.5 - cx, yy + 0.5 - cy)
        m = (rho >= FACE_BAND[0] - 3) & (rho <= FACE_BAND[1] + 3) & ~known
        jobs.append(("face", cx, cy, m))
        cx, cy = lay["rim"]
        rho = np.hypot(xx + 0.5 - cx, yy + 0.5 - cy)
        mid = (TREAD_BAND[0] + INNER_BAND[1]) / 2
        jobs.append(("tread", cx, cy, (rho >= mid) & (rho <= TREAD_BAND[1] + 3) & ~known))
        jobs.append(("inner", cx, cy, (rho >= INNER_BAND[0] - 3) & (rho < mid) & ~known))
        for kind, cx, cy, m in jobs:
            ys, xs = np.nonzero(m)
            px, py = xs + 0.5 - cx, ys + 0.5 - cy
            rho = np.hypot(px, py)
            phi = np.arctan2(py, px)
            st, ct = np.sin(phi), np.cos(phi)
            wear = np.zeros(len(ys))
            if kind == "face":
                lo, hi = FACE_BAND
                rc = np.clip(rho, lo, hi)
                r = g["r_hole"] + (rc - lo) / (hi - lo) * (R - b - g["r_hole"])
                drdrho = (R - b - g["r_hole"]) / (hi - lo)
                a = np.full(len(ys), g["a_out"])
                nr_, na_ = np.zeros(len(ys)), np.ones(len(ys))
                tr_, ta_ = np.ones(len(ys)) * drdrho, np.zeros(len(ys))
            elif kind == "inner":
                lo, hi = INNER_BAND
                rc = np.clip(rho, lo, hi)
                r = g["r_inner"] + (rc - lo) / (hi - lo) * (R - b - g["r_inner"])
                drdrho = (R - b - g["r_inner"]) / (hi - lo)
                a = np.full(len(ys), g["a_in"])
                nr_, na_ = np.zeros(len(ys)), -np.ones(len(ys))
                tr_, ta_ = np.ones(len(ys)) * drdrho, np.zeros(len(ys))
            else:
                lo, hi = TREAD_BAND
                rc = np.clip(rho, lo, hi)
                s = (hi - rc) / (hi - lo) * g["S"]
                dsdrho = -g["S"] / (hi - lo)
                r, a, nr_, na_, tr, ta, wear = _rim_profile(g, s)
                tr_, ta_ = tr * dsdrho, ta * dsdrho
            # the texel's place on the wheel (kit cm), its normal and its UV directions on the surface
            P = np.stack([g["xc"] + sgn * a, g["yc"] + r * st, g["zc"] + r * ct], 1)
            N = np.stack([sgn * na_, nr_ * st, nr_ * ct], 1)
            dP_drho = np.stack([sgn * ta_, tr_ * st, tr_ * ct], 1)
            dP_dphi = np.stack([np.zeros(len(ys)), r * ct, -r * st], 1)
            dP_dx = dP_drho * ct[:, None] - dP_dphi * (st / rho)[:, None]
            dP_dy = dP_drho * st[:, None] + dP_dphi * (ct / rho)[:, None]
            col, rough, hgt = _slate(P, wear, seed)
            # surface gradient of the height, by central differences in 3D
            eps = 0.03
            grad = np.zeros((len(ys), 3))
            for k in range(3):
                d = np.zeros(3)
                d[k] = eps
                grad[:, k] = (_slate_height(P + d, seed) - _slate_height(P - d, seed)) / (2 * eps)
            grad -= (grad * N).sum(1, keepdims=True) * N
            T = dP_dx - (dP_dx * N).sum(1, keepdims=True) * N
            T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
            Bt = np.cross(N, T)
            sign = np.sign((Bt * dP_dy).sum(1, keepdims=True))
            sign[sign == 0] = 1
            Bt *= sign
            k_h = 0.022
            nx = -k_h * (grad * T).sum(1)
            ny = -k_h * (grad * Bt).sum(1)
            nz = np.sqrt(np.clip(1 - nx * nx - ny * ny, 0, 1))
            bc[ys, xs, :3] = col
            mr[ys, xs, 1] = rough
            mr[ys, xs, 2] = 0.0
            nm[ys, xs, 0] = nx * 0.5 + 0.5
            nm[ys, xs, 1] = ny * 0.5 + 0.5
            nm[ys, xs, 2] = nz * 0.5 + 0.5
            painted[f"{name}.{kind}"] = int(len(ys))
        # the hub plate and boss: Tripo's old hub brass, as metal with satin roughness and flat normals
        cx, cy = lay["hub"]
        rho = np.hypot(xx + 0.5 - cx, yy + 0.5 - cy)
        m = (rho >= HUB_FACE_BAND[0] - 4) & (rho <= HUB_EDGE_BAND[1] + 2) & ~known
        r0 = float(np.median(mr[m, 1]))
        mr[m, 1] = np.clip(BRASS_ROUGH + METAL_VARIATION * (mr[m, 1] - r0), *BRASS_RANGE)
        mr[m, 2] = 1.0
        nm[m, 0], nm[m, 1], nm[m, 2] = 0.5, 0.5, 1.0
        painted[f"{name}.hub"] = int(m.sum())
    kit.log("cubby: painted wheel texels " + ", ".join(f"{k} {v}" for k, v in painted.items()))
    return painted


# =============================================================================================== hooks
def after_tripo(kit, ctx):
    body = ctx.parts["body"]
    me = body.data
    _check_mr_wiring(kit, body)
    imgs = _images(body)
    for k in ("bc", "mr", "nm"):
        if k not in imgs:
            raise kit.SpecError(f"cubby: the Tripo material has no {k} map")
    sizes = {tuple(imgs[k].size) for k in imgs}
    if len(sizes) != 1:
        raise kit.SpecError(f"cubby: the Tripo maps differ in size: {sizes}")
    cls = _body_classes(kit, ctx, me)
    patches = _rebuild_regions(kit, ctx, body, cls)
    # classes and patches after the rebuild (face attributes the rebuild wrote)
    cls_face = np.empty(len(me.polygons), dtype=np.int64)
    me.attributes["cubby_class"].data.foreach_get("value", cls_face)
    patch_face = np.empty(len(me.polygons), dtype=np.int64)
    me.attributes["cubby_patch"].data.foreach_get("value", patch_face)
    for a in ("cubby_class", "cubby_patch", "cubby_island"):
        me.attributes.remove(me.attributes[a])
    bc, mr, nm = _read(imgs["bc"]), _read(imgs["mr"]), _read(imgs["nm"])
    guests = _relocate_guests(kit, ctx, me, patch_face, bc, mr, nm)
    repaint, known = _repaint_patches(kit, ctx, me, cls_face, patch_face, bc, mr, nm)
    stats = _material_pass(kit, ctx, me, cls_face, bc, mr)
    painted = _paint_wheels(kit, ctx, bc, mr, nm, known)
    _write(kit, imgs["bc"], bc)
    _write(kit, imgs["mr"], mr)
    _write(kit, imgs["nm"], nm)
    ctx.meta["cubby"] = {"patches": patches, "moved_islands": guests, "repaint": repaint, "material_pass": stats,
                         "wheel_texels": painted}


def after_parts(kit, ctx):
    """Check the wheels are round about their pivots, so they roll true."""
    for name in ("wheel.L", "wheel.R"):
        o = ctx.parts.get(name)
        if o is None:
            continue
        co = kit.mesh_np(o)
        piv = np.array(o.matrix_world.translation)
        kc = _kit_np(co - piv, kit.CM)
        rad = np.hypot(kc[:, 1], kc[:, 2])
        disc = np.abs(kc[:, 0]) < 2.3
        rmax = rad[disc].max()
        rim = disc & (rad > rmax - 0.01)
        ang = np.degrees(np.arctan2(kc[rim, 1], kc[rim, 2]))
        kit.log(f"cubby: {name} rim radius {rmax:.4f} cm about its pivot (spread {np.ptp(rad[rim]):.5f} cm over "
                f"{rim.sum()} rim vertices round {np.ptp(ang):.0f} deg)")
        if np.ptp(rad[rim]) > 0.01:
            ctx.problems.error(f"cubby: {name} is not round about its pivot")
