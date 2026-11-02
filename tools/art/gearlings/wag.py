"""Wag (gearling.08), the sky-blue tin puppy whose wind-up key is its tail: the parts of its build the kit's spec
fields don't cover. tools/art/gearling_kit.py loads this module for art/3d/gearlings/specs/wag.json and calls the
hooks below; it is not run on its own. Lengths are kit centimetres at the design's scale (x = Wag's left, y up,
z forward, origin at the floor centre). Every number comes from the spec's "wag" block, with its reason there.

after_tripo(kit, ctx)
  1. Tripo's four old legs are deleted: the legs are remade (designs.json: "four legs (remade in Blender as simple
     parts)").
  2. Odd vertex normals (wag.normals): one head vertex under the left ear points back into the head (a pale patch
     once the ear flaps up); normals far off the faces round them, where those faces are nearly flat, take the
     faces' normal.
  3. The head is straightened. Tripo made it as in the reference picture, turned 65.6 degrees to Wag's left, nose
     down 14.3 and rolled 23.4 (the 3D step's parts.md), but the face kit puts the eyes in mirror image about the
     centre line and the rest pose looks straight ahead. Head and ears turn as one about the neck joint (the
     socket's centre) by the inverse turn, then slide 1.36 cm to Wag's right so the face's centre line sits on the
     body's. Vertex normals turn with them (checked).
  4. The ears hang. Straightened, they flare 26 (left) and 37 (right) degrees out from hanging (each ear's long
     axis seen from the front). Each turns on its pin so the two end in mirror-image poses (their principal frames
     on the mean of the two), then both turn in by wag.ears.in_deg and swing by swing_deg: as far in as the round
     head allows, since the head's cheeks are wider than the pins.
  5. The neck is remade (wag.neck): straightening tips the head's short neck stub out of the body's socket, so the
     stub goes and a round neck takes its place (AQ-04): a cylinder on the socket's axis from down inside the
     socket to just above its rim, so it turns in the socket at every nod and tilt, then curving up into the
     head's opening along the head's own surface there (one smooth surface, smooth-shaded, the head's normals on
     the opening), with a floor across its bottom. It wears the paint patch (texture, below).
  6. Domes (wag.domes): the holes Tripo's eyes leave (2.45 cm across against the kit eye's 2.0 radius) and the
     hole Tripo's key stem leaves in the brass ball at the rump are closed with domes on a smooth surface fitted
     to a ring of the surface round each hole, welded to the rim and given that surface's normals, so the kit's
     eyes and key sit on whole surfaces. The kit's flat caps there go.
  7. Texture (Tripo's one set, 1024 px):
     - round each eye hole, the dark ring and brass flecks Tripo painted are painted over with the paint just
       outside the rim, and the eye's dome takes the same colour;
     - the brass patch inside the front of the neck socket (it reads as a collar buckle under the chin, and the
       design says "No collar") is painted the body's blue;
     - under each ear, the shadow Tripo painted of its ear and a dark plate (seen when the ears flap up) take the
       paint's colour there;
     - a seamless patch of the body's blue enamel with a few soft scuffs, and small swatches of plain blue, brass,
       the gaps' dark and each eye's ring colour, go into texture space nothing else uses (Tripo's old legs, key
       and eyes used it): the remade legs and the neck wear the patch, every flat cap the split leaves takes the
       swatch of the paint round it, and the caps inside the neck socket and the neck's floor take the dark;
     - the material pass (the art director): metal 0 on paint, leather and the pale scuffs (bare tin at metal 1
       rendered dark under the game's sky); brass metal 1 at roughness 0.34, its colour moved toward the kit's
       brass (eyelids, key, leg caps) so the two brasses match.
build_leg(kit, ctx, name, part)
  One one-piece leg: a rounded shoulder drum on the hinge in the body's socket, a slightly tapered shank and a round
  paw pointing forward, flat underneath, blended into one smooth shape (signed distance fields), meshed, reduced to
  wag.legs.triangles and given normals from the shape itself so it shades smoothly at a low count; a brass cap on
  the shoulder's outer face, as in the reference.
after_parts(kit, ctx)
  6. The bone: the kit's dog_bone is a flat outline; the reference's is a rounded brass bone, a bar with two round
     knobs at each end. The key keeps the kit's frame, shank and turning axis; only its bow is rebuilt.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

CM = 0.01
KIT_LOCAL = Matrix(((CM, 0, 0, 0), (0, 0, -CM, 0), (0, CM, 0, 0), (0, 0, 0, 1)))   # kit cm -> Blender m


# ============================================================================================== helpers
def _cfg(ctx, *keys):
    d = ctx.spec.get("wag") or {}
    for k in keys:
        d = d.get(k) or {}
    return d


def _state(ctx):
    if not hasattr(ctx, "wag"):
        ctx.wag = {}
    return ctx.wag


def _to_kit(co):
    co = np.asarray(co, dtype=np.float64)
    return np.stack([co[..., 0], co[..., 2], -co[..., 1]], -1) / CM


def _to_blender(kc):
    kc = np.asarray(kc, dtype=np.float64)
    return np.stack([kc[..., 0], -kc[..., 2], kc[..., 1]], -1) * CM


def _vco(me):
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def _kit_verts(o):
    co = _vco(o.data)
    mw = np.array(o.matrix_world)
    return _to_kit(co @ mw[:3, :3].T + mw[:3, 3])


def _corner_normals(me):
    cn = np.empty(len(me.loops) * 3)
    me.corner_normals.foreach_get("vector", cn)
    return cn.reshape(-1, 3)


def _unit(v):
    v = np.asarray(v, dtype=np.float64)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(n, 1e-12)


def _smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def _kit_matrix(R3, pivot, slide=(0.0, 0.0, 0.0)):
    """Blender 4x4 for x' = R (x - pivot) + pivot + slide, all in kit cm (R a kit-axes 3x3)."""
    p = Vector(pivot)
    Mk = Matrix.Translation(p + Vector(slide)) @ R3.to_4x4() @ Matrix.Translation(-p)
    return KIT_LOCAL @ Mk @ KIT_LOCAL.inverted()


def _transform_rigid(o, M):
    """Move a mesh by a rigid Blender matrix and check its custom normals turned with it (set them if not).
    Returns the largest normal error in degrees before any fix."""
    me = o.data
    cn0 = _corner_normals(me)
    me.transform(M)
    me.update()
    cn1 = _corner_normals(me)
    R = np.array(M.to_3x3().normalized())
    exp = cn0 @ R.T
    err = float(np.degrees(np.arccos(np.clip((exp * cn1).sum(1), -1.0, 1.0))).max()) if len(cn0) else 0.0
    if err > 0.5:
        me.normals_split_custom_set([tuple(v) for v in exp])
        me.update()
    return err


def _kit_bvh(o):
    kc = _kit_verts(o)
    polys = [tuple(p.vertices) for p in o.data.polygons]
    return BVHTree.FromPolygons([tuple(v) for v in kc], polys, all_triangles=False)


def _signed_dist(bvh, pts):
    out = np.empty(len(pts))
    for i, p in enumerate(pts):
        loc, nrm, _, dist = bvh.find_nearest(Vector(p))
        if loc is None:
            out[i] = 1e9
            continue
        s = 1.0 if (Vector(p) - loc).dot(nrm) >= 0 else -1.0
        out[i] = s * dist
    return out


def _tripo_material(ctx):
    for m in ctx.parts["body"].data.materials:
        if m is not None and not m.get("kit_material"):
            return m
    raise RuntimeError("wag: the body has no Tripo material")


def _images(obj):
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
                    out["mr"] = node.image
    return out


def _pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def _store(kit, img, a):
    img.pixels.foreach_set(np.clip(a, 0.0, 1.0).astype(np.float32).ravel())
    kit._repack_png(img)


def _lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def _enc(c):
    c = np.clip(np.asarray(c, dtype=np.float64), 0.0, None)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def _hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1)
    mn = rgb.min(-1)
    d = mx - mn
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0.0)
    dd = np.maximum(d, 1e-6)
    h = np.where(mx == r, ((g - b) / dd) % 6, np.where(mx == g, (b - r) / dd + 2, (r - g) / dd + 4)) * 60.0
    h = np.where(d > 1e-6, h, 0.0)
    return h, s, mx


def _classes(rgb):
    """Soft class weights of base colours (sRGB values as stored): brass, paint (the blue), scuff (pale bare tin),
    dark. Leather is what is warm and not brass (only the ears have it)."""
    h, s, v = _hsv(rgb)
    brass = (_smoothstep(22.0, 28.0, h) * (1 - _smoothstep(56.0, 64.0, h)) * _smoothstep(0.22, 0.32, s)
             * _smoothstep(0.26, 0.36, v))
    paint = _smoothstep(150.0, 172.0, h) * (1 - _smoothstep(240.0, 255.0, h)) * _smoothstep(0.12, 0.22, s)
    scuff = (1 - _smoothstep(0.12, 0.22, s)) * _smoothstep(0.42, 0.55, v)
    dark = 1 - _smoothstep(0.10, 0.20, v)
    warm = ((h < 26.0) | (h > 330.0)) & (s > 0.3)
    leather = warm.astype(np.float64) * (1 - brass) * (1 - dark)
    return {"brass": brass, "paint": paint * (1 - brass), "scuff": scuff * (1 - brass) * (1 - paint),
            "dark": dark * (1 - brass), "leather": leather}


# ======================================================================================= rasterising UVs
def _raster(kit, objs, w, h):
    """Each texel's owner (index into objs, -1 none), face index and kit-cm surface point, for smooth faces (the
    kit's flat caps all sit on one texel and are left out)."""
    owner = np.full((h, w), -1, dtype=np.int32)
    face = np.full((h, w), -1, dtype=np.int32)
    pos = np.full((h, w, 3), np.nan, dtype=np.float32)
    for oi, o in enumerate(objs):
        me = o.data
        me.calc_loop_triangles()
        uvl = me.uv_layers.active
        if uvl is None:
            continue
        uvs = np.empty(len(me.loops) * 2)
        uvl.data.foreach_get("uv", uvs)
        uvs = uvs.reshape(-1, 2)
        kc = _kit_verts(o)
        lv = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get("vertex_index", lv)
        tris = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
        me.loop_triangles.foreach_get("loops", tris)
        tris = tris.reshape(-1, 3)
        polys = np.empty(len(me.loop_triangles), dtype=np.int64)
        me.loop_triangles.foreach_get("polygon_index", polys)
        smooth = np.empty(len(me.polygons), dtype=bool)
        me.polygons.foreach_get("use_smooth", smooth)
        for ti in range(len(tris)):
            if not smooth[polys[ti]]:
                continue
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
            ins = (l1 >= -0.02) & (l2 >= -0.02) & (l3 >= -0.02)
            if not ins.any():
                continue
            P = kc[lv[L]]
            p = l1[..., None] * P[0] + l2[..., None] * P[1] + l3[..., None] * P[2]
            sub = pos[y0:y1 + 1, x0:x1 + 1]
            sub[ins] = p[ins]
            owner[y0:y1 + 1, x0:x1 + 1][ins] = oi
            face[y0:y1 + 1, x0:x1 + 1][ins] = polys[ti]
    return owner, face, pos


