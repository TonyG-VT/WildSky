"""Tock (gearling.10), the lavender metronome on one wheel: the parts of its build the kit's spec fields don't cover.

tools/art/gearling_kit.py loads this module for art/3d/gearlings/specs/tock.json and calls its hooks:

after_tripo(kit, ctx)
  1. Material pass (the art director's: paint metal 0, trim metal 1 with roughness about 0.38). Tripo's
     metal-rough bake puts metal of 0.1-0.4 on the lavender paint and roughness 0.75-0.85 on the brass trim.
     Each face of the kept body is judged by its own texels: a face is brass when at least half of them pass
     the brass test of the art director's matfix preview (hue 25-55 degrees, saturation 0.30 or more, value
     0.35 or more); every other face is paint. Judging whole faces, not single texels, keeps the pale peach
     wear on the worn paint edges (it passes the hue test at saturation 0.31-0.45) as paint. Brass faces get
     metal 1 and roughness 0.38; paint faces metal 0 and keep their baked roughness (0.79-0.83, matte). The
     texels round each face's island take its class too, so texture filtering never mixes the two.
  2. Walnut patches. The remade wheel keeps Tripo's walnut grain: a strip for the tread and a square for the
     sides are painted into empty space of the same texture (one texture set per Gearling). They are resampled
     from a walnut piece of Tripo's own texture (the old wheel's tread, unused now) with its baked light and
     shade taken out (each texel's brightness divided by a blur of its neighbourhood), stretched to fit with the
     grain running round the wheel (no tiling or mirroring, so no repeating pattern), so the grain turns with
     the wheel without a lit side going round with it. The normal map is flat there and the metal-rough map
     metal 0, roughness 0.55 (satin walnut).
  3. The wheel well. Tripo's body is a hollow shell, and its wheel slot opens straight into it: Tripo's own
     wheel (an open partial disc) closed the slot by filling it. The new wheel needs clearance from the slot
     walls, so a plain dark lining is added inside the body round the top of the wheel (an arch 0.4 cm outside
     the brass hoops, side plates behind the slot walls, and flat plates where it meets the front notch's top
     and the bottom face at the back), and the kit's flat caps in the slot (a crumpled fill across the opening,
     which poked out behind the wheel) are deleted, as are Tripo's faces with a corner in tock.well.drop's boxes
     (six loose thin triangles hanging from the slot's back opening into the wheel's way, which read as fangs),
     and with tock.well.hidden, Tripo's slot faces lying wholly inside the new wheel's walnut core (bits of the
     slot's top ledges and old back end that the closed disc hides). The slot walls' corners that a sway of the body about the axle (up to tock.well.clear.sway_deg either way)
     would bring within clear.margin_cm of the wheel's sides move straight out sideways until they clear it (a
     few corners along the slot's top edge, by up to about 0.2 cm). Seen through the gaps beside the wheel, the
     well is a dark shadowed cavity instead of a view through the hollow body.
  4. Caps. The kit closes the holes the split leaves (old eye sockets, the old lids' arcs, the old pendulum
     mount's hole, the old key's hole) with flat caps that take one texel, which showed as pale flat patches
     on the face and the back; and Tripo's base colour and normal map still hold the removed parts' baked
     shading round each hole (the old brows, socket rings, the key collar's shadow, and a narrowing column up
     the back face above the old pendulum bracket). Each cap takes its rim's own texture mapping (an affine fit
     to the rim faces round it). Then every texel of the paint faces in the cap's plane within reach of it
     (tock.recap's reach, with longer reaches and boxes where a ghost runs further), and the cap's own texels
     that no other kept face uses, are solved afresh as a seamless fill (Poisson image editing, in the base
     colour, normal and metal-rough maps alike): the fill matches the clean surface exactly at its edge and
     takes its fine grain from the nearest unworn paint. Texels of brass faces, the walnut patches and the
     painted smile are never touched, and thin uncovered cracks between texture islands are bridged so no seam
     shows. A cap whose footprint lands on other faces' texels (or off the texture) gets its own patch, made
     the same way, in free texture space, so no other face changes. Last, Tripo's custom normals round each
     hole leaned toward the part that was there, so corners near each cap on faces in the cap's plane take the
     plane's normal, and the caps shade smooth.

build_wheel(kit, ctx, name, part)
  5. The wheel, remade as a closed disc (Tripo's is an open partial disc): a walnut core (tread and flat sides,
     mapped onto the walnut patches with Tripo's own material), two brass hoops round its edges (the design's
     brass rim) and a small brass cap at each end of the axle. Local x runs along the axle; it spins about x.

build_pendulum(kit, ctx, name, part)
  6. The pendulum and its mount, remade (Tripo's rod is thin and hangs from a bracket at 29-34 cm): a brass rod
     with a rectangular paddle weight at its top, on a ball knuckle at the hinge, which sits on a short brass
     boss and plate on the back face at the art director's kickstand height. Its top stands a little higher than
     the body's top, as the design says. It swings side to side about local z and folds down behind about
     local x (the perch pose, where it rests on the floor as a kickstand).

after_parts(kit, ctx)
  7. Checks, logged: where the pendulum's lowest point is in the perch pose (it should touch the floor) and the
     fold angle that would make it touch exactly; how close the slot walls' corners come to the wheel's sides, and
     the sway about the axle at which the first one reaches a side (Tripo's slot ledges and the slot's old back
     end, which reach inside the closed disc out of sight, are not counted). It also puts the
     perch pose's nodes in quaternion mode, which the kit's perched-footprint check needs (it writes
     rotation_quaternion before make_clips switches the nodes to quaternions, so the pose was ignored).

Spec values this module reads: tock.material_pass, tock.walnut, tock.well, tock.recap, tock.wheel,
tock.pendulum, and perch_pose. Lengths in kit centimetres (x = Tock's left, y up, z forward, origin at the
floor centre).
"""
import math
from collections import defaultdict

import bmesh
import bpy
import numpy as np
from mathutils import Vector, kdtree


def _cfg(ctx, key):
    return (ctx.spec.get("tock") or {}).get(key) or {}


# ------------------------------------------------------------------------------------------ textures
def _tripo_material(ctx):
    body = ctx.parts.get("body")
    if body is None:
        return None
    for m in body.data.materials:
        if m is not None and not m.get("kit_material") and m.node_tree:
            return m
    return None


def _images(kit, m):
    out = {}
    for node in m.node_tree.nodes:
        if node.type == "TEX_IMAGE" and node.image is not None and node.image.size[0] > 0:
            out.setdefault(kit._tex_role(node.image, [m]), node.image)
    return out


def _pixels(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)          # bottom row first, as Blender keeps them (row = v * h)


def _store(kit, img, a):
    img.pixels.foreach_set(np.ascontiguousarray(a, dtype=np.float32).ravel())
    kit._repack_png(img)


def _hsv(rgb):
    mx = rgb.max(-1)
    mn = rgb.min(-1)
    d = mx - mn
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0.0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    dd = np.maximum(d, 1e-6)
    h = np.where(mx == r, (g - b) / dd, np.where(mx == g, 2.0 + (b - r) / dd, 4.0 + (r - g) / dd))
    h = np.where(d > 1e-6, (h / 6.0) % 1.0 * 360.0, 0.0)
    return h, s, mx


def _tri_texels(P, w, h):
    """Texel (row, col) indices whose centres fall inside a triangle given in pixel units (x right, y up)."""
    x0 = max(int(math.floor(P[:, 0].min())), 0)
    x1 = min(int(math.ceil(P[:, 0].max())), w - 1)
    y0 = max(int(math.floor(P[:, 1].min())), 0)
    y1 = min(int(math.ceil(P[:, 1].max())), h - 1)
    if x1 < x0 or y1 < y0:
        return None
    gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    (ax, ay), (bx, by), (cx, cy) = P
    d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(d) < 1e-12:
        return None
    l1 = ((by - cy) * (gx - cx) + (cx - bx) * (gy - cy)) / d
    l2 = ((cy - ay) * (gx - cx) + (ax - cx) * (gy - cy)) / d
    m = (l1 >= -1e-6) & (l2 >= -1e-6) & (1 - l1 - l2 >= -1e-6)
    if not m.any():
        return None
    return (gy[m] - 0.5).astype(np.int64), (gx[m] - 0.5).astype(np.int64)


def _dilate(cls, steps):
    for _ in range(steps):
        un = cls < 0
        if not un.any():
            break
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sh = np.roll(cls, (dy, dx), axis=(0, 1))
            take = un & (sh >= 0)
            cls[take] = sh[take]
            un = cls < 0
    return cls


def _grow(mask, steps):
    out = mask.copy()
    for _ in range(steps):
        g = out.copy()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            g |= np.roll(out, (dy, dx), axis=(0, 1))
        out = g
    return out


def _uv_array(me):
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    return uv.reshape(-1, 2)


def _slots(me, m):
    """The material slots of the mesh that hold material m."""
    return {i for i, x in enumerate(me.materials) if x is not None and x.name == m.name}


