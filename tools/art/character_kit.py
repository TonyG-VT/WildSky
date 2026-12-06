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
#   --knuckles S,MM     with --hands: knuckle pivots moved into the palm until each finger's first segment is S of
#                       the wrist-to-knuckle length (at most MM millimetres), and the skin over each moved knuckle
#                       given a bend zone, for a hand whose fingers otherwise bend at the webs (hands.fix_pivots).
#   --wrist-loop MM     with --hands: one more edge loop round each forearm MM millimetres before the wrist joint
#                       (hands.add_wrist_loops), before the weight fix, which gives it and its neighbours the hand
#                       shares of hands.WRIST_LOOP_SHARES, for a forearm whose skin has too few rings near the wrist
#                       to bend there smoothly (Rafi's: 8).
#   --chalk             Rafi's chalk gestures chalk_mark, chalk_cross and chalk_write (gestures.py). Needs
#                       --hands: only the hand system gives them the chalk hold. Their timing (chalk_touch_s,
#                       chalk_lift_s, chalk_show_s, chalk_hide_s, chalk_pinch_s, chalk_seconds,
#                       chalk_board_anchor_m) goes in the file as each one's extras.
#   --chalk-station     (2026-12-06) Rafi's chalk station beside the board (gestures.make_station_actions):
#                       chalk_take, chalk_hold, chalk_mark_01 .. chalk_mark_10 and chalk_put, for a spot at the board's
#                       right end where he stands for the whole lesson. Needs --hands. Each clip gets feet's standing
#                       record and the chalk hold, as --chalk's do; the station (his origin and turn in the board's
#                       frame), the strokes and the timing go in each clip's extras. --chalk can come with it.
#   --fps N             the scene's frame rate, set before importing. Tripo keys its clips 30 times a second;
#                       at 30 every key lands on a whole frame, so the exporter keeps each loop's last key and
#                       loops close. Without it the scene stays at Blender's 24.
#   --start-at-zero     every animation starts at 0 s in the file. Tripo's clips start one frame in, which an
#                       engine plays as a held first frame, a small stall at each loop.
#   --fix-straps        a strap modelled as a ridge in a jacket's surface whose texture shows jacket patches on it
#                       (Skywright's crossbody strap across the back): the patches inside the strap's faces
#                       repainted leather in the base-colour texture (fix_straps; the mesh is not changed).
#   --fix-gloves        a fingerless glove whose texture shows bare skin on its palm (Skywright's right palm, a
#                       small spot on the left): those texels repainted leather in the base-colour texture, its
#                       scuffs kept (fix_gloves; the mesh is not changed).
#   --only a,b,c        test builds only: keep just these animations (and the idle with --chalk); the hand pose
#                       clips and chalk gestures still come, and HEAD_CHECK, HELD_WRIST_CHECK and GROUND_CHECK
#                       report instead of stopping.
# Order: import, retarget, straps, gloves, push, hands (fix_pivots: the finger joints where the skin bends; analyze; the hand
# weight fix; hands on every clip), HEAD_CHECK (a carried-over clip with arm skin inside the head stops the
# build), LEDGE_CHECK (a climb given a ledge: skin past its lip and inside it, where the feet end), HAND_HAIR_CHECK
# (hand and finger skin in the head and hair, reported), HELD_WRIST_CHECK and GROUND_CHECK (a held wrist bent back
# past hands.HELD_EXT_MAX, or a fall's settled body off the ground, stops the build), chalk (made from the idle as the hands step leaves it, so each chalk action starts and ends on the
# idle's first frame) with its chalk hold, the hand pose clips and sockets, NLA tracks, the twin-weight check
# (stops the build if coincident skin vertices carry different weights), scale, export.
#
# Run: Blender -b --factory-startup --python tools/art/character_kit.py -- \
#        --height METRES --out OUT.glb [--push] [--fps 30] [--start-at-zero] [--fix-straps] [--fix-gloves] \
#        [--hands] [--chalk] \
#        [--retarget SRC.glb ... [--retarget-actions a,b,c]] [--only a,b,c] FIRST.glb [MORE.glb ...]
# art/3d/characters/README.md has the exact commands for the game's character files.
#
# Changes 2026-11-02 (hands fix round 4, the lead's rulings H1-H14):
# - The round-4 checks after the hands and chalk (HAND_BODY_CHECK, FINGER_MOTION_CHECK, IDLE_ARM_CHECK and
#   KNEE_CHECK stop a full build; ARM_HAIR_CHECK reports), from hands.py (rulings H1, H2, H3, H4, H13).
# - --fix-gloves (ruling H11): the bare skin Tripo baked into the Skywright's glove palms painted leather
#   (fix_gloves). fix_straps and fix_gloves now only repaint; store_repainted stores each repainted texture
#   once (JPEG) and packs it, after both.
#
# Changes 2026-11-05 (hands fix round 4, ruling H3): the chalk gestures get the hand system's keep-out on the
# left arm (hands.BEHAVIORS' clear_sides) instead of none (clear=False is no longer passed): Rafi's left hand
# rested 0.8 mm into his thigh as he bent to the chalk tray.
#
# Changes 2026-11-05 (hands fix round 5):
# - --wrist-loop MM (deform-r4-1): Rafi's forearms had no skin 0-12 mm (left) and 0-16 mm (right) before the wrist,
#   so a strong back-bend folded the ring 2 cm up the arm. The loop goes in before the weight fix.
# - HAND_BODY_CHECK also counts the other arm's hand and forearm (contact-r5-2: hands.HAND_OTHER_MAX_MM, where the
#   behaviour's other_arm is on, every clip but the clap) and the chalk tray (contact-r5-1: any skin inside it,
#   hands.HAND_TRAY_MAX_MM).
# - KNEE_CHECK also tests each knee's direction against the source knee's (motion5-1: hands.KNEE_DIR_MAX and
#   KNEE_DIR_STEP), the thigh's roll against the pelvis (hands.THIGH_ROLL_MAX) and the crotch's skin (deform-r5-1:
#   its shortest edge and turned-over triangles against the source's).
# - New WRIST_RING_CHECK (deform-r4-1) and WRIST_MOTION_CHECK (anat-r5-3, anat-r5-4), below.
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
p.add_argument("--chalk-station", action="store_true",
               help="add Rafi's chalk station clips: chalk_take, chalk_hold, chalk_mark_01..10, chalk_put (needs --hands)")
p.add_argument("--knuckles", default="", metavar="SHARE,MAX_MM",
               help="with --hands: knuckle pivots moved into the palm until each finger's first segment is SHARE of "
                    "the wrist-to-knuckle length, at most MAX_MM (hands.fix_pivots), with bend zones in the weights")