def _dilate(mask, r):
    out = mask.copy()
    for _ in range(r):
        m = out.copy()
        m[1:, :] |= out[:-1, :]
        m[:-1, :] |= out[1:, :]
        m[:, 1:] |= out[:, :-1]
        m[:, :-1] |= out[:, 1:]
        out = m
    return out


def _free_rect(used, pw, ph):
    """Bottom-left (x, y) of a pw x ph window with no used texel, or None (rows from the bottom)."""
    h, w = used.shape
    if pw > w or ph > h:
        return None
    S = np.zeros((h + 1, w + 1), dtype=np.int64)
    S[1:, 1:] = np.cumsum(np.cumsum(used.astype(np.int64), 0), 1)
    win = S[ph:, pw:] - S[:-ph, pw:] - S[ph:, :-pw] + S[:-ph, :-pw]
    hits = np.argwhere(win == 0)
    if not len(hits):
        return None
    # the one nearest the middle of the free space keeps away from islands' edges
    y, x = hits[len(hits) // 2]
    return int(x), int(y)


# ================================================================================================ domes
def _flat_groups(bm):
    """Connected groups of flat faces (the kit's caps)."""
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
                for k in e.link_faces:
                    if not k.smooth and k.index not in seen:
                        seen.add(k.index)
                        stack.append(k)
        groups.append(grp)
    return groups


def _group_loop(grp):
    """The ordered outer boundary of a group of faces, as BMVerts."""
    gs = set(grp)
    nxt = {}
    for f in grp:
        for lp in f.loops:
            e = lp.edge
            if sum(1 for k in e.link_faces if k in gs) == 1:
                nxt[lp.vert] = lp.link_loop_next.vert
    if not nxt:
        return []
    start = next(iter(nxt))
    loop = [start]
    v = nxt[start]
    while v is not start and v in nxt and len(loop) <= len(nxt):
        loop.append(v)
        v = nxt[v]
    return loop if v is start else []


def _domes(kit, ctx, part, holes, rings=3):
    """Replace the kit's flat cap nearest each hole centre (kit cm) with a dome that carries the part's own surface
    over the hole: a quadric height field fitted to the surface in a ring round the hole, in the frame of the
    hole's rim. holes: [{"centre": P, "uv_swatch": "ring"|"paint"|"brass"|"dark", "name": ..., "ring_cm": ...}].
    The dome is welded to the surface's open edge where there is one; its normals, and the surface's at the rim,
    are the fitted surface's, so the rim does not show. Returns the rims (kit cm) by hole name."""
    o = ctx.parts[part]
    me = o.data
    kc_all = _kit_verts(o)
    # the part's smooth shading normals summed per vertex position (orients each rim's frame outward)
    cn0 = _corner_normals(me)
    lv0 = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv0)
    smooth0 = np.empty(len(me.polygons), dtype=bool)
    me.polygons.foreach_get("use_smooth", smooth0)
    keys0 = [tuple(np.round(kc_all[i], 4)) for i in range(len(kc_all))]
    nsum = {}
    for p in me.polygons:
        if not smooth0[p.index]:
            continue
        for li in range(p.loop_start, p.loop_start + p.loop_total):
            k = keys0[lv0[li]]
            nsum[k] = nsum.get(k, np.zeros(3)) + cn0[li]
    bm = bmesh.new()
    bm.from_mesh(me)
    # the layer first: adding a layer reallocates the faces, so BMFaces taken before it are stale
    tag = bm.faces.layers.int.get("wag_dome") or bm.faces.layers.int.new("wag_dome")
    bm.faces.ensure_lookup_table()
    groups = _flat_groups(bm)
    rims = {}
    normal_at = {}      # Blender position key -> kit normal, for dome corners and the surface's corners at rims
    rim_keys = set()

    def kitp(v):
        return np.array([v.co.x / CM, v.co.z / CM, -v.co.y / CM])

    def bkey(co):
        return (round(co.x, 7), round(co.y, 7), round(co.z, 7))

    centres = [np.mean([kitp(v) for f in grp for v in f.verts], axis=0) for grp in groups]
    for hi, hole in enumerate(holes):
        c = np.array(hole["centre"], dtype=float)
        best, bd = None, 1e9
        for gi, grp in enumerate(groups):
            if grp is None:
                continue
            d = np.linalg.norm(centres[gi] - c)
            if d < bd:
                best, bd = gi, d
        if best is not None:
            gi, best = best, groups[best]
        if best is None or bd > float(hole.get("search_cm", 2.0)):
            ctx.problems.error(f"wag: no cap near {hole['name']} at {list(c)} (nearest {bd:.2f} cm)")
            continue
        loop = _group_loop(best)
        if len(loop) < 3:
            ctx.problems.error(f"wag: the cap at {hole['name']} has no single rim loop")
            continue
        Bk = np.array([kitp(v) for v in loop])
        mat_index = best[0].material_index
        groups[gi] = None
        rim_co = [v.co.copy() for v in loop]
        bmesh.ops.delete(bm, geom=list(best), context="FACES")
        # the kit's caps have vertices of their own: the dome welds to the surface's open edge at the same places
        # where there is one, else it starts from new vertices there (as the cap did)
        open_at = {bkey(v.co): v for v in bm.verts if v.is_valid and v.is_boundary}
        loop = [open_at.get(bkey(co)) for co in rim_co]
        welded = all(v is not None for v in loop) and len({id(v) for v in loop}) == len(loop)
        if not welded:
            loop = [bm.verts.new(co) for co in rim_co]
        # the rim's frame: w out of the surface (the rim's best-fit plane, turned to the surface's normals)
        cen = Bk.mean(0)
        wax = np.linalg.svd(Bk - cen)[2][2]
        nr = np.zeros(3)
        for p in Bk:
            nr += nsum.get(tuple(np.round(p, 4)), np.zeros(3))
        if np.linalg.norm(nr) < 1e-9:
            nr = cen - kc_all.mean(0)
        if wax @ nr < 0:
            wax = -wax
        uax = _unit(np.cross(wax, [0.0, 1.0, 0.0]) if abs(wax[1]) < 0.9 else np.cross(wax, [1.0, 0.0, 0.0]))
        vax = np.cross(wax, uax)
        D = Bk - cen
        bx, by, bz = D @ uax, D @ vax, D @ wax
        r_hole = float(np.sqrt(bx ** 2 + by ** 2).mean())
        Da = kc_all - cen
        ax_, ay_, az_ = Da @ uax, Da @ vax, Da @ wax
        rho = np.sqrt(ax_ ** 2 + ay_ ** 2)
        ring = float(hole.get("ring_cm", 1.0))
        sel = (rho > r_hole * 1.02) & (rho < r_hole + ring) & (np.abs(az_) < 2.0 + ring)
        coef = np.zeros(6)
        resid = float("nan")
        for _ in range(3):           # least squares, then twice again without the worst outliers
            X = np.stack([np.ones(int(sel.sum())), ax_[sel], ay_[sel], ax_[sel] ** 2, ax_[sel] * ay_[sel],
                          ay_[sel] ** 2], 1)
            if len(X) < 8:
                break
            coef = np.linalg.lstsq(X, az_[sel], rcond=None)[0]
            err = np.abs(X @ coef - az_[sel])
            resid = float(err.mean())
            keep = err <= max(3.0 * float(np.median(err)), 0.05)
            idx = np.nonzero(sel)[0]
            sel = np.zeros_like(sel)
            sel[idx[keep]] = True
        if not np.isfinite(resid):
            ctx.problems.error(f"wag: too few surface points round {hole['name']} to fit its dome")
            continue

        def quad(x, y):
            return coef[0] + coef[1] * x + coef[2] * y + coef[3] * x * x + coef[4] * x * y + coef[5] * y * y

        def qnorm(x, y):
            x, y = np.asarray(x, dtype=float), np.asarray(y, dtype=float)
            gx = coef[1] + 2 * coef[3] * x + coef[4] * y
            gy = coef[2] + coef[4] * x + 2 * coef[5] * y
            return _unit(-gx[..., None] * uax - gy[..., None] * vax + np.ones_like(gx)[..., None] * wax)

        e_rim = bz - quad(bx, by)
        n = len(loop)
        vrows = []
        for k in range(rings):
            t = k / rings
            x, y = bx * (1 - t), by * (1 - t)
            z = quad(x, y) + e_rim * (1 - t) ** 2
            row = cen + x[:, None] * uax + y[:, None] * vax + z[:, None] * wax
            nrm = qnorm(x, y)
            vs = []
            for i in range(n):
                # the rim is the surface's own loop (welded); the inner rings are new
                bv = loop[i] if k == 0 else bm.verts.new(kit.B(list(row[i])))
                normal_at[bkey(bv.co)] = nrm[i]
                if k == 0:
                    rim_keys.add(bkey(bv.co))
                vs.append(bv)
            vrows.append(vs)
        C = cen + quad(0.0, 0.0) * wax
        vc = bm.verts.new(kit.B(list(C)))
        normal_at[bkey(vc.co)] = qnorm(0.0, 0.0)
        quads = []
        for k in range(rings - 1):
            for i in range(n):
                j = (i + 1) % n
                quads.append([vrows[k][i], vrows[k][j], vrows[k + 1][j], vrows[k + 1][i]])
        for i in range(n):
            j = (i + 1) % n
            quads.append([vrows[-1][i], vrows[-1][j], vc])
        for vs in quads:
            f = bm.faces.new(vs)
            f.normal_update()
            fc = np.mean([kitp(v) for v in vs], axis=0) - cen
            fn = np.array([f.normal.x, f.normal.z, -f.normal.y])
            if fn @ qnorm(fc @ uax, fc @ vax) < 0:
                f.normal_flip()
            f.smooth = True
            f.material_index = mat_index
            f[tag] = hi + 1
        rims[hole["name"]] = Bk
        kit.log(f"wag: dome over {hole['name']}: rim {n} verts ({'welded to the surface' if welded else 'not welded'}), "
                f"radius {r_hole:.2f} cm; surface fitted over {int(sel.sum())} verts in a {ring} cm ring "
                f"(error {resid:.3f} cm); rim off it by up to {np.abs(e_rim).max():.2f} cm; {len(quads)} faces")
    bm.to_mesh(me)
    bm.free()
    me.update()
    # custom normals: dome corners and every corner at a rim take the fitted surface's; the rest keep theirs
    cn = _corner_normals(me)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    domef = np.zeros(len(me.polygons), dtype=np.int64)
    me.attributes["wag_dome"].data.foreach_get("value", domef)
    co = _vco(me)
    missing = 0
    for p in me.polygons:
        dome = bool(domef[p.index])
        for li in range(p.loop_start, p.loop_start + p.loop_total):
            c3 = co[lv[li]]
            key = (round(c3[0], 7), round(c3[1], 7), round(c3[2], 7))
            if not dome and key not in rim_keys:
                continue
            nn = normal_at.get(key)
            if nn is None:
                missing += 1
                continue
            cn[li] = _dir_blender(nn)
    me.normals_split_custom_set([tuple(v) for v in _unit(cn)])
    me.update()
    if missing:
        ctx.problems.warn(f"wag: {missing} dome corners on {part} found no normal")
    st = _state(ctx)
    kinds = {}
    for i in np.nonzero(domef)[0]:
        h = holes[int(domef[i]) - 1]
        kinds[int(i)] = ("ring:" + h["name"]) if h["uv_swatch"] == "ring" else h["uv_swatch"]
    st.setdefault("dome_kind", {})[part] = kinds
    me.attributes.remove(me.attributes["wag_dome"])
    return rims


