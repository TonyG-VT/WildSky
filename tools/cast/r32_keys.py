"""r32_keys.py: write the clips into the rig as actions (one key per frame at 30 a second, every bone's rotation,
location and scale keyed, linear), each on its own muted NLA track with a fake user; the rest pose at frame 0.

Studio Blender: blender.sh -b --factory-startup IN.blend --python r32_keys.py -- WS CLIPS.npz OUT.blend
CLIPS.npz holds per clip '<name>__R' (F, B, 3, 3) and '<name>__P' (F, B, 3), world rotations and positions in the
.blend's axes, bones in skeleton.json's order (r30_retarget.py, r31_contacts.py write it). Old actions are removed.
Checks after writing: every bone's posed matrix at the first, middle and last frame of every clip against the
numbers it was keyed from (worst difference printed and written to OUT's side JSON).
"""
import bpy, sys, os, json
import numpy as np
from mathutils import Matrix, Vector, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:]
WS, CLIPS, OUT = argv[0], argv[1], argv[2]
S = json.load(open(os.path.join(WS, 'work', 'skeleton.json')))
NAMES = S['order']
arm = bpy.data.objects['Armature']
D = np.load(CLIPS)
meta = json.load(open(os.path.join(WS, 'work', 'clips_raw.json')))
clips = sorted({k.split('__')[0] for k in D.files})
# clear old animation
if arm.animation_data:
    for tr in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(tr)
    arm.animation_data.action = None
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
ad = arm.animation_data or arm.animation_data_create()
bones = arm.data.bones
rest = {b.name: b.matrix_local.copy() for b in bones}
parent = {b.name: (b.parent.name if b.parent else None) for b in bones}
sc = bpy.context.scene
sc.render.fps = 30
sc.render.fps_base = 1.0


def M4(R, p):
    m = Matrix(((R[0][0], R[0][1], R[0][2], p[0]), (R[1][0], R[1][1], R[1][2], p[1]), (R[2][0], R[2][1], R[2][2], p[2]), (0, 0, 0, 1)))
    return m


report = {'clips': {}}
for clip in clips:
    Rs, Ps = D[clip + '__R'], D[clip + '__P']
    F = Rs.shape[0]
    act = bpy.data.actions.new(clip)
    act.use_fake_user = True
    slot = act.slots.new(id_type='OBJECT', name=arm.name)
    layer = act.layers.new('Layer')
    strip = layer.strips.new(type='KEYFRAME')
    cb = strip.channelbag(slot, ensure=True)
    quats = {n: [] for n in NAMES}
    locs = {n: [] for n in NAMES}
    for f in range(F):
        W = {}
        for i, n in enumerate(NAMES):
            W[n] = M4(Rs[f, i].astype(float), Ps[f, i].astype(float))
        for i, n in enumerate(NAMES):
            p = parent[n]
            if p:
                basis = rest[n].inverted() @ rest[p] @ W[p].inverted() @ W[n]
            else:
                basis = rest[n].inverted() @ W[n]
            loc, q, _ = basis.decompose()
            q.normalize()
            if quats[n] and q.dot(quats[n][-1]) < 0:
                q.negate()
            quats[n].append(q)
            locs[n].append(loc)
    frames = list(range(F))
    for n in NAMES:
        grp = n
        for idx in range(4):
            fc = cb.fcurves.new(f'pose.bones["{n}"].rotation_quaternion', index=idx, group_name=grp)
            fc.keyframe_points.add(F)
            co = [0.0] * (2 * F); co[0::2] = frames; co[1::2] = [q[idx] for q in quats[n]]
            fc.keyframe_points.foreach_set('co', co)
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
        for idx in range(3):
            fc = cb.fcurves.new(f'pose.bones["{n}"].location', index=idx, group_name=grp)
            fc.keyframe_points.add(F)
            co = [0.0] * (2 * F); co[0::2] = frames; co[1::2] = [l[idx] for l in locs[n]]
            fc.keyframe_points.foreach_set('co', co)
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
        for idx in range(3):
            fc = cb.fcurves.new(f'pose.bones["{n}"].scale', index=idx, group_name=grp)
            fc.keyframe_points.add(F)
            co = [0.0] * (2 * F); co[0::2] = frames; co[1::2] = [1.0] * F
            fc.keyframe_points.foreach_set('co', co)
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
    for fc in cb.fcurves:
        fc.update()
    act.frame_range = (0, F - 1)
    act.use_frame_range = True
    report['clips'][clip] = {'frames': F}

for pb in arm.pose.bones:
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0); pb.scale = (1, 1, 1)
# check: play each clip and read the posed matrices back
worst = 0.0
for clip in clips:
    act = bpy.data.actions[clip]
    ad.action = act
    ad.action_slot = act.slots[0]
    Rs, Ps = D[clip + '__R'], D[clip + '__P']
    F = Rs.shape[0]
    for f in sorted({0, F // 2, F - 1}):
        sc.frame_set(f)
        for i, n in enumerate(NAMES):
            m = arm.pose.bones[n].matrix
            wp = Vector(Ps[f, i].astype(float))
            worst = max(worst, (m.translation - wp).length)
            for k in range(3):
                worst = max(worst, (Vector(m.col[k][:3]) - Vector(Rs[f, i][:, k].astype(float))).length)
    report['clips'][clip]['checked_frames'] = sorted({0, F // 2, F - 1})
ad.action = None
report['readback_worst'] = worst
# each clip on its own muted NLA track
for clip in clips:
    act = bpy.data.actions[clip]
    tr = ad.nla_tracks.new()
    tr.name = clip
    st = tr.strips.new(clip, 0, act)
    st.action_slot = act.slots[0]
    tr.mute = True
ad.action = None
for pb in arm.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0); pb.scale = (1, 1, 1)
sc.frame_set(0)
sc.frame_start, sc.frame_end = 0, max(r['frames'] for r in report['clips'].values()) - 1
bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=True)
json.dump(report, open(OUT.replace('.blend', '_keys.json'), 'w'), indent=1)
print('keyed', len(clips), 'clips; read-back worst', worst)
