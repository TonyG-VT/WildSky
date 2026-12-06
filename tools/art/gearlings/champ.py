"""Champ (gearling.03), the painted rocking pony: the parts of its build the kit's spec fields don't cover.

tools/art/gearling_kit.py loads this module for art/3d/gearlings/specs/champ.json and calls its hooks. Each
step's own description says more; the spec block each one reads (champ.NAME) carries a "why".

after_tripo(kit, ctx)
  1. Material pass. Every Tripo surface Champ keeps is paint or bare wood, but the low model's metal-rough
     bake carries metal of about 0.1, which greys the paint: the metal channel goes to 0, the baked satin
     roughness stays.
  2. The carved mane and tail (DC-17). A second Tripo model, made from Champ's four views with only the
     mane, forelock and tail edited into hand-carved wood (champ.transplant.source), is placed on the old
     one (transplant.matrix); its cream mane-and-forelock and tail-curl faces become shells of their own,
     smoothed, decimated to transplant.REGION.faces and given a normal map baked from the full-detail shell.
  3. The head is straightened (champ.straighten_head): Tripo turned it about 13 degrees to Champ's left and
     rolled it about 3, as in the reference picture; the turn is blended in over the bottom of the neck, so
     the seam ring still meets the body's opening.
  4. Repairs (champ.repair). The four carved leaves, crumpled shards in Tripo's model, are laid back onto
     the body's smooth surface and repainted in a small texture of their own: clean wood taken from a
     clean stretch of the flank (each leaf's donor) with one cream folk-painted sprig, its normal map and
     roughness from the same wood; round the patches the old leaves' cream goes to chestnut, a ring round
     the right haunch's patch is painted from the same donor (the old leaf's outline there), and the right
     flank's smeared streaks are painted over from the left flank (champ.repair.clone, DC-20). The neck's
     openings are cleared back to the split's seam and closed: the body's by a plug, the head's by a
     sleeve that runs down into the body, so a nod or a turn shows painted wood (AQ-19, MOT3-02).
  5. The new shells go on (DC-17): the old mane's and tail curl's faces (with, in the tail, the unpainted
     islands inside the old curl) are pulled onto a membrane inside them. Where a shell's open edge meets
     the old skin it is sunk under it, the shell bending in smoothly over a band of rings; every open loop
     is then capped (corners where the edge passes twice split first, the triangles hanging into a loop by
     two edges dropped), so the shells are closed: a loop that lies along the old skin (the mane's foot,
     the tail's base) by a ladder of triangles across it laid under the part's surface (champ.transplant.
     cap_skin), the small slits by the kit's fill. The tail's shell joins the tail.
  6. The tooling step's openings (AQ-20): faces hanging by two open edges (the head's slits, the body's
     crack) are dropped and the small loops left are filled. Edges with three or more faces (AQ-26) are
     undone first, so the body is closed and step 14 can wind it: Tripo's doubled quad at the back of the
     right hind leg loses one of its two layers, and where two sheets touch along one edge (a closed pocket
     on the front of that leg, a speck by the right front leaf) each sheet gets its own edge. A knot of
     slivers in the left front leaf's patch where the skin turned over through itself (no winding could
     pair it up) is cut out and filled, the fill laid out in the leaf's own texture like the faces round it.
  7. The face's carving (champ.face_shape): the crease down the snout (CH-2's dark smudge) is smoothed out
     (Taubin), and each nostril slot is rebuilt as a small smooth patch, so the nostrils are shallow
     dimples, never cut holes (DC-24, CH-1).

after_parts(kit, ctx)
  8. The eyes fit Tripo's sockets (champ.face_fit): each eye and lid centred on its own socket, at
     radius_cm, standing 'proud' of its diameter out of it, checked to cover the socket's rim. The grin
     (champ.grin, DC-24) is laid again on the muzzle's middle with each corner where the muzzle's paint
     ends (Tripo's muzzle is lopsided, so the kit's left corner ran onto the cheek), and its ends sink
     into the wood.
  9. Champ's key: the reference's chunky carved tulip (three rounded petals) on a short round stem in a
     brass collar with a base ring (champ.tulip, champ.collar, the spec's key block), in the kit's key frame.
  10. Texture sets (champ.texture_sets): head, body and the tail with the mane each get a fresh unwrap and
     a texture set of their own, baked from what they look like now (AQ-17); the mane's shell then joins
     the head. No object is baked with more than 10000 faces (MIKK_SERIAL_FACES: past that Blender's
     tangent space varies from run to run), so the mane shell's caps are baked as an object of their own
     and welded back on after.
  11. The muzzle's paint (champ.face_paint): the old mouth's two dashes and the nostril patches painted
     from the muzzle's own wood a little way off, with a shallow dimple in each nostril's normal map; the
     old mouth's dark marks left at the corners of the grin and along it are filled in from the paint
     round them.
  12. Wear (champ.wear, CH-2): grain in the base colour, roughness and normal map, and pale wood where the
     paint wears through: round the hooves, on sharp edges (the ears' rims and tips, the legs), in a
     ragged broken band at the neck's joint, in fine scratches along the grain and in small chips.
  13. Triangles (champ.triangles, AQ-16): the faces no camera sees in any pose (the domes inside the neck
     joint, the old surfaces under the carved mane and in the tail curl) go down to a quarter; the caps
     laid under the skin in step 5 stay whole.
  14. Winding (champ.winding, AQ-26): each closed part's faces are wound one way, outward, so the kit
     draws it single-sided; a sliver folded over all its neighbours is taken out first: a small one by
     collapsing its shortest edge, a long cap by running the face across from its wide corner round that
     corner, so nothing moves.

Lengths in kit centimetres (x = Champ's left, y up, z forward, origin at the floor centre).
"""
import heapq
import itertools
import json
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector


# ------------------------------------------------------------------------------------------- helpers
# Blender's tangent space (MikkTSpace: a tangent-space normal bake writes its map in it) takes a threaded path
# for a mesh of more than this many faces, and that path adds up each vertex's tangents in an order that
# changes from run to run (tested on Blender 5.2: at most 10000 faces, the same every run; 10001, not). The
# map then differs by one step in the odd texel from one build to the next (the carved set's did). So no
# object is baked in tangent space with more faces than this (_texture_sets, _bake_detail).
MIKK_SERIAL_FACES = 10000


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
    done = ctx.meta.setdefault("champ_metal_done", [])
    first = not done
    objs = [ctx.parts.get(n) for n in ("body", "head", "tail")] + [ctx.meta.get("champ_mane_shell")]
    for o in objs:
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
    if first and not done:
        ctx.problems.warn("champ: no metallic-roughness texture found for the material pass")


# ------------------------------------------------------------------------------- straighten the head
def _straighten_head(kit, ctx, head=None):
    cfg = _champ(ctx, "straighten_head")
    if not cfg:
        return
    main = head is None
    head = head or ctx.parts.get("head")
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
    if not main:
        return
    moved = np.linalg.norm(kv2 - kv, axis=1)
    fixed = int((wgt == 0).sum())
    kit.log(f"champ: head straightened: yaw {cfg['yaw_deg']} deg, roll {cfg['roll_deg']} deg about "
            f"{[round(float(x), 2) for x in P]}, blended over {h0}-{h1} cm up the neck; "
            f"{fixed} of {nv} vertices (the seam ring and below) unmoved, largest move {moved.max():.2f} cm")
    ctx.meta["champ_head_straightened"] = {"yaw_deg": cfg["yaw_deg"], "roll_deg": cfg["roll_deg"],
                                           "pivot_cm": cfg["pivot"], "blend_cm": [h0, h1]}


def after_tripo(kit, ctx):
    _metal_to_zero(kit, ctx)
    remade = _remade_regions(kit, ctx)
    _straighten_head(kit, ctx)
    if "head" in remade:
        _straighten_head(kit, ctx, remade["head"]["obj"])
    for region, info in remade.items():
        _shade_remade(kit, info["obj"], _champ(ctx, "transplant")[region].get("sharp_deg"))
    _repair(kit, ctx)
    _transplant(kit, ctx, remade)
    _drop_spikes(kit, ctx)
    _face_shape(kit, ctx)


# ------------------------------------------------------------------- the carved mane and tail (DC-17)
def _face_base_colour(obj):
    """Each face's base colour (as stored, 0..1) at its UV centroid, from its material's base-colour image."""
    me = obj.data
    n = len(me.polygons)
    out = np.zeros((n, 3))
    if me.uv_layers.active is None:
        return out
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    ls = np.empty(n, dtype=np.int64)
    me.polygons.foreach_get("loop_start", ls)
    lt = np.empty(n, dtype=np.int64)
    me.polygons.foreach_get("loop_total", lt)
    mi = np.empty(n, dtype=np.int64)
    me.polygons.foreach_get("material_index", mi)
    cu = np.zeros((n, 2))
    for k in range(int(lt.max())):
        on = lt > k
        cu[on] += uv[ls[on] + k]
    cu /= lt[:, None]
    for i, m in enumerate(me.materials):
        img = None
        if m is not None and m.node_tree:
            for nd in m.node_tree.nodes:
                if nd.type == "TEX_IMAGE" and nd.image is not None:
                    for lk in nd.outputs["Color"].links:
                        if lk.to_node.type == "BSDF_PRINCIPLED" and lk.to_socket.name == "Base Color":
                            img = nd.image
        sel = mi == i
        if img is None or not sel.any():
            continue
        w, h = img.size
        px = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(h, w, 4)
        xi = np.clip((cu[sel, 0] % 1.0 * w).astype(int), 0, w - 1)
        yi = np.clip((cu[sel, 1] % 1.0 * h).astype(int), 0, h - 1)
        out[sel] = px[yi, xi, :3]
    return out


def _cream(c):
    mx, mn = c.max(1), c.min(1)
    return (mx > 0.45) & ((mx - mn) / np.maximum(mx, 1e-6) < 0.45)


def _kit_verts(kit, obj):
    me = obj.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    M = np.array(obj.matrix_world)
    co = co @ M[:3, :3].T + M[:3, 3]
    return _kit_from_blender(co, kit.CM)


def _bvh_of(kit, obj):
    from mathutils.bvhtree import BVHTree
    me = obj.data
    kv = _kit_verts(kit, obj)
    return BVHTree.FromPolygons([tuple(v) for v in kv], [tuple(p.vertices) for p in me.polygons])


def _components(faces_idx, me):
    """Connected groups (by shared edges) of the faces whose indices are given, in index order."""
    fs = set(int(i) for i in faces_idx)
    edge_faces = {}
    for i in sorted(fs):
        for ek in me.polygons[i].edge_keys:
            edge_faces.setdefault(ek, []).append(i)
    seen = set()
    out = []
    for i in sorted(fs):
        if i in seen:
            continue
        comp, stack = [], [i]
        seen.add(i)
        while stack:
            j = stack.pop()
            comp.append(j)
            for ek in me.polygons[j].edge_keys:
                for k in edge_faces.get(ek, ()):
                    if k not in seen:
                        seen.add(k)
                        stack.append(k)
        out.append(sorted(comp))
    return out