# ===================================================================================== after_tripo steps
def _drop_old_legs(kit, ctx):
    gone = []
    for n in [n for n in list(ctx.parts) if n.startswith("old-leg")]:
        kit.remove_object(ctx.parts.pop(n))
        ctx.kinds.pop(n, None)
        gone.append(n)
    kit.log(f"wag: deleted Tripo's {', '.join(sorted(gone))} (remade as build_leg)")


def _dir_kit(b):
    b = np.asarray(b, dtype=np.float64)
    return np.stack([b[..., 0], b[..., 2], -b[..., 1]], -1)


def _dir_blender(k):
    k = np.asarray(k, dtype=np.float64)
    return np.stack([k[..., 0], -k[..., 2], k[..., 1]], -1)


def _straighten_head(kit, ctx):
    cfg = _cfg(ctx, "straighten_head")
    q = cfg["quaternion_xyzw"]
    R = Quaternion((q[3], q[0], q[1], q[2])).normalized().to_matrix()
    M = _kit_matrix(R, cfg["pivot"], cfg.get("slide_cm", [0, 0, 0]))
    errs = [_transform_rigid(ctx.parts[n], M) for n in ("head", "ear.L", "ear.R")]
    kit.log(f"wag: head and ears straightened about {cfg['pivot']} (slide {cfg.get('slide_cm')}); "
            f"normals turned with them (largest error {max(errs):.3f} deg)")


def _remake_neck(kit, ctx):
    """Tripo made the head's short neck stub to sit in the body's socket with the head turned; straightened, it
    tips 31.7 degrees out of the socket's front. The stub and the faces joining it to the head go, and a round neck
    closes the head (AQ-04: the old four-ring loft read as a flat, faceted collar under the chin). Each of its
    columns, at even angles round the socket's axis, runs straight up the cylinder of radius_cm from bottom_cm
    (down the socket) to seat_cm above the rim plane (lower where the opening is lower), then on a cubic curve that
    leaves the cylinder along the axis and meets the opening where the head's own surface is, along that surface,
    so neck and head are one smooth surface; the last ring is zipped to the opening's own vertices by angle. The
    side is smooth-shaded (the head's normals on the opening); a dark floor closes its bottom inside the socket.
    Each corner keeps its turns round and its arc length down from the opening for the texture (_neck_uvs)."""
    cfg = _cfg(ctx, "neck")
    if not cfg:
        return
    head = ctx.parts["head"]
    me = head.data
    if not np.allclose(np.array(head.matrix_world), np.eye(4), atol=1e-6):
        raise kit.SpecError("wag: the head has an object transform; the neck step expects none")
    N = np.array(cfg["centre"], dtype=float)
    nax = _unit(np.array(cfg["axis"], dtype=float))
    sh = _cfg(ctx, "straighten_head")
    q = sh["quaternion_xyzw"]
    quat = Quaternion((q[3], q[0], q[1], q[2])).normalized()
    R = np.array(quat.to_matrix())
    piv = np.array(sh["pivot"], dtype=float)
    slide = np.array(sh.get("slide_cm", [0, 0, 0]), dtype=float)
    P = _kit_verts(head)
    P0 = (P - piv - slide) @ R + piv                 # where Tripo made them (before the straightening)
    d0 = P0 - N
    h0 = d0 @ nax
    r0 = np.linalg.norm(d0 - np.outer(h0, nax), axis=1)
    stub = (h0 < float(cfg["stub_top_cm"])) & (r0 < float(cfg["stub_radius_cm"]))
    m_ax = _unit(R @ nax)                            # the head opening's axis, straightened
    cn_old = _corner_normals(me)
    bm = bmesh.new()
    bm.from_mesh(me)
    lay = bm.faces.layers.int.get("wag_neck") or bm.faces.layers.int.new("wag_neck")
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    orig = {v: v.index for v in bm.verts}
    gone = [f for f in bm.faces if any(stub[v.index] for v in f.verts)]
    n_gone = len(gone)
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    # the opening: edges the deletion left with one face, counted by position (Tripo's mesh is split along its
    # UV seams, so its own edges there have one face each too)
    def pk(v):
        return (round(v.co.x, 6), round(v.co.y, 6), round(v.co.z, 6))

    count = {}
    for f in bm.faces:
        for lp in f.loops:
            a_, b_ = pk(lp.vert), pk(lp.link_loop_next.vert)
            key = (a_, b_) if a_ < b_ else (b_, a_)
            count[key] = count.get(key, 0) + 1
    near = (r0 < float(cfg["stub_radius_cm"]) + 3.0) & (h0 < float(cfg["stub_top_cm"]) + 3.0)
    nxt = {}
    where = {}
    for f in bm.faces:
        for lp in f.loops:
            a_, b_ = pk(lp.vert), pk(lp.link_loop_next.vert)
            key = (a_, b_) if a_ < b_ else (b_, a_)
            if count[key] == 1 and near[orig[lp.vert]] and near[orig[lp.link_loop_next.vert]]:
                nxt[a_] = b_
                where[a_] = lp.vert.co.copy()
    loops = []
    seen = set()
    for k0 in list(nxt):
        if k0 in seen:
            continue
        lp_ = [k0]
        seen.add(k0)
        k = nxt[k0]
        while k != k0 and k in nxt and k not in seen:
            lp_.append(k)
            seen.add(k)
            k = nxt[k]
        if k == k0:
            loops.append(lp_)
    if not loops:
        bm.free()
        raise kit.SpecError("wag: the head's neck opening is not one closed loop")
    keys = max(loops, key=len)
    O = np.array([[where[k].x / CM, where[k].z / CM, -where[k].y / CM] for k in keys])
    uax = _unit(np.cross(nax, [1.0, 0.0, 0.0]))
    vax = np.cross(nax, uax)
    K = len(O)
    rkeys = list(keys)
    D = O - N
    th = np.arctan2(D @ vax, D @ uax)
    # walk the loop so its angle round the axis rises (the faces' winding follows from it)
    if np.sum(np.angle(np.exp(1j * np.diff(np.r_[th, th[0]])))) < 0:
        O, th, rkeys = O[::-1], th[::-1], rkeys[::-1]
    dth = np.angle(np.exp(1j * np.diff(np.r_[th, th[0]])))
    if np.any(dth <= 1e-6) or abs(float(dth.sum()) - 2 * math.pi) > 1e-3:
        bm.free()
        raise kit.SpecError("wag: the head's neck opening does not go once round the socket's axis")
    thu = th[0] + np.r_[0.0, np.cumsum(dth)]            # unwrapped, K + 1 values (the last is the first + a turn)
    # the head's own surface normal at each opening vertex (its kept faces round it, by area)
    rk = set(rkeys)
    acc = {k: Vector() for k in rkeys}
    for f in bm.faces:
        if f[lay]:
            continue
        f.normal_update()
        ar = f.calc_area()
        for v in f.verts:
            k = pk(v)
            if k in rk:
                acc[k] += f.normal * ar
    NO = _unit(np.array([[acc[k].x, acc[k].z, -acc[k].y] for k in rkeys]))
    rn = float(cfg["radius_cm"])
    hb = float(cfg["bottom_cm"])
    S = max(12, int(cfg.get("segments", 40)))
    nb = max(3, int(cfg.get("profile_segments", 7)))
    h_seat = float(cfg.get("seat_cm", 0.6))
    gap = float(cfg.get("seat_gap_cm", 0.3))
    kb = float(cfg.get("bezier", 0.4))
    # column j: the opening's point at angle a_j round the socket's axis (between its two vertices there)
    a_j = th[0] + 2 * math.pi * np.arange(S) / S
    seg = np.searchsorted(thu, a_j, side="right") - 1
    seg = np.clip(seg, 0, K - 1)
    fr = (a_j - thu[seg]) / dth[seg]
    Q = O[seg] * (1 - fr)[:, None] + O[(seg + 1) % K] * fr[:, None]
    NQ = _unit(NO[seg] * (1 - fr)[:, None] + NO[(seg + 1) % K] * fr[:, None])
    E = np.cos(a_j)[:, None] * uax + np.sin(a_j)[:, None] * vax
    hQ = (Q - N) @ nax
    h0 = np.maximum(np.minimum(h_seat, hQ - gap), hb + 0.5)
    P0 = N + h0[:, None] * nax + rn * E
    # the head's surface direction at the opening, in the column's own plane, leading on into the head
    W = np.cross(E, nax)
    n2 = NQ - (NQ * W).sum(1)[:, None] * W
    T = np.cross(n2, W)
    lead = Q - P0
    T = np.where(((T * lead).sum(1) < 0)[:, None], -T, T)
    tl = np.linalg.norm(T, axis=1)
    T = np.where((tl > 1e-6)[:, None], T / np.maximum(tl, 1e-9)[:, None], _unit(lead))
    L = np.linalg.norm(lead, axis=1)[:, None]
    P1 = P0 + kb * L * nax
    P2 = Q - kb * L * T
    rows = [N + hb * nax + rn * E, P0]
    for k in range(1, nb):
        u = k / nb
        rows.append((1 - u) ** 3 * P0 + 3 * (1 - u) ** 2 * u * P1 + 3 * (1 - u) * u ** 2 * P2 + u ** 3 * Q)
    # arc length down from the opening (the texture's v), per column
    arc = [np.zeros(S)]
    prev = Q
    for r_ in rows[::-1]:
        arc.append(arc[-1] + np.linalg.norm(r_ - prev, axis=1))
        prev = r_
    arc = arc[::-1]                                      # arc[i] for rows[i]; arc[-1] (zeros) for the opening
    grid = [[bm.verts.new(kit.B(list(p))) for p in r_] for r_ in rows]
    top = [bm.verts.new(kit.B(list(p))) for p in O]
    lt = bm.loops.layers.float.get("wag_neck_t") or bm.loops.layers.float.new("wag_neck_t")
    ls_ = bm.loops.layers.float.get("wag_neck_s") or bm.loops.layers.float.new("wag_neck_s")
    tv = {}                                              # (vertex) -> (turns, arc cm); turns unwrapped per face below
    for i, r_ in enumerate(grid):
        for j, v in enumerate(r_):
            tv[v] = ((a_j[j] - th[0]) / (2 * math.pi), float(arc[i][j]))
    for i, v in enumerate(top):
        tv[v] = ((thu[i] - th[0]) / (2 * math.pi), 0.0)
    mat_index = 0
    side_faces = []

    def side(vs):
        f = bm.faces.new(vs)
        f.smooth = True
        f.material_index = mat_index
        f[lay] = 1
        side_faces.append(f)
        return f

    for k in range(len(grid) - 1):
        for j in range(S):
            j2 = (j + 1) % S
            side([grid[k][j], grid[k][j2], grid[k + 1][j2], grid[k + 1][j]])
    # the last ring to the opening's own vertices, zipped by angle (no vertex lands on another's edge)
    last = grid[-1]
    aa = list(a_j - th[0]) + [2 * math.pi]
    bb = list(thu - th[0])
    i_ = j_ = 0
    while i_ < K or j_ < S:
        if j_ >= S or (i_ < K and bb[i_ + 1] <= aa[j_ + 1]):
            side([last[j_ % S], top[(i_ + 1) % K], top[i_]])
            i_ += 1
        else:
            side([last[j_], last[(j_ + 1) % S], top[i_ % K]])
            j_ += 1
    cb = bm.verts.new(kit.B(list(N + hb * nax)))
    for j in range(S):
        f = bm.faces.new([grid[0][(j + 1) % S], grid[0][j], cb])
        f.smooth = False
        f.material_index = mat_index
        f[lay] = 2
    # one winding for the whole neck (its faces are built with one circulation, the floor's against it): outward
    # if the bottom band, an upright cylinder, faces away from the axis; else every face turns over. (Testing each
    # face on its own fails where the curve lies nearly flat.)
    out_ = 0.0
    for f in side_faces[:S]:
        f.normal_update()
        fc = np.array([f.calc_center_median().x, f.calc_center_median().z, -f.calc_center_median().y]) / CM - N
        out_ += float(np.array([f.normal.x, f.normal.z, -f.normal.y]) @ (fc - (fc @ nax) * nax))
    if out_ < 0:
        for f in bm.faces:
            if f[lay]:
                f.normal_flip()
    # texture parameters per corner: turns round (continuous across each face) and arc cm down from the opening
    for f in side_faces:
        ts = [tv[lp.vert][0] for lp in f.loops]
        lo = min(ts)
        for lp in f.loops:
            t_ = tv[lp.vert][0]
            if t_ - lo > 0.5:
                t_ -= 1.0
            lp[lt] = t_
            lp[ls_] = tv[lp.vert][1]
    # the side's smooth normals: its faces' normals by area at each vertex; on the opening, the head's own
    vn = {}
    for f in side_faces:
        f.normal_update()
        ar = f.calc_area()
        for v in f.verts:
            vn[v] = vn.get(v, Vector()) + f.normal * ar
    for i, v in enumerate(top):
        vn[v] = Vector((NO[i][0], -NO[i][2], NO[i][1]))
    nkey = {(round(v.co.x, 7), round(v.co.y, 7), round(v.co.z, 7)): nv.normalized() for v, nv in vn.items()}
    bm.to_mesh(me)
    bm.free()
    me.update()
    # custom normals: the kept faces keep theirs (taken before the change, by position and face), the neck's own
    cn = _corner_normals(me)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    tagv = np.zeros(len(me.polygons), dtype=np.int64)
    me.attributes["wag_neck"].data.foreach_get("value", tagv)
    co = _vco(me)
    for p in me.polygons:
        if not tagv[p.index]:
            continue
        for li in range(p.loop_start, p.loop_start + p.loop_total):
            if tagv[p.index] == 2:
                cn[li] = np.array(p.normal)
                continue
            c3 = co[lv[li]]
            nv = nkey.get((round(c3[0], 7), round(c3[1], 7), round(c3[2], 7)))
            if nv is not None:
                cn[li] = np.array(nv)
    me.normals_split_custom_set([tuple(v) for v in _unit(cn)])
    me.update()
    front = float(np.max(hQ))
    st = _state(ctx)
    st["neck"] = {"turn_cm": float(2 * math.pi * rn), "arc_max_cm": float(max(a_.max() for a_ in arc))}
    kit.log(f"wag: neck remade: {n_gone} stub faces gone; a round neck of {S} columns, r {rn} cm from {hb} cm down "
            f"the socket to {h_seat} cm above its rim, then curving into the head's {K}-vertex opening along the head's "
            f"own surface (the opening is {float(np.min(hQ)):.2f} to {front:.2f} cm above the rim plane); "
            f"{len(side_faces)} side faces, arc up to {st['neck']['arc_max_cm']:.2f} cm")


