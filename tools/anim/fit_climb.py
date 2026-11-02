"""Steps 2b-4: fit the retargeted climb to the test trellis and export the six clips and the trellis.

Inputs (all in the character's own folder, <out>/, made by the earlier steps from the inputs): work/retargeted.blend
(Auto-Rig Pro's Remap baked onto the character's bones, at the capture's frame rate), character.json
(measure_character.py), grip_fit.json (grip_probe.py), source/chain.json (learn_source.py); the trellis comes from
tools/anim/specs/trellis.json and the character's skeleton map from tools/anim/rigs/.

What it does, per clip (times are in seconds and become frames at the character's own clip rate):
  1. placement: each clip moves up by whole rungs so its rungs are the trellis's (the loops' repeats and the
     transitions' places come from where the capture's clips meet, measured by learn_source.py); the capture's
     vertical travel is scaled so its rungs land on the trellis's spacing;
  2. contacts: the capture's own (a hand on a rung or the landing, a foot on a rung, the floor or the landing),
     the hands one rung lower when the reach study says so; the two top transitions are built from two cycles of
     the climbing loop (one rung pattern on from where the loop ends or starts) and a short designed mantle, so
     they meet the loops in the same pose by construction and their hands hold the roof itself;
  3. body: the hips go back from the trellis as far as the bent knees need to clear the rungs above the feet
     (tested on the real skin), drop where a leg can't reach its foothold, the spine leans forward as far as the
     arms need to reach their holds, and the head tilts back where the face would touch a rung;
  4. contact targets: a standing foot has the rung under the ball of its boot, its sole nearly level, its real
     boot skin 0.5 mm from the rung (or flat on the ground or roof); a gripping hand has the rung's axis on its grip
     bar (grip_fit.json), the bar along the rung, thumbs toward the middle, the hand rolled round the rung to follow
     its forearm; a hand on the roof lies flat on its top (grip_fit.json's press plane), behind the edge;
  5. swings: hands and feet travel between holds behind the rungs' plane, clear of every rung, within reach;
  6. IK: two-bone IK on arms and legs; each held hand's elbow swivel is picked to keep the wrist natural (twist,
     extension, side bend); the hand's turn about the forearm is shared with the twist bones; fingers close
     (grip or press pose) as a hand arrives and open before it leaves, pushed off the rung while they move;
  7. the loops close (last frame = first + rise); every frame is tested against the trellis with the numpy skin.
Writes <out>/<character>-climb.glb, <out>/test-trellis.glb, <out>/climb-fit.json and <out>/work/fit.blend.
Run: Blender -b --python-exit-code 1 --python tools/anim/fit_climb.py -- --character CHAR.glb [--tag T]
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402
import rig as RIG  # noqa: E402
import source as SRC  # noqa: E402

C.setup()
TAG = C.opt("--tag", "")
log = C.Log("fit_climb" + ("_" + TAG if TAG else ""))
T0 = time.time()
S = SRC.load(C.IN, C.opt("--source"))
CH = C.read_json(C.out("character.json"), "character measurements")
ACTOR = C.read_json(C.out("source", "actor.json"), "source measurements")
CHAIN = C.read_json(C.out("source", "chain.json"), "the climb's clips")
GF = C.read_json(C.out("grip_fit.json"), "grip fit")
sp = L.load_trellis_spec()
FPS = float(CH["fps"])
s_, r_ = sp["spacing"], sp["rung_r"]
SCALE = CH["leg_length"] / ACTOR["leg_length"]
ZF = s_ / (CHAIN["spacing"] * SCALE)          # the capture's vertical travel scaled onto the trellis's spacing

# ------------------------------------------------------------------------------------------------ design numbers
GAP_FOOT = 0.0005        # m between a standing boot and its rung or floor
CLEAR = 0.0035           # m: the fit keeps skin this far outside the trellis (the lead's check allows 2 mm in)
CLEAR_HAND = 0.0015      # m: fingers and palms closing on or leaving a rung stay this far out of it
REACH_ARM = 0.95         # of the arm's length (shoulder to wrist): a held hand's furthest reach
REACH_LEG = 0.985        # of the leg's length (hip to ankle): a standing foot's furthest reach
LEAN_MAX = math.radians(38)   # the most the spine leans toward the trellis
HEAD_BACK_MAX = math.radians(30)
NECK_COUNTER = 0.45      # the neck and head take back this share of the body's lean (the face stays up)
LEAN_HIP = 0.70          # share of the lean taken by the pelvis tipping at the hips; the rest bends the spine
SPINE_SHARE = (0.30, 0.35, 0.35)
STANCE_PITCH = math.radians(3.0)   # a standing boot's sole on a rung: toes up this much (heel a little lower)
BALL_AHEAD = 0.006       # m: the rung sits this far ahead of the toe joint (under the ball of the boot)
T_CLOSE = 0.13           # s: fingers close as a hand arrives (characters README: 0.1-0.2 s)
T_OPEN = 0.13            # s: and open before it leaves
T_TRIM = 0.30            # s: a foot may leave its rung this much earlier (or land later) when its leg can't reach
T_JOIN = 0.40            # s: the shortest blend allowed at a join or seam (12 frames at 30 a second)
T_SMOOTH = 0.20          # s: half-width of the body's smoothing window
BACK_FOOT = 0.10         # m: a swinging boot goes this far behind the rungs' plane (its toe clears the rung)
BACK_HAND = 0.075        # m: a swinging hand goes this far behind it (its open fingers clear the rung)
LIFT = 0.035             # m: a swinging foot or hand comes onto its hold from this far above it
ROOF_HAND_IN = 0.060     # m: a palm on the roof lies this far behind the coping's edge (palm socket), so the
#                          forearm passes over the top rung rather than resting on it
ROOF_FOOT_IN = 0.025     # m: a boot on the roof stays this far behind the edge
PRESS_GAP = 0.0005       # m between a palm's lowest skin and the roof top it lies on
T_APPROACH = 0.45        # s: a free hand or foot eases onto its first hold (or off its last) over this long
F = lambda sec: C.frames(sec, FPS)  # noqa: E731

# ------------------------------------------------------------------------------------------------ scene
bpy.ops.wm.open_mainfile(filepath=C.out("work", "retargeted.blend"))
sc = bpy.context.scene
C.set_fps(sc, FPS)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
mesh = next(o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm)
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
L.assign(arm, None)
for pb in arm.pose.bones:
    pb.matrix_basis = Matrix()
bpy.context.view_layer.update()
sk = L.Skel(arm)
NAMES, REST, SIG = sk.names, sk.rest, sk.sigma
skin = L.Skin(mesh, arm, sk)
solids = L.Solids(sp)
POSES = L.pose_clip_bases(C.CHAR, rg)   # round 5: the file's own hand_grip and hand_flat_press, every joint as is
README = os.path.join(os.path.dirname(C.CHAR), "README.md")
_bars = L.readme_grip_bars(README, CH["name"])
_press = L.readme_press(README, CH["name"])
if _bars is None or _press is None:
    raise SystemExit("the characters README has no grip bar or flat-press rows for %s (table under Sockets)" % CH["name"])
BAR = {x: (Vector(_bars[x][0]), Vector(_bars[x][1]).normalized()) for x in RIG.SIDES}       # read every run
# the flat press: the README's direction into the surface and the socket's distance from it, and a lift from the
# deepest skin grip_probe.py measured at the README's placement (the ball of the Skywright's thumb 3.5 mm in), so
# the deepest palm skin is PRESS_KEEP into the roof
PRESS_KEEP = 0.0018      # m: the deepest palm skin in the roof (the check allows 2 mm; round 5's first fits kept
#                          grip_probe's 1 mm and the left palm's patch, 15 mm, was under its 27 mm minimum)
PRESS = {x: (Vector(_press[x][0]).normalized(), _press[x][1],
             max(0.0, GF[x]["press"]["deepest_into_mm"] / 1000.0 - PRESS_KEEP)) for x in RIG.SIDES}
REF_ENC = {x: GF[x]["reference_enclosure"] for x in RIG.SIDES}
SOLE = {x: CH["side"][x]["sole"] for x in RIG.SIDES}
B = lambda x, role: rg.b(x, role)  # noqa: E731
LIMB = {"hand": ("upperarm", "forearm", "hand"), "foot": ("thigh", "calf", "foot")}
ARM_LEN = {x: sk.length(B(x, "upperarm"), B(x, "forearm")) + sk.length(B(x, "forearm"), B(x, "hand")) for x in RIG.SIDES}
LEG_LEN = {x: sk.length(B(x, "thigh"), B(x, "calf")) + sk.length(B(x, "calf"), B(x, "foot")) for x in RIG.SIDES}
REL_SOCK = {x: REST[B(x, "hand")].inverted() @ REST[B(x, "palm_socket")] for x in RIG.SIDES}
REL_FH = {x: (REST[B(x, "forearm")].inverted() @ REST[B(x, "hand")]).to_quaternion().normalized() for x in RIG.SIDES}
SHOULDER_Y = {x: abs((sk.rest_world()[B(x, "upperarm")].translation - sk.rest_world()[rg.hips].translation).y)
              for x in RIG.SIDES}
LEGB = {x: [B(x, "thigh"), B(x, "calf"), B(x, "knee_share")] + B(x, "thigh_twist") + B(x, "calf_twist") for x in RIG.SIDES}
MASK_LEG = {x: skin.mask_of(LEGB[x], 0.2) for x in RIG.SIDES}
MASK_BOOT = {x: skin.mask_of([B(x, "foot"), B(x, "toe")], 0.5) for x in RIG.SIDES}
MASK_SOLE = {x: skin.mask_of([B(x, "foot"), B(x, "toe")], 0.95) for x in RIG.SIDES}
MASK_HAND = {x: skin.mask_of([B(x, "hand")] + rg.fingers(x), 0.5) for x in RIG.SIDES}
MASK_ARM = {x: skin.mask_of([B(x, "upperarm"), B(x, "forearm"), B(x, "elbow_share")] + B(x, "upperarm_twist") +
                            B(x, "forearm_twist"), 0.3) for x in RIG.SIDES}
MASK_HEAD = skin.mask_of([rg.head] + rg.neck + rg.head_parts, 0.3)
MASK_FACE = skin.mask_of([rg.head] + rg.head_parts, 0.5)       # the face and hair (as climb_check.py measures them)
MASK_KNEE = {x: skin.mask_of([B(x, "calf"), B(x, "knee_share")] + B(x, "calf_twist") + B(x, "thigh_twist")[-1:], 0.3)
             for x in RIG.SIDES}                                 # the knee and shin (climb_check.py's knee support)
MASK_PALM = {x: skin.mask_of([B(x, "hand")], 0.5) for x in RIG.SIDES}
MASS = L.Mass(mesh)                                              # the centre of mass, for the mantle's log
log("character", CH["name"], "rig", rg.name, "fps", FPS, "scale", round(SCALE, 4), "vertical", round(ZF, 4),
    "arm", {x: round(v, 4) for x, v in ARM_LEN.items()}, "leg", {x: round(v, 4) for x, v in LEG_LEN.items()})
REST_W = sk.rest_world()
H0 = REST_W[rg.hips].translation.z      # the hips' height standing on the floor: the vertical scale moves only the
#                                         travel above it (round 3 scaled the whole height: wrong where ZF != 1)
HINGE = {x: Vector(CH["elbow_hinge"][x]["used"]) for x in RIG.SIDES}
WRIST_AIM = dict(turn=75.0, extension=45.0, flexion=45.0, ulnar=30.0, radial=15.0)
WRIST_LIM = dict(turn=85.0, extension=60.0, flexion=60.0, ulnar=35.0, radial=20.0)
PRESS_EXT_AIM, PRESS_EXT_LIM = 75.0, 85.0    # a palm flat on the roof (the lead's numbers)
FACE_CLEAR = 0.04        # m: the face and hair this far from every rung and every hand (moved by the body or the hold)
HAND_THICK = 0.03        # m: a holding hand's knuckles stand this far out from its rung's surface
# round 5: the supports measured with the check's own code (supports.py), for the fit's verification of itself
import supports as SU  # noqa: E402
TOPO = SU.Topology(mesh)
BODY = SU.Body(TOPO, rg, lambda names, w=0.5: skin.mask_of(names, w), skin.rest,
               {n: tuple(REST_W[n].translation) for n in NAMES}, CH)
MEAS = SU.Measures(BODY, sp, solids, {x: (list(BAR[x][0]), list(BAR[x][1])) for x in RIG.SIDES}, REF_ENC, SOLE)
log("supports: minimum patches (mm)", {k: round(1000 * v, 1) for k, v in BODY.min_size.items()}, BODY.counts)


def boot_local(x):
    """The boot's sole skin in the foot bone's frame (rest, the toe straight: it moves rigidly with the foot)."""
    Mi = np.array(REST_W[B(x, "foot")].inverted())
    P = skin.rest[MASK_SOLE[x]]
    return P @ Mi[:3, :3].T + Mi[:3, 3]


BOOTV = {x: boot_local(x) for x in RIG.SIDES}
RUNG_Z = np.array([L.rung_z(sp, k) for k in range(1, sp["rungs"] + 1)])
CYL = [it for it in solids.items if it[1] == "cyl"]


def cyl_clear(P, dz=0.0):
    """The smallest clearance of points to the rungs, rails and brackets (negative: inside), with the solid's name."""
    best = (1.0, None)
    Q = P + np.array([0.0, 0.0, dz]) if dz else P
    for nm, kind, prm in CYL:
        d = -L.Solids.depth(Q, kind, prm)
        i = int(np.argmin(d))
        if d[i] < best[0]:
            best = (float(d[i]), nm)
    return best


def all_clear(P, dz=0.0):
    """The deepest skin point inside any solid: (depth, solid, vertex)."""
    return solids.worst(P, dz)


# ------------------------------------------------------------------------------------------------ the clips
chain = {c["clip"]: c for c in CHAIN["clips"]}
ORDER = [c["clip"] for c in CHAIN["clips"]]
KIND = {c["kind"]: c["clip"] for c in CHAIN["clips"]}
LOOP = {c["family"]: c["clip"] for c in CHAIN["clips"] if c["kind"] == "loop"}
for need in ("start_bottom", "end_top", "start_top", "end_bottom"):
    if need not in KIND:
        raise SystemExit("the source map's chain needs a %s clip" % need)
rise = {f: chain[LOOP[f]]["rise_rungs"] for f in LOOP}
k_sb = chain[KIND["start_bottom"]]["meets_loop"]["rung_shift"]
k_et = chain[KIND["end_top"]]["meets_loop"]["rung_shift"]
k_st = chain[KIND["start_top"]]["meets_loop"]["rung_shift"]
k_eb = chain[KIND["end_bottom"]]["meets_loop"]["rung_shift"]
OFF = {KIND["start_bottom"]: 0, KIND["end_bottom"]: 0}
OFF[KIND["end_top"]] = sp["rungs"] - chain[KIND["end_top"]]["landing_rung"]
OFF[KIND["start_top"]] = sp["rungs"] - chain[KIND["start_top"]]["landing_rung"]
up_first, up_last = OFF[KIND["start_bottom"]] + k_sb, OFF[KIND["end_top"]] + k_et
dn_first, dn_last = OFF[KIND["start_top"]] + k_st, OFF[KIND["end_bottom"]] + k_eb
REPEATS = {}
for fam, a, b in (("up", up_first, up_last), ("down", dn_last, dn_first)):
    n_rep = (b - a) / abs(rise[fam]) + 1
    if n_rep < 1 or abs(n_rep - round(n_rep)) > 1e-6:
        raise SystemExit("the trellis's %d rungs don't fit the clip chain (%s loop from %d to %d by %d)" %
                         (sp["rungs"], fam, a, b, rise[fam]))
    REPEATS[fam] = int(round(n_rep))
OFF[LOOP["up"]], OFF[LOOP["down"]] = up_first, dn_last     # the loops are authored at their lowest place
log("placement (rungs)", OFF, "repeats", REPEATS, "rise", rise, "join shifts", dict(sb=k_sb, et=k_et, st=k_st, eb=k_eb))


def raw_frames(src_name):
    """The retargeted clip resampled at the character's rate: local bases per frame."""
    act = bpy.data.actions["raw_" + src_name]
    fps_in = float(act["fps"])
    n_in = int(round(act.frame_range[1] - act.frame_range[0])) + 1
    n = int(round((n_in - 1) * FPS / fps_in)) + 1
    return L.read_action(act, NAMES, [i / FPS for i in range(n)], fps_in), fps_in


RAW, SRC_FPS = {}, {}
for c in CHAIN["clips"]:
    RAW[c["clip"]], SRC_FPS[c["clip"]] = raw_frames(c["source"])


def src_contacts(name, hand_delta):
    """The capture's contacts at the character's rate, on trellis rungs (no placement offset yet): hands on rung,
    roof (the landing); feet on rung, ground (the floor), roof."""
    c = chain[name]
    k = FPS / SRC_FPS[name]
    out = {}
    for key, lst in c["contacts"].items():
        hand = key.endswith("hand")
        out[key] = []
        for d in lst:
            e = dict(kind={"rung": "rung", "floor": "ground", "landing": "roof"}[d["kind"]],
                     a=int(round(d["a"] * k)), b=int(round(d["b"] * k)))
            if d["kind"] == "rung":
                e["k"] = d["k"] + (hand_delta if hand else 0)
            out[key].append(e)
    return out


# ------------------------------------------------------------------------------------------------ targets
def foot_rot(x, fwd, pitch):
    """The foot bone's world rotation: its sole's forward along the horizontal direction fwd, pitched toes-up by
    pitch (radians), its sole level across."""
    sd = SOLE[x]
    f_l, d_l = Vector(sd["forward"]).normalized(), Vector(sd["down"]).normalized()
    d_l = (d_l - f_l * d_l.dot(f_l)).normalized()
    up = Vector((0.0, 0.0, 1.0))
    fh = Vector((fwd.x, fwd.y, 0.0)).normalized()
    f_w = fh * math.cos(pitch) + up * math.sin(pitch)
    d_w = -up * math.cos(pitch) + fh * math.sin(pitch)
    A = Matrix((f_l, d_l, f_l.cross(d_l))).transposed()
    Bm = Matrix((f_w, d_w, f_w.cross(d_w))).transposed()
    return (Bm @ A.inverted()).to_quaternion().normalized()


def boot_world(x, pos, R):
    Mf = np.array(sk.compose(pos, R))
    return BOOTV[x] @ Mf[:3, :3].T + Mf[:3, 3]


def foot_on_rung(x, k, y_c, fwd, pitch=STANCE_PITCH):
    """A foot standing on rung k: the rung under the ball of the boot, the sole pitched by pitch, the real boot
    skin GAP_FOOT from the rung."""
    sd = SOLE[x]
    R = foot_rot(x, fwd, pitch)
    f_l, p_l = Vector(sd["forward"]).normalized(), Vector(sd["point"])
    C_l = p_l + f_l * ((sd["ball_u"] + BALL_AHEAD) - p_l.dot(f_l))
    A = Vector((sp["rung_x"], y_c, L.rung_z(sp, k)))
    d_w = R @ Vector(sd["down"]).normalized()
    pos = (A - d_w * (r_ + GAP_FOOT)) - (sk.compose(Vector(), R) @ C_l)
    zc = L.rung_z(sp, k)
    for _ in range(6):
        P = boot_world(x, pos, R)
        dx_, dz_ = P[:, 0] - sp["rung_x"], P[:, 2] - zc
        inband = np.abs(P[:, 1]) <= sp["rail_y"]
        d = np.where(inband, np.sqrt(dx_ * dx_ + dz_ * dz_) - r_, 9.0)
        i = int(np.argmin(d))
        if abs(float(d[i]) - GAP_FOOT) < 2e-5:
            break
        pos = pos + Vector((float(dx_[i]), 0.0, float(dz_[i]))).normalized() * (GAP_FOOT - float(d[i]))
    return pos, R


def foot_flat(x, ref_pos, fwd, roof):
    """A foot flat on the ground or the roof top at ref_pos (x, y), its lowest boot skin GAP_FOOT over it; on the
    roof the whole boot behind the edge."""
    R = foot_rot(x, fwd, 0.0)
    pos = ref_pos.copy()
    z_s = sp["roof_z"] if roof else 0.0
    P = boot_world(x, pos, R)
    pos.z += z_s + GAP_FOOT - float(P[:, 2].min())
    if roof:
        need = sp["roof_edge_x"] + ROOF_FOOT_IN - float(P[:, 0].min())
        if need > 0:
            pos.x += need
    return pos, R


