# Rafi's chalk gestures: chalk_mark, chalk_cross and chalk_write, made in Blender with IK and baked to keys.
#
# Changes 2026-11-05 (hands fix round 5):
# - anat-r5-1 (the limp paw on the way between the tray and the slate): the hand's turn on the moves to and from
#   the tray is blended against the forearm (_forearm_frame, _fit_move's "rel", move_hand), not in space, so the
#   wrist's bend goes one way from one end's to the other's while the forearm swings; each turn takes the whole
#   free stretch of its move (smoothstep), the hand keeping its bend against the forearm near the tray ("fixed");
#   PICK_TURNED_M 0.035 -> 0.02, CHALK_CLEAR 0.01 -> 0.005; a way whose wrist would step more than WRIST_STEP's
#   first number of degrees a frame is made longer (up to WRIST_STEP_TRIES times), which lengthens the clips.
#   PICK_WRIST's ulnar 25 -> 23: the hand took the chalk with the wrist on that limit, and just after the lift it
#   went 0.2 to 0.8 deg past the critic's 25 toward the little finger (chalk_mark 25.8 at f30, chalk_write 25.2).
# - contact-r5-1 (fingers in the tray): the chalk stands 4 mm deep in its hole (chalk_sunk, was 12 mm), and each
#   action carries the tray's block (chalk_tray_box_m: TRAY_WIDTH, TRAY_THICK, TRAY_HOLE_RADIUS) for the hand
#   system's tray pass and check (hands._tray_fingers, hand_body_check).
"""Rafi's chalk-tally gestures for his chalk board, made in Blender with IK and baked to plain keys.

The slice contract says Rafi "chalks tallies at the roost" and "chalks a tally for each Gearling home, in
fives, with the number underneath". These actions move Rafi only; the marks on the board are not part of them.

    make_chalk_actions(arm, board=None, height=1.1)  ->  [chalk_mark, chalk_cross, chalk_write]

- chalk_mark: one short downward stroke (a tally mark).
- chalk_cross: the diagonal stroke across four marks that makes five.
- chalk_write: a small numeral written underneath (traced as a "3"; pass numerals="0123456789" to also get
  chalk_write_0 ... chalk_write_9, each tracing its own digit; "10" is "1" then "0").

Rafi draws right-handed (the lead's ruling H10, 2026-11-02: "He stays right-handed"). The chalk comes from a
small tray along the bottom of the board and goes back to it: at the start of each action his right hand takes it
out of the tray, and at the end puts it back (ruling H10).

Each action starts and ends exactly on the first frame of his idle, so an engine can blend in and out of it.
His feet stay where the idle puts them (IK holds them, within 0.05 mm, while his weight shifts). His hips
move about 1 cm toward the board, 1 cm to his right and half a centimetre down (the knees soften); his back
leans in 6 to 9 degrees and turns a little toward the chalk; his right shoulder lifts with the arm, and the
hand comes up off his thigh and goes back down the same way; his head bows toward the chalk and his eyes
follow it; his left arm stays relaxed at his side, its hand moving with his left thigh as his weight shifts
(carried by the shoulder alone it would sink about 1 cm further into the thigh of his overalls than the idle
has it). His head never comes nearer than 4.5 cm to the slate's plane: where the bow would bring it nearer
than 6 cm, the bow is eased back (HEAD_CLEARANCE). With the default board that happens only while he writes
the numeral (the bow eased by at most 13 %, the head 4.9 cm or more off the slate). The right arm is driven
by an IK constraint whose target follows each stroke on the board's plane, with a pole for the elbow;
everything is baked to keys and the constraints and helper objects are removed. Finger bones are never keyed:
the hand system adds the chalk hold.

Made for Rafi's Tripo rig v3.0 (bones such as R_Upperarm, R_Forearm, R_ForearmTwist01, R_Hand, R_Mid1, Hip,
Head, R_Thigh, R_Calf, R_CalfTwist01, R_Foot). It reads the armature's "idle" action for the starting pose.
On the file as Tripo made it the forearm twist bones carry no skin, so the forearm's turn is shared: 40 % on
the forearm bone and the rest at the wrist, which keeps the wrist from pinching (FOREARM_SHARE). The hand
system (hands.fix_weights, then hands.apply) later gives the twist bones skin and spreads the turn along them,
keeping the hand where these actions put it. The eye bones (L_Eye, R_Eye) are keyed to look at the chalk,
but the v3.0 mesh has no skin on them, so on today's file only the head's turn shows where he looks.

USING IT FROM character_kit.py, together with the hand system (tools/art/hands.py): after the bones are set
to quaternion mode, `actions = list(bpy.data.actions)` and the push, and before the NLA tracks are made:

    import os                                      # character_kit.py does not import it yet
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))   # once: tools/art, for hands and gestures
    import hands, gestures
    rig = hands.analyze(arm, final_height=args.height)
    hands.fix_weights(arm, rig)
    for act in actions:                            # Tripo's clips (and the push) first: the idle is then final
        hands.apply(arm, act, rig=rig)
    gestures.CHALK.update(hands.chalk_spec(rig))   # where the hand system's pinch holds the chalk
    chalk = gestures.make_chalk_actions(arm, height=args.height)   # start and end on that idle's first frame
    for act in chalk:                              # the chalk hold; the keep-out turns the left arm only
        hands.apply(arm, act, rig=rig)
    actions += chalk
    actions += hands.add_pose_actions(arm, rig)
    hands.add_sockets(arm, rig)

Why this order: these actions start and end exactly on the idle's first frame, so they are made from the idle
as the hand system leaves it (its keep-out turns the arms of Tripo's idle out of his thighs). hands.apply then
adds the chalk hold (right hand pinching the chalk, left hand relaxed) and spreads the forearm's turn along the
twist bones; it moves no other bone of the right arm, so the chalk stays on its strokes. Its keep-out turns only
the left arm in these actions (hands.BEHAVIORS' clear_sides): a turn of the right arm could reach into the
strokes, and the left hand, hanging by his thigh as he bends to the tray, would otherwise rest a little in it.
With numerals= the same loop
covers chalk_write_0 ... chalk_write_9, which hands.behavior_for gives chalk_write's hold. These actions key
no finger bones, so without hands.apply the fingers keep their rest pose, which on Rafi's v3.0 file puts them
up to 14 mm through the slate while he draws.

height is the standing height character_kit.py scales the armature to (1.1 for Rafi). The board below is given
in metres at that final size; the armature may be scaled already or not. Each action carries its timing as
custom properties (chalk_touch_s, chalk_lift_s, chalk_show_s, chalk_hide_s, chalk_pinch_s, chalk_tray_s,
chalk_tray_m, chalk_seconds, chalk_board_anchor_m); the glTF export writes them as the animation's "extras" only
when export_extras=True is passed to it. chalk_tray_s = [the hand reaches the chalk standing in the tray, lifts
it out, has put it back, leaves it] (seconds from the clip's start); chalk_tray_m is where the chalk stands in
the tray (its centre, metres from the root, Blender axes, as chalk_board_anchor_m); chalk_tray_box_m
(2026-11-05) is the tray block: its top's middle at the slate's face (3 numbers, metres), the slate's normal
toward Rafi, up and right (3 each), its width, depth out from the slate and thickness (metres), the hole's centre
on the top (3) and its radius, for hands.hand_body_check's tray test. The hand holds the chalk
from chalk_show_s to chalk_hide_s: the game shows the stick in R_PinchSocket over that time, and the stick
standing in the tray the rest of the time. It moves into the hand while the hand holds still at the tray, just
before the pinch is fully closed (the thumb, index and middle pads are then within a millimetre of it; TIMING
show_early), and back into the tray the moment the hand has put it back (chalk_hide_s is chalk_tray_s's third
time). chalk_pinch_s = [close starts, closed, opening starts, open]: hands.apply closes the right hand from the
idle's first-frame shape into the pinch over the first two (as it comes down onto the chalk in the tray, index
first, little finger last, the thumb closing over) and opens it again over the last two (at the tray, then on
the way back), so the fingers, like the body, start and end exactly on the idle's first frame.

THE BOARD (the default; pass board={...} with any of these keys to change it)

Rafi's root is the model's origin, on the ground. He faces +X, +Y is his left and +Z is up (Blender axes; in
the exported glTF, forward stays +X, up is +Y and his left is -Z).

- The writing surface is a flat, upright slate (tilt 0 degrees) facing Rafi squarely (turn 0 degrees).
- Its "anchor" is the centre of the tally group he draws by default: 0.80 m above the ground (his shoulder
  joint is at 0.77 m and his eyes at about 0.95 m), 0.30 m in front of his hips and 0.07 m to the right of
  their centre line, so the chalk lands in front of his right shoulder and he writes with his elbow bent.
- Rafi's v3.0 idle stands with his hips 1 cm behind and 13 cm to the left (+Y) of the model's origin, so for
  today's files the anchor is at x = 0.291, y = +0.062, z = 0.80 m from the root, and the writing surface is
  the plane x = 0.291 m. If the idle is ever re-centred the board follows his hips (relative_to "stance");
  pass relative_to "root" to pin the numbers to the origin instead. resolve_board() returns the numbers used.
- Strokes, measured on the slate from the anchor (right and up as Rafi sees it): a tally mark is a 9 cm
  vertical line drawn top to bottom through the anchor (from 4.5 cm above to 4.5 cm below); marks in a group
  sit 3.2 cm apart (four marks span 9.6 cm); the cross runs from 6 cm left and 3.5 cm up to 6 cm right and
  3.5 cm down; the numeral is 7 cm tall and 5 cm wide, its centre 10.5 cm below the anchor.
- The chalk tray (ruling H10) runs along the slate's foot: its top is 0.20 m below the anchor (0.60 m above the
  ground), and it stands 0.07 m out from the slate's face toward Rafi. The chalk stands upright in a hole in
  it, tip down, 4 mm of it in the hole (2026-11-05, contact-r5-1: it was 1.2 cm, which brought the pinching
  fingers into the tray), 6 cm to the right of the anchor and 5 cm out from the slate: its centre at x = 0.241,
  y = +0.003, z = 0.626 m from the root on today's files (0.25 m in front of his hips and 0.13 m to the right of
  their centre line). resolve_board() returns tray_top_height and chalk_in_tray. The tray's whole shape
  (2026-11-05, contact-r5-1): a block TRAY_WIDTH (0.56 m) wide, centred on the anchor, TRAY_THICK (2 cm) thick
  under its top, from the slate's face to its front edge 0.07 m out, the chalk's hole TRAY_HOLE_RADIUS (6 mm)
  round; each action carries it as chalk_tray_box_m (below).
- The test renders used a slate 0.56 m wide, centred left-right on the anchor, from the tray's top up to 0.12 m
  above the anchor (0.60 m to 0.92 m above the ground). Drawing anywhere other than the anchor needs the
  engine's IK to move the hand by the same offset.

Board keys: relative_to ("stance" or "root"), forward, right, height (metres), turn (degrees; positive turns
the slate's face toward Rafi's left), tilt (degrees; positive leans the top away from him), mark_height,
mark_gap, cross_from, cross_to, numeral_center, numeral_size (metres, on the slate from the anchor), numeral,
tray_top (metres on the slate from the anchor, up), tray_depth (metres out from the slate), chalk_spot (metres:
right of the anchor, out from the slate) and chalk_sunk (metres of the chalk in its hole).

OTHER BOARDS. With the default board none of the following changes anything. On a board a caller moves:
- the hand keeps the default's way of holding the chalk where it can, but the wrist is eased back so it
  never bends further than WRIST_LIMITS allow (about 65 degrees toward the palm, 55 back, 24 toward the
  thumb, 34 toward the little finger; the forearm turns at most about 82 degrees palm-down), while drawing
  and on the way up and down; the chalk then meets the slate at a different angle;
- a board out of easy reach makes him bend forward at the hips (up to 24 degrees more; his feet stay put),
  bend his knees (his hips sink up to 4 cm more) or lift his right shoulder (up to 20 degrees more); one that
  is too close makes him stand up straighter (up to 6 degrees less lean). Each is used only as far as the
  board needs, and none of them is allowed to bring his upright head nearer than 6 cm to the slate where
  another one would do (REACH_ASSIST);
- a board that brings his head near the slate (a close one, a low one, or one his arm must reach across or
  lean in for) eases his bow toward the chalk further: 0.22 m in front of his hips he mostly holds his head
  up (the bow eased by up to 94 %), while his eye bones keep aiming at the chalk;
- if the arm would turn faster than about 600 degrees a second on the way up or down, that move takes
  longer, by whole frames, up to 1.6 times (MOVE_SPEED); the touch and lift times then change, and each
  action's custom properties carry the real ones;
- the way up and down is pushed away from the slate if the chalk tip would pass behind its surface or the
  knuckles come within 2 cm of it;
- a "CHALK WARNING" line is printed if the baked arm still leaves what a child's arm does (a wrist past its
  limit, the chalk missing the stroke because the board is out of reach, the elbow bending past 140
  degrees, the arm turning faster than 700 degrees a second, the knuckles within 2 cm of the slate, the
  tip behind the slate off the strokes, or the chalk more than 60 degrees off square), or if his head comes
  within 4 cm of the slate's plane.
Boards tried on 2026-10-27, each one change to the default (in brackets, the most any of the three actions
used of each assist, and how far the bow was eased):
- No warning: 0.70 m high (lean +4 degrees, knees 4 cm; bow eased up to 66 %); 0.75 m high (lean +3, knees
  3 cm; 52 %); 0.86 m high (lean +6, shoulder +4; 58 %); 0.89 m high (lean +6, shoulder +20; 3 %; the mark
  5 frames longer); 0.35 m in front (lean +12, shoulder +8; 42 %); 0.40 m in front (lean +21,
  shoulder +20, knees 3 cm; 55 %); 0.26 m in front (lean -2; 73 %); 0.22 m in front (lean -6; 94 %); 0.25 m
  in front and 0.70 m high (lean -4, knees 4 cm; 78 %); on his centre line (lean +6; 55 %); 0.15 m to the
  right (lean +6, knees 2 cm; 46 %); tilted 15 degrees back (lean +6; 0 %), 25 back (lean +12; 50 %; the
  mark and the cross 5 frames longer) or 10 forward (lean +1, knees 4 cm; 54 %); turned 10 degrees toward
  his left (lean +6; 36 %) or his right (38 %); turned 20 degrees toward his left (lean +9, shoulder +12;
  75 %) or his right (71 %).
- Warnings: 0.92 m high (the mark and the cross miss their strokes by up to 9 and 11 mm even with the
  shoulder lifted 20 degrees: too high for his reach); 0.05 m left of his centre line (the cross misses by up
  to 8 mm: its left end is too far across his body for his right hand); on his centre line, turned 15
  degrees toward his left, tilted 10 degrees and 0.86 m high (the mark misses by 4 mm, the cross by 34 mm).

THE CHALK. The hand is posed so that a precision (tripod) hold puts the chalk's tip on the board: fingers
pointing into the slate, tipped up 30 degrees and 12 degrees toward Rafi's left, palm turned down toward the
slate and rolled 10 degrees back toward thumb-up (WRITING_HAND), so the chalk meets the slate at most 22
degrees off square for the tally strokes and 28 for the numeral. The chalk is placed in a frame built from
the right hand's joints: origin at the wrist (R_Hand's head); "along" toward the middle finger's knuckle
(R_Mid1's head); "thumb side" from the little finger's knuckle toward the index finger's knuckle (R_Pinky1 ->
R_Index1), square to "along"; "palm side" out of the palm. CHALK holds where the hand system's pinch holds
the chalk on Rafi's v3.0 file (hands.chalk_spec, which character_kit.py passes on, as above): at 1.1 m the tip
sits 9.3 cm along, 0.2 cm toward the little finger and 4.7 cm out of the palm, and the chalk runs from its
back end toward its tip along (0.62 along, -0.35 thumb side, 0.70 palm side): out from between the thumb,
index and middle fingertips, with its back end resting toward the web of the thumb. chalk_in_hand() returns
the same in R_Hand's bone space (armature units); a chalk prop parented to the hand goes there.

TIMING. Every phase is a whole number of frames at 30 fps; the keys are written at the scene's frame rate
(character_kit.py's scene runs at 30 fps for the game's files) and the glTF export writes seconds. In order
(TIMING, 2026-11-02): the head starts to turn (2 frames), the hand comes down onto the chalk standing in the
tray (16 frames), holds still while the fingers close on it (9 frames), lifts it out and rises to the board
(16 frames; it is already turned when the chalk lands), the chalk rests on the slate 3 frames, draws (a tally
mark 9 frames, the cross 12, a numeral at about 0.20 m a second, slowing into each corner and stopping there
3 frames), rests 2 frames; between two strokes of one numeral it lifts over to the next and stops just above
it (10 frames in all: a child's small pause between strokes); then it lifts and follows through (6 frames),
Rafi looks at the result (7.5 frames, plus whatever brings the end to a whole frame at both 24 and 30 fps),
the hand takes the chalk down into its hole in the tray (15 frames), holds still while the fingers let go
(8 frames), goes back to the idle (15 frames) and settles into the idle's own pose (3 frames). The four moves
between the idle, the tray and the board peak in speed 40 % of the way through, as a child's reach does. With
the default board (seconds, and frames at 30 fps), the hand reaches the chalk in the tray at 0.600 (18) and
lifts it out at 0.900 (27) in every action, and every stroke's chalk first touches the slate at 1.433 (43):

- chalk_mark: 3.833 s (115 frames); the chalk leaves the slate at 1.900 (57); back in the tray at 2.967 (89),
  the hand off it at 3.233 (97).
- chalk_cross: 3.833 s (115 frames); leaves at 2.000 (60); tray 2.967 (89) and 3.233 (97).
- chalk_write ("3"): 5.167 s (155 frames); leaves at 3.267 (98); tray 4.300 (129) and 4.567 (137).
- chalk_write_0 ... _9 (numerals="0123456789"): they leave at 0: 2.900 (87); 1: 2.400 (72); 2: 2.967 (89);
  3: 3.267 (98); 6: 3.000 (90); 7: 2.533 (76); 8: 3.400 (102); 9: 3.067 (92); and last 0, 2 and 6: 4.833 s
  (145 frames); 1: 4.333 (130); 3: 5.167 (155); 7: 4.500 (135); 8: 5.333 (160); 9: 5.000 (150). 4 and 5 take
  two strokes: 4 touches at 1.433 and 2.800 (43, 84), leaves at 2.467 and 3.233 (74, 97) and lasts 5.167 s
  (155); 5 touches at 1.433 and 3.200 (43, 96), leaves at 2.867 and 3.567 (86, 107) and lasts 5.500 s (165).
  In every action the chalk is back in the tray 0.967 to 1.100 s (29 to 33 frames) after it leaves the
  slate (the look at the result takes up the rounding of the end), and the hand leaves it 0.267 s (8 frames)
  later.

CHANGES 2026-11-02 (hands fix round 4, the lead's ruling H10; contact-r3-6, motion2-13, motion2-14,
motion3-10): the chalk tray at the board's foot (DEFAULT_BOARD's tray keys, _tray, resolve_board's
tray_top_height and chalk_in_tray); the hand takes the chalk out of it on the way up and puts it back on the
way down (PATH tray_above and tray_rise, PICK_WRIST, PICK_CLEAR, PICK_TURN_COST, PICK_REACH, TRAY_BEND,
PICK_TURNED_M, CHALK_CLEAR); strokes timed as a child draws (TIMING land, settle and between, HOP_PAUSE,
CORNER_DWELL_S 0.10 s, the moves' early speed peak, _early_peak); the chalk's leaning end kept off the slate
(CHALK_RIM_GAP); the chalk_tray_s and chalk_tray_m properties, and chalk_show_s and chalk_hide_s at the tray.

CHANGES 2026-11-05 (hands fix round 4, ruling H3): the hand system's keep-out now turns these actions' left arm
(hands.BEHAVIORS' clear_sides; the usage above no longer passes clear=False): as he bends to the tray, his left
hand had rested 0.8 mm into his left thigh. Only the text above changed in this module.
"""

import math

import bpy
from mathutils import Matrix, Quaternion, Vector

__all__ = ["DEFAULT_BOARD", "CHALK", "make_chalk_actions", "resolve_board", "chalk_in_hand", "is_finger_bone"]

DEFAULT_BOARD = {
    "relative_to": "stance",
    "forward": 0.30,
    "right": 0.07,
    "height": 0.80,
    "turn": 0.0,
    "tilt": 0.0,
    "mark_height": 0.09,
    "mark_gap": 0.032,
    "cross_from": (-0.06, 0.035),
    "cross_to": (0.06, -0.035),
    "numeral_center": (0.0, -0.105),
    "numeral_size": (0.05, 0.07),
    "numeral": "3",
    # the tray along the slate's foot (2026-11-02, ruling H10): its top on the slate from the anchor (metres, up),
    # how far it stands out from the slate's face, where the chalk stands in it (right of the anchor, out from
    # the slate's face) and how deep its hole holds the chalk, tip down
    "tray_top": -0.20,
    "tray_depth": 0.07,
    "chalk_spot": (0.06, 0.05),
    "chalk_sunk": 0.004,
}

# The chalk in Rafi's right hand, at 1.1 m, in the joint-built hand frame described in the docstring. These are
# where tools/art/hands.py's hand_pinch holds it on Rafi's v3.0 file (hands.chalk_spec, 2026-10-26); pass the
# hand system's own numbers on before making the actions (CHALK.update(hands.chalk_spec(rig))) so the two
# always agree.
CHALK = {
    "tip": (0.093, -0.002, 0.047),  # along, thumb side, palm side (metres)
    "axis": (0.62, -0.35, 0.70),  # from the chalk's back end toward its tip
    "length": 0.06,
}
CHALK_RADIUS = 0.005     # metres: the stick is 1 cm thick (the hand system's pinch holds one that size)
# The tray's whole shape (2026-11-05, contact-r5-1), for the game's prop and the hand system's check (hands.py
# hand_body_check's "tray", from the actions' chalk_tray_box_m): a block along the slate's foot as wide as the test
# slate, TRAY_THICK metres thick under its top, from the slate's face out to its front edge (DEFAULT_BOARD's
# tray_depth); the chalk's hole TRAY_HOLE_RADIUS metres across its middle, chalk_sunk deep.
TRAY_WIDTH = 0.56
TRAY_THICK = 0.02
TRAY_HOLE_RADIUS = 0.006
CHALK_RIM_GAP = 0.0002   # metres the rim of the chalk's end stays off the slate while it draws (2026-11-02,
                         # contact-r3-6: with the tip point itself on the slate, the rim of the leaning end went
                         # 1.3-2.1 mm into it)

# How the drawing hand sits at the board: fingers pointing into the slate, tipped up and toward Rafi's left
# (degrees), palm turned down toward the slate, plus a roll of the palm about the fingers' direction (positive
# rolls it back toward thumb-up, so the forearm turns less: about 45 to 60 degrees from thumb-up while drawing).
WRITING_HAND = {"up": 30.0, "left": 12.0, "roll": 10.0}
# Where the right elbow points while drawing (root axes: back, left, up): down, out to his right, a bit back.
ELBOW_DIRECTION = (-0.25, -0.45, -1.0)

# The hand's way up to the board and back down (metres at 1.1 m, Rafi's root axes). On the way up the hand
# swings forward a little early (so the elbow does not fold up against the body) and the chalk comes onto the
# slate square to it; on the way down it leaves the slate square to it and settles into the idle from the front.
PATH = {
    "reach_early": 0.45,  # first control point: this share of the way from the idle hand to the board...
    "reach_forward": 0.12,  # ...plus this much further forward
    "reach_approach": 0.05,  # the chalk comes the last stretch onto the slate square to it
    "return_leave": 0.03,  # the hand leaves the slate square to it for this far
    "return_late": 0.33,  # second control point: this share of the way back from the idle hand...
    "return_forward": 0.06,  # ...plus this much further forward
    "out": 0.08,  # both control points near the idle hand also sit this far out to his right (off his thigh)
    "tray_above": 0.08,  # the hand comes down onto the chalk in the tray, and lifts off it, from this far above
    "tray_rise": 0.03,  # on the way to the tray the first control point sits this much higher instead of forward
}

# Taking the chalk from the tray (2026-11-02, ruling H10). The chalk stands upright in its hole, tip down, and the
# hand pinches it from above, turned about it to whichever side keeps the wrist within these (degrees; as
# WRIST_LIMITS) and its knuckle joints PICK_CLEAR (metres) off the slate and above the tray; of those, the one with
# the least turn on the way up to the board (PICK_TURN_COST per degree squared).
PICK_WRIST = {"flexion": 35.0, "radial": 15.0, "ulnar": 23.0, "pronation": 75.0, "supination": 30.0}
# (2026-11-05, anat-r5-1: ulnar was 25; the wrist sat on it at the tray and went past 25 just after the lift)
PICK_CLEAR = 0.02
PICK_TURN_COST = 0.004
PICK_REACH = 0.92        # the wrist taking the chalk from the tray is at most this share of the arm's length from
                         # the shoulder: where it would be further, he bends toward the tray (TRAY_BEND)
TRAY_BEND = (24.0, 0.03)  # at most this many degrees more forward at the hips and this many metres lower at the
                          # knees, each only as far as the tray needs (the default board needs a little of the first)
PICK_TURNED_M = 0.02     # the hand has made its turn while still this far above the chalk (its pads come down
                         # alongside the standing chalk only after), and makes the next only once this far off it
                         # (2026-11-05, anat-r5-1: was 0.035; the hand holds its turn in space over this stretch
                         # while the forearm swings, which bent the wrist up to 7 deg past both ends)
CHALK_CLEAR = 0.005      # the chalk comes this far up out of its hole before the hand turns toward the board
                         # (2026-11-05, anat-r5-1: was 0.01)
# The chalk's hop between two strokes of a numeral: over toward the next stroke for the first share of the time,
# reaching this share of the way (just above the next stroke's start, about 5 mm off the slate), a short stop there
# until the second share, then down onto it: a child's small pause between strokes (ruling H10, motion3-10).
HOP_PAUSE = (0.55, 0.80, 0.82)

TIMING = {  # seconds; each phase is a whole number of frames at 30 fps (2026-11-02, ruling H10: the tray)
    "reach_start": 2 / 30,  # the head starts to turn first, then the arm sets off
    "to_tray": 16 / 30,  # from the idle down onto the chalk standing in the tray
    "pick": 9 / 30,  # the hand holds still there while the fingers close on the chalk
    "up": 16 / 30,  # from the tray up to the chalk on the board
    "land": 3 / 30,  # chalk on the board before the stroke moves (a child's small pause)
    "settle": 2 / 30,  # and again before it leaves
    "mark": 9 / 30,  # one tally mark
    "cross": 12 / 30,  # the cross through four marks
    "numeral_speed": 0.20,  # mean speed along a numeral, metres per second (rounded up to whole frames)
    "between": 10 / 30,  # chalk lifted between two strokes of one numeral, with a short stop above the next
    "lift": 6 / 30,  # chalk leaves the board and follows through
    "hold": 7.5 / 30,  # a look at the result (it also takes up the rounding of the end to whole frames)
    "down": 15 / 30,  # from the board down to the tray, the chalk going back into its hole
    "put": 8 / 30,  # the hand holds still there while the fingers let go
    "back": 15 / 30,  # from the tray back to the idle
    "release": 3 / 30,  # the hand is back where the idle has it; the arm settles into the idle's own pose
    # the right hand starts closing on the chalk this long before it reaches the tray (negative) and is closed
    # this long after; it starts opening this long after the chalk is back in its hole, and is open this long
    # after (the fingers end in the idle's own shape on the way back)
    "pinch_close": (-5 / 30, 7 / 30),
    "pinch_open": (1 / 30, 16 / 30),
    # the stick in the hand shows (and the one standing in the tray hides) this long before the pinch is closed,
    # while the hand holds still at the tray (the thumb, index and middle pads are then within a millimetre of
    # it); it goes back to standing in the tray the moment the hand has put it back
    "show_early": 4 / 30,
}