def _ear_frame(E, pin):
    """An ear's principal axes as columns: long (toward its pin), wide (forward), thick (their cross product)."""
    C = E - E.mean(0)
    _, _, vt = np.linalg.svd(C, full_matrices=False)
    a1, a2 = vt[0].copy(), vt[1].copy()
    if (pin - E.mean(0)) @ a1 < 0:
        a1 = -a1
    if a2[2] < 0:
        a2 = -a2
    a2 = _unit(a2 - (a2 @ a1) * a1)
    return np.stack([a1, a2, np.cross(a1, a2)], 1)


def _ear_angles(a1, s):
    """Out from hanging (the long axis seen from the front, as the art director measured) and the tip's lean
    forward, in degrees; s = 1 for the left ear, -1 for the right."""
    return math.degrees(math.atan2(-s * a1[0], a1[1])), math.degrees(math.atan2(-a1[2], a1[1]))


def _hang_ears(kit, ctx):
    """Both ears end in mirror-image poses: each ear's principal frame turns on its pin onto the mean of the two
    (the right one mirrored), then both turn in toward the head by in_deg and swing by swing_deg (kit x)."""
    cfg = _cfg(ctx, "ears")
    bvh = _kit_bvh(ctx.parts["head"])
    skip = float(cfg.get("skip_near_pin_cm", 4.0))
    Mx = np.diag([-1.0, 1.0, 1.0])
    E, F, pins = {}, {}, {}
    for side in ("ear.L", "ear.R"):
        pins[side] = np.array(cfg["pins"][side], dtype=float)
        E[side] = _kit_verts(ctx.parts[side])
        F[side] = _ear_frame(E[side], pins[side])
    FRm = Mx @ F["ear.R"]
    FRm[:, 2] = np.cross(FRm[:, 0], FRm[:, 1])
    u, _, vt = np.linalg.svd(F["ear.L"] + FRm)
    if np.linalg.det(u @ vt) < 0:
        u[:, -1] *= -1
    Fmean = u @ vt
    res = {}
    worst = 1e9
    for side, s in (("ear.L", 1.0), ("ear.R", -1.0)):
        T = Fmean.copy()
        if s < 0:
            T = Mx @ T
            T[:, 2] = np.cross(T[:, 0], T[:, 1])
        Rz = np.array(Matrix.Rotation(math.radians(-s * float(cfg.get("in_deg", 0.0))), 3, "Z"))
        Rx = np.array(Matrix.Rotation(math.radians(float(cfg.get("swing_deg", 0.0))), 3, "X"))
        T = Rx @ Rz @ T
        R = T @ F[side].T
        pin = pins[side]
        _transform_rigid(ctx.parts[side], _kit_matrix(Matrix(R.tolist()), pin))
        P = _kit_verts(ctx.parts[side])
        far = np.linalg.norm(P - pin, axis=1) > skip
        c = float(_signed_dist(bvh, P[far]).min())
        worst = min(worst, c)
        o0, f0 = _ear_angles(F[side][:, 0], s)
        o1, f1 = _ear_angles(T[:, 0], s)
        turned = math.degrees(math.acos(float(np.clip((np.trace(R) - 1) / 2, -1.0, 1.0))))
        res[side] = {"was_out_deg": round(o0, 1), "was_forward_deg": round(f0, 1), "out_deg": round(o1, 1),
                     "forward_deg": round(f1, 1), "turned_deg": round(turned, 1), "clearance_cm": round(c, 2)}
    _state(ctx)["ears"] = res
    kit.log(f"wag: ears turned on their pins to mirror-image poses: {res}")
    if worst < float(cfg.get("clearance_cm", 0.0)):
        ctx.problems.warn(f"wag: an ear comes {worst:.2f} cm from the head (beyond {skip} cm from its pin)")


