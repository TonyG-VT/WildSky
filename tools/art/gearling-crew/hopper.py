"""The hopper: Look C body 5 ("Jumps", the spring-legged hopper), midnight blue, built on the shared Gearling parts.

    blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 --python hopper.py -- OUT_DIR \
        [--lite] [--raw RAW_DIR] [--normal] [--no-pictures] [--flat]
        [--rig-only]               write OUT_DIR/preview-rig.json (nodes and rig data for the clip code) and stop
        [--preview POSES.json]     render the poses in POSES.json (from clips/pose_dump.mjs) and stop
        [--views hero,front,...]   views for a plain preview of the working body (no POSES)
        [--design CAMERA.json]     one picture from the fitted Look C camera (OUT_DIR/hopper-design.png) and stop
        [--other GLB CAMERA.json]  another built Gearling alone from its own design camera, in this studio and light
        [--beside GLB]             this body with another built Gearling standing beside it

What moves (each is a joint; Blender axes, metres, the front is -Y, its own left +X):
  core (the brass hub the legs hang from) > cowl (the shell's joint) > eye mounts, eyes, lids, clasps, hooks,
  and four legs, named fl, fr, rl, rr (front or rear, its own left or right). Each leg: thigh (the two brass links
  from the core's pivot out to the knee) > shin (the channel link and its sleeve) > foot (the steel rods that slide in
  the sleeve against the spring) > pad (the round footpad, kept level), a spring (squeezed along its length), and a
  stay (a barrel on the core and a rod on the knee that aim at each other).
"""
import json
import math
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from mathutils.geometry import tessellate_polygon  # noqa: E402

import crew_kit as CK  # noqa: E402
import crew_mats as CM  # noqa: E402
import crew_parts as CP  # noqa: E402
from crew_kit import MIRROR_X, R, S, T  # noqa: E402
import propkit as K  # noqa: E402
import paint_kit as PK  # noqa: E402

SLUG, GID = 'hopper', 'gearling.05'
PAINT = (0.20, 0.235, 0.30)        # midnight blue (sRGB), as Look C paints body 5's cover
IRIS = (0.50, 0.33, 0.16)          # its amber-brown iris
# The digger's paint and old-brass recipes (paint_kit.py; see digger.py for what each number does), with the paint
# darkening low down toward its own blue-black in place of the digger's warm brown.
LESSON_PAINT = dict(variation=0.2, var_scale=30.0, paint_rough=(0.46, 0.58), low_tint=(0.62, 0.64, 0.68, 1.0),
                    low_amount=0.7, dirt_amount=1.3, dirt_low=0.35,
                    metal=PK.srgb(68, 60, 52), metal_metallic=0.6, metal_rough=0.5, scratch_rough=0.5,
                    scratch_amount=0.6, dirt_small=1.7, flat_margin=0.06, chip_scale=40.0, wear=1.1,
                    chip_strength=2.4)
LESSON_LID = dict(dirt_amount=0.0, scratch_amount=0.2, wear=0.0, chip_strength=0.0,
                  variation=0.13, var_scale=120.0, paint_rough=(0.44, 0.60), grain=0.0, mottle=0.0, speck_amount=0.0)
LID_PALE = 0.14
LESSON_BRASS = dict(brass=PK.srgb(172, 148, 112), tarnish=PK.srgb(116, 106, 84), brass_rough=(0.48, 0.64),
                    tarnish_rough=0.72, edge_bright=0.18, edge_rough=0.42, crease_amount=0.25,
                    tarnish_amount=1.0, tarnish_base=0.62, tarnish_metallic=0.40, grime_metallic=0.30)

# Every size below is read from Look C's top panel at 1.040 mm a pixel (the digger as built against "2 . Digs" in
# the same panel), through the camera fitted to the four footpads (run/examples/hopper/camera.json).
# The cover (work shape): a bowler-hat dome, round-cornered in plan, its wall rolling into a round crown. Fitted to
# the picture's outline (run/examples/hopper/dome_fit.py: 1.5 px at worst, 0.6 px rms). One view cannot tell its
# width from its depth, so three more readings settle them: the clasp plate's place (the wall at the sides), the
# socket ring and the band round the foot (the middle, 6 mm behind the legs' axis) and the eyes' tubes (the front).
COWL_C = (0.0, 0.006, 0.265)       # the plan's middle, at the clasp plates' height
COWL_H = (0.101, 0.097, 0.047)     # half the width, half the depth, and from the centre down to the foot
COWL_SHAPE = dict(r_front=0.0545, r_back=0.0565, z0=0.222, z_top=0.3248, p=4.02, q=2.0, lean=0.0096,
                  side_k=1.05, lift=1.5)
# The painted band round the cover's foot: how far its top stands above the foot, how far it stands out. Look C's is
# a slim rolled lip (crop column 358: its pale top edge at 387.5 and its under edge at 394.7, so 0.2241 and 0.2166 m
# up; at the outline it stands 2 px outside the wall), with 10 mm of wall between it and the clasp plate.
BRIM = (0.006, 0.002)
# The eyes: each ball's centre at (+-EYE_X, EYE_Y, EYE_Z), where the picture's two openings and pupils solve; the
# bezel looks straight ahead and EYE_TILT up; the ball rests looking EYE_GAZE_UP above that and EYE_GAZE_IN toward
# the other eye. Look C draws this body's irises tucked under the upper lids, with white below them and at the outer
# corners only (the near eye down crop column 468: lid's edge 347, iris to 373, white to 378; the catchlight lies over
# the pupil's top), so the rest look is raised until the lid's edge covers the iris's top (iris_gap_deg below zero
# in the rig map; the game's lids then keep that cover as the eyes move). The picture's lids also slant 4 px lower at
# the outer corners; the kit's are level and stay so. The digger's rest look is 5 degrees below its bezel's line,
# which leaves a band of white under the lid here: the first check's "sad" read.
EYE_X, EYE_Y, EYE_Z = 0.0455, -0.08743, 0.25616
EYE_TILT = 8.0
EYE_GAZE_UP = 5.5
EYE_GAZE_IN = 2.5
# The kit's bezel eye at the size Look C draws on this body: the opening 42 mm across (32 px wide in the crop, seen
# 38.6 degrees round) in a slim collar 5 mm wide, the iris 0.62 of the opening and the pupil half the iris (the
# digger's proportions are 0.6 and a half), the lids resting at the same 12.8%, the lower lid's rim only just
# showing so that the ball fills its ring.
EYE_GEO = dict(screws=0, rest_cover=0.128, lower_open=-47.0, lower_share=0.30, r=0.0271, open_r=0.0212, out_r=0.0265,
               crest_above_lip=0.0024, crown_round=0.36, iris_deg=29.0, pupil_deg=15.5, iris_depth=0.0026)
# The clasp plates (the kit's, 70 mm). The cover's side is upright at a plate's foot and has rolled 18 mm in at its
# top, so each plate leans CLASP_LEAN with the wall (Look C's lean too) and its middle sits CLASP_IN inside the
# cover's own surface: the flat pad under it then meets the cover within 3 mm at its top and foot, as a pressed
# flat, instead of standing out as a brow over the plate. (At 13 degrees the pad's foot swelled 2 mm out through
# the band round the cover's foot; at 11.5 it stays 0.7 mm out at most, inside the band.)
CLASP_LEAN, CLASP_IN = 11.5, 0.0065
CLASP_PAD = (0.0362, 0.062)
DESIGN_SUN = (-12.0, 52.0, 35.0)   # the picture's light: degrees round from the camera toward the front, up, wide

