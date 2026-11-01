# Build one game-ready character file from Tripo's rigged exports.
#
# Tripo sends each batch of retargeted animations as its own GLB, each with the full mesh. This merges
# them: the first file gives the mesh and skeleton, every file gives its animations. It sets the size in
# metres (as a scale on the armature, so bone motion stays correct), drops the bone-shape sphere that
# Blender's importer adds, and can add a push cycle made from the walk (Tripo's presets have none).
#
# Extras for characters on Tripo rig v3.0 (15 finger bones a hand), each from its own module in tools/art:
#   --retarget SRC.glb  carries the animations of an older rig-v1.0 file of the same character onto the
#                       first file's skeleton (retarget.py). Repeatable. --retarget-actions a,b,c picks which;
#                       by default every animation the first files don't have yet.
#   --hands             natural, living hands and fingers on every action, the hand skin-weight fix, the
#                       hand_* pose clips (finger-only, to layer over any clip) and the palm and pinch sockets
#                       (hands.py).
#   --chalk             Rafi's chalk gestures chalk_mark, chalk_cross and chalk_write (gestures.py). Needs
#                       --hands: only the hand system gives them the chalk hold. Their timing (chalk_touch_s,
#                       chalk_lift_s, chalk_seconds, chalk_board_anchor_m) goes in the file as each one's extras.
#   --fps N             the scene's frame rate, set before importing. Tripo keys its clips 30 times a second;
#                       at 30 every key lands on a whole frame, so the exporter keeps each loop's last key and
#                       loops close. Without it the scene stays at Blender's 24.
#   --start-at-zero     every animation starts at 0 s in the file. Tripo's clips start one frame in, which an
#                       engine plays as a held first frame, a small stall at each loop.
# Order: import, retarget, push, hands on every clip, chalk (made from the idle as the hands step leaves it,
# so each chalk action starts and ends on the idle's first frame) with its chalk hold, the hand pose clips
# and sockets, NLA tracks, scale, export.
#
# Run: Blender -b --factory-startup --python tools/art/character_kit.py -- \
#        --height METRES --out OUT.glb [--push] [--fps 30] [--start-at-zero] [--hands] [--chalk] \
#        [--retarget SRC.glb ... [--retarget-actions a,b,c]] FIRST.glb [MORE.glb ...]
# art/3d/characters/README.md has the exact commands for the game's character files.
import argparse
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.dont_write_bytecode = True  # no __pycache__ in tools/art from the modules below
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # tools/art: retarget, hands, gestures

p = argparse.ArgumentParser()
p.add_argument("--height", type=float, required=True, help="standing height in metres, rest pose")
p.add_argument("--out", required=True)
p.add_argument("--push", action="store_true", help="add a 'push' cycle made from the 'walk' action")
p.add_argument("--fps", type=int, default=0, help="scene frame rate before importing (30 keeps every Tripo key)")
p.add_argument("--start-at-zero", action="store_true", help="every animation starts at 0 s in the file")
p.add_argument("--retarget", action="append", default=[], metavar="SRC.glb",
               help="rig-v1.0 file of this character whose animations are carried onto the first file's skeleton")
p.add_argument("--retarget-actions", default="", metavar="a,b,c",
               help="only these animations from the --retarget files (default: every one not already here)")
p.add_argument("--hands", action="store_true",
               help="natural hands on every action, hand weight fix, hand_* pose clips and palm/pinch sockets")
p.add_argument("--chalk", action="store_true", help="add Rafi's chalk gestures (needs --hands)")
p.add_argument("--only", default="", metavar="a,b,c",
               help="for test builds: keep only these animations (the hand pose clips and chalk gestures still come)")
p.add_argument("sources", nargs="+")
args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
if args.chalk and not args.hands:
    p.error("--chalk needs --hands: the chalk hold comes from the hand system")
if args.retarget_actions and not args.retarget:
    p.error("--retarget-actions needs --retarget")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
if args.fps:
    scene.render.fps = args.fps
    scene.render.fps_base = 1.0


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


