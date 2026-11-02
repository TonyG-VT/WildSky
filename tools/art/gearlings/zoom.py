"""Zoom (gearling.07): its own steps for the Gearling kit (tools/art/gearling_kit.py).

The kit runs these from Zoom's spec (art/3d/gearlings/specs/zoom.json); the spec's "zoom" block holds their numbers.

after_tripo
  1. Rear wheels. Tripo made one usable rear wheel (the left one), toed out about 35 degrees and floating 1.6 cm over
     the floor, with an axle stub running into the hull (its right wheel sits mid-hull and is removed). The left wheel
     is fitted (axle from its faces' normal lines), its axle moved to the middle of its tyre and the tyre trued round
     (_centre_shift, round_wheel: as Tripo made it, it would ride up and down 2.5 mm drawn as it rolls, its hub
     wobbling), squared to the hull (axle along x), stood on the floor, its inward stub cut off at the hub, and
     mirrored for the right wheel: the 3D step's mirrored pair. Their distance from the centre
     line is the smallest that keeps both tyres clear of the hull (the hull's right side is fuller than its left).
  2. The wheel's inner face, which faced the hull in Tripo's bake, takes the texture of its outer face (mirrored,
     normal map included), so all three wheels read the same from either side.
  3. Front wheel. Tripo fused the top of its front wheel into the caster, so a spinning copy would show a notch: the
     caster is remade (build_caster) and its wheel is a smaller copy of the rear wheel, on the centre line, at the
     place where the caster's crown clears the hull at any steering angle the spec allows.
  4. Clean-up of the marks Tripo baked where removed parts touched the hull (the old caster, the old right wheel, the
     axle stubs, the old clew post, whose socket a spec region rule cuts away, a sliver by the right eye): each mark
     takes texture from a clean place on the hull
     (its mirror image or a short slide along the planks; normal map turned into the target's own frame), and the
     kit's caps over those holes are mapped onto that same place, joined to the hull and smoothed with the hull's own
     shading normals, so they read as hull rather than as flat patches.
  5. Material pass on Tripo's one texture set (metal-roughness map: green roughness, blue metal): brass metal 1 at a
     roughness about 0.36, varnished wood and dark wood metal 0 at a satin roughness.
  6. The hull is stretched to the design's length (stretch_hull, DC-04): Tripo's hull is 30.1 cm long drawn, the
     design's 34. Everything above is fitted to Tripo's hull first; then the hull is lengthened along z at the same
     height and width, the wheels move with it, and the places measured from it are stretched to match.
build_running_gear  the rear axle with its two hangers (static, on the root with the rear wheels; the hangers' tops sit
                    inside the hull so the hull can lean without opening a gap).
build_caster        the steering caster: kingpin, crown, two legs and axle pin (all turn about the vertical kingpin), and
                    a static brass flange where the kingpin enters the hull.
build_rig           the remade mast and sail: a wooden mast with a brass ball finial on a brass hinge barrel (the mast
                    folds about it), the sail one stiff, gently curved panel of woven canvas with an ochre band along its
                    foot (its own small texture set, painted here), and the static brass mast step on the old mast ring.
The perch clip's order (the sail swings across first, then the mast folds; folding both at once would pass the
sail through the hull) is the spec's perch_pose ease_s, which the kit keys.

Coordinates are the kit's: centimetres, x = Zoom's left, y up, z forward, origin at the floor centre.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
from mathutils.interpolate import poly_3d_calc

# kit vector -> Blender vector (before the cm -> m scale): Blender (x, y, z) = kit (x, -z, y)
_C = np.array([[1.0, 0.0, 0.0], [0.0, 0.0, -1.0], [0.0, 1.0, 0.0]])


# ================================================================================================== helpers
def _unit(v):
    v = np.asarray(v, dtype=float)
    return v / np.linalg.norm(v)


def _perp(a):
    a = _unit(a)
    ref = np.array([0.0, 1.0, 0.0]) if abs(a[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
    p = np.cross(a, ref)
    return p / np.linalg.norm(p)


def _rot(axis, deg):
    """Right-handed rotation matrix about a kit axis."""
    x, y, z = _unit(axis)
    t = math.radians(deg)
    c, s, k = math.cos(t), math.sin(t), 1.0 - math.cos(t)
    return np.array([[c + x * x * k, x * y * k - z * s, x * z * k + y * s],
                     [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
                     [z * x * k - y * s, z * y * k + x * s, c + z * z * k]])


def _rot_between(a, b):
    a, b = _unit(a), _unit(b)
    v = np.cross(a, b)
    s = float(np.linalg.norm(v))
    c = float(a @ b)
    if s < 1e-9:
        return np.eye(3) if c > 0 else _rot(_perp(a), 180.0)
    return _rot(v / s, math.degrees(math.atan2(s, c)))


def _kit_points(kit, obj):
    co = kit.mesh_np(obj)
    return np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / kit.CM


def _face_centres_kit(kit, obj):
    c = kit.face_centres(obj)
    return np.stack([c[:, 0], c[:, 2], -c[:, 1]], 1) / kit.CM


def _blender_matrix(kit, M3, t_cm):
    """Blender 4x4 matrix of the kit-space map p -> M3 p + t (p in cm)."""
    Mb = _C @ np.asarray(M3, dtype=float) @ _C.T
    M = Matrix.Identity(4)
    for i in range(3):
        for j in range(3):
            M[i][j] = float(Mb[i, j])
    M.translation = Vector((_C @ np.asarray(t_cm, dtype=float)) * kit.CM)
    return M


def _vertex_normals(me):
    """Each vertex's shading normal: the mean of its corners' normals (Tripo's are per vertex)."""
    n_loops = len(me.loops)
    cn = np.empty(n_loops * 3)
    me.corner_normals.foreach_get("vector", cn)
    lv = np.empty(n_loops, dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    acc = np.zeros((len(me.vertices), 3))
    np.add.at(acc, lv, cn.reshape(-1, 3))
    return acc / np.maximum(np.linalg.norm(acc, axis=1, keepdims=True), 1e-12)


def _transform_part(kit, obj, M3, t_cm):
    """Move a Tripo part in kit space (rotation, mirror or scale) and keep Tripo's shading normals: read per vertex
    before the move, carried with it (inverse transpose) and written back. A mirror also reverses the winding."""
    me = obj.data
    vn = _vertex_normals(me)
    M = _blender_matrix(kit, M3, t_cm)
    me.transform(M)
    A = np.array(M.to_3x3())
    vn = vn @ np.linalg.inv(A)          # rows: n' = inv(A)^T n
    vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12)
    if np.linalg.det(A) < 0:
        me.flip_normals()
    me.normals_split_custom_set_from_vertices([tuple(v) for v in vn])
    me.update()


def _smoothstep(e0, e1, x):
    t = np.clip((np.asarray(x, dtype=float) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def _store(kit, img, a):
    img.pixels.foreach_set(np.clip(a, 0.0, 1.0).astype(np.float32).ravel())
    kit._repack_png(img)


def _encode_srgb(lin):
    lin = np.clip(lin, 0.0, 1.0)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1.0 / 2.4) - 0.055)


def tripo_images(obj):
    """The Tripo texture set's images by role (basecolor, normal, metallic-roughness)."""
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


def _uvs(me):
    uv = me.uv_layers.active.data
    a = np.empty(len(uv) * 2)
    uv.foreach_get("uv", a)
    return a.reshape(-1, 2)


def _raster(kit, obj, w, h, keep_face=None):
    """The texels obj's faces cover: each texel's face (-1 for none) and its surface point in kit cm. keep_face:
    optional per-face booleans; the other faces are skipped."""
    me = obj.data
    me.calc_loop_triangles()
    uvs = _uvs(me)
    kc = _kit_points(kit, obj)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    tris = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("loops", tris)
    tris = tris.reshape(-1, 3)
    polys = np.empty(len(me.loop_triangles), dtype=np.int64)
    me.loop_triangles.foreach_get("polygon_index", polys)
    owner = np.full((h, w), -1, dtype=np.int32)
    pos = np.full((h, w, 3), np.nan, dtype=np.float32)
    for ti in range(len(tris)):
        if keep_face is not None and not keep_face[polys[ti]]:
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
        ins = (l1 >= -1e-3) & (l2 >= -1e-3) & (l3 >= -1e-3)
        if not ins.any():
            continue
        P = kc[lv[L]]
        p = l1[..., None] * P[0] + l2[..., None] * P[1] + l3[..., None] * P[2]
        sub = pos[y0:y1 + 1, x0:x1 + 1]
        sub[ins] = p[ins]
        osub = owner[y0:y1 + 1, x0:x1 + 1]
        osub[ins] = polys[ti]
    return owner, pos


def _face_frames(obj):
    """Each polygon's tangent frame (T, B, N), unit, in world space: T and B follow the UVs' u and v (as the
    exporter's tangents do), N is the face normal."""
    me = obj.data
    me.calc_loop_triangles()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3) @ np.array(obj.matrix_world.to_3x3()).T
    uvs = _uvs(me)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    tris = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("loops", tris)
    tris = tris.reshape(-1, 3)
    polys = np.empty(len(me.loop_triangles), dtype=np.int64)
    me.loop_triangles.foreach_get("polygon_index", polys)
    p = co[lv[tris]]
    t = uvs[tris]
    e1, e2 = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
    d1, d2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
    r = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    r = np.where(np.abs(r) < 1e-14, 1e-14, r)
    T = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / r[:, None]
    Bt = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / r[:, None]
    n = len(me.polygons)
    Tp = np.zeros((n, 3))
    Bp = np.zeros((n, 3))
    np.add.at(Tp, polys, T / np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12))
    np.add.at(Bp, polys, Bt / np.maximum(np.linalg.norm(Bt, axis=1, keepdims=True), 1e-12))
    N = np.empty(n * 3)
    me.polygons.foreach_get("normal", N)
    N = N.reshape(-1, 3) @ np.array(obj.matrix_world.to_3x3()).T
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    Tp -= N * np.sum(Tp * N, 1, keepdims=True)
    Tp /= np.maximum(np.linalg.norm(Tp, axis=1, keepdims=True), 1e-12)
    sign = np.where(np.sum(np.cross(N, Tp) * Bp, 1) < 0, -1.0, 1.0)
    B = np.cross(N, Tp) * sign[:, None]
    return Tp, B, N


def _face_bvh(obj, use):
    """BVH over obj's faces where use[i] (world space), and the polygon index of each BVH face."""
    me = obj.data
    mw = obj.matrix_world
    verts = [mw @ v.co for v in me.vertices]
    polys, ids = [], []
    for p in me.polygons:
        if use[p.index]:
            polys.append(list(p.vertices))
            ids.append(p.index)
    return BVHTree.FromPolygons(verts, polys, all_triangles=False), ids


def _lookup(kit, obj, bvh, ids, pts_kit, max_cm, hits=False, normals=False):
    """Nearest point on the BVH's faces to each kit point: its UV, its polygon and whether one was found; with hits,
    also the point found (kit cm); with normals, also the smooth shading normal there (world space, from the face's
    corner normals)."""
    me = obj.data
    uvd = me.uv_layers.active.data
    mw = obj.matrix_world
    co = [mw @ v.co for v in me.vertices]
    polys = me.polygons
    n = len(pts_kit)
    us, vs, fs = np.zeros(n), np.zeros(n), np.zeros(n, dtype=np.int64)
    ok = np.zeros(n, dtype=bool)
    hp = np.full((n, 3), np.nan)
    nr = np.zeros((n, 3))
    if normals:
        cn = np.empty(len(me.loops) * 3)
        me.corner_normals.foreach_get("vector", cn)
        cn = cn.reshape(-1, 3)
        R = np.array(mw.to_3x3())
    cm = kit.CM
    lim = max_cm * cm
    for i in range(n):
        q = pts_kit[i]
        hit = bvh.find_nearest(Vector((q[0] * cm, -q[2] * cm, q[1] * cm)), lim)
        if hit[0] is None:
            continue
        f = ids[hit[2]]
        p = polys[f]
        wts = poly_3d_calc([co[k] for k in p.vertices], hit[0])
        u = v = 0.0
        for li, wt in zip(p.loop_indices, wts):
            uv = uvd[li].uv
            u += uv[0] * wt
            v += uv[1] * wt
        us[i], vs[i], fs[i], ok[i] = u, v, f, True
        hp[i] = (hit[0][0] / cm, hit[0][2] / cm, -hit[0][1] / cm)
        if normals:
            acc = np.zeros(3)
            for li, wt in zip(p.loop_indices, wts):
                acc += cn[li] * wt
            acc = R @ acc
            nr[i] = acc / max(np.linalg.norm(acc), 1e-12)
    out = (us, vs, fs, ok)
    if hits:
        out += (hp,)
    if normals:
        out += (nr,)
    return out