def _remade_regions(kit, ctx):
    """The remade mane and tail (DC-17) from the new Tripo model (spec champ.transplant.source): imported and
    placed by transplant.matrix (its own Tripo frame onto the old Tripo model's frame as the kit placed it,
    fitted once by ICP on the head and neck). Runs before the head is straightened, so both models are
    still in that one frame. For each region (transplant.head, .tail) it takes the new model's cream
    (paint-coloured) faces whose nearest old part is that part, within reach_cm, away from the eyes
    (transplant.skip_near), closes the dark chisel grooves between them (closing_rings rings of faces grown
    and shrunk again), keeps the connected groups of at least min_faces faces, and makes them a welded mesh
    of their own with the new model's UVs and paint, cut down to `faces` faces by Blender's collapse
    decimation. Returns {region: {"obj", ...counts}}."""
    cfg = _champ(ctx, "transplant")
    if not cfg:
        return {}
    from mathutils.bvhtree import BVHTree
    objs = [o for o in kit.import_glb(kit.resolve_path(cfg["source"])) if o.type == "MESH"]
    for o in objs:
        kit.apply_world(o)
    src = kit.join_objects(objs, "champ-remade-src") if len(objs) > 1 else objs[0]
    me = src.data
    me.transform(Matrix(cfg["matrix"]))
    me.update()
    if cfg.get("roughness_median") is not None:
        _shift_roughness(kit, src, float(cfg["roughness_median"]))
    nf, nv = len(me.polygons), len(me.vertices)
    lt = np.empty(nf, dtype=np.int64)
    me.polygons.foreach_get("loop_total", lt)
    if (lt != 3).any():
        raise RuntimeError("champ transplant: the remade model must be all triangles")
    F = np.empty(nf * 3, dtype=np.int64)
    me.polygons.foreach_get("vertices", F)
    F = F.reshape(-1, 3)
    co = np.empty(nv * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    kv = _kit_from_blender(co, kit.CM)
    _, weld = np.unique(np.round(co, 7), axis=0, return_inverse=True)
    weld = weld.ravel()
    Fw = weld[F]
    nw = int(weld.max()) + 1
    wco = np.zeros((nw, 3))
    wco[weld] = co
    uv = np.empty(nf * 3 * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 3, 2)
    cream = _cream(_face_base_colour(src))
    cen = kv[F].mean(1)

    def dilate(m, allowed=None):
        vm = np.zeros(nw, dtype=bool)
        vm[Fw[m].ravel()] = True
        out = vm[Fw].any(1)
        return out if allowed is None else out & allowed

    rings = int(cfg.get("closing_rings", 4))
    reach = float(cfg.get("reach_cm", 3.0))
    names = [n for n in ("head", "body", "tail") if ctx.parts.get(n) is not None]
    cand = cream.copy()
    for _ in range(rings + 1):
        cand = dilate(cand)
    ci = np.nonzero(cand)[0]
    dist = np.full((len(ci), len(names)), np.inf)
    for j, n in enumerate(names):
        bv = _bvh_of(kit, ctx.parts[n])
        for r, i in enumerate(ci):
            q = bv.find_nearest(Vector(cen[i]))
            if q[0] is not None:
                dist[r, j] = q[3]
    lab = np.full(nf, -1, dtype=np.int64)
    dmin = np.full(nf, np.inf)
    lab[ci] = dist.argmin(1)
    dmin[ci] = dist.min(1)
    skip = np.zeros(nf, dtype=bool)
    for x, y, z, r in cfg.get("skip_near", []):
        skip |= np.linalg.norm(cen - np.array([x, y, z]), axis=1) < r
    out = {}
    for region in ("head", "tail"):
        rc = cfg.get(region)
        if not rc or region not in names:
            continue
        own = lab == names.index(region)
        seed = cream & own & (dmin < reach) & ~skip
        m = seed
        for _ in range(rings):
            m = dilate(m, own & ~skip)
        for _ in range(rings):
            m = ~dilate(~m)
        m |= seed
        # connected groups over welded vertices (union-find in index order), the big ones kept
        idx = np.nonzero(m)[0]
        parent = np.arange(nw)

        def find(x):
            r = x
            while parent[r] != r:
                r = parent[r]
            while parent[x] != r:
                parent[x], x = r, parent[x]
            return r
        for f in idx:
            ra, rb, rc_ = find(int(Fw[f, 0])), find(int(Fw[f, 1])), find(int(Fw[f, 2]))
            lo = min(ra, rb, rc_)
            parent[ra] = parent[rb] = parent[rc_] = lo
        roots = np.array([find(int(Fw[f, 0])) for f in idx], dtype=np.int64)
        ur, cnt = np.unique(roots, return_counts=True)
        keep = np.isin(roots, ur[cnt >= int(rc.get("min_faces", 2000))])
        groups = sorted(int(c) for c in cnt[cnt >= int(rc.get("min_faces", 2000))])[::-1]
        idx = idx[keep]
        # the region's own welded mesh, with the new model's UVs and materials
        Fr = Fw[idx]
        used, inv = np.unique(Fr.ravel(), return_inverse=True)
        m2 = bpy.data.meshes.new(f"champ-{region}-remade")
        m2.vertices.add(len(used))
        m2.vertices.foreach_set("co", wco[used].ravel())
        m2.loops.add(len(idx) * 3)
        m2.loops.foreach_set("vertex_index", inv.astype(np.int32).ravel())
        m2.polygons.add(len(idx))
        m2.polygons.foreach_set("loop_start", (np.arange(len(idx)) * 3).astype(np.int32))
        m2.update(calc_edges=True)
        ul = m2.uv_layers.new(name=me.uv_layers.active.name)
        ul.data.foreach_set("uv", uv[idx].ravel())
        mi = np.empty(nf, dtype=np.int32)
        me.polygons.foreach_get("material_index", mi)
        for mt in me.materials:
            m2.materials.append(mt)
        m2.polygons.foreach_set("material_index", mi[idx])
        m2.update()
        hi = bpy.data.objects.new(f"champ-{region}-remade-hi", m2)
        bpy.context.scene.collection.objects.link(hi)
        # the low shell: the same mesh with the fine grain smoothed out of its shape (Taubin, the open edge
        # held), then decimated; the grain comes back in its normal map, baked from the high shell
        lo_me = m2.copy()
        lo_me.name = f"champ-{region}-remade"
        V = wco[used].copy()
        Fl = inv.reshape(-1, 3)
        E = np.sort(np.concatenate([Fl[:, [0, 1]], Fl[:, [1, 2]], Fl[:, [2, 0]]]), 1)
        Eu, ecount = np.unique(E, axis=0, return_counts=True)
        fixed = np.zeros(len(V), dtype=bool)
        fixed[Eu[ecount == 1].ravel()] = True
        deg = np.bincount(Eu.ravel(), minlength=len(V)).astype(np.float64)
        for _ in range(int(rc.get("smooth_rounds", 40))):
            for fac in (0.5, -0.53):
                acc = np.stack([np.bincount(Eu[:, 0], weights=V[Eu[:, 1], k], minlength=len(V)) +
                                np.bincount(Eu[:, 1], weights=V[Eu[:, 0], k], minlength=len(V)) for k in range(3)], 1)
                step = (acc / np.maximum(deg, 1.0)[:, None] - V) * fac
                step[fixed] = 0.0
                V = V + step
        lo_me.vertices.foreach_set("co", V.ravel())
        lo_me.update()
        o = bpy.data.objects.new(f"champ-{region}-remade", lo_me)
        bpy.context.scene.collection.objects.link(o)
        faces = int(rc.get("faces", 10000))
        n0 = len(lo_me.polygons)
        if n0 > faces:
            mod = o.modifiers.new("champ-decimate", "DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = faces / n0
            mod.use_collapse_triangulate = True
            for x in bpy.context.view_layer.objects:
                x.select_set(False)
            bpy.context.view_layer.objects.active = o
            o.select_set(True)
            bpy.ops.object.modifier_apply(modifier=mod.name)
            o.select_set(False)
        _shade_remade(kit, o, rc.get("sharp_deg"))
        baked = _bake_detail(kit, ctx, hi, o, int(cfg.get("detail_px", 2048)), float(cfg.get("bake_reach_cm", 0.6)))
        bpy.data.objects.remove(hi, do_unlink=True)
        bpy.data.meshes.remove(m2)
        out[region] = {"obj": o, "picked_faces": int(len(idx)), "groups": groups, "faces": len(o.data.polygons)}
        kit.log(f"champ remade {region}: {len(idx)} faces of the new model in {len(groups)} groups {groups}, "
                f"smoothed and decimated to {len(o.data.polygons)}; detail normal map {baked}")
    bpy.data.objects.remove(src, do_unlink=True)
    return out


def _shift_roughness(kit, obj, target):
    """Tripo's new model came out glossy (roughness median 0.32) next to Champ's satin paint (0.63): its
    metallic-roughness image's roughness (green) is shifted so its median is `target`, its variation kept."""
    for m in obj.data.materials:
        for node in (m.node_tree.nodes if m and m.node_tree else []):
            if node.type != "TEX_IMAGE" or node.image is None:
                continue
            if not any(lk.to_node.type in ("SEPARATE_COLOR", "SEPRGB", "SEPARATE_RGB") for lk in node.outputs["Color"].links):
                continue
            img = node.image
            px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            px = px.reshape(-1, 4)
            before = float(np.median(px[:, 1]))
            px[:, 1] = np.clip(px[:, 1] + (target - before), 0.0, 1.0)
            img.pixels.foreach_set(px.ravel())
            kit._repack_png(img)
            kit.log(f"champ remade: roughness on {img.name} shifted from median {before:.3f} to {target:.3f}")


def _shade_remade(kit, o, sharp_deg=None):
    """Smooth shading with no custom normals; with sharp_deg, edges bending more than that kept crisp."""
    me = o.data
    if "custom_normal" in me.attributes:
        me.attributes.remove(me.attributes["custom_normal"])
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if sharp_deg:
        me.set_sharp_from_angle(angle=math.radians(float(sharp_deg)))
    else:
        sh = me.attributes.get("sharp_edge")
        if sh is not None:
            me.attributes.remove(sh)
    me.update()


def _bake_detail(kit, ctx, hi, lo, size, reach_cm):
    """Bake the high shell's look of its surface (its shape's fine grain and its own normal map) into a
    tangent-space normal map in the low shell's UVs (Cycles, selected to active, from reach_cm outside the
    low surface), and give the low shell its own copy of the material with that map in place of the old."""
    if len(lo.data.polygons) > MIKK_SERIAL_FACES:
        ctx.problems.warn(f"champ transplant: {lo.name} has {len(lo.data.polygons)} faces, over "
                          f"{MIKK_SERIAL_FACES}: its detail normal map may not rebuild byte for byte")
    sc = bpy.context.scene
    prev = sc.render.engine
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 1
    sc.cycles.seed = 0
    img = bpy.data.images.new(f"{lo.name}-detail-normal", size, size, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    img.generated_color = (0.5, 0.5, 1.0, 1.0)
    mats = []
    for m in lo.data.materials:
        mc = m.copy()
        mc.name = f"{m.name}-{lo.name}"
        nt = mc.node_tree
        nmap = next((n for n in nt.nodes if n.type == "NORMAL_MAP"), None)
        if nmap is None:
            raise RuntimeError(f"champ transplant: material {m.name} has no normal map")
        tn = nt.nodes.new("ShaderNodeTexImage")
        tn.image = img
        tn.interpolation = "Closest"
        for nd in nt.nodes:
            nd.select = False
        tn.select = True
        nt.nodes.active = tn
        mats.append((mc, nt, nmap, tn))
    lo.data.materials.clear()
    for mc, *_ in mats:
        lo.data.materials.append(mc)
    bk = sc.render.bake
    bk.use_selected_to_active = True
    bk.use_cage = False
    bk.cage_extrusion = reach_cm * kit.CM
    bk.max_ray_distance = 2.0 * reach_cm * kit.CM
    bk.normal_space = "TANGENT"
    bk.margin = 8
    bk.margin_type = "EXTEND"
    bk.target = "IMAGE_TEXTURES"
    for x in bpy.context.view_layer.objects:
        x.select_set(False)
    hi.select_set(True)
    lo.select_set(True)
    bpy.context.view_layer.objects.active = lo
    bpy.ops.object.bake(type="NORMAL")
    hi.select_set(False)
    lo.select_set(False)
    for mc, nt, nmap, tn in mats:
        for lk in list(nmap.inputs["Color"].links):
            nt.links.remove(lk)
        tn.interpolation = "Linear"
        nt.links.new(tn.outputs["Color"], nmap.inputs["Color"])
    kit._repack_png(img)
    sc.render.engine = prev
    return f"{size} px"


def _take_faces(kit, src, keep, name, tag):
    """A copy of src holding only the faces marked in keep, with an int face attribute `tag` = 1."""
    o = src.copy()
    o.data = src.data.copy()
    o.name = name
    bpy.context.scene.collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep[f.index]], context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    a = o.data.attributes.new(tag, "INT", "FACE")
    a.data.foreach_set("value", [1] * len(o.data.polygons))
    o.data.update()
    return o


def _membrane(ed, faces, rounds):
    """Pull the inside vertices of a face region onto a smooth membrane spanned by its outline (Laplacian
    rounds with the outline held still), so the region sinks into the part. Jacobi rounds over vertices in
    index order, so the result doesn't depend on memory order."""
    fs = set(faces)
    verts = sorted({v for f in faces for v in f.verts}, key=lambda v: v.index)
    inner = [v for v in verts if not v.is_boundary and all(g in fs for g in v.link_faces)]
    if not inner:
        return 0
    idx = {v: i for i, v in enumerate(inner)}
    nbr = [[(e.other_vert(v), idx.get(e.other_vert(v))) for e in v.link_edges] for v in inner]
    P = np.array([v.co[:] for v in inner])
    fixed = [[np.array(u.co[:]) for u, j in nb if j is None] for nb in nbr]
    movers = [[j for u, j in nb if j is not None] for nb in nbr]
    for _ in range(int(rounds)):
        Q = np.empty_like(P)
        for i in range(len(inner)):
            acc = sum(fixed[i], np.zeros(3)) + P[movers[i]].sum(0)
            Q[i] = acc / (len(fixed[i]) + len(movers[i]))
        P = Q
    for v, p in zip(inner, P):
        v.co = Vector(p)
    ed.reshaded.update(faces)
    return len(inner)


def _old_into_cone(ed, lay, P, A, R, cfg):
    """The old mane's skin at the back of the neck, under the carved shell, came out of Tripo as a lip that
    hangs past the circle the head turns in and below its plane (out to 1.3 cm past it, 0.7 cm down): at
    rest it sits inside the body, but a nod or a toss lifts it out under the shell's lowest lock as a pale
    jagged flap. So every vertex of the old faces outside that circle (kit cm from the head's turning axis A
    through P) and below band_cm is swung up, in the plane through the axis, about the circle's point there,
    until it lies above the cone that rises from the circle at slope: the angle is a softplus (soft_deg),
    so the map is smooth and strictly rising and no face turns over, and a vertex swung up from below draws
    in towards the circle (by half of one plus the cosine of the angle it swings through). The circle's own
    points (the seam) never move; the swing fades in over fade_deg from straight down and out over the last
    fade_cm under band_cm. Returns (vertices moved, the faces round them, the largest move in cm)."""
    s = float(cfg.get("slope", 1.0))
    c = math.radians(float(cfg.get("soft_deg", 6.0)))
    band = float(cfg.get("band_cm", 2.0))
    fade = float(cfg.get("fade_cm", 0.5))
    fdeg = math.radians(float(cfg.get("fade_deg", 20.0)))
    tc = math.atan(s)

    def sst(x):
        x = min(max(x, 0.0), 1.0)
        return x * x * x * (x * (x * 6.0 - 15.0) + 10.0)

    moved, faces, worst = 0, set(), 0.0
    for v in sorted(ed.bm.verts, key=lambda v: v.index):
        if not any(f[lay] == 1 for f in v.link_faces):
            continue
        d = v.co - P
        h = d.dot(A)
        if h >= band:
            continue
        rad = d - A * h
        r = rad.length
        if r <= R:
            continue
        x = r - R
        rho = math.hypot(x, h)
        th = math.atan2(h, x)
        if th > tc + 8.0 * c:
            continue
        w = sst((band - h) / fade) * sst((th + 0.5 * math.pi) / fdeg)
        phi = tc + c * math.log1p(math.exp((th - tc) / c))
        f = 1.0 if th >= tc else 0.5 * (1.0 + math.cos(tc - th))
        th2 = th + w * (phi - th)
        rho2 = rho * (1.0 + w * (f - 1.0))
        er = rad / r
        new = P + er * (R + rho2 * math.cos(th2)) + A * (rho2 * math.sin(th2))
        step = (new - v.co).length
        if step < 1e-6:
            continue
        v.co = new
        moved += 1
        worst = max(worst, step)
        faces.update(v.link_faces)
    return moved, faces, worst


def _old_islands(bm, lay, max_faces):
    """The old part's faces the colour test left out inside the old mane or tail curl (dark grooves, the
    curl's eye): every group of unflagged faces, joined by edges, that is not the part's main skin (its
    largest group), has at most max_faces faces and borders the flagged faces, is flagged too, so the
    membrane takes it in instead of pinning the old surface out through the new shell there. Returns the
    faces added."""
    if max_faces <= 0:
        return 0
    bm.faces.ensure_lookup_table()
    seen = [False] * len(bm.faces)
    comps = []
    for f in bm.faces:
        if f[lay] != 0 or seen[f.index]:
            continue
        comp, stack = [], [f]
        seen[f.index] = True
        while stack:
            g = stack.pop()
            comp.append(g)
            for e in g.edges:
                for k in e.link_faces:
                    if k[lay] == 0 and not seen[k.index]:
                        seen[k.index] = True
                        stack.append(k)
        comps.append(comp)
    if len(comps) < 2:
        return 0
    big = max(range(len(comps)), key=lambda i: (len(comps[i]), -min(g.index for g in comps[i])))
    added = 0
    for i, comp in enumerate(comps):
        if i == big or len(comp) > max_faces:
            continue
        if any(k[lay] == 1 for g in comp for e in g.edges for k in e.link_faces):
            for g in comp:
                g[lay] = 1
            added += len(comp)
    return added


def _split_bowties(bm):
    """A corner where the shell's open edge passes twice (more than two open edges at one vertex) is split
    into one vertex per fan of faces, each nudged 0.003 cm into its own fan so the welds don't join them
    again: every open loop is then a simple one (the kit's loop walk skips loops through such a corner, so
    they were never sunk or capped). Returns the corners split."""
    bm.verts.ensure_lookup_table()
    done = 0
    for v in [v for v in bm.verts if sum(1 for e in v.link_edges if e.is_boundary) > 2]:
        for u in bmesh.utils.vert_separate(v, [e for e in v.link_edges if e.is_boundary]):
            c = sum((g.calc_center_median() for g in u.link_faces), Vector()) / max(len(u.link_faces), 1)
            if (c - u.co).length > 1e-9:
                u.co = u.co + (c - u.co).normalized() * 0.003
        done += 1
    bm.verts.index_update()
    bm.edges.index_update()
    bm.faces.index_update()
    return done


def _drop_ears(es):
    """Triangles hanging into an open loop by two of their edges (ears): dropped, round after round, so the
    caps' diagonals never land on an ear's third edge (that made edges with three faces). Returns the faces
    dropped."""
    gone = 0
    for _ in range(8):
        ears = [f for f in sorted(es.bm.faces, key=lambda f: f.index)
                if sum(1 for e in f.edges if e.is_boundary) >= 2]
        if not ears:
            break
        bmesh.ops.delete(es.bm, geom=ears, context="FACES")
        es._clean_loose()
        es.bm.verts.index_update()
        es.bm.edges.index_update()
        es.bm.faces.index_update()
        gone += len(ears)
    return gone


def _sink_edges(es, skin, depth, near, opening, rings):
    """Sink a shell's open edge under the old part's skin where it meets that skin: each edge vertex within
    near[1] cm of the skin (fully within near[0]) goes straight down the skin's normal to depth cm under it,
    the edge's moves are smoothed along the edge, and the shell round it follows with a move that fades out
    over `rings` rings of vertices (a harmonic blend), so the edge bends into the skin with no fold or spike.
    A wide opening (the shell's foot: a loop whose width, twice its area over its length, is at least
    opening.width_cm) reaches further, opening.near_cm. Edges away from the skin (slits in the chisel
    grooves, the curl's eye, the mane's end over the neck joint) stay where they are, for the caps. Returns
    the edge vertices sunk."""
    bm = es.bm
    verts = sorted(bm.verts, key=lambda v: v.index)
    ix = {v: i for i, v in enumerate(verts)}
    n = len(verts)
    D = np.zeros((n, 3))
    loops = es.boundary_loops(undirected=True)
    rim = [False] * n
    sunk = 0
    for vl, el in loops:
        per = sum(e.calc_length() for e in el)
        c0 = sum((v.co for v in vl), Vector()) / len(vl)
        va = Vector()
        for k in range(len(vl)):
            va += (vl[k].co - c0).cross(vl[(k + 1) % len(vl)].co - c0)
        wide = opening and va.length / max(per, 1e-9) >= float(opening.get("width_cm", 1e9))
        r0, r1 = (float(x) for x in (opening["near_cm"] if wide else near))
        for v in vl:
            rim[ix[v]] = True
            q, nrm, _, d = skin.find_nearest(v.co)
            if q is None or d >= r1:
                continue
            h = (v.co - q).dot(nrm)
            if h <= -depth:
                continue
            w = 1.0 - _sst((d - r0) / max(r1 - r0, 1e-6))
            # straight down along the skin's normal: snapping to the nearest point put several edge vertices
            # on one spot, and welding them later tore holes in the shell
            D[ix[v]] = -np.array(nrm[:]) * (h + depth) * w
            sunk += 1
    for v in verts:                  # an open vertex off the loops (where two loops touch): held still
        if v.is_boundary:
            rim[ix[v]] = True
    for vl, el in loops:             # smoothed along the edge, so its moves change gently
        k = np.array([ix[v] for v in vl])
        for _ in range(3):
            D[k] = 0.25 * np.roll(D[k], 1, 0) + 0.5 * D[k] + 0.25 * np.roll(D[k], -1, 0)
    moving = np.linalg.norm(D, axis=1) > 1e-9
    if not moving.any():
        return 0
    ring = np.full(n, -1)
    ring[moving] = 0
    front = [verts[i] for i in np.nonzero(moving)[0]]
    for r in range(1, rings + 1):
        nxt = []
        for v in front:
            for e in v.link_edges:
                u = e.other_vert(v)
                j = ix[u]
                if ring[j] < 0 and not rim[j]:
                    ring[j] = r
                    nxt.append(u)
        front = sorted(nxt, key=lambda v: v.index)
    free = np.nonzero((ring > 0) & ~np.array(rim))[0]
    nb = [[ix[e.other_vert(verts[i])] for e in verts[i].link_edges] for i in free]
    for _ in range(4 * rings * rings):
        Dn = D.copy()
        for a, js in zip(free, nb):
            Dn[a] = D[js].mean(0)
        D = Dn
    moved = np.nonzero(np.linalg.norm(D, axis=1) > 1e-9)[0]
    for i in moved:
        verts[i].co = verts[i].co + Vector(D[i].tolist())
    es.reshaded.update(f for i in moved for f in verts[i].link_faces)
    return sunk


def _zip_loop(es, vs, el, skin, lay):
    """Close one open loop (vs, el as the kit's boundary_loops gives them: el[i] joins vs[i] and vs[i + 1])
    with a ladder of triangles across it: ears clipped by the shortest new edge first, those that turn the
    loop's way (their face looks into the skin, as the cap's outside does) before those that fold back, and
    never on a new edge the mesh already has (that edge would get a third face). Wound against the faces
    round the loop, as the kit's fill is; each new face takes the loop's material, its first corner's UV and
    the champ_cap tag. Returns the faces made; a loop it cannot finish is left open (fill_holes closes it)."""
    bm = es.bm
    along = 0
    for i, e in enumerate(el):
        along += 1 if e.link_loops[0].vert is vs[i] else -1
    if along > 0:
        vs = [vs[0]] + vs[1:][::-1]
    n = len(vs)
    uvl = es.uv
    uv = el[0].link_loops[0][uvl].uv.copy() if uvl is not None else None
    mat = el[0].link_faces[0].material_index
    nxt = list(range(1, n)) + [0]
    prv = [n - 1] + list(range(n - 1))
    alive = [True] * n
    ver = [0] * n

    def score(i):
        a, b, c = vs[prv[i]], vs[i], vs[nxt[i]]
        if bm.edges.get((a, c)) is not None:
            return None
        nrm = (b.co - a.co).cross(c.co - a.co)
        hit = skin.find_nearest((a.co + b.co + c.co) / 3.0)
        back = 1 if hit[0] is not None and nrm.dot(hit[1]) > 0 else 0
        return back, (c.co - a.co).length

    heap = []

    def offer(i):
        sc = score(i)
        if sc is not None:
            heapq.heappush(heap, (sc[0], sc[1], vs[i].index, i, ver[i]))
    for i in range(n):
        offer(i)
    left = n
    made = []
    while left > 3 and heap:
        _, _, _, i, vv = heapq.heappop(heap)
        if not alive[i] or vv != ver[i] or score(i) is None:
            continue
        a, c = prv[i], nxt[i]
        made.append(bm.faces.new((vs[a], vs[i], vs[c])))
        alive[i] = False
        nxt[a], prv[c] = c, a
        left -= 1
        for j in (a, c):
            ver[j] += 1
            offer(j)
    if left == 3:
        i = next(k for k in range(n) if alive[k])
        try:
            made.append(bm.faces.new((vs[prv[i]], vs[i], vs[nxt[i]])))
        except ValueError:
            pass
    for f in made:
        f.material_index = mat
        f.smooth = True
        f[lay] = 1
        if uv is not None:
            for lp in f.loops:
                lp[uvl].uv = uv
    return made


def _tri_split(g, mids):
    """A cap triangle whose edges were halved this round (mids: the new middle vertices), back into
    triangles: each old corner between two halved edges is cut off, then a face of four is split from one of
    its middles, the shorter way. Two old corners are never joined (their edge was halved: Blender's
    triangulate joined them again, which gave that edge four faces). Returns the faces."""
    out = [g]
    f = g
    while len(f.verts) > 3:
        vs = [lp.vert for lp in f.loops]
        n = len(vs)
        cut = next(((vs[i - 1], vs[(i + 1) % n]) for i in range(n)
                    if vs[i] not in mids and vs[i - 1] in mids and vs[(i + 1) % n] in mids), None)
        if cut is None:
            opts = [(vs[i], vs[(i + 2) % n]) for i in range(n) if vs[i] in mids]
            cut = min(opts, key=lambda ab: ((ab[0].co - ab[1].co).length, ab[0].index, ab[1].index))
        nf, _ = bmesh.utils.face_split(f, cut[0], cut[1])
        out.append(nf)
        if len(nf.verts) > 3:
            f = nf
    return out


def _cap_skin(es, skin, cfg, joint=None):
    """The open loops that lie along the old skin (at least min_near_share of a loop's vertices within
    near_cm of it: the mane's foot, the tail's base) are closed here, the rest by the kit's fill_holes. The
    kit's fill is one flat fan of long triangles over a loop; over the mane's long, winding foot it cut
    through the air above the shell's own surface in places (by the ear the forelock's cap showed through a
    slit with its back to the camera, so back-face culling showed a hole). Here each loop is closed by a
    ladder of triangles across it (_zip_loop), its inner edges longer than edge_cm halved round after round
    (the longest of each triangle first, each new corner taking the UV and normal halfway between the
    edge's ends), and the vertices inside smoothed toward the middle of their neighbours (the loop held),
    each round pushed back to depth_cm under the part's surface (skin: the whole surface, the membrane over
    the old mane included) where they come nearer than that and, in the head, kept above the joint's plane
    as the shell is (joint: pivot, axis, softness). The cap is then inside the part everywhere but next to
    the loop. Its faces carry the champ_cap tag. Returns what it did."""
    bm = es.bm
    lay = bm.faces.layers.int.get("champ_cap")
    L = float(cfg.get("edge_cm", 1.0))
    depth = float(cfg.get("depth_cm", 0.4))
    near = float(cfg.get("near_cm", 0.7))
    share = float(cfg.get("min_near_share", 0.5))
    lam = float(cfg.get("smooth", 0.5))
    uv, cn = es.uv, es.cn
    out = {"loops": 0, "closed": 0, "split": 0, "inner_vertices": 0, "faces": 0, "left_open": 0}
    bm.verts.index_update()
    for vs, el in es.boundary_loops(undirected=True):
        out["loops"] += 1
        close_ = 0
        for v in vs:
            hit = skin.find_nearest(v.co)
            if hit[0] is not None and hit[3] < near:
                close_ += 1
        if close_ < share * len(vs):
            continue
        made = _zip_loop(es, vs, el, skin, lay)
        if not made:
            continue
        if any(e.is_boundary for v in vs for e in v.link_edges):
            out["left_open"] += 1
        cs = set(made)
        for _ in range(int(cfg.get("max_rounds", 12))):
            bm.edges.index_update()
            bm.faces.index_update()
            todo = {}
            for g in sorted(cs, key=lambda f: f.index):
                inner = [e for e in g.edges if len(e.link_faces) == 2 and all(k in cs for k in e.link_faces)]
                if not inner:
                    continue
                e = max(inner, key=lambda e: (e.calc_length(), -e.index))
                if e.calc_length() > L:
                    todo[e.index] = e
            if not todo:
                break
            touched = {}
            mids = set()
            for k in sorted(todo):
                e = todo[k]
                a, b = e.verts
                data = []
                for g in e.link_faces:
                    la = next(lp for lp in g.loops if lp.vert is a)
                    lb = next(lp for lp in g.loops if lp.vert is b)
                    data.append((g, (la[uv].uv + lb[uv].uv) / 2 if uv is not None else None,
                                 (la[cn] + lb[cn]).normalized() if cn is not None else None))
                _, nv = bmesh.utils.edge_split(e, a, 0.5)
                mids.add(nv)
                for g, u, c in data:
                    lp = next(lp for lp in g.loops if lp.vert is nv)
                    if uv is not None:
                        lp[uv].uv = u
                    if cn is not None:
                        lp[cn] = c
                    touched[g.index] = g
                out["split"] += 1
            made = []
            for k in sorted(touched):
                made.extend(_tri_split(touched[k], mids))
            cs = {f for f in cs if f.is_valid} | set(made)
        for g in cs:
            g[lay] = 1
        bm.verts.index_update()
        bm.faces.index_update()
        verts = sorted({v for g in cs for v in g.verts}, key=lambda v: v.index)
        inner = [v for v in verts if all(k in cs for k in v.link_faces)]
        es.reshaded.update(cs)
        out["closed"] += 1
        out["faces"] += len(cs)
        if not inner:
            continue
        ix = {v: i for i, v in enumerate(inner)}
        nbs = [[e.other_vert(v) for e in sorted(v.link_edges, key=lambda e: e.other_vert(v).index)]
               for v in inner]
        P = np.array([v.co[:] for v in inner], dtype=np.float64).reshape(-1, 3)
        fixed = {v: np.array(v.co[:]) for v in verts if v not in ix}

        def push(P):
            for i in range(len(P)):
                q, nrm, _, d = skin.find_nearest(Vector(P[i].tolist()))
                if q is None:
                    continue
                h = (Vector(P[i].tolist()) - q).dot(nrm)
                if h > -depth:
                    P[i] -= np.array(nrm[:]) * (h + depth)
            if joint is not None:
                P_, A_, c_ = joint
                A = np.array(A_[:])
                hh = (P - np.array(P_[:])) @ A
                lo = hh < 3.0 * c_
                h2 = c_ * np.log1p(np.exp(hh[lo] / c_))
                P[lo] += A[None, :] * (h2 - hh[lo])[:, None]
            return P
        for _ in range(int(cfg.get("rounds", 60))):
            Q = np.array([np.mean([P[ix[u]] if u in ix else fixed[u] for u in nb], axis=0) for nb in nbs])
            P = push(P + lam * (Q - P))
        for v, q in zip(inner, P):
            v.co = Vector(q.tolist())
        out["inner_vertices"] += len(inner)
    return out


def _transplant(kit, ctx, regions):
    """DC-17: the mane, forelock and tail carved as wood. The old ones were soft braided lobes and a smooth
    curl (piped icing). A new Tripo model was made from Champ's own four views with only the mane, forelock
    and tail edited into hand-carved wood (spec champ.transplant.source): wavy carved locks with crisp chisel
    grooves and beech grain. Its mane and forelock and its tail curl come over (see _remade_regions) as
    shells of their own; the old mane's and tail curl's faces are pulled onto a smooth membrane spanned by
    their outline, inside the new shells, and painted as the part round them later (in the tail, the small
    unpainted islands inside the old curl go with them: island_max_faces, see _old_islands). Where a new
    shell's open edge meets the old part's skin it is sunk sink_cm under it (_sink_edges), and every open
    loop is capped (_split_bowties, _drop_ears, then _cap_skin for the loops along the old skin and the
    kit's fill_holes for the rest), so the joins read as carved and nothing is open. Then, at the back of the
    neck, the old mane's skin is swung up above the cone that rises from the circle the head turns in
    (old_cone, see _old_into_cone), so a nod doesn't lift it out under the shell. The tail's shell joins
    the tail here; the mane's joins the head in after_parts, once it has its own texture set."""
    cfg = _champ(ctx, "transplant")
    if not cfg:
        return
    from mathutils.bvhtree import BVHTree
    out = {}
    sink = float(cfg.get("sink_cm", 0.3))
    for part, info in regions.items():
        pc = cfg[part]
        shell = info.pop("obj")
        obj = ctx.parts[part]
        oc = _cream(_face_base_colour(obj))
        ocomps = [cm for cm in _components(np.nonzero(oc)[0], obj.data) if len(cm) >= int(pc.get("old_min_faces", 40))]
        old_idx = sorted(i for cm in ocomps for i in cm)
        flag = np.zeros(len(obj.data.polygons), dtype=np.int32)
        flag[old_idx] = 1
        a = obj.data.attributes.get("champ_old") or obj.data.attributes.new("champ_old", "INT", "FACE")
        a.data.foreach_set("value", flag.tolist())
        ed = kit.MeshEdit(obj, tags=("champ_old",))
        lay = ed.bm.faces.layers.int.get("champ_old")
        islands = _old_islands(ed.bm, lay, int(pc.get("island_max_faces", 0)))
        old_faces = [f for f in ed.bm.faces if f[lay] == 1]
        moved = _membrane(ed, old_faces, int(pc.get("membrane_rounds", 80)))
        jp = ctx.spec["parts"][part]
        Pj = np.array(jp["pivot"], dtype=np.float64)
        Aj = np.array(jp["axes"]["y"], dtype=np.float64)
        Aj /= np.linalg.norm(Aj)
        for line in ed.close():
            kit.log(f"champ {part}: " + line)
        kv = _kit_verts(kit, obj)
        polys = [tuple(p.vertices) for p in obj.data.polygons]
        fl = np.empty(len(polys), dtype=np.int32)
        obj.data.attributes["champ_old"].data.foreach_get("value", fl)
        use = fl == 0
        if part == "head":
            # the skin to sink under is the head's own outside, above the joint's plane: not the sleeve that
            # reaches down into the body (sinking under it drew the mane's foot 5 mm into the withers)
            fc = np.array([kv[list(pp)].mean(0) for pp in polys])
            use &= (fc - Pj) @ Aj > 0.0
        skin = BVHTree.FromPolygons([tuple(v) for v in kv], [pp for pp, u in zip(polys, use) if u])
        # the caps go under the part's whole surface (the membrane over the old mane or curl included)
        whole = np.ones(len(polys), dtype=bool) if part != "head" else \
            (np.array([kv[list(pp)].mean(0) for pp in polys]) - Pj) @ Aj > 0.0
        skin_all = BVHTree.FromPolygons([tuple(v) for v in kv], [pp for pp, u in zip(polys, whole) if u])
        es = kit.MeshEdit(shell)
        bm = es.bm
        bowties = _split_bowties(bm)
        sunk = _sink_edges(es, skin, sink, cfg.get("sink_near_cm", [0.35, 0.7]), cfg.get("sink_open", {}),
                           int(cfg.get("sink_rings", 6)))
        lifted = 0
        if part == "head":
            # nothing of the mane below the joint's plane: the head turns in that plane and only nods down
            # (never above rest), so a foot kept on the plane never sweeps through the body
            A_ = Vector(Aj.tolist())
            P_ = Vector(Pj.tolist())
            c_ = float(pc.get("lift_soft_cm", 0.2))
            for v in sorted(bm.verts, key=lambda v: v.index):
                h = (v.co - P_).dot(A_)
                if h < 3.0 * c_:
                    # a smooth, strictly rising map onto heights above the plane (softplus), so no two
                    # vertices land on one spot
                    h2 = c_ * math.log1p(math.exp(h / c_))
                    v.co = v.co + A_ * (h2 - h)
                    lifted += 1
            es.reshaded.update(f for v in bm.verts for f in v.link_faces if (v.co - P_).dot(A_) < 0.05)
        es.close()
        es = kit.MeshEdit(shell, tags=("champ_cap",))
        ears = _drop_ears(es)
        skin_caps = None
        if cfg.get("cap_skin"):
            joint = None
            if part == "head":
                joint = (Vector(Pj.tolist()), Vector(Aj.tolist()), float(pc.get("lift_soft_cm", 0.2)))
            skin_caps = _cap_skin(es, skin_all, cfg["cap_skin"], joint)
        capped = es.fill_holes(max_perimeter_cm=float(pc.get("cap_max_cm", 400.0)))
        not2 = sum(1 for e in es.bm.edges if len(e.link_faces) != 2)
        left = [round(sum(e.calc_length() for e in el), 2) for vl, el in es.boundary_loops(undirected=True)]
        es.close()
        oc_cfg = pc.get("old_cone")
        circle = (((ctx.meta.get("champ_repair") or {}).get("neck") or {}).get("plane") or {}).get("circle") or {}
        if oc_cfg and circle.get("radius_cm"):
            # only once the shell is sunk and capped against the old skin as it was: the old lip was the shelf
            # the shell's foot was laid on, and moving it first crumpled the foot of the lowest lock
            eo = kit.MeshEdit(obj, tags=("champ_old",))
            n_, fs_, worst_ = _old_into_cone(eo, eo.bm.faces.layers.int.get("champ_old"), Vector(Pj.tolist()),
                                             Vector(Aj.tolist()), float(circle["radius_cm"]), oc_cfg)
            eo.reshaded.update(fs_)
            for line in eo.close():
                kit.log(f"champ {part}: " + line)
            info["old_into_cone"] = {"vertices": n_, "faces": len(fs_), "largest_move_cm": round(worst_, 3)}
        at = shell.data.attributes.new("champ_new", "INT", "FACE")
        at.data.foreach_set("value", [1] * len(shell.data.polygons))
        want = obj.data.uv_layers.active.name
        if shell.data.uv_layers.active.name != want:
            shell.data.uv_layers.active.name = want
        if part == "head":
            ctx.meta["champ_mane_shell"] = shell
        else:
            kit.join_objects([obj, shell], obj.name)
            ctx.parts[part] = obj
        info.update({"old_faces_sunk": len(old_idx), "old_islands": islands, "old_vertices_moved": moved,
                     "bowties_split": bowties, "edge_vertices_sunk": sunk, "ears_dropped": ears,
                     "lifted_to_joint_plane": lifted,
                     "caps": capped, "caps_under_skin": skin_caps, "open_left_cm": left,
                     "edges_not_between_two_faces": not2})
        out[part] = info
    _metal_to_zero(kit, ctx)
    ctx.meta["champ_transplant"] = out
    kit.log("champ transplant:", json.dumps(out))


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



# ------------------------------------------------------------------------- shared texture helpers
def _sst(x):
    """smootherstep on arrays, clamped to 0..1."""
    x = np.clip(x, 0.0, 1.0)
    return x * x * x * (x * (x * 6.0 - 15.0) + 10.0)


def _tri_frames(co, tris, tuv, vn):
    """Per triangle of a UV-mapped surface (kit cm): its unit normal N (turned to agree with the vertex
    normals vn), and the normal map's tangent T (along u) and bitangent B (along v, its sign kept), both
    square to N: a tangent-space normal (x, y, z) there means x T + y B + z N."""
    A, Bp, C = co[tris[:, 0]], co[tris[:, 1]], co[tris[:, 2]]
    e1, e2 = Bp - A, C - A
    N = np.cross(e1, e2)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    N[(N * vn[tris].sum(1)).sum(1) < 0] *= -1.0
    d1, d2 = tuv[:, 1] - tuv[:, 0], tuv[:, 2] - tuv[:, 0]
    r = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    r = np.where(np.abs(r) < 1e-14, 1e-14, r)[:, None]
    T = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / r
    Bt = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / r
    T = T - N * (T * N).sum(1, keepdims=True)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
    s = np.sign((np.cross(N, T) * Bt).sum(1))
    s[s == 0] = 1.0
    return N, T, np.cross(N, T) * s[:, None]


def _source_surface(kit, obj, centres=None, radius_cm=None, world=False):
    """A part's surface as it is now: triangles near the centres (all of them without), their UVs and
    normal-map frames, and a tree to find the nearest point, so paint can be taken from anywhere on it.
    world: in world kit cm (a part with a pivot), else in its own mesh coordinates."""
    from mathutils.bvhtree import BVHTree
    me = obj.data
    me.calc_loop_triangles()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    vn = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("normal", vn)
    vn = vn.reshape(-1, 3)
    if world:
        M = np.array(obj.matrix_world)
        co = co @ M[:3, :3].T + M[:3, 3]
        vn = vn @ M[:3, :3].T
    kco = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / kit.CM
    kvn = np.stack([vn[:, 0], vn[:, 2], -vn[:, 1]], 1)
    nt = len(me.loop_triangles)
    tris = np.empty(nt * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("vertices", tris)
    tris = tris.reshape(-1, 3)
    loops = np.empty(nt * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("loops", loops)
    loops = loops.reshape(-1, 3)
    pidx = np.empty(nt, dtype=np.int64)
    me.loop_triangles.foreach_get("polygon_index", pidx)
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    keep = np.ones(len(tris), dtype=bool)
    if centres is not None:
        cen = kco[tris].mean(1)
        keep[:] = False
        for c in centres:
            keep |= np.linalg.norm(cen - np.array(c, dtype=float), axis=1) < radius_cm
    tris, loops, pidx = tris[keep], loops[keep], pidx[keep]
    tree = BVHTree.FromPolygons([tuple(v) for v in kco], [tuple(int(i) for i in t) for t in tris])
    N, T, Bn = _tri_frames(kco, tris, uv[loops], kvn)
    return {"tree": tree, "co": kco, "tris": tris, "tuv": uv[loops], "poly": pidx, "N": N, "T": T, "B": Bn}


def _src_hit(src, P):
    """The nearest point of a source surface to each of P: (its triangle, its UV)."""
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
    return idx, uv


def _bilinear(img, uv):
    """An (h, w, c) image array, as stored, at UVs (Blender's: v up, row 0 at the bottom)."""
    h, w = img.shape[:2]
    x = np.clip(uv[:, 0] * w - 0.5, 0, w - 1.001)
    y = np.clip(uv[:, 1] * h - 0.5, 0, h - 1.001)
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy) +
            img[y0 + 1, x0] * (1 - fx) * fy + img[y0 + 1, x0 + 1] * fx * fy)


def _sample_source(src, img, P):
    """The original base colour (as stored) at the source surface point nearest each of P."""
    return _bilinear(img, _src_hit(src, P)[1])[:, :3]


def _decode(src, nm, idx, uv):
    """A source's normal map at its own points, as world normals (kit axes), and its surface normals there."""
    t = _bilinear(nm, uv)[:, :3] * 2.0 - 1.0
    n = t[:, 0:1] * src["T"][idx] + t[:, 1:2] * src["B"][idx] + t[:, 2:3] * src["N"][idx]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9), src["N"][idx]


def _encode(n, Ng, t1, hand):
    """World normals n, over surfaces of normal Ng, as tangent-space values in a frame whose tangent is t1
    laid onto the surface (hand +1: the bitangent is N x T; -1: T x N). Taking a normal map's tilt from
    one place to another this way keeps the tilt's size and its direction in the world."""
    t1 = np.broadcast_to(np.asarray(t1, dtype=float), Ng.shape)
    Td = t1 - Ng * (t1 * Ng).sum(1, keepdims=True)
    Td = Td / np.maximum(np.linalg.norm(Td, axis=1, keepdims=True), 1e-9)
    Bd = np.cross(Ng, Td) * np.broadcast_to(np.asarray(hand, dtype=float).reshape(-1, 1), (len(Ng), 1))
    e = np.stack([(n * Td).sum(1), (n * Bd).sum(1), (n * Ng).sum(1)], 1)
    return e / np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-9)


