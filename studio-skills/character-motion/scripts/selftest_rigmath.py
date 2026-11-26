# Self-test for rigmath.py, and a worked example of a clip written as code, sampled into keys and exported.
# Builds a small made-up arm in an empty scene (no input file), so it runs anywhere:
#   ~/Code/nerdy-games/.blender-studio/blender.sh -b --python selftest_rigmath.py -- OUT_FOLDER
# It must end with "selftest passed" (exit code 0).
# Checks:
#   1 curve() never overshoots a peak and is flat at both ends;
#   2 two_bone() keeps both bone lengths and caps an out-of-reach target at the stretch limit;
#   3 Rig.fk() matches Blender's own pose matrices for a random pose;
#   4 a clip as code: the hand follows a path (a pose function of time), solved by two_bone + aim at 30 keys
#     a second, kept on one side of the quaternion sphere, put on its own muted NLA track, exported to GLB
#     with the export settings the character-rigging skill uses, imported back, and the hand's path read back.
import math, os, sys, random
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector, Quaternion
import rigmath as rm

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else '/tmp/rigmath-selftest')
os.makedirs(OUT, exist_ok=True)
fails = []


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ((' - ' + detail) if detail else ''))
    if not ok:
        fails.append(name)


# 1 curve
f = rm.curve([(0, 0), (0.5, 1), (1, 1), (1.5, 0.2), (2, 0.2)])
vals = [f(i / 400 * 2) for i in range(401)]
check('curve: no overshoot', max(vals) <= 1 + 1e-12 and min(vals) >= -1e-12, 'max %.6f min %.6f' % (max(vals), min(vals)))
check('curve: flat ends', abs(f(0.001) - f(0)) < 1e-4 and abs(f(1.999) - f(2)) < 1e-4)

# 2 two_bone
random.seed(7)
worst = 0.0
for _ in range(200):
    root = Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-1, 1)))
    l1, l2 = random.uniform(0.2, 1), random.uniform(0.2, 1)
    d = Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-1, 1))).normalized()
    end = root + d * random.uniform(abs(l1 - l2) + 0.01, (l1 + l2) * 0.99)
    j, hinge = rm.two_bone(root, end, l1, l2, Vector((0, 0, 1)))
    worst = max(worst, abs((j - root).length - l1), abs((end - j).length - l2))
check('two_bone: lengths kept (mathutils is float32)', worst < 1e-5, 'worst %.2e' % worst)
j, _ = rm.two_bone(Vector((0, 0, 0)), Vector((5, 0, 0)), 1, 1, Vector((0, 0, 1)), stretch=0.985)
check('two_bone: out of reach capped', abs(j.x - 0.985) < 1e-5 and abs(j.length - 1) < 1e-5 and j.z > 0, 'joint %s' % (tuple(round(x, 4) for x in j),))

# A small arm: root > upper > lower > hand, hanging down -Z, with rolled bones so the axes are not trivial.
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
arm_data = bpy.data.armatures.new('arm')
arm = bpy.data.objects.new('rig', arm_data)
bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm_data.edit_bones
spec = [('root', None, (0, 0, 1.5), (0, 0, 1.6), 0.0), ('upper', 'root', (0.1, 0, 1.5), (0.12, 0.02, 1.2), 0.4),
        ('lower', 'upper', (0.12, 0.02, 1.2), (0.13, 0.05, 0.92), -0.7), ('hand', 'lower', (0.13, 0.05, 0.92), (0.13, 0.06, 0.84), 0.2)]
for name, parent, head, tail, roll in spec:
    b = eb.new(name)
    b.head, b.tail, b.roll = head, tail, roll
    if parent:
        b.parent = eb[parent]
        b.use_connect = name != 'upper'
bpy.ops.object.mode_set(mode='POSE')
bpy.ops.object.mode_set(mode='OBJECT')
# a mesh so the GLB has a skin to carry
bpy.ops.mesh.primitive_cube_add(size=0.05, location=(0.12, 0.02, 1.2))
cube = bpy.context.active_object
cube.parent = arm
mod = cube.modifiers.new('Armature', 'ARMATURE')
mod.object = arm
vg = cube.vertex_groups.new(name='lower')
vg.add([v.index for v in cube.data.vertices], 1.0, 'REPLACE')

rig = rm.Rig(arm, root_bone='root')

# 3 fk against Blender
pose = {n: (Quaternion(Vector((random.uniform(-1, 1), random.uniform(-1, 1), random.uniform(-1, 1))).normalized(), random.uniform(-1, 1)),
            Vector((random.uniform(-0.1, 0.1), 0, 0)) if n == 'root' else Vector()) for n in rig.order}