p.add_argument("--wrist-loop", type=float, default=0.0, metavar="MM",
               help="with --hands: one more edge loop round each forearm MM before the wrist joint, before the weight "
                    "fix, which gives it and its neighbours the hand shares of hands.WRIST_LOOP_SHARES "
                    "(hands.add_wrist_loops)")
p.add_argument("--fix-straps", action="store_true",
               help="jacket-coloured patches inside a strap's faces on the back repainted leather in the "
                    "base-colour texture (fix_straps)")
p.add_argument("--fix-gloves", action="store_true",
               help="skin-coloured texels on a fingerless glove's palm repainted leather in the base-colour texture "
                    "(fix_gloves)")
p.add_argument("--only", default="", metavar="a,b,c",
               help="for test builds: keep only these animations (the hand pose clips and chalk gestures still come)")
p.add_argument("--parts", action="store_true",
               help="part weights from the character's part map (segment.py): boots bend only at the ball crease, "
                    "hard parts stay rigid")
p.add_argument("--part-attribute", action="store_true",
               help="also export the part labels: vertex attribute _PART, names in the mesh extras 'part_names'")
p.add_argument("--feet", action="store_true",
               help="natural feet on every action (feet.py), and OUT.motion.json beside the GLB for engines")
p.add_argument("--feet-kinds", default="", metavar="a=kind,b=kind",
               help="feet: an action's kind (cycle, standing, seated, turn, jump, fall, climb, other; keep: leave "
                    "as is)")
p.add_argument("sources", nargs="+")
args = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
if args.chalk and not args.hands:
    p.error("--chalk needs --hands: the chalk hold comes from the hand system")
if args.chalk_station and not args.hands:
    p.error("--chalk-station needs --hands: the chalk hold comes from the hand system")
if args.knuckles and (not args.hands or len(args.knuckles.split(",")) != 2):
    p.error("--knuckles SHARE,MAX_MM needs --hands")
if args.wrist_loop and not args.hands:
    p.error("--wrist-loop MM needs --hands")
if args.retarget_actions and not args.retarget:
    p.error("--retarget-actions needs --retarget")
if args.part_attribute and not args.parts:
    p.error("--part-attribute needs --parts")
if args.feet_kinds and not args.feet:
    p.error("--feet-kinds needs --feet")
if args.feet and not args.parts:
    p.error("--feet needs --parts: feet plans each boot's roll on the part-weighted boot (without it check_records "
            "stops the build)")
feet_kinds = {}
if args.feet:
    import feet
    for kv in [x for x in args.feet_kinds.split(",") if x]:
        name, eq, kind = kv.partition("=")
        if not eq or not name or kind not in feet.KINDS:
            p.error(f"--feet-kinds: {kv!r} is not NAME=KIND with KIND one of {', '.join(feet.KINDS)}")
        feet_kinds[name] = kind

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
native = [a.name for a in bpy.data.actions]  # the first files' own clips: they set the rig's foot offsets

# Part weights, right after the import and before retarget (retarget.py aims the carried-over feet at the boots'
# Foot and ToeBase weights, so it must see the final ones). Each boot bends only at the ball crease, each hard
# part keeps one set of weights (it doesn't bend on its own). Hand and finger vertices never change. No vertex
# groups are added: fix_straps, later, takes each vertex's strongest vertex group for a bone.
if args.parts:
    import segment
    pm = segment.part_map_for(args.sources[0])  # the character's parts.json, found from its build file
    if not pm:
        raise SystemExit(f"--parts: no part map for {args.sources[0]} (segment.py's CHARACTERS names each "
                         "character's rig v3.0 build file; a rig v1.0 file has none)")
    skin = [o for o in bpy.data.objects if o.type == "MESH"
            and not (o.parent is None and o.name.startswith("Icosphere"))]  # not Blender's bone-shape sphere
    segment.apply_parts(arm, skin, pm, args.height, add_groups=False, add_attribute=args.part_attribute)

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


STRAP_SKIP = ("Hand", "Forearm", "Thumb", "Index", "Mid", "Ring", "Pinky", "Head", "Neck", "Calf", "Foot", "Toe")
STRAP_FRONT_M = 0.03     # metres in front of the spine that the strap is looked for (the back and the sides)
STRAP_NEAR_M = 0.015     # metres from leather-coloured skin that the strap's ridge is looked for
STRAP_SMOOTH_M = 0.025   # metres: the radius the body's surface is averaged over, to see the ridge stand out
STRAP_RISE_M = 0.001     # metres the skin stands out of that averaged surface on the strap's ridge
STRAP_HIP_M = 0.05       # metres above the hip joints that the strap is looked for (below are the trousers)
STRAP_SHARE = 0.5        # share of a ridge face's texels that must be leather for the face to be the strap's
STRAP_FILL_N = 24        # leather texels whose median colour fills each patch texel
STRAP_RIM_M = 0.002      # metres from a patch that leather texels are not used to fill it (a patch's rim is dark)
STRAP_JPEG_Q = 92        # JPEG quality the repainted texture is stored at


