"""Build gearling.09, the tandem-rotor flyer, with the shared Gearling crew kit.

  blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 \
    --python flyer.py -- --preview --work WORK_DIR
  blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 \
    --python flyer.py -- --out ENGINE_DIR --raw RAW_DIR --work WORK_DIR [--lite]
"""
import argparse
import json
import math
import os
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bmesh
import numpy as np
from mathutils import Vector

import crew_kit as CK
from crew_kit import MIRROR_X, R, T
import crew_parts as CP
import propkit as K

SLUG = 'flyer'
GID = 'gearling.09'
REFERENCE = '/Users/tony.guillaro/ai-runs/aetherwild-demo/look/gearlings-v2/work/C/C-pair-5-1.jpg'
ROTOR_RADIUS = 0.154
BODY_Z = 0.14
COWL_TOP = 0.400
FOLD_SCALE = {'mast.front': 0.025, 'mast.rear': 0.025, 'skid.L': 0.055, 'skid.R': 0.055, 'chassis': 0.08}
FOLD_TARGET = {
    'mast.front': (0.0, -0.035, 0.105),
    'mast.rear': (0.0, 0.035, 0.105),
    'skid.L': (0.045, 0.0, 0.055),
    'skid.R': (-0.045, 0.0, 0.055),
    'chassis': (0.0, 0.0, 0.105),
}
FOLD_TURN = {'mast.front': 70.0, 'mast.rear': -70.0, 'skid.L': -12.0, 'skid.R': 12.0, 'chassis': 0.0}
ROTOR = {
    'front': {'base': (0.0, -0.145, 0.335), 'hub': (0.0, -0.225, 0.535), 'direction': 1, 'phase': 12.0},
    'rear': {'base': (0.0, 0.145, 0.330), 'hub': (0.0, 0.225, 0.535), 'direction': -1, 'phase': -12.0},
}
CLIPS = {
    'idle': {'length': 3.2, 'loop': True, 'motion': 'slow opposing rotor rock; planted skids'},
    'drive': {'length': 1.2, 'loop': True, 'ground_speed_mps': 0.45, 'rotor_rps': 7.5,
              'skid_clearance_m': 0.028},
    'turn.left': {'length': 1.6, 'loop': True, 'ground_speed_mps': 0.25, 'front_turns': 12, 'rear_turns': 8,
                  'skid_clearance_m': 0.03},
    'turn.right': {'length': 1.6, 'loop': True, 'ground_speed_mps': 0.25, 'front_turns': 8, 'rear_turns': 12,
                   'skid_clearance_m': 0.03},
    'follow': {'length': 1.6, 'loop': True, 'ground_speed_mps': 0.65, 'rotor_rps': 7.5,
               'skid_clearance_m': 0.03},
    'hold': {'length': 1.0, 'loop': True, 'perfectly_still': True},
    'fold': {'length': 3.2, 'loop': False, 'starts_in': 'working', 'ends_in': 'block'},
    'unfold': {'length': 3.2, 'loop': False, 'starts_in': 'block', 'ends_in': 'working', 'exact_rest': True},
    'clasp': {'length': 0.9, 'loop': False, 'starts_in': 'block', 'ends_in': 'block', 'only_motion': 'hooks',
              'ends_with_hooks': 'open'},
    'unclasp': {'length': 0.9, 'loop': False, 'starts_in': 'block', 'ends_in': 'block', 'only_motion': 'hooks',
                'ends_with_hooks': 'closed'},
    'lap': {'length': 1.6, 'loop': True, 'in_place': True, 'rotor_rps': 9.375, 'skid_clearance_m': 0.032},
    'happy': {'length': 2.4, 'loop': True, 'rotor_rps': 5.0},
    'fly': {'length': 4.0, 'loop': False, 'starts_in': 'working', 'ends_in': 'working', 'root_motion': False,
            'max_body_lift_m': 0.16, 'touchdown': 'smootherstep to planted skids'},
    'blink': {'length': 0.4, 'loop': False, 'starts_in': 'working', 'ends_in': 'working'},
}