# ============================================================================================= texture
def _cap_kinds(kit, ctx, bc_px):
    """Which swatch each flat cap the split left takes (the domes have theirs): dark inside the neck socket (the
    socket's floor and the end of the head's neck stub sit in its shadow), brass where the kit's rim texel is
    brass, the blue otherwise (the leg sockets' rim texel is the dark gap, and the art director wants the caps the
    paint round them); caps on the ears whose rim texel is leather keep it. {(part, polygon): kind}."""
    h, w = bc_px.shape[:2]
    out = {}
    dk = _cfg(ctx, "texture", "dark_caps")
    if dk:
        dC = np.array(dk["centre"], dtype=float)
        dA = _unit(np.array(dk["axis"], dtype=float))
    for name in ("body", "head", "ear.L", "ear.R"):
        o = ctx.parts.get(name)
        if o is None:
            continue
        me = o.data
        uvl = me.uv_layers.active.data
        dome_kind = (_state(ctx).get("dome_kind") or {}).get(name, {})
        mw = o.matrix_world
        neck = np.zeros(len(me.polygons), dtype=np.int64)
        if "wag_neck" in me.attributes:
            me.attributes["wag_neck"].data.foreach_get("value", neck)
            me.attributes.remove(me.attributes["wag_neck"])
        for p in me.polygons:
            if p.index in dome_kind:
                out[(name, p.index)] = dome_kind[p.index]
                continue
            if neck[p.index] == 1:                 # the remade neck: the paint patch (_neck_uvs)
                _state(ctx).setdefault("neck_faces", {}).setdefault(name, []).append(p.index)
                continue
            if neck[p.index]:
                out[(name, p.index)] = "dark"
                continue
            if p.use_smooth:
                continue
            if dk and name in dk.get("parts", ["body", "head"]):
                fc = _to_kit(np.array(mw @ p.center)) - dC
                hh = float(fc @ dA)
                if (np.linalg.norm(fc - hh * dA) < float(dk["radius_cm"]) and float(dk["from_cm"]) < hh
                        < float(dk["to_cm"])):
                    out[(name, p.index)] = "dark"
                    continue
            u, v = uvl[p.loop_start].uv
            x, y = min(w - 1, max(0, int(u * w))), min(h - 1, max(0, int(v * h)))
            cl = _classes(bc_px[y, x, :3][None].astype(np.float64))
            if name.startswith("ear") and cl["leather"][0] > 0.5:
                continue
            out[(name, p.index)] = "brass" if cl["brass"][0] > 0.5 else "paint"
    return out


def _caps_to_swatches(kit, ctx, kinds, uv_of):
    counts = {}
    for (name, pi), kind in kinds.items():
        me = ctx.parts[name].data
        uvl = me.uv_layers.active.data
        p = me.polygons[pi]
        for li in range(p.loop_start, p.loop_start + p.loop_total):
            uvl[li].uv = uv_of[kind]
        counts[kind] = counts.get(kind, 0) + 1
    kit.log(f"wag: cap and dome faces to swatches: {counts}")


def _neck_uvs(kit, ctx):
    """The remade neck's UVs: round it (wag.neck.patch_cycles times the patch's width a turn) and down it from the
    head's opening, at the same scale both ways, into the paint patch; its corners carry their turns and arc length
    from _remake_neck. Faces across the patch's seam reach into its wrap pad."""
    st = _state(ctx)
    faces = st.get("neck_faces") or {}
    if not faces:
        return
    u0, v0, du, dv = st["patch_uv"]
    pw, pad = st["patch_px"][2], st["patch_px"][4]
    cycles = float(_cfg(ctx, "neck").get("patch_cycles", 2))
    cm_per_patch = st["neck"]["turn_cm"] / cycles
    reach = 0.0
    n = 0
    for name, idx in faces.items():
        me = ctx.parts[name].data
        tt = np.zeros(len(me.loops))
        ss = np.zeros(len(me.loops))
        me.attributes["wag_neck_t"].data.foreach_get("value", tt)
        me.attributes["wag_neck_s"].data.foreach_get("value", ss)
        uvl = me.uv_layers.active.data
        for pi in idx:
            p = me.polygons[pi]
            lis = list(range(p.loop_start, p.loop_start + p.loop_total))
            x = tt[lis] * cycles
            x = x - math.floor(float(x.min()))
            reach = max(reach, float(x.max()) - 1.0)
            for li, xu in zip(lis, x):
                uvl[li].uv = (u0 + du * float(xu), v0 + dv * (1.0 - min(float(ss[li]) / cm_per_patch, 1.0)))
            n += 1
    for o in ctx.parts.values():
        if o.type == "MESH":
            for a in ("wag_neck_t", "wag_neck_s"):
                if a in o.data.attributes:
                    o.data.attributes.remove(o.data.attributes[a])
    if reach * pw > pad - 1:
        ctx.problems.warn(f"wag: neck faces across the UV seam reach {reach * pw:.1f} px past the patch, more than its "
                          f"{pad} px wrap pad")
    kit.log(f"wag: neck: {n} faces in the paint patch, {cycles:g} patch widths round ({cm_per_patch:.1f} cm each, "
            f"{pw / cm_per_patch:.1f} px/cm), {st['neck']['arc_max_cm']:.1f} cm down at most")