def fix_straps():
    """A crossbody strap's faces on the back painted all leather. Tripo models the Skywright's crossbody strap
    as a low ridge in the jacket's surface, a strip of long thin faces, and bakes its texture with blue jacket
    patches inside those faces: zig-zag patches along its whole run across the back, at rest and in every clip
    (a texture fault: the mesh is clean). The strap's faces are found on the back of the torso and hips
    (behind the spine or at most STRAP_FRONT_M in front of it, not facing forward, more than STRAP_HIP_M above the
    hip joints, and not skin of the hands, forearms, head, neck or lower legs, STRAP_SKIP): faces with
    a corner on the ridge (skin near leather-coloured skin, base colour red well above blue, within STRAP_NEAR_M,
    standing STRAP_RISE_M or more out of the surface averaged over STRAP_SMOOTH_M), or with a corner within
    STRAP_NEAR_M of it, and at least STRAP_SHARE of their texels leather-coloured, and the faces there baked all
    jacket that share two or more edges with those. Every other texel in those faces is repainted with the
    median colour of the STRAP_FILL_N nearest leather texels on them (nearest on the body, leaving out those
    within STRAP_RIM_M of a patch, whose bake is dark); store_repainted stores the texture again (JPEG,
    STRAP_JPEG_Q). The mesh and its weights are not changed. Returns a report line."""
    import numpy as np
    from mathutils.kdtree import KDTree
    mpu = args.height / rest_height()
    hips = [arm.matrix_world @ arm.data.bones[f"{x}_Thigh"].head_local for x in "LR"] if all(
        f"{x}_Thigh" in arm.data.bones for x in "LR") and "Spine01" in arm.data.bones else None
    notes = []
    for o in meshes:
        me = o.data
        nv = len(me.vertices)
        img = None
        for mat in me.materials:
            for n in (mat.node_tree.nodes if mat and mat.node_tree else ()):
                if n.type == "TEX_IMAGE" and n.image is not None and any(
                        lk.to_socket.name == "Base Color" for lk in n.outputs["Color"].links):
                    img = n.image
        if img is None or nv == 0 or me.uv_layers.active is None or hips is None:
            continue
        W, H = img.size
        px = np.empty(W * H * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(H, W, 4)
        uv = np.empty(len(me.loops) * 2)
        me.uv_layers.active.data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        lx = np.clip(uv[:, 0] % 1.0 * W, 0, W - 1).astype(int)
        ly = np.clip(uv[:, 1] % 1.0 * H, 0, H - 1).astype(int)
        lc = px[ly, lx, :3]
        is_leather = lambda c: (c[..., 0] > c[..., 2] + 0.06) & (c[..., 0] > 0.12)   # noqa: E731
        lv = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get("vertex_index", lv)
        co = np.empty(nv * 3)
        me.vertices.foreach_get("co", co)
        nrm = np.empty(nv * 3)
        me.vertices.foreach_get("normal", nrm)
        M = np.array(o.matrix_world)
        P = (co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]) * mpu
        N = nrm.reshape(-1, 3) @ M[:3, :3].T
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
        z_hips = max(h.z for h in hips) * mpu
        gname = {g.index: g.name for g in o.vertex_groups}
        x_spine = (arm.matrix_world @ arm.data.bones["Spine01"].head_local).x * mpu
        body = np.array([not any(k in max(((g.weight, gname.get(g.group, "")) for g in v.groups), default=(0, ""))[1]
                                 for k in STRAP_SKIP) for v in me.vertices])
        body &= (P[:, 0] < x_spine + STRAP_FRONT_M) & (N[:, 0] < 0.3) & (P[:, 2] > z_hips + STRAP_HIP_M)   # +X forward
        leather_v = np.zeros(nv, dtype=bool)
        leather_v[lv[is_leather(lc)]] = True
        ids = np.nonzero(body)[0]
        lk = np.nonzero(body & leather_v)[0]
        if len(ids) < 8 or not len(lk):
            continue
        kd = KDTree(len(ids))
        for k, i in enumerate(ids):
            kd.insert(P[i], k)
        kd.balance()
        kl = KDTree(len(lk))
        for k, i in enumerate(lk):
            kl.insert(P[i], k)
        kl.balance()
        ridge = np.zeros(nv, dtype=bool)    # skin near the leather standing out of the averaged surface
        for i in ids:
            if kl.find(P[i])[2] <= STRAP_NEAR_M:
                near = [ids[k] for _, k, _ in kd.find_range(P[i], STRAP_SMOOTH_M)]
                ridge[i] = len(near) >= 8 and float((P[i] - P[near].mean(axis=0)) @ N[i]) >= STRAP_RISE_M
        rid = np.nonzero(ridge)[0]
        if not len(rid):
            continue
        kr = KDTree(len(rid))
        for k, i in enumerate(rid):
            kr.insert(P[i], k)
        kr.balance()
        by_ridge = np.array([body[i] and kr.find(P[i])[2] <= STRAP_NEAR_M for i in range(nv)])   # on it or beside it
        # texels of the faces on the ridge, placed on the body, by face
        TX, TY, TP, TF = [], [], [], []
        for poly in me.polygons:
            pv = list(poly.vertices)
            if not body[pv].all() or not by_ridge[pv].any():
                continue
            li = list(poly.loop_indices)
            for k in range(1, len(pv) - 1):
                tri = (0, k, k + 1)
                q = np.array([[uv[li[j], 0] * W, uv[li[j], 1] * H] for j in tri])
                x0, y0 = np.floor(q.min(axis=0)).astype(int)
                x1, y1 = np.ceil(q.max(axis=0)).astype(int)
                if x1 - x0 > 3000 or y1 - y0 > 3000:
                    continue
                gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
                gx, gy = gx.ravel(), gy.ravel()
                v0, v1 = q[1] - q[0], q[2] - q[0]
                den = v0[0] * v1[1] - v0[1] * v1[0]
                if abs(den) < 1e-9:
                    continue
                r = np.stack([gx + 0.5, gy + 0.5], axis=1) - q[0]
                l1 = (r[:, 0] * v1[1] - r[:, 1] * v1[0]) / den
                l2 = (v0[0] * r[:, 1] - v0[1] * r[:, 0]) / den
                bc = np.stack([1.0 - l1 - l2, l1, l2], axis=1)
                size = max(np.linalg.norm(v0), np.linalg.norm(v1), 1.0)
                keep = (bc.min(axis=1) >= -0.5 / size) & (gx >= 0) & (gx < W) & (gy >= 0) & (gy < H)
                if not keep.any():
                    continue
                bc = np.clip(bc[keep], 0.0, None)
                bc /= bc.sum(axis=1, keepdims=True)
                TX.append(gx[keep])
                TY.append(gy[keep])
                TP.append(bc @ P[[pv[j] for j in tri]])
                TF.append(np.full(int(keep.sum()), poly.index))
        if not TX:
            continue
        TX, TY, TP, TF = (np.concatenate(x) for x in (TX, TY, TP, TF))
        tl = is_leather(px[TY, TX, :3])
        faces, inv = np.unique(TF, return_inverse=True)
        share = np.bincount(inv, weights=tl.astype(float)) / np.bincount(inv)
        on = share >= STRAP_SHARE
        # a face of the strip baked all jacket: two or more of its edges shared with the strap's faces
        by_edge = {}
        for k, f in enumerate(faces):
            for ek in me.polygons[int(f)].edge_keys:
                by_edge.setdefault(ek, []).append(k)
        held = np.array([not on[k] and sum(on[g] for ek in me.polygons[int(f)].edge_keys for g in by_edge[ek]
                                           if g != k) >= 2 for k, f in enumerate(faces)], dtype=bool)
        strap = (on | held)[inv]
        _, first = np.unique(TY.astype(np.int64) * W + TX, return_index=True)   # each texel once
        once = np.zeros(len(TX), dtype=bool)
        once[first] = True
        src = np.nonzero(strap & tl & once)[0]
        bad = np.nonzero(strap & ~tl & once)[0]
        if len(src) < 100:
            continue
        if len(bad):     # fill from leather away from the patches' dark rims
            kb = KDTree(len(bad))
            for k, j in enumerate(bad):
                kb.insert(TP[j], k)
            kb.balance()
            inner = np.array([kb.find(TP[j])[2] >= STRAP_RIM_M for j in src], dtype=bool)
            if inner.sum() >= 100:
                src = src[inner]
        kt = KDTree(len(src))
        for k, j in enumerate(src):
            kt.insert(TP[j], k)
        kt.balance()
        for j in bad:
            near = [src[k] for _, k, _ in kt.find_n(TP[j], STRAP_FILL_N)]
            px[TY[j], TX[j], :3] = np.median(px[TY[near], TX[near], :3], axis=0)
        img.pixels.foreach_set(px.ravel())
        img.update()
        if img not in REPAINTED:
            REPAINTED.append(img)
        notes.append(f"{o.name}: strap {int(on.sum())} + {int(held.sum())} of {len(faces)} ridge faces on the back; "
                     f"{len(bad)} of their {len(src) + len(bad)} texels repainted leather")
    msg = "FIX_STRAPS " + ("; ".join(notes) if notes else "no strap found")
    print(msg)
    return msg


