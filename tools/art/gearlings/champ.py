"""Champ (gearling.03), the painted rocking pony: the parts of its build the kit's spec fields don't cover.

tools/art/gearling_kit.py loads this module for art/3d/gearlings/specs/champ.json and calls its hooks:

after_tripo(kit, ctx)
  1. Material pass. Every Tripo surface Champ keeps is paint or bare wood (chestnut paint, cream mane and
     tail, honey rockers, cream leaves), but the low model's metal-rough bake carries metal of about 0.1
     (0.14 at the 90th percentile), which greys the paint. The metal channel is set to 0 everywhere; the
     baked roughness (0.55 to 0.65, satin) stays.
  2. The head is straightened. Tripo made it as in the reference picture, turned about 13 degrees to
     Champ's left and rolled about 3 degrees, but the shared face kit puts the eyes in mirror image about
     Champ's centre line, and the design's rest pose looks straight ahead. Turning the whole head as one
     piece would leave a step of up to 1 cm in the painted line round the neck, so the turn is blended in
     over the bottom of the neck instead: the seam ring where the head meets the body stays exactly where
     Tripo made it (it still meets the body's opening), and from spec champ.straighten_head.blend_cm above
     it along the neck the head turns fully. Vertex normals turn with their vertices. The two mane curls
     that rest on the withers sit below the seam's plane, so they stay put on the back.

after_parts(kit, ctx)
  3. The eyes fit Tripo's sockets. Taking Tripo's eyes out leaves two capped sockets in the head, 1.5 to
     1.6 cm in radius. The face kit's eyes are 2.0 cm in radius and stand 60 percent out of the surface: on
     Champ's small head they look bulging next to the reference, and centred on the spec's mirror-image spot
     they cover the sockets with little to spare. With spec champ.face_fit, each eye (with its lid) is
     centred on its own socket (the smallest circle round the socket's rim), made radius_cm in radius and
     set so that 'proud' of its diameter stands out of the socket, and the module checks that every point of
     the rim is at least cover_margin_cm inside the eye. The lids keep the kit's gap and thickness, so they
     still close fully, and the kit's look, tilt, rest and blink values are unchanged. Taking face_fit out
     of the spec gives the kit's own eyes.
  4. Champ's key. The kit's tulip is narrow with three pointed tips, on a thin shank in a plain cylinder;
     Champ's reference and its Tripo model have a chunky carved tulip, wider than it is tall, with three
     rounded petals (a taller middle petal standing in front of two side petals that lean out), on a short
     round stem in a brass collar with a base ring. The key keeps the kit's frame (it still turns about its
     own local y, the shank) and its spec values (size, thickness, stem radius, materials); its mesh and the
     collar's are rebuilt here, and the module checks that the collar covers the hole Tripo's collar left.

Spec values this module reads: champ.straighten_head {pivot, neck_axis, yaw_deg, roll_deg, blend_cm},
champ.face_fit {radius_cm, proud, cover_margin_cm}, champ.tulip {middle_proud_cm, stem_cm} and champ.collar
{flange_radius_cm, flange_top_cm, top_cm, sink_cm}, plus the spec's face and key blocks. Lengths in kit
centimetres (x = Champ's left, y up, z forward, origin at the floor centre).
"""
import itertools
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector


# ------------------------------------------------------------------------------------------- helpers
def _kit_from_blender(co, cm):
    """(n, 3) Blender metres -> kit centimetres (x left, y up, z forward)."""
    return np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / cm


def _blender_from_kit(kv, cm):
    return np.stack([kv[:, 0], -kv[:, 2], kv[:, 1]], 1) * cm


def _rodrigues(v, axis, ang):
    """Rotate rows of v (n, 3) about the unit axis by per-row angles ang (n,) radians."""
    c = np.cos(ang)[:, None]
    s = np.sin(ang)[:, None]
    k = np.asarray(axis, dtype=np.float64)
    kxv = np.cross(np.broadcast_to(k, v.shape), v)
    kdv = (v @ k)[:, None]
    return v * c + kxv * s + k[None, :] * kdv * (1 - c)