# If the arm would turn faster than the first number (degrees per second) on the way up or down (a board far
# from the idle hand), that move is made longer so it peaks near the second, by at most the third times.
# The default board's moves peak at about 460 deg/s and are not changed.
MOVE_SPEED = (600.0, 560.0, 1.6)
# (2026-11-05, anat-r5-1) Likewise for the wrist: where its bend (toward the palm or back, toward the thumb or the
# little finger) would change more than the first number of degrees in a frame (at 30 fps) on the way to the tray
# and up, or down and back, that way is made longer so it changes about the second, by at most the third times
# (chalk_write's last stroke ends with the wrist bent back, so its way down to the tray turned it 7.1 deg a frame).
WRIST_STEP = (5.0, 4.5, 1.6)
WRIST_STEP_TRIES = 3

# Share of the forearm's turn (palm toward the slate) carried along the forearm instead of all at the wrist.
# The rig's forearm twist bones carry no skin, so a turn put only on the hand pinches the wrist; the idle
# itself carries its forearm turn on the forearm bone.
FOREARM_SHARE = 0.4

# How far the drawing wrist may bend and the forearm turn (degrees; pronation is from thumb-up toward palm-down).
# The hand's turn at the board (WRITING_HAND) is kept as it is up to the first number and eased back smoothly
# so it never passes the second. The default board stays inside every first number, so these only act on
# boards a caller moves; a warning is printed if the baked arm still ends up past a limit.
WRIST_LIMITS = {
    "flexion": (45.0, 65.0),  # bending toward the palm
    "extension": (40.0, 55.0),  # bending back
    "radial": (18.0, 24.0),  # toward the thumb
    "ulnar": (26.0, 34.0),  # toward the little finger
    "pronation": (68.0, 82.0),  # palm turning down
    "supination": (30.0, 60.0),  # palm turning up
}

# How much the body may adapt to a board out of easy reach (degrees, and metres for crouch): bending forward
# at the hips for a far or low board, bending the knees (the hips sink, the feet stay) for a low one, lifting
# the right shoulder for a high one, and standing up straighter (less lean) for one that is too close. Each is
# used only as far as the board needs: small steps, each the one that helps most, until the drawing wrist is
# within 95 % of the arm's length from the shoulder (and at least half of it) and his head, held upright, is
# at least HEAD_CLEARANCE's first number from the slate, or until no step helps. A shortfall in reach and a
# head nearer than that number count alike, and a head within 5 mm of the second number counts five times as
# much. The default board needs none of it.
REACH_ASSIST = {"lean_in": 24.0, "shoulder_lift": 20.0, "stand_up": 6.0, "crouch": 0.04}

# How near the head (his hat included) may come to the slate's plane (metres at final size). Rafi's arms are
# short and his head is big, so his hat comes near the slate when he bows to look at a low numeral. Where his
# full bow toward the chalk would bring the head nearer than the first number (or nearer than the upright head
# already is, when that is nearer), the bow is eased back smoothly so the head never comes nearer than the
# second (the eye bones keep aiming at the chalk). A bow that takes the head away from the slate is never eased.
HEAD_CLEARANCE = (0.06, 0.045)

# Digit strokes in a unit box (x right, y up, both -0.5..0.5). A digit is a list of strokes (the chalk lifts
# between strokes); a stroke is a list of smooth segments that meet at sharp corners.
NUMERALS = {
    "0": [[[(0.05, 0.5), (-0.3, 0.38), (-0.45, 0.0), (-0.3, -0.38), (0.0, -0.5), (0.3, -0.38), (0.45, 0.0),
            (0.3, 0.38), (0.05, 0.5)]]],
    "1": [[[(-0.22, 0.28), (0.0, 0.5)], [(0.0, 0.5), (0.0, -0.5)]]],
    "2": [[[(-0.4, 0.25), (-0.25, 0.44), (0.05, 0.5), (0.33, 0.38), (0.38, 0.15), (0.2, -0.08), (-0.45, -0.5)],
           [(-0.45, -0.5), (0.45, -0.5)]]],
    "3": [[[(-0.38, 0.32), (-0.18, 0.47), (0.1, 0.5), (0.34, 0.38), (0.36, 0.18), (0.18, 0.05), (-0.08, 0.02)],
           [(-0.08, 0.02), (0.22, -0.04), (0.4, -0.22), (0.33, -0.42), (0.08, -0.5), (-0.18, -0.47),
            (-0.38, -0.33)]]],
    "4": [[[(0.18, 0.5), (-0.45, -0.18)], [(-0.45, -0.18), (0.45, -0.18)]], [[(0.18, 0.18), (0.18, -0.5)]]],
    "5": [[[(-0.3, 0.5), (-0.35, 0.06)], [(-0.35, 0.06), (0.05, 0.12), (0.35, 0.0), (0.4, -0.25), (0.25, -0.45),
                                          (-0.05, -0.5), (-0.38, -0.38)]], [[(-0.3, 0.5), (0.38, 0.5)]]],
    "6": [[[(0.3, 0.45), (0.0, 0.5), (-0.3, 0.3), (-0.42, -0.1), (-0.3, -0.42), (0.0, -0.5), (0.3, -0.4),
            (0.38, -0.15), (0.2, 0.02), (-0.1, 0.0), (-0.38, -0.15)]]],
    "7": [[[(-0.45, 0.5), (0.45, 0.5)], [(0.45, 0.5), (-0.1, -0.5)]]],
    "8": [[[(0.25, 0.4), (0.0, 0.5), (-0.28, 0.38), (-0.22, 0.12), (0.0, 0.02), (0.3, -0.12), (0.35, -0.38),
            (0.0, -0.5), (-0.35, -0.38), (-0.3, -0.12), (0.0, 0.02), (0.22, 0.12), (0.28, 0.38), (0.05, 0.5)]]],
    "9": [[[(0.35, 0.3), (0.1, 0.5), (-0.25, 0.42), (-0.35, 0.15), (-0.15, -0.02), (0.15, 0.02), (0.35, 0.3)],
           [(0.35, 0.3), (0.35, -0.5)]]],
}

FINGER_PARTS = ("Thumb", "Index", "Mid", "Ring", "Pinky")


def is_finger_bone(name):
    """The 15 finger bones per hand: {L,R}_{Thumb,Index,Mid,Ring,Pinky}{1,2,3}."""
    if len(name) < 4 or name[0] not in "LR" or name[1] != "_":
        return False
    return any(name[2:] == part + d for part in FINGER_PARTS for d in "123")


# ----------------------------------------------------------------------------------------------- small maths

def _smooth01(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3.0 - 2.0 * x)


def _minjerk(x):
    x = min(1.0, max(0.0, x))
    return x * x * x * (10.0 + x * (-15.0 + 6.0 * x))


def _early_peak(x):
    """0..1 over x = 0..1 with its speed peaking at x = 0.4 (a Beta(3, 4) profile, speed x^2 (1 - x)^3: a longer
    slowing-down than speeding-up, as a reach does; motion2-13). Speed and acceleration start and end at zero."""
    x = min(1.0, max(0.0, x))
    return x ** 3 * (20.0 + x * (-45.0 + x * (36.0 - 10.0 * x)))


def _ramp(t, t0, t1):
    """0 before t0, 1 after t1, minimum-jerk in between."""
    if t1 <= t0:
        return 1.0 if t >= t1 else 0.0
    return _minjerk((t - t0) / (t1 - t0))


def _soft_limit(x, knee, limit):
    """x unchanged up to knee, then eased smoothly (no kink) so it never reaches limit. All positive."""
    if x <= knee:
        return x
    span = limit - knee
    return knee + span * math.tanh((x - knee) / span)


def _soft_signed(x, pos, neg):
    """_soft_limit for a signed angle: pos = (knee, limit) above zero, neg = (knee, limit) below."""
    if x >= 0.0:
        return _soft_limit(x, *pos)
    return -_soft_limit(-x, *neg)


_LIMIT_SIDES = (("flexion", 1, 1.0), ("extension", 1, -1.0), ("radial", 2, 1.0), ("ulnar", 2, -1.0),
                ("pronation", 3, 1.0), ("supination", 3, -1.0))


def _widened(ends, x):
    """WRIST_LIMITS widened, at fraction x of a move, so the move's two ends (their arm_angles) sit inside
    the first numbers: the ends are kept exactly and only the way between them is eased."""
    out = {}
    for key, idx, sign in _LIMIT_SIDES:
        knee, limit = WRIST_LIMITS[key]
        v0, v1 = ((max(0.0, sign * e[idx]) if e[idx] is not None else 0.0) for e in ends)
        k2 = max(knee, v0 * (1.0 - x) + v1 * x)
        out[key] = (k2, k2 + (limit - knee))
    return out


def _angle_deg(q1, q2):
    """Shortest angle between two rotations, degrees."""
    a = math.degrees(q1.rotation_difference(q2).angle)
    return min(a, 360.0 - a)


def _bezier(p0, p1, p2, p3, s):
    a = 1.0 - s
    return p0 * (a * a * a) + p1 * (3 * a * a * s) + p2 * (3 * a * s * s) + p3 * (s * s * s)


def _q_identity():
    return Quaternion((1.0, 0.0, 0.0, 0.0))


def _q_part(q, f):
    """A fraction f of rotation q (same axis)."""
    return _q_identity().slerp(q, f)


def _frame_from(primary, hint):
    """Orthonormal (primary, side, third) with third as close to hint as possible."""
    p = primary.normalized()
    h = hint - p * hint.dot(p)
    if h.length < 1e-8:
        h = Vector((0, 0, 1)) - p * p.z
    h.normalize()
    return p, h.cross(p), h  # (x, y, z) right-handed when columns are (p, h x p, h)


# -------------------------------------------------------------------------------------- strokes on the slate

def _catmull(points, per_span=14):
    pts = [Vector((p[0], p[1])) for p in points]
    if len(pts) == 2:
        return [pts[0].lerp(pts[1], i / per_span) for i in range(per_span + 1)]
    ext = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for j in range(per_span):
            s = j / per_span
            s2, s3 = s * s, s * s * s
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * s3))
    out.append(pts[-1])
    return out


CORNER_ZONE_M = 0.012   # metres of a stroke either side of a corner or cusp over which the chalk slows down
CORNER_SLOW = 0.06      # share of its speed the chalk keeps at the corner itself
CORNER_DWELL_S = 0.10   # seconds the chalk stops at a corner before setting off the new way (3 frames; 2026-11-02,
                        # ruling H10: was 0.05, a child's short hesitation where a numeral turns)
STROKE_UNEVEN = 0.10    # share by which a child's stroke speed wavers along the path


class _Stroke:
    """A chalk path on the slate (2D, metres from the anchor) with its own timing.

    Straight strokes move with a minimum-jerk profile. Curved ones follow the two-thirds power law of
    handwriting (slower on tight curves), slow almost to a stop at a corner or cusp and pause there a frame
    or two before setting off the new way, waver a little in speed like a child's hand, and ease in and out
    at the ends.
    """

    def __init__(self, segments, duration=None, speed=None):
        pts = []
        corners = []
        for seg in segments:
            s = _catmull(seg)
            if pts:
                corners.append(len(pts) - 1)
                s = s[1:]
            pts += s
        self.pts = pts
        n = len(pts)
        ds = [(pts[i + 1] - pts[i]).length for i in range(n - 1)]
        self.length = sum(ds)
        straight = len(segments) == 1 and len(segments[0]) == 2
        if duration is None:
            duration = math.ceil(self.length / speed * 30.0 - 1e-6) / 30.0  # whole frames at 30 fps
        self.duration = duration
        cum = [0.0]
        for d in ds:
            cum.append(cum[-1] + d)
        self.cum = cum
        if straight:
            self.times = None
            return
        # speed at each sample: the two-thirds power law on curvature (handwriting slows on tight curves), slowing
        # almost to a stop within CORNER_ZONE_M of a corner or cusp, easing in and out at both ends, with a
        # child's slight unevenness (STROKE_UNEVEN); and a short stop at each corner (CORNER_DWELL_S)
        v = []
        for i in range(n):
            if 0 < i < n - 1 and ds[i - 1] > 1e-9 and ds[i] > 1e-9:
                a = pts[i] - pts[i - 1]
                b = pts[i + 1] - pts[i]
                ang = abs(math.atan2(a.x * b.y - a.y * b.x, a.dot(b)))
                kappa = ang / (0.5 * (ds[i - 1] + ds[i]))
            else:
                kappa = 0.0
            vi = min(1.0, (max(kappa, 1e-6) / 15.0) ** (-1.0 / 3.0))
            dc = min((abs(cum[i] - cum[c]) for c in corners), default=1.0)
            vi *= CORNER_SLOW + (1.0 - CORNER_SLOW) * math.sin(0.5 * math.pi * min(1.0, dc / CORNER_ZONE_M))
            edge = min(cum[i], self.length - cum[i])
            vi *= 0.12 + 0.88 * math.sin(0.5 * math.pi * min(1.0, edge / 0.012))
            vi *= 1.0 + STROKE_UNEVEN * (0.6 * math.sin(cum[i] / 0.0033 + 1.3) + 0.4 * math.sin(cum[i] / 0.0013 + 0.4))
            v.append(max(vi, 0.03))
        # seconds at the base speed (speed, or the mean speed a given duration means); a stroke made at a speed
        # takes the whole frames its slow-downs and stops need
        base = speed if speed else self.length / max(duration, 1e-6)
        tpts, t = [pts[0]], [0.0]
        for i in range(n - 1):
            t.append(t[-1] + ds[i] / (base * 0.5 * (v[i] + v[i + 1])))
            tpts.append(pts[i + 1])
            if i + 1 in corners:
                t.append(t[-1] + CORNER_DWELL_S)
                tpts.append(pts[i + 1])
        if speed:
            duration = math.ceil(t[-1] * 30.0 - 1e-6) / 30.0
            self.duration = duration
        scale = duration / t[-1]
        self.tpts = tpts
        self.times = [x * scale for x in t]

    def at(self, tau):
        """Point on the slate at time tau (0..duration) into the stroke."""
        if self.times is None:
            s = self.length * _minjerk(tau / self.duration)
            return self._at_length(s)
        tau = min(max(tau, 0.0), self.duration)
        t = self.times
        lo, hi = 0, len(t) - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if t[mid] <= tau:
                lo = mid
            else:
                hi = mid
        span = t[hi] - t[lo]
        f = 0.0 if span <= 0 else (tau - t[lo]) / span
        return self.tpts[lo].lerp(self.tpts[hi], f)

    def _at_length(self, s):
        c = self.cum
        s = min(max(s, 0.0), self.length)
        for i in range(len(c) - 1):
            if c[i + 1] >= s:
                span = c[i + 1] - c[i]
                f = 0.0 if span <= 0 else (s - c[i]) / span
                return self.pts[i].lerp(self.pts[i + 1], f)
        return self.pts[-1]

    @property
    def start(self):
        return self.pts[0]

    @property
    def end(self):
        return self.pts[-1]

    def direction_at_end(self):
        d = self.pts[-1] - self.pts[-2]
        return d.normalized() if d.length > 1e-9 else Vector((0, -1))


def _numeral_strokes(text, center, size, speed):
    w, h = size
    gap = 0.3 * w
    total = len(text) * w + (len(text) - 1) * gap
    strokes = []
    for i, ch in enumerate(text):
        if ch not in NUMERALS:
            raise ValueError("no stroke path for numeral character %r" % ch)
        cx = center[0] - total / 2 + w / 2 + i * (w + gap)
        for stroke in NUMERALS[ch]:
            segs = [[(cx + x * w, center[1] + y * h) for (x, y) in seg] for seg in stroke]
            strokes.append(_Stroke(segs, speed=speed))
    return strokes


# --------------------------------------------------------------------------------------------- the rig work

def _fcurves(action):
    out = []
    for layer in getattr(action, "layers", ()):
        for strip in layer.strips:
            for slot in action.slots:
                cb = strip.channelbag(slot)
                if cb:
                    out += list(cb.fcurves)
    return out


def _deformed_meshes(arm):
    out = []
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        if any(m.type == "ARMATURE" and m.object == arm for m in o.modifiers):
            out.append(o)
    return out


def _rest_height_local(arm):
    """Standing height of the meshes the armature deforms, in the armature's own units, at rest."""
    meshes = _deformed_meshes(arm)
    if not meshes:
        raise RuntimeError("no mesh is deformed by %s" % arm.name)
    old = arm.data.pose_position
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    try:
        deps = bpy.context.evaluated_depsgraph_get()
        to_arm = arm.matrix_world.inverted()
        lo, hi = math.inf, -math.inf
        for o in meshes:
            ev = o.evaluated_get(deps)
            me = ev.to_mesh()
            m = to_arm @ ev.matrix_world
            for v in me.vertices:
                z = (m @ v.co).z
                lo, hi = min(lo, z), max(hi, z)
            ev.to_mesh_clear()
    finally:
        arm.data.pose_position = old
        bpy.context.view_layer.update()
    return hi - lo


class _Rig:
    """Rest data, the idle's first pose, forward kinematics in Python, and the baking session."""

    def __init__(self, arm, height, idle):
        self.arm = arm
        self.scene = bpy.context.scene
        self.fps = self.scene.render.fps / self.scene.render.fps_base
        bones = arm.data.bones
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in bones}
        self.order = []
        stack = [b for b in bones if b.parent is None]
        while stack:
            b = stack.pop(0)
            self.order.append(b.name)
            stack = list(b.children) + stack
        self.rest = {b.name: b.matrix_local.copy() for b in bones}
        self.rel = {}
        for n in self.order:
            p = self.parent[n]
            self.rel[n] = self.rest[p].inverted() @ self.rest[n] if p else self.rest[n].copy()
        need = ["Hip", "Head", "L_Eye", "R_Eye", "Spine02", "R_Clavicle", "R_Upperarm", "R_Forearm",
                "R_ForearmTwist01", "R_Hand", "R_Mid1", "R_Index1", "R_Pinky1", "L_Upperarm",
                "R_Thigh", "R_Calf", "R_CalfTwist01", "R_Foot", "L_Thigh", "L_Calf", "L_CalfTwist01", "L_Foot"]
        missing = [n for n in need if n not in self.rest]
        if missing:
            raise RuntimeError("not a Tripo rig v3.0 armature, missing bones: %s" % ", ".join(missing))
        self.k = height / _rest_height_local(arm)  # final metres per armature unit
        if isinstance(idle, str):
            act = bpy.data.actions.get(idle)
            if act is None:
                raise RuntimeError("no action named %r for the starting pose" % idle)
            idle = act
        self.idle = idle
        self.base = self._capture(idle, idle.frame_range[0])
        self.keyed = [n for n in self.order if not is_finger_bone(n)]
        pose = self.fk(self.base)
        hip = pose["Hip"].translation
        self.stance = Vector((hip.x, hip.y, 0.0))
        self._hand_setup()
        r = self.rest
        self.upper_len = (r["R_Forearm"].translation - r["R_Upperarm"].translation).length
        self.fore_len = (r["R_Hand"].translation - r["R_Forearm"].translation).length
        to_hand = pose["R_Hand"].inverted()
        # the right hand's knuckles in R_Hand's bone space (they move with the hand, not the fingers)
        self.knuckles_local = [to_hand @ pose[n].translation for n in ("R_Index1", "R_Mid1", "R_Ring1", "R_Pinky1")]
        # the way the idle's right elbow points (square to the shoulder-wrist line)
        sh, el, wr = (pose[n].translation for n in ("R_Upperarm", "R_Forearm", "R_Hand"))
        axis = (wr - sh).normalized()
        self.elbow_idle = ((el - sh) - axis * (el - sh).dot(axis)).normalized()
        self.head_points = self._head_outline()

    def _head_outline(self, directions=240):
        """The head's skin (hat included) as a few hundred points in Head's bone space: of the vertices skinned
        at least half to Head, the one furthest out in each of a spread of directions (the head's convex
        outline, which is all a clearance to a plane needs). Empty if no mesh is skinned to Head."""
        import numpy as np

        arm = self.arm
        to_head = self.rest["Head"].inverted() @ arm.matrix_world.inverted()
        found = []
        old = arm.data.pose_position
        arm.data.pose_position = "REST"
        bpy.context.view_layer.update()
        try:
            deps = bpy.context.evaluated_depsgraph_get()
            for o in _deformed_meshes(arm):
                g = o.vertex_groups.get("Head")
                if g is None:
                    continue
                gi = g.index
                ev = o.evaluated_get(deps)
                me = ev.to_mesh()
                if len(me.vertices) == len(o.data.vertices):
                    m = to_head @ ev.matrix_world
                    for v in o.data.vertices:
                        if any(gg.group == gi and gg.weight >= 0.5 for gg in v.groups):
                            found.append(m @ me.vertices[v.index].co)
                ev.to_mesh_clear()
        finally:
            arm.data.pose_position = old
            bpy.context.view_layer.update()
        if not found:
            return []
        pts = np.array([tuple(p) for p in found])
        i = np.arange(directions) + 0.5
        z = 1.0 - 2.0 * i / directions
        r = np.sqrt(np.maximum(0.0, 1.0 - z * z))
        a = i * math.pi * (3.0 - math.sqrt(5.0))
        dirs = np.stack([r * np.cos(a), r * np.sin(a), z], axis=1)
        keep = sorted(set(int(j) for j in np.argmax(pts @ dirs.T, axis=0)))
        return [found[j] for j in keep]

    def head_clearance(self, pose, b):
        """The head's (hat included) least distance in front of the slate's plane, metres at final size."""
        if not self.head_points:
            return math.inf
        m = pose["Head"]
        a, n = b["anchor"], b["n"]
        return min((m @ p - a).dot(n) for p in self.head_points) * self.k

    # -- poses
    def _capture(self, action, frame):
        arm, scene = self.arm, self.scene
        ad = arm.animation_data or arm.animation_data_create()
        saved = (ad.action, getattr(ad, "action_slot", None), ad.use_nla, scene.frame_current, scene.frame_subframe)
        ad.use_nla = False
        ad.action = action
        if hasattr(ad, "action_slot") and len(action.slots):
            ad.action_slot = action.slots[0]
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"
        scene.frame_set(int(frame), subframe=frame - int(frame))
        base = {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}
        ad.action = saved[0]
        if saved[0] is not None and saved[1] is not None and hasattr(ad, "action_slot"):
            try:
                ad.action_slot = saved[1]
            except Exception:
                pass
        ad.use_nla = saved[2]
        scene.frame_set(saved[3], subframe=saved[4])
        return base

    def fk(self, basis):
        pose = {}
        for n in self.order:
            p = self.parent[n]
            pose[n] = (pose[p] @ self.rel[n] if p else self.rel[n]) @ basis[n]
        return pose

    def set_pose(self, basis, pose, name, matrix):
        p = self.parent[name]
        parent_m = pose[p] @ self.rel[name] if p else self.rel[name]
        basis[name] = parent_m.inverted() @ matrix
        pose.update(self.fk(basis))

    def rotate(self, basis, pose, name, quat, pivot=None):
        m = pose[name]
        h = m.translation.copy() if pivot is None else pivot
        r = Matrix.Translation(h) @ quat.to_matrix().to_4x4() @ Matrix.Translation(-h)
        self.set_pose(basis, pose, name, r @ m)

    def body_axes(self, pose):
        """The chest's forward, left and up directions (pose space), carried from rest by Spine02."""
        rot = pose["Spine02"].to_3x3() @ self.rest["Spine02"].to_3x3().inverted()
        return [(rot @ Vector(a)).normalized() for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1))]

    # -- the hand and the chalk
    def _hand_setup(self):
        r = self.rest
        wrist = r["R_Hand"].translation
        along = (r["R_Mid1"].translation - wrist).normalized()
        side = r["R_Index1"].translation - r["R_Pinky1"].translation
        thumb = (side - along * side.dot(along)).normalized()
        palm = thumb.cross(along)  # right hand: palm side = thumb side x along
        self.hand_rest_axes = Matrix((along, thumb, palm)).transposed()  # columns: along, thumb, palm
        hand_rot = r["R_Hand"].to_3x3()
        self.hand_fix = self.hand_rest_axes.inverted() @ hand_rot  # anatomical frame -> R_Hand bone frame
        self.hand_fix_inv = self.hand_fix.inverted()
        tip = Vector(CHALK["tip"]) / self.k
        self.chalk_tip_local = hand_rot.inverted() @ (self.hand_rest_axes @ tip)
        self.chalk_axis_anat = Vector(CHALK["axis"]).normalized()
        self.chalk_axis_local = (hand_rot.inverted() @ (self.hand_rest_axes @ self.chalk_axis_anat)).normalized()

    def hand_rotation(self, along, palm_hint, roll_deg=0.0):
        """R_Hand's pose-space rotation for an anatomical 'along' direction and a palm-side hint."""
        a, _, p = _frame_from(along, palm_hint)
        if abs(roll_deg) > 1e-9:
            q = Quaternion(a, math.radians(roll_deg))
            p = q @ p
        t = a.cross(p)  # thumb side = along x palm side (right hand)
        axes = Matrix((a, t, p)).transposed()
        return axes @ self.hand_fix

    def wrist_for_tip(self, tip, hand_rot):
        return tip - hand_rot @ self.chalk_tip_local

    def chalk_dir(self, hand_rot):
        return (hand_rot @ self.chalk_axis_local).normalized()

    # -- the right arm as two straight bones (what the IK does), for the wrist limits and the checks
    def elbow_for(self, shoulder, wrist, bend_dir):
        """Where the elbow goes for this shoulder and wrist with the arm bending toward bend_dir (the pole)."""
        l1, l2 = self.upper_len, self.fore_len
        d = wrist - shoulder
        dist = d.length
        d = d / dist if dist > 1e-9 else Vector((1.0, 0.0, 0.0))
        m = bend_dir - d * bend_dir.dot(d)
        if m.length < 1e-9:
            m = Vector((0.0, 0.0, -1.0)) - d * (-d.z)
        m.normalize()
        c = (l1 * l1 + dist * dist - l2 * l2) / (2.0 * l1 * max(dist, 1e-9))
        c = max(-1.0, min(1.0, c))
        return shoulder + (d * c + m * math.sqrt(1.0 - c * c)) * l1

    def arm_angles(self, shoulder, elbow, wrist, hand_rot):
        """Right arm, degrees: elbow bend (0 straight), wrist flexion (+ toward the palm), wrist deviation
        (+ toward the thumb) and forearm pronation (0 thumb-up, + palm turning down; None when the elbow is
        too straight to tell). hand_rot is R_Hand's pose-space rotation."""
        u = (elbow - shoulder).normalized()
        a = (wrist - elbow).normalized()
        ax = hand_rot @ self.hand_fix_inv  # columns: along, thumb side, palm side
        h, t, n = (Vector(ax.col[i]).normalized() for i in range(3))
        flex = math.degrees(math.atan2(-a.dot(n), a.dot(h)))
        dev = math.degrees(math.atan2(-a.dot(t), a.dot(h)))
        f = u.cross(a)
        pron = None
        if f.length > 0.2:
            med = (-f).normalized()
            pp = n - a * n.dot(a)
            pron = -math.degrees(math.atan2(a.dot(med.cross(pp)), med.dot(pp)))
        return math.degrees(u.angle(a)), flex, dev, pron

    def ease_turn(self, rot, shoulder, elbow, wrist, limits=None):
        """rot turned about the wrist so its angles to this arm sit inside limits (WRIST_LIMITS unless given),
        eased as _soft_limit does. Unchanged when every angle is inside the limits' first numbers."""
        lim = limits or WRIST_LIMITS
        a = (wrist - elbow).normalized()
        _, flex, dev, pron = self.arm_angles(shoulder, elbow, wrist, rot)
        fc = _soft_signed(flex, lim["flexion"], lim["extension"])
        dc = _soft_signed(dev, lim["radial"], lim["ulnar"])
        new = rot
        if abs(fc - flex) > 1e-4 or abs(dc - dev) > 1e-4:
            ax = rot @ self.hand_fix_inv
            h, t, n = (Vector(ax.col[i]).normalized() for i in range(3))
            want = (h - t * math.tan(math.radians(dc)) - n * math.tan(math.radians(fc))).normalized()
            new = want.rotation_difference(a).to_matrix() @ rot
        if pron is not None:
            pc = _soft_signed(pron, lim["pronation"], lim["supination"])
            _, _, _, pn = self.arm_angles(shoulder, elbow, wrist, new)
            if pn is not None and abs(pn - pc) > 1e-4:
                new = Quaternion(a, math.radians(pn - pc)).to_matrix() @ new
        return new

    def limit_wrist(self, rot, tip, shoulder, bend_dir):
        """The hand's turn rot, with the chalk tip held at tip, eased back inside WRIST_LIMITS for the arm the
        IK will make. Unchanged when every angle is inside the limits' first numbers."""
        out = rot
        for it in range(60):
            wrist = self.wrist_for_tip(tip, out)
            elbow = self.elbow_for(shoulder, wrist, bend_dir)
            new = self.ease_turn(rot, shoulder, elbow, wrist)
            step = _angle_deg(new.to_quaternion(), out.to_quaternion())
            if step < 0.005:
                return new
            # the arm moves with the hand's turn: step half-way each time so this settles instead of swinging
            q_out, q_new = out.to_quaternion(), new.to_quaternion()
            if q_new.dot(q_out) < 0:
                q_new = -q_new
            out = (q_new if it == 0 else q_out.slerp(q_new, 0.5)).to_matrix()
        return out


