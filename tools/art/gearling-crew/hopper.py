"""Build gearling.05 hopper, its Look C previews and its full/lite plain GLBs.

  blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 \
      --python tools/art/gearling-crew/hopper.py -- --preview --work WORK_DIR
  blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 \
      --python tools/art/gearling-crew/hopper.py -- --finish --work WORK_DIR [--lite]
"""
import argparse
import json
import math
import os
import shutil
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import numpy as np
from mathutils import Matrix, Vector

import crew_kit as CK
from crew_kit import R, T
import crew_parts as CP
import propkit as K

SLUG = 'hopper'
GID = 'gearling.05'
BODY_Z = 0.250
COWL_Z = 0.325
BLOCK_CENTRE = Vector((0.0, 0.0, 0.1))
REFERENCE = '/Users/tony.guillaro/ai-runs/aetherwild-demo/look/gearlings-v2/work/C/C-pair-3b-1.jpg'
DEFAULT_WORK = '/Users/tony.guillaro/ai-runs/aetherwild-demo/look/gearlings-3d/work/models-c/hopper'
DEFAULT_RAW = '/Users/tony.guillaro/Code/nerdy-games/aetherwild/art/3d/gearlings/hopper'
DEFAULT_MODELS = os.path.normpath(os.path.join(HERE, '..', '..', '..', 'engine-tests', 'gearlings', 'models', 'hopper'))

CLIPS = {
    'idle': {'length': 2.4, 'loop': True, 'starts_in': 'working', 'ends_in': 'working', 'ground_speed_mps': 0.0},
    'drive': {'length': 1.2, 'loop': True, 'starts_in': 'working', 'ends_in': 'working', 'ground_speed_mps': 0.16},
    'turn.left': {'length': 1.2, 'loop': True, 'starts_in': 'working', 'ends_in': 'working', 'ground_speed_mps': 0.0},
    'turn.right': {'length': 1.2, 'loop': True, 'starts_in': 'working', 'ends_in': 'working', 'ground_speed_mps': 0.0},
    'follow': {'length': 1.6, 'loop': True, 'starts_in': 'working', 'ends_in': 'working', 'ground_speed_mps': 0.10},
    'hold': {'length': 0.5, 'loop': True, 'starts_in': 'working', 'ends_in': 'working', 'ground_speed_mps': 0.0},
    'fold': {'length': 2.4, 'loop': False, 'starts_in': 'working', 'ends_in': 'block'},
    'unfold': {'length': 2.4, 'loop': False, 'starts_in': 'block', 'ends_in': 'working'},
    'clasp': {'length': 0.8, 'loop': False, 'starts_in': 'block', 'ends_in': 'block'},
    'unclasp': {'length': 0.8, 'loop': False, 'starts_in': 'block', 'ends_in': 'block'},
    'lap': {'length': 0.8, 'loop': True, 'starts_in': 'working', 'ends_in': 'working', 'ground_speed_mps': 0.24},
    'happy': {'length': 1.2, 'loop': True, 'starts_in': 'working', 'ends_in': 'working', 'ground_speed_mps': 0.0},
    'jump': {'length': 1.6, 'loop': False, 'starts_in': 'working', 'ends_in': 'working', 'ground_speed_mps': 0.0},
    'blink': {'length': 0.3, 'loop': False, 'starts_in': 'working', 'ends_in': 'working'},
}

LEG_SIGNS = {'fl': (1, -1), 'fr': (-1, -1), 'bl': (1, 1), 'br': (-1, 1)}


def q_gltf(axis, deg):
    a = math.radians(deg) * 0.5
    n = math.sqrt(sum(float(v) * float(v) for v in axis))
    s = math.sin(a) / n
    return [float(axis[0]) * s, float(axis[1]) * s, float(axis[2]) * s, math.cos(a)]