def _texture(kit, ctx, rims):
    cfg = _cfg(ctx, "texture")
    body = ctx.parts["body"]
    imgs = _images(body)
    for need in ("basecolor", "mr"):
        if need not in imgs:
            raise kit.SpecError(f"wag: the Tripo material has no {need} map")
    bc_img, mr_img, n_img = imgs["basecolor"], imgs["mr"], imgs.get("normal")
    bc, mr = _pixels(bc_img), _pixels(mr_img)
    nm = _pixels(n_img) if n_img is not None else None
    h, w = bc.shape[:2]
    names = ["body", "head", "ear.L", "ear.R"]
    owner, face, pos = _raster(kit, [ctx.parts[n] for n in names], w, h)
    used = owner >= 0
    rgb = bc[..., :3].astype(np.float64)
    cl = _classes(rgb)
    # typical paint (the blue) and scuff, from the body and head
    bh = (owner == 0) | (owner == 1)
    pm = bh & (cl["paint"] > 0.9)
    paint_rgb = np.median(rgb[pm], axis=0)
    paint_rough = float(np.median(mr[..., 1][pm]))
    sm = bh & (cl["scuff"] > 0.9)
    scuff_rgb = np.median(rgb[sm], axis=0) if sm.sum() > 20 else np.array([0.72, 0.70, 0.64])
    brm = used & (cl["brass"] > 0.9)
    brass_rgb = np.median(rgb[brm], axis=0)
    kit.log(f"wag: texture {w}x{h}; paint {np.round(paint_rgb, 3).tolist()} rough {paint_rough:.3f} "
            f"({int(pm.sum())} texels); scuff {np.round(scuff_rgb, 3).tolist()} ({int(sm.sum())}); brass "
            f"{np.round(brass_rgb, 3).tolist()} ({int(brm.sum())})")
    st = _state(ctx)
    st["paint_rgb"] = paint_rgb.tolist()
    flat_n = np.array([0.5, 0.5, 1.0])

    def repaint(mask_w, colour, rough=None, flatten=True):
        m = mask_w > 1e-3
        a = mask_w[m][:, None]
        bc[..., :3][m] = bc[..., :3][m] * (1 - a) + colour[None, :] * a
        if rough is not None:
            mr[..., 1][m] = mr[..., 1][m] * (1 - a[:, 0]) + rough * a[:, 0]
        if flatten and nm is not None:
            nm[..., :3][m] = nm[..., :3][m] * (1 - a) + flat_n[None, :] * a
        return int(m.sum())

    # 1. round each eye hole: the colour of the paint just outside the rim (the dome takes it), and a soft band
    #    over the dark ring and the brass flecks Tripo painted at the hole's edge
    band = cfg.get("eye_band_cm", [0.35, 0.7])
    sample = cfg.get("eye_sample_cm", [0.5, 1.3])
    ring_rgb = {}
    done = {}
    Pk_all = np.nan_to_num(pos, nan=1e3).astype(np.float64)
    for nm_hole, rim in rims.items():
        if not nm_hole.startswith("eye"):
            continue
        own = owner == 1
        c = rim.mean(0)
        near = own & (np.linalg.norm(Pk_all - c, axis=-1) < 6.0)
        idx = np.argwhere(near)
        P = Pk_all[near]
        best = np.full(len(P), 1e9)
        for a, b in zip(rim, np.roll(rim, -1, axis=0)):
            ab = b - a
            t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-12), 0, 1)
            best = np.minimum(best, np.linalg.norm(P - (a + t[:, None] * ab), axis=1))
        # texels just outside the rim (outside: farther from the hole's middle than the rim)
        out_side = np.linalg.norm(P - c, axis=1) > np.linalg.norm(rim - c, axis=1).mean()
        ms = out_side & (best > sample[0]) & (best < sample[1]) & (cl["paint"][near] > 0.7)
        col = np.median(rgb[near][ms], axis=0) if ms.sum() > 10 else paint_rgb
        ring_rgb[nm_hole] = col
        wgt = (1 - _smoothstep(band[0], band[1], best)) * out_side
        mw_ = np.zeros((h, w))
        mw_[idx[:, 0], idx[:, 1]] = wgt
        done[nm_hole] = repaint(mw_, col, paint_rough)
    st["ring_rgb"] = {k: v.tolist() for k, v in ring_rgb.items()}
    # 2. the brass patch inside the front of the neck socket, painted the blue
    nk = _cfg(ctx, "texture", "neck")
    if nk:
        N = np.array(nk["centre"], dtype=float)
        n = _unit(np.array(nk["normal"], dtype=float))
        own = owner == 0
        Pk = np.nan_to_num(pos, nan=1e3).astype(np.float64)
        a = (Pk - N) @ n
        rho = np.linalg.norm((Pk - N) - a[..., None] * n, axis=-1)
        inside = own & (rho < float(nk["radius_cm"]) + 0.4) & (a < float(nk.get("above_cm", 0.6))) & \
            (a > -float(nk.get("depth_cm", 6.0)))
        wgt = inside * np.clip(cl["brass"] + cl["scuff"] * 0.0, 0, 1)
        wgt = np.where(inside, np.maximum(wgt, cl["dark"] * float(nk.get("dark_too", 0.0))), 0.0)
        done["neck"] = repaint(wgt, paint_rgb, paint_rough)
    # 2b. under each ear: the shadow Tripo painted where its ear lay and a dark plate, hidden while the ears hang and
    #     seen when they flap up in the bound: painted the head's blue where they are darker than the paint there
    ue = _cfg(ctx, "texture", "under_ears")
    if ue:
        own = owner == 1
        Pk = np.nan_to_num(pos, nan=1e3).astype(np.float64)
        _, _, vv0 = _hsv(rgb)
        lo, hi = (float(x) for x in ue.get("darker", [0.8, 0.97]))
        near_cm = float(ue.get("near_ear_cm", 2.5))
        skip = float(ue.get("skip_pin_cm", 1.8))
        reach = float(ue.get("reach_cm", 14.0))
        keep_eye = float(ue.get("eye_keep_cm", 0.8))
        for nm_hole, rim in rims.items():
            if nm_hole.startswith("eye"):
                c = rim.mean(0)
                own = own & (np.linalg.norm(Pk - c, axis=-1) > np.linalg.norm(rim - c, axis=1).max() + keep_eye)
        pins = _cfg(ctx, "ears")["pins"]
        for side in ("ear.L", "ear.R"):
            pin = np.array(pins[side], dtype=float)
            dp = np.linalg.norm(Pk - pin, axis=-1)
            zone = own & (dp < reach) & (dp > skip)
            idx = np.argwhere(zone)
            if not len(idx):
                continue
            bvh = _kit_bvh(ctx.parts[side])
            d = np.array([bvh.find_nearest(Vector(p))[3] for p in Pk[zone]])
            under = (1 - _smoothstep(0.7 * near_cm, near_cm, d)) * _smoothstep(skip, skip + 0.5, dp[zone])
            # the paint's own brightness and colour here, from its brighter (unshaded) texels under the ear
            ref = (under > 0.5) & (cl["paint"][zone] > 0.9)
            vref = float(np.percentile(vv0[zone][ref], 75)) if ref.sum() > 50 else float(paint_rgb.max())
            sel = ref & (vv0[zone] >= 0.97 * vref)
            col = np.median(rgb[zone][sel], axis=0) if sel.sum() > 20 else paint_rgb
            dark = (1 - _smoothstep(lo, hi, vv0[zone] / max(vref, 1e-6))) * (1 - cl["brass"][zone]) * \
                (1 - cl["leather"][zone])
            wgt = under * np.maximum(dark, cl["dark"][zone] * (1 - cl["leather"][zone]))
            mw_ = np.zeros((h, w))
            mw_[idx[:, 0], idx[:, 1]] = wgt
            done[side + " under"] = repaint(mw_, col, paint_rough)
    kit.log(f"wag: repainted texels {done}")
    # 3. free texture space: the legs' patch and the swatches (caps are sorted first: the patch may cover the
    #    texels the kit gave them)
    kinds = _cap_kinds(kit, ctx, bc)
    usedd = _dilate(used, int(cfg.get("margin_px", 4)))
    pt = cfg.get("patch_px", [160, 160])
    pw, ph = int(pt[0]), int(pt[1])
    pad = int(cfg.get("patch_pad_px", 12))
    xy = None
    while xy is None and pw >= 24:
        xy = _free_rect(usedd, pw + 2 * pad, ph + 2 * pad)
        if xy is None:
            pw, ph = int(pw * 0.9), int(ph * 0.9)
    if xy is None:
        raise kit.SpecError("wag: no free texture space for the legs' paint patch")
    x0, y0 = xy[0] + pad, xy[1] + pad
    rng = np.random.default_rng(int(cfg.get("seed", 8)))
    yy, xx = np.mgrid[0:ph, 0:pw].astype(np.float64)
    broad = np.zeros((ph, pw))
    for fx, fy, amp in ((1, 1, 1.0), (2, 1, 0.6), (1, 2, 0.6), (3, 2, 0.35), (2, 3, 0.35), (5, 4, 0.2)):
        ph1, ph2 = rng.uniform(0, 2 * math.pi, 2)
        broad += amp * np.sin(2 * math.pi * fx * xx / pw + ph1) * np.sin(2 * math.pi * fy * yy / ph + ph2)
    broad /= max(np.abs(broad).max(), 1e-9)
    grain = rng.normal(0, 1, (ph, pw))
    grain = (grain + np.roll(grain, 1, 0) + np.roll(grain, 1, 1) + np.roll(grain, -1, 0) + np.roll(grain, -1, 1)) / 5
    pl = _lin(paint_rgb)
    shade = 1.0 + float(cfg.get("patch_broad", 0.035)) * broad + float(cfg.get("patch_grain", 0.012)) * grain
    patch = pl[None, None, :] * shade[..., None]
    fleck = np.zeros((ph, pw))
    for _ in range(int(cfg.get("scuffs", 9))):
        cx, cy = rng.uniform(0, pw), rng.uniform(0, ph)
        rx, ry = rng.uniform(1.2, 3.2), rng.uniform(1.0, 2.6)
        ang = rng.uniform(0, math.pi)
        dx = (xx - cx + pw / 2) % pw - pw / 2
        dy = (yy - cy + ph / 2) % ph - ph / 2
        u = dx * math.cos(ang) + dy * math.sin(ang)
        v = -dx * math.sin(ang) + dy * math.cos(ang)
        rr = np.sqrt((u / rx) ** 2 + (v / ry) ** 2)
        blob = 1 - _smoothstep(0.55, 1.0, rr + 0.25 * np.sin(5 * np.arctan2(v, u) + rng.uniform(0, 6)))
        fleck = np.maximum(fleck, blob * rng.uniform(0.6, 0.95))
    sl = _lin(scuff_rgb)
    patch = patch * (1 - fleck[..., None]) + sl[None, None, :] * fleck[..., None]
    enc = _enc(patch)
    big = np.pad(enc, ((pad, pad), (pad, pad), (0, 0)), mode="wrap")
    ys, xs = slice(y0 - pad, y0 + ph + pad), slice(x0 - pad, x0 + pw + pad)
    bc[ys, xs, :3] = big
    bc[ys, xs, 3] = 1.0
    mr[ys, xs, 0] = 1.0
    mr[ys, xs, 1] = paint_rough
    mr[ys, xs, 2] = 0.0
    if nm is not None:
        nm[ys, xs, :3] = flat_n
    usedd[max(0, y0 - pad - 4):y0 + ph + pad + 4, max(0, x0 - pad - 4):x0 + pw + pad + 4] = True
    # one turn round a leg = pw texels (the pattern's period); faces across the seam reach into the wrap pad
    st["patch_uv"] = (x0 / w, (y0 + 0.5) / h, pw / w, (ph - 1.0) / h)
    st["patch_px"] = [x0, y0, pw, ph, pad]
    # swatches 8 x 8 px
    sw = {}
    dm = bh & (cl["dark"] > 0.9)
    dark_rgb = np.median(rgb[dm], axis=0) if dm.sum() > 20 else np.array([0.12, 0.12, 0.13])
    for kind, col in [("paint", paint_rgb), ("brass", brass_rgb), ("dark", dark_rgb)] + \
            [("ring:" + k, v) for k, v in ring_rgb.items()]:
        xy = _free_rect(usedd, 12, 12)
        if xy is None:
            raise kit.SpecError(f"wag: no free texture space for the {kind} swatch")
        sx, sy = xy[0] + 2, xy[1] + 2
        bc[sy:sy + 8, sx:sx + 8, :3] = col
        bc[sy:sy + 8, sx:sx + 8, 3] = 1.0
        mr[sy:sy + 8, sx:sx + 8, 0] = 1.0
        mr[sy:sy + 8, sx:sx + 8, 1] = float(cfg.get("dark_roughness", 0.85)) if kind == "dark" else paint_rough
        mr[sy:sy + 8, sx:sx + 8, 2] = 0.0
        if nm is not None:
            nm[sy:sy + 8, sx:sx + 8, :3] = flat_n
        usedd[sy - 4:sy + 12, sx - 4:sx + 12] = True
        sw[kind] = ((sx + 4.0) / w, (sy + 4.0) / h)
    st["swatch_uv"] = sw
    kit.log(f"wag: legs' paint patch {pw}x{ph} px at ({x0}, {y0}) from the bottom left; swatches {sw}")
    # 4. caps and domes take the swatches; the neck wears the patch
    _caps_to_swatches(kit, ctx, kinds, sw)
    _neck_uvs(kit, ctx)
    # 5. the material pass, from the base colour (after the repaints)
    rgb = bc[..., :3].astype(np.float64)
    cl = _classes(rgb)
    wb = cl["brass"]
    ears = (owner == 2) | (owner == 3)
    hh, _, vv = _hsv(rgb)
    wb = np.where(ears, wb * _smoothstep(26.0, 30.0, hh) * _smoothstep(0.40, 0.50, vv), wb)
    ws = cl["scuff"]
    # leather and dark and paint: metal 0, their roughness kept; brass metal 1 at about 0.34; scuffs bare tin
    br_rough = float(cfg.get("brass_roughness", 0.34))
    sc_rough = float(cfg.get("scuff_roughness", 0.45))
    sc_metal = float(cfg.get("scuff_metal", 1.0))
    base_rough = mr[..., 1].astype(np.float64)
    keep = 1 - wb - ws
    mr[..., 1] = np.clip(wb * br_rough + ws * sc_rough + np.clip(keep, 0, 1) * base_rough, 0.0, 1.0)
    mr[..., 2] = np.clip(wb * 1.0 + ws * sc_metal, 0.0, 1.0)
    # brass colour toward the kit's brass (linear ratio of medians), by brass weight
    target = np.array(kit.hex_rgb(cfg.get("brass_target", "#C49A52")))
    ratio = target / np.maximum(_lin(brass_rgb), 1e-6)
    share = float(cfg.get("brass_shift", 1.0))
    lin = _lin(rgb)
    fac = 1 + (ratio[None, None, :] - 1) * (wb[..., None] * share)
    bc[..., :3] = _enc(lin * fac)
    kit.log(f"wag: material pass: brass x{np.round(ratio, 3).tolist()} toward {cfg.get('brass_target', '#C49A52')} "
            f"(share {share}), metal 1 rough {br_rough}; scuffs metal {sc_metal} rough {sc_rough}; paint and "
            f"leather metal 0 (rough kept); brass texels {int((wb > 0.5).sum())}, scuff {int((ws > 0.5).sum())}")
    _store(kit, bc_img, bc)
    _store(kit, mr_img, mr)
    if nm is not None:
        _store(kit, n_img, nm)
    for m in body.data.materials:
        if m is None or m.get("kit_material") or not m.node_tree:
            continue
        bsdf = next((nd for nd in m.node_tree.nodes if nd.type == "BSDF_PRINCIPLED"), None)
        if bsdf is not None and not bsdf.inputs["Metallic"].is_linked:
            bsdf.inputs["Metallic"].default_value = 0.0