def _rot_kit(axis_name, deg):
    """3x3 rotation in kit axes about x, y or z by deg (right-hand rule)."""
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    if axis_name == "x":
        return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    if axis_name == "y":
        return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def _axis_angle(R):
    """Unit axis and angle (radians) of a 3x3 rotation."""
    ang = math.acos(max(-1.0, min(1.0, (np.trace(R) - 1) / 2)))
    if ang < 1e-9:
        return np.array([0.0, 1.0, 0.0]), 0.0
    ax = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]) / (2 * math.sin(ang))
    return ax / np.linalg.norm(ax), ang


def _champ(ctx, name):
    return (ctx.spec.get("champ") or {}).get(name) or {}


def _caps(kit, obj):
    """The flat caps the kit's split left on a part: [(centre, unit normal, rim points (n, 3))] in kit cm.
    A cap is a connected group of flat-shaded faces; its vertices are the hole's rim."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    mw = obj.matrix_world
    seen = set()
    out = []
    for f in bm.faces:
        if f.smooth or f.index in seen:
            continue
        grp, stack = [], [f]
        seen.add(f.index)
        while stack:
            g = stack.pop()
            grp.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if not h.smooth and h.index not in seen:
                        seen.add(h.index)
                        stack.append(h)
        verts = {v.index: v.co.copy() for g in grp for v in g.verts}
        P = np.array([kit.K(mw @ co) for co in verts.values()], dtype=np.float64)
        c = P.mean(0)
        n = np.linalg.svd(P - c)[2][2]
        out.append((c, n / np.linalg.norm(n), P))
    bm.free()
    return out


def _enclosing_circle(Q):
    """Smallest circle round 2D points Q (n, 2): the best of every circle through two or three of them."""
    best = None

    def holds(c, r):
        return bool(np.all(np.linalg.norm(Q - c, axis=1) <= r + 1e-9))

    for i, j in itertools.combinations(range(len(Q)), 2):
        c = (Q[i] + Q[j]) / 2
        r = float(np.linalg.norm(Q[i] - c))
        if (best is None or r < best[1]) and holds(c, r):
            best = (c, r)
    for i, j, k in itertools.combinations(range(len(Q)), 3):
        a, b, d = Q[i], Q[j], Q[k]
        den = 2 * (a[0] * (b[1] - d[1]) + b[0] * (d[1] - a[1]) + d[0] * (a[1] - b[1]))
        if abs(den) < 1e-12:
            continue
        ux = ((a @ a) * (b[1] - d[1]) + (b @ b) * (d[1] - a[1]) + (d @ d) * (a[1] - b[1])) / den
        uy = ((a @ a) * (d[0] - b[0]) + (b @ b) * (a[0] - d[0]) + (d @ d) * (b[0] - a[0])) / den
        c = np.array([ux, uy])
        r = float(np.linalg.norm(a - c))
        if (best is None or r < best[1]) and holds(c, r):
            best = (c, r)
    return best


def _swap_mesh(kit, obj, name, pieces, smooth_deg):
    """Give obj a new mesh built from pieces in its own kit-local space (its frame stays)."""
    tmp = kit.mesh_object(name + "-champ", pieces, frame=obj.matrix_world.copy(), local=True, smooth_deg=smooth_deg)
    old = obj.data
    obj.data = tmp.data
    bpy.data.objects.remove(tmp, do_unlink=True)
    if old.users == 0:
        bpy.data.meshes.remove(old)
    obj.data.name = name


# ------------------------------------------------------------------------------------- material pass
def _metal_to_zero(kit, ctx):
    """Metal 0 on the Tripo texture set's metallic-roughness image (blue channel, glTF's metal)."""
    done = []
    for name in ("body", "head", "tail"):
        o = ctx.parts.get(name)
        if o is None:
            continue
        for m in o.data.materials:
            if m is None or m.get("kit_material") or not m.node_tree:
                continue
            for node in m.node_tree.nodes:
                if node.type != "TEX_IMAGE" or node.image is None or node.image in done:
                    continue
                to_sep = any(lk.to_node.type in ("SEPARATE_COLOR", "SEPRGB", "SEPARATE_RGB")
                             for lk in node.outputs["Color"].links)
                if not to_sep:
                    continue
                img = node.image
                w, h = img.size
                px = np.empty(w * h * 4, dtype=np.float32)
                img.pixels.foreach_get(px)
                px = px.reshape(-1, 4)
                before = float(np.median(px[:, 2]))
                px[:, 2] = 0.0
                img.pixels.foreach_set(px.ravel())
                kit._repack_png(img)
                done.append(img)
                kit.log(f"champ: material pass on {img.name}: metal median {before:.3f} -> 0 "
                        f"(roughness kept, median {float(np.median(px[:, 1])):.3f})")
            bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf is not None and not bsdf.inputs["Metallic"].is_linked:
                bsdf.inputs["Metallic"].default_value = 0.0
    if not done:
        ctx.problems.warn("champ: no metallic-roughness texture found for the material pass")


# ------------------------------------------------------------------------------- straighten the head
def _straighten_head(kit, ctx):
    cfg = _champ(ctx, "straighten_head")
    if not cfg:
        return
    head = ctx.parts.get("head")
    if head is None:
        ctx.problems.error("champ: no head part to straighten")
        return
    me = head.data
    cm = kit.CM
    P = np.array(cfg["pivot"], dtype=np.float64)
    n = np.array(cfg["neck_axis"], dtype=np.float64)
    n /= np.linalg.norm(n)
    h0, h1 = (float(x) for x in cfg.get("blend_cm", [0.4, 5.0]))
    R = _rot_kit("z", float(cfg["roll_deg"])) @ _rot_kit("y", float(cfg["yaw_deg"]))   # yaw first, then roll
    axis, angle = _axis_angle(R)

    nv = len(me.vertices)
    co = np.empty(nv * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    mw = np.array(head.matrix_world)
    if not np.allclose(mw, np.eye(4)):
        co = co @ mw[:3, :3].T + mw[:3, 3]
    kv = _kit_from_blender(co, cm)
    hgt = (kv - P) @ n
    t = np.clip((hgt - h0) / (h1 - h0), 0.0, 1.0)
    wgt = t * t * (3 - 2 * t)
    ang = wgt * angle
    kv2 = P + _rodrigues(kv - P, axis, ang)

    # corner normals turn with their vertex
    nl = len(me.loops)
    cn = np.empty(nl * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    lv = np.empty(nl, dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    cnk = np.stack([cn[:, 0], cn[:, 2], -cn[:, 1]], 1)
    cnk2 = _rodrigues(cnk, axis, ang[lv])
    cnb = np.stack([cnk2[:, 0], -cnk2[:, 2], cnk2[:, 1]], 1)
    cnb /= np.maximum(np.linalg.norm(cnb, axis=1, keepdims=True), 1e-12)

    co2 = _blender_from_kit(kv2, cm)
    if not np.allclose(mw, np.eye(4)):
        inv = np.linalg.inv(mw)
        co2 = co2 @ inv[:3, :3].T + inv[:3, 3]
    me.vertices.foreach_set("co", co2.ravel())
    me.update()
    me.normals_split_custom_set([tuple(v) for v in cnb])
    me.update()
    moved = np.linalg.norm(kv2 - kv, axis=1)
    fixed = int((wgt == 0).sum())
    kit.log(f"champ: head straightened: yaw {cfg['yaw_deg']} deg, roll {cfg['roll_deg']} deg about "
            f"{[round(float(x), 2) for x in P]}, blended over {h0}-{h1} cm up the neck; "
            f"{fixed} of {nv} vertices (the seam ring and below) unmoved, largest move {moved.max():.2f} cm")
    ctx.meta["champ_head_straightened"] = {"yaw_deg": cfg["yaw_deg"], "roll_deg": cfg["roll_deg"],
                                           "pivot_cm": cfg["pivot"], "blend_cm": [h0, h1]}


def after_tripo(kit, ctx):
    _metal_to_zero(kit, ctx)
    _straighten_head(kit, ctx)


# ------------------------------------------------------------------------------------------ the eyes
def _fit_eyes(kit, ctx):
    cfg = _champ(ctx, "face_fit")
    if not cfg:
        return
    face = ctx.spec["face"]
    on = ctx.parts.get(face.get("on", "body"))
    e = face.get("eyes", {})
    r = float(cfg.get("radius_cm", kit.EYE_RADIUS_CM))
    proud = float(cfg.get("proud", kit.EYE_PROUD))
    margin = float(cfg.get("cover_margin_cm", 0.1))
    look = float(e.get("look", 0.5))
    tilt = math.radians(float(e.get("tilt_deg", 0.0)))
    caps = _caps(kit, on)
    shrink = (kit.EYE_RADIUS_CM - r) * kit.CM          # the lid keeps its gap and thickness round the eye
    fitted = {}
    for side, s in (("L", 1.0), ("R", -1.0)):
        eye, lid = ctx.parts.get(f"eye.{side}"), ctx.parts.get(f"eyelid.{side}")
        if eye is None or lid is None:
            ctx.problems.error(f"champ: no eye.{side} or eyelid.{side} to fit")
            continue
        want = np.array([s * float(e["x"]), float(e["y"])])
        dist, c, n, P = min(((float(np.linalg.norm(cp[0][:2] - want)),) + cp for cp in caps), key=lambda t: t[0])
        if dist > 1.5:
            ctx.problems.error(f"champ: no socket near eye.{side}'s place {want.tolist()} (nearest {dist:.2f} cm)")
            continue
        if n[0] * s < 0:
            n = -n                                      # out of the head
        e1 = np.cross([0.0, 1.0, 0.0], n)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(n, e1)
        cq, rq = _enclosing_circle(np.stack([(P - c) @ e1, (P - c) @ e2], 1))
        mid = c + e1 * cq[0] + e2 * cq[1]
        centre = mid + n * r * (2 * proud - 1)
        reach = float(np.linalg.norm(P - centre, axis=1).max())
        if reach > r - margin:
            ctx.problems.warn(f"champ: eye.{side} covers its socket's rim by only {r - reach:.2f} cm "
                              f"(wants {margin} cm): make champ.face_fit.radius_cm larger")
        fwd = n * (1 - look) + np.array([0.0, 0.0, 1.0]) * look
        fwd = [float(x) for x in fwd / np.linalg.norm(fwd)]
        X, Y, Z = kit.basis_from(fwd)
        if tilt:
            q = Quaternion(Vector(Z), -s * tilt)
            X, Y = list(q @ Vector(X)), list(q @ Vector(Y))
        M = kit.frame_matrix([float(x) for x in centre], X, Y, Z)
        eye.data.transform(Matrix.Scale(r / kit.EYE_RADIUS_CM, 4))
        co = np.empty(len(lid.data.vertices) * 3)
        lid.data.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        rho = np.linalg.norm(co, axis=1, keepdims=True)
        lid.data.vertices.foreach_set("co", (co * (rho - shrink) / rho).ravel())
        eye.data.update()
        lid.data.update()
        eye.matrix_world = M
        lid.matrix_world = M
        fitted[side] = {"centre_cm": [round(float(x), 2) for x in centre],
                        "socket_rim_radius_cm": round(rq, 2), "rim_inside_eye_by_cm": round(r - reach, 2)}
        kit.log(f"champ: eye.{side} on its socket at {fitted[side]['centre_cm']}: radius {r} cm, {proud:.0%} "
                f"out of the socket; the socket's rim (radius {rq:.2f} cm) is {r - reach:.2f} cm inside the eye")
    ctx.meta["champ_face_fit"] = {"eye_radius_cm": r, "proud": proud, "eyes": fitted,
                                  "lid": {"gap_cm": kit.LID_GAP_CM, "thickness_cm": kit.LID_THICK_CM}}


# ------------------------------------------------------------------------------------------- the key
def _middle_petal(kit, X, Y):
    """The middle petal, narrow at its foot and round at its top."""
    return kit.sd_polyline(X, Y, [(0.0, 0.17), (0.0, 0.72)], [0.15, 0.27])


def _sd_ellipse(X, Y, cx, cy, a, b, ang_deg):
    """An ellipse 2a long along an axis tilted ang_deg from vertical toward +x, 2b across (Inigo Quilez's
    close approximation to its signed distance, exact on the outline)."""
    t = math.radians(ang_deg)
    p = (X - cx) * math.cos(t) - (Y - cy) * math.sin(t)       # across the axis
    q = (X - cx) * math.sin(t) + (Y - cy) * math.cos(t)       # along it
    k0 = np.hypot(p / b, q / a)
    k1 = np.maximum(np.hypot(p / (b * b), q / (a * a)), 1e-9)
    return k0 * (k0 - 1.0) / k1


def _tulip_full(kit, X, Y):
    """Champ's tulip bloom in unit space (1 = its height): its lowest point at (0, 0), about 1.37 wide. A tall
    middle petal, and two oval side petals leaning out 35 degrees with their round tops about 0.2 lower and
    their feet turned in to the stem, fitted to the reference picture's outline (0.03 of the height off on
    average, row by row)."""
    left = _sd_ellipse(X, Y, -0.35, 0.40, 0.45, 0.26, -35.0)
    right = _sd_ellipse(X, Y, 0.35, 0.40, 0.45, 0.26, 35.0)
    cup = kit.sd_circle(X, Y, 0.0, 0.12, 0.12)
    f = kit.smin(kit.smin(cup, left, 0.06), right, 0.06)
    return kit.smin(f, _middle_petal(kit, X, Y), 0.03)


def _loops(kit, fn, size, bevel, unit=None):
    """Outline loops (cm) of a unit-space field scaled so its largest side is 'size' (or by 'unit')."""
    if unit is None:
        probe = kit.field_loops(lambda X, Y: fn(kit, X, Y), -0.9, 0.9, -0.2, 1.3, 0.0, 0.004, res=220)
        allp = np.vstack(probe)
        lo, hi = allp.min(0), allp.max(0)
        unit = size / max(hi - lo)
    loops = kit.field_loops(lambda X, Y: fn(kit, X, Y), -0.95, 0.95, -0.25, 1.35, -bevel / unit,
                            0.05 / unit, res=320)
    return [lp * unit for lp in loops], unit


def _collar_top(ctx):
    return float(_champ(ctx, "collar").get("top_cm", 2.1))


def _tulip_key_pieces(kit, ctx):
    """The key in its own kit-local cm (origin where the shank leaves the body, +y along the shank, +z the
    bloom's face): a round stem from inside the collar up into the bloom, the bloom, and the middle petal
    standing proud of the side petals on both faces."""
    k = ctx.spec["key"]
    cfg = _champ(ctx, "tulip")
    size = float(k.get("size_cm", 7.0))
    thick = float(k.get("thickness_cm", 0.16 * size))
    rs = float(k.get("shank_radius_cm", 0.5))
    mat = k.get("material", "brass")
    shank_mat = k.get("shank_material", mat)
    base = _collar_top(ctx) + float(cfg.get("stem_cm", 0.6))     # the bloom's lowest point
    y0, y1 = _collar_top(ctx) - 0.6, base + 0.8
    sv, sf = kit.lathe_pieces(kit.rounded_disc_profile(rs, y1 - y0, 0.12, steps=1), 12)   # its ends are hidden
    pieces = [([(x, y + (y0 + y1) / 2, z) for x, y, z in sv], sf, shank_mat)]
    bevel = min(0.3 * thick, 0.05 * size)
    loops, unit = _loops(kit, _tulip_full, size, bevel)
    v, f = kit.flat_solid(loops, thick, bevel)
    pieces.append(([(x, y + base, z) for x, y, z in v], f, mat))
    proud = float(cfg.get("middle_proud_cm", 0.3))
    if proud > 0:
        bevel2 = min(0.3 * (thick + 2 * proud), 0.05 * size)
        mloops, _ = _loops(kit, _middle_petal, size, bevel2, unit=unit)
        v2, f2 = kit.flat_solid(mloops, thick + 2 * proud, bevel2)
        pieces.append(([(x, y + base, z) for x, y, z in v2], f2, mat))
    allv = np.array([p for pc in pieces[1:] for p in pc[0]])
    kit.log(f"champ: tulip bloom {np.ptp(allv[:, 0]):.2f} cm across x {np.ptp(allv[:, 1]):.2f} cm tall x "
            f"{np.ptp(allv[:, 2]):.2f} cm thick, from {allv[:, 1].min():.2f} to {allv[:, 1].max():.2f} cm above "
            f"where the shank leaves the body; stem radius {rs} cm")
    ctx.meta["champ_key"] = {"bloom_cm": [round(float(np.ptp(allv[:, i])), 2) for i in range(3)],
                             "top_cm": round(float(allv[:, 1].max()), 2)}
    return pieces


def _collar_pieces(kit, ctx):
    """The brass collar in the key's kit-local cm: a short cylinder on a base ring, sunk into the body."""
    k = ctx.spec["key"]
    cfg = _champ(ctx, "collar")
    rc = float(k.get("collar_radius_cm", 1.3))
    rf = float(cfg.get("flange_radius_cm", rc + 0.5))
    yf = float(cfg.get("flange_top_cm", 0.35))
    top = _collar_top(ctx)
    sink = float(cfg.get("sink_cm", 0.9))
    b, bt = 0.12, 0.16
    prof = [(0.0, -sink), (rf, -sink), (rf, yf - b)]
    prof += [(rf - b + b * math.cos(a), yf - b + b * math.sin(a)) for a in (math.pi / 4, math.pi / 2)]
    prof += [(rc + 0.05, yf), (rc, yf + 0.05), (rc, top - bt)]
    prof += [(rc - bt + bt * math.cos(a), top - bt + bt * math.sin(a)) for a in (math.pi / 4, math.pi / 2)]
    prof += [(0.0, top)]
    v, f = kit.lathe_pieces(prof, 16)
    return [(v, f, k.get("collar_material", "brass"))]


def _rebuild_key(kit, ctx):
    key, collar = ctx.parts.get("key"), ctx.parts.get("key-collar")
    if key is None or collar is None:
        ctx.problems.error("champ: no key or key-collar to rebuild")
        return
    _swap_mesh(kit, key, "key", _tulip_key_pieces(kit, ctx), 50)
    _swap_mesh(kit, collar, "key-collar", _collar_pieces(kit, ctx), 40)
    # the collar must hide the hole Tripo's collar left in the back
    k = ctx.spec["key"]
    cfg = _champ(ctx, "collar")
    on = ctx.parts.get(k.get("on", "body"))
    M = collar.matrix_world
    o = np.array(kit.K(M.translation))
    d = np.array(kit.Kd(M.col[2][:3]))          # Blender local Z = the key's glTF local +y, the shank
    d /= np.linalg.norm(d)
    caps = _caps(kit, on)
    if not caps:
        return
    dist, c, n, P = min(((float(np.linalg.norm(cp[0] - o)),) + cp for cp in caps), key=lambda t: t[0])
    if dist > 2.0:
        kit.log(f"champ: no capped hole under the collar (nearest {dist:.2f} cm away)")
        return
    h = (P - o) @ d
    rad = np.linalg.norm((P - o) - np.outer(h, d), axis=1)
    rf = float(cfg.get("flange_radius_cm", float(k.get("collar_radius_cm", 1.3)) + 0.5))
    yf = float(cfg.get("flange_top_cm", 0.35))
    sink = float(cfg.get("sink_cm", 0.9))
    ok = rad.max() <= rf - 0.05 and h.min() >= -sink and h.max() <= yf
    msg = (f"the old collar's hole: rim {rad.max():.2f} cm from the shank at most (base ring {rf} cm), "
           f"{h.min():.2f} to {h.max():.2f} cm along it (ring from {-sink} to {yf} cm)")
    if ok:
        kit.log("champ: the collar covers " + msg)
    else:
        ctx.problems.warn("champ: the collar may not cover " + msg)
    ctx.meta["champ_collar_cover"] = {"rim_max_radius_cm": round(float(rad.max()), 2),
                                      "rim_height_cm": [round(float(h.min()), 2), round(float(h.max()), 2)],
                                      "covered": bool(ok)}


def after_parts(kit, ctx):
    _fit_eyes(kit, ctx)
    _rebuild_key(kit, ctx)