def resolve_board(arm, board=None, height=1.1, idle="idle"):
    """The board actually used, in metres at final size and Rafi's root axes (+X forward, +Y left, +Z up).

    Returns a dict: anchor, normal (out of the slate toward Rafi), up, right (as Rafi sees it), and the
    stroke sizes, plus 'stance' (where his hips stand on the ground in the idle).
    """
    rig = _Rig(arm, height, idle)
    b = _board(rig, board)
    k = rig.k
    return {
        "anchor": tuple(round(c * k, 4) for c in b["anchor"]),
        "normal": tuple(round(c, 4) for c in b["n"]),
        "up": tuple(round(c, 4) for c in b["u"]),
        "right": tuple(round(c, 4) for c in b["r"]),
        "stance": tuple(round(c * k, 4) for c in rig.stance),
        "tray_top_height": round(_tray(b)["top"].z * k, 4),
        "chalk_in_tray": tuple(round(c * k, 4) for c in _tray(b)["centre"]),
        "spec": b["spec"],
    }


def chalk_in_hand(arm, height=1.1, idle="idle"):
    """The chalk's tip and axis (back end -> tip) in R_Hand's bone space, in the armature's units."""
    rig = _Rig(arm, height, idle)
    return tuple(rig.chalk_tip_local), tuple(rig.chalk_axis_local), CHALK["length"] / rig.k


def _board(rig, board):
    spec = dict(DEFAULT_BOARD)
    if board:
        unknown = set(board) - set(DEFAULT_BOARD)
        if unknown:
            raise ValueError("unknown board keys: %s" % ", ".join(sorted(unknown)))
        spec.update(board)
    k = rig.k
    base = rig.stance.copy() if spec["relative_to"] == "stance" else Vector((0, 0, 0))
    turn = math.radians(spec["turn"])
    tilt = math.radians(spec["tilt"])
    n_h = Vector((-math.cos(turn), math.sin(turn), 0.0))
    n = (n_h * math.cos(tilt) + Vector((0, 0, 1)) * math.sin(tilt)).normalized()
    u = (Vector((0, 0, 1)) * math.cos(tilt) - n_h * math.sin(tilt)).normalized()
    r = u.cross(n).normalized()
    anchor = base + Vector((spec["forward"], -spec["right"], 0.0)) / k + Vector((0, 0, spec["height"])) / k
    return {"anchor": anchor, "n": n, "u": u, "r": r, "spec": spec, "k": k}


def _on_board(b, p2, off=0.0):
    """Pose-space point at slate coordinates p2 (metres, right/up from the anchor), off metres toward Rafi."""
    k = b["k"]
    return b["anchor"] + (b["r"] * p2[0] + b["u"] * p2[1] + b["n"] * off) / k


def _tray(b):
    """The chalk standing in the tray, pose space: where it comes out of the tray's top, its tip (the bottom of
    its hole), its centre and the top's height. The chalk stands upright, tip down."""
    spec, k = b["spec"], b["k"]
    x, out = spec["chalk_spot"]
    top = _on_board(b, (x, spec["tray_top"]), out)
    tip = top - Vector((0.0, 0.0, spec["chalk_sunk"] / k))
    centre = tip + Vector((0.0, 0.0, 0.5 * CHALK["length"] / k))
    return {"top": top, "tip": tip, "centre": centre, "top_z": top.z}


# ---------------------------------------------------------------------------------------------- the timeline

class _Plan:
    """Everything that moves in one action, as functions of time (seconds).

    2026-11-02 (ruling H10): the hand takes the chalk out of the tray at the slate's foot on the way up and
    puts it back on the way down. Its four moves (idle -> tray, tray -> board, board -> tray, tray -> idle)
    follow smooth paths at a speed that peaks 40 % of the way through each (_early_peak), not halfway."""

    def __init__(self, rig, b, name, strokes, look_at, reach_scale=1.0, return_scale=1.0):
        self.rig, self.b, self.name, self.strokes = rig, b, name, strokes
        T = TIMING
        k = rig.k
        self.k = k
        self.anchor_pose = b["anchor"]
        self.scales = (reach_scale, return_scale)

        def whole(s, scale):  # a longer way (a board far from the idle hand) takes whole frames longer (30 fps)
            return math.ceil(s * scale * 30.0 - 1e-6) / 30.0 if scale > 1.0 else s

        self.t_reach0 = T["reach_start"]
        self.t_tray0 = self.t_reach0 + whole(T["to_tray"], reach_scale)   # the hand reaches the chalk in the tray
        self.t_up0 = self.t_tray0 + T["pick"]                              # and lifts it out
        t = self.t_up0 + whole(T["up"], reach_scale)
        self.t_touch0 = t
        self.touch, self.lift = [], []
        self.segments = []  # (t0, t1, kind, data)
        for i, s in enumerate(strokes):
            self.touch.append(t)
            t0 = t + T["land"]
            self.segments.append((t, t0, "rest", s.start))
            self.segments.append((t0, t0 + s.duration, "stroke", s))
            t = t0 + s.duration + T["settle"]
            self.segments.append((t0 + s.duration, t, "rest", s.end))
            self.lift.append(t)
            if i + 1 < len(strokes):
                self.segments.append((t, t + T["between"], "hop", (s.end, strokes[i + 1].start)))
                t += T["between"]
        self.t_lift = t
        self.t_hold = t + T["lift"]
        down, back = whole(T["down"], return_scale), whole(T["back"], return_scale)
        end = self.t_hold + T["hold"] + down + T["put"] + back + T["release"]
        step = 1.0 / 6.0  # whole frames at both 24 and 30 fps
        end_r = math.ceil(end / step - 1e-6) * step
        self.t_return = self.t_hold + T["hold"] + (end_r - end)   # the hand sets off down to the tray
        self.t_tray1 = self.t_return + down                        # the chalk is back in its hole
        self.t_back0 = self.t_tray1 + T["put"]                     # the hand leaves it
        self.t_end = end_r
        self.t_release = end_r - T["release"]
        self.look_at = look_at
        self.elbow_writing = Vector(ELBOW_DIRECTION).normalized()
        self._shoulders = {}
        self.wrist_eased = 0.0  # the most the wrist limits turned the hand away from WRITING_HAND (degrees)
        # fixed points
        pose0 = rig.fk(rig.base)
        self.wrist0 = pose0["R_Hand"].translation.copy()
        self.q0 = pose0["R_Hand"].to_3x3().normalized().to_quaternion()
        last = strokes[-1]
        d2 = last.direction_at_end()
        self.lift_tip = _on_board(b, (last.end.x + 0.015 * d2.x, last.end.y + 0.015 * d2.y), 0.035)
        self.hold_tip = _on_board(b, (last.end.x + 0.02 * d2.x, last.end.y + 0.02 * d2.y), 0.045)
        self.first_tip = _on_board(b, strokes[0].start)
        tray = _tray(b)
        self.tray_tip, self.tray_centre, self.tray_top_z = tray["tip"], tray["centre"], tray["top_z"]
        # a board out of easy reach: lean in further (far or low), bend the knees (low) or lift the shoulder
        # (high); too close: stand up straighter. Each step must also keep his head clear of the slate. The
        # default board needs none of it.
        self.lean_extra = self.clav_extra = self.crouch = 0.0
        self._shoulders = {}
        need = self._reach_need()
        assist = REACH_ASSIST
        for _ in range(40):
            if need <= 1e-6:
                break
            now = (self.lean_extra, self.clav_extra, self.crouch)
            lean, clav, crouch = now
            best = None
            for cand in ((min(assist["lean_in"], lean + 3.0), clav, crouch),
                         (max(-assist["stand_up"], lean - 2.0), clav, crouch),
                         (lean, min(assist["shoulder_lift"], clav + 4.0), crouch),
                         (lean, max(0.0, clav - 4.0), crouch),
                         (lean, clav, min(assist["crouch"], crouch + 0.01)),
                         (lean, clav, max(0.0, crouch - 0.01))):
                if cand == now:
                    continue
                self.lean_extra, self.clav_extra, self.crouch = cand
                self._shoulders = {}
                r = self._reach_need()
                if best is None or r < best[1]:
                    best = (cand, r)
            if best is None or best[1] >= need - 1e-6:
                self.lean_extra, self.clav_extra, self.crouch = now  # nothing helps any more
                break
            (self.lean_extra, self.clav_extra, self.crouch), need = best
        self._shoulders = {}
        self.wrist_eased = 0.0
        self.rot_first = self.writing_rot(strokes[0].start, self.t_touch0)
        # the chalk's end is a disc: its rim, not its centre, meets the slate (contact-r3-6)
        self.first_tip = _on_board(b, strokes[0].start, self.rim_off(self.rot_first))
        self.end_off = self.rim_off(self.writing_rot(last.end, self.t_lift))
        self.rot_hold = self.after_rot(self.t_return)  # the turn the hand comes back down from
        self.q_first = self.rot_first.to_quaternion()
        if self.q_first.dot(self.q0) < 0:
            self.q_first = -self.q_first
        self.q_last = self.rot_hold.to_quaternion()
        if self.q_last.dot(self.q0) < 0:
            self.q_last = -self.q_last
        self.contact_wrist = rig.wrist_for_tip(self.first_tip, self.rot_first)
        self.hold_wrist = rig.wrist_for_tip(self.hold_tip, self.rot_hold)
        # a tray out of easy reach: he bends toward it at the hips and knees, only as far as needed, keeping his
        # upright head HEAD_CLEARANCE's first number off the slate (the knees take over where the hips would
        # bring it nearer); with none enough, the one nearest to it
        self.tray_bend = self.tray_crouch = 0.0
        best = None
        for crouch in (0.0, 0.01, 0.02, TRAY_BEND[1]):
            for bend in range(0, int(TRAY_BEND[0]) + 1, 2):
                self.tray_bend, self.tray_crouch = float(bend), crouch
                self._shoulders = {}
                reach = self._pick_turn()[1]["reach"]
                head = min(self.head_upright_at(self.t_tray0), self.head_upright_at(self.t_tray1))
                short = max(0.0, reach - PICK_REACH) * 10.0 + max(0.0, HEAD_CLEARANCE[0] - head) * 100.0
                effort = (bend / TRAY_BEND[0]) ** 2 + (crouch / TRAY_BEND[1]) ** 2
                key = (short > 1e-9, short, effort)
                if best is None or key < best[0]:
                    best = (key, (float(bend), crouch))
        self.tray_bend, self.tray_crouch = best[1]
        self._shoulders = {}
        self.rot_pick, self.pick_check = self._pick_turn()
        self.q_pick = self.rot_pick.to_quaternion()
        if self.q_pick.dot(self.q0) < 0:
            self.q_pick = -self.q_pick
        self.pick_wrist = rig.wrist_for_tip(self.tray_tip, self.rot_pick)
        self._make_moves()
        self.path_push = self._clear_paths()

    def rim_off(self, rot):
        """How far in front of the slate the chalk's tip point stays so its end's rim just meets the surface
        (the end is a disc CHALK_RADIUS across, the chalk leaning off square), metres at final size."""
        a = self.rig.chalk_dir(rot).angle(-self.b["n"], 0.0)
        return CHALK_RADIUS * math.sin(min(a, 0.5 * math.pi)) + CHALK_RIM_GAP

    def bend_dir(self, pole):
        """Where the elbow bends at pole progress 0 (the idle's way) to 1 (ELBOW_DIRECTION), as the bake's pole."""
        e0 = self.rig.elbow_idle
        return _q_part(e0.rotation_difference(self.elbow_writing), pole) @ e0

    def _angles_at(self, t, wrist, rot, pole):
        rig = self.rig
        sh = self.shoulder_at(t)
        return rig.arm_angles(sh, rig.elbow_for(sh, wrist, self.bend_dir(pole)), wrist, rot)

    def _pick_turn(self):
        """The hand's turn while it takes the chalk out of the tray and puts it back: the chalk upright in its
        hole, tip down, and the hand turned about it to whichever side keeps the wrist easiest (PICK_WRIST),
        the knuckle joints PICK_CLEAR off the slate and above the tray, and the turn up to the first stroke
        small. Returns (turn, dict of what it gives)."""
        rig, b, k = self.rig, self.b, self.k
        down = Vector((0.0, 0.0, -1.0))
        r1 = self.rot_first
        base = rig.chalk_dir(r1).rotation_difference(down).to_matrix() @ r1
        sh = self.shoulder_at(self.t_tray0)
        bend = self.bend_dir(1.0)
        arm_len = rig.upper_len + rig.fore_len
        lim = PICK_WRIST
        best = None
        for deg in range(-180, 180, 2):
            R = Matrix.Rotation(math.radians(deg), 3, "Z") @ base
            wr = rig.wrist_for_tip(self.tray_tip, R)
            el = rig.elbow_for(sh, wr, bend)
            elbow, flex, dev, pron = rig.arm_angles(sh, el, wr, R)
            cost = max(0.0, abs(flex) - lim["flexion"]) ** 2
            cost += max(0.0, dev - lim["radial"]) ** 2 + max(0.0, -dev - lim["ulnar"]) ** 2
            if pron is not None:
                cost += max(0.0, pron - lim["pronation"]) ** 2 + max(0.0, -pron - lim["supination"]) ** 2
            reach = (wr - sh).length / arm_len
            cost += 1.0e5 * max(0.0, reach - 0.95) ** 2
            kn = [wr + R @ p for p in rig.knuckles_local]
            gap_slate = min((p - b["anchor"]).dot(b["n"]) for p in kn) * k
            gap_tray = (min(p.z for p in kn) - self.tray_top_z) * k
            cost += 1.0e6 * (max(0.0, PICK_CLEAR - gap_slate) ** 2 + max(0.0, PICK_CLEAR - gap_tray) ** 2)
            turn = _angle_deg(R.to_quaternion(), self.q_first)
            cost += PICK_TURN_COST * turn * turn
            if best is None or cost < best[0]:
                best = (cost, R, dict(about=deg, flexion=flex, deviation=dev, pronation=pron, elbow=elbow,
                                      reach=reach, slate_mm=gap_slate * 1000, tray_mm=gap_tray * 1000,
                                      turn_up=turn))
        return best[1], best[2]

    # -- the four moves of the hand: to the tray, up to the board, down to the tray, back to the idle
    def _make_moves(self):
        b, k = self.b, self.k
        fwd = Vector((1, 0, 0))
        upz = Vector((0, 0, 1))
        out = Vector((0, -1, 0)) * (PATH["out"] / k)  # his right: the hand comes up off his thigh
        above = self.pick_wrist + upz * (PATH["tray_above"] / k)
        d = self.pick_wrist - self.wrist0
        M = {}
        # (no forward swing on the way to the low tray: it would bring the hand in under the tray's front)
        M["to_tray"] = dict(t=(self.t_reach0, self.t_tray0), q=(self.q0, self.q_pick), pole=(0.0, 1.0),
                            pts=[self.wrist0, self.wrist0 + d * PATH["reach_early"] + upz * (PATH["tray_rise"] / k)
                                 + out, above, self.pick_wrist])
        M["up"] = dict(t=(self.t_up0, self.t_touch0), q=(self.q_pick, self.q_first), pole=(1.0, 1.0),
                       pts=[self.pick_wrist, above, self.contact_wrist + b["n"] * (PATH["reach_approach"] / k),
                            self.contact_wrist])
        M["down"] = dict(t=(self.t_return, self.t_tray1), q=(self.q_last, self.q_pick), pole=(1.0, 1.0),
                         pts=[self.hold_wrist, self.hold_wrist + b["n"] * (PATH["return_leave"] / k), above,
                              self.pick_wrist])
        d = self.wrist0 - self.pick_wrist
        M["back"] = dict(t=(self.t_back0, self.t_release), q=(self.q_pick, self.q0), pole=(1.0, 0.0),
                         pts=[self.pick_wrist, above, self.wrist0 - d * PATH["return_late"]
                              + fwd * (PATH["return_forward"] / k) + out, self.wrist0])
        self.moves = M
        for name in M:
            self._fit_move(name)

    def _fit_move(self, name):
        """Arc-length table of a move's path, the stretch of it over which the hand turns (held still while the
        chalk is in or near its hole, or the pads round it), and its angles at both ends."""
        m = self.moves[name]
        p0, p1, p2, p3 = m["pts"]
        n = 96
        pts = [_bezier(p0, p1, p2, p3, i / n) for i in range(n + 1)]
        cum = [0.0]
        for i in range(n):
            cum.append(cum[-1] + (pts[i + 1] - pts[i]).length)
        m["cum"] = cum
        k = self.k
        out_m = self.b["spec"]["chalk_sunk"] + CHALK_CLEAR   # the wrist this far off its place at the tray: the
                                                             # chalk is out of its hole

        def scan(cond, rev=False):
            xs = [i / 200.0 for i in range(201)]
            for x in (reversed(xs) if rev else xs):
                if cond(x):
                    return x
            return 0.0 if not rev else 1.0

        # (2026-11-05, anat-r5-1) each turn takes the whole free stretch of its move, so the wrist turns no
        # faster than it must: to the tray and down to it, from the start until the hand is PICK_TURNED_M above
        # its place (it was done by 0.8 and 0.9 of that); up to the board, from the moment the chalk is out of
        # its hole to the stroke (it was done by 0.85 of the way)
        # "held": the stretch near the tray where the hand makes no turn of its own; "fixed": the part of it where
        # the hand also keeps its turn in space, because the chalk is in or near its hole (2026-11-05, anat-r5-1:
        # coming down onto the chalk and rising off it once it is back, the hand keeps its bend against the
        # forearm instead, which kept a turn in space bent the wrist 3-7 deg past the tray's own bend as the
        # forearm swung, 43 deg at f100 against 36 at the tray)
        if name == "to_tray":
            # turned well before the pads come down alongside the standing chalk
            x1 = scan(lambda x: (self._path_at(name, x) - self.pick_wrist).length * k < PICK_TURNED_M)
            m["turn"], m["pole_x"] = (0.0, x1), (0.0, max(0.3, 0.8 * x1))
            m["held"], m["fixed"] = (x1, 1.0), None
        elif name == "up":
            # the chalk comes straight up out of its hole before the hand turns toward the board
            x0 = scan(lambda x: (self._path_at(name, x) - self.pick_wrist).length * k > out_m)
            m["turn"], m["pole_x"] = (x0, 1.0), (0.0, 1.0)
            m["held"] = m["fixed"] = (0.0, x0)
        elif name == "down":
            # turned upright before the chalk comes down near the tray, and held so while it goes into its hole
            x1 = scan(lambda x: (self._path_at(name, x) - self.pick_wrist).length * k < PICK_TURNED_M)
            m["turn"], m["pole_x"] = (0.0, x1), (0.0, 1.0)
            m["held"] = m["fixed"] = (
                scan(lambda x: (self._path_at(name, x) - self.pick_wrist).length * k >= out_m, rev=True), 1.0)
        else:
            # the hand rises off the chalk (its pads slide up and off it) before it turns
            x0 = scan(lambda x: (self._path_at(name, x) - self.pick_wrist).length * k > PICK_TURNED_M)
            m["turn"], m["pole_x"] = (x0, 1.0), (x0, 1.0)
            m["held"], m["fixed"] = (0.0, x0), None
        qa, qb = m["q"]
        t0, t1 = m["t"]
        m["ends"] = [self._angles_at(t0, p0, qa.to_matrix(), m["pole"][0]),
                     self._angles_at(t1, p3, qb.to_matrix(), m["pole"][1])]
        # (2026-11-05, anat-r5-1) the free stretch (outside the hold at the tray) and the hand's turn against the
        # forearm at its two ends: move_hand blends that relative turn, so the wrist's bend goes from one end's
        # to the other's while the forearm swings, instead of the hand keeping a turn in space that the
        # swinging forearm bends the wrist against (the limp paw: 53 deg toward the palm at f33 between ends of
        # 37 and 5)
        fx = m["fixed"]
        xs, xe = (0.0, 1.0) if fx is None else ((fx[1], 1.0) if fx[0] <= 0.0 else (0.0, fx[0]))
        m["free"] = (xs, xe)
        ra = self._forearm_frame(name, xs).transposed() @ qa.to_matrix()
        rb = self._forearm_frame(name, xe).transposed() @ qb.to_matrix()
        qra, qrb = ra.to_quaternion(), rb.to_quaternion()
        if qra.dot(qrb) < 0.0:
            qrb = -qrb
        m["rel"] = (qra, qrb)

    def _pole_at(self, name, x):
        m = self.moves[name]
        pa, pb = m["pole"]
        px0, px1 = m["pole_x"]
        return pa + (pb - pa) * _minjerk((x - px0) / max(1e-6, px1 - px0))

    def _forearm_frame(self, name, x):
        """The right forearm's frame at fraction x of a move (2026-11-05, anat-r5-1): columns along it (elbow to
        wrist), toward the side the elbow bends from (as arm_angles' med) and their cross product, for the arm
        the IK makes there (the move's wrist, the shoulder at that time and the elbow's pole)."""
        m = self.moves[name]
        rig = self.rig
        w = self._path_at(name, x)
        t = m["t"][0] + x * (m["t"][1] - m["t"][0])
        sh = self.shoulder_at(t)
        el = rig.elbow_for(sh, w, self.bend_dir(self._pole_at(name, x)))
        a = w - el
        med = -(el - sh).cross(a)
        if a.length < 1e-9:
            return Matrix.Identity(3)
        a = a.normalized()
        med = med - a * med.dot(a)
        if med.length < 1e-6:
            med = Vector((0.0, 0.0, 1.0)) - a * a.z
            if med.length < 1e-6:
                med = Vector((0.0, 1.0, 0.0)) - a * a.y
        med = med.normalized()
        return Matrix((a, med, a.cross(med))).transposed()

    def _path_at(self, name, x):
        """The wrist at fraction x of a move's time: along its path at a speed that peaks 40 % of the way."""
        m = self.moves[name]
        cum = m["cum"]
        L = _early_peak(x) * cum[-1]
        n = len(cum) - 1
        lo, hi = 0, n
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if cum[mid] <= L:
                lo = mid
            else:
                hi = mid
        span = cum[hi] - cum[lo]
        u = (lo + (0.0 if span <= 0 else (L - cum[lo]) / span)) / n
        p0, p1, p2, p3 = m["pts"]
        return _bezier(p0, p1, p2, p3, min(1.0, max(0.0, u)))

    def move_hand(self, name, x):
        """Wrist, hand turn and elbow-pole progress at fraction x of a move. The turn is a blend between its two
        ends, eased (about the wrist) inside WRIST_LIMITS where the blend would bend the wrist further than both
        ends do; it is held exactly while the chalk is in or near the tray's hole. (2026-11-05, anat-r5-1) The
        blend is of the hand's turn against the forearm (_forearm_frame, _fit_move's rel), not in space: the
        hand moves with the swinging forearm, the wrist's bend going smoothly from one end's to the other's."""
        m = self.moves[name]
        w = self._path_at(name, x)
        qa, qb = m["q"]
        x0, x1 = m["turn"]
        # (2026-11-05, anat-r5-1) a smoothstep (its speed peaks at 1.5 times its mean, a minimum jerk's at 1.875):
        # the turns span whole free stretches now, which start and end on a hand held still in space
        f = _smooth01((x - x0) / (x1 - x0)) if x1 > x0 else (1.0 if x >= x1 else 0.0)
        pole = self._pole_at(name, x)
        xs, xe = m["free"]
        if x <= xs:
            rot = qa.to_matrix()
        elif x >= xe:
            rot = qb.to_matrix()
        else:
            ra, rb = m["rel"]
            rot = self._forearm_frame(name, x) @ ra.slerp(rb, f).to_matrix()
        h0, h1 = m["held"]
        if 0.0 < x < 1.0 and not (h0 <= x <= h1):
            rig = self.rig
            t = m["t"][0] + x * (m["t"][1] - m["t"][0])
            sh = self.shoulder_at(t)
            el = rig.elbow_for(sh, w, self.bend_dir(pole))
            rot = rig.ease_turn(rot, sh, el, w, _widened(m["ends"], x))
        return w, rot, pole

    # the writing hand's orientation for a chalk tip at slate point p2 (and small wrist changes with it)
    def hand_rot(self, p2):
        b = self.b
        up = WRITING_HAND["up"] + 60.0 * (p2[1] - 0.0)  # fingers tip up a little more for higher points
        left = WRITING_HAND["left"] - 50.0 * p2[0]  # and point more to his right for points on his right
        up, left = math.radians(up), math.radians(left)
        along = (-b["n"] * (math.cos(up) * math.cos(left)) + b["u"] * math.sin(up)
                 - b["r"] * (math.cos(up) * math.sin(left)))
        return self.rig.hand_rotation(along, -b["u"] - b["n"] * 0.15, WRITING_HAND["roll"])

    def writing_rot(self, p2, t):
        """The hand's turn for the chalk tip at slate point p2 at time t: hand_rot's, kept inside WRIST_LIMITS
        for the arm the IK makes at that moment (with the default board it is hand_rot's own)."""
        rot = self.hand_rot(p2)
        out = self.rig.limit_wrist(rot, _on_board(self.b, p2), self.shoulder_at(t), self.elbow_writing)
        self.wrist_eased = max(self.wrist_eased, _angle_deg(rot.to_quaternion(), out.to_quaternion()))
        return out

    def after_rot(self, t, tip=None):
        """The hand's turn after the last stroke (t_lift..t_return): the last stroke's own, kept inside
        WRIST_LIMITS while the arm lifts the chalk off and holds it there."""
        rot = self.hand_rot(self.strokes[-1].end)
        out = self.rig.limit_wrist(rot, self.after_tip(t) if tip is None else tip, self.shoulder_at(t),
                                   self.elbow_writing)
        self.wrist_eased = max(self.wrist_eased, _angle_deg(rot.to_quaternion(), out.to_quaternion()))
        return out

    def _reach_need(self):
        """How far the board is from easy, in metres at final size (0 when it is easy): how far the drawing
        wrist has to go past a comfortable reach from the shoulder (95 % of the arm's length) or come nearer to
        it than half the arm's length, plus how far his head, held upright, comes nearer the slate than the
        first HEAD_CLEARANCE number while he draws and looks at the result (so a bow toward the chalk stays
        possible), plus four times more for every millimetre it comes within 5 mm of the second."""
        rig = self.rig
        arm_len = rig.upper_len + rig.fore_len
        worst = -math.inf
        head = math.inf
        n = max(2, int(math.ceil((self.t_lift - self.t_touch0) * 30.0)))
        for i in range(n + 1):
            t = self.t_touch0 + (self.t_lift - self.t_touch0) * i / n
            tip, rot, _ = self.tip_and_rot(t)
            d = (rig.wrist_for_tip(tip, rot) - self.shoulder_at(t)).length
            worst = max(worst, d - 0.95 * arm_len, 0.5 * arm_len - d)
            head = min(head, self.head_upright_at(t))
        m = max(1, int(math.ceil((self.t_return - self.t_lift) * 30.0)))
        for i in range(1, m + 1):
            head = min(head, self.head_upright_at(self.t_lift + (self.t_return - self.t_lift) * i / m))
        return (max(0.0, worst * self.k) + max(0.0, HEAD_CLEARANCE[0] - head)
                + 4.0 * max(0.0, HEAD_CLEARANCE[1] + 0.005 - head))

    def _body_at(self, t):
        """(right shoulder joint, upright head's clearance to the slate in metres) at time t, cached."""
        key = round(t, 6)
        got = self._shoulders.get(key)
        if got is None:
            st = self.body_state(t)
            st["left_swing"] = None
            _, pose = _body(self.rig, self, st, t, with_head=False)
            got = (pose["R_Upperarm"].translation.copy(), self.rig.head_clearance(pose, self.b))
            self._shoulders[key] = got
        return got

    def shoulder_at(self, t):
        """The right shoulder joint at time t (pose space). The body's motion does not depend on the hand's turn."""
        return self._body_at(t)[0]

    def head_upright_at(self, t):
        """How far his head would be in front of the slate's plane at time t without its bow (metres)."""
        return self._body_at(t)[1]

    def tip_and_rot(self, t, with_rot=True):
        """Chalk tip (pose space), hand rotation (None unless with_rot) and whether the chalk is on the board,
        for the drawing phases (t_touch0..t_lift). On the board the tip point stays rim_off in front of the
        slate, so the rim of the chalk's end, not its centre, touches it."""
        for (t0, t1, kind, data) in self.segments:
            if t0 - 1e-9 <= t <= t1 + 1e-9:
                if kind in ("rest", "stroke"):
                    p2 = data if kind == "rest" else data.at(t - t0)
                    if not with_rot:
                        return _on_board(self.b, p2), None, True
                    rot = self.writing_rot(p2, t)
                    return _on_board(self.b, p2, self.rim_off(rot)), rot, True
                if kind == "hop":
                    a, c = data
                    u = (t - t0) / (t1 - t0)
                    # over toward the next stroke, a short stop just above its start, then down onto it
                    p_a, p_b, s_b = HOP_PAUSE
                    if u < p_a:
                        s = s_b * _minjerk(u / p_a)
                    elif u < p_b:
                        s = s_b
                    else:
                        s = s_b + (1.0 - s_b) * _minjerk((u - p_b) / (1.0 - p_b))
                    ra = self.writing_rot(a, t0) if with_rot else None
                    rc = self.writing_rot(c, t1) if with_rot else None
                    pa = _on_board(self.b, a, self.rim_off(ra) if with_rot else 0.0)
                    pc = _on_board(self.b, c, self.rim_off(rc) if with_rot else 0.0)
                    lift = 0.012 / self.k
                    p = _bezier(pa, pa + self.b["n"] * lift, pc + self.b["n"] * lift, pc, s)
                    rot = None
                    if with_rot:
                        qa, qc = ra.to_quaternion(), rc.to_quaternion()
                        if qc.dot(qa) < 0:
                            qc = -qc
                        rot = qa.slerp(qc, s).to_matrix()
                    return p, rot, (s <= 0.0 or s >= 1.0)
        return None, None, False

    def after_tip(self, t):
        """The chalk tip after the last stroke: it lifts off and follows through (t_lift..t_hold), then drifts a
        little further off while Rafi looks at what he drew (t_hold..t_return)."""
        b, k = self.b, self.k
        if t <= self.t_hold:
            s = _minjerk((t - self.t_lift) / (self.t_hold - self.t_lift))
            p_end = _on_board(b, self.strokes[-1].end, getattr(self, "end_off", 0.0))
            return _bezier(p_end, p_end + b["n"] * (0.02 / k), self.lift_tip - b["n"] * (0.005 / k), self.lift_tip, s)
        s = _smooth01((t - self.t_hold) / max(1e-6, self.t_return - self.t_hold))
        return self.lift_tip.lerp(self.hold_tip, s)

    def body_state(self, t):
        """What the body follows at time t: how far the arm is raised toward the board (0 at the idle, 1
        drawing), where the head looks (the chalk in the tray while he takes it and puts it back), the
        weights of the body, head and legs, and the drawing effort."""
        st = {}
        if t < self.t_touch0:
            x = max(0.0, (t - self.t_reach0) / (self.t_touch0 - self.t_reach0))
            st["arm"] = _minjerk(x)
            st["look"] = self.tray_centre if t < self.t_up0 + 0.05 else self.first_tip
        elif t <= self.t_lift:
            st["arm"] = 1.0
            st["look"] = self.tip_and_rot(t, with_rot=False)[0]
        elif t <= self.t_hold:
            st["arm"] = 1.0
            st["look"] = self.after_tip(t)
        elif t <= self.t_return:
            st["arm"] = 1.0
            st["look"] = self.look_at
        else:
            x = min(1.0, (t - self.t_return) / max(1e-6, self.t_release - self.t_return))
            st["arm"] = 1.0 - _minjerk(x)
            st["look"] = self.tray_centre if t < self.t_back0 else self.look_at
        st["w_body"] = _ramp(t, 0.0, self.t_tray0 + 0.05) * (1.0 - _ramp(t, self.t_back0, self.t_end))
        st["w_head"] = _ramp(t, 0.0, self.t_tray0 - 0.12) * (1.0 - _ramp(t, self.t_back0 + 0.15, self.t_end))
        # bent toward the tray while the hand takes the chalk and puts it back, eased in and out over the moves
        a0, a1 = self.t_reach0 + 0.35 * (self.t_tray0 - self.t_reach0), self.t_tray0
        b0, b1 = self.t_up0, self.t_up0 + 0.6 * (self.t_touch0 - self.t_up0)
        c0, c1 = self.t_return + 0.35 * (self.t_tray1 - self.t_return), self.t_tray1
        d0, d1 = self.t_back0, self.t_back0 + 0.6 * (self.t_release - self.t_back0)
        st["w_tray"] = max(_ramp(t, a0, a1) * (1.0 - _ramp(t, b0, b1)), _ramp(t, c0, c1) * (1.0 - _ramp(t, d0, d1)))
        # the legs' IK takes over from the idle's own leg pose (which it matches within 0.05 mm) within the first
        # frame, before the hips have moved a tenth of a millimetre, and hands back in the last one, so the feet
        # stay put while the body moves
        st["w_leg"] = _smooth01(st["w_body"] / 0.001)
        # effort: a little extra lean and head tilt while the chalk is on the board, eased in and out
        st["effort"] = _ramp(t, self.touch[0] - 0.10, self.touch[0] + 0.20) * (
            1.0 - _ramp(t, self.t_lift - 0.05, self.t_lift + 0.30))
        return st

    def state(self, t):
        """Targets and weights at time t. The IK holds the hand from the first frame to the last; it fades in
        and out only while its target sits exactly where the idle has the hand, so it adds no motion of its
        own. The hand's path, its turn and the elbow's direction each follow their own smooth timing; at the
        tray the hand holds still, the chalk upright in its hole, while the fingers close on it or let go."""
        rig = self.rig
        st = self.body_state(t)
        st["tip"], st["contact"], st["tray"] = None, False, False

        def move(name, t0, t1):
            x = min(1.0, max(0.0, (t - t0) / max(1e-6, t1 - t0)))
            st["wrist"], st["rot"], st["pole"] = self.move_hand(name, x)

        if t < self.t_tray0:
            move("to_tray", self.t_reach0, self.t_tray0)
        elif t < self.t_up0 or self.t_tray1 <= t < self.t_back0:
            st["wrist"], st["rot"], st["pole"] = self.pick_wrist, self.rot_pick, 1.0
            st["tip"], st["tray"] = self.tray_tip, True
        elif t < self.t_touch0:
            move("up", self.t_up0, self.t_touch0)
        elif t <= self.t_lift:
            tip, rot, contact = self.tip_and_rot(t)
            st["tip"], st["rot"], st["contact"] = tip, rot, contact
            st["wrist"] = rig.wrist_for_tip(tip, rot)
            st["pole"] = 1.0
        elif t <= self.t_return:
            tip = self.after_tip(t)
            rot = self.after_rot(t, tip)
            st["tip"], st["rot"] = tip, rot
            st["wrist"] = rig.wrist_for_tip(tip, rot)
            st["pole"] = 1.0
        elif t < self.t_tray1:
            move("down", self.t_return, self.t_tray1)
        else:
            move("back", self.t_back0, self.t_release)
        st["w_ik"] = _ramp(t, 0.0, self.t_reach0) * (1.0 - _ramp(t, self.t_release, self.t_end))
        st["w_hand"] = 1.0  # the hand's turn is always the target's (its target starts and ends on the idle's)
        return st

    def path_clearance(self, name):
        """Over a move: the chalk tip's and the knuckles' least distance in front of the slate's surface,
        metres (the knuckles away from the board end of the way up and down, its last or first tenth), and
        the most the tip and knuckles go below the tray's top while over it (the tip in its hole excepted)."""
        rig, b, k = self.rig, self.b, self.k
        tip_l, knuckles = rig.chalk_tip_local, rig.knuckles_local
        depth = b["spec"]["tray_depth"]
        d_tip = d_kn = math.inf
        sunk = 0.0
        for i in range(1, 80):
            x = i / 80.0
            w, m, _ = self.move_hand(name, x)
            tip = w + m @ tip_l
            d_tip = min(d_tip, (tip - b["anchor"]).dot(b["n"]) * k)
            board_end = (name == "up" and x > 0.9) or (name == "down" and x < 0.1)
            tray_end = (w - self.pick_wrist).length * k < PICK_TURNED_M + 0.01
            kns = [w + m @ p for p in knuckles]
            if not (board_end or tray_end):
                d_kn = min(d_kn, min((p - b["anchor"]).dot(b["n"]) for p in kns) * k)
            if tray_end:
                continue
            pts = kns + ([] if (tip - self.tray_tip).length * k < 0.03 else [tip])
            for p in pts:
                if (p - b["anchor"]).dot(b["n"]) * k < depth + 0.01:
                    sunk = max(sunk, (self.tray_top_z - p.z) * k + 0.01)
        return d_tip, d_kn, sunk

    def _clear_paths(self, knuckle_gap=0.02):
        """Push the way up and down out from the slate (along its normal) if the chalk tip would pass behind
        its surface or the knuckle joints come within knuckle_gap of it, and the moves to and from the tray up
        where the hand would dip into it. The default board needs none of it. Returns the pushes, metres."""
        pushed = {}
        for name in ("to_tray", "up", "down", "back"):
            pushed[name] = 0.0
            m = self.moves[name]
            for _ in range(15):
                d_tip, d_kn, sunk = self.path_clearance(name)
                deficit = max(-d_tip, knuckle_gap - d_kn) if name in ("up", "down") else 0.0
                if deficit > 0.0005:
                    step = self.b["n"] * ((deficit + 0.005) / self.k)
                    m["pts"][1], m["pts"][2] = m["pts"][1] + step, m["pts"][2] + step
                    pushed[name] += deficit + 0.005
                elif sunk > 0.0005:
                    step = Vector((0.0, 0.0, (sunk + 0.005) / self.k))
                    m["pts"][1], m["pts"][2] = m["pts"][1] + step, m["pts"][2] + step
                    pushed[name] += sunk + 0.005
                else:
                    break
                self._fit_move(name)
        return pushed


