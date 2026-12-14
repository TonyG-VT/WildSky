"""The digger: Look C body 2 ("Digs", the mini digger), burnt orange, built on the shared Gearling parts.

    blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 --python digger.py -- OUT_DIR \
        [--lite] [--raw RAW_DIR] [--normal] [--no-pictures] [--flat]
        [--rig-only]               write OUT_DIR/preview-rig.json (nodes and rig data for the clip code) and stop
        [--preview POSES.json]     render the poses in POSES.json (from clips/pose_dump.mjs) and stop
        [--views hero,front,...]   views for a plain preview of the working body (no POSES)

What moves (each is a joint; Blender axes, metres, the front is -Y, its own left +X):
  chassis > track.L/R (each: sprocket, idler, four rollers, thirty shoes that run round the loop), gear,
  house (turns on the turntable) > cowl (the shell's joint) > eye mounts, eyes, lids, clasps, hooks,
  boom.base (the carriage that draws the arm back into the slot) > boom > stick > bucket, and three
  hydraulic cylinders, each a barrel and a rod that aim at each other.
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
from digger_cover import DiggerCowl, cover_panels  # noqa: E402
from crew_kit import MIRROR_X, R, S, T  # noqa: E402
import propkit as K  # noqa: E402
import paint_kit as PK  # noqa: E402

SLUG, GID = 'digger', 'gearling.02'
# Burnt orange and amber brown, set by measuring Look C beside the matched render under its solved camera and light
# (the lessons' scripts/colours.py: the shell paint's and the brass band's p10, p50 and p90 against Look C's).
PAINT = (0.51, 0.31, 0.185)
IRIS = (0.46, 0.296, 0.155)
# The procedural-shading lesson's paint and old-brass recipes (paint_kit.py), set the same way: an even satin paint
# whose tone patches are broad and gentle (stronger, smaller ones read as hammered metal in the soft highlight on the
# roof), darker low down without turning red, and a matte, tarnished olive brass with soft highlights (lighter
# creases and rougher edges than a new casting: Look C's band is low in contrast). The paint wears through to dark,
# old iron, as Look C's chips and scratches are dark: the kit's bright bare metal read as pale smears on the lit roof.
# The chips are fine specks gathered on the edges and seams, as Look C's (the kit's chip size read as blotches on the
# flat back, and with no flat margin they spread over the middle of the panels), with more scratches and fine dirt
# in the creases than the lesson's settings.
LESSON_PAINT = dict(variation=0.2, var_scale=30.0, paint_rough=(0.46, 0.58), low_tint=(0.78, 0.64, 0.50, 1.0),
                    low_amount=0.7, dirt_amount=1.3, dirt_low=0.35,
                    metal=PK.srgb(68, 60, 52), metal_metallic=0.6, metal_rough=0.5, scratch_rough=0.5,
                    scratch_amount=0.6, dirt_small=1.7, flat_margin=0.06, chip_scale=40.0, wear=1.1,
                    chip_strength=2.4)
# A little more surface texture, as Look C's digger has (10 December): fine grain (specks about 4 mm, the finest the
# 2048 bake's 1.5 mm texels hold) and soft patches (about 13 mm) in the paint's tone, each as much lighter as darker so
# the colour stays, and a few small chips scattered over the flats. Set by measuring the engine picture at Look C's
# camera against Look C (the grain, patch and speck numbers in the kit's README, "A little texture"). With this grain
# the web export keeps the whole 2048 colour map (it shipped 1024 before), and the light copy's 512 map holds only the
# soft patches and the chips.
LESSON_PAINT.update(grain=0.08, grain_scale=250.0, mottle=0.09, mottle_scale=75.0,
                    speck_amount=1.0, speck_scale=130.0, speck_cut=0.68)
# The eyelids wear the body's paint, kept clean: a lid wipes itself with every blink, and dirt or a chip on it reads
# as a stain across the eye when it shuts (the paint's chip noise put a dark iron cloud across each shut lid).
LESSON_LID = dict(dirt_amount=0.0, scratch_amount=0.2, wear=0.0, chip_strength=0.0,
                  # the body's 3.5 cm tone patches leave a 7 cm lid one flat tone, which reads as plastic beside the
                  # brass: a lid's are about 8 mm and gentler, with more play in the roughness
                  variation=0.13, var_scale=120.0, paint_rough=(0.44, 0.60),
                  # and none of the body's grain, patches or scattered chips: a lid is 7 cm of clean paint over an eye
                  grain=0.0, mottle=0.0, speck_amount=0.0)
# The lids' paint: the body's, this share of the way to white (sRGB values), as Look C's lids are a pale tint of
# the hull (the hull's hue kept, paler; 0.14 is what read as Look C's lid beside its hull in the same light)
LID_PALE = 0.14
LESSON_BRASS = dict(brass=PK.srgb(172, 148, 112), tarnish=PK.srgb(116, 106, 84), brass_rough=(0.48, 0.64),
                    tarnish_rough=0.72, edge_bright=0.18, edge_rough=0.42, crease_amount=0.25,
                    tarnish_amount=1.0, tarnish_base=0.62, tarnish_metallic=0.40, grime_metallic=0.30,
                    # the same little texture as the paint's: the lesson's own tarnish noise is finer than a texel
                    grain=0.20, grain_scale=250.0, mottle=0.10, mottle_scale=75.0)
# and on the worked metals: (share, noise scale per metre). The bucket's weathered steel and the tracks' iron (dark, so
# its share is larger to show at all); the polished rods and pins ('scoured-steel') stay smooth, as Look C's are.
METAL_GRAIN = {'worn-steel': (0.16, 220.0), 'dark-iron': (0.30, 220.0)}

# the cover (work shape)
COWL_C = (0.0, 0.065, 0.2375)
COWL_H = (0.155, 0.169, 0.065)
COWL_CORNER = (0.04, 0.065)    # the plan's corner radii, front and back: the front stays broad round the eyes
# The front stands upright round the eyes and rolls back above them, and the block's front face is spread up it so
# each bezel's pad meets a cover that matches it: the skin cannot fold back and show the housing (scripts/padcheck.py
# measures it: the eye's plain-warp point within 2 mm of its place, no fold, the housing covered all round).
COWL_FRONT = dict(front_h0=0.7, front_zs=0.1, front_k=0.65, front_top=0.3, front_from=0.45)
# The same on the sides, with each clasp's flat pad kept small enough to fit the cover's height: the skin round it
# cannot crease above or below it (padcheck with key clasp.L: no fold, nothing turned inside out).
COWL_SIDE_K = 0.7
CLASP_PAD = (0.0365, 0.050)
# the brass skirt band: its height, its dome rivets' radius and height, and their spacing (the same on both copies)
SKIRT_H = 0.026
SKIRT_FACE = 0.0046            # how far the band's face stands off the cover's foot
SKIRT_RIVET = (0.0036, 0.0024)
SKIRT_RIVET_STEP = 0.032
SWING_Y = 0.040
# The eyes, from Look C's solved camera: each bezel's painted-face centre on the cover's front at (+-EYE_X, EYE_Z),
# EYE_PROUD in front of the cover there, looking straight ahead and EYE_TILT up; the ball looks EYE_GAZE_UP from that.
EYE_X, EYE_Z = 0.0965, 0.243
EYE_PROUD = 0.002
EYE_TILT = 8.0
EYE_GAZE_UP = -5.0
# The lids, as Look C's: two slices of one thick shell round the ball (2.4 mm), in a pale tint of the body's paint,
# each ending in a flat edge with a rounded lip. Shut they butt edge to edge and make one dome. rest_cover is how
# much of the opening the upper lid covers at rest, seen along the bezel's axis: the one number to change (0.128
# now; Look C's upper lid comes down over about a third, 0.333). The upper lid's rest edge and both blink turns
# follow from it (crew_parts.bezel_geometry): the lower lid does 0.3 of the travelling, so the upper lid does most
# of the blink. The lower lid rests with its rim just showing in the bottom of the opening (lower_open).
# The eye is built: a white, a set-in iris 0.6 of the opening across with the pupil (half the iris) as its own part,
# and a clear cornea over them. The bezel is one smooth cast collar, as Look C's: 7 mm across (an eighth of the
# 55 mm opening), standing 9 mm off the face with a rounded top, the ball seated in its bore.
EYE_GEO = dict(screws=0, rest_cover=0.128, lower_open=-39.3, lower_share=0.30, open_r=0.0275, out_r=0.0345,
               crest_above_lip=0.0056, iris_deg=26.6, pupil_deg=13.2, iris_depth=0.0037)
DRIVE_AXLE = (0.068, -0.141, 0.073)

# The broad, linked shoes wrap around the end wheels. Their raised ribs rest on the floor.
TR_X, TR_R, TR_W = 0.131, 0.063, 0.044         # track centre, shoe path radius, shoe half width
TR_Y = 0.008                                    # undercarriage sits aft of the swing axis
TR_ZC = TR_R + 0.0075
TR_D = 0.282                                   # sprocket to idler
TR_LOOP = 2 * TR_D + 2 * math.pi * TR_R
TR_N = 30
TR_PITCH = TR_LOOP / TR_N
# The shade and edge wear every shoe wears are traced at one shoe: this one, half way round the front wheel, out
# in the open. (The first shoe sits on top of the loop under the body, and its shadow went onto all thirty.)
TRACE = {'shoe': 'shoe-l-%02d' % (int((TR_D + math.pi * TR_R / 2) / TR_PITCH) + 1)}
TR_K = round(TR_LOOP / (2 * math.pi * (TR_R - 0.004)))
ROLLER_R = 0.022
ROLLER_Z = TR_ZC - TR_R + 0.0034 + ROLLER_R
ROLLER_Y = tuple(TR_Y + i for i in (-0.0735, -0.0245, 0.0245, 0.0735))
RETURN_R = 0.0155
RETURN_Z = TR_ZC + TR_R - 0.0034 - RETURN_R
RETURN_Y = (TR_Y - 0.053, TR_Y + 0.053)

def arm_pin(parent, target):
    """Keep each long link's local offset exact in the web copy's 12-bit animation translations."""
    return tuple(base + round((tip - base) * 4096) / 4096 for base, tip in zip(parent, target))


# the arm (Blender y, z; x = 0)
B0 = (-0.0875, 0.2355)          # the boom's foot pin, just inside the open front of the cowl
KNEE = (-0.1675, 0.4095)
ELBOW = arm_pin(B0, (-0.340, 0.5025))
BUCKET = arm_pin(ELBOW, (-0.426, 0.346))
STICK_TOP = (-0.332, 0.555)
BOOM_HW, BOOM_T = (0.021, 0.025, 0.017), 0.017
STICK_HW, STICK_T = (0.014, 0.015, 0.0125), 0.0135
CYL = {
    'boom': ((-0.137, 0.196), (-0.185, 0.3865), 0.011, 0.0052),
    'stick': ((-0.161, 0.451), STICK_TOP, 0.0095, 0.0046),
    'bucket': ((-0.367, 0.521), (BUCKET[0] - 0.028, BUCKET[1] + 0.042), 0.0092, 0.0045),
}


def _frames(seconds):
    return round(seconds * 30) / 30.0


def clip_table():
    """The digger's clips: lengths (whole frames at 30 a second) and what the game needs to play them. Drive-type
    clips run every track shoe once round its loop, so their length is the loop over the speed."""
    drive, follow, turn = (round(TR_LOOP / v * 30) for v in (0.25, 0.35, 0.18))
    t = {
        'idle': {'length': 6.0, 'loop': True, 'what': 'stands working: looks round slowly, the arm breathing'},
        'drive': {'length': drive / 30.0, 'loop': True, 'ground_speed_mps': round(TR_LOOP / (drive / 30.0), 5),
                  'what': 'drives forward in place: shoes, wheels and the gear turn; play it faster to go faster'},
        'turn.left': {'length': turn / 30.0, 'loop': True, 'track_speed_mps': round(TR_LOOP / (turn / 30.0), 5),
                      'turn_deg_per_s': round(math.degrees(TR_LOOP / (turn / 30.0) / TR_X), 2),
                      'what': 'turns on the spot to its left: the tracks run opposite ways, the house leads'},
        'turn.right': {'length': turn / 30.0, 'loop': True, 'track_speed_mps': round(TR_LOOP / (turn / 30.0), 5),
                       'turn_deg_per_s': round(math.degrees(TR_LOOP / (turn / 30.0) / TR_X), 2),
                       'what': 'turns on the spot to its right'},
        'follow': {'length': follow / 30.0, 'loop': True, 'ground_speed_mps': round(TR_LOOP / (follow / 30.0), 5),
                   'what': 'follows the child: a keen drive, leaning in, the arm carried high'},
        'hold': {'length': 1.0, 'loop': True, 'what': 'stops and holds perfectly still to be counted'},
        'fold': {'length': 3.4, 'loop': False, 'ends_in': 'block', 'what': 'packs down into its 20 cm block'},
        'unfold': {'length': 3.0, 'loop': False, 'starts_in': 'block', 'what': 'opens out of the block'},
        'clasp': {'length': 1.2, 'loop': False, 'starts_in': 'block', 'ends_in': 'block',
                  'what': 'the block swings its hooks out to link with its neighbours'},
        'unclasp': {'length': 1.0, 'loop': False, 'starts_in': 'block', 'ends_in': 'block',
                    'what': 'the hooks fold back down'},
        'lap': {'length': follow / 30.0, 'loop': True, 'ground_speed_mps': round(TR_LOOP / (follow / 30.0), 5),
                'what': 'runs laps in the bead wheel: a determined fast drive, arm tucked'},
        'happy': {'length': 2.4, 'loop': False, 'what': 'a happy reaction: arm up waving its bucket, a bounce, '
                                                       'a little dance on its tracks, smiling eyes'},
        'dig': {'length': 5.0, 'loop': True, 'what': 'its skill: digs a scoop of earth in front, swings and '
                                                    'tips it out to its right, swings back'},
        'blink': {'length': 16 / 30.0, 'loop': False, 'what': 'both eyes blink (the game also blinks them itself)'},
    }
    return t


def P3(yz, x=0.0):
    return Vector((x, yz[0], yz[1]))


def loop_point(s):
    """Where a point s along the track's loop is, in the track's (y, z) plane, and the shoe's turn about X there.
    s = 0 at the top of the rear wheel, running forward along the top (how the loop turns when driving forward)."""
    s = s % TR_LOOP
    hd = TR_D / 2
    if s < TR_D:
        return (TR_Y + hd - s, TR_ZC + TR_R), 0.0
    s -= TR_D
    if s < math.pi * TR_R:
        ph = s / TR_R
        return (TR_Y - hd - TR_R * math.sin(ph), TR_ZC + TR_R * math.cos(ph)), ph
    s -= math.pi * TR_R
    if s < TR_D:
        return (TR_Y - hd + s, TR_ZC - TR_R), math.pi
    s -= TR_D
    ph = s / TR_R
    return (TR_Y + hd + TR_R * math.sin(ph), TR_ZC - TR_R * math.cos(ph)), math.pi + ph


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
    # as round on the light copy: with eight sides the boom's pins showed their corners
    ob = CK.disc(name, r, -half, half, segs=segs, mat=crew.mat(mat), edge=min(r * 0.25, 0.0012))
    return CK.xform(ob, T(0.0, at[0], at[1]) @ R('Y', 90.0))


def pressed_link(name, path, widths, half_thickness, material, cap_segs):
    """A pressed-steel link. Its deep perimeter lip surrounds a recessed web on both broad faces."""
    verts, faces = [], []
    outlines = [outline_along(path, [w - inset for w in widths], cap_segs)
                for inset in (0.0, 0.0030, 0.0048)]
    perimeter = outlines[0]
    if sum(a[0] * b[1] - a[1] * b[0] for a, b in zip(perimeter, perimeter[1:] + perimeter[:1])) < 0:
        for loop in outlines:
            loop.reverse()
    rings = []
    for side in (-1, 1):
        rings.append([])
        for outline, depth in zip(outlines, (half_thickness, half_thickness, half_thickness - 0.0025)):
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
    return CK.bevel(K.mesh_obj(name, verts, faces, [material]), 0.0011, 1, 35.0)


def cowl_warp(**over):
    """The cover's work shape (the skin's warp); `over` changes its settings, for checks."""
    kw = dict(r_side=COWL_CORNER[1], r_front=COWL_CORNER[0], r_back=COWL_CORNER[1], r_top=0.118, r_bottom=0,
              dome=0.006, spread=0.27, z_shift=-0.004, side_k=COWL_SIDE_K, **COWL_FRONT)
    kw.update(over)
    return DiggerCowl(COWL_C, COWL_H, **kw)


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
    crew = CK.Crew(SLUG, GID, skill='digs', colour='burnt orange', paint_rgb=PAINT, eye_rgb=IRIS, lite=lite, tex=atlas_size,
                   seed=2)
    # Paint, lids and brass are the procedural-shading lesson's recipes (paint_kit.py); the tracks are dark iron.
    crew.mats.alias.update(paint='lesson-paint', lid='lesson-lid', steel='scoured-steel', gunmetal='dark-iron')
    crew.mats.height_z = (COWL_C[2] - COWL_H[2], COWL_C[2] + COWL_H[2] + 0.006)   # darker low down on the cover
    crew.mats.lesson.update({'lesson-paint': LESSON_PAINT, 'lesson-brass': LESSON_BRASS, 'lesson-lid': LESSON_LID})
    crew.mats.lid_rgb = CM.pale(PAINT, LID_PALE)
    crew.mats.grain.update(METAL_GRAIN)
    eye_g = CP.bezel_geometry(EYE_GEO)
    crew.mats.eye_deg = (eye_g['iris_deg'], eye_g['pupil_deg'])     # before anything makes the eye material
    crew.shell_joints = ['cowl']
    crew.extras = {'gearling': 2, 'look': 'Look C body 2, the mini digger', 'skill': 'digs', 'colour': 'burnt orange',
                   'made_by': 'tools/art/gearling-crew/digger.py'}
    seg = crew.seg
    paint, brass, steel, gun, rubber, dark = (crew.mat(k) for k in ('paint', 'lesson-brass', 'steel', 'gunmetal', 'rubber',
                                                                   'dark'))

    # ------------------------------------------------------------------ joints
    crew.joint('chassis', None, (0.0, 0.0, 0.065), extras={'what': 'undercarriage frame'})
    for side, sx in (('L', 1.0), ('R', -1.0)):
        x = sx * TR_X
        crew.joint('track.' + side, 'chassis', (x, TR_Y, TR_ZC), extras={'what': 'track unit: swings up in the fold'})
        crew.joint('sprocket.' + side, 'track.' + side, (x, TR_Y + TR_D / 2, TR_ZC),
                   extras={'what': 'drive sprocket', 'turns_about': '+X', 'radius_m': TR_R})
        crew.joint('idler.' + side, 'track.' + side, (x, TR_Y - TR_D / 2, TR_ZC),
                   extras={'what': 'idler wheel', 'turns_about': '+X', 'radius_m': TR_R})
        for k, y in enumerate(ROLLER_Y):
            crew.joint('roller.%s.%d' % (side, k + 1), 'track.' + side, (x, y, ROLLER_Z),
                       extras={'what': 'road wheel', 'turns_about': '+X', 'radius_m': round(ROLLER_R, 6)})
        for k, y in enumerate(RETURN_Y):
            crew.joint('return-wheel.%s.%d' % (side, k + 1), 'track.' + side, (x, y, RETURN_Z),
                       extras={'what': 'upper return roller', 'turns_about': '+X', 'radius_m': RETURN_R})
        for i in range(TR_N):
            (y, z), _ = loop_point((i + 0.5) * TR_PITCH)
            crew.joint('shoe.%s.%02d' % (side, i + 1), 'track.' + side, (x, y, z),
                       extras={'what': 'track shoe: runs round the loop', 'loop_s': round((i + 0.5) * TR_PITCH, 6)})
    crew.joint('frame', 'chassis', (0.0, 0.0, 0.07), extras={'what': 'centre frame and turntable: draws in in the fold'})
    crew.joint('gear', 'frame', DRIVE_AXLE, extras={'what': 'drive gear', 'turns_about': '+X'})
    crew.joint('house', 'chassis', (0.0, SWING_Y, 0.1345), extras={'what': 'the upper body: turns on the turntable',
                                                               'turns_about': '+Y'})
    crew.joint('deck', 'house', (0.0, SWING_Y, 0.15), extras={'what': 'the house deck: draws in in the fold'})
    crew.joint('cowl', 'house', COWL_C, extras={'what': 'the cover (shell) and everything on it'})
    crew.joint('boom.base', 'cowl', P3(B0), extras={'what': 'the arm carriage: draws back into the slot in the fold'})
    crew.joint('boom', 'boom.base', P3(B0), extras={'what': 'boom', 'turns_about': '+X'})
    crew.joint('stick', 'boom', P3(ELBOW), extras={'what': 'stick (dipper arm)', 'turns_about': '+X'})
    crew.joint('bucket', 'stick', P3(BUCKET), extras={'what': 'bucket', 'turns_about': '+X'})
    cyl_parent = {'boom': ('boom.base', 'boom'), 'stick': ('boom', 'stick'), 'bucket': ('stick', 'bucket')}
    for c, (p0, p1, rb, rr) in CYL.items():
        pb, pr = cyl_parent[c]
        crew.joint('cyl.%s.barrel' % c, pb, P3(p0), extras={'what': c + ' cylinder barrel: aims at its rod'})
        crew.joint('cyl.%s.rod' % c, pr, P3(p1), extras={'what': c + ' cylinder rod: aims at its barrel'})

    # ------------------------------------------------------------------ the cover: the shared skin, warped
    # a rounded dome, as Look C draws it: the top fully rounded across and along, narrower than the middle
    warp = cowl_warp()
    # The bezel eyes look straight ahead from the curved front; the block keeps its standard socket centres.
    eye_places, eye_axes = eye_frames(warp)
    # The cover has none of the block's centre-line grooves (Look C's seams are the riveted lap joints and the short
    # side seams cover_panels adds); the block keeps all its seams.
    skin = CP.Skin(crew, warp, place=eye_places, axes=eye_axes, slits=[('front', 0.0, -0.078, 0.08, 0.0185)],
                   cap_hide=(COWL_C, 0.2), work_grooves=[])
    CP.bezel_fit(skin, EYE_GEO)
    for side in ('L', 'R'):
        skin.fit['clasp.' + side].pad0, skin.fit['clasp.' + side].pad1 = CLASP_PAD
    # The skirt band stands 4.6 mm off the cover's foot, so it also hides what sits just above its top edge (the
    # design's camera looks down on it). A skin rivet the band would cut through moves clear of it, or goes.
    band_top = COWL_C[2] - COWL_H[2] + SKIRT_H
    moved = {'moved': 0, 'left out': 0}

    def clear_of_band(spot, r=CP.RIVET['r']):
        face, a, b = spot

        def height(a, b):
            return float(skin.work_pos(face, np.array([a]), np.array([b]))[0][2])
        z = height(a, b)
        if z + r < band_top - 0.0005 or z - r > band_top + 0.0025:
            return spot                     # wholly behind the band, or clear above it
        for move in np.arange(0.0005, 0.0085, 0.0005):
            for da, db in ((0.0, move), (0.0, -move), (move, 0.0), (-move, 0.0)):
                if height(a + da, b + db) - r > band_top + 0.0025:
                    moved['moved'] += 1
                    return face, a + da, b + db
        moved['left out'] += 1
        return None
    skin.rivet_fix = clear_of_band
    skin.build()
    print('skin rivets at the band:', moved)
    # The kit's skin rivets are painted over here, as Look C's are on the cover (only the skirt band's rivets show
    # brass); left in the kit's polished brass they read as loose gold dots on the paint.
    rivets = crew.templates['rivets'].obj.data
    for i in range(len(rivets.materials)):
        rivets.materials[i] = crew.mat('paint')
    if lite:
        # The block's thin brass corner caps and rivets share one polished patch in the light atlas.
        crew.templates['caps'].uv = 'swatch'
    crew.mats.alias['brass'] = 'lesson-brass'
    eyes = CP.add_bezel_eyes(crew, skin, 'cowl', EYE_GEO, gaze_up=EYE_GAZE_UP)
    clasp = CP.add_clasps(crew, skin, 'cowl')
    cover_panels(crew, skin, COWL_C, floor_z=band_top)

    # the dark tunnel behind the slot: its lip turns in from the slot's edge, its walls run back into the body
    sl = skin.slit_loops[0]
    L = sl.loop
    wk = skin.wrk[L]
    bk = skin.blk[L]
    nwk = skin.nw[L]
    nbk = skin.nb[L]
    lip_w = wk - nwk * 0.004
    # on the block the slot closes into the seam; the tunnel keeps a sliver of width there (0.8 mm, deep inside),
    # so none of its faces has no area
    sd = np.array([skin.V[i]['side'] for i in L], dtype=np.float64)[:, None]
    lip_b = bk - nbk * 0.004 + sd * np.array([0.0004, 0.0, 0.0])
    back_w = lip_w + np.array([0.0, 0.115, 0.0])
    back_b = lip_b + np.array([0.0, 0.10, 0.0])
    n = len(L)
    Vw = np.concatenate([wk, lip_w, back_w, [back_w.mean(axis=0)]])
    Vb = np.concatenate([bk, lip_b, back_b, [back_b.mean(axis=0)]])
    Fc = []
    for i in range(n):
        j = (i + 1) % n
        Fc.append((i, j, n + j, n + i))
        Fc.append((n + i, n + j, 2 * n + j, 2 * n + i))
        Fc.append((2 * n + i, 2 * n + j, 3 * n))
    tun = K.mesh_obj('tunnel', [tuple(p) for p in Vw], Fc, [dark])
    tun.data.update()
    axis_pt = Vector((0.0, -0.08, float(wk[:, 2].mean())))
    pol = tun.data.polygons[3 * (n // 4) + 1]   # a side wall on the slot's straight part (faces go lip, wall, back)
    if Vector(pol.normal).dot(axis_pt - Vector(pol.center)) < 0:   # the walls look in, at the slot's middle
        tun.data.flip_normals()
    CK.set_attr(tun.data, 'block', 'FLOAT_VECTOR', Vb)
    CK.set_attr(tun.data, 'grp', 'INT', np.zeros(len(Vb), dtype=np.int32))
    crew.shell_part('tunnel', tun, uv='swatch', smooth_angle=1.0)   # flat: on the block its two halves meet

    # the brass skirt band round the cover's foot, riveted; on the block it tucks inside. Look C's band is about a
    # fifth of the cover's height, with big dome rivets far apart (measured beside it under the solved camera)
    z0 = COWL_C[2] - COWL_H[2]
    z1 = z0 + SKIRT_H
    hx, hy = COWL_H[0], COWL_H[1]
    rf, rb = COWL_CORNER
    path = []
    nseg = 14           # the same on the light copy: with 6 the band's rear corner showed its facets
    for cx, cy, a0, rc in ((hx - rb, hy - rb, 0, rb), (-(hx - rb), hy - rb, 90, rb), (-(hx - rf), -(hy - rf), 180, rf),
                           (hx - rf, -(hy - rf), 270, rf)):
        for k in range(nseg + 1):
            a = math.radians(a0 + 90.0 * k / nseg)
            path.append((COWL_C[0] + cx + rc * math.cos(a), COWL_C[1] + cy + rc * math.sin(a), math.cos(a),
                         math.sin(a)))
    # The band's face stands 4.6 mm off the cover's foot and its top edge a little further: under each clasp the
    # cover's flat pad carries the foot out by up to 4.2 mm, and with the face at 3.5 mm an orange lip of the cover
    # poked through onto the band there.
    face = SKIRT_FACE
    prof = [(-0.003, z0), (face - 0.0007, z0), (face + 0.0007, z0 + 0.0014), (face, z0 + 0.003),
            (face, z1 - 0.002), (face + 0.0006, z1 - 0.0013), (face + 0.0002, z1), (-0.001, z1)]
    Vt, Ft, Ut = [], [], []
    m = len(path)
    for (px, py, nx, ny) in path:
        for off, z in prof:
            Vt.append((px + nx * off, py + ny * off, z))
    pn = len(prof)
    # The band keeps one map of its own: along the picture goes round the cover, up the picture goes up the band's
    # profile (metres). Its ledges and bevels are a millimetre or two wide; unwrapped in patches each was a strip of
    # its own, thinner than a texel on the light copy, and took its colour from whatever lay beside it in the
    # picture (a pale and pink stripe along the band's top edge).
    run = [0.0]
    for i in range(m):
        j = (i + 1) % m
        run.append(run[-1] + math.hypot(path[j][0] - path[i][0], path[j][1] - path[i][1]))
    rise = [0.0]
    for (o0, h0), (o1, h1) in zip(prof, prof[1:]):
        rise.append(rise[-1] + math.hypot(o1 - o0, h1 - h0))
    for i in range(m):
        j = (i + 1) % m
        for k in range(pn - 1):
            Ft.append((i * pn + k, j * pn + k, j * pn + k + 1, i * pn + k + 1))
            Ut += [(run[i], rise[k]), (run[i + 1], rise[k]), (run[i + 1], rise[k + 1]), (run[i], rise[k + 1])]
    band = K.mesh_obj('skirt', Vt, Ft, [brass])
    CK.set_loop_uv(band.data, Ut)
    band.data.update()
    if Vector(band.data.polygons[2].normal).dot(Vector(band.data.polygons[2].center) - Vector((0, COWL_C[1], 0.173))) < 0:
        band.data.flip_normals()
    rivs = []
    distance, next_rivet = 0.0, 0.012
    step = SKIRT_RIVET_STEP
    for i in range(m):
        j = (i + 1) % m
        d = math.hypot(path[j][0] - path[i][0], path[j][1] - path[i][1])
        while next_rivet < distance + d:
            t = (next_rivet - distance) / d
            px, py, nx, ny = np.asarray(path[i]) * (1 - t) + np.asarray(path[j]) * t
            rv = CK.dome('sr', SKIRT_RIVET[0], SKIRT_RIVET[1], segs=10, rings=2, mat=brass, mapped=True)
            sit = face - 0.0002
            fr = CP.mat_from_frame((px + nx * sit, py + ny * sit, (z0 + z1) / 2), (-ny, nx, 0.0), (0, 0, 1.0),
                                   (nx, ny, 0.0))
            rivs.append(CK.xform(rv, fr))
            next_rivet += step
        distance += d
    band = CK.join([band] + rivs, 'skirt')
    tw = K.coords(band).copy()
    tb = CP.CB + (tw - np.array([0.0, COWL_C[1], (z0 + z1) / 2])) * 0.5
    CK.set_attr(band.data, 'block', 'FLOAT_VECTOR', tb)
    CK.set_attr(band.data, 'grp', 'INT', np.zeros(len(tw), dtype=np.int32))
    # Baked on both copies: as a flat patch the light copy's band came out a shinier, yellower metal than the rest
    # of the brass (a patch holds no tarnish, wear or shade).
    crew.shell_part('skirt', band, uv='keep', importance=2.0, ao_group='trim')

    # ------------------------------------------------------------------ the house's base and the turntable
    base = CK.join([
        CK.disc('ring-bottom', 0.091, 0.1345, 0.142, segs=48, mat=gun, edge=0.0015),
        CK.rbox('bearing-plate', (-0.135, -0.133, 0.142), (0.135, 0.119, 0.148),
                r=0.0025, segs=seg(2, 1), mat=brass),
        CK.lathe('slew-bearing', [(0, 0.148), (0.103, 0.148), (0.105, 0.151), (0.105, 0.158),
                                 (0.097, 0.160), (0.097, 0.171), (0.105, 0.173), (0.105, 0.183),
                                 (0.102, 0.185), (0, 0.185)], segs=52, mat=brass),
        CK.disc('bearing-seal', 0.0985, 0.164, 0.169, segs=48, mat=gun),
        CK.rbox('upper-plate', (-0.133, -0.140, 0.1845), (0.133, 0.131, 0.189),
                r=0.002, segs=seg(2, 1), mat=gun)],
        'house-base')
    # The upper bearing sits just behind the track centre under the new skirt. Lower the
    # bearing stack down onto its existing gear, keeping its rings engaged throughout.
    bearing_bottom = 0.1345
    crew.part('house-base', CK.xform(base, T(0, SWING_Y, bearing_bottom) @
              S(1, 1, (z0 + 0.002 - bearing_bottom) / (0.189 - bearing_bottom)) @ T(0, 0, -bearing_bottom)), 'deck')
    ring = CK.extrude('turntable', CK.gear_outline(60, 0.0805, 0.0855, 0.5, 0.35), 0.1235, 0.1345, mat=brass)
    crew.part('turntable', CK.xform(ring, T(0, SWING_Y, 0)), 'frame', smooth_angle=30.0)
    # Paired cast rails carry the slewing ring; their upswept ends leave clear space around
    # the visible spring shaft and its front bearing, as on the reference machine.
    rail_yz = [(-0.151, 0.066), (-0.141, 0.056), (-0.105, 0.057), (-0.052, 0.074),
               (0.100, 0.078), (0.118, 0.095), (0.116, 0.122), (-0.045, 0.122),
               (-0.075, 0.113), (-0.117, 0.088), (-0.147, 0.085)]
    rails = [CK.bevel(CK.extrude('chassis-rail', rail_yz, s * 0.054, s * 0.068, mat=gun, axis='X'),
                      0.002, segments=seg(2, 1)) for s in (-1, 1)]
    seat = CK.rbox('slew-seat', (-0.067, -0.039, 0.110), (0.067, 0.117, 0.125),
                   r=0.003, segs=seg(2, 1), mat=gun)
    nose = CK.xform(CK.lathe('drive-bearing', [(0.009, -0.024), (0.020, -0.024), (0.024, -0.021),
                    (0.024, 0.012), (0.019, 0.016), (0.019, 0.024), (0.009, 0.024)],
                    segs=24, mat=brass, close=True), T(-0.046, DRIVE_AXLE[1], DRIVE_AXLE[2]) @ R('Y', 90))
    crew.part('frame', CK.join([seat, nose, *rails], 'frame'), 'frame')
    crew.part('shafts', CK.join([
        CK.xform(CK.disc('shaft', 0.007, -0.111, 0.111, segs=16, mat=steel),
                 T(0, DRIVE_AXLE[1], DRIVE_AXLE[2]) @ R('Y', 90)),
        CK.xform(CK.disc('bogie-axle', 0.010, -TR_X, TR_X, segs=16, mat=steel),
                 T(0, TR_Y, TR_ZC) @ R('Y', 90))],
        'shafts'), 'frame', uv='swatch')
    crew.part('spring', CK.join([
        CK.sweep('spring', [(x, DRIVE_AXLE[1] + 0.011 * math.cos(t), DRIVE_AXLE[2] + 0.011 * math.sin(t))
                            for (x, t) in [(0.001 + 0.057 * k / 84, 2 * math.pi * 8 * k / 84)
                                          for k in range(84 + 1)]], 0.0019, segs=6, mat=brass)],
        'spring'), 'frame', uv='swatch')
    gear = CK.join([
        CK.xform(CK.extrude('gear', CK.gear_outline(32, 0.034, 0.038, 0.5, 0.3), -0.005, 0.005, mat=brass),
                 R('Y', 90.0)),
        CK.xform(CK.disc('hub', 0.015, -0.008, 0.008, segs=16, mat=brass, edge=0.0015), R('Y', 90.0))], 'gear')
    CK.xform(gear, T(*DRIVE_AXLE))
    crew.part('gear', gear, 'gear', smooth_angle=30.0)

    # ------------------------------------------------------------------ the tracks
    hp = TR_PITCH / 2 - 0.0011
    guide_x = TR_W - 0.014
    shoe = CK.join([
        CK.rbox('plate', (-TR_W, -hp, -0.0033), (TR_W, hp, 0.0028), r=0.0013, segs=1, mat=gun),
        CK.extrude('worn-cleat', [(-0.005, 0.0026), (0.005, 0.0026), (0.003, 0.0075), (-0.001, 0.0075)],
                   -TR_W + 0.0008, TR_W - 0.0008, mat=gun, axis='X'),
        CK.xform(CK.disc('link-pin', 0.0037, -TR_W, TR_W, segs=seg(8, 6), mat=gun),
                 T(0, hp - 0.0008, -0.0015) @ R('Y', 90)),
        CK.rbox('lug', (guide_x - 0.002, -0.007, -0.011), (guide_x + 0.002, 0.007, -0.0032), mat=gun),
        CK.rbox('lug', (-guide_x - 0.002, -0.007, -0.011), (-guide_x + 0.002, 0.007, -0.0032), mat=gun)], 'shoe')
    crew.template('shoe', shoe, smooth_angle=30.0, uv='swatch' if lite else 'smart')
    def spokes(n, r0, r1, w, half, phase=0.0, mat=brass):
        out = []
        for k in range(n):
            a = 2 * math.pi * k / n + phase
            sp = CK.rbox('spoke', (-half, -w / 2, r0), (half, w / 2, r1), r=min(0.0012, w * 0.2), segs=1, mat=mat)
            out.append(CK.xform(sp, Matrix.Rotation(a, 4, 'X')))
        return out

    # Brass drive casting: seven windows, full-depth teeth, a turned lip and a serviceable hub.
    gear_disc = CK.extrude('spro', CK.gear_outline(12, 0.052, 0.0604, 0.42, 0.28), -0.022, 0.022, mat=brass)
    cutter = CK.join([CK.xform(CK.disc('win', 0.0098, -0.032, 0.032, segs=14, mat=brass),
                                T(0.035 * math.cos(2 * math.pi * k / 7), 0.035 * math.sin(2 * math.pi * k / 7), 0))
                      for k in range(7)], 'windows')
    K.cut(gear_disc, cutter)
    spro = [CK.xform(gear_disc, R('Y', 90.0)),
            CK.xform(CK.ring('cast-lip', 0.0465, 0.049, 0.0218, 0.0234, segs=36, mat=brass), R('Y', 90)),
            CK.xform(CK.disc('hub', 0.020, -0.023, 0.028, segs=24, mat=brass, edge=0.0015), R('Y', 90.0)),
            CK.xform(CK.disc('bearing', 0.012, 0.0278, 0.032, segs=20, mat=steel, edge=0.001), R('Y', 90))]
    for k in range(6):
        a = 2 * math.pi * k / 6
        b = CK.disc('bolt', 0.0022, 0.0, 0.0014, segs=6, mat=steel)
        spro.append(CK.xform(b, R('X', math.degrees(a)) @ T(0.028, 0.0, 0.016) @ R('Y', 90.0)))
    crew.template('sprocket', CK.join(spro, 'sprocket'), smooth_angle=30.0)
    # the idler: a grooved brass rim on six spokes
    idl = [CK.xform(CK.lathe('idl', [(0.043, -0.023), (0.0575, -0.023), (0.0595, -0.0205), (0.0595, -0.005),
                                     (0.056, -0.002), (0.056, 0.002), (0.0595, 0.005), (0.0595, 0.0205),
                                     (0.0575, 0.023), (0.043, 0.023)], segs=40, mat=brass, close=True),
                    R('Y', 90.0)),
           CK.xform(CK.disc('hub', 0.017, -0.023, 0.0265, segs=24, mat=steel, edge=0.0015), R('Y', 90.0))]
    idl += spokes(6, 0.013, 0.045, 0.0085, 0.011)
    crew.template('idler', CK.join(idl, 'idler'), smooth_angle=30.0)
    # the road wheels: small brass rims on four spokes
    rol = CK.join([CK.xform(CK.lathe('rol', [(ROLLER_R - 0.005, -0.021), (ROLLER_R - 0.0015, -0.021), (ROLLER_R, -0.019),
                                             (ROLLER_R, 0.019), (ROLLER_R - 0.0015, 0.021), (ROLLER_R - 0.005, 0.021)],
                                     segs=20, mat=brass, close=True), R('Y', 90.0)),
                   CK.xform(CK.disc('hub', 0.007, -0.022, 0.024, segs=12, mat=steel), R('Y', 90.0))]
                  + spokes(4, 0.005, ROLLER_R - 0.004, 0.0045, 0.011), 'roller')
    crew.template('roller', rol, smooth_angle=30.0)
    upper = [CK.xform(CK.disc('return-drum', RETURN_R, -0.022, 0.022, segs=20, mat=gun, edge=0.001),
                      R('Y', 90)),
             CK.xform(CK.disc('return-rim', RETURN_R - 0.002, 0.0219, 0.024, segs=20, mat=brass), R('Y', 90)),
             CK.xform(CK.disc('bearing', 0.0065, 0.0239, 0.026, segs=8, mat=steel), R('Y', 90))]
    crew.template('return-wheel', CK.join(upper, 'return-wheel'), uv='swatch')
    front, back = TR_Y - TR_D / 2, TR_Y + TR_D / 2 - 0.058
    side_plate = CK.extrude('bogie', outline_along([(front, TR_ZC), (back, TR_ZC)], [0.018, 0.017], seg(10, 6)),
                            -0.003, 0.002, mat=brass, axis='X')
    CK.bevel(side_plate, 0.0014, segments=1)
    bolts = [CK.xform(CK.disc('end-cap', 0.0125, 0.0019, 0.006, segs=20, mat=brass, edge=0.001),
                      T(0, front, TR_ZC) @ R('Y', 90))]
    for y in (front, TR_Y - 0.050, TR_Y + 0.018, back):
        b = CK.disc('bolt', 0.0028, 0.0, 0.0018, segs=6, mat=steel)
        bolts.append(CK.xform(b, T(0.002, y, TR_ZC) @ R('Y', 90.0)))
    bar = CK.rbox('tension-slide', (0.002, front + 0.021, TR_ZC + 0.003),
                  (0.0045, front + 0.077, TR_ZC + 0.010), r=0.001, segs=1, mat=steel)
    crew.template('side-plate', CK.join([side_plate, bar] + bolts, 'side-plate'), smooth_angle=30.0)
    for side, sx in (('L', 1.0), ('R', -1.0)):
        x = sx * TR_X
        mir = (lambda M: MIRROR_X @ M) if sx < 0 else (lambda M: M)
        crew.place('sprocket', 'sprocket.' + side, mir(T(TR_X, TR_Y + TR_D / 2, TR_ZC)), name='sprocket-' + side.lower())
        crew.place('idler', 'idler.' + side, mir(T(TR_X, TR_Y - TR_D / 2, TR_ZC)), name='idler-' + side.lower())
        for k, y in enumerate(ROLLER_Y):
            crew.place('roller', 'roller.%s.%d' % (side, k + 1), mir(T(TR_X, y, ROLLER_Z)),
                       name='roller-%s-%d' % (side.lower(), k + 1))
        for k, y in enumerate(RETURN_Y):
            crew.place('return-wheel', 'return-wheel.%s.%d' % (side, k + 1), mir(T(TR_X, y, RETURN_Z)),
                       name='return-%s-%d' % (side.lower(), k + 1))
        crew.place('side-plate', 'track.' + side, mir(T(TR_X + 0.028, 0, 0)), name='plate-out-' + side.lower())
        crew.place('side-plate', 'track.' + side, mir(T(TR_X - 0.028, 0, 0) @ MIRROR_X), name='plate-in-' + side.lower())
        for i in range(TR_N):
            (y, z), al = loop_point((i + 0.5) * TR_PITCH)
            crew.place('shoe', 'shoe.%s.%02d' % (side, i + 1), T(x, y, z) @ Matrix.Rotation(al, 4, 'X'),
                       name='shoe-%s-%02d' % (side.lower(), i + 1))

    # ------------------------------------------------------------------ the arm
    # the carriage: a brass clevis holding the boom's pin and the boom cylinder's pin, inside the slot
    car = [CK.extrude('cheek', outline_along([B0, CYL['boom'][0]], [0.014, 0.011], 6), 0.0182, 0.0220, mat=brass, axis='X'),
           CK.extrude('cheek', outline_along([B0, CYL['boom'][0]], [0.014, 0.011], 6), -0.0220, -0.0182, mat=brass,
                      axis='X'),
           CK.rbox('footplate', (-0.024, -0.148, 0.174), (0.024, -0.078, 0.184), r=0.002, segs=1, mat=brass),
           pin(crew, 'pin', B0, 0.0065, 0.024), pin(crew, 'pin', CYL['boom'][0], 0.0054, 0.024)]
    crew.part('carriage', CK.join(car, 'carriage'), 'boom.base', smooth_angle=30.0)
    # the boom: a bent box arm, painted, with brass bosses at its pins and two hoses along its back
    boom = pressed_link('boom', [B0, KNEE, ELBOW], BOOM_HW, BOOM_T, paint, seg(8, 5))
    bparts = [boom, pin(crew, 'boss', B0, 0.013, BOOM_T + 0.0010, 'brass'),
              pin(crew, 'knee washer', KNEE, 0.0095, BOOM_T + 0.0011, 'brass'),
              pin(crew, 'knee cap', KNEE, 0.0054, BOOM_T + 0.0027, 'brass', 8),
              pin(crew, 'boss', ELBOW, 0.012, BOOM_T + 0.0016, 'brass'),
              pin(crew, 'pinE', ELBOW, 0.0068, BOOM_T + 0.0035)]
    # brackets for the cylinders' ends on the boom: two ears from each pin into the boom
    for at, anchor in ((CYL['boom'][1], (-0.154, 0.386)), (CYL['stick'][0], KNEE)):
        ol = outline_along([at, anchor], [0.0075, 0.011], 6)
        bparts.append(CK.extrude('ear', ol, 0.0062, 0.009, mat=paint, axis='X'))
        bparts.append(CK.extrude('ear', ol, -0.009, -0.0062, mat=paint, axis='X'))
        bparts.append(pin(crew, 'pin', at, 0.0036, 0.0102))
    hose_pts, hose_hw = [], []
    for t in np.linspace(0.08, 0.95, seg(16, 8)):
        if t < 0.5:
            u = t / 0.5
            p = np.array(B0) * (1 - u) + np.array(KNEE) * u
            hw = BOOM_HW[0] * (1 - u) + BOOM_HW[1] * u
        else:
            u = (t - 0.5) / 0.5
            p = np.array(KNEE) * (1 - u) + np.array(ELBOW) * u
            hw = BOOM_HW[1] * (1 - u) + BOOM_HW[2] * u
        hose_pts.append(p)
        hose_hw.append(hw)
    for xo in (-0.0085, 0.0085):
        pts = []
        for i, p in enumerate(hose_pts):
            d = hose_pts[min(i + 1, len(hose_pts) - 1)] - hose_pts[max(i - 1, 0)]
            d = d / np.linalg.norm(d)
            nrm = np.array([d[1], -d[0]])            # toward the boom's back (up and back)
            if nrm[1] < 0:
                nrm = -nrm
            q = p + nrm * (hose_hw[i] + 0.0022)
            pts.append((xo, q[0], q[1]))
        bparts.append(CK.sweep('hose', pts, 0.0032, segs=seg(8, 6), mat=rubber))
    if lite:
        # Keep the big painted web textured while the sub-texel pin bevels and hoses use their own metals.
        crew.part('boom-hardware', CK.join(bparts[1:], 'boom-hardware'), 'boom', uv='swatch')
        bparts = [boom]
    crew.part('boom', CK.join(bparts, 'boom'), 'boom', smooth_angle=30.0)
    # the stick
    stick = pressed_link('stick', [STICK_TOP, ELBOW, BUCKET], STICK_HW, STICK_T, paint, seg(8, 5))
    sparts = [stick, pin(crew, 'boss', BUCKET, 0.0105, STICK_T + 0.0008, 'brass'),
              pin(crew, 'pinT', STICK_TOP, 0.0038, 0.0102), pin(crew, 'pinK', CYL['bucket'][0], 0.0036, 0.0102)]
    ear = outline_along([CYL['bucket'][0], (-0.342, 0.512)], [0.008, 0.009], 6)
    sparts.append(CK.extrude('ear', ear, 0.0062, 0.009, mat=paint, axis='X'))
    sparts.append(CK.extrude('ear', ear, -0.009, -0.0062, mat=paint, axis='X'))
    # The two hose tails turn round the elbow and follow the outside of the dipper down to the ram.
    for side in (-1, 1):
        hose = [(side * 0.012, ELBOW[0], ELBOW[1]), (side * 0.019, -0.322, 0.509),
                (side * 0.020, -0.337, 0.520), (side * 0.020, -0.348, 0.513),
                (side * 0.019, -0.358, 0.496), (side * 0.017, -0.369, 0.489),
                (side * 0.009, CYL['bucket'][0][0], CYL['bucket'][0][1])]
        sparts.append(CK.sweep('ram return line', hose, 0.0024, segs=seg(8, 6), mat=rubber))
    crew.part('stick', CK.join(sparts, 'stick'), 'stick', smooth_angle=30.0)
    # A backhoe's mouth points toward its tracks. The cutting edge reaches well past the
    # sloped cheeks, so its teeth break the side silhouette even when the camera sees its heel.
    py, pz = BUCKET
    cross_section = [(0.022, -0.019), (-0.006, -0.017), (-0.033, -0.022), (-0.047, -0.039),
                     (-0.051, -0.061), (-0.044, -0.081), (-0.025, -0.096), (-0.001, -0.101),
                     (0.023, -0.100), (0.052, -0.103)]
    controls = [np.array((py + y, pz + z)) for y, z in cross_section]
    curve = []
    for i, (p1, p2) in enumerate(zip(controls, controls[1:])):
        p0, p3 = controls[max(0, i - 1)], controls[min(i + 2, len(controls) - 1)]
        for k in range(seg(3, 2)):
            u = k / seg(3, 2)
            curve.append(0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u**2
                                + (-p0 + 3 * p1 - 3 * p2 + p3) * u**3))
    curve.append(controls[-1])
    outward = []
    for i in range(len(curve)):
        tangent = curve[min(i + 1, len(curve) - 1)] - curve[max(0, i - 1)]
        outward.append(np.array((tangent[1], -tangent[0])) / np.linalg.norm(tangent))

    bsteel = crew.mat('worn-steel')        # the bucket: weathered, darker than the polished rods
    # Constant wall thickness, including the curved heel. Each cheek flares toward the mouth.
    bw = 0.055
    inner = [p - n * 0.0038 for p, n in zip(curve, outward)]
    back = CK.extrude('rolled scoop', curve + inner[::-1], -bw, bw, mat=bsteel, axis='X')
    cheek = curve + [np.array((py + 0.045, pz - 0.090)), np.array((py + 0.018, pz - 0.038))]
    bucket_shell = [back]
    for side in (-1, 1):
        plate = CK.extrude('scoop cheek', cheek, side * (bw - 0.001), side * (bw + 0.0035),
                           mat=bsteel, axis='X')
        bucket_shell.append(CK.bevel(plate, 0.0012, 1, 32.0))
    for part in bucket_shell:
        for vertex in part.data.vertices:
            _, y, z = vertex.co
            vertex.co.x *= 1.0 + (y - py) * 1.1 - (z - pz) * 0.58

    # Raised replaceable runners protect the outer heel; their ends feather into the plate.
    for x in (-0.034, 0.0, 0.034):
        first, last = 3 * seg(3, 2), 8 * seg(3, 2)
        section = curve[first:last + 1]
        normals = outward[first:last + 1]
        outside = [p + n * min(0.0045, 0.001 + i * 0.002, 0.001 + (len(section) - i - 1) * 0.002)
                   for i, (p, n) in enumerate(zip(section, normals))]
        inside = [p - n * 0.0007 for p, n in zip(section, normals)]
        runner = CK.extrude('heel runner', outside + inside[::-1], x - 0.0045, x + 0.0045, mat=bsteel, axis='X')
        bucket_shell.append(CK.bevel(runner, 0.0008, 1, 35.0))
    # The narrower tool tips up four degrees on its ears in the working pose. Keep the
    # cutting tooth and scoop markers on the transformed steel throughout the dig stroke.
    bowl_mount = T(P3(BUCKET)) @ R('X', 4.0) @ S(0.88, 0.78, 0.78) @ T(-P3(BUCKET))
    crew.part('bucket', CK.xform(CK.join(bucket_shell, 'bucket'), bowl_mount), 'bucket',
              smooth_angle=32, importance=1.5)

    # Four broad teeth taper in both width and thickness. The lip and mounting ears are separate
    # steel castings on the same joint as the bowl and never occlude its open mouth.
    lip = curve[-1]
    cutter = [(py + 0.037, pz - 0.097), (py + 0.060, pz - 0.102),
              (py + 0.063, pz - 0.107), (py + 0.036, pz - 0.106)]
    bucket_parts = [CK.bevel(CK.extrude('cutting edge', cutter, -0.063, 0.063, mat=bsteel, axis='X'),
                             0.0010, 1, 30.0)]
    tooth_y, tooth_z = lip[0] + 0.038, lip[1] - 0.006
    for x in (-0.051, -0.017, 0.017, 0.051):
        outline = [(lip[0] - 0.005, lip[1] + 0.007), (lip[0] + 0.011, lip[1] + 0.007),
                   (tooth_y, tooth_z + 0.0016), (tooth_y, tooth_z - 0.001),
                   (lip[0] + 0.009, lip[1] - 0.004), (lip[0] - 0.005, lip[1] - 0.003)]
        tooth = CK.extrude('tooth', outline, x - 0.0090, x + 0.0090, mat=bsteel, axis='X')
        for vertex in tooth.data.vertices:
            if vertex.co.y > tooth_y - 0.001:
                vertex.co.x = x + (vertex.co.x - x) * 0.50
        bucket_parts.append(CK.bevel(tooth, 0.0006, 1, 35.0))

    bucket_parts = [CK.xform(part, bowl_mount) for part in bucket_parts]
    pin2 = (py - 0.020, pz - 0.005)
    lug = [(py + 0.014, pz - 0.020), (py + 0.007, pz + 0.006), (py, pz + 0.009),
           (py - 0.025, pz + 0.003), (py - 0.031, pz - 0.005), (py - 0.032, pz - 0.024)]
    for side in (-1, 1):
        plate = CK.extrude('welded top lug', lug, side * 0.0154, side * 0.0197, mat=bsteel, axis='X')
        bucket_parts.append(CK.bevel(plate, 0.0010, 1, 35.0))
        cheek = outline_along([CYL['bucket'][1], pin2], [0.009, 0.0085], seg(7, 5))
        bucket_parts.append(CK.extrude('orange curl lever', cheek, side * 0.008, side * 0.012, mat=paint, axis='X'))
    bucket_parts.extend([pin(crew, 'hinge pin', BUCKET, 0.0051, 0.0218), pin(crew, 'lever pin', pin2, 0.0048, 0.0215),
                         pin(crew, 'ram pin', CYL['bucket'][1], 0.006, 0.014, 'brass')])
    # The narrow bolt, tooth and lug bevels are smaller than an atlas texel. Give each metal a
    # solid swatch here; the broad scoop cheeks and runners keep their full worn-steel bake.
    crew.part('bucket-fittings', CK.join(bucket_parts, 'bucket fittings'), 'bucket', smooth_angle=32, uv='swatch')
    # the cylinders: a brass barrel from one pin toward the other, a steel rod back from the other
    for c, (p0, p1, rb, rr) in CYL.items():
        a, b = P3(p0), P3(p1)
        d = (b - a).length
        # Measured across all moves. Each rod stays inside its sleeve at full reach
        # and clears the closed end of the casting at full curl.
        sleeve, rod_length = {'boom': (0.58, 0.60), 'stick': (0.59, 0.61), 'bucket': (0.64, 0.80)}[c]
        lb, lr = sleeve * d, rod_length * d
        barrel = CK.join([
            CK.lathe('tube', [(0.0, 0.006), (rb - 0.0008, 0.006), (rb + 0.0015, 0.0075),
                              (rb + 0.0015, 0.0115), (rb, 0.013), (rb, lb - 0.008), (rb + 0.0016, lb - 0.0065),
                              (rb + 0.0016, lb - 0.0014), (rb - 0.0005, lb), (0.0, lb)], segs=18, mat=brass),
            CK.ring('rod seal', rr * 0.95, rr + 0.0019, lb - 0.0002, lb + 0.0011, segs=14, mat=gun),
            CK.rbox('clevis', (-0.0045, -0.0055, -0.002), (0.0045, 0.0055, 0.0075), r=0.0015, segs=1, mat=brass),
            CK.xform(CK.disc('eye', 0.0045, -0.0045, 0.0045, segs=12, mat=steel), R('Y', 90.0))], 'barrel')
        rod = CK.join([
            CK.lathe('rod', [(0.0, 0.004), (rr, 0.004), (rr, lr), (0.0, lr)], segs=12, mat=steel),
            CK.xform(CK.disc('eye', 0.0045, -0.004, 0.004, segs=12, mat=steel), R('Y', 90.0)),
            CK.rbox('end', (-0.0035, -0.0035, -0.001), (0.0035, 0.0035, 0.0055), r=0.0012, segs=1, mat=steel)], 'rod')
        # the parts are built up +Z from their own pin with their pin axis along X: place them on the line
        up = (b - a).normalized()
        Mb = CP.mat_from_frame(a, (1.0, 0.0, 0.0), np.cross(up, (1.0, 0.0, 0.0)), up)
        Mr = CP.mat_from_frame(b, (1.0, 0.0, 0.0), np.cross(-up, (1.0, 0.0, 0.0)), -up)
        # The light copy's picture is half the size: at the same share a rod's sides were each under half a texel
        # wide and its baked shade came out as three flat strips. Four times the share there gives the full copy's
        # detail. (A 12-sided rod's sides meet at exactly 30 degrees, so its smoothing angle is set clear of that.)
        fine = 4.0 if crew.lite else 1.0
        crew.template('cyl-%s-barrel' % c, barrel, smooth_angle=30.0, importance=fine)
        crew.template('cyl-%s-rod' % c, rod, smooth_angle=40.0, importance=fine)
        crew.place('cyl-%s-barrel' % c, 'cyl.%s.barrel' % c, Mb)
        crew.place('cyl-%s-rod' % c, 'cyl.%s.rod' % c, Mr)

    # ------------------------------------------------------------------ markers, collision, rig data
    top = float(skin.wrk[:, 2].max())
    crew.marker('carry-spot', 'cowl', (0.0, COWL_C[1], top), 'where a carried thing sits, on the top socket',
                out=(0.0, 0.0, 1.0))
    crew.marker('chirp', 'cowl', (0.0, COWL_C[1] - COWL_H[1], COWL_C[2] + 0.026),
                'where its voice comes from: the slot above the boom')
    crew.marker('bucket-tip', 'bucket', bowl_mount @ Vector((0.017, tooth_y, tooth_z)), 'where a cutting tooth bites the ground')
    crew.marker('scoop', 'bucket', bowl_mount @ Vector((0.0, py - 0.010, pz - 0.077)), 'inside the bucket: where a scoop of earth sits',
                out=(0.0, 1.0, 0.0))
    # The driving footprint follows the wide track shoes. The swinging arm stays outside the body hull.
    tread_tip = TR_D / 2 + TR_ZC
    crew.collision((-(TR_X + TR_W), TR_Y - tread_tip, 0.0), (TR_X + TR_W, TR_Y + tread_tip, top))
    mounts = CP.fold_mounts(crew, skin, 'cowl')
    crew.data.update({
        'note': ('Look C body 2, the mini digger (digs), burnt orange. Built on the shared Gearling parts '
                 '(tools/art/gearling-crew/crew_parts.py): the cover is the 20 cm block\'s own skin warped; '
                 'its front slot is the front face\'s seam opened.'),
        'eyes': eyes,
        'clasp': clasp,
        'fold': {'mounts': mounts,
                 'block_box_m': {'note': ('the folded block as drawn: the cube to its caps, the bezel eyes 11.8 mm '
                                          'proud of the front (the engine checks measure it)'),
                                 'min': [-0.1, 0.0, -0.1], 'max': [0.1, 0.2, 0.1118]},
                 'sockets': {'top': [0.0, 0.2, 0.0], 'bottom': [0.0, 0.0, 0.0]}},
        'track': {'shoes': TR_N, 'pitch_m': round(TR_PITCH, 6), 'loop_m': round(TR_LOOP, 6), 'radius_m': TR_R,
                  'centres_m': round(TR_D, 6), 'axle_y_m': TR_ZC, 'x_m': TR_X, 'roller_radius_m': round(ROLLER_R, 6),
                  'sprocket_turns_a_loop': TR_K, 'roller_turns_a_loop': round(TR_LOOP / (2 * math.pi * ROLLER_R)),
                  'return_rollers': len(RETURN_Y), 'return_turns_a_loop': round(TR_LOOP / (2 * math.pi * RETURN_R)),
                  'note': 'shoe.<side>.NN rests at loop_s = (NN - 0.5) * pitch; s runs forward along the top'},
        'cylinders': [{'barrel': 'cyl.%s.barrel' % c, 'rod': 'cyl.%s.rod' % c} for c in CYL],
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


def main(argv):
    out_dir, raw, tex, poses, views = None, None, None, None, None
    flags = set()
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ('--raw', '--tex', '--preview', '--views'):
            i += 1
            if a == '--raw':
                raw = argv[i]
            elif a == '--tex':
                tex = int(argv[i])
            elif a == '--preview':
                poses = argv[i]
            else:
                views = argv[i].split(',')
        elif a.startswith('--'):
            flags.add(a)
        elif out_dir is None:
            out_dir = a
        i += 1
    if out_dir is None:
        raise SystemExit('usage: digger.py -- OUT_DIR [--lite] [--raw RAW] [--rig-only] [--preview POSES.json]')
    os.makedirs(out_dir, exist_ok=True)
    crew = build(lite='--lite' in flags, tex=tex)
    rep = crew.report()
    rep['skin'] = crew.skin.report()
    print('digger:', json.dumps(rep))
    if '--rig-only' in flags:
        preview_rig(crew, os.path.join(out_dir, 'preview-rig.json'))
        return
    if poses:
        render_shots(crew, out_dir, poses)
        return
    if views or '--build-only' in flags:
        crew.preview(os.path.join(out_dir, 'digger-{view}.png'), views=views or ['hero', 'front', 'side', 'back'],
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
