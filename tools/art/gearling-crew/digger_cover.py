"""The digger's removable service hatch and riveted panel edges. All retract with the block morph."""
import math

import numpy as np

import crew_kit as CK
import crew_parts as CP
import propkit as K


class DiggerCowl(CP.Loaf):
    """A pressed cover rising from a low straight skirt into a gently crowned roof.

    The front differs from the rest (each eases in by how far forward a point is, so the cover stays smooth):
    r_front, r_back    the plan's corner radii at the front and the back (r_side for both when not given)
    front_h0           where the front's shoulder starts, as a share of the height above the skirt: the front stands
                       upright round the eyes and rolls back above them, as Look C's does
    front_zs, front_k, front_top    how the block's front face is spread up the cover (see __call__): its middle
                       line lands front_zs * hz above the centre, it is front_k steeper there (the bezel pads meet a
                       cover that matches them, so the skin cannot fold back over the housings) and its top edge
                       reaches front_top further up the shoulder
    side_k             the same steepening on the other faces (the side clasps' pads meet a cover that matches them)
    """

    def __init__(self, *args, r_front=None, r_back=None, front_h0=0.0, front_zs=None, front_k=0.0, front_top=0.0,
                 front_from=0.3, side_k=0.0, **kw):
        super().__init__(*args, **kw)
        self.r_front = self.r_side if r_front is None else r_front
        self.r_back = self.r_side if r_back is None else r_back
        self.front_h0 = front_h0
        self.front_zs, self.front_k, self.front_top, self.front_from = front_zs, front_k, front_top, front_from
        self.side_k = side_k

    def sdf(self, p):
        x, y, z = np.moveaxis(np.asarray(p) - self.c, -1, 0)
        hx, hy, hz = self.h
        rs = np.where(y < 0, self.r_front, self.r_back)
        dx = np.abs(x) - (hx - rs)
        dy = np.abs(y) - (hy - rs)
        plan = np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - rs
        skirt = -hz + 0.010
        roof = hz + self.dome * np.clip(1 - (x / hx)**2, 0, 1) * np.clip(1 - (y / hy)**2, 0, 1)
        # The shoulder starts at the brass band (at front_h0 on the front). The clipped superellipse leaves a small
        # serviceable crown at the centre and has a vertical tangent down where the shoulder starts.
        h0 = self.front_h0 * CP.smoothstep(0.0, hy, -y)
        height = np.clip((z - skirt) / (roof - skirt), 0, 1)
        u = np.clip((height - h0) / (1 - h0), 0, 1)
        inset = self.r_top * (1 - np.maximum(0, 1 - u**2.65)**(1 / 2.65))
        return np.maximum.reduce((plan + inset, z - roof, -hz - z))

    def __call__(self, q):
        """As Loaf's, with the block's heights spread their own way: z' = d + zs (1 - d^2) + k d (1 - d^2)^2
        + top d (1 + d) / 2, with front_zs, front_k and front_top on the front, easing by d_y to Loaf's own z_shift,
        side_k and no top term."""
        if self.front_zs is None:
            return super().__call__(q)
        d = (np.asarray(q, dtype=np.float64) - CP.CB) / CP.F
        x = d[..., 0] * (1.0 + self.spread * (1.0 - np.clip(d[..., 0] ** 2, 0, 1)))
        dz = np.clip(d[..., 2], -1.0, 1.0)
        f = CP.smoothstep(self.front_from, 1.0, -d[..., 1])
        zs = self.z_shift / self.h[2]
        zs = zs + f * (self.front_zs - zs)
        k = self.side_k + f * (self.front_k - self.side_k)
        z = (d[..., 2] + zs * (1.0 - dz ** 2) + k * dz * (1.0 - dz ** 2) ** 2
             + f * self.front_top * dz * (1.0 + dz) / 2.0)
        dirn = CP.unit(np.stack([x * self.h[0], d[..., 1] * self.h[1], z * self.h[2]], axis=-1))
        lo = np.zeros(dirn.shape[:-1])
        hi = np.full(dirn.shape[:-1], float(np.linalg.norm(self.h)) * 2.2 + 0.05)
        for _ in range(48):
            mid = (lo + hi) / 2
            inside = self.sdf(self.c + dirn * mid[..., None]) < 0
            lo = np.where(inside, mid, lo)
            hi = np.where(inside, hi, mid)
        return self.c + dirn * ((lo + hi) / 2)[..., None]


# The joints' painted dome rivets: radius, height, distance each side of the joint, spacing. Look C's are about half
# again as big and twice as far apart as a fine row would be (measured beside it, solved camera). The light copy
# keeps the same rivets at the same spacing (six-sided with one ring they read as pyramids beside the eyes).
LAP_RIVET = (0.0031, 0.0021, 0.0050, 0.030)