# The four legs. Each lies in the upright plane through the body's axis and its footpad; (r, z) below is how far out
# from the axis and how high, read on the picture's two side legs (run/examples/hopper/legplane.py). The pads stand
# where the picture's four pads fit (camera.json, stance_m).
STANCE = (0.1685, 0.1518)          # the pads' centres: +-x, +-y
PAD_R, PAD_T = 0.0333, 0.008
LEG_R = math.hypot(*STANCE)
LUG = (0.0917, 0.1896)             # the strut's knuckle under the cover's rim
HIP = (0.0716, 0.1226)             # the thigh's pivot at the strut's foot
ELBOW = (0.1073, 0.0985)           # where the thigh's short and long links meet
KNEE = (0.1751, 0.1674)
ANKLE = (LEG_R, 0.027)             # the footpad's pivot
SHIN_LEN = 0.082                   # the shin's housing, from the knee toward the ankle
STUD = (0.1548, 0.1467)            # on the long link, 0.7 of the way up: the spring hangs under it
SPRING_TOP = (0.1606, 0.1382)      # the spring strut's upper pivot, under the long link's stud
SPRING_LOW = (0.1839, 0.0811)      # its collar on its rod
ROD_FOOT = (0.2022, 0.0367)        # that rod's pivot on the ankle bracket
SPRING_X = -0.0062                 # the spring strut stands this far across from the leg's middle plane (the
#                                    front leg shows 6 to 7 mm of its coil's turns beside the housing)
# The coil, read along and across the near side leg's strut in the picture: eight open turns of 3.4 mm wire, 21 px
# across, from 12 mm under the upper pivot (a stem and a two-ringed cap fill that) down to the collar; the backdrop
# shows between the turns beside a slim guide tube. (radius to the wire's middle, the wire's radius, turns, where
# the coil starts under the pivot)
SPRING_COIL = (0.0092, 0.0017, 8.0, 0.0122)
STAY_IN = (0.0835, 0.1345)         # the stay's barrel pivots on the strut, just above the hip
STAY_OUT = (0.1555, 0.1622)        # its rod's pivot on the long link's upper edge, beside the knee
LEGS = {'fl': (1.0, -1.0), 'fr': (-1.0, -1.0), 'rl': (1.0, 1.0), 'rr': (-1.0, 1.0)}
TRACE = {}


def leg_frame(key):
    """A leg's own frame in the world: x across the leg, y out from the body's axis, z up, the origin on the axis at
    the floor. A leg part is drawn as a side view in (y, z) = (r, z) and put in place with this."""
    sx, sy = LEGS[key]
    u = Vector((sx * STANCE[0], sy * STANCE[1], 0.0)).normalized()
    return CP.mat_from_frame((0.0, 0.0, 0.0), (u.y, -u.x, 0.0), tuple(u), (0.0, 0.0, 1.0))


def P3(rz, x=0.0):
    return Vector((x, rz[0], rz[1]))


def _frames(seconds):
    return round(seconds * 30) / 30.0


def clip_table():
    """The hopper's clips: lengths (whole frames at 30 a second) and what the game needs to play them."""
    return {}


def outline_along(pts, half, cap_segs=8):
    """A closed side-view outline round a polyline (y, z points) with half widths at each point and round ends."""
    P = [np.array(p, dtype=np.float64) for p in pts]
    n = len(P)
    left, right = [], []
    for i in range(n):
        if i == 0:
            d = P[1] - P[0]
        elif i == n - 1:
            d = P[-1] - P[-2]
        else:
            d1 = (P[i] - P[i - 1]) / np.linalg.norm(P[i] - P[i - 1])
            d2 = (P[i + 1] - P[i]) / np.linalg.norm(P[i + 1] - P[i])
            d = d1 + d2
        d = d / np.linalg.norm(d)
        nrm = np.array([-d[1], d[0]])
        k = 1.0
        if 0 < i < n - 1:
            d1 = (P[i] - P[i - 1]) / np.linalg.norm(P[i] - P[i - 1])
            k = 1.0 / max(0.5, float(np.dot(nrm, np.array([-d1[1], d1[0]]))))
        left.append(P[i] + nrm * half[i] * k)
        right.append(P[i] - nrm * half[i] * k)
    out = list(left)
    d = P[-1] - P[-2]
    a0 = math.atan2(d[1], d[0])
    for j in range(1, cap_segs):
        a = a0 + math.pi / 2 - math.pi * j / cap_segs
        out.append(P[-1] + half[-1] * np.array([math.cos(a), math.sin(a)]))
    out += right[::-1]
    d = P[1] - P[0]
    a0 = math.atan2(d[1], d[0]) + math.pi
    for j in range(1, cap_segs):
        a = a0 + math.pi / 2 - math.pi * j / cap_segs
        out.append(P[0] + half[0] * np.array([math.cos(a), math.sin(a)]))
    return [tuple(p) for p in out]


def pin(crew, name, at, r, half, mat='steel', segs=14, shift=0.0):
    """A pin or boss along X at a (y, z) point, its middle `shift` across from the leg's middle plane."""
    ob = CK.disc(name, r, -half, half, segs=segs, mat=crew.mat(mat), edge=min(r * 0.25, 0.0012))
    return CK.xform(ob, T(shift, at[0], at[1]) @ R('Y', 90.0))


def slot_loop(a, b, half, corner, n=5):
    """A slot's outline in a side view: from a to b down its middle, `half` wide each side, its four corners
    rounded by `corner` (as much as `half` gives it round ends). Counter-clockwise."""
    a = _v2(a)
    d, length = unit2(a, b)
    nrm = np.array([-d[1], d[0]])
    corner = min(corner, half, length / 2.0)
    pts = []
    for cx, cy, a0 in ((length - corner, corner - half, -90.0), (length - corner, half - corner, 0.0),
                       (corner, half - corner, 90.0), (corner, corner - half, 180.0)):
        for k in range(n + 1):
            t = math.radians(a0 + 90.0 * k / n)
            p = a + d * (cx + corner * math.cos(t)) + nrm * (cy + corner * math.sin(t))
            if not pts or float(np.linalg.norm(p - pts[-1])) > 1e-6:
                pts.append(p)
    if float(np.linalg.norm(pts[0] - pts[-1])) < 1e-6:
        pts.pop()
    return [tuple(float(v) for v in p) for p in pts]


def pressed_link(name, path, widths, half_thickness, material, cap_segs, slots=(), depth=0.0022, sides=(-1.0, 1.0)):
    """A pressed link: a flat bar (the side-view outline round `path`, `widths` wide each side of it, round ends)
    from -half_thickness to +half_thickness across, with `slots` (outlines from slot_loop) pressed `depth` into its
    broad faces on `sides`, each with its own floor and upright wall."""
    outline = outline_along(path, widths, cap_segs)
    if sum(a[0] * b[1] - a[1] * b[0] for a, b in zip(outline, outline[1:] + outline[:1])) < 0:
        outline.reverse()
    verts, faces, rims = [], [], {}

    def ring(loop, x):
        verts.extend((x, float(y), float(z)) for y, z in loop)
        return list(range(len(verts) - len(loop), len(verts)))

    for side in (-1.0, 1.0):
        x = side * half_thickness
        cut = list(slots) if side in sides else []
        loops = [ring(outline, x)] + [ring(s, x) for s in cut]
        rims[side] = loops[0]
        flat = [i for loop in loops for i in loop]
        for tri in tessellate_polygon([[Vector(verts[i][1:]) for i in loop] for loop in loops]):
            a, b, c = (verts[flat[k]] for k in tri)
            ccw = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]) > 0.0
            faces.append(tuple(flat[k] for k in (tri if ccw == (side > 0) else tri[::-1])))
        for s, top in zip(cut, loops[1:]):
            floor = ring(s, x - side * depth)
            for i in range(len(top)):
                j = (i + 1) % len(top)
                quad = (top[i], top[j], floor[j], floor[i])
                faces.append(quad if side > 0 else quad[::-1])
            faces.append(tuple(floor if side > 0 else floor[::-1]))
    left, right = rims[-1.0], rims[1.0]
    for i in range(len(left)):
        j = (i + 1) % len(left)
        faces.append((left[i], left[j], right[j], right[i]))
    return CK.bevel(K.mesh_obj(name, verts, faces, [material]), 0.0008, 1, 35.0)


def rod(name, p0, p1, r, mat, segs=10, x=0.0):
    """A round rod between two (r, z) points of a leg's side view."""
    return CK.sweep(name, [P3(p0, x), P3(p1, x)], r, segs=segs, mat=mat)


def _v2(p):
    return np.array(p, dtype=np.float64)


