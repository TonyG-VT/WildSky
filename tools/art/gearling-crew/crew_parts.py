"""crew_parts.py: the parts all ten Gearlings share, built once here and used by every body's script.

The block is the same on all ten (Look C, README of gearlings-v2): a 20 cm cube on the floor, a cross seam on every
face with rows of rivets, a brass cap on every corner, two real eyes on the front, one round brass clasp in the middle
of each side, one brass-collared socket in the middle of the top and the same underneath.

A body's script gets:
  BLOCK, F, CB          the block: 20 cm to the caps and rivet heads; its painted faces are 2 mm under them (F is
                        half a painted face), centred on CB, standing on the floor
  EYE_AT, CLASP_AT, SOCKET_AT   where the fittings sit on the block (face, a, b): the same on all ten
  Loaf                  a work-shape warp: the block skin -> a rounded cowl (its sizes and radii are the body's)
  Skin(crew, warp, ...) the shell: the block's painted skin warped smoothly into the body's cover, with seams,
                        rivets, sockets and corner caps. Rigid mounting flanges support the fittings without folding
                        the cover. .build() registers the shell parts and returns the fitting frames.
  add_eyes(crew, skin, parent)    eyeball, brass rim with its dark cup, upper and lower lids; joints
                                  eye-mount.X > eye.X, eyelid.X, eyelid.low.X, and a separate fold-only eye-rim.X;
                                  returns the rig map's 'eyes' table
  add_clasps(crew, skin, parent)  riveted plate in its round recess and the hinged hook; joints clasp.X > hook.X;
                                  returns the rig map's 'clasp' table
  fold_mounts(crew, skin)         each mount's place in the block, as a pose (rig map 'fold' -> 'mounts')

Coordinates are the crew kit's: Blender, metres, Z up, the front faces -Y, the Gearling's own left is +X.
Each cube face has its own (a, b) coordinates: a along `ua`, b along `ub`, with ua x ub = the face's outward normal.
"""
import sys

sys.dont_write_bytecode = True

import math
import os
from types import SimpleNamespace

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Quaternion, Vector  # noqa: E402
from mathutils.geometry import delaunay_2d_cdt  # noqa: E402

import crew_kit as CK  # noqa: E402
from crew_kit import R, T  # noqa: E402
import propkit as K  # noqa: E402

BLOCK = 0.2
F = 0.098                       # half a painted face: the caps and rivet heads reach 0.1
CB = np.array([0.0, 0.0, 0.1])  # the block's centre
R_EDGE = 0.010                  # the painted block's edge rounding
SEAM_W = 0.0008                 # half a groove's width
SEAM_D = 0.0007                 # a groove's depth