rig.apply(pose)
bpy.context.view_layer.update()
w = rig.fk(pose)
err = max((w[pb.name] - pb.matrix).to_translation().length + max(abs(a - b) for ra, rb in zip(w[pb.name].to_3x3(), pb.matrix.to_3x3()) for a, b in zip(ra, rb))
          for pb in arm.pose.bones)
check('Rig.fk matches Blender', err < 1e-5, 'worst %.2e' % err)

# 4 a clip as code
FPS, LENGTH = 30, 1.0
rest_pose = {n: (Quaternion(), Vector()) for n in rig.order}
W0 = rig.fk(rest_pose)
top = W0['upper'].translation.copy()
l1 = (rig.head['lower'] - rig.head['upper']).length
l2 = (rig.head['hand'] - rig.head['lower']).length
pole = Vector((0, -1, 0))                       # the elbow bends toward -Y here; a real rig takes its own


def hand_at(t):
    """The pose function's target: the hand traces a small circle in front of the shoulder over the clip."""
    a = 2 * math.pi * t / LENGTH
    return top + Vector((0.05 * math.cos(a), -0.25 + 0.05 * math.sin(a), -0.3))


def pose_at(t):
    goal = hand_at(t)
    joint, hinge = rm.two_bone(top, goal, l1, l2, pole)
    targets = {'upper': rig.aim('upper', 'lower', joint - top, hinge), 'lower': rig.aim('lower', 'hand', goal - joint, hinge)}
    p, _ = rig.solve(rest_pose, targets)
    return p


n = int(round(LENGTH * FPS))
poses = rm.unbroken([pose_at(i / FPS) for i in range(n + 1)])
solved = max((rig.fk(p)['hand'].translation - hand_at(i / FPS)).length for i, p in enumerate(poses))
check('clip: solved hand on its path', solved < 1e-5, 'worst %.2e' % solved)
flips = sum(1 for i in range(1, len(poses)) for b in rig.order if poses[i][b][0].dot(poses[i - 1][b][0]) < 0)
check('clip: quaternions kept on one side', flips == 0)
arm.animation_data_create()
act = bpy.data.actions.new('reach')
act.use_fake_user = True                         # or the clip is dropped when the file is saved
arm.animation_data.action = act
for i, p in enumerate(poses):
    rig.key(p, i)
arm.animation_data.action = None
track = arm.animation_data.nla_tracks.new()
track.name = 'reach'
track.strips.new('reach', 0, act)
track.mute = True
for pb in arm.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
bpy.context.scene.frame_set(0)
bpy.context.view_layer.update()
glb = os.path.join(OUT, 'reach.glb')
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
cube.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_apply=False, export_yup=True,
                          export_skins=True, export_def_bones=False, export_rest_position_armature=True,
                          export_all_influences=False, export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_force_sampling=True, export_frame_range=False, export_anim_slide_to_zero=True,
                          export_optimize_animation_size=False, export_bake_animation=False, export_morph=True,
                          export_morph_animation=False, export_extras=True, export_cameras=False, export_lights=False)
check('clip: GLB written', os.path.getsize(glb) > 1000, '%d bytes' % os.path.getsize(glb))

# Read it back in a clean scene and follow the hand.
targets = [hand_at(i / FPS) for i in range(n + 1)]
world_top = arm.matrix_world.copy()
bpy.ops.wm.read_homefile(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
arm2 = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
acts = [a.name for a in bpy.data.actions]
check('clip: one clip came back', any(a.startswith('reach') for a in acts), str(acts))
a2 = next(a for a in bpy.data.actions if a.name.startswith('reach'))
arm2.animation_data_create()
for tr in arm2.animation_data.nla_tracks:
    tr.mute = True
arm2.animation_data.action = a2
try:
    arm2.animation_data.action_slot = a2.slots[0]
except Exception:
    pass
worst = 0.0
for i in range(n + 1):
    bpy.context.scene.frame_set(i)
    bpy.context.view_layer.update()
    got = arm2.matrix_world @ arm2.pose.bones['hand'].matrix.translation
    worst = max(worst, (got - world_top @ targets[i]).length)
check('clip: GLB plays the authored path', worst < 1e-4, 'worst %.2e over %d frames' % (worst, n + 1))
print('selftest passed' if not fails else 'selftest FAILED: ' + ', '.join(fails))
sys.exit(1 if fails else 0)