# ------------------------------------------------------------------------------------------------ the bake

class _Session:
    """Helper empties and constraints for one baking session; everything is removed on exit."""

    def __init__(self, rig):
        self.rig = rig

    def __enter__(self):
        rig = self.rig
        arm = rig.arm
        scene = rig.scene
        ad = arm.animation_data or arm.animation_data_create()
        self.saved_anim = (ad.action, getattr(ad, "action_slot", None), ad.use_nla)
        self.saved_basis = {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}
        self.saved_modes = {pb.name: pb.rotation_mode for pb in arm.pose.bones}
        self.saved_frame = (scene.frame_current, scene.frame_subframe)
        self.saved_pose_position = arm.data.pose_position
        ad.use_nla = False
        ad.action = None
        arm.data.pose_position = "POSE"
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"
        self.mods = []
        for o in _deformed_meshes(arm):
            for m in o.modifiers:
                if m.type == "ARMATURE" and m.object == arm and m.show_viewport:
                    m.show_viewport = False
                    self.mods.append(m)
        self.objects = []
        self.constraints = []
        P = arm.pose.bones
        self.saved_locks = {}
        for n in ("R_ForearmTwist01", "R_Forearm", "R_CalfTwist01", "R_Calf", "L_CalfTwist01", "L_Calf"):
            pb = P[n]
            self.saved_locks[n] = (pb.lock_ik_x, pb.lock_ik_y, pb.lock_ik_z)
        for n in ("R_ForearmTwist01", "R_CalfTwist01", "L_CalfTwist01"):
            P[n].lock_ik_x = P[n].lock_ik_y = P[n].lock_ik_z = True  # rigid: its tail is the wrist / ankle
        for n in ("R_Forearm", "R_Calf", "L_Calf"):
            P[n].lock_ik_y = True  # no twist along the forearm or shin

        def empty(name):
            o = bpy.data.objects.new(name, None)
            scene.collection.objects.link(o)
            self.objects.append(o)
            return o

        self.hand_ctrl = empty("_chalk_hand")
        self.elbow_pole = empty("_chalk_elbow_pole")
        c = P["R_ForearmTwist01"].constraints.new("IK")
        c.name = "_chalk_arm_ik"
        c.target = self.hand_ctrl
        c.pole_target = self.elbow_pole
        c.chain_count = 3
        c.use_tail = True
        c.use_stretch = False
        c.iterations = 500
        self.arm_ik = c
        self.constraints.append((P["R_ForearmTwist01"], c))
        c = P["R_Hand"].constraints.new("COPY_ROTATION")
        c.name = "_chalk_hand_rot"
        c.target = self.hand_ctrl
        c.target_space = "WORLD"
        c.owner_space = "WORLD"
        c.mix_mode = "REPLACE"
        self.hand_rot = c
        self.constraints.append((P["R_Hand"], c))
        self.legs = []
        for side in ("L", "R"):
            tgt = empty("_chalk_%s_foot" % side)
            pole = empty("_chalk_%s_knee_pole" % side)
            ik = P["%s_CalfTwist01" % side].constraints.new("IK")
            ik.name = "_chalk_%s_leg_ik" % side
            ik.target = tgt
            ik.pole_target = pole
            ik.chain_count = 3
            ik.use_tail = True
            ik.use_stretch = False
            ik.iterations = 500
            cr = P["%s_Foot" % side].constraints.new("COPY_ROTATION")
            cr.name = "_chalk_%s_foot_rot" % side
            cr.target = tgt
            cr.target_space = "WORLD"
            cr.owner_space = "WORLD"
            cr.mix_mode = "REPLACE"
            self.constraints += [(P["%s_CalfTwist01" % side], ik), (P["%s_Foot" % side], cr)]
            self.legs.append((side, tgt, pole, ik, cr))
        self._calibrate()
        return self

    def __exit__(self, *exc):
        rig = self.rig
        arm = rig.arm
        for pb, c in self.constraints:
            try:
                pb.constraints.remove(c)
            except Exception:
                pass
        for o in self.objects:
            bpy.data.objects.remove(o, do_unlink=True)
        P = arm.pose.bones
        for n, (x, y, z) in self.saved_locks.items():
            P[n].lock_ik_x, P[n].lock_ik_y, P[n].lock_ik_z = x, y, z
        for m in self.mods:
            m.show_viewport = True
        for pb in arm.pose.bones:
            pb.rotation_mode = self.saved_modes[pb.name]
            pb.matrix_basis = self.saved_basis[pb.name]
        ad = arm.animation_data
        ad.action = self.saved_anim[0]
        if self.saved_anim[0] is not None and self.saved_anim[1] is not None and hasattr(ad, "action_slot"):
            try:
                ad.action_slot = self.saved_anim[1]
            except Exception:
                pass
        ad.use_nla = self.saved_anim[2]
        arm.data.pose_position = self.saved_pose_position
        rig.scene.frame_set(self.saved_frame[0], subframe=self.saved_frame[1])
        bpy.context.view_layer.update()
        return False

    # -- helpers
    def world(self, p):
        return self.rig.arm.matrix_world @ p

    def place(self, obj, loc, rot=None):
        mw = self.rig.arm.matrix_world
        q = mw.to_3x3().normalized().to_quaternion() @ (rot.to_quaternion() if rot is not None else _q_identity())
        obj.matrix_world = Matrix.LocRotScale(mw @ loc, q, None)

    def apply_basis(self, basis):
        P = self.rig.arm.pose.bones
        for n, m in basis.items():
            P[n].matrix_basis = m

    def _bend_dir(self, root, mid, end):
        axis = (end - root).normalized()
        v = (mid - root) - axis * (mid - root).dot(axis)
        return v.normalized()

    def _calibrate(self):
        """Pick pole angles so each IK chain reproduces the idle's own elbow and knees at the start."""
        rig = self.rig
        pose = rig.fk(rig.base)
        self.apply_basis(rig.base)
        k = rig.k
        self.elbow_idle = self._bend_dir(pose["R_Upperarm"].translation, pose["R_Forearm"].translation,
                                         pose["R_Hand"].translation)
        self.place(self.hand_ctrl, pose["R_Hand"].translation, pose["R_Hand"].to_3x3())
        self.place(self.elbow_pole, pose["R_Upperarm"].translation + self.elbow_idle * (0.3 / k))
        self.arm_ik.influence = 1.0
        self.hand_rot.influence = 0.0
        for side, tgt, pole, ik, cr in self.legs:
            ik.influence = 0.0
            cr.influence = 0.0
        self.arm_ik.pole_angle = self._search(self.arm_ik, "R_Forearm", pose["R_Forearm"].translation)
        P = rig.arm.pose.bones
        self.arm_calib_error = max((P[n].matrix.translation - pose[n].translation).length
                                   for n in ("R_Forearm", "R_Hand"))
        self.knee_dirs = {}
        for side, tgt, pole, ik, cr in self.legs:
            hipj = pose["%s_Thigh" % side].translation
            knee = pose["%s_Calf" % side].translation
            ankle = pose["%s_Foot" % side].translation
            d = self._bend_dir(hipj, knee, ankle)
            self.knee_dirs[side] = d
            self.place(tgt, ankle, pose["%s_Foot" % side].to_3x3())
            self.place(pole, knee + d * (0.3 / k))
            ik.influence = 1.0
            ik.pole_angle = self._search(ik, "%s_Calf" % side, knee)
            cr.influence = 1.0
        self.arm_ik.influence = 0.0
        # how closely the calibrated chains reproduce the idle (armature units)
        bpy.context.view_layer.update()
        P = rig.arm.pose.bones
        self.calib_error = max((P[n].matrix.translation - pose[n].translation).length
                               for n in ("L_Calf", "R_Calf", "L_Foot", "R_Foot", "L_ToeBase", "R_ToeBase"))

    def _search(self, ik, mid_bone, want):
        P = self.rig.arm.pose.bones

        def err(a):
            ik.pole_angle = math.radians(a)
            bpy.context.view_layer.update()
            return (P[mid_bone].matrix.translation - want).length

        best = min(range(-180, 180, 10), key=err)
        for step in (1.0, 0.1):
            lo = best - 10 * step
            cands = [lo + i * step for i in range(21)]
            best = min(cands, key=err)
        ik.pole_angle = math.radians(best)
        return math.radians(best)


def _body(rig, plan, st, t, with_head=True):
    """The idle's first pose plus weight shift, lean and turn, shoulder, head, eyes and the loose left arm.
    with_head=False leaves the neck, head and eyes as the idle has them (nothing else depends on them)."""
    basis = {n: m.copy() for n, m in rig.base.items()}
    pose = rig.fk(basis)
    b = plan.b
    k = rig.k
    wb = st["w_body"]
    # weight toward the board: hips a little forward and to his right, knees soften (the lean below carries
    # most of the weight forward; hips pushed further forward would bring his big head too near the slate)
    toward = Vector((-b["n"].x, -b["n"].y, 0.0))
    if toward.length < 1e-6:
        toward = Vector((1, 0, 0))
    toward.normalize()
    side = Vector((b["r"].x, b["r"].y, 0.0)).normalized()
    # the knees soften a little more when he leans in further, and bend when the board is low (plan.crouch)
    wt = st.get("w_tray", 0.0)   # bending toward the tray (ruling H10), as far as plan.tray_bend says
    sink = 0.005 + 0.001 * max(0.0, plan.lean_extra) + plan.crouch + getattr(plan, "tray_crouch", 0.0) * wt
    shift = (toward * 0.012 + side * 0.008 + Vector((0, 0, -sink))) * (wb / k)
    rig.set_pose(basis, pose, "Hip", Matrix.Translation(shift) @ pose["Hip"])
    # turn toward the work (and a little toward the way the slate faces, if it is turned) and lean in
    chest = pose["Spine02"].translation
    aim = plan.anchor_pose - chest
    yaw_to = math.atan2(aim.y, aim.x)
    yaw_face = math.atan2(-b["n"].y, -b["n"].x) if (b["n"].x ** 2 + b["n"].y ** 2) > 1e-8 else 0.0
    yaw = max(-math.radians(14), min(math.radians(14), 0.45 * yaw_to + 0.3 * yaw_face)) * wb
    rig.rotate(basis, pose, "Hip", Quaternion((0, 0, 1), 0.3 * yaw))
    if getattr(plan, "tray_bend", 0.0) > 0.0 and wt > 0.0:
        # a tray out of easy reach: he bends forward at the hips to take the chalk and put it back
        rig.rotate(basis, pose, "Hip", Quaternion((0, 1, 0), math.radians(plan.tray_bend) * wt * wb))
    if plan.lean_extra > 0.0:
        # a far or low board: he bends forward at the hips (the legs' IK keeps the feet where they are)
        rig.rotate(basis, pose, "Hip", Quaternion((0, 1, 0), math.radians(plan.lean_extra) * wb))
    look_z = st["look"].z if st["look"] is not None else b["anchor"].z
    reach_low = max(0.0, min(1.0, ((b["anchor"].z - look_z) * k) / 0.12))
    lean = math.radians(6.0 + 1.5 * st["effort"] + 1.5 * reach_low + min(0.0, plan.lean_extra)) * wb  # eased
    side_bend = math.radians(1.5) * wb
    q_spine = Quaternion((0, 0, 1), 0.7 * yaw) @ Quaternion((0, 1, 0), lean) @ Quaternion((1, 0, 0), side_bend)
    for name, frac in (("Waist", 0.3), ("Spine01", 0.35), ("Spine02", 0.35)):
        rig.rotate(basis, pose, name, _q_part(q_spine, frac))
    # the right shoulder rises and comes forward with the arm
    fwd, _left, upv = rig.body_axes(pose)
    wi = st["arm"]
    rig.rotate(basis, pose, "R_Clavicle", Quaternion(upv, math.radians(6.0) * wi)
               @ Quaternion(fwd, -math.radians(9.0 + plan.clav_extra) * wi))
    # head and eyes on the chalk; the bow is eased back where it would bring the head too near the slate
    look = st["look"]
    wh = st["w_head"]
    st["head_eased"] = 0.0
    if with_head and look is not None and wh > 0:
        fwd_local = rig.rest["Head"].to_3x3().inverted() @ Vector((1, 0, 0))
        eyes = (pose["L_Eye"].translation + pose["R_Eye"].translation) / 2
        face = (pose["Head"].to_3x3() @ fwd_local).normalized()
        q_look = face.rotation_difference((look - eyes).normalized())

        def bow(frac):
            bs, ps = dict(basis), dict(pose)
            q = _q_part(q_look, frac)
            for name, f in (("NeckTwist01", 0.3), ("NeckTwist02", 0.25), ("Head", 0.45)):
                rig.rotate(bs, ps, name, _q_part(q, f))
            face2 = (ps["Head"].to_3x3() @ fwd_local).normalized()
            rig.rotate(bs, ps, "Head", Quaternion(face2, math.radians(4.0) * wh * st["effort"]))
            return bs, ps

        full = 0.9 * wh
        bs, ps = bow(full)
        c = rig.head_clearance(ps, b)
        knee, limit = HEAD_CLEARANCE
        if c < knee:
            bs0, ps0 = bow(0.0)
            c0 = rig.head_clearance(ps0, b)
            if c < c0:  # the bow brings the head nearer the slate: ease it
                top = min(knee, c0)  # the easing starts at the knee, or where the upright head already is
                span = top - limit
                frac = 0.0
                if span <= 0.0:
                    bs, ps = bs0, ps0  # already too near upright (the board is too close: see the warnings)
                else:
                    goal = top - span * math.tanh((top - c) / span)  # between c and top, never below limit
                    lo, hi = 0.0, full
                    for _ in range(16):
                        mid = 0.5 * (lo + hi)
                        bm, pm = bow(mid)
                        if rig.head_clearance(pm, b) > goal:
                            lo = mid
                        else:
                            hi = mid
                    bs, ps = bow(lo)
                    frac = lo
                st["head_eased"] = 1.0 - frac / full
        basis, pose = bs, ps
        for eye in ("L_Eye", "R_Eye"):
            e_local = rig.rest[eye].to_3x3().inverted() @ Vector((1, 0, 0))
            m = pose[eye]
            cur = (m.to_3x3() @ e_local).normalized()
            tgt = (look - m.translation).normalized()
            qe = cur.rotation_difference(tgt)
            ang = qe.angle
            if ang > math.radians(30):
                qe = _q_part(qe, math.radians(30) / ang)
            rig.rotate(basis, pose, eye, _q_part(qe, wh))
    # the relaxed left arm stays at his side: it turns about the shoulder so the hand moves with his hips
    # (worked out in _bake as st["left_swing"])
    swing = st.get("left_swing")
    if swing is not None:
        rig.rotate(basis, pose, "L_Upperarm", swing)
    return basis, pose


def _twist(parent_m, child_m, parent_rest, child_rest, axis):
    """Signed turn (radians) of a child bone against its parent, from their rest relation, about axis
    (pose space). Matrices are pose-space (or rest) bone matrices."""
    rest_rel = parent_rest.to_quaternion().inverted() @ child_rest.to_quaternion()
    pq = parent_m.to_quaternion()
    d = pq.inverted() @ child_m.to_quaternion() @ rest_rel.inverted()
    if d.w < 0:
        d = -d
    ax = (pq.inverted() @ axis).normalized()
    return 2.0 * math.atan2(Vector((d.x, d.y, d.z)).dot(ax), d.w)


def _forearm_turns(rig, pose):
    """(turn at the elbow, turn at the wrist) about the forearm's axis, radians, from rest."""
    axis = (pose["R_Hand"].translation - pose["R_Forearm"].translation).normalized()
    r = rig.rest
    return (_twist(pose["R_Upperarm"], pose["R_Forearm"], r["R_Upperarm"], r["R_Forearm"], axis),
            _twist(pose["R_Forearm"], pose["R_Hand"], r["R_Forearm"], r["R_Hand"], axis))


