"""Body 4: The Lamp Carrier ("Carries light", gearling.04, slug 'lamp'), mustard yellow, on three wheels.

Built on the shared Gearling kit (crew_kit, crew_mats, crew_parts, crew_finish) and Look C reference
work/C/C-pair-2-2.jpg (right half) and look-C.png #4.

Usage (studio Blender, headless):
    ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 \
        --python tools/art/gearling-crew/lamp.py -- OUT_DIR [--lite] [--raw RAW_DIR] [--normal] \
        [--no-pictures] [--flat] [--build-only] [--views hero,front,side,back,face] [--rig-only]

Joint hierarchy (Blender axes: front -Y, left +X, up +Z; glTF: front +Z, left +X, up +Y):
  gearling.04 (root at floor 0,0,0)
    └── body (pivot 0,0,0.10: stays at rest at block end; hops in happy)
          ├── chassis (sprung brass frame, spring drum, chain, rear deck; shrinks into cube in fold)
          │     ├── gear (drive spur gear, turns about +X)
          │     └── mast.base (turret base on rear deck)
          │           └── mast.yaw (swivels about +Z / glTF +Y)
          │                 └── mast.pole (folds down into cowl in fold, turns about +X)
          │                       └── lamp.pitch (searchlight drum tilt about +X)
          ├── fork (front steering fork, steers about +Z / glTF +Y, folds back in fold)
          │     └── wheel.f (front 5-spoke brass wheel, leather tyre, rolls about +X)
          ├── wheel.bl (rear left 6-spoke brass wheel, studded leather tyre, rolls about +X)
          ├── wheel.br (rear right 6-spoke brass wheel, studded leather tyre, rolls about +X)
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

SLUG, GID = 'lamp', 'gearling.04'
PAINT = (0.76, 0.56, 0.17)      # warm weathered matte ochre-mustard, matched to Look C reference.png
IRIS = (0.56, 0.27, 0.07)       # rich warm honey-chestnut amber, as drawn in Look C

# Wheel & chassis dimensions (metres, Blender axes: front -Y, left +X, up +Z) — matched to Look C outline!
R_FRONT = 0.086
W_FRONT = 0.030
FRONT_Y = -0.242

R_REAR = 0.089
W_REAR = 0.038
REAR_X = 0.145
REAR_Y = 0.170

FORK_HEAD = (0.0, -0.166, 0.140)

# Cowl work shape: low, wide, soft rounded mustard loaf (~1.7x wider than tall), sitting low between big wheels
COWL_C = (0.0, -0.048, 0.226)
COWL_H = (0.132, 0.150, 0.068)   # width 0.264 m, length 0.300 m, height ~0.160 m; wheels rise well above deck!
# Look C Body 4 eye spec matched within <= 5% of Look C reference.png from yaw=-39, pitch=8, 75 mm
EYE_SPEC = dict(
    r=0.0249, depth=-0.0058, rim_in=0.0271, rim_out=0.0350, rim_h=0.0195,
    hole=0.0288, pad0=0.0313, pad1=0.0458,
)
EYE_YAW = 0.0

# Rear mast & bold searchlight drum (matched to Look C silhouette)
MAST_Y = 0.174
MAST_BASE_Z = 0.160
MAST_YAW_Z = 0.178
MAST_FOLD_Z = 0.192
LAMP_Z = 0.442
DRUM_R = 0.072
LENS_R = 0.061

# Ground speed calculation: drive loop = 1.0 s -> rear wheel 1 full turn = 2*pi*R_REAR = 0.46496 m/s
DRIVE_SPEED = round(2.0 * math.pi * R_REAR / 1.0, 4)
FOLLOW_SPEED = round(2.0 * math.pi * R_REAR / 0.6, 4)
LAP_SPEED = round(2.0 * math.pi * R_REAR / 0.4, 4)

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
    'light':      {'length': 2.8, 'loop': False},
    'blink':      {'length': 0.3, 'loop': False},
}


def q_gltf(axis, deg):
    a = math.radians(deg) / 2.0
    n = math.sqrt(sum(c * c for c in axis))
    s = math.sin(a) / n
    return [axis[0] * s, axis[1] * s, axis[2] * s, math.cos(a)]


CHECK_POSES = (
    ({'fork': {'rotation': q_gltf((0, 1, 0), 25)},
      'wheel.f': {'rotation': q_gltf((1, 0, 0), 110)},
      'wheel.bl': {'rotation': q_gltf((1, 0, 0), -80)},
      'mast.yaw': {'rotation': q_gltf((0, 1, 0), -35)},
      'lamp.pitch': {'rotation': q_gltf((1, 0, 0), 20)}}, 0.0),
    ({'chassis': {'scale': [0.55, 0.55, 0.55]},
      'mast.pole': {'rotation': q_gltf((1, 0, 0), 55)},
      'wheel.bl': {'translation': [0.06, 0.0, -0.02], 'scale': [0.5, 0.5, 0.5]}}, 0.5),
    ({SLUG + '-shell': {'weights': [0.8]},
      'mast.yaw': {'rotation': q_gltf((0, 1, 0), 15)}}, 0.0),
)


def make_fresnel_lens(crew, name, radius=LENS_R):
    """Curved ribbed Fresnel glass searchlight lens built centred at origin, facing -Y, so tpos gives radial
    distance (x, z) and vertical flutes along X for the lamp_glass material."""
    seg = crew.seg
    mat = crew.mat('lamp_glass')
    nx = seg(36, 18)
    nz = seg(24, 12)
    # Build dome on a clean polar grid so circular rim is exact, with physical vertical Fresnel flutes
    nr = seg(14, 7)
    na = seg(36, 18)
    verts = [(0.0, -0.0115, 0.0)]  # center pole pointing -Y
    rings = []
    for ir in range(1, nr + 1):
        u = ir / nr
        rr = radius * u
        ring = []
        for ia in range(na):
            th = 2.0 * math.pi * ia / na
            x = rr * math.cos(th)
            z = rr * math.sin(th)
            # Convex spherical bulge + crisp physical vertical Fresnel glass ribs (matching Look C)
            bulge = 0.0130 * math.sqrt(max(0.0, 1.0 - 0.85 * u * u))
            rib = 0.0013 * math.cos(x * 2.0 * math.pi / 0.0064) * (1.0 - 0.35 * u * u)
            y = -(bulge + rib)
            ring.append(len(verts))
            verts.append((x, y, z))
        rings.append(ring)
    faces = []
    # Inner fan around center pole: normal toward -Y
    r0 = rings[0]
    for ia in range(na):
        ib = (ia + 1) % na
        faces.append((0, r0[ia], r0[ib]))
    for ir in range(nr - 1):
        A, B = rings[ir], rings[ir + 1]
        for ia in range(na):
            ib = (ia + 1) % na
            faces.append((A[ia], B[ia], B[ib], A[ib]))
    # Back cap closed to make a solid glass lens
    back_pole = len(verts)
    verts.append((0.0, 0.003, 0.0))
    outer = rings[-1]
    for ia in range(na):
        ib = (ia + 1) % na
        faces.append((back_pole, outer[ib], outer[ia]))
    ob = K.mesh_obj(name, verts, faces, [mat])
    ob.data.update()
    # Verify front face normal looks toward -Y
    if Vector(ob.data.polygons[0].normal).dot(Vector((0.0, -1.0, 0.0))) < 0:
        ob.data.flip_normals()
    # Store local tpos explicitly before any placement transform!
    CK.set_attr(ob.data, 'tpos', 'FLOAT_VECTOR', K.coords(ob))
    return ob


def build(lite=False, tex=None):
    crew = CK.Crew(SLUG, GID, skill='carries light', colour='mustard yellow',
                   paint_rgb=PAINT, eye_rgb=IRIS, lite=lite, tex=tex, seed=4)
    MP.add_custom_mats(crew, with_lamp_glass=True, lamp_radius=LENS_R)
    crew.shell_joints = ['cowl']
    crew.extras = {
        'gearling': 4,
        'look': 'Look C body 4, the three-wheeled lamp carrier',
        'skill': 'carries light',
        'colour': 'mustard yellow',
        'made_by': 'tools/art/gearling-crew/lamp.py',
    }
    seg = crew.seg
    paint, brass, steel, gun, rubber, dark, leather = (
        crew.mat(k) for k in ('paint', 'brass', 'steel', 'gunmetal', 'rubber', 'dark', 'leather')
    )

    # ------------------------------------------------------------------ joints
    crew.joint('body', None, (0.0, 0.0, 0.10), extras={'what': 'main body frame'})
    crew.joint('chassis', 'body', (0.0, 0.0, 0.145), extras={'what': 'sprung chassis, deck and clockwork core'})
    crew.joint('gear', 'chassis', (0.0, 0.044, 0.088), extras={'what': 'drive spur gear', 'turns_about': '+X'})
    crew.joint('mast.base', 'chassis', (0.0, MAST_Y, MAST_BASE_Z), extras={'what': 'rear mast pedestal'})
    crew.joint('mast.yaw', 'mast.base', (0.0, MAST_Y, MAST_YAW_Z),
               extras={'what': 'searchlight mast swivel', 'turns_about': '+Y'})
    crew.joint('mast.pole', 'mast.yaw', (0.0, MAST_Y, MAST_FOLD_Z),
               extras={'what': 'searchlight mast fold hinge', 'turns_about': '+X'})
    crew.joint('lamp.pitch', 'mast.pole', (0.0, MAST_Y, LAMP_Z),
               extras={'what': 'searchlight drum pitch', 'turns_about': '+X'})

    crew.joint('fork', 'body', FORK_HEAD, extras={'what': 'front wheel steering fork', 'turns_about': '+Y'})
    crew.joint('wheel.f', 'fork', (0.0, FRONT_Y, R_FRONT),
               extras={'what': 'front spoked wheel', 'turns_about': '+X', 'radius_m': R_FRONT})
    crew.joint('wheel.bl', 'body', (REAR_X, REAR_Y, R_REAR),
               extras={'what': 'rear left spoked wheel', 'turns_about': '+X', 'radius_m': R_REAR})
    crew.joint('wheel.br', 'body', (-REAR_X, REAR_Y, R_REAR),
               extras={'what': 'rear right spoked wheel', 'turns_about': '+X', 'radius_m': R_REAR})

    crew.joint('cowl', 'body', COWL_C, extras={'what': 'painted cover (shell) and shared fittings'})

    # ------------------------------------------------------------------ the cover: shared 20 cm block skin warped
    MP.configure_look_c_eye_spec(EYE_SPEC)
    warp = MP.DomeLoaf(COWL_C, COWL_H, r_side=0.054, r_top=0.050, r_bottom=0.008, dome=0.024,
                       spread=0.36, z_shift=0.002, z_expand=0.42, taper=(0.08, 0.06))
    turn = {
        'eye.L': Matrix.Rotation(math.radians(EYE_YAW), 3, 'Z'),
        'eye.R': Matrix.Rotation(math.radians(-EYE_YAW), 3, 'Z'),
    }
    skin = CP.Skin(crew, warp, turn=turn, cap_hide=((0.0, -0.04, 0.22), 0.2)).build()
    eyes = MP.add_look_c_eyes(crew, skin, 'cowl')
    clasp = CP.add_clasps(crew, skin, 'cowl')
    MP.make_skirt(crew, COWL_C, COWL_H, r_side=0.054, z0=0.154, z1=0.174)

    # ------------------------------------------------------------------ chassis deck & open clockwork internals
    ch_parts = [
        # Slim bevelled brass deck platform under cowl + rear mast tail plate (Look C flat brass platform)
        CK.rbox('deck-main', (-0.126, -0.176, 0.148), (0.126, 0.116, 0.160), r=0.004, segs=seg(2, 1), mat=brass),
        CK.rbox('deck-rear', (-0.096, 0.090, 0.148), (0.096, 0.222, 0.162), r=0.006, segs=seg(2, 1), mat=brass),
        # Stepped front headstock collar receiving the steering fork
        CK.xform(CK.lathe('headstock', [
            (0.0, -0.014), (0.020, -0.014), (0.022, -0.009), (0.022, 0.009), (0.018, 0.014), (0.0, 0.014)
        ], segs=seg(20, 10), mat=brass), T(FORK_HEAD)),
        # Open slim brass upper frame rails (leaving the spring drum, swingarm, gears and chain clearly visible!)
        CK.rbox('rail-l', (0.052, -0.142, 0.132), (0.064, 0.178, 0.150), r=0.0025, segs=1, mat=brass),
        CK.rbox('rail-r', (-0.064, -0.142, 0.132), (-0.052, 0.178, 0.150), r=0.0025, segs=1, mat=brass),
        # Sculpted Look C horizontal side swingarm beams with round pivot bosses (both flanks, clearly visible!)
        MP.box_strut('swing-l', (0.096, 0.002, 0.106), (0.096, REAR_Y, R_REAR), 0.012, 0.024, brass),
        MP.box_strut('swing-r', (-0.096, 0.002, 0.106), (-0.096, REAR_Y, R_REAR), 0.012, 0.024, brass),
        MP.pin_x(crew, 'swboss-fl', (0.002, 0.106), 0.018, 0.011, 'brass', segs=18, x=0.096),
        MP.pin_x(crew, 'swboss-fr', (0.002, 0.106), 0.018, 0.011, 'brass', segs=18, x=-0.096),
        MP.pin_x(crew, 'swboss-bl', (REAR_Y, R_REAR), 0.020, 0.012, 'brass', segs=18, x=0.096),
        MP.pin_x(crew, 'swboss-br', (REAR_Y, R_REAR), 0.020, 0.012, 'brass', segs=18, x=-0.096),
        MP.pin_x(crew, 'swpin-fl', (0.002, 0.106), 0.008, 0.015, 'steel', segs=12, x=0.096),
        MP.pin_x(crew, 'swpin-fr', (0.002, 0.106), 0.008, 0.015, 'steel', segs=12, x=-0.096),
        # Compact dark central gearbox spine tucked high under the deck (does not hide drum)
        CK.rbox('core-box', (-0.026, -0.072, 0.122), (0.026, 0.088, 0.148), r=0.003, segs=1, mat=gun),
        # Rear axle tube + brass sleeve connecting cleanly into rear wheels
        CK.xform(CK.disc('rear-axle', 0.010, -REAR_X + 0.006, REAR_X - 0.006, segs=seg(16, 8), mat=steel),
                 T(0.0, REAR_Y, R_REAR) @ R('Y', 90.0)),
        CK.xform(CK.ring('axle-sleeve', 0.010, 0.016, -0.102, 0.102, segs=seg(16, 8), mat=brass, edge=0.001),
                 T(0.0, REAR_Y, R_REAR) @ R('Y', 90.0)),
        # Rear strut brackets linking axle blocks up to the rear deck
        MP.box_strut('strut-bl', (0.074, REAR_Y, R_REAR + 0.012), (0.074, REAR_Y - 0.012, 0.148), 0.013, 0.011, brass),
        MP.box_strut('strut-br', (-0.074, REAR_Y, R_REAR + 0.012), (-0.074, REAR_Y - 0.012, 0.148), 0.013, 0.011, brass),
        # Prominent fluted brass mainspring drum & meshing gearbox slung openly under belly (signature Look C!)
        MP.make_spring_drum(crew, 'spring-drum', (0.0, -0.028, 0.114), radius=0.042, half_x=0.048),
        CK.xform(MP.make_spur_gear(crew, 'belly-gear-f', 18, 0.026, 0.031, 0.016, mat='brass', hub_r=0.012, spokes=5),
                 T(0.0, -0.088, 0.124)),
        # Exposed brass drive & rear chain sprockets on BOTH flanks (chains placed on swatch part below for crisp atlas!)
        CK.xform(MP.make_spur_gear(crew, 'drum-sprocket-r', 16, 0.022, 0.027, 0.008, mat='brass', hub_r=0.010),
                 T(-0.082, 0.002, 0.106)),
        CK.xform(MP.make_spur_gear(crew, 'rear-sprocket-r', 18, 0.027, 0.033, 0.008, mat='brass', hub_r=0.011, spokes=5),
                 T(-0.082, REAR_Y, R_REAR)),
        CK.xform(MP.make_spur_gear(crew, 'drum-sprocket-l', 16, 0.022, 0.027, 0.008, mat='brass', hub_r=0.010),
                 T(0.082, 0.002, 0.106)),
        CK.xform(MP.make_spur_gear(crew, 'rear-sprocket-l', 18, 0.027, 0.033, 0.008, mat='brass', hub_r=0.011, spokes=5),
                 T(0.082, REAR_Y, R_REAR)),
        # Twin coil suspension springs under rear deck (placed as own swatch part below so tiny coils never steal atlas texels)
        MP.strut('damper-l', (0.076, 0.118, 0.098), (0.076, 0.118, 0.148), 0.0036, brass, segs=seg(10, 6)),
        MP.strut('damper-r', (-0.076, 0.118, 0.098), (-0.076, 0.118, 0.148), 0.0036, brass, segs=seg(10, 6)),
    ]
    # Deck edge rivets
    if not lite:
        for y in np.linspace(-0.162, 0.106, 8):
            for sx in (-1.0, 1.0):
                rv = CK.dome('drv', 0.0022, 0.0012, segs=6, rings=1, mat=brass)
                ch_parts.append(CK.xform(rv, T(sx * 0.1275, float(y), 0.154) @ R('Y', sx * 90.0)))
    crew.part('chassis', CK.join(ch_parts, 'chassis'), 'chassis', importance=2.2, smooth_angle=30.0)
    coils = CK.join([
        MP.coil_spring('susp-l', (0.076, 0.118, 0.100), (0.076, 0.118, 0.148), 0.009, 0.0020, 5.5, steel,
                       per_turn=seg(12, 7)),
        MP.coil_spring('susp-r', (-0.076, 0.118, 0.100), (-0.076, 0.118, 0.148), 0.009, 0.0020, 5.5, steel,
                       per_turn=seg(12, 7)),
        MP.make_chain_loop(crew, 'chain-r', -0.082, (0.002, 0.106), 0.027, (REAR_Y, R_REAR), 0.033),
        MP.make_chain_loop(crew, 'chain-l', 0.082, (0.002, 0.106), 0.027, (REAR_Y, R_REAR), 0.033),
    ], 'rear-coils')
    crew.part('rear-coils', coils, 'chassis', uv='swatch', smooth_angle=35.0)

    # Rotating drive spur gear on its own joint
    drv_gear = MP.make_spur_gear(crew, 'drive-gear', 18, 0.020, 0.025, 0.010, mat='brass', hub_r=0.009, spokes=5)
    CK.xform(drv_gear, T(0.0, 0.044, 0.096))
    crew.part('drive-gear', drv_gear, 'gear', smooth_angle=30.0)

    # ------------------------------------------------------------------ front steering fork & three spoked wheels
    fx, fy, fz = FORK_HEAD
    fork_parts = [
        # Steering crown & vertical neck spindle seated inside headstock
        CK.xform(CK.disc('stem', 0.012, -0.012, 0.018, segs=seg(16, 8), mat=steel, edge=0.001), T(fx, fy, fz)),
        CK.rbox('crown', (-0.030, fy - 0.016, fz - 0.020), (0.030, fy + 0.012, fz - 0.005),
                r=0.0035, segs=1, mat=brass),
        # Twin raked brass fork blades gripping the front wheel axle cleanly (Look C bicycle fork)
        MP.box_strut('fleg-l', (0.022, fy - 0.004, fz - 0.014), (0.022, FRONT_Y, R_FRONT), 0.009, 0.014, brass),
        MP.box_strut('fleg-r', (-0.022, fy - 0.004, fz - 0.014), (-0.022, FRONT_Y, R_FRONT), 0.009, 0.014, brass),
        # Front axle bosses & steel through-pin
        MP.pin_x(crew, 'faxle-l', (FRONT_Y, R_FRONT), 0.012, 0.006, 'brass', segs=14, x=0.022),
        MP.pin_x(crew, 'faxle-r', (FRONT_Y, R_FRONT), 0.012, 0.006, 'brass', segs=14, x=-0.022),
        MP.pin_x(crew, 'faxle-pin', (FRONT_Y, R_FRONT), 0.0058, 0.030, 'steel', segs=12, x=0.0),
    ]
    crew.part('front-fork', CK.join(fork_parts, 'front-fork'), 'fork', smooth_angle=30.0)

    # Front wheel (5 spokes, thick aged dark iron/leather tyre)
    wf = MP.make_wheel(crew, 'wheel-front', R_FRONT, W_FRONT, spokes=5, studded=False,
                       tyre_thick=0.0130, hub_r=0.0185, rim_thick=0.0068, spoke_phase_deg=32.0)
    crew.template('wheel-front', wf, importance=1.6 if lite else 2.0, smooth_angle=35.0)
    crew.place('wheel-front', 'wheel.f', T(0.0, FRONT_Y, R_FRONT), name='wheel-f')

    # Rear wheels (5 spokes as drawn in Look C, bold brass-studded dark tyres, mirrored left/right)
    wr = MP.make_wheel(crew, 'wheel-rear', R_REAR, W_REAR, spokes=5, studded=True,
                       tyre_thick=0.0140, hub_r=0.0205, rim_thick=0.0070, spoke_phase_deg=36.0)
    crew.template('wheel-rear', wr, importance=1.6 if lite else 2.0, smooth_angle=35.0)
    crew.place('wheel-rear', 'wheel.bl', T(REAR_X, REAR_Y, R_REAR), name='wheel-bl')
    crew.place('wheel-rear', 'wheel.br', MIRROR_X @ T(REAR_X, REAR_Y, R_REAR), name='wheel-br')

    # ------------------------------------------------------------------ tall swivelling brass mast & searchlight
    # 1. Fixed pedestal bolted to rear deck
    ped = CK.lathe('ped', [
        (0.0, 0.0), (0.036, 0.0), (0.036, 0.006), (0.030, 0.008), (0.028, 0.018), (0.022, 0.021), (0.0, 0.021)
    ], segs=seg(28, 14), mat=brass)
    ped_parts = [CK.xform(ped, T(0.0, MAST_Y, MAST_BASE_Z))]
    if not lite:
        for i in range(6):
            a = 2.0 * math.pi * i / 6
            b = CK.disc('pb', 0.0026, 0.0, 0.0025, segs=6, mat=steel)
            ped_parts.append(CK.xform(b, T(0.031 * math.cos(a), MAST_Y + 0.031 * math.sin(a), MAST_BASE_Z + 0.005)))
    crew.part('mast-base', CK.join(ped_parts, 'mast-base'), 'mast.base', smooth_angle=30.0)

    # 2. Swivelling clevis collar (mast.yaw)
    yaw_parts = [
        CK.xform(CK.disc('ycol', 0.021, 0.0, 0.015, segs=seg(24, 12), mat=brass, edge=0.0015),
                 T(0.0, MAST_Y, MAST_YAW_Z)),
        CK.rbox('ycheek-l', (0.010, MAST_Y - 0.014, MAST_YAW_Z + 0.008), (0.017, MAST_Y + 0.014, MAST_FOLD_Z + 0.012),
                r=0.002, segs=1, mat=brass),
        CK.rbox('ycheek-r', (-0.017, MAST_Y - 0.014, MAST_YAW_Z + 0.008), (-0.010, MAST_Y + 0.014, MAST_FOLD_Z + 0.012),
                r=0.002, segs=1, mat=brass),
        MP.pin_x(crew, 'ypin', (MAST_Y, MAST_FOLD_Z), 0.0042, 0.019, 'steel', segs=12),
    ]
    crew.part('mast-yaw', CK.join(yaw_parts, 'mast-yaw'), 'mast.yaw', smooth_angle=30.0)

    # 3. Tall stepped chunky brass mast column + U-yoke cradle + curved power cable (mast.pole)
    yoke_base_z = LAMP_Z - DRUM_R - 0.012
    pole_h = yoke_base_z - MAST_FOLD_Z
    pole_prof = [
        (0.0, 0.0), (0.0165, 0.0), (0.0165, 0.022), (0.0215, 0.026), (0.0215, 0.040),
        (0.0155, 0.044), (0.0155, pole_h * 0.50), (0.0205, pole_h * 0.52), (0.0205, pole_h * 0.62),
        (0.0145, pole_h * 0.64), (0.0145, pole_h - 0.014), (0.0200, pole_h - 0.010), (0.0200, pole_h + 0.006),
        (0.0, pole_h + 0.006),
    ]
    pole = CK.xform(CK.lathe('pole', pole_prof, segs=seg(24, 12), mat=brass), T(0.0, MAST_Y, MAST_FOLD_Z))
    # Curved U-yoke wrapping cleanly around the searchlight drum to side trunnions at LAMP_Z
    yw = DRUM_R + 0.010
    yoke_pts = [
        (-yw, MAST_Y, LAMP_Z),
        (-yw, MAST_Y, LAMP_Z - 0.038),
        (-yw * 0.72, MAST_Y, yoke_base_z + 0.006),
        (0.0, MAST_Y, yoke_base_z),
        (yw * 0.72, MAST_Y, yoke_base_z + 0.006),
        (yw, MAST_Y, LAMP_Z - 0.038),
        (yw, MAST_Y, LAMP_Z),
    ]
    yoke_bar = CK.sweep('yoke', yoke_pts, 0.0055, segs=seg(10, 6), mat=brass, caps=True)
    # Curved braided power cable running cleanly from mast collar up behind mast into searchlight gland
    cable_pts = [
        (0.0, MAST_Y + 0.013, MAST_FOLD_Z + 0.008),
        (-0.010, MAST_Y + 0.024, MAST_FOLD_Z + pole_h * 0.28),
        (-0.014, MAST_Y + 0.028, MAST_FOLD_Z + pole_h * 0.58),
        (-0.010, MAST_Y + 0.022, MAST_FOLD_Z + pole_h * 0.85),
        (-0.004, MAST_Y + 0.014, yoke_base_z + 0.010),
        (0.0, MAST_Y + 0.006, LAMP_Z - DRUM_R + 0.006),
    ]
    cable = CK.sweep('lamp-cable', cable_pts, 0.0028, segs=seg(8, 5), mat=rubber, caps=True)
    # Proper brass cable-clamp bracket connecting the cable physically to the mast collar (no floating grommet!)
    clamp_z = MAST_FOLD_Z + pole_h * 0.58
    cable_clamp = MP.box_strut('cclamp', (0.0, MAST_Y, clamp_z), (-0.014, MAST_Y + 0.028, clamp_z),
                               0.006, 0.006, brass)
    pole_parts = [
        pole, yoke_bar, cable, cable_clamp,
        # Trunnion pivot hubs at ends of U-yoke
        MP.pin_x(crew, 'trun-l', (MAST_Y, LAMP_Z), 0.011, 0.007, 'brass', segs=14, x=yw),
        MP.pin_x(crew, 'trun-r', (MAST_Y, LAMP_Z), 0.011, 0.007, 'brass', segs=14, x=-yw),
        MP.pin_x(crew, 'trun-pin-l', (MAST_Y, LAMP_Z), 0.005, 0.010, 'steel', segs=10, x=yw + 0.002),
        MP.pin_x(crew, 'trun-pin-r', (MAST_Y, LAMP_Z), 0.005, 0.010, 'steel', segs=10, x=-yw - 0.002),
    ]
    crew.part('mast-pole', CK.join(pole_parts, 'mast-pole'), 'mast.pole', smooth_angle=30.0)

    # 4. Big round brass searchlight drum + cooling vent hood + glowing Fresnel lens (lamp.pitch)
    ns_d = seg(40, 20)
    # Lathe profile along Z (then rotated +90 about X so +Z becomes -Y, facing forward!)
    drum_prof = [
        (0.0, -0.056),           # rear center dome cap
        (0.024, -0.055),
        (0.046, -0.048),
        (DRUM_R - 0.003, -0.036),
        (DRUM_R, -0.028),
        (DRUM_R, 0.026),
        (DRUM_R + 0.0035, 0.030),  # stepped front brass bezel flange
        (DRUM_R + 0.0035, 0.046),
        (DRUM_R - 0.001, 0.050),
        (LENS_R + 0.002, 0.050),
        (LENS_R - 0.001, 0.042),
        (LENS_R - 0.001, 0.025),
        (0.0, 0.022),              # dark inner reflector floor behind lens
    ]
    drum_body = CK.xform(CK.lathe('drum', drum_prof, segs=ns_d, mat=brass), R('X', 90.0))
    # Top louvered brass cooling vent hood (sleek rounded Look C vent cap matching silhouette)
    vent_parts = [
        CK.rbox('vent-box', (-0.020, -0.016, DRUM_R - 0.006), (0.020, 0.020, DRUM_R + 0.011),
                r=0.0045, segs=seg(2, 1), mat=brass),
        CK.rbox('vent-cap', (-0.022, -0.018, DRUM_R + 0.008), (0.022, 0.022, DRUM_R + 0.013),
                r=0.003, segs=1, mat=brass),
    ]
    for vy in (-0.010, -0.002, 0.006, 0.014):
        vent_parts.append(CK.rbox('slot', (-0.0215, vy - 0.0016, DRUM_R + 0.001), (0.0215, vy + 0.0016, DRUM_R + 0.007),
                                  r=0.0, segs=1, mat=dark))
    # Decorative brass rivets round the front bezel collar & rear dome ring
    riv_d = []
    if not lite:
        for i in range(12):
            a = 2.0 * math.pi * i / 12
            rv = CK.dome('drv', 0.0020, 0.0012, segs=6, rings=1, mat=brass)
            riv_d.append(CK.xform(rv, T((DRUM_R + 0.0032) * math.cos(a), -0.038, (DRUM_R + 0.0032) * math.sin(a))
                                  @ R('Y', 90.0) @ R('X', math.degrees(a))))
            rv2 = CK.dome('drv2', 0.0020, 0.0011, segs=6, rings=1, mat=brass)
            riv_d.append(CK.xform(rv2, T((LENS_R + 0.006) * math.cos(a), -0.0495, (LENS_R + 0.006) * math.sin(a))
                                  @ R('X', 90.0)))
    # Side trunnion bosses on the drum sides
    trun_boss = [
        CK.xform(CK.disc('tb', 0.013, -DRUM_R - 0.006, DRUM_R + 0.006, segs=seg(16, 8), mat=brass, edge=0.0012),
                 R('Y', 90.0)),
    ]
    housing = CK.join([drum_body] + vent_parts + riv_d + trun_boss, 'lamp-drum')
    crew.template('lamp-drum', housing, importance=1.8, smooth_angle=32.0)
    crew.place('lamp-drum', 'lamp.pitch', T(0.0, MAST_Y, LAMP_Z), name='lamp-drum')

    # Glowing ribbed Fresnel glass lens as its own high-importance template (so tpos stays lens-local!)
    lens = make_fresnel_lens(crew, 'lamp-lens', radius=LENS_R)
    crew.template('lamp-lens', lens, importance=3.5, smooth_angle=55.0)
    crew.place('lamp-lens', 'lamp.pitch', T(0.0, MAST_Y - 0.040, LAMP_Z), name='lamp-lens')

    # ------------------------------------------------------------------ markers, collision, rig data
    top_cowl = float(skin.wrk[:, 2].max())
    crew.marker('carry-spot', 'cowl', (0.0, COWL_C[1], top_cowl), 'top socket carry spot', out=(0.0, 0.0, 1.0))
    crew.marker('chirp', 'cowl', (0.0, COWL_C[1] - COWL_H[1] - 0.005, COWL_C[2] + 0.01),
                'where its voice comes from', out=(0.0, -1.0, 0.0))
    crew.marker('socket.top', 'cowl', (0.0, COWL_C[1], top_cowl), 'top brass socket', out=(0.0, 0.0, 1.0))
    crew.marker('socket.bottom', 'cowl', (0.0, COWL_C[1], float(skin.wrk[:, 2].min())), 'bottom brass socket',
                out=(0.0, 0.0, -1.0))
    crew.marker('lamp-beam', 'lamp.pitch', (0.0, MAST_Y - 0.056, LAMP_Z),
                'center of searchlight Fresnel lens, pointing along the beam', out=(0.0, -1.0, 0.0))

    crew.collision((-0.168, -0.320, 0.0), (0.168, 0.260, 0.526))
    mounts = CP.fold_mounts(crew, skin, 'cowl')
    crew.data.update({
        'note': ('Look C body 4, the three-wheeled lamp carrier (carries light), mustard yellow. Built on '
                 'crew_parts.py with shared 20 cm block skin, 3D eyes/lids, clasps, sockets, spoked brass wheels '
                 'with worn leather tyres, spring drum, chain drive, and swivelling glowing searchlight.'),
        'eyes': eyes,
        'clasp': clasp,
        'fold': {
            'mounts': mounts,
            'block_box_m': MP.block_box_for_eye(EYE_SPEC),
            'sockets': {'top': [0.0, 0.2, 0.0], 'bottom': [0.0, 0.0, 0.0]},
        },
        'wheels': {
            'front': {'joint': 'wheel.f', 'radius_m': R_FRONT, 'fork': 'fork'},
            'rear': [{'joint': 'wheel.bl', 'radius_m': R_REAR}, {'joint': 'wheel.br', 'radius_m': R_REAR}],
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
        raise SystemExit('usage: lamp.py -- OUT_DIR [--lite] [--raw RAW] [--build-only] [--views hero,...]')
    os.makedirs(out_dir, exist_ok=True)
    crew = build(lite='--lite' in flags, tex=tex)
    rep = crew.report()
    rep['skin'] = crew.skin.report()
    print('lamp:', json.dumps(rep))
    if views or '--build-only' in flags:
        crew.preview(os.path.join(out_dir, 'lamp-{view}.png'),
                     views=views or ['hero', 'front', 'side', 'back', 'face'], size=(960, 720), samples=40)
        crew.preview(os.path.join(out_dir, 'lamp-block-{view}.png'), views=['hero'], size=(960, 720), samples=40,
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
            note='Look C body 4 (C-pair-2-2.jpg): three-wheeled lamp carrier, cowl ~0.36 m, searchlight ~0.56 m',
            ref_source='ai-runs/aetherwild-demo/look/gearlings-v2/work/C/C-pair-2-2.jpg',
        )


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
