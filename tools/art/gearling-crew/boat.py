"""gearling.08: the Look C paddle boat, built only with the shared crew kit.

Run from the repository root:
  blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 \
    --python tools/art/gearling-crew/boat.py -- OUT_DIR --raw RAW_DIR --work WORK_DIR
Add --lite for the lite copy, or --build-only for live-material previews.
"""
import argparse
import copy
import json
import math
import os
import shutil
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import crew_kit as CK  # noqa: E402
from crew_kit import MIRROR_X, R, T  # noqa: E402
import crew_parts as CP  # noqa: E402
import propkit as K  # noqa: E402

SLUG = 'boat'
GID = 'gearling.08'
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
DEFAULT_OUT = os.path.join(REPO, 'engine-tests', 'gearlings', 'models', 'boat')
DEFAULT_RAW = '/Users/tony.guillaro/Code/nerdy-games/aetherwild/art/3d/gearlings/boat'
DEFAULT_WORK = '/Users/tony.guillaro/ai-runs/aetherwild-demo/look/gearlings-3d/work/models-c/boat'
REFERENCE = '/Users/tony.guillaro/ai-runs/aetherwild-demo/look/gearlings-v2/work/C/C-pair-4-1.jpg'

WHEEL_R = 0.113
AXLE_Y = 0.025
AXLE_Z = WHEEL_R
WHEEL_X = 0.174
COWL_C = (0.0, -0.005, 0.302)
COWL_H = (0.113, 0.160, 0.086)
COWL_DOME = 0.012
BOW_Y = -0.285
STERN_Y = 0.339

CLIPS = {
    'idle': {'length': 4.0, 'loop': True},
    'drive': {'length': 1.2, 'loop': True, 'ground_speed_mps': 0.592},
    'turn.left': {'length': 1.2, 'loop': True, 'turn_degrees': 360},
    'turn.right': {'length': 1.2, 'loop': True, 'turn_degrees': -360},
    'follow': {'length': 1.6, 'loop': True, 'ground_speed_mps': 0.444},
    'hold': {'length': 1.0, 'loop': True},
    'fold': {'length': 4.0, 'loop': False, 'ends_in': 'block'},
    'unfold': {'length': 4.0, 'loop': False, 'starts_in': 'block'},
    'clasp': {'length': 1.0, 'loop': False, 'starts_in': 'block', 'ends_in': 'block'},
    'unclasp': {'length': 1.0, 'loop': False, 'starts_in': 'block', 'ends_in': 'block'},
    'lap': {'length': 0.8, 'loop': True, 'ground_speed_mps': 0.887},
    'happy': {'length': 1.6, 'loop': True},
    'swim': {'length': 1.4, 'loop': True, 'water_speed_mps': 0.507},
    'blink': {'length': 0.4, 'loop': False},
}


def q(axis, deg):
    a = math.radians(deg) / 2.0
    n = math.sqrt(sum(v * v for v in axis))
    s = math.sin(a) / n
    return [axis[0] * s, axis[1] * s, axis[2] * s, math.cos(a)]


def fold_part(x, y, z, scale):
    return {'translation': CK.gltf_vec((x, y, z)), 'scale': [scale, scale, scale]}


FOLD_PARTS = {
    'hull': fold_part(0.0, 0.0, 0.100, 0.32),
    'paddle-fold.L': fold_part(0.041, 0.0, 0.100, 0.55),
    'paddle-fold.R': fold_part(-0.041, 0.0, 0.100, 0.55),
    'support.L': fold_part(0.065, 0.015, 0.105, 0.35),
    'support.R': fold_part(-0.065, 0.015, 0.105, 0.35),
    'stern-fold': fold_part(0.0, 0.040, 0.105, 0.45),
}


def mesh(name, verts, faces, mat):
    return K.mesh_obj(name, verts, faces, [mat])