def hand_rot_rung(x, elev):
    """A gripping hand's PalmSocket rotation: the grip bar along the rung (thumbs toward the middle), the hand's
    long axis (socket +Y) elev radians above horizontal, pointing toward the wall."""
    bc, bd = BAR[x]
    d_w = Vector((0.0, 1.0, 0.0)) if x == "R" else Vector((0.0, -1.0, 0.0))
    R0 = bd.rotation_difference(d_w)
    yv = R0 @ Vector((0.0, 1.0, 0.0))
    a0 = math.atan2(yv.z, yv.x)
    return (Quaternion((0.0, 1.0, 0.0), a0 - elev) @ R0).normalized()


def hand_on_rung(x, k, yb, elev, off=None):
    """The hand bone's world (pos, rot) gripping rung k at y = yb (off: a push away from the rung while the fingers
    move)."""
    R = hand_rot_rung(x, elev)
    Bp = Vector((sp["rung_x"], yb, L.rung_z(sp, k)))
    p_s = Bp - R @ BAR[x][0]
    if off is not None:
        p_s = p_s + off
    Mh = sk.compose(p_s, R) @ REL_SOCK[x].inverted()
    return Mh.translation.copy(), L.rot_of(Mh), p_s


def hand_on_roof(x, px, py, yaw):
    """A hand flat on the roof top: the press plane's 'into' direction straight down, the fingers toward yaw, the
    palm socket over (px, py)."""
    n_l, short, lift = PRESS[x]
    y_l = Vector((0.0, 1.0, 0.0))
    y_l = (y_l - n_l * y_l.dot(n_l)).normalized()
    f_w = Vector((math.cos(yaw), math.sin(yaw), 0.0))
    A = Matrix((y_l, n_l, y_l.cross(n_l))).transposed()
    Bm = Matrix((f_w, Vector((0, 0, -1.0)), f_w.cross(Vector((0, 0, -1.0))))).transposed()
    R = (Bm @ A.inverted()).to_quaternion().normalized()
    # the README's placement: the surface along the "into" direction at the socket's own distance from it; lifted
    # by grip_probe's lift so no skin is more than 1 mm into the roof
    p_s = Vector((px, py, sp["roof_z"] + lift)) - (R @ n_l) * short
    Mh = sk.compose(p_s, R) @ REL_SOCK[x].inverted()
    return Mh.translation.copy(), L.rot_of(Mh), p_s


# ------------------------------------------------------------------------------------------------ posing
def place_body(M, b, z_off, dx, dz, lean, head):
    """Moves the hips (vertical scale, placement, dx toward the wall, dz up), leans the spine toward the wall and
    tilts the neck and head back."""
    H = M[rg.hips]
    p = H.translation
    newp = Vector((p.x + dx, p.y, H0 + (p.z - H0) * ZF + z_off + dz))
    sk.set_world(M, b, rg.hips, Matrix.Translation(newp - p) @ H)
    if lean:
        # most of the lean at the hips (the pelvis tips forward about the hip joints; the legs' IK follows), the
        # rest spread over the spine, so the back stays nearly as captured instead of folding
        piv = (M[B("L", "thigh")].translation + M[B("R", "thigh")].translation) / 2
        R = Matrix.Translation(piv) @ Matrix.Rotation(lean * LEAN_HIP, 4, "Y") @ Matrix.Translation(-piv)
        sk.set_world(M, b, rg.hips, R @ M[rg.hips])
        for bn, w in zip(rg.spine, SPINE_SHARE):
            h = M[bn].translation.copy()
            R = Matrix.Translation(h) @ Matrix.Rotation(lean * (1.0 - LEAN_HIP) * w, 4, "Y") @ Matrix.Translation(-h)
            sk.set_world(M, b, bn, R @ M[bn])
    back = -NECK_COUNTER * lean - head
    if back:
        chain_ = rg.neck + [rg.head]
        for bn in chain_:
            h = M[bn].translation.copy()
            R = Matrix.Translation(h) @ Matrix.Rotation(back / len(chain_), 4, "Y") @ Matrix.Translation(-h)
            sk.set_world(M, b, bn, R @ M[bn])


def place_body_lean(M, b, lean, head=0.0):
    """place_body's lean and head tilt alone (the hips stay where they are)."""
    if lean:
        piv = (M[B("L", "thigh")].translation + M[B("R", "thigh")].translation) / 2
        R = Matrix.Translation(piv) @ Matrix.Rotation(lean * LEAN_HIP, 4, "Y") @ Matrix.Translation(-piv)
        sk.set_world(M, b, rg.hips, R @ M[rg.hips])
        for bn, w in zip(rg.spine, SPINE_SHARE):
            h = M[bn].translation.copy()
            R = Matrix.Translation(h) @ Matrix.Rotation(lean * (1.0 - LEAN_HIP) * w, 4, "Y") @ Matrix.Translation(-h)
            sk.set_world(M, b, bn, R @ M[bn])
    back = -NECK_COUNTER * lean - head
    if back:
        chain_ = rg.neck + [rg.head]
        for bn in chain_:
            h = M[bn].translation.copy()
            R = Matrix.Translation(h) @ Matrix.Rotation(back / len(chain_), 4, "Y") @ Matrix.Translation(-h)
            sk.set_world(M, b, bn, R @ M[bn])


def solve(M, b, x, limb, pos, rot, pole=None, knee_fwd=False):
    up, lo, en = (B(x, k) for k in LIMB[limb])
    if limb == "hand":
        # the arm with an anatomical elbow: the forearm turns from the upper arm about the hinge only, its turn goes
        # to the twist bones (climb_lib.solve_arm); the elbow toward pole (the current elbow when none is given)
        return L.solve_arm(sk, M, b, rg, x, pos, rot, pole if pole is not None else M[lo].translation.copy(), HINGE[x])
    if limb == "foot" and knee_fwd and pole is None:
        # designed frames: the knee bends forward (the way the character faces) and a little outward
        S_ = M[up].translation
        # (straight up while the foot is behind the rungs' plane, so the knee rises between body and trellis,
        # turning smoothly to forward and up as the foot comes over the edge: no knee flip between frames)
        wf = L.smoothstep((pos.x - (sp["rung_x"] - 0.14)) / 0.16)
        pole = (S_ + pos) / 2 + Vector((0.08, 0.0, 0.4)).lerp(Vector((0.3, 0.0, 0.3)), wf)
    return L.solve_limb(sk, M, b, up, lo, en, pos, rot, pole)


def elbow_pole(M, x, W, phi):
    """A pole for the elbow: from pointing down and out (the README's hand IK), turned phi radians about the
    shoulder-to-wrist line."""
    S_ = M[B(x, "upperarm")].translation
    ax = (W - S_)
    ax = ax.normalized() if ax.length > 1e-6 else Vector((1.0, 0.0, 0.0))
    ref = Vector((0.0, 0.6 if x == "L" else -0.6, -1.0))
    ref = ref - ax * ref.dot(ax)
    if ref.length < 1e-6:
        ref = Vector((-1.0, 0.0, 0.0))
    ref.normalize()
    return S_ + (W - S_) * 0.5 + (Quaternion(ax, phi) @ ref) * 0.2


def swivel_pole(M, x, phi):
    """The elbow's pole turned phi radians about the shoulder-to-wrist line (from the current elbow)."""
    S_ = M[B(x, "upperarm")].translation
    E = M[B(x, "forearm")].translation
    W = M[B(x, "hand")].translation
    ax = (W - S_).normalized()
    return S_ + Quaternion(ax, phi) @ (E - S_)


def wrist_cost(M, x, press=False):
    """The wrist's angles against their aims (the forearm's turn from neutral, extension, flexion, side bend), each
    steeply dearer past its aim and far dearer past its limit (a palm flat on the roof: extension aim 75, limit 85),
    and an elbow pinned to the ribs or raised past the shoulder."""
    tw, ext, side = L.wrist_angles(sk, M, rg, x, HINGE[x])
    v = dict(turn=abs(tw), extension=max(0.0, ext), flexion=max(0.0, -ext), radial=max(0.0, side), ulnar=max(0.0, -side))
    aim = dict(WRIST_AIM, extension=PRESS_EXT_AIM) if press else WRIST_AIM
    lim = dict(WRIST_LIM, extension=PRESS_EXT_LIM) if press else WRIST_LIM
    c = sum((v[k] / aim[k]) ** 2 + 25.0 * (max(0.0, v[k] - aim[k]) / aim[k]) ** 2 +
            400.0 * (max(0.0, v[k] - lim[k] + 1.0) / aim[k]) ** 2 for k in v)
    E = M[B(x, "forearm")].translation
    S_ = M[B(x, "upperarm")].translation
    sgn = 1 if x == "L" else -1
    if (E.y - M[rg.hips].translation.y) * sgn < 0.06:      # the elbow pinned to the ribs
        c += ((0.06 - (E.y - M[rg.hips].translation.y) * sgn) / 0.03) ** 2
    if E.z > S_.z + 0.02:                                     # the elbow up past the shoulder
        c += ((E.z - S_.z - 0.02) / 0.03) ** 2
    return c, (tw, ext, side)


def finger_blend(b, x, wg, wp):
    for bn in rg.fingers(x):
        v = b[bn]
        if wg > 0:
            v = L.blend_basis(v, POSES["grip"][bn], wg)
        if wp > 0:
            v = L.blend_basis(v, POSES["press"][bn], wp)
        b[bn] = v


# ------------------------------------------------------------------------------------------------ a clip's plan
class Plan:
    """One clip: per frame the raw (retargeted) bases and the vertical placement, the contacts, and after solving
    the body parameters, the limb targets and the final bases."""

    def __init__(self, name, frames, z_off, contacts, loop=False, rise_rungs=0, family="up"):
        self.name, self.raw, self.z_off, self.con = name, frames, z_off, contacts
        self.n = len(frames)
        self.loop, self.rise, self.family = loop, rise_rungs, family
        self.dx = [0.0] * self.n
        self.dz = [0.0] * self.n
        self.lean = [0.0] * self.n
        self.head = [0.0] * self.n
        self.fixed = {}          # frame -> (dx, dz, lean, head) held from a neighbouring loop (joins)
        self.pref_dx = [0.0] * self.n     # where the hips would be without the knees' and legs' limits (designed
        self.pref_dz = [0.0] * self.n     # frames: the designed path; captured frames: the capture's own)
        self.pref_lean = [0.0] * self.n
        self.notes = []
        self.join_corr = {}
        self.designed = set()     # frames of a designed mantle (their body follows the design exactly)

    def active(self, key, t):
        for c in self.con[key]:
            if c["a"] <= t <= c["b"]:
                return c
        return None

    def base(self, t):
        b = {k: v.copy() for k, v in self.raw[t].items()}
        M = sk.world(b)
        place_body(M, b, self.z_off[t], self.dx[t], self.dz[t], self.lean[t], self.head[t])
        return M, b


def ref_world(plan, t):
    """The placed raw pose (no body changes): the reference the contacts' targets are taken from."""
    b = {k: v.copy() for k, v in plan.raw[t].items()}
    M = sk.world(b)
    place_body(M, b, plan.z_off[t], 0.0, 0.0, 0.0, 0.0)
    return M


def contact_targets(plan, shared=None):
    """Each contact's target, fixed for the whole contact (no sliding): feet (pos, rot); rung grips (k, yb); roof
    palms (px, py, yaw). shared: targets of contacts a neighbouring loop already fixed (joins and seams)."""
    for key, lst in plan.con.items():
        x, limb = key.split("_")
        for c in lst:
            if "tgt" in c:
                continue
            fr = (c["a"] + c["b"]) // 2
            Mr = ref_world(plan, min(max(fr, 0), plan.n - 1))
            if limb == "foot":
                Mf = Mr[B(x, "foot")]
                fwd = L.rot_of(Mf) @ Vector(SOLE[x]["forward"])
                yaw = math.atan2(fwd.y, fwd.x)
                yaw = max(-math.radians(18), min(math.radians(18), yaw))
                fwd = Vector((math.cos(yaw), math.sin(yaw), 0.0))
                if c["kind"] == "rung":
                    y_c = (Mf @ Vector(SOLE[x]["point"])).y
                    lim = sp["rail_y"] - 0.075
                    y_c = max(-lim, min(lim, y_c))
                    c["tgt"] = foot_on_rung(x, c["k"], y_c, fwd)
                else:
                    c["tgt"] = foot_flat(x, Mf.translation.copy(), fwd, c["kind"] == "roof")
            else:
                if c["kind"] == "rung":
                    Ms = Mr[B(x, "palm_socket")]
                    yb = (Ms.translation + L.rot_of(Ms) @ BAR[x][0]).y
                    lim = sp["rail_y"] - 0.08
                    sgn = 1 if x == "L" else -1
                    # mostly at the shoulder's width: the forearm then comes up square to the rung and the wrist
                    # needs little side bend; a quarter of the capture's own width keeps its asymmetry
                    yb = sgn * (0.75 * SHOULDER_Y[x] + 0.25 * abs(yb))
                    yb = max(-lim, min(lim, yb))
                    if yb * sgn < 0.07:
                        yb = 0.07 * sgn
                    c["tgt"] = (c["k"], yb)
                else:
                    Ms = Mr[B(x, "palm_socket")]
                    sgn = 1 if x == "L" else -1
                    c["tgt"] = (sp["roof_edge_x"] + ROOF_HAND_IN + 0.02, sgn * 0.12, math.radians(-12 * sgn))


# ------------------------------------------------------------------------------------------------ the body solve
def standing(plan, t):
    return [(x, c) for x in RIG.SIDES for c in [plan.active(x + "_foot", t)] if c is not None]


def holding(plan, t):
    return [(x, c) for x in RIG.SIDES for c in [plan.active(x + "_hand", t)] if c is not None]


def legs_at(plan, t, dx, dz):
    """The standing legs posed with the hips moved by dx, dz: (M, the legs' skin, the leg reach ratios)."""
    b = {k: v.copy() for k, v in plan.raw[t].items()}
    M = sk.world(b)
    place_body(M, b, plan.z_off[t], dx, dz, 0.0, 0.0)
    ratios = {}
    mask = np.zeros(len(skin.rest), dtype=bool)
    for x, c in standing(plan, t):
        pos, rot = c["tgt"]
        ratios[x], _ = solve(M, b, x, "foot", pos, rot, knee_fwd=t in plan.designed)
        mask |= MASK_LEG[x]
    return M, (skin.points(M, mask) if mask.any() else None), ratios


def knee_bound(plan, t, dz):
    """The furthest toward the wall (dx) the hips can be at frame t with every standing leg's skin CLEAR off the
    trellis's rungs, rails and brackets (bisection on the real skin)."""
    # the search runs round where the hips would go (the capture's place, or a designed mantle's path)
    lo, hi = min(-0.32, plan.pref_dx[t] - 0.40), max(0.12, plan.pref_dx[t] + 0.03)
    if not standing(plan, t):
        return hi

    def clear(dx):
        _, P, _ = legs_at(plan, t, dx, dz)
        if P is None:
            return 1.0
        return min(cyl_clear(P)[0], -solids.worst(P, 0.0, ("roof", "wall"))[0])

    def ok(dx):
        return clear(dx) >= CLEAR
    if ok(hi):
        return hi
    if not ok(lo):
        # nowhere clear: the place with the most clearance (the self-check will show what is left)
        cands = [lo + i * (hi - lo) / 20.0 for i in range(21)]
        return max(cands, key=clear)
    for _ in range(13):
        mid = (lo + hi) / 2
        if ok(mid):
            lo = mid
        else:
            hi = mid
    return lo


def leg_drop(plan, t, dx):
    """The highest the hips may go at frame t (dz from the raw pose; negative: they must come down) with each
    standing leg still reaching its foothold."""
    b = {k: v.copy() for k, v in plan.raw[t].items()}
    M = sk.world(b)
    place_body(M, b, plan.z_off[t], dx, 0.0, 0.0, 0.0)
    dz = 1.0
    for x, c in standing(plan, t):
        Hj = M[B(x, "thigh")].translation
        A = c["tgt"][0]
        hor = math.hypot(Hj.x - A.x, Hj.y - A.y)
        Lr = REACH_LEG * LEG_LEN[x]
        if hor >= Lr:
            dz = min(dz, A.z - Hj.z)
            continue
        zmax = A.z + math.sqrt(Lr * Lr - hor * hor)
        dz = min(dz, zmax - Hj.z)
    return dz


def hand_wrist_target(plan, t, x, c, M):
    """Where a held hand's wrist must be at frame t (the grip's roll from the shoulder's direction)."""
    if c["kind"] == "rung":
        k, yb = c["tgt"]
        S_ = M[B(x, "upperarm")].translation
        Bp = Vector((sp["rung_x"], yb, L.rung_z(sp, k)))
        d = Bp - S_
        elev = math.atan2(d.z, max(1e-6, d.x)) + math.radians(12)
        return hand_on_rung(x, k, yb, elev)[0]
    px, py, yaw = c["tgt"]
    return hand_on_roof(x, px, py, yaw)[0]


def reach_at(plan, t, dx, dz, lean):
    b = {k: v.copy() for k, v in plan.raw[t].items()}
    M = sk.world(b)
    place_body(M, b, plan.z_off[t], dx, dz, lean, 0.0)
    worst = 0.0
    for x, c in holding(plan, t):
        W = hand_wrist_target(plan, t, x, c, M)
        worst = max(worst, (W - M[B(x, "upperarm")].translation).length / ARM_LEN[x])
    return worst


RUNG_CYL = [it for it in CYL if it[0].startswith("rung")]


HAND_R = {"held": 0.05, "moving": 0.07}    # m: a hand's skin round its grip point / round its hand bone


def face_rung_gap(plan, t, dx, dz, lean, head=0.0):
    """The face and hair's nearest distance to any rung, and to where each hand will be (a held hand: a ball of
    HAND_R round its grip point on the rung; a hand between holds: round its path's hand bone), at frame t with the
    body placed by dx, dz, lean (and the head tilted back by head). Round 5: the body goes back for the hands too
    (round 5's first fits had the face 0-5 mm from a hand holding the rung at face height)."""
    b = {k: v.copy() for k, v in plan.raw[t].items()}
    M = sk.world(b)
    place_body(M, b, plan.z_off[t], dx, dz, lean, head)
    P = skin.points(M, MASK_FACE)
    g = min(float((-L.Solids.depth(P, kind, prm)).min()) for _, kind, prm in RUNG_CYL)
    for x in RIG.SIDES:
        c = plan.active(x + "_hand", t)
        if c is not None and c["kind"] == "rung" and "tgt" in c:
            k, yb = c["tgt"]
            p, r = np.array((sp["rung_x"], yb, L.rung_z(sp, k))), HAND_R["held"]
        else:
            path = swing_path(plan, x + "_hand", t)
            if path is None:
                continue
            p, r = np.array(path[0]), HAND_R["moving"]
        g = min(g, float(np.linalg.norm(P - p, axis=1).min()) - r)
    return g


def head_clear(plan, t, dx, dz, lean, head):
    b = {k: v.copy() for k, v in plan.raw[t].items()}
    M = sk.world(b)
    place_body(M, b, plan.z_off[t], dx, dz, lean, head)
    P = skin.points(M, MASK_HEAD)
    return min(cyl_clear(P)[0], -all_clear(P)[0])


def erode(vals, w, loop):
    n = len(vals)
    out = []
    for i in range(n):
        lst = []
        for j in range(-w, w + 1):
            k = i + j
            if loop:
                k %= (n - 1)
            elif k < 0 or k >= n:
                continue
            lst.append(vals[k])
        out.append(min(lst))
    return out


def smooth_below(vals, w, loop):
    """A smooth curve that never rises above vals (moving minimum, then moving average of the same width)."""
    return L.smooth_list(erode(vals, w, loop), w, loop)


def smooth_above(vals, w, loop):
    return [-v for v in smooth_below([-v for v in vals], w, loop)]


