"""Cubby (gearling.01): its own steps for tools/art/gearling_kit.py (the kit loads this file; it is not run alone).

after_tripo: Cubby's block, remade clean at the size of Tripo's. Tripo's block was lumpy (its faces bulged and dipped
  by up to 0.4 cm), its corner caps were uneven (one dented into a heart shape) with stepped outlines where its mesh
  was coarse, and its texture was soft. The part keeps Tripo's material (the texture set below starts from it); its
  mesh becomes, in kit cm (parts.body):
    block     a rounded block, |x/a|^n + |y/b|^n + |z/c|^n = 1 about centre_cm with half_cm (a, b, c) and exponent n:
              flat faces that curve softly into the edges, with no seam or crease anywhere (the design's "softly
              rounded edges, no lid, door or seam"); a cube grid pushed onto it, face_steps squares across each flat
              middle and even steps of the surface's turn round the edges (edge_steps to 45 degrees), with its exact
              normals
    caps      eight copper caps, one on each corner: everything on the block within reach_cm of the sharp corner (a
              rounded triangle on each face), lifted thick_cm, dome_cm more at the corner, with a rounded lip of
              edge_cm (a soft pad); each is a closed shell whose back sits sink_cm inside the block
    bushings  the two brass axle bushings: a turned sleeve about the axle from from_x_cm (inside the block) to
              to_x_cm (inside the wheel), with a half-round bead where it leaves the block
build_wheel: one round wheel, revolved about its axle as one closed shell with exact normals: a stone disc with rounded
  rims and, on its outer face, a turned brass hub (a plate with a rounded rim, a step and a domed boss), so the wheel
  draws single-sided and none of it is hidden inside another piece.
after_parts:
  1. checks the wheels are round about their pivots, so they roll true;
  2. the eyes: the shared face kit's eye and lid, rebuilt from the kit's own shapes at half its steps (EYE_STEPS,
     LID_STEPS; every point of the kit's coarser mesh is checked to be on the finer one), so the eye's outline stays
     round and the lid reads as a rounded shell in a close-up (AQ-16), then scaled together about the eye's middle
     to face.eyes.radius_cm and set in by the kit's share (EYE_PROUD), so the lid, its blink and its angles stay the
     family's;
  3. the key and its collar, rebuilt in the kit's key frame from the spec's key values (key.cubby has the shapes):
     a turned brass collar (a flange on the back, a sleeve with one groove and a rounded lip); a thick round shank
     that flares into the bow; a chunky rounded-square bow (an outer and an inner rounded square, a softly rounded
     section), its near edge where the kit puts it;
  4. one texture set for body, wheels and key: kit.rebake makes the set (TEXTURE_PX, the kit's largest), then the
     parts take the UV layout this module gives each piece by its shape, packed by Blender's packer: each face of
     the block laid flat by its own arc lengths, each cap and each side of a wheel unrolled round its middle, the
     rims, sleeves and the key's loop as strips; the faces a camera sees most get more of the texture (LAYOUT_SCALE)
     and the faces no camera sees (inside the block or a wheel) little (HIDDEN). Then the paint, made from 3D noise
     at each texel's place so it has no seams: crisp sage verdigris on the block (mottles about a centimetre
     across, fine light and dark grain, pale crust spots, dark pits and ragged warm bronze flecks where it has worn
     through to the metal, more of them on the worn edges and none close round the smile), clean satin copper caps,
     antique brass on the bushings and hubs, the smile engraved in dark paint, speckled slate on the wheels (a fine
     grain, faint bedding and chips knocked off the rims), and worn pewter on the key (brighter where hands rub it,
     darker in its pits); each texel's normal comes from the paint's own height, in its UVs' tangent frame. The
     verdigris's finest grain and pits are a texel or two across (two on the front face, where the layout is
     densest).
CUBBY_DEBUG=DIR (environment) saves the paint's maps into DIR.

Lengths are kit cm (x = Cubby's left, y = up, z = forward) at the design's scale.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

# face tags (a temporary face attribute, gone before export)
SHELL, CAP, BUSHING = 0, 1, 2
DISC, HUB = 10, 11
KEY = 20
TAG = "cubby_tag"
UV_KEEP = "cubby-uv"       # the module's layout, kept through kit.rebake's own unwrap
TEXTURE_PX = 1024          # one set for body, wheels and key: the kit's largest texture
PX_PER_CM = 10.0           # the least it must reach where the layout's scale is 1, in pixels per game cm
MARGIN_PX = 5              # space round each island
HIDDEN = 0.12              # the layout's scale for faces no camera sees (inside the block or a wheel)
# the layout's scale for each piece (1 = the even density): the face and the key, which cameras come close to, get
# more; the block's sides (behind the wheels but for a thin gap), its bottom and the wheels' inner faces less
LAYOUT_SCALE = {"front": 1.3, "back": 1.0, "top": 1.0, "bottom": 0.5, "side": 0.7, "cap": 1.0, "sleeve": 1.0,
                "wheel_inner": 0.55, "wheel_rim": 1.0, "wheel_outer": 1.0, "key": 1.3}


# ============================================================================================== helpers
def _srgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])


def _blender(p, cm):
    return Vector((p[0] * cm, -p[2] * cm, p[1] * cm))


def _kit_np(co, cm):
    """Blender coordinates (n, 3) -> kit cm."""
    return np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1) / cm


def _kit_dir(v):
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)


def _smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _mix(a, b, t):
    t = np.asarray(t, dtype=np.float64)
    if t.ndim == 1:
        t = t[:, None]
    return a + (b - a) * t


class _Mesh:
    """Vertices (kit cm, or key-local cm); faces with a normal and a UV at each corner (or None) and a tag."""

    def __init__(self):
        self.V = []
        self.F = []
        self.FN = []
        self.FU = []
        self.FT = []

    def verts(self, P):
        i0 = len(self.V)
        self.V.extend(tuple(float(x) for x in p) for p in P)
        return i0

    def face(self, ids, normals, tag, want=None, uvs=None):
        P = [np.array(self.V[i]) for i in ids]
        g = np.zeros(3)
        for k in range(1, len(P) - 1):
            g += np.cross(P[k] - P[0], P[k + 1] - P[0])
        w = np.asarray(want if want is not None else np.mean(np.asarray(normals), 0))
        ids = list(ids)
        if float(np.dot(g, w)) < 0:
            ids = ids[::-1]
            normals = None if normals is None else list(normals)[::-1]
            uvs = None if uvs is None else list(uvs)[::-1]
        self.F.append([int(i) for i in ids])
        self.FN.append(None if normals is None else [tuple(float(x) for x in n) for n in normals])
        self.FU.append(None if uvs is None else [(float(u), float(v)) for u, v in uvs])
        self.FT.append(int(tag))


def _to_mesh(me, M, point, rot=None):
    """Write M into the mesh datablock me (its materials stay): the UV layers (UVMap, and the module's layout in
    UV_KEEP), the tag attribute and, when every face has them, the corner normals. point maps M's points to the
    mesh's local coordinates; rot its normals."""
    bm = bmesh.new()
    vs = [bm.verts.new(point(p)) for p in M.V]
    bm.loops.layers.uv.new("UVMap")
    keep = bm.loops.layers.uv.new(UV_KEEP)
    tl = bm.faces.layers.int.new(TAG)
    for ids, tag, uvs in zip(M.F, M.FT, M.FU):
        f = bm.faces.new([vs[i] for i in ids])
        f.smooth = True
        f.material_index = 0
        f[tl] = tag
        if uvs is not None:
            for loop, uv in zip(f.loops, uvs):
                loop[keep].uv = uv
    bm.to_mesh(me)
    bm.free()
    me.uv_layers.active = me.uv_layers["UVMap"]
    me.uv_layers["UVMap"].active_render = True
    if all(fn is not None for fn in M.FN):
        loop_n = [tuple(rot(n).normalized()) for fn in M.FN for n in fn]
        if len(loop_n) != len(me.loops):
            raise RuntimeError(f"cubby: {len(loop_n)} corner normals for {len(me.loops)} corners")
        me.normals_split_custom_set(loop_n)
    me.update()


def _write_world(kit, me, M):
    """M in kit cm -> the mesh of an untransformed object."""
    _to_mesh(me, M, lambda p: _blender(p, kit.CM), lambda n: Vector((n[0], -n[2], n[1])))


# =============================================================================================== the block
def _se(blk):
    c = np.array(blk.get("centre_cm", (0.0, 21.26, 0.7)), dtype=np.float64)
    a = np.array(blk.get("half_cm", (12.6, 12.7, 13.0)), dtype=np.float64)
    n = float(blk.get("exponent", 10.0))
    return c, a, n


def _se_proj(D, a, n):
    """Points of the block (offsets from its centre) along directions D (m, 3) from the centre."""
    t = np.sum(np.abs(D / a) ** n, axis=1) ** (-1.0 / n)
    return D * t[:, None]


def _se_normal(Q, a, n):
    """The block's outward normals at its points Q (offsets from its centre)."""
    g = np.sign(Q) * np.abs(Q / a) ** (n - 1.0) / a
    return g / np.linalg.norm(g, axis=1, keepdims=True)


def _grid_t(blk):
    """The cube grid's coordinates along one side of a face (-1..1): face_steps across the flat middle, then even
    steps of the surface's turn round the rounded edge (its normal's angle from the face, to 45 degrees)."""
    _, _, n = _se(blk)
    k = int(blk.get("edge_steps", 6))
    m = int(blk.get("face_steps", 3))
    edge = [math.tan(math.radians(45.0 * i / k)) ** (1.0 / (n - 1.0)) for i in range(1, k + 1)]
    edge[-1] = 1.0
    half = [edge[0] * i / m for i in range(m)] + edge
    return np.array([-x for x in half[:0:-1]] + half)


def _arc_lengths(P):
    """Cumulative lengths along a polyline (m, 3), zero at its middle point."""
    s = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    return s - s[len(s) // 2]


FACE_NAMES = {(0, 1.0): "side", (0, -1.0): "side", (1, 1.0): "top", (1, -1.0): "bottom", (2, 1.0): "front",
              (2, -1.0): "back"}


def _block(M, blk):
    c, a, n = _se(blk)
    t = _grid_t(blk)
    N = len(t) - 1
    keys, Q, quads = {}, [], []

    def vid(q):
        k = (round(q[0], 9), round(q[1], 9), round(q[2], 9))
        i = keys.get(k)
        if i is None:
            i = keys[k] = len(Q)
            Q.append(q)
        return i
    for ax in range(3):
        u, v = [k for k in range(3) if k != ax]
        for sg in (1.0, -1.0):
            # each face of the block is one island, laid flat by the arc lengths along its two middle lines
            sc = LAYOUT_SCALE[FACE_NAMES[(ax, sg)]]
            line_u = np.zeros((N + 1, 3))
            line_u[:, ax], line_u[:, u] = sg, t
            line_v = np.zeros((N + 1, 3))
            line_v[:, ax], line_v[:, v] = sg, t
            su = sc * _arc_lengths(_se_proj(line_u * a, a, n))
            sv = sc * _arc_lengths(_se_proj(line_v * a, a, n))
            grid = np.empty((N + 1, N + 1), dtype=np.int64)
            for i in range(N + 1):
                for j in range(N + 1):
                    q = [0.0, 0.0, 0.0]
                    q[ax], q[u], q[v] = sg, float(t[i]), float(t[j])
                    grid[i, j] = vid(q)
            for i in range(N):
                for j in range(N):
                    quads.append(((grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]),
                                  ((su[i], sv[j]), (su[i + 1], sv[j]), (su[i + 1], sv[j + 1]), (su[i], sv[j + 1]))))
    P = _se_proj(np.array(Q) * a, a, n)
    Nn = _se_normal(P, a, n)
    i0 = M.verts(c + P)
    for qd, uvs in quads:
        M.face([i0 + k for k in qd], [Nn[k] for k in qd], SHELL, uvs=uvs)
    return len(quads)


