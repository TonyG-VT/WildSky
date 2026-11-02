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
import json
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
    _repair(kit, ctx)


# ------------------------------------------------------------------------- repairs on Tripo's mesh
def _sprig_sdf(kit, U, V, height, mirror):
    """A simple folk-painted leaf sprig (the reference's): a gently curved stem with two pairs of pointed
    leaves and one at the tip, `height` cm tall, centred on (0, 0); mirror flips it left to right."""
    H = float(height)
    s = -1.0 if mirror else 1.0
    X = U * s
    stem = [(-0.10 * H, -0.50 * H), (-0.05 * H, -0.20 * H), (0.00 * H, 0.10 * H), (0.03 * H, 0.36 * H)]
    d = kit.sd_polyline(X, V, stem, [0.030 * H, 0.026 * H, 0.022 * H, 0.016 * H])
    leaves = [  # (base on the stem, tip, width)
        ((-0.085 * H, -0.36 * H), (-0.36 * H, -0.12 * H), 0.15 * H),
        ((-0.060 * H, -0.24 * H), (0.22 * H, -0.02 * H), 0.15 * H),
        ((-0.020 * H, -0.04 * H), (-0.28 * H, 0.18 * H), 0.14 * H),
        ((0.005 * H, 0.10 * H), (0.24 * H, 0.30 * H), 0.13 * H),
        ((0.025 * H, 0.32 * H), (0.07 * H, 0.52 * H), 0.12 * H),
    ]
    for base, tip, w in leaves:
        d = np.minimum(d, kit.sd_lens_between(X, V, base, tip, w))
    return d


