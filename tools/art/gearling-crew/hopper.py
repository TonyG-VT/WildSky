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
# the cover (work shape): a cushion-shaped pod, round-cornered in plan, with a broad rolled shoulder and a low crown
COWL_C = (0.0, 0.0, 0.265)
COWL_H = (0.105, 0.102, 0.047)
COWL_SHAPE = dict(r_side=0.076, r_top=0.050, r_bottom=0.004, dome=0.008, z_shift=0.0, side_k=1.05, lift=1.5)
BRIM = (0.012, 0.0045)             # the flared painted band round the cover's foot: its height, how far it stands out
# The eyes: each bezel's painted-face centre on the cover's front at (+-EYE_X, EYE_Z), EYE_PROUD in front of the cover
# there, looking straight ahead and EYE_TILT up; the ball looks EYE_GAZE_UP from that (the digger's look).
EYE_X, EYE_Z = 0.045, 0.260
EYE_PROUD = 0.002
EYE_TILT = 8.0
EYE_GAZE_UP = -5.0
# The kit's bezel eye at the size Look C draws on this body (collars 52 px across in the top panel against the
# digger's 66 px): the ball, opening and collar are 0.71 of the digger's, the lids rest at the same 12.8%.
EYE_GEO = dict(screws=0, rest_cover=0.128, lower_open=-39.3, lower_share=0.30, r=0.0271, open_r=0.0196, out_r=0.0265,
               crest_above_lip=0.0045, iris_deg=26.6, pupil_deg=13.2, iris_depth=0.0026)
CLASP_PAD = (0.0365, 0.050)
DESIGN_SUN = (-12.0, 52.0, 14.0)   # the picture's light: degrees round from the camera toward the front, up, wide

# The four legs. Each lies in the upright plane through the body's axis and its footpad; (r, z) below is how far out
# from the axis and how high. The pads stand where the picture's four pads fit (camera.json, stance_m).
STANCE = (0.1685, 0.1518)          # the pads' centres: +-x, +-y
PAD_R, PAD_T = 0.0333, 0.008
LEG_R = math.hypot(*STANCE)
HIP = (0.0716, 0.1226)             # the thigh's pivot on the core's lower plate
ELBOW = (0.1073, 0.0985)           # where the thigh's short and long links meet
KNEE = (0.1751, 0.1674)
LUG = (0.0917, 0.1896)             # the stay's pivot under the cover's rim
SLEEVE = (0.2045, 0.0909)          # the lower end of the shin's brass sleeve
ANKLE = (LEG_R, 0.027)
SPRING_TOP = (0.1629, 0.1392)      # the spring's seat on the shin
SPRING_LOW = (0.1862, 0.0821)      # its collar on the foot's second rod
ROD_FOOT = (0.2045, 0.0377)        # that rod's end on the ankle bracket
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


def pin(crew, name, at, r, half, mat='steel', segs=14):
    """A pin or boss along X at a (y, z) point."""
    ob = CK.disc(name, r, -half, half, segs=segs, mat=crew.mat(mat), edge=min(r * 0.25, 0.0012))
    return CK.xform(ob, T(0.0, at[0], at[1]) @ R('Y', 90.0))


def pressed_link(name, path, widths, half_thickness, material, cap_segs):
    """A pressed link. Its deep perimeter lip surrounds a recessed web on both broad faces."""
    verts, faces = [], []
    outlines = [outline_along(path, [w - inset for w in widths], cap_segs)
                for inset in (0.0, 0.0022, 0.0036)]
    perimeter = outlines[0]
    if sum(a[0] * b[1] - a[1] * b[0] for a, b in zip(perimeter, perimeter[1:] + perimeter[:1])) < 0:
        for loop in outlines:
            loop.reverse()
    rings = []
    for side in (-1, 1):
        rings.append([])
        for outline, depth in zip(outlines, (half_thickness, half_thickness, half_thickness - 0.0016)):
            ring = list(range(len(verts), len(verts) + len(outline)))
            rings[-1].append(ring)
            verts.extend((side * depth, y, z) for y, z in outline)
        outer, crown, web = rings[-1]
        for a, b in ((outer, crown), (crown, web)):
            for i in range(len(a)):
                j = (i + 1) % len(a)
                quad = (a[i], a[j], b[j], b[i])
                faces.append(quad if side > 0 else quad[::-1])
        faces.append(tuple(web if side > 0 else web[::-1]))
    left, right = rings[0][0], rings[1][0]
    for i in range(len(left)):
        j = (i + 1) % len(left)
        faces.append((left[i], left[j], right[j], right[i]))
    return CK.bevel(K.mesh_obj(name, verts, faces, [material]), 0.0008, 1, 35.0)