def unit2(a, b):
    """The direction from a to b in a side view, and how far."""
    d = _v2(b) - _v2(a)
    n = float(np.linalg.norm(d))
    return d / n, n


def plate(name, outline, x0, x1, mat, round_by=0.0006):
    """A flat plate: an (r, z) outline of a leg's side view, from x0 to x1 across."""
    ob = CK.extrude(name, outline, x0, x1, mat=mat, axis='X')
    return CK.bevel(ob, round_by, 1, 35.0) if round_by else ob


def hull(circles, n=12):
    """The outline stretched round some circles ((r, z) centre, radius), counter-clockwise."""
    pts = sorted({(round(c[0] + r * math.cos(2 * math.pi * i / n), 6), round(c[1] + r * math.sin(2 * math.pi * i / n), 6))
                  for c, r in circles for i in range(n)})
    def half(points):
        out = []
        for p in points:
            while len(out) >= 2 and ((out[-1][0] - out[-2][0]) * (p[1] - out[-2][1])
                                     - (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0])) <= 0:
                out.pop()
            out.append(p)
        return out[:-1]
    return half(pts) + half(pts[::-1])


def knuckle(crew, name, at, r, half, screw=0.0, mat='brass', turn=0.0, washer=0.0, boss=0.0, round_by=0.0,
            waist=None, washer_h=0.0009, screw_h=0.0016, nut=None):
    """A pivot's barrel along X at a (r, z) point. On each of its ends: `washer` is the radius of a raised ring
    (`washer_h` tall), `screw` of a slotted screw head (`screw_h` tall, the slot turned `turn` degrees), `boss` of
    a plain round stud. `nut` gives the +X end its own words in place of those (a through bolt: its head on one
    end, its nut on the other). `round_by` rounds the barrel's two rims by that much; `waist` = (half its length,
    its radius) turns the barrel's middle down to that radius (the link's eye between two cheeks)."""
    seg = crew.seg
    brass = crew.mat('brass')
    if round_by or waist:
        e = round_by or min(r * 0.25, 0.0012)
        prof = [(0.0, -half)] + CK.arc_pts(r - e, e - half, e, -90.0, 0.0, 4)
        if waist:
            prof += [(r, -waist[0] - 0.0004), (waist[1], -waist[0]), (waist[1], waist[0]), (r, waist[0] + 0.0004)]
        prof += CK.arc_pts(r - e, half - e, e, 0.0, 90.0, 4) + [(0.0, half)]
        parts = [CK.xform(CK.lathe(name, prof, segs=seg(28, 14), mat=crew.mat(mat)),
                          T(0.0, at[0], at[1]) @ R('Y', 90.0))]
    else:
        parts = [pin(crew, name, at, r, half, mat, segs=seg(20, 12))]

    def end(washer, washer_h, screw, screw_h, boss, turn):
        got, top = [], (washer_h if washer else 0.0) + screw_h
        if washer:
            got.append(CK.disc(name + '-washer', washer, -0.0004, washer_h, segs=seg(20, 12), mat=brass,
                               edge=min(0.0009, washer_h * 0.45)))
        if screw:
            got.append(CK.disc(name + '-screw', screw, 0.0, top, segs=seg(14, 8), mat=brass,
                               edge=min(0.0012, screw_h * 0.35)))
            got.append(CK.rbox(name + '-slot', (-screw * 0.9, -0.0007, top - 0.0006), (screw * 0.9, 0.0007, top + 0.00006),
                               mat=crew.mat('dark')))
        if boss:
            got.append(CK.disc(name + '-boss', boss, 0.0, top + 0.0006, segs=seg(14, 8), mat=brass, edge=0.0006))
        return got, turn

    both = dict(washer=washer, washer_h=washer_h, screw=screw, screw_h=screw_h, boss=boss, turn=turn)
    for side, words in ((-1.0, both), (1.0, dict(both, **nut) if nut else both)):
        got, turned = end(**words)
        if got:
            parts.append(CK.xform(CK.join(got, name + '-end'),
                                  T(side * half, at[0], at[1]) @ R('Y', 90.0 * side) @ R('Z', turned)))
    return CK.join(parts, name)