def _corners(blk):
    """Each corner's sharp corner K (kit cm), its sign vector."""
    c, a, _ = _se(blk)
    out = []
    for sx in (1.0, -1.0):
        for sy in (1.0, -1.0):
            for sz in (1.0, -1.0):
                s = np.array((sx, sy, sz))
                out.append((c + s * a, s))
    return out


def _caps(M, blk, cfg):
    c, a, n = _se(blk)
    R = float(cfg.get("reach_cm", 5.3))
    T = float(cfg.get("thick_cm", 0.3))
    dome = float(cfg.get("dome_cm", 0.1))
    q = float(cfg.get("edge_cm", 0.2))
    w = float(cfg.get("sink_cm", 0.3))
    S = int(cfg.get("spokes", 24))
    tops = [float(x) for x in cfg.get("rings", (0.38, 0.7, 1.0))]
    steps = int(cfg.get("edge_steps", 3))
    sc = LAYOUT_SCALE["cap"]
    phi = 2 * math.pi * np.arange(S) / S
    cph, sph = np.cos(phi), np.sin(phi)
    faces = 0
    for Kw, s in _corners(blk):
        K = Kw - c
        D = K / np.linalg.norm(K)
        ref = np.array((0.0, 1.0, 0.0)) if abs(D[1]) < 0.9 else np.array((1.0, 0.0, 0.0))
        e1 = np.cross(D, ref)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(D, e1)
        U = cph[:, None] * e1 + sph[:, None] * e2

        def surf(beta):
            dirs = np.cos(beta)[:, None] * D + np.sin(beta)[:, None] * U
            return _se_proj(dirs, a, n)

        def beta_for(d):
            lo, hi = np.zeros(S), np.full(S, 1.45)
            for _ in range(50):
                mid = 0.5 * (lo + hi)
                far = np.linalg.norm(surf(mid) - K, axis=1) > d
                hi = np.where(far, mid, hi)
                lo = np.where(far, lo, mid)
            return 0.5 * (lo + hi)
        A = _se_proj(D[None, :], a, n)[0]
        NA = _se_normal(A[None, :], a, n)[0]
        dA = float(np.linalg.norm(A - K))

        def thick(d):
            f = np.clip((d - dA) / (R - dA), 0.0, 1.0)
            return T + dome * (1.0 - f * f), -2.0 * dome * f / (R - dA)

        def ring(d):
            b = beta_for(d)
            Ps = surf(b)
            Ns = _se_normal(Ps, a, n)
            tau = surf(b + 1e-4) - surf(b - 1e-4)
            tau -= (tau * Ns).sum(1, keepdims=True) * Ns
            tau /= np.linalg.norm(tau, axis=1, keepdims=True)
            return Ps, Ns, tau
        rings = []          # (points, normals)
        d_edge = R - q
        for f in tops:
            d = dA + (d_edge - dA) * f
            Ps, Ns, tau = ring(d)
            h, dh = thick(d)
            nt = Ns - dh * tau
            nt /= np.linalg.norm(nt, axis=1, keepdims=True)
            rings.append((Ps + h * Ns, nt))
        h_e, dh_e = thick(d_edge)
        _, Ne, te = ring(d_edge)
        n_top_e = Ne - dh_e * te
        n_top_e /= np.linalg.norm(n_top_e, axis=1, keepdims=True)
        for k in range(1, steps + 1):
            th = 0.5 * math.pi * k / steps
            Ps, Ns, tau = ring(d_edge + q * math.sin(th))
            off = h_e - q + q * math.cos(th)
            nn = math.cos(th) * n_top_e + math.sin(th) * tau
            nn /= np.linalg.norm(nn, axis=1, keepdims=True)
            rings.append((Ps + off * Ns, nn))
        Pw, Nw, tw = ring(R)
        rings.append((Pw - w * Nw, tw))
        h0, _ = thick(dA)
        apex_p = A + h0 * NA
        # the layout: unrolled round the apex, each ring at its mean distance along the spokes
        prev = np.repeat(apex_p[None, :], S, 0)
        rho, acc = [], 0.0
        for P, _ in rings:
            acc += float(np.linalg.norm(P - prev, axis=1).mean())
            rho.append(sc * acc)
            prev = P
        apex = M.verts([c + apex_p])
        ids = [M.verts(c + P) for P, _ in rings]
        nw = len(rings) - 1

        def uv(k, j):
            return (rho[k] * cph[j], rho[k] * sph[j])
        r0 = rings[0][1]
        for j in range(S):
            j1 = (j + 1) % S
            M.face([apex, ids[0] + j, ids[0] + j1], [NA, r0[j], r0[j1]], CAP, want=NA,
                   uvs=[(0.0, 0.0), uv(0, j), uv(0, j1)])
            faces += 1
        for r in range(nw):
            Na, Nb = rings[r][1], rings[r + 1][1]
            for j in range(S):
                j1 = (j + 1) % S
                if r + 1 == nw:        # the lip turns straight down into the block: its outward normals
                    nrm = [tw[j], tw[j1], Nb[j1], Nb[j]]
                else:
                    nrm = [Na[j], Na[j1], Nb[j1], Nb[j]]
                M.face([ids[r] + j, ids[r] + j1, ids[r + 1] + j1, ids[r + 1] + j], nrm, CAP, want=np.mean(nrm, 0),
                       uvs=[uv(r, j), uv(r, j1), uv(r + 1, j1), uv(r + 1, j)])
                faces += 1
        bot = M.verts([c + A - w * NA])
        last = ids[-1]
        hb = HIDDEN * rho[nw]
        for j in range(S):           # the back, inside the block: its own small island
            j1 = (j + 1) % S
            M.face([bot, last + j1, last + j], [-NA, -NA, -NA], CAP, want=-NA,
                   uvs=[(0.0, 0.0), (hb * cph[j1], hb * sph[j1]), (hb * cph[j], hb * sph[j])])
            faces += 1
    return faces


def _arc(cr, ca, rad, t0, t1, steps, concave=False):
    """Profile points round an arc (degrees, 0 = +r, 90 = +a) with their outward normals (toward the centre when
    concave)."""
    out = []
    for i in range(steps + 1):
        t = math.radians(t0 + (t1 - t0) * i / steps)
        nr, na = math.cos(t), math.sin(t)
        if concave:
            nr, na = -nr, -na
        out.append((cr + rad * math.cos(t), ca + rad * math.sin(t), nr, na))
    return out


def _revolve(M, segments, xc, yc, zc, sgn, n, tags, layout):
    """Turn profile segments [[(r, a, nr, na), ...], ...] about the axis through (xc, yc, zc) along x (a runs along
    sgn x) into M, as one shell: segments that meet share their ring, with a hard edge there by the corners' normals.
    tags: one tag per segment. layout: one entry per segment, (island, kind, scale, extra):
      kind "polar": the island unrolled round the axis, each ring at scale x its distance along the profile from
                    the island's end on the axis (or its first point)
      kind "strip": the island unrolled into a strip, along the profile (each step weighted by extra(a) at its
                    middle) by round the axis at the island's largest radius, all at scale, cut into extra2 pieces
                    round the axis; extra is (weight function, pieces)"""
    th = [2 * math.pi * j / n for j in range(n)]
    rings = {}

    def ring(r, a):
        key = (round(r, 7), round(a, 7))
        if key not in rings:
            if r < 1e-9:
                rings[key] = [M.verts([(xc + sgn * a, yc, zc)])] * n
            else:
                i0 = M.verts([(xc + sgn * a, yc + r * math.sin(t), zc + r * math.cos(t)) for t in th])
                rings[key] = [i0 + j for j in range(n)]
        return rings[key]
    # each island's profile points in order, and each point's distance along it
    islands = {}
    for si, pts in enumerate(segments):
        lst = islands.setdefault(layout[si][0], [])
        for p in pts:
            if not lst or (abs(lst[-1][0] - p[0]) > 1e-9 or abs(lst[-1][1] - p[1]) > 1e-9):
                lst.append((p[0], p[1]))
    dist = {}
    for isl, lst in islands.items():
        entry = next(l for l in layout if l[0] == isl)
        weight = entry[3][0] if entry[1] == "strip" else None
        d = [0.0]
        for (r0, a0), (r1, a1) in zip(lst[:-1], lst[1:]):
            wgt = weight(0.5 * (a0 + a1)) if weight else 1.0
            d.append(d[-1] + wgt * math.hypot(r1 - r0, a1 - a0))
        if entry[1] == "polar" and lst[-1][0] < 1e-9 and lst[0][0] > 1e-9:
            d = [d[-1] - x for x in d]            # measured from the end on the axis
        dist[isl] = ({(round(r, 7), round(a, 7)): x for (r, a), x in zip(lst, d)}, max(r for r, _ in lst))
    faces = 0
    for si, pts in enumerate(segments):
        isl, kind, scale, extra = layout[si]
        dmap, rmax = dist[isl]
        piece = n // int(extra[1]) if kind == "strip" else n

        def nrm(k, t):
            v = np.array((sgn * pts[k][3], pts[k][2] * math.sin(t), pts[k][2] * math.cos(t)))
            return v / np.linalg.norm(v)

        def uv(k, j, wrap_end):
            s = dmap[(round(pts[k][0], 7), round(pts[k][1], 7))]
            if kind == "polar":
                return (scale * s * math.cos(th[j]), scale * s * math.sin(th[j]))
            jj = piece if wrap_end else j % piece
            return (scale * s, scale * rmax * 2 * math.pi * jj / n)
        for k in range(len(pts) - 1):
            ra, rb = ring(pts[k][0], pts[k][1]), ring(pts[k + 1][0], pts[k + 1][1])
            for j in range(n):
                j1 = (j + 1) % n
                end = kind == "strip" and j1 % piece == 0
                tm = th[j] + math.pi / n
                ids, ns, uvs = [], [], []
                for (kk, jj, rr) in ((k, j, ra), (k, j1, ra), (k + 1, j1, rb), (k + 1, j, rb)):
                    v = rr[jj]
                    if v in ids:
                        continue
                    ids.append(v)
                    on_axis = pts[kk][0] < 1e-9
                    ns.append(nrm(kk, tm if on_axis else th[jj]))
                    if on_axis and kind == "polar":
                        uvs.append((0.0, 0.0))
                    else:
                        uvs.append(uv(kk, jj, end and jj == j1))
                if len(ids) < 3:
                    continue
                M.face(ids, ns, tags[si], want=np.mean(ns, 0), uvs=uvs)
                faces += 1
    return faces