def rod(name, p0, p1, r, mat, segs=10, x=0.0):
    """A round rod between two (r, z) points of a leg's side view."""
    return CK.sweep(name, [P3(p0, x), P3(p1, x)], r, segs=segs, mat=mat)


class Dome(CP.Loaf):
    """The hopper's cover as a warp: Loaf's cushion, with the block's faces spread up it their own way (as the digger's
    cowl spreads its own), so the flat pads under the clasp plates meet a cover that matches them.

    side_k   z' = d + k d (1 - d^2)^2: the middle band of each side lands (1 + k) times as tall
    lift     above the middle the rays climb up to `lift` times as fast: the block's top edge lands up on the crown
             and its side faces take the whole shoulder
    """

    def __init__(self, *args, side_k=0.0, lift=1.0, **kw):
        super().__init__(*args, **kw)
        self.side_k, self.lift = side_k, lift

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


def eye_frames(warp):
    """Each bezel eye's place and axes on the cover (for the Skin's place and axes): its painted-face centre where
    the cover's front crosses (+-EYE_X, EYE_Z), brought EYE_PROUD forward, z out of the eye (straight ahead, tilted
    EYE_TILT up), y up, x to the Gearling's left."""
    t = math.radians(EYE_TILT)
    x, y, z = (1.0, 0.0, 0.0), (0.0, math.sin(t), math.cos(t)), (0.0, -math.cos(t), math.sin(t))
    places, axes = {}, {}
    for side, sx in (('L', 1.0), ('R', -1.0)):
        lo, hi = 0.0, 0.4
        for _ in range(60):
            mid = (lo + hi) / 2
            if warp.sdf(np.array([sx * EYE_X, COWL_C[1] - mid, EYE_Z])) < 0:
                lo = mid
            else:
                hi = mid
        o = np.array([sx * EYE_X, COWL_C[1] - (lo + hi) / 2, EYE_Z]) + np.array(z) * EYE_PROUD
        places['eye.' + side], axes['eye.' + side] = tuple(o), (x, y, z)
    return places, axes