def _cap_groups(bm):
    """The kit's caps (flat faces) as connected groups of bmesh faces."""
    flat = [f for f in bm.faces if not f.smooth]
    seen = set()
    groups = []
    for f in flat:
        if f.index in seen:
            continue
        seen.add(f.index)
        stack, g = [f], []
        while stack:
            x = stack.pop()
            g.append(x)
            for e in x.edges:
                for y in e.link_faces:
                    if not y.smooth and y.index not in seen:
                        seen.add(y.index)
                        stack.append(y)
        groups.append(g)
    return groups


def _pos_key(co, eps=1e-6):
    return (round(co[0] / eps), round(co[1] / eps), round(co[2] / eps))


# =============================================================================================== wheel fits
def fit_wheel(kit, obj, guess, tread_cm=0.3):
    """Fit a wheel's axle as the axis of a surface of revolution: every face's normal line meets the axle, which is a
    linear least-squares problem in the axle's Pluecker coordinates (area-weighted, smooth faces only, so the kit's flat
    caps don't count). The centre is the middle of the tread (the points within tread_cm of the largest radius).
    Returns centre, axle (pointing the guess's way), largest radius, the tread's width, the normal lines' rms miss
    and the largest radius in each of 24 sectors (a check on roundness)."""
    me = obj.data
    n_f = len(me.polygons)
    c = np.empty(n_f * 3)
    me.polygons.foreach_get("center", c)
    nr = np.empty(n_f * 3)
    me.polygons.foreach_get("normal", nr)
    ar = np.empty(n_f)
    me.polygons.foreach_get("area", ar)
    sm = np.empty(n_f, dtype=bool)
    me.polygons.foreach_get("use_smooth", sm)
    c = c.reshape(-1, 3)
    nr = nr.reshape(-1, 3)
    p = np.stack([c[:, 0], c[:, 2], -c[:, 1]], 1)[sm] / kit.CM
    n = np.stack([nr[:, 0], nr[:, 2], -nr[:, 1]], 1)[sm]
    w = ar[sm] / kit.CM ** 2
    off = p.mean(0)
    q = np.hstack([np.cross(p - off, n), n])
    ev, V = np.linalg.eigh((q * w[:, None]).T @ q)
    x = V[:, 0]
    s = np.linalg.norm(x[:3])
    a, m = x[:3] / s, x[3:] / s
    base = np.cross(a, m) + off
    if a @ np.asarray(guess, dtype=float) < 0:
        a = -a
    miss = np.abs(np.sum(np.cross(p - base, n) * a, 1))
    P = _kit_points(kit, obj)
    d = P - base
    along = d @ a
    radial = np.linalg.norm(d - np.outer(along, a), axis=1)
    tread = radial >= radial.max() - tread_cm
    mid = 0.5 * (along[tread].min() + along[tread].max())
    centre = base + mid * a
    u = _perp(a)
    v = np.cross(a, u)
    ang = np.arctan2(d @ v, d @ u)
    sector = ((ang + math.pi) / (2 * math.pi) * 24).astype(int) % 24
    rmax = [float(radial[sector == i].max()) for i in range(24) if (sector == i).any()]
    return {"centre": centre, "axle": a, "Rmax": float(radial.max()),
            "tread_width": float(along[tread].max() - along[tread].min()),
            "error": float(np.sqrt(np.average(miss ** 2, weights=w))), "sector_rmax": rmax}


def _support(yz):
    """A wheel's outline as its support function: for each whole degree round the axle, the farthest the wheel
    reaches from the axle in that direction (cm). yz: the points' coordinates across the axle."""
    th = np.radians(np.arange(360.0))
    return (np.asarray(yz, dtype=float) @ np.stack([np.cos(th), np.sin(th)], 0)).max(0)


def _centre_shift(yz):
    """Where a wheel's axle should be (in the wheel's own yz, cm) for the tyre to be centred on it. The first
    harmonic of the outline's support function is exactly an offset of the centre (about a new centre t the outline
    is h(theta) - t.u(theta)), so t = that harmonic. Tripo's port wheel sits about a millimetre off the axle its
    normal lines give; its hub and wooden disc sit with the tyre, so centring on the tyre centres them too."""
    h = _support(yz)
    th = np.radians(np.arange(360.0))
    return np.array([2.0 * float(np.mean(h * np.cos(th))), 2.0 * float(np.mean(h * np.sin(th)))])


def round_wheel(Q, R, keep, fade_cm, smooth_deg, passes=3):
    """Make a wheel roll true. Q: its points in its own frame (axle along x through the origin, already centred with
    _centre_shift). What is left of Tripo's out-of-round would still lift the axle as it rolls. Each point's distance
    from the axle is scaled by R / h, h being the wheel's outline (_support, smoothed over +-smooth_deg) in the
    point's direction; the scale fades in from fade_cm[0] to fade_cm[1] from the axle, so the hub and the middle of
    the disc stay as Tripo made them and the texture only stretches a little round the rim. A few passes, then any
    point left beyond R is pulled back onto it. keep: the points that count for the outline (the stub that is cut
    off later doesn't). Returns the new points and a report."""
    Q = np.array(Q, dtype=float)
    r0, r1 = (float(v) for v in fade_cm)
    k = max(0, int(round(float(smooth_deg))))
    before = _support(Q[keep, 1:3])
    for _ in range(passes):
        h = _support(Q[keep, 1:3])
        if k:
            h = np.array([h[np.arange(i - k, i + k + 1) % 360].mean() for i in range(360)])
        yz = Q[:, 1:3]
        r = np.hypot(yz[:, 0], yz[:, 1])
        ang = np.degrees(np.arctan2(yz[:, 1], yz[:, 0])) % 360.0
        hv = np.interp(ang, np.arange(361.0), np.r_[h, h[:1]])
        s = 1.0 + _smoothstep(r0, r1, r) * (R / hv - 1.0)
        Q[:, 1:3] = yz * s[:, None]
    r = np.hypot(Q[:, 1], Q[:, 2])
    over = keep & (r > R)
    Q[over, 1:3] *= (R / r[over])[:, None]
    after = _support(Q[keep, 1:3])
    rep = {"outline_before_cm": [round(float(before.min()), 3), round(float(before.max()), 3)],
           "outline_after_cm": [round(float(after.min()), 3), round(float(after.max()), 3)],
           "ride_before_mm": round(10 * float(before.max() - before.min()), 2),
           "ride_after_mm": round(10 * float(after.max() - after.min()), 2),
           "points_pulled_in": int(over.sum())}
    return Q, rep


def _set_kit_points(kit, obj, pts_kit):
    """Write vertex positions given in kit cm (world space) back into a mesh."""
    P = np.asarray(pts_kit, dtype=float)
    co = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1) * kit.CM
    inv = np.linalg.inv(np.array(obj.matrix_world))
    co = co @ inv[:3, :3].T + inv[:3, 3]
    obj.data.vertices.foreach_set("co", co.astype(np.float32).ravel())
    obj.data.update()


def _clearance(kit, bvh, pts, near_cm=6.0):
    """Smallest signed distance from points to the BVH's surface (cm; negative = inside)."""
    worst = near_cm
    cm = kit.CM
    for q in pts:
        p = Vector((q[0] * cm, -q[2] * cm, q[1] * cm))
        hit = bvh.find_nearest(p, near_cm * cm)
        if hit[0] is None:
            continue
        loc, nrm, _, dist = hit
        d = dist / cm
        if (p - loc).dot(nrm) < 0:
            d = -d
        worst = min(worst, d)
    return worst


def _cut_and_cap(kit, obj, drop):
    """Delete faces (polygon indices) from a Tripo part and cap the holes the way the kit does."""
    maps = kit.tripo_maps([obj])
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in drop], context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    n = kit.cap_cuts(bm, maps)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return n


def _pivot_check(ctx, name, p):
    """A wheel spins true only about its own centre, and the hull must lean about the line its wheel clearance was
    checked about: fill the spec's pivot when it gives none, and warn when the one it gives is off."""
    ps = ctx.spec["parts"].setdefault(name, {})
    p = [round(float(v), 3) for v in p]
    if "pivot" not in ps:
        ps["pivot"] = p
        return
    q = ctx.point(ps["pivot"])
    if max(abs(a - b) for a, b in zip(p, q)) > 0.02:
        ctx.problems.warn(f"zoom: {name}'s pivot in the spec is {q}, but the module puts it at {p}")