objs = import_glb(args.sources[0])
arm = next(o for o in objs if o.type == "ARMATURE")
for extra in args.sources[1:]:
    new = import_glb(extra)  # keep its actions, drop its copy of the mesh and skeleton
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)

# Older-rig animations carried onto this skeleton; retarget_file removes everything its import brought
carried = set()
if args.retarget:
    import retarget
    before = {a.name for a in bpy.data.actions}
    wanted = [n for n in args.retarget_actions.split(",") if n] or None
    for path in args.retarget:
        retarget.retarget_file(path, arm, wanted, skip_existing=True)
    have = {retarget.base_name(a.name) for a in bpy.data.actions}
    missing = [n for n in wanted or () if n not in have]
    if missing:
        raise SystemExit(f"--retarget-actions: no source has {missing}")
    carried = {a.name for a in bpy.data.actions} - before

for pb in arm.pose.bones:
    pb.custom_shape = None
for o in list(bpy.data.objects):
    if o.type == "MESH" and o.parent is None and o.name.startswith("Icosphere"):
        bpy.data.objects.remove(o, do_unlink=True)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]


def rest_height():
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    lo, hi = math.inf, -math.inf
    for o in meshes:
        ev = o.evaluated_get(deps)
        me = ev.to_mesh()
        for v in me.vertices:
            z = (ev.matrix_world @ v.co).z
            lo, hi = min(lo, z), max(hi, z)
        ev.to_mesh_clear()
    arm.data.pose_position = "POSE"
    return hi - lo


def turn_about(pb, axis, angle):
    """Rotate a pose bone about an armature-space axis through its head."""
    head = pb.matrix.translation.copy()
    r = Matrix.Rotation(angle, 4, axis)
    pb.matrix = Matrix.Translation(head) @ r @ Matrix.Translation(-head) @ pb.matrix
    bpy.context.view_layer.update()


def aim(pb, direction):
    """Turn a pose bone so it points along an armature-space direction, keeping its head in place."""
    head = pb.matrix.translation.copy()
    y = (pb.matrix.to_3x3() @ Vector((0, 1, 0))).normalized()
    r = y.rotation_difference(direction.normalized()).to_matrix().to_4x4()
    pb.matrix = Matrix.Translation(head) @ r @ Matrix.Translation(-head) @ pb.matrix
    bpy.context.view_layer.update()


PUSH_LEAN = 36.0      # degrees the spine leans into the push (over Waist, Spine01, Spine02)
PUSH_HEAD = -42.0     # degrees the head turns back up, so the eyes look ahead over the hands
PUSH_STRIDE = 0.6     # share of the walk's step length (a push takes short, heavy steps)
PUSH_BACK_M = 0.20    # metres the feet step further back than the walk's (the legs drive from behind)


def two_bone(S, E0, T, L1, L2):
    """Middle joint and reached end for a two-bone chain from S toward T, bending on the side of E0 (clamped
    just short of straight)."""
    d = T - S
    dist = max(d.length, 1e-9)
    ax = d / dist
    reach = min(max(dist, abs(L1 - L2) * 1.001), (L1 + L2) * 0.9995)
    pole = E0 - S
    pole = pole - ax * pole.dot(ax)
    if pole.length < 1e-6:
        pole = Vector((1.0, 0.0, 0.0)) - ax * ax.x
    pole.normalize()
    a = (L1 * L1 - L2 * L2 + reach * reach) / (2.0 * reach)
    h = math.sqrt(max(L1 * L1 - a * a, 0.0))
    return S + ax * a + pole * h, S + ax * reach