REPAINTED = []   # base-colour images fix_straps and fix_gloves repainted, for store_repainted


def store_repainted():
    """Each repainted base-colour image stored again (JPEG, STRAP_JPEG_Q) and packed in its place, once after
    every texture fix: the exporter writes a packed image's own bytes, not its edited pixels."""
    import shutil
    import tempfile
    for img in REPAINTED:
        name = img.name
        tmp = tempfile.mkdtemp()
        path = os.path.join(tmp, f"{name}.jpg")
        img.file_format = "JPEG"
        img.save(filepath=path, quality=STRAP_JPEG_Q)
        new_img = bpy.data.images.load(path)
        new_img.pack()
        new_img.colorspace_settings.name = img.colorspace_settings.name
        img.user_remap(new_img)
        bpy.data.images.remove(img)
        new_img.name = name
        shutil.rmtree(tmp, ignore_errors=True)
    REPAINTED.clear()


def face_texels(me, uv, W, H, P, polys):
    """The texels of a W x H texture that the faces `polys` of mesh me cover (uv: its loops' UVs), with the
    point on the faces each one maps to (P: the vertices' positions): (x, y, position, face index) arrays."""
    import numpy as np
    TX, TY, TP, TF = [], [], [], []
    for poly in polys:
        pv = list(poly.vertices)
        li = list(poly.loop_indices)
        for k in range(1, len(pv) - 1):
            tri = (0, k, k + 1)
            q = np.array([[uv[li[j], 0] * W, uv[li[j], 1] * H] for j in tri])
            x0, y0 = np.floor(q.min(axis=0)).astype(int)
            x1, y1 = np.ceil(q.max(axis=0)).astype(int)
            if x1 - x0 > 3000 or y1 - y0 > 3000:
                continue
            gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
            gx, gy = gx.ravel(), gy.ravel()
            v0, v1 = q[1] - q[0], q[2] - q[0]
            den = v0[0] * v1[1] - v0[1] * v1[0]
            if abs(den) < 1e-9:
                continue
            r = np.stack([gx + 0.5, gy + 0.5], axis=1) - q[0]
            l1 = (r[:, 0] * v1[1] - r[:, 1] * v1[0]) / den
            l2 = (v0[0] * r[:, 1] - v0[1] * r[:, 0]) / den
            bc = np.stack([1.0 - l1 - l2, l1, l2], axis=1)
            size = max(np.linalg.norm(v0), np.linalg.norm(v1), 1.0)
            keep = (bc.min(axis=1) >= -0.5 / size) & (gx >= 0) & (gx < W) & (gy >= 0) & (gy < H)
            if not keep.any():
                continue
            bc = np.clip(bc[keep], 0.0, None)
            bc /= bc.sum(axis=1, keepdims=True)
            TX.append(gx[keep])
            TY.append(gy[keep])
            TP.append(bc @ P[[pv[j] for j in tri]])
            TF.append(np.full(int(keep.sum()), poly.index))
    if not TX:
        return None
    return tuple(np.concatenate(x) for x in (TX, TY, TP, TF))


GLOVE_SKIN_LUMA = 0.40   # base-colour luma (sRGB, Rec. 601) at or above which a texel of a glove is bare skin
GLOVE_SPOT_LUMA = 0.34   # ... or at or above this with skin's hue (green at least GLOVE_SPOT_GR of red): a small spot
GLOVE_SPOT_GR = 0.56     # (the leather's lightest scuffs are browner: green about half of red)
GLOVE_LEATHER = 0.6      # share of a hand's own texels that must be leather for it to be a gloved hand
GLOVE_LINK_M = 0.001     # metres between skin texels that count as one patch
GLOVE_FILL_N = 24        # leather texels whose median colour fills each skin texel
GLOVE_RIM_M = 0.0015     # metres from the skin that leather texels are not used to fill it (the bake blends there)
GLOVE_BONES = ("Hand", "Thumb1", "Index1", "Mid1", "Ring1", "Pinky1")   # the bones the glove covers (in part)