def place_rear_wheels(kit, ctx):
    z = ctx.spec["zoom"]["rear_wheels"]
    left = ctx.parts["wheel.rear.L"]
    P = _kit_points(kit, left)
    fit = fit_wheel(kit, left, z["tripo_axle"])
    a = fit["axle"] if fit["axle"][0] > 0 else -fit["axle"]
    toe = math.degrees(math.atan2(-a[2], a[0]))
    camber = math.degrees(math.asin(max(-1.0, min(1.0, a[1]))))
    R3 = _rot_between(a, [1.0, 0.0, 0.0])
    zc = float(z["z"])
    cut = float(z["stub_cut_cm"])
    Q = (P - fit["centre"]) @ R3.T                       # wheel frame: axle along x, centre at 0
    # put the axle in the middle of the tyre (_centre_shift): the normal-line fit leaves it about 0.1 cm off
    shift = _centre_shift(Q[Q[:, 0] >= -cut, 1:3])
    Q[:, 1:3] -= shift
    c0 = fit["centre"] + np.array([0.0, shift[0], shift[1]]) @ R3
    # turn it about its axle so its largest radius points straight down: it stands on the floor at rest and, as it
    # rolls, never dips into it
    rad = np.hypot(Q[:, 1], Q[:, 2])
    kk = int(np.argmax(np.where(Q[:, 0] >= -cut, rad, -1.0)))
    phi = math.degrees(math.pi - math.atan2(Q[kk, 2], Q[kk, 1]))
    Rx = _rot([1.0, 0.0, 0.0], phi)
    R3 = Rx @ R3
    Q = Q @ Rx.T
    Rmax = float(rad[kk])
    # true it up before anything is measured from it: the tyre's outline round the axle at Rmax everywhere
    Q, rounding = round_wheel(Q, Rmax, Q[:, 0] >= -cut, z["round_fade_cm"], z["round_smooth_deg"])
    _set_kit_points(kit, left, c0 + Q @ R3)
    kept = Q[Q[:, 0] >= -cut]
    bvh = kit.bvh_of([ctx.parts["body"]])[0]
    want = float(z["clearance_cm"])
    # the hull leans about a fore-and-aft line at axle height (the body's pivot) while the wheels stay upright on the
    # root: seen from the hull, a lean of +a turns the wheels by -a about that line, so both signs are checked
    lean = float(z.get("lean_check_deg", 0.0))
    turns = [_rot([0.0, 0.0, 1.0], a) for a in ((0.0, lean, -lean) if lean > 0 else (0.0,))]
    axis_pt = np.array([0.0, Rmax, zc])
    chosen, tried = None, []
    for x in np.arange(float(z["x_from"]), float(z["x_to"]) + 1e-9, 0.05):
        c = min(_clearance(kit, bvh, ((kept * [s, 1.0, 1.0] + [s * x, Rmax, zc]) - axis_pt) @ Rl.T + axis_pt)
                for s in (1.0, -1.0) for Rl in turns)
        tried.append((round(float(x), 2), round(c, 3)))
        if c >= want:
            chosen = (float(x), c)
            break
    if chosen is None:
        chosen = (float(z["x_to"]), tried[-1][1])
        ctx.problems.warn(f"zoom: no rear wheel place up to x = {z['x_to']} clears the hull by {want} cm")
    x0 = chosen[0]
    centre = np.array([x0, Rmax, zc])
    _transform_part(kit, left, R3, centre - R3 @ c0)
    # the inboard stub is a thin tube of long triangles from the hub face out to its end: every face with a corner
    # beyond the cut goes, and the kit's cap closes the hub face where the axle enters
    Pw = _kit_points(kit, left)
    drop = [p.index for p in left.data.polygons if min(Pw[v][0] for v in p.vertices) - x0 < -cut]
    drop_set = set(drop)
    keep_v = set(v for p in left.data.polygons if p.index not in drop_set for v in p.vertices)
    rim = [v for i in drop for v in left.data.polygons[i].vertices if v in keep_v]
    hub = np.hypot(Pw[rim, 1] - Rmax, Pw[rim, 2] - zc) if rim else np.zeros(1)
    n_caps = _cut_and_cap(kit, left, drop) if drop else 0
    right = left.copy()
    right.data = left.data.copy()
    kit.link(right)
    right.name = right.data.name = "wheel.rear.R"
    _transform_part(kit, right, np.diag([-1.0, 1.0, 1.0]), [0.0, 0.0, 0.0])
    ctx.parts["wheel.rear.R"] = right
    ctx.kinds["wheel.rear.R"] = "tripo"        # AQ-10: Tripo's port wheel mirrored, so labelled like its twin
    Pk = _kit_points(kit, left) - centre
    sr = sorted(fit["sector_rmax"])
    rep = {"tripo_fit": {"centre_cm": [round(float(v), 3) for v in fit["centre"]],
                         "axle": [round(float(v), 4) for v in a], "toe_deg": round(toe, 2),
                         "camber_deg": round(camber, 2), "radius_cm": round(Rmax, 3),
                         "sector_radius_cm": [round(sr[0], 3), round(sr[len(sr) // 2], 3), round(sr[-1], 3)],
                         "normal_miss_rms_cm": round(fit["error"], 4),
                         "tread_width_cm": round(fit["tread_width"], 3), "turned_about_axle_deg": round(phi, 2)},
           "axle_moved_to_tyre_centre_cm": round(float(np.hypot(*shift)), 3), "rounding": rounding,
           "centre_cm": [round(float(v), 3) for v in centre], "radius_cm": round(Rmax, 3),
           "along_cm": [round(float(Pk[:, 0].min()), 3), round(float(Pk[:, 0].max()), 3)],
           "clearance_cm": round(chosen[1], 3), "lean_checked_deg": lean, "x_tried": tried[-3:],
           "hub_ring_radius_cm": [round(float(hub.min()), 3), round(float(hub.max()), 3)],
           "stub_faces_cut": len(drop), "stub_caps": n_caps}
    ctx.meta.setdefault("zoom", {})["rear_wheels"] = rep
    kit.log(f"zoom rear wheels: {rep}")
    _pivot_check(ctx, "wheel.rear.L", centre)
    _pivot_check(ctx, "wheel.rear.R", centre * [-1.0, 1.0, 1.0])
    _pivot_check(ctx, "body", axis_pt)       # the lean line the clearance was checked about
    want_r = z.get("expect_radius_cm")
    if want_r is not None and abs(float(want_r) - Rmax) > 0.03:
        ctx.problems.warn(f"zoom: the rear wheel's radius is {Rmax:.3f} cm; the spec expects {want_r}")
    want_x = z.get("expect_x_cm")
    if want_x is not None and abs(float(want_x) - x0) > 0.051:
        ctx.problems.warn(f"zoom: the rear wheels went to x = +-{x0:.2f} cm; the spec expects {want_x}")
    return rep


def mirror_wheel_texture(kit, ctx, imgs):
    """Give the rear wheel's inner half (Tripo baked it dark and smudged, facing the hull) its outer half's texture,
    mirrored across the tyre's middle, normal map included. The other wheels are copies and share these texels."""
    zw = ctx.spec["zoom"]["rear_wheels"]
    obj = ctx.parts["wheel.rear.L"]
    x0 = ctx.meta["zoom"]["rear_wheels"]["centre_cm"][0]
    me = obj.data
    maps = {role: _pixels(img) for role, img in imgs.items()}
    orig = {role: a.copy() for role, a in maps.items()}
    h, w = maps["basecolor"].shape[:2]
    smooth = np.array([p.use_smooth for p in me.polygons])
    fc = _face_centres_kit(kit, obj)
    owner, pos = _raster(kit, obj, w, h, keep_face=smooth)
    inward = x0 - pos[..., 0]
    b0, b1 = (float(v) for v in zw["mirror_blend_cm"])
    sel = (owner >= 0) & np.isfinite(inward) & (inward > b0)
    ys, xs = np.nonzero(sel)
    src = pos[ys, xs].astype(np.float64).copy()
    src[:, 0] = 2.0 * x0 - src[:, 0]
    bvh, ids = _face_bvh(obj, smooth & (fc[:, 0] > x0 - b0))
    su, sv, sf, ok, _, sn = _lookup(kit, obj, bvh, ids, src, float(zw["mirror_reach_cm"]), hits=True, normals=True)
    all_bvh, all_ids = _face_bvh(obj, smooth)
    _, _, _, okd, _, nd = _lookup(kit, obj, all_bvh, all_ids, pos[ys, xs].astype(np.float64), 0.5, hits=True,
                                  normals=True)
    Tf, Bf, Nf = _face_frames(obj)
    fo = owner[ys, xs]
    nd = np.where(okd[:, None], nd, Nf[fo])
    wgt = _smoothstep(b0, b1, inward[ys, xs])
    valid = owner >= 0
    k = ok
    wk = wgt[k][:, None]
    for role, arr in maps.items():
        smp = _sample_valid(orig[role], valid, su[k], sv[k])[:, :3]
        cur = arr[ys[k], xs[k], :3].astype(np.float64)
        if role == "normal":
            n_src = _transport(smp * 2.0 - 1.0, sn[k], Tf[sf[k]], Bf[sf[k]], nd[k], Tf[fo[k]], Bf[fo[k]], True)
            out = (cur * 2.0 - 1.0) * (1 - wk) + n_src * wk
            out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
            arr[ys[k], xs[k], :3] = out * 0.5 + 0.5
        else:
            arr[ys[k], xs[k], :3] = cur * (1 - wk) + smp * wk
    for role, img in imgs.items():
        _store(kit, img, maps[role])
    rep = {"texels": int(k.sum()), "skipped": int((~k).sum())}
    ctx.meta["zoom"]["wheel_texture"] = rep
    kit.log(f"zoom wheel texture: {rep}")


def place_front_wheel(kit, ctx):
    """The front wheel: a smaller copy of the rear wheel on the centre line, its kingpin as far back as the caster's
    crown allows (the crown must clear the hull at every steering angle up to the spec's)."""
    zc = ctx.spec["zoom"]["caster"]
    rw = ctx.meta["zoom"]["rear_wheels"]
    left = ctx.parts["wheel.rear.L"]
    Rr = rw["radius_cm"]
    Rf = float(zc["wheel_radius_cm"])
    sr = Rf / Rr
    sa = float(zc["wheel_width_scale"])
    a_min, a_max = rw["along_cm"]
    half = max(-a_min, a_max) * sa
    lt = float(zc["leg_thickness_cm"])
    leg_x = half + float(zc["leg_gap_cm"]) + lt / 2
    hx = leg_x + lt / 2
    hz = float(zc["crown_depth_cm"]) / 2
    crown_bottom = 2 * Rf + float(zc["crown_gap_cm"])
    crown_top = crown_bottom + float(zc["crown_cm"])
    xc = float(zc["x"])
    steer = float(zc["steer_check_deg"])
    want = float(zc["hull_clearance_cm"])
    grid = [(gx, gz) for gx in np.linspace(-hx, hx, 5) for gz in np.linspace(-hz, hz, 3)]
    chosen = None
    worst = -99.0
    for zk in np.arange(float(zc["z_from"]), float(zc["z_to"]) + 1e-9, 0.05):
        worst = 99.0
        for ang in np.arange(-steer, steer + 1e-9, 5.0):
            ca, sa_ = math.cos(math.radians(ang)), math.sin(math.radians(ang))
            for gx, gz in grid:
                px, pz = xc + gx * ca + gz * sa_, zk - gx * sa_ + gz * ca
                hit = ctx.snap([px, 0.3, pz], [0, 1, 0], "body")
                if hit is None:
                    worst = -99.0
                    break
                worst = min(worst, hit[0][1] - crown_top)
            if worst < want:
                break
        if worst >= want:
            chosen = (float(zk), worst)
            break
    if chosen is None:
        chosen = (float(zc["z_to"]), worst)
        ctx.problems.warn(f"zoom: the caster crown can't clear the hull by {want} cm up to z = {zc['z_to']}")
    zk = chosen[0]
    entry = ctx.snap([xc, crown_top, zk], [0, 1, 0], "body")
    wheel = left.copy()
    wheel.data = left.data.copy()
    kit.link(wheel)
    wheel.name = wheel.data.name = "wheel.front"
    c_rear = np.array(rw["centre_cm"])
    M3 = np.diag([sa, sr, sr])
    target = np.array([xc, Rf, zk])
    _transform_part(kit, wheel, M3, target - M3 @ c_rear)
    ctx.parts["wheel.front"] = wheel
    ctx.kinds["wheel.front"] = "module"
    rep = {"centre_cm": [round(float(v), 3) for v in target], "radius_cm": round(Rf, 3),
           "scale_radial": round(sr, 4), "scale_width": sa, "leg_x_cm": round(leg_x, 3),
           "crown_cm": [round(crown_bottom, 3), round(crown_top, 3)], "crown_half_cm": [round(hx, 3), round(hz, 3)],
           "kingpin_z_cm": round(zk, 3), "crown_clearance_cm": round(chosen[1], 3),
           "kingpin_entry_cm": [round(v, 3) for v in entry[0]] if entry else None,
           "kingpin_entry_normal": [round(v, 4) for v in entry[1]] if entry else None,
           "kingpin_showing_cm": round(entry[0][1] - crown_top, 3) if entry else None}
    ctx.meta["zoom"]["front_wheel"] = rep
    kit.log(f"zoom front wheel and caster: {rep}")
    _pivot_check(ctx, "wheel.front", target)
    want_z = zc.get("expect_z_cm")
    if want_z is not None and abs(float(want_z) - zk) > 0.051:
        ctx.problems.warn(f"zoom: the caster's kingpin went to z = {zk:.2f} cm; the spec expects {want_z}")
    return rep


# ============================================================================================== hull patches
_PATCHES = {}       # clean-zone index -> the new patch's fitted surface and atlas block (set by repatch)


def _zones(ctx):
    return ctx.spec["zoom"].get("clean_zones") or []


def _normals_by_position(me, keep):
    """The mean shading normal (corner normals, Blender space, unit) at each vertex position over the polygons where
    keep[i], keyed by _pos_key: the same at every copy of a vertex along a UV seam."""
    n_loops = len(me.loops)
    cn = np.empty(n_loops * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    lv = np.empty(n_loops, dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    lp = np.empty(n_loops, dtype=np.int64)
    for p in me.polygons:
        lp[p.loop_start:p.loop_start + p.loop_total] = p.index
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    acc = {}
    for li in np.nonzero(keep[lp])[0]:
        key = _pos_key(co[lv[li]])
        if key in acc:
            acc[key] += cn[li]
        else:
            acc[key] = cn[li].copy()
    return {k: v / max(np.linalg.norm(v), 1e-12) for k, v in acc.items()}


def _height_fit(P, c, n, sel):
    """A quadratic height field over the plane through c with normal n, fitted to the points P[sel]: the plane's
    axes U, V, the coefficients and the fit's rms (cm)."""
    U = _perp(n)
    V = np.cross(n, U)
    d = P - c
    X, Y, H = d @ U, d @ V, d @ n
    M = np.stack([np.ones_like(X), X, Y, X * X, X * Y, Y * Y], 1)
    sol = np.linalg.lstsq(M[sel], H[sel], rcond=None)[0]
    rms = float(np.sqrt(np.mean((H[sel] - M[sel] @ sol) ** 2)))
    return U, V, sol, rms


def _surface(fit, u, v):
    """Points, unit normals and the u and v tangents (kit space) of a fitted height field at plane coordinates."""
    c, n, U, V, sol = fit
    u = np.asarray(u, dtype=float)
    v = np.asarray(v, dtype=float)
    h = sol[0] + sol[1] * u + sol[2] * v + sol[3] * u * u + sol[4] * u * v + sol[5] * v * v
    hu = sol[1] + 2 * sol[3] * u + sol[4] * v
    hv = sol[2] + sol[4] * u + 2 * sol[5] * v
    p = c + u[:, None] * U + v[:, None] * V + h[:, None] * n
    Su = U[None, :] + hu[:, None] * n[None, :]
    Sv = V[None, :] + hv[:, None] * n[None, :]
    N = n[None, :] - hu[:, None] * U[None, :] - hv[:, None] * V[None, :]
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    return p, N, Su, Sv


def _to_blender(a):
    a = np.asarray(a, dtype=float)
    return np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)


def _sample_valid(arr, valid, u, v):
    """Bilinear sample of an (h, w, c) map at UVs using only valid texels (a face's own, not the atlas's gaps between
    islands, whose colours would bleed in); the nearest valid texel within 3 px where none of the four is valid."""
    h, w = arr.shape[:2]
    x = np.asarray(u, dtype=float) * w - 0.5
    y = np.asarray(v, dtype=float) * h - 0.5
    x0 = np.floor(x).astype(int)
    y0 = np.floor(y).astype(int)
    fx, fy = x - x0, y - y0
    acc = np.zeros((len(x), arr.shape[2]))
    ws = np.zeros(len(x))
    for dy in (0, 1):
        for dx in (0, 1):
            xi = np.clip(x0 + dx, 0, w - 1)
            yi = np.clip(y0 + dy, 0, h - 1)
            wt = (fx if dx else 1 - fx) * (fy if dy else 1 - fy) * valid[yi, xi]
            acc += arr[yi, xi].astype(np.float64) * wt[:, None]
            ws += wt
    out = acc / np.maximum(ws, 1e-9)[:, None]
    for i in np.nonzero(ws < 1e-6)[0]:
        xc, yc = int(round(x[i])), int(round(y[i]))
        for r in range(1, 4):
            y_lo, y_hi = max(0, yc - r), min(h, yc + r + 1)
            x_lo, x_hi = max(0, xc - r), min(w, xc + r + 1)
            m = valid[y_lo:y_hi, x_lo:x_hi]
            if m.any():
                yy, xx = np.mgrid[y_lo:y_hi, x_lo:x_hi]
                dd = np.where(m, (yy - y[i]) ** 2 + (xx - x[i]) ** 2, np.inf)
                k = np.unravel_index(np.argmin(dd), dd.shape)
                out[i] = arr[yy[k], xx[k]]
                break
        else:
            out[i] = arr[min(max(yc, 0), h - 1), min(max(xc, 0), w - 1)]
    return out


def _slide(kit, bvh, P, off, step_cm=0.5, reach_cm=4.0):
    """Points slid over the surface: from each point's nearest surface point, the length of `off` along the surface,
    in short steps, each put back on the surface; the heading starts as `off`'s direction in the tangent plane and is
    carried on from step to step (so the walk goes straight on where the hull turns away from that direction). A
    straight 3D offset of several centimetres leaves the curved hull by a couple of centimetres, and the nearest point
    to that can land on another part of it. Returns the end points (kit cm) and whether each was found."""
    cm = kit.CM
    off = np.asarray(off, dtype=float)
    L = float(np.linalg.norm(off))
    out = np.asarray(P, dtype=float).copy()
    ok = np.zeros(len(out), dtype=bool)
    n_steps = max(1, int(math.ceil(L / step_cm))) if L > 0 else 0
    st = L / n_steps * cm if n_steps else 0.0
    d0 = Vector((off[0], -off[2], off[1])).normalized() if L > 0 else Vector()
    for i in range(len(out)):
        q = out[i]
        hit = bvh.find_nearest(Vector((q[0] * cm, -q[2] * cm, q[1] * cm)), reach_cm * cm)
        if hit[0] is None:
            continue
        loc, nrm = hit[0], hit[1]
        good = True
        d = d0.copy()
        for _ in range(n_steps):
            d = d - nrm * d.dot(nrm)
            if d.length < 1e-9:
                good = False
                break
            d.normalize()
            hit = bvh.find_nearest(loc + d * st, 4.0 * st + 0.01 * cm)
            if hit[0] is None:
                good = False
                break
            loc, nrm = hit[0], hit[1]
        if good:
            out[i] = (loc[0] / cm, loc[2] / cm, -loc[1] / cm)
            ok[i] = True
    return out, ok


def _clean_sources(kit, obj, bvh, ids, P, src, dirty, reach_cm, tries=4, walk=None):
    """Where each point (kit cm) takes its texture from: its mirror image and/or a slide over the hull by src's offset
    (_slide, over the whole surface `walk` so a hole in the sampled faces can't stop it), slid on again (up to `tries`
    times) while the place found lies in a dirty zone [(centre, radius cm)]. Returns the source UVs, faces, found
    flags, the smooth shading normals there (Blender space) and how many points still ended in a dirty zone."""
    P = np.asarray(P, dtype=float)
    n = len(P)
    mirror = bool(src.get("mirror_x"))
    off = np.array(src.get("offset", [0.0, 0.0, 0.0]), dtype=float)
    cur = P.copy()
    if mirror:
        cur[:, 0] = -cur[:, 0]
    su, sv = np.zeros(n), np.zeros(n)
    sf = np.zeros(n, dtype=np.int64)
    ok = np.zeros(n, dtype=bool)
    sn = np.zeros((n, 3))
    todo = np.arange(n)
    first = 0 if mirror else 1
    last = first + (tries if np.linalg.norm(off) > 0 else 1)
    left_dirty = 0
    for k in range(first, last):
        if not len(todo):
            break
        if k > 0:
            cur[todo], found = _slide(kit, walk if walk is not None else bvh, cur[todo], off, reach_cm=reach_cm)
        else:
            found = np.ones(len(todo), dtype=bool)
        u_, v_, f_, ok_, hit, nr = _lookup(kit, obj, bvh, ids, cur[todo], reach_cm, hits=True, normals=True)
        ok_ &= found
        bad = np.zeros(len(todo), dtype=bool)
        for c, r in dirty:
            bad |= np.linalg.norm(hit - c, axis=1) < r
        final = k == last - 1
        take = ok_ & (~bad | final)
        if final:
            left_dirty += int((ok_ & bad).sum())
        sel = todo[take]
        su[sel], sv[sel], sf[sel], ok[sel], sn[sel] = u_[take], v_[take], f_[take], True, nr[take]
        todo = todo[~take]
    return su, sv, sf, ok, sn, left_dirty


def _transport(nt, Ns, Ts, Bs, Nd, Td, Bd, mirror_x):
    """Tangent-space normals moved from source frames to target frames: the bump's tilt is kept and its direction in
    the surface carried over by the smallest turn taking the source's shading normal to the target's (after the
    mirror, when the source is the mirror image). So a clone from a differently curved place, or across faces whose
    flat normals differ, shades like the planking it copies. Frames are world space: N the smooth shading normal,
    T and B the UV directions."""
    def frame(N, T, B):
        N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
        T = T - N * np.sum(T * N, 1, keepdims=True)
        T = T / np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
        sg = np.where(np.sum(np.cross(N, T) * B, 1) < 0, -1.0, 1.0)
        return N, T, np.cross(N, T) * sg[:, None]
    Ns, Ts, Bs = frame(Ns, Ts, Bs)
    Nd, Td, Bd = frame(Nd, Td, Bd)
    t = nt[:, 0:1] * Ts + nt[:, 1:2] * Bs
    if mirror_x:
        t = t * np.array([-1.0, 1.0, 1.0])
        Ns = Ns * np.array([-1.0, 1.0, 1.0])
    v = np.cross(Ns, Nd)
    c = np.sum(Ns * Nd, 1, keepdims=True)
    t2 = t * c + np.cross(v, t) + v * (np.sum(v * t, 1, keepdims=True) / np.maximum(1.0 + c, 1e-6))
    out = np.stack([np.sum(t2 * Td, 1), np.sum(t2 * Bd, 1), np.maximum(nt[:, 2], 0.05)], 1)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)


def _allocate(free, hh, ww, step=4):
    """The first spot (y, x) where an hh x ww block of texels is all free, scanning rows from the bottom; None if
    there is none."""
    occ = (~free).astype(np.int64)
    I = np.zeros((occ.shape[0] + 1, occ.shape[1] + 1), dtype=np.int64)
    I[1:, 1:] = occ.cumsum(0).cumsum(1)
    H, W = occ.shape
    for y in range(0, H - hh, step):
        s = I[y + hh, ww:W + 1] - I[y, ww:W + 1] - I[y + hh, 0:W - ww + 1] + I[y, 0:W - ww + 1]
        xs = np.nonzero(s[::step] == 0)[0]
        if len(xs):
            return y, int(xs[0] * step)
    return None


def _grow(mask, px):
    m = mask.copy()
    for _ in range(px):
        g = m.copy()
        g[1:] |= m[:-1]
        g[:-1] |= m[1:]
        g[:, 1:] |= m[:, :-1]
        g[:, :-1] |= m[:, 1:]
        m = g
    return m


def _patch_ids(me):
    """Per polygon: 0, or 1 + the index of the clean zone whose patch it belongs to."""
    a = np.zeros(len(me.polygons), dtype=np.int64)
    att = me.attributes.get("zoom_patch")
    if att is not None:
        att.data.foreach_get("value", a)
    return a


def repatch(kit, ctx, imgs):
    """Rebuild the hull where Tripo moulded mounts for parts that are gone (its caster, its mid-hull right wheel, the
    old axle stubs): the faces round each such clean zone, the kit's flat cap over the hole among them, are replaced
    by a new patch. Its shape is the hull's own: a quadratic height field fitted to a ring of hull round the site and
    met exactly at the rim (the fit's small miss there spread smoothly inward); its shading normals are the fitted
    surface's and, at the rim, the hull's. Its UVs are a flat map at the hull's own texel density into a block of
    atlas that the removed parts left free; paint_zones fills the block with clean planking."""
    zones = _zones(ctx)
    sites = [(i, z) for i, z in enumerate(zones) if "patch_cm" in z]
    _PATCHES.clear()
    if not sites:
        return []
    body = ctx.parts["body"]
    me = body.data
    cm = kit.CM
    n_poly = len(me.polygons)
    is_cap = np.array([not p.use_smooth for p in me.polygons])
    P = _kit_points(kit, body)
    vn = _vertex_normals(me)
    Nk = np.stack([vn[:, 0], vn[:, 2], -vn[:, 1]], 1)
    cen = _face_centres_kit(kit, body)
    fb = np.empty(n_poly * 3)
    me.polygons.foreach_get("normal", fb)
    fb = fb.reshape(-1, 3)
    fnk = np.stack([fb[:, 0], fb[:, 2], -fb[:, 1]], 1)
    on_cap = np.zeros(len(P), dtype=bool)
    keys = [_pos_key(v.co) for v in me.vertices]
    for p in me.polygons:
        if not p.use_smooth:
            on_cap[list(p.vertices)] = True
    w, h = imgs["basecolor"].size
    uvs = _uvs(me)
    area = np.empty(n_poly)
    me.polygons.foreach_get("area", area)
    area /= cm * cm
    uv_area = np.zeros(n_poly)
    for p in me.polygons:
        t = uvs[p.loop_start:p.loop_start + p.loop_total] * [w, h]
        uv_area[p.index] = 0.5 * abs(float(np.sum(t[:, 0] * np.roll(t[:, 1], -1) - np.roll(t[:, 0], -1) * t[:, 1])))
    drop = np.zeros(n_poly, dtype=bool)
    info = {}
    for zi, s in sites:
        c = np.array(s["at"], dtype=float)
        R, R2 = float(s["patch_cm"]), float(s["fit_ring_cm"])
        d = np.linalg.norm(P - c, axis=1)
        ring = (d > R + 0.4) & (d < R2) & ~on_cap
        n = _unit(Nk[ring].sum(0))
        ring &= Nk @ n > 0.3
        U, V, sol, rms = _height_fit(P, c, n, ring)
        dc = np.linalg.norm(cen - c, axis=1)
        mine = (dc < R) & ((fnk @ n > 0.0) | is_cap)
        # a cap's rim goes with it, or the old hole's edge would be left inside the new one
        ck = set()
        for i in np.nonzero(mine & is_cap)[0]:
            ck.update(keys[j] for j in me.polygons[i].vertices)
        if ck:
            for i in np.nonzero((dc < R + 1.5) & ~mine)[0]:
                if any(keys[j] in ck for j in me.polygons[i].vertices):
                    mine[i] = True
        rf = (dc > R) & (dc < R2) & ~is_cap
        dens = math.sqrt(uv_area[rf].sum() / max(area[rf].sum(), 1e-9))
        drop |= mine
        info[zi] = {"fit": (c, n, U, V, sol), "rms": rms, "ring": int(ring.sum()), "dens": dens, "faces": mine}
    # atlas space no kept face uses (the removed parts' islands), less a gap round what stays
    owner_kept, _ = _raster(kit, body, w, h, keep_face=~drop)
    used = owner_kept >= 0
    for lab, o in ctx.parts.items():
        if o is not body and ctx.kinds.get(lab) == "tripo" and o.type == "MESH":
            used |= _raster(kit, o, w, h)[0] >= 0
    free = ~_grow(used, 3)
    report = {zi: {"what": s.get("what")} for zi, s in sites}
    for zi, s in sites:
        f = info[zi]
        c, n, U, V, sol = f["fit"]
        dens = f["dens"]
        margin = float(s.get("margin_px", 10))
        vids = sorted({j for i in np.nonzero(f["faces"])[0] for j in me.polygons[i].vertices})
        d = P[vids] - c
        u_lo, u_hi = float((d @ U).min()), float((d @ U).max())
        v_lo, v_hi = float((d @ V).min()), float((d @ V).max())
        ww = int(math.ceil((u_hi - u_lo) * dens + 2 * margin))
        hh = int(math.ceil((v_hi - v_lo) * dens + 2 * margin))
        spot = _allocate(free, hh, ww)
        if spot is None:
            ctx.problems.error(f"zoom patch '{s.get('what')}': no free atlas space for {ww} x {hh} texels")
            continue
        y0, x0 = spot
        free[max(0, y0 - 3):y0 + hh + 3, max(0, x0 - 3):x0 + ww + 3] = False
        _PATCHES[zi] = {"fit": f["fit"], "block": (x0, y0, ww, hh), "map": (x0 + margin, y0 + margin, u_lo, v_lo, dens)}
        report[zi].update({"fit_rms_cm": round(f["rms"], 3), "ring_vertices": f["ring"],
                           "texels_per_cm": round(dens, 1), "block_px": [ww, hh], "block_at": [x0, y0]})
    normal_at = _normals_by_position(me, ~drop & ~is_cap)
    mats = [me.polygons[i].material_index for i in np.nonzero(drop)[0]]
    mat_index = max(set(mats), key=mats.count) if mats else 0
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    uvl = bm.loops.layers.uv.active
    lay = bm.faces.layers.int.get("zoom_patch") or bm.faces.layers.int.new("zoom_patch")
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(drop)[0]], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")

    def vk(v):
        return _pos_key(v.co)
    bnd = [e for e in bm.edges if e.is_boundary]
    count = {}
    for e in bnd:
        kk = frozenset((vk(e.verts[0]), vk(e.verts[1])))
        count[kk] = count.get(kk, 0) + 1
    nxt, where = {}, {}
    for e in bnd:
        if count[frozenset((vk(e.verts[0]), vk(e.verts[1])))] != 1:
            continue
        fc = e.link_faces[0]
        lp = next(l for l in fc.loops if l.edge == e)
        a, b = lp.vert, lp.link_loop_next.vert
        nxt.setdefault(vk(b), []).append(vk(a))
        where[vk(a)], where[vk(b)] = a.co.copy(), b.co.copy()
    loops = []
    while nxt:
        start = next(iter(nxt))
        loop, kk = [start], start
        while True:
            outs = nxt.get(kk)
            if not outs:
                break
            k2 = outs.pop()
            if not outs:
                del nxt[kk]
            if k2 == start:
                break
            if k2 in loop:
                loop = []
                break
            loop.append(k2)
            kk = k2
        if len(loop) >= 3:
            loops.append(loop)
    patch_n = {}
    for zi, s in sites:
        f = info[zi]
        c, n, U, V, sol = f["fit"]
        R = float(s["patch_cm"])
        mine = [lp_ for lp_ in loops
                if np.linalg.norm(np.mean([kit.K(where[k]) for k in lp_], axis=0) - c) < R + 1.0]
        rep = report[zi]
        if len(mine) != 1 or zi not in _PATCHES:
            ctx.problems.error(f"zoom patch '{s.get('what')}': {len(mine)} hole edges round the site (want 1)")
            continue
        loop = mine[0]
        X0, Y0, u_lo, v_lo, dens = _PATCHES[zi]["map"]
        Pr = np.array([kit.K(where[k]) for k in loop])
        d = Pr - c
        ur, vr, hr = d @ U, d @ V, d @ n
        res = hr - (sol[0] + sol[1] * ur + sol[2] * vr + sol[3] * ur * ur + sol[4] * ur * vr + sol[5] * vr * vr)
        seg = np.hypot(np.diff(np.r_[ur, ur[:1]]), np.diff(np.r_[vr, vr[:1]]))
        sp = float(np.clip(1.3 * np.median(seg), *s.get("spacing_cm", [0.6, 1.1])))
        poly = np.stack([ur, vr], 1)
        gx, gy = [], []
        for row, y in enumerate(np.arange(vr.min(), vr.max() + sp, sp * math.sqrt(3) / 2)):
            for x in np.arange(ur.min() + (sp / 2 if row % 2 else 0.0), ur.max() + sp, sp):
                gx.append(x)
                gy.append(y)
        gx, gy = np.array(gx), np.array(gy)
        keep = _inside(gx, gy, poly)
        dist_rim, _ = _seg_distance(gx, gy, poly, True)
        keep &= dist_rim > 0.6 * sp
        gx, gy = gx[keep], gy[keep]
        nr = len(loop)
        vin = [Vector((float(a), float(b))) for a, b in zip(np.r_[ur, gx], np.r_[vr, gy])]
        vo, eo, fo, ov, oe, of = delaunay_2d_cdt(vin, [], [list(range(nr))], 1, 1e-7, True)
        src_id = [o[0] if len(o) else -1 for o in ov]
        if any(i < 0 for i in src_id):
            ctx.problems.error(f"zoom patch '{s.get('what')}': its rim folds over in the patch's plane")
            continue
        # the fit's miss at the rim, spread inward as a harmonic (smooth) offset along the site's normal
        nv = len(vo)
        is_rim = np.array([i < nr for i in src_id])
        adj = [set() for _ in range(nv)]
        for tri in fo:
            for a_ in tri:
                for b_ in tri:
                    if a_ != b_:
                        adj[a_].add(b_)
        r = np.zeros(nv)
        for i in range(nv):
            if is_rim[i]:
                r[i] = res[src_id[i]]
        inner = np.nonzero(~is_rim & np.array([len(a_) > 0 for a_ in adj]))[0]
        if len(inner):
            idx = {int(i): k for k, i in enumerate(inner)}
            A = np.zeros((len(inner), len(inner)))
            bvec = np.zeros(len(inner))
            for k_, i in enumerate(inner):
                A[k_, k_] = len(adj[i])
                for j in adj[i]:
                    if is_rim[j]:
                        bvec[k_] += r[j]
                    else:
                        A[k_, idx[j]] -= 1.0
            r[inner] = np.linalg.solve(A, bvec)
        uv2 = np.array([[vin[i].x, vin[i].y] for i in src_id])
        pts, N, _, _ = _surface(f["fit"], uv2[:, 0], uv2[:, 1])
        pts = pts + r[:, None] * n[None, :]
        bverts = []
        for i in range(nv):
            if is_rim[i]:
                co = where[loop[src_id[i]]]
            else:
                co = kit.B(pts[i])
                patch_n[_pos_key(co)] = (float(N[i, 0]), float(-N[i, 2]), float(N[i, 1]))
            bverts.append(bm.verts.new(co))
        tris = 0
        for tri in fo:
            a_, b_, c_ = tri
            area2 = ((uv2[b_, 0] - uv2[a_, 0]) * (uv2[c_, 1] - uv2[a_, 1]) -
                     (uv2[c_, 0] - uv2[a_, 0]) * (uv2[b_, 1] - uv2[a_, 1]))
            order = (a_, b_, c_) if area2 > 0 else (a_, c_, b_)
            try:
                face = bm.faces.new([bverts[i] for i in order])
            except ValueError:
                continue
            face.smooth = True
            face.material_index = mat_index
            face[lay] = zi + 1
            for lo, i in zip(face.loops, order):
                lo[uvl].uv = ((X0 + (uv2[i, 0] - u_lo) * dens) / w, (Y0 + (uv2[i, 1] - v_lo) * dens) / h)
            tris += 1
        rep.update({"rim_vertices": nr, "inner_vertices": int(len(gx)), "triangles": tris,
                    "spacing_cm": round(sp, 2), "rim_miss_cm": round(float(np.abs(res).max()), 3)})
    bm.to_mesh(me)
    bm.free()
    me.update()
    vns = []
    for v in me.vertices:
        key = _pos_key(v.co)
        nk = normal_at.get(key)
        if nk is None:
            nk = patch_n.get(key)
        vns.append(tuple(nk) if nk is not None else tuple(v.normal))
    me.normals_split_custom_set_from_vertices(vns)
    me.update()
    ctx._bvh.clear()
    rep_list = [report[zi] for zi, _ in sites]
    ctx.meta.setdefault("zoom", {})["patches"] = rep_list
    kit.log(f"zoom patches: {rep_list}")
    return rep_list


# ========================================================================================== texture clean-up
def paint_zones(kit, ctx, imgs):
    """Clean the hull's texture zone by zone, in the spec's order. Each zone takes a clone of clean planking (a slide
    along the planks, or the mirror image, slid on again while the place found is still dirty): whole within its
    inner radius, fading out by its outer one, and through all of a patch's atlas block. The clone's normal map is
    carried over in the surface's own terms (_transport). A zone done becomes a clean source for the zones after it;
    zones not yet done, and the zone itself, never are."""
    zones = _zones(ctx)
    if not zones:
        return []
    body = ctx.parts["body"]
    me = body.data
    is_cap = np.array([not p.use_smooth for p in me.polygons])
    zp = _patch_ids(me)
    maps = {role: _pixels(img) for role, img in imgs.items()}
    h, w = maps["basecolor"].shape[:2]
    Tf, Bf, Nf = _face_frames(body)
    cen = _face_centres_kit(kit, body)
    all_bvh, all_ids = _face_bvh(body, ~is_cap)
    walk, _ = _face_bvh(body, np.ones(len(me.polygons), dtype=bool))
    done = []
    report = []
    for zi, z in enumerate(zones):
        c = np.array(z["at"], dtype=float)
        r_full, r_fade = (float(x) for x in z["radius_cm"])
        mirror = bool(z["from"].get("mirror_x"))
        dirty = [(np.array(zj["at"], dtype=float), float(zj.get("dirty_cm", zj["radius_cm"][1])))
                 for j, zj in enumerate(zones) if j not in done]
        src_faces = ~is_cap & ((zp == 0) | np.isin(zp - 1, done))
        bvh, ids = _face_bvh(body, src_faces)
        valid = _raster(kit, body, w, h, keep_face=src_faces)[0] >= 0
        ys_l, xs_l, wt_l, P_l, N_l, T_l, B_l = [], [], [], [], [], [], []
        pinfo = _PATCHES.get(zi)
        if pinfo is not None:
            x0, y0, ww, hh = pinfo["block"]
            X0, Y0, u_lo, v_lo, dens = pinfo["map"]
            yy, xx = np.mgrid[y0:y0 + hh, x0:x0 + ww]
            yy, xx = yy.ravel(), xx.ravel()
            pts, N, Su, Sv = _surface(pinfo["fit"], u_lo + (xx + 0.5 - X0) / dens, v_lo + (yy + 0.5 - Y0) / dens)
            ys_l.append(yy)
            xs_l.append(xx)
            wt_l.append(np.ones(len(yy)))
            P_l.append(pts)
            N_l.append(_to_blender(N))
            T_l.append(_to_blender(Su))
            B_l.append(_to_blender(Sv))
        near = (np.linalg.norm(cen - c, axis=1) < r_fade + 1.5) & ~is_cap & (zp == 0)
        owner, pos = _raster(kit, body, w, h, keep_face=near)
        dist = np.linalg.norm(pos - c, axis=2)
        ys, xs = np.nonzero((owner >= 0) & np.isfinite(dist) & (dist < r_fade))
        if len(ys):
            P2 = pos[ys, xs].astype(np.float64)
            fo = owner[ys, xs]
            _, _, _, ok2, _, n2 = _lookup(kit, body, all_bvh, all_ids, P2, 0.5, hits=True, normals=True)
            ys_l.append(ys)
            xs_l.append(xs)
            wt_l.append(1.0 - _smoothstep(r_full, r_fade, dist[ys, xs]))
            P_l.append(P2)
            N_l.append(np.where(ok2[:, None], n2, Nf[fo]))
            T_l.append(Tf[fo])
            B_l.append(Bf[fo])
        if not ys_l:
            ctx.problems.warn(f"zoom clean zone '{z.get('what')}' covers no texels")
            done.append(zi)
            continue
        ys, xs, wt = np.concatenate(ys_l), np.concatenate(xs_l), np.concatenate(wt_l)
        Pt, Nd, Td, Bd = np.vstack(P_l), np.vstack(N_l), np.vstack(T_l), np.vstack(B_l)
        su, sv, sf, ok, sn, left = _clean_sources(kit, body, bvh, ids, Pt, z["from"], dirty,
                                                  float(z.get("reach_cm", 4.0)), walk=walk)
        k = ok
        samples = {role: _sample_valid(arr, valid, su[k], sv[k])[:, :3] for role, arr in maps.items()}
        wk = wt[k][:, None]
        for role, arr in maps.items():
            cur = arr[ys[k], xs[k], :3].astype(np.float64)
            s = samples[role]
            if role == "normal":
                n_src = _transport(s * 2.0 - 1.0, sn[k], Tf[sf[k]], Bf[sf[k]], Nd[k], Td[k], Bd[k], mirror)
                out = (cur * 2.0 - 1.0) * (1 - wk) + n_src * wk
                out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
                arr[ys[k], xs[k], :3] = out * 0.5 + 0.5
            else:
                arr[ys[k], xs[k], :3] = cur * (1 - wk) + s * wk
        report.append({"what": z.get("what"), "texels": int(k.sum()), "missed": int((~k).sum()),
                       "sources_left_dirty": left})
        done.append(zi)
    for role, img in imgs.items():
        _store(kit, img, maps[role])
    ctx.meta.setdefault("zoom", {})["clean_zones"] = report
    kit.log(f"zoom clean zones: {report}")
    return report


def _source_points(z, p):
    src = z["from"]
    q = np.array(p, dtype=float)
    if src.get("mirror_x"):
        q[..., 0] = -q[..., 0]
    if "offset" in src:
        q = q + np.array(src["offset"], dtype=float)
    return q


def map_caps(kit, ctx):
    """The kit's caps left inside clean zones (holes too small to patch): mapped onto the zone's clean source place by
    ONE source face's UV map, carried on (affine) over the whole cap, so the cap shows a continuous piece of planking
    from a single UV island (mapping each corner on its own can put corners on different islands and smear the atlas
    across the cap); a footprint that would leave the island is shrunk toward its middle. Then turned to face out,
    joined to the hull and smoothed with the hull's own normals. Last, every vertex takes the hull's shading normal
    at its place, so the copies along UV seams and round the patches agree."""
    zones = [z for z in _zones(ctx) if "patch_cm" not in z]
    body = ctx.parts["body"]
    me = body.data
    is_cap = np.array([not p.use_smooth for p in me.polygons])
    normal_at = _normals_by_position(me, ~is_cap)
    bvh, ids = _face_bvh(body, ~is_cap)
    w, h = _pixels_size(body)
    owner_all, pos_all = _raster(kit, body, w, h, keep_face=~is_cap)
    uvd = me.uv_layers.active.data
    src_tri = {}
    for p in me.polygons:
        if not is_cap[p.index]:
            src_tri[p.index] = ([np.array(kit.K(me.vertices[v].co)) for v in list(p.vertices)[:3]],
                                [np.array(uvd[li].uv) for li in list(p.loop_indices)[:3]])
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    uvl = bm.loops.layers.uv.active
    caps_done, shrunk = 0, 0
    for g in _cap_groups(bm):
        gc = np.array(kit.K(sum((f.calc_center_median() for f in g), Vector()) / len(g)))
        z = next((z for z in zones if np.linalg.norm(gc - np.array(z["at"])) < float(z["radius_cm"][1])), None)
        if z is None:
            continue
        qc = _source_points(z, gc)
        su, sv, sf, ok = _lookup(kit, body, bvh, ids, qc[None, :], float(z.get("reach_cm", 4.0)))
        if not ok[0]:
            ctx.problems.warn(f"zoom clean zone '{z.get('what')}': no source face for a cap")
            continue
        (P0, P1, P2), (T0, T1, T2) = src_tri[int(sf[0])]
        E = np.stack([P1 - P0, P2 - P0], 1)
        Tm = np.stack([T1 - T0, T2 - T0], 1)

        def uv_of(q):
            ab = np.linalg.lstsq(E, q - P0, rcond=None)[0]
            return T0 + Tm @ ab

        uc = uv_of(qc)
        loops = [lo for f in g for lo in f.loops]
        uvs = np.array([uv_of(_source_points(z, np.array(kit.K(lo.vert.co)))) for lo in loops])
        for _ in range(8):
            tx = np.clip((uvs[:, 0] * w - 0.5).round().astype(int), 0, w - 1)
            ty = np.clip((uvs[:, 1] * h - 0.5).round().astype(int), 0, h - 1)
            good = (owner_all[ty, tx] >= 0) & (np.linalg.norm(pos_all[ty, tx] - qc, axis=1) < 6.0)
            if good.all():
                break
            uvs = uc + (uvs - uc) * 0.8
            shrunk += 1
        for lo, uv in zip(loops, uvs):
            lo[uvl].uv = (float(uv[0]), float(uv[1]))
        verts = {v for f in g for v in f.verts}
        rim_n = Vector()
        for v in verts:
            nk = normal_at.get(_pos_key(v.co))
            if nk is not None:
                rim_n += Vector(nk)
        for f in g:
            f.normal_update()
            if rim_n.length > 0 and f.normal.dot(rim_n) < 0:
                f.normal_flip()
            f.smooth = True
        caps_done += 1
        pts = {_pos_key(v.co) for v in verts}
        rim = [v for v in bm.verts if v not in verts and _pos_key(v.co) in pts]
        bmesh.ops.remove_doubles(bm, verts=list(verts) + rim, dist=1e-6)
    bm.to_mesh(me)
    bm.free()
    me.update()
    vn = []
    for v in me.vertices:
        nk = normal_at.get(_pos_key(v.co))
        vn.append(tuple(nk) if nk is not None else tuple(v.normal))
    me.normals_split_custom_set_from_vertices(vn)
    me.update()
    if me.attributes.get("zoom_patch") is not None:
        me.attributes.remove(me.attributes["zoom_patch"])
    rep = {"caps_joined": caps_done, "cap_footprints_shrunk": shrunk}
    ctx.meta.setdefault("zoom", {})["caps"] = rep
    kit.log(f"zoom caps: {rep}")
    return rep


def _pixels_size(obj):
    img = tripo_images(obj)["basecolor"]
    return img.size[0], img.size[1]


def material_pass(kit, ctx, imgs):
    """Metal and roughness from what each texel shows: brass metal 1 at roughness ~0.36; wood and dark wood metal 0
    at a satin roughness. On the hull (rail and ring are brass) a texel is brass where its colour is brass and Tripo
    also called it fairly metallic; on the wheel by colour alone (Tripo's wheel bake is dark and unsure)."""
    mp = ctx.spec["zoom"]["material_pass"]
    bc = _pixels(imgs["basecolor"])[..., :3].astype(np.float64)
    mr_img = imgs["metallic-roughness"]
    mr = _pixels(mr_img)
    mx, mn = bc.max(-1), bc.min(-1)
    sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
    r, g, b = bc[..., 0], bc[..., 1], bc[..., 2]
    hue = np.degrees(np.arctan2(np.sqrt(3.0) * (g - b), 2 * r - g - b)) % 360.0
    h0, h1 = mp["brass_hue_from"]
    s0, s1 = mp["brass_saturation_below"]
    v0, v1 = mp["brass_value_above"]
    brassy = _smoothstep(h0, h1, hue) * (1.0 - _smoothstep(s0, s1, sat)) * _smoothstep(v0, v1, mx) * (hue < 70.0)
    gear, _ = _raster(kit, ctx.parts["wheel.rear.L"], bc.shape[1], bc.shape[0])
    gear = gear >= 0
    for _ in range(2):
        g2 = gear.copy()
        g2[1:] |= gear[:-1]
        g2[:-1] |= gear[1:]
        g2[:, 1:] |= gear[:, :-1]
        g2[:, :-1] |= gear[:, 1:]
        gear = g2
    t0, t1 = mp["hull_tripo_metal"]
    metal = np.clip(brassy * np.where(gear, 1.0, _smoothstep(t0, t1, mr[..., 2])), 0.0, 1.0)
    rough0 = mr[..., 1].astype(np.float64)
    k = float(mp["keep_variation"])
    is_b = metal > 0.5
    rb = np.clip(float(mp["brass_roughness"]) + k * (rough0 - (np.median(rough0[is_b]) if is_b.any() else 0.4)),
                 *mp["brass_roughness_range"])
    rw = np.clip(float(mp["wood_roughness"]) + k * (rough0 - np.median(rough0[~is_b])), *mp["wood_roughness_range"])
    before = (float(mr[..., 2][is_b].mean()) if is_b.any() else 0.0, float(mr[..., 2][~is_b].mean()))
    mr[..., 1] = metal * rb + (1.0 - metal) * rw
    mr[..., 2] = metal
    _store(kit, mr_img, mr)
    rep = {"brass_share": round(float(is_b.mean()), 3), "brass_metal_before": round(before[0], 2),
           "other_metal_before": round(before[1], 2),
           "brass_roughness": round(float(np.median(rb[is_b])), 3) if is_b.any() else None,
           "wood_roughness": round(float(np.median(rw[~is_b])), 3)}
    ctx.meta["zoom"]["material_pass"] = rep
    kit.log(f"zoom material pass: {rep}")
    return rep


def stretch_hull(kit, ctx):
    """DC-04: Tripo's hull is 30.1 cm long drawn; the design's is 34 x 16 cm. Once everything above is fitted to
    Tripo's hull, the hull is stretched along its length (kit z, about z = 0) by zoom.stretch.z at the same height
    and width, keeping its shading normals (inverse transpose), and the wheels move with it: each by its own
    centre's change, so they stay round and on the floor. The places measured from the hull (the rear and front
    wheel centres, the kingpin's entry and its normal, the wheel and lean pivots) are stretched to match, and the
    rear wheels' clearance from the hull is measured again at rest and at the lean the spec checks."""
    st = ctx.spec["zoom"].get("stretch")
    if not st:
        return None
    s = float(st["z"])
    body = ctx.parts["body"]
    before = _kit_points(kit, body)
    _transform_part(kit, body, np.diag([1.0, 1.0, s]), [0.0, 0.0, 0.0])
    zm = ctx.meta["zoom"]
    rw, fw = zm["rear_wheels"], zm["front_wheel"]
    moves = {"wheel.rear.L": rw["centre_cm"][2], "wheel.rear.R": rw["centre_cm"][2], "wheel.front": fw["centre_cm"][2]}
    for name, zc in moves.items():
        _transform_part(kit, ctx.parts[name], np.eye(3), [0.0, 0.0, (s - 1.0) * zc])
    rw["centre_cm"][2] = round(rw["centre_cm"][2] * s, 3)
    fw["centre_cm"][2] = round(fw["centre_cm"][2] * s, 3)
    fw["kingpin_z_cm"] = round(fw["kingpin_z_cm"] * s, 3)
    if fw.get("kingpin_entry_cm"):
        fw["kingpin_entry_cm"][2] = round(fw["kingpin_entry_cm"][2] * s, 3)
        n = np.array(fw["kingpin_entry_normal"], dtype=float) * [1.0, 1.0, 1.0 / s]
        fw["kingpin_entry_normal"] = [round(float(v), 4) for v in n / np.linalg.norm(n)]
    for name in ("wheel.rear.L", "wheel.rear.R", "wheel.front", "body"):
        pv = ctx.spec["parts"].get(name, {}).get("pivot")
        if isinstance(pv, list) and len(pv) == 3:
            pv[2] = round(float(pv[2]) * s, 3)
    for k in [k for k in ctx._bvh if k and k[0] in ("body", "wheel.rear.L", "wheel.rear.R", "wheel.front")]:
        del ctx._bvh[k]
    after = _kit_points(kit, body)
    bvh = kit.bvh_of([body])[0]
    z = ctx.spec["zoom"]["rear_wheels"]
    lean = float(z.get("lean_check_deg", 0.0))
    R = rw["radius_cm"]
    axis_pt = np.array([0.0, R, rw["centre_cm"][2]])
    clear = {}
    for side in ("wheel.rear.L", "wheel.rear.R"):
        P = _kit_points(kit, ctx.parts[side])
        for a in ((0.0, lean, -lean) if lean > 0 else (0.0,)):
            Rl = _rot([0.0, 0.0, 1.0], a)
            c = _clearance(kit, bvh, (P - axis_pt) @ Rl.T + axis_pt)
            clear[side] = round(min(clear.get(side, 99.0), c), 3)
    rep = {"z_scale": s, "hull_length_cm": [round(float(np.ptp(before[:, 2])), 2), round(float(np.ptp(after[:, 2])), 2)],
           "hull_z_cm": [round(float(after[:, 2].min()), 2), round(float(after[:, 2].max()), 2)],
           "height_cm": round(float(np.ptp(after[:, 1])), 2), "width_cm": round(float(np.ptp(after[:, 0])), 2),
           "rear_centre_z_cm": rw["centre_cm"][2], "kingpin_z_cm": fw["kingpin_z_cm"],
           "rear_wheel_clearance_cm": clear}
    zm["stretch"] = rep
    kit.log(f"zoom hull stretched along its length: {rep}")
    want = float(z["clearance_cm"])
    for side, c in clear.items():
        if c < want - 1e-3:
            ctx.problems.warn(f"zoom: after the stretch {side} clears the hull by {c} cm (wanted {want})")
    return rep


def after_tripo(kit, ctx):
    imgs = tripo_images(ctx.parts["body"])
    repatch(kit, ctx, imgs)
    place_rear_wheels(kit, ctx)
    mirror_wheel_texture(kit, ctx, imgs)
    place_front_wheel(kit, ctx)
    paint_zones(kit, ctx, imgs)
    map_caps(kit, ctx)
    material_pass(kit, ctx, imgs)
    stretch_hull(kit, ctx)


# ======================================================================================= running gear, caster
def _cyl(kit, a, b, r, seg=12, chamfer=0.0, material="brass", r_to=None):
    """A light cylinder from a to b (kit cm): a lathe with an optional one-step chamfer on both ends, or tapered."""
    a = np.asarray(a, dtype=float)
    b = np.asarray(b, dtype=float)
    L = float(np.linalg.norm(b - a))
    if r_to is not None:
        prof = [(0.0, 0.0), (r, 0.0), (r_to, L), (0.0, L)]
    elif chamfer > 0:
        c = min(chamfer, r * 0.5, L * 0.5)
        prof = [(0.0, 0.0), (r - c, 0.0), (r, c), (r, L - c), (r - c, L), (0.0, L)]
    else:
        prof = [(0.0, 0.0), (r, 0.0), (r, L), (0.0, L)]
    return kit.shape({"shape": "lathe", "base": list(a), "axis": list((b - a) / L), "profile": prof,
                      "segments": int(seg), "material": material})


def _box(kit, centre, size, bevel, material="brass"):
    return kit.shape({"shape": "box", "center": list(centre), "size": list(size), "bevel": bevel,
                      "bevel_segments": 1, "material": material})


def build_running_gear(kit, ctx, name, part):
    z = ctx.spec["zoom"]["rear_wheels"]
    rep = ctx.meta["zoom"]["rear_wheels"]
    x0, R, zc = rep["centre_cm"]
    ar = min(float(z["axle_radius_cm"]), rep["hub_ring_radius_cm"][0] - 0.05)   # fits inside the hub's ring
    end = x0 - float(z["axle_into_hub_cm"])
    pieces = [_cyl(kit, [-end, R, zc], [end, R, zc], ar, seg=12, chamfer=0.08)]
    tops = {}
    for sgn in (1, -1):
        xh = sgn * float(z["hanger_x_cm"])
        hit = ctx.snap([xh, 0.5, zc], [0, 1, 0], "body")
        if hit is None:
            ctx.problems.error(f"zoom: no hull above the rear hanger at x = {xh}")
            continue
        top = hit[0][1] + float(z["hanger_into_hull_cm"])
        tops["L" if sgn > 0 else "R"] = round(top, 2)
        hw, ht = float(z["hanger_width_cm"]), float(z["hanger_thickness_cm"])
        pieces.append(_box(kit, [xh, (R + top) / 2, zc], [ht, top - R, hw], 0.06))
        pieces.append(_cyl(kit, [xh - ht / 2 - 0.08, R, zc], [xh + ht / 2 + 0.08, R, zc], ar + 0.25, seg=12,
                           chamfer=0.07))
    rep["axle_radius_cm"] = round(ar, 3)
    rep["hanger_tops_cm"] = tops
    axle = kit.mesh_object("axle.rear", pieces, smooth_deg=40)
    return {"axle.rear": {"objects": [axle], "pivot": [0.0, R, zc], "parent": "root", "kind": "axle"}}


def build_caster(kit, ctx, name, part):
    zc = ctx.spec["zoom"]["caster"]
    fw = ctx.meta["zoom"]["front_wheel"]
    xc, Rf, zk = fw["centre_cm"]
    cb, ct = fw["crown_cm"]
    hx, hz = fw["crown_half_cm"]
    leg_x = fw["leg_x_cm"]
    lt, lw = float(zc["leg_thickness_cm"]), float(zc["leg_width_cm"])
    pr = float(zc["kingpin_radius_cm"])
    ey = fw["kingpin_entry_cm"][1]
    pin_r = float(zc["pin_radius_cm"])
    pieces = [
        _box(kit, [xc, (cb + ct) / 2, zk], [2 * hx, ct - cb, 2 * hz], 0.08),
        _cyl(kit, [xc, ct - 0.05, zk], [xc, ct + 0.22, zk], pr + 0.16, seg=12, chamfer=0.06),
        _cyl(kit, [xc, ct, zk], [xc, ey + float(zc["kingpin_into_hull_cm"]), zk], pr, seg=10),
        _cyl(kit, [xc - leg_x - lt / 2 - 0.1, Rf, zk], [xc + leg_x + lt / 2 + 0.1, Rf, zk], pin_r, seg=8),
    ]
    for sgn in (1, -1):
        lx = xc + sgn * leg_x
        pieces.append(_box(kit, [lx, (Rf + cb + 0.1) / 2, zk], [lt, cb + 0.1 - Rf, lw], 0.06))
        pieces.append(_cyl(kit, [lx - lt / 2, Rf, zk], [lx + lt / 2, Rf, zk], lw / 2, seg=12, chamfer=0.06))
        pieces.append(_cyl(kit, [lx + sgn * lt / 2, Rf, zk], [lx + sgn * (lt / 2 + 0.16), Rf, zk], pin_r + 0.14,
                           seg=10, chamfer=0.05))
    fork = kit.mesh_object("fork.front", pieces, smooth_deg=40)
    p = np.array(fw["kingpin_entry_cm"])
    n = np.array(fw["kingpin_entry_normal"])        # points out of the hull (down and forward)
    mr = float(zc["mount_radius_cm"])
    mount = kit.mesh_object("fork-mount", [_cyl(kit, p - n * 0.1, p + n * 0.2, mr, seg=16, chamfer=0.09)],
                            smooth_deg=40)
    return {"fork.front": {"objects": [fork], "pivot": [xc, ct, zk], "parent": "body", "kind": "fork"},
            "fork-mount": {"objects": [mount], "pivot": list(p), "parent": "body", "kind": "fitting"}}


# ================================================================================================ the rig
def _sail_frame(zs):
    """The sail's shape in its own plane: u = cm aft of the luff line, v = height (kit y). Returns L(t) (the luff),
    Bc(t) (the leech, from the clew up to the head) and the ruled surface P(s, t), s from luff to leech, t from foot
    to head."""
    tack_v, head_v = float(zs["tack_v"]), float(zs["head_v"])
    clew = np.array(zs["clew_uv"], dtype=float)
    head_aft = np.array([float(zs["head_width"]), head_v - 0.12])
    mid = 0.5 * (clew + head_aft)
    d = head_aft - clew
    n = np.array([d[1], -d[0]]) / np.linalg.norm(d)
    if n @ (mid - np.array([0.0, tack_v])) < 0:
        n = -n
    ctrl = mid + 2.0 * float(zs["roach_cm"]) * n
    foot_round = float(zs["foot_round_cm"])

    def L(t):
        t = np.asarray(t, dtype=float)
        return np.stack([np.zeros_like(t), tack_v + t * (head_v - tack_v)], -1)

    def Bc(t):
        t = np.asarray(t, dtype=float)[..., None]
        return (1 - t) ** 2 * clew + 2 * t * (1 - t) * ctrl + t ** 2 * head_aft

    def P(s, t):
        s = np.asarray(s, dtype=float)
        t = np.asarray(t, dtype=float)
        p = (1 - s)[..., None] * L(t) + s[..., None] * Bc(t)
        p[..., 1] -= foot_round * 4 * s * (1 - s) * (1 - t) ** 4
        return p

    return L, Bc, P


def _mean_line(s, p):
    s = np.asarray(s, dtype=float)
    return np.where(s <= p, (2 * p * s - s * s) / (p * p), ((1 - 2 * p) + 2 * p * s - s * s) / ((1 - p) ** 2))


def _sail_outline(zs, n=60):
    """The sail's outline in (u, v) from the tack: luff up, head, leech down, foot forward; and the index ranges of
    the luff, head, leech and foot."""
    _, _, P = _sail_frame(zs)
    t = np.linspace(0, 1, n + 1)
    s = np.linspace(0, 1, n // 4 + 1)
    luff = P(np.zeros_like(t), t)
    head = P(s, np.ones_like(s))[1:]
    leech = P(np.ones_like(t), t[::-1])[1:]
    foot = P(s[::-1], np.zeros_like(s))[1:-1]
    pts = np.vstack([luff, head, leech, foot])
    k0 = len(luff)
    k1 = k0 + len(head)
    k2 = k1 + len(leech)
    return pts, {"luff": (0, k0 - 1), "head": (k0 - 1, k1 - 1), "leech": (k1 - 1, k2 - 1), "foot": (k2 - 1, len(pts))}


def _seg_distance(X, Y, pts, closed):
    """Distance from points (X, Y) to a polyline, and the arc length of the nearest point along it."""
    A = pts if not closed else np.vstack([pts, pts[:1]])
    best = np.full(X.shape, np.inf)
    arc = np.zeros(X.shape)
    run = 0.0
    for i in range(len(A) - 1):
        ax, ay = A[i]
        bx, by = A[i + 1]
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        if L2 < 1e-12:
            continue
        t = np.clip(((X - ax) * dx + (Y - ay) * dy) / L2, 0.0, 1.0)
        d = np.hypot(X - ax - t * dx, Y - ay - t * dy)
        m = d < best
        best = np.where(m, d, best)
        arc = np.where(m, run + t * math.sqrt(L2), arc)
        run += math.sqrt(L2)
    return best, arc


def _inside(X, Y, poly):
    ins = np.zeros(X.shape, dtype=bool)
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if y1 == y2:
            continue
        ins ^= ((y1 > Y) != (y2 > Y)) & (X < (x2 - x1) * (Y - y1) / (y2 - y1) + x1)
    return ins


def _value_noise(rng, h, w, cells, octaves=3):
    out = np.zeros((h, w))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        c = cells * 2 ** o
        g = rng.standard_normal((c + 1, c + 1))
        ys = np.linspace(0, c, h, endpoint=False)
        xs = np.linspace(0, c, w, endpoint=False)
        y0 = np.floor(ys).astype(int)
        x0 = np.floor(xs).astype(int)
        fy = (ys - y0)[:, None]
        fx = (xs - x0)[None, :]
        fy = fy * fy * (3 - 2 * fy)
        fx = fx * fx * (3 - 2 * fx)
        a = g[y0][:, x0]
        b = g[y0][:, x0 + 1]
        cc = g[y0 + 1][:, x0]
        d = g[y0 + 1][:, x0 + 1]
        out += amp * ((a * (1 - fx) + b * fx) * (1 - fy) + (cc * (1 - fx) + d * fx) * fy)
        tot += amp
        amp *= 0.5
    return out / tot


def paint_sail(kit, ctx, zs):
    """The sail's own texture set (base colour and normal map): woven canvas, the ochre band along the foot, a
    stitched hem along the free edges, a stitched seam along the band and a tape where the sail meets the mast."""
    px = int(zs["texture_px"])
    S = float(zs["uv_cm"])
    v0 = float(zs["uv_v0"])
    outline, ranges = _sail_outline(zs, 60)
    tu = (np.arange(px) + 0.5) / px
    U, V = np.meshgrid(tu * S, v0 + tu * S)            # rows from the bottom, as Blender keeps images
    ins = _inside(U, V, outline)
    a, b = ranges["foot"]
    d_foot, arc_foot = _seg_distance(U, V, np.vstack([outline[a:b], outline[:1]]), False)
    a, b = ranges["leech"]
    d_leech, arc_leech = _seg_distance(U, V, outline[a:b + 1], False)
    a, b = ranges["head"]
    d_head, _ = _seg_distance(U, V, outline[a:b + 1], False)
    a, b = ranges["luff"]
    d_luff, _ = _seg_distance(U, V, outline[a:b + 1], False)
    rng = np.random.default_rng(int(zs.get("seed", 7)))
    canvas = np.array(kit.hex_rgb(zs["canvas_color"]))
    band = np.array(kit.hex_rgb(zs["band_color"]))
    band_w = float(zs["band_cm"])
    tex_cm = S / px

    def edge(d, w_):
        return 1.0 - _smoothstep(w_ - tex_cm, w_ + tex_cm, d)

    in_band = edge(d_foot, band_w)
    col = canvas[None, None, :] * (1 - in_band[..., None]) + band[None, None, :] * in_band[..., None]
    mott = _value_noise(rng, px, px, 6, 3)
    mott /= max(np.abs(mott).max(), 1e-6)
    fine = _value_noise(rng, px, px, 48, 2)
    fine /= max(np.abs(fine).max(), 1e-6)
    p = float(zs["weave_cm"])
    warp = np.cos(np.pi * V / p) ** 2
    weft = np.cos(np.pi * U / p) ** 2
    over = np.sign(np.sin(np.pi * U / p) * np.sin(np.pi * V / p))
    weave = np.where(over > 0, warp, weft)
    shade = 1.0 + float(zs["mottle"]) * mott + 0.4 * float(zs["mottle"]) * fine + \
        float(zs["weave_shade"]) * (weave - 0.5)
    hem_w = float(zs["hem_cm"])
    free_d = np.minimum(np.minimum(d_leech, d_foot), d_head)
    hem = edge(free_d, hem_w) * ins
    luff_tape = edge(d_luff, float(zs["luff_tape_cm"])) * ins
    shade *= 1.0 - 0.05 * hem - 0.07 * luff_tape
    dash, gap, sw = float(zs["stitch_cm"]), float(zs["stitch_gap_cm"]), float(zs["stitch_width_cm"])
    on_leech = ((arc_leech % (dash + gap)) < dash).astype(float)
    on_foot = ((arc_foot % (dash + gap)) < dash).astype(float)
    st_in = float(zs["stitch_in_cm"])
    stitch = np.maximum.reduce([
        np.exp(-((d_leech - st_in) / sw) ** 2) * on_leech * (d_leech < d_foot + 0.3),
        np.exp(-((d_foot - st_in) / sw) ** 2) * on_foot * (d_foot < d_leech + 0.3),
        np.exp(-((d_foot - (band_w - st_in)) / sw) ** 2) * on_foot * (d_leech > st_in + 0.2),
    ]) * ins
    seam = np.exp(-((d_foot - band_w) / (1.2 * tex_cm)) ** 2) * ins * (d_leech > 0.2)
    shade *= 1.0 - float(zs["stitch_dark"]) * stitch - 0.10 * seam
    rgb = _encode_srgb(col * shade[..., None])
    img_bc = bpy.data.images.new("zoom-sail-basecolor", px, px, alpha=False)
    pix = np.ones((px, px, 4), dtype=np.float32)
    pix[..., :3] = rgb
    img_bc.pixels.foreach_set(pix.ravel())
    kit._repack_png(img_bc)
    H = (float(zs["weave_height_cm"]) * weave
         + float(zs["hem_height_cm"]) * _smoothstep(0, 1, hem)
         - float(zs["stitch_depth_cm"]) * stitch
         + float(zs["seam_height_cm"]) * np.exp(-((d_foot - band_w + 0.12) / 0.12) ** 2) * (d_leech > 0.2))
    gy, gx = np.gradient(H, tex_cm)
    nrm = np.stack([-gx, -gy, np.ones_like(H)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    img_n = bpy.data.images.new("zoom-sail-normal", px, px, alpha=False)
    img_n.colorspace_settings.name = "Non-Color"
    pn = np.ones((px, px, 4), dtype=np.float32)
    pn[..., :3] = nrm * 0.5 + 0.5
    img_n.pixels.foreach_set(pn.ravel())
    kit._repack_png(img_n)
    ctx.meta["zoom"]["sail_texture"] = {"px": px, "cm_per_texel": round(tex_cm, 4),
                                        "sail_share": round(float(ins.mean()), 3)}
    return img_bc, img_n


def sail_material(kit, zs, img_bc, img_n):
    m = bpy.data.materials.new("zoom-sail")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    t_bc = nt.nodes.new("ShaderNodeTexImage")
    t_bc.image = img_bc
    nt.links.new(t_bc.outputs["Color"], bsdf.inputs["Base Color"])
    t_n = nt.nodes.new("ShaderNodeTexImage")
    t_n.image = img_n
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(t_n.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = float(zs["roughness"])
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = 0.0
    m.use_backface_culling = True
    m["kit_material"] = True
    return m


def build_sail_object(kit, zs, mat):
    """The sail: a ruled, cambered panel with both faces and a rim, UVs flat in its own plane (the same on both
    faces)."""
    _, Bc, P = _sail_frame(zs)
    ns, nt_ = (int(x) for x in zs["grid"])
    S, v0 = float(zs["uv_cm"]), float(zs["uv_v0"])
    x_luff, z_luff = float(zs["x"]), float(zs["luff_z"])
    th = float(zs["thickness_cm"])
    camber, cpos = float(zs["camber_cm"]), float(zs["camber_at"])
    s = np.linspace(0, 1, ns + 1)
    t = np.linspace(0, 1, nt_ + 1)
    T, Sg = np.meshgrid(t, s, indexing="ij")             # [row along t][column along s]
    UV = P(Sg, T)
    luff = np.stack([np.zeros_like(t), float(zs["tack_v"]) + t * (float(zs["head_v"]) - float(zs["tack_v"]))], -1)
    chord = np.linalg.norm(Bc(t) - luff, axis=-1)
    X = x_luff + camber * ((chord / chord.max()) ** 0.5)[:, None] * _mean_line(Sg, cpos)
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    grid = {}
    for side in (1, -1):
        for i in range(nt_ + 1):
            for j in range(ns + 1):
                grid[(side, i, j)] = bm.verts.new(kit.B((X[i, j] + side * th / 2, UV[i, j, 1], z_luff - UV[i, j, 0])))

    def tex(i, j):
        return (UV[i, j, 0] / S, (UV[i, j, 1] - v0) / S)

    def face(vs, uvs):
        try:
            f = bm.faces.new(vs)
        except ValueError:
            return None
        for lo, uv in zip(f.loops, uvs):
            lo[uvl].uv = uv
        return f

    for i in range(nt_):
        for j in range(ns):
            q = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
            for side in (1, -1):
                order = q if side > 0 else q[::-1]
                face([grid[(side,) + k] for k in order], [tex(*k) for k in order])
    loop = [(0, j) for j in range(ns + 1)] + [(i, ns) for i in range(1, nt_ + 1)] + \
           [(nt_, j) for j in range(ns - 1, -1, -1)] + [(i, 0) for i in range(nt_ - 1, 0, -1)]
    for k in range(len(loop)):
        a, b = loop[k], loop[(k + 1) % len(loop)]
        face([grid[(1,) + a], grid[(1,) + b], grid[(-1,) + b], grid[(-1,) + a]], [tex(*a), tex(*b), tex(*b), tex(*a)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("sail")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    kit.set_smooth(me, 60.0)
    return kit.link(bpy.data.objects.new("sail", me))


def build_rig(kit, ctx, name, part):
    z = ctx.spec["zoom"]
    rg, zs = z["rig"], z["sail"]
    px, py, pz = (float(v) for v in rg["pivot"])
    rb, hb = float(rg["barrel_radius_cm"]), float(rg["barrel_half_length_cm"])
    r0, r1 = (float(v) for v in rg["pole_radius_cm"])
    pieces = [
        _cyl(kit, [px - hb, py, pz], [px + hb, py, pz], rb, seg=16, chamfer=0.1),
        _cyl(kit, [px, py, pz], [px, float(rg["pole_top_y"]), pz], r0, seg=12, r_to=r1, material=rg["pole_material"]),
        kit.shape({"shape": "lathe", "base": [px, float(rg["cap_base_y"]), pz], "axis": [0, 1, 0],
                   "profile": rg["cap_profile"], "segments": 14, "material": "brass"}),
        _cyl(kit, [px, py + rb * 0.5, pz], [px, py + rb * 0.5 + float(rg["ferrule_cm"]), pz], r0 + 0.1, seg=12,
             chamfer=0.05),
    ]
    mast = kit.mesh_object("mast", pieces, smooth_deg=50)
    img_bc, img_n = paint_sail(kit, ctx, zs)
    sail = build_sail_object(kit, zs, sail_material(kit, zs, img_bc, img_n))
    st = rg["step"]
    ry = float(st["ring_top_y"])
    lug_in, lug_t, lug_hw = float(st["lug_inner_cm"]), float(st["lug_thickness_cm"]), float(st["lug_half_width_cm"])
    low = ry + float(st["plate_cm"]) - 0.05
    outline = [(-lug_hw, low - py), (lug_hw, low - py)] + \
              [(lug_hw * math.cos(math.radians(a)), lug_hw * math.sin(math.radians(a))) for a in range(0, 181, 20)]
    spieces = [_cyl(kit, [px, ry - 0.08, pz], [px, ry + float(st["plate_cm"]), pz], float(st["plate_radius_cm"]),
                    seg=20, chamfer=0.07)]
    for sgn in (1, -1):
        spieces.append(kit.shape({"shape": "extrude", "center": [px + sgn * (lug_in + lug_t / 2), py, pz],
                                  "outline": outline, "u": [0, 0, 1], "v": [0, 1, 0], "thickness": lug_t,
                                  "bevel": 0.05, "material": "brass"}))
        xi = px + sgn * (lug_in + lug_t)
        spieces.append(_cyl(kit, [xi, py, pz], [xi + sgn * 0.14, py, pz], float(st["pin_head_radius_cm"]), seg=10,
                            chamfer=0.04))
    spieces.append(_cyl(kit, [px - lug_in - lug_t, py, pz], [px + lug_in + lug_t, py, pz], float(st["pin_radius_cm"]),
                        seg=8))
    step = kit.mesh_object("mast-step", spieces, smooth_deg=45)
    pivot = [px, py, pz]
    return {"mast": {"objects": [mast], "pivot": pivot, "parent": "body", "kind": "mast"},
            "sail": {"objects": [sail], "pivot": pivot, "parent": "mast", "kind": "sail"},
            "mast-step": {"objects": [step], "pivot": [px, ry, pz], "parent": "body", "kind": "fitting"}}