def _bake(rig, sess, plan):
    arm = rig.arm
    P = arm.pose.bones
    fps = rig.fps
    n_frames = int(round(plan.t_end * fps))
    frames = list(range(n_frames + 1))
    states = [plan.state(f / fps) for f in frames]
    # the head follows its target a moment late (critically damped)
    pos = None
    vel = Vector((0, 0, 0))
    omega = 2 * math.pi * 2.2
    dt = 1.0 / fps
    for st in states:
        target = st["look"]
        if pos is None:
            pos = target.copy()
        for _ in range(4):
            h = dt / 4
            acc_v = (target - pos) * (omega * omega) - vel * (2 * omega)
            vel = vel + acc_v * h
            pos = pos + vel * h
        st["look"] = pos.copy()
    # the relaxed left arm: first the body alone; then the arm turns about the shoulder so the left hand keeps
    # the place the idle gives it beside his left thigh (the thigh as the legs' IK leaves it). Carried by the
    # shoulder alone, the lean, the weight shift and the softened knees would take the hand forward and
    # inward, about 1 cm deeper into the thigh of his overalls than the idle has it.
    pose0 = rig.fk(rig.base)
    knuckle_in_thigh0 = pose0["L_Thigh"].inverted() @ pose0["L_Mid1"].translation
    swings = []
    sess.arm_ik.influence = 0.0
    sess.hand_rot.influence = 0.0
    for f, st in zip(frames, states):
        st["left_swing"] = None
        basis, pose = _body(rig, plan, st, f / fps, with_head=False)
        sess.apply_basis(basis)
        for _side, _tgt, _pole, ik, cr in sess.legs:
            ik.influence = st["w_leg"]
            cr.influence = st["w_leg"]
        bpy.context.view_layer.update()
        want = P["L_Thigh"].matrix @ knuckle_in_thigh0
        sh = pose["L_Upperarm"].translation
        swings.append((pose["L_Mid1"].translation - sh).normalized().rotation_difference((want - sh).normalized()))
    turn_e0, _ = _forearm_turns(rig, pose0)
    samples = []
    reach_err = 0.0
    b = plan.b
    # what the baked arm does, for the report and the warnings
    check = {"flexion": 0.0, "extension": 0.0, "radial": 0.0, "ulnar": 0.0, "pronation": 0.0, "supination": 0.0,
             "elbow_model_mm": 0.0, "tip_behind_mm": 0.0, "knuckles_mm": math.inf, "chalk_off_square": 0.0,
             "elbow_max": 0.0, "arm_speed": 0.0, "reach_speed": 0.0, "return_speed": 0.0,
             "head_mm": math.inf, "head_eased": 0.0, "tray_mm": 0.0, "wrist_step_reach": 0.0,
             "wrist_step_return": 0.0}
    worst_t = {}
    prev_q = None
    prev_w = None

    def note(key, value, t):
        if value > check[key]:
            check[key] = value
            worst_t[key] = t

    for i, f in enumerate(frames):
        t = f / fps
        st = states[i]
        st["left_swing"] = swings[i] if 0 < f < n_frames else None
        basis, pose = _body(rig, plan, st, t)
        check["head_mm"] = min(check["head_mm"], rig.head_clearance(pose, b) * 1000)
        note("head_eased", st["head_eased"], t)
        sess.apply_basis(basis)
        # right arm IK target and pole (the elbow swings from where the idle has it to its drawing direction)
        sess.place(sess.hand_ctrl, st["wrist"], st["rot"])
        shoulder = pose["R_Upperarm"].translation
        bend = plan.bend_dir(st["pole"])
        sess.place(sess.elbow_pole, shoulder + bend * (0.3 / rig.k))
        sess.arm_ik.influence = st["w_ik"]
        sess.hand_rot.influence = st["w_hand"]
        for _side, _tgt, _pole, ik, cr in sess.legs:
            ik.influence = st["w_leg"]
            cr.influence = st["w_leg"]
        bpy.context.view_layer.update()
        hand_m = P["R_Hand"].matrix
        tip_now = (hand_m @ rig.chalk_tip_local.to_4d()).to_3d()
        if st["contact"] and st["tip"] is not None:
            reach_err = max(reach_err, (tip_now - st["tip"]).length * rig.k)
        if st.get("tray"):
            check["tray_mm"] = max(check["tray_mm"], (tip_now - st["tip"]).length * rig.k * 1000)
        sh, el, wr = (P[n].matrix.translation.copy() for n in ("R_Upperarm", "R_Forearm", "R_Hand"))
        hand_rot = hand_m.to_3x3().normalized()
        quats = [P[n].matrix.to_quaternion() for n in ("R_Upperarm", "R_Forearm", "R_Hand")]
        if prev_q is not None:
            speed = max(_angle_deg(a, c) for a, c in zip(prev_q, quats)) * fps
            note("arm_speed", speed, t)
            if t <= plan.t_touch0:
                note("reach_speed", speed, t)
            elif t >= plan.t_return:
                note("return_speed", speed, t)
        prev_q = quats
        elbow_bend, flex, dev, pron = rig.arm_angles(sh, el, wr, hand_rot)
        if prev_w is not None:   # (2026-11-05, anat-r5-1) the wrist's bend from one frame to the next
            step_w = max(abs(flex - prev_w[0]), abs(dev - prev_w[1])) * 30.0 / fps
            if t <= plan.t_touch0:
                note("wrist_step_reach", step_w, t)
            elif t >= plan.t_return:
                note("wrist_step_return", step_w, t)
        prev_w = (flex, dev)
        note("flexion", flex, t)
        note("extension", -flex, t)
        note("radial", dev, t)
        note("ulnar", -dev, t)
        note("elbow_max", elbow_bend, t)
        if pron is not None:
            note("pronation", pron, t)
            note("supination", -pron, t)
        if not st["contact"]:
            note("tip_behind_mm", -(tip_now - b["anchor"]).dot(b["n"]) * rig.k * 1000, t)
        else:
            kn = min((hand_m @ p.to_4d()).to_3d().dot(b["n"]) - b["anchor"].dot(b["n"]) for p in rig.knuckles_local)
            check["knuckles_mm"] = min(check["knuckles_mm"], kn * rig.k * 1000)
            note("chalk_off_square", math.degrees(rig.chalk_dir(hand_rot).angle(-b["n"])), t)
        if st["w_ik"] >= 0.999 and 0 < f < n_frames:
            # the two-bone model the wrist limits use, against the real IK elbow
            note("elbow_model_mm", (rig.elbow_for(sh, wr, bend) - el).length * rig.k * 1000, t)
        if f == 0 or f == n_frames:
            local = {n: rig.base[n].copy() for n in rig.keyed}
        else:
            local = {n: arm.convert_space(pose_bone=P[n], matrix=P[n].matrix, from_space="POSE", to_space="LOCAL")
                     for n in rig.keyed}
            # carry part of the forearm's turn on the forearm bone (about its own axis) instead of the wrist;
            # the hand keeps exactly the same place and turn
            m = {n: P[n].matrix.copy() for n in ("R_Upperarm", "R_Forearm", "R_Hand")}
            turn_e, turn_w = _forearm_turns(rig, m)
            want_e = turn_e0 + (FOREARM_SHARE * (turn_e + turn_w) - turn_e0) * st["pole"]
            delta = want_e - turn_e
            if abs(delta) > 1e-7:
                elbow = m["R_Forearm"].translation
                axis = (m["R_Hand"].translation - elbow).normalized()
                spin = Matrix.Translation(elbow) @ Matrix.Rotation(delta, 4, axis) @ Matrix.Translation(-elbow)
                fa = spin @ m["R_Forearm"]
                local["R_Forearm"] = (m["R_Upperarm"] @ rig.rel["R_Forearm"]).inverted() @ fa
                local["R_Hand"] = (fa @ rig.rel["R_Hand"]).inverted() @ m["R_Hand"]
        samples.append(local)
    check["worst_t"] = worst_t
    return frames, samples, reach_err, check


def _warnings(name, plan, reach_err, check):
    """Plain-words warnings when a baked gesture leaves what a child's arm does (a board a caller moved can
    cause them; the default board gives none)."""
    out = []
    lim = WRIST_LIMITS
    words = {"flexion": "bent toward the palm", "extension": "bent back", "radial": "bent toward the thumb",
             "ulnar": "bent toward the little finger", "pronation": "forearm turned palm-down",
             "supination": "forearm turned palm-up"}
    for key, text in words.items():
        if check[key] > lim[key][1] + 3.0:
            out.append("wrist %s %.0f deg at %.2f s (limit about %.0f)" % (text, check[key], check["worst_t"][key],
                                                                         lim[key][1]))
    if reach_err > 0.002:
        out.append("the chalk misses its stroke by up to %.0f mm: the board is out of Rafi's reach" % (
            reach_err * 1000))
    if check["tray_mm"] > 2.0:
        out.append("the hand misses the chalk in the tray by up to %.0f mm: the tray is out of Rafi's reach" %
                   check["tray_mm"])
    pc = plan.pick_check
    if pc["slate_mm"] < PICK_CLEAR * 1000 - 1.0 or pc["tray_mm"] < PICK_CLEAR * 1000 - 1.0:
        out.append("taking the chalk from the tray, the knuckle joints come within %.0f mm of the slate and %.0f mm "
                   "of the tray" % (pc["slate_mm"], pc["tray_mm"]))
    if check["tip_behind_mm"] > 0.5:
        out.append("the chalk tip goes %.0f mm behind the slate's surface off the strokes at %.2f s" % (
            check["tip_behind_mm"], check["worst_t"]["tip_behind_mm"]))
    if check["knuckles_mm"] < 20.0:
        out.append("the knuckle joints come within %.0f mm of the slate while drawing" % check["knuckles_mm"])
    if check["chalk_off_square"] > 60.0:
        out.append("the chalk meets the slate %.0f deg off square" % check["chalk_off_square"])
    if check["elbow_max"] > 140.0:
        out.append("the elbow bends %.0f deg: the board is too close" % check["elbow_max"])
    if check["arm_speed"] > 700.0:
        out.append("the arm whips round at %.0f deg/s at %.2f s" % (check["arm_speed"], check["worst_t"]["arm_speed"]))
    if check["head_mm"] < HEAD_CLEARANCE[1] * 1000.0 - 5.0:
        out.append("the head comes within %.0f mm of the slate's plane: the board is too close or too low" %
                   check["head_mm"])
    return ["CHALK WARNING %s: %s" % (name, w) for w in out]


def _write_action(rig, name, frames, samples, plan):
    arm = rig.arm
    ad = arm.animation_data
    prev = (ad.action, getattr(ad, "action_slot", None))
    old = bpy.data.actions.get(name)
    if old is not None:
        old.name = name + ".old"
    act = bpy.data.actions.new(name)
    ad.action = act
    for n in rig.keyed:
        locs, quats, scales = [], [], []
        last = None
        for smp in samples:
            loc, rot, sca = smp[n].decompose()
            if last is not None and rot.dot(last) < 0:
                rot = -rot
            last = rot
            locs.append(loc)
            quats.append(rot)
            scales.append(sca)
        base = 'pose.bones["%s"]' % n
        for path, vals, width in (("location", locs, 3), ("rotation_quaternion", quats, 4), ("scale", scales, 3)):
            for i in range(width):
                fc = act.fcurve_ensure_for_datablock(arm, "%s.%s" % (base, path), index=i, group_name=n)
                kp = fc.keyframe_points
                kp.add(len(frames))
                co = []
                for fr, v in zip(frames, vals):
                    co += [float(fr), v[i]]
                kp.foreach_set("co", co)
                for key in kp:
                    key.interpolation = "LINEAR"
                fc.update()
    fps = rig.fps
    T = TIMING
    act["chalk_touch_s"] = [round(x, 4) for x in plan.touch]
    act["chalk_lift_s"] = [round(x, 4) for x in plan.lift]
    closed = plan.t_tray0 + T["pinch_close"][1]
    act["chalk_show_s"] = round(closed - T["show_early"], 4)   # from the tray into the hand
    act["chalk_hide_s"] = round(plan.t_tray1, 4)                # back into the tray
    act["chalk_pinch_s"] = [round(plan.t_tray0 + T["pinch_close"][0], 4), round(closed, 4),
                            round(plan.t_tray1 + T["pinch_open"][0], 4), round(plan.t_tray1 + T["pinch_open"][1], 4)]
    act["chalk_tray_s"] = [round(plan.t_tray0, 4), round(plan.t_up0, 4), round(plan.t_tray1, 4), round(plan.t_back0, 4)]
    act["chalk_tray_m"] = [round(c * rig.k, 4) for c in plan.tray_centre]
    # (2026-11-05, contact-r5-1) the tray block: its top's middle at the slate's face, the slate's normal (toward
    # Rafi), up and right, then width, depth (out from the slate), thickness, the hole's centre on the top and its
    # radius (metres, root axes, as chalk_tray_m)
    bb = plan.b
    spec_b = bb["spec"]
    top_mid = _on_board(bb, (0.0, spec_b["tray_top"]), 0.0)
    hole = _tray(bb)["top"]
    act["chalk_tray_box_m"] = ([round(c * rig.k, 5) for c in top_mid] + [round(c, 5) for c in bb["n"]]
                               + [round(c, 5) for c in bb["u"]] + [round(c, 5) for c in bb["r"]]
                               + [TRAY_WIDTH, spec_b["tray_depth"], TRAY_THICK]
                               + [round(c * rig.k, 5) for c in hole] + [TRAY_HOLE_RADIUS])
    act["chalk_seconds"] = round(frames[-1] / fps, 4)
    act["chalk_board_anchor_m"] = [round(c * rig.k, 4) for c in plan.b["anchor"]]
    ad.action = prev[0]
    if prev[0] is not None and prev[1] is not None and hasattr(ad, "action_slot"):
        try:
            ad.action_slot = prev[1]
        except Exception:
            pass
    if old is not None:
        bpy.data.actions.remove(old)
    return act


def make_chalk_actions(arm, board=None, height=1.1, idle="idle", numerals=None, verbose=True):
    """Build chalk_mark, chalk_cross and chalk_write on Rafi's armature and return them (in that order).

    arm: the armature object (Tripo rig v3.0). board: a dict overriding any DEFAULT_BOARD key. height: the
    final standing height in metres (character_kit.py's --height). idle: the action (or its name) whose
    first frame starts and ends every gesture. numerals: optional string of digits; each adds an action
    chalk_write_<digit> tracing that digit. Finger bones are not keyed.
    """
    rig = _Rig(arm, height, idle)
    b = _board(rig, board)
    spec = b["spec"]
    T = TIMING
    h = spec["mark_height"]
    mark = _Stroke([[(0.0, h / 2), (0.0, -h / 2)]], duration=T["mark"])
    cross = _Stroke([[tuple(spec["cross_from"]), tuple(spec["cross_to"])]], duration=T["cross"])
    plans = [("chalk_mark", [mark], _on_board(b, (0.0, 0.0))),
             ("chalk_cross", [cross], _on_board(b, (0.0, 0.0)))]
    nc = spec["numeral_center"]
    plans.append(("chalk_write", _numeral_strokes(str(spec["numeral"]), nc, spec["numeral_size"], T["numeral_speed"]),
                  _on_board(b, nc)))
    for d in (numerals or ""):
        plans.append(("chalk_write_" + d, _numeral_strokes(d, nc, spec["numeral_size"], T["numeral_speed"]),
                      _on_board(b, nc)))
    actions = []
    with _Session(rig) as sess:
        if verbose:
            print("CHALK board anchor (m, root axes)", tuple(round(c * rig.k, 3) for c in b["anchor"]),
                  "normal", tuple(round(c, 3) for c in b["n"]),
                  "stance", tuple(round(c * rig.k, 3) for c in rig.stance),
                  "idle legs reproduced by IK within %.2f mm, right arm within %.2f mm" % (
                      sess.calib_error * rig.k * 1000, sess.arm_calib_error * rig.k * 1000))
        for name, strokes, look_at in plans:
            plan = _Plan(rig, b, name, strokes, look_at)
            frames, samples, err, check = _bake(rig, sess, plan)
            # a long way up or down (the arm turning faster than MOVE_SPEED's first number), or a wrist bending
            # more than WRIST_STEP's first number in a frame on it: take longer over it and bake again, up to
            # WRIST_STEP_TRIES times while the wrist still steps too far
            scales = [1.0, 1.0]
            for _ in range(WRIST_STEP_TRIES):
                fast = (check["reach_speed"], check["return_speed"])
                steps = (check["wrist_step_reach"], check["wrist_step_return"])
                if max(fast) <= MOVE_SPEED[0] and max(steps) <= WRIST_STEP[0]:
                    break
                new = []
                for sc, v, w in zip(scales, fast, steps):
                    want = sc
                    if v > MOVE_SPEED[0]:
                        want = max(want, sc * v / MOVE_SPEED[1])
                    if w > WRIST_STEP[0]:
                        want = max(want, sc * w / WRIST_STEP[1])
                    new.append(min(max(MOVE_SPEED[2], WRIST_STEP[2]), max(1.0, want)))
                if new == scales:
                    break
                scales = new
                plan = _Plan(rig, b, name, strokes, look_at, reach_scale=scales[0], return_scale=scales[1])
                frames, samples, err, check = _bake(rig, sess, plan)
            act = _write_action(rig, name, frames, samples, plan)
            actions.append(act)
            if verbose:
                print("CHALK %-14s %.3f s (%d frames at 30 fps): touches %s, leaves %s (seconds, frame at 30 fps); "
                      "chalk %.0f deg off square to the slate at most; tip within %.1f mm of the stroke" % (
                          name, plan.t_end, round(plan.t_end * 30),
                          ", ".join("%.3f (%g)" % (x, round(x * 30, 2)) for x in plan.touch),
                          ", ".join("%.3f (%g)" % (x, round(x * 30, 2)) for x in plan.lift),
                          check["chalk_off_square"], err * 1000))
                pc = plan.pick_check
                print("      tray: bent %.0f deg more at the hips and %.0f mm at the knees to reach it" % (
                    plan.tray_bend, plan.tray_crouch * 1000))
                print("      tray: the hand at the chalk %.3f-%.3f s and %.3f-%.3f s, the tip within %.1f mm of it; "
                      "hand turned %.0f deg about the chalk, wrist %.0f toward the palm, %.0f toward the thumb, "
                      "forearm %s palm-down, elbow %.0f, reach %.0f %% of the arm; knuckle joints %.0f mm off the "
                      "slate and %.0f mm above the tray; turn up to the board %.0f deg" % (
                          plan.t_tray0, plan.t_up0, plan.t_tray1, plan.t_back0, check["tray_mm"], pc["about"],
                          pc["flexion"], pc["deviation"],
                          "%.0f" % pc["pronation"] if pc["pronation"] is not None else "?", pc["elbow"],
                          pc["reach"] * 100, pc["slate_mm"], pc["tray_mm"], pc["turn_up"]))
                print("      wrist at most: %.0f toward the palm, %.0f back, %.0f toward the thumb, %.0f toward the "
                      "little finger; forearm %.0f palm-down, %.0f palm-up; elbow up to %.0f; knuckle joints "
                      "%.0f mm or more off the slate; wrist limits turned the hand %.1f deg; paths pushed off the "
                      "slate %.0f / %.0f mm; arm model vs IK elbow %.1f mm; extra lean %+.0f deg, shoulder lift "
                      "%+.0f deg, knees bent %.0f mm; arm turns at most %.0f deg/s; way up and down %.2fx / %.2fx "
                      "as long; head %.0f mm or more off the slate's plane (its bow eased by up to %.0f %%)" % (
                          check["flexion"], check["extension"], check["radial"], check["ulnar"],
                          check["pronation"], check["supination"], check["elbow_max"], check["knuckles_mm"],
                          plan.wrist_eased, max(plan.path_push["to_tray"], plan.path_push["up"]) * 1000,
                          max(plan.path_push["down"], plan.path_push["back"]) * 1000,
                          check["elbow_model_mm"], plan.lean_extra, plan.clav_extra, plan.crouch * 1000,
                          check["arm_speed"], plan.scales[0], plan.scales[1], check["head_mm"],
                          check["head_eased"] * 100))
            for line in _warnings(name, plan, err, check):
                print(line)
    return actions


# =====================================================================================================================
# THE STATION BESIDE THE BOARD (2026-12-06, the demo's faces-and-feet job): chalk_take, chalk_hold,
# chalk_mark_01 ... chalk_mark_10 and chalk_put, made by make_station_actions(). make_chalk_actions() above and
# everything it uses are unchanged.
#
# Why. The three clips above draw on a board straight in front of Rafi, so where he stands to chalk he hides his
# tally from the camera, and each takes the chalk from the tray and puts it back, about 4 s a mark, while Gearlings
# land about 1.5 s apart. Here he stands at the board's right edge (as seen from its front), the slate behind his
# right shoulder, turned STATION["open"] degrees toward the viewer from looking along the board, where no frame of
# his idle covers the tally or the number; he takes the chalk once (chalk_take), waits with it (chalk_hold, a loop),
# makes each mark at its own place and comes back to the same ready pose (chalk_mark_NN, at most 1.2 s, the chalk
# off the slate by 0.85 s), and puts the chalk back when the count is done (chalk_put). His feet never move.
#
# The board is the game's own (art/3d/m1/props/chalk-board): STATION gives every place in THE BOARD'S glTF frame
# (+Y up, +Z out of the writing face, +X to the right seen from the front, the origin on the floor). The marks:
# ten in two groups of five side by side on the tally area (its centre STATION["anchor"]), each group four upright
# marks DEFAULT_BOARD["mark_height"] tall and "mark_gap" apart and a fifth across them ("cross_from" to
# "cross_to"), the groups' middles STATION["group_gap"] apart; 01-04 and 05 are the left group, 06-09 and 10 the
# right. Upright marks are drawn top to bottom, crosses from their upper left end to their lower right, toward him.
#
# How he reaches. His arm is 0.23 m from shoulder to wrist and the chalk's tip 0.10 m past the wrist, so with a
# natural bend he writes 0.19 to 0.31 m from his shoulder; the ten marks span 0.30 m. So his upper body goes to
# each mark: for the near group he sways back a little, for the far group his hips shift and his back leans along
# the board (STATION_REACH and STATION_BACK: one family of postures, used only as far as each mark needs, found by
# _Station). The hand's turn at each mark and the way the elbow points are searched for the least strain
# (_Station.solve_arm): wrist, elbow and forearm inside what a child's arm does, the chalk no more than about 50
# degrees off square to the slate, knuckles and elbow off the slate, the elbow out of his own body.
#
# Each action's extras (custom properties; metres from Rafi's root in Blender's axes, +X forward, +Y his left,
# +Z up, unless they say otherwise; seconds from the clip's start):
#   chalk_seconds                    the clip's length
#   chalk_board_anchor_m             the tally area's centre on the slate
#   chalk_tray_m, chalk_tray_box_m   the chalk standing in its hole, and the tray's block (as the clips above)
#   chalk_station_m, chalk_station_yaw_deg   Rafi's origin and his turn about +Y (from his own +X forward) IN THE
#                                    BOARD'S glTF FRAME: put him there and every place above falls on the board
#   chalk_take:  chalk_show_s (the stick moves from the tray into his hand), chalk_tray_s [the hand reaches the
#                chalk, lifts it out], chalk_pinch_s [closing starts, closed]
#   chalk_mark_NN: chalk_touch_s and chalk_lift_s (one stroke each), chalk_stroke_m [the stroke's start x, y, z and
#                its end x, y, z, on the slate], chalk_stroke_board_m [start x, y, end x, y in the board's own
#                frame, on the slate's plane], chalk_mark (1 to 10)
#   chalk_put:   chalk_hide_s (the stick is back in the tray), chalk_tray_s [the chalk is back in its hole, the
#                hand leaves it], chalk_pinch_s [opening starts, open]
# A clip with neither chalk_show_s nor chalk_hide_s holds the stick from its first frame to its last.
#
# CHANGES 2026-12-06 (the second chalk helper, after the first bake of the whole set: every clip warned, the arm
# whipping at 3400-5400 deg/s, the elbow folding to 169 deg, marks 01 and 05 missing their strokes by 20-27 mm):
# - the ready pose: the chalk's tip lower and further along (STATION ready_tip): at the first place it was 0.12 m
#   from his shoulder (elbow 135 deg, the wrist 35 deg toward the thumb), which folded every way to and from a mark;
# - the far group: his hips carry most of the way (STATION_REACH, up to 1.2 times it: STATION_S), the near group
#   leans back and away from the slate (STATION_BACK, up to 1.5 times it); a cross moves his body from one posture
#   at its start to another at its end (_Station._solve_cross);
# - the arm's cost (STATION_ARM) is tightened toward character-motion's natural-reach numbers, and keeps the held
#   hand's whole skin (hands.pinch_skin: the curled ring and little fingers came within 0.4 mm of the slate) and
#   the arm's skin near the elbow (ARM_SKIN: it went 4-9 mm into the board) off the board's front;
# - the ways to and from a mark: the body leans on the hand's own speed curve, the elbow's swing goes from one end's
#   to the other's and swings out from the board just as far as it must (_StationClip._swing_out), the hand's path
#   is bowed out from the shoulder where it would fold the elbow (_fold), and the via points no longer pull the hand
#   toward his shoulder; the far marks take 13 frames to get there;
# - chalk_take's and chalk_put's two ways are slowed each on its own (they were both 1.6 times as long);
# - the bake's own check warns where the held hand's skin comes within 4.5 mm of the slate or the arm nearer the
#   board than ARM_SKIN and ROOM_M allow.

STATION = {
    "hips": (0.335, 0.311),     # where the idle's first frame puts his hips' centre: the board's x and z, metres
    "open": 45.0,               # degrees his facing is turned from the board's -X toward its +Z (the viewer)
    "anchor": (0.04509, 0.80, 0.08077),   # the tally area's centre on the slate (the board's tally-area node)
    "tray_top": 0.60,           # the tray's top, metres above the floor
    "tray_depth": 0.07,         # how far the tray stands out from the slate's face
    "hole": (0.1051, 0.1308),   # the chalk hole's centre on the tray's top: the board's x and z
    "sunk": 0.004,              # metres of the chalk in its hole
    "group_gap": 0.18,          # between the middles of the two groups of five
    "ready_tip": (0.15, 0.635, 0.05),     # the chalk's tip in the ready pose: the board's x and y, and metres in
                                          # front of the slate: below the tally's right half, right of the number
                                          # area, 3.5 cm over the tray (2026-12-06: at (0.262, 0.705) it was 0.12 m
                                          # from his shoulder, which folded the elbow to 135 deg and bent the wrist
                                          # 35 deg toward the thumb; here the elbow is at 113 and the wrist within
                                          # 16 of straight, and the arm is 3 to 6 cm clear of both areas on screen)
    "watch": (-2.6, 1.05, 0.9),  # where he looks while he waits: toward the roost, along the board (the board's frame)
    # (2026-12-06) the board's front around the slate, for keeping his elbow and hand off it: the slate's face, and
    # the frame and its right stile, which stand this far proud of the slate (chalk-board.glb: the frame's front is
    # at z 0.0998 near the right edge), over the board's whole front (x and y, the board's frame)
    "slate_x": (-0.1899, 0.2801),
    "slate_y": (0.64, 1.004),
    "board_x": (-0.24, 0.335),
    "board_y": (0.58, 1.07),
    "frame_proud": 0.019,
}

# The ready posture and the two ways his upper body goes to a mark, as _post() values (metres and degrees): "along"
# and "wall" shift his hips along the board toward the tally and toward the slate, "sink" lowers them, "pelvis" and
# "twist" turn his hips and his back toward the board, "lean_along" and "lean_wall" lean his back toward the tally
# and toward the slate, "clav_fwd" and "clav_lift" bring his right shoulder forward and up, "breath" lifts his
# chest. A mark's posture is the ready one plus s times STATION_REACH (s from 0 to 1, the far marks) or minus s
# times STATION_BACK (s from -1 to 0, the near ones), with the s that costs the arm least (STATION_EFFORT per s
# squared, against the arm's strain in degrees squared).
_POST_KEYS = ("along", "wall", "sink", "pelvis", "twist", "lean_along", "lean_wall", "clav_fwd", "clav_lift",
              "breath")
STATION_READY = dict(wall=0.02, sink=0.006, pelvis=4.0, twist=10.0)
# (2026-12-06) The far group needs his right shoulder about 14 cm nearer the tally than at rest. Leaning the back
# alone moves it little (the lean pivots at the waist, 15 cm under the shoulder) and lowers it, and leaning toward
# the slate brought his head within 20 mm of it; so the hips carry most of the way (9 cm along the board, the feet
# held where they stand), with a smaller lean and the shoulder brought forward and up. The near group sat so close
# to his shoulder that the elbow folded to 117-125 deg; leaning back and away from the slate gives the arm room.
STATION_REACH = dict(along=0.09, wall=0.01, sink=0.028, pelvis=-4.0, twist=-8.0, lean_along=22.0, lean_wall=2.0,
                     clav_fwd=20.0, clav_lift=9.0)
STATION_BACK = dict(along=-0.03, wall=-0.025, pelvis=4.0, twist=-4.0, lean_along=-8.0, lean_wall=-6.0)
STATION_TRAY = dict(along=0.02, sink=0.02, lean_along=16.0, clav_fwd=6.0)   # bending to the tray, as far as needed
STATION_EFFORT = 25.0
STATION_S = (-1.5, 1.2)   # the postures a mark may take: from 1.5 times STATION_BACK to 1.2 times STATION_REACH
HEAD_LEVEL = 0.7   # share of his back's lean that his neck takes back, so his head stays upright as he leans

STATION_TIMING = {  # seconds; each a whole number of frames at 30 fps
    "look": 2 / 30,            # his head and eyes set off this long before his hand
    "take_to_tray": 14 / 30,   # chalk_take: from the idle onto the chalk standing in the tray
    "take_pick": 7 / 30,       # the hand holds still there while the fingers close on it
    "take_up": 13 / 30,        # lifts it out and comes up to the ready pose
    "take_settle": 5 / 30,     # and settles there
    "put_down": 13 / 30,       # chalk_put: from the ready pose down to the tray, the chalk into its hole
    "put_put": 6 / 30,         # the hand holds still while the fingers let go
    "put_back": 15 / 30,       # back to where the idle has it
    "put_release": 4 / 30,     # the arm settles into the idle's own pose
    "reach": (9 / 30, 13 / 30),   # chalk_mark_NN: from the ready pose to the mark, the nearest mark's and the furthest's
    "land": 1 / 30,            # the chalk on the slate before the stroke moves
    "mark": 7 / 30,            # an upright mark
    "cross": 8 / 30,           # the stroke across four
    "settle": 1 / 30,          # the chalk still on the slate after the stroke
    "back": (9 / 30, 11 / 30),    # off the slate and back to the ready pose
    "end": 2 / 30,             # settling into the ready pose
    "mark_most": 36 / 30,      # no mark clip is longer than this
    "hold": 144 / 30,          # chalk_hold's loop
    "pinch_close": (-5 / 30, 6 / 30),   # as TIMING's, for chalk_take's shorter stop at the tray
    "pinch_open": (1 / 30, 16 / 30),
    "show_early": 4 / 30,
}

