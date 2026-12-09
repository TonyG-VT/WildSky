"""Body 6: The Grabber Cart ("Grips", gearling.06, slug 'grabber'), poppy red, four-wheeled flatbed with jointed hydraulic grabber arm.

Built on the shared Gearling kit (crew_kit, crew_mats, crew_parts, crew_finish) and Look C reference
work/C/C-pair-3b-1.jpg (right half) and look-C.png #6.

Usage (studio Blender, headless):
    ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 \
        --python tools/art/gearling-crew/grabber.py -- OUT_DIR [--lite] [--raw RAW_DIR] [--normal] \
        [--no-pictures] [--flat] [--build-only] [--views hero,front,side,back,face] [--rig-only]

Joint hierarchy (Blender axes: front -Y, left +X, up +Z; glTF: front +Z, left +X, up +Y):
  gearling.06 (root at floor 0,0,0)
    └── body (pivot 0,0,0.10: stays at rest at block end; hops in happy)
          ├── chassis (flatbed deck, open brass frame, spring drum, chain, coil shocks, rear base; shrinks in fold)
          │     ├── gear (front axle differential brass spur gears, turns about +X)
          │     └── turret (rear circular brass turntable, swivels about +Z / glTF +Y)
          │           ├── cyl.lower.barrel (lower hydraulic barrel, aims at cyl.lower.rod)
          │           └── arm.lower (rear upright poppy-red steel boom, pitches about +X)
          │                 ├── cyl.lower.rod (aims at cyl.lower.barrel)
          │                 ├── cyl.mid.barrel (upper-rear hydraulic barrel, aims at cyl.mid.rod)
          │                 └── arm.mid (forward-rising poppy-red steel boom, pitches about +X)
          │                       ├── cyl.mid.rod (aims at cyl.mid.barrel)
          │                       ├── cyl.fore.barrel (forearm hydraulic barrel, aims at cyl.fore.rod)
          │                       └── arm.fore (forward-dropping forearm boom, pitches about +X)
          │                             ├── cyl.fore.rod (aims at cyl.fore.barrel)
          │                             └── wrist (brass claw yoke, pitches about +X)
          │                                   ├── jaw.front (curved serrated bare-steel front pincer jaw)
          │                                   └── jaw.back (curved serrated bare-steel rear pincer jaw)
          ├── wheel.fl (front-left 5-spoke brass wheel, leather tyre, rolls about +X)
          ├── wheel.fr (front-right 5-spoke brass wheel, leather tyre, rolls about +X)
          ├── wheel.bl (rear-left 5-spoke brass wheel, leather tyre, rolls about +X)
          ├── wheel.br (rear-right 5-spoke brass wheel, leather tyre, rolls about +X)
          └── cowl (shell joint; matches chassis bounce; rests at block end)
                ├── eye-mount.L -> eye.L, eyelid.L, eyelid.low.L
                ├── eye-mount.R -> eye.R, eyelid.R, eyelid.low.R
                ├── clasp.L -> hook.L
                └── clasp.R -> hook.R
"""
import json
import math
import os
import sys

sys.dont_write_bytecode = True

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import models_b_parts as MP  # noqa: E402  (bootstraps shared kit path)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import crew_kit as CK  # noqa: E402
import crew_parts as CP  # noqa: E402
from crew_kit import MIRROR_X, R, T  # noqa: E402
import propkit as K  # noqa: E402

SLUG, GID = 'grabber', 'gearling.06'
PAINT = (0.68, 0.18, 0.11)      # matte dusty terracotta-brick red enamel, matched to Look C reference.png
IRIS = (0.19, 0.58, 0.54)       # bright luminous seafoam-teal, as drawn in C-pair-3b-1.jpg

# Wheel & chassis dimensions (metres, Blender axes: front -Y, left +X, up +Z) — matched to Look C outline!
R_WHEEL = 0.078
W_WHEEL = 0.030
WHEEL_X = 0.153
FRONT_Y = -0.162
REAR_Y = 0.180

DECK_Z0 = 0.124
DECK_Z1 = 0.138

# Cowl work shape: wide, low, soft rounded red loaf sitting LOW on brass deck between 4 big spoked wheels!
COWL_C = (0.0, -0.068, 0.208)
COWL_H = (0.136, 0.144, 0.064)   # width 0.272 m, length 0.288 m, top ~0.291 m; matches Look C red dome!
# Look C Body 6 eye spec matched within <= 5% of Look C reference.png from yaw=-46, pitch=8, 75 mm
EYE_SPEC = dict(
    r=0.0278, depth=-0.0032, rim_in=0.0298, rim_out=0.0362, rim_h=0.0160,
    hole=0.0310, pad0=0.0332, pad1=0.0472,
)
EYE_YAW = 0.0

# Rear turntable & 3-segment jointed grabber arm kinematics (Y, Z in metres, matched to Look C outline)
TURRET_Y = 0.194
P0 = (0.188, 0.194)     # shoulder hinge on rear brass turntable
P1 = (0.274, 0.398)     # rear elbow hinge (leans cleanly backward as drawn)
P2 = (0.072, 0.506)     # high knee hinge
P3 = (-0.068, 0.408)    # wrist yoke hinge
JAW_F = (-0.094, 0.400)  # front pincer jaw pivot (angled forward-down as drawn in Look C!)
JAW_B = (-0.058, 0.386)  # rear pincer jaw pivot

