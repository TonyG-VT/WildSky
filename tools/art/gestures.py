# Rafi's chalk gestures: chalk_mark, chalk_cross and chalk_write, made in Blender with IK and baked to keys.
"""Rafi's chalk-tally gestures for his chalk board, made in Blender with IK and baked to plain keys.

The slice contract says Rafi "chalks tallies at the roost" and "chalks a tally for each Gearling home, in
fives, with the number underneath". These actions move Rafi only; the marks on the board are not part of them.

    make_chalk_actions(arm, board=None, height=1.1)  ->  [chalk_mark, chalk_cross, chalk_write]

- chalk_mark: one short downward stroke (a tally mark).
- chalk_cross: the diagonal stroke across four marks that makes five.
- chalk_write: a small numeral written underneath (traced as a "3"; pass numerals="0123456789" to also get
  chalk_write_0 ... chalk_write_9, each tracing its own digit; "10" is "1" then "0").

Rafi draws right-handed. That is a working choice made for this module: nobody has said which hand he uses.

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
    for act in chalk:                              # the chalk hold, without the hand system's keep-out turn
        hands.apply(arm, act, behavior=dict(hands.behavior_for(act.name), clear=False), rig=rig)
    actions += chalk
    actions += hands.add_pose_actions(arm, rig)
    hands.add_sockets(arm, rig)

Why this order: these actions start and end exactly on the idle's first frame, so they are made from the idle
as the hand system leaves it (its keep-out turns the arms of Tripo's idle out of his thighs). hands.apply then
adds the chalk hold (right hand pinching the chalk, left hand relaxed) and spreads the forearm's turn along the
twist bones; it moves no other bone, so the chalk stays on its strokes. Its keep-out stays off for these
actions (hands.BEHAVIORS says so for them; clear=False above keeps it off if that ever changes): their arms
already keep off his body, and its turns could otherwise reach into the strokes. With numerals= the same loop
covers chalk_write_0 ... chalk_write_9, which hands.behavior_for gives chalk_write's hold. These actions key
no finger bones, so without hands.apply the fingers keep their rest pose, which on Rafi's v3.0 file puts them
up to 14 mm through the slate while he draws.

height is the standing height character_kit.py scales the armature to (1.1 for Rafi). The board below is given
in metres at that final size; the armature may be scaled already or not. Each action carries its timing as
custom properties (chalk_touch_s, chalk_lift_s, chalk_show_s, chalk_hide_s, chalk_pinch_s, chalk_seconds,
chalk_board_anchor_m); the glTF export writes them as the animation's "extras" only when export_extras=True is
passed to it. The hand holds the chalk from chalk_show_s to chalk_hide_s (seconds from the clip's start): the
game shows the stick in R_PinchSocket over that time, which starts as the pads close on it, a little before the
pinch is fully closed, and ends just after the hand starts to open (TIMING show_early, hide_late).
chalk_pinch_s = [close starts, closed, opening starts,
open]: hands.apply closes the right hand from the idle's first-frame shape into the pinch over the first two
(during the reach, index first, little finger last, the thumb closing over) and opens it again over the last
two (on the way back), so the fingers, like the body, start and end exactly on the idle's first frame. Where
the chalk comes from and goes (a pocket, the board's ledge) is not decided here.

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
- The test renders used a slate 0.56 m wide and 0.40 m tall, centred left-right on the anchor with its top
  0.12 m above it (so it spans 0.52 m to 0.92 m above the ground). Drawing anywhere other than the anchor
  needs the engine's IK to move the hand by the same offset.

Board keys: relative_to ("stance" or "root"), forward, right, height (metres), turn (degrees; positive turns
the slate's face toward Rafi's left), tilt (degrees; positive leans the top away from him), mark_height,
mark_gap, cross_from, cross_to, numeral_center, numeral_size (metres, on the slate from the anchor), numeral.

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
(character_kit.py's scene runs at 24 fps) and the glTF export writes seconds. In order: the head starts to
turn (2 frames), the hand rises to the board (18 frames; it is already turned when the chalk lands), the chalk
rests a frame, draws, rests a frame, lifts and follows through (6 frames), Rafi looks at the result (about
8 frames), the arm comes back down (16.5 frames) and settles into the idle's own pose (3 frames). With the
default board (seconds, and frames at 30 fps):

- chalk_mark: 2.167 s (65 frames); the chalk touches at 0.667 (20) and leaves at 1.033 (31).
- chalk_cross: 2.333 s (70 frames); touches at 0.667 (20), leaves at 1.133 (34).
- chalk_write ("3"): 2.833 s (85 frames); touches at 0.667 (20), leaves at 1.600 (48).
- chalk_write_0 ... _9 (numerals="0123456789"): all touch at 0.667 (20). They leave at 0: 1.667 (50);
  1: 1.200 (36); 2, 3 and 9: 1.600 (48); 6: 1.700 (51); 7: 1.367 (41); 8: 1.867 (56); and they last 2.833 s
  (85 frames), except 1 (2.333 s, 70), 7 (2.500 s, 75) and 8 (3.000 s, 90). 4 and 5 take two strokes: 4
  touches at 0.667 and 1.533 (20, 46), leaves at 1.267 and 1.867 (38, 56) and lasts 3.000 s (90); 5 touches
  at 0.667 and 1.700 (20, 51), leaves at 1.433 and 1.967 (43, 59) and lasts 3.167 s (95).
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
}

TIMING = {  # seconds; each phase is a whole number of frames at 30 fps
    "reach_start": 2 / 30,  # the head starts to turn first, then the arm sets off
    "reach": 18 / 30,  # from the idle to the chalk on the board
    "settle": 1 / 30,  # chalk on the board before the stroke moves, and again before it leaves
    "mark": 9 / 30,  # one tally mark
    "cross": 12 / 30,  # the cross through four marks
    "numeral_speed": 0.20,  # mean speed along a numeral, metres per second (rounded up to whole frames)
    "between": 8 / 30,  # chalk lifted between two strokes of one numeral
    "lift": 6 / 30,  # chalk leaves the board and follows through
    "hold": 7.5 / 30,  # a look at the result (it also takes up the rounding of the end to whole frames)
    "return": 16.5 / 30,  # back down to the idle
    "release": 3 / 30,  # the hand is back where the idle has it; the arm settles into the idle's own pose
    "pinch_from": 3 / 30,  # the right hand starts closing on the chalk this long after the clip starts...
    "pinch_lead": 2 / 30,  # ...and holds it this long before the chalk first touches the board
    "open_by": 2 / 30,  # on the way back it opens from the start of the return to this long before the end
    # the stick shows this long before the pinch is closed (the thumb, index and middle pads are then within a
    # millimetre of it; they close on it in ripple order, the thumb last) and hides this long after the hand
    # starts to open (before the pads leave it), so it is in the hand while the hand is closed round it
    "show_early": 4 / 30,
    "hide_late": 1.5 / 30,
}

# If the arm would turn faster than the first number (degrees per second) on the way up or down (a board far
# from the idle hand), that move is made longer so it peaks near the second, by at most the third times.
# The default board's moves peak at about 460 deg/s and are not changed.
MOVE_SPEED = (600.0, 560.0, 1.6)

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
CORNER_DWELL_S = 0.05   # seconds the chalk stops at a corner before setting off the new way (1-2 frames)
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


# ---------------------------------------------------------------------------------------------- the timeline

class _Plan:
    """Everything that moves in one action, as functions of time (seconds)."""

    def __init__(self, rig, b, name, strokes, look_at, reach_scale=1.0, return_scale=1.0):
        self.rig, self.b, self.name, self.strokes = rig, b, name, strokes
        T = TIMING
        k = rig.k
        self.k = k
        self.anchor_pose = b["anchor"]
        self.scales = (reach_scale, return_scale)
        # a longer way up or down (a board far from the idle hand) takes whole frames longer (at 30 fps)
        reach = math.ceil(T["reach"] * reach_scale * 30.0 - 1e-6) / 30.0 if reach_scale > 1.0 else T["reach"]
        back = T["return"] * return_scale if return_scale > 1.0 else T["return"]
        self.touch, self.lift = [], []
        t = T["reach_start"] + reach
        self.t_reach0 = T["reach_start"]
        self.t_touch0 = t
        self.segments = []  # (t0, t1, kind, data)
        for i, s in enumerate(strokes):
            self.touch.append(t)
            t0 = t + T["settle"]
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
        end = self.t_hold + T["hold"] + back + T["release"]
        step = 1.0 / 6.0  # whole frames at both 24 and 30 fps
        end_r = math.ceil(end / step - 1e-6) * step
        self.t_return = self.t_hold + T["hold"] + (end_r - end)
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
        self.rot_hold = self.after_rot(self.t_return)  # the turn the hand comes back down from
        self.q_first = self.rot_first.to_quaternion()
        if self.q_first.dot(self.q0) < 0:
            self.q_first = -self.q_first
        self.q_last = self.rot_hold.to_quaternion()
        if self.q_last.dot(self.q0) < 0:
            self.q_last = -self.q_last
        self.contact_wrist = rig.wrist_for_tip(self.first_tip, self.rot_first)
        self.hold_wrist = rig.wrist_for_tip(self.hold_tip, self.rot_hold)
        fwd = Vector((1, 0, 0))
        out = Vector((0, -1, 0)) * (PATH["out"] / k)  # his right: the drawing hand comes up off his thigh
        d = self.contact_wrist - self.wrist0
        self.reach_c1 = self.wrist0 + d * PATH["reach_early"] + fwd * (PATH["reach_forward"] / k) + out
        self.reach_c2 = self.contact_wrist + b["n"] * (PATH["reach_approach"] / k)
        d = self.wrist0 - self.hold_wrist
        self.return_c1 = self.hold_wrist + b["n"] * (PATH["return_leave"] / k)
        self.return_c2 = self.wrist0 - d * PATH["return_late"] + fwd * (PATH["return_forward"] / k) + out
        # the arm's angles at both ends of the way up and the way down (kept exactly; see move_hand)
        q0m, qfm, qlm = self.q0.to_matrix(), self.q_first.to_matrix(), self.q_last.to_matrix()
        self.reach_ends = [self._angles_at(self.t_reach0, self.wrist0, q0m, 0.0),
                           self._angles_at(self.t_touch0, self.contact_wrist, qfm, 1.0)]
        self.return_ends = [self._angles_at(self.t_return, self.hold_wrist, qlm, 1.0),
                            self._angles_at(self.t_release, self.wrist0, q0m, 0.0)]
        self.path_push = self._clear_paths()

    def bend_dir(self, pole):
        """Where the elbow bends at pole progress 0 (the idle's way) to 1 (ELBOW_DIRECTION), as the bake's pole."""
        e0 = self.rig.elbow_idle
        return _q_part(e0.rotation_difference(self.elbow_writing), pole) @ e0

    def _angles_at(self, t, wrist, rot, pole):
        rig = self.rig
        sh = self.shoulder_at(t)
        return rig.arm_angles(sh, rig.elbow_for(sh, wrist, self.bend_dir(pole)), wrist, rot)

    def move_hand(self, reach, x):
        """Wrist, hand turn and elbow-pole progress at fraction x of the way up (reach) or back down. The turn
        is a blend between its two ends, eased (about the wrist) inside WRIST_LIMITS where the blend would bend
        the wrist further than both ends do."""
        if reach:
            t = self.t_reach0 + x * (self.t_touch0 - self.t_reach0)
            w = _bezier(self.wrist0, self.reach_c1, self.reach_c2, self.contact_wrist, _minjerk(x))
            rot = self.q0.slerp(self.q_first, _minjerk(x / 0.85)).to_matrix()  # turned before it lands
            pole = _minjerk(x / 0.8)
            ends = self.reach_ends
        else:
            t = self.t_return + x * (self.t_release - self.t_return)
            w = _bezier(self.hold_wrist, self.return_c1, self.return_c2, self.wrist0, _minjerk(x))
            rot = self.q_last.slerp(self.q0, _minjerk((x - 0.1) / 0.9)).to_matrix()  # leaves, then relaxes
            pole = 1.0 - _minjerk((x - 0.15) / 0.85)
            ends = self.return_ends
        if 0.0 < x < 1.0:
            rig = self.rig
            sh = self.shoulder_at(t)
            el = rig.elbow_for(sh, w, self.bend_dir(pole))
            rot = rig.ease_turn(rot, sh, el, w, _widened(ends, x))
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
        for the drawing phases (t_touch0..t_lift)."""
        for (t0, t1, kind, data) in self.segments:
            if t0 - 1e-9 <= t <= t1 + 1e-9:
                if kind == "rest":
                    return _on_board(self.b, data), (self.writing_rot(data, t) if with_rot else None), True
                if kind == "stroke":
                    p2 = data.at(t - t0)
                    return _on_board(self.b, p2), (self.writing_rot(p2, t) if with_rot else None), True
                if kind == "hop":
                    a, c = data
                    s = _minjerk((t - t0) / (t1 - t0))
                    pa, pc = _on_board(self.b, a), _on_board(self.b, c)
                    lift = 0.012 / self.k
                    p = _bezier(pa, pa + self.b["n"] * lift, pc + self.b["n"] * lift, pc, s)
                    rot = None
                    if with_rot:
                        ra = self.writing_rot(a, t0).to_quaternion()
                        rc = self.writing_rot(c, t1).to_quaternion()
                        if rc.dot(ra) < 0:
                            rc = -rc
                        rot = ra.slerp(rc, s).to_matrix()
                    return p, rot, (s <= 0.0 or s >= 1.0)
        return None, None, False

    def after_tip(self, t):
        """The chalk tip after the last stroke: it lifts off and follows through (t_lift..t_hold), then drifts a
        little further off while Rafi looks at what he drew (t_hold..t_return)."""
        b, k = self.b, self.k
        if t <= self.t_hold:
            s = _minjerk((t - self.t_lift) / (self.t_hold - self.t_lift))
            p_end = _on_board(b, self.strokes[-1].end)
            return _bezier(p_end, p_end + b["n"] * (0.02 / k), self.lift_tip - b["n"] * (0.005 / k), self.lift_tip, s)
        s = _smooth01((t - self.t_hold) / max(1e-6, self.t_return - self.t_hold))
        return self.lift_tip.lerp(self.hold_tip, s)

    def body_state(self, t):
        """What the body follows at time t: how far the arm is raised toward the board (0 at the idle, 1
        drawing), where the head looks, the weights of the body, head and legs, and the drawing effort."""
        st = {}
        if t < self.t_touch0:
            x = max(0.0, (t - self.t_reach0) / (self.t_touch0 - self.t_reach0))
            st["arm"] = _minjerk(x)
            st["look"] = self.first_tip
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
            st["look"] = self.look_at
        st["w_body"] = _ramp(t, 0.0, self.t_touch0 + 0.05) * (1.0 - _ramp(t, self.t_return + 0.05, self.t_end))
        st["w_head"] = _ramp(t, 0.0, self.t_touch0 - 0.12) * (1.0 - _ramp(t, self.t_return + 0.15, self.t_end))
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
        own. The hand's path, its turn and the elbow's direction each follow their own smooth timing."""
        rig = self.rig
        st = self.body_state(t)
        if t < self.t_touch0:
            x = max(0.0, (t - self.t_reach0) / (self.t_touch0 - self.t_reach0))
            st["wrist"], st["rot"], st["pole"] = self.move_hand(True, x)
            st["tip"] = None
            st["contact"] = False
        elif t <= self.t_lift:
            tip, rot, contact = self.tip_and_rot(t)
            st["tip"], st["rot"], st["contact"] = tip, rot, contact
            st["wrist"] = rig.wrist_for_tip(tip, rot)
            st["pole"] = 1.0
        elif t <= self.t_return:
            tip = self.after_tip(t)
            rot = self.after_rot(t, tip)
            st["tip"], st["rot"], st["contact"] = tip, rot, False
            st["wrist"] = rig.wrist_for_tip(tip, rot)
            st["pole"] = 1.0
        else:
            x = min(1.0, (t - self.t_return) / max(1e-6, self.t_release - self.t_return))
            st["wrist"], st["rot"], st["pole"] = self.move_hand(False, x)
            st["tip"] = None
            st["contact"] = False
        st["w_ik"] = _ramp(t, 0.0, self.t_reach0) * (1.0 - _ramp(t, self.t_release, self.t_end))
        st["w_hand"] = 1.0  # the hand's turn is always the target's (its target starts and ends on the idle's)
        return st

    def path_clearance(self, reach):
        """On the way up (reach) or back down: the chalk tip's and the knuckles' least distance in front of the
        slate's surface, metres (the knuckles away from the board end of the path, the last or first tenth)."""
        rig, b, k = self.rig, self.b, self.k
        tip_l, knuckles = rig.chalk_tip_local, rig.knuckles_local
        d_tip = d_kn = math.inf
        for i in range(1, 60):
            x = i / 60.0
            w, m, _ = self.move_hand(reach, x)
            d_tip = min(d_tip, (w + m @ tip_l - b["anchor"]).dot(b["n"]) * k)
            if (x <= 0.9) if reach else (x >= 0.1):
                d_kn = min(d_kn, min((w + m @ p - b["anchor"]).dot(b["n"]) for p in knuckles) * k)
        return d_tip, d_kn

    def _clear_paths(self, knuckle_gap=0.02):
        """Push the way up and the way back down out from the slate (along its normal) if the chalk tip would
        pass behind its surface or the knuckle joints come within knuckle_gap of it. The default board needs no
        push; a board a caller moves might. Returns the push of each path, metres."""
        pushed = [0.0, 0.0]
        for i, reach in ((0, True), (1, False)):
            for _ in range(15):
                d_tip, d_kn = self.path_clearance(reach)
                deficit = max(-d_tip, knuckle_gap - d_kn)
                if deficit <= 0.0005:
                    break
                step = self.b["n"] * ((deficit + 0.005) / self.k)
                if reach:
                    self.reach_c1, self.reach_c2 = self.reach_c1 + step, self.reach_c2 + step
                else:
                    self.return_c1, self.return_c2 = self.return_c1 + step, self.return_c2 + step
                pushed[i] += deficit + 0.005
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
    sink = 0.005 + 0.001 * max(0.0, plan.lean_extra) + plan.crouch
    shift = (toward * 0.012 + side * 0.008 + Vector((0, 0, -sink))) * (wb / k)
    rig.set_pose(basis, pose, "Hip", Matrix.Translation(shift) @ pose["Hip"])
    # turn toward the work (and a little toward the way the slate faces, if it is turned) and lean in
    chest = pose["Spine02"].translation
    aim = plan.anchor_pose - chest
    yaw_to = math.atan2(aim.y, aim.x)
    yaw_face = math.atan2(-b["n"].y, -b["n"].x) if (b["n"].x ** 2 + b["n"].y ** 2) > 1e-8 else 0.0
    yaw = max(-math.radians(14), min(math.radians(14), 0.45 * yaw_to + 0.3 * yaw_face)) * wb
    rig.rotate(basis, pose, "Hip", Quaternion((0, 0, 1), 0.3 * yaw))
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
             "head_mm": math.inf, "head_eased": 0.0}
    worst_t = {}
    prev_q = None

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
    act["chalk_touch_s"] = [round(x, 4) for x in plan.touch]
    act["chalk_lift_s"] = [round(x, 4) for x in plan.lift]
    shown = plan.t_touch0 - TIMING["pinch_lead"]
    hidden = plan.t_return
    act["chalk_show_s"] = round(shown - TIMING["show_early"], 4)
    act["chalk_hide_s"] = round(hidden + TIMING["hide_late"], 4)
    act["chalk_pinch_s"] = [round(TIMING["pinch_from"], 4), round(shown, 4), round(hidden, 4),
                            round(plan.t_end - TIMING["open_by"], 4)]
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
            fast = (check["reach_speed"], check["return_speed"])
            if max(fast) > MOVE_SPEED[0]:  # a long way up or down: take longer over it and bake again
                scales = [min(MOVE_SPEED[2], max(1.0, v / MOVE_SPEED[1])) for v in fast]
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
                print("      wrist at most: %.0f toward the palm, %.0f back, %.0f toward the thumb, %.0f toward the "
                      "little finger; forearm %.0f palm-down, %.0f palm-up; elbow up to %.0f; knuckle joints "
                      "%.0f mm or more off the slate; wrist limits turned the hand %.1f deg; paths pushed off the "
                      "slate %.0f / %.0f mm; arm model vs IK elbow %.1f mm; extra lean %+.0f deg, shoulder lift "
                      "%+.0f deg, knees bent %.0f mm; arm turns at most %.0f deg/s; way up and down %.2fx / %.2fx "
                      "as long; head %.0f mm or more off the slate's plane (its bow eased by up to %.0f %%)" % (
                          check["flexion"], check["extension"], check["radial"], check["ulnar"],
                          check["pronation"], check["supination"], check["elbow_max"], check["knuckles_mm"],
                          plan.wrist_eased, plan.path_push[0] * 1000, plan.path_push[1] * 1000,
                          check["elbow_model_mm"], plan.lean_extra, plan.clav_extra, plan.crouch * 1000,
                          check["arm_speed"], plan.scales[0], plan.scales[1], check["head_mm"],
                          check["head_eased"] * 100))
            for line in _warnings(name, plan, err, check):
                print(line)
    return actions
