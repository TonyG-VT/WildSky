"""The built eye's surfaces as node recipes: the white and the set-in iris (crew_parts.add_bezel_eyes).

Our own recipes for what CG Boost's 'Master 3D Characters in Blender' teaches in lessons 248 to 255: the iris's colours
with a dark outer ring and a dark line round the pupil, layered streaks from stretched noise, and a white that
yellows and carries a few fine red veins toward the back. Every recipe reads the part's own place ('tpos': the eye
looks along -Y from its ball's centre), so the pictures bake with the eye and turn with it. That is why the lesson's
fake shadow under the upper lid (lid_shade) is not baked in: painted on the ball it turns with the eye, and shows as
a stain on the white when the eye looks down; give `lid_deg` only for an eye that never turns.
crew_mats.Materials._eye_part wires them up; `nk` is its NK.
"""
import math

import numpy as np

YELLOW = (0.93, 0.80, 0.60)         # what the white turns toward round the side (a multiple of its own colour)
VEIN = (0.50, 0.07, 0.05)           # a vein's colour (linear)
VEIN_AROUND = 6.0                   # veins: noise cells per radian round the look axis
VEIN_DEPTH = 0.0                    # how strongly a vein shows at its strongest, well round the side. Off: at 0.32
                                    # the veins came into view when the eye turned and read as a bloodshot, tired eye
VEIN_ALONG = 2.0                    #        and per unit of the cosine from straight ahead (they run front to back)
SHADE = (0.34, 0.26, 0.24)          # the upper lid's shade: what it multiplies the colour by at its darkest
SHADE_REACH = 20.0                  # degrees below the lid's resting edge where the shade starts
# the iris's dark streaks and its dark outer ring, as multiples of its middle tone (a little greyer than it, as
# Look C's are)
DARK_STREAK = np.array((0.60, 0.62, 0.78))
RING = np.array((0.20, 0.22, 0.36))
RING_BAND = (0.50, 0.86, 0.88)      # the ring: starts and is full at these shares of the way from pupil to rim; depth
LIMBUS = (1.3, 0.85)                # the ring's feather onto the white: degrees outside the iris's rim, and depth
STREAKS = ((4.0, 0.6, 0.45), (13.0, 1.5, 0.55))    # iris streaks: (cells per radian round, per iris width, weight)


def _rgba(c):
    return (float(c[0]), float(c[1]), float(c[2]), 1.0)


def _tint(nk, fac, col, tint):
    """col multiplied toward col * tint by fac."""
    n = nk.new('ShaderNodeMix')
    n.data_type = 'RGBA'
    n.blend_type = 'MULTIPLY'
    n.clamp_factor = True
    nk.put(n.inputs[0], fac)
    nk.put(n.inputs[6], col)
    nk.put(n.inputs[7], tint)
    return n.outputs[2]


def _place(nk):
    """The part's own place: (px, py, pz) in metres from the ball's centre and (x, y, z), its unit direction."""
    P = nk.attr_vec('tpos')
    return nk.xyz(P), nk.xyz(nk.vnorm(P))


def lid_shade(nk, y, z, lid_deg, reach_deg=SHADE_REACH):
    """How deep a point sits in the upper lid's shade: 0 in the open, 1 at the lid's resting edge (lid_deg above
    straight ahead, about the lids' axis, x) and above it. It depends on the point's height only, so it lies level
    across the eye the way the lid's edge does."""
    if lid_deg is None:
        return nk.val(0.0)
    up = nk.math('ARCTAN2', z, nk.mul(y, -1.0))
    e = math.radians(lid_deg)
    s = nk.smooth(up, e - math.radians(reach_deg), e + math.radians(1.0))
    return nk.mul(s, s)             # eased: most of the dark sits close under the lid


def ring_rgb(iris_rgb):
    """The colour of the iris's dark outer ring, from the iris's middle tone (linear)."""
    return np.asarray(iris_rgb, float) * RING