def _cap_faces(me, uv, m):
    """The kit's caps: faces of the Tripo material whose loops all share one UV (a cap takes one texel)."""
    out = []
    slots = _slots(me, m)
    for p in me.polygons:
        if p.material_index not in slots:
            continue
        U = uv[p.loop_start:p.loop_start + p.loop_total]
        if np.abs(U - U[0]).max() < 1e-9:
            out.append(p.index)
    return out


def _material_pass(kit, ctx, m, imgs):
    """Returns the texel classes of the real (uncapped) faces before dilation: -1 none, 0 paint, 1 brass."""
    cfg = _cfg(ctx, "material_pass")
    test = cfg.get("brass_test", {})
    h_lo, h_hi = test.get("hue_deg", [25.0, 55.0])
    s_min = float(test.get("sat_min", 0.30))
    v_min = float(test.get("val_min", 0.35))
    share = float(cfg.get("brass_share", 0.5))
    rough_brass = float(cfg.get("brass_roughness", 0.38))
    metal_brass = float(cfg.get("brass_metal", 1.0))
    metal_paint = float(cfg.get("paint_metal", 0.0))
    bc_img, mr_img = imgs.get("basecolor"), imgs.get("metallic-roughness")
    if bc_img is None or mr_img is None:
        ctx.problems.error("tock: the Tripo material has no base colour or metal-rough texture for the material pass")
        return None
    bc = _pixels(bc_img)
    mr = _pixels(mr_img)
    if mr.shape[:2] != bc.shape[:2]:
        ctx.problems.error("tock: the base colour and metal-rough textures differ in size")
        return None
    H, W = bc.shape[:2]
    hh, ss, vv = _hsv(bc[..., :3].astype(np.float64))
    is_brass = (hh >= h_lo) & (hh <= h_hi) & (ss >= s_min) & (vv >= v_min)
    body = ctx.parts["body"]
    me = body.data
    uv = _uv_array(me)
    caps = set(_cap_faces(me, uv, m))
    slots = _slots(me, m)
    cls = np.full((H, W), -1, dtype=np.int8)
    counts = {0: 0, 1: 0}
    for p in me.polygons:
        if p.material_index not in slots or p.index in caps:
            continue
        li = list(p.loop_indices)
        P = uv[li] * [W, H]
        tris = [(P[0], P[k], P[k + 1]) for k in range(1, len(P) - 1)]
        rows, cols = [], []
        for t in tris:
            got = _tri_texels(np.array(t), W, H)
            if got is not None:
                rows.append(got[0])
                cols.append(got[1])
        if rows:
            r_ = np.concatenate(rows)
            c_ = np.concatenate(cols)
        else:
            cen = P.mean(0)
            r_ = np.array([min(max(int(cen[1]), 0), H - 1)])
            c_ = np.array([min(max(int(cen[0]), 0), W - 1)])
        k = 1 if is_brass[r_, c_].mean() >= share else 0
        cls[r_, c_] = k
        counts[k] += 1
    cov = cls.copy()
    _dilate(cls, int(cfg.get("dilate_px", 4)))
    before_paint = float(np.median(mr[cls == 0, 2])) if (cls == 0).any() else -1
    before_brass = (float(np.median(mr[cls == 1, 2])), float(np.median(mr[cls == 1, 1]))) if (cls == 1).any() else (-1, -1)
    mr[cls == 1, 1] = rough_brass
    mr[cls == 1, 2] = metal_brass
    mr[cls == 0, 2] = metal_paint
    _store(kit, mr_img, mr)
    kit.log(f"tock: material pass: {counts[1]} brass faces (metal {before_brass[0]:.2f} -> {metal_brass}, roughness "
            f"{before_brass[1]:.2f} -> {rough_brass}), {counts[0]} paint faces (metal {before_paint:.2f} -> {metal_paint}, "
            f"baked roughness kept); {int((cls == 1).sum())} brass and {int((cls == 0).sum())} paint texels")
    ctx.meta["tock_material_pass"] = {"brass_faces": counts[1], "paint_faces": counts[0], "brass_metal": metal_brass,
                                      "brass_roughness": rough_brass, "paint_metal": metal_paint}
    return cov


def _blur(a, sigma):
    r = max(1, int(3 * sigma))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    pad = np.pad(a, r, mode="reflect")
    out = np.apply_along_axis(lambda v: np.convolve(v, k, mode="same"), 0, pad)
    out = np.apply_along_axis(lambda v: np.convolve(v, k, mode="same"), 1, out)
    return out[r:-r, r:-r]


def _resample(a, rows, cols):
    """Bilinear resample of an (h, w, c) array to (rows, cols, c)."""
    h, w = a.shape[:2]

    def axis(n, m):
        x = (np.arange(n) + 0.5) * m / n - 0.5
        i0 = np.clip(np.floor(x).astype(np.int64), 0, m - 1)
        i1 = np.clip(i0 + 1, 0, m - 1)
        return i0, i1, np.clip(x - np.floor(x), 0.0, 1.0)

    y0, y1, fy = axis(rows, h)
    x0, x1, fx = axis(cols, w)
    top = a[y0][:, x0] * (1 - fx)[None, :, None] + a[y0][:, x1] * fx[None, :, None]
    bot = a[y1][:, x0] * (1 - fx)[None, :, None] + a[y1][:, x1] * fx[None, :, None]
    return top * (1 - fy)[:, None, None] + bot * fy[:, None, None]


def _rows_cols(rect, of_px, W, H, grow=0):
    """Top-first pixel rect [x0, y0, x1, y1] at of_px -> (row0, row1, col0, col1) in a bottom-first array."""
    f = W / float(of_px)
    x0, y0, x1, y1 = rect
    c0, c1 = int(round((x0 - grow) * f)), int(round((x1 + grow) * f))
    r0, r1 = H - int(round((y1 + grow) * f)), H - int(round((y0 - grow) * f))
    return max(r0, 0), min(r1, H), max(c0, 0), min(c1, W)


def _uv_rect(rect, of_px, inset=1.5):
    x0, y0, x1, y1 = rect
    return ((x0 + inset) / of_px, (x1 - inset) / of_px, 1.0 - (y1 - inset) / of_px, 1.0 - (y0 + inset) / of_px)


def _paint_walnut(kit, ctx, imgs):
    cfg = _cfg(ctx, "walnut")
    of_px = float(cfg.get("of_px", 1024))
    grow = int(cfg.get("margin_px", 3))
    bc_img = imgs.get("basecolor")
    nm_img = imgs.get("normal")
    mr_img = imgs.get("metallic-roughness")
    bc = _pixels(bc_img)
    H, W = bc.shape[:2]
    r0, r1, c0, c1 = _rows_cols(cfg["source_px"], of_px, W, H)
    src = bc[r0:r1, c0:c1, :3].astype(np.float64)
    if cfg.get("grain_along", "y") == "y":
        src = np.transpose(src, (1, 0, 2))       # the grain then runs along the columns (u)
    lum = src.mean(-1)
    g = lum / np.maximum(_blur(lum, float(cfg.get("blur_px", 6))), 1e-4)
    lo, hi = cfg.get("contrast", [0.82, 1.18])
    g = np.clip(g, lo, hi)
    med = np.median(src.reshape(-1, 3), 0)
    tile = med[None, None, :] * g[..., None]
    nm = _pixels(nm_img) if nm_img is not None else None
    mr = _pixels(mr_img) if mr_img is not None else None
    rough = float(cfg.get("roughness", 0.55))
    for key in ("tread_px", "side_px"):
        a0, a1, b0, b1 = _rows_cols(cfg[key], of_px, W, H, grow)
        region = bc[a0:a1, b0:b1, :3]
        if region.size == 0 or float(region.max()) > 0.05:
            ctx.problems.error(f"tock: walnut patch {key} {cfg[key]} is not empty texture space "
                               f"(brightest texel {float(region.max()) if region.size else -1:.3f})")
            continue
        bc[a0:a1, b0:b1, :3] = _resample(tile, a1 - a0, b1 - b0)
        bc[a0:a1, b0:b1, 3] = 1.0
        if nm is not None:
            nm[a0:a1, b0:b1] = (0.5, 0.5, 1.0, 1.0)
        if mr is not None:
            mr[a0:a1, b0:b1, 0] = 1.0
            mr[a0:a1, b0:b1, 1] = rough
            mr[a0:a1, b0:b1, 2] = 0.0
    _store(kit, bc_img, bc)
    if nm is not None:
        _store(kit, nm_img, nm)
    if mr is not None:
        _store(kit, mr_img, mr)
    kit.log(f"tock: walnut patches resampled from texels {cfg['source_px']} ({tile.shape[0]} x {tile.shape[1]}, median "
            f"colour {[round(float(x), 3) for x in med]}, grain {lo}-{hi}) into {cfg['tread_px']} and {cfg['side_px']}")