def cover_panels(crew, skin, centre, clasp_r=0.037, floor_z=None):
    """The riveted lap joints over the cover (a painted dome rivet each side of each joint, as Look C's), the short
    side seams from each clasp plate (radius clasp_r) to the joints, and the service hatch on the crown. With
    floor_z (the top of a raised band round the foot) a side rivet the band would cut through moves up the joint
    until it stands clear, as Look C's lowest rivets do."""
    brass, paint, gun, dark = (crew.mat(k) for k in ('brass', 'paint', 'gunmetal', 'dark'))
    fasteners, seams = [], []

    def stow(name, obj, uv='swatch'):
        points = K.coords(obj).copy()
        CK.set_attr(obj.data, 'block', 'FLOAT_VECTOR', CP.CB + (points - centre) * 0.38)
        CK.set_attr(obj.data, 'grp', 'INT', np.zeros(len(points), dtype=np.int32))
        crew.shell_part(name, obj, uv=uv, ao_group='trim')

    steps = 28          # the same on the light copy: with 18 the roof's seam showed a kink
    for station in (-0.060, 0.060):
        # A rolled lap joint travels from one side of the foot over the curved roof to the other.
        for face in ('right', 'top', 'left'):
            if face == 'top':
                a = np.linspace(-CP.F, CP.F, 2 * steps + 1)
                b = np.full_like(a, station)
            else:
                b = np.linspace(-0.072, CP.F, steps + 1)
                a = np.full_like(b, station if face == 'left' else -station)
            # painted, as Look C's: the rolled edge catches the light above its own thin shadow
            p, _, _, normal = skin.work_frame(face, a, b)
            seams.append(CK.sweep('panel-lap', p + normal * 0.00025, 0.00125, segs=6, mat=paint))
            for side in (-1.0, 1.0):
                delta = side * LAP_RIVET[2]
                ra, rb = a.copy(), b.copy()
                if face == 'top':
                    rb += delta
                else:
                    ra += delta if face == 'left' else -delta
                p, tx, ty, normal = skin.work_frame(face, ra, rb)
                length = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
                for d in np.arange(0.014, length[-1] - 0.004, LAP_RIVET[3]):
                    i = int(np.searchsorted(length, d))
                    frame = (p[i], tx[i], ty[i], normal[i])
                    r = LAP_RIVET[0]
                    if floor_z is not None and face != 'top' and p[i][2] + r >= floor_z - 0.0005 \
                            and p[i][2] - r <= floor_z + 0.0025:
                        # The band stands off the foot and hides what sits just above its top edge too.
                        bb = rb[i] + np.arange(-0.012, 0.01201, 0.00025)
                        q, qx, qy, qn = skin.work_frame(face, np.full_like(bb, ra[i]), bb)
                        clear = np.nonzero(q[:, 2] - r > floor_z + 0.0025)[0]
                        if not len(clear):
                            print('cover: a %s joint rivet is left out (the band covers it)' % face)
                            continue
                        j = clear[np.argmin(np.abs(bb[clear] - rb[i]))]
                        print('cover: a %s joint rivet moves %.1f mm clear of the band' % (
                            face, 1000.0 * abs(bb[j] - rb[i])))
                        frame = (q[j], qx[j], qy[j], qn[j])
                    rv = CK.dome('panel-rivet', LAP_RIVET[0], LAP_RIVET[1], segs=10, rings=2, mat=paint)
                    fasteners.append(CK.xform(rv, CP.mat_from_frame(*frame)))

    # Look C's side panels meet in a short seam level with the clasp: a fine dark line from the plate to each joint.
    for face in ('left', 'right'):
        for sgn in (-1.0, 1.0):
            a = sgn * np.linspace(clasp_r, 0.060 - 0.0016, 10)
            p, _, _, normal = skin.work_frame(face, a, np.zeros_like(a))
            seams.append(CK.sweep('side-seam', p + normal * 0.0001, 0.00055, segs=4, mat=dark))

    # The hatch follows the crown. Its annular mesh leaves the brass socket and its bore clear.
    count = crew.seg(48, 32)
    angle = np.arange(count) * 2 * math.pi / count
    direction = np.column_stack((np.cos(angle), np.sin(angle)))
    inner = direction * 0.031
    outer = direction / np.sum((direction / np.array([0.059, 0.051])) ** 4, axis=1)[:, None] ** 0.25
    verts, faces = [], []
    for fraction, height in ((0, 0.0008), (0.5, 0.0015), (0.975, 0.0015), (1, 0.00045)):
        uv = inner + fraction * (outer - inner)
        p, _, _, n = skin.work_frame('top', uv[:, 0], uv[:, 1])
        verts.extend(p + n * height)
    for row in range(3):
        for i in range(count):
            j = (i + 1) % count
            faces.append((row * count + i, (row + 1) * count + i,
                          (row + 1) * count + j, row * count + j))
    stow('service-hatch', K.mesh_obj('service-hatch', verts, faces, [paint]), uv='smart')
    p, _, _, n = skin.work_frame('top', outer[:, 0], outer[:, 1])
    seams.append(CK.sweep('hatch-reveal', p + n * 0.0007, 0.001, segs=5, mat=gun, closed=True))
    for a in (-0.034, 0.034):
        p, tx, ty, n = skin.work_frame('top', a, 0.050)
        hinge = CK.rbox('hinge-leaf', (-0.005, -0.008, 0), (0.005, 0.008, 0.002),
                        r=0.00055, segs=1, mat=brass)
        knuckle = CK.xform(CK.disc('hinge-pin', 0.0024, -0.0065, 0.0065, segs=10, mat=brass),
                           CK.T(0, 0, 0.0024) @ CK.R('Y', 90))
        fasteners.append(CK.xform(CK.join([hinge, knuckle], 'hinge'), CP.mat_from_frame(p, tx, ty, n)))
    stow('cover-seams', CK.join(seams, 'cover-seams'))
    stow('cover-fasteners', CK.join(fasteners, 'cover-fasteners'))