def build_hull(crew):
    paint, brass, gun = crew.mat('paint'), crew.mat('brass'), crew.mat('gunmetal')
    # y, half width, deck height, chine height, keel height. The first station is a narrow stem, not a box face.
    stations = [
        (-0.285, 0.006, 0.246, 0.215, 0.205),
        (-0.245, 0.060, 0.248, 0.165, 0.140),
        (-0.185, 0.103, 0.246, 0.115, 0.080),
        (-0.100, 0.126, 0.238, 0.085, 0.055),
        (0.000, 0.132, 0.230, 0.075, 0.050),
        (0.105, 0.125, 0.225, 0.075, 0.055),
        (0.190, 0.100, 0.224, 0.090, 0.070),
        (0.210, 0.085, 0.224, 0.105, 0.085),
    ]
    verts = []
    for y, w, top, chine, bottom in stations:
        ring = [(-w, top), (-w, top - 0.035), (-0.80 * w, chine), (-0.42 * w, bottom),
                (0.42 * w, bottom), (0.80 * w, chine), (w, top - 0.035), (w, top)]
        verts.extend((x, y, z) for x, z in ring)
    faces = []
    for i in range(len(stations) - 1):
        for j in range(8):
            faces.append((i * 8 + j, (i + 1) * 8 + j, (i + 1) * 8 + (j + 1) % 8,
                          i * 8 + (j + 1) % 8))
    faces.append(tuple(range(8)))
    faces.append(tuple(range((len(stations) - 1) * 8, len(stations) * 8))[::-1])
    hull = mesh('pointed-hull', verts, faces, paint)
    CK.bevel(hull, 0.0015, segments=1 if crew.lite else 2, angle=38.0)
    pieces = [hull]

    for side in (-1, 1):
        rail = [(side * w, y, top + 0.001) for y, w, top, _, _ in stations]
        chine = [(side * 0.80 * w, y, z) for y, w, _, z, _ in stations]
        upper = [(side * w, y, top - 0.035) for y, w, top, _, _ in stations]
        pieces.append(CK.sweep('gunwale', rail, 0.0028, segs=crew.seg(10, 6), mat=brass))
        pieces.append(CK.sweep('chine-seam', chine, 0.0011, segs=crew.seg(6, 4), mat=gun))
        pieces.append(CK.sweep('upper-plate-seam', upper, 0.0009, segs=crew.seg(6, 4), mat=gun))
        for y, w, top, _, _ in stations[1:]:
            rv = CK.dome('hull-rivet', 0.0022, 0.0012, segs=crew.seg(8, 5), rings=1, mat=brass)
            CK.xform(rv, T(side * (w + 0.0005), y, top - 0.017) @ R('Y', side * 90.0))
            pieces.append(rv)
    pieces.append(CK.sweep('stern-gunwale', [(-0.085, 0.210, 0.225), (0.085, 0.210, 0.225)],
                           0.0028, segs=crew.seg(10, 6), mat=brass))
    pieces.append(CK.sweep('bow-stem', [(0.0, -0.287, 0.204), (0.0, -0.287, 0.247)],
                           0.0028, segs=crew.seg(10, 6), mat=brass))
    keel = [(0.0, y, bottom - 0.004) for y, _, _, _, bottom in stations[1:]]
    pieces.append(CK.sweep('keel', keel, 0.0045, segs=crew.seg(10, 6), mat=gun))

    hatch = CK.rbox('foredeck-hatch', (-0.025, -0.239, 0.247), (0.025, -0.199, 0.251),
                    r=0.003, segs=crew.seg(2, 1), mat=gun)
    pieces.append(hatch)
    for x in (-0.019, 0.019):
        for y in (-0.233, -0.205):
            pieces.append(CK.xform(CK.dome('hatch-rivet', 0.0018, 0.0010, segs=crew.seg(8, 5), rings=1,
                                           mat=brass), T(x, y, 0.251)))
    crew.part('hull', CK.join(pieces, 'hull'), 'hull', importance=1.5)