def fix_gloves():
    """Skin showing through a fingerless glove painted leather (ruling H11, 2026-11-02: Tripo baked bare skin
    into the Skywright's right glove palm, a streak from the index finger's base toward the web of the thumb,
    and a small spot into the left one, at rest and in every clip; it reads as a texture fault, not wear). On
    each side, the faces whose corners are all mostly on the bones the glove covers (GLOVE_BONES: the hand and
    each digit's first bone) are found in the base-colour texture (face_texels). Where at least GLOVE_LEATHER of
    their texels are leather (a gloved hand), the ones lighter than GLOVE_SKIN_LUMA, or than GLOVE_SPOT_LUMA with
    skin's hue (GLOVE_SPOT_GR), are skin. Skin joined (texels within GLOVE_LINK_M of each other, on the body) to
    the skin of the faces beyond the glove (the bare fingers, the thumb's end and the wrist below the cuff) is
    bare by design and stays; every other patch is repainted with the median colour of the GLOVE_FILL_N
    nearest leather texels on the glove (nearest on the body, leaving out those within GLOVE_RIM_M of the patch,
    where the bake blends into it). Every leather texel, its lighter scuffs included, stays as it was;
    store_repainted stores the texture. The mesh and its weights are not changed. Returns a report line."""
    import numpy as np
    from mathutils.kdtree import KDTree
    mpu = args.height / rest_height()
    notes = []
    for o in meshes:
        me = o.data
        nv = len(me.vertices)
        img = None
        for mat in me.materials:
            for n in (mat.node_tree.nodes if mat and mat.node_tree else ()):
                if n.type == "TEX_IMAGE" and n.image is not None and any(
                        lk.to_socket.name == "Base Color" for lk in n.outputs["Color"].links):
                    img = n.image
        if img is None or nv == 0 or me.uv_layers.active is None:
            continue
        W, H = img.size
        px = np.empty(W * H * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(H, W, 4)
        uv = np.empty(len(me.loops) * 2)
        me.uv_layers.active.data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        co = np.empty(nv * 3)
        me.vertices.foreach_get("co", co)
        M = np.array(o.matrix_world)
        P = (co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]) * mpu
        gname = {g.index: g.name for g in o.vertex_groups}
        dom = [max(((g.weight, gname.get(g.group, "")) for g in v.groups), default=(0, ""))[1] for v in me.vertices]

        def skin_of(c):
            luma = c @ np.array([0.299, 0.587, 0.114])
            gr = c[:, 1] / np.maximum(c[:, 0], 1e-6)
            return (luma >= GLOVE_SKIN_LUMA) | ((luma >= GLOVE_SPOT_LUMA) & (gr >= GLOVE_SPOT_GR))

        changed = False
        for side in "LR":
            glove = {f"{side}_{b}" for b in GLOVE_BONES}
            limb = (f"{side}_Hand", f"{side}_Thumb", f"{side}_Index", f"{side}_Mid", f"{side}_Ring", f"{side}_Pinky",
                    f"{side}_Forearm")
            inner = [poly for poly in me.polygons if all(dom[v] in glove for v in poly.vertices)]
            beyond = [poly for poly in me.polygons if not all(dom[v] in glove for v in poly.vertices)
                      and any(dom[v] in glove for v in poly.vertices) or (
                          any(dom[v].startswith(limb) and dom[v] not in glove for v in poly.vertices)
                          and not all(dom[v] in glove for v in poly.vertices))]
            ft = face_texels(me, uv, W, H, P, inner) if inner else None
            fb = face_texels(me, uv, W, H, P, beyond) if beyond else None
            if ft is None or fb is None:
                continue
            TX, TY, TP, _TF = ft
            _, first = np.unique(TY.astype(np.int64) * W + TX, return_index=True)   # each texel once
            TX, TY, TP = TX[first], TY[first], TP[first]
            skin = skin_of(px[TY, TX, :3])
            if (~skin).mean() < GLOVE_LEATHER or not skin.any():
                continue
            BX, BY, BP, _BF = fb
            bare = BP[skin_of(px[BY, BX, :3])][::2]
            sk = np.nonzero(skin)[0]
            ks = KDTree(len(sk))
            for k, j in enumerate(sk):
                ks.insert(TP[j], k)
            ks.balance()
            kept = np.zeros(len(sk), dtype=bool)
            front = set()
            for p in bare:       # skin beside the bare parts: the seeds of what stays
                for _, k, _ in ks.find_range(p, GLOVE_LINK_M):
                    if not kept[k]:
                        kept[k] = True
                        front.add(k)
            while front:         # and all skin joined to it
                nxt = set()
                for k in front:
                    for _, k2, _ in ks.find_range(TP[sk[k]], GLOVE_LINK_M):
                        if not kept[k2]:
                            kept[k2] = True
                            nxt.add(k2)
                front = nxt
            bad = sk[~kept]
            if not len(bad):
                continue
            src = np.nonzero(~skin)[0]
            kb = KDTree(len(bad))
            for k, j in enumerate(bad):
                kb.insert(TP[j], k)
            kb.balance()
            far = np.array([kb.find(TP[j])[2] >= GLOVE_RIM_M for j in src], dtype=bool)
            if far.sum() >= 100:
                src = src[far]
            kt = KDTree(len(src))
            for k, j in enumerate(src):
                kt.insert(TP[j], k)
            kt.balance()
            for j in bad:
                near = [src[k] for _, k, _ in kt.find_n(TP[j], GLOVE_FILL_N)]
                px[TY[j], TX[j], :3] = np.median(px[TY[near], TX[near], :3], axis=0)
            changed = True
            notes.append(f"{o.name} {side}: {len(bad)} skin texels inside the glove repainted leather (of"
                         f" {len(sk)} skin and {len(TX)} in all on the glove's faces; the rest joins the bare skin)")
        if changed:
            img.pixels.foreach_set(px.ravel())
            img.update()
            if img not in REPAINTED:
                REPAINTED.append(img)
    msg = "FIX_GLOVES " + ("; ".join(notes) if notes else "no skin inside a glove found")
    print(msg)
    return msg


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

    def leg_goals():
        """The ankles' goals for the walk's pose now (shorter steps, further back) and how far the hips must
        sink for each knee to keep a little bend reaching them."""
        ankles = {s: bones[f"{s}_Foot"].head.copy() for s in ("L", "R")}
        goals = {s: Vector((xc + (p0.x - xc) * PUSH_STRIDE - back, p0.y, p0.z)) for s, p0 in ankles.items()}
        need = 0.0
        for s, g in goals.items():
            S = bones[f"{s}_Thigh"].head
            L = (bones[f"{s}_Calf"].head - S).length + (bones[f"{s}_Foot"].head - bones[f"{s}_Calf"].head).length
            R2 = (0.985 * L) ** 2 - (g.x - S.x) ** 2 - (g.y - S.y) ** 2
            if R2 > 0:
                need = max(need, -math.sqrt(R2) - (g.z - S.z))
        return goals, need

    # the hips sink by the most any moment of the cycle needs, the same in every frame, so only the walk's own
    # gentle bob moves them up and down (sinking each frame by just what it needs makes them hop at every step)
    drop = 0.0
    ad.action = walk
    for i in range(steps + 1):
        src = f0 + (f1 - f0) * i / steps
        scene.frame_set(int(src), subframe=src - int(src))
        drop = max(drop, leg_goals()[1])
    poses = []
    for i in range(steps + 1):
        src = f0 + (f1 - f0) * i / steps  # the whole walk, so the push ends where it starts and loops
        ad.action = walk
        scene.frame_set(int(src), subframe=src - int(src))
        ad.action = None  # keep the walk's pose; the changes below go on top of it
        goals, _ = leg_goals()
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


strap_note = fix_straps() if args.fix_straps else ""
glove_note = fix_gloves() if args.fix_gloves else ""
store_repainted()
if not arm.animation_data:
    arm.animation_data_create()
for pb in arm.pose.bones:
    pb.rotation_mode = "QUATERNION"
