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
  core (the whole body) > cowl (the shell's joint) > eye mounts, eyes, lids, clasps, hooks; and core > works (the
  clockwork under the cover and the legs' hangers: it draws in for the fold) > four legs, named fl, fr, rl, rr (front
  or rear, its own left or right). Each leg: thigh (the two brass links from the hanger's pivot out to the knee) >
  shin (the channel link and its sleeve) > foot (the steel rods that slide in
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
# Midnight blue (sRGB) as Look C paints body 5's cover: a dusty, greyed blue. Matched in the engine's own picture
# at the design camera (run/shoot.zsh), over the pixels that are paint in the picture and in the model alike: the
# picture's mean there is sRGB 75, 86, 98, and this number shows as the same. (A number matched in Blender's design
# render, 0.225, 0.230, 0.252, came out grey in the engine: 67, 69, 74.)
PAINT = (0.255, 0.2925, 0.3408)
IRIS = (0.50, 0.33, 0.16)          # its amber-brown iris
# The digger's paint and old-brass recipes (paint_kit.py; see digger.py for what each number does), with three
# things this body's picture shows differently. The paint darkens low down toward its own blue-black, not a warm
# brown. Its wear is pale: Look C's scuffs and the worn edge of the band read sRGB 112, 116, 124 (the marks more
# than 20 levels lighter than the paint round them), so the metal under the chips and scratches is a pale blue-grey
# where the digger's is dark. And the shade in its creases is blue-black, where the kit's dirt is brown.
LESSON_PAINT = dict(variation=0.2, var_scale=30.0, paint_rough=(0.46, 0.58), low_tint=(0.62, 0.64, 0.68, 1.0),
                    low_amount=0.7, dirt=PK.srgb(34, 36, 44), dirt_amount=1.0, dirt_low=0.35,
                    metal=PK.srgb(138, 141, 148), metal_metallic=0.6, metal_rough=0.5, scratch_rough=0.5,
                    scratch_amount=0.45, dirt_small=1.7, flat_margin=0.06, chip_scale=40.0, wear=1.1,
                    chip_strength=2.4)
# The digger's old brass taken to Look C's darker bronze on this body, matched in the engine's picture as the paint
# is: the picture's bronze reads sRGB 104, 83, 58 over the pixels that are brass in both, and these show as 104, 84,
# 58. They are greyer than the picture's pixels because the engine's tone curve deepens a colour's lowest channel.
LESSON_BRASS = dict(brass=PK.srgb(160, 135, 108), tarnish=PK.srgb(107, 96, 79), grime=PK.srgb(43, 39, 34),
                    brass_rough=(0.48, 0.64), tarnish_rough=0.72, edge_bright=0.18, edge_rough=0.42,
                    crease_amount=0.25, tarnish_amount=1.0, tarnish_base=0.62, tarnish_metallic=0.40,
                    grime_metallic=0.30)
# The lids are the same brass, kept clean: a lid wipes itself with every blink, and grain or a patch on it reads
# as a stain across the eye when it shuts.
LESSON_LID = dict(LESSON_BRASS)
# A little surface texture, as the digger has (the skill's references/texture.md): fine grain, soft patches and a
# few specks, tone only, so the colours above stay. The paint's shares are half as much again as the digger's
# because this paint is darker, and a share of a darker tone is fewer levels in the picture.
LESSON_PAINT.update(grain=0.12, grain_scale=250.0, mottle=0.12, mottle_scale=75.0, speck_amount=1.0,
                    speck_scale=130.0, speck_cut=0.72)
LESSON_BRASS.update(grain=0.20, grain_scale=250.0, mottle=0.10, mottle_scale=75.0)
# The spring housings' broad faces, in the same old brass taken darker. A broad flat face has no crease for the
# recipe's tarnish to settle in, so it showed the clean brass: sRGB 173, 146, 112 in the engine's picture, where Look C
# paints the front leg's housing 114, 91, 58 (the stage inspectors' patches). These are that brass and its tarnish at
# 0.43, 0.40 and 0.30 of their linear red, green and blue.
LESSON_HOUSING = dict(LESSON_BRASS, brass=PK.srgb(108, 88, 60), tarnish=PK.srgb(71, 61, 42))
METAL_GRAIN = {'worn-steel': (0.16, 220.0), 'dark-iron': (0.30, 220.0)}      # the polished rods stay smooth

# Every size below is read from Look C's top panel at 1.040 mm a pixel (the digger as built against "2 . Digs" in
# the same panel), through the camera fitted to the four footpads (run/examples/hopper/camera.json).
# The cover (work shape): a bowler-hat dome, round-cornered in plan, its wall rolling into a round crown. Fitted to
# the picture's outline (run/examples/hopper/dome_fit.py: 1.5 px at worst, 0.6 px rms). One view cannot tell its
# width from its depth, so three more readings settle them: the clasp plate's place (the wall at the sides), the
# socket ring and the band round the foot (the middle, 6 mm behind the legs' axis) and the eyes' tubes (the front).
COWL_C = (0.0, 0.006, 0.265)       # the plan's middle, at the clasp plates' height
COWL_H = (0.101, 0.097, 0.047)     # half the width, half the depth, and from the centre down to the foot
COWL_SHAPE = dict(r_front=0.0545, r_back=0.0565, z0=0.222, z_top=0.3248, p=4.02, q=2.0, lean=0.0096,
                  side_k=1.05, lift=1.5, swell=(0.007, 0.224, 0.250, 0.262, 0.305))
# `swell`: the front wall leans out above the band. Look C's eyes stand on short tubes (at 16x: 5 to 7 mm long on
# their inner sides), which puts the wall at the eyes' height 7 mm in front of the foot's own line; the band's
# place in the picture fixes the foot (its under edge fits within a pixel), and from the picture's camera the far
# eye hides the swell's own outline, so the fitted outline stands. It fades out slowly above the eyes (gone by
# 0.305 m: a quick fade left a brow line over both eyes; this one adds a pixel to the outline at most).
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
# which leaves a band of white under the lid here: the first check's "sad" read. EYE_GAZE_IN is each eye's own turn
# toward the other (below zero: outward): Look C's two eyes do not sit alike (rows across each eye at 8x: the near
# eye's outer white is 59 px wide and its pupil's middle 138 px from the opening's outer edge; the far eye's 52 and
# 125): the near eye's rows ask for 1.5 degrees toward the body's left and the far eye's for 0.8. The game's look
# rule needs the two rest lines side by side, as the kit's eyes are (with rest lines 0.7 degrees apart the engine's
# `eyes` check failed for every target past a limit), so both eyes rest turned by the mean of the two, 1.15 degrees
# toward the body's left: 0.35 degrees from each eye's own reading, about a pixel at 8 times.
EYE_X, EYE_Y, EYE_Z = 0.0455, -0.08743, 0.25616
EYE_TILT = 8.0
EYE_GAZE_UP = 5.5
EYE_GAZE_IN = {'L': -1.15, 'R': 1.15}
# The kit's bezel eye at the size Look C draws on this body: the opening 42 mm across (32 px wide in the crop, seen
# 38.6 degrees round) in a slim collar 5 mm wide, the iris 0.62 of the opening and the pupil half the iris (the
# digger's proportions are 0.6 and a half), the lids resting at the same 12.8%, the lower lid's rim only just
# showing so that the ball fills its ring.
# The ring's outside (out_r) is nearly the smallest the kit's housing allows round this ball (25.6 mm): Look C's
# rims measure 51 mm across. (The kit's housing is then a ball 30.5 mm in radius about the eye's own centre; a
# thinner house_wall cannot make it smaller, because the kit lines the lids' hollow by distance from that centre.)
EYE_GEO = dict(screws=0, rest_cover=0.128, lower_open=-47.0, lower_share=0.30, r=0.0271, open_r=0.0212, out_r=0.0257,
               crest_above_lip=0.0024, crown_round=0.36, iris_deg=29.0, pupil_deg=15.5, iris_depth=0.0026)
# The clasp plates (the kit's, 70 mm). The cover's side is upright at a plate's foot and has rolled 18 mm in at its
# top, so each plate leans CLASP_LEAN with the wall (Look C's lean too) and its middle sits CLASP_IN inside the
# cover's own surface: the flat pad under it then meets the cover within 3 mm at its top and foot, as a pressed
# flat, instead of standing out as a brow over the plate. TubeSkin joins the bottom of that flat to the band.
CLASP_LEAN, CLASP_IN = 11.5, 0.0065
CLASP_PAD = (0.0362, 0.062)
# Each eye stands on its own short painted tube with a soft fillet into the cover (Look C: the near eye's tube shows
# about 14 mm long on its outer side, and the cover's front wall shows between the two tubes). The kit blends the
# flat pad under a bezel into the cover over 17 mm, which joins this body's two pads into one muzzle: here the blend
# is EYE_TUBE[0] wide. That alone cuts in under the eye's brass housing (the ball's centre lies only 4 mm inside the
# cover's front wall, so the housing's round back, 30.5 mm in radius, stands out of the wall): so the skin is also
# held outside a tube round each eye's axis, as wide as the pad at the pad's edge and EYE_TUBE[1] wider from
# EYE_TUBE[2] behind it (which clears the housing by half a millimetre), with a fillet of EYE_TUBE[3] where the tube
# meets the cover. The rings of skin points round each eye go out to EYE_TUBE[4] beyond the pad's edge, EYE_TUBE[5]
# apart, so the tube and its fillet are drawn finely.
EYE_TUBE = (0.007, 0.0038, 0.0117, 0.002, 0.0125, 0.00125)
# Look C's seams on this cover: two lap seams over the top from side to side, one in front of the socket and one
# behind it (world y where each crosses the body's middle; read through the fitted camera at seven and more points
# along each), and a level seam along each side between them, through the clasp plate's middle. The front lap bows
# back over the crown: it lies LAP_BOW[0] * |x| ** LAP_BOW[1] in front of its middle (21 mm at the cover's sides,
# so it comes down each side 61 mm in front of the body's middle; the picture's seam lies within 4 mm of that
# curve all the way). Small dull rivets stand in pairs along the laps (each head 5 mm across; six heads sampled
# on the picture read sRGB 94, 97, 103 on average, grey beside the paint round them):
# (radius, height, how far each row is from the seam, how far apart along it, the lowest one above the band).
LAP_Y = (-0.040, 0.0565)
LAP_BOW = (6.48, 2.5)
LAP_RIVET = (0.0024, 0.0015, 0.0062, 0.0187, 0.007)
# The heads' own dull iron and the seam line's own shade (sRGB). In the engine's light the kit's polished steel
# heads came out nearly white (163, 177, 179 over the same six heads) and its black seam line read as drawn on: the
# picture's line is the paint's own colour in deep shade.
RIVET_IRON = (0.378, 0.385, 0.408)
SEAM_SHADE = (0.13, 0.155, 0.21)
# Look C stands in a pale room. The studio's floor is a 0.30 grey and its backdrop 0.42, which leaves the works under
# the cover in a dark, sky-blue shade the picture does not have: for the design shots alone the floor (first: it is
# what lights those parts from below) and the backdrop (second) are as pale as the picture's. The light is still the
# studio's sun and blue sky, which the paint's colour is set under (in a white light this paint reads grey), so a
# dark part in the shade still reads a little blue here.
DESIGN_ROOM = (0.80, 0.78)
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
    """The hopper's clips: lengths (whole frames at 30 a second) and what the game needs to play them. It gets about
    by hopping, all four pads together, so each getting-about clip is one hop: stance_frames with its pads on the
    floor, then flight_frames in the air. The time in the air sets the height (g t^2 / 8), and clips/hopper.mjs
    takes both counts from here."""
    def hop(stance, flight, what, **more):
        air = flight / 30.0
        return dict({'length': (stance + flight) / 30.0, 'loop': True}, stance_frames=stance, flight_frames=flight,
                    hop_height_m=round(9.81 * air * air / 8.0, 4), what=what, **more)

    takeoff, air = 24, 18                                   # the jump's frames: it leaves the floor, and its flight
    t = {
        'idle': {'length': 6.0, 'loop': True, 'what': 'stands on its four pads: breathes on its springs and looks '
                                                      'round slowly, the cover leading'},
        'hop': hop(4, 7, 'gets about: hops forward in place, all four pads together; play it faster to go faster',
                   ground_speed_mps=0.25),
        'turn.left': hop(4, 7, 'turns on the spot to its left in small hops, the cover leading', turn_deg_per_s=78.7),
        'turn.right': hop(4, 7, 'turns on the spot to its right', turn_deg_per_s=78.7),
        'follow': hop(3, 8, 'follows the child: keen, higher hops, leaning in and looking up', ground_speed_mps=0.35),
        'hold': {'length': 1.0, 'loop': True, 'what': 'stops and holds perfectly still to be counted'},
        'fold': {'length': 3.4, 'loop': False, 'ends_in': 'block', 'what': 'packs down into its 20 cm block'},
        'unfold': {'length': 3.0, 'loop': False, 'starts_in': 'block', 'what': 'opens out of the block'},
        'clasp': {'length': 1.2, 'loop': False, 'starts_in': 'block', 'ends_in': 'block',
                  'what': 'the block swings its hooks out to link with its neighbours'},
        'unclasp': {'length': 1.0, 'loop': False, 'starts_in': 'block', 'ends_in': 'block',
                    'what': 'the hooks fold back down'},
        'lap': hop(3, 5, 'runs laps in the bead wheel: quick low hops, head down', ground_speed_mps=0.35),
        'happy': {'length': 2.4, 'loop': False, 'what': 'a happy reaction: three little hops on the spot, turning '
                                                       'one way and the other, the cover wagging, smiling eyes'},
        'jump': {'length': 80 / 30.0, 'loop': True, 'takeoff_s': takeoff / 30.0, 'land_s': (takeoff + air) / 30.0,
                 'jump_height_m': round(9.81 * (air / 30.0) ** 2 / 8.0, 4),
                 'what': 'its skill: winds its springs down, jumps high, lands on them and settles'},
        'blink': {'length': 16 / 30.0, 'loop': False, 'what': 'both eyes blink (the game also blinks them itself)'},
    }
    return t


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


def mapped_wire(name, pts, radius, segs, mat, strip):
    """CK.sweep's round wire with a map of its own, in metres (for uv='keep'): along a strip is along the wire, down
    it is round the wire; the wire is cut into strips of `strip` steps set one above the other, and its two ends are
    small round patches under them. A coil's turns lie over each other in every projection, so the finish cannot
    unwrap one by itself."""
    ob = CK.sweep(name, pts, radius, segs=segs, mat=mat)
    me, n = ob.data, len(pts)
    run = [0.0]
    for a, b in zip(pts, pts[1:]):
        run.append(run[-1] + math.dist(a, b))
    around = 2.0 * math.pi * radius
    uvs = [None] * len(me.loops)
    for poly in me.polygons:
        f = poly.index
        if f < (n - 1) * segs:                              # the tube: ring i to ring i + 1, side j to side j + 1
            i, j = divmod(f, segs)
            q = i // strip
            for li in poly.loop_indices:
                ring, side = divmod(me.loops[li].vertex_index, segs)
                if side == 0 and j == segs - 1:
                    side = segs
                uvs[li] = (run[ring] - run[q * strip], around * (1.25 * q + 1.0 - side / segs))
        else:                                               # an end
            end = f - (n - 1) * segs
            for li in poly.loop_indices:
                a = 2.0 * math.pi * (me.loops[li].vertex_index % segs) / segs
                uvs[li] = (radius * (1.5 + 3.0 * end + math.cos(a)),
                           -radius * (1.5 + (-1.0 if end else 1.0) * math.sin(a)))
    CK.set_loop_uv(me, uvs)
    return ob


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
    housing = own_lesson(crew, 'housing-brass', 'lesson-brass', LESSON_HOUSING)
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
        knuckle(crew, 'lug', LUG, 0.009, 0.0052, washer=0.0063, boss=0.003, washer_h=0.0006, screw_h=0.0008),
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
        block('shin-face', 0.018, s1, lambda s: wide(s) - 0.0022, lambda s: wide(s) + 0.0002, 0.0123, housing),
        block('shin-back', 0.044, s1, lambda s: -wide(s) - 0.0002, lambda s: 0.0022 - wide(s), 0.0123, housing),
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
    crew.template('spring-wire', CK.xform(mapped_wire(
        'spring-wire', CK.helix_pts(cr, coil_top, coil_len, turns, per_turn=seg(16, 9)), cw, seg(8, 5), coil_steel,
        seg(16, 9)), frame), uv='keep')
    crew.template('spring', CK.xform(CK.join([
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
            # the stay's rod (0.25 to 0.9 of its rest length) must keep its inner end inside the barrel (0.07 to 0.5)
            'stay_rest_m': round(stay_len, 6), 'stay_range_m': [round(stay_len * 0.82, 6), round(stay_len * 1.25, 6)]}


def plan_gauge(x, y, hx, hy, rf, rb, hyf=None):
    """1 on the cover's plan outline (a rectangle hx by hy with round corners: rf in front, rb behind; its front
    half hyf deep where that is given) and in proportion inside it."""
    ax, ay = np.abs(x), np.abs(y)
    r = np.where(y < 0, rf, rb)
    if hyf is not None:
        hy = np.where(y < 0, hyf, hy)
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

    `swell` (how much, from, full by, held to, gone by: world heights) makes the plan's front half that much
    deeper between those heights: the front wall leans out above the foot and is back on the shoulder's own line
    above.
    """

    def __init__(self, c, h, r_front, r_back, z0, z_top, p, q, lean=0.0, side_k=0.0, lift=1.0, swell=None):
        super().__init__(c, h, r_front, 0.0, 0.0)
        self.r_front, self.r_back, self.z0, self.z_top, self.p, self.q = r_front, r_back, z0, z_top, p, q
        self.lean, self.side_k, self.lift, self.swell = lean, side_k, lift, swell

    def front(self, z):
        """The plan's front half depth at the world height z (see `swell`)."""
        if not self.swell:
            return self.h[1]
        more, z_a, z_b, z_c, z_d = self.swell
        z = np.asarray(z, dtype=np.float64)
        return self.h[1] + more * CP.smoothstep(z_a, z_b, z) * (1.0 - CP.smoothstep(z_c, z_d, z))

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
        side = (plan_gauge(x, y, hx, hy, self.r_front, self.r_back, self.front(z)) - self.shrink(z)) * hx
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


def turn_eyes_in(crew, eyes, turns):
    """Rest each eye turned in toward the other about its own up line by its own angle in `turns` (degrees; below
    zero is out), as Look C draws them: this turns the ball's copies on each eye joint and the rig map's forward
    line. The kit's eyes rest side by side and the game's look rule counts on it, so the two turns must be one turn
    of both eyes to the same side (L's angle is minus R's)."""
    if abs(turns['L'] + turns['R']) > 1e-9:
        raise ValueError('the eyes must rest side by side: L %r and R %r are not one turn to one side'
                         % (turns['L'], turns['R']))
    for side, sx in (('L', 1.0), ('R', -1.0)):
        deg = turns[side]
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
    """Look C's clasp on this body's plates, round the kit's own hook and keeper (which stay as they are, so blocks
    clasp as the digger's do). Fixed to the plate: a squared frame round the hook's upper half, open at its top,
    where two squared blocks box in the kit's hinge knuckles; its foot is low where the hook crosses it. On the
    hook: a squared cap over its own knuckle, a raised latch and a round finger tab at its end. Up the plate from
    its middle the frame's foot stands at -3.1 mm and the blocks' tops at 21.0 mm: 24.1 mm in all, the length Look
    C's hasp measures (its frame's foot 5 mm down, its hinge block 19 mm up, its tab 28 mm down), and it is 26 mm
    wide, as the picture's is. The kit's hinge stands 18 mm up its plate and its knuckles are 5.4 mm across, so the
    frame sits 2 to 4 mm higher than the picture's. All of it stays inside the plate's recess."""
    brass = crew.mat('brass')
    ha, hb, sink = CP.CLASP['hook_a'], CP.CLASP['hinge_b'], CP.CLASP['sink']
    x0, x1, y0, y1, bar = ha - 0.0130, ha + 0.0130, -0.0031, hb - 0.0030, 0.0028
    z0, z1, z_low, n = 0.0004, 0.0035, 0.0011, 5

    def u_path(inset, r):
        """Down the left arm, along the foot and up the right arm, `inset` inside the frame's outline. The foot's
        middle has four more points: the step down under the hook."""
        xa, xb, ya = x0 + inset, x1 - inset, y0 + inset
        cut = [(x, ya) for x in (ha - 0.0070, ha - 0.0059, ha + 0.0059, ha + 0.0070)]
        return ([(xa, y1)] + CK.arc_pts(xa + r, ya + r, r, 180.0, 270.0, n) + cut
                + CK.arc_pts(xb - r, ya + r, r, 270.0, 360.0, n) + [(xb, y1)])

    outer, inner = u_path(0.0, 0.0036), u_path(bar, 0.0008)
    m = len(outer)
    low = lambda q: z_low if q in (n + 3, n + 4) else z1
    verts = ([(x, y, z0) for x, y in outer] + [(x, y, low(q)) for q, (x, y) in enumerate(outer)]
             + [(x, y, z0) for x, y in inner] + [(x, y, low(q)) for q, (x, y) in enumerate(inner)])
    faces = [(0, m, 3 * m, 2 * m), (m - 1, 3 * m - 1, 4 * m - 1, 2 * m - 1)]
    for i in range(m - 1):
        j = i + 1
        faces += [(i, j, m + j, m + i), (2 * m + j, 2 * m + i, 3 * m + i, 3 * m + j),
                  (m + i, m + j, 3 * m + j, 3 * m + i), (j, i, 2 * m + i, 2 * m + j)]
    blocks = [CK.rbox('hasp-block', (ha + a, hb - 0.0034, z0), (ha + b, hb + 0.0030, 0.0060), r=0.0008, segs=1,
                      mat=brass) for a, b in ((-0.0130, -0.0059), (0.0059, 0.0130))]
    frame = CK.join([K.mesh_obj('hasp-frame', verts, faces, [brass])] + blocks, 'hasp-frame')
    crew.template('hasp-frame', CK.xform(frame, T(0.0, 0.0, -sink)), importance=2.0)
    cap = CK.rbox('hasp-cap', (ha - 0.0053, hb - 0.0026, 0.0028), (ha + 0.0053, hb + 0.0026, 0.0060), r=0.0008,
                  segs=1, mat=brass)
    latch = CK.rbox('hasp-latch', (ha - 0.0042, 0.0, 0.0039), (ha + 0.0042, 0.0090, 0.0056), r=0.0008, segs=1,
                    mat=brass)
    tab = CK.xform(CK.disc('hasp-tab', 0.0037, 0.0042, 0.0060, segs=crew.seg(16, 10), mat=brass, edge=0.0006),
                   T(ha, -0.0262, 0.0))
    crew.template('hasp-tab', CK.xform(CK.join([cap, latch, tab], 'hasp-tab'), T(0.0, 0.0, -sink)), importance=2.0)
    for side in ('L', 'R'):
        M = skin.frame('clasp.' + side)
        crew.place('hasp-frame', clasp['mounts'][side], M, name='hasp-frame-' + side.lower())
        crew.place('hasp-tab', clasp['hooks'][side], M, name='hasp-tab-' + side.lower())


class TubeSkin(CP.Skin):
    """The kit's skin, with each eye on its own tube (see EYE_TUBE): after the kit's own blend from each eye's flat
    pad to the cover, a point of the eye's face that lies behind the pad's plane and inside the tube round the
    eye's axis is moved straight out from the axis to the tube's wall, with a soft join where the wall meets the
    cover. A point on the pad's own plane does not move, so the pad and the hole in it are the kit's."""

    def work_pos(self, face, a, b, side=0):
        p = super().work_pos(face, a, b, side)
        if face in ('left', 'right'):
            # Only 4.2 mm of height is left between the foot of the tilted clasp flat and the brim.
            # Extending the plate's plane through the radial blend doubles the skin back on itself
            # there, baking a black wedge into the block. Join those two heights in order, tapering
            # out to the undisturbed dome beyond the plate. Keep the hole and the block points as drawn.
            inner, outer = CLASP_PAD
            a, b = np.broadcast_arrays(a, b)
            strip = (b < -inner) & (b > -outer)
            weight = strip * (1.0 - CP.smoothstep(0.028, outer, np.abs(a)))
            if np.any(weight):
                top = super().work_pos(face, a, np.full_like(a, -inner, dtype=float), side)
                bottom = super().work_pos(face, a, np.full_like(a, -outer, dtype=float), side)
                t = (-b - inner) / (outer - inner)
                p = p + weight[..., None] * (top + t[..., None] * (bottom - top) - p)
            return p
        _, wider, length, soft = EYE_TUBE[:4]
        for key, ft in self.fit.items():
            if not key.startswith('eye.') or ft.face != face or getattr(ft, 'work', None) is None:
                continue
            M = np.array(ft.work)
            o, z = M[:3, 3], M[:3, 2]
            v = p - o
            depth = -(v @ z)                                  # behind the pad's plane
            out = v + depth[..., None] * z                    # from the eye's axis
            rho = np.linalg.norm(out, axis=-1)
            s = ft.pad0 + wider * np.clip(depth / length, 0.0, 1.0) - rho
            push = np.where(s >= soft, s, np.where(s <= -soft, 0.0, (s + soft) ** 2 / (4.0 * soft)))
            push = push * CP.smoothstep(0.0, 0.0008, depth)
            p = p + out / np.maximum(rho, 1e-9)[..., None] * push[..., None]
        return p


def eye_seats(crew, skin, geo):
    """Look C's eye collars are stepped: under the kit's round collar a thin brass step on the tube's end, and a
    small pin head on the collar's crown at each side, level with the eye's middle (the lids' axle). Fixed to each
    eye's mount, so in the block they sit round the eyes on its front face."""
    g = CP.bezel_geometry(geo)
    hf, ro = g['h_face'], g['out_r']
    top, _ = CP._bezel_crown(g)
    brass = crew.mat('brass')
    parts = [CK.lathe('eye-seat', [(ro - 0.0006, hf - 0.0024), (ro + 0.0007, hf - 0.0024), (ro + 0.0007, hf + 0.0006),
                                   (ro + 0.0002, hf + 0.0011), (ro - 0.0006, hf + 0.0011)],
                      segs=crew.seg(48, 28), mat=brass, close=True)]
    for sx in (1.0, -1.0):
        head = CK.disc('lid-pin', 0.00125, top - 0.0020, top + 0.0009, segs=crew.seg(10, 6), mat=brass, edge=0.0005)
        parts.append(CK.xform(head, T(sx * (ro - 0.0016), 0.0, 0.0)))
    crew.template('eye-seat', CK.xform(CK.join(parts, 'eye-seat'), R('X', 90.0)), importance=3.0)
    for side in ('L', 'R'):
        M = skin.frame('eye.' + side)
        o, x, y, z = (np.array(M.col[i][:3]) for i in (3, 0, 1, 2))
        # the kit's eye frame: x side, -y out of the eye, z up, at the ball's centre
        crew.place('eye-seat', 'eye-mount.' + side, CP.mat_from_frame(o - z * hf, x, -z, y),
                   name='eye-seat-' + side.lower())


def plan_loop(e, n):
    """The cover's foot in plan, `e` outside it (inside when negative), counter-clockwise seen from above: the same
    count of points whatever `e` is."""
    hx, hy = COWL_H[0] + e, COWL_H[1] + e
    pts = []
    for sx, sy, a0 in ((1.0, 1.0, 0.0), (-1.0, 1.0, 90.0), (-1.0, -1.0, 180.0), (1.0, -1.0, 270.0)):
        rc = (COWL_SHAPE['r_front'] if sy < 0 else COWL_SHAPE['r_back']) + e
        pts += CK.arc_pts(sx * (hx - rc), COWL_C[1] + sy * (hy - rc), rc, a0, a0 + 90.0, n)[:-1]
    return pts


def plan_solid(name, rings, n, mat):
    """A solid with the cover's plan, from rings of (how far outside the foot's plan, z) from the bottom up."""
    loops = [plan_loop(e, n) for e, _ in rings]
    m = len(loops[0])
    verts = [(x, y, z) for loop, (_, z) in zip(loops, rings) for x, y in loop]
    faces = [tuple(range(m))[::-1]]
    for k in range(len(rings) - 1):
        a, b = k * m, (k + 1) * m
        faces += [(a + i, a + (i + 1) % m, b + (i + 1) % m, b + i) for i in range(m)]
    faces.append(tuple(range((len(rings) - 1) * m, len(rings) * m)))
    return K.mesh_obj(name, verts, faces, [mat])


def holed_plate(name, outline, holes, x0, x1, material):
    """A flat plate with holes right through it: an (r, z) outline of a leg's side view and the holes' outlines,
    from x0 to x1 across."""
    turn = lambda loop: sum(a[0] * b[1] - a[1] * b[0] for a, b in zip(loop, loop[1:] + loop[:1]))
    loops = [list(loop) if turn(list(loop)) > 0 else list(loop)[::-1] for loop in [outline] + list(holes)]
    verts, faces, rims = [], [], {}

    def ring(loop, x):
        verts.extend((x, float(y), float(z)) for y, z in loop)
        return list(range(len(verts) - len(loop), len(verts)))

    for x, front in ((x0, False), (x1, True)):
        rims[front] = [ring(loop, x) for loop in loops]
        flat = [i for loop in rims[front] for i in loop]
        for tri in tessellate_polygon([[Vector(verts[i][1:]) for i in loop] for loop in rims[front]]):
            a, b, c = (verts[flat[k]] for k in tri)
            ccw = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]) > 0.0
            faces.append(tuple(flat[k] for k in (tri if ccw == front else tri[::-1])))
    for k, (lo, hi) in enumerate(zip(rims[False], rims[True])):
        for i in range(len(lo)):
            j = (i + 1) % len(lo)
            quad = (lo[i], lo[j], hi[j], hi[i])
            faces.append(quad if k == 0 else quad[::-1])
    return K.mesh_obj(name, verts, faces, [material])


ROCKER_Z = 0.1776
CHAIN_X = 0.030


def oval_link(name, a, b, half, across, mat, cs, waist=0.70, rim=0.0012, web=0.0006, nest=0.0):
    """An oval roller link from pin a to pin b ((r, z) in a leg's side view), its middle plane `across` from the
    leg's: `half` wide each side at its two round eyes and `waist` of that half way between (1 is a plain oval,
    less a figure of eight). A thin web with a round bar `rim` thick for its edge, which is what makes it read as
    a link and not a flat bar; with `nest`, a second oval of slimmer bar inside, that far each side of the middle
    line."""
    ts = [i / 8.0 for i in range(9)]
    line = [tuple(_v2(a) + (_v2(b) - _v2(a)) * t) for t in ts]
    width = [half * (waist + (1.0 - waist) * (0.5 + 0.5 * math.cos(2.0 * math.pi * t))) for t in ts]
    bar = lambda pts, r: CK.sweep(name, [(across, y, z) for y, z in pts], r, segs=6, mat=mat, closed=True)
    edge = outline_along(line, [w - rim for w in width], cs)
    parts = [plate(name, edge, across - web, across + web, mat, round_by=0.0), bar(edge, rim)]
    if nest:
        parts.append(bar(outline_along(line, [nest] * len(ts), cs), rim * 0.68))
    return CK.join(parts, name)


# the shade between the chain's two rows of plates in Look C: a warm dark brown (sRGB), its brass seen in shade
# (taken greyer with the brass when that was matched in the engine's picture: see LESSON_BRASS)
SHADE_BRASS = (0.32, 0.245, 0.165)


def own_plain(crew, key, rgb, rough, metal=0.0):
    """One of this body's own plain materials (a colour the kit has no key for): made with the kit's plain recipe
    and entered in the kit's tables for this build alone, so the finish paints it as it paints 'dark'. rgb is sRGB."""
    CM.NOMINAL.setdefault(key, (tuple(rgb), rough, metal))
    mats = crew.mats
    if key not in mats.mats:
        mats.mats[key] = mats._plain(key, tuple(rgb), rough, metal)
    return mats.mats[key]


def own_lesson(crew, key, like, settings):
    """One of this body's own recipe materials: the kit's old-brass recipe under a key of its own with its own
    settings (paint_kit's arguments), entered in the kit's tables for this build alone as `own_plain` enters a
    plain one. `like` is the kit key whose flat patch it shares."""
    CM.NOMINAL.setdefault(key, CM.NOMINAL[like])
    mats = crew.mats
    mats.lesson[key] = dict(settings)
    if key not in mats.mats:
        mats.mats[key] = mats._lesson(key)
    return mats.mats[key]


def rocker_parts(crew, cs):
    """What Look C draws between the core and the front left leg, in that leg's frame (x across, y out from the
    body's axis, z up). A level rocker shaft from the cage out to that leg's strut, ROCKER_Z up, with a ringed collar
    at each end of its barrel (the picture: collars 18 mm across from 38.8 to 46.6 mm and from 58.8 to 68.4 mm out,
    the barrel 15 mm across between them). In front of it hang oval roller links, their broad faces to the camera
    (the picture's links hide the drum's edge, so they hang nearer the camera than the drum: CHAIN_X in front of
    the leg's plane clears the ribbed collar by 2.5 mm): beside the hub one oval link from the plate down, the stud
    of the shaft's inner boss through it; under the collars one roller chain as Look C draws it at 28 times: its
    two rows of side plates 10 to 15 mm apart, four links of 14 mm in each from a stud on its collar, the first
    link leaning out toward the leg; between the rows a fat brass roller at the first pin and at the foot and a
    roller at each pin between, each about six tenths of the pitch across as the picture's fat roller is (8 of
    13.5 pixels); behind them, from the top pins down, a guard plate in shaded brass whose edges hide behind both
    rows (the picture's slot between the rows is a warm dark brown, never black and never the backdrop); above the
    top pins the two studs are the rails, and between them the picture has a dark recess under the barrel: a saddle
    block in the same shaded brass round the barrel's lower half between the collars, the studs coming out of its
    face (deep in its pocket it renders about a third as bright as the guard, which is the picture's recess); and
    from the outer row's last pin a short crank arm to the hip joint's pin, so the run ends in the leg's joint. Each pin's place is the picture's, through the fitted camera.
    What the chain works, the picture does not settle (FRAMES-PENDING 5)."""
    seg = crew.seg
    brass, shade = crew.mat('brass'), own_plain(crew, 'shade-brass', SHADE_BRASS, 0.66)
    along = T(0.0, 0.0, ROCKER_Z) @ R('X', -90.0)
    ring = lambda y0, y1: [(0.0078, y0), (0.0090, y0 + 0.0012), (0.0090, (y0 + y1) / 2 - 0.0008),
                           (0.0083, (y0 + y1) / 2), (0.0090, (y0 + y1) / 2 + 0.0008), (0.0090, y1 - 0.0012),
                           (0.0078, y1)]
    barrel = ([(0.0, 0.0388)] + ring(0.0388, 0.0466) + [(0.0075, 0.0470), (0.0075, 0.0584)] + ring(0.0588, 0.0684)
              + [(0.0, 0.0684)])
    parts = [
        CK.xform(CK.lathe('rocker', barrel, segs=seg(28, 16), mat=brass), along),
        CK.xform(CK.disc('rocker-axle', 0.0034, 0.0282, 0.0792, segs=seg(14, 8), mat=brass), along),
        CK.xform(CK.disc('rocker-boss', 0.0056, 0.0292, 0.0333, segs=seg(18, 10), mat=brass, edge=0.0008), along)]
    x0, x1 = CHAIN_X, CHAIN_X + 0.0030                      # the middle planes of a column's links, turn about
    stud = lambda at: pin(crew, 'stud', at, 0.0026, (x0 + 0.0072) / 2, 'brass', segs=seg(12, 8),
                          shift=(x0 + 0.0012) / 2)
    boss = (0.0322, 0.1825)
    parts += [
        oval_link('bracket', (0.0328, 0.2040), (0.0328, 0.1781), 0.0070, x0, brass, cs, waist=0.94),
        stud(boss),
        pin(crew, 'stud-head', boss, 0.0036, 0.0008, 'brass', segs=seg(14, 8), shift=x0 + 0.0020)]
    # the chain's pins, inner row then outer row, top to foot: Look C's at 28 times (crop pixels 481, 485, 480.5
    # and 491, 497, 495.5 across at rows 431.5, 445, 458, 471.5 and 484.5)
    rows = (((0.0466, 0.1718), (0.0508, 0.1577), (0.0461, 0.1437), (0.0461, 0.1297), (0.0461, 0.1159)),
            ((0.0571, 0.1718), (0.0633, 0.1577), (0.0616, 0.1437), (0.0616, 0.1297), (0.0616, 0.1159)))
    eye = 0.0034
    for pins in rows:
        parts += [oval_link('link', a, b, eye, x1 if i % 2 else x0, brass, cs, waist=0.72, rim=0.0010)
                  for i, (a, b) in enumerate(zip(pins, pins[1:]))]
        parts.append(stud(pins[0]))
        parts += [pin(crew, 'link-pin', p, 0.0016, 0.0034, 'brass', segs=seg(10, 6), shift=(x0 + x1) / 2)
                  for p in pins[1:]]
        parts += [pin(crew, 'link-head', p, 0.0023, 0.0007, 'brass', segs=seg(12, 8), shift=x1 + 0.0017)
                  for p in pins]
    for i, r in ((1, 0.0050), (2, 0.0045), (3, 0.0045), (4, 0.0047)):
        (y0, z), (y1, _) = rows[0][i], rows[1][i]
        lap = 0.0010                                        # how far a roller's end laps over a plate's eye
        parts.append(CK.xform(CK.disc('roller', r, y0 + eye - lap, y1 - eye + lap, segs=seg(16, 8), mat=brass,
                                      edge=min(0.0009, r * 0.3)), T(x1, 0.0, z) @ R('X', -90.0)))
    inner, outer = rows
    parts.append(plate('chain-guard', list(inner[:4]) + [(inner[4][0], inner[4][1] - 0.001),
                                       (outer[4][0], outer[4][1] - 0.001)] + list(outer[3::-1]),
                       x0 - 0.0028, x0 - 0.0016, shade, round_by=0.0))
    parts.append(plate('chain-saddle', [(0.0466, ROCKER_Z - 0.0001), (0.0466, 0.1600), (0.0588, 0.1600),
                                        (0.0588, ROCKER_Z - 0.0001)], -0.0080, 0.0080, shade, round_by=0.0))
    # the crank: from the outer row's last pin to the hip joint's pin, just in front of that joint's stud
    foot, cx = outer[4], 0.0140
    parts += [
        oval_link('crank', foot, HIP, 0.0042, cx, brass, cs, waist=0.82, rim=0.0011),
        pin(crew, 'crank-pin', foot, 0.0016, (x1 + 0.0010 - cx + 0.0015) / 2, 'brass', segs=seg(10, 6),
            shift=(x1 + 0.0010 + cx - 0.0015) / 2),
        pin(crew, 'crank-hub', HIP, 0.0040, 0.0012, 'brass', segs=seg(14, 8), shift=cx - 0.0020),
        pin(crew, 'crank-boss', HIP, 0.0052, 0.0011, 'brass', segs=seg(18, 10), shift=cx + 0.0022),
        pin(crew, 'crank-head', HIP, 0.0030, 0.0008, 'brass', segs=seg(14, 8), shift=cx + 0.0039)]
    return parts


def works_parts(crew, frames):
    """The clockwork under the cover, on the `works` joint. Look C leaves the core open: read at 7x and 14x on the
    picture, each height from the picture's rows on the body's axis. From the plate down: a hub of fine upright
    brass flutes on a dark core (its right edge is 23 mm from the body's axis through the fitted camera, about 40
    flutes round), with a flange at its head and foot, standing on a brass platter; round the hub a cage of four
    oval roller links, one in each leg's plane 26.5 mm out, each hung from the plate, a smaller oval nested in it
    and a rivet in its lower eye (Look C: the front right leg's link stands face-on in front of the hub's left
    side, 12 mm wide, the others edge-on); beside three of them a slim link hangs the dark iron disc below, and on
    the front left leg's side the rocker shaft and its links (rocker_parts), which stand in front of the hub's
    other side; a spindle runs down the axis through stepped washers to that disc, which has a
    deep-ribbed collar round its rim; under it a plain drum on a plain base rim with a dark gap between; a pinion
    against that rim between the two right legs (Look C shows its teeth beside the front right leg's hood); a
    stack of five gears on hangers just behind the rear right leg's strut."""
    seg = crew.seg
    brass, steel, gun, dark = (crew.mat(k) for k in ('brass', 'steel', 'gunmetal', 'dark'))
    cs = seg(8, 5)
    parts = [
        CK.disc('platter', 0.0368, 0.1622, 0.1658, segs=seg(40, 24), mat=brass, edge=0.0008),
        CK.ring('platter-lip', 0.0346, 0.0368, 0.1658, 0.1668, segs=seg(40, 24), mat=brass, edge=0.0004),
        CK.disc('hub-core', 0.0209, 0.1676, 0.1990, segs=seg(40, 20), mat=dark),
        CK.extrude('hub', CK.gear_outline(seg(40, 20), 0.0204, 0.0222, root_frac=0.72, tip_frac=0.16),
                   0.1678, 0.1988, mat=brass),
        CK.disc('hub-foot', 0.0246, 0.1658, 0.1680, segs=seg(32, 20), mat=brass, edge=0.0006),
        CK.disc('hub-cap', 0.0246, 0.1986, 0.2008, segs=seg(32, 20), mat=brass, edge=0.0006),
        CK.disc('spindle', 0.0019, 0.1470, 0.2105, segs=seg(10, 6), mat=gun),
        CK.disc('spindle-boss', 0.0105, 0.2008, 0.2105, segs=seg(20, 12), mat=brass, edge=0.0012),
        CK.disc('washer-a', 0.0092, 0.1486, 0.1506, segs=seg(20, 12), mat=brass, edge=0.0006),
        CK.disc('washer-b', 0.0066, 0.1506, 0.1538, segs=seg(16, 10), mat=brass, edge=0.0006),
        CK.disc('washer-c', 0.0044, 0.1538, 0.1582, segs=seg(14, 8), mat=brass, edge=0.0006),
        CK.ring('rib-core', 0.0400, 0.0420, 0.1398, 0.1480, segs=seg(48, 28), mat=dark),
        CK.extrude('rib-collar', CK.gear_outline(seg(96, 56), 0.0416, 0.0438, root_frac=0.5, tip_frac=0.34),
                   0.1402, 0.1478, mat=brass),
        CK.disc('disc', 0.0414, 0.1474, 0.1486, segs=seg(40, 24), mat=gun, edge=0.0004),
        CK.ring('disc-rim', 0.0396, 0.0416, 0.1486, 0.1496, segs=seg(40, 24), mat=brass, edge=0.0004),
        CK.xform(CK.disc('disc-stud', 0.0042, 0.1480, 0.1548, segs=seg(12, 8), mat=steel, edge=0.0008),
                 T(-0.019, 0.015, 0.0)),
        CK.lathe('drum', [(0.0, 0.0940), (0.0240, 0.0940), (0.0285, 0.0975), (0.0285, 0.0990), (0.0384, 0.0990),
                          (0.0392, 0.0998), (0.0392, 0.1022), (0.0384, 0.1030), (0.0345, 0.1030), (0.0345, 0.1066),
                          (0.0402, 0.1066), (0.0410, 0.1074), (0.0410, 0.1356), (0.0428, 0.1364), (0.0428, 0.1402),
                          (0.0, 0.1402)], segs=seg(40, 24), mat=brass),
        CK.ring('drum-gap', 0.0330, 0.0349, 0.1031, 0.1065, segs=seg(40, 24), mat=dark)]
    # the pinion: 16 mm in radius, its left edge 54 mm to the picture's left of the body's axis, its teeth against
    # the drum's base rim
    px, py = -0.0549, -0.0082
    parts += [
        CK.xform(CK.extrude('pinion', CK.gear_outline(seg(16, 12), 0.0136, 0.0160), 0.0978, 0.1062, mat=brass),
                 T(px, py, 0.0)),
        CK.xform(CK.disc('pinion-hub', 0.0056, 0.1062, 0.1084, segs=seg(14, 8), mat=brass, edge=0.0006),
                 T(px, py, 0.0)),
        CK.xform(CK.disc('pinion-axle', 0.0018, 0.0950, 0.1190, segs=seg(10, 6), mat=steel), T(px, py, 0.0)),
        CK.sweep('pinion-arm', [(px * 0.74, py * 0.74, 0.1168), (px, py, 0.1168)], 0.0022, segs=seg(8, 6),
                 mat=brass)]
    for key, m in frames.items():
        # a link of the cage: an oval roller link that faces outward, hung from the plate (Look C's stands 1.6 mm
        # to one side of its leg's line)
        yoke = CK.join([
            oval_link('yoke', (0.0016, 0.2040), (0.0016, 0.1716), 0.0066, 0.0, brass, cs, waist=0.94, nest=0.0022),
            pin(crew, 'yoke-rivet', (0.0016, 0.1716), 0.0013, 0.0012, 'brass', segs=seg(10, 6), shift=0.0008)],
            'yoke')
        own = [CK.xform(yoke, T(0.0, 0.0266, 0.0) @ R('Z', 90.0))]
        if key != 'fl':                                     # the rocker shaft has this link's place on that side
            own.append(CK.extrude('disc-link', outline_along([(0.0095, 0.2105), (0.0095, 0.1500)],
                                                             [0.0028, 0.0028], cs), 0.0406, 0.0420, mat=brass, axis='Y'))
            own += [CK.xform(CK.disc('link-pin', 0.0017, 0.0420, 0.0431, segs=seg(10, 6), mat=brass, edge=0.0004),
                             T(0.0095, 0.0, z) @ R('X', -90.0)) for z in (0.1860, 0.1570)]
        parts.append(CK.xform(CK.join(own, 'hanger'), m))
    parts.append(CK.xform(CK.join(rocker_parts(crew, cs), 'rocker'), frames['fl']))
    crew.part('works', CK.join(parts, 'works'), 'works')

    # the gear stack, each place the picture's through the fitted camera: a brass gear 31 mm across with a broad
    # rim of fine teeth and five windows round its hub (one straight down, where Look C shows the wall through it);
    # riveted on its face, up and outward, a small gear with five round holes; behind its top a dark iron gear
    at, small, back = (0.05905, 0.1693), (0.0643, 0.1794), (0.0515, 0.1784)
    spot = lambda c, deg, r: (c[0] + r * math.cos(math.radians(deg)), c[1] + r * math.sin(math.radians(deg)))
    toothed = lambda c, teeth, root, tip: [(c[0] + x, c[1] + y) for x, y in CK.gear_outline(teeth, root, tip)]
    # two more that Look C stacks round that gear, where the first build left open air (the notes on stages 04 and
    # 05). A small brass pinion in the gear's own plane, in true mesh with it up and toward the hub (one tooth to its
    # three: the gear has a tooth on the line of centres in both copies, the pinion a gap), its top behind the cover's
    # band. And a dark iron gear a step behind them all, between the stack and the hub, on a hanger of its own, clear
    # of the disc's link: through the fitted camera its rim laps the brass gear's by the depth of their teeth (two
    # teeth to its three).
    n_top = seg(20, 12)
    top = spot(at, 120.0, 0.0148 + 0.004933)
    top_teeth = [(top[0] + x, top[1] + y) for x, y in
                 CK.gear_outline(n_top, 0.00423, 0.00543, phase=math.radians(300.0 - 180.0 / n_top))]
    mid = (at[0] - 0.02305, at[1] + 0.0081)
    mid_holes = [[spot(spot(mid, 60.0 * i + 30.0, 0.0056), 45.0 * j, 0.0017) for j in range(8)] for i in range(6)]
    r_in, r_out, half = 0.0036, 0.0092, 0.0012
    lo, hi = math.degrees(math.asin(half / r_in)), math.degrees(math.asin(half / r_out))
    holes = []
    for i in range(5):
        a0 = 72.0 * i + 18.0
        holes.append([spot(at, a0 + hi + (72.0 - 2.0 * hi) * j / 5, r_out) for j in range(6)]
                     + [spot(at, a0 + 72.0 - lo - (72.0 - 2.0 * lo) * j / 2, r_in) for j in range(3)])
    bores = [[spot(spot(small, 72.0 * i + 54.0, 0.0031), 45.0 * j, 0.0011) for j in range(8)] for i in range(5)]
    crew.template('gear', CK.join([
        holed_plate('gear', toothed(at, seg(60, 36), 0.0142, 0.0154), holes, 0.0062, 0.0086, brass),
        pin(crew, 'gear-hub', at, 0.0030, 0.0022, 'brass', segs=seg(14, 8), shift=0.0072),
        pin(crew, 'gear-axle', at, 0.0016, 0.0046, 'steel', segs=seg(10, 6), shift=0.0080),
        holed_plate('gear-small', toothed(small, seg(22, 16), 0.0050, 0.0058), bores, 0.0026, 0.0044, brass),
        pin(crew, 'gear-small-hub', small, 0.0017, 0.0024, 'brass', segs=seg(12, 8), shift=0.0040),
        plate('gear-back', toothed(back, seg(30, 20), 0.0078, 0.0088), 0.0126, 0.0144, gun, round_by=0.0),
        pin(crew, 'gear-back-hub', back, 0.0024, 0.0016, 'brass', segs=seg(12, 8), shift=0.0124),
        plate('gear-top', top_teeth, 0.0064, 0.0084, brass, round_by=0.0),
        pin(crew, 'gear-top-hub', top, 0.0021, 0.0016, 'brass', segs=seg(12, 8), shift=0.0072),
        pin(crew, 'gear-top-axle', top, 0.0011, 0.0033, 'steel', segs=seg(10, 6), shift=0.0089),
        plate('gear-top-arm', outline_along([back, top], [0.0030, 0.0024], cs), 0.0100, 0.0122, brass),
        holed_plate('gear-mid', toothed(mid, seg(40, 24), 0.00927, 0.01047), mid_holes, 0.0149, 0.0167, gun),
        pin(crew, 'gear-mid-hub', mid, 0.0027, 0.0017, 'brass', segs=seg(12, 8), shift=0.0156),
        plate('gear-mid-hanger', outline_along([(mid[0], 0.2105), mid], [0.0044, 0.0034], cs), 0.0169, 0.0187, brass),
        plate('gear-hanger', outline_along([(at[0], 0.2105), at], [0.0048, 0.0036], cs), 0.0100, 0.0122, brass),
        plate('gear-arm', outline_along([at, back], [0.0030, 0.0030], cs), 0.0100, 0.0122, brass)],
        'gear'))
    crew.place('gear', 'works', frames['rr'], name='gear')


def stow(crew, name, obj, uv='swatch', k=0.38, centre=COWL_C, importance=1.0):
    """Register a piece of the cover that shows on the working body only: in the block it waits inside, drawn in
    toward the block's middle (as the digger's cover seams do)."""
    pts = np.array(K.coords(obj), dtype=np.float64)
    CK.set_attr(obj.data, 'block', 'FLOAT_VECTOR', np.array(CP.CB) + (pts - np.array(centre)) * k)
    CK.set_attr(obj.data, 'grp', 'INT', np.zeros(len(pts), dtype=np.int32))
    return crew.shell_part(name, obj, uv=uv, importance=importance, ao_group='trim')


def hide_kit_rivets(crew, skin, depth=0.004):
    """Look C's cover has no rivet rows along the block's edges and seams, so on the working cover the kit's rivets
    wait `depth` under the skin. Their places in the block are untouched: they come up through the skin as it
    folds, and the block is the digger's."""
    ob = crew.templates['rivets'].obj
    co = np.array(K.coords(ob), dtype=np.float64)
    by_face = {}
    for s in skin.rivets:
        by_face.setdefault(s[0], []).append(s)
    at, out = [], []
    for face, ss in by_face.items():
        o, _, _, z = skin.work_frame(face, np.array([s[1] for s in ss]), np.array([s[2] for s in ss]))
        at.append(o)
        out.append(z)
    at, out = np.concatenate(at), np.concatenate(out)
    near = np.argmin(((co[:, None, :] - at[None, :, :]) ** 2).sum(axis=-1), axis=1)
    K.set_coords(ob, co - out[near] * depth)


def section(skin, axis, at, bow=None):
    """Where the cover's working skin crosses the plane (world coordinate `axis` = `at`): a point on each crossed
    edge of its triangles, and the skin's own normal there. With `bow` (how much, power) the cut is a curved wall
    instead: the coordinate is `at` at x = 0 and bow[0] * |x| ** bow[1] less than that at x."""
    w, nw = np.asarray(skin.wrk, dtype=np.float64), np.asarray(skin.nw, dtype=np.float64)
    tris = np.array([t[:3] for t in skin.tris], dtype=np.int64)
    i = np.concatenate([tris[:, 0], tris[:, 1], tris[:, 2]])
    j = np.concatenate([tris[:, 1], tris[:, 2], tris[:, 0]])
    edges = np.unique(np.stack([np.minimum(i, j), np.maximum(i, j)], axis=1), axis=0)
    d = w[:, axis] - at
    if bow:
        d = d + bow[0] * np.abs(w[:, 0]) ** bow[1]
    d0, d1 = d[edges[:, 0]], d[edges[:, 1]]
    hit = (d0 < 0) != (d1 < 0)
    e, u = edges[hit], (d0[hit] / (d0[hit] - d1[hit]))[:, None]
    return (w[e[:, 0]] + (w[e[:, 1]] - w[e[:, 0]]) * u, CP.unit(nw[e[:, 0]] + (nw[e[:, 1]] - nw[e[:, 0]]) * u))


def even(p, n, step):
    """A line's points and normals again, at even steps along it (about `step` apart)."""
    s = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    t = np.linspace(0.0, s[-1], max(2, int(round(s[-1] / step)) + 1))
    return (np.stack([np.interp(t, s, p[:, k]) for k in range(3)], axis=1),
            CP.unit(np.stack([np.interp(t, s, n[:, k]) for k in range(3)], axis=1)))


def cover_seams(crew, skin):
    """Look C's seams on the cover, laid on the skin's own working surface (cut from its triangles, so they follow
    the pressed flats round the clasp plates too): a lap seam over the top in front of the socket and one behind
    it, each a fine dark line beside the middle sheet's edge with a row of steel rivets each side; and the
    level seam along each side from lap to lap, through the clasp plate's middle. They show on the working body
    only: in the block they wait inside."""
    seg = crew.seg
    paint = crew.mat('paint')
    dark = own_plain(crew, 'seam-shade', SEAM_SHADE, 0.85)
    steel = own_plain(crew, 'rivet-iron', RIVET_IRON, 0.55, metal=0.75)
    brim_top = COWL_C[2] - COWL_H[2] + BRIM[0]
    r, h, off, step, low = LAP_RIVET
    lines, heads = [], []

    def arch(y, ds, bow=None):
        """The cover's outline in the upright plane at world y (bowed: see `section`), from its foot on the -X side
        over the top to its foot on the +X side (starting just inside the band round the foot)."""
        p, n = section(skin, 1, y, bow)
        keep = p[:, 2] > brim_top - 0.003
        p, n = p[keep], n[keep]
        order = np.argsort(np.arctan2(p[:, 0], p[:, 2] - (COWL_C[2] - 0.02)))
        return even(p[order], n[order], ds)

    for y, toward, bow in zip(LAP_Y, (1.0, -1.0), (LAP_BOW, None)):
        p, n = arch(y, 0.0025, bow)
        side = CP.unit(np.array([0.0, toward, 0.0]) - n * (n[:, 1:2] * toward))
        lines.append(CK.sweep('lap-seam', [tuple(v) for v in p + n * 0.00005], 0.0005, segs=4, mat=dark))
        lines.append(CK.sweep('lap-edge', [tuple(v) for v in p - n * 0.00015 + side * 0.0008], 0.00045, segs=4,
                              mat=paint))
        for dy in (-off, off):
            p, n = arch(y + dy, 0.001, bow)
            ds = float(np.linalg.norm(p[1] - p[0]))
            up = np.nonzero(p[:, 2] > brim_top)[0]
            span = (up[-1] - up[0]) * ds - 2.0 * low
            count = int(round(span / step)) + 1
            for k in range(count):
                i = int(up[0] + round((low + span * k / (count - 1)) / ds))
                t = p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]
                tx = CP.unit(t - n[i] * float(np.dot(t, n[i])))
                head = CK.dome('lap-rivet', r, h, segs=seg(10, 6), rings=2, mat=steel)
                heads.append(CK.xform(head, CP.mat_from_frame(tuple(p[i] - n[i] * 0.0002), tuple(tx),
                                                              tuple(np.cross(n[i], tx)), tuple(n[i]))))
    p, n = section(skin, 2, COWL_C[2])
    for sx in (-1.0, 1.0):
        for y0, y1 in ((LAP_Y[0] - LAP_BOW[0] * COWL_H[0] ** LAP_BOW[1], COWL_C[1] - 0.0368),
                       (COWL_C[1] + 0.0368, LAP_Y[1])):
            keep = (p[:, 0] * sx > 0.03) & (p[:, 1] > y0) & (p[:, 1] < y1)
            order = np.argsort(p[keep][:, 1])
            q, m = even(p[keep][order], n[keep][order], 0.002)
            lines.append(CK.sweep('side-seam', [tuple(v) for v in q + m * 0.00005], 0.0005, segs=4, mat=dark))
    stow(crew, 'cover-seams', CK.join(lines, 'cover-seams'))
    stow(crew, 'cover-fasteners', CK.join(heads, 'cover-fasteners'))
    return {'lap_rivets': len(heads)}


def build(lite=False, tex=None):
    atlas_size = 1024 if lite and tex is None else tex
    crew = CK.Crew(SLUG, GID, skill='jumps', colour='midnight blue', paint_rgb=PAINT, eye_rgb=IRIS, lite=lite,
                   tex=atlas_size, seed=5)
    # the lids are brass, as Look C draws this body's (the same old brass as the collars round the eyes, kept clean)
    crew.mats.alias.update(paint='lesson-paint', lid='lid-brass', steel='scoured-steel', gunmetal='dark-iron',
                           brass='lesson-brass')
    crew.mats.height_z = (COWL_C[2] - COWL_H[2], COWL_SHAPE['z_top'])            # darker low down on the cover
    crew.mats.lesson.update({'lesson-paint': LESSON_PAINT, 'lesson-brass': LESSON_BRASS})
    crew.mats.grain.update(METAL_GRAIN)
    own_lesson(crew, 'lid-brass', 'lesson-brass', LESSON_LID)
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
    crew.joint('core', None, (0.0, 0.0, 0.12), extras={'what': 'the whole body: the cover and the works hang on it'})
    crew.joint('cowl', 'core', COWL_C, extras={'what': 'the cover (shell) and everything on it'})
    # the cover is never scaled, so what draws in under it for the fold hangs on its own joint beside it
    crew.joint('works', 'core', (0.0, 0.0, 0.15),
               extras={'what': 'the clockwork under the cover and the four legs: draws in for the fold'})
    for k, m in frames.items():
        across = tuple(round(v, 6) for v in (m @ Vector((1.0, 0.0, 0.0, 0.0)))[:3])
        crew.joint('thigh.' + k, 'works', m @ P3(HIP), extras={'what': 'thigh links', 'turns_about': across})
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
        crew.joint('stay.%s.barrel' % k, 'works', m @ P3(STAY_IN), extras={'what': 'stay barrel: aims at its rod'})
        crew.joint('stay.%s.rod' % k, 'thigh.' + k, m @ P3(STAY_OUT), extras={'what': 'stay rod: aims at its barrel'})

    # ------------------------------------------------------------------ the cover: the shared skin, warped
    warp = cowl_warp()
    eye_places, eye_axes, eye_proud = eye_frames(warp, eye_g)
    clasp_places, clasp_axes = clasp_frames(warp)
    skin = TubeSkin(crew, warp, place=dict(eye_places, **clasp_places), axes=dict(eye_axes, **clasp_axes),
                    cap_hide=(COWL_C, 0.2), work_grooves=[])
    CP.bezel_fit(skin, EYE_GEO)
    for side in ('L', 'R'):
        skin.fit['clasp.' + side].pad0, skin.fit['clasp.' + side].pad1 = CLASP_PAD
        ft = skin.fit['eye.' + side]                       # the eye's own short tube (see EYE_TUBE)
        ft.pad1 = ft.pad0 + EYE_TUBE[0]
        ft.rings = [ft.pad0 + EYE_TUBE[5] * k for k in range(int(round(EYE_TUBE[4] / EYE_TUBE[5])) + 1)]
    skin.build()
    # The kit's skin rivets are painted over, as the digger's are, and on the working cover they wait under the skin.
    rivets = crew.templates['rivets'].obj.data
    for i in range(len(rivets.materials)):
        rivets.materials[i] = crew.mat('paint')
    hide_kit_rivets(crew, skin)
    eyes = CP.add_bezel_eyes(crew, skin, 'cowl', EYE_GEO, gaze_up=EYE_GAZE_UP)
    turn_eyes_in(crew, eyes, EYE_GAZE_IN)
    eye_seats(crew, skin, EYE_GEO)
    clasp = CP.add_clasps(crew, skin, 'cowl')
    hasp_parts(crew, skin, clasp)

    # ------------------------------------------------------------------ the band and the plate at the cover's foot
    # Both are the cover's own trim: they stay under it while the legs draw in, then wait inside the block. The
    # band is painted (Look C: a slim rolled lip, scuffed pale along its edges); the brass plate under it shows as
    # an edge 6 mm tall with a rolled lower lip, set 3 mm in from the band's face.
    foot_z = COWL_C[2] - COWL_H[2]
    n_plan = seg(12, 7)
    brim = CK.bevel(CK.extrude('brim', plan_loop(BRIM[1], n_plan), foot_z - 0.002, foot_z + BRIM[0], mat=paint),
                    0.0008, 2)
    stow(crew, 'brim', brim, uv='smart', k=0.4, centre=(0.0, COWL_C[1], foot_z + 0.002), importance=2.0)
    base = plan_solid('base-plate', [(-0.0012, foot_z - 0.0080), (-0.0003, foot_z - 0.0072), (-0.0003, foot_z - 0.0060),
                                    (-0.0012, foot_z - 0.0052), (-0.0012, foot_z - 0.0012)], n_plan, brass)
    stow(crew, 'base-plate', base, uv='smart', k=0.4, centre=(0.0, COWL_C[1], foot_z - 0.004), importance=1.5)
    seam_data = cover_seams(crew, skin)

    # ------------------------------------------------------------------ the works and the four legs
    works_parts(crew, frames)
    # ------------------------------------------------------------------ the four legs
    leg_data = leg_parts(crew)
    for k, m in frames.items():
        crew.place('strut', 'works', m, name='strut-' + k)
        crew.place('thigh', 'thigh.' + k, m, name='thigh-' + k)
        crew.place('shin', 'shin.' + k, m, name='shin-' + k)
        crew.place('foot', 'foot.' + k, m, name='foot-' + k)
        crew.place('pad', 'pad.' + k, m, name='pad-' + k)
        crew.place('spring', 'spring.%s.coil' % k, m, name='spring-' + k)
        crew.place('spring-wire', 'spring.%s.coil' % k, m, name='spring-wire-' + k)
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
                 'block_box_m': {'note': ('the folded block as drawn: the cube to its caps, the bezel eyes proud of the '
                                          'front (8.7 mm on this body, as the fold check measures the block)'),
                                 'min': [-0.1, 0.0, -0.1], 'max': [0.1, 0.2, 0.1087]},
                 'sockets': {'top': [0.0, 0.2, 0.0], 'bottom': [0.0, 0.0, 0.0]}},
        # the kit's catchlight 10 degrees above the rest look (this body's is EYE_GAZE_UP). The digger's sits 7 above,
        # but there this body's lid does not cover it on a look 16 degrees down, which the engine's wetEyes check
        # asks ("L down16: a spot 90 levels lighter"); at 8.5 a trace is left, at 10 none.
        'wet_eye': {'glint_up_deg': EYE_GAZE_UP + 10.0},
        'works': 'works',                                      # scaled down (and moved) to draw the legs in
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


def design_room(sc, crew, room):
    """The floor's colour and the backdrop's for a shot (see DESIGN_ROOM); returns the pair they had."""
    floor = crew._floor.data.materials[0].node_tree.nodes.get('Principled BSDF').inputs['Base Color']
    mix = next(n for n in sc.world.node_tree.nodes if n.type == 'MIX_SHADER')
    back = mix.inputs[2].links[0].from_node.inputs['Color']
    was = (floor.default_value[0], back.default_value[0])
    floor.default_value = (room[0], room[0], room[0], 1.0)
    back.default_value = (room[1], room[1], room[1], 1.0)
    return was


def design_shot(crew, camera_json, path, samples=40, windows=(), pose=None, block=0.0):
    """One picture from a fitted design camera (a CAMERA.json with run/calibrate_camera.py's keys), at the picture's
    size, and close-ups of it (see close_ups). `pose` (glTF axes, as a clip gives it) stands the body in a pose."""
    with open(camera_json) as f:
        cam = json.load(f)
    size = (cam['width'], cam['height'])
    crew.stage(pose, block)
    sc = crew._studio(samples, size)
    use_gpu(sc)
    d = Vector(cam['position']) - Vector(cam['target'])
    crew._aim(d, Vector(cam['target']), 0.4, size)
    studio_wide = design_light(crew, d)
    studio_room = design_room(sc, crew, DESIGN_ROOM)
    crew._cam.matrix_world = Matrix(cam['cam_to_world'])
    crew._cam.data.sensor_width = cam['sensor_width_mm']
    crew._cam.data.lens = cam['lens_mm']
    crew._floor.hide_render = False
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('design shot', path)
    close_ups(sc, size, path, windows)
    crew._sun.data.angle = studio_wide
    design_room(sc, crew, studio_room)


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
        raise SystemExit('usage: hopper.py -- OUT_DIR [--lite] [--raw RAW] [--rig-only] [--preview POSES.json]'
                         ' [--design CAMERA.json]')
    os.makedirs(out_dir, exist_ok=True)
    crew = build(lite='--lite' in flags, tex=tex)
    rep = crew.report()
    rep['skin'] = crew.skin.report()
    print('hopper:', json.dumps(rep))
    if '--rig-only' in flags:
        preview_rig(crew, os.path.join(out_dir, 'preview-rig.json'))
        return
    if design and poses:                                # a clip's poses from the design's own camera
        with open(poses) as f:
            for shot in json.load(f)['shots']:
                design_shot(crew, design, os.path.join(out_dir, shot['file']), pose=shot.get('pose'),
                            block=shot.get('block', 0.0))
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