def leg_parts(crew):
    """The leg's parts as templates, each a side view in the leg's own frame (x across, y out from the body's axis,
    z up): the strut (fixed under the cover), the thigh (a short and a long pressed link in one piece), the shin (a
    forked housing the foot's rods slide in), the foot (twin rods and the ankle bracket), the pad, the spring strut
    (coil and rod) from the thigh down to the ankle bracket, and the stay (barrel and rod) from the strut to the
    knee. Returns what the clips need to know."""
    seg = crew.seg
    brass, steel, dark = (crew.mat(k) for k in ('brass', 'steel', 'dark'))
    coil_steel, guide = crew.mat('worn-steel'), crew.mat('antique-brass')
    cs = seg(8, 5)
    knee, ankle = _v2(KNEE), _v2(ANKLE)
    down, shin_len = unit2(KNEE, ANKLE)
    outward = np.array([-down[1], down[0]])

    def shin(s, o=0.0):
        """The point s down the shin's line from the knee and o to its outer side."""
        return tuple(knee + down * s + outward * o)

    def strap(name, a, b, half, x0, x1, mat=brass):
        return plate(name, outline_along([a, b], [half, half], cs), x0, x1, mat)

    def toward(a, b, d):
        """The point d metres from a toward b."""
        return tuple(_v2(a) + unit2(a, b)[0] * d)

    # the strut: hangs from the plate under the cover, carries the hip and the stay's inner pivot; a long slot is
    # pressed into its faces, as into every link's (Look C: round-ended slots about four tenths of a link's width)
    crew.template('strut', CK.join([
        pressed_link('hanger', [(0.079, 0.2105), LUG], [0.0085, 0.0085], 0.004, brass, cs),
        pressed_link('strut', [LUG, HIP], [0.0085, 0.0085], 0.0045, brass, cs,
                     slots=[slot_loop(toward(LUG, HIP, 0.0145), toward(LUG, HIP, 0.050), 0.0034, 0.0034)], depth=0.002),
        knuckle(crew, 'lug', LUG, 0.009, 0.0065, washer=0.0063, boss=0.003),
        pin(crew, 'stay-lug', STAY_IN, 0.0024, 0.0064, 'brass')], 'strut'))

    # the thigh: hip to elbow to knee. The short link has a squared window pressed in, the long one a round-ended
    # slot on its elbow half and, nearer the knee, the ringed stud that the spring hangs under; the stay's ear is on
    # its top edge. The knee's barrel is the hood the shin's fork closes round (round-rimmed, with the long link's
    # eye turned down between the two cheeks). Its bolt goes right through: a ring and a proud slotted head on the
    # -X end, a ring and a round nut on the +X end (Look C shows the head on the near side leg and beside the front
    # leg's hood, the nut on the far side leg).
    crew.template('thigh', CK.join([
        pressed_link('thigh-short', [HIP, ELBOW], [0.0095, 0.0095], 0.006, brass, cs,
                     slots=[slot_loop(toward(HIP, ELBOW, 0.013), toward(HIP, ELBOW, 0.028), 0.005, 0.0014)]),
        pressed_link('thigh-long', [ELBOW, KNEE], [0.0105, 0.0105], 0.006, brass, cs,
                     slots=[slot_loop(toward(ELBOW, KNEE, 0.0165), toward(ELBOW, KNEE, 0.057), 0.0038, 0.0038)]),
        knuckle(crew, 'hip', HIP, 0.0105, 0.0085, washer=0.0072, boss=0.0034),
        knuckle(crew, 'elbow', ELBOW, 0.0125, 0.008, screw=0.0056, turn=80.0, washer=0.0084),
        knuckle(crew, 'knee', KNEE, 0.0143, 0.0137, screw=0.0063, turn=90.0, washer=0.0104, washer_h=0.0015,
                screw_h=0.0034, round_by=0.003, waist=(0.0048, 0.0129),
                nut=dict(screw=0.0, boss=0.0052, washer=0.0093, screw_h=0.0014)),
        strap('spring-tab', STUD, SPRING_TOP, 0.0042, -0.0055, 0.0055),
        knuckle(crew, 'stud', STUD, 0.0058, 0.0071, boss=0.0031),
        pin(crew, 'spring-pin', SPRING_TOP, 0.0026, 0.0082, 'brass', shift=SPRING_X + 0.004),
        pin(crew, 'stay-ear', STAY_OUT, 0.0040, 0.0074, 'brass')], 'thigh'))

    # the shin: a housing. Two pressed cheeks forked round the thigh at the knee, a round-ended slot pressed into
    # each one's outer face; between them the sleeve that the foot's rods slide in. The housing is a little slimmer
    # than the hood is long (Look C's front leg: the hood 27 mm across, the housing under it 23 to 25). Its outer
    # face is one plain plate with an open window under the knee (dark inside the fork, 18 mm down from the knee's
    # middle), its inner face a plate lower down (the thigh swings in above it), and its end a slimmer sleeve that
    # the rods come out of.
    s1 = SHIN_LEN
    wide = lambda s: 0.0105 + (0.0082 - 0.0105) * s / s1
    def block(name, sa, sb, lo, hi, x, mat=brass, round_by=0.0006):
        return plate(name, [shin(sa, lo(sa)), shin(sb, lo(sb)), shin(sb, hi(sb)), shin(sa, hi(sa))], -x, x, mat,
                     round_by)
    crew.template('shin', CK.join(
        [CK.xform(pressed_link('shin-cheek', [KNEE, shin(s1)], [wide(0.0), wide(s1)], 0.0031, brass, cs,
                               slots=[slot_loop(shin(0.019), shin(0.063), 0.0038, 0.0038)], depth=0.0018,
                               sides=(sx,)), T(sx * 0.0093, 0.0, 0.0)) for sx in (-1.0, 1.0)] + [
        block('shin-sleeve', 0.037, s1 - 0.001, lambda s: 0.0012 - wide(s), lambda s: wide(s) - 0.0012, 0.0064),
        block('shin-face', 0.018, s1, lambda s: wide(s) - 0.0022, lambda s: wide(s) + 0.0002, 0.0123),
        block('shin-back', 0.044, s1, lambda s: -wide(s) - 0.0002, lambda s: 0.0022 - wide(s), 0.0123),
        block('shin-throat', 0.011, 0.037, lambda s: -0.0022, lambda s: -0.0010, 0.0064, dark, 0.0),
        block('shin-end', s1 - 0.002, s1 + 0.009, lambda s: -0.0063, lambda s: 0.0063, 0.0104, brass, 0.001),
        pin(crew, 'shin-screw', shin(0.0755), 0.0021, 0.0132, 'brass', segs=seg(10, 6))], 'shin'))

    # the foot: twin rods sliding in the sleeve, their yoke, and the three-cornered bracket down to the pad's pivot
    # with the spring rod's pivot on its inner corner
    rod_top, rod_end = 0.070, shin_len - 0.014
    crew.template('foot', CK.join(
        [rod('foot-rod', shin(rod_top), shin(rod_end), 0.0042, steel, segs=seg(12, 8), x=sx * 0.00525)
         for sx in (-1.0, 1.0)] + [
        plate('foot-yoke', [shin(rod_end - 0.006, -0.0062), shin(rod_end + 0.004, -0.0062),
                            shin(rod_end + 0.004, 0.0062), shin(rod_end - 0.006, 0.0062)], -0.0105, 0.0105, brass,
              0.001),
        plate('ankle-bracket', hull([(shin(rod_end), 0.0064), (ROD_FOOT, 0.0052), (ANKLE, 0.0076)]), -0.0078,
              0.0078, brass, 0.0008),
        pin(crew, 'spring-rod-pin', ROD_FOOT, 0.0027, 0.0105, 'steel', segs=seg(10, 6), shift=-0.002)], 'foot'))

    # the pad: a round brass shoe, its clevis round the ankle bracket, five small holes round it
    ears = [plate('pad-ear', hull([(ANKLE, 0.0078), ((LEG_R - 0.0105, PAD_T + 0.001), 0.0015),
                                   ((LEG_R + 0.0105, PAD_T + 0.001), 0.0015)]), sx * 0.0095, sx * 0.0135, brass)
            for sx in (-1.0, 1.0)]
    holes = [CK.xform(CK.disc('pad-hole', 0.0021, PAD_T - 0.0005, PAD_T + 0.00015, segs=seg(10, 6), mat=dark),
                      T(0.0258 * math.sin(math.radians(a)), LEG_R + 0.0258 * math.cos(math.radians(a)), 0.0))
             for a in (36.0, 108.0, 180.0, 252.0, 324.0)]
    crew.template('pad', CK.join([
        CK.xform(CK.disc('pad', PAD_R, 0.0, PAD_T, segs=seg(32, 18), mat=brass, edge=0.0015), T(0.0, LEG_R, 0.0)),
        CK.xform(CK.disc('pad-boss', 0.0165, PAD_T - 0.0005, PAD_T + 0.002, segs=seg(24, 14), mat=brass, edge=0.0008),
                 T(0.0, LEG_R, 0.0)),
        knuckle(crew, 'ankle-pin', ANKLE, 0.0036, 0.0142, screw=0.0, mat='steel')] + ears + holes, 'pad'))

    # the spring strut: the coil with its cap (they squeeze along the strut), the rod with its collar
    along, strut_len = unit2(SPRING_TOP, ROD_FOOT)
    coil_len = unit2(SPRING_TOP, SPRING_LOW)[1]
    cr, cw, turns, coil_top = SPRING_COIL
    frame = CP.mat_from_frame(tuple(P3(SPRING_TOP, SPRING_X)), (1.0, 0.0, 0.0),
                              tuple(np.cross((0.0, along[0], along[1]), (1.0, 0.0, 0.0))), (0.0, along[0], along[1]))
    crew.template('spring', CK.xform(CK.join([
        CK.sweep('spring', CK.helix_pts(cr, coil_top, coil_len, turns, per_turn=seg(16, 9)), cw, segs=seg(8, 5),
                 mat=coil_steel),
        CK.disc('spring-neck', 0.0029, -0.0005, 0.0066, segs=seg(12, 8), mat=brass),
        CK.disc('spring-cap', cr + cw + 0.0008, 0.0060, 0.0086, segs=seg(18, 10), mat=brass, edge=0.0008),
        CK.disc('spring-cap-neck', cr - 0.0012, 0.0084, 0.0102, segs=seg(18, 10), mat=brass),
        CK.disc('spring-seat', cr + cw + 0.0003, 0.0100, coil_top + 0.0004, segs=seg(18, 10), mat=brass, edge=0.0006),
        CK.disc('spring-guide', 0.0052, coil_top - 0.0005, coil_len - 0.0005, segs=seg(12, 8), mat=guide)],
        'spring'), frame))
    crew.template('spring-rod', CK.xform(CK.join([
        CK.disc('spring-rod', 0.0042, coil_len - 0.020, strut_len, segs=seg(12, 8), mat=steel),
        CK.disc('spring-collar', cr + cw + 0.0006, coil_len, coil_len + 0.0045, segs=seg(18, 10), mat=brass,
                edge=0.0008),
        CK.disc('spring-collar-neck', 0.0056, coil_len + 0.004, coil_len + 0.011, segs=seg(12, 8), mat=brass,
                edge=0.0006)], 'spring-rod'), frame))

    # the stay: a brass barrel with a squared clevis on the strut, and its thin rod with a brass end on the long link
    out, stay_len = unit2(STAY_IN, STAY_OUT)
    at = lambda t: tuple(_v2(STAY_IN) + out * stay_len * t)
    crew.template('stay-barrel', CK.join([
        rod('stay-barrel', at(0.07), at(0.50), 0.0043, brass, segs=seg(12, 8)),
        rod('stay-gland', at(0.44), at(0.505), 0.0052, brass, segs=seg(12, 8)),
        plate('stay-clevis', slot_loop(at(-0.07), at(0.085), 0.0054, 0.0012, n=2), -0.0052, 0.0052, brass),
        pin(crew, 'stay-clevis-pin', STAY_IN, 0.0022, 0.0060, 'brass', segs=seg(10, 6))], 'stay-barrel'))
    crew.template('stay-rod', CK.join([
        rod('stay-rod', at(0.25), at(0.9), 0.002, steel, segs=seg(8, 6)),
        rod('stay-rod-end', at(0.80), STAY_OUT, 0.0036, brass, segs=seg(10, 6))], 'stay-rod'))
    return {'spring_rest_m': round(strut_len, 6), 'coil_rest_m': round(coil_len, 6),
            'coil_shortest_m': round(turns * 2.0 * cw + coil_top, 6),
            'spring_along': [round(float(v), 6) for v in (0.0, along[0], along[1])],
            'foot_slide': [round(float(v), 6) for v in (0.0, down[0], down[1])],
            'foot_slide_room_m': [round(rod_top - 0.039, 6), round(s1 - rod_top, 6)],
            'stay_rest_m': round(stay_len, 6)}