def _source_surface(kit, obj, centres, radius_cm):
    """Tripo's own surface near the leaves, before any repair: triangles, their UVs and a tree to find the
    nearest point, so the repainted patches can carry the body's real grain."""
    from mathutils.bvhtree import BVHTree
    me = obj.data
    me.calc_loop_triangles()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    kco = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / kit.CM
    nt = len(me.loop_triangles)
    tris = np.empty(nt * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("vertices", tris)
    tris = tris.reshape(-1, 3)
    loops = np.empty(nt * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("loops", loops)
    loops = loops.reshape(-1, 3)
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    cen = kco[tris].mean(1)
    keep = np.zeros(len(tris), dtype=bool)
    for c in centres:
        keep |= np.linalg.norm(cen - np.array(c, dtype=float), axis=1) < radius_cm
    tris, loops = tris[keep], loops[keep]
    tree = BVHTree.FromPolygons([tuple(v) for v in kco], [tuple(int(i) for i in t) for t in tris])
    return {"tree": tree, "co": kco, "tris": tris, "tuv": uv[loops]}


def _sample_source(src, img, P):
    """The original base colour (h, w, 4 array, as stored) at the Tripo surface point nearest each of P."""
    tree, co, tris, tuv = src["tree"], src["co"], src["tris"], src["tuv"]
    idx = np.empty(len(P), dtype=np.int64)
    loc = np.empty((len(P), 3))
    for i, p in enumerate(P):
        q, _, k, _ = tree.find_nearest(Vector(p))
        idx[i] = k
        loc[i] = q
    A, B, C = co[tris[idx, 0]], co[tris[idx, 1]], co[tris[idx, 2]]
    v0, v1, v2 = B - A, C - A, loc - A
    d00, d01, d11 = (v0 * v0).sum(1), (v0 * v1).sum(1), (v1 * v1).sum(1)
    d20, d21 = (v2 * v0).sum(1), (v2 * v1).sum(1)
    den = np.maximum(d00 * d11 - d01 * d01, 1e-12)
    b1 = (d11 * d20 - d01 * d21) / den
    b2 = (d00 * d21 - d01 * d20) / den
    b0 = 1 - b1 - b2
    uv = b0[:, None] * tuv[idx, 0] + b1[:, None] * tuv[idx, 1] + b2[:, None] * tuv[idx, 2]
    h, w = img.shape[:2]
    x = np.clip(uv[:, 0] * w - 0.5, 0, w - 1.001)
    y = np.clip(uv[:, 1] * h - 0.5, 0, h - 1.001)
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    return (img[y0, x0, :3] * (1 - fx) * (1 - fy) + img[y0, x0 + 1, :3] * fx * (1 - fy) +
            img[y0 + 1, x0, :3] * (1 - fx) * fy + img[y0 + 1, x0 + 1, :3] * fx * fy)


def _leaf_material(kit, body, size):
    """The leaves' own small texture and material: Tripo's atlas keeps the leaf paint in hundreds of
    scattered islands with no room left for new ones, so the laid-back patches get fresh UVs here."""
    tm = next((m for m in body.data.materials if m is not None and not m.get("kit_material")), None)
    img = bpy.data.images.new("champ-leaves", size, size, alpha=False)
    img.colorspace_settings.name = "sRGB"
    m = bpy.data.materials.new("champ-leaves")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.0
    rough = 0.6
    if tm is not None:
        for node in tm.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image is not None and any(
                    lk.to_node.type in ("SEPARATE_COLOR", "SEPRGB", "SEPARATE_RGB") for lk in node.outputs["Color"].links):
                rough = float(np.median(kit.image_array(node.image)[..., 1]))
        m.use_backface_culling = tm.use_backface_culling
    bsdf.inputs["Roughness"].default_value = rough
    body.data.materials.append(m)
    return img, m, len(body.data.materials) - 1, rough


def _repair(kit, ctx):
    """Tripo's leaf carvings are crumpled shards with a hole and inside-out faces, and the neck is open on
    both sides of its seam (critic findings AQ-01, AQ-02, AQ-03, MOT-03). Each leaf patch is laid back onto
    the body's smooth surface, gets fresh UVs in the leaves' own small texture and is repainted there: the
    body's own chestnut grain (taken from Tripo's surface under it) with one clean cream folk-painted sprig.
    The neck's opening on each side is cleared of the inner walls, plugs and flaps Tripo and the split left
    in it, then closed by a sleeve from the body up into the head and one from the head down into the
    body, so a nod or a turn shows painted wood in the seam, never the hollow inside."""
    cfg = _champ(ctx, "repair")
    if not cfg:
        return
    out = {"leaves": [], "winding": {}, "neck": {}}
    body, head = ctx.parts["body"], ctx.parts["head"]
    leaves = cfg.get("leaves", [])
    src = _source_surface(kit, body, [lf["centre"] for lf in leaves], 9.0) if leaves else None
    src_img = kit.image_array(kit.part_images(body)["basecolor"]).copy() if leaves else None
    dec = cfg.get("decal") or {}
    dsize = int(dec.get("px", 512))
    if leaves:
        dimg, dmat, dslot, rough = _leaf_material(kit, body, dsize)
        out["decal"] = {"px": dsize, "roughness": round(rough, 3)}
    ed = kit.MeshEdit(body, tags=("champ_leaf",))
    out["fins_removed_body"] = ed.drop_fins(list(ed.bm.faces))
    out["holes_filled_body"] = ed.fill_holes(max_perimeter_cm=4.0)
    frames = []
    cells = int(math.ceil(math.sqrt(max(len(leaves), 1))))
    cell_px = dsize // cells
    pad = float(dec.get("pad_px", 6))
    for i, lf in enumerate(leaves):
        sel = lambda: ed.faces_in(lf["centre"], lf["radii"])
        fins = ed.drop_fins(sel())
        ed.split_bowties()
        holes = ed.fill_holes(lf["centre"], max(lf["radii"]) + 1.0, max_perimeter_cm=16.0)
        fr = ed.flatten(sel(), lf["centre"], lf["normal"], [0, 1, 0], collar_cm=float(lf.get("collar_cm", 1.0)))
        ed.tag(fr["faces"], i + 1, "champ_leaf")
        c, t1, t2 = fr["centre"], fr["t1"], fr["t2"]
        vs = {v for f in fr["faces"] for v in f.verts}
        half = max(max(abs((v.co - c).dot(t1)), abs((v.co - c).dot(t2))) for v in vs) + 0.2
        col, row = i % cells, i // cells
        x0, y0 = col * cell_px + pad, row * cell_px + pad
        span = cell_px - 2 * pad
        for f in fr["faces"]:
            f.material_index = dslot
            for lp in f.loops:
                d = lp.vert.co - c
                u = (d.dot(t1) / half + 1) / 2
                w_ = (d.dot(t2) / half + 1) / 2
                lp[ed.uv].uv = ((x0 + u * span) / dsize, (y0 + w_ * span) / dsize)
        fr["cell"] = (col, row)
        fr["half_cm"] = half
        frames.append(fr)
        out["leaves"].append({"centre": lf["centre"], "faces": len(fr["faces"]), "fins_removed": fins,
                              "holes_filled": holes, "fit_rms_cm": round(fr["fit_rms_cm"], 3),
                              "steep_faces": fr["folded"], "px_per_cm": round(span / (2 * half), 1)})
    out["winding"]["body"] = ed.match_winding(list(ed.bm.faces))
    nk = cfg.get("neck") or {}
    atlas = kit.image_array(kit.part_images(body)["basecolor"])
    if nk:
        ax = np.array(nk["axis"], dtype=float)
        hid = float(nk.get("hidden_radius_cm", 6.5))
        bc_ = nk["body_centre"]
        out["neck"]["body_cleared"] = {
            "caps": ed.drop_flat_caps(bc_, float(nk.get("cap_radius_cm", 6.0))),
            "hidden_faces": ed.drop_hidden(bc_, hid),
            "fins": ed.drop_fins(ed.faces_in(bc_, [hid] * 3)),
            "bowties": ed.split_bowties(),
            "speck_faces": ed.drop_specks(bc_, hid)}
        cp = ed.cap(bc_, list(ax), float(nk.get("body_dome_cm", 1.0)), rings=int(nk.get("cap_rings", 2)))
        out["neck"]["body"] = _paint_cap(ed, cp, atlas)
        if cp is None:
            ctx.problems.error("champ: no open neck rim on the body near " + str(bc_))
    out["holes_filled_body"] += ed.fill_holes(max_perimeter_cm=float(cfg.get("fill_max_cm", 12.0)))
    out["holes_left_body"] = [[round(sum(e.calc_length() for e in es), 2),
                               [round(x, 2) for x in sum((v.co for v in vs), Vector()) / len(vs)]]
                              for vs, es in ed.boundary_loops(undirected=True)]
    for line in ed.close():
        kit.log("champ body: " + line)
    eh = kit.MeshEdit(head)
    out["fins_removed_head"] = eh.drop_fins(list(eh.bm.faces))
    if nk:
        hc = nk["head_centre"]
        out["neck"]["head_cleared"] = {
            "caps": eh.drop_flat_caps(hc, float(nk.get("cap_radius_cm", 6.0))),
            "hidden_faces": eh.drop_hidden(hc, hid),
            "fins": eh.drop_fins(eh.faces_in(hc, [hid] * 3)),
            "bowties": eh.split_bowties(),
            "speck_faces": eh.drop_specks(hc, hid)}
        cp = eh.cap(hc, list(-ax), float(nk.get("head_dome_cm", 1.0)), rings=int(nk.get("cap_rings", 2)))
        out["neck"]["head"] = _paint_cap(eh, cp, atlas)
        if cp is None:
            ctx.problems.error("champ: no open neck rim on the head near " + str(hc))
    out["holes_filled_head"] = eh.fill_holes(max_perimeter_cm=float(cfg.get("fill_max_cm", 12.0)))
    out["winding"]["head"] = eh.match_winding(list(eh.bm.faces))
    out["holes_left_head"] = [[round(sum(e.calc_length() for e in es), 2),
                               [round(x, 2) for x in sum((v.co for v in vs), Vector()) / len(vs)]]
                              for vs, es in eh.boundary_loops(undirected=True)]
    for line in eh.close():
        kit.log("champ head: " + line)
    tail = ctx.parts.get("tail")
    if tail is not None:
        et = kit.MeshEdit(tail)
        out["winding"]["tail"] = et.match_winding(list(et.bm.faces))
        et.close()
    if leaves:
        _paint_leaves(kit, ctx, body, frames, cfg, src, src_img, dimg)
    for k in ("holes_left_body", "holes_left_head"):
        if out[k]:
            ctx.problems.warn(f"champ: open loops left after the repair ({k}): {out[k]} cm round")
    ctx.meta["champ_repair"] = out
    kit.log("champ repair:", json.dumps(out))


def _paint_cap(ed, cp, atlas):
    """Give a neck cap one texel of the rim's own chestnut paint: of the texels under the rim, the one
    nearest the median of their brown half (the cap only shows in the seam's shadow when the head turns)."""
    if cp is None:
        return None
    lum_w = np.array([0.2126, 0.7152, 0.0722])
    h, w = atlas.shape[:2]
    uvs = cp["rim_uvs"]
    if uvs and ed.uv is not None:
        C = np.array([atlas[min(int(u.y * h), h - 1), min(int(u.x * w), w - 1), :3] for u in uvs])
        L = C @ lum_w
        band = C[(L >= np.percentile(L, 15)) & (L <= np.percentile(L, 55))]
        ref = np.median(band if len(band) else C, 0)
        k = int(np.argmin(np.linalg.norm(C - ref, axis=1)))
        for f in cp["faces"]:
            for lp in f.loops:
                lp[ed.uv].uv = uvs[k]
        colour = [round(float(x), 3) for x in C[k]]
    else:
        colour = None
    return {"rim_cm": round(cp["rim_cm"], 2), "radius_cm": round(cp["radius_cm"], 2), "faces": len(cp["faces"]),
            "dome_cm": cp["dome_cm"], "colour": colour}


def _paint_leaves(kit, ctx, body, frames, cfg, src, src_img, dimg):
    """Paint the leaves' texture: under each patch, the body's own paint from Tripo's surface just below it
    (its chestnut grain, with the old smeared leaf and the shards' dark cuts painted out in chestnut), then
    one clean cream sprig drawn in the patch's own plane."""
    me = body.data
    att = me.attributes.get("champ_leaf")
    if att is None or not frames:
        return
    tag = np.empty(len(me.polygons), dtype=np.int64)
    att.data.foreach_get("value", tag)
    lum_w = np.array([0.2126, 0.7152, 0.0722])
    size = dimg.size[0]
    dec = np.zeros((size, size, 4), dtype=np.float32)
    dec[..., 3] = 1.0
    painted = []
    chest_all = []
    for i, (fr, lf) in enumerate(zip(frames, cfg["leaves"])):
        c, t1, t2, n = (np.array(fr[k]) for k in ("centre", "t1", "t2", "n"))
        # the patch's original paint: chestnut from its darker half, cream from its leaf paint
        g = np.linspace(-fr["half_cm"] * 0.9, fr["half_cm"] * 0.9, 40)
        GU, GV = np.meshgrid(g, g)
        P0 = c + GU.reshape(-1, 1) * t1 + GV.reshape(-1, 1) * t2
        S = _sample_source(src, src_img, P0)
        L = S @ lum_w
        brown = S[(L > np.percentile(L, 15)) & (L < np.percentile(L, 55))]
        chest = np.median(brown, 0) if len(brown) else np.array([0.43, 0.22, 0.10])
        chest_all.append(chest)
        cream = np.array(cfg.get("leaf_color") or np.median(S[L >= np.percentile(L, 92)], 0))
        mirror = bool(lf.get("mirror", False))
        hgt = float(lf.get("sprig_cm", 5.6))
        off = np.array(lf.get("sprig_offset_cm", [0.0, 0.0]), dtype=float)
        soft = float(cfg.get("edge_soft_cm", 0.06))
        cl = float(np.dot(chest, lum_w))

        def colour(P, rows, cols, c=c, t1=t1, t2=t2, mirror=mirror, hgt=hgt, off=off, chest=chest, cream=cream,
                   cl=cl):
            d = P - c
            U = d @ t1 - off[0]
            V = d @ t2 - off[1]
            sd = _sprig_sdf(kit, U, V, hgt, mirror)
            a = np.clip(0.5 - sd / soft, 0.0, 1.0)[:, None]
            orig = _sample_source(src, src_img, P)
            dist = np.linalg.norm(orig - chest[None, :], axis=1)
            k = np.clip((0.2 - dist) / 0.08, 0.0, 1.0)[:, None]      # the body's own grain stays, the old
            base = chest[None, :] + (orig - chest[None, :]) * k        # leaf and the cuts go to chestnut
            rgb = base * (1 - a) + cream[None, :] * a
            return {"bc": np.concatenate([rgb, np.ones((len(P), 1))], 1)}
        nt = kit.paint_faces(body, tag == i + 1, {"bc": dec}, colour, margin_px=4.0)
        painted.append({"texels": nt, "chestnut": [round(float(x), 3) for x in chest],
                        "cream": [round(float(x), 3) for x in cream]})
    # round each patch, the old leaf's paint that reached past it (on faces that kept their shape and UVs):
    # cream texels there go to chestnut in Tripo's atlas
    atlas_img = kit.part_images(body)["basecolor"]
    at = kit.image_array(atlas_img)
    pc = np.array([p.center[:] for p in me.polygons])
    pc = np.stack([pc[:, 0], pc[:, 2], -pc[:, 1]], 1) / kit.CM
    mats = np.array([p.material_index for p in me.polygons])
    ring = np.zeros(len(me.polygons), dtype=bool)
    grow = float(cfg.get("clean_ring_scale", 1.45))
    for lf in cfg["leaves"]:
        r = np.array(lf["radii"], dtype=float) * grow
        ring |= (((pc - np.array(lf["centre"])) / r) ** 2).sum(1) <= 1.0
    ring &= (tag == 0) & (mats == 0)
    chest = np.median(np.array(chest_all), 0)
    cl = float(chest @ lum_w)
    parts = [o for o in ctx.parts.values() if o.type == "MESH" and o.data.uv_layers.active is not None]
    protect = kit.uv_owner_mask(parts, at.shape[:2], skip={body: ring})
    cleaned = [0]

    def clean(P, rows, cols):
        orig = at[rows, cols, :3]
        dist = np.linalg.norm(orig - chest[None, :], axis=1)
        creamy = (orig @ lum_w) > 1.3 * cl
        k = np.where(creamy, np.clip((0.2 - dist) / 0.08, 0.0, 1.0), 1.0)[:, None]
        cleaned[0] += int((k[:, 0] < 1).sum())
        rgb = chest[None, :] + (orig - chest[None, :]) * k
        return {"bc": np.concatenate([rgb, at[rows, cols, 3:4]], 1)}
    kit.paint_faces(body, ring, {"bc": at}, clean, margin_px=1.0, protect=protect)
    kit.store_image(atlas_img, at)
    painted.append({"ring_faces": int(ring.sum()), "ring_texels_cleaned": cleaned[0]})
    # texels no face uses: chestnut, so filtering at the islands' edges stays on the paint
    painted_px = np.abs(dec[..., :3]).sum(-1) > 0
    dec[~painted_px, :3] = np.median(np.array(chest_all), 0)
    dimg.pixels.foreach_set(dec.ravel())
    dimg.update()
    kit._repack_png(dimg)
    me.attributes.remove(att)
    ctx.meta.setdefault("champ_repair_paint", painted)
    kit.log("champ leaves repainted:", painted)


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
