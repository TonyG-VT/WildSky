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
import crew_parts as CP  # noqa: E402
from crew_kit import MIRROR_X, R, T  # noqa: E402
import propkit as K  # noqa: E402

SLUG, GID = 'digger', 'gearling.02'
PAINT = (0.72, 0.32, 0.14)      # burnt orange, from Look C's digger and block close up
IRIS = (0.62, 0.31, 0.09)       # amber brown, as Look C draws the digger's eyes

# the cover (work shape)
COWL_C = (0.0, -0.01, 0.273)
COWL_H = (0.135, 0.17, 0.111)
EYE_YAW = 6.0

# the tracks: the loop's length is three turns of the sprocket, so every wheel and shoe comes back to where it
# started at the end of a drive loop
TR_X, TR_R, TR_W = 0.105, 0.055, 0.032         # track centre, the shoes' middle radius round the wheels, half width
TR_ZC = TR_R + 0.0062                          # grouser tips touch the floor
TR_D = 0.25                                    # sprocket to idler
TR_LOOP = 2 * TR_D + 2 * math.pi * TR_R
TR_N = 30
TR_PITCH = TR_LOOP / TR_N
TR_K = round(TR_LOOP / (2 * math.pi * TR_R))   # whole turns of the wheels a loop (a slip of a few percent nobody sees)
ROLLER_R = 0.017
ROLLER_Z = TR_ZC - TR_R + 0.0029 + ROLLER_R   # just over the shoes' inner face
ROLLER_Y = (-0.084, -0.028, 0.028, 0.084)