def place_leg(side, target):
    """Put a leg's ankle at an armature-space point (thigh and calf turned, the foot keeps its own world
    rotation, so a planted sole stays flat)."""
    bones = arm.pose.bones
    th, ca, ft = bones[f"{side}_Thigh"], bones[f"{side}_Calf"], bones[f"{side}_Foot"]
    S, E0, W0 = th.head.copy(), ca.head.copy(), ft.head.copy()
    Rf = ft.matrix.to_3x3().copy()
    L1, L2 = (E0 - S).length, (W0 - E0).length
    E, Wc = two_bone(S, E0, target, L1, L2)
    r1 = (E0 - S).rotation_difference(E - S)
    th.matrix = Matrix.Translation(S) @ r1.to_matrix().to_4x4() @ Matrix.Translation(-S) @ th.matrix
    bpy.context.view_layer.update()
    W1 = ft.head.copy()
    r2 = (W1 - E).rotation_difference(Wc - E)
    ca.matrix = Matrix.Translation(E) @ r2.to_matrix().to_4x4() @ Matrix.Translation(-E) @ ca.matrix
    bpy.context.view_layer.update()
    ft.matrix = Matrix.LocRotScale(ft.head.copy(), Rf.to_quaternion(), None)
    bpy.context.view_layer.update()


def make_push(walk, slow=1.35):
    """A push cycle made from the walk: the walk's legs, slowed, taking shorter steps further back (leg IK, the
    soles keep the walk's ground contact), the spine leaning PUSH_LEAN into the push, the head up, and the
    arms reaching forward with the elbows down and bent and the hands up, ready for the hand system, which
    plants both palms on an upright surface in front of the head and feet and solves the arms onto it
    (hands.py, behaviour "push": contact "wall").

    Tripo characters face +X with +Y to their left and +Z up.
    """
    bones = arm.pose.bones
    names = [pb.name for pb in bones]
    f0, f1 = walk.frame_range
    steps = int(round((f1 - f0) * slow))
    ad = arm.animation_data
    # the walk's ankle positions over the whole cycle: their mid-point along x is where the steps are centred
    xs = []
    ad.action = walk
    for i in range(steps + 1):
        src = f0 + (f1 - f0) * i / steps
        scene.frame_set(int(src), subframe=src - int(src))
        xs += [bones[f"{s}_Foot"].head.x for s in ("L", "R")]
    xc = 0.5 * (min(xs) + max(xs))
    back = PUSH_BACK_M / max(1e-9, arm.matrix_world.to_scale().z * (args.height / rest_height()))
    poses = []
    for i in range(steps + 1):
        src = f0 + (f1 - f0) * i / steps  # the whole walk, so the push ends where it starts and loops
        ad.action = walk
        scene.frame_set(int(src), subframe=src - int(src))
        ad.action = None  # keep the walk's pose; the changes below go on top of it
        ankles = {s: bones[f"{s}_Foot"].head.copy() for s in ("L", "R")}
        goals = {s: Vector((xc + (p0.x - xc) * PUSH_STRIDE - back, p0.y, p0.z)) for s, p0 in ankles.items()}
        # the hips sink as far as a leg stepping further back needs, so each knee keeps a little bend
        drop = 0.0
        for s, g in goals.items():
            S = bones[f"{s}_Thigh"].head
            L = (bones[f"{s}_Calf"].head - S).length + (bones[f"{s}_Foot"].head - bones[f"{s}_Calf"].head).length
            R2 = (0.985 * L) ** 2 - (g.x - S.x) ** 2 - (g.y - S.y) ** 2
            if R2 > 0:
                drop = max(drop, -math.sqrt(R2) - (g.z - S.z))
        if drop > 0:
            hip = bones["Hip"]
            hip.matrix = Matrix.Translation((0.0, 0.0, -drop)) @ hip.matrix
            bpy.context.view_layer.update()
        for s, g in goals.items():
            place_leg(s, g)
        effort = math.sin(4 * math.pi * i / steps)  # one small surge per step
        lean = math.radians(PUSH_LEAN + 2 * effort)
        for b in ("Waist", "Spine01", "Spine02"):
            turn_about(bones[b], Vector((0, 1, 0)), lean / 3)
        turn_about(bones["Head"], Vector((0, 1, 0)), math.radians(PUSH_HEAD))
        for side, s in (("L", 1), ("R", -1)):   # a start for the arm solve: elbows down and a little out
            aim(bones[f"{side}_Upperarm"], Vector((0.75, 0.2 * s, -0.62)))
            aim(bones[f"{side}_Forearm"], Vector((0.8, -0.1 * s, 0.55)))
            aim(bones[f"{side}_Hand"], Vector((0.0, 0.25 * s, 1.0)))
        poses.append({n: (bones[n].location.copy(), bones[n].rotation_quaternion.copy()) for n in names})
    push = bpy.data.actions.new("push")
    ad.action = push
    for i, pose in enumerate(poses):
        frame = round(f0) + i  # whole frames, so the exporter keeps the first and last key
        for n, (loc, rot) in pose.items():
            pb = bones[n]
            pb.location = loc
            pb.rotation_quaternion = rot
            pb.keyframe_insert("location", frame=frame, group=n)
            pb.keyframe_insert("rotation_quaternion", frame=frame, group=n)
    return push


