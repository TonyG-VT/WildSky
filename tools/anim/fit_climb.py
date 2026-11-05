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
import ensure_source  # noqa: E402
import rig as RIG  # noqa: E402
import source as SRC  # noqa: E402
import top_source as TS  # noqa: E402

C.setup()
TAG = C.opt("--tag", "")
SFX = ("-" + TAG) if TAG else ""          # round 7: a tagged run writes only tagged names (never the untagged files)
log = C.Log("fit_climb" + ("_" + TAG if TAG else ""))
T0 = time.time()
# round 7: the source measured and the chain's clips retargeted here when they don't match the source map's chain
# (Devin's safety check refused learn_source.py and diag_top.py as commands of their own this round)
log("ran first (the chain's clips measured and retargeted):", ensure_source.ensure(log) or "nothing")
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
# round 8 (the brief's section 5, Grok round 7): every length that depends on the body is a share of this character's
# own leg or arm (hip to ankle, shoulder to wrist; or its boot, for the boot's own placement), the share chosen so the
# Skywright's round-7 value stays as it was: by_leg(0.10) is 0.10 m on the Skywright's 0.572 m leg and 0.081 m on
# Rafi's 0.464 m. Physical tolerances (gaps, bands, the 2 mm lines, the repair's 4 mm step) stay in millimetres.
LEG, ARM = CH["leg_length"], CH["arm_length"]
REF_LEG, REF_ARM, REF_SOLE_W, REF_SOLE_L = 0.572, 0.2578, 0.1199, 0.2177   # the Skywright's (m): the round-7 values' body
SOLE_W = min(CH["side"][x]["sole"]["width"] for x in ("L", "R"))
SOLE_L = min(CH["side"][x]["sole"]["length"] for x in ("L", "R"))
LENGTHS = {}


def by_leg(m, name=None):
    v = m / REF_LEG * LEG
    if name:
        LENGTHS[name] = dict(skywright_m=m, share=round(m / REF_LEG, 5), of="leg", m=round(v, 5))
    return v


def by_arm(m, name=None):
    v = m / REF_ARM * ARM
    if name:
        LENGTHS[name] = dict(skywright_m=m, share=round(m / REF_ARM, 5), of="arm", m=round(v, 5))
    return v


def by_boot(m, name=None, length=False):
    ref, own = (REF_SOLE_L, SOLE_L) if length else (REF_SOLE_W, SOLE_W)
    v = m / ref * own
    if name:
        LENGTHS[name] = dict(skywright_m=m, share=round(m / ref, 5), of="sole length" if length else "sole width",
                             m=round(v, 5))
    return v


GAP_FOOT = 0.0005        # m between a standing boot and its rung or floor
CLEAR = 0.0035           # m: the fit keeps skin this far outside the trellis (the lead's check allows 2 mm in)
CLEAR_HAND = 0.0015      # m: fingers and palms closing on or leaving a rung stay this far out of it
PUSH_PASSES = 7          # solves per frame while a moving hand is pushed out of a rung, rail or the roof (round 5: 4)
DEEP_NOTE = 0.0018       # m: a frame with skin deeper than this in the trellis is logged with its part (round 6)
REACH_ARM = 0.95         # of the arm's length (shoulder to wrist): a held hand's furthest reach
REACH_LEG = 0.985        # of the leg's length (hip to ankle): a standing foot's furthest reach
LEAN_MAX = math.radians(38)   # the most the spine leans toward the trellis
HEAD_BACK_MAX = math.radians(30)
NECK_COUNTER = 0.45      # the neck and head take back this share of the body's lean (the face stays up)
LEAN_HIP = 0.70          # share of the lean taken by the pelvis tipping at the hips; the rest bends the spine
HEAD_TILT_MAX = 30.0     # deg: the head tilts back against the chest at most this far past its rest pose (the check
#                          fails past it)
HEAD_OVER_AIM = 10.0     # deg (round 7): and at most this much further back than the capture's own head on that frame
#                          (the check fails past 20); round 6 raised its cap to 51 deg wherever the face came near a
#                          rung, so every ladder frame craned back: the cap is never raised now, the face's clearance
#                          comes from the body
T_MOVE = 0.30            # s: a hand moving from its rung to its rail (round 6), between opening and closing
T_SLIDE = 0.22           # s: a hand moving to its next hold up or down the same rail
TOP_LEAN_MAX = 35.0      # deg: on the top clips, the trunk leans at most this much (round 8: the check's 35-degree line,
#                          so the fit's caps and the check agree; round 7's 10 came from the capture's 87-degree fold)
LEAN_BACK_MAX = math.radians(35)   # the most the body leans back from the capture (round 8: the check's line; was 15)
SHOULDER_TRAIL = 35.0    # deg (round 7): a hand on a rail lets go before its shoulder's extension would pass this (the
#                          check fails past 45: round 6's step-off kept both hands on the rail tops behind the back)
REACH_SLACK = 0.03       # the rail planner counts a hold this much past REACH_ARM as in reach (the body's lean takes it)
YAW_MAX = 20.0           # deg (round 7): the top clips' hips turn at most this far from facing the wall (the step-on's
#                          actor twists 55 degrees stepping off its landing: at this scale, into rail R)
CROUCH = by_leg(0.08, "CROUCH")        # m (round 7's step-on crouch; round 8's top clips take theirs from key poses)
RISE_MAX = by_leg(0.045, "RISE_MAX")   # m (round 7): the hips rise at most this far above the capture to straighten a
#                          leg standing on a rung whose bent knee would otherwise push them back from the rungs
STAY_DROP = by_leg(0.06, "STAY_DROP")  # m (round 7): a foot kept down on the ground or the roof (no hand holds yet)
#                          stays only while its leg reaches it with the hips at most this much lower
FOOT_WAIT = 0.45         # s (round 7): and at most this long past the capture's own leaving
RAIL_SLIDE = True        # round 7: a rail hold above the roof's top slides with the body (at most SLIDE_STEP a frame,
SLIDE_STEP = 0.015       # m)  where no fixed height stays valid: a grip has no planted point (supports.py), the hand
SLIDE_STICK = 6.0        # deg  keeps its height while within this of the best forearm angle
RAIL_PASSES = 3          # round 7: the rail holds planned again on the solved body at most this many times
END_STAND = 0.5          # s (round 7): the step-off ends at most this long after its arms have settled
STANCE_PITCH = math.radians(3.0)   # a standing boot's sole on a rung: toes up this much (heel a little lower)
BALL_AHEAD = by_boot(0.006, "BALL_AHEAD", length=True)   # m: the rung sits this far ahead of the toe joint (the ball)
T_CLOSE = 0.13           # s: fingers close as a hand arrives (characters README: 0.1-0.2 s)
T_OPEN = 0.13            # s: and open before it leaves
T_TRIM = 0.30            # s: a foot may leave its rung this much earlier (or land later) when its leg can't reach
T_JOIN = 0.40            # s: the shortest blend allowed at a join or seam (12 frames at 30 a second)
T_SMOOTH = 0.20          # s: half-width of the body's smoothing window
BACK_FOOT = by_leg(0.10, "BACK_FOOT")    # m: a swinging boot goes this far behind the rungs' plane (its toe clears)
BACK_HAND = by_arm(0.075, "BACK_HAND")   # m: a swinging hand goes this far behind it (its open fingers clear the rung)
LIFT = by_leg(0.035, "LIFT")             # m: a swinging foot comes onto its hold from this far above it ...
LIFT_HAND = by_arm(0.035, "LIFT_HAND")   # ... and a swinging hand from this far (round 8: one length each)
ROOF_HAND_IN = by_arm(0.060, "ROOF_HAND_IN")   # m: a palm on the roof lies this far behind the coping's edge (palm
#                          socket), so the forearm passes over the top rung rather than resting on it
ROOF_FOOT_IN = 0.025     # m: a boot on the roof stays this far behind the edge
PRESS_GAP = 0.0005       # m between a palm's lowest skin and the roof top it lies on
# round 8: the body-dependent lengths that were literals in the code (each the Skywright's round-7 value)
POLE_OUT = by_arm(0.2, "POLE_OUT")                 # an elbow's pole this far out from the shoulder-to-wrist line
KNEE_TURN = (by_leg(0.14, "KNEE_TURN_AT"), by_leg(0.16, "KNEE_TURN_OVER"))   # a designed knee turns from up to forward
#                                                    from this far behind the rungs' plane, over this far
ELBOW_RIBS = by_arm(0.06, "ELBOW_RIBS")             # an elbow nearer the hips' plane than this is pinned to the ribs
ELBOW_UP = by_arm(0.02, "ELBOW_UP")                 # an elbow this far over the shoulder is raised past it
ELBOW_SCALE = by_arm(0.03, "ELBOW_SCALE")           # (the wrist cost's length scale for both)
FOOT_Y_IN = by_boot(0.075, "FOOT_Y_IN")             # a boot on a rung: its sole point at least this inside the rail
HAND_Y_IN = by_arm(0.08, "HAND_Y_IN")               # a rung grip at least this inside the rail ...
HAND_Y_MID = by_arm(0.07, "HAND_Y_MID")             # ... and at least this out from the middle
KNEE_SEARCH = (by_leg(0.32, "KNEE_SEARCH_BACK"), by_leg(0.40, "KNEE_SEARCH_BEHIND"), by_leg(0.12, "KNEE_SEARCH_FWD"),
               by_leg(0.03, "KNEE_SEARCH_AHEAD"))   # the knees' bound searched this far back / behind / forward / ahead
FACE_BACK = by_leg(0.08, "FACE_BACK")               # the body goes back at most this far for the face
LONG_BACK = by_leg(0.08, "LONG_BACK")               # a long step's boot this much further behind the rungs' plane
ROOF_LIFT = by_leg(0.065, "ROOF_LIFT")              # a foot or hand over the coping's edge clears it by this
ROOF_LIFT_HAND = by_arm(0.065, "ROOF_LIFT_HAND")
FLAT_LIFT = by_leg(0.03, "FLAT_LIFT")               # a step on the roof lifts this high
RAIL_IN, RAIL_BACK, RAIL_UP = by_arm(0.05, "RAIL_IN"), by_arm(0.03, "RAIL_BACK"), by_arm(0.02, "RAIL_UP")   # a hand
#                                                    moving along its rail: inward, back, up or down at mid-move
HAND_OVER_ROOF = (by_arm(0.03, "HAND_ROOF_EDGE"), by_arm(0.05, "HAND_ROOF_OVER"), by_arm(0.03, "HAND_ROOF_MID"))
APPROACH_OUT = by_arm(0.06, "APPROACH_OUT")         # a hand coming onto or off a rung passes this far out to its side
OFF_BAR = by_arm(0.05, "OFF_BAR")                   # a hand between its rail and a rung backs this far off the bars
UNDER_FACE = by_leg(0.12, "UNDER_FACE")             # a step-down rung at least this far under the eyes
T_APPROACH = 0.45        # s: a free hand or foot eases onto its first hold (or off its last) over this long
F = lambda sec: C.frames(sec, FPS)  # noqa: E731

# ------------------------------------------------------------------------------------------------ scene
# round 8 (the brief's sections 1.5 and 8, Grok round 7): the retargeted capture this run uses is tied to the run: a
# tagged run copies work/retargeted.blend to work/retargeted-TAG.blend and works from that copy, and every clip's extras
# record its file, its hash, the character and each source clip's frame rate (climb_check.py refuses a file that
# doesn't match), so nothing another run leaves in work/ reaches this run's check
import hashlib  # noqa: E402
import shutil  # noqa: E402
RET_FILE = C.out("work", "retargeted%s.blend" % SFX)
if SFX:
    shutil.copy2(C.out("work", "retargeted.blend"), RET_FILE)


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f_:
        for blk in iter(lambda: f_.read(1 << 20), b""):
            h.update(blk)
    return h.hexdigest()


RET_SHA = sha256_of(RET_FILE)
bpy.ops.wm.open_mainfile(filepath=RET_FILE)
RETARGET = dict(file=C.rel(RET_FILE), sha256=RET_SHA, character=CH["name"],
                clips={a.name[len("raw_"):]: float(a["fps"]) for a in bpy.data.actions
                       if a.name.startswith("raw_") and "fps" in a.keys()})
sc = bpy.context.scene
C.set_fps(sc, FPS)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
mesh = next(o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm)
rg = RIG.find([b.name for b in arm.data.bones], CH["rig"])
SPINE_SHARE = rg.spine_share             # (round 6: from the skeleton map, one share per spine bone)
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
ARM_L1 = {x: sk.length(B(x, "upperarm"), B(x, "forearm")) for x in RIG.SIDES}
ARM_L2 = {x: sk.length(B(x, "forearm"), B(x, "hand")) for x in RIG.SIDES}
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
for _k, _v in (rg.spec.get("wrist_aim") or {}).items():       # (round 7: from the rig map when it carries them)
    WRIST_AIM[_k] = float(_v)
for _k, _v in (rg.spec.get("wrist_limit") or {}).items():
    WRIST_LIM[_k] = float(_v)
PRESS_EXT_AIM, PRESS_EXT_LIM = 75.0, 85.0    # a palm flat on the roof (the lead's numbers)
FACE_CLEAR = 0.04        # m: the face and hair this far from every rung and every hand (moved by the body or the hold)
HAND_THICK = by_arm(0.03, "HAND_THICK")   # m: a holding hand's knuckles stand this far out from its rung's surface
# round 5: the supports measured with the check's own code (supports.py), for the fit's verification of itself
import supports as SU  # noqa: E402
TOPO = SU.Topology(mesh)
BODY = SU.Body(TOPO, rg, lambda names, w=0.5: skin.mask_of(names, w), skin.rest,
               {n: tuple(REST_W[n].translation) for n in NAMES}, CH, {x: REST_W[B(x, "foot")] for x in RIG.SIDES})
MEAS = SU.Measures(BODY, sp, solids, {x: (list(BAR[x][0]), list(BAR[x][1])) for x in RIG.SIDES}, REF_ENC, SOLE,
                   dict(sk=sk, hinge=HINGE, limit=WRIST_LIM))      # (round 8: the grips' sixth test, the wrist)
log("supports: minimum patches (mm)", {k: round(1000 * v, 1) for k, v in BODY.min_size.items()}, BODY.counts)


def boot_local(x):
    """The boot's sole skin in the foot bone's frame (rest, the toe straight: it moves rigidly with the foot). Round 8
    (Grok round 7 S1): the check's own sole (supports.Body.sole: boot skin within 8 mm of the floor at rest, facing
    down), not MASK_SOLE (every foot and toe vertex of weight 0.95 or more, sides included), so the fit seats a boot
    on the skin the check measures."""
    Mi = np.array(REST_W[B(x, "foot")].inverted())
    P = skin.rest[BODY.sole[x]]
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
# round 7: the step-on confirmed before anything is fitted to it (the brief's section 3.1): as this fit places it,
# where its feet start, which way it faces, whether it turns, how it ends; its fallback (the chain entry's other clip)
# only if it is not what its name says
def _raw_frames_of(src):
    act = bpy.data.actions["raw_" + src]
    fps_in = float(act["fps"])
    n_in = int(round(act.frame_range[1] - act.frame_range[0])) + 1
    n = int(round((n_in - 1) * FPS / fps_in)) + 1
    return L.read_action(act, NAMES, [i / FPS for i in range(n)], fps_in)


STEP_ON = {}
for _i, _c in enumerate(CHAIN["clips"]):
    if _c["kind"] != "start_top":
        continue
    _d = TS.describe(sk, rg, CH, _c, _raw_frames_of(_c["source"]), sp, REST_W[rg.hips].translation.z,
                     s_ / (CHAIN["spacing"] * (CH["leg_length"] / ACTOR["leg_length"])))
    _ok, _why = TS.confirm_step_on(_d)
    STEP_ON = dict(used=_c["source"], confirmed=_ok, reasons=_why, clip=_d)
    log("step-on confirmed" if _ok else "step-on NOT confirmed", _c["source"], _why, _d)
    if not _ok and _c.get("fallback"):
        _f = _c["fallback"]
        _df = TS.describe(sk, rg, CH, _f, _raw_frames_of(_f["source"]), sp, REST_W[rg.hips].translation.z,
                          s_ / (CHAIN["spacing"] * (CH["leg_length"] / ACTOR["leg_length"])))
        log("falling back to", _f["source"], _df)
        STEP_ON.update(used=_f["source"], fallback=_df)
        CHAIN["clips"][_i] = dict(_f, clip=_c["clip"])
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


def hand_rot_rail(x, az, tilt=0.0):
    """A hand gripping its rail (round 6): the README's grip bar along the rail, pointing up (the hand stands up,
    the thumb toward the sky), the hand's long axis (socket +Y) at azimuth az (radians about +Z), tilted up by
    tilt."""
    bc, bd = BAR[x]
    R0 = bd.rotation_difference(Vector((0.0, 0.0, 1.0)))
    yv = R0 @ Vector((0.0, 1.0, 0.0))
    a0 = math.atan2(yv.y, yv.x)
    R = (Quaternion((0.0, 0.0, 1.0), az - a0) @ R0).normalized()
    if tilt:
        side = (R @ Vector((0.0, 1.0, 0.0))).cross(Vector((0.0, 0.0, 1.0))).normalized()
        R = (Quaternion(side, -tilt) @ R).normalized()
    return R


def rail_az(x, S_):
    """The azimuth a rail grip's long axis points along: from the shoulder (or round 7, the elbow) toward the rail,
    seen from above."""
    return math.atan2(L.rail_y(sp, x) - S_.y, sp["rung_x"] - S_.x)


def arm_elbow(x, S_, W):
    """Where the arm's IK puts the elbow for the wrist at W from the shoulder S_, bent down and out (elbow_pole's
    default pole), without posing anything (round 7: for planning rail holds by the forearm)."""
    ax = W - S_
    ax = ax.normalized() if ax.length > 1e-6 else Vector((1.0, 0.0, 0.0))
    ref = Vector((0.0, 0.6 if x == "L" else -0.6, -1.0))
    ref = ref - ax * ref.dot(ax)
    ref = ref.normalized() if ref.length > 1e-6 else Vector((-1.0, 0.0, 0.0))
    pole = S_ + (W - S_) * 0.5 + ref * POLE_OUT
    return L.two_bone(S_, pole, W, ARM_L1[x], ARM_L2[x])[0]


def rail_pose(x, zb, S_):
    """A rail hold at height zb for the shoulder S_ (round 7, the brief's section 4): the hand's turn round the rail
    follows the forearm (the fist closes round the rail from the side the forearm comes from: the grip's long axis
    along the forearm seen from above, from the elbow's estimate, twice refined). Returns (the hand bone's position,
    the azimuth, the forearm's angle to the rail's axis in degrees: 90 square across it)."""
    az = rail_az(x, S_)
    for _ in range(2):
        W, _, _ = hand_on_rail(x, zb, az)
        az = rail_az(x, arm_elbow(x, S_, W))
    W, _, _ = hand_on_rail(x, zb, az)
    f = W - arm_elbow(x, S_, W)
    fdeg = math.degrees(math.acos(min(1.0, abs(f.normalized().z)))) if f.length > 1e-6 else 0.0
    return W, az, fdeg


def hand_on_rail(x, zb, az, off=None, tilt=0.0):
    """The hand bone's world (pos, rot) gripping its own rail at height zb (the bar point on the rail's axis), the
    long axis at azimuth az (off: a push away from the rail while the fingers move)."""
    R = hand_rot_rail(x, az, tilt)
    Bp = Vector((sp["rung_x"], L.rail_y(sp, x), zb))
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
def place_body(M, b, z_off, dx, dz, lean, head, tilt_max=None, yaw=0.0):
    """Moves the hips (vertical scale, placement, dx toward the wall, dz up), leans the spine toward the wall and
    tilts the neck and head back (round 6: the head's tilt against the chest capped at tilt_max, HEAD_TILT_MAX
    unless the frame needs more to keep the face off a rung; round 7: yaw turns the hips, and all above and below
    them, about the vertical through them before the lean: the top clips' twist taken back)."""
    H = M[rg.hips]
    p = H.translation
    newp = Vector((p.x + dx, p.y, H0 + (p.z - H0) * ZF + z_off + dz))
    sk.set_world(M, b, rg.hips, Matrix.Translation(newp - p) @ H)
    if yaw:
        h_ = M[rg.hips].translation.copy()
        sk.set_world(M, b, rg.hips, Matrix.Translation(h_) @ Matrix.Rotation(yaw, 4, "Z") @
                     Matrix.Translation(-h_) @ M[rg.hips])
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
    tilt_neck(M, b, -NECK_COUNTER * lean - head)
    cap_head(M, b, HEAD_TILT_MAX if tilt_max is None else tilt_max)


def tilt_neck(M, b, ang):
    """The neck and head turned by ang radians (- : back, chin up) about the chest's own side axis (round 7, Grok
    round 6 finding 4: round 6 turned them about world Y, which is the chest's side axis only while it faces +X)."""
    if not ang:
        return
    ax = L.chest_side(sk, M, rg)
    chain_ = rg.neck + [rg.head]
    for bn in chain_:
        h = M[bn].translation.copy()
        # (a turn about the chest's side axis by ang, as round 6's turn about world Y: + chin down, - chin up)
        R = Matrix.Translation(h) @ Quaternion(ax, ang / len(chain_)).to_matrix().to_4x4() @ Matrix.Translation(-h)
        sk.set_world(M, b, bn, R @ M[bn])


def cap_head(M, b, tilt_max=HEAD_TILT_MAX):
    """The head's tilt back against the chest kept within tilt_max of its rest pose: any more is turned forward again
    over the neck and head (round 7: about the chest's own side axis)."""
    for _ in range(6):        # (a yawed head loses less pitch than the turn's angle: repeat until it holds)
        over = L.head_tilt(sk, M, rg) - tilt_max
        if over <= 0.02:
            break
        tilt_neck(M, b, math.radians(over + 0.05))


def place(plan, t, M, b, dx, dz, lean, head):
    """place_body at frame t of a plan, with the plan's own per-frame offsets (round 6: the top clips' step-through
    brought in toward the rails, x_off, and the capture's forward lean taken back, lean_off)."""
    place_body(M, b, plan.z_off[t], dx + plan.x_off[t], dz, lean + plan.lean_off[t], head, plan.tilt_max[t],
               yaw=plan.yaw_off[t])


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
    tilt_neck(M, b, -NECK_COUNTER * lean - head)