# Hydraulic cylinder pin points (Y, Z)
CYL_LOW_B = (0.228, 0.182)
CYL_LOW_R = (0.268, 0.336)
CYL_MID_B = (0.276, 0.428)
CYL_MID_R = (0.098, 0.526)
CYL_FORE_B = (0.048, 0.522)
CYL_FORE_R = (-0.052, 0.436)

DRIVE_SPEED = round(2.0 * math.pi * R_WHEEL / 1.0, 4)
FOLLOW_SPEED = round(2.0 * math.pi * R_WHEEL / 0.6, 4)
LAP_SPEED = round(2.0 * math.pi * R_WHEEL / 0.4, 4)

CLIPS = {
    'idle':       {'length': 3.6, 'loop': True},
    'drive':      {'length': 1.0, 'loop': True, 'ground_speed_mps': DRIVE_SPEED},
    'turn.left':  {'length': 1.2, 'loop': True},
    'turn.right': {'length': 1.2, 'loop': True},
    'follow':     {'length': 0.6, 'loop': True, 'ground_speed_mps': FOLLOW_SPEED},
    'hold':       {'length': 1.0, 'loop': True},
    'fold':       {'length': 2.6, 'loop': False, 'ends_in': 'block'},
    'unfold':     {'length': 2.6, 'loop': False, 'starts_in': 'block'},
    'clasp':      {'length': 1.0, 'loop': False, 'starts_in': 'block', 'ends_in': 'block'},
    'unclasp':    {'length': 1.0, 'loop': False, 'starts_in': 'block', 'ends_in': 'block'},
    'lap':        {'length': 0.4, 'loop': True, 'ground_speed_mps': LAP_SPEED},
    'happy':      {'length': 1.8, 'loop': False},
    'grip':       {'length': 2.8, 'loop': False},
    'blink':      {'length': 0.3, 'loop': False},
}


def q_gltf(axis, deg):
    a = math.radians(deg) / 2.0
    n = math.sqrt(sum(c * c for c in axis))
    s = math.sin(a) / n
    return [axis[0] * s, axis[1] * s, axis[2] * s, math.cos(a)]


CHECK_POSES = (
    ({'turret': {'rotation': q_gltf((0, 1, 0), 22)},
      'arm.lower': {'rotation': q_gltf((1, 0, 0), -18)},
      'arm.mid': {'rotation': q_gltf((1, 0, 0), 26)},
      'arm.fore': {'rotation': q_gltf((1, 0, 0), -14)},
      'jaw.front': {'rotation': q_gltf((1, 0, 0), -22)},
      'jaw.back': {'rotation': q_gltf((1, 0, 0), 22)},
      'wheel.fl': {'rotation': q_gltf((1, 0, 0), 90)}}, 0.0),
    ({'chassis': {'scale': [0.55, 0.55, 0.55]},
      'arm.lower': {'rotation': q_gltf((1, 0, 0), -40)},
      'arm.mid': {'rotation': q_gltf((1, 0, 0), 65)},
      'wheel.fl': {'translation': [-0.06, 0.0, 0.03], 'scale': [0.5, 0.5, 0.5]}}, 0.5),
    ({'chassis': {'translation': [0.0, 0.0, 0.0], 'scale': [0.24, 0.24, 0.24]},
      'turret': {'translation': [0.0, 0.0, 0.0], 'scale': [0.28, 0.28, 0.28]},
      'wheel.fl': {'translation': [0.0, 0.0, 0.0], 'scale': [0.25, 0.25, 0.25]},
      'wheel.fr': {'translation': [0.0, 0.0, 0.0], 'scale': [0.25, 0.25, 0.25]},
      'wheel.bl': {'translation': [0.0, 0.0, 0.0], 'scale': [0.25, 0.25, 0.25]},
      'wheel.br': {'translation': [0.0, 0.0, 0.0], 'scale': [0.25, 0.25, 0.25]}}, 1.0),
)


def make_arm_beam(crew, name, p0, p1, half_x, w0, w1, lugs=()):
    """A riveted poppy-red boxed steel arm link with recessed side channel webs, brass pivot knuckles & lugs."""
    seg = crew.seg
    paint = crew.mat('paint')
    brass = crew.mat('brass')
    steel = crew.mat('steel')
    dark = crew.mat('dark')

    # Outer main tapered arm body in Y-Z plane, extruded along X
    outer = MP.outline_along([p0, p1], [w0, w1], cap_segs=seg(10, 6))
    body = CK.extrude(name + '-body', outer, -half_x, half_x, mat=paint, axis='X')
    CK.bevel(body, 0.0028, segments=seg(2, 1), angle=32.0)
    parts = [body]

    # Recessed side channel trim frame (gives the machined red steel box-beam look of C-pair-3b-1.jpg)
    p0v, p1v = np.array(p0, dtype=float), np.array(p1, dtype=float)
    dvec = p1v - p0v
    dlen = float(np.linalg.norm(dvec))
    u = dvec / dlen
    # inset pocket along beam middle
    q0 = tuple(p0v + u * (w0 + 0.012))
    q1 = tuple(p1v - u * (w1 + 0.012))
    if np.linalg.norm(np.array(q1) - np.array(q0)) > 0.025:
        pocket = MP.outline_along([q0, q1], [w0 * 0.58, w1 * 0.58], cap_segs=seg(6, 4))
        for sgn in (-1.0, 1.0):
            # Clean bevelled stamped poppy-red steel relief panel (matches C-pair-3b-1.jpg painted channel!)
            rim = CK.extrude('rim', pocket, sgn * (half_x - 0.0002), sgn * (half_x + 0.0024), mat=paint, axis='X')
            parts.append(rim)

    # Heavy brass pivot collars & steel hinge bolts at both endpoints
    for pt, wr in ((p0, w0), (p1, w1)):
        parts.append(MP.pin_x(crew, 'ring', pt, wr * 0.88, half_x + 0.0032, mat='brass', segs=16))
        parts.append(MP.pin_x(crew, 'bolt', pt, wr * 0.44, half_x + 0.0060, mat='steel', segs=12))

    # Physical brass mounting lugs connecting the arm solidly to hydraulic cylinder pins
    for (anchor_yz, pin_yz, lug_r) in lugs:
        lug_out = MP.outline_along([anchor_yz, pin_yz], [lug_r * 1.15, lug_r], cap_segs=seg(8, 5))
        lug = CK.extrude('lug', lug_out, -0.011, 0.011, mat=brass, axis='X')
        CK.bevel(lug, 0.0014, segments=1, angle=35.0)
        parts.append(lug)
        # Clevis fork cheeks around the cylinder eye (open in middle for barrel/rod eye)
        for sx in (-0.0085, 0.0085):
            parts.append(MP.pin_x(crew, 'ear', pin_yz, lug_r * 0.92, 0.0028, mat='brass', segs=12, x=sx))
        parts.append(MP.pin_x(crew, 'lpin', pin_yz, lug_r * 0.42, 0.0135, mat='steel', segs=10))

    return CK.join(parts, name)