def plan_gauge(x, y, hx, hy, rf, rb):
    """1 on the cover's plan outline (a rectangle hx by hy with round corners: rf in front, rb behind) and in
    proportion inside it."""
    ax, ay = np.abs(x), np.abs(y)
    r = np.where(y < 0, rf, rb)
    cx, cy = hx - r, hy - r
    a, b, c = ax * ax + ay * ay, ax * cx + ay * cy, cx * cx + cy * cy - r * r
    corner = a / np.maximum(b + np.sqrt(np.maximum(b * b - a * c, 0.0)), 1e-12)
    return np.where(ay * hx <= cy * ax, ax / hx, np.where(ax * hy <= cx * ay, ay / hy, corner))


class Dome(CP.Loaf):
    """The hopper's cover as a warp: a bowler-hat dome.

    The plan (half sizes h[0] by h[1] about the centre c, corner radii r_front and r_back) stands as a wall from
    the foot (h[2] under c) and shrinks toward its own middle, in proportion, by G(u) = (1 - u^p)^(1/q) as u runs
    from z0 to z_top: a shoulder that rolls into a round crown with no crease (an inward offset of the plan would
    leave one along each diagonal). `lean` moves the plan's middle back by up to that much half way in: the front
    shoulder slopes more than the back one, as the picture's does.

    The block's faces are spread up the cover their own way (as the digger's cowl spreads its own), so the flat
    pads under the clasp plates meet a cover that matches them:
    side_k   z' = d + k d (1 - d^2)^2: the middle band of each side lands (1 + k) times as tall
    lift     above the middle the rays climb up to `lift` times as fast: the block's top edge lands up on the crown
             and its side faces take the whole shoulder
    """

    def __init__(self, c, h, r_front, r_back, z0, z_top, p, q, lean=0.0, side_k=0.0, lift=1.0):
        super().__init__(c, h, r_front, 0.0, 0.0)
        self.r_front, self.r_back, self.z0, self.z_top, self.p, self.q = r_front, r_back, z0, z_top, p, q
        self.lean, self.side_k, self.lift = lean, side_k, lift

    def shrink(self, z):
        """G at the world height z: the plan's size there (1 on the wall, 0 at the crown's top)."""
        u = np.clip((np.asarray(z, dtype=np.float64) - self.z0) / (self.z_top - self.z0), 0.0, 1.0)
        return np.maximum(0.0, 1.0 - u ** self.p) ** (1.0 / self.q)

    def middle_y(self, z):
        """The plan's middle (world y) at the world height z."""
        g = self.shrink(z)
        return self.c[1] + self.lean * 4.0 * g * (1.0 - g)

    def sdf(self, p):
        """Negative inside the cover, positive outside (not a true distance; the rays only need its sign)."""
        p = np.asarray(p, dtype=np.float64)
        x, y, z = p[..., 0] - self.c[0], p[..., 1] - self.middle_y(p[..., 2]), p[..., 2]
        hx, hy, hz = self.h
        side = (plan_gauge(x, y, hx, hy, self.r_front, self.r_back) - self.shrink(z)) * hx
        return np.maximum.reduce((side, z - self.z_top, self.c[2] - hz - z))

    def __call__(self, q):
        d = (np.asarray(q, dtype=np.float64) - CP.CB) / CP.F
        dz = np.clip(d[..., 2], -1.0, 1.0)
        z = d[..., 2] + self.side_k * dz * (1.0 - dz ** 2) ** 2
        z = z * (1.0 + (self.lift - 1.0) * np.clip(z, 0.0, 1.0))
        dirn = CP.unit(np.stack([d[..., 0] * self.h[0], d[..., 1] * self.h[1], z * self.h[2]], axis=-1))
        lo = np.zeros(dirn.shape[:-1])
        hi = np.full(dirn.shape[:-1], float(np.linalg.norm(self.h)) * 2.2 + 0.05)
        for _ in range(48):
            mid = (lo + hi) / 2
            inside = self.sdf(self.c + dirn * mid[..., None]) < 0
            lo = np.where(inside, mid, lo)
            hi = np.where(inside, hi, mid)
        return self.c + dirn * ((lo + hi) / 2)[..., None]


def cowl_warp(**over):
    """The cover's work shape (the skin's warp); `over` changes its settings, for checks."""
    kw = dict(COWL_SHAPE)
    kw.update(over)
    return Dome(COWL_C, COWL_H, **kw)


def eye_frames(warp, geo):
    """Each bezel eye's place and axes on the cover (for the Skin's place and axes): z out of the eye (straight
    ahead, tilted EYE_TILT up), y up, x to the Gearling's left; its painted-face centre where the ball's centre
    comes to (+-EYE_X, EYE_Y, EYE_Z). Also how far each face centre stands in front of the cover (the tube the eye
    sits on)."""
    t = math.radians(EYE_TILT)
    x, y, z = (1.0, 0.0, 0.0), (0.0, math.sin(t), math.cos(t)), (0.0, -math.cos(t), math.sin(t))
    places, axes, proud = {}, {}, {}
    for side, sx in (('L', 1.0), ('R', -1.0)):
        ball = np.array([sx * EYE_X, EYE_Y, EYE_Z])
        o = ball + np.array(z) * geo['h_face']
        lo, hi = 0.0, 0.2                    # back along the eye's own axis to the cover
        for _ in range(60):
            mid = (lo + hi) / 2
            if warp.sdf(o - np.array(z) * mid) > 0:
                lo = mid
            else:
                hi = mid
        places['eye.' + side], axes['eye.' + side], proud[side] = tuple(o), (x, y, z), (lo + hi) / 2
    return places, axes, proud


def turn_eyes_in(crew, eyes, deg):
    """Rest each eye turned `deg` in toward the other about its own up line, as Look C draws them (the two rest
    looks then meet about a metre ahead). The kit's eyes rest side by side: this turns the ball's copies on each
    eye joint and the rig map's forward line, which is the pose the game itself makes for a point that near."""
    for side, sx in (('L', 1.0), ('R', -1.0)):
        own = [inst for inst in crew.instances + crew.glass if inst.joint == 'eye.' + side]
        at, up = own[0].matrix.translation.copy(), own[0].matrix.col[2].xyz.normalized()
        turn = Matrix.Translation(at) @ Matrix.Rotation(math.radians(-sx * deg), 4, up) @ Matrix.Translation(-at)
        for inst in own:
            inst.matrix = turn @ inst.matrix
        eyes[side]['forward'] = CK.gltf_vec(-own[0].matrix.col[1].xyz)
        eyes[side]['gaze_in_deg'] = deg


def clasp_frames(warp):
    """Each clasp plate's place and axes on the cover's side (for the Skin's place and axes): x along the side
    (toward the back on the left plate, as the block's own face runs), y up the plate, z out of it."""
    t = math.radians(CLASP_LEAN)
    places, axes = {}, {}
    for side, sx in (('L', 1.0), ('R', -1.0)):
        lo, hi = 0.0, 0.2                    # out from the cover's middle to its surface
        for _ in range(60):
            mid = (lo + hi) / 2
            if warp.sdf(np.array([sx * mid, COWL_C[1], COWL_C[2]])) < 0:
                lo = mid
            else:
                hi = mid
        z = np.array([sx * math.cos(t), 0.0, math.sin(t)])
        places['clasp.' + side] = tuple(np.array([sx * lo, COWL_C[1], COWL_C[2]]) - z * CLASP_IN)
        axes['clasp.' + side] = ((0.0, sx, 0.0), (-sx * math.sin(t), 0.0, math.cos(t)), tuple(z))
    return places, axes