def build_paddle_wheel(crew):
    brass, rubber, gun = crew.mat('brass'), crew.mat('rubber'), crew.mat('gunmetal')
    ns = crew.seg(48, 24)
    parts = [CK.ring('wheel-rim', 0.082, 0.092, -0.016, 0.016, segs=ns, mat=brass, edge=0.0014),
             CK.ring('contact-band', 0.0915, 0.096, -0.017, 0.017, segs=ns, mat=rubber, edge=0.0008),
             CK.disc('wheel-hub', 0.025, -0.023, 0.023, segs=crew.seg(32, 16), mat=brass, edge=0.002)]
    for z in (-0.0185, 0.0185):
        parts.append(CK.ring('rim-face', 0.083, 0.0925, z - 0.0012, z + 0.0012,
                             segs=ns, mat=brass, edge=0.0005))
    for k in range(8):
        a = math.radians(k * 45.0 + 15.0)
        spoke = CK.rbox('spoke', (-0.0045, 0.019, -0.006), (0.0045, 0.086, 0.006),
                        r=0.0012, segs=crew.seg(2, 1), mat=brass)
        CK.xform(spoke, R('Z', math.degrees(a)))
        parts.append(spoke)
    for k in range(12):
        a = k * 30.0
        paddle = CK.rbox('flat-paddle', (-0.021, -0.010, -0.020), (0.021, 0.010, 0.020),
                         r=0.0010, segs=1, mat=gun)
        CK.xform(paddle, T(0.0, 0.103, 0.0))
        rivets = [paddle]
        for z in (-0.012, 0.012):
            rv = CK.dome('paddle-rivet', 0.0021, 0.0011, segs=crew.seg(8, 5), rings=1, mat=brass)
            CK.xform(rv, T(0.0, 0.1118, z) @ R('X', -90.0))
            rivets.append(rv)
        unit = CK.join(rivets, 'paddle')
        CK.xform(unit, R('Z', a))
        parts.append(unit)
    for sign in (-1, 1):
        cap = CK.dome('hub-cap', 0.015, 0.005, segs=crew.seg(16, 8), rings=2, mat=brass)
        if sign < 0:
            CK.xform(cap, R('X', 180.0))
        CK.xform(cap, T(0.0, 0.0, sign * 0.023))
        parts.append(cap)
        parts.append(CK.xform(CK.disc('axle-nut', 0.006, -0.003, 0.003, segs=6, mat=gun),
                              T(0.0, 0.0, sign * 0.029)))
    crew.template('paddle-wheel', CK.join(parts, 'paddle-wheel'), importance=1.25)
    for side, x in (('L', WHEEL_X), ('R', -WHEEL_X)):
        crew.place('paddle-wheel', 'paddle.' + side, T(x, AXLE_Y, AXLE_Z) @ R('Y', 90.0),
                   name='paddle-wheel-' + side.lower())


def build_supports(crew):
    paint, brass, gun, steel = (crew.mat(k) for k in ('paint', 'brass', 'gunmetal', 'steel'))
    parts = [CK.rbox('bearing-mount', (0.124, -0.010, 0.145), (0.136, 0.065, 0.205),
                     r=0.003, segs=crew.seg(2, 1), mat=paint)]
    outline = [(-0.005, 0.158), (0.055, 0.158), (0.052, 0.130), (0.039, 0.099),
               (0.011, 0.099), (-0.002, 0.130)]
    bracket = CK.extrude('bearing-bracket', outline, 0.134, 0.148, mat=gun, axis='X')
    CK.bevel(bracket, 0.0015, segments=crew.seg(2, 1))
    parts.append(bracket)
    parts.append(CK.xform(CK.ring('axle-bearing', 0.008, 0.022, -0.008, 0.008,
                                  segs=crew.seg(32, 16), mat=brass, edge=0.0015),
                          T(0.155, AXLE_Y, AXLE_Z) @ R('Y', 90.0)))
    parts.append(CK.xform(CK.disc('supported-axle', 0.0075, -0.028, 0.028,
                                  segs=crew.seg(24, 12), mat=steel, edge=0.0008),
                          T(0.160, AXLE_Y, AXLE_Z) @ R('Y', 90.0)))
    parts.append(CK.sweep('bearing-brace', [(0.136, 0.025, 0.193), (0.151, 0.025, 0.116)],
                          0.005, segs=crew.seg(10, 6), mat=brass))
    for y in (0.002, 0.052):
        for z in (0.169, 0.193):
            parts.append(CK.xform(CK.dome('mount-rivet', 0.0024, 0.0013, segs=crew.seg(8, 5), rings=1,
                                          mat=brass), T(0.136, y, z) @ R('Y', 90.0)))
    crew.template('paddle-support', CK.join(parts, 'paddle-support'), importance=1.2)
    crew.place('paddle-support', 'support.L', name='paddle-support-l')
    crew.place('paddle-support', 'support.R', MIRROR_X, name='paddle-support-r')


