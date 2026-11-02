"""Hike (gearling.09), the three-legged explorer: the parts of its build the kit's spec fields don't cover.

tools/art/gearling_kit.py loads this module for art/3d/gearlings/specs/hike.json and calls its hooks.

after_tripo(kit, ctx)
  1. Upright. Tripo's canister leans about 11 degrees (forward and to its right; the art director: "stand the
     canister upright"). The side wall is fitted as a cylinder and the flat top and bottom as planes; the body
     turns about the canister's bottom centre so the mean of those two axes stands straight up, turns about
     the vertical so the face (the middle of Tripo's two eye sockets) looks straight along +z, and moves so its
     bottom centre sits on the body pivot the spec gives (the root stands under the canister's middle, the
     centre of the three hips).
  2. Face and caps. Tripo sank the canister round its old eyes into shallow sockets, with thin lid shards on
     their rims, and the kit closes the holes the removed parts leave with flat caps of one colour. The whole
     patch round each old eye and lid is cut away (hike.face_clear, never the smile), and every hole is closed
     with a patch that follows the canister's own surface (its radius carried smoothly in from the rim, or the
     flat top or bottom), its normals matching the body's at the rim. Small holes take real pewter texture
     from a clean stretch of the same surface turned about the canister's axis (the art director: "flat caps
     over removed parts must take the surrounding texture where they show"). The two face holes are bigger
     than any clean stretch, so each gets a texture island of its own, laid round the canister: it takes the
     real texels all round its hole and fills the hole from the clean back of the canister, block by block,
     each block chosen to carry on the pewter round it, with no step in detail or tone at the edge
     (fill_islands, after the clean-up below).
  3. Texture clean-up. Tripo baked the removed parts' shadows into the pewter: a dark streak of its key across
     the flat top, dark rims round the eye, lid and leg sockets. Inside the regions listed (hike.cleanup, and a
     ring round every rebuilt cap), the base colour's broad darkening is brought back to the clean pewter
     around it while its fine crackle stays. The dark painted ring round the key's collar stays (the small
     visible gap where the key meets the body), and so does the painted smile (hike.protect). Where Tripo
     never baked the relief at all (the old key's flat band across the top, the gold and dark rims round the
     old leg sockets), the texels are refilled in place from clean pewter of the same flat face, block by
     block, with no step at the edge (hike.refill).
  4. Material pass. The bake gives the pewter roughness 0.77, so it reads as grey felt (the art director). Every
     texel of the metallic-roughness map is rewritten from its base colour: pewter metal 1 with satin
     roughness about 0.44 (half the bake's variation kept); the dark paint (smile, collar gap) metal 0,
     roughness 0.55.
  5. Birch. The remade legs are pale birch, as Tripo's and the reference's are. A seamless birch patch (fine
     lengthwise grain and small brown flecks) is painted into texture space nothing else uses, so the legs
     share the Gearling's one texture set.

build_legs(kit, ctx, name, part)  (spec parts.legs: "build": "build_legs")
  The three legs, remade as the design says ("three legs (remade in Blender as clean cylinders, hinged at the
  top)"): evenly spaced round the canister's bottom and splayed as parts.legs.layout says, each a birch
  dowel with a brass neck pin at its hinge, a brass sleeve and an ankle ring. Each brass dome foot sits on a
  ball swivel at the ankle as its own node (foot.*), so code can keep it flat on the ground whatever the
  leg's angle (turn it by minus its leg's angle).

after_parts(kit, ctx)
  Hike's clover bow. The kit's clover is taller than it is wide; Hike's reference and its Tripo model have a
  chunky clover wider than it is tall: a top loop and two side loops hanging a little lower, each a thick
  ring round a big round hole, on a short round neck. The key keeps the kit's frame, collar, shank and
  layout (the spec's key values); only its mesh is rebuilt here, sized by hike.clover.width_cm.

Spec values this module reads: hike.{face_clear, caps, islands, cleanup, refill, protect, material_pass,
clover}, parts.legs.{layout, shapes_cm, birch}, parts.body.pivot and the key block. Lengths in kit centimetres (x = Hike's left, y up,
z forward, origin at the floor centre).
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
from mathutils.interpolate import poly_3d_calc

LUM = np.array([0.2126, 0.7152, 0.0722])


# ----------------------------------------------------------------------------------------------- helpers
def _unit(v):
    v = np.asarray(v, dtype=float)
    n = np.linalg.norm(v)
    return v / n if n > 1e-12 else v


def _cfg(ctx, key):
    return (ctx.spec.get("hike") or {}).get(key) or {}


def _kit_points(kit, obj):
    co = kit.mesh_np(obj)
    return np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / kit.CM


def _kit_face_data(kit, obj):
    me = obj.data
    fc = kit.face_centres(obj)
    P = np.stack([fc[:, 0], fc[:, 2], -fc[:, 1]], 1) / kit.CM
    n = np.empty(len(me.polygons) * 3)
    me.polygons.foreach_get("normal", n)
    n = n.reshape(-1, 3) @ np.array(obj.matrix_world.to_3x3()).T
    N = np.stack([n[:, 0], n[:, 2], -n[:, 1]], 1)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    A = np.empty(len(me.polygons))
    me.polygons.foreach_get("area", A)
    sm = np.empty(len(me.polygons), dtype=bool)
    me.polygons.foreach_get("use_smooth", sm)
    return P, N, A / kit.CM ** 2, sm


def _rot_between(a, b):
    """3x3 rotation taking unit vector a onto unit vector b (about a x b)."""
    a, b = _unit(a), _unit(b)
    v = np.cross(a, b)
    s, c = np.linalg.norm(v), float(a @ b)
    if s < 1e-12:
        return np.eye(3)
    k = v / s
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + s * K + (1 - c) * K @ K


def _rot_y(deg):
    """Rotation about kit +y: +z turns toward +x for a positive angle."""
    a = math.radians(deg)
    return np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])


def _apply_kit_transform(kit, obj, R, pivot, target):
    """Move obj's mesh by p -> R (p - pivot) + target, all in kit cm (custom normals turn with it)."""
    M = Matrix.Identity(4)
    for r in range(3):
        for c in range(3):
            M[r][c] = float(R[r, c])
    t = np.asarray(target, float) - R @ np.asarray(pivot, float)
    for r in range(3):
        M[r][3] = float(t[r])
    C = kit.KIT_TO_BLENDER_LOCAL
    Mb = C @ M @ C.inverted()
    obj.data.transform(obj.matrix_world.inverted() @ Mb @ obj.matrix_world)
    obj.data.update()


def _dir_of(th, ph):
    return np.array([math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph)])


def _circle_fit(q, w):
    x, y = q[:, 0], q[:, 1]
    sw = np.sqrt(w)
    M = np.stack([x, y, np.ones_like(x)], 1) * sw[:, None]
    sol, *_ = np.linalg.lstsq(M, (x * x + y * y) * sw, rcond=None)
    cx, cy = sol[0] / 2, sol[1] / 2
    r = math.sqrt(max(sol[2] + cx * cx + cy * cy, 1e-12))
    res = np.hypot(x - cx, y - cy) - r
    return (cx, cy), r, float(np.sqrt((res ** 2 * w).sum() / w.sum()))


def _cylinder(a, Q, W):
    a = _unit(a)
    u = _unit(np.cross(a, [0.0, 0.0, 1.0]))
    v = np.cross(a, u)
    c, r, rms = _circle_fit(np.stack([Q @ u, Q @ v], 1), W)
    return rms, c[0] * u + c[1] * v, r