def round_rect(x0, y0, x1, y1, r_low, r_top, n=5):
    """A rectangle's outline, counter-clockwise from its lower left corner's start, with round corners (r_low on
    the two lower ones, r_top on the upper): the same count of points whatever the radii."""
    pts = []
    for cx, cy, r, a0 in ((x0, y0, r_low, 180.0), (x1, y0, r_low, 270.0), (x1, y1, r_top, 0.0), (x0, y1, r_top, 90.0)):
        mx, my = cx + (r if cx == x0 else -r), cy + (r if cy == y0 else -r)
        for k in range(n + 1):
            a = math.radians(a0 + 90.0 * k / n)
            pts.append((mx + r * math.cos(a), my + r * math.sin(a)))
    return pts


def hasp_parts(crew, skin, clasp):
    """Look C's clasp on this body's plates, round the kit's own hook and keeper (which stay as they are, so
    blocks clasp as the digger's do): a squared frame fixed to the plate round the hook, as tall as the hook and
    low where the hook crosses its foot, and on the hook a raised latch and a round finger tab at its end. The
    hook then reads as the latch down the frame's middle. All of it stays inside the plate's recess."""
    brass = crew.mat('brass')
    ha, hb, sink = CP.CLASP['hook_a'], CP.CLASP['hinge_b'], CP.CLASP['sink']
    x0, x1, y0, y1, bar = ha - 0.0135, ha + 0.0135, -0.0175, hb + 0.0056, 0.0024
    z0, z1, z_low = 0.0004, 0.0035, 0.0015
    outer = round_rect(x0, y0, x1, y1, 0.0042, 0.0014)
    inner = round_rect(x0 + bar, y0 + bar, x1 - bar, y1 - bar, 0.0018, 0.0004)
    # the foot's middle (first corner's end to second corner's start) gets four more points: the step down
    n = len(outer) // 4
    cut = [ha - 0.0082, ha - 0.0068, ha + 0.0068, ha + 0.0082]
    outer = outer[:n] + [(x, y0) for x in cut] + outer[n:]
    inner = inner[:n] + [(x, y0 + bar) for x in cut] + inner[n:]
    m = len(outer)
    low = lambda q: z_low if (n + 1 <= q <= n + 2) else z1
    verts = ([(x, y, z0) for x, y in outer] + [(x, y, low(q)) for q, (x, y) in enumerate(outer)]
             + [(x, y, z0) for x, y in inner] + [(x, y, low(q)) for q, (x, y) in enumerate(inner)])
    faces = []
    for i in range(m):
        j = (i + 1) % m
        faces += [(i, j, m + j, m + i), (2 * m + j, 2 * m + i, 3 * m + i, 3 * m + j),
                  (m + i, m + j, 3 * m + j, 3 * m + i), (j, i, 2 * m + i, 2 * m + j)]
    frame = CK.xform(K.mesh_obj('hasp-frame', verts, faces, [brass]), T(0.0, 0.0, -sink))
    crew.template('hasp-frame', frame, importance=2.0)
    latch = CK.rbox('hasp-latch', (ha - 0.0042, -0.0065, 0.0040), (ha + 0.0042, 0.0025, 0.0056), r=0.0008, segs=1,
                    mat=brass)
    tab = CK.xform(CK.disc('hasp-tab', 0.0037, 0.0042, 0.0060, segs=crew.seg(16, 10), mat=brass, edge=0.0006),
                   T(ha, -0.0262, 0.0))
    crew.template('hasp-tab', CK.xform(CK.join([latch, tab], 'hasp-tab'), T(0.0, 0.0, -sink)), importance=2.0)
    for side in ('L', 'R'):
        M = skin.frame('clasp.' + side)
        crew.place('hasp-frame', clasp['mounts'][side], M, name='hasp-frame-' + side.lower())
        crew.place('hasp-tab', clasp['hooks'][side], M, name='hasp-tab-' + side.lower())