# What a station arm may do, for _Station.solve_arm's cost (degrees; reach is the wrist's distance from the shoulder
# as a share of the arm's length): inside each first pair it costs nothing, and outside the second pair a lot. The
# sideways limits stay inside the hand system's own (hands.WRIST_LIM: 15 toward the thumb, 30 toward the little
# finger), so its wrist pass has nothing to turn and the chalk stays on its strokes.
# (2026-12-06) Tightened toward character-motion's natural-reach numbers (elbow 20 to 115, the wrist within 20 of
# straight, the forearm turned 40 to 65 for a pinch): the first numbers had marks at 69-83 deg of forearm turn and
# the wrist at up to 40. knuckles_w weighs the knuckles' room (the default 4 let the cross 05 bring them to 17 mm).
STATION_ARM = {
    "reach": ((0.55, 0.90), (0.47, 0.955)),
    "flexion": ((-15.0, 15.0), (-22.0, 22.0)),      # + toward the palm
    "deviation": ((-12.0, 6.0), (-20.0, 11.0)),     # + toward the thumb
    "pronation": ((30.0, 58.0), (20.0, 65.0)),
    "elbow": ((30.0, 100.0), (20.0, 114.0)),
    "chalk": (30.0, 55.0),          # degrees off square to the slate: free up to the first, dear past the second
    "knuckles_m": 0.024,            # the knuckle joints at least this far in front of the slate
    "knuckles_w": 15.0,             # ... weighed this much per millimetre squared short of it
    "elbow_wall_m": 0.06,           # the elbow joint at least this far in front of the slate
    "elbow_body_m": 0.115,          # ... and from the line of his back
    "head_m": 0.055,                # his upright head at least this far in front of the slate's plane
    # (2026-12-06) the held hand's whole skin (hands.pinch_skin), not only its knuckle joints, at least skin_m off
    # the slate on a stroke (the curled ring and little fingers came within 0.4 mm of it); and the elbow joint far
    # enough off the board for the elbow's own skin, which reaches ELBOW_SKIN_M from the joint (it went 4 to 9 mm
    # into the board as the arm reached for the far group): elbow_room is how far the joint is beyond that need
    "skin_m": 0.0065,
    "skin_w": 80.0,
    "arm_room_w": 200.0,
}
# (2026-12-06) Rafi's arm near the slate as a tube about its bones: how far its skin reaches out from the line through
# the elbow joint, at shares of the forearm's length past the elbow (negative: up the upper arm). Measured on his file:
# his sleeve stands 40-65 mm out around the elbow (the points that faced the slate when it touched: 40-51 mm), and
# the forearm is 21-26 mm thick from 0.6 of the way to the wrist (the hand's own skin is hands.pinch_skin's).
ARM_SKIN = ((-0.15, 0.050), (0.0, 0.050), (0.15, 0.050), (0.3, 0.050), (0.45, 0.050), (0.6, 0.027), (0.8, 0.023))
ROOM_M = 0.006         # skin kept this far off the slate and the board's front (the brief's 4 mm, and 2 mm to spare)


def _over(x, lo, hi):
    return lo - x if x < lo else (x - hi if x > hi else 0.0)


def _post(base=None, **kw):
    p = dict.fromkeys(_POST_KEYS, 0.0)
    for src in (base or {}), kw:
        unknown = set(src) - set(_POST_KEYS)
        if unknown:
            raise ValueError("unknown posture keys: %s" % ", ".join(sorted(unknown)))
        p.update(src)
    return p


def _post_mix(a, b, w):
    return {key: a[key] + (b[key] - a[key]) * w for key in _POST_KEYS}


def _post_add(a, b, w=1.0):
    return {key: a[key] + b.get(key, 0.0) * w for key in _POST_KEYS}


def _station_board(rig, station=None):
    """The station as the board dict the code above works with (anchor, n, u, r in Rafi's root axes, armature
    units), plus where it puts Rafi in the board's own frame."""
    st = dict(STATION)
    if station:
        unknown = set(station) - set(STATION)
        if unknown:
            raise ValueError("unknown station keys: %s" % ", ".join(sorted(unknown)))
        st.update(station)
    k = rig.k
    a = math.radians(st["open"])
    f2 = (-math.cos(a), math.sin(a))     # his facing and his left in the board's (x, z)
    l2 = (math.sin(a), math.cos(a))
    sx, sy = rig.stance.x * k, rig.stance.y * k
    ox = st["hips"][0] - sx * f2[0] - sy * l2[0]
    oz = st["hips"][1] - sx * f2[1] - sy * l2[1]

    def to_root(p):
        """A place in the board's frame (x, y, z metres) in Rafi's root axes, armature units."""
        dx, dz = p[0] - ox, p[2] - oz
        return Vector((dx * f2[0] + dz * f2[1], dx * l2[0] + dz * l2[1], p[1])) / k

    ax, ay, az = st["anchor"]
    spec = dict(DEFAULT_BOARD)
    spec.update(relative_to="root", turn=90.0 + st["open"], tilt=0.0, height=ay, tray_top=st["tray_top"] - ay,
                tray_depth=st["tray_depth"], chalk_spot=(st["hole"][0] - ax, st["hole"][1] - az),
                chalk_sunk=st["sunk"])
    n = Vector((math.sin(a), math.cos(a), 0.0))
    r = Vector((-math.cos(a), math.sin(a), 0.0))
    yaw = (180.0 + st["open"] + 180.0) % 360.0 - 180.0
    return {"anchor": to_root(st["anchor"]), "n": n, "u": Vector((0.0, 0.0, 1.0)), "r": r, "spec": spec, "k": k,
            "station": st, "to_root": to_root, "origin_board": (ox, 0.0, oz), "yaw_deg": yaw,
            "d_along": -r, "d_wall": -n}


def station_strokes(b):
    """{1..10: (kind, start, end)}: every mark on the slate, metres from the anchor (right and up)."""
    spec = b["spec"]
    h, g = spec["mark_height"], spec["mark_gap"]
    half = 0.5 * b["station"]["group_gap"]
    cf, ct = spec["cross_from"], spec["cross_to"]
    out = {}
    for grp, gx in ((0, -half), (1, half)):
        for j in range(4):
            x = gx + (j - 1.5) * g
            out[grp * 5 + j + 1] = ("mark", (x, h / 2), (x, -h / 2))
        out[grp * 5 + 5] = ("cross", (gx + cf[0], cf[1]), (gx + ct[0], ct[1]))
    return out


def _look(rig, b, basis, pose, look, wh, effort, st):
    """Head and eyes on a point (as _body's own head part): the bow eased back where it would bring the head too
    near the slate. Returns (basis, pose)."""
    st["head_eased"] = 0.0
    if look is None or wh <= 0:
        return basis, pose
    fwd_local = rig.rest["Head"].to_3x3().inverted() @ Vector((1, 0, 0))
    eyes = (pose["L_Eye"].translation + pose["R_Eye"].translation) / 2
    face = (pose["Head"].to_3x3() @ fwd_local).normalized()
    q_look = face.rotation_difference((look - eyes).normalized())

    def bow(frac):
        bs, ps = dict(basis), dict(pose)
        q = _q_part(q_look, frac)
        for name, f in (("NeckTwist01", 0.3), ("NeckTwist02", 0.25), ("Head", 0.45)):
            rig.rotate(bs, ps, name, _q_part(q, f))
        face2 = (ps["Head"].to_3x3() @ fwd_local).normalized()
        rig.rotate(bs, ps, "Head", Quaternion(face2, math.radians(4.0) * wh * effort))
        return bs, ps

    full = 0.9 * wh
    bs, ps = bow(full)
    c = rig.head_clearance(ps, b)
    knee, limit = HEAD_CLEARANCE
    if c < knee and full > 0.0:
        # (2026-12-06) the bow fades smoothly from full to none as the fully bowed head's room to the slate falls from
        # the knee to the limit: a bisection for an exact room jumped between answers from one frame to the next and
        # turned the head 30 deg in a frame (chalk_mark_05)
        frac = full * _smooth01((c - limit) / (knee - limit))
        bs, ps = bow(frac)
        st["head_eased"] = 1.0 - frac / full
    basis, pose = bs, ps
    for eye in ("L_Eye", "R_Eye"):
        e_local = rig.rest[eye].to_3x3().inverted() @ Vector((1, 0, 0))
        m = pose[eye]
        cur = (m.to_3x3() @ e_local).normalized()
        tgt = (look - m.translation).normalized()
        qe = cur.rotation_difference(tgt)
        ang = qe.angle
        if ang > math.radians(30):
            qe = _q_part(qe, math.radians(30) / ang)
        rig.rotate(basis, pose, eye, _q_part(qe, wh))
    return basis, pose


def _station_pose(rig, b, post, arm_w=1.0, look=None, w_head=0.0, effort=0.0, left_swing=None, st=None,
                  with_head=True):
    """The idle's first pose with a station posture on it (_post): hips, back, right shoulder, then head and eyes
    and the loose left arm. Returns (basis, pose) as _body does."""
    basis = {n: m.copy() for n, m in rig.base.items()}
    pose = rig.fk(basis)
    k = rig.k
    up = Vector((0.0, 0.0, 1.0))
    shift = (b["d_along"] * post["along"] + b["d_wall"] * post["wall"] - up * post["sink"]) / k
    if shift.length > 0.0:
        rig.set_pose(basis, pose, "Hip", Matrix.Translation(shift) @ pose["Hip"])
    if post["pelvis"]:
        rig.rotate(basis, pose, "Hip", Quaternion(up, -math.radians(post["pelvis"])))
    # his back: turned toward the board, then leant toward the tally and the slate (leans in the room's axes)
    w = (up.cross(b["d_along"]) * math.radians(post["lean_along"])
         + up.cross(b["d_wall"]) * math.radians(post["lean_wall"]))
    q_lean = Quaternion(w.normalized(), w.length) if w.length > 1e-9 else _q_identity()
    q_spine = q_lean @ Quaternion(up, -math.radians(post["twist"]))
    for name, frac in (("Waist", 0.3), ("Spine01", 0.35), ("Spine02", 0.35)):
        rig.rotate(basis, pose, name, _q_part(q_spine, frac))
    fwd, left, upv = rig.body_axes(pose)
    br = post["breath"]
    if br:
        # a breath in: the upper back straightens a little and both shoulders rise
        for name, deg in (("Spine01", -0.5), ("Spine02", -0.7)):
            rig.rotate(basis, pose, name, Quaternion(left, math.radians(deg * br)))
        fwd, left, upv = rig.body_axes(pose)
        rig.rotate(basis, pose, "L_Clavicle", Quaternion(fwd, math.radians(1.2 * br)))
    # the right shoulder rises and comes forward with the arm
    rig.rotate(basis, pose, "R_Clavicle", Quaternion(upv, math.radians(6.0 * arm_w + post["clav_fwd"]))
               @ Quaternion(fwd, -math.radians(9.0 * arm_w + post["clav_lift"] + 1.2 * br)))
    if w.length > 1e-9:
        # his neck takes back most of the lean: the head stays upright over the leaning back
        rig.rotate(basis, pose, "NeckTwist01", _q_part(q_lean.inverted(), HEAD_LEVEL))
    if st is None:
        st = {}
    if with_head:
        basis, pose = _look(rig, b, basis, pose, look, w_head, effort, st)
    if left_swing is not None:
        rig.rotate(basis, pose, "L_Upperarm", left_swing)
    return basis, pose


FOLD_SLACK_M = 0.004   # a way to or from a mark may bring the wrist this much nearer the shoulder than its ends do
BETA_SLOPE = 80.0   # degrees per metre: along a stroke the hand points more along the board for points further from him
UP_SLOPE = 60.0     # ... and its fingers tip up more for higher points (as hand_rot above)


class _Station:
    """The station's fixed answers, worked out once for all its clips: the ready pose, the hand at the tray, and
    for every mark its stroke on the slate, the posture his body takes for it and the hand's turn along it."""

    ARM_BOUNDS = ((-10.0, 85.0), (0.0, 55.0), (-35.0, 35.0), (-70.0, 100.0))   # beta, up, roll, phi

    def __init__(self, rig, b, verbose=True, hand_skin=None):
        self.rig, self.b, self.k = rig, b, rig.k
        self.arm_len = rig.upper_len + rig.fore_len
        # the held hand's skin (hands.pinch_skin: chalk_spec's frame, metres) in R_Hand's bone space, armature units
        hand_rot = rig.rest["R_Hand"].to_3x3()
        self.skin_local = [hand_rot.inverted() @ (rig.hand_rest_axes @ (Vector(p_) / rig.k)) for p_ in (hand_skin or ())]
        st0 = b["station"]
        self._sx, self._sy = st0["slate_x"], st0["slate_y"]
        self._bx, self._by = st0["board_x"], st0["board_y"]
        self._proud = st0["frame_proud"]
        self._bodies = {}
        self.notes = []
        st = b["station"]
        ax, ay, _az = st["anchor"]
        self.tray = _tray(b)
        self.watch = b["to_root"](st["watch"])
        self.ready_post = _post(STATION_READY)
        rx, ry, roff = st["ready_tip"]
        self.ready_tip = _on_board(b, (rx - ax, ry - ay), roff)
        self.strokes = station_strokes(b)
        self.marks = {}
        prev = None
        for i in (9, 8, 7, 6, 10, 4, 3, 2, 1, 5):
            if i in (10, 4):
                prev = self.marks[9 if i == 10 else 6]["x"]
            self.marks[i] = self.solve_mark(i, prev)
            prev = self.marks[i]["x"]
        m9 = self.marks[9]["x"]
        self.ready = self.solve_arm([("free", self.ready_tip)], self.ready_post, prior=(m9[0], m9[1], m9[2], m9[3]),
                                    prior_w=(0.02, 0.02, 0.03, 0.01))
        self.ready["rot"] = self.hand(*self.ready["x"][:3])
        self.ready["wrist"] = rig.wrist_for_tip(self.ready_tip, self.ready["rot"])
        self.ready["pole"] = self.pole(self.body(self.ready_post)["S"], self.ready["wrist"], self.ready["x"][3])
        self.pick = self.solve_pick()
        if verbose:
            for line in self.report():
                print(line)

    def arm_room(self, S, el, wr):
        """How far (metres) the arm's skin near the board (ARM_SKIN, a tube about the bones from just above the
        elbow to near the wrist) stands beyond ROOM_M off the board's front: the slate's face, or the frame where it is
        over the frame; inf where none of it is over the board."""
        b, k = self.b, self.k
        ax, ay, _az = b["station"]["anchor"]
        fore = wr - el
        up = S - el
        up = up.normalized() if up.length > 1e-9 else Vector((0.0, 0.0, 1.0))
        best = math.inf
        band = 0.02   # the frame's step and the board's edges fade over this much, so the room has no jumps
        for t, r in ARM_SKIN:
            p = el + fore * t if t >= 0.0 else el + up * (-t * fore.length)
            d = p - b["anchor"]
            x, y = ax + d.dot(b["r"]) * k, ay + d.dot(b["u"]) * k
            on = (_smooth01((x - self._bx[0] + r) / band + 0.5) * _smooth01((self._bx[1] + r - x) / band + 0.5)
                  * _smooth01((y - self._by[0] + r) / band + 0.5) * _smooth01((self._by[1] + r - y) / band + 0.5))
            if on <= 0.0:
                continue
            inner = (_smooth01((x - self._sx[0] - r) / band + 0.5) * _smooth01((self._sx[1] - r - x) / band + 0.5)
                     * _smooth01((y - self._sy[0] - r) / band + 0.5) * _smooth01((self._sy[1] - r - y) / band + 0.5))
            room = d.dot(b["n"]) * k - self._proud * (1.0 - inner) - r - ROOM_M
            best = min(best, room + (1.0 - on) * 0.2)
        return best

    def skin_off(self, wrist, rot):
        """The held hand's skin's least distance in front of the slate's plane (metres), or None without it."""
        if not self.skin_local:
            return None
        b = self.b
        a, n = b["anchor"], b["n"]
        return min((wrist + rot @ p_ - a).dot(n) for p_ in self.skin_local) * self.k

    # -- the body in a posture
    def body(self, post, arm_w=1.0):
        key = tuple(round(post[key_], 6) for key_ in _POST_KEYS) + (round(arm_w, 4),)
        got = self._bodies.get(key)
        if got is None:
            _, pose = _station_pose(self.rig, self.b, post, arm_w, with_head=False)
            got = dict(S=pose["R_Upperarm"].translation.copy(),
                       spine=(pose["Waist"].translation.copy(), pose["NeckTwist01"].translation.copy()),
                       head=self.rig.head_clearance(pose, self.b))
            self._bodies[key] = got
        return got

    def post_for(self, s):
        """The posture s of the way to a mark: the ready one, toward STATION_REACH (s > 0) or STATION_BACK (s < 0)."""
        return _post_add(self.ready_post, STATION_REACH, s) if s >= 0.0 else _post_add(self.ready_post, STATION_BACK, -s)

    # -- the hand and the arm
    def hand(self, beta, up, roll):
        """R_Hand's turn with the fingers pointing into the slate, turned beta degrees toward the tally (along the
        board, away from him) and tipped up, the palm down and rolled `roll` back toward thumb-up."""
        b = self.b
        be, u_ = math.radians(beta), math.radians(up)
        along = (-b["n"] * (math.cos(u_) * math.cos(be)) + b["u"] * math.sin(u_)
                 - b["r"] * (math.cos(u_) * math.sin(be)))
        return self.rig.hand_rotation(along, -b["u"] - b["n"] * 0.15, roll)

    def rim_off(self, rot):
        a = self.rig.chalk_dir(rot).angle(-self.b["n"], 0.0)
        return CHALK_RADIUS * math.sin(min(a, 0.5 * math.pi)) + CHALK_RIM_GAP

    def pole(self, S, wrist, phi):
        """The way the elbow points: straight down from the shoulder-to-wrist line, swung phi degrees about that
        line (for an arm reaching along the board, + swings the elbow away from the slate)."""
        axis = wrist - S
        if axis.length < 1e-9:
            return Vector((0.0, 0.0, -1.0))
        axis.normalize()
        ref = Vector((0.0, 0.0, -1.0)) + axis * axis.z
        if ref.length < 1e-6:
            ref = -self.b["d_along"] - axis * (-self.b["d_along"]).dot(axis)
        ref.normalize()
        return Quaternion(axis, math.radians(phi)) @ ref

    def arm_at(self, tip, rot, S, spine, pole_dir):
        rig, b, k = self.rig, self.b, self.k
        wrist = rig.wrist_for_tip(tip, rot)
        el = rig.elbow_for(S, wrist, pole_dir)
        elbow, flex, dev, pron = rig.arm_angles(S, el, wrist, rot)
        a0, a1 = spine
        ab = a1 - a0
        t = max(0.0, min(1.0, (el - a0).dot(ab) / max(ab.length_squared, 1e-12)))
        return dict(wrist=wrist, elbow_at=el, reach=(wrist - S).length / self.arm_len, elbow=elbow, flexion=flex,
                    deviation=dev, pronation=pron, chalk=math.degrees(rig.chalk_dir(rot).angle(-b["n"])),
                    knuckles=min((wrist + rot @ p - b["anchor"]).dot(b["n"]) for p in rig.knuckles_local) * k,
                    elbow_wall=(el - b["anchor"]).dot(b["n"]) * k, arm_room=self.arm_room(S, el, wrist),
                    skin=self.skin_off(wrist, rot),
                    elbow_body=(el - (a0 + ab * t)).length * k, elbow_up=(el.z - S.z) * k)

    @staticmethod
    def strain(e, slate=True):
        """What an arm pose costs (about degrees squared): 0 inside every comfortable range of STATION_ARM."""
        A = STATION_ARM

        def band(x, key, w0, w1):
            (lo, hi), (lo2, hi2) = A[key]
            return w0 * _over(x, lo, hi) ** 2 + w1 * _over(x, lo2, hi2) ** 2

        (r0, r1), (r2, r3) = A["reach"]
        c = _over(100 * e["reach"], 100 * r0, 100 * r1) ** 2 + 25.0 * _over(100 * e["reach"], 100 * r2, 100 * r3) ** 2
        c += band(e["flexion"], "flexion", 1.0, 6.0) + band(e["deviation"], "deviation", 2.0, 10.0)
        if e["pronation"] is not None:
            c += band(e["pronation"], "pronation", 0.4, 6.0)
        c += band(e["elbow"], "elbow", 0.25, 5.0)
        if slate:
            c += 0.5 * max(0.0, e["chalk"] - A["chalk"][0]) ** 2 + 30.0 * max(0.0, e["chalk"] - A["chalk"][1]) ** 2
            c += A.get("knuckles_w", 4.0) * (1000 * max(0.0, A["knuckles_m"] - e["knuckles"])) ** 2
            if e.get("skin") is not None:
                c += A.get("skin_w", 15.0) * (1000 * max(0.0, A.get("skin_m", 0.0065) - e["skin"])) ** 2
        if e.get("arm_room") is not None and e["arm_room"] < 0.0:
            c += A.get("arm_room_w", 20.0) * (1000 * e["arm_room"]) ** 2
        c += 0.5 * (1000 * max(0.0, A["elbow_wall_m"] - e["elbow_wall"])) ** 2
        c += 0.5 * (1000 * max(0.0, A["elbow_body_m"] - e["elbow_body"])) ** 2
        c += 0.3 * max(0.0, 100 * e["elbow_up"] + 2.0) ** 2
        return c

    def stroke_hand(self, x, p2, mid):
        """The hand's turn for the chalk at slate point p2 of a stroke whose answer is x (beta, up, roll, phi)."""
        return self.hand(x[0] + BETA_SLOPE * (mid[0] - p2[0]), x[1] + UP_SLOPE * (p2[1] - mid[1]), x[2])

    def solve_arm(self, tips, post, prior=None, prior_w=(0.02, 0.02, 0.02, 0.01), slate=True):
        """The hand's turn (beta, up, roll: see hand) and the elbow's swing phi that strain the arm least with the
        chalk's tip at every one of tips (("slate", (right, up)) points of one stroke, or ("free", point)) and his
        body in posture post (or a list of postures, one for each tip: a body that moves along the stroke).
        Returns dict(x=(beta, up, roll, phi), cost, rows)."""
        posts = post if isinstance(post, list) else [post] * len(tips)
        bodies = [self.body(p_) for p_ in posts]
        pts = [p for kind, p in tips if kind == "slate"]
        mid = (0.5 * (pts[0][0] + pts[-1][0]), 0.5 * (pts[0][1] + pts[-1][1])) if pts else None
        rig = self.rig

        def cost(x, rows=None):
            worst = 0.0
            for (kind, p), body in zip(tips, bodies):
                S, spine = body["S"], body["spine"]
                if kind == "slate":
                    rot = self.stroke_hand(x, p, mid)
                    tip = _on_board(self.b, p, self.rim_off(rot))
                else:
                    rot = self.hand(x[0], x[1], x[2])
                    tip = p
                wrist = rig.wrist_for_tip(tip, rot)
                e = self.arm_at(tip, rot, S, spine, self.pole(S, wrist, x[3]))
                worst = max(worst, self.strain(e, slate=(kind == "slate")))
                if rows is not None:
                    rows.append(e)
            if prior is not None:
                worst += sum(w * (a - c) ** 2 for w, a, c in zip(prior_w, x, prior))
            return worst

        best = None
        for beta in range(0, 81, 10):
            for up in (10, 20, 30, 40):
                for roll in (-20, 0, 10, 20):
                    for phi in (-30, 0, 30, 60):
                        c = cost((beta, up, roll, phi))
                        if best is None or c < best[0]:
                            best = (c, (float(beta), float(up), float(roll), float(phi)))
        c0, x0 = best
        if prior is not None:
            c = cost(tuple(prior))
            if c < c0:
                c0, x0 = c, tuple(float(v) for v in prior)
        x = list(x0)
        for step in ((5.0, 5.0, 5.0, 10.0), (2.5, 2.5, 2.5, 5.0), (1.0, 1.0, 1.0, 2.0)):
            moved = True
            while moved:
                moved = False
                for i in range(4):
                    for sgn in (-1.0, 1.0):
                        y = list(x)
                        y[i] = min(self.ARM_BOUNDS[i][1], max(self.ARM_BOUNDS[i][0], y[i] + sgn * step[i]))
                        c = cost(y)
                        if c < c0 - 1e-9:
                            c0, x, moved = c, y, True
        rows = []
        cost(x, rows)
        return dict(x=tuple(x), cost=c0, rows=rows, post=post, mid=mid)

    def solve_mark(self, i, prev=None):
        kind, a, c = self.strokes[i]
        mid = (0.5 * (a[0] + c[0]), 0.5 * (a[1] + c[1]))
        tips = [("slate", a), ("slate", mid), ("slate", c)]
        if kind == "cross":
            return self._solve_cross(i, a, c, prev)
        best = None
        tried = {}

        def at(s):
            s = round(s, 4)
            if s not in tried:
                post = self.post_for(s)
                head = self.body(post)["head"]
                got = self.solve_arm(tips, post, prior=prev, prior_w=(0.004, 0.004, 0.004, 0.002))
                total = got["cost"] + STATION_EFFORT * s * s + 4.0 * (1000 * max(0.0, STATION_ARM["head_m"] - head)) ** 2
                tried[s] = (total, got, head)
            return tried[s]

        lo, hi = STATION_S
        grid = [x / 8.0 for x in range(int(math.ceil(lo * 8)), int(math.floor(hi * 8)) + 1)]
        s = min(grid, key=lambda v: at(v)[0])
        for step in (0.0625, 0.03125):
            s = min((s - step, s, s + step), key=lambda v: at(max(lo, min(hi, v)))[0])
            s = max(lo, min(hi, s))
        total, got, head = at(s)
        got.update(s=s, s_end=s, total=total, head=head, kind=kind, start=a, end=c, index=i)
        return got

    CROSS_SHARES = (0.0, 0.25, 0.5, 0.75, 1.0)

    def _solve_cross(self, i, a, c, prev=None):
        """A cross runs from the far end of its group to the near one (toward him), 0.14 m across: one posture
        through it leaves the elbow folded past 115 deg and the knuckles near the slate at its near end (the
        2026-12-06 bake: 125 deg and 16 mm). So his body goes from one posture at its start (s) to another at its
        end (s_end) while he draws it, as a child straightens up pulling a long stroke toward himself."""
        us = self.CROSS_SHARES
        tips = [("slate", (a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u)) for u in us]
        tried = {}

        def at(sa, sc):
            key = (round(sa, 4), round(sc, 4))
            if key not in tried:
                posts = [self.post_for(sa + (sc - sa) * u) for u in us]
                head = min(self.body(p_)["head"] for p_ in posts)
                got = self.solve_arm(tips, posts, prior=prev, prior_w=(0.004, 0.004, 0.004, 0.002))
                total = (got["cost"] + STATION_EFFORT * 0.5 * (sa * sa + sc * sc) + STATION_EFFORT * 0.5 * (sc - sa) ** 2
                         + 4.0 * (1000 * max(0.0, STATION_ARM["head_m"] - head)) ** 2)
                tried[key] = (total, got, head)
            return tried[key]

        def clamp(v):
            return max(STATION_S[0], min(STATION_S[1], v))

        grid = [x / 4.0 for x in range(int(math.ceil(STATION_S[0] * 4)), int(math.floor(STATION_S[1] * 4)) + 1)]
        sa, sc = min(((x, y) for x in grid for y in grid), key=lambda q: at(*q)[0])
        for step in (0.125, 0.0625, 0.03125):
            moved = True
            while moved:
                moved = False
                for da, dc in ((step, 0.0), (-step, 0.0), (0.0, step), (0.0, -step)):
                    na, nc = clamp(sa + da), clamp(sc + dc)
                    if at(na, nc)[0] < at(sa, sc)[0] - 1e-9:
                        sa, sc, moved = na, nc, True
        total, got, head = at(sa, sc)
        got.update(s=sa, s_end=sc, total=total, head=head, kind="cross", start=a, end=c, index=i,
                   post=self.post_for(sa))
        return got

    def solve_pick(self):
        """The hand taking the chalk out of the tray and putting it back (as _Plan._pick_turn): the chalk upright
        in its hole, the hand turned about it to whichever side keeps the wrist easiest and the knuckles clear,
        with the least turn to the ready pose; his body bent toward the tray only as far as the reach needs."""
        rig, b, k = self.rig, self.b, self.k
        down = Vector((0.0, 0.0, -1.0))
        r1 = self.ready["rot"]
        q1 = r1.to_quaternion()
        base = rig.chalk_dir(r1).rotation_difference(down).to_matrix() @ r1
        lim = dict(PICK_WRIST, radial=min(PICK_WRIST["radial"], 12.0))
        tip = self.tray["tip"]
        best = None
        for s in [x / 10.0 for x in range(0, 11)]:
            post = _post_add(self.ready_post, STATION_TRAY, s)
            body = self.body(post)
            S, spine = body["S"], body["spine"]
            found = None
            for deg in range(-180, 180, 3):
                R = Matrix.Rotation(math.radians(deg), 3, "Z") @ base
                wr = rig.wrist_for_tip(tip, R)
                reach = (wr - S).length / self.arm_len
                kn = [wr + R @ p for p in rig.knuckles_local]
                gap_slate = min((p - b["anchor"]).dot(b["n"]) for p in kn) * k
                gap_tray = (min(p.z for p in kn) - self.tray["top_z"]) * k
                turn = _angle_deg(R.to_quaternion(), q1)
                for phi in (-30.0, 0.0, 30.0, 60.0):
                    pole = self.pole(S, wr, phi)
                    el = rig.elbow_for(S, wr, pole)
                    elbow, flex, dev, pron = rig.arm_angles(S, el, wr, R)
                    cost = max(0.0, abs(flex) - lim["flexion"]) ** 2
                    cost += max(0.0, dev - lim["radial"]) ** 2 + max(0.0, -dev - lim["ulnar"]) ** 2
                    if pron is not None:
                        cost += max(0.0, pron - lim["pronation"]) ** 2 + max(0.0, -pron - lim["supination"]) ** 2
                    cost += 1.0e5 * max(0.0, reach - PICK_REACH) ** 2 + 1.0e5 * max(0.0, 0.5 - reach) ** 2
                    cost += 1.0e6 * (max(0.0, PICK_CLEAR - gap_slate) ** 2 + max(0.0, PICK_CLEAR - gap_tray) ** 2)
                    cost += PICK_TURN_COST * turn * turn
                    cost += 0.25 * _over(elbow, 30.0, 110.0) ** 2
                    e_wall = (el - b["anchor"]).dot(b["n"]) * k
                    cost += 0.5 * (1000 * max(0.0, STATION_ARM["elbow_wall_m"] - e_wall)) ** 2
                    ab = spine[1] - spine[0]
                    t = max(0.0, min(1.0, (el - spine[0]).dot(ab) / max(ab.length_squared, 1e-12)))
                    e_body = (el - (spine[0] + ab * t)).length * k
                    cost += 0.5 * (1000 * max(0.0, STATION_ARM["elbow_body_m"] - e_body)) ** 2
                    cost += 0.3 * max(0.0, 100 * (el.z - S.z) * k + 2.0) ** 2
                    if found is None or cost < found[0]:
                        found = (cost, R, wr, pole, dict(about=deg, phi=phi, flexion=flex, deviation=dev,
                                                         pronation=pron, elbow=elbow, reach=reach,
                                                         slate_mm=gap_slate * 1000, tray_mm=gap_tray * 1000,
                                                         turn_up=turn))
            total = found[0] + STATION_EFFORT * s * s + 4.0 * (1000 * max(0.0, STATION_ARM["head_m"] - body["head"])) ** 2
            if best is None or total < best[0] - 1e-9:
                best = (total, s, post, found, body["head"])
        total, s, post, (cost, R, wr, pole, check), head = best
        check.update(s=s, cost=cost, head=head)
        return dict(rot=R, wrist=wr, pole=pole, post=post, check=check, s=s)

    def report(self):
        k = self.k
        out = []
        o = self.b["origin_board"]
        out.append("CHALK station: Rafi's origin at (%.4f, %.4f, %.4f) m in the board's frame, turned %.1f deg about +Y; "
                   "slate normal (root axes) %s; anchor %s m from the root" % (
                       o[0], o[1], o[2], self.b["yaw_deg"], tuple(round(c, 3) for c in self.b["n"]),
                       tuple(round(c * k, 4) for c in self.b["anchor"])))
        rb = self.body(self.ready_post)
        e = self.ready["rows"][0]
        out.append("CHALK ready: hand beta %.0f up %.0f roll %.0f, elbow swing %.0f; reach %.0f %%, elbow %.0f, wrist "
                   "%.0f toward the palm, %.0f toward the thumb, forearm %s palm-down; elbow %.0f mm off the slate, "
                   "%.0f mm from his back's line; head %.0f mm off the slate's plane; strain %.1f" % (
                       *self.ready["x"], 100 * e["reach"], e["elbow"], e["flexion"], e["deviation"],
                       "%.0f" % e["pronation"] if e["pronation"] is not None else "?", 1000 * e["elbow_wall"],
                       1000 * e["elbow_body"], 1000 * rb["head"], self.ready["cost"]))
        pc = self.pick["check"]
        out.append("CHALK tray: body bent %.1f of the way; hand turned %.0f deg about the chalk, elbow swing %.0f; "
                   "reach %.0f %%, elbow %.0f, wrist %.0f toward the palm, %.0f toward the thumb, forearm %s "
                   "palm-down; knuckles %.0f mm off the slate, %.0f mm above the tray; turn to the ready pose %.0f "
                   "deg; head %.0f mm; cost %.1f" % (
                       pc["s"], pc["about"], pc["phi"], 100 * pc["reach"], pc["elbow"], pc["flexion"], pc["deviation"],
                       "%.0f" % pc["pronation"] if pc["pronation"] is not None else "?", pc["slate_mm"], pc["tray_mm"],
                       pc["turn_up"], 1000 * pc["head"], pc["cost"]))
        for i in sorted(self.marks):
            m = self.marks[i]
            rows = m["rows"]
            out.append("CHALK mark %02d (%s): body s %+.2f to %+.2f; hand beta %.0f up %.0f roll %.0f, elbow swing %.0f; reach "
                       "%.0f-%.0f %%, elbow %.0f-%.0f, wrist %.0f..%.0f toward the palm, %.0f..%.0f toward the thumb, "
                       "forearm %.0f-%.0f palm-down; chalk %.0f-%.0f deg off square; knuckles %.0f mm, elbow %.0f mm "
                       "off the slate and %.0f mm from his back's line; head %.0f mm; strain %.1f (with the body's "
                       "effort %.1f)" % (
                           i, m["kind"], m["s"], m["s_end"], *m["x"],
                           100 * min(r["reach"] for r in rows), 100 * max(r["reach"] for r in rows),
                           min(r["elbow"] for r in rows), max(r["elbow"] for r in rows),
                           min(r["flexion"] for r in rows), max(r["flexion"] for r in rows),
                           min(r["deviation"] for r in rows), max(r["deviation"] for r in rows),
                           min(r["pronation"] or 0.0 for r in rows), max(r["pronation"] or 0.0 for r in rows),
                           min(r["chalk"] for r in rows), max(r["chalk"] for r in rows),
                           1000 * min(r["knuckles"] for r in rows), 1000 * min(r["elbow_wall"] for r in rows),
                           1000 * min(r["elbow_body"] for r in rows), 1000 * m["head"], m["cost"], m["total"]))
        return out