def white(nk, rgb, iris_deg, lid_deg=None, ring=None):
    """The white's colour: `rgb` (linear) round the iris, yellower round the side, with fine red veins that run
    from the back toward the iris in clumps and fade out before they reach it. `ring` (ring_rgb of the iris) feathers
    the iris's dark ring a little way out onto the white, so the iris does not end in a hard cut."""
    rgb = np.asarray(rgb, float)
    (px, py, pz), (x, y, z) = _place(nk)
    c = nk.mul(y, -1.0)                                  # cosine of the angle from straight ahead
    cd = lambda deg: math.cos(math.radians(deg))
    side = nk.inv(nk.smooth(c, cd(iris_deg + 44.0), cd(iris_deg + 6.0)))
    col = nk.mixc(nk.mul(side, 0.6), _rgba(rgb), _rgba(rgb * np.array(YELLOW)))
    around = nk.vnorm(nk.combine(x, 0.0, z))
    q = nk.vadd(nk.vmul(around, (VEIN_AROUND,) * 3), nk.combine(0.0, nk.mul(c, VEIN_ALONG), 0.0))
    off = nk.math('ABSOLUTE', nk.sub(nk.noise(q, 1.0, 3.0, 0.55), 0.5))
    line = nk.inv(nk.smooth(off, 0.012, 0.05))       # a line where the noise crosses its middle
    clump = nk.smooth(nk.noise(nk.vadd(around, nk.combine(0.0, c, 0.0)), 2.2, 2.0, 0.5), 0.44, 0.60)
    reach = nk.inv(nk.smooth(c, cd(iris_deg + 32.0), cd(iris_deg + 9.0)))
    col = nk.mixc(nk.mul(nk.mul(line, clump), nk.mul(reach, VEIN_DEPTH)), col, _rgba(VEIN))
    if ring is not None:
        limb = nk.smooth(c, cd(iris_deg + LIMBUS[0]), cd(iris_deg - 0.3))
        col = nk.mixc(nk.mul(limb, LIMBUS[1]), col, _rgba(ring))
    return col if lid_deg is None else _tint(nk, lid_shade(nk, y, z, lid_deg), col, _rgba(SHADE))


def iris(nk, rgb, span, lid_deg=None):
    """The iris's colour and a height for its bump. `rgb` (linear) is its middle tone; `span` is (the pupil's edge,
    the iris's rim) as distances from the look axis in metres. Two layers of streaks (noise that changes round the
    axis and hardly along a radius), lighter toward the pupil, a dark ring round the rim, a thin dark line round the
    pupil and, where `lid_deg` is given, the upper lid's shade across the top."""
    rgb = np.asarray(rgb, float)
    (px, py, pz), (x, y, z) = _place(nk)
    rho = nk.math('SQRT', nk.add(nk.mul(px, px), nk.mul(pz, pz)))
    t = nk.math('DIVIDE', nk.sub(rho, span[0]), span[1] - span[0], clamp=True)      # 0 at the pupil, 1 at the rim
    around = nk.vnorm(nk.combine(px, 0.0, pz))
    streak = None
    for cells, along, weight in STREAKS:
        q = nk.vadd(nk.vmul(around, (cells,) * 3), nk.combine(0.0, nk.mul(t, along), 0.0))
        layer = nk.mul(nk.noise(q, 1.0, 3.0, 0.6), weight)
        streak = layer if streak is None else nk.add(streak, layer)
    col = nk.mixc(nk.smooth(streak, 0.32, 0.68), _rgba(rgb * DARK_STREAK), _rgba(np.minimum(rgb * 1.38, 1.0)))
    col = nk.mixc(nk.mul(nk.inv(nk.smooth(t, 0.04, 0.60)), 0.30), col, _rgba(np.minimum(rgb * 1.7 + 0.01, 1.0)))
    col = nk.mixc(nk.mul(nk.smooth(t, RING_BAND[0], RING_BAND[1]), RING_BAND[2]), col, _rgba(rgb * RING))
    col = nk.mixc(nk.mul(nk.inv(nk.smooth(t, 0.0, 0.09)), 0.85), col, _rgba(rgb * 0.08))
    return (col if lid_deg is None else _tint(nk, lid_shade(nk, y, z, lid_deg), col, _rgba(SHADE))), streak