def body_solve(plan):
    """dx, dz, lean, head per frame (see the module's step 3), smooth, with frames held by a neighbouring loop
    kept as they are."""
    n, loop = plan.n, plan.loop
    w = F(T_SMOOTH)
    fix = plan.fixed
    dz = [0.0] * n
    dx = [0.0] * n
    dz = list(plan.pref_dz)
    for it in range(3 if plan.designed else 2):     # (a designed path's height moves more between rounds)
        kb = [knee_bound(plan, t, dz[t]) if t not in fix else fix[t][0] for t in range(n)]
        want = [min(plan.pref_dx[t], kb[t] - 0.002) if t not in fix else fix[t][0] for t in range(n)]
        dx = smooth_below(want, w, loop)
        dz_need = [leg_drop(plan, t, dx[t]) if t not in fix else fix[t][1] for t in range(n)]
        dzw = [min(plan.pref_dz[t], v) for t, v in enumerate(dz_need)]
        dz = smooth_below(dzw, w, loop)
        if plan.designed:
            # a designed mantle's height follows its own path (already smooth) wherever the legs reach, without
            # the lag a moving minimum would add (its distance from the trellis keeps the moving minimum, which
            # starts going back before a knee would reach a rung instead of jumping back when it does)
            dzd = L.smooth_list(dzw, max(1, w // 2), loop)
            lim_dz = [min(dzd[t], dz_need[t]) if t in plan.designed else dz[t] for t in range(n)]
            # (and stays continuous where a leg lets go and its limit disappears: a short moving minimum)
            dzs = smooth_below(lim_dz, max(1, w // 2), loop)
            for t in plan.designed:
                dz[t] = dzs[t]
        for t in fix:
            dx[t], dz[t] = fix[t][0], fix[t][1]
    plan.kb = kb
    # the lean the arms need, then the head tilt the face needs
    need = []
    for t in range(n):
        if t in fix:
            need.append(fix[t][2])
            continue
        if not holding(plan, t):
            need.append(plan.pref_lean[t])
            continue
        lv = plan.pref_lean[t]
        while lv < LEAN_MAX and reach_at(plan, t, dx[t], dz[t], lv) > REACH_ARM:
            lv += math.radians(2.0)
        need.append(min(lv, max(LEAN_MAX, plan.pref_lean[t])))
    lean = smooth_above(need, w, loop)
    lean = [min(max(LEAN_MAX, plan.pref_lean[t]), v) for t, v in enumerate(lean)]
    # where the arms still can't reach, the body comes closer as far as the knees allow
    for t in range(n):
        if t in fix:
            continue
        while reach_at(plan, t, dx[t], dz[t], lean[t]) > REACH_ARM and dx[t] < kb[t] - 0.003:
            dx[t] = min(kb[t] - 0.003, dx[t] + 0.005)
    # smooth again under the knees' limit, which can drop suddenly when a foot lands: the moving minimum starts
    # going back before it, instead of jumping back on that frame
    dx = smooth_below([min(a, b) for a, b in zip(smooth_above(dx, w, loop), [k - 0.002 for k in kb])], w, loop)
    # round 5: the face and hair FACE_CLEAR from every rung by moving the body back (not by tilting the head alone),
    # as far as the arms still reach their holds
    bk_need, bk_cap = [], []
    for t in range(n):
        if t in fix:
            bk_need.append(0.0)
            bk_cap.append(0.0)
            continue
        bk = 0.0
        while bk < 0.08 and face_rung_gap(plan, t, dx[t] - bk, dz[t], lean[t]) < FACE_CLEAR:
            bk += 0.01
        bk_need.append(bk)
        cap = 0.08                                 # as far back as the held hands still reach (round 5 dev4: the
        while cap > 0.0 and holding(plan, t) and \
                reach_at(plan, t, dx[t] - cap, dz[t], lean[t]) > REACH_ARM + 0.01:   # smoothing passed it)
            cap -= 0.005
        bk_cap.append(max(0.0, cap))
    bk_s = smooth_below([min(a, c) for a, c in zip(smooth_above(bk_need, w, loop), bk_cap)], w, loop)
    dx = [dx[t] if t in fix else dx[t] - bk_s[t] for t in range(n)]
    plan.face_back = bk_s
    # what the body can't clear (a hold out of reach further back) the head's tilt back clears from the rungs
    hd = []
    for t in range(n):
        if t in fix:
            hd.append(fix[t][3])
            continue
        h = 0.0
        # (round 5: the head also tilts back toward FACE_CLEAR from the rungs where the body could not go back far
        # enough, so the face clears the hand holding that rung too)
        while h < HEAD_BACK_MAX and (head_clear(plan, t, dx[t], dz[t], lean[t], h) < CLEAR or
                                     face_rung_gap(plan, t, dx[t], dz[t], lean[t], h) < FACE_CLEAR):
            h += math.radians(3.0)
        hd.append(h)
    head = smooth_above(hd, w, loop)
    for t in fix:
        dx[t], dz[t], lean[t], head[t] = fix[t]
    plan.dx, plan.dz, plan.lean, plan.head = dx, dz, lean, head
    plan.lean_need, plan.dz_need = need, dz_need


def enforce_holds(plan):
    """The always-held rule, made true on the contacts: on every frame with no foot on the ground or the roof a
    hand holds (past its fingers' closing and before their opening), and a foot leaves the ground or the roof
    for a rung only once a hand holds. A hand takes its first hold earlier (if it can reach it then) or a foot
    stays down longer; a hand lets go of a rung later when the other hand hasn't closed yet."""
    n = plan.n
    nc, no = F(T_CLOSE) + 1, F(T_OPEN) + 1

    def held(c, t):
        a, b = held_of(plan, "L_hand", c)            # (the window depends only on the contact)
        return a <= t <= b

    def any_held(t):
        return any(held(c, t) for x in RIG.SIDES for c in plan.con[x + "_hand"])

    def supported(t):
        # R1's first way (round 5): BOTH feet on the ground or the roof; round 4 took one foot as enough here, so
        # climb_off_bottom let go of its last rung while one foot was still in the air
        return all((c is not None and c["kind"] in ("ground", "roof"))
                   for c in (plan.active(x + "_foot", t) for x in RIG.SIDES))

    def next_of(lst, c):
        later = [d for d in lst if d["a"] > c["b"]]
        return min(later, key=lambda d: d["a"]) if later else None

    # feet leaving the ground or the roof for a rung
    for x in RIG.SIDES:
        lst = sorted(plan.con[x + "_foot"], key=lambda c: c["a"])
        for c0, c1 in zip(lst, lst[1:]):
            if c0["kind"] not in ("ground", "roof") or c1["kind"] != "rung" or not 0 <= c0["b"] + 1 < n:
                continue
            leave = c0["b"] + 1
            if any_held(leave):
                continue
            # the first hold that comes after: taken earlier, if the hand reaches it by then
            cands = [(c, k) for k in ("L_hand", "R_hand") for c in plan.con[k] if c["a"] > leave - nc and c["a"] < n]
            moved = False
            for c, k in sorted(cands, key=lambda ck: ck[0]["a"]):
                a_new = max(0, leave - nc)
                M, _ = plan.base(a_new)
                W = hand_wrist_target(plan, a_new, k[0], c, M)
                if (W - M[B(k[0], "upperarm")].translation).length / ARM_LEN[k[0]] <= REACH_ARM + 0.02:
                    prev = [d for d in plan.con[k] if d["b"] < c["a"]]
                    if not prev or max(d["b"] for d in prev) < a_new - 2:
                        plan.notes.append("%s %s takes rung/roof hold at %d instead of %d (a hand holds before %s foot "
                                          "leaves the %s)" % (plan.name, k, a_new, c["a"], x, c0["kind"]))
                        c["a"] = a_new
                        moved = True
                        break
            if not moved:
                t = leave
                while t < c1["b"] - F(0.3) and not any_held(t):
                    t += 1
                plan.notes.append("%s %s foot stays on the %s till %d (was %d): no hand held" % (plan.name, x, c0["kind"],
                                                                                                t - 1, c0["b"]))
                c0["b"] = t - 1
                if c1["a"] - c0["b"] < F(0.3):
                    c1["a"] = min(c1["b"] - 2, c0["b"] + F(0.3))
    # both hands changing over: the one letting go keeps its hold till the other has closed on its own
    for it in range(4):
        changed = False
        for t in range(n):
            if supported(t) or any_held(t):
                continue
            best = None
            for k in ("L_hand", "R_hand"):
                for c in plan.con[k]:
                    if c.get("keep_b") or not (t - F(0.4) <= c["b"] <= t + no):
                        continue
                    nb = t + no
                    nx = next_of(plan.con[k], c)
                    if nb >= n - 1 or (nx is not None and nb >= nx["a"] - F(0.2)):
                        continue
                    if best is None or nb - c["b"] < best[0]:
                        best = (nb - c["b"], c, k, nb)
            if best is not None:
                _, c, k, nb = best
                plan.notes.append("%s %s lets go of its hold at %d instead of %d (the other hand had not closed)" %
                                  (plan.name, k, nb, c["b"]))
                c["b"] = nb
                changed = True
        if not changed:
            break


def trim_unreachable(plan):
    """A foot whose leg can't reach its foothold at the start or end of its stance leaves earlier or lands later
    (by up to T_TRIM); a hand that can't reach its hold does the same. Contacts at a clip's own edge are kept
    when they continue in a neighbouring clip (loops: through the seam)."""
    tmax = F(T_TRIM)
    for key, lst in plan.con.items():
        x, limb = key.split("_")
        keep = []
        for c in lst:
            def far(t):
                M, b = plan.base(t)
                if limb == "foot":
                    return (c["tgt"][0] - M[B(x, "thigh")].translation).length / LEG_LEN[x] > REACH_LEG + 0.008
                W = hand_wrist_target(plan, t, x, c, M)
                return (W - M[B(x, "upperarm")].translation).length / ARM_LEN[x] > REACH_ARM + 0.03
            a0, b0 = c["a"], c["b"]
            if b0 < 0 or a0 > plan.n - 1:
                keep.append(c)
                continue
            edge_a = c.get("keep_a") or a0 <= 0
            edge_b = c.get("keep_b") or b0 >= plan.n - 1
            while not edge_b and c["b"] > c["a"] + 2 and c["b"] > b0 - tmax and far(c["b"]):
                c["b"] -= 1
            while not edge_a and c["a"] < c["b"] - 2 and c["a"] < a0 + tmax and far(c["a"]):
                c["a"] += 1
            if (c["a"], c["b"]) != (a0, b0):
                c["trimmed_from"] = [a0, b0]
                plan.notes.append("%s %s %s %d-%d trimmed to %d-%d (reach)" % (plan.name, key, c["kind"], a0, b0,
                                                                              c["a"], c["b"]))
            keep.append(c)
        plan.con[key] = keep


# ------------------------------------------------------------------------------------------------ swings
def ease(u, a, b):
    return L.smoother((u - a) / (b - a)) if b > a else float(u >= b)


def foot_target_at(plan, x, t):
    c = plan.active(x + "_foot", t)
    return c["tgt"] if c is not None else None


def neighbours(plan, key, t):
    """The contacts before and after frame t for one limb (loops: round the seam, one cycle on or back)."""
    lst = sorted(plan.con[key], key=lambda c: c["a"])
    prev = [c for c in lst if c["b"] < t]
    nxt = [c for c in lst if c["a"] > t]
    per = plan.n - 1
    shift_p = shift_n = 0
    if plan.loop:
        if not prev and lst:
            prev, shift_p = [lst[-1]], -per
        if not nxt and lst:
            nxt, shift_n = [lst[0]], per
    return (prev[-1] if prev else None, shift_p), (nxt[0] if nxt else None, shift_n)


def rise_shift(plan, shift):
    if not plan.loop or shift == 0:
        return Vector()
    return Vector((0.0, 0.0, (1 if shift > 0 else -1) * plan.rise * s_))


def end_pose_of(plan, c, x, limb, at_end):
    """The end bone's (pos, rot) when it leaves (at_end) or reaches a contact."""
    if limb == "foot":
        return c["tgt"]
    t = c["b"] if at_end else c["a"]
    t = min(max(t, 0), plan.n - 1)
    M, b = plan.base(t)
    if c["kind"] == "rung":
        k, yb = c["tgt"]
        S_ = M[B(x, "upperarm")].translation
        d = Vector((sp["rung_x"], yb, L.rung_z(sp, k))) - S_
        elev = math.atan2(d.z, max(1e-6, d.x)) + math.radians(12)
        p, R, _ = hand_on_rung(x, k, yb, elev)
        return p, R
    px, py, yaw = c["tgt"]
    p, R, _ = hand_on_roof(x, px, py, yaw)
    return p, R


def swing_path(plan, key, t):
    """The end bone's (pos, rot) at frame t between two contacts: back behind the rungs' plane, along, then onto the
    next hold from above; before the first contact or after the last one, None (the capture's own path)."""
    x, limb = key.split("_")
    (ca, sa), (cb, sb) = neighbours(plan, key, t)
    if ca is None or cb is None:
        return None
    a1, b0 = ca["b"] + sa, cb["a"] + sb
    pA, RA = end_pose_of(plan, ca, x, limb, True)
    pB, RB = end_pose_of(plan, cb, x, limb, False)
    pA = pA + rise_shift(plan, sa)
    pB = pB + rise_shift(plan, sb)
    u = (t - a1) / float(max(1, b0 - a1))
    roof_b = cb["kind"] == "roof" or ca["kind"] == "roof"
    long_rise = limb == "foot" and (roof_b or abs(pB.z - pA.z) > 2.5 * s_)   # (a loop's step is 2 rungs)
    back = (BACK_FOOT + 0.08 if long_rise else BACK_FOOT) if limb == "foot" else BACK_HAND
    x_back = min(pA.x, pB.x) - back
    if limb == "foot" and cb["kind"] == "roof":
        x_back = min(pA.x - back, pB.x)
    if limb == "foot" and ca["kind"] in ("ground",) and cb["kind"] == "rung":
        x_back = pB.x - back
    xa = pA.x + (x_back - pA.x) * ease(u, 0.0, 0.32)
    xx = xa + (pB.x - x_back) * ease(u, 0.62, 0.97)
    up = pB.z >= pA.z
    lift = 0.065 if roof_b else LIFT          # over the coping's edge a foot or hand clears it by more
    z_top = max(pA.z, pB.z) + lift
    if up:
        r0 = 0.28 if long_rise else 0.08          # a long step up moves back off its rung before it rises
        zz = pA.z + (z_top - pA.z) * ease(u, r0, 0.72) + (pB.z - z_top) * ease(u, 0.72, 1.0)
    else:
        z_mid = pA.z + (lift if roof_b else LIFT * 0.6)
        zz = pA.z + (z_mid - pA.z) * ease(u, 0.0, 0.22) + (pB.z + LIFT - z_mid) * ease(u, 0.22, 0.8) + \
            (-LIFT) * ease(u, 0.8, 1.0)
    if roof_b and limb == "hand":
        zz = max(zz, min(pA.z, pB.z) + (0.0 if u < 0.15 or u > 0.85 else 0.03))
    yy = pA.y + (pB.y - pA.y) * ease(u, 0.15, 0.85)
    R = RA.slerp(RB, ease(u, 0.1, 0.9))
    return Vector((xx, yy, zz)), R


def span(plan, c):
    """A contact's whole hold in this clip's frames, (a, b, linked_a, linked_b): a loop's hold through its seam runs
    from the end piece's start to the start piece's end one cycle on (round 5: round 4 eased neither piece at the
    seam, so the fingers opened only through the seam's correction while the hold still counted); linked: the hold
    runs on into a neighbouring clip (a transition's first or last frame), so it doesn't ease there."""
    per = plan.n - 1
    a, b = c["a"], c["b"]
    if plan.loop and c.get("seam_of") is not None:
        b = c["seam_of"]["b"] + per
    if plan.loop and c.get("seam_from") is not None:
        a = c["seam_from"]["a"] - per
    la = (not plan.loop) and bool(c.get("keep_a") or c["a"] <= 0)
    lb = (not plan.loop) and bool(c.get("keep_b") or c["b"] >= per)
    return a, b, la, lb


def held_of(pl, key, d):
    """The frames a contact bears weight and must pass its measure (climb_check.py's R2), in this clip's frames: a
    hand on a rung once its fingers have closed and until they start to open (the whole hold through a loop's seam
    counted as one; no easing where it runs on into a neighbouring clip); every other support over its whole
    contact. An empty window (b < a) is not a support: the export drops it (round 5)."""
    a, b = max(0, d["a"]), min(pl.n - 1, d["b"])
    if key.endswith("_hand") and d["kind"] == "rung":
        A, Bb, la, lb = span(pl, d)
        a = max(a, A if la else A + F(T_CLOSE))
        b = min(b, Bb if lb else Bb - F(T_OPEN))
    return [a, b]


def finger_weight(plan, x, t, kind):
    """1 through a contact, eased over T_CLOSE as the hand arrives and T_OPEN before it leaves (loops: round the
    seam, the hold through it as one; a contact running on into a neighbouring clip doesn't ease there)."""
    nc, no = F(T_CLOSE), F(T_OPEN)
    per = plan.n - 1
    w = 0.0
    for c in plan.con[x + "_hand"]:
        if c["kind"] != kind:
            continue
        a0, b0, la, lb = span(plan, c)
        for sh in ((-per, 0, per) if plan.loop else (0,)):
            a, b = a0 + sh, b0 + sh
            if not (a - 1 <= t <= b + 1):
                continue
            v = 1.0
            if not la and t < a + nc:
                v = min(v, L.smoothstep((t - a + 1) / float(nc + 1)))
            if not lb and t > b - no:
                v = min(v, L.smoothstep((b + 1 - t) / float(no + 1)))
            if a <= t <= b:
                w = max(w, v)
    return w


def approach(plan, key, t, M):
    """Before a limb's first hold or after its last: its own (capture or designed) pose eased onto the hold over
    T_APPROACH, or off it; None when no hold is that near."""
    x, limb = key.split("_")
    (ca, sa), (cb, sb) = neighbours(plan, key, t)
    nap = F(T_APPROACH)
    en = B(x, LIMB[limb][2])
    pF, RF = M[en].translation.copy(), L.rot_of(M[en])
    def bulge(c, w):
        # a hand coming onto or off a rung passes behind the rungs' plane, clear of the rung next to it
        if limb == "hand" and c["kind"] == "rung":
            # round 5: and out to the hand's own side, so it passes beside the face rather than across it (round 5's
            # checks found the approaching hands crossing the face and hair in the bottom clips)
            s = 1.0 if x == "L" else -1.0
            return Vector((-BACK_HAND * math.sin(math.pi * w), s * 0.06 * math.sin(math.pi * w), 0.0))
        return Vector()
    if ca is None and cb is not None and cb["a"] + sb - t <= nap:
        pB, RB = end_pose_of(plan, cb, x, limb, False)
        w = L.smoother(1.0 - (cb["a"] + sb - t) / float(nap))
        return pF.lerp(pB, w) + bulge(cb, w), RF.slerp(RB, w)
    if cb is None and ca is not None and t - (ca["b"] + sa) <= nap:
        pA, RA = end_pose_of(plan, ca, x, limb, True)
        w = L.smoother(1.0 - (t - (ca["b"] + sa)) / float(nap))
        return pF.lerp(pA, w) + bulge(ca, w), RF.slerp(RA, w)
    return None


def near_hold(plan, key, t, span):
    """1 at a limb's hold, fading to 0 span frames before it starts and after it ends (loops: round the seam)."""
    per = plan.n - 1
    w = 0.0
    for c in plan.con[key]:
        for sh in ((-per, 0, per) if plan.loop else (0,)):
            a, b = c["a"] + sh, c["b"] + sh
            if a <= t <= b:
                return 1.0
            if a - span <= t < a:
                w = max(w, L.smoothstep(1.0 - (a - t) / float(span)))
            if b < t <= b + span:
                w = max(w, L.smoothstep(1.0 - (t - b) / float(span)))
    return w


# ------------------------------------------------------------------------------------------------ the final solve
def solve_frame(plan, t, push=None):
    """The final bases at frame t. push: per hand, a world offset applied to the palm while its fingers move."""
    M, b = plan.base(t)
    info = {}
    for x in RIG.SIDES:
        key = x + "_foot"
        c = plan.active(key, t)
        tgt = c["tgt"] if c is not None else (swing_path(plan, key, t) or approach(plan, key, t, M))
        if tgt is not None:
            pos, rot = tgt
            if c is None:                 # a swing never aims past the leg's reach
                Hj = M[B(x, "thigh")].translation
                dv = pos - Hj
                lim = REACH_LEG * LEG_LEN[x]
                if dv.length > lim:
                    pos = Hj + dv.normalized() * lim
            ratio, miss = solve(M, b, x, "foot", pos, rot, knee_fwd=t in plan.designed)
            info[key] = dict(ratio=ratio, miss=miss)
        wt = near_hold(plan, key, t, F(T_CLOSE))     # the boot's toe straight while it stands (eased in and out)
        if wt > 0:
            tb = B(x, "toe")
            b[tb] = L.blend_basis(b[tb], Matrix.Translation(b[tb].translation), wt)
            sk.subtree(M, b, B(x, "foot"))
    for x in RIG.SIDES:
        key = x + "_hand"
        c = plan.active(key, t)
        wg = finger_weight(plan, x, t, "rung")
        wp = finger_weight(plan, x, t, "roof")
        off = (push or {}).get(x)
        if c is not None and c["kind"] == "rung":
            k, yb = c["tgt"]
            best = None
            S_ = M[B(x, "upperarm")].translation
            d = Vector((sp["rung_x"], yb, L.rung_z(sp, k))) - S_
            elev0 = math.atan2(d.z, max(1e-6, d.x)) + math.radians(12)
            # the elbow's swivel and the grip's roll round the rung, picked for the most natural wrist (turn from
            # neutral, extension, flexion, side bend against their aims)
            cands = []
            for phi in (-1.4, -1.05, -0.7, -0.35, 0.0, 0.35, 0.7, 1.05, 1.4):
                for elev in (elev0 - 0.6, elev0 - 0.3, elev0, elev0 + 0.3, elev0 + 0.6):
                    b2 = {kk: v.copy() for kk, v in b.items()}
                    M2 = {kk: v.copy() for kk, v in M.items()}
                    pos, rot, _ = hand_on_rung(x, k, yb, elev, off)
                    ratio, miss = solve(M2, b2, x, "hand", pos, rot, elbow_pole(M2, x, pos, phi))
                    cost, ang = wrist_cost(M2, x)
                    cost += 200.0 * miss + 0.05 * abs(phi) + 0.1 * abs(elev - elev0)
                    cands.append((cost, phi, elev, ratio, miss, ang, M2))
            # round 5: the arm's own skin kept off the rungs (climb_on_bottom's left forearm went 6.5 mm into rung 4
            # with round 4's hinge elbow): the few most natural wrists, the one whose arm is clearest wins
            cands.sort(key=lambda c_: c_[0])
            best = None
            for cost, phi, elev, ratio, miss, ang, M2 in cands[:6]:
                ac = cyl_clear(skin.points(M2, MASK_ARM[x]))[0]
                cost += 60.0 * (max(0.0, CLEAR - ac) / 0.001) ** 2
                if best is None or cost < best[0]:
                    best = (cost, phi, elev, ratio, miss, ang)
            _, phi, elev, ratio, miss, ang = best
            plan.wrist_pick.setdefault(x, {})[t] = (phi, elev)
            phi, elev = plan.wrist_smooth.get(x, {}).get(t, (phi, elev))
            pos, rot, _ = hand_on_rung(x, k, yb, elev, off)
            ratio, miss = solve(M, b, x, "hand", pos, rot, elbow_pole(M, x, pos, phi))
            info[key] = dict(ratio=ratio, miss=miss)
        else:
            tgt = None
            if c is not None:
                px, py, yaw = c["tgt"]
                p, R_, ps = hand_on_roof(x, px, py, yaw)
                if off is not None:
                    p = p + off
                tgt = (p, R_)
            else:
                tgt = swing_path(plan, key, t) or approach(plan, key, t, M)
                if tgt is not None and off is not None:
                    tgt = (tgt[0] + off, tgt[1])
            if tgt is not None:
                S_ = M[B(x, "upperarm")].translation
                pos = tgt[0]
                dv = pos - S_
                lim = 0.985 * ARM_LEN[x]
                if dv.length > lim and c is None:       # a swing never aims past the arm's reach
                    pos = S_ + dv.normalized() * lim
                if c is None and pos.x > sp["roof_edge_x"] - 0.03 and pos.z < sp["roof_z"] + 0.05:
                    pos = Vector((pos.x, pos.y, sp["roof_z"] + 0.05))   # a free hand never dips into the roof
                if c is None:
                    # a travelling hand rides at the wrist's neutral (no turn, no bend from the rest pose, against
                    # the forearm the elbow's hinge carries) and turns into its hold's rotation only near it
                    ratio, miss = solve(M, b, x, "hand", pos, None, elbow_pole(M, x, pos, 0.0))
                    R_n = (L.rot_of(M[B(x, "forearm")]) @ REL_FH[x]).normalized()
                    w_end = near_hold(plan, key, t, F(0.25))
                    R_ = R_n.slerp(tgt[1], w_end)
                    sk.set_world(M, b, B(x, "hand"), sk.compose(M[B(x, "hand")].translation.copy(), R_))
                else:
                    ratio, miss = solve(M, b, x, "hand", pos, tgt[1], plan.roof_pole(M, x, pos) if hasattr(plan, "roof_pole")
                                        else elbow_pole(M, x, pos, 0.0))
                info[key] = dict(ratio=ratio, miss=miss)
        wo = near_hold(plan, key, t, F(0.3)) if "open" in POSES else 0.0
        if wo > 0:                        # round a hold the fingers open first (never curled into the bar)
            for bn in rg.fingers(x):
                b[bn] = L.blend_basis(b[bn], POSES["open"][bn], wo)
        finger_blend(b, x, wg, wp)
        sk.subtree(M, b, B(x, "hand"))
        prev = getattr(plan, "prev_tw", {}).get(x)
        plan.prev_tw = getattr(plan, "prev_tw", {})
        plan.prev_tw[x] = L.share_twist(sk, M, b, rg, x, prev=prev)
        info[x + "_wrist"] = L.wrist_angles(sk, M, rg, x, HINGE[x])
    return M, b, info


def smooth_wrists(plan):
    """The elbow swivel and the hand's roll on its rung, smoothed over each grip (picked frame by frame first)."""
    w = F(0.12)
    plan.wrist_smooth = {}
    for x, picks in plan.wrist_pick.items():
        out = {}
        for c in plan.con[x + "_hand"]:
            if c["kind"] != "rung" or (c.get("keep_a") and c["a"] == 0 and plan.loop):
                continue                  # (a loop's hold through its seam is smoothed as one, with its end piece)
            ts = [t for t in range(c["a"], c["b"] + 1) if t in picks]
            f = c.get("seam_of")
            if f is not None:
                ts += [t for t in range(f["a"], f["b"] + 1) if t in picks]
            if not ts:
                continue
            ph = L.smooth_list([picks[t][0] for t in ts], w)
            el = L.smooth_list([picks[t][1] for t in ts], w)
            for t, a, e in zip(ts, ph, el):
                out[t] = (a, e)
        plan.wrist_smooth[x] = out


def check_frame(M, dz_places=(0.0,)):
    P = skin.points(M)
    worst = (-1.0, None, -1, 0.0)
    for dz in dz_places:
        d, nm, i = all_clear(P, dz)
        if d > worst[0]:
            worst = (d, nm, i, dz)
    return worst, P


def face_gap(P, x):
    """The nearest distance between hand x's skin and the face and hair (vertices, the face's every other one)."""
    H = P[MASK_HAND[x]]
    F = P[MASK_FACE]
    lo, hi = H.min(0) - FACE_CLEAR, H.max(0) + FACE_CLEAR
    Fc = F[np.all((F > lo) & (F < hi), axis=1)]
    if not len(Fc):
        return 1.0
    Fc = Fc[::2] if len(Fc) > 2000 else Fc
    best = 1.0
    for i in range(0, len(H), 300):
        d = np.linalg.norm(H[i:i + 300, None, :] - Fc[None, :, :], axis=2)
        best = min(best, float(d.min()))
    return best


def face_push(P, x, M):
    g = face_gap(P, x)
    if g >= FACE_CLEAR:
        return None
    # straight out to the hand's own side (not toward the rungs, which pushed the hand into the rung it passed in
    # round 5's second fit, nor up or down along its path)
    hc = Vector(P[MASK_HAND[x]].mean(0))
    s = hc.y - M[rg.head].translation.y
    s = (1.0 if x == "L" else -1.0) if abs(s) < 0.01 else math.copysign(1.0, s)
    return Vector((0.0, s * (FACE_CLEAR - g + 0.004), 0.0)), -g


def hand_pushes(plan, M, P, t, places):
    """Per hand, where its skin goes into a rung while it isn't held (its fingers closing, opening or swinging): a
    push of the palm straight out of that rung by the depth and CLEAR_HAND."""
    out = {}
    for x in RIG.SIDES:
        Q = P[MASK_HAND[x]]
        worst = None
        for dz in places:
            for nm, kind, prm in CYL:
                d = L.Solids.depth(Q + np.array([0, 0, dz]), kind, prm)
                i = int(np.argmax(d))
                if d[i] > -CLEAR_HAND and (worst is None or d[i] > worst[0]):
                    worst = (float(d[i]), nm, kind, prm, Q[i] + np.array([0, 0, dz]))
        # the roof slab: a hand's skin in it (fingers closing on the roof, or a free hand near it) goes straight up
        # (at every place the clip repeats, as the cylinders above)
        roof_hit = None
        for dz in places:
            top = Q[:, 2] + dz - sp["roof_z"]
            over = (Q[:, 0] > sp["roof_edge_x"]) & (top > -sp["roof_t"])
            if over.any():
                dr = float(-top[over].min())
                if dr > -CLEAR_HAND and (worst is None or dr > worst[0]) and (roof_hit is None or dr > roof_hit):
                    roof_hit = dr
        if roof_hit is not None:
            out[x] = (Vector((0.0, 0.0, roof_hit + CLEAR_HAND + 0.0005)), roof_hit)
            continue
        if worst is None:
            # round 5: a hand on its way past the face keeps FACE_CLEAR from the face and hair (round 4's reaching
            # hand swept across the face in every climb_up cycle): pushed out from the head's centre
            fp = face_push(P, x, M)
            if fp is not None:
                out[x] = fp
            continue
        d, nm, kind, prm, q = worst
        a, bb, cc, mb, mc, rr, lo, hi = prm
        v = np.zeros(3)
        v[bb], v[cc] = q[bb] - mb, q[cc] - mc
        nv = np.linalg.norm(v)
        if nv < 1e-9:
            continue
        # (round 5 dev6 tried adding the face push here too: the fingers then stayed 3.5 mm in the rung they were
        # leaving; near a rung the rung push alone acts)
        out[x] = (Vector(v / nv * (d + CLEAR_HAND + 0.0005)), d)
    return out


def solve_plan(plan, places=(0.0,)):
    """All frames: the wrists picked, smoothed and solved again; hands pushed off rungs while their fingers move;
    a test of every frame against the trellis."""
    plan.wrist_pick, plan.wrist_smooth = {}, {}
    plan.prev_tw = {}
    for t in range(plan.n):
        solve_frame(plan, t)
    smooth_wrists(plan)
    out, infos, worst_all = [], [], []
    pushes = {}
    plan.prev_tw = {}
    for t in range(plan.n):
        push = {}
        for it in range(4):
            M, b, info = solve_frame(plan, t, push)
            wst, P = check_frame(M, places)
            if it == 3:
                break
            add = hand_pushes(plan, M, P, t, places)      # (the trellis, the roof, and the face: round 5)
            if not add:
                break
            for x, (v, dep) in add.items():
                held = plan.active(x + "_hand", t)
                # a held hand is never pushed off its hold (its placement is the grip bar on the rung's axis, or
                # the palm on the roof by the press plane): only hands closing, opening or travelling move aside
                if held is not None and \
                        finger_weight(plan, x, t, "rung" if held["kind"] == "rung" else "roof") >= 0.999:
                    continue
                push[x] = (push.get(x) or Vector()) + v
            if not push:
                break
        pushes[t] = {x: C.r(v, 4) for x, v in push.items()}
        out.append(b)
        infos.append(info)
        worst_all.append(wst)
    # a single frame whose skin goes into the trellis while both its neighbours are clear (a knee turning over
    # between two frames, say) takes the blend of its neighbours instead, when that is clearer
    for t in range(1, plan.n - 1):
        if worst_all[t][0] > 0.0015 and worst_all[t - 1][0] <= 0.001 and worst_all[t + 1][0] <= 0.001:
            nb = {bn: L.blend_basis(out[t - 1][bn], out[t + 1][bn], 0.5) for bn in NAMES}
            wst, _ = check_frame(sk.world(nb), places)
            if wst[0] < worst_all[t][0]:
                plan.notes.append("%s f%d: %.1f mm into %s replaced by its neighbours' blend (%.1f mm)" % (
                    plan.name, t, 1000 * worst_all[t][0], worst_all[t][1], 1000 * wst[0]))
                out[t], worst_all[t] = nb, wst
    plan.final, plan.infos, plan.worst, plan.pushes = out, infos, worst_all, pushes
    return out


# ------------------------------------------------------------------------------------------------ reach study
def grip_report(plan):
    """Per grip, as it takes hold: the hand's height against the shoulder and the eyes, the arm's reach as a share
    of its length, and the hips' and shoulders' distance from the rungs' plane."""
    rows = []
    eyes = rg.eyes or [rg.head]
    for key in ("L_hand", "R_hand"):
        x = key[0]
        for c in plan.con[key]:
            if c["kind"] != "rung":
                continue
            t = min(max(c["a"] + F(T_CLOSE), 0), plan.n - 1)
            if plan.loop and c["a"] == 0:
                continue
            M = sk.world(plan.final[t])
            S_ = M[B(x, "upperarm")].translation
            W = M[B(x, "hand")].translation
            Ps = M[B(x, "palm_socket")].translation
            eye = sum((M[e].translation for e in eyes), Vector()) / len(eyes)
            rows.append(dict(clip=plan.name, hand=x, rung=c["k"], frame=t, over_shoulder_m=round(Ps.z - S_.z, 3),
                             over_eyes_m=round(Ps.z - eye.z, 3), reach=round((W - S_).length / ARM_LEN[x], 3),
                             hips_from_rungs_m=round(sp["rung_x"] - M[rg.hips].translation.x, 3),
                             shoulder_from_rungs_m=round(sp["rung_x"] - S_.x, 3),
                             elbow_out_m=round(abs(M[B(x, "forearm")].translation.y - M[rg.hips].translation.y), 3)))
    return rows


report = dict(character=CH["name"], rig=rg.name, fps=FPS, scale=SCALE, vertical_scale=ZF, trellis=sp,
              placement=OFF, repeats=REPEATS, clips={}, notes=[], constants=dict(
                  CLEAR_m=CLEAR, REACH_ARM=REACH_ARM, REACH_LEG=REACH_LEG, LEAN_MAX_deg=math.degrees(LEAN_MAX),
                  STANCE_PITCH_deg=math.degrees(STANCE_PITCH), BALL_AHEAD_m=BALL_AHEAD, T_CLOSE_s=T_CLOSE,
                  T_OPEN_s=T_OPEN, T_JOIN_s=T_JOIN))


def capture_plan(name, hand_delta):
    c = chain[name]
    off = OFF[name]
    con = src_contacts(name, hand_delta)
    for lst in con.values():
        for d in lst:
            if d["kind"] == "rung":
                d["k"] += off
    loop = c["kind"] == "loop"
    return Plan(name, RAW[name], [off * s_] * len(RAW[name]), con, loop, rise.get(c["family"], 0) if loop else 0,
                c["family"])


def link_seam(plan):
    """A loop's contact running through its seam: the end piece and the start piece (one cycle on) are one hold
    with one target."""
    per = plan.n - 1
    for key, lst in plan.con.items():
        first = next((c for c in lst if c["a"] == 0), None)
        last = next((c for c in lst if c["b"] == per), None)
        if first is None or last is None or first is last:
            continue
        if first["kind"] != last["kind"] or (first["kind"] == "rung" and last["k"] != first["k"] + plan.rise):
            continue
        last["seam_of"] = first
        first["seam_from"] = last
        first["keep_a"] = last["keep_b"] = True


def seam_targets(plan):
    for key, lst in plan.con.items():
        for c in lst:
            f = c.get("seam_of")
            if f is None:
                continue
            x, limb = key.split("_")
            if limb == "foot":
                p, R = f["tgt"]
                c["tgt"] = (p + Vector((0, 0, plan.rise * s_)), R)
            elif c["kind"] == "rung":
                c["tgt"] = (f["tgt"][0] + plan.rise, f["tgt"][1])
            else:
                c["tgt"] = f["tgt"]


def loop_study(fam):
    """The reach study: the loop solved with the hands on the capture's rungs, one lower and two lower."""
    res = {}
    for dl in (0, -1, -2):
        pl = capture_plan(LOOP[fam], dl)
        link_seam(pl)
        contact_targets(pl)
        seam_targets(pl)
        body_solve(pl)
        reach = []
        short = 0
        for t in range(pl.n):
            r_ = reach_at(pl, t, pl.dx[t], pl.dz[t], pl.lean[t])
            reach.append(r_)
            short += r_ > REACH_ARM + 0.01
        res[dl] = dict(frames_out_of_reach=short, reach_max=round(max(reach), 3), lean_max_deg=round(math.degrees(max(pl.lean)), 1),
                       lean_mean_deg=round(math.degrees(sum(pl.lean) / pl.n), 1),
                       hips_from_rungs_m=[round(-max(pl.dx[t] + ref_world(pl, t)[rg.hips].translation.x for t in range(pl.n)), 3),
                                          round(-min(pl.dx[t] + ref_world(pl, t)[rg.hips].translation.x for t in range(pl.n)), 3)])
        log("reach study", fam, "hand rung offset", dl, res[dl])
    ok = [d for d in res if res[d]["frames_out_of_reach"] == 0]
    pick = max(ok) if ok else min(res, key=lambda d: res[d]["frames_out_of_reach"])
    return pick, res


HAND_DELTA, STUDY = {}, {}
for fam in ("up", "down"):
    HAND_DELTA[fam], STUDY[fam] = loop_study(fam)
log("hand rung offset per family", HAND_DELTA, "(%.1f s)" % (time.time() - T0))
report["reach_study"] = dict(options=STUDY, chosen=HAND_DELTA)


# ------------------------------------------------------------------------------------------------ composing
def shift_contacts(con, df, dk, keep_tgt=False):
    """A copy of a clip's contacts moved df frames later and dk rungs up; a hand that would go to a rung above the
    top rung (there is nothing to hold above the roof) holds the top rung instead (marked clamped)."""
    out = {}
    for key, lst in con.items():
        x, limb = key.split("_")
        out[key] = []
        for c in lst:
            e = {k: v for k, v in c.items() if k not in ("seam_of", "seam_from", "tgt", "keep_a", "keep_b",
                                                         "trimmed_from")}
            e["a"], e["b"] = c["a"] + df, c["b"] + df
            if keep_tgt and "tgt" in c:
                if limb == "foot":
                    e["tgt"] = (c["tgt"][0] + Vector((0.0, 0.0, dk * s_)), c["tgt"][1])
                elif c["kind"] == "rung":
                    e["tgt"] = (c["tgt"][0] + dk, c["tgt"][1])
                else:
                    e["tgt"] = c["tgt"]
            if e["kind"] == "rung":
                e["k"] = c["k"] + dk
                if e["k"] > sp["rungs"]:
                    if limb != "hand":
                        raise SystemExit("a foot on rung %d: above the trellis's top" % e["k"])
                    e["k"] = sp["rungs"]
                    e["clamped"] = True
                    if "tgt" in e:
                        e["tgt"] = (sp["rungs"], e["tgt"][1])
            out[key].append(e)
    return out


def merge_contacts(con):
    """Pieces of one hold (the same kind and rung, touching or overlapping) become one contact."""
    for key, lst in con.items():
        lst.sort(key=lambda c: (c["a"], c["b"]))
        out = []
        for c in lst:
            p = out[-1] if out else None
            roof_again = p is not None and c["kind"] == p["kind"] == "roof" and key.endswith("hand")
            if p is not None and c["kind"] == p["kind"] and c.get("k") == p.get("k") and \
                    (c["a"] <= p["b"] + 1 or roof_again):     # a hand on the roof stays there till it lets go
                p["b"] = max(p["b"], c["b"])
                if "tgt" in c and "tgt" not in p:
                    p["tgt"] = c["tgt"]
            elif p is not None and c["a"] <= p["b"]:
                raise SystemExit("%s: two holds at once (%s %s and %s %s)" % (key, p["kind"], p.get("k"), c["kind"],
                                                                             c.get("k")))
            else:
                out.append(c)
        con[key] = out


def body_at(plan, t):
    return (plan.dx[t], plan.dz[t], plan.lean[t], plan.head[t])


def hip_world(raw_b, z_off, dx, dz):
    b = {k: v.copy() for k, v in raw_b.items()}
    M = sk.world(b)
    place_body(M, b, z_off, dx, dz, 0.0, 0.0)
    return M[rg.hips].translation.copy()


def correction(frames, t_join, target, ramp, step):
    """Eases frames toward target at t_join: each bone's local difference there, applied in full at t_join and
    fading over ramp frames away from it (step: -1 toward earlier frames, +1 toward later). Returns the largest
    joint move it made (m)."""
    b0 = frames[t_join]
    D = {}
    for bn in NAMES:
        l1, q1, s1 = b0[bn].decompose()
        l2, q2, s2 = target[bn].decompose()
        if q1.dot(q2) < 0:
            q2.negate()
        D[bn] = (l2 - l1, q2 @ q1.inverted(), s2 - s1)
    M_old = sk.world(b0)
    for i in range(ramp + 1):
        t = t_join + step * i
        if not 0 <= t < len(frames):
            break
        w = L.smoother(1.0 - i / float(ramp))
        nb = {}
        for bn in NAMES:
            l, q, s = frames[t][bn].decompose()
            dl, dq, ds = D[bn]
            nb[bn] = Matrix.LocRotScale(l + dl * w, (Quaternion().slerp(dq, w) @ q).normalized(), s + ds * w)
        frames[t] = nb
    M_new = sk.world(target)
    return max((M_old[bn].translation - M_new[bn].translation).length for bn in NAMES if bn != rg.root)


def repin(plan, frames):
    """After a join or seam correction (which blends whole poses, so a held hand drifted up to 6 mm off its rung in
    round 5's first fit), every limb that holds is put back on its hold by IK on those frames: a held hand's grip bar
    back on its rung's axis at its planned place (its roll kept), a palm back on its roof target, a planted foot
    back on its target. The fingers keep their pose."""
    nfix = 0
    for t in frames:
        if not 0 <= t < plan.n:
            continue
        b = {k: v.copy() for k, v in plan.final[t].items()}
        M = sk.world(b)
        changed = False
        for x in RIG.SIDES:
            c = plan.active(x + "_foot", t)
            if c is not None and "tgt" in c:
                pos, rot = c["tgt"]
                solve(M, b, x, "foot", pos, rot)
                changed = True
            c = plan.active(x + "_hand", t)
            if c is None or "tgt" not in c:
                continue
            ha, hb = held_of(plan, x + "_hand", c)
            if not ha <= t <= hb:                   # (closing or opening: its fingers are kept off the rung)
                continue
            if c["kind"] == "rung":
                k, yb = c["tgt"]
                Rs = L.rot_of(M[B(x, "palm_socket")])
                bc, bd = BAR[x]
                want = Vector((0.0, 1.0, 0.0)) if x == "R" else Vector((0.0, -1.0, 0.0))
                Rs2 = ((Rs @ bd).normalized().rotation_difference(want) @ Rs).normalized()
                p_s = Vector((sp["rung_x"], yb, L.rung_z(sp, k))) - Rs2 @ bc
                Mh = sk.compose(p_s, Rs2) @ REL_SOCK[x].inverted()
            else:
                px, py, yaw = c["tgt"]
                p, R_, _ = hand_on_roof(x, px, py, yaw)
                Mh = sk.compose(p, R_)
            solve(M, b, x, "hand", Mh.translation.copy(), L.rot_of(Mh), M[B(x, "forearm")].translation.copy())
            L.share_twist(sk, M, b, rg, x)
            changed = True
        if changed:
            plan.final[t] = b
            nfix += 1
    return nfix


def shifted_bases(b, dz):
    """Bases with the hips moved up by dz (a loop's frame at another of its places)."""
    nb = {k: v.copy() for k, v in b.items()}
    M = sk.world(nb)
    sk.set_world(M, nb, rg.hips, Matrix.Translation((0.0, 0.0, dz)) @ M[rg.hips])
    return nb


def close_loop(plan):
    """The loop's last frame is its first moved by the rise; the little that differs is eased in over T_JOIN."""
    tgt = shifted_bases(plan.final[0], plan.rise * s_)
    mv = correction(plan.final, plan.n - 1, tgt, F(T_JOIN), -1)
    plan.final[-1] = tgt
    nfix = repin(plan, range(plan.n - 1 - F(T_JOIN), plan.n - 1))
    plan.join_corr["seam"] = dict(largest_move_mm=round(1000 * mv, 2), frames=F(T_JOIN), repinned_frames=nfix)


def loop_plan(fam):
    pl = capture_plan(LOOP[fam], HAND_DELTA[fam])
    link_seam(pl)
    contact_targets(pl)
    seam_targets(pl)
    body_solve(pl)
    trim_unreachable(pl)
    enforce_holds(pl)
    body_solve(pl)
    places = [i * abs(pl.rise) * s_ for i in range(REPEATS[fam])]
    solve_plan(pl, places)
    close_loop(pl)
    pl.places = places
    return pl


def raw_join(plan, t_join, target_raw, ramp, step):
    plan.raw = list(plan.raw)
    return correction(plan.raw, t_join, target_raw, ramp, step)


def body_join(plan, t_join, step):
    """The body's curves meet the loop's held value at the join: the difference eased out over T_JOIN."""
    ramp = F(T_JOIN)
    corr = {}
    for nm in ("dx", "dz", "lean", "head"):
        arr = getattr(plan, nm)
        held = plan.fixed[t_join][("dx", "dz", "lean", "head").index(nm)]
        d = arr[t_join] - held
        corr[nm] = d
        for i in range(ramp + 1):
            t = t_join + step * i
            if 0 <= t < plan.n:
                arr[t] -= d * L.smoother(1.0 - i / float(ramp))
    return corr


def bottom_plan(name, fam, lp):
    """A bottom transition fitted together with its loop: the loop's contacts beyond the join (one cycle) with
    their targets, the loop's body held at the join frame, the raw pose eased into the loop's there."""
    pl = capture_plan(name, HAND_DELTA[fam])
    per = lp.n - 1
    if chain[name]["kind"].startswith("start"):
        ext, jt, lt, step = shift_contacts(lp.con, pl.n - 1, 0, True), pl.n - 1, 0, -1
    else:
        ext, jt, lt, step = shift_contacts(lp.con, -per, 0, True), 0, per, 1
    for key in pl.con:
        pl.con[key] += ext[key]
    merge_contacts(pl.con)
    if step > 0:
        # round 5: a hold running on from the loop's last frame keeps the loop's own timing there: the loop's
        # next cycle lets go of it (its start piece, through the seam), so its fingers are already opening at the
        # join; the clip lets go at the same frame instead of claiming the hold for longer (round 5's first fit:
        # climb_off_bottom's right hand claimed rung 6 with its fingers open, 13-16 mm off its seat)
        for key in ("L_hand", "R_hand"):
            nxt = next((d for d in lp.con[key] if d["a"] == 0 and d.get("seam_from") is not None), None)
            for c in pl.con[key]:
                # (the start piece's rung is one cycle on: the rise back gives this clip's rung)
                if nxt is not None and c["kind"] == "rung" and c["a"] < 0 <= c["b"] and \
                        c.get("k") == nxt.get("k") + lp.rise:
                    c["b"] = min(c["b"], nxt["b"])
    contact_targets(pl)
    mv = raw_join(pl, jt, lp.raw[lt], F(T_JOIN), step)
    pl.fixed = {jt: body_at(lp, lt)}
    body_solve(pl)
    trim_unreachable(pl)
    enforce_holds(pl)
    body_solve(pl)
    bc = body_join(pl, jt, step)
    solve_plan(pl)
    fm = correction(pl.final, jt, lp.final[lt], F(T_JOIN), step)
    pl.final[jt] = {k: v.copy() for k, v in lp.final[lt].items()}
    repin(pl, [jt + step * i for i in range(1, F(T_JOIN) + 1)])
    pl.join_corr["join"] = dict(loop=lp.name, at=("end" if step < 0 else "start"), raw_move_mm=round(1000 * mv, 2),
                                body={k: round(v, 4) for k, v in bc.items()}, final_move_mm=round(1000 * fm, 2),
                                frames=F(T_JOIN))
    return pl


# ------------------------------------------------------------------------------------------------ the top: mantles
STAND_RAW = RAW[KIND["end_top"]][-1]
STAND_ZOFF = OFF[KIND["end_top"]] * s_
E_, RZ = sp["roof_edge_x"], sp["roof_z"]
LT = sum(sk.length(B(x, "thigh"), B(x, "calf")) for x in RIG.SIDES) / 2      # thigh, shin, arm, torso: the
LS = sum(sk.length(B(x, "calf"), B(x, "foot")) for x in RIG.SIDES) / 2       # character's own measures the
LA = sum(ARM_LEN.values()) / 2                                                # mantle is built from
LTO = CH["torso"]
LLEG = LT + LS
KNEE_R = {x: CH["side"][x]["leg_profile"]["shin"]["bins"][0][1] + GAP_FOOT for x in RIG.SIDES}  # knee joint over
#                                                                                   the roof when kneeling on it
ANKLE_H = sum(SOLE[x]["ankle_over_sole"] for x in RIG.SIDES) / 2
# round 5: the belly's depth in front of the hip joints at rest (the torso skin's front, measured): lying on the
# roof face down, the hip joints sit this far over it
BELLY_D = float((skin.rest[BODY.torso][:, 0] - (REST_W[B("L", "thigh")].translation.x +
                                                 REST_W[B("R", "thigh")].translation.x) / 2).max())


def cycle_plan(name, fam, lp):
    """The climbing cycle a top transition shares with its loop: the loop's own frames one cycle on from where the
    loop ends (up) or starts (down), its contacts moved there (a hand that would go above the top rung holds the
    top rung), the loop's body kept on the frames that equal the loop's, eased into the loop's pose at the join."""
    per = lp.n - 1
    rs = lp.rise
    up = fam == "up"
    o1 = (up_last + rs) if up else (dn_first - rs)
    con = shift_contacts(lp.con, 0, o1 - OFF[lp.name], True)
    pl = Plan(name, [RAW[lp.name][f] for f in range(per + 1)], [o1 * s_] * (per + 1), con, False, 0, fam)
    merge_contacts(pl.con)
    for key, lst in pl.con.items():
        for c in lst:
            if up and c["b"] >= per:
                c["keep_b"] = True               # held on into the mantle
            if not up and c["a"] <= 0:
                c["keep_a"] = True
    contact_targets(pl)
    w = F(T_SMOOTH)
    clamped = [c for lst in pl.con.values() for c in lst if c.get("clamped")]
    if up:
        lim = min([c["a"] for c in clamped] + [per + 1]) - w
        for t in range(0, max(0, lim)):
            pl.fixed[t] = body_at(lp, t)
    else:
        lim = max([c["b"] for c in clamped] + [-1]) + w
        for t in range(max(0, lim + 1), per + 1):
            pl.fixed[t] = body_at(lp, t)
    body_solve(pl)
    trim_unreachable(pl)
    enforce_holds(pl)
    body_solve(pl)
    solve_plan(pl)
    jt, lt, step = (0, per, 1) if up else (per, 0, -1)
    tgt = shifted_bases(lp.final[lt], ((o1 - rs) if up else (o1 + rs)) * s_ - OFF[lp.name] * s_)
    fm = correction(pl.final, jt, tgt, F(T_JOIN), step)
    pl.final[jt] = tgt
    repin(pl, [jt + step * i for i in range(1, F(T_JOIN) + 1)])
    pl.join_corr["join"] = dict(loop=lp.name, at="start" if up else "end", final_move_mm=round(1000 * fm, 2),
                                frames=F(T_JOIN))
    pl.o1 = o1
    return pl


def mantle_design(up, cyc):
    """Round 5: the mantle as key poses (each a still that holds on its own; solve_keys() fits each to the
    character), every limb's holds between them, the belly's support and the beats, all from the trellis's and the
    character's own measures (seconds from the mantle's start, world metres). Up (climb_off_top), the lead's
    belly-first mantle: the feet step up to the rung the body chooses (standing on it, knees a little bent, the
    belly reaches the coping); the chest goes over, the right palm flat on the roof; the belly comes down on the
    edge (a torso support) and slides on while the feet push and the hips come up to the roof; the right knee comes
    up onto the roof at the side, its shin trailing low over the edge; the left palm; the left knee; a crawl step
    each side until the shins lie on the roof; then half-kneel (the right foot forward flat beside the left knee),
    rise over it, the left foot up beside it. Down (climb_on_top): the same key poses in reverse order."""
    if not up:
        return reverse_design(mantle_design(True, cyc), cyc)
    top = sp["rungs"]
    sgn = {"L": 1.0, "R": -1.0}
    hy = {x: sgn[x] * abs(REST_W[B(x, "thigh")].translation.y - REST_W[rg.hips].translation.y) for x in RIG.SIDES}
    rt = lambda k: k * s_ + r_  # noqa: E731      (a rung's top)
    # the feet's rung for the belly on the edge: the hip joints a belly's depth over the roof, the legs straight
    # down to the rung with the knees a little bent (the drop nearest 0.85 of the leg, at most 0.95)
    hz_belly = RZ + BELLY_D
    cand = [(abs((hz_belly - rt(k) - ANKLE_H) / LLEG - 0.85), k) for k in range(top - 5, top)
            if (hz_belly - rt(k) - ANKLE_H) / LLEG <= 0.95]
    kf = min(cand)[1] if cand else top - 2
    # the first knee comes onto the roof forward of the hip at the torso's side, the second after one crawl step of
    # 0.15 m (round 5's first try stepped 0.24 m: the two planted knees then wanted hip heights 8 cm apart), far
    # enough in for the shin and the boot to lie on the roof, instep down
    kx2 = max(E_ + LS + 0.06, E_ + 0.35)
    kx1 = kx2 - 0.10
    knee = lambda x, kx, mode: ("knee", kx, hy[x] * 1.05, mode)  # noqa: E731
    yaw = {x: math.radians(-8.0 * sgn[x]) for x in RIG.SIDES}
    palm = lambda x, key: ("roofhand", "auto", sgn[x] * (SHOULDER_Y[x] + 0.02), yaw[x], key)  # noqa: E731
    # the feet on the roof close under the body: on one foot (the back foot coming up) the centre of mass is over it
    foot = lambda x, fx: ("rooffoot", fx, hy[x] * 0.6)  # noqa: E731
    x_stand = kx2 + 0.12
    hz_st = hip_world(STAND_RAW, STAND_ZOFF, 0.0, 0.0).z
    # on all fours the hips sit FOURS_BACK behind the knees (the thighs slanting: the hips low enough for a small
    # child's short arms), the shoulders the torso's length ahead of the hips, the palms under the shoulders
    pal_at = lambda x, kx: ("roofhand", kx - FOURS_BACK + LTO, sgn[x] * (SHOULDER_Y[x] + 0.02), yaw[x], 0)  # noqa: E731
    ahead = lambda x: ("roofhand", "ahead", sgn[x] * (SHOULDER_Y[x] + 0.02), yaw[x], 0)  # noqa: E731
    T = 5.80
    keys = [  # (time, name, guess hx, guess hz (None: from the planted knees), lean)
        (0.0, "cycle end", None, None, None),
        (0.45, "right foot up to rung %d" % kf, -0.24, rt(kf) + ANKLE_H + 0.80 * LLEG, 25.0),
        (0.95, "chest over, right palm on the roof, left foot up to rung %d" % kf, -0.15,
         rt(kf) + ANKLE_H + 0.86 * LLEG, 60.0),
        (1.45, "belly on the edge, the right palm forward", E_ - 0.125, hz_belly, 94.0),
        (1.95, "belly slides on, hips up to the roof", E_ - 0.07, hz_belly + 0.01, 96.0),
        (2.45, "right knee up onto the roof", E_ - 0.02, None, 98.0),
        (2.65, "left palm on the roof", E_ + 0.0, None, 100.0),
        (2.90, "left knee up beside the right", kx1 - FOURS_BACK, None, 100.0),
        (3.65, "right palm forward", kx1 - FOURS_BACK, None, 100.0),
        (4.00, "left palm forward", kx1 - FOURS_BACK, None, 100.0),
        (4.40, "crawl: right palm and left knee forward", (kx1 + kx2) / 2 - FOURS_BACK, None, 100.0),
        (4.80, "crawl: left palm and right knee forward", kx2 - FOURS_BACK, None, 100.0),
        (5.10, "half-kneel: right foot forward beside the left knee", kx2 + 0.02, None, 35.0),
        (5.45, "rise over the right foot", kx2 + 0.09, RZ + 0.75 * (hz_st - RZ), 20.0),
        (T, "standing, left foot up beside the right", x_stand, hz_st, 0.0),
    ]
    # each limb's holds (seconds): one or two limbs move between two key poses. The right palm steps forward once
    # the belly is down (lying, the arm reaches forward along the roof); the left hand lets go of rung 17 once the
    # belly and the right palm hold; the trailing left foot leaves rung 15 once the right knee is down and the centre
    # of mass is over the roof, and its knee comes up beside the right one
    holds = {
        "R_foot": [(0.0, 0.10, ("cyc",)), (0.40, 2.05, ("rung", kf)), (5.05, T, foot("R", x_stand - 0.04))],
        "L_foot": [(0.0, 0.55, ("cyc",)), (0.90, 2.25, ("rung", kf)), (5.75, T, foot("L", x_stand))],
        "R_hand": [(0.0, 0.55, ("cyc",)), (0.90, 1.15, palm("R", 2)), (1.40, 3.45, ahead("R")),
                   (3.65, 4.20, pal_at("R", kx1)), (4.40, 4.95, pal_at("R", kx2))],
        "L_hand": [(0.0, 2.15, ("cyc",)), (2.60, 3.80, palm("L", 6)), (4.00, 4.60, pal_at("L", kx1)),
                   (4.80, 5.00, pal_at("L", kx2))],
        "R_knee": [(2.40, 4.60, knee("R", kx1, "flat")), (4.80, 4.95, knee("R", kx2, "flat"))],
        "L_knee": [(2.85, 4.20, knee("L", kx1, "flat")), (4.40, 5.50, knee("L", kx2, "flat"))],
    }
    torso = [(1.40, 2.40)]                            # (until the knee is up: knee and palm hold, COM over the roof)
    beats = [(nm, t) for t, nm, _, _, _ in keys[1:]]
    return dict(T=T, body=None, keys=keys, holds=holds, torso=torso, beats=[("climb on", 0.0)] + beats, kf=kf)


def reverse_design(D, cyc):
    """climb_on_top: the up mantle's key poses in reverse order, time reversed (R1 on every frame makes a reversed
    sequence hold as well: every support that took the weight before the other let go now lets go after it)."""
    T = D["T"]
    names = {"cycle end": "cycle start", "right foot up to rung %d" % D["kf"]: "right foot down to the cycle"}
    keys = [(round(T - t, 3), names.get(nm, "(reversed) " + nm), hx, hz, ln) for t, nm, hx, hz, ln in reversed(D["keys"])]
    holds = {k: [(round(T - t1, 3), round(T - t0, 3), spec) for t0, t1, spec in reversed(v)] for k, v in D["holds"].items()}
    torso = [(round(T - b, 3), round(T - a, 3)) for a, b in reversed(D["torso"])]
    beats = [("kneel down: left foot back, onto the left knee", 0.0)] + [(nm, t) for t, nm, _, _, _ in keys[1:-1]] + \
        [("step down into the cycle", keys[-1][0] - 0.3)]
    return dict(T=T, body=None, keys=keys, holds=holds, torso=torso, beats=beats, kf=D["kf"])


def _old_mantle_design(up, cyc):
    """(Round 4's design, kept for comparison; not used.)"""
    top = sp["rungs"]
    sgn = {"L": 1.0, "R": -1.0}
    hy = {x: sgn[x] * abs(REST_W[B(x, "thigh")].translation.y - REST_W[rg.hips].translation.y) for x in RIG.SIDES}
    kz = {x: RZ + KNEE_R[x] for x in RIG.SIDES}
    kx1 = E_ + 0.45 * LS * 0.35 + 0.03                    # the first knee just past the coping's edge
    pal = {x: (E_ + 0.62 * LA, sgn[x] * (SHOULDER_Y[x] + 0.03)) for x in RIG.SIDES}
    shin_back = (-math.cos(math.radians(12)), math.sin(math.radians(12)))   # a kneeling shin, back and a little up
    step = 0.22 * LLEG                                    # a crawl step
    # on all fours the hips sit a little back from the knees (the thighs slanting), low enough for the short arms
    # to reach the roof with the palms under the shoulders
    hx_fours = kx1 - 0.5 * LT
    hz_fours = RZ + KNEE_R["L"] + 0.866 * LT
    x_stand = kx1 + step + 0.32 * LLEG
    # where the hips can be with a foot on rung k (its leg 96% straight at most), at hip x
    def reach_z(k, hx):
        az = k * s_ + ANKLE_H
        return az + math.sqrt(max(0.0, (0.96 * LLEG) ** 2 - (hx + 0.05) ** 2))
    hxA = -0.60 * LLEG
    hzA = min(reach_z(top - 3, hxA), reach_z(top - 2, hxA)) - 0.02
    hxB = -0.36 * LLEG
    hzB = reach_z(top - 3, hxB) - 0.015
    hxC = kx1 - 0.45 * LT
    hzC = RZ + KNEE_R["R"] + 0.89 * LT
    yaw = {x: math.radians(-8.0 * sgn[x]) for x in RIG.SIDES}
    roofhand = lambda x, dx=0.0: ("roofhand", pal[x][0] + dx, pal[x][1], yaw[x])  # noqa: E731
    knee = lambda x, kx: ("knee", kx, hy[x] * 0.9, shin_back)  # noqa: E731
    standfoot = lambda x: ("rooffoot", x_stand + 0.05, hy[x] * 1.3)  # noqa: E731
    # a leg drawn up behind the rungs (ankle back and low, the knee up, still behind the rungs' plane): the right
    # on its way from a rung to the roof, the left trailing while the right knee kneels
    tuck = {"R": ("tuck", -0.42 * LLEG, RZ - 0.38 * LLEG, -0.21 * LLEG, RZ + 0.21 * LLEG, hy["R"] * 1.2),
            "L": ("tuck", -0.38 * LLEG, RZ - 0.35 * LLEG, -0.19 * LLEG, RZ + 0.09 * LLEG, hy["L"] * 1.2)}
    dmid = hx_fours + 1.25 * LA - (E_ + 0.62 * LA)       # palms ahead of the shoulders on all fours (the forearm
    #                                                      slants forward: less wrist extension)
    if up:
        T = 3.6
        body = [(0.0, None, None, None), (0.45, hxA, hzA, 30.0), (1.0, hxB, hzB, 60.0), (1.55, hxC, hzC, 88.0),
                (2.1, hx_fours, hz_fours, 100.0), (2.6, hx_fours + step, hz_fours, 100.0),
                (3.0, hx_fours + step + 0.05, RZ + KNEE_R["L"] + 0.95 * LT, 25.0),
                (3.6, x_stand, None, 0.0)]
        holds = {
            "R_foot": [(0.0, 0.05, ("cyc",)), (0.4, 0.6, ("rung", top - 2)), (0.85, 1.2, tuck["R"]),
                       (3.15, T, standfoot("R"))],
            "L_foot": [(0.0, 1.05, ("cyc",)), (1.3, 1.75, tuck["L"]), (3.45, T, standfoot("L"))],
            "R_knee": [(1.5, 2.45, knee("R", kx1)), (2.6, 3.0, knee("R", kx1 + step))],
            "L_knee": [(2.05, 2.3, knee("L", kx1)), (2.45, 3.3, knee("L", kx1 + step))],
            "R_hand": [(0.0, 0.5, ("cyc",)), (0.75, 1.5, roofhand("R")), (1.7, 2.35, roofhand("R", dmid)),
                       (2.5, 2.75, roofhand("R", dmid + step))],
            "L_hand": [(0.0, 1.6, ("cyc",)), (1.85, 2.45, roofhand("L", dmid)), (2.6, 2.8, roofhand("L", dmid + step))],
        }
        torso = [(0.95, 1.5)]
        beats = [("climb on", 0.0), ("chest over, right palm on the roof", 0.5), ("right knee up", 1.05),
                 ("left palm, left knee up", 1.6), ("crawl", 2.1), ("stand up", 2.6)]
    else:
        T = 3.6
        body = [(0.0, x_stand, None, 0.0), (0.6, hx_fours + step + 0.05, RZ + KNEE_R["L"] + 0.95 * LT, 25.0),
                (1.0, hx_fours + step, hz_fours, 100.0), (1.5, hx_fours, hz_fours, 100.0),
                (2.05, hxC - 0.06, hzC - 0.05, 85.0), (2.6, hxB, hzB, 60.0), (3.1, hxA, hzA, 30.0),
                (3.6, None, None, None)]
        holds = {
            "R_foot": [(0.0, 0.25, standfoot("R")), (1.85, 2.05, tuck["R"]), (2.25, 3.15, ("rung", top - 2)),
                       (3.55, T, ("cyc",))],
            "L_foot": [(0.0, 0.45, standfoot("L")), (2.45, 2.7, tuck["L"]), (2.9, T, ("cyc",))],
            "L_knee": [(0.35, 1.1, knee("L", kx1 + step)), (1.3, 2.3, knee("L", kx1))],
            "R_knee": [(0.55, 1.2, knee("R", kx1 + step)), (1.4, 1.65, knee("R", kx1))],
            "R_hand": [(0.75, 1.2, roofhand("R", dmid + step)), (1.35, 1.75, roofhand("R", dmid)),
                       (1.9, 2.3, roofhand("R")), (2.5, T, ("cyc",))],
            "L_hand": [(0.85, 1.25, roofhand("L", dmid + step)), (1.4, 1.85, roofhand("L", dmid)),
                       (2.0, 2.95, roofhand("L")), (3.15, T, ("cyc",))],
        }
        torso = [(2.1, 2.7)]
        beats = [("kneel down", 0.0), ("crawl back", 1.0), ("right leg back over, foot on rung %d" % (top - 2), 1.5),
                 ("right hand to the top rung, left leg back over", 2.2), ("left hand to the top rung", 2.85),
                 ("step down", 3.1)]
    return dict(T=T, body=body, holds=holds, torso=torso, beats=beats)


def keyed(keys, t):
    """Smooth interpolation of (time, value) keys (values: floats or Vectors)."""
    ts = [k[0] for k in keys]
    if t <= ts[0]:
        return keys[0][1]
    if t >= ts[-1]:
        return keys[-1][1]
    i = max(j for j in range(len(ts) - 1) if ts[j] <= t)
    u = L.smoother((t - ts[i]) / (ts[i + 1] - ts[i]))
    return keys[i][1] + (keys[i + 1][1] - keys[i][1]) * u


MANTLE_KIND = {"rung": "rung", "roofhand": "roof", "rooffoot": "roof", "knee": "roof", "cycroof": "roof"}
MANTLE_UP = {}           # climb_off_top's solved key poses and targets, for climb_on_top (its reverse)
FOURS_BACK = 0.12        # m: on hands and knees the hips this far behind the knees (the thighs slanting forward-down
#                          to the knees: the hips low enough for the arms; round 5's hips over the knees left the
#                          palms 1-7 cm short at a 115-degree back)


def knee_holds_at(tracks, tm):
    return {x: h for x in RIG.SIDES for h in tracks.get(x + "_knee", []) if h["t0"] <= tm <= h["t1"]}


def pose_on_knees(rb, zo, hx, hz, ln, tracks, tm, Mc, prev_tw):
    """pose_mantle with the hips' height set by the knees planted at tm: each thigh reaches from its hip joint to its
    knee's fixed target exactly (the upper solution of the thigh's sphere); two knees by their mean and a roll of
    the pelvis. Returns (M, bases, info, the hips' height used, roll)."""
    kh = knee_holds_at(tracks, tm)
    if len(kh) == 2:
        # both knees planted: the hips FOURS_BACK behind their midpoint, seen from the side (each thigh then reaches
        # its own knee from the same height; round 5's first crawl kept the design's x and the pelvis rolled 17 deg)
        xs = [h["tgt"][0].x for h in kh.values()]
        # (knees level: the hips behind them; knees apart in a crawl step: the hips at their midpoint, so both
        # thighs reach equally and the pelvis stays level - round 5's dev19 rolled 17 degrees there)
        hx = sum(xs) / 2 - (FOURS_BACK if abs(xs[0] - xs[1]) < 0.03 else 0.0)
    M, b, info, _ = pose_mantle(rb, zo, hx, hz, ln, tracks, tm, Mc, prev_tw)
    if not kh:
        return M, b, info, hz, 0.0
    need = {}
    for x, h in kh.items():
        kp, tj = h["tgt"][0], M[B(x, "thigh")].translation
        lt = sk.length(B(x, "thigh"), B(x, "calf"))
        need[x] = kp.z + math.sqrt(max(0.0, lt * lt - (tj.x - kp.x) ** 2 - (tj.y - kp.y) ** 2)) - tj.z
    dz = sum(need.values()) / len(need)
    roll = 0.0
    if len(need) == 2:
        w = abs(M[B("L", "thigh")].translation.y - M[B("R", "thigh")].translation.y)
        roll = math.asin(max(-0.3, min(0.3, (need["L"] - need["R"]) / max(1e-6, w))))
    M, b, info, _ = pose_mantle(rb, zo, hx, hz + dz, ln, tracks, tm, Mc, prev_tw, roll=roll)
    return M, b, info, hz + dz, roll


def key_claims(D, tracks, tm):
    """The supports a key pose claims at tm: (key, kind, rung) for every limb holding and the torso."""
    out = [(key, MANTLE_KIND[h["spec"][0]], h["spec"][1] if h["spec"][0] == "rung" else None)
           for key, tr in tracks.items() for h in tr if h["t0"] <= tm <= h["t1"] and h["spec"][0] in MANTLE_KIND]
    out += [("torso", "roof", None) for t0, t1 in D["torso"] if t0 <= tm <= t1]
    return out


def key_score(D, tracks, tm, rb, zo, Mc, v, guess, detail=False):
    """How far a key pose is from holding on its own: hand and foot misses (20 per mm), skin more than 1 mm into the
    trellis or the roof (50 per mm), each claimed support failing its measure on the skin (40), R1 or R4 failing
    (100 / 50), the wrists (half their cost, a palm on the roof by its own aims), and the distance from the design's
    guess."""
    hx, hz, ln = v
    M, b, info, hz_u, roll = pose_on_knees(rb, zo, hx, hz, math.radians(ln), tracks, tm, Mc, {})
    P = skin.points(M)
    nrm = TOPO.normals(P)
    com = MASS.com(P)
    s, rep = 0.0, dict(miss_mm={}, fails=[])
    claims = key_claims(D, tracks, tm)
    holding = {k_ if not k_.endswith("_knee") else k_[0] + "_foot" for k_, _, _ in claims}
    for k, iv in info.items():                        # (misses of the limbs that hold: a free hand may fall short)
        if isinstance(iv, dict) and "miss" in iv and k in holding:
            s += 20.0 * 1000 * iv["miss"]
            if iv["miss"] > 0.001:
                rep["miss_mm"][k] = round(1000 * iv["miss"], 1)
    d, nm_, wi = solids.worst(P)
    s += 50.0 * max(0.0, 1000 * d - 1.0)
    rep["deepest_mm"] = (round(1000 * d, 2), nm_, rg.part_of(skin.main[wi]) if wi >= 0 else None)
    sups = []
    for key, kind, rung in claims:
        ok, det, xr, _ = MEAS.claimed(key, kind, rung, P, M, rg, nrm)
        if ok:
            sups.append(dict(key=key, kind=kind, ok=True, x=xr, det=det))
        else:
            s += 40.0
            rep["fails"].append("%s %s%s %s" % (key, kind, (" %d" % rung) if rung else "", {
                k_: v_ for k_, v_ in det.items() if k_ in ("patch_mm", "deepest_mm", "gap_mm", "seat_mm", "enclosure",
                                                           "skin_in_mm", "moved_mm")}))
    if not SU.r1(sups, com, E_)[0]:
        s += 100.0
        rep["fails"].append("R1")
    if not SU.pulling(sups) and not SU.r4(sups, com)[0]:
        s += 50.0
        rep["fails"].append("R4")
    for x in RIG.SIDES:
        press = any(k == x + "_hand" and kd == "roof" for k, kd, _ in key_claims(D, tracks, tm))
        s += 0.5 * wrist_cost(M, x, press)[0]
    g = guess
    s += ((hx - g[0]) / 0.05) ** 2 + ((ln - g[2]) / 20.0) ** 2 + (((hz - g[1]) / 0.05) ** 2 if g[1] is not None else 0.0)
    if detail:
        rep.update(score=round(s, 2), hips=[round(hx, 3), round(hz_u - RZ, 3)], lean=round(ln, 1),
                   roll_deg=round(math.degrees(roll), 1), com_x=round(float(com[0]), 3))
        for key, kind, _ in claims:                   # a palm on the roof: how far its press direction is off down
            if key.endswith("_hand") and kind == "roof":
                x = key[0]
                into = (L.rot_of(M[B(x, "palm_socket")]) @ PRESS[x][0]).normalized()
                rep.setdefault("palm_tilt_deg", {})[x] = round(math.degrees(into.angle(Vector((0, 0, -1.0)))), 1)
        return s, rep, M, P
    return s


def place_palms(D, tracks, tm, M):
    """Palms that are planted from this key on (no target yet): under their shoulders, the arm 0.93 straight and the
    forearm leaning forward over the hand (the shoulder ahead of the wrist seen from the side)."""
    for x in RIG.SIDES:
        for h in tracks.get(x + "_hand", []):
            if h["spec"][0] != "roofhand" or h["spec"][1] not in ("auto", "ahead") or h.get("placed") or \
                    not h["t0"] <= tm <= h["t1"]:
                continue
            if h["spec"][1] == "ahead":                  # lying on the belly: the arm reaches forward along the roof
                S_ = M[B(x, "upperarm")].translation
                prev = [g["tgt"][0] for g in tracks.get(x + "_hand", []) if g.get("placed") and g["spec"][0] == "roofhand"]
                px = max(S_.x + 0.6 * ARM_LEN[x], (max(prev) + 0.10) if prev else E_ + 0.7 * LA)
                h["tgt"] = (px, h["tgt"][1], h["tgt"][2])
                h["placed"] = True
                continue
            S_ = M[B(x, "upperarm")].translation
            ph, _, ps = hand_on_roof(x, 0.0, 0.0, h["tgt"][2])
            hw, off = ph.z - RZ, ps.x - ph.x                 # the wrist's height over the roof, socket ahead of it
            dzw = S_.z - (RZ + hw)
            px = S_.x - max(0.0, dzw) * math.tan(math.radians(15.0)) + off   # the arm leaning 15 deg forward
            # (but at least half an arm in from the edge, beside the chest while the belly is on the edge: round
            # 5's first try put it at the edge and the forearm cut the coping's corner; and a crawl step forward
            # of this hand's previous palm)
            prev = [g["tgt"][0] for g in tracks.get(x + "_hand", []) if g.get("placed") and g["spec"][0] == "roofhand"]
            px = max(px, (max(prev) + 0.10) if prev else E_ + 0.7 * LA)
            h["tgt"] = (px, h["tgt"][1], h["tgt"][2])
            h["placed"] = True


def seat_torso(D, tracks, tm, P, hz):
    """A key that claims the belly on the coping (no knee planted): the hips' height moved so the deepest belly skin
    goes 1 mm into the coping (the torso's patch then spans its curve)."""
    if not any(t0 <= tm <= t1 for t0, t1 in D["torso"]) or knee_holds_at(tracks, tm):
        return hz
    Q = P[BODY.torso]
    # the belly rests on the coping and on rung 17 in front of it (its top is level with the roof): the deepest of
    # the belly's skin in either, 1 mm; skin far from both (round 5's first try: over the gap) does not seat it
    # (round 5 dev19: seating on rung 17 as well left the belly 3 cm over the coping; seated on the coping alone,
    # rung 17 is the score's to keep within 1 mm)
    d = SU.depth_into(Q, "box", MEAS.roof)
    if float(d.max()) < -0.08:
        Q = Q[Q[:, 0] >= E_ + 0.005]
        if not len(Q):
            return hz
        return hz + float((RZ - Q[:, 2]).max()) - 0.001
    return hz + float(d.max()) - 0.001


def lean_for_palms(D, tracks, tm, rb, zo, Mc, hx, hz, ln0):
    """On hands and knees (both palms planted, a knee planted): the lean that puts the shoulders as high over the
    palms as the arms reach with the elbows nearly straight (0.95 of the arm), between 60 and 115 degrees (a small
    child's back slopes down to its shoulders on all fours: its arms are shorter than its thighs and knees)."""
    palms = [x for x in RIG.SIDES for h in tracks.get(x + "_hand", [])
             if h["spec"][0] == "roofhand" and h["t0"] <= tm <= h["t1"]]
    if len(palms) < 2 or not knee_holds_at(tracks, tm):
        return ln0
    lo, hi = 60.0, 115.0
    for _ in range(6):
        mid = (lo + hi) / 2
        M, _, _, _, _ = pose_on_knees(rb, zo, hx, hz, math.radians(mid), tracks, tm, Mc, {})
        reach = max((M[B(x, "hand")].translation - M[B(x, "upperarm")].translation).length / ARM_LEN[x] for x in palms)
        if reach > 0.95:
            lo = mid                 # (the hands are at their targets only if reachable: more lean, lower shoulders)
        else:
            hi = mid
    return (lo + hi) / 2


KNEE_PRESS = 0.0015     # m: a planted knee's skin this far into the roof (1.9 mm drifted past 2 mm in between keys;
#                         at 1.6 mm the patch was 27 mm, over the 20.6 mm minimum of a 1 mm deep contact)


def seat_knees(tracks, tm, P):
    """Knees that land at this key: their fixed target moved up or down so the knee's own skin goes KNEE_PRESS into
    the roof, and the shin raised (its direction from the knee) until the shin and boot behind it are no more than
    0.5 mm into the roof (the boot's instep stands out further than the shin: round 5's first try put it 14 mm in)."""
    moved = {}
    for x, h in knee_holds_at(tracks, tm).items():
        if h.get("seated"):
            continue
        dmax = float(SU.depth_into(P[BODY.knee[x]], "box", MEAS.roof).max())
        kp, d = h["tgt"]
        kp = kp + Vector((0.0, 0.0, dmax - KNEE_PRESS))
        lowleg = BODY.shin[x] | BODY.boot[x]
        dl = float(SU.depth_into(P[lowleg & ~BODY.knee[x]], "box", MEAS.roof).max())
        if dl > 0.0005:
            ang = math.atan2(d.z, -d.x) + math.asin(min(0.5, (dl - 0.0002) / LS))
            d = Vector((-math.cos(ang), 0.0, math.sin(ang)))
        h["tgt"] = (kp, d)
        moved[x] = (round(1000 * (dmax - KNEE_PRESS), 1), round(1000 * dl, 1))
    return moved


def solve_keys(D, tracks, base_at, Mc, p_c, body_c, name):
    """Each key pose in time order, solved to hold on its own: its palms placed from its shoulders and its landing
    knees seated, then (hx, hz, lean) by coordinate descent on key_score (the hips' height left to the knees when
    any is planted). Returns the body keys [(t, hx, hz, lean)] and a report per key."""
    body, rep = [], []
    for i_k, (tk, nm, hx0, hz0, ln0) in enumerate(D["keys"]):
        if hx0 is None:                                   # the cycle's own pose
            body.append((tk, p_c.x, p_c.z, math.degrees(body_c[2])))
            rep.append(dict(key=nm, t=tk, solved="the cycle's own pose"))
            continue
        rb, zo = base_at(tk)
        if D.get("solved_body"):                          # climb_on_top: the up clip's own key poses, reversed
            hx_s, hz_s, ln_s = D["solved_body"][i_k]
            s, kr, M, P = key_score(D, tracks, tk, rb, zo, Mc, [hx_s, hz_s, ln_s], (hx_s, hz_s, ln_s), True)
            body.append((tk, hx_s, kr["hips"][1] + RZ, ln_s))
            kr.update(key=nm, t=tk, solved="climb_off_top's key pose")
            rep.append(kr)
            log("key pose", name, round(tk, 2), nm, {k: kr[k] for k in ("score", "hips", "lean", "com_x", "deepest_mm",
                                                                        "miss_mm", "fails")})
            continue
        cur = [hx0, hz0 if hz0 is not None else RZ + 0.3, ln0]
        guess = (hx0, hz0, ln0)
        torso_key = any(t0 <= tk <= t1 for t0, t1 in D["torso"]) and not knee_holds_at(tracks, tk)
        for rnd in range(2):
            _, _, M, P = key_score(D, tracks, tk, rb, zo, Mc, cur, guess, True)
            place_palms(D, tracks, tk, M)
            seat_knees(tracks, tk, P)
            for h in knee_holds_at(tracks, tk).values():
                h["seated"] = rnd == 1
            for _ in range(2):                         # the belly seated on the coping by the hips' height
                if torso_key:
                    _, _, M, P = key_score(D, tracks, tk, rb, zo, Mc, cur, guess, True)
                    cur[1] = seat_torso(D, tracks, tk, P, cur[1])
            fours = lean_for_palms(D, tracks, tk, rb, zo, Mc, cur[0], cur[1], None)
            if fours is not None:                      # on all fours: the lean from the arms' reach
                cur[2] = fours
            s0 = key_score(D, tracks, tk, rb, zo, Mc, cur, guess)
            for _ in range(2):
                for j, step in enumerate((0.02, 0.02, 7.5)):
                    if j == 1 and (hz0 is None or knee_holds_at(tracks, tk) or torso_key):
                        continue
                    if j == 2 and fours is not None:   # (on all fours the arms set the lean)
                        continue
                    for dv in (-2, -1, 1, 2):
                        trial = list(cur)
                        trial[j] = cur[j] + dv * step
                        if j == 2:                     # never head-first: at most 115 degrees, the back sloping
                            # down to the shoulders as a small child's does on all fours (short arms); the belly
                            # lying on the edge: 88-100
                            trial[2] = max(88.0 if torso_key else -10.0, min(110.0 if torso_key else 115.0, trial[2]))
                        if torso_key:                  # each trial with its belly seated on the edge
                            for _ in range(2):
                                _, _, M, P = key_score(D, tracks, tk, rb, zo, Mc, trial, guess, True)
                                trial[1] = seat_torso(D, tracks, tk, P, trial[1])
                        s = key_score(D, tracks, tk, rb, zo, Mc, trial, guess)
                        if s < s0:
                            s0, cur = s, trial
        s, kr, M, P = key_score(D, tracks, tk, rb, zo, Mc, cur, guess, True)
        hz_used = kr["hips"][1] + RZ
        body.append((tk, cur[0], hz_used, cur[2]))
        kr.update(key=nm, t=tk)
        rep.append(kr)
        log("key pose", name, round(tk, 2), nm, {k: kr.get(k) for k in ("score", "hips", "lean", "roll_deg", "com_x",
                                                                        "deepest_mm", "miss_mm", "fails",
                                                                        "palm_tilt_deg")})
    return body, rep


def top_plan(name, fam, lp):
    """A top transition (round 4, the lead's design): the climbing cycle (cycle_plan) and a designed mantle on belly
    and knee (mantle_design), posed frame by frame from the body path and each limb's holds and the arcs between
    them, with the hips set from the knees that kneel on the roof, every frame tested against the trellis."""
    up = fam == "up"
    cyc = cycle_plan(name, fam, lp)
    per = cyc.n - 1
    jf = per if up else 0                     # the cycle's frame next to the mantle
    D = mantle_design(up, cyc)
    nM = F(D["T"])
    times = [(i + 1) / FPS for i in range(nM)] if up else [i / FPS for i in range(nM)]
    raw_c, z_c = cyc.raw[jf], cyc.z_off[jf]
    Mc = sk.world(cyc.final[jf])              # the cycle's own pose where it meets the mantle
    body_c = body_at(cyc, jf)
    p_c = hip_world(raw_c, z_c, body_c[0], body_c[1])
    p_st = hip_world(STAND_RAW, STAND_ZOFF, 0.0, 0.0)
    # each limb's targets: holds (fixed) and arcs between them
    cyc_con = {}
    for key in ("L_hand", "R_hand", "L_foot", "R_foot"):
        c = cyc.active(key, jf)
        cyc_con[key] = c
    tracks = {}
    for key, lst in D["holds"].items():
        x = key[0]
        tr = []
        for t0, t1, spec in lst:
            if spec[0] == "cyc":
                c = cyc_con.get(key if not key.endswith("_knee") else x + "_foot")
                if c is None:
                    continue
                spec = ("rung", c["k"]) if c["kind"] == "rung" else ("cycroof",)
                tgt = c["tgt"]
            elif spec[0] == "rung" and key.endswith("_foot"):
                y_c = cyc_con[key]["tgt"][0].y if cyc_con.get(key) else hy_default(x)
                tgt = foot_on_rung(x, spec[1], max(-sp["rail_y"] + 0.075, min(sp["rail_y"] - 0.075, y_c)),
                                   Vector((1.0, 0.0, 0.0)))
            elif spec[0] == "rung":
                tgt = (spec[1], cyc_con[key]["tgt"][1])
            elif spec[0] == "roofhand":
                tgt = (E_ + 0.15 if spec[1] in ("auto", "ahead") else spec[1], spec[2], spec[3])   # (set by solve_keys)
            elif spec[0] == "rooffoot":
                tgt = foot_flat(x, Vector((spec[1], spec[2], RZ + 0.1)), Vector((1.0, 0.0, 0.0)), True)
            elif spec[0] == "tuck":                        # a leg drawn up behind the rungs: (ankle, knee pole)
                yy = spec[5] if len(spec) > 5 else hy_default(x)
                tgt = (Vector((spec[1], yy, spec[2])), Vector((spec[3], yy, spec[4])))
            else:                                          # a knee on the roof (its height seated by solve_keys)
                kp = Vector((spec[1], spec[2], RZ + KNEE_R[x]))
                if spec[3] == "flat":                      # the shin on the roof: the ankle at its own radius
                    r_a = CH["side"][x]["leg_profile"]["shin"]["bins"][-1][1]
                    ang = math.asin(max(-0.5, min(0.5, (r_a - KNEE_R[x]) / LS)))
                else:                                      # trailing low over the edge, resting on rung 17 at
                    ang = math.radians(3.0)                # most (round 4's shins cocked up 12 deg and more)
                d = Vector((-math.cos(ang), 0.0, math.sin(ang)))
                tgt = (kp, d)
            tr.append(dict(t0=t0, t1=t1, spec=spec, tgt=tgt, key=key))
        tracks[key] = tr
    def base_at(tm):
        # the raw pose under the IK: the cycle's own pose easing into the capture's standing pose over the mantle
        w = L.smoother(min(1.0, max(0.0, (tm - 0.35 * D["T"]) / (0.6 * D["T"])))) if up else \
            1.0 - L.smoother(min(1.0, max(0.0, tm / (0.6 * D["T"]))))
        return {bn: L.blend_basis(raw_c[bn], STAND_RAW[bn], w) for bn in NAMES}, z_c + (STAND_ZOFF - z_c) * w
    # round 5: the key poses first, each solved to hold on its own (solve_keys), then the in-betweens;
    # climb_on_top takes climb_off_top's solved key poses and targets, in reverse order
    if not up and MANTLE_UP:
        ub = MANTLE_UP["body"]
        D["solved_body"] = [(hx_, hz_, ln_) for _, hx_, hz_, ln_ in reversed(ub)]
        for key, tr in tracks.items():
            ut = dict(MANTLE_UP["targets"].get(key, []))          # by the hold's spec (the same in reverse)
            for h in tr:
                if h["spec"] in ut and h["spec"][0] in ("roofhand", "knee", "rooffoot"):
                    h["tgt"], h["placed"], h["seated"] = ut[h["spec"]], True, True
    body, key_rep = solve_keys(D, tracks, base_at, Mc, p_c, body_c, name)
    if up:
        MANTLE_UP.update(body=body, targets={key: [(h["spec"], h["tgt"]) for h in tr] for key, tr in tracks.items()})
    frames, infos, worst, rows = [], [], [], []
    prev_tw = {}
    for i, tm in enumerate(times):
        rb, zo = base_at(tm)
        hx = keyed([(k, h) for k, h, _, _ in body], tm)
        hz = keyed([(k, z) for k, _, z, _ in body], tm)
        ln = math.radians(keyed([(k, a) for k, _, _, a in body], tm))
        # the hips from the knees that are planted (each thigh reaches its knee's fixed target exactly)
        M, b, info, hz_u, roll = pose_on_knees(rb, zo, hx, hz, ln, tracks, tm, Mc, prev_tw)
        dz_k = hz_u - hz
        for x in RIG.SIDES:
            prev_tw[x] = info.get(x + "_tw")
        wst, P = check_frame(M)
        frames.append(b)
        infos.append(info)
        worst.append(wst)
        if i % 3 == 0:
            com = MASS.com(P)
            rows.append(dict(t=round(tm, 2), hip=[round(hx, 3), round(hz + dz_k - RZ, 3)], lean=round(math.degrees(ln)),
                             com_x=round(float(com[0]), 3), worst=[round(1000 * wst[0], 1), wst[1],
                                                                   rg.part_of(skin.main[wst[2]]) if wst[2] >= 0 else None],
                             gaps={k: v for k, v in info.items() if k.endswith("_gap")}))
    # the clip: cycle then mantle (up) or mantle then cycle (down), eased together at the meeting frame
    if up:
        fm = correction(frames, 0, cyc.final[per], F(T_JOIN), 1)
        allf = cyc.final + frames
        allinfo = cyc.infos + infos
        allw = cyc.worst + worst
        off = per + 1
    else:
        fm = correction(frames, nM - 1, cyc.final[0], F(T_JOIN), -1)
        allf = frames + cyc.final
        allinfo = infos + cyc.infos
        allw = worst + cyc.worst
        off = 0
    n = len(allf)
    pl = Plan(name, allf, [0.0] * n, {k: [] for k in ("L_hand", "R_hand", "L_foot", "R_foot", "L_knee", "R_knee",
                                                     "torso")}, False, 0, fam)
    sh = 0 if up else nM
    for key, lst in cyc.con.items():
        for c in lst:
            e = dict(c)
            e["a"], e["b"] = c["a"] + sh, c["b"] + sh
            pl.con[key].append(e)
    fr = lambda tm: int(round(tm * FPS)) - (1 if up else 0) + off  # noqa: E731
    for key, tr in tracks.items():
        x = key[0]
        for h in tr:
            if h["spec"][0] in ("cyc", "tuck"):          # (a tuck is a pose on the way, not a support)
                continue
            a, b = max(0, fr(h["t0"])), min(n - 1, fr(h["t1"]))
            kind = {"rung": "rung", "roofhand": "roof", "rooffoot": "roof", "knee": "roof", "cycroof": "roof"}[h["spec"][0]]
            kk = key if not key.endswith("_knee") else x + "_knee"
            if h["spec"][0] == "rung" and up and h["t0"] <= 0.0:
                # the cycle's own hold running on: one contact
                last = [c for c in pl.con[kk] if c["kind"] == "rung" and c.get("k") == h["spec"][1] and c["b"] >= off - 1]
                if last:
                    last[-1]["b"] = b
                    last[-1].pop("keep_b", None)
                    continue
            if h["spec"][0] == "rung" and not up and h["t1"] >= D["T"]:
                first = [c for c in pl.con[kk] if c["kind"] == "rung" and c.get("k") == h["spec"][1] and c["a"] <= nM]
                if first:
                    first[0]["a"] = a
                    first[0].pop("keep_a", None)
                    continue
            e = dict(kind=kind, a=a, b=b)
            if kind == "rung":
                e["k"] = h["spec"][1]
            pl.con[kk].append(e)
    for t0, t1 in D["torso"]:
        pl.con["torso"].append(dict(kind="roof", a=max(0, fr(t0)), b=min(n - 1, fr(t1))))
    for key in pl.con:
        pl.con[key].sort(key=lambda c: c["a"])
    pl.final, pl.infos, pl.worst = allf, allinfo, allw
    pl.dx = (cyc.dx if up else [0.0] * nM) + ([0.0] * nM if up else cyc.dx)
    pl.dz = (cyc.dz if up else [0.0] * nM) + ([0.0] * nM if up else cyc.dz)
    pl.lean = (cyc.lean if up else [0.0] * nM) + ([0.0] * nM if up else cyc.lean)
    pl.head = (cyc.head if up else [0.0] * nM) + ([0.0] * nM if up else cyc.head)
    pl.kb = (cyc.kb if up else [0.0] * nM) + ([0.0] * nM if up else cyc.kb)
    pl.notes = cyc.notes
    pl.join_corr = dict(cyc.join_corr, mantle=dict(largest_move_mm=round(1000 * fm, 2), frames=F(T_JOIN)))
    kf_ = lambda t: max(0, min(n - 1, fr(t) if up else int(round(t * FPS))))  # noqa: E731
    for kr in key_rep:
        kr["frame"] = kf_(kr["t"])
    pl.mantle = dict(seconds=D["T"], frames=nM, beats=[(nm, kf_(t)) for nm, t in D["beats"]],
                     body_keys=[(k, C.r([h, z - RZ], 3), a) for k, h, z, a in body], rows=rows, key_poses=key_rep,
                     feet_rung=D["kf"])
    pl.beats = [dict(beat=nm, frame=f) for nm, f in pl.mantle["beats"]]
    pl.key_poses = [dict(name=kr["key"], frame=kr["frame"]) for kr in key_rep]
    for rw in rows:
        log("   ", name, rw)
    return pl


def hy_default(x):
    return (1.0 if x == "L" else -1.0) * 0.08


def track_at(tr, tm):
    """A limb's state at mantle time tm: ("hold", h) or ("arc", h_from, h_to, u) or ("free", h) past its last hold."""
    for h in tr:
        if h["t0"] <= tm <= h["t1"]:
            return ("hold", h)
    prev = [h for h in tr if h["t1"] < tm]
    nxt = [h for h in tr if h["t0"] > tm]
    if prev and nxt:
        a, b = prev[-1], nxt[0]
        return ("arc", a, b, (tm - a["t1"]) / max(1e-6, b["t0"] - a["t1"]))
    if prev:
        return ("free", prev[-1])
    if nxt:
        return ("free", nxt[0])
    return None


def leg_target(x, h, dk=None):
    """(ankle pos, foot rot, pole) of a leg's hold (dk: per side, how far the kneeling knee's target is lowered so
    its skin sits on the roof; a tuck keeps the foot's own turn)."""
    sp_ = h["spec"]
    if sp_[0] == "tuck":
        return h["tgt"][0], None, h["tgt"][1]
    if sp_[0] == "knee":
        kp, d = h["tgt"]
        kp = kp + Vector((0.0, 0.0, (dk or {}).get(x, 0.0)))
        ank = kp + d * LS
        fh = Vector((d.x, d.y, 0.0)).normalized()
        f_l, d_l = Vector(SOLE[x]["forward"]).normalized(), Vector(SOLE[x]["down"]).normalized()
        d_l = (d_l - f_l * d_l.dot(f_l)).normalized()
        A = Matrix((f_l, d_l, f_l.cross(d_l))).transposed()
        up_ = Vector((0.0, 0.0, 1.0))
        Bm = Matrix((fh, up_, fh.cross(up_))).transposed()
        R = (Bm @ A.inverted()).to_quaternion().normalized()       # toes back, the sole up: the instep on the roof
        return ank, R, kp + Vector((0.04, 0.0, -0.06))
    pos, R = h["tgt"]
    return pos, R, None


def pose_mantle(rb, zo, hx, hz, lean, tracks, tm, Mc, prev_tw, dk=None, roll=0.0):
    """One mantle frame: the body at hip (hx, hz) leaning `lean` (and rolled by `roll` about the forward axis), each
    limb at its hold or on its arc (dk: per side, the kneeling knee's target lowered by this). Returns (M, bases,
    info, per side the kneeling knee's skin gap over the roof minus GAP)."""
    b = {k: v.copy() for k, v in rb.items()}
    M = sk.world(b)
    # round 5 (Grok S2): the vertical scale once, then the hips exactly at the designed point, then the lean; round 4
    # called place_body twice, scaling the hips' height twice (Rafi's ZF 1.23 put them 0.5-0.7 m off the path)
    place_body(M, b, zo, 0.0, 0.0, 0.0, 0.0)
    p = M[rg.hips].translation.copy()
    sk.set_world(M, b, rg.hips, Matrix.Translation(Vector((hx, p.y, hz)) - p) @ M[rg.hips])
    place_body_lean(M, b, lean)
    if roll:
        piv = (M[B("L", "thigh")].translation + M[B("R", "thigh")].translation) / 2
        sk.set_world(M, b, rg.hips, Matrix.Translation(piv) @ Matrix.Rotation(roll, 4, "X") @
                     Matrix.Translation(-piv) @ M[rg.hips])
        h0 = M[rg.spine[0]].translation.copy()          # the chest keeps level: half the roll back in the spine
        sk.set_world(M, b, rg.spine[0], Matrix.Translation(h0) @ Matrix.Rotation(-0.5 * roll, 4, "X") @
                     Matrix.Translation(-h0) @ M[rg.spine[0]])
    info, seats = {}, {}
    for x in RIG.SIDES:
        # the leg's holds, knee or foot, in time order: at one, or on the arc between two
        legtr = sorted(tracks.get(x + "_knee", []) + tracks.get(x + "_foot", []), key=lambda h: h["t0"])
        s = track_at(legtr, tm)
        if s is None:
            continue
        key = s[1]["key"]
        hipj = M[B(x, "thigh")].translation

        def rung_pole(pos_):
            # a foot on a rung: the knee bends up and forward but stays behind the rungs' plane
            mid = (hipj + pos_) / 2
            return Vector((min(mid.x + 0.06, sp["rung_x"] - 0.14), mid.y, mid.z + 0.3))
        if s[0] in ("hold", "free"):
            pos, R, pole = leg_target(x, s[1], dk)
            if pole is None:
                pole = rung_pole(pos)
            if s[0] == "hold" and s[1]["spec"][0] == "knee":
                # round 5: the knee's pole on the line from the hip-ankle midpoint through the knee's own target, so
                # the knee lands exactly there (round 5's first mantle: a pole off that plane left the knee 23 mm up)
                kp = s[1]["tgt"][0]
                pole = kp + (kp - (hipj + pos) / 2)
        else:
            _, ha, hb, u = s
            pa, Ra, pla = leg_target(x, ha, dk)
            pb, Rb, plb = leg_target(x, hb, dk)
            Rf = L.rot_of(M[B(x, "foot")])
            Ra, Rb = Ra or Rf, Rb or Rf
            pla = pla if pla is not None else rung_pole(pa)
            plb = plb if plb is not None else rung_pole(pb)
            uu = L.smoother(u)
            pos = pa.lerp(pb, uu)
            # off its rung first, back from the rungs' plane, then up and over (the top rung and the coping)
            back = 0.10 * math.sin(math.pi * min(1.0, u * 1.6))
            lift = 0.08 * math.sin(math.pi * u)
            pos = pos + Vector((-back, 0.0, lift))
            if pos.x > E_ - 0.06:
                pos.z = max(pos.z, RZ + 0.05)
            R = Ra.slerp(Rb, uu)
            if hb["spec"][0] == "knee":
                # onto the roof: the knee rises first and comes forward over the top rung and the coping late
                pole = pla.lerp(plb, L.smoothstep((u - 0.35) / 0.65)) + Vector((0.0, 0.0, 0.3 * math.sin(math.pi * u)))
            else:
                pole = pla.lerp(plb, uu) + Vector((0.0, 0.0, 0.18 * math.sin(math.pi * u)))
        ratio, miss = L.solve_limb(sk, M, b, B(x, "thigh"), B(x, "calf"), B(x, "foot"), pos, R, pole)
        info[x + "_foot"] = dict(ratio=ratio, miss=miss)
        if key.endswith("_knee") and s[0] == "hold":
            Q = skin.points(M, MASK_KNEE[x])
            o = Q[:, 0] > E_
            if o.any():
                g = float((Q[o, 2] - RZ).min())
                seats[x] = g - GAP_FOOT
                info[x + "_knee_gap"] = round(1000 * g, 1)
        wt = 1.0 if (s[0] == "hold" and not key.endswith("_knee")) else 0.0
        if wt > 0:
            tb = B(x, "toe")
            b[tb] = Matrix.Translation(b[tb].translation)
            sk.subtree(M, b, B(x, "foot"))
    for x in RIG.SIDES:
        key = x + "_hand"
        s = track_at(tracks.get(key, []), tm)
        wg = wp = 0.0
        if s is None:
            continue
        nc = T_CLOSE
        if s[0] == "free":
            # before its first hold or after its last: the hand hangs by the side, reaching for (or leaving) the
            # hold only in the 0.4 s next to it
            h = s[1]
            ph, Rh, _ = hand_target(x, h, M)
            S_ = M[B(x, "upperarm")].translation
            rest = S_ + Vector((0.08, 0.04 if x == "L" else -0.04, -0.85 * ARM_LEN[x]))
            dt = (h["t0"] - tm) if tm < h["t0"] else (tm - h["t1"])
            wv = L.smoother(max(0.0, 1.0 - dt / 0.4))
            pos = rest.lerp(ph, wv)
            R = (L.rot_of(M[B(x, "forearm")]) @ REL_FH[x]).normalized().slerp(Rh, wv)
        elif s[0] == "hold":
            h = s[1]
            pos, R, kind = hand_target(x, h, M)
            if kind == "rung" and h["spec"][1] == sp["rungs"]:
                # round 5: on the top rung (its top level with the roof, 3 cm in front of the coping) the grip's roll
                # round the rung keeps the fingers out of the coping's face (round 5's first mantle: the left fingers
                # 4.3 mm into it); the roll nearest the last frame's that keeps the hand's skin within 1 mm
                best_o = None
                for o in sorted(TOP_ROLLS, key=lambda o_: abs(o_ - h.get("roll_cur", 0.0))):
                    p_o, R_o, _ = hand_target(x, h, M, o)
                    b2 = {kk: v.copy() for kk, v in b.items()}
                    M2 = {kk: v.copy() for kk, v in M.items()}
                    solve(M2, b2, x, "hand", p_o, R_o, elbow_pole(M2, x, p_o, 0.0))
                    finger_blend(b2, x, 1.0, 0.0)
                    sk.subtree(M2, b2, B(x, "hand"))
                    dep = float(SU.depth_into(skin.points(M2, MASK_HAND[x]), "box", MEAS.roof).max())
                    if best_o is None or dep < best_o[1]:
                        best_o = (o, dep)
                    if dep <= 0.001:
                        best_o = (o, dep)
                        break
                h["roll_cur"] = best_o[0]
                pos, R, kind = hand_target(x, h, M, best_o[0])
            if s[0] == "hold":
                e0 = L.smoothstep((tm - h["t0"]) / nc + 1.0) if h["t0"] > 0.0 else 1.0
                e1 = L.smoothstep((h["t1"] - tm) / nc + 1.0) if h["t1"] < 99 else 1.0
                wgt = min(1.0, max(0.0, min(e0, e1)))
                if kind == "rung":
                    wg = wgt
                else:
                    wp = wgt
        else:
            _, ha, hb, u = s
            pa, Ra, _ = hand_target(x, ha, M, ha.get("roll_cur", 0.0))     # (a top-rung hold's own roll)
            pb, Rb, _ = hand_target(x, hb, M, hb.get("roll_cur", 0.0))
            uu = L.smoother(u)
            pos = pa.lerp(pb, uu) + Vector((-0.04 * math.sin(math.pi * u), 0.0, 0.07 * math.sin(math.pi * u)))
            if pos.x > E_ - 0.04:
                pos.z = max(pos.z, RZ + 0.06)
            R = Ra.slerp(Rb, uu)
        # the elbow's swivel: the most natural wrist among a few
        best = None
        press = s[0] == "hold" and s[1]["spec"][0] == "roofhand"     # (a palm on the roof: its own wrist aims)
        for phi in (-0.9, -0.45, 0.0, 0.45, 0.9):
            b2 = {kk: v.copy() for kk, v in b.items()}
            M2 = {kk: v.copy() for kk, v in M.items()}
            ratio, miss = solve(M2, b2, x, "hand", pos, R, elbow_pole(M2, x, pos, phi))
            c, _ = wrist_cost(M2, x, press)
            c += 200.0 * miss + 0.05 * abs(phi)
            if press:            # (round 5: a palm on the roof keeps its elbow up and out of the roof)
                c += 50.0 * max(0.0, 1000 * float(SU.depth_into(skin.points(M2, MASK_ARM[x]), "box", MEAS.roof).max()))
            if best is None or c < best[0]:
                best = (c, phi)
        ratio, miss = solve(M, b, x, "hand", pos, R, elbow_pole(M, x, pos, best[1]))
        info[key] = dict(ratio=ratio, miss=miss)
        if s[0] == "hold" and hand_target(x, s[1], M)[2] == "roof":
            Q = skin.points(M, MASK_PALM[x])
            o = Q[:, 0] > E_
            if o.any():
                info[x + "_palm_gap"] = round(1000 * float((Q[o, 2] - RZ).min()), 1)
        wo = 0.0 if s[0] == "hold" else 1.0
        for bn in rg.fingers(x):
            v = b[bn]
            if wo > 0 and "open" in POSES:
                v = L.blend_basis(v, POSES["open"][bn], 0.8)
            b[bn] = v
        finger_blend(b, x, wg, wp)
        sk.subtree(M, b, B(x, "hand"))
        info[x + "_tw"] = L.share_twist(sk, M, b, rg, x, prev=prev_tw.get(x))
        info[x + "_wrist"] = L.wrist_angles(sk, M, rg, x, HINGE[x])
    return M, b, info, seats


TOP_ROLLS = (0.0, -0.3, -0.6, -0.9, 0.3)     # rad: grip rolls tried on the top rung (see pose_mantle)


def hand_target(x, h, M, d_elev=0.0):
    sp_ = h["spec"]
    if sp_[0] == "rung":
        k, yb = h["tgt"]
        S_ = M[B(x, "upperarm")].translation
        d = Vector((sp["rung_x"], yb, L.rung_z(sp, k))) - S_
        elev = math.atan2(d.z, max(1e-6, d.x)) + math.radians(12) + d_elev
        p, R, _ = hand_on_rung(x, k, yb, elev)
        return p, R, "rung"
    px, py, yaw = h["tgt"]
    p, R, _ = hand_on_roof(x, px, py, yaw)
    return p, R, "roof"


# ------------------------------------------------------------------------------------------------ self-check
def verify_plan(pl, places=(0.0,)):
    """The fit's own check of a clip before it exports it (round 5): every support it plans, inside its held window,
    measured on the skin with climb_check.py's own measures (supports.Measures.claimed, a planted support moving
    more than 2 mm failing), R1, R3 (inside the clip) and R4 on what passes, and the deepest skin in the trellis at
    every place. Returns dict(R1, R2, R3, R4 lists, deepest (mm, solid, frame), failing per support), and keeps
    each frame's measured supports on the plan (pl.measured) for the retiming."""
    out = dict(R1=[], R2=[], R3=[], R4=[], deepest=(-99.0, None, None))
    pl.measured = []
    planted, fail = {}, {}
    for t in range(pl.n):
        M = sk.world(pl.final[t])
        P = skin.points(M)
        nrm = TOPO.normals(P)
        for dz in places:
            d, nm, _ = solids.worst(P, dz)
            if 1000 * d > out["deepest"][0]:
                out["deepest"] = (round(1000 * d, 2), nm, t)
        com = MASS.com(P)
        sups = []
        for key, lst in pl.con.items():
            for ci, d in enumerate(lst):
                a, b = held_of(pl, key, d)
                if not a <= t <= b:
                    continue
                ok, det, xr, pos = MEAS.claimed(key, d["kind"], d.get("k"), P, M, rg, nrm)
                if pos is not None:
                    mv = (pos - planted.setdefault((key, ci), pos)).length
                    if mv > SU.SLIDE:
                        ok = False
                        det["moved_mm"] = round(1000 * mv, 2)
                if not ok:
                    out["R2"].append((t, key, d["kind"], d.get("k")))
                    fail.setdefault((key, ci), []).append((t, det))
                sups.append(dict(key=key, kind=d["kind"], ok=ok, x=xr if ok else None, ci=ci, window=(a, b), det=det))
        counted = [s for s in sups if s["ok"]]
        if not SU.r1(counted, com, sp["roof_edge_x"])[0]:
            out["R1"].append(t)
        if not SU.pulling(counted) and not SU.r4(counted, com)[0]:
            out["R4"].append(t)
        pl.measured.append((counted, com))
    for key, lst in pl.con.items():
        for d in lst:
            a, b = held_of(pl, key, d)
            if a <= b and b + 1 < pl.n and not SU.r1(pl.measured[b + 1][0], pl.measured[b + 1][1], sp["roof_edge_x"])[0]:
                out["R3"].append((b, key, d["kind"]))
    out["failing"] = {"%s %d" % k: [(t, {kk: v for kk, v in det.items() if not isinstance(v, (list, dict))})
                                    for t, det in rows[:3]] + [len(rows)] for k, rows in fail.items()}
    return out


def self_check(pl, places=(0.0,)):
    v = verify_plan(pl, places)
    pl.verify = dict(R1=len(v["R1"]), R2=len(v["R2"]), R3=len(v["R3"]), R4=len(v["R4"]), deepest_mm=v["deepest"],
                     failing=v["failing"], R1_frames=C.runs([t in set(v["R1"]) for t in range(pl.n)])[:8],
                     R3_list=v["R3"][:8], R4_frames=C.runs([t in set(v["R4"]) for t in range(pl.n)])[:8])
    log("self-check", pl.name, {k: pl.verify[k] for k in ("R1", "R2", "R3", "R4", "deepest_mm", "R1_frames",
                                                          "R3_list", "R4_frames")})
    if pl.verify["failing"]:
        log("   failing supports", pl.name, pl.verify["failing"])
    return pl.verify


# ------------------------------------------------------------------------------------------------ solve all
PLANS = {}
for fam in ("up", "down"):
    t1 = time.time()
    PLANS[LOOP[fam]] = loop_plan(fam)
    log("solved loop", LOOP[fam], "in %.1f s" % (time.time() - t1), PLANS[LOOP[fam]].join_corr, PLANS[LOOP[fam]].notes)
for nm in (KIND["start_bottom"], KIND["end_bottom"]):
    t1 = time.time()
    fam = chain[nm]["family"]
    PLANS[nm] = bottom_plan(nm, fam, PLANS[LOOP[fam]])
    log("solved", nm, "in %.1f s" % (time.time() - t1), PLANS[nm].join_corr, PLANS[nm].notes)
for nm in (KIND["end_top"], KIND["start_top"]):
    t1 = time.time()
    fam = chain[nm]["family"]
    PLANS[nm] = top_plan(nm, fam, PLANS[LOOP[fam]])
    log("solved", nm, "in %.1f s" % (time.time() - t1), PLANS[nm].join_corr, PLANS[nm].notes)
# the fit's own verification of every clip, with the check's measures (round 5)
for nm in ORDER:
    pl = PLANS[nm]
    self_check(pl, getattr(pl, "places", (0.0,)))


# ------------------------------------------------------------------------------------------------ report
def plan_report(pl):
    per_limb = {}
    for key in ("L_hand", "R_hand", "L_foot", "R_foot"):
        miss = [(t, inf[key]["miss"]) for t, inf in enumerate(pl.infos) if key in inf]
        ratio = [inf[key]["ratio"] for inf in pl.infos if key in inf]
        mx = max(miss, key=lambda m: m[1]) if miss else (None, 0.0)
        per_limb[key] = dict(max_miss_mm=round(1000 * mx[1], 2), frame=mx[0], max_reach=round(max(ratio), 3) if ratio else None,
                             frames_missing_over_1mm=sum(1 for _, m in miss if m > 0.001))
    wr = {}
    for x in RIG.SIDES:
        vals = [(t, inf[x + "_wrist"]) for t, inf in enumerate(pl.infos)]
        for i, nm in enumerate(("twist", "extension", "side")):
            t, v = max(vals, key=lambda tv: abs(tv[1][i]))
            wr["%s_%s" % (x, nm)] = dict(deg=round(v[i], 1), frame=t)
    worst = max(range(pl.n), key=lambda t: pl.worst[t][0])
    w = pl.worst[worst]
    con = {k: [dict(kind=c["kind"], frames=[c["a"], c["b"]], rung=c.get("k"),
                    **({"trimmed_from": c["trimmed_from"]} if "trimmed_from" in c else {}))
               for c in v if c["b"] >= 0 and c["a"] <= pl.n - 1] for k, v in pl.con.items()}
    rows = []
    for t in range(pl.n):
        M = sk.world(pl.final[t])
        h = M[rg.hips].translation
        act = {}
        for key in ("L_hand", "R_hand", "L_foot", "R_foot"):
            c = pl.active(key, t)
            act[key] = None if c is None else (c["kind"] if c["kind"] != "rung" else "r%d" % c["k"])
        w_ = pl.worst[t]
        rows.append(dict(t=t, hip=[round(h.x, 3), round(h.z - sp["roof_z"], 3)], dx=round(pl.dx[t], 3),
                         dz=round(pl.dz[t], 3), lean=round(math.degrees(pl.lean[t]), 1), kb=round(pl.kb[t], 3),
                         con=act, miss={k: round(1000 * v["miss"], 1) for k, v in pl.infos[t].items()
                                        if isinstance(v, dict) and v.get("miss", 0) > 0.001},
                         worst=[round(1000 * w_[0], 1), w_[1], rg.part_of(skin.main[w_[2]]) if w_[2] >= 0 else None]))
    if getattr(pl, "mantle", None):
        for rw in rows[::3]:
            log("   ", pl.name, rw)
    return dict(frames=pl.n, seconds=round((pl.n - 1) / FPS, 3), loop=pl.loop, ik=per_limb, wrist_max=wr, rows=rows,
                body=dict(hips_back_m=[round(min(pl.dx), 3), round(max(pl.dx), 3)],
                          lean_deg=[round(math.degrees(min(pl.lean)), 1), round(math.degrees(max(pl.lean)), 1)],
                          head_back_deg=round(math.degrees(max(pl.head)), 1), drop_m=round(min(pl.dz), 3)),
                fit_self_check=dict(deepest_mm=round(1000 * w[0], 2), solid=w[1], frame=worst,
                                    part=rg.part_of(skin.main[w[2]]) if w[2] >= 0 else None),
                joins=pl.join_corr, notes=pl.notes, contacts=con, grips=grip_report(pl),
                mantle=getattr(pl, "mantle", None), verify=getattr(pl, "verify", None))


for nm in ORDER:
    report["clips"][nm] = plan_report(PLANS[nm])
    r = report["clips"][nm]
    log("clip", nm, "frames", r["frames"], "self-check", r["fit_self_check"], "ik", {k: v["max_miss_mm"] for k, v in r["ik"].items()},
        "wrist", {k: v["deg"] for k, v in r["wrist_max"].items()}, "body", r["body"])

# ------------------------------------------------------------------------------------------------ write and export
# (held_of, the frames a contact bears weight, is defined with span() above)


for o in list(bpy.data.actions):
    if o.name.startswith("climb_") or o.name in ORDER:
        bpy.data.actions.remove(o)
acts = []
for nm in ORDER:
    pl = PLANS[nm]
    c = chain[nm]
    loop = pl.loop
    fam = c["family"]
    off = OFF[nm] if nm in OFF else 0
    if c["kind"] == "end_top":
        off = up_last + rise["up"]
    if c["kind"] == "start_top":
        off = dn_first - rise["down"]
    ex = dict(climb_clip=nm, source_clip=c["source"], fps=FPS,
              source="%s, retargeted with Auto-Rig Pro Quick Rig + Remap, contacts by tools/anim/fit_climb.py" % S.name,
              rung_spacing_m=round(s_, 5), rung_diameter_m=round(2 * r_, 4), trellis_rungs=sp["rungs"],
              roof_top_m=round(sp["roof_z"], 4), placed_offset_rungs=off, placed_offset_m=round(off * s_, 5),
              loops=loop, rise_per_cycle_m=round(rise[fam] * s_, 5) if loop else 0.0,
              repeats_on_test_trellis=REPEATS[fam] if loop else 1,
              contacts_json=json.dumps({k: [dict(kind=d["kind"], frames=[max(0, d["a"]), min(pl.n - 1, d["b"])],
                                                 held=held_of(pl, k, d), rung=d.get("k"))
                                            for d in v if d["b"] >= 0 and d["a"] <= pl.n - 1 and
                                            held_of(pl, k, d)[1] >= held_of(pl, k, d)[0]]
                                        for k, v in pl.con.items()}))
    dropped = [(k, d["kind"], d["a"], d["b"]) for k, v in pl.con.items() for d in v
               if d["b"] >= 0 and d["a"] <= pl.n - 1 and held_of(pl, k, d)[1] < held_of(pl, k, d)[0]]
    if dropped:
        log("contacts with an empty held window dropped from the export (the tail of a hold through a seam, or "
            "too short to close and open the fingers):", nm, dropped)
        report["clips"][nm].setdefault("dropped_empty_windows", dropped)
    ex["ik_miss_json"] = json.dumps({k: [[t, round(1000 * inf[k]["miss"], 1)] for t, inf in enumerate(pl.infos)
                                         if k in inf and inf[k]["miss"] > 0.0005]
                                     for k in ("L_hand", "R_hand", "L_foot", "R_foot")})
    ex["climb_kind"], ex["family"] = c["kind"], fam
    if getattr(pl, "beats", None):
        ex["beats_json"] = json.dumps(pl.beats)
        ex["key_poses_json"] = json.dumps(getattr(pl, "key_poses", []))
    if c["kind"] in ("end_top", "start_top"):
        ex["built_from"] = ("cycles of %s next to the join and a designed mantle of %.2f s" %
                            (LOOP[fam], pl.mantle["seconds"]))
    acts.append(L.write_action(arm, nm, pl.final, NAMES, ex))
ad = arm.animation_data or arm.animation_data_create()
ad.action = None
for tr in list(ad.nla_tracks):
    ad.nla_tracks.remove(tr)
for act in acts:
    tr = ad.nla_tracks.new()
    tr.name = act.name
    st = tr.strips.new(act.name, 0, act)
    if hasattr(st, "action_slot") and len(act.slots):
        st.action_slot = act.slots[0]
    tr.mute = True
for a in list(bpy.data.actions):
    if a.name.startswith("raw_"):
        bpy.data.actions.remove(a)
for pb in arm.pose.bones:
    pb.matrix_basis = Matrix()
bpy.context.view_layer.update()
for o in bpy.context.view_layer.objects:
    o.select_set(False)
arm.select_set(True)
mesh.select_set(True)
glb = C.out("%s-climb.glb" % CH["name"])
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_animations=True,
                          export_animation_mode="ACTIONS", export_force_sampling=True, export_yup=True,
                          export_anim_slide_to_zero=True, export_extras=True)
log("exported", C.rel(glb), os.path.getsize(glb), "bytes")
coll, tobjs = L.build_trellis(sp)
tg = C.out("test-trellis.glb")
L.export_trellis(tg, tobjs, sp)
log("exported", C.rel(tg), os.path.getsize(tg), "bytes")
bpy.ops.wm.save_as_mainfile(filepath=C.out("work", "fit.blend"))
report["seconds"] = round(time.time() - T0, 1)
C.write_json(C.out("climb-fit.json"), report)
if TAG:
    C.write_json(C.out("climb-fit-%s.json" % TAG), report)
log.done()