def _fix_normals(kit, ctx):
    """Vertex normals Tripo left pointing away from the surface round them (more than max_dev_deg from the
    area-weighted normal of the faces at that point, where those faces are themselves within spread_deg of it, so
    real creases are left alone) take that face normal. Tripo's mesh is split at UV seams, so faces are gathered by
    position."""
    cfg = _cfg(ctx, "normals")
    if not cfg:
        return
    max_dev = math.radians(float(cfg.get("max_dev_deg", 90.0)))
    spread = math.radians(float(cfg.get("spread_deg", 50.0)))
    fixed = {}
    for name in cfg.get("parts", ["head"]):
        me = ctx.parts[name].data
        cn = _corner_normals(me)
        co = _vco(me)
        key = {}
        vk = np.array([key.setdefault(tuple(q), len(key)) for q in np.round(co * 1e5).astype(np.int64)])
        fn = np.empty(len(me.polygons) * 3)
        me.polygons.foreach_get("normal", fn)
        fn = fn.reshape(-1, 3)
        fa = np.empty(len(me.polygons))
        me.polygons.foreach_get("area", fa)
        ls = np.empty(len(me.polygons), dtype=np.int64)
        lt = np.empty(len(me.polygons), dtype=np.int64)
        me.polygons.foreach_get("loop_start", ls)
        me.polygons.foreach_get("loop_total", lt)
        lv = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get("vertex_index", lv)
        lf = np.zeros(len(me.loops), dtype=np.int64)
        for i in range(len(me.polygons)):
            lf[ls[i]:ls[i] + lt[i]] = i
        acc = np.zeros((len(key), 3))
        np.add.at(acc, vk[lv], fn[lf] * fa[lf, None])
        mean = _unit(acc)
        smin = np.ones(len(key))
        np.minimum.at(smin, vk[lv], (fn[lf] * mean[vk[lv]]).sum(1))
        dev = (cn * mean[vk[lv]]).sum(1)
        bad = (dev < math.cos(max_dev)) & (smin[vk[lv]] > math.cos(spread))
        if bad.any():
            cn2 = cn.copy()
            cn2[bad] = mean[vk[lv[bad]]]
            me.normals_split_custom_set([tuple(v) for v in cn2])
            me.update()
            P = _kit_verts(ctx.parts[name])[lv[bad]]
            fixed[name] = sorted(set(tuple(np.round(p, 1).tolist()) for p in P))
    kit.log(f"wag: vertex normals pointing away from their faces, now on them: {fixed or 'none'}")


def after_tripo(kit, ctx):
    _drop_old_legs(kit, ctx)
    _fix_normals(kit, ctx)
    _straighten_head(kit, ctx)
    _hang_ears(kit, ctx)
    _remake_neck(kit, ctx)
    dm = _cfg(ctx, "domes")
    rims = {}
    by_part = {}
    for hole in dm.get("holes", []):
        by_part.setdefault(hole["part"], []).append(hole)
    for part, holes in by_part.items():
        rims.update(_domes(kit, ctx, part, holes, rings=int(dm.get("rings", 3))))
    _state(ctx)["rims"] = {k: v.tolist() for k, v in rims.items()}
    _texture(kit, ctx, rims)


# ===================================================================================== signed distances
def _smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    hh = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - hh) + a * hh - k * hh * (1 - hh)


def _smax(a, b, k):
    return -_smin(-a, -b, k)


def _sd_rcyl(P, c, axis, r, half, rr):
    """Rounded cylinder: centre c, unit axis, radius r, half length, edge radius rr."""
    q = P - c
    ax = np.asarray(axis, dtype=float)
    t = q @ ax
    radial = np.linalg.norm(q - t[:, None] * ax, axis=1)
    d0 = radial - r + rr
    d1 = np.abs(t) - half + rr
    return np.minimum(np.maximum(d0, d1), 0) + np.sqrt(np.maximum(d0, 0) ** 2 + np.maximum(d1, 0) ** 2) - rr


def _sd_round_cone(P, a, b, r1, r2):
    a = np.asarray(a, dtype=float)
    b = np.asarray(b, dtype=float)
    ba = b - a
    l2 = ba @ ba
    rr = r1 - r2
    a2 = l2 - rr * rr
    il2 = 1.0 / l2
    pa = P - a
    y = pa @ ba
    z = y - l2
    x2 = ((pa * l2 - np.outer(y, ba)) ** 2).sum(1)
    y2 = y * y * l2
    z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    d_top = np.sqrt(x2 + z2) * il2 - r2
    d_bot = np.sqrt(x2 + y2) * il2 - r1
    d_mid = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - r1
    return np.where(np.sign(z) * a2 * z2 > k, d_top, np.where(np.sign(y) * a2 * y2 < k, d_bot, d_mid))


def _sd_ellipsoid(P, c, r):
    q = P - np.asarray(c, dtype=float)
    r = np.asarray(r, dtype=float)
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.linalg.norm(q / (r * r), axis=1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def _sd_capsule(P, a, b, r):
    a = np.asarray(a, dtype=float)
    b = np.asarray(b, dtype=float)
    pa = P - a
    ba = b - a
    t = np.clip((pa @ ba) / (ba @ ba), 0, 1)
    return np.linalg.norm(pa - t[:, None] * ba, axis=1) - r


def _gradient(fn, P, eps=1e-3):
    g = np.zeros_like(P)
    for i in range(3):
        d = np.zeros(3)
        d[i] = eps
        g[:, i] = (fn(P + d) - fn(P - d)) / (2 * eps)
    return g


def _project(fn, P, steps=3):
    for _ in range(steps):
        f = fn(P)
        g = _gradient(fn, P)
        P = P - (f / np.maximum((g * g).sum(1), 1e-9))[:, None] * g
    return P


def _surface_nets(fn, lo, hi, h):
    """Quads on the zero set of fn over the box lo..hi (cm), cell h. Returns (V, Q) with outward winding."""
    lo = np.asarray(lo, dtype=float) - 2 * h
    hi = np.asarray(hi, dtype=float) + 2 * h
    n = np.ceil((hi - lo) / h).astype(int) + 1
    xs = [lo[i] + h * np.arange(n[i]) for i in range(3)]
    X, Y, Z = np.meshgrid(xs[0], xs[1], xs[2], indexing="ij")
    F = fn(np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1)).reshape(n)
    ins = F < 0
    nx, ny, nz = n
    corners = [(0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 0), (0, 0, 1), (1, 0, 1), (0, 1, 1), (1, 1, 1)]
    cnt = np.zeros((nx - 1, ny - 1, nz - 1), dtype=np.int8)
    for a, b, c in corners:
        cnt += ins[a:nx - 1 + a, b:ny - 1 + b, c:nz - 1 + c]
    act = (cnt > 0) & (cnt < 8)
    cid = -np.ones(act.shape, dtype=np.int64)
    A = np.argwhere(act)
    cid[act] = np.arange(len(A))
    acc = np.zeros((len(A), 3))
    num = np.zeros(len(A))
    i, j, k = A[:, 0], A[:, 1], A[:, 2]
    edges = [((0, 0, 0), (1, 0, 0)), ((0, 1, 0), (1, 1, 0)), ((0, 0, 1), (1, 0, 1)), ((0, 1, 1), (1, 1, 1)),
             ((0, 0, 0), (0, 1, 0)), ((1, 0, 0), (1, 1, 0)), ((0, 0, 1), (0, 1, 1)), ((1, 0, 1), (1, 1, 1)),
             ((0, 0, 0), (0, 0, 1)), ((1, 0, 0), (1, 0, 1)), ((0, 1, 0), (0, 1, 1)), ((1, 1, 0), (1, 1, 1))]
    for a, b in edges:
        fa = F[i + a[0], j + a[1], k + a[2]]
        fb = F[i + b[0], j + b[1], k + b[2]]
        m = (fa < 0) != (fb < 0)
        t = fa[m] / (fa[m] - fb[m])
        pa = np.stack([i[m] + a[0], j[m] + a[1], k[m] + a[2]], 1).astype(float)
        pb = np.stack([i[m] + b[0], j[m] + b[1], k[m] + b[2]], 1).astype(float)
        acc[m] += pa + (pb - pa) * t[:, None]
        num[m] += 1
    V = lo + h * acc / np.maximum(num, 1)[:, None]
    quads = []
    s = ins[:-1, 1:-1, 1:-1] != ins[1:, 1:-1, 1:-1]
    E = np.argwhere(s)
    ii, jj, kk = E[:, 0], E[:, 1] + 1, E[:, 2] + 1
    quads.append(np.stack([cid[ii, jj - 1, kk - 1], cid[ii, jj, kk - 1], cid[ii, jj, kk], cid[ii, jj - 1, kk]], 1))
    s = ins[1:-1, :-1, 1:-1] != ins[1:-1, 1:, 1:-1]
    E = np.argwhere(s)
    ii, jj, kk = E[:, 0] + 1, E[:, 1], E[:, 2] + 1
    quads.append(np.stack([cid[ii - 1, jj, kk - 1], cid[ii - 1, jj, kk], cid[ii, jj, kk], cid[ii, jj, kk - 1]], 1))
    s = ins[1:-1, 1:-1, :-1] != ins[1:-1, 1:-1, 1:]
    E = np.argwhere(s)
    ii, jj, kk = E[:, 0] + 1, E[:, 1] + 1, E[:, 2]
    quads.append(np.stack([cid[ii - 1, jj - 1, kk], cid[ii, jj - 1, kk], cid[ii, jj, kk], cid[ii - 1, jj, kk]], 1))
    Q = np.vstack(quads)
    Q = Q[(Q >= 0).all(1)]
    V = _project(fn, V, 2)
    # outward winding: the quad's normal along the field's gradient
    c = V[Q].mean(1)
    nq = np.cross(V[Q[:, 2]] - V[Q[:, 0]], V[Q[:, 3]] - V[Q[:, 1]])
    g = _gradient(fn, c)
    flip = (nq * g).sum(1) < 0
    Q[flip] = Q[flip][:, ::-1]
    return V, Q