def leg_points(name):
    sx, sy = LEG_SIGNS[name]
    h = Vector((sx * 0.088, sy * 0.065, 0.250))
    k = Vector((sx * 0.180, sy * 0.145, 0.170))
    a = Vector((sx * 0.240, sy * 0.195, 0.018))
    radial = Vector((k.x - h.x, k.y - h.y, 0.0)).normalized()
    tangent = Vector((-radial.y, radial.x, 0.0)).normalized()
    top = k + radial * 0.025
    lower = k.lerp(a, 0.72)
    bottom = Vector((top.x, top.y, lower.z))
    return {'name': name, 'sx': sx, 'sy': sy, 'H': h, 'K': k, 'A': a,
            'radial': radial, 'tangent': tangent, 'top': top, 'lower': lower, 'bottom': bottom,
            'spring_length': top.z - bottom.z}


def rod(name, p0, p1, radius, mat, segs=20, edge=0.0):
    p0, p1 = Vector(p0), Vector(p1)
    ob = CK.disc(name, radius, 0.0, (p1 - p0).length, segs=segs, mat=mat, edge=edge)
    return CK.xform(ob, CK.along(p0, p1))


def beam(name, p0, p1, width, depth, mat, edge=0.002, segs=2):
    p0, p1 = Vector(p0), Vector(p1)
    ob = CK.rbox(name, (-width / 2, -depth / 2, 0.0), (width / 2, depth / 2, (p1 - p0).length),
                 r=edge, segs=segs, mat=mat)
    return CK.xform(ob, CK.along(p0, p1))


def pin(name, centre, tangent, radius, half_length, mat, segs=24, edge=0.001):
    c, t = Vector(centre), Vector(tangent)
    return rod(name, c - t * half_length, c + t * half_length, radius, mat, segs, edge)