class _StationClip(_Plan):
    """One of the station's clips as functions of time (seconds), as _Plan is for the clips above: kind "take",
    "hold", "mark" (index 1 to 10) or "put". It uses _Plan's own moves of the hand (_fit_move, move_hand: the
    turn blended against the forearm, held near the tray), with the elbow's direction given as a direction, not as
    a share of the way from the idle's to ELBOW_DIRECTION."""

    TRAY_MOVES = ("to_tray", "up", "down", "back")

    def __init__(self, S, kind, index=0, scales=(1.0, 1.0)):
        rig, b = S.rig, S.b
        self.S, self.kind, self.index = S, kind, index
        self.rig, self.b, self.k = rig, b, rig.k
        self.name = {"take": "chalk_take", "hold": "chalk_hold", "put": "chalk_put"}.get(kind) or (
            "chalk_mark_%02d" % index)
        self.anchor_pose = b["anchor"]
        self.scales = tuple(scales)
        self._shoulders = {}
        self.wrist_eased = 0.0
        self.elbow_writing = S.ready["pole"]
        self.tray_tip, self.tray_centre, self.tray_top_z = S.tray["tip"], S.tray["centre"], S.tray["top_z"]
        self.pick_wrist, self.rot_pick, self.pick_check = S.pick["wrist"], S.pick["rot"], S.pick["check"]
        pose0 = rig.fk(rig.base)
        self.wrist0 = pose0["R_Hand"].translation.copy()
        self.rot0 = pose0["R_Hand"].to_3x3().normalized()
        self.pole0 = rig.elbow_idle.copy()
        self.idle_post = _post()
        self.touch, self.lift = [], []
        self.moves = {}
        self.mark = S.marks.get(index) if kind == "mark" else None
        # (2026-12-06) where the head looks on the pose this clip starts on: the ready pose looks up the roost (watch);
        # chalk_take starts on the idle's own head. The bake's head follower starts there: started on the clip's first
        # target, it turned the head 42-74 deg between the first two frames of every mark and of chalk_put.
        self.look0 = S.watch if kind in ("mark", "put", "hold") else None
        T = STATION_TIMING
        k = rig.k
        n = b["n"]
        upz = Vector((0.0, 0.0, 1.0))
        rw, rr, rp = S.ready["wrist"], S.ready["rot"], S.ready["pole"]
        q0, qr, qp = self.rot0.to_quaternion(), rr.to_quaternion(), self.rot_pick.to_quaternion()
        above = self.pick_wrist + upz * (PATH["tray_above"] / k)

        def whole(s, scale):
            return math.ceil(s * scale * 30.0 - 1e-6) / 30.0 if scale > 1.0 else s

        if kind == "take":
            self.t_reach0 = T["look"]
            self.t_tray0 = self.t_reach0 + whole(T["take_to_tray"], scales[0])
            self.t_up0 = self.t_tray0 + T["take_pick"]
            self.t_ready = self.t_up0 + whole(T["take_up"], scales[1])
            self.t_end = self.t_ready + T["take_settle"]
            d = self.pick_wrist - self.wrist0
            self.moves["to_tray"] = dict(
                t=(self.t_reach0, self.t_tray0), q=(q0, qp), pole=(self.pole0, S.pick["pole"]),
                pts=[self.wrist0, self.wrist0 + d * 0.3 + upz * (0.07 / k) + n * (0.025 / k), above, self.pick_wrist])
            # (the last way point on the line from the ready wrist toward the one above the tray: one pushed off the
            # slate pulled the hand toward his shoulder and folded the elbow past the ready pose's)
            self.moves["up"] = dict(t=(self.t_up0, self.t_ready), q=(qp, qr), pole=(S.pick["pole"], rp),
                                    pts=[self.pick_wrist, above, rw.lerp(above, 0.3) + n * (0.005 / k), rw])
        elif kind == "put":
            self.t_down0 = T["look"]
            self.t_tray1 = self.t_down0 + whole(T["put_down"], scales[0])
            self.t_back0 = self.t_tray1 + T["put_put"]
            self.t_release = self.t_back0 + whole(T["put_back"], scales[1])
            self.t_end = self.t_release + T["put_release"]
            d = self.wrist0 - self.pick_wrist
            self.moves["down"] = dict(t=(self.t_down0, self.t_tray1), q=(qr, qp), pole=(rp, S.pick["pole"]),
                                      pts=[rw, rw.lerp(above, 0.3) + n * (0.005 / k), above, self.pick_wrist])
            self.moves["back"] = dict(
                t=(self.t_back0, self.t_release), q=(qp, q0), pole=(S.pick["pole"], self.pole0),
                pts=[self.pick_wrist, above, self.wrist0 - d * 0.3 + upz * (0.07 / k) + n * (0.025 / k), self.wrist0])
        elif kind == "hold":
            self.t_end = T["hold"]
        else:
            m = self.mark
            a, c = m["start"], m["end"]
            self.stroke = _Stroke([[tuple(a), tuple(c)]], duration=T["mark" if m["kind"] == "mark" else "cross"])
            # how long the ways there and back take: by how far the hand goes
            self.post_mark = S.post_for(m["s"])
            self.post_mark_end = S.post_for(m["s_end"]) if m["s_end"] != m["s"] else None
            self._shoulders = {}
            far = 0.0
            for _ in range(2):   # the times set the body's timing, which moves the contact a little: twice settles it
                self.t_reach0 = T["look"]
                t_reach = round((T["reach"][0] + (T["reach"][1] - T["reach"][0]) * far) * 30.0) / 30.0
                t_back = round((T["back"][0] + (T["back"][1] - T["back"][0]) * far) * 30.0) / 30.0
                self.t_touch = self.t_reach0 + t_reach
                self.t_s0 = self.t_touch + T["land"]
                self.t_s1 = self.t_s0 + self.stroke.duration
                self.t_lift = self.t_s1 + T["settle"]
                self.t_home = self.t_lift + t_back
                self.t_end = min(T["mark_most"], self.t_home + T["end"])
                self.t_home = min(self.t_home, self.t_end - 1.0 / 30.0)
                self._shoulders = {}
                tip, rot, _pole = self.tip_rot(self.t_touch)
                contact = rig.wrist_for_tip(tip, rot)
                far = max(0.0, min(1.0, ((contact - rw).length * k - 0.10) / 0.16))
            self.touch, self.lift = [self.t_touch], [self.t_lift]
            tip0, rot0, pole0 = self.tip_rot(self.t_touch)
            tip1, rot1, pole1 = self.tip_rot(self.t_lift)
            w0, w1 = rig.wrist_for_tip(tip0, rot0), rig.wrist_for_tip(tip1, rot1)
            d3 = (_on_board(b, c) - _on_board(b, a))
            d3 = d3.normalized() if d3.length > 1e-9 else Vector((0.0, 0.0, -1.0))
            phis = (S.ready["x"][3], m["x"][3])
            self.moves["reach"] = dict(t=(self.t_reach0, self.t_touch), q=(qr, rot0.to_quaternion()), pole=(rp, pole0),
                                       pts=[rw, rw + (w0 - rw) * 0.35 + n * (0.008 / k), w0 + n * (0.035 / k), w0],
                                       phi=phis)
            self.moves["return"] = dict(t=(self.t_lift, self.t_home), q=(rot1.to_quaternion(), qr), pole=(pole1, rp),
                                        pts=[w1, w1 + n * (0.04 / k) + d3 * (0.02 / k),
                                             rw + (w1 - rw) * 0.3 + n * (0.008 / k), rw], phi=(phis[1], phis[0]))
        for name in self.moves:
            self._fit_move(name)
        self.path_push = self._clear_station_paths()

    # -- the elbow's direction
    def bend_dir(self, pole):
        if isinstance(pole, Vector):
            return pole
        e0 = self.rig.elbow_idle
        return _q_part(e0.rotation_difference(self.elbow_writing), pole) @ e0

    def _pole_at(self, name, x):
        m = self.moves[name]
        pa, pb = m["pole"]
        px0, px1 = m["pole_x"]
        f = _minjerk((x - px0) / max(1e-6, px1 - px0))
        phi = m.get("phi")
        if phi is not None:
            # (2026-12-06) a way between the ready pose and a mark: the elbow's swing about the shoulder-to-wrist line
            # (the solver's phi) goes from one end's to the other's. A blend of the two ends' directions in space let
            # the elbow swing past both, into the board, while that line turned under it.
            t = m["t"][0] + x * (m["t"][1] - m["t"][0])
            sh, w = self.shoulder_at(t), self._path_at(name, x)
            ph = phi[0] + (phi[1] - phi[0]) * f + self._swing_out(name, x)
            return self.S.pole(sh, w, ph)
        return (_q_part(pa.rotation_difference(pb), f) @ pa).normalized()

    def _fit_move(self, name):
        self.moves[name].pop("swing", None)   # the elbow's swing out from the board is worked out again for the new way
        return _Plan._fit_move(self, name)

    def _swing_out(self, name, x):
        """(2026-12-06) Degrees the elbow swings out from the board at fraction x of a way between the ready pose and
        a mark, on top of the solver's swing (phi) going from one end's to the other's: where the arm would come
        nearer the board than at the nearer of the way's ends (ARM_SKIN, ROOM_M; never asking for more than they
        allow), it swings just as far as it needs (+ swings it away from the slate: _Station.pole). Worked out at 41
        points, spread with a smooth bump that never falls below what a point needs, and tapered to nothing at the
        ends, so the elbow neither snaps out nor whips the arm (applied point by point, it turned the arm at up to
        1100 deg/s)."""
        m = self.moves[name]
        tab = m.get("swing")
        if tab is None:
            m["swing"] = [0.0] * 41   # (while it is worked out, the poles asked for are the unswung ones)
            S, rig = self.S, self.rig
            phi = m["phi"]
            px0, px1 = m["pole_x"]
            t0, t1 = m["t"]

            def room(xx, ph):
                sh = self.shoulder_at(t0 + xx * (t1 - t0))
                w = self._path_at(name, xx)
                return S.arm_room(sh, rig.elbow_for(sh, w, S.pole(sh, w, ph)), w)

            need = min(0.0, room(0.0, phi[0]), room(1.0, phi[1]))
            raw = []
            for i in range(41):
                xx = i / 40.0
                ph = phi[0] + (phi[1] - phi[0]) * _minjerk((xx - px0) / max(1e-6, px1 - px0))
                extra = 0.0
                if room(xx, ph) < need:
                    lo, hi = 0.0, 70.0
                    if room(xx, ph + hi) < need:
                        extra = hi
                    else:
                        for _ in range(14):
                            mid = 0.5 * (lo + hi)
                            if room(xx, ph + mid) >= need:
                                hi = mid
                            else:
                                lo = mid
                        extra = hi
                raw.append(extra)
            span = 0.3 * 40.0
            tab = []
            for i in range(41):
                v = 0.0
                for j, r in enumerate(raw):
                    if r > 0.0:
                        d = abs(i - j) / span
                        if d < 1.0:
                            v = max(v, r * (1.0 - d * d * (3.0 - 2.0 * d)))
                tab.append(v * _smooth01(min(i, 40 - i) / 4.0))
            m["swing"] = tab
        u = min(1.0, max(0.0, x)) * 40.0
        i = min(39, int(u))
        return tab[i] + (tab[i + 1] - tab[i]) * (u - i)

    def share_at(self, name, x):
        """How much of the forearm's turn the forearm bone carries (0 at the idle, 1 holding the chalk)."""
        m = self.moves[name]
        px0, px1 = m["pole_x"]
        f = _minjerk((x - px0) / max(1e-6, px1 - px0))
        return f if name == "to_tray" else (1.0 - f if name == "back" else 1.0)

    # -- the body
    def body_state(self, t):
        S, T = self.S, STATION_TIMING
        st = dict(effort=0.0, w_leg=1.0, w_head=1.0, arm=1.0, look=S.watch)
        if self.kind == "take":
            w1, w2 = _ramp(t, 0.0, self.t_tray0), _ramp(t, self.t_up0, self.t_ready)
            st["post"] = _post_mix(_post_mix(self.idle_post, S.pick["post"], w1), S.ready_post, w2)
            st["arm"] = _minjerk((t - self.t_reach0) / (self.t_tray0 - self.t_reach0))
            # the look glides from the chalk in the tray up the roost as he rises (a switch at once turned his
            # head 30 deg in a frame)
            st["look"] = self.tray_centre.lerp(S.watch, _smooth01((t - self.t_up0) / 0.4))
            st["w_head"] = _ramp(t, 0.0, self.t_tray0 - 0.12)
            st["w_leg"] = _smooth01(w1 / 0.001)
        elif self.kind == "put":
            w1, w2 = _ramp(t, 0.0, self.t_tray1), _ramp(t, self.t_back0, self.t_end)
            st["post"] = _post_mix(_post_mix(S.ready_post, S.pick["post"], w1), self.idle_post, w2)
            st["arm"] = 1.0 - _minjerk((t - self.t_back0) / (self.t_release - self.t_back0))
            st["look"] = self.tray_centre
            st["w_head"] = 1.0 - _ramp(t, self.t_back0 + 0.1, self.t_end - 1.0 / 30.0)
            st["w_leg"] = _smooth01((1.0 - w2) / 0.001)
        elif self.kind == "hold":
            ph = t / self.t_end
            sway = 0.5 * (1.0 - math.cos(2.0 * math.pi * ph))
            breath = 0.5 * (1.0 - math.cos(4.0 * math.pi * ph))
            st["post"] = _post_add(S.ready_post, dict(wall=-0.008 * sway, sink=0.003 * sway - 0.002 * breath,
                                                      pelvis=1.2 * sway, lean_wall=1.0 * sway, breath=breath))
            # a glance up the roost and back, in the loop's second half
            g = _smooth01((ph - 0.42) / 0.12) * (1.0 - _smooth01((ph - 0.70) / 0.14))
            st["look"] = S.watch + (self.b["u"] * 0.35 + self.b["n"] * 0.5) * (g / self.k)
            st["sway"], st["breath"] = sway, breath
        else:
            # the body leans to the mark and back on the hand's own speed curve (_early_peak, the same times), so it
            # carries the hand: on a minimum-jerk ramp of its own it lagged the hand home and the wrist passed 8 cm
            # from his shoulder (the elbow at 142 deg)
            wp = _early_peak((t - self.t_reach0) / max(1e-6, self.t_touch - self.t_reach0)) * (
                1.0 - _early_peak((t - self.t_lift) / max(1e-6, self.t_home - self.t_lift)))
            at_mark = self.post_mark
            if self.post_mark_end is not None:   # a cross: the body moves along with the stroke (_solve_cross)
                at_mark = _post_mix(self.post_mark, self.post_mark_end,
                                    _smooth01((t - self.t_s0) / max(1e-6, self.t_s1 - self.t_s0)))
            st["post"] = _post_mix(S.ready_post, at_mark, wp)
            a, c = self.mark["start"], self.mark["end"]
            # (2026-12-06) the look glides: from up the roost to the stroke's start over the first half of the reach
            # (so the head is there before the hand), along the stroke, and back up the roost over the way home. A
            # look that switched at once, with the body leaning back under it, turned the head at up to 940 deg/s.
            if t < self.t_s0:
                st["look"] = S.watch.lerp(_on_board(self.b, a), _smooth01(t / max(1e-6, 0.5 * self.t_touch)))
            elif t <= self.t_s1:
                st["look"] = _on_board(self.b, self.stroke.at(t - self.t_s0))
            else:
                st["look"] = _on_board(self.b, c).lerp(S.watch, _smooth01((t - self.t_lift) / max(
                    1e-6, self.t_end - 2.0 / 30.0 - self.t_lift)))
            st["effort"] = _ramp(t, self.t_touch - 0.10, self.t_touch + 0.10) * (
                1.0 - _ramp(t, self.t_lift - 0.03, self.t_lift + 0.25))
        return st

    def _body_at(self, t):
        key = round(t, 6)
        got = self._shoulders.get(key)
        if got is None:
            st = self.body_state(t)
            _, pose = _station_pose(self.rig, self.b, st["post"], st["arm"], with_head=False)
            got = (pose["R_Upperarm"].translation.copy(), self.rig.head_clearance(pose, self.b))
            self._shoulders[key] = got
        return got

    # -- the chalk on the slate
    def tip_rot(self, t):
        """The chalk's tip, the hand's turn and the elbow's direction while the chalk is on the slate (a mark clip,
        t_touch to t_lift): resting at the stroke's start, along it, resting at its end."""
        rig, b, m = self.rig, self.b, self.mark
        if t <= self.t_s0:
            p2 = m["start"]
        elif t >= self.t_s1:
            p2 = m["end"]
        else:
            p2 = self.stroke.at(t - self.t_s0)
        rot = self.S.stroke_hand(m["x"], p2, m["mid"])
        sh = self.shoulder_at(t)
        pole = self.S.pole(sh, rig.wrist_for_tip(_on_board(b, p2, self.rim_off(rot)), rot), m["x"][3])
        out = rig.limit_wrist(rot, _on_board(b, p2), sh, pole)
        self.wrist_eased = max(self.wrist_eased, _angle_deg(rot.to_quaternion(), out.to_quaternion()))
        return _on_board(b, p2, self.rim_off(out)), out, pole

    # -- everything at time t
    def state(self, t):
        S, rig = self.S, self.rig
        st = self.body_state(t)
        st.update(tip=None, contact=False, tray=False, w_ik=1.0, w_hand=1.0, share=1.0)

        def move(name, t0, t1):
            x = min(1.0, max(0.0, (t - t0) / max(1e-6, t1 - t0)))
            st["wrist"], st["rot"], st["pole"] = self.move_hand(name, x)
            st["share"] = self.share_at(name, x)

        def ready():
            st["wrist"], st["rot"], st["pole"] = S.ready["wrist"], S.ready["rot"], S.ready["pole"]

        def at_tray():
            st["wrist"], st["rot"], st["pole"] = self.pick_wrist, self.rot_pick, S.pick["pole"]
            st["tip"], st["tray"] = self.tray_tip, True

        if self.kind == "take":
            if t < self.t_tray0:
                move("to_tray", self.t_reach0, self.t_tray0)
            elif t < self.t_up0:
                at_tray()
            elif t < self.t_ready:
                move("up", self.t_up0, self.t_ready)
            else:
                ready()
            st["w_ik"] = _ramp(t, 0.0, self.t_reach0)
        elif self.kind == "put":
            if t < self.t_tray1:
                move("down", self.t_down0, self.t_tray1)
            elif t < self.t_back0:
                at_tray()
            else:
                move("back", self.t_back0, self.t_release)
            st["w_ik"] = 1.0 - _ramp(t, self.t_release, self.t_end)
        elif self.kind == "hold":
            ready()
            sh = self.shoulder_at(t) - S.body(S.ready_post)["S"]
            drift = (self.b["d_along"] * (-0.004 * st["sway"]) + self.b["u"] * (0.003 * st["breath"])) / self.k
            st["wrist"] = S.ready["wrist"] + sh * 0.7 + drift
        else:
            if t < self.t_reach0:
                ready()
            elif t < self.t_touch:
                move("reach", self.t_reach0, self.t_touch)
            elif t <= self.t_lift:
                tip, rot, pole = self.tip_rot(t)
                st["tip"], st["rot"], st["pole"], st["contact"] = tip, rot, pole, True
                st["wrist"] = rig.wrist_for_tip(tip, rot)
            elif t < self.t_home:
                move("return", self.t_lift, self.t_home)
            else:
                ready()
        return st

    # -- keeping the ways clear of the slate and the tray (as _Plan.path_clearance and _clear_paths)
    def _clearance(self, name):
        rig, b, k = self.rig, self.b, self.k
        tip_l, knuckles = rig.chalk_tip_local, rig.knuckles_local
        depth = b["spec"]["tray_depth"]
        d_tip = d_kn = math.inf
        self._room = [math.inf, math.inf]   # (2026-12-06) the hand's skin off the slate, the elbow's room (metres)
        sunk = 0.0
        tray_move = name in self.TRAY_MOVES
        mv = self.moves[name]
        for i in range(1, 80):
            x = i / 80.0
            w, m, pole = self.move_hand(name, x)
            tip = w + m @ tip_l
            d_tip = min(d_tip, (tip - b["anchor"]).dot(b["n"]) * k)
            board_end = (name == "reach" and x > 0.8) or (name == "return" and x < 0.2)
            tray_end = tray_move and (w - self.pick_wrist).length * k < PICK_TURNED_M + 0.01
            kns = [w + m @ p for p in knuckles]
            if not (board_end or tray_end):
                d_kn = min(d_kn, min((p - b["anchor"]).dot(b["n"]) for p in kns) * k)
            if not tray_end and 0.1 <= x <= 0.9:   # the ends are the strokes' and the ready pose's own (the solver's)
                sk = self.S.skin_off(w, m)
                if sk is not None:
                    self._room[0] = min(self._room[0], sk)
                t = mv["t"][0] + x * (mv["t"][1] - mv["t"][0])
                sh = self.shoulder_at(t)
                el = rig.elbow_for(sh, w, self.bend_dir(pole))
                self._room[1] = min(self._room[1], self.S.arm_room(sh, el, w))
            if tray_end:
                continue
            pts = kns + ([] if (tip - self.tray_tip).length * k < 0.03 else [tip])
            for p in pts:
                if (p - b["anchor"]).dot(b["n"]) * k < depth + 0.01 and abs((p - b["anchor"]).dot(b["r"])) * k < 0.5 * TRAY_WIDTH + 0.01:
                    sunk = max(sunk, (self.tray_top_z - p.z) * k + 0.01)
        return d_tip, d_kn, sunk

    def _fold(self, name):
        """How much nearer his right shoulder the wrist comes on a move than at the nearer of the move's two ends
        (metres), and the way out from the shoulder at that moment, square to the move's chord (pose space)."""
        m = self.moves[name]
        t0, t1 = m["t"]
        best = None
        ends = []
        for i in range(41):
            x = i / 40.0
            w = self._path_at(name, x)
            sh = self.shoulder_at(t0 + x * (t1 - t0))
            d = (w - sh).length * self.k
            if i in (0, 40):
                ends.append(d)
            elif 3 <= i <= 37 and (best is None or d < best[0]):   # the ends themselves can't be bowed out
                best = (d, w - sh)
        chord = m["pts"][3] - m["pts"][0]
        away = best[1]
        if chord.length > 1e-9:
            c = chord.normalized()
            away = away - c * away.dot(c)
        n_ = self.b["n"]
        if away.dot(n_) < 0.0:   # never bowed toward the slate (it took the elbow into the board)
            away = away - n_ * away.dot(n_)
        return min(ends) - best[0], (away.normalized() if away.length > 1e-9 else None)

    def _clear_station_paths(self, knuckle_gap=0.02):
        pushed = {}
        for name, m in self.moves.items():
            pushed[name] = 0.0
            last = None
            for _ in range(12):
                d_tip, d_kn, sunk = self._clearance(name)
                deficit = max(-d_tip, knuckle_gap - d_kn, STATION_ARM.get("skin_m", 0.0065) - self._room[0])
                if deficit > 0.0005 and last is not None and deficit > last[0] - 0.0005:
                    # the last push off the slate did not help (what is near is at the path's ends): take it back
                    m["pts"][1], m["pts"][2] = last[1], last[2]
                    pushed[name] -= last[3]
                    self._fit_move(name)
                    break
                if deficit > 0.0005:
                    step = self.b["n"] * ((deficit + 0.005) / self.k)
                    last = (deficit, m["pts"][1].copy(), m["pts"][2].copy(), deficit + 0.005)
                    m["pts"][1], m["pts"][2] = m["pts"][1] + step, m["pts"][2] + step
                    pushed[name] += deficit + 0.005
                elif sunk > 0.0005:
                    step = Vector((0.0, 0.0, (sunk + 0.005) / self.k))
                    m["pts"][1], m["pts"][2] = m["pts"][1] + step, m["pts"][2] + step
                    pushed[name] += sunk + 0.005
                else:
                    # (a way to or from a mark that passes nearer his shoulder than both its ends folds the elbow
                    # past both: bowed out from the shoulder until it does not, by FOLD_SLACK_M at most)
                    dip, away = self._fold(name) if name in ("reach", "return") else (0.0, None)
                    if dip <= FOLD_SLACK_M or away is None:
                        break
                    step = away * ((dip + 0.003) / self.k)
                    m["pts"][1], m["pts"][2] = m["pts"][1] + step, m["pts"][2] + step
                    pushed[name] += dip + 0.003
                self._fit_move(name)
        return pushed


