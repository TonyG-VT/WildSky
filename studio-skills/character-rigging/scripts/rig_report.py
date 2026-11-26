# A rig and skin audit, read out of a .blend in background Blender. Nothing is saved.
#   every bone: parent, head, tail, length, axes, deform flag, children;
#   every skinned mesh: points no bone moves, the most bones on a point, points over 4 bones, points whose
#     weights don't add up to 1 (off by more than 0.01), points moved by a bone of the other side, groups
#     with no bone, and the points and weight each bone moves;
#   deform bones that move no point at all (this is the line that found Tripo's empty twist bones);
#   every clip (action): per chain, the bend at the middle joint and the twist and swing of the middle and
#     end joints, frame by frame (up to about 60 samples), with min and max, the bones it moves and the
#     most any twist bone turns.
#
# Run (studio Blender, background, on a COPY):
#   ~/Code/nerdy-games/.blender-studio/blender.sh -b COPY.blend --python rig_report.py -- OUT.json \
#       [--rig NAME] [--chain NAME=root,upper,lower,end]... [--sides L_,R_] [--twist-match Twist,Share]
#   Defaults are Tripo's biped names: R_arm=R_Clavicle,R_Upperarm,R_Forearm,R_Hand, L_arm the same with L_,
#   R_leg=Pelvis,R_Thigh,R_Calf,R_Foot, L_leg the same. A chain whose bones are missing is skipped.
#   It prints one line: the file, bone, mesh and clip counts, and the deform bones with no skin.
#
# From: ~/Code/nerdy-games/.helpers/riverheart-body/tools/body/blender/rig_report.py (lane/body 7967d17,
# 2026-11-26), made general for the character-rigging skill (2026-11-26): names as arguments, the
# other-side test uses the side the rig's own bones are on, and the no-skin list was added.
import bpy, json, math, sys
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if not argv or argv[0].startswith('--'):
    raise SystemExit('give OUT.json after --')
out_path = argv[0]


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


chains_arg = [argv[i + 1] for i, a in enumerate(argv) if a == '--chain' and i + 1 < len(argv)]
CHAINS = {}
for c in chains_arg:
    k, v = c.split('=')
    CHAINS[k] = tuple(v.split(','))
if not CHAINS:
    CHAINS = {
        'R_arm': ('R_Clavicle', 'R_Upperarm', 'R_Forearm', 'R_Hand'),
        'L_arm': ('L_Clavicle', 'L_Upperarm', 'L_Forearm', 'L_Hand'),
        'R_leg': ('Pelvis', 'R_Thigh', 'R_Calf', 'R_Foot'),
        'L_leg': ('Pelvis', 'L_Thigh', 'L_Calf', 'L_Foot'),
    }
LEFT, RIGHT = opt('--sides', 'L_,R_').split(',')
TWIST = opt('--twist-match', 'Twist,Share').split(',')

report = {'file': bpy.data.filepath, 'blender': bpy.app.version_string}


def r(v, n=4):
    if isinstance(v, (Vector, tuple, list)):
        return [round(float(x), n) for x in v]
    return round(float(v), n)


report['objects'] = [{
    'name': o.name, 'type': o.type, 'parent': o.parent.name if o.parent else None,
    'parent_bone': o.parent_bone or None,
    'scale': r(o.scale), 'location': r(o.location),
    'modifiers': [(m.type, getattr(getattr(m, 'object', None), 'name', None)) for m in o.modifiers] if hasattr(o, 'modifiers') else [],
    'verts': len(o.data.vertices) if o.type == 'MESH' else None,
    'shape_keys': [k.name for k in o.data.shape_keys.key_blocks] if o.type == 'MESH' and o.data.shape_keys else [],
    'materials': [s.material.name if s.material else None for s in o.material_slots] if o.type == 'MESH' else [],
} for o in bpy.data.objects]

rigs = [o for o in bpy.data.objects if o.type == 'ARMATURE']
if not rigs:
    raise SystemExit('no armature in this file')