def build_stern(crew):
    paint, brass, gun = crew.mat('paint'), crew.mat('brass'), crew.mat('gunmetal')
    frame = [CK.rbox('stern-mount', (-0.035, 0.205, 0.105), (0.035, 0.216, 0.178),
                     r=0.003, segs=crew.seg(2, 1), mat=paint)]
    for x in (-0.024, 0.024):
        frame.append(CK.sweep('shaft-bracket', [(x, 0.211, 0.142), (x * 0.45, 0.274, 0.115)],
                              0.005, segs=crew.seg(10, 6), mat=gun))
    shaft = CK.disc('prop-shaft', 0.006, 0.0, 0.070, segs=crew.seg(24, 12), mat=brass, edge=0.0007)
    frame.append(CK.xform(shaft, CK.along((0.0, 0.211, 0.115), (0.0, 0.281, 0.115))))
    for z in (0.060, 0.164):
        frame.append(CK.sweep('rudder-hinge-support', [(0.0, 0.211, 0.118 if z < 0.1 else 0.170),
                                                       (0.0, 0.303, z)], 0.0045,
                              segs=crew.seg(10, 6), mat=gun))
        knuckle = CK.disc('fixed-rudder-knuckle', 0.006, -0.006, 0.006,
                          segs=crew.seg(16, 8), mat=brass, edge=0.0007)
        frame.append(CK.xform(knuckle, T(0.0, 0.303, z)))
    for x in (-0.026, 0.026):
        for z in (0.122, 0.161):
            frame.append(CK.xform(CK.dome('stern-mount-rivet', 0.0022, 0.0012, segs=crew.seg(8, 5), rings=1,
                                          mat=brass), T(x, 0.216, z) @ R('X', -90.0)))
    crew.part('stern-frame', CK.join(frame, 'stern-frame'), 'stern-fold', importance=1.2)

    rotor = [CK.disc('prop-hub', 0.009, -0.007, 0.007, segs=crew.seg(24, 12), mat=brass, edge=0.001)]
    blade_outline = [(0.007, -0.004), (0.028, -0.008), (0.036, -0.002),
                     (0.032, 0.006), (0.012, 0.006)]
    for k in range(3):
        blade = CK.extrude('prop-blade', blade_outline, -0.0018, 0.0018, mat=brass, axis='Z')
        CK.bevel(blade, 0.0007, segments=1)
        CK.xform(blade, R('Z', k * 120.0 + 12.0))
        rotor.append(blade)
    rotor.append(CK.xform(CK.dome('prop-cap', 0.007, 0.004, segs=crew.seg(16, 8), rings=2, mat=brass),
                          T(0.0, 0.0, -0.007) @ R('X', 180.0)))
    crew.template('stern-propeller', CK.join(rotor, 'stern-propeller'), importance=1.4)
    crew.place('stern-propeller', 'propeller', T(0.0, 0.279, 0.115) @ R('X', 90.0))

    rudder_outline = [(0.303, 0.152), (0.327, 0.147), (0.339, 0.125),
                      (0.333, 0.061), (0.303, 0.052)]
    blade = CK.extrude('rudder-blade', rudder_outline, -0.0035, 0.0035, mat=paint, axis='X')
    CK.bevel(blade, 0.0015, segments=crew.seg(2, 1))
    pin = CK.disc('rudder-pin', 0.004, 0.052, 0.158, segs=crew.seg(20, 10), mat=brass, edge=0.0006)
    CK.xform(pin, T(0.0, 0.303, 0.0))
    edge = CK.sweep('rudder-brass-edge', [(0.0, 0.327, 0.147), (0.0, 0.339, 0.125),
                                          (0.0, 0.333, 0.061)], 0.0018,
                    segs=crew.seg(8, 5), mat=brass)
    crew.part('rudder', CK.join([blade, pin, edge], 'rudder'), 'rudder', importance=1.3)