def _bushings(M, cfg, x_body, x_wheel):
    r = float(cfg.get("radius_cm", 5.6))
    x0 = float(cfg.get("from_x_cm", 11.0))
    x1 = float(cfg.get("to_x_cm", 15.0))
    xb = float(cfg.get("bead_x_cm", 12.55))
    rb = float(cfg.get("bead_cm", 0.2))
    seg = int(cfg.get("segments", 48))
    yc, zc = float(cfg.get("axle_y_cm", 20.0)), float(cfg.get("axle_z_cm", 0.0))
    ch = 0.15
    prof = [
        [(0.0, x0, 0.0, -1.0), (r, x0, 0.0, -1.0)],
        [(r, x0, 1.0, 0.0), (r, xb, 1.0, 0.0)],
        _arc(r, xb + rb, rb, -90, 90, 4),
        [(r, xb + 2 * rb, 1.0, 0.0), (r, x1 - ch, 1.0, 0.0)],
        [(r, x1 - ch, 0.7071, 0.7071), (r - ch, x1, 0.7071, 0.7071)],
        [(r - ch, x1, 0.0, 1.0), (0.0, x1, 0.0, 1.0)],
    ]

    def seen(a):          # only the sleeve between the block and the wheel shows
        return 1.0 if x_body - 0.3 < a < x_wheel + 0.3 else HIDDEN
    sl = LAYOUT_SCALE["sleeve"]
    lay = ([("in", "polar", HIDDEN, None)] + [("sleeve", "strip", sl, (seen, 2))] * 4 +
           [("out", "polar", HIDDEN, None)])
    f = 0
    for side in (1.0, -1.0):
        f += _revolve(M, prof, 0.0, yc, zc, side, seg, [BUSHING] * 6, lay)
    return f


# ============================================================================================== wheels
def _wheel_geom(name, part):
    w = part.get("wheel") or {}
    side = 1.0 if name.endswith(".L") else -1.0
    R = float(w.get("radius_cm", 20.0))
    x_in = float(w.get("inner_x_cm", 13.8))
    T = float(w.get("thickness_cm", 4.4))
    g = {
        "side": side, "R": R, "T": T, "b": float(w.get("edge_cm", 0.7)), "x_in": x_in,
        "xc": side * (x_in + T / 2), "yc": float(w.get("axle_y_cm", 20.0)), "zc": float(w.get("axle_z_cm", 0.0)),
        "hub_r": float(w.get("hub_radius_cm", 8.9)), "hub_t": float(w.get("hub_thickness_cm", 0.55)),
        "hub_rim": float(w.get("hub_rim_cm", 0.25)),
        "step_r": float(w.get("hub_step_radius_cm", 0.0)), "step_h": float(w.get("hub_step_cm", 0.0)),
        "dome_r": float(w.get("dome_radius_cm", 3.6)), "dome_h": float(w.get("dome_height_cm", 1.15)),
        "dome_side": float(w.get("dome_side_cm", 0.3)), "dome_round": float(w.get("dome_round_cm", 0.5)),
        "segments": int(w.get("segments", 60)), "edge_steps": int(w.get("edge_steps", 3)),
    }
    g["a_out"], g["a_in"] = T / 2, -T / 2
    g["top"] = g["a_out"] + g["hub_t"]
    g["step_top"] = g["top"] + (g["step_h"] if g["step_r"] > 0 else 0.0)
    return g


def _wheel_profiles(g):
    """One closed outline from the axle on the inner face round the rim, across the outer face and over the brass
    hub to the boss's tip: segments [(r, a, nr, na), ...] (a along the axle, outward), their tags and layout."""
    R, b, a_out, a_in = g["R"], g["b"], g["a_out"], g["a_in"]
    st = g["edge_steps"]
    hr, ht, rr = g["hub_r"], g["hub_t"], g["hub_rim"]
    segs = [
        [(0.0, a_in, 0.0, -1.0), (R - b, a_in, 0.0, -1.0)],
        _arc(R - b, a_in + b, b, -90, 0, st) + _arc(R - b, a_out - b, b, 0, 90, st),
        [(R - b, a_out, 0.0, 1.0), (hr, a_out, 0.0, 1.0)],
    ]
    tags = [DISC, DISC, DISC]
    top = a_out + ht
    segs.append([(hr, a_out, 1.0, 0.0), (hr, top - rr, 1.0, 0.0)] + _arc(hr - rr, top - rr, rr, 0, 90, 2)[1:])
    sr, sh = g["step_r"], g["step_h"]
    dr = g["dome_r"]
    if sr > dr + 0.3 and sh > 0:
        sq = min(0.08, 0.5 * sh)
        segs.append([(hr - rr, top, 0.0, 1.0), (sr, top, 0.0, 1.0)])
        segs.append([(sr, top, 1.0, 0.0), (sr, top + sh - sq, 1.0, 0.0), (sr - sq, top + sh, 0.7071, 0.7071)])
        top += sh
        segs.append([(sr - sq, top, 0.0, 1.0), (dr, top, 0.0, 1.0)])
    else:
        segs.append([(hr - rr, top, 0.0, 1.0), (dr, top, 0.0, 1.0)])
    # the boss: a short side, a rounded shoulder, then a shallow spherical dome through its tip that meets the
    # shoulder tangentially
    side_h, rho = g["dome_side"], g["dome_round"]
    tip = top + g["dome_h"]
    rc, h0 = dr - rho, top + side_h
    zc = (rc * rc + h0 * h0 - (tip - rho) ** 2) / (2.0 * (h0 - tip + rho))
    Rs = tip - zc
    t0 = math.degrees(math.atan2(h0 - zc, rc))
    boss = [(dr, top, 1.0, 0.0), (dr, h0, 1.0, 0.0)]
    boss += _arc(rc, h0, rho, 0, t0, 3)[1:]
    boss += _arc(0.0, zc, Rs, t0, 90, 3)[1:]
    boss[-1] = (0.0, tip, 0.0, 1.0)
    segs.append(boss)
    tags += [HUB] * (len(segs) - 3)
    layout = ([("inner", "polar", LAYOUT_SCALE["wheel_inner"], None),
               ("rim", "strip", LAYOUT_SCALE["wheel_rim"], (lambda a: 1.0, 4))] +
              [("outer", "polar", LAYOUT_SCALE["wheel_outer"], None)] * (len(segs) - 2))
    return segs, tags, layout


def build_wheel(kit, ctx, name, part):
    """A round stone wheel on the axle with a turned brass hub (see the module's notes)."""
    g = _wheel_geom(name, part)
    segs, tags, layout = _wheel_profiles(g)
    M = _Mesh()
    _revolve(M, segs, g["xc"], g["yc"], g["zc"], g["side"], g["segments"], tags, layout)
    me = bpy.data.meshes.new(name)
    me.materials.append(ctx.parts["body"].data.materials[0])
    _write_world(kit, me, M)
    o = kit.link(bpy.data.objects.new(name, me))
    kc = _kit_np(kit.mesh_np(o), kit.CM)
    rad = np.hypot(kc[:, 1] - g["yc"], kc[:, 2] - g["zc"])
    kit.log(f"cubby: {name}: {len(me.polygons)} faces, radius {rad.max():.3f} cm round its axle at "
            f"x {g['xc']:.2f} cm, from x {kc[:, 0].min():.2f} to {kc[:, 0].max():.2f} cm")
    return [o]


# ================================================================================================ key
def _key_values(ks):
    lc = float(ks.get("collar_cm", 1.0))
    shank = float(ks.get("shank_cm", 2.4))
    size = float(ks.get("size_cm", 7.0))
    cfg = ks.get("cubby") or {}
    rc = float(ks.get("collar_radius_cm", 1.3))
    return {
        "lc": lc, "rc": rc, "shank": shank, "rs": float(ks.get("shank_radius_cm", 0.5)), "size": size,
        "thick": float(ks.get("thickness_cm", 0.16 * size)),
        "band": float((ks.get("params") or {}).get("band", 0.2)) * size,
        "base": lc * 0.35 + shank - 0.15,      # the bow's near edge, where the kit puts it
        "rf": float(cfg.get("flange_radius_cm", rc + 0.4)),
        "lf": float(cfg.get("flange_cm", 0.4)),
    }


def _squircle_r(h, p, phi):
    c, s = np.abs(np.cos(phi)), np.abs(np.sin(phi))
    return h / (c ** p + s ** p) ** (1.0 / p)


def _strip_uvs(P, closed_rows, closed_cols, row_scale=None):
    """UVs for a grid of points P (rows, cols, 3) laid out as a strip: u along the rows (each step at the smaller
    of its two rows' row_scale), v round each row (at its row_scale); returns uv(i, j, i_end, j_end) for the
    corner at row i, column j (the *_end flags mark the far side of a closing seam)."""
    rows, cols = P.shape[:2]
    rs = np.ones(rows) if row_scale is None else np.asarray(row_scale, dtype=np.float64)
    cen = P.mean(1)
    if closed_rows:
        du = np.linalg.norm(np.diff(np.vstack([cen, cen[:1]]), axis=0), axis=1)
        du = du * np.minimum(rs, np.roll(rs, -1))
    else:
        du = np.linalg.norm(np.diff(cen, axis=0), axis=1) * np.minimum(rs[1:], rs[:-1])
    U = np.concatenate([[0.0], np.cumsum(du)])
    Pc = np.concatenate([P, P[:, :1]], 1) if closed_cols else P
    dv = np.linalg.norm(np.diff(Pc, axis=1), axis=2)
    V = np.concatenate([np.zeros((rows, 1)), np.cumsum(dv, 1)], 1) * rs[:, None]

    def uv(i, j, i_end=False, j_end=False):
        ii = rows if i_end else i
        jj = cols if j_end else j
        return (U[ii], V[i % rows, jj])
    return uv