def make_pincer_jaw(crew, name, pivot_yz, sign_y):
    """One curved, serrated bare-steel pincer jaw (sign_y=-1 for front jaw, +1 for rear jaw).
    Built in world coordinates relative to origin, then placed cleanly at pivot_yz.
    """
    seg = crew.seg
    steel = crew.mat('steel')
    brass = crew.mat('brass')
    dark = crew.mat('dark')

    # Local Y-Z profile relative to pivot (0, 0):
    # arcs outward along sign_y*Y and down along -Z, then hooks back inward at the tip
    s = float(sign_y)
    pts = [
        (0.0, 0.0),
        (s * 0.022, -0.006),
        (s * 0.036, -0.024),
        (s * 0.030, -0.049),
        (s * 0.012, -0.066),
    ]
    halfs = [0.0095, 0.0088, 0.0082, 0.0075, 0.0052]
    outline = MP.outline_along(pts, halfs, cap_segs=seg(8, 5))
    body = CK.extrude(name + '-body', outline, -0.012, 0.012, mat=steel, axis='X')
    CK.bevel(body, 0.0016, segments=seg(2, 1), angle=32.0)
    parts = [body]

    # Side lightening flutes/ridges on the forged jaw
    for sx in (-0.012, 0.012):
        boss = CK.xform(CK.disc('jb', 0.0085, -0.0025, 0.0025, segs=seg(14, 8), mat=brass, edge=0.0008),
                        T(sx, 0.0, 0.0) @ R('Y', 90.0))
        parts.append(boss)
    parts.append(CK.xform(CK.disc('jp', 0.0042, -0.016, 0.016, segs=seg(10, 6), mat=steel, edge=0.0008),
                          R('Y', 90.0)))

    # Carved serrated gripping teeth along the inner lower biting edge (facing -s along Y)
    tooth_pts = [
        (s * 0.018, -0.044),
        (s * 0.014, -0.050),
        (s * 0.010, -0.056),
        (s * 0.005, -0.062),
    ]
    for (ty, tz) in tooth_pts:
        tbox = CK.rbox('tooth', (-0.0115, -0.0028, -0.0022), (0.0115, 0.0028, 0.0022),
                       r=0.0005, segs=1, mat=steel)
        # Rotate tooth inward toward the opposite jaw
        parts.append(CK.xform(tbox, T(0.0, ty - s * 0.0045, tz + 0.0015) @ R('X', s * 38.0)))

    # Tip rubber/dark grip pad notch detail
    parts.append(CK.xform(CK.rbox('tip', (-0.010, -0.003, -0.002), (0.010, 0.003, 0.002),
                                  r=0.0005, segs=1, mat=dark),
                          T(0.0, s * 0.0035, -0.066) @ R('X', s * 42.0)))

    return CK.join(parts, name)