def folded_pose(crew):
    pose = {SLUG + '-shell': {'weights': [1.0]}}
    for name, value in crew.data['fold']['parts'].items():
        pose[name] = copy.deepcopy(value)
    for name, value in crew.data['fold']['mounts'].items():
        pose[name] = copy.deepcopy(value)
    return pose


def fit_standard_block(crew):
    """Keep proud shared fittings, but remap their block overshoot into the exact 20 cm envelope."""
    shell = [i.template for i in crew.instances if i.template.shell]
    arrays = [CK.get_attr(t.obj.data, 'block') for t in shell]
    all_points = np.concatenate(arrays)
    lo, hi = all_points.min(axis=0), all_points.max(axis=0)
    for axis in range(3):
        centre = float(CP.CB[axis])
        inner_lo, inner_hi = centre - 0.098, centre + 0.098
        target_lo, target_hi = centre - 0.100, centre + 0.100
        for points in arrays:
            v = points[:, axis]
            low = v < inner_lo
            high = v > inner_hi
            if lo[axis] < inner_lo:
                v[low] = inner_lo + (v[low] - inner_lo) * ((inner_lo - target_lo) / (inner_lo - lo[axis]))
            if hi[axis] > inner_hi:
                v[high] = inner_hi + (v[high] - inner_hi) * ((target_hi - inner_hi) / (hi[axis] - inner_hi))
    for t, points in zip(shell, arrays):
        CK.set_attr(t.obj.data, 'block', 'FLOAT_VECTOR', points)


def stable_fold_mounts(crew, skin):
    """Use the shared fold mounts, including the fittings' containment recess."""
    return CP.fold_mounts(crew, skin, parent='cowl')


def check_poses(crew):
    working = {
        'paddle.L': {'rotation': q((1, 0, 0), 27)},
        'paddle.R': {'rotation': q((1, 0, 0), -31)},
        'propeller': {'rotation': q((0, 0, -1), 43)},
        'rudder': {'rotation': q((0, 1, 0), -18)},
        'eye.L': {'rotation': q((0, 1, 0), 12)},
        'eyelid.L': {'rotation': q((1, 0, 0), 18)},
        'eyelid.low.R': {'rotation': q((1, 0, 0), -12)},
    }
    sheared = {
        'paddle-fold.L': {'scale': [1.04, 0.93, 1.08]},
        'paddle.L': {'rotation': q((1, 0, 0), 33)},
        'stern-fold': {'scale': [0.96, 1.04, 1.02]},
        'propeller': {'rotation': q((0, 0, -1), 70)},
        SLUG + '-shell': {'weights': [0.35]},
    }
    carried = {
        'cowl': {'translation': [0.0, COWL_C[2] + 0.002, 0.0]},
        'paddle.R': {'rotation': q((1, 0, 0), 55)},
        SLUG + '-shell': {'weights': [0.75]},
    }
    return ((working, 0.0), (sheared, 0.0), (carried, 0.0), (folded_pose(crew), 0.0))