def _key_mesh(kv, cfg):
    """The key (shank, flare and bow) in key-local cm, as points (u, v, w): u across, v along the shank out of the
    body, w the bow's normal."""
    M = _Mesh()
    rs, base, band, thick, size = kv["rs"], kv["base"], kv["band"], kv["thick"], kv["size"]
    sc = LAYOUT_SCALE["key"]
    # the bow: between an outer and an inner rounded square (|u|^p + |v|^p = h^p), matched along rays from its
    # middle, with a softly rounded section (a superellipse across the band and through the thickness)
    ho, hi = size / 2, size / 2 - band
    po, pi_ = float(cfg.get("bow_outer_p", 4.5)), float(cfg.get("bow_inner_p", 4.5))
    n = int(cfg.get("bow_steps", 72))
    kp = int(cfg.get("bow_section_steps", 14))
    ps = float(cfg.get("bow_section_p", 2.6))
    vc = base + ho
    fine = np.linspace(0.0, 2 * np.pi, 8001)
    ro = _squircle_r(ho, po, fine)
    xy = np.stack([ro * np.cos(fine), ro * np.sin(fine)], 1)
    L = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(xy, axis=0), axis=1))])
    phis = np.interp(np.linspace(0.0, L[-1], n + 1)[:-1], L, fine) - 0.5 * np.pi    # from the near side
    th = np.pi + 2 * np.pi * np.arange(kp) / kp           # the section from its inner side (the seam, in the hole)
    cs, sn = np.cos(th), np.sin(th)
    sx = np.sign(cs) * np.abs(cs) ** (2.0 / ps)
    sy = np.sign(sn) * np.abs(sn) ** (2.0 / ps)
    grid, dirs = [], []
    for ph in phis:
        d = np.array((math.cos(ph), math.sin(ph)))
        r_o, r_i = float(_squircle_r(ho, po, ph)), float(_squircle_r(hi, pi_, ph))
        mid, half = 0.5 * (r_o + r_i), 0.5 * (r_o - r_i)
        rr = mid + half * sx
        grid.append(np.stack([d[0] * rr, vc + d[1] * rr, 0.5 * thick * sy], 1))
        dirs.append(d)
    grid = np.array(grid)
    uvf = _strip_uvs(grid, True, True, np.full(n, sc))
    rings = [M.verts(g) for g in grid]
    for i in range(n):
        i1 = (i + 1) % n
        a, b = rings[i], rings[i1]
        dm = dirs[i] + dirs[i1]
        dm /= np.linalg.norm(dm)
        for j in range(kp):
            j1 = (j + 1) % kp
            tm = th[j] + math.pi / kp
            want = (math.cos(tm) * dm[0], math.cos(tm) * dm[1], math.sin(tm))
            ie, je = i1 == 0, j1 == 0
            M.face([a + j, a + j1, b + j1, b + j], None, KEY, want=want,
                   uvs=[uvf(i, j), uvf(i, j1, False, je), uvf(i1, j1, ie, je), uvf(i1, j, ie, False)])
    # the shank: round, then flaring into a rounded oblong that ends inside the bow's near side
    k = int(cfg.get("segments", 24))
    v0 = -0.3 * kv["lc"]
    v_in = 0.65 * kv["lc"] - 0.2                      # just inside the collar's end: the shank shows from here
    fl0 = base - float(cfg.get("flare_cm", 1.3))
    v1 = base + 0.45 * band
    a1 = float(cfg.get("flare_width_cm", 1.35))
    b1 = 0.5 * thick - 0.06
    vs = [v0] + ([v_in] if v_in < fl0 - 0.1 else []) + \
         [fl0] + [fl0 + (v1 - fl0) * t for t in (0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.0)]
    tk = 2 * np.pi * np.arange(k) / k
    secs = []
    for v in vs:
        t = float(np.clip((v - fl0) / (v1 - fl0), 0.0, 1.0))
        a_ = rs + (a1 - rs) * t * t
        b_ = rs + (b1 - rs) * t * t * (3 - 2 * t)
        p = 2.0 + 0.8 * t
        c_, s_ = np.cos(tk), np.sin(tk)
        secs.append(np.stack([a_ * np.sign(c_) * np.abs(c_) ** (2.0 / p), np.full(k, v),
                              b_ * np.sign(s_) * np.abs(s_) ** (2.0 / p)], 1))
    secs = np.array(secs)
    # the shank inside the collar and the body is never seen: it takes little of the texture
    shown = np.array([sc if v >= v_in - 1e-6 else HIDDEN for v in vs])
    uvk = _strip_uvs(secs, False, True, shown)
    ids = [M.verts(s_) for s_ in secs]
    for r in range(len(vs) - 1):
        for j in range(k):
            j1 = (j + 1) % k
            tm = tk[j] + math.pi / k
            je = j1 == 0
            M.face([ids[r] + j, ids[r] + j1, ids[r + 1] + j1, ids[r + 1] + j], None, KEY,
                   want=(math.cos(tm), 0.0, math.sin(tm)),
                   uvs=[uvk(r, j), uvk(r, j1, False, je), uvk(r + 1, j1, False, je), uvk(r + 1, j)])
    for end, sgn in ((0, -1.0), (len(vs) - 1, 1.0)):
        cen = M.verts([(0.0, vs[end], 0.0)])
        cap_uv = [(HIDDEN * float(np.cos(t)), HIDDEN * float(np.sin(t))) for t in tk]
        for j in range(k):
            j1 = (j + 1) % k
            M.face([cen, ids[end] + j, ids[end] + j1], None, KEY, want=(0.0, sgn, 0.0),
                   uvs=[(0.0, 0.0), cap_uv[j], cap_uv[j1]])
    return M


def _collar_mesh(kv, cfg):
    """The brass collar in key-local cm (u, v, w), turned about v: a flange on the back, a sleeve with one groove,
    a rounded lip; from 0.35 lc inside the surface to 0.65 lc out. Plain brass: no layout."""
    lc, rc, rf, lf = kv["lc"], kv["rc"], kv["rf"], kv["lf"]
    v0, v1 = -0.35 * lc, 0.65 * lc
    qf, qc = min(0.18, 0.4 * lf), 0.15
    lip = min(0.3, 0.3 * rc)
    g_at = v1 - float(cfg.get("groove_from_end_cm", 1.0))
    g_d, g_w = 0.08, 0.1
    n1 = np.array((g_w, g_d)) / math.hypot(g_w, g_d)
    prof = [
        [(0.0, v0, 0.0, -1.0), (rf, v0, 0.0, -1.0)],
        [(rf, v0, 1.0, 0.0), (rf, lf - qf, 1.0, 0.0)] + _arc(rf - qf, lf - qf, qf, 0, 90, 2)[1:],
        [(rf - qf, lf, 0.0, 1.0), (rc + qc, lf, 0.0, 1.0)] + _arc(rc + qc, lf + qc, qc, -90, -180, 2, True)[1:],
        [(rc, lf + qc, 1.0, 0.0), (rc, g_at - g_w, 1.0, 0.0)],
        [(rc, g_at - g_w, n1[0], n1[1]), (rc - g_d, g_at, n1[0], n1[1])],
        [(rc - g_d, g_at, n1[0], -n1[1]), (rc, g_at + g_w, n1[0], -n1[1])],
        [(rc, g_at + g_w, 1.0, 0.0), (rc, v1 - lip, 1.0, 0.0)] + _arc(rc - lip, v1 - lip, lip, 0, 90, 3)[1:],
        [(rc - lip, v1, 0.0, 1.0), (0.0, v1, 0.0, 1.0)],
    ]
    tmp = _Mesh()
    _revolve(tmp, prof, 0.0, 0.0, 0.0, 1.0, int(cfg.get("collar_segments", 40)), [KEY] * len(prof),
             [("c", "polar", 1.0, None)] * len(prof))
    # the revolve turns about x: swap x and y so it turns about v; a swap mirrors, so the faces turn back round
    M = _Mesh()
    M.V = [(p[1], p[0], p[2]) for p in tmp.V]
    M.F = [f[::-1] for f in tmp.F]
    M.FN = [[(nn[1], nn[0], nn[2]) for nn in fn][::-1] for fn in tmp.FN]
    M.FU = [None for _ in tmp.F]
    M.FT = tmp.FT
    return M


def _rebuild_key(kit, ctx):
    ks = ctx.spec["key"]
    cfg = ks.get("cubby") or {}
    kv = _key_values(ks)
    loc = kit.KIT_TO_BLENDER_LOCAL
    rot = loc.to_3x3()
    for name, M in (("key", _key_mesh(kv, cfg)), ("key-collar", _collar_mesh(kv, cfg))):
        me = ctx.parts[name].data
        _to_mesh(me, M, lambda p: loc @ Vector(p), lambda nn: rot @ Vector(nn))
        if name == "key":
            kit.set_smooth(me, 70.0)
        else:
            me.uv_layers.remove(me.uv_layers[UV_KEEP])
        kit.log(f"cubby: rebuilt {name}: {len(me.polygons)} faces")
    return kv


# =============================================================================================== eyes
EYE_STEPS = (2, 2)      # the kit's eye (16 round its forward axis, 9 pole to pole) with each step halved: its
                        # outline stays round in a close-up
LID_STEPS = (2, 2)      # the kit's lid (10 round the hinge, 7 from the front edge back) with each step halved: at
                        # the kit's steps the strip of lid in front of the face is one or two facets deep


def _fine_eye(kit, k_seg, k_ring):
    """The kit's eye (eye_pieces) with its steps divided by k_seg and k_ring: the same sphere, every vertex of the
    kit's eye among its vertices."""
    r = kit.EYE_RADIUS_CM
    rings = 9 * k_ring
    prof = [(r * math.sin(math.pi * i / rings), -r * math.cos(math.pi * i / rings)) for i in range(rings + 1)]
    v, f = kit.lathe_pieces(prof, 16 * k_seg)
    return [(x, z, -y) for x, y, z in v], f