if not arm.animation_data:
    arm.animation_data_create()
for pb in arm.pose.bones:
    pb.rotation_mode = "QUATERNION"
actions = list(bpy.data.actions)
if args.push:
    walk = next(a for a in actions if a.name == "walk")
    actions.append(make_push(walk))
if args.only:
    keep = set(args.only.split(","))
    actions = [a for a in actions if a.name in keep or (args.chalk and a.name == "idle")]

# Hands on every clip. apply() also turns the upper arms where a hand would sink into the body, so it must be
# the last step that writes keys into an action.
if args.hands:
    import hands
    hands.fix_pivots(arm, final_height=args.height)
    rig = hands.analyze(arm, final_height=args.height)
    hands.fix_weights(arm, rig)
    for act in actions:
        hands.apply(arm, act, rig=rig)
    # No arm skin inside the head (the critics' ray-parity test, every whole frame): a clip carried over from
    # another rig stops the build if any is; any other clip is reported
    inside = []
    for act in actions:
        res = hands.head_check(arm, act, rig)
        if res:
            print("HEAD_CHECK", act.name, {s: f"{c} vertices at f{f:g}, {d:.1f} cm deep, {n} frames"
                                           for s, (c, f, d, n) in sorted(res.items())})
            if act.name in carried:
                inside.append(act.name)
    if inside and args.only:   # a test build still writes its file, to look at
        print(f"HEAD_CHECK: arm skin inside the head in {inside}; a full build would stop here")
    elif inside:
        raise SystemExit(f"arm skin inside the head in {inside} (HEAD_CHECK lines above)")

# Chalk gestures, made from the idle as the hands step left it, then given the chalk hold. The hand system's
# keep-out turn stays off for them: it could pull the chalk off its strokes.
if args.chalk:
    import gestures
    gestures.CHALK.update(hands.chalk_spec(rig))  # the chalk where the hand system's pinch holds it
    chalk = gestures.make_chalk_actions(arm, height=args.height)
    for act in chalk:
        hands.apply(arm, act, behavior=dict(hands.behavior_for(act.name), clear=False), rig=rig)
    actions += chalk

if args.hands:
    actions += hands.add_pose_actions(arm, rig)
    hands.add_sockets(arm, rig)

# Every action on its own muted NLA track, so the exporter writes each as a separate animation
ad = arm.animation_data
ad.action = None
for tr in list(ad.nla_tracks):
    ad.nla_tracks.remove(tr)
for act in actions:
    tr = ad.nla_tracks.new()
    tr.name = act.name
    strip = tr.strips.new(act.name, int(act.frame_range[0]), act)
    if hasattr(strip, "action_slot") and len(getattr(act, "slots", ())):
        strip.action_slot = act.slots[0]  # actions from the merged files were made for another armature
    tr.mute = True

if args.hands:
    hands.check_twin_weights(arm, meshes)  # stops the build if coincident skin vertices would tear apart
h = rest_height()
s = args.height / h
arm.scale = (s, s, s)
bpy.context.view_layer.update()
print("CHARACTER", args.out, "rest height", round(h, 4), "scale", round(s, 4), "fps", scene.render.fps,
      "actions", [a.name for a in actions])

bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
for o in meshes:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=args.out, export_format="GLB", use_selection=True,
                          export_animations=True, export_animation_mode="ACTIONS",
                          export_force_sampling=True, export_yup=True,
                          export_anim_slide_to_zero=args.start_at_zero,
                          export_extras=args.chalk)  # the chalk actions' timing, as their extras