CLAV_REACH = by_arm(0.025, "CLAV_REACH")   # m (round 7): a reaching arm's shoulder comes up to this far toward its
#                          hold, the clavicle turning about its own joint (protraction and a little elevation), so the
#                          body can stay further back from the rungs and the face clear of them


def arm_reach(x, W, S_):
    """The reach ratio a hand at W needs from the shoulder S_, with the clavicle's CLAV_REACH taken off."""
    return max(0.0, (W - S_).length - CLAV_REACH) / ARM_LEN[x]


def reach_clavicle(M, b, x, pos):
    """The clavicle turned so the shoulder comes toward pos by what the arm lacks at REACH_ARM (at most CLAV_REACH)."""
    S_ = M[B(x, "upperarm")].translation.copy()
    Ch = M[B(x, "clavicle")].translation.copy()
    need = (pos - S_).length - (REACH_ARM - 0.01) * ARM_LEN[x]
    if need <= 0.0:
        return 0.0
    move = min(CLAV_REACH, need)
    arm_ = S_ - Ch
    axis = arm_.cross(pos - S_)
    if axis.length < 1e-9 or arm_.length < 1e-6:
        return 0.0
    ang = move / arm_.length
    R = Matrix.Translation(Ch) @ Quaternion(axis.normalized(), ang).to_matrix().to_4x4() @ Matrix.Translation(-Ch)
    sk.set_world(M, b, B(x, "clavicle"), R @ M[B(x, "clavicle")])
    return move


def solve(M, b, x, limb, pos, rot, pole=None, knee_fwd=False):
    up, lo, en = (B(x, k) for k in LIMB[limb])
    if limb == "hand":
        reach_clavicle(M, b, x, pos)
        # the arm with an anatomical elbow: the forearm turns from the upper arm about the hinge only, its turn goes
        # to the twist bones (climb_lib.solve_arm); the elbow toward pole (the current elbow when none is given)
        return L.solve_arm(sk, M, b, rg, x, pos, rot, pole if pole is not None else M[lo].translation.copy(), HINGE[x])
    if limb == "foot" and knee_fwd and pole is None:
        # designed frames: the knee bends forward (the way the character faces) and a little outward
        S_ = M[up].translation
        # (straight up while the foot is behind the rungs' plane, so the knee rises between body and trellis,
        # turning smoothly to forward and up as the foot comes over the edge: no knee flip between frames)
        wf = L.smoothstep((pos.x - (sp["rung_x"] - KNEE_TURN[0])) / KNEE_TURN[1])
        pole = (S_ + pos) / 2 + (Vector((0.08, 0.0, 0.4)).lerp(Vector((0.3, 0.0, 0.3)), wf)) * (LEG / REF_LEG)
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
    return S_ + (W - S_) * 0.5 + (Quaternion(ax, phi) @ ref) * POLE_OUT


def swivel_pole(M, x, phi):
    """The elbow's pole turned phi radians about the shoulder-to-wrist line (from the current elbow)."""
    S_ = M[B(x, "upperarm")].translation
    E = M[B(x, "forearm")].translation
    W = M[B(x, "hand")].translation
    ax = (W - S_).normalized()
    return S_ + Quaternion(ax, phi) @ (E - S_)


def wrist_past(M, x):
    """Whether hand x's wrist is past one of its limits (the check's own angles)."""
    tw, ext, side = L.wrist_angles(sk, M, rg, x, HINGE[x])
    v = dict(turn=abs(tw), extension=max(0.0, ext), flexion=max(0.0, -ext), radial=max(0.0, side), ulnar=max(0.0, -side))
    return any(v[k] > WRIST_LIM[k] - 0.2 for k in v)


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
    if (E.y - M[rg.hips].translation.y) * sgn < ELBOW_RIBS:      # the elbow pinned to the ribs
        c += ((ELBOW_RIBS - (E.y - M[rg.hips].translation.y) * sgn) / ELBOW_SCALE) ** 2
    if E.z > S_.z + ELBOW_UP:                                     # the elbow up past the shoulder
        c += ((E.z - S_.z - ELBOW_UP) / ELBOW_SCALE) ** 2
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
        self.x_off = [0.0] * self.n      # (round 6) per-frame offsets under the fit's own body changes: the top
        self.lean_off = [0.0] * self.n   # clips' step-through brought in toward the rails, the actor's lean taken back
        self.yaw_off = [0.0] * self.n    # (round 7) and the actor's hips' twist taken back past YAW_MAX
        self.tilt_max = [HEAD_TILT_MAX] * self.n   # the head's tilt cap per frame (raised only to keep the face off)
        self.lean_cap = [LEAN_MAX] * self.n        # the reach's lean toward the wall at most (top clips: less)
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
        place(self, t, M, b, self.dx[t], self.dz[t], self.lean[t], self.head[t])
        return M, b


def ref_world(plan, t):
    """The placed raw pose (no body changes but the plan's own offsets): the reference the contacts' targets are
    taken from."""
    b = {k: v.copy() for k, v in plan.raw[t].items()}
    M = sk.world(b)
    # (round 6: the step-through's x_off, not its lean_off, which tips the whole body about the hips and would
    # carry the capture's feet with it)
    place_body(M, b, plan.z_off[t], plan.x_off[t], 0.0, 0.0, 0.0)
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
                if c["kind"] == "rung":          # (round 6: on the roof a stance keeps the capture's heading, the
                    #                              step-on's turn included; on a rung the boot faces the wall)
                    yaw = max(-math.radians(18), min(math.radians(18), yaw))
                fwd = Vector((math.cos(yaw), math.sin(yaw), 0.0))
                if c["kind"] == "rung":
                    y_c = (Mf @ Vector(SOLE[x]["point"])).y
                    lim = sp["rail_y"] - FOOT_Y_IN
                    y_c = max(-lim, min(lim, y_c))
                    c["tgt"] = foot_on_rung(x, c["k"], y_c, fwd)
                else:
                    c["tgt"] = foot_flat(x, Mf.translation.copy(), fwd, c["kind"] == "roof")
            else:
                if c["kind"] == "rung":
                    Ms = Mr[B(x, "palm_socket")]
                    yb = (Ms.translation + L.rot_of(Ms) @ BAR[x][0]).y
                    lim = sp["rail_y"] - HAND_Y_IN
                    sgn = 1 if x == "L" else -1
                    # mostly at the shoulder's width: the forearm then comes up square to the rung and the wrist
                    # needs little side bend; a quarter of the capture's own width keeps its asymmetry
                    yb = sgn * (0.75 * SHOULDER_Y[x] + 0.25 * abs(yb))
                    yb = max(-lim, min(lim, yb))
                    if yb * sgn < HAND_Y_MID:
                        yb = HAND_Y_MID * sgn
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
    place(plan, t, M, b, dx, dz, 0.0, 0.0)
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
    lo, hi = min(-KNEE_SEARCH[0], plan.pref_dx[t] - KNEE_SEARCH[1]), max(KNEE_SEARCH[2], plan.pref_dx[t] + KNEE_SEARCH[3])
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
    place(plan, t, M, b, dx, 0.0, 0.0, 0.0)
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


GRIPS = ("rung", "rail")       # the holds a hand closes hand_grip on (round 6: the rails too)


def rail_z(c, t=None):
    """A rail hold's height on frame t (round 7: a hold that slides with the body keeps its height per frame in
    c["slide"], from its first frame; a fixed hold, or no frame given, its tgt)."""
    zs = c.get("slide")
    if zs and t is not None:          # (from the frame the slide was planned from: a later trim moves "a", not it)
        return zs[min(max(int(t) - c.get("slide_a", c["a"]), 0), len(zs) - 1)]
    return c["tgt"][0]


def grip_target(x, c, M, delta=0.0, off=None, t=None):
    """A grip's hand bone (pos, rot) for the shoulder in M: on a rung, rolled round it from the shoulder's direction
    (delta: more roll); on a rail (round 6), the hand standing up, its long axis from the shoulder toward the rail
    (delta: turned about the rail)."""
    S_ = M[B(x, "upperarm")].translation
    if c["kind"] == "rail":
        zb = rail_z(c, t)
        p, R, _ = hand_on_rail(x, zb, rail_pose(x, zb, S_)[1] + delta, off)
        return p, R
    k, yb = c["tgt"]
    d = Vector((sp["rung_x"], yb, L.rung_z(sp, k))) - S_
    elev = math.atan2(d.z, max(1e-6, d.x)) + math.radians(12) + delta
    p, R, _ = hand_on_rung(x, k, yb, elev, off)
    return p, R


def hand_wrist_target(plan, t, x, c, M):
    """Where a held hand's wrist must be at frame t (the grip's roll from the shoulder's direction)."""
    if c["kind"] in GRIPS:
        return grip_target(x, c, M, t=t)[0]
    px, py, yaw = c["tgt"]
    return hand_on_roof(x, px, py, yaw)[0]


def can_hold(plan, t, x, c):
    """Round 7: whether hand x can hold contact c on frame t of the plan's placed body: in reach (the clavicle's
    share taken off, REACH_SLACK past REACH_ARM allowed as the rail planner allows it) and, on a rail, the forearm
    across it (the check's 45 deg plus 2). Every step that lengthens a hold asks this on each frame it adds
    (r7dev5: the hand-over rule lengthened a rail hold 64 frames past its reach, a 352 mm miss and the wrist at 395)."""
    M, _ = plan.base(t)
    S_ = M[B(x, "upperarm")].translation.copy()
    if arm_reach(x, hand_wrist_target(plan, t, x, c, M), S_) > REACH_ARM + REACH_SLACK:
        return False
    return c["kind"] != "rail" or rail_pose(x, rail_z(c, t), S_)[2] >= SU.FOREARM_MIN_DEG + 2.0


def holdable_to(plan, x, c, b0, b1):
    """The last frame in b0..b1 up to which hand x can hold c on every frame from b0 (b0 - 1 if not even b0)."""
    t = b0
    while t <= b1 and can_hold(plan, t, x, c):
        t += 1
    return t - 1


def reach_at(plan, t, dx, dz, lean):
    b = {k: v.copy() for k, v in plan.raw[t].items()}
    M = sk.world(b)
    place(plan, t, M, b, dx, dz, lean, 0.0)
    worst = 0.0
    for x, c in holding(plan, t):
        W = hand_wrist_target(plan, t, x, c, M)
        worst = max(worst, arm_reach(x, W, M[B(x, "upperarm")].translation))     # (round 7: the clavicle's share)
    return worst


RUNG_CYL = [it for it in CYL if it[0].startswith(("rung", "rail"))]    # (round 6: the face clears the rails too)


HAND_R = {"held": by_arm(0.05, "HAND_R_HELD"), "moving": by_arm(0.07, "HAND_R_MOVING")}   # m: a hand's skin round its
#                                                    grip point / round its hand bone