rig = bpy.data.objects[opt('--rig')] if opt('--rig') else max(rigs, key=lambda o: len(o.data.bones))
report['rig'] = rig.name
world = rig.matrix_world
bones = {}
for b in rig.data.bones:
    m = world @ b.matrix_local
    bones[b.name] = {
        'parent': b.parent.name if b.parent else None,
        'head': r(world @ b.head_local), 'tail': r(world @ b.tail_local),
        'length': r((world @ b.tail_local - world @ b.head_local).length),
        'x': r(m.to_3x3().col[0].normalized(), 3), 'y': r(m.to_3x3().col[1].normalized(), 3), 'z': r(m.to_3x3().col[2].normalized(), 3),
        'connected': b.use_connect, 'deform': b.use_deform, 'inherit_rotation': b.use_inherit_rotation,
        'children': [c.name for c in b.children],
    }
report['bones'] = bones
heads = {n: Vector(b['head']) for n, b in bones.items()}
mesh_obs = [o for o in bpy.data.objects if o.type == 'MESH']
zs = [(o.matrix_world @ Vector(c)).z for o in mesh_obs for c in o.bound_box]
report['height_guess'] = r(max(zs) - min(zs)) if zs else 0.0
# Which side of x the left bones are on (Blender: a character facing -y has its left at +x).
lx = [h.x for n, h in heads.items() if n.startswith(LEFT)]
left_sign = 1.0 if (sum(lx) / len(lx) if lx else 1.0) >= 0 else -1.0
report['left_is'] = '+x' if left_sign > 0 else '-x'

# The skin.
meshes = []
used = set()
for o in mesh_obs:
    if not o.vertex_groups:
        continue
    names = [g.name for g in o.vertex_groups]
    per = {n: {'points': 0, 'weight': 0.0} for n in names}
    none = most = over4 = off = crossed = 0
    crossed_weight = 0.0
    mw = o.matrix_world
    edge = 0.02 * report['height_guess']
    for v in o.data.vertices:
        gs = [(names[g.group], g.weight) for g in v.groups if g.weight > 1e-4]
        if not gs:
            none += 1
            continue
        most = max(most, len(gs))
        if len(gs) > 4:
            over4 += 1
        total = sum(w for _, w in gs)
        if abs(total - 1) > 0.01:
            off += 1
        x = (mw @ v.co).x * left_sign          # > 0 on the character's left
        for n, w in gs:
            per[n]['points'] += 1
            per[n]['weight'] += w
            # A point well to one side moved by a bone of the other side's arm or leg.
            if w > 0.05 and (n.startswith(LEFT) and x < -edge or n.startswith(RIGHT) and x > edge):
                crossed += 1
                crossed_weight += w
    used |= {n for n, p in per.items() if p['points']}
    meshes.append({
        'name': o.name, 'points': len(o.data.vertices), 'no_bone': none, 'most_bones_on_a_point': most, 'over_4': over4,
        'sum_not_1': off, 'other_side': crossed, 'other_side_weight': r(crossed_weight, 2),
        'groups_missing_bone': [n for n in names if n not in bones],
        'bones': {n: {'points': p['points'], 'weight': r(p['weight'], 1)} for n, p in per.items() if p['points']},
    })
report['meshes'] = meshes
report['deform_bones_without_skin'] = sorted(n for n, b in bones.items() if b['deform'] and n not in used)


# The clips.
def use(action):
    if rig.animation_data is None:
        rig.animation_data_create()
    rig.animation_data.action = action
    try:
        if getattr(action, 'slots', None) and len(action.slots):
            rig.animation_data.action_slot = action.slots[0]
    except Exception as e:
        report.setdefault('notes', []).append(f'slot {action.name}: {e}')


def angle(a, b):
    return math.degrees(a.angle(b)) if a.length > 1e-9 and b.length > 1e-9 else 0.0


def head_of(pb):
    return (world @ pb.matrix) @ Vector((0, 0, 0))


def rest_rel(child, parent):
    return rig.data.bones[parent].matrix_local.inverted() @ rig.data.bones[child].matrix_local