def geometry_report(crew):
    staged = crew.stage()
    lo, hi = CK.bounds(staged)
    cowl_top = 0.0
    for inst in crew.instances:
        if inst.template.shell and inst.name in ('skin', 'fitting-flanges'):
            cowl_top = max(cowl_top, float(K.coords(inst.template.obj)[:, 2].max()))
    wheel_bounds = {}
    for ob, inst in zip(staged, crew.instances):
        if inst.joint in ('paddle.L', 'paddle.R'):
            a, b = CK.bounds([ob])
            wheel_bounds[inst.joint] = {'min': list(a), 'max': list(b)}
    folded = folded_pose(crew)
    folded_objects = crew.stage(folded, 0.0)
    moving = set(FOLD_PARTS) | {'paddle.L', 'paddle.R', 'propeller', 'rudder'}
    extremes = {'x': 0.0, 'y': 0.0, 'z_low': 1.0, 'z_high': 0.0}
    for ob, inst in zip(folded_objects, crew.instances):
        if inst.joint not in moving:
            continue
        a, b = CK.bounds([ob])
        extremes['x'] = max(extremes['x'], abs(float(a.x)), abs(float(b.x)))
        extremes['y'] = max(extremes['y'], abs(float(a.y)), abs(float(b.y)))
        extremes['z_low'] = min(extremes['z_low'], float(a.z))
        extremes['z_high'] = max(extremes['z_high'], float(b.z))
    crew.unstage()
    block_points = np.concatenate([CK.get_attr(i.template.obj.data, 'block') for i in crew.instances
                                   if i.template.shell])
    block_lo, block_hi = block_points.min(axis=0), block_points.max(axis=0)
    return {
        'rest_bounds_blender': {'min': list(lo), 'max': list(hi)},
        'shell_block_bounds_blender': {'min': list(block_lo), 'max': list(block_hi),
                                       'edges': list(block_hi - block_lo)},
        'painted_cowl_top_m': cowl_top,
        'cowl_target_m': 0.400,
        'cowl_error_mm': (cowl_top - 0.400) * 1000.0,
        'wheel_bounds_blender': wheel_bounds,
        'folded_mechanism_extrema_m': extremes,
        'folded_mechanisms_inside_20cm_block': (extremes['x'] <= 0.1001 and extremes['y'] <= 0.1001
                                                and extremes['z_low'] >= -0.0001 and extremes['z_high'] <= 0.2001),
        'triangles': crew.triangles(),
    }