def _station_bake(rig, sess, plan, first=None, last=None, states=None):
    """Bake one station clip (as _bake): per frame the body's posture, the legs' IK holding the feet, the right
    arm's IK and the loose left arm; first / last: the exact pose ({bone: local matrix}) of the first and last
    frame (the idle's first frame or the ready pose), which the clip's own ends already meet. With states (a list
    of plan states) it bakes those instead of the clip's frames (the ready pose itself). Returns (frames, samples,
    reach error in metres, check dict)."""
    arm = rig.arm
    P = arm.pose.bones
    fps = rig.fps
    b = plan.b
    if states is None:
        n_frames = int(round(plan.t_end * fps))
        frames = list(range(n_frames + 1))
        states = [plan.state(f / fps) for f in frames]
        # the head follows its target a moment late (critically damped), and is on it again by the clip's end
        pos = None
        vel = Vector((0, 0, 0))
        omega = 2 * math.pi * 2.2
        dt = 1.0 / fps
        for f, st in zip(frames, states):
            target = st["look"]
            if pos is None:
                look0 = getattr(plan, "look0", None)
                pos = (look0 if look0 is not None else target).copy()
            for _ in range(4):
                h = dt / 4
                acc_v = (target - pos) * (omega * omega) - vel * (2 * omega)
                vel = vel + acc_v * h
                pos = pos + vel * h
            back = _ramp(f / fps, plan.t_end - 7.0 / fps, plan.t_end - 1.0 / fps)
            st["look"] = pos.lerp(target, back)
    else:
        frames = list(range(len(states)))
        n_frames = None
    pose0 = rig.fk(rig.base)
    knuckle_in_thigh0 = pose0["L_Thigh"].inverted() @ pose0["L_Mid1"].translation
    sess.arm_ik.influence = 0.0
    sess.hand_rot.influence = 0.0
    swings = []
    for st in states:
        _basis, pose = _station_pose(rig, b, st["post"], st["arm"], with_head=False)
        sess.apply_basis(_basis)
        for _side, _tgt, _pole, ik, cr in sess.legs:
            ik.influence = st["w_leg"]
            cr.influence = st["w_leg"]
        bpy.context.view_layer.update()
        want = P["L_Thigh"].matrix @ knuckle_in_thigh0
        sh = pose["L_Upperarm"].translation
        swings.append((pose["L_Mid1"].translation - sh).normalized().rotation_difference((want - sh).normalized()))
    turn_e0, _ = _forearm_turns(rig, pose0)
    check = {"flexion": 0.0, "extension": 0.0, "radial": 0.0, "ulnar": 0.0, "pronation": 0.0, "supination": 0.0,
             "elbow_model_mm": 0.0, "tip_behind_mm": 0.0, "knuckles_mm": math.inf, "chalk_off_square": 0.0,
             "elbow_max": 0.0, "elbow_min": math.inf, "arm_speed": 0.0, "head_mm": math.inf, "head_eased": 0.0,
             "tray_mm": 0.0, "wrist_step": 0.0, "wrist_jerk": 0.0, "reach": 0.0, "rim_mm": [math.inf, -math.inf],
             "skin_mm": math.inf, "elbow_room_mm": math.inf, "head_speed": 0.0}
    worst_t = {}
    prev_head = None
    prev_q = prev_w = None
    hand_local = []
    samples = []
    reach_err = 0.0
    arm_len = rig.upper_len + rig.fore_len

    def note(key, value, t):
        if value > check[key]:
            check[key] = value
            worst_t[key] = t

    for i, (f, st) in enumerate(zip(frames, states)):
        t = f / fps
        inner = n_frames is None or 0 < f < n_frames
        swing = swings[i] if (inner or (f == 0 and first is None) or (f == n_frames and last is None)) else None
        basis, pose = _station_pose(rig, b, st["post"], st["arm"], st["look"], st["w_head"], st["effort"], swing, st)
        check["head_mm"] = min(check["head_mm"], rig.head_clearance(pose, b) * 1000)
        note("head_eased", st.get("head_eased", 0.0), t)
        sess.apply_basis(basis)
        sess.place(sess.hand_ctrl, st["wrist"], st["rot"])
        shoulder = pose["R_Upperarm"].translation
        bend = plan.bend_dir(st["pole"])
        sess.place(sess.elbow_pole, shoulder + bend * (0.3 / rig.k))
        sess.arm_ik.influence = st["w_ik"]
        sess.hand_rot.influence = st["w_hand"]
        for _side, _tgt, _pole, ik, cr in sess.legs:
            ik.influence = st["w_leg"]
            cr.influence = st["w_leg"]
        bpy.context.view_layer.update()
        hand_m = P["R_Hand"].matrix
        tip_now = (hand_m @ rig.chalk_tip_local.to_4d()).to_3d()
        hand_rot = hand_m.to_3x3().normalized()
        if st["contact"] and st["tip"] is not None:
            reach_err = max(reach_err, (tip_now - st["tip"]).length * rig.k)
            # the rim of the chalk's end against the slate (its lowest point toward it)
            ax = rig.chalk_dir(hand_rot)
            a = ax.angle(-b["n"], 0.0)
            rim = ((tip_now - b["anchor"]).dot(b["n"]) * rig.k - CHALK_RADIUS * math.sin(min(a, 0.5 * math.pi))) * 1000
            check["rim_mm"] = [min(check["rim_mm"][0], rim), max(check["rim_mm"][1], rim)]
        if st.get("tray"):
            check["tray_mm"] = max(check["tray_mm"], (tip_now - st["tip"]).length * rig.k * 1000)
        sh, el, wr = (P[n].matrix.translation.copy() for n in ("R_Upperarm", "R_Forearm", "R_Hand"))
        quats = [P[n].matrix.to_quaternion() for n in ("R_Upperarm", "R_Forearm", "R_Hand")]
        # (2026-12-06) the held hand's skin off the slate (away from the tray) and the elbow's room off the board
        if not st.get("tray"):
            sk = plan.S.skin_off(wr, hand_rot)
            if sk is not None and sk * 1000 < check["skin_mm"]:
                check["skin_mm"] = sk * 1000
                worst_t["skin_mm"] = t
        er = plan.S.arm_room(sh, el, wr) * 1000
        if er < check["elbow_room_mm"]:
            check["elbow_room_mm"] = er
            worst_t["elbow_room_mm"] = t
        if prev_q is not None:
            note("arm_speed", max(_angle_deg(a_, c_) for a_, c_ in zip(prev_q, quats)) * fps, t)
        prev_q = quats
        hq = P["Head"].matrix.to_quaternion()
        if prev_head is not None and (n_frames is None or 0 < f <= n_frames):
            note("head_speed", _angle_deg(prev_head, hq) * fps, t)
        prev_head = hq
        elbow_bend, flex, dev, pron = rig.arm_angles(sh, el, wr, hand_rot)
        if prev_w is not None:
            note("wrist_step", max(abs(flex - prev_w[0]), abs(dev - prev_w[1])) * 30.0 / fps, t)
        prev_w = (flex, dev)
        note("flexion", flex, t)
        note("extension", -flex, t)
        note("radial", dev, t)
        note("ulnar", -dev, t)
        note("elbow_max", elbow_bend, t)
        check["elbow_min"] = min(check["elbow_min"], elbow_bend)
        note("reach", (wr - sh).length / arm_len, t)
        if pron is not None:
            note("pronation", pron, t)
            note("supination", -pron, t)
        if not st["contact"]:
            note("tip_behind_mm", -(tip_now - b["anchor"]).dot(b["n"]) * rig.k * 1000, t)
        else:
            kn = min((hand_m @ p.to_4d()).to_3d().dot(b["n"]) - b["anchor"].dot(b["n"]) for p in rig.knuckles_local)
            check["knuckles_mm"] = min(check["knuckles_mm"], kn * rig.k * 1000)
            note("chalk_off_square", math.degrees(rig.chalk_dir(hand_rot).angle(-b["n"])), t)
        if st["w_ik"] >= 0.999 and inner:
            note("elbow_model_mm", (rig.elbow_for(sh, wr, bend) - el).length * rig.k * 1000, t)
        if n_frames is not None and f == 0 and first is not None:
            local = {n: first[n].copy() for n in rig.keyed}
        elif n_frames is not None and f == n_frames and last is not None:
            local = {n: last[n].copy() for n in rig.keyed}
        else:
            local = {n: arm.convert_space(pose_bone=P[n], matrix=P[n].matrix, from_space="POSE", to_space="LOCAL")
                     for n in rig.keyed}
            m = {n: P[n].matrix.copy() for n in ("R_Upperarm", "R_Forearm", "R_Hand")}
            turn_e, turn_w = _forearm_turns(rig, m)
            want_e = turn_e0 + (FOREARM_SHARE * (turn_e + turn_w) - turn_e0) * st["share"]
            delta = want_e - turn_e
            if abs(delta) > 1e-7:
                elbow = m["R_Forearm"].translation
                axis = (m["R_Hand"].translation - elbow).normalized()
                spin = Matrix.Translation(elbow) @ Matrix.Rotation(delta, 4, axis) @ Matrix.Translation(-elbow)
                fa = spin @ m["R_Forearm"]
                local["R_Forearm"] = (m["R_Upperarm"] @ rig.rel["R_Forearm"]).inverted() @ fa
                local["R_Hand"] = (fa @ rig.rel["R_Hand"]).inverted() @ m["R_Hand"]
        hand_local.append(local["R_Hand"].to_quaternion())
        samples.append(local)
    # the hand bone's own turn against the forearm from frame to frame, as the hand system's wrist smoothing takes
    # it (hands._smooth_wrists: a frame whose turn differs from the mean of its neighbours' by more than
    # hands.WRIST_JERK_AIM, 3 degrees, would be moved, and the chalk with it)
    for i in range(1, len(hand_local)):
        if hand_local[i].dot(hand_local[i - 1]) < 0.0:
            hand_local[i] = -hand_local[i]
    if len(hand_local) >= 3:
        ref = hand_local[0]
        X = []
        for q in hand_local:
            d = ref.inverted() @ q
            ang = 2.0 * math.acos(max(-1.0, min(1.0, d.w)))
            v = Vector((d.x, d.y, d.z))
            X.append(v.normalized() * math.degrees(ang) if v.length > 1e-12 else Vector((0.0, 0.0, 0.0)))
        for i in range(1, len(X) - 1):
            note("wrist_jerk", (X[i] - (X[i - 1] + X[i + 1]) * 0.5).length, frames[i] / fps)
    check["worst_t"] = worst_t
    return frames, samples, reach_err, check


def _station_warnings(name, plan, reach_err, check):
    """As _warnings, with the hand system's own limits for what it would correct (which would move the chalk)."""
    out = []
    lim = WRIST_LIMITS
    words = {"flexion": "bent toward the palm", "extension": "bent back", "radial": "bent toward the thumb",
             "ulnar": "bent toward the little finger", "pronation": "forearm turned palm-down",
             "supination": "forearm turned palm-up"}
    for key, text in words.items():
        if check[key] > lim[key][1] + 3.0:
            out.append("wrist %s %.0f deg at %.2f s (limit about %.0f)" % (text, check[key], check["worst_t"][key],
                                                                         lim[key][1]))
    if check["radial"] > 14.5:
        out.append("wrist bent toward the thumb %.1f deg at %.2f s: past 15 the hand system turns the arm, and the "
                   "chalk leaves its stroke" % (check["radial"], check["worst_t"]["radial"]))
    if check["wrist_jerk"] > 2.8:
        out.append("the hand's turn against the forearm jerks %.1f deg at %.2f s: past 3 the hand system smooths it, "
                   "and the chalk leaves its stroke" % (check["wrist_jerk"], check["worst_t"]["wrist_jerk"]))
    if reach_err > 0.002:
        out.append("the chalk misses its stroke by up to %.0f mm: the mark is out of Rafi's reach" % (reach_err * 1000))
    if check["tray_mm"] > 2.0:
        out.append("the hand misses the chalk in the tray by up to %.0f mm" % check["tray_mm"])
    if check["tip_behind_mm"] > 0.5:
        out.append("the chalk tip goes %.0f mm behind the slate's surface off the strokes at %.2f s" % (
            check["tip_behind_mm"], check["worst_t"]["tip_behind_mm"]))
    if check["knuckles_mm"] < 20.0:
        out.append("the knuckle joints come within %.0f mm of the slate while drawing" % check["knuckles_mm"])
    if check["chalk_off_square"] > 60.0:
        out.append("the chalk meets the slate %.0f deg off square" % check["chalk_off_square"])
    if check["elbow_max"] > 140.0:
        out.append("the elbow bends %.0f deg" % check["elbow_max"])
    if check["arm_speed"] > 700.0:
        out.append("the arm whips round at %.0f deg/s at %.2f s" % (check["arm_speed"], check["worst_t"]["arm_speed"]))
    if check["head_mm"] < HEAD_CLEARANCE[1] * 1000.0 - 5.0:
        out.append("the head comes within %.0f mm of the slate's plane" % check["head_mm"])
    # (2026-12-06) the brief's "no skin within 4 mm of the slate", with 0.5 mm to spare for the fingers' own motion
    if check.get("skin_mm", math.inf) < 4.5:
        out.append("the held hand's skin comes within %.1f mm of the slate at %.2f s" % (
            check["skin_mm"], check["worst_t"].get("skin_mm", -1.0)))
    if check.get("head_speed", 0.0) > 720.0:
        out.append("the head whips round at %.0f deg/s at %.2f s" % (check["head_speed"], check["worst_t"]["head_speed"]))
    if check.get("elbow_room_mm", math.inf) < -2.0:
        out.append("the arm comes %.1f mm nearer the board than its skin allows at %.2f s" % (
            -check["elbow_room_mm"], check["worst_t"].get("elbow_room_mm", -1.0)))
    return ["CHALK WARNING %s: %s" % (name, w) for w in out]


def _write_station_action(rig, name, frames, samples, plan):
    """The keys (as _write_action) and the clip's extras (see the station's notes above)."""
    arm = rig.arm
    ad = arm.animation_data
    prev = (ad.action, getattr(ad, "action_slot", None))
    old = bpy.data.actions.get(name)
    if old is not None:
        old.name = name + ".old"
    act = bpy.data.actions.new(name)
    ad.action = act
    for n in rig.keyed:
        locs, quats, scales = [], [], []
        last = None
        for smp in samples:
            loc, rot, sca = smp[n].decompose()
            if last is not None and rot.dot(last) < 0:
                rot = -rot
            last = rot
            locs.append(loc)
            quats.append(rot)
            scales.append(sca)
        base = 'pose.bones["%s"]' % n
        for path, vals, width in (("location", locs, 3), ("rotation_quaternion", quats, 4), ("scale", scales, 3)):
            for i in range(width):
                fc = act.fcurve_ensure_for_datablock(arm, "%s.%s" % (base, path), index=i, group_name=n)
                kp = fc.keyframe_points
                kp.add(len(frames))
                co = []
                for fr, v in zip(frames, vals):
                    co += [float(fr), v[i]]
                kp.foreach_set("co", co)
                for key in kp:
                    key.interpolation = "LINEAR"
                fc.update()
    fps = rig.fps
    T = STATION_TIMING
    k = rig.k
    bb = plan.b
    spec_b = bb["spec"]
    act["chalk_seconds"] = round(frames[-1] / fps, 4)
    act["chalk_board_anchor_m"] = [round(c * k, 4) for c in bb["anchor"]]
    act["chalk_tray_m"] = [round(c * k, 4) for c in plan.tray_centre]
    top_mid = _on_board(bb, (0.0, spec_b["tray_top"]), 0.0)
    hole = _tray(bb)["top"]
    act["chalk_tray_box_m"] = ([round(c * k, 5) for c in top_mid] + [round(c, 5) for c in bb["n"]]
                               + [round(c, 5) for c in bb["u"]] + [round(c, 5) for c in bb["r"]]
                               + [TRAY_WIDTH, spec_b["tray_depth"], TRAY_THICK]
                               + [round(c * k, 5) for c in hole] + [TRAY_HOLE_RADIUS])
    act["chalk_station_m"] = [round(c, 4) for c in bb["origin_board"]]
    act["chalk_station_yaw_deg"] = round(bb["yaw_deg"], 3)
    if plan.kind == "take":
        closed = plan.t_tray0 + T["pinch_close"][1]
        act["chalk_show_s"] = round(closed - T["show_early"], 4)
        act["chalk_pinch_s"] = [round(plan.t_tray0 + T["pinch_close"][0], 4), round(closed, 4)]
        act["chalk_tray_s"] = [round(plan.t_tray0, 4), round(plan.t_up0, 4)]
    elif plan.kind == "put":
        act["chalk_hide_s"] = round(plan.t_tray1, 4)
        act["chalk_pinch_s"] = [round(plan.t_tray1 + T["pinch_open"][0], 4), round(plan.t_tray1 + T["pinch_open"][1], 4)]
        act["chalk_tray_s"] = [round(plan.t_tray1, 4), round(plan.t_back0, 4)]
    elif plan.kind == "mark":
        m = plan.mark
        act["chalk_mark"] = int(plan.index)
        act["chalk_touch_s"] = [round(x, 4) for x in plan.touch]
        act["chalk_lift_s"] = [round(x, 4) for x in plan.lift]
        p0, p1 = _on_board(bb, m["start"]), _on_board(bb, m["end"])
        act["chalk_stroke_m"] = [round(c * k, 4) for c in p0] + [round(c * k, 4) for c in p1]
        ax, ay, _az = bb["station"]["anchor"]
        act["chalk_stroke_board_m"] = [round(ax + m["start"][0], 4), round(ay + m["start"][1], 4),
                                       round(ax + m["end"][0], 4), round(ay + m["end"][1], 4)]
    ad.action = prev[0]
    if prev[0] is not None and prev[1] is not None and hasattr(ad, "action_slot"):
        try:
            ad.action_slot = prev[1]
        except Exception:
            pass
    if old is not None:
        bpy.data.actions.remove(old)
    return act


STATION_NAMES = ["chalk_take", "chalk_hold"] + ["chalk_mark_%02d" % i for i in range(1, 11)] + ["chalk_put"]


def resolve_station(arm, station=None, height=1.1, idle="idle"):
    """Where the station puts Rafi and the board (metres): his origin and turn in the board's frame, and the
    anchor, the slate's normal, up and right and the chalk in the tray in his root axes."""
    rig = _Rig(arm, height, idle)
    b = _station_board(rig, station)
    k = rig.k
    return {"origin_board_m": tuple(round(c, 4) for c in b["origin_board"]), "yaw_deg": round(b["yaw_deg"], 3),
            "anchor": tuple(round(c * k, 4) for c in b["anchor"]), "normal": tuple(round(c, 4) for c in b["n"]),
            "up": tuple(round(c, 4) for c in b["u"]), "right": tuple(round(c, 4) for c in b["r"]),
            "chalk_in_tray": tuple(round(c * k, 4) for c in _tray(b)["centre"]),
            "strokes": {i: (kind, a, c) for i, (kind, a, c) in station_strokes(b).items()}}


def make_station_actions(arm, station=None, height=1.1, idle="idle", verbose=True, only=None, hand_skin=None):
    """Build the station's clips on Rafi's armature and return them: chalk_take, chalk_hold, chalk_mark_01 to
    chalk_mark_10 and chalk_put (STATION_NAMES; only: a list of those names, for trying things).

    station: a dict overriding any STATION key. The rest as make_chalk_actions. chalk_take starts on the idle's
    first frame and chalk_put ends on it; every other end is the ready pose, the same keys in every clip, so they
    follow each other without a blend. Finger bones are not keyed: the hand system adds the chalk hold
    (hands.BEHAVIORS' station rows; apply it to chalk_hold first, whose first frame the others' fingers start or
    end on). hand_skin: the held hand's skin (hands.pinch_skin(rig)), kept ROOM_M and more off the slate."""
    rig = _Rig(arm, height, idle)
    b = _station_board(rig, station)
    S = _Station(rig, b, verbose=verbose, hand_skin=hand_skin)
    wanted = [n for n in STATION_NAMES if only is None or n in only]
    actions = []
    with _Session(rig) as sess:
        if verbose:
            print("CHALK station: idle legs reproduced by IK within %.2f mm, right arm within %.2f mm" % (
                sess.calib_error * rig.k * 1000, sess.arm_calib_error * rig.k * 1000))
        hold = _StationClip(S, "hold")
        _f, smp, _e, _c = _station_bake(rig, sess, hold, states=[hold.state(0.0)])
        ready_local = smp[0]
        base_local = {n: rig.base[n].copy() for n in rig.keyed}
        for name in wanted:
            kind = {"chalk_take": "take", "chalk_hold": "hold", "chalk_put": "put"}.get(name, "mark")
            index = int(name[-2:]) if kind == "mark" else 0
            first = base_local if kind == "take" else ready_local
            last = base_local if kind == "put" else ready_local
            scales = [1.0, 1.0]
            plan = hold if kind == "hold" else _StationClip(S, kind, index)
            frames, samples, err, check = _station_bake(rig, sess, plan, first, last)
            if kind in ("take", "put"):
                # a way on which the arm turns too fast or the wrist steps too far takes longer (as above), each of the
                # clip's two ways on its own, in steps of at most a quarter (2026-12-06: one factor for both made
                # chalk_take and chalk_put 1.6 times as long, 1.93 and 1.90 s, where one way needed it)
                ways = ("to_tray", "up") if kind == "take" else ("down", "back")
                for _ in range(8):
                    over = [(key, check[key] / aim) for key, lim, aim in (
                        ("arm_speed", MOVE_SPEED[0], MOVE_SPEED[1]), ("wrist_step", WRIST_STEP[0], WRIST_STEP[1]),
                        ("wrist_jerk", 2.6, 2.2)) if check[key] > lim]
                    if not over:
                        break
                    new = list(scales)
                    for key, ratio in over:
                        tw = check["worst_t"].get(key)
                        i = 0 if (tw is not None and tw <= plan.moves[ways[0]]["t"][1] + 1.0 / 30.0) else 1
                        new[i] = min(1.6, max(new[i], scales[i] * min(ratio, 1.25)))
                    if new == scales:
                        break
                    scales = new
                    plan = _StationClip(S, kind, index, scales=scales)
                    frames, samples, err, check = _station_bake(rig, sess, plan, first, last)
            act = _write_station_action(rig, name, frames, samples, plan)
            actions.append(act)
            if verbose:
                print("CHALK %-14s %.3f s (%d frames at 30 fps)%s; wrist at most %.0f toward the palm, %.0f back, %.0f "
                      "toward the thumb, %.0f toward the little finger; forearm %.0f palm-down, %.0f palm-up; elbow "
                      "%.0f to %.0f; reach up to %.0f %% of the arm; arm turns at most %.0f deg/s; the hand's turn "
                      "against the forearm jerks %.1f deg at most; wrist limits turned the hand %.1f deg; arm model "
                      "vs IK elbow %.1f mm; head %.0f mm or more off the slate's plane (its bow eased by up to %.0f "
                      "%%); ways %.2fx / %.2fx as long; pushed %s mm" % (
                          name, plan.t_end, round(plan.t_end * 30),
                          ("; touches %.3f (%g), leaves %.3f (%g); chalk %.0f deg off square at most; tip within "
                           "%.2f mm of the stroke, rim %.2f to %.2f mm off the slate; knuckles %.0f mm off it" % (
                               plan.touch[0], round(plan.touch[0] * 30, 2), plan.lift[0], round(plan.lift[0] * 30, 2),
                               check["chalk_off_square"], err * 1000, check["rim_mm"][0], check["rim_mm"][1],
                               check["knuckles_mm"])) if kind == "mark" else (
                              "; the tip within %.1f mm of the chalk in the tray" % check["tray_mm"]
                              if kind in ("take", "put") else ""),
                          check["flexion"], check["extension"], check["radial"], check["ulnar"], check["pronation"],
                          check["supination"], check["elbow_min"], check["elbow_max"], check["reach"] * 100,
                          check["arm_speed"], check["wrist_jerk"], plan.wrist_eased, check["elbow_model_mm"],
                          check["head_mm"], check["head_eased"] * 100, scales[0], scales[1],
                          {n_: round(v * 1000) for n_, v in plan.path_push.items()}))
            for line in _station_warnings(name, plan, err, check):
                print(line)
    return actions
