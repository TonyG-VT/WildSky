"""Body 10: The Crane ("Lifts", gearling.10, slug 'crane'), cream white, four-wheeled carriage with outriggers, winch, open lattice boom & hanging hook.

Built on the shared Gearling kit (crew_kit, crew_mats, crew_parts, crew_finish) and Look C reference
work/C/C-pair-5-1.jpg (right half) and look-C.png #10.

Usage (studio Blender, headless):
    ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 \
        --python tools/art/gearling-crew/crane.py -- OUT_DIR [--lite] [--raw RAW_DIR] [--normal] \
        [--no-pictures] [--flat] [--build-only] [--views hero,front,side,back,face] [--rig-only]

Joint hierarchy (Blender axes: front -Y, left +X, up +Z; glTF: front +Z, left +X, up +Y):
  gearling.10 (root at floor 0,0,0)
    └── body (pivot 0,0,0.10: stays at rest at block end; hops in happy)
          ├── chassis (4-wheel lower brass carriage, differential, chain, lower turntable ring; shrinks in fold)
          │     ├── gear (front axle brass differential spur gear, turns about +X)
          │     ├── outrigger.L (left side stabilizer strut, retracts up/in during drive & fold, turns about +Y / glTF +Z)
          │     │     └── foot.L (left brass stabilizer pad, levels flat on ground)
          │     ├── outrigger.R (right side stabilizer strut, retracts up/in during drive & fold)
          │     │     └── foot.R (right brass stabilizer pad, levels flat on ground)
          │     └── house (upper brass turntable deck & rear winch A-frame; rotates about +Z / glTF +Y with cowl)
          │           ├── winch (rope-wound brass hoist drum, turns about +X)
          │           ├── cable.rear (hoist rope from winch top to elbow pulley, aims at boom.lower guide)
          │           └── boom.lower (lower open cream-white 3D steel lattice boom, pitches about +X)
          │                 ├── elbow.guide (empty target at elbow pulley top for cable.rear aiming)
          │                 └── boom.upper (upper open cream-white 3D steel lattice jib, pitches about +X)
          │                       ├── pulley.tip (grooved brass tip pulley sheave, turns about +X)
          │                       └── hook.pivot (gravity-leveled hanger at tip pulley center)
          │                             ├── cable.drop (vertical drop rope, scales along glTF Y as hook lowers/hoists)
          │                             └── hook.block (brass pulley block + forged steel J-hook, tracks cable.drop bottom)
          ├── wheel.fl (front-left 5-spoke brass wheel, leather tyre, rolls about +X)
          ├── wheel.fr (front-right 5-spoke brass wheel, leather tyre, rolls about +X)
          ├── wheel.bl (rear-left 5-spoke brass wheel, leather tyre, rolls about +X)
          ├── wheel.br (rear-right 5-spoke brass wheel, leather tyre, rolls about +X)
          └── cowl (cream-white shell + eyes/lids/clasps/sockets; pivot on X=0, Y=0 so it slews cleanly with house)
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

SLUG, GID = 'crane', 'gearling.10'
PAINT = (0.86, 0.82, 0.73)      # warm weathered antique cream-white, matched to Look C C-pair-5-1.jpg
IRIS = (0.16, 0.60, 0.44)       # bright jewel emerald-teal, as drawn in C-pair-5-1.jpg

# Wheel & lower carriage dimensions (metres, Blender axes: front -Y, left +X, up +Z)
R_WHEEL = 0.072
W_WHEEL = 0.026
WHEEL_X = 0.140
FRONT_Y = -0.128
REAR_Y = 0.130

CARRIAGE_Z0 = 0.084
CARRIAGE_Z1 = 0.126
DECK_Z0 = 0.154
DECK_Z1 = 0.168

# Deploying side outrigger stabilizer kinematics (left +X; right mirrored at -X)
OUT_PIVOT = (0.088, 0.010, 0.114)
OUT_FOOT = (0.158, 0.010, 0.012)   # brass foot pad bottom touches z = 0.000 cleanly!

# Cowl work shape: sleek low rounded cream-white dome over the central circular turntable (Look C)
COWL_C = (0.0, -0.024, 0.236)
COWL_H = (0.114, 0.124, 0.068)     # low rounded dome: bottom ~0.168 m, top ~0.304 + 0.017 dome = 0.321 m
EYE_YAW = 10.0

# Rear winch & 2-stage cream-white lattice crane boom kinematics (Y, Z, matched to Look C)
WINCH_YZ = (0.194, 0.232)
WINCH_TOP = (0.194, 0.266)         # rope leaves top of drum cleanly
B0 = (0.118, 0.204)                # lower boom foot hinge behind cowl
B1 = (0.036, 0.456)                # boom elbow hinge
ELBOW_GUIDE = (0.044, 0.492)       # top tangent of elbow guide pulley
B2 = (-0.258, 0.540)               # tip pulley center (top ~0.580 m, clear ahead of face)
TIP_R = 0.040
DROP_TOP_Z = B2[1]                 # vertical drop starts cleanly inside tip pulley groove
DROP_BOT_Z = 0.354                 # brass hook block clevis pin (hook bottom ~0.264 m)
DROP_LEN = DROP_TOP_Z - DROP_BOT_Z  # 0.186 m default hanging drop cable length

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
    'lift':       {'length': 3.0, 'loop': False},
    'blink':      {'length': 0.3, 'loop': False},
}


def q_gltf(axis, deg):
    a = math.radians(deg) / 2.0
    n = math.sqrt(sum(c * c for c in axis))
    s = math.sin(a) / n
    return [axis[0] * s, axis[1] * s, axis[2] * s, math.cos(a)]


CHECK_POSES = (
    ({'house': {'rotation': q_gltf((0, 1, 0), 22)},
      'cowl': {'rotation': q_gltf((0, 1, 0), 22)},
      'boom.lower': {'rotation': q_gltf((1, 0, 0), -12)},
      'boom.upper': {'rotation': q_gltf((1, 0, 0), 18)},
      'outrigger.L': {'rotation': q_gltf((0, 0, 1), 35)},
      'outrigger.R': {'rotation': q_gltf((0, 0, 1), -35)},
      'wheel.fl': {'rotation': q_gltf((1, 0, 0), 90)}}, 0.0),
    ({'chassis': {'scale': [0.55, 0.55, 0.55]},
      'boom.lower': {'rotation': q_gltf((1, 0, 0), 40)},
      'boom.upper': {'rotation': q_gltf((1, 0, 0), 60)},
      'wheel.fl': {'translation': [-0.05, 0.0, 0.03], 'scale': [0.5, 0.5, 0.5]}}, 0.5),
    ({'chassis': {'translation': [0.0, 0.0, 0.0], 'scale': [0.22, 0.22, 0.22]},
      'house': {'translation': [0.0, 0.0, 0.0], 'scale': [0.40, 0.40, 0.40]},
      'wheel.fl': {'translation': [0.0, 0.0, 0.0], 'scale': [0.28, 0.28, 0.28]},
      'wheel.fr': {'translation': [0.0, 0.0, 0.0], 'scale': [0.28, 0.28, 0.28]},
      'wheel.bl': {'translation': [0.0, 0.0, 0.0], 'scale': [0.28, 0.28, 0.28]},
      'wheel.br': {'translation': [0.0, 0.0, 0.0], 'scale': [0.28, 0.28, 0.28]}}, 1.0),
)


def make_lattice_boom(crew, name, p0_yz, p1_yz, hx0, hw0, hx1, hw1, bays, chord_w=0.0086, brace_w=0.0058):
    """Open cream-white 3D steel Warren truss lattice boom from p0_yz to p1_yz in Y-Z plane.
    Uses 'paint_truss' so the cream-white chords & diagonal braces keep their warm painted finish
    with subtle edge scuffs instead of stripping 100% to bare steel under Cycles' 3.5 mm edge mask!
    """
    seg = crew.seg
    paint = crew.mat('paint_truss')
    brass = crew.mat('brass')
    steel = crew.mat('steel')

    a = Vector((0.0, p0_yz[0], p0_yz[1]))
    b = Vector((0.0, p1_yz[0], p1_yz[1]))
    axis = b - a
    length = axis.length
    u = axis / length
    # In-plane perpendicular in Y-Z plane (rotated 90° CCW in Y-Z)
    n_yz = Vector((0.0, -u.z, u.y))
    n_x = Vector((1.0, 0.0, 0.0))

    def corner(t, sx, sn):
        hx = hx0 + (hx1 - hx0) * t
        hw = hw0 + (hw1 - hw0) * t
        return a + u * (length * t) + n_x * (sx * hx) + n_yz * (sn * hw)

    parts = []
    # 1. Four main corner steel angle chords (sharp crisp structural angle bars — no sub-texel slivers)
    for sx in (-1.0, 1.0):
        for sn in (-1.0, 1.0):
            parts.append(MP.box_strut('chord', corner(0.04, sx, sn), corner(0.96, sx, sn),
                                      chord_w, chord_w, paint, bevel_r=0.0))

    # 2. Cross-frame batten rings + Warren zig-zag diagonal lattice struts on all 4 faces
    n_bays = bays if not crew.lite else max(4, bays - 2)
    t_start, t_end = 0.08, 0.92
    ts = [t_start + (t_end - t_start) * i / n_bays for i in range(n_bays + 1)]

    # End framing rings
    for ti in (ts[0], ts[-1]):
        for sx in (-1.0, 1.0):
            parts.append(MP.box_strut('batten-s', corner(ti, sx, -1.0), corner(ti, sx, 1.0),
                                      brace_w, brace_w, paint, 0.0))
        for sn in (-1.0, 1.0):
            parts.append(MP.box_strut('batten-tb', corner(ti, -1.0, sn), corner(ti, 1.0, sn),
                                      brace_w, brace_w, paint, 0.0))

    # Diagonal Warren diagonals on left/right sides and top/bottom faces
    for i in range(n_bays):
        t0, t1 = ts[i], ts[i + 1]
        flip = 1.0 if (i % 2 == 0) else -1.0
        # Left & right side lattice webs
        for sx in (-1.0, 1.0):
            parts.append(MP.box_strut('diag-s', corner(t0, sx, -flip), corner(t1, sx, flip),
                                      brace_w * 0.95, brace_w * 0.95, paint, 0.0))
            # Intermediate vertical batten on side web for authentic industrial truss cadence
            if not crew.lite and i < n_bays - 1:
                parts.append(MP.box_strut('vert-s', corner(t1, sx, -1.0), corner(t1, sx, 1.0),
                                          brace_w * 0.85, brace_w * 0.85, paint, 0.0))
        # Top & bottom cross lacing
        for sn in (-1.0, 1.0):
            parts.append(MP.box_strut('diag-tb', corner(t0, -flip, sn), corner(t1, flip, sn),
                                      brace_w * 0.85, brace_w * 0.85, paint, 0.0))

    # 3. Painted cream-white side gusset end plates & brass hinge bosses at p0 and p1
    for t_end_pt, pt_yz, hx, hw in ((0.0, p0_yz, hx0, hw0), (1.0, p1_yz, hx1, hw1)):
        dir_in = u if t_end_pt == 0.0 else -u
        p_in = (pt_yz[0] + dir_in.y * 0.024, pt_yz[1] + dir_in.z * 0.024)
        g_out = MP.outline_along([pt_yz, p_in], [hw * 0.92, hw * 1.04], cap_segs=seg(8, 5))
        for sx in (-1.0, 1.0):
            gx = sx * hx
            gp = CK.extrude('gusset', g_out, gx - 0.0032, gx + 0.0032, mat=paint, axis='X')
            CK.bevel(gp, 0.0008, segments=1, angle=35.0)
            parts.append(gp)
        parts.append(MP.pin_x(crew, 'collar', pt_yz, hw * 0.65, hx + 0.0055, mat='brass', segs=16))
        parts.append(MP.pin_x(crew, 'hpin', pt_yz, hw * 0.34, hx + 0.0085, mat='steel', segs=12))

    return CK.join(parts, name)


def make_pulley_sheave(crew, name, radius, half_x, mat='brass', spokes=5):
    """A grooved circular brass pulley wheel centred at origin with axle along X."""
    seg = crew.seg
    m_p = crew.mat(mat)
    steel = crew.mat('steel')
    ns = seg(32, 16)
    r_grv = radius * 0.80
    r_hub = radius * 0.34
    prof = [
        (0.0, -half_x),
        (r_hub, -half_x),
        (r_hub, -half_x * 0.65),
        (r_grv, -half_x * 0.65),
        (radius, -half_x),
        (radius, -half_x * 0.72),
        (r_grv, -half_x * 0.25),
        (r_grv, half_x * 0.25),
        (radius, half_x * 0.72),
        (radius, half_x),
        (r_grv, half_x * 0.65),
        (r_hub, half_x * 0.65),
        (r_hub, half_x),
        (0.0, half_x),
    ]
    sheave = CK.xform(CK.lathe(name + '-sh', prof, segs=ns, mat=m_p), R('Y', 90.0))
    parts = [sheave]
    # Recessed dark lightening holes around web (skipped on lite to avoid sub-texel tiny islands)
    if not crew.lite:
        for i in range(spokes):
            a = 2.0 * math.pi * i / spokes
            rc = (r_hub + r_grv) * 0.52
            hole = CK.xform(CK.disc('ph', (r_grv - r_hub) * 0.26, -half_x * 0.70, half_x * 0.70,
                                    segs=seg(10, 6), mat=crew.mat('dark')),
                            T(0.0, rc * math.cos(a), rc * math.sin(a)) @ R('Y', 90.0))
            parts.append(hole)
    parts.append(CK.xform(CK.disc(name + '-ax', r_hub * 0.45, -half_x - 0.005, half_x + 0.005,
                                  segs=seg(12, 8), mat=steel, edge=0.0008), R('Y', 90.0)))
    return CK.join(parts, name)


def make_hook_block(crew, name):
    """Teardrop brass crane pulley block + steel swivel clevis + forged bare-steel J-hook.
    Origin (0, 0, 0) sits right at the top rope attachment pin so it meets cable.drop with zero gap!
    """
    seg = crew.seg
    brass = crew.mat('brass')
    steel = crew.mat('steel')
    dark = crew.mat('dark')

    parts = []
    # Top rope attachment thimble/ring at (0, 0, 0)
    parts.append(CK.xform(CK.disc('thimble', 0.0065, -0.006, 0.006, segs=seg(12, 8), mat=brass, edge=0.0008),
                          R('Y', 90.0)))
    # Teardrop cast-brass cheek plates enclosing internal grooved sheave at (0, 0, -0.022)
    cheek_out = MP.outline_along([(0.0, -0.002), (0.0, -0.024), (0.0, -0.044)],
                                 [0.009, 0.017, 0.010], cap_segs=seg(8, 5))
    for sx in (-0.011, 0.011):
        ck = CK.extrude('hcheek', cheek_out, sx - 0.0030, sx + 0.0030, mat=brass, axis='X')
        CK.bevel(ck, 0.0010, segments=1, angle=35.0)
        parts.append(ck)
    # Internal brass pulley wheel & steel axle pin
    parts.append(CK.xform(make_pulley_sheave(crew, 'hsh', 0.015, 0.007, mat='brass', spokes=4),
                          T(0.0, 0.0, -0.024)))
    parts.append(CK.xform(CK.disc('hpin-mid', 0.0045, -0.016, 0.016, segs=seg(12, 8), mat=steel, edge=0.0006),
                          T(0.0, 0.0, -0.024) @ R('Y', 90.0)))
    # Lower brass swivel collar & steel nut
    parts.append(CK.xform(CK.disc('swiv', 0.0072, -0.052, -0.040, segs=seg(14, 8), mat=brass, edge=0.0008),
                          Matrix.Identity(4)))
    # Forged curved bare-steel J-hook hanging from z = -0.048 down to z = -0.090 (curves toward front -Y!)
    hook_pts = [
        (0.0, 0.000, -0.048),
        (0.0, 0.000, -0.058),
        (0.0, 0.008, -0.066),
        (0.0, 0.014, -0.076),
        (0.0, 0.008, -0.087),
        (0.0, -0.004, -0.090),
        (0.0, -0.015, -0.084),
        (0.0, -0.019, -0.073),
        (0.0, -0.014, -0.066),
    ]
    smooth_hook = MP.catmull(hook_pts, seg(5, 3))
    parts.append(CK.sweep('jhook', smooth_hook, 0.0046, segs=seg(12, 6), mat=steel, caps=True))
    # Forged steel tip cap & subtle latch bar
    parts.append(CK.xform(CK.disc('jtip', 0.0044, -0.003, 0.003, segs=seg(10, 6), mat=steel, edge=0.0014),
                          T(0.0, -0.014, -0.066) @ R('Y', 90.0)))
    parts.append(MP.strut('latch', (0.0, 0.004, -0.060), (0.0, -0.012, -0.068), 0.0016, dark, segs=6))

    return CK.join(parts, name)


def build(lite=False, tex=None):
    crew = CK.Crew(SLUG, GID, skill='lifts', colour='cream white',
                   paint_rgb=PAINT, eye_rgb=IRIS, lite=lite, tex=tex, seed=10)
    MP.add_custom_mats(crew, with_lamp_glass=False)
    crew.shell_joints = ['cowl']
    crew.extras = {
        'gearling': 10,
        'look': 'Look C body 10, the four-wheeled lattice-boom crane',
        'skill': 'lifts',
        'colour': 'cream white',
        'made_by': 'tools/art/gearling-crew/crane.py',
    }
    seg = crew.seg
    paint = crew.mat('paint')
    brass = crew.mat('brass')
    steel = crew.mat('steel')
    gun = crew.mat('gunmetal')
    dark = crew.mat('dark')
    rope = crew.mat('rope')

    # ------------------------------------------------------------------ skeleton
    crew.joint('body', None, (0.0, 0.0, 0.10),
               extras={'what': 'main body frame: stays at rest at block end; hops in happy'})
    crew.joint('chassis', 'body', (0.0, 0.0, 0.10),
               extras={'what': 'lower 4-wheel brass carriage, differential & turntable base; shrinks in fold'})
    crew.joint('gear', 'chassis', (0.0, FRONT_Y, R_WHEEL),
               extras={'what': 'front axle brass differential spur gear; turns about +X', 'axis': [1, 0, 0]})

    # Deploying side brass/steel outrigger stabilizer legs (L on +X, R on -X)
    crew.joint('outrigger.L', 'chassis', OUT_PIVOT,
               extras={'what': 'left side stabilizer strut; swings up/in during drive & fold', 'axis': [0, 0, 1]})
    crew.joint('foot.L', 'outrigger.L', OUT_FOOT,
               extras={'what': 'left flat brass outrigger stabilizer pad', 'axis': [0, 0, 1]})
    crew.joint('outrigger.R', 'chassis', (-OUT_PIVOT[0], OUT_PIVOT[1], OUT_PIVOT[2]),
               extras={'what': 'right side stabilizer strut; swings up/in during drive & fold', 'axis': [0, 0, 1]})
    crew.joint('foot.R', 'outrigger.R', (-OUT_FOOT[0], OUT_FOOT[1], OUT_FOOT[2]),
               extras={'what': 'right flat brass outrigger stabilizer pad', 'axis': [0, 0, 1]})

    # Rotating upper house (pivot on X=0, Y=0 so house and cowl slew together cleanly around turntable!)
    crew.joint('house', 'chassis', (0.0, 0.0, DECK_Z0),
               extras={'what': 'rotating upper brass deck & rear winch A-frame; slews about +Z (glTF +Y)', 'axis': [0, 1, 0]})
    crew.joint('winch', 'house', MP.P3(WINCH_YZ),
               extras={'what': 'rear rope-wound hoist winch drum; turns about +X', 'axis': [1, 0, 0]})

    # 2-stage cream-white open 3D lattice crane boom & hanging pulley/hook assembly
    crew.joint('boom.lower', 'house', MP.P3(B0),
               extras={'what': 'lower cream-white lattice crane boom; pitches about +X', 'axis': [1, 0, 0]})
    crew.joint('cable.rear', 'boom.lower', MP.P3(ELBOW_GUIDE),
               extras={'what': 'rear hoist cable anchored at elbow pulley top; aims smoothly into winch drum'})
    crew.joint('boom.upper', 'boom.lower', MP.P3(B1),
               extras={'what': 'upper cream-white lattice crane jib; pitches about +X', 'axis': [1, 0, 0]})
    crew.joint('pulley.tip', 'boom.upper', MP.P3(B2),
               extras={'what': 'grooved brass tip pulley sheave; turns about +X', 'axis': [1, 0, 0]})
    crew.joint('hook.pivot', 'boom.upper', MP.P3(B2),
               extras={'what': 'gravity-leveled pendulum hanger at tip pulley center; pitches about +X', 'axis': [1, 0, 0]})
    crew.joint('cable.drop', 'hook.pivot', (0.0, B2[0], DROP_TOP_Z),
               extras={'what': 'vertical hanging hoist cable; scales along glTF Y as hook lowers/hoists'})
    crew.joint('hook.block', 'hook.pivot', (0.0, B2[0], DROP_BOT_Z),
               extras={'what': 'brass hook block & bare-steel J-hook; translates along glTF Y with cable.drop'})

    # Four independently rolling spoked brass wheels with worn leather tyres
    crew.joint('wheel.fl', 'body', (WHEEL_X, FRONT_Y, R_WHEEL),
               extras={'what': 'front-left wheel; rolls forward about +X', 'axis': [1, 0, 0], 'radius_m': R_WHEEL})
    crew.joint('wheel.fr', 'body', (-WHEEL_X, FRONT_Y, R_WHEEL),
               extras={'what': 'front-right wheel; rolls forward about +X', 'axis': [1, 0, 0], 'radius_m': R_WHEEL})
    crew.joint('wheel.bl', 'body', (WHEEL_X, REAR_Y, R_WHEEL),
               extras={'what': 'rear-left wheel; rolls forward about +X', 'axis': [1, 0, 0], 'radius_m': R_WHEEL})
    crew.joint('wheel.br', 'body', (-WHEEL_X, REAR_Y, R_WHEEL),
               extras={'what': 'rear-right wheel; rolls forward about +X', 'axis': [1, 0, 0], 'radius_m': R_WHEEL})

    # Cowl pivot sits on X=0, Y=0 (same vertical slew axis as 'house'!)
    crew.joint('cowl', 'body', (0.0, 0.0, COWL_C[2]),
               extras={'what': 'cream-white painted cover carrying eyes, lids, clasps & sockets; slews with house, rests at block end'})

    # ------------------------------------------------------------------ cowl shell (shared 20 cm block skin)
    MP.configure_look_c_eye_spec()
    warp = MP.DomeLoaf(COWL_C, COWL_H, r_side=0.048, r_top=0.048, r_bottom=0.008, dome=0.017,
                       spread=0.26, z_shift=-0.004, z_expand=0.40)
    turn = {
        'eye.L': Matrix.Rotation(math.radians(EYE_YAW), 3, 'Z'),
        'eye.R': Matrix.Rotation(math.radians(-EYE_YAW), 3, 'Z'),
    }
    skin = CP.Skin(crew, warp, turn=turn, cap_hide=(COWL_C, 0.2)).build()
    eyes = MP.add_look_c_eyes(crew, skin, 'cowl')
    clasp = CP.add_clasps(crew, skin, 'cowl')
    MP.make_skirt(crew, COWL_C, COWL_H, r_side=0.048, z0=DECK_Z1 - 0.002, z1=DECK_Z1 + 0.016, name='skirt')

    # ------------------------------------------------------------------ four spoked wheels
    wheel_tpl = MP.make_wheel(crew, 'wheel', R_WHEEL, W_WHEEL, spokes=5, studded=False,
                              tyre_thick=0.0110, hub_r=0.0160, rim_thick=0.0058)
    crew.template('wheel', wheel_tpl, importance=2.0, smooth_angle=35.0)
    crew.place('wheel', 'wheel.fl', T(WHEEL_X, FRONT_Y, R_WHEEL), name='wheel-fl')
    crew.place('wheel', 'wheel.fr', T(-WHEEL_X, FRONT_Y, R_WHEEL) @ MIRROR_X, name='wheel-fr')
    crew.place('wheel', 'wheel.bl', T(WHEEL_X, REAR_Y, R_WHEEL), name='wheel-bl')
    crew.place('wheel', 'wheel.br', T(-WHEEL_X, REAR_Y, R_WHEEL) @ MIRROR_X, name='wheel-br')

    # ------------------------------------------------------------------ lower 4-wheel brass carriage ('chassis')
    ch_parts = []
    # Main heavy brass lower carriage chassis box
    ch_parts.append(CK.rbox('car-box', (-0.092, -0.118, CARRIAGE_Z0), (0.092, 0.118, CARRIAGE_Z1),
                            r=0.008, segs=seg(2, 1), mat=brass))
    ch_parts.append(CK.rbox('car-lip', (-0.096, -0.122, CARRIAGE_Z1 - 0.010), (0.096, 0.122, CARRIAGE_Z1),
                            r=0.004, segs=1, mat=brass))
    # Heavy circular central turntable pedestal ring between lower carriage & upper house (prominent stepped collar)
    tt_prof = [
        (0.0, CARRIAGE_Z1 - 0.002),
        (0.094, CARRIAGE_Z1 - 0.002),
        (0.094, CARRIAGE_Z1 + 0.009),
        (0.086, CARRIAGE_Z1 + 0.012),
        (0.086, DECK_Z0 - 0.006),
        (0.092, DECK_Z0 - 0.003),
        (0.092, DECK_Z0 + 0.002),
        (0.0, DECK_Z0 + 0.002),
    ]
    ch_parts.append(CK.lathe('tt-base', tt_prof, segs=seg(36, 18), mat=brass))
    # Dark slew gear teeth ring band in the turntable recess
    ch_parts.append(CK.ring('tt-gear', 0.084, 0.090, CARRIAGE_Z1 + 0.011, DECK_Z0 - 0.006,
                            segs=seg(36, 18), mat=gun, edge=0.0))

    # Front & rear diagonal suspension drop arms + axle bearings
    for sx in (-0.082, 0.082):
        ch_parts.append(MP.box_strut('fdrop', (sx, -0.092, CARRIAGE_Z0 + 0.012), (sx, FRONT_Y, R_WHEEL),
                                     0.014, 0.018, brass, 0.0014))
        ch_parts.append(MP.box_strut('rdrop', (sx, 0.092, CARRIAGE_Z0 + 0.012), (sx, REAR_Y, R_WHEEL),
                                     0.014, 0.018, brass, 0.0014))
        ch_parts.append(CK.xform(CK.disc('fb', 0.014, -0.010, 0.010, segs=seg(14, 8), mat=brass, edge=0.001),
                                 T(sx, FRONT_Y, R_WHEEL) @ R('Y', 90.0)))
        ch_parts.append(CK.xform(CK.disc('rb', 0.014, -0.010, 0.010, segs=seg(14, 8), mat=brass, edge=0.001),
                                 T(sx, REAR_Y, R_WHEEL) @ R('Y', 90.0)))
        # Side outrigger mounting clevis sockets on the carriage flank
        ch_parts.append(CK.xform(CK.disc('out-sock', 0.014, -0.012, 0.012, segs=seg(14, 8), mat=brass, edge=0.001),
                                 T(sx * 1.04, OUT_PIVOT[1], OUT_PIVOT[2]) @ R('X', 90.0)))

    # Front & rear steel axles spanning cleanly into the wheel hubs
    ch_parts.append(CK.xform(CK.disc('axle-f', 0.0068, -(WHEEL_X - 0.008), WHEEL_X - 0.008,
                                     segs=seg(14, 8), mat=steel, edge=0.001),
                             T(0.0, FRONT_Y, R_WHEEL) @ R('Y', 90.0)))
    ch_parts.append(CK.xform(CK.disc('axle-r', 0.0068, -(WHEEL_X - 0.008), WHEEL_X - 0.008,
                                     segs=seg(14, 8), mat=steel, edge=0.001),
                             T(0.0, REAR_Y, R_WHEEL) @ R('Y', 90.0)))

    # Rear clockwork drum & bilateral chain loops (front worm coil placed on swatch part below for clean atlas)
    ch_parts.append(MP.make_spring_drum(crew, 'drum-mid', (0.0, 0.012, 0.082), radius=0.030, half_x=0.040))
    for sx_c, tag in ((0.062, 'l'), (-0.062, 'r')):
        ch_parts.append(CK.xform(MP.make_spur_gear(crew, 'sp-' + tag, 14, 0.016, 0.021, 0.008, mat='brass'),
                                 T(sx_c, REAR_Y, R_WHEEL)))

    crew.template('chassis', CK.join(ch_parts, 'chassis'), importance=2.2, smooth_angle=34.0)
    crew.place('chassis', 'chassis', Matrix.Identity(4), name='chassis')
    worm_ob = CK.join([
        MP.coil_spring('worm-coil', (-0.052, FRONT_Y, R_WHEEL), (0.004, FRONT_Y, R_WHEEL),
                       0.0125, 0.0028, 7.0 if not lite else 4.5, brass,
                       per_turn=seg(12, 8), wire_segs=seg(6, 4)),
        MP.make_chain_loop(crew, 'chain-l', 0.062, (0.012, 0.082), 0.023, (REAR_Y, R_WHEEL), 0.020, width=0.0068),
        MP.make_chain_loop(crew, 'chain-r', -0.062, (0.012, 0.082), 0.023, (REAR_Y, R_WHEEL), 0.020, width=0.0068),
    ], 'chassis-worm')
    crew.part('chassis-worm', worm_ob, 'chassis', uv='swatch', smooth_angle=35.0)

    # Large exposed front differential brass spur gear on 'gear' joint (turns smoothly with wheels!)
    diff_g = CK.join([
        CK.xform(MP.make_spur_gear(crew, 'fg-big', 24, 0.026, 0.033, 0.014, mat='brass', spokes=6), T(0.022, 0.0, 0.0)),
        CK.xform(MP.make_spur_gear(crew, 'fg-sm', 16, 0.016, 0.021, 0.012, mat='brass', spokes=4), T(-0.044, 0.0, 0.0)),
    ], 'diff-gear')
    crew.template('diff-gear', diff_g, importance=1.2, smooth_angle=32.0)
    crew.place('diff-gear', 'gear', T(0.0, FRONT_Y, R_WHEEL), name='diff-gear')

    # ------------------------------------------------------------------ deploying side outrigger legs & feet
    # Left leg built in local coordinates around OUT_PIVOT -> OUT_FOOT, mirrored for Right!
    rel_f = Vector(OUT_FOOT) - Vector(OUT_PIVOT)
    leg_parts = [
        # Main angled telescoping brass hydraulic barrel + chrome steel piston rod
        MP.strut('o-barrel', (0.0, 0.0, 0.0), rel_f * 0.62, 0.0095, brass, segs=seg(14, 8)),
        MP.strut('o-collar', rel_f * 0.54, rel_f * 0.64, 0.0112, brass, segs=seg(14, 8)),
        MP.strut('o-rod', rel_f * 0.56, rel_f, 0.0056, steel, segs=seg(12, 8)),
        # Twin angled brass V-brace struts flanking the telescoping piston (matches C-pair-5-1.jpg!)
        MP.box_strut('o-brace-f', (0.0, -0.014, 0.004), (rel_f.x * 0.72, -0.010, rel_f.z * 0.72),
                     0.0055, 0.0075, brass, 0.0007),
        MP.box_strut('o-brace-b', (0.0, 0.014, 0.004), (rel_f.x * 0.72, 0.010, rel_f.z * 0.72),
                     0.0055, 0.0075, brass, 0.0007),
        CK.xform(CK.disc('o-pin-t', 0.0052, -0.016, 0.016, segs=seg(10, 6), mat=steel), R('X', 90.0)),
        CK.xform(CK.disc('o-pin-b', 0.0048, -0.012, 0.012, segs=seg(10, 6), mat=steel),
                 T(rel_f.x, rel_f.y, rel_f.z) @ R('X', 90.0)),
    ]
    crew.template('outrigger-leg', CK.join(leg_parts, 'outrigger-leg'), importance=1.2, smooth_angle=32.0)
    crew.place('outrigger-leg', 'outrigger.L', T(*OUT_PIVOT), name='outrigger-L')
    crew.place('outrigger-leg', 'outrigger.R', T(-OUT_PIVOT[0], OUT_PIVOT[1], OUT_PIVOT[2]) @ MIRROR_X,
               name='outrigger-R')

    # Flat rectangular brass stabilizer foot pad (bottom face sits flush on floor z = 0.000!)
    fz = OUT_FOOT[2]
    foot_parts = [
        CK.rbox('pad-base', (-0.022, -0.026, -fz), (0.022, 0.026, -fz + 0.0075), r=0.0018, segs=1, mat=brass),
        CK.rbox('pad-rib', (-0.014, -0.014, -fz + 0.006), (0.014, 0.014, 0.003), r=0.0015, segs=1, mat=brass),
        CK.xform(CK.disc('pad-pin', 0.0042, -0.016, 0.016, segs=seg(10, 6), mat=steel), R('X', 90.0)),
    ]
    crew.template('outrigger-foot', CK.join(foot_parts, 'outrigger-foot'), importance=1.0, smooth_angle=32.0)
    crew.place('outrigger-foot', 'foot.L', T(*OUT_FOOT), name='foot-L')
    crew.place('outrigger-foot', 'foot.R', T(-OUT_FOOT[0], OUT_FOOT[1], OUT_FOOT[2]) @ MIRROR_X, name='foot-R')

    # ------------------------------------------------------------------ upper brass house deck & rear winch A-frame
    hs_parts = []
    # Circular upper turntable flange & rectangular rear winch deck extending cleanly behind cowl
    hs_parts.append(CK.disc('hs-tur', 0.092, DECK_Z0 - 0.002, DECK_Z1 - 0.004, segs=seg(36, 18), mat=brass, edge=0.0015))
    hs_parts.append(CK.rbox('hs-deck', (-0.114, -0.142, DECK_Z0), (0.114, 0.228, DECK_Z1),
                            r=0.012, segs=seg(3, 2), mat=brass))
    hs_parts.append(CK.rbox('hs-bead', (-0.117, -0.145, DECK_Z0 + 0.002), (0.117, 0.231, DECK_Z0 + 0.009),
                            r=0.005, segs=1, mat=brass))
    # Twin cast-brass A-frame winch cheek struts rising cleanly to WINCH_YZ = (0.184, 0.222)
    for sx in (-0.048, 0.048):
        hs_parts.append(MP.box_strut('af-f', (sx, 0.136, DECK_Z1 - 0.002), (sx, WINCH_YZ[0], WINCH_YZ[1]),
                                     0.012, 0.018, brass, 0.0014))
        hs_parts.append(MP.box_strut('af-b', (sx, 0.214, DECK_Z1 - 0.002), (sx, WINCH_YZ[0], WINCH_YZ[1]),
                                     0.012, 0.018, brass, 0.0014))
        hs_parts.append(MP.pin_x(crew, 'af-boss', WINCH_YZ, 0.016, 0.0085, mat='brass', segs=16, x=sx))
    # Boom foot clevis cheeks supporting B0 = (0.114, 0.194) right behind the cream-white cowl
    for sx in (-0.032, 0.032):
        hs_parts.append(MP.box_strut('bf-f', (sx, 0.098, DECK_Z1 - 0.002), (sx, B0[0], B0[1]),
                                     0.010, 0.016, brass, 0.0014))
        hs_parts.append(MP.box_strut('bf-b', (sx, 0.134, DECK_Z1 - 0.002), (sx, B0[0], B0[1]),
                                     0.010, 0.016, brass, 0.0014))
        hs_parts.append(MP.pin_x(crew, 'bf-boss', B0, 0.014, 0.0065, mat='brass', segs=16, x=sx))
    hs_parts.append(MP.pin_x(crew, 'b0-pin', B0, 0.0075, 0.040, mat='steel', segs=12))

    crew.template('house', CK.join(hs_parts, 'house'), importance=1.6, smooth_angle=32.0)
    crew.place('house', 'house', Matrix.Identity(4), name='house')

    # Rotating rope-wound rear brass winch drum ('winch' joint at WINCH_YZ)
    w_parts = []
    # Twin stepped brass flanges at x = +-0.038
    for sx in (-0.036, 0.036):
        fl = CK.xform(CK.disc('wfl', 0.038, sx - 0.004, sx + 0.004, segs=seg(28, 14), mat=brass, edge=0.0012),
                      R('Y', 90.0))
        w_parts.append(fl)
    # Coiled hoist rope wraps around the winch barrel (rich twisted hemp/steel texture!)
    w_parts.append(CK.xform(CK.disc('wcore', 0.030 if lite else 0.028, -0.033, 0.033,
                                    segs=seg(24, 14), mat=rope), R('Y', 90.0)))
    if not lite:
        for rx in np.linspace(-0.028, 0.028, 11):
            tor = CK.xform(CK.ring('wrap', 0.026, 0.031, float(rx) - 0.0024, float(rx) + 0.0024,
                                   segs=24, mat=rope, edge=0.0014), R('Y', 90.0))
            w_parts.append(tor)
    # Steel crank axle protruding through A-frame cheeks
    w_parts.append(CK.xform(CK.disc('wax', 0.0075, -0.058, 0.058, segs=seg(14, 8), mat=steel, edge=0.001),
                            R('Y', 90.0)))
    crew.template('winch', CK.join(w_parts, 'winch'), importance=1.5, smooth_angle=35.0)
    crew.place('winch', 'winch', T(0.0, WINCH_YZ[0], WINCH_YZ[1]), name='winch')

    # Rear aiming hoist rope anchored at ELBOW_GUIDE (on boom.lower) extending cleanly into winch drum
    p_eg, p_wt = MP.P3(ELBOW_GUIDE), MP.P3(WINCH_TOP)
    rear_dir = (p_wt - p_eg).normalized()
    rear_rope_len = (p_wt - p_eg).length
    # Extend 0.045 m past WINCH_TOP into opaque rope-wound drum so cable never pulls out during boom pitch!
    rc_ob = MP.strut('cable-rear', p_eg, p_wt + rear_dir * 0.045, 0.0028, rope, segs=seg(10, 6))
    crew.template('cable-rear', rc_ob, importance=1.2, smooth_angle=45.0)
    crew.place('cable-rear', 'cable.rear', Matrix.Identity(4), name='cable-rear')

    # ------------------------------------------------------------------ 2-stage cream-white lattice crane boom
    # 1. boom.lower: B0 -> B1 + elbow brass pulley bracket & guide pulley
    bl_parts = [
        make_lattice_boom(crew, 'boom-lower', B0, B1, hx0=0.027, hw0=0.025, hx1=0.020, hw1=0.020, bays=5),
    ]
    # Raised cast-brass elbow guide pulley bracket sitting cleanly atop the elbow joint B1
    ep_center = (0.044, 0.478)
    ep_brk = MP.outline_along([B1, ep_center], [0.014, 0.011], cap_segs=seg(6, 4))
    for sx in (-0.015, 0.015):
        bl_parts.append(CK.extrude('epb', ep_brk, sx - 0.003, sx + 0.003, mat=brass, axis='X'))
    bl_parts.append(CK.xform(make_pulley_sheave(crew, 'ep-sh', 0.016, 0.008, mat='brass', spokes=4),
                             T(0.0, ep_center[0], ep_center[1])))
    crew.template('boom-lower', CK.join(bl_parts, 'boom-lower'), importance=2.2, smooth_angle=30.0)
    crew.place('boom-lower', 'boom.lower', Matrix.Identity(4), name='boom-lower')

    # 2. boom.upper: B1 -> B2 + top hoist rope segment running cleanly from elbow pulley to tip pulley top!
    bu_parts = [
        make_lattice_boom(crew, 'boom-upper', B1, B2, hx0=0.019, hw0=0.019, hx1=0.014, hw1=0.014, bays=6),
        # Upper taut hoist rope right above the jib from elbow pulley top to tip pulley top tangent
        MP.strut('cable-top', MP.P3(ELBOW_GUIDE), (0.0, B2[0], B2[1] + TIP_R * 0.84), 0.0028, rope, segs=seg(10, 6)),
        # Brass cheek collars flanking the large tip pulley sheave
        MP.pin_x(crew, 'tip-ax', B2, 0.0080, 0.025, mat='steel', segs=12),
    ]
    crew.template('boom-upper', CK.join(bu_parts, 'boom-upper'), importance=2.2, smooth_angle=30.0)
    crew.place('boom-upper', 'boom.upper', Matrix.Identity(4), name='boom-upper')

    # Large grooved brass tip pulley sheave ('pulley.tip' joint at B2)
    tip_sh = make_pulley_sheave(crew, 'pulley-tip', TIP_R, 0.0125, mat='brass', spokes=5)
    crew.template('pulley-tip', tip_sh, importance=1.6, smooth_angle=35.0)
    crew.place('pulley-tip', 'pulley.tip', T(0.0, B2[0], B2[1]), name='pulley-tip')

    # Vertical hanging hoist drop cable ('cable.drop' joint at (0, B2[0], DROP_TOP_Z))
    # Twin close-set parallel rope falls wrapping cleanly over the tip pulley into the hook block!
    cd_parts = [
        MP.strut('drop-f', (0.0, -0.014, 0.0), (0.0, -0.004, -DROP_LEN), 0.0026, rope, segs=seg(10, 6)),
        MP.strut('drop-b', (0.0, 0.014, 0.0), (0.0, 0.004, -DROP_LEN), 0.0026, rope, segs=seg(10, 6)),
    ]
    crew.template('cable-drop', CK.join(cd_parts, 'cable-drop'), importance=1.2, smooth_angle=45.0)
    crew.place('cable-drop', 'cable.drop', T(0.0, B2[0], DROP_TOP_Z), name='cable-drop')

    # Hanging teardrop brass pulley block + forged bare-steel J-hook ('hook.block' joint at DROP_BOT_Z)
    hb = make_hook_block(crew, 'hook-block')
    crew.template('hook-block', hb, importance=2.0, smooth_angle=32.0)
    crew.place('hook-block', 'hook.block', T(0.0, B2[0], DROP_BOT_Z), name='hook-block')

    # ------------------------------------------------------------------ markers, collision, rig data
    top_cowl = float(skin.wrk[:, 2].max())
    crew.marker('carry-spot', 'cowl', (0.0, COWL_C[1], top_cowl), 'top socket carry spot', out=(0.0, 0.0, 1.0))
    crew.marker('chirp', 'cowl', (0.0, COWL_C[1] - COWL_H[1] - 0.005, COWL_C[2] + 0.01),
                'where its voice comes from', out=(0.0, -1.0, 0.0))
    crew.marker('socket.top', 'cowl', (0.0, COWL_C[1], top_cowl), 'top brass socket', out=(0.0, 0.0, 1.0))
    crew.marker('socket.bottom', 'cowl', (0.0, COWL_C[1], float(skin.wrk[:, 2].min())), 'bottom brass socket',
                out=(0.0, 0.0, -1.0))
    crew.marker('hook-spot', 'hook.block', (0.0, B2[0] - 0.004, DROP_BOT_Z - 0.078),
                'inside saddle of the forged bare-steel crane J-hook', out=(0.0, 0.0, -1.0))

    crew.collision((-0.182, -0.305, 0.0), (0.182, 0.245, 0.595))
    mounts = CP.fold_mounts(crew, skin, 'cowl')
    crew.data.update({
        'note': ('Look C body 10, the four-wheeled crane (lifts), cream white. Built on crew_parts.py with '
                 'shared 20 cm block skin, 3D eyes/lids, clasps, sockets, spoked brass wheels with worn leather '
                 'tyres, deploying side outriggers, slewing turntable house, rope-wound winch drum, two-stage open '
                 '3D steel lattice boom, grooved brass pulleys, drop cable, and forged steel J-hook.'),
        'eyes': eyes,
        'clasp': clasp,
        'crane': {
            'drop_len_m': DROP_LEN,
            'rear_cable_len_m': round(rear_rope_len, 5),
        },
        'fold': {
            'mounts': mounts,
            'block_box_m': MP.LOOK_C_BLOCK_BOX_M,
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
        raise SystemExit('usage: crane.py -- OUT_DIR [--lite] [--raw RAW] [--build-only] [--views hero,...]')
    os.makedirs(out_dir, exist_ok=True)
    crew = build(lite='--lite' in flags, tex=tex)
    rep = crew.report()
    rep['skin'] = crew.skin.report()
    print('crane:', json.dumps(rep))
    if views or '--build-only' in flags:
        crew.preview(os.path.join(out_dir, 'crane-{view}.png'),
                     views=views or ['hero', 'front', 'side', 'back', 'face'], size=(960, 720), samples=40)
        crew.preview(os.path.join(out_dir, 'crane-block-{view}.png'), views=['hero'], size=(960, 720), samples=40,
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
            note='Look C body 10 (C-pair-5-1.jpg): four-wheeled lattice crane, cowl ~0.33 m, tip pulley ~0.61 m',
            ref_source='ai-runs/aetherwild-demo/look/gearlings-v2/work/C/C-pair-5-1.jpg',
        )


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