# the arm (Blender y, z; x = 0)
B0 = (-0.145, 0.225)            # the boom's foot pin
KNEE = (-0.21, 0.45)
ELBOW = (-0.38, 0.585)
BUCKET = (-0.48, 0.32)          # the bucket's pin
STICK_TOP = (-0.3588, 0.6412)
BOOM_HW, BOOM_T = (0.021, 0.025, 0.017), 0.017
STICK_HW, STICK_T = (0.014, 0.015, 0.0125), 0.0135
CYL = {
    'boom': ((-0.173, 0.208), (-0.216, 0.35), 0.0095, 0.0045),
    'stick': ((-0.190, 0.475), STICK_TOP, 0.0085, 0.0040),
    'bucket': ((-0.4237, 0.5427), (-0.504, 0.336), 0.0080, 0.0038),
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
        'blink': {'length': 0.3, 'loop': False, 'what': 'both eyes blink (the game also blinks them itself)'},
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
        return (hd - s, TR_ZC + TR_R), 0.0
    s -= TR_D
    if s < math.pi * TR_R:
        ph = s / TR_R
        return (-hd - TR_R * math.sin(ph), TR_ZC + TR_R * math.cos(ph)), ph
    s -= math.pi * TR_R
    if s < TR_D:
        return (-hd + s, TR_ZC - TR_R), math.pi
    s -= TR_D
    ph = s / TR_R
    return (hd + TR_R * math.sin(ph), TR_ZC - TR_R * math.cos(ph)), math.pi + ph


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
    ob = CK.disc(name, r, -half, half, segs=crew.seg(segs, 8), mat=crew.mat(mat), edge=min(r * 0.25, 0.0012))
    return CK.xform(ob, T(0.0, at[0], at[1]) @ R('Y', 90.0))


def build(lite=False, tex=None):
    crew = CK.Crew(SLUG, GID, skill='digs', colour='burnt orange', paint_rgb=PAINT, eye_rgb=IRIS, lite=lite, tex=tex,
                   seed=2)
    crew.shell_joints = ['cowl']
    crew.extras = {'gearling': 2, 'look': 'Look C body 2, the mini digger', 'skill': 'digs', 'colour': 'burnt orange',
                   'made_by': 'tools/art/gearling-crew/digger.py'}
    seg = crew.seg
    paint, brass, steel, gun, rubber, dark = (crew.mat(k) for k in ('paint', 'brass', 'steel', 'gunmetal', 'rubber',
                                                                   'dark'))

    # ------------------------------------------------------------------ joints
    crew.joint('chassis', None, (0.0, 0.0, 0.065), extras={'what': 'undercarriage frame'})
    for side, sx in (('L', 1.0), ('R', -1.0)):
        x = sx * TR_X
        crew.joint('track.' + side, 'chassis', (x, 0.0, TR_ZC), extras={'what': 'track unit: swings up in the fold'})
        crew.joint('sprocket.' + side, 'track.' + side, (x, TR_D / 2, TR_ZC),
                   extras={'what': 'drive sprocket', 'turns_about': '+X', 'radius_m': TR_R})
        crew.joint('idler.' + side, 'track.' + side, (x, -TR_D / 2, TR_ZC),
                   extras={'what': 'idler wheel', 'turns_about': '+X', 'radius_m': TR_R})
        for k, y in enumerate(ROLLER_Y):
            crew.joint('roller.%s.%d' % (side, k + 1), 'track.' + side, (x, y, ROLLER_Z),
                       extras={'what': 'road wheel', 'turns_about': '+X', 'radius_m': round(ROLLER_R, 6)})
        for i in range(TR_N):
            (y, z), _ = loop_point((i + 0.5) * TR_PITCH)
            crew.joint('shoe.%s.%02d' % (side, i + 1), 'track.' + side, (x, y, z),
                       extras={'what': 'track shoe: runs round the loop', 'loop_s': round((i + 0.5) * TR_PITCH, 6)})
    crew.joint('frame', 'chassis', (0.0, 0.0, 0.07), extras={'what': 'centre frame and turntable: draws in in the fold'})
    crew.joint('gear', 'frame', (0.0, -0.098, 0.056), extras={'what': 'drive gear', 'turns_about': '+X'})
    crew.joint('house', 'chassis', (0.0, 0.0, 0.1345), extras={'what': 'the upper body: turns on the turntable',
                                                               'turns_about': '+Y'})
    crew.joint('deck', 'house', (0.0, 0.0, 0.15), extras={'what': 'the house deck: draws in in the fold'})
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
    warp = CP.Loaf(COWL_C, COWL_H, r_side=0.055, r_top=0.10, r_bottom=0.012, dome=0.016, spread=0.27,
                   z_shift=-0.018, taper=(0.14, 0.06))
    turn = {'eye.L': Matrix.Rotation(math.radians(EYE_YAW), 3, 'Z'),
            'eye.R': Matrix.Rotation(math.radians(-EYE_YAW), 3, 'Z')}
    skin = CP.Skin(crew, warp, turn=turn, slits=[('front', 0.0, -0.078, 0.08, 0.0149)],
                   cap_hide=((0.0, 0.08, 0.33), 0.2)).build()
    eyes = CP.add_eyes(crew, skin, 'cowl')
    clasp = CP.add_clasps(crew, skin, 'cowl')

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
    back_w = lip_w + np.array([0.0, 0.15, 0.0])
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
    pol = tun.data.polygons[n + n // 4]
    if Vector(pol.normal).dot(axis_pt - Vector(pol.center)) < 0:   # the walls look in, at the slot's middle
        tun.data.flip_normals()
    CK.set_attr(tun.data, 'block', 'FLOAT_VECTOR', Vb)
    CK.set_attr(tun.data, 'grp', 'INT', np.zeros(len(Vb), dtype=np.int32))
    crew.shell_part('tunnel', tun, uv='swatch', smooth_angle=1.0)   # flat: on the block its two halves meet

    # the brass skirt band round the cover's foot, riveted; on the block it tucks inside
    z0, z1 = 0.160, 0.186
    hx, hy, rc = COWL_H[0], COWL_H[1], 0.045
    path = []
    nseg = seg(14, 6)
    for cx, cy, a0 in ((hx - rc, hy - rc, 0), (-(hx - rc), hy - rc, 90), (-(hx - rc), -(hy - rc), 180),
                       (hx - rc, -(hy - rc), 270)):
        for k in range(nseg + 1):
            a = math.radians(a0 + 90.0 * k / nseg)
            path.append((COWL_C[0] + cx + rc * math.cos(a), COWL_C[1] + cy + rc * math.sin(a), math.cos(a),
                         math.sin(a)))
    prof = [(0.0004, z0), (0.0028, z0 + 0.0004), (0.0036, z0 + 0.0022), (0.0036, z1 - 0.0022), (0.0028, z1 - 0.0004),
            (0.0004, z1)]
    Vt, Ft = [], []
    m = len(path)
    for (px, py, nx, ny) in path:
        for off, z in prof:
            Vt.append((px + nx * off, py + ny * off, z))
    pn = len(prof)
    for i in range(m):
        j = (i + 1) % m
        for k in range(pn - 1):
            Ft.append((i * pn + k, j * pn + k, j * pn + k + 1, i * pn + k + 1))
    band = K.mesh_obj('skirt', Vt, Ft, [brass])
    band.data.update()
    if Vector(band.data.polygons[2].normal).dot(Vector(band.data.polygons[2].center) - Vector((0, COWL_C[1], 0.173))) < 0:
        band.data.flip_normals()
    rivs = []
    acc, step = 0.0, 0.021 if not lite else 0.032
    for i in range(m):
        j = (i + 1) % m
        d = math.hypot(path[j][0] - path[i][0], path[j][1] - path[i][1])
        acc += d
        if acc >= step:
            acc -= step
            px, py, nx, ny = path[i]
            rv = CK.dome('sr', CP.RIVET['r'] * 0.9, CP.RIVET['h'], segs=seg(8, 5), rings=1, mat=brass)
            fr = CP.mat_from_frame((px + nx * 0.0033, py + ny * 0.0033, (z0 + z1) / 2), (-ny, nx, 0.0), (0, 0, 1.0),
                                   (nx, ny, 0.0))
            rivs.append(CK.xform(rv, fr))
    band = CK.join([band] + rivs, 'skirt')
    tw = K.coords(band).copy()
    tb = CP.CB + (tw - np.array([0.0, COWL_C[1], 0.173])) * 0.5
    CK.set_attr(band.data, 'block', 'FLOAT_VECTOR', tb)
    CK.set_attr(band.data, 'grp', 'INT', np.zeros(len(tw), dtype=np.int32))
    # the light copy's 512 atlas leaves this thin band a texel the bake can miss: a flat brass patch there
    crew.shell_part('skirt', band, uv='swatch' if lite else 'smart', ao_group='trim')

    # ------------------------------------------------------------------ the house's base and the turntable
    crew.part('house-base', CK.join([
        CK.disc('ring-top', 0.084, 0.1345, 0.1445, segs=seg(48, 24), mat=gun, edge=0.0015),
        CK.rbox('plate', (-0.11, -0.15, 0.1435), (0.11, 0.14, 0.1625), r=0.008, segs=seg(2, 1), mat=gun)],
        'house-base'), 'deck')
    ring = CK.extrude('turntable', CK.gear_outline(seg(60, 30), 0.0805, 0.0855, 0.5, 0.35), 0.1235, 0.1345, mat=brass)
    crew.part('turntable', ring, 'frame', smooth_angle=30.0)
    crew.part('frame', CK.join([
        CK.rbox('frame', (-0.066, -0.09, 0.032), (0.066, 0.09, 0.1245), r=0.006, segs=seg(2, 1), mat=gun),
        CK.rbox('gear-bracket', (-0.016, -0.106, 0.032), (0.016, -0.088, 0.074), r=0.003, segs=1, mat=gun)],
        'frame'), 'frame')
    crew.part('shafts', CK.join([
        CK.xform(CK.disc('shaft', 0.005, -0.076, 0.076, segs=seg(12, 8), mat=steel), T(0, -0.098, 0.056) @ R('Y', 90)),
        CK.xform(CK.disc('shaft2', 0.0055, -0.076, 0.076, segs=seg(12, 8), mat=steel), T(0, 0.0, TR_ZC) @ R('Y', 90))],
        'shafts'), 'frame', uv='swatch')
    crew.part('spring', CK.join([
        CK.sweep('spring', [(x, -0.098 + 0.0085 * math.cos(t), 0.056 + 0.0085 * math.sin(t)) for (x, t) in
                            [(0.016 + 0.046 * k / (seg(84, 42)), 2 * math.pi * 7 * k / seg(84, 42))
                             for k in range(seg(84, 42) + 1)]], 0.0016, segs=6, mat=brass)],
        'spring'), 'frame', uv='swatch')
    gear = CK.join([
        CK.xform(CK.extrude('gear', CK.gear_outline(seg(20, 14), 0.0215, 0.0255, 0.5, 0.3), -0.005, 0.005, mat=brass),
                 R('Y', 90.0)),
        CK.xform(CK.disc('hub', 0.008, -0.007, 0.007, segs=seg(16, 8), mat=steel, edge=0.001), R('Y', 90.0))], 'gear')
    CK.xform(gear, T(0.0, -0.098, 0.056))
    crew.part('gear', gear, 'gear', smooth_angle=30.0)

    # ------------------------------------------------------------------ the tracks
    hp = TR_PITCH / 2 - 0.0011
    shoe = CK.join([
        CK.rbox('plate', (-TR_W, -hp, -0.0026), (TR_W, hp, 0.0024), r=0.0009, segs=1, mat=gun),
        CK.rbox('grouser', (-TR_W, -0.0036, 0.002), (TR_W, 0.0036, 0.0062), r=0.0013, segs=1, mat=gun),
        CK.rbox('lug', (0.0168, -0.0065, -0.0088), (0.0205, 0.0065, -0.002), r=0.0, mat=gun),
        CK.rbox('lug', (-0.0205, -0.0065, -0.0088), (-0.0168, 0.0065, -0.002), r=0.0, mat=gun)], 'shoe')
    crew.template('shoe', shoe, smooth_angle=30.0, uv='swatch' if lite else 'smart')
    def spokes(n, r0, r1, w, half, phase=0.0, mat=brass):
        out = []
        for k in range(n):
            a = 2 * math.pi * k / n + phase
            sp = CK.rbox('spoke', (-half, -w / 2, r0), (half, w / 2, r1), r=min(0.0012, w * 0.2), segs=1, mat=mat)
            out.append(CK.xform(sp, Matrix.Rotation(a, 4, 'X')))
        return out

    # the sprocket: a brass gear with five round windows, as Look C draws it
    gear_disc = CK.extrude('spro', CK.gear_outline(10, 0.0425, 0.0498, 0.42, 0.28), -0.0145, 0.0145, mat=brass)
    cutter = CK.join([CK.xform(CK.disc('win', 0.0085, -0.03, 0.03, segs=seg(16, 10), mat=brass),
                                T(0.028 * math.cos(2 * math.pi * k / 5 + 0.3), 0.028 * math.sin(2 * math.pi * k / 5 + 0.3), 0))
                      for k in range(5)], 'windows')
    try:
        K.cut(gear_disc, cutter)
    except Exception as ex:  # noqa: BLE001
        print('sprocket windows not cut:', ex)
    spro = [CK.xform(gear_disc, R('Y', 90.0)),
            CK.xform(CK.disc('hub', 0.013, -0.0175, 0.0175, segs=seg(20, 10), mat=steel, edge=0.0015), R('Y', 90.0))]
    for k in range(6):
        a = 2 * math.pi * k / 6
        b = CK.disc('bolt', 0.0022, 0.0, 0.0014, segs=6, mat=steel)
        spro.append(CK.xform(b, R('X', math.degrees(a)) @ T(0.0175, 0.0, 0.0085) @ R('Y', 90.0)))
    crew.template('sprocket', CK.join(spro, 'sprocket'), smooth_angle=30.0)
    # the idler: a grooved brass rim on six spokes
    idl = [CK.xform(CK.lathe('idl', [(0.036, -0.0145), (0.047, -0.0145), (0.0498, -0.012), (0.0498, -0.003),
                                     (0.0468, -0.0015), (0.0468, 0.0015), (0.0498, 0.003), (0.0498, 0.012),
                                     (0.047, 0.0145), (0.036, 0.0145)], segs=seg(36, 18), mat=brass, close=True),
                    R('Y', 90.0)),
           CK.xform(CK.disc('hub', 0.012, -0.0175, 0.0175, segs=seg(20, 10), mat=steel, edge=0.0015), R('Y', 90.0))]
    idl += spokes(6, 0.010, 0.0372, 0.0065, 0.0075)
    crew.template('idler', CK.join(idl, 'idler'), smooth_angle=30.0)
    # the road wheels: small brass rims on four spokes
    rol = CK.join([CK.xform(CK.lathe('rol', [(ROLLER_R - 0.004, -0.012), (ROLLER_R - 0.0015, -0.012), (ROLLER_R, -0.0105),
                                             (ROLLER_R, 0.0105), (ROLLER_R - 0.0015, 0.012), (ROLLER_R - 0.004, 0.012)],
                                     segs=seg(20, 10), mat=brass, close=True), R('Y', 90.0)),
                   CK.xform(CK.disc('hub', 0.0045, -0.0135, 0.0135, segs=seg(12, 6), mat=steel), R('Y', 90.0))]
                  + spokes(4, 0.003, ROLLER_R - 0.0035, 0.0035, 0.005), 'roller')
    crew.template('roller', rol, smooth_angle=30.0)
    side_plate = CK.rbox('side-plate', (-0.002, -0.072, TR_ZC - 0.025), (0.002, 0.072, TR_ZC + 0.025), r=0.0016, segs=seg(2, 1),
                         mat=brass)
    bolts = []
    for y in (-0.06, -0.03, 0.0, 0.03, 0.06):
        b = CK.disc('bolt', 0.0028, 0.0, 0.0018, segs=6, mat=steel)
        bolts.append(CK.xform(b, T(0.002, y, TR_ZC) @ R('Y', 90.0)))
    bar = CK.rbox('bar', (0.0015, -0.065, TR_ZC + 0.008), (0.0045, 0.065, TR_ZC + 0.018), r=0.001, segs=1, mat=brass)
    crew.template('side-plate', CK.join([side_plate, bar] + bolts, 'side-plate'), smooth_angle=30.0)
    for side, sx in (('L', 1.0), ('R', -1.0)):
        x = sx * TR_X
        mir = (lambda M: MIRROR_X @ M) if sx < 0 else (lambda M: M)
        crew.place('sprocket', 'sprocket.' + side, mir(T(TR_X, TR_D / 2, TR_ZC)), name='sprocket-' + side.lower())
        crew.place('idler', 'idler.' + side, mir(T(TR_X, -TR_D / 2, TR_ZC)), name='idler-' + side.lower())
        for k, y in enumerate(ROLLER_Y):
            crew.place('roller', 'roller.%s.%d' % (side, k + 1), mir(T(TR_X, y, ROLLER_Z)),
                       name='roller-%s-%d' % (side.lower(), k + 1))
        crew.place('side-plate', 'track.' + side, mir(T(TR_X + 0.0225, 0, 0)), name='plate-out-' + side.lower())
        crew.place('side-plate', 'track.' + side, mir(T(TR_X - 0.0225, 0, 0) @ MIRROR_X), name='plate-in-' + side.lower())
        for i in range(TR_N):
            (y, z), al = loop_point((i + 0.5) * TR_PITCH)
            crew.place('shoe', 'shoe.%s.%02d' % (side, i + 1), T(x, y, z) @ Matrix.Rotation(al, 4, 'X'),
                       name='shoe-%s-%02d' % (side.lower(), i + 1))

    # ------------------------------------------------------------------ the arm
    # the carriage: a brass clevis holding the boom's pin and the boom cylinder's pin, inside the slot
    car = [CK.extrude('cheek', outline_along([B0, CYL['boom'][0]], [0.012, 0.010], 6), 0.0182, 0.0212, mat=brass, axis='X'),
           CK.extrude('cheek', outline_along([B0, CYL['boom'][0]], [0.012, 0.010], 6), -0.0212, -0.0182, mat=brass,
                      axis='X'),
           CK.rbox('web', (-0.0212, -0.125, 0.195), (0.0212, -0.116, 0.236), r=0.002, segs=1, mat=brass),
           pin(crew, 'pin', B0, 0.0048, 0.0228), pin(crew, 'pin', CYL['boom'][0], 0.0042, 0.0228)]
    crew.part('carriage', CK.join(car, 'carriage'), 'boom.base', smooth_angle=30.0)
    # the boom: a bent box arm, painted, with brass bosses at its pins and two hoses along its back
    boom = CK.extrude('boom', outline_along([B0, KNEE, ELBOW], list(BOOM_HW), 8), -BOOM_T, BOOM_T, mat=paint, axis='X')
    CK.bevel(boom, 0.003, segments=2, angle=30.0)
    bparts = [boom, pin(crew, 'boss', B0, 0.013, BOOM_T + 0.0008, 'brass'),
              pin(crew, 'boss', ELBOW, 0.0115, BOOM_T + 0.0008, 'brass'), pin(crew, 'pinE', ELBOW, 0.005, 0.021)]
    # brackets for the cylinders' ends on the boom: two ears from each pin into the boom
    for at, anchor in ((CYL['boom'][1], (-0.1811, 0.35)), (CYL['stick'][0], KNEE)):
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
    crew.part('boom', CK.join(bparts, 'boom'), 'boom', smooth_angle=30.0)
    # the stick
    stick = CK.extrude('stick', outline_along([STICK_TOP, ELBOW, BUCKET], list(STICK_HW), 8), -STICK_T, STICK_T,
                       mat=paint, axis='X')
    CK.bevel(stick, 0.0025, segments=2, angle=30.0)
    sparts = [stick, pin(crew, 'boss', BUCKET, 0.0105, STICK_T + 0.0008, 'brass'),
              pin(crew, 'pinT', STICK_TOP, 0.0038, 0.0102), pin(crew, 'pinK', CYL['bucket'][0], 0.0036, 0.0102)]
    ear = outline_along([CYL['bucket'][0], (-0.3994, 0.5335)], [0.007, 0.009], 6)
    sparts.append(CK.extrude('ear', ear, 0.0062, 0.009, mat=paint, axis='X'))
    sparts.append(CK.extrude('ear', ear, -0.009, -0.0062, mat=paint, axis='X'))
    crew.part('stick', CK.join(sparts, 'stick'), 'stick', smooth_angle=30.0)
    # the bucket: two side plates, a curved back, five teeth, its pin ears and the ear its cylinder pulls
    py, pz = BUCKET
    curve = [(0.012, 0.006), (-0.012, 0.004), (-0.032, -0.012), (-0.042, -0.038), (-0.038, -0.062), (-0.022, -0.080),
             (0.002, -0.088), (0.026, -0.082)]
    ctrl = [(py + a * 1.35, pz + b * 1.35) for a, b in curve]
    # a smooth curve through the control points (Catmull-Rom), so the scoop reads round, not cut from card
    curve = []
    for i in range(len(ctrl) - 1):
        p0 = np.array(ctrl[max(i - 1, 0)])
        p1, p2 = np.array(ctrl[i]), np.array(ctrl[i + 1])
        p3 = np.array(ctrl[min(i + 2, len(ctrl) - 1)])
        for k in range(seg(5, 3)):
            u = k / seg(5, 3)
            curve.append(tuple(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u
                                      + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3)))
    curve.append(ctrl[-1])
    bw = 0.041
    side_poly = curve + [(py + 0.022, pz - 0.04)]
    bk = [CK.bevel(CK.extrude('bside', side_poly, bw - 0.003, bw, mat=steel, axis='X'), 0.0009, 1, 30.0),
          CK.bevel(CK.extrude('bside', side_poly, -bw, -bw + 0.003, mat=steel, axis='X'), 0.0009, 1, 30.0)]
    cv = list(curve)
    Vs, Fs = [], []
    for i, (yy, zz) in enumerate(cv):
        j0 = max(0, i - 1)
        j1 = min(len(cv) - 1, i + 1)
        d = np.array(cv[j1]) - np.array(cv[j0])
        d = d / np.linalg.norm(d)
        inn = np.array([d[1], -d[0]])       # toward the mouth (the inside)
        o = np.array([yy, zz])
        q = o + inn * 0.0026
        for x in (-bw + 0.001, bw - 0.001):
            Vs.append((x, o[0], o[1]))
        for x in (-bw + 0.001, bw - 0.001):
            Vs.append((x, q[0], q[1]))
    nc = len(cv)
    for i in range(nc - 1):
        a, b = 4 * i, 4 * (i + 1)
        Fs.append((a, a + 1, b + 1, b))             # outside
        Fs.append((a + 2, b + 2, b + 3, a + 3))     # inside
    Fs.append((0, 2, 3, 1))
    e = 4 * (nc - 1)
    Fs.append((e, e + 1, e + 3, e + 2))
    back = K.mesh_obj('bback', Vs, Fs, [steel])
    back.data.update()
    cpt = Vector((0.0, py - 0.013, pz - 0.06))
    pol = back.data.polygons[2]
    if Vector(pol.normal).dot(Vector(pol.center) - cpt) < 0:
        back.data.flip_normals()
    bk.append(back)
    lip = np.array(curve[-1])
    ldir = (np.array(curve[-1]) - np.array(curve[-2]))
    ldir = ldir / np.linalg.norm(ldir)
    lnrm = np.array([ldir[1], -ldir[0]])
    for x in np.linspace(-0.031, 0.031, 5):
        tip = lip + ldir * 0.017
        tri = [tuple(lip - lnrm * 0.0035), tuple(lip + lnrm * 0.0045), tuple(tip)]
        tooth = CK.extrude('tooth', tri, x - 0.0042, x + 0.0042, mat=steel, axis='X')
        CK.bevel(tooth, 0.0006, segments=1, angle=40.0)
        bk.append(tooth)
    for sg in (-1, 1):
        bk.append(CK.extrude('pear', outline_along([BUCKET, (py - 0.02, pz - 0.018)], [0.011, 0.01], 6),
                             sg * 0.0158 - 0.0014, sg * 0.0158 + 0.0014, mat=steel, axis='X'))
        bk.append(CK.extrude('lear', outline_along([CYL['bucket'][1], (py - 0.043, pz - 0.019)], [0.0065, 0.008], 6),
                             sg * 0.0062 - 0.0012, sg * 0.0062 + 0.0012, mat=steel, axis='X'))
    bk.append(pin(crew, 'pinB', BUCKET, 0.0045, 0.0185))
    bk.append(pin(crew, 'pinL', CYL['bucket'][1], 0.0032, 0.0085))
    crew.part('bucket', CK.join(bk, 'bucket'), 'bucket', smooth_angle=30.0)
    # the cylinders: a brass barrel from one pin toward the other, a steel rod back from the other
    for c, (p0, p1, rb, rr) in CYL.items():
        a, b = P3(p0), P3(p1)
        d = (b - a).length
        lb, lr = 0.58 * d, 0.60 * d
        barrel = CK.join([
            CK.lathe('tube', [(0.0, 0.006), (rb - 0.0008, 0.006), (rb, 0.0068), (rb, lb - 0.006), (rb + 0.0009, lb - 0.0055),
                              (rb + 0.0009, lb - 0.001), (rr + 0.0012, lb), (0.0, lb)], segs=seg(16, 8), mat=brass),
            CK.rbox('clevis', (-0.0045, -0.0055, -0.002), (0.0045, 0.0055, 0.0075), r=0.0015, segs=1, mat=brass),
            CK.xform(CK.disc('eye', 0.0045, -0.0045, 0.0045, segs=seg(12, 8), mat=steel), R('Y', 90.0))], 'barrel')
        rod = CK.join([
            CK.lathe('rod', [(0.0, 0.004), (rr, 0.004), (rr, lr), (0.0, lr)], segs=seg(12, 8), mat=steel),
            CK.xform(CK.disc('eye', 0.0045, -0.004, 0.004, segs=seg(12, 8), mat=steel), R('Y', 90.0)),
            CK.rbox('end', (-0.0035, -0.0035, -0.001), (0.0035, 0.0035, 0.0055), r=0.0012, segs=1, mat=steel)], 'rod')
        # the parts are built up +Z from their own pin with their pin axis along X: place them on the line
        up = (b - a).normalized()
        Mb = CP.mat_from_frame(a, (1.0, 0.0, 0.0), np.cross(up, (1.0, 0.0, 0.0)), up)
        Mr = CP.mat_from_frame(b, (1.0, 0.0, 0.0), np.cross(-up, (1.0, 0.0, 0.0)), -up)
        crew.template('cyl-%s-barrel' % c, barrel, smooth_angle=30.0)
        crew.template('cyl-%s-rod' % c, rod, smooth_angle=30.0)
        crew.place('cyl-%s-barrel' % c, 'cyl.%s.barrel' % c, Mb)
        crew.place('cyl-%s-rod' % c, 'cyl.%s.rod' % c, Mr)

    # ------------------------------------------------------------------ markers, collision, rig data
    top = float(skin.wrk[:, 2].max())
    crew.marker('carry-spot', 'cowl', (0.0, COWL_C[1], top), 'where a carried thing sits, on the top socket',
                out=(0.0, 0.0, 1.0))
    crew.marker('chirp', 'cowl', (0.0, -0.181, 0.32), 'where its voice comes from: the slot above the boom')
    crew.marker('bucket-tip', 'bucket', (0.0, py + 0.045, pz - 0.12), 'the teeth: where the bucket bites the ground')
    crew.marker('scoop', 'bucket', (0.0, py - 0.016, pz - 0.068), 'inside the bucket: where a scoop of earth sits',
                out=(0.0, 1.0, 0.0))
    crew.collision((-0.14, -0.22, 0.0), (0.14, 0.2, 0.42))
    mounts = CP.fold_mounts(crew, skin, 'cowl')
    crew.data.update({
        'note': ('Look C body 2, the mini digger (digs), burnt orange. Built on the shared Gearling parts '
                 '(tools/art/gearling-crew/crew_parts.py): the cover is the 20 cm block\'s own skin warped; '
                 'its front slot is the front face\'s seam opened.'),
        'eyes': eyes,
        'clasp': clasp,
        'fold': {'mounts': mounts,
                 'block_box_m': {'note': 'the folded block as drawn: the cube to its caps, the eyes proud of the front',
                                 'min': [-0.1, 0.0, -0.1], 'max': [0.1, 0.2, 0.114]},
                 'sockets': {'top': [0.0, 0.2, 0.0], 'bottom': [0.0, 0.0, 0.0]}},
        'track': {'shoes': TR_N, 'pitch_m': round(TR_PITCH, 6), 'loop_m': round(TR_LOOP, 6), 'radius_m': TR_R,
                  'centres_m': round(TR_D, 6), 'axle_y_m': TR_ZC, 'x_m': TR_X, 'roller_radius_m': round(ROLLER_R, 6),
                  'sprocket_turns_a_loop': TR_K, 'roller_turns_a_loop': 8,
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
                             pictures='--no-pictures' not in flags, bake='--flat' not in flags)
    print('finish:', 'ok' if res['ok'] else 'FAILED', res['glb'])
    if not res['ok']:
        raise SystemExit(1)


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