# ------------------------------------------------------------------------------------------ the wheel well
def _well(kit, ctx):
    c = _cfg(ctx, "well")
    if not c:
        return
    body = ctx.parts["body"]
    me = body.data
    m = _tripo_material(ctx)
    M = body.matrix_world.copy()
    Mi = M.inverted()
    bvh, _ = kit.bvh_of([body])
    wc = _cfg(ctx, "wheel")
    Cy, Cz = float(wc["center"][1]), float(wc["center"][2])
    Rw = float(c["radius"])
    Xs = float(c["half_width"])
    yf, zf = float(c["front_y"]), float(c["front_z"])
    yb, zb = float(c["back_y"]), float(c["back_z"])
    lift = float(c.get("bottom_lift", 0.1))
    yc = float(c.get("fan_y", 9.4))
    nseg = int(c.get("segments", 24))
    lo, hi = np.array(c["cap_box"][0], float), np.array(c["cap_box"][1], float)

    # 1. the kit's caps inside the slot
    uv = _uv_array(me)
    caps = _cap_faces(me, uv, m)
    kill_idx = []
    for fi in caps:
        cen = np.array(kit.K(M @ me.polygons[fi].center))
        if (cen >= lo).all() and (cen <= hi).all():
            kill_idx.append(fi)
    n_caps = len(kill_idx)
    # 1b. Tripo's loose flaps hanging below the bottom face into the wheel's way: every Tripo face with a corner
    # inside one of the drop boxes
    drops = [(np.array(b["box"][0], float), np.array(b["box"][1], float)) for b in c.get("drop", [])]
    dropped = []
    if drops:
        slots = _slots(me, m)
        capset = set(caps)
        for p in me.polygons:
            if p.index in capset or p.material_index not in slots:
                continue
            P = np.array([kit.K(M @ me.vertices[v].co) for v in p.vertices])
            if any(((P >= a) & (P <= b)).all(1).any() for a, b in drops):
                dropped.append(p.index)
        kill_idx += dropped
        if dropped:
            P = np.array([kit.K(M @ me.polygons[f].center) for f in dropped])
            kit.log(f"tock: wheel well: dropped {len(dropped)} Tripo faces hanging into the wheel's way (centres "
                    f"x {P[:, 0].min():.2f} to {P[:, 0].max():.2f}, y {P[:, 1].min():.2f} to {P[:, 1].max():.2f}, "
                    f"z {P[:, 2].min():.2f} to {P[:, 2].max():.2f} cm)")
    # 1b'. Tripo's slot faces lying wholly inside the new wheel's walnut core (a cylinder, so every corner inside
    # means the whole face is), out of sight inside the closed disc
    hid = c.get("hidden") or {}
    hidden = []
    if hid:
        wc = _cfg(ctx, "wheel")
        e = float(hid.get("inset_cm", 0.02))
        hx, hrad = float(wc["half_width"]) - e, float(wc["tread_radius"]) - e
        wy, wz = float(wc["center"][1]), float(wc["center"][2])
        slots = _slots(me, m)
        skip = set(caps) | set(kill_idx)
        for p in me.polygons:
            if p.index in skip or p.material_index not in slots:
                continue
            P = np.array([kit.K(M @ me.vertices[v].co) for v in p.vertices])
            if (np.abs(P[:, 0]) <= hx).all() and (np.hypot(P[:, 1] - wy, P[:, 2] - wz) <= hrad).all():
                hidden.append(p.index)
        kill_idx += hidden
        kit.log(f"tock: wheel well: dropped {len(hidden)} Tripo faces lying wholly inside the wheel's walnut core")
    # 2. where the bottom face is under the side plates (before anything changes)
    zs = list(np.linspace(zf, zb, max(2, int(math.ceil(abs(zf - zb) / 1.0)) + 1)))
    bottoms = {}
    for s in (-1.0, 1.0):
        ys, last = [], None
        for z in zs:
            hit = bvh.ray_cast(kit.B([s * Xs, -2.0, z]), kit.Bd([0, 1, 0]), 0.3)
            y = kit.K(hit[0])[1] + lift if hit[0] is not None else last
            if y is None:
                y = Cy
            ys.append(y)
            last = y
        bottoms[s] = ys

    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    kill = [bm.faces[i] for i in kill_idx]
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    # 1c. corners of Tripo's slot walls that a sway of the body about the axle (up to clear.sway_deg either way)
    # would bring within clear.margin_cm of the wheel's sides move straight out sideways until they clear it
    cl = c.get("clear") or {}
    pushed, most = 0, 0.0
    if cl:
        gap, (gy, gz), Rr = _wheel_gap(ctx)
        A = math.radians(float(cl.get("sway_deg", 3.5)))
        margin = float(cl.get("margin_cm", 0.05))
        tri = _slots(me, m)
        for v in {v for f in bm.faces if f.material_index in tri for v in f.verts}:
            p = np.array(kit.K(M @ v.co))
            x, h, z = p[0], p[1] - gy, p[2] - gz
            if abs(x) > 5.0 or math.hypot(h, z) > Rr + 0.3 or gap(x, h, z) <= 0:
                continue
            moved = 0.0
            for _ in range(6):
                worst = min(float(gap(*_swayed(x, h, sg * A), z)) for sg in (1, -1))
                if worst >= margin:
                    break
                d = (margin - worst) / math.cos(A) + 1e-4
                x += math.copysign(d, x)
                moved += d
            if moved:
                p[0] = x
                v.co = Mi @ kit.B(list(p))
                pushed += 1
                most = max(most, moved)
        kit.log(f"tock: wheel well: moved {pushed} corners of the slot walls sideways (up to {most:.2f} cm) so a "
                f"sway of {math.degrees(A):.1f} deg about the axle leaves them {margin} cm from the wheel's sides")
    mat = kit.material(c.get("material", "tock-well"))
    names = [x.name if x else None for x in me.materials]
    if mat.name not in names:
        me.materials.append(mat)
        names.append(mat.name)
    mi = names.index(mat.name)
    uvl = bm.loops.layers.uv.active

    def V(p):
        return bm.verts.new(Mi @ kit.B(p))

    def face(pts_kit, want, smooth=False, verts=None):
        """A face from kit points (or given verts at those points), turned so its normal points along `want`
        (a kit vector or a function of the face's centre). None for a face with no area."""
        a, b, c3 = (Vector(p) for p in pts_kit[:3])
        if len(pts_kit) == 3 and (b - a).cross(c3 - a).length < 1e-6:
            return None
        vs = verts if verts is not None else [V(p) for p in pts_kit]
        f = bm.faces.new(vs)
        f.normal_update()
        n = Vector(kit.Kd(M.to_3x3() @ f.normal))
        cen = Vector([sum(p[i] for p in pts_kit) / len(pts_kit) for i in range(3)])
        w = want(cen) if callable(want) else Vector(want)
        if n.dot(w) < 0:
            f.normal_flip()
        f.material_index = mi
        f.smooth = smooth
        for lp in f.loops:
            lp[uvl].uv = (0.0, 0.0)
        return f

    phf = math.asin(max(-1.0, min(1.0, (yf - Cy) / Rw)))
    phb = math.pi - math.asin(max(-1.0, min(1.0, (yb - Cy) / Rw)))
    phis = [phf + (phb - phf) * i / nseg for i in range(nseg + 1)]
    arc = [(Cz + Rw * math.cos(p), Cy + Rw * math.sin(p)) for p in phis]      # (z, y) from the front end to the back

    def to_axle(cen):
        return Vector((0.0, Cy - cen.y, Cz - cen.z))

    made = 0
    ring = [(V([-Xs, y, z]), V([Xs, y, z])) for z, y in arc]       # shared, so the arch shades smooth
    for i in range(nseg):
        (za, ya), (zb_, yb_) = arc[i], arc[i + 1]
        face([[-Xs, ya, za], [Xs, ya, za], [Xs, yb_, zb_], [-Xs, yb_, zb_]], to_axle, smooth=True,
             verts=[ring[i][0], ring[i][1], ring[i + 1][1], ring[i + 1][0]])
        made += 1
    z_front_end, z_back_end = arc[0][0], arc[-1][0]
    face([[-Xs, yf, z_front_end], [Xs, yf, z_front_end], [Xs, yf, zf], [-Xs, yf, zf]], (0, -1, 0))
    face([[-Xs, yb, z_back_end], [Xs, yb, z_back_end], [Xs, yb, zb], [-Xs, yb, zb]], (0, -1, 0))
    made += 2
    for s in (-1.0, 1.0):
        outline = [(z, y) for z, y in zip(zs, bottoms[s])]                     # bottom, front to back
        if bottoms[s][-1] < yb:
            outline.append((zb, yb))
        outline += [(z, y) for z, y in reversed(arc)]                        # the arch, back end to front end
        outline.append((zf, yf))
        x = s * Xs
        for k in range(len(outline)):
            (z0, y0), (z1, y1) = outline[k], outline[(k + 1) % len(outline)]
            if abs(z0 - z1) + abs(y0 - y1) < 1e-6:
                continue
            if face([[x, yc, Cz], [x, y0, z0], [x, y1, z1]], (-s, 0, 0)) is not None:
                made += 1
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    me.update()
    kit.log(f"tock: wheel well: deleted {n_caps} kit cap faces in the slot; lining of {made} faces "
            f"(arch r {Rw} cm about the axle, {2 * Xs} cm wide, from y {yb} at the back to y {yf} at the front notch)")
    ctx.meta["tock_well"] = {"caps_deleted": n_caps, "flaps_dropped": len(dropped), "hidden_dropped": len(hidden),
                             "corners_moved": pushed,
                             "most_moved_cm": round(most, 3), "faces": made, "radius_cm": Rw, "width_cm": 2 * Xs}