actions = list(bpy.data.actions)
if args.feet:
    known = {a.name for a in actions} | ({"push"} if args.push else set())
    unknown = sorted(set(feet_kinds) - known)
    if unknown:
        p.error(f"--feet-kinds: no action named {', '.join(unknown)} (the actions: {', '.join(sorted(known))})")
    loops = None  # without the hand system: feet.LOOP_NAMES (idle, standing_relax) besides the cycles
    if args.hands:
        import hands
        loops = [n for n, b in hands.BEHAVIORS.items() if b.get("cyclic")]  # the clips the hand system loops
    feet.close_loops(arm, actions, kinds=feet_kinds or None, loops=loops)  # legs and Hip only, before the push
if args.push:
    walk = next(a for a in actions if a.name == "walk")
    actions.append(make_push(walk))
if args.only:
    keep = set(args.only.split(","))
    actions = [a for a in actions if a.name in keep or ((args.chalk or args.chalk_station) and a.name == "idle")]
# Feet on every clip: leg bones (Thigh, Calf, Foot, ToeBase) and the Hip's height only. Before hands: the hand step
# writes last, and a raised or lowered hip moves the arms it places.
motion = None
if args.feet:
    kinds = dict(feet_kinds)
    kinds.update({a.name: "keep" for a in bpy.data.actions if a not in actions and a.name not in kinds})  # --only
    motion = feet.fix_all(arm, meshes, final_height=args.height, kinds=kinds or None, reference=native)
    kept = {a.name for a in actions}
    motion["actions"] = {n: r for n, r in motion["actions"].items() if n in kept}

# Hands on every clip. apply() also turns the upper arms where a hand would sink into the body, so it must be
# the last step that writes keys into an action.
if args.hands:
    import hands
    kn = [float(x) for x in args.knuckles.split(",")] if args.knuckles else [None, None]
    loop_m = args.wrist_loop / 1000.0 if args.wrist_loop else None
    if loop_m:
        hands.add_wrist_loops(arm, args.height, at_m=loop_m)
    hands.fix_pivots(arm, final_height=args.height, palm_share=kn[0], max_m=kn[1] / 1000.0 if kn[1] else None)
    rig = hands.analyze(arm, final_height=args.height)
    hands.fix_weights(arm, rig, wrist_loop=loop_m)
    for act in actions:
        beh = hands.behavior_for(act.name)
        rec = (motion or {}).get("actions", {}).get(act.name) if motion is not None else None
        if rec and rec.get("feet"):
            # feet owns the legs of a clip with foot contacts: the hand system loops it only where feet's legs
            # loop, puts the palms on feet's ledge, and does not carry the body over that ledge itself
            beh["cyclic"] = bool(rec.get("legs_loop"))
            if rec.get("surface_height_m") is not None:
                beh["ledge"] = rec["surface_height_m"]
                beh["mantle"] = False
        hands.apply(arm, act, behavior=beh, rig=rig)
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
    # A climb the hand system gave a ledge (_mantle): how far the skin below the ledge's top reaches past its lip
    # (the hands apart: they reach over it), how deep any skin goes inside the ledge, and where each foot ends
    for act in actions:
        res = hands.ledge_check(arm, act, rig)
        if res:
            (b, fb), (hd, fh) = res["body"], res["hands"]
            (db, fdb), (dh, fdh) = res["depth"]["body"], res["depth"]["hands"]
            feet = "; ".join(f"{s} heel {p:+.1f} cm past the lip, lowest point {z:+.1f} cm above the top"
                             for s, (p, z) in sorted(res["feet_end"].items()))
            print(f"LEDGE_CHECK {act.name}: skin below the top reaches {b:+.1f} cm past the lip at most (f{fb:g},"
                  f" hands apart), the hands {hd:+.1f} cm (f{fh:g}); inside the ledge: body {db:.1f} cm (f{fdb:g}),"
                  f" hands {dh:.1f} cm (f{fdh:g}); at the end: {feet}")
    # Hands and fingers out of the head, face and hair counted solid, as the critics' contact check takes it
    # (inside by the side of the nearest head triangle, deeper than at rest): reported for every clip
    for act in actions:
        res = hands.hand_hair_check(arm, act, rig)
        if res:
            print("HAND_HAIR_CHECK", act.name, {s: f"{c} vertices over {hands.HAND_HAIR_MAX_MM:g} mm at f{f:g},"
                                                f" {d:.1f} mm deep, {n} frames" for s, (c, f, d, n) in sorted(res.items())})
    # Held hands (planted on the ground, a ledge or a wall): no wrist bent back past hands.HELD_EXT_MAX on a held
    # frame (the critics' wrist check: past it the right glove's cuff folds over the forearm); and a fall's
    # settled body lies on the ground (its torso's and hips' lowest skin over the last frames within 1 cm of it).
    # Either stops a full build
    bad = []
    for act in actions:
        res = hands.held_wrist_check(arm, act, rig)
        if res:
            print("HELD_WRIST_CHECK", act.name, {s: f"bent back up to {a:.1f} deg at f{f:g}"
                                                 for s, (a, f) in sorted(res.items())})
            if any(a > hands.HELD_EXT_MAX for a, _f in res.values()):
                bad.append(f"{act.name} (a held wrist bent back past {hands.HELD_EXT_MAX:g} deg)")
        res = hands.ground_check(arm, act, rig)
        if res:
            (b0, b1), (t0, t1) = res["body"], res["torso"]
            print(f"GROUND_CHECK {act.name}: over the last 20 frames the lowest skin of the torso and hips lies"
                  f" {b0:+.1f} to {b1:+.1f} cm above the ground (the torso's own {t0:+.1f} to {t1:+.1f})")
            if b1 > 1.0 or b0 < -1.0:
                bad.append(f"{act.name} (the settled body is not on the ground)")
    if bad and args.only:
        print(f"HELD_WRIST_CHECK/GROUND_CHECK: {bad}; a full build would stop here")
    elif bad:
        raise SystemExit(f"stopped: {bad} (HELD_WRIST_CHECK and GROUND_CHECK lines above)")

# Chalk gestures, made from the idle as the hands step left it, then given the chalk hold. The hand system's
# keep-out turns only their left arm (hands.BEHAVIORS clear_sides): a turn of the right could pull the chalk off
# its strokes.
if args.chalk:
    import gestures
    gestures.CHALK.update(hands.chalk_spec(rig))  # the chalk where the hand system's pinch holds it
    chalk = gestures.make_chalk_actions(arm, height=args.height)
    for act in chalk:
        if motion is not None:  # optional: a motion record; the gesture already stands on the idle's fixed feet
            motion["actions"][act.name] = feet.fix_action(arm, act, args.height, kind="standing")
        hands.apply(arm, act, rig=rig)
    actions += chalk