def _seg_dist(P, S):
    """Each of P's distance to the nearest of the segments S (m, 2, 3)."""
    A = S[:, 0]
    D = S[:, 1] - A
    L2 = np.maximum((D * D).sum(1), 1e-12)
    t = np.clip(((P[:, None, :] - A[None]) * D[None]).sum(2) / L2[None], 0.0, 1.0)
    Q = A[None] + t[..., None] * D[None]
    return np.linalg.norm(P[:, None, :] - Q, axis=2).min(1)


def _texels(kit, obj, faces_mask, shape, margin_px=2.0, protect=None, vattr=None):
    """Every texel under some faces of a part, and margin_px past each face's UV triangle unless protect
    (h, w bool) marks it as another face's, as kit.paint_faces finds them, collected in one go:
    {"P": points (mesh coordinates, kit-cm axes), "rows", "cols", "N", "T", "B": the normal-map frame of
    the texel's triangle (kit axes), "attr": vattr (one value per vertex) at the texel}."""
    me = obj.data
    uvl = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uvl)
    uvl = uvl.reshape(-1, 2)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    kco = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / kit.CM
    cn = np.empty(len(me.loops) * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    kcn = np.stack([cn[:, 0], cn[:, 2], -cn[:, 1]], 1)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    h, w = shape
    keys = ("P", "rows", "cols", "N", "T", "B", "attr")
    acc = {k: [] for k in keys}
    for p in me.polygons:
        if not faces_mask[p.index]:
            continue
        li = np.arange(p.loop_start, p.loop_start + p.loop_total)
        uvs = uvl[li] * [w, h]
        vids = lv[li]
        for k in range(1, len(li) - 1):
            tri = [0, k, k + 1]
            T = uvs[tri]
            X3 = kco[vids[tri]]
            x0, y0 = np.floor(T.min(0) - margin_px).astype(int)
            x1, y1 = np.ceil(T.max(0) + margin_px).astype(int)
            x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
            if x1 < x0 or y1 < y0:
                continue
            a, b, c = T
            den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(den) < 1e-9:
                continue
            X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
            l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
            l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
            l3 = 1 - l1 - l2
            edge = np.array([np.linalg.norm(b - c), np.linalg.norm(c - a), np.linalg.norm(a - b)])
            hts = abs(den) / np.maximum(edge, 1e-9)
            outside = np.maximum.reduce([-l1 * hts[0], -l2 * hts[1], -l3 * hts[2], np.zeros_like(l1)])
            m = outside <= margin_px
            if protect is not None:
                m &= (outside <= 0) | ~protect[y0:y1 + 1, x0:x1 + 1]
            ys, xs = np.nonzero(m)
            if not len(ys):
                continue
            L = np.stack([l1[ys, xs], l2[ys, xs], l3[ys, xs]], 1)
            L = np.clip(L, -0.5, 1.5)
            L /= L.sum(1, keepdims=True)
            Nf, Tf, Bf = _tri_frames(X3, np.array([[0, 1, 2]]), (T / [w, h])[None], kcn[li[tri]])
            n = len(ys)
            acc["P"].append(L @ X3)
            acc["rows"].append(ys + y0)
            acc["cols"].append(xs + x0)
            acc["N"].append(np.repeat(Nf, n, 0))
            acc["T"].append(np.repeat(Tf, n, 0))
            acc["B"].append(np.repeat(Bf, n, 0))
            if vattr is not None:
                acc["attr"].append(L @ np.asarray(vattr)[vids[tri]])
    out = {}
    for k in keys:
        if acc[k]:
            out[k] = np.concatenate(acc[k], 0)
    if "P" not in out:
        out = {"P": np.zeros((0, 3)), "rows": np.zeros(0, dtype=int), "cols": np.zeros(0, dtype=int)}
    return out


def _mat_images(mat):
    """{role: image} for one material: basecolor, metallic-roughness, normal."""
    out = {}
    for node in mat.node_tree.nodes:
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


def _hash3(ix, iy, iz, seed):
    n = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791) ^ (int(seed) * 2654435761)
    n = n & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = n ^ (n >> 16)
    return (n & 0xFFFFFF).astype(np.float64) / float(0xFFFFFF)


def _vnoise(P, seed):
    """Smooth value noise in 0..1 at points P (n, 3), one cell per unit."""
    i = np.floor(P).astype(np.int64)
    f = P - i
    u = f * f * (3.0 - 2.0 * f)
    acc = np.zeros(len(P))
    for dx in (0, 1):
        wx = u[:, 0] if dx else 1.0 - u[:, 0]
        for dy in (0, 1):
            wy = u[:, 1] if dy else 1.0 - u[:, 1]
            for dz in (0, 1):
                wz = u[:, 2] if dz else 1.0 - u[:, 2]
                acc += _hash3(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed) * wx * wy * wz
    return acc


def _fbm(P, seed, octaves=3):
    tot = np.zeros(len(P))
    s, a, norm = 1.0, 1.0, 0.0
    for o in range(octaves):
        tot += a * _vnoise(P * s + o * 17.31, seed + 31 * o)
        norm += a
        s *= 2.07
        a *= 0.5
    return tot / norm


# ------------------------------------------------------------------- the leaves' paint (AQ-21, DC-20)
def _leaf_material(kit, body, size):
    """The leaves' own small texture set and material: Tripo's atlas keeps the leaf paint in hundreds of
    scattered islands with no room left for new ones, so the laid-back patches get fresh UVs here, with a
    base colour, a normal map and a metal-roughness map like the wood round them."""
    tm = next((m for m in body.data.materials if m is not None and not m.get("kit_material")), None)
    imgs = {}
    for role, cs in (("bc", "sRGB"), ("nm", "Non-Color"), ("mr", "Non-Color")):
        im = bpy.data.images.new("champ-leaves" + ("" if role == "bc" else "-" + role), size, size, alpha=False)
        im.colorspace_settings.name = cs
        imgs[role] = im
    m = bpy.data.materials.new("champ-leaves")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = imgs["bc"]
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    tmr = nt.nodes.new("ShaderNodeTexImage")
    tmr.image = imgs["mr"]
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tmr.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    tnm = nt.nodes.new("ShaderNodeTexImage")
    tnm.image = imgs["nm"]
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.space = "TANGENT"
    nmap.uv_map = body.data.uv_layers.active.name
    nt.links.new(tnm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    rough = 0.6
    if tm is not None:
        for node in tm.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image is not None and any(
                    lk.to_node.type in ("SEPARATE_COLOR", "SEPRGB", "SEPARATE_RGB") for lk in node.outputs["Color"].links):
                rough = float(np.median(kit.image_array(node.image)[..., 1]))
        m.use_backface_culling = tm.use_backface_culling
    body.data.materials.append(m)
    return imgs, m, len(body.data.materials) - 1, rough


def _paint_leaves(kit, ctx, body, frames, cfg, src, maps, dec):
    """Paint the leaves' maps. Each patch is the body's own wood (its colour, normal map and roughness)
    taken from a clean stretch of the flank (the leaf's donor: offset_cm, and mirror_x for the right
    side), meeting Tripo's own paint at the patch's rim over rim_band_cm, with one clean cream sprig drawn
    in the patch's own plane; so no trace of the old carved leaf is left and the patch has the grain round
    it. Then round each patch the old leaf's cream that reached past it goes to chestnut in Tripo's atlas,
    and each champ.repair.clone stretch (the right flank's smeared streaks) is painted from clean wood."""
    me = body.data
    att = me.attributes.get("champ_leaf")
    if att is None or not frames:
        return
    tag = np.empty(len(me.polygons), dtype=np.int64)
    att.data.foreach_get("value", tag)
    lum_w = np.array([0.2126, 0.7152, 0.0722])
    size = dec["size"]
    out = {k: np.zeros((size, size, 4), dtype=np.float32) for k in ("bc", "nm", "mr")}
    for a in out.values():
        a[..., 3] = 1.0
    S_bc, S_nm, S_mr = maps["basecolor"], maps.get("normal"), maps.get("metallic-roughness")
    band = float(cfg.get("rim_band_cm", 1.0))
    band_n = float(cfg.get("rim_band_normal_cm", 0.35))
    soft = float(cfg.get("edge_soft_cm", 0.06))
    painted = []
    chest_all = []
    for i, (fr, lf) in enumerate(zip(frames, cfg["leaves"])):
        c, t1, t2, n = (np.array(fr[k], dtype=float) for k in ("centre", "t1", "t2", "n"))
        hand = 1.0 if np.dot(np.cross(t1, t2), n) >= 0 else -1.0
        dn = lf.get("donor") or {}
        Mx = np.array([-1.0 if dn.get("mirror_x") else 1.0, 1.0, 1.0])
        off = np.array(dn.get("offset_cm", [0.0, 0.0, 0.0]), dtype=float)
        rim = fr["rim"]
        g = np.linspace(-fr["half_cm"] * 0.9, fr["half_cm"] * 0.9, 40)
        GU, GV = np.meshgrid(g, g)
        P0 = c + GU.reshape(-1, 1) * t1 + GV.reshape(-1, 1) * t2
        S = _sample_source(src, S_bc, P0)
        L = S @ lum_w
        brown = S[(L > np.percentile(L, 15)) & (L < np.percentile(L, 55))]
        chest = np.median(brown, 0) if len(brown) else np.array([0.43, 0.22, 0.10])
        chest_all.append(chest)
        cream = np.array(cfg.get("leaf_color") or np.median(S[L >= np.percentile(L, 92)], 0))
        mirror = bool(lf.get("mirror", False))
        hgt = float(lf.get("sprig_cm", 5.6))
        soff = np.array(lf.get("sprig_offset_cm", [0.0, 0.0]), dtype=float)

        def colour(P, rows, cols, c=c, t1=t1, t2=t2, hand=hand, Mx=Mx, off=off, rim=rim, chest=chest,
                   cream=cream, mirror=mirror, hgt=hgt, soff=soff, ringed=bool(lf.get("ring"))):
            dr = _seg_dist(P, rim)
            if ringed:      # the ring outside paints the donor up to the rim: the patch is the donor's throughout
                w = np.ones((len(P), 1))
                wn = w
            else:
                w = _sst((dr - 0.1) / band)[:, None]        # 0 at the rim (Tripo's paint), 1 inside
                wn = _sst((dr - 0.05) / band_n)[:, None]    # the normal map's tilt: a narrower band
            io, uo = _src_hit(src, P)
            idn, udn = _src_hit(src, P * Mx + off)
            orig = _bilinear(S_bc, uo)[:, :3]
            k = np.clip((0.2 - np.linalg.norm(orig - chest[None, :], axis=1)) / 0.08, 0.0, 1.0)[:, None]
            orig = chest[None, :] + (orig - chest[None, :]) * k     # any old leaf paint at the rim: chestnut
            base = orig * (1 - w) + _bilinear(S_bc, udn)[:, :3] * w
            d = P - c
            sd = _sprig_sdf(kit, d @ t1 - soff[0], d @ t2 - soff[1], hgt, mirror)
            a = np.clip(0.5 - sd / soft, 0.0, 1.0)[:, None]
            rgb = base * (1 - a) + cream[None, :] * a
            res = {"bc": np.concatenate([rgb, np.ones((len(P), 1))], 1)}
            if S_nm is not None:
                no, go = _decode(src, S_nm, io, uo)
                nd, gd = _decode(src, S_nm, idn, udn)
                e = _encode(no, go, t1, hand) * (1 - wn) + _encode(nd * Mx, gd * Mx, t1, hand) * wn
                e /= np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-9)
                res["nm"] = np.concatenate([(e + 1.0) / 2.0, np.ones((len(P), 1))], 1)
            if S_mr is not None:
                mm = _bilinear(S_mr, uo)[:, :3] * (1 - w) + _bilinear(S_mr, udn)[:, :3] * w
                mm[:, 2] = 0.0
                res["mr"] = np.concatenate([mm, np.ones((len(P), 1))], 1)
            return res
        nt = kit.paint_faces(body, tag == i + 1, out, colour, margin_px=4.0)
        painted.append({"texels": nt, "chestnut": [round(float(x), 3) for x in chest],
                        "cream": [round(float(x), 3) for x in cream], "donor": dn})
    # round each patch, the old leaf's paint that reached past it (on faces that kept their shape and UVs):
    # cream texels there go to chestnut in Tripo's atlas
    atlas = kit.part_images(body)
    at = kit.image_array(atlas["basecolor"])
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
    painted.append({"ring_faces": int(ring.sum()), "ring_texels_cleaned": cleaned[0]})
    # the smeared stretches: Tripo's atlas there painted from clean wood
    arrays = {"basecolor": at}
    for role in ("normal", "metallic-roughness"):
        if role in atlas:
            arrays[role] = kit.image_array(atlas[role])
    for fr, lf in zip(frames, cfg["leaves"]):
        if lf.get("ring"):
            painted.append(_ring_clone(kit, ctx, body, src, maps, arrays, tag, mats, pc, fr, lf, parts))
    for rg in cfg.get("clone") or []:
        painted.append(_clone_region(kit, ctx, body, src, maps, arrays, tag, mats, pc, rg, parts))
    kit.store_image(atlas["basecolor"], at)
    for role in ("normal", "metallic-roughness"):
        if role in arrays and any("clone_texels" in p for p in painted):
            kit.store_image(atlas[role], arrays[role])
    # texels no face uses: the plain wood's values, so filtering at the islands' edges stays on the paint
    used = out["bc"][..., :3].sum(-1) > 0
    out["bc"][~used, :3] = chest
    out["nm"][~used, :3] = (0.5, 0.5, 1.0)
    out["mr"][~used, :3] = (1.0, dec["rough"], 0.0)
    for role, img in dec["images"].items():
        img.pixels.foreach_set(out[role].ravel())
        img.update()
        kit._repack_png(img)
    me.attributes.remove(att)
    ctx.meta.setdefault("champ_repair_paint", painted)
    kit.log("champ leaves repainted:", painted)