def build(lite=False):
    crew = CK.Crew(SLUG, GID, skill='swim', colour='sea blue', paint_rgb=(0.22, 0.50, 0.61),
                   eye_rgb=(0.20, 0.58, 0.43), lite=lite, seed=8, tex=1024 if lite else 2048)
    crew.extras = {'gearling': 8, 'body': 'paddle boat', 'look': 'C'}
    crew.joint('body', None, (0.0, 0.0, 0.0), extras={'what': 'local bob and rock; never root travel'})
    crew.joint('cowl', 'body', COWL_C, extras={'what': 'painted cowl and standard block shell'})
    crew.joint('hull', 'body', (0.0, 0.0, 0.140), extras={'what': 'pointed-bow rigid hull', 'folds': True})
    for side, x in (('L', WHEEL_X), ('R', -WHEEL_X)):
        crew.joint('paddle-fold.' + side, 'body', (x, AXLE_Y, AXLE_Z),
                   extras={'what': 'wheel tuck carriage', 'folds': True})
        crew.joint('paddle.' + side, 'paddle-fold.' + side, (x, AXLE_Y, AXLE_Z),
                   extras={'what': 'powered paddle wheel', 'axis': [1, 0, 0], 'radius_m': WHEEL_R,
                           'contact': 'twelve flat paddles; one horizontal contact paddle at rest'})
        crew.joint('support.' + side, 'body', (x, AXLE_Y, AXLE_Z),
                   extras={'what': 'hull-mounted bearing, bracket and axle', 'folds': True})
    crew.joint('stern-fold', 'body', (0.0, 0.210, 0.130), extras={'what': 'stern assembly tuck carriage'})
    crew.joint('propeller', 'stern-fold', (0.0, 0.279, 0.115),
               extras={'what': 'three-blade stern propeller on a supported shaft', 'axis': [0, 0, -1]})
    crew.joint('rudder', 'stern-fold', (0.0, 0.303, 0.105),
               extras={'what': 'painted rudder on a vertical brass hinge', 'axis': [0, 1, 0],
                       'min_deg': -28, 'max_deg': 28})

    build_hull(crew)
    build_paddle_wheel(crew)
    build_supports(crew)
    build_stern(crew)

    warp = CP.Loaf(COWL_C, COWL_H, r_side=0.070, r_top=0.060, r_bottom=0.026,
                   dome=COWL_DOME, spread=0.15, z_shift=0.016)
    skin = CP.Skin(crew, warp, place={'socket.bottom': (0.0, 0.020, 0.041)},
                   cap_hide=((0.0, 0.035, 0.300), 0.16)).build()
    fit_standard_block(crew)
    eyes = CP.add_eyes(crew, skin, 'cowl')
    clasp = CP.add_clasps(crew, skin, 'cowl')
    if lite:
        for name in ('caps', 'paddle-wheel', 'rudder', 'hook'):
            crew.templates[name].uv = 'swatch'
    mounts = stable_fold_mounts(crew, skin)

    crew.marker('carry-spot', 'cowl', (0.0, -0.005, 0.402), 'where a carried thing sits', out=(0.0, 0.0, 1.0))
    crew.marker('chirp', 'cowl', (0.0, -0.164, 0.292), 'where its voice comes from', out=(0.0, -1.0, 0.1))
    crew.collision((-0.207, BOW_Y - 0.006, 0.0), (0.207, STERN_Y + 0.003, 0.402))
    crew.data.update({
        'note': 'Look C body 8: a sea-blue pointed-bow paddle boat, with land drive and a swim stroke.',
        'eyes': eyes,
        'clasp': clasp,
        'fold': {
            'mounts': mounts,
            'parts': FOLD_PARTS,
            'note': 'Shrink each working mechanism, tuck it, then morph the shell; fitting mounts follow block weight.',
            'recess_m': {'eyes': 0.011, 'eye_rims': 0.006, 'clasps': 0.005},
            'recess_note': ('Only in the folded block: fittings move inward so every eye, lid and clasp stays inside '
                            'the 20 cm envelope. Working bodies are unchanged.'),
        },
        'hinges': {
            'paddle.L': {'axis': [1, 0, 0], 'fold_joint': 'paddle-fold.L', 'support_joint': 'support.L',
                         'radius_m': WHEEL_R, 'paddle_count': 12, 'spoke_count': 8},
            'paddle.R': {'axis': [1, 0, 0], 'fold_joint': 'paddle-fold.R', 'support_joint': 'support.R',
                         'radius_m': WHEEL_R, 'paddle_count': 12, 'spoke_count': 8},
            'propeller': {'axis': [0, 0, -1], 'fold_joint': 'stern-fold', 'diameter_m': 0.072,
                          'shaft_attached_to': 'stern-frame'},
            'rudder': {'axis': [0, 1, 0], 'fold_joint': 'stern-fold', 'min_deg': -28, 'max_deg': 28,
                       'hinge_point_gltf': CK.gltf_vec((0.0, 0.303, 0.105))},
        },
        'clips': copy.deepcopy(CLIPS),
        'look': {'reference': 'reference.png', 'game_camera': None,
                 'source_pair': REFERENCE, 'subject': 'the paddle boat on the right'},
    })
    return crew


def write_size(out_dir, report):
    with open(os.path.join(out_dir, 'rig-map.json')) as f:
        rig = json.load(f)
    size = rig['size_working_m']
    data = {
        'id': GID,
        'what': 'gearling.08 paddle boat at working rest: sea-blue pointed hull and cowl, two brass paddle wheels, stern propeller and rudder',
        'size_m': size,
        'tolerance': {'relative': 0.01, 'absolute_m': 0.002},
        'pivot': 'floor',
        'pivot_note': ('Root gearling.08 is on the floor at Blender (0,0,0), between the paddle contact patches. '
                       'Measured working bounds put the bow 29.0 cm forward of the root and the rudder trailing '
                       'edge 34.1 cm aft; in glTF those are z +0.290 m and z -0.341 m. The root is therefore '
                       '2.6 cm toward the bow from the front-to-back bounding-box centre, by design.'),
        'sources': [
            {'kind': 'game-scale', 'covers': ['height'],
             'what': 'The painted upper cowl is 0.400 m high; the pointed hull, two side paddle wheels and small stern assembly follow the boat on the right of the pair',
             'source': REFERENCE},
            {'kind': 'choice', 'covers': ['width', 'depth'],
             'what': '0.226 m paddle diameter, 0.348 m wheel-centre track, 0.285 m bow offset, 0.339 m stern offset, 0.072 m propeller diameter',
             'why': 'Look C supplies the 0.40 m cowl height and silhouette but no dimensioned width, hull length or mechanism sizes; these are modelling choices'},
            {'kind': 'game-scale', 'covers': ['width', 'height', 'depth'],
             'what': 'Overall working bounds from the finished full plain GLB; the top socket may extend 1.6 mm above the 0.400 m painted cowl',
             'source': 'engine-tests/gearlings/models/boat/boat.finish.json and rig-map.json'},
        ],
        'derivation': ('Painted cowl target = 0.302 m centre + 0.086 m half-height + 0.012 m dome = 0.400 m. '
                       'Each 0.113 m radius paddle has its axle at z 0.113 m, putting a flat lower paddle at z 0. '
                       'Overall size_m is measured, not derived from the cowl.'),
        'reference': {'height_m': 1.25, 'what': 'Skywright, 1.25 m'},
        'cowl_height_m': report['painted_cowl_top_m'],
    }
    path = os.path.join(out_dir, 'boat.size.json')
    with open(path, 'w') as f:
        json.dump(data, f, indent=2)
        f.write('\n')