def build(lite=False, tex=None):
    atlas_size = 1024 if lite and tex is None else tex
    crew = CK.Crew(SLUG, GID, skill='jumps', colour='midnight blue', paint_rgb=PAINT, eye_rgb=IRIS, lite=lite,
                   tex=atlas_size, seed=5)
    # the lids are brass, as Look C draws this body's (the same old brass as the collars round the eyes)
    crew.mats.alias.update(paint='lesson-paint', lid='lesson-brass', steel='scoured-steel', gunmetal='dark-iron',
                           brass='lesson-brass')
    crew.mats.height_z = (COWL_C[2] - COWL_H[2], COWL_SHAPE['z_top'])            # darker low down on the cover
    crew.mats.lesson.update({'lesson-paint': LESSON_PAINT, 'lesson-brass': LESSON_BRASS})
    eye_g = CP.bezel_geometry(EYE_GEO)
    crew.mats.eye_deg = (eye_g['iris_deg'], eye_g['pupil_deg'])     # before anything makes the eye material
    crew.shell_joints = ['cowl']
    crew.extras = {'gearling': 5, 'look': 'Look C body 5, the spring-legged hopper', 'skill': 'jumps',
                   'colour': 'midnight blue', 'made_by': 'tools/art/gearling-crew/hopper.py'}
    seg = crew.seg
    paint, brass, steel, gun, rubber, dark = (crew.mat(k) for k in ('paint', 'brass', 'steel', 'gunmetal', 'rubber',
                                                                   'dark'))
    frames = {k: leg_frame(k) for k in LEGS}

    # ------------------------------------------------------------------ joints
    crew.joint('core', None, (0.0, 0.0, 0.12), extras={'what': 'the brass hub under the cover: the legs hang from it'})
    crew.joint('cowl', 'core', COWL_C, extras={'what': 'the cover (shell) and everything on it'})
    for k, m in frames.items():
        across = tuple(round(v, 6) for v in (m @ Vector((1.0, 0.0, 0.0, 0.0)))[:3])
        crew.joint('thigh.' + k, 'core', m @ P3(HIP), extras={'what': 'thigh links', 'turns_about': across})
        crew.joint('shin.' + k, 'thigh.' + k, m @ P3(KNEE), extras={'what': 'shin', 'turns_about': across})
        crew.joint('foot.' + k, 'shin.' + k, m @ P3(ANKLE), extras={'what': 'foot rods: slide in the shin\'s sleeve'})
        crew.joint('pad.' + k, 'foot.' + k, m @ P3(ANKLE), extras={'what': 'footpad: stays level',
                                                                  'turns_about': across})
        # The spring strut squeezes along its own leaning line. A joint scales along its own axes only and has no
        # turn at rest, so two joints do it: `spring` is keyed with (the aim) x (the turn that lays z along the
        # strut) and the squeeze as its z scale; `coil`, its child at the same pivot, is keyed with that turn undone.
        crew.joint('spring.' + k, 'thigh.' + k, m @ P3(SPRING_TOP, SPRING_X),
                   extras={'what': 'spring strut: aims at its rod\'s pivot; squeezed along z after the turn in legs.spring_along'})
        crew.joint('spring.%s.coil' % k, 'spring.' + k, m @ P3(SPRING_TOP, SPRING_X),
                   extras={'what': 'the coil and its cap: always keyed with the turn in legs.spring_along undone'})
        crew.joint('spring.%s.rod' % k, 'foot.' + k, m @ P3(ROD_FOOT, SPRING_X),
                   extras={'what': 'the spring strut\'s rod and collar: aims at the strut\'s upper pivot'})
        crew.joint('stay.%s.barrel' % k, 'core', m @ P3(STAY_IN), extras={'what': 'stay barrel: aims at its rod'})
        crew.joint('stay.%s.rod' % k, 'thigh.' + k, m @ P3(STAY_OUT), extras={'what': 'stay rod: aims at its barrel'})

    # ------------------------------------------------------------------ the cover: the shared skin, warped
    warp = cowl_warp()
    eye_places, eye_axes, eye_proud = eye_frames(warp, eye_g)
    clasp_places, clasp_axes = clasp_frames(warp)
    skin = CP.Skin(crew, warp, place=dict(eye_places, **clasp_places), axes=dict(eye_axes, **clasp_axes),
                   cap_hide=(COWL_C, 0.2), work_grooves=[])
    CP.bezel_fit(skin, EYE_GEO)
    for side in ('L', 'R'):
        skin.fit['clasp.' + side].pad0, skin.fit['clasp.' + side].pad1 = CLASP_PAD
    skin.build()
    # The kit's skin rivets are painted over here, as Look C's are on this cover.
    rivets = crew.templates['rivets'].obj.data
    for i in range(len(rivets.materials)):
        rivets.materials[i] = crew.mat('paint')
    eyes = CP.add_bezel_eyes(crew, skin, 'cowl', EYE_GEO, gaze_up=EYE_GAZE_UP)
    turn_eyes_in(crew, eyes, EYE_GAZE_IN)
    clasp = CP.add_clasps(crew, skin, 'cowl')
    hasp_parts(crew, skin, clasp)

    # ------------------------------------------------------------------ the core (blocked in)
    foot_z = COWL_C[2] - COWL_H[2]
    core = CK.lathe('core', [(0.0, 0.098), (0.030, 0.098), (0.034, 0.112), (0.070, 0.116), (0.070, 0.126),
                             (0.036, 0.130), (0.048, 0.135), (0.048, 0.143), (0.030, 0.147), (0.030, 0.196),
                             (0.050, 0.204), (0.084, foot_z - 0.008), (0.084, foot_z + 0.001), (0.0, foot_z + 0.001)],
                    segs=seg(40, 24), mat=brass)
    crew.part('core', core, 'core')
    # the painted band round the cover's foot (blocked in)
    e = BRIM[1]
    hx, hy = COWL_H[0] + e, COWL_H[1] + e
    plan = []
    for sx, sy, a0 in ((1.0, 1.0, 0.0), (-1.0, 1.0, 90.0), (-1.0, -1.0, 180.0), (1.0, -1.0, 270.0)):
        rc = (COWL_SHAPE['r_front'] if sy < 0 else COWL_SHAPE['r_back']) + e
        plan += CK.arc_pts(sx * (hx - rc), COWL_C[1] + sy * (hy - rc), rc, a0, a0 + 90.0, seg(12, 7))[:-1]
    brim = CK.bevel(CK.extrude('brim', plan, foot_z - 0.002, foot_z + BRIM[0], mat=paint), 0.0008, 2)
    crew.part('brim', brim, 'cowl')

    # ------------------------------------------------------------------ the four legs
    leg_data = leg_parts(crew)
    for k, m in frames.items():
        crew.place('strut', 'core', m, name='strut-' + k)
        crew.place('thigh', 'thigh.' + k, m, name='thigh-' + k)
        crew.place('shin', 'shin.' + k, m, name='shin-' + k)
        crew.place('foot', 'foot.' + k, m, name='foot-' + k)
        crew.place('pad', 'pad.' + k, m, name='pad-' + k)
        crew.place('spring', 'spring.%s.coil' % k, m, name='spring-' + k)
        crew.place('spring-rod', 'spring.%s.rod' % k, m, name='spring-rod-' + k)
        crew.place('stay-barrel', 'stay.%s.barrel' % k, m, name='stay-barrel-' + k)
        crew.place('stay-rod', 'stay.%s.rod' % k, m, name='stay-rod-' + k)

    # ------------------------------------------------------------------ markers, collision, rig data
    top_z = float(skin.wrk[:, 2].max())
    crew.marker('carry-spot', 'cowl', (0.0, COWL_C[1], top_z), 'where a carried thing sits, on the top socket',
                out=(0.0, 0.0, 1.0))
    crew.marker('chirp', 'cowl', (0.0, COWL_C[1] - COWL_H[1], COWL_C[2] - 0.03), 'where its voice comes from')
    reach = (STANCE[0] + PAD_R, STANCE[1] + PAD_R)
    crew.collision((-reach[0], -reach[1], 0.0), (reach[0], reach[1], top_z))
    mounts = CP.fold_mounts(crew, skin, 'cowl')
    crew.data.update({
        'note': ('Look C body 5, the spring-legged hopper (jumps), midnight blue. Built on the shared Gearling parts '
                 '(tools/art/gearling-crew/crew_parts.py): the cover is the 20 cm block\'s own skin warped.'),
        'eyes': eyes,
        'clasp': clasp,
        'fold': {'mounts': mounts,
                 'block_box_m': {'note': 'the folded block as drawn: the cube to its caps, the bezel eyes proud of the front',
                                 'min': [-0.1, 0.0, -0.1], 'max': [0.1, 0.2, 0.1118]},
                 'sockets': {'top': [0.0, 0.2, 0.0], 'bottom': [0.0, 0.0, 0.0]}},
        'wet_eye': {'glint_up_deg': EYE_GAZE_UP + 12.0},       # the catchlight keeps its place over the pupil
        'legs': dict(leg_data, each={k: {
            'thigh': 'thigh.' + k, 'shin': 'shin.' + k, 'foot': 'foot.' + k, 'pad': 'pad.' + k,
            'spring': 'spring.' + k, 'coil': 'spring.%s.coil' % k, 'spring_rod': 'spring.%s.rod' % k,
            'stay_barrel': 'stay.%s.barrel' % k, 'stay_rod': 'stay.%s.rod' % k,
            'across': [round(float(v), 6) for v in (frames[k] @ Vector((1.0, 0.0, 0.0, 0.0)))[:3]],
            'out': [round(float(v), 6) for v in (frames[k] @ Vector((0.0, 1.0, 0.0, 0.0)))[:3]]} for k in LEGS}),
        'cylinders': ([{'barrel': 'stay.%s.barrel' % k, 'rod': 'stay.%s.rod' % k} for k in LEGS]
                      + [{'barrel': 'spring.' + k, 'rod': 'spring.%s.rod' % k} for k in LEGS]),
        'clips': clip_table(),
        'look': {'reference': 'reference.png', 'game_camera': None},
    })
    crew.skin = skin
    return crew


def preview_rig(crew, path):
    """The joints and rig data the clip code needs, without the finish (for preview poses)."""
    nodes = [{'name': crew.gid, 'parent': None, 'translation': [0, 0, 0]}]
    for name, j in crew.joints.items():
        nodes.append({'name': name, 'parent': j.parent or crew.gid, 'translation': crew.rest_local(name)})
    nodes.append({'name': crew.slug + '-shell', 'parent': crew.gid, 'translation': [0, 0, 0]})
    extra = dict(crew.data)
    extra.update({'root': crew.gid, 'slug': crew.slug, 'morphs': {'block': {'mesh': crew.slug + '-shell', 'index': 0}},
                  'meshes': {'body': crew.slug + '-body', 'shell': crew.slug + '-shell'}})
    with open(path, 'w') as f:
        json.dump({'nodes': nodes, 'extra': extra}, f, indent=1)


def use_gpu(sc):
    """Cycles on the Mac's GPU (Metal) when it is there; the CPU otherwise."""
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        n = 0
        for d in prefs.devices:
            d.use = d.type == 'METAL'
            n += d.use
        if n:
            sc.cycles.device = 'GPU'
            return True
    except Exception as ex:  # noqa: BLE001
        print('GPU not used:', ex)
    return False


def render_shots(crew, out_dir, poses_path):
    """Render posed shots with a fixed camera per shot: {size, samples, shots: [{file, pose, view, target, radius}]}.
    view is a name from crew_kit.VIEWS or a direction; target and radius fix the framing (metres, Blender)."""
    with open(poses_path) as f:
        P = json.load(f)
    size = tuple(P.get('size', (1280, 960)))
    for shot in P['shots']:
        crew.stage(shot.get('pose'), shot.get('block', 0.0))
        sc = crew._studio(int(P.get('samples', 48)), size)
        use_gpu(sc)
        v = shot.get('view', 'hero')
        d = CK.VIEWS[v] if isinstance(v, str) else v
        if shot.get('target') is None:
            lo, hi = CK.bounds(crew._staged)
            target, radius = (lo + hi) / 2, (hi - lo).length / 2
        else:
            target, radius = Vector(shot['target']), float(shot['radius'])
        crew._floor.hide_render = d[2] < 0
        crew._aim(d, target, radius, size)
        p = os.path.join(out_dir, shot['file'])
        os.makedirs(os.path.dirname(os.path.abspath(p)), exist_ok=True)
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        print('shot', p)