def coil_uv(ob, rings, segs):
    uv = ob.data.uv_layers.new(name=CK.UV)
    for poly in ob.data.polygons:
        ids = list(poly.vertices)
        if len(ids) == 4:
            for li in poly.loop_indices:
                vi = ob.data.loops[li].vertex_index
                ring, side = divmod(vi, segs)
                seam = side == 0 and any(v // segs == ring and v % segs == segs - 1 for v in ids)
                uv.data[li].uv = (0.1 + 0.8 * ring / (rings - 1),
                                  0.05 + 0.9 * (1.0 if seam else side / segs))
        else:
            start = sum(ids) / len(ids) < (rings - 1) * segs / 2
            for li in poly.loop_indices:
                side = ob.data.loops[li].vertex_index % segs
                angle = -2 * math.pi * side / segs if start else 2 * math.pi * side / segs
                uv.data[li].uv = ((0.05 if start else 0.95) + 0.04 * math.cos(angle),
                                  0.5 + 0.04 * math.sin(angle))
    return ob


def spring_mesh(crew, length, split=False):
    brass, steel = crew.mat('brass'), crew.mat('steel')
    sg = crew.seg(8, 6)
    turns = 7.0
    pts = CK.helix_pts(0.0105, 0.006, length - 0.006, turns,
                       per_turn=crew.seg(14, 10), phase=0.15)
    coil = CK.sweep('spring-coil', pts, 0.00165, segs=sg, mat=brass)
    seats = [CK.ring('spring-seat-low', 0.0032, 0.013, 0.0, 0.005,
                     segs=crew.seg(24, 16), mat=brass, edge=0.0008),
             CK.ring('spring-seat-high', 0.0032, 0.013, length - 0.005, length,
                     segs=crew.seg(24, 16), mat=brass, edge=0.0008),
             CK.disc('spring-guide', 0.0028, 0.003, length - 0.003,
                     segs=crew.seg(16, 10), mat=steel, edge=0.0005)]
    if split:
        return coil_uv(coil, len(pts), sg), CK.join(seats[:2], 'spring-seats'), seats[2]
    return CK.join([coil] + seats, 'spring')


def skirt_mesh(crew, skin):
    verts, faces, block = [], [], []
    steps = crew.seg(24, 14)
    for face in ('front', 'back', 'left', 'right'):
        for i in range(steps):
            a0 = -CP.F + 2 * CP.F * i / steps
            a1 = -CP.F + 2 * CP.F * (i + 1) / steps
            rows = []
            for a, b in ((a0, -0.083), (a1, -0.083), (a1, -0.071), (a0, -0.071)):
                o, _, _, n = skin.work_frame(face, a, b)
                rows.append(len(verts))
                verts.append(tuple(o + n * 0.0012))
                block.append(tuple(CP.CB + (CP.cube_pt(face, a, b) - CP.CB) * 0.45))
            faces.append(tuple(rows if face in ('front', 'left') else rows[::-1]))
    ob = K.mesh_obj('skirt', verts, faces, [crew.mat('brass')])
    CK.set_attr(ob.data, 'block', 'FLOAT_VECTOR', np.array(block))
    CK.set_attr(ob.data, 'grp', 'INT', np.zeros(len(verts), dtype=np.int32))
    return ob


def build(lite=False):
    crew = CK.Crew(SLUG, GID, skill='jump', colour='midnight-blue cowl / amber-brown eyes',
                   paint_rgb=(0.115, 0.185, 0.255), eye_rgb=(0.43, 0.235, 0.075),
                   lite=lite, seed=5, lid='paint', tex=1024 if lite else 2048)
    crew.shell_joints = ['cowl']
    crew.extras = {'look': 'C', 'body': 5, 'mechanism': 'four splayed hinged legs with coil springs'}
    brass, steel = crew.mat('brass'), crew.mat('steel')
    gun, rubber, dark = crew.mat('gunmetal'), crew.mat('rubber'), crew.mat('dark')

    crew.joint('body', None, (0.0, 0.0, BODY_Z), extras={'what': 'main bounce and body attitude control'})
    crew.joint('chassis', 'body', (0.0, 0.0, BODY_Z), extras={'what': 'rigid under-cowl gearbox and hip supports'})
    crew.joint('cowl', 'body', (0.0, 0.0, COWL_Z), extras={'what': 'painted cowl and shared fold morph'})

    warp = CP.Loaf(c=(0.0, 0.0, COWL_Z), h=(0.128, 0.108, 0.059),
                   r_side=0.042, r_top=0.038, r_bottom=0.015,
                   dome=0.016, spread=0.10, z_shift=-0.002)
    skin = CP.Skin(crew, warp, cap_hide=((0.0, 0.025, 0.315), 0.16)).build()
    cap_mesh = crew.templates['caps'].obj.data
    cap_block = CK.get_attr(cap_mesh, 'block')
    cap_radius = float(np.abs(cap_block - CP.CB).max())
    cap_scale = 0.1 / cap_radius
    CK.set_attr(cap_mesh, 'block', 'FLOAT_VECTOR', CP.CB + (cap_block - CP.CB) * cap_scale)
    cap_correction = {'shared_cap_rivet_tip_radius_m': cap_radius, 'target_radius_m': 0.1,
                      'block_cap_scale_about_centre': cap_scale,
                      'reason': 'crew_parts cap face is already at 0.100 m; its rivet adds another 0.001 m'}
    crew.shell_part('skirt', skirt_mesh(crew, skin), uv='smart', ao_group='trim')

    chassis = [CK.rbox('gearcase', (-0.075, -0.063, 0.218), (0.075, 0.063, 0.275),
                       r=0.010, segs=crew.seg(3, 2), mat=gun),
               CK.disc('lower-gearbox', 0.062, 0.205, 0.238,
                       segs=crew.seg(32, 20), mat=brass, edge=0.004),
               CK.ring('gearbox-lip', 0.052, 0.067, 0.215, 0.224,
                       segs=crew.seg(32, 20), mat=steel, edge=0.0015),
               CK.disc('dark-axle', 0.025, 0.198, 0.207,
                       segs=crew.seg(24, 14), mat=dark, edge=0.001),
               rod('bearing-left', (0.073, 0.0, 0.244), (0.083, 0.0, 0.244),
                   0.027, brass, crew.seg(28, 16), 0.002),
               rod('bearing-right', (-0.073, 0.0, 0.244), (-0.083, 0.0, 0.244),
                   0.027, brass, crew.seg(28, 16), 0.002),
               rod('bearing-front', (0.0, -0.061, 0.244), (0.0, -0.071, 0.244),
                   0.025, brass, crew.seg(28, 16), 0.002),
               rod('bearing-front-steel', (0.0, -0.071, 0.244), (0.0, -0.073, 0.244),
                   0.015, steel, crew.seg(24, 14), 0.001)]
    crew.part('chassis', CK.join(chassis, 'chassis'), 'chassis', importance=1.4)

    legs = []
    springs = []
    spring_parts = spring_mesh(crew, leg_points('fl')['spring_length'], split=lite)
    if lite:
        for part_name, part_object in zip(('spring-coil', 'spring-seats', 'spring-guide'), spring_parts):
            crew.template(part_name, part_object, importance=1.7, uv='keep' if part_name == 'spring-coil' else 'smart')
    else:
        crew.template('coil-spring', spring_parts, importance=1.7)
    crew.template('foot-pad', CK.join([
        CK.disc('leather-rubber-pad', 0.032, 0.0, 0.006,
                segs=crew.seg(32, 20), mat=rubber, edge=0.0015),
        CK.disc('brass-foot-rim', 0.0305, 0.0055, 0.0105,
                segs=crew.seg(32, 20), mat=brass, edge=0.0015),
        CK.disc('foot-top', 0.018, 0.010, 0.012,
                segs=crew.seg(24, 14), mat=gun, edge=0.001),
    ], 'foot-pad'), importance=1.4)

    for name in ('fl', 'fr', 'bl', 'br'):
        p = leg_points(name)
        H, KNEE, A = p['H'], p['K'], p['A']
        tangent, radial = p['tangent'], p['radial']
        hinge = (KNEE - H).cross(A - KNEE).normalized()
        swivel = crew.joint('swivel.' + name, 'body', H,
                            extras={'what': 'leg plane swivel: aligns the hinge plane with the foot target'})
        hip = crew.joint('hip.' + name, swivel, H,
                         extras={'what': 'upper-leg hinge', 'axis': CK.gltf_vec(hinge)})
        knee = crew.joint('knee.' + name, hip, KNEE,
                          extras={'what': 'lower-leg hinge', 'axis': CK.gltf_vec(hinge)})
        foot = crew.joint('foot.' + name, knee, A,
                          extras={'what': 'self-levelling round footpad', 'axis': CK.gltf_vec(hinge)})
        spring = crew.joint('spring.' + name, 'body', p['bottom'],
                            extras={'what': 'coil and damper between upper and lower brackets',
                                    'rest_length_m': round(p['spring_length'], 6),
                                    'upper_anchor_joint': hip, 'lower_anchor_joint': knee})

        support_start = Vector((H.x * 0.62, H.y * 0.62, 0.237))
        supports = [rod('hip-support', support_start, H, 0.012, gun, crew.seg(16, 10), 0.002)]
        for side in (-1, 1):
            c = H + tangent * (side * 0.016)
            supports.append(pin('hip-clevis', c, tangent, 0.016, 0.005, brass, crew.seg(24, 14), 0.0015))
            supports.append(rod('hip-brace', support_start, c, 0.0055, brass, crew.seg(12, 8), 0.0008))
        crew.part('hip-mount.' + name, CK.join(supports, 'hip-mount'), 'chassis')

        upper = [pin('hip-axle', H, tangent, 0.010, 0.024, steel, crew.seg(24, 14), 0.001),
                 pin('knee-upper', KNEE, tangent, 0.016, 0.021, brass, crew.seg(24, 14), 0.0015),
                 rod('upper-top-bracket', KNEE, p['top'], 0.0055, brass, crew.seg(12, 8), 0.0008)]
        for side in (-1, 1):
            off = tangent * (side * 0.009)
            upper.append(beam('upper-cast-bar', H + off, KNEE + off, 0.019, 0.010,
                              brass, edge=0.0025, segs=crew.seg(2, 1)))
            upper.append(rod('upper-inlay', H.lerp(KNEE, 0.18) + off + radial * 0.005,
                             H.lerp(KNEE, 0.80) + off + radial * 0.005,
                             0.0026, gun, crew.seg(10, 6), 0.0004))
        crew.part('upper-leg.' + name, CK.join(upper, 'upper-leg'), hip, importance=1.4)

        middle = KNEE.lerp(A, 0.53)
        lower = [pin('knee-axle', KNEE, tangent, 0.0105, 0.026, steel, crew.seg(24, 14), 0.001),
                 pin('knee-cap', KNEE + tangent * 0.024, tangent, 0.013, 0.0035,
                     brass, crew.seg(24, 14), 0.0012),
                 rod('lower-brass-sleeve', KNEE.lerp(A, 0.07), middle, 0.0095,
                     brass, crew.seg(20, 12), 0.0015),
                 rod('lower-steel-piston', KNEE.lerp(A, 0.43), A, 0.0057,
                     steel, crew.seg(16, 10), 0.0008),
                 CK.xform(CK.ring('sleeve-ring', 0.0058, 0.011, 0.0, 0.008,
                                  segs=crew.seg(20, 12), mat=brass, edge=0.001),
                          CK.along(middle - (A - KNEE).normalized() * 0.004,
                                   middle + (A - KNEE).normalized() * 0.004)),
                 rod('lower-spring-bracket', p['lower'], p['bottom'], 0.0055,
                     brass, crew.seg(12, 8), 0.0008),
                 pin('ankle-upper', A, tangent, 0.011, 0.016, brass, crew.seg(20, 12), 0.001)]
        crew.part('lower-leg.' + name, CK.join(lower, 'lower-leg'), knee, importance=1.4)

        foot_parts = [pin('ankle-pin', A, tangent, 0.007, 0.020, steel, crew.seg(20, 12), 0.0008)]
        for side in (-1, 1):
            foot_parts.append(beam('foot-clevis', A + tangent * side * 0.011,
                                   Vector((A.x, A.y, 0.010)) + tangent * side * 0.011,
                                   0.009, 0.007, brass, edge=0.0012, segs=crew.seg(2, 1)))
        crew.part('foot-link.' + name, CK.join(foot_parts, 'foot-link'), foot)
        crew.place('foot-pad', foot, T(A.x, A.y, 0.0), name='foot-pad.' + name)
        if lite:
            for part_name in ('spring-coil', 'spring-seats', 'spring-guide'):
                crew.place(part_name, spring, T(p['bottom']), name=part_name + '.' + name)
        else:
            crew.place('coil-spring', spring, T(p['bottom']), name='coil-spring.' + name)

        legs.append({
            'name': name, 'swivel': swivel, 'hip': hip, 'knee': knee, 'foot': foot,
            'hinge_axis': CK.gltf_vec(hinge), 'upper_length_m': round((KNEE - H).length, 6),
            'lower_length_m': round((A - KNEE).length, 6),
            'rest_foot': CK.gltf_vec(A), 'spring': spring,
            'spring_top_local': CK.gltf_vec(p['top'] - H),
            'spring_bottom_local': CK.gltf_vec(p['bottom'] - KNEE),
            'spring_rest_length_m': round(p['spring_length'], 6),
        })
        springs.append({'joint': spring, 'leg': name, 'upper_anchor_joint': hip,
                        'lower_anchor_joint': knee, 'rest_length_m': round(p['spring_length'], 6),
                        'compression_axis': '+Y local after aiming at upper bracket'})

    eyes = CP.add_eyes(crew, skin, 'cowl')
    clasp = CP.add_clasps(crew, skin, 'cowl')
    mounts = CP.fold_mounts(crew, skin, parent='cowl')
    crew.marker('carry-spot', 'cowl', (0.0, 0.0, 0.402), 'load sits over the shared top socket', out=(0, 0, 1))
    crew.marker('chirp', 'cowl', (0.0, -0.112, 0.318), 'voice source behind the face; no mouth geometry', out=(0, -1, 0))
    crew.collision((-0.275, -0.230, 0.0), (0.275, 0.230, 0.403))
    crew.data.update({
        'note': 'Look C body 5: a midnight-blue pod high on four long jointed legs, with attached coil springs and round pads.',
        'eyes': eyes, 'clasp': clasp,
        'fold': {'mounts': mounts, 'recess_m': {'eyes': 0.011, 'eye_rims': 0.006, 'clasps': 0.005},
                 'recess_note': 'Only in the folded block: fittings move inward so every eye, lid and clasp stays inside the 20 cm envelope. Working bodies are unchanged.'},
        'look': {'reference': 'reference.png', 'game_camera': None,
                 'source_pair': REFERENCE, 'source': 'Look C C-pair-3b-1.jpg, hopper on left',
                 'cowl_top_m': 0.400, 'paint': 'midnight blue', 'iris': 'amber brown'},
        'clips': CLIPS, 'legs': legs, 'springs': springs,
        'block_cap_correction': cap_correction,
        'mechanism': {'leg_chain': 'body > swivel > hip > knee > foot',
                      'spring_chain': 'upper bracket on hip, lower bracket on knee; spring joint aims bottom to top',
                      'root_motion': False, 'eye_clip_keys': False, 'fps': 30},
    })
    return crew, skin


def block_pose(crew):
    pose = {SLUG + '-shell': {'weights': [1.0]}}
    body = Vector((0.0, 0.0, BODY_Z))
    pose['chassis'] = {'translation': CK.gltf_vec(BLOCK_CENTRE - body), 'scale': [0.02, 0.02, 0.02]}
    for name in LEG_SIGNS:
        p = leg_points(name)
        target = Vector((p['sx'] * 0.045, p['sy'] * 0.035, 0.105))
        pose['hip.' + name] = {'translation': CK.gltf_vec(target - p['H']), 'scale': [0.02, 0.02, 0.02]}
        target_s = Vector((p['sx'] * 0.035, p['sy'] * 0.025, 0.090))
        pose['spring.' + name] = {'translation': CK.gltf_vec(target_s - body), 'scale': [0.02, 0.02, 0.02]}
    for joint, value in crew.data['fold']['mounts'].items():
        pose[joint] = value
    return pose


def folded_containment(crew):
    objs = crew.stage(block_pose(crew), tag='fold-check')
    worst = 0.0
    checked = 0
    for ob, inst in zip(objs, crew.instances):
        if inst.template.shell:
            continue
        joint = inst.joint
        if joint == 'chassis' or joint.startswith(('hip.', 'knee.', 'foot.', 'spring.')):
            lo, hi = CK.bounds([ob])
            out = max(float(np.max(np.abs(np.array([lo.x, hi.x, lo.y, hi.y])))) - CP.F,
                      -float(lo.z), float(hi.z) - 0.2)
            worst = max(worst, out)
            checked += 1
    all_lo, all_hi = CK.bounds(objs)
    whole_out = max(float(np.max(np.abs(np.array([all_lo.x, all_hi.x, all_lo.y, all_hi.y])))) - 0.1,
                    -float(all_lo.z), float(all_hi.z) - 0.2)
    crew.unstage()
    return {'checked_leg_chassis_instances': checked, 'worst_outside_block_mm': round(worst * 1000, 6),
            'whole_folded_bounds_blender_m': {'lo': list(all_lo), 'hi': list(all_hi)},
            'whole_folded_outside_mm': round(whole_out * 1000, 6),
            'ok': checked > 0 and worst <= 0.0 and whole_out <= 1e-6}


def build_report(crew, skin, lite):
    crew.stage(tag='measure')
    lo, hi = CK.bounds(crew._staged)
    foot_z = []
    for ob, inst in zip(crew._staged, crew.instances):
        if inst.name.startswith('foot-pad.'):
            foot_z.append(float(CK.bounds([ob])[0].z))
    crew.unstage()
    fold_check = folded_containment(crew)
    shell_blocks = [CK.get_attr(t.obj.data, 'block') for t in crew.templates.values() if t.shell]
    block_points = np.concatenate(shell_blocks)
    block_lo, block_hi = block_points.min(axis=0), block_points.max(axis=0)
    block_edge = float((block_hi - block_lo).max())
    return {'crew': crew.report(), 'skin': skin.report(),
            'rest_bounds_blender_m': {'lo': list(lo), 'hi': list(hi)},
            'block_bounds_blender_m': {'lo': list(block_lo), 'hi': list(block_hi)},
            'block_edge_m': block_edge,
            'painted_cowl_top_m': round(skin.painted_cowl_top_m, 7),
            'foot_pad_min_z_m': foot_z,
            'feet_on_floor': all(abs(z) < 1e-6 for z in foot_z),
            'folded_containment': fold_check,
            'lite': lite}


def write_size(model_dir, rig, report):
    cowl = report['painted_cowl_top_m']
    overall = rig['size_working_m']
    data = {
        'id': 'hopper',
        'what': 'Gearling 05 hopper at its stable working rest: a small rounded midnight-blue cowl high on four long splayed jointed legs, exposed coil springs and round rubber-soled footpads',
        'size_m': overall,
        'units_per_metre': 1,
        'tolerance': {'relative': 0.01, 'absolute_m': 0.002},
        'pivot': 'floor',
        'pivot_note': 'Floor-centre pivot: gearling.05 is at (0, 0, 0), centred under the cowl and the standard 20 cm folded block; all four pads rest on Y=0 and the root never moves in clips',
        'sources': [
            {'kind': 'game-scale', 'covers': ['height'],
             'what': 'The painted cowl top is 0.400 m from the floor; the shared top socket reaches the measured overall height',
             'source': REFERENCE + ', hopper on the left; measured painted_cowl_top_m=' + str(cowl)},
            {'kind': 'choice', 'covers': ['width', 'depth'],
             'what': 'The wide four-foot stance and its width/depth are modelling choices made to match the Look C silhouette; they are not dimensions printed on the reference',
             'why': 'Four stable splayed feet need to reach beyond the small pod; measured full-mesh bounds are used rather than a guessed cowl footprint'},
            {'kind': 'game-scale', 'covers': ['width', 'height', 'depth'],
             'what': 'Working rest dimensions measured from hopper-body plus hopper-shell at block weight 0, including fittings and pads',
             'source': 'engine-tests/gearlings/models/hopper/rig-map.json size_working_m'},
        ],
        'derivation': 'cowl top = 0.325 m centre + 0.059 m half-height + 0.016 m dome = 0.400 m (Look C); width/depth = measured foot-and-fitting rest bounds (chosen stance); overall height = measured shared top socket, within 2 mm of the 0.400 m cowl target',
        'reference': {'height_m': 1.25, 'what': "Aetherwild's Skywright, 1.25 m tall"},
    }
    os.makedirs(model_dir, exist_ok=True)
    with open(os.path.join(model_dir, 'hopper.size.json'), 'w') as f:
        json.dump(data, f, indent=2)
        f.write('\n')


def check_poses(crew):
    axis = crew.data['legs'][0]['hinge_axis']
    body_rest = CK.gltf_vec((0.0, 0.0, BODY_Z))
    return (
        ({'body': {'translation': [0.0, BODY_Z - 0.018, 0.0], 'rotation': q_gltf((1, 0, 0), 3)},
          'swivel.fl': {'rotation': q_gltf((0, 1, 0), 6)},
          'hip.fl': {'rotation': q_gltf(axis, 18)},
          'knee.fl': {'rotation': q_gltf(axis, -32)},
          'foot.fl': {'rotation': q_gltf(axis, 14)},
          'cowl': {'rotation': q_gltf((0, 0, 1), -3)},
          'eyelid.L': {'rotation': q_gltf(crew.data['eyes']['L']['lid_axis'], 12)}}, 0.0),
        ({'body': {'translation': [body_rest[0] + 0.006, body_rest[1] - 0.010, body_rest[2]],
                   'rotation': q_gltf((0.2, 1.0, 0.1), 5), 'scale': [1.03, 0.97, 1.02]},
          'cowl': {'rotation': q_gltf((1, 0, 0), 4)},
          'hip.fr': {'rotation': q_gltf(crew.data['legs'][1]['hinge_axis'], 15)}}, 0.25),
        ({SLUG + '-shell': {'weights': [0.55]},
          'eye-mount.L': crew.data['fold']['mounts']['eye-mount.L'],
          'hip.bl': {'scale': [0.4, 0.4, 0.4]}}, 0.0),
    )


def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument('--preview', action='store_true')
    parser.add_argument('--finish', action='store_true')
    parser.add_argument('--lite', action='store_true')
    parser.add_argument('--margin', type=int)
    parser.add_argument('--work', default=DEFAULT_WORK)
    parser.add_argument('--raw', default=DEFAULT_RAW)
    parser.add_argument('--models', default=DEFAULT_MODELS)
    args = parser.parse_args(argv)
    if not args.preview and not args.finish:
        args.preview = True
    os.makedirs(args.work, exist_ok=True)
    crew, skin = build(lite=args.lite)
    report = build_report(crew, skin, args.lite)
    stem = 'hopper.lite' if args.lite else 'hopper'
    with open(os.path.join(args.work, stem + '.build.json'), 'w') as f:
        json.dump(report, f, indent=2)
        f.write('\n')
    print('hopper build:', json.dumps(report))
    if not report['feet_on_floor'] or not report['folded_containment']['ok']:
        raise SystemExit('rest feet or folded containment failed')
    if abs(report['painted_cowl_top_m'] - 0.400) > 0.002:
        raise SystemExit('painted cowl top is not 0.400 m within 2 mm')
    if abs(report['block_edge_m'] - 0.200) > 1e-6:
        raise SystemExit('folded shell is not the exact 0.200 m block')

    if args.preview:
        views = ('hero', 'front', 'side', 'back', 'face')
        files = crew.preview(os.path.join(args.work, '{view}.png'), views=views,
                             size=(1120, 840), samples=40)
        files += crew.preview(os.path.join(args.work, 'folded-{view}.png'), views=('hero', 'front'),
                              size=(960, 720), samples=40, pose=block_pose(crew))
        print('previews:', json.dumps(files))

    if args.finish:
        import crew_finish
        finish_dir = os.path.join(args.work, 'finish')
        res = crew_finish.finish(crew, finish_dir, check_poses=check_poses(crew), normal=False,
                                 raw_dir=args.raw, pictures=True, picture_views=[('hero', 0.0), ('back', 0.0), ('face', 0.0)],
                                 picture_size=(640, 480), picture_samples=32, look=False, margin_px=args.margin)
        print('finish:', 'ok' if res['ok'] else 'FAILED', res['glb'])
        if not res['ok']:
            raise SystemExit(1)
        os.makedirs(args.models, exist_ok=True)
        shutil.copy2(res['glb'], os.path.join(args.models, os.path.basename(res['glb'])))
        if not args.lite:
            shutil.copy2(res['rig_map'], os.path.join(args.models, 'rig-map.json'))
            with open(res['rig_map']) as f:
                rig = json.load(f)
            write_size(args.models, rig, report)


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
