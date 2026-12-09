"""The digger's removable service hatch and riveted panel edges. All retract with the block morph."""
import math

import numpy as np

import crew_kit as CK
import crew_parts as CP
import propkit as K


class DiggerCowl(CP.Loaf):
    """A pressed cover rising from a low straight skirt into a gently crowned roof."""

    def sdf(self, p):
        x, y, z = np.moveaxis(np.asarray(p) - self.c, -1, 0)
        hx, hy, hz = self.h
        dx = np.abs(x) - (hx - self.r_side)
        dy = np.abs(y) - (hy - self.r_side)
        plan = np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - self.r_side
        skirt = -hz + 0.010
        roof = hz + self.dome * np.clip(1 - (x / hx)**2, 0, 1) * np.clip(1 - (y / hy)**2, 0, 1)
        # The shoulder starts at the brass band. The clipped superellipse leaves a small
        # serviceable crown at the centre and has a vertical tangent down at the skirt.
        height = np.clip((z - skirt) / (roof - skirt), 0, 1)
        inset = self.r_top * (1 - np.maximum(0, 1 - height**2.65)**(1 / 2.65))
        return np.maximum.reduce((plan + inset, z - roof, -hz - z))


def cover_panels(crew, skin, centre):
    brass, paint, gun = (crew.mat(k) for k in ('brass', 'paint', 'gunmetal'))
    fasteners, seams = [], []

    def stow(name, obj, uv='swatch'):
        points = K.coords(obj).copy()
        CK.set_attr(obj.data, 'block', 'FLOAT_VECTOR', CP.CB + (points - centre) * 0.38)
        CK.set_attr(obj.data, 'grp', 'INT', np.zeros(len(points), dtype=np.int32))
        crew.shell_part(name, obj, uv=uv, ao_group='trim')

    steps = crew.seg(28, 18)
    for station in (-0.060, 0.060):
        # A rolled lap joint travels from one side of the foot over the curved roof to the other.
        for face in ('right', 'top', 'left'):
            if face == 'top':
                a = np.linspace(-CP.F, CP.F, 2 * steps + 1)
                b = np.full_like(a, station)
            else:
                b = np.linspace(-0.072, CP.F, steps + 1)
                a = np.full_like(b, station if face == 'left' else -station)
            p, _, _, normal = skin.work_frame(face, a, b)
            seams.append(CK.sweep('panel-lap', p + normal * 0.00025, 0.00105, segs=5, mat=gun))
            delta = math.copysign(0.0034, station)
            if face == 'top':
                b += delta
            else:
                a += delta if face == 'left' else -delta
            p, tx, ty, normal = skin.work_frame(face, a, b)
            length = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
            for d in np.arange(0.012, length[-1] - 0.004, 0.025 if crew.lite else 0.020):
                i = np.searchsorted(length, d)
                rv = CK.dome('panel-rivet', 0.00225, 0.0014, segs=crew.seg(8, 6), rings=1, mat=brass)
                fasteners.append(CK.xform(rv, CP.mat_from_frame(p[i], tx[i], ty[i], normal[i])))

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