def _smoothstep(e0, e1, x):
    t = np.clip((x - e0) / max(e1 - e0, 1e-9), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def _store(kit, img, a):
    img.pixels.foreach_set(np.clip(a, 0.0, 1.0).astype(np.float32).ravel())
    kit._repack_png(img)


def _sample(arr, uvs):
    h, w = arr.shape[:2]
    x = np.clip((np.asarray(uvs)[:, 0] % 1.0) * w, 0, w - 1).astype(int)
    y = np.clip((np.asarray(uvs)[:, 1] % 1.0) * h, 0, h - 1).astype(int)
    return arr[y, x, :3]


def _box_blur(a, r):
    if r < 1:
        return a
    k = 2 * r + 1
    for ax in (0, 1):
        pad = [(r + 1, r) if i == ax else (0, 0) for i in range(a.ndim)]
        c = np.cumsum(np.pad(a, pad), axis=ax)
        a = (c[k:] - c[:-k]) / k if ax == 0 else (c[:, k:] - c[:, :-k]) / k
    return a


def _norm_blur(a, mask, r):
    """Blur of a (h, w, c) over the texels in mask only (normalised convolution, about a Gaussian)."""
    m = mask.astype(np.float32)
    num = a * m[..., None]
    den = m
    for _ in range(3):
        num = _box_blur(num, r)
        den = _box_blur(den, r)
    return num / np.maximum(den, 1e-6)[..., None], den


def _dilate_into(arr, done, free, steps):
    """Spread arr's values from texels in done into neighbouring texels in free (gutter padding)."""
    done = done.copy()
    for _ in range(steps):
        acc = np.zeros_like(arr)
        cnt = np.zeros(done.shape, dtype=np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sd = np.roll(done, (dy, dx), (0, 1))
            acc += np.roll(arr, (dy, dx), (0, 1)) * sd[..., None]
            cnt += sd
        grow = free & ~done & (cnt > 0)
        arr[grow] = acc[grow] / cnt[grow][:, None]
        done |= grow
    return arr


# ---------------------------------------------------------------------------------------------- upright
def fit_canister(kit, obj):
    """The canister's side-wall axis (a cylinder fit), its radius and the top and bottom planes, in kit cm.
    Only smooth faces count (the kit's caps are flat-shaded)."""
    P, N, A, sm = _kit_face_data(kit, obj)
    flat = sm & (np.abs(N[:, 1]) > 0.9)
    C = (N[flat].T * A[flat]) @ N[flat]
    rough = _unit(np.linalg.eigh(C)[1][:, -1])
    rough *= np.sign(rough[1])
    side = sm & (np.abs(N @ rough) < 0.12)
    Q, W = P[side], A[side]
    best = None
    for th in np.radians(np.arange(0.0, 20.01, 0.5)):
        for ph in np.radians(np.arange(0.0, 360.0, 5.0)):
            s = _cylinder(_dir_of(th, ph), Q, W)[0]
            if best is None or s < best[0]:
                best = (s, th, ph)
    s0, th0, ph0 = best
    for step in (0.25, 0.1, 0.04, 0.015):
        for _ in range(30):
            moved = False
            for dth, dph in ((step, 0.0), (-step, 0.0), (0.0, step * 3), (0.0, -step * 3)):
                th, ph = th0 + math.radians(dth), ph0 + math.radians(dph)
                s = _cylinder(_dir_of(th, ph), Q, W)[0]
                if s < s0:
                    s0, th0, ph0, moved = s, th, ph, True
            if not moved:
                break
    side_axis = _dir_of(th0, ph0)
    rms, on_axis, radius = _cylinder(side_axis, Q, W)
    planes = {}
    for name, sgn in (("top", 1.0), ("bottom", -1.0)):
        sel = sm & ((N @ side_axis) * sgn > math.cos(math.radians(8.0)))
        q, w = P[sel], A[sel]
        c = (q * w[:, None]).sum(0) / w.sum()
        cov = ((q - c).T * w) @ (q - c)
        n = np.linalg.eigh(cov)[1][:, 0]
        n *= np.sign(n @ side_axis) * sgn
        planes[name] = (c, n)
    flat_axis = _unit(planes["top"][1] - planes["bottom"][1])
    up = _unit(side_axis + flat_axis)
    out = {"side_axis": side_axis, "flat_axis": flat_axis, "up": up, "radius": radius, "rms": rms}
    for name in ("bottom", "top"):
        c, n = planes[name]
        t = float(n @ (c - on_axis)) / float(n @ side_axis)
        out[name + "_centre"] = on_axis + t * side_axis
    out["side_tilt_deg"] = math.degrees(math.acos(min(1.0, side_axis[1])))
    out["flat_tilt_deg"] = math.degrees(math.acos(min(1.0, flat_axis[1])))
    out["up_tilt_deg"] = math.degrees(math.acos(min(1.0, up[1])))
    return out


def _cap_groups(bm):
    """The kit's flat caps (connected flat-shaded faces) as lists of BMFaces."""
    bm.faces.ensure_lookup_table()
    seen, groups = set(), []
    for f in bm.faces:
        if f.smooth or f.index in seen:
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


def _cap_info(kit, faces):
    pts = np.array([kit.K(v.co) for v in {v for f in faces for v in f.verts}])
    c = pts.mean(0)
    nrm = Vector((0.0, 0.0, 0.0))
    for f in faces:
        nrm += f.normal * f.calc_area()
    return c, float(np.linalg.norm(pts - c, axis=1).max()), _unit(kit.Kd(nrm))


def upright(kit, ctx):
    body = ctx.parts["body"]
    want = np.array(ctx.point(ctx.spec["parts"]["body"]["pivot"]), dtype=float)
    fit = fit_canister(kit, body)
    R1 = _rot_between(fit["up"], [0.0, 1.0, 0.0])
    piv = fit["bottom_centre"]
    bm = bmesh.new()
    bm.from_mesh(body.data)
    caps = [_cap_info(kit, g) for g in _cap_groups(bm)]
    bm.free()
    eyes = []
    for c, r, n in caps:
        p = R1 @ (c - piv)
        if 1.2 < r < 2.3 and p[2] > 3.0 and 8.0 < p[1] < 16.0:
            eyes.append(p)
    yaw = 0.0
    if len(eyes) == 2:
        eL, eR = sorted(eyes, key=lambda p: -p[0])
        mid = (eL + eR) / 2
        az_mid = math.degrees(math.atan2(mid[0], mid[2]))
        e = eL - eR
        az_line = math.degrees(math.atan2(e[0], e[2])) - 90.0
        yaw = -(az_mid + az_line) / 2
    else:
        ctx.problems.warn(f"hike upright: found {len(eyes)} eye sockets, not 2; no face turn")
    R = _rot_y(yaw) @ R1
    _apply_kit_transform(kit, body, R, piv, want)
    after = fit_canister(kit, body)
    pts = _kit_points(kit, body)
    info = {
        "tilt_before_deg": {"side_wall": round(fit["side_tilt_deg"], 2), "top_and_bottom": round(fit["flat_tilt_deg"], 2),
                            "turned_by": round(fit["up_tilt_deg"], 2)},
        "lean_before": {"forward_deg": round(math.degrees(math.atan2(fit["up"][2], fit["up"][1])), 2),
                        "to_its_right_deg": round(math.degrees(math.atan2(-fit["up"][0], fit["up"][1])), 2)},
        "face_turn_deg": round(yaw, 2),
        "bottom_centre_before": [round(float(x), 2) for x in piv],
        "bottom_centre": [round(float(x), 2) for x in want],
        "tilt_after_deg": {"side_wall": round(after["side_tilt_deg"], 2), "top_and_bottom": round(after["flat_tilt_deg"], 2)},
        "canister_radius_cm": round(after["radius"], 2),
        "top_centre_cm": [round(float(x), 2) for x in after["top_centre"]],
        "highest_cm": round(float(pts[:, 1].max()), 2), "lowest_cm": round(float(pts[:, 1].min()), 2)}
    ctx.meta["hike_upright"] = info
    ctx.hike = {"top_y": float(after["top_centre"][1]), "highest_y": float(pts[:, 1].max()),
                "radius": after["radius"], "bottom": want}
    kit.log(f"hike upright: {info}")


# ------------------------------------------------------------------------------------------------- caps
def _ordered_rim(faces):
    fs = set(faces)
    edges = list({e for f in faces for e in f.edges if sum(1 for lf in e.link_faces if lf in fs) == 1})
    if len(edges) < 3:
        return None
    adj = {}
    for e in edges:
        a, b = e.verts
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)
    if any(len(v) != 2 for v in adj.values()):
        return None
    start = edges[0].verts[0]
    loop, prev, cur = [start], None, start
    while True:
        nxt = adj[cur][0] if adj[cur][0] is not prev else adj[cur][1]
        if nxt is start:
            break
        loop.append(nxt)
        prev, cur = cur, nxt
        if len(loop) > len(adj):
            return None
    return loop if len(loop) == len(adj) else None


def _inside(pt, poly):
    x, y = pt
    ins = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            xc = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
            if xc > x:
                ins = not ins
    return ins


def _seg_dist(pt, poly):
    p = np.asarray(pt)
    a = poly
    b = np.roll(poly, -1, axis=0)
    ab = b - a
    t = np.clip(((p - a) * ab).sum(1) / np.maximum((ab * ab).sum(1), 1e-12), 0, 1)
    return float(np.min(np.linalg.norm(a + ab * t[:, None] - p, axis=1)))


def _patch_mesh(rim, kind, spacing):
    """A patch over a hole whose rim (n, 3) kit cm runs round it: (points (m, 3), triangles, outward (m, 3),
    how many of the points are the rim's, first, and every point's place in the patch's own flat layout (m, 2),
    cm). Side caps follow the canister in cylindrical coordinates
    about the vertical axis (radius carried in from the rim as a smooth membrane); flat caps follow the plane
    through the rim."""
    n = len(rim)
    if kind == "side":
        phi = np.arctan2(rim[:, 0], rim[:, 2])
        phi_c = math.atan2(np.sin(phi).mean(), np.cos(phi).mean())
        r = np.hypot(rim[:, 0], rim[:, 2])
        r_c = float(r.mean())
        dphi = (phi - phi_c + np.pi) % (2 * np.pi) - np.pi
        p2 = np.stack([dphi * r_c, rim[:, 1]], 1)
    else:
        p2 = rim[:, [0, 2]].copy()
    lo, hi = p2.min(0), p2.max(0)
    grid = []
    for gx in np.arange(lo[0] + spacing * 0.5, hi[0], spacing):
        for gy in np.arange(lo[1] + spacing * 0.5, hi[1], spacing):
            if _inside((gx, gy), p2) and _seg_dist((gx, gy), p2) > 0.45 * spacing:
                grid.append((gx, gy))
    coords = [Vector((float(x), float(y))) for x, y in list(p2) + grid]
    edges = [(i, (i + 1) % n) for i in range(n)]
    out = delaunay_2d_cdt(coords, edges, [list(range(n))], 1, 1e-6)
    vco, ofaces, orig = out[0], out[2], out[3]
    m = len(vco)
    src = [ov[0] if len(ov) else -1 for ov in orig]
    order = sorted(range(m), key=lambda i: (0, src[i]) if 0 <= src[i] < n else (1, i))
    new_of = {old: k for k, old in enumerate(order)}
    q2 = np.array([[vco[i][0], vco[i][1]] for i in order])
    tris = [[new_of[i] for i in f] for f in ofaces if len(f) == 3]
    nrim = sum(1 for i in range(m) if 0 <= src[i] < n)
    if nrim != n or not tris:
        return None
    pts = np.zeros((m, 3))
    outward = np.zeros((m, 3))
    pts[:n] = rim
    nbr = [set() for _ in range(m)]
    for t in tris:
        for a in range(3):
            for b in range(3):
                if a != b:
                    nbr[t[a]].add(t[b])
    if kind == "side":
        rr = np.full(m, r_c)
        rr[:n] = r
        for _ in range(200):     # a smooth membrane: each inner radius the mean of its neighbours'
            for i in range(n, m):
                if nbr[i]:
                    rr[i] = np.mean([rr[j] for j in nbr[i]])
        ph = phi_c + q2[:, 0] / r_c
        pts[n:, 0] = rr[n:] * np.sin(ph[n:])
        pts[n:, 1] = q2[n:, 1]
        pts[n:, 2] = rr[n:] * np.cos(ph[n:])
        az = np.arctan2(pts[:, 0], pts[:, 2])
        outward[:, 0], outward[:, 2] = np.sin(az), np.cos(az)
    else:
        A = np.stack([rim[:, 0], rim[:, 2], np.ones(n)], 1)
        coef = np.linalg.lstsq(A, rim[:, 1], rcond=None)[0]
        pts[n:, 0] = q2[n:, 0]
        pts[n:, 2] = q2[n:, 1]
        pts[n:, 1] = coef[0] * q2[n:, 0] + coef[1] * q2[n:, 1] + coef[2]
        outward[:, 1] = 1.0 if kind == "top" else -1.0
    fixed = []
    for t in tris:
        a, b, c = pts[t[0]], pts[t[1]], pts[t[2]]
        if np.cross(b - a, c - a) @ outward[t].mean(0) < 0:
            t = [t[0], t[2], t[1]]
        fixed.append(t)
    frame = {"phi_c": float(phi_c), "r_c": float(r_c)} if kind == "side" else None
    return pts, fixed, outward, n, q2, frame


def _clone(kit, src, pts, outward, dphi, dy):
    """Points of the body's own surface for each patch point, turned dphi about the vertical axis and moved dy:
    their UVs (m, 2) and places (m, 3), or None when a point misses the body."""
    c, s = math.cos(math.radians(dphi)), math.sin(math.radians(dphi))
    q = pts.copy()
    q[:, 0] = pts[:, 0] * c + pts[:, 2] * s
    q[:, 2] = -pts[:, 0] * s + pts[:, 2] * c
    q[:, 1] += dy
    d = outward.copy()
    d[:, 0] = outward[:, 0] * c + outward[:, 2] * s
    d[:, 2] = -outward[:, 0] * s + outward[:, 2] * c
    uvs = np.zeros((len(q), 2))
    hits = np.zeros_like(q)
    for i in range(len(q)):
        loc, _, idx, dist = src["bvh"].ray_cast(kit.B(list(q[i] + d[i] * 1.2)), kit.Bd(list(-d[i])), 2.6 * kit.CM)
        if loc is None or not (0.4 < dist / kit.CM < 2.2):
            return None
        co, uv = src["polys"][idx]
        w = poly_3d_calc(co, loc)
        uvs[i] = [sum(u[0] * wi for u, wi in zip(uv, w)), sum(u[1] * wi for u, wi in zip(uv, w))]
        hits[i] = kit.K(loc)
    return uvs, hits


def _clone_score(uvs, hits, pts, tris, avoid, bc, ref):
    """(cost, None) for a usable stretch, or (None, the reason it isn't)."""
    for centre, rad in avoid:
        if np.min(np.linalg.norm(hits - centre, axis=1)) < rad:
            return None, "near another hole or the smile"
    dens, longest, cents = [], 0.0, []
    for t in tris:
        a3 = 0.5 * np.linalg.norm(np.cross(pts[t[1]] - pts[t[0]], pts[t[2]] - pts[t[0]]))
        e1, e2 = uvs[t[1]] - uvs[t[0]], uvs[t[2]] - uvs[t[0]]
        a2 = 0.5 * abs(e1[0] * e2[1] - e1[1] * e2[0])
        longest = max(longest, np.linalg.norm(e1), np.linalg.norm(e2), np.linalg.norm(uvs[t[2]] - uvs[t[1]]))
        cents.append(uvs[t].mean(0))
        if a3 > 1e-6:
            dens.append(a2 / a3)
    if not dens or longest > 0.03:
        return None, "crosses a texture seam"
    dens = np.array(dens)
    med = float(np.median(dens))
    if med <= 0 or dens.max() > 3 * med or dens.min() < med / 3:
        return None, "uneven texture stretch"
    col = _sample(bc, np.vstack([uvs, np.array(cents)]))
    lum = col @ LUM
    if np.percentile(lum, 5) < 0.72 * ref["lum"] or np.percentile(lum, 95) > 1.3 * ref["lum"]:
        return None, "darker or lighter than the clean pewter"
    warm = float((col[:, 0] - col[:, 2]).mean())
    if abs(warm - ref["warm"]) > 0.06:
        return None, "a different tint"
    return abs(float(np.median(lum)) / ref["lum"] - 1.0), None


def _atlas(kit, body, bc):
    """Texel places on the body (kit cm), which texels it owns, and the texture's density (texels per cm)."""
    h, w = bc.shape[:2]
    pos, fidx = texel_positions(kit, body, w, h)
    used = fidx >= 0
    steps = []
    for a, b, ok in ((pos[:, 1:], pos[:, :-1], used[:, 1:] & used[:, :-1]),
                     (pos[1:, :], pos[:-1, :], used[1:, :] & used[:-1, :])):
        d = np.linalg.norm(a - b, axis=-1)[ok]
        steps.append(d[np.isfinite(d)])
    cm_per_texel = float(np.median(np.concatenate(steps)))
    S = np.zeros((h + 1, w + 1))
    S[1:, 1:] = np.cumsum(np.cumsum(used.astype(np.float64), 0), 1)
    return {"pos": pos, "used": used, "k": 1.0 / cm_per_texel, "S": S, "w": w, "h": h}


def _atlas_clone(kit, atlas, q2, kind, radius, fit, avoid, bc, ref):
    """UVs for a patch from one clean stretch of the texture itself, for a hole where no turned copy of the
    canister's own surface works (one texture island, no seam, the same texel size, clean pewter of the
    right part of the canister). Returns (uvs (m, 2), centre texel, its kit-cm place) or None."""
    pos, used, k, S, w, h = atlas["pos"], atlas["used"], atlas["k"], atlas["S"], atlas["w"], atlas["h"]
    c2 = (q2.min(0) + q2.max(0)) / 2
    reach = float(np.max(np.linalg.norm(q2 - c2, axis=1)))
    R = int(math.ceil(reach * k * 1.15 + 3))
    best = None
    for y in range(R, h - R, 6):
        for x in range(R, w - R, 6):
            if S[y + R + 1, x + R + 1] - S[y - R, x + R + 1] - S[y + R + 1, x - R] + S[y - R, x - R] < (2 * R + 1) ** 2:
                continue
            p = pos[y, x]
            rr = math.hypot(p[0], p[2])
            if kind == "side":
                if not (fit["radius"] - 0.5 < rr < fit["radius"] + 0.4 and fit["bottom"] + reach + 2.0 < p[1] < fit["top"] - reach - 2.0):
                    continue
            elif kind == "bottom":
                if not (p[1] < fit["bottom"] + 0.5 and rr < fit["radius"] - reach - 1.5):
                    continue
            elif not (p[1] > fit["top"] - 0.5 and rr < fit["radius"] - reach - 1.5):
                continue
            if any(np.linalg.norm(p - c) < r + reach for c, r in avoid):
                continue
            ring = [pos[int(round(y + R * math.sin(a))), int(round(x + R * math.cos(a)))]
                    for a in np.linspace(0, 2 * math.pi, 8, endpoint=False)]
            ratio = np.array([np.linalg.norm(q - p) for q in ring]) / (R / k)
            if not np.all(np.isfinite(ratio)) or ratio.min() < 0.7 or ratio.max() > 1.35:
                continue
            sub = bc[y - R:y + R + 1, x - R:x + R + 1, :3].reshape(-1, 3)
            lum = sub @ LUM
            if np.percentile(lum, 5) < 0.72 * ref["lum"] or np.percentile(lum, 95) > 1.3 * ref["lum"]:
                continue
            if abs(float((sub[:, 0] - sub[:, 2]).mean()) - ref["warm"]) > 0.06:
                continue
            cost = abs(float(np.median(lum)) / ref["lum"] - 1.0)
            if best is None or cost < best[0]:
                best = (cost, x, y)
    if best is None:
        return None
    _, x, y = best
    uvs = np.stack([(x + 0.5 + (q2[:, 0] - c2[0]) * k) / w, (y + 0.5 + (q2[:, 1] - c2[1]) * k) / h], 1)
    return uvs, (x, y), pos[y, x]


def _keep_normals(me):
    """Keep the body's corner normals (Tripo's own, custom) as a plain attribute that rides through bmesh edits
    unchanged; patch_caps sets them back as custom normals when the edits are done."""
    if "hike_cn" in me.attributes:
        return
    cn = np.empty(len(me.loops) * 3, dtype=np.float32)
    me.corner_normals.foreach_get("vector", cn)
    me.attributes.new("hike_cn", "FLOAT_VECTOR", "CORNER").data.foreach_set("vector", cn)


def clear_face(kit, ctx):
    """Tripo sank the canister round its old eyes into shallow sockets, and the old lids leave thin shards
    standing on the rims of their holes. The design's canister has plain sides with the face kit on them, so
    the whole patch of surface round each eye and lid (hike.face_clear margins, never the smile) is cut away
    and closed with one flat cap, which patch_caps then rebuilds as a smooth, textured patch."""
    cfg = _cfg(ctx, "face_clear")
    if not cfg:
        return
    body = ctx.parts["body"]
    me = body.data
    _keep_normals(me)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    groups = _cap_groups(bm)
    infos = [_cap_info(kit, g) for g in groups]
    m_eye, m_lid = float(cfg.get("eye_margin_cm", 0.8)), float(cfg.get("lid_margin_cm", 1.0))
    discs = [(c, r + (m_eye if r < 2.3 else m_lid)) for c, r, n in infos if abs(n[1]) < 0.8 and c[2] > 3.0]
    gap = float(cfg.get("protect_gap_cm", 0.3))
    protect = [(np.array(ctx.point(p["around"]), float), float(p["radius_cm"]) + gap)
               for p in ((ctx.spec.get("hike") or {}).get("protect") or [])]
    top = cfg.get("max_y_cm")
    extra = [(np.array(ctx.point(e["around"]), float), float(e["radius_cm"])) for e in cfg.get("extra") or []]
    kill = set()
    for f in bm.faces:
        c = np.array(kit.K(f.calc_center_median()))
        if top is not None and c[1] > float(top) and f.smooth:
            continue
        if any(np.linalg.norm(c - dc) < dr for dc, dr in discs) and not any(np.linalg.norm(c - pc) < pr for pc, pr in protect):
            kill.add(f)
        elif extra:
            corners = [np.array(kit.K(v.co)) for v in f.verts] + [c]
            if any(np.linalg.norm(q - ec) < er for ec, er in extra for q in corners):
                kill.add(f)
    # faces the cut would leave as islands inside it go too, so each hole has one clean rim (glTF meshes are
    # split along UV seams, so faces count as neighbours when they share an edge's place, not its vertices)
    def vk(v):
        return (round(v.co.x / 1e-6), round(v.co.y / 1e-6), round(v.co.z / 1e-6))

    by_edge = {}
    for f in bm.faces:
        for e in f.edges:
            by_edge.setdefault(frozenset((vk(e.verts[0]), vk(e.verts[1]))), []).append(f)
    start = min((f for f in bm.faces if f not in kill), key=lambda f: kit.K(f.calc_center_median())[2])
    seen, stack = {start}, [start]
    while stack:
        f = stack.pop()
        for e in f.edges:
            for nb in by_edge[frozenset((vk(e.verts[0]), vk(e.verts[1])))]:
                if nb not in kill and nb not in seen:
                    seen.add(nb)
                    stack.append(nb)
    islands = [f for f in bm.faces if f not in kill and f not in seen]
    kill.update(islands)
    bmesh.ops.delete(bm, geom=list(kill), context="FACES_ONLY")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    holes = kit.cap_cuts(bm, kit.tripo_maps([body]))      # the kit's own flat caps, rebuilt below
    bm.to_mesh(me)
    bm.free()
    me.update()
    info = {"faces_cut": len(kill), "islands_taken": len(islands), "holes": holes,
            "discs_cm": [{"centre": [round(float(x), 2) for x in c], "radius": round(r, 2)} for c, r in discs]}
    ctx.meta["hike_face_clear"] = info
    kit.log(f"hike face clear: {info}")


def _poly_inside(px, py, poly):
    """Even-odd test of many points (px, py arrays) against one polygon (n, 2)."""
    ins = np.zeros(np.shape(px), dtype=bool)
    x1, y1 = poly[:, 0], poly[:, 1]
    x2, y2 = np.roll(x1, -1), np.roll(y1, -1)
    for a, b, c, d in zip(x1, y1, x2, y2):
        if b == d:
            continue
        cross = (b > py) != (d > py)
        xc = a + (py - b) * (c - a) / (d - b)
        ins ^= cross & (xc > px)
    return ins


def _bilinear(arr, uv):
    """Bilinear samples of an image (rows from the bottom) at UVs (n, 2)."""
    h, w = arr.shape[:2]
    x = np.clip(uv[:, 0] * w - 0.5, 0, w - 1.001)
    y = np.clip(uv[:, 1] * h - 0.5, 0, h - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    return ((arr[y0, x0] * (1 - fx) + arr[y0, x0 + 1] * fx) * (1 - fy)
            + (arr[y0 + 1, x0] * (1 - fx) + arr[y0 + 1, x0 + 1] * fx) * fy)


def _surface(kit, body, w, h):
    """The body's own smooth faces (no rebuilt caps), for ray casts: a BVH and, per face, its corners (Blender
    coords), UVs, UV frame (kit-cm change per texel along u and along v), kit-cm corners and texel corners."""
    me = body.data
    n = len(me.polygons)
    sm = np.empty(n, dtype=bool)
    me.polygons.foreach_get("use_smooth", sm)
    skip = np.zeros(n, dtype=bool)
    if "hike_patch" in me.attributes:
        fl = np.zeros(n, dtype=np.int32)
        me.attributes["hike_patch"].data.foreach_get("value", fl)
        skip = fl > 0
    uvd = me.uv_layers.active.data
    verts = [v.co.copy() for v in me.vertices]
    polys, faces = [], []
    for p in me.polygons:
        if not sm[p.index] or skip[p.index]:
            continue
        vids = list(p.vertices)
        co = [verts[i] for i in vids]
        uv = [tuple(uvd[li].uv) for li in p.loop_indices]
        P = np.array([kit.K(c) for c in co], dtype=float)
        U = np.array(uv, dtype=float) * [w, h]
        best = None
        for j in range(1, len(vids) - 1):
            M = np.array([U[j] - U[0], U[j + 1] - U[0]]).T
            det = float(np.linalg.det(M))
            if best is None or abs(det) > abs(best[0]):
                best = (det, j, M)
        det, j, M = best
        frame = None
        if abs(det) > 1e-9:
            D = np.array([P[j] - P[0], P[j + 1] - P[0]]).T @ np.linalg.inv(M)
            frame = (D[:, 0], D[:, 1])
        polys.append(vids)
        faces.append((co, uv, frame, P, U))
    return BVHTree.FromPolygons(verts, polys, all_triangles=False), faces


def _density(faces):
    """The texture's texel size on the body: texels per cm (the median over its faces)."""
    r = []
    for _, _, _, P, U in faces:
        for j in range(1, len(P) - 1):
            a3 = 0.5 * np.linalg.norm(np.cross(P[j] - P[0], P[j + 1] - P[0]))
            e1, e2 = U[j] - U[0], U[j + 1] - U[0]
            if a3 > 1e-4:
                r.append(0.5 * abs(e1[0] * e2[1] - e1[1] * e2[0]) / a3)
    return math.sqrt(float(np.median(r)))


def _mikk(T, N, Bv):
    """Unit tangents and bitangents the way MikkTSpace makes them: T made square to N, B = sign (N x T), the
    sign that of the UV's own v direction Bv."""
    T = T - (T * N).sum(1, keepdims=True) * N
    T = T / np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    B = np.cross(N, T)
    sgn = np.sign((B * Bv).sum(1, keepdims=True))
    sgn[sgn == 0] = 1.0
    return T, B * sgn


def _unwrap(kit, surf, maps, phi_c, r_c, arc, y):
    """The body's own texture at places on the canister given as arc (cm round from azimuth phi_c, at radius
    r_c) and height y (cm): which places hit the surface, their kit-cm points, and base colour, metal-roughness
    and normal values there. The normals are turned in the surface's own plane only, into the frame of a
    texture island laid out the same way (u round the canister, v up), so their tilt stays relative to the
    surface they came from."""
    bvh, faces = surf
    bc, mr, nm = maps
    n = len(arc)
    phi = phi_c + np.asarray(arc) / r_c
    sp, cp = np.sin(phi), np.cos(phi)
    hit = np.zeros(n, dtype=bool)
    uv, P, N, T, Bv = (np.zeros((n, 2)), np.zeros((n, 3)), np.zeros((n, 3)), np.zeros((n, 3)), np.zeros((n, 3)))
    for i in range(n):
        o = (float(sp[i]), 0.0, float(cp[i]))
        start = [o[0] * (r_c + 1.2), float(y[i]), o[2] * (r_c + 1.2)]
        loc, nrm, idx, _ = bvh.ray_cast(kit.B(start), kit.Bd([-o[0], 0.0, -o[2]]), 2.6 * kit.CM)
        if loc is None:
            continue
        co, fuv, frame, _, _ = faces[idx]
        if frame is None:
            continue
        wts = poly_3d_calc(co, loc)
        uv[i] = [sum(a[0] * b for a, b in zip(fuv, wts)), sum(a[1] * b for a, b in zip(fuv, wts))]
        hit[i] = True
        P[i] = kit.K(loc)
        N[i] = kit.Kd(nrm)
        T[i], Bv[i] = frame
    out = {"hit": hit, "P": P, "bc": np.zeros((n, 3)), "mr": np.zeros((n, 3)),
           "nm": np.tile([0.5, 0.5, 1.0], (n, 1))}
    if hit.any():
        out["bc"][hit] = _bilinear(bc[..., :3], uv[hit])
        out["mr"][hit] = _bilinear(mr[..., :3], uv[hit])
        if nm is not None:
            Ns = N[hit] / np.maximum(np.linalg.norm(N[hit], axis=1, keepdims=True), 1e-9)
            Ts, Bs = _mikk(T[hit], Ns, Bv[hit])
            ph = phi[hit]
            Td = np.stack([np.cos(ph), np.zeros_like(ph), -np.sin(ph)], 1)
            Td = Td - (Td * Ns).sum(1, keepdims=True) * Ns
            Td /= np.maximum(np.linalg.norm(Td, axis=1, keepdims=True), 1e-9)
            Bd = np.cross(Ns, Td)
            v = _bilinear(nm[..., :3], uv[hit]) * 2.0 - 1.0
            n3 = v[:, :1] * Ts + v[:, 1:2] * Bs + v[:, 2:3] * Ns
            nd = np.stack([(n3 * Td).sum(1), (n3 * Bd).sum(1), (n3 * Ns).sum(1)], 1)
            nd /= np.maximum(np.linalg.norm(nd, axis=1, keepdims=True), 1e-9)
            out["nm"][hit] = nd * 0.5 + 0.5
    return out


def _quilt(I, cw, hole, E, valid, b, o, rng, top=5):
    """Fill the hole texels of island I (H, W, 9: base colour, metal-roughness, normal) block by block from the
    exemplar E (He, We, 9): each block is the exemplar block that best matches what is already round it (the
    surface's own texels, weighted by cw, and earlier blocks; base colour and normal tilt), picked at random
    among the closest few, and feathered over earlier blocks. Returns how many blocks it laid."""
    H, W, C = I.shape
    He, We = E.shape[:2]
    mc = [0, 1, 2, 6, 7]
    FE = [np.fft.rfft2(E[..., c]) for c in mc]
    FS2 = np.fft.rfft2((E[..., mc] ** 2).sum(-1))
    SV = np.zeros((He + 1, We + 1))
    SV[1:, 1:] = np.cumsum(np.cumsum(valid.astype(np.float64), 0), 1)
    full = (SV[b:, b:] - SV[:-b, b:] - SV[b:, :-b] + SV[:-b, :-b]) > b * b - 0.5
    cand = np.argwhere(full)
    if len(cand) == 0:
        return 0
    J = np.zeros((H + 2 * b, W + 2 * b, C))
    J[b:b + H, b:b + W] = I
    wk = np.zeros((H + 2 * b, W + 2 * b))
    wk[b:b + H, b:b + W] = cw
    hl = np.zeros((H + 2 * b, W + 2 * b), dtype=bool)
    hl[b:b + H, b:b + W] = hole
    done = np.zeros_like(hl)
    ramp = np.ones(b)
    ramp[:o] = np.arange(1, o + 1) / (o + 1.0)
    ramp[-o:] = ramp[:o][::-1]
    alpha = np.outer(ramp, ramp)
    ys, xs = np.nonzero(hl)
    laid = 0
    for by in range(ys.min() - o, ys.max() + 1, b - o):
        for bx in range(xs.min() - o, xs.max() + 1, b - o):
            win = (slice(by, by + b), slice(bx, bx + b))
            hw = hl[win]
            if not hw.any():
                continue
            m = np.where(hw, done[win].astype(float), wk[win])
            if m.sum() > 0.5:
                tgt = J[win][..., mc]
                Mp = np.zeros((He, We))
                Mp[:b, :b] = m
                acc = FS2 * np.conj(np.fft.rfft2(Mp))
                for ci in range(len(mc)):
                    Kp = np.zeros((He, We))
                    Kp[:b, :b] = tgt[..., ci] * m
                    acc -= 2.0 * FE[ci] * np.conj(np.fft.rfft2(Kp))
                ssd = np.fft.irfft2(acc, s=(He, We))[cand[:, 0], cand[:, 1]] + float((m[..., None] * tgt ** 2).sum())
                order = np.argsort(ssd)[:top]
                close = order[ssd[order] <= ssd[order[0]] * 1.1 + 1e-9]
                pick = cand[close[int(rng.integers(len(close)))]]
            else:
                pick = cand[int(rng.integers(len(cand)))]
            blk = E[pick[0]:pick[0] + b, pick[1]:pick[1] + b]
            cur, dn = J[win], done[win]
            a = np.where(dn, alpha, 1.0)[..., None]
            new = cur * (1.0 - a) + blk * a
            cur[hw] = new[hw]
            dn[hw] = True
            laid += 1
    I[...] = J[b:b + H, b:b + W]
    return laid


def _grow(mask, steps):
    m = mask.copy()
    for _ in range(steps):
        g = m.copy()
        g[1:] |= m[:-1]
        g[:-1] |= m[1:]
        g[:, 1:] |= m[:, :-1]
        g[:, :-1] |= m[:, 1:]
        m = g
    return m


def _meet(I, hole, cw, ring_px=12, blur_px=3):
    """Make the fill meet the surface round it: its fine detail (base colour and normal tilt) as strong as the
    surface's in a ring round the hole, then its broad tone and tilt shifted so there is no step at the hole's
    edge (the differences along the edge, carried smoothly across the hole by inverse-distance weights)."""
    known = cw > 0.5
    ring = _grow(hole, ring_px) & known
    out = {}
    LF, _ = _norm_blur(I, hole, blur_px)
    LK, _ = _norm_blur(I, ring, blur_px)
    hp_f, hp_k = I - LF, I - LK

    def spread(x):     # a robust standard deviation (median absolute deviation)
        return 1.4826 * float(np.median(np.abs(x - np.median(x))))

    s_f, s_k = spread(hp_f[hole][:, :3] @ LUM), spread(hp_k[ring][:, :3] @ LUM)
    g_bc = float(np.clip(s_k / max(s_f, 1e-6), 0.75, 1.25))
    n_f = float(np.median(np.linalg.norm(hp_f[hole][:, 6:8], axis=1)))
    n_k = float(np.median(np.linalg.norm(hp_k[ring][:, 6:8], axis=1)))
    g_n = float(np.clip(n_k / max(n_f, 1e-6), 0.75, 1.25))
    J = I.copy()
    J[..., 0:3] = LF[..., 0:3] + g_bc * hp_f[..., 0:3]
    J[..., 6:8] = LF[..., 6:8] + g_n * hp_f[..., 6:8]
    I[hole] = J[hole]
    out["detail_gain"] = {"base_colour": round(g_bc, 2), "normal": round(g_n, 2)}
    LF, _ = _norm_blur(I, hole, blur_px)
    edge = hole & _grow(known, 2)
    ey, ex = np.nonzero(edge)
    off_e = (LK - LF)[edge]
    hy, hx = np.nonzero(hole)
    off = np.zeros((len(hy), I.shape[2]))
    for s in range(0, len(hy), 4096):
        d2 = (hy[s:s + 4096, None] - ey[None, :]) ** 2 + (hx[s:s + 4096, None] - ex[None, :]) ** 2
        wgt = 1.0 / (d2 + 4.0) ** 1.5
        off[s:s + 4096] = (wgt @ off_e) / wgt.sum(1, keepdims=True)
    I[hy, hx] += off
    out["edge_step_fixed"] = {"base_colour_lum": round(float(np.abs(off_e[:, :3] @ LUM).mean()), 4),
                              "normal_tilt": round(float(np.linalg.norm(off_e[:, 6:8], axis=1).mean()), 4)}
    v = I[..., 6:9] * 2.0 - 1.0
    v[..., 2] = np.maximum(v[..., 2], 0.05)
    v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
    I[..., 6:9] = v * 0.5 + 0.5
    np.clip(I, 0.0, 1.0, out=I)
    return out


def _free_spot(occ, w_, h_):
    """The lowest, then leftmost, place (x, y) where a w_ x h_ rectangle of texels is all free, or None."""
    h, w = occ.shape
    if w_ > w or h_ > h:
        return None
    S = np.zeros((h + 1, w + 1))
    S[1:, 1:] = np.cumsum(np.cumsum(occ.astype(np.float64), 0), 1)
    box = S[h_:, w_:] - S[:-h_, w_:] - S[h_:, :-w_] + S[:-h_, :-w_]
    free = np.argwhere(box < 0.5)
    if len(free) == 0:
        return None
    y, x = free[0]
    return int(x), int(y)


def fill_islands(kit, ctx, imgs, used):
    """Each face hole that no stretch of the canister's own texture covers gets a texture island of its own
    (ctx.hike['islands'], from patch_caps), laid out round the canister at the texture's own texel size. The
    island first takes the surface's real texels all round the hole, then the hole is filled from the clean
    back of the side wall, block by block, each block chosen to carry on what is round it, and its detail and
    tone are made to meet the surface at the hole's edge. Runs after the clean-up, so it meets the cleaned
    pewter; the islands are marked in used, so nothing later paints over them."""
    isl = ctx.hike.get("islands") or []
    if not isl:
        return
    cfg = _cfg(ctx, "islands")
    body = ctx.parts["body"]
    me = body.data
    bc_i, mr_i, n_i = imgs["basecolor"], imgs["metallic-roughness"], imgs.get("normal")
    bc, mr = _pixels(bc_i), _pixels(mr_i)
    nm = _pixels(n_i) if n_i is not None else None
    h, w = bc.shape[:2]
    surf = _surface(kit, body, w, h)
    k = _density(surf[1])
    R = float(ctx.hike["radius"])
    bottom, top = float(ctx.hike["bottom"][1]), float(ctx.hike["top_y"])
    margin = float(cfg.get("margin_cm", 0.8))
    b, o = int(cfg.get("block_px", 24)), int(cfg.get("overlap_px", 8))
    rng = np.random.default_rng(int(cfg.get("seed", 5)))
    avoid = [(np.asarray(c["centre"], float), float(c["radius"]) + 0.5) for c in ctx.hike.get("caps", [])]
    avoid += [(np.array(ctx.point(p["around"]), float), float(p["radius_cm"]) + 0.5)
              for p in ((ctx.spec.get("hike") or {}).get("protect") or [])]
    span = float(cfg.get("exemplar_arc_cm", 20.0))
    We, He = int(span * k), int((top - bottom - 6.0) * k)
    cc, rr = np.meshgrid(np.arange(We), np.arange(He))
    ex = _unwrap(kit, surf, (bc, mr, nm), math.pi, R, -span / 2 + (cc.ravel() + 0.5) / k,
                 bottom + 3.0 + (rr.ravel() + 0.5) / k)
    E = np.concatenate([ex["bc"], ex["mr"], ex["nm"]], 1).reshape(He, We, 9)
    valid = ex["hit"].copy()
    for c, r in avoid:
        valid &= np.linalg.norm(ex["P"] - c, axis=1) > r
    lum = ex["bc"] @ LUM
    med = float(np.median(lum[valid]))
    valid &= (lum > 0.72 * med) & (lum < 1.3 * med)
    valid = valid.reshape(He, We)
    occ = _grow(used, 4)
    occ[:4, :] = occ[-4:, :] = True
    occ[:, :4] = occ[:, -4:] = True
    il = np.zeros(len(me.polygons), dtype=np.int32)
    if "hike_island" in me.attributes:
        me.attributes["hike_island"].data.foreach_get("value", il)
    kp = _kit_points(kit, body)
    uvd = me.uv_layers.active.data
    report = []
    for i, d in enumerate(isl):
        rim = np.asarray(d["rim"], float)
        lo, hi = rim.min(0) - margin, rim.max(0) + margin
        W_, H_ = int(math.ceil((hi[0] - lo[0]) * k)), int(math.ceil((hi[1] - lo[1]) * k))
        turned = False
        spot = _free_spot(occ, W_ + 8, H_ + 8)
        if spot is None:
            spot, turned = _free_spot(occ, H_ + 8, W_ + 8), True
        if spot is None:
            ctx.problems.error(f"hike islands: {d['name']}: no free {W_}x{H_} px texture space for its island")
            continue
        X0, Y0 = spot[0] + 4, spot[1] + 4
        cc, rr = np.meshgrid(np.arange(W_), np.arange(H_))
        a = lo[0] + (cc.ravel() + 0.5) / k
        y = lo[1] + (rr.ravel() + 0.5) / k
        hole = _poly_inside(a, y, rim).reshape(H_, W_)
        s = _unwrap(kit, surf, (bc, mr, nm), d["phi_c"], d["r_c"], a, y)
        known = s["hit"].reshape(H_, W_) & ~hole
        I = np.concatenate([s["bc"], s["mr"], s["nm"]], 1).reshape(H_, W_, 9)
        lk = I[..., :3] @ LUM
        ref = float(np.median(lk[known]))
        tilt = np.linalg.norm(I[..., 6:8] * 2.0 - 1.0, axis=-1)
        t90 = float(np.percentile(tilt[known], 90))
        # the surface's texels the fill carries on from: plain pewter only, never the smile's paint and groove
        # or a speck (dark or sharply tilted texels)
        cw = known * _smoothstep(0.55 * ref, 0.72 * ref, lk) * (1.0 - _smoothstep(1.6 * t90, 2.4 * t90, tilt))
        laid = _quilt(I, cw, hole, E, valid, b, o, rng)
        if not laid:
            ctx.problems.error(f"hike islands: {d['name']}: no clean exemplar block to fill it from")
            continue
        met = _meet(I, hole, cw)
        d.update({"lo": lo, "k": k, "hole": hole, "known": known, "at_px": (X0, Y0)})     # for probes
        have = hole | known
        if (~have).any():
            I = _dilate_into(I, have, ~have, max(W_, H_))
        if turned:
            # u runs up the canister and v back round it (right-handed, as MikkTSpace builds it), so the
            # normals' x is the old y and their y the old -x
            I = np.transpose(I, (1, 0, 2))[::-1].copy()
            nx, ny = I[..., 6].copy(), I[..., 7].copy()
            I[..., 6], I[..., 7] = ny, 1.0 - nx
        Hs, Ws = I.shape[:2]
        bc[Y0:Y0 + Hs, X0:X0 + Ws, :3] = I[..., 0:3]
        bc[Y0:Y0 + Hs, X0:X0 + Ws, 3] = 1.0
        mr[Y0:Y0 + Hs, X0:X0 + Ws, :3] = I[..., 3:6]
        if nm is not None:
            nm[Y0:Y0 + Hs, X0:X0 + Ws, :3] = I[..., 6:9]
        used[Y0:Y0 + Hs, X0:X0 + Ws] = True
        occ[spot[1]:spot[1] + Hs + 8, spot[0]:spot[0] + Ws + 8] = True
        hi_arc = lo[0] + W_ / k
        nloops = 0
        for p in me.polygons:
            if il[p.index] != i + 1:
                continue
            for li in p.loop_indices:
                q = kp[me.loops[li].vertex_index]
                arc = d["r_c"] * ((math.atan2(q[0], q[2]) - d["phi_c"] + math.pi) % (2 * math.pi) - math.pi)
                if turned:
                    uvd[li].uv = ((X0 + (q[1] - lo[1]) * k) / w, (Y0 + (hi_arc - arc) * k) / h)
                else:
                    uvd[li].uv = ((X0 + (arc - lo[0]) * k) / w, (Y0 + (q[1] - lo[1]) * k) / h)
                nloops += 1
        entry = {"cap": d["name"], "island_px": [int(X0), int(Y0), int(Ws), int(Hs)], "turned": turned,
                 "hole_texels": int(hole.sum()),
                 "blocks": int(laid), "patch_corners": nloops}
        entry.update(met)
        report.append(entry)
    _store(kit, bc_i, bc)
    _store(kit, mr_i, mr)
    if nm is not None:
        _store(kit, n_i, nm)
    info = {"texels_per_cm": round(k, 2), "exemplar_px": [We, He], "exemplar_clean": round(float(valid.mean()), 3),
            "islands": report}
    ctx.meta["hike_islands"] = info
    kit.log(f"hike islands: {info}")


def patch_caps(kit, ctx):
    cfg = _cfg(ctx, "caps")
    body = ctx.parts["body"]
    if any(abs(body.matrix_world[i][j] - (1.0 if i == j else 0.0)) > 1e-9 for i in range(4) for j in range(4)):
        raise kit.SpecError("hike caps: the body's object matrix is not identity")
    me = body.data
    _keep_normals(me)
    bc = _pixels(tripo_images(body)["basecolor"])
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    uvl = bm.loops.layers.uv.active
    cnl = bm.loops.layers.float_vector.get("hike_cn")
    pl = bm.faces.layers.int.new("hike_patch")
    isl_layer = bm.faces.layers.int.new("hike_island")
    verts, polys, data, vmap = [], [], [], {}
    for f in bm.faces:
        if not f.smooth:
            continue
        ids = []
        for v in f.verts:
            if v.index not in vmap:
                vmap[v.index] = len(verts)
                verts.append(v.co.copy())
            ids.append(vmap[v.index])
        polys.append(ids)
        data.append(([lp.vert.co.copy() for lp in f.loops], [tuple(lp[uvl].uv) for lp in f.loops]))
    src = {"bvh": BVHTree.FromPolygons(verts, polys, all_triangles=False), "polys": data}

    def key(co):
        return (round(co.x, 7), round(co.y, 7), round(co.z, 7))

    rim_n = {}
    for v in bm.verts:
        if v.is_boundary:
            for lp in v.link_loops:
                if lp.face.smooth:
                    rim_n.setdefault(key(v.co), []).append(Vector(lp[cnl]))
    groups = _cap_groups(bm)
    infos = [_cap_info(kit, g) for g in groups]
    lum_all = _sample(bc, np.array([u for _, uvs in data[::7] for u in uvs])) @ LUM
    glob_lum = float(np.median(lum_all))
    protect = [(np.array(ctx.point(p["around"]), float), float(p["radius_cm"]))
               for p in ((ctx.spec.get("hike") or {}).get("protect") or [])]
    margin = float(cfg.get("margin_cm", 0.9))
    avoid = [(c, r + margin) for c, r, _ in infos] + protect
    report, made, done_faces = [], [], []
    atlas = None
    for gi, (faces, (centre, radius, normal)) in enumerate(zip(groups, infos)):
        kind = "top" if normal[1] > 0.8 else "bottom" if normal[1] < -0.8 else "side"
        name = f"cap {gi} ({kind}, r {radius:.2f} cm at {[round(float(x), 2) for x in centre]})"
        rim_v = _ordered_rim(faces)
        if rim_v is None:
            ctx.problems.warn(f"hike caps: {name}: its rim is not one loop; left flat")
            continue
        rim = np.array([kit.K(v.co) for v in rim_v])
        nw = np.zeros(3)
        for i in range(len(rim)):
            nw += np.cross(rim[i] - centre, rim[(i + 1) % len(rim)] - centre)
        if nw @ normal < 0:
            rim_v = rim_v[::-1]
            rim = rim[::-1].copy()
        spacing = float(np.clip(radius / 3.0, 0.45, 0.9))
        pm = _patch_mesh(rim, kind, spacing)
        if pm is None:
            ctx.problems.warn(f"hike caps: {name}: the patch could not be laid out; left flat")
            continue
        pts, tris, outward, nrim, q2, frame = pm
        island = None
        ring = []
        for i in range(nrim):
            d = rim[i] - centre
            d = d - outward[i] * (d @ outward[i])
            p = rim[i] + _unit(d) * 1.4
            loc, _, idx, dist = src["bvh"].ray_cast(kit.B(list(p + outward[i] * 1.2)), kit.Bd(list(-outward[i])),
                                                     2.6 * kit.CM)
            if loc is not None:
                co, uv = data[idx]
                w = poly_3d_calc(co, loc)
                ring.append([sum(u[0] * wi for u, wi in zip(uv, w)), sum(u[1] * wi for u, wi in zip(uv, w))])
        rcol = _sample(bc, np.array(ring)) if len(ring) >= 4 else None
        # the clean pewter level: the ring round the hole carries the baked shadow, so never darker than the
        # canister's own median
        ref = {"lum": max(float(np.median(rcol @ LUM)), glob_lum) if rcol is not None else glob_lum,
               "warm": float(np.median(rcol[:, 0] - rcol[:, 2])) if rcol is not None else 0.03}
        if kind == "side":
            cands = [(a * sg, dy) for a in range(20, 181, 5) for sg in (1, -1)
                     for dy in (0.0, -1.0, 1.0, -2.0, 2.0, -3.0, 3.0, -4.5)]
        else:
            cands = [(a, 0.0) for a in range(20, 341, 10)]
        best, why_not = None, {}
        for dphi, dy in cands:
            cl = _clone(kit, src, pts, outward, dphi, dy)
            if cl is None:
                why_not["misses the canister"] = why_not.get("misses the canister", 0) + 1
                continue
            sc, reason = _clone_score(cl[0], cl[1], pts, tris, avoid, bc, ref)
            if sc is None:
                why_not[reason] = why_not.get(reason, 0) + 1
                continue
            cost = abs(dphi) / 180.0 + abs(dy) / 6.0 + 4.0 * sc
            if best is None or cost < best[0]:
                best = (cost, dphi, dy, cl[0])
        source = None
        if best is None:
            if atlas is None:
                atlas = _atlas(kit, body, bc)
            fit = {"radius": ctx.hike["radius"], "bottom": float(ctx.hike["bottom"][1]), "top": ctx.hike["top_y"]}
            got = _atlas_clone(kit, atlas, q2, kind, radius, fit, avoid, bc, ref)
            dphi, dy = None, None
            if got is not None:
                uvs, texel, place = got
                source = {"texture_island_texel": [int(texel[0]), int(texel[1])],
                          "from_cm": [round(float(v), 2) for v in place],
                          "turned_copies_refused": why_not}
            else:
                # no stretch of the canister's own texture is big enough: the patch gets a texture island of
                # its own, filled after the clean-up (fill_islands) so it carries on the pewter round it
                if frame is None:
                    ctx.problems.warn(f"hike caps: {name}: no clean stretch of pewter to clone ({why_not}) and "
                                      f"no texture island for a {kind} cap; left flat")
                    continue
                island = len(ctx.hike.setdefault("islands", []))
                ctx.hike["islands"].append({"name": f"cap {gi}", "phi_c": frame["phi_c"], "r_c": frame["r_c"],
                                            "rim": q2[:nrim].copy()})
                uvs = np.zeros((len(pts), 2))
                source = {"own_texture_island": island, "turned_copies_refused": why_not}
        else:
            _, dphi, dy, uvs = best
        tri_n = np.zeros_like(pts)
        for t in tris:
            nn = np.cross(pts[t[1]] - pts[t[0]], pts[t[2]] - pts[t[0]])
            for i in t:
                tri_n[i] += nn
        vn = []
        for i in range(len(pts)):
            if i < nrim:
                lst = rim_n.get(key(rim_v[i].co))
                if lst:
                    s = Vector((0.0, 0.0, 0.0))
                    for x in lst:
                        s += x
                    vn.append(s.normalized())
                    continue
            n_in = _unit(tri_n[i]) if np.linalg.norm(tri_n[i]) > 1e-12 else outward[i]
            vn.append(kit.Bd(list(n_in)))
        nv = [bm.verts.new(kit.B(list(p))) for p in pts]
        mat = faces[0].material_index
        for t in tris:
            try:
                f = bm.faces.new([nv[i] for i in t])
            except ValueError:
                continue
            f.material_index = mat
            f.smooth = True
            f[pl] = 1
            f[isl_layer] = 0 if island is None else island + 1
            for lp, i in zip(f.loops, t):
                lp[uvl].uv = (float(uvs[i][0]), float(uvs[i][1]))
                lp[cnl] = vn[i]
        done_faces.extend(faces)
        made.append({"centre": centre, "radius": radius, "kind": kind})
        entry = {"cap": gi, "kind": kind, "radius_cm": round(radius, 2),
                 "centre_cm": [round(float(x), 2) for x in centre], "triangles": len(tris)}
        if source is None:
            entry.update({"clone_turn_deg": dphi, "clone_up_cm": dy})
        else:
            entry.update(source)
        report.append(entry)
    old = list({v for f in done_faces for v in f.verts})
    bmesh.ops.delete(bm, geom=list(set(done_faces)), context="FACES_ONLY")
    bmesh.ops.delete(bm, geom=[v for v in old if v.is_valid and not v.link_faces], context="VERTS")
    bm.to_mesh(me)
    bm.free()
    a = me.attributes["hike_cn"]
    cn = np.empty(len(me.loops) * 3, dtype=np.float32)
    a.data.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    ln = np.linalg.norm(cn, axis=1)
    if (ln < 0.5).any():
        ctx.problems.warn(f"hike caps: {int((ln < 0.5).sum())} corners lost their normals")
        cn[ln < 0.5] = [0.0, 0.0, 1.0]
        ln = np.linalg.norm(cn, axis=1)
    cn /= ln[:, None]
    me.normals_split_custom_set([tuple(map(float, v)) for v in cn])
    me.attributes.remove(me.attributes["hike_cn"])
    me.update()
    ctx.meta["hike_caps"] = report
    ctx.hike["caps"] = made
    kit.log(f"hike caps: rebuilt {len(made)} of {len(groups)}: {report}")


# --------------------------------------------------------------------------------------------- textures
def tripo_images(obj):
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


def texel_positions(kit, obj, w, h):
    """For each texel (rows from the bottom, as Blender keeps images): the kit-cm point of obj's surface that owns
    it (nan where none does) and the face (-1 where none). Rebuilt caps own no texels (they borrow them)."""
    me = obj.data
    me.calc_loop_triangles()
    uvd = me.uv_layers.active.data
    uvs = np.empty(len(uvd) * 2)
    uvd.foreach_get("uv", uvs)
    uvs = uvs.reshape(-1, 2)
    kc = _kit_points(kit, obj)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    tris = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("loops", tris)
    tris = tris.reshape(-1, 3)
    polys = np.empty(len(me.loop_triangles), dtype=np.int64)
    me.loop_triangles.foreach_get("polygon_index", polys)
    skip = np.zeros(len(me.polygons), dtype=bool)
    if "hike_patch" in me.attributes:
        flags = np.zeros(len(me.polygons), dtype=np.int32)
        me.attributes["hike_patch"].data.foreach_get("value", flags)
        skip = flags > 0
    pos = np.full((h, w, 3), np.nan, dtype=np.float32)
    fidx = np.full((h, w), -1, dtype=np.int32)
    for ti in range(len(tris)):
        if skip[polys[ti]]:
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
        ins = (l1 >= -1e-4) & (l2 >= -1e-4) & (l3 >= -1e-4)
        if not ins.any():
            continue
        P = kc[lv[L]]
        p = l1[..., None] * P[0] + l2[..., None] * P[1] + l3[..., None] * P[2]
        sub = pos[y0:y1 + 1, x0:x1 + 1]
        sub[ins] = p[ins]
        fs = fidx[y0:y1 + 1, x0:x1 + 1]
        fs[ins] = polys[ti]
    return pos, fidx


def clean_textures(kit, ctx, imgs, pos, used, rules):
    """Bring broad baked darkening back to the clean pewter round it, inside each rule's region, keeping the fine
    crackle: new = colour x (wide blur of the region's clean texels / narrow blur of all its texels)."""
    bc = _pixels(imgs["basecolor"])
    col = bc[..., :3].copy()
    h, w = col.shape[:2]
    has = ~np.isnan(pos[..., 0])
    P = np.where(has[..., None], pos, 1e6).astype(np.float32)
    prot = np.ones((h, w), dtype=np.float32)
    for p in (ctx.spec.get("hike") or {}).get("protect") or []:
        d = np.linalg.norm(P - np.array(ctx.point(p["around"]), np.float32), axis=-1)
        prot *= _smoothstep(float(p["radius_cm"]), float(p["radius_cm"]) + float(p.get("feather_cm", 0.3)), d)
    report = []
    for rule in rules:
        c = np.array(ctx.point(rule["around"]), np.float32)
        R, fe = float(rule["radius_cm"]), float(rule.get("feather_cm", 0.5))
        d = np.linalg.norm(P - c, axis=-1)
        region = has & (d <= R)
        if rule.get("min_y") is not None:
            region &= P[..., 1] >= float(rule["min_y"])
        if rule.get("max_y") is not None:
            region &= P[..., 1] <= float(rule["max_y"])
        if not region.any():
            ctx.problems.warn(f"hike texture clean-up: '{rule.get('what')}' covers no texels")
            continue
        keep = np.ones((h, w), dtype=np.float32)
        for kp in rule.get("keep") or []:
            dk = np.linalg.norm(P - np.array(ctx.point(kp["around"]), np.float32), axis=-1)
            keep *= _smoothstep(float(kp["radius_cm"]), float(kp["radius_cm"]) + float(kp.get("feather_cm", 0.3)), dk)
        rs, rl = int(rule.get("blur_px", 5)), int(rule.get("target_blur_px", 18))
        ys, xs = np.nonzero(region)
        pad = 3 * rl + 4
        y0, y1, x0, x1 = max(0, ys.min() - pad), min(h, ys.max() + pad + 1), max(0, xs.min() - pad), min(w, xs.max() + pad + 1)
        sub = col[y0:y1, x0:x1].copy()
        reg = region[y0:y1, x0:x1]
        kp_ = keep[y0:y1, x0:x1]
        lum = sub @ LUM
        cut = np.percentile(lum[reg & (kp_ > 0.99)], float(rule.get("clean_pct", 35)))
        clean = reg & (kp_ > 0.99) & (lum >= cut)
        low, _ = _norm_blur(sub, reg & (kp_ > 0.5), rs)
        tgt, den = _norm_blur(sub, clean, rl)
        fallback = np.median(sub[clean], axis=0)
        tgt = np.where(den[..., None] > 0.02, tgt, fallback)
        gain = np.clip(tgt / np.maximum(low, 1e-4), float(rule.get("min_gain", 0.6)), float(rule.get("max_gain", 3.0)))
        wgt = reg * (1.0 - _smoothstep(R - fe, R, d[y0:y1, x0:x1])) * kp_ * prot[y0:y1, x0:x1]
        new = sub * (1.0 + (gain - 1.0) * wgt[..., None])
        changed = wgt > 1e-3
        before = float((low[changed] @ LUM).min()) if changed.any() else 0.0
        sub[changed] = new[changed]
        col[y0:y1, x0:x1] = sub
        report.append({"what": rule.get("what"), "texels": int(changed.sum()), "darkest_before": round(before, 3),
                       "clean_lum": round(float(fallback @ LUM), 3)})
    bc[..., :3] = _dilate_into(col, used, ~used, 3)
    _store(kit, imgs["basecolor"], bc)
    ctx.meta["hike_texture_cleanup"] = report
    kit.log(f"hike texture clean-up: {report}")


def refill(kit, ctx, imgs, pos, fidx):
    """Stretches of Tripo's texture on the flat top and bottom that still carry a removed part's print (the
    flat band its old key left across the top, the gold and dark rims round its old leg sockets) are refilled
    in place from clean texels of the same flat face (the same texture island, so the same texel size and the
    same way round), block by block, each block chosen to carry on what is round it, with no step in detail or
    tone at the edge (hike.refill)."""
    cfg = _cfg(ctx, "refill")
    regions = cfg.get("regions") or []
    if not regions:
        return
    bc_i, mr_i, n_i = imgs["basecolor"], imgs["metallic-roughness"], imgs.get("normal")
    bc, mr = _pixels(bc_i), _pixels(mr_i)
    nm = _pixels(n_i) if n_i is not None else np.tile(np.array([0.5, 0.5, 1.0, 1.0], np.float32), bc.shape[:2] + (1,))
    A = np.concatenate([bc[..., :3], mr[..., :3], nm[..., :3]], -1).astype(np.float64)
    h, w = A.shape[:2]
    has = ~np.isnan(pos[..., 0])
    P = np.where(has[..., None], pos, 1e6).astype(np.float64)
    R = float(ctx.hike["radius"])
    rr = np.hypot(P[..., 0], P[..., 2])
    _, FN, _, _ = _kit_face_data(kit, ctx.parts["body"])
    ny = np.where(fidx >= 0, FN[np.maximum(fidx, 0), 1], 0.0)     # each texel's face: how far it faces up
    b, o = int(cfg.get("block_px", 24)), int(cfg.get("overlap_px", 8))
    rng = np.random.default_rng(int(cfg.get("seed", 7)))
    caps = ctx.hike.get("caps", [])
    report = []
    for reg in regions:
        face = reg["face"]
        on = has & ((ny > 0.5) if face == "top" else (ny < -0.5))     # the flat face and its sloped socket rims
        hole = np.zeros((h, w), dtype=bool)
        if reg.get("segment"):
            a0, a1 = (np.array(ctx.point(q), float) for q in reg["segment"])
            ab = a1 - a0
            t = np.clip(((P - a0) @ ab) / float(ab @ ab), 0.0, 1.0)
            d = np.linalg.norm(P - (a0 + t[..., None] * ab), axis=-1)
            hole |= on & (d <= float(reg["half_width_cm"]))
        if reg.get("round_caps_cm") is not None:
            for cap in caps:
                if cap["kind"] == face:
                    c = np.asarray(cap["centre"], float)
                    d = np.linalg.norm(P - c, axis=-1)
                    # the old socket's sloped rim too, however steep (never the side wall)
                    near = has & (np.abs(P[..., 1] - c[1]) < 1.2) & (rr < R - 0.4)
                    hole |= near & (d <= float(cap["radius"]) + float(reg["round_caps_cm"]))
        keep = [(np.array(ctx.point(kp["around"]), float), float(kp["radius_cm"])) for kp in reg.get("keep_out") or []]
        for kc, kr in keep:
            hole &= np.linalg.norm(P - kc, axis=-1) > kr
        if not hole.any():
            ctx.problems.warn(f"hike refill: '{reg.get('what')}' covers no texels")
            continue
        clean = on & ~_grow(hole, 6) & (rr < R - 0.9)
        for cap in caps:
            clean &= np.linalg.norm(P - np.asarray(cap["centre"], float), axis=-1) > float(cap["radius"]) + 1.0
        for kc, kr in keep:
            clean &= np.linalg.norm(P - kc, axis=-1) > kr + 0.5
        lum = A[..., :3] @ LUM
        med = float(np.median(lum[clean]))
        clean &= (lum > 0.75 * med) & (lum < 1.3 * med)
        ys, xs = np.nonzero(on)
        E = A[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        valid = clean[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        ys, xs = np.nonzero(hole)
        pad = 2 * b
        y0, y1, x0, x1 = max(0, ys.min() - pad), min(h, ys.max() + pad + 1), max(0, xs.min() - pad), min(w, xs.max() + pad + 1)
        I = A[y0:y1, x0:x1].copy()
        hl = hole[y0:y1, x0:x1]
        known = on[y0:y1, x0:x1] & ~hl
        lk = I[..., :3] @ LUM
        ref = float(np.median(lk[known]))
        tilt = np.linalg.norm(I[..., 6:8] * 2.0 - 1.0, axis=-1)
        t90 = float(np.percentile(tilt[known], 90))
        cw = known * _smoothstep(0.55 * ref, 0.72 * ref, lk) * (1.0 - _smoothstep(1.6 * t90, 2.4 * t90, tilt))
        laid = _quilt(I, cw, hl, E, valid, b, o, rng)
        if not laid:
            ctx.problems.warn(f"hike refill: '{reg.get('what')}': no clean block to refill it from")
            continue
        met = _meet(I, hl, cw)
        sub = A[y0:y1, x0:x1]
        sub[hl] = I[hl]
        entry = {"what": reg.get("what"), "texels": int(hl.sum()), "blocks": int(laid),
                 "exemplar_texels": int(valid.sum())}
        entry.update(met)
        report.append(entry)
    bc[..., :3] = A[..., 0:3]
    mr[..., :3] = A[..., 3:6]
    _store(kit, bc_i, bc)
    _store(kit, mr_i, mr)
    if n_i is not None:
        nm[..., :3] = A[..., 6:9]
        _store(kit, n_i, nm)
    ctx.meta["hike_refill"] = report
    kit.log(f"hike refill: {report}")


def material_pass(kit, ctx, imgs):
    mp = _cfg(ctx, "material_pass")
    bc = _pixels(imgs["basecolor"])[..., :3]
    mr_img = imgs["metallic-roughness"]
    mr = _pixels(mr_img)
    lum = bc @ LUM
    paint = 1.0 - _smoothstep(float(mp.get("paint_lum_below", 0.2)), float(mp.get("pewter_lum_above", 0.32)), lum)
    rough0 = mr[..., 1].copy()
    metal0 = mr[..., 2].copy()
    pr = float(mp.get("pewter_roughness", 0.44))
    keep = float(mp.get("keep_variation", 0.5))
    centre = float(mp.get("bake_pewter_roughness", 0.773))
    lo, hi = mp.get("pewter_roughness_range", [0.38, 0.5])
    rough_pw = np.clip(pr + keep * (rough0 - centre), lo, hi)
    mr[..., 1] = paint * float(mp.get("paint_roughness", 0.55)) + (1.0 - paint) * rough_pw
    mr[..., 2] = 1.0 - paint
    _store(kit, mr_img, mr)
    pw = paint < 0.5
    ctx.meta["hike_material_pass"] = {"pewter": {"metallic": 1.0, "roughness": pr, "variation_kept": keep},
                                      "paint": {"metallic": 0.0, "roughness": float(mp.get("paint_roughness", 0.55))}}
    kit.log(f"hike material pass: pewter texels {pw.mean():.0%}: metal {metal0[pw].mean():.2f} -> 1, rough "
            f"{rough0[pw].mean():.2f} -> {mr[..., 1][pw].mean():.2f}; paint texels {(~pw).mean():.1%}")


def _wrap_noise(rng, h, w, cells_y, cells_x, octaves=3):
    """Smooth noise that tiles in both directions (bilinear value noise, summed octaves)."""
    out = np.zeros((h, w))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        cy, cx = cells_y * 2 ** o, cells_x * 2 ** o
        g = rng.standard_normal((cy, cx))
        ys = np.arange(h) * cy / h
        xs = np.arange(w) * cx / w
        y0, x0 = np.floor(ys).astype(int), np.floor(xs).astype(int)
        fy, fx = (ys - y0)[:, None], (xs - x0)[None, :]
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        a = g[y0 % cy][:, x0 % cx]
        b = g[y0 % cy][:, (x0 + 1) % cx]
        c = g[(y0 + 1) % cy][:, x0 % cx]
        d = g[(y0 + 1) % cy][:, (x0 + 1) % cx]
        out += amp * ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy)
        tot += amp
        amp *= 0.5
    return out / tot


def _largest_free_rect(free, block=4):
    """The largest axis-aligned rectangle of free texels (x, y from the bottom left, width, height), in px."""
    h, w = free.shape
    H, W = h // block, w // block
    fb = free[:H * block, :W * block].reshape(H, block, W, block).all(axis=(1, 3))
    heights = np.zeros(W, dtype=int)
    best = (0, 0, 0, 0, 0)
    for row in range(H):
        heights = np.where(fb[row], heights + 1, 0)
        stack = []
        for i in range(W + 1):
            cur = int(heights[i]) if i < W else 0
            start = i
            while stack and stack[-1][1] >= cur:
                s, hg = stack.pop()
                if hg * (i - s) > best[0]:
                    best = (hg * (i - s), s, row - hg + 1, i - s, hg)
                start = s
            stack.append((start, cur))
    _, bx, by, bw, bh = best
    return bx * block, by * block, bw * block, bh * block


def paint_birch(kit, ctx, imgs, used):
    """A seamless birch patch in texture space nothing else uses: u along the leg, v once round it."""
    bz = ctx.spec["parts"]["legs"]["birch"]
    bc_img, mr_img, n_img = imgs["basecolor"], imgs["metallic-roughness"], imgs.get("normal")
    bc, mr = _pixels(bc_img), _pixels(mr_img)
    h, w = bc.shape[:2]
    pad, gap = 3, 3
    occupied = used.copy()
    for _ in range(pad + gap):
        occupied = (occupied | np.roll(occupied, 1, 0) | np.roll(occupied, -1, 0) | np.roll(occupied, 1, 1)
                    | np.roll(occupied, -1, 1))
    occupied[:pad + 1, :] = occupied[-pad - 1:, :] = True
    occupied[:, :pad + 1] = occupied[:, -pad - 1:] = True
    fx, fy, fw, fh = _largest_free_rect(~occupied)
    along_want, round_want = int(bz.get("along_px", 384)), int(bz.get("round_px", 112))
    tall = fh > fw
    long_side, short_side = (fh, fw) if tall else (fw, fh)
    n_along, n_round = min(long_side, along_want), min(short_side, round_want)
    if n_along < 96 or n_round < 32:
        ctx.problems.error(f"hike birch: the largest free texture space is only {fw}x{fh} px")
    pw, ph = (n_round, n_along) if tall else (n_along, n_round)
    x0, y0 = fx + (fw - pw) // 2, fy + (fh - ph) // 2
    rng = np.random.default_rng(int(bz.get("seed", 9)))
    base = np.array(kit.hex_rgb(bz.get("color", "#D9C2A0")))
    grain = _wrap_noise(rng, n_round, n_along, 26, 3, 3)
    broad = _wrap_noise(rng, n_round, n_along, 3, 2, 2)
    shade = (1.0 + float(bz.get("grain", 0.035)) * grain / max(np.abs(grain).max(), 1e-6)
             + float(bz.get("broad", 0.03)) * broad / max(np.abs(broad).max(), 1e-6))
    patch = base[None, None, :] * shade[..., None]
    fleck = np.array(kit.hex_rgb(bz.get("fleck_color", "#B08A60")))
    yy, xx = np.mgrid[0:n_round, 0:n_along].astype(float)
    fl_len, fl_wid = bz.get("fleck_len_px", [2.5, 6.0]), bz.get("fleck_wid_px", [0.9, 1.8])
    for _ in range(int(bz.get("flecks", 12))):
        cx, cy = rng.uniform(0, n_along), rng.uniform(0, n_round)
        lx, ly = rng.uniform(*fl_len) * n_along / 384, rng.uniform(*fl_wid) * n_round / 112
        dx = (xx - cx + n_along / 2) % n_along - n_along / 2
        dy = (yy - cy + n_round / 2) % n_round - n_round / 2
        f = np.exp(-((dx / lx) ** 2 + (dy / ly) ** 2) * 1.6) * rng.uniform(0.3, 0.6)
        patch = patch * (1 - f[..., None]) + fleck[None, None, :] * f[..., None]
    enc = np.where(patch <= 0.0031308, patch * 12.92, 1.055 * np.power(np.clip(patch, 0, None), 1 / 2.4) - 0.055)
    rough = float(bz.get("roughness", 0.6)) + 0.03 * grain
    if tall:     # along the leg runs up the image
        enc = np.transpose(enc, (1, 0, 2))
        rough = rough.T
    ys, xs = slice(y0 - pad, y0 + ph + pad), slice(x0 - pad, x0 + pw + pad)
    bc[ys, xs, :3] = np.pad(enc, ((pad, pad), (pad, pad), (0, 0)), mode="wrap")
    bc[ys, xs, 3] = 1.0
    mr[ys, xs, 1] = np.pad(rough, pad, mode="wrap")
    mr[ys, xs, 2] = 0.0
    _store(kit, bc_img, bc)
    _store(kit, mr_img, mr)
    if n_img is not None:
        nm = _pixels(n_img)
        nm[ys, xs, 0], nm[ys, xs, 1], nm[ys, xs, 2] = 0.5, 0.5, 1.0
        _store(kit, n_img, nm)
    ctx.hike["birch"] = {"x0": x0 / w, "y0": y0 / h, "w": pw / w, "h": ph / h, "tall": tall}
    ctx.meta["hike_birch_px"] = {"at": [int(x0), int(y0)], "size": [int(pw), int(ph)], "along_the_leg": "up" if tall else "across"}
    kit.log(f"hike birch patch {pw}x{ph} px at ({x0}, {y0}) from the bottom left (free space {fw}x{fh} at "
            f"({fx}, {fy}))")


def after_tripo(kit, ctx):
    upright(kit, ctx)
    clear_face(kit, ctx)
    patch_caps(kit, ctx)
    body = ctx.parts["body"]
    imgs = tripo_images(body)
    for need in ("basecolor", "metallic-roughness"):
        if need not in imgs:
            raise kit.SpecError(f"hike: the Tripo material has no {need} map")
    w, h = imgs["basecolor"].size
    pos, fidx = texel_positions(kit, body, w, h)
    used = fidx >= 0
    me = body.data
    uvd = me.uv_layers.active.data
    sm = np.empty(len(me.polygons), dtype=bool)
    me.polygons.foreach_get("use_smooth", sm)
    for p in me.polygons:
        if not sm[p.index]:     # a cap left flat: its one texel and its neighbours stay as they are
            u, v = uvd[p.loop_start].uv
            x, y = int(u * w), int(v * h)
            used[max(0, y - 2):y + 3, max(0, x - 2):x + 3] = True
    cl = _cfg(ctx, "cleanup")
    rules = list(cl.get("rules") or [])
    ring = cl.get("cap_ring_cm") or {}
    for cap in ctx.hike.get("caps", []):
        extra = float(ring.get(cap["kind"], 0.0))
        if extra > 0:
            rules.append({"what": f"round the rebuilt {cap['kind']} cap at {[round(float(x), 1) for x in cap['centre']]}",
                          "around": [float(x) for x in cap["centre"]], "radius_cm": cap["radius"] + extra,
                          "feather_cm": 0.5, "blur_px": int(ring.get("blur_px", 4)),
                          "target_blur_px": int(ring.get("target_blur_px", 14)),
                          "clean_pct": float(ring.get("clean_pct", 30))})
    clean_textures(kit, ctx, imgs, pos, used, rules)
    refill(kit, ctx, imgs, pos, fidx)
    fill_islands(kit, ctx, imgs, used)
    for a in ("hike_patch", "hike_island"):
        if a in me.attributes:
            me.attributes.remove(me.attributes[a])
    material_pass(kit, ctx, imgs)
    paint_birch(kit, ctx, imgs, used)


# ------------------------------------------------------------------------------------------------- legs
def leg_layout(kit, ctx, lay):
    """Hips, rest splay, leg length and each leg's frame for spec parts.legs.layout."""
    bottom = np.array(ctx.point(ctx.spec["parts"]["body"]["pivot"]), float)
    hinge_y = bottom[1] - float(lay["hinge_below_body_cm"])
    ankle_h = float(lay["ankle_height_cm"])
    theta = math.radians(float(lay["rest_splay_deg"]))
    L = (hinge_y - ankle_h) / math.cos(theta)
    legs = {}
    for name, az in lay["azimuth_deg"].items():
        a = math.radians(float(az))
        radial = np.array([math.sin(a), 0.0, math.cos(a)])
        hip = bottom + radial * float(lay["hip_radius_cm"])
        hip[1] = hinge_y
        down = _unit(radial * math.sin(theta) + np.array([0.0, -math.cos(theta), 0.0]))
        legs[name] = {"azimuth_deg": float(az), "hip": hip, "down": down,
                      "x": np.array([math.cos(a), 0.0, -math.sin(a)]), "ankle": hip + down * L, "radial": radial}
    return {"hinge_y": hinge_y, "ankle_h": ankle_h, "theta": theta, "L": L, "legs": legs, "bottom": bottom}


def _lathe(kit, profile, segs, origin, X, Y, Z, mat):
    v, f = kit.lathe_pieces(profile, segs)
    return kit.place_local(v, list(origin), list(X), list(Y), list(Z)), f, mat


def _birch_shaft(kit, name, r_top, r_bot, y_top, y_bot, segs, origin, X, Y, Z, birch, mat, nr=1):
    """A tapered birch dowel along local Y (y_top above y_bot) with UVs on the birch patch: along the leg one way,
    once round it the other, the seam on the leg's inner side."""
    O, Xv, Yv, Zv = (np.asarray(origin, float), np.asarray(X, float), np.asarray(Y, float), np.asarray(Z, float))
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")
    rings = []
    for i in range(nr + 1):
        f = i / nr
        r = r_top + (r_bot - r_top) * f
        y = y_top + (y_bot - y_top) * f
        ring = []
        for s in range(segs + 1):
            a = 2 * math.pi * s / segs + math.pi      # the seam (s = 0) faces local -z, in under the body
            p = O + Xv * (r * math.cos(a)) + Yv * y + Zv * (-r * math.sin(a))
            if s < segs:
                v = bm.verts.new(tuple(kit.B(list(p))))
            else:
                v = ring[0][0]
            ring.append((v, s / segs, f))
        rings.append(ring)
    for i in range(nr):
        for s in range(segs):
            q = (rings[i][s], rings[i + 1][s], rings[i + 1][s + 1], rings[i][s + 1])
            fc = bm.faces.new([c[0] for c in q])
            for lp, c in zip(fc.loops, q):
                along, around = c[2], c[1]
                if birch["tall"]:
                    lp[uvl].uv = (birch["x0"] + birch["w"] * around, birch["y0"] + birch["h"] * (1 - along))
                else:
                    lp[uvl].uv = (birch["x0"] + birch["w"] * along, birch["y0"] + birch["h"] * around)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    kit.set_smooth(me, 60)
    return kit.link(bpy.data.objects.new(name, me))


def build_legs(kit, ctx, name, part):
    lay = part["layout"]
    geo = leg_layout(kit, ctx, lay)
    L = geo["L"]
    sh = part["shapes_cm"]
    tripo_mat = ctx.parts["body"].data.materials[0]
    brass = sh.get("material", "brass")
    out = {}
    for leg, d in geo["legs"].items():
        hip, X = d["hip"], d["x"]
        Y = -d["down"]                              # local +y up along the leg, toward the hip
        Z = np.cross(X, Y)                          # local +z: square to the leg, outward and up
        side = leg.split(".", 1)[1]
        pieces = []
        nk, sv, rg, sf, ft = sh["neck"], sh["sleeve"], sh["ring"], sh["shaft"], sh["foot"]
        pieces.append(_lathe(kit, [(0, nk["top"]), (nk["r"], nk["top"]), (nk["r"], -nk["bottom"]), (0, -nk["bottom"])],
                             int(nk.get("segments", 16)), hip, X, Y, Z, brass))
        prof = kit.rounded_disc_profile(sv["r"], sv["length"], sv["bevel"], steps=2)
        pieces.append(_lathe(kit, [(r, y - sv["top"] - sv["length"] / 2) for r, y in prof], int(sv.get("segments", 24)),
                             hip, X, Y, Z, brass))
        yc = -(L - rg["above_ankle"])
        prof = kit.rounded_disc_profile(rg["r"], rg["length"], rg["bevel"], steps=2)
        pieces.append(_lathe(kit, [(r, y + yc) for r, y in prof], int(rg.get("segments", 20)), hip, X, Y, Z, brass))
        brass_obj = kit.mesh_object(leg + "-brass", pieces, smooth_deg=50)
        y_top = -sv["top"] - sv["length"] + sf["into_sleeve"]
        y_bot = yc + rg["length"] / 2 - sf["into_ring"]
        shaft = _birch_shaft(kit, leg + "-shaft", sf["r_top"], sf["r_bottom"], y_top, y_bot, int(sf.get("segments", 20)),
                             hip, X, Y, Z, ctx.hike["birch"], tripo_mat)
        out[leg] = {"objects": [shaft, brass_obj], "pivot": [float(v) for v in hip],
                    "axes": {"x": [float(v) for v in X], "y": [float(v) for v in Y]}, "parent": "body", "kind": "leg",
                    "motion": {"rotate": "x", "positive": "draws the foot in under the body (local -z)",
                               "stretch_deg": round(math.degrees(geo["theta"]), 2),
                               "perch_deg": -float(lay.get("perch_extra_splay_deg", 0.0))}}
        ankle = d["ankle"]
        up = np.array([0.0, 1.0, 0.0])
        Zf = np.cross(X, up)
        hA = geo["ankle_h"]
        top = -hA + ft["height"]
        base_y = -hA + ft["bevel"] + 0.35
        dome = [(0.0, -hA), (ft["r_bottom"], -hA), (ft["r_max"], -hA + ft["bevel"]), (ft["r_max"] * 0.985, base_y)]
        k = int(ft.get("arc_steps", 8))
        for i in range(1, k + 1):
            a = math.pi / 2 * i / k
            rr = ft["r_max"] * 0.985 * math.cos(a)
            dome.append((max(rr, ft["r_neck"]), base_y + (top - base_y) * math.sin(a)))
        dome.append((0.0, top))
        rb = ft["ball_r"]
        nb = int(ft.get("ball_rings", 10))
        ball = [(rb * math.cos(-math.pi / 2 + math.pi * i / nb), rb * math.sin(-math.pi / 2 + math.pi * i / nb))
                for i in range(int(ft.get("ball_rings", 10)) + 1)]
        foot = kit.mesh_object("foot." + side, [_lathe(kit, dome, int(ft.get("segments", 32)), ankle, X, up, Zf, brass),
                                                _lathe(kit, ball, int(ft.get("ball_segments", 16)), ankle, X, up, Zf, brass)],
                               smooth_deg=55)
        out["foot." + side] = {"objects": [foot], "pivot": [float(v) for v in ankle],
                               "axes": {"x": [float(v) for v in X], "y": [0.0, 1.0, 0.0]}, "parent": leg, "kind": "foot",
                               "motion": {"rotate": "x", "keep_level": "turn by minus its leg's angle; a ball swivel"}}
    ctx.hike["legs"] = geo
    perch = geo["theta"] + math.radians(float(lay.get("perch_extra_splay_deg", 0.0)))
    lift = L * (1.0 - math.cos(geo["theta"]))
    drop = L * (math.cos(geo["theta"]) - math.cos(perch))
    R0 = float(lay["hip_radius_cm"])
    r_rest, r_perch = R0 + L * math.sin(geo["theta"]), R0 + L * math.sin(perch)
    fr = float(sh["foot"]["r_max"])
    ctx.meta["hike_legs"] = {
        "leg_length_hip_to_ankle_cm": round(L, 3), "rest_splay_deg": float(lay["rest_splay_deg"]),
        "hinge_y_cm": round(geo["hinge_y"], 3), "ankle_height_cm": geo["ankle_h"],
        "stretch_lift_cm": round(lift, 3), "stretch_top_cm": round(ctx.hike["highest_y"] + lift, 3),
        "perch_drop_cm": round(drop, 3), "ankle_radius_rest_cm": round(r_rest, 3), "ankle_radius_perch_cm": round(r_perch, 3),
        "perch_feet_width_cm": round(2 * (r_perch * math.sin(math.radians(60)) + fr), 3),
        "rest_feet_width_cm": round(2 * (r_rest * math.sin(math.radians(60)) + fr), 3)}
    kit.log(f"hike legs: {ctx.meta['hike_legs']}")
    return out


# ------------------------------------------------------------------------------------------------- key
def _clover_field(kit, X, Y, p):
    hub = float(p.get("hub_y", 0.216))
    a = math.radians(float(p.get("side_drop_deg", 20.0)))
    d_t, d_s = float(p.get("top_dist", 0.235)), float(p.get("side_dist", 0.325))
    r_o, r_i = float(p.get("loop_r", 0.24)), float(p.get("hole_r", 0.105))
    f, holes = None, None
    for x, y in ((0.0, hub + d_t), (-d_s * math.cos(a), hub - d_s * math.sin(a)), (d_s * math.cos(a), hub - d_s * math.sin(a))):
        o = kit.sd_circle(X, Y, x, y, r_o)
        hl = kit.sd_circle(X, Y, x, y, r_i)
        f = o if f is None else kit.smin(f, o, 0.04)
        holes = hl if holes is None else np.minimum(holes, hl)
    f = kit.smin(f, kit.sd_circle(X, Y, 0.0, hub, float(p.get("hub_r", 0.14))), 0.03)
    f = kit.smin(f, kit.sd_capsule(X, Y, (0.0, 0.0), (0.0, hub), float(p.get("neck_r", 0.1))), 0.04)
    return np.maximum(f, -holes)


def _clover_key_pieces(kit, ctx):
    """Shank and bow in key-local cm, laid out as the kit lays out its own (key_pieces)."""
    k = ctx.spec["key"]
    p = _cfg(ctx, "clover")
    width = float(p.get("width_cm", 7.4))
    thick = float(k.get("thickness_cm", 0.7))
    shank = float(k.get("shank_cm", 2.4))
    rs = float(k.get("shank_radius_cm", 0.5))
    lc = float(k.get("collar_cm", 1.0))
    mat = k.get("material", "brass")
    pieces = []
    sv, sf = kit.lathe_pieces(kit.rounded_disc_profile(rs, shank + lc * 0.6, 0.12), 16)
    pieces.append(([(x, y + (shank + lc * 0.6) / 2 - lc * 0.3, z) for x, y, z in sv], sf, k.get("shank_material", mat)))
    base = lc * 0.35 + shank - 0.15

    def fn(X, Y):
        return _clover_field(kit, X, Y, p)

    probe = np.vstack(kit.field_loops(fn, -0.8, 0.8, -0.4, 1.2, 0.0, 0.004, res=240))
    lo, hi = probe.min(0), probe.max(0)
    unit = width / (hi[0] - lo[0])
    bevel = min(0.3 * thick, 0.05 * width)
    loops = kit.field_loops(fn, lo[0] - 0.05, hi[0] + 0.05, lo[1] - 0.05, hi[1] + 0.05, -bevel / unit,
                           float(p.get("outline_tol_cm", 0.03)) / unit, res=320)
    v, f = kit.flat_solid([lp * unit for lp in loops], thick, bevel)
    pieces.append(([(x, y + base, z) for x, y, z in v], f, mat))
    bow = np.array(v)
    info = {"width_cm": round(float(np.ptp(bow[:, 0])), 2), "height_cm": round(float(np.ptp(bow[:, 1])), 2),
            "thickness_cm": round(float(np.ptp(bow[:, 2])), 2),
            "lowest_above_collar_base_cm": round(float(bow[:, 1].min() + base), 2),
            "top_above_collar_base_cm": round(float(bow[:, 1].max() + base), 2),
            "collar_top_cm": round(lc * 0.65, 2), "unit_cm": round(unit, 3)}
    ctx.meta["hike_clover"] = info
    kit.log(f"hike clover bow: {info}")
    if info["lowest_above_collar_base_cm"] < info["collar_top_cm"] + 0.2:
        ctx.problems.error("hike clover: the bow's lowest point comes within 2 mm of the collar's top")
    return pieces


def after_parts(kit, ctx):
    key = ctx.parts.get("key")
    if key is None:
        ctx.problems.error("hike: no key to give its clover")
        return
    tmp = kit.mesh_object("key-hike-clover", _clover_key_pieces(kit, ctx), frame=key.matrix_world.copy(), local=True,
                          smooth_deg=50)
    old = key.data
    key.data = tmp.data
    bpy.data.objects.remove(tmp, do_unlink=True)
    if old.users == 0:
        bpy.data.meshes.remove(old)
    key.data.name = "key"
    kit.log("hike: key rebuilt with Hike's clover bow (the kit's frame, collar and shank layout kept)")
    # The kit's perch_footprint turns nodes by setting rotation_quaternion, which only counts once an object's
    # rotation mode is QUATERNION (make_clips sets it, but later); Hike's perch pose turns its legs and feet.
    for o in ctx.parts.values():
        o.rotation_mode = "QUATERNION"