def _fine_lid(kit, k_b, k_a):
    """The kit's lid (lid_pieces: a shell round the eye from the front edge back over the top, with a rounded lip)
    with its steps divided by k_b (round the hinge) and k_a (front to back): the same shell, every vertex of the
    kit's lid among its vertices."""
    r_in = kit.EYE_RADIUS_CM + kit.LID_GAP_CM
    r_out = r_in + kit.LID_THICK_CM
    nb, na = 10 * k_b, 7 * k_a
    b0, b1 = math.radians(3), math.radians(177)
    a0 = math.radians(kit.LID_OPEN_EDGE_DEG)
    a1 = a0 + math.radians(kit.LID_SPAN_DEG)

    def P(r, a, b):
        return (r * math.cos(b), r * math.sin(b) * math.sin(a), r * math.sin(b) * math.cos(a))

    verts, faces, grid = [], [], {}
    for layer, r in (("o", r_out), ("i", r_in)):
        for ia in range(na + 1):
            a = a0 + (a1 - a0) * ia / na
            for ib in range(nb + 1):
                b = b0 + (b1 - b0) * ib / nb
                grid[(layer, ia, ib)] = len(verts)
                verts.append(P(r, a, b))
    r_mid = (r_in + r_out) / 2
    lip = math.atan2(kit.LID_THICK_CM * 0.55, r_mid)
    for ib in range(nb + 1):
        b = b0 + (b1 - b0) * ib / nb
        grid[("lip", ib)] = len(verts)
        verts.append(P(r_mid, a0 - lip, b))
    for ia in range(na):
        for ib in range(nb):
            faces.append((grid[("o", ia, ib)], grid[("o", ia + 1, ib)], grid[("o", ia + 1, ib + 1)],
                          grid[("o", ia, ib + 1)]))
            faces.append((grid[("i", ia, ib)], grid[("i", ia, ib + 1)], grid[("i", ia + 1, ib + 1)],
                          grid[("i", ia + 1, ib)]))
    for ib in range(nb):
        faces.append((grid[("lip", ib)], grid[("o", 0, ib)], grid[("o", 0, ib + 1)], grid[("lip", ib + 1)]))
        faces.append((grid[("i", 0, ib)], grid[("lip", ib)], grid[("lip", ib + 1)], grid[("i", 0, ib + 1)]))
        faces.append((grid[("o", na, ib + 1)], grid[("o", na, ib)], grid[("i", na, ib)], grid[("i", na, ib + 1)]))
    for ia in range(na):
        for ib, flip in ((0, False), (nb, True)):
            q = (grid[("o", ia, ib)], grid[("i", ia, ib)], grid[("i", ia + 1, ib)], grid[("o", ia + 1, ib)])
            faces.append(q[::-1] if flip else q)
    for ib, flip in ((0, False), (nb, True)):
        t = (grid[("lip", ib)], grid[("i", 0, ib)], grid[("o", 0, ib)])
        faces.append(t[::-1] if flip else t)
    return verts, faces


def _refine_face_part(kit, o, fine, coarse, smooth_deg):
    """Give o (an eye or a lid, still the kit's size, in its own frame) the finer mesh, after checking that every
    vertex of the kit's mesh is one of its vertices (so it is the same shape), with o's materials and the kit's
    smoothing angle."""
    fv = np.array(fine[0])
    for p in coarse[0]:
        if np.min(np.linalg.norm(fv - np.array(p), axis=1)) > 1e-6:
            raise kit.SpecError(f"cubby: the finer {o.name} is not the kit's shape (the kit's vertex {p} is not on it)")
    me = bpy.data.meshes.new(o.data.name)
    bm = bmesh.new()
    vs = [bm.verts.new(kit.KIT_TO_BLENDER_LOCAL @ Vector(v)) for v in fine[0]]
    for f in fine[1]:
        try:
            bm.faces.new([vs[i] for i in f])
        except ValueError:
            pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for m in o.data.materials:
        me.materials.append(m)
    kit.set_smooth(me, smooth_deg)
    old = o.data
    o.data = me
    bpy.data.meshes.remove(old)
    return len(me.polygons)


def _scale_eyes(kit, ctx):
    f = ctx.spec["face"]
    e = f.get("eyes", {})
    R0 = kit.EYE_RADIUS_CM
    R1 = float(e.get("radius_cm", R0))
    s = R1 / R0
    out = {}
    on = f.get("on", "body")
    lo, _ = kit.world_box([ctx.parts[on]])
    zfront = kit.K(Vector((0, lo[1], 0)))[2] + 10.0
    eye_fine, eye_kit = _fine_eye(kit, *EYE_STEPS), kit.eye_pieces()
    lid_fine, lid_kit = _fine_lid(kit, *LID_STEPS), kit.lid_pieces()
    for side, sg in (("L", 1.0), ("R", -1.0)):
        eye, lid = ctx.parts[f"eye.{side}"], ctx.parts[f"eyelid.{side}"]
        ne = _refine_face_part(kit, eye, eye_fine, eye_kit, 80)
        nl = _refine_face_part(kit, lid, lid_fine, lid_kit, 55)
        hit = ctx.snap(Vector((sg * float(e["x"]), float(e["y"]), float(zfront))), Vector((0, 0, -1)), on)
        if hit is None:
            raise kit.SpecError(f"cubby: eye.{side}'s ray missed the body")
        point, normal = Vector(hit[0]), Vector(hit[1])
        centre = point + normal * (R1 * (2 * kit.EYE_PROUD - 1))
        for o in (eye, lid):
            if abs(s - 1.0) > 1e-9:
                o.data.transform(Matrix.Scale(s, 4))
            Mw = o.matrix_world.copy()
            Mw.translation = kit.B(list(centre))
            o.matrix_world = Mw
        out[side] = {"centre": np.array(centre), "normal": np.array(normal), "radius": R1}
    kit.log(f"cubby: eyes {R1:.2f} cm in radius (the kit's {R0:.2f} x {s:.3f}), at "
            + ", ".join(f"{k} {np.round(v['centre'], 2).tolist()}" for k, v in out.items())
            + f"; each eye {ne} faces and each lid {nl}, the kit's shapes at half its steps")
    return out


# ============================================================================================ the layout
def _uv_area(me, layer=None):
    me.calc_loop_triangles()
    lt = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("loops", lt)
    uv = np.empty(len(me.loops) * 2)
    (me.uv_layers[layer] if layer else me.uv_layers.active).data.foreach_get("uv", uv)
    t = uv.reshape(-1, 2)[lt].reshape(-1, 3, 2)
    d1, d2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
    return float(0.5 * np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]).sum())


def _layout(kit, ctx, objs):
    """Give the parts the module's layout (kept in UV_KEEP through kit.rebake's unwrap), fitted into the unit
    square, and pack it with Blender's packer; returns the texels per design cm where the layout's scale is 1."""
    raw = {}
    for o in objs:
        me = o.data
        a = np.empty(len(me.loops) * 2)
        me.uv_layers[UV_KEEP].data.foreach_get("uv", a)
        raw[o] = a.reshape(-1, 2)
    lo = np.min([a.min(0) for a in raw.values()], 0)
    span = float(np.max([a.max(0) for a in raw.values()], 0).max() - lo.min()) * 1.001
    area0 = 0.0
    for o, a in raw.items():
        me = o.data
        me.uv_layers.active.data.foreach_set("uv", ((a - lo) / span).ravel())
        me.uv_layers.remove(me.uv_layers[UV_KEEP])
        me.update()
        area0 += _uv_area(me) * span * span            # in the raw layout's units (design cm2 at scale 1)
    if bpy.context.object is not None and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    prev = bpy.context.view_layer.objects.active
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, rotate_method="ANY", scale=True, merge_overlap=False,
                            margin_method="FRACTION", margin=MARGIN_PX / TEXTURE_PX, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs:
        o.select_set(False)
    bpy.context.view_layer.objects.active = prev
    # the packer works in whole tiles: bring the layout into the first one, and check it fits there
    allv = []
    for o in objs:
        a = np.empty(len(o.data.loops) * 2)
        o.data.uv_layers.active.data.foreach_get("uv", a)
        allv.append(a.reshape(-1, 2))
    shift = np.floor(np.min([a.min(0) for a in allv], 0))
    if np.any(shift != 0):
        for o, a in zip(objs, allv):
            o.data.uv_layers.active.data.foreach_set("uv", (a - shift).ravel())
            o.data.update()
        allv = [a - shift for a in allv]
    hi = np.max([a.max(0) for a in allv], 0)
    if np.any(hi > 1.0 + 1e-6):
        ctx.problems.error(f"cubby: the packed layout reaches {np.round(hi, 4).tolist()}, outside the texture")
    area1 = sum(_uv_area(o.data) for o in objs)
    used = area1
    per_cm = math.sqrt(area1 / area0) * TEXTURE_PX        # texels per design cm where the layout's scale is 1
    game = per_cm / (kit._game_cm(ctx) * kit.CM)           # per game cm
    by_part = {o.name: round(kit.texel_density(ctx, [o], TEXTURE_PX), 1) for o in objs}
    reb = (ctx.meta.get("rebaked") or [{}])[-1]
    reb["px_per_cm"] = round(game, 2)
    reb["target_px_per_cm"] = PX_PER_CM
    reb["layout"] = ("cubby.py: each piece unrolled by its shape (scales " +
                     ", ".join(f"{k} {v:g}" for k, v in LAYOUT_SCALE.items()) + f", hidden {HIDDEN:g}), packed")
    kit.log(f"cubby: the layout by shape, packed by Blender into {used * 100:.1f}% of the texture: {game:.1f} px per "
            f"game cm where its scale is 1 ({per_cm:.1f} per design cm); over each part as a whole "
            + ", ".join(f"{k} {v}" for k, v in by_part.items()))
    if game < PX_PER_CM * 0.98:
        ctx.problems.warn(f"cubby: the texture reaches {game:.1f} px per game cm, short of {PX_PER_CM}")
    return per_cm


# ============================================================================================== noise
def _rot():
    a, b, c = 0.61, 1.13, 0.37
    Rx = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    Ry = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
    Rz = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    return Rz @ Ry @ Rx


_R = _rot()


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
    """Value noise in -1..1 at points P (n, 3)."""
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


def _fbm(P, octaves, seed, gain=0.5):
    total = np.zeros(len(P))
    amp, norm = 1.0, 0.0
    Q = P
    for o in range(octaves):
        total += amp * _vnoise(Q, seed + 101 * o)
        norm += amp
        Q = (Q @ _R.T) * 2.03
        amp *= gain
    return total / norm


def _cells(P, seed):
    """Worley noise, one random point per unit cell: the distances to the nearest and the second nearest point,
    and the nearest point's random id (0..1)."""
    Pf = np.floor(P).astype(np.int64)
    f1 = np.full(len(P), 9.0)
    f2 = np.full(len(P), 9.0)
    bid = np.zeros(len(P))
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                ix, iy, iz = Pf[:, 0] + dx, Pf[:, 1] + dy, Pf[:, 2] + dz
                d = np.sqrt((P[:, 0] - ix - _hash(ix, iy, iz, seed)) ** 2 +
                            (P[:, 1] - iy - _hash(ix, iy, iz, seed + 1)) ** 2 +
                            (P[:, 2] - iz - _hash(ix, iy, iz, seed + 2)) ** 2)
                nearer = d < f1
                f2 = np.where(nearer, f1, np.minimum(f2, d))
                bid = np.where(nearer, _hash(ix, iy, iz, seed + 3), bid)
                f1 = np.where(nearer, d, f1)
    return f1, f2, bid