def design_light(crew, d):
    """The picture's own light, in place of the studio's: the sun turned DESIGN_SUN round from the camera."""
    turn, up, wide = DESIGN_SUN
    h = Matrix.Rotation(math.radians(turn), 3, 'Z') @ Vector((d.x, d.y, 0.0)).normalized()
    s = h * math.cos(math.radians(up)) + Vector((0.0, 0.0, math.sin(math.radians(up))))
    crew._sun.matrix_world = Matrix.LocRotScale(Vector((0, 0, 3)), s.to_track_quat('Z', 'Y'), None)
    studio_wide, crew._sun.data.angle = crew._sun.data.angle, math.radians(wide)
    return studio_wide


def close_ups(sc, size, path, windows):
    """Close-ups of the shot that was just taken: each window (x0, y0, x1, y1 in the picture's pixels, then how
    many times bigger) is rendered alone at that scale from the same camera, to PATH's name with -closeN added."""
    keep = (sc.render.resolution_x, sc.render.resolution_y)
    for n, (x0, y0, x1, y1, times) in enumerate(windows, 1):
        sc.render.resolution_x, sc.render.resolution_y = int(round(size[0] * times)), int(round(size[1] * times))
        sc.render.use_border, sc.render.use_crop_to_border = True, True
        sc.render.border_min_x, sc.render.border_max_x = x0 / size[0], x1 / size[0]
        sc.render.border_min_y, sc.render.border_max_y = 1.0 - y1 / size[1], 1.0 - y0 / size[1]
        sc.render.filepath = '%s-close%d.png' % (os.path.splitext(path)[0], n)
        bpy.ops.render.render(write_still=True)
        print('close-up', sc.render.filepath)
    sc.render.use_border, sc.render.use_crop_to_border = False, False
    sc.render.resolution_x, sc.render.resolution_y = keep


def design_shot(crew, camera_json, path, samples=40, windows=()):
    """One picture from a fitted design camera (a CAMERA.json with run/calibrate_camera.py's keys), at the picture's
    size, and close-ups of it (see close_ups)."""
    with open(camera_json) as f:
        cam = json.load(f)
    size = (cam['width'], cam['height'])
    crew.stage()
    sc = crew._studio(samples, size)
    use_gpu(sc)
    d = Vector(cam['position']) - Vector(cam['target'])
    crew._aim(d, Vector(cam['target']), 0.4, size)
    studio_wide = design_light(crew, d)
    crew._cam.matrix_world = Matrix(cam['cam_to_world'])
    crew._cam.data.sensor_width = cam['sensor_width_mm']
    crew._cam.data.lens = cam['lens_mm']
    crew._floor.hide_render = False
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('design shot', path)
    close_ups(sc, size, path, windows)
    crew._sun.data.angle = studio_wide


def load_glb(glb, at=(0.0, 0.0, 0.0)):
    """Another built Gearling (its game file), standing still at a place on the floor."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb)
    new = [o for o in bpy.data.objects if o not in before]
    for o in new:
        o.animation_data_clear()
        if o.parent is None:
            o.location = o.location + Vector(at)
        if o.type == 'MESH' and not o.data.materials:        # its collision box, the importer's bone shape
            o.hide_render = True
    return new


def beside_shot(crew, glb, path, gap=0.62, samples=40, size=(1500, 800)):
    """The body with another built Gearling (its game file) standing beside it: one camera, both as far from it."""
    side = Vector((0.7071, -0.7071, 0.0)) * (gap / 2)       # across the view, so neither is nearer the camera
    other = load_glb(glb, side)
    crew.stage(root=T(*(-side)))
    sc = crew._studio(samples, size)
    use_gpu(sc)
    crew._floor.hide_render = False
    crew._aim((-0.68, -0.68, 0.30), Vector((0.0, 0.0, 0.20)), 0.62, size)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o in other:
        bpy.data.objects.remove(o, do_unlink=True)
    print('beside shot', path)


def other_shot(crew, glb, camera_json, path, samples=40, windows=()):
    """Another built Gearling alone, from its own fitted design camera, in this body's studio and light, and
    close-ups of it (see close_ups)."""
    with open(camera_json) as f:
        cam = json.load(f)
    size = (cam['width'], cam['height'])
    crew.unstage()
    sc = crew._studio(samples, size)
    use_gpu(sc)
    mine = [o for o in bpy.data.objects if o.type == 'MESH' and o is not crew._floor and not o.hide_render]
    for o in mine:                                          # this body stays out of the other's picture
        o.hide_render = True
    other = load_glb(glb)
    crew._aim(Vector(cam['position']) - Vector(cam['target']), Vector(cam['target']), 0.4, size)
    crew._cam.matrix_world = Matrix(cam['cam_to_world'])
    crew._cam.data.sensor_width = cam['sensor_width_mm']
    crew._cam.data.lens = cam['lens_mm']
    crew._floor.hide_render = False
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('other shot', path)
    close_ups(sc, size, path, windows)
    for o in other:
        bpy.data.objects.remove(o, do_unlink=True)
    for o in mine:
        o.hide_render = False


def main(argv):
    out_dir, raw, tex, poses, views, design, beside, other = None, None, None, None, None, None, None, None
    close, other_close = [], []
    flags = set()
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ('--raw', '--tex', '--preview', '--views', '--design', '--beside', '--close', '--other-close'):
            i += 1
            if a in ('--close', '--other-close'):       # X0,Y0,X1,Y1,TIMES: a close-up of the design (other) shot
                (close if a == '--close' else other_close).append([float(v) for v in argv[i].split(',')])
            elif a == '--raw':
                raw = argv[i]
            elif a == '--tex':
                tex = int(argv[i])
            elif a == '--preview':
                poses = argv[i]
            elif a == '--design':
                design = argv[i]
            elif a == '--beside':
                beside = argv[i]
            else:
                views = argv[i].split(',')
        elif a == '--other':
            other = (argv[i + 1], argv[i + 2])
            i += 2
        elif a.startswith('--'):
            flags.add(a)
        elif out_dir is None:
            out_dir = a
        i += 1
    if out_dir is None:
        raise SystemExit('usage: hopper.py -- OUT_DIR [--lite] [--raw RAW] [--rig-only] [--preview POSES.json]')
    os.makedirs(out_dir, exist_ok=True)
    crew = build(lite='--lite' in flags, tex=tex)
    rep = crew.report()
    rep['skin'] = crew.skin.report()
    print('hopper:', json.dumps(rep))
    if '--rig-only' in flags:
        preview_rig(crew, os.path.join(out_dir, 'preview-rig.json'))
        return
    if design or beside or other:
        if design:
            design_shot(crew, design, os.path.join(out_dir, 'hopper-design.png'), windows=close)
        if beside:
            beside_shot(crew, beside, os.path.join(out_dir, 'hopper-beside.png'))
        if other:
            other_shot(crew, other[0], other[1], os.path.join(out_dir, 'other-design.png'), windows=other_close)
        return
    if poses:
        render_shots(crew, out_dir, poses)
        return
    if views or '--build-only' in flags:
        crew.preview(os.path.join(out_dir, 'hopper-{view}.png'), views=views or ['hero', 'front', 'side', 'back'],
                     size=(1280, 960), samples=48)
        return
    import crew_finish
    res = crew_finish.finish(crew, out_dir, check_poses=(), normal='--normal' in flags, raw_dir=raw,
                             pictures='--no-pictures' not in flags, bake='--flat' not in flags, trace=TRACE)
    print('finish:', 'ok' if res['ok'] else 'FAILED', res['glb'])
    if not res['ok']:
        raise SystemExit(1)


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
