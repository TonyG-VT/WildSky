"""crew_parts.py: the parts all ten Gearlings share, built once here and used by every body's script.

The block is the same on all ten (Look C, README of gearlings-v2): a 20 cm cube on the floor, a cross seam on every
face with rows of rivets, a brass cap on every corner, two real eyes on the front, one round brass clasp in the middle
of each side, one brass-collared socket in the middle of the top and the same underneath.

A body's script gets:
  BLOCK, F, CB          the block: 20 cm to the caps and rivet heads; its painted faces are 2 mm under them (F is
                        half a painted face), centred on CB, standing on the floor
  EYE_AT, CLASP_AT, SOCKET_AT   where the fittings sit on the block (face, a, b): the same on all ten
  Loaf                  a work-shape warp: the block skin -> a rounded cowl (its sizes and radii are the body's)
  Skin(crew, warp, ...) the shell: the block's painted skin warped into the body's cover, its seams, rivets, sockets
                        and corner caps, with a rigid pad round every fitting, so rims and plates stay round while the
                        cover changes shape. .build() registers the shell parts and returns the fitting frames.
  add_eyes(crew, skin, parent)    eyeball, brass rim with its dark cup, upper and lower lids; joints
                                  eye-mount.X > eye.X, eyelid.X, eyelid.low.X; returns the rig map's 'eyes' table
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

# Big, round, bright eyes with the lids open at rest (the user, 9 December, after the first build: "they look like
# their eyes are sad"): the upper lid rests 58 degrees up and shuts by 64, the lower rests 60 down and shuts by -54
EYE = dict(r=0.0215, depth=0.0055, rim_in=0.0249, rim_out=0.0305, rim_h=0.008, hole=0.027, pad0=0.0335, pad1=0.05,
           upper_open=58.0, upper_shut=64.0, lower_open=-60.0, lower_shut=-54.0)
CLASP = dict(r=0.035, hole=0.0352, pad0=0.040, pad1=0.062, hook_a=-0.006, hinge_b=0.018, open_deg=-100.0, sink=0.0045)
SOCKET = dict(r_in=0.02, r_out=0.03, hole=0.029, depth=0.03, pad0=0.033, pad1=0.052)
CAP = dict(L=0.03, t=0.001, r=0.012)    # 1 mm brass: with its rivets it reaches the block's 0.1
RIVET = dict(r=0.0024, h=0.0013, sink=0.0003)


# ---------------------------------------------------------------------------------------------- small maths

def smoothstep(e0, e1, x):
    t = np.clip((np.asarray(x, dtype=np.float64) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def smootherstep(e0, e1, x):
    """smoothstep with no bend at either end (its slope AND its curvature are zero there)."""
    t = np.clip((np.asarray(x, dtype=np.float64) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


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

    def __init__(self, c, h, r_side, r_top, r_bottom, dome=0.0, spread=0.0, z_shift=0.0, taper=(0.0, 0.0)):
        self.c = np.array(c, dtype=np.float64)
        self.h = np.array(h, dtype=np.float64)
        self.r_side, self.r_top, self.r_bottom, self.dome = r_side, r_top, r_bottom, dome
        self.spread, self.z_shift = spread, z_shift
        self.taper = tuple(taper)      # how much narrower the top is than the middle, across and along (0.1 = 10%)

    def sdf(self, p):
        p = np.asarray(p, dtype=np.float64) - self.c
        hx, hy, hz = self.h
        rs = self.r_side
        up01 = np.clip(p[..., 2] / hz, 0.0, 1.0)
        hxz = hx * (1.0 - self.taper[0] * up01 * up01)
        hyz = hy * (1.0 - self.taper[1] * up01 * up01)
        dx = np.abs(p[..., 0]) - (hxz - rs)
        dy = np.abs(p[..., 1]) - (hyz - rs)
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
              warp carries it (its pad follows)
    axes      {fitting key: (x, y, z)} give a fitting's frame on the work shape these axes instead of the surface's
              (z out of the fitting, y up): an eye that looks straight ahead from a curved front; `turn` still applies
    slits     [(face, a, b0, b1, w)]: a cut along a seam (at a, from b to b, in block coordinates) that the work shape
              opens to a slot 2w wide in face units with round ends; it closes into the seam on the block
    cap_hide  (point, scale): where the corner caps sit, shrunk, inside the cover while the body works
    grp       which of crew.shell_joints the skin follows (index)
    """

    def __init__(self, crew, warp, turn=None, place=None, slits=(), cap_hide=((0.0, 0.05, 0.3), 0.2), grp=0,
                 axes=None, work_grooves=None):
        self.crew, self.warp = crew, warp
        # the faces whose seam grooves the work shape keeps (None: all); the block always keeps every groove
        self.work_grooves = None if work_grooves is None else set(work_grooves)
        self.turn, self.place, self.axes = dict(turn or {}), dict(place or {}), dict(axes or {})
        self.slits = [SimpleNamespace(face=s[0], a=s[1], b0=s[2], b1=s[3], w=s[4], R=max(0.018, 2.0 * s[4]))
                      for s in slits]
        self.cap_hide = (np.array(cap_hide[0], dtype=np.float64), float(cap_hide[1]))
        self.grp = int(grp)
        # The light copy keeps the full copy's skin: at half the points its hood corner showed a crease, the slot's
        # shoulders and the brow facets, and the roof's seam a kink, at six times the design's size.
        self.fine, self.coarse = 0.004, 0.0075
        self.rivet_step = 0.018            # the same rows of rivets on both copies
        # A Gearling's own rule for one rivet spot (face, a, b): it returns the spot, a moved spot, or None to
        # leave that rivet out (a raised trim, like a skirt band, hides what sits just above its edge).
        self.rivet_fix = None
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
        out), and the rigid map between them that the pad round it follows."""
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
            if key in self.axes:
                x, y, z = (unit(np.array(v, dtype=np.float64)) for v in self.axes[key])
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
            da = a - s.a

            def rim(bb, sgn):
                """Where the slit's point at bb goes on its side sgn: the slot's edge, straight along the middle
                and a quarter circle within the half-width of each end (the slit's two ends are the tips)."""
                st, sb = s.b1 - bb, bb - s.b0
                th_t = np.clip(st / s.w, 0, 1) * (math.pi / 2)
                th_b = np.clip(sb / s.w, 0, 1) * (math.pi / 2)
                ra = np.where(st < s.w, s.a + sgn * s.w * np.sin(th_t),
                              np.where(sb < s.w, s.a + sgn * s.w * np.sin(th_b), s.a + sgn * s.w))
                rb = np.where(st < s.w, s.b1 - s.w + s.w * np.cos(th_t),
                              np.where(sb < s.w, s.b0 + s.w - s.w * np.cos(th_b), bb))
                return ra, rb

            # a point beside the slit moves the way the slit's own point level with it moves, less with its
            # distance from the slit's line, so the skin follows the slot's edge round each end with no jump. (Pushed
            # straight sideways by the full half-width instead, the points beside a round end land outside the
            # round corner, and the long triangles that join them to the edge show as a notch and a step.) A point
            # beyond a slit's end is level with the tip, which stays where it is, so it does not move at all.
            edge = np.minimum(F - np.abs(a), F - np.abs(b))
            fade = (1.0 - smoothstep(0.0, s.R, np.abs(da))) * smoothstep(0.0, 0.012, edge)
            fa, fb = rim(cb, np.where(da < 0, -1.0, 1.0))
            na = a + (fa - s.a) * fade
            nb = b + (fb - cb) * fade
            # the two copies of the slit open into a slot with round ends
            on = side != 0
            sa, sbb = rim(b, side)
            a = np.where(on, sa, na)
            b = np.where(on, sbb, nb)
        return a, b

    def work_pos(self, face, a, b, side=0):
        """The work-shape point for face coordinates (arrays): the warp, the slits opened, the pads held rigid."""
        a = np.asarray(a, dtype=np.float64)
        b = np.asarray(b, dtype=np.float64)
        ma, mb = self._slit_move(face, a, b, np.broadcast_to(side, a.shape))
        p = self.warp(cube_pt(face, ma, mb))
        for ft in self.fit.values():
            if ft.face != face:
                continue
            d = np.hypot(a - ft.a, b - ft.b)
            # a finely drawn pad (a bezel eye's) blends with no bend where the blend starts or ends: with
            # smoothstep the skin's curve jumps there, which shows as a crease round the pad
            ease = smootherstep if getattr(ft, 'rings', None) else smoothstep
            w = (1.0 - ease(ft.pad0, ft.pad1, d))[..., None]
            if not np.any(w > 0):
                continue
            pr = apply(ft.rigid, cube_pt(face, a, b))
            p = p * (1 - w) + pr * w
        return p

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
        n_seg = 28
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
        # a fitting whose pad is drawn finely (a bezel eye's): rings of points at the flat pad's edge and through
        # the blend to the cover beyond it. Without them the coarse grid draws that blend with one or two tilted
        # triangles that reach in under the collar, and the collar's foot shows a stepped, lumpy join.
        ringed = [(ft.a, ft.b, list(ft.rings)) for ft in self.fit.values()
                  if ft.face == face and getattr(ft, 'rings', None)]
        ring_gap = 0.0044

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
            # where a fitting's rings cross this line the line gets a point too (a ring leaves the seam's band clear)
            cross = []
            for ra, rb, radii in ringed:
                along, across = (rb, ra) if axis == 'a' else (ra, rb)
                for R in radii:
                    h2 = R * R - (off - across) ** 2
                    if h2 > 1e-10:
                        cross += [along - math.sqrt(h2), along + math.sqrt(h2)]
            cross = [c for c in cross if abs(c) < F - 0.001 and abs(c) > SEAM_W + 0.0005]
            own = [s for s in samples
                   if abs(abs(s) - F) < 1e-9 or abs(s) <= SEAM_W + 1e-9 or all(abs(s - c) > 0.0005 for c in cross)]
            # a slit along this line opens into a slot. Its edge is the one place the skin's own outline shows, so
            # the line's points there are set by the slot, not by the grid: evenly spaced and close together round
            # each end (the grid's own spacing draws a round end with three or four straight sides), and along the
            # straight part as close as the cover's bend needs (no side turns more than a round end's sides do).
            # The groove's two edge lines get the same points.
            for sl in self.slits:
                if sl.face != face or axis != 'a' or abs(off - sl.a) > SEAM_W + 1e-9:
                    continue
                zone = min(sl.w, 0.5 * (sl.b1 - sl.b0))
                n = max(4, int(math.ceil(0.5 * math.pi * zone / (0.5 * self.fine) - 1e-9)))
                new = [sl.b0 + zone * k / n for k in range(1, n + 1)] + [sl.b1 - zone * k / n for k in range(1, n + 1)]
                lo, hi = sl.b0 + zone, sl.b1 - zone
                if hi - lo > 1e-6:
                    mm = max(8, int((hi - lo) / 0.0005))
                    bb = np.linspace(lo, hi, mm + 1)
                    pp = self.work_pos(face, np.full(mm + 1, sl.a), bb, 1)
                    d = np.diff(pp, axis=0)
                    ln = np.linalg.norm(d, axis=1)
                    u = d / np.maximum(ln, 1e-12)[:, None]
                    turn = np.degrees(np.arccos(np.clip(np.sum(u[1:] * u[:-1], axis=1), -1.0, 1.0)))
                    cost = np.concatenate([[0.0], np.cumsum(ln / self.coarse + np.concatenate([[0.0], turn]) * n / 90.0)])
                    k = max(1, int(math.ceil(cost[-1] - 1e-9)))
                    new += [float(x) for x in np.interp(np.arange(1, k) * cost[-1] / k, cost, bb)]
                own = [x for x in own if abs(abs(x) - F) < 1e-9 or abs(x) <= SEAM_W + 1e-9
                       or not (sl.b0 + 1e-7 < x < sl.b1 - 1e-7)]
                own += [x for x in new if all(abs(x - c) > 0.0005 for c in cross)
                        and all(abs(x - o) > 0.0006 for o in own)]
            line = [((off, s) if axis == 'a' else (s, off)) for s in sorted(own + cross)]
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

        # the rings' own points (alternate rings half a step round), clear of the seams' bands and the face's edge.
        # Each ring's points are joined round the ring, so no triangle reaches across a ring. Left to itself the
        # triangulation joins a ring to the next but one wherever their points line up; where the blend is steep (a
        # pad standing proud of a curved cover) those triangles cut the corner and the blend shows short ripples.
        for ra, rb, radii in ringed:
            for j, R in enumerate(radii):
                m = max(n_seg, int(math.ceil(2 * math.pi * R / ring_gap)))
                loop = []
                for k in range(m):
                    t = 2 * math.pi * (k + 0.5 * (j % 2)) / m
                    a, b = ra + R * math.cos(t), rb + R * math.sin(t)
                    if abs(a) < SEAM_W + 0.35 * ring_gap or abs(b) < SEAM_W + 0.35 * ring_gap:
                        continue
                    loop.append((t % (2 * math.pi), a, b))
                # where the ring crosses the seams' lines: the points seam() put on those lines
                for off in (0.0, SEAM_W, -SEAM_W):
                    h2 = R * R - (off - ra) ** 2
                    if h2 > 1e-10:
                        for c in (rb - math.sqrt(h2), rb + math.sqrt(h2)):
                            if abs(c) < F - 0.001 and abs(c) > SEAM_W + 0.0005:
                                loop.append((math.atan2(c - rb, off - ra) % (2 * math.pi), off, c))
                    h2 = R * R - (off - rb) ** 2
                    if h2 > 1e-10:
                        for c in (ra - math.sqrt(h2), ra + math.sqrt(h2)):
                            if abs(c) < F - 0.001 and abs(c) > SEAM_W + 0.0005:
                                loop.append((math.atan2(off - rb, c - ra) % (2 * math.pi), c, off))
                loop.sort()
                rid = [add((a, b)) if abs(a) <= F - 0.001 and abs(b) <= F - 0.001 and not in_hole(a, b, 0.001)
                       else None for _, a, b in loop]
                for k in range(len(rid)):
                    p, q = rid[k], rid[(k + 1) % len(rid)]
                    if p is not None and q is not None and p != q:
                        edges.append((p, q))

        # the grid inside, kept clear of the constraints
        def step(s):
            return self.fine if abs(s) > F - 0.014 else self.coarse
        for a in samples[1:-1]:
            for b in samples[1:-1]:
                ca, cb_ = 0.45 * step(a), 0.45 * step(b)
                if abs(a) < SEAM_W + ca or abs(b) < SEAM_W + cb_:
                    continue
                if any(math.hypot(a - ra, b - rb) < radii[-1] + 0.5 * min(step(a), step(b))
                       for ra, rb, radii in ringed):
                    continue
                if in_hole(a, b, 0.5 * min(step(a), step(b)) + 0.0004):
                    continue
                if any(abs(math.hypot(a - ha, b - hb) - hr) < 0.5 * min(step(a), step(b)) for ha, hb, hr in holes):
                    continue
                add((a, b))
        # Mirrored diagonals. An even grid leaves the triangulation a free choice in every square (its four corners
        # lie on one circle) and it leans them all the same way, so the cover's two halves were not mirror images.
        # Leaning the points a thousandth towards the face's middle line settles every free square, and the same
        # way on both sides of that line. The points themselves go back where they were. (Made while chasing a
        # mark on one brow only; that mark turned out to be the boom's cast shadow in the test page, and this
        # changed no picture: same triangle counts, same shading. It stays because mirrored halves are what a
        # mirrored machine should have.)
        lean = 0.001
        res = delaunay_2d_cdt([Vector((p.x, p.y - lean * abs(p.x))) for p in pts], edges, [], 0, 1e-9, True)
        faces2, orig = res[2], res[3]
        verts2 = [Vector(pts[orig[i][0]]) if orig[i] else Vector((v.x, v.y + lean * abs(v.x)))
                  for i, v in enumerate(res[0])]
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
            # The lean bends a straight outer edge that crosses the middle line into a shallow V, and the
            # triangulation fills the V with slivers whose three corners lie on that one straight edge once the
            # points are back: no area, no normal (the read-back's normals check caught them, 90 degrees out).
            e1, e2 = verts2[tri[1]] - verts2[tri[0]], verts2[tri[2]] - verts2[tri[0]]
            if abs(e1.x * e2.y - e1.y * e2.x) < 1e-12:
                continue
            keep.append(tuple(tri))
        # a ringed fitting's flat pad must be drawn flat: no triangle may reach from inside the pad's edge to the
        # blend beyond it (half a millimetre of grace for a seam's own point beside a ring)
        for ra, rb, radii in ringed:
            for tri in keep:
                ds = [math.hypot(verts2[i].x - ra, verts2[i].y - rb) for i in tri]
                if min(ds) < radii[0] - 1e-5 and max(ds) > radii[0] + 0.0006:
                    raise RuntimeError('skin: a triangle on %s reaches from inside a fitting\'s flat pad '
                                       '(%.1f mm) out to %.1f mm' % (face, radii[0] * 1000, max(ds) * 1000))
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
        gw = g
        if self.work_grooves is not None:
            gw = g * np.array([v['face'] in self.work_grooves for v in V], dtype=np.float64)[:, None]
        self.blk = blk - nb * g * SEAM_D
        self.wrk = wrk - nw * gw * SEAM_D
        self.nb, self.nw = nb, nw

    def _skin_object(self):
        crew = self.crew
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
        # a part that brings its own map (CK.lathe's turned=) keeps it: each copy's strip is set down beside the last
        luv, UVs = None, []
        layer = local_obj.data.uv_layers.get(CK.UV)
        if layer is not None:
            luv = np.empty(len(local_obj.data.loops) * 2, dtype=np.float32)
            layer.data.foreach_get('uv', luv)
            luv = luv.reshape(-1, 2).astype(np.float64)
        K.remove(local_obj)
        W, Bk, Fc, Mi = [], [], [], []
        for key in keys:
            ft = self.fit[key]
            base = len(W)
            if luv is not None:
                UVs.append(luv + np.array([0.0, len(UVs) * (float(np.ptp(luv[:, 1])) + 0.002)]))
            W.extend(apply(ft.work, lv))
            Bk.extend(apply(ft.block, lv))
            Fc.extend(tuple(base + i for i in f) for f in lf)
            Mi.extend(mi)
        ob = K.mesh_obj(name, [tuple(p) for p in W], Fc, mats or ([mat] if mat else None))
        for p, m in zip(ob.data.polygons, Mi):
            p.material_index = m
        if luv is not None:
            CK.set_loop_uv(ob.data, np.concatenate(UVs))
        CK.set_attr(ob.data, 'block', 'FLOAT_VECTOR', np.array(Bk))
        CK.set_attr(ob.data, 'grp', 'INT', np.full(len(W), self.grp, dtype=np.int32))
        return ob

    def _socket_parts(self):
        crew = self.crew
        # The same count on the light copy: its 20-sided ring showed a stepped bore beside the skin's round hole (cut
        # the same on both copies). The ring's map lies along its turn (CK.lathe's turned=): unwrapped in patches,
        # one side of its low outer wall lay edge-on in its patch and took a single texel from the patch's border,
        # which showed as one black side on the light copy and a darker one on the full copy.
        sg = 40
        ri, ro = SOCKET['r_in'], SOCKET['r_out']
        prof = [(ro + 0.0004, -0.0012), (ro, 0.0), (ro - 0.0012, 0.0012), (ro - 0.003, 0.0016), (ri + 0.0025, 0.0016),
                (ri + 0.0006, 0.001), (ri, 0.0), (ri, -0.004)]
        ring = CK.lathe('socket-ring', prof, segs=sg, mat=crew.mat('brass'), turned=(math.pi * (ri + ro), sg // 4))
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
        dome = CK.dome('cap-rivet', RIVET['r'] * 0.95, RIVET['h'], segs=8, rings=2,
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

    # ------------------------------------------------------------------ build
    def build(self):
        """Make the painted skin, its rivets, the sockets and the caps, and register them as shell parts."""
        crew = self.crew
        self._build_skin()
        self._positions()
        skin = self._skin_object()
        crew.shell_part('skin', skin, uv='keep', importance=2.0)
        dome = CK.dome('rivet', RIVET['r'], RIVET['h'], segs=8, rings=2,
                       mat=crew.mat('brass'))
        self.rivets = self.rivet_spots()
        if self.rivet_fix is not None:
            self.rivets = [t for t in (self.rivet_fix(s) for s in self.rivets) if t is not None]
        rv = self._instances('rivets', dome, self.rivets, sink=RIVET['sink'])
        crew.shell_part('rivets', rv, uv='swatch')
        rings, holes = self._socket_parts()
        # the light copy's picture is half the size: a bigger share there gives each ring of the profile a texel row
        crew.shell_part('socket-rings', rings, uv='keep', importance=6.0 if crew.lite else 1.5)
        crew.shell_part('socket-holes', holes, uv='swatch')
        crew.shell_part('caps', self._caps(), uv='smart', ao_group='cap')
        return self

    def report(self):
        return {'skin_points': len(self.V), 'skin_triangles': len(self.tris), 'rivets': len(self.rivets),
                'slits': len(self.slits)}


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


def add_eyes(crew, skin, parent, iris_deg=40.0, *, work_scale=1.0, cup_extension=0.0, gaze_up=0.0):
    """The two eyes on their pads. Returns the rig map's 'eyes' table. The eyeball, its rim and cup, and its lids
    are built round the eye's centre looking along -Y; each copy is placed by the pad's work frame.
    A working cup can telescope out from its block socket and carry a larger globe. Its fold then draws
    the assembly back into the common socket. gaze_up is the optical axis inside the resting cup, in degrees."""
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
    if cup_extension:
        # The curved back of the cast housing sits against the painted cheek. The front lip is the same
        # turned profile as the block's; the extra barrel retracts inside the cheek on the fold.
        reach = cup_extension / work_scale
        rim_prof[:0] = [(ro - 0.003, d - reach - 0.004), (ro + 0.0005, d - reach * 0.73 - 0.001),
                        (ro + 0.001, d - reach * 0.32 - 0.001)]
        rim_prof.append((ri, d - reach - 0.004))
    rim = CK.lathe('rim', rim_prof, segs=ns, mat=crew.mat('brass'), close=bool(cup_extension))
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
    # A proud cup exposes the lower hinge at a grazing angle; keep enough lid facets to enclose the globe.
    bands = crew.seg(12, 9 if cup_extension else 6)
    sectors = crew.seg(16, 12 if cup_extension else 8)
    up = _shell_half('lid-upper', r + 0.0012, r + 0.0026, bands, sectors, crew.mat('lid'), upper=True)
    lo = _shell_half('lid-lower', r + 0.0004, r + 0.0010, bands, sectors, crew.mat('lid'), upper=False)
    CK.xform(up, R('X', -EYE['upper_open']))
    CK.xform(lo, R('X', -EYE['lower_open']))
    # the light copy's 512 atlas can leave a texel of these thin shells unbaked: there they take a flat paint patch
    # (the lower lid, 0.6 mm thin and mostly hidden low in the rim, always does)
    lid_uv = 'swatch' if crew.lite else 'smart'
    crew.template('lid-upper', up, importance=1.5, smooth_angle=70.0, uv=lid_uv)
    crew.template('lid-lower', lo, importance=1.0, smooth_angle=70.0, uv='swatch')
    table = {}
    for side in ('L', 'R'):
        M = skin.frame('eye.' + side)
        o, x, y, z = (np.array(M.col[i][:3]) for i in (3, 0, 1, 2))
        centre = o + z * (cup_extension - d * work_scale)
        rot = mat_from_frame(centre, x, -z, y)          # eye frame: x side, -y = out (the look), z up
        mount = crew.joint('eye-mount.' + side, parent, tuple(centre),
                           extras={'what': 'the eye mount: moves only in the fold'})
        crew.joint('eye.' + side, mount, tuple(centre), extras={'what': 'eyeball: the game aims it', 'turns': 'yaw, pitch'})
        crew.joint('eyelid.' + side, mount, tuple(centre), extras={'what': 'upper lid', 'turns_about': 'lid_axis'})
        crew.joint('eyelid.low.' + side, mount, tuple(centre), extras={'what': 'lower lid', 'turns_about': 'lid_axis'})
        optical = rot @ R('X', -gaze_up)
        if work_scale != 1.0 or cup_extension:
            fit = skin.fit['eye.' + side]
            fit.block_offset = Vector((0, 0, -d))
            fit.block_scale = 1.0 / work_scale
        crew.place('eye', 'eye.' + side, optical @ CK.S(work_scale), name='eye-' + side.lower())
        rot = rot @ CK.S(work_scale)
        crew.place('eye-rim', 'eye-mount.' + side, rot, name='eye-rim-' + side.lower())
        crew.place('lid-upper', 'eyelid.' + side, rot, name='lid-upper-' + side.lower())
        crew.place('lid-lower', 'eyelid.low.' + side, rot, name='lid-lower-' + side.lower())
        look = CK.gltf_vec(-optical.col[1].xyz)
        side_axis = CK.gltf_vec(x)
        upv = CK.gltf_vec(optical.col[2].xyz)
        table[side] = {
            'joint': 'eye.' + side, 'mount': 'eye-mount.' + side,
            'forward': look, 'up': upv, 'max_yaw_deg': 28, 'max_pitch_deg': 20,
            'upper_lid': 'eyelid.' + side, 'lower_lid': 'eyelid.low.' + side,
            'lid_axis': side_axis, 'upper_shut_deg': EYE['upper_shut'], 'lower_shut_deg': EYE['lower_shut'],
            'lid_follow': 0.25, 'radius_m': r * work_scale,
        }
    return table


# ---------------------------------------------------------------------------------------------- bezel eyes

# The bezel eye (the digger first, from Look C): a big ball seated in a heavy cast brass ring, with a thick upper and
# a thick lower lid turning round it inside the ring. Metres and degrees. r: the ball; open_r: the ring's lip (the
# opening); out_r: the ring's outside. Both lids are slices of one thick shell round the ball (lid_gap off it,
# lid_t thick), so shut edge to edge they make one dome; the ring's lip sits lip_gap outside that shell and the
# hollow the lids travel in house_gap outside the lip. Lid angles are their edges' heights above the bezel's axis
# (negative: below); a lid's shut angle is its turn about lid_axis at a full blink (rest - shut = where its edge
# ends). Behind the painted face the bezel goes on as a cast housing: straight back from its outside edge, then a
# shell house_wall thick round the hollow, back to house_back (in front of the ball's centre; negative: behind
# it), so the ball and the lids' backs stay inside brass wherever the cover curves away from the eye.
#
# The ring is one smooth collar, as Look C's: a straight wall up off the painted face, a rounded top (each corner's
# radius is crown_round of the wall's width; 0.5 is a half-round top) crest_above_lip over the lip, and a straight
# bore down to the lip. The lip is lip_above_face in front of the painted face. A taller crest and a deeper lip
# seat the ball lower in the ring. (A ridge with a lower band outside it read as two rings, one inside the other.)
#
# The eye itself is built, not painted: the clear cornea is the ball's own sphere (r), reaching cornea_deg back from
# the front pole; the white sits glass_gap inside it; the iris is a cone set into the white, from its rim at
# iris_deg down iris_depth to its inner edge at pupil_deg, where it steps down pupil_step to the pupil, a part of
# its own. Nothing of the eye reaches outside r.
#
# The lids at rest: rest_cover is the share of the opening the UPPER lid covers seen along the bezel's axis (its
# edge, upper_open, is found from it; None: upper_open as given); the lower lid's edge rests at lower_open (above
# about -39 degrees its rim shows in the opening). The blink: the lower lid does lower_share of the lids'
# travelling and the two edges press press_deg into each other, and upper_shut, lower_shut and seam_deg (where
# they meet) are found from that (None: as given). How the lids go with the eye when it looks up or down
# (follow_up, follow_low, iris_cover_deg, settle_deg) is the game's to do, from the rig map: see add_bezel_eyes.
BEZEL_EYE = dict(r=0.038, open_r=0.0255, out_r=0.0335, lip_above_face=0.0034, crest_above_lip=0.0044,
                 crown_round=0.42,
                 lid_gap=0.00008, lid_t=0.0017, lid_corner=0.0003, lip_gap=0.0001, house_gap=0.00005,
                 span_deg=75.0, cap_deg=85.0,
                 upper_open=26.0, lower_open=-34.0, upper_shut=35.0, lower_shut=-27.0,
                 rest_cover=None, lower_share=0.30, press_deg=0.7,
                 follow_up=0.5, follow_low=0.3, iris_cover_deg=1.5, settle_deg=3.0,
                 iris_deg=20.0, pupil_deg=9.0, iris_depth=0.0026, iris_lip=0.0005, pupil_step=0.00045,
                 glass_gap=0.00015, cornea_deg=80.0, max_yaw_deg=22, max_pitch_deg=16, max_converge_deg=13.0, screws=6,
                 house_back=-0.010, house_wall=0.0015)


def lid_cover(g, upper_deg, lower_deg, n=600):
    """The share of the bezel's opening the lids cover, seen along its axis, with their edges upper_deg above and
    lower_deg (negative) below the bezel's axis: (both, upper, lower). An edge is a great circle of the lids'
    inner sphere (the inner corner of a lid's edge is what shows from the front), so it is an arch, highest
    (upper) or lowest (lower) in the middle."""
    R = g['open_r']
    su, sl = math.sin(math.radians(upper_deg)), math.sin(math.radians(-lower_deg))
    up = lo = 0.0
    for i in range(n):
        x = R * (-1.0 + (2 * i + 1) / n)
        half = math.sqrt(R * R - x * x)
        reach = math.sqrt(g['lid_in'] ** 2 - x * x)
        up += min(max(half - su * reach, 0.0), 2 * half)
        lo += min(max(half - sl * reach, 0.0), 2 * half)
    k = (2 * R / n) / (math.pi * R * R)
    return (up + lo) * k, up * k, lo * k


def bezel_geometry(geo=None):
    """The bezel eye's sizes with the derived ones: lid_in and lid_out (the lids' shell), lip_sphere (the sphere
    through the ring's lip), h_lip and h_face (how far in front of the ball's centre the lip and the painted face
    are), hole (the skin's hole round the eye, so the ball and lids clear it as they turn), the upper lid's rest
    edge from rest_cover, cover (what the lids cover at rest: both, upper, lower), and seam_deg with the two shut
    turns from lower_share."""
    g = dict(BEZEL_EYE, **(geo or {}))
    g['lid_in'] = g['r'] + g['lid_gap']
    g['lid_out'] = g['lid_in'] + g['lid_t']
    if g['lid_corner'] > 0.45 * g['lid_t']:
        raise ValueError('bezel eye: the lid edge\'s rounded corner (%.5f) needs a thicker lid' % g['lid_corner'])
    g['lip_sphere'] = g['lid_out'] + g['lip_gap']
    g['h_lip'] = math.sqrt(g['lip_sphere'] ** 2 - g['open_r'] ** 2)
    g['h_face'] = g['h_lip'] - g['lip_above_face']
    g['hole'] = math.sqrt(g['lip_sphere'] ** 2 - g['h_face'] ** 2) + 0.0004
    if g['hole'] > g['out_r'] - 0.001:
        raise ValueError('bezel eye: the skin hole (%.4f) is not covered by the bezel (%.4f)' % (g['hole'], g['out_r']))
    if g['rest_cover'] is not None:
        if not 0.0 < g['rest_cover'] < 1.0:
            raise ValueError('bezel eye: rest_cover %.3f is not a share of the opening' % g['rest_cover'])
        a, b = -89.0, 89.0                          # the upper lid's cover falls as its edge rises
        for _ in range(50):
            m = (a + b) / 2
            if lid_cover(g, m, g['lower_open'])[1] > g['rest_cover']:
                a = m
            else:
                b = m
        g['upper_open'] = round((a + b) / 2, 3)
    if g['upper_open'] - g['lower_open'] < 10.0:
        raise ValueError('bezel eye: the lids rest %.1f degrees apart' % (g['upper_open'] - g['lower_open']))
    g['cover'] = lid_cover(g, g['upper_open'], g['lower_open'])
    if g['lower_share'] is not None:
        # shut: the two flat edges press press_deg into each other, so their rounded corners cross in a hairline
        # and nothing shows between them. The lower lid does lower_share of all the travelling.
        travel = g['upper_open'] - g['lower_open'] + g['press_deg']
        low = g['lower_share'] * travel
        g['seam_deg'] = round(g['lower_open'] + low - 0.5 * g['press_deg'], 3)
        g['upper_shut'] = round(travel - low, 3)
        g['lower_shut'] = round(-low, 3)
    else:
        g['seam_deg'] = None
    # shut, each lid must still reach past the opening's rim (seen under the lip, about 3 degrees further)
    rim = math.degrees(math.asin(g['open_r'] / g['lid_out'])) + 3.0
    if (g['upper_open'] - g['upper_shut'] + g['span_deg'] < rim
            or g['lower_open'] - g['lower_shut'] - g['span_deg'] > -rim):
        raise ValueError('bezel eye: a shut lid\'s back edge would show in the opening (span_deg %.0f)' % g['span_deg'])
    return g


def bezel_fit(skin, geo):
    """Size the skin's eye holes and pads for bezel eyes. Call before skin.build()."""
    g = bezel_geometry(geo)
    for k in EYE_AT:
        ft = skin.fit['eye.' + k]
        # the pad stays inside its own face: a pad reaching over the edge bends that face's rim but not the next
        edge = min(F - abs(ft.a), F - abs(ft.b)) - 0.002
        pad1 = min(g['out_r'] + 0.0185, edge)
        pad0 = min(g['out_r'] + 0.0015, pad1 - 0.006)
        if pad0 < g['out_r']:
            raise ValueError('bezel eye: no room for the flat pad round the bezel (%.4f)' % pad0)
        ft.hole, ft.pad0, ft.pad1, ft.rivet_clear = g['hole'], pad0, pad1, g['out_r'] + 0.004
        # the skin's rings of points round the eye: the flat pad's edge, then every 2 mm or so out to the blend's end.
        # The light copy gets the same rings (its points are farther apart round each ring, not across the blend):
        # the blend turns twice in its 10 mm, and with rings 3.3 mm apart each band turned 30 degrees and showed.
        n = max(2, int(math.ceil((pad1 - pad0) / 0.0022 - 1e-9)))
        ft.rings = [pad0 + (pad1 - pad0) * k / n for k in range(n + 1)]
    return g


def _lid_band(name, g, nphi, mat, upper=True, lite=False):
    """A lid round the eye's centre (looking along -Y): a slice of the thick shell between lid_in and lid_out, from
    its edge (a flat face straight out from the ball, on the plane through the side (X) axis and the look) span_deg
    back over the top (upper) or under the bottom. The edge's outer corner is rounded (lid_corner), which gives the
    lid its lit lip; the rounding fades out toward the two side poles, which never show. Two lids shut edge to edge
    make one dome, their rounded corners crossing in a hairline.
    A faceted sphere's faces dip inside it between their corners, by more than the lid's gap to the eye where
    the faces are large. So each column of the INNER skin's corners is lifted until its faces' middles, not their
    corners, lie on lid_in: the eye's own corners lie on its sphere, and the two then never touch, however they
    turn. At the two side poles, where every column ends, all of them take the largest lift, so that their corners
    there stay one point. The OUTER skin's corners stay on lid_out, so the lid never reaches the ring's lip."""
    sgn = 1.0 if upper else -1.0
    r_in, r_out, corner, span = g['lid_in'], g['lid_out'], g['lid_corner'], g['span_deg']
    nc = 3 if lite else 6
    # columns, in degrees back from the edge: the outer skin's are close enough for a round outline when shut
    out_a = [4.0, 12.0, 20.0, 28.0, 36.0, 44.0, 52.0, 63.0] if lite else \
        [3.0, 9.0, 15.0, 21.0, 27.0, 33.0, 39.0, 45.0, 51.0, 57.0, 66.0]
    out_a = [a for a in out_a if a < span - 2.0] + [span]
    in_a = [0.0] + [a for a in ((6.0, 20.0, 40.0, 57.0) if lite else (4.0, 12.0, 24.0, 40.0, 57.0))
                    if a < span - 2.0] + [span]
    wide = [in_a[1] - in_a[0]] + [max(in_a[j] - in_a[j - 1], in_a[j + 1] - in_a[j]) for j in range(1, len(in_a) - 1)]
    wide.append(in_a[-1] - in_a[-2])
    lift = [1.0 / (math.cos(0.5 * math.pi / nphi) * math.cos(0.5 * math.radians(w))) for w in wide]
    lift_pole = max(lift)
    if r_in * lift_pole > r_out - 2.2 * corner:
        raise ValueError('bezel eye: the lid is too thin for its inner skin\'s lift')

    def section(ph, pole):
        """One row's outline, (degrees from the edge plane, radius), from the edge's inner corner out and round."""
        c = corner * min(1.0, max(math.cos(ph), 0.0) / 0.5)
        pts = [(0.0, r_in * (lift_pole if pole else lift[0]))]
        uc = math.sqrt((r_out - c) ** 2 - c * c)
        t_end = math.atan2(c, uc)
        for k in range(nc + 1):
            t = -0.5 * math.pi + (t_end + 0.5 * math.pi) * k / nc
            u, v = uc + c * math.cos(t), c + c * math.sin(t)
            pts.append((math.degrees(math.atan2(v, u)), math.hypot(u, v)))
        pts += [(a, r_out) for a in out_a]
        pts += [(in_a[j], r_in * (lift_pole if pole else lift[j])) for j in range(len(in_a) - 1, 0, -1)]
        return pts

    V, rows = [], []
    for i in range(nphi + 1):
        ph = -0.5 * math.pi + math.pi * i / nphi
        row = []
        for a_deg, rr in section(ph, i in (0, nphi)):
            a = math.radians(a_deg)
            row.append(len(V))
            V.append((rr * math.sin(ph), -rr * math.cos(ph) * math.cos(a), sgn * rr * math.cos(ph) * math.sin(a)))
        rows.append(row)
    n = len(rows[0])
    Fc = [(rows[i][j], rows[i][(j + 1) % n], rows[i + 1][(j + 1) % n], rows[i + 1][j])
          for i in range(nphi) for j in range(n)]
    ob = K.mesh_obj(name, V, Fc, [mat])
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-7)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def _bezel_crown(g):
    """The collar's crown: (its top's height in front of the ball's centre, its two corners' radius)."""
    w = g['out_r'] - g['open_r']
    top = g['h_lip'] + g['crest_above_lip']
    q = g['crown_round'] * w
    if not 0.0005 <= q <= 0.5 * w + 1e-9:
        raise ValueError('bezel eye: the collar\'s corners (%.4f) do not fit its wall (%.4f)' % (q, w))
    if q > g['crest_above_lip'] - 0.0003:
        raise ValueError('bezel eye: the collar\'s inner corner (%.4f) leaves no bore above the lip (crest_above_lip '
                         '%.4f)' % (q, g['crest_above_lip']))
    return top, q


def _bezel_profile(g, segs, lite=False):
    """The cast bezel's turned section, (radius, distance in front of the ball's centre), from the back of its
    housing up its outside, over the collar's rounded top and down the bore to the lip, then back round the hollow
    the lids travel in to the housing's back (a closed ring). The hollow's corners
    are lifted so that its faces' middles lie outside the lip's sphere: a lid, whose corners lie on lid_out, then
    never touches it. `segs`: the lathe's steps round the axis."""
    hf, ro, ri, hl = g['h_face'], g['out_r'], g['open_r'], g['h_lip']
    rs = g['lip_sphere'] + g['house_gap']
    rh = math.hypot(ro, hf)             # the sphere through the bezel's back edge: the housing stays inside it
    hb = g['house_back']
    if hb >= hf - 0.001:
        raise ValueError('bezel eye: the housing must reach behind the painted face')
    top, q = _bezel_crown(g)
    # the hollow the lids travel in, from the lip back
    nv = 6 if lite else 10
    th0, th1 = math.atan2(ri, hl), math.acos(max(-1.0, min(1.0, hb / rs)))
    dth = (th1 - th0) / nv
    lifted = rs / (math.cos(math.pi / segs) * math.cos(0.5 * dth))
    if rh - lifted < 0.0012:
        raise ValueError('bezel eye: the housing wall is too thin (%.4f)' % (rh - lifted))
    # The housing's outside: a thin shell round the hollow (house_wall thick), and straight back from the bezel's
    # edge until that shell is wider than the bezel. A cover whose skin lies a few millimetres behind the painted
    # face just outside the bezel (the light copy's coarse skin does, near a rounded corner) then shows a plain
    # brass wall there, never a bulge.
    rt = lifted + g['house_wall']
    nh = 6
    if rt < rh - 0.0005:
        hc = math.sqrt(rt * rt - ro * ro)
        prof = [(math.sqrt(rt * rt - h * h), h) for h in (hb + (hc - hb) * k / nh for k in range(nh + 1))]
    else:
        prof = [(math.sqrt(rh * rh - h * h), h) for h in (hb + (hf - hb) * k / nh for k in range(nh))]
    # the collar: straight up off the painted face, round over its top, straight down the bore to the lip
    prof += [(ro, hf), (ro, top - q)]
    na = 5 if lite else 10
    prof += [(ro - q + q * math.cos(0.5 * math.pi * k / na), top - q + q * math.sin(0.5 * math.pi * k / na))
             for k in range(1, na + 1)]
    flat = (ro - q) - (ri + q)
    prof += [(ri + q - q * math.sin(0.5 * math.pi * k / na), top - q + q * math.cos(0.5 * math.pi * k / na))
             for k in range(0 if flat > 1e-5 else 1, na + 1)]
    prof.append((ri, hl))
    prof += [(lifted * math.sin(th0 + dth * k), lifted * math.cos(th0 + dth * k)) for k in range(1, nv + 1)]
    return prof


def _bezel_screws(crew, g, n):
    """Slotted cheese-head screws round the collar's top, each slot at its own angle."""
    out = []
    top, q = _bezel_crown(g)
    rr = 0.5 * (g['out_r'] + g['open_r'])
    sr, sh = min(0.0016, 0.3 * (g['out_r'] - g['open_r'])), 0.0007
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n + 0.3
        head = CK.lathe('screw', [(0.0, sh), (sr * 0.62, sh), (sr * 0.92, sh * 0.82), (sr, sh * 0.45), (sr, -0.0004),
                                  (0.0, -0.0004)], segs=crew.seg(14, 8), mat=crew.mat('brass'))
        slot = CK.rbox('slot', (-sr * 1.05, -0.00022, sh * 0.35), (sr * 1.05, 0.00022, sh + 0.0002), r=0.00005, segs=1,
                       mat=crew.mat('dark'))
        CK.xform(slot, R('Z', 37.0 * k + 15.0))
        sc = CK.join([head, slot], 'screw')
        CK.xform(sc, T(rr * math.cos(a), rr * math.sin(a), top - 0.0003))
        out.append(sc)
    return out


def add_bezel_eyes(crew, skin, parent, geo=None, *, gaze_up=0.0, gaze_in=0.0):
    """Bezel eyes on their pads (bezel_fit must have sized the skin first). Returns the rig map's 'eyes' table.
    Each eye is built round its ball's centre, h_face behind the painted face, looking along -Y; the fold carries
    it rigidly with its pad. gaze_up: the ball's rest look above the bezel's axis, degrees. gaze_in: its rest look
    toward the body's middle from the bezel's axis, degrees, for bezels that are turned outward on a rounded front
    (each eye's frame turned about its own up axis, its x still toward the body's left): the two balls then still
    look the same way.

    The table tells the game how to drive the eye (engine-tests/gearlings/page/lib/gearling.js does it):
    the ball turns up to max_yaw_deg and max_pitch_deg from `forward`, and the two eyes turn in toward each other
    by no more than max_converge_deg each (nearer than that a face looks cross-eyed: the game pushes the point
    the eyes share out along its line); a lid's edge rests at upper_open_deg or
    lower_open_deg above the mount's axis and turns about lid_axis by upper_shut_deg or lower_shut_deg at a
    full blink, the two meeting at seam_deg. Between blinks the lids go with the eye: the lower lid by
    lower_follow of the eye's pitch; the upper lid by upper_follow_up of it when the eye looks up, and when it
    looks down by all of it and, over the first settle_deg, as much again as brings its edge iris_cover_deg onto
    the iris (iris_gap_deg is the white between the two at rest; negative: the lid already covers that much of the
    iris, and the lid just follows). So no white shows above the iris of an eye that looks down."""
    g = bezel_geometry(geo)
    r = g['r']
    crew.mats.eye_deg = (g['iris_deg'], g['pupil_deg'])
    crew.mats.eye_lid_deg = g['upper_open']         # where the upper lid's edge rests
    # The eye, each part turned (radius, distance in front of the centre): the white from cap_deg back (the rest
    # never shows) to its rim round the iris, with a short lip down into the iris's cone; the iris from that lip
    # down to its inner edge, which rolls over a small step; the pupil, a shallow dish seated under that step; and
    # the clear cornea over them all, on the ball's own sphere.
    rw = r - g['glass_gap']
    ia, pa = math.radians(g['iris_deg']), math.radians(g['pupil_deg'])
    rim, edge = (rw * math.sin(ia), rw * math.cos(ia)), (rw * math.sin(pa), rw * math.cos(ia) - g['iris_depth'])
    run = math.hypot(edge[0] - rim[0], edge[1] - rim[1])
    crew.mats.eye_span = (edge[0], rim[0])
    if edge[0] > rim[0] - 0.002 or g['iris_lip'] > 0.5 * run:
        raise ValueError('bezel eye: the pupil (%.1f deg) leaves no iris inside %.1f deg' % (g['pupil_deg'], g['iris_deg']))
    along = lambda t: (rim[0] + (edge[0] - rim[0]) * t, rim[1] + (edge[1] - rim[1]) * t)
    lip = along(g['iris_lip'] / run)
    # What a child looks at keeps every point on the light copy too: the eyes, their lids and their collars are
    # built the same in both copies (halved, the collar's inner rim showed notches and the pupil its sides).
    segs, step = 48, g['pupil_step']
    look = Vector((0.0, -1.0, 0.0))

    def turned(name, prof, mat, out=None, n=None, uv=None):
        ob = CK.xform(CK.lathe(name, prof, segs=n or segs, mat=crew.mat(mat), turned=uv), R('X', 90.0))
        me = ob.data
        me.update()
        # faces look out from the centre (the ball, the cornea) or toward whoever looks at the eye (the set-in parts)
        if sum((Vector(p.normal).dot(out) if out else Vector(p.normal).dot(Vector(p.center))) * p.area
               for p in me.polygons) < 0:
            me.flip_normals()
        return ob

    nw = 18
    prof = [(rw * math.sin(th), rw * math.cos(th)) for th in
            (math.radians(g['cap_deg'] + (g['iris_deg'] - g['cap_deg']) * i / nw) for i in range(nw + 1))]
    # The white's map lies along its turn (CK.lathe's turned=): the dark line round the iris then runs along the
    # picture's rows and the one cut, at twelve o'clock, has the same rows on both sides. Unwrapped in patches, that
    # line crossed a patch's border above and below the iris and showed there as a tick, on both copies. The map is
    # as wide as the white's surface is on average.
    c_a, i_a = math.radians(g['cap_deg']), math.radians(g['iris_deg'])
    wide = 2 * math.pi * rw * (math.cos(i_a) - math.cos(c_a)) / (c_a - i_a)
    # texture detail: the iris's fine streaks are under a millimetre wide
    crew.template('eye', turned('eyeball', prof + [lip], 'eye-white', uv=(wide, segs // 4)), importance=27.0,
                  smooth_angle=80.0, uv='keep', ao_group='eye')
    ni = 4
    t0 = g['iris_lip'] / run
    prof = [along(t0 + (1.0 - t0) * i / ni) for i in range(ni + 1)]
    prof += [(edge[0] - 0.35 * step, edge[1] - 0.45 * step), (edge[0] - 0.55 * step, edge[1] - step)]
    crew.template('eye-iris', turned('iris', prof, 'eye-iris', look), importance=64.0, smooth_angle=80.0,
                  ao_group='eye')
    seat = edge[1] - step
    prof = [(edge[0] + 0.0003, seat + 0.5 * step), (edge[0] - 0.55 * step, seat - 0.00002),
            (0.62 * edge[0], seat - 0.00028), (0.30 * edge[0], seat - 0.00044), (0.0, seat - 0.0005)]
    # the pupil and the collar are small, so a finer share of the picture costs little: at importance 2 the full
    # copy's pupil was sixteen texels across and its collar's wall six. The light copy's picture is half the size,
    # so there the two take a bigger share still (at the same share its pupil showed grey patches at six times the
    # design's size).
    small = (4.0, 2.0) if crew.lite else (1.0, 1.0)
    crew.template('eye-pupil', turned('pupil', prof, 'eye-pupil', look, n=32), importance=8.0 * small[0],
                  smooth_angle=80.0, ao_group='eye')
    ng = 18
    prof = [(0.0 if i == ng else r * math.sin(th), r * math.cos(th)) for i, th in
            ((i, math.radians(g['cornea_deg'] * (1.0 - i / ng))) for i in range(ng + 1))]
    crew.template('eye-cornea', turned('cornea', prof, 'eye-glass'), smooth_angle=80.0, ao_group='eye', glass=True)
    # the bezel, with its screws
    nb = 72
    # A collar without screws keeps a map laid along its turn, cut at twelve o'clock and round the housing's back:
    # the shade down its bore and the edge of its lining then run along the picture's rows. Unwrapped in patches
    # those edges crossed the texels at a slant and showed as steps on the inner wall. (A collar with screws is
    # still unwrapped in patches: its screws and their slots have no map of their own yet.)
    rim_uv = None if g['screws'] else (math.pi * (g['open_r'] + g['out_r']), nb // 4)
    bez = CK.lathe('bezel', _bezel_profile(g, nb), segs=nb, mat=crew.mat('brass'), close=True, turned=rim_uv)
    # The hollow the lids travel in is lined in the white's own shade. From one side a camera looks past the ball
    # into the slot at the opening's far edge (the lids' thickness wide): bare, it is a black sliver that makes
    # the ball look loose in its ring; lined, it reads as the ball's soft shadow where it meets the ring.
    me = bez.data
    me.materials.append(crew.mat('eye-socket'))
    reach = g['lip_sphere'] + 0.0012
    for poly in me.polygons:
        if all(me.vertices[i].co.z <= g['h_lip'] + 1e-6 and me.vertices[i].co.length < reach for i in poly.vertices):
            poly.material_index = 1
    lined = sum(1 for poly in me.polygons if poly.material_index == 1)
    if lined != nb * 10:
        raise ValueError('bezel eye: %d faces of the hollow were lined, not %d' % (lined, nb * 10))
    parts = [bez] + (_bezel_screws(crew, g, g['screws']) if g['screws'] else [])
    bez = CK.join(parts, 'bezel')
    CK.xform(bez, R('X', 90.0))
    crew.template('eye-rim', bez, importance=8.0 * small[1], smooth_angle=40.0, uv='keep' if rim_uv else 'smart')
    # the lids
    nphi = 36
    up = _lid_band('lid-upper', g, nphi, crew.mat('lid'), upper=True)
    lo = _lid_band('lid-lower', g, nphi, crew.mat('lid'), upper=False)
    CK.xform(up, R('X', -g['upper_open']))
    CK.xform(lo, R('X', -g['lower_open']))
    # baked on both copies (a flat patch has no shade, and the seam where the shut lids meet read as a hard line)
    lid_uv = 'smart'
    # at rest most of each lid hides inside the housing; traced as 'body' it bakes black and shows so when it shuts
    crew.template('lid-upper', up, importance=12.0, smooth_angle=70.0, uv=lid_uv, ao_group='lid')
    crew.template('lid-lower', lo, importance=8.0, smooth_angle=70.0, uv=lid_uv, ao_group='lid')
    table = {}
    for side in ('L', 'R'):
        M = skin.frame('eye.' + side)
        o, x, y, z = (np.array(M.col[i][:3]) for i in (3, 0, 1, 2))
        centre = o - z * g['h_face']
        rot = mat_from_frame(centre, x, -z, y)          # eye frame: x side, -y = out (the look), z up
        mount = crew.joint('eye-mount.' + side, parent, tuple(centre),
                           extras={'what': 'the eye mount: moves only in the fold'})
        crew.joint('eye.' + side, mount, tuple(centre), extras={'what': 'eyeball: the game aims it', 'turns': 'yaw, pitch'})
        crew.joint('eyelid.' + side, mount, tuple(centre), extras={'what': 'upper lid', 'turns_about': 'lid_axis'})
        crew.joint('eyelid.low.' + side, mount, tuple(centre), extras={'what': 'lower lid', 'turns_about': 'lid_axis'})
        optical = rot @ R('X', -gaze_up)
        if gaze_in:
            optical = rot @ R('Z', gaze_in if side == 'R' else -gaze_in) @ R('X', -gaze_up)
        for tpl, nm in (('eye', 'eye-'), ('eye-iris', 'iris-'), ('eye-pupil', 'pupil-'), ('eye-cornea', 'cornea-')):
            crew.place(tpl, 'eye.' + side, optical, name=nm + side.lower())
        crew.place('eye-rim', 'eye-mount.' + side, rot, name='eye-rim-' + side.lower())
        crew.place('lid-upper', 'eyelid.' + side, rot, name='lid-upper-' + side.lower())
        crew.place('lid-lower', 'eyelid.low.' + side, rot, name='lid-lower-' + side.lower())
        table[side] = {
            'joint': 'eye.' + side, 'mount': 'eye-mount.' + side,
            'forward': CK.gltf_vec(-optical.col[1].xyz), 'up': CK.gltf_vec(optical.col[2].xyz),
            'max_yaw_deg': g['max_yaw_deg'], 'max_pitch_deg': g['max_pitch_deg'],
            'max_converge_deg': g['max_converge_deg'],
            'upper_lid': 'eyelid.' + side, 'lower_lid': 'eyelid.low.' + side,
            'lid_axis': CK.gltf_vec(x), 'upper_shut_deg': g['upper_shut'], 'lower_shut_deg': g['lower_shut'],
            'radius_m': r, 'lid_in_m': g['lid_in'], 'lid_out_m': g['lid_out'],
            'opening_m': g['open_r'], 'lip_m': round(g['h_lip'], 6),
            'mount_forward': CK.gltf_vec(-rot.col[1].xyz), 'mount_up': CK.gltf_vec(rot.col[2].xyz),
            'upper_open_deg': g['upper_open'], 'lower_open_deg': g['lower_open'], 'seam_deg': g['seam_deg'],
            'rest_cover': round(g['cover'][1], 4), 'lower_cover': round(g['cover'][2], 4),
            'gaze_up_deg': gaze_up, 'iris_deg': g['iris_deg'], 'pupil_deg': g['pupil_deg'],
            'iris_gap_deg': round(g['upper_open'] - (gaze_up + g['iris_deg']), 3),
            'upper_follow_up': g['follow_up'], 'lower_follow': g['follow_low'],
            'iris_cover_deg': g['iris_cover_deg'], 'settle_deg': g['settle_deg'],
        }
        if gaze_in:
            table[side]['gaze_in_deg'] = gaze_in
    return table


# ---------------------------------------------------------------------------------------------- clasps

def add_clasps(crew, skin, parent):
    """The two clasps: a riveted brass plate in a round recess (flush with the face) and the hinged hook lying down
    across it. Returns the rig map's 'clasp' table. Each is built about the plate's centre with z out of the face,
    y up, x along the face."""
    rr = CLASP['r']
    # The plate and its recess keep one count on both copies, and the recess's wall stands 0.8 mm outside the
    # skin's round hole with its top just under the skin. Built on the hole's own radius, the wall's flat sides
    # sat inside the hole's rounder edge (20 sides against the hole's 50 on the light copy) and the background
    # showed through the slits between them.
    ns = 40
    wall = CLASP['hole'] + 0.0008
    plate = CK.lathe('plate', [(0.0, -0.004), (rr - 0.0004, -0.004), (rr, -0.0025), (rr, -0.0002), (rr - 0.0015, 0.0005),
                               (0.0, 0.0005)], segs=ns, mat=crew.mat('brass'))
    recess = CK.lathe('recess', [(0.0, -0.0045), (wall, -0.0045), (wall, CLASP['sink'] - 0.0001)], segs=ns,
                      mat=crew.mat('dark'))
    recess.data.flip_normals()
    parts = [plate, recess]
    for k in range(8):
        a = 2 * math.pi * (k + 0.5) / 8
        rv = CK.dome('pr', RIVET['r'] * 0.85, RIVET['h'] * 0.9, segs=8, rings=1, mat=crew.mat('brass'))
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
    # the hook: a flat bar hanging from its knuckle, its end turned out into a lip
    w, th = 0.0105, 0.0016
    side_pts = [(hb, 0.0028), (hb - 0.004, 0.0028 - 0.0005), (-0.020, 0.0034), (-0.0242, 0.0040), (-0.0258, 0.0048),
                (-0.0258, 0.0052)]
    bar = CK.sweep('hookbar', [(ha, y, z) for (y, z) in side_pts], [th] * len(side_pts), segs=6, mat=crew.mat('brass'))
    flat = Matrix.Identity(4)
    flat[0][0] = (w / 2) / th
    CK.xform(bar, T(ha, 0, 0) @ flat @ T(-ha, 0, 0))
    kn = CK.disc('hk', 0.0027, -0.0055, 0.0055, segs=crew.seg(12, 8), mat=crew.mat('brass'), edge=0.0005)
    CK.xform(kn, T(ha, hb, 0.0028) @ R('Y', 90.0))
    hook = CK.join([bar, kn], 'hook')
    # the whole clasp sits 4.5 mm down in its round recess, so nothing stands past the block's 20 cm (the painted
    # face is 2 mm inside it): blocks in a row measure 20 cm each
    CK.xform(base, T(0.0, 0.0, -CLASP['sink']))
    CK.xform(hook, T(0.0, 0.0, -CLASP['sink']))
    crew.template('clasp', base, importance=2.0)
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
        hinge = o + x * ha + y * hb + z * (0.0028 - CLASP['sink'])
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
    weight, so the pad of skin round it (which the block shape moves the same way) stays on it."""
    out = {}
    pp = crew.joints[parent].pos
    for key, joint in (('eye.L', 'eye-mount.L'), ('eye.R', 'eye-mount.R'), ('clasp.L', 'clasp.L'),
                       ('clasp.R', 'clasp.R')):
        ft = skin.fit[key]
        J = crew.joints[joint]
        # the joint sits at an offset from the frame's origin (the eye's centre is behind the surface)
        off_local = ft.work.inverted() @ J.pos
        pb = ft.block @ getattr(ft, 'block_offset', off_local)
        Rr = ft.block.to_3x3() @ ft.work.to_3x3().inverted()
        out[joint] = {'translation': CK.gltf_vec(pb - pp), 'rotation': q_gltf(Rr)}
        if hasattr(ft, 'block_scale'):
            out[joint]['scale'] = [ft.block_scale] * 3
    return out