def _ring_clone(kit, ctx, body, src, maps, arrays, tag, mats, pc, fr, lf, parts):
    """A ring of Tripo's atlas round one leaf patch (champ.repair.leaves[i].ring: ring_cm), painted from the
    same donor as the patch (its offset and mirror), wholly at the patch's rim and fading out to Tripo's
    own paint ring_cm from it: where Tripo's old carved leaf left its outline in the normal map and paint
    just outside the patch, as on the right haunch. The patch itself is then the donor's right up to its
    rim (no band), so the two meet without a seam."""
    rg = lf["ring"]
    ring = float(rg.get("ring_cm", 0.8))
    dn = lf.get("donor") or {}
    Mx = np.array([-1.0 if dn.get("mirror_x") else 1.0, 1.0, 1.0])
    off = np.array(dn.get("offset_cm", [0.0, 0.0, 0.0]), dtype=float)
    rim = fr["rim"]
    near = _seg_dist(pc, rim) < ring + 1.5
    mask = near & (tag == 0) & (mats == 0)
    shape = arrays["basecolor"].shape[:2]
    protect = kit.uv_owner_mask(parts, shape, skip={body: mask})
    tx = _texels(kit, body, mask, shape, margin_px=2.0, protect=protect)
    P, rows, cols = tx["P"], tx["rows"], tx["cols"]
    if not len(P):
        return {"ring": lf["centre"], "ring_texels": 0}
    dr = _seg_dist(P, rim)
    w = _sst((ring - dr) / ring)[:, None]
    keep = w[:, 0] > 0
    P, rows, cols, w = P[keep], rows[keep], cols[keep], w[keep]
    idn, udn = _src_hit(src, P * Mx + off)
    A0 = {k: v[rows, cols].copy() for k, v in arrays.items()}
    arrays["basecolor"][rows, cols, :3] = A0["basecolor"][:, :3] * (1 - w) + _bilinear(maps["basecolor"], udn)[:, :3] * w
    if "normal" in arrays and maps.get("normal") is not None:
        nd, gd = _decode(src, maps["normal"], idn, udn)
        T_, B_, N_ = tx["T"][keep], tx["B"][keep], tx["N"][keep]
        hand = np.sign((np.cross(N_, T_) * B_).sum(1))
        hand[hand == 0] = 1.0
        e = _encode(nd * Mx, gd * Mx, T_, hand)
        t0 = A0["normal"][:, :3] * 2.0 - 1.0
        t0 /= np.maximum(np.linalg.norm(t0, axis=1, keepdims=True), 1e-9)
        e = t0 * (1 - w) + e * w
        e /= np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-9)
        arrays["normal"][rows, cols, :3] = (e + 1.0) / 2.0
    if "metallic-roughness" in arrays and maps.get("metallic-roughness") is not None:
        mm = A0["metallic-roughness"][:, :3] * (1 - w) + _bilinear(maps["metallic-roughness"], udn)[:, :3] * w
        mm[:, 2] = 0.0
        arrays["metallic-roughness"][rows, cols, :3] = mm
    return {"ring": lf["centre"], "ring_cm": ring, "ring_faces": int(mask.sum()), "clone_texels": int(len(P))}


def _clone_region(kit, ctx, body, src, maps, arrays, tag, mats, pc, rg, parts):
    """Paint one stretch of Tripo's atlas (rg: centre, radii, offset_cm, mirror_x) from clean wood at the
    mirrored and offset place: base colour, normal map (its tilt carried over in the world, as
    _encode does) and roughness, faded in over the stretch's outer fade (0.3) of its radii."""
    cen = np.array(rg["centre"], dtype=float)
    rad = np.array(rg["radii"], dtype=float)
    Mx = np.array([-1.0 if rg.get("mirror_x") else 1.0, 1.0, 1.0])
    off = np.array(rg.get("offset_cm", [0.0, 0.0, 0.0]), dtype=float)
    fade = float(rg.get("fade", 0.3))
    q = np.linalg.norm((pc - cen) / rad, axis=1)
    mask = (q <= 1.0) & (tag == 0) & (mats == 0)
    shape = arrays["basecolor"].shape[:2]
    protect = kit.uv_owner_mask(parts, shape, skip={body: mask})
    tx = _texels(kit, body, mask, shape, margin_px=2.0, protect=protect)
    P, rows, cols = tx["P"], tx["rows"], tx["cols"]
    if not len(P):
        return {"clone": rg.get("why", ""), "clone_texels": 0}
    w = _sst((1.0 - np.linalg.norm((P - cen) / rad, axis=1)) / fade)[:, None]
    idn, udn = _src_hit(src, P * Mx + off)
    A0 = {k: v[rows, cols].copy() for k, v in arrays.items()}
    bc = A0["basecolor"][:, :3] * (1 - w) + _bilinear(maps["basecolor"], udn)[:, :3] * w
    arrays["basecolor"][rows, cols, :3] = bc
    if "normal" in arrays and maps.get("normal") is not None:
        nd, gd = _decode(src, maps["normal"], idn, udn)
        hand = np.sign((np.cross(tx["N"], tx["T"]) * tx["B"]).sum(1))
        hand[hand == 0] = 1.0
        # the donor's tilt in the target's own frame, measured from the donor's surface
        e = _encode(nd * Mx, gd * Mx, tx["T"], hand)
        t0 = A0["normal"][:, :3] * 2.0 - 1.0
        t0 /= np.maximum(np.linalg.norm(t0, axis=1, keepdims=True), 1e-9)
        e = t0 * (1 - w) + e * w
        e /= np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-9)
        arrays["normal"][rows, cols, :3] = (e + 1.0) / 2.0
    if "metallic-roughness" in arrays and maps.get("metallic-roughness") is not None:
        mm = A0["metallic-roughness"][:, :3] * (1 - w) + _bilinear(maps["metallic-roughness"], udn)[:, :3] * w
        mm[:, 2] = 0.0
        arrays["metallic-roughness"][rows, cols, :3] = mm
    return {"clone": rg.get("why", ""), "clone_faces": int(mask.sum()), "clone_texels": int(len(P))}


# ------------------------------------------------------------------- the face's shape (DC-24, CH-1, CH-2)
def _face_shape(kit, ctx):
    """The face's carving: the crease Tripo left down the middle of the snout and muzzle (CH-2's dark
    smudge: a fold of 45-80 degrees between faces) smoothed out, and each nostril slot (DC-24, CH-1)
    filled and pressed again as a small shallow oval dimple (champ.face_shape)."""
    cfg = _champ(ctx, "face_shape")
    if not cfg:
        return
    from mathutils.bvhtree import BVHTree
    head = ctx.parts["head"]
    ed = kit.MeshEdit(head)
    bm = ed.bm
    out = {}
    out["nostrils"] = [_nostril_patch(kit, ctx, ed, nc) for nc in cfg.get("nostrils", [])]
    cr = cfg.get("crease")
    if cr:
        # the fold's vertices (both ends of every edge folded more than min_deg in the band, and their
        # neighbours) are smoothed with Taubin's two-step (lam, then mu < 0 back out), which takes the fold
        # out without shrinking the snout the way plain averaging does
        x0 = float(cr.get("x_cm", 0.0))
        y0, y1 = (float(v) for v in cr["y_cm"])
        zmin = float(cr.get("z_min_cm", 10.0))
        half = float(cr.get("half_width_cm", 0.6))
        min_deg = float(cr.get("min_deg", 20.0))
        lam = float(cr.get("lam", 0.5))
        mu = float(cr.get("mu", -0.53))
        bm.normal_update()
        seeds = set()
        for e in bm.edges:
            if len(e.link_faces) != 2:
                continue
            m = (e.verts[0].co + e.verts[1].co) / 2
            if abs(m.x - x0) < half and y0 <= m.y <= y1 and m.z > zmin and \
                    math.degrees(e.link_faces[0].normal.angle(e.link_faces[1].normal, 0.0)) > min_deg:
                seeds.update(e.verts)
        vs = set(seeds)
        for _ in range(int(cr.get("grow", 1))):
            vs |= {e.other_vert(v) for v in set(vs) for e in v.link_edges}
        vs = sorted((v for v in vs if not v.is_boundary and v.link_edges), key=lambda v: v.index)
        before = {v: v.co.copy() for v in vs}
        for _ in range(int(cr.get("rounds", 12))):
            for f_ in ((lam, mu) if mu else (lam,)):
                new = [sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges) for v in vs]
                for v, p in zip(vs, new):
                    v.co = v.co + (p - v.co) * f_
        ed.reshaded |= {f for v in vs for f in v.link_faces}
        mv = np.array([(v.co - before[v]).length for v in vs]) if vs else np.zeros(1)
        out["crease"] = {"seed_vertices": len(seeds), "smoothed": len(vs),
                         "moved_cm": [round(float(np.median(mv)), 3), round(float(mv.max()), 3)]}
    for line in ed.close():
        kit.log("champ face: " + line)
    ctx.meta["champ_face_shape"] = out
    kit.log("champ face shape:", json.dumps(out))



def _quad_rows(u, w):
    u, w = np.asarray(u, float), np.asarray(w, float)
    return np.stack([np.ones_like(u), u, w, u * u, u * w, w * w], -1)


def _quadric_fit(U, rounds=8, iso=False):
    """A height field h = c0 + c1 u + c2 w + c3 u^2 + c4 u w + c5 w^2 (iso: c3 = c5, c4 = 0, for few
    points) fitted to points U (n, 3: u, w, h) with Tukey's biweight, so carving nearby (a ledge, a
    groove) gets no say. Returns (coef (6), rms of the points kept, how many were kept)."""
    A = _quad_rows(U[:, 0], U[:, 1])
    if iso:
        A = np.stack([A[:, 0], A[:, 1], A[:, 2], A[:, 3] + A[:, 5]], 1)
    wt = np.ones(len(U))
    for _ in range(rounds):
        coef = np.linalg.lstsq(A * wt[:, None], U[:, 2] * wt, rcond=None)[0]
        res = A @ coef - U[:, 2]
        sc = 1.4826 * float(np.median(np.abs(res))) + 0.005
        t = res / (4.685 * sc)
        wt = np.where(np.abs(t) < 1.0, (1.0 - t * t) ** 2, 0.0)
    inl = wt > 0
    if iso:
        coef = np.array([coef[0], coef[1], coef[2], coef[3], 0.0, coef[3]])
    return coef, (float(np.sqrt(np.mean(res[inl] ** 2))) if inl.any() else float("nan")), int(inl.sum())


def _nostril_patch(kit, ctx, ed, nc):
    """One nostril slot (DC-24, CH-1). Tripo cut each nostril as a small square pocket, under 1 cm across
    and up to 0.9 cm deep, in a muzzle whose triangles are 0.5 to 1 cm long. The muzzle round the slot is
    fitted (an even-curved height field over the plane of its mean normal, Tukey-weighted so nearby carving
    gets no say) from its vertices ring_fit_cm from the nostril's spot; the slot is every vertex deeper
    than depth_cm under it, joined to those within seed_cm of the spot, and the faces round them, with any
    skin they enclose. Those faces are taken out and the hole is closed with a new patch on the muzzle's
    own surface: rings of corners from the hole's rim in to its middle, lifted onto a height field fitted
    to the rim and the ring of vertices round it, and met at the rim with no step (the rim's own offset
    from the fit fades out inwards as the square of the distance). The patch's UVs carry the rim's on
    across it where the rim lies in one UV island (else one texel); _face_paint then repaints the patch
    and the skin just round it from the muzzle nearby, with the dimple in the normal map, from the patch's
    outline in ctx.meta['champ_nostril_patches']."""
    from mathutils.bvhtree import BVHTree
    bm = ed.bm
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    tree = BVHTree.FromBMesh(bm)
    x, y = (float(v) for v in nc["xy_cm"])
    hit = tree.ray_cast(Vector((x, y, 60.0)), Vector((0.0, 0.0, -1.0)))
    if hit[0] is None:
        ctx.problems.error(f"champ face_shape: no muzzle under the nostril at {x}, {y}")
        return {"xy_cm": [x, y], "error": "no surface"}
    c0 = Vector(hit[0])
    nv = [v for v in bm.verts if 0.8 < (v.co - c0).length < 2.0 and v.normal.z > 0.2]
    n = sum((v.normal for v in nv), Vector()).normalized()
    e1 = Vector((0.0, 1.0, 0.0)).cross(n).normalized()
    e2 = n.cross(e1)

    def frame(P):
        d = P - c0
        return d.dot(e1), d.dot(e2), d.dot(n)

    def hq(coef, u, w):
        return float(np.array([1.0, u, w, u * u, u * w, w * w]) @ coef)
    r_in, r_out = (float(t) for t in nc.get("ring_fit_cm", [0.9, 1.6]))
    near_v = [v for v in bm.verts if (v.co - c0).length < r_out + 1.0]
    UV3 = {v: frame(v.co) for v in near_v}
    ring_v = [v for v in near_v if r_in < math.hypot(*UV3[v][:2]) < r_out and abs(UV3[v][2]) < 1.0]
    coef, rms0, kept0 = _quadric_fit(np.array([UV3[v] for v in ring_v]), iso=True)
    dmin = float(nc.get("depth_cm", 0.15))
    reach = float(nc.get("reach_cm", 1.0))
    dv = {v for v in near_v if math.hypot(*UV3[v][:2]) < reach and hq(coef, *UV3[v][:2]) - UV3[v][2] > dmin}
    seeds = [v for v in dv if math.hypot(*UV3[v][:2]) < float(nc.get("seed_cm", 0.8))]
    seen = set(seeds)
    todo = list(seeds)
    while todo:
        v = todo.pop()
        for e in v.link_edges:
            o_ = e.other_vert(v)
            if o_ in dv and o_ not in seen:
                seen.add(o_)
                todo.append(o_)
    region = {f for v in seen for f in v.link_faces}
    if not region:
        ctx.problems.warn(f"champ face_shape: no slot found at the nostril {x}, {y}")
        return {"xy_cm": [x, y], "fit_rms_cm": round(rms0, 3), "slot_faces": 0}
    # a rim corner still down in the slot takes the faces round it in too (once)
    bed = [e for f in region for e in f.edges if sum(1 for g in e.link_faces if g in region) == 1]
    low = {v for e in bed for v in e.verts if hq(coef, *frame(v.co)[:2]) - frame(v.co)[2] > 0.5 * dmin}
    grown = {f for v in low for f in v.link_faces} - region
    region |= grown
    # skin the slot encloses goes with it
    cen = sum((f.calc_center_median() for f in region), Vector()) / len(region)
    rr = max((f.calc_center_median() - cen).length for f in region)
    near_f = [f for f in bm.faces if (f.calc_center_median() - cen).length < rr + 1.0]
    rest = set(near_f) - region
    comp = {}
    ncomp = 0
    for f in rest:
        if f in comp:
            continue
        comp[f] = ncomp
        st = [f]
        while st:
            g = st.pop()
            for e in g.edges:
                for k in e.link_faces:
                    if k in rest and k not in comp:
                        comp[k] = ncomp
                        st.append(k)
        ncomp += 1
    outer = {comp[f] for f in rest if (f.calc_center_median() - cen).length > rr + 0.5}
    enclosed = [f for f in rest if comp[f] not in outer]
    region |= set(enclosed)
    mat = max({f.material_index for f in region}, key=lambda m: sum(1 for f in region if f.material_index == m))
    gone = len(region)
    bmesh.ops.delete(bm, geom=list(region), context="FACES_ONLY")
    ed._clean_loose()
    loops = [(vs, es) for vs, es in ed.boundary_loops(undirected=True)
             if (sum((v.co for v in vs), Vector()) / len(vs) - cen).length < rr + 0.5]
    if len(loops) != 1:
        ctx.problems.error(f"champ face_shape: the nostril at {x}, {y} left {len(loops)} open loops")
        return {"xy_cm": [x, y], "error": f"{len(loops)} loops"}
    vs, es = loops[0]
    nb = len(vs)
    # the surface the patch lies on: the rim and the ring of vertices round it
    rim = set(vs)
    r1 = {e.other_vert(v) for v in rim for e in v.link_edges} - rim
    loc = list(rim | r1)
    coef, rms, kept = _quadric_fit(np.array([frame(v.co) for v in loc]), iso=len(loc) < 16)
    lifted = 0
    UVW = []
    for v in vs:
        u, w, z = frame(v.co)
        r = z - hq(coef, u, w)
        if r < -0.03:            # a rim corner left down in the slot comes up onto the muzzle
            v.co += n * (-r)
            r = 0.0
            lifted += 1
        UVW.append((u, w, r))
    UVW = np.array(UVW)
    uvl = ed.uv
    ruv = []
    for i, v in enumerate(vs):
        f = es[i].link_faces[0]
        lp = next(l for l in f.loops if l.vert is v)
        ruv.append(tuple(lp[uvl].uv) if uvl is not None else (0.0, 0.0))
    ruv = np.array(ruv)
    Aff = np.stack([np.ones(nb), UVW[:, 0], UVW[:, 1]], 1)
    cuv = np.linalg.lstsq(Aff, ruv, rcond=None)[0]
    uv_err = float(np.abs(Aff @ cuv - ruv).max())
    uv_span = float(np.abs(ruv - ruv.mean(0)).max()) + 1e-9
    one_island = uv_err < 0.15 * uv_span
    Pu = UVW[:, :2]
    # the middle: the rim polygon's area centre
    ar = Pu[:, 0] * np.roll(Pu[:, 1], -1) - np.roll(Pu[:, 0], -1) * Pu[:, 1]
    A2 = float(ar.sum())
    if abs(A2) > 1e-9:
        cr = np.array([float(((Pu[:, 0] + np.roll(Pu[:, 0], -1)) * ar).sum()) / (3.0 * A2),
                       float(((Pu[:, 1] + np.roll(Pu[:, 1], -1)) * ar).sum()) / (3.0 * A2)])
    else:
        cr = Pu.mean(0)
    rbar = float(UVW[:, 2].mean())
    rad = float(np.linalg.norm(Pu - cr, axis=1).mean())
    K = max(1, int(round(rad / float(nc.get("ring_cm", 0.18)))))
    S_ = [1.0 - k / (K + 1.0) for k in range(K + 1)]          # S_[0] = 1 at the rim
    ring_uw = [[cr + S_[k] * (Pu[i] - cr) for i in range(nb)] for k in range(K + 1)]
    for _ in range(int(nc.get("relax", 0))):        # even out the inner rings in the plane; the rim holds
        for k in range(1, K + 1):
            for i in range(nb):
                nbr = [ring_uw[k - 1][i], ring_uw[k + 1][i] if k < K else cr,
                       ring_uw[k][(i - 1) % nb], ring_uw[k][(i + 1) % nb]]
                ring_uw[k][i] = 0.5 * ring_uw[k][i] + 0.5 * sum(nbr) / 4.0

    def lift(uw, r):
        u, w = float(uw[0]), float(uw[1])
        return c0 + e1 * u + e2 * w + n * (hq(coef, u, w) + r)
    V = [list(vs)]
    for k in range(1, K + 1):
        V.append([bm.verts.new(lift(ring_uw[k][i], rbar + (UVW[i, 2] - rbar) * S_[k] ** 2)) for i in range(nb)])
    vc = bm.verts.new(lift(cr, rbar))
    UVof = {v: ruv[i] for i, v in enumerate(vs)}
    for k in range(1, K + 1):
        for i in range(nb):
            UVof[V[k][i]] = (np.array([1.0, *ring_uw[k][i]]) @ cuv) if one_island else ruv[0]
    UVof[vc] = (np.array([1.0, *cr]) @ cuv) if one_island else ruv[0]
    if not one_island:
        UVof.update({v: ruv[0] for v in vs})
    new = []

    def tri(a_, b_, c_):
        try:
            new.append(bm.faces.new((a_, b_, c_)))
        except ValueError:
            pass
    for k in range(K):
        A_, B_ = V[k], V[k + 1]
        for i in range(nb):
            j = (i + 1) % nb
            if (A_[i].co - B_[j].co).length < (A_[j].co - B_[i].co).length:
                tri(A_[i], A_[j], B_[j])
                tri(A_[i], B_[j], B_[i])
            else:
                tri(A_[i], A_[j], B_[i])
                tri(A_[j], B_[j], B_[i])
    for i in range(nb):
        tri(V[K][i], V[K][(i + 1) % nb], vc)
    bm.normal_update()
    flip = [f for f in new if f.normal.dot(n) < 0]
    if flip:
        bmesh.ops.reverse_faces(bm, faces=flip)
    bm.normal_update()
    # corner normals: the fitted surface's own, on the patch and at the rim's corners of the faces round it
    # (their other corners keep theirs), so the shading runs on across the rim with no kink
    def nrm(P):
        u, w, _ = frame(P)
        du = coef[1] + 2.0 * coef[3] * u + coef[4] * w
        dw = coef[2] + coef[4] * u + 2.0 * coef[5] * w
        return (n - e1 * float(du) - e2 * float(dw)).normalized()
    patch_v = set(vs) | {v for f in new for v in f.verts}
    for f in new:
        f.material_index = mat
        f.smooth = True
        for lp in f.loops:
            if uvl is not None:
                lp[uvl].uv = tuple(float(t) for t in UVof[lp.vert])
            lp[ed.cn] = nrm(lp.vert.co)
    ring1 = {g for v in vs for g in v.link_faces} - set(new)
    for g in ring1:
        for lp in g.loops:
            if lp.vert in patch_v:
                lp[ed.cn] = nrm(lp.vert.co)
    ed.own_normals |= set(new) | ring1
    ed.reshaded -= set(new) | ring1
    folded = sum(1 for f in new if f.normal.dot(n) < 0.3)
    ctx.meta.setdefault("champ_nostril_patches", []).append(
        {"xy_cm": [x, y], "c": list(c0), "e1": list(e1), "e2": list(e2), "n": list(n),
         "rim_uw": [[float(t) for t in Pu[i]] for i in range(nb)], "middle": list(vc.co)})
    return {"xy_cm": [x, y], "centre": [round(t, 2) for t in c0], "normal": [round(t, 2) for t in n],
            "ring_fit_rms_cm": round(rms0, 3), "ring_fit_points": [kept0, len(ring_v)],
            "local_fit_rms_cm": round(rms, 3), "local_fit_points": [kept, len(loc)],
            "slot_vertices": len(seen), "slot_faces": gone, "grown": len(grown), "enclosed": len(enclosed),
            "rim_vertices": nb, "rim_lifted": lifted, "rings": K, "new_faces": len(new), "folded": folded,
            "hole_cm": [round(float(np.ptp(Pu[:, 0])), 2), round(float(np.ptp(Pu[:, 1])), 2)],
            "uv_one_island": bool(one_island), "uv_fit_err": round(uv_err / uv_span, 3)}