def split(pbs, child, parent):
    """The child's turn on its parent beyond how they sit at rest, as (twist about the child's length, swing angle, swing axis)."""
    rel = (pbs[parent].matrix.inverted() @ pbs[child].matrix).to_3x3()
    rest = rest_rel(child, parent).to_3x3()
    d = (rest.inverted() @ rel).to_quaternion()
    if d.w < 0:
        d.negate()
    tw = Quaternion((d.w, 0, d.y, 0))
    twist, swing = 0.0, d
    if tw.magnitude > 1e-9:
        tw.normalize()
        twist = math.degrees(2 * math.atan2(tw.y, tw.w))
        swing = d @ tw.inverted()
    ax, an = swing.to_axis_angle()
    return twist, math.degrees(an), ax


def measure():
    got = {}
    pbs = rig.pose.bones
    for key, (root, upper, lower, end) in CHAINS.items():
        if not all(n in pbs for n in (upper, lower, end)):
            continue
        u0, l0, e0 = head_of(pbs[upper]), head_of(pbs[lower]), head_of(pbs[end])
        bend = angle((l0 - u0).normalized(), (e0 - l0).normalized())
        t1, s1, a1 = split(pbs, lower, upper)
        t2, s2, a2 = split(pbs, end, lower)
        got[key] = {'bend': r(bend, 1), 'mid_twist': r(t1, 1), 'mid_swing': r(s1, 1), 'mid_axis': r(a1, 2),
                    'end_twist': r(t2, 1), 'end_swing': r(s2, 1), 'end_axis': r(a2, 2),
                    'end_at': r(e0, 3), 'mid_at': r(l0, 3), 'root_at': r(u0, 3)}
    return got


scene = bpy.context.scene
for pb in rig.pose.bones:
    pb.matrix_basis = Matrix.Identity(4)
if rig.animation_data:
    rig.animation_data.action = None
bpy.context.view_layer.update()
report['rest'] = measure()

clips = []
for act in sorted(bpy.data.actions, key=lambda a: a.name):
    f0, f1 = (int(round(x)) for x in act.frame_range)
    try:
        use(act)
    except Exception as e:
        clips.append({'name': act.name, 'error': str(e)})
        continue
    frames, span, moved, twisted = [], {}, set(), {}
    for f in range(f0, f1 + 1, max(1, (f1 - f0) // 60)):
        scene.frame_set(f)
        m = measure()
        frames.append({'f': f, **{k: [v['bend'], v['mid_twist'], v['mid_swing'], v['end_twist'], v['end_swing']] for k, v in m.items()}})
        for k, v in m.items():
            for name in ('bend', 'mid_twist', 'mid_swing', 'end_twist', 'end_swing'):
                lo, hi = span.setdefault(k, {}).setdefault(name, [1e9, -1e9])
                span[k][name] = [min(lo, v[name]), max(hi, v[name])]
        for pb in rig.pose.bones:
            q = pb.matrix_basis.to_quaternion()
            a = math.degrees(2 * math.acos(min(1, abs(q.w))))
            if a > 0.5 or pb.matrix_basis.to_translation().length > 1e-4:
                moved.add(pb.name)
            if any(k in pb.name for k in TWIST):
                twisted[pb.name] = max(twisted.get(pb.name, 0), a)
    clips.append({
        'name': act.name, 'first': f0, 'last': f1, 'users': act.users, 'fake_user': act.use_fake_user,
        'span': {k: {n: [r(a, 1), r(b, 1)] for n, (a, b) in v.items()} for k, v in span.items()},
        'bones_moved': len(moved), 'still': sorted(set(p.name for p in rig.pose.bones) - moved)[:80],
        'twist_bones_most_deg': {k: r(v, 1) for k, v in twisted.items()},
        'frames': frames,
    })
report['clips'] = clips
report['nla'] = [[t.name, [(s.name, s.action.name if s.action else None, s.frame_start, s.frame_end) for s in t.strips]]
                 for t in (rig.animation_data.nla_tracks if rig.animation_data else [])]
with open(out_path, 'w') as fh:
    json.dump(report, fh, indent=1)
print('rig report:', out_path, '| bones', len(bones), '| meshes', len(meshes), '| clips', len(clips),
      '| deform bones without skin:', ', '.join(report['deform_bones_without_skin']) or 'none')
