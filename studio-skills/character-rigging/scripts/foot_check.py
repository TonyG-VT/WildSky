# Planted-foot check for a rig's clips, in background Blender. Nothing is saved.
# For every clip and each foot it prints:
#   planted frames  - frames where the foot bone's head AND the toe bone's head are within --planted of
#                     their lowest in that clip (the foot is down);
#   tilt            - how far the foot bone is turned from its rest lay, with its heading (turn about the
#                     up axis) taken out, averaged over the planted frames. A boot modelled flat at rest
#                     should read near 0. Tripo's stock walk read 25.7 and 25.8 degrees on Riverheart's
#                     lead character ("the heel digs in and the toe hangs in the air");
#   lowest          - the lowest boot point over the clip (boot = points whose foot+toe weight > 0.5), in
#                     world units: below 0 is a boot through the ground;
#   planted range   - the lowest boot point's range over the planted frames (how flat and steady it sits).
#
# Run (studio Blender, background, on a COPY):
#   ~/Code/nerdy-games/.blender-studio/blender.sh -b COPY.blend --python foot_check.py -- \
#       [--rig NAME] [--feet L_Foot:L_ToeBase,R_Foot:R_ToeBase] [--meshes body] [--clips walk,idle] \
#       [--planted 0.004] [--up z] [--json OUT.json]
#   Defaults: Tripo biped foot names, every mesh the rig deforms, every clip. --planted is in the file's
#   units (0.004 was 4 mm on a 1.15 m tall file; scale it with the model). The bone heights are read in
#   the armature's own space, so its up axis must be +Z there (true for a Blender import of a glTF).
#
# From: the measurement in foot_fix() and boots() of
# ~/ai-runs/riverheart/wed/characters-work/giant/scripts/build_valley_giant.py (2026-11-25), made a
# stand-alone check for the character-rigging skill (2026-11-26).
import bpy, json, math, sys
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


rigs = [o for o in bpy.data.objects if o.type == 'ARMATURE']
if not rigs:
    raise SystemExit('no armature in this file')
arm = bpy.data.objects[opt('--rig')] if opt('--rig') else max(rigs, key=lambda o: len(o.data.bones))
feet = [tuple(p.split(':')) for p in opt('--feet', 'L_Foot:L_ToeBase,R_Foot:R_ToeBase').split(',')]
if opt('--meshes'):
    meshes = [bpy.data.objects[n] for n in opt('--meshes').split(',')]
else:
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' and m.object == arm for m in o.modifiers)]
clip_names = opt('--clips')
acts = [bpy.data.actions[n] for n in clip_names.split(',')] if clip_names else sorted(bpy.data.actions, key=lambda a: a.name)
PLANTED = float(opt('--planted', 0.004))
sc = bpy.context.scene
if arm.animation_data is None:
    arm.animation_data_create()
ad = arm.animation_data
for tr in ad.nla_tracks:
    tr.mute = True

rest = {b.name: b.matrix_local.copy() for b in arm.data.bones}


def rz(deg):
    return Matrix.Rotation(math.radians(deg), 3, 'Z')


def heading(foot, toe, r):
    """How far a foot is turned about the up axis (degrees), from its bone's turn r (armature space)."""
    ball = rest[foot].inverted() @ rest[toe].translation
    f0, f1 = rest[toe].translation - rest[foot].translation, r @ ball
    return math.degrees(math.atan2(f1.y, f1.x) - math.atan2(f0.y, f0.x))


# Boot points: per mesh, the indices whose weight on a foot's bones is over 0.5.
boot = {}
for ob in meshes:
    names = [g.name for g in ob.vertex_groups]
    for foot, toe in feet:
        want = {i for i, n in enumerate(names) if n in (foot, toe)}
        idx = [v.index for v in ob.data.vertices if sum(g.weight for g in v.groups if g.group in want) > 0.5]
        if idx:
            boot.setdefault(foot, []).append((ob, idx))


def lowest_boot(foot):
    dg = bpy.context.evaluated_depsgraph_get()
    lo = 1e9
    for ob, idx in boot.get(foot, []):
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        mw = ob.matrix_world
        for i in idx:
            lo = min(lo, (mw @ me.vertices[i].co).z)
        ev.to_mesh_clear()
    return lo


report = {'file': bpy.data.filepath, 'rig': arm.name, 'planted': PLANTED, 'clips': {}}
for act in acts:
    ad.action = act
    try:
        ad.action_slot = act.slots[0]
    except Exception:
        pass
    f0, f1 = (int(round(x)) for x in act.frame_range)
    frames = []
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        bpy.context.view_layer.update()
        row = {'f': f}
        for foot, toe in feet:
            pf, pt = arm.pose.bones[foot], arm.pose.bones[toe]
            row[foot] = (pf.matrix.translation.z, pt.matrix.translation.z, pf.matrix.to_3x3(), lowest_boot(foot))
        frames.append(row)
    out = {}
    for foot, toe in feet:
        az = min(r[foot][0] for r in frames)
        bz = min(r[foot][1] for r in frames)
        acc, n, down = None, 0, []
        for r in frames:
            hz, tz, m3, low = r[foot]
            if hz < az + PLANTED and tz < bz + PLANTED:
                q = (m3.inverted() @ rz(heading(foot, toe, m3)) @ rest[foot].to_3x3()).to_quaternion()
                acc = q.copy() if acc is None else acc + (q if acc.dot(q) >= 0 else -q)
                n += 1
                down.append(low)
        tilt = math.degrees(acc.normalized().angle) if acc is not None else None
        lows = [r[foot][3] for r in frames]
        out[foot] = {'frames': len(frames), 'planted_frames': n, 'tilt_deg': None if tilt is None else round(tilt, 1),
                     'lowest': round(min(lows), 4) if boot.get(foot) else None,
                     'planted_range': [round(min(down), 4), round(max(down), 4)] if down and boot.get(foot) else None}
        print('%-12s %-8s planted %3d of %3d frames | tilt %s deg | lowest boot point %s | planted %s'
              % (act.name, foot, n, len(frames), out[foot]['tilt_deg'], out[foot]['lowest'], out[foot]['planted_range']))
    report['clips'][act.name] = out
if opt('--json'):
    json.dump(report, open(opt('--json'), 'w'), indent=1)