def _fold_deg(e, f1, f2):
    """How far two faces on an edge are folded from lying flat across it (degrees, 0 = flat), whatever their
    winding: the angle between the half-planes from the edge to each face's centre, taken from 180."""
    p, q = e.verts[0].co, e.verts[1].co
    d = q - p
    if d.length == 0:
        return 0.0
    d = d.normalized()

    def side(f):
        c = f.calc_center_median() - p
        return c - d * c.dot(d)
    return math.degrees(math.pi - side(f1).angle(side(f2), math.pi))


def _sheet(f, max_faces):
    """The faces joined to f through edges with exactly two faces (in a set order), or None if that runs past
    max_faces faces or meets an open edge."""
    out, seen, i = [f], {f}, 0
    while i < len(out):
        g = out[i]
        i += 1
        for e in g.edges:
            lf = list(e.link_faces)
            if len(lf) == 1:
                return None
            if len(lf) != 2:
                continue
            h = lf[0] if lf[1] is g else lf[1]
            if h not in seen:
                seen.add(h)
                out.append(h)
                if len(out) > max_faces:
                    return None
    return out


def _drop_doubled(bm, max_faces):
    """Doubled patches (a quad laid twice, once on each diagonal): a few faces joined only through edges with
    two faces and bounded all round, by three or more edges, by edges with three or more faces. Of the patches
    on the same edges, the one whose going leaves no edge with fewer than two faces, the fewest edges still
    with three or more and the flattest surface across its rim goes; again until none is left. (A closed
    pocket that meets the skin along one or two edges is left for _split_fans: it is part of what shows.)
    Returns [[faces, worst fold left (deg), where (kit cm)]]."""
    done = []
    for _ in range(32):
        bm.faces.index_update()
        bm.edges.index_update()
        multi = sorted((e for e in bm.edges if len(e.link_faces) > 2), key=lambda e: e.index)
        if not multi:
            break
        best, tried = None, set()
        for e in multi:
            for f in sorted(e.link_faces, key=lambda f: f.index):
                if f in tried:
                    continue
                sh = _sheet(f, max_faces)
                if sh is None:
                    continue
                tried.update(sh)
                ss = set(sh)
                rim = list(dict.fromkeys(ge for g in sh for ge in g.edges if any(h not in ss for h in ge.link_faces)))
                left = [[h for h in ge.link_faces if h not in ss] for ge in rim]
                if len(rim) < 3 or any(len(lf) < 2 for lf in left):
                    continue
                still = sum(1 for lf in left if len(lf) > 2)
                fold = max((_fold_deg(ge, lf[0], lf[1]) for ge, lf in zip(rim, left) if len(lf) == 2), default=0.0)
                key = (still, round(fold, 6), min(g.index for g in sh))
                if best is None or key < best[0]:
                    best = (key, sh)
        if best is None:
            break
        at = sum((g.calc_center_median() for g in best[1]), Vector()) / len(best[1])
        done.append([len(best[1]), round(best[0][1], 1), [round(t, 1) for t in at]])
        bmesh.ops.delete(bm, geom=best[1], context="FACES_ONLY")
    return done


def _split_fans(bm, offset_cm):
    """Edges with an even number of faces over two, where sheets touch along them: the faces round the edge's
    first end (by index) are grouped into fans through that end's other edges, and where every fan holds
    exactly two of the edge's faces, each fan after the first gets its own copy of that end, offset_cm into
    the fan (past MeshEdit's weld and the kit's sides check's, so neither joins them again), its faces rebuilt
    on the copy with their corners' UVs and normals. The edge and each copy then carry two faces. Returns
    [{faces, fans, folds_deg (each fan's fold across the edge), at (kit cm)}]."""
    out = []
    for _ in range(32):
        bm.verts.index_update()
        bm.edges.index_update()
        bm.faces.index_update()
        multi = sorted((e for e in bm.edges if len(e.link_faces) > 2 and len(e.link_faces) % 2 == 0),
                       key=lambda e: e.index)
        did = False
        for e in multi:
            v = min(e.verts, key=lambda x: x.index)
            fs = sorted(v.link_faces, key=lambda f: f.index)
            parent = {f: f for f in fs}

            def find(x):
                while parent[x] is not x:
                    parent[x] = parent[parent[x]]
                    x = parent[x]
                return x
            for ge in sorted(v.link_edges, key=lambda x: x.index):
                if ge is e:
                    continue
                lf = sorted(ge.link_faces, key=lambda f: f.index)
                for h in lf[1:]:
                    a, b = find(lf[0]), find(h)
                    if a is not b:
                        parent[b] = a
            fans = {}
            for f in fs:
                fans.setdefault(find(f), []).append(f)
            groups = sorted(fans.values(), key=lambda g: g[0].index)
            ef = set(e.link_faces)
            if len(groups) < 2 or any(sum(1 for f in g if f in ef) != 2 for g in groups):
                continue
            folds = []
            for g in groups:
                two = [f for f in g if f in ef]
                folds.append(round(_fold_deg(e, two[0], two[1]), 1))
            old = []
            for g in groups[1:]:
                into = sum((f.calc_center_median() - v.co for f in g), Vector())
                nv = bm.verts.new(v.co + (into.normalized() * offset_cm if into.length > 0 else Vector()), v)
                for f in g:
                    f2 = bm.faces.new([nv if x is v else x for x in f.verts], f)
                    for l2, l1 in zip(f2.loops, f.loops):
                        l2.copy_from(l1)
                    f2.material_index = f.material_index
                    f2.smooth = f.smooth
                    old.append(f)
            bmesh.ops.delete(bm, geom=old, context="FACES_ONLY")
            out.append({"faces": len(ef), "fans": len(groups), "folds_deg": folds,
                        "at": [round(t, 1) for t in (e.verts[0].co + e.verts[1].co) / 2]})
            did = True
            break           # the mesh changed: look again
        if not did:
            break
    return out


def _twist_loop(bm):
    """The shortest loop of faces (across edges with two faces) along which the winding comes back turned over,
    or None if the part can be wound one consistent way (found in the winding's double cover, from each face
    on an edge where a plain spread from the first face disagrees with itself)."""
    from collections import deque
    bm.faces.index_update()
    faces = sorted(bm.faces, key=lambda f: f.index)

    def nbrs(f):
        for lp in f.loops:
            if len(lp.edge.link_faces) != 2:
                continue
            lp2 = next(l2 for l2 in lp.edge.link_loops if l2 is not lp)
            yield lp2.face, lp2.vert is lp.vert          # True: both run the edge the same way
    state, seeds = {}, []
    for f0 in faces:
        if f0 in state:
            continue
        state[f0] = 1
        q = deque([f0])
        while q:
            f = q.popleft()
            for g, same in nbrs(f):
                want = -state[f] if same else state[f]
                if g not in state:
                    state[g] = want
                    q.append(g)
                elif state[g] != want:
                    seeds += [f, g]
    best = None
    for s0 in sorted(set(seeds), key=lambda f: f.index):
        prev = {(s0, 1): None}
        q = deque([(s0, 1)])
        hit = None
        while q and hit is None:
            f, sg = q.popleft()
            for g, same in nbrs(f):
                n2 = (g, -sg if same else sg)
                if n2 not in prev:
                    prev[n2] = (f, sg)
                    if n2 == (s0, -1):
                        hit = n2
                        break
                    q.append(n2)
        if hit is None:
            continue
        path, x = [], hit
        while x is not None:
            path.append(x[0])
            x = prev[x]
        if best is None or len(path) < len(best):
            best = path
    return best


def _untwist(ed, rings, fill_cm, rounds=4):
    """Where the skin turns over through itself (a knot of slivers that no winding can pair up: Tripo's crumpled
    shard under the left front leaf, AQ-26), the shortest loop of faces along which the winding turns over and
    rings rings of faces round it are cut out, and the hole is filled (the kit's fill_holes; its faces carry
    the leaf patch's UVs where the hole lies in one island). A cut whose rim would be more than fill_cm round
    is not made (the hole would stay open): it is logged and left. Again until the part can be wound one way,
    at most rounds times. Returns [{loop_faces, faces_cut, rim_cm, at (kit cm), holes_filled}]."""
    out = []
    for _ in range(rounds):
        loop = _twist_loop(ed.bm)
        if not loop:
            break
        cut = list(dict.fromkeys(loop))
        n_loop = len(cut)
        for _ in range(rings):
            cut = list(dict.fromkeys(cut + [g for f in cut for v in f.verts
                                            for g in sorted(v.link_faces, key=lambda x: x.index)]))
        cs = set(cut)
        rim = sum(e.calc_length() for e in dict.fromkeys(e for f in cut for e in f.edges)
                  if sum(1 for g in e.link_faces if g not in cs) == 1 or len(e.link_faces) == 1)
        at = sum((f.calc_center_median() for f in cut), Vector()) / len(cut)
        rec = {"loop_faces": n_loop, "faces_cut": len(cut), "rim_cm": round(rim, 2), "at": [round(t, 2) for t in at]}
        if rim > fill_cm:
            rec["holes_filled"] = "not cut: the rim is over fill_cm"
            out.append(rec)
            break
        bmesh.ops.delete(ed.bm, geom=cut, context="FACES_ONLY")
        ed._clean_loose()
        ed.split_bowties()
        before = set(ed.bm.faces)
        rec["holes_filled"] = ed.fill_holes(centre=at, radius=fill_cm, max_perimeter_cm=fill_cm)
        new = [f for f in ed.bm.faces if f not in before]
        if new:
            rec["new_faces"] = len(new)
            rec["uv_fit_err"] = _affine_uvs(ed, new)
            ed.reshaded.update(new)       # close() gives their corners the normals of the skin round them
        out.append(rec)
    return out


def _affine_uvs(ed, faces):
    """New faces filling a hole take the material most of the faces round them have, and the UVs those faces
    map the surface with where that map is affine in position (the leaf patches' planar layout in their own
    texture): uv = A p + b, fitted by least squares to the corners of the faces that share a vertex with them
    and have that material. (The kit's fill gives a patch one texel when its corners' UVs spread wider than
    Tripo's atlas would; on a leaf's texture that made a degenerate patch whose bake came out near black.)
    Returns the fit's largest error at those corners (UV units)."""
    fs = set(faces)
    near = list(dict.fromkeys(g for f in faces for v in f.verts
                              for g in sorted(v.link_faces, key=lambda x: x.index) if g not in fs))
    if not near or ed.uv is None:
        return None
    counts = {}
    for g in near:
        counts[g.material_index] = counts.get(g.material_index, 0) + 1
    mat = max(sorted(counts), key=lambda k: counts[k])
    ref = [g for g in near if g.material_index == mat]
    P = np.array([tuple(lp.vert.co) for g in ref for lp in g.loops])
    U = np.array([tuple(lp[ed.uv].uv) for g in ref for lp in g.loops])
    X = np.hstack([P, np.ones((len(P), 1))])
    coef = np.linalg.lstsq(X, U, rcond=None)[0]
    for f in faces:
        f.material_index = mat
        for lp in f.loops:
            uv = np.array([*lp.vert.co, 1.0]) @ coef
            lp[ed.uv].uv = (float(uv[0]), float(uv[1]))
    return round(float(np.abs(X @ coef - U).max()), 5)


def _drop_spikes(kit, ctx):
    """The tooling step's openings (AQ-20): faces left hanging by two open edges (the head's two slits
    where the old mane met the back of the head, the body's crack below the front-left leaf) are dropped,
    and the small loops that leaves are filled. First the edges with three or more faces (AQ-26: Tripo's
    doubled quad at the back of the right hind leg, a closed pocket touching the skin along the front of
    that leg, a speck where the right front leaf's patch met the skin) are undone (_drop_doubled, then _split_fans;
    anything still left once the hanging faces are gone loses its smallest faces, as the kit's drop_fins
    does), so the part is closed, and where the skin turns over through itself it is cut out and filled
    (_untwist), so _wind_closed can wind it one way."""
    out = {}
    rp = _champ(ctx, "repair") or {}
    for name in ("head", "body"):
        o = ctx.parts.get(name)
        if o is None:
            continue
        ed = kit.MeshEdit(o)
        doubled = _drop_doubled(ed.bm, int(rp.get("doubled_max_faces", 8)))
        ed._clean_loose()
        fans = _split_fans(ed.bm, float(rp.get("fan_offset_cm", 0.001)))
        ed._clean_loose()

        def hanging():
            n = 0
            for _ in range(4):
                sp = [f for f in ed.bm.faces if sum(1 for e in f.edges if len(e.link_faces) == 1) >= 2]
                if not sp:
                    break
                bmesh.ops.delete(ed.bm, geom=sp, context="FACES_ONLY")
                ed._clean_loose()
                n += len(sp)
            return n
        gone = hanging()
        rest = [f for e in ed.bm.edges if len(e.link_faces) > 2 for f in e.link_faces]
        fins = ed.drop_fins(list(dict.fromkeys(rest))) if rest else 0
        if fins:
            gone += hanging()
        twists = _untwist(ed, int(rp.get("untwist_rings", 1)), float(rp.get("untwist_fill_cm", 8.0)))
        filled = ed.fill_holes(max_perimeter_cm=float(rp.get("spike_fill_cm", 3.0)))
        left = [[round(sum(e.calc_length() for e in es), 2),
                 [round(t, 2) for t in sum((v.co for v in vs), Vector()) / len(vs)]]
                for vs, es in ed.boundary_loops(undirected=True)]
        multi = [[len(e.link_faces), [round(t, 2) for t in (e.verts[0].co + e.verts[1].co) / 2]]
                 for e in ed.bm.edges if len(e.link_faces) > 2]
        for line in ed.close():
            kit.log(f"champ {name}: " + line)
        out[name] = {"doubled_patches_dropped": doubled, "fans_split": fans, "fins_dropped": fins, "untwisted": twists,
                     "hanging_faces_dropped": gone, "holes_filled": filled, "open_loops_left": left[:12],
                     "open_loops_count": len(left), "edges_with_3_plus_faces_left": multi[:12]}
    ctx.meta["champ_spikes"] = out
    kit.log("champ spikes:", json.dumps(out))


# --------------------------------------------------------------- the face's paint, grain and wear (CH-1/2)
def _poly_weight(X, Q, fade):
    """Weight 1 inside the 2-D polygon Q (m, 2) and fading (smootherstep) to 0 at fade outside it, at points
    X (n, 2)."""
    inside = np.zeros(len(X), dtype=bool)
    dist = np.full(len(X), np.inf)
    m = len(Q)
    for i in range(m):
        a, b = Q[i], Q[(i + 1) % m]
        cond = (a[1] > X[:, 1]) != (b[1] > X[:, 1])
        xs = a[0] + (X[:, 1] - a[1]) * (b[0] - a[0]) / ((b[1] - a[1]) if b[1] != a[1] else 1e-12)
        inside ^= cond & (X[:, 0] < xs)
        ab = b - a
        t = np.clip(((X - a) @ ab) / max(float(ab @ ab), 1e-12), 0.0, 1.0)
        dist = np.minimum(dist, np.linalg.norm(X - (a + t[:, None] * ab), axis=1))
    return np.where(inside, 1.0, 1.0 - _sst(dist / fade))


