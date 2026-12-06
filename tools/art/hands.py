"""Natural, living hands for Aetherwild's characters on Tripo rig v3.0 (15 finger bones per hand).

The user's words (docs/decisions.md), which this module serves:
  "When working on the rigging, movements and skeleton of the characters make sure to do their hands/finger as
  well / its important to look real and interact with the environment around them. / Also, the hands and
  fingers should have a natural bend or curve in them, like a natural human. Nobody's hands are perfectly
  straight all the time. That's forced. Where a natural curve is, where a natural resting point of the hand sits"

What it gives (Blender 5.2, run headless with --factory-startup; tools/art/character_kit.py imports it):

  rig = analyze(arm, final_height)   Measures both hands from the skeleton and the skinned mesh: each finger's
                                     joint centres, segment lengths and thickness, the palm, and each joint's
                                     flexion and spread axes (checked by turning each bone a little and seeing
                                     that the fingertip moves toward the palm). Works for any rig-v3.0 hand size.
  fix_pivots(arm, final_height)      Moves the finger joints to where the knuckles are (into the palm when a
                                     rig puts them out in the fingers) and mirrors them between the hands.
  fix_weights(arm, rig)              Cleans the hand's skin weights: coincident vertices (glTF's split copies)
                                     get one set of weights, stray weight from other fingers is moved to the
                                     finger's own bones, and the four fingers' joint creases are re-blended
                                     for the least stretch (_relax_hand_weights). Returns a report.
  check_twin_weights(arm, meshes)    Stops a build whose coincident skin vertices would tear apart.
  apply(arm, action, behavior=None, rig=rig)
                                     Bakes finger rotation keys (and, for contacts, the wrist) into an action, on
                                     the action's own key times: a natural base hand shape, overlapping secondary
                                     motion driven by the hand's real motion in that action (the fingers follow a
                                     fraction of a second behind), a slow living drift, kept-and-cleaned mocap
                                     finger motion where the clip has it, and contact shapes (flat press, clap,
                                     bar grip, chalk pinch, ground). Cyclic clips stay seamless (first frame ==
                                     last frame). The behaviour comes from BEHAVIORS by action name, or is worked
                                     out automatically for unknown actions. Besides the fingers it changes:
                                     the upper arms, by the keep-out turn (clear_body, below) and by the clap
                                     meet (a few degrees where clapping palms would miss); the hand bones, for
                                     palm_forward behaviours (the push); the forearm twist bones, which take a
                                     share of the wrist's twist (keeping the hand where it was).
  clear_body(arm, action, rig=rig)   Keeps each hand out of the character's own body, clothes and props (the
                                     Skywright's satchel, Rafi's pocketed oil can and brush, the hair, a raised
                                     knee) and above the ground by turning the upper arm at the shoulder by the
                                     least that clears the hand, eased in and out: the arm rests against the
                                     bag instead of passing into it. apply() runs it (behaviour clear=False
                                     turns it off; clear_sides keeps it to some arms: the chalk actions turn
                                     the left arm only). Returns what it changed.
  body_sinking(arm, action, rig=rig) How deep each hand sinks into the rest of the character (cm), for checks.
  add_pose_actions(arm, rig)         Short finger-only clips for engines to layer on any body clip with a finger
                                     mask: hand_relaxed, hand_open, hand_soft_fist, hand_grip, hand_flat_press,
                                     hand_pinch, hand_point, hand_cup. Returns the new actions.
  add_sockets(arm, rig)              Adds L/R_PalmSocket and L/R_PinchSocket bones (see Sockets below).

Anatomy the poses follow (degrees; MCP = knuckle, PIPJ = middle joint, DIP = end joint):
  relaxed  index 20/30/12, middle 25/35/15, ring 30/40/17, pinky 35/45/20 (the finger cascade); thumb slightly
           flexed and turned toward the palm, its pad beside the index finger's middle segment; small spread,
           a little more at the pinky; fingers converge slightly as they curl. Never a straight finger.
  limits   MCP flexion <= 90, PIPJ <= 100, DIP <= 80; hyperextension only at the MCP and only under pressure
           (<= 15); spread only at the MCP; no sideways bend at PIPJ/DIP and no twist along a finger (the mocap's
           twists and side bends are removed).
  Left and right hands differ by a few degrees, and no two fingers move in lockstep.

Sockets: non-deforming bones with no skin weights, parented to the hand bones, for props and hand IK.
  L_PalmSocket, R_PalmSocket   head at the centre of the palm's skin surface (in the bind pose).
  L_PinchSocket, R_PinchSocket head where the thumb, index and middle fingertips meet in hand_pinch
                               (the middle of a held chalk stick or bead).
  Axes in Blender (bone space):  +Y (head to tail): PalmSocket along the hand toward the middle fingertip;
                                 PinchSocket along the held stick, pointing out of the fingertips.
                                 +Z: out of the palm (the side a held object is on).
                                 +X = Y x Z: toward the thumb side on the right hand, the little-finger side
                                 on the left hand (the hands are mirror images).
  Axes in the exported glTF:    the same: Blender's glTF exporter keeps each bone's local axes as its
                                 node's local axes (checked 2026-10-26 by exporting and comparing), so the
                                 socket node's +Y points toward the fingertips (PalmSocket) or out along the
                                 held stick (PinchSocket), its +Z out of the palm, its +X = Y x Z. A prop
                                 made with its length along +Y and its top along +Z sits right when parented
                                 to the socket with no offset. The exporter lists the sockets among the
                                 skin's joints (with no weights, so they move nothing); they are only kept
                                 while the export writes all bones (export_def_bones off, the default).

Usage from tools/art/character_kit.py, after `actions = list(bpy.data.actions)` and make_push, before the NLA
tracks (the chalk lines only for a character with tools/art/gestures.py's chalk actions, in the order
gestures.py documents):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import hands
    hands.fix_pivots(arm, final_height=args.height)
    rig = hands.analyze(arm, final_height=args.height)
    hands.fix_weights(arm, rig)
    for act in actions:                            # Tripo's clips and the push
        hands.apply(arm, act, rig=rig)
    # import gestures
    # gestures.CHALK.update(hands.chalk_spec(rig))
    # chalk = gestures.make_chalk_actions(arm, height=args.height)
    # for act in chalk:                            # (their keep-out turns the left arm only: BEHAVIORS)
    #     hands.apply(arm, act, rig=rig)
    # actions += chalk
    actions += hands.add_pose_actions(arm, rig)
    hands.add_sockets(arm, rig)
    hands.check_twin_weights(arm, meshes)          # before export
Tripo's keys are 30 frames a second apart; set the scene to 30 fps (scene.render.fps = 30, fps_base = 1)
before importing, or the exporter's whole-frame samples miss each loop's last key and loops pop at the seam.

Changes 2026-11-02 (hands fix round 4: the lead's rulings H1-H14 on the round-4 critics' findings):
  H1, the climb's release (anat-r4-1, motion4-1): a palm planted on the ledge lets go over LEDGE_RELEASE_F
    frames from the pose it has reached, instead of holding on and snapping off; as it lifts, the knuckles bend
    back a little and peel off last, the index first (PEEL_MCP_DEG, PEEL_MCP_MIN, _peel_weights); while a hand
    lets go, every finger bone turns at most RELEASE_STEP_MAX a frame (_release_slew, _finger_groups,
    RELEASE_TAIL_F). The clap's fingers flatten over CLAP_LEAD_S before the palms meet (_lead, the first clap's
    wrapping round the loop's seam) and open over CLAP_RELEASE_S. New check: finger_motion_check (every finger
    bone, thumbs included: steps over FINGER_STEP_MAX, lone pops, second differences over FINGER_JERK_MAX, the
    release window RELEASE_CHECK_F).
  H2, the fall's planted left arm (anat-r3-5, contact-r4-4, contact-r4-5, motion4-2): each way a hand lies on
    the ground has its own wrist range (GROUND_WRIST; the lim argument of _wrist_goal, _wrist_cost,
    _best_swivel and _plan_excess, weighed by PLANT_LIM_WEIGHT); a held arm's elbow swing is one eased path, one
    way, at most GROUND_HELD_RATE a frame (_swivel_path_held, HELD_SWIVEL_EASE, with an approach ramp before the
    hold); the plan models every arm skin vertex with the forearm's twist (ARM_SKIN_STEP 1, _arm_skin_at's tw)
    and lays a forearm that rests on the ground at GROUND_ARM_REST_M (GROUND_REST_WAYS, ARM_REST_COST,
    ARM_FLOOR_HARD, GROUND_ARM_ROOM_M 0.4 mm); last, _ground_forearm_rest measures the real forearm skin and
    nudges the elbow (GROUND_FORE_*) so it rests in GROUND_FORE_BAND, without the swing turning back more than
    GROUND_FORE_BACK, counting the forearm as down from the first held frame within GROUND_FORE_LAND of the
    band's top (every frame handed to _arm_pass, the frames it does not nudge kept as they are: given only the
    nudged ones, it had left the fall's left arm unkeyed and still over f0-f41); a falling hand's bend against
    its forearm goes smoothly from where it starts turning to the way it lands to where it is over its spot
    (_ground_approach_wrist: the turn in world space and the elbow's swing had not kept step, the left wrist
    bending up to 78 deg toward the palm at f46-f47), only as far as keeps the landing shape's skin
    GROUND_APPROACH_ROOM_M above the ground (turned about the wrist without that, the left hand went 28.8 mm
    into it the frame before it landed); the head turns off the planted arms at the neck (_ground_head_clear, _turn_neck,
    GROUND_HEAD_ARM_M, GROUND_HEAD_ARM_MAX); the plant search tests the arm's skin against the hair counted
    solid (PLANT_ARM_HAIR_SOLID), and in a fall the head and collarbone passes after the planting test the
    whole arm that way too, shoulder cap included (clear_body's arm_solid; the bracing right arm swung past the
    head at f42-f49, its cap up to 12 mm in the hair, S3 deform-r3-3). New
    check: hand_hair_check(parts="arm") (ARM_HAIR_MAX_MM).
  H3, full-skin contact (contact-r4-1, -2, -3): the keep-out tests every hand vertex and the forearm's last
    CLEAR_FOREARM_M against the body, clothes and props as the contact critic's full-skin probe does
    (_keep_model, _surface_topo, _depths with a confirming ray), keeping CLEAR_PAD_M of room (CLEAR_TOL_M,
    CLEAR_ARM_W 0.5, CLEAR_MAX_DEG 35, _keep_dk). A falling hand's way down onto its spot bows out from the
    waist by the least that keeps its sleeve's end within PLANT_BODY_TOL_M of the body (GROUND_BULGE_M,
    GROUND_BULGE_BONE, _plan_body_depth with _body_surfaces, _arm_cuff_mask and PLANT_BODY_*): the keep-out
    leaves a planting hand's frames alone, and straight, the fall's bracing right arm laid its sleeve 27-30 mm
    into the coat at f50. New check: hand_body_check (HAND_BODY_MAX_MM 3 and HAND_BODY_NEAR_M, HAND_BODY_RAY_M).
  H4, the idle (motion4-3): a calm clip's keep-out (behaviour clear_slow) is one way per hand for the whole clip
    and changes slowly (CLEAR_SLOW_S, CLEAR_SLOW_RATE_M, _slow_sizes). New check: idle_arm_check
    (IDLE_STEP_MAX_DEG, IDLE_SPEED_RATIO).
  H5, Rafi's wrists (deform-r4-1): the wrist blend is two-sided, a hand share too far below its cap is raised
    to it (WRIST_BLEND_RAISE_TOL), over a wider zone (WRIST_BLEND_WIDTH_M 0.015).
  H7, the climb's legs (motion3-2): one ease per foot plant on the ledge top, no plant within LEDGE_EVENT_GAP_F
    frames of another (_space_stands), and between its stands each leg bone's acceleration is held to
    LEG_ACC_RATIO times the clip's plus LEG_ACC_FLOOR (_leg_accel_limit, _rotvec, LEG_ACC_ITERS).
  H8, the push (contact-r4-12): the elbows open to WALL_ELBOW (WALL_ELBOW_COST), the face aims WALL_FACE_M behind
    the wall (WALL_FACE_COST, WALL_SEARCH_STEPS; a goal the push's lean does not let it meet); only the arms
    and hands change.
  H13, the fall's settle: each boot keeps the clip's own height near the ground (GROUND_BOOT_NEAR_M,
    GROUND_BOOT_STEP_M) and the knees stay hinges (_limb_mats_hinge, _arm_pass's hinge). New check: knee_check
    (KNEE_SIDE_MAX, KNEE_JOLT_MAX, and the boots' drops).
  H14, the S3s: the run's two wrists swing alike about the same bend (BEHAVIORS["run"]'s wrist_even,
    _damp_wrist_flex's even; Tripo's run holds the right wrist bent back about 20 deg more than the left,
    anat-r2-4); a looping clip's body seam is spread over 0.4 of the clip, 8 to 20 frames (_close_body_loop; the
    run's 10-frame spread doubled its bones' acceleration at the seam, motion4-5).
  character_kit.py runs the new checks on every clip and prints them (README, Rebuild). H6 (the grip), H10 (the
  chalk tray, gestures.py), H11 (the glove repaint, character_kit.py) and H12 (the climb's height) change
  nothing here.

Changes 2026-11-05 (hands fix round 4, ruling H3's last cases):
  apply runs the keep-out once more at its end, on the skin as it then is (CLEAR_AFTER_PASSES): the forearm
    twist keyed after the keep-out moved the run's left forearm 1.9 mm into the coat (f29), and coat skin
    carrying a little of the arm's weight followed the jump's turned right arm, leaving its fist 2.0 mm in at
    f35 after three passes that each planned it clear. A side deeper in the room kept round the body than the
    keep-out aims for is turned out again while each pass helps; a pass that leaves it deeper is undone.
  The chalk actions' keep-out turns the left arm only (BEHAVIORS clear_sides; apply's clear_sides): with it off,
    Rafi's left hand rested 0.8 mm into his thigh as he bent to the chalk tray. The right hand, which holds the
    chalk on its strokes, is left alone as before. character_kit.py and gestures.py no longer pass clear=False.

Changes 2026-11-05 (hands fix round 5: the round-5 critics' S2s, and S3s as ruling H14 asks):
  contact-r5-2, the fall's right thumb through the left forearm: the other arm's hand and forearm are an obstacle
    (_lower_arm_model; _other_arm_raw takes them as the contact critics do). The fall's plant search keeps each
    way down and landing PLANT_OTHER_ROOM_M off the other arm as planned (_arm_skin_split's parts, _plan_arm_at,
    _plan_other_depth, PLANT_OTHER_W, PLANT_OTHER_TOL_M, GROUND_OTHER_COST, GROUND_PLAN_BLENDS, GROUND_BULGE_WAYS;
    the approach turn is one plan shared by the search and the pass, _approach_turns, _plan_approach), and the
    last pass but one keeps every free hand OTHER_CLEAR_PAD_M off the other arm on the skin as it finally is
    (_other_arm_clear: the fingers, the approach turn and the twist baked after the plan put the right thumb
    6.6 mm into the left forearm at f52; the right arm turns out at the shoulder there, eased over
    OTHER_CLEAR_EASE_F frames). hand_body_check counts it (other, HAND_OTHER_MAX_MM; BEHAVIORS' other_arm, off
    for the clap, where the palms meet on purpose).
  contact-r5-1, fingers in the chalk tray: the hand's skin is kept TRAY_ROOM_M over the tray's block outside the
    chalk's hole (_tray_box from the action's chalk_tray_box_m, _tray_room, _tray_fingers, TRAY_EASE_F,
    TRAY_NEAR_M), the fingers a hold leaves free curl in FREE_CURL_LEAD_S ahead of the closing ones, and
    hand_body_check's tray (HAND_TRAY_MAX_MM) fails any skin inside it.
  deform-r4-1, Rafi's wrist hinge: add_wrist_loops cuts one more edge loop round each forearm (WRIST_LOOP_M,
    WRIST_LOOP_RADIUS_M, WRIST_LOOP_ARM_W; character_kit.py --wrist-loop) and fix_weights(wrist_loop=) gives it
    and its neighbours WRIST_LOOP_SHARES (_wrist_loop_share, _wrist_blend_weights' loop, WRIST_LOOP_TOL). New
    check: wrist_ring_check (WRIST_RING_NEAR_M, WRIST_RING_BAND_M, WRIST_RING_ZONE_M, WRIST_RING_BEFORE_M,
    WRIST_RING_MIN, WRIST_RING_JOINT; _wrist_ring_model), the deformation critics' outline measure.
  motion5-1 and deform-r5-1, the fall's settle: the re-solved knee's pole is the clip's knee's own offset from the
    clip's hip-to-ankle line, so the knee keeps the clip's direction and the thigh its roll as the hips drop.
    knee_check adds the knee's direction (_knee_dir, KNEE_DIR_MAX, KNEE_DIR_STEP), the thigh's roll against the
    pelvis (_thigh_roll, THIGH_ROLL_MAX) and the crotch's skin (_crotch_model, _crotch_frame, CROTCH_W,
    CROTCH_SHORT_MIN, CROTCH_FLIPS_MORE).
  anat-r5-1, the chalk hand hanging from the wrist: gestures.py (the hand's turn blended against the forearm).
  S3s: motion3-7, idle's fingers in lockstep: mocap clips get part of the ripple (STAGGER_SCALE mocap 0.6) and
    each finger its own share of the clip's motion, slowly swelling and fading (MOCAP_VARY, MOCAP_WOBBLE,
    MOCAP_WOBBLE_S). anat-r3-8, idle's still left wrist: a slow drift (BEHAVIORS["idle"] wrist_drift,
    _wrist_drift, WRIST_DRIFT_S). anat-r5-3 and anat-r5-4, the jump's and the run's wrist flicks: a free wrist's
    jerks are spread over the frames round them (_smooth_wrists, _wrist_jerks, WRIST_JERK_AIM, WRIST_JERK_ITERS;
    BEHAVIORS' wrist_smooth, on where no contact or clap holds the hands), and the new wrist_motion_check fails
    one over WRIST_JERK_MAX. anat-r3-7, the waving wrists bent back too far: greet_01 and wave_goodbye_01 bend
    back at most 35 deg (wrist_ext).
"""
import collections
import itertools
import math
import zlib

import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

DIGITS = ("Thumb", "Index", "Mid", "Ring", "Pinky")
FINGERS = DIGITS[1:]
SIDES = ("L", "R")
POSE_NAMES = ("relaxed", "open", "soft_fist", "grip", "flat_press", "pinch", "point", "cup")
SOCKETS = ("PalmSocket", "PinchSocket")

# Joint limits (degrees). Spread is measured from the hand's long axis in the palm plane, + toward the thumb.
LIM = dict(mcp=(-15.0, 90.0), pip=(0.0, 100.0), dip=(0.0, 80.0), spread=(-25.0, 25.0),
           t_mcp=(-5.0, 60.0), t_ip=(0.0, 80.0), t_cf=(-30.0, 55.0), t_ca=(-25.0, 60.0), t_cr=(-35.0, 50.0))
THUMB_TWIN = 0.3     # _thumb_contact: cost per (10 degrees)^2 of each thumb parameter away from the other hand's
THUMB_MARGIN = 5.0   # degrees the thumb's base stays inside its limits (a thumb pinned on a limit looks locked)
PRESS_THUMB_MARGIN = 1.0   # pressed flat on a surface, the thumb's base goes nearer its limits, and its
# pressed flat, the thumb lies out along the surface this many degrees from the hand's long axis (_thumb_spread):
# with no target the two hands' solves found 12 and 45 degrees (Skywright), both on the plane
PRESS_THUMB_SPREAD = (28.0, 32.0)
PRESS_THUMB_LIM = dict(t_cf=(-40.0, 55.0), t_ca=(-40.0, 60.0))   # metacarpal back into the palm's plane
# "No finger is ever perfectly straight": outside a press every joint keeps at least the open hand's softest
# bend (MCP 5, PIPJ 10, DIP 5), and the end joint at least DIP_TIE of the middle joint, so an opening hand never
# goes flat at the fingertips while its middle joints are still bent.
MIN_FLEX = dict(mcp=5.0, pip=10.0, dip=5.0, t_mcp=5.0, t_ip=8.0)
DIP_TIE = 0.45
PRESS_MIN = dict(mcp=-12.0, pip=2.0, dip=1.0, t_mcp=-5.0, t_ip=2.0)  # under pressure (a palm on a surface): the
                                                                     # MCP may hyperextend, the middle and end
                                                                     # joints lie almost flat on the surface

# Convergence of curling fingers toward the thumb's base (degrees the flexion axis is tilted)
CONVERGE = dict(Index=0.0, Mid=2.0, Ring=4.0, Pinky=7.0)
# Secondary motion: natural frequency (Hz) and gain per finger, and how it spreads over MCP, PIPJ, DIP
SEC_FREQ = dict(Thumb=3.6, Index=3.4, Mid=3.15, Ring=2.95, Pinky=2.75)
SEC_GAIN = dict(Thumb=0.35, Index=0.75, Mid=0.9, Ring=1.0, Pinky=1.15)
SEC_JOINT = (0.45, 0.8, 1.0)
SEC_ZETA = 0.62
SEC_A0 = 3.0       # body heights / s^2 at which the drive starts to saturate
SEC_DEG = 3.0      # degrees of finger lag per (body height / s^2), before saturation
# Per-digit delay (seconds) of the overlapping action and of every change of hand shape, so no two fingers
# move in lockstep: the index leads and each finger further out follows about a frame later (0.035 s at
# 30 fps), a ripple across the hand; within each finger the middle and end joints trail the knuckle
# (JOINT_LAG, seconds), so a curl rolls from the knuckle to the tip. Each finger's spring also has its own
# frequency, within SEC_FREQ_SPREAD of its SEC_FREQ.
RIPPLE = dict(Thumb=0.03, Index=0.0, Mid=0.035, Ring=0.07, Pinky=0.105)
JOINT_LAG = (0.0, 0.035, 0.06)
SEC_FREQ_SPREAD = 0.12
STAGGER_SCALE = dict(mocap=0.6, clap=0.35, ground=0.8)    # share of RIPPLE applied to a mode's changes of shape
                                                         # (default 1). 2026-11-05 (motion3-7): mocap was 0, on
                                                         # the view that the idle's capture moves each finger on
                                                         # its own; its index, middle and ring moved as one block
                                                         # (neighbour curl-rate r 0.97-0.996, index-to-little lag 0)
MOCAP_VARY = 0.15   # (2026-11-05, motion3-7) a mocap hand's fingers each keep the clip's own motion at their own
                    # share, within this either way of the behaviour's keep (picked once per finger and hand)
MOCAP_WOBBLE = 0.35   # (2026-11-05, motion3-7) and that share swells and fades by this much either way, slowly, each
                      # finger over its own MOCAP_WOBBLE_S seconds (whole swings over a looping clip) from its own
                      # phase: the ripple and MOCAP_VARY alone left the idle's index-middle and middle-ring curl
                      # rates at r 0.97-0.99 (a delay under a frame, or a fixed share, barely changes how alike two
                      # rates are); the critics asked under 0.95
MOCAP_WOBBLE_S = dict(Thumb=3.3, Index=2.9, Mid=3.7, Ring=4.6, Pinky=5.3)
# A hand's press on a surface (the press floors and thumb limits, _limit) comes in and goes out digit by digit:
# each digit hears it RIPPLE x max(the mode's stagger, PRESS_RIPPLE_MIN) late, plus PRESS_RIPPLE_S, so the
# index lets go first and the little finger last, over about 6-8 frames with the plant's own ease.
PRESS_RIPPLE_MIN = 1.0
PRESS_RIPPLE_S = dict(Thumb=0.02, Index=0.0, Mid=0.0, Ring=0.0, Pinky=0.0)
# The fingers take a contact's weight (how far the palm really rests on its surface, which can change in a frame
# or two: a palm landing on a ledge after reaching over its lip, or leaving it as the body rises past its
# reach) eased over this many seconds either way of it, never below it (_dilate): a hand flattens as it comes
# down onto a surface and relaxes after it lifts off, instead of snapping into and out of the pressed shape.
PRESS_EASE_S = 0.2
# How hard each finger takes part in a pressing hand's pulse (push, climb): not all the same.
PULSE_GAIN = dict(Thumb=0.0, Index=0.9, Mid=1.0, Ring=1.15, Pinky=1.25)
GROUND_TURN_LEAD_S = 0.25   # seconds before a falling hand comes near the ground that it starts turning to the
                            # way it lands (smoothly from the way the clip holds it then)
GROUND_LEAD_S = 0.25   # seconds: a hand coming down onto the ground is flat this long before its palm lands, so
                       # no fingertip still curled under goes into the ground

# What each action's hands do. Modes per hand: relaxed, open, soft_fist, flat_press, pinch, grip, auto (open
# when the hand is raised and moving fast, relaxed otherwise), raise_open (open whenever raised), clap (palms
# flatten as they meet; with both hands in clap mode the upper arms are also turned a degree or two at each
# clap so the skin of the two hands really touches, see _clap_meet; meet=False switches that off), ground
# (brace while falling, press flat on the ground once down), mocap (keep and clean
# the clip's own finger motion around the relaxed shape), mocap_grip (the clip's own grip timing, mapped onto a
# clean open hand and a clean bar grip). sec = secondary motion strength, alive = slow drift strength,
# cyclic = the clip loops (first frame must equal last), wrist = "palm_forward" turns the palms to face a
# surface in front, keep = how much of the clip's own finger motion to keep on top of the base, clear = turn
# the arms so the hands stay out of the character's own body, clothes and props (clear_body; default
# CLEAR_BODY), meet = close the gap between clapping palms (default: on when both hands are in clap mode),
# other_arm = the other arm's hand and forearm is an obstacle to each hand (a falling hand's way down keeps
# PLANT_OTHER_ROOM_M off it, and hand_body_check counts a hand in it; default on, off where the hands touch on
# purpose: the clap; 2026-11-05, contact-r5-2).
BEHAVIORS = {
    # Skywright (Tripo presets) and Rafi's v3.0 clips
    "walk": dict(L="relaxed", R="relaxed", sec=1.0, alive=0.6, cyclic=True),
    "run": dict(L="soft_fist", R="soft_fist", sec=0.6, alive=0.3, cyclic=True, swivel=15.0, wrist_even=(-5.0, 6.0)),
    "idle": dict(L="mocap", R="mocap", sec=0.6, alive=0.0, cyclic=True, keep=1.0, clear_slow=1.0,
                 wrist_drift=dict(L=(3.0, 1.5))),
    "turn": dict(L="relaxed", R="relaxed", sec=1.0, alive=0.5, cyclic=False),
    "jump": dict(L="auto", R="auto", sec=0.9, alive=0.3, cyclic=False, swivel=15.0, wrist_damp=(0.5, 7.5)),
    "fall": dict(L="ground", R="ground", sec=0.8, alive=0.4, cyclic=False, contact="ground"),
    "climb": dict(L="mocap_grip", R="mocap_grip", sec=0.8, alive=0.0, cyclic=True, keep=0.5, contact="ledge",
                  ledge=1.335),
    "push": dict(L="flat_press", R="flat_press", sec=0.2, alive=0.35, cyclic=True, contact="wall", pulse=(2.0, 3.0)),
    # Rafi's clips retargeted from rig v1.0 (no finger keys of their own)
    "cheer": dict(L="auto", R="auto", sec=1.0, alive=0.5, cyclic=True, arm_solid=True),
    "clap": dict(L="clap", R="clap", sec=0.8, alive=0.4, cyclic=True, wrist_ext=40.0, other_arm=False),
    # greet_01 raises the right hand and wave_goodbye_01 (seated) the left one in Rafi's file; raise_open on
    # both hands opens whichever hand rises and leaves the other relaxed
    # (2026-11-05, anat-r3-7) the waving wrist bends back at most 35 deg against the forearm (Tripo's clips bend
    # it 59 deg from rest in greet_01, 50 in wave_goodbye_01; the forearm and elbow carry the wave)
    "greet_01": dict(L="raise_open", R="raise_open", sec=1.0, alive=0.5, cyclic=False, wrist_ext=35.0,
                     arm_solid=True),
    "look_around": dict(L="relaxed", R="relaxed", sec=0.8, alive=1.0, cyclic=True),
    "standing_relax": dict(L="relaxed", R="relaxed", sec=0.8, alive=1.0, cyclic=True),
    "victory_celebration": dict(L="auto", R="auto", sec=1.0, alive=0.5, cyclic=True, arm_solid=True),
    "wave_goodbye_01": dict(L="raise_open", R="raise_open", sec=1.0, alive=0.8, cyclic=True, wrist_ext=35.0),
    # Rafi chalking tally marks on the board with his right hand (gestures.py). The keep-out turns the left arm
    # only (clear_sides): the right hand's turn could pull the chalk off its strokes, while the left hand, hanging
    # by his thigh as he bends down to the tray, rested 0.8 mm into it with the keep-out off (2026-11-05).
    # ends="idle": both hands start and end on the idle's first frame, the right one closing into the pinch
    # during the reach and opening on the way back (the action's chalk_pinch_s, see _ease_ends).
    "chalk_mark": dict(L="relaxed", R="pinch", sec=0.5, alive=0.6, cyclic=False, clear_sides=("L",), ends="idle"),
    "chalk_cross": dict(L="relaxed", R="pinch", sec=0.5, alive=0.6, cyclic=False, clear_sides=("L",), ends="idle"),
    "chalk_write": dict(L="relaxed", R="pinch", sec=0.5, alive=0.6, cyclic=False, clear_sides=("L",), ends="idle"),
    # (2026-12-06) Rafi's chalk station beside the board (gestures.make_station_actions): he takes the chalk once
    # (chalk_take: from the idle's first frame to the ready pose, the pinch closing at the tray), waits with it
    # (chalk_hold, a loop that starts and ends on the ready pose), makes each mark from the ready pose and back
    # (chalk_mark_01 .. _10) and puts it back (chalk_put: from the ready pose to the idle's first frame, the pinch
    # opening at the tray). ends=(start, end): the hands start on the first one's first frame and end on the second
    # one's (_ease_ends), so the clips follow each other with no step in the fingers; apply chalk_hold first, since
    # the others start or end on its first frame. Same keep-out as the chalk rows above (the left arm only).
    "chalk_take": dict(L="relaxed", R="pinch", sec=0.5, alive=0.6, cyclic=False, clear_sides=("L",),
                       ends=("idle", "chalk_hold")),
    "chalk_hold": dict(L="relaxed", R="pinch", sec=0.5, alive=0.6, cyclic=True, clear_sides=("L",)),
    "chalk_put": dict(L="relaxed", R="pinch", sec=0.5, alive=0.6, cyclic=False, clear_sides=("L",),
                      ends=("chalk_hold", "idle")),
}
for _i in range(1, 11):
    BEHAVIORS["chalk_mark_%02d" % _i] = dict(L="relaxed", R="pinch", sec=0.5, alive=0.6, cyclic=False, clear_sides=("L",),
                                             ends=("chalk_hold", "chalk_hold"))
STATION_CLIPS = ["chalk_hold", "chalk_take"] + ["chalk_mark_%02d" % _i for _i in range(1, 11)] + ["chalk_put"]
DEFAULT_BEHAVIOR = dict(L="auto", R="auto", sec=1.0, alive=0.6, cyclic=None)
# Digits that close on a held object in a mode: their overlapping motion and drift are scaled by HOLD_DAMP so
# the fingertips stay on the object (the ring and little fingers of a chalk hold still move freely).
HOLDING = {"pinch": ("Thumb", "Index", "Mid"), "grip": DIGITS}
HOLD_DAMP = 0.15
# Clap contact. _clap_face: a closest approach of the two palm centres under CLAP_FIND hand spans (the hand's
# skin from the wrist to the middle fingertip, Hand.span) is a clap. _clap_meet: a closest approach of the two
# hands' skin under CLAP_NEAR hand spans is a clap; at that moment their closest skin vertices are brought to
# CLAP_GAP_M metres apart (touching, not sinking in), easing in and out over CLAP_WINDOW_S seconds (less when
# claps follow each other faster). Both measure in spans because a knuckle pivot moved into the palm
# (fix_pivots) shortens hand_len: measured in it, two of the 56 claps in Rafi's clap went uncounted.
CLAP_FIND = 0.8
CLAP_NEAR = 0.3
CLAP_GAP_M = 0.0008
CLAP_WINDOW_S = 0.12
CLAP_TURN = 30.0     # degrees the plane two clapping palms meet in may turn from square to the line between them
CLAP_SWIVEL = 60.0   # degrees a clapping arm's elbow may swing about the shoulder-to-wrist line
CLAP_KEEP_S = 0.6    # seconds: claps closer than this keep the hands turned toward each other between them
CLAP_TURN_EASE_S = 0.2   # seconds over which that turn eases in before the first clap and out after the last
CLAP_RAMP = (0.6, 1.3)   # palm-to-palm distances (hand thicknesses) over which clapping fingers go from their
                         # open shape to the clap shape: they soften as soon as the palms part
CLAP_RELEASE_S = 0.1     # seconds the clap shape takes to fade after the palms part (2026-11-02: was 0.06, the
                         # fingers opened at 8-10 deg a frame and stopped dead)
CLAP_LEAD_S = 0.15       # seconds before the palms meet over which the fingers start to flatten, the first clap's
                         # wrapping round the loop's seam (ruling H1: a 4-6 frame ease-in; the clip's first frames
                         # flattened the fingers in two)
CLAP_HAND_LAG_S = 0.034  # the right hand's fingers follow the left's this much later
CLAP_FLOOR = dict(mcp=3.0, pip=8.0, dip=4.0)   # the natural bend a clapping hand keeps at the clap itself
CLAP_VARY = 3.0          # degrees each finger's bend at a clap may differ (per hand, per finger)
CLAP_SOFT = 0.3          # share of the relaxed hand in a clapping hand's open shape between claps
CLAP_EXT = 35.0          # degrees a clapping wrist bends back at most where the arm can take the rest
CLAP_EXT_DIFF = 12.0     # degrees the two clapping wrists' backward bends may differ before it costs
CLAP_LEAN_MAX = 15.0     # degrees the plane two clapping palms meet in may lean back from the press plane's (_clap_fit)
CLAP_LEAN_STEP = 0.5     # degrees between the leans tried
CLAP_FIT_M = 0.001       # metres the fingers or thumb may stand beyond the palm toward the other hand at a clap


# ============================================================================================ small math
def _rot(axis, deg):
    return Matrix.Rotation(math.radians(deg), 3, axis)


def _basis(cols):
    m = Matrix((cols[0], cols[1], cols[2])).transposed()  # columns
    return m


def _smoothstep(a, b, x):
    if b == a:
        return 1.0 if x >= b else 0.0
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def _clamp(x, lo, hi):
    return lo if x < lo else hi if x > hi else x


def _hash01(*parts):
    """Deterministic number in [0, 1) from names, for per-finger phases and per-side offsets."""
    return (zlib.crc32("|".join(str(p) for p in parts).encode()) & 0xFFFFFF) / float(0x1000000)


def _signed_angle(u, v, axis):
    """Angle (deg) turning u into v about axis, after projecting both onto the plane normal to axis."""
    a = axis.normalized()
    pu = u - a * u.dot(a)
    pv = v - a * v.dot(a)
    if pu.length < 1e-9 or pv.length < 1e-9:
        return 0.0
    return math.degrees(math.atan2(a.dot(pu.cross(pv)), pu.dot(pv)))


def _seg_seg(p1, q1, p2, q2):
    """Closest distance between segments p1q1 and p2q2."""
    d1, d2, r = q1 - p1, q2 - p2, p1 - p2
    a, e, f = d1.dot(d1), d2.dot(d2), d2.dot(r)
    if a <= 1e-12 and e <= 1e-12:
        return r.length
    if a <= 1e-12:
        s, t = 0.0, _clamp(f / e, 0.0, 1.0)
    else:
        c = d1.dot(r)
        if e <= 1e-12:
            t, s = 0.0, _clamp(-c / a, 0.0, 1.0)
        else:
            b = d1.dot(d2)
            den = a * e - b * b
            s = _clamp((b * f - c * e) / den, 0.0, 1.0) if den > 1e-12 else 0.0
            t = (b * s + f) / e
            if t < 0.0:
                t, s = 0.0, _clamp(-c / a, 0.0, 1.0)
            elif t > 1.0:
                t, s = 1.0, _clamp((b - c) / a, 0.0, 1.0)
    return ((p1 + d1 * s) - (p2 + d2 * t)).length


def _seg_line(p, q, c, u):
    """Closest distance between segment pq and the infinite line through c along unit u (exact: seen
    along u the line is a point, and the distance is the 2D distance from that point to the segment)."""
    a = p - c
    b = q - c
    a = a - u * a.dot(u)
    b = b - u * b.dot(u)
    d = b - a
    l2 = d.length_squared
    t = 0.0 if l2 < 1e-18 else _clamp(-a.dot(d) / l2, 0.0, 1.0)
    return (a + d * t).length


def _nelder_mead(f, x0, step, iters=400, tol=1e-7):
    n = len(x0)
    pts = [list(x0)]
    for i in range(n):
        x = list(x0)
        x[i] += step[i]
        pts.append(x)
    vals = [f(p) for p in pts]
    for _ in range(iters):
        order = sorted(range(n + 1), key=lambda k: vals[k])
        pts = [pts[k] for k in order]
        vals = [vals[k] for k in order]
        if abs(vals[-1] - vals[0]) < tol:
            break
        cen = [sum(p[i] for p in pts[:-1]) / n for i in range(n)]
        xr = [cen[i] + (cen[i] - pts[-1][i]) for i in range(n)]
        fr = f(xr)
        if fr < vals[0]:
            xe = [cen[i] + 2 * (cen[i] - pts[-1][i]) for i in range(n)]
            fe = f(xe)
            pts[-1], vals[-1] = (xe, fe) if fe < fr else (xr, fr)
        elif fr < vals[-2]:
            pts[-1], vals[-1] = xr, fr
        else:
            xc = [cen[i] + 0.5 * (pts[-1][i] - cen[i]) for i in range(n)]
            fc = f(xc)
            if fc < vals[-1]:
                pts[-1], vals[-1] = xc, fc
            else:
                for k in range(1, n + 1):
                    pts[k] = [pts[0][i] + 0.5 * (pts[k][i] - pts[0][i]) for i in range(n)]
                    vals[k] = f(pts[k])
    k = min(range(n + 1), key=lambda j: vals[j])
    return pts[k], vals[k]


# ============================================================================================ rig analysis
class Digit:
    """One finger or thumb of one hand, measured in the armature's rest space."""


class Hand:
    """One hand: frame, palm and digits, in the armature's rest space."""


class Rig:
    """Both hands of one armature, plus scale facts."""


def _skinned_meshes(arm):
    out = []
    for o in bpy.data.objects:
        if o.type == "MESH" and any(m.type == "ARMATURE" and m.object == arm for m in o.modifiers):
            out.append(o)
    return out


def _rest_vertices(arm, meshes, names):
    """Rest positions (armature space, Nx3) and per-name weight arrays for all skinned vertices."""
    inv = arm.matrix_world.inverted()
    pos, weights = [], {n: [] for n in names}
    for o in meshes:
        me = o.data
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        m = np.array(inv @ o.matrix_world)
        pos.append(co @ m[:3, :3].T + m[:3, 3])
        gidx = {g.index: g.name for g in o.vertex_groups if g.name in weights}
        arrs = {n: np.zeros(len(me.vertices)) for n in names}
        for v in me.vertices:
            for g in v.groups:
                nm = gidx.get(g.group)
                if nm:
                    arrs[nm][v.index] = g.weight
        for n in names:
            weights[n].append(arrs[n])
    P = np.concatenate(pos) if pos else np.zeros((0, 3))
    W = {n: (np.concatenate(v) if v else np.zeros(0)) for n, v in weights.items()}
    return P, W


def _ring_centre(P, wa, wb, fallback):
    sel = (wa >= 0.15) & (wb >= 0.15) & (wa + wb >= 0.75)
    if int(sel.sum()) >= 6:
        return Vector(P[sel].mean(axis=0))
    return fallback.copy()


def _radius(P, sel, a, b):
    if int(sel.sum()) < 4:
        return (b - a).length * 0.35
    A, B = np.array(a), np.array(b)
    ab = B - A
    t = np.clip(((P[sel] - A) @ ab) / max(1e-12, ab @ ab), 0, 1)
    d = np.linalg.norm(P[sel] - (A + t[:, None] * ab), axis=1)
    return float(np.median(d))


# A wrist with too few edge loops (2026-11-05, deform-r4-1). Rafi's forearms from Tripo have one ring of skin
# 16-24 mm before the wrist joint and the next 2-8 mm past it, nothing between, so a wrist bent well back hinges on
# one of those two rings whatever the weights: with the hand's share on the first at 0.12-0.16 the forearm ran
# straight into one sharp corner at the joint (review 4); raised to 0.36-0.44 (ruling H5's two-sided blend) the
# corner moved up the arm, a pinched neck 2 cm before the wrist (review 5: that ring kept 0.53-0.57 of its radius at
# greet_01 f56/f59). add_wrist_loops cuts one more loop round each forearm WRIST_LOOP_M before the joint, in the
# build before the weight fix (character_kit.py --wrist-loop); the new vertices take their neighbours' weights and
# texture coordinates where the cut crosses each edge, and fix_weights then gives the loop and its neighbours the
# hand shares of WRIST_LOOP_SHARES instead of the gradual step (_wrist_blend_weights): the bend shared out over
# two edge loops, each a gentler corner.
WRIST_LOOP_M = 0.008
WRIST_LOOP_RADIUS_M = 0.045   # the cut reaches this far from the forearm's axis (its skin, not what hangs past it)
WRIST_LOOP_ARM_W = 0.5        # and takes faces whose corners all carry at least this much of the side's hand and
                              # forearm weight


def add_wrist_loops(arm, final_height, at_m=WRIST_LOOP_M, meshes=None, verbose=True):
    """Cut one edge loop round each forearm at_m metres (final size) before the wrist joint, square to the
    forearm, through the faces whose corners all carry at least WRIST_LOOP_ARM_W of that side's hand and forearm
    weight within WRIST_LOOP_RADIUS_M of its axis (see WRIST_LOOP_M). The new vertices take their weights and
    texture coordinates (and every other vertex and face-corner value) interpolated where the cut crosses each
    edge, as Blender's bisect does. Run it before fix_pivots, analyze and fix_weights (pass at_m on to
    fix_weights as wrist_loop). Returns a note."""
    import bmesh
    meshes = meshes or _skinned_meshes(arm)
    inv = arm.matrix_world.inverted()
    zs = []
    for o in meshes:
        M = inv @ o.matrix_world
        co = np.empty(len(o.data.vertices) * 3)
        o.data.vertices.foreach_get("co", co)
        P = co.reshape(-1, 3) @ np.array(M)[:3, :3].T + np.array(M)[:3, 3]
        zs.append(P[:, 2])
    z = np.concatenate(zs) if zs else np.zeros(1)
    mpu = final_height / max(1e-9, float(z.max() - z.min()))
    B = arm.data.bones
    deform = {b.name for b in B if b.use_deform}
    notes = []
    for s in SIDES:
        hd_n, fa_n = f"{s}_Hand", f"{s}_Forearm"
        if hd_n not in B or fa_n not in B:
            continue
        arm_set = {hd_n} | {f"{s}_{d}{i}" for d in DIGITS for i in (1, 2, 3)} | {
            n for n in deform if n.startswith(fa_n)}
        w0 = B[hd_n].head_local
        ax = (w0 - B[fa_n].head_local).normalized()
        c = w0 - ax * (at_m / mpu)
        n_new = 0
        for o in meshes:
            me = o.data
            M = inv @ o.matrix_world
            Mi = M.inverted()
            names = {g.index: g.name for g in o.vertex_groups}
            bm = bmesh.new()
            bm.from_mesh(me)
            dl = bm.verts.layers.deform.active
            if dl is None:
                bm.free()
                continue

            def ok(v):
                ws = {names.get(k): w for k, w in v[dl].items() if names.get(k) in deform and w > 1e-6}
                tot = sum(ws.values())
                if tot <= 0.0 or sum(w for n, w in ws.items() if n in arm_set) / tot < WRIST_LOOP_ARM_W:
                    return False
                d = M @ v.co - w0
                return (d - ax * d.dot(ax)).length * mpu <= WRIST_LOOP_RADIUS_M

            def side_of(v):
                return (M @ v.co - c).dot(ax)

            region = [f for f in bm.faces if all(ok(v) for v in f.verts)
                      and min(side_of(v) for v in f.verts) < 0.0 < max(side_of(v) for v in f.verts)]
            if not region:
                bm.free()
                continue
            geom = list({e for f in region for e in f.edges}) + region + list({v for f in region for v in f.verts})
            no = (Mi.to_3x3().inverted().transposed() @ ax).normalized()
            before = len(bm.verts)
            bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-9, plane_co=Mi @ c, plane_no=no, clear_inner=False,
                                   clear_outer=False)
            n_new += len(bm.verts) - before
            bm.to_mesh(me)
            me.update()
            bm.free()
        notes.append(f"{s} {n_new} vertices in a loop {at_m * 1000:.0f} mm before the wrist joint")
    msg = "wrist loops: " + ", ".join(notes)
    if verbose:
        print("HANDS", msg)
    return msg


PIVOT_RATIO = 1.4        # a finger's first segment (knuckle to middle joint) at least this many times its middle one
PIVOT_MAX_M = 0.006      # metres: the most a knuckle pivot is moved toward the wrist
KNUCKLE_ZONE_MIN_M = 0.002   # a knuckle pivot moved further than this gets a bend zone in fix_weights (_knuckle_zone)
_PIVOT_MOVES = {}        # armature name -> {first finger bone: (head before the move, head after)}, from fix_pivots
MIRROR_TOL_M = 0.001     # metres: hand skins that are mirror images within this (median) get mirrored finger joints


def fix_pivots(arm, final_height=None, meshes=None, verbose=True, palm_share=None, max_m=None):
    """Finger joints where a hand's skin bends, before anything is measured or baked. Tripo's auto-rig can
    place the two hands' finger joints differently on a mirror-symmetric skin (Rafi: up to 0.75 cm, the left
    middle knuckle out in the finger), and leave a knuckle's pivot out past where the finger really starts,
    so the first segment is hardly longer than the middle one (a real one is about one and a half times as
    long). Where the hand skins are mirror images (within MIRROR_TOL_M), each finger joint goes to the mean
    of its own place and its mirrored twin's, so both hands bend in the same places; then each knuckle
    (Index1..Pinky1 head) whose first segment is under PIVOT_RATIO times the middle one moves along its
    bone toward the wrist, into the palm, until it is (at most PIVOT_MAX_M). palm_share (character_kit's
    --knuckles): also until the first segment is at least this share of the wrist-to-knuckle length, and
    max_m then caps the move instead of PIVOT_MAX_M. A Tripo hand whose pivots sit at the finger webs bends
    there, a long flat back of the hand with hooked fingers (Rafi: first segments 17-23% of wrist to knuckle,
    a child's are about 40%); fix_weights then gives each moved knuckle a bend zone (_knuckle_zone). The hand
    bones stay as they are. Returns a report."""
    meshes = meshes or _skinned_meshes(arm)
    bones = arm.data.bones
    names = [f"{s}_{d}{i}" for s in SIDES for d in DIGITS for i in (1, 2, 3)]
    if any(n not in bones for n in names):
        return "fix_pivots: not a rig with 15 finger bones a hand"
    P, Wt = _rest_vertices(arm, meshes, [f"{s}_Hand" for s in SIDES] + names)
    if not len(P):
        return "fix_pivots: no skin"
    zmin, zmax = float(P[:, 2].min()), float(P[:, 2].max())
    mpu = (final_height / (zmax - zmin)) if final_height else arm.matrix_world.to_scale().z
    ymid = 0.5 * (float(P[:, 1].max()) + float(P[:, 1].min()))

    def mir(v):
        return Vector((v.x, 2.0 * ymid - v.y, v.z))

    hand_w = {s: sum(Wt[n] for n in [f"{s}_Hand"] + [f"{s}_{d}{i}" for d in DIGITS for i in (1, 2, 3)]) for s in SIDES}
    A, Bv = P[hand_w["L"] >= 0.5], P[hand_w["R"] >= 0.5]
    sym = False
    if len(A) > 50 and len(Bv) > 50:
        kd = KDTree(len(Bv))
        for i, x in enumerate(Bv):
            kd.insert(Vector(x), i)
        kd.balance()
        dist = sorted(kd.find(mir(Vector(x)))[2] for x in A)
        sym = dist[len(dist) // 2] * mpu <= MIRROR_TOL_M
    heads = {n: bones[n].head_local.copy() for n in names}
    tails = {n: bones[n].tail_local.copy() for n in names}
    notes = []
    if sym:
        moved = 0.0
        for d in DIGITS:
            for i in (1, 2, 3):
                l, r = f"L_{d}{i}", f"R_{d}{i}"
                for store in (heads, tails):
                    m = (store[l] + mir(store[r])) * 0.5
                    moved = max(moved, (m - store[l]).length, (mir(m) - store[r]).length)
                    store[l], store[r] = m, mir(m)
        notes.append(f"finger joints mirrored between the hands (moved up to {moved * mpu * 100:.2f} cm)")
    else:
        notes.append("hand skins are not mirror images: finger joints left where they are")
    record = _PIVOT_MOVES.setdefault(arm.name, {})
    # the two hands' mean wrist-to-knuckle length per finger, taken before any knuckle moves, so mirrored hands
    # stay mirrored
    palm = {d: 0.5 * sum((heads[f"{x}_{d}1"] - bones[f"{x}_Hand"].head_local).length for x in SIDES)
            for d in FINGERS}
    for d in FINGERS:
        for s in SIDES:
            n1, n2, n3 = (f"{s}_{d}{i}" for i in (1, 2, 3))
            seg1, seg2 = (heads[n2] - heads[n1]).length, (heads[n3] - heads[n2]).length
            want = PIVOT_RATIO * seg2 - seg1
            if palm_share:
                want = max(want, palm_share * palm[d] - seg1)
            need = min(want, (max_m if palm_share and max_m else PIVOT_MAX_M) / mpu)
            if need * mpu < 0.0005:
                continue
            old_head = heads[n1].copy()
            heads[n1] = heads[n1] - (tails[n1] - heads[n1]).normalized() * need
            record[n1] = (old_head, heads[n1].copy())
            notes.append(f"{n1} {need * mpu * 100:.2f} cm into the palm")
    view = bpy.context.view_layer
    keep_active = view.objects.active
    for o in view.objects:
        o.select_set(False)
    arm.select_set(True)
    view.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    for n in names:
        b = eb[n]
        if (b.head - heads[n]).length < 1e-9 and (b.tail - tails[n]).length < 1e-9:
            continue
        roll = b.roll
        b.use_connect = False
        b.head = heads[n]
        b.tail = tails[n]
        b.roll = roll
    bpy.ops.object.mode_set(mode="OBJECT")
    view.objects.active = keep_active
    msg = "fix_pivots: " + "; ".join(notes)
    if verbose:
        print("HANDS", msg)
    return msg


def analyze(arm, final_height=None, meshes=None, verbose=True):
    """Measure both hands of a rig-v3.0 armature. final_height: the character's standing height in metres
    (character_kit's --height); if None, the armature object's current scale is taken as final."""
    meshes = meshes or _skinned_meshes(arm)
    bones = arm.data.bones
    rig = Rig()
    rig.arm_name = arm.name
    names = []
    for s in SIDES:
        names.append(f"{s}_Hand")
        names += [f"{s}_{d}{i}" for d in DIGITS for i in (1, 2, 3)]
    P, Wt = _rest_vertices(arm, meshes, names)
    if len(P):
        zmin, zmax = float(P[:, 2].min()), float(P[:, 2].max())
    else:
        zmin, zmax = 0.0, max(b.head_local.z for b in bones)
    rig.height_units = zmax - zmin
    if final_height:
        rig.m_per_unit = final_height / rig.height_units
    else:
        rig.m_per_unit = arm.matrix_world.to_scale().z
    rig.final_height = rig.height_units * rig.m_per_unit
    rig.ground_z = zmin
    rig.hands = {}
    report = []
    for s in SIDES:
        h = Hand()
        h.side = s
        hb = bones[f"{s}_Hand"]
        h.bone = hb.name
        h.origin = hb.head_local.copy()
        mid1, idx1, pin1 = (bones[f"{s}_{d}1"].head_local for d in ("Mid", "Index", "Pinky"))
        h.along = (mid1 - h.origin).normalized()
        across = idx1 - pin1
        h.radial = (across - h.along * across.dot(h.along)).normalized()
        h.normal = h.along.cross(h.radial) if s == "L" else h.radial.cross(h.along)
        tip = bones[f"{s}_Thumb3"].tail_local
        if (tip - h.origin).dot(h.normal) < 0:  # the thumb sits on the palm side of the knuckle plane
            h.normal = -h.normal
            report.append(f"{s}: palm normal flipped by the thumb check")
        h.hand_len = (mid1 - h.origin).length
        h.B = hb.matrix_local.copy()
        # palm surface: the palm-side extent of the hand's own vertices between wrist and knuckles
        wh = Wt[f"{s}_Hand"]
        sel = wh >= 0.6
        if int(sel.sum()) > 20:
            rel = P[sel] - np.array(h.origin)
            u = rel @ np.array(h.along)
            nn = rel @ np.array(h.normal)
            rr = rel @ np.array(h.radial)
            core = (u > 0.25 * h.hand_len) & (u < 0.95 * h.hand_len)
            h.palm_level = float(np.percentile(nn[core], 95)) if core.any() else 0.25 * h.hand_len
            h.back_level = float(np.percentile(nn[core], 5)) if core.any() else -0.25 * h.hand_len
            h.palm_radial = (float(np.percentile(rr[core], 5)), float(np.percentile(rr[core], 95))) if core.any() else (-0.4 * h.hand_len, 0.4 * h.hand_len)
        else:
            h.palm_level, h.back_level = 0.25 * h.hand_len, -0.25 * h.hand_len
            h.palm_radial = (-0.4 * h.hand_len, 0.4 * h.hand_len)
        h.digits = {}
        for d in DIGITS:
            g = Digit()
            g.name = d
            g.bones = [f"{s}_{d}{i}" for i in (1, 2, 3)]
            bs = [bones[n] for n in g.bones]
            g.heads = [b.head_local.copy() for b in bs]
            g.B = [b.matrix_local.to_3x3() for b in bs]
            w1, w2, w3 = (Wt[n] for n in g.bones)
            # Joint centres: the bone heads. Tripo's auto-rig puts the finger bones on each finger's centre
            # line (checked against the mesh: within about 1 mm on the Skywright), while the finger segments
            # are too short and low-poly for a reliable centre line of their own.
            j0, j1, j2 = (x.copy() for x in g.heads)
            s3 = w3 >= 0.5
            dd = (bs[2].tail_local - bs[2].head_local).normalized()
            if int(s3.sum()) >= 4:
                proj = (P[s3] - np.array(j2)) @ np.array(dd)
                tipc = j2 + dd * float(proj.max())
            else:
                tipc = bs[2].tail_local.copy()
            g.joints = [j0, j1, j2]
            g.tip = tipc
            g.radius = [_radius(P, w1 >= 0.5, j0, j1), _radius(P, w2 >= 0.5, j1, j2), _radius(P, s3, j2, tipc)]
            g.lengths = [(j1 - j0).length, (j2 - j1).length, (tipc - j2).length]
            g.dirs = [(j1 - j0).normalized(), (j2 - j1).normalized(), (tipc - j2).normalized()]
            if d == "Thumb":
                _setup_thumb(h, g)
            else:
                _setup_finger(h, g)
            h.digits[d] = g
        _palm_map(h, P, wh)
        # the hand's size by its skin, from the wrist to the middle fingertip: unlike hand_len (wrist to the
        # middle knuckle's pivot) it doesn't change when fix_pivots moves a knuckle into the palm
        h.span = (h.digits["Mid"].tip - h.origin).length
        # neighbouring fingers' segment gaps in the bind pose (fingers that touch there may touch posed)
        h.rest_gap = {}
        for a, b in zip(FINGERS[:-1], FINGERS[1:]):
            pa = h.digits[a].joints + [h.digits[a].tip]
            pb = h.digits[b].joints + [h.digits[b].tip]
            h.rest_gap[(a, b)] = [_seg_seg(pa[i], pa[i + 1], pb[i], pb[i + 1]) for i in range(3)]
        # palm centre on the skin surface
        mcps = [h.digits[d].joints[0] for d in FINGERS]
        knuckle_mid = sum(mcps, Vector()) / 4
        base = h.origin + (knuckle_mid - h.origin) * 0.55
        h.palm_centre = base + h.normal * (palm_height(h, base) - (base - h.origin).dot(h.normal))
        rig.hands[s] = h
        report.append(
            f"{s}: hand {h.hand_len * rig.m_per_unit * 100:.1f} cm, palm level {h.palm_level * rig.m_per_unit * 100:.1f} cm, "
            + ", ".join(f"{d} {sum(h.digits[d].lengths) * rig.m_per_unit * 100:.1f} cm r{h.digits[d].radius[1] * rig.m_per_unit * 100:.2f}" for d in DIGITS)
            + " | rest " + ", ".join(f"{d} {h.digits[d].rest[0]:.0f}/{h.digits[d].rest[2]:.0f}/{h.digits[d].rest[3]:.0f} s{h.digits[d].rest[1]:.0f}" for d in FINGERS)
        )
        moved = [f"{d} {h.digits[d].rest_bones[2]:.0f}/{h.digits[d].rest_bones[3]:.0f}" for d in FINGERS
                 if h.digits[d].rest_bones[2] < -2.0 or h.digits[d].rest_bones[3] < -2.0]
        if moved:
            report.append(f"{s}: bind-pose bones bend backwards at the middle/end joints ({', '.join(moved)} deg); "
                          "counted at the knuckles, where the skin shows it")
    _verify_axes(arm, rig, report)
    rig.report = report
    rig.cache = {}
    if verbose:
        print(f"HANDS analyze {arm.name}: height {rig.final_height:.3f} m ({rig.height_units:.3f} units)")
        for line in report:
            print("HANDS  ", line)
    return rig


def _palm_map(h, P, wh, nu=7, nr=5):
    """The palm's skin height (toward the palm side, from the wrist axis) on a grid over the palm, so
    fingertips can rest in the hollow of the palm without going through the thenar or hypothenar pads."""
    L = h.hand_len
    h.map_u = (0.0, 1.0 * L)
    h.map_r = (h.palm_radial[0], h.palm_radial[1])
    grid = [[None] * nr for _ in range(nu)]
    sel = wh >= 0.35
    if int(sel.sum()) > 20:
        rel = P[sel] - np.array(h.origin)
        u = rel @ np.array(h.along)
        r = rel @ np.array(h.radial)
        n = rel @ np.array(h.normal)
        du = (h.map_u[1] - h.map_u[0]) / nu
        dr = (h.map_r[1] - h.map_r[0]) / nr
        for i in range(nu):
            for j in range(nr):
                ua, ra = h.map_u[0] + du * i, h.map_r[0] + dr * j
                m = (u >= ua) & (u < ua + du) & (r >= ra) & (r < ra + dr) & (n > 0)
                if int(m.sum()) >= 2:
                    grid[i][j] = float(np.percentile(n[m], 90))
    filled = [(i, j) for i in range(nu) for j in range(nr) if grid[i][j] is not None]
    for i in range(nu):
        for j in range(nr):
            if grid[i][j] is None:
                if filled:
                    k = min(filled, key=lambda c: (c[0] - i) ** 2 + (c[1] - j) ** 2)
                    grid[i][j] = grid[k[0]][k[1]]
                else:
                    grid[i][j] = h.palm_level
    h.palm_grid = grid


def palm_height(h, x):
    """Palm skin height (units, toward the palm side of the wrist axis) under a rest-space point."""
    rel = x - h.origin
    nu, nr = len(h.palm_grid), len(h.palm_grid[0])
    fu = (rel.dot(h.along) - h.map_u[0]) / (h.map_u[1] - h.map_u[0]) * nu - 0.5
    fr = (rel.dot(h.radial) - h.map_r[0]) / (h.map_r[1] - h.map_r[0]) * nr - 0.5
    fu, fr = _clamp(fu, 0.0, nu - 1.0), _clamp(fr, 0.0, nr - 1.0)
    i0, j0 = int(fu), int(fr)
    i1, j1 = min(i0 + 1, nu - 1), min(j0 + 1, nr - 1)
    tu, tr = fu - i0, fr - j0
    g = h.palm_grid
    return ((g[i0][j0] * (1 - tr) + g[i0][j1] * tr) * (1 - tu) + (g[i1][j0] * (1 - tr) + g[i1][j1] * tr) * tu)


def _setup_finger(h, g):
    d0 = g.dirs[0]
    a = d0.cross(h.normal).normalized()             # flexion axis: turning about +a moves the tip toward the palm
    m = a.cross(d0).normalized()                    # the finger's own palm-side direction
    c = CONVERGE[g.name]
    # tilt the flexion axis so curling fingers converge toward the thumb's base (sign found by trying it)
    E0 = _basis((a, d0, m))
    test = _rot(m, 10.0) @ a
    curl = _rot(test, 60.0) @ d0
    sgn = 1.0 if (curl - d0).dot(h.radial) > ((_rot(a, 60.0) @ d0) - d0).dot(h.radial) else -1.0
    g.E = _rot(m, sgn * c) @ E0
    g.Et = g.E.transposed()
    # spread: + toward the thumb side. In the basis (x=a, y=d, z=m) a turn about +z moves the finger toward -a.
    g.spread_sign = 1.0 if (-a).dot(h.radial) > 0 else -1.0
    meta = (g.joints[0] - h.origin).normalized()
    g.rest = [
        _signed_angle(meta, g.dirs[0], a),                       # MCP flexion
        0.0,                                                     # spread from the hand axis (below)
        _signed_angle(g.dirs[0], g.dirs[1], a),                  # PIPJ
        _signed_angle(g.dirs[1], g.dirs[2], a),                  # DIP
    ]
    # spread measured as + toward radial: angle from along to d about the palm normal, sign fixed to radial
    sp = _signed_angle(h.along, g.dirs[0], h.normal)
    probe = _rot(h.normal, 5.0) @ h.along
    g.rest[1] = sp if (probe - h.along).dot(h.radial) > 0 else -sp
    # A bind pose whose bones bend a finger backwards at its middle or end joint has a joint centre placed
    # off the finger's axis while the skin there is straight (Rafi's index and middle fingers: bones at
    # -12 to -14 deg, the mesh straight in an X-ray render): count that bend at the knuckle instead, so the
    # joint angles describe the finger as it looks.
    g.rest_bones = list(g.rest)
    back = min(0.0, g.rest[2]) + min(0.0, g.rest[3])
    if back < 0.0:
        g.rest = [g.rest[0] + back, g.rest[1], max(0.0, g.rest[2]), max(0.0, g.rest[3])]


def _setup_thumb(h, g):
    t1 = (g.joints[1] - g.joints[0]).normalized()       # metacarpal
    t2 = g.dirs[1]                                       # proximal phalanx
    beta = math.radians(22.0)
    p0 = (-h.radial * math.cos(beta) + h.normal * math.sin(beta))
    p = (p0 - t2 * p0.dot(t2)).normalized()              # pad direction (where the thumb curls to)
    a = t2.cross(p).normalized()                         # hinge axis for the thumb's MCP and IP
    g.pad = p
    g.Eh = _basis((a, t2, a.cross(t2).normalized()))
    g.Eht = g.Eh.transposed()
    # CMC basis: x1, t1 (metacarpal), z1 (palm side)
    z1 = (h.normal - t1 * h.normal.dot(t1)).normalized()
    x1 = t1.cross(z1).normalized()
    g.Ec = _basis((x1, t1, z1))
    g.Ect = g.Ec.transposed()

    # signs found by trying small turns
    def moved(axis_local, deg, vec):
        M = g.Ec @ _rot(Vector(axis_local), deg) @ g.Ect
        return M @ vec - vec

    g.sign_cf = 1.0 if moved((0, 0, 1), 5, t1).dot(-h.radial) > 0 else -1.0   # flexion: across the palm
    g.sign_ca = 1.0 if moved((1, 0, 0), 5, t1).dot(h.normal) > 0 else -1.0    # abduction: away from palm plane
    g.sign_cr = 1.0 if moved((0, 1, 0), 5, p).dot(-h.radial) > 0 else -1.0    # rotation: pad turns to the fingers
    g.rest = [0.0, 0.0, 0.0,
              _signed_angle(t1, g.dirs[1], a),     # MCP
              _signed_angle(g.dirs[1], g.dirs[2], a)]  # IP


def _verify_axes(arm, rig, report):
    """Empirical check: a small positive flexion of each finger bone must move its fingertip toward the palm."""
    for s, h in rig.hands.items():
        bad = []
        for d in DIGITS:
            g = h.digits[d]
            for i in range(3):
                M = _joint_matrix(g, i, 8.0)
                piv = g.heads[i]
                tip_after = piv + M @ (g.tip - piv)
                if d == "Thumb":
                    toward = (tip_after - g.tip).dot(g.pad) > 0 if i > 0 else True
                else:
                    toward = (tip_after - g.tip).dot(h.normal) > 0
                if not toward:
                    bad.append(f"{d}{i + 1}")
        report.append(f"{s}: flexion axes checked on 15 bones" + (f", WRONG on {bad}" if bad else ", all move the tip toward the palm"))


def _joint_matrix(g, i, flex_deg):
    """Rest-space rotation for a pure flexion of joint i (0 = MCP/CMC) of a digit."""
    if g.name == "Thumb":
        if i == 0:
            return g.Ec @ _rot(Vector((0, 0, 1)), g.sign_cf * flex_deg) @ g.Ect
        return g.Eh @ _rot(Vector((1, 0, 0)), flex_deg) @ g.Eht
    return g.E @ _rot(Vector((1, 0, 0)), flex_deg) @ g.Et


# ============================================================================================ poses <-> bones
# A hand pose: {digit: params}. Fingers: [mcp, spread, pip, dip] (absolute anatomical degrees). Thumb:
# [cmc_flex, cmc_abd, cmc_rot] (relative to the bind pose) + [mcp, ip] (absolute).
def _finger_mats(g, prm):
    mcp, spread, pip, dip = prm
    E, Et = g.E, g.Et
    # knuckle: the sideways turn first, then the bend about the palm's own knuckle axis ("ZXY"), so a bent
    # finger turned sideways moves sideways instead of rolling about its own length
    e1 = Euler((math.radians(mcp - g.rest[0]), 0.0, math.radians(g.spread_sign * (spread - g.rest[1]))), "ZXY")
    M1 = E @ e1.to_matrix() @ Et
    M2 = E @ _rot(Vector((1, 0, 0)), pip - g.rest[2]) @ Et
    M3 = E @ _rot(Vector((1, 0, 0)), dip - g.rest[3]) @ Et
    return [M1, M2, M3]


def _thumb_mats(g, prm):
    cf, ca, cr, mcp, ip = prm
    e = Euler((math.radians(g.sign_ca * ca), math.radians(g.sign_cr * cr), math.radians(g.sign_cf * cf)), "YXZ")
    M1 = g.Ec @ e.to_matrix() @ g.Ect
    M2 = g.Eh @ _rot(Vector((1, 0, 0)), mcp - g.rest[3]) @ g.Eht
    M3 = g.Eh @ _rot(Vector((1, 0, 0)), ip - g.rest[4]) @ g.Eht
    return [M1, M2, M3]


def _digit_mats(g, prm):
    return _thumb_mats(g, prm) if g.name == "Thumb" else _finger_mats(g, prm)


def _fk(g, prm):
    """Posed digit in the hand's rest space: world rotations W[i] and a mapper for rest points of segment i."""
    M = _digit_mats(g, prm)
    W1 = M[0]
    W2 = W1 @ M[1]
    W3 = W2 @ M[2]
    H1 = g.heads[0]
    H2 = H1 + W1 @ (g.heads[1] - g.heads[0])
    H3 = H2 + W2 @ (g.heads[2] - g.heads[1])
    Ws, Hs = (W1, W2, W3), (H1, H2, H3)

    def mapper(i, x):
        return Hs[i] + Ws[i] @ (x - g.heads[i])

    return Ws, mapper


def _digit_points(g, prm):
    """Posed joint centres [j0, j1, j2, tip] and segment world rotations."""
    Ws, mp = _fk(g, prm)
    j = [mp(0, g.joints[0]), mp(0, g.joints[1]), mp(1, g.joints[2]), mp(2, g.tip)]
    return j, Ws


def _pad_point(g, prm):
    """Centre of the fingertip pad (posed), and the pad's outward direction."""
    j, Ws = _digit_points(g, prm)
    r = g.radius[2]
    dist = (j[3] - j[2]).normalized()
    if g.name == "Thumb":
        padn = (Ws[2] @ g.pad).normalized()
    else:
        padn = (Ws[2] @ g.E.col[2].to_3d()).normalized()  # the finger's palm-side direction, carried along
    centre = j[3] - dist * (r * 1.1)
    return centre + padn * (r * 0.8), padn


def pose_to_quats(rig, side, pose):
    """Local rotation quaternions for the 15 finger bones of one hand."""
    h = rig.hands[side]
    out = {}
    for d, prm in pose.items():
        g = h.digits[d]
        mats = _digit_mats(g, prm)
        for i in range(3):
            B = g.B[i]
            out[g.bones[i]] = (B.transposed() @ mats[i] @ B).to_quaternion()
    return out


def _quats_to_pose(rig, side, quats):
    """Inverse of pose_to_quats: the anatomical parameters of a hand from bone rotations (twist and side bend
    at PIPJ/DIP are dropped)."""
    h = rig.hands[side]
    pose = {}
    for d in DIGITS:
        g = h.digits[d]
        Ms = []
        for i in range(3):
            q = quats.get(g.bones[i], Quaternion())
            B = g.B[i]
            Ms.append(B @ q.to_matrix() @ B.transposed())
        if d == "Thumb":
            e = (g.Ect @ Ms[0] @ g.Ec).to_euler("YXZ")
            ca = math.degrees(e.x) * g.sign_ca
            cr = math.degrees(e.y) * g.sign_cr
            cf = math.degrees(e.z) * g.sign_cf
            mcp = math.degrees((g.Eht @ Ms[1] @ g.Eh).to_euler("YXZ").x) + g.rest[3]
            ip = math.degrees((g.Eht @ Ms[2] @ g.Eh).to_euler("YXZ").x) + g.rest[4]
            pose[d] = [cf, ca, cr, mcp, ip]
        else:
            e1 = (g.Et @ Ms[0] @ g.E).to_euler("ZXY")
            mcp = math.degrees(e1.x) + g.rest[0]
            spread = math.degrees(e1.z) * g.spread_sign + g.rest[1]
            pip = math.degrees((g.Et @ Ms[1] @ g.E).to_euler("YXZ").x) + g.rest[2]
            dip = math.degrees((g.Et @ Ms[2] @ g.E).to_euler("YXZ").x) + g.rest[3]
            pose[d] = [mcp, spread, pip, dip]
    return pose


def _press_limits(pressure):
    """The floors (MIN_FLEX toward PRESS_MIN), the thumb's margin and the thumb's limits for a hand pressing
    on a surface by `pressure` (0: not at all, 1: fully; True and False count as 1 and 0), moving smoothly
    between the two sets (smoothstep), so a hand that lifts off a surface eases out of the press limits
    instead of snapping out of them in one frame."""
    u = _smoothstep(0.0, 1.0, float(pressure))
    mn = {k: MIN_FLEX[k] + (PRESS_MIN[k] - MIN_FLEX[k]) * u for k in MIN_FLEX}
    m = THUMB_MARGIN + (PRESS_THUMB_MARGIN - THUMB_MARGIN) * u
    tl = dict(LIM)
    for k, (lo, hi) in PRESS_THUMB_LIM.items():
        tl[k] = (LIM[k][0] + (lo - LIM[k][0]) * u, LIM[k][1] + (hi - LIM[k][1]) * u)
    return mn, m, tl, u


def _limit(pose, pressure=0.0, floor=None):
    """Joint limits and the natural-bend floor (MIN_FLEX, or PRESS_MIN for a hand pressing on a surface). The
    thumb's base keeps THUMB_MARGIN degrees inside its range (PRESS_THUMB_MARGIN pressed on a surface), so it
    never sits pinned on a limit. pressure: 0..1 (a bool counts as 0 or 1), or {digit: 0..1}: the floors and
    the thumb's limits move smoothly from the free set to the pressed one with it (_press_limits). floor:
    {joint: degrees} floors used instead of MIN_FLEX's where given (a clap's hands keep a lower natural bend)."""
    out = {}
    lims = {}
    for d, p in pose.items():
        w = pressure.get(d, 0.0) if isinstance(pressure, dict) else pressure
        key = round(float(w), 4)
        if key not in lims:
            lims[key] = _press_limits(key)
        mn, m, tl, u = lims[key]
        if floor:
            mn = dict(mn, **{k: v + (PRESS_MIN[k] - v) * u for k, v in floor.items()})
        if d == "Thumb":
            cf, ca, cr, mcp, ip = p
            out[d] = [_clamp(cf, tl["t_cf"][0] + m, tl["t_cf"][1] - m),
                      _clamp(ca, tl["t_ca"][0] + m, tl["t_ca"][1] - m),
                      _clamp(cr, tl["t_cr"][0] + m, tl["t_cr"][1] - m),
                      _clamp(mcp, max(LIM["t_mcp"][0], mn["t_mcp"]), LIM["t_mcp"][1]),
                      _clamp(ip, max(LIM["t_ip"][0], mn["t_ip"]), LIM["t_ip"][1])]
        else:
            mcp, sp, pip, dip = p
            pip = _clamp(pip, max(LIM["pip"][0], mn["pip"]), LIM["pip"][1])
            dip_lo = max(LIM["dip"][0], mn["dip"], DIP_TIE * pip * (1.0 - u))
            out[d] = [_clamp(mcp, max(LIM["mcp"][0], mn["mcp"]), LIM["mcp"][1]), _clamp(sp, *LIM["spread"]),
                      pip, _clamp(dip, dip_lo, LIM["dip"][1])]
    return out


def _blend(a, b, t):
    return {d: [x + (y - x) * t for x, y in zip(a[d], b[d])] for d in a}


def _add(a, delta):
    return {d: [x + y for x, y in zip(a[d], delta.get(d, [0.0] * len(a[d])))] for d in a}


# ============================================================================================ named poses
def _spreads(h, gaps):
    """Absolute spreads: middle keeps its bind direction; the others fan out by the given gaps (deg)."""
    m = h.digits["Mid"].rest[1]
    gi, gr, gp = gaps
    return dict(Index=m + gi, Mid=m, Ring=m - gr, Pinky=m - gr - gp)


def _asym(side, d, k, amount=2.0):
    """A few degrees of difference between the hands (deterministic per side, digit and joint)."""
    return (2.0 * _hash01("asym", side, d, k) - 1.0) * amount


def _fingers(h, side, table, gaps, asym=True):
    sp = _spreads(h, gaps)
    pose = {}
    for d in FINGERS:
        mcp, pip, dip = table[d]
        a = (lambda k: _asym(side, d, k)) if asym else (lambda k: 0.0)
        pose[d] = [mcp + a(0), sp[d] + 0.5 * a(1), pip + a(2), dip + 0.6 * a(3)]
    return pose


RELAXED = dict(Index=(20, 30, 12), Mid=(25, 35, 15), Ring=(30, 40, 17), Pinky=(35, 45, 20))
OPEN = dict(Index=(8, 13, 6), Mid=(9, 14, 7), Ring=(11, 16, 8), Pinky=(13, 18, 9))
SOFT_FIST = dict(Index=(44, 55, 24), Mid=(50, 60, 27), Ring=(55, 64, 29), Pinky=(58, 68, 30))
CUP = dict(Index=(24, 22, 10), Mid=(25, 24, 11), Ring=(27, 26, 12), Pinky=(30, 28, 13))
POINT_CURL = dict(Mid=(70, 85, 45), Ring=(74, 80, 48), Pinky=(76, 78, 46))   # no joint folds past about 85
FIST = dict(Index=(86, 98, 62), Mid=(88, 98, 64), Ring=(88, 98, 64), Pinky=(88, 96, 62))


def _thumb_default(kind):
    return dict(relaxed=[18.0, 20.0, 18.0, 14.0, 16.0], open=[-5.0, 10.0, 5.0, 6.0, 8.0],
                fist=[30.0, 25.0, 30.0, 30.0, 25.0], flat=[-12.0, -8.0, -5.0, 4.0, 6.0]).get(kind, [10.0, 15.0, 10.0, 10.0, 10.0])


def _palm_penetration(h, j_pts, r, u_max=None):
    """How far (units) a sphere of radius r at a posed point sits inside the palm's skin, 0 if clear.
    u_max: only points nearer the wrist than this count (a finger's own knuckle: beyond it is not palm)."""
    worst = 0.0
    u_max = 0.98 * h.hand_len if u_max is None else min(u_max, 0.98 * h.hand_len)
    for x in j_pts:
        rel = x - h.origin
        u = rel.dot(h.along)
        rr = rel.dot(h.radial)
        if 0.05 * h.hand_len < u < u_max and h.palm_radial[0] - r < rr < h.palm_radial[1] + r:
            nn = rel.dot(h.normal)
            if nn > h.back_level:  # only from the palm side
                worst = max(worst, (palm_height(h, x) + r * 0.9) - nn)
    return worst


def _finger_palm_pen(h, g, prm):
    j, _ = _digit_points(g, prm)
    pts = [j[1].lerp(j[2], t) for t in (0.5, 1.0)] + [j[2].lerp(j[3], t) for t in (0.4, 0.7, 1.0)]
    u_max = (g.joints[0] - h.origin).dot(h.along) - 0.5 * g.radius[1]
    return _palm_penetration(h, pts, g.radius[2], u_max)


def _clear_palm(h, pose):
    """Where a curled finger would go into the palm, open it the least that clears it: each step opens
    whichever joint (MCP, PIPJ or DIP) clears the most per degree, so a curled finger stays curled and
    rests on the palm instead of sticking out."""
    cost = {0: 1.0, 2: 1.4, 3: 0.8}
    for d in FINGERS:
        g = h.digits[d]
        pen = _finger_palm_pen(h, g, pose[d])
        for _ in range(60):
            if pen <= 0.0:
                break
            best = None
            for k in (0, 2, 3):
                if pose[d][k] <= 8.0:
                    continue
                trial = list(pose[d])
                trial[k] -= 2.0
                pk = _finger_palm_pen(h, g, trial)
                gain = (pen - pk) / cost[k]
                if best is None or gain > best[0]:
                    best = (gain, trial, pk)
            if best is None:
                break
            pose[d], pen = best[1], best[2]
    return pose


def _separate(h, pose, slack=0.98, together=False, max_extra=8.0):
    """Turn neighbouring fingers apart at the MCP (up to max_extra degrees) where their segments would
    overlap. Fingers that already touch in the bind pose may touch as much when posed."""
    order = FINGERS
    start = {d: pose[d][1] for d in order}
    for _ in range(40):
        moved = False
        for a, b in zip(order[:-1], order[1:]):
            ga, gb = h.digits[a], h.digits[b]
            ja, _ = _digit_points(ga, pose[a])
            jb, _ = _digit_points(gb, pose[b])
            worst = 0.0
            for i in range(3):
                need = (ga.radius[i] + gb.radius[i]) * (0.9 if together else slack)
                need = min(need, h.rest_gap[(a, b)][i] * 0.97)
                dist = _seg_seg(ja[i], ja[i + 1], jb[i], jb[i + 1])
                worst = max(worst, need - dist)
            if worst > 0:
                # move the outer finger away from the middle finger (index toward the thumb, ring/pinky away)
                if a == "Index" and pose[a][1] - start[a] < max_extra:
                    pose[a][1] += 0.5
                    moved = True
                elif a != "Index" and start[b] - pose[b][1] < max_extra:
                    pose[b][1] -= 0.5
                    moved = True
        if not moved:
            break
    return pose


def _thumb_ik(h, pose, target, pad_dir=None, prior=None, w_pad=0.25, avoid=(), bar=None, iters=500, goal=None,
              flex_min=(8.0, 10.0), meta_out=None):
    """Solve the thumb's 5 parameters so its pad reaches `target` (rest-space point), or, with goal, so
    goal(pad_point, pad_normal) (a cost in thumb lengths squared) is smallest. flex_min: the least MCP and
    IP flexion (degrees) the solution may use, so the thumb keeps a natural bend instead of reaching
    straight. meta_out (lo, hi): the range of degrees the metacarpal stands out of the palm's plane toward
    the palm side (a resting thumb is turned partway toward the palm, about 30-40, not flat beside it)."""
    g = h.digits["Thumb"]
    prior = prior or _thumb_default("relaxed")
    sig = [25.0, 25.0, 25.0, 25.0, 25.0]
    L = sum(g.lengths)
    others = []
    for d in avoid:
        jd, _ = _digit_points(h.digits[d], pose[d])
        others.append((jd, h.digits[d].radius))
    lim = (LIM["t_cf"], LIM["t_ca"], LIM["t_cr"], (max(LIM["t_mcp"][0], flex_min[0]), LIM["t_mcp"][1]),
           (max(2.0, flex_min[1]), LIM["t_ip"][1]))

    def cost(x):
        pad, padn = _pad_point(g, x)
        c = goal(pad, padn) * 40.0 if goal is not None else ((pad - target).length / L) ** 2 * 40.0
        if pad_dir is not None:
            c += w_pad * (1.0 - padn.dot(pad_dir))
        c += sum(((x[i] - prior[i]) / sig[i]) ** 2 for i in range(5)) * 0.02
        for i, (lo, hi) in enumerate(lim):
            if x[i] < lo:
                c += ((lo - x[i]) / 2.0) ** 2
            elif x[i] > hi:
                c += ((x[i] - hi) / 2.0) ** 2
        jt, _ = _digit_points(g, x)
        if meta_out is not None:
            out = math.degrees(math.asin(_clamp((jt[1] - jt[0]).normalized().dot(h.normal), -1.0, 1.0)))
            if out < meta_out[0]:
                c += ((meta_out[0] - out) / 4.0) ** 2
            elif out > meta_out[1]:
                c += ((out - meta_out[1]) / 4.0) ** 2
        for jd, rd in others:
            for i in (1, 2):
                for k in range(3):
                    need = (g.radius[i] + rd[k]) * 0.95
                    dd = _seg_seg(jt[i], jt[i + 1], jd[k], jd[k + 1])
                    if dd < need:
                        c += ((need - dd) / (0.3 * need)) ** 2
        pen = _palm_penetration(h, [jt[2], jt[3], jt[2].lerp(jt[3], 0.5)], g.radius[2])
        if pen > 0:
            c += (pen / (0.3 * g.radius[2])) ** 2
        if bar is not None:
            bc, bu, br = bar
            for i in (0, 1, 2):
                need = br + g.radius[i]
                dd = _seg_line(jt[i], jt[i + 1], bc, bu)
                if dd < need:
                    c += ((need - dd) / (0.3 * g.radius[i])) ** 2
        return c

    best, bestv = None, 1e18
    prior = [prior[0], prior[1], prior[2], max(prior[3], lim[3][0] + 2.0), max(prior[4], lim[4][0] + 2.0)]
    for start in (prior, [prior[0] + 15, prior[1] + 10, prior[2] + 10, prior[3], prior[4]],
                  [prior[0] - 10, prior[1] + 15, prior[2], prior[3] + 10, prior[4] + 10]):
        x, v = _nelder_mead(cost, start, [8.0, 8.0, 8.0, 8.0, 8.0], iters=iters)
        x, v = _nelder_mead(cost, x, [3.0, 3.0, 3.0, 3.0, 3.0], iters=iters // 2)
        if v < bestv:
            best, bestv = x, v
    return best


def _finger_reach(h, d, prm, target, iters=300, spread_range=None):
    """Small IK for a finger: adjust MCP, PIPJ (DIP follows) so the pad touches `target`; with spread_range
    (lo, hi degrees) the finger may also turn sideways at the knuckle within it, as the index and middle
    fingers converge on a held stick."""
    g = h.digits[d]
    L = sum(g.lengths)
    sp0 = prm[1]
    spread_free = spread_range is not None
    if spread_free:
        sp_lo, sp_hi = spread_range
        sp_mid, sp_half = (sp_lo + sp_hi) / 2, max(1e-3, (sp_hi - sp_lo) / 2)
    ratio = prm[3] / max(prm[2], 1.0)

    def cost(x):
        mcp, pip = x[0], x[1]
        sp = x[2] if spread_free else sp0
        dip = _clamp(pip * ratio, 3.0, 80.0)
        pad, _ = _pad_point(g, [mcp, sp, pip, dip])
        c = ((pad - target).length / L) ** 2 * 40.0
        c += ((mcp - prm[0]) / 40.0) ** 2 * 0.02 + ((pip - prm[2]) / 40.0) ** 2 * 0.02
        if mcp > 90 or mcp < 0:
            c += ((abs(mcp - 45) - 45) / 5) ** 2
        if pip > 100 or pip < 3:
            c += ((abs(pip - 51.5) - 48.5) / 5) ** 2
        if spread_free:
            c += ((sp - sp_mid) / sp_half) ** 2 * 0.02
            if abs(sp - sp_mid) > sp_half:
                c += ((abs(sp - sp_mid) - sp_half) / 2.0) ** 2
        return c

    start = [prm[0], prm[2]] + ([sp0] if spread_free else [])
    x, _ = _nelder_mead(cost, start, [8.0] * len(start), iters=iters)
    mcp, pip = x[0], x[1]
    return [mcp, x[2] if spread_free else sp0, pip, _clamp(pip * ratio, 3.0, 80.0)]


def _index_side_point(h, pose, seg, off, t=0.5):
    """A point beside the index finger's segment `seg` (1 = middle), on the thumb side, `off` units out,
    a fraction t along the segment."""
    g = h.digits["Index"]
    j, Ws = _digit_points(g, pose["Index"])
    mid = j[seg].lerp(j[seg + 1], t)
    return mid + h.radial * (g.radius[seg] + off)


GRIP_GAP_M = 0.0005     # metres between a closed finger's skin and the bar it holds (touching, not inside)
# (ratio, soft) for _thumb_contact's web term in the bar grip and the flat press: the web between the thumb and
# the index stretched past `ratio` costs the thumb's solve ((stretch - ratio) / soft)^2 per edge; None: no term.
# Without it both solves pushed the thumb to its limits and stretched the web's skin to 1.7-2.5 times its rest
# length (Skywright's flat press 1.97, Rafi's grip 2.5); with it, no web edge past 1.6 in the flat press and
# 1.5-1.7 in the grip, the thumb's pad still on the plane / the bar (2026-11-01).
GRIP_WEB = (1.5, 0.05)
PRESS_WEB = (1.4, 0.04)
# the grip's thumb MCP and IP ranges (degrees): bent at both, it closes over the front of the bar (a thumb
# straight under the bar, Skywright's right one at 6 and 8 deg, touched it only with its pad's edge)
GRIP_THUMB = ((20.0, 55.0), (20.0, 70.0))
PINCH_GAP_M = 0.00025   # metres between a pinching pad's skin and the stick
THUMB_REST_GAP_M = 0.0005   # metres between a resting thumb's pad and the finger it lies against


def _hand_points(rig, side):
    """The hand's own skin, for contacts measured on the real surface: rest positions (armature space, the
    hand's rest frame) of every vertex the hand or its fingers move, and each one's share of weight on each
    finger bone (the rest of its weight stays put with the hand), with per digit the vertices it owns
    (half or more of their weight). Cached on the rig; fix_weights clears it."""
    key = f"handpts_{side}"
    if key in rig.cache:
        return rig.cache[key]
    arm = bpy.data.objects[rig.arm_name]
    meshes = _skinned_meshes(arm)
    deform = {b.name for b in arm.data.bones if b.use_deform}
    h = rig.hands[side]
    fb = {d: [f"{side}_{d}{i}" for i in (1, 2, 3)] for d in DIGITS}
    names = [h.bone] + [n for d in DIGITS for n in fb[d]]
    inv = arm.matrix_world.inverted()
    P, W, tot, mines, E, T = [], {n: [] for n in names}, [], [], [], []
    for o in meshes:
        me = o.data
        gname = {g.index: g.name for g in o.vertex_groups}
        m = inv @ o.matrix_world
        at = {}
        for v in me.vertices:
            ws = {gname.get(g.group): g.weight for g in v.groups if gname.get(g.group) in deform and g.weight > 0}
            mine = sum(ws.get(n, 0.0) for n in names)
            if mine < 0.05:
                continue
            t = sum(ws.values())
            at[v.index] = len(P)
            P.append(tuple(m @ v.co))
            tot.append(t)
            mines.append(mine)
            for n in names:
                W[n].append(ws.get(n, 0.0))
        for e in me.edges:
            a, b = e.vertices
            if a in at and b in at:
                E.append((at[a], at[b]))
        for poly in me.polygons:      # (2026-12-06) the skin's faces between these points, as triangles
            pv = list(poly.vertices)
            if all(i in at for i in pv):
                T += [(at[pv[0]], at[pv[k]], at[pv[k + 1]]) for k in range(1, len(pv) - 1)]
    hp = type("HandPoints", (), {})()
    hp.P = np.array(P) if P else np.zeros((0, 3))
    hp.E = np.array(E, dtype=np.int64).reshape(-1, 2)     # skin edges between these points (indices into P)
    hp.T = np.array(T, dtype=np.int64).reshape(-1, 3)     # skin triangles between these points (indices into P)
    t = np.maximum(np.array(tot), 1e-9)
    hp.W = {d: [np.array(W[n]) / t for n in fb[d]] for d in DIGITS}
    hp.own = {d: sum(hp.W[d]) >= 0.5 for d in DIGITS}
    hp.seg = {d: [w >= 0.5 for w in hp.W[d]] for d in DIGITS}
    hp.hand = (np.array(W[h.bone]) / t) >= 0.5
    hp.mine = np.array(mines) / t      # share of each vertex's weight on the hand and its fingers
    rig.cache[key] = hp
    return hp


FINGER_REACH = 2.0     # a finger's skin, by place: hand points within this many times its radius of its bone line
FINGER_BASE_T = 0.25   # ... and past this fraction of its base segment (nearer the palm is knuckle and web skin)


def _seg_by_place(rig, side):
    """Per digit, its skin by place, the same on both hands: the hand points (_hand_points) whose nearest digit
    bone line is this digit's, within FINGER_REACH times the digit's middle radius of it, past FINGER_BASE_T of
    the base segment; and that skin split into the three segments by which segment's line is nearest. Tripo's
    auto weights are not mirror images, so a split by weight differs between the hands (on the Skywright it gave
    the left middle finger's base segment no palm-side skin at all, the right one seven points); a split by
    place does not. Returns {digit: (mask, [base, middle, end masks])} over the hand points. Cached on the rig;
    fix_weights clears it."""
    key = f"segplace_{side}"
    if key in rig.cache:
        return rig.cache[key]
    hp = _hand_points(rig, side)
    h = rig.hands[side]
    dist, seg, tpar, reach = {}, {}, {}, {}
    for d in DIGITS:
        g = h.digits[d]
        J = [np.array(v) for v in g.joints] + [np.array(g.tip)]
        best = np.full(len(hp.P), np.inf)
        si = np.zeros(len(hp.P), int)
        ti = np.zeros(len(hp.P))
        for i in range(3):
            a, b = J[i], J[i + 1]
            ab = b - a
            t = np.clip(((hp.P - a) @ ab) / max(float(ab @ ab), 1e-18), 0.0, 1.0)
            dd = np.linalg.norm(hp.P - (a + t[:, None] * ab), axis=1)
            c = dd < best
            best = np.where(c, dd, best)
            si = np.where(c, i, si)
            ti = np.where(c, t, ti)
        dist[d], seg[d], tpar[d] = best, si, ti
        reach[d] = FINGER_REACH * float(np.median(g.radius))
    near = np.argmin(np.array([dist[d] for d in DIGITS]), axis=0)
    out = {}
    for k, d in enumerate(DIGITS):
        mask = (near == k) & (dist[d] <= reach[d]) & ((seg[d] > 0) | (tpar[d] >= FINGER_BASE_T))
        out[d] = (mask, [mask & (seg[d] == i) for i in range(3)])
    rig.cache[key] = out
    return out


def _posed_hand(rig, side, pose, digits=DIGITS):
    """Posed positions (the hand's rest frame) of _hand_points for a hand pose, by linear blend skinning;
    digits not listed stay at rest."""
    hp = _hand_points(rig, side)
    h = rig.hands[side]
    X = hp.P.copy()
    for d in digits:
        g = h.digits[d]
        Ws, mp = _fk(g, pose[d])
        for i in range(3):
            w = hp.W[d][i]
            if not w.any():
                continue
            A = np.array(Ws[i])
            t = np.array(mp(i, g.heads[i])) - A @ np.array(g.heads[i])
            X += w[:, None] * (hp.P @ A.T + t - hp.P)
    return X


def _vary(d, prm, s):
    """A digit's parameters closed by s degrees (opened for s < 0): fingers at the knuckle and middle joint
    (the end joint keeps its share), the thumb across the palm and at its two outer joints."""
    p = list(prm)
    if d == "Thumb":
        p[0] += s
        p[3] += 0.5 * s
        p[4] += 0.5 * s
    else:
        r = p[3] / max(p[2], 1.0)
        p[0] += s
        p[2] += s
        p[3] = p[2] * r
    return p


def _solve_s(f, target, lo=-30.0, hi=30.0, step=2.0):
    """The s nearest 0 in lo..hi where f(s) crosses target (f measured on a grid, then bisected), or the grid
    point with f nearest target."""
    grid = [lo + step * i for i in range(int(round((hi - lo) / step)) + 1)]
    vals = [f(x) for x in grid]
    best, cross = None, None
    for i in range(len(grid) - 1):
        a, b = vals[i] - target, vals[i + 1] - target
        if a == 0.0 or a * b < 0.0:
            mid = 0.5 * (grid[i] + grid[i + 1])
            if cross is None or abs(mid) < abs(cross[0]):
                cross = (mid, grid[i], grid[i + 1], a)
    if cross is None:
        k = min(range(len(grid)), key=lambda i: abs(vals[i] - target))
        return grid[k]
    _, x0, x1, a0 = cross
    for _ in range(14):
        m = 0.5 * (x0 + x1)
        am = f(m) - target
        if (am < 0.0) == (a0 < 0.0):
            x0, a0 = m, am
        else:
            x1 = m
    return 0.5 * (x0 + x1)


def _wrap_on(rig, side, pose, c, u, r, half, gap, digits, out_dir):
    """Close the listed digits onto a held cylinder (axis through c along u, radius r, half-length half),
    measured on the skin: each digit opens or closes until its nearest skin is `gap` off the surface, none
    inside. If the palm's own skin is inside the cylinder and out_dir is given, the cylinder moves out along
    it first. Returns (pose, cylinder centre)."""
    hp = _hand_points(rig, side)
    cn, un = np.array(c), np.array(u).astype(float)
    un /= np.linalg.norm(un)

    def gaps(X, mask):
        rel = X[mask] - cn
        t = rel @ un
        keep = np.abs(t) <= half
        if not keep.any():
            return 1e9
        rad = np.linalg.norm(rel[keep] - np.outer(t[keep], un), axis=1)
        return float((rad - r).min())

    if out_dir is not None:
        X = _posed_hand(rig, side, pose, ())
        g0 = gaps(X, hp.hand)
        if g0 < gap:
            c = c + out_dir.normalized() * (gap - g0)
            cn = np.array(c)
    pose = {d: list(v) for d, v in pose.items()}
    for d in digits:
        mask = hp.own[d]

        def f(sv, d=d, mask=mask):
            trial = dict(pose)
            trial[d] = _vary(d, pose[d], sv)
            return gaps(_posed_hand(rig, side, trial, (d,)), mask)

        sv = _solve_s(f, gap, -30.0, 25.0, 2.5)
        pose[d] = _vary(d, pose[d], sv)
    return pose, c


def _seat_bar(rig, side, c, u, r, half, gap, out_dir):
    """A held cylinder (axis through c along u, radius r, half-length half) moved along out_dir (out of the
    palm), either way, until the palm's own skin (the points that move with the hand bone) is `gap` off its
    surface: the bar lies against the palm. Returns the new centre."""
    hp = _hand_points(rig, side)
    X = hp.P[hp.hand]
    un = np.array(u, float)
    un /= np.linalg.norm(un)
    on = np.array(out_dir.normalized())
    c0 = np.array(c)

    def g(s):
        rel = X - (c0 + on * s)
        t = rel @ un
        keep = np.abs(t) <= half
        if not keep.any():
            return 1e9
        return float((np.linalg.norm(rel[keep] - np.outer(t[keep], un), axis=1) - r).min())

    mm = 0.001 / rig.m_per_unit
    s = _solve_s(g, gap, -20.0 * mm, 20.0 * mm, 1.0 * mm)
    return c + out_dir.normalized() * s


GRIP_SEATS_MM = (0.0, 3.0, 6.0, 9.0, 12.0, 15.0)   # where the bar may lie: its centre this far toward the wrist
                                                   # from the knuckle line (mm), seated on the palm
GRIP_CASCADE = 0.01       # cost per square degree of end joint away from 0.7 times the middle joint: the end joint
                          # bends with the middle one, as a finger's tendons make it (a millimetre's gap costs 1)
GRIP_TWIN = 0.02          # cost per square degree of a joint away from the other hand's answer (when it is known)
# A finger wraps a bar along its whole length: each of its three segments' palm-side skin lies on the bar at both
# its ends (the base and the far half of each segment, measured on the skin by place), the end segment's far half
# (the pad) weighing most, so the fingertip comes round onto the bar instead of running on past it like a lid
# (only the knuckle bent) or hooking over it from out in front of the palm (only the middle joint bent). Weights
# of the six halves, base segment first:
GRIP_HALF_W = (0.4, 1.0, 1.0, 1.0, 1.0, 2.0)
# The natural power grip the bends lean toward where the bar's fit leaves a choice (degrees, knuckle / middle /
# end joint; more curl toward the little finger), and its weight per square degree away from it
GRIP_SHAPE = dict(Index=(50.0, 64.0, 36.0), Mid=(55.0, 68.0, 38.0), Ring=(59.0, 70.0, 40.0), Pinky=(63.0, 70.0, 40.0))
GRIP_PRIOR = 0.1
GRIP_SEAT_PRIOR = 0.02    # cost per square millimetre of a seat away from GRIP_SEAT_MM (the distal palm crease:
GRIP_SEAT_MM = 7.0        # the bar's centre this far toward the wrist from the knuckle line)
GRIP_TILT_DEG = 0.0       # degrees the bar turns in the palm's plane from the knuckle line, its little-finger end
                          # toward the wrist


def _wrap_fit(rig, side, pose, c, u, r, half, gap, digits, coarse=True, twin=None):
    """Wrap fingers round a held cylinder (axis through c along u, radius r, half-length half), measured on the
    skin: each finger's three bends (knuckle, middle and end joint; its spread kept) are chosen so the skin of
    each half of each of its segments (GRIP_HALF_W: base and far half, the pad weighing most) comes as near
    `gap` off the bar as it can with no skin more than a fifth of a millimetre inside it, within the joints'
    limits, the end joint bending with the middle one (GRIP_CASCADE), near a natural power grip where the fit
    leaves a choice (GRIP_SHAPE, GRIP_PRIOR) and, given twin (the other hand's pose), each joint near that
    hand's (GRIP_TWIN). coarse: a 10-degree grid of all three bends first (else a local one round the pose's
    own), then a 2.5-degree one round the best. A segment whose skin lies recessed between its neighbours' (a
    bare middle segment between a gloved base and a fat fingertip) may not reach the bar at all. Returns (pose,
    cost): the cost adds each half segment's distance past gap, in millimetres, squared and weighted, and the
    tie-breaks."""
    hp = _hand_points(rig, side)
    h = rig.hands[side]
    sd = _cyl_surface(c, u, r, half)
    mm = 0.001 / rig.m_per_unit
    pose = {d: list(v) for d, v in pose.items()}
    lims = tuple((max(LIM[k][0], MIN_FLEX[k]), LIM[k][1]) for k in ("mcp", "pip", "dip"))   # _limit's floors
    vals = {}
    for rnd in range(1):
        for d in digits:
            g = h.digits[d]
            own, segm = _seg_by_place(rig, side)[d]
            P0 = hp.P[own]
            Wd = [w[own] for w in hp.W[d]]
            # each segment's skin split at the middle of its bone line (rest pose)
            J = [np.array(v) for v in g.joints] + [np.array(g.tip)]
            halves = []
            for i, m in enumerate(segm):
                mi = m[own]
                if not mi.any():
                    halves += [(None, GRIP_HALF_W[2 * i]), (None, GRIP_HALF_W[2 * i + 1])]
                    continue
                ab = J[i + 1] - J[i]
                t = ((P0 - J[i]) @ ab) / max(float(ab @ ab), 1e-18)
                for k, sel in enumerate((mi & (t < 0.5), mi & (t >= 0.5))):
                    halves.append((sel if sel.any() else None, GRIP_HALF_W[2 * i + k]))
            sp = pose[d][1]
            tw = [twin[d][0], twin[d][2], twin[d][3]] if twin is not None and d in twin else None
            shape = GRIP_SHAPE.get(d)
            least = [None]     # the least deep candidate, kept in case none stays out of the bar

            def cost(x, g=g, P0=P0, Wd=Wd, halves=halves, sp=sp, tw=tw, shape=shape, least=least):
                if x[2] < max(MIN_FLEX["dip"], DIP_TIE * x[1]) - 1e-6:
                    return None      # _limit would bend the end joint further (its tie to the middle one)
                dd = sd(_skin_lbs(g, P0, Wd, [x[0], sp, x[1], x[2]]))[0]
                deep = gap - float(dd.min())
                if deep > 0.2 * mm:
                    if least[0] is None or deep < least[0][1]:
                        least[0] = (list(x), deep)
                    return None
                c_ = sum(wt * max(float(dd[m].min()) - gap, 0.0) ** 2 for m, wt in halves if m is not None) / (mm * mm)
                c_ += GRIP_CASCADE * (x[2] - 0.7 * x[1]) ** 2
                if shape is not None:
                    c_ += GRIP_PRIOR * sum((a - b) ** 2 for a, b in zip(x, shape))
                if tw is not None:
                    c_ += GRIP_TWIN * sum((a - b) ** 2 for a, b in zip(x, tw))
                return c_

            def grid(centre, step, n):
                best = None
                axes = []
                for i, (lo, hi) in enumerate(lims):
                    if centre is None:
                        lo_ = max(lo, 0.0)
                        axes.append([lo_ + step * k for k in range(int((hi - lo_) / step) + 1)])
                    else:
                        axes.append([min(hi, max(lo, centre[i] + step * k)) for k in range(-n, n + 1)])
                seen = set()
                for a in axes[0]:
                    for b in axes[1]:
                        for c2 in axes[2]:
                            key = (round(a, 3), round(b, 3), round(c2, 3))
                            if key in seen:
                                continue
                            seen.add(key)
                            v = cost(key)
                            if v is not None and (best is None or v < best[1]):
                                best = (list(key), v)
                return best

            x0 = [pose[d][0], pose[d][2], pose[d][3]]
            best = grid(None, 10.0, 0) if coarse else grid(x0, 5.0, 2)
            if best is None:
                best = grid(x0, 10.0, 3)
            if best is None:     # nothing stays out of the bar: the least deep, opened a little at the knuckle
                best = ((least[0][0] if least[0] else x0), 1e6)
            else:
                best = grid(best[0], 2.5, 3) or best
            x, v = best
            pose[d] = [x[0], sp, x[1], x[2]]
            vals[d] = v
    total = sum(vals.values())
    return pose, total


PRESS_COMPRESS_M = 0.005    # metres the soft middle of the palm (the pad, domed in the mesh) may flatten
                            # against a surface it presses on, so the heel and the knuckle pads reach it too
PRESS_THENAR_M = 0.003      # and the ball of the thumb
PRESS_TILTS = tuple(range(-4, 23, 2))   # degrees the press plane may lean from square to the palm normal
PRESS_TWIN_COST = 4.0      # _press_flat: how much worse (its cost: 2 x the palm heel's gap^2 + the knuckles' gap^2
# + the fingers' terms, in mm) the other hand's lean may lie on this one and still be taken


def _segment_tops(rig, side, pose, d, m, o, level):
    """Per segment of finger d (geometric: each skin point goes to the nearest bone segment), how far its
    outermost skin along m is from the plane at `level` (positive beyond it), in hand units."""
    hp = _hand_points(rig, side)
    g = rig.hands[side].digits[d]
    X = _posed_hand(rig, side, pose, (d,))[hp.own[d]]
    J = [np.array(v) for v in _digit_points(g, pose[d])[0]]
    best = np.full(len(X), np.inf)
    seg = np.zeros(len(X), int)
    tt = np.zeros(len(X))
    for i in range(3):
        a, b = J[i], J[i + 1]
        ab = b - a
        t = np.clip(((X - a) @ ab) / max(float(ab @ ab), 1e-18), 0.0, 1.0)
        dd = np.linalg.norm(X - (a + t[:, None] * ab), axis=1)
        c = dd < best
        best = np.where(c, dd, best)
        seg = np.where(c, i, seg)
        tt = np.where(c, t, tt)
    hgt = (X - o) @ m - level
    keep = (seg > 0) | (tt > 0.3)        # the base segment without the web it shares with its neighbours
    return [float(hgt[keep & (seg == i)].max()) if (keep & (seg == i)).any() else 0.0 for i in range(3)]


def _press_flat(rig, side, fp):
    """flat_press laid on a flat surface, measured on the skin. The palm's skin is domed in the mesh (thickest
    in its middle, thinner at the heel and the knuckle pads), so the surface is a plane leaning from square to
    the palm normal by an angle about the thumb-side axis (PRESS_TILTS), set as near the palm as nothing but
    the middle of the palm (by up to PRESS_COMPRESS_M: that soft pad flattens) and the ball of the thumb (by
    up to PRESS_THENAR_M) goes beyond it; of the angles, the one that brings the palm heel, the knuckle pads
    and the fingers nearest it, with the knuckles as near straight as that allows. Each finger's knuckle
    turns until its pad reaches the plane (the middle and end joints keep their small bend), and the thumb's
    pad comes down onto it (_thumb_contact). The plane (unit normal and level in the hand's rest frame) goes
    to rig.cache[f"press_plane_{side}"], where the plantings read it (_press_pose)."""
    h = rig.hands[side]
    hp = _hand_points(rig, side)
    n, o, al = np.array(h.normal), np.array(h.origin), np.array(h.along)
    rel = hp.P - o
    u = (rel @ al) / h.hand_len
    nn = rel @ n
    palm_side = hp.hand & (nn > 0.5 * h.palm_level)
    if not palm_side.any():
        return fp
    # the palm from its heel to the knuckles, measured back from the knuckles (the wrist pivot sits further
    # up the cuff on some rigs): the palm is about 1.1 middle fingers long
    back = (1.0 - u) * h.hand_len
    palm_len = 1.1 * sum(h.digits["Mid"].lengths)
    heel = palm_side & (back > 0.72 * palm_len) & (back < palm_len)
    knuckles = palm_side & (back < 0.2 * palm_len) & (u < 1.05)
    core = palm_side & (back >= 0.2 * palm_len) & (back <= 0.72 * palm_len)
    thumb = sum(hp.W["Thumb"]) >= 0.5
    mm_u = 0.001 / rig.m_per_unit
    comp = PRESS_COMPRESS_M / rig.m_per_unit
    give_t = PRESS_THENAR_M / rig.m_per_unit
    base = {d: list(v) for d, v in fp.items()}
    # where the thumb's search starts on each plane: pressed back into the palm's plane, pad out along it
    thumb_start = [PRESS_THUMB_LIM["t_cf"][0] + 6.0, PRESS_THUMB_LIM["t_ca"][0] + 6.0, fp["Thumb"][2], 5.0, 5.0]

    def top(mask, m):
        return float((rel[mask] @ m).max()) if mask.any() else -1e9

    def fingers_to(m, level):
        out = {d: list(v) for d, v in base.items()}
        for d in FINGERS:
            mask = hp.own[d]

            def f(sv, d=d, mask=mask):
                trial = dict(out)
                trial[d] = [base[d][0] + sv] + base[d][1:]
                X = _posed_hand(rig, side, trial, (d,))
                return float(((X[mask] - o) @ m).max())

            out[d][0] = _clamp(base[d][0] + _solve_s(f, level, -45.0, 35.0, 2.5), LIM["mcp"][0], LIM["mcp"][1])
        return out

    def thumb_on(pose, m_v, level, tag=None, quick=False):
        x = _thumb_contact(rig, side, pose, _plane_surface(h.origin, m_v, level), 0.0005,
                           mcp=(PRESS_MIN["t_mcp"], 15.0), ip=(PRESS_MIN["t_ip"], 15.0), avoid=("Index",),
                           tag=tag, margin=PRESS_THUMB_MARGIN, quick=quick, web=PRESS_WEB,
                           spread=PRESS_THUMB_SPREAD)
        X = _posed_hand(rig, side, dict(pose, Thumb=x), ("Thumb",))
        return x, float(((X[thumb] - o) @ np.array(m_v)).max())

    best = None
    rows = []
    for tilt in PRESS_TILTS:
        t = math.radians(tilt)
        m = math.cos(t) * n + math.sin(t) * al
        level = max(top(core, m) - comp, top(heel, m), top(knuckles, m))
        trial = fingers_to(m, level)
        # the ball of the thumb, as flat as it goes on this plane, may hold the plane further out
        _, t_top = thumb_on(dict(trial, Thumb=thumb_start), Vector(m.tolist()), level, quick=True)
        if t_top - level > give_t:
            level = t_top - give_t
            trial = fingers_to(m, level)
        gaps = [(top(heel, m) - level) / mm_u, (top(knuckles, m) - level) / mm_u]
        cost = 2.0 * gaps[0] ** 2 + gaps[1] ** 2
        for d in FINGERS:
            tops = [x / mm_u for x in _segment_tops(rig, side, trial, d, m, o, level)]
            cost += 0.1 * tops[0] ** 2 + 0.15 * tops[1] ** 2
            cost += 5.0 * sum(max(0.0, x - 0.5) ** 2 for x in tops)     # no finger skin through the surface
            cost += 0.03 * max(0.0, trial[d][0] - 5.0) ** 2      # knuckles near straight, as a pressed hand's
        rows.append((cost, tilt, m, level, trial))
        if best is None or cost < best[0]:
            best = (cost, tilt, m, level, trial)
    # the other hand's lean, where it lies about as well on this hand (PRESS_TWIN_COST): a mirror-built
    # character presses both hands alike (each on its own, Rafi's left hand took a plane leaned 6 degrees and
    # his right 4, and on them the left thumb lay 15 degrees straighter at its base than the right; the left
    # one's cost on the right's lean is 3.2 above its best, the right's on the left's 8.6, so the left, solved
    # again after the right (poses), takes the right's)
    other = rig.cache.get(f"press_plane_{'R' if side == 'L' else 'L'}")
    twin = next((r for r in rows if other is not None and abs(r[1] - other[2]) < 1e-6), None)
    if twin is not None and twin[0] <= best[0] + PRESS_TWIN_COST:
        best = twin
    _, tilt, m, level, fp = best
    m_v = Vector(m.tolist())
    # the thumb lies on the plane too (pressed flat, its base may go near its limits); where the ball of the
    # thumb still stands beyond the plane by more than its give, the plane moves out to it, the fingers follow
    for _ in range(4):
        x, t_top = thumb_on(fp, m_v, level, tag="flat_press")
        fp["Thumb"] = x
        excess = t_top - level - give_t
        if excess <= 0.2 * mm_u:
            break
        level += excess
        fp = dict(fingers_to(m, level), Thumb=x)
    # the plane the hand's skin only just touches, nothing pressed in (for a hand against another hand)
    X = _posed_hand(rig, side, fp)
    fingers = np.zeros(len(X), bool)
    for d in FINGERS:
        fingers |= hp.own[d]
    hard = max(level, float(((X[palm_side | fingers] - o) @ m).max()))
    rig.cache[f"press_plane_{side}"] = (m_v, level, tilt, hard)
    return fp


def _skin_lbs(g, P0, Wt, prm):
    """Rest points P0 (N x 3) moved by one digit's pose, each by its weights Wt[i] on the digit's three
    segments (linear blend skinning in the hand's rest frame; the rest of each point's weight stays put)."""
    Ws, mp = _fk(g, prm)
    X = P0.copy()
    for i in range(3):
        w = Wt[i]
        if not w.any():
            continue
        A = np.array(Ws[i])
        t = np.array(mp(i, g.heads[i])) - A @ np.array(g.heads[i])
        X += w[:, None] * (P0 @ A.T + t - P0)
    return X


def _finger_surface(rig, side, pose, finger, segs=(0, 1, 2), outer=False):
    """Distances from points to a posed finger's skin, for contacts measured on the real surface. Returns
    sd(X) -> (distance to the skin of the listed segments, negative where a point is inside the finger;
    depth inside the finger, 0 outside). A point is inside where it is nearer the finger's centre line than
    the finger's own skin is there (its nearest skin vertex); points behind the knuckle (in the palm, where
    the finger has no skin of its own) never are. outer: only the middle and end segments' skin (the base
    segment's blends into the web and palm, which neighbouring fingers share)."""
    hp = _hand_points(rig, side)
    g = rig.hands[side].digits[finger]
    own = _outer_skin(hp, finger) if outer else hp.own[finger]
    Xa = _posed_hand(rig, side, pose, (finger,))[own]
    tgt = np.zeros(len(hp.P), bool)
    for k in segs:
        tgt |= hp.seg[finger][k]
    tgt = tgt[own]
    J = [np.array(v) for v in _digit_points(g, pose[finger])[0]]

    def axis_d(Y, which=(0, 1, 2)):
        best = np.full(len(Y), np.inf)
        behind = np.zeros(len(Y), bool)
        for i in which:
            a, b = J[i], J[i + 1]
            ab = b - a
            t = ((Y - a) @ ab) / max(float(ab @ ab), 1e-18)
            dd = np.linalg.norm(Y - (a + np.clip(t, 0.0, 1.0)[:, None] * ab), axis=1)
            closer = dd < best
            best = np.where(closer, dd, best)
            behind = np.where(closer, (t < 0.0) if i == 0 else False, behind)
        return best, behind

    ra = axis_d(Xa)[0]
    if not tgt.any():
        tgt = np.ones(len(Xa), bool)
        segs = (0, 1, 2)
    near_r = 2.0 * float(ra.max())
    r_tgt = float(np.median(ra[tgt]))

    def sd(Y):
        # far from the finger, the distance is taken to the listed segments' centre line less their skin's
        # usual radius; near it, to the skin itself
        ad, behind = axis_d(Y)
        dist = axis_d(Y, segs)[0] - r_tgt
        depth = np.zeros(len(Y))
        near = ad < near_r
        if near.any():
            D = np.linalg.norm(Y[near][:, None, :] - Xa[None, :, :], axis=2)
            k = D.argmin(axis=1)
            dn = D[np.arange(len(k)), k]
            inside = (ad[near] < ra[k]) & ~behind[near]
            dist[near] = np.where(inside, -dn, D[:, tgt].min(axis=1))
            depth[near] = np.where(inside, dn, 0.0)
        return dist, depth

    return sd


def _cyl_surface(c, u, r, half):
    """sd(X) for a held cylinder (axis through c along u, radius r, half-length half): distance to its
    surface (negative inside) and depth inside it."""
    cn, un = np.array(c), np.array(u, float)
    un /= np.linalg.norm(un)

    def sd(Y):
        rel = Y - cn
        t = rel @ un
        rad = np.linalg.norm(rel - np.outer(t, un), axis=1) - r
        within = np.abs(t) <= half
        d = np.where(within, rad, np.hypot(np.maximum(rad, 0.0), np.abs(t) - half))
        return d, np.where(within & (rad < 0.0), -rad, 0.0)

    return sd


def _plane_surface(o, n, level):
    """sd(X) for a flat surface square to n at height `level` along n from o (the hand presses toward +n):
    distance to it (negative beyond it) and depth beyond it."""
    on, nn = np.array(o), np.array(n)

    def sd(Y):
        hgt = (Y - on) @ nn - level
        return -hgt, np.maximum(hgt, 0.0)

    return sd


def _palm_heights(h, Y):
    """palm_height for many points (N x 3) at once, with a mask of the points over the palm (between the
    wrist and the knuckles, across the palm's width, on its palm side)."""
    rel = Y - np.array(h.origin)
    u, r, n = rel @ np.array(h.along), rel @ np.array(h.radial), rel @ np.array(h.normal)
    grid = np.array(h.palm_grid)
    nu, nr = grid.shape
    fu = np.clip((u - h.map_u[0]) / (h.map_u[1] - h.map_u[0]) * nu - 0.5, 0.0, nu - 1.0)
    fr = np.clip((r - h.map_r[0]) / (h.map_r[1] - h.map_r[0]) * nr - 0.5, 0.0, nr - 1.0)
    i0, j0 = fu.astype(int), fr.astype(int)
    i1, j1 = np.minimum(i0 + 1, nu - 1), np.minimum(j0 + 1, nr - 1)
    tu, tr = fu - i0, fr - j0
    hgt = ((grid[i0, j0] * (1 - tr) + grid[i0, j1] * tr) * (1 - tu) + (grid[i1, j0] * (1 - tr) + grid[i1, j1] * tr) * tu)
    over = ((u > 0.1 * h.hand_len) & (u < 0.95 * h.hand_len) & (r > h.palm_radial[0]) & (r < h.palm_radial[1])
            & (n > h.back_level))
    return hgt, n, over


def _web_stretch(rig, side, pose):
    """f(x) -> stretch of each skin edge that the thumb's bones move (the web between thumb and index, the
    ball of the thumb), the thumb at parameters x and the fingers as `pose` has them: posed length over rest
    length per edge (numpy array)."""
    h = rig.hands[side]
    hp = _hand_points(rig, side)
    tw = sum(hp.W["Thumb"])
    E = hp.E[(tw[hp.E[:, 0]] > 1e-4) | (tw[hp.E[:, 1]] > 1e-4)]
    l0 = np.linalg.norm(hp.P[E[:, 0]] - hp.P[E[:, 1]], axis=1)
    keep = l0 > 1e-7 * rig.height_units
    E, l0 = E[keep], l0[keep]
    pts = np.unique(E)
    Pw = hp.P[pts]
    ia, ib = np.searchsorted(pts, E[:, 0]), np.searchsorted(pts, E[:, 1])
    Wt = [w[pts] for w in hp.W["Thumb"]]
    moved = np.zeros_like(Pw)
    for d in FINGERS:
        Wd = [w[pts] for w in hp.W[d]]
        if any(w.any() for w in Wd):
            moved += _skin_lbs(h.digits[d], Pw, Wd, pose[d]) - Pw
    g = h.digits["Thumb"]

    def f(x):
        X = _skin_lbs(g, Pw, Wt, x) + moved
        return np.linalg.norm(X[ia] - X[ib], axis=1) / l0

    return f


def _thumb_contact(rig, side, pose, surface, gap_m, meta_out=None, mcp=None, ip=None, avoid=(), palm_m=0.002,
                   starts=(), rest_ok=False, info=None, tag=None, margin=None, quick=False, web=None, spread=None):
    """Solve the thumb's five parameters on the skin. Its pad (the end segment's skin) comes to gap_m metres
    from `surface` (sd(X) as from _finger_surface, _cyl_surface or _plane_surface); no thumb skin goes inside
    the surface (with rest_ok: no deeper than in the bind pose) or into the fingers listed in `avoid`; the two
    outer segments keep palm_m metres off the palm's skin (where already inside it in the bind pose, no
    deeper); the metacarpal stands meta_out (lo, hi) degrees out of the palm's plane toward the palm side;
    and MCP and IP flexion stay within mcp and ip (lo, hi). The solve keeps to those ranges closely (within a
    degree or so); when the pad can't reach, its distance gives way first. The base keeps THUMB_MARGIN
    inside its limits (margin: other degrees). info (a dict), if given, gets the pad's distance reached, in
    metres ("gap_m"). quick: one start and a short search (for trying many surfaces).
    tag names the pose: the other hand's answer for it (if already solved) is tried as a start too, and kept
    when it does about as well, so the two hands of a mirror-built character match.
    web = (ratio, soft): the skin the thumb's bones move (the web between thumb and index) is kept from
    stretching past `ratio` times its rest length, each edge beyond it costing ((stretch - ratio) / soft)^2
    (a millimetre of the pad's distance costs 1). spread = (lo, hi): the metacarpal's angle in the palm's
    plane, from the hand's long axis toward the thumb side (_thumb_spread), kept in that range.
    With tag, once the other hand has its answer, each of the five parameters away from it costs
    THUMB_TWIN per 10 degrees squared, so the two hands' thumbs come out alike where the skin lets them (with
    only the end points compared, Rafi's right thumb in the grip and Skywright's in the flat press found
    answers 25 to 35 degrees from the left one's)."""
    h = rig.hands[side]
    g = h.digits["Thumb"]
    hp = _hand_points(rig, side)
    mm_u = 0.001 / rig.m_per_unit
    web_q = _web_stretch(rig, side, pose) if web is not None else None
    m = sum(hp.W["Thumb"]) >= 0.1          # the thumb's skin and the web it shares with the index and palm
    P0 = hp.P[m]
    Wt = [w[m] for w in hp.W["Thumb"]]
    pad = hp.seg["Thumb"][2][m]
    if not pad.any() or len(P0) == 0:
        return list(pose["Thumb"])
    # what these points' weight on the fingers does with the fingers as `pose` has them (fixed in the search)
    moved = np.zeros_like(P0)
    for d in FINGERS:
        Wd = [w[m] for w in hp.W[d]]
        if any(w.any() for w in Wd):
            moved += _skin_lbs(h.digits[d], P0, Wd, pose[d]) - P0
    gap = gap_m / rig.m_per_unit
    others = [_finger_surface(rig, side, pose, d) for d in avoid]
    # the palm: the outer segments may lie on it (palm_m off it), skin inside it in the bind pose no deeper
    outer = (Wt[1] + Wt[2]) > 0.3
    # rest_ok: the ball of the thumb (skin that moves mostly with the metacarpal), where it is already inside
    # the surface in the bind pose (on a flat surface the palm presses), may stay as deep as it is there
    rest_in = 0.0
    if rest_ok:
        rest_in = np.where(outer, 0.0, surface(_skin_lbs(g, P0, Wt, [0.0, 0.0, 0.0, g.rest[3], g.rest[4]]) + moved)[1])
    ph0, n0, over0 = _palm_heights(h, P0)
    rest_depth = np.where(over0 & outer, np.maximum(ph0 - n0, 0.0), 0.0)
    palm_keep = palm_m / rig.m_per_unit
    mg = THUMB_MARGIN if margin is None else margin
    lims = dict(LIM, **(PRESS_THUMB_LIM if margin is not None and margin <= PRESS_THUMB_MARGIN else {}))
    lim = [(lims[k][0] + mg, lims[k][1] - mg) for k in ("t_cf", "t_ca", "t_cr")]
    lim += [tuple(mcp) if mcp else LIM["t_mcp"], tuple(ip) if ip else LIM["t_ip"]]
    x0 = list(pose["Thumb"])
    other = rig.cache.get(f"thumbsol_{'R' if side == 'L' else 'L'}_{tag}") if tag else None

    def cost(x):
        X = _skin_lbs(g, P0, Wt, x) + moved
        d, depth = surface(X)
        e = abs(float(d[pad].min()) - gap) / mm_u
        c = e * e if e <= 3.0 else 6.0 * e - 9.0        # far off, the ranges below win over the distance
        c += _huber(np.maximum(depth - rest_in, 0.0) / (0.25 * mm_u))
        for sf in others:
            c += _huber(sf(X)[1] / (0.25 * mm_u))
        ph, nn, over = _palm_heights(h, X)
        need = np.where(over & outer, ph + np.where(rest_depth > 0, -rest_depth, palm_keep) - nn, 0.0)
        c += _huber(np.maximum(need, 0.0) / (0.5 * mm_u))
        for i, (lo, hi) in enumerate(lim):
            if x[i] < lo:
                c += ((lo - x[i]) / 0.5) ** 2
            elif x[i] > hi:
                c += ((x[i] - hi) / 0.5) ** 2
        if meta_out is not None:
            jt, _ = _digit_points(g, x)
            out = math.degrees(math.asin(_clamp((jt[1] - jt[0]).normalized().dot(h.normal), -1.0, 1.0)))
            if out < meta_out[0]:
                c += ((meta_out[0] - out) / 0.5) ** 2
            elif out > meta_out[1]:
                c += ((out - meta_out[1]) / 0.5) ** 2
        if spread is not None:
            sp_ = _thumb_spread(h, x)
            if sp_ < spread[0]:
                c += ((spread[0] - sp_) / 0.5) ** 2
            elif sp_ > spread[1]:
                c += ((sp_ - spread[1]) / 0.5) ** 2
        c += sum(((x[i] - x0[i]) / 30.0) ** 2 for i in range(5)) * 0.05
        if other is not None:
            c += THUMB_TWIN * sum(((x[i] - other[i]) / 10.0) ** 2 for i in range(5))
        if web_q is not None:
            over = np.maximum(web_q(x) - web[0], 0.0) / web[1]
            c += float(np.sum(over * over))
        return c

    best = None
    if quick:
        x, v = _nelder_mead(cost, [_clamp(x0[i], lim[i][0], lim[i][1]) for i in range(5)], [5.0] * 5, iters=120)
        x, v = _nelder_mead(cost, x, [1.5] * 5, iters=80)
        return list(x)
    cands = [x0] + [list(s_) for s_ in starts]
    mid = [0.5 * (lo + hi) for lo, hi in lim]
    cands.append([x0[0], x0[1], x0[2], mid[3], mid[4]])
    # starts away from the first guess too (a guess with the thumb inside a finger can trap the search)
    for kind in ("relaxed", "open", "fist"):
        d0 = _thumb_default(kind)
        cands.append([_clamp(d0[i], lim[i][0], lim[i][1]) for i in range(5)])
    rough = sorted((_nelder_mead(cost, st, [6.0] * 5, iters=160) for st in cands), key=lambda r: r[1])
    for x, v in rough[:2]:
        x, v = _nelder_mead(cost, x, [4.0] * 5, iters=300)
        x, v = _nelder_mead(cost, x, [1.5] * 5, iters=200)
        if best is None or v < best[1]:
            best = (x, v)
    if other is not None:
        x, v = _nelder_mead(cost, list(other), [1.5] * 5, iters=250)
        # the other hand's answer wins when it does about as well, and also when its pad reaches the surface as
        # near as the best one's with at most a trace of skin pressed in (cost 4: half a millimetre): a second
        # answer can touch with another part of the pad, the thumb turned another way (Skywright's right thumb
        # in hand_point lay off to the side, touching the middle finger only with the edge of its pad)
        def reach(xx):
            return abs(float(surface(_skin_lbs(g, P0, Wt, xx) + moved)[0][pad].min()) - gap)

        if v <= best[1] + 1.0 or (v <= best[1] + 4.0 and reach(x) <= reach(best[0]) + 0.3 * mm_u):
            best = (x, v)
    if tag:
        rig.cache[f"thumbsol_{side}_{tag}"] = list(best[0])
    if info is not None:
        info["gap_m"] = float(surface(_skin_lbs(g, P0, Wt, best[0]) + moved)[0][pad].min()) * rig.m_per_unit
    return list(best[0])


def _huber(q, k=4.0):
    """Sum over q (>= 0) of q^2, growing only linearly past k (a search far inside still finds its way out)."""
    q = np.asarray(q, float)
    return float(np.sum(np.where(q <= k, q * q, 2.0 * k * q - k * k)))


PAIRS = (("Index", "Mid"), ("Mid", "Ring"), ("Ring", "Pinky"))
FINGER_GAP_M = 0.0005   # metres of skin kept between neighbouring fingers (or their bind-pose overlap, if more)


def _rest_pose(h):
    return {d: list(h.digits[d].rest) if d != "Thumb" else [0.0, 0.0, 0.0, h.digits[d].rest[3], h.digits[d].rest[4]]
            for d in DIGITS}


def _outer_skin(hp, d):
    """A finger's skin beyond its knuckle band: the middle and end segments' (the base segment's skin
    blends into the web and the palm, where neighbours share it)."""
    return hp.seg[d][1] | hp.seg[d][2]


def _pair_gap(rig, side, pose, a, b):
    """The skin gap (units) between two posed fingers: the least distance from either one's outer skin to
    the other's skin, negative where it is inside the other."""
    hp = _hand_points(rig, side)
    ga = float(_finger_surface(rig, side, pose, b, outer=True)(_posed_hand(rig, side, pose, (a,))[_outer_skin(hp, a)])[0].min())
    gb = float(_finger_surface(rig, side, pose, a, outer=True)(_posed_hand(rig, side, pose, (b,))[_outer_skin(hp, b)])[0].min())
    return min(ga, gb)


DIGIT_INSIDE_NEAR_M = 0.02   # _digit_inside: skin further than this from the other digit's surface is not tested
DIGIT_INSIDE_RAY_M = 0.3     # ... and the confirming ray reaches this far (both as the contact critics' pinch_inside.py)


def _digit_inside(rig, side, pose, a, b, X=None):
    """How deep (units) digit a's own skin lies inside digit b's in a hand pose, taken as the contact critics take
    it (their pinch_inside.py, the measure behind contact-r5-10 and the Characters gate's "nothing deeper than
    2 mm"): b's surface is the skin triangles whose corners are all b's own points; a point of a is inside where
    it is on the inner side of its nearest point of that surface (within DIGIT_INSIDE_NEAR_M) and a ray from it,
    away from that point, leaves through the back of a triangle (within DIGIT_INSIDE_RAY_M). Measured on the
    hand's skin as _posed_hand poses it (X: those positions, if the caller has them). (2026-12-06: _pair_gap's own
    measure reads Rafi's right index and middle finger 8.9 mm inside each other in the bind pose, where they lie
    clear, so _spread_skin never moved them apart.)"""
    hp = _hand_points(rig, side)
    idx = np.nonzero(hp.own[a])[0]
    tri = hp.T[hp.own[b][hp.T].all(axis=1)] if len(hp.T) else hp.T
    if not len(tri) or not len(idx):
        return 0.0
    if X is None:
        X = _posed_hand(rig, side, pose)
    used, loc = np.unique(tri, return_inverse=True)
    bvh = BVHTree.FromPolygons(X[used].tolist(), loc.reshape(-1, 3).tolist(), all_triangles=True)
    near, far = DIGIT_INSIDE_NEAR_M / rig.m_per_unit, DIGIT_INSIDE_RAY_M / rig.m_per_unit
    deep = 0.0
    for i in idx:
        p = Vector(X[i])
        at, nrm, _fi, d = bvh.find_nearest(p, near)
        if at is None or d < 1e-7:
            continue
        D = p - at
        if D.dot(nrm) >= 0.0:
            continue
        dv = D.normalized()
        hit, hn, _, _ = bvh.ray_cast(p, dv, far)
        if hit is not None and hn.dot(dv) > 0.0:
            deep = max(deep, d)
    return deep


def _spread_skin(rig, side, pose, gap_m=FINGER_GAP_M, close_m=None, pairs=PAIRS, movers=None, max_turn=8.0,
                 step=0.5):
    """Neighbouring fingers measured on the skin: where two would sink into each other (deeper than they
    already touch in the bind pose), the outer one turns away at the knuckle (the index toward the thumb,
    the ring and little fingers toward the little-finger side; movers = {pair: (finger, +1 or -1)}
    overrides) until their skins are gap_m apart. With close_m, fingers further apart than that turn toward
    each other instead (a cup that holds water). At most max_turn degrees per finger."""
    h = rig.hands[side]
    pose = {d: list(v) for d, v in pose.items()}
    rest = _rest_pose(h)
    mpu = rig.m_per_unit
    for a, b in pairs:
        mover, sign = (movers or {}).get((a, b), (a, 1.0) if a == "Index" else (b, -1.0))
        lo = min(gap_m / mpu, _pair_gap(rig, side, rest, a, b) - 0.0002 / mpu)
        turned = 0.0
        g = _pair_gap(rig, side, pose, a, b)
        while g < lo and turned < max_turn:
            pose[mover][1] += sign * step
            turned += step
            g = _pair_gap(rig, side, pose, a, b)
        if close_m is not None:
            while g > close_m / mpu and turned > -max_turn:
                pose[mover][1] -= sign * step
                turned -= step
                g2 = _pair_gap(rig, side, pose, a, b)
                if g2 < lo:
                    pose[mover][1] += sign * step
                    break
                g = g2
    return pose


def _clear_palm_skin(rig, side, pose, keep_m=0.0005, digits=FINGERS):
    """Curled fingers measured on the skin: a finger whose outer skin (middle and end segments) would sink
    into the palm's (deeper than in the bind pose) opens, at the knuckle and middle joint together, the least
    that keeps it keep_m off it. Only the palm short of the knuckle band counts (the skin over the knuckles
    folds with the fingers)."""
    h = rig.hands[side]
    hp = _hand_points(rig, side)
    pose = {d: list(v) for d, v in pose.items()}
    keep = keep_m / rig.m_per_unit
    u_all = (hp.P - np.array(h.origin)) @ np.array(h.along)
    for d in digits:
        m = _outer_skin(hp, d)
        ph0, n0, ov0 = _palm_heights(h, hp.P[m])
        allow = np.where(ov0, np.maximum(ph0 - n0, 0.0), 0.0)

        def depth(prm, d=d, m=m, allow=allow):
            trial = dict(pose)
            trial[d] = prm
            X = _posed_hand(rig, side, trial, (d,))[m]
            ph, nn, ov = _palm_heights(h, X)
            ov &= ((X - np.array(h.origin)) @ np.array(h.along)) < 0.8 * h.hand_len
            need = np.where(ov, ph + np.where(allow > 0, -allow, keep) - nn, -1.0)
            return float(need.max())

        if depth(pose[d]) <= 0.0:
            continue
        for k in range(1, 41):
            trial = _vary(d, pose[d], -1.0 * k)
            if depth(trial) <= 0.0 or k == 40:
                pose[d] = trial
                break
    return pose


def _thumb_spread(h, prm):
    """Degrees the thumb's metacarpal points from the hand's long axis toward the thumb side, in the palm's
    plane (the spread a hand-anatomy measure calls radial abduction)."""
    j, _ = _digit_points(h.digits["Thumb"], prm)
    c = (j[1] - j[0]).normalized()
    c = c - h.normal * c.dot(h.normal)
    return math.degrees(math.atan2(c.dot(h.radial), c.dot(h.along)))


def _thumb_meta_out(h, prm):
    """Degrees the thumb's metacarpal stands out of the palm's plane toward the palm side."""
    j, _ = _digit_points(h.digits["Thumb"], prm)
    return math.degrees(math.asin(_clamp((j[1] - j[0]).normalized().dot(h.normal), -1.0, 1.0)))


def _build_poses(rig, side):
    h = rig.hands[side]
    P = {}
    th = h.digits["Thumb"]
    rt = th.radius[2]

    # relaxed: cascade, small spread; thumb pad near the side of the index's middle segment
    rel = _fingers(h, side, RELAXED, (3.5, 3.0, 4.5))
    rel = _spread_skin(rig, side, _clear_palm_skin(rig, side, _separate(h, _clear_palm(h, rel))))
    tgt = _index_side_point(h, rel, 1, rt * 0.45, 0.35) + h.normal * (h.digits["Index"].radius[1] * 0.4)
    jj, _ = _digit_points(h.digits["Index"], rel["Index"])
    padd = (jj[1].lerp(jj[2], 0.35) - tgt).normalized()
    rel["Thumb"] = _thumb_ik(h, rel, tgt, padd, _thumb_default("relaxed"), avoid=("Index",), flex_min=(10.0, 14.0),
                             meta_out=(30.0, 40.0))
    # The resting thumb is turned partway toward the palm (its metacarpal 30-40 degrees out of the palm's
    # plane), softly bent (MCP 10-15, IP 10-20), with its pad by the side of the index. A thumb too short
    # for its pad to come within 5 mm of the index that way (Rafi's reaches only to his index knuckle) turns
    # in less, 5 degrees at a time down to 20-30, so it still lies by the index instead of standing off it.
    surf = _finger_surface(rig, side, rel, "Index", (0, 1))
    for lo in (30.0, 25.0, 20.0):
        info = {}
        x = _thumb_contact(rig, side, rel, surf, 0.0015, meta_out=(lo, lo + 10.0), mcp=(10.0, 15.0), ip=(10.0, 20.0),
                           info=info, tag=f"relaxed{lo:.0f}")
        if info["gap_m"] <= 0.005:
            break
    rel["Thumb"] = x
    P["relaxed"] = _limit(rel)

    # open (wave, cheer, greet): open but alive
    op = _fingers(h, side, OPEN, (6.0, 5.5, 7.0))
    op = _separate(h, op)
    g = th
    # thumb out about 35 degrees from the index, a little in front of the palm, softly bent
    dir_open = (_rot(h.normal, 0.0) @ h.along)
    probe = _rot(h.normal, 35.0) @ h.along
    if (probe - h.along).dot(h.radial) < 0:
        probe = _rot(h.normal, -35.0) @ h.along
    dir_open = (probe + h.normal * 0.35).normalized()
    tgt = g.joints[1] + dir_open * (g.lengths[1] + g.lengths[2]) * 0.98
    op["Thumb"] = _thumb_ik(h, op, tgt, None, _thumb_default("open"), avoid=("Index",), flex_min=(4.0, 8.0))
    P["open"] = _limit(op)

    # soft fist (running): loose, thumb resting along the index finger
    sf = _fingers(h, side, SOFT_FIST, (1.0, 1.0, 1.5))
    sf = _spread_skin(rig, side, _clear_palm_skin(rig, side, _separate(h, _clear_palm(h, sf), together=True)))
    tgt = _index_side_point(h, sf, 1, rt * 0.05)
    jj, _ = _digit_points(h.digits["Index"], sf["Index"])
    padd = (jj[1].lerp(jj[2], 0.5) - tgt).normalized()
    sf["Thumb"] = _thumb_ik(h, sf, tgt, padd, _thumb_default("fist"), avoid=("Index",), flex_min=(18.0, 22.0),
                            meta_out=(25.0, 45.0))
    sf["Thumb"] = _thumb_contact(rig, side, sf, _finger_surface(rig, side, sf, "Index", (1,)), THUMB_REST_GAP_M,
                                 meta_out=(20.0, 45.0), mcp=(15.0, 45.0), ip=(10.0, 45.0), avoid=("Index",),
                                 tag="soft_fist")
    P["soft_fist"] = _limit(sf)

    # grip: wrap a bar about 3 cm thick (final size)
    P["grip"], rig.cache[f"bar_{side}"] = _grip_pose(rig, h, side)

    # flat press: palm flat, fingers spread a little and nearly straight, thumb out along the surface
    fp = {}
    sp = _spreads(h, (6.0, 5.0, 6.5))
    for d, (pip, dip) in dict(Index=(6, 5), Mid=(6, 5), Ring=(7, 5), Pinky=(8, 6)).items():
        g = h.digits[d]
        best = None
        for mcp in [x * 0.5 for x in range(-24, 17)]:      # pick the MCP that lays the fingertip on the surface
            pad, _ = _pad_point(g, [mcp, sp[d], pip, dip])
            lvl = (pad - h.origin).dot(h.normal)
            err = abs(lvl - h.palm_level)
            if best is None or err < best[0]:
                best = (err, mcp)
        fp[d] = [best[1], sp[d], pip, dip]
    fp = _separate(h, fp)
    probe = _rot(h.normal, 42.0) @ h.along
    if (probe - h.along).dot(h.radial) < 0:
        probe = _rot(h.normal, -42.0) @ h.along
    tgt = th.joints[1] + probe * (th.lengths[1] + th.lengths[2]) * 0.97
    tgt = tgt + h.normal * ((h.palm_level - th.radius[2]) - (tgt - h.origin).dot(h.normal))
    fp["Thumb"] = _thumb_ik(h, fp, tgt, h.normal.copy(), _thumb_default("flat"), w_pad=0.4, avoid=("Index",),
                            flex_min=(0.0, 4.0))
    fp = _press_flat(rig, side, _limit(fp, pressure=True))
    P["flat_press"] = _limit(fp, pressure=True)

    # pinch (chalk, bead): thumb, index and middle tips meet around a 1 cm stick; ring and pinky curl more
    P["pinch"], rig.cache[f"pinch_{side}"] = _pinch_pose(rig, h, side)

    # point: index out but gently curved, the others curled, thumb over the middle finger
    pt = _fingers(h, side, dict(Index=(6, 8, 5), **POINT_CURL), (2.0, 1.0, 1.5))
    pt = _spread_skin(rig, side, _clear_palm_skin(rig, side, _separate(h, _clear_palm(h, pt), together=True)))
    gm = h.digits["Mid"]
    jm, Wm = _digit_points(gm, pt["Mid"])
    seg_mid = jm[1].lerp(jm[2], 0.55)
    out_dir = (h.radial * 0.6 - h.along * 0.2 + h.normal * 0.8).normalized()
    tgt = seg_mid + out_dir * (gm.radius[1] + rt * 0.1)
    pt["Thumb"] = _thumb_ik(h, pt, tgt, (seg_mid - tgt).normalized(), _thumb_default("fist"), avoid=("Index", "Mid"),
                            flex_min=(10.0, 14.0))
    pt["Thumb"] = _thumb_contact(rig, side, pt, _finger_surface(rig, side, pt, "Mid", (1,)), 0.001,
                                 mcp=(5.0, 50.0), ip=(5.0, 50.0), avoid=("Index",), tag="point")
    P["point"] = _limit(pt)

    # cup (palm up, carrying something small): fingers together and softly curled, thumb along the index
    cu = _fingers(h, side, CUP, (0.5, 0.5, 1.0))
    cu = _spread_skin(rig, side, _separate(h, cu, together=True), close_m=0.001)
    tgt = _index_side_point(h, cu, 0, rt * 0.3) + h.normal * (rt * 0.5)
    cu["Thumb"] = _thumb_ik(h, cu, tgt, -h.radial, _thumb_default("relaxed"), avoid=("Index",), flex_min=(6.0, 10.0))
    cu["Thumb"] = _thumb_contact(rig, side, cu, _finger_surface(rig, side, cu, "Index", (0, 1)), THUMB_REST_GAP_M,
                                 mcp=(6.0, 25.0), ip=(8.0, 25.0), tag="cup")
    P["cup"] = _limit(cu)
    return P


def _close_on(g, prm, collide, rates=(1.0, 1.3, 0.9), limits=(88.0, 98.0, 75.0), step=0.5):
    """Close a finger the way a hand closes on an object: MCP, PIPJ and DIP flex together; when a segment
    touches, that joint and the ones before it stop and the rest keep closing."""
    prm = list(prm)
    idx = (0, 2, 3)
    active = [True, True, True]
    for _ in range(800):
        if not any(active):
            break
        trial = list(prm)
        for k in range(3):
            if active[k]:
                trial[idx[k]] = min(limits[k], trial[idx[k]] + rates[k] * step)
        if trial == prm:
            break
        j, _ = _digit_points(g, trial)
        hit = next((si for si in range(3) if collide(j[si], j[si + 1], g.radius[si])), None)
        if hit is None:
            prm = trial
            for k in range(3):
                if prm[idx[k]] >= limits[k]:
                    active[k] = False
        else:
            for k in range(hit + 1):
                active[k] = False
    return prm


def _wrap_angle(c, e1, e2, pts):
    """Degrees a finger wraps round a bar (axis through c, seen in the plane e1, e2), summed joint to
    joint from the knuckle to the tip, so wraps past 180 degrees count fully."""
    tot = 0.0
    for p, q in zip(pts[:-1], pts[1:]):
        a, b = p - c, q - c
        a1, a2, b1, b2 = a.dot(e1), a.dot(e2), b.dot(e1), b.dot(e2)
        tot += math.degrees(math.atan2(a1 * b2 - a2 * b1, a1 * b1 + a2 * b2))
    return tot


GRIP = dict(Index=(55, 72, 45), Mid=(60, 78, 48), Ring=(63, 80, 50), Pinky=(66, 78, 48))


def _grip_pose(rig, h, side):
    """A power grip on a bar about 3 cm thick (final size) lying across the hand along the knuckle line.

    The fingers keep a natural power-grip shape (GRIP, the usual cascade) and are opened together just
    enough for the bar to fit inside them: in front of the palm, with the middle and ring fingers wrapped
    at least half way round it. Fingers that don't yet touch it then close on it, and the thumb closes on
    the bar from the other side."""
    R = 0.015 / rig.m_per_unit
    L = h.hand_len
    mcps = {d: h.digits[d].joints[0] for d in FINGERS}
    u = (mcps["Index"] - mcps["Pinky"]).normalized()
    k0 = sum(mcps.values(), Vector()) / 4
    e2 = (h.normal - u * h.normal.dot(u)).normalized()
    e1 = e2.cross(u).normalized()
    if e1.dot(h.along) < 0:
        e1 = -e1
    if GRIP_TILT_DEG:   # the bar across the palm obliquely: its little-finger end nearer the wrist
        t_ = math.radians(GRIP_TILT_DEG)
        u = (u * math.cos(t_) + e1 * math.sin(t_)).normalized()
        e1 = e2.cross(u).normalized()
        if e1.dot(h.along) < 0:
            e1 = -e1
    sp = _spreads(h, (1.0, 1.0, 1.5))
    half = 0.5 * (mcps["Index"] - mcps["Pinky"]).length
    n_e2 = e2.dot(h.normal)
    xs = np.linspace(-0.8 * L, 0.7 * L, 121)
    ys = np.linspace(-0.2 * L, 1.4 * L, 121)
    Hx = []
    for x in xs:
        worst = -1e9
        for t in (-1.0, -0.5, 0.0, 0.5, 1.0):
            P = k0 + e1 * float(x) + u * (t * half)
            if 0.0 < (P - h.origin).dot(h.along) < 0.98 * L:
                worst = max(worst, palm_height(h, P) - (P - h.origin).dot(h.normal))
        Hx.append(worst / n_e2 if worst > -1e8 else -1e3)
    Hx = np.array(Hx)
    X, Y = np.meshgrid(xs, ys, indexing="ij")

    def pose_at(f):
        return {d: [GRIP[d][0] * f, sp[d], GRIP[d][1] * f, GRIP[d][2] * f] for d in FINGERS}

    def fit(pose):
        clear = Y - Hx[:, None]
        wind = {}
        for d in FINGERS:
            g = h.digits[d]
            j, _ = _digit_points(g, pose[d])
            pts = [((q - k0).dot(e1), (q - k0).dot(e2)) for q in j]
            for i in range(3):
                a, b = pts[i], pts[i + 1]
                dx, dy = b[0] - a[0], b[1] - a[1]
                l2 = dx * dx + dy * dy
                t = np.clip(((X - a[0]) * dx + (Y - a[1]) * dy) / max(l2, 1e-18), 0.0, 1.0)
                clear = np.minimum(clear, np.hypot(X - (a[0] + t * dx), Y - (a[1] + t * dy)) - g.radius[i])
            if d in ("Mid", "Ring"):
                w = np.zeros_like(X)
                for i in range(3):
                    ax, ay = pts[i][0] - X, pts[i][1] - Y
                    bx, by = pts[i + 1][0] - X, pts[i + 1][1] - Y
                    w += np.degrees(np.arctan2(ax * by - ay * bx, ax * bx + ay * by))
                wind[d] = w
        ok = (wind["Mid"] >= 150.0) & (wind["Ring"] >= 150.0)
        if not ok.any():
            return -1e9, None
        cl = np.where(ok, clear, -1e9)
        k = int(np.argmax(cl))
        i, jj = divmod(k, cl.shape[1])
        return float(cl[i, jj]), k0 + e1 * float(xs[i]) + e2 * float(ys[jj])

    f, c = None, None
    prev = None
    for step in range(21):
        ff = 1.3 - 0.05 * step
        r, cc = fit(pose_at(ff))
        if r >= R:
            f, c = ff, cc
            if prev is not None:  # refine between this and the more closed shape that didn't fit
                lo, hi = ff, prev
                for _ in range(6):
                    mid = 0.5 * (lo + hi)
                    r2, c2 = fit(pose_at(mid))
                    if r2 >= R:
                        lo, f, c = mid, mid, c2
                    else:
                        hi = mid
            break
        prev = ff
    if c is None:  # no shape encloses the bar: hold it loosely in front of the palm
        f = 0.8
        x = -0.25 * L
        c = k0 + e1 * x + e2 * (float(np.interp(x, xs, Hx)) + R)
    pose = pose_at(f)

    def touches(a, b, r):
        return _seg_line(a, b, c, u) < R + r * 0.95

    for d in FINGERS:
        pose[d] = _close_on(h.digits[d], pose[d], touches, step=0.5)
    pose = _spread_skin(rig, side, _separate(h, pose, together=True))
    th = h.digits["Thumb"]
    gi = h.digits["Index"]
    ji, _ = _digit_points(gi, pose["Index"])
    u_idx = (ji[1] - c).dot(u)

    def goal(pad, padn):
        # pad on the bar's surface, near the index finger along the bar, facing the bar
        w = pad - c
        along_bar = w.dot(u)
        radial_d = (w - u * along_bar).length
        cst = ((radial_d - (R + 0.0005 / rig.m_per_unit)) / sum(th.lengths)) ** 2
        lo_, hi_ = u_idx - 1.5 * gi.radius[1], u_idx + 2.5 * gi.radius[1]
        if along_bar < lo_:
            cst += ((lo_ - along_bar) / sum(th.lengths)) ** 2
        elif along_bar > hi_:
            cst += ((along_bar - hi_) / sum(th.lengths)) ** 2
        toward = -(w - u * along_bar).normalized()
        cst += 0.004 * (1.0 - padn.dot(toward))
        # as far round the front of the bar (away from the palm) as the thumb reaches: it closes over it
        cst += 0.03 * max(0.0, 0.9 + toward.dot(e2)) ** 2
        return cst

    pose["Thumb"] = _thumb_ik(h, pose, None, None, _thumb_default("fist"), avoid=("Index", "Mid"),
                              bar=(c, u, R), goal=goal)
    rig.cache[f"grip_close_{side}"] = f
    # The bar lies against the palm at the finger bases (seated on the palm's skin); the fingers wrap round it
    # on its skin (_wrap_fit, each segment just on it), then the thumb closes over it from the other side (on its skin,
    # bent at both outer joints, not into the index); where the palm, the web or the ball of the thumb would
    # still be inside the bar, the bar moves out of the palm and the hand closes on it again.
    half = 0.06 / rig.m_per_unit
    hp = _hand_points(rig, side)
    fixed = ~(hp.own["Index"] | hp.own["Mid"] | hp.own["Ring"] | hp.own["Pinky"])
    un = np.array(u)
    pose = _limit(pose)
    gap = GRIP_GAP_M / rig.m_per_unit
    # where along the hand the bar lies: the seat (GRIP_SEATS_MM) whose fitted fingers come nearest it. The
    # second hand solved starts from the first one's answer (the bar in the same place in the hand, the same
    # bends), so a mirror-built character holds it alike in both hands (Rafi's right hand, solved on its own,
    # sat the bar a millimetre further out and turned its thumb the other way)
    other = rig.cache.get(f"grip_solution_{'R' if side == 'L' else 'L'}")
    twin = other["fingers"] if other else None
    if other is not None:
        a_best = other["seat"]
        c = _seat_bar(rig, side, k0 + e1 * other["x"] + e2 * other["y"], u, R, half, gap, e2)
        start = {d: list(v) for d, v in pose.items()}
        for d in FINGERS:
            start[d] = [twin[d][0], pose[d][1], twin[d][2], twin[d][3]]
        pose, _ = _wrap_fit(rig, side, start, c, u, R, half, gap, FINGERS, coarse=False, twin=twin)
    else:
        best = None
        for a_mm in GRIP_SEATS_MM:
            c_a = _seat_bar(rig, side, k0 - e1 * (a_mm * 0.001 / rig.m_per_unit) + e2 * (c - k0).dot(e2), u, R,
                            half, gap, e2)
            p_a, v_a = _wrap_fit(rig, side, pose, c_a, u, R, half, gap, FINGERS)
            v_a += GRIP_SEAT_PRIOR * (a_mm - GRIP_SEAT_MM) ** 2
            if best is None or v_a < best[0]:
                best = (v_a, c_a, p_a, a_mm)
        _, c, pose, a_best = best
    rig.cache[f"grip_seat_{side}"] = a_best
    for it in range(4):
        if it:
            pose, _ = _wrap_fit(rig, side, pose, c, u, R, half, gap, FINGERS, coarse=False, twin=twin)
        pose["Thumb"] = _thumb_contact(rig, side, pose, _cyl_surface(c, u, R, half), GRIP_GAP_M, mcp=GRIP_THUMB[0],
                                       ip=GRIP_THUMB[1], avoid=("Index",), web=GRIP_WEB, tag="grip")
        rel = _posed_hand(rig, side, pose)[fixed] - np.array(c)
        t = rel @ un
        rad = np.linalg.norm(rel - np.outer(t, un), axis=1)
        deep = (np.abs(t) <= half) & (rad < R)
        if not deep.any() or it == 3:
            break
        c = c + e2 * float(R + GRIP_GAP_M / rig.m_per_unit - rad[deep].min())
    rig.cache[f"grip_fingers_{side}"] = {d: list(pose[d]) for d in FINGERS}
    rig.cache[f"grip_solution_{side}"] = dict(seat=a_best, x=(c - k0).dot(e1), y=(c - k0).dot(e2),
                                              fingers={d: list(pose[d]) for d in FINGERS})
    return _limit(pose), (c, u, R)


PINCH_DIR = (0.62, -0.35, 0.70)  # held stick, back end to tip: along the hand, to the thumb side, out of the palm
STICK_TIP_OUT = 0.03   # metres (final size) the held stick's tip stands out past the tripod centre (held at its middle)
STICK_LENGTH = 0.06    # metres, the chalk gestures.py draws with
# (2026-12-06, contact-r5-10, deform-r3-6: the chalk hold's index and middle fingers lay 2.2 to 4.1 mm inside each
# other on both characters, Rafi's left ring finger 1.7 mm inside his thumb; the Characters gate allows 2 mm.)
# To reach the stick from both sides the solve had turned the two fingers across each other at the knuckles
# (Rafi's right index 12 degrees toward the middle finger from its rest spread, the middle 10 toward the index),
# so their middle segments crossed. _pinch_apart turns them back apart, the index toward the thumb and the middle
# finger toward the little finger, PINCH_APART_STEP degrees each at a time, closing both onto the stick again
# after every step, until neither lies more than PINCH_APART_M inside the other (_digit_inside, the critics'
# measure) or each has turned PINCH_APART_MAX; then curls a free finger whose skin lies inside the thumb's (or the
# thumb's inside it) by the least of PINCH_FREE_TRY degrees, either way, that brings it out without putting it
# into its neighbours or the stick.
PINCH_APART_M = 0.0005
PINCH_APART_STEP = 1.0
PINCH_APART_MAX = 14.0
PINCH_FREE_TRY = (2.0, -2.0, 4.0, -4.0, 6.0, -6.0, 8.0, -8.0, 10.0, -10.0, 12.0, -12.0)


def _pinch_apart(rig, side, pose, c_st, a_s, rc, half):
    """The pinch pose with its index and middle fingers out of each other and its free fingers out of the thumb
    (see PINCH_APART_M), the held stick (centre c_st, axis a_s, radius rc, half-length half) left where it is.
    Returns (pose, dict of what it did, millimetres and degrees)."""
    mpu = rig.m_per_unit
    tol = PINCH_APART_M / mpu
    gap = PINCH_GAP_M / mpu
    mm = mpu * 1000.0
    pose = {d: list(v) for d, v in pose.items()}

    def crossed(p):
        X = _posed_hand(rig, side, p)
        return max(_digit_inside(rig, side, p, "Index", "Mid", X), _digit_inside(rig, side, p, "Mid", "Index", X))

    d0 = d = crossed(pose)
    turned = 0.0
    while d > tol and turned < PINCH_APART_MAX - 1e-9:
        trial = {k: list(v) for k, v in pose.items()}
        trial["Index"][1] += PINCH_APART_STEP    # spread: + toward the thumb
        trial["Mid"][1] -= PINCH_APART_STEP
        for _ in range(2):
            trial, _c = _wrap_on(rig, side, trial, c_st, a_s, rc, half, gap, ("Index", "Mid"), None)
        pose = _limit(trial)
        turned += PINCH_APART_STEP
        d = crossed(pose)
    info = dict(index_mid_mm=(round(d0 * mm, 2), round(d * mm, 2)), turned_deg=turned, free={})
    stick = _cyl_surface(c_st, a_s, rc, half)
    hp = _hand_points(rig, side)
    for f in ("Ring", "Pinky"):
        others = ("Thumb", "Mid") + (("Pinky",) if f == "Ring" else ("Ring",))

        def into(p, f=f, others=others):
            X = _posed_hand(rig, side, p)
            worst = max(max(_digit_inside(rig, side, p, f, o, X), _digit_inside(rig, side, p, o, f, X)) for o in others)
            return max(worst, float(stick(X[hp.own[f]])[1].max(initial=0.0)))

        X = _posed_hand(rig, side, pose)
        t0 = max(_digit_inside(rig, side, pose, f, "Thumb", X), _digit_inside(rig, side, pose, "Thumb", f, X))
        if t0 <= tol:
            continue
        best = None
        for s in PINCH_FREE_TRY:
            trial = dict(pose)
            trial[f] = _limit({**pose, f: _vary(f, pose[f], s)})[f]
            v = into(trial)
            if best is None or v < best[0] - 1e-12:
                best = (v, s, trial)
            if v <= tol:
                break
        if best is not None and best[0] < into(pose):
            pose = {k: list(v) for k, v in best[2].items()}
            info["free"][f] = (round(t0 * mm, 2), round(best[0] * mm, 2), best[1])
    return pose, info


def _pinch_pose(rig, h, side):
    """Tripod (precision) hold of a stick about 1 cm thick (final size), such as chalk: the index pad on
    top of it, the thumb pad on its thumb side, the middle finger under it from the little-finger side;
    the ring and little fingers curl more. The stick runs from the web of the thumb out between the
    fingertips (PINCH_DIR, in the hand's along / thumb-side / palm-side axes)."""
    rc = 0.005 / rig.m_per_unit
    pose = _fingers(h, side, dict(Index=(45, 42, 14), Mid=(50, 52, 20), Ring=(58, 66, 30), Pinky=(62, 68, 30)),
                    (1.0, 1.5, 2.0), asym=False)
    pose = _separate(h, _clear_palm(h, pose), together=True)
    a_s = (h.along * PINCH_DIR[0] + h.radial * PINCH_DIR[1] + h.normal * PINCH_DIR[2]).normalized()
    n_p = (h.normal - a_s * h.normal.dot(a_s)).normalized()
    r_p = (h.radial - a_s * h.radial.dot(a_s))
    r_p = (r_p - n_p * r_p.dot(n_p)).normalized()
    dirs = dict(Index=-n_p, Mid=(-r_p * 0.75 + n_p * 0.65).normalized(), Thumb=r_p)  # stick axis -> pad
    gi, gm, th = h.digits["Index"], h.digits["Mid"], h.digits["Thumb"]
    pi, _ = _pad_point(gi, pose["Index"])
    pm, _ = _pad_point(gm, pose["Mid"])
    S = ((pi - dirs["Index"] * rc) + (pm - dirs["Mid"] * rc)) / 2
    spr = {d: (pose[d][1] - 12.0, pose[d][1] + 12.0) for d in ("Index", "Mid")}
    for _ in range(6):
        pose["Index"] = _finger_reach(h, "Index", pose["Index"], S + dirs["Index"] * rc, spread_range=spr["Index"])
        pose["Mid"] = _finger_reach(h, "Mid", pose["Mid"], S + dirs["Mid"] * rc, spread_range=spr["Mid"])
        pose["Thumb"] = _thumb_ik(h, pose, S + dirs["Thumb"] * rc, -dirs["Thumb"], _thumb_default("fist"),
                                  w_pad=0.4, avoid=("Ring",), iters=400, flex_min=(6.0, 10.0))
        pi, _ = _pad_point(gi, pose["Index"])
        pm, _ = _pad_point(gm, pose["Mid"])
        pt, _ = _pad_point(th, pose["Thumb"])
        S = ((pi - dirs["Index"] * rc) + (pm - dirs["Mid"] * rc) + (pt - dirs["Thumb"] * rc)) / 3
    miss = [(pi - (S + dirs["Index"] * rc)).length, (pm - (S + dirs["Mid"] * rc)).length,
            (pt - (S + dirs["Thumb"] * rc)).length]
    # the pads on the stick's real surface: no skin inside it, the thumb, index and middle each just on it.
    # The stick's back end lies against the web of the thumb; where the rest of the hand's skin (web, palm,
    # the thumb's base behind the stick's middle, ring and little fingers) would be inside it (flat or rounded
    # ends alike), the stick moves out, square to its axis, away from that skin, and the pads close on it again.
    half = 0.5 * STICK_LENGTH / rig.m_per_unit
    hp = _hand_points(rig, side)
    base = hp.own["Thumb"] & (hp.W["Thumb"][2] < 0.3)        # the thumb away from its pad
    rest = ~(hp.own["Index"] | hp.own["Mid"] | hp.own["Thumb"]) | base
    base = base[rest]
    un = np.array(a_s)
    pose = _spread_skin(rig, side, _limit(pose), movers={("Index", "Mid"): ("Mid", -1.0)})
    for it in range(4):
        c_st = S + a_s * ((STICK_TIP_OUT - 0.5 * STICK_LENGTH) / rig.m_per_unit)
        pose, _ = _wrap_on(rig, side, pose, c_st, a_s, rc, half, PINCH_GAP_M / rig.m_per_unit, ("Index", "Mid"), None)
        pose["Thumb"] = _thumb_contact(rig, side, pose, _cyl_surface(c_st, a_s, rc, half), PINCH_GAP_M,
                                       mcp=(5.0, 55.0), ip=(5.0, 60.0), avoid=("Index", "Mid"))
        X = _posed_hand(rig, side, pose)[rest]
        rel = X - np.array(c_st)
        t = rel @ un
        radv = rel - np.outer(t, un)
        rad = np.linalg.norm(radv, axis=1)
        over = np.maximum(np.abs(t) - half, 0.0)             # past an end: the distance to a rounded end
        deep = (np.hypot(rad, over) < rc + PINCH_GAP_M / rig.m_per_unit) & (~base | (t < 0.0))
        if not deep.any() or it == 3:
            break
        dirs_in = radv[deep] / np.maximum(rad[deep], 1e-12)[:, None]
        away = -dirs_in.mean(axis=0)
        if np.linalg.norm(away) < 1e-6:
            break
        away /= np.linalg.norm(away)
        S = S + Vector(away) * float(rc + PINCH_GAP_M / rig.m_per_unit - rad[deep].min())
    # (2026-12-06, contact-r5-10, deform-r3-6) last, on the stick as it now lies: the index and middle fingers out
    # of each other, and the free fingers out of the thumb (_pinch_apart). The stick itself does not move, so
    # chalk_spec, the pinch socket and the chalk gestures' strokes stay where they were.
    c_st = S + a_s * ((STICK_TIP_OUT - 0.5 * STICK_LENGTH) / rig.m_per_unit)
    pose, rig.cache[f"pinch_apart_{side}"] = _pinch_apart(rig, side, _limit(pose), c_st, a_s, rc, half)
    return _limit(pose), (S, a_s, miss)


def poses(rig, side):
    key = f"poses_{side}"
    if key not in rig.cache:
        # both hands at once, the left one first: the right one's solves try the left one's answers (the thumbs,
        # tag in _thumb_contact; the press's lean, _press_flat; the grip's seat and bends); then the left one is
        # solved again with the right one's answers to try (thumbs and lean), so where the right hand's skin took
        # it to another answer, the left one takes that too where it does about as well on it (solved only once,
        # Skywright's left thumb in the grip was spread 8 deg less than his right, and Rafi's left hand pressed
        # on a plane leaned 2 deg more, its thumb 15 deg straighter at the base). The left grip keeps its own
        # seat and bends (the right one's are not offered to it). Whoever asks first, the build, a render or a
        # check, gets the same poses.
        a, b = SIDES
        rig.cache[f"poses_{a}"] = _build_poses(rig, a)
        rig.cache[f"poses_{b}"] = _build_poses(rig, b)
        grip_b = rig.cache.pop(f"grip_solution_{b}", None)
        rig.cache[f"poses_{a}"] = _build_poses(rig, a)
        if grip_b is not None:
            rig.cache[f"grip_solution_{b}"] = grip_b
    return rig.cache[key]


def hold_geometry(rig, side, kind):
    """Where the held object sits in hand_grip ("grip": the 3 cm bar) or hand_pinch ("pinch": a 1 cm
    stick such as chalk), in the armature's rest space: (start point, end point, radius). Attached to
    the hand bone; for test renders and for lining up props. On a built character the stick is read from
    its {side}_PinchSocket bone (centre at its head, along its +Y), where the game attaches it."""
    poses(rig, side)
    h = rig.hands[side]
    if kind == "grip":
        c, u, R = rig.cache[f"bar_{side}"]
        half = 0.06 / rig.m_per_unit
        return c - u * half, c + u * half, R
    centre, stick, _ = rig.cache[f"pinch_{side}"]
    arm = bpy.data.objects.get(rig.arm_name)
    sock = arm.data.bones.get(f"{side}_PinchSocket") if arm is not None and arm.type == "ARMATURE" else None
    if sock is not None:
        y = (sock.matrix_local.to_3x3() @ Vector((0.0, 1.0, 0.0))).normalized()
        centre, stick = sock.head_local.copy(), (y if y.dot(stick) >= 0.0 else -y)
    tip = centre + stick * (STICK_TIP_OUT / rig.m_per_unit)
    return tip - stick * (STICK_LENGTH / rig.m_per_unit), tip, 0.005 / rig.m_per_unit


def chalk_spec(rig, side="R"):
    """The chalk that hand_pinch (and the chalk_* actions' pinch) holds, in gestures.CHALK's format: metres
    at the final height, in the frame gestures.py builds from the right hand's joints (origin at the wrist,
    "along" to the middle finger's knuckle, "thumb side" from the little finger's knuckle toward the index
    finger's knuckle, "palm side" = thumb side x along). character_kit.py passes it on before making the
    chalk gestures, so the arm brings this chalk's tip to the slate:
        gestures.CHALK.update(hands.chalk_spec(rig))"""
    poses(rig, side)
    h = rig.hands[side]
    centre, stick, _ = rig.cache[f"pinch_{side}"]
    wrist, along, thumb = h.origin, h.along, h.radial   # built from the same joints as gestures.py's frame
    palm = thumb.cross(along) if side == "R" else along.cross(thumb)
    tip = centre + stick * (STICK_TIP_OUT / rig.m_per_unit)
    r = (tip - wrist) * rig.m_per_unit
    return {"tip": (r.dot(along), r.dot(thumb), r.dot(palm)),
            "axis": (stick.dot(along), stick.dot(thumb), stick.dot(palm)),
            "length": STICK_LENGTH}


def pinch_skin(rig, side="R", directions=200):
    """(2026-12-06) The holding hand's skin in hand_pinch as a few dozen points, in chalk_spec's frame (metres at
    the final height; origin at the wrist, "along", "thumb side", "palm side"): of the hand's skin points
    (_hand_points) posed in the pinch, the one furthest out in each of a spread of directions (its convex outline,
    which is all a clearance to a plane needs). gestures.make_station_actions keeps these off the slate: the
    knuckle joints alone let the curled ring and little fingers come within 0.4 mm of it."""
    pose = poses(rig, side)["pinch"]
    X = _posed_hand(rig, side, pose)
    h = rig.hands[side]
    wrist, along, thumb = np.array(h.origin), np.array(h.along), np.array(h.radial)
    palm = np.cross(thumb, along) if side == "R" else np.cross(along, thumb)
    A = (X - wrist) @ np.stack([along, thumb, palm], axis=1) * rig.m_per_unit
    i = np.arange(directions) + 0.5
    z = 1.0 - 2.0 * i / directions
    r = np.sqrt(np.maximum(0.0, 1.0 - z * z))
    a = i * math.pi * (3.0 - math.sqrt(5.0))
    dirs = np.stack([r * np.cos(a), r * np.sin(a), z], axis=1)
    keep = sorted(set(int(j) for j in np.argmax(A @ dirs.T, axis=0)))
    return [tuple(float(v) for v in A[j]) for j in keep]


def stress_poses(rig):
    """Extreme poses for the skinning stress test: full fist, full spread, flat hand."""
    out = {}
    for name in ("fist", "spread", "flat"):
        both = {}
        for s in SIDES:
            h = rig.hands[s]
            if name == "fist":
                p = _fingers(h, s, FIST, (0.0, 0.0, 0.0), asym=False)
                gi, gt = h.digits["Index"], h.digits["Thumb"]
                ji, _ = _digit_points(gi, p["Index"])
                mid = ji[1].lerp(ji[2], 0.5)
                gap = gi.radius[1] + gt.radius[2]
                # the thumb pad lies over the folded index's middle segment; a short thumb (Rafi's: its base
                # is 7.0 cm from there and the thumb is 6.6 cm long) settles on that segment's thumb side
                over = mid + (h.radial * 0.3 + h.normal * 0.6 + h.along * 0.6).normalized() * gap
                side = mid + h.radial * gap
                Lt = sum(gt.lengths)

                def goal(pad, padn, over=over, side=side, Lt=Lt):
                    seg = over - side
                    t = _clamp((pad - side).dot(seg) / max(seg.length_squared, 1e-12), 0.0, 1.0)
                    return ((pad - (side + seg * t)).length / Lt) ** 2 + 0.05 * ((pad - over).length / Lt) ** 2

                # a full fist bends the thumb's own joints hard too (that is what the skin test needs)
                start = [35.0, 25.0, 35.0, 45.0, 50.0]
                p["Thumb"] = _thumb_ik(h, p, over, None, start, avoid=("Index", "Mid"), flex_min=(35.0, 40.0))
                if (_pad_point(gt, p["Thumb"])[0] - over).length > 0.5 * gap:
                    p["Thumb"] = _thumb_ik(h, p, over, None, start, avoid=("Index", "Mid"), goal=goal,
                                           flex_min=(35.0, 40.0))
            elif name == "spread":
                m = h.digits["Mid"].rest[1]
                p = {d: [3.0, m + dsp, 4.0, 3.0] for d, dsp in dict(Index=16.0, Mid=0.0, Ring=-14.0, Pinky=-28.0).items()}
                p["Thumb"] = [-30.0, -15.0, -10.0, 0.0, 2.0]
            else:
                p = {d: [-8.0, h.digits[d].rest[1], 0.0, 0.0] for d in FINGERS}
                p["Thumb"] = [-10.0, -12.0, 0.0, 0.0, 2.0]
            both[s] = p
        out[name] = both
    return out


# ============================================================================================ actions
def _channelbag(act):
    slot = act.slots[0] if len(act.slots) else None
    if slot is None:
        return None
    for layer in act.layers:
        for strip in layer.strips:
            cb = strip.channelbag(slot)
            if cb is not None:
                return cb
    return None


def _ensure_channelbag(arm, act):
    cb = _channelbag(act)
    if cb is not None:
        return cb
    ad = arm.animation_data or arm.animation_data_create()
    keep, keep_slot = ad.action, getattr(ad, "action_slot", None)
    ad.action = act
    act.fcurve_ensure_for_datablock(arm, 'pose.bones["Root"].rotation_quaternion' if "Root" in arm.pose.bones else
                                    f'pose.bones["{arm.pose.bones[0].name}"].rotation_quaternion', index=0)
    cb = _channelbag(act)
    for fc in list(cb.fcurves):
        if len(fc.keyframe_points) == 0:
            cb.fcurves.remove(fc)
    ad.action = keep
    if keep is not None and keep_slot is not None:
        ad.action_slot = keep_slot
    return cb


def _key_times(act):
    cb = _channelbag(act)
    ts = set()
    if cb is not None:
        for fc in cb.fcurves:
            for k in fc.keyframe_points:
                ts.add(round(k.co.x, 4))
    if len(ts) < 2:
        f0, f1 = act.frame_range
        ts = {round(f0 + i, 4) for i in range(int(math.floor(f1 - f0)) + 1)} | {round(f1, 4)}
    return sorted(ts)


def _write_quat_keys(cb, bone, times, quats):
    path = f'pose.bones["{bone}"].rotation_quaternion'
    prev = None
    fixed = []
    for q in quats:
        q = q.normalized()
        if prev is not None and q.dot(prev) < 0:
            q = -q
        fixed.append(q)
        prev = q
    lin = bpy.types.Keyframe.bl_rna.properties["interpolation"].enum_items["LINEAR"].value
    for i in range(4):
        fc = cb.fcurves.find(path, index=i)
        if fc is None:
            fc = cb.fcurves.new(path, index=i)
            try:
                grp = cb.groups.get(bone) or cb.groups.new(bone)
                fc.group = grp
            except Exception:
                pass
        fc.keyframe_points.clear()
        fc.keyframe_points.add(len(times))
        co = []
        for t, q in zip(times, fixed):
            co += [t, q[i]]
        fc.keyframe_points.foreach_set("co", co)
        fc.keyframe_points.foreach_set("interpolation", [lin] * len(times))
        fc.update()


def _read_quats(cb, bone, times):
    path = f'pose.bones["{bone}"].rotation_quaternion'
    fcs = [cb.fcurves.find(path, index=i) for i in range(4)] if cb is not None else [None] * 4
    if any(fc is None for fc in fcs):
        return None
    return [Quaternion([fcs[i].evaluate(t) for i in range(4)]).normalized() for t in times]


def _keys_snapshot(act):
    """Every F-curve's keys of an action (to undo passes that are then run again)."""
    cb = _channelbag(act)
    snap = {}
    if cb is None:
        return snap
    for fc in cb.fcurves:
        n = len(fc.keyframe_points)
        co = [0.0] * (2 * n)
        ip = [0] * n
        fc.keyframe_points.foreach_get("co", co)
        fc.keyframe_points.foreach_get("interpolation", ip)
        snap[(fc.data_path, fc.array_index)] = (co, ip, fc.group.name if fc.group else None)
    return snap


def _keys_restore(act, snap):
    """Put an action's keys back as _keys_snapshot found them (F-curves made since are removed)."""
    cb = _channelbag(act)
    if cb is None:
        return
    for fc in list(cb.fcurves):
        if (fc.data_path, fc.array_index) not in snap:
            cb.fcurves.remove(fc)
    for (path, idx), (co, ip, grp) in snap.items():
        fc = cb.fcurves.find(path, index=idx)
        if fc is None:
            fc = cb.fcurves.new(path, index=idx)
            if grp:
                try:
                    fc.group = cb.groups.get(grp) or cb.groups.new(grp)
                except Exception:
                    pass
        fc.keyframe_points.clear()
        fc.keyframe_points.add(len(ip))
        fc.keyframe_points.foreach_set("co", co)
        fc.keyframe_points.foreach_set("interpolation", ip)
        fc.update()


class _Sampler:
    """Evaluates an action at its key times (with mesh deformation switched off for speed)."""

    def __init__(self, arm, act):
        self.arm, self.act = arm, act
        self.scene = bpy.context.scene

    def __enter__(self):
        arm = self.arm
        self.ad = arm.animation_data or arm.animation_data_create()
        self.keep = (self.ad.action, getattr(self.ad, "action_slot", None), self.scene.frame_current,
                     self.scene.frame_subframe)
        self.mods = []
        for o in _skinned_meshes(arm):
            for m in o.modifiers:
                if m.show_viewport:
                    self.mods.append(m)
                    m.show_viewport = False
        self.mute = [(tr, tr.mute) for tr in self.ad.nla_tracks]
        for tr, _ in self.mute:
            tr.mute = True
        self.ad.action = self.act
        if len(self.act.slots):
            self.ad.action_slot = self.act.slots[0]
        return self

    def at(self, t):
        i = math.floor(t)
        self.scene.frame_set(int(i), subframe=float(t - i))

    def __exit__(self, *exc):
        a, slot, f, sub = self.keep
        self.ad.action = a
        if a is not None and slot is not None:
            try:
                self.ad.action_slot = slot
            except Exception:
                pass
        for tr, m in self.mute:
            tr.mute = m
        for m in self.mods:
            m.show_viewport = True
        self.scene.frame_set(f, subframe=sub)
        return False


def _hand_world(arm, h):
    """Matrix taking the hand's rest-space points to their current armature-space positions."""
    pb = arm.pose.bones[h.bone]
    return pb.matrix @ h.B.inverted()


def _body_bone(arm):
    """The bone that carries the body's motion (Tripo: Hip, under BoneRoot)."""
    pbs = arm.pose.bones
    if "Hip" in pbs:
        return pbs["Hip"]
    roots = [pb for pb in pbs if pb.parent is None]
    for r in roots:
        if r.children:
            return r.children[0]
    return roots[0]


def _sample_motion(arm, rig, act, times):
    """Per key time and hand: hand transform, palm centre, palm normal, fingertip reference point, shoulder,
    and the body (hip) transform."""
    data = {s: [] for s in SIDES}
    hipb = _body_bone(arm)
    with _Sampler(arm, act) as S:
        for t in times:
            S.at(t)
            hip = hipb.matrix.copy()
            for s in SIDES:
                h = rig.hands[s]
                M = _hand_world(arm, h)
                R3 = M.to_3x3()
                tipref = h.digits["Mid"].tip
                sh = arm.pose.bones.get(f"{s}_Upperarm")
                data[s].append(dict(
                    M=M.copy(), palm=M @ h.palm_centre, n=(R3 @ h.normal).normalized(),
                    along=(R3 @ h.along).normalized(), tip=M @ tipref,
                    shoulder=(sh.head.copy() if sh else M @ h.origin),
                    quats={n: arm.pose.bones[n].rotation_quaternion.copy() for d in DIGITS for n in h.digits[d].bones},
                    hand_q=arm.pose.bones[h.bone].rotation_quaternion.copy(), hip=hip))
    return data


def _second_diff(xs, ts, cyclic):
    """Second time derivative at each sample. Cyclic: the last sample is the first moment of the next loop;
    across the seam the loop's own displacement (root motion, or an end that misses the start) is taken
    out, so the seam reads as the motion carrying on."""
    n = len(xs)

    def zero(x):
        return Vector() if isinstance(x, Vector) else 0.0

    def d2(xp, xi, xn, tp, ti, tn):
        h1, h2 = ti - tp, tn - ti
        if h1 <= 0 or h2 <= 0:
            return zero(xi)
        return ((xn - xi) / h2 - (xi - xp) / h1) * (2.0 / (h1 + h2))

    if n < 3:
        return [zero(x) for x in xs]
    if cyclic:
        m = n - 1
        T = ts[m] - ts[0]
        D = xs[m] - xs[0]
        out = [d2(xs[m - 1] - D, xs[0], xs[1], ts[m - 1] - T, ts[0], ts[1])]
        for i in range(1, m):
            out.append(d2(xs[i - 1], xs[i], xs[i + 1], ts[i - 1], ts[i], ts[i + 1]))
        out.append(out[0].copy() if isinstance(out[0], Vector) else out[0])
        return out
    out = [d2(xs[i - 1], xs[i], xs[i + 1], ts[i - 1], ts[i], ts[i + 1]) for i in range(1, n - 1)]
    first = out[0].copy() if isinstance(out[0], Vector) else out[0]
    last = out[-1].copy() if isinstance(out[-1], Vector) else out[-1]
    return [first] + out + [last]


def _median3(vals, cyclic):
    """Three-sample median: removes one-sample spikes (Tripo's clips step unevenly at their loop point)."""
    n = len(vals)
    if n < 3:
        return list(vals)
    out = list(vals)
    if cyclic:
        m = n - 1
        for i in range(m):
            out[i] = sorted((vals[(i - 1) % m], vals[i], vals[(i + 1) % m]))[1]
        out[m] = out[0]
    else:
        for i in range(1, n - 1):
            out[i] = sorted((vals[i - 1], vals[i], vals[i + 1]))[1]
    return out


def _smooth(vals, cyclic, passes=1):
    for _ in range(passes):
        n = len(vals)
        new = []
        for i in range(n):
            if cyclic:
                m = n - 1
                a, b, c = vals[(i - 1) % m], vals[i % m], vals[(i + 1) % m]
            else:
                a, b, c = vals[max(0, i - 1)], vals[i], vals[min(n - 1, i + 1)]
            new.append(a * 0.25 + b * 0.5 + c * 0.25)
        if cyclic:
            new[-1] = new[0]
        vals = new
    return vals


def _oscillate(drive, times_s, freq, cyclic, delay=0.0):
    """Damped spring following `drive` (degrees): the fingers' lag. Periodic steady state for cyclic clips.
    delay: seconds the spring hears the drive late (the per-finger ripple)."""
    n = len(drive)
    if n < 2:
        return [0.0] * n
    w = 2 * math.pi * freq
    T = times_s[-1] - times_s[0]
    dt = 1.0 / 480.0

    def u_at(t):
        if cyclic and T > 0:
            t = times_s[0] + ((t - times_s[0]) % T)
        if t <= times_s[0]:
            return drive[0]
        if t >= times_s[-1]:
            return drive[-1]
        lo, hi = 0, n - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if times_s[mid] <= t:
                lo = mid
            else:
                hi = mid
        f = (t - times_s[lo]) / max(1e-9, times_s[hi] - times_s[lo])
        return drive[lo] + (drive[hi] - drive[lo]) * f

    x, v = (drive[0], 0.0) if not cyclic else (0.0, 0.0)
    passes = 4 if cyclic else 1
    out = [0.0] * n
    for p in range(passes):
        t = times_s[0]
        k = 0
        res = [None] * n
        res[0] = x
        while k < n - 1:
            t_next = times_s[k + 1]
            while t < t_next - 1e-12:
                h = min(dt, t_next - t)
                u = u_at(t - delay)
                acc = w * w * (u - x) - 2 * SEC_ZETA * w * v
                v += acc * h
                x += v * h
                t += h
            k += 1
            res[k] = x
        out = res
        if not cyclic:
            break
    if cyclic:
        out[-1] = out[0]
    return out


def _secondary(rig, side, motion, times, cyclic, strength, damp=None):
    """Overlapping action: per digit, the flexion lag (degrees) of its MCP, PIPJ and DIP at each key time. Each
    finger has its own spring frequency and gain, and its middle and end joints hear the drive a little later
    than its knuckle (JOINT_LAG), so the lag rolls down the finger. damp: per key time, a factor (0..1) on the
    response (0 where the hand rests on something: a planted hand does not flop)."""
    n = len(times)
    if strength <= 0 or n < 3:
        return {d: [[0.0] * n for _ in range(3)] for d in DIGITS}
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    ts = [t / fps for t in times]
    H = rig.height_units
    tips = [m["tip"] for m in motion]
    acc = _second_diff(tips, ts, cyclic)
    an = [a.dot(m["n"]) / H for a, m in zip(acc, motion)]   # body heights / s^2 toward the palm side
    an = _smooth(_median3(an, cyclic), cyclic, passes=2)
    drive = [SEC_DEG * SEC_A0 * math.tanh(-x / SEC_A0) for x in an]
    if damp is not None:   # the drive fades where the hand rests, so a ringing spring settles there too
        drive = [x * k for x, k in zip(drive, damp)]
    out = {}
    for d in DIGITS:
        f = SEC_FREQ[d] * (1.0 + 2.0 * SEC_FREQ_SPREAD * (_hash01("freq", side, d) - 0.5))
        g = SEC_GAIN[d] * (1.0 + 0.3 * (_hash01("gain", side, d) - 0.5)) * strength
        rows = []
        for j in range(3):
            resp = _oscillate(drive, ts, f, cyclic, delay=_ripple(side, d) + JOINT_LAG[j])
            rows.append([r * g * (damp[i] if damp is not None else 1.0) for i, r in enumerate(resp)])
        out[d] = rows
    return out


def _ripple(side, d):
    """This digit's delay (s), a little different on each hand."""
    return RIPPLE[d] * (1.0 + 0.3 * (_hash01("ripple", side, d) - 0.5))


def _dilate(vals, times, fps, ease_s, cyclic):
    """The series `vals` (0..1, at frame `times`) eased in and out over ease_s seconds either way of each value
    and never below it: the largest of each value times a raised cosine of its distance (wrapped round a
    cyclic clip)."""
    n = len(vals)
    e = ease_s * fps
    if n < 2 or e <= 0.0:
        return list(vals)
    T = times[-1] - times[0]
    out = []
    for t in times:
        best = 0.0
        for tj, v in zip(times, vals):
            if v <= best:
                continue
            d = abs(t - tj)
            if cyclic and T > 0:
                d = min(d, T - d)
            if d < e + 1.0:
                best = max(best, v * (0.5 + 0.5 * math.cos(math.pi * d / (e + 1.0))))
        out.append(best)
    return out


def _shift(vals, times, fps, delay, cyclic):
    """The series `vals` (at frame `times`) heard `delay` seconds late: wrapped round a cyclic clip, held at
    its first value before a one-shot clip starts."""
    n = len(vals)
    if n < 2 or delay <= 0.0:
        return list(vals)
    T = times[-1] - times[0]
    out = []
    for t in times:
        u = t - delay * fps
        if cyclic and T > 0:
            u = times[0] + ((u - times[0]) % T)
        if u <= times[0]:
            out.append(vals[0])
            continue
        lo, hi = 0, n - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if times[mid] <= u:
                lo = mid
            else:
                hi = mid
        f = (u - times[lo]) / max(1e-9, times[hi] - times[lo])
        out.append(vals[lo] + (vals[hi] - vals[lo]) * f)
    if cyclic:
        out[-1] = out[0]
    return out


def _stagger(base, side, times, fps, cyclic, scale=1.0):
    """Each digit's changes of shape a little after the index's (RIPPLE x scale): a hand that opens or closes
    ripples across from the index to the little finger instead of moving as one block."""
    if scale <= 0.0 or len(base) < 3:
        return base
    out = [{d: list(v) for d, v in p.items()} for p in base]
    for d in DIGITS:
        # parameter -> which joint it belongs to (0 knuckle or thumb base, 1 middle joint, 2 end joint)
        joint = (0, 0, 0, 1, 2) if d == "Thumb" else (0, 0, 1, 2)
        for k in range(len(base[0][d])):
            dl = (_ripple(side, d) + JOINT_LAG[joint[k]]) * scale
            if dl <= 0.0:
                continue
            series = _shift([p[d][k] for p in base], times, fps, dl, cyclic)
            for i, x in enumerate(series):
                out[i][d][k] = x
    return out


def _alive(side, times, strength, fps):
    """Slow, small, per-finger drift so a hand never freezes; periodic over the clip."""
    n = len(times)
    out = {d: [[0.0] * n for _ in range(3)] for d in DIGITS}
    if strength <= 0 or n < 2:
        return out
    T = (times[-1] - times[0]) / fps
    if T <= 0:
        return out
    k1 = max(1, round(T * 0.22))
    k2 = max(k1 + 1, round(T * 0.37))
    for d in DIGITS:
        ph1 = 2 * math.pi * _hash01("ph1", side, d)
        ph2 = 2 * math.pi * _hash01("ph2", side, d)
        amp = (0.5, 1.1, 1.1) if d != "Thumb" else (0.6, 0.6, 0.8)
        for i, t in enumerate(times):
            x = (t - times[0]) / fps / T
            s = 0.6 * math.sin(2 * math.pi * k1 * x + ph1) + 0.4 * math.sin(2 * math.pi * k2 * x + ph2)
            for j in range(3):
                out[d][j][i] = s * amp[j] * strength * (1.0 + 0.15 * j)
    return out


def _apply_delta(pose, d, flex, alive_j):
    """Add a flexion change (degrees, at the fingertip scale; one value, or one per joint MCP/PIPJ/DIP) and
    drift to one digit's parameters."""
    p = list(pose[d])
    f0, f1, f2 = flex if isinstance(flex, (list, tuple)) else (flex, flex, flex)
    if d == "Thumb":
        p[3] += f1 * 0.7 + alive_j[1]
        p[4] += f2 * 1.0 + alive_j[2]
        p[0] += alive_j[0] * 0.5
    else:
        p[0] += f0 * SEC_JOINT[0] + alive_j[0]
        p[2] += f1 * SEC_JOINT[1] + alive_j[1]
        p[3] += f2 * SEC_JOINT[2] + alive_j[2]
    return p


def _mode_weights(rig, side, mode, motion, times, cyclic, other_motion=None):
    """Per-key-time base pose for a hand mode (list of pose dicts) and how far it presses on a surface (0..1:
    the press floors and thumb limits come in with it, see _limit)."""
    P = poses(rig, side)
    h = rig.hands[side]
    n = len(times)
    H = rig.height_units
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    if mode in P:
        return [P[mode]] * n, [1.0 if mode == "flat_press" else 0.0] * n
    if mode in ("auto", "raise_open"):
        speeds = []
        for i in range(n):
            a, b = max(0, i - 1), min(n - 1, i + 1)
            dt = (times[b] - times[a]) / fps
            speeds.append(((motion[b]["palm"] - motion[a]["palm"]).length / H / dt) if dt > 0 else 0.0)
        w = []
        for m, sp in zip(motion, speeds):
            raised = _smoothstep(-0.06, 0.04, (m["palm"].z - m["shoulder"].z) / H)
            fast = _smoothstep(0.5, 1.3, sp)
            w.append(raised if mode == "raise_open" else raised * (0.35 + 0.65 * fast))
        w = _low_pass(w, times, fps, 0.12, cyclic)
        return [_blend(P["relaxed"], P["open"], x) for x in w], [0.0] * n
    if mode == "clap":
        other = other_motion
        w = []
        th = (h.palm_level - h.back_level)
        for i in range(n):
            d = (motion[i]["palm"] - other[i]["palm"]).length if other else 1e9
            w.append(1.0 - _smoothstep(CLAP_RAMP[0] * th, CLAP_RAMP[1] * th, d))
        # the fingers flatten quickly as the palms come together and soften more slowly after they part
        # (a decay over CLAP_RELEASE_S), and the right hand's a frame behind the left's: no two hands alike
        w = _release(w, times, fps, CLAP_RELEASE_S, cyclic)
        w = _lead(w, times, fps, CLAP_LEAD_S, cyclic)
        w = _low_pass(w, times, fps, 0.02, cyclic)
        if side == "R":
            w = _shift(w, times, fps, CLAP_HAND_LAG_S, cyclic)
        flat = _clap_pose(rig, side)  # fingers closer together and only gently bent, thumb by the index
        loose = _clap_open(P)         # between claps: open and alive, a little softer than the open hand
        return [_blend(loose, flat, x) for x in w], [0.0] * n
    if mode == "ground":
        speeds = []
        for i in range(n):
            a, b = max(0, i - 1), min(n - 1, i + 1)
            dt = (times[b] - times[a]) / fps
            speeds.append(((motion[b]["palm"] - motion[a]["palm"]).length / H / dt) if dt > 0 else 0.0)
        wo, wf = [], []
        for m, sp in zip(motion, speeds):
            low = 1.0 - _smoothstep(0.012, 0.05, (m["palm"].z - rig.ground_z) / H)   # within ~1.5 cm: on it
            down = _smoothstep(0.2, 0.6, -m["n"].z)
            wf.append(low * down)
            wo.append(_smoothstep(0.6, 1.6, sp) * (1.0 - low))
        # flat from GROUND_LEAD_S before it lands (as a hand bracing for the ground does): the most the
        # coming moments ask for
        lead = GROUND_LEAD_S * fps
        wf = [max(wf[j] for j in range(i, n) if times[j] <= times[i] + lead) for i in range(n)]
        wo = _low_pass(wo, times, fps, 0.1, cyclic)
        wf = _low_pass(wf, times, fps, 0.1, cyclic)
        out = []
        for a, b in zip(wo, wf):
            base = _blend(P["relaxed"], P["open"], a)
            out.append(_blend(base, P["flat_press"], b))
        return out, list(wf)
    return [P["relaxed"]] * n, [0.0] * n


def _low_pass(vals, times, fps, tau, cyclic):
    if tau <= 0 or len(vals) < 3:
        return vals
    out = list(vals)
    for _ in range(2 if cyclic else 1):
        y = out[-1] if cyclic else out[0]
        res = []
        for i, x in enumerate(vals):
            dt = (times[i] - times[i - 1]) / fps if i > 0 else (times[1] - times[0]) / fps
            a = dt / (tau + dt)
            y = y + (x - y) * a
            res.append(y)
        # backward pass for zero lag
        y2 = res[0] if cyclic else res[-1]
        back = [0.0] * len(res)
        for i in range(len(res) - 1, -1, -1):
            dt = (times[min(i + 1, len(times) - 1)] - times[i]) / fps if i < len(times) - 1 else (times[1] - times[0]) / fps
            a = dt / (tau + dt)
            y2 = y2 + (res[i] - y2) * a
            back[i] = y2
        out = back
    if cyclic:
        out[-1] = out[0]
    return out


def _mocap_params(rig, side, motion):
    return [_quats_to_pose(rig, side, m["quats"]) for m in motion]


def _mean_pose(seq):
    keys = seq[0].keys()
    return {d: [sum(p[d][i] for p in seq) / len(seq) for i in range(len(seq[0][d]))] for d in keys}


def _std_flex(seq):
    tot = 0.0
    cnt = 0
    for d in FINGERS:
        vals = [p[d][2] for p in seq]
        m = sum(vals) / len(vals)
        tot += math.sqrt(sum((v - m) ** 2 for v in vals) / len(vals))
        cnt += 1
    return tot / cnt


def _speeds(motion, times, fps, H):
    n = len(times)
    out = []
    for i in range(n):
        a, b = max(0, i - 1), min(n - 1, i + 1)
        dt = (times[b] - times[a]) / fps
        out.append(((motion[b]["palm"] - motion[a]["palm"]).length / H / dt) if dt > 0 else 0.0)
    return out


RELEASE_RELAX_S = 0.27    # seconds over which a hand that lets go of a contact eases to relaxed, not open (a
                          # clip whose hand pressed flat would otherwise carry it on open and flat in the air)
RELEASE_KNUCKLE_S = 0.17  # seconds over which its knuckles ease out of the pressed hand's backward bend: first
RELEASE_OPEN_S = 0.27     # seconds before it eases onto its next contact over which it opens again
GRIP_STEP_MAX = 4.0       # degrees: a lone one-frame jump of a free finger joint of a clip-driven grip hand
GRIP_JUMP_RATIO = 2.0     # (_mocap_grip), a step bigger than GRIP_STEP_MAX and GRIP_JUMP_RATIO times every other
GRIP_JUMP_REACH = 3       # step within GRIP_JUMP_REACH frames of it (the clip's overall closure running ahead of one
                          # finger's own, which pulls that finger's detail down for a frame), is spread over the
                          # frames round it; steady fast moves (a hand opening off a hold) keep their own timing


def _seam_spread(x, K, w=None):
    """A looping clip's per-frame series (x[-1] is the next loop's first frame, equal to x[0]) whose end does not
    run on into its start: the gap and the change of speed there are bent out over the first and last K frames,
    half at each end (the C1 Hermite blend _close_body_loop gives the body), so the series runs through the seam
    at both sides' average speed. w: per frame 0..1, how far each frame may be changed (1 where free)."""
    n = len(x)
    N = n - 1
    if N < 4 or K < 2:
        return list(x)
    K = min(K, (N - 1) // 2)
    xe = 2.0 * x[N - 1] - x[N - 2]   # where the end would carry on to on the next loop's first frame
    delta = x[0] - xe
    mis = (x[1] - x[0]) - (x[N - 1] - x[N - 2])
    out = list(x)
    for i in range(N - K, N):
        t = (i - (N - K)) / K
        g = 1.0 if w is None else w[i]
        out[i] = x[i] + g * (0.5 * delta * (-2 * t ** 3 + 3 * t ** 2) + 0.5 * K * mis * (t ** 3 - t ** 2))
    for i in range(0, K + 1):
        t = i / K
        g = 1.0 if w is None else w[i]
        out[i] = x[i] - g * (0.5 * delta * (2 * t ** 3 - 3 * t ** 2 + 1) + 0.5 * K * mis * (t ** 3 - 2 * t ** 2 + t))
    out[N] = out[0]
    return out


def _limit_steps(x, step, free, cyclic, iters=60):
    """The series x with every one-frame step between two free frames brought to at most `step`, the excess
    shared out to the neighbouring frames (a step that is too big moves both its frames toward each other, and
    the steps beside it take up the rest). Frames that are not free keep their values. Cyclic: x[-1] is the
    next loop's first frame and stays equal to x[0]."""
    x = list(x)
    n = len(x)
    m = n - 1 if cyclic else n
    pairs = [(i, i + 1) for i in range(m - 1)] + ([(m - 1, 0)] if cyclic and m > 2 else [])
    for _ in range(iters):
        moved = False
        for a, b in pairs:
            s = x[b] - x[a]
            if abs(s) <= step + 1e-6:
                continue
            e = 0.5 * (abs(s) - step) * (1.0 if s > 0 else -1.0)
            if free[a] and free[b]:
                x[a] += e
                x[b] -= e
            elif free[a]:
                x[a] += 2.0 * e
            elif free[b]:
                x[b] -= 2.0 * e
            else:
                continue
            moved = True
        if not moved:
            break
    if cyclic:
        x[n - 1] = x[0]
    return x


def _spread_jumps(x, step, free, cyclic, ratio=GRIP_JUMP_RATIO, reach=GRIP_JUMP_REACH):
    """The series x with each lone one-frame jump (a step bigger than `step` and `ratio` times every other step
    within `reach` frames of it) spread over the free frames round it (_limit_steps on those frames only), so a
    steady fast move keeps its own timing. Cyclic: x[-1] is the next loop's first frame."""
    n = len(x)
    m = n - 1 if cyclic else n
    if m < 4:
        return list(x)
    steps = []
    for i in range(m):
        j = i + 1
        if j >= m:
            j = 0 if cyclic else None
        steps.append(None if j is None else x[j] - x[i])
    win = [False] * n
    for i, s in enumerate(steps):
        if s is None or abs(s) <= step:
            continue
        others = []
        for o in range(-reach, reach + 1):
            j = i + o
            if o == 0 or (not cyclic and not 0 <= j < m):
                continue
            t = steps[j % m]
            if t is not None:
                others.append(abs(t))
        if abs(s) <= ratio * max(others + [0.5]):
            continue
        for o in range(-reach, reach + 2):
            j = i + o
            if cyclic:
                win[j % m] = True
            elif 0 <= j < n:
                win[j] = True
    if not any(win):
        return list(x)
    return _limit_steps(x, step, [f and w for f, w in zip(free, win)], cyclic)


def _release_weights(times, planted, fps, cyclic):
    """For a hand that lets go of a contact (planted: its per key time contact weight, 0..1): per key time, how
    far it has eased from its open shape to relaxed since it last let go (0 while it is on a contact or easing
    onto one), for the knuckles and for the rest of the hand. None when it never lets go."""
    if planted is None:
        return None
    n = len(times)
    on = [p > 0.98 for p in planted]
    touch = [p > 0.02 for p in planted]
    if not any(on) or all(touch):
        return None
    span = times[-1] - times[0]
    ev = []   # (time, kind): "off" at a contact's last fully planted time, "on" at its first touching time
    for i in range(n):
        nx, pv = i + 1, i - 1
        if cyclic:
            nx, pv = (i + 1) % (n - 1) if i < n - 1 else 1, (i - 1) if i > 0 else n - 2
        if on[i] and 0 <= nx < n and not on[nx]:
            ev.append((times[i], "off"))
        if touch[i] and (pv < 0 or not touch[pv]):
            ev.append((times[i], "on"))
    if cyclic and span > 0:
        ev = [(t + d, kd) for t, kd in ev for d in (-span, 0.0, span)]
    ev.sort()
    ramp, knuck, lead = (max(1.0, x * fps) for x in (RELEASE_RELAX_S, RELEASE_KNUCKLE_S, RELEASE_OPEN_S))
    r, rk = [], []
    for t in times:
        last = max((e for e in ev if e[0] <= t + 1e-6), default=None)
        nxt = min((e[0] for e in ev if e[0] > t + 1e-6 and e[1] == "on"), default=None)
        if last is None or last[1] != "off":
            r.append(0.0)
            rk.append(0.0)
            continue
        g = _smoothstep(0.0, lead, nxt - t) if nxt is not None else 1.0
        r.append(_smoothstep(0.0, ramp, t - last[0]) * g)
        rk.append(_smoothstep(0.0, knuck, t - last[0]) * g)
    return r, rk


def _peel_weights(planted, cyclic):
    """For a hand that lets go of a contact (planted: its per key time contact weight, 0..1): per key time,
    4w(1-w) where the weight w falls from held (above 0.98) to free (below 0.02), the bump its knuckles peel
    back by (PEEL_MCP_DEG); 0 elsewhere, and on the way onto a contact. None when it never lets go."""
    if planted is None:
        return None
    n = len(planted)
    if n < 3 or max(planted) < 0.98 or min(planted) > 0.02:
        return None
    N = n - 1 if cyclic else n
    ext = [planted[k % N] for k in range(-N, 2 * N)] if cyclic else list(planted)
    off = N if cyclic else 0
    out = [0.0] * n
    for i in range(n):
        j = i + off
        w = ext[j]
        if w >= 0.98 or w <= 0.02:
            continue
        b = next((k for k in range(j - 1, -1, -1) if ext[k] >= 0.98 or ext[k] <= 0.02), None)
        f = next((k for k in range(j + 1, len(ext)) if ext[k] >= 0.98 or ext[k] <= 0.02), None)
        if b is not None and f is not None and ext[b] >= 0.98 and ext[f] <= 0.02:
            out[i] = 4.0 * w * (1.0 - w)
    if cyclic:
        out[-1] = out[0]
    return out if max(out) > 0.0 else None


def _mocap_grip(rig, side, moc, motion, times, keep, planted, fps, cyclic):
    """The clip's own grip timing (how far its fingers close at each moment) on clean shapes: open when the
    clip opens the hand; closed into the bar grip only while the hand is at a hold (raised above the shoulder
    and nearly still), into the run's soft fist while it swings fast, and relaxed otherwise. Where a contact
    pass planted the hand (planted: per key time 0..1) it lies flat on the surface; once it lets go it eases to
    relaxed where the clip opens it (_release_weights: knuckles first), until it reaches for its next contact.
    The clip's own finger detail is kept on top (x keep), but never flatter than the open hand (the relaxed
    one, once it has let go) at any joint. Where the hand is free, a looping clip's seam is bent out over its
    first and last frames (_seam_spread) and a lone one-frame jump of a joint is spread over the frames round
    it (_spread_jumps).
    Returns (poses, pressure weights 0..1)."""
    P = poses(rig, side)
    n = len(times)
    rel = _release_weights(times, planted, fps, cyclic)
    H = rig.height_units
    closure = [sum(m[d][0] + m[d][2] + m[d][3] for d in FINGERS) for m in moc]
    lo, hi = np.percentile(closure, 8), np.percentile(closure, 92)
    cw = [_smoothstep(0.0, 1.0, (c - lo) / max(1e-6, hi - lo)) for c in closure]
    open_m = _mean_pose([m for m, c in zip(moc, cw) if c < 0.2] or moc)
    closed_m = _mean_pose([m for m, c in zip(moc, cw) if c > 0.8] or moc)
    sp = _speeds(motion, times, fps, H)
    hold = [_smoothstep(-0.02, 0.04, (m["palm"].z - m["shoulder"].z) / H) * (1.0 - _smoothstep(0.15, 0.4, v))
            for m, v in zip(motion, sp)]
    fast = [_smoothstep(0.5, 1.3, v) for v in sp]
    hold = _low_pass(hold, times, fps, 0.1, cyclic)
    fast = _low_pass(fast, times, fps, 0.15, cyclic)
    out, pressure, floors = [], [], []
    for i, (m, c) in enumerate(zip(moc, cw)):
        closed = _blend(_blend(P["relaxed"], P["soft_fist"], fast[i]), P["grip"], hold[i])
        base = P["open"]
        if rel is not None and rel[0][i] > 0.0:
            base = _blend(P["open"], P["relaxed"], rel[0][i])
            for d in FINGERS:
                base[d][0] = P["open"][d][0] + (P["relaxed"][d][0] - P["open"][d][0]) * rel[1][i]
        clean = _blend(base, closed, c)
        ref = _blend(open_m, closed_m, c)
        resid = {d: [(m[d][k] - ref[d][k]) * keep for k in range(len(m[d]))] for d in DIGITS}
        resid["Thumb"] = [x * 0.5 for x in resid["Thumb"]]
        p = _add(clean, resid)
        for d in FINGERS:   # never flatter than the open hand (than the relaxed one, once it has let go)
            for k in (0, 2, 3):
                p[d][k] = max(p[d][k], base[d][k])
        for k in (3, 4):
            p["Thumb"][k] = max(p["Thumb"][k], base["Thumb"][k])
        w = planted[i] if planted is not None else 0.0
        if w > 0.0:
            p = _blend(p, P["flat_press"], w)
        out.append(p)
        pressure.append(w)
        floors.append(base)
    # the free fingers run on smoothly: a looping clip's seam is bent out over its first and last frames (the hands
    # end the clip in another shape than they start it in), and no free joint jumps alone from one frame to the next
    free = [w <= 0.0 for w in pressure]
    K = int(round(_clamp(0.27 * (n - 1), 8, 20)))
    for d in DIGITS:
        for k in range(len(out[0][d])):
            x = [p[d][k] for p in out]
            if cyclic and n > 10:
                x = _seam_spread(x, K, [1.0 - _clamp(w, 0.0, 1.0) for w in pressure])
            x = _spread_jumps(x, GRIP_STEP_MAX, free, cyclic)
            floor_k = (d in FINGERS and k in (0, 2, 3)) or (d == "Thumb" and k in (3, 4))
            for i in range(n):
                v = x[i]
                if floor_k and free[i]:
                    v = max(v, floors[i][d][k])
                out[i][d][k] = v
    return out, pressure


def behavior_for(name):
    """The behaviour for an action name: BEHAVIORS[name]; for names it lacks, the entry whose name begins it
    (chalk_write_3 takes chalk_write's), else DEFAULT_BEHAVIOR (auto hands: open when raised and moving fast,
    relaxed otherwise; looping decided from the clip itself)."""
    b = BEHAVIORS.get(name)
    if b is None:
        b = next((BEHAVIORS[k] for k in sorted(BEHAVIORS, key=len, reverse=True) if name.startswith(k + "_")),
                 DEFAULT_BEHAVIOR)
    return dict(b)


def _body_seam(motion_all):
    """How far (units) the hands' last pose misses their first, relative to the hip (root motion and
    turning do not count): about 0 for a clip that loops cleanly."""
    worst = 0.0
    for s in SIDES:
        a, b = motion_all[s][0], motion_all[s][-1]
        ia, ib = a["hip"].inverted(), b["hip"].inverted()
        worst = max(worst, ((ia @ a["palm"]) - (ib @ b["palm"])).length, ((ia @ a["tip"]) - (ib @ b["tip"])).length)
    return worst


def apply(arm, action, behavior=None, rig=None, verbose=True):
    """Bake natural, living hands into `action`: rotation keys on the 30 finger bones, and on the arms where
    the hands touch something or would go where a hand can't. In order:
      1. a looping clip whose body does not close is closed (_close_body_loop);
      2. contacts the behaviour asks for: palms planted on a wall (push), a ledge (climb) or the ground
         (fall), and clapping palms turned to face each other (_wall_contact, _ledge_contact, _ground_contact,
         _clap_face);
      3. the fingers (_bake_fingers);
      4. every wrist kept inside its range (_wrist_pass), the arms kept out of the body, clothes and props and
         out of the head, hair and hat (clear_body: the arm, then the collarbone for the top of the upper arm),
         the clap's last skin gap closed (_clap_meet), then the fingers again on the arms' final paths and the
         forearm twist bones;
      5. last, the keep-out once more on the skin as it then is, for a side the twist or the clothes moving
         with a turned arm left deeper than it aims for (CLEAR_AFTER_PASSES; 2026-11-05).
    Returns a short report string."""
    rig = rig or analyze(arm, verbose=False)
    beh = dict(behavior) if isinstance(behavior, dict) else behavior_for(behavior or action.name)
    times = _key_times(action)
    if len(times) < 2:
        return f"{action.name}: no keys"
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    rig.cache.pop(f"contact_{action.name}", None)
    if beh.get("clear_slow"):   # the arms as the clip has them, for idle_arm_check
        rig.cache[f"src_arms_{action.name}"] = _arm_snapshot(arm, rig, action)
    if beh.get("contact") == "ground":   # the legs as the clip has them, for knee_check
        rig.cache[f"src_legs_{action.name}"] = _leg_snapshot(arm, rig, action)
    pre = []
    cyclic = beh.get("cyclic")
    if cyclic:
        note = _close_body_loop(arm, rig, action, times)
        if note:
            pre.append(note)
            times = _key_times(action)
    # the clip's own wrist bends (a cyclic clip's after its loop is closed, so the seam stays closed), for a
    # behaviour that damps a free wrist's flapping (wrist_damp) or evens the two wrists out (wrist_even)
    damp_src = ((list(times), _flex_series(arm, action, times))
                if (beh.get("wrist_damp") or beh.get("wrist_even")) and not beh.get("contact") else None)
    motion = _sample_motion(arm, rig, action, times)
    seam = _body_seam(motion)
    if cyclic is None:
        cyclic = seam < 0.01 * rig.height_units
    finger_src = motion   # the clip's own finger motion (the arm passes leave the fingers alone)
    T = _whole_frames(times)
    contact = beh.get("contact")
    if contact == "wall":
        pre.append(_wall_contact(arm, rig, action, times, beh))
    elif contact == "ledge":
        snap = _keys_snapshot(action) if beh.get("mantle", True) else None
        if beh.get("mantle", True):
            note, _travel = _mantle(arm, rig, action, times, beh)
            times = _key_times(action)
        lc = _ledge_contact(arm, rig, action, times, beh)
        if snap is not None:
            # a body held up by nothing between a hand letting go and a foot standing on the top: the hips'
            # rise is held back so the hand stays down (pressing out) until the foot takes over, and the
            # mantle and the hands are worked out again on that body
            drop, hold, why = _support_drop(arm, rig, action, times, beh)
            seat = None
            for it in range(LEDGE_SEAT_ITERS + 1):
                if drop is None:
                    break
                _keys_restore(action, snap)
                rig.cache.pop(f"contact_{action.name}", None)
                beh = dict(beh, hip_drop=drop, hold_until=hold)
                note, _travel = _mantle(arm, rig, action, times, beh)
                times = _key_times(action)
                lc = _ledge_contact(arm, rig, action, times, beh)
                # where the held-back hips sink the seat or a thigh into the ledge's edge as they come over the
                # lip, they are held back less there (it rests on the edge), and the mantle is solved again
                res = _drop_sink(arm, rig, action, _whole_frames(times), drop) if it < LEDGE_SEAT_ITERS else None
                if res is None:
                    break
                drop = res[0]
                T_ = _whole_frames(times)
                seat = (max(seat[0], res[1]) if seat else res[1], min(seat[1], T_[res[2]]) if seat else T_[res[2]],
                        max(seat[2], T_[res[3]]) if seat else T_[res[3]])
            if seat:
                why += (f"; held back up to {seat[0] * 100:.1f} cm less at f{seat[1]:g}-{seat[2]:g}, where the seat"
                        f" and thighs come over the lip, so they rest on its edge instead of sinking into it")
            plants_ = rig.cache.get(f"ledge_plants_{action.name}") or {}
            T_ = _whole_frames(times)
            for s_, (g1_, *_r) in sorted((hold or {}).items()):
                if s_ in plants_ and plants_[s_][1] < g1_:
                    # on the body as it was worked out last, the palm can come up a little before the foot stands
                    why += (f" (on the body as worked out the {s_} palm stays down to f{T_[plants_[s_][1]]:g}, the"
                            f" foot coming down onto the top by then)")
            note += "; " + why
            pre.append(note)
        pre.append(lc)
    elif contact == "ground":
        # a fall's own arms can lie through the head (Skywright's left forearm in his hair, his head lying on
        # his left shoulder): the head first tilts off them at the neck; then the body settles onto the ground
        # once the hands have taken the landing (Tripo's fall holds it up on the hands to the end), its head
        # coming to rest on the ground; then the arms turn out of the head (and the collarbones for what is
        # left), so the hands are planted from there, for the body as it lies (the plant keeps the arms out of
        # the head as it then is) and the planted arms stay beside the head
        pre_neck = clear_body(arm, action, rig, cyclic=cyclic, kind="neck")
        settle = _ground_settle(arm, rig, action, times, beh) if beh.get("settle", True) else None
        pre_head = clear_body(arm, action, rig, cyclic=cyclic, kind="head")
        if pre_head:
            clear_body(arm, action, rig, cyclic=cyclic, kind="shoulder")
            clear_body(arm, action, rig, cyclic=cyclic, kind="head")
        if pre_neck:
            a, d, left, *_ = pre_neck["N"]
            pre.append(f"head first tilted off the arms at the neck up to {a:.1f} deg (they were up to {d:.1f} cm"
                       f" inside the head, hair or hat with {HEAD_PAD_M * 100:.0f} cm of room; {left:.1f} cm after)")
        if settle:
            pre.append(settle)
        if pre_head:
            pre.append("arms first turned out of the head (" + ", ".join(
                f"{s} upper arm up to {a:.0f} deg; it was up to {d:.1f} cm inside" for s, (a, d, *_) in
                sorted(pre_head.items())) + ")")
        pre.append(_ground_contact(arm, rig, action, times, beh))
        # the falling hands' bend against the forearm, from where they turn to the way they land to where they
        # are over their spots, goes smoothly (the turn in world space and the elbow's swing did not keep step)
        aw = _ground_approach_wrist(arm, rig, action, times)
        if aw:
            pre.append("wrists on the way down bent smoothly from the clip's to the landing's (" + ", ".join(
                f"{s} up to {a:.0f} deg toward the palm and {c:.0f} sideways before, {b:.0f} and {d:.0f} after"
                + (f", held back near the ground f{hb[0]:g}-f{hb[1]:g}" if hb else "")
                for s, (a, b, c, d, hb) in sorted(aw.items())) + ")")
        # the planted arms may still lie in the head and hair (Skywright's left upper arm in his hair from f64, where
        # no swing of the arm keeps its forearm on the ground too): the head turns off them at the neck
        hc = _ground_head_clear(arm, rig, action, times)
        if hc:
            pre.append(f"head turned up to {hc[0]:.0f} deg at the neck, rolling on the ground, off the planted arms"
                       f" (their skin was {-hc[1]:.1f} cm inside the head or hair at the deepest; now"
                       f" {hc[2]:.1f} cm off it, {GROUND_HEAD_ARM_M * 1000:.0f} mm asked)")
    clap = beh.get("meet", all(beh.get(s) == "clap" for s in SIDES))
    clap_w = None
    if clap:
        rig.cache.pop(f"clap_{action.name}", None)
        res = _clap_face(arm, rig, action, times, cyclic, fps)
        if res:
            clap_w = res[3]
            rig.cache[f"clap_{action.name}"] = _to_times(T, clap_w, times)
            pre.append(f"palms turned to face each other at {res[0]} claps (up to {res[1]:.0f} deg off square"
                       f" before, {res[2]:.0f} after)")
    if beh.get("wrist_drift"):
        # a wrist the clip holds still (Tripo's idle: the left one's bend sd 0.00 over 461 frames) drifts a little
        dr = _wrist_drift(arm, rig, action, times, cyclic, beh["wrist_drift"])
        if dr:
            pre.append(dr)
            motion = _sample_motion(arm, rig, action, times)
    if contact or clap_w:
        motion = _sample_motion(arm, rig, action, times)
    fnotes = _bake_fingers(arm, rig, action, beh, behavior, times, motion, cyclic, fps, finger_src)
    notes = list(pre)
    planted = rig.cache.get(f"contact_{action.name}", {})
    # the keep-out passes leave a hand's arm alone where a contact holds it (clear_body tapers its turns to
    # nothing toward those frames, and keeps the eased turns around them out of the ground)
    frozen = {s: {t for t, w in zip(times, planted[s]) if w > PLANT_FREE_W} for s in planted}
    changed = False
    # every wrist inside its range first: the passes after it turn whole arms at the shoulder or the collarbone,
    # which leaves each wrist's bend as it is, while its elbow swing could carry a forearm into the body or head
    skipT = {}
    for s in SIDES:
        fl = [False] * len(T)
        if s in planted:
            ps = dict(zip([round(t, 4) for t in times], planted[s]))
            fl = [ps.get(round(t, 4), 0.0) > 0.5 for t in T]
        if clap_w is not None:
            fl = [f or w > 0.3 for f, w in zip(fl, clap_w)]
        skipT[s] = fl
    if beh.get("wrists", True):
        wr = _wrist_pass(arm, rig, action, times, cyclic, skip=skipT,
                         relaxed={s: beh.get(s, "relaxed") in RELAX_MODES for s in SIDES}, swivel=beh.get("swivel"),
                         ext=beh.get("wrist_ext"))
        if wr:
            changed = True
            notes.append("wrists kept in range (" + ", ".join(
                f"{s} up to {b0:.0f} deg beyond it before, {b1:.0f} after" for s, (b0, b1) in sorted(wr.items())) + ")")
    rig.cache[f"wrist_free_{action.name}"] = {s: [not f for f in skipT[s]] for s in SIDES}   # wrist_motion_check
    smooth_w = beh.get("wrist_smooth", not contact and not clap)
    rig.cache[f"wrist_smooth_{action.name}"] = bool(smooth_w)
    if damp_src is not None:
        # free wrists that flap with every arm pump (Tripo's jump swings them 83-91 deg, about every 0.4 s):
        # half the clip's own swing, about a slightly palm-ward rest, after the wrist pass (whose elbow swings
        # for the sideways bend would otherwise carry them further back)
        if beh.get("wrist_even"):
            dn = _damp_wrist_flex(arm, rig, action, times, 1.0, 0.0, src=damp_src, even=beh["wrist_even"])
        else:
            dn = _damp_wrist_flex(arm, rig, action, times, *beh["wrist_damp"], src=damp_src)
        if dn:
            changed = True
            notes.append(dn)
    if smooth_w:
        # last of the wrist passes (2026-11-05, anat-r5-3, anat-r5-4): a free wrist whose bend changes its rate
        # by more than WRIST_JERK_AIM in a frame has the jerk spread over the frames round it (the jump's take-off
        # whipped both wrists from toward the little finger to toward the thumb, 30 deg in a frame)
        sw = _smooth_wrists(arm, rig, action, times, cyclic, skip=skipT)
        if sw:
            changed = True
            notes.append(sw)
    cleared = {}
    # the sides whose arms the keep-out may turn (the chalk actions: the left only, so the chalk keeps its strokes)
    clear_sides = [s for s in SIDES if s in beh.get("clear_sides", SIDES)]
    if beh.get("clear", CLEAR_BODY) and clear_sides:
        # hands that would sink into the character's own body, clothes or props: turn the arm out of them
        slow = beh.get("clear_slow", 0.0)
        cleared = clear_body(arm, action, rig, cyclic=cyclic, sides=clear_sides, skip=frozen, slow=slow,
                             verbose=verbose)
        if cleared:
            # clothes that carry a little of the arm's weight (a jacket's hem) move with the turned arm, which
            # the turn takes as still: measured again on the turned arm, what is left is turned out the same way
            again = clear_body(arm, action, rig, cyclic=cyclic, sides=clear_sides, skip=frozen, slow=slow,
                               verbose=verbose)
            for s_, (a2, d2, left2, *rest2) in again.items():
                a1, d1, *_ = cleared.get(s_, (0.0, d2, left2))
                cleared[s_] = (a1 + a2, d1, left2, *rest2)
        changed |= bool(cleared)
    head, shoulder, neck = {}, {}, {}
    if beh.get("head", True):
        # arms that would pass through the head, face, hair or hat: the head first tilts a little away from
        # them at the neck (a raised hand keeps its place beside the head); then the top of the upper arm, which
        # a turn of the arm can't move: the collarbone drops or draws the shoulder away; then the arm turns out
        # beside the head for what is left (swung out where it is raised, so the hand stays up); then the
        # shoulder and the arm again for what the arm's turn left
        # (a ground contact tilted the head before it planted the hands, which kept the arms out of the head as
        # it then was: the neck is not turned twice)
        # (2026-12-06, the demo's faces-and-feet job: a behaviour may ask for the same whole-arm test against the
        # hair counted solid, arm_solid=True: Rafi's cheer, greet_01 and victory_celebration, whose raised right
        # arm stayed 2.2 to 2.5 cm inside his hair and hat by hand_hair_check(parts="arm"), the ray-parity test
        # alone reading it clear)
        arm_solid = contact == "ground" or bool(beh.get("arm_solid"))
        neck = clear_body(arm, action, rig, cyclic=cyclic, kind="neck") if contact != "ground" else {}
        # (a fall's arms, swinging past the head as the body goes over, are kept out of the hair counted solid
        # along their whole length, shoulder cap included, as its planted arms are: arm_solid)
        shoulder = clear_body(arm, action, rig, cyclic=cyclic, kind="shoulder", skip=frozen,
                              arm_solid=arm_solid)
        head = clear_body(arm, action, rig, cyclic=cyclic, kind="head", skip=frozen, arm_solid=arm_solid)
        if head:
            sh2 = clear_body(arm, action, rig, cyclic=cyclic, kind="shoulder", skip=frozen,
                             arm_solid=arm_solid)
            for s_, (a2, d2, left2, *rest2) in sh2.items():
                a1, d1, *_ = shoulder.get(s_, (0.0, d2, left2))
                shoulder[s_] = (a1 + a2, d1, left2, *rest2)
            if sh2:
                again = clear_body(arm, action, rig, cyclic=cyclic, kind="head", skip=frozen,
                                   arm_solid=arm_solid)
                for s_, (a2, d2, left2, *rest2) in again.items():
                    a1, d1, *_ = head.get(s_, (0.0, d2, left2))
                    head[s_] = (a1 + a2, d1, left2, *rest2)
        changed |= bool(head) or bool(shoulder) or bool(neck)
    if neck:
        a, d, left, *_ = neck["N"]
        notes.append(f"head kept off the arms: tilted at the neck up to {a:.1f} deg (the arms were up to {d:.1f} cm"
                     f" inside the head, hair or hat with {HEAD_PAD_M * 100:.0f} cm of room; {left:.1f} cm after the"
                     f" tilt, before the arm passes)")
    if shoulder:
        notes.append("shoulder kept out of the head: " + ", ".join(
            f"{s} collarbone turned up to {a:.1f} deg (the top of the upper arm was up to {d:.1f} cm inside the"
            f" head, hair or hat with {HEAD_PAD_M * 100:.0f} cm of room; now {left:.1f} cm)"
            for s, (a, d, left, *_) in sorted(shoulder.items())))
    if head:
        notes.append("arm kept out of the head: " + ", ".join(
            f"{s} upper arm turned up to {a:.1f} deg (the arm was up to {d:.1f} cm inside the head, hair or hat"
            f" with {HEAD_PAD_M * 100:.0f} cm of room; now {left:.1f} cm)" for s, (a, d, left, *_) in sorted(head.items())))
    if clap:
        # palms that meet in a clap: close the skin gap that is left
        cb = _ensure_channelbag(arm, action)
        before = {s: _read_quats(cb, f"{s}_Upperarm", times) for s in SIDES}
        first = None
        for _ in range(2):
            res = _clap_meet(arm, rig, action, times, cyclic, fps)
            if res is None:
                break
            first = first or res
            changed = True
        if first:
            after = {s: _read_quats(cb, f"{s}_Upperarm", times) for s in SIDES}
            turn = max((math.degrees(q0.rotation_difference(q1).angle) for s in SIDES if before[s] and after[s]
                        for q0, q1 in zip(before[s], after[s])), default=0.0)
            notes.append(f"palms meet at {first[0]} claps (the skin was {min(first[1]):.1f}-{max(first[1]):.1f} cm"
                         f" apart; upper arms turned at most {turn:.1f} deg)")
    if changed:
        motion = _sample_motion(arm, rig, action, times)
        fnotes = _bake_fingers(arm, rig, action, beh, behavior, times, motion, cyclic, fps, finger_src)
    notes = fnotes + notes
    if cleared:
        left = body_sinking(arm, action, rig, sides=list(cleared))
        # the fingers baked again on the turned arm (its moves changed a little, so the fingers' mode too) can
        # bring the hand's skin back in where the keep-out had just cleared it (Skywright's left thumb in the
        # jump, a fraction of a degree further round, read 1.5 cm in): the keep-out runs once more, on the
        # fingers as they now are, for each side the bake left deeper than the keep-out did
        back = {s: left[s] for s in cleared if left[s] > cleared[s][2] + CLEAR_TOL_M * 100}
        more = (clear_body(arm, action, rig, cyclic=cyclic, sides=sorted(back), skip=frozen,
                           slow=beh.get("clear_slow", 0.0), verbose=verbose) if back else {})
        for s_, (a2, d2, left2, *rest2) in more.items():
            a1, d1, *_ = cleared[s_]
            cleared[s_] = (a1 + a2, d1, left2, *rest2)
        if more:
            motion = _sample_motion(arm, rig, action, times)
            left = body_sinking(arm, action, rig, sides=list(cleared))
        notes.append("keep-out: " + ", ".join(
            f"{s} arm turned up to {a:.1f} deg (the hand sank up to {d:.1f} cm into the body, clothes or props;"
            f" now {left[s]:.1f} cm" + (f"; turned again where the fingers baked on the turned arm left"
                                        f" {back[s]:.1f} cm" if s in more else "") + ")"
            for s, (a, d, *_) in sorted(cleared.items())))
    if any([_twist_ready(arm, rig, s) for s in SIDES]):
        _bake_wrist_twist(arm, rig, action, times, {s: [m["hand_q"] for m in motion[s]] for s in SIDES})
        notes.append("wrist twist shared along the forearms")
    if contact == "ground":
        # last: a forearm lying on the ground brought to rest 0-1 mm on it, on its real skin (ruling H2)
        fr = _ground_forearm_rest(arm, rig, action, times)
        if fr:
            motion = _sample_motion(arm, rig, action, times)
            if any([_twist_ready(arm, rig, s) for s in SIDES]):
                _bake_wrist_twist(arm, rig, action, times, {s: [m["hand_q"] for m in motion[s]] for s in SIDES})
            notes.append("forearm rested on the ground: " + ", ".join(
                f"{s} elbow swung by up to {v[4]:.1f} deg (its forearm's lowest skin was {v[0]:+.1f} to"
                f" {v[2]:+.1f} mm above the ground once down; {v[1]:+.1f} to {v[3]:+.1f} mm by the"
                f" plan's model, {GROUND_FORE_BAND[0]:g}-{GROUND_FORE_BAND[1]:g} mm asked)"
                for s, v in sorted(fr.items())))
    if beh.get("clear", CLEAR_BODY) and clear_sides:
        # last (2026-11-05, ruling H3): the keep-out plans its turns on the skin as it was, and more moves than
        # the plan sees: the forearm twist keyed after it moves the forearm's skin (the run's left forearm read
        # 1.9 mm inside the coat at f29 where the keep-out had left it clear), and coat skin carrying a little
        # of the arm's weight follows the turned arm (the jump's right fist ended 2.0 mm inside the coat at f35
        # after three passes that each planned it clear). Measured on the skin as it now is, a side deeper in
        # the room kept round the body than the keep-out aims for (CLEAR_TOL_M, or what its plan left where it
        # could not clear it) is turned out again, up to CLEAR_AFTER_PASSES times while each pass leaves it
        # shallower (a pass that leaves it deeper is undone)
        late = {}
        planned = {s: (cleared[s][2] if s in cleared else 0.0) for s in clear_sides}
        now = body_sinking(arm, action, rig, sides=clear_sides)
        tol_cm = CLEAR_TOL_M * 100
        for _ in range(CLEAR_AFTER_PASSES):
            # the keep-out's own aim: no deeper in the room than CLEAR_TOL_M, or than its plan left it where it
            # could not clear it
            todo = [s for s in clear_sides if now[s] > max(planned[s], tol_cm) + 0.25 * tol_cm]
            if not todo:
                break
            snap = _keys_snapshot(action)
            res = clear_body(arm, action, rig, cyclic=cyclic, sides=todo, skip=frozen,
                             slow=beh.get("clear_slow", 0.0), verbose=verbose)
            if not res:
                break
            after = body_sinking(arm, action, rig, sides=sorted(res))
            if any(after[s] > now[s] + 0.5 * tol_cm for s in res):
                _keys_restore(action, snap)
                break
            for s, (a, *_r) in res.items():
                p = late.get(s)
                late[s] = ((p[0] if p else 0.0) + a, p[1] if p else now[s], after[s])
            gain = max(now[s] - after[s] for s in res)
            now.update(after)
            if gain < 0.5 * tol_cm:
                break
        if late:
            motion = _sample_motion(arm, rig, action, times)
            notes.append("keep-out again at the end, on the skin as it then was (the forearm twist, and coat skin"
                         " that follows a turned arm): " + ", ".join(
                             f"{s} arm turned up to {a:.1f} deg more (its skin was {d:.2f} cm into the"
                             f" {CLEAR_PAD_M * 1000:.1f} mm of room kept round the body; now {l:.2f} cm)"
                             for s, (a, d, l) in sorted(late.items())))
    if beh.get("other_arm", True):
        # last but one (2026-11-05, contact-r5-2): a free hand's skin, or its sleeve's end, in the other arm's hand
        # and forearm on the skin as it now is (the fall's planting keeps the way down off the other arm on its
        # model of the arms; the fingers, the approach turn and the twist baked after it put Skywright's right
        # thumb 6.6 mm into his left forearm at f52 where the plan's hand cleared it): the arm turns out of it at
        # the shoulder
        held_o = dict(frozen)
        if contact == "ground":
            # a falling hand is free until it touches down (its planted share rises while it is still in the air)
            win_o = rig.cache.get(f"ground_turn_{action.name}") or {}
            T_o = _whole_frames(times)
            held_o = {s_: {t for t in held_o.get(s_, ()) if s_ not in win_o or t >= T_o[win_o[s_][2]]}
                      for s_ in held_o}
        oc = _other_arm_clear(arm, rig, action, times, held=held_o)
        if oc:
            notes.append(oc)
            motion = _sample_motion(arm, rig, action, times)
            if any([_twist_ready(arm, rig, s_) for s_ in SIDES]):
                _bake_wrist_twist(arm, rig, action, times, {s_: [m["hand_q"] for m in motion[s_]] for s_ in SIDES})
    if beh.get("arm_solid") and beh.get("head", True) and contact != "ground":
        # last (2026-12-06, the demo's faces-and-feet job): the whole arm against the hair counted solid once more,
        # on the skin as it now is. The head passes above plan on the arm as it was; the body keep-out's later
        # turns, the other-arm turn and the forearm twist baked after them left Rafi's raised right arm 2.2 mm
        # (cheer, 10 frames), 3.1 mm (greet_01, 2) and 4.6 mm (victory_celebration, 4) in his hair by
        # hand_hair_check(parts="arm"). Up to ARM_SOLID_AFTER_PASSES more head passes, each kept only if that
        # check then reads shallower (a pass that doesn't help is undone)
        def _arm_in_hair():
            r_ = hand_hair_check(arm, action, rig, parts="arm")
            return max((v[2] for v in r_.values()), default=0.0), sum(v[3] for v in r_.values())

        d0, n0 = _arm_in_hair()
        d_now, n_now, turned, why = d0, n0, {}, []
        for _ in range(ARM_SOLID_AFTER_PASSES):
            if d_now <= 0.0:
                break
            gained = False
            # the arm's turn first; then the collarbone, for skin near the shoulder that a turn of the arm
            # can't move; each kept only if the check then reads shallower
            for kind_ in ("head", "shoulder"):
                if d_now <= 0.0:
                    break
                snap = _keys_snapshot(action)
                res = clear_body(arm, action, rig, cyclic=cyclic, kind=kind_, skip=frozen, arm_solid=True)
                if not res:
                    why.append(f"{kind_}: nothing to turn")
                    continue
                d1, n1 = _arm_in_hair()
                if d1 > d_now - 0.05:
                    _keys_restore(action, snap)
                    why.append(f"{kind_}: no shallower ({d1:.1f} mm), undone")
                    continue
                turned[kind_] = turned.get(kind_, 0.0) + max(a for a, *_r in res.values())
                d_now, n_now, gained = d1, n1, True
            if not gained:
                break
        if turned:
            motion = _sample_motion(arm, rig, action, times)
        if turned or d0 > 0.0:
            notes.append("arm kept out of the hair again at the end, on the skin as it then was: "
                         + (", ".join(f"{'upper arm' if k_ == 'head' else 'collarbone'} turned up to {a_:.1f} deg more"
                                      for k_, a_ in sorted(turned.items())) or "nothing turned")
                         + f" (it was up to {d0:.1f} mm inside the hair counted solid on {n0} frames; now"
                         f" {d_now:.1f} mm on {n_now}" + (f"; {'; '.join(why)}" if why and d_now > 0.0 else "") + ")")
    # last: a holding hand's fingers kept over a chalk tray (2026-11-05, contact-r5-1; TRAY_ROOM_M)
    tn = _tray_fingers(arm, rig, action, times, beh)
    if tn:
        notes.append("tray: " + tn)
    msg = f"{action.name}: {len(times)} keys, {'cyclic' if cyclic else 'one-shot'}, " + " ".join(notes)
    seam = _body_seam(motion)
    if cyclic and seam > 0.01 * rig.height_units:
        msg += (f"; note: the body's last frame misses its first by {seam * rig.m_per_unit * 100:.1f} cm at the"
                f" hands, so the clip itself does not loop cleanly (the fingers do)")
    if verbose:
        print("HANDS apply", msg)
    return msg


def _bake_fingers(arm, rig, action, beh, behavior, times, motion, cyclic, fps, finger_src=None):
    """Write both hands' finger keys for one behaviour (the body of apply): `motion` gives the hands' current
    movement, `finger_src` (default `motion`) the clip's own finger motion. Returns notes."""
    cb = _ensure_channelbag(arm, action)
    src = finger_src or motion
    notes = []
    planted = rig.cache.get(f"contact_{action.name}", {})   # per side, per key time: 1 where the hand rests on
    clapped = rig.cache.get(f"clap_{action.name}")          # something (a ledge, the ground), from the contact passes;
                                                            # per key time: 1 where the palms are pinned in a clap
    heel_T = rig.cache.get(f"heel_lift_T_{action.name}")    # (T, {side: degrees per T}): _pin's heel lifts
    for s in SIDES:
        h = rig.hands[s]
        mode = beh.get(s, "relaxed")
        # a planted hand rolled up onto its fingers (_heel_lift) turned them toward the surface with it: the
        # knuckles bend back by as much, so the fingers stay lying on it while the heel of the hand lifts
        heel = None
        if heel_T is not None and s in heel_T[1] and max(heel_T[1][s], default=0.0) >= 0.5:
            heel = [float(x) for x in np.interp(list(times), heel_T[0], heel_T[1][s])]
        other = motion["R" if s == "L" else "L"]
        n = len(times)
        cw = planted.get(s)
        if cw is not None and len(cw) != n:
            cw = None
        if cw is not None:   # the fingers come into and out of a contact's shape smoothly (PRESS_EASE_S)
            cw = _dilate(cw, times, fps, PRESS_EASE_S, cyclic)
        cw_contact = list(cw) if cw is not None else None
        clap_c = clapped if mode == "clap" and clapped is not None and len(clapped) == n else None
        if clap_c is not None:   # the fingers flatten ahead of the meeting (CLAP_LEAD_S)
            clap_c = _lead(clap_c, times, fps, CLAP_LEAD_S, cyclic)
        if clap_c is not None:
            cw = [max(a, b) for a, b in zip(cw, clap_c)] if cw is not None else list(clap_c)
            clap_pose = _clap_pose(rig, s)
        if mode in ("mocap", "mocap_grip"):
            moc = _mocap_params(rig, s, src[s])
            P = poses(rig, s)
            keep = beh.get("keep", 1.0)
            pressure = [0.0] * n
            if mode == "mocap":
                mean = _mean_pose(moc)
                kd = {d: keep * (1.0 + MOCAP_VARY * (2.0 * _hash01("mocap_amp", s, d) - 1.0)) for d in DIGITS}
                t0_, dur_ = times[0], max(1e-6, times[-1] - times[0])
                wob = {}
                for d in DIGITS:
                    per = MOCAP_WOBBLE_S[d] * fps
                    cyc = max(1, round(dur_ / per)) if cyclic else None
                    ph = 2.0 * math.pi * _hash01("mocap_wob", s, d)
                    wob[d] = [1.0 + MOCAP_WOBBLE * math.sin(
                        2.0 * math.pi * ((t - t0_) * cyc / dur_ if cyclic else (t - t0_) / per) + ph) for t in times]
                base = [_add(P["relaxed"], {d: [(m[d][i] - mean[d][i]) * kd[d] * wob[d][j] for i in range(len(m[d]))]
                                            for d in DIGITS})
                        for j, m in enumerate(moc)]
            else:
                base, pressure = _mocap_grip(rig, s, moc, motion[s], times, keep, cw, fps, cyclic)
            notes.append(f"{s}:{mode}")
        else:
            base, pressure = _mode_weights(rig, s, mode, motion[s], times, cyclic, other)
            keep = beh.get("keep", 0.0)
            existing = [_quats_to_pose(rig, s, m["quats"]) for m in src[s]]
            if keep > 0 or (behavior is None and action.name not in BEHAVIORS and _std_flex(existing) > 2.5):
                k = keep if keep > 0 else 0.6
                mean = _mean_pose(existing)
                base = [_add(b, {d: [(e[d][i] - mean[d][i]) * k for i in range(len(e[d]))] for d in DIGITS})
                        for b, e in zip(base, existing)]
            notes.append(f"{s}:{mode}")
        # changes of hand shape ripple from the index to the little finger and from each knuckle to its tip (the
        # idle's own capture already moves each finger on its own; palms meeting in a clap flatten nearly together)
        scale = beh.get("stagger", STAGGER_SCALE.get(mode, 1.0))
        base = _stagger(base, s, times, fps, cyclic, scale)
        # how far each digit presses on the surface, in the same ripple: a hand lifting off a surface (or
        # landing on one) eases each finger out of the press limits a little after the one before it, the
        # index first and the little finger last (PRESS_RIPPLE_S on top), never all at once
        pw = {d: [_clamp(float(x), 0.0, 1.0) for x in pressure] for d in DIGITS}
        if max(pw["Index"], default=0.0) > 0.0:
            for d in DIGITS:
                dl = _ripple(s, d) * max(scale, PRESS_RIPPLE_MIN) + PRESS_RIPPLE_S[d]
                pw[d] = _shift(pw[d], times, fps, dl, cyclic)
        damp = [1.0 - x for x in cw] if cw is not None else None
        sec = _secondary(rig, s, motion[s], times, cyclic, beh.get("sec", 1.0), damp)
        alive = _alive(s, times, beh.get("alive", 0.5), fps)
        held = HOLDING.get(mode, ())   # digits closed on a held object barely move against it
        pulse = beh.get("pulse")       # (pulses over the clip, degrees): planted fingers press and ease
        # a hand letting go of a surface peels off it: the knuckles bend back a little more as the palm lifts,
        # in the ripple (ruling H1)
        peel = _peel_weights(planted.get(s) if planted.get(s) is not None and len(planted.get(s)) == n else None,
                             cyclic)
        peel_d = None
        if peel is not None:
            peel_d = {d: _shift(peel, times, fps, _ripple(s, d) * max(scale, PRESS_RIPPLE_MIN), cyclic)
                      for d in FINGERS}
        frames = []
        for i in range(n):
            p = {d: list(v) for d, v in base[i].items()}
            rest_w = cw[i] if cw is not None else 0.0
            for d in DIGITS:
                k = HOLD_DAMP if d in held else 1.0
                k *= 1.0 - rest_w * (1.0 - HOLD_DAMP)   # a planted hand only drifts a little
                p[d] = _apply_delta(p, d, [sec[d][j][i] * k for j in range(3)], [alive[d][j][i] * k for j in range(3)])
            if clap_c is not None and clap_c[i] > 0.0:   # into the clap shape as the palms meet, exactly at it
                p = _blend(p, clap_pose, clap_c[i])
            if pulse and pressure[i] > 0.0:
                x = (times[i] - times[0]) / max(1e-9, times[-1] - times[0])
                for d in FINGERS:
                    ph = 2 * math.pi * (pulse[0] * x - 0.06 * FINGERS.index(d)) + 2 * math.pi * _hash01("pulse", s)
                    v = pulse[1] * 0.5 * (1.0 - math.cos(ph)) * pw[d][i] * PULSE_GAIN[d]
                    p[d][0] -= v          # pressing harder bends the knuckles back a little
                    p[d][2] += 0.5 * v
            q = _limit(p, pressure={d: pw[d][i] for d in DIGITS})
            if heel is not None and heel[i] > 0.0:
                for d in FINGERS:
                    q[d][0] = max(HEEL_MCP_MIN, q[d][0] - heel[i])
            if peel_d is not None:
                for d in FINGERS:
                    b = peel_d[d][i]
                    if b > 0.0:
                        q[d][0] = max(min(q[d][0], PEEL_MCP_MIN), q[d][0] - PEEL_MCP_DEG * b)
            frames.append(q)
        if cw_contact is not None:
            # a hand letting go of a contact: its fingers ease into their free shape no faster than
            # RELEASE_STEP_MAX a frame (ruling H1)
            frames = _release_slew(frames, cw_contact)
        if cyclic:
            frames[-1] = {d: list(v) for d, v in frames[0].items()}
        quats = {b: [] for d in DIGITS for b in h.digits[d].bones}
        for p in frames:
            qs = pose_to_quats(rig, s, p)
            for b, q in qs.items():
                quats[b].append(q)
        if beh.get("ends"):
            note = _ease_ends(rig, action, beh["ends"], s, times, fps, quats, mode)
            if note:
                notes.append(note)
        for b, qs in quats.items():
            _write_quat_keys(cb, b, times, qs)
    return notes


FREE_CURL_LEAD_S = 0.2   # (2026-11-05, contact-r5-1) seconds the fingers a hold leaves free (a pinch's ring and
                         # little fingers) curl in ahead of the closing fingers, and stay curled after they open:
                         # trailing the ripple, Rafi's ring and middle tips swept 8-10 mm into the chalk tray as
                         # his hand came down onto the chalk and let go of it
END_EASE_S = 0.4   # seconds over which a hand eases out of another clip's first frame (ends=...) and back


def _ease_ends(rig, action, src_name, side, times, fps, quats, mode):
    """For a clip that must start and end on another clip's first frame (the chalk gestures on the idle's):
    each finger bone eases from that frame's rotation into this clip's own and back again, so the first and
    last frames equal it exactly. The schedule is the action's chalk_pinch_s ([close starts, closed, opening
    starts, open], seconds from the start; gestures.py writes it), else END_EASE_S at either end. Fingers
    ease in the hand system's ripple order (index first, little finger last, each knuckle before its tip),
    and a holding hand's thumb closes over last. Changes quats in place; returns a note.
    (2026-12-06) src_name may be a pair (start clip, end clip) for a clip that starts on one clip's first frame and
    ends on another's (the chalk station's: chalk_take from the idle to chalk_hold, chalk_put the other way, the
    marks from chalk_hold back to it). A two-number chalk_pinch_s is the station's: [close starts, closed] in a clip
    with chalk_show_s (the pinch closes on the way in), [opening starts, open] in one with chalk_hide_s (it opens
    on the way out); the other end eases over END_EASE_S. One clip for both ends works exactly as before."""
    names = (src_name, src_name) if isinstance(src_name, str) else tuple(src_name)
    srcs = []
    for nm in names:
        src = bpy.data.actions.get(nm)
        cb0 = _channelbag(src) if src is not None else None
        if cb0 is None:
            return f"{side}: no {nm} to start from"
        srcs.append((cb0, _key_times(src)[0]))
    two = names[0] != names[1]
    t0f, t1f = times[0], times[-1]
    sched = action.get("chalk_pinch_s")
    pinch_in = pinch_out = sched is not None and len(sched) == 4
    if sched is not None and len(sched) == 4:
        a, b, c, e = (t0f + float(x) * fps for x in sched)
    else:
        a, b = t0f + 1.0, t0f + 1.0 + END_EASE_S * fps
        c, e = t1f - 1.0 - END_EASE_S * fps, t1f - 1.0
        if sched is not None and len(sched) == 2:
            if action.get("chalk_show_s") is not None:
                a, b = (t0f + float(x) * fps for x in sched)
                pinch_in = True
            elif action.get("chalk_hide_s") is not None:
                c, e = (t0f + float(x) * fps for x in sched)
                pinch_out = True
    cb0, first = srcs[0]
    cb1, last = srcs[1]
    h = rig.hands[side]
    held = HOLDING.get(mode, ())
    lag_max = max(RIPPLE.values()) + max(JOINT_LAG) + (0.06 if held else 0.0)
    for d in DIGITS:
        g = h.digits[d]
        for i, bone in enumerate(g.bones):
            q0 = _read_quats(cb0, bone, [first])
            q1 = _read_quats(cb1, bone, [last]) if two else q0
            if q0 is None or q1 is None:
                continue
            q0, q1 = q0[0], q1[0]
            delay = (RIPPLE[d] + JOINT_LAG[i] + (0.06 if (held and d == "Thumb") else 0.0)) * fps
            span_in = max(1.0, (b - a) - lag_max * fps)
            span_out = max(1.0, (e - c) - lag_max * fps)
            # a finger the hold leaves free curls in first and lets go last (FREE_CURL_LEAD_S)
            d_in, d_out = delay, delay
            if held and d not in held and sched is not None:
                if pinch_in:
                    d_in = delay - (RIPPLE[d] + FREE_CURL_LEAD_S) * fps
                if pinch_out:
                    d_out = delay + FREE_CURL_LEAD_S * fps
            out = []
            for t, q in zip(times, quats[bone]):
                if not two:
                    w = _smoothstep(a + d_in, a + d_in + span_in, t) * (1.0 - _smoothstep(c + d_out, c + d_out + span_out, t))
                    qq = q if q0.dot(q) >= 0 else -q
                    out.append(q0.slerp(qq, w) if w < 1.0 else qq)
                    continue
                w_in = _smoothstep(a + d_in, a + d_in + span_in, t)
                w_out = 1.0 - _smoothstep(c + d_out, c + d_out + span_out, t)
                qq = q if q0.dot(q) >= 0 else -q
                x = q0.slerp(qq, w_in) if w_in < 1.0 else qq
                if w_out < 1.0:
                    qe = q1 if q1.dot(x) >= 0 else -q1
                    x = qe.slerp(x, w_out)
                out.append(x)
            quats[bone] = out
    if two:
        return f"{side}: from {names[0]}'s first frame in {(b - a) / fps:.2f} s, to {names[1]}'s in {(e - c) / fps:.2f} s"
    return f"{side}: from {names[0]}'s first frame in {(b - a) / fps:.2f} s, back to it in {(e - c) / fps:.2f} s"


# A chalk tray (2026-11-05, contact-r5-1). The hand coming down onto the chalk standing in the tray closes its
# pinch as it comes, and opens it after putting the chalk back; half closed, the middle finger reaches further
# than closed, and Rafi's middle fingertip went 1.7-2.3 mm under the tray's top (f16, f97). Where any of the
# holding hand's skin would come within TRAY_ROOM_M of the top inside the tray's block, the digits it is on close
# further toward the held pinch (their shape at the moment the pinch is closed, or the moment it starts to open),
# just as far as the room needs, eased in and out over TRAY_EASE_F frames either side.
TRAY_ROOM_M = 0.0015
TRAY_EASE_F = 3
TRAY_NEAR_M = 0.03   # frames whose hand skin is all more than this above the tray's top, or off its block, are skipped


def _tray_box(action, rig):
    """The action's chalk tray (gestures.py's chalk_tray_box_m) in armature units, or None."""
    box = action.get("chalk_tray_box_m")
    if box is None or len(box) < 19:
        return None
    bx = [float(v) for v in box]
    mpu = rig.m_per_unit
    return dict(o=np.array(bx[0:3]) / mpu, n=np.array(bx[3:6]), u=np.array(bx[6:9]), r=np.array(bx[9:12]),
                w=bx[12] / mpu, d=bx[13] / mpu, t=bx[14] / mpu, hole=np.array(bx[15:18]) / mpu, hr=bx[18] / mpu)


def _tray_room(tray, A, room):
    """Per point, how far it is inside the room kept over and round the tray's block (armature units; 0 off it)."""
    rel = A - tray["o"]
    a_r, a_n, a_u = rel @ tray["r"], rel @ tray["n"], rel @ tray["u"]
    inside = ((np.abs(a_r) <= 0.5 * tray["w"] + room) & (a_n >= -room) & (a_n <= tray["d"] + room)
              & (a_u <= room) & (a_u >= -tray["t"] - room))
    return np.where(inside, room - a_u, 0.0)


def _tray_fingers(arm, rig, action, times, beh):
    """Keep the holding hand's skin TRAY_ROOM_M over a chalk tray's top (see TRAY_ROOM_M). Returns a note or
    None."""
    tray = _tray_box(action, rig)
    if tray is None:
        return None
    sched = action.get("chalk_pinch_s")
    trs = action.get("chalk_tray_s")
    if sched is None or trs is None:
        return None
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    t0f = times[0]
    if len(sched) == 4 and len(trs) == 4:
        t_closed, t_open = t0f + float(sched[1]) * fps, t0f + float(sched[2]) * fps
        t_mid = t0f + 0.5 * (float(trs[1]) + float(trs[2])) * fps
    elif len(sched) == 2 and len(trs) == 2 and action.get("chalk_show_s") is not None:
        # (2026-12-06) the chalk station's chalk_take only takes the chalk: its digits close toward the held pinch
        t_closed = t_open = t0f + float(sched[1]) * fps
        t_mid = math.inf
    elif len(sched) == 2 and len(trs) == 2 and action.get("chalk_hide_s") is not None:
        # ... and its chalk_put only puts it back: toward the pinch as it starts to open
        t_closed = t_open = t0f + float(sched[0]) * fps
        t_mid = -math.inf
    else:
        return None
    sm = _skin_model(arm, rig)
    room = TRAY_ROOM_M / rig.m_per_unit
    near = TRAY_NEAR_M / rig.m_per_unit
    mm = rig.m_per_unit * 1000.0
    cb = _ensure_channelbag(arm, action)
    bones = arm.data.bones
    bidx = {n: i for i, n in enumerate(sm.names)}
    notes = []
    for s in SIDES:
        if not HOLDING.get(beh.get(s, "relaxed")) or s not in sm.hand_v:
            continue
        h = rig.hands[s]
        idx = np.concatenate([sm.hand_v[s], sm.cuff_v[s]])
        # each vertex's digit: the digit whose bones carry most of its weight (None: the palm or the sleeve)
        dw = np.stack([sm.wsum(h.digits[d].bones)[idx] for d in DIGITS], axis=1)
        own = np.where(dw.max(axis=1) >= 0.3, dw.argmax(axis=1), -1)
        cur = {b: _read_quats(cb, b, times) for d in DIGITS for b in h.digits[d].bones}
        if any(v is None for v in cur.values()):
            continue
        k_close = min(range(len(times)), key=lambda i: abs(times[i] - t_closed))
        k_open = min(range(len(times)), key=lambda i: abs(times[i] - t_open))
        rel = {b: bones[b].parent.matrix_local.inverted() @ bones[b].matrix_local
               for d in DIGITS for b in h.digits[d].bones}
        lam = {d: np.zeros(len(times)) for d in DIGITS}
        before = [0.0, None]
        bases = {}

        def posed(i, mats, d, f, tgt):
            """mats with digit d's bones turned a share f from their keys toward the target frame's."""
            m = mats.copy()
            par = arm.pose.bones[h.bone].matrix.copy()
            for b in h.digits[d].bones:
                qa, qb = cur[b][i], cur[b][tgt]
                if qa.dot(qb) < 0.0:
                    qb = -qb
                q = qa.slerp(qb, f) if f > 0.0 else qa
                par = par @ rel[b] @ q.to_matrix().to_4x4()
                m[bidx[b]] = np.array(par @ sm.ml_inv[bidx[b]])[:3, :]
            return m

        with _Sampler(arm, action) as S:
            for i, t in enumerate(times):
                S.at(t)
                mats = _skin_mats(arm, sm)
                A = _skin_pos(sm, mats, idx)
                rel_u = (A - tray["o"]) @ tray["u"]
                if rel_u.min() > near:
                    continue
                dep = _tray_room(tray, A, room)
                if dep.max() <= 0.0:
                    continue
                if dep.max() * mm > before[0]:
                    before[:] = [float(dep.max() * mm), t]
                tgt = k_close if t <= t_mid else k_open
                bases[i] = (mats, tgt)
                for j, d in enumerate(DIGITS):
                    sel = own == j
                    if not sel.any() or dep[sel].max() <= 0.0:
                        continue
                    lo, hi = 0.0, 1.0
                    for _ in range(10):
                        f = 0.5 * (lo + hi)
                        Af = _skin_pos(sm, posed(i, mats, d, f, tgt), idx[sel])
                        if _tray_room(tray, Af, room).max() > 0.0:
                            lo = f
                        else:
                            hi = f
                    lam[d][i] = hi
        if before[1] is None:
            continue
        # eased in and out over TRAY_EASE_F frames either side (a max of smooth bumps: never less than asked)
        T = np.array(times, dtype=float)
        changed = []
        for d in DIGITS:
            if lam[d].max() <= 0.0:
                continue
            env = np.zeros(len(times))
            for i in np.nonzero(lam[d] > 0.0)[0]:
                x = np.abs(T - T[i]) / (TRAY_EASE_F + 1.0)
                bump = np.where(x < 1.0, 1.0 - x * x * (3.0 - 2.0 * x), 0.0)
                env = np.maximum(env, lam[d][i] * bump)
            for b in h.digits[d].bones:
                qs = []
                for i, t in enumerate(times):
                    qa = cur[b][i]
                    if env[i] <= 0.0:
                        qs.append(qa)
                        continue
                    qb = cur[b][k_close if t <= t_mid else k_open]
                    if qa.dot(qb) < 0.0:
                        qb = -qb
                    qs.append(qa.slerp(qb, float(env[i])))
                _write_quat_keys(cb, b, times, qs)
            changed.append(f"{d} up to {lam[d].max():.2f}")
        after = 0.0
        with _Sampler(arm, action) as S:
            for i in bases:
                S.at(times[i])
                A = _skin_pos(sm, _skin_mats(arm, sm), idx)
                after = max(after, float(_tray_room(tray, A, room).max() * mm))
        notes.append(f"{s} hand's skin came {before[0]:.1f} mm into the {TRAY_ROOM_M * 1000:.1f} mm of room over the"
                     f" chalk tray (f{before[1]:g}); digits closed further toward the held pinch there ("
                     + ", ".join(changed) + f" of the way); {after:.1f} mm left")
    return "; ".join(notes) if notes else None


def _palms_forward(arm, rig, act, times):
    """Turn each hand about its own long axis so the palm faces forward (+X), as on a surface in front."""
    cb = _ensure_channelbag(arm, act)
    newq = {s: [] for s in SIDES}
    with _Sampler(arm, act) as S:
        for t in times:
            S.at(t)
            for s in SIDES:
                h = rig.hands[s]
                pb = arm.pose.bones[h.bone]
                M = pb.matrix.copy()
                R3 = (M @ h.B.inverted()).to_3x3()
                along = (R3 @ h.along).normalized()
                n = (R3 @ h.normal).normalized()
                want = Vector((1.0, 0.0, 0.0))
                ang = _signed_angle(n, want, along)
                head = M.translation.copy()
                Rm = Matrix.Rotation(math.radians(ang), 4, along)
                Mn = Matrix.Translation(head) @ Rm @ Matrix.Translation(-head) @ M
                loc = arm.convert_space(pose_bone=pb, matrix=Mn, from_space="POSE", to_space="LOCAL")
                newq[s].append(loc.to_quaternion())
    for s in SIDES:
        _write_quat_keys(cb, rig.hands[s].bone, times, newq[s])


def _hand_skin(arm, rig):
    """Each hand's skin, for quick skinning without evaluating the meshes: (bone names, rest positions in
    armature space, normalised weights) of the vertices mostly on the hand and finger bones, with all their
    deforming bones (the forearm's share at the heel of the palm included), as the armature modifier blends
    them. Cached on the rig (fix_weights clears it, since it changes the weights)."""
    if "skin" in rig.cache:
        return rig.cache["skin"]
    deform = [b.name for b in arm.data.bones if b.use_deform]
    P, W = _rest_vertices(arm, _skinned_meshes(arm), deform)
    out = {}
    for s in SIDES:
        own = [rig.hands[s].bone] + [n for d in DIGITS for n in rig.hands[s].digits[d].bones]
        sel = sum(W[n] for n in own) >= 0.5 if len(P) else np.zeros(0, dtype=bool)
        used = [n for n in deform if len(P) and float(W[n][sel].max(initial=0.0)) > 0.0]
        Wm = np.stack([W[n][sel] for n in used], axis=1) if used else np.zeros((int(sel.sum()), 0))
        tot = Wm.sum(axis=1)
        out[s] = (used, P[sel], Wm / np.maximum(tot, 1e-12)[:, None])
    rig.cache["skin"] = out
    return out


def _skin_points(arm, skin_side):
    """A hand's skin vertices in the current pose (armature space), by linear blend skinning."""
    names, P0, Ws = skin_side
    acc = np.zeros_like(P0)
    for j, n in enumerate(names):
        M = np.array(arm.pose.bones[n].matrix @ arm.data.bones[n].matrix_local.inverted())
        acc += Ws[:, j:j + 1] * (P0 @ M[:3, :3].T + M[:3, 3])
    return acc


def _closest(PL, PR):
    """Closest pair of points between two sets: (distance, point of the first, point of the second)."""
    lo, hi = PR.min(axis=0), PR.max(axis=0)
    kd = KDTree(len(PR))
    for i, p in enumerate(PR):
        kd.insert(p, i)
    kd.balance()
    # the first set's points nearest the second set's box come first, so the search can stop early
    gapb = np.linalg.norm(np.maximum(0.0, np.maximum(lo - PL, PL - hi)), axis=1)
    best = (1e18, None, None)
    for j in np.argsort(gapb):
        if gapb[j] >= best[0]:
            break
        co, _, d = kd.find(PL[j])
        if d < best[0]:
            best = (d, Vector(PL[j]), co.copy())
    return best


def _clap_meet(arm, rig, act, times, cyclic, fps):
    """Clap contact. The clip's arms may stop the hands short of each other (Rafi's retargeted clap leaves
    1.5 to 4 cm). At each clap (a closest approach under CLAP_NEAR hand spans) both upper arms are turned
    about the shoulder, a few degrees at most, so the two hands' closest skin comes to CLAP_GAP_M apart, and
    stays there for the whole frame nearest the clap (an exported clip is sampled at whole frames, so a
    contact that fell between two of them would never be seen), then eases out over CLAP_WINDOW_S. The hands
    really meet and never pass through each other: each moves at most half the gap the clip left, along the
    line between the closest points. The upper arms get keys at the clip's key times and at every whole frame.
    Returns (number of claps, the clip's closest skin distance at each clap in cm), or None when the hands
    never come near each other."""
    skin = _hand_skin(arm, rig)
    names = {s: f"{s}_Upperarm" for s in SIDES}
    if any(len(skin[s][1]) < 10 for s in SIDES) or any(nm not in arm.pose.bones for nm in names.values()):
        return None
    hs = (rig.hands["L"].span + rig.hands["R"].span) / 2
    near = CLAP_NEAR * hs
    gap = CLAP_GAP_M / rig.m_per_unit
    T = sorted(set(times) | {float(f) for f in range(math.ceil(times[0]), math.floor(times[-1]) + 1)})
    n = len(T)
    period = T[-1] - T[0]
    rows = []
    with _Sampler(arm, act) as S:
        for t in T:
            S.at(t)
            palms = {s: _hand_world(arm, rig.hands[s]) @ rig.hands[s].palm_centre for s in SIDES}
            if (palms["L"] - palms["R"]).length > near + 1.6 * hs:
                rows.append((1e9, None))
                continue
            P = {s: _skin_points(arm, skin[s]) for s in SIDES}
            d, pl, pr = _closest(P["L"], P["R"])
            u = (pr - pl) if d > 1e-9 else (palms["R"] - palms["L"])
            rows.append((d, u.normalized()))
    d = [r[0] for r in rows]

    def off(k, i):   # signed frames from key i to key k (a looping clip wraps around)
        x = T[k] - T[i]
        if cyclic:
            x = (x + 0.5 * period) % period - 0.5 * period
        return x

    m = n - 1 if cyclic else n   # a looping clip's last key is its first again
    cand = []
    for i in range(m):
        a = d[i - 1] if i > 0 else (d[m - 1] if cyclic else d[i])
        b = d[i + 1] if i + 1 < n else d[i]
        if d[i] < near and d[i] <= a and d[i] <= b:
            cand.append(i)
    win = CLAP_WINDOW_S * fps    # frames
    hold = 0.5 + 1e-3            # frames each side of a clap held in contact: the nearest whole frame is inside
    claps = []
    for i in sorted(cand, key=lambda i: d[i]):   # the deepest approach of each clap, half a window apart
        if all(abs(off(i, j)) > 0.5 * win for j in claps):
            claps.append(i)
    claps.sort()
    if not claps:
        return None
    close, line = [0.0] * n, [None] * n
    for i in claps:
        sig = max(1.0, min([win] + [0.5 * abs(off(i, j)) for j in claps if j != i]) - hold)
        inside = [k for k in range(n) if abs(off(k, i)) <= hold]
        edge_l = max(0.0, d[min(inside, key=lambda k: off(k, i))] - gap)
        edge_r = max(0.0, d[max(inside, key=lambda k: off(k, i))] - gap)
        for k in range(n):
            x = off(k, i)
            if abs(x) <= hold:
                c = d[k] - gap
            elif abs(x) < hold + sig:
                c = (edge_l if x < 0 else edge_r) * math.cos(0.5 * math.pi * (abs(x) - hold) / sig) ** 2
            else:
                continue
            c = min(c, d[k] - gap)   # never past touching
            if c > close[k]:
                close[k], line[k] = c, rows[i][1]
    if cyclic:
        close[-1], line[-1] = close[0], line[0]
    cb = _ensure_channelbag(arm, act)
    old = {s: _read_quats(cb, names[s], T) for s in SIDES}
    if any(old[s] is None for s in SIDES):
        return None
    new = {s: list(old[s]) for s in SIDES}
    with _Sampler(arm, act) as S:
        for k, t in enumerate(T):
            if close[k] <= 1e-9:
                continue
            S.at(t)
            for s, sign in (("L", 1.0), ("R", -1.0)):
                pb = arm.pose.bones[names[s]]
                head = pb.head.copy()
                r = _hand_world(arm, rig.hands[s]) @ rig.hands[s].palm_centre - head
                v = line[k] * (0.5 * close[k] * sign)
                vp = v - r * (r.dot(v) / max(1e-12, r.dot(r)))   # the part a turn at the shoulder can give
                if vp.length < 1e-9:
                    continue
                Mn = (Matrix.Translation(head) @ Matrix.Rotation(vp.length / r.length, 4, r.cross(vp).normalized())
                      @ Matrix.Translation(-head) @ pb.matrix)
                new[s][k] = arm.convert_space(pose_bone=pb, matrix=Mn, from_space="POSE",
                                              to_space="LOCAL").to_quaternion()
    for s in SIDES:
        _write_quat_keys(cb, names[s], T, new[s])
    return len(claps), [d[i] * rig.m_per_unit * 100 for i in claps]


# ============================================================================================ arms: contacts, wrists
# Passes that re-pose a whole arm (upper arm, forearm, hand) at every whole frame: they plant palms on a wall, a
# ledge or the ground, turn clapping palms to face each other, and keep every wrist inside its natural range.
# Each solves the arm as a two-bone chain whose elbow may swing about the shoulder-to-wrist line (the "swivel")
# to wherever the hand's bend against the forearm is least beyond WRIST_LIM.
WRIST_LIM = dict(radial=15.0, ulnar=30.0, flex=70.0, ext=70.0, ext_press=85.0)   # degrees (ext_press: a palm
                                                                                 # flat under a vertical forearm)
WRIST_HAND_MAX = 15.0   # degrees the wrist pass may turn a hand itself (the palm keeps its direction within it)
WRIST_FREE_MAX = 35.0   # the same for a free hand (one in RELAX_MODES: it holds and touches nothing)
WRIST_TURN_COST = 0.7       # the wrist pass's cost of turning a hand itself, per degree squared, against 1 for
WRIST_TURN_COST_FREE = 0.25  # each degree it bends beyond its range (a free hand: less; it holds nothing)
RELAX_RADIAL = 5.0      # degrees of sideways bend toward the thumb a relaxed hanging hand keeps at most
RELAX_MODES = ("relaxed", "soft_fist", "mocap", "auto", "raise_open")   # hand modes whose low hands hang loose
SWIVEL_MAX = 40.0       # degrees the elbow may swing about the shoulder-to-wrist line
ARM_SOFT = (35.0, 9.0)  # soft reach: elbow bend (deg) where reaching starts to ease off, and the least bend kept
CONTACT_EASE_F = 4      # frames over which a planted hand eases onto and off its surface
EASE_REACH_MAX = 0.97   # share of the arm's length an arm easing onto a contact is stretched to at most


def _arm_names(side):
    return f"{side}_Upperarm", f"{side}_Forearm", f"{side}_Hand"


def _rest_triple(h):
    return Matrix((h.along, h.radial, h.normal)).transposed()


def _hand_axes(Rb, h):
    """Armature-space along, radial (thumb side) and palm normal of a hand whose bone has rotation Rb (3x3)."""
    M = Rb @ h.B.to_3x3().inverted()
    return (M @ h.along).normalized(), (M @ h.radial).normalized(), (M @ h.normal).normalized()


def _axes_to_bone(h, a, n):
    """The hand bone rotation (3x3) that puts the palm normal on n and the hand's long axis as near a as it
    goes (square to n)."""
    n = n.normalized()
    a = (a - n * a.dot(n)).normalized()
    right = h.along.cross(h.radial).dot(h.normal) > 0     # n = a x r on a right-handed hand frame
    r = n.cross(a) if right else a.cross(n)
    W = Matrix((a, r, n)).transposed()
    return W @ _rest_triple(h).transposed() @ h.B.to_3x3()


def _wrist_angles(f, a, r, n):
    """(radial deviation, flexion) in degrees of a hand with axes a, r, n against the forearm direction f
    (elbow to wrist): + toward the thumb side, + toward the palm. The swing that turns the forearm's line onto
    the hand's is split by its axis: about the palm normal it is deviation, about the thumb-side axis flexion
    (well defined up to a full 180 degrees, unlike angles taken in two separate planes)."""
    ax = f.cross(a)
    sn = ax.length
    if sn < 1e-9:
        return 0.0, 0.0
    ang = math.degrees(math.atan2(sn, f.dot(a)))
    u = ax / sn
    s_n = 1.0 if n.cross(a).dot(r) > 0 else -1.0
    s_r = 1.0 if r.cross(a).dot(n) > 0 else -1.0
    return ang * u.dot(n) * s_n, ang * u.dot(r) * s_r


def _wrist_goal(dev, flex, press, radial=None, ext=None, lim=None):
    """The nearest (deviation, flexion) inside the wrist's range. lim: a narrower range for one use, any of
    radial, ulnar, flex (the most toward the palm), flex_min (the least: a bend the palm keeps) and radial_min
    (the least deviation toward the thumb the hand keeps: a hand planted on its little-finger edge, ruling H2)."""
    if ext is None:
        ext = WRIST_LIM["ext_press"] if press else WRIST_LIM["ext"]
    rad = WRIST_LIM["radial"] if radial is None else radial
    uln, f_hi, f_lo = WRIST_LIM["ulnar"], WRIST_LIM["flex"], -ext
    if lim:
        rad = lim.get("radial", rad)
        uln = lim.get("ulnar", uln)
        f_hi = lim.get("flex", f_hi)
        f_lo = max(f_lo, lim.get("flex_min", f_lo))
        if "radial_min" in lim:
            uln = -lim["radial_min"]
    return _clamp(dev, -uln, rad), _clamp(flex, f_lo, f_hi)


def _wrist_cost(f, a, r, n, press, radial=None, ext=None, lim=None):
    dev, flex = _wrist_angles(f, a, r, n)
    gd, gf = _wrist_goal(dev, flex, press, radial, ext, lim)
    return (dev - gd) ** 2 + (flex - gf) ** 2


def _clamp_wrist(f, Rb, h, press, max_turn, radial=None, ext=None):
    """Turn the hand (bone rotation Rb) about the wrist by the least that brings its bend against the forearm
    direction f inside WRIST_LIM, at most max_turn degrees. Returns the new rotation."""
    R = Rb.copy()
    for _ in range(5):
        a, r, n = _hand_axes(R, h)
        dev, flex = _wrist_angles(f, a, r, n)
        gd, gf = _wrist_goal(dev, flex, press, radial, ext)
        if abs(gd - dev) < 0.05 and abs(gf - flex) < 0.05:
            break
        s_n = 1.0 if n.cross(a).dot(r) > 0 else -1.0     # a turn about +n moves the fingers toward +r: +dev
        s_r = 1.0 if r.cross(a).dot(n) > 0 else -1.0     # a turn about +r moves them toward +n: +flex
        C = Matrix.Rotation(math.radians(s_n * (gd - dev)), 3, n) @ Matrix.Rotation(math.radians(s_r * (gf - flex)), 3, r)
        R = C @ R
    turn = (R @ Rb.transposed()).to_quaternion()
    if math.degrees(turn.angle) > max_turn:
        R = Quaternion().slerp(turn, max_turn / math.degrees(turn.angle)).to_matrix() @ Rb
    return R


def _soft_reach(dist, L1, L2, soft=True):
    """How far from the shoulder the wrist gets toward a target `dist` away: up to the elbow bend ARM_SOFT[0]
    exactly, then easing off so the elbow never straightens past ARM_SOFT[1] (soft=False: exact, clamped
    just short of a straight arm)."""
    lo = abs(L1 - L2) * 1.001 + 1e-9

    def reach_at(bend):
        return math.sqrt(L1 * L1 + L2 * L2 + 2.0 * L1 * L2 * math.cos(math.radians(bend)))

    if not soft:
        return _clamp(dist, lo, reach_at(0.5))
    r_s, r_m = reach_at(ARM_SOFT[0]), reach_at(ARM_SOFT[1])
    if dist <= r_s:
        return max(dist, lo)
    k = r_m - r_s
    return r_s + k * (1.0 - math.exp(-(dist - r_s) / k))


def _elbow(S, T, E0, L1, L2, swivel=0.0, soft=True, hint=None, soft_w=1.0):
    """Elbow and reached wrist for a shoulder S and wrist target T: the elbow on its current side of the line
    S-T (the plane of S, T and the current elbow E0), turned `swivel` radians about that line. soft_w: the
    share of the soft reach used (0: the exact reach, so a target on the clip's own wrist gives back the clip's
    own arm)."""
    d = T - S
    dist = max(d.length, 1e-9)
    axis = d / dist
    reach = _soft_reach(dist, L1, L2, soft)
    if soft and soft_w < 1.0:
        exact = _soft_reach(dist, L1, L2, False)
        reach = exact + (reach - exact) * max(0.0, soft_w)
    pole = E0 - S
    pole = pole - axis * pole.dot(axis)
    if pole.length < 1e-4 * L1:
        pole = (hint if hint is not None else Vector((0.0, 0.0, -1.0)))
        pole = pole - axis * pole.dot(axis)
    pole.normalize()
    if abs(swivel) > 1e-9:
        pole = Matrix.Rotation(swivel, 3, axis) @ pole
    a = (L1 * L1 - L2 * L2 + reach * reach) / (2.0 * reach)
    hgt = math.sqrt(max(L1 * L1 - a * a, 0.0))
    return S + axis * a + pole * hgt, S + axis * reach


def _best_swivel(S, E0, T, Rb, h, L1, L2, press, soft, limit=SWIVEL_MAX, step=4.0, radial=None, ext=None,
                 lim=None):
    """The swivel (degrees, within +-limit) whose forearm direction leaves the hand's bend least beyond
    WRIST_LIM (ties go to the smallest swing), and that bend's cost. ext: the backward bend counted as in
    range instead of WRIST_LIM's; lim: _wrist_goal's."""
    a, r, n = _hand_axes(Rb, h)
    best = None
    k = 0.0
    while k <= limit + 1e-9:
        for psi in ((0.0,) if k == 0.0 else (k, -k)):
            E, Wc = _elbow(S, T, E0, L1, L2, math.radians(psi), soft)
            c = _wrist_cost((Wc - E).normalized(), a, r, n, press, radial, ext, lim)
            tot = c + 0.01 * psi * psi
            if best is None or tot < best[0]:
                best = (tot, psi, c)
        k += step
    return best[1], best[2]


SWIVEL_RATE = 3.0      # degrees per frame an elbow's swing about the shoulder-to-wrist line changes at most
SWIVEL_SMOOTH = 0.6    # cost of changing it, per (degree per frame) squared
SWIVEL_STEP = 1.0      # degrees between the swivels tried
HELD_SWIVEL_EASE = 1.5  # frames (a Gaussian's sigma) the swing of an arm whose hand is held is eased over, so each
                        # change starts and stops softly (_swivel_path with held)


def _swivel_path(cost_at, n, limit, cyclic, fixed=None, step=SWIVEL_STEP, rate=SWIVEL_RATE,
                 smooth=SWIVEL_SMOOTH, wrap=False, with_cost=False, held=None, held_rate=None, approach=None):
    """Elbow swivels (degrees) for n frames in a row, chosen all at once (dynamic programming): each within
    +-limit on a grid of `step` degrees, minimising the frames' own costs cost_at(k, psi) plus `smooth` x the
    change from one frame to the next squared, with no change bigger than `rate` per frame, so an elbow
    never flaps out and back from one frame to the next. fixed: {k: psi} frames whose swivel is given (0: a
    frame left alone). A cyclic clip (whose last frame is its first) is solved round its loop. wrap: the
    swivels go round the whole circle (limit is ignored), so a path may pass from +180 to -180. with_cost:
    returns (swivels, the path's total cost). held (one-shot clips): the frames k whose change from frame k-1
    belongs to a stretch the hand is held still on: there it changes by at most held_rate a frame and only
    one way over each such stretch (no reversal), and the stretch is eased afterwards (HELD_SWIVEL_EASE):
    ruling H2, the fall's planted left elbow jumped 16 and 10 deg in single frames with a 30 deg a frame rate.
    approach (with held): {k: degrees} a lower rate for frames k before a held stretch (the hand easing onto its
    spot), so the swing has slowed by the time the hand is down (2026-11-02, ruling H2: it still turned 9, 5 and
    3 deg a frame over the plant's first frames)."""
    if n == 0:
        return []
    if held and held_rate is not None and not cyclic:
        return _swivel_path_held(cost_at, n, limit, fixed, step, rate, smooth, wrap, with_cost, set(held),
                                 held_rate, approach)
    G = np.arange(-180.0, 180.0 - 0.5 * step, step) if wrap else np.arange(-limit, limit + 0.5 * step, step)
    m = len(G)
    period = n - 1 if cyclic and n > 2 else n
    C = np.zeros((period, m))
    for k in range(period):
        if fixed and k in fixed:
            row = np.full(m, 1e12)
            dg = G - fixed[k]
            if wrap:
                dg = (dg + 180.0) % 360.0 - 180.0
            row[int(np.argmin(np.abs(dg)))] = 0.0
        else:
            row = np.array([cost_at(k, float(g)) for g in G])
        C[k] = row
    R = max(1, int(math.floor(rate / step + 1e-9)))
    shifts = [(d, smooth * (d * step) ** 2) for d in range(-R, R + 1)]
    order = list(range(period)) * (3 if cyclic and n > 2 else 1)
    acc = C[order[0]].copy()
    back = []
    for k in order[1:]:
        best = np.full(m, np.inf)
        arg = np.zeros(m, dtype=np.int64)
        for d, pen in shifts:
            # coming from j - d to j
            if wrap:
                src = np.roll(acc, d)
            else:
                src = np.full(m, np.inf)
                if d >= 0:
                    src[d:] = acc[:m - d] if d else acc
                else:
                    src[:m + d] = acc[-d:]
            v = src + pen
            better = v < best
            best[better] = v[better]
            arg[better] = ((np.arange(m) - d) % m)[better]
        acc = best + C[k]
        back.append(arg)
    j = int(np.argmin(acc))
    total = float(acc[j])
    path = [j]
    for arg in reversed(back):
        j = int(arg[j])
        path.append(j)
    path.reverse()
    psi = [float(G[j]) for j in path]
    if cyclic and n > 2:
        mid = psi[period:2 * period + 1]
        gap = mid[-1] - mid[0]
        if wrap:
            gap = (gap + 180.0) % 360.0 - 180.0
        out = [mid[k] - gap * k / period for k in range(period)]
        psi = out + [out[0]]
    return (psi, total) if with_cost else psi


def _swivel_path_held(cost_at, n, limit, fixed, step, rate, smooth, wrap, with_cost, held, held_rate, approach=None):
    """_swivel_path for a one-shot clip with held frames: the dynamic programme keeps, per swivel, the way the
    path last moved on the current held stretch (none, up, down), so a held stretch never reverses."""
    G = np.arange(-180.0, 180.0 - 0.5 * step, step) if wrap else np.arange(-limit, limit + 0.5 * step, step)
    m = len(G)
    C = np.zeros((n, m))
    for k in range(n):
        if fixed and k in fixed:
            row = np.full(m, 1e12)
            dg = G - fixed[k]
            if wrap:
                dg = (dg + 180.0) % 360.0 - 180.0
            row[int(np.argmin(np.abs(dg)))] = 0.0
        else:
            row = np.array([cost_at(k, float(g)) for g in G])
        C[k] = row
    R = max(1, int(math.floor(rate / step + 1e-9)))
    Rh = max(1, int(math.floor(held_rate / step + 1e-9)))
    INF = np.inf
    acc = np.full((3, m), INF)   # 0: no move yet on this held stretch, 1: moved up, 2: moved down
    acc[0] = C[0]
    back = []

    def shifted(a, d):
        if wrap:
            return np.roll(a, d, axis=-1)
        out = np.full(a.shape, INF)
        if d > 0:
            out[..., d:] = a[..., :m - d]
        elif d < 0:
            out[..., :m + d] = a[..., -d:]
        else:
            out = a.copy()
        return out

    for k in range(1, n):
        hk = k in held
        best = np.full((3, m), INF)
        arg_j = np.zeros((3, m), dtype=np.int64)
        arg_s = np.zeros((3, m), dtype=np.int64)
        RR = Rh if hk else (max(1, int(math.floor(approach[k] / step + 1e-9))) if approach and k in approach else R)
        for d in range(-RR, RR + 1):
            pen = smooth * (d * step) ** 2
            src = shifted(acc, d)          # src[st, j] = acc[st, j - d]
            jj = (np.arange(m) - d) % m
            if not hk:
                st = np.argmin(src, axis=0)
                v = src[st, np.arange(m)] + pen
                better = v < best[0]
                best[0][better] = v[better]
                arg_j[0][better] = jj[better]
                arg_s[0][better] = st[better]
                continue
            if d == 0:
                for st in range(3):
                    v = src[st] + pen
                    better = v < best[st]
                    best[st][better] = v[better]
                    arg_j[st][better] = jj[better]
                    arg_s[st][better] = st
            else:
                to = 1 if d > 0 else 2
                ok = (0, to)
                stack = np.stack([src[o] for o in ok])
                pick = np.argmin(stack, axis=0)
                v = stack[pick, np.arange(m)] + pen
                better = v < best[to]
                best[to][better] = v[better]
                arg_j[to][better] = jj[better]
                arg_s[to][better] = np.array(ok)[pick][better]
        acc = best + C[k][None, :]
        back.append((arg_j, arg_s))
    st, j = np.unravel_index(int(np.argmin(acc)), acc.shape)
    total = float(acc[st, j])
    path = [int(j)]
    for arg_j, arg_s in reversed(back):
        j, st = int(arg_j[st, j]), int(arg_s[st, j])
        path.append(j)
    path.reverse()
    psi = [float(G[j]) for j in path]
    # ease each held stretch (and the two frames before it) with a short Gaussian, on the unwrapped angles
    un = [psi[0]]
    for v in psi[1:]:
        d = v - un[-1]
        if wrap:
            d = (d + 180.0) % 360.0 - 180.0
        un.append(un[-1] + d)
    runs, k0 = [], None
    for k in range(1, n + 1):
        if k < n and k in held:
            if k0 is None:
                k0 = k - 1
        elif k0 is not None:
            runs.append((k0, k - 1))
            k0 = None
    sig = HELD_SWIVEL_EASE
    rad = int(math.ceil(3 * sig))
    out = list(un)
    for a, b in runs:
        a2 = max(0, a - 2)
        for k in range(a2, b + 1):
            acc_w = acc_v = 0.0
            for j in range(k - rad, k + rad + 1):
                jj = min(b, max(a2, j))   # held at the stretch's ends
                w = math.exp(-0.5 * ((j - k) / sig) ** 2)
                acc_w += w
                acc_v += w * un[jj]
            out[k] = acc_v / acc_w
    if wrap:
        out = [(v + 180.0) % 360.0 - 180.0 for v in out]
    return (out, total) if with_cost else out


def _arm_mats(Mu, Ml, Mh, E, Wc, Rb):
    """Armature-space matrices of the upper arm turned about the shoulder so the elbow is at E, the forearm
    turned so the wrist is at Wc, and the hand at Wc with rotation Rb."""
    S, E0, W0 = Mu.translation, Ml.translation, Mh.translation
    r1 = (E0 - S).rotation_difference(E - S)
    W1 = S + r1 @ (W0 - S)
    r2 = (W1 - E).rotation_difference(Wc - E)
    return (Matrix.LocRotScale(S, r1 @ Mu.to_quaternion(), None),
            Matrix.LocRotScale(E, r2 @ r1 @ Ml.to_quaternion(), None),
            Matrix.LocRotScale(Wc, Rb.to_quaternion(), None))


def _limb_mats_hinge(Mu, Ml, Mh, E, Wc, Rb):
    """_arm_mats for a limb whose middle joint is a hinge (a knee): the upper bone is aimed at E and turned about
    its own axis so the old bend plane's normal (the hinge) lands on the new plane's, then the lower bone turns
    with it and about that hinge alone onto Wc, so its rotation against the upper bone stays a bend about the
    hinge (ruling H13: aimed by the shortest turn, Skywright's lying right calf bent 13-23 deg sideways). A limb
    straight before or after falls back to _arm_mats."""
    S, E0, W0 = Mu.translation, Ml.translation, Mh.translation
    u0, l0, u1, l1 = E0 - S, W0 - E0, E - S, Wc - E
    n0, n1 = u0.cross(l0), u1.cross(l1)
    if (n0.length < 0.02 * u0.length * l0.length or n1.length < 0.02 * u1.length * l1.length
            or u1.length < 1e-9 or l1.length < 1e-9):
        return _arm_mats(Mu, Ml, Mh, E, Wc, Rb)
    r1 = u0.rotation_difference(u1)
    ax = u1.normalized()
    m = r1 @ n0
    m_p, n_p = m - ax * m.dot(ax), n1 - ax * n1.dot(ax)
    if m_p.length < 1e-9 or n_p.length < 1e-9:
        return _arm_mats(Mu, Ml, Mh, E, Wc, Rb)
    m_p.normalize()
    n_p.normalize()
    ru = Quaternion(ax, math.atan2(ax.dot(m_p.cross(n_p)), m_p.dot(n_p))) @ r1
    hn = n1.normalized()
    lc = ru @ l0
    a_c, b_c = lc - hn * lc.dot(hn), l1 - hn * l1.dot(hn)
    r2 = Quaternion(hn, math.atan2(hn.dot(a_c.cross(b_c)), a_c.dot(b_c)))
    return (Matrix.LocRotScale(S, ru @ Mu.to_quaternion(), None),
            Matrix.LocRotScale(E, r2 @ ru @ Ml.to_quaternion(), None),
            Matrix.LocRotScale(Wc, Rb.to_quaternion(), None))


def _local_q(arm, name, M, Mp):
    """Local rotation of a pose bone whose armature-space matrix is M under a parent at Mp."""
    b = arm.data.bones[name]
    rel = b.parent.matrix_local.inverted() @ b.matrix_local
    return (rel.inverted() @ Mp.inverted() @ M).to_quaternion()


def _whole_frames(times):
    return sorted(set(times) | {float(f) for f in range(math.ceil(times[0]), math.floor(times[-1]) + 1)})


def _arm_pass(arm, act, T, solve, sides=SIDES, names=None, hinge=False):
    """Re-pose the arms at the times T. solve(k, side, Mu, Ml, Mh) gets the armature-space matrices of the
    upper arm, forearm and hand at T[k] and returns None (leave them) or (elbow, wrist, hand rotation 3x3).
    Writes their rotation keys at T. Returns the sides it changed. names: side -> the three bones (default
    _arm_names; _leg_names re-poses the legs the same way: thigh, calf and foot). hinge: the middle joint is
    kept a hinge (_limb_mats_hinge), for knees."""
    names = names or _arm_names
    cb = _ensure_channelbag(arm, act)
    new = {}
    for s in sides:
        qs = [_read_quats(cb, n, T) for n in names(s)]
        if all(q is not None for q in qs):
            new[s] = [list(q) for q in qs]
    changed = set()
    with _Sampler(arm, act) as Sm:
        for k, t in enumerate(T):
            Sm.at(t)
            pbs = arm.pose.bones
            for s in new:
                up, lo, hd = names(s)
                Mu, Ml, Mh = pbs[up].matrix.copy(), pbs[lo].matrix.copy(), pbs[hd].matrix.copy()
                res = solve(k, s, Mu, Ml, Mh)
                if res is None:
                    continue
                Mu2, Ml2, Mh2 = (_limb_mats_hinge if hinge else _arm_mats)(Mu, Ml, Mh, *res)
                new[s][0][k] = _local_q(arm, up, Mu2, pbs[up].parent.matrix)
                new[s][1][k] = _local_q(arm, lo, Ml2, Mu2)
                new[s][2][k] = _local_q(arm, hd, Mh2, Ml2)
                changed.add(s)
    for s in changed:
        for nm, qs in zip(names(s), new[s]):
            _write_quat_keys(cb, nm, T, qs)
    return changed


def _arm_state(arm, rig, side):
    """The current pose of one arm: (S, E, W, hand rotation 3x3, palm centre, axes a/r/n, L1, L2)."""
    pbs = arm.pose.bones
    up, lo, hd = _arm_names(side)
    S, E, W = pbs[up].head.copy(), pbs[lo].head.copy(), pbs[hd].head.copy()
    Rb = pbs[hd].matrix.to_3x3()
    h = rig.hands[side]
    a, r, n = _hand_axes(Rb, h)
    pc = W + Rb @ h.B.to_3x3().inverted() @ (h.palm_centre - h.origin)
    return dict(S=S, E=E, W=W, Rb=Rb, pc=pc, a=a, r=r, n=n, L1=(E - S).length, L2=(W - E).length,
                Rl=pbs[lo].matrix.to_3x3())


def _hand_twist(arm, side, row, E, Wc, Rb):
    """Degrees the hand turns about the forearm's axis against the rest pose (the share the forearm's twist
    bones carry, _bake_wrist_twist) when the arm of `row` (_arm_state) is solved to elbow E, wrist Wc and hand
    rotation Rb the way _arm_mats poses it."""
    S = row["S"]
    r1 = (row["E"] - S).rotation_difference(E - S)
    W1 = S + r1 @ (row["W"] - S)
    r2 = (W1 - E).rotation_difference(Wc - E)
    Rl = (r2 @ r1).to_matrix() @ row["Rl"]
    B = arm.data.bones
    fa, hd = B[f"{side}_Forearm"], B[f"{side}_Hand"]
    rel = fa.matrix_local.to_3x3().inverted() @ hd.matrix_local.to_3x3()
    q = (rel.inverted() @ Rl.inverted() @ Rb).to_quaternion()
    ax = (hd.head_local - fa.head_local).normalized()
    a_h = (hd.matrix_local.to_3x3().inverted() @ ax).normalized()
    return math.degrees(2.0 * math.atan2(Vector((q.x, q.y, q.z)).dot(a_h), q.w))


def _arm_capsules(arm, rig, side, bins=10):
    """The arm's skin as two capsules round its bones: per tenth of the upper arm (shoulder to elbow) and of
    the forearm (elbow to wrist), the farthest the skin (vertices mostly on those bones, sleeves included)
    stands off the bone's line in the rest pose. Cached."""
    key = f"arm_caps_{side}"
    if key in rig.cache:
        return rig.cache[key]
    B = arm.data.bones
    S0, E0, W0 = (B[f"{side}_{n}"].head_local for n in ("Upperarm", "Forearm", "Hand"))
    up = {f"{side}_Upperarm", f"{side}_UpperarmTwist01", f"{side}_UpperarmTwist02"}
    fo = {f"{side}_Forearm", f"{side}_ForearmTwist01", f"{side}_ForearmTwist02", f"{side}_ElbowShareBone"}
    prof = dict(upper=[0.0] * bins, fore=[0.0] * bins)
    inv = arm.matrix_world.inverted()
    for o in _skinned_meshes(arm):
        M = inv @ o.matrix_world
        names = {g.index: g.name for g in o.vertex_groups}
        for v in o.data.vertices:
            wu = wf = 0.0
            for g in v.groups:
                nm = names.get(g.group)
                if nm in up:
                    wu += g.weight
                elif nm in fo:
                    wf += g.weight
            if max(wu, wf) < 0.5:
                continue
            part, a, b = ("upper", S0, E0) if wu >= wf else ("fore", E0, W0)
            d = b - a
            pnt = M @ v.co
            t = (pnt - a).dot(d) / max(d.length_squared, 1e-12)
            if t < -0.05 or t > 1.05:
                continue
            t = _clamp(t, 0.0, 1.0)
            i = min(bins - 1, int(t * bins))
            prof[part][i] = max(prof[part][i], (pnt - (a + d * t)).length)
    rig.cache[key] = prof
    return prof


def _capsule_low(caps, S, E, W):
    """The lowest point (z) of the arm's skin capsules (_arm_capsules) with the shoulder at S, the elbow at E
    and the wrist at W."""
    low = math.inf
    for part, a, b in (("upper", S, E), ("fore", E, W)):
        rs = caps[part]
        nb = len(rs)
        for i, r in enumerate(rs):
            if r <= 0.0:
                continue
            for t in ((i + 0.0) / nb, (i + 1.0) / nb):
                low = min(low, a.z + (b.z - a.z) * t - r)
    return low


ARM_SKIN_STEP = 1   # every this many of an arm's skin vertices stand in for it in _arm_skin_split (2026-11-02,
                    # ruling H2: with every third, the plan missed the forearm's lowest skin by up to 5 mm and
                    # laid it in the ground where its model said 0-2 mm above)


def _arm_skin_split(arm, rig, act, T, ks, side, step=ARM_SKIN_STEP, parts=("upper", "fore")):
    """An arm's real skin, for re-posing it cheaply for another elbow, wrist and hand (_arm_skin_at): every
    `step`th welded vertex mostly on the side's upper arm or forearm (sleeves included; parts: the _skin_groups
    keys taken, ("hand", "fore") for the hand and forearm, 2026-11-05, contact-r5-2), posed by the clip at
    each frame index k in ks and split by the bones its weights move with (the upper arm with its twist bones,
    the forearm with its twist and elbow bones, the hand and fingers, the rest of the body) as weighted sums.
    Returns ({k: (rest, upper, w_upper, fore, w_fore, hand, w_hand, twist1, w_twist1, twist2, w_twist2)},
    far): far marks the vertices from a third of the way down the upper arm on (the shoulder's cap always lies
    against the neck and head). The forearm's twist bones (a chain on the forearm, _twist_chain) are taken
    with no turn of their own against the forearm: _arm_skin_at gives them the share of the hand's turn
    _bake_wrist_twist will key (2026-11-02, ruling H2: taken as the clip had them, the forearm's skin under
    the planted hand came out up to 1.4 cm lower than the plan modelled once the twist was keyed)."""
    sm = _skin_model(arm, rig)
    g = _skin_groups(arm, rig)
    sel = np.zeros(len(g["idx"]), dtype=bool)
    for p_ in parts:
        sel |= g[p_ + side]
    pos = np.nonzero(sel)[0][::step]
    idx = g["idx"][pos]
    fingers = [n for d in DIGITS for n in rig.hands[side].digits[d].bones]
    tw = _twist_chain(arm, side)
    chains = ([f"{side}_Upperarm", f"{side}_UpperarmTwist01", f"{side}_UpperarmTwist02"],
              [f"{side}_Forearm", f"{side}_ElbowShareBone"] + ([] if tw else [f"{side}_ForearmTwist01",
                                                                             f"{side}_ForearmTwist02"]),
              [f"{side}_Hand"] + fingers,
              [f"{side}_ForearmTwist01"] if tw else [],
              [f"{side}_ForearmTwist02"] if tw else [])
    nc = len(chains) + 1
    which = np.zeros(len(sm.names), dtype=np.int64)
    for c, names in enumerate(chains, 1):
        for n in names:
            if n in sm.names:
                which[sm.names.index(n)] = c
    I, W, P = sm.I[idx], sm.W[idx], sm.P[idx]
    B = arm.data.bones
    S0, E0 = (np.array(B[f"{side}_{n}"].head_local) for n in ("Upperarm", "Forearm"))
    u = ((P - S0) @ (E0 - S0)) / max(float((E0 - S0) @ (E0 - S0)), 1e-12)
    far = (u >= 0.33) | g["fore" + side][pos]
    t_ix = [sm.names.index(n) if n in sm.names else None for n in (tw[1:3] if tw else ())]
    out = {}
    pbs = arm.pose.bones
    with _Sampler(arm, act) as Sm:
        for k in ks:
            Sm.at(T[k])
            mats = _skin_mats(arm, sm)
            if tw:
                # the twist bones with no turn against the forearm (their rest offsets on the posed forearm)
                Mp = pbs[tw[0]].matrix
                for bn, ix in zip(tw[1:3], t_ix):
                    bb = B[bn]
                    Mp = Mp @ bb.parent.matrix_local.inverted() @ bb.matrix_local
                    if ix is not None:
                        mats[ix] = np.array(Mp @ sm.ml_inv[ix])[:3, :]
            parts = [np.zeros((len(idx), 3)) for _ in range(nc)]
            wts = [np.zeros(len(idx)) for _ in range(nc)]
            for j in range(4):
                A = mats[I[:, j]]
                x = W[:, j, None] * (np.einsum("nij,nj->ni", A[:, :, :3], P) + A[:, :, 3])
                c = which[I[:, j]]
                for ci in range(nc):
                    m = c == ci
                    parts[ci][m] += x[m]
                    wts[ci][m] += W[m, j]
            out[k] = (parts[0], parts[1], wts[1], parts[2], wts[2], parts[3], wts[3], parts[4], wts[4], parts[5],
                      wts[5])
    return out, far


def _arm_skin_at(sp, row, E, Wc, Rb, tw=0.0):
    """The arm skin of one frame of _arm_skin_split (sp) re-posed the way _arm_mats poses the arm: the elbow at
    E, the wrist at Wc and the hand turned to Rb (row: that frame's _arm_state), the forearm's twist bones
    turned about the forearm by half and all of tw (degrees: the hand's turn about the forearm, _hand_twist),
    as _bake_wrist_twist keys them. An (n, 3) array."""
    S, E0, W0 = row["S"], row["E"], row["W"]
    r1 = (E0 - S).rotation_difference(E - S)
    W1 = S + r1 @ (W0 - S)
    r2 = (W1 - E).rotation_difference(Wc - E)
    R1 = np.array(r1.to_matrix())
    R2 = np.array((r2 @ r1).to_matrix())
    Rh = np.array(Rb @ row["Rb"].inverted())
    rest, up, wu, fo, wf, hd, wh = sp[:7]
    s_, e0, e_, w0, wc = (np.array(v) for v in (S, E0, E, W0, Wc))
    out = (rest + (up - wu[:, None] * s_) @ R1.T + wu[:, None] * s_
           + (fo - wf[:, None] * e0) @ R2.T + wf[:, None] * e_
           + (hd - wh[:, None] * w0) @ Rh.T + wh[:, None] * wc)
    if len(sp) > 7:
        ax = Wc - E
        ax = ax.normalized() if ax.length > 1e-12 else Vector((1.0, 0.0, 0.0))
        for tp, wt, share in ((sp[7], sp[8], 0.5), (sp[9], sp[10], 1.0)):
            if not wt.any():
                continue
            Rt = np.array(Matrix.Rotation(math.radians(share * tw), 3, ax)) @ R2
            out = out + (tp - wt[:, None] * e0) @ Rt.T + wt[:, None] * e_
    return out


def _head_columns(arm, rig, act, T, ks, cell=0.02):
    """Per frame index k in ks: the head, face, hair and hat skin (_head_model) as columns on a level grid of
    `cell` metres, each column from the skin's lowest to its highest point in that cell, for a quick test of
    how far an arm reaches into a head that lies low beside it (_column_depth)."""
    hm = _head_model(arm, rig)
    c = cell / rig.m_per_unit
    out = {}
    if not len(hm.ov):
        return out
    with _Sampler(arm, act) as Sm:
        for k in ks:
            Sm.at(T[k])
            Q = _skin_pos(hm, _skin_mats(arm, hm), hm.ov)
            ij = np.floor(Q[:, :2] / c).astype(np.int64)
            i0 = ij.min(axis=0)
            size = ij.max(axis=0) - i0 + 1
            lo = np.full(size, np.inf)
            hi = np.full(size, -np.inf)
            np.minimum.at(lo, (ij[:, 0] - i0[0], ij[:, 1] - i0[1]), Q[:, 2])
            np.maximum.at(hi, (ij[:, 0] - i0[0], ij[:, 1] - i0[1]), Q[:, 2])
            out[k] = (c, i0, lo, hi)
    return out


def _column_depth(col, pts, pad):
    """How deep (units) the deepest of pts is inside the head columns of one frame (_head_columns), with pad
    of room: inside a column, the nearer of its bottom and top."""
    c, i0, lo, hi = col
    ij = np.floor(pts[:, :2] / c).astype(np.int64) - i0
    ok = (ij[:, 0] >= 0) & (ij[:, 1] >= 0) & (ij[:, 0] < lo.shape[0]) & (ij[:, 1] < lo.shape[1])
    if not ok.any():
        return 0.0
    z = pts[ok, 2]
    a, b = lo[ij[ok, 0], ij[ok, 1]], hi[ij[ok, 0], ij[ok, 1]]
    d = np.minimum(z - a, b - z) + pad
    d = d[np.isfinite(d)]
    return float(max(0.0, d.max())) if len(d) else 0.0


def _ledge_depth(caps, S, E, W, ledge):
    """How deep (units) the arm's skin capsules (_arm_capsules) with the shoulder at S, the elbow at E and the
    wrist at W go into a ledge (the block in front of x = lip and below z = top)."""
    lip, top = ledge
    deep = 0.0
    for part, a, b in (("upper", S, E), ("fore", E, W)):
        rs = caps[part]
        nb = len(rs)
        for i, r in enumerate(rs):
            if r <= 0.0:
                continue
            for t in ((i + 0.0) / nb, (i + 0.5) / nb, (i + 1.0) / nb):
                p = a + (b - a) * t
                dx, dz = p.x - lip, top - p.z
                if dx >= 0.0 and dz >= 0.0:
                    d = min(dx, dz) + r
                elif dx >= 0.0:
                    d = r + dz
                elif dz >= 0.0:
                    d = r + dx
                else:
                    d = r - math.hypot(dx, dz)
                deep = max(deep, d)
    return deep


def _measure_arms(arm, rig, act, T):
    rows = {s: [] for s in SIDES}
    with _Sampler(arm, act) as Sm:
        for t in T:
            Sm.at(t)
            for s in SIDES:
                rows[s].append(_arm_state(arm, rig, s))
    return rows


def _wrist_from_palm(h, Rb, pc):
    """Where the hand bone's head goes for the palm centre to be at pc with hand rotation Rb."""
    return pc - Rb @ h.B.to_3x3().inverted() @ (h.palm_centre - h.origin)


def _press_pose(rig, side, a, n, at, hard=False, lvl=None, lean=0.0):
    """A hand pressing flat on a surface: n is the surface's normal pointing from the palm into it, a the
    way the fingers point (made square to n), `at` the point of the surface under the palm. Returns the
    palm centre, long axis and palm normal to plant (for _axes_to_bone): the hand leans from square to the
    surface by the press plane's tilt and stands off it by the press plane's level (_press_flat), so the
    palm heel, the knuckle pads and the flat_press fingers lie on the surface and no palm skin goes into
    it by more than PRESS_COMPRESS_M (hard: none at all; lvl: this level instead, in the plane's terms).
    lean: degrees the plane leans further toward the wrist (a clap's, _clap_fit); lvl is then that plane's."""
    poses(rig, side)
    h = rig.hands[side]
    n = n.normalized()
    A = a - n * a.dot(n)
    A = A.normalized() if A.length > 1e-9 else _any_square(n)
    pl = rig.cache.get(f"press_plane_{side}")
    if pl is None:
        return at.copy(), A, n
    m, level, tilt, level_hard = pl
    t = math.radians(tilt - lean)
    if lean:
        m = h.normal * math.cos(t) + h.along * math.sin(t)
    n_h = n * math.cos(t) - A * math.sin(t)
    a_h = n * math.sin(t) + A * math.cos(t)
    off = (lvl if lvl is not None else (level_hard if hard else level)) - (h.palm_centre - h.origin).dot(m)
    return at - n * off, a_h, n_h


def _any_square(n):
    v = Vector((1.0, 0.0, 0.0)) if abs(n.x) < 0.9 else Vector((0.0, 1.0, 0.0))
    return (v - n * v.dot(n)).normalized()


def _clap_shape(P, side=None, thumb_ca=None):
    """The hand at the moment of a clap: flat_press (fingers laid on the press plane) with the fingers closer
    together, halfway to the relaxed spread, but still gently bent at every joint (CLAP_FLOOR: two palms
    meeting do not bend the knuckles backward), each finger a few degrees its own way on each hand, and the
    thumb beside the index: flat_press's, its base brought out of the palm to thumb_ca (_clap_fit: as far as
    it goes without standing beyond the plane the palms meet in)."""
    flat = {d: list(v) for d, v in P["flat_press"].items()}
    for d in FINGERS:
        flat[d][1] = (flat[d][1] + P["relaxed"][d][1]) * 0.5
        if side:
            flat[d][0] = max(flat[d][0], CLAP_FLOOR["mcp"]) + abs(_asym(side, d, "clap_mcp", CLAP_VARY))
            flat[d][2] = max(flat[d][2], CLAP_FLOOR["pip"]) + abs(_asym(side, d, "clap_pip", CLAP_VARY))
    th = flat["Thumb"]
    flat["Thumb"] = [max(th[0], 0.0), th[1] if thumb_ca is None else max(th[1], thumb_ca)] + list(th[2:])
    return _limit(flat, pressure=0.0, floor=CLAP_FLOOR)


def _clap_fit(rig, side):
    """How a clapping hand meets the other one: (lean, thumb_ca). The plane two clapping palms meet in leans
    from the press plane's toward the wrist (lean, degrees, at most CLAP_LEAN_MAX) by the least that makes the
    palm the clap shape's furthest skin toward the other hand, within CLAP_FIT_M: the palms meet at the heel
    and the pads, and the gently bent fingers part a little toward their tips instead of the fingertips
    meeting with the palms apart. The thumb's base comes out of the palm from flat_press's (pressed back into
    the palm's plane) toward 0 for as long as the thumb stays behind that plane: it lies beside the index, in
    the plane the palms meet in. Cached."""
    key = f"clap_fit_{side}"
    if key in rig.cache:
        return rig.cache[key]
    P = poses(rig, side)
    pl = rig.cache.get(f"press_plane_{side}")
    if pl is None:
        rig.cache[key] = (0.0, None)
        return rig.cache[key]
    tilt = pl[2]
    h = rig.hands[side]
    hp = _hand_points(rig, side)
    o, nv, al = np.array(h.origin), np.array(h.normal), np.array(h.along)
    palm = hp.hand & (((hp.P - o) @ nv) > 0.5 * h.palm_level)
    fingers = np.zeros(len(hp.P), bool)
    for d in FINGERS:
        fingers |= hp.own[d]
    thumb = hp.own["Thumb"]
    fit = CLAP_FIT_M / rig.m_per_unit
    X = _posed_hand(rig, side, _clap_shape(P, side))

    def plane(lean):
        t = math.radians(tilt - lean)
        return math.cos(t) * nv + math.sin(t) * al

    best = None
    for k in range(int(round(CLAP_LEAN_MAX / CLAP_LEAN_STEP)) + 1):
        lean = k * CLAP_LEAN_STEP
        m = plane(lean)
        over = float(((X[fingers | thumb] - o) @ m).max()) - float(((X[palm] - o) @ m).max())
        if best is None or over < best[1]:
            best = (lean, over)
        if over <= fit:
            best = (lean, over)
            break
    lean = best[0]
    m = plane(lean)
    r_palm = float(((X[palm] - o) @ m).max())
    ca0 = P["flat_press"]["Thumb"][1]
    ca = ca0
    for k in range(1, int(math.ceil(-ca0)) + 1):
        trial = min(0.0, ca0 + k)
        Xt = _posed_hand(rig, side, _clap_shape(P, side, trial), ("Thumb",))
        if float(((Xt[thumb] - o) @ m).max()) > r_palm + fit:
            break
        ca = trial
    rig.cache[key] = (lean, ca)
    return rig.cache[key]


def _clap_pose(rig, side):
    """The clap shape of this hand, with its thumb as _clap_fit places it."""
    return _clap_shape(poses(rig, side), side, _clap_fit(rig, side)[1])


def _clap_open(P):
    """A clapping hand between claps: open but alive, a little softer than the open gesture (about MCP 10-20,
    PIPJ 15-25, DIP 8-12 from the index to the little finger), so the natural bend never rests on a floor."""
    return _blend(P["open"], P["relaxed"], CLAP_SOFT)


RELEASE_STEP_MAX = 4.0   # degrees a frame a finger bone turns at most while a hand lets go of a contact and its
                         # fingers go over into their free shape (ruling H1: no finger bone over 5 deg a frame in
                         # the climb's release; Skywright's thumbs turned 11-13 deg a frame as the palms lifted):
                         # a big change of shape takes as many frames as it needs
RELEASE_TAIL_F = 30      # frames after the contact's weight reaches nothing the fingers may still be catching up


def _finger_groups(d, n):
    """The decoded values of digit d that turn one bone: the thumb's cf, ca, cr (its first bone), mcp and ip;
    a finger's mcp and spread (its first bone), pip and dip."""
    G = ((0, 1, 2), (3,), (4,)) if d == "Thumb" else ((0, 1), (2,), (3,))
    return [tuple(i for i in g if i < n) for g in G if any(i < n for i in g)]


def _release_slew(frames, cw, lim=RELEASE_STEP_MAX):
    """Decoded finger frames (_quats_to_pose's values per digit) with every release of a contact slowed: from
    the frame the contact weight cw (per frame) starts to fall from above 0.5, each bone's values (_finger_groups)
    move toward the frames' own by at most lim degrees a frame (their step's length), until the weight is gone
    and they have caught up (or RELEASE_TAIL_F frames after). Elsewhere the frames are left as they are."""
    n = len(frames)
    if cw is None or n < 3 or len(cw) != n:
        return frames
    out = [{d: list(v) for d, v in f.items()} for f in frames]
    k = 1
    while k < n:
        if not (cw[k] < cw[k - 1] - 1e-4 and cw[k - 1] > 0.5):
            k += 1
            continue
        y = {d: list(v) for d, v in out[k - 1].items()}
        gone = None
        j = k
        while j < n:
            x = frames[j]
            caught = True
            for d in x:
                for G in _finger_groups(d, len(x[d])):
                    v = [x[d][i] - y[d][i] for i in G]
                    nrm = math.sqrt(sum(t * t for t in v))
                    if nrm > lim:
                        for i, t in zip(G, v):
                            y[d][i] += t * lim / nrm
                        caught = False
                    else:
                        for i in G:
                            y[d][i] = x[d][i]
            out[j] = {d: list(v) for d, v in y.items()}
            if gone is None and cw[j] <= 1e-3:
                gone = j
            if caught and gone is not None:
                break
            if gone is not None and j - gone >= RELEASE_TAIL_F:
                break
            j += 1
        k = j + 1
    return out


def _lead(vals, times, fps, lead_s, cyclic):
    """vals reached ahead of time: each value eases in over the lead_s seconds before it (a raised cosine) and
    the result is never below the value itself (a one-sided _dilate, wrapped round a cyclic clip)."""
    n = len(vals)
    e = lead_s * fps
    if n < 3 or e <= 0.0:
        return list(vals)
    T = times[-1] - times[0]
    out = []
    for t in times:
        best = 0.0
        for tj, v in zip(times, vals):
            if v <= best:
                continue
            d = tj - t
            if cyclic and T > 0:
                d = d % T
            if 0.0 <= d < e + 1.0:
                best = max(best, v * (0.5 + 0.5 * math.cos(math.pi * d / (e + 1.0))))
        out.append(best)
    if cyclic:
        out[-1] = out[0]
    return out


def _release(vals, times, fps, tau, cyclic):
    """vals followed at once where they rise and with an exponential decay of `tau` seconds where they fall
    (a peak hold): run twice round a cyclic clip so the wrap carries over."""
    if tau <= 0 or len(vals) < 3:
        return list(vals)
    out = list(vals)
    for _ in range(2 if cyclic else 1):
        y = out[-1] if cyclic else vals[0]
        res = []
        for i, x in enumerate(vals):
            dt = (times[i] - times[i - 1]) / fps if i > 0 else (times[1] - times[0]) / fps
            y = max(x, y * math.exp(-dt / tau))
            res.append(y)
        out = res
    if cyclic:
        out[-1] = out[0]
    return out


def _clap_level(rig, side):
    """The level (_press_pose's lvl) of the plane two clapping palms meet in (the press plane leaned by
    _clap_fit's lean) that the clap shape's skin, thumb included, only just touches: two palms meet there
    without any skin passing into the other hand. Cached."""
    key = f"clap_level_{side}"
    if key not in rig.cache:
        pl = rig.cache.get(f"press_plane_{side}") if poses(rig, side) is not None else None
        if pl is None:
            rig.cache[key] = None
        else:
            lean = _clap_fit(rig, side)[0]
            t = math.radians(pl[2] - lean)
            h = rig.hands[side]
            hp = _hand_points(rig, side)
            o = np.array(h.origin)
            mv = math.cos(t) * np.array(h.normal) + math.sin(t) * np.array(h.along)
            nn = (hp.P - o) @ np.array(h.normal)
            mask = hp.hand & (nn > 0.5 * h.palm_level)
            for d in DIGITS:
                mask |= hp.own[d]
            X = _posed_hand(rig, side, _clap_pose(rig, side))
            rig.cache[key] = float(((X[mask] - o) @ mv).max()) if mask.any() else pl[3]
    return rig.cache[key]


def _ease_weights(n, ranges, ease=CONTACT_EASE_F, cyclic=False):
    """Per index 0..n-1: 1 inside each (k0, k1) range, a raised-cosine ease over `ease` indices outside it."""
    w = [0.0] * n
    for k0, k1 in ranges:
        for k in range(n):
            if k0 <= k <= k1:
                x = 1.0
            else:
                dk = (k0 - k) if k < k0 else (k - k1)
                if cyclic and n > 1:
                    dk = min(dk, n - 1 - dk) if dk > 0 else dk
                x = 0.5 + 0.5 * math.cos(math.pi * dk / (ease + 1)) if 0 < dk <= ease else 0.0
            w[k] = max(w[k], x)
    return w


def _to_times(T, vals, times):
    """Values at T, read at the key times (T contains them)."""
    idx = {round(t, 4): i for i, t in enumerate(T)}
    return [vals[idx[round(t, 4)]] for t in times]


def _up_pole(S, T, E0):
    """The elbow's swing measured from straight up about the line from the shoulder S to the wrist T: a point
    for _elbow to take as the current elbow (swing 0 puts the elbow straight above the line), and the swing
    (degrees) of the elbow E0 from it. An arm pointing nearly straight up or down measures from E0 itself."""
    ax = (T - S).normalized()
    up = Vector((0.0, 0.0, 1.0))
    p = up - ax * up.dot(ax)
    if p.length < 0.3:
        p = (E0 - S) - ax * (E0 - S).dot(ax)
    if p.length < 1e-9:
        p = ax.orthogonal()
    p.normalize()
    return S + p, _signed_angle(p, E0 - S, ax)


UP_SWIVEL_STEP = 2.0   # degrees between the swings tried round the whole circle (_pin with full=True)


PLANT_BODY_TOL_M = 0.002   # metres a planting arm's sleeve end (forearm skin within CLEAR_FOREARM_M of the wrist)
                           # may go into the rest of the character on the way down before the way bows out
                           # (_plan_body_depth, GROUND_BULGE_M; the build's hand_body_check allows 3 mm)
PLANT_BODY_AFTER_F = 3     # frames after the hand is fully over its spot that are still measured
PLANT_BODY_NEAR_M = 0.04   # metres: sleeve skin further than this from the body's surface is not tested
PLANT_BODY_EVERY = 2       # every this many sleeve-end vertices stand in for it


def _body_surfaces(arm, rig, act, T, ks):
    """Per frame index k in ks: the rest of the character's surface (body, clothes and props, as hand_body_check
    takes it: _keep_model) as the action poses it at T[k] (_surface_tree), for _plan_body_depth."""
    sm = _skin_model(arm, rig)
    km = _keep_model(arm, rig)
    out = {}
    lo, hi = np.full(3, -np.inf), np.full(3, np.inf)
    with _Sampler(arm, act) as Sm:
        for k in ks:
            Sm.at(T[k])
            out[k] = _surface_tree(km, _skin_pos(km, _skin_mats(arm, sm), km.ov), lo, hi)
    return out


def _arm_cuff_mask(arm, rig, side, step=ARM_SKIN_STEP):
    """Which of _arm_skin_split's vertices (the same `step`) are the sleeve's end: mostly on the forearm and
    within CLEAR_FOREARM_M of the wrist along it (as _skin_model's cuff_v), every PLANT_BODY_EVERY-th of them."""
    sm = _skin_model(arm, rig)
    g = _skin_groups(arm, rig)
    pos = np.nonzero(g["upper" + side] | g["fore" + side])[0][::step]
    P = sm.P[g["idx"][pos]]
    B = arm.data.bones
    e, w_ = (np.array(B[f"{side}_{n}"].head_local) for n in ("Forearm", "Hand"))
    ab = w_ - e
    ln = max(float(np.linalg.norm(ab)), 1e-12)
    u = ((P - e) @ ab) / (ln * ln)
    m = g["fore" + side][pos] & ((1.0 - u) * ln * rig.m_per_unit <= CLEAR_FOREARM_M)
    keep = np.zeros(len(m), dtype=bool)
    keep[np.nonzero(m)[0][::PLANT_BODY_EVERY]] = True
    return keep


PLANT_OTHER_ROOM_M = 0.002   # (2026-11-05, contact-r5-2) metres a planting hand's skin, and its sleeve's end, keeps
                             # off the other arm's hand and forearm (as planned) on the way down: Skywright's right
                             # hand went 24.8 mm into his left forearm at f51 of the fall, the arms being no obstacle
                             # to each other (_plan_other_depth, GROUND_BULGE_M)
PLANT_OTHER_TOL_M = 0.0005   # metres of that room a way down may still take before it bows out further


def _lower_arm_model(arm, rig, side):
    """The surface of one side's hand and forearm (2026-11-05, contact-r5-2): the welded skin vertices whose
    strongest bone is the side's hand, a finger, the forearm or its twist or elbow bones (_skin_groups' hand
    and fore, the order _arm_skin_split(parts=("hand", "fore")) takes them in) and the surface triangles among
    them, as the contact critics take the other arm (triangles whose corners are all mostly on that side's
    hand, fingers and forearm). An object with otri (triangles on the split's vertices) for _surface_tree, and
    the split's per-vertex masks hand and cuff (forearm skin within CLEAR_FOREARM_M of the wrist). Cached."""
    key = f"lower_arm_{side}"
    if key in rig.cache:
        return rig.cache[key]
    sm = _skin_model(arm, rig)
    g = _skin_groups(arm, rig)
    sel = g["hand" + side] | g["fore" + side]
    pos = np.nonzero(sel)[0]
    idx = g["idx"][pos]
    loc = np.full(len(sm.P), -1, dtype=np.int64)
    loc[idx] = np.arange(len(idx))
    lm = _Skin()
    if len(sm.T):
        Tw = sm.rep[sm.T]
        keep = ((loc[Tw] >= 0).all(axis=1) & (Tw[:, 0] != Tw[:, 1]) & (Tw[:, 1] != Tw[:, 2])
                & (Tw[:, 0] != Tw[:, 2]))
        lm.otri = loc[Tw[keep]]
    else:
        lm.otri = np.zeros((0, 3), dtype=np.int64)
    B = arm.data.bones
    e, w_ = (np.array(B[f"{side}_{n}"].head_local) for n in ("Forearm", "Hand"))
    ab = w_ - e
    ln = max(float(np.linalg.norm(ab)), 1e-12)
    u = ((sm.P[idx] - e) @ ab) / (ln * ln)
    lm.hand = g["hand" + side][pos]
    lm.cuff = g["fore" + side][pos] & ((1.0 - u) * ln * rig.m_per_unit <= CLEAR_FOREARM_M)
    lm.n = len(idx)
    lm.idx = idx
    rig.cache[key] = lm
    return lm


def _plan_arm_at(arm, row, plan, k, sp, s, soft, appr=None):
    """One frame (index k) of a _pin_plan's arm (plan) as its skin split sp (_arm_skin_split) re-posed: the
    plan's own elbow swing and wrist where it has a target there, else the clip's own arm, the hand turned as
    appr has it on its frames (_plan_approach) (2026-11-05, contact-r5-2)."""
    sm_, out, bws, _pws, poles, _total = plan
    if out[k] is None:
        E, Wc, Rb = row["E"], row["W"], row["Rb"]
    else:
        Tw, Rb = out[k]
        E, Wc = _elbow(row["S"], Tw, poles[k][0], row["L1"], row["L2"], math.radians(sm_[k]), soft,
                       soft_w=_smoothstep(0.0, 1.0, bws[k]))
    if appr and k in appr:
        Rb = appr[k]
    return _arm_skin_at(sp, row, E, Wc, Rb, _hand_twist(arm, s, row, E, Wc, Rb))


def _plan_other_depth(arm, rig, act, T, rows, s, tg, plan, soft, other, pre=None, shapes=(), lying=False,
                      appr=None, lying_shapes=None):
    """How far (metres) a full _pin_plan's arm (plan, for targets tg) brings its hand's skin and its sleeve's end
    into the PLANT_OTHER_ROOM_M of room kept round the other arm's hand and forearm while the hand eases onto
    its spot and PLANT_BODY_AFTER_F frames after (2026-11-05, contact-r5-2): other = (its side, its targets, its
    plan), the arm planned before this one. shapes: the hand's skin (_posed_hand, the hand's rest frame) in the
    finger shapes it may take on the way down (the ground mode's open and flat_press hands: the clip's own
    fingers, which the arm's split carries, are not the ones the hand system bakes; Skywright's open thumb
    reached 25 mm into his left forearm where the clip's fingers read 11), tested too, on the plan's hand
    turn. lying: every other frame after those too, where the hand lies on its spot, with no room (a hand may
    rest on the other arm's sleeve, not in it). appr, and the other's fourth item: the hand turns
    _ground_approach_wrist will give each arm (_plan_approach), which turned Skywright's right hand 30-45 deg away
    from its plan just before it lands (f50-f52) and put its thumb 17.7 mm into the left forearm where the plan's
    hand kept clear. lying_shapes: the shapes tested instead on the frames it lies on its spot (the landing's: the
    ground mode bakes a lying hand flat palm down, or relaxed; testing the open hand there pushed Skywright's
    planted right hand away from his left sleeve for a shape it never has). With shapes, the arm's split gives
    only the sleeve's end (its hand carries the clip's own fingers). Returns (deepest, its frame index or
    None)."""
    o, tg_o, plan_o, appr_o = other
    sm, out, *_r = plan
    ks_t = [k for k, x in enumerate(out) if x is not None]
    wpos = [g[0] if g is not None else 0.0 for g in tg]
    ks = [k for k in ks_t if wpos[k] < 0.999 or any(0 <= k - j < len(wpos) and wpos[k - j] < 0.999
                                                     for j in range(1, PLANT_BODY_AFTER_F + 1))]
    if lying and ks:
        ks = ks + [k for k in ks_t[::2] if k > ks[-1]]
    if not ks:
        return 0.0, None
    k_room = max(k for k in ks_t if wpos[k] < 0.999 or any(0 <= k - j < len(wpos) and wpos[k - j] < 0.999
                                                             for j in range(1, PLANT_BODY_AFTER_F + 1)))
    lm_s, lm_o = _lower_arm_model(arm, rig, s), _lower_arm_model(arm, rig, o)
    if not len(lm_o.otri):
        return 0.0, None
    key = (s, "lower", tuple(ks))
    if pre is not None and key in pre:
        sp_s = pre[key]
    else:
        sp_s = _arm_skin_split(arm, rig, act, T, ks, s, step=1, parts=("hand", "fore"))[0]
        if pre is not None:
            pre[key] = sp_s
    key_o = (o, "lower_srf", tuple(ks), id(plan_o))
    if pre is not None and key_o in pre:
        srfs = pre[key_o]
    else:
        sp_o = _arm_skin_split(arm, rig, act, T, ks, o, step=1, parts=("hand", "fore"))[0]
        srfs = {}
        for k in ks:
            Q = _plan_arm_at(arm, rows[o][k], plan_o, k, sp_o[k], o, soft, appr_o)
            srfs[k] = _surface_tree(lm_o, Q, np.full(3, -np.inf), np.full(3, np.inf))
        if pre is not None:
            pre[key_o] = srfs
    test = lm_s.cuff if len(shapes) else (lm_s.hand | lm_s.cuff)
    room = PLANT_OTHER_ROOM_M / rig.m_per_unit
    near = PLANT_BODY_NEAR_M / rig.m_per_unit
    ray = HAND_BODY_RAY_M / rig.m_per_unit
    h = rig.hands[s]
    Xs = np.concatenate([np.asarray(x) for x in shapes]) if len(shapes) else np.zeros((0, 3))
    Xl = (np.concatenate([np.asarray(x) for x in lying_shapes]) if lying_shapes is not None and len(lying_shapes)
          else Xs)
    org = np.array(h.origin)
    Binv = h.B.to_3x3().inverted()
    worst = (0.0, None)
    for k in ks:
        if srfs.get(k) is None:
            continue
        X = _plan_arm_at(arm, rows[s][k], plan, k, sp_s[k], s, soft, appr)[test]
        Xk = Xs if k <= k_room else Xl
        if len(Xk) and out[k] is not None:
            row = rows[s][k]
            Tw, Rb = out[k]
            _E, Wc = _elbow(row["S"], Tw, plan[4][k][0], row["L1"], row["L2"], math.radians(sm[k]), soft,
                            soft_w=_smoothstep(0.0, 1.0, plan[2][k]))
            if appr and k in appr:
                Rb = appr[k]
            M3 = np.array(Rb @ Binv)
            X = np.concatenate([X, (Xk - org) @ M3.T + np.array(Wc)])
        d = float(_depths(srfs[k], X, near, -math.inf, pad=room if k <= k_room else 0.0,
                          ray=ray).max(initial=0.0)) * rig.m_per_unit
        if d > worst[0]:
            worst = (d, k)
    return worst


def _plan_body_depth(arm, rig, act, T, rows, s, tg, plan, soft, pre=None):
    """How deep (metres) a full _pin_plan's arm (plan, for targets tg) puts its sleeve's end into the rest of the
    character while the hand eases onto its spot and PLANT_BODY_AFTER_F frames after: the arm's real skin
    (_arm_skin_split, with the forearm's twist as _bake_wrist_twist keys it) on the plan's own elbow swing,
    against the body, clothes and props as hand_body_check takes them. Returns (deepest, its frame index or
    None). pre: _pin_plan's cache (the skin and the body surfaces are kept in it)."""
    sm, out, bws, _pws, poles, _total = plan
    ks_t = [k for k, o in enumerate(out) if o is not None]
    wpos = [g[0] if g is not None else 0.0 for g in tg]
    ks = [k for k in ks_t if wpos[k] < 0.999 or any(0 <= k - j < len(wpos) and wpos[k - j] < 0.999
                                                     for j in range(1, PLANT_BODY_AFTER_F + 1))]
    if not ks:
        return 0.0, None
    key = (s, tuple(ks_t), True)
    if pre is not None and key in pre:
        skin = pre[key][0]
    else:
        skin = _arm_skin_split(arm, rig, act, T, ks_t, s)[0]
    key_b = (s, "body", tuple(ks))
    if pre is not None and key_b in pre:
        bsrf, cuffm = pre[key_b]
    else:
        bsrf, cuffm = _body_surfaces(arm, rig, act, T, ks), _arm_cuff_mask(arm, rig, s)
        if pre is not None:
            pre[key_b] = (bsrf, cuffm)
    if not cuffm.any():
        return 0.0, None
    near = PLANT_BODY_NEAR_M / rig.m_per_unit
    ray = HAND_BODY_RAY_M / rig.m_per_unit
    worst = (0.0, None)
    for k in ks:
        row = rows[s][k]
        Tw, Rb = out[k]
        E, Wc = _elbow(row["S"], Tw, poles[k][0], row["L1"], row["L2"], math.radians(sm[k]), soft,
                       soft_w=_smoothstep(0.0, 1.0, bws[k]))
        X = _arm_skin_at(skin[k], row, E, Wc, Rb, _hand_twist(arm, s, row, E, Wc, Rb))
        d = float(_depths(bsrf[k], X[cuffm], near, -math.inf, ray=ray).max(initial=0.0)) * rig.m_per_unit
        if d > worst[0]:
            worst = (d, k)
    return worst


def _pin_plan(arm, rig, act, T, rows, s, tg, press, soft, swivel=SWIVEL_MAX, floor=None, ext=None, cyclic=False,
              arm_floor=None, twist_arm=None, ledge=None, arm_skin=False, rate=SWIVEL_RATE, full=False, head=False,
              pre=None, held_rate=None, lim=None, arm_rest=None):
    """One side of _pin, worked out without changing the clip: (swivels, per-frame (wrist target, hand
    rotation) or None, ease weights, planted weights, swivel references, the swivel path's total cost).
    rows: _measure_arms over T; tg: that side's targets; pre: a dict that keeps the arm's skin and the head
    columns between calls for the same frames (_ground_contact tries several plantings with it).
    held_rate: on frames the hand is fully on its target (and the frame before), the swing changes by at most
    this much a frame and one way only (_swivel_path's held). lim: the wrist's range for this hand
    (_wrist_goal). arm_rest: {side: height} the arm's lowest skin comes down to (it rests there, arm_floor
    keeping it out of what is below). 2026-11-02 (ruling H2): those three, the forearm's twist in the arm's
    skin, and the ground held hard at the floor."""
    h = rig.hands[s]
    psis, out = [], []
    bws, pws = [], []
    w_pos = []
    for k, row in enumerate(rows[s]):
        g = tg[k]
        if g is None or max(g[0], g[4] if len(g) > 4 else 0.0) <= 1e-4:
            psis.append(0.0)
            out.append(None)
            bws.append(0.0)
            pws.append(0.0)
            w_pos.append(0.0)
            continue
        w, pc, n_t, a_t = g[:4]
        wr = g[4] if len(g) > 4 else w
        Rt = _axes_to_bone(h, a_t, n_t)
        q = row["Rb"].to_quaternion().slerp(Rt.to_quaternion(), wr)
        Rb = q.to_matrix()

        def wrist_at(sw, Rb=Rb, row=row, pc=pc):
            pc_w = row["pc"].lerp(pc, sw)
            if floor and s in floor:
                z0, X, *x_from = floor[s]
                M3 = np.array(Rb @ h.B.to_3x3().inverted())
                rel = X - np.array(h.palm_centre)
                zs = rel @ M3[2]
                if x_from:
                    zs = zs[pc_w.x + rel @ M3[0] > x_from[0]]
                low = pc_w.z + float(zs.min()) if len(zs) else z0
                if low < z0:
                    pc_w = pc_w + Vector((0.0, 0.0, z0 - low))
            return _wrist_from_palm(h, Rb, pc_w)

        Tw = wrist_at(w)
        short = 0.0
        if 0.0 < w < 1.0:
            # easing onto a target the body has not come up to yet (a ledge still above a jumping body), the
            # arm stretches no further than between the clip's own stretch and the planted one (by the same
            # weight): the hand reaches toward the target as far as that goes and lands as the body comes up,
            # instead of reaching ahead of it on a straightened arm that bends again as the body arrives
            Lt = row["L1"] + row["L2"]
            r_clip = (row["W"] - row["S"]).length / Lt
            r_full = min((_wrist_from_palm(h, Rt, pc) - row["S"]).length / Lt, EASE_REACH_MAX)
            allow = r_clip + max(0.0, r_full - r_clip) * w
            dS = Tw - row["S"]
            if dS.length / Lt > allow + 1e-4:
                Tw2 = row["S"] + dS.normalized() * (allow * Lt)
                short = (Tw - Tw2).length * rig.m_per_unit
                Tw = Tw2
        bws.append(max(w, wr))
        pws.append(w * (1.0 - _smoothstep(0.003, 0.02, short)))
        w_pos.append(w)
        psis.append(None)
        out.append((Tw, Rb))
    caps = _arm_capsules(arm, rig, s) if (arm_floor and s in arm_floor) or ledge else None
    skin = far = cols = None
    if arm_skin and arm_floor and s in arm_floor:
        ks_t = [k for k, o in enumerate(out) if o is not None]
        key = (s, tuple(ks_t), bool(head))
        if pre is not None and key in pre:
            skin, far, cols = pre[key]
        else:
            skin, far = _arm_skin_split(arm, rig, act, T, ks_t, s)
            if head:
                cols = _head_columns(arm, rig, act, T, ks_t)
            if pre is not None:
                pre[key] = (skin, far, cols)
    # full: each frame's swing is measured from straight up (the clip's own elbow's swing from it, psi0, is
    # where a frame before the hand eases on stays and what the others are drawn toward)
    poles = [(_up_pole(row["S"], o[0] if o is not None else row["W"], row["E"]) if full else (row["E"], 0.0))
             for row, o in zip(rows[s], out)]

    def cost_at(k, psi, rs=rows[s], out=out, h=h, s=s, caps=caps, bws=bws, skin=skin, poles=poles, far=far,
                cols=cols):
        row = rs[k]
        Tw, Rb = out[k]
        a, r, n = _hand_axes(Rb, h)
        E0, psi0 = poles[k]
        if full:
            E, Wc = _elbow(row["S"], Tw, E0, row["L1"], row["L2"], math.radians(psi), soft,
                           soft_w=_smoothstep(0.0, 1.0, bws[k]))
        else:
            E, Wc = _elbow(row["S"], Tw, E0, row["L1"], row["L2"], math.radians(psi), soft)
        dpsi = (psi - psi0 + 180.0) % 360.0 - 180.0
        c = _wrist_cost((Wc - E).normalized(), a, r, n, press, None, ext, lim) + 0.01 * dpsi * dpsi
        hold = 1.0 if full else bws[k]
        tw_s = _hand_twist(twist_arm, s, row, E, Wc, Rb) if twist_arm is not None else 0.0
        if caps is not None and arm_floor and s in arm_floor:
            if skin is not None and k in skin:
                X = _arm_skin_at(skin[k], row, E, Wc, Rb, tw_s)
                low = float(X[:, 2].min())
                if cols is not None and k in cols:
                    hd = _column_depth(cols[k], X[far], PLANT_HEAD_ROOM_M / rig.m_per_unit)
                    c += 300.0 * (hd * rig.m_per_unit / 0.01) ** 2 * hold
            else:
                low = _capsule_low(caps, row["S"], E, Wc)
            x = max(0.0, arm_floor[s] - low) * rig.m_per_unit / 0.01
            c += (400.0 * x * x + (ARM_FLOOR_HARD * x if arm_rest is not None else 0.0)) * hold
            if arm_rest and s in arm_rest and w_pos[k] >= 0.999:
                xr = max(0.0, low - arm_rest[s]) * rig.m_per_unit / 0.01
                c += (ARM_REST_COST[0] * xr * xr + ARM_REST_COST[1] * xr) * hold
        if caps is not None and ledge:
            c += 400.0 * (_ledge_depth(caps, row["S"], E, Wc, ledge) * rig.m_per_unit / 0.01) ** 2 * hold
        if twist_arm is not None:
            tw = abs(tw_s)
            c += (0.2 * max(0.0, tw - 30.0) ** 2 + 50.0 * max(0.0, tw - PLANT_TWIST_MAX) ** 2) * hold
        return c

    fixed = {k: poles[k][1] for k, o in enumerate(out) if o is None}
    held = ({k for k in range(1, len(T)) if w_pos[k] >= 0.999 and w_pos[k - 1] >= 0.999}
            if held_rate is not None else None)
    # while the hand eases onto its spot the swing slows toward the held rate (by the square of the weight still
    # to come), so it has nearly stopped by the time the hand is down (ruling H2)
    approach = ({k: held_rate + (rate - held_rate) * (1.0 - min(1.0, 0.5 * (w_pos[k] + w_pos[k - 1]))) ** 2
                 for k in range(1, len(T)) if k not in held and w_pos[k] + w_pos[k - 1] > 0.0 and rate > held_rate}
                if held_rate is not None else None)
    if full:
        sm, total = _swivel_path(cost_at, len(T), 180.0, cyclic, fixed=fixed, rate=rate, step=UP_SWIVEL_STEP,
                                 wrap=True, with_cost=True, held=held, held_rate=held_rate, approach=approach)
    else:
        sm, total = _swivel_path(cost_at, len(T), swivel, cyclic, fixed=fixed, rate=rate, with_cost=True,
                                 held=held, held_rate=held_rate, approach=approach)
    return sm, out, bws, pws, poles, total


ARM_FLOOR_HARD = 2000.0   # _pin_plan: on top of 400 per cm squared, this much per cm the arm's modelled skin goes
                          # under arm_floor (with arm_rest): a millimetre costs about as much as 14 deg of wrist
                          # beyond its range, so the arm is not traded into the ground for the wrist (ruling H2)
ARM_REST_COST = (20.0, 50.0)   # _pin_plan with arm_rest: per cm squared and per cm the held arm's lowest skin
                               # floats above its rest height (it lies on the ground, ruling H2)


PRESS_HEEL_EXT = 72.0   # degrees: a hand pressed flat whose wrist would bend back further than this rolls up onto
                        # its fingers instead (_heel_lift): the forearm leaning on over it (Skywright's right arm
                        # pressing out on the ledge as his body rises over it, 75 degrees) folds the glove's cuff


HEEL_MCP_MIN = -30.0    # degrees: how far the knuckles of a hand rolled up onto its fingers (_heel_lift) bend back
                        # to keep the fingers lying on the surface (the free hand's limit is LIM's -15; under
                        # the body's weight the knuckles give further)
PEEL_MCP_DEG = 6.0      # degrees a hand letting go of a surface bends its knuckles back at most, on top of the
                        # pressed shape, as the palm lifts and the fingers peel off it last: 4w(1-w) of the hold's
                        # weight w as it falls, the index first and the little finger last (ruling H1)
PEEL_MCP_MIN = -12.0    # degrees: the peel never bends a knuckle back further than this (it aims at about -10)
HEEL_REACH_MAX = 25.0   # degrees a hand held down on a ledge may roll up onto its fingers when the arm, pressing
                        # out as the body rises, can no longer reach its wrist (_heel_lift with reach)


def _heel_reach(h, Tw, Rb, S, D):
    """A hand pressed flat (wrist at Tw, rotation Rb) rolled up onto its fingers, as _heel_lift turns it, by the
    least whole degree (at most HEEL_REACH_MAX) that brings its wrist within D of the shoulder S. Returns
    (wrist, rotation), the last tried when none is near enough."""
    a, r, n = _hand_axes(Rb, h)
    s_r = 1.0 if r.cross(a).dot(n) > 0 else -1.0
    pc = Tw - _wrist_from_palm(h, Rb, Vector())
    piv = pc + a * (0.6 * h.hand_len)
    out = (Tw, Rb)
    for deg in range(1, int(HEEL_REACH_MAX) + 1):
        C = Matrix.Rotation(math.radians(s_r * deg), 3, r)
        R2 = C @ Rb
        T2 = _wrist_from_palm(h, R2, piv + C @ (pc - piv))
        out = (T2, R2)
        if (T2 - S).length <= D:
            break
    return out


def _heel_lift(h, Tw, Rb, elbow_at, cap, reach=None):
    """A planted hand pressed flat (wrist at Tw, rotation Rb) whose wrist the arm (elbow_at(wrist) -> (elbow,
    reached wrist)) would bend back more than cap degrees: the hand turns about the line across its fingertips
    by what is beyond, its heel and wrist lifting off the surface while the fingertips stay on it, and the arm
    reaches for the lifted wrist (_bake_fingers then bends the knuckles back by as much, so the fingers stay
    lying on the surface). reach (armature units): where the arm falls short of the wrist by more than this,
    the hand also rolls up (up to HEEL_REACH_MAX degrees in all) until the lifted wrist is in reach, as a hand
    pushing the body up off a ledge ends on its fingers. Returns (wrist, rotation, elbow, reached wrist, degrees
    lifted)."""
    E, Wc = elbow_at(Tw)
    lifted = 0.0
    for _ in range(8):
        a, r, n = _hand_axes(Rb, h)
        _dev, flex = _wrist_angles((Wc - E).normalized(), a, r, n)
        over = -cap - flex
        if reach is not None and (Wc - Tw).length > reach and lifted < HEEL_REACH_MAX:
            piv0 = Tw - _wrist_from_palm(h, Rb, Vector()) + a * (0.6 * h.hand_len)
            dd = max((Tw - piv0).length, 1e-9)
            over = max(over, min(HEEL_REACH_MAX - lifted,
                                 math.degrees(math.asin(min(1.0, (Wc - Tw).length / dd)))))
        if over <= 0.05:
            break
        s_r = 1.0 if r.cross(a).dot(n) > 0 else -1.0     # a turn about +r moves the fingers toward +n: +flex
        C = Matrix.Rotation(math.radians(s_r * over), 3, r)
        pc = Tw - _wrist_from_palm(h, Rb, Vector())
        piv = pc + a * (0.6 * h.hand_len)
        Rb = C @ Rb
        Tw = _wrist_from_palm(h, Rb, piv + C @ (pc - piv))
        E, Wc = elbow_at(Tw)
        lifted += over
    return Tw, Rb, E, Wc, lifted


def _heel_note(rig, act):
    lifts = {s: a for s, a in rig.cache.get(f"heel_lift_{act.name}", {}).items() if a >= 0.5}
    if not lifts:
        return ""
    return ("; rolled up onto the fingers where the wrist would bend back past it (the knuckles bending back as "
            "far, so the fingers stay lying on it): " +
            ", ".join(f"{s} heel lifted up to {a:.0f} deg" for s, a in sorted(lifts.items())))


def _plan_excess(rig, rows, s, plan, press, soft, ext=None, lim=None):
    """Per frame a full _pin_plan (swing measured from straight up) plants: the wrist's bend beyond its range
    there (degrees), with the plan's own elbow swing."""
    sm, out, bws, _pws, poles, _total = plan
    h = rig.hands[s]
    res = []
    for k, o in enumerate(out):
        if o is None:
            continue
        Tw, Rb = o
        row = rows[s][k]
        E, Wc = _elbow(row["S"], Tw, poles[k][0], row["L1"], row["L2"], math.radians(sm[k]), soft,
                       soft_w=_smoothstep(0.0, 1.0, bws[k]))
        a, r, n = _hand_axes(Rb, h)
        res.append(math.sqrt(_wrist_cost((Wc - E).normalized(), a, r, n, press, None, ext, lim)))
    return res


def _pin(arm, rig, act, T, targets, press, soft, swivel=SWIVEL_MAX, floor=None, ext=None, cyclic=False,
         arm_floor=None, twist_arm=None, ledge=None, arm_skin=False, rate=SWIVEL_RATE, full=False, head=False,
         pre=None, heel_reach=False, held_rate=None, lim=None, arm_rest=None):
    """Plant hands: targets[side][k] is None or (weight, palm centre, palm normal, long axis[, turn weight]),
    all in armature space. Each frame's arm is solved so the palm centre goes that share of the way to the
    target and the hand's axes the turn weight's share (the same weight when none is given), eased in and out
    by the weights, with the elbow's swivel chosen for the wrist's range. floor:
    {side: (height, skin points)}: the hand's skin points (its rest frame, in the shape it lands in) stay at
    or above that height in armature space in every frame, so a hand that turns as it eases onto the ground
    does not swing an edge or fingertips into it; (height, skin points, x): only the points past x count (a
    ledge's top, past its lip). Returns {side: per-T planted share}, where the palm really
    reached its target. ext: the backward wrist bend counted as in range when choosing the elbow's swing
    (default WRIST_LIM's). arm_floor: {side: height}: the arm's skin (upper arm and forearm, _arm_capsules)
    stays at or above it, the elbow swinging up and out of the ground rather than through it. twist_arm: the
    armature, to keep the hand's turn about the forearm (_hand_twist) small. ledge: (lip x, top z) of a ledge
    whose face the arm's skin (_arm_capsules) keeps off, the elbow swinging up over its edge. The swing is chosen
    for the whole clip at once (_swivel_path), so it changes smoothly from frame to frame, by at most `rate`
    degrees a frame. arm_skin: arm_floor holds the arm's real skin (_arm_skin_split) instead of its capsules.
    full: the elbow's swing applies in full on frames still easing on, and the ground, ledge and twist hold
    there at full strength: a falling arm easing onto the ground keeps its skin out of it from the first frame,
    not only once it is planted. The swing is then measured from straight up about the shoulder-to-wrist line
    (_up_pole) over the whole circle, starting from the clip's own elbow on the frames before the hand eases
    on: a falling clip's own elbow can roll through the ground as the body lands, and a swing measured from
    it would roll with it, faster than the rate lets the path follow. head (with arm_skin): the arm's skin
    from a third of the way down the upper arm also keeps PLANT_HEAD_ROOM_M off the head, hair and hat where
    they lie low beside it (_head_columns), as the plant search keeps it. held_rate, lim ({side: wrist range})
    and arm_rest: _pin_plan's."""
    rows = _measure_arms(arm, rig, act, T)
    plan = {}
    planted = {}
    for s, tg in targets.items():
        plan[s] = _pin_plan(arm, rig, act, T, rows, s, tg, press, soft, swivel=swivel, floor=floor, ext=ext,
                            cyclic=cyclic, arm_floor=arm_floor, twist_arm=twist_arm, ledge=ledge, arm_skin=arm_skin,
                            rate=rate, full=full, head=head, pre=pre, held_rate=held_rate,
                            lim=(lim or {}).get(s), arm_rest=arm_rest)[:5]
        planted[s] = [0.0] * len(T)
    heel = {s: 0.0 for s in plan}
    heel_k = {s: [0.0] * len(T) for s in plan}   # per frame: degrees the heel was lifted (_bake_fingers)

    def solve(k, s, Mu, Ml, Mh):
        if s not in plan or plan[s][1][k] is None:
            return None
        psis, out, bws, pws, poles = plan[s]
        Tw, Rb = out[k]
        row = rows[s][k]
        # while a hand eases onto (or off) its target, the elbow's swing and the soft reach come in with the
        # same weight: at the first eased frame the arm is still the clip's own, with no jump (full: the swing
        # is measured from straight up and starts from the clip's own elbow, so it applies as it is)
        bw = _smoothstep(0.0, 1.0, bws[k])

        def elbow_at(Tw_, row=row, k=k, bw=bw):
            return _elbow(row["S"], Tw_, poles[k][0], row["L1"], row["L2"],
                          math.radians(psis[k] * (1.0 if full else bw)), soft, soft_w=bw)

        if press and pws[k] > 0.0:
            # a hand pressed flat rolls up onto its fingers where the arm would bend its wrist back too far
            Tw, Rb, E, Wc, lift = _heel_lift(rig.hands[s], Tw, Rb, elbow_at,
                                             min(PRESS_HEEL_EXT, ext) if ext else PRESS_HEEL_EXT,
                                             reach=0.003 / rig.m_per_unit if heel_reach and pws[k] >= 0.999 else None)
            heel[s] = max(heel[s], lift)
            heel_k[s][k] = lift
        else:
            E, Wc = elbow_at(Tw)
        miss = (Wc - Tw).length * rig.m_per_unit
        planted[s][k] = pws[k] * (1.0 - _smoothstep(0.003, 0.02, miss))
        return E, Wc, Rb

    _arm_pass(arm, act, T, solve, sides=list(plan))
    rig.cache[f"heel_lift_{act.name}"] = heel
    rig.cache[f"heel_lift_T_{act.name}"] = (list(T), heel_k)
    return planted


def _set_planted(rig, act, T, times, planted):
    key = f"contact_{act.name}"
    cur = rig.cache.setdefault(key, {})
    for s, vals in planted.items():
        v = _to_times(T, vals, times)
        old = cur.get(s)
        cur[s] = [max(a, b) for a, b in zip(old, v)] if old else v


WALL_CLEAR_M = 0.025     # metres the body (head, hair, feet and shins) stays behind a pushed surface (with 2 cm,
                         # once the flat press changed shape (it leans 14 deg, not 16), Skywright's push found
                         # its best wall 5 mm nearer, at 0.304 m, his head 2.0 cm from it at f56; with 2.5 cm
                         # the wall stays at 0.309 m, where the README puts it, his head 2.5 cm off it)
WALL_REACH = (0.72, 0.92)   # shoulder-to-wrist share of the arm's length pushing hands keep within (bent elbows)
WALL_FACE_M = 0.10       # metres the face (head, hair) aims to stay behind the pushed surface at its closest
                         # (2026-11-02, ruling H8: with the body's own clearance alone Skywright's face came 2.5 cm
                         # off it). A goal, not a limit: make_push's lean puts his face 20-23 cm in front of the
                         # shoulders and his arm is 26 cm long, so with the elbows in WALL_ELBOW it cannot be met
                         # without moving the body, which this pass leaves alone
WALL_FACE_COST = 1.0     # per cm squared the face stands closer to the surface than WALL_FACE_M
WALL_ELBOW = (100.0, 120.0)   # degrees the pushing elbows open to (their inside angle), the arms reaching for the
                              # surface (ruling H8)
WALL_ELBOW_COST = 2.0    # per degree squared an elbow opens outside WALL_ELBOW on its worst frame
WALL_SEARCH_STEPS = 41   # distances tried, 5 mm apart, from the nearest the body and face allow
WALL_EXT_GOAL = 65.0     # degrees of wrist extension a pushing hand stays below where it can (the limit is
                         # WRIST_LIM["ext_press"]; past about 65 the back of the wrist folds)


def _wall_contact(arm, rig, act, times, beh):
    """Push: both palms planted flat (_press_pose) on one upright surface square to the facing direction (+X)
    for the whole cycle, at fixed points: the hands no longer ride the hips' bob, the elbows take it. Fingers
    up and a little out. The surface stands WALL_CLEAR_M in front of the character's own body (head, hair,
    feet and shins: everything but the arms) in every frame; of the distances and hand heights that allows,
    the one kept keeps the shoulder-to-wrist distance inside WALL_REACH of the arm's length in every frame,
    the wrists' extension below WALL_EXT_GOAL where it can, and the hands near shoulder height. 2026-11-02
    (ruling H8): the elbows open to WALL_ELBOW, and of the distances that allows the surface goes as far from
    the face as it can toward WALL_FACE_M (only the arms and hands change: the body keeps make_push's lean)."""
    T = _whole_frames(times)
    sm = _skin_model(arm, rig)
    rows = _measure_arms(arm, rig, act, T)
    mpu = rig.m_per_unit
    x_body, front = -1e9, (0.0, 0.0)
    if len(sm.ov):
        with _Sampler(arm, act) as Sm:
            for t in T:
                Sm.at(t)
                Q = _skin_pos(sm, _skin_mats(arm, sm), sm.ov)
                i = int(Q[:, 0].argmax())
                if Q[i, 0] > x_body:
                    x_body, front = float(Q[i, 0]), (float(Q[i, 2]), t)
    x_lo = x_body + beh.get("wall_clear", WALL_CLEAR_M) / mpu
    hm = _head_model(arm, rig)
    x_face = -1e9
    if len(hm.ov):
        with _Sampler(arm, act) as Sm:
            for t in T:
                Sm.at(t)
                Q = _skin_pos(hm, _skin_mats(arm, hm), hm.ov)
                x_face = max(x_face, float(Q[:, 0].max()))
    face_m = beh.get("wall_face", WALL_FACE_M)
    zs = sum(row["S"].z for s in SIDES for row in rows[s]) / (2 * len(T))
    ys = {s: sum(row["pc"].y for row in rows[s]) / len(T) for s in SIDES}
    tilt = beh.get("finger_tilt", 0.25)
    N = Vector((1.0, 0.0, 0.0))
    sub = list(range(0, len(T), max(1, len(T) // 24)))
    lo_r, hi_r = WALL_REACH

    def plant(s, X, z):
        side_y = 1.0 if s == "L" else -1.0
        a_t = Vector((0.0, tilt * side_y, 1.0)).normalized()
        pc, a_h, n_h = _press_pose(rig, s, a_t, N, Vector((X, ys[s], z)))
        return pc, a_h, n_h

    def judge(s, pc, a_h, n_h, ks):
        h = rig.hands[s]
        Rt = _axes_to_bone(h, a_h, n_h)
        Tw = _wrist_from_palm(h, Rt, pc)
        ha, hr, hn = _hand_axes(Rt, h)
        worst, ext_max, r_lo, r_hi = 0.0, 0.0, 9.0, 0.0
        el_lo, el_hi = 180.0, 0.0
        for k in ks:
            row = rows[s][k]
            frac = (Tw - row["S"]).length / (row["L1"] + row["L2"])
            r_lo, r_hi = min(r_lo, frac), max(r_hi, frac)
            psi, c = _best_swivel(row["S"], row["E"], Tw, Rt, h, row["L1"], row["L2"], True, False, step=8.0)
            E, Wc = _elbow(row["S"], Tw, row["E"], row["L1"], row["L2"], math.radians(psi), False)
            _, flex = _wrist_angles((Wc - E).normalized(), ha, hr, hn)
            ext_max = max(ext_max, -flex)
            el = math.degrees((row["S"] - E).angle(Wc - E, 0.0))
            el_lo, el_hi = min(el_lo, el), max(el_hi, el)
            cost = (c + 0.3 * max(0.0, -flex - WALL_EXT_GOAL) ** 2 + 2.0e4 * max(0.0, frac - hi_r) ** 2
                    + 2.0e4 * max(0.0, lo_r - frac) ** 2
                    + WALL_ELBOW_COST * (max(0.0, WALL_ELBOW[0] - el) ** 2 + max(0.0, el - WALL_ELBOW[1]) ** 2))
            worst = max(worst, cost)
        return worst, ext_max, r_lo, r_hi, el_lo, el_hi

    best = None
    for i in range(0, WALL_SEARCH_STEPS):
        X = x_lo + 0.005 * i / mpu
        for j in range(-10, 9):
            z = zs + 0.01 * j / mpu
            score = ((z - (zs - 0.01 / mpu)) * mpu / 0.02) ** 2
            if x_face > -1e8:
                score += WALL_FACE_COST * (max(0.0, face_m - (X - x_face) * mpu) * 100.0) ** 2
            for s in SIDES:
                score += judge(s, *plant(s, X, z), sub)[0]
            if best is None or score < best[0]:
                best = (score, X, z)
    _, X0, z0 = best
    targets, report = {}, []
    for s in SIDES:
        pc, a_h, n_h = plant(s, X0, z0)
        targets[s] = [(1.0, pc, n_h, a_h)] * len(T)
        _, ext_max, r_lo, r_hi, el_lo, el_hi = judge(s, pc, a_h, n_h, range(len(T)))
        report.append(f"{s} wrist extension up to {ext_max:.0f} deg, shoulder to wrist {r_lo * 100:.0f}-{r_hi * 100:.0f}%"
                      f" of the arm, elbow open {el_lo:.0f}-{el_hi:.0f} deg")
    planted = _pin(arm, rig, act, T, targets, press=True, soft=False)
    _set_planted(rig, act, T, times, planted)
    face = (f", the face {(X0 - x_face) * mpu * 100:.1f} cm behind it at its closest" if x_face > -1e8 else "")
    return (f"palms planted on an upright surface {X0 * mpu:.3f} m in front, {(z0 - rig.ground_z) * mpu:.2f} m up"
            f" (the body's front, {(front[0] - rig.ground_z) * mpu:.2f} m up at f{front[1]:g}, at most"
            f" {x_body * mpu:.3f} m{face}); " + "; ".join(report))


def _head_sphere(arm, rig):
    """(head bone, centre in rest armature space, radius) of a sphere round the head, face, hair and hat skin
    (the obstacle of _head_model, before its padding), or None. Cached."""
    if "head_sphere" in rig.cache:
        return rig.cache["head_sphere"]
    res = None
    base = _skin_model(arm, rig)
    hm = _head_model(arm, rig)
    if len(hm.ov) and "Head" in arm.pose.bones:
        V = base.P[hm.ov]
        c = V.mean(axis=0)
        r = float(np.percentile(np.linalg.norm(V - c, axis=1), 90))
        res = ("Head", Vector(c), r)
    rig.cache["head_sphere"] = res
    return res


def _head_centres(arm, rig, act, T):
    """Per time in T, the head sphere's posed centre (armature space) and its radius, or None."""
    hs = _head_sphere(arm, rig)
    if hs is None:
        return None
    name, c0, r = hs
    rest = arm.data.bones[name].matrix_local.inverted()
    out = []
    with _Sampler(arm, act) as Sm:
        for t in T:
            Sm.at(t)
            out.append((arm.pose.bones[name].matrix @ rest @ c0, r))
    return out


def _body_trees(arm, rig, act, T, ks, lo, hi):
    """Per frame index k in ks: the posed surface of the character outside the arms (_skin_model) within the
    box lo..hi (armature space), for inside tests."""
    sm = _skin_model(arm, rig)
    out = {}
    with _Sampler(arm, act) as Sm:
        for k in ks:
            Sm.at(T[k])
            Q = _skin_pos(sm, _skin_mats(arm, sm), sm.ov) if len(sm.ov) else np.zeros((0, 3))
            out[k] = _surface_tree(sm, Q, np.array(lo), np.array(hi))
    return out


def _head_trees(arm, rig, act, T, ks):
    """Per frame index k in ks: the posed head, face, hair and hat surface (_head_model), all of it, for
    inside tests with _depths(parity=True)."""
    hm = _head_model(arm, rig)
    out = {}
    if not len(hm.otri):
        return out
    with _Sampler(arm, act) as Sm:
        for k in ks:
            Sm.at(T[k])
            Q = _skin_pos(hm, _skin_mats(arm, hm), hm.ov)
            out[k] = _surface_tree(hm, Q, np.full(3, -np.inf), np.full(3, np.inf))
    return out


PLANT_HEAD_BEST = 30        # the head test (head_trees) runs on this many of the best candidate plantings
PLANT_OTHER_W = 1000.0      # (2026-11-05, contact-r5-2) _plant_search: per centimetre squared a planted hand's skin
                            # comes into the PLANT_OTHER_ROOM_M of room round the other arm's hand and forearm
PLANT_HEAD_ROOM_M = 0.003   # metres a planted hand's skin keeps off the head, hair or hat
PLANT_TWIST_MAX = 90.0      # degrees a planted hand may turn about its forearm (its twist bones wring past it)


def _plant_search(rig, s, rows, ks, cands, normal, press, soft, p_src, near_m=0.03, reach_cap=None, heads=None,
                  bodies=None, score=False, flat=False, head_trees=None, hand_pts=None, arm_floor=None,
                  twist_arm=None, arm_skin=None, head_cols=None, swivel=SWIVEL_MAX, swivel_step=8, ext=None,
                  hand_room=None, lim=None, other_trees=None):
    """Of the candidate plantings cands [(palm centre, long axis)], the one whose hand (palm normal `normal`)
    the arm reaches over the frames ks with the wrist least beyond its range (each frame with its own best
    elbow swivel), staying near p_src (moving near_m costs as much as 10 degrees of wrist), with reach_cap the
    arm kept below that share of its length (a straight arm locks; without it, frames beyond the arm's full
    length do not count: a hand there lets go). heads: per frame (centre, radius) the forearm and hand keep
    clear of (the elbow's half of the upper arm too); bodies: per frame the character's surface (_body_trees)
    the hand and forearm stay out of.
    head_trees: per frame the head's surface (_head_trees), with hand_pts the hand's skin (its rest frame, in
    the shape it is planted in): of the PLANT_HEAD_BEST best candidates, the hand's skin and the forearm are
    also kept out of the head, hair and hat (inside as head_check takes it).
    Returns (palm centre, long axis, worst bend beyond range in degrees, largest reach share), and with
    score=True the search's score as well. flat: the palm presses flat on the surface (_press_pose; the
    candidates' palm centres are then points of the surface). arm_floor: a height the arm's skin
    (_arm_capsules) stays above, the elbow's swing chosen for it too; twist_arm: the armature, to keep the
    hand's turn about the forearm (_hand_twist) within PLANT_TWIST_MAX, the less the better.
    arm_skin: the arm's real skin (_arm_skin_split over ks) in place of the capsules: what stays above
    arm_floor, and with head_cols (_head_columns over ks) what keeps out of a head lying low beside the arm,
    for every candidate; with head_trees the head test of the best few then uses it too. swivel: the most
    the elbow's swing about the shoulder-to-wrist line is tried at (degrees, in steps of swivel_step). ext: the
    backward wrist bend counted as in range (default WRIST_LIM's). hand_room: metres the hand's skin keeps off
    the head and hair in the head test, the hair counted solid (tested from its outer side, as a hand pressed
    into a mass of hair is in it), instead of PLANT_HEAD_ROOM_M by ray parity; it then costs more, and the
    arm's skin is tested the same way, with PLANT_HEAD_ROOM_M (2026-11-02, ruling H2: by ray parity the
    fall's left upper arm lay 1-2 cm into the hair). lim: the wrist's range for this hand (_wrist_goal).
    other_trees (2026-11-05, contact-r5-2): per frame the other arm's hand and forearm as planned
    (_lower_arm_model), which the planted hand's skin (hand_pts) keeps PLANT_OTHER_ROOM_M off in the same pass
    as the head test, at PLANT_OTHER_W per centimetre squared."""
    h = rig.hands[s]
    mpu = rig.m_per_unit
    thick = h.palm_level - h.back_level
    reach = CLEAR_REACH_M / mpu
    caps = (_arm_capsules(twist_arm, rig, s) if arm_floor is not None and twist_arm is not None
            and arm_skin is None else None)
    floor_test = arm_floor is not None and (caps is not None or arm_skin is not None)
    room_h = PLANT_HEAD_ROOM_M / mpu
    best = None
    scored = []
    for pc, a in cands:
        if flat:
            pc_h, a_h, n_h = _press_pose(rig, s, a, normal, pc)
        else:
            pc_h, a_h, n_h = pc, a, normal
        Rt = _axes_to_bone(h, a_h, n_h)
        Tw = _wrist_from_palm(h, Rt, pc_h)
        core = pc - normal * (0.5 * thick)
        ax_h = _hand_axes(Rt, h)
        along = ax_h[0]
        tip = pc + along * (0.6 * h.hand_len)
        worst = over = pen = sunk = low = twist = hcol = 0.0
        swiv = {}
        for k in ks:
            row = rows[s][k]
            L = row["L1"] + row["L2"]
            ratio = (Tw - row["S"]).length / L
            over = max(over, ratio)
            if ratio > 1.0 and reach_cap is None:
                continue
            if reach_cap is not None and over > reach_cap + 0.05:
                worst = max(worst, 1.0e6)   # out of reach: not worth measuring further
                break
            if not floor_test:
                psi, c = _best_swivel(row["S"], row["E"], Tw, Rt, h, row["L1"], row["L2"], press, soft, step=8.0,
                                      ext=ext, lim=lim)
            else:
                # the swing that leaves the wrist least beyond its range with the arm's skin off the ground (and,
                # with head_cols, out of the head)
                bst = None
                for g in range(-int(swivel), int(swivel) + 1, swivel_step):
                    E_, W_ = _elbow(row["S"], Tw, row["E"], row["L1"], row["L2"], math.radians(g), soft)
                    c_ = _wrist_cost((W_ - E_).normalized(), *ax_h, press, None, ext, lim)
                    hd_ = 0.0
                    if arm_skin is not None:
                        tw_ = _hand_twist(twist_arm, s, row, E_, W_, Rt) if twist_arm is not None else 0.0
                        X_ = _arm_skin_at(arm_skin[0][k], row, E_, W_, Rt, tw_)
                        low_z = float(X_[:, 2].min())
                        if head_cols is not None and k in head_cols:
                            hd_ = _column_depth(head_cols[k], X_[arm_skin[1]], room_h) * mpu / 0.01
                    else:
                        low_z = _capsule_low(caps, row["S"], E_, W_)
                    lo_ = max(0.0, arm_floor - low_z) * mpu / 0.01
                    tot = c_ + 400.0 * lo_ ** 2 + 300.0 * hd_ ** 2 + 0.01 * g * g
                    if bst is None or tot < bst[0]:
                        bst = (tot, g, c_, lo_, hd_)
                _, psi, c, lo_, hd_ = bst
                low = max(low, lo_)
                hcol = max(hcol, hd_)
            swiv[k] = psi
            worst = max(worst, c)
            if twist_arm is not None:
                E_, W_ = _elbow(row["S"], Tw, row["E"], row["L1"], row["L2"], math.radians(psi), soft)
                twist = max(twist, abs(_hand_twist(twist_arm, s, row, E_, W_, Rt)))
            if heads is None and bodies is None:
                continue
            E, Wc = _elbow(row["S"], Tw, row["E"], row["L1"], row["L2"], math.radians(psi), soft)
            if heads is not None:   # the elbow end of the upper arm, the forearm and the hand stay off the head
                hc, hr = heads[k]
                need = hr + 0.035 / mpu
                d = min(_seg_point(row["S"].lerp(E, 0.5), E, hc), _seg_point(E, Wc, hc), _seg_point(Wc, tip, hc))
                pen = max(pen, max(0.0, need - d) * mpu / 0.01)
            if bodies is not None and bodies.get(k) is not None:
                pts = np.array([core, core + along * (0.45 * h.hand_len), Wc, (E + Wc) * 0.5, E * 0.75 + Wc * 0.25])
                sunk = max(sunk, float(_depths(bodies[k], pts, reach, -1e9).max(initial=0.0)) * mpu / 0.01)
        if lim:   # a narrower range for this use (ruling H2) is held harder than the wrist's own
            worst *= PLANT_LIM_WEIGHT
        sc = (worst + 100.0 * ((pc - p_src).length * mpu / near_m) ** 2 + 100.0 * pen ** 2 + 300.0 * sunk ** 2
              + 400.0 * low ** 2 + 300.0 * hcol ** 2)
        if twist_arm is not None:
            sc += 0.2 * max(0.0, twist - 30.0) ** 2 + 1.0e5 * max(0.0, twist - PLANT_TWIST_MAX) ** 2
        if reach_cap is not None:
            sc += 1.0e7 * max(0.0, over - reach_cap) ** 2
        scored.append((sc, pc, a, worst, over, pc_h, Rt, Tw, swiv))
        if best is None or sc < best[0]:
            best = (sc, pc, a, worst, over)
    if (head_trees or other_trees) and hand_pts is not None and len(hand_pts):
        # the planted hand's skin and its forearm (points on its line, with the forearm's thickness as room)
        # against the head at each frame, for the best few candidates
        room = PLANT_HEAD_ROOM_M / mpu
        arm_r = 0.8 * thick
        rel = np.asarray(hand_pts) - np.array(h.palm_centre)
        best = None
        h_room = hand_room / mpu if hand_room is not None else room
        h_par = hand_room is None
        h_w = 300.0 if hand_room is None else 1000.0
        for sc, pc, a, worst, over, pc_h, Rt, Tw, swiv in sorted(scored, key=lambda r: r[0])[:PLANT_HEAD_BEST]:
            X = np.array(pc_h) + rel @ np.array(Rt @ h.B.to_3x3().inverted()).T
            deep = deep_h = 0.0
            for k in ks:
                tree = head_trees.get(k)
                if tree is None:
                    continue
                row = rows[s][k]
                psi = swiv.get(k)
                if psi is None:
                    psi, _ = _best_swivel(row["S"], row["E"], Tw, Rt, h, row["L1"], row["L2"], press, soft, step=8.0,
                                          ext=ext, lim=lim)
                E, Wc = _elbow(row["S"], Tw, row["E"], row["L1"], row["L2"], math.radians(psi), soft)
                deep_h = max(deep_h, float(_depths(tree, X, reach, -1e9, pad=h_room, parity=h_par).max(initial=0.0)))
                if arm_skin is not None and k in arm_skin[0]:
                    # the arm's own skin from a third of the way down the upper arm on (the hair counted solid
                    # with hand_room, as for the hand)
                    tw_ = _hand_twist(twist_arm, s, row, E, Wc, Rt) if twist_arm is not None else 0.0
                    A_ = _arm_skin_at(arm_skin[0][k], row, E, Wc, Rt, tw_)[arm_skin[1]][::2]
                    deep = max(deep, float(_depths(tree, A_, reach, -1e9, pad=room,
                                                   parity=h_par or not PLANT_ARM_HAIR_SOLID).max(initial=0.0)))
                    continue
                fore = np.array([Wc.lerp(E, t) for t in (0.15, 0.4, 0.65, 0.9)])
                upper = np.array([E.lerp(row["S"], t) for t in (0.15, 0.35, 0.55)])
                deep = max(deep, float(_depths(tree, fore, reach, -1e9, pad=arm_r, parity=True).max(initial=0.0)),
                           float(_depths(tree, upper, reach, -1e9, pad=1.3 * arm_r, parity=True).max(initial=0.0)))
            deep_o = 0.0
            for k, tree in (other_trees or {}).items():
                if tree is not None:
                    deep_o = max(deep_o, float(_depths(tree, X, reach, -1e9, pad=PLANT_OTHER_ROOM_M / mpu,
                                                       ray=HAND_BODY_RAY_M / mpu).max(initial=0.0)))
            sc2 = (sc + h_w * (deep * mpu / 0.01) ** 2 + h_w * (deep_h * mpu / 0.01) ** 2
                   + PLANT_OTHER_W * (deep_o * mpu / 0.01) ** 2)
            if best is None or sc2 < best[0]:
                best = (sc2, pc, a, worst, over)
    res = (best[1], best[2], math.sqrt(best[3] / (PLANT_LIM_WEIGHT if lim else 1.0)), best[4])
    return res + (best[0],) if score else res


PLANT_LIM_WEIGHT = 30.0      # _plant_search: a wrist beyond a range narrowed for its use (lim) costs this many times
                             # as much as one beyond its own range (ruling H2: the fall's palm-up left hand lay
                             # 40 deg toward the little finger, past the 25 deg the ruling allows, the search
                             # trading it for a spot nearer the clip's)
PLANT_ARM_HAIR_SOLID = True   # _plant_search with hand_room: the arm's skin is tested against the head with the hair
                              # counted solid, as the hand's is (ruling H2)


def _seg_point(p, q, c):
    d = q - p
    t = _clamp((c - p).dot(d) / max(d.dot(d), 1e-12), 0.0, 1.0)
    return (p + d * t - c).length


def _yawed(a, normal, degs):
    """The long axis a (square to normal) turned about normal by each of degs."""
    return [Matrix.Rotation(math.radians(g), 3, normal) @ a for g in degs]


def _contact_runs(flags, min_len=4):
    runs, k0 = [], None
    for k, f in enumerate(flags + [False]):
        if f and k0 is None:
            k0 = k
        elif not f and k0 is not None:
            if k - k0 >= min_len:
                runs.append((k0, k - 1))
            k0 = None
    return runs


LEDGE_FACE_M = 0.005     # metres the body keeps behind the ledge's face while it is below the top
LEDGE_PALM_M = (0.035, 0.08)   # metres past the lip a planted palm's centre sits (the nearest that works)
LEDGE_FOOT_M = 0.02      # metres past the lip the heel of a foot standing on the top keeps
LEDGE_DEEP_M = 0.04      # a foot whose lowest point is this far under the top is on the face side: it keeps
                         # behind the face (nearer the top, a foot over the ledge is lifted onto it instead)
LEDGE_LIFT_M = 0.01      # metres a foot passing over the lip clears the top by
LEDGE_REACH_M = 0.35     # a hand more than this under the top has not reached for it yet: the run-up
LEDGE_TRAVEL_S = 0.1     # seconds over which the travel's bends are rounded off
LEDGE_TRAVEL_DECEL_MS2 = 2.7   # the most the travel's forward speed falls by, m/s per second (0.3 cm per frame per
                               # frame at 30 fps): where the hips come up against what keeps them back they slow down
LEDGE_EASE_S = 0.2       # seconds over which the legs' corrections ease in and out
LEDGE_NEAR_M = (0.06, 0.03)   # a foot whose lowest point is within this much under / over the top stands on it
LEDGE_STAND_V = 0.5      # metres per second: a foot near the top moving slower than this stands on it
LEDGE_ARC_M = 0.01       # metres a hand easing on or off past the lip passes over the top by
LEDGE_HAND_M = (0.07, 0.03)   # how far a hand's skin reaches in front of and below its palm centre
LEDGE_ARRIVE_M = 0.045   # a palm this near the top's height has arrived: from then it reaches over the lip
LEDGE_LEG_ROOM_M = (0.15, 0.25)   # how far past the face the travel may carry a knee or shin, and a foot under
                                  # the top: the legs' IK takes them back (the foot drawn back and lowered on the
                                  # face, the knee swung out)
LEDGE_THIGH_T = 0.5      # the share of the thigh (hip to knee) next to the hip that the legs' IK hardly moves: its
                         # skin keeps behind the face like the body's, with no room
LEDGE_DROP_M = 0.3       # the most a foot on the face is lowered to keep its knee off the face
LEDGE_INWARD_M = (0.0, 0.04, 0.08, 0.12, 0.16)   # metres nearer the body than the clip's own a palm on the top
                                                 # may be planted (as far as under the shoulder)
LEDGE_KNEE_DEG = 60.0    # the most a knee swings out about the hip-to-ankle line to keep off the face
LEDGE_LAND_F = 4         # frames over which a foot settles onto its stand at the end of its swing (and leaves
                         # it at the start of the next): it comes to rest on the top with no last-frame drop
LEDGE_LAND_FIRST_F = 6   # the same for a foot's first stand, which it comes onto from the clip's own swing
LEDGE_LAND_M = 0.02      # a foot coming over the lip lands as soon as its sole reaches this far past the lip at
                         # the top's height (it does not hover over the top until the clip slows it down)
LEDGE_SUPPORT_UP_M = 0.08   # while neither foot stands on the top, a slow foot over it this near the top (its
                            # lowest point) is the stance foot and stands on it: one foot is always down
LEDGE_SUPPORT_M = 0.005  # metres: a hand or foot this near the top, the face or the ground holds the body up
LEDGE_PRESS_REACH = 0.985   # share of its length a planted arm presses out to at most while it holds the body up
                            # until a foot stands on the top (the hips' rise is held back to what it reaches)
LEDGE_HOLD_DROP_M = 0.12    # the most the hips' rise is held back so a planted hand can stay down
LEDGE_OVER_REACH = 0.9   # share of its length an arm reaching over the lip is stretched to at most (its elbow
                         # stays bent about 50 degrees): the hand waits behind the lip until the body comes up
LEDGE_OVER_MIN_F = 6     # frames a hand takes at least from its arrival at the top's height to its plant
LEDGE_LAND_REACH = 0.93  # share of its length an arm reaching over the lip is stretched to at most when its hand
                         # lands on the top (its elbow still bent about 45 degrees)
LEDGE_OVER_IN_F = 4      # frames over which a hand reaching over the lip carries on with the clip's own motion
                         # at its arrival as it turns onto the curve (no stop and start)
LEDGE_LEG_REACH = 0.98   # share of its length a leg is asked to reach at most off a stand (_mantle)
LEDGE_LEG_SOFT = 0.9     # share of its length from which a leg's reach off a stand eases toward LEDGE_LEG_REACH
                         # (a soft limit: the knee keeps bending smoothly, never frozen straight then snapping)
LEDGE_TURN_F = 16        # frames over which a foot coming onto its first stand turns to lie flat on the top
LEDGE_LAND_GAP_M = 0.08  # a foot lands early (LEDGE_LAND_M) only once the clip's own ankle is this near the
                         # place it will stand on: it is not pulled forward far ahead of the clip to stand
LEDGE_HOLD_EASE_S = 0.34 # seconds over which the hips' held-back rise (_support_drop) eases in and out
LEDGE_RELEASE_F = 6      # frames over which a palm planted on the ledge lets go: its hold eases from 1 to 0 over
                         # the last frames of the stretch it is held for, from the pose it has reached, instead of
                         # holding on until the arm can no longer reach and snapping off (ruling H1; Skywright's
                         # right palm rolled up 13 deg onto its fingers at f65 and let go in one frame)


def _leg_names(side):
    return f"{side}_Thigh", f"{side}_Calf", f"{side}_Foot"


def _write_loc_keys(cb, bone, times, locs):
    path = f'pose.bones["{bone}"].location'
    lin = bpy.types.Keyframe.bl_rna.properties["interpolation"].enum_items["LINEAR"].value
    for i in range(3):
        fc = cb.fcurves.find(path, index=i)
        if fc is None:
            fc = cb.fcurves.new(path, index=i)
            try:
                fc.group = cb.groups.get(bone) or cb.groups.new(bone)
            except Exception:
                pass
        fc.keyframe_points.clear()
        fc.keyframe_points.add(len(times))
        co = []
        for t, v in zip(times, locs):
            co += [t, v[i]]
        fc.keyframe_points.foreach_set("co", co)
        fc.keyframe_points.foreach_set("interpolation", [lin] * len(times))
        fc.update()


def _leg_capsules(arm, rig, side, bins=10):
    """Like _arm_capsules for a leg: per tenth of the thigh (hip to knee) and of the shin (knee to ankle), the
    farthest the skin stands off the bone's line in the rest pose. Cached."""
    key = f"leg_caps_{side}"
    if key in rig.cache:
        return rig.cache[key]
    B = arm.data.bones
    H0, K0, A0 = (B[n].head_local for n in _leg_names(side))
    up = {f"{side}_Thigh", f"{side}_ThighTwist01", f"{side}_ThighTwist02"}
    lo = {f"{side}_Calf", f"{side}_CalfTwist01", f"{side}_CalfTwist02", f"{side}_KneeShareBone"}
    prof = dict(upper=[0.0] * bins, fore=[0.0] * bins)
    inv = arm.matrix_world.inverted()
    for o in _skinned_meshes(arm):
        M = inv @ o.matrix_world
        names = {g.index: g.name for g in o.vertex_groups}
        for v in o.data.vertices:
            wu = wl = 0.0
            for g in v.groups:
                nm = names.get(g.group)
                if nm in up:
                    wu += g.weight
                elif nm in lo:
                    wl += g.weight
            if max(wu, wl) < 0.5:
                continue
            part, a, b = ("upper", H0, K0) if wu >= wl else ("fore", K0, A0)
            d = b - a
            pnt = M @ v.co
            t = (pnt - a).dot(d) / max(d.length_squared, 1e-12)
            if t < -0.05 or t > 1.05:
                continue
            i = min(bins - 1, int(_clamp(t, 0.0, 1.0) * bins))
            prof[part][i] = max(prof[part][i], (pnt - (a + d * _clamp(t, 0.0, 1.0))).length)
    rig.cache[key] = prof
    return prof


def _caps_front(caps, A, B, C, top, t0=0.0):
    """The farthest forward (x) the skin capsules of a limb (A-B upper part, B-C lower part) reach below the
    height `top` (each a row of spheres), or -inf; the upper part from the share t0 of it on."""
    best = -math.inf
    for part, a, b in (("upper", A, B), ("fore", B, C)):
        rs = caps[part]
        nb = len(rs)
        for i, r in enumerate(rs):
            if r <= 0.0 or (part == "upper" and (i + 1.0) / nb <= t0 + 1e-9):
                continue
            for t in (max((i + 0.0) / nb, t0 if part == "upper" else 0.0), (i + 1.0) / nb):
                p = a + (b - a) * t
                h = p.z - top
                if h < r:   # the part of the sphere below the top: all of it from its centre down, a chord above
                    best = max(best, p.x + (r if h <= 0.0 else math.sqrt(r * r - h * h)))
    return best


def _skin_groups(arm, rig):
    """Masks over the skin model's welded vertices by their strongest bone: hands (with fingers), forearms
    (with the elbow share bone), upper arms, thighs next to the hip (the LEDGE_THIGH_T share of the thigh nearest it, by
    the rest pose), the rest of the legs, feet and the rest of the body. Cached."""
    if "skin_groups" in rig.cache:
        return rig.cache["skin_groups"]
    sm = _skin_model(arm, rig)
    idx = np.nonzero(sm.is_rep & ~sm.static)[0]
    dom = np.array([sm.names[i] for i in sm.I[idx, np.argmax(sm.W[idx], axis=1)]])
    g = dict(idx=idx)
    used = np.zeros(len(idx), dtype=bool)
    for s in SIDES:
        fingers = [n for d in DIGITS for n in rig.hands[s].digits[d].bones]
        for key, names in (("hand", [f"{s}_Hand"] + fingers),
                           ("fore", [f"{s}_Forearm", f"{s}_ForearmTwist01", f"{s}_ForearmTwist02",
                                     f"{s}_ElbowShareBone"]),
                           ("upper", [f"{s}_Upperarm", f"{s}_UpperarmTwist01", f"{s}_UpperarmTwist02"]),
                           ("leg", [f"{s}_Thigh", f"{s}_ThighTwist01", f"{s}_ThighTwist02", f"{s}_Calf",
                                    f"{s}_CalfTwist01", f"{s}_CalfTwist02", f"{s}_KneeShareBone"]),
                           ("foot", [f"{s}_Foot", f"{s}_ToeBase"])):
            m = np.isin(dom, names)
            g[key + s] = m
            used |= m
        H0, K0 = (np.array(arm.data.bones[nm].head_local) for nm in _leg_names(s)[:2])
        d = K0 - H0
        t = ((sm.P[idx] - H0) @ d) / max(float(d @ d), 1e-12)
        th = g["leg" + s] & np.isin(dom, [f"{s}_Thigh", f"{s}_ThighTwist01", f"{s}_ThighTwist02"]) & (t < LEDGE_THIGH_T)
        g["thigh" + s] = th
        g["leg" + s] = g["leg" + s] & ~th
    g["body"] = ~used
    rig.cache["skin_groups"] = g
    return g


def _ledge_frames(arm, rig, act, T, top):
    """Per frame T: the skin measures a mantle needs (armature units): the farthest forward point below the
    top of the body (head, torso, upper arms), of each thigh next to the hip, the rest of each leg, each foot,
    forearm and hand; each foot's lowest point and the back and front of its sole (the skin within 2 cm of
    that lowest point)."""
    sm = _skin_model(arm, rig)
    g = _skin_groups(arm, rig)
    idx = g["idx"]
    lo2 = 0.02 / rig.m_per_unit
    eps = 0.002 / rig.m_per_unit
    out = []
    with _Sampler(arm, act) as S:
        for t in T:
            S.at(t)
            P = _skin_pos(sm, _skin_mats(arm, sm), idx)
            below = P[:, 2] < top - eps
            row = {}
            for key in ["body"] + [k + s for k in ("hand", "fore", "upper", "thigh", "leg", "foot") for s in SIDES]:
                m = g[key]
                mb = m & below
                row[key] = float(P[mb, 0].max()) if mb.any() else -math.inf
            for s in SIDES:
                F = P[g["foot" + s]]
                z0 = float(F[:, 2].min())
                sole = F[F[:, 2] < z0 + lo2]
                row["fz" + s] = z0
                row["fb" + s] = float(sole[:, 0].min())
                row["ff" + s] = float(sole[:, 0].max())
                row["fx" + s] = float(F[:, 0].max())
            out.append(row)
    return out


def _open_min(vals, w):
    """A smooth curve never above vals (a min filter, then a mean filter of the same width)."""
    n = len(vals)
    m = [min(vals[max(0, i - w):i + w + 1]) for i in range(n)]
    return [sum(m[max(0, i - w):i + w + 1]) / len(m[max(0, i - w):i + w + 1]) for i in range(n)]


def _foot_rest(arm, rig):
    """Per side, the foot's rest shape, for standing it flat on the ledge: the ankle's height over the sole and
    the sole's points (the skin within 2 cm of its lowest point) against the ankle, in armature units, and
    the level forward direction (ankle to toe). Cached."""
    if "foot_rest" in rig.cache:
        return rig.cache["foot_rest"]
    sm = _skin_model(arm, rig)
    g = _skin_groups(arm, rig)
    B = arm.data.bones
    out = {}
    for s in SIDES:
        P = sm.P[g["idx"][g["foot" + s]]]
        A = np.array(B[f"{s}_Foot"].head_local)
        z0 = float(P[:, 2].min())
        sole = P[P[:, 2] < z0 + 0.02 / rig.m_per_unit] - A
        f = B[f"{s}_ToeBase"].head_local - B[f"{s}_Foot"].head_local
        out[s] = dict(h=float(A[2] - z0), sole=sole, fwd=Vector((f.x, f.y, 0.0)).normalized(),
                      R=B[f"{s}_Foot"].matrix_local.to_3x3())
    rig.cache["foot_rest"] = out
    return out


def _yaw_between(a, b):
    """Radians about +Z that turn the level direction a onto the level direction b."""
    return math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y)


def _mantle(arm, rig, act, times, beh):
    """Give an in-place climb onto a ledge (Tripo's: the body rises 1.36 m and never moves forward, the feet
    slide back as they push) the forward travel a real mantle has, and give the ledge a face.

    The lip: beh['lip'] metres in front of the clip's start, or the nearest place in front of everything the
    run-up (until a hand comes within LEDGE_REACH_M of the top) has below the top, plus LEDGE_FACE_M (Tripo's
    run-up steps up to the wall: the left toe touches its foot, the right foot then goes up onto its face).
    1. The travel (the hip's location keys, armature +X, never back): while the body climbs, the most that
       keeps everything below the top behind the face: the body, the thighs next to the hip (LEDGE_THIGH_T),
       each arm until its palm arrives at the top's height (from then _ledge_contact solves it onto the top,
       its skin kept off the face), and with LEDGE_LEG_ROOM_M of room the rest of the legs and the feet more
       than LEDGE_DEEP_M under the top (their IK takes that back); this plants the right foot on the face as
       it pushes. Once the body is up, the hips go on as the feet standing on the top push back (they don't
       slide), stretched just enough that every foot ends over the top LEDGE_FOOT_M past the lip (the clip's
       last pose is its first: in mid-stride).
    2. The legs (IK): a foot standing on the top is planted there flat, its heel past the lip, while it stands
       (no sliding, no sinking into it); a foot under the top keeps behind the face; a foot passing over the
       lip clears the top by LEDGE_LIFT_M; a knee the travel carried into the face is taken back (the foot on
       the face drawn back and lowered as little as it takes, the knee swung out about the hip-to-ankle line,
       all frames at once), measured on the leg's skin capsules below the knee's half of the thigh.
    Stores (lip, top) in rig.cache['ledge_<action>'] for _ledge_contact and ledge_check. Returns (note,
    travel per frame)."""
    T = _whole_frames(times)
    n = len(T)
    mpu = rig.m_per_unit
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    cb_ref = _ensure_channelbag(arm, act)
    leg_ref = {nm: _read_quats(cb_ref, nm, T) for s_ in SIDES for nm in _leg_names(s_) + (f"{s_}_ToeBase",)}
    top = rig.ground_z + beh.get("ledge", 1.335) / mpu
    face_m = LEDGE_FACE_M / mpu
    deep = LEDGE_DEEP_M / mpu
    near_lo, near_hi = LEDGE_NEAR_M[0] / mpu, LEDGE_NEAR_M[1] / mpu
    rows = _ledge_frames(arm, rig, act, T, top)
    arms = _measure_arms(arm, rig, act, T)
    kr = next((k for k in range(n) if max(arms[s][k]["pc"].z for s in SIDES) > top - LEDGE_REACH_M / mpu), n)
    if kr >= n - 2:
        return "no reach for the ledge found", None
    keys = ["body"] + [k + s for k in ("hand", "fore", "upper", "thigh", "leg", "foot") for s in SIDES]
    if beh.get("lip") is not None:
        lip = beh["lip"] / mpu
    else:
        lip = max(max(rows[k][key] for key in keys) for k in range(kr)) + face_m
    face = lip - face_m
    INF = math.inf

    def ankles():
        A = {s: [] for s in SIDES}
        R = {s: [] for s in SIDES}
        F = {s: [] for s in SIDES}
        with _Sampler(arm, act) as S:
            for t in T:
                S.at(t)
                pbs = arm.pose.bones
                for s in SIDES:
                    pf = pbs[f"{s}_Foot"]
                    A[s].append(pf.head.copy())
                    R[s].append(pf.matrix.to_3x3())
                    d = pbs[f"{s}_ToeBase"].head - pf.head
                    F[s].append(Vector((d.x, d.y, 0.0)).normalized())
        return A, R, F

    A0, _R0, _F0 = ankles()
    knee_room, foot_room = LEDGE_LEG_ROOM_M[0] / mpu, LEDGE_LEG_ROOM_M[1] / mpu
    ws = max(1, int(round(LEDGE_TRAVEL_S * fps)))

    def arrivals(arms):
        # when each palm arrives at the top's height (from then _ledge_contact takes the hand over the lip)
        return {s: next((k for k in range(kr, n) if arms[s][k]["pc"].z > top - LEDGE_ARRIVE_M / mpu
                         and arms[s][k]["n"].z < -0.6), n) for s in SIDES}

    def travel(rows, arrive):
        # 1. the travel. While climbing: the most that keeps what is below the top behind the face (the hands
        # and forearms until they arrive, the legs with the room their IK takes back), at every later frame too
        # (it never goes back)
        ub = []
        for k in range(n):
            r = rows[k]
            lim = [face - r["body"]] + [face - r["thigh" + s] for s in SIDES]
            # (an arm whose hand has arrived is solved onto the top later, its skin kept off the face)
            lim += [face - r[p + s] for p in ("upper", "fore", "hand") for s in SIDES if k < arrive[s]]
            lim += [face - r["leg" + s] + knee_room for s in SIDES]
            lim += [face - r["foot" + s] + foot_room for s in SIDES if r["fz" + s] < top - deep]
            ub.append(min(lim))
        kb = max([k for k in range(kr, n) if ub[k] < INF] or [kr])
        raw = [0.0] * n
        run = INF
        for k in range(kb, kr - 1, -1):
            run = min(run, ub[k])
            raw[k] = max(0.0, run)
        for k in range(kb + 1, n):
            raw[k] = raw[kb]
        x_off = _open_min(raw, ws)
        x_off = [0.0 if k < kr else max(0.0, x) for k, x in enumerate(x_off)]
        for k in range(1, n):
            x_off[k] = max(x_off[k], x_off[k - 1]) if k >= kr else 0.0
        # once up: the feet standing on the top (near its height) push back, the hips go on by as much; where no
        # foot stands (mid-stride) at the last pace
        on_top = {s: [-near_lo <= rows[k]["fz" + s] - top <= near_hi for k in range(n)] for s in SIDES}
        inc = [0.0] * n
        pace = 0.0
        for k in range(kb + 1, n):
            st = [s for s in SIDES if on_top[s][k] and on_top[s][k - 1]]
            if st:
                pace = max(0.0, -sum(A0[s][k].x - A0[s][k - 1].x for s in st) / len(st))
            inc[k] = pace
        tail = range(max(kb + 1, n - max(3, n // 12)), n)
        x_end = max([lip + LEDGE_FOOT_M / mpu - min(rows[k]["fb" + s] for s in SIDES) for k in tail] or [0.0])
        need = x_end - x_off[kb]
        got = sum(inc)
        if need > got:
            if got > 1e-6:
                inc = [v * need / got for v in inc]
            else:
                m = max(1, n - 1 - kb)
                inc = [need / m if k > kb else 0.0 for k in range(n)]
        for k in range(kb + 1, n):
            x_off[k] = x_off[k - 1] + inc[k]
        if kb < n - 2:   # round off the pace's steps (it never goes back)
            x_off = x_off[:kb + 1] + [sum(x_off[max(kb, j - ws):j + ws + 1]) / len(x_off[max(kb, j - ws):j + ws + 1])
                                      for j in range(kb + 1, n)]
            for k in range(kb + 1, n):
                x_off[k] = max(x_off[k], x_off[k - 1])
        # the travel never stops dead: where its speed falls (the hips coming up against what still keeps them
        # back, as the rounding's ramp onto the next bound ends), it falls by at most LEDGE_TRAVEL_DECEL_MS2;
        # the curve is only lowered, so nothing comes nearer the face
        dec = LEDGE_TRAVEL_DECEL_MS2 / (fps * fps) / mpu
        for _it in range(1000):
            moved = False
            for k in range(max(1, kr), n - 1):
                cap = 0.5 * (x_off[k - 1] + x_off[k + 1]) + 0.5 * dec
                if x_off[k] > cap + 1e-9:
                    x_off[k] = cap
                    moved = True
            for k in range(n - 2, kr - 1, -1):
                x_off[k] = min(x_off[k], x_off[k + 1])
            if not moved:
                break
        return x_off, kb

    arrive = arrivals(arms)
    x_off, kb = travel(rows, arrive)
    cb = _ensure_channelbag(arm, act)
    rig.cache[f"ledge_arrive_{act.name}"] = {s: (T[k] if k < n else None) for s, k in arrive.items()}
    rig.cache[f"ledge_kb_{act.name}"] = kb
    # 2. the hip carries it (T holds every key time; only the hip's location keys are rewritten), held back
    # where a planted hand has to stay down until a foot stands on the top (beh['hip_drop'], _support_drop)
    hip = _body_bone(arm).name
    drop = beh.get("hip_drop") or [0.0] * n
    locs = []
    with _Sampler(arm, act) as S:
        for t, dx, dz in zip(T, x_off, drop):
            S.at(t)
            pb = arm.pose.bones[hip]
            Mn = Matrix.Translation((dx, 0.0, -dz)) @ pb.matrix
            locs.append(arm.convert_space(pose_bone=pb, matrix=Mn, from_space="POSE",
                                          to_space="LOCAL").to_translation())
    _write_loc_keys(cb, hip, T, locs)
    # 3. the legs, measured again on the travelled body. Where the hips are held back (_support_drop) the feet
    # go on where they would be without it (the clip's own feet are carried down with the hips): the plan
    # works on the clip's feet raised back by it, and its offsets then take that back in
    rows = _ledge_frames(arm, rig, act, T, top)
    A, Rf, Ff = ankles()
    dz = [float(v) for v in drop]
    if any(dz):
        for k in range(n):
            for s in SIDES:
                rows[k]["fz" + s] += dz[k]
                A[s][k] = A[s][k] + Vector((0.0, 0.0, dz[k]))
    rest = _foot_rest(arm, rig)
    w = max(1, int(round(LEDGE_EASE_S * fps)))
    vmax = LEDGE_STAND_V / mpu / fps
    lift = LEDGE_LIFT_M / mpu
    heel_x = lip + LEDGE_FOOT_M / mpu
    plans, stands = {}, {}
    own_end = set()   # feet whose last stand is the clip's own last pose (a looping clip)
    cyclic = bool(beh.get("cyclic"))
    speed = {s: [(A[s][min(n - 1, k + 1)] - A[s][max(0, k - 1)]).length / max(1, min(n - 1, k + 1) - max(0, k - 1))
                 for k in range(n)] for s in SIDES}
    flags = {}
    for s in SIDES:
        stand = [k >= kr and -near_lo <= rows[k]["fz" + s] - top <= near_hi and rows[k]["ff" + s] > lip + 0.03 / mpu
                 and speed[s][k] < vmax for k in range(n)]
        # a foot coming over the lip lands on the top as soon as its sole is LEDGE_LAND_M past the lip at the
        # top's height (instead of hovering over it until the clip slows it down)
        runs = _contact_runs(stand, 4)
        if runs:
            kk = min(n - 1, runs[0][0] + 2)
            Rz = Matrix.Rotation(_yaw_between(rest[s]["fwd"], Ff[s][kk]), 3, "Z")
            x_st = heel_x - min((Rz @ Vector(q)).x for q in rest[s]["sole"])   # the nearest it can stand
            k = runs[0][0] - 1
            while (k >= kr and rows[k]["ff" + s] > lip + LEDGE_LAND_M / mpu
                   and x_st - A[s][k].x <= LEDGE_LAND_GAP_M / mpu
                   and -near_lo <= rows[k]["fz" + s] - top <= near_hi):
                stand[k] = True
                k -= 1
        flags[s] = stand
    # while neither foot stands on the top, a slow foot over it near enough (the lower one) is the stance foot:
    # it stands on it while the other steps, so the body is never held up by nothing (a walk, not a hop)
    for k in range(kr, n):
        if any(flags[s][k] for s in SIDES):
            continue
        ok = [s for s in SIDES if rows[k]["fb" + s] > lip + LEDGE_FOOT_M / mpu and speed[s][k] < vmax
              and -0.005 / mpu <= rows[k]["fz" + s] - top <= LEDGE_SUPPORT_UP_M / mpu]
        if ok:
            flags[min(ok, key=lambda s_: rows[k]["fz" + s_])][k] = True
    key_fl = f"ledge_flags_{act.name}"
    if beh.get("hip_drop") and rig.cache.get(key_fl):
        # the hips held back for a planted hand (_support_drop): the feet stand when they stood on the first pass
        # (the held-back hips carry the clip's own feet lower, which would put off the landings it worked from)
        flags = {s: list(v) for s, v in rig.cache[key_fl].items()}
    else:
        rig.cache[key_fl] = {s: list(v) for s, v in flags.items()}
    merged_all = {}
    for s in SIDES:
        merged = []
        for a, b in _contact_runs(flags[s], 4):   # runs a frame or two apart are one stand
            if merged and a - merged[-1][1] <= 3:
                merged[-1] = (merged[-1][0], b)
            else:
                merged.append((a, b))
        merged_all[s] = merged
    # no foot comes onto the top or leaves it within LEDGE_EVENT_GAP_F frames of the other doing so (ruling H7)
    merged_all, spaced = _space_stands(merged_all, n, LEDGE_EVENT_GAP_F, tail=w)
    for s in SIDES:
        fr = rest[s]
        merged = merged_all[s]
        # each stand: the foot flat on the top (its rest shape turned to the clip's heading) at one place; a
        # looping clip's last stand, if the clip's own last pose stands on the top, is that pose (the last frame
        # then is the clip's own, which is its first: the loop stays closed)
        plants = []
        for a, b in merged:
            if cyclic and b == n - 1 and abs(rows[n - 1]["fz" + s] - top) <= 0.01 / mpu:
                plants.append((a, b, A[s][n - 1].copy(), Rf[s][n - 1].copy()))
                own_end.add(s)
                continue
            k0 = a + min(2, (b - a) // 2)
            yaw = _yaw_between(fr["fwd"], Ff[s][k0])
            Rz = Matrix.Rotation(yaw, 3, "Z")
            sole = np.array([list(Rz @ Vector(p)) for p in fr["sole"]])
            x = max(A[s][k0].x, heel_x - float(sole[:, 0].min()))
            P = Vector((x, A[s][k0].y, top + fr["h"] + 0.001 / mpu))
            plants.append((a, b, P, Rz @ fr["R"]))
        stands[s] = [(a, b) for a, b, *_ in plants]
        # per frame: the ankle's offset and the foot's turn against the clip's
        off = [Vector() for _ in range(n)]
        turn = [Quaternion() for _ in range(n)]
        for a, b, P, Rp in plants:
            for k in range(a, b + 1):
                off[k] = P - A[s][k]
                turn[k] = (Rp @ Rf[s][k].inverted()).to_quaternion()
        for j, (a, b, P, Rp) in enumerate(plants):
            # into the stand from the last one (or from the clip's own path), out of the last stand
            if j > 0:
                pb = plants[j - 1][1]
                o0, q0 = off[pb], turn[pb]
            else:
                pb = max(kr, a - 2 * w) - 1   # onto the first stand from the clip's own swing: eased longer
                o0, q0 = Vector(), Quaternion()
            for k in range(pb + 1, a):
                u = _smoothstep(0.0, 1.0, (k - pb) / (a - pb))
                off[k] = o0.lerp(off[a], u)
                turn[k] = q0.slerp(turn[a], u)
        if plants and plants[-1][1] < n - 1:
            b = plants[-1][1]
            for k in range(b + 1, min(n, b + 1 + w)):
                u = _smoothstep(0.0, 1.0, (k - b) / (w + 1))
                off[k] = off[b].lerp(Vector(), u)
                turn[k] = turn[b].slerp(Quaternion(), u)
        # each foot settles onto a stand over its swing's last LEDGE_LAND_F frames and leaves it over its next
        # swing's first ones, in place (not as an offset carried along the clip's path): it comes to rest on
        # the top and starts off from rest, with no step in its last or first frame. hold: the stand's share
        hold = [0.0] * n
        for j, (a, b, P, Rp) in enumerate(plants):
            for k in range(a, b + 1):
                hold[k] = 1.0
            prev = plants[j - 1][1] if j > 0 else max(kr, a - 2 * w) - 1
            m = max(1, min(LEDGE_LAND_F if j > 0 else LEDGE_LAND_FIRST_F, (a - prev - 1) // (2 if j > 0 else 1)))
            k_s = max(prev + 1, a - m) - 1
            if j == 0 and k_s >= 1:
                # onto the first stand from the clip's own swing: the foot carries on as it was moving and
                # slows to rest on its spot (a curve from its place and speed to the spot, at rest)
                X0 = A[s][k_s] + off[k_s]
                V0 = X0 - (A[s][k_s - 1] + off[k_s - 1])
                mm = a - k_s
                for k in range(k_s + 1, a):
                    t = (k - k_s) / mm
                    X = X0 * (2 * t ** 3 - 3 * t * t + 1) + V0 * (mm * (t ** 3 - 2 * t * t + t)) + P * (3 * t * t - 2 * t ** 3)
                    off[k] = X - A[s][k]
                    e = _smoothstep(0.0, 1.0, t)
                    turn[k] = turn[k].slerp((Rp @ Rf[s][k].inverted()).to_quaternion(), e)
                    hold[k] = max(hold[k], e)
            else:
                for k in range(max(prev + 1, a - m), a):
                    e = _smoothstep(0.0, 1.0, (k - (a - m - 1)) / (m + 1))
                    off[k] = off[k].lerp(P - A[s][k], e)
                    turn[k] = turn[k].slerp((Rp @ Rf[s][k].inverted()).to_quaternion(), e)
                    hold[k] = max(hold[k], e)
            if j == 0:   # onto the first stand from the clip's own swing: the foot turns flat over LEDGE_TURN_F
                mt = LEDGE_TURN_F
                for k in range(max(kr, a - mt), a):
                    e = _smoothstep(0.0, 1.0, (k - (a - mt - 1)) / (mt + 1))
                    turn[k] = Quaternion().slerp((Rp @ Rf[s][k].inverted()).to_quaternion(), e)
            last = j + 1 == len(plants)
            nxt = n if last else plants[j + 1][0]
            m = max(1, min(w if last else LEDGE_LAND_F, (nxt - b - 1) // (1 if last else 2)))
            for k in range(b + 1, min(nxt, b + 1 + m)):
                e = _smoothstep(0.0, 1.0, (k - b) / (m + 1))
                off[k] = (P - A[s][k]).lerp(off[k], e)
                turn[k] = (Rp @ Rf[s][k].inverted()).to_quaternion().slerp(turn[k], e)
                hold[k] = max(hold[k], 1.0 - e)
        # under the top: behind the face; passing over the lip: over the top (faded out where the foot settles
        # onto a stand: there it comes down onto the top from over it)
        in_stand = [h_ >= 1.0 for h_ in hold]
        back, up = [0.0] * n, [0.0] * n
        for k in range(kr, n):
            if in_stand[k]:
                continue
            r = rows[k]
            z0 = r["fz" + s] + off[k].z
            if z0 < top - deep:
                if r["foot" + s] > -INF:
                    back[k] = max(0.0, r["foot" + s] + off[k].x - face)
            elif r["fx" + s] + off[k].x > face and z0 < top + lift:
                up[k] = top + lift - z0
        fk = [float(k) for k in range(n)]
        back = _ease_sizes(fk, back, w, 0.0) if max(back) > 0 else back
        up = _ease_sizes(fk, up, w, 0.0) if max(up) > 0 else up
        corr = [Vector((-back[k], 0.0, up[k])) * (1.0 - hold[k]) for k in range(n)]
        plans[s] = [off, turn, in_stand, plants, hold, corr]
    if any(dz):   # back to the clip's own feet (carried down with the held-back hips)
        for k in range(n):
            for s in SIDES:
                rows[k]["fz" + s] -= dz[k]
                A[s][k] = A[s][k] - Vector((0.0, 0.0, dz[k]))
                plans[s][0][k] = plans[s][0][k] + Vector((0.0, 0.0, dz[k]))
    caps = {s: _leg_capsules(arm, rig, s) for s in SIDES}
    lens = {}
    B = arm.data.bones
    for s in SIDES:
        a, b, c = (B[nm].head_local for nm in _leg_names(s))
        lens[s] = ((b - a).length, (c - b).length)
    legs = {}
    with _Sampler(arm, act) as S:
        for k, t in enumerate(T):
            S.at(t)
            pbs = arm.pose.bones
            for s in SIDES:
                th, ca, fo = (pbs[nm] for nm in _leg_names(s))
                legs.setdefault(s, []).append((th.head.copy(), ca.head.copy(), fo.head.copy()))
    # a foot on the face whose knee the travel carried into it: lowered on the face (the leg straighter) and
    # drawn back as little as it takes, with the knee swung out, eased; never down into the ledge where the
    # foot is over it
    knee_sw = (0.0, 15.0, -15.0, 30.0, -30.0, 45.0, -45.0, 60.0, -60.0)
    moves = sorted(((b, d) for b in (0.0, 0.03, 0.06, 0.1, 0.15) for d in [0.02 * i for i in range(int(LEDGE_DROP_M / 0.02) + 1)]),
                   key=lambda m: m[0] ** 2 + m[1] ** 2)
    knee_k = {s: set() for s in SIDES}   # frames whose knee the clip's own swing carries into the face
    for s in SIDES:
        off, turn, in_stand = plans[s][:3]
        drop, pull = [0.0] * n, [0.0] * n
        for k in range(kr, n):
            if in_stand[k] or rows[k]["fz" + s] + off[k].z + plans[s][5][k].z > top - deep:
                continue
            H, K0, A_ = legs[s][k]
            At = A_ + off[k] + plans[s][5][k]
            if _caps_front(caps[s], H, *_elbow(H, At, K0, lens[s][0], lens[s][1], 0.0, soft=False), top,
                           LEDGE_THIGH_T) > face:
                knee_k[s].add(k)
            best = None
            for b, d in moves:
                At2 = At - Vector((b / mpu, 0.0, d / mpu))
                fr = min(_caps_front(caps[s], H, *_elbow(H, At2, K0, lens[s][0], lens[s][1], math.radians(sw),
                                                         soft=False), top, LEDGE_THIGH_T) for sw in knee_sw)
                if fr <= face:
                    best = (b, d)
                    break
                # none clears it: the move that leaves the least past the face, the smaller the better
                sc = (fr - face) * mpu / 0.01 + (b * b + d * d) / 0.01
                if best is None or sc < best[2]:
                    best = (b, d, sc)
            pull[k], drop[k] = best[0] / mpu, best[1] / mpu
        fk = [float(k) for k in range(n)]
        if max(drop) > 0:
            drop = _ease_sizes(fk, drop, w, 0.0)
        if max(pull) > 0:
            pull = _ease_sizes(fk, pull, w, 0.0)
        hold, corr = plans[s][4], plans[s][5]
        for k in range(n):
            if in_stand[k]:
                continue
            d = drop[k]
            if rows[k]["fx" + s] + off[k].x + corr[k].x - pull[k] > face - 0.01 / mpu:
                d = min(d, max(0.0, rows[k]["fz" + s] + off[k].z + corr[k].z - (top + lift)))
            if d > 0 or pull[k] > 0:
                corr[k] = corr[k] - Vector((pull[k], 0.0, d)) * (1.0 - hold[k])
    # the corrections join the offsets; a looping clip's last frames ease any that is left at its end back to
    # none (its first frame has none: the loop stays closed); and no leg is asked to reach further than
    # LEDGE_LEG_REACH of its length (a foot held behind the face that the straight leg can't reach is raised
    # instead: the knee keeps a bend and comes up smoothly, with no frozen straight leg that snaps bent)
    for s in SIDES:
        off, turn, in_stand, plants, hold, corr = plans[s]
        if cyclic and corr[n - 1].length > 1e-9:
            c_end = corr[n - 1].copy()
            for k in range(max(kr, n - 1 - w), n):
                corr[k] = corr[k] - c_end * _smoothstep(0.0, 1.0, (k - (n - 1 - w)) / w)
        L = lens[s][0] + lens[s][1]
        r_s, rmax = LEDGE_LEG_SOFT * L, LEDGE_LEG_REACH * L
        for k in range(n):
            off[k] = off[k] + corr[k]
            if in_stand[k] or k < kr:
                continue
            H, K0, A_ = legs[s][k]
            At = A_ + off[k]
            v = At - H
            d = v.length
            if d > r_s:
                want = r_s + (rmax - r_s) * (1.0 - math.exp(-(d - r_s) / (rmax - r_s)))
                hz = v.x * v.x + v.y * v.y
                if v.z < 0.0 and hz < want * want:
                    off[k].z += (H.z - math.sqrt(want * want - hz)) - At.z
                else:
                    off[k] = off[k] + v * (want / d - 1.0)
    # the knees: one swing per frame for the whole clip, off the face
    psis = {}
    for s in SIDES:
        off, turn, _st = plans[s][:3]
        act_k = {k for k in range(n) if off[k].length > 1e-6 or abs(turn[k].angle) > 1e-6}
        act_k |= {j for k in knee_k[s] for j in range(max(0, k - w), min(n, k + w + 1))}   # room to swing in and out

        def cost_at(k, psi, s=s, off=off):
            H, K0, A_ = legs[s][k]
            K, Ac = _elbow(H, A_ + off[k], K0, lens[s][0], lens[s][1], math.radians(psi), soft=False)
            fr_x = _caps_front(caps[s], H, K, Ac, top, LEDGE_THIGH_T)
            return (max(0.0, fr_x - face) * mpu / 0.005) ** 2 + 0.0004 * psi * psi

        fixed = {k: 0.0 for k in range(n) if k not in act_k}
        psis[s] = (_swivel_path(cost_at, n, LEDGE_KNEE_DEG, False, fixed=fixed) if act_k else [0.0] * n, act_k)
    moved = {s: 0.0 for s in SIDES}

    def solve(i, s, Mu, Ml, Mh):
        sw, act_k = psis[s]
        if i not in act_k:
            return None
        off, turn, _st = plans[s][:3]
        H, K0, A_ = Mu.translation, Ml.translation, Mh.translation
        K, Ac = _elbow(H, A_ + off[i], K0, lens[s][0], lens[s][1], math.radians(sw[i]), soft=False)
        moved[s] = max(moved[s], (Ac - A_).length * mpu)
        return K, Ac, turn[i].to_matrix() @ Mh.to_3x3()

    _arm_pass(arm, act, T, solve, sides=list(SIDES), names=_leg_names)
    # a standing foot's toes lie flat with it (the clip's toes curl down into the top)
    for s in SIDES:
        nm = f"{s}_ToeBase"
        q0 = _read_quats(cb, nm, T)
        flat = [(a, b) for a, b in stands[s] if not (s in own_end and b == n - 1)]
        if q0 is None or not flat:
            continue
        wt = _ease_weights(n, flat, ease=w)
        _write_quat_keys(cb, nm, T, [q.slerp(Quaternion(), x) for q, x in zip(q0, wt)])
    # the legs between their stands on the top: no bone speeds up or slows down faster than the clip's own allows
    # (ruling H7), from a few frames before the first foot comes onto the top
    k_top = min([st[0][0] for st in stands.values() if st] or [n])
    free = {s: {k for k in range(max(1, k_top - 2 * w), n - 1) if plans[s][4][k] < 1.0} for s in SIDES}
    acc = _leg_accel_limit(arm, act, T, leg_ref, free)
    rig.cache[f"ledge_{act.name}"] = (lip, top)
    rig.cache[f"ledge_stands_{act.name}"] = {s: list(stands[s]) for s in SIDES}
    travel_m = x_off[-1] * mpu
    st = "; ".join(f"{s} foot stands on it " + ", ".join(f"f{T[a]:g}-{T[b]:g}" for a, b in stands[s])
                   for s in SIDES if stands[s])
    if spaced:
        st += " (" + "; ".join(spaced) + ")"
    if acc:
        st += ("; the legs between their stands kept within " + f"{LEG_ACC_RATIO:g}x the clip's own acceleration + "
               f"{LEG_ACC_FLOOR:g} deg/frame^2 (largest excess " + ", ".join(
                   f"{s_} {a:.1f} before, {b:.1f} after" for s_, (a, b) in sorted(acc.items())) + ")")
    return (f"mantle: the ledge's face is {lip * mpu:.3f} m in front of the clip's start and its top"
            f" {beh.get('ledge', 1.335):.3f} m up; the hips travel {travel_m:.2f} m forward from f{T[kr]:g}"
            f" ({x_off[kb] * mpu:.2f} m by f{T[kb]:g}, when the body is up); {st or 'no foot stands on it'};"
            f" feet moved up to " + ", ".join(f"{s} {moved[s] * 100:.1f} cm" for s in SIDES)), x_off


LEDGE_EVENT_GAP_F = 3    # frames: no foot comes onto the ledge top or leaves it within this many frames of the other
                         # foot doing so (2026-11-02, ruling H7: the left foot left the top at f89 as the right came
                         # onto it at f90, and the right left at f97 as the left came down at f98)
LEG_ACC_RATIO = 1.5      # a leg bone between its stands on the top speeds up or slows down at most this many times
LEG_ACC_FLOOR = 3.0      # as fast as the clip's own does at that frame, plus this many deg/frame^2 (ruling H7)
LEG_ACC_ITERS = 400      # rounds of _leg_accel_limit at most


def _space_stands(runs, n, gap, tail=0, shift=4, min_len=4):
    """{side: [(first, last frame)]} stands on the ledge top retimed so that no foot comes onto the top or leaves
    it within `gap` frames of the other foot doing so (both feet carry the body over each change instead of
    passing it from one to the other in a frame), each stand and each swing between two stands of a foot at
    least min_len frames long, and the last foot to leave the top leaving at least `tail` frames before the
    clip's end: of the retimings that move each landing and lift-off by at most `shift` frames, the one that moves
    them least (the sum of the squared moves). Asking also for one foot to stand from `gap` frames before each
    lift-off of the other (a walk) was tried on Skywright's climb: it brought the right foot down early, through the
    lip, so it is not asked; there both feet are off the top for 3 frames at each step instead. Returns (runs,
    notes)."""
    ev = []   # (frame, side, stand index, 0 = comes onto it / 1 = leaves it)
    for s_ in SIDES:
        for i, (a, b) in enumerate(runs.get(s_, [])):
            if a > 0:
                ev.append([a, s_, i, 0])
            if b < n - 1:
                ev.append([b + 1, s_, i, 1])
    ev.sort()


    def ok(x):
        for i in range(len(ev)):
            for j in range(i + 1, len(ev)):
                if ev[i][1] != ev[j][1] and abs(x[i] - x[j]) < gap:
                    return False
        for s_ in SIDES:   # each foot's own events in order, with room between
            seq = sorted((ev[i][2], ev[i][3], x[i]) for i in range(len(ev)) if ev[i][1] == s_)
            for (i1, k1, f1), (i2, k2, f2) in zip(seq, seq[1:]):
                if f2 - f1 < min_len:
                    return False
        last = max((x[i] for i in range(len(ev)) if ev[i][3] == 1), default=None)
        if last is not None and last > n - 1 - tail:
            return False
        return all(0 < xi < n for xi in x)

    base = [e[0] for e in ev]
    if not ev or ok(base) or len(ev) > 6:
        return {s_: list(v) for s_, v in runs.items()}, []
    best = None
    for d in itertools.product(range(-shift, shift + 1), repeat=len(ev)):
        c = sum(v * v for v in d)
        if best is not None and c >= best[0]:
            continue
        x = [b_ + v for b_, v in zip(base, d)]
        if ok(x):
            best = (c, x)
    if best is None:
        return {s_: list(v) for s_, v in runs.items()}, ["no retiming found"]
    out = {s_: [list(r) for r in v] for s_, v in runs.items()}
    notes = []
    for (f0, s_, i, kind), f1 in zip(ev, best[1]):
        if f1 == f0:
            continue
        if kind == 0:
            out[s_][i][0] = f1
            notes.append(f"{s_} foot comes onto it at f{f1} (was f{f0})")
        else:
            out[s_][i][1] = f1 - 1
            notes.append(f"{s_} foot leaves it at f{f1} (was f{f0})")
    return {s_: [tuple(r) for r in v] for s_, v in out.items()}, notes


def _rotvec(q):
    """A quaternion's turn as a vector (degrees, about its axis), the short way round."""
    if q.w < 0.0:
        q = -q
    ang = 2.0 * math.degrees(math.acos(max(-1.0, min(1.0, q.w))))
    sn = math.sqrt(max(0.0, 1.0 - q.w * q.w))
    if sn < 1e-9:
        return Vector((0.0, 0.0, 0.0))
    return Vector((q.x, q.y, q.z)) / sn * ang


def _leg_accel_limit(arm, act, T, ref, free):
    """Each leg bone's rotation keys (thigh, calf, foot and toes) where, on the frames in free ({side: frame
    indices}, those of a foot off the ledge top), its angular acceleration (the change of its local turn from
    one frame to the next) is over LEG_ACC_RATIO x the clip's own there (ref: {bone: quaternions before the
    mantle}) + LEG_ACC_FLOOR deg/frame^2: those frames are drawn halfway to the middle of their neighbours,
    round after round (LEG_ACC_ITERS at most), until none is over. The other frames stay as they are. Returns
    {side: (largest excess before, after)} in deg/frame^2 for the sides that had any."""
    cb = _ensure_channelbag(arm, act)
    n = len(T)
    res = {}

    def accel(Q):
        w = [_rotvec(Q[k + 1] @ Q[k].inverted()) for k in range(n - 1)]
        return [0.0] + [(w[k] - w[k - 1]).length for k in range(1, n - 1)] + [0.0]

    for s in SIDES:
        fr_ = free.get(s) or set()
        if not fr_:
            continue
        worst0 = worst1 = 0.0
        for nm in _leg_names(s) + (f"{s}_ToeBase",):
            Q = _read_quats(cb, nm, T)
            Q0 = ref.get(nm)
            if Q is None or Q0 is None or len(Q0) != n:
                continue
            Q = [q.copy() for q in Q]
            for k in range(1, n):
                if Q[k].dot(Q[k - 1]) < 0.0:
                    Q[k].negate()
            a0 = accel(Q0)
            lim = [LEG_ACC_RATIO * a + LEG_ACC_FLOOR for a in a0]

            def over(Q):
                a = accel(Q)
                return [k for k in fr_ if 0 < k < n - 1 and a[k] > lim[k] + 1e-6], a

            bad, a = over(Q)
            ex0 = max((a[k] - lim[k] for k in bad), default=0.0)
            if not bad:
                continue
            for _ in range(LEG_ACC_ITERS):
                for k in sorted(bad):
                    mid = Q[k - 1].slerp(Q[k + 1], 0.5)
                    if mid.dot(Q[k]) < 0.0:
                        mid.negate()
                    Q[k] = Q[k].slerp(mid, 0.5)
                bad, a = over(Q)
                if not bad:
                    break
            ex1 = max((a[k] - lim[k] for k in bad), default=0.0)
            worst0, worst1 = max(worst0, ex0), max(worst1, ex1)
            _write_quat_keys(cb, nm, T, Q)
        if worst0 > 0.0:
            res[s] = (worst0, worst1)
    return res


def ledge_check(arm, action, rig=None):
    """For a climb that _mantle gave a ledge: per frame, how far (cm) the skin that is below the ledge's top
    reaches past its face, hands excluded (and with them; a foot whose sole is already past the lip stands on
    the top, not in front of the face, so it counts only in the depth), how deep inside the ledge it goes (past
    the face and under the top, the lesser), and where each foot ends: {"body": (worst cm, frame), "hands":
    (worst cm, frame), "depth": {"body": (cm, frame), "hands": (cm, frame)}, "feet_end": {side: (heel past the
    lip cm, lowest point above the top cm)}} or None when the action has no ledge."""
    rig = rig or analyze(arm, verbose=False)
    led = rig.cache.get(f"ledge_{action.name}")
    if not led:
        return None
    lip, top = led
    T = _whole_frames(_key_times(action))
    rows = _ledge_frames(arm, rig, action, T, top)
    cm = rig.m_per_unit * 100
    def front(r):
        parts = [r["body"]] + [r[k + s] for k in ("upper", "fore", "thigh", "leg") for s in SIDES]
        return max(parts + [r["foot" + s] for s in SIDES if r["fb" + s] <= lip])

    body = max(((front(r) - lip) * cm, t) for r, t in zip(rows, T))
    hands = max(((max(r["hand" + s] for s in SIDES) - lip) * cm, t) for r, t in zip(rows, T))
    r = rows[-1]
    feet = {s: ((r["fb" + s] - lip) * cm, (r["fz" + s] - top) * cm) for s in SIDES}
    # how deep inside the ledge any skin goes: past the face and under the top, the lesser of the two
    sm = _skin_model(arm, rig)
    g = _skin_groups(arm, rig)
    hm = g["handL"] | g["handR"]
    depth = dict(body=(0.0, T[0]), hands=(0.0, T[0]))
    with _Sampler(arm, action) as S:
        for t in T:
            S.at(t)
            P = _skin_pos(sm, _skin_mats(arm, sm), g["idx"])
            d = np.minimum(P[:, 0] - lip, top - P[:, 2]) * cm
            for key, m in (("body", ~hm), ("hands", hm)):
                v = float(d[m].max(initial=0.0))
                if v > depth[key][0]:
                    depth[key] = (v, t)
    return dict(body=body, hands=hands, depth=depth, feet_end=feet)


def _support_drop(arm, rig, act, times, beh):
    """After a first mantle and ledge contact: the frames from the first hand plant on where no hand is planted
    and no foot stands on the top, which then end on a foot standing (the body held up by nothing while it
    rises), and for each such run, how far the hips' rise is held back for the hand that let go just before it
    to stay down until the foot stands (its arm pressing out to LEDGE_PRESS_REACH of its length, at most
    LEDGE_HOLD_DROP_M), eased in and out over LEDGE_EASE_S. Returns (per-T drop in armature units, {side: (last
    T index the hand stays down to, its plant point, its turn)}, note), or (None, None, note) when nothing
    floats or no hand can hold it."""
    T = _whole_frames(times)
    n = len(T)
    mpu = rig.m_per_unit
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    plants = rig.cache.get(f"ledge_plants_{act.name}") or {}
    stands = rig.cache.get(f"ledge_stands_{act.name}") or {}
    if not plants:
        return None, None, "no hand planted on the ledge"
    cur = rig.cache.get(f"contact_{act.name}", {})
    idx = {round(t, 4): i for i, t in enumerate(times)}
    pw = {s: [cur[s][idx[round(t, 4)]] if s in cur and round(t, 4) in idx else 0.0 for t in T] for s in SIDES}
    on_foot = [any(a <= k <= b for s in SIDES for a, b in stands.get(s, [])) for k in range(n)]
    on_hand = [any(pw[s][k] > 0.5 for s in SIDES) for k in range(n)]
    k_first = min(p[0] for p in plants.values())
    gaps = [(a, b) for a, b in _contact_runs([k >= k_first and not on_foot[k] and not on_hand[k] for k in range(n)], 1)
            if b < n - 1 and on_foot[b + 1]]
    if not gaps:
        return None, None, "a hand or a foot holds the body up from the first plant on"
    rows = _measure_arms(arm, rig, act, T)
    drop = [0.0] * n
    hold, notes = {}, []
    for g0, g1 in gaps:
        best = None
        for s, (p0, p1, Tw, pc_c, a_c) in plants.items():
            if p1 < g0 - 3:
                continue
            Dm = LEDGE_PRESS_REACH * (rows[s][g0]["L1"] + rows[s][g0]["L2"])
            need = []
            for k in range(min(p1 + 1, g0), g1 + 1):
                d = rows[s][k]["S"] - Tw
                hz = d.x * d.x + d.y * d.y
                if hz >= Dm * Dm:
                    need = None
                    break
                need.append(max(0.0, d.z - math.sqrt(Dm * Dm - hz)))
            if not need or max(need) * mpu > LEDGE_HOLD_DROP_M:
                continue
            if best is None or max(need) < max(best[2]):
                best = (s, min(p1 + 1, g0), need)
        if best is None:
            notes.append(f"f{T[g0]:g}-{T[g1]:g} no hand or foot holds the body up (no hand can stay down)")
            continue
        s, k_a, need = best
        for k, v in zip(range(k_a, g1 + 1), need):
            drop[k] = max(drop[k], v)
        hold[s] = (g1, plants[s][3].copy(), plants[s][4].copy())
        notes.append(f"the hips' rise held back up to {max(need) * mpu * 100:.1f} cm at f{T[k_a]:g}-{T[g1]:g} so the {s}"
                     f" palm stays down until a foot stands on the top (f{T[g1 + 1]:g})")
    if not hold:
        return None, None, "; ".join(notes)
    w = max(1, int(round(LEDGE_HOLD_EASE_S * fps)))
    drop = _ease_sizes([float(k) for k in range(n)], drop, w, 0.0)
    return drop, hold, "; ".join(notes)


LEDGE_SEAT_M = 0.002   # metres above the ledge's edge the seat and the thighs next to the hip rest where the
                       # held-back hips (_support_drop) carry them over its lip (_drop_sink)
LEDGE_SEAT_ITERS = 2   # times the hold-back is lifted and the mantle solved again (_drop_sink)


def _drop_sink(arm, rig, act, T, drop):
    """After the mantle solved with the hips held back (_support_drop): the hips carry the seat and the thighs
    next to the hip over the lip, and where held low (the hold-back easing out after a foot stands) they would
    go into the ledge's edge. Per T: how deep the body and those thighs go into the ledge (past its face and
    under its top, the lesser). Returns (the hold-back lifted by that and LEDGE_SEAT_M on a smooth curve over
    it, the most it was lifted in metres, first and last T index), or None where nothing goes in."""
    led = rig.cache.get(f"ledge_{act.name}")
    if not led:
        return None
    lip, top = led
    mpu = rig.m_per_unit
    sm = _skin_model(arm, rig)
    g = _skin_groups(arm, rig)
    ids = g["idx"][g["body"] | g["thighL"] | g["thighR"]]
    sink = []
    with _Sampler(arm, act) as S:
        for t in T:
            S.at(t)
            P = _skin_pos(sm, _skin_mats(arm, sm), ids)
            sink.append(max(0.0, float(np.minimum(P[:, 0] - lip, top - P[:, 2]).max())))
    ks = [k for k, v in enumerate(sink) if v > 0.0 and drop[k] > 0.0]
    if not ks or max(sink[k] for k in ks) * mpu < 0.001:
        return None
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    w = max(1, int(round(0.5 * LEDGE_HOLD_EASE_S * fps)))
    need = [(v + LEDGE_SEAT_M / mpu) if (v > 0.0 and drop[k] > 0.0) else 0.0 for k, v in enumerate(sink)]
    lift = [-x for x in _open_min([-x for x in need], w)]   # a smooth curve never under what each frame needs
    new = [max(0.0, d - min(d, x)) for d, x in zip(drop, lift)]
    return new, max(d - x for d, x in zip(drop, new)) * mpu, ks[0], ks[-1]


def _ledge_contact(arm, rig, act, times, beh):
    """Climb (a mantle onto a ledge): while a palm faces down near the ledge's top (beh['ledge'] metres up),
    it is planted flat on it at one fixed point, easing off at lift-off; the arms bend and straighten under
    the rising body, and a hand lets go once the body has risen past its reach. The point (along the stretch
    the clip's hand slides over, or LEDGE_PALM_M past the lip that _mantle gave the ledge) and the hand's turn
    on the top are the ones that keep the wrist least beyond its range while the hand is down. With a lip, a
    hand reaches over it from when its palm arrives at the top's height (_mantle keeps it behind the face until
    then): straight up, over the edge and down onto its point (a curve, the hand turning to its plant as it
    goes). Of the places LEDGE_PALM_M past the lip (and up to LEDGE_INWARD_M nearer the body than the clip's
    hand: the body keeps behind the face, so the clip's own place can be out of reach), the one the hand stays
    on longest. While a hand eases on and off, its skin (in the flat shape it presses in) keeps on the top
    wherever it is over it."""
    T = _whole_frames(times)
    rows = _measure_arms(arm, rig, act, T)
    mpu = rig.m_per_unit
    top = rig.ground_z + beh.get("ledge", 1.335) / mpu
    near = 0.15 / mpu
    led = rig.cache.get(f"ledge_{act.name}")   # (lip, top) from _mantle: the palms go past the lip
    arrive = rig.cache.get(f"ledge_arrive_{act.name}", {}) if led else {}
    face = led[0] - LEDGE_FACE_M / mpu if led else None
    tidx = {round(t, 4): i for i, t in enumerate(T)}
    targets, notes = {}, []
    plants = {}
    holds = beh.get("hold_until") or {}
    for s in SIDES:
        hold = holds.get(s)   # (last index the hand stays down to, its point, its turn): _support_drop
        flags = [row["n"].z < -0.6 and abs(row["pc"].z - top) < near for row in rows[s]]
        ka = None
        if led and arrive.get(s) is not None:
            ka = tidx.get(round(arrive[s], 4))
            if ka is not None:
                flags = [f and k >= ka for k, f in enumerate(flags)]
        runs = _contact_runs(flags, 6)
        if not runs:
            continue
        k0, k1 = max(runs, key=lambda r: r[1] - r[0])
        k1_flag = k1
        if hold is not None:
            k1 = max(k1, min(len(T) - 1, hold[0]))
        sel = rows[s][k0:k1_flag + 1]
        y = sum(r["pc"].y for r in sel) / len(sel)
        xs = [r["pc"].x for r in sel]
        a = Vector((sum(r["a"].x for r in sel), sum(r["a"].y for r in sel), 0.0))
        a = a.normalized() if a.length > 1e-6 else Vector((1.0, 0.0, 0.0))
        down = Vector((0.0, 0.0, -1.0))
        x0, x1 = min(xs), max(xs)
        ys = [y]
        if led:
            x0, x1 = led[0] + LEDGE_PALM_M[0] / mpu, led[0] + LEDGE_PALM_M[1] / mpu
            # nearer the body too, as far as under the shoulder: past the lip the arm reaches further forward
            inward = -1.0 if s == "L" else 1.0
            ys = [y + inward * d / mpu for d in LEDGE_INWARD_M]
        nx = max(1, int(round((x1 - x0) * mpu / 0.02)))
        cands = [(Vector((x0 + (x1 - x0) * i / nx, yc, top)), ax)
                 for yc in ys for i in range(nx + 1) for ax in _yawed(a, down, (-30, -20, -10, 0, 10, 20, 30))]
        ks = list(range(k0, k1 + 1, 2))
        p_src = Vector((x0 if led else sum(xs) / len(xs), y, top))
        h = rig.hands[s]

        def held(pc_c, a_c):
            # the hand stays down only while the arm reaches the point with the elbow bent and the wrist within
            # about 4 degrees of its range: it lands once the body has come up to it and lets go as the body
            # rises past it. The longest such stretch (index range into k0..k1), or None
            pc2, a2, n2 = _press_pose(rig, s, a_c, down, pc_c)
            Rt2 = _axes_to_bone(h, a2, n2)
            Tw2 = _wrist_from_palm(h, Rt2, pc2)
            good = []
            for k in range(k0, k1 + 1):
                row = rows[s][k]
                # held up past the clip's own stretch (hold): the arm presses out nearly straight and the wrist
                # bends back further; until the hold ends the hand may roll up onto its fingers to stay in reach
                # (_heel_reach)
                late = hold is not None and k > k1_flag - 2
                lim = (LEDGE_PRESS_REACH if hold is not None else 0.97) * (row["L1"] + row["L2"])
                Tw_k, Rt_k = Tw2, Rt2
                if hold is not None and k <= hold[0] and (Tw2 - row["S"]).length > lim:
                    Tw_k, Rt_k = _heel_reach(h, Tw2, Rt2, row["S"], lim)
                if (Tw_k - row["S"]).length > lim * 1.0001:
                    good.append(False)
                    continue
                _, c = _best_swivel(row["S"], row["E"], Tw_k, Rt_k, h, row["L1"], row["L2"], True, True, step=4.0)
                good.append(c <= (36.0 if late else 16.0))
            sub = _contact_runs(good, 4)
            return max(sub, key=lambda r: r[1] - r[0]) if sub else None

        if led:
            # of the places past the lip, the one the hand can stay on longest (then the search's best of those):
            # the clip's own place may be out of the arm's reach once the body keeps behind the face (a hand
            # held down for longer keeps the place the first pass found, which the hold was worked out for)
            pick = None
            if hold is not None:
                run_c = held(hold[1], hold[2])
                if run_c is not None:
                    pick = (run_c, hold[1].copy(), hold[2].copy())
            if pick is None:
                ranked = _plant_rank(rig, s, rows, ks, cands, down, p_src, dict(near_m=0.06, flat=True))
                for sc, pc_c, a_c in ranked:
                    run_c = held(pc_c, a_c)
                    if run_c is not None and (pick is None or run_c[1] - run_c[0] > pick[0][1] - pick[0][0]):
                        pick = (run_c, pc_c, a_c)
            if pick is None:
                continue
            (j0, j1), pc, a_t = pick
            pc_pick, a_pick = pc.copy(), a_t.copy()
            worst = _plant_search(rig, s, rows, ks, [(pc, a_t)], down, True, True, p_src, near_m=0.06, flat=True)[2]
        else:
            pc, a_t, worst, _ = _plant_search(rig, s, rows, ks, cands, down, True, True, p_src, near_m=0.06,
                                              flat=True)
            sub = held(pc, a_t)
            if sub is None:
                continue
            j0, j1 = sub
        pc, a_t, n_t = _press_pose(rig, s, a_t, down, pc)
        k0, k1 = k0 + j0, k0 + j1
        Rt_p = _axes_to_bone(h, a_t, n_t)
        Tw_p = _wrist_from_palm(h, Rt_p, pc)
        if led and ka is not None:
            # a hand reaching over the lip lands once its arm reaches the point with the elbow still bent
            # (LEDGE_LAND_REACH), and LEDGE_OVER_MIN_F frames after its arrival at the soonest: it does not
            # snap straight to get there ahead of the rising body
            kmin = min(k1 - 2, max(k0, ka + LEDGE_OVER_MIN_F))
            while kmin < k1 - 2 and ((Tw_p - rows[s][kmin]["S"]).length
                                     / (rows[s][kmin]["L1"] + rows[s][kmin]["L2"]) > LEDGE_LAND_REACH):
                kmin += 1
            k0 = max(k0, kmin)
        if led:
            plants[s] = (k0, k1, Tw_p, pc_pick, a_pick)
        w = _ease_weights(len(T), [(k0, k1)], ease=beh.get("ease", 6))
        rel = beh.get("release_f", LEDGE_RELEASE_F) if led else 0
        if rel and k1 - k0 > rel + 2 and k1 < len(T) - 1:
            # the release: held to kr, then a raised cosine down to nothing at k1 + 1, the arm still reaching
            # the point all the way (it was held on to k1), so the hand leaves from the pose it reached
            kr = k1 + 1 - rel
            for k in range(kr, len(T)):
                w[k] = 0.5 + 0.5 * math.cos(math.pi * (k - kr) / rel) if k <= k1 + 1 else 0.0
            notes.append(f"{s} lets go over f{T[kr]:g}-{T[k1 + 1]:g}")
        tg = [((w[k], pc, n_t, a_t, w[k]) if w[k] > 0 else None) for k in range(len(T))]
        if led and ka is not None and k0 > ka:
            # reaching over the lip from the arrival: up from where the palm arrives, over the edge and down
            # onto the point (a cubic curve, LEDGE_HAND_M + LEDGE_ARC_M over the top at its height), the hand
            # turning to its plant on the way; before the arrival the clip's own hand (behind the face). The
            # hand goes along the curve no faster than its arm reaches with the elbow bent (LEDGE_OVER_REACH):
            # it follows the body up and over, with no straight-arm frames
            for k in range(len(T)):
                if k < k0 and tg[k] is not None:
                    tg[k] = None
            P0 = rows[s][ka]["pc"].copy()
            hz = top + (LEDGE_HAND_M[1] + LEDGE_ARC_M) / mpu
            P1 = Vector((min(P0.x, face - LEDGE_HAND_M[0] / mpu), P0.y, max(hz, P0.z)))
            P2 = Vector((pc.x, pc.y, max(hz, pc.z)))
            q_p = Rt_p.to_quaternion()

            def bez(u, P0=P0, P1=P1, P2=P2, pc=pc):
                v = 1.0 - u
                return P0 * v ** 3 + P1 * (3 * v * v * u) + P2 * (3 * v * u * u) + pc * u ** 3

            # carrying on with the clip's own motion at the arrival for a few frames (LEDGE_OVER_IN_F)
            v0 = rows[s][ka]["pc"] - rows[s][max(0, ka - 1)]["pc"]
            lead = {k: v0 * ((k - ka) * (1.0 - _smoothstep(0.0, 1.0, (k - ka) / LEDGE_OVER_IN_F)))
                    for k in range(ka, k0)}
            us = []
            for k in range(ka, k0):
                row = rows[s][k]
                lim = LEDGE_OVER_REACH * (row["L1"] + row["L2"])
                q0 = row["Rb"].to_quaternion()

                def far(u, row=row, q0=q0, dl=lead[k]):
                    return (_wrist_from_palm(h, q0.slerp(q_p, u).to_matrix(), bez(u) + dl) - row["S"]).length

                u = _smoothstep(0.0, 1.0, (k - ka) / (k0 - ka))
                if far(u) > lim:
                    lo, hi = 0.0, u
                    for _ in range(24):
                        mid = 0.5 * (lo + hi)
                        lo, hi = (mid, hi) if far(mid) <= lim else (lo, mid)
                    u = lo
                if far(u) > lim:
                    # still out of reach where the hand waits behind the lip: it carries on with the clip's
                    # motion only as far as its arm reaches with the elbow bent (it does not snap straight
                    # while the body comes up)
                    lo, hi = 0.0, 1.0
                    for _ in range(24):
                        mid = 0.5 * (lo + hi)
                        lo, hi = (mid, hi) if far(u, dl=lead[k] * mid) <= lim else (lo, mid)
                    lead[k] = lead[k] * lo
                us.append(u)
            for i in range(len(us) - 2, -1, -1):   # never ahead of what a later frame reaches
                us[i] = min(us[i], us[i + 1])
            for k, u in zip(range(ka, k0), us):
                tg[k] = (1.0, bez(u) + lead[k], n_t, a_t, u)
        targets[s] = tg
        notes.append(f"{s} f{T[k0]:g}-{T[k1]:g}" + (f" from f{T[ka]:g}" if led and ka is not None and k0 > ka else "")
                     + f" (wrist up to {worst:.0f} deg beyond its range)")
    if not targets:
        return "no ledge contact found"
    floor = None
    if led:   # the skin of a hand over the top (in the flat shape it presses in) stays on it as it eases off
        floor = {}
        for s in targets:
            hp = _hand_points(rig, s)
            floor[s] = (top - PRESS_COMPRESS_M / mpu, _posed_hand(rig, s, poses(rig, s)["flat_press"])[hp.mine >= 0.5],
                        led[0])
    planted = _pin(arm, rig, act, T, targets, press=True, soft=True, ledge=led, floor=floor, heel_reach=True)
    _set_planted(rig, act, T, times, planted)
    rig.cache[f"ledge_plants_{act.name}"] = plants
    held = {s: sum(1 for v in planted[s] if v > 0.5) for s in planted}
    return (f"palms planted on the ledge top {beh.get('ledge', 1.335):.3f} m up ({', '.join(notes)};"
            f" frames really on it: {', '.join(f'{s} {c}' for s, c in sorted(held.items()))}{_heel_note(rig, act)})")


GROUND_TOUCH_M = 0.03     # metres: a falling hand's palm this near the ground has touched down
GROUND_ARM_ROOM_M = 0.0004  # metres the arm's skin keeps above the ground while a hand is planted on it, as the
                            # plan models that skin (2026-11-02, ruling H2: with the forearm's twist modelled,
                            # _arm_skin_at, and every skin vertex, ARM_SKIN_STEP; was 0.008, and the forearm still lay
                            # 2-5.7 mm in the ground)
GROUND_REST_WAYS = ("back", "edge")   # the ways a planted hand's forearm lies on the ground too (arm_rest); palm
                                      # down, the forearm rises from the hand to the elbow
GROUND_ARM_REST_M = 0.0008  # metres: the held arm's modelled lowest skin comes down to this where its forearm lies
                            # on the ground (GROUND_REST_WAYS; ruling H2 asks for 0-1 mm; the model is the real skin
                            # to a fraction of a millimetre at its lowest point, ARM_SKIN_STEP)
GROUND_HELD_RATE = 2.0      # degrees a frame a planted arm's elbow swing changes by at most once the hand is on the
                            # ground, one way only and eased (ruling H2)
GROUND_WRIST = {"back": dict(ulnar=25.0, flex=25.0, flex_min=15.0), "edge": dict(ulnar=25.0), "down": {}}
                            # the wrist's range for a hand planted each way (ruling H2: palm up, at most 25 deg
                            # toward the little finger and 15-25 deg of flexion; Skywright's left wrist lay 39-43
                            # deg toward the little finger, past the joint's range. On its little-finger edge the
                            # ruling's 5-17 deg toward the thumb as a range, radial_min=5, made the plan trade the
                            # forearm's rest and the plant spot for it, 2026-11-02: with the forearm on the ground
                            # the edge-planted wrist comes out 3-6 deg toward the thumb by itself)
GROUND_REACH_CAP = 0.97    # share of its length a planted arm may stretch to (its elbow stays a little bent)
GROUND_SWIVEL = 80.0       # degrees a planted arm's elbow may swing about the shoulder-to-wrist line, up out of
                           # the ground and the head
GROUND_SWIVEL_RATE = 30.0  # degrees a frame that swing may change by (a falling arm swings fast)
GROUND_LAND_M = (0.004, 0.009, 0.016, 0.025)   # metres above its planted spot the spot a falling palm eases
                           # toward is 1, 2, 3 and 4 frames before it lands: it comes down onto it
GROUND_SETTLE = 2          # frames before touchdown a falling hand is over its spot (then it only comes down)
GROUND_BULGE_M = (0.015, 0.03, 0.045, 0.06, 0.08, 0.1)   # metres a falling hand's way onto its spot may bow out
                           # from the body at its middle (4w(1-w) of it at ease weight w, level, away from the
                           # waist: GROUND_BULGE_BONE), tried in turn until the arm's sleeve end stays within PLANT_BODY_TOL_M
                           # of the rest of the character (2026-11-02, ruling H3: straight, the fall's bracing right
                           # arm laid its sleeve 27-30 mm into the coat at f50, frames the keep-out leaves alone
                           # because the hand is planting)
GROUND_BULGE_BONE = "Waist"   # the bone whose head the bow points away from
GROUND_BULGE_WAYS = ("out", "up", "out+up")   # (2026-11-05, contact-r5-2) the ways a way down may bow, tried in
                           # turn at each size: level away from the waist, straight up (over the other arm lying
                           # below it), and halfway between
GROUND_SEARCH = (7, 0.04)  # the plant search's first grid: this many steps either way of where the clip brings
                           # the hand down, this many metres apart
GROUND_YAWS = (-135, -90, -45, 0, 45, 90, 135, 180)   # degrees the hand is tried turned on the ground by first
GROUND_EDGE_COST = 150.0   # what landing on the little-finger edge costs against the way the clip lands the hand
                           # (the other flat way costs 300): as much as 12 degrees of wrist beyond its range
GROUND_WAYS = dict(down="palm down", back="on its back", edge="on its little-finger edge")
# (2026-11-05, contact-r5-2) the ground mode's blends (share toward open, share toward flat_press) whose hand
# skin the fall's planting keeps off the other arm on the way down (_plan_other_depth's shapes)
GROUND_PLAN_BLENDS = ((0.0, 0.0), (1.0, 0.0), (0.5, 0.0), (0.0, 0.5), (0.5, 0.5), (1.0, 0.25), (1.0, 0.5),
                      (1.0, 0.75), (0.0, 1.0))
GROUND_OTHER_COST = 40.0   # (2026-11-05, contact-r5-2) what a tried planting costs per millimetre its hand's skin
                           # goes into the other arm's hand and forearm (the room round it on the way down)
GROUND_PATH_BEST = 8       # the plant search's best this many plantings are tried with the arm's whole path
GROUND_PATH_EXCESS = (20.0, 100.0)   # a tried planting whose path bends the wrist more than this many degrees
                                     # beyond its range on any frame costs this much per degree squared more:
                                     # the path's cost adds up over the held frames, so without it a planting
                                     # that bends the wrist 74 degrees beyond its range for the four frames of
                                     # the landing (Skywright's left hand tucked under his chest) beat one that
                                     # stays within 14 on every frame
# A fall's body settles onto the ground once the hands have taken the landing (_ground_settle): Tripo's fall
# holds Skywright up on his left fist and right palm like a side plank, his jacket and hips 8 cm off the floor
# and his head hanging beside his arm, for the second its last pose is held
GROUND_SETTLE_M = 0.003    # metres the lowest skin of the body (hips, jacket, bag) lies above the ground once settled
GROUND_SETTLE_S = 0.33     # seconds over which it settles, from the later hand's touchdown
GROUND_HEAD_ARM_M = 0.004  # metres a planted arm's skin keeps off the head and hair (counted solid) once the hands are
                           # down: the head turns away from it at the neck (_ground_head_clear; ruling H2: at least 3 mm)
GROUND_HEAD_ARM_MAX = 25.0  # degrees that turn goes to at most (40 found no more room than 24 does)
GROUND_HEAD_M = 0.003      # metres the head's lowest skin (the hair) keeps above the ground: it rests on it, tilted
GROUND_HEAD_MAX = 25.0     # at the neck (NECK_BONES) by at most this many degrees
GROUND_LEG_M = 0.002       # metres the legs' skin keeps above the ground as the hips come down: a foot that would go
                           # under keeps its place (the leg bends to it) and a knee swings up about the hip-to-ankle
GROUND_KNEE_SWING = 45.0   # line by at most this many degrees
GROUND_BOOT_NEAR_M = 0.003  # metres: a boot this near the ground as the body settles (ruling H13) comes down by at
GROUND_BOOT_STEP_M = 0.002  # most this much a frame; above it each boot keeps the clip's own height (the leg bends
                            # to it), so it reaches the ground no sooner and no faster than the clip's (with the
                            # boot carried down with the hips, Skywright's right boot dropped 64 mm in one frame
                            # and landed five frames before the clip's, the knee bending 9 deg in that frame)
KNEE_SIDE_MAX = 3.0        # knee_check: degrees a calf may bend sideways (off the knee's hinge) beyond the clip's own
KNEE_JOLT_MAX = 3.0        # knee_check: degrees a frame squared a knee's bend may jolt beyond the clip's own largest
KNEE_DIR_MAX = 10.0        # knee_check (2026-11-05, motion5-1): degrees a knee may point away from the clip's own
                           # knee (its offset from the hip-to-ankle line) over the settle
KNEE_DIR_STEP = 3.0        # and degrees a frame that direction may change by beyond the clip's own change
THIGH_ROLL_MAX = 10.0      # knee_check (deform-r5-1): degrees a thigh may roll about its length against the pelvis
                           # beyond the clip's own roll over the settle
CROTCH_W = 0.2             # the crotch check's skin: vertices carrying more than this of both thighs, or of a
                           # thigh and the hips
CROTCH_SHORT_MIN = 0.35    # knee_check: the crotch's shortest edge over the settle at least this share of its rest
                           # length, or the clip's own shortest if that is shorter
CROTCH_FLIPS_MORE = 1      # and at most this many more of its triangles turned over than the clip's own
PLANT_EXTENSION_MAX = 72.0  # degrees a hand planted flat on the ground bends back at most (WRIST_LIM's ext_press is
                            # 85): the right glove's cuff weights neck the forearm under a wrist bent back further,
                            # so the elbow bends and swings instead (the planted plan's wrist range, _plant_search)
PLANT_HAND_HEAD_M = 0.012   # metres a planted hand's skin keeps off the head and hair (counted solid: the hand is
                            # tested against the hair's surface from its outer side, not by ray parity)


def _ground_touch(rig, rows, s, n_T, near):
    """(k0, kt) for a falling hand: k0 the first frame after the first 30% of the clip that its palm comes
    within `near` (armature units) of the ground, kt its touchdown (the first frame its palm is within
    GROUND_TOUCH_M of it, else the end of its fall from k0); None if it never comes near."""
    g = rig.ground_z
    k0 = next((k for k in range(int(n_T * 0.3), n_T) if rows[s][k]["pc"].z - g < near), None)
    if k0 is None:
        return None
    touch = GROUND_TOUCH_M / rig.m_per_unit
    kt = next((k for k in range(k0, n_T) if rows[s][k]["pc"].z - g < touch), None)
    if kt is None:
        kt = k0
        while kt + 1 < n_T and rows[s][kt + 1]["pc"].z <= rows[s][kt]["pc"].z:
            kt += 1
    return k0, kt


def _settle_parts(arm, rig):
    """Skin-model vertices (welded representatives) of the torso (the body's skin off the arms, legs, feet and
    head: hips, jacket, bag and straps), the head (head, face, hair, hat and neck: _head_model's obstacle), each
    leg (thigh, shin and foot), foot, and hip (the thigh's skin next to the hip, _skin_groups). Cached."""
    if "settle_parts" in rig.cache:
        return rig.cache["settle_parts"]
    g = _skin_groups(arm, rig)
    idx = g["idx"]
    head = np.asarray(_head_model(arm, rig).ov, dtype=np.int64)
    torso = idx[g["body"] & ~np.isin(idx, head)]
    legs = {s: idx[g["leg" + s] | g["thigh" + s] | g["foot" + s]] for s in SIDES}
    feet = {s: idx[g["foot" + s]] for s in SIDES}
    hips = {s: idx[g["thigh" + s]] for s in SIDES}
    out = dict(torso=torso, head=head, legs=legs, feet=feet, hips=hips)
    rig.cache["settle_parts"] = out
    return out


def _settle_rows(arm, rig, act, T, head=False):
    """Per frame T: the lowest skin of the torso, each hip (the thigh next to it), leg and foot, the leg joints
    (hip, knee, ankle) and with head=True the head's skin points and the neck's pivot (NECK_PIVOT), armature
    space."""
    sm = _skin_model(arm, rig)
    parts = _settle_parts(arm, rig)
    pbs = arm.pose.bones
    out = []

    def low(mats, ix):
        return float(_skin_pos(sm, mats, ix)[:, 2].min()) if len(ix) else math.inf

    with _Sampler(arm, act) as S:
        for t in T:
            S.at(t)
            mats = _skin_mats(arm, sm)
            r = dict(torso=low(mats, parts["torso"]))
            for s in SIDES:
                r["hip" + s] = low(mats, parts["hips"][s])
                r["leg" + s] = low(mats, parts["legs"][s])
                r["foot" + s] = low(mats, parts["feet"][s])
                r["joints" + s] = tuple(pbs[nm].head.copy() for nm in _leg_names(s))
            if head:
                r["head"] = _skin_pos(sm, mats, parts["head"]) if len(parts["head"]) else np.zeros((0, 3))
                r["piv"] = pbs[NECK_PIVOT].head.copy() if NECK_PIVOT in pbs else None
            out.append(r)
    return out


def _caps_low(caps, A, B, C, t0=0.0):
    """The lowest point (z) of a limb's skin capsules (_leg_capsules: A-B upper part, B-C lower part), the
    upper part from the share t0 of it on."""
    best = math.inf
    for part, a, b in (("upper", A, B), ("fore", B, C)):
        rs = caps[part]
        nb = len(rs)
        for i, r in enumerate(rs):
            if r <= 0.0 or (part == "upper" and (i + 1.0) / nb <= t0 + 1e-9):
                continue
            for t in (max(i / nb, t0 if part == "upper" else 0.0), (i + 1.0) / nb):
                best = min(best, (a + (b - a) * t).z - r)
    return best


def _ground_head(arm, rig, act, times, k_from=0, floors=None):
    """Keep the head's lowest skin (the hair) GROUND_HEAD_M above the ground from frame index k_from of the
    whole frames on (floors: per whole frame, no higher than that, such as where the clip itself had it before
    the body settled): the head tilts up at the neck (shared by NECK_BONES, about the axis that lifts its lowest
    point most) by the least that does it, at most GROUND_HEAD_MAX, eased in and out (CLEAR_EASE_S) so no frame
    gets less than it needs. Returns (largest tilt in degrees, lowest head skin before, after, in cm above the
    ground) or None."""
    pbs = arm.pose.bones
    if any(nm not in pbs for nm in NECK_BONES + (NECK_PIVOT,)):
        return None
    T = _whole_frames(times)
    n = len(T)
    mpu = rig.m_per_unit
    g = rig.ground_z
    rows = _settle_rows(arm, rig, act, T, head=True)
    room = g + GROUND_HEAD_M / mpu
    need, axes, low0 = [0.0] * n, [None] * n, []
    max_a = math.radians(GROUND_HEAD_MAX)
    for k, r in enumerate(rows):
        H, piv = r["head"], r["piv"]
        z0 = float(H[:, 2].min()) if len(H) else math.inf
        low0.append(z0)
        if k < k_from or z0 >= room or piv is None:
            continue
        p = Vector(H[int(np.argmin(H[:, 2]))]) - piv
        ax = p.cross(Vector((0.0, 0.0, 1.0)))
        if ax.length < 1e-9:
            continue
        axes[k] = ax.normalized()
    win = max(1.0, CLEAR_EASE_S * bpy.context.scene.render.fps / bpy.context.scene.render.fps_base)
    # one smooth axis: each frame's blended with its neighbours' (raised cosine over twice the ease)
    sm_axes = [None] * n
    for k in range(n):
        acc = Vector()
        for j in range(n):
            if axes[j] is not None and abs(j - k) <= 2.0 * win:
                acc += axes[j] * (0.5 + 0.5 * math.cos(math.pi * abs(j - k) / (2.0 * win)))
        sm_axes[k] = acc.normalized() if acc.length > 1e-9 else None
    for k, r in enumerate(rows):
        if axes[k] is None or sm_axes[k] is None:
            continue
        H = r["head"] - np.array(r["piv"])
        floor = min(room, floors[k]) if floors is not None else room
        u = np.array(sm_axes[k])

        def lowest(a):
            c, s_ = math.cos(a), math.sin(a)
            X = H * c + np.cross(u, H) * s_ + np.outer(H @ u, u) * (1.0 - c)
            return float(X[:, 2].min()) + r["piv"].z

        if lowest(max_a) < floor:
            need[k] = max_a
            continue
        lo, hi = 0.0, max_a
        for _ in range(12):
            mid = 0.5 * (lo + hi)
            if lowest(mid) >= floor:
                hi = mid
            else:
                lo = mid
        need[k] = hi
    if max(need) < math.radians(0.2):
        return None
    size = _ease_sizes(T, need, win, 0.0)
    W = [sm_axes[k] * min(size[k], max_a) if sm_axes[k] is not None and size[k] > 1e-6 else Vector()
         for k in range(n)]
    for k in range(n):   # frames between tilted ones without an axis of their own take the nearest's
        if W[k].length < 1e-9 and size[k] > 1e-6:
            near_k = min((j for j in range(n) if sm_axes[j] is not None), key=lambda j: abs(j - k), default=None)
            if near_k is not None:
                W[k] = sm_axes[near_k] * min(size[k], max_a)
    _turn_neck(arm, act, T, W)
    after = _settle_rows(arm, rig, act, T, head=True)
    low1 = [float(r["head"][:, 2].min()) for r in after]
    cm = mpu * 100
    ks = [k for k in range(n) if k >= k_from]
    return (math.degrees(max(w.length for w in W)), (min(low0[k] for k in ks) - g) * cm,
            (min(low1[k] for k in ks) - g) * cm)


def _turn_neck(arm, act, T, W):
    """Turn the head at the neck at the whole frames T: W[k] is a rotation vector (armature space, radians), shared
    by NECK_BONES (each turns its share about its own head, written after the one above it, so it turns about its
    own place on the turned neck)."""
    pbs = arm.pose.bones
    cb = _ensure_channelbag(arm, act)
    share = 1.0 / len(NECK_BONES)
    for name in NECK_BONES:
        old = _read_quats(cb, name, T)
        if old is None:
            old = [pbs[name].rotation_quaternion.copy() for _ in T]
        new = list(old)
        with _Sampler(arm, act) as S:
            for m, t in enumerate(T):
                w = W[m] * share
                if w.length < 1e-7:
                    continue
                S.at(t)
                pb = arm.pose.bones[name]
                hd = pb.head.copy()
                Mn = Matrix.Translation(hd) @ Matrix.Rotation(w.length, 4, w.normalized()) @ Matrix.Translation(-hd) @ pb.matrix
                new[m] = arm.convert_space(pose_bone=pb, matrix=Mn, from_space="POSE", to_space="LOCAL").to_quaternion()
        _write_quat_keys(cb, name, T, new)


def _ground_head_clear(arm, rig, act, times):
    """Fall, once the hands are planted (2026-11-02, ruling H2 and contact-r4-5: from f64 no swing of Skywright's
    planted left arm keeps both its forearm on the ground and its upper arm out of his hair): where a planted arm's
    skin (head_check's arm vertices) is inside the head or hair (closed by head_check's ray parity, so the hair
    counts as solid) or nearer it than GROUND_HEAD_ARM_M, the head turns away from it at the neck (shared by
    NECK_BONES, _turn_neck) about the upright through NECK_PIVOT, so it rolls on the ground (every point keeps its
    height) instead of lifting off it or sinking in. One way for the whole clip (the one that needs the least
    turning), at each frame by the least that clears every planted arm (or, where nothing up to
    GROUND_HEAD_ARM_MAX does, the turn that leaves the least depth), eased in and out (_ease_sizes over
    CLEAR_EASE_S) so no frame gets less than it needs. Returns (largest turn in degrees, the arms' least room
    before and after in cm, negative inside) or None when nothing needed it."""
    pbs = arm.pose.bones
    planted = rig.cache.get(f"contact_{act.name}", {})
    if not planted or any(nm not in pbs for nm in NECK_BONES + (NECK_PIVOT,)):
        return None
    T = _whole_frames(times)
    n = len(T)
    mpu = rig.m_per_unit
    sm = _skin_model(arm, rig)
    hv, htri, armv, _dom = _head_check_model(arm, rig)
    if not len(htri):
        return None
    pad = GROUND_HEAD_ARM_M / mpu
    near = 0.06 / mpu
    far = 0.5 / mpu
    dirs = [Vector(d).normalized() for d in HEAD_CHECK_RAYS]
    tk = [round(t, 4) for t in times]
    on = {s: [dict(zip(tk, planted[s])).get(round(t, 4), 0.0) > 0.5 for t in T] for s in planted if s in armv}

    def crossings(bvh, p, d):
        c, o = 0, p.copy()
        for _ in range(40):
            hit = bvh.ray_cast(o, d, far)
            if hit[0] is None:
                break
            c += 1
            o = hit[0] + d * (1e-5 / mpu)
        return c

    rows = [None] * n
    with _Sampler(arm, act) as S:
        for k, t in enumerate(T):
            sides = [s for s in on if on[s][k] and len(armv[s])]
            if not sides:
                continue
            S.at(t)
            mats = _skin_mats(arm, sm)
            Hd = _skin_pos(sm, mats, hv)
            A = np.concatenate([_skin_pos(sm, mats, armv[s]) for s in sides])
            lo, hi = Hd.min(axis=0) - near, Hd.max(axis=0) + near
            A = A[np.all((A > lo) & (A < hi), axis=1)]
            if not len(A):
                continue
            bvh = BVHTree.FromPolygons(Hd.tolist(), htri.tolist(), all_triangles=True)
            rows[k] = (bvh, A, np.array(pbs[NECK_PIVOT].head))

    def room(k, a):
        """The least room (units; negative: inside) of the planted arms' skin from the head turned by a (radians)
        about the upright through the pivot (the arm turned back by a instead)."""
        bvh, A, piv = rows[k]
        c, s_ = math.cos(-a), math.sin(-a)
        Rz = np.array([[c, -s_, 0.0], [s_, c, 0.0], [0.0, 0.0, 1.0]])
        X = (A - piv) @ Rz.T + piv
        best = math.inf
        for p in X:
            pv = Vector(p)
            hit = bvh.find_nearest(pv, pad + near)
            if hit[0] is None:
                continue
            d = hit[3]
            if d < pad + 1e-9 or d < best:
                inside = sum(crossings(bvh, pv, dv) % 2 for dv in dirs) >= 4
                best = min(best, -d if inside else d)
        return best

    ks = [k for k in range(n) if rows[k] is not None]
    if not ks:
        return None
    before = {k: room(k, 0.0) for k in ks}
    sink = [k for k in ks if before[k] < pad]
    if not sink:
        return None
    max_a = math.radians(GROUND_HEAD_ARM_MAX)
    steps = [math.radians(x) for x in np.arange(1.0, GROUND_HEAD_ARM_MAX + 0.5, 1.0)]

    def least(k, sign):
        best_a, best_r = 0.0, before[k]
        for a in steps:
            r = room(k, sign * a)
            if r >= pad:
                lo_, hi_ = a - math.radians(1.0), a
                for _ in range(4):
                    mid = 0.5 * (lo_ + hi_)
                    if room(k, sign * mid) >= pad:
                        hi_ = mid
                    else:
                        lo_ = mid
                return hi_, True
            if r > best_r + 1e-9:
                best_a, best_r = a, r
        return best_a, False

    plans = {}
    for sign in (1.0, -1.0):
        res = {k: least(k, sign) for k in sink}
        plans[sign] = (sum(1 for a, ok in res.values() if not ok), sum(a for a, _ in res.values()), res)
    sign = min(plans, key=lambda sg: plans[sg][:2])
    res = plans[sign][2]
    need = [res[k][0] if k in res else 0.0 for k in range(n)]
    if max(need) < math.radians(0.2):
        return None
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    win = max(1.0, CLEAR_EASE_S * fps)
    size = _ease_sizes(T, need, win, 0.0)
    up = Vector((0.0, 0.0, sign))
    W = [up * min(size[k], max_a) if size[k] > 1e-6 else Vector() for k in range(n)]
    _turn_neck(arm, act, T, W)
    after = min(room(k, sign * min(size[k], max_a)) for k in ks)
    cm = mpu * 100
    return math.degrees(max(min(sz, max_a) for sz in size)), min(before.values()) * cm, after * cm


GROUND_APPROACH_ROOM_M = 0.01   # metres the landing shape's lowest skin of a hand turned by _ground_approach_wrist
                                # keeps above the ground (or as high as the landing's own turn has it, where that is
                                # lower): the fingers, baked afterwards, move a few millimetres from that shape
GROUND_APPROACH_T_STEP = 0.34   # the most the share of the smooth bend changes in a frame where the ground holds it
                                # back (from all of it to none over 3 frames)


def _approach_turns(h, ka, kb, Rl, Rb, W, fl, room):
    """_ground_approach_wrist's turn of one hand over frames ka..kb: Rl, Rb and W (dicts by frame index, ka to kb)
    the forearm's and the hand's rotation (3x3, armature space) and the wrist; fl the landing's floor ((its level,
    the landing shape's skin points) or None) and room (units). Returns ({k: the hand's new rotation} for
    ka < k < kb, the frames the ground held the bend back). (2026-11-05, contact-r5-2: shared with the planting's
    test of the other arm, _plan_approach, which must see the hand the pass will make.)"""
    qa = (Rl[ka].normalized().transposed() @ Rb[ka].normalized()).to_quaternion()
    qb = (Rl[kb].normalized().transposed() @ Rb[kb].normalized()).to_quaternion()
    if qa.dot(qb) < 0.0:
        qb.negate()
    b_inv = h.B.to_3x3().inverted()
    rel = (np.asarray(fl[1], dtype=float) - np.array(h.palm_centre)) if fl is not None else None

    def low(q, Wk):
        # the landing shape's lowest skin with the hand turned q at wrist Wk (as _pin_plan's floor measures it)
        M3 = q.to_matrix() @ b_inv
        pc = Wk + M3 @ (h.palm_centre - h.origin)
        return pc.z + float((rel @ np.array(M3)[2]).min())

    smooth, orig, share = {}, {}, {}
    for k in range(ka + 1, kb):
        q_o = Rb[k].normalized().to_quaternion()
        q_s = (Rl[k].normalized() @ qa.slerp(qb, _smoothstep(float(ka), float(kb), float(k))).to_matrix()
               ).to_quaternion()
        if q_o.dot(q_s) < 0.0:
            q_s.negate()
        smooth[k], orig[k] = q_s, q_o
        t = 1.0
        if rel is not None and len(rel):
            need = min(low(q_o, W[k]), fl[0] + room)
            if low(q_s, W[k]) < need:
                lo_t, hi_t = 0.0, 1.0
                for _ in range(12):
                    mid = 0.5 * (lo_t + hi_t)
                    if low(q_o.slerp(q_s, mid), W[k]) >= need:
                        lo_t = mid
                    else:
                        hi_t = mid
                t = lo_t
        share[k] = t
    # the share as the most each frame allows, changing by at most GROUND_APPROACH_T_STEP a frame (the window's
    # two ends, where the smooth bend and the landing's are one, count as 1)
    lim_t = dict(share)
    lim_t[ka] = lim_t[kb] = 1.0
    share = {k: min(lim_t[j] + abs(k - j) * GROUND_APPROACH_T_STEP for j in lim_t) for k in share}
    held = [k for k in sorted(share) if share[k] < 1.0 - 1e-6]
    return {k: orig[k].slerp(smooth[k], share[k]).to_matrix() for k in range(ka + 1, kb)}, held


def _plan_approach(rig, rows, s, plan, soft, win, fl):
    """The hand turns _ground_approach_wrist will give a _pin_plan's arm (plan) over its turn's window win
    ((ka, kb) frame indices, as _ground_contact caches it) with the landing's floor fl: {k: rotation}, or {}
    (2026-11-05, contact-r5-2)."""
    if win is None:
        return {}
    ka, kb = win
    if kb - ka < 2 or ka < 0 or kb >= len(rows[s]):
        return {}
    sm_, out, bws, _pws, poles, _total = plan
    Rl, Rb, W = {}, {}, {}
    for k in range(ka, kb + 1):
        row = rows[s][k]
        if out[k] is None:
            Rl[k], Rb[k], W[k] = row["Rl"], row["Rb"], row["W"]
            continue
        Tw, Rbk = out[k]
        E, Wc = _elbow(row["S"], Tw, poles[k][0], row["L1"], row["L2"], math.radians(sm_[k]), soft,
                       soft_w=_smoothstep(0.0, 1.0, bws[k]))
        S = row["S"]
        r1 = (row["E"] - S).rotation_difference(E - S)
        W1 = S + r1 @ (row["W"] - S)
        r2 = (W1 - E).rotation_difference(Wc - E)
        Rl[k], Rb[k], W[k] = (r2 @ r1).to_matrix() @ row["Rl"], Rbk, Wc
    return _approach_turns(rig.hands[s], ka, kb, Rl, Rb, W, fl, GROUND_APPROACH_ROOM_M / rig.m_per_unit)[0]


def _ground_approach_wrist(arm, rig, act, times):
    """Fall, right after the planting (2026-11-02, ruling H2; a fault found in review set 5). A falling hand turns
    to the way it lands over the frames before it is over its spot (_ground_contact's landing: one turn in world
    space, from the way the clip holds it GROUND_TURN_LEAD_S before it comes near the ground), while its elbow
    swings round to the side it is planted on; the two did not keep step, so the wrist bent far in between
    (Skywright's left, landing on its little-finger edge: up to 78 deg toward the palm at f46-f47 by the kit's
    measure, 82 by the anatomy critic's; review 4 59, the clip 8). Over those frames the hand's bend against
    its forearm (its rotation in the forearm's frame, twist included) now goes smoothly (smoothstep, as the
    turn) from the bend where the turn starts to ease in (the clip's own) to the one it is over its spot with,
    the hand turning about the wrist (the elbow and wrist stay where they are; touchdown and the planted frames
    are not touched). The plan placed each wrist so the landing shape's skin stays out of the ground with the
    landing's own turn, so turned about the wrist the hand could go into it in the last frames before it lands
    (Skywright's left, 28.8 mm deep at f50 before this check): each frame takes the smooth bend only as far from
    the landing's turn (a share 0..1) as keeps that shape's lowest skin GROUND_APPROACH_ROOM_M above the ground,
    or as high as the landing's turn has it where that is lower, the share changing by at most
    GROUND_APPROACH_T_STEP a frame. Returns {side: (most toward the palm before, after, most sideways before,
    after, the frames the ground held the bend back or None)} in degrees over those frames (_wrist_angles) or
    None."""
    win = rig.cache.get(f"ground_turn_{act.name}") or {}
    if not win:
        return None
    floors = rig.cache.get(f"ground_floor_{act.name}") or {}
    T = _whole_frames(times)
    rows = _measure_arms(arm, rig, act, T)
    room = GROUND_APPROACH_ROOM_M / rig.m_per_unit
    plan, out = {}, {}
    for s_, (ka, kb, _kt) in sorted(win.items()):
        if kb - ka < 2 or ka < 0 or kb >= len(T):
            continue
        h = rig.hands[s_]
        ks_ = range(ka, kb + 1)
        new, held = _approach_turns(h, ka, kb, {k: rows[s_][k]["Rl"] for k in ks_},
                                    {k: rows[s_][k]["Rb"] for k in ks_}, {k: rows[s_][k]["W"] for k in ks_},
                                    floors.get(s_), room)
        f0 = f1 = d0 = d1 = 0.0
        for k in range(ka + 1, kb):
            r = rows[s_][k]
            R = new[k]
            f = (r["W"] - r["E"]).normalized()
            dv0, fl0 = _wrist_angles(f, r["a"], r["r"], r["n"])
            dv1, fl1 = _wrist_angles(f, *_hand_axes(R, h))
            f0, f1 = max(f0, fl0), max(f1, fl1)
            d0, d1 = max(d0, abs(dv0)), max(d1, abs(dv1))
        if new:
            plan[s_] = new
            out[s_] = (f0, f1, d0, d1, (T[held[0]], T[held[-1]]) if held else None)

    def solve(k, side, Mu, Ml, Mh):
        R = plan.get(side, {}).get(k)
        if R is None:
            return None
        return Ml.translation.copy(), Mh.translation.copy(), R

    if plan:
        _arm_pass(arm, act, T, solve, sides=sorted(plan))   # every frame: _arm_pass keys exactly the times it is given
    return out or None


GROUND_FORE_BAND = (0.2, 1.0)  # millimetres above the ground the resting forearm's lowest skin is kept between, last
                               # (_ground_forearm_rest; ruling H2: it rests 0-1 mm on the ground, never in it)
GROUND_FORE_GRID = 0.1         # degrees: the grid that pass plans the elbow's nudge on
GROUND_FORE_REACH = 3.0        # degrees the nudge goes to at most, either way
GROUND_FORE_STEP = 0.5         # degrees a frame the nudge changes by at most
GROUND_FORE_BACK = 1.0         # degrees the whole swing may turn back against its own way (ruling H2: no reversal
                               # over 1 deg)
GROUND_FORE_EASE = 8           # frames before the hand is held over which the nudge may ease in
GROUND_FORE_LAND = 3.0         # millimetres: the forearm counts as down (kept from floating above the band) from the
                               # first held frame its lowest skin comes within this of the band's top; before that it
                               # is still coming down onto the ground and is only kept out of it


def _ground_forearm_rest(arm, rig, act, times):
    """Fall, last (2026-11-02, ruling H2: the forearm rests 0-1 mm on the ground, never in it). The plan
    (_pin_plan) models the arm's skin, but the swing it can follow is limited (GROUND_HELD_RATE, one way only),
    and the twist keyed after it moves the forearm's skin by up to a few millimetres: once everything else is
    keyed, a planted arm whose forearm lies on the ground (the ways in GROUND_REST_WAYS) is measured on its real
    skin (every forearm vertex) at every frame its hand is held, and its elbow is swung about the
    shoulder-to-wrist line by a small nudge (the hand and wrist stay where they are) so that skin's lowest point
    comes into GROUND_FORE_BAND: never below it first, then as little above it as the swing allows. The nudges
    are planned as one path (a dynamic programme on a GROUND_FORE_GRID grid, within GROUND_FORE_REACH, easing in
    over the GROUND_FORE_EASE frames before the hold): a nudge changes by at most GROUND_FORE_STEP a frame, the
    whole swing (the plan's and the nudge) by at most GROUND_HELD_RATE a frame (or the plan's own change, where
    that is more), and the whole swing turns back against its own way by at most GROUND_FORE_BACK. Each frame's
    lowest point at each nudge comes from the arm's skin model (_arm_skin_split and _arm_skin_at, the twist
    re-modelled with _hand_twist), corrected by the model's error against the real skin at that frame. The
    caller keys the twist again afterwards. Returns {side: (lowest before, lowest after the plan's model,
    highest before, highest after it, in mm, over the held frames from the first one the forearm is down,
    GROUND_FORE_LAND; largest nudge in degrees)} or None."""
    planted = rig.cache.get(f"contact_{act.name}", {})
    sides = [s_ for s_ in rig.cache.get(f"ground_rest_{act.name}", []) if s_ in planted]
    if not sides:
        return None
    T = _whole_frames(times)
    n = len(T)
    mpu = rig.m_per_unit
    g = rig.ground_z
    tk = [round(t, 4) for t in times]
    sm = _skin_model(arm, rig)
    grp = _skin_groups(arm, rig)
    grid = np.arange(-GROUND_FORE_REACH, GROUND_FORE_REACH + 1e-9, GROUND_FORE_GRID)
    nd = len(grid)
    nb = int(round(GROUND_FORE_BACK / GROUND_FORE_GRID)) + 1
    dstep = int(round(GROUND_FORE_STEP / GROUND_FORE_GRID))
    out = {}
    for s_ in sides:
        share = dict(zip(tk, planted[s_]))
        held = [share.get(round(t, 4), 0.0) > 0.5 for t in T]
        if not any(held):
            continue
        k0 = max(0, held.index(True) - GROUND_FORE_EASE)
        k1 = n - 1 - held[::-1].index(True)
        ks = list(range(k0, k1 + 1))
        pos = np.nonzero(grp["upper" + s_] | grp["fore" + s_])[0][::ARM_SKIN_STEP]
        fore = grp["fore" + s_][pos]
        idx_f = grp["idx"][np.nonzero(grp["fore" + s_])[0]]
        if not fore.any() or not len(idx_f):
            continue
        sp, _far = _arm_skin_split(arm, rig, act, T, ks, s_)
        rows, real, psi = {}, {}, {}
        with _Sampler(arm, act) as Sm:
            for k in ks:
                Sm.at(T[k])
                rows[k] = _arm_state(arm, rig, s_)
                A = _skin_pos(sm, _skin_mats(arm, sm), idx_f)
                real[k] = float((A[:, 2].min() - g) * mpu * 1000)
                r = rows[k]
                ax = (r["W"] - r["S"]).normalized()
                ref = Vector((0.0, 0.0, 1.0))
                ref = (ref - ax * ref.dot(ax)).normalized()
                v = r["E"] - r["S"]
                v = v - ax * v.dot(ax)
                psi[k] = math.degrees(math.atan2(v.dot(ax.cross(ref)), v.dot(ref)))
        low = {}
        for k in ks:
            r = rows[k]
            ax = (r["W"] - r["S"]).normalized()
            vals = np.empty(nd)
            for j, d in enumerate(grid):
                E2 = r["S"] + Matrix.Rotation(math.radians(float(d)), 3, ax) @ (r["E"] - r["S"])
                tw = _hand_twist(arm, s_, r, E2, r["W"], r["Rb"])
                X = _arm_skin_at(sp[k], r, E2, r["W"], r["Rb"], tw)
                vals[j] = (X[fore, 2].min() - g) * mpu * 1000
            low[k] = vals + (real[k] - vals[nd // 2])
        dpsi = {}
        for a, b in zip(ks[:-1], ks[1:]):
            x = psi[b] - psi[a]
            dpsi[b] = (x + 180.0) % 360.0 - 180.0
        way = 1.0 if sum(dpsi.values()) >= 0.0 else -1.0   # the swing's own way (each step taken the short way round)
        lo_b, hi_b = GROUND_FORE_BAND
        down = next((k for k in ks if held[k] and real[k] <= hi_b + GROUND_FORE_LAND), ks[-1] + 1)

        def band(k, j):
            if not held[k]:
                return 0.0
            x = low[k][j]
            under = 1000.0 * max(0.0, lo_b - x) ** 2 + 300.0 * max(0.0, lo_b - x)
            if k < down:   # still coming down onto the ground: only kept out of it
                return under
            return under + 10.0 * max(0.0, x - hi_b) ** 2 + 2.0 * max(0.0, x - hi_b)

        # the dynamic programme: state (nudge j, how far the swing has turned back b), the first frame at no nudge
        INF = float("inf")
        cost = np.full((nd, nb), INF)
        cost[nd // 2, 0] = band(ks[0], nd // 2)
        back = []
        for k in ks[1:]:
            new = np.full((nd, nb), INF)
            arg = np.zeros((nd, nb, 2), dtype=np.int64)
            # held: the whole swing changes by at most the held rate (or the plan's own change, where more); easing
            # in, before the hand is held, by the plan's own change and the nudge's step
            lim = (max(GROUND_HELD_RATE, abs(dpsi[k])) if held[k] else abs(dpsi[k]) + GROUND_FORE_STEP)
            bc = np.array([band(k, j) for j in range(nd)])
            for j0, b0 in zip(*np.nonzero(np.isfinite(cost))):
                c0 = cost[j0, b0]
                for j in range(max(0, j0 - dstep), min(nd, j0 + dstep + 1)):
                    dd = float(grid[j] - grid[j0])
                    tot = dpsi[k] + dd
                    if abs(tot) > lim + 1e-9:
                        continue
                    prog = way * tot
                    b = b0 * GROUND_FORE_GRID - prog
                    bi = 0 if b <= 1e-9 else int(math.ceil(b / GROUND_FORE_GRID - 1e-9))
                    if bi >= nb:
                        continue
                    c = c0 + bc[j] + 2.0 * dd * dd + 0.05 * float(grid[j]) ** 2
                    if c < new[j, bi]:
                        new[j, bi] = c
                        arg[j, bi] = (j0, b0)
            cost = new
            back.append(arg)
        if not np.isfinite(cost).any():
            continue
        j, b = np.unravel_index(int(np.argmin(cost)), cost.shape)
        path = [int(j)]
        for arg in reversed(back):
            j, b = arg[j, b]
            path.append(int(j))
        path.reverse()
        nudge = {k: float(grid[j]) for k, j in zip(ks, path)}
        if max(abs(v) for v in nudge.values()) < 1e-6:
            continue
        # every frame goes to _arm_pass, which writes the arm's keys at exactly the times it is given: handed
        # only the nudged frames, it left the arm unkeyed before the first of them (the fall's left arm stood still
        # f0-f41, then swung into the brace); the frames without a nudge keep their pose (solve returns None)
        def solve(i, side, Mu, Ml, Mh, _s=s_, _nudge=nudge):
            d = _nudge.get(i, 0.0)
            if side != _s or abs(d) <= 1e-6:
                return None
            S, E, W = Mu.translation, Ml.translation, Mh.translation
            ax = (W - S).normalized()
            E2 = S + Matrix.Rotation(math.radians(d), 3, ax) @ (E - S)
            return E2, W.copy(), Mh.to_3x3()

        _arm_pass(arm, act, T, solve, sides=(s_,))
        hk = [k for k in ks if held[k] and k >= down]
        if not hk:
            continue
        after = [float(low[k][j]) for k, j in zip(ks, path) if held[k] and k >= down]
        out[s_] = (min(real[k] for k in hk), min(after), max(real[k] for k in hk), max(after),
                   max(abs(v) for v in nudge.values()))
    return out or None


def _ground_settle(arm, rig, act, times, beh):
    """Fall: once both hands have taken the landing (the later one's touchdown, as _ground_contact finds it),
    the body settles onto the ground over GROUND_SETTLE_S: the hips come down (the body bone's location) until
    the torso's lowest skin (hips, jacket, bag) lies GROUND_SETTLE_M above the ground, and stays there to the
    end. The legs come down with it: a foot whose skin would go under the ground keeps its place there (the leg
    bends to it, the foot keeping its turn) and a knee whose skin would go under swings up about the
    hip-to-ankle line (_swivel_path, by at most GROUND_KNEE_SWING); the head comes to rest on the ground
    (_ground_head). The hands are planted afterwards, on the settled body. Returns a note or None.
    2026-11-02 (ruling H13): each boot keeps the clip's own height (it comes down onto the ground no sooner and
    no faster than the clip's, at most GROUND_BOOT_STEP_M a frame within GROUND_BOOT_NEAR_M of it) and each knee
    stays a hinge (_limb_mats_hinge)."""
    T = _whole_frames(times)
    n = len(T)
    if n < 4:
        return None
    mpu = rig.m_per_unit
    g = rig.ground_z
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    arms = _measure_arms(arm, rig, act, T)
    near = beh.get("ground_near", 0.15) / mpu
    touch = [_ground_touch(rig, arms, s, n, near) for s in SIDES]
    touch = [t[1] for t in touch if t is not None]
    if not touch:
        return None
    ks = max(touch)
    win = max(1.0, GROUND_SETTLE_S * fps)
    rows = _settle_rows(arm, rig, act, T, head=True)
    head0 = [float(r["head"][:, 2].min()) if len(r["head"]) else math.inf for r in rows]
    rig.cache[f"settle_head_{act.name}"] = head0   # where the clip had the head, before the body settled
    target = g + GROUND_SETTLE_M / mpu
    # the body comes down until its lowest skin next to the hips (the torso's, or a thigh's beside the hip,
    # which the legs' bend hardly moves) lies on the ground
    body = [min(r["torso"], r["hipL"], r["hipR"]) for r in rows]
    d = [_smoothstep(float(ks), ks + win, float(k)) * max(0.0, body[k] - target) for k in range(n)]
    # a light smoothing takes out the kinks where the lowest point moves from one place to another
    d = [d[k] if k in (0, n - 1) else 0.25 * d[k - 1] + 0.5 * d[k] + 0.25 * d[k + 1] for k in range(n)]
    if max(d) * mpu < 0.002:
        return None
    hip = _body_bone(arm).name
    cb = _ensure_channelbag(arm, act)
    dz = _to_times(T, d, times) if len(times) != n else d
    locs = []
    with _Sampler(arm, act) as S:
        for t, z in zip(times, dz):
            S.at(t)
            pb = arm.pose.bones[hip]
            Mn = Matrix.Translation((0.0, 0.0, -z)) @ pb.matrix
            locs.append(arm.convert_space(pose_bone=pb, matrix=Mn, from_space="POSE", to_space="LOCAL").to_translation())
    _write_loc_keys(cb, hip, times, locs)
    # the legs: each moved down with the hips; where a foot would go under the ground it keeps its place (no
    # lower than the clip had it), the leg bending to it; where the leg's skin would go under, the knee swings up
    floor_l = g + GROUND_LEG_M / mpu
    legs = _settle_rows(arm, rig, act, T)
    plans = {}
    for s in SIDES:
        caps = _leg_capsules(arm, rig, s)
        L1 = (arm.data.bones[f"{s}_Calf"].head_local - arm.data.bones[f"{s}_Thigh"].head_local).length
        L2 = (arm.data.bones[f"{s}_Foot"].head_local - arm.data.bones[f"{s}_Calf"].head_local).length
        lift, low0 = [0.0] * n, [0.0] * n
        # each boot keeps the clip's own height (its lowest skin, before the hips came down, never under
        # floor_l), the leg bending to it: it reaches the ground no sooner and no faster than the clip's, and
        # within GROUND_BOOT_NEAR_M of the ground it comes down by at most GROUND_BOOT_STEP_M a frame
        near_z = g + GROUND_BOOT_NEAR_M / mpu
        step_z = GROUND_BOOT_STEP_M / mpu
        zt_prev = None
        for k in range(n):
            zt = max(floor_l, rows[k]["foot" + s])
            if zt_prev is not None and zt < near_z:
                zt = max(zt, min(near_z, zt_prev - step_z))
            zt_prev = zt
            if d[k] <= 0.0:
                continue
            lift[k] = max(0.0, zt - legs[k]["foot" + s])
            H0, K0, A0 = rows[k]["joints" + s]
            low0[k] = min(floor_l, _caps_low(caps, H0, K0, A0, LEDGE_THIGH_T))

        def knee(k, psi, s=s, lift=lift, L1=L1, L2=L2):
            H, K0, A_ = legs[k]["joints" + s]
            # the knee keeps the clip's own direction about the hip-to-ankle line (2026-11-05, ruling H13,
            # motion5-1): the pole is the clip's knee's own offset from the clip's hip-to-ankle line. The knee
            # carried down with the hips, as the pole before, is near that line on a leg the clip holds almost
            # straight, and the new line (the hips 6 cm lower, the boot where the clip has it) passed it by
            # enough that the pole turned with the line: Skywright's right knee pointed up to 45 deg off the
            # clip's, and the hinge took that as a roll of the thigh (-25 deg against the pelvis, the clip's +3),
            # which creased the crotch (deform-r5-1)
            H0, Kc, A0 = rows[k]["joints" + s]
            ax0 = A0 - H0
            off = Kc - H0
            if ax0.length > 1e-9:
                axn = ax0.normalized()
                off = off - axn * off.dot(axn)
            pole = H + off if off.length > 1e-4 * L1 else K0
            return _elbow(H, A_ + Vector((0.0, 0.0, lift[k])), pole, L1, L2, math.radians(psi), soft=False)

        def cost_at(k, psi, s=s, caps=caps, low0=low0):
            H = legs[k]["joints" + s][0]
            K, Ac = knee(k, psi)
            under = max(0.0, low0[k] - _caps_low(caps, H, K, Ac, LEDGE_THIGH_T)) * mpu / 0.005
            return under * under + 0.0004 * psi * psi

        act_k = {k for k in range(n) if d[k] > 0.0}
        fixed = {k: 0.0 for k in range(n) if k not in act_k}
        psis = _swivel_path(cost_at, n, GROUND_KNEE_SWING, False, fixed=fixed) if act_k else [0.0] * n
        plans[s] = (lift, psis, act_k, knee)
    moved = {s: [0.0, 0.0] for s in SIDES}

    def solve(k, s, Mu, Ml, Mh):
        lift, psis, act_k, knee = plans[s]
        if k not in act_k or (lift[k] <= 0.0 and abs(psis[k]) < 1e-6):
            return None
        K, Ac = knee(k, psis[k])
        moved[s][0] = max(moved[s][0], lift[k] * mpu * 100)
        moved[s][1] = max(moved[s][1], abs(psis[k]))
        return K, Ac, Mh.to_3x3()

    _arm_pass(arm, act, T, solve, sides=list(SIDES), names=_leg_names, hinge=True)
    after = _settle_rows(arm, rig, act, T)
    cm = mpu * 100
    k_end = range(max(0, n - 20), n)
    head = _ground_head(arm, rig, act, times, k_from=ks, floors=head0)
    lows = [min(r["torso"], r["hipL"], r["hipR"]) for r in after]
    note = (f"body settled onto the ground from f{T[ks] - 1:g} over {win / fps:.2f} s (hips down up to"
            f" {max(d) * cm:.1f} cm; the lowest skin of the torso and hips over the last {len(k_end)} frames"
            f" {(min(lows[k] for k in k_end) - g) * cm:.1f}-{(max(lows[k] for k in k_end) - g) * cm:.1f} cm above"
            f" it (was {(min(body[k] for k in k_end) - g) * cm:.1f}-{(max(body[k] for k in k_end) - g) * cm:.1f}), the"
            f" torso's own {(min(after[k]['torso'] for k in k_end) - g) * cm:.1f}-"
            f"{(max(after[k]['torso'] for k in k_end) - g) * cm:.1f}; feet kept up to"
            f" {', '.join(f'{s} {moved[s][0]:.1f} cm' for s in SIDES)}, knees swung up to"
            f" {', '.join(f'{s} {moved[s][1]:.0f} deg' for s in SIDES)}; legs' lowest skin"
            f" {min(min(r['leg' + s] for s in SIDES) for r in after[ks:]) * cm - g * cm:.1f} cm"
            + (f"; head tilted up to {head[0]:.0f} deg at the neck to rest on it (its lowest skin {head[1]:.1f} cm"
               f" above it before the tilt, {head[2]:.1f} after)" if head else "") + ")")
    rig.cache[f"settle_{act.name}"] = ks
    return note


def _plant_rank(rig, s, rows, ks, cands, normal, p_src, kw):
    """The candidates of _plant_search, best first, as (score, palm centre, long axis), without its head
    test (for a coarse first search)."""
    out = []
    for pc, a in cands:
        r = _plant_search(rig, s, rows, ks, [(pc, a)], normal, True, True, p_src, score=True, **kw)
        out.append((r[4], pc, a))
    out.sort(key=lambda r: r[0])
    return out


def _ground_contact(arm, rig, act, times, beh):
    """Fall: from the moment each hand comes down within beh['ground_near'] metres of the ground after the
    body's impact, it is planted on the ground to the end of the clip: palm down flat, on its back (the way a
    palm that lands facing up lies) or on its little-finger edge. It eases toward its spot while still in the
    air and comes straight down onto it (GROUND_LAND_M), so it lands without sliding. The search scores spots
    and turns near where the clip brings the hand down, frame by frame: the arm reaching with the elbow still
    bent (GROUND_REACH_CAP), the wrist in its range, the hand turned no further than PLANT_TWIST_MAX about the
    forearm, and the arm's real skin (sleeves included) above the ground and out of the head and hair. The best
    few (GROUND_PATH_BEST, and each way's best) are then tried with the arm's whole path from where it starts
    to ease on (_pin_plan: the elbow's swing measured from straight up, changing by GROUND_SWIVEL_RATE a frame
    at most), and the one whose search score and path cost add up least is planted: an arm whose elbow would
    have to swing from one side to the other between the fall and the planted frames can find the ground,
    the head coming down onto the arm or the wrist's range in its way."""
    T = _whole_frames(times)
    rows = _measure_arms(arm, rig, act, T)
    mpu = rig.m_per_unit
    g = rig.ground_z
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    near = beh.get("ground_near", 0.15) / mpu
    n_T = len(T)
    targets, notes, floor = {}, [], {}
    lims = {}
    rests = {}
    pre_cache = {}
    turn_win = {}   # side -> (the first frame the turn eases in, the frame it is over its spot, touchdown), for
    #                 _ground_approach_wrist
    planned = {}    # side -> (targets, _pin_plan) as planted, for the other arm's way down (contact-r5-2)
    for s in SIDES:
        h = rig.hands[s]
        thick = (h.palm_level - h.back_level)
        hp = _hand_points(rig, s)
        P = poses(rig, s)
        relaxed = _posed_hand(rig, s, P["relaxed"])[hp.mine >= 0.5]
        pressed = _posed_hand(rig, s, P["flat_press"])[hp.mine >= 0.5]
        # a hand on its back lies on its lowest back skin in the relaxed shape it lands in (the knuckles and the
        # back of the wrist stand out past the back of the palm): the palm centre stands that far above the
        # ground, half a millimetre off it
        nn = (relaxed - np.array(h.palm_centre)) @ np.array(h.normal)
        back = (float((-nn).max()) if len(nn) else thick) + 0.0005 / mpu
        # touchdown: the first frame the clip's palm comes within GROUND_TOUCH_M of the ground, else the end of
        # its fall (the palm's first lowest point from k0); the hand is planted near where the clip puts it then
        tch = _ground_touch(rig, rows, s, n_T, near)
        if tch is None:
            continue
        k0, kt = tch
        sel = rows[s][kt:min(n_T, kt + 6)]
        down = sum(r["n"].z for r in rows[s][k0:min(n_T, k0 + 6)]) < 0.0
        x = sum(r["pc"].x for r in sel) / len(sel)
        y = sum(r["pc"].y for r in sel) / len(sel)
        a = Vector((sum(r["a"].x for r in sel), sum(r["a"].y for r in sel), 0.0))
        a = a.normalized() if a.length > 1e-6 else Vector((1.0, 0.0, 0.0))
        ks = list(range(kt, n_T, max(1, (n_T - kt) // 8)))
        span = Vector((1.0, 1.0, 1.0)) * (0.45 / mpu)
        bodies = _body_trees(arm, rig, act, T, ks, Vector((x, y, g)) - span, Vector((x, y, g)) + span)
        htrees = _head_trees(arm, rig, act, T, ks)
        hcols = _head_columns(arm, rig, act, T, ks)
        skin = _arm_skin_split(arm, rig, act, T, ks, s)
        ks_c = ks[::2]
        skin_c = ({k: tuple(v[::2] for v in skin[0][k]) for k in ks_c}, skin[1][::2])
        # (2026-11-05, contact-r5-2; behaviour other_arm) the other arm's hand and forearm as planned before this
        # one, on the frames the search measures and the three before touchdown, for the search's head pass
        other_trees = None
        o_done = [o for o in planned if o != s] if beh.get("other_arm", True) else []
        if o_done:
            o = o_done[0]
            tg_o, plan_o, appr_o = planned[o]
            ks_o = sorted(set(ks) | set(range(max(0, kt - 3), kt)))
            sp_o = _arm_skin_split(arm, rig, act, T, ks_o, o, step=1, parts=("hand", "fore"))[0]
            lm_o = _lower_arm_model(arm, rig, o)
            other_trees = {k: _surface_tree(lm_o, _plan_arm_at(arm, rows[o][k], plan_o, k, sp_o[k], o, True,
                                                               appr_o),
                                            np.full(3, -np.inf), np.full(3, np.inf)) for k in ks_o}
        found = []
        arm_z = g + GROUND_ARM_ROOM_M / mpu
        # the way the clip lands the hand (palm down, or on its back) first; on its little-finger edge (thumb up,
        # as a forearm lying on its side rests) or the other way only if it lies much better. Each way: a coarse
        # search over the spot and the hand's turn on the ground (wide: a palm put down flat may need to turn
        # far from the way the clip holds it to keep the forearm from wringing, and the head may lie where the
        # clip puts the hand), then a finer one round the best three
        clip_way = "down" if down else "back"
        rel_r = relaxed - np.array(h.palm_centre)
        nst, step = GROUND_SEARCH[0], GROUND_SEARCH[1] / mpu
        ways = ("down", "back", "edge")
        for way in ways:
            extra = 0.0 if way == clip_way else (GROUND_EDGE_COST if way == "edge" else 300.0)
            shape = pressed if way == "down" else relaxed
            if way == "edge":
                orients = []
                for th in range(0, 360, 45):
                    n_t = Vector((math.cos(math.radians(th)), math.sin(math.radians(th)), 0.0))
                    for a_t in (Vector((0.0, 0.0, 1.0)).cross(n_t), n_t.cross(Vector((0.0, 0.0, 1.0)))):
                        Rt = _axes_to_bone(h, a_t, n_t)
                        if _hand_axes(Rt, h)[1].z > 0.5:
                            # the palm centre stands as high as the relaxed hand's lowest skin lies under it
                            M3 = np.array(Rt @ h.B.to_3x3().inverted())
                            orients.append((n_t, a_t, g - float((rel_r @ M3.T)[:, 2].min())))
            else:
                n_t = Vector((0.0, 0.0, -1.0 if way == "down" else 1.0))
                z = g + (0.0 if way == "down" else back)
                orients = [(n_t, ax, z) for ax in _yawed(a, n_t, GROUND_YAWS)]
            kw = dict(near_m=0.05, reach_cap=GROUND_REACH_CAP, bodies=bodies, flat=way == "down", arm_floor=arm_z,
                      twist_arm=arm, head_cols=hcols, swivel=GROUND_SWIVEL, ext=PLANT_EXTENSION_MAX,
                      lim=GROUND_WRIST.get(way) or None)
            coarse = []
            for n_t in {tuple(o[0]) for o in orients}:
                grp = [(a_t, z) for n_o, a_t, z in orients if tuple(n_o) == n_t]
                cands = [(Vector((x + i * step, y + j * step, z)), a_t) for i in range(-nst, nst + 1)
                         for j in range(-nst, nst + 1) for a_t, z in grp]
                coarse += [(sc, pc, a_t, Vector(n_t)) for sc, pc, a_t in
                           _plant_rank(rig, s, rows, ks_c, cands, Vector(n_t), Vector((x, y, grp[0][1])),
                                       dict(kw, arm_skin=skin_c, swivel_step=16))]
            coarse.sort(key=lambda r: r[0])
            fine = {}
            for sc0, pc0, a0, n0 in coarse[:3]:
                st = 0.02 / mpu
                for yaw in (-30, -15, 0, 15, 30) if way != "edge" else (-20, -10, 0, 10, 20):
                    Rz = Matrix.Rotation(math.radians(yaw), 3, Vector((0.0, 0.0, 1.0)))
                    n_y = Rz @ n0
                    key = tuple(round(v, 6) for v in n_y)
                    fine.setdefault(key, (n_y, []))[1].extend(
                        (pc0 + Vector((i * st, j * st, 0.0)), Rz @ a0) for i in range(-2, 3) for j in range(-2, 3))
            for n_y, cands in fine.values():
                res = _plant_search(rig, s, rows, ks, cands, n_y, True, True, Vector((x, y, cands[0][0].z)),
                                    score=True, head_trees=htrees, hand_pts=shape[::3], arm_skin=skin,
                                    swivel_step=8, hand_room=PLANT_HAND_HEAD_M, other_trees=other_trees, **kw)
                found.append((res[4] + extra, way, n_y) + res[:4])
        ease = beh.get("ease", 6)
        # it eases onto the spot while still in the air, over it GROUND_SETTLE frames before touchdown, and is on
        # it from touchdown; over the last frames before it the spot is GROUND_LAND_M above the ground, so the
        # hand comes straight down onto it (no more than half a centimetre a frame once that near the ground)
        # rather than being drawn along the ground, and does not slide once it is down
        n_land = len(GROUND_LAND_M)
        k_in = max(k0 + 1, kt - GROUND_SETTLE)
        w = _ease_weights(n_T, [(k_in, n_T - 1)], ease=ease)
        lift = [0.0] * n_T
        for k in range(n_T):
            if k < kt:
                lift[k] = GROUND_LAND_M[min(n_land, kt - k) - 1] / mpu
        # it turns to the way it lands from GROUND_TURN_LEAD_S before it comes near the ground, smoothly from the
        # way the clip holds it then, and keeps turning only that way: a hand bracing for the ground does not
        # flip over and back as it comes down
        k1 = k_in
        ka = max(0, k0 - int(round(GROUND_TURN_LEAD_S * fps)))
        q0 = rows[s][ka]["Rb"].to_quaternion()
        waist = {}   # the waist's place on the eased frames, for the bow of the way down (GROUND_BULGE_M)
        if GROUND_BULGE_BONE in arm.pose.bones:
            with _Sampler(arm, act) as Sm:
                for k in range(n_T):
                    if 0.0 < w[k] < 1.0:
                        Sm.at(T[k])
                        waist[k] = arm.pose.bones[GROUND_BULGE_BONE].head.copy()

        def landing(cand, bulge=0.0, bway="out"):
            """A candidate planting's (targets, floor, way, palm centre, long axis, palm normal); bulge: metres the
            way onto the spot bows out from the body at its middle (GROUND_BULGE_M), bway which way
            (GROUND_BULGE_WAYS)."""
            _, way, n_t, pc, a_t = cand[:5]
            down = way == "down"
            if down:
                pc, a_t, n_t = _press_pose(rig, s, a_t, n_t, pc)
            qp = _axes_to_bone(h, a_t, n_t).to_quaternion()
            if q0.dot(qp) < 0.0:
                qp.negate()
            tg = []
            for k in range(n_T):
                if k < ka:
                    dk = ka - k
                    wr, q = (0.5 + 0.5 * math.cos(math.pi * dk / 4.0) if dk < 4 else 0.0), q0
                else:
                    wr, q = 1.0, (q0.slerp(qp, _smoothstep(float(ka), float(k1), float(k))) if k < k1 else qp)
                if max(w[k], wr) <= 0.0:
                    tg.append(None)
                    continue
                a_k, _, n_k = _hand_axes(q.to_matrix(), h)
                pk = pc + Vector((0.0, 0.0, lift[k]))
                if bulge > 0.0 and 0.0 < w[k] < 1.0 and k in waist:
                    # level, away from the waist (or up, or halfway: bway): _pin_plan takes the clip's palm w of
                    # the way to this spot, so the hand passes 4w(1-w) x bulge out from the straight way
                    out_d = rows[s][k]["pc"].lerp(pk, w[k]) - waist[k]
                    out_d.z = 0.0
                    out_d = out_d.normalized() if out_d.length > 1e-9 else Vector((0.0, 0.0, 0.0))
                    up_d = Vector((0.0, 0.0, 1.0))
                    dvec = (out_d if bway == "out" else up_d if bway == "up" else (out_d + up_d).normalized())
                    if dvec.length > 1e-9:
                        pk = pk + dvec * (bulge / mpu * 4.0 * (1.0 - w[k]))
                tg.append((w[k], pk, n_k, a_k, wr))
            # the skin it lands with (fingers flat palm down, relaxed on its back or edge) stays out of the
            # ground while it eases on; palm down, the soft middle of the palm may flatten into it as
            # _press_pose allows
            fl = (g - (PRESS_COMPRESS_M / mpu if down else 0.0), pressed if down else relaxed)
            return tg, fl, way, pc, a_t, n_t

        # the search scores each planting frame by frame, each frame with its own best elbow swing; the best
        # few are then tried with the arm's whole path from where it starts to ease on (_pin_plan: the swing
        # changing smoothly, by GROUND_SWIVEL_RATE a frame at most), which the landing needs most: an arm whose
        # elbow must swing from one side to the other between the fall and the planted frames may find its
        # way blocked by the ground and the head lying on the arm, or by the wrist's range
        # (2026-11-05, contact-r5-2; behaviour other_arm) the other arm's hand and forearm, as planned before this
        # one, is an obstacle: a planting whose hand would lie in it, or whose way down passes through it, costs
        # GROUND_OTHER_COST a millimetre (the hand's skin in the shapes the ground mode gives it on the way down:
        # open while it moves fast, flat as it comes down onto the ground)
        other = (next(((o, *planned[o]) for o in planned if o != s), None) if beh.get("other_arm", True)
                 else None)
        # the shapes the ground mode's blend gives the hand on the way down (_mode_weights: relaxed toward open
        # as it moves fast, then toward flat_press as it comes down, the press floors with it): the ends and the
        # blends between them, since a blend of joint angles carries the thumb off the straight line between the
        # ends (2026-11-05, contact-r5-2: Skywright's right thumb at f52, part way to the flat hand, went 5.6 mm
        # deeper into his left forearm than any of the three ends the plan tested)
        shp = []
        for wo_, wf_ in GROUND_PLAN_BLENDS:
            pose_ = _limit(_blend(_blend(P["relaxed"], P["open"], wo_), P["flat_press"], wf_), pressure=wf_)
            shp.append(_posed_hand(rig, s, pose_)[hp.mine >= 0.5][::2])
        shp = tuple(shp)
        best_c = None
        ranked = sorted(found, key=lambda r: r[0])
        tried = ranked[:GROUND_PATH_BEST]
        for wy in ways:   # and each way's best (a way the search ranks lower may have the smoother path)
            first = next((r for r in ranked if r[1] == wy), None)
            if first is not None and all(first is not r for r in tried):
                tried.append(first)
        win_s = (max(0, ka - 4), k1)   # the frames _ground_approach_wrist turns the hand over (turn_win below)

        def try_plan(cand, bulge=0.0, bway="out"):
            tg, fl, *_ = landing(cand, bulge, bway)
            lie = (fl[1][::2],)   # the shape it lies in once down (flat palm down, else relaxed)
            lim_c = GROUND_WRIST.get(cand[1]) or None
            rest_c = {s: g + GROUND_ARM_REST_M / mpu} if cand[1] in GROUND_REST_WAYS else {}
            plan = _pin_plan(arm, rig, act, T, rows, s, tg, True, True, floor={s: fl}, swivel=GROUND_SWIVEL,
                             arm_floor={s: arm_z}, twist_arm=arm, arm_skin=True, rate=GROUND_SWIVEL_RATE,
                             full=True, head=True, pre=pre_cache, ext=PLANT_EXTENSION_MAX,
                             held_rate=GROUND_HELD_RATE, lim=lim_c, arm_rest=rest_c)
            # the hand turns the approach pass will make on this plan (the other arm's test sees them)
            appr = _plan_approach(rig, rows, s, plan, True, win_s, fl)
            return tg, plan, lim_c, appr, lie

        for cand in tried:
            tg, plan, lim_c, appr, lie = try_plan(cand)
            ex = max(_plan_excess(rig, rows, s, plan, True, True, PLANT_EXTENSION_MAX, lim_c), default=0.0)
            tot = cand[0] + plan[5] + GROUND_PATH_EXCESS[1] * max(0.0, ex - GROUND_PATH_EXCESS[0]) ** 2
            if other is not None:
                od = _plan_other_depth(arm, rig, act, T, rows, s, tg, plan, True, other, pre=pre_cache, shapes=shp,
                                       lying=True, appr=appr, lying_shapes=lie)[0]
                tot += GROUND_OTHER_COST * 1000.0 * max(0.0, od - PLANT_OTHER_TOL_M)
            if best_c is None or tot < best_c[0]:
                best_c = (tot, cand, tg, plan, appr, lie)
        cand = best_c[1]
        worst, ratio = cand[5], cand[6]
        # the way down onto the spot bows out from the body by the least that keeps the sleeve's end out of it
        # (the keep-out passes leave a planting hand's frames alone), and (2026-11-05, contact-r5-2; behaviour
        # other_arm) the hand and sleeve end PLANT_OTHER_ROOM_M off the other arm's hand and forearm as that arm
        # was planned before it

        def depths(tg_, plan_, appr_, lie_):
            d = _plan_body_depth(arm, rig, act, T, rows, s, tg_, plan_, True, pre=pre_cache)
            od = (_plan_other_depth(arm, rig, act, T, rows, s, tg_, plan_, True, other, pre=pre_cache, shapes=shp,
                                    lying=True, appr=appr_, lying_shapes=lie_) if other is not None else (0.0, None))
            return d, od

        def excess(d, od):
            return max(0.0, d[0] - PLANT_BODY_TOL_M) + max(0.0, od[0] - PLANT_OTHER_TOL_M)

        bulge, bway = 0.0, "out"
        (d0, k_d), (o0, k_o) = depths(best_c[2], best_c[3], best_c[4], best_c[5])
        d_b, o_b, plan_f, appr_f = d0, o0, best_c[3], best_c[4]
        if excess((d0, k_d), (o0, k_o)) > 0.0:
            best_b = (excess((d0, k_d), (o0, k_o)), 0.0, "out", d0, o0, best_c[3], best_c[4])
            done = False
            for b in GROUND_BULGE_M:
                for bw in (GROUND_BULGE_WAYS if other is not None else ("out",)):
                    tg_b, plan_b, _, appr_b, lie_b = try_plan(cand, b, bw)
                    db, ob = depths(tg_b, plan_b, appr_b, lie_b)
                    e_b = excess(db, ob)
                    if e_b < best_b[0] - 1e-9:
                        best_b = (e_b, b, bw, db[0], ob[0], plan_b, appr_b)
                    if e_b <= 0.0:
                        done = True
                        break
                if done:
                    break
            _e, bulge, bway, d_b, o_b, plan_f, appr_f = best_b
        tg, floor[s], way, pc, a_t, n_t = landing(cand, bulge, bway)
        planned[s] = (tg, plan_f, appr_f)
        targets[s] = tg
        turn_win[s] = (max(0, ka - 4), k1, kt)   # from the first frame landing() eases the turn in over
        lims[s] = GROUND_WRIST.get(way) or None
        if way in GROUND_REST_WAYS:
            rests[s] = g + GROUND_ARM_REST_M / mpu
        moved = (pc - Vector((x, y, pc.z))).length * mpu * 100
        bow = (f"; on the way down its sleeve's end went {d0 * 1000:.1f} mm into the body"
               + (f" at f{T[k_d]:g}" if k_d is not None else "")
               + (f" and its skin {o0 * 1000:.1f} mm into the {PLANT_OTHER_ROOM_M * 1000:g} mm of room round the"
                  f" other arm" + (f" at f{T[k_o]:g}" if k_o is not None else "") if other is not None else "")
               + f", so the way bows {bway} {bulge * 100:.1f} cm ({d_b * 1000:.1f}"
               + (f" and {o_b * 1000:.1f}" if other is not None else "") + " mm left)" if bulge > 0.0 else
               (f"; on the way down its sleeve's end goes {d0 * 1000:.1f} mm into the body at f{T[k_d]:g}"
                if d0 > PLANT_BODY_TOL_M else "")
               + (f"; its skin comes {o0 * 1000:.1f} mm into the room round the other arm at f{T[k_o]:g}"
                  if other is not None and o0 > PLANT_OTHER_TOL_M else ""))
        notes.append(f"{s} lands at f{T[kt]:g} {GROUND_WAYS[way]}, {moved:.0f} cm from where"
                     f" the clip brings it down (arm at most {ratio * 100:.0f}% of its length, wrist up to"
                     f" {worst:.0f} deg beyond its range{bow})")
    rig.cache[f"ground_planned_{act.name}"] = (planned, rows, T)   # (2026-11-05) the plans, for checks and probes
    if not targets:
        return "no ground contact found"
    planted = _pin(arm, rig, act, T, targets, press=True, soft=True, floor=floor, swivel=GROUND_SWIVEL,
                   arm_floor={s: g + GROUND_ARM_ROOM_M / mpu for s in targets}, twist_arm=arm, arm_skin=True,
                   rate=GROUND_SWIVEL_RATE, full=True, head=True, pre=pre_cache, ext=PLANT_EXTENSION_MAX,
                   held_rate=GROUND_HELD_RATE, lim=lims, arm_rest=rests)
    _set_planted(rig, act, T, times, planted)
    rig.cache[f"ground_rest_{act.name}"] = sorted(rests)   # for _ground_forearm_rest
    rig.cache[f"ground_turn_{act.name}"] = turn_win        # for _ground_approach_wrist
    rig.cache[f"ground_floor_{act.name}"] = {s_: floor[s_] for s_ in turn_win if s_ in floor}   # and the shape it lands
    held = {s: sum(1 for v in planted[s] if v > 0.5) for s in planted}
    return ("hands planted on the ground (" + "; ".join(notes) + "; frames really on it: "
            + ", ".join(f"{s} {c}" for s, c in sorted(held.items())) + _heel_note(rig, act) + ")")


def _clap_face(arm, rig, act, times, cyclic, fps):
    """Clapping palms face each other: at each clap (a closest approach of the two palms) both hands are
    turned and moved so the palm normals oppose along the line between the palms and the palm centres meet
    there, fingers lined up, easing in and out over the clap window. _clap_meet then closes what is left of
    the skin gap. Between claps that follow each other within CLAP_KEEP_S the hands stay turned toward each
    other, the turn easing from one clap's to the next, so they part and meet again square to each other instead
    of turning in and out at every clap. Returns (claps, worst palm angle before and after, per frame the share
    the palms are pinned together) or None."""
    T = _whole_frames(times)
    rows = _measure_arms(arm, rig, act, T)
    n = len(T)
    hs = (rig.hands["L"].span + rig.hands["R"].span) / 2
    d = [(rows["L"][k]["pc"] - rows["R"][k]["pc"]).length for k in range(n)]
    m = n - 1 if cyclic else n
    cand = [k for k in range(m) if d[k] < CLAP_FIND * hs
            and d[k] <= (d[k - 1] if k > 0 else (d[m - 1] if cyclic else d[k]))
            and d[k] <= (d[k + 1] if k + 1 < n else d[k])]
    win = max(2.0, CLAP_WINDOW_S * fps)
    claps = []
    for k in sorted(cand, key=lambda k: d[k]):
        if all(min(abs(k - j), (m - abs(k - j)) if cyclic else 1e9) > 0.5 * win for j in claps):
            claps.append(k)
    claps.sort()
    if not claps:
        return None
    gap = CLAP_GAP_M / rig.m_per_unit
    targets = {s: [None] * n for s in SIDES}
    pos = {s: [None] * n for s in SIDES}   # per frame: (share pinned, palm centre) from the nearest clap
    turns = []                             # per clap: each hand's turn there on top of the clip's own rotation
    before = []
    for i, k in enumerate(claps):
        L, R = rows["L"][k], rows["R"][k]
        u = (R["pc"] - L["pc"]).normalized()
        before.append(math.degrees(L["n"].angle(-R["n"])))
        a_sum = (L["a"] + R["a"])
        M = (L["pc"] + R["pc"]) / 2
        z = Vector((0.0, 0.0, 1.0))
        fw = z.cross(u)
        fw = fw.normalized() if fw.length > 1e-6 else _any_square(u)

        def setup(x):
            """(meeting plane's normal, fingers' direction) for x = (turn about the vertical, turn about the
            forward axis, the fingers' turn about the normal), degrees."""
            uu = Matrix.Rotation(math.radians(x[0]), 3, z) @ Matrix.Rotation(math.radians(x[1]), 3, fw) @ u
            a0 = a_sum - uu * a_sum.dot(uu)
            a0 = a0.normalized() if a0.length > 1e-6 else _any_square(uu)
            return uu, Matrix.Rotation(math.radians(x[2]), 3, uu) @ a0

        def judge(x):
            uu, a_try = setup(x)
            c = 0.02 * (x[0] ** 2 + x[1] ** 2 + x[2] ** 2)
            flex = {}
            for s, sign in (("L", -1.0), ("R", 1.0)):
                h = rig.hands[s]
                pc, a_h, n_h = _press_pose(rig, s, a_try, uu * (-sign), M + uu * (sign * 0.5 * gap), hard=True,
                                           lvl=_clap_level(rig, s), lean=_clap_fit(rig, s)[0])
                Rt = _axes_to_bone(h, a_h, n_h)
                row = rows[s][k]
                Tw = _wrist_from_palm(h, Rt, pc)
                psi, cw = _best_swivel(row["S"], row["E"], Tw, Rt, h, row["L1"], row["L2"], False, True,
                                       limit=CLAP_SWIVEL, step=6.0, ext=CLAP_EXT)
                c += cw
                E, Wc = _elbow(row["S"], Tw, row["E"], row["L1"], row["L2"], math.radians(psi), True)
                flex[s] = _wrist_angles((Wc - E).normalized(), *_hand_axes(Rt, h))[1]
            # both wrists share the turn: neither bent back much further than the other
            return c + max(0.0, abs(flex["L"] - flex["R"]) - CLAP_EXT_DIFF) ** 2

        # the plane and the fingers' direction that bend both wrists least (each turn costs a little): a
        # search along each turn in steps of 10, 5 and 2.5 degrees
        x, cx = [0.0, 0.0, 0.0], judge([0.0, 0.0, 0.0])
        lims = (CLAP_TURN, CLAP_TURN, 45.0)
        for st in (10.0, 5.0, 2.5):
            moved = True
            while moved:
                moved = False
                for j in range(3):
                    for sg in (1.0, -1.0):
                        y = list(x)
                        y[j] = _clamp(y[j] + sg * st, -lims[j], lims[j])
                        if y == x:
                            continue
                        cy = judge(y)
                        if cy < cx - 1e-9:
                            x, cx, moved = y, cy, True
        u, a = setup(x)
        plant = {s: _press_pose(rig, s, a, u * (-sign), M + u * (sign * 0.5 * gap), hard=True,
                                lvl=_clap_level(rig, s), lean=_clap_fit(rig, s)[0])
                 for s, sign in (("L", -1.0), ("R", 1.0))}
        turns.append({s: (_axes_to_bone(rig.hands[s], plant[s][1], plant[s][2]) @ rows[s][k]["Rb"].inverted())
                      .to_quaternion() for s in SIDES})
        others = [abs(k - j) for j in claps if j != k]
        span = max(1.0, min([win] + [0.5 * x for x in others]) - 0.5)
        for kk in range(n):
            dk = abs(kk - k)
            if cyclic:
                dk = min(dk, m - dk)
            if dk <= 0.5:
                w = 1.0
            elif dk < 0.5 + span:
                w = math.cos(0.5 * math.pi * (dk - 0.5) / span) ** 2
            else:
                continue
            for s in SIDES:
                cur = pos[s][kk]
                if cur is None or cur[0] < w:
                    pos[s][kk] = (w, plant[s][0])
    keep = CLAP_KEEP_S * fps
    ease = max(1.0, CLAP_TURN_EASE_S * fps)
    for s in SIDES:
        h = rig.hands[s]
        for kk in range(n):
            back = [((kk - k) % m if cyclic else kk - k, j) for j, k in enumerate(claps)]
            ahead = [((k - kk) % m if cyclic else k - kk, j) for j, k in enumerate(claps)]
            prev = min((b for b in back if b[0] >= 0), default=None)
            nxt = min((b for b in ahead if b[0] >= 0), default=None)
            if prev is not None and nxt is not None and prev[0] + nxt[0] <= keep:
                tot = prev[0] + nxt[0]
                q1, q2 = turns[prev[1]][s], turns[nxt[1]][s].copy()
                if q1.dot(q2) < 0.0:
                    q2.negate()
                q = q1.slerp(q2, _smoothstep(0.0, 1.0, prev[0] / tot)) if tot > 0 else q1
                wr = 1.0
            else:
                near = min(b for b in (prev, nxt) if b is not None)
                q = turns[near[1]][s]
                dk = near[0]
                wr = 1.0 if dk <= 0.5 else (math.cos(0.5 * math.pi * (dk - 0.5) / ease) ** 2
                                            if dk < 0.5 + ease else 0.0)
            w, pc = pos[s][kk] if pos[s][kk] is not None else (0.0, rows[s][kk]["pc"])
            if max(w, wr) <= 1e-4:
                continue
            a_t, _, n_t = _hand_axes(q.to_matrix() @ rows[s][kk]["Rb"], h)
            targets[s][kk] = (w, pc, n_t, a_t, wr)
    _pin(arm, rig, act, T, targets, press=False, soft=True, swivel=CLAP_SWIVEL, ext=CLAP_EXT, cyclic=cyclic)
    after = []
    rows2 = _measure_arms(arm, rig, act, [T[k] for k in claps])
    for j in range(len(claps)):
        after.append(math.degrees(rows2["L"][j]["n"].angle(-rows2["R"][j]["n"])))
    weights = [max((targets[s][k][0] if targets[s][k] else 0.0) for s in SIDES) for k in range(n)]
    return len(claps), max(before), max(after), weights


def _relax_radial(rig, row, relaxed):
    """The radial bend a hand may keep: RELAX_RADIAL for a relaxed hand hanging well below its shoulder,
    easing to WRIST_LIM's as it rises toward the shoulder; WRIST_LIM's for any other hand."""
    if not relaxed:
        return None
    dz = (row["pc"].z - row["S"].z) / rig.height_units
    return RELAX_RADIAL + (WRIST_LIM["radial"] - RELAX_RADIAL) * _smoothstep(-0.2, -0.05, dz)


def _wrist_pass(arm, rig, act, times, cyclic, skip=None, relaxed=None, swivel=None, ext=None):
    """Keep every wrist inside its natural range (WRIST_LIM): where a hand bends too far against its forearm
    (the body clips' own wrists reach 40-60 deg sideways), the elbow swings about the shoulder-to-wrist line
    to where the forearm lines up with the hand, keeping the hand exactly where it was, and the hand itself
    turns (at most WRIST_HAND_MAX) for what the swing leaves. The swing is chosen for the whole clip at once
    (_swivel_path: it changes by at most SWIVEL_RATE a frame, so an elbow never flaps out and back), each
    degree of hand turn costing WRIST_TURN_COST (a free hand's less, WRIST_TURN_COST_FREE: it holds nothing,
    so it turns before the elbow swings far from the clip's). skip: {side: per-T flags} frames left alone (a
    planted hand). relaxed: {side: True} for hands in a relaxed mode, whose hanging hands also come toward a
    neutral sideways bend (_relax_radial) and which may turn further themselves (WRIST_FREE_MAX). swivel: the
    most the elbow may swing (default SWIVEL_MAX); ext: the most a wrist may bend back (default WRIST_LIM's).
    Returns {side: (worst before, worst after)}."""
    T = _whole_frames(times)
    rows = _measure_arms(arm, rig, act, T)
    n = len(T)
    plan, report = {}, {}
    lim = SWIVEL_MAX if swivel is None else swivel
    for s in SIDES:
        h = rig.hands[s]
        free = bool(relaxed and relaxed.get(s))
        turn_max = WRIST_FREE_MAX if free else WRIST_HAND_MAX
        alpha = WRIST_TURN_COST_FREE if free else WRIST_TURN_COST
        worst0, fixed, rads = 0.0, {}, []
        for k, row in enumerate(rows[s]):
            rad = _relax_radial(rig, row, free)
            rads.append(rad)
            if skip and skip.get(s) and skip[s][k]:
                fixed[k] = 0.0
                continue
            f = (row["W"] - row["E"]).normalized()
            worst0 = max(worst0, _wrist_cost(f, row["a"], row["r"], row["n"], False, rad, ext))
        if worst0 < 1e-6:
            continue

        def cost_at(k, psi, rs=rows[s], rads=rads, turn_max=turn_max, alpha=alpha):
            row = rs[k]
            E, Wc = _elbow(row["S"], row["W"], row["E"], row["L1"], row["L2"], math.radians(psi), False)
            e = math.sqrt(_wrist_cost((Wc - E).normalized(), row["a"], row["r"], row["n"], False, rads[k], ext))
            t = min(e, turn_max)
            return alpha * t * t + (e - t) ** 2 + 0.01 * psi * psi

        psis = _swivel_path(cost_at, n, lim, cyclic, fixed=fixed)
        turns = [Vector()] * n
        for k, row in enumerate(rows[s]):
            if k in fixed:
                continue
            E, Wc = _elbow(row["S"], row["W"], row["E"], row["L1"], row["L2"], math.radians(psis[k]), False)
            if _wrist_cost((Wc - E).normalized(), row["a"], row["r"], row["n"], False, rads[k], ext) > 1e-6:
                Rb2 = _clamp_wrist((Wc - E).normalized(), row["Rb"], h, False, turn_max, rads[k], ext)
                q = (Rb2 @ row["Rb"].transposed()).to_quaternion()
                turns[k] = q.axis * q.angle if q.angle > 1e-9 else Vector()

        def ease(vals, zero):
            out = list(vals)
            for _ in range(3):
                nxt = []
                for i in range(n):
                    a_ = out[(i - 1) % (n - 1)] if cyclic else out[max(0, i - 1)]
                    b_ = out[(i + 1) % (n - 1)] if cyclic else out[min(n - 1, i + 1)]
                    nxt.append(a_ * 0.25 + out[i] * 0.5 + b_ * 0.25)
                # never below what a frame itself needs: the smoothed value is only kept where it is larger
                out = [x if (abs(x) if not isinstance(x, Vector) else x.length) >= (abs(v) if not isinstance(v, Vector) else v.length) else v
                       for x, v in zip(nxt, vals)]
            if cyclic:
                out[-1] = out[0]
            return out

        # a frame left alone (a planted hand) keeps its hand as it is: the easing must not carry its free
        # neighbours' turns onto it (it would tip a hand planted on a ledge or the ground into it)
        plan[s] = (psis, [Vector() if k in fixed else v for k, v in enumerate(ease(turns, Vector()))])
        report[s] = math.sqrt(worst0)

    def solve(k, s, Mu, Ml, Mh):
        psis, turns = plan[s]
        if abs(psis[k]) < 1e-6 and turns[k].length < 1e-9:
            return None
        row = rows[s][k]
        E, Wc = _elbow(row["S"], row["W"], row["E"], row["L1"], row["L2"], math.radians(psis[k]), False)
        R = row["Rb"]
        if turns[k].length > 1e-9:
            R = Matrix.Rotation(turns[k].length, 3, turns[k].normalized()) @ R
        return E, Wc, R

    if plan:
        _arm_pass(arm, act, T, solve, sides=list(plan))
    rows2 = _measure_arms(arm, rig, act, T)
    out = {}
    for s in report:
        worst1 = 0.0
        for k, row in enumerate(rows2[s]):
            if skip and skip.get(s) and skip[s][k]:
                continue
            rad = _relax_radial(rig, row, bool(relaxed and relaxed.get(s)))
            worst1 = max(worst1, _wrist_cost((row["W"] - row["E"]).normalized(), row["a"], row["r"], row["n"], False,
                                             rad, ext))
        out[s] = (report[s], math.sqrt(worst1))
    return out


# (2026-11-05, anat-r3-8) a wrist the behaviour asks to drift (wrist_drift={side: (flexion, sideways)} degrees at
# most either way) bends that little, slowly, over about WRIST_DRIFT_S seconds a swing (each part its own period,
# the flexion's made of two), looping with a looping clip
WRIST_DRIFT_S = (3.8, 5.0, 2.3)


def _wrist_drift(arm, rig, act, times, cyclic, drift):
    """Turn each listed hand about its wrist by a slow drift: flexion (about the hand's thumb-side axis) up to
    drift[side][0] degrees either way, sideways (about the palm normal) up to drift[side][1], the elbow and
    wrist staying where they are. Periodic over the clip when it loops. Returns a note or None."""
    T = _whole_frames(times)
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    dur = (T[-1] - T[0]) / fps
    if dur <= 0.0 or len(T) < 3:
        return None
    ks = [max(1, round(dur / p)) for p in WRIST_DRIFT_S] if cyclic else None
    plan = {}
    for s, amp in sorted(drift.items()):
        if s not in rig.hands:
            continue
        a_f, a_d = amp
        ph = [2.0 * math.pi * _hash01("wrist_drift", s, j) for j in range(3)]
        vals = []
        for t in T:
            x = (t - T[0]) / fps
            w = [2.0 * math.pi * (k_ * x / dur if cyclic else x / p) for k_, p in zip(ks or [0, 0, 0], WRIST_DRIFT_S)]
            fl = a_f * (0.7 * math.sin(w[0] + ph[0]) + 0.3 * math.sin(w[2] + ph[2]))
            dv = a_d * math.sin(w[1] + ph[1])
            vals.append((fl, dv))
        if cyclic:
            vals[-1] = vals[0]
        plan[s] = vals
    if not plan:
        return None

    def solve(k, side, Mu, Ml, Mh):
        if side not in plan:
            return None
        fl, dv = plan[side][k]
        R = Mh.to_3x3()
        _a, r, n = _hand_axes(R, rig.hands[side])
        D = Matrix.Rotation(math.radians(fl), 3, r) @ Matrix.Rotation(math.radians(dv), 3, n)
        return Ml.translation.copy(), Mh.translation.copy(), D @ R

    _arm_pass(arm, act, T, solve, sides=sorted(plan))
    return "wrist drift: " + ", ".join(f"{s} up to {a:g} deg toward the palm or back and {b:g} sideways, slowly"
                                       for s, (a, b) in sorted(drift.items()) if s in plan)


# (2026-11-05, anat-r5-3, anat-r5-4) A free wrist's bend (_wrist_angles' flexion and sideways bend) changes its rate
# by at most WRIST_JERK_MAX degrees a frame (|x[k] - (x[k-1] + x[k+1]) / 2|, FINGER_JERK_MAX's test on the hand
# bones): wrist_motion_check fails a clip whose smoothing pass ran (no contact, not a clap) and left one over it.
# _smooth_wrists aims under WRIST_JERK_AIM, spreading each jerk over the frames round it.
WRIST_JERK_MAX = 4.0
WRIST_JERK_AIM = 3.0
WRIST_JERK_ITERS = 600


def _wrist_jerks(x, cyclic):
    """Second differences x[k] - (x[k-1] + x[k+1]) / 2 of a series (wrapped round a looping clip, whose last
    value is its first; 0 at a one-shot clip's ends)."""
    n = len(x)
    out = [0.0 * x[0] for _ in range(n)] if n else []
    for k in range(n):
        if 0 < k < n - 1:
            a, b = x[k - 1], x[k + 1]
        elif cyclic and n > 3:
            a, b = x[n - 2], x[1]
        else:
            continue
        out[k] = x[k] - 0.5 * (a + b)
    return out


def _smooth_wrists(arm, rig, act, times, cyclic, skip=None):
    """Spread every jerk of a free wrist (a hand bone's turn against its forearm whose rate changes by more than
    WRIST_JERK_AIM degrees in a frame) over the frames round it: the hand bone's rotation (its own, against
    the forearm) at the whole frames is eased, frame by frame where it jerks, halfway toward its neighbours'
    mean, until no free frame is over it (at most WRIST_JERK_ITERS rounds). skip: {side: per-T flags} frames
    left as they are (a planted or clapping hand). Writes the hand bones' keys. Returns a note or None."""
    T = _whole_frames(times)
    n = len(T)
    if n < 5:
        return None
    cb = _ensure_channelbag(arm, act)
    whole = [k for k, t in enumerate(T) if abs(t - round(t)) < 1e-6]
    if len(whole) < 5:
        return None
    lim = WRIST_JERK_AIM
    notes = []
    for s in SIDES:
        hd = f"{s}_Hand"
        qs = _read_quats(cb, hd, T)
        if qs is None:
            continue
        for i in range(1, n):
            if qs[i].dot(qs[i - 1]) < 0.0:
                qs[i] = -qs[i]
        ref = qs[whole[0]].copy()
        X0 = np.array([list(_rotvec(ref.inverted() @ qs[k])) for k in whole])   # degrees
        X = X0.copy()
        m = len(whole)
        free = [not (skip and skip.get(s) and skip[s][k]) for k in whole]
        jerk0 = max((float(np.linalg.norm(v)) for v, f in zip(_wrist_jerks(list(X), cyclic), free) if f),
                    default=0.0)
        if jerk0 <= lim:
            continue
        for _ in range(WRIST_JERK_ITERS):
            D = np.array(_wrist_jerks(list(X), cyclic))
            mags = np.linalg.norm(D, axis=1)
            bad = [k for k in range(m) if free[k] and mags[k] > lim]
            if not bad:
                break
            for k in bad:
                X[k] = X[k] - 0.5 * D[k]
                if cyclic and k == 0:
                    X[m - 1] = X[0]
                elif cyclic and k == m - 1:
                    X[0] = X[m - 1]
        jerk1 = max((float(np.linalg.norm(v)) for v, f in zip(_wrist_jerks(list(X), cyclic), free) if f),
                    default=0.0)
        moved = float(np.linalg.norm(X - X0, axis=1).max())
        # back to rotations at every key time: the change at the whole frames, eased between them
        dX = X - X0
        wf = [T[k] for k in whole]
        new = []
        for k, t in enumerate(T):
            d = np.array([np.interp(t, wf, dX[:, j]) for j in range(3)])
            v = Vector(list(X0[whole.index(k)] + dX[whole.index(k)])) if k in whole else None
            if v is None:
                base = _rotvec(ref.inverted() @ qs[k])
                v = Vector(list(np.array(list(base)) + d))
            ang = v.length
            q = Quaternion(v.normalized(), math.radians(ang)) if ang > 1e-9 else Quaternion()
            new.append(ref @ q)
        _write_quat_keys(cb, hd, T, new)
        notes.append(f"{s} {jerk0:.1f} -> {jerk1:.1f} deg (the hand turned up to {moved:.1f} deg)")
    if not notes:
        return None
    return ("free wrists' jerks spread out (the most a wrist's rate changes in a frame: " + ", ".join(notes) + ")")


def wrist_motion_check(arm, action, rig=None):
    """Each wrist's bend over the whole frames of `action` (_wrist_angles: flexion and sideways bend against the
    forearm): the largest second difference |x[k] - (x[k-1] + x[k+1]) / 2| on frames where the hand is free (no
    contact or clap holds it, as apply() left them) and on every frame, wrapped round a looping clip.
    {side: dict(free=(deg, frame, "flex"|"dev", frames over WRIST_JERK_MAX), all=(deg, frame), smoothed=bool)}
    (2026-11-05, anat-r5-3, anat-r5-4)."""
    rig = rig or analyze(arm, verbose=False)
    times = _key_times(action)
    F = [float(f) for f in range(math.ceil(times[0]), math.floor(times[-1]) + 1)] if times else []
    if len(F) < 3:
        return {}
    rows = _measure_arms(arm, rig, action, F)
    Tw = _whole_frames(times)
    freeT = rig.cache.get(f"wrist_free_{action.name}") or {}
    smooth = bool(rig.cache.get(f"wrist_smooth_{action.name}", False))
    out = {}
    for s in SIDES:
        if s not in rig.hands:
            continue
        ser = [_wrist_angles((r["W"] - r["E"]).normalized(), r["a"], r["r"], r["n"]) for r in rows[s]]
        cyc = abs(ser[0][0] - ser[-1][0]) < 0.05 and abs(ser[0][1] - ser[-1][1]) < 0.05
        fl = freeT.get(s)
        fmap = dict(zip([round(t, 3) for t in Tw], fl)) if fl is not None and len(fl) == len(Tw) else {}
        free = [fmap.get(round(f, 3), True) for f in F]
        best_f, best_a, cnt = (0.0, None, ""), (0.0, None), 0
        for j, lab in ((1, "flex"), (0, "dev")):
            D = _wrist_jerks([x[j] for x in ser], cyc)
            for k, v in enumerate(D):
                a = abs(v)
                if a > best_a[0]:
                    best_a = (a, F[k])
                if free[k]:
                    if a > WRIST_JERK_MAX:
                        cnt += 1
                    if a > best_f[0]:
                        best_f = (a, F[k], lab)
        out[s] = dict(free=(round(best_f[0], 2), best_f[1], best_f[2], cnt), all=(round(best_a[0], 2), best_a[1]),
                      smoothed=smooth)
    return out


WRIST_FLEX_BONES = ("Forearm", "Hand", "Mid1", "Index1", "Pinky1", "Thumb3")


def _flex_series(arm, act, times):
    """Each hand's bend toward the palm (degrees, as _bend_back takes it, from its rest bend) at the key times:
    {side: [degrees]}."""
    sides = [s for s in SIDES if all(f"{s}_{n}" in arm.pose.bones for n in WRIST_FLEX_BONES)]
    base = {s: _bend_back(arm, s, rest=True) for s in sides}
    out = {s: [] for s in sides}
    with _Sampler(arm, act) as S:
        for t in times:
            S.at(t)
            for s in sides:
                out[s].append(_bend_back(arm, s) - base[s])
    return out


def _damp_wrist_flex(arm, rig, act, times, share, neutral, src=None, even=None):
    """Free wrists flapping in a clip (a jump's arm pumps): each hand's bend toward the palm or the back of the
    hand (as _bend_back takes it, from its rest bend) is brought to neutral + share x (the clip's own bend -
    neutral) degrees at every key time (src: (times, _flex_series) of the clip as it came; default its bend
    now), the hand turning about the axis across its knuckles through the wrist: the swing keeps its timing
    (the hand still trails the forearm) at `share` of its size, about a slightly palm-ward rest. Returns a
    note or None.
    even=(mean, half) (2026-11-02, anat-r2-4: Tripo's run holds the right wrist bent back about 20 deg more than
    the left, both characters): instead, each wrist's own swing is moved to centre on `mean` degrees and scaled
    down, where it is wider, to `half` degrees either way of it, so the two wrists swing alike about the same
    bend, keeping their own timing."""
    cb = _ensure_channelbag(arm, act)
    notes = []
    for s in SIDES:
        if any(f"{s}_{n}" not in arm.pose.bones for n in WRIST_FLEX_BONES):
            continue
        if src is not None and s not in src[1]:
            continue
        hn = f"{s}_Hand"
        base = _bend_back(arm, s, rest=True)
        old = _read_quats(cb, hn, times)
        if old is None:
            old = [arm.pose.bones[hn].rotation_quaternion.copy() for _ in times]
        new = list(old)
        seen = []
        if even is not None and src is not None:
            ser = np.array(src[1][s], dtype=float)
            mid = 0.5 * (float(ser.max()) + float(ser.min()))
            half = 0.5 * (float(ser.max()) - float(ser.min()))
            sh_e = 1.0 if half <= even[1] else even[1] / half
        with _Sampler(arm, act) as S:
            for m, t in enumerate(times):
                S.at(t)
                P = arm.pose.bones
                w = P[hn].head.copy()
                fax = (w - P[f"{s}_Forearm"].head).normalized()
                hax = (P[f"{s}_Mid1"].head - w).normalized()
                across = P[f"{s}_Index1"].head - P[f"{s}_Pinky1"].head
                across = (across - hax * across.dot(hax)).normalized()
                n = hax.cross(across).normalized()
                if (P[f"{s}_Thumb3"].head - w).dot(n) < 0:
                    n = -n

                def flex_of(R):
                    return math.degrees(math.atan2(-fax.dot(R @ n), fax.dot(R @ hax))) - base

                f0 = flex_of(Matrix.Identity(3))
                own = float(np.interp(t, src[0], src[1][s])) if src is not None else f0
                if even is not None and src is not None:
                    goal = even[0] + sh_e * (own - mid)
                else:
                    goal = neutral + share * (own - neutral)
                d = math.radians(goal - f0)
                R = min((Matrix.Rotation(d, 3, across), Matrix.Rotation(-d, 3, across)),
                        key=lambda R_: abs(flex_of(R_) - goal))
                pb = P[hn]
                Mn = Matrix.Translation(w) @ R.to_4x4() @ Matrix.Translation(-w) @ pb.matrix
                new[m] = arm.convert_space(pose_bone=pb, matrix=Mn, from_space="POSE", to_space="LOCAL").to_quaternion()
                seen.append((own, f0, flex_of(R)))
        _write_quat_keys(cb, hn, times, new)
        lo = [min(v[i] for v in seen) for i in range(3)]
        hi = [max(v[i] for v in seen) for i in range(3)]
        notes.append(f"{s} {lo[0]:+.0f}..{hi[0]:+.0f} (after the wrist pass {lo[1]:+.0f}..{hi[1]:+.0f})"
                     f" -> {lo[2]:+.0f}..{hi[2]:+.0f}")
    if not notes:
        return None
    if even is not None:
        return (f"free wrists' swing centred on {even[0]:+g} deg, at most {even[1]:g} deg either way (bend toward"
                f" the palm from rest, deg: " + ", ".join(notes) + ")")
    return (f"free wrists' flap scaled to {share:g} of the clip's own about a {neutral:g} deg palm-ward rest (bend"
            f" toward the palm from rest, deg: " + ", ".join(notes) + ")")


def _close_body_loop(arm, rig, act, times):
    """A looping clip whose body's last frame misses its first (Tripo's run and several retargeted clips):
    every body bone's rotation (and the hip's position, unless it travels: root motion) is bent over the
    first and last LOOP_EASE frames so the last frame equals the first and the motion runs on through the seam
    at the speed of both sides' average (a C1 Hermite blend of the gap, half at each end). Returns a note,
    or None when the clip already loops. The blend spans 0.4 of the clip at each end, 8 to 20 frames
    (2026-11-02, motion4-5: at 0.27, 10 frames of the 37-frame run, the elbows' opening stopped short at the
    seam; 15 spreads it)."""
    cb = _channelbag(act)
    if cb is None or len(times) < 10:
        return None
    N = len(times) - 1
    K = int(round(_clamp(0.4 * N, 8, 20)))
    skip = {n for s in SIDES for d in DIGITS for n in rig.hands[s].digits[d].bones}
    bones = []
    for fc in cb.fcurves:
        p = fc.data_path
        if p.startswith('pose.bones["') and p.endswith("rotation_quaternion") and fc.array_index == 0:
            nm = p.split('"')[1]
            if nm not in skip and nm in arm.pose.bones:
                bones.append(nm)

    def h00(x): return 2 * x ** 3 - 3 * x ** 2 + 1
    def h10(x): return x ** 3 - 2 * x ** 2 + x
    def h01(x): return -2 * x ** 3 + 3 * x ** 2
    def h11(x): return x ** 3 - x ** 2

    def logq(q):
        q = q.normalized()
        if q.w < 0:
            q = -q
        ang = q.angle
        return q.axis * ang if ang > 1e-9 else Vector()

    def expq(v):
        return Quaternion(v.normalized(), v.length) if v.length > 1e-12 else Quaternion()

    worst, fixed = 0.0, 0
    for nm in bones:
        qs = _read_quats(cb, nm, times)
        if qs is None:
            continue
        for i in range(1, len(qs)):
            if qs[i].dot(qs[i - 1]) < 0:
                qs[i] = -qs[i]
        steps = sorted(math.degrees(qs[i].rotation_difference(qs[i + 1]).angle) for i in range(N))
        med = steps[len(steps) // 2]
        delta = logq(qs[0] @ qs[N].inverted())
        wrap = math.degrees(delta.length)
        if wrap < 0.05:
            continue
        worst = max(worst, wrap)
        v0 = logq(qs[1] @ qs[0].inverted())
        vN = logq(qs[N] @ qs[N - 1].inverted())
        mis = v0 - vN
        new = list(qs)
        for i in range(N - K, N + 1):
            x = (i - (N - K)) / K
            new[i] = expq(delta * (0.5 * h01(x)) + mis * (0.5 * K * h11(x))) @ qs[i]
        for i in range(0, K + 1):
            x = i / K
            new[i] = expq(delta * (-0.5 * h00(x)) + mis * (-0.5 * K * h10(x))) @ new[i]
        new[N] = new[0].copy()
        _write_quat_keys(cb, nm, times, new)
        fixed += 1
    # the hip's position, unless the clip travels (root motion such as the climb's rise)
    moved = 0.0
    for nm in ("Hip",):
        path = f'pose.bones["{nm}"].location'
        fcs = [cb.fcurves.find(path, index=i) for i in range(3)]
        if any(fc is None for fc in fcs):
            continue
        P = [Vector([fc.evaluate(t) for fc in fcs]) for t in times]
        delta = P[0] - P[N]
        if delta.length > 0.05 * rig.height_units or delta.length * rig.m_per_unit < 5e-4:
            continue
        mis = (P[1] - P[0]) - (P[N] - P[N - 1])
        Q = list(P)
        for i in range(N - K, N + 1):
            x = (i - (N - K)) / K
            Q[i] = Q[i] + delta * (0.5 * h01(x)) + mis * (0.5 * K * h11(x))
        for i in range(0, K + 1):
            x = i / K
            Q[i] = Q[i] - delta * (0.5 * h00(x)) - mis * (0.5 * K * h10(x))
        Q[N] = Q[0].copy()
        lin = bpy.types.Keyframe.bl_rna.properties["interpolation"].enum_items["LINEAR"].value
        for i, fc in enumerate(fcs):
            fc.keyframe_points.clear()
            fc.keyframe_points.add(len(times))
            fc.keyframe_points.foreach_set("co", [c for t, q in zip(times, Q) for c in (t, q[i])])
            fc.keyframe_points.foreach_set("interpolation", [lin] * len(times))
            fc.update()
        moved = delta.length * rig.m_per_unit * 100
    if not fixed and not moved:
        return None
    return (f"loop closed: {fixed} body bones bent over the first and last {K} frames so the last frame is the"
            f" first (largest seam {worst:.1f} deg" + (f", hip {moved:.1f} cm" if moved else "") + ")")


# ============================================================================================ keep-out
# Tripo's preset motions were made for a plain body, so a hand can sink into the character's own satchel, a
# tool in a pocket, the hair or the thigh (the Skywright's right hand hangs inside his satchel in the idle and
# the walk; Rafi's hands go into the oil can and the brush in his pockets). clear_body keeps each hand, and the
# outer half of its forearm, outside the rest of the character and above the ground, by turning the upper arm
# about the shoulder by the least that clears them: the arm then rests against the bag instead of passing
# through it. The two arms are not obstacles to each other (claps and folded hands touch on purpose).
CLEAR_BODY = True        # apply() runs clear_body unless the behaviour says clear=False (clear_sides: only those
                         # sides' arms, such as the chalk actions' left)
CLEAR_AFTER_PASSES = 3   # (2026-11-05) the most keep-out passes apply() runs again at its end, on the skin as it then
                         # is, for a side deeper in the room kept round the body than the keep-out aims for
                         # (CLEAR_TOL_M, or its plan's own result where it could not clear a hand): the forearm twist
                         # keyed after the keep-out moves the forearm's skin, and coat skin carrying a little of the
                         # arm's weight follows a turned arm
ARM_SOLID_AFTER_PASSES = 3   # (2026-12-06) the most head passes apply() runs again at its end for a behaviour with
                             # arm_solid, on the skin as it then is
CLEAR_TOL_M = 0.001      # metres a hand may come inside the room kept round the body (CLEAR_PAD_M) before it is
                         # turned out: the skin then stays at least CLEAR_PAD_M - CLEAR_TOL_M off it
CLEAR_PAD_M = 0.0025     # metres of room kept between the hand (and the end of the forearm) and the rest of the
                         # character: 2-3 mm off the coat, the thighs, the satchel and the pocket tools (ruling H3)
CLEAR_ARM_W = 0.5        # skin carrying less than this of both arms' weight together is an obstacle to the hands
                         # (the body, clothes and props, as the contact critics' full-skin check takes them; the
                         # chest and armpit skin that follows the upper arm a little is one); the rest moves with
                         # the arms (2026-11-02: was 0.2, which left the chest beside the arm out)
CLEAR_RAY_M = 0.4        # metres the inside test's confirming ray reaches, from a point that reads inside on
                         # through the far side of what it is in (a thigh, the satchel, the chest); the whole
                         # surface is measured, not a box round the hand that can cut the far side off
CLEAR_MAX_DEG = 35.0     # the most the upper arm is turned (2026-11-02, ruling H3: was 25, at which Skywright's
                         # hands in the jump stayed in his jacket's hem; at 35 the full-skin check finds none)
CLEAR_EASE_S = 0.15      # seconds over which a correction eases in and out
CLEAR_SAMPLES = 120      # at most this many moments of a clip are measured; the rest are interpolated
CLEAR_REACH_M = 0.08     # metres: the deepest a hand can be inside the character and still be pushed out
PLANT_FREE_W = 0.5       # a hand whose contact weight is above this is left to the contact by the keep-out passes
CLEAR_FOREARM_M = 0.06   # metres of forearm skin before the wrist (along the forearm) kept out too: the glove's
                         # cuff and the sleeve's end (ruling H3)
CLEAR_SMOOTH_S = 0.5     # seconds round a frame whose eased turn was cut back over which the turn's size is chosen
                         # again, for all those frames at once (_smooth_sizes)
CLEAR_GRID_DEG = 0.25    # degrees between the turn sizes _smooth_sizes tries
CLEAR_RATE_DEG = 0.6     # degrees a frame by which the turn's change may differ from the eased plan's own change
                         # before it costs much more (_smooth_sizes)
CLEAR_SLOW_S = 1.0       # a calm clip's keep-out (behaviour clear_slow, the idle): one way per hand for the whole
                         # clip and a slowly varying turn, the most any frame within this many seconds needs, eased
                         # over the same time, so a hand stays on one side of each pocket tool (ruling H4)
CLEAR_SLOW_RATE_M = 0.003   # metres a frame the slow keep-out may add to the hand's movement at most (ruling H4)
IDLE_STEP_MAX_DEG = 1.0  # idle_arm_check: degrees a frame an upper arm may turn beyond the source clip's own step
IDLE_SPEED_RATIO = 2.0   # idle_arm_check: the hand's top speed (against the hips) at most this times the source's


class _Skin:
    """The whole character's skin, for quick linear blend skinning."""


def _skin_model(arm, rig):
    """The character's skin as the Armature modifier deforms it (each vertex's four strongest weights,
    normalised, as glTF carries them): rest positions in armature space, the surface triangles that belong to
    neither arm (on welded vertices), and per side the vertices tested against them (the hand and fingers).
    Cached on the rig; fix_weights clears it."""
    if "skin_model" in rig.cache:
        return rig.cache["skin_model"]
    bones = arm.data.bones
    names = [b.name for b in bones if b.use_deform]
    bidx = {n: i for i, n in enumerate(names)}
    inv = arm.matrix_world.inverted()
    Ps, Is, Ws, Ts = [], [], [], []
    off = 0
    for o in _skinned_meshes(arm):
        me = o.data
        n = len(me.vertices)
        co = np.empty(n * 3)
        me.vertices.foreach_get("co", co)
        m = np.array(inv @ o.matrix_world)
        Ps.append(co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3])
        gb = {g.index: bidx.get(g.name, -1) for g in o.vertex_groups}
        I = np.zeros((n, 4), dtype=np.int64)
        W = np.zeros((n, 4))
        for v in me.vertices:
            ws = sorted(((g.weight, gb.get(g.group, -1)) for g in v.groups), reverse=True)
            ws = [x for x in ws if x[1] >= 0 and x[0] > 0.0][:4]
            tot = sum(w for w, _ in ws)
            for k, (w, b) in enumerate(ws):
                I[v.index, k] = b
                W[v.index, k] = w / tot
        Is.append(I)
        Ws.append(W)
        me.calc_loop_triangles()
        tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
        me.loop_triangles.foreach_get("vertices", tri)
        Ts.append(tri.reshape(-1, 3) + off)
        off += n
    sm = _Skin()
    sm.names = names
    sm.ml_inv = [bones[n].matrix_local.inverted() for n in names]
    sm.P = np.concatenate(Ps) if Ps else np.zeros((0, 3))
    sm.I = np.concatenate(Is) if Is else np.zeros((0, 4), dtype=np.int64)
    sm.W = np.concatenate(Ws) if Ws else np.zeros((0, 4))
    sm.static = sm.W.sum(axis=1) <= 0.0
    T = np.concatenate(Ts) if Ts else np.zeros((0, 3), dtype=np.int64)

    def wsum(group):
        ids = np.array([bidx[n] for n in group if n in bidx], dtype=np.int64)
        return (sm.W * np.isin(sm.I, ids)).sum(axis=1) if len(ids) else np.zeros(len(sm.P))

    # glTF splits a vertex wherever its texture coordinates or normals differ, so the triangles share few
    # vertices; welding the copies (same position) back together gives the surface its real connections, which
    # the inside test needs at edges and corners
    key = np.round(sm.P / (1e-7 / rig.m_per_unit)).astype(np.int64)
    _, first, winv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    rep = first[np.asarray(winv).reshape(-1)]
    is_rep = rep == np.arange(len(sm.P))
    moving = np.zeros(len(sm.P), dtype=bool)
    armw = np.zeros(len(sm.P))
    sm.test, sm.hand_v, sm.cuff_v = {}, {}, {}
    for s in SIDES:
        fingers = [n for d in DIGITS for n in rig.hands[s].digits[d].bones]
        upper = [f"{s}_{b}" for b in ("Upperarm", "UpperarmTwist01", "UpperarmTwist02", "ElbowShareBone")]
        fore = [f"{s}_{b}" for b in ("Forearm", "ForearmTwist01", "ForearmTwist02")]
        on_arm = wsum(upper + fore + [f"{s}_Hand"] + fingers)
        moving |= on_arm >= 0.2   # moves noticeably with the arm
        armw += on_arm
        hand = wsum([f"{s}_Hand"] + fingers) >= 0.5
        lower = wsum(fore + [f"{s}_Hand"] + fingers) >= 0.5
        e, w_ = (np.array(bones[n].head_local) for n in (f"{s}_Forearm", f"{s}_Hand"))
        ab = w_ - e
        ln = max(float(np.linalg.norm(ab)), 1e-12)
        u = ((sm.P - e) @ ab) / (ln * ln)
        # the end of the forearm: skin mostly on the forearm and hand, within CLEAR_FOREARM_M of the wrist along
        # the forearm (the glove's cuff, the sleeve's end)
        cuff = lower & ~hand & ((1.0 - u) * ln * rig.m_per_unit <= CLEAR_FOREARM_M)
        sm.test[s] = np.nonzero(is_rep & (hand | cuff))[0]
        sm.hand_v[s] = np.nonzero(hand)[0]   # every vertex, welded copies too (hand_body_check)
        sm.cuff_v[s] = np.nonzero(cuff)[0]
    if len(T):
        Tw = rep[T]
        distinct = (Tw[:, 0] != Tw[:, 1]) & (Tw[:, 1] != Tw[:, 2]) & (Tw[:, 0] != Tw[:, 2])
        obst = Tw[~moving[T].any(axis=1) & distinct]
        # the keep-out's obstacles (CLEAR_ARM_W): the chest and armpit skin beside the arm too
        kobst = Tw[(armw[Tw] < CLEAR_ARM_W).all(axis=1) & distinct]
    else:
        obst = kobst = T
    sm.ov, inv_idx = np.unique(obst, return_inverse=True)
    sm.otri = np.asarray(inv_idx).reshape(-1, 3)
    sm.kov, inv_idx = np.unique(kobst, return_inverse=True)
    sm.kotri = np.asarray(inv_idx).reshape(-1, 3)
    sm.armw = armw
    sm.T, sm.rep, sm.is_rep, sm.wsum = T, rep, is_rep, wsum
    rig.cache["skin_model"] = sm
    return sm


def _keep_model(arm, rig):
    """_skin_model with the keep-out's obstacles (ruling H3): every surface triangle (on welded vertices) whose
    three corners each carry less than CLEAR_ARM_W of both arms' weight together, the chest and armpit skin
    beside the arms among them; the points tested are each hand's skin and the forearm's within CLEAR_FOREARM_M
    of the wrist (sm.test). Cached; fix_weights clears it."""
    if "keep_model" in rig.cache:
        return rig.cache["keep_model"]
    base = _skin_model(arm, rig)
    sm = _Skin()
    sm.__dict__.update(base.__dict__)
    sm.ov, sm.otri = base.kov, base.kotri
    rig.cache["keep_model"] = sm
    return sm


HEAD_PAD_M = 0.01        # metres of room kept between an arm and the head, hair or hat (head_model)
HEAD_HAND_SOLID = True   # the head pass tests the hand and fingers against the hair as a solid mass, as the
                         # deformation critics' contact check does (and hand_hair_check): inside where a point is
                         # on the inner side of its nearest head triangle by that triangle's own normal, within
                         # HAND_HAIR_REACH_M of it; by ray parity, or by the corner normals of the spiky tufts,
                         # Skywright's right hand swings 2 cm deep into his hair as he braces for the fall
HAND_HAIR_REACH_M = 0.03  # metres: the deepest a hand point can be in the hair and be counted (as the critics do)
HEAD_MAX_DEG = 40.0      # the most the upper arm is turned to keep the arm out of the head
SHOULDER_MAX_DEG = 30.0  # the most the collarbone is turned to keep the top of the upper arm out of the head
HEAD_WORDS = ("head", "eye", "facial", "jaw", "hair", "hat", "brow", "lid")


def _head_model(arm, rig):
    """Like _skin_model, for keeping whole arms out of the head: the obstacle is the head, face, hair and hat
    (the skin mostly on head and face bones, by their weights together or by the strongest one, as head_check
    takes it, the neck's too), and the points tested are each arm's skin from a third of the way down the
    upper arm to the fingertips (test), and the upper arm's skin above that, the shoulder cap (test_sh).
    clear_body keeps them HEAD_PAD_M off it. Cached."""
    if "head_model" in rig.cache:
        return rig.cache["head_model"]
    base = _skin_model(arm, rig)
    sm = _Skin()
    for k, v in base.__dict__.items():
        setattr(sm, k, v)
    sm.P = base.P.copy()
    head = [n for n in base.names if any(w in n.lower() for w in HEAD_WORDS)]
    hw = base.wsum(head)
    bidx = {n: i for i, n in enumerate(base.names)}
    dom = base.I[np.arange(len(base.P)), np.argmax(base.W, axis=1)]   # each vertex's strongest bone
    headish = [n for n in base.names if n in head or n.startswith("Neck") or n in ("Head", "FacialBone")
               or n.endswith("Eye")]
    on_head = (hw >= 0.5) | (np.isin(dom, [bidx[n] for n in headish]) & (base.W.max(axis=1) > 0))
    T, rep = base.T, base.rep
    if len(T):
        Tw = rep[T]
        keep = (on_head[Tw].all(axis=1) & (Tw[:, 0] != Tw[:, 1]) & (Tw[:, 1] != Tw[:, 2]) & (Tw[:, 0] != Tw[:, 2]))
        obst = Tw[keep]
    else:
        obst = T
    sm.ov, inv_idx = np.unique(obst, return_inverse=True)
    sm.otri = np.asarray(inv_idx).reshape(-1, 3)
    # the room (HEAD_PAD_M) is measured from this surface by _depths(pad=...), not by moving a copy of it out
    # along its normals: curly hair puffed out that way folds over itself, and points inside the folds read
    # as outside
    bones = arm.data.bones
    sm.test, sm.test_sh, sm.test_hand = {}, {}, {}
    for s in SIDES:
        fingers = [n for d in DIGITS for n in rig.hands[s].digits[d].bones]
        upper = [f"{s}_{b}" for b in ("Upperarm", "UpperarmTwist01", "UpperarmTwist02")]
        lower = [f"{s}_{b}" for b in ("Forearm", "ForearmTwist01", "ForearmTwist02", "Hand")] + fingers
        sh, el = (np.array(bones[n].head_local) for n in (f"{s}_Upperarm", f"{s}_Forearm"))
        ab = el - sh
        u = ((base.P - sh) @ ab) / max(float(ab @ ab), 1e-12)
        # an arm's skin is every vertex mostly on one of its bones (its largest weight), as head_check counts it
        on_lower = np.isin(dom, [bidx[n] for n in lower if n in bidx])
        on_upper = np.isin(dom, [bidx[n] for n in upper if n in bidx])
        sel = base.is_rep & (on_lower | (on_upper & (u >= 0.33)))
        sm.test[s] = np.nonzero(sel & (hw < 0.2) & ~on_head)[0]
        # the hand's and fingers' own: kept out of the hair counted as solid (_depths solid)
        sm.test_hand[s] = np.isin(dom[sm.test[s]], [bidx[n] for n in [f"{s}_Hand"] + fingers if n in bidx])
        cap = base.is_rep & on_upper & (u < 0.33)
        sm.test_sh[s] = np.nonzero(cap & (hw < 0.2) & ~on_head)[0]
    rig.cache["head_model"] = sm
    return sm


def _skin_mats(arm, sm):
    pbs = arm.pose.bones
    return np.array([np.array(pbs[n].matrix @ sm.ml_inv[i])[:3, :] for i, n in enumerate(sm.names)])


def _skin_pos(sm, mats, idx):
    """Posed positions (armature space) of the skin vertices idx, by linear blend skinning."""
    P = sm.P[idx]
    out = np.zeros_like(P)
    for k in range(4):
        A = mats[sm.I[idx, k]]
        out += sm.W[idx, k, None] * (np.einsum("nij,nj->ni", A[:, :, :3], P) + A[:, :, 3])
    st = sm.static[idx]
    if st.any():
        out[st] = P[st]
    return out


class _Surface:
    """A posed patch of the character's surface for inside tests: a BVH, and the normals that keep the test
    right where the nearest point is an edge or a corner (angle-weighted pseudo-normals, after Baerentzen and
    Aanaes): with face normals alone, a point in the air near a thin part (a key ring, a pocket flap) can read
    as deep inside."""


def _surface_topo(otri, sel=None):
    """The triangles otri[sel] on their own vertices (used: the indices into the posed positions; tri), and each
    triangle's three edges as indices into the unique edges (eid, nuniq)."""
    used, loc = np.unique(otri if sel is None else otri[sel], return_inverse=True)
    tri = np.asarray(loc).reshape(-1, 3)
    # edge k of a triangle is the one opposite its corner k
    edges = np.stack([np.sort(tri[:, [1, 2]], axis=1), np.sort(tri[:, [2, 0]], axis=1),
                      np.sort(tri[:, [0, 1]], axis=1)], axis=1).reshape(-1, 2)
    uniq, eid = np.unique(edges, axis=0, return_inverse=True)
    return used, tri, np.asarray(eid).reshape(-1), len(uniq)


def _surface_tree(sm, Q, lo, hi):
    """The character's surface (Q: posed positions of sm.ov) within the box lo..hi, or None. With an endless
    box (the whole surface) the triangles' connections are worked out once and kept on sm."""
    if not len(sm.otri):
        return None
    if np.all(np.isinf(lo)) and np.all(np.isinf(hi)):
        topo = getattr(sm, "_topo_all", None)
        if topo is None or topo[0] is not sm.otri:
            topo = (sm.otri, _surface_topo(sm.otri))
            sm._topo_all = topo
        used, tri, eid, nuniq = topo[1]
    else:
        inside = np.all((Q >= lo) & (Q <= hi), axis=1)
        sel = inside[sm.otri].any(axis=1)
        if not sel.any():
            return None
        used, tri, eid, nuniq = _surface_topo(sm.otri, sel)
    V = Q[used]
    srf = _Surface()
    srf.bvh = BVHTree.FromPolygons(V.tolist(), tri.tolist(), all_triangles=True)
    A, B, C = V[tri[:, 0]], V[tri[:, 1]], V[tri[:, 2]]
    fn = np.cross(B - A, C - A)
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-20)
    vn = np.zeros_like(V)
    for k in range(3):
        e1 = V[tri[:, (k + 1) % 3]] - V[tri[:, k]]
        e2 = V[tri[:, (k + 2) % 3]] - V[tri[:, k]]
        c = np.einsum("ij,ij->i", e1, e2) / np.maximum(np.linalg.norm(e1, axis=1) * np.linalg.norm(e2, axis=1), 1e-20)
        np.add.at(vn, tri[:, k], fn * np.arccos(np.clip(c, -1.0, 1.0))[:, None])
    # an edge's normal is the sum of its faces' normals
    en = np.zeros((nuniq, 3))
    np.add.at(en, eid, np.repeat(fn, 3, axis=0))
    srf.V, srf.tri, srf.fn, srf.vn, srf.en = V, tri, fn, vn, en[eid].reshape(-1, 3, 3)
    return srf


def _depths(srf, pts, reach, ground, pad=0.0, parity=False, solid=None, solid_reach=None, ray=None):
    """How deep (units, >= 0) each point is inside the surface (distance to the nearest surface point, for
    points on its inner side by that point's pseudo-normal, confirmed by a ray) or below the ground.
    solid: per point, True where the inner side of the nearest triangle by its own normal settles it (no
    pseudo-normal, no ray, no parity), within solid_reach: hair cards and tufts counted as a solid mass, as a
    hand pressed into a head of hair is in it though the cards around it are open sheets.
    pad: the room to keep, measured from the surface itself: an inside point is that much deeper, and a point
    outside closer than pad is pad minus its distance deep. parity: an inside point is confirmed as head_check
    takes it (an odd number of surface crossings along most of HEAD_CHECK_RAYS, which all lead up, so a
    surface open below, the head cut off at the neck, reads right) instead of by the one ray away from the
    nearest point, which can miss the far side of a wide part such as a big head. ray: how far (units) the
    confirming ray reaches (by default twice reach)."""
    n = len(pts)
    out = np.zeros(n)
    if srf is not None and n:
        locs = np.zeros((n, 3))
        fis = np.full(n, -1, dtype=np.int64)
        find = srf.bvh.find_nearest
        for i, x in enumerate(pts):
            loc, _, fi, _ = find(Vector(x), reach)
            if loc is not None:
                locs[i] = loc
                fis[i] = fi
        ok = fis >= 0
        if ok.any():
            f, L, P = fis[ok], locs[ok], pts[ok]
            tri = srf.tri[f]
            A = srf.V[tri[:, 0]]
            v0, v1, v2 = srf.V[tri[:, 1]] - A, srf.V[tri[:, 2]] - A, L - A
            d00, d01, d11 = (v0 * v0).sum(1), (v0 * v1).sum(1), (v1 * v1).sum(1)
            d20, d21 = (v2 * v0).sum(1), (v2 * v1).sum(1)
            den = np.maximum(d00 * d11 - d01 * d01, 1e-30)
            bv = (d11 * d20 - d01 * d21) / den
            bw = (d00 * d21 - d01 * d20) / den
            zero = np.stack([1.0 - bv - bw, bv, bw], axis=1) < 1e-4
            nz = zero.sum(axis=1)
            N = srf.fn[f].copy()
            on_edge = nz == 1
            if on_edge.any():
                N[on_edge] = srf.en[f[on_edge], np.argmax(zero[on_edge], axis=1)]
            at_corner = nz >= 2
            if at_corner.any():
                N[at_corner] = srf.vn[tri[at_corner, np.argmax(~zero[at_corner], axis=1)]]
            D = P - L
            dist = np.linalg.norm(D, axis=1)
            cand = np.nonzero(((D * N).sum(axis=1) < 0.0) & (dist > 1e-9))[0]
            # confirm each: from a point inside, the way away from the nearest surface leads out through the
            # surface's back (a thin strap's rim can fool the normals, never this)
            cast = ray_ = srf.bvh.ray_cast
            ray_len = 2.0 * reach if ray is None else ray
            res = np.zeros(len(f))
            inside = np.zeros(len(f), dtype=bool)
            sol = np.asarray(solid, dtype=bool)[ok] if solid is not None else None
            if sol is not None:
                cand = cand[~sol[cand]]
                face_in = sol & ((D * srf.fn[f]).sum(axis=1) < 0.0) & (dist > 1e-9)
                if solid_reach is not None:
                    face_in &= dist <= solid_reach
                inside |= face_in
            for c in cand:
                if parity:
                    votes = 0
                    for d in _HEAD_RAY_DIRS:
                        o, k = Vector(P[c]), 0
                        while k < 40:
                            hit = ray_(o, d)[0]
                            if hit is None:
                                break
                            k += 1
                            o = hit + d * 1e-5
                        votes += k % 2
                    inside[c] = votes >= 4
                else:
                    dvec = Vector(D[c] / dist[c])
                    hit, hn, _, _ = cast(Vector(P[c]), dvec, ray_len)
                    inside[c] = hit is not None and hn.dot(dvec) > 0.0
            res[inside] = dist[inside] + pad
            if pad > 0.0:
                res[~inside] = np.maximum(0.0, pad - dist[~inside])
            out[ok] = res
    below = pts[:, 2] < ground
    if below.any():
        out[below] = np.maximum(out[below], ground - pts[below, 2])
    return out


def _swing_basis(r):
    """Two unit axes square to r (and to each other): the arm's swing directions about the shoulder."""
    r = r.normalized()
    u = min((Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))), key=lambda a: abs(a.dot(r)))
    e1 = r.cross(u).normalized()
    return e1, r.cross(e1).normalized()


def _turned(P0, piv, om):
    if om.length < 1e-9:
        return P0 + piv
    return P0 @ np.array(Matrix.Rotation(om.length, 3, om.normalized())).T + piv


def _clear_frame(tree, pts0, pivot, ground, tol, reach, max_ang, scale, warm=None, stride=4):
    """The least turn of the arm about the shoulder (pivot) that leaves none of the test points pts0 inside
    the surface or below the ground (a rotation vector in armature space, at most max_ang), found in the
    arm's two swing directions, starting from warm (the previous moment's answer); and the deepest sinking
    of the points before and after it."""
    piv = np.array(pivot)
    P0 = pts0 - piv
    sub = P0[::stride]
    before = float(_depths(tree, P0 + piv, reach, ground).max(initial=0.0))
    if before <= tol and (warm is None or warm.length < 1e-6):
        return Vector(), before, before
    e1, e2 = _swing_basis(Vector(P0.mean(axis=0)))
    prev = warm if warm is not None else Vector()

    def make_cost(pts):
        def cost(x):
            om = e1 * x[0] + e2 * x[1]
            d = _depths(tree, _turned(pts, piv, om), reach, ground)
            pen = float(np.sum(np.maximum(0.0, d - tol) ** 2)) / (len(d) * scale * scale)
            a = om.length
            # least turn, no skin inside, and close to the moment before (so the arm does not jump between
            # two ways round an obstacle)
            return ((a / max_ang) ** 2 + 0.5 * ((om - prev).length / max_ang) ** 2 + 400.0 * pen
                    + (((a - max_ang) / 0.01) ** 2 if a > max_ang else 0.0))
        return cost

    starts = [[0.0, 0.0]]
    if warm is not None and warm.length > 1e-6:
        starts.insert(0, [warm.dot(e1), warm.dot(e2)])
    cost = make_cost(sub)
    best = None
    for x0 in starts:
        x, v = _nelder_mead(cost, x0, [math.radians(5.0), math.radians(5.0)], iters=60, tol=1e-10)
        if best is None or v < best[1]:
            best = (x, v)
    x = best[0]
    om = e1 * x[0] + e2 * x[1]
    after = float(_depths(tree, _turned(P0, piv, om), reach, ground).max(initial=0.0))
    if after > 2.0 * tol:   # a finger the thinned-out points missed: refine with every point
        x, _ = _nelder_mead(make_cost(P0), list(x), [math.radians(2.0), math.radians(2.0)], iters=40, tol=1e-10)
        om = e1 * x[0] + e2 * x[1]
    if om.length > max_ang:
        om = om.normalized() * max_ang
    after = float(_depths(tree, _turned(P0, piv, om), reach, ground).max(initial=0.0))
    return om, before, after



def _cyc_dist(a, b, period):
    x = a - b
    if period:
        x = (x + 0.5 * period) % period - 0.5 * period
    return abs(x)


def _ease_sizes(fs, need, win, period):
    """Per frame, the largest need within win frames, then a raised cosine of the same width over those: a
    smooth size that eases in and out and is never below any frame's own need."""
    n = len(fs)
    near = [[j for j in range(n) if _cyc_dist(fs[i], fs[j], period) <= win] for i in range(n)]
    M = [max(need[j] for j in near[i]) for i in range(n)]
    out = []
    for i in range(n):
        acc = wsum = 0.0
        for j in near[i]:
            k = 0.5 + 0.5 * math.cos(math.pi * _cyc_dist(fs[i], fs[j], period) / win)
            acc += k * M[j]
            wsum += k
        out.append(acc / wsum if wsum > 0 else 0.0)
    return out



def _slow_sizes(fs, need, win, period, rate):
    """_ease_sizes over win frames (never below any frame's need), then raised where needed so that it changes
    by at most `rate` from one frame to the next (raising never lowers a frame below its need). Cyclic when
    period: the last frame is the first."""
    size = list(_ease_sizes(fs, need, win, period))
    n = len(size)
    ring = bool(period) and n > 2
    N = n - 1 if ring else n
    for _ in range(3 if ring else 1):
        for k in range(1, N + (1 if ring else 0)):
            i, j = k % N, (k - 1) % N
            size[i] = max(size[i], size[j] - rate)
        for k in range(N - 2, -1 if not ring else -2, -1):
            i, j = k % N, (k + 1) % N
            size[i] = max(size[i], size[j] - rate)
    if ring:
        size[n - 1] = size[0]
    return size


def _least_along(srf, P0, piv, u, ground, tol, reach, max_ang, guess, stride=4, dk=None):
    """The least turn (radians, at most max_ang) about the unit axis u through piv that leaves none of the
    test points P0 (relative to piv) inside the surface or below the ground, and the deepest sinking left.
    Where no turn up to max_ang clears them, the turn that leaves the least sinking. dk: _depths options."""
    sub = P0[::stride]
    dk = dk or {}
    dk_sub = dict(dk, solid=np.asarray(dk["solid"])[::stride]) if dk.get("solid") is not None else dk

    def deep(a, pts):
        kw = dk_sub if pts is sub else dk
        return float(_depths(srf, _turned(pts, piv, u * a), reach, ground, **kw).max(initial=0.0))

    best = (deep(0.0, sub), 0.0)
    lo, hi = 0.0, None
    a = _clamp(guess, math.radians(1.0), max_ang)
    while hi is None:
        d = deep(a, sub)
        if d < best[0]:
            best = (d, a)
        if d <= tol:
            hi = a
        elif a >= max_ang:
            break
        else:
            lo, a = a, min(max_ang, a + math.radians(3.0))
    if hi is None:
        return best[1], deep(best[1], P0)
    for _ in range(5):
        mid = 0.5 * (lo + hi)
        if deep(mid, sub) <= tol:
            hi = mid
        else:
            lo = mid
    d = deep(hi, P0)
    while d > tol and hi < max_ang:   # a point the thinned-out set missed
        hi = min(max_ang, hi + math.radians(1.0))
        d = deep(hi, P0)
    return hi, d




def _smooth_sizes(ids, ref, deep, allow, tol, max_ang, lo_fix=None, hi_fix=None):
    """Turn sizes (radians) for the frames ids (consecutive frames, in order), chosen all at once (dynamic
    programming) on a grid of CLEAR_GRID_DEG degrees: a frame's sinking beyond allow[i] costs most (deep(i, a):
    its deepest sinking with a turn of size a), then leaving the eased plan ref[i], then changing from one frame
    to the next differently from the plan (more than CLEAR_RATE_DEG a frame costs much more). lo_fix, hi_fix: the
    sizes of the frames just before and after them (None at a clip's end), which the sizes run on from and into."""
    r1 = math.radians(1.0)
    step = math.radians(CLEAR_GRID_DEG)
    rate = math.radians(CLEAR_RATE_DEG)
    vals = [ref[i] for i in ids] + [v for v in (lo_fix, hi_fix) if v is not None]
    g0 = max(0.0, min(vals) - math.radians(2.0))
    g1 = max(g0, min(max_ang, max(vals) + math.radians(3.0)))
    G = np.arange(g0, g1 + 0.5 * step, step)
    m, ng = len(ids), len(G)
    C = np.zeros((m, ng))
    for k, i in enumerate(ids):
        D = np.array([deep(i, float(a)) for a in G])
        C[k] = (np.maximum(0.0, D - allow[i]) / tol) ** 2 + 0.02 * ((G - ref[i]) / r1) ** 2

    def step_cost(e):
        e = np.abs(e)
        return 0.5 * (e / r1) ** 2 + 50.0 * (np.maximum(0.0, e - rate) / r1) ** 2

    acc = C[0].copy()
    if lo_fix is not None:
        acc += step_cost((G - lo_fix) - (ref[ids[0]] - lo_fix))
    back = []
    for k in range(1, m):
        d_ref = ref[ids[k]] - ref[ids[k - 1]]
        tot = acc[:, None] + step_cost((G[None, :] - G[:, None]) - d_ref)
        j = np.argmin(tot, axis=0)
        acc = tot[j, np.arange(ng)] + C[k]
        back.append(j)
    if hi_fix is not None:
        acc += step_cost((hi_fix - G) - (hi_fix - ref[ids[-1]]))
    j = int(np.argmin(acc))
    path = [j]
    for b in reversed(back):
        j = int(b[j])
        path.append(j)
    path.reverse()
    return [float(G[j]) for j in path]


def _runs(mark, ring):
    """The runs of consecutive True entries of mark, as lists of indices in order; ring: the last entry is
    followed by the first (a run may pass from the end to the start; when every entry is True, the ring is
    broken at the end)."""
    N = len(mark)
    if not any(mark):
        return []
    if all(mark):
        return [list(range(N))]
    start = 0
    if ring:
        start = next(i for i in range(N) if not mark[i])
    runs, cur = [], []
    for k in range(N):
        i = (start + k) % N if ring else k
        if mark[i]:
            cur.append(i)
        elif cur:
            runs.append(cur)
            cur = []
    if cur:
        runs.append(cur)
    return runs


def _clear_measure(arm, rig, action, ts, sides=SIDES, margin_ang=0.0, kind="body"):
    """Per side and moment: (posed test points, shoulder pivot, BVH of the character's surface round them, the
    side's outward direction along the shoulder line or None, the wrist). The surface is taken far enough round
    the points to cover them after a turn of the arm of up to margin_ang radians. kind "head": the whole arm
    against the head, face, hair and hat (_head_model); kind "shoulder": the shoulder cap against them, the
    pivot the collarbone's head; kind "neck" (side "N"): both whole arms and shoulder caps against them, the
    pivot the middle of the neck (NECK_PIVOT), the outward direction the character's left."""
    sm = _head_model(arm, rig) if kind in ("head", "shoulder", "neck") else _keep_model(arm, rig)
    reach = CLEAR_REACH_M / rig.m_per_unit
    pbs = arm.pose.bones
    rows = {s: [] for s in sides}
    trees = {}
    if kind == "neck":
        both = np.concatenate([sm.test[x] for x in SIDES] + [sm.test_sh[x] for x in SIDES])
    with _Sampler(arm, action) as S:
        for t in ts:
            S.at(t)
            mats = _skin_mats(arm, sm)
            Q = _skin_pos(sm, mats, sm.ov) if len(sm.ov) else np.zeros((0, 3))
            heads = {s: pbs[f"{s}_Upperarm"].head.copy() for s in SIDES if f"{s}_Upperarm" in pbs}
            lat = (heads["L"] - heads["R"]).normalized() if len(heads) == 2 else None
            for s in sides:
                if kind == "neck":
                    pts = _skin_pos(sm, mats, both)
                    piv = pbs[NECK_PIVOT].head.copy()
                    wrist = None
                else:
                    pts = _skin_pos(sm, mats, sm.test_sh[s] if kind == "shoulder" else sm.test[s])
                    piv = pbs[f"{s}_Clavicle"].head.copy() if kind == "shoulder" else heads[s]
                    wrist = pbs[f"{s}_Hand"].head.copy()
                # the whole surface: the inside test's ray crosses all of what a point is in (a box round the
                # hand cut the far side of the thigh off, and hands 1.2 cm inside it read as outside)
                tree = trees.get(t)
                if tree is None:
                    tree = trees[t] = _surface_tree(sm, Q, np.full(3, -np.inf), np.full(3, np.inf))
                out = None if lat is None else (lat if s in ("L", "N") else -lat)
                rows[s].append((pts, piv, tree, out, wrist))
    return rows


# The ways a hand can be moved off the body by turning the arm at the shoulder: out to its own side (the first
# choice: an arm held a little out from the body, resting on the bag or the hip, looks natural), out and
# forward, out and back, forward, back, up. Each is (out, forward, up) weights and a small cost for leaving the
# first choice.
CLEAR_WAYS = (((1, 0, 0), 0.0), ((1, 1, 0), 0.01), ((1, -1, 0), 0.01), ((0, 1, 0), 0.03), ((0, -1, 0), 0.03),
              ((0, 0, 1), 0.04))
CLEAR_WAY_NAMES = ("out", "out+fwd", "out+back", "fwd", "back", "up")
# One more way for an arm in the head (kind "head"): swung out about the vertical through the shoulder, which
# keeps a raised hand at its height (None: an axis, not a way to move toward).
HEAD_WAYS = ((None, 0.0),)
HEAD_WAY_NAMES = ("swing-out",)
# The ways the collarbone moves the shoulder away from the head: down first, down and back, down and forward,
# back, forward.
SHOULDER_WAYS = (((0, 0, -1), 0.0), ((0, -1, -1), 0.01), ((0, 1, -1), 0.01), ((0, -1, 0), 0.03), ((0, 1, 0), 0.03))
SHOULDER_WAY_NAMES = ("down", "down+back", "down+fwd", "back", "fwd")
# The ways the head moves away from the arms at the neck (kind "neck"): tilted toward its left (away from a raised
# right arm), toward its right, back, and tilted and back. Each is (forward, left, up) weights of the axis the
# arms turn about relative to the head (the head itself turns the other way) and a small cost for leaving the
# first choices. A raised hand beside the head keeps its place: a child tilting his head into his waving arm
# tilts it a little less instead (Rafi's greet_01 tilts his big head and hat 25 degrees into his raised arm).
NECK_WAYS = (((1, 0, 0), 0.0), ((-1, 0, 0), 0.0), ((0, 1, 0), 0.02), ((1, 1, 0), 0.01), ((-1, 1, 0), 0.01))
NECK_WAY_NAMES = ("tilt-left", "tilt-right", "back", "tilt-left+back", "tilt-right+back")
NECK_MAX_DEG = 20.0      # the most the head is tilted at the neck to keep the arms out of it
NECK_EASE_S = 0.3        # seconds over which that tilt eases in and out
NECK_BONES = ("NeckTwist01", "Head")   # the bones that share the head's tilt, half each (Tripo animates these two)
NECK_PIVOT = "NeckTwist02"   # the bone between them, whose head the shared tilt turns the head about
HEAD_DROP_L = 0.2        # arm lengths a raised wrist drops under a turn of the arm out of the head that costs as
                         # much as the largest turn: the pass keeps a raised hand up and turns the arm out instead


def clear_body(arm, action, rig=None, cyclic=False, sides=SIDES, verbose=False, kind="body", skip=None, slow=0.0,
               arm_solid=False):
    """Keep each hand outside the rest of the character (body, clothes, bags, pocketed props, hair, a raised
    knee) and above the ground, by turning the arm about the shoulder by the least that clears it (at most
    CLEAR_MAX_DEG), eased in and out over CLEAR_EASE_S: the arm then rests against the bag or the hip instead
    of passing into it.

    How: at every whole frame (the frames the exporter writes) it measures how deep the hand's skin is inside
    the rest of the character. Where it sinks, it finds the least turn that clears it along each of the
    CLEAR_WAYS (out to the side first), picks one way per frame for the whole clip at once (fewest changes of
    way, least turning, out to the side where that works), blends the picks into one smooth way to turn, finds
    the least turn that way at every frame and eases its size in and out so no frame gets less than it needs.
    Where nothing up to CLEAR_MAX_DEG clears the hand, it takes the turn that leaves the least sinking. Writes
    the upper arms' rotation keys at the action's key times and at every whole frame. Returns {side: (largest
    turn in degrees, deepest sinking before in cm, deepest after in cm)} for the sides it changed, or {} when
    nothing needed clearing.

    kind "head": keeps each whole arm (from a third of the way down the upper arm) HEAD_PAD_M clear of the
    head, face, hair and hat instead, turning up to HEAD_MAX_DEG (a raised, waving or cheering arm passes
    beside the face instead of through it). kind "shoulder": keeps the top of each upper arm (the shoulder
    cap, which a turn of the upper arm can't move: it sits on the pivot) HEAD_PAD_M clear of them by turning
    the collarbone (the shoulder drops, or draws back or forward), up to SHOULDER_MAX_DEG; apply runs it before
    the "head" kind. kind "neck": keeps both arms and shoulder caps HEAD_PAD_M clear of the head by tilting
    the head itself away from them at the neck (NECK_WAYS: the turn is shared by NECK_BONES), up to NECK_MAX_DEG,
    eased over NECK_EASE_S; apply runs it first, so a raised hand keeps its place beside the head and the arm
    passes only turn what the tilt leaves (the head pass also counts how far a turn drops a raised wrist,
    HEAD_DROP_L). skip: {side: set of whole frames (numbers)} left alone, such as frames where a hand is
    planted on something. slow (seconds, kind "body"): a calm clip's keep-out (ruling H4): one way for each hand
    over the whole clip (the way whose turns, made slow, add up least), and the turn's size the most any frame
    within `slow` seconds needs, eased over the same time and changing by at most CLEAR_SLOW_RATE_M of hand
    movement a frame (_slow_sizes), with no cut-backs: the hand keeps to one side of each pocket tool instead
    of flipping past it with a per-frame push. arm_solid (kinds "head" and "shoulder"; 2026-11-02, ruling H2,
    S3 deform-r3-3): the whole arm's points, not only the hand's, are tested against the hair counted solid
    (HEAD_HAND_SOLID's test, within HAND_HAIR_REACH_M), as hand_hair_check(parts="arm") measures them; with the
    shoulder kind, the shoulder cap's (test_sh)."""
    rig = rig or analyze(arm, verbose=False)
    if kind == "neck":
        pbs_ = arm.pose.bones
        if (any(n not in pbs_ for n in NECK_BONES + (NECK_PIVOT,))
                or any(f"{s}_Upperarm" not in pbs_ or f"{s}_Hand" not in pbs_ for s in SIDES)):
            return {}
        sides = ["N"]
    else:
        sides = [s for s in sides if f"{s}_Upperarm" in arm.pose.bones]
    if kind == "shoulder":
        hm = _head_model(arm, rig)
        sides = [s for s in sides if f"{s}_Clavicle" in arm.pose.bones and len(hm.test_sh.get(s, ()))]
    times = _key_times(action)
    if len(times) < 2 or not sides:
        return {}
    cb = _ensure_channelbag(arm, action)
    if kind != "neck" and any(_read_quats(cb, f"{s}_Upperarm", times[:1]) is None for s in sides):
        return {}
    lever = {s: (f"{s}_Clavicle" if kind == "shoulder" else f"{s}_Upperarm") for s in sides}
    ways = (SHOULDER_WAYS if kind == "shoulder" else NECK_WAYS if kind == "neck" else CLEAR_WAYS + HEAD_WAYS
            if kind == "head" else CLEAR_WAYS)
    way_names = (SHOULDER_WAY_NAMES if kind == "shoulder" else NECK_WAY_NAMES if kind == "neck"
                 else CLEAR_WAY_NAMES + HEAD_WAY_NAMES if kind == "head" else CLEAR_WAY_NAMES)
    # ways given as an axis to turn about (the neck's, the head pass's swing) rather than a way to move toward
    explicit = [kind == "neck" or wv is None for wv, _ in ways]
    B = arm.data.bones
    arm_len = {s: ((B[f"{s}_Forearm"].head_local - B[f"{s}_Upperarm"].head_local).length
                   + (B[f"{s}_Hand"].head_local - B[f"{s}_Forearm"].head_local).length)
               for s in SIDES if all(f"{s}_{b}" in B for b in ("Upperarm", "Forearm", "Hand"))}
    fps = bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
    F = [float(f) for f in range(math.ceil(times[0]), math.floor(times[-1]) + 1)]
    if len(F) < 2:
        return {}
    T = sorted(set(times) | set(F))
    n = len(F)
    period = (F[-1] - F[0]) if cyclic else 0.0
    win = max((NECK_EASE_S if kind == "neck" else CLEAR_EASE_S) * fps, 1.0)
    headish = kind in ("head", "shoulder", "neck")
    tol = (0.001 if headish else CLEAR_TOL_M) / rig.m_per_unit
    reach = (CLEAR_REACH_M + (HEAD_PAD_M if headish else CLEAR_PAD_M)) / rig.m_per_unit
    dk = dict(pad=HEAD_PAD_M / rig.m_per_unit, parity=True) if headish else _keep_dk(rig)
    max_ang = math.radians(SHOULDER_MAX_DEG if kind == "shoulder" else HEAD_MAX_DEG if kind == "head"
                           else NECK_MAX_DEG if kind == "neck" else CLEAR_MAX_DEG)
    rows = _clear_measure(arm, rig, action, F, sides, margin_ang=max_ang, kind=kind)
    up = Vector((0.0, 0.0, 1.0))
    nw = len(ways)
    result = {}
    dk_all = dk
    for s in sides:
        # the head kind keeps the hand and fingers out of the hair counted as solid (HEAD_HAND_SOLID), and with
        # arm_solid the whole arm; the shoulder kind with arm_solid, the shoulder cap
        hm_s = _head_model(arm, rig) if kind in ("head", "shoulder") else None
        solid = (np.ones(len(hm_s.test[s]), dtype=bool) if arm_solid else hm_s.test_hand[s]
                 if HEAD_HAND_SOLID else None) if kind == "head" else (
            np.ones(len(hm_s.test_sh[s]), dtype=bool) if kind == "shoulder" and arm_solid else None)
        dk = (dict(dk_all, solid=solid, solid_reach=HAND_HAIR_REACH_M / rig.m_per_unit) if solid is not None
              else dk_all)
        # the ground: the head pass may not push an arm any deeper into it than the clip already has it
        # (the neck pass turns the head, not the arms: no ground)
        grounds = [rig.ground_z if kind == "body" else -math.inf if kind == "neck"
                   else min(rig.ground_z, float(row[0][:, 2].min()) - tol) for row in rows[s]]
        before = [float(_depths(row[2], row[0], reach, grounds[i], **dk).max(initial=0.0))
                  for i, row in enumerate(rows[s])]
        frozen = set((skip or {}).get(s, ()))
        sink = [i for i, d in enumerate(before) if d > tol and F[i] not in frozen]
        if not sink or rows[s][0][3] is None:
            continue
        R, E = [], []          # per frame: shoulder-to-hand vector, and the hand's way off the body for each way
        for pts, pivot, srf, out, _w in rows[s]:
            fwd = (out if s in ("L", "N") else -out).cross(up).normalized()
            R.append(Vector(pts.mean(axis=0)) - pivot)
            row_e = []
            for wv, _ in ways:
                if wv is None:   # the vertical, turning the way that carries the arm out
                    row_e.append(up if up.cross(R[-1]).dot(out) >= 0.0 else -up)
                    continue
                a, b, c = wv
                # the neck's: the axis itself (forward, left, up); the others: out, forward, up
                row_e.append((fwd * a + out * b + up * c).normalized() if kind == "neck"
                             else (out * a + fwd * b + up * c).normalized())
            E.append(row_e)

        def axis(i, e, k=None):
            if k is not None and explicit[k]:
                return e.normalized() if e.length > 1e-9 else None
            u = R[i].cross(e)
            return u.normalized() if u.length > 0.3 * R[i].length else None

        # 1. the least turn along each way at every frame where the hand sinks
        cost = [[ways[k][1] for k in range(nw)] for _ in range(n)]
        need_w = {}
        for i in sink:
            pts, pivot, srf, _, wrist = rows[s][i]
            piv = np.array(pivot)
            for k in range(nw):
                u = axis(i, E[i][k], k)
                if u is None:
                    cost[i][k] = math.inf
                    continue
                g = need_w.get((i - 1, k), (math.radians(3.0), 0))[0]
                a, left = _least_along(srf, pts - piv, piv, u, grounds[i], tol, reach, max_ang, g, dk=dk)
                need_w[(i, k)] = (a, left)
                cost[i][k] += (a / max_ang) ** 2 + 4.0 * (left * rig.m_per_unit / 0.01) ** 2
                if kind == "head" and wrist is not None and s in arm_len:
                    # a turn that drops a raised hand (a wave beside the hat brought down in front of the face)
                    drop = wrist.z - (Matrix.Rotation(a, 3, u) @ (wrist - pivot) + pivot).z
                    cost[i][k] += (max(0.0, drop) / (HEAD_DROP_L * arm_len[s])) ** 2
        # 2. one way per frame for the whole clip (Viterbi: per-frame cost plus a cost for changing way)
        def change(k, j):
            if explicit[k] != explicit[j]:   # an axis and a way to move toward: unlike things
                return 0.5
            return 0.5 * (1.0 - E[0][k].dot(E[0][j]))
        slow_mode = slow > 0.0 and kind == "body"
        if slow_mode:
            # a calm clip: one way for the whole clip, the one whose slow turns add up least (and leave least)
            arm_m = float(np.mean([r.length for r in R])) * rig.m_per_unit
            rate = CLEAR_SLOW_RATE_M / max(arm_m, 0.05)
            swin = max(slow * fps, 1.0)
            sink_set = set(sink)
            best_k, slow_costs = None, {}
            for k in range(nw):
                if explicit[k] or any(cost[i][k] == math.inf for i in sink):
                    continue
                nk = [need_w[(i, k)][0] if i in sink_set else 0.0 for i in range(n)]
                lk = max((need_w[(i, k)][1] for i in sink), default=0.0)
                env = _slow_sizes(F, nk, swin, period, rate)
                c = sum(env) / n / max_ang + ways[k][1] + 4.0 * (lk * rig.m_per_unit / 0.01) ** 2
                slow_costs[way_names[k]] = round(c, 4)
                if best_k is None or c < slow_costs[way_names[best_k]]:
                    best_k = k
            if best_k is None:
                slow_mode = False
            else:
                pick = [best_k] * n
        if not slow_mode:
            acc = [cost[0][:]]
            back = []
            for i in range(1, n):
                row, bk = [], []
                for k in range(nw):
                    j = min(range(nw), key=lambda j: acc[-1][j] + change(j, k))
                    row.append(acc[-1][j] + change(j, k) + cost[i][k])
                    bk.append(j)
                acc.append(row)
                back.append(bk)
            k = min(range(nw), key=lambda j: acc[-1][j])
            pick = [k]
            for bk in reversed(back):
                k = bk[k]
                pick.append(k)
            pick.reverse()
        # 3. blend the picked ways into one smooth way, 4. the least turn that way, eased in and out
        dwin = 2.0 * win
        axes, need = [None] * n, [0.0] * n
        any_axis = any(explicit[k] for k in set(pick))
        for i in range(n):
            acc_e = Vector()
            for j in range(n):
                d = _cyc_dist(F[i], F[j], period)
                if d <= dwin:
                    wgt = 0.5 + 0.5 * math.cos(math.pi * d / dwin)
                    if any_axis:   # axes picked: blend the axes themselves
                        uj = axis(j, E[j][pick[j]], pick[j])
                        if uj is not None:
                            acc_e += uj * wgt
                    else:
                        acc_e += E[j][pick[j]] * wgt
            if any_axis:
                axes[i] = acc_e.normalized() if acc_e.length > 1e-9 else None
            else:
                axes[i] = axis(i, acc_e.normalized()) if acc_e.length > 1e-9 else None
            if axes[i] is None:
                axes[i] = axis(i, E[i][pick[i]], pick[i])
        left_at = [0.0] * n   # the sinking each frame keeps with its own least turn
        for i in sink:
            if axes[i] is None:
                continue
            pts, pivot, srf, *_ = rows[s][i]
            piv = np.array(pivot)
            g = need_w.get((i, pick[i]), (math.radians(3.0), 0))[0]
            need[i], left_at[i] = _least_along(srf, pts - piv, piv, axes[i], grounds[i], tol, reach, max_ang, g,
                                               dk=dk)
        if max(need) < math.radians(0.2):
            continue
        size = _slow_sizes(F, need, swin, period, rate) if slow_mode else _ease_sizes(F, need, win, period)
        # toward frames left alone (a planted hand), the turn tapers to nothing over the same ease, instead of
        # stopping dead at the first of them
        if frozen:
            fz = [j for j in range(n) if F[j] in frozen]
            for i in range(n):
                dz = min(_cyc_dist(F[i], F[j], period) for j in fz)
                if dz <= win:
                    size[i] *= 0.5 - 0.5 * math.cos(math.pi * dz / (win + 1.0))
        wf = [axes[i] * min(size[i], max_ang) if axes[i] is not None and size[i] > 1e-6 and F[i] not in frozen
              else Vector() for i in range(n)]
        pre = [w.length for w in wf]
        cut = {}
        d_at = {}
        for i, (pts, pivot, srf, *_) in enumerate(rows[s]):
            if before[i] > tol or wf[i].length > 1e-7:
                piv = np.array(pivot)
                P0i = pts - piv

                def deep_at(w):
                    return float(_depths(srf, _turned(P0i, piv, w), reach, grounds[i], **dk).max(initial=0.0))

                d = deep_at(wf[i])
                # an eased turn bigger than this frame's own need may carry the hand into the ground or another
                # part of the body (Skywright's left thumb into his jacket's hem as he lands from the jump; a hand
                # easing onto a contact into the ground): it is cut back to the most this frame takes without
                # sinking deeper than its own least turn leaves it
                allow = max(tol, left_at[i])
                wl = wf[i].length
                if d > allow + 0.5 * tol and wl > 1e-7 and not slow_mode:
                    lo_s, hi_s = min(1.0, need[i] / wl), 1.0
                    if deep_at(wf[i] * lo_s) <= allow + 0.5 * tol:
                        for _ in range(7):
                            mid = 0.5 * (lo_s + hi_s)
                            if deep_at(wf[i] * mid) <= allow:
                                lo_s = mid
                            else:
                                hi_s = mid
                        wf[i] = wf[i] * lo_s
                        cut[i] = wf[i].length
                        d = deep_at(wf[i])
                d_at[i] = d
        if cut and not slow_mode:
            # a frame cut back below its neighbours' turn pops in one frame: Skywright's idle right glove on the
            # satchel is cleared by a narrow gap about 13 deg out at some frames and only by the wide clearance
            # from about 17 deg at others, and the eased turn between the two sinks. Round the cut frames
            # (CLEAR_SMOOTH_S) the turn's size is chosen again for all of them at once (_smooth_sizes: least
            # sinking, then nearest the eased plan, changing as the plan does), smoothed over five frames (which
            # takes out the grid's steps) and measured again.
            N = n - 1 if cyclic and n > 2 else n
            reach_f = max(1.0, CLEAR_SMOOTH_S * fps)
            cut_k = sorted({i % N for i in cut})
            free = [axes[i] is not None and F[i] not in frozen for i in range(N)]
            dist_c = [min(_cyc_dist(F[i], F[j], period) for j in cut_k) for i in range(N)]
            near = [free[i] and dist_c[i] <= reach_f for i in range(N)]
            if cyclic and n > 2 and all(near):   # the whole loop: it is broken at the frame furthest from a cut
                near[max(range(N), key=lambda i: dist_c[i])] = False
            allow_at = [max(tol, left_at[i]) for i in range(N)]

            def deep_i(i, a):
                pts, pivot, srf, *_ = rows[s][i]
                piv = np.array(pivot)
                w = axes[i] * a if a > 1e-9 else Vector()
                return float(_depths(srf, _turned(pts - piv, piv, w), reach, grounds[i], **dk).max(initial=0.0))

            sizes = [wf[i].length for i in range(N)]
            runs = _runs(near, cyclic and n > 2)
            for run in runs:
                lo_i, hi_i = run[0] - 1, run[-1] + 1
                ring = cyclic and n > 2
                lo_fix = sizes[lo_i % N] if (ring or lo_i >= 0) else None
                hi_fix = sizes[hi_i % N] if (ring or hi_i < N) else None
                for i, a in zip(run, _smooth_sizes(run, pre, deep_i, allow_at, tol, max_ang, lo_fix, hi_fix)):
                    sizes[i] = a
            smooth = {}
            for run in runs:
                for i in run:
                    acc_v = 0.0
                    for dd, wt in ((-2, 1.0), (-1, 4.0), (0, 6.0), (1, 4.0), (2, 1.0)):
                        j = (i + dd) % N if cyclic and n > 2 else _clamp(i + dd, 0, N - 1)
                        acc_v += wt * sizes[j]
                    smooth[i] = acc_v / 16.0
            for i, a in smooth.items():
                wf[i] = axes[i] * a if a > 1e-7 else Vector()
                d_at[i] = deep_i(i, a)
            if cyclic and n > 2:   # the last frame is the first
                wf[n - 1] = wf[0].copy()
                if 0 in d_at:
                    d_at[n - 1] = d_at[0]
        after = max(d_at.values(), default=0.0)
        # key times between whole frames take the turn of the frames either side
        full = []
        for t in T:
            j = _clamp(int(math.floor(t - F[0])), 0, n - 2)
            full.append(wf[j].lerp(wf[j + 1], _clamp(t - F[j], 0.0, 1.0)))
        # the neck pass turned the arms relative to the head: the head turns the other way, shared by NECK_BONES
        # (each written after the one above it, so each turns about its own place on the turned neck)
        for name, share in (((n, -1.0 / len(NECK_BONES)) for n in NECK_BONES) if kind == "neck"
                            else ((lever[s], 1.0),)):
            old = _read_quats(cb, name, T)
            if old is None:   # a bone the clip never moves: it stays at its pose
                old = [arm.pose.bones[name].rotation_quaternion.copy() for _ in T]
            new = list(old)
            with _Sampler(arm, action) as S:
                for m, t in enumerate(T):
                    w = full[m] * share
                    if w.length < 1e-7:
                        continue
                    S.at(t)
                    pb = arm.pose.bones[name]
                    head = pb.head.copy()
                    Mn = (Matrix.Translation(head) @ Matrix.Rotation(w.length, 4, w.normalized())
                          @ Matrix.Translation(-head) @ pb.matrix)
                    new[m] = arm.convert_space(pose_bone=pb, matrix=Mn, from_space="POSE",
                                               to_space="LOCAL").to_quaternion()
            _write_quat_keys(cb, name, T, new)
        cm = rig.m_per_unit * 100
        used = collections.Counter(pick[i] for i in sink)
        result[s] = (math.degrees(max(w.length for w in wf)), max(before) * cm, after * cm,
                     {way_names[k]: c for k, c in used.items()})
        if slow_mode and verbose:
            print("HANDS clear_body slow", action.name, s, "ways", slow_costs, "picked", way_names[pick[0]])
    if verbose and result:
        print("HANDS clear_body", action.name, result)
    return result


def _keep_dk(rig):
    """The keep-out's inside-test options for _depths: the room kept (CLEAR_PAD_M) and the confirming ray's
    reach (CLEAR_RAY_M)."""
    return dict(pad=CLEAR_PAD_M / rig.m_per_unit, ray=CLEAR_RAY_M / rig.m_per_unit)


def body_sinking(arm, action, rig=None, sides=SIDES, step=None):
    """{side: deepest sinking of the hand and the end of the forearm into the room the keep-out keeps round the
    rest of the character (CLEAR_PAD_M), or below the ground, cm}, measured as clear_body measures it, at whole
    frames (every `step` frames; by default at most CLEAR_SAMPLES moments). hand_body_check gives the skin's
    own depth inside, with no room."""
    rig = rig or analyze(arm, verbose=False)
    f0, f1 = action.frame_range
    n = int(math.floor(f1 - f0)) + 1
    st = step or max(1, math.ceil(n / CLEAR_SAMPLES))
    ts = [f0 + i for i in range(0, n, st)]
    rows = _clear_measure(arm, rig, action, ts, sides)
    reach = (CLEAR_REACH_M + CLEAR_PAD_M) / rig.m_per_unit
    dk = _keep_dk(rig)
    out = {}
    for s in sides:
        worst = 0.0
        for row in rows[s]:
            worst = max(worst, float(_depths(row[2], row[0], reach, rig.ground_z, **dk).max(initial=0.0)))
        out[s] = worst * rig.m_per_unit * 100
    return out

HEAD_CHECK_RAYS = ((0, 0, 1), (1, 0, 0.3), (-1, 0, 0.3), (0, 1, 0.3), (0, -1, 0.3), (0.5, 0.5, 1))
HEAD_CHECK_NEAR_M = 0.08   # metres: arm skin further than this from the head surface is not tested
_HEAD_RAY_DIRS = [Vector(d).normalized() for d in HEAD_CHECK_RAYS]


def _head_check_model(arm, rig):
    """The head surface and the arm vertices of head_check (dominant bone of each skin vertex). Cached."""
    if "head_check" in rig.cache:
        return rig.cache["head_check"]
    sm = _skin_model(arm, rig)
    dom = [sm.names[sm.I[i, int(np.argmax(sm.W[i]))]] if sm.W[i].max() > 0 else "" for i in range(len(sm.P))]
    headv = np.array([n.startswith("Neck") or n in ("Head", "FacialBone") or n.endswith("Eye") for n in dom])
    tri = sm.T[headv[sm.T].all(axis=1)] if len(sm.T) else sm.T
    hv, inv = np.unique(tri, return_inverse=True)
    parts = ("Forearm", "Hand", "Thumb", "Index", "Mid", "Ring", "Pinky", "Upperarm")
    armv = {s: np.array([i for i, n in enumerate(dom) if n.startswith(s + "_") and any(k in n for k in parts)],
                        dtype=np.int64) for s in SIDES}
    res = (hv, np.asarray(inv).reshape(-1, 3), armv, dom)
    rig.cache["head_check"] = res
    return res


def head_check(arm, action, rig=None, step=1):
    """Arm skin inside the head at whole frames of `action` (every `step`): {side: (vertices inside at the
    worst frame, that frame, deepest in cm, frames with any inside)}, for the sides with any."""
    rig = rig or analyze(arm, verbose=False)
    sm = _skin_model(arm, rig)
    hv, htri, armv, dom = _head_check_model(arm, rig)
    if not len(htri):
        return {}
    f0, f1 = action.frame_range
    frames = [float(f) for f in range(int(math.ceil(f0)), int(math.floor(f1)) + 1, max(1, int(step)))]
    near = HEAD_CHECK_NEAR_M / rig.m_per_unit
    far = 0.5 / rig.m_per_unit
    dirs = [Vector(d).normalized() for d in HEAD_CHECK_RAYS]
    out = {}

    def crossings(bvh, p, d):
        n, o = 0, p.copy()
        for _ in range(40):
            hit = bvh.ray_cast(o, d, far)
            if hit[0] is None:
                break
            n += 1
            o = hit[0] + d * (1e-5 / rig.m_per_unit)
        return n

    with _Sampler(arm, action) as S:
        for f in frames:
            S.at(f)
            mats = _skin_mats(arm, sm)
            H = _skin_pos(sm, mats, hv)
            lo, hi = H.min(axis=0) - near, H.max(axis=0) + near
            bvh = None
            for s in SIDES:
                idx = armv[s]
                if not len(idx):
                    continue
                A = _skin_pos(sm, mats, idx)
                box = np.all((A > lo) & (A < hi), axis=1)
                if not box.any():
                    continue
                if bvh is None:
                    bvh = BVHTree.FromPolygons(H.tolist(), htri.tolist(), all_triangles=True)
                cnt, deep = 0, 0.0
                for p in A[box]:
                    pv = Vector(p)
                    hit = bvh.find_nearest(pv, near)
                    if hit[0] is None:
                        continue
                    if sum(crossings(bvh, pv, d) % 2 for d in dirs) >= 4:
                        cnt += 1
                        deep = max(deep, hit[3])
                if cnt:
                    c0, f_w, d0, nf = out.get(s, (0, f, 0.0, 0))
                    if cnt > c0:
                        c0, f_w = cnt, f
                    out[s] = (c0, f_w, max(d0, deep * rig.m_per_unit * 100), nf + 1)
    return out


HAND_HAIR_MAX_MM = 2.0   # millimetres of hand or finger skin inside the head, face or hair (counted solid) the
                         # build lets pass (hand_hair_check)
ARM_HAIR_MAX_MM = 0.0    # hand_hair_check(parts="arm"): upper-arm and forearm skin deeper than this in the head and
                         # hair (counted solid) is counted (ruling H2: the arms at least 3 mm off it; reported)


def hand_hair_check(arm, action, rig=None, step=1, parts="hand", limit_mm=None):
    """Hand and finger skin inside the head, face and hair at whole frames of `action` (every `step`), the hair
    counted solid: a vertex is inside by the side of the nearest head surface alone, as the deformation critics'
    contact check takes it (head_check's ray parity lets a hand through a head of open hair cards), deeper than
    the same vertex at rest. parts="arm": the upper arm's and the forearm's skin instead (their twist bones
    with them; ruling H2, 2026-11-02: the fall's lying upper arm in the hair), counted from limit_mm
    (ARM_HAIR_MAX_MM). {side: (vertices more than the limit inside at the worst frame, that frame, deepest in mm,
    frames with any)}, for the sides with any."""
    rig = rig or analyze(arm, verbose=False)
    sm = _skin_model(arm, rig)
    hv, htri, _armv, dom = _head_check_model(arm, rig)
    if not len(htri):
        return {}
    handv = {}
    for s_ in SIDES:
        if parts == "arm":
            names = {f"{s_}_{b}" for b in ("Upperarm", "UpperarmTwist01", "UpperarmTwist02", "Forearm",
                                           "ForearmTwist01", "ForearmTwist02")}
        else:
            names = {f"{s_}_Hand"} | {f"{s_}_{d}{i}" for d in DIGITS for i in (1, 2, 3)}
        handv[s_] = np.array([i for i, n in enumerate(dom) if n in names], dtype=np.int64)
    near = HAND_HAIR_REACH_M / rig.m_per_unit
    lim_mm = limit_mm if limit_mm is not None else (ARM_HAIR_MAX_MM if parts == "arm" else HAND_HAIR_MAX_MM)
    lim = lim_mm * 0.001 / rig.m_per_unit

    def depth(bvh, A):
        d = np.zeros(len(A))
        for j, p in enumerate(A):
            pv = Vector(p)
            hit = bvh.find_nearest(pv, near)
            if hit[0] is not None:
                d[j] = max(0.0, -(pv - hit[0]).dot(hit[1]))
        return d

    H0 = sm.P[hv]
    bvh0 = BVHTree.FromPolygons(H0.tolist(), htri.tolist(), all_triangles=True)
    base = {s_: depth(bvh0, sm.P[handv[s_]]) for s_ in SIDES if len(handv[s_])}
    f0, f1 = action.frame_range
    frames = [float(f) for f in range(int(math.ceil(f0)), int(math.floor(f1)) + 1, max(1, int(step)))]
    out = {}
    with _Sampler(arm, action) as S:
        for f in frames:
            S.at(f)
            mats = _skin_mats(arm, sm)
            H = _skin_pos(sm, mats, hv)
            lo, hi = H.min(axis=0) - near, H.max(axis=0) + near
            bvh = None
            for s_ in base:
                A = _skin_pos(sm, mats, handv[s_])
                box = np.all((A > lo) & (A < hi), axis=1)
                if not box.any():
                    continue
                if bvh is None:
                    bvh = BVHTree.FromPolygons(H.tolist(), htri.tolist(), all_triangles=True)
                e = depth(bvh, A[box]) - base[s_][box]
                cnt = int((e > lim).sum())
                if cnt:
                    c0, f_w, d0, nf = out.get(s_, (0, f, 0.0, 0))
                    if cnt > c0:
                        c0, f_w = cnt, f
                    out[s_] = (c0, f_w, max(d0, float(e.max()) * rig.m_per_unit * 1000), nf + 1)
    return out


HAND_BODY_MAX_MM = 3.0   # millimetres of hand skin, or forearm skin within CLEAR_FOREARM_M of the wrist, inside
                         # the rest of the character (body, clothes, props) a build lets pass (hand_body_check,
                         # ruling H3)
HAND_BODY_NEAR_M = 0.04  # metres: skin further than this from the body's surface is not tested (as the critics do)
HAND_BODY_RAY_M = 0.3    # metres the confirming ray reaches (as the critics' full-skin probe)
HAND_TRAY_MAX_MM = 0.05  # (2026-11-05, contact-r5-1) millimetres of hand or sleeve-end skin a build lets go into a
                         # chalk tray (the actions' chalk_tray_box_m; hand_body_check's "tray"): none
HAND_OTHER_MAX_MM = 1.0  # (2026-11-05, contact-r5-2) millimetres a hand's skin, or its sleeve's end, may go into
                         # the other arm's hand and forearm (a hand resting on the other sleeve) where the
                         # behaviour's other_arm is on (hand_body_check's "other")


def _hand_body_model(arm, rig):
    """hand_body_check's sets, as the contact critics' full-skin probe takes them: the body is every triangle
    of the mesh (its own vertices, not welded) whose three corners each carry less than CLEAR_ARM_W of both
    arms' weight together; per side, every hand vertex (at least half on the hand and fingers) and every
    forearm vertex within CLEAR_FOREARM_M of the wrist (_skin_model). Cached."""
    if "hand_body" in rig.cache:
        return rig.cache["hand_body"]
    sm = _skin_model(arm, rig)
    T = sm.T
    tri = T[(sm.armw[T] < CLEAR_ARM_W).all(axis=1)] if len(T) else T
    used, loc = np.unique(tri, return_inverse=True)
    res = (used, np.asarray(loc).reshape(-1, 3))
    rig.cache["hand_body"] = res
    return res


def _other_arm_raw(arm, rig, side):
    """hand_body_check's other arm, as the contact critics take it (2026-11-05, contact-r5-2): every triangle of
    the mesh (its own vertices) whose three corners are each at least half on `side`'s hand, fingers and
    forearm (its twist bones too). (used vertices, triangles on them). Cached."""
    key = f"other_raw_{side}"
    if key in rig.cache:
        return rig.cache[key]
    sm = _skin_model(arm, rig)
    fingers = [n for d in DIGITS for n in rig.hands[side].digits[d].bones]
    w = sm.wsum([f"{side}_Hand"] + fingers + [f"{side}_Forearm", f"{side}_ForearmTwist01", f"{side}_ForearmTwist02"])
    T = sm.T
    tri = T[(w[T] >= 0.5).all(axis=1)] if len(T) else T
    used, loc = np.unique(tri, return_inverse=True)
    res = (used, np.asarray(loc).reshape(-1, 3))
    rig.cache[key] = res
    return res


OTHER_CLEAR_PAD_M = 0.0025    # (2026-11-05, contact-r5-2) metres _other_arm_clear keeps a free hand's skin, and its
                              # sleeve's end, off the other arm's hand and forearm on this welded surface (2 mm left
                              # 1.8 mm by the contact critics' own triangles at the fall's f51; they asked 2)
OTHER_CLEAR_TOL_M = 0.0002    # metres of that room a frame may still take
OTHER_CLEAR_MAX_DEG = 10.0    # the most it turns an arm at the shoulder
OTHER_CLEAR_EASE_F = 4        # frames over which the turn eases in and out (to nothing at a held frame)


def _other_arm_clear(arm, rig, act, times, held=None):
    """Keep each free hand off the other arm (2026-11-05, contact-r5-2): at every whole frame where a hand's skin
    or its sleeve's end (_skin_model's hand_v and cuff_v) comes into OTHER_CLEAR_PAD_M of the other side's hand
    and forearm (_lower_arm_model's surface, as hand_body_check takes it) by more than OTHER_CLEAR_TOL_M, the arm
    turns about the shoulder by the least that clears it, along one way for the side (out to its side, up,
    forward or back: the one that clears the worst frame with the least turn), never lower into the ground than
    the hand already is; the turns ease in and out over OTHER_CLEAR_EASE_F frames, to nothing at a held frame
    (held: {side: times} left alone, such as a hand planted on the ground). Writes the arms' keys at the whole
    frames. Returns a note or None."""
    T = _whole_frames(times)
    n = len(T)
    if n < 3:
        return None
    sm = _skin_model(arm, rig)
    mpu = rig.m_per_unit
    near = HAND_BODY_NEAR_M / mpu
    ray = HAND_BODY_RAY_M / mpu
    pad = OTHER_CLEAR_PAD_M / mpu
    tol = OTHER_CLEAR_TOL_M / mpu
    lms = {s: _lower_arm_model(arm, rig, s) for s in SIDES}
    held = held or {}
    up = Vector((0.0, 0.0, 1.0))
    pbs = arm.pose.bones
    if any(f"{s}_Upperarm" not in pbs or s not in sm.hand_v for s in SIDES):
        return None
    ways_n = ("out", "up", "forward", "back")
    hits = {s: {} for s in SIDES}   # k -> (depth, A (points), wrist, shoulder, ground, surface, lateral)

    def turned(A, Sh, W, e, a):
        u = (W - Sh).cross(e)
        if u.length < 1e-9:
            return None
        M = np.array(Matrix.Rotation(math.radians(a), 3, u.normalized()))
        return (A - np.array(Sh)) @ M.T + np.array(Sh)

    def way_vec(s, lat, name):
        out = lat if s == "L" else -lat
        fwd = lat.cross(up)   # the character's forward (+X when its left is +Y)
        return {"out": out, "up": up, "forward": fwd, "back": -fwd}[name]

    with _Sampler(arm, act) as S:
        for k, t in enumerate(T):
            if abs(t - round(t)) > 1e-6:
                continue
            S.at(t)
            mats = None
            for s in SIDES:
                o = "R" if s == "L" else "L"
                if t in held.get(s, ()) or not len(lms[o].otri):
                    continue
                if mats is None:
                    mats = _skin_mats(arm, sm)
                A = _skin_pos(sm, mats, np.concatenate([sm.hand_v[s], sm.cuff_v[s]]))
                Q = _skin_pos(sm, mats, lms[o].idx)
                lo, hi = Q.min(axis=0) - near - pad, Q.max(axis=0) + near + pad
                if not np.all((A > lo) & (A < hi), axis=1).any():
                    continue
                srf = _surface_tree(lms[o], Q, np.full(3, -np.inf), np.full(3, np.inf))
                gz = min(rig.ground_z, float(A[:, 2].min()))
                d = float(_depths(srf, A, near, gz, pad=pad, ray=ray).max(initial=0.0))
                if d <= tol:
                    continue
                lat = (pbs["L_Upperarm"].head - pbs["R_Upperarm"].head).normalized()
                hits[s][k] = (d, A, pbs[f"{s}_Hand"].head.copy(), pbs[f"{s}_Upperarm"].head.copy(), gz, srf, lat)
    plan, report = {}, []
    for s in SIDES:
        if not hits[s]:
            continue

        def need(k, name, s=s):
            d, A, W, Sh, gz, srf, lat = hits[s][k]
            e = way_vec(s, lat, name)

            def dep(a):
                X = turned(A, Sh, W, e, a)
                return math.inf if X is None else float(_depths(srf, X, near, gz, pad=pad, ray=ray).max(initial=0.0))
            if dep(OTHER_CLEAR_MAX_DEG) > tol:
                return None
            lo_a, hi_a = 0.0, OTHER_CLEAR_MAX_DEG
            for _ in range(14):
                mid = 0.5 * (lo_a + hi_a)
                if dep(mid) <= tol:
                    hi_a = mid
                else:
                    lo_a = mid
            return hi_a

        kw = max(hits[s], key=lambda k: hits[s][k][0])
        cands = [(a, nm) for nm in ways_n for a in [need(kw, nm)] if a is not None]
        if not cands:
            report.append(f"{s} {hits[s][kw][0] * mpu * 1000:.1f} mm into the room at f{T[kw]:g}: no turn up to"
                          f" {OTHER_CLEAR_MAX_DEG:g} deg clears it")
            continue
        _a, way = min(cands)
        nd = [0.0] * n
        for k in hits[s]:
            a = need(k, way)
            nd[k] = OTHER_CLEAR_MAX_DEG if a is None else a
        heldk = [k for k in range(n) if T[k] in held.get(s, ())]
        env = [0.0] * n
        for k in range(n):
            if T[k] in held.get(s, ()):
                continue
            v = 0.0
            for j in hits[s]:
                dj = abs(T[k] - T[j])
                if dj <= OTHER_CLEAR_EASE_F:
                    v = max(v, nd[j] * (0.5 + 0.5 * math.cos(math.pi * dj / (OTHER_CLEAR_EASE_F + 1))))
            dist = min((abs(T[k] - T[j]) for j in heldk), default=math.inf)
            env[k] = max(nd[k], v * min(1.0, dist / (OTHER_CLEAR_EASE_F + 1)))
        plan[s] = (env, way)
        report.append(f"{s} {hits[s][kw][0] * mpu * 1000:.1f} mm into the {OTHER_CLEAR_PAD_M * 1000:g} mm of room at"
                      f" f{T[kw]:g} (frames {len(hits[s])}): turned {way} at the shoulder up to {max(env):.2f} deg")
    if plan:
        lat_c = {}

        def solve(k, s, Mu, Ml, Mh):
            if s not in plan or plan[s][0][k] <= 1e-6:
                return None
            if k not in lat_c:
                lat_c[k] = (pbs["L_Upperarm"].head - pbs["R_Upperarm"].head).normalized()
            e = way_vec(s, lat_c[k], plan[s][1])
            Sh, E0, W0 = Mu.translation, Ml.translation, Mh.translation
            u = (W0 - Sh).cross(e)
            if u.length < 1e-9:
                return None
            Rm = Matrix.Rotation(math.radians(plan[s][0][k]), 3, u.normalized())
            return Sh + Rm @ (E0 - Sh), Sh + Rm @ (W0 - Sh), Rm @ Mh.to_3x3()

        _arm_pass(arm, act, T, solve, sides=sorted(plan))
    if not report:
        return None
    return "kept off the other arm: " + "; ".join(report)


def hand_body_check(arm, action, rig=None, step=1, other=None):
    """How deep the hand's skin, and the forearm's within CLEAR_FOREARM_M of the wrist, goes inside the rest of
    the character (body, clothes, props: the other arm and the ground are not counted) at whole frames of
    `action` (every `step`). Two measures, both from the contact critics' full-skin probe (a vertex within
    HAND_BODY_NEAR_M of the body on the inner side of its nearest point, confirmed by a ray from it away from
    that point that leaves through the back of a triangle within HAND_BODY_RAY_M): "raw" takes the inner side
    by the nearest triangle's own normal on the mesh as it is, exactly as the critics do; the checked measure
    takes it by the angle-weighted normal at the nearest point (an edge's or a corner's, on welded vertices,
    _depths), which a face normal gets wrong beside a crease (Rafi's idle cuff read 38 mm "in" his thigh
    where 14 rays out of 14 cross the body an even number of times: outside). The build checks the second.
    {side: dict(hand=(deepest mm, frame, frames over HAND_BODY_MAX_MM), cuff=(the same for the forearm skin),
    raw_hand=(deepest mm, frame), raw_cuff=(deepest mm, frame))} for every side with skin to test.
    other (2026-11-05, contact-r5-2; None: the behaviour's other_arm, default on): the hand's and the sleeve
    end's skin inside the other arm's hand and forearm too, the same two ways (_lower_arm_model, welded;
    _other_arm_raw, as the critics take it): other=(deepest mm, frame, frames over HAND_OTHER_MAX_MM) and
    raw_other=(deepest mm, frame). An action with a chalk tray (gestures.py's chalk_tray_box_m; 2026-11-05,
    contact-r5-1): tray=(deepest mm under the tray's top inside its block, outside the chalk's hole, frame,
    frames over HAND_TRAY_MAX_MM)."""
    rig = rig or analyze(arm, verbose=False)
    sm = _skin_model(arm, rig)
    km = _keep_model(arm, rig)
    used, tri = _hand_body_model(arm, rig)
    if not len(tri):
        return {}
    if other is None:
        other = behavior_for(action.name).get("other_arm", True)
    box = action.get("chalk_tray_box_m")
    tray = None
    if box is not None and len(box) >= 19:
        bx = [float(v) for v in box]
        mpu_ = rig.m_per_unit
        tray = dict(o=np.array(bx[0:3]) / mpu_, n=np.array(bx[3:6]), u=np.array(bx[6:9]), r=np.array(bx[9:12]),
                    w=bx[12] / mpu_, d=bx[13] / mpu_, t=bx[14] / mpu_, hole=np.array(bx[15:18]) / mpu_,
                    hr=bx[18] / mpu_)
    near = HAND_BODY_NEAR_M / rig.m_per_unit
    far = HAND_BODY_RAY_M / rig.m_per_unit
    mm = rig.m_per_unit * 1000
    sets = {s_: {"hand": sm.hand_v[s_], "cuff": sm.cuff_v[s_]} for s_ in SIDES if s_ in sm.hand_v}
    out = {s_: {k: [0.0, None, 0] for k in ("hand", "cuff", "raw_hand", "raw_cuff")} for s_ in sets}
    lower = {s_: (_lower_arm_model(arm, rig, s_), _other_arm_raw(arm, rig, s_)) for s_ in SIDES} if other else {}
    if other:
        for s_ in sets:
            out[s_]["other"] = [0.0, None, 0]
            out[s_]["raw_other"] = [0.0, None, 0]
    if tray is not None:
        for s_ in sets:
            out[s_]["tray"] = [0.0, None, 0]
    f0, f1 = action.frame_range
    frames = [float(f) for f in range(int(math.ceil(f0)), int(math.floor(f1)) + 1, max(1, int(step)))]
    with _Sampler(arm, action) as S:
        for f in frames:
            S.at(f)
            mats = _skin_mats(arm, sm)
            V = _skin_pos(sm, mats, used)
            lo, hi = V.min(axis=0) - near, V.max(axis=0) + near
            bvh = srf = None
            for s_, kinds in sets.items():
                for k, idx in kinds.items():
                    if not len(idx):
                        continue
                    A = _skin_pos(sm, mats, idx)
                    box = np.all((A > lo) & (A < hi), axis=1)
                    if not box.any():
                        continue
                    if bvh is None:
                        bvh = BVHTree.FromPolygons(V.tolist(), tri.tolist(), all_triangles=True)
                        srf = _surface_tree(km, _skin_pos(km, mats, km.ov), np.full(3, -np.inf), np.full(3, np.inf))
                    raw = 0.0
                    for p in A[box]:
                        pv = Vector(p)
                        loc, nrm, _fi, d = bvh.find_nearest(pv, near)
                        if loc is None or d < 1e-9:
                            continue
                        D = pv - loc
                        if D.dot(nrm) >= 0.0:
                            continue
                        dv = D.normalized()
                        hit, hn, _, _ = bvh.ray_cast(pv, dv, far)
                        if hit is not None and hn.dot(dv) > 0.0:
                            raw = max(raw, d)
                    dep = float(_depths(srf, A[box], near, -math.inf, ray=far).max(initial=0.0))
                    for key, val in ((k, dep * mm), ("raw_" + k, raw * mm)):
                        rec = out[s_][key]
                        if val > rec[0]:
                            rec[0], rec[1] = val, f
                        if val > HAND_BODY_MAX_MM:
                            rec[2] += 1
            for s_ in (sets if tray is not None else ()):
                # the chalk tray (2026-11-05, contact-r5-1): skin inside its block, outside the chalk's hole, by
                # how far it is under the top
                A = _skin_pos(sm, mats, np.concatenate([sets[s_]["hand"], sets[s_]["cuff"]])) - tray["o"]
                a_r, a_n, a_u = A @ tray["r"], A @ tray["n"], A @ tray["u"]
                inside = (np.abs(a_r) <= 0.5 * tray["w"]) & (a_n >= 0.0) & (a_n <= tray["d"]) & (a_u <= 0.0) & (
                    a_u >= -tray["t"])
                if inside.any():
                    H = A[inside] + tray["o"] - tray["hole"]
                    off = H - np.outer(H @ tray["u"], tray["u"])
                    inside_idx = np.nonzero(inside)[0][np.linalg.norm(off, axis=1) > tray["hr"]]
                    val = float((-a_u[inside_idx]).max(initial=0.0)) * mm
                    rec = out[s_]["tray"]
                    if val > rec[0]:
                        rec[0], rec[1] = val, f
                    if val > HAND_TRAY_MAX_MM:
                        rec[2] += 1
            for s_ in (sets if other else ()):
                o_ = "R" if s_ == "L" else "L"
                lm, (u_o, t_o) = lower[o_]
                if not len(lm.otri) or not len(t_o):
                    continue
                A = _skin_pos(sm, mats, np.concatenate([sets[s_]["hand"], sets[s_]["cuff"]]))
                Vo = _skin_pos(sm, mats, u_o)
                lo_o, hi_o = Vo.min(axis=0) - near, Vo.max(axis=0) + near
                box = np.all((A > lo_o) & (A < hi_o), axis=1)
                if not box.any():
                    continue
                bvh_o = BVHTree.FromPolygons(Vo.tolist(), t_o.tolist(), all_triangles=True)
                raw = 0.0
                for p in A[box]:
                    pv = Vector(p)
                    loc, nrm, _fi, d = bvh_o.find_nearest(pv, near)
                    if loc is None or d < 1e-9:
                        continue
                    D = pv - loc
                    if D.dot(nrm) >= 0.0:
                        continue
                    dv = D.normalized()
                    hit, hn, _, _ = bvh_o.ray_cast(pv, dv, far)
                    if hit is not None and hn.dot(dv) > 0.0:
                        raw = max(raw, d)
                srf_o = _surface_tree(lm, _skin_pos(sm, mats, lm.idx), np.full(3, -np.inf), np.full(3, np.inf))
                dep = float(_depths(srf_o, A[box], near, -math.inf, ray=far).max(initial=0.0))
                for key, val in (("other", dep * mm), ("raw_other", raw * mm)):
                    rec = out[s_][key]
                    if val > rec[0]:
                        rec[0], rec[1] = val, f
                    if val > HAND_OTHER_MAX_MM:
                        rec[2] += 1
    return {s_: {k: (tuple(v) if not k.startswith("raw_") else tuple(v[:2])) for k, v in kinds.items()}
            for s_, kinds in out.items()}


def _thigh_roll(arm, s_):
    """A thigh's roll about its own length against the pelvis (degrees): the twist part of its pose against the
    rest relation (swing-twist about the bone's Y), as the deformation critics' thighrel.py takes it."""
    pbs = arm.pose.bones
    th = pbs[f"{s_}_Thigh"]
    pel = pbs["Pelvis"] if "Pelvis" in pbs else th.parent
    if pel is None:
        return 0.0
    m = pel.matrix.inverted() @ th.matrix
    r = pel.bone.matrix_local.inverted() @ th.bone.matrix_local
    q = (r.inverted() @ m).to_quaternion()
    y = Vector((0.0, 1.0, 0.0))
    w = q.w if abs(q.w) > 1e-9 else 1e-9
    return math.degrees(2.0 * math.atan2(Vector((q.x, q.y, q.z)).dot(y), w))


def _crotch_model(arm, rig):
    """The crotch's skin (2026-11-05, deform-r5-1): the skin-model vertices carrying more than CROTCH_W of both
    thighs, or of a thigh and the hips (Pelvis, Hip), the triangles among them and their edges with rest
    lengths and the triangles' rest normals. Cached."""
    if "crotch_model" in rig.cache:
        return rig.cache["crotch_model"]
    sm = _skin_model(arm, rig)
    th = {s_: sm.wsum([f"{s_}_Thigh", f"{s_}_ThighTwist01", f"{s_}_ThighTwist02"]) for s_ in SIDES}
    hips = sm.wsum(["Pelvis", "Hip"])
    sel = (((th["L"] > CROTCH_W) & (th["R"] > CROTCH_W)) | ((th["L"] > CROTCH_W) & (hips > CROTCH_W))
           | ((th["R"] > CROTCH_W) & (hips > CROTCH_W)))
    T = sm.T
    tri = T[sel[T].all(axis=1)] if len(T) else T
    E = np.unique(np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), axis=1), axis=0) \
        if len(tri) else np.zeros((0, 2), dtype=np.int64)
    P = sm.P
    L0 = np.linalg.norm(P[E[:, 0]] - P[E[:, 1]], axis=1) if len(E) else np.zeros(0)
    ok = L0 > 1e-6 * rig.height_units
    n0 = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]]) if len(tri) else np.zeros((0, 3))
    a0 = np.linalg.norm(n0, axis=1)
    okt = a0 > 1e-12 * rig.height_units ** 2
    vs = np.unique(tri) if len(tri) else np.zeros(0, dtype=np.int64)
    out = dict(E=E[ok], L0=L0[ok], tri=tri[okt], n0=(n0[okt] / a0[okt, None]) if okt.any() else n0[:0], v=vs,
               nv=int(sel.sum()))
    rig.cache["crotch_model"] = out
    return out


def _crotch_frame(arm, rig, sm, cm, mats):
    """The crotch's shortest edge against its rest length, and how many of its triangles turn over (their normal
    more than about 100 degrees from where the skinning carries the rest normal, as the deformation critics'
    audit counts them), on the pose as it is."""
    if not len(cm["E"]):
        return 1.0, 0
    vs = cm["v"]
    pos = np.zeros((len(sm.P), 3))
    pos[vs] = _skin_pos(sm, mats, vs)
    Lp = np.linalg.norm(pos[cm["E"][:, 0]] - pos[cm["E"][:, 1]], axis=1)
    short = float((Lp / cm["L0"]).min())
    tri = cm["tri"]
    flips = 0
    if len(tri):
        R = np.zeros((len(sm.P), 3, 3))
        for k in range(4):
            R[vs] += sm.W[vs, k, None, None] * mats[sm.I[vs, k]][:, :, :3]
        Rt = (R[tri[:, 0]] + R[tri[:, 1]] + R[tri[:, 2]]) / 3.0
        ne = np.einsum("tij,tj->ti", Rt, cm["n0"])
        ne /= np.maximum(np.linalg.norm(ne, axis=1), 1e-12)[:, None]
        n1 = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
        a1 = np.linalg.norm(n1, axis=1)
        n1 /= np.maximum(a1, 1e-18)[:, None]
        flips = int(((np.einsum("ti,ti->t", ne, n1) < -0.2) & (a1 > 0)).sum())
    return short, flips


def _leg_snapshot(arm, rig, action):
    """At every whole frame of `action`: each calf's local rotation, each boot's lowest skin point (armature
    space), each leg's hip, knee and ankle joints, each thigh's roll against the pelvis (_thigh_roll), and the
    crotch's shortest edge and turned-over triangles (_crotch_frame; 2026-11-05, motion5-1 and deform-r5-1)."""
    frames = _whole_frames(_key_times(action))
    pbs = arm.pose.bones
    sm = _skin_model(arm, rig)
    parts = _settle_parts(arm, rig)
    cm = _crotch_model(arm, rig)
    out = {"frames": frames, "crotch": []}
    for s_ in SIDES:
        out[s_] = {"q": [], "boot": [], "joints": [], "roll": []}
    with _Sampler(arm, action) as S:
        for f in frames:
            S.at(f)
            mats = _skin_mats(arm, sm)
            for s_ in SIDES:
                out[s_]["q"].append(pbs[f"{s_}_Calf"].rotation_quaternion.copy())
                ix = parts["feet"][s_]
                P = _skin_pos(sm, mats, ix) if len(ix) else np.zeros((1, 3))
                out[s_]["boot"].append(Vector(P[int(np.argmin(P[:, 2]))]))
                out[s_]["joints"].append(tuple(pbs[nm].head.copy() for nm in _leg_names(s_)))
                out[s_]["roll"].append(_thigh_roll(arm, s_))
            out["crotch"].append(_crotch_frame(arm, rig, sm, cm, mats))
    return out


def _knee_dir(H, K, A):
    """The direction a knee points: its offset from the hip-to-ankle line, as a unit vector (None if on it)."""
    ax = A - H
    off = K - H
    if ax.length > 1e-9:
        axn = ax.normalized()
        off = off - axn * off.dot(axn)
    return off.normalized() if off.length > 1e-9 else None


def _knee_axis(arm, s_, fallback):
    """The knee's hinge in the calf's local axes, as the gait critics take it: the mean of the calf's rotation
    vectors over the walk (the clip's own `fallback` rotations when there is no walk)."""
    acc = Vector()
    walk = bpy.data.actions.get("walk")
    qs = []
    if walk is not None:
        cb = _channelbag(walk)
        tw = _key_times(walk)
        q = _read_quats(cb, f"{s_}_Calf", tw) if cb is not None else None
        if q:
            qs = q
    if not qs:
        qs = fallback
    for q in qs:
        q = q.copy()
        if q.w < 0:
            q.negate()
        ang = q.angle
        if ang > 1e-9:
            acc += q.axis * math.degrees(ang)
    return acc.normalized() if acc.length > 1e-9 else Vector((1.0, 0.0, 0.0))


def knee_check(arm, action, rig=None):
    """A clip whose body settles onto the ground (apply snapshots its legs first): per side, the calf's sideways
    bend off the knee's hinge (degrees: its rotation vector's part square to the hinge and to the bone,
    _knee_axis) at its largest and the clip's own largest; the knee's bend jolt (its second difference,
    degrees a frame squared) at its largest and the clip's own; each boot's first frame within
    GROUND_BOOT_NEAR_M of the ground over the settle and the clip's own, and the most it moves in one frame while
    that near (and the clip's own over the same frames). {side: dict(side=(deg, frame, clip deg), jolt=(deg,
    frame, clip deg), boot=(first frame, clip's first frame, most mm a frame while near, frame, clip's mm),
    dir=(degrees the knee points off the clip's at most, frame, degrees a frame its direction turns beyond the
    clip's own at most, frame), roll=(degrees the thigh rolls against the pelvis beyond the clip's at most,
    frame))} and crotch=dict(short=(shortest edge share, frame, the clip's), flips=(most turned-over triangles,
    frame, the clip's most), frames, verts), or None for other clips. Ruling H13 (dir, roll and crotch
    2026-11-05: motion5-1, deform-r5-1)."""
    rig = rig or analyze(arm, verbose=False)
    src = rig.cache.get(f"src_legs_{action.name}")
    if not src:
        return None
    now = _leg_snapshot(arm, rig, action)
    if now["frames"] != src["frames"]:
        return None
    frames = src["frames"]
    g = rig.ground_z
    near = GROUND_BOOT_NEAR_M / rig.m_per_unit
    mm = rig.m_per_unit * 1000
    out = {}
    for s_ in SIDES:
        H = _knee_axis(arm, s_, src[s_]["q"])
        Y = Vector((0.0, 1.0, 0.0))
        Yp = (Y - H * Y.dot(H)).normalized()
        Sd = H.cross(Yp)

        def split(q):
            q = q.copy()
            if q.w < 0:
                q.negate()
            ang = q.angle
            r = q.axis * math.degrees(ang) if ang > 1e-9 else Vector()
            return r.dot(H), r.dot(Sd)

        b0, s0 = zip(*[split(q) for q in src[s_]["q"]])
        b1, s1 = zip(*[split(q) for q in now[s_]["q"]])
        k_side = max(range(len(s1)), key=lambda k: abs(s1[k]))
        side = (abs(s1[k_side]), frames[k_side], max(abs(x) for x in s0))

        def jolts(b):
            return [abs(b[k + 1] - 2 * b[k] + b[k - 1]) for k in range(1, len(b) - 1)] or [0.0]

        j0, j1 = jolts(b0), jolts(b1)
        k_j = max(range(len(j1)), key=lambda k: j1[k])
        jolt = (j1[k_j], frames[k_j + 1], max(j0))
        z0 = [p.z - g for p in src[s_]["boot"]]
        z1 = [p.z - g for p in now[s_]["boot"]]
        # the boots over the settle only (from the frame the body starts to settle, _ground_settle): the frame
        # each first comes within GROUND_BOOT_NEAR_M of the ground (and the clip's own), and the most it moves
        # in one frame while that near (and the clip's own most over the same frames)
        k0 = rig.cache.get(f"settle_{action.name}") or 0
        first0 = next((frames[k] for k in range(k0, len(z0)) if z0[k] < near), None)
        first1 = next((frames[k] for k in range(k0, len(z1)) if z1[k] < near), None)
        step, step0 = (0.0, None), 0.0
        P, P0 = now[s_]["boot"], src[s_]["boot"]
        for k in range(max(1, k0), len(P)):
            if z1[k] < near or z1[k - 1] < near:
                dmm = (P[k] - P[k - 1]).length * mm
                if dmm > step[0]:
                    step = (dmm, frames[k])
                step0 = max(step0, (P0[k] - P0[k - 1]).length * mm)
        # where the knee points about the hip-to-ankle line, against the clip's own knee, over the settle (from
        # a few frames before it), and how much faster than the clip's that direction turns; and the thigh's
        # roll against the pelvis beyond the clip's own (2026-11-05, ruling H13: motion5-1, deform-r5-1)
        kd = max(0, k0 - 4)
        dirs = (0.0, None, 0.0, None)
        prev = None
        roll = (0.0, None)
        for k in range(kd, len(frames)):
            d1, d0 = _knee_dir(*now[s_]["joints"][k]), _knee_dir(*src[s_]["joints"][k])
            r_ = abs(now[s_]["roll"][k] - src[s_]["roll"][k])
            if r_ > roll[0]:
                roll = (r_, frames[k])
            if d1 is None or d0 is None:
                prev = None
                continue
            a = math.degrees(d1.angle(d0, 0.0))
            if a > dirs[0]:
                dirs = (a, frames[k], dirs[2], dirs[3])
            if prev is not None:
                ex = math.degrees(d1.angle(prev[0], 0.0)) - math.degrees(d0.angle(prev[1], 0.0))
                if ex > dirs[2]:
                    dirs = (dirs[0], dirs[1], ex, frames[k])
            prev = (d1, d0)
        out[s_] = dict(side=side, jolt=jolt, boot=(first1, first0, step[0], step[1], step0), dir=dirs, roll=roll)
    # the crotch's skin over the settle (from 8 frames before it): its shortest edge and most turned-over
    # triangles, against the clip's own (deform-r5-1)
    kc = max(0, (rig.cache.get(f"settle_{action.name}") or 0) - 8)
    c1, c0 = now.get("crotch") or [], src.get("crotch") or []
    if c1 and c0 and len(c1) == len(c0):
        k_s = min(range(kc, len(c1)), key=lambda k: c1[k][0])
        k_f = max(range(kc, len(c1)), key=lambda k: c1[k][1])
        out["crotch"] = dict(short=(c1[k_s][0], frames[k_s], min(c[0] for c in c0[kc:])),
                             flips=(c1[k_f][1], frames[k_f], max(c[1] for c in c0[kc:])),
                             frames=(frames[kc], frames[-1]), verts=_crotch_model(arm, rig)["nv"])
    return out


def _arm_snapshot(arm, rig, action):
    """At every whole frame of `action`: each upper arm's local rotation and each wrist's place against the hips
    (metres, armature axes)."""
    frames = _whole_frames(_key_times(action))
    pbs = arm.pose.bones
    out = {"frames": frames}
    for s_ in SIDES:
        out[s_] = {"q": [], "p": []}
    hip = "Hip" if "Hip" in pbs else None
    with _Sampler(arm, action) as S:
        for f in frames:
            S.at(f)
            base = pbs[hip].head if hip else Vector()
            for s_ in SIDES:
                if f"{s_}_Upperarm" not in pbs:
                    continue
                out[s_]["q"].append(pbs[f"{s_}_Upperarm"].rotation_quaternion.copy())
                out[s_]["p"].append((pbs[f"{s_}_Hand"].head - base) * rig.m_per_unit)
    return out


def idle_arm_check(arm, action, rig=None):
    """A calm clip's arms against the clip's own (apply snapshots them for behaviours with clear_slow): per side,
    the most an upper arm turns in one frame beyond the source's own turn that frame (degrees, frame), the hand's
    top speed against the hips and the source's (cm a frame, frame), and the most the hands step adds to the
    hand's movement in one frame (cm, frame). None for other clips. Ruling H4: no upper-arm step over
    IDLE_STEP_MAX_DEG beyond the source's, hand speed within IDLE_SPEED_RATIO of the source's, the keep-out adding
    about CLEAR_SLOW_RATE_M a frame at most."""
    rig = rig or analyze(arm, verbose=False)
    src = rig.cache.get(f"src_arms_{action.name}")
    if not src:
        return None
    now = _arm_snapshot(arm, rig, action)
    if now["frames"] != src["frames"]:
        return None
    out = {}
    for s_ in SIDES:
        q0, q1, p0, p1 = src[s_]["q"], now[s_]["q"], src[s_]["p"], now[s_]["p"]
        if len(q0) < 2 or len(q1) != len(q0):
            continue
        step = (0.0, None)
        speed1 = speed0 = 0.0
        f_sp = None
        added = (0.0, None)
        for k in range(len(q0) - 1):
            a0 = math.degrees(q0[k].rotation_difference(q0[k + 1]).angle)
            a1 = math.degrees(q1[k].rotation_difference(q1[k + 1]).angle)
            a0 = min(a0, 360.0 - a0)
            a1 = min(a1, 360.0 - a1)
            if a1 - a0 > step[0]:
                step = (a1 - a0, src["frames"][k + 1])
            v0 = (p0[k + 1] - p0[k]).length * 100
            v1 = (p1[k + 1] - p1[k]).length * 100
            speed0 = max(speed0, v0)
            if v1 > speed1:
                speed1, f_sp = v1, src["frames"][k + 1]
            ad = ((p1[k + 1] - p0[k + 1]) - (p1[k] - p0[k])).length * 100
            if ad > added[0]:
                added = (ad, src["frames"][k + 1])
        out[s_] = dict(step=step, speed=(speed1, speed0, f_sp), added=added)
    return out


# (2026-11-05, deform-r4-1) wrist_ring_check: the deformation critics' outline measure of the forearm's skin near
# the wrist. The skin points mostly on the forearm (and its twist bones) or the hand, within WRIST_RING_NEAR_M of the
# forearm's axis, in WRIST_RING_BAND_M bands along it by their rest place (t from the wrist joint); each point's
# distance from the axis, the axis carried rigidly by the posed forearm from the posed wrist joint, against its
# rest distance. A band wholly more than WRIST_RING_BEFORE_M before the joint keeping less than WRIST_RING_MIN of
# its radius at any point is a dent in the forearm above the wrist (review 5: Rafi's greet_01 0.53 at f56);
# the joint's own band (0 to WRIST_RING_BEFORE_M past it) is reported against WRIST_RING_JOINT.
WRIST_RING_NEAR_M = 0.05
WRIST_RING_BAND_M = 0.004
WRIST_RING_ZONE_M = (-0.072, 0.012)
WRIST_RING_BEFORE_M = 0.008
WRIST_RING_MIN = 0.75
WRIST_RING_JOINT = 0.65


def _wrist_ring_model(arm, rig, side):
    """wrist_ring_check's points of one side: (indices into the skin model, their band index, the rest frame in
    the forearm bone's own axes (axis, thumb side, back), rest radii). Cached."""
    key = f"wrist_ring_{side}"
    if key in rig.cache:
        return rig.cache[key]
    sm = _skin_model(arm, rig)
    B = arm.data.bones
    mpu = rig.m_per_unit
    names = np.array(sm.names)
    dom = names[sm.I[np.arange(len(sm.P)), sm.W.argmax(axis=1)]] if len(sm.P) else np.zeros(0, dtype=str)
    keep = np.array([n.startswith(f"{side}_Forearm") or n == f"{side}_Hand" for n in dom]) & ~sm.static
    hd0 = np.array(B[f"{side}_Hand"].head_local)
    fh0 = np.array(B[f"{side}_Forearm"].head_local)
    u0 = (hd0 - fh0) / np.linalg.norm(hd0 - fh0)
    th0 = np.array(B[f"{side}_Index1"].head_local) - np.array(B[f"{side}_Pinky1"].head_local)
    th0 = th0 - u0 * th0.dot(u0)
    th0 /= np.linalg.norm(th0)
    b0 = np.cross(u0, th0)
    b0 /= np.linalg.norm(b0)
    if (np.array(B[f"{side}_Thumb3"].head_local) - hd0).dot(b0) > 0:
        b0 = -b0
    R0 = np.array(B[f"{side}_Forearm"].matrix_local.to_3x3().normalized())
    d0 = sm.P - hd0
    t0 = d0 @ u0 * mpu
    rad = np.linalg.norm(d0 - np.outer(d0 @ u0, u0), axis=1) * mpu
    edges = np.arange(WRIST_RING_ZONE_M[0], WRIST_RING_ZONE_M[1] + 1e-4, WRIST_RING_BAND_M)
    sel = keep & (t0 > edges[0] - 0.003) & (t0 < edges[-1]) & (rad < WRIST_RING_NEAR_M)
    idx = np.nonzero(sel)[0]
    band = np.searchsorted(edges, t0[idx], side="right") - 1
    ok = (band >= 0) & (band < len(edges) - 1)
    idx, band = idx[ok], band[ok]
    r0 = np.sqrt((d0[idx] @ th0) ** 2 + (d0[idx] @ b0) ** 2)
    res = (idx, band, edges, (R0.T @ u0, R0.T @ th0, R0.T @ b0), np.maximum(r0, 1e-9))
    rig.cache[key] = res
    return res


def wrist_ring_check(arm, action, rig=None, step=1):
    """How much of its radius the forearm's skin near each wrist keeps at whole frames of `action` (see
    WRIST_RING_MIN). {side: dict(before=(least share kept by a band wholly more than WRIST_RING_BEFORE_M before
    the joint, its band (mm from, mm to), frame), joint=(the least in the joint's own bands, band, frame),
    frames=frames where a band before it keeps less than WRIST_RING_MIN)}. Frames as the action has them."""
    rig = rig or analyze(arm, verbose=False)
    sm = _skin_model(arm, rig)
    models = {s: _wrist_ring_model(arm, rig, s) for s in SIDES}
    out = {s: dict(before=[9.0, None, None], joint=[9.0, None, None], frames=0) for s in SIDES if len(models[s][0])}
    if not out:
        return {}
    f0, f1 = action.frame_range
    frames = [float(f) for f in range(int(math.ceil(f0)), int(math.floor(f1)) + 1, max(1, int(step)))]
    pbs = arm.pose.bones
    with _Sampler(arm, action) as S:
        for f in frames:
            S.at(f)
            mats = _skin_mats(arm, sm)
            for s in out:
                idx, band, edges, (uL, thL, bL), r0 = models[s]
                R = np.array(pbs[f"{s}_Forearm"].matrix.to_3x3().normalized())
                hd = np.array(pbs[f"{s}_Hand"].head)
                th, bb = R @ thL, R @ bL
                d = _skin_pos(sm, mats, idx) - hd
                ratio = np.sqrt((d @ th) ** 2 + (d @ bb) ** 2) / r0
                low_before = False
                for k in np.unique(band):
                    a, c = edges[k], edges[k + 1]
                    m = band == k
                    if m.sum() < 3:
                        continue
                    v = float(ratio[m].min())
                    key = "before" if c <= -WRIST_RING_BEFORE_M + 1e-6 else (
                        "joint" if a >= -1e-6 and c <= WRIST_RING_BEFORE_M + 1e-6 else None)
                    if key is None:
                        continue
                    rec = out[s][key]
                    if v < rec[0]:
                        rec[:] = [v, (round(a * 1000), round(c * 1000)), f]
                    if key == "before" and v < WRIST_RING_MIN:
                        low_before = True
                if low_before:
                    out[s]["frames"] += 1
    return out


FINGER_JERK_MAX = 4.0   # degrees: finger_motion_check fails a decoded finger value whose second difference
                        # |x[k] - (x[k-1] + x[k+1]) / 2| is over this (out-and-back spikes; ruling H1)
RELEASE_CHECK_F = 15    # finger_motion_check: frames after a contact's weight reaches nothing that still count
                        # as the release (the climb's test window, f58-f75, runs 9 frames past the right palm's)
FINGER_STEP_MAX = 5.0   # degrees: finger_motion_check counts a finger bone turning more than this in one frame
                        # (every finger bone, thumbs included), and the lone ones (fingerpops: more than 2.5 times
                        # every other step within 3 frames)


def finger_motion_check(arm, action, rig=None):
    """Both hands' finger motion over the whole frames of `action`: per side, the largest second difference of
    any decoded finger value (_quats_to_pose: the thumb's cf, ca, cr, mcp, ip and each finger's mcp, spread,
    pip, dip; wrapped round a looping clip whose last frame is its first), with its frame, name and how many
    values are over FINGER_JERK_MAX; and the largest one-frame turn of any finger bone (the angle between its
    rotations), with its frame and bone, how many steps are over FINGER_STEP_MAX and how many of those are lone
    jumps; and the largest one-frame turn of any finger bone while the hand lets go of a contact (from the frame
    its contact weight falls below 1 until RELEASE_CHECK_F frames after it reaches nothing), with its frame and
    bone and how many are over FINGER_STEP_MAX (ruling H1's test, climb f58-f75). {side: dict(jerk=(deg, frame,
    name, count), step=(deg, frame, bone, count, lone), release=(deg, frame, bone, count))}."""
    rig = rig or analyze(arm, verbose=False)
    times = _key_times(action)
    frames = _whole_frames(times)
    if len(frames) < 3:
        return {}
    contact = rig.cache.get(f"contact_{action.name}", {})
    rel_win = {}
    for s_, vals in contact.items():
        if vals is None or len(vals) != len(times):
            continue
        wf = dict(zip([round(t, 3) for t in times], vals))
        w = [wf.get(round(f, 3), 0.0) for f in frames]
        win = [False] * len(frames)
        for k in range(1, len(frames)):
            if w[k - 1] >= 0.999 and w[k] < 0.999:
                g = next((j for j in range(k, len(frames)) if w[j] <= 1e-3), len(frames) - 1)
                for j in range(k - 1, min(len(frames), g + RELEASE_CHECK_F + 1)):
                    win[j] = True
        rel_win[s_] = win
    pbs = arm.pose.bones
    labels = {"Thumb": ("cf", "ca", "cr", "mcp", "ip")}
    vals = {s_: [] for s_ in SIDES}
    rots = {s_: {} for s_ in SIDES}
    with _Sampler(arm, action) as S:
        for f in frames:
            S.at(f)
            for s_ in SIDES:
                h = rig.hands.get(s_)
                if h is None:
                    continue
                q = {b: pbs[b].rotation_quaternion.copy() for d in DIGITS for b in h.digits[d].bones}
                vals[s_].append(_quats_to_pose(rig, s_, q))
                for b, qq in q.items():
                    rots[s_].setdefault(b, []).append(qq)
    out = {}
    for s_ in SIDES:
        V = vals[s_]
        if not V:
            continue
        n = len(V)
        cyc = all(abs(a - b) < 1e-3 for d in DIGITS for a, b in zip(V[0][d], V[-1][d]))
        jerk = (0.0, None, "", 0)
        cnt = 0
        for d in DIGITS:
            labs = labels.get(d, ("mcp", "spread", "pip", "dip"))
            for j, lab in enumerate(labs):
                x = [v[d][j] for v in V]
                for k in range(n):
                    if 0 < k < n - 1:
                        a, b = x[k - 1], x[k + 1]
                    elif cyc and n > 3:
                        a, b = (x[n - 2], x[1]) if k == 0 else (x[n - 2], x[1])
                    else:
                        continue
                    sd = abs(x[k] - 0.5 * (a + b))
                    if sd > FINGER_JERK_MAX:
                        cnt += 1
                    if sd > jerk[0]:
                        jerk = (sd, frames[k], f"{d}.{lab}", 0)
        jerk = (jerk[0], jerk[1], jerk[2], cnt)
        step = (0.0, None, "", 0, 0)
        cnt = lone = 0
        for b, qs in rots[s_].items():
            st = []
            for k in range(n - 1):
                a = math.degrees(qs[k].rotation_difference(qs[k + 1]).angle)
                st.append(min(a, 360.0 - a))
            for k, a in enumerate(st):
                if a > FINGER_STEP_MAX:
                    cnt += 1
                    nb = [st[m] for m in range(max(0, k - 3), min(len(st), k + 4)) if m != k]
                    if a > 2.5 * max(nb + [0.2]):
                        lone += 1
                if a > step[0]:
                    step = (a, frames[k + 1], b, 0, 0)
        rel = (0.0, None, "", 0)
        win = rel_win.get(s_)
        if win and any(win):
            c_r = 0
            for b, qs in rots[s_].items():
                for k in range(n - 1):
                    if not (win[k] and win[k + 1]):
                        continue
                    a = math.degrees(qs[k].rotation_difference(qs[k + 1]).angle)
                    a = min(a, 360.0 - a)
                    if a > FINGER_STEP_MAX:
                        c_r += 1
                    if a > rel[0]:
                        rel = (a, frames[k + 1], b, 0)
            rel = (rel[0], rel[1], rel[2], c_r)
        out[s_] = dict(jerk=jerk, step=(step[0], step[1], step[2], cnt, lone), release=rel)
    return out


HELD_EXT_MAX = 75.0   # degrees a hand held on a contact (planted on the ground, a ledge or a wall) may bend back at
                      # most, measured as the deformation critics' wrist check does it (the build stops past it):
                      # past it the right glove's cuff folds over the forearm


def _bend_back(arm, s, rest=False):
    """The wrist's flexion in degrees (+ toward the palm) as the deformation critics' wrist check takes it:
    the forearm's line (elbow to wrist) against the hand's (wrist to the middle finger's knuckle), about the
    axis across the knuckles, the palm side found by the thumb."""
    if rest:
        B = arm.data.bones
        get = lambda n: B[n].head_local
    else:
        P = arm.pose.bones
        get = lambda n: P[n].head
    fa0, w, mk = get(f"{s}_Forearm"), get(f"{s}_Hand"), get(f"{s}_Mid1")
    ix, pk, th = get(f"{s}_Index1"), get(f"{s}_Pinky1"), get(f"{s}_Thumb3")
    fax = (w - fa0).normalized()
    hax = (mk - w).normalized()
    across = ix - pk
    across = (across - hax * across.dot(hax)).normalized()
    n = hax.cross(across).normalized()
    if (th - w).dot(n) < 0:
        n = -n
    return math.degrees(math.atan2(-fax.dot(n), fax.dot(hax)))


def held_wrist_check(arm, action, rig=None):
    """The most each hand bends back (wrist extension, degrees past its rest bend) at the whole frames where it
    is held on a contact (planted more than half: a fall's ground, a climb's ledge, a push's wall):
    {side: (degrees, frame)} for the sides held on one."""
    rig = rig or analyze(arm, verbose=False)
    planted = rig.cache.get(f"contact_{action.name}", {})
    if not planted:
        return {}
    names = ("Forearm", "Hand", "Mid1", "Index1", "Pinky1", "Thumb3")
    times = _key_times(action)
    out = {}
    for s_, ws in planted.items():
        if any(f"{s_}_{n}" not in arm.pose.bones for n in names):
            continue
        held = [t for t, w in zip(times, ws) if w > 0.5 and abs(t - round(t)) < 1e-4]
        if not held:
            continue
        base = _bend_back(arm, s_, rest=True)
        worst = None
        with _Sampler(arm, action) as S:
            for t in held:
                S.at(t)
                ext = base - _bend_back(arm, s_)
                if worst is None or ext > worst[0]:
                    worst = (ext, t)
        out[s_] = worst
    return out


def ground_check(arm, action, rig=None, last=20):
    """A clip whose body settles onto the ground (_ground_settle): over its last `last` whole frames, how far
    above the ground the lowest skin of the torso and hips lies (the hips' own: the thighs' skin next to them)
    and that of the torso alone (cm): dict(body=(least, most), torso=(least, most)), or None for other clips."""
    rig = rig or analyze(arm, verbose=False)
    if rig.cache.get(f"settle_{action.name}") is None:
        return None
    T = _whole_frames(_key_times(action))[-last:]
    rows = _settle_rows(arm, rig, action, T)
    cm = rig.m_per_unit * 100
    g = rig.ground_z
    body = [(min(r["torso"], r["hipL"], r["hipR"]) - g) * cm for r in rows]
    torso = [(r["torso"] - g) * cm for r in rows]
    return dict(body=(min(body), max(body)), torso=(min(torso), max(torso)))


# ============================================================================================ pose clips, sockets
def pose_action(arm, rig, pose_both, name):
    """A short finger-only action holding one pose per hand ({side: pose})."""
    act = bpy.data.actions.get(name)
    if act is not None:
        bpy.data.actions.remove(act)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    cb = _ensure_channelbag(arm, act)
    times = [0.0, 1.0]
    for s in SIDES:
        qs = pose_to_quats(rig, s, pose_both[s])
        for b, q in qs.items():
            _write_quat_keys(cb, b, times, [q, q])
    return act


def add_pose_actions(arm, rig=None):
    """hand_relaxed, hand_open, hand_soft_fist, hand_grip, hand_flat_press, hand_pinch, hand_point, hand_cup."""
    rig = rig or analyze(arm, verbose=False)
    out = []
    for nm in POSE_NAMES:
        out.append(pose_action(arm, rig, {s: poses(rig, s)[nm] for s in SIDES}, f"hand_{nm}"))
    return out


def stress_actions(arm, rig):
    out = {}
    for nm, both in stress_poses(rig).items():
        out[nm] = pose_action(arm, rig, both, f"stress_{nm}")
    # wrist twist and bend, fingers relaxed
    for nm, (axis_kind, deg) in dict(twist_in=("along", 70.0), twist_out=("along", -70.0),
                                     bend_up=("radial", 60.0), bend_down=("radial", -60.0)).items():
        act = pose_action(arm, rig, {s: poses(rig, s)["relaxed"] for s in SIDES}, f"stress_{nm}")
        cb = _channelbag(act)
        hq = {}
        for s in SIDES:
            h = rig.hands[s]
            ax = h.along if axis_kind == "along" else h.radial
            B = h.B.to_3x3()
            q = (B.transposed() @ _rot(ax, deg) @ B).to_quaternion()
            _write_quat_keys(cb, h.bone, [0.0, 1.0], [q, q])
            hq[s] = [q, q]
        if any([_twist_ready(arm, rig, s) for s in SIDES]):
            _bake_wrist_twist(arm, rig, act, [0.0, 1.0], hq)
        out[nm] = act
    return out


def add_sockets(arm, rig=None):
    """L/R_PalmSocket and L/R_PinchSocket: non-deforming, unweighted bones parented to the hand bones."""
    rig = rig or analyze(arm, verbose=False)
    for s in SIDES:
        poses(rig, s)
    view_layer = bpy.context.view_layer
    keep_active = view_layer.objects.active
    keep_mode = arm.mode
    hidden = arm.hide_get()
    arm.hide_set(False)
    view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    made = []
    for s in SIDES:
        h = rig.hands[s]
        parent = eb[h.bone]
        size = h.hand_len * 0.35
        # palm socket
        y = h.along
        z = h.normal
        x = y.cross(z).normalized()
        z = x.cross(y).normalized()
        _make_bone(eb, f"{s}_PalmSocket", parent, h.palm_centre, y, z, size)
        # pinch socket
        centre, stick, _ = rig.cache[f"pinch_{s}"]
        y2 = stick.normalized()
        z2 = (h.normal - y2 * h.normal.dot(y2)).normalized()
        _make_bone(eb, f"{s}_PinchSocket", parent, centre, y2, z2, size * 0.6)
        made += [f"{s}_PalmSocket", f"{s}_PinchSocket"]
    bpy.ops.object.mode_set(mode="OBJECT")
    for n in made:
        b = arm.data.bones[n]
        b.use_deform = False
        pb = arm.pose.bones[n]
        pb.rotation_mode = "QUATERNION"
    view_layer.objects.active = keep_active
    arm.hide_set(hidden)
    if keep_mode != "OBJECT" and keep_active == arm:
        bpy.ops.object.mode_set(mode=keep_mode)
    return made


def _make_bone(eb, name, parent, head, y, z, length):
    b = eb.get(name) or eb.new(name)
    b.head = head
    b.tail = head + y * length
    b.align_roll(z)
    b.parent = parent
    b.use_connect = False
    b.use_deform = False


# ============================================================================================ skin weights
def _deform_mats(arm, rig, side, pose):
    """Armature-space deformation matrices of one hand's finger bones for a pose (the hand bone and
    everything above it at rest), as the Armature modifier applies them."""
    qs = pose_to_quats(rig, side, pose)
    bones = arm.data.bones
    D = {}

    def get(name):
        if name not in D:
            b = bones[name]
            par = get(b.parent.name) if (b.parent is not None and b.parent.name in qs) else Matrix.Identity(4)
            ml = b.matrix_local
            D[name] = par @ ml @ qs[name].to_matrix().to_4x4() @ ml.inverted()
        return D[name]

    for n in qs:
        get(n)
    return D


TWIN_TOL = 1e-6          # share of the character's height within which two skin vertices are the same point
TWIN_WEIGHT_TOL = 1e-4   # the most two such twins' bone weights may differ


def _twin_groups(o, inv, tol):
    """Groups (lists of vertex indices, two or more) of one mesh's vertices that sit on the same point in the
    rest pose: glTF splits a vertex wherever its texture coordinates or normals differ, and the copies must
    move as one or the skin tears open between them."""
    me = o.data
    n = len(me.vertices)
    co = np.empty(n * 3)
    me.vertices.foreach_get("co", co)
    m = np.array(inv @ o.matrix_world)
    P = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    groups = []
    kd = KDTree(n)
    for i in range(n):
        kd.insert(Vector(P[i]), i)
    kd.balance()
    seen = np.zeros(n, dtype=bool)
    for i in range(n):
        if seen[i]:
            continue
        near = [j for _, j, _ in kd.find_range(Vector(P[i]), tol)]
        if len(near) > 1:
            near = sorted(set(near))
            for j in near:
                seen[j] = True
            groups.append(near)
        seen[i] = True
    return groups


def _vertex_weights(o, vi, deform):
    idx_name = {g.index: g.name for g in o.vertex_groups}
    return {idx_name[g.group]: g.weight for g in o.data.vertices[vi].groups
            if idx_name.get(g.group) in deform and g.weight > 0.0}


def _set_vertex_weights(o, vi, ws, deform):
    groups = {g.name: g for g in o.vertex_groups}
    have = _vertex_weights(o, vi, deform)
    for n in have:
        if n not in ws or ws[n] <= 1e-6:
            groups[n].remove([vi])
    for n, w in ws.items():
        if w > 1e-6:
            if n not in groups:
                groups[n] = o.vertex_groups.new(name=n)
            groups[n].add([vi], w, "REPLACE")


def _weld_twin_weights(arm, meshes, height_units):
    """Give every group of twin vertices (same rest point) one set of weights, their mean. Returns how many
    groups had differed."""
    deform = {b.name for b in arm.data.bones if b.use_deform}
    inv = arm.matrix_world.inverted()
    fixed = 0
    for o in meshes:
        for grp in _twin_groups(o, inv, TWIN_TOL * height_units):
            ws = [_vertex_weights(o, vi, deform) for vi in grp]
            names = set().union(*ws)
            if all(abs(w.get(n, 0.0) - ws[0].get(n, 0.0)) <= TWIN_WEIGHT_TOL for w in ws[1:] for n in names):
                continue
            tot = [sum(w.values()) or 1.0 for w in ws]
            mean = {n: sum(w.get(n, 0.0) / t for w, t in zip(ws, tot)) / len(ws) for n in names}
            for vi in grp:
                _set_vertex_weights(o, vi, mean, deform)
            fixed += 1
    return fixed


def check_twin_weights(arm, meshes=None, height_units=None):
    """Raise if any two skin vertices on the same rest point carry different bone weights (more than
    TWIN_WEIGHT_TOL): the skin would split open between them as soon as the bones move."""
    meshes = meshes or _skinned_meshes(arm)
    deform = {b.name for b in arm.data.bones if b.use_deform}
    inv = arm.matrix_world.inverted()
    if height_units is None:
        zs = [(inv @ o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
        height_units = (max(zs) - min(zs)) if zs else 1.0
    bad = []
    for o in meshes:
        for grp in _twin_groups(o, inv, TWIN_TOL * height_units):
            ws = [_vertex_weights(o, vi, deform) for vi in grp]
            tot = [sum(w.values()) or 1.0 for w in ws]
            names = set().union(*ws)
            diff = max((abs(w.get(n, 0.0) / t - ws[0].get(n, 0.0) / tot[0]) for w, t in zip(ws[1:], tot[1:])
                        for n in names), default=0.0)
            if diff > TWIN_WEIGHT_TOL:
                bad.append((o.name, grp, diff))
    if bad:
        worst = max(bad, key=lambda b: b[2])
        raise RuntimeError(f"{len(bad)} groups of coincident skin vertices carry different weights (worst: "
                           f"{worst[0]} vertices {worst[1]}, {worst[2]:.3f}); the skin would tear between them")
    return 0


# Digits whose joint creases _relax_hand_weights re-blends, and whether it re-blends the web between thumb and
# index too. Not the thumb or the web: tried on 2026-10-31, re-blending them moved the thumb's base skin enough to
# throw off the thumb's contact solves (the resting thumb stood off the index, the cupped one sank into the palm).
RELAX_DIGITS = FINGERS
RELAX_WEB = False
RELAX_SWEEPS = 6          # passes of the weight relaxation over each finger and each thumb web
RELAX_STEPS = (0.05, 0.15)  # share of a point's hand-and-digit weight moved between two neighbouring bones per try
RELAX_KEEP = 0.05         # cost of moving a point's weights away from where they started (per unit squared)
STRETCH_BAD = (0.45, 1.6)  # an edge squashed below / stretched above this share of its rest length is bad
STRETCH_HEAVY = 4.0       # extra cost on the part of an edge's stretch or squash beyond STRETCH_BAD


_KNUCKLE_ZONE = {}       # armature name -> {(mesh name, side, finger): vertex indices of its bend zone}


def _knuckle_zone(arm, rig, meshes):
    """Bend zones for the knuckle pivots fix_pivots moved into the palm (more than KNUCKLE_ZONE_MIN_M): the hand's
    own skin between a finger's new pivot and its old one (where the skin's weights start the finger), lying
    beside that finger (nearer its line than half the way to a neighbour's, across the hand), takes a share of
    the finger's first bone rising smoothly from none at the new pivot to all at the old one. The finger then
    bends from the knuckle with the skin over it, not at the web. The zones also join _relax_hand_weights'
    palm skin for their fingers. Returns a note."""
    moves = _PIVOT_MOVES.get(arm.name, {})
    mpu = rig.m_per_unit
    zones = _KNUCKLE_ZONE.setdefault(arm.name, {})
    zones.clear()
    if not any((a - b).length * mpu > KNUCKLE_ZONE_MIN_M for a, b in moves.values()):
        return ""
    deform = {b.name for b in arm.data.bones if b.use_deform}
    inv = arm.matrix_world.inverted()
    changed = 0
    for o in meshes:
        me = o.data
        M = inv @ o.matrix_world
        idx_name = {g.index: g.name for g in o.vertex_groups}
        for s in SIDES:
            h = rig.hands[s]
            ax = {}
            for d in FINGERS:
                b = arm.data.bones[f"{s}_{d}1"]
                mv = moves.get(f"{s}_{d}1")
                ax[d] = (b.head_local.copy(), (b.tail_local - b.head_local).normalized(), mv)
            lat = {d: ax[d][0].dot(h.radial) for d in FINGERS}
            half = {}
            for i, d in enumerate(FINGERS):
                nb = [abs(lat[d] - lat[e]) for e in FINGERS[max(0, i - 1):i + 2] if e != d]
                half[d] = 0.5 * min(nb)
            for v in me.vertices:
                ws = {idx_name[g.group]: g.weight for g in v.groups if idx_name.get(g.group) in deform and g.weight > 1e-6}
                tot = sum(ws.values())
                if tot <= 0.0 or ws.get(h.bone, 0.0) < 0.5 * tot:
                    continue
                p = M @ v.co
                d = min(FINGERS, key=lambda e: abs(p.dot(h.radial) - lat[e]))
                hd, dv, mv = ax[d]
                if mv is None or abs(p.dot(h.radial) - lat[d]) > half[d]:
                    continue
                old, new = mv
                span = (old - new).length
                if span * mpu <= KNUCKLE_ZONE_MIN_M:
                    continue
                t = (p - new).dot(dv) / span
                if not 0.0 < t <= 1.0:
                    continue
                f1 = f"{s}_{d}1"
                pair = ws.get(h.bone, 0.0) + ws.get(f1, 0.0)
                share = _smoothstep(0.0, 1.0, t) * pair
                if share <= ws.get(f1, 0.0) + 1e-4:
                    continue
                o.vertex_groups[h.bone].add([v.index], pair - share, "REPLACE")
                (o.vertex_groups.get(f1) or o.vertex_groups.new(name=f1)).add([v.index], share, "REPLACE")
                zones.setdefault((o.name, s, d), set()).add(v.index)
                changed += 1
    return f"knuckle bend zones: {changed} palm vertices share their finger's first bone"


def _relax_hand_weights(arm, rig, meshes, Ds):
    """Softer finger creases (RELAX_DIGITS) and, with RELAX_WEB, thumb web: the blend between a digit's
    neighbouring bones re-shared, point by point, so the skin edges stretch and squash as little as they can over the test poses Ds (bone name ->
    armature-space 4x4 deformation, as numpy arrays). The fingers here are low-poly (about one ring of skin
    per finger segment), so a joint's blend can't be spread over more rings; instead each point's share
    between the hand and the finger's three bones (and, in the web between thumb and index, between the
    hand, the thumb's first two bones and the index's first bone) moves in small steps, kept only when the
    edges around it stretch or squash less (cost: log of each edge's length change squared, heavier beyond
    STRETCH_BAD), each digit on its own bones only. Twins (same rest point) move as one. A digit's or web's
    change is kept only if its skin then has no more badly stretched or squashed edges (STRETCH_BAD) and its
    worst edge is no worse. Returns notes."""
    deform = {b.name for b in arm.data.bones if b.use_deform}
    inv = arm.matrix_world.inverted()
    K = len(Ds)
    lo, hi = math.log(STRETCH_BAD[0]), math.log(STRETCH_BAD[1])
    notes = []
    for o in meshes:
        me = o.data
        n = len(me.vertices)
        if n == 0:
            continue
        M = np.array(inv @ o.matrix_world)
        co = np.empty(n * 3)
        me.vertices.foreach_get("co", co)
        P = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        ev = np.empty(len(me.edges) * 2, dtype=np.int64)
        me.edges.foreach_get("vertices", ev)
        E = ev.reshape(-1, 2)
        idx_name = {g.index: g.name for g in o.vertex_groups}
        groups = {g.name: g for g in o.vertex_groups}
        Wall = [{idx_name[g.group]: g.weight for g in v.groups if idx_name.get(g.group) in deform and g.weight > 1e-6}
                for v in me.vertices]
        rep = np.arange(n)
        for grp in _twin_groups(o, inv, TWIN_TOL * rig.height_units):
            rep[grp] = grp[0]
        nbr = {}
        for a, b in rep[E].tolist():
            if a != b:
                nbr.setdefault(a, set()).add(b)
                nbr.setdefault(b, set()).add(a)
        members = {}
        for i in range(n):
            members.setdefault(int(rep[i]), []).append(i)
        tcache = {}

        def tf(r, b):
            """Point r's rest position moved by bone b in each test pose, (K, 3)."""
            key = (r, b)
            if key not in tcache:
                p = P[r]
                tcache[key] = np.array([D[b][:3, :3] @ p + D[b][:3, 3] if b in D else p for D in Ds])
            return tcache[key]

        def posed(r, ws):
            tot = sum(ws.values())
            if tot <= 0.0:
                return np.repeat(P[r][None, :], K, axis=0)
            acc = np.zeros((K, 3))
            for b, w in ws.items():
                acc += w * tf(r, b)
            return acc / tot

        X = {}

        def xget(r):
            if r not in X:
                X[r] = posed(r, Wall[r])
            return X[r]

        def edge_cost(Xr, r, us):
            """Cost of point r at posed positions Xr (C, K, 3) over its edges to points us."""
            c = np.zeros(Xr.shape[0])
            for u in us:
                l0 = float(np.linalg.norm(P[r] - P[u]))
                if l0 < 1e-9:
                    continue
                q = np.log(np.maximum(np.linalg.norm(Xr - xget(u)[None], axis=2), 1e-9 * l0) / l0)
                over = np.maximum(q - hi, 0.0) + np.maximum(lo - q, 0.0)
                c += np.sum(q * q + STRETCH_HEAVY * over * over, axis=1)
            return c

        def audit(reps):
            bad, worst = 0, 1.0
            seen = set()
            for r in reps:
                for u in nbr.get(r, ()):
                    if (u, r) in seen:
                        continue
                    seen.add((r, u))
                    l0 = float(np.linalg.norm(P[r] - P[u]))
                    if l0 < 1e-9:
                        continue
                    q = np.linalg.norm(xget(r) - xget(u), axis=1) / l0
                    bad += int(np.sum((q < STRETCH_BAD[0]) | (q > STRETCH_BAD[1])))
                    worst = max(worst, float(np.max(np.maximum(q, 1.0 / np.maximum(q, 1e-6)))))
            return bad, worst

        def relax(reps, bones, pairs):
            """Greedy relaxation of reps' shares among bones; returns {rep: new weights} for changed reps."""
            start = {r: dict(Wall[r]) for r in reps}
            cur = {r: dict(Wall[r]) for r in reps}
            rset = set(reps)
            for _ in range(RELAX_SWEEPS):
                moved_any = False
                for r in reps:
                    ws = cur[r]
                    mass = sum(ws.get(b, 0.0) for b in bones)
                    if mass <= 1e-6:
                        continue
                    cands = [dict(ws)]
                    for a, b in pairs:
                        for st in RELAX_STEPS:
                            for x, y in ((a, b), (b, a)):
                                have = ws.get(x, 0.0)
                                if have <= 1e-6:
                                    continue
                                mv = min(have, st * mass)
                                nw = dict(ws)
                                nw[x] = have - mv
                                nw[y] = nw.get(y, 0.0) + mv
                                if nw[x] <= 1e-4:
                                    nw.pop(x)
                                cands.append(nw)
                    nb_in = [u for u in nbr.get(r, ()) if u in rset]
                    if nb_in:
                        mean = {b: 0.0 for b in bones}
                        for u in nb_in:
                            mu = sum(cur[u].get(b, 0.0) for b in bones)
                            if mu > 0:
                                for b in bones:
                                    mean[b] += cur[u].get(b, 0.0) / mu / len(nb_in)
                        nw = dict(ws)
                        for b in bones:
                            x = 0.5 * ws.get(b, 0.0) + 0.5 * mean[b] * mass
                            if x > 1e-4:
                                nw[b] = x
                            else:
                                nw.pop(b, None)
                        cands.append(nw)
                    # glTF carries four bone weights per point: no try may add a fifth
                    cands = [c for i, c in enumerate(cands) if i == 0 or len(c) <= 4 or set(c) <= set(ws)]
                    Xc = np.array([posed(r, c) for c in cands])
                    cost = edge_cost(Xc, r, nbr.get(r, ()))
                    for i, c in enumerate(cands):
                        cost[i] += RELAX_KEEP * sum((c.get(b, 0.0) - start[r].get(b, 0.0)) ** 2 for b in bones)
                    best = int(np.argmin(cost))
                    if best != 0 and cost[best] < cost[0] - 1e-6:
                        cur[r] = cands[best]
                        X[r] = Xc[best]
                        moved_any = True
                if not moved_any:
                    break
            return {r: cur[r] for r in reps if cur[r] != start[r]}

        def write(changed):
            for r, new in changed.items():
                for m in members[r]:
                    for nm in Wall[m]:
                        if nm not in new and nm in groups:
                            groups[nm].remove([m])
                    for nm, w in new.items():
                        if nm not in groups:
                            groups[nm] = o.vertex_groups.new(name=nm)
                        groups[nm].add([m], w, "REPLACE")
                    Wall[m] = dict(new)

        def dominant(r):
            ws = Wall[r]
            return max(ws, key=ws.get) if ws else None

        for s in SIDES:
            h = rig.hands[s]
            domains = []
            for d in RELAX_DIGITS:
                bones = [h.bone] + [f"{s}_{d}{i}" for i in (1, 2, 3)]
                fin = {r for r in members if dominant(r) in bones[1:]}
                palm = {int(rep[vi]) for vi in _KNUCKLE_ZONE.get(arm.name, {}).get((o.name, s, d), ())}
                for r in fin:     # the palm skin around the knuckle
                    for u in nbr.get(r, ()):
                        ws = Wall[u]
                        tot = sum(ws.values())
                        if u not in fin and dominant(u) == h.bone and sum(ws.get(b, 0.0) for b in bones) >= 0.9 * tot:
                            palm.add(u)
                domains.append((f"{s}_{d} joints", bones, list(zip(bones, bones[1:])), sorted(fin | palm)))
            bones = [h.bone, f"{s}_Thumb1", f"{s}_Thumb2", f"{s}_Index1"]
            web = set()
            for r in (members if RELAX_WEB else ()):
                ws = Wall[r]
                tot = sum(ws.values())
                if tot <= 0.0:
                    continue
                th = sum(ws.get(f"{s}_Thumb{i}", 0.0) for i in (1, 2, 3))
                ix = sum(ws.get(f"{s}_Index{i}", 0.0) for i in (1, 2, 3))
                if th >= 0.02 * tot and ix >= 0.02 * tot:
                    web.add(r)
            ring = set()
            for r in web:
                for u in nbr.get(r, ()):
                    ws = Wall[u]
                    tot = sum(ws.values())
                    if u not in web and tot > 0 and sum(ws.get(b, 0.0) for b in bones) >= 0.9 * tot:
                        ring.add(u)
            if web:
                domains.append((f"{s} thumb web", bones, [(bones[0], bones[1]), (bones[1], bones[2]),
                                                          (bones[0], bones[3]), (bones[1], bones[3])],
                                sorted(web | ring)))
            for label, bones, pairs, reps in domains:
                if not reps:
                    continue
                before = audit(reps)
                keepX = {r: X[r] for r in reps if r in X}
                changed = relax(reps, bones, pairs)
                if not changed:
                    continue
                saved = {r: Wall[r] for r in changed}
                for r, w in changed.items():
                    Wall[r] = w
                after = audit(reps)
                if after[0] <= before[0] and after[1] <= before[1] * 1.02:
                    for r in changed:
                        Wall[r] = saved[r]
                    write(changed)
                    for r in changed:
                        X.pop(r, None)
                    notes.append(f"{label} re-blended ({len(changed)} of {len(reps)} points; bad edges {before[0]} -> "
                                 f"{after[0]}, worst {before[1]:.2f}x -> {after[1]:.2f}x)")
                else:
                    for r in changed:
                        Wall[r] = saved[r]
                        X.pop(r, None)
                    X.update(keepX)
                    notes.append(f"{label} left as they were (re-blending gave bad edges {before[0]} -> {after[0]}, "
                                 f"worst {before[1]:.2f}x -> {after[1]:.2f}x)")
    return notes


def fix_weights(arm, rig=None, meshes=None, verbose=True, wrist_twist=True, wrist_loop=None):
    """Skin fixes for the hands. Returns a report.

    1. Webbing: a vertex on one finger that also carries weight from another finger's bones gets that
       weight moved to its own finger's bone (gently ramped in near the knuckles). Each change is tried in
       eight test poses (relaxed, soft fist, bar grip, point, flat press, pinch, and the stress test's full
       fist and full spread) and kept only if the skin edges around that vertex stretch and squash no more
       than before, so the web between the thumb and the index finger and the knuckle creases keep the
       blend they need.
    2. Joint creases (_relax_hand_weights): each of the four fingers' share between the hand and its three
       bones re-blended point by point, so the skin stretches and squashes as little as it can over the same
       eight poses (the thumb and the web between thumb and index keep theirs: RELAX_DIGITS, RELAX_WEB).
    3. Wrist blend (_wrist_blend_weights): the hand's share of the wrist's skin is capped to a gradual step
       across the joint (WRIST_BLEND_MID_M), so a wrist bent well back doesn't neck the forearm under it; on
       wrists given add_wrist_loops' extra loop (wrist_loop: how far before the joint, metres), set to
       WRIST_LOOP_SHARES (2026-11-05, deform-r4-1).
    4. Wrist twist (wrist_twist=True, rigs with ForearmTwist01/02 bones that carry no weight): the forearm's
       skin is spread over the twist bones, and apply() then keys them in every clip to share the hand's
       turn about the forearm along it, so a turned wrist keeps its thickness (no candy-wrap pinch)."""
    rig = rig or analyze(arm, verbose=False)
    meshes = meshes or _skinned_meshes(arm)
    rig.cache.pop("skin", None)
    welded = _weld_twin_weights(arm, meshes, rig.height_units)
    zone_note = _knuckle_zone(arm, rig, meshes)
    st = stress_poses(rig)
    tests = [{s: poses(rig, s)[nm] for s in SIDES} for nm in ("relaxed", "soft_fist", "grip", "point", "flat_press",
                                                               "pinch")]
    tests += [st["fist"], st["spread"]]
    Ds = []
    for tp in tests:
        D = {}
        for s in SIDES:
            D.update(_deform_mats(arm, rig, s, tp[s]))
        Ds.append(D)
    deform = {b.name for b in arm.data.bones if b.use_deform}
    inv = arm.matrix_world.inverted()
    tried = kept = kept_v = 0
    moved_w = 0.0
    for o in meshes:
        me = o.data
        M = inv @ o.matrix_world
        idx_name = {g.index: g.name for g in o.vertex_groups}
        groups = {g.name: g for g in o.vertex_groups}
        for s in SIDES:
            h = rig.hands[s]
            fbones = {f"{s}_{d}{i}": (d, i - 1) for d in DIGITS for i in (1, 2, 3)}
            region = set(fbones) | {h.bone}
            W = {}
            for v in me.vertices:
                ws = {idx_name[g.group]: g.weight for g in v.groups
                      if idx_name.get(g.group) in deform and g.weight > 1e-5}
                if any(n in region for n in ws):
                    W[v.index] = ws
            if not W:
                continue
            # twins (same rest point) are one point of the skin: one decision and identical weights for all
            twin_of = {}
            for grp in _twin_groups(o, inv, TWIN_TOL * rig.height_units):
                if any(vi in W for vi in grp):
                    for vi in grp:
                        twin_of[vi] = grp
            nbr = {vi: set() for vi in W}
            for e in me.edges:
                a, b = e.vertices
                if a in W:
                    nbr[a].add(b)
                if b in W:
                    nbr[b].add(a)
            rest = {}

            def rp(vi):
                if vi not in rest:
                    rest[vi] = M @ me.vertices[vi].co
                return rest[vi]

            def posed(vi, ws, D):
                tot = sum(ws.values())
                p0 = rp(vi)
                if tot <= 0:
                    return p0
                acc = Vector()
                for n, w in ws.items():
                    acc += (D[n] @ p0 if n in D else p0) * w
                return acc / tot

            cur = [{vi: posed(vi, W[vi], D) for vi in W} for D in Ds]
            segs = []
            for d in DIGITS:
                g = h.digits[d]
                pts = g.joints + [g.tip]
                for i in range(3):
                    segs.append((d, i, pts[i], pts[i + 1], g.radius[i]))
            cands = []
            for vi, ws in W.items():
                grp = twin_of.get(vi, [vi])
                if vi != grp[0]:
                    continue       # a group is decided once, from its first vertex
                fw = {n: w for n, w in ws.items() if n in fbones}
                if len({fbones[n][0] for n in fw}) < 2:
                    continue
                p = rp(vi)
                best = None
                for d, i, a, b, r in segs:
                    ab = b - a
                    t = _clamp((p - a).dot(ab) / max(1e-12, ab.length_squared), 0.0, 1.0)
                    dist = (p - (a + ab * t)).length - r
                    if best is None or dist < best[0]:
                        best = (dist, d, i, t)
                _, own, seg, t = best
                frac = 1.0 if seg >= 1 else _smoothstep(0.25, 0.6, t)
                if own == "Thumb" and seg == 0:
                    frac = _smoothstep(0.5, 0.9, t)
                if frac <= 0:
                    continue
                target = f"{s}_{own}{seg + 1}"
                new = dict(ws)
                moved = 0.0
                for n, w in fw.items():
                    if fbones[n][0] != own:
                        new[n] = w * (1.0 - frac)
                        moved += w * frac
                if moved <= 1e-4:
                    continue
                new[target] = new.get(target, 0.0) + moved
                err = sum((posed(vi, new, D) - cur[k][vi]).length for k, D in enumerate(Ds))
                cands.append((err, vi, new, moved))
            cands.sort(key=lambda c: -c[0])
            for err, vi, new, moved in cands:
                tried += 1
                grp = [g for g in twin_of.get(vi, [vi]) if g in W]
                gset = set(grp)
                worse = False
                for k, D in enumerate(Ds):     # no edge of any twin may end up more stretched or squashed than
                    pn = posed(vi, new, D)     # it was, once it is outside 0.7x .. 1.3x, in any pose
                    for m in grp:
                        po = cur[k][m]
                        for nb in nbr[m]:
                            if nb in gset:
                                continue
                            lr = (rp(m) - rp(nb)).length
                            if lr < 1e-9:
                                continue
                            q = cur[k].get(nb, rp(nb))
                            ro, rn = (po - q).length / lr, (pn - q).length / lr
                            if (rn > 1.3 and rn > ro + 1e-6) or (rn < 0.7 and rn < ro - 1e-6):
                                worse = True
                                break
                        if worse:
                            break
                    if worse:
                        break
                if worse:
                    continue
                for m in grp:
                    for n, w in new.items():
                        if n in groups:
                            if w > 1e-5:
                                groups[n].add([m], w, "REPLACE")
                            else:
                                groups[n].remove([m])
                    W[m] = dict(new)
                    for k, D in enumerate(Ds):
                        cur[k][m] = posed(m, new, D)
                kept += 1
                kept_v += len(grp)
                moved_w += moved * len(grp)
    smooth_notes = _relax_hand_weights(arm, rig, meshes, [{nm: np.array(m4) for nm, m4 in D.items()} for D in Ds])
    msg = (f"fix_weights: moved stray finger weight on {kept_v} vertices (total weight {moved_w:.1f}); "
           f"{tried - kept} other changes were left out because they would stretch the skin")
    if zone_note:
        msg += "; " + zone_note
    if smooth_notes:
        msg += "; " + "; ".join(smooth_notes)
    if welded:
        msg += f"; {welded} groups of coincident vertices given one set of weights"
    msg += "; " + _wrist_blend_weights(arm, rig, meshes, loop=wrist_loop)
    if wrist_twist:
        msg += "; " + _wrist_twist_weights(arm, rig, meshes)
    n_cap, dropped = _cap_influences(arm, meshes)
    rig.cache.pop("skin", None)
    rig.cache.pop("skin_model", None)
    rig.cache.pop("keep_model", None)
    rig.cache.pop("hand_body", None)
    rig.cache.pop("head_model", None)
    rig.cache.pop("head_sphere", None)
    rig.cache.pop("head_check", None)
    for s in SIDES:   # the hand poses are solved against the skin: again, on the weights as they now are (the grip's
        # solution and seat and the thumbs' solutions too: the hand solved second starts from the first one's, so
        # one left over from the old weights gave the build another grip, bar and thumbs than a fresh solve on the
        # built file)
        for k in ("handpts", "segplace", "poses", "bar", "pinch", "grip_close", "grip_fingers", "grip_solution",
                  "grip_seat", "press_plane", "clap_fit", "clap_level"):
            rig.cache.pop(f"{k}_{s}", None)
    for k in [k for k in rig.cache if k.startswith("thumbsol_")]:
        rig.cache.pop(k)
    check_twin_weights(arm, meshes, rig.height_units)
    if n_cap:
        msg += (f"; {n_cap} vertices kept their four strongest bone weights (glTF carries four; at most "
                f"{dropped * 100:.1f}% of one vertex's weight was dropped)")
    if verbose:
        print("HANDS", msg)
    return msg


def _cap_influences(arm, meshes, max_n=4):
    """At most max_n deforming bone weights per vertex. The glTF exporter writes only the four strongest of
    each vertex (and warns); trimming them here, the same way, keeps what Blender renders and what an engine
    plays identical. The dropped weight is shared out over the kept ones in proportion, as the exporter
    does. Returns (vertices changed, largest share of one vertex's weight dropped)."""
    deform = {b.name for b in arm.data.bones if b.use_deform}
    n_v, worst = 0, 0.0
    for o in meshes:
        idx_name = {g.index: g.name for g in o.vertex_groups}
        for v in o.data.vertices:
            ws = [(g.group, g.weight) for g in v.groups if idx_name.get(g.group) in deform and g.weight > 0.0]
            if len(ws) <= max_n:
                continue
            ws.sort(key=lambda x: (-x[1], idx_name[x[0]]))   # ties by name: twins drop the same bones
            tot = sum(w for _, w in ws)
            keep, drop = ws[:max_n], ws[max_n:]
            kt = sum(w for _, w in keep)
            if tot <= 0.0 or kt <= 0.0:
                continue
            worst = max(worst, (tot - kt) / tot)
            for gi, w in keep:
                o.vertex_groups[gi].add([v.index], w * tot / kt, "REPLACE")
            for gi, _ in drop:
                o.vertex_groups[gi].remove([v.index])
            n_v += 1
    return n_v, worst


# ============================================================================================ wrist twist
def _twist_chain(arm, side):
    """(forearm, twist01, twist02, hand) bone names when the rig has forearm twist bones chained on the
    forearm's axis (Tripo rig v3.0), else None."""
    B = arm.data.bones
    names = (f"{side}_Forearm", f"{side}_ForearmTwist01", f"{side}_ForearmTwist02", f"{side}_Hand")
    if any(n not in B for n in names):
        return None
    fa, t1, t2, hd = (B[n] for n in names)
    if t1.parent != fa or t2.parent != t1 or hd.parent != fa:
        return None
    ax = hd.head_local - fa.head_local
    if ax.length < 1e-9:
        return None
    ax = ax.normalized()
    for b in (t1, t2):
        if abs((b.tail_local - b.head_local).normalized().dot(ax)) < 0.98:
            return None
    return names


def _twist_weighted(arm, names, meshes):
    """Whether either twist bone already carries skin weight."""
    for o in meshes:
        idx = {o.vertex_groups[n].index for n in names[1:3] if n in o.vertex_groups}
        if idx and any(g.group in idx and g.weight > 1e-5 for v in o.data.vertices for g in v.groups):
            return True
    return False


def _wrist_twist_weights(arm, rig, meshes):
    """Spread each forearm's skin over its twist bones: a vertex a fraction u of the way from elbow to wrist
    takes u of the hand's turn about the forearm (Forearm none, ForearmTwist01 half, ForearmTwist02 all)."""
    inv = arm.matrix_world.inverted()
    notes = []
    for s in SIDES:
        names = _twist_chain(arm, s)
        if names is None:
            notes.append(f"{s}: no forearm twist bones")
            continue
        if _twist_weighted(arm, names, meshes):
            rig.cache[f"twist_{s}"] = names
            notes.append(f"{s}: twist bones already weighted, left as they are")
            continue
        fa_n, t1_n, t2_n, hd_n = names
        B = arm.data.bones
        e, w_ = B[fa_n].head_local, B[hd_n].head_local
        ab = w_ - e
        n_v = 0
        for o in meshes:
            if fa_n not in o.vertex_groups:
                continue
            gf = o.vertex_groups[fa_n]
            g1 = o.vertex_groups.get(t1_n) or o.vertex_groups.new(name=t1_n)
            g2 = o.vertex_groups.get(t2_n) or o.vertex_groups.new(name=t2_n)
            M = inv @ o.matrix_world
            for v in o.data.vertices:
                w = next((g.weight for g in v.groups if g.group == gf.index), 0.0)
                if w <= 1e-5:
                    continue
                f = _clamp((M @ v.co - e).dot(ab) / ab.length_squared, 0.0, 1.0)
                if f <= 0.0:
                    continue
                if f <= 0.5:
                    wf, w1, w2 = w * (1.0 - 2.0 * f), w * 2.0 * f, 0.0
                else:
                    wf, w1, w2 = 0.0, w * (2.0 - 2.0 * f), w * (2.0 * f - 1.0)
                if wf > 1e-5:
                    gf.add([v.index], wf, "REPLACE")
                else:
                    gf.remove([v.index])
                if w1 > 1e-5:
                    g1.add([v.index], w1, "REPLACE")
                if w2 > 1e-5:
                    g2.add([v.index], w2, "REPLACE")
                n_v += 1
        rig.cache[f"twist_{s}"] = names
        notes.append(f"{s}: forearm skin spread over the twist bones ({n_v} vertices)")
    return "wrist twist: " + ", ".join(notes)


# The wrist's skin blends from the forearm to the hand gradually: the hand's share of a skin point (the Hand
# bone's and its digits' weight) a distance t along the forearm from the wrist joint is at most a logistic step
# 1 / (1 + exp(-(t - WRIST_BLEND_MID_M) / WRIST_BLEND_WIDTH_M)): about 0.3 two centimetres before the joint, 0.8 at
# it and 0.92 a centimetre past it, the profile Skywright's left wrist has from Tripo. His right glove's cuff
# carried the hand's weight a centimetre and a half further up the forearm and switched over within one (0.27,
# 0.69, 0.89 per centimetre band before the joint, against the left's 0.28, 0.41, 0.65), so a wrist bent well
# back swung the forearm's skin under the cuff in toward the bone: a narrow neck where the bare forearm enters
# the cuff and the cuff's rim folded down over it like a lid. Weight above the cap goes to the forearm (then
# spread over its twist bones by _wrist_twist_weights). 2026-11-02 (ruling H5): the step is wider on the forearm's
# side (WRIST_BLEND_WIDTH_M 0.015, was 0.009: about 0.13 four centimetres before the joint, 0.37 two before, 0.69
# at it) and past the joint rises smoothly to the whole hand by the zone's end (so the palm keeps its own weight
# and no crease forms where the cap stops); with the narrower step Rafi's wrists bent back squashed their inner
# skin to 0.51 and 0.58 of its length (greet_01 f59 right, wave_goodbye_01 f108 left; 0.61 and 0.64 with it).
WRIST_BLEND_MID_M = -0.012
WRIST_BLEND_WIDTH_M = 0.015
WRIST_BLEND_ZONE_M = (-0.06, 0.02)   # the stretch of the forearm axis (from the wrist joint) the cap applies on
WRIST_BLEND_RADIUS_M = 0.06          # and how far from the axis
WRIST_BLEND_RAISE_TOL = 0.1          # a hand share more than this below the cap is raised to it (2026-11-02, ruling
                                     # H5): Rafi's wrists from Tripo have one ring 16-24 mm before the joint at a
                                     # hand share of 0.12-0.16 and the next 0-8 mm past it at 0.84-0.88, so a wrist
                                     # bent back hinged at one hard corner on one edge loop; lowering alone never
                                     # touched them


# (2026-11-05, deform-r4-1) A wrist given an extra edge loop (add_wrist_loops) takes these hand shares instead (t
# in metres from the joint, linear between): the rings 16-24 mm before the joint back to about what Tripo gave
# them, the new loop 8 mm before it a little under halfway, the joint itself about halfway and the ring 8 mm past
# it under two thirds, so the bend is shared out over the two loops and the joint's ring; every skin point of the
# zone within WRIST_LOOP_TOL of it. Tried on Rafi's strongest bends with the waving wrists' back-bend limited
# (greet_01 f45 R, wave_goodbye_01 f117 L, clap f359 L, cheer f92 L; wrist_ring_check): with (-0.008, 0.45),
# (0.004, 0.80) the joint's ring kept 0.49-0.74 of its radius; with these 0.62-0.83, the rings more than 8 mm
# before it 0.80 or more.
WRIST_LOOP_SHARES = ((-0.030, 0.15), (-0.016, 0.15), (-0.008, 0.36), (0.0, 0.46), (0.008, 0.62), (0.020, 1.0))
WRIST_LOOP_TOL = 0.02


def _wrist_loop_share(t_m):
    """WRIST_LOOP_SHARES at t_m (metres from the wrist joint along the forearm)."""
    pts = WRIST_LOOP_SHARES
    if t_m <= pts[0][0]:
        return pts[0][1]
    for (a, va), (b, vb) in zip(pts[:-1], pts[1:]):
        if t_m <= b:
            return va + (vb - va) * (t_m - a) / (b - a)
    return pts[-1][1]


def _wrist_blend_cap(t_m):
    """The hand's largest share of a skin point t_m metres along the forearm from the wrist joint: the logistic
    step, rising past the joint smoothly to 1 at the zone's end (WRIST_BLEND_ZONE_M)."""
    x = (t_m - WRIST_BLEND_MID_M) / WRIST_BLEND_WIDTH_M
    c = 1.0 / (1.0 + math.exp(-max(-60.0, min(60.0, x))))
    if t_m > 0.0:
        u = min(1.0, t_m / WRIST_BLEND_ZONE_M[1])
        c += (1.0 - c) * u * u * (3.0 - 2.0 * u)
    return c


def _wrist_blend_weights(arm, rig, meshes, loop=None):
    """Cap the hand's share of the wrist's skin at _wrist_blend_cap (see WRIST_BLEND_MID_M), the rest going to
    the forearm (in proportion to the forearm, ForearmTwist01 and ForearmTwist02 weights it has, else to the
    forearm); and raise a share more than WRIST_BLEND_RAISE_TOL below the cap up to it, the weight taken from
    the forearm, ForearmTwist01 and ForearmTwist02 in proportion (2026-11-02, ruling H5: two-sided). Coincident
    vertices get one answer. loop (2026-11-05, deform-r4-1): the wrists have add_wrist_loops' extra loop that far
    (metres) before the joint, and every share in the zone is set to WRIST_LOOP_SHARES' (within WRIST_LOOP_TOL)
    instead. Returns a note."""
    inv = arm.matrix_world.inverted()
    B = arm.data.bones
    mpu = rig.m_per_unit
    deform = {b.name for b in B if b.use_deform}
    notes = []
    for s in SIDES:
        hd_n, fa_n = f"{s}_Hand", f"{s}_Forearm"
        if hd_n not in B or fa_n not in B:
            continue
        hand_set = {hd_n} | {f"{s}_{d}{i}" for d in DIGITS for i in (1, 2, 3)}
        chain = [n for n in (fa_n, f"{s}_ForearmTwist01", f"{s}_ForearmTwist02") if n in B]
        w0 = B[hd_n].head_local
        ax = (w0 - B[fa_n].head_local).normalized()
        n_v, worst, n_up, raised = 0, 0.0, 0, 0.0
        for o in meshes:
            if hd_n not in o.vertex_groups:
                continue
            me = o.data
            M = inv @ o.matrix_world
            idx_name = {g.index: g.name for g in o.vertex_groups}
            groups = {g.name: g for g in o.vertex_groups}
            twin_of = {}
            for grp in _twin_groups(o, inv, TWIN_TOL * rig.height_units):
                for vi in grp:
                    twin_of[vi] = grp
            done = set()
            for v in me.vertices:
                if v.index in done:
                    continue
                ws = {idx_name[g.group]: g.weight for g in v.groups
                      if idx_name.get(g.group) in deform and g.weight > 1e-6}
                hw = sum(w for n, w in ws.items() if n in hand_set)
                if hw <= 1e-6:
                    continue
                d = M @ v.co - w0
                t_m = d.dot(ax) * mpu
                zone = (WRIST_LOOP_SHARES[0][0], WRIST_LOOP_SHARES[-1][0]) if loop else WRIST_BLEND_ZONE_M
                if not zone[0] <= t_m <= zone[1]:
                    continue
                if (d - ax * d.dot(ax)).length * mpu > WRIST_BLEND_RADIUS_M:
                    continue
                tot = sum(ws.values())
                cap = _wrist_loop_share(t_m) if loop else _wrist_blend_cap(t_m)
                fc = {n: ws[n] for n in chain if n in ws}
                fs = sum(fc.values())
                new = dict(ws)
                grp = twin_of.get(v.index, [v.index])
                if hw / tot > cap + (WRIST_LOOP_TOL if loop else 1e-4):
                    k = cap * tot / hw
                    moved = hw * (1.0 - k)
                    for n in ws:
                        if n in hand_set:
                            new[n] = ws[n] * k
                    if fs > 1e-6:
                        for n, w in fc.items():
                            new[n] = ws[n] + moved * w / fs
                    else:
                        new[fa_n] = new.get(fa_n, 0.0) + moved
                    worst = max(worst, hw / tot - cap)
                elif hw / tot < cap - (WRIST_LOOP_TOL if loop else WRIST_BLEND_RAISE_TOL) and fs > 1e-6:
                    # the other side: raised to the cap, the weight taken from the forearm chain in proportion
                    moved = min(cap * tot - hw, fs)
                    for n in ws:
                        if n in hand_set:
                            new[n] = ws[n] * (hw + moved) / hw
                    for n, w in fc.items():
                        new[n] = w - moved * w / fs
                    raised = max(raised, cap - hw / tot)
                    n_up += len(grp)
                else:
                    continue
                for n in new:
                    if n not in groups:
                        groups[n] = o.vertex_groups.new(name=n)
                for m in grp:
                    for n, w in new.items():
                        if w > 1e-6:
                            groups[n].add([m], w, "REPLACE")
                        else:
                            groups[n].remove([m])
                    done.add(m)
                n_v += len(grp)
        if n_v:
            notes.append(f"{s} {n_v} vertices (hand's share lowered by up to {worst:.2f}"
                         + (f"; raised on {n_up} by up to {raised:.2f}" if n_up else "") + ")")
    return ("wrist blend: the hand's share of the wrist's skin fitted to a gradual step ("
            + (", ".join(notes) if notes else "nothing off it") + ")")


def _twist_ready(arm, rig, side):
    """The twist chain's bone names when its twist bones carry skin weight (fix_weights spreads the forearm
    over them; a file built with it keeps them), else None. Cached on the rig."""
    key = f"twist_{side}"
    if key not in rig.cache:
        names = _twist_chain(arm, side)
        rig.cache[key] = names if names and _twist_weighted(arm, names, _skinned_meshes(arm)) else None
    return rig.cache[key]


def _bake_wrist_twist(arm, rig, act, times, hand_quats):
    """Key ForearmTwist01 and ForearmTwist02 so they carry half and all of the hand's turn about the forearm
    (each turns by half, the second on top of the first), at the action's key times."""
    cb = None
    for s in SIDES:
        names = rig.cache.get(f"twist_{s}")
        if not names:
            continue
        fa_n, t1_n, t2_n, hd_n = names
        B = arm.data.bones
        ax = (B[hd_n].head_local - B[fa_n].head_local).normalized()
        a_h = (B[hd_n].matrix_local.to_3x3().inverted() @ ax).normalized()   # forearm axis, hand bone space
        angs, prev = [], None
        for q in hand_quats[s]:
            ang = 2.0 * math.atan2(Vector((q.x, q.y, q.z)).dot(a_h), q.w)
            if prev is not None:
                while ang - prev > math.pi:
                    ang -= 2.0 * math.pi
                while ang - prev < -math.pi:
                    ang += 2.0 * math.pi
            angs.append(ang)
            prev = ang
        cb = cb or _ensure_channelbag(arm, act)
        for bn in (t1_n, t2_n):
            a_b = (B[bn].matrix_local.to_3x3().inverted() @ ax).normalized()
            _write_quat_keys(cb, bn, times, [Quaternion(a_b, 0.5 * a) for a in angs])
