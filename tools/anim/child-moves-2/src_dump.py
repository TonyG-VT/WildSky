"""src_dump.py: read a motion-capture clip (ActorCore CC_Base or MoCap Online MotusMan FBX) in Blender and write
every joint's world turn and place, 30 times a second, for the numpy carry-over onto the boy (carry.py).

Studio Blender:
  blender.sh -b --factory-startup --disable-autoexec --offline-mode --python src_dump.py -- \
      MOTION.fbx OUT.npz [--robot ROBOT.fbx] [--glb ROBOT_CLIP.glb]

  MOTION.fbx  the clip (ActorCore's Motion/<name>.fbx has the skeleton only; MoCap Online's has its MotusMan mesh)
  --robot     ActorCore's robot (Actor/<robot>/<robot>.fbx): the clip is put on it, for the side-by-side film
  --glb       also write the robot with this clip as a GLB (30 keys a second, every joint), for the test page

OUT.npz: names, parents (index or -1), rest_R (B,3,3) rest_P (B,3) rest_T (B,3) world turn, head and tail at rest;
R (F,B,3,3) P (F,B,3) T (F,B,3) per frame; fps_src, f0, f1 (the clip's own frame range), seconds.
Axes as Blender has them after the FBX import: +Z up, metres; both sources face -Y with their left on +X, the same
as the boy's .blend. Turns are the bones' own axes with the import's scale taken out.
"""
import bpy, sys, json
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
MOTION, OUT = argv[0], argv[1]
ROBOT = argv[argv.index('--robot') + 1] if '--robot' in argv else None
GLB = argv[argv.index('--glb') + 1] if '--glb' in argv else None

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def arms():
    return [o for o in bpy.data.objects if o.type == 'ARMATURE']


robot_arm = None
if ROBOT:
    bpy.ops.import_scene.fbx(filepath=ROBOT, use_anim=False, automatic_bone_orientation=False)
    robot_arm = arms()[0]
    robot_objs = set(bpy.data.objects)
before = set(bpy.data.objects)
bpy.ops.import_scene.fbx(filepath=MOTION, use_anim=True, automatic_bone_orientation=False)
new = [o for o in bpy.data.objects if o not in before]
motion_arm = [o for o in new if o.type == 'ARMATURE'][0]
act = motion_arm.animation_data.action
fps = sc.render.fps / sc.render.fps_base
f0, f1 = act.frame_range
if robot_arm is not None:
    # the robot gets the clip (same CC_Base names); the clip's own skeleton goes
    missing = [b.name for b in motion_arm.data.bones if b.name not in robot_arm.data.bones]
    robot_arm.animation_data_create()
    robot_arm.animation_data.action = act
    if act.slots:
        robot_arm.animation_data.action_slot = act.slots[0]
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    A = robot_arm
    print('robot', ROBOT.split('/')[-1], 'clip bones the robot lacks:', missing)
else:
    A = motion_arm

names = [b.name for b in A.data.bones]
idx = {n: i for i, n in enumerate(names)}
parents = [idx[b.parent.name] if b.parent else -1 for b in A.data.bones]
B = len(names)
mw = A.matrix_world.copy()


def unit_cols(m):
    a = np.array([[m[r][c] for c in range(3)] for r in range(3)], float)
    return a / np.linalg.norm(a, axis=0)


rest_R = np.zeros((B, 3, 3)); rest_P = np.zeros((B, 3)); rest_T = np.zeros((B, 3))
for i, b in enumerate(A.data.bones):
    m = mw @ b.matrix_local
    rest_R[i] = unit_cols(m)
    rest_P[i] = np.array(m.translation)
    rest_T[i] = np.array(mw @ b.tail_local)

F = int(np.floor((f1 - f0) * 30.0 / fps + 1e-6)) + 1
R = np.zeros((F, B, 3, 3), np.float32); P = np.zeros((F, B, 3), np.float32); T = np.zeros((F, B, 3), np.float32)
pbs = [A.pose.bones[n] for n in names]
for k in range(F):
    t = f0 + k * fps / 30.0
    fi = int(np.floor(t)); sub = t - fi
    sc.frame_set(fi, subframe=sub)
    for i, pb in enumerate(pbs):
        m = mw @ pb.matrix
        R[k, i] = unit_cols(m)
        P[k, i] = np.array(m.translation)
        T[k, i] = np.array(mw @ pb.tail)
np.savez_compressed(OUT, names=np.array(names), parents=np.array(parents), rest_R=rest_R, rest_P=rest_P, rest_T=rest_T,
                    R=R, P=P, T=T, fps_src=fps, f0=f0, f1=f1, seconds=(F - 1) / 30.0)
print('dumped', MOTION.split('/')[-1], 'bones', B, 'frames at 30/s', F, 'source fps', fps, 'range', f0, f1)

if GLB:
    for o in bpy.data.objects:
        o.select_set(False)
    keep = [A] + [o for o in bpy.data.objects if o.parent == A]
    for o in keep:
        o.select_set(True)
    bpy.context.view_layer.objects.active = A
    sc.frame_start, sc.frame_end = int(f0), int(np.ceil(f1))
    step = max(1, int(round(fps / 30.0)))
    bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', use_selection=True, export_animations=True,
                              export_animation_mode='ACTIVE_ACTIONS', export_force_sampling=True,
                              export_frame_range=True, export_frame_step=step, export_optimize_animation_size=False,
                              export_skins=True, export_morph=False, export_apply=False, export_yup=True)
    print('robot glb', GLB, 'objects', [o.name for o in keep], 'frame step', step)