def _face_paint(kit, ctx):
    """The muzzle's paint under the new face (CH-1, DC-24). Each zone (champ.face_paint.zones) is painted
    from the muzzle a little way off (clone_cm, along the muzzle's own grain lines): its base colour,
    roughness and normal map's relief, so the grain runs on. A zone is either an oval (xy_cm, radii_cm:
    the old mouth's two dashes) or, with 'patch', the outline of the nostril patch _face_shape made there
    (ctx.meta['champ_nostril_patches']), fading over fade_cm outside it. Zones without a dimple go first,
    so the nostrils' paint never comes from an old dash. A zone's dimple (a shallow oval bowl, dimple:
    radii_cm across and up the muzzle, depth_cm) goes into the normal map at the patch's middle (or the
    zone's spot), so the nostrils are shallow dimples in the muzzle's own colour."""
    cfg = _champ(ctx, "face_paint")
    if not cfg:
        return
    head = ctx.parts["head"]
    me = head.data
    mat = next(m for m in me.materials if m is not None and m.name == f"{ctx.slug}-head")
    mi = list(me.materials).index(mat)
    imgs = _mat_images(mat)
    bc = kit.image_array(imgs["basecolor"])
    nm = kit.image_array(imgs["normal"]) if "normal" in imgs else None
    mr = kit.image_array(imgs["metallic-roughness"]) if "metallic-roughness" in imgs else None
    zones = sorted(cfg["zones"], key=lambda z: 2 if z.get("dimple") else (1 if z.get("inpaint") else 0))
    patches = ctx.meta.get("champ_nostril_patches", [])
    src = _source_surface(kit, head, world=True)
    keep = np.isin(src["poly"], np.nonzero(np.array([p.material_index == mi for p in me.polygons]))[0])
    from mathutils.bvhtree import BVHTree
    src["tris"], src["tuv"] = src["tris"][keep], src["tuv"][keep]
    for k in ("poly", "N", "T", "B"):
        src[k] = src[k][keep]
    src["tree"] = BVHTree.FromPolygons([tuple(v) for v in src["co"]], [tuple(int(i) for i in t) for t in src["tris"]])
    pcw = _world_kit(kit, head, np.array([[p.center[0], p.center[2], -p.center[1]] for p in me.polygons]) / kit.CM)
    ofmat = np.array([p.material_index == mi for p in me.polygons])
    # each zone's frame and footprint
    Z = []
    for z in zones:
        fade = float(z.get("fade_cm", 0.3))
        pz = None
        if z.get("patch"):
            pz = min(patches, key=lambda q: math.dist(q["xy_cm"], z["xy_cm"]), default=None)
            if pz is None or math.dist(pz["xy_cm"], z["xy_cm"]) > 0.5:
                ctx.problems.error(f"champ face_paint: no nostril patch at {z['xy_cm']}")
                continue
            c, e1, e2, n = (np.array(pz[k], dtype=float) for k in ("c", "e1", "e2", "n"))
            Q = np.array(pz["rim_uw"], dtype=float)
            reach = float(np.linalg.norm(Q, axis=1).max()) + fade + 0.4
            d = pcw - c
            foot = (np.hypot(d @ e1, d @ e2) < reach) & (np.abs(d @ n) < 1.0)
            mid = np.array(pz.get("middle", c), dtype=float)
        elif z.get("at_cm") is not None:
            cc_ = np.array(z["at_cm"], dtype=float)
            foot = np.linalg.norm(pcw - cc_, axis=1) < float(z["radius_cm"]) + fade + 0.5
            c = e1 = e2 = n = Q = None
            mid = None
        elif z.get("along"):
            tree_ = _bvh_of(kit, ctx.parts[z["along"]])
            foot = _dist_to(tree_, pcw) < float(z["radius_cm"]) + fade + 0.5
            c = e1 = e2 = n = Q = None
            mid = None
        else:
            cx, cy = z["xy_cm"]
            rx, ry = z["radii_cm"]
            foot = ((((pcw[:, 0] - cx) / rx) ** 2 + ((pcw[:, 1] - cy) / ry) ** 2) < 2.2 ** 2) & \
                (pcw[:, 2] > float(z.get("z_min_cm", 12.0)))
            c = e1 = e2 = n = Q = None
            mid = None
        Z.append((z, fade, foot & ofmat, (c, e1, e2, n, Q), mid))
    mask = np.zeros(len(me.polygons), dtype=bool)
    for _, _, foot, _, _ in Z:
        mask |= foot
    tx = _texels(kit, head, mask, bc.shape[:2], margin_px=2.0)
    W = _world_kit(kit, head, tx["P"])
    R3 = np.array(head.matrix_world)[:3, :3]

    def rot(V):        # directions, mesh kit axes -> world kit axes
        L = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1) @ R3.T
        return np.stack([L[:, 0], L[:, 2], -L[:, 1]], 1)
    Tw, Bw, Nw = rot(tx["T"]), rot(tx["B"]), rot(tx["N"])
    hand = np.sign((np.cross(Nw, Tw) * Bw).sum(1))
    hand[hand == 0] = 1.0
    Nw /= np.maximum(np.linalg.norm(Nw, axis=1, keepdims=True), 1e-9)
    painted = 0
    coat = (_champ(ctx, "wear") or {}).get("coat", "#6F381A")
    for z, fade, foot, (c, e1, e2, n, Q), mid in Z:
        if z.get("inpaint"):
            dz = (_dist_to(_bvh_of(kit, ctx.parts[z["along"]]), W) if z.get("along")
                  else np.linalg.norm(W - np.array(z["at_cm"], dtype=float), axis=1))
            painted += _inpaint_dark(z, fade, dz, tx, bc, mr, nm, z["inpaint"].get("coat", coat))
            continue
        if Q is not None:
            d = W - c
            wz = _poly_weight(np.stack([d @ e1, d @ e2], 1), Q, fade) * (np.abs(d @ n) < 1.0)
        else:
            cx, cy = z["xy_cm"]
            rx, ry = z["radii_cm"]
            r = np.sqrt(((W[:, 0] - cx) / rx) ** 2 + ((W[:, 1] - cy) / ry) ** 2)
            wz = _sst((1.2 - r) / 0.45) * (W[:, 2] > float(z.get("z_min_cm", 12.0)))
        sel = wz > 1e-4
        rows, cols = tx["rows"][sel], tx["cols"][sel]
        w = wz[sel][:, None]
        idn, udn = _src_hit(src, W[sel] + np.array(z.get("clone_cm", [0.0, -1.0, 0.0]), dtype=float))
        bc0 = bc.copy()
        bc[rows, cols, :3] = bc0[rows, cols, :3] * (1 - w) + _bilinear(bc0, udn)[:, :3] * w
        if mr is not None:
            mr0 = mr.copy()
            mr[rows, cols, :3] = mr0[rows, cols, :3] * (1 - w) + _bilinear(mr0, udn)[:, :3] * w
            mr[rows, cols, 2] = 0.0
        if nm is not None:
            nm0 = nm.copy()
            nd, gd = _decode(src, nm0, idn, udn)
            t_src = _encode(nd, gd, Tw[sel], hand[sel])
            t = nm0[rows, cols, :3] * 2.0 - 1.0
            t = t * (1 - w) + t_src * w
            dm = z.get("dimple")
            if dm:
                if mid is None:
                    hit = src["tree"].ray_cast(Vector((z["xy_cm"][0], z["xy_cm"][1], 60.0)), Vector((0.0, 0.0, -1.0)))
                    mid = np.array(hit[0]) if hit[0] is not None else None
                if mid is not None:
                    hit = src["tree"].find_nearest(Vector(mid))
                    m0, n0 = np.array(hit[0]), np.array(hit[1]) / max(np.linalg.norm(hit[1]), 1e-9)
                    a1 = np.cross([0.0, 1.0, 0.0], n0)
                    a1 /= np.linalg.norm(a1)
                    a2 = np.cross(n0, a1)
                    ra, rb = (float(q) for q in dm["radii_cm"])
                    dep = float(dm["depth_cm"])
                    dd = W[sel] - m0
                    u, v_ = dd @ a1, dd @ a2
                    q = (u / ra) ** 2 + (v_ / rb) ** 2
                    ins = (q < 1.0) & (np.abs(dd @ n0) < 0.6)
                    gu = np.where(ins, 4.0 * dep * (1.0 - q) * u / ra ** 2, 0.0)
                    gv = np.where(ins, 4.0 * dep * (1.0 - q) * v_ / rb ** 2, 0.0)
                    grad = gu[:, None] * a1[None, :] + gv[:, None] * a2[None, :]
                    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
                    t[:, 0] -= (grad * Tw[sel]).sum(1)
                    t[:, 1] -= (grad * Bw[sel]).sum(1)
            t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
            nm[rows, cols, :3] = (t + 1.0) / 2.0
        painted += int(sel.sum())
    kit.store_image(imgs["basecolor"], bc)
    if nm is not None:
        kit.store_image(imgs["normal"], nm)
    if mr is not None:
        kit.store_image(imgs["metallic-roughness"], mr)
    kit.log(f"champ face paint: {painted} texels of the head's texture repainted in {len(Z)} zones")


def _dist_to(tree, P):
    """Each point's distance to a BVH's surface (cm; 1e9 where it finds none)."""
    out = np.full(len(P), 1e9)
    for i, p in enumerate(P):
        hit = tree.find_nearest(Vector(p))
        if hit[0] is not None:
            out[i] = hit[3]
    return out