def render_previews(crew, work):
    os.makedirs(work, exist_ok=True)
    stem = 'lite-' if crew.lite else ''
    files = crew.preview(os.path.join(work, stem + '{view}.png'),
                         views=('hero', 'front', 'side', 'back', 'face', 'under'),
                         size=(1104, 900), samples=40)
    files += crew.preview(os.path.join(work, stem + 'folded-{view}.png'), views=('hero', 'front', 'side'),
                          size=(1000, 900), samples=40, pose=folded_pose(crew), block=1.0)
    return files


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument('out_dir', nargs='?', default=DEFAULT_OUT)
    parser.add_argument('--raw', default=DEFAULT_RAW)
    parser.add_argument('--work', default=DEFAULT_WORK)
    parser.add_argument('--lite', action='store_true')
    parser.add_argument('--margin', type=int)
    parser.add_argument('--build-only', action='store_true')
    parser.add_argument('--no-pictures', action='store_true')
    parser.add_argument('--flat', action='store_true')
    args = parser.parse_args(argv)
    os.makedirs(args.out_dir, exist_ok=True)
    os.makedirs(args.raw, exist_ok=True)
    os.makedirs(args.work, exist_ok=True)

    crew = build(lite=args.lite)
    print('boat:', crew.report())
    geometry = geometry_report(crew)
    if abs(geometry['cowl_error_mm']) > 2.0:
        raise RuntimeError('painted cowl top misses 0.400 m: %r' % geometry)
    if max(geometry['shell_block_bounds_blender']['edges']) > 0.200001:
        raise RuntimeError('the shell block is not exactly 20 cm: %r' % geometry['shell_block_bounds_blender'])
    contact_error = max(abs(v['min'][2]) for v in geometry['wheel_bounds_blender'].values())
    if contact_error > 0.00005:
        raise RuntimeError('a paddle contact patch misses z=0 by %.6f mm' % (contact_error * 1000.0))
    if not geometry['folded_mechanisms_inside_20cm_block']:
        raise RuntimeError('a folded mechanism leaves the block: %r' % geometry)
    geometry_path = os.path.join(args.work, ('lite-' if args.lite else '') + 'geometry.json')
    with open(geometry_path, 'w') as f:
        json.dump(geometry, f, indent=2)
        f.write('\n')
    print('geometry:', json.dumps(geometry))
    if args.build_only:
        print('previews:', render_previews(crew, args.work))
        return

    import crew_finish
    res = crew_finish.finish(crew, args.out_dir, check_poses=check_poses(crew), normal=False,
                             raw_dir=args.raw, pictures=not args.no_pictures, bake=not args.flat,
                             picture_views=[('hero', 0.0), ('back', 0.0)], margin_px=args.margin)
    print('finish:', 'ok' if res['ok'] else 'FAILED', res['glb'])
    if not res['ok']:
        raise SystemExit(1)
    if not args.lite:
        shutil.copyfile(REFERENCE, os.path.join(args.out_dir, 'reference.png'))
        write_size(args.out_dir, geometry)
    print('previews:', render_previews(crew, args.work))


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