def build(lite=False, tex=None):
    crew = CK.Crew(SLUG, GID, skill='grips', colour='poppy red',
                   paint_rgb=PAINT, eye_rgb=IRIS, lite=lite, tex=tex, seed=6)
    MP.add_custom_mats(crew, with_lamp_glass=False)
    crew.shell_joints = ['cowl']
    crew.extras = {
        'gearling': 6,
        'look': 'Look C body 6, the four-wheeled grabber cart',
        'skill': 'grips',
        'colour': 'poppy red',
        'made_by': 'tools/art/gearling-crew/grabber.py',
    }
    seg = crew.seg
    brass = crew.mat('brass')
    steel = crew.mat('steel')
    gun = crew.mat('gunmetal')
    dark = crew.mat('dark')

    # ------------------------------------------------------------------ skeleton
    crew.joint('body', None, (0.0, 0.0, 0.10),
               extras={'what': 'whole working body: stays at rest at block end; hops in happy'})
    crew.joint('chassis', 'body', (0.0, 0.0, 0.10),
               extras={'what': 'flatbed brass deck & open clockwork undercarriage; shrinks inside cube in fold'})
    crew.joint('gear', 'chassis', (0.0, FRONT_Y, R_WHEEL),
               extras={'what': 'front axle differential brass spur gear; turns about +X', 'axis': [1, 0, 0]})

    # Rear turntable & 3-segment jointed hydraulic grabber arm
    crew.joint('turret', 'chassis', (0.0, TURRET_Y, DECK_Z1),
               extras={'what': 'rear circular brass turntable; swivels about +Z (glTF +Y)', 'axis': [0, 1, 0]})
    crew.joint('arm.lower', 'turret', MP.P3(P0),
               extras={'what': 'lower red steel boom; pitches about +X', 'axis': [1, 0, 0]})
    crew.joint('arm.mid', 'arm.lower', MP.P3(P1),
               extras={'what': 'middle forward-rising red steel boom; pitches about +X', 'axis': [1, 0, 0]})
    crew.joint('arm.fore', 'arm.mid', MP.P3(P2),
               extras={'what': 'forearm red steel boom; pitches about +X', 'axis': [1, 0, 0]})
    crew.joint('wrist', 'arm.fore', MP.P3(P3),
               extras={'what': 'brass pincer wrist yoke; pitches about +X', 'axis': [1, 0, 0]})
    crew.joint('jaw.front', 'wrist', MP.P3(JAW_F),
               extras={'what': 'front curved serrated steel pincer jaw; opens/closes about +X', 'axis': [1, 0, 0]})
    crew.joint('jaw.back', 'wrist', MP.P3(JAW_B),
               extras={'what': 'rear curved serrated steel pincer jaw; opens/closes about +X', 'axis': [1, 0, 0]})

    # Four independently rolling spoked brass wheels with worn leather tyres
    crew.joint('wheel.fl', 'body', (WHEEL_X, FRONT_Y, R_WHEEL),
               extras={'what': 'front-left wheel; rolls forward about +X', 'axis': [1, 0, 0], 'radius_m': R_WHEEL})
    crew.joint('wheel.fr', 'body', (-WHEEL_X, FRONT_Y, R_WHEEL),
               extras={'what': 'front-right wheel; rolls forward about +X', 'axis': [1, 0, 0], 'radius_m': R_WHEEL})
    crew.joint('wheel.bl', 'body', (WHEEL_X, REAR_Y, R_WHEEL),
               extras={'what': 'rear-left wheel; rolls forward about +X', 'axis': [1, 0, 0], 'radius_m': R_WHEEL})
    crew.joint('wheel.br', 'body', (-WHEEL_X, REAR_Y, R_WHEEL),
               extras={'what': 'rear-right wheel; rolls forward about +X', 'axis': [1, 0, 0], 'radius_m': R_WHEEL})
    crew.joint('cowl', 'body', COWL_C,
               extras={'what': 'painted poppy-red cover carrying eyes, lids, clasps & sockets; rests at block end'})

    # ------------------------------------------------------------------ cowl shell (shared 20 cm block skin)
    MP.configure_look_c_eye_spec(EYE_SPEC)
    warp = MP.DomeLoaf(COWL_C, COWL_H, r_side=0.052, r_top=0.048, r_bottom=0.008, dome=0.019,
                       spread=0.20, z_shift=0.000, z_expand=0.42, taper=(0.08, 0.06))
    turn = {
        'eye.L': Matrix.Rotation(math.radians(EYE_YAW), 3, 'Z'),
        'eye.R': Matrix.Rotation(math.radians(-EYE_YAW), 3, 'Z'),
    }
    skin = CP.Skin(crew, warp, turn=turn, cap_hide=(COWL_C, 0.2)).build()
    eyes = MP.add_look_c_eyes(crew, skin, 'cowl')
    clasp = CP.add_clasps(crew, skin, 'cowl')

    # Riveted brass skirt band hugging the lower rim of the red cowl right onto the flatbed deck
    MP.make_skirt(crew, COWL_C, COWL_H, r_side=0.052, z0=DECK_Z1 - 0.002, z1=DECK_Z1 + 0.016, name='skirt')

    # ------------------------------------------------------------------ four wheels (big spoked brass, dark rims)
    wheel_tpl = MP.make_wheel(crew, 'wheel', R_WHEEL, W_WHEEL, spokes=5, studded=False,
                              tyre_thick=0.0145, hub_r=0.0210, rim_thick=0.0074, spoke_phase_deg=44.0)
    crew.template('wheel', wheel_tpl, importance=1.6 if lite else 2.0, smooth_angle=35.0)
    crew.place('wheel', 'wheel.fl', T(WHEEL_X, FRONT_Y, R_WHEEL), name='wheel-fl')
    crew.place('wheel', 'wheel.fr', T(-WHEEL_X, FRONT_Y, R_WHEEL) @ MIRROR_X, name='wheel-fr')
    crew.place('wheel', 'wheel.bl', T(WHEEL_X, REAR_Y, R_WHEEL), name='wheel-bl')
    crew.place('wheel', 'wheel.br', T(-WHEEL_X, REAR_Y, R_WHEEL) @ MIRROR_X, name='wheel-br')

    # ------------------------------------------------------------------ flatbed brass deck & open clockwork chassis
    ch_parts = []
    # Main rounded-rectangle flatbed brass deck plate (low between big wheels, rear carrying circular turntable)
    ch_parts.append(CK.rbox('deck-main', (-0.138, -0.208, DECK_Z0), (0.138, 0.264, DECK_Z1),
                            r=0.014, segs=seg(3, 2), mat=brass))
    # Lower perimeter bevel bead & underside chassis subframe skirt
    ch_parts.append(CK.rbox('deck-bead', (-0.141, -0.211, DECK_Z0 + 0.002), (0.141, 0.267, DECK_Z0 + 0.009),
                            r=0.006, segs=seg(2, 1), mat=brass))
    ch_parts.append(CK.rbox('sub-belly', (-0.098, -0.172, 0.106), (0.098, 0.205, DECK_Z0 + 0.002),
                            r=0.006, segs=1, mat=brass))

    # Rivets along flatbed deck side edges
    if not lite:
        for sx in (-0.1412, 0.1412):
            for ry in np.linspace(-0.186, 0.236, 13):
                rv = CK.dome('dr', 0.0022, 0.0012, segs=6, rings=1, mat=steel)
                ch_parts.append(CK.xform(rv, T(sx, float(ry), DECK_Z0 + 0.0055) @ R('Y', 90.0 if sx > 0 else -90.0)))

    # Open lower chassis truss side rails & crossbars (keeps spring drum, gears & shocks clearly visible!)
    for sx in (-0.088, 0.088):
        ch_parts.append(MP.box_strut('rail-f', (sx, FRONT_Y + 0.004, 0.108), (sx, FRONT_Y, R_WHEEL), 0.015, 0.019, brass, 0.0014))
        ch_parts.append(MP.box_strut('rail-mid', (sx, FRONT_Y + 0.004, 0.092), (sx, 0.030, 0.088), 0.011, 0.015, brass, 0.0012))
        ch_parts.append(MP.box_strut('drum-hang', (sx, 0.030, 0.118), (sx, 0.030, 0.082), 0.013, 0.017, brass, 0.0014))
        # Rear horizontal radius/swing arm linking central drum bracket to rear axle boss
        ch_parts.append(MP.box_strut('swing-arm', (sx, 0.032, 0.072), (sx * 1.12, REAR_Y, R_WHEEL),
                                     0.012, 0.018, brass, 0.0014))
        # Twin angled rear coil shock damper rods (coil springs placed on own swatch part below for crisp atlas bake)
        p_top = (sx * 1.04, 0.114, DECK_Z0 + 0.001)
        p_bot = (sx * 1.12, REAR_Y - 0.008, R_WHEEL + 0.004)
        ch_parts.append(MP.strut('shk-rod', p_top, p_bot, 0.0038, steel, segs=seg(10, 6)))
        # Brass spring cups at top & bottom of each shock
        ch_parts.append(CK.xform(CK.disc('sc-t', 0.012, -0.004, 0.004, segs=seg(12, 8), mat=brass, edge=0.0008),
                                 T(*p_top)))
        ch_parts.append(CK.xform(CK.disc('sc-b', 0.0115, -0.004, 0.004, segs=seg(12, 8), mat=brass, edge=0.0008),
                                 T(*p_bot)))
        # Rear axle bearing housing
        ch_parts.append(CK.xform(CK.disc('rbear', 0.016, -0.011, 0.011, segs=seg(14, 8), mat=brass, edge=0.001),
                                 T(sx * 1.12, REAR_Y, R_WHEEL) @ R('Y', 90.0)))
        # Front axle bearing housing
        ch_parts.append(CK.xform(CK.disc('fbear', 0.016, -0.011, 0.011, segs=seg(14, 8), mat=brass, edge=0.001),
                                 T(sx, FRONT_Y, R_WHEEL) @ R('Y', 90.0)))

    # Front & rear steel axle shafts spanning cleanly into the wheel hubs
    ch_parts.append(CK.xform(CK.disc('axle-f', 0.0075, -(WHEEL_X - 0.008), WHEEL_X - 0.008,
                                     segs=seg(14, 8), mat=steel, edge=0.001),
                             T(0.0, FRONT_Y, R_WHEEL) @ R('Y', 90.0)))
    ch_parts.append(CK.xform(CK.disc('axle-r', 0.0075, -(WHEEL_X - 0.008), WHEEL_X - 0.008,
                                     segs=seg(14, 8), mat=steel, edge=0.001),
                             T(0.0, REAR_Y, R_WHEEL) @ R('Y', 90.0)))

    # Central clockwork brass mainspring drum (prominently visible from BOTH sides under the deck!)
    ch_parts.append(MP.make_spring_drum(crew, 'spring-drum', (0.0, 0.032, 0.088), radius=0.044, half_x=0.056))
    # Rear idler sprocket shaft & meshing intermediate gear shaft
    ch_parts.append(CK.xform(CK.disc('int-shaft', 0.0058, -0.088, 0.088, segs=seg(12, 8), mat=steel),
                             T(0.0, -0.098, 0.086) @ R('Y', 90.0)))
    # Side roller chain sprockets on BOTH flanks (chains placed on chassis-coils swatch part below for crisp atlas!)
    for sx_c, tag in ((0.078, 'l'), (-0.078, 'r')):
        ch_parts.append(CK.xform(MP.make_spur_gear(crew, 'sprock-mid-' + tag, 16, 0.025, 0.030, 0.010, mat='brass'),
                                 T(sx_c, 0.032, 0.088)))
        ch_parts.append(CK.xform(MP.make_spur_gear(crew, 'sprock-f-' + tag, 14, 0.019, 0.024, 0.010, mat='brass'),
                                 T(sx_c, -0.098, 0.086)))
    # Meshing brass gears right behind front differential (worm coil placed on swatch part below)
    ch_parts.append(CK.xform(MP.make_spur_gear(crew, 'pinion-c', 18, 0.022, 0.028, 0.015, mat='brass'),
                             T(0.028, -0.104, 0.088)))
    ch_parts.append(CK.xform(MP.make_spur_gear(crew, 'pinion-r', 16, 0.020, 0.026, 0.015, mat='brass'),
                             T(-0.030, -0.104, 0.088)))

    # Fixed lower bolted brass ring of rear turntable on the flatbed deck
    tb_prof = [
        (0.0, 0.0), (0.084, 0.0), (0.084, 0.007), (0.078, 0.010), (0.078, 0.016), (0.070, 0.018), (0.0, 0.018),
    ]
    ch_parts.append(CK.xform(CK.lathe('turret-base', tb_prof, segs=seg(32, 16), mat=brass),
                             T(0.0, TURRET_Y, DECK_Z1 - 0.001)))
    if not lite:
        for i in range(12):
            a = 2.0 * math.pi * i / 12
            rv = CK.dome('tbr', 0.0022, 0.0013, segs=6, rings=1, mat=steel)
            ch_parts.append(CK.xform(rv, T(0.069 * math.cos(a), TURRET_Y + 0.069 * math.sin(a), DECK_Z1 + 0.007)))

    chassis = CK.join(ch_parts, 'chassis')
    crew.template('chassis', chassis, importance=2.4, smooth_angle=35.0)
    crew.place('chassis', 'chassis', Matrix.Identity(4), name='chassis')

    # Rear shock coil springs, front worm coil & bilateral roller chains as dedicated swatch part (keeps atlas 100% clean)
    coil_parts = [
        MP.coil_spring('front-worm', (-0.024, FRONT_Y, R_WHEEL), (0.022, FRONT_Y, R_WHEEL),
                       0.0135, 0.0028, 6.5 if not lite else 4.0, brass,
                       per_turn=seg(12, 8), wire_segs=seg(6, 4)),
        MP.make_chain_loop(crew, 'chain-l', 0.078, (0.032, 0.088), 0.030, (-0.098, 0.086), 0.023, width=0.0075),
        MP.make_chain_loop(crew, 'chain-r', -0.078, (0.032, 0.088), 0.030, (-0.098, 0.086), 0.023, width=0.0075),
    ]
    for sx in (-0.088, 0.088):
        p_top = (sx * 1.04, 0.114, DECK_Z0 + 0.001)
        p_bot = (sx * 1.12, REAR_Y - 0.008, R_WHEEL + 0.004)
        coil_parts.append(MP.coil_spring('shk-coil',
                                         Vector(p_top).lerp(Vector(p_bot), 0.12),
                                         Vector(p_top).lerp(Vector(p_bot), 0.86),
                                         0.010, 0.0024, 6.5 if not lite else 4.5, steel,
                                         per_turn=seg(14, 8), wire_segs=seg(6, 4)))
    crew.part('chassis-coils', CK.join(coil_parts, 'chassis-coils'), 'chassis', uv='swatch', smooth_angle=35.0)

    # Front differential rotating brass spur gear & ribbed central barrel (on 'gear' joint, turns with wheels!)
    diff_parts = [
        CK.xform(MP.make_spur_gear(crew, 'diff-l', 22, 0.025, 0.031, 0.012, mat='brass', spokes=5), T(0.024, 0.0, 0.0)),
        CK.xform(MP.make_spur_gear(crew, 'diff-r', 20, 0.022, 0.028, 0.012, mat='brass', spokes=5), T(-0.026, 0.0, 0.0)),
        # Ribbed central brass differential drum between the two spur gears
        CK.xform(CK.disc('diff-core', 0.019, -0.018, 0.016, segs=seg(20, 10), mat=brass, edge=0.0015), R('Y', 90.0)),
    ]
    for rx in (-0.012, -0.004, 0.004, 0.010):
        diff_parts.append(CK.xform(CK.ring('rib', 0.018, 0.0225, rx - 0.0015, rx + 0.0015,
                                           segs=seg(20, 10), mat=gun, edge=0.0004), R('Y', 90.0)))
    crew.template('diff-gear', CK.join(diff_parts, 'diff-gear'), importance=1.2, smooth_angle=32.0)
    crew.place('diff-gear', 'gear', T(0.0, FRONT_Y, R_WHEEL), name='diff-gear')

    # ------------------------------------------------------------------ rear brass turntable ('turret')
    tur_parts = []
    # Rotating upper brass collar + domed cap sitting atop the fixed turntable base
    tu_prof = [
        (0.0, 0.014), (0.072, 0.014), (0.072, 0.026), (0.066, 0.030), (0.060, 0.030), (0.056, 0.034), (0.0, 0.034),
    ]
    tur_parts.append(CK.xform(CK.lathe('turret-top', tu_prof, segs=seg(30, 14), mat=brass),
                              T(0.0, TURRET_Y, DECK_Z1)))
    # Twin heavy cast-brass clevis cheeks supporting the shoulder hinge P0 = (0.134, 0.214)
    cheek_out = MP.outline_along([(TURRET_Y - 0.014, DECK_Z1 + 0.022), P0, (TURRET_Y + 0.032, DECK_Z1 + 0.022)],
                                 [0.018, 0.016, 0.015], cap_segs=seg(8, 5))
    for sx in (-0.025, 0.025):
        ch = CK.extrude('cheek', cheek_out, sx - 0.0055, sx + 0.0055, mat=brass, axis='X')
        CK.bevel(ch, 0.0018, segments=1, angle=35.0)
        tur_parts.append(ch)
    tur_parts.append(MP.pin_x(crew, 'sh-pin', P0, 0.0085, 0.034, mat='steel', segs=14))
    # Rear brass lug connecting turret solidly to lower hydraulic cylinder barrel pin CYL_LOW_B
    low_lug = MP.outline_along([(TURRET_Y + 0.020, DECK_Z1 + 0.022), CYL_LOW_B], [0.012, 0.009], cap_segs=seg(6, 4))
    for sx in (-0.010, 0.010):
        tur_parts.append(CK.extrude('clug', low_lug, sx - 0.003, sx + 0.003, mat=brass, axis='X'))
    tur_parts.append(MP.pin_x(crew, 'clug-pin', CYL_LOW_B, 0.0042, 0.014, mat='steel', segs=10))

    crew.template('turret', CK.join(tur_parts, 'turret'), importance=1.4, smooth_angle=32.0)
    crew.place('turret', 'turret', Matrix.Identity(4), name='turret')

    # ------------------------------------------------------------------ 3-segment poppy-red grabber arm
    # 1. arm.lower: P0 -> P1 + brass cylinder lugs + clamped rear dark hydraulic flex hose
    al_parts = [
        make_arm_beam(crew, 'arm-lower', P0, P1, half_x=0.024, w0=0.027, w1=0.022,
                      lugs=[((0.238, 0.330), CYL_LOW_R, 0.0095),
                            (P1, CYL_MID_B, 0.0105)]),
    ]
    # Curved dark-rubber hydraulic flex hose bolted along rear side of lower arm (physically clamped at 3 points!)
    hose_pts = [
        (0.021, 0.224, 0.214),
        (0.026, 0.256, 0.280),
        (0.028, 0.284, 0.342),
        (0.026, 0.298, 0.388),
        (0.022, 0.290, 0.420),
        (0.012, 0.276, 0.428),
    ]
    al_parts.append(CK.sweep('hyd-hose', MP.catmull(hose_pts, seg(5, 3)), 0.0036, segs=seg(8, 5), mat=dark, caps=True))
    # Brass hose clamps physically connecting hose to lower arm beam
    for (hy, hz), (ay, az) in (((0.224, 0.214), (0.194, 0.220)),
                               ((0.284, 0.342), (0.244, 0.340)),
                               ((0.290, 0.420), (0.270, 0.402))):
        al_parts.append(MP.box_strut('hclamp', (0.018, ay, az), (0.025, hy, hz), 0.006, 0.007, brass, 0.0))
    crew.template('arm-lower', CK.join(al_parts, 'arm-lower'), importance=2.2 if lite else 1.8, smooth_angle=32.0)
    crew.place('arm-lower', 'arm.lower', Matrix.Identity(4), name='arm-lower')

    # 2. arm.mid: P1 -> P2 + upper cylinder mounting lugs
    am_mesh = make_arm_beam(crew, 'arm-mid', P1, P2, half_x=0.020, w0=0.022, w1=0.019,
                            lugs=[((0.114, 0.482), CYL_MID_R, 0.0095),
                                  (P2, CYL_FORE_B, 0.0095)])
    crew.template('arm-mid', am_mesh, importance=2.0, smooth_angle=32.0)
    crew.place('arm-mid', 'arm.mid', Matrix.Identity(4), name='arm-mid')

    # 3. arm.fore: P2 -> P3 + forearm cylinder lug
    af_mesh = make_arm_beam(crew, 'arm-fore', P2, P3, half_x=0.017, w0=0.019, w1=0.016,
                            lugs=[((-0.036, 0.432), CYL_FORE_R, 0.0088)])
    crew.template('arm-fore', af_mesh, importance=1.5, smooth_angle=32.0)
    crew.place('arm-fore', 'arm.fore', Matrix.Identity(4), name='arm-fore')

    # ------------------------------------------------------------------ 3 real aiming hydraulic cylinders
    cyl_lower = MP.make_cylinder_pair(crew, 'lower', CYL_LOW_B, CYL_LOW_R, 0.0095, 0.0052, 'turret', 'arm.lower')
    cyl_mid = MP.make_cylinder_pair(crew, 'mid', CYL_MID_B, CYL_MID_R, 0.0096, 0.0052, 'arm.lower', 'arm.mid')
    cyl_fore = MP.make_cylinder_pair(crew, 'fore', CYL_FORE_B, CYL_FORE_R, 0.0086, 0.0046, 'arm.mid', 'arm.fore')

    # ------------------------------------------------------------------ wrist yoke & twin serrated bare-steel jaws
    wr_parts = [
        # Heavy machined brass wrist links connecting P3 cleanly to JAW_F and JAW_B (no self-folding outline!)
        CK.extrude('yoke-f', MP.outline_along([P3, JAW_F], [0.015, 0.012], cap_segs=seg(8, 5)),
                   -0.018, 0.018, mat=brass, axis='X'),
        CK.extrude('yoke-b', MP.outline_along([P3, JAW_B], [0.015, 0.012], cap_segs=seg(8, 5)),
                   -0.0175, 0.0175, mat=brass, axis='X'),
        MP.pin_x(crew, 'wp-main', P3, 0.0065, 0.023, mat='steel', segs=12),
        MP.pin_x(crew, 'wp-jf', JAW_F, 0.0052, 0.022, mat='steel', segs=12),
        MP.pin_x(crew, 'wp-jb', JAW_B, 0.0052, 0.022, mat='steel', segs=12),
    ]
    crew.template('wrist', CK.join(wr_parts, 'wrist'), importance=1.6, smooth_angle=30.0)
    crew.place('wrist', 'wrist', Matrix.Identity(4), name='wrist')

    # Front & rear serrated bare-steel pincer jaws (angled forward-down along forearm axis, Look C!)
    jf = CK.xform(make_pincer_jaw(crew, 'jaw-front', JAW_F, sign_y=-1.0), R('X', -34.0))
    jb = CK.xform(make_pincer_jaw(crew, 'jaw-back', JAW_B, sign_y=1.0), R('X', -20.0))
    crew.template('jaw-front', jf, importance=2.2, smooth_angle=30.0)
    crew.template('jaw-back', jb, importance=2.2, smooth_angle=30.0)
    crew.place('jaw-front', 'jaw.front', T(0.0, JAW_F[0], JAW_F[1]), name='jaw-front')
    crew.place('jaw-back', 'jaw.back', T(0.0, JAW_B[0], JAW_B[1]), name='jaw-back')

    # ------------------------------------------------------------------ markers, collision, rig data
    top_cowl = float(skin.wrk[:, 2].max())
    crew.marker('carry-spot', 'cowl', (0.0, COWL_C[1], top_cowl), 'top socket carry spot', out=(0.0, 0.0, 1.0))
    crew.marker('chirp', 'cowl', (0.0, COWL_C[1] - COWL_H[1] - 0.005, COWL_C[2] + 0.01),
                'where its voice comes from', out=(0.0, -1.0, 0.0))
    crew.marker('socket.top', 'cowl', (0.0, COWL_C[1], top_cowl), 'top brass socket', out=(0.0, 0.0, 1.0))
    crew.marker('socket.bottom', 'cowl', (0.0, COWL_C[1], float(skin.wrk[:, 2].min())), 'bottom brass socket',
                out=(0.0, 0.0, -1.0))
    crew.marker('grip-spot', 'wrist', (0.0, P3[0], P3[1] - 0.056),
                'center between the two serrated steel pincer jaws', out=(0.0, 0.0, -1.0))

    crew.collision((-0.175, -0.260, 0.0), (0.175, 0.285, 0.560))
    mounts = CP.fold_mounts(crew, skin, 'cowl')
    crew.data.update({
        'note': ('Look C body 6, the four-wheeled grabber cart (grips), poppy red. Built on crew_parts.py with '
                 'shared 20 cm block skin, 3D eyes/lids, clasps, sockets, spoked brass wheels with worn leather '
                 'tyres, differential spur gears, spring drum, coil shocks, rear brass turntable, 3-segment jointed '
                 'arm with three aiming hydraulic cylinders, and two serrated bare-steel pincer jaws.'),
        'eyes': eyes,
        'clasp': clasp,
        'cylinders': {'lower': cyl_lower, 'mid': cyl_mid, 'fore': cyl_fore},
        'fold': {
            'mounts': mounts,
            'block_box_m': MP.block_box_for_eye(EYE_SPEC),
            'sockets': {'top': [0.0, 0.2, 0.0], 'bottom': [0.0, 0.0, 0.0]},
        },
        'wheels': {
            'front': [{'joint': 'wheel.fl', 'radius_m': R_WHEEL}, {'joint': 'wheel.fr', 'radius_m': R_WHEEL}],
            'rear': [{'joint': 'wheel.bl', 'radius_m': R_WHEEL}, {'joint': 'wheel.br', 'radius_m': R_WHEEL}],
        },
        'clips': CLIPS,
        'look': {'reference': 'reference.png', 'game_camera': None},
    })
    crew.skin = skin
    return crew