def _inpaint_dark(z, fade, d, tx, bc, mr, nm, coat_hex):
    """An old mark's dark paint near a spot or a part (zone at_cm or along, within radius_cm, fading out
    over fade_cm; d: each texel's distance to it): the texels there darker than inpaint.dark times the
    lightness of the coat (coat_hex, the chestnut paint), grown by inpaint.grow_px texels, are filled from
    the texels round them (ring by ring from their neighbours in the texture, within the faces near the
    spot, then smoothed a little), in the base colour, the roughness and the normal map; nothing else there
    changes, so the paint's own edges stay where they are. Returns the texels filled."""
    r = float(z["radius_cm"])
    cfg = z["inpaint"]
    near = np.nonzero(d < r + fade + 0.3)[0]
    if not len(near):
        return 0
    h, w = bc.shape[:2]
    key = tx["rows"][near].astype(np.int64) * w + tx["cols"][near]
    _, first = np.unique(key, return_index=True)
    near = near[np.sort(first)]
    rows, cols, dd = tx["rows"][near], tx["cols"][near], d[near]
    ix = np.full((h, w), -1, dtype=np.int64)
    ix[rows, cols] = np.arange(len(rows))
    offs = ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1))
    nb = np.full((len(rows), 8), -1, dtype=np.int64)
    for k, (dr, dc) in enumerate(offs):
        rr, cq = rows + dr, cols + dc
        ok = (rr >= 0) & (rr < h) & (cq >= 0) & (cq < w)
        nb[ok, k] = ix[rr[ok], cq[ok]]
    luma = np.array([0.299, 0.587, 0.114])
    ref = float(np.array([int(coat_hex.lstrip("#")[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]) @ luma)
    wz = _sst((r + fade - dd) / max(fade, 1e-6))
    m = (bc[rows, cols, :3] @ luma < float(cfg.get("dark", 0.75)) * ref) & (wz > 1e-3)
    for _ in range(int(cfg.get("grow_px", 1))):
        g = m.copy()
        for k in range(8):
            j = nb[:, k]
            ok = j >= 0
            g[ok] |= m[j[ok]]
        m = g & (wz > 1e-3)
    if not m.any():
        return 0

    def fill(vals):
        vals = vals.copy()
        known = ~m
        for _ in range(96):
            todo = m & ~known
            if not todo.any():
                break
            acc = np.zeros_like(vals)
            cnt = np.zeros(len(vals))
            for k in range(4):
                j = nb[:, k]
                ok = j >= 0
                ok[ok] = known[j[ok]]
                acc[ok] += vals[j[ok]]
                cnt[ok] += 1
            new = todo & (cnt > 0)
            vals[new] = acc[new] / cnt[new][:, None]
            known |= new
        for _ in range(int(cfg.get("smooth_rounds", 3))):
            acc = np.zeros_like(vals)
            cnt = np.zeros(len(vals))
            for k in range(8):
                j = nb[:, k]
                ok = j >= 0
                acc[ok] += vals[j[ok]]
                cnt[ok] += 1
            sm = m & (cnt > 0)
            vals[sm] = acc[sm] / cnt[sm][:, None]
        return vals
    rm, cm = rows[m], cols[m]
    wv = wz[m][:, None]
    bc[rm, cm, :3] = bc[rm, cm, :3] * (1 - wv) + fill(bc[rows, cols, :3])[m] * wv
    if mr is not None:
        mr[rm, cm, :3] = mr[rm, cm, :3] * (1 - wv) + fill(mr[rows, cols, :3])[m] * wv
        mr[rm, cm, 2] = 0.0
    if nm is not None:
        t = nm[rows, cols, :3] * 2.0 - 1.0
        tf = fill(t)[m]
        tb = t[m] * (1 - wv) + tf * wv
        tb /= np.maximum(np.linalg.norm(tb, axis=1, keepdims=True), 1e-9)
        nm[rm, cm, :3] = (tb + 1.0) / 2.0
    return int(m.sum())


def _convexity(kit, obj):
    """Per vertex of a part: how sharply its surface bends outward there (1/cm, about 1/radius; negative
    in hollows), smoothed over its neighbours twice."""
    me = obj.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3) / kit.CM
    vn = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("normal", vn)
    vn = vn.reshape(-1, 3)
    ev = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get("vertices", ev)
    ev = ev.reshape(-1, 2)
    n = len(co)
    deg = np.bincount(ev.ravel(), minlength=n).astype(float)
    nb = np.zeros((n, 3))
    np.add.at(nb, ev[:, 0], co[ev[:, 1]])
    np.add.at(nb, ev[:, 1], co[ev[:, 0]])
    ln = np.linalg.norm(co[ev[:, 0]] - co[ev[:, 1]], axis=1)
    lsum = np.zeros(n)
    np.add.at(lsum, ev[:, 0], ln)
    np.add.at(lsum, ev[:, 1], ln)
    ok = deg > 0
    mean = np.where(ok[:, None], nb / np.maximum(deg, 1)[:, None], co)
    ell = np.where(ok, lsum / np.maximum(deg, 1), 1.0)
    k = -2.0 * ((mean - co) * vn).sum(1) / np.maximum(ell ** 2, 1e-6)
    for _ in range(2):
        s = np.zeros(n)
        np.add.at(s, ev[:, 0], k[ev[:, 1]])
        np.add.at(s, ev[:, 1], k[ev[:, 0]])
        k = np.where(ok, 0.5 * k + 0.5 * s / np.maximum(deg, 1), k)
    return k


def _wear(kit, ctx):
    """CH-2: the reference's carved grain and worn paint, painted into the new texture sets of the body
    and the head (champ.wear): a fine grain along the wood in the base colour, the roughness and the
    normal map; and where the paint wears through to the pale wood under it: round the hooves above the
    rockers (parts.body.hooves), on sharp edges (the ears' rims and tips, the legs' edges; a part's own
    edges thresholds win, parts.NAME.edges), in a ragged, broken band each side of the neck's joint circle
    (joint), in fine scratches along the grain (scratches) and in a few small chips, only where the paint
    is the chestnut coat."""
    cfg = _champ(ctx, "wear")
    if not cfg:
        return
    log = {}
    wear_rgb = np.array([int(cfg["color"].lstrip("#")[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])
    coat = np.array([int(cfg["coat"].lstrip("#")[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])
    gr = cfg.get("grain") or {}
    for name, pc in cfg["parts"].items():
        obj = ctx.parts[name]
        me = obj.data
        mat = next(m for m in me.materials if m is not None and m.name == f"{ctx.slug}-{pc.get('set', name)}")
        mi = list(me.materials).index(mat)
        imgs = _mat_images(mat)
        bc = kit.image_array(imgs["basecolor"])
        mr = kit.image_array(imgs["metallic-roughness"]) if "metallic-roughness" in imgs else None
        nm = kit.image_array(imgs["normal"]) if "normal" in imgs else None
        mask = np.array([p.material_index == mi for p in me.polygons])
        tx = _texels(kit, obj, mask, bc.shape[:2], margin_px=3.0, vattr=_convexity(kit, obj))
        rows, cols = tx["rows"], tx["cols"]
        W = _world_kit(kit, obj, tx["P"])
        Tw = _world_kit(kit, obj, tx["P"] + tx["T"]) - W
        Bw = _world_kit(kit, obj, tx["P"] + tx["B"]) - W
        c0 = bc[rows, cols, :3].astype(np.float64)
        # how much a texel is the chestnut coat (the wear only goes through that paint)
        coat_w = np.exp(-(np.linalg.norm(c0 - coat[None, :], axis=1) / float(cfg.get("coat_tol", 0.11))) ** 2)
        # the grain: streaks along the wood's direction
        y = W[:, 1]
        dirs = pc.get("grain_dirs") or [[-1e9, [0.0, 0.0, 1.0]]]
        gdir = np.zeros((len(W), 3))
        for lo_y, d in dirs:                       # [from_y_cm, direction], ascending
            gdir[y >= lo_y] = d
        sm = float(pc.get("grain_blend_cm", 0.0))
        if sm > 0 and len(dirs) > 1:               # soften each change of direction over grain_blend_cm
            for (lo_y, d) in dirs[1:]:
                prev = next(dd for yy, dd in reversed(dirs) if yy < lo_y)
                t_ = _sst((y - (lo_y - sm)) / (2 * sm))[:, None]
                band = np.abs(y - lo_y) < sm
                gdir[band] = (np.array(prev) * (1 - t_[band]) + np.array(d) * t_[band])
        gdir /= np.maximum(np.linalg.norm(gdir, axis=1, keepdims=True), 1e-9)
        s_across = float(pc.get("across_cm", gr.get("across_cm", 0.3)))
        s_along = float(pc.get("along_cm", gr.get("along_cm", 2.0)))
        seed = int(pc.get("seed", 7))

        def grain(Pw):
            a = (Pw * gdir).sum(1, keepdims=True)
            X = (Pw - a * gdir) / s_across + a * gdir / s_along
            return _fbm(X, seed, 3)
        g = grain(W)
        eps = 0.04
        dgT = (grain(W + eps * Tw) - grain(W - eps * Tw)) / (2 * eps)
        dgB = (grain(W + eps * Bw) - grain(W - eps * Bw)) / (2 * eps)
        amp = float(gr.get("colour", 0.10)) * (0.6 + 0.4 * coat_w)
        c1 = c0 * (1.0 + amp[:, None] * (g[:, None] - 0.5) * 2.0)
        # the wear
        k = tx.get("attr", np.zeros(len(W)))
        ed_ = dict(cfg.get("edges") or {})
        ed_.update(pc.get("edges") or {})          # a part's own edge thresholds win
        n1 = _fbm(W / float(ed_.get("breakup_cm", 0.35)), seed + 5, 3)
        we = _sst((k - float(ed_.get("from", 1.2))) / (float(ed_.get("full", 2.6)) - float(ed_.get("from", 1.2))))
        we *= _sst((n1 - float(ed_.get("breakup", 0.42))) / 0.16)
        wear = we
        hv = pc.get("hooves")
        if hv:
            # the coat's lower edge on each leg, from the texels themselves (the lowest coat texels by quadrant)
            q = (W[:, 0] > 0).astype(int) * 2 + (W[:, 2] > 0).astype(int)
            low = (y < float(hv.get("below_cm", 10.0))) & (coat_w > 0.5)
            n2 = _fbm(W / 0.3, seed + 11, 3)
            wh = np.zeros(len(W))
            edges_y = {}
            for qq in range(4):
                s_ = low & (q == qq)
                if s_.sum() < 50:
                    continue
                y0 = float(np.percentile(y[s_], 1.0))
                edges_y[qq] = round(y0, 2)
                hgt = y - y0
                top = float(hv.get("band_cm", 1.1)) + (n2 - 0.5) * float(hv.get("ragged_cm", 0.9))
                wh = np.where(q == qq, np.maximum(wh, _sst((top - hgt) / 0.12) * (hgt > -0.5)), wh)
            wear = np.maximum(wear, wh)
            log[name + "_hoof_edges_y"] = edges_y
        jn = cfg.get("joint")
        if jn:
            # the neck's joint: a ragged band each side of the joint circle's plane (champ.wear.joint: centre,
            # axis, band_cm, ragged, radius_cm), where the head's rim rubs the body's
            P0 = np.array(jn["centre"], dtype=float)
            ax = np.array(jn["axis"], dtype=float)
            ax /= np.linalg.norm(ax)
            dW = W - P0
            dj = np.abs(dW @ ax)
            rad = np.linalg.norm(dW - (dW @ ax)[:, None] * ax[None, :], axis=1)
            nj = _fbm(W / float(jn.get("ragged_cm", 0.3)), seed + 31, 3)
            band = float(jn["band_cm"]) * (0.45 + 1.1 * nj)
            wj = _sst((band - dj) / 0.06) * (rad < float(jn.get("radius_cm", 6.5)))
            wj *= _sst((_fbm(W / float(jn.get("breakup_cm", 0.6)), seed + 37, 3) - float(jn.get("breakup", 0.35))) / 0.15)
            wear = np.maximum(wear, wj)
        sc_ = cfg.get("scratches")
        if sc_:
            # fine scratches along the grain: thin streaks of bare wood
            a_ = (W * gdir).sum(1, keepdims=True)
            Xs = (W - a_ * gdir) / float(sc_["width_cm"]) + a_ * gdir / float(sc_["length_cm"])
            ns = _vnoise(Xs, seed + 41)
            wear = np.maximum(wear, _sst((ns - float(sc_["from"])) / 0.025) * float(sc_.get("strength", 0.8)))
        ch = cfg.get("chips") or {}
        if ch:
            n3 = _vnoise(W / float(ch.get("size_cm", 0.22)), seed + 23)
            wc = _sst((n3 - float(ch.get("from", 0.88))) / 0.04) * (0.25 + 0.75 * _sst(k / 1.2))
            wear = np.maximum(wear, wc)
        wear = np.clip(wear * coat_w * float(pc.get("wear", 1.0)), 0.0, 1.0)
        bare = wear_rgb[None, :] * (0.9 + 0.2 * g[:, None])
        c2 = c1 * (1 - wear[:, None]) + bare * wear[:, None]
        bc[rows, cols, :3] = np.clip(c2, 0.0, 1.0)
        kit.store_image(imgs["basecolor"], bc)
        if mr is not None:
            r0 = mr[rows, cols, 1].astype(np.float64)
            r1 = r0 + float(gr.get("roughness", 0.05)) * (g - 0.5) * 2.0
            r1 = r1 * (1 - wear) + float(cfg.get("bare_roughness", 0.78)) * wear
            mr[rows, cols, 1] = np.clip(r1, 0.02, 1.0)
            kit.store_image(imgs["metallic-roughness"], mr)
        if nm is not None:
            t0 = nm[rows, cols, :3].astype(np.float64) * 2.0 - 1.0
            kk = float(gr.get("relief", 0.012))
            t0[:, 0] -= kk * dgT
            t0[:, 1] -= kk * dgB
            t0 /= np.maximum(np.linalg.norm(t0, axis=1, keepdims=True), 1e-9)
            nm[rows, cols, :3] = (t0 + 1.0) / 2.0
            kit.store_image(imgs["normal"], nm)
        log[name + "_convexity_p50_p90_p99"] = [round(float(np.percentile(k, q_)), 2) for q_ in (50, 90, 99)]
        log[name] = {"texels": int(len(W)), "worn_share": round(float((wear > 0.5).mean()), 4),
                     "grain_tilt_p95_deg": round(float(np.degrees(np.arctan(kk * np.percentile(np.hypot(dgT, dgB), 95)))), 1)
                     if nm is not None else None}
    ctx.meta["champ_wear"] = log
    kit.log("champ wear:", json.dumps(log))


def _smootherstep(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * x * (x * (x * 6.0 - 15.0) + 10.0)


def _rim_loop(ed, P, max_dist=4.5, min_perimeter=15.0):
    """A part's open loop nearest P: the longest one whose middle is within max_dist cm (vertices, edges, cm)."""
    best = None
    for vs, es in ed.boundary_loops(undirected=True):
        m = sum((v.co for v in vs), Vector()) / len(vs)
        per = sum(e.calc_length() for e in es)
        if (m - P).length < max_dist and per > min_perimeter and (best is None or per > best[2]):
            best = (vs, es, per)
    return best


def _neck_plane(kit, ctx, eb, eh, body, head, nk):
    """MOT3-02: a true turning joint. Tripo's seam between the head and the body zigzags 2 cm up and down the
    neck, its outline is oval (4.1 to 5.2 cm from the axis), and after the split each part's opening has its
    own rim (they meet only at some vertices, with gaps up to a few mm between), so when the head turned, the
    body's rim stood out past the head's (a ledge up to 5 mm). Each rim is split into short edges and drawn
    onto one circle: in the plane through the head's pivot square to its turning axis (parts.head pivot and
    axes.y), radius_cm round the pivot (auto: the body rim's own area seen along the axis); the body's rim
    body_inset_cm inside the head's. Every vertex within falloff_cm of its part's rim moves with the nearest
    point of the rim, less and less with distance (a smootherstep), so the neck's skin bends smoothly into the
    circle. Then both rims are the same circle round the turning axis: the head turns on itself, with no ledge
    and no gap, and a nod opens onto the head's sleeve. Only the faces of a vertex that moves more than
    reshade_min_cm are reshaded (their corners take the normals of the skin round them, and the body's close
    turns any whose winding then disagrees): far out in the falloff the skin hardly moves, and re-deriving its
    shading there turned a sliver in a crease of the right shoulder inside out and darkened the faces round
    it (a dark notch)."""
    pl = nk.get("plane")
    if not pl:
        return None
    hp = ctx.spec["parts"]["head"]
    P = Vector(hp["pivot"])
    A = Vector(hp["axes"]["y"]).normalized()
    B1 = (Vector((1.0, 0.0, 0.0)) - A * A.x).normalized()
    B2 = A.cross(B1).normalized()
    max_seg = float(pl.get("max_seg_cm", 0.3))
    W = float(pl.get("falloff_cm", 2.0))
    min_move = float(pl.get("reshade_min_cm", 0.01))
    out = {}
    loops = {}
    for tag, ed in (("body", eb), ("head", eh)):
        lp = _rim_loop(ed, P)
        if lp is None:
            ctx.problems.error(f"champ: no neck rim on the {tag} near the head's pivot")
            return out
        groups = {}
        for e in lp[1]:
            n = int(math.ceil(e.calc_length() / max_seg)) - 1
            if n > 0:
                groups.setdefault(n, []).append(e)
        for n in sorted(groups):
            bmesh.ops.subdivide_edges(ed.bm, edges=groups[n], cuts=n, use_grid_fill=False)
        ed.bm.faces.index_update()
        lp = _rim_loop(ed, P)
        ng = sorted({f for e in lp[1] for f in e.link_faces if len(f.verts) > 3}, key=lambda f: f.index)
        if ng:
            bmesh.ops.triangulate(ed.bm, faces=ng, quad_method="BEAUTY", ngon_method="BEAUTY")
        ed.bm.verts.ensure_lookup_table()
        ed.bm.faces.ensure_lookup_table()
        ed.bm.verts.index_update()
        ed.bm.faces.index_update()
        loops[tag] = _rim_loop(ed, P)
    vs = loops["body"][0]
    xs = [(v.co - P).dot(B1) for v in vs]
    ys = [(v.co - P).dot(B2) for v in vs]
    n_ = len(vs)
    area = 0.5 * abs(sum(xs[i] * ys[(i + 1) % n_] - xs[(i + 1) % n_] * ys[i] for i in range(n_)))
    R = float(pl.get("radius_cm") or math.sqrt(area / math.pi))
    out["circle"] = {"radius_cm": round(R, 3), "body_rim_area_cm2": round(area, 2)}
    for tag, ed in (("body", eb), ("head", eh)):
        Rt = R - (float(pl.get("body_inset_cm", 0.01)) if tag == "body" else 0.0)
        vs, es, per = loops[tag]
        m = len(vs)
        S = np.array([v.co[:] for v in vs])
        Ev = np.roll(S, -1, axis=0)
        Pn, An = np.array(P[:]), np.array(A[:])
        Q = S - Pn
        dd = Q @ An
        rad = Q - np.outer(dd, An)
        rl = np.linalg.norm(rad, axis=1)
        # each rim vertex goes to the circle at its own angle round the axis; where the rim steps back round
        # the axis (a zigzag), the angles are kept in order so the circle's outline never folds over itself
        ph = np.unwrap(np.arctan2(rad @ np.array(B2[:]), rad @ np.array(B1[:])))
        sgn = 1.0 if ph[-1] >= ph[0] else -1.0
        ph = ph * sgn
        seg_len = np.linalg.norm(Ev - S, axis=1)
        step = 0.5 * 2 * math.pi * seg_len / seg_len.sum()        # at least half its share of the way round
        for i in range(1, m):
            ph[i] = max(ph[i], ph[i - 1] + step[i - 1])
        span_ = ph[-1] - ph[0]
        if span_ > 2 * math.pi - step[-1]:
            ph = ph[0] + (ph - ph[0]) * ((2 * math.pi - step[-1]) / span_)
        ph = ph * sgn
        T = Pn + Rt * (np.outer(np.cos(ph), np.array(B1[:])) + np.outer(np.sin(ph), np.array(B2[:])))
        D = T - S                                                                     # each rim vertex's move
        rim = set(vs)
        cand = [v for v in ed.bm.verts if v not in rim]
        X = np.array([v.co[:] for v in cand])
        seg = Ev - S
        L2 = np.maximum((seg ** 2).sum(1), 1e-12)
        t = np.clip(((X[:, None, :] - S[None]) * seg[None]).sum(2) / L2[None], 0.0, 1.0)
        C = S[None] + t[..., None] * seg[None]
        dist = np.linalg.norm(X[:, None, :] - C, axis=2)
        k = np.argmin(dist, axis=1)
        dmin = dist[np.arange(len(cand)), k]
        tk = t[np.arange(len(cand)), k]
        moved = set()
        worst = 0.0
        still = 0
        for v, x, kk, tt, dm in zip(cand, X, k, tk, dmin):
            if dm >= W:
                continue
            w = 1.0 - _smootherstep(dm / W)
            delta = (D[kk] * (1.0 - tt) + D[(kk + 1) % m] * tt) * w
            dl = float(np.linalg.norm(delta))
            worst = max(worst, dl)
            v.co = Vector(x + delta)
            if dl > min_move:
                moved.update(v.link_faces)
            else:
                still += 1
        for v, dv in zip(vs, D):
            v.co = Vector(np.array(v.co[:]) + dv)
            moved.update(v.link_faces)
        ed.reshaded.update(moved)
        out[tag] = {"rim_vertices": m, "rim_cm_was": round(per, 2), "radius_cm": round(Rt, 3),
                    "rim_radius_was_cm": [round(float(rl.min()), 2), round(float(rl.max()), 2)],
                    "rim_height_was_cm": [round(float(dd.min()), 2), round(float(dd.max()), 2)],
                    "rim_moved_most_cm": round(float(np.linalg.norm(D, axis=1).max()), 2),
                    "skin_moved_most_cm": round(worst, 2), "faces_reshaded": len(moved),
                    "vertices_kept_shading": still}
    return out


def _repair(kit, ctx):
    """Tripo's leaf carvings are crumpled shards with a hole and inside-out faces, and the neck is open on
    both sides of its seam (critic findings AQ-01, AQ-02, AQ-03, MOT-03). Each leaf patch is laid back onto
    the body's smooth surface, gets fresh UVs in the leaves' own small texture and is repainted there
    (_paint_leaves): clean chestnut wood from a clean stretch of the flank with one cream folk-painted sprig.
    The neck's opening on each side is cleared back to the split's own seam (critic finding AQ-19): on the
    body, the kit's flat split caps and every face the outer skin can't reach without crossing the seam
    or a doubled edge (Tripo's inner walls, plugs, flaps and doubled strips); on the head, the caps and
    the fins, bowties and specks in the opening only. Nothing else of either part's skin is touched, so
    the front of the neck keeps its carved surface (fix-1's clearing of every hidden face and fin cut a
    notch there). The body's opening is closed by a plug (a fill out to a clean circle) and the head's by
    a sleeve (repair.neck.head_sleeve: a tube from its rim down into the body, closed by a dome), both
    painted with the plain chestnut, so a nod or a turn shows painted wood in the seam, never the hollow
    inside or a ledge (MOT3-02)."""
    cfg = _champ(ctx, "repair")
    if not cfg:
        return
    out = {"leaves": [], "winding": {}, "neck": {}}
    body, head = ctx.parts["body"], ctx.parts["head"]
    leaves = cfg.get("leaves", [])
    src = maps = None
    if leaves:
        # Tripo's own surface and maps, before any repair: under the leaves, at their donors and the clones
        cents = [lf["centre"] for lf in leaves]
        for d in [lf.get("donor") or {} for lf in leaves] + list(cfg.get("clone") or []):
            mx = np.array([-1.0 if d.get("mirror_x") else 1.0, 1.0, 1.0])
            base = d.get("centre")
            for c in ([base] if base is not None else [lf["centre"] for lf in leaves if lf.get("donor") is d]):
                cents.append(list(np.array(c, dtype=float) * mx + np.array(d.get("offset_cm", [0.0, 0.0, 0.0]))))
        src = _source_surface(kit, body, cents, float(cfg.get("source_radius_cm", 9.0)))
        maps = {role: kit.image_array(im).copy() for role, im in kit.part_images(body).items()}
    dec = cfg.get("decal") or {}
    dsize = int(dec.get("px", 512))
    if leaves:
        dimgs, dmat, dslot, rough = _leaf_material(kit, body, dsize)
        decal = {"size": dsize, "images": dimgs, "rough": rough}
        out["decal"] = {"px": dsize, "roughness": round(rough, 3)}
    ed = kit.MeshEdit(body, tags=("champ_leaf",))
    out["holes_filled_body"] = 0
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
        fs_ = set(fr["faces"])
        fr["rim"] = np.array([[tuple(e.verts[0].co), tuple(e.verts[1].co)] for f in fs_ for e in f.edges
                              if sum(1 for g_ in e.link_faces if g_ in fs_) == 1], dtype=float).reshape(-1, 2, 3)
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
    keep = ("rim_cm", "radius_cm", "rise_cm", "dome_cm", "fill", "along", "folded")
    eh = kit.MeshEdit(head)
    if nk:
        ax = np.array(nk["axis"], dtype=float)
        hid = float(nk.get("hidden_radius_cm", 6.5))
        inset = float(nk.get("inset_cm", 0.4))
        bc_ = nk["body_centre"]
        hc = nk["head_centre"]
        caps, inner, under = ed.clear_to_seam(bc_, float(nk.get("cap_radius_cm", 6.0)), axis=list(ax))
        out["neck"]["body_cleared"] = {"caps": caps, "inner_faces": inner, "undersides_turned": under}
        out["neck"]["head_cleared"] = {
            "caps": eh.drop_flat_caps(hc, float(nk.get("cap_radius_cm", 6.0))),
            "fins": eh.drop_fins(eh.faces_in(hc, [hid] * 3)),
            "bowties": eh.split_bowties(),
            "speck_faces": eh.drop_specks(hc, hid)}
        pn = _neck_plane(kit, ctx, ed, eh, body, head, nk)
        if pn:
            out["neck"]["plane"] = pn
        cp = ed.plug(bc_, list(ax), rise_cm=float(nk.get("body_rise_cm", 0.6)), dome_cm=nk.get("body_dome_cm"),
                     inset_cm=inset, uv=lambda r: kit.plain_patch(body, r))
        out["neck"]["body"] = None if cp is None else {k: (round(v, 2) if isinstance(v, float) else v)
                                                        for k, v in cp.items() if k in keep}
        if cp is None:
            ctx.problems.error("champ: no open neck rim on the body near " + str(bc_))
        sl = nk.get("head_sleeve")
        if sl:
            # a sleeve under the head's rim, down into the body, so a nod opens onto painted neck
            ch = eh.sleeve(hc, list(-ax), float(sl.get("length_cm", 2.0)), float(sl.get("shrink_cm", 0.1)),
                           dome_cm=sl.get("dome_cm"), segments=int(sl.get("segments", 48)),
                           max_dist_cm=float(sl.get("max_dist_cm", 4.0)))
            if ch:
                # plain chestnut, not the rim's paint drawn down the tube (it crossed cream and UV seams)
                fs = [f for f in ch["faces"] if f.is_valid]
                ref = [tuple(lp[eh.uv].uv) for f in fs for lp in f.loops]
                u0, v0, span, rgb = kit.plain_patch(head, ref)
                a1 = Vector(ax).normalized()
                b1 = a1.orthogonal().normalized()
                b2 = a1.cross(b1)
                cen = Vector(hc)
                rr = max(float(ch["radius_cm"]), 1.0)
                for f in fs:
                    for lp in f.loops:
                        q = lp.vert.co - cen
                        lp[eh.uv].uv = (u0 + q.dot(b1) / (2 * rr) * span * 0.8, v0 + q.dot(b2) / (2 * rr) * span * 0.8)
            out["neck"]["head"] = None if ch is None else {k: (round(v, 2) if isinstance(v, float) else v)
                                                            for k, v in ch.items() if k in ("rim_cm", "radius_cm", "inward")}
        else:
            ch = eh.plug(hc, list(-ax), rise_cm=float(nk.get("head_rise_cm", 0.3)), dome_cm=nk.get("head_dome_cm"),
                         inset_cm=inset, uv=lambda r: kit.plain_patch(head, r))
            out["neck"]["head"] = None if ch is None else {k: (round(v, 2) if isinstance(v, float) else v)
                                                            for k, v in ch.items() if k in keep}
        if ch is None:
            ctx.problems.error("champ: no open neck rim on the head near " + str(hc))
    out["holes_filled_body"] += ed.fill_holes(max_perimeter_cm=float(cfg.get("fill_max_cm", 12.0)))
    out["holes_left_body"] = [[round(sum(e.calc_length() for e in es), 2),
                               [round(x, 2) for x in sum((v.co for v in vs), Vector()) / len(vs)]]
                              for vs, es in ed.boundary_loops(undirected=True)]
    for line in ed.close(wind=True):
        kit.log("champ body: " + line)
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
        _paint_leaves(kit, ctx, body, frames, cfg, src, maps, decal)
    for k in ("holes_left_body", "holes_left_head"):
        if out[k]:
            ctx.problems.warn(f"champ: open loops left after the repair ({k}): {out[k]} cm round")
    ctx.meta["champ_repair"] = out
    kit.log("champ repair:", json.dumps(out))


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


def _world_kit(kit, obj, P):
    """paint_faces' points (a part's own mesh coordinates, in kit-cm axes) as world kit cm."""
    M = np.array(obj.matrix_world)
    L = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1) * kit.CM
    W = L @ M[:3, :3].T + M[:3, 3]
    return np.stack([W[:, 0], W[:, 2], -W[:, 1]], 1) / kit.CM


def _texture_sets(kit, ctx):
    """Each kept Tripo part gets a texture set of its own, baked from what it looks like now (spec
    champ.texture_sets); "mane" in a set's parts is the remade mane's shell, which then joins the head. No
    object goes into a bake with more than MIKK_SERIAL_FACES faces, or its normal map would not rebuild byte
    for byte: the mane's shell, over that with its caps, has the caps (champ_cap, laid under the skin in
    _cap_skin) baked as an object of their own (_split_caps), welded back onto it once both join the head
    (_weld_part)."""
    cfg = _champ(ctx, "texture_sets")
    shell = ctx.meta.get("champ_mane_shell")
    caps = _split_caps(kit, shell) if shell is not None else None
    out = []
    for ts in cfg.get("sets", []):
        parts = []
        for p in ts["parts"]:
            parts += ([shell] + ([caps] if caps is not None else [])) if p == "mane" else [p]
        if any(p is None for p in parts):
            raise RuntimeError("champ texture sets: no remade mane to bake")
        for o in (ctx.parts.get(p) if isinstance(p, str) else p for p in parts):
            if o is not None and len(o.data.polygons) > MIKK_SERIAL_FACES:
                ctx.problems.warn(f"champ texture sets: {o.name} has {len(o.data.polygons)} faces, over "
                                  f"{MIKK_SERIAL_FACES}: its set's normal map may not rebuild byte for byte")
        info = kit.rebake(ctx, parts, px_per_cm=ts.get("px_per_cm"), source=ts.get("source", "current"),
                          name=ts.get("name"), size=ts.get("size"), angle_deg=float(ts.get("angle_deg", 66.0)),
                          margin_px=int(ts.get("margin_px", 4)))
        out.append({k: info[k] for k in ("parts", "side", "px_per_cm", "before_px_per_cm")})
    if out:
        kit.log("champ texture sets:", json.dumps(out))
    if shell is not None:
        head = ctx.parts["head"]
        kit.join_objects([head, shell] + ([caps] if caps is not None else []), head.name)
        ctx.parts["head"] = head
        ctx.meta.pop("champ_mane_shell")
        note = ""
        if caps is not None:
            open_edges = _weld_part(kit, head)
            note = f", its caps welded back on: {open_edges} edges not between two faces"
        kit.log(f"champ: the remade mane joined the head ({len(head.data.polygons)} faces{note})")


def _drop_faces(o, gone):
    """Delete the faces marked in `gone` (bool per face) from o's mesh, each corner left keeping the normal it
    had (deleting faces changes the fans Blender keeps custom normals in, so they are set again)."""
    me = o.data
    nl, nf = len(me.loops), len(me.polygons)
    cn = np.empty(nl * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    ls = np.empty(nf, dtype=np.int64)
    lt = np.empty(nf, dtype=np.int64)
    me.polygons.foreach_get("loop_start", ls)
    me.polygons.foreach_get("loop_total", lt)
    kept = np.concatenate([np.arange(a, a + t) for a, t, g in zip(ls.tolist(), lt.tolist(), gone.tolist()) if not g])
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(gone)[0].tolist()], context="FACES")
    bm.to_mesh(me)
    bm.free()
    me.normals_split_custom_set([tuple(v) for v in cn[kept]])
    me.update()


def _split_caps(kit, shell):
    """For the bake only: when the shell has more than MIKK_SERIAL_FACES faces, its caps (the faces tagged
    champ_cap) go into an object of their own, each corner keeping its normal. That changes no tangent on
    the shell's side: in the old layout the caps' UV triangles have no area (each cap took one UV of its
    loop's), so they add nothing to a tangent, and the new unwrap gives them islands of their own. Returns
    the caps' object, or None (nothing split)."""
    me = shell.data
    a = me.attributes.get("champ_cap")
    nf = len(me.polygons)
    if a is None or nf <= MIKK_SERIAL_FACES:
        return None
    cap = np.zeros(nf, dtype=np.int32)
    a.data.foreach_get("value", cap)
    if not cap.any():
        return None
    caps = shell.copy()
    caps.data = me.copy()
    caps.name = caps.data.name = shell.name + "-caps"
    for c in shell.users_collection:
        c.objects.link(caps)
    _drop_faces(caps, cap == 0)
    _drop_faces(shell, cap == 1)
    kit.log(f"champ texture sets: {shell.name} baked as {len(shell.data.polygons)} faces and its caps as "
            f"{len(caps.data.polygons)} of their own")
    return caps


def _weld_part(kit, o):
    """Weld a part's vertices that lie on one spot (the caps baked apart back onto their shell's loop) with
    kit.MeshEdit opened and closed at rest, each corner keeping its normal. Returns how many edges are left
    with other than two faces."""
    M = o.matrix_world.copy()
    o.data.transform(M)
    o.matrix_world = Matrix.Identity(4)
    try:
        ed = kit.MeshEdit(o)
        bad = sum(1 for e in ed.bm.edges if len(e.link_faces) != 2)
        for line in ed.close():
            kit.log(f"champ {o.name}: " + line)
    finally:
        o.data.transform(M.inverted())
        o.matrix_world = M
    return bad


# --------------------------------------------------------------- triangles where nothing shows (AQ-16)
def _pose_matrices(kit, ctx, pose, groups):
    """World matrices for one pose: each moving part of `pose` ({part: {"x": deg, "y": deg, "z": deg}},
    rotations about the part's own rest axes, x then y then z, through its pivot) turned with the parts
    that ride on it (groups[part])."""
    out = {}
    for name, rot in pose.items():
        o = ctx.parts.get(name)
        if o is None:
            continue
        piv = o.matrix_world.translation.copy()
        R0 = o.matrix_world.to_3x3().normalized()
        M = Matrix.Identity(4)
        for ax in ("x", "y", "z"):
            deg = float(rot.get(ax, 0.0))
            if deg:
                axis = R0 @ Vector({"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}[ax])
                M = Matrix.Rotation(math.radians(deg), 4, axis.normalized()) @ M
        W = Matrix.Translation(piv) @ M @ Matrix.Translation(-piv)
        for n in [name] + list(groups.get(name, [])):
            if ctx.parts.get(n) is not None:
                out[n] = W @ ctx.parts[n].matrix_world
    return out


def _seen_faces_posed(kit, ctx, part, blockers, poses, groups, dirs, points=4):
    """kit.seen_faces for one part over several poses: True where, in any pose, a line from the face (its
    centre, then points towards its corners) along one of `dirs` gets past every blocker. A face seen once
    is not tested again."""
    o = ctx.parts[part]
    me = o.data
    nf = len(me.polygons)
    seen = np.zeros(nf, dtype=bool)
    local = [(p.index, p.normal.copy(), p.center.copy(), [me.vertices[i].co.copy() for i in p.vertices])
             for p in me.polygons]
    eps = 1e-5
    for pose in poses:
        mats = _pose_matrices(kit, ctx, pose, groups)
        saved = {n: ctx.parts[n].matrix_world.copy() for n in mats}
        for n, M in mats.items():
            ctx.parts[n].matrix_world = M
        bpy.context.view_layer.update()
        try:
            objs = [ctx.parts[n] for n in blockers if ctx.parts.get(n) is not None]
            if o not in objs:
                objs.append(o)
            tree, _ = kit.bvh_of(objs)
            mw = o.matrix_world
            nm = mw.inverted().transposed().to_3x3()
            for fi, n0, c0, corners in local:
                if seen[fi]:
                    continue
                n = (nm @ n0).normalized()
                c = mw @ c0
                cw = [mw @ q for q in corners]
                tries = [c] + [c + (cw[k * len(cw) // max(points - 1, 1)] - c) * 0.6
                               for k in range(min(points - 1, len(cw)))]
                for d in dirs:
                    side = 1.0 if n.dot(d) >= 0 else -1.0
                    if any(tree.ray_cast(q + n * (eps * side), d)[0] is None for q in tries):
                        seen[fi] = True
                        break
        finally:
            for n, M in saved.items():
                ctx.parts[n].matrix_world = M
            bpy.context.view_layer.update()
    return seen


def _triangles(kit, ctx):
    """AQ-16: the faces of the Tripo parts that no camera sees in any pose go down to `ratio` of their
    triangles (kit.decimate on those faces only, with their seams, hard edges and outline free to move, as
    kit.seen_faces's description says), so the triangles that are left carry what shows. Seen is tested
    as kit.seen_faces tests it (the culling check's views, every 30 degrees around at elevations -35 to
    85), with those views also tipped by the body's rock (rock_deg), each part blocked by the parts that
    cover it (parts.NAME.with), in every pose champ.triangles.poses lists: the clips' extremes of the head
    (nod -14 to 14, turn -22 to 22 degrees) and the tail (lift -9 to 9, swing -15 to 15; the clips use
    -6 to 14 and 0 to 15), each with the parts that ride on it (rides). The domes inside the neck joint
    (the body's plug under the head, the bottom of the head's sleeve inside the body), the old head
    surface under the carved mane and the mane's and tail's sunk feet are what goes."""
    cfg = _champ(ctx, "triangles")
    if not cfg:
        return
    import time as _time
    t0 = _time.time()
    base = [kit.view_dir(az, el) for el in kit.CULL_EL for az in kit.CULL_AZ]
    dirs = []
    for deg in cfg.get("rock_deg", [0.0]):
        R = Matrix.Rotation(math.radians(float(deg)), 3, "X")
        dirs.extend((R @ d).normalized() for d in base)
    poses = cfg.get("poses") or [{}]
    groups = cfg.get("rides") or {}
    out = {}
    for name, pc in (cfg.get("parts") or {}).items():
        o = ctx.parts.get(name)
        if o is None:
            continue
        seen = _seen_faces_posed(kit, ctx, name, pc.get("with", []), poses, groups, dirs)
        hidden = ~seen
        capa = o.data.attributes.get("champ_cap")
        if capa is not None:
            # the caps laid under the skin stay whole: collapsing them folded them out through the skin
            # and left edges with one face or three
            cap = np.zeros(len(o.data.polygons), dtype=np.int32)
            capa.data.foreach_get("value", cap)
            hidden &= cap == 0
        res = {"faces": len(seen), "unseen_faces": int(hidden.sum())}
        if hidden.any():
            # Blender's ratio is of the whole part: the seen triangles stay, the unseen go down to `ratio`
            nt = np.array([len(p.vertices) - 2 for p in o.data.polygons], dtype=float)
            r = float(pc.get("ratio", cfg.get("ratio", 0.25)))
            whole = (nt[seen].sum() + r * nt[hidden].sum()) / nt.sum()
            d = kit.decimate(ctx, name, ratio=whole, faces=hidden, keep_seams=False, keep_bend_deg=180)
            # the collapse can leave a face doubled where a hidden pocket closes up: one of each pair goes
            f0 = len(o.data.polygons)
            o.data.validate(clean_customdata=False)
            res["triangles"] = d.get("triangles")
            res["doubled_faces_removed"] = f0 - len(o.data.polygons)
        out[name] = res
    ctx.meta["champ_triangles"] = out
    kit.log(f"champ triangles: {json.dumps(out)} ({_time.time() - t0:.0f} s; {len(poses)} poses x {len(dirs)} views)")


def _wind_closed(kit, ctx):
    """AQ-26: the parts champ.winding.parts lists, once closed (no open edge, no edge with three faces), get
    their faces wound one consistent way, outward (spread face to face over each closed shell, then any
    shell whose volume comes out negative turned over), so the kit can draw them single-sided
    with nothing showing its back. A turned face whose corner normals then point against it takes the
    normals of the skin round it. A sliver folded over all its neighbours (unfold_deg) is taken out first
    (_unfold). A part that isn't closed is left as it is (logged)."""
    cfg = _champ(ctx, "winding")
    if not cfg:
        return
    out = {}
    for name in cfg.get("parts", []):
        o = ctx.parts.get(name)
        if o is None:
            continue
        # MeshEdit works on a part at rest in the kit's frame: the part's own transform is put into its mesh
        # for the edit and taken out again after (Blender turns the corner normals with the mesh)
        M = o.matrix_world.copy()
        o.data.transform(M)
        o.matrix_world = Matrix.Identity(4)
        try:
            out[name] = _wind_one(kit, o, cfg.get("unfold_deg"), float(cfg.get("cap_deg", 150.0)),
                                  float(cfg.get("collapse_max_cm", 0.5)))
        finally:
            o.data.transform(M.inverted())
            o.matrix_world = M
    ctx.meta["champ_winding"] = out
    kit.log("champ winding:", json.dumps(out))


def _wind_one(kit, o, unfold_deg=None, cap_deg=150.0, collapse_max_cm=0.5):
    """_wind_closed for one part at rest: returns what it did. The winding is spread face to face across
    each shell (breadth first from its lowest face, in index order, so it rebuilds the same: Blender's own
    recalc_face_normals gave different answers from run to run here), then each shell whose volume comes out
    negative is turned over. Then faces folded over all their neighbours by more than unfold_deg (_unfold)
    are taken out and the winding spread again."""
    ed = kit.MeshEdit(o)
    bm = ed.bm
    bad = sum(1 for e in bm.edges if len(e.link_faces) != 2)
    if bad:
        ed.close()
        return {"left": f"{bad} edges with one face or three"}
    res = _orient(bm, ed)
    unfolded = _unfold(bm, unfold_deg, cap_deg, collapse_max_cm) if unfold_deg else []
    if any(u[0] != "left" for u in unfolded):
        again = _orient(bm, ed)
        res = {k: (res[k] + again[k] if k != "shells" else again[k]) for k in res}
    left = sum(1 for e in bm.edges if len(e.link_faces) != 2)
    ed.close()
    res["slivers"] = unfolded
    if left:
        res["left"] = f"{left} edges with one face or three after the collapses"
    return res


def _unfold(bm, lim_deg, cap_deg=150.0, collapse_max_cm=0.5, passes=3):
    """Faces folded over all their neighbours (the bend to each over lim_deg: a sliver lying wound against
    the faces round it, its back outward once the winding agrees; culling showed a speck of hole there) are
    taken out. One whose shortest edge is under collapse_max_cm has that edge collapsed, where that keeps
    every edge between two faces (the edge's ends share no neighbour but the corners across it): its corners
    move a few millimetres at most. A longer cap (a triangle whose widest corner is over cap_deg: that corner
    lies on the edge across from it, where Tripo ended an edge on the middle of another) goes and the face
    across that edge runs round the corner instead (_close_cap), so nothing moves by more than the cap's
    height: collapsing such a cap's shortest edge, 2 to 2.6 cm long on the legs, pulled two vertices a
    centimetre each and left a facet. A longer sliver that is not a cap, or a cap that can't be closed
    cleanly, is left (it lies on the faces round it, so culling it shows them). Again, up to passes times,
    while a pass changes something. Returns [[what was done, shortest edge (cm), widest corner (deg), where
    (kit cm)]], with the slivers the last pass had to leave."""
    lim = math.radians(lim_deg)
    done, left = [], []
    for _ in range(passes):
        bm.normal_update()
        bm.faces.index_update()
        acts, left = [], []
        for f in sorted(bm.faces, key=lambda f: f.index):
            if not f.is_valid or f.normal.length == 0:
                continue
            nb = [g for e in f.edges for g in e.link_faces if g is not f]
            if len(nb) != len(f.edges) or not all(g.normal.length > 0 and f.normal.angle(g.normal) > lim
                                                  for g in nb):
                continue
            at = [round(t, 2) for t in f.calc_center_median()]
            short = round(min(e.calc_length() for e in f.edges), 3)
            wide = max(f.loops, key=lambda lp: (lp.calc_angle(), -lp.vert.index))
            wide_deg = round(math.degrees(wide.calc_angle()), 1)
            if short >= collapse_max_cm:
                how = _close_cap(bm, f, wide) if len(f.verts) == 3 and wide_deg > cap_deg else None
                if how:
                    acts.append([how, short, wide_deg, at])
                    bm.normal_update()
                else:
                    left.append(["left", short, wide_deg, at])
                continue
            e = min(f.edges, key=lambda e: (e.calc_length(), e.index))
            a, b = e.verts
            na = {x.other_vert(a) for x in a.link_edges}
            nb2 = {x.other_vert(b) for x in b.link_edges}
            opp = {v for g in e.link_faces for v in g.verts if v is not a and v is not b}
            if (na & nb2) != opp:
                left.append(["left", short, wide_deg, at])
                continue
            bmesh.ops.collapse(bm, edges=[e], uvs=True)
            acts.append(["collapsed", short, wide_deg, at])
            bm.normal_update()
        done += acts
        if not acts:
            break
    bm.verts.index_update()
    bm.edges.index_update()
    bm.faces.index_update()
    return done + left


def _close_cap(bm, f, wide):
    """Take out a cap: f, a triangle whose wide corner (its loop `wide`) lies on the edge across from it.
    That edge is split where the corner lies over it and the split welded to the corner, so the face across
    runs round the corner and meets the faces the cap met, and the cap goes; that face is then cut into a
    fan of triangles from the corner (a beauty cut can choose the cap's own three corners again). The split
    goes to the corner ("cap closed") if every triangle of that fan then faces the way the face across does;
    otherwise the corner goes onto the edge ("cap closed, corner onto the edge": where the face across is a
    needle, the corner can lie past its tip), if that turns none of the faces round the corner over. Either
    way nothing moves by more than the cap's height. The faces' corners keep their UVs and normals, the
    split's taken along the edge. Returns what was done, or None when neither works."""
    E = wide.vert
    far = wide.link_loop_next.edge
    if len(far.link_faces) != 2:
        return None
    g = far.link_faces[0] if far.link_faces[1] is f else far.link_faces[1]
    if E in g.verts:
        return None
    C, D = far.verts
    CD = D.co - C.co
    if CD.length_squared == 0:
        return None
    t = (E.co - C.co).dot(CD) / CD.length_squared
    if not 0.0 < t < 1.0:
        return None
    X = C.co + CD * t
    gl = list(g.loops)
    j = next(k for k, lp in enumerate(gl) if lp.edge is far)
    rest = [gl[(j + 1 + k) % len(gl)].vert.co for k in range(len(gl))]

    def fan_ok(p):
        ring = [p] + rest
        for k in range(1, len(ring) - 1):
            n = (ring[k] - ring[0]).cross(ring[k + 1] - ring[0])
            if n.length < 1e-9 or n.dot(g.normal) <= 0:
                return False
        return True

    def round_ok(p):
        for h in E.link_faces:
            if h is f:
                continue
            pts = [p if v is E else v.co for v in h.verts]
            n = Vector()
            for i in range(len(pts)):
                n += pts[i].cross(pts[(i + 1) % len(pts)])
            if n.length < 1e-9 or n.dot(h.normal) <= 0:
                return False
        return True
    if fan_ok(E.co.copy()):
        how = "cap closed"
    elif fan_ok(X) and round_ok(X):
        how = "cap closed, corner onto the edge"
    else:
        return None
    bmesh.ops.delete(bm, geom=[f], context="FACES_ONLY")
    _, nv = bmesh.utils.edge_split(far, C, t)
    if how != "cap closed":
        E.co = X
    bmesh.ops.weld_verts(bm, targetmap={nv: E})
    g2 = next((x for x in E.link_faces if C in x.verts and D in x.verts), None)
    if g2 is not None and len(g2.verts) > 3:
        loops = list(g2.loops)
        i = next(k for k, lp in enumerate(loops) if lp.vert is E)
        ring = loops[i:] + loops[:i]
        for k in range(1, len(ring) - 1):
            tri = (ring[0], ring[k], ring[k + 1])
            nf = bm.faces.new([lp.vert for lp in tri], g2)
            for l2, l1 in zip(nf.loops, tri):
                l2.copy_from(l1)
            nf.material_index = g2.material_index
            nf.smooth = g2.smooth
        bmesh.ops.delete(bm, geom=[g2], context="FACES_ONLY")
    return how


def _orient(bm, ed):
    """The winding spread face to face over each shell and each inward shell turned (see _wind_one); faces
    turned whose corner normals then point against them take the normals of the skin round them."""
    from collections import deque
    bm.faces.ensure_lookup_table()
    faces = sorted(bm.faces, key=lambda f: f.index)
    state = {}
    shells, conflicts = [], 0
    for f0 in faces:
        if f0 in state:
            continue
        state[f0] = 1
        shell, q = [f0], deque([f0])
        while q:
            f = q.popleft()
            for lp in f.loops:
                lp2 = next(l2 for l2 in lp.edge.link_loops if l2 is not lp)
                g = lp2.face
                want = state[f] if lp2.vert is not lp.vert else -state[f]
                if g not in state:
                    state[g] = want
                    shell.append(g)
                    q.append(g)
                elif state[g] != want:
                    conflicts += 1
        shells.append(shell)
    turned_shells = 0
    for shell in shells:
        vol = 0.0
        for f in shell:
            vs = [v.co for v in f.verts]
            vol += state[f] * sum(vs[0].dot(vs[k].cross(vs[k + 1])) for k in range(1, len(vs) - 1))
        if vol < 0:
            for f in shell:
                state[f] = -state[f]
            turned_shells += 1
    flipped = [f for f in faces if state[f] < 0]
    if flipped:
        bmesh.ops.reverse_faces(bm, faces=flipped)
    bm.normal_update()
    against = [f for f in flipped if f.normal.dot(sum((lp[ed.cn] for lp in f.loops), Vector())) < 0]
    ed.reshaded.update(against)
    return {"faces_turned": len(flipped), "reshaded": len(against), "shells": len(shells),
            "shells_turned": turned_shells, "conflicts": conflicts // 2}


def _regrin(kit, ctx):
    """DC-24's grin with both corners on the muzzle (champ.grin). The kit lays face.smile through 13 rays cast
    straight back across its width, centred on x 0. Tripo's muzzle is a little lopsided: its middle is about
    0.15 cm to Champ's right (the eyes' middle, the nostrils' and the snout's crease), and it ends about 0.4 cm
    sooner on the left, so there the kit's last ray missed the muzzle's bulge and landed on the cheek behind
    it, and the tube ran back about 1 cm across the brown cheek to a blunt end, seen from the side and the
    three-quarter views. This lays the same curve again (face.smile's height, drop and radius), centred on
    x_cm, each half as long as it can be, up to half the width, while every ray along it (each step_cm) lands
    on the muzzle's paint (G/R of the head's base colour over min_green_ratio, on the head's own material)
    and steps back by no more than max_step_cm from the one before; a half cut short loses margin_cm more.
    Each half curves up by the full drop to its own corner. Over the last end_fade of each half the tube
    narrows to end_radius x its radius and its middle sinks from 0.35 radius above the muzzle (as the kit
    lays it) to end_sink radius below, so each corner ends carved into the wood, not in a flat cap. The
    smile's mesh is rebuilt in place (the same object, frame and material), before the face paint, whose
    band along the smile then follows the new one."""
    cfg = _champ(ctx, "grin")
    face = ctx.spec.get("face") or {}
    sm = face.get("smile")
    smile = ctx.parts.get("smile")
    if not cfg or not sm or smile is None:
        return
    head = ctx.parts[face.get("on", "body")]
    me = head.data
    src = _source_surface(kit, head, world=True)
    tree, co, tris, tuv = src["tree"], src["co"], src["tris"], src["tuv"]
    pmat = np.array([p.material_index for p in me.polygons])[src["poly"]]
    y0, half = float(sm["y"]), float(sm.get("width_cm", 5.0)) / 2
    dr, rad = float(sm.get("drop_cm", 1.0)), float(sm.get("radius_cm", 0.22))
    xc = float(cfg.get("x_cm", 0.0))
    step = float(cfg.get("step_cm", 0.05))
    gmin = float(cfg.get("min_green_ratio", 0.6))
    jump = float(cfg.get("max_step_cm", 0.4))
    margin = float(cfg.get("margin_cm", 0.15))
    zfront = float(co[:, 2].max()) + 10.0
    # the muzzle's material: the one under the grin's middle (the head's own, Tripo's until the texture sets)
    hit = tree.ray_cast(Vector((xc, y0 - dr, zfront)), Vector((0.0, 0.0, -1.0)), 200.0)
    if hit[0] is None:
        ctx.problems.error("champ grin: no head under the grin's middle; the kit's smile is kept")
        return
    mi = int(pmat[hit[2]])
    bc = kit.image_array(_mat_images(me.materials[mi])["basecolor"])

    def ray(x, y):
        loc, nrm, k, _ = tree.ray_cast(Vector((x, y, zfront)), Vector((0.0, 0.0, -1.0)), 200.0)
        if loc is None:
            return None
        p = np.array(loc[:])
        A, B_, C = co[tris[k, 0]], co[tris[k, 1]], co[tris[k, 2]]
        v0, v1, v2 = B_ - A, C - A, p - A
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = max(d00 * d11 - d01 * d01, 1e-12)
        b1, b2 = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
        uv = (1 - b1 - b2) * tuv[k, 0] + b1 * tuv[k, 1] + b2 * tuv[k, 2]
        col = _bilinear(bc, uv[None])[0, :3]
        n = np.array(nrm[:])
        n /= max(np.linalg.norm(n), 1e-12)
        if n[2] < 0:
            n = -n                      # out of the head, toward the ray's start (as the kit's snap)
        muzzle = bool(pmat[k] == mi and col[1] / max(col[0], 1e-6) > gmin)
        return p, n, muzzle

    def half_ok(s, t):
        prev = None
        nr = max(2, int(math.ceil(t / step)))
        for i in range(nr + 1):
            u = i / nr
            h = ray(xc + s * u * t, y0 - dr * (1 - u * u))
            if h is None or not h[2] or (prev is not None and prev[2] - h[0][2] > jump):
                return False
            prev = h[0]
        return True

    ends = {}
    for s in (1.0, -1.0):
        t = half
        while t > 0.5 * half and not half_ok(s, t):
            t -= step
        if t <= 0.5 * half:
            ctx.problems.error(f"champ grin: the muzzle's paint ends within half the grin's width on the "
                               f"{'left' if s > 0 else 'right'}; the kit's smile is kept")
            return
        ends[s] = t - margin if t < half - 1e-9 else t
    nh = int(cfg.get("points_per_half", 12))
    fade, er, sink = (float(cfg.get(k, d)) for k, d in (("end_fade", 0.2), ("end_radius", 0.5), ("end_sink", 0.6)))
    pts, radii = [], []
    for i in range(-nh, nh + 1):
        u = i / nh
        h = ray(xc + u * ends[1.0 if u >= 0 else -1.0], y0 - dr * (1 - u * u))
        if h is None:
            ctx.problems.error("champ grin: a ray along the new grin missed the head; the kit's smile is kept")
            return
        a = min(1.0, max(0.0, (abs(u) - (1 - fade)) / fade))
        a = a * a * (3 - 2 * a)
        pts.append(tuple(float(c) for c in h[0] + h[1] * rad * (0.35 * (1 - a) - sink * a)))
        radii.append(rad * (1 - (1 - er) * a))
    v, fc = kit.tube_pieces(pts, rad, resolution=1, radii=radii)
    tmp = kit.mesh_object("smile-regrin", [(v, fc, sm.get("material", "smile"))])
    tmp.data.transform(smile.matrix_world.inverted() @ tmp.matrix_world)
    old, new = smile.data, tmp.data
    bpy.data.objects.remove(tmp, do_unlink=True)
    smile.data = new
    bpy.data.meshes.remove(old)
    new.name = "smile"
    out = {"x_cm": xc, "left_cm": round(ends[1.0], 3), "right_cm": round(ends[-1.0], 3),
           "kit_half_cm": half, "points": len(pts), "triangles": sum(len(f) - 2 for f in fc)}
    ctx.meta["champ_grin"] = out
    kit.log("champ grin:", json.dumps(out))


def after_parts(kit, ctx):
    _fit_eyes(kit, ctx)
    _regrin(kit, ctx)
    _rebuild_key(kit, ctx)
    _texture_sets(kit, ctx)
    _face_paint(kit, ctx)
    _wear(kit, ctx)
    _triangles(kit, ctx)
    _wind_closed(kit, ctx)