# ============================================================================================= texels
def _texels(obj, W, H, pad=0.75):
    """Every texel whose centre lies within pad px of one of obj's UV triangles: (rows, cols, loop triangle,
    barycentrics (n, 3), the loop triangles' loops)."""
    me = obj.data
    me.calc_loop_triangles()
    nt = len(me.loop_triangles)
    lt = np.empty(nt * 3, dtype=np.int64)
    me.loop_triangles.foreach_get("loops", lt)
    lt = lt.reshape(-1, 3)
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2) * np.array((W, H), dtype=np.float64)
    T = uv[lt]
    R, C, I, Bc = [], [], [], []
    for i in range(nt):
        a, b, c = T[i]
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-10:
            continue
        x0 = max(int(math.floor(min(a[0], b[0], c[0]) - pad - 0.5)), 0)
        x1 = min(int(math.ceil(max(a[0], b[0], c[0]) + pad + 0.5)), W - 1)
        y0 = max(int(math.floor(min(a[1], b[1], c[1]) - pad - 0.5)), 0)
        y1 = min(int(math.ceil(max(a[1], b[1], c[1]) + pad + 0.5)), H - 1)
        if x1 < x0 or y1 < y0:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / den
        l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / den
        l3 = 1.0 - l1 - l2
        e = np.array([math.hypot(b[0] - c[0], b[1] - c[1]), math.hypot(c[0] - a[0], c[1] - a[1]),
                      math.hypot(a[0] - b[0], a[1] - b[1])])
        hts = abs(den) / np.maximum(e, 1e-9)
        outside = np.maximum.reduce([-l1 * hts[0], -l2 * hts[1], -l3 * hts[2], np.zeros_like(l1)])
        ys, xs = np.nonzero(outside <= pad)
        if not len(ys):
            continue
        L = np.clip(np.stack([l1[ys, xs], l2[ys, xs], l3[ys, xs]], 1), 0.0, 1.0)
        L /= L.sum(1, keepdims=True)
        R.append(ys + y0)
        C.append(xs + x0)
        I.append(np.full(len(ys), i, dtype=np.int64))
        Bc.append(L)
    if not R:
        return None
    return np.concatenate(R), np.concatenate(C), np.concatenate(I), np.concatenate(Bc), lt


def _texel_frames(kit, obj, tx):
    """Per texel: point (kit cm), normal, tangent and bitangent (the UV directions on the surface, as a
    MikkTSpace-style frame), and the face's tag."""
    rows, cols, tri, bary, lt = tx
    me = obj.data
    nl = len(me.loops)
    lv = np.empty(nl, dtype=np.int64)
    me.loops.foreach_get("vertex_index", lv)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    mw = np.array(obj.matrix_world)
    kc = _kit_np(co @ mw[:3, :3].T + mw[:3, 3], kit.CM)
    cn = np.empty(nl * 3)
    me.corner_normals.foreach_get("vector", cn)
    cn = _kit_dir(cn.reshape(-1, 3) @ mw[:3, :3].T)
    cn /= np.linalg.norm(cn, axis=1, keepdims=True)
    uv = np.empty(nl * 2)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    tp = np.empty(len(me.loop_triangles), dtype=np.int64)
    me.loop_triangles.foreach_get("polygon_index", tp)
    tags = np.zeros(len(me.polygons), dtype=np.int64)
    if TAG in me.attributes:
        me.attributes[TAG].data.foreach_get("value", tags)
    L = lt[tri]
    P = (kc[lv[L]] * bary[:, :, None]).sum(1)
    N = (cn[L] * bary[:, :, None]).sum(1)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    p0, p1, p2 = kc[lv[lt[:, 0]]], kc[lv[lt[:, 1]]], kc[lv[lt[:, 2]]]
    u0, u1, u2 = uv[lt[:, 0]], uv[lt[:, 1]], uv[lt[:, 2]]
    e1, e2 = p1 - p0, p2 - p0
    d1, d2 = u1 - u0, u2 - u0
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    det = np.where(np.abs(det) < 1e-14, 1e-14, det)
    Tt = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None]
    Bt = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det[:, None]
    Tx, Bx = Tt[tri], Bt[tri]
    Tx = Tx - (Tx * N).sum(1, keepdims=True) * N
    Tx /= np.maximum(np.linalg.norm(Tx, axis=1, keepdims=True), 1e-12)
    sgn = np.sign((np.cross(N, Tx) * Bx).sum(1))
    sgn[sgn == 0] = 1.0
    Bx = np.cross(N, Tx) * sgn[:, None]
    return P, N, Tx, Bx, tags[tp[tri]]


def _bump(P, N, T, B, hfun, eps=0.03):
    """Tangent-space normals from a height field hfun (cm) at points P: its gradient by central differences in 3D,
    on the surface."""
    g = np.zeros_like(P)
    for k in range(3):
        d = np.zeros(3)
        d[k] = eps
        g[:, k] = (hfun(P + d) - hfun(P - d)) / (2 * eps)
    g -= (g * N).sum(1, keepdims=True) * N
    n = N - g
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    return np.stack([(n * T).sum(1), (n * B).sum(1), (n * N).sum(1)], 1)


# ============================================================================================== paint
# colours are sRGB; no detail finer than about three texels, so nothing shimmers
VERD = {"base": "#7A8A73", "olive": "#6E7356", "light": "#8FA391", "dark": "#5B6650", "pale": "#A6B6A1",
        "speck": "#5C5238", "bronze": "#927652", "rust": "#7A6446", "worn": "#86704C", "fleck": "#A88457"}
COPPER = {"base": "#D69676", "tarnish": "#A0664A"}
BRASS = "#CDA265"
SLATE = {"base": "#6E6864", "light": "#B4ACA5", "dark": "#47423F", "chip": "#8C847E"}
PEWTER = {"base": "#8D8073", "edge": "#B9AC9C", "dark": "#5F564D"}
SMILE = "#2A1D16"


def _block_edge(P, blk):
    """0 on the middle of a face, rising toward 1 on the block's edges and corners."""
    c, a, n = _se(blk)
    q = np.abs((P - c) / a) ** n
    return np.clip((q.sum(1) - q.max(1)) * 1.6, 0.0, 1.0)


def _smile_field(P, sm):
    """Distance (cm) from the engraved smile line's edge (negative inside it), and its half width there."""
    w = float(sm.get("width_cm", 5.4))
    y_end = float(sm.get("y_cm", 20.8))
    drop = float(sm.get("drop_cm", 1.0))
    th = float(sm.get("thick_cm", 0.4))
    taper = float(sm.get("taper", 0.45))
    x, y = P[:, 0] - float(sm.get("x_cm", 0.0)), P[:, 1]
    half = w / 2
    u = np.clip(x / half, -1.0, 1.0)
    for _ in range(6):         # the nearest point of the curve x = u half, y = y_end - drop (1 - u^2)
        cx, cy = u * half, y_end - drop * (1 - u * u)
        f = (cx - x) * half + (cy - y) * 2 * drop * u
        fp = half * half + (2 * drop * u) ** 2 + (cy - y) * 2 * drop
        u = np.clip(u - f / np.where(np.abs(fp) < 1e-9, 1e-9, fp), -1.0, 1.0)
    cx, cy = u * half, y_end - drop * (1 - u * u)
    hw = th / 2 * (1 - taper * u * u)
    return np.hypot(x - cx, y - cy) - hw, hw


def _verd_wear(P, blk):
    """0 to 1: how worn the patina is, most on the block's edges and corners."""
    return np.clip(_block_edge(P, blk) * 1.1 + 0.4 * _fbm(P / 2.2 + 5.5, 3, 61) - 0.45, 0.0, 1.0)


def _verd_fields(P, blk, sm=None):
    """The verdigris' patterns at points P, as the reference's crisp patina: light and dark mottles about a
    centimetre across with clean edges, fine light and dark grain, small pale crust spots, ragged bronze flecks
    where the patina has worn through to the metal (gathered in places, more on the worn edges) with brighter metal
    in their middles, and small dark pits. With the smile sm, no flecks or pits within about 0.9 cm of it, so it
    reads cleanly from the roost's cameras."""
    warp = np.stack([_fbm(P / 2.0, 2, 301), _fbm(P / 2.0 + 11.0, 2, 307), _fbm(P / 2.0 + 23.0, 2, 311)], 1)
    Pw = P + 0.6 * warp
    mott = _fbm(Pw / 0.8, 2, 23)
    light = _smooth(-0.05, 0.2, mott)
    dark = _smooth(-0.02, 0.2, -mott - 0.12 * _fbm(Pw / 0.55 + 3.3, 2, 29))
    mid = _fbm(Pw / 0.45 + 13.0, 2, 59)
    grain = _vnoise(P / 0.26 + 17.0, 63)
    fine_l = np.maximum(_smooth(0.12, 0.22, mid), _smooth(0.42, 0.55, grain))
    fine_d = np.maximum(_smooth(0.12, 0.22, -mid), _smooth(0.42, 0.55, -grain))
    pale = _smooth(0.27, 0.35, _fbm(Pw / 0.5 + 5.0, 2, 31))
    flk = _fbm(Pw / 0.32 + 9.0, 2, 47, gain=0.4)
    gather = _smooth(-0.25, 0.35, _fbm(P / 3.5 + 2.0, 2, 53))
    wear = _verd_wear(P, blk)
    t = 0.34 - 0.08 * gather - 0.12 * wear
    bronze = _smooth(t, t + 0.04, flk)
    core = _smooth(t + 0.1, t + 0.14, flk)
    f1, _, sid = _cells((P + 0.25 * warp) / 0.6 + 1.7, 71)
    pit = (1 - _smooth(0.24, 0.31, f1)) * (sid < 0.3) * (1 - bronze)
    if sm:
        c, a, _ = _se(blk)
        d_s, _ = _smile_field(P, sm)
        quiet = 1 - (1 - _smooth(0.25, 0.9, d_s)) * _smooth(c[2] + a[2] - 1.5, c[2] + a[2] - 0.8, P[:, 2])
        bronze, core, pit = bronze * quiet, core * quiet, pit * quiet
    return light, dark, fine_l, fine_d, pale, bronze, core, pit, wear


def _shell_height(Q, blk, sm=None):
    light, dark, fine_l, fine_d, pale, bronze, core, pit, wear = _verd_fields(Q, blk, sm)
    return (0.005 * light + 0.004 * fine_l + 0.008 * pale - 0.004 * dark - 0.003 * fine_d - 0.008 * bronze
            - 0.005 * pit + 0.003 * _fbm(Q / 0.8, 2, 41))