def main(argv):
    out_dir, raw, tex, views = None, None, None, None
    flags = set()
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ('--raw', '--tex', '--views'):
            i += 1
            if a == '--raw':
                raw = argv[i]
            elif a == '--tex':
                tex = int(argv[i])
            else:
                views = argv[i].split(',')
        elif a.startswith('--'):
            flags.add(a)
        elif out_dir is None:
            out_dir = a
        i += 1
    if out_dir is None:
        raise SystemExit('usage: grabber.py -- OUT_DIR [--lite] [--raw RAW] [--build-only] [--views hero,...]')
    os.makedirs(out_dir, exist_ok=True)
    crew = build(lite='--lite' in flags, tex=tex)
    rep = crew.report()
    rep['skin'] = crew.skin.report()
    print('grabber:', json.dumps(rep))
    if views or '--build-only' in flags:
        crew.preview(os.path.join(out_dir, 'grabber-{view}.png'),
                     views=views or ['hero', 'front', 'side', 'back', 'face'], size=(960, 720), samples=40)
        crew.preview(os.path.join(out_dir, 'grabber-block-{view}.png'), views=['hero'], size=(960, 720), samples=40,
                     block=1.0)
        return
    import crew_finish
    res = crew_finish.finish(crew, out_dir, check_poses=CHECK_POSES, normal='--normal' in flags, raw_dir=raw,
                             pictures='--no-pictures' not in flags, bake='--flat' not in flags)
    print('finish:', 'ok' if res['ok'] else 'FAILED', res['glb'])
    if not res['ok']:
        raise SystemExit(1)
    if not crew.lite:
        with open(res['rig_map']) as f:
            rig = json.load(f)
        MP.make_size_spec(
            crew, rig, os.path.join(out_dir, SLUG + '.size.json'),
            note='Look C body 6 (C-pair-3b-1.jpg): four-wheeled grabber cart, cowl ~0.33 m, arm knee ~0.60 m',
            ref_source='ai-runs/aetherwild-demo/look/gearlings-v2/work/C/C-pair-3b-1.jpg',
        )


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