def _wheel_gap(ctx):
    """gap(x, h, z): the sideways distance (kit cm) from a point to the wheel's solid (walnut core, brass hoops,
    axle caps), with h its height above the axle and z its distance in front of it; inf past the wheel's rim.
    Also the axle's (y, z) and the rim's radius."""
    c = _cfg(ctx, "wheel")
    Rt, R, Hw = float(c["tread_radius"]), float(c["hoop_radius"]), float(c["half_width"])
    r_in = float(c.get("hoop_inner_radius", R - 0.85))
    Hh = Hw + float(c.get("hoop_proud", 0.1))
    hr, Hc = float(c.get("hub_radius", 1.5)), Hw + float(c.get("hub_proud", 0.2))

    def gap(x, h, z):
        r = np.hypot(h, z)
        half = np.where(r <= hr, Hc, np.where(r <= Rt, np.where(r >= r_in, Hh, Hw), Hh))
        return np.where(r <= R, np.abs(x) - half, np.inf)

    return gap, (float(c["center"][1]), float(c["center"][2])), R


def _swayed(x, h, a):
    """(x, h) after a turn of a radians about the forward axis through the axle (+ tips the top toward -x)."""
    return x * math.cos(a) - h * math.sin(a), x * math.sin(a) + h * math.cos(a)


# ------------------------------------------------------------------------------------------ the caps
def _tri_bary(P, w, h):
    """Like _tri_texels, but rows and cols may fall outside the texture, and it also gives each texel's
    barycentric weights (n, 3)."""
    x0 = int(math.floor(P[:, 0].min()))
    x1 = int(math.ceil(P[:, 0].max()))
    y0 = int(math.floor(P[:, 1].min()))
    y1 = int(math.ceil(P[:, 1].max()))
    if x1 - x0 > w or y1 - y0 > h:
        return None
    gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    (ax, ay), (bx, by), (cx, cy) = P
    d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(d) < 1e-12:
        return None
    l1 = ((by - cy) * (gx - cx) + (cx - bx) * (gy - cy)) / d
    l2 = ((cy - ay) * (gx - cx) + (ax - cx) * (gy - cy)) / d
    l3 = 1.0 - l1 - l2
    k = (l1 >= -1e-6) & (l2 >= -1e-6) & (l3 >= -1e-6)
    if not k.any():
        return None
    return (gy[k] - 0.5).astype(np.int64), (gx[k] - 0.5).astype(np.int64), np.stack([l1[k], l2[k], l3[k]], 1)


def _poly_texels(P, vs, co, W, H):
    """Texels of a polygon given in pixel units (rows, cols, and with co each texel's 3D point, or None)."""
    R, C, X = [], [], []
    for j in range(1, len(P) - 1):
        got = _tri_bary(np.array([P[0], P[j], P[j + 1]]), W, H)
        if got is None:
            continue
        R.append(got[0])
        C.append(got[1])
        if co is not None:
            X.append(got[2] @ co[[vs[0], vs[j], vs[j + 1]]])
    if not R:
        return None
    return np.concatenate(R), np.concatenate(C), (np.concatenate(X) if co is not None else None)


def _win(a, r0, r1, c0, c1):
    """a[r0:r1, c0:c1], with zeros where the window leaves the array."""
    H, W = a.shape[:2]
    out = np.zeros((r1 - r0, c1 - c0) + a.shape[2:], dtype=a.dtype)
    a0, a1, b0, b1 = max(r0, 0), min(r1, H), max(c0, 0), min(c1, W)
    if a1 > a0 and b1 > b0:
        out[a0 - r0:a1 - r0, b0 - c0:b1 - c0] = a[a0:a1, b0:b1]
    return out


def _nb(a):
    """The four 4-neighbour shifts of a 2D or 3D array (zeros beyond its edge)."""
    p = np.pad(a, ((1, 1), (1, 1)) + ((0, 0),) * (a.ndim - 2))
    return p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:]


def _poisson(X, U, Dm, S, base=None, iters=4000, tol=1e-6):
    """Seamless fill (Poisson image editing). Inside U it solves for values whose 4-neighbour differences match
    those of the guidance S (its fine grain), with X's values at Dm as the boundary; a neighbour in neither set is
    a free (Neumann) edge, so nothing outside the two sets bleeds in. Parts of U that touch no Dm take S plus base
    (the Dm mean when base is None). X, S: (h, w, c) arrays; U, Dm: (h, w) bool. Returns (X, iterations, relative
    residual)."""
    U = U & ~Dm
    out = X.copy()
    if not U.any():
        return out, 0, 0.0
    if base is None:
        base = X[Dm].mean(0) if Dm.any() else np.zeros(X.shape[2])
    reach = U & np.logical_or.reduce([n for n in _nb(Dm)])
    while True:
        nxt = (reach | np.logical_or.reduce([n for n in _nb(reach)])) & U
        if nxt.sum() == reach.sum():
            break
        reach = nxt
    lone = U & ~reach
    if lone.any():
        out[lone] = S[lone] + base
        U = reach
        Dm = Dm | lone
        if not U.any():
            return out, 0, 0.0
    cpl = (U | Dm).astype(np.float64)
    cn = _nb(cpl)
    Uf = U.astype(np.float64)[..., None]
    diag = (sum(cn) * U)[..., None] + 1e-9
    Sn = _nb(S)
    b = sum(c[..., None] * (S - s) for c, s in zip(cn, Sn)) + sum(_nb(out * Dm[..., None]))
    b = b * Uf

    def A(x):
        return diag * x - sum(_nb(x)) * Uf

    x = (S + base) * Uf
    r = b - A(x)
    z = r / diag
    p = z.copy()
    rz = (r * z).sum((0, 1))
    bn = np.sqrt((b * b).sum((0, 1))) + 1e-12
    res = np.sqrt((r * r).sum((0, 1))) / bn
    it = 0
    while it < iters and res.max() > tol:
        it += 1
        Ap = A(p)
        alpha = rz / ((p * Ap).sum((0, 1)) + 1e-30)
        x += alpha * p
        r -= alpha * Ap
        res = np.sqrt((r * r).sum((0, 1))) / bn
        z = r / diag
        rz2 = (r * z).sum((0, 1))
        p = z + (rz2 / (rz + 1e-30)) * p
        rz = rz2
    out[U] = x[U]
    return out, it, float(res.max())


def _fit_spot(occ_fft, shape, H, W, r0, c0):
    """The offset nearest (r0, c0) where shape's True texels all miss the mask whose FFT is occ_fft, or None."""
    bh, bw = shape.shape
    if bh >= H or bw >= W:
        return None
    K = np.zeros((H, W))
    K[:bh, :bw] = shape
    corr = np.fft.irfft2(occ_fft * np.conj(np.fft.rfft2(K)), s=(H, W))
    valid = np.zeros((H, W), dtype=bool)
    valid[:H - bh + 1, :W - bw + 1] = True
    cand = np.argwhere(valid & (corr < 0.5))
    if not len(cand):
        return None
    d2 = (cand[:, 0] - r0) ** 2 + (cand[:, 1] - c0) ** 2
    return tuple(int(v) for v in cand[int(np.argmin(d2))])


def _grain(orig, clean, rr, cc, h, w, sigma):
    """The fine grain of the textures at [rr:rr+h, cc:cc+w]: each channel minus its blur over the clean texels
    there (so neither baked light nor anything outside the clean paint comes along), clipped to 4 MADs."""
    Mc = clean[rr:rr + h, cc:cc + w].astype(np.float64)
    bm = np.maximum(_blur(Mc, sigma), 1e-3)
    S = np.concatenate([a[rr:rr + h, cc:cc + w, :3].astype(np.float64) for a in orig], 2)
    for k in range(S.shape[2]):
        S[..., k] = S[..., k] - _blur(S[..., k] * Mc, sigma) / bm
        v = S[..., k][Mc > 0]
        if len(v):
            mad = float(np.median(np.abs(v - np.median(v)))) + 1e-4
            S[..., k] = np.clip(S[..., k], -4 * mad, 4 * mad)
    return S * (Mc > 0)[..., None]