def _paint_shell(P, N, T, B, blk, look):
    n = len(P)
    tone = _fbm(P / 6.0, 3, 11)
    tone2 = _fbm(P / 4.0 + 3.0, 2, 13)
    sm = look.get("smile")
    light, dark, fine_l, fine_d, pale, bronze, core, pit, wear = _verd_fields(P, blk, sm)
    stip = _vnoise(P / 0.4, 43)
    streak = _fbm(P * np.array((1 / 0.5, 1 / 2.6, 1 / 0.5)) + 7.0, 2, 37)
    rub = _smooth(0.45, 0.7, wear + 0.2 * _fbm(P / 0.9, 2, 83))
    col = _srgb(VERD["base"])[None, :] * (1.0 + 0.05 * tone)[:, None]
    col = _mix(col, _srgb(VERD["olive"]), 0.3 * _smooth(-0.05, 0.45, tone2))
    col = _mix(col, _srgb(VERD["light"]), 0.3 * light)
    col = _mix(col, _srgb(VERD["dark"]), 0.3 * dark)
    col = _mix(col, _srgb(VERD["pale"]), 0.3 * fine_l)
    col = _mix(col, _srgb(VERD["dark"]), 0.35 * fine_d)
    col = _mix(col, _srgb(VERD["pale"]), 0.3 * pale)
    col = col * (1.0 + 0.05 * stip + 0.03 * streak)[:, None]
    # dark pits; worn edges warm toward bronze; ragged bronze flecks with brighter metal in their middles
    col = _mix(col, _srgb(VERD["speck"]), 0.6 * pit)
    col = _mix(col, _srgb(VERD["worn"]), 0.35 * rub * (1 - bronze))
    tint = _smooth(-0.3, 0.3, _fbm(P / 1.1 + 6.0, 2, 79))
    bcol = _mix(np.broadcast_to(_srgb(VERD["rust"]), (n, 3)), _srgb(VERD["bronze"]), tint)
    col = _mix(col, bcol, 0.6 * bronze)
    col = _mix(col, _srgb(VERD["fleck"]), 0.3 * core)
    rough = 0.86 + 0.03 * light + 0.02 * fine_l + 0.04 * pale - 0.03 * dark - 0.02 * fine_d - 0.06 * rub
    rough = rough * (1 - bronze) + (0.62 - 0.1 * core) * bronze
    metal = bronze * (0.1 + 0.18 * core)
    nts = _bump(P, N, T, B, lambda Q: _shell_height(Q, blk, sm))
    if sm:
        d, hw = _smile_field(P, sm)
        front = _smooth(0.6, 0.8, N[:, 2])
        inside = (1 - _smooth(-0.05, 0.05, d)) * front
        col = _mix(col, _srgb(SMILE), inside)
        rough = rough * (1 - inside) + 0.7 * inside
        metal = metal * (1 - inside)
        near = (d < 0.3) & (front > 0)
        if near.any():
            depth = float(sm.get("depth_cm", 0.05))

            def groove(Q):
                dd, hh = _smile_field(Q, sm)
                x = np.clip(1 + dd / np.maximum(hh, 1e-6), 0.0, 1.0)     # 0 in the line's middle, 1 at its edge
                return _shell_height(Q, blk, sm) - depth * 0.5 * (1 + np.cos(math.pi * x)) * (dd < 0)
            nts[near] = _bump(P[near], N[near], T[near], B[near], groove, eps=0.015)
    # crisp contact shadows where other parts meet the block
    ao = np.zeros(n)
    for K, R in look["caps"]:
        dc = np.linalg.norm(P - K, axis=1) - R
        ao = np.maximum(ao, np.exp(-(np.maximum(dc, 0) / 0.22) ** 2) * (dc > -0.05))
    for ec, er in look["eyes"]:
        rc = er * math.sqrt(max(1 - (1 - 2 * look["eye_proud"]) ** 2, 0.0))
        de = np.linalg.norm(P - ec, axis=1) - rc
        ao = np.maximum(ao, 1.1 * np.exp(-(np.maximum(de, 0) / 0.22) ** 2) * (de > -0.1))
    bx, br = look["bushing"]
    db = np.hypot(P[:, 1] - bx[1], P[:, 2] - bx[2]) - br
    ao = np.maximum(ao, 0.8 * np.exp(-(np.maximum(db, 0) / 0.35) ** 2) * (np.abs(P[:, 0]) > bx[0] - 0.3)
                    * (db > -0.1))
    kcen, krad = look["collar"]
    dk = np.linalg.norm(P - kcen, axis=1) - krad
    ao = np.maximum(ao, 0.9 * np.exp(-(np.maximum(dk, 0) / 0.3) ** 2) * (dk > -0.1))
    col = col * (1 - 0.3 * np.minimum(ao, 1.3))[:, None]
    rough = rough + 0.04 * ao
    return np.clip(col, 0, 1), np.clip(rough, 0.05, 1), np.clip(metal, 0, 1), nts


def _paint_caps(P, N, T, B, look):
    K_all = np.array([k for k, _ in look["caps"]])
    R = look["caps"][0][1]
    rho = np.linalg.norm(P[:, None, :] - K_all[None, :, :], axis=2).min(1)
    m1 = _fbm(P / 2.0, 3, 131)
    m2 = _fbm(P / 0.7, 2, 137)
    rim = _smooth(R - 0.6, R - 0.05, rho)
    tarn = _smooth(0.2, 0.55, _fbm(P / 1.3 + 4.0, 3, 139))
    col = _srgb(COPPER["base"])[None, :] * (1.0 + 0.05 * m1 + 0.03 * m2)[:, None]
    col = _mix(col, _srgb(COPPER["tarnish"]), np.clip(0.22 * tarn + 0.3 * rim, 0, 1))
    rough = 0.36 + 0.05 * m1 + 0.03 * m2 + 0.06 * rim + 0.06 * tarn
    nts = _bump(P, N, T, B, lambda Q: 0.002 * _fbm(Q / 0.8, 2, 141))
    return np.clip(col, 0, 1), np.clip(rough, 0.05, 1), np.ones(len(P)), nts


def _paint_brass(P, N, T, B, ring_fn, dark=None):
    """Antique turned brass: the lathe's fine rings along ring_fn (cm, every 0.5 cm: four texels or more) in its
    sheen and tone, a broad turning tone, a little tarnish."""
    rc = ring_fn(P)
    fine = np.sin(rc * (2 * math.pi / 0.5) + 0.8 * _fbm(P / 2.0, 2, 153))
    rings = 0.6 * np.sin(rc * (2 * math.pi / 1.7)) + 0.4 * np.sin(rc * (2 * math.pi / 3.1) + 1.3)
    m1 = _fbm(P / 1.8, 3, 151)
    col = _srgb(BRASS)[None, :] * (1.0 + 0.02 * fine + 0.025 * rings + 0.04 * m1)[:, None]
    tarn = _smooth(0.25, 0.6, _fbm(P / 1.6 + 2.0, 3, 159)) * 0.25
    col = _mix(col, col * np.array((0.74, 0.66, 0.6)), tarn)
    rough = 0.22 + 0.05 * fine + 0.02 * rings + 0.04 * m1 + 0.12 * tarn
    if dark is not None:
        col = col * (1 - 0.3 * dark)[:, None]
        rough = rough + 0.08 * dark
    nts = _bump(P, N, T, B, lambda Q: 0.0015 * np.sin(ring_fn(Q) * (2 * math.pi / 0.5)) +
                0.0015 * _fbm(Q / 0.9, 2, 157))
    return np.clip(col, 0, 1), np.clip(rough, 0.05, 1), np.ones(len(P)), nts


def _stone_parts(Q, g, seed):
    """The wheel's stone at points Q, as the reference's slate: its place on the wheel; its grain (pale specks,
    and a close fine grain of light and dark flecks, each a few millimetres, warped so they lie in short
    streaks); and the chips knocked off its rims (inside a chip, and how far in from the chip's edge)."""
    sgn, R, Tk = g["side"], g["R"], g["T"]
    a = (Q[:, 0] - g["xc"]) * sgn
    r = np.hypot(Q[:, 1] - g["yc"], Q[:, 2] - g["zc"])
    de = np.maximum(R - r, 0.0) + np.maximum(Tk / 2 - np.abs(a), 0.0)       # 0.29 b on the rim's middle
    s1, _, sid = _cells(Q / 0.55, seed + 7)
    light = (1 - _smooth(0.16, 0.25, s1)) * (sid < 0.26)
    dark = (1 - _smooth(0.15, 0.24, s1)) * (sid > 0.86)
    Qs = Q + 0.35 * np.stack([_vnoise(Q / 0.9 + 1.3, seed + 31), _vnoise(Q / 0.9 + 4.1, seed + 37),
                              _vnoise(Q / 0.9 + 8.9, seed + 41)], 1)
    fl = _vnoise(Qs / 0.4 + 3.0, seed + 21)
    fd = _vnoise(Qs / 0.38 + 5.0, seed + 23)
    light = np.maximum(light, 0.4 * _smooth(0.32, 0.5, fl))
    dark = np.maximum(dark, 0.5 * _smooth(0.3, 0.48, fd))
    c1, c2, cid = _cells(np.stack([a * 1.2, Q[:, 1], Q[:, 2]], 1) / 0.9 + seed * 0.37, seed + 11)
    reach = 0.4 + 0.5 * (0.5 + 0.5 * _vnoise(Q / 1.0 + 7.7, seed + 13))
    inside = (cid < 0.2) * (1 - _smooth(reach - 0.08, reach, de))
    wall = _smooth(0.0, 0.1, 0.5 * (c2 - c1))
    return a, r, de, light, dark, inside, wall


def _paint_slate(P, N, T, B, g, seed):
    a, r, de, light, dark, inside, wall = _stone_parts(P, g, seed)
    m1 = _fbm(P / 4.5, 3, seed)
    m2 = _fbm(P / 1.2, 3, seed + 3)
    g1 = _vnoise(P / 0.45, seed + 5)
    bed = _fbm(P * np.array((1 / 0.35, 1 / 1.8, 1 / 0.35)) + seed * 0.11, 2, seed + 45)   # the slate's bedding
    col = _srgb(SLATE["base"])[None, :] * (1.0 + 0.06 * m1 + 0.07 * m2 + 0.05 * g1 + 0.08 * bed)[:, None]
    col = _mix(col, _srgb(SLATE["light"]), 0.6 * light)
    col = _mix(col, _srgb(SLATE["dark"]), 0.55 * dark)
    chip = inside * wall
    col = _mix(col, _srgb(SLATE["chip"]) * (1 + 0.04 * g1)[:, None], 0.5 * chip)
    col = col * (1 - 0.2 * inside * (1 - wall))[:, None]       # the chip's broken edge in its own shadow
    tread = (np.abs(a) < g["T"] / 2 - g["b"]) & (r > g["R"] - 0.05)
    col[tread] *= 0.94
    rough = 0.86 + 0.04 * m2 + 0.03 * g1 - 0.08 * light + 0.04 * chip
    rough[tread] -= 0.06

    def height(Q):
        _, _, _, li, _, ins, wa = _stone_parts(Q, g, seed)
        h = 0.005 * _vnoise(Q / 0.45, seed + 5) + 0.006 * _fbm(Q / 1.2, 2, seed + 3) + 0.004 * li
        return h - 0.05 * ins * wa
    nts = _bump(P, N, T, B, height)
    return np.clip(col, 0, 1), np.clip(rough, 0.05, 1), np.zeros(len(P)), nts


