"""e10_export.py: a person's game file (character-rigging step 10, drop-in spec rule 44), from her keyed rig file.
  blender.sh -b --factory-startup NAME_keyed.blend --python e10_export.py -- RUN NAME OUT.glb
- rest pose at frame 0, no active clip, each clip on its own muted NLA track with a fake user (r32_keys.py made them)
- every one of the 83 joints has Deform on (the zero-weight ones too, so the game finds them), deform bones only
- forced sampling at 30 a second from 0 s, no optimising away of channels, skins at most 4 weights a point,
  morph targets with their clip tracks, extras, tangents; Preserve Volume off
- glTF axes: +Y up, metres; she faces -Y in the .blend, so +Z forward in the file
- each clip's extras: frames, fps, loops, and for the walk its stance speed (how fast the game moves her so her
  planted feet don't slide), measured here from the clip's own feet
"""
import bpy, sys, os, json
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
RUN, NAME, OUT = argv[0], argv[1], argv[2]
arm = bpy.data.objects['Armature']
sc = bpy.context.scene
sc.render.fps = 30
ad = arm.animation_data
ad.action = None
for tr in ad.nla_tracks:
    tr.mute = True
for pb in arm.pose.bones:
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0); pb.scale = (1, 1, 1)
sc.frame_set(0)
for o in bpy.data.objects:
    for m in o.modifiers:
        if m.type == 'ARMATURE':
            m.use_deform_preserve_volume = False
for b in arm.data.bones:
    b.use_deform = b.name != 'FaceCtl'      # the face's control bone (drivers in Blender) stays out of the game file
D = np.load(os.path.join(RUN, 'clips-' + NAME, 'work', 'clips_all.npz'))
S = json.load(open(os.path.join(RUN, 'clips-' + NAME, 'work', 'skeleton.json')))
IDX = {n: i for i, n in enumerate(S['order'])}
speeds = {}
for clip in ('walk',):
    P = D[clip + '__P']
    v = []
    for side in 'LR':
        toe = P[:, IDX[side + '_ToeBase'], :]
        low = toe[:, 2] < np.percentile(toe[:, 2], 35)
        vy = np.gradient(toe[:, 1]) * 30.0
        v.append(float(np.median(vy[low])))
    speeds[clip] = round(abs(float(np.mean(v))), 4)
LOOPS = {'walk', 'idle', 'stand', 'talk'}
for act in bpy.data.actions:
    n = act.name
    for k in list(act.keys()):
        del act[k]
    act['frames'] = int(act.frame_range[1]) + 1
    act['fps'] = 30
    act['loops'] = n in LOOPS or n.startswith('hand_')
    if n in speeds:
        act['move_speed_m_s'] = speeds[n]
        act['in_place'] = True
    if n.startswith('hand_'):
        act['finger_mask'] = True
        act['note'] = 'play only through a finger mask (the 15 finger bones of a hand), never alone'
    if n in ('talk', 'gesture', 'point', 'stand'):
        act['made'] = 'keyed by script (c10_clips.py) from her standing pose'
objs = [arm] + [o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm]
for o in bpy.context.selected_objects:
    o.select_set(False)
for o in objs:
    o.hide_set(False); o.hide_viewport = False
    o.select_set(True)
bpy.context.view_layer.objects.active = arm
arm['facing'] = {'forward': '+Z', 'up': '+Y', 'units': 'm'}
res = bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=False, export_yup=True,
                                export_texcoords=True, export_normals=True, export_tangents=True, export_materials='EXPORT',
                                export_image_format='AUTO', export_skins=True, export_def_bones=True,
                                export_rest_position_armature=True, export_all_influences=False, export_animations=True,
                                export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_range=False,
                                export_anim_slide_to_zero=True, export_optimize_animation_size=False,
                                export_optimize_animation_keep_anim_armature=True, export_bake_animation=False,
                                export_morph=True, export_morph_normal=True, export_morph_animation=True,
                                export_extras=True, export_cameras=False, export_lights=False)
info = {'file': OUT, 'bytes': os.path.getsize(OUT), 'clips': sorted(a.name for a in bpy.data.actions), 'speeds': speeds,
        'meshes': sorted(o.name for o in objs if o.type == 'MESH'),
        'triangles': int(sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs if o.type == 'MESH'))}
json.dump(info, open(OUT.replace('.glb', '.export.json'), 'w'), indent=1)
print(json.dumps(info)[:600])