def build(lite=False, tex=None):
    atlas_size = 1024 if lite and tex is None else tex
    crew = CK.Crew(SLUG, GID, skill='jumps', colour='midnight blue', paint_rgb=PAINT, eye_rgb=IRIS, lite=lite,
                   tex=atlas_size, seed=5)
    # the lids are brass, as Look C draws this body's (the same old brass as the collars round the eyes)
    crew.mats.alias.update(paint='lesson-paint', lid='lesson-brass', steel='scoured-steel', gunmetal='dark-iron',
                           brass='lesson-brass')
    crew.mats.height_z = (COWL_C[2] - COWL_H[2], COWL_C[2] + COWL_H[2] + 0.008)   # darker low down on the cover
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
        crew.joint('spring.' + k, 'shin.' + k, m @ P3(SPRING_TOP), extras={'what': 'spring: squeezed along its length'})
        crew.joint('stay.%s.barrel' % k, 'core', m @ P3(LUG), extras={'what': 'stay barrel: aims at its rod'})
        crew.joint('stay.%s.rod' % k, 'thigh.' + k, m @ P3(KNEE), extras={'what': 'stay rod: aims at its barrel'})

    # ------------------------------------------------------------------ the cover: the shared skin, warped
    warp = cowl_warp()
    eye_places, eye_axes = eye_frames(warp)
    skin = CP.Skin(crew, warp, place=eye_places, axes=eye_axes, cap_hide=(COWL_C, 0.2), work_grooves=[])
    CP.bezel_fit(skin, EYE_GEO)
    for side in ('L', 'R'):
        skin.fit['clasp.' + side].pad0, skin.fit['clasp.' + side].pad1 = CLASP_PAD
    skin.build()
    # The kit's skin rivets are painted over here, as Look C's are on this cover.
    rivets = crew.templates['rivets'].obj.data
    for i in range(len(rivets.materials)):
        rivets.materials[i] = crew.mat('paint')
    eyes = CP.add_bezel_eyes(crew, skin, 'cowl', EYE_GEO, gaze_up=EYE_GAZE_UP)
    clasp = CP.add_clasps(crew, skin, 'cowl')

    # ------------------------------------------------------------------ the core (blocked in)
    foot_z = COWL_C[2] - COWL_H[2]
    core = CK.lathe('core', [(0.0, 0.098), (0.030, 0.098), (0.034, 0.112), (0.070, 0.116), (0.070, 0.126),
                             (0.036, 0.130), (0.048, 0.135), (0.048, 0.143), (0.030, 0.147), (0.030, 0.196),
                             (0.050, 0.204), (0.092, foot_z - 0.008), (0.092, foot_z + 0.001), (0.0, foot_z + 0.001)],
                    segs=seg(40, 24), mat=brass)
    crew.part('core', core, 'core')
    # the flared painted band round the cover's foot (blocked in)
    e = BRIM[1]
    hx, hy, rc = COWL_H[0] + e, COWL_H[1] + e, COWL_SHAPE['r_side'] + e
    plan = []
    for cx, cy, a0 in ((hx - rc, hy - rc, 0.0), (rc - hx, hy - rc, 90.0), (rc - hx, rc - hy, 180.0),
                       (hx - rc, rc - hy, 270.0)):
        plan += CK.arc_pts(cx, cy, rc, a0, a0 + 90.0, seg(12, 7))[:-1]
    brim = CK.bevel(CK.extrude('brim', plan, foot_z - 0.002, foot_z + BRIM[0], mat=paint), 0.002, 2)
    crew.part('brim', brim, 'cowl')

    # ------------------------------------------------------------------ the four legs (blocked in)
    thigh = CK.join([pressed_link('thigh-short', [HIP, ELBOW], [0.0085, 0.0085], 0.004, brass, seg(8, 5)),
                     pressed_link('thigh-long', [ELBOW, KNEE], [0.0085, 0.0085], 0.004, brass, seg(8, 5)),
                     pin(crew, 'elbow-pin', ELBOW, 0.006, 0.0065, 'brass'),
                     pin(crew, 'knee-pin', KNEE, 0.0085, 0.0075, 'brass')], 'thigh')
    crew.template('thigh', thigh)
    strut = CK.join([pressed_link('strut', [LUG, HIP], [0.0075, 0.0075], 0.0035, brass, seg(8, 5)),
                     pin(crew, 'lug-pin', LUG, 0.0075, 0.007, 'brass'),
                     pin(crew, 'hip-pin', HIP, 0.0065, 0.0075, 'brass')], 'strut')
    crew.template('strut', strut)
    lug, knee = np.array(LUG), np.array(KNEE)
    mid = lug + (knee - lug) * 0.55
    crew.template('stay-barrel', rod('stay-barrel', LUG, tuple(mid), 0.0042, brass))
    crew.template('stay-rod', rod('stay-rod', tuple(lug + (knee - lug) * 0.3), KNEE, 0.0024, steel))
    crew.template('shin', pressed_link('shin', [KNEE, SLEEVE], [0.0085, 0.0075], 0.0045, brass, seg(8, 5)))
    foot = CK.join([rod('shin-rod', tuple(np.array(KNEE) + (np.array(SLEEVE) - np.array(KNEE)) * 0.45), ANKLE, 0.0036,
                        steel),
                    rod('spring-rod', SPRING_TOP, ROD_FOOT, 0.0026, steel),
                    pressed_link('ankle', [ROD_FOOT, ANKLE], [0.006, 0.008], 0.006, brass, seg(8, 5)),
                    pin(crew, 'ankle-pin', ANKLE, 0.005, 0.0085, 'steel')], 'foot')
    crew.template('foot', foot)
    top, low = np.array(SPRING_TOP), np.array(SPRING_LOW)
    length = float(np.linalg.norm(low - top))
    coil = CK.sweep('spring', CK.helix_pts(0.0085, 0.0, length, 7.0, per_turn=seg(14, 8)), 0.0017, segs=seg(6, 4),
                    mat=dark)
    along = (low - top) / length
    coil = CK.xform(coil, CP.mat_from_frame(tuple(P3(SPRING_TOP)), (1.0, 0.0, 0.0),
                                            tuple(np.cross((0.0, along[0], along[1]), (1.0, 0.0, 0.0))),
                                            (0.0, along[0], along[1])))
    crew.template('spring', coil)
    pad = CK.join([CK.xform(CK.disc('pad', PAD_R, 0.0, PAD_T, segs=seg(28, 16), mat=brass, edge=0.0015),
                            T(0.0, LEG_R, 0.0)),
                   CK.xform(CK.rbox('pad-bracket', (-0.0075, -0.012, PAD_T), (0.0075, 0.012, ANKLE[1] + 0.004), r=0.0015,
                                    segs=1, mat=brass), T(0.0, LEG_R, 0.0))], 'pad')
    crew.template('pad', pad)
    for k, m in frames.items():
        crew.place('thigh', 'thigh.' + k, m, name='thigh-' + k)
        crew.place('strut', 'core', m, name='strut-' + k)
        crew.place('stay-barrel', 'stay.%s.barrel' % k, m, name='stay-barrel-' + k)
        crew.place('stay-rod', 'stay.%s.rod' % k, m, name='stay-rod-' + k)
        crew.place('shin', 'shin.' + k, m, name='shin-' + k)
        crew.place('foot', 'foot.' + k, m, name='foot-' + k)
        crew.place('spring', 'spring.' + k, m, name='spring-' + k)
        crew.place('pad', 'pad.' + k, m, name='pad-' + k)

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
        'legs': {k: {'thigh': 'thigh.' + k, 'shin': 'shin.' + k, 'foot': 'foot.' + k, 'pad': 'pad.' + k,
                     'spring': 'spring.' + k} for k in LEGS},
        'cylinders': [{'barrel': 'stay.%s.barrel' % k, 'rod': 'stay.%s.rod' % k} for k in LEGS],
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


def design_shot(crew, camera_json, path, samples=40):
    """One picture from a fitted design camera (a CAMERA.json with run/calibrate_camera.py's keys), at the picture's
    size."""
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
    crew._sun.data.angle = studio_wide
    print('design shot', path)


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


def other_shot(crew, glb, camera_json, path, samples=40):
    """Another built Gearling alone, from its own fitted design camera, in this body's studio and light."""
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
    for o in other:
        bpy.data.objects.remove(o, do_unlink=True)
    for o in mine:
        o.hide_render = False
    print('other shot', path)


def main(argv):
    out_dir, raw, tex, poses, views, design, beside, other = None, None, None, None, None, None, None, None
    flags = set()
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ('--raw', '--tex', '--preview', '--views', '--design', '--beside'):
            i += 1
            if a == '--raw':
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
            design_shot(crew, design, os.path.join(out_dir, 'hopper-design.png'))
        if beside:
            beside_shot(crew, beside, os.path.join(out_dir, 'hopper-beside.png'))
        if other:
            other_shot(crew, other[0], other[1], os.path.join(out_dir, 'other-design.png'))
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