def _sdf_object(name, fn, lo, hi, h, tris, material, flip_x=False):
    """A smooth mesh object (Blender world = kit coordinates via KIT_LOCAL, identity frame) of the zero set of fn
    (kit cm), reduced to about `tris` triangles, with normals from the field. flip_x mirrors it to Wag's right."""
    V, Q = _surface_nets(fn, lo, hi, h)
    me = bpy.data.meshes.new(name)
    Vb = _to_blender(V * np.array([-1.0 if flip_x else 1.0, 1.0, 1.0]))
    faces = Q[:, ::-1].tolist() if flip_x else Q.tolist()
    me.from_pydata(Vb.tolist(), [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method="SHORT_EDGE")
    bm.to_mesh(me)
    bm.free()
    n0 = len(me.polygons)
    if tris and n0 > tris:
        mod = o.modifiers.new("dec", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = float(tris) / n0
        mod.use_collapse_triangulate = True
        deps = bpy.context.evaluated_depsgraph_get()
        me2 = bpy.data.meshes.new_from_object(o.evaluated_get(deps))
        o.modifiers.remove(mod)
        old = o.data
        o.data = me2
        bpy.data.meshes.remove(old)
        me = o.data
        me.name = name
    # back onto the surface and normals from the field
    sx = np.array([-1.0 if flip_x else 1.0, 1.0, 1.0])
    kv = _to_kit(_vco(me)) * sx
    kv = _project(fn, kv, 3)
    me.vertices.foreach_set("co", _to_blender(kv * sx).ravel())
    me.update()
    g = _unit(_gradient(fn, kv)) * sx
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    nb = _to_blender(g)[lv] / CM
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.normals_split_custom_set([tuple(v) for v in _unit(nb)])
    me.materials.append(material)
    me.update()
    return o, kv * sx, n0


# ================================================================================================ legs
def _leg_fn(L):
    """The leg's field in kit cm, built for the left side (x > 0): drum on the hinge, tapered shank, paw."""
    hinge = np.array(L["hinge"], dtype=float)
    dr = L["drum"]
    sh = L["shank"]
    ft = L["foot"]
    k1 = float(L.get("blend_drum_cm", 1.0))
    k2 = float(L.get("blend_foot_cm", 1.4))
    sole_k = float(L.get("sole_round_cm", 0.5))
    ew = float(sh.get("z_scale", 1.1))
    x_in, x_out = float(dr["x_in"]), float(dr["x_out"])
    dc = np.array([(x_in + x_out) / 2, hinge[1], hinge[2]])
    half = (x_out - x_in) / 2
    a = np.array(sh["top"], dtype=float)
    b = np.array(sh["bottom"], dtype=float)
    fc = np.array(ft["centre"], dtype=float)
    fr = np.array(ft["radii"], dtype=float)

    def fn(P):
        d_drum = _sd_rcyl(P, dc, (1.0, 0.0, 0.0), float(dr["radius"]), half, float(dr.get("round", 0.8)))
        Q = P.copy()
        Q[:, 2] = a[2] + (P[:, 2] - a[2]) / ew
        bq = b.copy()
        bq[2] = a[2] + (b[2] - a[2]) / ew
        d_shank = _sd_round_cone(Q, a, bq, float(sh["r_top"]), float(sh["r_bottom"]))
        d_foot = _smax(_sd_ellipsoid(P, fc, fr), -P[:, 1], sole_k)
        d = _smin(d_drum, d_shank, k1)
        d = _smin(d, d_foot, k2)
        return _smax(d, -P[:, 1], 0.15)

    return fn


def _leg_uvs(kit, ctx, o, kv, L, flip, turn):
    """Cylindrical UVs round the leg's upright axis into the paint patch (u round, v down the leg)."""
    st = _state(ctx)
    u0, v0, du, dv = st["patch_uv"]
    me = o.data
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    sx = -1.0 if flip else 1.0
    ax = np.array(L["shank"]["top"], dtype=float)
    ax[0] *= sx
    ang = np.arctan2(kv[:, 0] - ax[0], kv[:, 2] - ax[2]) / (2 * math.pi)
    uu = (ang + 0.5 + turn) % 1.0
    top = float(L["hinge"][1]) + float(L["drum"]["radius"])
    vv = np.clip((top - kv[:, 1]) / top, 0, 1)
    uvl = me.uv_layers.new(name="UVMap") if not me.uv_layers else me.uv_layers.active
    uvs = np.zeros((len(me.loops), 2))
    lt = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_total", lt)
    ls = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_start", ls)
    reach = 0.0
    pad = st["patch_px"][4]
    max_span = (pad - 1.0) / st["patch_px"][2]       # in turns: a face across the seam stays inside the wrap pad
    squashed = 0
    for s0, t0 in zip(ls.tolist(), lt.tolist()):
        us = uu[lv[s0:s0 + t0]].copy()
        if us.max() - us.min() > 0.5:
            us[us < 0.5] += 1.0
        if us.max() - us.min() > max_span:
            # faces round the projection's poles (the drum's top and ends, the middle of the sole) span much of a
            # turn: they take one column of the patch (it is plain enamel there)
            us[:] = us.mean() % 1.0
            squashed += 1
        reach = max(reach, float(us.max()) - 1.0)
        uvs[s0:s0 + t0, 0] = u0 + du * us
        uvs[s0:s0 + t0, 1] = v0 + dv * (1.0 - vv[lv[s0:s0 + t0]])
    uvl.data.foreach_set("uv", uvs.ravel())
    if reach * st["patch_px"][2] > pad - 1:
        ctx.problems.warn(f"wag: {o.name}: faces across the UV seam reach {reach * st['patch_px'][2]:.1f} px past "
                          f"the patch, more than its {pad} px wrap pad")
    return squashed


def build_leg(kit, ctx, name, part):
    cfg = _cfg(ctx, "legs")
    side = name.split(".")[1]           # FL, FR, BL, BR
    pair = "front" if side[0] == "F" else "back"
    flip = side[1] == "R"
    L = cfg[pair]
    fn = _leg_fn(L)
    hinge = np.array(L["hinge"], dtype=float)
    r = float(L["drum"]["radius"])
    sh, ft = L["shank"], L["foot"]
    fc, fr = np.array(ft["centre"], dtype=float), np.array(ft["radii"], dtype=float)
    a, b = np.array(sh["top"], dtype=float), np.array(sh["bottom"], dtype=float)
    rs = max(float(sh["r_top"]), float(sh["r_bottom"])) * float(sh.get("z_scale", 1.1))
    lo = np.minimum.reduce([np.array([float(L["drum"]["x_in"]), hinge[1] - r, hinge[2] - r]), a - rs, b - rs,
                            fc - fr]) - 0.6
    hi = np.maximum.reduce([np.array([float(L["drum"]["x_out"]), hinge[1] + r, hinge[2] + r]), a + rs, b + rs,
                            fc + fr]) + 0.6
    lo[1] = -0.3
    mat = _tripo_material(ctx)
    o, kv, n0 = _sdf_object(name + "-shape", fn, lo, hi, float(cfg.get("grid_cm", 0.22)),
                            int(cfg.get("triangles", 520)), mat, flip_x=flip)
    turn = float((cfg.get("uv_turn") or {}).get(side, 0.0))
    squashed = _leg_uvs(kit, ctx, o, kv, L, flip, turn)
    # the brass cap on the shoulder's outer face: a lathe about local y, local y outward
    cp = L["cap"]
    sx = -1.0 if flip else 1.0
    v, f = kit.lathe_pieces([tuple(p) for p in cp["profile"]], int(cp.get("segments", 20)))
    base = [sx * (float(L["drum"]["x_out"]) - float(cp.get("sink_cm", 0.25))), float(hinge[1]), float(hinge[2])]
    vk = kit.place_local(v, base, [0.0, 0.0, sx], [sx, 0.0, 0.0], [0.0, 1.0, 0.0])
    cap = kit.mesh_object(name + "-cap", [(vk, f, cp.get("material", "brass"))], smooth_deg=50)
    kit.log(f"wag: {name}: {n0} -> {len(o.data.polygons)} leg triangles ({squashed} round the UV poles on one "
            f"column) + {len(cap.data.polygons)} cap faces")
    return [o, cap]


# ================================================================================================ bone
def _bone_fn(b, v_c):
    half = float(b["bar_half_cm"])
    rb = float(b["bar_radius_cm"])
    rk = float(b["knob_radius_cm"])
    s = float(b["knob_offset_cm"])
    k = float(b.get("blend_cm", 0.8))
    knobs = [np.array([sgn * half, v_c + off, 0.0]) for sgn in (-1, 1) for off in (-s, s)]

    def fn(P):
        d = _sd_capsule(P, np.array([-half, v_c, 0.0]), np.array([half, v_c, 0.0]), rb)
        for c in knobs:
            d = _smin(d, np.linalg.norm(P - c, axis=1) - rk, k)
        return d

    ext = np.array([half + rk + 0.4, s + rk + 0.4, rk + 0.4])
    return fn, np.array([0.0, v_c, 0.0]) - ext, np.array([0.0, v_c, 0.0]) + ext


def _rebuild_bone(kit, ctx):
    k = ctx.spec["key"]
    b = _cfg(ctx, "bone")
    key = ctx.parts["key"]
    M = key.matrix_world.copy()
    shank = float(k.get("shank_cm", 2.4))
    lc = float(k.get("collar_cm", 1.0))
    top = shank + lc * 0.3
    v_c = top + float(b["bar_radius_cm"]) - float(b.get("shank_into_bar_cm", 0.4))
    fn, lo, hi = _bone_fn(b, v_c)
    # the bone is meshed in key-local cm (u = local x, v = local y along the shank, w = local z)
    V, Q = _surface_nets(fn, lo, hi, float(b.get("grid_cm", 0.16)))
    me = bpy.data.meshes.new("bone-tmp")
    me.from_pydata([tuple(KIT_LOCAL @ Vector(p)) for p in V], [], Q.tolist())
    me.update()
    tmp = bpy.data.objects.new("bone-tmp", me)
    bpy.context.scene.collection.objects.link(tmp)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method="SHORT_EDGE")
    bm.to_mesh(me)
    bm.free()
    n0 = len(me.polygons)
    tris = int(b.get("triangles", 600))
    if n0 > tris:
        mod = tmp.modifiers.new("dec", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = tris / n0
        mod.use_collapse_triangulate = True
        deps = bpy.context.evaluated_depsgraph_get()
        me2 = bpy.data.meshes.new_from_object(tmp.evaluated_get(deps))
        tmp.modifiers.remove(mod)
        tmp.data = me2
        bpy.data.meshes.remove(me)
        me = me2
    inv = KIT_LOCAL.inverted()
    loc = np.array([list(inv @ v.co) for v in me.vertices])
    loc = _project(fn, loc, 3)
    me.vertices.foreach_set("co", np.array([list(KIT_LOCAL @ Vector(p)) for p in loc]).ravel())
    me.update()
    g = _unit(_gradient(fn, loc))
    gb = np.stack([g[:, 0], -g[:, 2], g[:, 1]], 1)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.normals_split_custom_set([tuple(v) for v in gb[lv]])
    me.materials.append(kit.material(k.get("material", "brass")))
    me.update()
    tmp.matrix_world = M
    # the kit's shank, kept
    collar_p, key_p = kit.key_pieces(k)
    sv, sf, smat = key_p[0]
    shank_o = kit.mesh_object("key-shank", [(sv, sf, smat)], frame=M, local=True, smooth_deg=40)
    old = key.data
    joined = kit.join_objects([shank_o, tmp], "key-new")
    key.data = joined.data
    bpy.data.objects.remove(joined, do_unlink=True)
    bpy.data.meshes.remove(old)
    key.data.name = "key"
    kit.log(f"wag: bone bow: {n0} -> {len(me.polygons)} triangles; bar {2 * float(b['bar_half_cm']):.1f} cm, knobs "
            f"r {b['knob_radius_cm']} cm; centre {v_c:.2f} cm up the shank")


def after_parts(kit, ctx):
    _rebuild_bone(kit, ctx)