# (2026-12-06) The chalk station's clips, made the same way from the same idle. chalk_hold gets its hands first: the
# others' fingers start or end on its first frame (hands.BEHAVIORS' station rows, ends=(start clip, end clip)).
if args.chalk_station:
    import gestures
    gestures.CHALK.update(hands.chalk_spec(rig))
    station = {act.name: act for act in gestures.make_station_actions(arm, height=args.height,
                                                                     hand_skin=hands.pinch_skin(rig))}
    for name in hands.STATION_CLIPS:
        act = station[name]
        if motion is not None:
            motion["actions"][act.name] = feet.fix_action(arm, act, args.height, kind="standing")
        hands.apply(arm, act, rig=rig)
    actions += [station[n] for n in gestures.STATION_NAMES]

# The round-4 checks (2026-11-02), on every clip the hand system wrote, the chalk gestures included. A full
# build stops on a failure (a test build with --only reports it and goes on):
# HAND_BODY_CHECK (ruling H3): hand skin, and forearm skin within hands.CLEAR_FOREARM_M of the wrist, inside the
#   rest of the character (body, clothes, props) deeper than hands.HAND_BODY_MAX_MM; and (2026-11-05,
#   contact-r5-2) inside the other arm's hand and forearm deeper than hands.HAND_OTHER_MAX_MM, where the clip's
#   behaviour has other_arm on (every clip but the clap), and (contact-r5-1) any inside a chalk gesture's tray.
# FINGER_MOTION_CHECK (ruling H1): a decoded finger value whose second difference is over hands.FINGER_JERK_MAX
#   (an out-and-back spike), a lone one-frame jump of a finger bone over hands.FINGER_STEP_MAX (fingerpops, every
#   finger bone, thumbs included), or a finger bone turning more than that in one frame while a hand lets go of
#   a contact (the climb's f58-f75).
# IDLE_ARM_CHECK (ruling H4): in a calm clip whose keep-out moves slowly (idle), an upper arm turning more than
#   hands.IDLE_STEP_MAX_DEG a frame beyond the source clip's own turn, or the hand faster than
#   hands.IDLE_SPEED_RATIO times the source's top speed.
# KNEE_CHECK (ruling H13): in a clip whose body settles onto the ground (fall), a knee bending sideways more than
#   hands.KNEE_SIDE_MAX beyond the source's own, a knee's bend jolting more than hands.KNEE_JOLT_MAX beyond the
#   source's own, a boot reaching the ground sooner than the source's, or moving more than
#   hands.GROUND_BOOT_STEP_M a frame (or the source's own, if more) within hands.GROUND_BOOT_NEAR_M of it.
# ARM_HAIR_CHECK (ruling H2): upper-arm and forearm skin in the head and hair, the hair counted solid: reported.
# WRIST_RING_CHECK (2026-11-05, deform-r4-1): the least radius each 4 mm ring of forearm skin keeps about the posed
#   forearm near the wrist, against its rest radius (the deformation critics' outline measure); with --wrist-loop
#   a ring more than hands.WRIST_RING_BEFORE_M before the joint under hands.WRIST_RING_MIN stops the build (the
#   joint's own ring is reported).
# WRIST_MOTION_CHECK (2026-11-05, anat-r5-3, anat-r5-4): a free wrist's bend (flexion or sideways) whose rate
#   changes by more than hands.WRIST_JERK_MAX in a frame, in a clip whose wrists the hand system smooths (no
#   contact, not a clap; such clips are reported only).
if args.hands:
    def _f(fr):
        return "-" if fr is None else f"f{fr:g}"

    bad = []
    for act in actions:
        res = hands.hand_body_check(arm, act, rig)
        if res:
            print("HAND_BODY_CHECK", act.name, {
                s: f"hand {v['hand'][0]:.1f} mm at {_f(v['hand'][1])} ({v['hand'][2]} frames over "
                   f"{hands.HAND_BODY_MAX_MM:g}), forearm {v['cuff'][0]:.1f} mm at {_f(v['cuff'][1])} ({v['cuff'][2]}); "
                   f"face-normal measure {v['raw_hand'][0]:.1f} / {v['raw_cuff'][0]:.1f}"
                   + (f"; in the other arm {v['other'][0]:.1f} mm at {_f(v['other'][1])} ({v['other'][2]} frames over "
                      f"{hands.HAND_OTHER_MAX_MM:g}; face-normal measure {v['raw_other'][0]:.1f})" if "other" in v
                      else "; the other arm not counted (behaviour other_arm off)")
                   + (f"; in the chalk tray {v['tray'][0]:.2f} mm at {_f(v['tray'][1])} ({v['tray'][2]} frames)"
                      if "tray" in v else "")
                for s, v in sorted(res.items())})
            if any(max(v["hand"][0], v["cuff"][0]) > hands.HAND_BODY_MAX_MM for v in res.values()):
                bad.append(f"{act.name} (hand skin in the body, HAND_BODY_CHECK)")
            if any(v["other"][0] > hands.HAND_OTHER_MAX_MM for v in res.values() if "other" in v):
                bad.append(f"{act.name} (hand skin in the other arm, HAND_BODY_CHECK)")
            if any(v["tray"][0] > hands.HAND_TRAY_MAX_MM for v in res.values() if "tray" in v):
                bad.append(f"{act.name} (hand skin in the chalk tray, HAND_BODY_CHECK)")
        res = hands.finger_motion_check(arm, act, rig)
        if res:
            print("FINGER_MOTION_CHECK", act.name, {
                s: f"second difference {v['jerk'][0]:.2f} deg at {_f(v['jerk'][1])} {v['jerk'][2]} ({v['jerk'][3]} over "
                   f"{hands.FINGER_JERK_MAX:g}); one-frame step {v['step'][0]:.1f} deg at {_f(v['step'][1])} "
                   f"{v['step'][2]} ({v['step'][3]} over {hands.FINGER_STEP_MAX:g}, {v['step'][4]} lone); letting go "
                   f"{v['release'][0]:.1f} deg at {_f(v['release'][1])} ({v['release'][3]} over)"
                for s, v in sorted(res.items())})
            if any(v["jerk"][3] or v["step"][4] or v["release"][3] for v in res.values()):
                bad.append(f"{act.name} (finger motion, FINGER_MOTION_CHECK)")
        res = hands.idle_arm_check(arm, act, rig)
        if res:
            print("IDLE_ARM_CHECK", act.name, {
                s: f"upper arm {v['step'][0]:.2f} deg a frame beyond the source's at {_f(v['step'][1])}; hand "
                   f"{v['speed'][0]:.2f} cm a frame at {_f(v['speed'][2])} (source {v['speed'][1]:.2f}); keep-out "
                   f"adds {v['added'][0]:.2f} cm a frame at most ({_f(v['added'][1])})" for s, v in sorted(res.items())})
            if any(v["step"][0] > hands.IDLE_STEP_MAX_DEG or v["speed"][0] > hands.IDLE_SPEED_RATIO * v["speed"][1]
                   for v in res.values()):
                bad.append(f"{act.name} (idle arms, IDLE_ARM_CHECK)")
        res = hands.knee_check(arm, act, rig)
        if res:
            crotch = res.pop("crotch", None)
            print("KNEE_CHECK", act.name, {
                s: f"sideways {v['side'][0]:.1f} deg at {_f(v['side'][1])} (source {v['side'][2]:.1f}); jolt "
                   f"{v['jolt'][0]:.1f} deg/frame^2 at {_f(v['jolt'][1])} (source {v['jolt'][2]:.1f}); boot on the ground "
                   f"from {_f(v['boot'][0])} (source {_f(v['boot'][1])}), {v['boot'][2]:.1f} mm a frame at most while "
                   f"within {hands.GROUND_BOOT_NEAR_M * 1000:g} mm of it (source {v['boot'][4]:.1f}); knee pointing "
                   f"{v['dir'][0]:.1f} deg off the source's at most ({_f(v['dir'][1])}), turning {v['dir'][2]:.1f} deg a "
                   f"frame faster than it at most ({_f(v['dir'][3])}); thigh rolled {v['roll'][0]:.1f} deg against the "
                   f"pelvis beyond the source's at most ({_f(v['roll'][1])})"
                for s, v in sorted(res.items())})
            if crotch:
                (c_s, c_sf, c_s0), (c_f, c_ff, c_f0) = crotch["short"], crotch["flips"]
                print(f"KNEE_CHECK {act.name} crotch ({crotch['verts']} vertices, {_f(crotch['frames'][0])}-"
                      f"{_f(crotch['frames'][1])}): shortest edge {c_s:.2f} of its rest length at {_f(c_sf)} (source "
                      f"{c_s0:.2f}); turned-over triangles {c_f} at most at {_f(c_ff)} (source {c_f0})")
                if (c_s < min(hands.CROTCH_SHORT_MIN, c_s0) - 1e-6 or c_f > c_f0 + hands.CROTCH_FLIPS_MORE):
                    bad.append(f"{act.name} (the crotch's skin, KNEE_CHECK)")
            for v in res.values():
                (sd, _, sd0), (jo, _, jo0), (b1, b0, st, _, st0) = v["side"], v["jolt"], v["boot"]
                if (sd > sd0 + hands.KNEE_SIDE_MAX or jo > jo0 + hands.KNEE_JOLT_MAX
                        or (b1 is not None and (b0 is None or b1 < b0 - 1))
                        or st > max(hands.GROUND_BOOT_STEP_M * 1000, st0) + 0.5
                        or v["dir"][0] > hands.KNEE_DIR_MAX or v["dir"][2] > hands.KNEE_DIR_STEP
                        or v["roll"][0] > hands.THIGH_ROLL_MAX):
                    bad.append(f"{act.name} (knees and boots on the ground, KNEE_CHECK)")
                    break
        res = hands.hand_hair_check(arm, act, rig, parts="arm")
        if res:
            print("ARM_HAIR_CHECK", act.name, {s: f"{c} vertices in at {_f(f)}, {d:.1f} mm deep, {n} frames"
                                               for s, (c, f, d, n) in sorted(res.items())})
        res = hands.wrist_ring_check(arm, act, rig)
        if res:
            f0 = act.frame_range[0]
            print("WRIST_RING_CHECK", act.name, {
                s: f"least radius kept {v['before'][0]:.2f} more than {hands.WRIST_RING_BEFORE_M * 1000:g} mm before the "
                   f"joint (band {v['before'][1]} mm at {_f(None if v['before'][2] is None else v['before'][2] - f0)}; "
                   f"{v['frames']} frames under {hands.WRIST_RING_MIN:g}), the joint's own {v['joint'][0]:.2f} (band "
                   f"{v['joint'][1]} mm at {_f(None if v['joint'][2] is None else v['joint'][2] - f0)})"
                for s, v in sorted(res.items())})
            if args.wrist_loop and any(v["before"][0] < hands.WRIST_RING_MIN for v in res.values()):
                bad.append(f"{act.name} (the forearm's skin above the wrist, WRIST_RING_CHECK)")
        res = hands.wrist_motion_check(arm, act, rig)
        if res:
            print("WRIST_MOTION_CHECK", act.name, {
                s: f"a free wrist's bend changes its rate by {v['free'][0]:.1f} deg a frame at most at "
                   f"{_f(v['free'][1])} {v['free'][2]} ({v['free'][3]} frames over {hands.WRIST_JERK_MAX:g}); on any "
                   f"frame {v['all'][0]:.1f} at {_f(v['all'][1])}"
                   + ("" if v["smoothed"] else " (reported only: a clip with a contact or a clap)")
                for s, v in sorted(res.items())})
            if any(v["smoothed"] and v["free"][3] for v in res.values()):
                bad.append(f"{act.name} (a free wrist's jerk, WRIST_MOTION_CHECK)")
    if bad and args.only:
        print(f"ROUND4_CHECKS: {bad}; a full build would stop here")
    elif bad:
        raise SystemExit(f"stopped: {bad} (HAND_BODY_CHECK, FINGER_MOTION_CHECK, IDLE_ARM_CHECK, KNEE_CHECK, "
                         f"WRIST_RING_CHECK and WRIST_MOTION_CHECK lines above)")

if args.hands:
    actions += hands.add_pose_actions(arm, rig)
    hands.add_sockets(arm, rig)

if motion is not None:
    feet.check_loops(arm, motion)  # "loops" from the final actions: every channel's last frame against its first
    feet.refresh_records(arm, motion)  # contacts measured again on the final actions where a later step moved legs
    feet.check_records(arm, motion, stop=True)  # stops the build when a record does not match its clip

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
                          export_extras=args.chalk or args.chalk_station or args.part_attribute,  # chalk; part_names
                          export_attributes=args.part_attribute)            # the _PART vertex attribute
if motion is not None:
    path = feet.write_motion(os.path.splitext(args.out)[0] + ".motion.json", motion)
    print("MOTION", path, "actions", sorted(motion["actions"]))