def _recap(kit, ctx, m, imgs, cov):
    """Paints the old holes and the ghosts round them out of the texture, seamlessly. Each cap takes its rim's
    own texture mapping (fitted to the rim faces round it). Then every texel of the paint faces in the cap's plane
    within reach of it (and the hole's own texels that no other kept face uses) is solved afresh as a seamless fill
    (Poisson image editing): it matches the clean surface round the region exactly at its edge and takes its fine
    grain from the nearest unworn paint, in the base colour, normal and metal-rough maps alike. A cap whose
    footprint lands on other faces' texels (or off the texture) is moved to its own patch in free texture space,
    made the same way, so no other face changes."""
    cfg = _cfg(ctx, "recap")
    if cov is None or cfg.get("off"):
        return
    body = ctx.parts["body"]
    me = body.data
    uv = _uv_array(me)
    caps = _cap_faces(me, uv, m)
    if not caps:
        return
    roles = [r for r in ("basecolor", "normal", "metallic-roughness") if imgs.get(r) is not None]
    arrs = {r: _pixels(imgs[r]) for r in roles}
    orig = [arrs[r].copy() for r in roles]
    bc = arrs["basecolor"]
    H, W = bc.shape[:2]
    CM = kit.CM
    tol_px = float(cfg.get("rim_tolerance_px", 2.0))
    plane = float(cfg.get("plane_cm", 0.4)) * CM
    cos_max = math.cos(math.radians(float(cfg.get("face_deg", 30.0))))
    pad = int(cfg.get("pad_px", 4))
    inset = int(cfg.get("source_inset_px", 2))
    sigma = float(cfg.get("grain_blur_px", 1.5))
    crack = int(cfg.get("crack_px", 3))
    Mw = body.matrix_world
    M3 = np.array(Mw.to_3x3())
    Mt = np.array(Mw.translation)

    def to_kit(P):
        Q = np.asarray(P) @ M3.T + Mt
        return np.stack([Q[:, 0], Q[:, 2], -Q[:, 1]], 1) / CM

    hh, ss, _ = _hsv(bc[..., :3].astype(np.float64))
    wear = ((hh < 70) | (hh > 330)) & (ss > float(cfg.get("wear_sat", 0.18)))
    capset = set(caps)
    slots = _slots(me, m)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    fc = np.empty(len(me.polygons) * 3)
    me.polygons.foreach_get("center", fc)
    fc = fc.reshape(-1, 3)
    fn = np.empty(len(me.polygons) * 3)
    me.polygons.foreach_get("normal", fn)
    fn = fn.reshape(-1, 3)
    frad = np.array([max(np.linalg.norm(co[v] - fc[p.index]) for v in p.vertices) for p in me.polygons])

    def face_px(f, U=None):
        p = me.polygons[f]
        return (uv if U is None else U)[p.loop_start:p.loop_start + p.loop_total] * [W, H], list(p.vertices)

    # which kept face owns each texel (with a 1 px fringe), and each face's class (0 paint, 1 brass) from the
    # material pass's texel classes
    owner = np.full((H, W), -1, dtype=np.int64)
    fcls = {}
    kept = [p.index for p in me.polygons if p.material_index in slots and p.index not in capset]
    for f in kept:
        P, vs = face_px(f)
        got = _poly_texels(P, vs, None, W, H)
        if got is None:
            continue
        r, c, _ = got
        k = (r >= 0) & (r < H) & (c >= 0) & (c < W)
        if not k.any():
            continue
        r, c = r[k], c[k]
        owner[r, c] = f
        v = cov[r, c]
        fcls[f] = 1 if (v == 1).mean() >= 0.5 else 0
    owner_core = owner.copy()
    un = owner < 0
    for sh in [np.roll(owner, d, axis=(0, 1)) for d in ((1, 0), (-1, 0), (0, 1), (0, -1))]:
        take = un & (sh >= 0)
        owner[take] = sh[take]
        un = owner < 0
    reserved = np.zeros((H, W), dtype=bool)
    wal = _cfg(ctx, "walnut")
    for key in ("tread_px", "side_px"):
        if key in wal:
            a0, a1, b0, b1 = _rows_cols(wal[key], float(wal.get("of_px", 1024)), W, H, int(wal.get("margin_px", 3)) + 2)
            reserved[a0:a1, b0:b1] = True
    protect = [(np.array(b["box"][0], float), np.array(b["box"][1], float)) for b in cfg.get("protect", []) if "box" in b]

    def protected(Kp):
        out = np.zeros(len(Kp), dtype=bool)
        for lo, hi in protect:
            out |= np.all((Kp >= lo) & (Kp <= hi), axis=1)
        return out

    def reach_for(kc):
        """The reach for the cap at kc (kit cm), and any extra boxes (kit cm) its region also covers."""
        for rule in cfg.get("reach", []):
            if np.linalg.norm(np.array(kc) - np.array(rule["near"], float)) <= float(rule.get("radius_cm", 1.0)):
                boxes = [(np.array(b[0], float), np.array(b[1], float)) for b in rule.get("boxes", [])]
                return float(rule.get("reach_cm", cfg.get("reach_cm", 1.0))), boxes
        return float(cfg.get("reach_cm", 1.0)), []

    def in_boxes(Kp, boxes, grow_cm=0.0):
        out = np.zeros(len(Kp), dtype=bool)
        for lo, hi in boxes:
            out |= np.all((Kp >= lo - grow_cm) & (Kp <= hi + grow_cm), axis=1)
        return out

    # the caps, grouped by shared vertices
    parent = {f: f for f in caps}

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    first = {}
    for f in caps:
        for v in me.polygons[f].vertices:
            if v in first:
                ra, rb = find(f), find(first[v])
                if ra != rb:
                    parent[ra] = rb
            else:
                first[v] = f
    groups = defaultdict(list)
    for f in caps:
        groups[find(f)].append(f)
    kd = kdtree.KDTree(len(co))
    for i, c in enumerate(co):
        kd.insert(c, i)
    kd.balance()
    vert_faces = defaultdict(list)
    for f in kept:
        for v in me.polygons[f].vertices:
            vert_faces[v].append(f)
    loop_v = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get("vertex_index", loop_v)
    uvd = me.uv_layers.active.data
    kept_arr = np.array(kept, dtype=np.int64)
    paint_kept = np.array([fcls.get(int(f), -1) == 0 for f in kept_arr])
    plans = []
    flat = []

    # 1. plan each cap: rim mapping, footprint, the paint round it within reach
    for g in groups.values():
        vs = sorted({v for f in g for v in me.polygons[f].vertices})
        P = co[vs]
        cen = P.mean(0)
        _, _, Vt = np.linalg.svd(P - cen)
        e1, e2, n = Vt[0], Vt[1], Vt[2]
        if (fn[g] @ n).mean() < 0:
            n = -n
        rad = float(np.linalg.norm(P - cen, axis=1).max())
        flat.append((cen, n, rad, list(g)))
        kc = [round(float(x), 2) for x in to_kit(cen[None])[0]]

        def st(X):
            return np.stack([(X - cen) @ e1, (X - cen) @ e2, np.ones(len(X))], 1)

        rim = set()
        for v in vs:
            for _, idx, _ in kd.find_range(Vector(co[v]), 1e-6):
                rim.update(vert_faces.get(idx, []))
        if not rim:
            ctx.problems.warn(f"tock: cap at {kc} has no rim faces; left as the kit made it")
            continue
        Lf, Ll = [], []
        for f in sorted(rim):
            p = me.polygons[f]
            for li in range(p.loop_start, p.loop_start + p.loop_total):
                Lf.append(f)
                Ll.append(li)
        Lf, Ll = np.array(Lf), np.array(Ll)
        Sx = st(co[loop_v[Ll]])
        Lu = uv[Ll]
        best = None
        for f in sorted(rim):
            mk = Lf == f
            if mk.sum() < 3:
                continue
            A, *_ = np.linalg.lstsq(Sx[mk], Lu[mk], rcond=None)
            err = np.linalg.norm((Sx @ A - Lu) * [W, H], axis=1)
            score = int((err < tol_px).sum())
            if best is None or score > best[0]:
                best = (score, A, err < tol_px)
        if best is None:
            ctx.problems.warn(f"tock: no rim face of the cap at {kc} fits a texture mapping; left as the kit made it")
            continue
        _, A, inl = best
        if inl.sum() >= 3:
            A, *_ = np.linalg.lstsq(Sx[inl], Lu[inl], rcond=None)
        lis = [li for f in g for li in range(me.polygons[f].loop_start, me.polygons[f].loop_start + me.polygons[f].loop_total)]
        Ucap = st(co[loop_v[lis]]) @ A
        for li, q in zip(lis, Ucap):
            uvd[li].uv = (float(q[0]), float(q[1]))
        capuv = uv.copy()
        capuv[lis] = Ucap
        Fr, Fc = [], []
        for f in g:
            Pp, vv = face_px(f, capuv)
            got = _poly_texels(Pp, vv, None, W, H)
            if got is not None:
                Fr.append(got[0])
                Fc.append(got[1])
        if not Fr:
            continue
        Fr, Fc = np.concatenate(Fr), np.concatenate(Fc)
        reach, xboxes = reach_for(kc)
        R = rad + reach * CM
        d = fc[kept_arr] - cen
        hf = d @ n
        rf = np.linalg.norm(d - hf[:, None] * n, axis=1)
        inplane = paint_kept & (np.abs(hf) < plane) & ((fn[kept_arr] @ n) > cos_max)
        fk = to_kit(fc[kept_arr])
        rmin = rf - frad[kept_arr]          # the nearest any part of each face comes, near enough
        near = kept_arr[inplane & ((rmin < R + 0.2 * CM) | in_boxes(fk, xboxes, 1.5))]
        good_ids = kept_arr[inplane & ((rmin < R + 3.0 * CM) | in_boxes(fk, xboxes, 3.0))]
        Tr, Tc, nprot = [], [], 0
        for f in near:
            Pp, vv = face_px(int(f))
            got = _poly_texels(Pp, vv, co, W, H)
            if got is None:
                continue
            r, c, X = got
            dx = X - cen
            ht = dx @ n
            rt = np.linalg.norm(dx - ht[:, None] * n, axis=1)
            k = ((rt <= R) | in_boxes(to_kit(X), xboxes)) & (np.abs(ht) < plane) & (r >= 0) & (r < H) & (c >= 0) & (c < W)
            if protect and k.any():
                pr = protected(to_kit(X))
                nprot += int((k & pr).sum())
                k &= ~pr
            k[k] &= ~reserved[r[k], c[k]]
            Tr.append(r[k])
            Tc.append(c[k])
        Tr = np.concatenate(Tr) if Tr else np.zeros(0, np.int64)
        Tc = np.concatenate(Tc) if Tc else np.zeros(0, np.int64)
        ck = (cov[Tr, Tc] == 0) & ~wear[Tr, Tc]
        if ck.sum() >= 8:
            base = np.median(np.concatenate([a[Tr[ck], Tc[ck], :3] for a in orig], 1), 0)
        else:
            base = np.median(np.concatenate([a[cov == 0][:, :3] for a in orig], 1), 0)
        plans.append({"g": list(g), "kc": kc, "lis": lis, "F": (Fr, Fc), "T": (Tr, Tc), "near": set(int(x) for x in near),
                      "good": set(int(x) for x in good_ids), "reach": reach, "size": sorted((P.max(0) - P.min(0)) / CM)[1:],
                      "fit": f"{int(inl.sum())}/{len(Ll)}", "protected": nprot, "base": base})

    if not plans:
        return
    # the clean paint the grain may come from: unworn paint texels, away from every region being repainted
    clean = (cov == 0) & ~wear & ~reserved
    repair = np.zeros((H, W), dtype=bool)
    for pl in plans:
        for r, c in (pl["F"], pl["T"]):
            k = (r >= 0) & (r < H) & (c >= 0) & (c < W)
            repair[r[k], c[k]] = True
    repair = _grow(repair, 6)
    bad = _grow(~clean | repair, inset)
    bad_fft = np.fft.rfft2(bad.astype(np.float64))
    good_src = clean & ~bad

    def guidance(shape, r0, c0, h, w):
        spot = _fit_spot(bad_fft, shape, H, W, max(r0, 0), max(c0, 0))
        if spot is not None:
            return _grain(orig, good_src, spot[0], spot[1], h, w, sigma), (spot[1] - c0, spot[0] - r0)
        sq = np.ones((32, 32), dtype=bool)
        spot = _fit_spot(bad_fft, sq, H, W, max(r0, 0), max(c0, 0))
        if spot is None:
            return np.zeros((h, w, 3 * len(roles))), None
        tile = _grain(orig, good_src, spot[0], spot[1], 32, 32, sigma)
        reps = (h // 32 + 1, w // 32 + 1, 1)
        return np.tile(tile, reps)[:h, :w], ("tiled", spot[1] - c0, spot[0] - r0)

    def stack(r0, r1, c0, c1):
        return np.concatenate([_win(arrs[r][..., :3].astype(np.float64), r0, r1, c0, c1) for r in roles], 2)

    def write(Xw, mask, r0, c0, dr=0, dc=0):
        """Writes Xw's texels under mask (window coords) to the atlas at (r0 + dr, c0 + dc) + (i, j)."""
        ii, jj = np.nonzero(mask)
        rr, cc = ii + r0 + dr, jj + c0 + dc
        k = (rr >= 0) & (rr < H) & (cc >= 0) & (cc < W)
        ii, jj, rr, cc = ii[k], jj[k], rr[k], cc[k]
        for q, r in enumerate(roles):
            arrs[r][rr, cc, :3] = np.clip(Xw[ii, jj, 3 * q:3 * q + 3], 0.0, 1.0)
            arrs[r][rr, cc, 3] = 1.0
            if r == "normal":
                v = arrs[r][rr, cc, :3] * 2.0 - 1.0
                v /= np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6)
                arrs[r][rr, cc, :3] = v * 0.5 + 0.5

    def isin_ids(ow, ids):
        return np.isin(ow, np.fromiter(ids, dtype=np.int64)) if ids else np.zeros(ow.shape, dtype=bool)

    # 2. solve each cap's region, window by window (texels of other UV charts get windows of their own)
    for pl in plans:
        Fr, Fc = pl["F"]
        Tr, Tc = pl["T"]
        boxes = []
        if len(Tr):
            B = 16
            gh, gw = H // B + 1, W // B + 1
            occb = np.zeros((gh, gw), dtype=bool)
            occb[Tr // B, Tc // B] = True
            lab = np.full((gh, gw), -1, dtype=np.int64)
            nlab = 0
            for i0, j0 in np.argwhere(occb):
                if lab[i0, j0] >= 0:
                    continue
                todo = [(int(i0), int(j0))]
                lab[i0, j0] = nlab
                while todo:
                    i, j = todo.pop()
                    for di in (-1, 0, 1):
                        for dj in (-1, 0, 1):
                            a, b = i + di, j + dj
                            if 0 <= a < gh and 0 <= b < gw and occb[a, b] and lab[a, b] < 0:
                                lab[a, b] = nlab
                                todo.append((a, b))
                nlab += 1
            tl = lab[Tr // B, Tc // B]
            for q in range(nlab):
                k = tl == q
                boxes.append([int(Tr[k].min()) - 9, int(Tr[k].max()) + 10, int(Tc[k].min()) - 9, int(Tc[k].max()) + 10, False])
        if len(Fr):
            fb = [int(Fr.min()) - pad - 9, int(Fr.max()) + pad + 10, int(Fc.min()) - pad - 9, int(Fc.max()) + pad + 10]
            for b in [b for b in boxes if fb[0] <= b[1] and b[0] <= fb[1] and fb[2] <= b[3] and b[2] <= fb[3]]:
                boxes.remove(b)
                fb = [min(fb[0], b[0]), max(fb[1], b[1]), min(fb[2], b[2]), max(fb[3], b[3])]
            boxes.append(fb + [True])
        pl["windows"] = []
        stats = {"texels": 0, "iters": 0, "res": 0.0, "src": None}
        for r0, r1, c0, c1, has_f in boxes:
            h, w = r1 - r0, c1 - c0
            Uw = np.zeros((h, w), dtype=bool)
            k = (Tr >= r0) & (Tr < r1) & (Tc >= c0) & (Tc < c1)
            Uw[Tr[k] - r0, Tc[k] - c0] = True
            owc = _win(owner_core, r0, r1, c0, c1)     # rasterized owners
            owf = _win(owner, r0, r1, c0, c1)          # with each island's 1 px fringe
            inside = _win(np.ones((H, W), dtype=bool), r0, r1, c0, c1)
            res_w = _win(reserved, r0, r1, c0, c1)
            Fw = np.zeros((h, w), dtype=bool)
            if has_f:
                k = (Fr >= r0) & (Fr < r1) & (Fc >= c0) & (Fc < c1)
                Fw[Fr[k] - r0, Fc[k] - c0] = True
                Fw = _grow(Fw, 1)
                Uw |= Fw & inside & ~res_w & ((owf < 0) | isin_ids(owf, pl["near"]))
            # the cracks between UV islands next to the region (texels no face owns) join it, so the fill couples
            # across them and no dark background is left to bleed into the islands' edges
            Uw |= _grow(Uw, crack) & (owc < 0) & inside & ~res_w & ((owf < 0) | isin_ids(owf, pl["good"]))
            goodw = isin_ids(owc, pl["good"]) & inside & ~Uw      # the boundary: rasterized texels only
            if not Uw.any():
                continue
            shape = _grow(Uw | (goodw & _grow(Uw, 1)), 2)
            if has_f:
                shape |= _grow(Fw, pad + 1)
            S, src = guidance(shape, r0, c0, h, w)
            Xw = stack(r0, r1, c0, c1)
            Xs, it, res = _poisson(Xw, Uw, goodw, S, pl["base"])
            write(Xs, Uw & inside, r0, c0)
            stats["texels"] += int(Uw.sum())
            stats["iters"] = max(stats["iters"], it)
            stats["res"] = max(stats["res"], res)
            if has_f:
                stats["src"] = src
                foreign = Fw & ((~inside) | res_w | ((owf >= 0) & ~isin_ids(owf, pl["near"])))
                pl["windows"].append({"box": (r0, r1, c0, c1), "U": Uw, "good": goodw, "F": Fw, "S": S,
                                      "foreign": int(foreign.sum())})
        pl["stats"] = stats

    # 3. caps whose footprint holds other faces' texels (or leaves the texture) move to a patch of their own
    occ = (owner >= 0) | reserved
    for pl in plans:
        for wd in pl["windows"]:
            if not wd["foreign"]:
                r0, r1, c0, c1 = wd["box"]
                ii, jj = np.nonzero(wd["F"])
                rr, cc = ii + r0, jj + c0
                k = (rr >= 0) & (rr < H) & (cc >= 0) & (cc < W)
                occ[rr[k], cc[k]] = True
    for pl in plans:
        pl["moved"] = None
        for wd in pl["windows"]:
            if not wd["foreign"]:
                continue
            r0, r1, c0, c1 = wd["box"]
            Fp = _grow(wd["F"], pad)
            Xw = stack(r0, r1, c0, c1)
            fixed = wd["U"] | wd["good"]
            U2 = Fp & ~fixed
            Xs, it, res = _poisson(Xw, U2, fixed, wd["S"], pl["base"])
            spot = _fit_spot(np.fft.rfft2(_grow(occ, 2).astype(np.float64)), Fp, H, W, max(r0, 0), max(c0, 0))
            if spot is None:
                ctx.problems.warn(f"tock: no free texture space for the cap at {pl['kc']}; it keeps its footprint, which "
                                  f"shows {wd['foreign']} texels of other faces")
                continue
            write(Xs, Fp, spot[0], spot[1])
            ii, jj = np.nonzero(Fp)
            occ[ii + spot[0], jj + spot[1]] = True
            du, dv = (spot[1] - c0) / W, (spot[0] - r0) / H
            for li in pl["lis"]:
                u0, v0 = uvd[li].uv
                uvd[li].uv = (u0 + du, v0 + dv)
            pl["moved"] = {"foreign": wd["foreign"], "by_px": [spot[1] - c0, spot[0] - r0], "iters": it, "res": res}
    me.update()
    for r in roles:
        _store(kit, imgs[r], arrs[r])
    done = []
    for pl in plans:
        s = pl["stats"]
        mv = pl["moved"]
        src = s["src"]
        src_txt = ("tiled from clean paint" if isinstance(src, tuple) and src and src[0] == "tiled"
                   else f"grain from clean paint {list(src)} px away" if src else "no grain source")
        kit.log(f"tock: cap at {pl['kc']} ({len(pl['g'])} faces, {pl['size'][0]:.2f} x {pl['size'][1]:.2f} cm, rim fit "
                f"{pl['fit']}): {s['texels']} texels of the hole and the paint within {pl['reach']} cm repainted "
                f"seamlessly ({src_txt}; {s['iters']} solver steps, residual {s['res']:.1e}"
                + (f"; {pl['protected']} protected texels kept" if pl["protected"] else "") + ")"
                + (f"; moved to its own patch (its footprint held {mv['foreign']} texels of other faces or none at all)"
                   if mv else ""))
        if s["res"] > 1e-3 or (mv and mv["res"] > 1e-3):
            ctx.problems.warn(f"tock: the repaint round the cap at {pl['kc']} did not settle (residual {s['res']:.1e})")
        done.append({"at_cm": pl["kc"], "faces": len(pl["g"]), "texels": s["texels"], "reach_cm": pl["reach"],
                     "moved_px": mv["by_px"] if mv else None, "rim_fit": pl["fit"]})
    ctx.meta["tock_caps"] = done
    if flat and not cfg.get("keep_normals"):
        _settle_normals(kit, ctx, me, flat, cfg)


def _settle_normals(kit, ctx, me, flat, cfg):
    """Tripo's custom normals round each old hole lean toward the part that was there, and the kit's caps are
    flat-shaded, so every old hole showed as an outline. Corners near each cap, on faces lying in the cap's plane,
    get the plane's normal, and the caps shade smooth."""
    nl = len(me.loops)
    cn = np.empty(nl * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = cn.reshape(-1, 3)
    fn = np.empty(len(me.polygons) * 3)
    me.polygons.foreach_get("normal", fn)
    fn = fn.reshape(-1, 3)
    totals = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get("loop_total", totals)
    loop_face = np.repeat(np.arange(len(me.polygons)), totals)
    lv = np.empty(nl, dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    reach = float(cfg.get("normal_reach_cm", 0.6)) * kit.CM
    off = float(cfg.get("normal_plane_cm", 0.3)) * kit.CM
    cos_max = math.cos(math.radians(float(cfg.get("normal_face_deg", 30.0))))
    total = 0
    worst = 0.0
    for cen, n, rad, g in flat:
        n = n / np.linalg.norm(n)
        if (fn[g] @ n).mean() < 0:
            n = -n
        d = co[lv] - cen
        h = d @ n
        r = np.linalg.norm(d - h[:, None] * n, axis=1)
        sel = (np.abs(h) < off) & (r < rad + reach) & ((fn[loop_face] @ n) > cos_max)
        if sel.any():
            worst = max(worst, float(np.degrees(np.arccos(np.clip(cn[sel] @ n, -1.0, 1.0))).max()))
        cn[sel] = n
        total += int(sel.sum())
        for f in g:
            me.polygons[f].use_smooth = True
    me.normals_split_custom_set([tuple(v) for v in cn])
    me.update()
    kit.log(f"tock: normals round {len(flat)} caps set to their surface's plane on {total} corners "
            f"(Tripo's leaned up to {worst:.0f} degrees there)")
    ctx.meta["tock_cap_normals"] = {"caps": len(flat), "corners": total, "worst_lean_deg": round(worst, 1)}


def after_tripo(kit, ctx):
    m = _tripo_material(ctx)
    if m is None:
        ctx.problems.error("tock: no Tripo material on the body")
        return
    imgs = _images(kit, m)
    cov = _material_pass(kit, ctx, m, imgs)
    _paint_walnut(kit, ctx, imgs)
    _well(kit, ctx)
    _recap(kit, ctx, m, imgs, cov)


# ------------------------------------------------------------------------------------------ the wheel
def build_wheel(kit, ctx, name, part):
    c = _cfg(ctx, "wheel")
    C = Vector(c["center"])
    Rt = float(c["tread_radius"])
    Hw = float(c["half_width"])
    N = int(c.get("segments", 48))
    if N % 2:
        N += 1
    m = _tripo_material(ctx)
    wal = _cfg(ctx, "walnut")
    of_px = float(wal.get("of_px", 1024))
    tu0, tu1, tv0, tv1 = _uv_rect(wal["tread_px"], of_px)
    su0, su1, sv0, sv1 = _uv_rect(wal["side_px"], of_px)
    uv_name = ctx.parts["body"].data.uv_layers.active.name

    me = bpy.data.meshes.new("wheel-walnut")
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new(uv_name)

    def P(a, y, z):
        return kit.B([C.x + a, C.y + y, C.z + z])

    ths = [2 * math.pi * i / N for i in range(N)]
    ring = {(s, i): bm.verts.new(P(s * Hw, Rt * math.cos(t), Rt * math.sin(t))) for s in (-1, 1) for i, t in enumerate(ths)}
    hub = {s: bm.verts.new(P(s * Hw, 0.0, 0.0)) for s in (-1, 1)}
    tread, sides = [], []
    for i in range(N):
        j = (i + 1) % N
        tread.append(bm.faces.new([ring[(-1, i)], ring[(-1, j)], ring[(1, j)], ring[(1, i)]]))
        for s in (-1, 1):
            sides.append((s, bm.faces.new([hub[s], ring[(s, i)], ring[(s, j)]])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    def local(v):
        return Vector(kit.K(v.co)) - C

    # tread: u runs round the wheel, the two halves mirrored (0 -> pi forward, pi -> 2 pi back), so the grain
    # meets itself at both ends with no seam; v runs along the axle
    for f in tread:
        angs = []
        for lp in f.loops:
            q = local(lp.vert)
            angs.append(math.atan2(q.z, q.y) % (2 * math.pi))
        if max(angs) - min(angs) > math.pi:          # the face that closes the ring: its 0 is 2 pi
            angs = [a if a > math.pi else 2 * math.pi for a in angs]
        for lp, a in zip(f.loops, angs):
            q = local(lp.vert)
            fr = a / math.pi if a <= math.pi else (2 * math.pi - a) / math.pi
            lp[uvl].uv = (tu0 + fr * (tu1 - tu0), tv0 + (q.x + Hw) / (2 * Hw) * (tv1 - tv0))
    for s, f in sides:                               # sides: flat projection onto the square patch
        for lp in f.loops:
            q = local(lp.vert)
            lp[uvl].uv = (su0 + (0.5 + s * q.z / (2 * Rt)) * (su1 - su0), sv0 + (0.5 + q.y / (2 * Rt)) * (sv1 - sv0))
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m)
    kit.set_smooth(me, 40.0)
    walnut = kit.link(bpy.data.objects.new("wheel-walnut", me))

    R = float(c["hoop_radius"])
    r_in = float(c.get("hoop_inner_radius", R - 0.85))
    a_in = float(c.get("hoop_inset", 0.62))
    proud = float(c.get("hoop_proud", 0.1))
    rc = float(c.get("hoop_round", 0.15))
    brass = c.get("material", "brass")
    pieces = []
    for s in (1, -1):
        a0, a1 = Hw - a_in, Hw + proud
        prof = [(r_in + rc, a0), (R - rc, a0), (R, a0 + rc), (R, a1 - rc), (R - rc, a1), (r_in + rc, a1),
                (r_in, a1 - rc), (r_in, a0 + rc)]
        pieces.append(kit.shape({"shape": "lathe", "base": list(C), "axis": [s, 0, 0], "profile": prof,
                                 "segments": N, "closed": True, "material": brass}))
        hr = float(c.get("hub_radius", 1.5))
        hp = float(c.get("hub_proud", 0.2))
        hprof = [(0.0, Hw + hp), (hr * 0.55, Hw + hp * 0.93), (hr * 0.85, Hw + hp * 0.6), (hr, Hw + hp * 0.1),
                 (hr, Hw - 0.12), (0.0, Hw - 0.12)]
        pieces.append(kit.shape({"shape": "lathe", "base": list(C), "axis": [s, 0, 0], "profile": hprof,
                                 "segments": int(c.get("hub_segments", 24)), "material": brass}))
    metal = kit.mesh_object("wheel-brass", pieces, smooth_deg=50.0)
    kit.log(f"tock: wheel remade as a closed disc: walnut core r {Rt} cm x {2 * Hw} cm wide, brass hoops r {R} cm, "
            f"centre {[round(x, 3) for x in C]}")
    ctx.meta["tock_wheel"] = {"center_cm": list(C), "hoop_radius_cm": R, "tread_radius_cm": Rt,
                              "width_cm": 2 * (Hw + proud)}
    return {"wheel": {"objects": [walnut, metal], "pivot": list(C), "parent": "root", "kind": "wheel",
                      "motion": {"spin": "x"}}}


# ---------------------------------------------------------------------------------------- the pendulum
def build_pendulum(kit, ctx, name, part):
    c = _cfg(ctx, "pendulum")
    hy = float(c["hinge_y"])
    hx = float(c.get("hinge_x", 0.0))
    hit = ctx.snap([hx, hy, -60.0], [0, 0, 1], "body")
    if hit is None:
        ctx.problems.error(f"tock: no back face at x {hx}, y {hy} for the pendulum mount")
        return []
    S = Vector(hit[0])
    n = Vector(hit[1]).normalized()          # out of the back face (toward -z, a little up)
    mat = c.get("material", "brass")
    plate_r = float(c.get("plate_radius", 1.7))
    plate_t = float(c.get("plate_cm", 0.35))
    sink = float(c.get("plate_sink", 0.08))
    boss_r = float(c.get("boss_radius", 0.85))
    boss_l = float(c.get("boss_cm", 1.0))
    kn_r = float(c.get("knuckle_radius", 0.75))
    L = float(c["length_cm"])
    rod_r = float(c.get("rod_radius", 0.38))
    pw, ph, pt = c.get("paddle", [3.8, 5.6, 0.75])
    pb = float(c.get("paddle_bevel", 0.25))
    back = Vector((0, 0, -1))
    plate = kit.shape({"shape": "disc", "center": list(S + n * (plate_t / 2 - sink)), "axis": list(n), "radius": plate_r,
                       "thickness": plate_t, "bevel": 0.1, "segments": 28, "material": mat})
    boss_end = S + back * (plate_t + boss_l)
    boss = kit.shape({"shape": "cylinder", "from": list(S - back * 0.3), "to": list(boss_end), "radius": boss_r,
                      "bevel": 0.08, "segments": 20, "material": mat})
    H = boss_end + back * (kn_r * 0.6)
    up = Vector((0, 1, 0))
    knuckle = kit.shape({"shape": "sphere", "center": list(H), "radius": kn_r, "segments": 18, "rings": 10,
                         "material": mat})
    rod = kit.shape({"shape": "cylinder", "from": list(H + up * (kn_r * 0.5)), "to": list(H + up * (L - ph + 0.6)),
                     "radius": rod_r, "bevel": 0.0, "segments": 12, "material": mat})
    paddle = kit.shape({"shape": "box", "center": list(H + up * (L - ph / 2)), "size": [pw, ph, pt], "bevel": pb,
                        "bevel_segments": 2, "material": mat})
    mount = kit.mesh_object("pendulum-mount", [plate, boss], smooth_deg=40.0)
    pend = kit.mesh_object("pendulum", [knuckle, rod, paddle], smooth_deg=40.0)
    ctx.meta["tock_pendulum"] = {"hinge_cm": list(H), "length_cm": L, "back_face_cm": list(S), "back_normal": list(n)}
    kit.log(f"tock: pendulum hinge at {[round(x, 3) for x in H]} cm (back face at {[round(x, 3) for x in S]}), "
            f"length {L} cm, top at {H.y + L:.2f} cm")
    return {"pendulum": {"objects": [pend], "pivot": list(H), "parent": "body", "kind": "pendulum",
                         "motion": {"swing": "z", "fold": "x"}},
            "pendulum-mount": {"objects": [mount], "pivot": list(S), "parent": "body", "kind": "mount", "motion": {}}}


# ------------------------------------------------------------------------------------------ checks
def _kit_verts(kit, o):
    co = kit.mesh_np(o)
    return np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / kit.CM


def after_parts(kit, ctx):
    # the kit's perched-footprint check writes rotation_quaternion; the nodes must already be in quaternion mode
    for node in (ctx.spec.get("perch_pose") or {}):
        o = ctx.parts.get(node)
        if o is not None and o.rotation_mode != "QUATERNION":
            o.rotation_mode = "QUATERNION"
    pend = ctx.parts.get("pendulum")
    info = ctx.meta.get("tock_pendulum")
    if pend is not None and info is not None:
        H = np.array(info["hinge_cm"])
        V = _kit_verts(kit, pend) - H
        deg = float(((ctx.spec.get("perch_pose") or {}).get("pendulum") or {}).get("rotate_deg", {}).get("x", 0.0))

        def lowest(d):       # rotating about +x by d: y' = y cos d - z sin d (+x tips the top forward)
            a = math.radians(d)
            y = V[:, 1] * math.cos(a) - V[:, 2] * math.sin(a)
            return H[1] + y.min()

        lo, hi = -179.0, -90.0       # lowest(-179) is below the floor, lowest(-90) above it
        for _ in range(60):          # the fold angle that puts the lowest point on the floor
            mid = (lo + hi) / 2
            if lowest(mid) < 0:
                lo = mid
            else:
                hi = mid
        touch = hi
        gap = lowest(deg)
        a = math.radians(deg)
        z = V[:, 1] * math.sin(a) + V[:, 2] * math.cos(a)
        kit.log(f"tock: perch kickstand: fold {deg} deg puts the pendulum's lowest point {gap:+.3f} cm from the floor "
                f"(it touches the floor at {touch:.2f} deg); it reaches back to z {H[2] + z.min():.2f} cm")
        if abs(gap) > 0.3:
            ctx.problems.warn(f"tock: the perch pose's pendulum fold leaves it {gap:+.2f} cm off the floor; "
                              f"set perch_pose.pendulum.rotate_deg.x to {touch:.1f}")
        ctx.meta["tock_kickstand"] = {"fold_deg": deg, "floor_gap_cm": round(float(gap), 3),
                                      "touch_deg": round(touch, 2), "reach_back_z_cm": round(float(H[2] + z.min()), 2)}
    body = ctx.parts.get("body")
    if ctx.parts.get("wheel") is not None and body is not None:
        _slot_check(kit, ctx, body)


def _slot_check(kit, ctx, body):
    """How close the slot's walls come to the wheel's sides, and how far the body can sway about the axle before
    one reaches a side. It uses the body's corners beside the wheel that are outside the wheel's solid at rest:
    Tripo's slot ledges and the slot's old back end reach inside the closed disc, out of sight, and don't count."""
    gap, (cy, cz), R = _wheel_gap(ctx)
    V = _kit_verts(kit, body)
    x, h, z = V[:, 0], V[:, 1] - cy, V[:, 2] - cz
    g0 = gap(x, h, z)
    sel = (np.abs(x) <= 5.0) & (np.hypot(h, z) <= R + 0.3) & (g0 > 0)
    x, h, z, g0 = x[sel], h[sel], z[sel], g0[sel]
    k = int(np.argmin(g0))
    at = [round(float(x[k]), 2), round(float(h[k] + cy), 2), round(float(z[k] + cz), 2)]
    touch = {}
    for sign in (1, -1):       # + tips the top toward Tock's right (about +z, the forward axis)
        touch[sign] = None
        for step in range(1, 201):
            if gap(*_swayed(x, h, math.radians(sign * step * 0.05)), z).min() <= 0:
                touch[sign] = round(abs(sign * step * 0.05), 2)
                break
    kit.log(f"tock: slot walls to the wheel's sides: nearest corner {g0[k]:.2f} cm away at {at}; swaying about the "
            f"axle, the first corner reaches a side at {touch[1]} deg (top to Tock's right) and {touch[-1]} deg "
            f"(top to its left), over {len(g0)} corners")
    ctx.meta["tock_slot"] = {"nearest_cm": round(float(g0[k]), 3), "at_cm": at,
                             "touch_deg_right": touch[1], "touch_deg_left": touch[-1]}