def _paint_pewter(P, N, T, B, key_obj, kit, kv):
    Mi = np.array(key_obj.matrix_world.inverted())
    Pb = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1) * kit.CM
    v = (Pb @ Mi[:3, :3].T + Mi[:3, 3])[:, 2] / kit.CM        # key-local v (along the shank)
    Wd = np.array(key_obj.matrix_world.to_3x3() @ Vector((0, -1, 0)))     # key-local w (the bow's normal)
    Wk = np.array((Wd[0], Wd[2], -Wd[1]))
    Wk /= np.linalg.norm(Wk)
    flat = np.abs((N * Wk).sum(1))
    bowish = _smooth(kv["base"] - 0.6, kv["base"] + 0.2, v)
    edge = (1 - _smooth(0.35, 0.85, flat)) * bowish
    m1 = _fbm(P / 1.4, 3, 171)
    m2 = _fbm(P / 0.6, 2, 173)
    p1, _, pid = _cells(P / 0.45, 177)
    pit = (1 - _smooth(0.17, 0.28, p1)) * (pid < 0.3)
    col = _srgb(PEWTER["base"])[None, :] * (1.0 + 0.07 * m1 + 0.04 * m2)[:, None]
    col = _mix(col, _srgb(PEWTER["edge"]), 0.75 * edge)
    neck = (1 - bowish) * _smooth(0.0, -2.0, v - kv["base"])        # darker down the shank, toward the collar
    col = _mix(col, _srgb(PEWTER["dark"]), np.clip(0.5 * pit + 0.4 * neck, 0, 1))
    rough = 0.52 + 0.05 * m1 - 0.2 * edge + 0.06 * pit

    def height(Q):
        q1, _, qid = _cells(Q / 0.45, 177)
        return -0.009 * (1 - _smooth(0.17, 0.28, q1)) * (qid < 0.3) + 0.003 * _fbm(Q / 0.6, 2, 173)
    nts = _bump(P, N, T, B, height, eps=0.02)
    return np.clip(col, 0, 1), np.clip(rough, 0.05, 1), np.ones(len(P)), nts


def _fill_empty(arrs, filled, iters=24):
    """Grow the painted texels outward into the empty ones (the islands' margins), then fill the rest flat."""
    f = filled.copy()
    shifts = (((slice(1, None), slice(None)), (slice(None, -1), slice(None))),
              ((slice(None, -1), slice(None)), (slice(1, None), slice(None))),
              ((slice(None), slice(1, None)), (slice(None), slice(None, -1))),
              ((slice(None), slice(None, -1)), (slice(None), slice(1, None))))
    for _ in range(iters):
        cnt = np.zeros(f.shape)
        acc = [np.zeros_like(a) for a in arrs]
        for dst, src in shifts:
            m = f[src].astype(np.float64)
            cnt[dst] += m
            for k, a in enumerate(arrs):
                acc[k][dst] += a[src] * m[..., None]
        new = (~f) & (cnt > 0)
        if not new.any():
            break
        for k, a in enumerate(arrs):
            a[new] = acc[k][new] / cnt[new][:, None]
        f |= new
    for a in arrs:
        a[~f] = a[f].mean(0)


def _paint(kit, ctx, objs, imgs, look):
    W, H = imgs["basecolor"].size
    bc = np.zeros((H, W, 3))
    mr = np.zeros((H, W, 3))
    nm = np.zeros((H, W, 3))
    filled = np.zeros((H, W), dtype=bool)
    blk = ctx.spec["parts"]["body"].get("block") or {}
    counts = {}
    for o in objs:
        tx = _texels(o, W, H)
        if tx is None:
            continue
        rows, cols = tx[0], tx[1]
        P, N, T, B, tags = _texel_frames(kit, o, tx)
        for tag in sorted(set(tags.tolist())):
            idx = np.nonzero(tags == tag)[0]
            for s in range(0, len(idx), 300000):
                sl = idx[s:s + 300000]
                args = (P[sl], N[sl], T[sl], B[sl])
                if tag == SHELL:
                    out = _paint_shell(*args, blk, look)
                elif tag == CAP:
                    out = _paint_caps(*args, look)
                elif tag == BUSHING:
                    out = _paint_brass(*args, lambda Q: np.abs(Q[:, 0]))
                elif tag == DISC:
                    out = _paint_slate(*args, look["wheels"][o.name], 1000 + (37 if o.name.endswith(".R") else 0))
                elif tag == HUB:
                    g = look["wheels"][o.name]
                    rr = np.hypot(args[0][:, 1] - g["yc"], args[0][:, 2] - g["zc"])
                    aa = (args[0][:, 0] - g["xc"]) * g["side"]
                    dark = np.exp(-((rr - g["dome_r"]) / 0.18) ** 2) * (aa < g["step_top"] + 0.1)
                    if g["step_r"] > 0:
                        dark = np.maximum(dark, np.exp(-((rr - g["step_r"]) / 0.18) ** 2) * (aa < g["top"] + 0.08))
                    dark = np.maximum(dark, np.exp(-((rr - g["hub_r"]) / 0.22) ** 2) * (aa < g["a_out"] + 0.08))
                    radial = (lambda gg: (lambda Q: np.hypot(Q[:, 1] - gg["yc"], Q[:, 2] - gg["zc"])))(g)
                    out = _paint_brass(*args, radial, dark=dark)
                elif tag == KEY:
                    out = _paint_pewter(*args, o, kit, look["key"])
                else:
                    continue
                col, rough, metal, nts = out
                r_, c_ = rows[sl], cols[sl]
                bc[r_, c_] = col
                mr[r_, c_, 0] = 1.0
                mr[r_, c_, 1] = rough
                mr[r_, c_, 2] = metal
                nm[r_, c_] = nts
                filled[r_, c_] = True
                counts[tag] = counts.get(tag, 0) + len(sl)
    _fill_empty([bc, mr, nm], filled)
    nm /= np.maximum(np.linalg.norm(nm, axis=2, keepdims=True), 1e-9)
    out_n = nm * 0.5 + 0.5
    for role, arr in (("basecolor", bc), ("metallic-roughness", mr), ("normal", out_n)):
        img = imgs[role]
        px = np.ones((H, W, 4), dtype=np.float32)
        px[..., :3] = np.clip(arr, 0.0, 1.0)
        img.pixels.foreach_set(px.ravel())
        img.update()
        kit._repack_png(img)
    dbg = os.environ.get("CUBBY_DEBUG")
    if dbg:
        os.makedirs(dbg, exist_ok=True)
        kit.save_png(bc[::-1], os.path.join(dbg, "basecolor.png"))
        kit.save_png(mr[::-1], os.path.join(dbg, "mr.png"))
        kit.save_png(out_n[::-1], os.path.join(dbg, "normal.png"))
    names = {SHELL: "shell", CAP: "caps", BUSHING: "bushings", DISC: "stone", HUB: "hubs", KEY: "key"}
    kit.log("cubby: painted " + ", ".join(f"{names.get(k, k)} {v} texels" for k, v in sorted(counts.items()))
            + f"; {int(filled.sum())} of {W * H} texels under faces")
    return {names.get(k, str(k)): v for k, v in sorted(counts.items())}


# =============================================================================================== hooks
def after_tripo(kit, ctx):
    body = ctx.parts["body"]
    if any(abs(body.matrix_world[i][j] - (1.0 if i == j else 0.0)) > 1e-9 for i in range(4) for j in range(4)):
        raise kit.SpecError("cubby: the body is expected untransformed after the split")
    ps = ctx.spec["parts"]["body"]
    blk = ps.get("block") or {}
    c, a, n = _se(blk)
    x_wheel = float((ctx.spec["parts"].get("wheel.L") or {}).get("wheel", {}).get("inner_x_cm", 13.8))
    M = _Mesh()
    nb = _block(M, blk)
    nc = _caps(M, blk, ps.get("caps") or {})
    nbu = _bushings(M, ps.get("bushings") or {}, float(c[0] + a[0]), x_wheel)
    me = body.data
    while len(me.materials) > 1:
        me.materials.pop()
    _write_world(kit, me, M)
    ctx.kinds["body"] = "module"
    kit.log(f"cubby: the block: {nb} quads round {np.round(c, 2).tolist()}, half {np.round(a, 2).tolist()} cm, "
            f"exponent {n:g}; caps {nc} faces; bushings {nbu} faces; {len(me.polygons)} faces in all")


def after_parts(kit, ctx):
    # 1. the wheels roll true
    for name in ("wheel.L", "wheel.R"):
        o = ctx.parts.get(name)
        if o is None:
            continue
        kc = _kit_np(kit.mesh_np(o) - np.array(o.matrix_world.translation), kit.CM)
        rad = np.hypot(kc[:, 1], kc[:, 2])
        disc = np.abs(kc[:, 0]) < 2.3
        rmax = rad[disc].max()
        rim = disc & (rad > rmax - 0.01)
        ang = np.degrees(np.arctan2(kc[rim, 1], kc[rim, 2]))
        kit.log(f"cubby: {name} rim radius {rmax:.4f} cm about its pivot (spread {np.ptp(rad[rim]):.5f} cm over "
                f"{rim.sum()} rim vertices round {np.ptp(ang):.0f} deg)")
        if np.ptp(rad[rim]) > 0.01:
            ctx.problems.error(f"cubby: {name} is not round about its pivot")
    # 2. the eyes
    eyes = _scale_eyes(kit, ctx)
    # 3. the key
    kv = _rebuild_key(kit, ctx)
    # 4. one texture set: kit.rebake makes it, the module lays it out and paints it
    parts = ["body", "wheel.L", "wheel.R", "key"]
    kit.rebake(ctx, parts, px_per_cm=1.0, size=TEXTURE_PX, name="paint", angle_deg=66.0, margin_px=MARGIN_PX,
               supersample=1)
    objs = [ctx.parts[p] for p in parts]
    _layout(kit, ctx, objs)
    ps = ctx.spec["parts"]["body"]
    blk = ps.get("block") or {}
    R_cap = float((ps.get("caps") or {}).get("reach_cm", 5.3))
    bu = ps.get("bushings") or {}
    collar = ctx.parts["key-collar"]
    look = {
        "caps": [(K, R_cap) for K, _ in _corners(blk)],
        "eyes": [(v["centre"], v["radius"]) for v in eyes.values()],
        "eye_proud": kit.EYE_PROUD,
        "bushing": (np.array((float(bu.get("bead_x_cm", 12.55)), float(bu.get("axle_y_cm", 20.0)),
                              float(bu.get("axle_z_cm", 0.0)))),
                    float(bu.get("radius_cm", 5.6)) + float(bu.get("bead_cm", 0.2))),
        "collar": (np.array(kit.K(collar.matrix_world.translation)), kv["rf"]),
        "smile": ps.get("smile"),
        "wheels": {n: _wheel_geom(n, ctx.spec["parts"][n]) for n in ("wheel.L", "wheel.R")},
        "key": kv,
    }
    imgs = kit.part_images(ctx.parts["body"])
    counts = _paint(kit, ctx, objs, imgs, look)
    for o in objs + [collar]:
        if TAG in o.data.attributes:
            o.data.attributes.remove(o.data.attributes[TAG])
    ctx.meta["cubby"] = {"eye_radius_cm": round(float(eyes["L"]["radius"]), 3), "painted_texels": counts}