def face_rung_gap(plan, t, dx, dz, lean, head=0.0):
    """The face and hair's nearest distance to any rung, and to where each hand will be (a held hand: a ball of
    HAND_R round its grip point on the rung; a hand between holds: round its path's hand bone), at frame t with the
    body placed by dx, dz, lean (and the head tilted back by head). Round 5: the body goes back for the hands too
    (round 5's first fits had the face 0-5 mm from a hand holding the rung at face height)."""
    b = {k: v.copy() for k, v in plan.raw[t].items()}
    M = sk.world(b)
    place(plan, t, M, b, dx, dz, lean, head)
    P = skin.points(M, MASK_FACE)
    g = min(float((-L.Solids.depth(P, kind, prm)).min()) for _, kind, prm in RUNG_CYL)
    for x in RIG.SIDES:
        c = plan.active(x + "_hand", t)
        if c is not None and c["kind"] == "rail" and "tgt" in c:
            p, r = np.array((sp["rung_x"], L.rail_y(sp, x), rail_z(c, t))), HAND_R["held"]
        elif c is not None and c["kind"] == "rung" and "tgt" in c:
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
    place(plan, t, M, b, dx, dz, lean, head)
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
    rise = [0.0] * n
    top_ = getattr(plan, "top_info", None) is not None
    for it in range(3 if plan.designed else 2):     # (a designed path's height moves more between rounds)
        kb = [knee_bound(plan, t, dz[t]) if t not in fix else fix[t][0] for t in range(n)]
        if top_:
            # round 7 (the top clips' pike, Gemini round 6): with a foot on rung 16 and the hips over the roof's top,
            # the capture's bent knee puts the shin into rung 17 and the knee bound pushed the hips 0.19 m back
            # (r7's step-off f84-108, the step-on f33-66). The child stands up on that rung instead: the hips rise
            # by up to RISE_MAX where that straightens the leg enough to let them forward, the legs still reaching
            for t in range(n):
                if t in fix or kb[t] >= plan.pref_dx[t] - 0.03 or \
                        not any(c["kind"] == "rung" for _, c in standing(plan, t)):
                    continue
                best = (kb[t], 0.0)
                for up_ in (0.015, 0.03, RISE_MAX):
                    k2 = knee_bound(plan, t, dz[t] + up_)
                    if k2 > best[0] + 0.01 and leg_drop(plan, t, min(plan.pref_dx[t], k2 - 0.002)) >= dz[t] + up_:
                        best = (k2, up_)
                if best[1] > 0.0:
                    kb[t], rise[t] = best[0], max(rise[t], best[1])
        want = [min(plan.pref_dx[t], kb[t] - 0.002) if t not in fix else fix[t][0] for t in range(n)]
        dx = smooth_below(want, w, loop)
        dz_need = [leg_drop(plan, t, dx[t]) if t not in fix else fix[t][1] for t in range(n)]
        dzw = [min(plan.pref_dz[t] + rise[t], v) for t, v in enumerate(dz_need)]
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
        r0 = reach_at(plan, t, dx[t], dz[t], lv)
        # (round 6: a rail beside or behind the body is reached by leaning back, not toward the wall)
        stp = math.radians(2.0) if (r0 <= REACH_ARM or
                                    reach_at(plan, t, dx[t], dz[t], lv + math.radians(2.0)) <= r0) else -math.radians(2.0)
        while -LEAN_BACK_MAX < lv < plan.lean_cap[t] and reach_at(plan, t, dx[t], dz[t], lv) > REACH_ARM:
            lv += stp
        need.append(min(lv, max(plan.lean_cap[t], plan.pref_lean[t])))
    if any(v < 0 for v in need):
        lean = L.smooth_list(need, w, loop)          # (round 6: a lean back for the rails, smoothed both ways)
    else:
        lean = smooth_above(need, w, loop)
    lean = [min(max(plan.lean_cap[t], plan.pref_lean[t]), v) for t, v in enumerate(lean)]
    # where the arms still can't reach, the body comes closer as far as the knees allow (round 6: or back from the
    # wall, for a rail behind the shoulders)
    for t in range(n):
        if t in fix:
            continue
        r0 = reach_at(plan, t, dx[t], dz[t], lean[t])
        if r0 <= REACH_ARM:
            continue
        sgn_ = 1.0 if reach_at(plan, t, dx[t] + 0.005, dz[t], lean[t]) <= r0 else -1.0
        for _ in range(30):
            if reach_at(plan, t, dx[t], dz[t], lean[t]) <= REACH_ARM:
                break
            if sgn_ > 0 and dx[t] >= kb[t] - 0.003:
                break
            dx[t] = min(kb[t] - 0.003, dx[t] + 0.005) if sgn_ > 0 else dx[t] - 0.005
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
        while bk < FACE_BACK and face_rung_gap(plan, t, dx[t] - bk, dz[t], lean[t]) < FACE_CLEAR:
            bk += 0.01
        bk_need.append(bk)
        cap = FACE_BACK                            # as far back as the held hands still reach (round 5 dev4: the
        while cap > 0.0 and holding(plan, t) and \
                reach_at(plan, t, dx[t] - cap, dz[t], lean[t]) > REACH_ARM + 0.01:   # smoothing passed it)
            cap -= 0.005
        bk_cap.append(max(0.0, cap))
    bk_s = smooth_below([min(a, c) for a, c in zip(smooth_above(bk_need, w, loop), bk_cap)], w, loop)
    dx = [dx[t] if t in fix else dx[t] - bk_s[t] for t in range(n)]
    plan.face_back = bk_s
    # round 7 (r7: climb_off_top's right foot lifted 3-4 mm off rung 13 at f40-45, at full stretch): the height came
    # before the reach's and the face's moves of dx; the hips come down again where the final dx leaves a standing
    # leg short of its foothold
    # (the top clips only: r7dev9 ran it on the loops too, which lowered the descent's hips enough to put 4 frames
    # of its hand-rung study past the arms' reach and pick the offset whose 32 degree lean puts the head into rungs)
    if top_:
        dzn = [dz[t] if t in fix else min(dz[t], leg_drop(plan, t, dx[t])) for t in range(n)]
        if any(v < dz[t] - 1e-4 for t, v in enumerate(dzn)):
            dz = smooth_below(dzn, max(1, w // 2), loop)
    # what the body can't clear (a hold out of reach further back) the head's tilt back clears from the rungs
    hd = []
    for t in range(n):
        if t in fix:
            hd.append(fix[t][3])
            continue
        h = 0.0
        # (round 5: the head also tilts back toward FACE_CLEAR from the rungs where the body could not go back far
        # enough; round 7: only within its cap, the capture's own tilt plus HEAD_OVER_AIM and never past
        # HEAD_TILT_MAX: round 6's raised cap, which craned every ladder frame back 51 deg, is gone, and the body
        # gives the face its clearance)
        h_cap = math.radians(max(0.0, plan.tilt_max[t] - plan.cap_tilt[t])) if hasattr(plan, "cap_tilt") else \
            HEAD_BACK_MAX
        while h < min(HEAD_BACK_MAX, h_cap) and (head_clear(plan, t, dx[t], dz[t], lean[t], h) < CLEAR or
                                                 face_rung_gap(plan, t, dx[t], dz[t], lean[t], h) < FACE_CLEAR):
            h += math.radians(3.0)
        hd.append(h)
    head = smooth_above(hd, w, loop)
    for t in fix:
        dx[t], dz[t], lean[t], head[t] = fix[t]
    plan.dx, plan.dz, plan.lean, plan.head = dx, dz, lean, head
    plan.lean_need, plan.dz_need = need, dz_need


def enforce_holds(plan, hands_first=1):
    """The always-held rule, made true on the contacts: on every frame with no foot on the ground or the roof a
    hand holds (past its fingers' closing and before their opening), and a foot leaves the ground or the roof
    for a rung only once a hand holds (round 7, the step-on: hands_first=2, both hands on their rails before a foot
    leaves the roof). A hand takes its first hold earlier (if it can reach it then) or a foot stays down longer; a
    hand lets go of a rung later when the other hand hasn't closed yet."""
    n = plan.n
    nc, no = F(T_CLOSE) + 1, F(T_OPEN) + 1

    def held(c, t):
        a, b = held_of(plan, "L_hand", c)            # (the window depends only on the contact)
        return a <= t <= b

    def any_held(t):
        return any(held(c, t) for x in RIG.SIDES for c in plan.con[x + "_hand"])

    def n_held(t):
        return sum(1 for x in RIG.SIDES if any(held(c, t) for c in plan.con[x + "_hand"]))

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
            # (round 7: both hands only before the FIRST foot leaves the roof, the brief's step-on rule; r7 asked it of
            # the second foot too and kept that foot on the roof 33 frames while the body went down the ladder)
            other = plan.active(("R" if x == "L" else "L") + "_foot", leave)
            first_off = other is not None and other["kind"] in ("ground", "roof")
            want = hands_first if (c0["kind"] == "roof" and first_off) else 1
            if n_held(leave) >= want:
                continue
            # the first hold that comes after: taken earlier, if the hand reaches it by then (round 7: for each hand
            # still missing when both must hold first)
            cands = [(c, k) for k in ("L_hand", "R_hand") for c in plan.con[k] if c["a"] > leave - nc and c["a"] < n]
            moved = False
            for c, k in sorted(cands, key=lambda ck: ck[0]["a"]):
                if any(held(d, leave) for d in plan.con[k]):
                    continue
                a_new = max(0, leave - nc)
                if c["kind"] in GRIPS and holdable_to(plan, k[0], c, a_new, c["a"]) >= c["a"]:
                    prev = [d for d in plan.con[k] if d["b"] < c["a"]]
                    if not prev or max(d["b"] for d in prev) < a_new - 2:
                        plan.notes.append("%s %s takes rung/rail hold at %d instead of %d (%s before %s foot leaves "
                                          "the %s)" % (plan.name, k, a_new, c["a"], "both hands hold" if want > 1 else
                                                       "a hand holds", x, c0["kind"]))
                        c["a"] = a_new
                        moved = n_held(leave) >= want
                        if moved:
                            break
            if not moved:
                t = leave

                def leg_reaches(t_):
                    # (round 7: a foot stays on its stance only while its leg still reaches it from the body as
                    # placed, the hips coming down at most STAY_DROP for it: r7's step-on kept the right foot on the
                    # roof while the body went 0.5 m down the ladder, its leg stretched across the coping, the boot
                    # 54 mm off its stance; r7dev9 asked it with no drop at all and let climb_on_bottom's right foot
                    # leave the ground unheld, where r7 had kept it down with the hips 2 cm lower)
                    M_, _ = plan.base(t_)
                    Hj, A = M_[B(x, "thigh")].translation, c0["tgt"][0]
                    hor, Lr = math.hypot(Hj.x - A.x, Hj.y - A.y), REACH_LEG * LEG_LEN[x]
                    return hor < Lr and Hj.z - (A.z + math.sqrt(Lr * Lr - hor * hor)) <= STAY_DROP
                # (and at most FOOT_WAIT: r7dev11's step-on kept its first foot on the roof from f13 to f56 waiting
                # for both hands while the body went down the ladder, the head 40 mm into the roof)
                while t < min(c1["b"] - F(0.3), leave + F(FOOT_WAIT)) and n_held(t) < want and leg_reaches(t):
                    t += 1
                plan.notes.append("%s %s foot stays on the %s till %d (was %d): %s" % (
                    plan.name, x, c0["kind"], t - 1, c0["b"], "no hand held" if n_held(t) < want or t >= c1["b"] - F(0.3)
                    else "a hand holds"))
                if n_held(t) < want:
                    plan.notes.append("%s %s foot leaves the %s at f%d with %d hand(s) holding (%d wanted): its leg no "
                                      "longer reaches the stance" % (plan.name, x, c0["kind"], t, n_held(t), want))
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
                    if c["kind"] in GRIPS and holdable_to(plan, k[0], c, c["b"] + 1, nb) < nb:
                        continue         # (round 7: never lengthened past its reach or with the forearm along a rail)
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
                return arm_reach(x, W, M[B(x, "upperarm")].translation) > REACH_ARM + 0.03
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
    if c["kind"] in GRIPS:
        return grip_target(x, c, M, t=t)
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
    flat = ("roof", "ground")
    if limb == "foot" and ca["kind"] in flat and cb["kind"] in flat:
        # round 6: a step on the roof (the step-on's turn, the step-off's last step): straight there, lifted a little
        e = ease(u, 0.05, 0.95)
        p = pA.lerp(pB, e) + Vector((0.0, 0.0, FLAT_LIFT * math.sin(math.pi * min(1.0, max(0.0, u)))))
        return p, RA.slerp(RB, e)
    if limb == "hand" and ca["kind"] == "rail" and cb["kind"] == "rail":
        # round 6: a hand to its next hold on the same rail: off the rail inward (toward the middle) and a little
        # back, along it, and on again
        e = ease(u, 0.1, 0.9)
        s = math.sin(math.pi * min(1.0, max(0.0, u)))
        inward = -RAIL_IN * s * (1.0 if x == "L" else -1.0)
        lo_z, hi_z = min(pA.z, pB.z) - 0.05, max(pA.z, pB.z) + 0.05
        past = any(lo_z <= L.rung_z(sp, k) <= hi_z for k in range(1, sp["rungs"] + 1))
        back = BACK_HAND if past else RAIL_BACK   # (past a rung's end: behind the rungs' plane, as between rungs)
        p = pA.lerp(pB, e) + Vector((-back * s, inward, RAIL_UP * s * (1.0 if pB.z >= pA.z else -1.0)))
        return p, RA.slerp(RB, e)
    if limb == "hand" and {ca["kind"], cb["kind"]} == {"rung", "rail"}:
        # round 8 (the brief's section 2): a hand between its rail and a rung takes the short way at its own side,
        # never across the face: out along the rung to the rail's side first, then up the rail (or down the rail first,
        # then in along the rung), a little behind the rungs' plane to clear the bars
        # (r8dev7: easing off the bar with the path's sine dragged the fingers 12 mm through the rail and the rung:
        # the hand backs off its bar within the first quarter of the move and onto the next only in the last)
        e = ease(u, 0.1, 0.9)
        off = ease(u, 0.0, 0.25) * (1.0 - ease(u, 0.75, 1.0))
        to_rail = cb["kind"] == "rail"
        ey = ease(u, 0.2, 0.6) if to_rail else ease(u, 0.4, 0.8)
        ez = ease(u, 0.3, 0.8) if to_rail else ease(u, 0.2, 0.7)
        p = Vector((pA.x + (pB.x - pA.x) * e - OFF_BAR * off, pA.y + (pB.y - pA.y) * ey, pA.z + (pB.z - pA.z) * ez))
        return p, RA.slerp(RB, e)
    roof_b = cb["kind"] == "roof" or ca["kind"] == "roof"
    long_rise = limb == "foot" and (roof_b or abs(pB.z - pA.z) > 2.5 * s_)   # (a loop's step is 2 rungs)
    back = (BACK_FOOT + LONG_BACK if long_rise else BACK_FOOT) if limb == "foot" else BACK_HAND
    if limb == "foot" and ca["kind"] == "roof" and cb["kind"] == "rung":
        back = BACK_FOOT
    lift_ = LIFT if limb == "foot" else LIFT_HAND          # (round 8: each limb's own)
    x_back = min(pA.x, pB.x) - back
    if limb == "foot" and cb["kind"] == "roof":
        x_back = min(pA.x - back, pB.x)
    if limb == "foot" and ca["kind"] in ("ground",) and cb["kind"] == "rung":
        x_back = pB.x - back
    xa = pA.x + (x_back - pA.x) * ease(u, 0.0, 0.32)
    xx = xa + (pB.x - x_back) * ease(u, 0.62, 0.97)
    up = pB.z >= pA.z
    lift = (ROOF_LIFT if limb == "foot" else ROOF_LIFT_HAND) if roof_b else lift_   # (over the coping, by more)
    z_top = max(pA.z, pB.z) + lift
    if up:
        r0 = 0.28 if long_rise else 0.08          # a long step up moves back off its rung before it rises
        zz = pA.z + (z_top - pA.z) * ease(u, r0, 0.72) + (pB.z - z_top) * ease(u, 0.72, 1.0)
    else:
        z_mid = pA.z + (lift if roof_b else lift_ * 0.6)
        zz = pA.z + (z_mid - pA.z) * ease(u, 0.0, 0.22) + (pB.z + lift_ - z_mid) * ease(u, 0.22, 0.8) + \
            (-lift_) * ease(u, 0.8, 1.0)
    if roof_b and limb == "hand":
        zz = max(zz, min(pA.z, pB.z) + (0.0 if u < 0.15 or u > 0.85 else HAND_OVER_ROOF[2]))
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
    lb = (not plan.loop) and bool(c.get("keep_b") or c["b"] >= per) and not c.get("open_end")
    return a, b, la, lb


def held_of(pl, key, d):
    """The frames a contact bears weight and must pass its measure (climb_check.py's R2), in this clip's frames: a
    hand on a rung once its fingers have closed and until they start to open (the whole hold through a loop's seam
    counted as one; no easing where it runs on into a neighbouring clip); every other support over its whole
    contact. An empty window (b < a) is not a support: the export drops it (round 5)."""
    a, b = max(0, d["a"]), min(pl.n - 1, d["b"])
    if key.endswith("_hand") and d["kind"] in GRIPS:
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
    kinds = GRIPS if kind in GRIPS else (kind,)         # (round 6: a rail grip closes hand_grip as a rung does)
    for c in plan.con[x + "_hand"]:
        if c["kind"] not in kinds:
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
            return Vector((-BACK_HAND * math.sin(math.pi * w), s * APPROACH_OUT * math.sin(math.pi * w), 0.0))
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
        if c is not None and c["kind"] in GRIPS:
            def grip_candidates(phis, elevs):
                out = []
                for phi in phis:
                    for elev in elevs:
                        b2 = {kk: v.copy() for kk, v in b.items()}
                        M2 = {kk: v.copy() for kk, v in M.items()}
                        pos, rot = grip_target(x, c, M, elev, off, t=t)
                        ratio, miss = solve(M2, b2, x, "hand", pos, rot, elbow_pole(M2, x, pos, phi))
                        cost, ang = wrist_cost(M2, x)
                        cost += 200.0 * miss + 0.05 * abs(phi) + 0.1 * abs(elev)
                        out.append((cost, phi, elev, ratio, miss, ang, M2))
                return out

            def grip_ok(M2):
                bar_ax = Vector((0.0, 0.0, 1.0)) if c["kind"] == "rail" else Vector((0.0, 1.0, 0.0))
                return not wrist_past(M2, x) and SU.forearm_angle(M2, rg, x, bar_ax) >= SU.FOREARM_MIN_DEG + 0.2

            # Keep the old search and its rhythm wherever it already gives a legal grip. Only a frame with no legal
            # candidate gets the wider roll and full elbow-swivel search; validity is a constraint, not just a cost.
            cands = grip_candidates((-1.4, -1.05, -0.7, -0.35, 0.0, 0.35, 0.7, 1.05, 1.4),
                                    (-0.6, -0.3, 0.0, 0.3, 0.6))
            legal = [cand for cand in cands if grip_ok(cand[-1])]
            rescued = not legal
            if rescued:
                cands = grip_candidates((-3.1, -2.3, -1.55, -0.8, 0.0, 0.8, 1.55, 2.3, 3.1),
                                        (-1.2, -0.9, -0.6, -0.3, 0.0, 0.3, 0.6, 0.9, 1.2))
                legal = [cand for cand in cands if grip_ok(cand[-1])]
            cands = legal or cands
            # round 5: the arm's own skin kept off the rungs (climb_on_bottom's left forearm went 6.5 mm into rung 4
            # with round 4's hinge elbow): the few most natural wrists, the one whose arm is clearest wins
            cands.sort(key=lambda c_: c_[0])
            best = None
            for cost, phi, elev, ratio, miss, ang, M2 in cands[:6]:
                ac = cyl_clear(skin.points(M2, MASK_ARM[x]))[0]
                cost += 60.0 * (max(0.0, CLEAR - ac) / 0.001) ** 2
                if chain.get(plan.name, {}).get("kind") in ("start_bottom", "end_bottom"):
                    fg = face_gap(skin.points(M2), x)
                    cost += 100.0 * (max(0.0, FACE_CLEAR - fg) / 0.01) ** 2
                if best is None or cost < best[0]:
                    best = (cost, phi, elev, ratio, miss, ang)
            _, phi, elev, ratio, miss, ang = best
            if rescued:
                rescues = getattr(plan, "wrist_rescues", {})
                rescues["%s f%d" % (x, t)] = dict(phi=round(phi, 3), roll=round(elev, 3),
                                                  wrist=[round(v, 2) for v in ang], legal=grip_ok(cands[0][-1]))
                plan.wrist_rescues = rescues
            plan.wrist_pick.setdefault(x, {})[t] = (phi, elev)
            phi0, elev0 = phi, elev
            phi, elev = plan.wrist_smooth.get(x, {}).get(t, (phi, elev))
            keep_b, keep_M = ({kk: v.copy() for kk, v in b.items()}, {kk: v.copy() for kk, v in M.items()}) \
                if (phi, elev) != (phi0, elev0) else (None, None)
            pos, rot = grip_target(x, c, M, elev, off, t=t)
            ratio, miss = solve(M, b, x, "hand", pos, rot, elbow_pole(M, x, pos, phi))
            if keep_b is not None and not grip_ok(M):
                # A smoothed pick must obey the same wrist and forearm constraints as the frame's own pick.
                b.clear()
                b.update(keep_b)
                M.clear()
                M.update(keep_M)
                pos, rot = grip_target(x, c, M, elev0, off, t=t)
                ratio, miss = solve(M, b, x, "hand", pos, rot, elbow_pole(M, x, pos, phi0))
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
                if c is None and pos.x > sp["roof_edge_x"] - HAND_OVER_ROOF[0] and \
                        pos.z < sp["roof_z"] + HAND_OVER_ROOF[1]:
                    pos = Vector((pos.x, pos.y, sp["roof_z"] + HAND_OVER_ROOF[1]))   # a free hand never dips into the roof
                if c is None:
                    # a travelling hand rides at the wrist's neutral (no turn, no bend from the rest pose, against
                    # the forearm the elbow's hinge carries) and turns into its hold's rotation only near it
                    ratio, miss = solve(M, b, x, "hand", pos, None, elbow_pole(M, x, pos, 0.0))
                    R_n = (L.rot_of(M[B(x, "forearm")]) @ REL_FH[x]).normalized()
                    w_end = near_hold(plan, key, t, F(0.25))
                    R_ = R_n.slerp(tgt[1], w_end)
                    sk.set_world(M, b, B(x, "hand"), sk.compose(M[B(x, "hand")].translation.copy(), R_))
                    if wrist_past(M, x):
                        # Every free-hand frame must stay inside the wrist limits, including after w_end reaches 0.
                        lo_, hi_ = 0.0, w_end
                        for _ in range(6):
                            mid = 0.5 * (lo_ + hi_)
                            sk.set_world(M, b, B(x, "hand"), sk.compose(M[B(x, "hand")].translation.copy(),
                                                                        R_n.slerp(tgt[1], mid)))
                            lo_, hi_ = (lo_, mid) if wrist_past(M, x) else (mid, hi_)
                        sk.set_world(M, b, B(x, "hand"), sk.compose(M[B(x, "hand")].translation.copy(),
                                                                    R_n.slerp(tgt[1], lo_)))
                else:
                    ratio, miss = solve(M, b, x, "hand", pos, tgt[1], plan.roof_pole(M, x, pos) if hasattr(plan, "roof_pole")
                                        else elbow_pole(M, x, pos, 0.0))
                info[key] = dict(ratio=ratio, miss=miss)
            if c is None and wrist_past(M, x):
                # Beyond the approach window the capture's own free hand needs the same wrist guard. Turn the palm
                # about its own normal, in the hand's frame, by the smallest legal amount; its path is unchanged.
                hand = B(x, "hand")
                R0 = L.rot_of(M[hand])
                axis = (REL_SOCK[x].inverted() @ Vector((0.0, 0.0, 1.0))).normalized()
                for deg in (1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50):
                    choices = []
                    for sign in (-1.0, 1.0):
                        b2 = {kk: v.copy() for kk, v in b.items()}
                        M2 = {kk: v.copy() for kk, v in M.items()}
                        R2 = R0 @ Quaternion(axis, math.radians(sign * deg))
                        sk.set_world(M2, b2, hand, sk.compose(M2[hand].translation.copy(), R2))
                        if not wrist_past(M2, x):
                            choices.append((wrist_cost(M2, x)[0], R2))
                    if choices:
                        R2 = min(choices, key=lambda v: v[0])[1]
                        sk.set_world(M, b, hand, sk.compose(M[hand].translation.copy(), R2))
                        info[key] = dict(ratio=1.0, miss=0.0)
                        break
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
            if c["kind"] not in GRIPS or (c.get("keep_a") and c["a"] == 0 and plan.loop):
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


WRIST_Y_STEP = by_arm(0.01, "WRIST_Y_STEP")   # a fixed grip-place search, toward the middle only when the wrists need it


def grip_group_legal(plan, x, tests):
    """Whether one fixed along-rung place gives a legal wrist, forearm and reach on every held frame in a hold."""
    for c, frames in tests:
        for t in frames:
            M, b = plan.base(t)
            legal = False
            for phi in (-1.4, -1.05, -0.7, -0.35, 0.0, 0.35, 0.7, 1.05, 1.4):
                for elev in (-0.6, -0.3, 0.0, 0.3, 0.6):
                    b2 = {kk: v.copy() for kk, v in b.items()}
                    M2 = {kk: v.copy() for kk, v in M.items()}
                    pos, rot = grip_target(x, c, M, elev, t=t)
                    ratio, miss = solve(M2, b2, x, "hand", pos, rot, elbow_pole(M2, x, pos, phi))
                    if miss <= 0.001 and not wrist_past(M2, x) and \
                            SU.forearm_angle(M2, rg, x, Vector((0.0, 1.0, 0.0))) >= SU.FOREARM_MIN_DEG + 0.2:
                        legal = True
                        break
                if legal:
                    break
            if not legal:
                return False
    return True


def tune_rung_targets(plan):
    """Move only a hold whose ordinary placement cannot keep its wrist legal, by the smallest fixed amount toward the
    middle that makes every held frame legal. A loop's two pieces through its seam move as one; holds linked to an
    already solved loop keep that loop's target, so this cannot introduce a join correction."""
    plan.wrist_target_moves = []
    for x in RIG.SIDES:
        key = x + "_hand"
        groups, seen = [], set()
        for c in plan.con[key]:
            if c["kind"] != "rung" or id(c) in seen:
                continue
            group = [c] + [d for d in (c.get("seam_of"), c.get("seam_from")) if d is not None]
            seen.update(id(d) for d in group)
            groups.append(group)
        for group in groups:
            linked = plan.loop or any(c["a"] <= 0 or c["b"] >= plan.n - 1 for c in group)
            tests = []
            for c in group:
                a, b = held_of(plan, key, c)
                frames = list(range(max(0, a), min(plan.n - 1, b) + 1))
                if frames:
                    tests.append((c, frames))
            if not tests:
                continue
            y0 = group[0]["tgt"][1]
            if grip_group_legal(plan, x, tests):
                for c in group:
                    c["wrist_locked"] = linked
                continue
            if linked and not plan.loop:
                for c in group:
                    c["wrist_locked"] = True
                continue
            found = None
            sgn = 1.0 if x == "L" else -1.0
            for n in range(1, 7):
                y1 = y0 - sgn * n * WRIST_Y_STEP
                for c in group:
                    c["tgt"] = (c["tgt"][0], y1)
                if grip_group_legal(plan, x, tests):
                    found = y1
                    break
            if found is None:
                for c in group:
                    c["tgt"] = (c["tgt"][0], y0)
                plan.wrist_target_moves.append(dict(hand=x, rung=group[0]["k"], before_m=round(y0, 5),
                                                    after_m=round(y0, 5), legal=False))
            else:
                for c in group:
                    c["wrist_locked"] = linked
                plan.wrist_target_moves.append(dict(hand=x, rung=group[0]["k"], before_m=round(y0, 5),
                                                    after_m=round(found, 5), inward_mm=round(1000 * abs(found - y0), 2),
                                                    legal=True))
    for row in plan.wrist_target_moves:
        log(plan.name, "fixed wrist placement", row)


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
    push = FACE_CLEAR - g + 0.004
    # round 6: never out into the rail on that side (r6dev2: a hand pushed off the face went 14 mm into rail.L)
    room = (sp["rail_y"] - sp["rail_r"] - CLEAR_HAND - 0.002) - float((P[MASK_HAND[x]][:, 1] * s).max())
    push = max(0.0, min(push, room))
    if push <= 0.0:
        return None
    return Vector((0.0, s * push, 0.0)), -g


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
    if (plan.loop or chain.get(plan.name, {}).get("kind") in ("start_bottom", "end_bottom")) and \
            not getattr(plan, "wrist_targets_tuned", False):
        tune_rung_targets(plan)
        plan.wrist_targets_tuned = True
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
        for it in range(PUSH_PASSES):
            M, b, info = solve_frame(plan, t, push)
            wst, P = check_frame(M, places)
            if it == PUSH_PASSES - 1:
                break
            add = hand_pushes(plan, M, P, t, places)      # (the trellis, the roof, and the face: round 5)
            if not add:
                break
            for x, (v, dep) in add.items():
                held = plan.active(x + "_hand", t)
                # a held hand is never pushed off its hold (its placement is the grip bar on the rung's axis, or
                # the palm on the roof by the press plane): only hands closing, opening or travelling move aside
                if held is not None and \
                        finger_weight(plan, x, t, held["kind"] if held["kind"] in GRIPS else "roof") >= 0.999:
                    continue
                push[x] = (push.get(x) or Vector()) + v
            if not push:
                break
        pushes[t] = {x: C.r(v, 4) for x, v in push.items()}
        out.append(b)
        infos.append(info)
        worst_all.append(wst)
    # round 6: no frame is replaced by its neighbours' blend (round 5 did that on seven frames); a frame still
    # deeper than DEEP_NOTE is logged with the body part, the solid and its pushes, so the cause can be found
    for t in range(plan.n):
        d, nm_, i_ = worst_all[t][:3]
        if d > DEEP_NOTE:
            plan.notes.append("%s f%d: %.2f mm of %s into %s (pushes %s)" % (
                plan.name, t, 1000 * d, rg.part_of(skin.main[i_]) if i_ >= 0 else "?", nm_, pushes.get(t)))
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
            if c["kind"] not in GRIPS:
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


log("lengths from the body (round 8: name, the Skywright's m, share, of, this character's m)", LENGTHS)
report = dict(character=CH["name"], rig=rg.name, fps=FPS, scale=SCALE, vertical_scale=ZF, trellis=sp,
              placement=OFF, repeats=REPEATS, clips={}, notes=[], lengths=LENGTHS, retarget=RETARGET, constants=dict(
                  CLEAR_m=CLEAR, REACH_ARM=REACH_ARM, REACH_LEG=REACH_LEG, LEAN_MAX_deg=math.degrees(LEAN_MAX),
                  STANCE_PITCH_deg=math.degrees(STANCE_PITCH), BALL_AHEAD_m=BALL_AHEAD, T_CLOSE_s=T_CLOSE,
                  T_OPEN_s=T_OPEN, T_JOIN_s=T_JOIN))


CAP_TILT = {}


def capture_tilt(name):
    """The capture's own head tilt against its chest on each frame of a clip (round 7), on the retargeted capture
    before the fit changes anything (L.head_tilt, as the check reads it)."""
    if name not in CAP_TILT:
        CAP_TILT[name] = [L.head_tilt(sk, sk.world(b), rg) for b in RAW[name]]
    return CAP_TILT[name]


def capture_plan(name, hand_delta):
    c = chain[name]
    off = OFF[name]
    con = src_contacts(name, hand_delta)
    for lst in con.values():
        for d in lst:
            if d["kind"] == "rung":
                d["k"] += off
    loop = c["kind"] == "loop"
    pl = Plan(name, RAW[name], [off * s_] * len(RAW[name]), con, loop, rise.get(c["family"], 0) if loop else 0,
              c["family"])
    # round 7: the head stays near the capture's own: on each frame at most HEAD_OVER_AIM further back than the
    # capture's head and never past HEAD_TILT_MAX (a capture past it is brought to it); the cap is never raised
    pl.cap_tilt = list(capture_tilt(name))
    pl.tilt_max = [min(HEAD_TILT_MAX - 0.5, v + HEAD_OVER_AIM) for v in pl.cap_tilt]   # (0.5 deg under the line)
    pl.src_t = [t / FPS for t in range(pl.n)]          # each frame's time in the capture (round 7: for the check)
    return pl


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
    # round 7 (the brief's section 5): the offset is chosen with the face too: among the offsets with at most two
    # frames out of reach, the one whose body leans least toward the rungs (the lean brings the head and face into
    # them: r7dev2's -2 for the descent leaned 25-38 degrees and put the head 14 mm into rungs), then the fewest frames
    # out of reach
    ok = [d for d in res if res[d]["frames_out_of_reach"] <= 2]
    pick = min(ok, key=lambda d: (res[d]["lean_mean_deg"], res[d]["frames_out_of_reach"], -d)) if ok else \
        min(res, key=lambda d: res[d]["frames_out_of_reach"])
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
    mv, bone = max(((M_old[bn].translation - M_new[bn].translation).length, bn) for bn in NAMES if bn != rg.root)
    correction.last_bone = bone          # (round 7: the bone that moved most, for the join's report)
    return mv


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
            if c["kind"] in GRIPS:
                Rs = L.rot_of(M[B(x, "palm_socket")])
                bc, bd = BAR[x]
                if c["kind"] == "rail":                 # (round 6: the bar up the rail, the hand's turn kept)
                    want = Vector((0.0, 0.0, 1.0))
                    Bp = Vector((sp["rung_x"], L.rail_y(sp, x), rail_z(c, t)))
                else:
                    k, yb = c["tgt"]
                    want = Vector((0.0, 1.0, 0.0)) if x == "R" else Vector((0.0, -1.0, 0.0))
                    Bp = Vector((sp["rung_x"], yb, L.rung_z(sp, k)))
                Rs2 = ((Rs @ bd).normalized().rotation_difference(want) @ Rs).normalized()
                p_s = Bp - Rs2 @ bc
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


NOD_MAX = 15.0           # deg (round 8, the brief's section 6.2): climbing down, the head nods forward toward the feet
#                          by the largest nod up to this (Gemini: 10-15) that keeps ...
NOD_FACE = 0.022         # m: ... the face and hair this far from every hand, rung and rail (the check fails under 2 cm)
NOD = {}


def nod_fits(pl, frames, weights, nod):
    """Each frame's face distance (m) to its nearest hand, rung or rail with the head nodded nod*weight deg forward,
    and whether every frame keeps the head within 19 deg of the capture's own (the check's 20)."""
    near, head_ok = [], True
    for t, w in zip(frames, weights):
        b = {k: v.copy() for k, v in pl.final[t].items()}
        M = sk.world(b)
        tilt_neck(M, b, math.radians(nod * w))
        fc = SU.face_clearance(BODY, sp, skin.points(M), (0.0,))
        near.append(min([fc["rung"][0], fc["rail"][0]] + [v[0] for v in fc["hand"].values()]))
        cap = pl.cap_tilt[t] if getattr(pl, "cap_tilt", None) and t < len(pl.cap_tilt) else None
        if w and cap is not None and abs(L.head_tilt(sk, M, rg) - min(cap, HEAD_TILT_MAX)) > 19.0:
            head_ok = False
    return near, head_ok


def nod_down(pl, frames, weights, most=NOD_MAX):
    """Round 8 (the brief's section 6.2): the largest nod up to `most` (whole degrees, by bisection) that keeps the face
    NOD_FACE from the hands, rungs and rails (or, on a frame already nearer without it, no nearer) and the head within
    the capture's line on every frame given, each frame nodded by its weight; applied to the frames' solved poses.
    Returns (the nod, the face's nearest distance in mm with it and with none)."""
    lo, hi = 0, int(most)
    f0 = nod_fits(pl, frames, weights, 0.0)[0]
    while lo < hi:
        mid = (lo + hi + 1) // 2
        near, ok = nod_fits(pl, frames, weights, float(mid))
        fits = ok and all(d >= NOD_FACE or d >= d0 - 0.0005 for d, d0 in zip(near, f0))
        lo, hi = (mid, hi) if fits else (lo, mid - 1)
    for t, w in zip(frames, weights):
        if lo * w:
            b = {k: v.copy() for k, v in pl.final[t].items()}
            tilt_neck(sk.world(b), b, math.radians(lo * w))
            pl.final[t] = b
    return lo, round(1000 * min(nod_fits(pl, frames, [0.0] * len(frames), 0.0)[0]), 1), round(1000 * min(f0), 1)


def bottom_nod(pl):
    """The start of climb_off_bottom looks down toward the feet as climb_down does (round 8, the brief's section 6.2):
    climb_down's nod at its first frame, easing out over its first 0.4 s, at most what its own frames allow."""
    if chain[pl.name]["kind"] != "end_bottom" or not NOD.get("down"):
        return
    J = min(pl.n, F(0.4))
    nod, with_, without = nod_down(pl, list(range(J)), [L.smoother(1.0 - t / float(J)) for t in range(J)],
                                   most=NOD["down"])
    pl.nod = dict(deg=nod, of=NOD["down"], frames=J, face_mm=with_, face_mm_without=without)
    log(pl.name, "starts with the head nodded", nod, "deg of climb_down's", NOD["down"], "easing out over", J, "frames")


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
    for _ in range(2):
        v = verify_plan(pl, places)
        extended = []
        for t in v["R1"]:
            for x in RIG.SIDES:
                for c in pl.con[x + "_hand"]:
                    a, b = held_of(pl, x + "_hand", c)
                    if b == t - 1 and can_hold(pl, t, x, c):
                        c["b"] += 1
                        extended.append("%s f%d" % (x, t))
        if not extended:
            break
        pl.notes.append("%s: a hand holds one frame longer across the measured support gap at %s" % (
            pl.name, ", ".join(extended)))
        log(pl.name, "extends a hold across one-frame support gaps", extended)
        solve_plan(pl, places)
    close_loop(pl)
    pl.places = places
    if fam == "down":
        # (one nod for the whole cycle, so the loop's seam stays as it is)
        nod, with_, without = nod_down(pl, list(range(pl.n)), [1.0] * pl.n)
        NOD["down"] = nod
        pl.notes.append("%s: the head nods %d deg forward toward the feet on every frame (the face's nearest hand, rung "
                        "or rail %.1f mm without it)" % (pl.name, nod, without))
        log("climb_down nod", nod, "deg; the face's nearest without it", without, "mm")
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


def save_prejoin(pl, lp, jt, step):
    """Round 8 (the brief's section 1.6): the clip's frames as solved, before the join's ramp touches them (the ramp's
    correction and the re-pinning after it), kept so climb_check.py can measure the join's correction on the mesh:
    every frame the ramp touches (the join frame and T_JOIN frames from it) and the first frame past them, which the
    ramp leaves alone (the check's test that the saved frames give the exported pose)."""
    ramp = [jt + step * i for i in range(F(T_JOIN) + 1) if 0 <= jt + step * i < pl.n]
    beyond = jt + step * (F(T_JOIN) + 1)
    beyond = beyond if 0 <= beyond < pl.n else None
    keep = ramp + ([beyond] if beyond is not None else [])
    pl.prejoin = dict(loop=lp.name, at="end" if step < 0 else "start", frame=jt, step=step, ramp=sorted(ramp),
                      beyond=beyond, bases={t: {k: v.copy() for k, v in pl.final[t].items()} for t in keep})


def prejoin_json(pj):
    """A saved pre-join record as JSON: each bone's local location, rotation (w, x, y, z) and scale per frame."""
    out = {k: v for k, v in pj.items() if k != "bases"}
    out["bases"] = {}
    for t, bb in pj["bases"].items():
        row = {}
        for bn, Mx in bb.items():
            l_, q_, s_v = Mx.decompose()
            row[bn] = [round(v, 7) for v in (l_.x, l_.y, l_.z, q_.w, q_.x, q_.y, q_.z, s_v.x, s_v.y, s_v.z)]
        out["bases"][str(t)] = row
    return out


def transition_plan(name, fam, lp, p_join=0, top=False):
    """A transition fitted together with its loop (round 6: the bottom clips and, from the capture again, the top
    clips): the loop's contacts beyond the join (one cycle) with their targets, the loop's body held at the join
    frame, the raw pose eased into the loop's there. p_join: how many rungs above its authored place the loop meets
    the clip (the top clips meet it at its highest place); top: the step-off or step-on, with the hands on the rails
    (top_offsets, plan_rails)."""
    pl = capture_plan(name, HAND_DELTA[fam])
    per = lp.n - 1
    if chain[name]["kind"].startswith("start"):
        ext, jt, lt, step = shift_contacts(lp.con, pl.n - 1, p_join, True), pl.n - 1, 0, -1
    else:
        ext, jt, lt, step = shift_contacts(lp.con, -per, p_join, True), 0, per, 1
    if top:
        # the capture's palms on the landing are not used: the hands hold the rails instead (plan_rails)
        for key in ("L_hand", "R_hand"):
            pl.con[key] = [c for c in pl.con[key] if c["kind"] != "roof"]
    for key in pl.con:
        pl.con[key] += ext[key]
    merge_contacts(pl.con)
    if step > 0 and not top:
        # round 5: a hold running on from the loop's last frame keeps the loop's own timing there: the loop's
        # next cycle lets go of it (its start piece, through the seam), so its fingers are already opening at the
        # join; the clip lets go at the same frame instead of claiming the hold for longer (round 5's first fit:
        # climb_off_bottom's right hand claimed rung 6 with its fingers open, 13-16 mm off its seat)
        for key in ("L_hand", "R_hand"):
            nxt = next((d for d in lp.con[key] if d["a"] == 0 and d.get("seam_from") is not None), None)
            for c in pl.con[key]:
                # (the start piece's rung is one cycle on: the rise back gives this clip's rung)
                if nxt is not None and c["kind"] == "rung" and c["a"] < 0 <= c["b"] and \
                        c.get("k") == nxt.get("k") + lp.rise + p_join:
                    c["b"] = min(c["b"], nxt["b"])
    if step < 0:
        # round 7 (the step-on's end grip): a start clip's last frame is its loop's first; where the loop's hand is
        # already letting go there (its hold through the seam ends on that frame, the fingers opening), the clip's
        # hold that runs to its last frame lets go on the same timing instead of staying closed and linked (r7: the
        # join opened the step-on's right fingers itself, moving the thumb 25.9 mm and the fingers 9.3 mm into rung 16)
        for key in ("L_hand", "R_hand"):
            if finger_weight(lp, key[0], 0, "rung") >= 0.5:
                continue
            for c in pl.con[key]:
                if c["kind"] in GRIPS and c["b"] >= pl.n - 1 and c["a"] < pl.n - 1 - F(T_CLOSE) - F(T_OPEN):
                    c["b"], c["open_end"] = pl.n - 1, True
                    c.pop("keep_b", None)
                    pl.notes.append("%s %s lets go of its %s at the clip's end, as the loop's hand does on its first "
                                    "frame" % (name, key, c["kind"]))
    # the loop's own frame at the join, at the place it meets this clip: raw (its height before the clip's own
    # placement and vertical scale) and final
    dzr = (OFF[lp.name] + p_join - OFF[name]) * s_ / ZF
    raw_t = shifted_bases(lp.raw[lt], dzr) if dzr else lp.raw[lt]
    fin_t = shifted_bases(lp.final[lt], p_join * s_) if p_join else {k: v.copy() for k, v in lp.final[lt].items()}
    mv = raw_join(pl, jt, raw_t, F(T_JOIN), step)
    raw_bone = getattr(correction, "last_bone", None)
    if top:
        top_offsets(pl, step > 0, jt)
        merge_shuffles(pl)
    if chain[name]["kind"] == "end_bottom":
        bottom_step_down(pl)
        # round 7 (Gemini round 6 F13): once both feet stand and the last hand lets go, the arms come down to the
        # sides and the body stands up to the capture's own lean within about half a second: the clip is lengthened
        # (the capture's last pose held) when it ends before that
        rel = max([c["b"] for x in RIG.SIDES for c in pl.con[x + "_hand"] if c["b"] >= 0] or [0])
        need = rel + F(T_APPROACH) + F(0.2)
        if need > pl.n - 1:
            resize_plan(pl, need + 1, "%s lengthened by %d frames (the capture's last pose held) so the arms come "
                                      "down and the body stands up after the last hand lets go at f%d" % (
                                          name, need + 1 - pl.n, rel))
    contact_targets(pl)
    pl.fixed = {jt: body_at(lp, lt)}
    body_solve(pl)
    if top:
        # round 7 (the brief's section 4): plan the holds, solve the body, plan again on the solved body, until the
        # holds stop changing (at most RAIL_PASSES); the reach in the report is the final body's
        con0 = {k: [dict(c) for c in v] for k, v in pl.con.items()}
        sig_prev = None
        for it in range(RAIL_PASSES):
            pl.con = {k: [dict(c) for c in v] for k, v in con0.items()}
            plan_rails(pl, step > 0, lp)
            if not any(h["bar"] == "rail" for h in pl.rail_holds["holds"]):
                pl.con = {k: [dict(c) for c in v] for k, v in con0.items()}
                plan_rails(pl, step > 0, lp, relax=True)
                pl.rail_holds["relaxed"] = "fold limit 0.3 (%s): no rail hold within the loops' fold" % (
                    pl.rail_holds["reach_limits"])
            body_solve(pl)
            sig = tuple(sorted((h["hand"], h["frames"][0], h["frames"][1], h["height_above_roof_m"])
                               for h in pl.rail_holds["holds"]))
            pl.rail_holds["passes"] = it + 1
            if sig == sig_prev:
                break
            sig_prev = sig
        if step > 0:
            top_end(pl)
            body_solve(pl)
    trim_unreachable(pl)
    enforce_holds(pl, hands_first=2 if chain[name]["kind"] == "start_top" else 1)
    body_solve(pl)
    bc = body_join(pl, jt, step)
    solve_plan(pl)
    bottom_nod(pl)
    if getattr(pl, "nod", None) and NOD["down"] - pl.nod["deg"] > 3:
        ex_ = NOD["down"] - pl.nod["deg"] - 3
        for t in range(lp.n):
            b_ = {k: v.copy() for k, v in lp.final[t].items()}
            tilt_neck(sk.world(b_), b_, -math.radians(ex_))
            lp.final[t] = b_
        lp.notes.append("%s: its nod brought down from %d to %d deg so %s can follow it" % (
            lp.name, NOD["down"], NOD["down"] - ex_, name))
        log(lp.name, "nod brought down from", NOD["down"], "to", NOD["down"] - ex_, "deg for", name)
        NOD["down"] -= ex_
        fin_t = shifted_bases(lp.final[lt], p_join * s_) if p_join else {k: v.copy() for k, v in lp.final[lt].items()}
    save_prejoin(pl, lp, jt, step)
    fm = correction(pl.final, jt, fin_t, F(T_JOIN), step)
    final_bone = getattr(correction, "last_bone", None)
    pl.final[jt] = fin_t
    repin(pl, [jt + step * i for i in range(1, F(T_JOIN) + 1)])
    pl.join_corr["join"] = dict(loop=lp.name, at=("end" if step < 0 else "start"), raw_move_mm=round(1000 * mv, 2),
                                raw_bone=raw_bone, body={k: round(v, 4) for k, v in bc.items()},
                                final_move_mm=round(1000 * fm, 2), final_bone=final_bone,
                                frames=F(T_JOIN), loop_place_rungs=p_join)

    def finish():
        # (the repair pass's re-solve: every frame, then the join with the loop as above)
        if chain[name]["kind"] == "end_bottom":
            pl.wrist_targets_tuned = False
        solve_plan(pl)
        bottom_nod(pl)
        save_prejoin(pl, lp, jt, step)
        fm_ = correction(pl.final, jt, fin_t, F(T_JOIN), step)
        pl.final[jt] = fin_t
        repin(pl, [jt + step * i for i in range(1, F(T_JOIN) + 1)])
        pl.join_corr["join"] = dict(pl.join_corr["join"], final_move_mm=round(1000 * fm_, 2),
                                    final_bone=getattr(correction, "last_bone", None))
    repair_plan(pl, finish)
    return pl


PER_FRAME = ("raw", "z_off", "x_off", "lean_off", "yaw_off", "tilt_max", "lean_cap", "dx", "dz", "lean", "head",
             "pref_dx", "pref_dz", "pref_lean", "cap_tilt", "src_t", "kb")


def resize_plan(pl, n_new, why):
    """A plan cut to n_new frames, or lengthened to it by holding its last frame (round 7): every per-frame list,
    the frames' source times, the contacts (cut at the new end; a stance on the ground or the roof that ran to the
    old end runs to the new one)."""
    n_old = pl.n
    for nm in PER_FRAME:
        v = getattr(pl, nm, None)
        if v is None or len(v) != n_old:
            continue
        v = list(v)
        setattr(pl, nm, v[:n_new] if n_new <= n_old else v + [v[-1]] * (n_new - n_old))
    pl.n = n_new
    for key in pl.con:
        for c in pl.con[key]:
            if c["b"] > n_new - 1:
                c["b"] = n_new - 1
            elif n_new > n_old and c["b"] >= n_old - 1 and c["kind"] in ("ground", "roof"):
                c["b"] = n_new - 1
        pl.con[key] = [c for c in pl.con[key] if c["a"] <= n_new - 1]
    pl.notes.append(why)
    log(why)


def top_end(pl):
    """Round 7 (Gemini round 6 F14): the step-off ends at most END_STAND after its arms have settled at the sides
    (the last hand's release plus T_APPROACH, the capture's own arms after it) with both feet on the roof; round 6
    stood frozen for 1.2 s. Before that the capture's own timing is kept."""
    rel = max([c["b"] for x in RIG.SIDES for c in pl.con[x + "_hand"] if c["b"] >= 0] or [0])
    tf = feet_down_from(pl)
    end = max(rel + F(T_APPROACH), tf if tf is not None else pl.n - 1) + F(END_STAND)
    if end < pl.n - 1:
        resize_plan(pl, end + 1, "%s ends at f%d (%.2f s), %.1f s after its arms settle (the last hand lets go at f%d) "
                                 "and both feet stand on the roof (f%s): was %d frames" % (
                                     pl.name, end, end / FPS, END_STAND, rel, tf, pl.n))


# ------------------------------------------------------------------------------------------------ the top (round 6)
E_, RZ = sp["roof_edge_x"], sp["roof_z"]


def bar_from_hand(x):
    """How far the grip's bar point sits from the hand bone (the wrist), from the README's bar and the socket."""
    return (REL_SOCK[x].to_3x3() @ BAR[x][0] + REL_SOCK[x].translation).length


def stand_hips_x():
    """Where the hips stand on the roof at the end of the step-off (and the start of the step-on), seen from the
    side, from the character's measures (round 6): the shoulders no further past the rails' line than the arms
    reach the rails' top grip from standing height (the hands let go there), and the boots behind the coping's edge
    by ROOF_FOOT_IN at least (the ankle above the boot's heel; the hips over the ankles)."""
    sd = SOLE["L"]
    x_feet = E_ + ROOF_FOOT_IN - sd["heel_u"] + 0.01
    out = []
    for x in RIG.SIDES:
        sz = CH["shoulder_height"]
        zt = sp.get("rail_above", 0.0) - 0.6 * BODY.knuckle_span[x]
        D = REACH_ARM * ARM_LEN[x] + 0.8 * bar_from_hand(x)
        h2 = D * D - (sz - zt) ** 2 - (sp["rail_y"] - SHOULDER_Y[x]) ** 2
        out.append(math.sqrt(h2) if h2 > 0 else 0.0)
    return max(x_feet, min(out)), dict(feet=round(x_feet, 3), reach=[round(v, 3) for v in out])


def top_offsets(pl, up, jt):
    """The step-through brought in toward the rails (round 6; x_off) and the actor's forward lean over the roof
    taken back to TOP_LEAN_MAX (lean_off), per frame, from the placed capture. The capture's actor walks 0.3 m onto
    its landing (at this scale) with nothing to hold; these arms reach the rails only near their line, so beyond the
    coping's edge the capture's forward travel is scaled down (smoothly, from 5 cm before the edge) until the hips
    end over the stance stand_hips_x() gives. Nothing changes within T_JOIN of the join with the loop."""
    hx, hz, pitch, yaw = [], [], [], []
    fwd_r = L.rig_forward(rg)
    for t in range(pl.n):
        b = {k: v.copy() for k, v in pl.raw[t].items()}
        M = sk.world(b)
        place_body(M, b, pl.z_off[t], 0.0, 0.0, 0.0, 0.0)
        h = M[rg.hips].translation
        nk = M[rg.neck[0]].translation
        hx.append(h.x)
        hz.append(h.z)
        pitch.append(math.degrees(math.atan2(nk.x - h.x, max(1e-6, nk.z - h.z))))
        f_ = (L.rot_of(M[rg.hips]) @ L.rest_world_rot(sk, rg.hips).inverted()) @ fwd_r
        yaw.append(math.atan2(f_.y, f_.x))
    x_st, why = stand_hips_x()
    ref = hx[-1] if up else hx[0]                    # the capture standing on its landing
    k = max(0.05, min(1.0, (x_st - E_) / max(1e-6, ref - E_)))
    w = 0.05

    def comp(xv):
        u = xv - E_
        if u <= -w:
            return xv
        n_ = 60
        acc, v0 = 0.0, -w
        dv = (u - v0) / n_
        for i in range(n_):
            v = v0 + (i + 0.5) * dv
            acc += (1.0 - (1.0 - k) * L.smoothstep((v + w) / (2 * w))) * dv
        return E_ - w + acc
    ramp = F(T_JOIN)
    xo, lo = [], []
    for t in range(pl.n):
        dj = abs(t - jt)
        fade = L.smoothstep((dj - ramp) / float(ramp))
        xo.append((comp(hx[t]) - hx[t]) * fade)
        near = L.smoothstep((hx[t] - (sp["rung_x"] - 0.20)) / 0.10)
        lo.append(-math.radians(max(0.0, pitch[t] - TOP_LEAN_MAX)) * near * fade)
    pl.x_off = L.smooth_list(xo, F(0.1))
    pl.lean_off = L.smooth_list(lo, F(0.15))
    # round 7 (the brief's section 3, the body between the rails): the actor's hips twist up to 55 degrees as the
    # first foot steps down off the landing (the no-turn step-on, f20-40); at this scale the twisted waist and right
    # thigh go 14 mm into rail R (r7, f20-28). Past YAW_MAX the twist is taken back (the hips, and all on them, turned
    # back about the vertical through them; the feet keep their stances), smoothly, nothing within T_JOIN of the join
    yo = []
    for t in range(pl.n):
        fade = L.smoothstep((abs(t - jt) - ramp) / float(ramp))
        lim = math.radians(YAW_MAX)
        yo.append(-(yaw[t] - max(-lim, min(lim, yaw[t]))) * fade)
    pl.yaw_off = L.smooth_list(yo, F(0.15))
    # (and the reach's own lean toward the wall at most TOP_LEAN_MAX past the join with the loop: r6dev4's step-on
    # leaned 38 degrees to reach a rail above it and put the head 40 mm into the roof)
    for t in range(pl.n):
        fade = L.smoothstep((abs(t - jt) - ramp) / float(ramp))
        pl.lean_cap[t] = LEAN_MAX + (math.radians(TOP_LEAN_MAX) - LEAN_MAX) * fade
    crouch = 0.0
    if not up:
        # round 7 (the brief's section 3): standing upright on the roof the arms reach the rails' top grip behind
        # them only at full stretch with the forearms down along the rails; the child bends its knees while it
        # reaches back for them before a foot leaves the roof: the hips at least CROUCH under their standing height,
        # eased in over T_APPROACH from the clip's start and out as the capture's own descent takes them lower
        cr = []
        for t in range(pl.n):
            fade = L.smoothstep((abs(t - jt) - ramp) / float(ramp))
            ease = L.smoothstep(t / float(max(1, F(T_APPROACH))))
            cr.append(-min(CROUCH * ease, max(0.0, CROUCH - (hz[0] - hz[t]))) * fade)
        cr = L.smooth_list(cr, F(0.1))
        pl.z_off = [z + c for z, c in zip(pl.z_off, cr)]
        crouch = -min(cr)
    pl.top_info = dict(stand_hips_x=round(x_st, 3), stand_from=why, travel_scale=round(k, 3),
                       capture_stand_hips_x=round(ref, 3), lean_taken_back_deg=round(-math.degrees(min(pl.lean_off)), 1),
                       capture_pitch_max_deg=round(max(pitch), 1), crouch_m=round(crouch, 3),
                       capture_yaw_max_deg=round(math.degrees(max(abs(v) for v in yaw)), 1),
                       yaw_taken_back_deg=round(math.degrees(max(abs(v) for v in pl.yaw_off)), 1))
    log("top offsets", pl.name, pl.top_info)


def bottom_step_down(pl):
    """Round 6 (climb_off_bottom): the hand that lets go first takes a low rung, the one that stays most within the
    arm's reach as the body steps down and is below the face, and holds it until both feet stand on the ground. The
    other high hand releases as that low grip closes, before the body carries the face through it; no hand is left
    up by the face at the end."""
    td = feet_down_from(pl)
    if td is None:
        return
    lasts = {}
    for x in RIG.SIDES:
        rungs = [c for c in pl.con[x + "_hand"] if c["kind"] == "rung" and 0 <= c["b"] <= pl.n - 1]
        if rungs:
            lasts[x] = max(rungs, key=lambda c: c["b"])
    if len(lasts) < 2:
        return
    first = min(lasts, key=lambda x_: lasts[x_]["b"])
    a = lasts[first]["b"] + F(T_MOVE) + 1
    b = min(pl.n - 1, td + F(T_OPEN) + 2)
    if a + F(T_CLOSE) + 2 > b - F(T_OPEN):
        return
    sgn = 1.0 if first == "L" else -1.0
    best, scores = None, {}
    for k in range(1, lasts[first]["k"]):
        c = dict(kind="rung", tgt=(k, sgn * SHOULDER_Y[first]))
        worst = 0.0
        for t in range(a + F(T_CLOSE), b - F(T_OPEN) + 1):
            M = ref_world(pl, t)
            S_ = M[B(first, "upperarm")].translation
            eye = M[rg.head].translation.z
            r = reach_of(first, c, S_)
            worst = max(worst, r + (1.0 if L.rung_z(sp, k) > eye - UNDER_FACE else 0.0))
        # round 8 (the brief's section 6.3): a skin score, so the choice can never ship a hit: the hand closed on the
        # rung and its arm and the legs as the frame stands, at the hold's start, middle and end; more than 2 mm of skin
        # in the trellis rules the rung out (the solve's own pushes then never have to)
        deep = -1.0
        for t in sorted({a + F(T_CLOSE), (a + b) // 2, b - F(T_OPEN)}):
            M, bb = pl.base(t)
            pos, rot = grip_target(first, dict(c, k=k, a=a, b=b), M)
            solve(M, bb, first, "hand", pos, rot, elbow_pole(M, first, pos, 0.0))
            for xs in RIG.SIDES:
                ca_ = pl.active(xs + "_foot", t)
                if ca_ is not None and "tgt" in ca_:
                    solve(M, bb, xs, "foot", ca_["tgt"][0], ca_["tgt"][1])
            P = skin.points(M)
            m_ = MASK_ARM[first] | MASK_HAND[first] | MASK_LEG["L"] | MASK_LEG["R"]
            deep = max(deep, all_clear(P[m_])[0])
        scores[k] = (round(worst, 3), round(1000 * deep, 1))
        if deep > SU.INTO:
            worst += 10.0
        if best is None or worst < best[0]:
            best = (worst, k)
    if best is None:
        return
    k = best[1]
    pl.con[first + "_hand"].append(dict(kind="rung", k=k, a=a, b=b))
    pl.con[first + "_hand"].sort(key=lambda c_: c_["a"])
    pl.step_down = dict(hand=first, rung=k, frames=[a, b], scores={str(k_): dict(reach_score=v[0], skin_mm=v[1])
                                                                   for k_, v in scores.items()})
    pl.notes.append("%s %s hand steps down to rung %d (f%d-%d, reach at most %.2f; the skin score per rung, mm in the "
                    "trellis at most: %s) and holds it until both feet are on the ground (f%d)" % (
                        pl.name, first, k, a, b, best[0], {k_: v[1] for k_, v in scores.items()}, td))
    # round 7 (the hands' paths round the face): the other hand lets go before the face, stepping down past it,
    # comes within FACE_CLEAR of it (r7dev6: the left hand held rung 5 to f19 while the face passed through it at
    # f16-22), once the low hold has closed (R1: that hand and a foot hold then)
    second = [x_ for x_ in lasts if x_ != first][0]
    c2 = lasts[second]
    lo_b = a + F(T_CLOSE) + F(T_OPEN)
    nb = max(0, lo_b - 1)
    if nb < c2["b"]:
        pl.notes.append("%s %s hand lets go of rung %d at f%d instead of f%d: the low grip has closed, so the high "
                        "hand leaves before the body carries the face through it" % (
                            pl.name, second, c2["k"], nb, c2["b"]))
        c2["b"] = nb


def merge_shuffles(pl):
    """Round 6: two roof stances of one foot that the capture puts less than a boot's width apart (once the step
    through is brought in toward the rails: the step-off's last 3.5 cm shuffle, the step-on's weight shifts in its
    turn) are one stance, so the feet stand still where the hands let go or take hold."""
    for x in RIG.SIDES:
        key = x + "_foot"
        lst = sorted(pl.con[key], key=lambda c: c["a"])
        out = []
        for c in lst:
            p = out[-1] if out else None
            if p is not None and p["kind"] == c["kind"] == "roof" and c["a"] - p["b"] <= F(0.35):
                fa = ref_world(pl, min(max((p["a"] + p["b"]) // 2, 0), pl.n - 1))[B(x, "foot")].translation
                fb = ref_world(pl, min(max((c["a"] + c["b"]) // 2, 0), pl.n - 1))[B(x, "foot")].translation
                if (Vector((fa.x, fa.y)) - Vector((fb.x, fb.y))).length < SOLE[x]["width"]:
                    pl.notes.append("%s %s foot's roof stances f%d-%d and f%d-%d merged (%.1f cm apart)" % (
                        pl.name, x, p["a"], p["b"], c["a"], c["b"], 100 * (fa - fb).length))
                    p["b"] = c["b"]
                    p.pop("tgt", None)
                    continue
            out.append(c)
        pl.con[key] = out


def reach_of(x, c, S_):
    """A grip's reach from shoulder S_: the hand bone's distance to the shoulder over the arm's length."""
    if c["kind"] == "rail":
        p = rail_pose(x, c["tgt"][0], S_)[0]
    else:
        k, yb = c["tgt"]
        d = Vector((sp["rung_x"], yb, L.rung_z(sp, k))) - S_
        p, _, _ = hand_on_rung(x, k, yb, math.atan2(d.z, max(1e-6, d.x)) + math.radians(12))
    return arm_reach(x, p, S_)


def loop_reach(lps):
    """How far the loops fold and stretch the arms (round 6): the reach (shoulder to wrist over the arm's length,
    the IK's own ratio) on every frame of both loops, both hands, and on their held frames alone. No rail hold folds
    an elbow further than the loops do on any frame (a rail beside the shoulder at its own height needs the elbow
    bent as a hand passing the face bends it; the held-frame range alone would forbid every hold beside the
    shoulder)."""
    allv, held = [], []
    for lp in lps:
        for t, inf in enumerate(lp.infos):
            for x in RIG.SIDES:
                if x + "_hand" not in inf:
                    continue
                allv.append(inf[x + "_hand"]["ratio"])
                c = lp.active(x + "_hand", t)
                if c is not None and c["kind"] == "rung":
                    a, b = held_of(lp, x + "_hand", c)
                    if a <= t <= b:
                        held.append(inf[x + "_hand"]["ratio"])
    return dict(all=[round(min(allv), 3), round(max(allv), 3)] if allv else None,
                held=[round(min(held), 3), round(max(held), 3)] if held else None)


def feet_down_from(pl):
    """The first frame from which both feet stand on the roof (or the ground) to the clip's end (None: never)."""
    t = None
    for f in range(pl.n - 1, -1, -1):
        cs = [pl.active(x + "_foot", f) for x in RIG.SIDES]
        if all(c is not None and c["kind"] in ("roof", "ground") for c in cs):
            t = f
        else:
            break
    return t


def plan_rails(pl, up, lp, relax=False):
    """Round 6: the hands on the rails above the roof. Each hand goes from its rung to its own rail and climbs it
    hand over hand, one hand at a time while the other hand and the feet hold, each new hold at the height that
    stays within reach longest (the arm no straighter than REACH_ARM, the elbow no more folded than the loop's own
    grips fold it) from the frame it closes until it opens; climb_off_top lets go once both feet stand on the roof
    for good, climb_on_top takes hold once each shoulder has come round to its rail after the turn and goes down the
    rails to the loop's rungs. Worked in 'rising time' (climb_on_top's frames reversed, so the body rises in
    both). Writes the rail contacts into pl.con and the holds' report into pl.rail_holds."""
    n = pl.n
    nc, no, nm, nm_rail = F(T_CLOSE), F(T_OPEN), F(T_MOVE), F(T_SLIDE)
    lr = loop_reach([PLANS[LOOP[f]] for f in LOOP])
    # a held hand no straighter than REACH_ARM and no more folded than the loops fold an arm on any frame (round 6's
    # limit, kept in round 7: r7dev1-5 tried the loops' held frames alone, 0.63 and, with the clavicles' reach, 0.78;
    # with the forearm across the rail that range left no rail hold beside the body on either top clip)
    rmax, rmin = REACH_ARM, max(0.3, lr["all"][0] if lr["all"] else 0.55)
    if relax and lr["all"]:
        rmin = 0.3           # (a last try when even that leaves no rail hold: logged as relaxed)
    S = {x: [] for x in RIG.SIDES}
    HY, HP, HS = [], [], []
    for t in range(n):
        M, _ = pl.base(t)
        for x in RIG.SIDES:
            S[x].append(M[B(x, "upperarm")].translation.copy())
        HY.append(M[rg.hips].translation.y)
        HP.append(M[rg.hips].translation.copy())
        # (round 7, Grok round 6 finding 2: the body's own side axis, not world Y, for "the shoulder round to its rail")
        HS.append((L.rot_of(M[rg.hips]) @ L.rest_world_rot(sk, rg.hips).inverted() @
                   Vector((0.0, 0.0, 1.0)).cross(L.rig_forward(rg))).normalized())
    rt = (lambda t: t) if up else (lambda t: n - 1 - t)           # forward <-> rising time (its own inverse)
    Sr = {x: [S[x][rt(t)] for t in range(n)] for x in RIG.SIDES}
    z_hi = {x: L.rail_top(sp) - 0.6 * BODY.knuckle_span[x] for x in RIG.SIDES}
    z_lo = RZ - 0.8
    sgn = {"L": 1.0, "R": -1.0}
    # each hand's rung hold next to the rails (up: its last before them; down: its first after them)
    c_r, tau_free = {}, {}
    for x in RIG.SIDES:
        rungs = [c for c in pl.con[x + "_hand"] if c["kind"] == "rung"]
        c = max(rungs, key=lambda c_: c_["b"]) if up else min(rungs, key=lambda c_: c_["a"])
        c_r[x] = c
        tau_free[x] = (c["b"] + 1) if up else (n - c["a"])
    # where the rails' holds end, in rising time
    if up:
        tf = feet_down_from(pl)
        tau_end = {x: min(n - 1, (tf if tf is not None else n - 1) + no) for x in RIG.SIDES}
        ends_why = {x: "both feet on the roof from f%s" % tf for x in RIG.SIDES}
        # round 7 (Gemini round 6 F6): each hand lets go before its arm trails behind the body: before the shoulder's
        # extension, with the hand on its rail's top grip, would pass SHOULDER_TRAIL (under the check's 45 degrees)
        roof_a = [c["a"] for x in RIG.SIDES for c in pl.con[x + "_foot"] if c["kind"] == "roof"]
        t0 = min(roof_a) if roof_a else n
        for x in RIG.SIDES:
            for t in range(max(0, t0), n):
                M, _ = pl.base(t)
                S_ = M[B(x, "upperarm")].translation
                W = rail_pose(x, z_hi[x], S_)[0]
                ext, applies = L.shoulder_extension(sk, M, rg, x, arm_elbow(x, S_, W))
                if applies and ext > SHOULDER_TRAIL:
                    if t - 1 < tau_end[x]:
                        tau_end[x] = max(0, t - 1)
                        ends_why[x] = "f%d: before the arm trails behind the body (the shoulder's extension would " \
                                      "pass %g deg)" % (t, SHOULDER_TRAIL)
                    break
    else:
        tau_end, ends_why = {}, {}
        for x in RIG.SIDES:
            tg = None
            for t in range(n):
                if (S[x][t] - HP[t]).dot(HS[t]) * sgn[x] < 0.03:     # (the shoulder not yet round to its rail)
                    continue
                if any(rmin <= reach_of(x, dict(kind="rail", tgt=(z,)), S[x][t]) <= rmax
                       for z in np.arange(z_lo, z_hi[x] + 1e-9, 0.02)):
                    tg = t
                    break
            # (round 7: and not before the hand has come from the side to its rail, T_APPROACH: a hold from f0 put
            # the hands on the rails on the clip's first frame)
            tg = max(F(T_APPROACH), tg if tg is not None else 0)
            tau_end[x] = n - 1 - tg
            ends_why[x] = "f%d: the shoulder round to its rail, the rail within reach and the hand there from " \
                          "its side" % tg

    def valid(x, c, tau):
        # (the body's own lean then takes up a little more: REACH_SLACK over the limit counts as in reach here;
        # round 7: a rail hold also needs its forearm across the rail on that frame, the check's 45 deg plus 2)
        r_ = reach_of(x, c, Sr[x][tau])
        if c["kind"] != "rail":
            return r_ <= rmax + REACH_SLACK          # (a rung hold folds as the loops' do: only its stretch limits it)
        if not rmin <= r_ <= rmax + REACH_SLACK:
            return False
        return rail_pose(x, c["tgt"][0], Sr[x][tau])[2] >= SU.FOREARM_MIN_DEG + 2.0

    def omega_of(x, c, a0):
        """The last rising frame from a0 on that hold c stays in reach (a0 - 1 when it is not in reach at a0)."""
        t = a0
        while t <= tau_end[x] and valid(x, c, t):
            t += 1
        return t - 1

    # (round 6, r6dev3: a hold where a rung meets the rail put the fingers into the rung's end; none within a
    # knuckle span and a rung's radius of a rung's centre line)
    keep_off = BODY.knuckle_span["L"] + sp["rung_r"] + 0.01
    keep_br = BODY.knuckle_span["L"] + sp["bracket_r"] + 0.01      # (r6dev4: and none at a wall bracket's height)

    def off_rungs(z):
        return all(abs(z - L.rung_z(sp, k)) >= keep_off for k in range(1, sp["rungs"] + 1)) and \
            all(abs(z - zb_) >= keep_br for zb_ in L.bracket_heights(sp))

    z_slide_lo = RZ + keep_off       # (a hand slides on its rail only above the top rung's end)

    def slide_from(x, z0, a0, om0):
        """Round 7 (r7dev10: hand over hand on fixed rail heights left gaps of 10-30 frames, each height valid for
        only 15-40 frames while the body rose past it): a rail hold above the roof's top that slides with the body.
        Fixed at z0 while that height is valid (to om0), then each frame the height moves at most SLIDE_STEP to a
        valid one (in reach, the forearm across), staying as near as it can while within SLIDE_STICK of the forearm
        nearest square; the hold lasts while one is valid. Returns (heights from a0 on, its last frame)."""
        zs = [z0] * max(1, om0 - a0 + 1)
        t = max(om0, a0)
        while t + 1 <= tau_end[x]:
            zp = zs[-1]
            cand = []
            for dz in np.arange(-SLIDE_STEP, SLIDE_STEP + 1e-9, 0.005):
                z = zp + float(dz)
                if z < z_slide_lo or z > z_hi[x] or not off_rungs(z):
                    continue
                if valid(x, dict(kind="rail", tgt=(z,)), t + 1):
                    cand.append((rail_pose(x, z, Sr[x][t + 1])[2], abs(float(dz)), z))
            if not cand:
                break
            top_fd = max(cd[0] for cd in cand)
            zs.append(min((cd for cd in cand if cd[0] >= top_fd - SLIDE_STICK), key=lambda cd: cd[1])[2])
            t += 1
        return zs, t

    def best_height(x, alpha):
        """Round 7 (the brief's section 4): the height for a new hold whose fingers close at alpha + nc, chosen by
        reach, wrist and forearm together: among the heights that stay in reach from the closing frame long enough
        for the other hand to make one move and close (the hold's whole window), and whose forearm is across the
        rail at both ends of that window (at least the check's 45 degrees plus 5 of margin, the elbow where the arm's
        IK puts it), the one whose forearm is nearest square to the rail (the hand then stands on the rail with the
        wrist near its neutral: the wrist's cost against its aims grows as the forearm turns along the rail), then
        the longer-lasting, then the higher. None (not committed: the caller keeps the hand on its bar) when no
        height qualifies."""
        a0 = min(n - 1, alpha + nc)
        need = a0 + nm_rail + 1 + nc + no
        cands, starts = [], []
        for z in np.arange(z_lo, z_hi[x] + 1e-9, 0.01):
            if not off_rungs(z):
                continue
            c = dict(kind="rail", tgt=(float(z),))
            om = omega_of(x, c, a0)          # (in reach and across, frame by frame: valid())
            if om >= a0 and float(z) >= z_slide_lo:
                starts.append((rail_pose(x, float(z), Sr[x][a0])[2], float(z), om))
            if om < min(need, tau_end[x]):
                continue
            fd = rail_pose(x, float(z), Sr[x][(a0 + min(om, n - 1)) // 2])[2]
            cands.append((-om, 90.0 - fd, -float(z), float(z), om, fd))
        best_height.last_slide = None
        if not cands and RAIL_SLIDE and starts:
            # (no fixed height lasts long enough: the one nearest square at the closing frame, sliding from there)
            fd0, z0, om0 = max(starts)
            zs, om2 = slide_from(x, z0, a0, om0)
            if om2 >= min(need, tau_end[x]):
                best_height.last_forearm, best_height.last_slide = fd0, (a0, zs)
                return z0, om2, True
        if not cands:
            return None, a0, False
        cands.sort()
        _, _, _, z, om, fd = cands[0]
        best_height.last_forearm = fd
        if RAIL_SLIDE and z >= z_slide_lo and om < tau_end[x]:
            zs, om2 = slide_from(x, z, a0, om)
            if om2 > om:
                best_height.last_slide, om = (a0, zs), om2
        return z, om, True

    def best_rung(x, alpha):
        """Round 7 (r7dev5): while no rail height qualifies, a hand climbs the rungs toward the top one (rising
        time), as the loops' hands climb: among the rungs above its own that stay in reach from the closing frame
        long enough for the other hand to make one move and close, the one that stays in reach longest, then the
        higher. (r7dev5's step-off held rung 15 31 frames past its reach waiting for a rail.)"""
        a0 = min(n - 1, alpha + nc)
        if not cur[x].get("rung") or cur[x].get("k") is None:
            return None, a0, False
        need = a0 + nm + 1 + nc + no
        cands = []
        for kk in range(cur[x]["k"] + 1, sp["rungs"] + 1):
            om = omega_of(x, dict(kind="rung", tgt=(kk, cur[x]["yb"])), a0)
            if om >= min(need, tau_end[x]):
                cands.append((-om, -kk, kk, om))
        if not cands:
            return None, a0, False
        cands.sort()
        return cands[0][2], cands[0][3], True

    def final_hold(x):
        """Round 7 (r7dev7): the hold each hand's rail holds end on, in rising time (the step-off's last, the
        step-on's first: on the roof before a foot leaves it): the rail height valid at tau_end that stays valid
        furthest back from it. (first rising frame it holds from, height) or None."""
        best = None
        for z in np.arange(z_lo, z_hi[x] + 1e-9, 0.01):
            if not off_rungs(z):
                continue
            c = dict(kind="rail", tgt=(float(z),))
            t = tau_end[x]
            if t < 0 or not valid(x, c, t):
                continue
            while t - 1 >= 0 and valid(x, c, t - 1):
                t -= 1
            if best is None or t < best[0]:
                best = (t, float(z), rail_pose(x, float(z), Sr[x][tau_end[x]])[2])
        return best

    final = {x: final_hold(x) for x in RIG.SIDES}

    def next_hold(x, alpha):
        """The hand's next hold closing at alpha + nc: its final rail hold once that holds (final_hold), else its
        rail if a height qualifies, else a higher rung."""
        fh = final.get(x)
        if fh is not None and alpha + nc >= fh[0] and not cur[x].get("final"):
            return dict(rung=False, kind="rail", alpha=alpha, zb=fh[1], omega=tau_end[x], final=True,
                        forearm_deg=round(fh[2], 1))
        zb, om, ok = best_height(x, alpha)
        if ok:
            return dict(rung=False, kind="rail", alpha=alpha, zb=zb, omega=om, slide_r=best_height.last_slide,
                        forearm_deg=round(getattr(best_height, "last_forearm", 0.0), 1))
        kk, om, ok = best_rung(x, alpha)
        if ok:
            return dict(rung=True, kind="rung", alpha=alpha, k=kk, yb=cur[x]["yb"], zb=L.rung_z(sp, kk), omega=om)
        return None

    # the rung holds (rising time) run to the capture's own release at least, longer while still in reach
    cur = {}
    for x in RIG.SIDES:
        om = max(tau_free[x] - 1, omega_of(x, c_r[x], tau_free[x]))
        cur[x] = dict(rung=True, omega=om, alpha=-10 ** 6, k=c_r[x].get("k"),
                      yb=(c_r[x].get("tgt") or (None, (1.0 if x == "L" else -1.0) * SHOULDER_Y[x]))[1])
    holds = {x: [] for x in RIG.SIDES}
    notes = []
    m, o = sorted(RIG.SIDES, key=lambda x_: tau_free[x_])
    beta_m = tau_free[m] - 1
    first_beta = {}
    swapped = False
    for _ in range(40):
        mv = nm if cur[m].get("rung") else nm_rail
        alpha = beta_m + mv + 1
        if alpha + nc + 2 > tau_end[m] - no:           # (a new hold too short to close and open: keep this one)
            cur[m]["beta"] = min(tau_end[m], cur[m]["omega"])
            if cur[m]["omega"] < tau_end[m]:
                notes.append("%s hand's last hold leaves its reach %d frames before the end of its holds" % (
                    m, tau_end[m] - cur[m]["omega"]))
            # the other hand: its hold runs to its own end
            cur[o].setdefault("beta", min(tau_end[o], cur[o]["omega"]))
            break
        h = next_hold(m, alpha)
        if h is None:
            # (r7dev2: at the hand's first try the shoulders hang ~28 cm behind the rungs' plane and no rail height is
            # in reach yet: the hand keeps its hold while that hold lasts, and while the other hand can still hold
            # until this one has closed, and tries again on later frames)
            for a2 in range(alpha + 1, tau_end[m] - nc - no - 1):
                if cur[m]["omega"] < a2 - mv - 1 or cur[o]["omega"] < a2 + nc + no:
                    break
                h = next_hold(m, a2)
                if h is not None:
                    notes.append("%s hand waits on its hold until f%d (no rail height in reach with the forearm "
                                 "across it, nor a higher rung, before)" % (m, rt(a2)))
                    beta_m, alpha = a2 - mv - 1, a2
                    break
        if h is None and not swapped and "beta" not in cur[o]:
            # (r7dev6, the step-on in rising time: the hand whose capture hold ends first keeps that rung in reach
            # long, the other's goes out of reach first: that one moves first instead)
            notes.append("%s hand has no next hold from f%d yet: %s hand moves first" % (m, rt(alpha), o))
            m, o = o, m
            beta_m = tau_free[m] - 1 if cur[m]["alpha"] < -10 ** 5 else max(beta_m, cur[m]["alpha"] + nc + no)
            swapped = True
            continue
        if h is None:
            # (r7dev9: the sequence stopped at the first hand with no next hold in time, and both hands then went
            # 30 frames without one; now that hand takes the first hold that qualifies later, the gap logged)
            for a2 in range(alpha + 1, tau_end[m] - nc - no - 1):
                h = next_hold(m, a2)
                if h is not None:
                    notes.append("%s hand: no hold it reaches in time from f%d; its next from f%d (a gap: it lets go "
                                 "of its last at f%d)" % (m, rt(alpha), rt(a2), rt(min(cur[m]["omega"], a2 - mv - 1))))
                    beta_m, alpha = min(cur[m]["omega"], a2 - mv - 1), a2
                    break
        if h is None:
            # round 7 (Grok round 6 finding 2): a hold out of reach, or with the forearm along the rail, is never
            # committed: this hand keeps its hold while it reaches it, the other keeps its own likewise (logged; the
            # repair pass and the check measure what that leaves)
            notes.append("%s hand's hold from f%d: no rail height in reach with the forearm across it, nor a higher "
                         "rung: not taken, the hand keeps its hold to f%d" % (
                             m, rt(alpha), rt(min(tau_end[m], cur[m]["omega"]))))
            cur[m]["beta"] = min(tau_end[m], cur[m]["omega"])
            cur[o].setdefault("beta", min(tau_end[o], cur[o]["omega"]))
            break
        swapped = False
        cur[m]["beta"] = beta_m
        first_beta.setdefault(m, beta_m)
        holds[m].append(h)
        cur[m] = h
        om = h["omega"]
        # the other hand lets go once this one has closed, and early enough that this one still holds while the
        # other closes again; never past its own reach (round 7: r7dev5 held it 31 frames past)
        nm_o = nm if cur[o].get("rung") else nm_rail
        b_o = min(cur[o]["omega"], om - (nm_o + 1 + nc + no))
        need = alpha + nc + no
        if b_o < need:
            if cur[o]["omega"] >= need:
                b_o = need
            else:
                notes.append("%s hand lets go at f%d as its hold leaves its reach, %d frames before %s hand has "
                             "closed" % (o, rt(cur[o]["omega"]), need - cur[o]["omega"], m))
                b_o = cur[o]["omega"]
        if b_o + nm_o + 1 + nc + 2 > tau_end[o] - no:   # no new hold for the other hand: it holds to its end
            cur[o]["beta"] = min(tau_end[o], cur[o]["omega"])     # (round 7: never held past its reach)
            if cur[o]["omega"] < tau_end[o]:
                notes.append("%s hand's last hold leaves its reach %d frames before the end of its holds" % (
                    o, tau_end[o] - cur[o]["omega"]))
            if om < tau_end[m]:
                beta_m = om                          # this hand may still need a regrip
                m, o = m, o
                if alpha + nc + no > beta_m:
                    cur[m]["beta"] = min(tau_end[m], cur[m]["omega"])
                    break
                continue
            cur[m]["beta"] = min(tau_end[m], cur[m]["omega"])
            break
        m, o = o, m
        beta_m = b_o
    for x in RIG.SIDES:
        cur[x].setdefault("beta", min(tau_end[x], cur[x]["omega"]))
    # round 7 (r7dev7): a hand the hand-over-hand sequence did not bring to its final hold takes it anyway, from the
    # first frame it holds (the step-on: both hands on the rails before a foot leaves the roof, the brief's section 3),
    # its earlier hold ending in time for the move; what is left between them is logged (and the check measures it)
    for x in RIG.SIDES:
        fh = final.get(x)
        if fh is None or any(h.get("final") for h in holds[x]):
            continue
        mv_ = nm if cur[x].get("rung") else nm_rail
        a_f = max(fh[0] - nc, 0)
        if cur[x]["alpha"] > -10 ** 5:                # (a planned hold before it keeps its own close and open)
            a_f = max(a_f, cur[x]["alpha"] + nc + no + mv_ + 1)
        if a_f + nc + 2 > tau_end[x] - no:
            continue
        b_prev = min(cur[x]["beta"], a_f - mv_ - 1)
        if b_prev < cur[x]["beta"]:
            notes.append("%s hand lets go of its last hold at f%d instead of f%d to take its final rail hold" % (
                x, rt(b_prev), rt(cur[x]["beta"])))
        if cur[x]["beta"] < a_f - mv_ - 1:
            notes.append("%s hand: no hold from f%d to f%d, between its last planned hold and its final rail hold "
                         "(%.2f m over the roof)" % (x, rt(cur[x]["beta"]), rt(a_f), fh[1] - RZ))
        cur[x]["beta"] = b_prev
        h = dict(rung=False, kind="rail", alpha=a_f, zb=fh[1], omega=tau_end[x], final=True, beta=tau_end[x],
                 forearm_deg=round(fh[2], 1))
        if not holds[x]:
            first_beta.setdefault(x, b_prev)
        holds[x].append(h)
        cur[x] = h
    # into the plan's contacts (forward time)
    rep = []
    for x in RIG.SIDES:
        key = x + "_hand"
        fb = first_beta.get(x)
        if fb is not None:
            if up:
                c_r[x]["b"] = fb
            else:
                c_r[x]["a"] = n - 1 - fb
        for h in holds[x]:
            a_r, b_r = h["alpha"], h.get("beta", tau_end[x])
            a, b = (a_r, b_r) if up else (n - 1 - b_r, n - 1 - a_r)
            if h["kind"] == "rung":
                c = dict(kind="rung", k=h["k"], a=int(a), b=int(b), tgt=(h["k"], h["yb"]))
            else:
                c = dict(kind="rail", k=x, a=int(a), b=int(b), tgt=(h["zb"],))
                if h.get("slide_r"):
                    a0_, zs_ = h["slide_r"]
                    c["slide"] = [zs_[min(max(rt(f) - a0_, 0), len(zs_) - 1)] for f in range(int(a), int(b) + 1)]
                    c["slide_a"] = int(a)
            pl.con[key].append(c)
            fa, fb_ = min(n - 1, a + nc), max(0, b - no)
            ra = reach_of(x, dict(c, tgt=(rail_z(c, fa),)) if c["kind"] == "rail" else c, S[x][fa])
            rb = reach_of(x, dict(c, tgt=(rail_z(c, fb_),)) if c["kind"] == "rail" else c, S[x][fb_])
            rep.append(dict(hand=x, bar=("rung %d" % h["k"]) if h["kind"] == "rung" else
                            ("rail, sliding %.2f to %.2f m" % (min(c["slide"]) - RZ, max(c["slide"]) - RZ)
                             if c.get("slide") else "rail"),
                            height_above_roof_m=round(h["zb"] - RZ, 3), frames=[int(a), int(b)],
                            held=[int(a + nc), int(b - no)], reach_at_ends=[round(ra, 3), round(rb, 3)],
                            forearm_deg=h.get("forearm_deg")))
        pl.con[key].sort(key=lambda c_: c_["a"])
    rep.sort(key=lambda r: r["frames"][0])
    pl.rail_holds = dict(holds=rep, reach_limits=[round(rmin, 3), rmax], loops_reach=lr, ends=ends_why, notes=notes,
                         rung_holds={x: [c_r[x]["a"], c_r[x]["b"], c_r[x]["k"]] for x in RIG.SIDES})
    log("rail holds", pl.name, pl.rail_holds)


def top_beats(pl):
    """The top clip's steps and holds as beats (each contact's first frame in the clip, in time order)."""
    out = []
    for key, lst in pl.con.items():
        x, limb = key.split("_")
        for c in lst:
            if c["a"] < 0 or c["a"] > pl.n - 1:
                continue
            if c["kind"] == "rail":
                what = "its rail at %.2f m over the roof" % (c["tgt"][0] - RZ)
            elif c["kind"] == "rung":
                what = "rung %s" % c.get("k")
            else:
                what = "the " + c["kind"]
            out.append(dict(beat="%s %s on %s" % ({"L": "left", "R": "right"}[x], limb, what), frame=int(c["a"])))
    out.sort(key=lambda d: d["frame"])
    return out


# ------------------------------------------------------------------------------------------------ the top (round 8)
# The brief's sections 2-4 (Grok and Gemini round 7): both top clips authored from key poses, no per-frame height
# search. Each frame's body comes from its keys: the hips' place (centred between the rails: y = 0, no yaw), the
# trunk's lean (a turn about the body's own side axis), the head's tilt against the chest, and the spine, neck, head and
# clavicles blended from an upright pose standing on the roof (the capture's own) to the loop's own pose at the join.
# The limbs are solved by the clip's designed contacts as everywhere else (solve_frame): the feet on rungs and the roof,
# the hands on the rails (each frame's height in the contact's "slide", moving with the body at most SLIDE_STEP a frame)
# and on rungs, one limb moving at a time. Each key pose is chosen by key_search with the check's own tests before the
# frames between are made; the step-off is the step-on's plan in reverse.
KEY_LEAN_AIM = 30.0      # deg: a key pose's trunk leans at most this (the check's aim; it fails past 35)
HEEL_GAP = by_boot(0.065, "HEEL_GAP", length=True)   # the step-on's start: the heels this far from the roof's edge
T_FOOT = 0.55            # s: a foot's move from one stance to the next
T_PAUSE = 0.07           # s: between one move and the next
KEY_CLEAR = 0.002        # m: a key pose's skin (but the holding hands') at least this clear of the trellis
KEY_FACE = 0.03          # m: and its face and hair this clear of every rung and rail


class KeyPlan(Plan):
    """A top clip from key poses (round 8): base(t) builds the body from the frame's interpolated key values (hx, hz:
    the hips; lean: deg, about the body's side axis; w: 0 the upright reference, 1 the loop's own pose; head: the head's
    tilt against the chest, deg) plus the plan's own dx, dz (the repair's levers)."""

    def __init__(self, name, ref_up, ref_loop, body, con, cap, src_t, family):
        n = len(body)
        Plan.__init__(self, name, [ref_up] * n, [0.0] * n, con, False, 0, family)
        self.ref_up, self.ref_loop, self.body = ref_up, ref_loop, body
        self.hips_up = L.rest_world_rot(sk, rg.hips)
        self.hips_loop = L.rot_of(sk.world(ref_loop)[rg.hips])
        self.hips_loop_y = sk.world(ref_loop)[rg.hips].translation.y   # (the loop's own sway at the join: w of it)
        self.designed = set()            # (r8dev4: the designed knee pole flipped the knees off the loop's: 177 mm at the
        #                                  join; each frame's own blended knee is the pole, the loop's at the join)
        self.cap_tilt, self.src_t, self.kb = cap, src_t, [0.0] * n
        self.tilt_max = [HEAD_TILT_MAX - 0.5] * n

    def base(self, t):
        return key_body(self, self.body[t], self.dx[t], self.dz[t])


def key_body(pl, k, dx=0.0, dz=0.0):
    w = k["w"]
    b = {bn: (L.blend_basis(pl.ref_up[bn], pl.ref_loop[bn], w) if 0.0 < w < 1.0 else
              (pl.ref_up if w <= 0.0 else pl.ref_loop)[bn].copy()) for bn in NAMES}
    M = sk.world(b)
    sk.set_world(M, b, rg.hips, sk.compose(Vector((k["hx"] + dx, w * pl.hips_loop_y, k["hz"] + dz)),
                                           pl.hips_up.slerp(pl.hips_loop, w).normalized()))
    lean = math.radians(k["lean"])
    if lean:
        piv = (M[B("L", "thigh")].translation + M[B("R", "thigh")].translation) / 2
        sk.set_world(M, b, rg.hips, Matrix.Translation(piv) @ Matrix.Rotation(lean * LEAN_HIP, 4, "Y") @
                     Matrix.Translation(-piv) @ M[rg.hips])
        for bn, sh in zip(rg.spine, SPINE_SHARE):
            h = M[bn].translation.copy()
            sk.set_world(M, b, bn, Matrix.Translation(h) @ Matrix.Rotation(lean * (1.0 - LEAN_HIP) * sh, 4, "Y") @
                         Matrix.Translation(-h) @ M[bn])
    for _ in range(3):                       # (the head to its tilt against the chest: + chin down by the excess)
        d = L.head_tilt(sk, M, rg) - k["head"]
        if abs(d) < 0.2:
            break
        tilt_neck(M, b, math.radians(d))
    return M, b


def pchip(xs, ys, x):
    """Monotone cubic interpolation (Fritsch-Carlson) through (xs, ys) at x: smooth through the keys, no overshoot."""
    n = len(xs)
    if n == 1 or x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    h = [xs[i + 1] - xs[i] for i in range(n - 1)]
    d = [(ys[i + 1] - ys[i]) / h[i] for i in range(n - 1)]
    m = [d[0]] + [0.0 if d[i - 1] * d[i] <= 0 else 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / d[i - 1] +
                                                                           (h[i] + 2 * h[i - 1]) / d[i])
                  for i in range(1, n - 1)] + [d[-1]]
    i = max(j for j in range(n - 1) if xs[j] <= x)
    u = (x - xs[i]) / h[i]
    return (ys[i] * (2 * u ** 3 - 3 * u ** 2 + 1) + h[i] * m[i] * (u ** 3 - 2 * u ** 2 + u) +
            ys[i + 1] * (-2 * u ** 3 + 3 * u ** 2) + h[i] * m[i + 1] * (u ** 3 - u ** 2))


def loop_hold(lp, key, at, p_join):
    """The loop's own hold of a limb at its frame `at` (0 or its last), at the place p_join rungs up: (kind, rung,
    target), the target moved to that place; a foot between holds at frame 0 takes its last hold one cycle back."""
    per = lp.n - 1
    c = next((d for d in lp.con[key] if d["a"] <= at <= d["b"]), None)
    dk = p_join
    if c is None:
        c = next((d for d in lp.con[key] if d["b"] == per), None)
        dk = p_join - lp.rise
    if c is None or "tgt" not in c:
        return None
    if key.endswith("_foot"):
        return c["kind"], c["k"] + dk, (c["tgt"][0] + Vector((0.0, 0.0, dk * s_)), c["tgt"][1])
    return c["kind"], c["k"] + dk, (c["tgt"][0] + dk, c["tgt"][1])


def roof_stance(x, heel_gap=None):
    """A boot flat on the roof facing into it, its heel heel_gap from the coping's edge, at the rest stance's width."""
    R = foot_rot(x, Vector((1.0, 0.0, 0.0)), 0.0)
    p0 = Vector((0.0, CH["side"][x]["ankle"][1], 0.0))
    heel = float(boot_world(x, p0, R)[:, 0].min())
    pos = Vector((E_ + (HEEL_GAP if heel_gap is None else heel_gap) - heel, p0.y, 0.0))
    P = boot_world(x, pos, R)
    pos.z += RZ + GAP_FOOT - float(P[:, 2].min())
    return pos, R


def rail_hold_eval(M, b, x, z, phis=(-0.7, -0.35, 0.0, 0.35, 0.7), dels=(-0.4, 0.0, 0.4), c=None):
    """A hand on its rail at height z (or on the hold c) for the body in M: the best elbow swivel and turn about the bar
    by the wrist's cost; (cost or None when no choice passes reach, forearm across, the wrist inside its limits less 3
    deg and the shoulder's extension under 40, the arm's bases)."""
    c = c or dict(kind="rail", k=x, a=0, b=0, tgt=(z,))
    best = None
    for phi in phis:
        for de in dels:
            b2, M2 = {k: v.copy() for k, v in b.items()}, {k: v.copy() for k, v in M.items()}
            pos, rot = grip_target(x, c, M2, de)
            S_ = M2[B(x, "upperarm")].translation.copy()
            if arm_reach(x, pos, S_) > REACH_ARM:
                return None, None
            ratio, miss = solve(M2, b2, x, "hand", pos, rot, elbow_pole(M2, x, pos, phi))
            bar_ax = Vector((0.0, 0.0, 1.0)) if c["kind"] == "rail" else Vector((0.0, 1.0, 0.0))
            if miss > 0.001 or SU.forearm_angle(M2, rg, x, bar_ax) < SU.FOREARM_MIN_DEG + 5.0:
                continue
            tw, ext, side = L.wrist_angles(sk, M2, rg, x, HINGE[x])
            v = dict(turn=abs(tw), extension=max(0.0, ext), flexion=max(0.0, -ext), radial=max(0.0, side),
                     ulnar=max(0.0, -side))
            if any(v[k_] > WRIST_LIM[k_] - 3.0 for k_ in v):
                continue
            se, app = L.shoulder_extension(sk, M2, rg, x)
            if app and se > 40.0:
                continue
            cost = wrist_cost(M2, x)[0] + (max(0.0, se - 25.0) / 10.0 if app else 0.0)
            if best is None or cost < best[0]:
                best = (cost, b2, M2)
    return (best[0], best) if best else (None, None)


def key_eval(pl, k, holds):
    """A candidate key pose: the body from k, the feet on their stances, each hand on its rail (its best height among
    holds[x] = ("rail", heights)) or rung; (score or None, details). The check's own lines, measured fast: the legs'
    reach, each grip's reach, forearm, wrist and shoulder, the skin (the holding hands' aside) KEY_CLEAR off the trellis,
    the face KEY_FACE off every rung and rail, the lean within KEY_LEAN_AIM."""
    if k["lean"] > KEY_LEAN_AIM:
        return None, "lean"
    M, b = key_body(pl, k)
    stand = set()
    for x in RIG.SIDES:
        h = holds.get(x + "_foot")
        if h is not None:
            ratio, miss = solve(M, b, x, "foot", h[2][0], h[2][1])
            if miss > 0.001:
                return None, "%s foot short %.0f mm" % (x, 1000 * miss)
            if h[0] != "free":                 # (a swinging foot's boot is held clear like any skin)
                stand.add(x)
    score, det = 0.0, {}
    for x in RIG.SIDES:
        h = holds.get(x + "_hand")
        if h is None:
            continue
        if h[0] == "rail":
            best = None
            for z in h[1]:
                cst, sol = rail_hold_eval(M, b, x, z)
                if cst is not None:
                    cst += 2.0 * abs(z - h[3]) / 0.1 if h[3] is not None else 0.0
                    if best is None or cst < best[0]:
                        best = (cst, z, sol)
            if best is None:
                return None, "%s hand: no rail height" % x
            score += best[0]
            det[x] = round(best[1], 3)
            M, b = best[2][2], best[2][1]
        else:
            # (r8dev8: a rung hold's wrist went past its ulnar limit at a hand move's end: rung holds pass the same
            # tests as rail holds here)
            cst, sol = rail_hold_eval(M, b, x, None, c=dict(kind="rung", k=h[1], a=0, b=0, tgt=h[2]))
            if cst is None:
                return None, "%s hand: rung %d fails its tests" % (x, h[1])
            score += cst
            M, b = sol[2], sol[1]
    P = skin.points(M)
    # (the holding hands and the standing boots are measured by their own tests: a boot stands 0.5 mm off its stance)
    body = ~(MASK_HAND["L"] | MASK_HAND["R"])
    for x in stand:
        body &= ~MASK_BOOT[x]
    d = all_clear(P[body])[0]
    if d > -KEY_CLEAR:
        return None, "skin %.1f mm" % (1000 * d)
    fc = cyl_clear(P[MASK_FACE])[0]
    if fc < KEY_FACE:
        return None, "face %.0f mm" % (1000 * fc)
    score += 0.02 * k["lean"] + 20.0 * max(0.0, 0.04 - fc)
    return score, det


def key_search(pl, guess, holds, why):
    """The key pose nearest the guess that passes key_eval: hx and hz searched round the guess (5 cm, then 2 cm), the
    lean among a few values; returns (key dict with the rail heights chosen, notes)."""
    best = None
    tries, reasons = 0, {}
    for step, span in ((0.04, 3), (0.015, 1)):
        c0 = best[1] if best else guess
        for i in range(-span, span + 1):
            for j in range(-span, span + 1):
                for le in sorted({0.0, 8.0, 16.0, 24.0, 29.0, round(c0["lean"], 1)}):
                    k = dict(c0, hx=c0["hx"] + i * step, hz=c0["hz"] + j * step, lean=le)
                    tries += 1
                    sc_, det = key_eval(pl, k, holds)
                    if sc_ is None:
                        r_ = det.split(" ")[0] + " " + det.split(" ")[1] if " " in det else det
                        reasons[r_] = reasons.get(r_, 0) + 1
                        continue
                    sc_ += 3.0 * (abs(k["hx"] - guess["hx"]) + abs(k["hz"] - guess["hz"]))
                    if best is None or sc_ < best[0]:
                        best = (sc_, dict(k, rails=det))
    if best is None:
        log("key pose not found", pl.name, why, "after", tries, "tries; why:", reasons, "the guess:",
            key_eval(pl, guess, holds)[1], {kk: round(v, 3) for kk, v in guess.items() if isinstance(v, float)})
        return None
    log("key pose", pl.name, why, {kk: (round(v, 3) if isinstance(v, float) else v) for kk, v in best[1].items()},
        "score %.2f, %d tries" % (best[0], tries))
    return best[1]


def schedule(moves, t0):
    """Moves (limb, to, kind) one at a time from frame t0: a foot leaves its stance and lands T_FOOT later; a hand's
    fingers open (T_OPEN), it travels (T_MOVE) and closes (T_CLOSE). Returns [(move, start, landing)] and the end."""
    out, t = [], t0
    for mv in moves:
        dur = F(T_FOOT) if mv[0].endswith("_foot") else F(T_OPEN) + F(T_MOVE)
        out.append((mv, t, t + dur))
        t = t + dur + (F(T_CLOSE) if mv[0].endswith("_hand") else 0) + F(T_PAUSE)
    return out, t


def key_top_plan(name, fam, lp):
    """Round 8: a top clip from key poses (the brief's sections 2 and 3). The step-on (fam "down"): standing at the
    edge, both hands to the rails in a crouch, the feet down to the rungs one at a time while the hands slide down the
    rails with the body, the hands to the rungs one at a time, down to the loop's frame-0 holds, the limbs that swing at
    the loop's frame 0 leaving on its own timing. The step-off (fam "up"): the same plan in reverse from the loop's last
    frame, the hands let go once both feet stand on the roof, and the clip ends 0.5 s after the arms settle."""
    up = fam == "up"
    p_join = (up_last if up else dn_first) - OFF[lp.name]
    per = lp.n - 1
    at = per if up else 0
    fin = shifted_bases(lp.final[at], p_join * s_)
    raw = RAW[name]
    ref_up = {bn: v.copy() for bn, v in (raw[-1] if up else raw[0]).items()}
    Mloop = sk.world(fin)
    loop_h = {key: loop_hold(lp, key, at, p_join) for key in ("L_hand", "R_hand", "L_foot", "R_foot")}
    log("top", name, "the loop %s at its %s, %d rungs up: holds %s" % (lp.name, "last frame" if up else "frame 0",
                                                                        p_join, {k: v[:2] for k, v in loop_h.items()}))
    hip0 = Mloop[rg.hips].translation.copy()
    head_loop = L.head_tilt(sk, Mloop, rg)
    k_loop = dict(hx=hip0.x, hz=hip0.z, lean=0.0, w=1.0, head=head_loop)
    roof = {x: roof_stance(x) for x in RIG.SIDES}
    def rung_foot(x, k):
        # (the loop's own stance where it is the loop's rung, so the join keeps the planted boot exactly; elsewhere the
        # same boot, turned as the loop's, its sole point at the loop's width: foot_on_rung takes the sole point's y)
        lh = loop_h[x + "_foot"]
        if k == lh[1]:
            return ("rung", k, lh[2])
        pos_, R_ = lh[2]
        y_c = (sk.compose(pos_, R_) @ Vector(SOLE[x]["point"])).y
        f_ = R_ @ Vector(SOLE[x]["forward"])
        return ("rung", k, foot_on_rung(x, k, y_c, Vector((f_.x, f_.y, 0.0)).normalized()))

    def rung_hand(x, k):
        return ("rung", k, (k, loop_h[x + "_hand"][2][1]))
    # the stand: the hips over the ankles, at the standing hip height less a little knee bend
    ank = sum(((roof[x][0]) for x in RIG.SIDES), Vector()) / 2.0
    k_stand = dict(hx=ank.x + 0.01, hz=RZ + CH["hip_height"] - by_leg(0.02), lean=0.0, w=0.0, head=0.0)
    z_lo, z_hi = RZ + BODY.knuckle_span["L"] + sp["rung_r"] + 0.01, L.rail_top(sp) - 0.6 * BODY.knuckle_span["L"]
    heights = [z_lo + i * 0.02 for i in range(int((z_hi - z_lo) / 0.02) + 1)]
    # the step-on's plan (down; the step-off runs it backwards). Its head, as the key search found it: both hands on
    # the rails in a crouch, the feet to 16, 15 and 14 while the hands slide down the rails, then the hands to rungs 17
    # and 16 (r8dev3: with the feet on 14 and 13 neither hand reaches its rail with its tests passing). Its tail is
    # chosen move by move toward the loop's own holds at the join (the Skywright's hands on 15 and 16, Rafi's on 14
    # and 15: r8dev11 failed his join by 223 mm with the Skywright's): each limb in turn, a foot down two rungs, a hand
    # one, the first whose configuration has a key pose; the right foot takes its last rung only once both hands are
    # on theirs, so the loop's own timing ends the clip (r8dev5: from the feet on 14 and 13 rung 15 is out of the
    # Skywright's left hand's reach, so it comes down by rung 16 beside the right)
    head_moves = [("L_foot", 16), ("R_foot", 15), ("L_foot", 14), ("L_hand", 17), ("R_hand", 16)]
    head_moves = [(lb, k - (17 - sp["rungs"])) for lb, k in head_moves]   # (rungs counted from the trellis's top)
    goal = {k: loop_h[k][1] for k in ("L_foot", "R_foot", "L_hand", "R_hand")}
    pl = KeyPlan(name, ref_up, fin, [k_stand], {k: [] for k in ("L_hand", "R_hand", "L_foot", "R_foot")},
                 [0.0], [0.0], fam)
    pl.top_info = dict(built="key poses (round 8)")
    z_top = 0.5 * sum(roof[x][0].z for x in RIG.SIDES)
    z_bot = 0.5 * sum(loop_h[x + "_foot"][2][0].z for x in RIG.SIDES)

    def conf_key(cf, prev, rail_prev, label):
        # (w, the spine's blend from the standing pose to the loop's own, by how far down the feet have come)
        fz = 0.5 * sum(cf[x + "_foot"][2][0].z for x in RIG.SIDES)
        frac_w = min(1.0, max(0.0, (z_top - fz) / max(1e-3, z_top - z_bot)))
        guess = dict(prev, w=frac_w, head=head_loop * frac_w + (-8.0) * (1 - frac_w))
        # (the guess from the feet: the hips a bent leg above the lower foot, over the roof while both feet stand on
        # it, between the roof and the loop's place with one foot down, near the rungs with both down and the hands on
        # the rails, at the loop's place once the hands hold rungs)
        on_rungs = sum(1 for x in RIG.SIDES if cf[x + "_foot"][0] == "rung")
        low = min(cf[x + "_foot"][2][0].z for x in RIG.SIDES)
        rails = sum(1 for x in RIG.SIDES if cf[x + "_hand"][0] == "rail")
        guess["hz"] = low + (0.80 if on_rungs else 0.72) * LEG
        guess["hx"] = (k_stand["hx"] - by_leg(0.05) if on_rungs == 0 else
                       0.5 * (k_stand["hx"] + k_loop["hx"]) if on_rungs == 1 else
                       k_loop["hx"] + (by_leg(0.10) if rails else 0.0))
        holds = {}
        for x in RIG.SIDES:
            holds[x + "_foot"] = cf[x + "_foot"]
            h = cf[x + "_hand"]
            holds[x + "_hand"] = ("rail", heights, None, rail_prev[x]) if h[0] == "rail" else h
        return key_search(pl, guess, holds, "%s %s" % (label, {k_: v[:2] for k_, v in cf.items()})), guess

    def take(kk, cf, mv):
        for x in RIG.SIDES:
            if x in kk.get("rails", {}):
                rail_prev[x] = kk["rails"][x]
        keys.append(kk)
        confs.append(dict(cf))
        if mv:
            plan_moves.append(mv)

    def moved(cf, lb, k):
        out = dict(cf)
        out[lb] = rung_foot(lb[0], k) if lb.endswith("_foot") else rung_hand(lb[0], k)
        return out
    state = {"L_foot": ("roof", None, roof["L"]), "R_foot": ("roof", None, roof["R"]),
             "L_hand": ("rail", None, None), "R_hand": ("rail", None, None)}
    keys, confs, plan_moves, rail_prev = [], [], [], {"L": None, "R": None}
    prev = dict(k_stand, lean=15.0, hz=k_stand["hz"] - by_leg(0.12))
    for mv in [None] + head_moves:
        if mv:
            state = moved(state, *mv)
        kk, guess = conf_key(state, prev, rail_prev, "configuration %d" % len(confs))
        if kk is None:
            pl.notes.append("%s: no key pose for configuration %d (%s)" % (name, len(confs),
                                                                         {k_: v[:2] for k_, v in state.items()}))
            kk = guess
        take(kk, state, mv)
        prev = kk
    cycle, nxt = ["R_foot", "L_hand", "L_foot", "R_hand"], 0
    for _ in range(14):
        rung = {k: state[k][1] for k in goal}
        if all(rung[k] == goal[k] for k in goal):
            break
        done = False
        for i in range(4):
            lb = cycle[(nxt + i) % 4]
            if rung[lb] == goal[lb]:
                continue
            new = max(goal[lb], rung[lb] - (2 if lb.endswith("_foot") else 1))
            if lb == "R_foot" and new == goal[lb] and any(rung[h] != goal[h] for h in ("L_hand", "R_hand")):
                continue
            if lb.endswith("_foot") and new == rung["L_foot" if lb == "R_foot" else "R_foot"]:
                continue
            cand = moved(state, lb, new)
            kk, _ = conf_key(cand, prev, rail_prev, "configuration %d (%s to %d)" % (len(confs), lb, new))
            if kk is None:
                continue
            state, prev, nxt, done = cand, kk, (cycle.index(lb) + 1) % 4, True
            take(kk, state, (lb, new))
            break
        if not done:
            pl.notes.append("%s: no next move with a key pose from %s toward the loop's holds %s" % (
                name, {k: state[k][1] for k in goal}, goal))
            log("top plan stops short", name, {k: state[k][1] for k in goal}, goal)
            break
    log("top plan", name, "moves", plan_moves)
    # the timeline (step-on order): the reach for the rails, the moves, the loop's own timing at the end
    # (r8dev6: reaching for the rails while the body still crouched bent both wrists past their radial limit for 8
    # frames; the body crouches first, over half a second, and the hands reach from there)
    t_crouch, t_grab = F(0.5), F(0.9)
    sched, t_end = schedule([mv for mv in plan_moves], t_grab + F(T_CLOSE) + F(0.25))
    n_on = t_end + F(0.2)
    n = n_on
    pairs = [(0, dict(k_stand)), (t_crouch, dict(keys[0])), (t_grab + F(T_CLOSE), dict(keys[0]))] + \
        [(s[2], dict(keys[j + 1])) for j, s in enumerate(sched)] + [(n - 1, k_loop)]
    # (r8dev9: the body moving on toward the next key while a hand's fingers still opened on its rail bent that wrist
    # past its ulnar limit: the body holds its pose until the moving hand has let go; reversed, the step-off's body
    # is in its pose before a hand starts closing)
    pairs += [(s0 + F(T_OPEN), dict(keys[j])) for j, ((lb, k), s0, s1) in enumerate(sched) if lb.endswith("_hand")]
    pairs.sort(key=lambda fk: fk[0])
    key_frames, kf = [f for f, _ in pairs], [k_ for _, k_ in pairs]
    # the contacts (step-on frames)
    con = {k: [] for k in ("L_hand", "R_hand", "L_foot", "R_foot")}
    cur = {k: (dict(kind="roof", a=0, tgt=roof[k[0]]) if k.endswith("_foot") else None) for k in con}
    for x in RIG.SIDES:
        cur[x + "_hand"] = dict(kind="rail", k=x, a=t_grab, rail_keys={})
    for (lb, k), s0, s1 in sched:
        c = cur[lb]
        c["b"] = s0 if lb.endswith("_foot") else s0 + F(T_OPEN)
        con[lb].append(c)
        tgt = rung_foot(lb[0], k)[2] if lb.endswith("_foot") else rung_hand(lb[0], k)[2]
        cur[lb] = dict(kind="rung", k=k, a=s1, tgt=tgt)
    for lb, c in cur.items():
        c["b"] = n - 1
        con[lb].append(c)
    # the loop's own timing at the end: the right hand's fingers open on the loop's timing, the left foot leaves
    for c in con["R_hand"][-1:]:
        c["open_end"] = True
    for k in ("L_hand", "R_foot"):
        con[k][-1]["keep_b"] = True
    con["L_foot"][-1]["b"] = n - 2
    cap = [float(v) for v in capture_tilt(name)]
    src_t = [min(t, len(raw) - 1) / FPS for t in range(n)]
    pl = KeyPlan(name, ref_up, fin, [dict(k_stand)] * n, con, [cap[min(t, len(cap) - 1)] for t in range(n)], src_t,
                 fam)
    key_rebuild(pl, key_frames, kf, z_hi - 0.1)
    if up:
        reverse_plan(pl, lp, p_join)
        key_frames, kf = [n - 1 - f for f in key_frames][::-1], kf[::-1]
    # each foot move's own key (r8dev7: between two keys a swinging leg went 12 mm into rung 17 and rail L), found on
    # the clip's own swings (the step-off's go up: r8dev8 took them from the step-on's, reversed, and its first step
    # put the right leg 11 mm into rung 13)
    mids = key_moves(pl, heights)
    if mids:
        merged = sorted(list(zip(key_frames, kf)) + mids, key=lambda fk: fk[0])
        key_frames, kf = [f for f, _ in merged], [k_ for _, k_ in merged]
        key_rebuild(pl, key_frames, kf, z_hi - 0.1)
    if up:
        key_release(pl)
    pl.top_info = dict(built="key poses (round 8)", keys=[dict(frame=f, mid=any(f == m[0] for m in mids),
                                                               **{p: (round(v, 3) if isinstance(v, float) else v)
                                                                  for p, v in kk_.items()})
                                                          for f, kk_ in zip(key_frames, kf)])
    key_head(pl, name, cap)
    pl.key_poses = [dict(frame=f, name="key %d" % i) for i, f in enumerate(sorted({kk_["frame"] for kk_ in
                                                                                 pl.top_info["keys"]}))]
    jt, step = (0, 1) if up else (pl.n - 1, -1)

    def finish():
        # (every frame solved, then the join: the frames as solved kept, the ramp onto the loop's own pose)
        solve_plan(pl)
        save_prejoin(pl, lp, jt, step)
        fm = correction(pl.final, jt, fin, F(T_JOIN), step)
        pl.final[jt] = {k: v.copy() for k, v in fin.items()}
        repin(pl, [jt + step * i for i in range(1, F(T_JOIN) + 1)])
        pl.join_corr["join"] = dict(loop=lp.name, at="start" if up else "end", final_move_mm=round(1000 * fm, 2),
                                    final_bone=getattr(correction, "last_bone", None), frames=F(T_JOIN),
                                    loop_place_rungs=p_join, designed=True)
    finish()
    repair_plan(pl, finish)

    def rail_reach_ends(x, c):
        out = []
        for t in held_of(pl, x + "_hand", c):
            M = sk.world(pl.final[t])
            out.append(round((M[B(x, "hand")].translation - M[B(x, "upperarm")].translation).length / ARM_LEN[x], 3))
        return out

    pl.rail_holds = dict(holds=[dict(hand=k[0], bar="rail", height_above_roof_m=round(c["slide"][0] - RZ, 3),
                                     frames=[c["a"], c["b"]], held=held_of(pl, k, c),
                                     slide_m=[round(min(c["slide"]) - RZ, 3), round(max(c["slide"]) - RZ, 3)],
                                     reach_at_ends=rail_reach_ends(k[0], c))
                                for k in ("L_hand", "R_hand") for c in pl.con[k] if c["kind"] == "rail"],
                         reach_limits=[0.0, REACH_ARM], ends={}, notes=pl.notes, rung_holds={})
    pl.beats = top_beats(pl)
    return pl


def reverse_plan(pl, lp, p_join):
    """The step-off as the step-on's plan in reverse (round 8, the brief's section 3): every per-frame list and every
    contact mirrored in time, the loop's last frame as the first, its holds kept through the join's ramp, the last
    roof stance running to the end and the clip lengthened by END_STAND once the hands let go and the arms settle."""
    n = pl.n
    pl.body = pl.body[::-1]
    for key, lst in pl.con.items():
        out = []
        for c in lst:
            c2 = dict(c, a=n - 1 - c["b"], b=n - 1 - c["a"])
            for k_ in ("open_end", "keep_b"):
                c2.pop(k_, None)
            if c.get("slide"):
                c2["slide"], c2["slide_a"] = c["slide"][::-1], c2["a"]
                c2["tgt"] = (c2["slide"][0],)
            out.append(c2)
        pl.con[key] = sorted(out, key=lambda c_: c_["a"])
    for key in pl.con:
        if pl.con[key] and pl.con[key][0]["a"] <= 1:          # (the loop's holds at its last frame run on from it)
            c0 = pl.con[key][0]
            if c0.get("slide") and c0["a"] == 1:
                c0["slide"] = [c0["slide"][0]] + c0["slide"]
            c0["a"], c0["keep_a"] = 0, True
            if c0.get("slide"):
                c0["slide_a"] = 0
    # the hands let go once both feet stand on the roof (their rails end there), then the arms come down and the body
    # straightens; the clip ends END_STAND after the arms settle
    down = feet_down_from(pl)
    for key in ("L_hand", "R_hand"):
        for c in pl.con[key]:
            if c["kind"] == "rail" and c["b"] >= n - 1:
                c["b"] = (down if down is not None else n - 1) + F(T_OPEN) + 1
                c["slide"] = c["slide"][:c["b"] - c["a"] + 1]
    rel = max(c["b"] for key in ("L_hand", "R_hand") for c in pl.con[key])
    end = rel + F(T_APPROACH) + F(END_STAND)
    resize_plan(pl, max(end + 1, n), "%s: the hands let go at f%d, the clip ends at f%d" % (pl.name, rel, end))
    pl.body = (pl.body + [pl.body[-1]] * (pl.n - len(pl.body)))[:pl.n]
    pl.rel = rel


def key_release(pl):
    """The step-off's end (round 8): the child straightens as the arms come down after the hands let go (pl.rel)."""
    rel = pl.rel
    for t in range(rel, pl.n):
        u = L.smoother((t - rel) / float(max(1, F(T_APPROACH))))
        pl.body[t] = dict(pl.body[t], lean=pl.body[t]["lean"] * (1 - u), head=pl.body[t]["head"] * (1 - u))


def key_rebuild(pl, key_frames, kf, z_default):
    """A KeyPlan's frames from its keys (round 8): each rail hold's height frame by frame (the keys' heights for that
    hand, interpolated, at most SLIDE_STEP a frame) and the body's key values (monotone cubic through the keys)."""
    for x in RIG.SIDES:
        for c in pl.con[x + "_hand"]:
            if c["kind"] != "rail":
                continue
            ks = [(f, kk_["rails"][x]) for f, kk_ in zip(key_frames, kf) if x in kk_.get("rails", {})] or \
                [(c["a"], z_default)]
            zs = [pchip([f for f, _ in ks], [z for _, z in ks], t) for t in range(c["a"], c["b"] + 1)]
            for i in range(1, len(zs)):
                zs[i] = zs[i - 1] + max(-SLIDE_STEP, min(SLIDE_STEP, zs[i] - zs[i - 1]))
            c["tgt"], c["slide"], c["slide_a"] = (zs[0],), zs, c["a"]
    pl.body = [{p: pchip(key_frames, [kk_[p] for kk_ in kf], t) for p in ("hx", "hz", "lean", "w", "head")}
               for t in range(pl.n)]


def key_moves(pl, heights):
    """Round 8: each foot move's own key poses, on the clip's own swings: the body searched (key_search) with the moving
    foot where its swing puts it a third, a half and two thirds of the way (behind the rungs, lifting or dropping), its
    leg and boot held clear like the rest, the other limbs on their holds there, the rails' heights near their slides'."""
    mids = []
    for key in ("L_foot", "R_foot"):
        lst = sorted(pl.con[key], key=lambda c: c["a"])
        for c0, c1, share in [(c0, c1, s) for c0, c1 in zip(lst, lst[1:]) for s in (0.33, 0.5, 0.67)]:
            # The middle key covers the interval between the one-third and two-thirds poses (lead8's Skywright f148).
            if c1["a"] - c0["b"] < 6:
                continue
            t_m = c0["b"] + int(round(share * (c1["a"] - c0["b"])))
            sw = swing_path(pl, key, t_m)
            if sw is None:
                continue
            holds, ok = {key: ("free", None, sw)}, True
            for k2 in ("L_foot", "R_foot", "L_hand", "R_hand"):
                if k2 == key:
                    continue
                c = pl.active(k2, t_m)
                if c is None or "tgt" not in c:
                    ok = False
                    break
                if c["kind"] == "rail":
                    holds[k2] = ("rail", heights, None, c["slide"][t_m - c["slide_a"]])
                else:
                    holds[k2] = (c["kind"], c.get("k"), c["tgt"])
            if not ok:
                continue
            kk = key_search(pl, dict(pl.body[t_m]), holds, "%s move %s -> %s at f%d" % (
                key, c0.get("k", c0["kind"]), c1.get("k", c1["kind"]), t_m))
            if kk is not None:
                mids.append((t_m, kk))
    return mids


def key_head(pl, name, cap):
    """The head against the capture's own (round 8): each frame of the authored clip stands for the capture's frame at
    the same share of its length (the clip's source time, which the check reads the capture's head at), and the head's
    designed tilt stays within 18 degrees of the capture's own there (the check's line is 20; its aim, 10, is passed
    where the design looks down between the rails and the capture looks up), clamped to the head's own limit."""
    n, m = pl.n, len(cap)
    ct = [int(round(t * (m - 1) / float(max(1, n - 1)))) for t in range(n)]
    pl.src_t = [c_ / FPS for c_ in ct]
    pl.cap_tilt = [cap[c_] for c_ in ct]
    for t in range(n):
        ref = min(pl.cap_tilt[t], HEAD_TILT_MAX)
        pl.body[t] = dict(pl.body[t], head=max(ref - 18.0, min(ref + 18.0, HEAD_TILT_MAX - 1.0, pl.body[t]["head"])))


def top_plan(name, fam, lp):
    """Round 8: a top transition from key poses (key_top_plan; round 6-7's capture-based top_plan with plan_rails is
    gone from the solve: its functions stay below for the record)."""
    return key_top_plan(name, fam, lp)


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
        # round 7 (the brief's section 1.1): the check's other per-frame lines, measured as the check measures them:
        # skin over 2 mm in, wrists past their limits, a shoulder past its extension, the head past either of its
        # lines, the face or hair under 2 cm from a rung, rail or hand (surface to surface)
        why = []
        d_mm = max(1000 * solids.worst(P, dz)[0] for dz in places)
        if d_mm > 1000 * SU.INTO:
            why.append("skin %.1f mm in" % d_mm)
            out["skin_excess_mm"] = out.get("skin_excess_mm", 0.0) + d_mm - 1000 * SU.INTO   # (round 8: the repair's)
        for x in RIG.SIDES:
            tw, ext, side = L.wrist_angles(sk, M, rg, x, HINGE[x])
            vals = dict(turn=abs(tw), extension=max(0.0, ext), flexion=max(0.0, -ext), radial=max(0.0, side),
                        ulnar=max(0.0, -side))
            over = [k for k, v in vals.items() if v > WRIST_LIM[k]]
            if over:
                why.append("%s wrist %s" % (x, over))
            se, applies = L.shoulder_extension(sk, M, rg, x)
            if applies and se > L.SHOULDER_EXT_MAX:
                why.append("%s shoulder %.0f deg" % (x, se))
        ht = L.head_tilt(sk, M, rg)
        cap = pl.cap_tilt[t] if getattr(pl, "cap_tilt", None) and t < len(pl.cap_tilt) else None
        # (round 8: the check's line either way, against the capture's own clamped to the head's own limit)
        if ht > HEAD_TILT_MAX or (cap is not None and abs(ht - min(cap, HEAD_TILT_MAX)) > 20.0):
            why.append("head %.0f deg (capture %s)" % (ht, None if cap is None else round(cap)))
        lean_ = L.trunk_lean(M, rg)[0]
        if getattr(pl, "top_info", None) is not None and lean_ > TOP_LEAN_MAX:
            why.append("lean %.0f deg" % lean_)        # (round 8: the top clips' trunk at most 35 from the vertical)
        out.setdefault("lean", []).append(round(lean_, 1))
        out.setdefault("holding", []).append(SU.limbs_holding(counted))
        fc = SU.face_clearance(BODY, sp, P, places)
        fmin = min([fc["rung"][0], fc["rail"][0]] + [v[0] for v in fc["hand"].values()])
        if fmin < SU.FACE_FAIL:
            why.append("face %.1f mm" % (1000 * fmin))
        out.setdefault("other", {})[t] = why
        out.setdefault("face_mm", []).append(round(1000 * fmin, 1))
    for key, lst in pl.con.items():
        for d in lst:
            a, b = held_of(pl, key, d)
            if a <= b and b + 1 < pl.n and not SU.r1(pl.measured[b + 1][0], pl.measured[b + 1][1], sp["roof_edge_x"])[0]:
                out["R3"].append((b, key, d["kind"]))
    out["failing"] = {"%s %d" % k: [(t, {kk: v for kk, v in det.items() if not isinstance(v, (list, dict))})
                                    for t, det in rows[:3]] + [len(rows)] for k, rows in fail.items()}
    # round 8 (the brief's section 1.7): on the top clips, the three points of contact in their window, as the check
    kind_ = chain.get(pl.name, {}).get("kind")
    out["three_points"] = None
    if kind_ in ("start_top", "end_top"):
        hw = {k: [(d["kind"],) + tuple(held_of(pl, k, d)) for d in lst if held_of(pl, k, d)[1] >= held_of(pl, k, d)[0]]
              for k, lst in pl.con.items()}
        win = SU.three_point_window(kind_, hw, pl.n)
        if win is not None:
            broken, moves = SU.three_points(out["holding"], win[0], win[1])
            out["three_points"] = dict(window=win, broken=broken, moves=moves)
            for t in broken:
                out["other"].setdefault(t, []).append("three points")
    # every frame failing any line (the repair pass's measure, with the deepest skin)
    bad = set(out["R1"]) | set(out["R4"]) | {t for t, _, _, _ in out["R2"]} | {b + 1 for b, _, _ in out["R3"]}
    bad |= {t for t, w in out.get("other", {}).items() if w}
    out["bad_frames"] = sorted(bad)
    return out


REPAIR_PASSES = 5        # the repair pass runs at most this many times over a transition (round 8; round 7: 2)


def fail_kinds(v):
    """The kinds of failure in a verification (round 8, the repair's rule against a new kind): R1-R4, each grip test,
    and the first word of every other line (skin, face, head, lean, three points, a wrist's angle, a shoulder)."""
    kinds = {rk for rk in ("R1", "R2", "R4") if v[rk]} | ({"R3"} if v["R3"] else set())
    for w in v.get("other", {}).values():
        for e in w:
            kinds.add(" ".join(e.split()[:2]) if e.split()[0] in ("L", "R") else e.split()[0])
    return kinds


def repair_plan(pl, finish, places=(0.0,)):
    """Round 7 (the brief's section 1.2): after the plan, repairs what the fit's own verification (the check's
    measures) finds, in this order: (1) skin over 2 mm in a rung, rail, bracket or the wall on a frame where no hand
    holds that solid: the hips step back 4 mm there (a held hand is never moved off its hold); (2) a grip that fails
    a test on its held frames at one end: that hold trimmed from its failing end by one closing time, dropped if it
    empties; (3) an R1 or R3 gap: the hand hold that ended just before it extended across it (it must pass its own
    tests there: the verification after the change says); (4) the face under 2 cm: the hips back 4 mm there. A change
    is kept only when the failing frames go down and the deepest skin doesn't go deeper (otherwise reverted), at most
    REPAIR_PASSES passes; the head's limits are never relaxed here. finish() re-solves the plan's frames (the clip's
    solve and its join). Returns the log of what it kept and what is left."""
    import traceback
    hist = []

    def snapshot():
        return dict(con={k: [dict(c) for c in v] for k, v in pl.con.items()}, dx=list(pl.dx), dz=list(pl.dz),
                    lean=list(pl.lean), final=list(pl.final), infos=list(pl.infos), worst=list(pl.worst),
                    join=dict(pl.join_corr), prejoin=getattr(pl, "prejoin", None))

    def restore(s):
        pl.con = {k: [dict(c) for c in v] for k, v in s["con"].items()}
        pl.dx, pl.final, pl.infos, pl.worst = list(s["dx"]), list(s["final"]), list(s["infos"]), list(s["worst"])
        pl.dz, pl.lean = list(s["dz"]), list(s["lean"])
        pl.join_corr = dict(s["join"])
        pl.prejoin = s["prejoin"]

    def score(v):
        return len(v["bad_frames"]), v["deepest"][0], round(v.get("skin_excess_mm", 0.0), 2)

    top = chain.get(pl.name, {}).get("kind") in ("start_top", "end_top")
    v = verify_plan(pl, places)
    best = score(v)
    hist.append(dict(start=dict(bad_frames=best[0], deepest_mm=best[1], skin_excess_mm=best[2])))
    passes = 0
    for p in range(REPAIR_PASSES):
        changed = False
        passes = p + 1
        # (round 8: the top clips' holds come from their key poses: the repair adds and lengthens none there)
        for step in (("skin", "lower", "grips", "face") if top else
                     ("skin", "lower", "grips", "gaps", "face_rung", "lower_face_rung", "face", "chest")):
            s0 = snapshot()
            what, extended = [], []
            try:
                if step == "lower":
                    # round 8 (the brief's section 1.8): the hips lower 4 mm where skin is over 2 mm in (a knee rising
                    # into the rung above, which stepping back alone pushes further in)
                    ts = [t for t, w in v.get("other", {}).items() if any(e.startswith("skin") for e in w)]
                    for t in ts:
                        for u in range(max(0, t - F(0.1)), min(pl.n, t + F(0.1) + 1)):
                            if u not in pl.fixed:
                                pl.dz[u] -= 0.004 * L.smoothstep(1.0 - abs(u - t) / float(F(0.1) + 1))
                    if ts:
                        what.append("hips lower 4 mm round f%s" % C.runs([t in set(ts) for t in range(pl.n)])[:6])
                elif step == "chest":
                    # round 8 (the brief's section 6.1, lever 1): the chest less curled toward the rungs where the face
                    # comes under 2 cm: the body's lean 2 degrees less there
                    ts = [t for t, w in v.get("other", {}).items() if any(e.startswith("face") for e in w)]
                    for t in ts:
                        for u in range(max(0, t - F(0.1)), min(pl.n, t + F(0.1) + 1)):
                            if u not in pl.fixed:
                                pl.lean[u] = max(0.0, pl.lean[u] - math.radians(2.0) * L.smoothstep(
                                    1.0 - abs(u - t) / float(F(0.1) + 1)))
                    if ts:
                        what.append("the chest 2 deg less curled round f%s" % C.runs([t in set(ts) for t in
                                                                                      range(pl.n)])[:6])
                elif step in ("face_rung", "lower_face_rung"):
                    ts = []
                    for t, w in v.get("other", {}).items():
                        if not any(e.startswith("face") for e in w):
                            continue
                        fc = SU.face_clearance(BODY, sp, skin.points(sk.world(pl.final[t])), (0.0,))
                        if fc["rung"][0] < SU.FACE_FAIL and fc["rung"][0] <= min(
                                [fc["rail"][0]] + [v_[0] for v_ in fc["hand"].values()]):
                            ts.append(t)
                    for t in ts:
                        for u in range(max(0, t - F(0.1)), min(pl.n, t + F(0.1) + 1)):
                            if u not in pl.fixed:
                                if step == "lower_face_rung":
                                    pl.dz[u] -= 0.004 * L.smoothstep(1.0 - abs(u - t) / float(F(0.1) + 1))
                                else:
                                    pl.dx[u] -= 0.004 * L.smoothstep(1.0 - abs(u - t) / float(F(0.1) + 1))
                    if ts:
                        what.append("hips %s 4 mm only for rung-face frames f%s" % (
                            "lower" if step == "lower_face_rung" else "back",
                            C.runs([t in set(ts) for t in range(pl.n)])[:6]))
                elif step in ("skin", "face"):
                    ts = [t for t, w in v.get("other", {}).items()
                          if any(e.startswith("skin" if step == "skin" else "face") for e in w)]
                    for t in ts:
                        for u in range(max(0, t - F(0.1)), min(pl.n, t + F(0.1) + 1)):
                            if u not in pl.fixed:
                                pl.dx[u] -= 0.004 * L.smoothstep(1.0 - abs(u - t) / float(F(0.1) + 1))
                    if ts:
                        what.append("hips back 4 mm round f%s" % C.runs([t in set(ts) for t in range(pl.n)])[:6])
                elif step == "grips":
                    for k_, rows in v["failing"].items():
                        key, ci = k_.split()[0], int(k_.split()[1])
                        c = pl.con[key][ci] if ci < len(pl.con[key]) else None
                        if c is None or c["kind"] not in GRIPS or not key.endswith("_hand"):
                            continue
                        if c["a"] <= 0 or c["b"] >= pl.n - 1 or c.get("keep_a") or c.get("keep_b"):
                            continue         # (a hold running on into the neighbouring clip is never trimmed:
                            #                   r7dev1's trim of one put 201 mm into climb_off_bottom's join)
                        a, b = held_of(pl, key, c)
                        fts = [r[0] for r in rows[:-1]]
                        tail = [t for t, k2, kd, kk in v["R2"]
                                if k2 == key and kd == c["kind"] and kk == c.get("k") and a <= t <= b]
                        if not tail:
                            continue
                        if max(tail) >= b - F(T_CLOSE):
                            c["b"] -= F(T_CLOSE)
                        elif min(tail) <= a + F(T_CLOSE):
                            c["a"] += F(T_CLOSE)
                        else:
                            continue
                        what.append("%s %s trimmed to f%d-%d (failing f%s)" % (key, c["kind"], c["a"], c["b"], fts))
                    for key in pl.con:
                        pl.con[key] = [c for c in pl.con[key] if held_of(pl, key, c)[0] <= held_of(pl, key, c)[1] or
                                       c["kind"] not in GRIPS]
                elif step == "gaps":
                    gap = sorted(set(v["R1"]) | {b + 1 for b, _, _ in v["R3"]})
                    for t0, t1 in C.runs([t in set(gap) for t in range(pl.n)]):
                        best_c = None
                        for x in RIG.SIDES:
                            lst = sorted(pl.con[x + "_hand"], key=lambda c: c["a"])
                            for i, c in enumerate(lst):
                                if c["kind"] in GRIPS and t0 - F(0.6) <= c["b"] < t1 + F(T_OPEN) + 1:
                                    nxt = lst[i + 1]["a"] if i + 1 < len(lst) else pl.n
                                    nb = min(t1 + F(T_OPEN) + 1, nxt - F(T_MOVE) - 1, pl.n - 1)
                                    nb = min(nb, holdable_to(pl, x, c, c["b"] + 1, nb))   # (round 7: in reach)
                                    if nb > c["b"] and (best_c is None or c["b"] > best_c[0]["b"]):
                                        best_c = (c, nb, x)
                        if best_c is not None:
                            c, nb, x = best_c
                            what.append("%s hand %s extended f%d -> f%d across the gap f%d-%d" % (x, c["kind"], c["b"],
                                                                                                  nb, t0, t1))
                            c["b"] = nb
                            extended.append((x + "_hand", c))
                if not what:
                    continue
                finish()
                v2 = verify_plan(pl, places)
                sc2 = score(v2)
                jm = (pl.join_corr.get("join") or {}).get("final_move_mm", 0.0)
                j0 = (s0["join"].get("join") or {}).get("final_move_mm", 0.0)
                # round 8 (the brief's section 7, Grok round 7): kept when the failing frames go down, or stay the same
                # with less skin past the 2 mm line in all (mm summed over frames); never a deeper worst skin nor a new
                # kind of failure; a join over its line doesn't block a change that leaves it no worse, but a change
                # that takes a join over 2 cm or makes an over-line join worse is refused; an added or lengthened hold
                # must pass its six tests on every frame it covers (round 7 kept a change only when the failing frames
                # fell, and threw away a pass that took the deepest skin from 6.94 to 3.67 mm)
                better = sc2[0] < best[0] or (sc2[0] == best[0] and sc2[2] < best[2] - 0.01)
                new_kind = fail_kinds(v2) - fail_kinds(v)
                join_ok = jm <= 20.0 or jm <= j0 + 0.01
                holds_ok = all(not [t for t, k2, kd, kk in v2["R2"] if k2 == key and kd == c["kind"] and
                                    kk == c.get("k") and held_of(pl, key, c)[0] <= t <= held_of(pl, key, c)[1]]
                               for key, c in extended)
                keep = better and sc2[1] <= best[1] + 0.05 and not new_kind and join_ok and holds_ok
                hist.append(dict(pass_=p + 1, step=step, changes=what, bad_frames=sc2[0], deepest_mm=sc2[1],
                                 skin_excess_mm=sc2[2], new_kinds=sorted(new_kind), kept=keep))
                if keep:
                    best, v, changed = sc2, v2, True
                else:
                    restore(s0)
            except Exception:  # noqa: BLE001
                hist.append(dict(pass_=p + 1, step=step, error=traceback.format_exc()[-600:]))
                restore(s0)
        if not changed:
            break
    left = dict(bad_frames=v["bad_frames"][:40], R1=C.runs([t in set(v["R1"]) for t in range(pl.n)])[:8],
                other={t: w for t, w in v.get("other", {}).items() if w})
    hist.append(dict(left=dict(bad_frames=len(v["bad_frames"]), deepest_mm=v["deepest"][0],
                               skin_excess_mm=round(v.get("skin_excess_mm", 0.0), 2), passes=passes)))
    pl.repair = dict(history=hist, left=left, passes=passes)
    log("repair", pl.name, hist[0], hist[-1], [h for h in hist[1:-1]])
    return pl.repair


def self_check(pl, places=(0.0,)):
    v = verify_plan(pl, places)
    other = {t: w for t, w in v.get("other", {}).items() if w}
    pl.verify = dict(R1=len(v["R1"]), R2=len(v["R2"]), R3=len(v["R3"]), R4=len(v["R4"]), deepest_mm=v["deepest"],
                     failing=v["failing"], R1_frames=C.runs([t in set(v["R1"]) for t in range(pl.n)])[:8],
                     R3_list=v["R3"][:8], R4_frames=C.runs([t in set(v["R4"]) for t in range(pl.n)])[:8],
                     other_frames=len(other), other_first=dict(list(other.items())[:12]),
                     bad_frames=len(v["bad_frames"]),
                     finished=not v["bad_frames"])
    # (round 7: a fit is finished when nothing is left; otherwise it still exports and logs what is left, per frame)
    log("self-check", pl.name, "finished" if pl.verify["finished"] else "NOT finished",
        {k: pl.verify[k] for k in ("R1", "R2", "R3", "R4", "deepest_mm", "R1_frames", "R3_list", "R4_frames",
                                   "other_frames", "bad_frames", "other_first")})
    if pl.verify["failing"]:
        log("   failing supports", pl.name, pl.verify["failing"])
    return pl.verify


# ------------------------------------------------------------------------------------------------ solve all
PLANS = {}
# round 8: --only CLIP,CLIP solves just those transitions (with both loops, which their joins need) for a quicker
# development run; the export then holds only the clips solved
ONLY = set(C.opt("--only").split(",")) if C.opt("--only") else None
for fam in ("up", "down"):
    t1 = time.time()
    PLANS[LOOP[fam]] = loop_plan(fam)
    log("solved loop", LOOP[fam], "in %.1f s" % (time.time() - t1), PLANS[LOOP[fam]].join_corr, PLANS[LOOP[fam]].notes)
for nm in (KIND["start_bottom"], KIND["end_bottom"]):
    if ONLY and nm not in ONLY:
        continue
    t1 = time.time()
    fam = chain[nm]["family"]
    PLANS[nm] = transition_plan(nm, fam, PLANS[LOOP[fam]])
    log("solved", nm, "in %.1f s" % (time.time() - t1), PLANS[nm].join_corr, PLANS[nm].notes)
for nm in (KIND["end_top"], KIND["start_top"]):
    if ONLY and nm not in ONLY:
        continue
    t1 = time.time()
    fam = chain[nm]["family"]
    PLANS[nm] = top_plan(nm, fam, PLANS[LOOP[fam]])
    log("solved", nm, "in %.1f s" % (time.time() - t1), PLANS[nm].join_corr, PLANS[nm].notes)
ORDER = [nm for nm in ORDER if nm in PLANS]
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
                rail_holds=getattr(pl, "rail_holds", None), top=getattr(pl, "top_info", None),
                beats=getattr(pl, "beats", None), verify=getattr(pl, "verify", None),
                repair=getattr(pl, "repair", None), capture_head_tilt=getattr(pl, "cap_tilt", None),
                wrist_target_moves=getattr(pl, "wrist_target_moves", None),
                wrist_rescues=getattr(pl, "wrist_rescues", None))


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
# round 8 (the brief's section 1.6): the transitions' frames as solved before their joins' ramps, beside the clips under
# the run's tag; each transition's join_json carries this file's hash, so the check measures against this run's frames
PREJOIN_FILE = C.out("%s-climb-prejoin%s.json" % (CH["name"], SFX))
C.write_json(PREJOIN_FILE, dict(clips_file=C.rel(C.out("%s-climb%s.glb" % (CH["name"], SFX))), fps=FPS,
                                joins={nm: prejoin_json(PLANS[nm].prejoin) for nm in ORDER
                                       if getattr(PLANS[nm], "prejoin", None)}))
PREJOIN_SHA = sha256_of(PREJOIN_FILE)
log("wrote", C.rel(PREJOIN_FILE), "sha256", PREJOIN_SHA[:12])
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
    # round 7: each frame's time in the capture (the clip may be cut or lengthened), the capture's own head tilt on it,
    # and a transition's correction into its loop (the check fails it over 2 cm or under 10 frames)
    ex["source_time_json"] = json.dumps([round(v, 4) for v in getattr(pl, "src_t", [t / FPS for t in range(pl.n)])])
    if getattr(pl, "cap_tilt", None):
        ex["head_ref_json"] = json.dumps([round(v, 2) for v in pl.cap_tilt])
    ex["retarget_json"] = json.dumps(RETARGET, sort_keys=True)      # (round 8: the retarget tied to the run)
    if "join" in pl.join_corr:
        ex["join_json"] = json.dumps(dict(pl.join_corr["join"], prejoin_sha256=PREJOIN_SHA if getattr(
            pl, "prejoin", None) else None))
    if getattr(pl, "beats", None):
        ex["beats_json"] = json.dumps(pl.beats)
        ex["key_poses_json"] = json.dumps(getattr(pl, "key_poses", []))
    if c["kind"] in ("end_top", "start_top"):
        ex["built_from"] = ("round 8: the %s from key poses (the hands on the rails above the roof sliding with the "
                            "body, one limb moving at a time), the capture's %s giving the standing pose" % (
                                "step-off" if fam == "up" else "step-on", c["source"]))
        ex["top_keys_json"] = json.dumps(pl.top_info.get("keys", []))
        ex["rail_holds_json"] = json.dumps(pl.rail_holds)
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
# round 7 (Grok round 6): a tagged run writes the clips, the trellis, the fit's numbers and its work file under tagged
# names only, so it never overwrites the untagged files (publish_final.py --final copies a tagged run's to the usual
# names in local/out/)
glb = C.out("%s-climb%s.glb" % (CH["name"], SFX))
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_animations=True,
                          export_animation_mode="ACTIONS", export_force_sampling=True, export_yup=True,
                          export_anim_slide_to_zero=True, export_extras=True)
log("exported", C.rel(glb), os.path.getsize(glb), "bytes")
coll, tobjs = L.build_trellis(sp)
tg = C.out("test-trellis%s.glb" % SFX)
L.export_trellis(tg, tobjs, sp)
log("exported", C.rel(tg), os.path.getsize(tg), "bytes")
bpy.ops.wm.save_as_mainfile(filepath=C.out("work", "fit%s.blend" % SFX))
report["seconds"] = round(time.time() - T0, 1)
report["step_on"] = STEP_ON
C.write_json(C.out("climb-fit%s.json" % SFX), report)
log.done()