FACES = {
    'front': ((0.0, -1.0, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
    'back': ((0.0, 1.0, 0.0), (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
    'left': ((1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
    'right': ((-1.0, 0.0, 0.0), (0.0, -1.0, 0.0), (0.0, 0.0, 1.0)),
    'top': ((0.0, 0.0, 1.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0)),
    'bottom': ((0.0, 0.0, -1.0), (1.0, 0.0, 0.0), (0.0, -1.0, 0.0)),
}
FACE_IDS = list(FACES)
FN = {k: tuple(np.array(v[i]) for i in range(3)) for k, v in FACES.items()}   # face -> (n, ua, ub) as arrays

# Where the fittings sit on the block: (face, a, b). On the front face a points to the Gearling's left.
EYE_AT = {'L': ('front', 0.05, 0.0), 'R': ('front', -0.05, 0.0)}
CLASP_AT = {'L': ('left', 0.0, 0.0), 'R': ('right', 0.0, 0.0)}
SOCKET_AT = {'top': ('top', 0.0, 0.0), 'bottom': ('bottom', 0.0, 0.0)}

EYE = dict(r=0.0165, depth=0.005, rim_in=0.0195, rim_out=0.024, rim_h=0.007, hole=0.0215, pad0=0.027, pad1=0.045,
           upper_open=22.0, upper_shut=30.0, lower_open=-28.0, lower_shut=-20.0)
CLASP = dict(r=0.035, hole=0.0352, pad0=0.040, pad1=0.062, hook_a=-0.006, hinge_b=0.018, open_deg=-100.0)
SOCKET = dict(r_in=0.02, r_out=0.03, hole=0.029, depth=0.03, pad0=0.033, pad1=0.052)
CAP = dict(L=0.03, t=0.002, r=0.012)
RIVET = dict(r=0.0024, h=0.0013, sink=0.0003)


# ---------------------------------------------------------------------------------------------- small maths

def smoothstep(e0, e1, x):
    t = np.clip((np.asarray(x, dtype=np.float64) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def unit(v, axis=-1):
    v = np.asarray(v, dtype=np.float64)
    n = np.linalg.norm(v, axis=axis, keepdims=True)
    return v / np.maximum(n, 1e-12)


def cube_pt(face, a, b):
    """The point on the plain cube (half F about CB) at face coordinates (a, b): arrays broadcast."""
    n, ua, ub = FN[face]
    a = np.asarray(a, dtype=np.float64)[..., None]
    b = np.asarray(b, dtype=np.float64)[..., None]
    return CB + n * F + ua * a + ub * b


def round_box(p, half=F, r=R_EDGE, c=CB):
    """Points on a box surface (or near it) pulled onto the box with its edges rounded by r: (points, normals)."""
    d = np.asarray(p, dtype=np.float64) - c
    inner = np.clip(d, -(half - r), half - r)
    v = d - inner
    ln = np.linalg.norm(v, axis=-1, keepdims=True)
    nrm = v / np.maximum(ln, 1e-12)
    return c + inner + r * nrm, nrm


def mat_from_frame(o, x, y, z):
    M = Matrix.Identity(4)
    for i in range(3):
        M[i][0], M[i][1], M[i][2], M[i][3] = x[i], y[i], z[i], o[i]
    return M


def apply(M, pts):
    m = np.array(M)
    return np.asarray(pts, dtype=np.float64) @ m[:3, :3].T + m[:3, 3]


def axis_samples(fine, coarse, band=0.014, extra=()):
    """Positions from -F to F along a face: `fine` steps within `band` of each edge, `coarse` between, and the given
    extra positions. Sorted, with near-duplicates removed."""
    def run(a, b, step):
        n = max(1, int(math.ceil((b - a) / step - 1e-9)))
        return list(np.linspace(a, b, n + 1))
    s = run(-F, -F + band, fine) + run(-F + band, F - band, coarse) + run(F - band, F, fine)
    s += list(extra)
    s = sorted(set(round(float(x), 9) for x in s))
    out = [s[0]]
    for x in s[1:]:
        if x - out[-1] > 1e-6:
            out.append(x)
        else:
            out[-1] = x if abs(x) < abs(out[-1]) else out[-1]
    out[0], out[-1] = -F, F
    return np.array(out)


# ---------------------------------------------------------------------------------------------- the work shape

class Loaf:
    """A warp from the block skin to a rounded cowl. The cowl is a box with half sizes h = (hx, hy, hz) about the
    centre c, its vertical edges rounded by r_side, its top edges by r_top and its bottom edges by r_bottom, its top
    domed up by `dome` in the middle. Each block point is carried along a ray from the cowl's centre: the block's
    face centres land on the cowl's face centres. `spread` pushes block points out from the middle along x before
    that (0 = none; the eyes land further out), `z_shift` moves the block's mid-height line on the cowl (metres on
    the cowl, negative = lower)."""

    def __init__(self, c, h, r_side, r_top, r_bottom, dome=0.0, spread=0.0, z_shift=0.0):
        self.c = np.array(c, dtype=np.float64)
        self.h = np.array(h, dtype=np.float64)
        self.r_side, self.r_top, self.r_bottom, self.dome = r_side, r_top, r_bottom, dome
        self.spread, self.z_shift = spread, z_shift

    def sdf(self, p):
        p = np.asarray(p, dtype=np.float64) - self.c
        hx, hy, hz = self.h
        rs = self.r_side
        dx = np.abs(p[..., 0]) - (hx - rs)
        dy = np.abs(p[..., 1]) - (hy - rs)
        d2 = np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - rs
        up = p[..., 2] > 0
        hz_eff = hz + np.where(up, self.dome * np.clip(1 - (p[..., 0] / hx) ** 2, 0, 1)
                               * np.clip(1 - (p[..., 1] / hy) ** 2, 0, 1), 0.0)
        wz = np.abs(p[..., 2]) - hz_eff
        r = np.where(up, self.r_top, self.r_bottom)
        qx, qz = d2 + r, wz + r
        return np.minimum(np.maximum(qx, qz), 0) + np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) - r

    def normal(self, p, e=1e-5):
        p = np.asarray(p, dtype=np.float64)
        g = np.stack([(self.sdf(p + np.array(d)) - self.sdf(p - np.array(d))) for d in
                      ((e, 0, 0), (0, e, 0), (0, 0, e))], axis=-1)
        return unit(g)

    def __call__(self, q):
        """Plain cube points (absolute, Blender) -> points on the cowl."""
        d = (np.asarray(q, dtype=np.float64) - CB) / F
        x = d[..., 0] * (1.0 + self.spread * (1.0 - np.clip(d[..., 0] ** 2, 0, 1)))
        zs = self.z_shift / self.h[2]
        z = d[..., 2] + zs * (1.0 - np.clip(d[..., 2] ** 2, 0, 1))
        dirn = unit(np.stack([x * self.h[0], d[..., 1] * self.h[1], z * self.h[2]], axis=-1))
        lo = np.zeros(dirn.shape[:-1])
        hi = np.full(dirn.shape[:-1], float(np.linalg.norm(self.h)) * 1.6 + 0.05)
        for _ in range(48):
            mid = (lo + hi) / 2
            inside = self.sdf(self.c + dirn * mid[..., None]) < 0
            lo = np.where(inside, mid, lo)
            hi = np.where(inside, hi, mid)
        return self.c + dirn * ((lo + hi) / 2)[..., None]


# ---------------------------------------------------------------------------------------------- the skin

class Skin:
    """The shell: the block's painted skin (with its seams, rivets, sockets and corner caps) and the body's cover it
    warps into. Make it, then call build().

    crew      the Crew being built
    warp      a callable: plain cube points (N x 3, absolute) -> work-shape points (a Loaf, or the body's own)
    turn      {fitting key: Matrix(3x3)} an extra turn of a fitting's frame on the work shape (the eyes looking out a
              little); keys 'eye.L', 'eye.R', 'clasp.L', 'clasp.R', 'socket.top', 'socket.bottom'
    place     {fitting key: (x, y, z)} put a fitting's centre at this point on the work shape instead of where the
              warp carries it (its flange follows)
    slits     [(face, a, b0, b1, w)]: a cut along a seam (at a, from b to b, in block coordinates) that the work shape
              opens to a slot 2w wide in face units with round ends; it closes into the seam on the block
    cap_hide  (point, scale): where the corner caps sit, shrunk, inside the cover while the body works
    grp       which of crew.shell_joints the skin follows (index)
    """

    def __init__(self, crew, warp, turn=None, place=None, slits=(), cap_hide=((0.0, 0.05, 0.3), 0.2), grp=0):
        self.crew, self.warp = crew, warp
        self.turn, self.place = dict(turn or {}), dict(place or {})
        self.slits = [SimpleNamespace(face=s[0], a=s[1], b0=s[2], b1=s[3], w=s[4], R=max(0.018, 2.0 * s[4]))
                      for s in slits]
        self.cap_hide = (np.array(cap_hide[0], dtype=np.float64), float(cap_hide[1]))
        self.grp = int(grp)
        lite = crew.lite
        self.fine, self.coarse = (0.0065, 0.013) if lite else (0.0034, 0.0068)
        self.rivet_step = 0.027 if lite else 0.018
        self.fit = {}
        for k, (f, a, b) in EYE_AT.items():
            self.fit['eye.' + k] = SimpleNamespace(face=f, a=a, b=b, hole=EYE['hole'], pad0=EYE['pad0'],
                                                   pad1=EYE['pad1'], rivet_clear=EYE['rim_out'] + 0.004)
        for k, (f, a, b) in CLASP_AT.items():
            self.fit['clasp.' + k] = SimpleNamespace(face=f, a=a, b=b, hole=CLASP['hole'], pad0=CLASP['pad0'],
                                                     pad1=CLASP['pad1'], rivet_clear=CLASP['r'] + 0.004)
        for k, (f, a, b) in SOCKET_AT.items():
            self.fit['socket.' + k] = SimpleNamespace(face=f, a=a, b=b, hole=SOCKET['hole'], pad0=SOCKET['pad0'],
                                                      pad1=SOCKET['pad1'], rivet_clear=SOCKET['r_out'] + 0.003)
        self._frames()

    # ------------------------------------------------------------------ frames
    def _raw_work(self, face, a, b):
        return self.warp(cube_pt(face, a, b))

    def _frames(self):
        """Each fitting's frame on the block and on the work shape (origin on the surface, x along a, y along b, z
        out), and the rigid conversion between them. Mounting flanges use these frames; the skin does not blend
        between them."""
        e = 2e-4
        for key, ft in self.fit.items():
            n, ua, ub = FN[ft.face]
            ob = cube_pt(ft.face, ft.a, ft.b)
            ft.block = mat_from_frame(ob, ua, ub, n)
            ow = self._raw_work(ft.face, ft.a, ft.b)
            ta = self._raw_work(ft.face, ft.a + e, ft.b) - self._raw_work(ft.face, ft.a - e, ft.b)
            tb = self._raw_work(ft.face, ft.a, ft.b + e) - self._raw_work(ft.face, ft.a, ft.b - e)
            z = unit(np.cross(ta, tb))
            x = unit(ta - z * np.dot(ta, z))
            y = np.cross(z, x)
            if key in self.place:
                ow = np.array(self.place[key], dtype=np.float64)
            if key in self.turn:
                Rm = np.array(self.turn[key])
                x, y, z = Rm @ x, Rm @ y, Rm @ z
            ft.work = mat_from_frame(ow, x, y, z)
            ft.rigid = ft.work @ ft.block.inverted()

    def frame(self, key, shape='work'):
        return getattr(self.fit[key], shape).copy()

    # ------------------------------------------------------------------ the work map
    def _slit_move(self, face, a, b, side):
        """Face coordinates moved to open the slits (work shape only). side: 0 for ordinary points, -1/+1 for the
        two copies of a point on a slit."""
        a = np.array(a, dtype=np.float64)
        b = np.array(b, dtype=np.float64)
        side = np.asarray(side)
        for s in self.slits:
            if s.face != face:
                continue
            cb = np.clip(b, s.b0, s.b1)
            da, db = a - s.a, b - cb
            dist = np.hypot(da, db)
            edge = np.minimum(F - np.abs(a), F - np.abs(b))
            push = s.w * (1.0 - smoothstep(0.0, s.R, dist)) * smoothstep(0.0, 0.012, edge)
            ok = (side == 0) & (dist > 1e-12)
            k = np.where(ok, (dist + push) / np.maximum(dist, 1e-12), 1.0)
            na = np.where(ok, s.a + da * k, a)
            nb = np.where(ok, cb + db * k, b)
            # the two copies of the slit open into a slot with round ends
            on = side != 0
            st, sb = s.b1 - b, b - s.b0
            th_t = np.clip(st / s.w, 0, 1) * (math.pi / 2)
            th_b = np.clip(sb / s.w, 0, 1) * (math.pi / 2)
            sa = np.where(st < s.w, s.a + side * s.w * np.sin(th_t),
                          np.where(sb < s.w, s.a + side * s.w * np.sin(th_b), s.a + side * s.w))
            sbb = np.where(st < s.w, s.b1 - s.w + s.w * np.cos(th_t),
                           np.where(sb < s.w, s.b0 + s.w - s.w * np.cos(th_b), b))
            a = np.where(on, sa, na)
            b = np.where(on, sbb, nb)
        return a, b

    def work_pos(self, face, a, b, side=0):
        """The work-shape point for face coordinates (arrays): a smooth warp, with any slits opened.

        Fittings use rigid mounting flanges instead of blending this warp with a different rigid transform. That
        blend could reverse the surface around an opening and bake black metal patches onto the folded block.
        """
        a = np.asarray(a, dtype=np.float64)
        b = np.asarray(b, dtype=np.float64)
        ma, mb = self._slit_move(face, a, b, np.broadcast_to(side, a.shape))
        return self.warp(cube_pt(face, ma, mb))

    def work_frame(self, face, a, b, side=0, e=2e-4):
        """(origin, x, y, z) of the work map at face coordinates (arrays)."""
        o = self.work_pos(face, a, b, side)
        ta = self.work_pos(face, a + e, b, side) - self.work_pos(face, a - e, b, side)
        tb = self.work_pos(face, a, b + e, side) - self.work_pos(face, a, b - e, side)
        z = unit(np.cross(ta, tb))
        x = unit(ta - z * np.sum(ta * z, axis=-1, keepdims=True))
        y = np.cross(z, x)
        return o, x, y, z

    # ------------------------------------------------------------------ the painted skin
    def _face_mesh(self, face, samples):
        """Constrained triangulation of one face: boundary, grid, hole circles, seam grooves. Returns 2D points,
        triangles and per-point flags."""
        n_seg = 16 if self.crew.lite else 28
        pts, edges, flag = [], [], []

        def add(p, f=0):
            pts.append(Vector((float(p[0]), float(p[1]))))
            flag.append(f)
            return len(pts) - 1

        # boundary, counter-clockwise: b=-F (a up), a=F (b up), b=F (a down), a=-F (b down)
        ring = []
        for s in samples[:-1]:
            ring.append((s, -F))
        for s in samples[:-1]:
            ring.append((F, s))
        for s in samples[::-1][:-1]:
            ring.append((s, F))
        for s in samples[::-1][:-1]:
            ring.append((-F, s))
        ids = [add(p) for p in ring]
        edges += [(ids[i], ids[(i + 1) % len(ids)]) for i in range(len(ids))]
        holes = [(ft.a, ft.b, ft.hole) for ft in self.fit.values() if ft.face == face]

        def in_hole(a, b, grow=0.0):
            return any(math.hypot(a - ha, b - hb) < hr + grow for ha, hb, hr in holes)

        for ha, hb, hr in holes:
            m = max(n_seg, int(2 * math.pi * hr / (self.fine * 1.1)))
            hid = [add((ha + hr * math.cos(2 * math.pi * k / m), hb + hr * math.sin(2 * math.pi * k / m))) for k in
                   range(m)]
            edges += [(hid[k], hid[(k + 1) % m]) for k in range(m)]

        # seams: a = 0 and b = 0, each a groove (centre line down, two edge lines up), running right up to the
        # fittings (their rims and plates cover the ends)
        clear = 0.0006

        def cut_at(p, q):
            """Where the segment p..q crosses the nearest hole's clearance circle."""
            best = None
            for ha, hb, hr in holes:
                R2 = hr + clear
                d = (q[0] - p[0], q[1] - p[1])
                f = (p[0] - ha, p[1] - hb)
                A = d[0] ** 2 + d[1] ** 2
                Bq = 2 * (f[0] * d[0] + f[1] * d[1])
                C = f[0] ** 2 + f[1] ** 2 - R2 * R2
                disc = Bq * Bq - 4 * A * C
                if disc < 0 or A == 0:
                    continue
                for t in ((-Bq - math.sqrt(disc)) / (2 * A), (-Bq + math.sqrt(disc)) / (2 * A)):
                    if 0.0 <= t <= 1.0 and (best is None or abs(t - 0.5) < abs(best - 0.5)):
                        best = t
            t = 0.5 if best is None else best
            return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)

        def seam(axis, off, f):
            line = [((off, s) if axis == 'a' else (s, off)) for s in samples]
            segs, cur, prev = [], [], None
            for p in line:
                inside = in_hole(p[0], p[1], clear)
                if inside:
                    if cur and prev is not None:
                        cur.append(cut_at(prev, p))
                    if len(cur) > 1:
                        segs.append(cur)
                    cur = []
                else:
                    if not cur and prev is not None and in_hole(prev[0], prev[1], clear):
                        cur.append(cut_at(prev, p))
                    cur.append(p)
                prev = p
            if len(cur) > 1:
                segs.append(cur)
            for sgm in segs:
                sid = [add(p, f) for p in sgm]
                edges.extend((sid[k], sid[k + 1]) for k in range(len(sid) - 1))

        for axis in ('a', 'b'):
            seam(axis, 0.0, 1)
            seam(axis, SEAM_W, 0)
            seam(axis, -SEAM_W, 0)

        # the grid inside, kept clear of the constraints
        def step(s):
            return self.fine if abs(s) > F - 0.014 else self.coarse
        for a in samples[1:-1]:
            for b in samples[1:-1]:
                ca, cb_ = 0.45 * step(a), 0.45 * step(b)
                if abs(a) < SEAM_W + ca or abs(b) < SEAM_W + cb_:
                    continue
                if in_hole(a, b, 0.5 * min(step(a), step(b)) + 0.0004):
                    continue
                if any(abs(math.hypot(a - ha, b - hb) - hr) < 0.5 * min(step(a), step(b)) for ha, hb, hr in holes):
                    continue
                add((a, b))
        res = delaunay_2d_cdt(pts, edges, [], 0, 1e-9, True)
        verts2, faces2, orig = res[0], res[2], res[3]
        vflag = []
        for i, v in enumerate(verts2):
            f = 0
            for o in orig[i]:
                f = max(f, flag[o])
            # a crossing point made by the triangulation: on a centre line?
            if not orig[i] and (abs(v.x) < 1e-7 or abs(v.y) < 1e-7):
                f = 1
            vflag.append(f)
        keep = []
        for tri in faces2:
            if len(tri) != 3:
                raise RuntimeError('triangulation gave a %d-sided face on %s' % (len(tri), face))
            c = (verts2[tri[0]] + verts2[tri[1]] + verts2[tri[2]]) / 3
            if in_hole(c.x, c.y):
                continue
            keep.append(tuple(tri))
        return [(v.x, v.y) for v in verts2], keep, vflag

    def _build_skin(self):
        extra = [0.0, SEAM_W, -SEAM_W]
        for s in self.slits:
            extra += [s.b0, s.b1]
        samples = axis_samples(self.fine, self.coarse, extra=extra)
        key_of = {}
        V = []      # per vertex: dict(face, a, b, groove, side)
        tris = []   # (v0, v1, v2, face)
        for face in FACE_IDS:
            p2, tr, fl = self._face_mesh(face, samples)
            local = []
            for (a, b), f in zip(p2, fl):
                on_edge = abs(abs(a) - F) < 1e-9 or abs(abs(b) - F) < 1e-9
                if on_edge:
                    q = cube_pt(face, a, b)
                    k = tuple(int(round(x * 1e7)) for x in q)
                    if k not in key_of:
                        key_of[k] = len(V)
                        V.append(dict(face=face, a=a, b=b, groove=f, side=0))
                    else:
                        V[key_of[k]]['groove'] = max(V[key_of[k]]['groove'], f)
                    local.append(key_of[k])
                else:
                    local.append(len(V))
                    V.append(dict(face=face, a=a, b=b, groove=f, side=0))
            for t in tr:
                tris.append((local[t[0]], local[t[1]], local[t[2]], face))
        # slits: the points on the cut get a second copy for the side a > 0
        self.slit_loops = []
        for s in self.slits:
            on = [i for i, v in enumerate(V) if v['face'] == s.face and abs(v['a'] - s.a) < 1e-7
                  and s.b0 - 1e-7 <= v['b'] <= s.b1 + 1e-7]
            ends = [i for i in on if abs(V[i]['b'] - s.b0) < 1e-7 or abs(V[i]['b'] - s.b1) < 1e-7]
            if len(ends) != 2:
                raise RuntimeError('slit on %s: its two ends must be points of the seam (found %d)' % (s.face, len(ends)))
            mid = [i for i in on if i not in ends]
            dup = {}
            for i in mid:
                dup[i] = len(V)
                V.append(dict(V[i]))
                V[i]['side'] = -1
                V[dup[i]]['side'] = 1
            for ti, t in enumerate(tris):
                if t[3] != s.face or not any(i in dup for i in t[:3]):
                    continue
                ca = sum(V[i]['a'] for i in t[:3]) / 3
                if ca > s.a:
                    tris[ti] = tuple(dup.get(i, i) for i in t[:3]) + (t[3],)
            bot = min(ends, key=lambda i: V[i]['b'])
            top = max(ends, key=lambda i: V[i]['b'])
            left = sorted(mid, key=lambda i: V[i]['b'])
            right = [dup[i] for i in left]
            # the slot's edge, going round it: up the left side (a < 0), down the right
            self.slit_loops.append(SimpleNamespace(slit=s, loop=[bot] + left + [top] + right[::-1]))
        self.V, self.tris = V, tris

    def _positions(self):
        V = self.V
        n = len(V)
        blk = np.zeros((n, 3))
        wrk = np.zeros((n, 3))
        nb = np.zeros((n, 3))
        nw = np.zeros((n, 3))
        by_face = {}
        for i, v in enumerate(V):
            by_face.setdefault(v['face'], []).append(i)
        for face, idx in by_face.items():
            idx = np.array(idx)
            a = np.array([V[i]['a'] for i in idx])
            b = np.array([V[i]['b'] for i in idx])
            sd = np.array([V[i]['side'] for i in idx])
            p, nn = round_box(cube_pt(face, a, b))
            blk[idx], nb[idx] = p, nn
            wrk[idx] = self.work_pos(face, a, b, sd)
            # a slit's two copies don't move with a (they sit on the slot's edge): take their normal just beside
            nw[idx] = self.work_frame(face, a + sd * 1e-4, b, 0)[3]
        g = np.array([v['groove'] for v in V], dtype=np.float64)[:, None]
        self.blk = blk - nb * g * SEAM_D
        self.wrk = wrk - nw * g * SEAM_D
        self.nb, self.nw = nb, nw

    def _skin_object(self):
        crew = self.crew
        corrected = []
        self.winding_corrections = 0
        self.covered_slivers_removed = 0
        for a, b, c, face in self.tris:
            normal = np.cross(self.wrk[b] - self.wrk[a], self.wrk[c] - self.wrk[a])
            inward = np.dot(normal, FN[face][0]) < 0
            covered = any(ft.face == face and all(math.hypot(self.V[i]['a'] - ft.a, self.V[i]['b'] - ft.b) <= ft.pad0
                                                 for i in (a, b, c)) for ft in self.fit.values())
            if inward and covered:
                self.covered_slivers_removed += 1
                continue
            if inward:
                b, c = c, b
                self.winding_corrections += 1
            corrected.append((a, b, c, face))
        self.tris = corrected
        tri = np.array([t[:3] for t in self.tris])
        self.outward_face_errors = 0
        for points in (self.wrk, self.blk):
            normals = np.cross(points[tri[:, 1]] - points[tri[:, 0]], points[tri[:, 2]] - points[tri[:, 0]])
            dots = (normals * np.array([FN[t[3]][0] for t in self.tris])).sum(axis=1)
            self.outward_face_errors += int((dots < -1e-16).sum())
        if self.outward_face_errors:
            raise RuntimeError('skin has %d inward triangles after winding correction' % self.outward_face_errors)
        faces = [t[:3] for t in self.tris]
        ob = K.mesh_obj('skin', [tuple(p) for p in self.wrk], faces, [crew.mat('paint')])
        me = ob.data
        uvl = me.uv_layers.new(name=CK.UV)
        cells = {f: (i % 3, i // 3) for i, f in enumerate(FACE_IDS)}
        mg = 0.02
        for poly, t in zip(me.polygons, self.tris):
            face = t[3]
            n, ua, ub = FN[face]
            col, row = cells[face]
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                v = self.V[vi]
                q = cube_pt(v['face'], v['a'], v['b']) - CB
                a, b = float(np.dot(q, ua)), float(np.dot(q, ub))
                u = (a + F) / (2 * F)
                w = (b + F) / (2 * F)
                uvl.data[li].uv = ((col + mg + u * (1 - 2 * mg)) / 3, (row + mg + w * (1 - 2 * mg)) / 3)
        CK.set_attr(me, 'block', 'FLOAT_VECTOR', self.blk)
        CK.set_attr(me, 'grp', 'INT', np.full(len(self.V), self.grp, dtype=np.int32))
        return ob

    # ------------------------------------------------------------------ rivets, sockets, caps
    def rivet_spots(self):
        """(face, a, b) of every rivet on the painted skin: a row beside each seam and a row along each edge,
        clear of the fittings, the caps and the slits."""
        st = self.rivet_step
        spots = []
        lim_seam = F - CAP['L'] - 0.012
        lim_edge = F - CAP['L'] - 0.008
        row = F - R_EDGE - 0.007
        for face in FACE_IDS:
            cand = []
            k = int(lim_seam / st)
            for i in range(-k, k + 1):
                cand.append((0.0045, i * st))
                cand.append((i * st, 0.0045))
            k = int(lim_edge / st)
            for i in range(-k, k + 1):
                p = i * st
                for c in ((p, -row), (p, row), (-row, p), (row, p)):
                    cand.append(c)
            for a, b in cand:
                if abs(a) > lim_edge + 1e-9 and abs(b) > lim_edge + 1e-9:
                    continue
                if any(ft.face == face and math.hypot(a - ft.a, b - ft.b) < ft.rivet_clear for ft in self.fit.values()):
                    continue
                if any(s.face == face and math.hypot(a - s.a, b - np.clip(b, s.b0, s.b1)) < s.w + 0.006
                       for s in self.slits):
                    continue
                if abs(a) < 0.003 and abs(b) < 0.003:
                    continue
                spots.append((face, a, b))
        # no two rivets on top of each other
        out = []
        for s in spots:
            if not any(o[0] == s[0] and math.hypot(o[1] - s[1], o[2] - s[2]) < st * 0.6 for o in out):
                out.append(s)
        return out

    def _instances(self, name, local_obj, spots, mat=None, sink=0.0):
        """Copies of one small local mesh (built about the origin, z out of the surface) at face spots, with block
        and work positions. Returns the joined object."""
        lv = K.coords(local_obj)
        lf = [tuple(p.vertices) for p in local_obj.data.polygons]
        mats = [m for m in local_obj.data.materials]
        mi = [p.material_index for p in local_obj.data.polygons]
        K.remove(local_obj)
        W, Bk, Fc, Mi = [], [], [], []
        by_face = {}
        for s in spots:
            by_face.setdefault(s[0], []).append(s)
        for face, ss in by_face.items():
            a = np.array([s[1] for s in ss])
            b = np.array([s[2] for s in ss])
            n, ua, ub = FN[face]
            pb, nb = round_box(cube_pt(face, a, b))
            o, x, y, z = self.work_frame(face, a, b)
            for k in range(len(ss)):
                zb = nb[k]
                xb = unit(ua - zb * np.dot(ua, zb))
                yb = np.cross(zb, xb)
                mb = mat_from_frame(pb[k] - zb * sink, xb, yb, zb)
                mw = mat_from_frame(o[k] - z[k] * sink, x[k], y[k], z[k])
                base = len(W)
                W.extend(apply(mw, lv))
                Bk.extend(apply(mb, lv))
                Fc.extend(tuple(base + i for i in f) for f in lf)
                Mi.extend(mi)
        ob = K.mesh_obj(name, [tuple(p) for p in W], Fc, mats or ([mat] if mat else None))
        for p, m in zip(ob.data.polygons, Mi):
            p.material_index = m
        CK.set_attr(ob.data, 'block', 'FLOAT_VECTOR', np.array(Bk))
        CK.set_attr(ob.data, 'grp', 'INT', np.full(len(W), self.grp, dtype=np.int32))
        return ob

    def _fitting_copy(self, name, local_obj, keys, mat=None):
        """Copies of a local mesh at fittings (rigid, on the pad frames), with block and work positions."""
        lv = K.coords(local_obj)
        lf = [tuple(p.vertices) for p in local_obj.data.polygons]
        mats = [m for m in local_obj.data.materials]
        mi = [p.material_index for p in local_obj.data.polygons]
        K.remove(local_obj)
        W, Bk, Fc, Mi = [], [], [], []
        for key in keys:
            ft = self.fit[key]
            base = len(W)
            W.extend(apply(ft.work, lv))
            Bk.extend(apply(ft.block, lv))
            Fc.extend(tuple(base + i for i in f) for f in lf)
            Mi.extend(mi)
        ob = K.mesh_obj(name, [tuple(p) for p in W], Fc, mats or ([mat] if mat else None))
        for p, m in zip(ob.data.polygons, Mi):
            p.material_index = m
        CK.set_attr(ob.data, 'block', 'FLOAT_VECTOR', np.array(Bk))
        CK.set_attr(ob.data, 'grp', 'INT', np.full(len(W), self.grp, dtype=np.int32))
        return ob

    def _socket_parts(self):
        crew = self.crew
        sg = crew.seg(40, 20)
        ri, ro = SOCKET['r_in'], SOCKET['r_out']
        prof = [(ro + 0.0004, -0.0012), (ro, 0.0), (ro - 0.0012, 0.0012), (ro - 0.003, 0.0016), (ri + 0.0025, 0.0016),
                (ri + 0.0006, 0.001), (ri, 0.0), (ri, -0.004)]
        ring = CK.lathe('socket-ring', prof, segs=sg, mat=crew.mat('brass'))
        hole = CK.lathe('socket-hole', [(0.0, -SOCKET['depth']), (ri - 0.0003, -SOCKET['depth']),
                                        (ri - 0.0003, -0.0028)], segs=sg, mat=crew.mat('dark'))
        # the hole is seen from inside: its faces look in
        hole.data.flip_normals()
        keys = ['socket.top', 'socket.bottom']
        return self._fitting_copy('socket-rings', ring, keys), self._fitting_copy('socket-holes', hole, keys)

    def _caps(self):
        """The eight brass corner caps: on the block they sit on the corners; while the body works they hide, shrunk,
        inside the cover (cap_hide)."""
        crew = self.crew
        L, t, rr = CAP['L'], CAP['t'], CAP['r']
        half_o = F + t
        sm = axis_samples(self.fine * 1.2, self.coarse)
        V, Fc = [], []
        rivets = []
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    corner = np.array([sx, sy, sz], dtype=np.float64)
                    keymap = {}

                    def vid(q):
                        k = tuple(int(round(x * 1e7)) for x in q)
                        if k not in keymap:
                            keymap[k] = len(V)
                            p, _ = round_box(q, half=half_o, r=rr)
                            V.append(p)
                        return keymap[k]

                    for face in FACE_IDS:
                        n, ua, ub = FN[face]
                        if np.dot(n, corner) < 0.5:
                            continue
                        sa = 1 if np.dot(ua, corner) > 0 else -1
                        sb = 1 if np.dot(ub, corner) > 0 else -1
                        ss = [s for s in sm if s >= F - L - 1e-9]
                        ss = [F - L] + [s for s in ss if s > F - L + 1e-6]
                        A = [sa * s for s in ss]
                        Bv = [sb * s for s in ss]
                        grid = [[vid(CB + n * half_o + ua * a * half_o / F + ub * b * half_o / F) for b in Bv] for a in A]
                        for i in range(len(A) - 1):
                            for j in range(len(Bv) - 1):
                                q = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]
                                if sa * sb < 0:
                                    q = q[::-1]
                                Fc.append(tuple(q))
                        # the side walls along the cap's two inner edges, down to just under the paint
                        for line in ([grid[0][j] for j in range(len(Bv))], [grid[i][0] for i in range(len(A))]):
                            for j in range(len(line) - 1):
                                p0, p1 = V[line[j]], V[line[j + 1]]
                                d0, _ = round_box(p0, half=F - 0.0005, r=R_EDGE)
                                d1, _ = round_box(p1, half=F - 0.0005, r=R_EDGE)
                                b0 = len(V)
                                V.extend([d0, d1])
                                quad = (line[j], line[j + 1], b0 + 1, b0)
                                ctr = (p0 + p1) / 2
                                nrm = np.cross(p1 - p0, d0 - p0)
                                inward = np.dot(nrm, ctr - CB - corner * 0.08) < 0
                                Fc.append(quad if not inward else quad[::-1])
                        rivets.append((face, sa * (F - L / 2), sb * (F - L / 2)))
        ob = K.mesh_obj('caps', [tuple(p) for p in V], Fc, [crew.mat('brass')])
        # cap rivets, on the cap surface
        dome = CK.dome('cap-rivet', RIVET['r'] * 0.95, RIVET['h'], segs=crew.seg(8, 5), rings=2 if not crew.lite else 1,
                       mat=crew.mat('brass'))
        lv = K.coords(dome)
        lf = [tuple(p.vertices) for p in dome.data.polygons]
        K.remove(dome)
        RV, RF = [], []
        for face, a, b in rivets:
            n, ua, ub = FN[face]
            p, nn = round_box(cube_pt(face, a, b) + n * t, half=half_o, r=rr)
            m = mat_from_frame(p - nn * RIVET['sink'], ua, ub, nn)
            base = len(RV)
            RV.extend(apply(m, lv))
            RF.extend(tuple(base + i for i in f) for f in lf)
        rv = K.mesh_obj('caps-rivets', [tuple(p) for p in RV], RF, [crew.mat('brass')])
        ob = CK.join([ob, rv], 'caps')
        blk = K.coords(ob).copy()
        hp, hs = self.cap_hide
        K.set_coords(ob, hp + (blk - CB) * hs)
        CK.set_attr(ob.data, 'block', 'FLOAT_VECTOR', blk)
        CK.set_attr(ob.data, 'grp', 'INT', np.full(len(blk), self.grp, dtype=np.int32))
        return ob

    def _fitting_flanges(self):
        """Thin rigid painted supports behind the fittings, intersecting the smooth cover instead of folding it.

        Their outer radii cover the projected opening on the working body. Their block poses are the standard flat
        faces, so the folded envelope and all fitting locations remain unchanged.
        """
        crew = self.crew
        self.flange_outer_m = {}
        parts = []
        for key, ft in self.fit.items():
            inv = ft.work.inverted()
            radius = ft.pad0
            if key not in self.place:
                for k in range(96):
                    angle = 2 * math.pi * k / 96
                    a, b = ft.a + ft.hole * math.cos(angle), ft.b + ft.hole * math.sin(angle)
                    p = apply(inv, self._raw_work(ft.face, a, b))
                    radius = max(radius, math.hypot(p[0], p[1]) + 0.0015)
            radius = min(ft.pad1, radius)
            self.flange_outer_m[key] = float(radius)
            ring = CK.ring('flange-' + key, ft.hole - 0.0002, radius, -0.0025, -0.0002,
                           segs=crew.seg(48, 24), mat=crew.mat('paint'), edge=0.0004)
            parts.append(self._fitting_copy('flange-' + key, ring, [key], mat=crew.mat('paint')))
        return CK.join(parts, 'fitting-flanges')

    # ------------------------------------------------------------------ build
    def build(self):
        """Make the painted skin, its rivets, the sockets and the caps, and register them as shell parts."""
        crew = self.crew
        self._build_skin()
        self._positions()
        skin = self._skin_object()
        crew.shell_part('skin', skin, uv='swatch', importance=2.0)
        flanges = self._fitting_flanges()
        self.painted_cowl_top_m = max(float(self.wrk[:, 2].max()), float(K.coords(flanges)[:, 2].max()))
        crew.shell_part('fitting-flanges', flanges, uv='swatch', ao_group='shell', importance=1.3)
        dome = CK.dome('rivet', RIVET['r'], RIVET['h'], segs=crew.seg(8, 5), rings=2 if not crew.lite else 1,
                       mat=crew.mat('brass'))
        self.rivets = self.rivet_spots()
        rv = self._instances('rivets', dome, self.rivets, sink=RIVET['sink'])
        crew.shell_part('rivets', rv, uv='swatch')
        rings, holes = self._socket_parts()
        crew.shell_part('socket-rings', rings, uv='smart', importance=1.5)
        crew.shell_part('socket-holes', holes, uv='swatch')
        crew.shell_part('caps', self._caps(), uv='smart', ao_group='cap')
        return self

    def report(self):
        return {'skin_points': len(self.V), 'skin_triangles': len(self.tris), 'rivets': len(self.rivets),
                'slits': len(self.slits), 'winding_corrections': self.winding_corrections,
                'outward_face_errors': self.outward_face_errors, 'flange_outer_m': self.flange_outer_m,
                'covered_slivers_removed': self.covered_slivers_removed}


# ---------------------------------------------------------------------------------------------- eyes

def _shell_half(name, r_in, r_out, nphi, nth, mat, upper=True):
    """Half a spherical shell about the origin (the eye's centre): the half above (upper) or below the plane z = 0,
    as an outer skin, an inner skin and the rounded strip along its edge. The eye looks along -Y."""
    V, Fc = [], []
    sgn = 1.0 if upper else -1.0
    def grid(r):
        rows = []
        for i in range(nphi + 1):
            ph = -math.pi / 2 + math.pi * i / nphi
            row = []
            for j in range(nth + 1):
                th = math.pi * j / nth           # 0 at +Y (behind), pi at -Y (in front), through +-Z
                row.append(len(V))
                V.append((r * math.sin(ph), r * math.cos(ph) * math.cos(th), sgn * r * math.cos(ph) * math.sin(th)))
            rows.append(row)
        return rows
    go, gi = grid(r_out), grid(r_in)
    for i in range(nphi):
        for j in range(nth):
            # (phi, theta) order faces the centre on the upper half and away from it on the lower (a mirror)
            q = (go[i][j], go[i + 1][j], go[i + 1][j + 1], go[i][j + 1])
            Fc.append(q[::-1] if upper else q)          # the outer skin looks out
            q = (gi[i][j], gi[i + 1][j], gi[i + 1][j + 1], gi[i][j + 1])
            Fc.append(q if upper else q[::-1])          # the inner skin looks in, at the eyeball
    for j in (0, nth):
        for i in range(nphi):
            q = (go[i][j], gi[i][j], gi[i + 1][j], go[i + 1][j])
            if (j == 0) == upper:
                q = q[::-1]
            Fc.append(q)
    ob = K.mesh_obj(name, V, Fc, [mat])
    # weld the poles (points that share a place)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def add_eyes(crew, skin, parent, iris_deg=30.0):
    """The two eyes on their pads. Returns the rig map's 'eyes' table. The eyeball, its rim and cup, and its lids
    are built round the eye's centre looking along -Y; each copy is placed by the pad's work frame."""
    r = EYE['r']
    ns = crew.seg(32, 16)
    npf = crew.seg(24, 12)
    # the eyeball: a sphere whose iris (the eye material draws it from the direction to each point) sits in a
    # shallow dish, so the highlight moves across it as the eye turns
    prof = []
    nr = crew.seg(24, 12)
    for i in range(nr + 1):
        th = math.pi * i / nr          # 0 at the back pole, pi at the front pole
        rr, hh = r * math.sin(th), -r * math.cos(th)
        tf = math.degrees(math.pi - th)
        if tf < iris_deg:
            hh -= 0.0006 * (1.0 - (tf / iris_deg) ** 2)
        prof.append((0.0 if i in (0, nr) else rr, hh))
    eyeball = CK.xform(CK.lathe('eyeball', prof, segs=npf, mat=crew.mat('eye')), R('X', 90.0))
    crew.template('eye', eyeball, importance=4.0, smooth_angle=80.0)
    # the brass rim, and the dark cup behind the eye
    d, ri, ro, rh = EYE['depth'], EYE['rim_in'], EYE['rim_out'], EYE['rim_h']
    rim_prof = [(ro + 0.0005, d - 0.0015), (ro, d + 0.001), (ro - 0.0012, d + 0.0045), (ro - 0.0032, d + rh - 0.0003),
                (ri + 0.0016, d + rh), (ri + 0.0002, d + rh - 0.0016), (ri, d - 0.0015)]
    rim = CK.lathe('rim', rim_prof, segs=ns, mat=crew.mat('brass'))
    rc = math.hypot(ri, d - 0.0015)
    th0 = math.atan2(ri, d - 0.0015)
    cup_prof = [(rc * math.sin(th0 + (math.pi - th0) * k / 8), rc * math.cos(th0 + (math.pi - th0) * k / 8)) for k in
                range(9)]
    cup_prof[-1] = (0.0, cup_prof[-1][1])
    cup = CK.lathe('cup', cup_prof[::-1], segs=ns, mat=crew.mat('dark'))
    me = cup.data
    me.update()
    c0 = me.polygons[len(me.polygons) // 2]
    if Vector(c0.normal).dot(Vector(c0.center)) > 0:   # its faces must look in, toward the eye
        me.flip_normals()
    rim = CK.join([rim, cup], 'rim')
    CK.xform(rim, R('X', 90.0))
    crew.template('eye-rim', rim, importance=1.5)
    # the lids: half shells round the eye, the upper one a little bigger so it closes over the lower
    up = _shell_half('lid-upper', r + 0.0012, r + 0.0026, npf // 2, crew.seg(16, 8), crew.mat('lid'), upper=True)
    lo = _shell_half('lid-lower', r + 0.0004, r + 0.0010, npf // 2, crew.seg(16, 8), crew.mat('lid'), upper=False)
    CK.xform(up, R('X', -EYE['upper_open']))
    CK.xform(lo, R('X', -EYE['lower_open']))
    crew.template('lid-upper', up, importance=1.5, smooth_angle=70.0)
    crew.template('lid-lower', lo, importance=1.0, smooth_angle=70.0)
    table = {}
    for side in ('L', 'R'):
        M = skin.frame('eye.' + side)
        o, x, y, z = (np.array(M.col[i][:3]) for i in (3, 0, 1, 2))
        centre = o - z * d
        rot = mat_from_frame(centre, x, -z, y)          # eye frame: x side, -y = out (the look), z up
        mount = crew.joint('eye-mount.' + side, parent, tuple(centre),
                           extras={'what': 'the eye mount: moves only in the fold'})
        crew.joint('eye.' + side, mount, tuple(centre), extras={'what': 'eyeball: the game aims it', 'turns': 'yaw, pitch'})
        crew.joint('eyelid.' + side, mount, tuple(centre), extras={'what': 'upper lid', 'turns_about': 'lid_axis'})
        crew.joint('eyelid.low.' + side, mount, tuple(centre), extras={'what': 'lower lid', 'turns_about': 'lid_axis'})
        rim_mount = crew.joint('eye-rim.' + side, parent, tuple(centre),
                               extras={'what': 'the eye rim and cup: only a small fold recess so the opening stays sealed'})
        crew.place('eye', 'eye.' + side, rot, name='eye-' + side.lower())
        crew.place('eye-rim', rim_mount, rot, name='eye-rim-' + side.lower())
        crew.place('lid-upper', 'eyelid.' + side, rot, name='lid-upper-' + side.lower())
        crew.place('lid-lower', 'eyelid.low.' + side, rot, name='lid-lower-' + side.lower())
        look = CK.gltf_vec(z)
        side_axis = CK.gltf_vec(x)
        upv = CK.gltf_vec(y)
        table[side] = {
            'joint': 'eye.' + side, 'mount': 'eye-mount.' + side,
            'forward': look, 'up': upv, 'max_yaw_deg': 28, 'max_pitch_deg': 20,
            'upper_lid': 'eyelid.' + side, 'lower_lid': 'eyelid.low.' + side,
            'lid_axis': side_axis, 'upper_shut_deg': EYE['upper_shut'], 'lower_shut_deg': EYE['lower_shut'],
            'lid_follow': 0.25, 'radius_m': r,
        }
    return table


# ---------------------------------------------------------------------------------------------- clasps

def add_clasps(crew, skin, parent):
    """The two clasps: a riveted brass plate in a round recess (flush with the face) and the hinged hook lying down
    across it. Returns the rig map's 'clasp' table. Each is built about the plate's centre with z out of the face,
    y up, x along the face."""
    rr = CLASP['r']
    ns = crew.seg(40, 20)
    plate = CK.lathe('plate', [(0.0, -0.004), (rr - 0.0004, -0.004), (rr, -0.0025), (rr, -0.0002), (rr - 0.0015, 0.0005),
                               (0.0, 0.0005)], segs=ns, mat=crew.mat('brass'))
    recess = CK.lathe('recess', [(0.0, -0.0045), (CLASP['hole'], -0.0045), (CLASP['hole'], 0.0002)], segs=ns,
                      mat=crew.mat('dark'))
    recess.data.flip_normals()
    parts = [plate, recess]
    for k in range(8):
        a = 2 * math.pi * (k + 0.5) / 8
        rv = CK.dome('pr', RIVET['r'] * 0.85, RIVET['h'] * 0.9, segs=crew.seg(8, 5), rings=1, mat=crew.mat('brass'))
        CK.xform(rv, T(0.0285 * math.cos(a), 0.0285 * math.sin(a), 0.0003))
        parts.append(rv)
    # the keeper the hook's end sits over, low on the plate
    keeper = CK.rbox('keeper', (-0.0065 + CLASP['hook_a'], -0.0245, 0.0002), (0.0065 + CLASP['hook_a'], -0.0185, 0.0032),
                     r=0.0012, segs=1, mat=crew.mat('brass'))
    parts.append(keeper)
    # the hinge's fixed knuckles on the plate (the hook's own knuckle sits between them)
    hb, ha = CLASP['hinge_b'], CLASP['hook_a']
    for s in (-1, 1):
        kn = CK.disc('kn', 0.0027, -0.0024, 0.0024, segs=crew.seg(12, 8), mat=crew.mat('brass'), edge=0.0005)
        CK.xform(kn, T(ha + s * 0.0085, hb, 0.0028) @ R('Y', 90.0))
        parts.append(kn)
    base = CK.join(parts, 'clasp')
    crew.template('clasp', base, importance=2.0)
    # the hook: a flat bar hanging from its knuckle, its end turned out into a lip
    w, th = 0.0105, 0.0016
    side_pts = [(hb, 0.0028), (hb - 0.004, 0.0028 - 0.0005), (-0.020, 0.0034), (-0.0242, 0.0043), (-0.0258, 0.0056),
                (-0.0258, 0.0064)]
    bar = CK.sweep('hookbar', [(ha, y, z) for (y, z) in side_pts], [th] * len(side_pts), segs=6, mat=crew.mat('brass'))
    flat = Matrix.Identity(4)
    flat[0][0] = (w / 2) / th
    CK.xform(bar, T(ha, 0, 0) @ flat @ T(-ha, 0, 0))
    kn = CK.disc('hk', 0.0027, -0.0055, 0.0055, segs=crew.seg(12, 8), mat=crew.mat('brass'), edge=0.0005)
    CK.xform(kn, T(ha, hb, 0.0028) @ R('Y', 90.0))
    hook = CK.join([bar, kn], 'hook')
    crew.template('hook', hook, importance=2.0)
    table = {'hooks': {}, 'mounts': {}, 'hook_axis': {}, 'open_deg': CLASP['open_deg'], 'gap_m': 0.03,
             'pitch_m': BLOCK + 0.03, 'note': ('Each hook is hinged at the top of its plate and lies down across it. '
                                               'To link, both facing hooks swing out (open_deg about hook_axis) and '
                                               'pass beside each other in the gap: they sit 6 mm to the front of '
                                               'each plate, so two facing hooks never meet head on. In a tight row '
                                               'the faces touch and the hooks stay down.')}
    for side in ('L', 'R'):
        M = skin.frame('clasp.' + side)
        o, x, y, z = (np.array(M.col[i][:3]) for i in (3, 0, 1, 2))
        mount = crew.joint('clasp.' + side, parent, tuple(o), extras={'what': 'the clasp mount: moves only in the fold'})
        hinge = o + x * ha + y * hb + z * 0.0028
        crew.joint('hook.' + side, mount, tuple(hinge), extras={'what': 'clasp hook', 'turns_about': 'hook_axis'})
        crew.place('clasp', mount, M, name='clasp-' + side.lower())
        crew.place('hook', 'hook.' + side, M, name='hook-' + side.lower())
        table['hooks'][side] = 'hook.' + side
        table['mounts'][side] = mount
        table['hook_axis'][side] = CK.gltf_vec(x)
    return table


# ---------------------------------------------------------------------------------------------- the fold

def q_gltf(Rm):
    """A Blender 3x3 rotation as a glTF quaternion [x, y, z, w]."""
    q = Matrix(Rm).to_quaternion()
    return [round(q.x, 7), round(q.z, 7), round(-q.y, 7), round(q.w, 7)]


def fold_mounts(crew, skin, parent='cowl'):
    """Each fitting mount's pose in the block (local to its parent, which stays at rest): {joint: {translation,
    rotation}} in the game file's axes. The clips move each mount from rest to this pose in step with the block
    weight. Rims recess 6 mm and eyeballs/lids 11 mm independently, so the rim seals the opening while the open
    upper lid clears the block. Side clasps recess 5 mm. Working poses never change."""
    out = {}
    pp = crew.joints[parent].pos
    for key, joint in (('eye.L', 'eye-mount.L'), ('eye.R', 'eye-mount.R'),
                       ('eye-rim.L', 'eye-rim.L'), ('eye-rim.R', 'eye-rim.R'),
                       ('clasp.L', 'clasp.L'), ('clasp.R', 'clasp.R')):
        fit_key = 'eye.' + key.split('.')[1] if key.startswith('eye-rim.') else key
        ft = skin.fit[fit_key]
        J = crew.joints[joint]
        # the joint sits at an offset from the frame's origin (the eye's centre is behind the surface)
        off_local = ft.work.inverted() @ J.pos
        pb = ft.block @ off_local
        recess = 0.006 if key.startswith('eye-rim.') else (0.011 if key.startswith('eye.') else 0.005)
        pb = pb - ft.block.to_3x3() @ Vector((0.0, 0.0, recess))
        Rr = ft.block.to_3x3() @ ft.work.to_3x3().inverted()
        out[joint] = {'translation': CK.gltf_vec(pb - pp), 'rotation': q_gltf(Rr)}
    return out