def q(axis, deg):
    a = math.radians(deg) / 2
    n = math.sqrt(sum(v * v for v in axis))
    s = math.sin(a) / n
    return [axis[0] * s, axis[1] * s, axis[2] * s, math.cos(a)]


def q_blend(a, b, t):
    if sum(x * y for x, y in zip(a, b)) < 0:
        b = [-x for x in b]
    v = [x + (y - x) * t for x, y in zip(a, b)]
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


def mix(a, b, t):
    return [x + (y - x) * t for x, y in zip(a, b)]


def recalc(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    return ob


def lerp_pt(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def ball(name, radius, mat, segs=16):
    profile = []
    rings = max(6, segs // 2)
    for i in range(rings + 1):
        th = math.pi * i / rings
        profile.append((0.0 if i in (0, rings) else radius * math.sin(th), -radius * math.cos(th)))
    return CK.lathe(name, profile, segs=segs, mat=mat)


class Teardrop(CP.Loaf):
    def __call__(self, q):
        p = super().__call__(q)
        taper = 1.0 - 0.22 * np.clip(p[..., 1] / self.h[1], -1.0, 1.0)
        p[..., 0] *= taper
        return p


def blade(crew):
    stations = [
        (0.024, 0.009, 24.0, 0.0013),
        (0.040, 0.017, 22.0, 0.0012),
        (0.075, 0.023, 19.0, 0.0011),
        (0.115, 0.021, 15.0, 0.0010),
        (0.140, 0.014, 12.0, 0.0009),
        (0.150, 0.009, 11.0, 0.0008),
        (ROTOR_RADIUS, 0.0025, 10.0, 0.0007),
    ]
    verts, faces = [], []
    for y, chord, pitch, thick in stations:
        for xf, zf in ((-1.0, 0.15), (-0.72, 1.0), (0.65, 0.72), (1.0, 0.0), (0.65, -0.72), (-0.72, -1.0)):
            x = chord * xf
            camber = 0.0012 * (1.0 - xf * xf)
            z = x * math.tan(math.radians(pitch)) + camber + thick * zf
            verts.append((x, y, z))
    n = 6
    for i in range(len(stations) - 1):
        for j in range(n):
            faces.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    faces.append(tuple(range(n - 1, -1, -1)))
    faces.append(tuple((len(stations) - 1) * n + j for j in range(n)))
    ob = K.mesh_obj('pitched-brass-blade', verts, faces, [crew.mat('brass')])
    recalc(ob)
    clamp = CK.rbox('blade-root-clamp', (-0.011, 0.019, -0.006), (0.011, 0.043, 0.006), r=0.002,
                    segs=crew.seg(2, 1), mat=crew.mat('steel'))
    rivets = []
    for x in (-0.005, 0.005):
        rv = CK.dome('blade-root-rivet', 0.0023, 0.0015, segs=crew.seg(8, 5), rings=1, mat=crew.mat('brass'))
        CK.xform(rv, T(x, 0.031, 0.006))
        rivets.append(rv)
    return CK.join([ob, clamp] + rivets, 'rotor-blade')


def make_skid(crew):
    brass, steel, rubber = crew.mat('brass'), crew.mat('steel'), crew.mat('rubber')
    parts = []
    rail = [(0.033, -0.275, -0.123), (0.033, -0.250, -0.152), (0.033, -0.210, -0.161),
            (0.033, -0.160, -0.161), (0.033, 0.160, -0.161), (0.033, 0.210, -0.161),
            (0.033, 0.250, -0.152), (0.033, 0.275, -0.123)]
    parts.append(CK.sweep('skid-runner', rail, 0.007, segs=crew.seg(12, 8), mat=brass))
    parts.append(CK.rbox('skid-rubber-shoe', (0.021, -0.185, -0.170), (0.045, 0.185, -0.159), r=0.0025,
                         segs=crew.seg(2, 1), mat=rubber))
    for y in (-0.09, 0.09):
        low = (0.033, y * 1.42, -0.135)
        parts.append(CK.sweep('skid-main-strut', [(0.0, y, 0.0), low], 0.0052, segs=crew.seg(12, 8), mat=steel))
        p0 = lerp_pt((0.0, y, 0.0), low, 0.22)
        p1 = lerp_pt((0.0, y, 0.0), low, 0.76)
        spring = CK.helix_pts(0.0105, 0.0, (Vector(p1) - Vector(p0)).length, 6.0,
                              per_turn=crew.seg(14, 8))
        spring = CK.sweep('skid-coil-spring', spring, 0.00165, segs=crew.seg(7, 5), mat=brass)
        CK.xform(spring, CK.along(p0, p1))
        parts.append(spring)
        for p in ((0.0, y, 0.0), low):
            knuckle = CK.disc('skid-pivot', 0.010, -0.007, 0.007, segs=crew.seg(16, 10), mat=brass, edge=0.0015)
            CK.xform(knuckle, T(p) @ R('Y', 90.0))
            parts.append(knuckle)
    for y, y2 in ((-0.09, 0.055), (0.09, -0.055)):
        parts.append(CK.sweep('skid-diagonal-brace', [(-0.014, y, -0.006), (0.033, y2, -0.145)], 0.0034,
                              segs=crew.seg(9, 6), mat=brass))
    return CK.join(parts, 'landing-skid')


def add_rotor(crew, side):
    spec = ROTOR[side]
    p0, hub = Vector(spec['base']), Vector(spec['hub'])
    mast_name, rotor_name = 'mast.' + side, 'rotor.' + side
    crew.joint(mast_name, 'body', p0, extras={'what': side + ' folding rotor mast', 'fold_axis': 'X'})
    crew.joint(rotor_name, mast_name, hub, extras={'what': side + ' four-blade rotor', 'axis': [0, 1, 0],
                                                    'direction': spec['direction'], 'blades': 4})
    brass, steel, paint = crew.mat('brass'), crew.mat('steel'), crew.mat('paint')
    shaft_end = hub + Vector((0, 0, -0.015))
    parts = [CK.sweep('rotor-mast', [p0, shaft_end], 0.0075, segs=crew.seg(16, 10), mat=brass)]
    sleeve_end = lerp_pt(p0, shaft_end, 0.46)
    parts.append(CK.sweep('painted-mast-sleeve', [p0, sleeve_end], 0.019, segs=crew.seg(24, 14), mat=paint))
    for t in (0.03, 0.44, 0.49):
        p = lerp_pt(p0, shaft_end, t)
        collar = CK.ring('mast-collar', 0.008, 0.021 if t < 0.45 else 0.013, -0.004, 0.004,
                         segs=crew.seg(24, 14), mat=brass, edge=0.001)
        tangent = (shaft_end - p0).normalized()
        CK.xform(collar, CK.along(p, Vector(p) + tangent))
        parts.append(collar)
    parts.append(CK.xform(ball('mast-foot', 0.023, brass, crew.seg(20, 12)), T(p0)))
    brace0 = p0 + Vector((0, 0.026 if side == 'front' else -0.026, -0.035))
    brace1 = lerp_pt(p0, shaft_end, 0.38)
    parts.append(CK.sweep('mast-support', [brace0, brace1], 0.005, segs=crew.seg(10, 7), mat=steel))
    bearing = CK.ring('fixed-bearing', 0.007, 0.024, -0.029, -0.012, segs=crew.seg(28, 16), mat=steel, edge=0.002)
    CK.xform(bearing, T(hub))
    parts.append(bearing)
    oil = CK.ring('bearing-brass-lip', 0.009, 0.026, -0.015, -0.011, segs=crew.seg(28, 16), mat=brass, edge=0.001)
    CK.xform(oil, T(hub))
    parts.append(oil)
    crew.part('mast-' + side, CK.join(parts, 'mast-' + side), mast_name)

    if 'rotor-hub' not in crew.templates:
        rotor_parts = [CK.disc('rotor-hub', 0.021, -0.009, 0.009, segs=crew.seg(32, 18), mat=brass, edge=0.0025),
                       CK.disc('rotor-axle', 0.006, -0.026, 0.014, segs=crew.seg(18, 10), mat=steel, edge=0.001),
                       CK.xform(CK.dome('rotor-hubcap', 0.015, 0.010, segs=crew.seg(24, 12),
                                        rings=crew.seg(4, 2), mat=brass), T(0, 0, 0.009))]
        crew.template('rotor-hub', CK.join(rotor_parts, 'rotor-hub'), importance=1.4)
        crew.template('rotor-blade', blade(crew), importance=1.4)
    crew.place('rotor-hub', rotor_name, T(hub), name='rotor-hub-' + side)
    for i in range(4):
        a = spec['phase'] + i * 90.0
        crew.place('rotor-blade', rotor_name, T(hub) @ R('Z', a), name='blade-%s-%d' % (side, i + 1))


def folded_part_poses(crew):
    out = {}
    body = crew.joints['body'].pos
    for name, target in FOLD_TARGET.items():
        j = crew.joints[name]
        assert j.parent == 'body'
        local = Vector(target) - body
        axis = (0, 0, 1) if name.startswith('skid.') else (1, 0, 0)
        out[name] = {'translation': CK.gltf_vec(local), 'rotation': q(axis, FOLD_TURN[name]),
                     'scale': [FOLD_SCALE[name]] * 3}
    return out


def block_pose(crew):
    pose = {name: dict(p) for name, p in crew.data['fold']['parts'].items()}
    for name, p in crew.data['fold']['mounts'].items():
        pose[name] = dict(p)
    pose[SLUG + '-shell'] = {'weights': [1.0]}
    return pose


def check_poses(crew):
    body = 'body'
    motion = {
        body: {'translation': [0.0, BODY_Z + 0.03, 0.0], 'rotation': q((1, 0, 0), 3.0)},
        'rotor.front': {'rotation': q((0, 1, 0), 90.0)},
        'rotor.rear': {'rotation': q((0, 1, 0), -90.0)},
        'eye.L': {'rotation': q((0, 1, 0), 18.0)},
        'eyelid.L': {'rotation': q(crew.data['eyes']['L']['lid_axis'], 24.0)},
        'eyelid.low.L': {'rotation': q(crew.data['eyes']['L']['lid_axis'], -16.0)},
    }
    middle = {SLUG + '-shell': {'weights': [0.55]}}
    for name, target in crew.data['fold']['parts'].items():
        rest_t = crew.rest_local(name)
        middle[name] = {'translation': mix(rest_t, target['translation'], 0.55),
                        'rotation': q_blend([0, 0, 0, 1], target['rotation'], 0.55),
                        'scale': mix([1, 1, 1], target['scale'], 0.55)}
    for name, target in crew.data['fold']['mounts'].items():
        middle[name] = {'translation': mix(crew.rest_local(name), target['translation'], 0.55),
                        'rotation': q_blend([0, 0, 0, 1], target['rotation'], 0.55)}
    return ((motion, 0.0), (middle, 0.0), (block_pose(crew), 1.0))


def build(lite=False, tex=None):
    crew = CK.Crew(SLUG, GID, skill='fly', colour='rose pink', paint_rgb=(0.64, 0.29, 0.35),
                   eye_rgb=(0.48, 0.245, 0.075), lite=lite, seed=9, tex=tex, lid='paint')
    crew.extras = {'body_number': 9, 'mechanism': 'tandem counter-rotating clockwork rotors',
                   'rotor_strobe': 'Clips sample fast rotor turns at 30 fps; the game should limit or smooth visual rotation.'}
    crew.joint('body', None, (0, 0, BODY_Z), extras={'what': 'body lift, lean and bank; engine root stays fixed'})
    crew.joint('cowl', 'body', (0, 0, 0.285), extras={'what': 'painted cowl and block shell'})
    crew.joint('chassis', 'body', (0, 0, 0.18), extras={'what': 'under-cowl clockwork chassis'})
    for side, x in (('L', 0.075), ('R', -0.075)):
        crew.joint('skid.' + side, 'body', (x, 0, 0.17), extras={'what': 'sprung landing skid ' + side})

    warp = Teardrop(c=(0.0, 0.0, 0.285), h=(0.110, 0.200, 0.100), r_side=0.075, r_top=0.085,
                    r_bottom=0.050, dome=0.015, spread=0.0, z_shift=0.0)
    skin = CP.Skin(crew, warp, cap_hide=((0.0, 0.025, 0.285), 0.17)).build()
    cap_block = CK.get_attr(crew.templates['caps'].obj.data, 'block')
    cap_block[:, 0] = np.clip(cap_block[:, 0], -0.1, 0.1)
    cap_block[:, 1] = np.clip(cap_block[:, 1], -0.1, 0.1)
    cap_block[:, 2] = np.clip(cap_block[:, 2], 0.0, 0.2)
    CK.set_attr(crew.templates['caps'].obj.data, 'block', 'FLOAT_VECTOR', cap_block)
    eyes = CP.add_eyes(crew, skin, 'cowl')
    clasp = CP.add_clasps(crew, skin, 'cowl')

    gun, brass, steel = crew.mat('gunmetal'), crew.mat('brass'), crew.mat('steel')
    chassis = [CK.rbox('keel', (-0.066, -0.137, 0.143), (0.066, 0.137, 0.198), r=0.009,
                       segs=crew.seg(3, 2), mat=gun),
               CK.sweep('drive-shaft', [(0, -0.155, 0.158), (0, 0.155, 0.158)], 0.009,
                        segs=crew.seg(16, 10), mat=steel)]
    for y in (-0.075, 0.070):
        for x in (-0.078, 0.078):
            outline = CK.gear_outline(18, 0.026, 0.033, phase=math.pi / 18)
            gear = CK.extrude('clockwork-gear', outline, -0.006, 0.006, mat=brass)
            hub = CK.disc('gear-hub', 0.011, -0.009, 0.009, segs=crew.seg(20, 12), mat=steel, edge=0.0015)
            ob = CK.join([gear, hub], 'gear')
            CK.xform(ob, T(x, y, 0.158) @ R('Y', 90.0))
            chassis.append(ob)
    for x in (-0.072, 0.072):
        chassis.append(CK.sweep('chassis-side-rail', [(x, -0.13, 0.164), (x, 0.13, 0.164)], 0.005,
                                segs=crew.seg(10, 7), mat=brass))
    crew.part('clockwork-chassis', CK.join(chassis, 'clockwork-chassis'), 'chassis')

    crew.template('landing-skid', make_skid(crew), importance=1.4)
    crew.place('landing-skid', 'skid.L', T(0.075, 0, 0.17), name='landing-skid-l')
    crew.place('landing-skid', 'skid.R', T(-0.075, 0, 0.17) @ MIRROR_X, name='landing-skid-r')
    add_rotor(crew, 'front')
    add_rotor(crew, 'rear')

    crew.marker('carry-spot', 'cowl', (0, 0, 0.404), 'top socket carry point, clear of both rotor masts', out=(0, 0, 1))
    crew.marker('chirp', 'cowl', (0, -0.211, 0.30), 'voice point on the nose, with no mouth geometry', out=(0, -1, 0.1))
    crew.collision((-0.160, -0.382, 0.0), (0.160, 0.382, 0.557))
    fold = {'mounts': CP.fold_mounts(crew, skin, parent='cowl'), 'block_edge_m': 0.2,
            'note': 'Mounts follow the block weight. Masts, rotors, chassis and skids retract and shrink inside it.',
            'recess_m': {'eyes': 0.011, 'eye_rims': 0.006, 'clasps': 0.005},
            'recess_note': ('Only in the folded block: fittings move inward so every eye, lid and clasp stays inside '
                            'the 20 cm envelope. Working bodies are unchanged.')}
    crew.data.update({'note': 'Look C body 9: a rose-pink teardrop cowl on two sprung skids, with tandem clockwork rotors.',
                      'eyes': eyes, 'clasp': clasp, 'clips': CLIPS,
                      'look': {'reference': 'reference.png', 'game_camera': None, 'source_pair': REFERENCE},
                      'cowl': {'top_m': COWL_TOP, 'source': 'Look C', 'shape': 'slim rear-tapered teardrop'},
                      'rotors': {
                          'axis': [0, 1, 0], 'axis_space': 'local glTF +Y (Blender +Z)', 'blades_each': 4,
                          'radius_m': ROTOR_RADIUS, 'diameter_m': 2 * ROTOR_RADIUS, 'layout': 'tandem front/rear',
                          'front': {'joint': 'rotor.front', 'mast': 'mast.front', 'direction': 1,
                                    'hub_rest_gltf': CK.gltf_vec(ROTOR['front']['hub'])},
                          'rear': {'joint': 'rotor.rear', 'mast': 'mast.rear', 'direction': -1,
                                   'hub_rest_gltf': CK.gltf_vec(ROTOR['rear']['hub'])},
                          'strobe_note': ('Fast rotor clips are sampled at no more than 112.5 degrees per frame at 30 fps. '
                                          'Sampling aliases high rpm; the game should use continuous angular speed, cap '
                                          'visual rpm, or add a blur/disc treatment rather than interpreting sampled poses '
                                          'as a physical strobe. Front and rear signs are opposite.')},
                      'landing_skids': {'joints': ['skid.L', 'skid.R'], 'count': 2,
                                        'rest_floor_z_m': 0.0, 'shoe': 'rubber', 'sprung_struts_each': 2},
                      'fold': fold})
    crew.data['fold']['parts'] = folded_part_poses(crew)
    painted = np.concatenate([K.coords(t.obj) for t in crew.templates.values()
                              if t.shell and t.name in ('skin', 'fitting-flanges')])
    cowl_lo, cowl_hi = painted.min(axis=0), painted.max(axis=0)
    crew.cowl_bounds = {'lo': [round(float(v), 6) for v in cowl_lo],
                                                    'hi': [round(float(v), 6) for v in cowl_hi]}
    return crew


def save_reference(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    subprocess.run(['/usr/bin/sips', '-s', 'format', 'png', REFERENCE, '--out', path],
                   check=True, capture_output=True, text=True)


def render_previews(crew, work, prefix):
    os.makedirs(work, exist_ok=True)
    paths = crew.preview(os.path.join(work, prefix + '-{view}.png'), views=('hero', 'front', 'side', 'back', 'face'),
                         size=(960, 720), samples=24)
    paths += crew.preview(os.path.join(work, prefix + '-block.png'), views=('hero',), size=(960, 720), samples=24,
                          pose=block_pose(crew), block=1.0)
    save_reference(os.path.join(work, 'reference-pair.png'))
    report = crew.report()
    report['cowl'] = crew.data['cowl']
    report['previews'] = paths
    with open(os.path.join(work, prefix + '-geometry.json'), 'w') as f:
        json.dump(report, f, indent=2)
        f.write('\n')
    print(json.dumps(report, indent=2))


def write_size(crew, res, out_dir):
    numbers = res['numbers']
    size = numbers['bounds']
    lo, hi = size['rest_lo'], size['rest_hi']
    dims = numbers['counts']['triangles']
    cowl = crew.cowl_bounds
    data = {
        'id': 'gearling.09',
        'what': 'Flyer: a rose-pink teardrop cowl on two sprung landing skids with tandem four-blade clockwork rotors',
        'size_m': {'width': round(hi[0] - lo[0], 6), 'height': round(hi[1] - lo[1], 6),
                   'depth': round(hi[2] - lo[2], 6)},
        'units_per_metre': 1,
        'tolerance': {'relative': 0.01, 'absolute_m': 0.002},
        'pivot': 'floor',
        'pivot_note': ('The root is at the skid-floor centre, between the left/right skids and at the cowl midpoint. '
                       'The rotor footprint extends farther fore and aft than the cowl; carry-spot is the clear top socket.'),
        'sources': [
            {'kind': 'game-scale', 'covers': ['width', 'height', 'depth'],
             'what': 'Overall rest bounds read back from the finished full mesh, including both rotor sweeps and skids',
             'source': 'engine-tests/gearlings/models/flyer/rig-map.json and flyer.finish.json'},
            {'kind': 'game-scale', 'covers': ['height'],
             'what': 'The painted cowl top is 0.400 m (within the required 2 mm); rotors deliberately stand above it',
             'source': REFERENCE},
            {'kind': 'choice', 'covers': ['width', 'depth'],
             'what': '0.308 m rotor diameter; hubs on the centreline 0.450 m apart in depth; 0.550 m skid runners; '
                     'overall rotor-inclusive footprint measured above',
             'why': 'Look C fixes the tandem silhouette and 40 cm cowl but gives no rotor or skid dimensions. These '
                    'choices leave a clear centre socket, visible tandem disks and a stable two-skid stance.'},
        ],
        'derivation': ('Overall size_m is max-min of the finished rest mesh. Cowl painted-skin Blender bounds are '
                       + json.dumps(cowl) + '; its designed top is 0.400 m. Rotor diameter is a 0.154 m radius choice; '
                       'overall height and width/depth footprint include both rotors and are measured, not Look C dimensions.'),
        'reference': {'height_m': 1.25, 'what': 'Skywright, 1.25 m'},
        'parts_m': {'cowl_top': COWL_TOP, 'rotor_diameter_each': 2 * ROTOR_RADIUS,
                    'rotor_hub_depth_separation': 0.45, 'skid_runner_length': 0.55,
                    'rotor_inclusive_bounds_gltf': {'lo': lo, 'hi': hi}},
        'triangles': dims,
    }
    path = os.path.join(out_dir, 'flyer.size.json')
    with open(path, 'w') as f:
        json.dump(data, f, indent=2)
        f.write('\n')


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument('--out')
    parser.add_argument('--raw')
    parser.add_argument('--work', required=True)
    parser.add_argument('--lite', action='store_true')
    parser.add_argument('--preview', action='store_true')
    parser.add_argument('--preview-prefix', default='review-01')
    parser.add_argument('--tex', type=int)
    parser.add_argument('--margin', type=int)
    parser.add_argument('--finish-pictures', action='store_true')
    args = parser.parse_args(argv)
    crew = build(lite=args.lite, tex=args.tex)
    print('flyer:', json.dumps(crew.report()))
    if args.preview:
        render_previews(crew, args.work, args.preview_prefix)
        return
    if not args.out or not args.raw:
        parser.error('--out and --raw are required unless --preview is used')
    if args.lite:
        with open(os.path.join(args.out, 'rig-map.json')) as f:
            crew.data['fold'] = json.load(f)['fold']
    os.makedirs(args.work, exist_ok=True)
    import crew_finish
    res = crew_finish.finish(crew, args.out, check_poses=check_poses(crew), normal=False, raw_dir=args.raw,
                             pictures=args.finish_pictures, look=False, margin_px=args.margin)
    result = {'ok': res['ok'], 'glb': res['glb'], 'report': res['report'], 'errors': res['errors'],
              'warns': res['warns'], 'seconds': res['seconds'], 'counts': res['numbers']['counts'],
              'bounds': res['numbers']['bounds']}
    stem = 'lite' if args.lite else 'full'
    with open(os.path.join(args.work, stem + '-finish-result.json'), 'w') as f:
        json.dump(result, f, indent=2)
        f.write('\n')
    if not args.lite:
        write_size(crew, res, args.out)
        save_reference(os.path.join(args.out, 'reference.png'))
    print('finish:', json.dumps(result))
    if not res['ok']:
        raise SystemExit(1)


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
