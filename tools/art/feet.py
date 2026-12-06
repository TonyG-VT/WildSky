"""Natural feet for Tripo-rigged characters: the studio's foot fix.

Tripo's retargeted presets leave the feet wrong in three ways:
  1. a constant rotation on every foot and toe bone (the source skeleton's foot orientation copied onto a rig
     whose foot bone points another way): on the Skywright a planted boot sits about 28 degrees toe-up and
     rolled about 15 degrees onto its outer edge;
  2. a constant height error (a flat boot sinks about 5 mm, raw size, into the floor);
  3. no foot locking: planted feet slide and rock, and an in-place cycle has no steady travel speed.

THE METHOD
  * Offsets. analyze() reads each foot's and toe's constant rotation, and the height error, from the clips
    themselves: from the frames where a foot stands still at its lowest. The rig's values come from its
    reference clips (the clips the kit names as native to the rig, or else the largest group of clips that
    agree); a clip that disagrees (one retargeted from another rig) keeps its own. Everything below reads the
    source with these offsets removed: "the corrected source".
  * Gait events. In a cycle (walk, run, push) the heel strike, foot flat, heel off and toe off of every
    stance, the stride period and the travel speed come from the corrected source. A heel strike waits
    until the source's boot is down (CONTACT_DOWN_FINAL): the stance starts later and keeps its end while
    the gait's stance fraction allows; once its end has moved a frame, the stance shortens instead, so the
    boot does not lift off later still and leave the source's swing behind. A run's toe leaves by the frame
    the source's boot does (lift_cap; a stance that cap shortens at its end keeps its roll and ends it sooner,
    so the knee extends through the push-off as the source's does), and a frame earlier where holding it on
    the stance's last frame would straighten the planted leg more than toe_knee_guard below the source's own
    bend (the knee snapped): the same roll, ended sooner, never before the frame the source's boot lifts on,
    and only where that earlier frame keeps the source's bend within toe_knee_guard.
  * Stances are rebuilt as a rolling contact on the floor: the heel pivots on the floor while the foot loads,
    the foot lies flat through mid-stance, then pivots about the ball with the toes held flat by the ToeBase,
    and leaves from the toe tip. In an in-place cycle the contact slides backward at exactly the travel speed
    (an engine moving the character at that speed keeps the foot still on the ground); everywhere else it
    stays put. Standing clips lock each foot flat where it stood (a step peels the heel up only over its last
    frames). Turns pivot the planted foot on its ball and lift the stepping foot. Jumps crouch flat, roll
    through the balls at takeoff and land ball then heel. Climbs plant the run-up's floor contacts (they slide
    back along a travel curve, travel_curve_m, that changes every frame) and the boots that stand on the ledge
    at the top (one surface height, surface_height_m); on the wall only the rig-wide offsets apply. A climb's
    contacts roll with the source's own pitch and carry the events read from it (heel_strike, foot_flat,
    heel_off, toe_pivot, toe_off; on_ball for a boot whose heel never comes down at a ledge's edge). Falls plant
    the upright floor contacts and hold them while the hips still stand (FALL_HOLD_HIP_FRAC); a contact whose
    source boot slides over the floor then slides with it (marked sliding: engines must not lock it), its speed
    eased in from the hold (never faster than the source), the boot tipped onto its edge where levelling it
    would roll the ankle past ANKLE_ROLL_MAX, and rising off the floor over FALL_LIFT_RAMP_S when it lets go;
    a lying boot that the source pose has on the floor rests on it, and is never left higher than the source
    pose's boot (FALL_LIE_REST also rests one only the corrected pose has near the floor: the user's call).
  * Swings keep the corrected source's motion, warped onto the rebuilt stances: what each plant changes
    fades in and out over a short window next to it (SWING_*), so mid-swing the foot moves as the source
    did. In a cycle the boot's height follows the source's own swing from its lift-off to its next contact,
    retimed onto the rebuilt swing, so a stance that ends later than the source's does not start its swing
    from a source boot already high in the air and carry that difference down through the swing; its ground
    track and its turn stay on the clip's clock, so the leg keeps the source's sweep under the hips. Each
    swing is then held to the spec: the ankle near neutral (ANKLE_SWING_LIMIT, _UP; a large correction fades
    in and out over more of the swing, ANKLE_SWING_EASE, so the foot never flicks onto a plant), the foot
    never pointing further down than the corrected source and the plants on either side (SWING_PITCH_TOL),
    the toe and the whole skinned boot clear of the floor, and the foot coming down onto a plant and leaving
    it nearly vertically.
  * Legs. A two-bone IK keeps each knee a hinge in the source's knee plane, turned toward the foot where they
    disagree (KNEE_FOOT_LIMIT on a plant; in a swing the source's own facing, held within KNEE_SWING_GUARD of
    the boot wherever the checker reads the two against each other), smoothed over time. The hips first rise by the planted ankles' rise
    (levelling a boot lifts its ankle; at most HIP_RISE_MAX_FINAL), so the legs keep the source's bend; they
    drop a little where a leg would still overstretch (the KNEE_MIN_* bends), and knee bends are eased so they
    never jolt near straight (KNEE_EASE).
  * Floor contact uses the skinned boot (its deformed vertices, not only a rigid model), so the skin weights
    must be final first: run this after segment.apply_parts.
  * Bake. The result becomes plain keys: rotations on Thigh, Calf, Foot and ToeBase, and the Hip's height
    where it rose or dropped, at the action's own key times and at every whole frame between them (what the glTF
    exporter samples). The legs' twist and helper bones carry no keys in Tripo's clips and follow. Every
    other channel is left exactly as it was (close_loops, below, is the one exception).
  * Motion data. Each fixed action gets a record: kind, frames, whether it loops, travel speed and
    direction, and every contact with its frames, events and floor position, so engines can move the
    character and lock its feet. The points an engine locks (lock_stretches) are measured on the baked clip,
    where they really stand still: heel_off where the heel starts to rise, toe_tip_m and a pivot's pivot_m as
    the stillest ToeBase-carried point over their stretch. write_motion() saves them as JSON next to the GLB.

1.3 (fix round 2): planted ankle cap ANKLE_DORSI_MAX_PLANTED holds (it was raised to ANKLE_DORSI_MAX), sliding
boots capped at ANKLE_DORSI_MAX_SLIDE; fall holds, eased slides, edge roll and lift ramp; a sliding plant gets no
sideways skin-contact nudge (it put the slide's first frame 27 mm off the held boot); lying boots never above the
source pose and never lowered onto the floor while they still move over it; the climb's events from its own roll;
pivots lock pivot_m; records refreshed and checked against the final action (refresh_records, check_records);
sliding_per_export_frame beside planted_per_export_frame (a sliding frame is never planted, and check_records
fails a record that flags one); a run's toe-off knee guard (toe_knee_guard), and a run stance the lift cap
shortens keeps its roll and ends it sooner.

1.4 (fix round 3): a fall's slide from a held boot catches up with the source's boot while it still slides on the
floor (FALL_SLIDE_CATCH_X, _ACC, _VMIN; the record's event caught_up), so the boots no longer trail the source by up
to 190 mm and close the gap at twice its speed after lifting off, and hand what is left back over
FALL_SLIDE_RELEASE_S after the slide; FALL_LIE_REST is on (the lying boot rests on the floor); a turn's boot slides
with the source where the source skids it while the other foot is off the floor (TURN_SKID: sliding contacts), its
steps lift at most STEP_LIFT_MAX (0.02 on the reference rig, was 0.05) and ease off the floor (STEP_LIFT_RAMP_S),
and where the source's knee leads its boot the boot turns with the knee on slides and swings (TURN_KNEE_LEAD), so
the knee no longer whips round; a gait swing's ankle cap is spread from swing keys only (ANKLE_CAP_SWING_OWN) and
its pitch eases onto the strike pitch over STRIKE_PITCH_SETTLE_S, so a heel strike no longer slaps down in its
contact frame; kind "seated" (a standing clip whose hips stay below SEATED_HIP_FRAC of their rest height: its feet
are fixed as standing, and the record says seated with seat_height_m); lock_stretches keeps a contact that wraps
across a loop's end; toe points are fitted at fractional at_frames.

1.5 (fix round 4, 2026-11-02): a turn's boots are planted in the world (TURN_ROOT): the source's skid of the boot
that bears the weight becomes root motion (the record's travel_mode "curve" and travel_curve_m, the root's floor
offset on every frame), its contacts are planted, with pivot_m where a boot turns on its ball (only where the
source's turns faster than PIVOT_TURN_RATE), and its steps are timed in the world: a landing starts at the source's
own touch and never after the other boot's last planted frame, so one boot is always down (TURN_TOUCH_FINAL,
TURN_TOUCH_DESC_FINAL), slows under TURN_LAND_TAPER_FINAL's caps and comes down over TURN_LAND_SOFT_S, a departure
rises before it moves (TURN_DEPART_FINAL), the boot's heading keeps the clip's clock (TURN_SWING_ROT_CLOCK), and a
step inside one source contact is merged away (TURN_MERGE_LIFT_FINAL, TURN_MERGE_HEEL_FINAL). A jump's takeoff rolls
as the corrected source does (JUMP_TAKEOFF_SOURCE: the source's pitch with no rate cap, the toe down until the
source's toe leaves, JUMP_TOE_LEAVE_FINAL, a frame earlier where the knee would straighten, JUMP_TOE_KNEE_GUARD), the
boot moves with the source's own boot over the first and last JUMP_HOLD_S of a flight, and its pitch goes one way
into JUMP_AIR_PITCH; the takeoff events are named takeoff_pitch_deg and takeoff_toe_deg. The push's trailing leg
drives as the source's (the gait's roll_source "heel", roll_toe_off, lift_cap and toe_knee_guard, and its stances
stand where the knee keeps closest to the source's bend). A standing boot keeps the source's heel raise about its
ball, its toes flat (STAND_HEEL_RAISE; the contact's heel_up_frames, over which lock_stretches holds ball_joint_m).
The run's stances stand where the knee keeps closest to the source's (knee_fit) and each foot's stances share one
roll (one_roll), so close_loops's seam steps as the stride before it. Records: a slide's slide_ease_frames (a
length) moves from events_frame onto the contact, so events_frame holds frame numbers only; refresh_records also
re-reads yaw_start_deg and yaw_end_deg from the final action, and check_records fails either when it is more than
0.5 deg off the boot's heading on the first or last exported frame. Later on 2026-11-02 (still 1.5, fix round 4):
a gait's toe-off knee guard (toe_knee_guard) ends a stance sooner only where the skinned boot still leaves from its
toe there (TOE_GUARD_SKIN: after the solve, a cut stance whose boot's lowest point on its last key lies behind its
toe region is planned and solved again as planned). Rafi v1's run R, cut a frame by 1.5's knee_fit, had left from
its ball with its toes 9 deg up (Tripo's own weights bend them up with the ankle); every other build is unchanged.

1.6 (fix round 5, 2026-11-05, review-5): a turn's swing leaves and lands as the source's does. Its knee lead fades one
way, only as the source's boot turns the same way (TURN_LEAD_FADE: the boot had turned back 18 deg, then whipped on);
the retime reads the path's speeds with the clip's heading only where the landing caps hold it (TURN_RETIME_HEADING
"land"); a departure is held only over its first frame (TURN_DEPART_FINAL); and a landing starts at the source's heel
touch as its skin shows it (TURN_TOUCH_ON "skin", ruling R1). TURN_LEAVE_ROLL_S, TURN_YAW_EARLY_S and
TURN_TOUCH_DELAY_S are test settings, off. A pivot's heel rises and comes down over PIVOT_HEEL_RAMP_S, starting
PIVOT_RAISE_LEAD_S before its turn (1.5 raised it 8.9 deg in a frame). A jump's boot eases off its air pitch cap over
JUMP_LAND_EASE_S (0.2 s) before its landing, onto the corrected source's own pitch as it comes down (ruling R2, "ease
the approach to the landing the same way"); JUMP_LAND_TOE_PIVOT (turning that ease about the toe tip over the landing
hold) is a test setting, off: it brought the toe down closer to the source's but whipped the knee 3.97x and 4.96x the
source's. The run's heel rises and its toe pivots where the planted knee needs them (the gait's roll_knee,
_knee_roll): from the heel-off to the toe-off, key by key, the hip-to-ankle distance of the source's own knee bend
sets how far the heel lifts with the toes flat, then how far the boot turns on its toe tip with the ToeBase bent the
gait's bend, so the knee follows the source's through the toe-off instead of jolting off a canned roll (review-5
gait-r5-2: the canned roll had parked the toes at -48 deg and the knee jolted 2.2-2.5x the source's on Rafi). A stance
whose solved roll bends the toes outside roll_knee's window (25-45 deg, the spec's push-off) keeps the canned roll.
ROLL_KNEE_BEND and ROLL_KNEE_END_SOURCE are test settings, off. roll_source and roll_pick (1.6's first try: the
corrected source's own roll, as the jump's take-off) stay for other gaits; on the run they bent the toes 1.9-9.2 deg
at push-off (S1).

1.7 (fix round 6, 2026-11-05, review-6): a jump's landing hold (the last JUMP_HOLD_S before a landing) comes down as
the corrected source's boot does (JUMP_LAND_SOURCE, ground-r6-1): the foot and toe take the corrected source's own
pitch and roll at the build's ankle there, the air pitch cap's ease ends where the hold starts and the ankle caps'
spread stops there, the hold's turn onto the landing plant comes in on the touchdown frame only, the boot's lowest
point follows the corrected source boot's lowered by JUMP_LAND_GAP_SHARE (0.7) of the gap that boot still has on the
touchdown frame, and the leg may straighten as far as the source's does. A frame before each touchdown Skywright's
boot now sits 6.0-29.3 mm up against 4.7-28.2 for the corrected source with its toe kept on its foot (1.6: 15.7-35.9
against 3.2-21.2 read the critic's way), and drops 0.78-1.30x the source's into the touchdown frame. On every key
with no plant the ToeBase turns against the Foot only about the boot's side axis (TOE_HINGE, deform-r6-1; not on a
climb's or a fall's keys), and a swing's toes curl down at most TOE_CURL_MAX_AIR (5 deg; deform-r6-3). Records: each
contact's events are put inside it and in order, in the clip's own frames (an event past its contact's end is
clamped to the end_frame; a contact that wraps a loop's seam keeps the events after the seam at the clip's frames,
the walk's L heel_off at 2.92), and check_records fails a record whose events are not, or lie outside the clip's
frames (event_order_fails; integ-r6-5); every record has
body_yaw_start_deg and body_yaw_end_deg, the skeleton root's heading on its first and last exported frame (degrees,
+ toward the character's left; 0 at the root's rest), written by fix_action, re-read by refresh_records and compared
by check_records within 0.5 deg, so an engine turns a clip it starts by the clip it leaves's heading at the frame it
leaves minus the new clip's body_yaw_start_deg (integ-r6-1: idle into turn +46.3 deg, turn into idle +130.4).

THE CALLS (Blender 5.2, in character_kit.py, on the raw-size rig before the armature object is scaled)
  close_loops(arm, actions=None, kinds=None, loops=None, log=print)
      Closes the legs of every loop before fix_all: the cycles, and the clips named in loops (the hand
      system's cyclic clips; without it, LOOP_NAMES), never a clip of kind keep, climb, fall, jump or turn.
      A loop one key short (Tripo's run: two strides in 38 keys, the 39th would repeat the first) gets a
      closing key; a standing loop whose legs end a little off their first pose gets none. Either way the gap
      is bent away over the first and last keys, as hands.py's loop closer does it. It keys only the legs
      (Thigh, Calf, Foot, ToeBase and their twist bones) and the bones that carry them (Pelvis, Hip,
      BoneRoot); every other bone keeps its wrap for the hand system's closer. A clip whose hips travel, or
      whose legs end far from their first pose, is left open. Returns {action name: what was done}.
  check_loops(arm, motion, actions=None, tol_deg=0.1, tol_final_m=0.0005)
      After the hand system, before write_motion: sets each record's "loops" from the final action (every
      animated channel, first frame against last). Returns {action name: loops}.
  refresh_records(arm, motion, actions=None)
      After the last step that writes keys (next to check_loops): a clip whose legs a later step changed gets
      its contacts' points, and its boots' end headings (yaw_start_deg, yaw_end_deg), measured again on the
      final action; every record's body_yaw_start_deg and body_yaw_end_deg are read again (1.7). Returns
      {action name: "unchanged" or what}.
  check_records(arm, motion, actions=None, stop=True)
      Then: every locked point (lock_stretches) carried through its stretch on the final action must hold
      within 3 mm, ball_joint_m sit within 2 mm of the ToeBase head, planted boots stand on their ground
      within 3 mm, no frame of a sliding contact may be flagged planted, and yaw_start_deg and yaw_end_deg
      must be within 0.5 deg of the boots' headings on the first and last exported frame, body_yaw_start_deg and
      body_yaw_end_deg within 0.5 deg of the skeleton root's, and every contact's events inside it and in order
      (1.7); stop=True raises ValueError (the build stops). Returns {"clips", "fails", "summary"}.
  lock_stretches(contact)
      Which point an engine locks over which frames, on which bone: [(key, from frame, to frame, bone)].
  fix_all(arm, meshes, final_height, kinds=None, reference=None, log=print)
      Analyses the rig once from the untouched clips, then fixes every action. final_height: the
      character's height in metres (distances in PARAMS are at final size). kinds: {action name: kind} to
      override the kind read from the name (cycle, standing, seated, turn, jump, fall, climb or other), or "keep" to
      leave an action exactly as it is. reference: names of the clips native to the rig (the first files'
      own clips); with retargeted clips in the build, pass it, so they cannot outvote the native ones.
      Returns the motion data: {"version", "feet_version", "final_height_m", "raw_height", "scale", "fps",
      "coordinates", "rig", "actions": {name: record}}.
  fix_action(arm, action, final_height, kind=None, rig=None, log=print)
      Fixes one action and returns its record (fix_all calls it for each). An action made after fix_all
      (a gesture built from the fixed idle) is measured on its own first, so offsets already removed are not
      removed twice: pass kind="standing" for such a gesture.
  analyze(arm, meshes=None, actions=None, reference=None, log=print)
      The rig analysis on its own (leg chains, boot geometry and skin, offsets); fix_all calls it.
  write_motion(path, data)
      Saves fix_all's motion data as JSON.
  PARAMS  every tunable number in one dict. Names ending in _FINAL are metres at final size, _S seconds,
          angles degrees. Change a value before fix_all and every step reads the new one.
  VERSION this module's version; the motion data carries it as "feet_version".
  LAST    after each fix_action: its clip, plan, solve and record, for tests and inspection (with DEBUG =
          True also the knee turns and hip-drop needs of every key).

  In the kit, with --fps 30 (every Tripo key on a whole frame) and --start-at-zero: after part weights
  (segment.apply_parts, right after the import) and retarget, close_loops before the push, fix_all after it
  and before hands (the hand step writes last, and a lowered hip moves the arms it places), check_loops after
  hands, then NLA tracks, scaling and export. The chalk gestures, which the kit makes after hands from the
  fixed idle, keep its feet; fix_action(arm, act, height, kind="standing") gives each one a motion record if
  wanted.
      import feet
      native_clip_names = [a.name for a in bpy.data.actions]  # right after importing the first files
      feet.close_loops(arm, actions, kinds=kinds, loops=hand_system_cyclic_names)
      motion = feet.fix_all(arm, meshes, final_height=args.height, kinds=kinds, reference=native_clip_names)
      ...                                                     # hands
      feet.check_loops(arm, motion)
      feet.refresh_records(arm, motion)
      feet.check_records(arm, motion)                         # raises when a record no longer holds
      feet.write_motion(os.path.splitext(args.out)[0] + ".motion.json", motion)

Conventions: characters face +X, +Y is their left, +Z up; the floor is the rest pose's lowest point.
Everything runs in armature space on the raw-size rig. Only leg bones and the Hip's height get keys
(close_loops also keys the Pelvis, Hip and BoneRoot it closes); hands, fingers, arms, spine and head are
never touched.
"""
import bisect
import json
import math
import os
import re

import bpy
from mathutils import Matrix, Quaternion, Vector

VERSION = "1.7"  # 1.3 (2026-11-01): fix round 2; 1.4 (2026-11-02): fix round 3; 1.5 (2026-11-02): fix round 4; 1.6 (2026-11-05): fix round 5; 1.7 (2026-11-05): fix round 6 (see the header's notes)
SIDES = ("L", "R")
UP = Vector((0.0, 0.0, 1.0))
FWD = Vector((1.0, 0.0, 0.0))
_LINEAR = 1  # keyframe interpolation enum value for foreach_set
REF_H = 0.978  # raw height the raw-unit tolerances below were tuned at (both Tripo fits are ~0.976-0.978)

KIND_PATTERNS = (
    ("climb", r"climb|ladder"),
    ("fall", r"fall|stumble|trip|tumble"),
    ("jump", r"jump|hop|leap"),
    ("turn", r"turn|pivot|spin"),
    ("cycle", r"walk|run|jog|sprint|push|sneak|march|stroll|dash"),
    ("standing", r"idle|stand|relax|look|greet|wave|clap|cheer|victor|celebrat|chalk|talk|point|nod|think|"
                 r"bow|breath|wait"),
)

# Every tunable number in one place. Names ending in _FINAL are metres at final size (converted with
# final_height / raw height); _S are seconds; angles are degrees. Change a value here (or in PARAMS at run time,
# before fix_all) and every step reads the new one.
PARAMS = {
    # Stance shapes per gait (fractions of the stance; angles in degrees; toe bend + = toes up vs the foot).
    # land_soft: seconds over which the swing foot comes down onto the plant (smooth, zero speed at both ends);
    # rock: the heel rocker's speed right after the strike, in units of its mean speed to foot flat (2: rolls
    # flat fastest at first, (1 - u)^2; 0: smoothstep-like, slow start).
    "GAITS": {
        # spec: stance ~60%, heel strike toe-up 10-20, flat quickly, ToeBase 20-40 at push-off, off the toe tip
        "walk": dict(stance=(0.55, 0.64), ff=0.15, ho=(0.56, 0.68), strike=(13.0, 17.0), bend=30.0,
                     off_q=-12.0, off_bend=27.0, toe_phase=0.40, land_soft=0.125, rock=2.0, push_knee_min=4.0),
        # spec: stance 35-40%, land flat or 0-12 toe-up, quick flat, ToeBase 25-45, a flight phase
        "run": dict(stance=(0.36, 0.40), ff=0.12, ho=(0.50, 0.55), strike=(3.0, 9.0), bend=34.0,
                    off_q=-16.0, off_bend=32.0, toe_phase=0.40, pushoff_knee=24.0, push_knee_min=20.0,
                    lift_cap=True,  # the toe leaves by the frame the source's boot does (_plan_cycle)
                    toe_knee_guard=5.0,  # ... and a frame earlier where its last frame would straighten the
                                         # planted leg more than this below the source's bend and the earlier
                                         # frame keeps it within this (_plan_cycle)
                    # 1.5 (review-4 decision 10, ruling R9): each stance stands where its knee keeps closest to the
                    # source's bend from foot flat to the toe-off (the push's fit, _plan_cycle), before the reach
                    # shift; with one_roll the loop's seam then steps as the stride before it: no wrap_step over
                    # 1.3x on either character (review-4: two on Skywright, one on Rafi), the knees within 8.3 deg of
                    # the source's on Skywright and 11 on Rafi (review-4: 10.7 and 15.7)
                    knee_fit=True,
                    # 1.6 (review-5 gait-r5-2, gait-r5-9): after the canned roll's heel-off the heel rises as far as the
                    # planted knee needs to keep the source's bend (roll_knee: the toes flat up to the gait's bend,
                    # then the toe tip), where that bends the ToeBase within this window at the push-off; else the
                    # canned shape. The canned shape lifted Rafi's L heel a frame early and parked the boot at its
                    # -48 deg toe-off pitch (-12.3, -35.7, -48.0 against the source's corrected -7.5, -19.3, -38.7; the
                    # heel 80 mm up against 39), and his knee then straightened 24 deg in one frame. The source's own
                    # roll (roll_source True, the toe pivoting on its tip as a jump's take-off; fix round 5's first
                    # build) kept the knee but bent the ToeBase only 2-9 deg at the push-off (the spec's 25-45) and
                    # lifted Rafi's R heel 12.6 mm inside its flat window
                    roll_knee=(25.0, 45.0), roll_toe_off=-4.0),
        # spec: longer stance, strong toe push-off, no skating
        "push": dict(stance=(0.63, 0.68), ff=0.14, ho=(0.52, 0.82), strike=(12.0, 16.0), bend=34.0,
                     off_q=-14.0, off_bend=32.0, toe_phase=0.40, land_soft=0.125, rock=2.0, stance_knee_min=4.0,
                     # 1.5 (review-4 gait-r4-3): the trailing leg drives as the source's does. The heel rises with
                     # the corrected source's own pitch from its heel-off ("heel": the toes flat on the floor, tipped
                     # onto the toe tip by roll_toe_off degrees on the toe-off frame; True: the toe pivots as the
                     # source's), the stance stands where its knee keeps closest to the source's bend from foot flat
                     # to the toe-off (_plan_cycle), the toe leaves with the source's toe (lift_cap, JUMP_TOE_LEAVE_FINAL)
                     # and a frame earlier where its last frame would straighten the planted knee more than
                     # toe_knee_guard below the source's. The canned roll (bend, off_q, off_bend, toe_phase) and the ho
                     # window then go unused
                     lift_cap=True, toe_knee_guard=8.0, roll_source="heel", roll_toe_off=-4.0),
    },
    "ROLL_KNEE_BEND": None,         # 1.6 test setting: roll_knee's ToeBase bend before the toe tip pivots (None: the
                                    # gait's bend; on Rafi's run 26, 30, 34, 40 and 44 gave knee jolts at the toe-off
                                    # of 1.77, 1.78, 1.68, 1.57 and 1.51x the source's on his L, fix-5's INDEX)
    "ROLL_KNEE_END_SOURCE": False,  # 1.6 test setting: roll_knee's toe-off key takes the corrected source's own roll
                                    # (Rafi's jolt 1.35-1.51x, but the toes then curled 14-24 deg down in the swing)
    # contacts
    "CONTACT_FINAL": 0.010,         # a foot within 10 mm of the floor counts as on it (detection on the source)
    "CONTACT_DOWN_FINAL": 0.003,    # cycles: a heel strike waits until the source's boot is this close to the floor
    "RESTING_OFF_FLOOR": 0.03,      # raw m (0.978 reference): a foot whose lowest ankle height in a clip is this
                                    # much above the other foot's rests off the floor there (crossed leg, raised foot)
    "SLIDE_SPEED_FINAL": 0.25,      # m/s: a planted foot sliding faster than this is stepping (turns)
    "STEP_DIST_FINAL": 0.05,        # a slide longer than this becomes a lifted step (turns)
    "TURN_SKID": True,              # 1.4: in a turn, a boot the source slides while the other foot is off the floor
                                    # (so it can't step there) slides with the source instead of being pinned (a
                                    # pinned one spread the legs up to 486 mm against the source's 196: review-3
                                    # gait-r3-1); its contact is "sliding" (engines don't lock it). False: pinned
    "TURN_SKID_MIN_FINAL": 0.08,    # ... when the source boot slides further than this over those frames
    "TURN_KNEE_LEAD": True,         # 1.4: in a turn, where the source's knee leads its boot by more than
                                    # KNEE_FOOT_LIMIT, the boot turns with the knee on slides and swings (never on
                                    # a held plant or a pivot), so the knee keeps the source's facing; held to a
                                    # boot that stayed put, the knee whipped round in the swing at up to 1.8x the
                                    # source's speed (review-3 gait-r2-2). False: the knee is turned to the boot.
                                    # 1.5, with TURN_ROOT: only the plant a boot leaves from (no slides, no swings):
                                    # a pivot on its ball that turns from its own heading at its first key to the
                                    # whole lead at its last, the lead then eased out over SWING_ROT_FADE_S after the
                                    # lift (_turn_knee_lead)
    "TURN_ROOT": True,              # 1.5: a turn's boots are planted in the world: the source's skid of the boot
                                    # that bears the weight becomes root motion (travel_mode "curve", travel_curve_m:
                                    # the body glides as the source's does, every planted boot stays put), and those
                                    # contacts are planted (a pivot where the boot turns on its ball), not sliding
                                    # (review-4 ground-26 S1: the weight-bearing boots skated 0.2-0.6 m at up to
                                    # 2.6 m/s). In a double support the weight passes from the boot that came down
                                    # first to the other over the frames both are down. False: TURN_SKID's slides
    "TURN_TOUCH_FINAL": 0.003,      # 1.5: a turn's landing starts at the source's own touch: its heel point within
    "TURN_TOUCH_DESC_FINAL": 0.002, # this of its planted level (the median over the contact's last two thirds) and
                                    # coming down slower than this a frame (central difference), never after the
                                    # other boot's last planted frame (one stays down). Which heel: TURN_TOUCH_ON
    "TURN_LAND_TAPER_FINAL": (0.002, 0.008, 0.022, 0.045, 0.075, 0.11),
                                    # 1.5: a turn's swing in the world (the clip plus its root motion): its ball point's
                                    # speed (m per frame at 30 fps) at most this 0, 1, 2 ... frames before it lands
                                    # (frame by frame about 5, 15, 33 and 60 mm: review-4 ground-9/26), the time it
                                    # loses there made up higher in the swing (_WorldSwing)
    "TURN_DEPART_FINAL": (0.0, 0.002, 0.04),
                                    # ... and this 0, 1, 2 ... frames after it leaves (1 mm in its first frame while it
                                    # rises, then free: the boot rises before it moves, review-4 ground-28). 1.6: one
                                    # frame (1.5's 0, 2, 30, 80 mm held the L still 3 frames while the source's knee
                                    # swung on, so it whipped round after: review-5 gait-r5-1)
    "TURN_LEAD_FADE": 0.25,         # 1.6: after the lift, the knee lead a turn's boot left with (TURN_KNEE_LEAD) fades
                                    # by at most this share of the source boot's own turn each key, none on the first
                                    # key after the lift, so the boot's heading moves one way from its lift-off heading
                                    # to its landing's (1.5 eased it out over SWING_ROT_FADE_S: the boot turned back
                                    # 18 deg against the turn, then whipped on at 39 deg a frame: review-5 integ-r5-8)
    "TURN_LEAVE_ROLL_S": 0.0,       # 1.6: a turn's boot that leaves from a pivot tips onto its sole's edge with the
                                    # source's boot over this before the lift (the corrected source's roll, a frame
                                    # ahead), so the swing doesn't catch the roll up in the air (0: off)
    "TURN_YAW_EARLY_S": 0.0,        # 1.6: a turn's swing reaches its landing heading this long before it touches down
                                    # (its heading clock runs ahead by this over its last 3x this, eased in), so the
                                    # touchdown frame doesn't turn (the R turned 2.9 deg in its touchdown frame:
                                    # review-5 ground-r5-4). Off: 1/30 s took the R's touchdown twist to 0 deg but sped
                                    # its turn before it to 17.9 deg a frame, and its knee to 2.3x the source's (1.98x
                                    # without); fix-5's INDEX has the numbers
    "TURN_TOUCH_ON": "skin",        # 1.6: which heel the source's touch (TURN_TOUCH_FINAL) is read on: "skin", the
                                    # source boot as its skin shows it (the raw rotation: ruling R1 takes gait-r4-2's
                                    # rule, whose own reading on it was GLB 57-58), or "corrected" (1.5: the corrected
                                    # source, GLB 56: the L then had to cover the source's later creep before it
                                    # touched, and its knee whipped round at 3.8x the source's: review-5 gait-r5-1;
                                    # ground-r5-3 asks for this one). fix-5's INDEX has both builds' numbers
    "TURN_TOUCH_DELAY_S": 0.0,      # 1.6: and a turn's landing starts this long after that touch (a test setting),
                                    # never after the other boot's last planted frame
    "TURN_LAND_SOFT_S": 0.1,        # 1.5: a turn's step comes down onto its next plant over this (as a gait's
                                    # land_soft), close to the source's own descent onto its touch
    "TURN_SWING_ROT_CLOCK": "yaw",  # 1.5: a turn's swing in the world keeps its heading on the clip's clock (its
                                    # pitch and roll go with its retimed path): turned with the retimed path, the
                                    # boot held its heading over the slow first frames and whipped round in the
                                    # middle, its knee with it at 1.5-1.6x the source's knee (gait-r2-2); 'clip':
                                    # its whole rotation on the clip's clock (broke the landing caps); None: all
                                    # retimed
    "TURN_RETIME_HEADING": "land",  # 1.6: the retime reads the path's speeds with the clip's heading (True, 1.5) only
                                    # where the landing caps hold it ("land": the heading's own turn counts against the
                                    # touchdown cap), with the path's own heading elsewhere (False: everywhere). Read
                                    # with the clip's heading at the departure, the boot turning on the clip's clock
                                    # while the caps held it back moved its ball and heel, so the caps held it back
                                    # further (the L stood 3 frames after its lift, then whipped round: review-5
                                    # gait-r5-1)
    "TURN_SWING_SPEEDUP_MAX": 3.0,  # 1.5: the most a turn's swing may speed up between those ends to make up the time
                                    # (past it the caps are raised instead, and the log says so)
    "TURN_MERGE_LIFT_FINAL": 0.005, # 1.5: a step the planner made inside one source contact is no step when the source
                                    # boot stays within this of its planted level over it ...
    "TURN_MERGE_HEEL_FINAL": 0.008, # ... and its heel within this (a heel lifted further unloads the boot: a step)
    "STEP_LIFT_RATIO": 0.35,        # such a step lifts this share of its length ...
    "STEP_LIFT_MIN": 0.015,         # ... at least this (raw m on the 0.978 reference rig) ...
    "STEP_LIFT_MAX": 0.02,          # ... and at most this (1.4: was 0.05, a 64 mm lift that bent the knee 24 deg
                                    # past the source's skidding boot: review-3 gait-r3-1 asks within about 10)
    "STEP_LIFT_ACC_FINAL": 12.0,    # m/s2: such a step rises and falls no faster than this (a quick step lifts less)
    "STEP_LIFT_RAMP_S": 0.1,        # 1.4: such a step's lift-off clearance eases in over this (the boot slides in the
                                    # source: LIFT_ACC_FINAL's profile, made for a toe-off, popped it 12 mm up in one
                                    # frame); None: LIFT_ACC_FINAL
    "INPLACE_SPEED_FINAL": 0.15,    # m/s: a standing clip whose feet, on the floor, move backward faster than this
    "INPLACE_SHARE": 0.8,           # in this share of their floor frames (median at least INPLACE_MEDIAN_FINAL)
    "INPLACE_MEDIAN_FINAL": 0.3,    # moves like an in-place walk: fixed as standing all the same, with a warning
    # swings
    "CLEAR_FINAL": 0.012,           # swing toe clearance target (spec: >= 10 mm)
    "ANKLE_SWING_LIMIT": 11.0,      # gait swings: mid-swing ankle at most 11 deg pointing down from neutral ...
    "ANKLE_SWING_LIMIT_UP": 14.0,   # ... and 14 deg toes up (spec: near neutral; foot_check allows 15 either way)
    "ANKLE_SWING_SETTLE_S": 0.0,    # 1.4: ... and is gone this long before the plant (0: at the plant). Tested at
                                    # 0.067 for the push's strikes (review-3 gait-r3-3): with STRIKE_PITCH_SETTLE_S
                                    # they land as softly without it, and it held the crouched push's ankle at its
                                    # planted 38-42 deg through the last third of the swing (foot_check S1)
    "STRIKE_PITCH_SETTLE_S": 0.1,   # 1.4: gait swings: the boot's pitch eases onto its strike pitch over this last
                                    # stretch before the plant (0: off)
    "ANKLE_SWING_EASE": 180.0,      # deg/s: that correction fades in after a lift-off and out before a plant over
                                    # 18% of the swing, or longer for a large one (at most this fast on average)
    "SWING_XY_WIN_S": 0.17,         # next to a plant, the foot's sideways speed is brought to the floor's over this
                                    # (0.085 s stopped the boot dead within a frame: every plant read as a slap)
    "SWING_Z_WIN_S": 0.10,          # the same for its vertical speed
    "SWING_ROT_WIN_S": 0.16,        # and for its turning speed
    "SWING_ROT_FADE_S": 0.13,       # the foot's and toes' turn away from the corrected source fades out within this
                                    # of each plant, so mid-swing they turn as the source does (0: whole swing)
    "SWING_ROT_SLOPE_CAP": 10.0,    # degrees: the most the turning-speed match next to a plant may add
    "SWING_PITCH_TOL": 2.0,         # gait and jump swings: the foot points down at most this much further than
                                    # both the corrected source and the plants on either side
    "APPROACH_S": 0.0,              # a swing's last stretch: the foot already in its landing pose over its spot,
    "APPROACH_H_FINAL": 0.011,      # moving with the floor, lowered onto it from this height (0 s: off)
    "APPROACH_GAIT_S": 0.0,         # the same for a gait's soft landings (plants with land_soft; 0: APPROACH_S)
    "DEPART_S": 0.0,                # a swing's first stretch: the foot keeps moving with the floor in its lift-off
    "DEPART_H_FINAL": 0.011,        # pose while it rises this high, and only then swings away (0 s: off)
    "LAND_CLEAR_FINAL": 0.012,      # next to a plant the boot's lowest point must be at least min(this, ...
    "LAND_ACC_FINAL": 7.0,          # ... this * t^2 (m/s2; t the time to the next plant), so the foot stays high
                                    # while it still moves against the floor, touching down with no vertical speed
    "LIFT_ACC_FINAL": 12.0,         # ... and this * t^2 after leaving a plant: the toe leaves the floor briskly
    # knees and hip
    "KNEE_FOOT_LIMIT": 9.0,         # knee faces within 9 deg of its foot (spec: about 15; the turns are smoothed over time after)
    "KNEE_MIN_PLANTED": 3.0,        # degrees of knee bend kept on a planted leg (never straight, no snap)
    "KNEE_MIN_SWING": 3.0,          # a leg in the air never straighter than this
    "KNEE_MIN_REACH": 6.0,          # the hip drops so a leg reaching for (or leaving) a plant keeps this much bend
    "KNEE_MIN_STRIKE": 4.0,         # gait cycles: the leg reaching for its heel strike (second half of the swing)
                                    # and the planted leg while the heel rocks the foot flat keep this much bend.
                                    # Every knee minimum here (and the gaits' push and stance ones) is capped at the
                                    # source's own bend on that key (never below KNEE_MIN_PLANTED / _SWING): the
                                    # fix keeps the source's upright legs instead of bending every stance knee
    "KNEE_TURN_MAX": 85.0,          # the knee's facing is never turned more than this from the original's
    "KNEE_TURN_RATE": 12.0,         # deg per frame: the knee's turn toward its foot changes no faster than this ...
    "KNEE_TURN_SMOOTH": 1.2,        # ... and is smoothed over time (Gaussian sigma, keys), so the knee never swivels
    "KNEE_TURN_SLACK": 3.0,         # ... but never ends more than this past the knee rule's limit on a key the rule
                                    # fully applies to (a sharp peak in the turn a pivot asks is kept)
    "KNEE_SWING_FADE": 0.3,         # swings: the knee rule (toward the plant just left) fades out over this first
                                    # share of the swing, so the knee is back on the source's facing by then ...
    "KNEE_SWING_FADE_IN": 0.5,      # ... and comes back (toward the next plant) over this last share: in between
                                    # the knee keeps the source's own facing (the two shares add up to 1 at most)
    "KNEE_SWING_GUARD": 10.0,       # ... except that wherever the checker reads a swinging knee against its boot
                                    # (the boot within KNEE_GUARD_TILT of level), the knee stays within this (plus
                                    # KNEE_TURN_SLACK) of that boot's own heading: the spec's "within about 15 deg"
    "KNEE_BAND_ROUNDS": 10,         # the turns are pulled into their bands by this many rounds of clamp and light
                                    # smooth (a guarded key's turn spreads to the keys either side as it eases)
    "KNEE_GUARD_TILT": 46.0,        # degrees: the boot's pitch and roll up to which the guard holds (1 past the
                                    # checker's HEADING_OK, which it reads from the skinned sole, on whole frames)
    "HIP_RISE_MAX_FINAL": 0.02,     # the hips rise by the planted ankles' rise (levelling the boot lifts the ankle),
                                    # at most this; 0: off
    "HIP_STAND_DROP_MAX_FINAL": 0.03,  # standing clips: the hips come down at most this far with ankles that
                                    # flattening a raised heel lowers (Rafi's tiptoe victory: 18 mm)
    "KNEE_STAND_GUARD": (25.0, 10.0),  # standing clips: where the source's planted knee bends more than the first,
                                    # the hips drop so it keeps at least the second (knees never lock straight)
    "KNEE_LEAVE_SWING": 18.0,       # gait cycles: a leg that has just pushed off never straightens past this in
                                    # the air (a target out of reach is drawn toward the hip)
    "KNEE_LAND_SWING": 16.0,        # jumps and falls: the same for a leg in its last LAND_SWING_S before landing
    "LAND_SWING_S": 0.1,
    "LEAVE_DROP_MAX_FINAL": 0.015,  # the most a leg that has just left a plant may lower the hip
    "KNEE_EASE": 4500.0,            # deg/s2: a knee bent less than KNEE_EASE_NEAR never stops straightening (or
    "KNEE_EASE_NEAR": 14.0,         # turns back) faster than this; 0: off
    "REACH_SHIFT_MAX": 0.05,        # a run's plant moves forward at most this fraction of the height
    "STRIKE_SHIFT_SHARE": 0.3,      # heel-strike gaits: over this share of its stance from the heel strike, a
    "STRIKE_SHIFT_MAX": 0.03,       # plant's leg keeps the knee minimums with the hips at their raised height,
                                    # the plant moving back along the travel for it (at most this * height)
    # stepping off a plant (turns, standing, other)
    "KNEE_LEAVE_DEG": 22.0,         # a planted leg about to step keeps at least this knee bend: its heel rises
                                    # (the foot rolls onto the ball, toes flat) instead of the leg straightening
    "KNEE_LEAVE_SRC_DROP": 5.0,     # turns: ... and stays within this of the source's own bend (_leave_roll; None: off)
    "KNEE_LEAVE_SRC_CAP": 60.0,     # ... asking at most this much bend
    "LEAVE_HEEL_MAX": 40.0,         # degrees: the most that heel rises
    "LEAVE_WIN_S": 0.45,            # how far back from the lift-off the roll may start
    "LEAVE_WIN_STAND_FRAMES": 3.0,  # standing and other clips: the heel peels up only over the last frames
    "PIVOT_HEEL_DEG": 12.0,         # heel lift while a foot turns on its ball (turns)
    "PIVOT_HEEL_RAMP_S": 0.25,      # 1.6: a pivot's heel rises and comes down again each over this (smoothstep: at most
                                    # about 2.6 deg and 5 mm a frame); 1.5's 2.5 frames raised it 8.9 deg in a frame
                                    # (review-5 gait-r5-3)
    "PIVOT_RAISE_LEAD_S": 0.12,     # 1.6: ... and its heel starts up this long before its turn starts
    "PIVOT_TURN_RATE": 30.0,        # 1.5: deg/s: a pivot turns (heel up) only where its source boot turns faster than
                                    # this (smoothed); its slower creep either side is left out (None: from 2% to 98%
                                    # of its whole turn, which kept a turn's R on its ball 17 frames after its turn)
    "PIVOT_LAND_W": (3.0, 1.35),     # a pivot's first (frames, weight): the leg lands into it, so its reach there
                                    # weighs more when the pivot is placed (a turn's R landed with a straight knee)
    "PIVOT_STEP_TAU_S": 0.15,       # how a step's speed weighs against the leg's reach when a pivot is placed
    "JUMP_TAKEOFF_RATE": 630.0,     # deg/s: a jump's heel rises no faster than this at takeoff (42 deg in 2 frames)
                                    # (only with JUMP_TAKEOFF_SOURCE off)
    "JUMP_TAKEOFF_SOURCE": True,    # 1.5: a jump's takeoff rolls as the corrected source does on the floor: its heel
                                    # rises with the source's own pitch from the source's heel rise (no rate cap),
                                    # its toe pivots on its tip where the source's does, and the contact lasts until
                                    # the source's toe leaves (JUMP_TOE_LEAVE_FINAL); the canned roll flicked the heel
                                    # 21 deg up a frame before the boot left while the source's rose 3 deg, and the
                                    # boot left at twice the source's speed with the knee 10-20 deg more bent
                                    # (review-4 gait-r4-5, ground-27). False: JUMP_TAKEOFF_RATE's roll
    "JUMP_TOE_LEAVE_FINAL": 0.005,  # ... the source's toe has left once its tip stays more than this above its level
                                    # on the contact
    "TOE_GUARD_SKIN": True,         # 1.5 (fix round 4): a gait's toe_knee_guard ends a stance sooner only where the
                                    # skinned boot still leaves from its toe there (_toe_guard_veto)
    "JUMP_TOE_KNEE_GUARD": 5.0,     # 1.5: ... and a frame earlier where holding the toe that long would straighten the
                                    # planted knee more than this many degrees below the source's own bend on the toe-off
                                    # frame (the run's toe_knee_guard; review-4 gait-r4-5 step 4)
    "JUMP_LAND_EASE_S": 0.2,        # 1.6: over a jump's last this before its landing the air pitch cap eases out onto the
                                    # corrected source's pitch (0: off; review-5 ground-r5-1). Skywright's 8 landings
                                    # come down 15.5-32.3 mm a frame into the touch (0.1 s: 15.8-36.1; off: 16.7-41.2;
                                    # the source 0.4-9.0) with the knee as before
    "JUMP_LAND_TOE_PIVOT": False,   # 1.6 test setting: over a jump's landing hold the eased cap turns the boot about its
                                    # toe tip (9.8-30.1 mm a frame, but the knee whipped 3.97x and 4.96x the source's)
    "JUMP_LAND_PIVOT_RAMP_S": 0.0333,  # 1.6: ... coming in over this before the hold (from turning about the ankle)
    "JUMP_LAND_SOURCE": True,       # 1.7 (review-6 ground-r6-1): over a jump's landing hold (the last JUMP_HOLD_S
                                    # before the landing) the boot comes down as the corrected source's does: its foot
                                    # and toe take the corrected source's own pitch and roll at the build's ankle (the
                                    # air pitch cap's ease, JUMP_LAND_EASE_S, ends where the hold starts and the cap's
                                    # spread stops there; the hold's turn onto the landing plant comes in on the
                                    # touchdown frame only, its heading part as before), its clearance there is the
                                    # source boot's own (the landing profile's 12 mm a frame before the touch had held
                                    # it 15.7-35.9 mm up where the source's was 3.2-21.2), the leg may straighten there
                                    # as far as the source's does (KNEE_LAND_SWING otherwise), and the landing plant
                                    # lands at the source's own pitch where the source's boot is already flatter than
                                    # 7 deg on the contact's first frame (it touched between frames; landed at 7 deg,
                                    # the boot hung its ankle 10 mm over the source's through the hold). False: 1.6
    "JUMP_LAND_GAP_SHARE": 0.7,     # 1.7 (review-6 ground-r6-1): over a jump's landing hold the boot's lowest point
                                    # follows the corrected source boot's, lowered by this share of the gap the
                                    # source's boot still has to the floor on the touchdown frame (it touches between
                                    # frames: up to 4.9 mm over the floor there). 1: the source's descent moved down by
                                    # the whole gap (a frame before the touch the boot sat up to 6 mm under the
                                    # source's); 0: the source's own heights (the last frame's drop grew to 1.6-1.9x
                                    # the source's on Rafi's L52 and R28). Where the source's boot is already under the
                                    # floor on the touchdown frame (Skywright L53, R53), its own heights. None: off
    "JUMP_HOLD_S": 0.1,             # 1.5: a jump's boot moves with the source's own boot (its offset held) over the
                                    # first this after it leaves and the last this before it lands (3 frames at 30
                                    # fps); the offset changes only higher up
    "JUMP_LAND_LOW_FINAL": 0.015,   # a jump's landing may start on the frame before the first contact key only
                                    # if the original foot is this close to the floor there
    # loops (close_loops)
    "LOOP_STEP_ERR": 0.35,          # the jump from the last key to the first is an ordinary step when it strays
                                    # less than this share of a step from the steps beside it
    "LOOP_STRIDE_MATCH": 0.04,      # whole strides: key k and key k + P agree within this share of the leg length
                                    # (median over the clip)
    # falls
    "FALL_CATCH_FINAL": 0.9,        # m/s: a released foot rejoins the original motion no faster than this
    "FALL_SLIDE_V_FINAL": 0.35,     # m/s: a swinging foot moving faster than this over the floor ...
    "FALL_SKIM_FINAL": 0.015,       # ... keeps its boot at least this high (4 mm read as touching: a scrape),
    "FALL_SKIM_RAMP_S": 0.13,       # ... easing in over this after it leaves a plant (and out before the next)
    "FALL_FLOOR_FINAL": 0.030,      # a fall's boot that is not planted, nearly still and whose source pose has it
                                    # within this of the floor rests on it: fully up to 60% of this, fading out above
    "FALL_REST_FINAL": 0.001,       # a fall's lying boot that rests on the floor: its lowest point at this height
    "FALL_LIE_MAX_FINAL": 0.060,    # one up to this high in the source pose is never left higher than that
    "FALL_LIE_REST": True,          # True: a lying boot that is within FALL_LIE_MAX_FINAL of the floor as corrected
                                    # (not in the source pose) rests on it too, the lying leg bent down past the
                                    # source's pose (review-2/3 decision 8; on from 1.4: the stiff boot floated)
    "FALL_LIE_STILL_S": 0.2,        # ... when it lies still (ankle slower than FALL_SLIDE_V) for this long or longer
    "FALL_SKIM_LIE_FINAL": 0.005,   # a lowered boot whose lowest point still moves over the floor faster than
                                    # FALL_SLIDE_V (it rolls onto its side) stays at least this high (no scrape)
    "FALL_HOLD_HIP_FRAC": 0.97,     # a fall's upright contact is held (not slid) while the hips stay above this share
                                    # of their standing height (the highest so far): the body has not begun to fall,
                                    # so a boot gliding with the source would skate (None: slide with the source)
    "FALL_SLIDE_EASE_S": 0.17,      # a slide starts from the held boot, its speed eased in from 0 to the source's
                                    # over this (no jump onto the source's path, never faster than the source)
    "FALL_SLIDE_CATCH_X": 2.0,      # 1.4: a slide that starts from a held boot catches up with the source's boot,
                                    # moving straight toward it at most this times the source's speed (None: it
                                    # slides at the source's speed from where it was held, trailing it; review-3
                                    # gait-r3-2 asked for about 2x; 2.5 caught up 1.5 frames sooner)
    "FALL_SLIDE_CATCH_ACC": 10.0,   # m/s2: ... its speed over the source's rising and braking by at most this
    "FALL_SLIDE_CATCH_VMIN": 0.2,   # m/s: ... the speed cap's floor where the source's boot is nearly still
    "FALL_LIFT_RAMP_S": 0.1,        # a boot leaving a slide rises to LAND_CLEAR over this (eased), not at LIFT_ACC
    "FALL_SLIDE_RELEASE_S": 0.4,    # 1.4: a boot leaving a fall's slide hands its last offset from the source's boot
                                    # back over at least this (6 frames moved it 1.5x the source's speed just off the
                                    # floor: review-3 ground-20 asked for the whole flight, at most about 1.2x)
    "ANKLE_ROLL_MAX": 22.0,         # degrees: a sliding boot (a fall) rolls onto its edge so the ankle rolls against
                                    # the shin at most this far (a boot levelled under a shin leaning sideways rolled
                                    # the ankle 30-58 deg); planted boots stay flat
    # toes and in-air pitch
    "ANKLE_DORSI_MAX_PLANTED": 45.0,  # degrees: the same cap for a planted foot: a heel strike lands with less toe
                                    # up and a heel-off lifts the heel further, never past flat or off the floor (the
                                    # kit's crouched push struck at 52-58 with 58 here; the shaft squeezes to 0.15
                                    # of its edge lengths at 56, 0.3 at 42-44)
    "ANKLE_DORSI_MAX_SLIDE": 35.0,  # degrees: the cap for a sliding boot (a fall's): it tips onto its heel less (its
                                    # shaft also takes the edge roll: 44 deg with 25 deg of roll squeezed it to 0.28)
    "ANKLE_DORSI_MAX": 50.0,        # degrees: the ankle bends the toes toward the shin at most this far in the air
                                    # (segment.py's shaft weights turn no faces over up to 50 in the stress poses):
                                    # the foot points its toes down instead; eased over time; None: off
    "ANKLE_PLANTAR_MAX": 38.0,      # degrees: and points the toes away from the shin at most this far (a boot cut low
                                    # at the back folds there past ~40): a planted foot lifts its heel less (never
                                    # past flat), a foot in the air turns its toes up; eased the same way; None: off
    "ANKLE_CAP_SWING_OWN": True,    # 1.4: a swing key's cap turn is spread from swing keys only (its plants' caps
                                    # reach it through the swing's blend into their capped poses): spread from a
                                    # capped heel strike, it tipped the push's boots 20-27 deg toes-down over the
                                    # last 6 frames, skimming the floor, and the heel fell 50 mm in the contact
                                    # frame (review-3 gait-r3-3)
    "ANKLE_CAP_EASE_KEYS": 2,       # the caps' turn is spread this many keys each way and smoothed over as many (a
                                    # heel lifted 18 degrees within a key or two pops the knee)
    "TOE_BEND_MAX": 35.0,           # degrees: toes bent up at most this far against the foot (a lug-soled boot can't
                                    # bend 60 degrees; its toe crease crumples), easing in from 5 degrees below
    "TOE_BEND_MAX_AIR": 25.0,       # ... and in a swing away from its plants (the boot's vamp folds past ~25 there:
                                    # a planted foot needs the bend to keep its toes on the floor, a dangling one not)
    "TOE_AIR_EASE_S": 0.15,         # next to a plant a swing's toe limit eases from TOE_BEND_MAX to TOE_BEND_MAX_AIR
                                    # over this
    "TOE_HINGE": True,              # 1.7 (review-6 deform-r6-1): on every key with no plant (swings, free keys) the
                                    # ToeBase turns against the Foot only about the boot's side axis (the ball
                                    # crease): the source's own yaw and roll of the toes against the foot are left out
                                    # (the turn's L swing copied the source's 35 deg of toe roll and 17 of yaw, and
                                    # the part weights put all of it into the ball crease: the forefoot tread turned
                                    # against the heel and the sole folded under). Not on a climb's keys (ruling R7)
                                    # nor a fall's: its free keys are the lying boot (FALL_LIE_REST, decision 8);
                                    # hinged there, the lying R toe curled 3.6 deg further and foot_check read that
                                    # boot's lying stance drifting 30.0 mm (17.6 unhinged) with a new pitch pop at
                                    # f65, though the boot itself lay where it had.
                                    # False: the source's toes as they are
    "TOE_CURL_MAX_AIR": 5.0,        # 1.7 (review-6 deform-r6-3): and in a swing the toes bend down against the foot at
                                    # most this far (softly, from 0): the source's toes curled 22-25 deg down in the
                                    # jump's air and the turn's L swing, and the toe cap kinked down at the ball (its
                                    # sole squeezed to 0.25-0.30 of its edges). Not on a fall's or a climb's keys (the
                                    # fall's lying curl is FALL_LIE_REST's, decision 8; R7). None: off
    "TOE_CURL_EASE_S": 0.0,         # 1.7: ... coming in over this after a plant (0: from the first swing key; a plant's
                                    # toes are flat or bent up, never curled, so nothing jumps there). Eased over
                                    # TOE_AIR_EASE_S (0.15 s) the jump's toes still curled to -22 and -25 deg two and
                                    # three frames after the takeoff, and the turn's L to -12 three frames before it
                                    # landed
    "JUMP_AIR_PITCH": -28.0,        # jumps: in the air the boot points down at most this far (the spec's "a little"),
                                    # eased in over the first frames after takeoff; None: off. 1.5: from a takeoff
                                    # that points less far (JUMP_TAKEOFF_SOURCE) it holds from the first air frame,
                                    # so the pitch goes one way into it with no rebound
    # standing clips
    "SEATED_HIP_FRAC": 0.7,         # 1.4: a standing clip whose hips stay below this share of their rest height (on
                                    # 90% of its keys) sits: its record is kind "seated", with the seat's height
                                    # (seat_height_m); its feet are fixed as a standing clip's (review-3 ground-21)
    "STAND_PIN_LIFT_FINAL": 0.06,   # a foot that only shuffles (its boot lifts at most this between contacts) ...
    "STAND_PIN_AIR": 0.5,           # ... and is off the floor less than this share of the clip is pinned for the whole
                                    # clip, where it stood longest (the spec: standing feet stay flat and still)
    "STAND_HEEL_RAISE": True,       # 1.5 (review-4 gait-r2-3, decision 4, ruling R6): a standing boot keeps the
                                    # source's heel raise (a resting leg): its pitch follows the corrected source's
                                    # where that lifts the heel (toes-up tilts and tilts under 2-6 deg stay flat), about
                                    # the ball joint with the toes flat on the floor, so the ball stays where the boot
                                    # stands (not a boot pinned for its shuffles: STAND_PIN_*); the record gives those
                                    # frames as heel_up_frames (lock ball_joint_m there).
                                    # Flattened, the idle's resting knee bent 10.5 deg on average against the source's
                                    # 20.6. False: standing boots stand flat
    # climbs
    "CLIMB_LEAP_FINAL": 0.03,       # the floor phase (a run-up) ends where both boots are this high and the hips rise
    "LEDGE_STILL_FINAL": 0.003,     # after the leap, a boot whose lowest point stays within this ...
    "LEDGE_MIN_FRAMES": 3,          # ... for this many frames (sole near level) stands still on something ...
    "LEDGE_BAND": 0.05,             # ... and on the ledge at the top when that is within this share of the height of
                                    # the highest such stand (a foothold on the wall lower down is not the ledge);
                                    # it is locked there, on the ledge's one surface
    "LEDGE_HEIGHT_FINAL": None,     # metres: the ledge's height when something else sets it (the hand system's ledge,
                                    # the level); None: read from where the boots stand
    "LEDGE_EDGE_BELOW_FINAL": 0.02,  # a climb record's ledge_edge: boot points more than this below the ledge top
                                     # (and not standing on it) must lie in front of the wall face
}

DEBUG = False  # True: fix_action() also collects the knee turns and the hip-drop needs of every key into LAST
LAST = {}      # the last fix_action(): its clip, plan, solve and (with DEBUG) debug lists, for inspection and tests

# ----------------------------------------------------------------------------------------------------
# small math helpers
# ----------------------------------------------------------------------------------------------------

def _clamp(x, a, b):
    return a if x < a else b if x > b else x


def smoothstep(u):
    u = _clamp(u, 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


def hermite(p0, m0, p1, m1, u, dt):
    """Cubic Hermite between values p0 and p1 with slopes m0, m1 (per unit time) over an interval dt."""
    u2, u3 = u * u, u * u * u
    h00 = 2 * u3 - 3 * u2 + 1
    h10 = u3 - 2 * u2 + u
    h01 = -2 * u3 + 3 * u2
    h11 = u3 - u2
    return p0 * h00 + m0 * (h10 * dt) + p1 * h01 + m1 * (h11 * dt)


def quat_log(q):
    """Rotation vector (axis * angle, radians) of a quaternion, taking the short way."""
    if q.w < 0:
        q = -q
    v = Vector((q.x, q.y, q.z))
    s = v.length
    if s < 1e-12:
        return Vector((0.0, 0.0, 0.0))
    ang = 2.0 * math.atan2(s, q.w)
    return v * (ang / s)


def quat_exp(r):
    ang = r.length
    if ang < 1e-12:
        return Quaternion()
    return Quaternion(r / ang, ang)


def swing_twist(q, axis):
    """Split q into swing * twist, twist about the unit axis."""
    v = Vector((q.x, q.y, q.z))
    p = axis * v.dot(axis)
    tw = Quaternion((q.w, p.x, p.y, p.z))
    if tw.magnitude < 1e-9:
        tw = Quaternion()
    else:
        tw.normalize()
    sw = q @ tw.inverted()
    return sw, tw


def twist_angle(q, axis):
    _, tw = swing_twist(q, axis)
    v = Vector((tw.x, tw.y, tw.z))
    ang = 2.0 * math.atan2(v.dot(axis), tw.w)
    if ang > math.pi:
        ang -= 2 * math.pi
    if ang < -math.pi:
        ang += 2 * math.pi
    return ang


def quat_average(qs, ws=None):
    """Weighted average of nearby quaternions (sign-aligned, normalised linear mean)."""
    if not qs:
        return Quaternion()
    ws = ws or [1.0] * len(qs)
    ref = qs[0]
    acc = [0.0, 0.0, 0.0, 0.0]
    for q, w in zip(qs, ws):
        if ref.dot(q) < 0:
            q = -q
        acc[0] += q.w * w
        acc[1] += q.x * w
        acc[2] += q.y * w
        acc[3] += q.z * w
    n = math.sqrt(sum(a * a for a in acc))
    if n < 1e-12:
        return Quaternion()
    # (mathutils' Vector.normalize leaves the 4th component of a 4D vector untouched)
    return Quaternion((acc[0] / n, acc[1] / n, acc[2] / n, acc[3] / n))


def angle_deg(q):
    q = q.normalized()
    return math.degrees(2.0 * math.acos(_clamp(abs(q.w), 0.0, 1.0)))


def median(xs):
    s = sorted(xs)
    n = len(s)
    if n == 0:
        return 0.0
    return s[n // 2] if n % 2 else 0.5 * (s[n // 2 - 1] + s[n // 2])


def wrap_pi(a):
    return (a + math.pi) % (2 * math.pi) - math.pi


def circ_median(angles):
    """Median of angles (radians) that lie within half a turn of each other."""
    if not angles:
        return 0.0
    ref = angles[0]
    return wrap_pi(ref + median([wrap_pi(a - ref) for a in angles]))


def rot_about(point, q):
    """4x4 rotation by q about a point."""
    return Matrix.Translation(point) @ q.to_matrix().to_4x4() @ Matrix.Translation(-point)


def pitch_roll_yaw(Rw, Rrest, fwd_rest):
    """Pitch (toe up +), roll (left side up +) and yaw of a bone relative to its rest, in degrees."""
    G = Rw @ Rrest.inverted()
    x = G @ fwd_rest
    y = G @ UP.cross(fwd_rest).normalized()
    pitch = math.degrees(math.asin(_clamp(x.z, -1, 1)))
    roll = math.degrees(math.asin(_clamp(y.z, -1, 1)))
    yaw = math.degrees(math.atan2(x.y, x.x))
    return pitch, roll, yaw


def _gauss(vals, sigma, periodic):
    """Gaussian smoothing of a list of floats (sigma in samples)."""
    n = len(vals)
    if sigma <= 0 or n < 3:
        return list(vals)
    r = max(1, int(3 * sigma))
    w = [math.exp(-0.5 * (k / sigma) ** 2) for k in range(-r, r + 1)]
    out = []
    for i in range(n):
        acc = ws = 0.0
        for k, wk in zip(range(-r, r + 1), w):
            j = i + k
            if periodic:
                j %= n
            elif j < 0 or j >= n:
                continue
            acc += vals[j] * wk
            ws += wk
        out.append(acc / ws)
    return out


def _envelope(vals, radius, sigma, periodic):
    """A smooth curve at or above vals: running max over +-radius samples, then Gaussian, then max."""
    n = len(vals)
    if n == 0:
        return []
    mx = []
    for i in range(n):
        m = 0.0
        for k in range(-radius, radius + 1):
            j = i + k
            if periodic:
                j %= n
            elif j < 0 or j >= n:
                continue
            m = max(m, vals[j])
        mx.append(m)
    sm = _gauss(mx, sigma, periodic)
    out = [max(a, b) for a, b in zip(sm, vals)]
    return _gauss(out, max(0.5, sigma * 0.5), periodic) if any(o > 0 for o in out) else out


def _pchip(xs, ys, d0=None, d1=None):
    """Monotone cubic (Fritsch-Carlson) through the knots; optional end slopes. Returns f(x)."""
    n = len(xs)
    if n == 1:
        return lambda x: ys[0]
    h = [xs[i + 1] - xs[i] for i in range(n - 1)]
    dl = [(ys[i + 1] - ys[i]) / h[i] if h[i] > 1e-9 else 0.0 for i in range(n - 1)]
    m = [0.0] * n
    for i in range(1, n - 1):
        if dl[i - 1] * dl[i] <= 0:
            m[i] = 0.0
        else:
            w1 = 2 * h[i] + h[i - 1]
            w2 = h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / dl[i - 1] + w2 / dl[i])
    if n == 2:
        m[0] = m[1] = dl[0]
    else:
        m0 = ((2 * h[0] + h[1]) * dl[0] - h[0] * dl[1]) / (h[0] + h[1])
        if m0 * dl[0] <= 0:
            m0 = 0.0
        elif dl[0] * dl[1] <= 0 and abs(m0) > abs(3 * dl[0]):
            m0 = 3 * dl[0]
        m[0] = m0
        mn = ((2 * h[-1] + h[-2]) * dl[-1] - h[-1] * dl[-2]) / (h[-1] + h[-2])
        if mn * dl[-1] <= 0:
            mn = 0.0
        elif dl[-1] * dl[-2] <= 0 and abs(mn) > abs(3 * dl[-1]):
            mn = 3 * dl[-1]
        m[-1] = mn
    if d0 is not None:
        m[0] = d0
    if d1 is not None:
        m[-1] = d1

    def f(x):
        if x <= xs[0]:
            return ys[0] + m[0] * (x - xs[0]) if d0 is not None and False else ys[0]
        if x >= xs[-1]:
            return ys[-1]
        lo, hi = 0, n - 1
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if xs[mid] <= x:
                lo = mid
            else:
                hi = mid
        hh = xs[hi] - xs[lo]
        if hh < 1e-9:
            return ys[lo]
        u = (x - xs[lo]) / hh
        return hermite(ys[lo], m[lo], ys[hi], m[hi], u, hh)
    return f


class _Track:
    """Samples on a uniform grid t0 + k*dt (k = 0..n-1), evaluated anywhere with Catmull-Rom (C1).
    periodic: the samples cover exactly one period (the value at t0 + n*dt is the value at t0).
    kind: 'f' float, 'v' Vector, 'q' Quaternion."""

    def __init__(self, t0, dt, values, periodic, kind):
        self.t0, self.dt, self.v, self.periodic, self.kind = t0, dt, list(values), periodic, kind
        self.n = len(self.v)
        if kind == "q":  # keep neighbours in one hemisphere
            for i in range(1, self.n):
                if self.v[i].dot(self.v[i - 1]) < 0:
                    self.v[i] = -self.v[i]

    def _get(self, k):
        n = self.n
        if self.periodic:
            return self.v[k % n]
        if k < 0:
            if self.kind == "q":
                return self.v[0]
            return self.v[0] * 2 - self.v[min(1, n - 1)] if n > 1 else self.v[0]
        if k >= n:
            if self.kind == "q":
                return self.v[-1]
            return self.v[-1] * 2 - self.v[max(n - 2, 0)] if n > 1 else self.v[-1]
        return self.v[k]

    def at(self, t):
        x = (t - self.t0) / self.dt
        if not self.periodic:
            x = _clamp(x, 0.0, self.n - 1.0)
        k = math.floor(x)
        u = x - k
        p0, p1, p2, p3 = (self._get(k + j) for j in (-1, 0, 1, 2))
        if self.kind != "q":
            u2, u3 = u * u, u * u * u
            return (p1 * 2 + (p2 - p0) * u + (p0 * 2 - p1 * 5 + p2 * 4 - p3) * u2
                    + (p1 * 3 - p0 - p2 * 3 + p3) * u3) * 0.5
        base = p1
        inv = base.inverted()
        rs = []
        for q in (p0, p1, p2, p3):
            d = inv @ q
            if d.w < 0:
                d = -d
            rs.append(quat_log(d))
        r0, r1_, r2, r3 = rs
        u2, u3 = u * u, u * u * u
        r = (r1_ * 2 + (r2 - r0) * u + (r0 * 2 - r1_ * 5 + r2 * 4 - r3) * u2 + (r1_ * 3 - r0 - r2 * 3 + r3) * u3) * 0.5
        return base @ quat_exp(r)

    def vel(self, t, h=None):
        h = h or 0.05 * self.dt
        a, b = self.at(t - h), self.at(t + h)
        if self.kind == "q":
            if a.dot(b) < 0:
                b = -b
            return quat_log(b @ a.inverted()) / (2 * h)
        return (b - a) / (2 * h)


# ----------------------------------------------------------------------------------------------------
# actions (Blender 5 slotted actions)
# ----------------------------------------------------------------------------------------------------

def action_fcurves(action):
    out = []
    for layer in action.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                out += list(cb.fcurves)
    return out


def _channelbag(action, arm):
    ident = "OB" + arm.name
    first = None
    for layer in action.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                if first is None:
                    first = cb
                if getattr(cb, "slot", None) is not None and cb.slot.identifier == ident:
                    return cb
    if first is not None:
        return first
    from bpy_extras import anim_utils
    slot = action.slots[0] if len(action.slots) else action.slots.new(id_type="OBJECT", name=arm.name)
    return anim_utils.action_ensure_channelbag_for_slot(action, slot)


def key_times(action):
    times = set()
    for fc in action_fcurves(action):
        for k in fc.keyframe_points:
            times.add(round(k.co[0], 4))
    times = sorted(times)
    if len(times) > 1 and (times[-1] - times[0]) / (len(times) - 1) > 1.0001:
        f0, f1 = times[0], times[-1]
        times = sorted(set(times) | {float(f) for f in range(math.ceil(f0), math.floor(f1) + 1)})
    return times


def armature_actions(arm):
    """Actions that belong to arm: its active action, its NLA strips' actions, and any action with a
    slot made for it or channels on its bones."""
    out = []
    ad = arm.animation_data
    if ad:
        if ad.action:
            out.append(ad.action)
        for tr in ad.nla_tracks:
            for st in tr.strips:
                if st.action and st.action not in out:
                    out.append(st.action)
    ident = "OB" + arm.name
    names = set(arm.data.bones.keys())
    for a in bpy.data.actions:
        if a in out:
            continue
        if any(s.identifier == ident for s in a.slots):
            out.append(a)
            continue
        paths = [fc.data_path for fc in action_fcurves(a)]
        if any('pose.bones["' in p and p.split('"')[1] in names for p in paths):
            out.append(a)
    return out


class _ActionState:
    """Assign an action for sampling and put everything back afterwards."""

    def __init__(self, arm, action):
        self.arm = arm
        self.action = action

    def __enter__(self):
        arm = self.arm
        ad = arm.animation_data or arm.animation_data_create()
        self.saved = (ad.action, getattr(ad, "action_slot", None), [tr.mute for tr in ad.nla_tracks],
                      bpy.context.scene.frame_current, bpy.context.scene.frame_subframe,
                      [pb.matrix_basis.copy() for pb in arm.pose.bones], ad.use_nla)
        for tr in ad.nla_tracks:
            tr.mute = True
        ad.action = self.action
        if self.action is not None and len(self.action.slots):
            ident = "OB" + arm.name
            slot = next((s for s in self.action.slots if s.identifier == ident), self.action.slots[0])
            ad.action_slot = slot
        self.hidden = []
        for o in bpy.data.objects:
            if o.type == "MESH":
                for m in o.modifiers:
                    if m.type == "ARMATURE" and m.object == arm and m.show_viewport:
                        m.show_viewport = False
                        self.hidden.append(m)
        return self

    def __exit__(self, *exc):
        arm = self.arm
        ad = arm.animation_data
        act, slot, mutes, fc, fs, basis, use_nla = self.saved
        ad.action = act
        if act is not None and slot is not None:
            try:
                ad.action_slot = slot
            except Exception:
                pass
        for tr, m in zip(ad.nla_tracks, mutes):
            tr.mute = m
        ad.use_nla = use_nla
        for m in self.hidden:
            m.show_viewport = True
        if act is None:
            for pb, b in zip(arm.pose.bones, basis):
                pb.matrix_basis = b
        bpy.context.scene.frame_set(fc, subframe=fs)
        return False


def sample_pose(arm, action, times, names):
    """Armature-space matrices of the named pose bones at each time."""
    scene = bpy.context.scene
    out = []
    with _ActionState(arm, action):
        pbs = arm.pose.bones
        for t in times:
            f = math.floor(t)
            scene.frame_set(int(f), subframe=t - f)
            out.append({n: pbs[n].matrix.copy() for n in names})
    return out


# ----------------------------------------------------------------------------------------------------
# the rig: leg chains, boot geometry, constant offsets
# ----------------------------------------------------------------------------------------------------

def skinned_meshes(arm):
    return [o for o in bpy.data.objects if o.type == "MESH"
            and any(m.type == "ARMATURE" and m.object == arm for m in o.modifiers)]


class Leg:
    def __init__(self, arm, side):
        b = arm.data.bones
        self.side = side
        self.thigh, self.calf = f"{side}_Thigh", f"{side}_Calf"
        self.foot, self.toe = f"{side}_Foot", f"{side}_ToeBase"
        for n in (self.thigh, self.calf, self.foot, self.toe):
            if n not in b:
                raise ValueError(f"armature {arm.name} has no bone {n}")
        if (b[self.calf].parent.name != self.thigh or b[self.foot].parent.name != self.calf
                or b[self.toe].parent.name != self.foot):
            raise ValueError(f"{side} leg chain is not Thigh > Calf > Foot > ToeBase")
        self.rest = {n: b[n].matrix_local.copy() for n in (self.thigh, self.calf, self.foot, self.toe)}
        self.pelvis = b[self.thigh].parent.name
        self.rest[self.pelvis] = b[self.pelvis].matrix_local.copy()
        self.rel = {n: self.rest[b[n].parent.name].inverted() @ self.rest[n]
                    for n in (self.thigh, self.calf, self.foot, self.toe)}
        self.relq = {n: self.rel[n].to_quaternion() for n in self.rel}
        self.restq = {n: self.rest[n].to_quaternion() for n in self.rest}
        self.L1 = (b[self.calf].head_local - b[self.thigh].head_local).length
        self.L2 = (b[self.foot].head_local - b[self.calf].head_local).length
        self.rest_hip = b[self.thigh].head_local.copy()
        self.rest_knee = b[self.calf].head_local.copy()
        self.rest_ankle = b[self.foot].head_local.copy()
        self.rest_ball = b[self.toe].head_local.copy()
        self.twists = [c.name for c in b[self.thigh].children_recursive
                       if c.name not in (self.calf, self.foot, self.toe)]
        self.bones = [self.thigh, self.calf, self.foot, self.toe]
        # knee hinge: the thigh's own local axis (X or Z) nearest the side axis at rest, pointing left (+Y)
        # (the same choice the studio's foot_check makes, so "the knee's facing" means the same thing)
        R = self.rest[self.thigh].to_3x3()
        cols = [Vector(R.col[0]), Vector(R.col[2])]
        loc = [Vector((1, 0, 0)), Vector((0, 0, 1))]
        i = max(range(2), key=lambda j: abs(cols[j].y))
        sgn = 1.0 if cols[i].y > 0 else -1.0
        self.hinge_local = loc[i] * sgn
        self.thigh_axis_local = Vector((0, 1, 0))


class Rig:
    """What analyze() finds out about one armature."""

    def __init__(self):
        self.legs = {}
        self.hip = None
        self.hip_parent = None
        self.floor = 0.0
        self.height = 1.0
        self.geo = {}
        self.offsets = {}
        self.clip_offsets = {}
        self.height_offset = 0.0
        self.clip_height = {}
        self.notes = []

    def u(self, x):
        """A raw-unit distance tuned on a 0.978-tall raw rig, scaled to this rig."""
        return x * self.height / REF_H


def _hip_bone(arm, legs):
    b = arm.data.bones
    p = b[legs["L"].thigh].parent
    chain = []
    while p is not None:
        chain.append(p)
        p = p.parent
    for bone in chain:
        if bone.name == "Hip":
            return bone.name
    return chain[-2].name if len(chain) >= 2 else chain[-1].name


def _mesh_rest(arm, meshes):
    """Rest positions (armature space) and bone weights of every skinned vertex."""
    to_arm_all = arm.matrix_world.inverted()
    verts, weights = [], []
    deform = {b.name for b in arm.data.bones if b.use_deform}
    for o in meshes:
        m = to_arm_all @ o.matrix_world
        # only groups that are deforming bones (segment.py adds "part:<name>" groups that match no bone)
        names = {g.index: g.name for g in o.vertex_groups if g.name in deform}
        for v in o.data.vertices:
            verts.append(m @ v.co)
            weights.append({names[g.group]: g.weight for g in v.groups if g.weight > 1e-5 and g.group in names})
    return verts, weights


def _seat_region(rig, verts, weights, arm=None):
    """The vertices a seated character sits on (seated kind, 1.4): those weighted most to the hips, the pelvis
    or a thigh (or one of the thigh's own twist bones, which carry the thigh's skin on rig v1.0), and, for a
    thigh, lying over its upper 40% (near the hip joint, not the knee). Their rest positions and weights, for
    the seat height (_seat_height)."""
    hips = {rig.hip} | {rig.legs[s].pelvis for s in SIDES}
    thighs = {rig.legs[s].thigh: rig.legs[s] for s in SIDES}
    if arm is not None:  # the thigh's twist bones (not the calf's)
        for s in SIDES:
            leg = rig.legs[s]
            under_calf = {c.name for c in arm.data.bones[leg.calf].children_recursive}
            for n in leg.twists:
                if n not in under_calf:
                    thighs[n] = leg
    idx, co, ws = [], [], []
    for i, (p, w) in enumerate(zip(verts, weights)):
        if not w:
            continue
        top = max(w, key=w.get)
        if top in thighs:
            leg = thighs[top]
            h = leg.rest_hip
            ax = leg.rest[leg.calf].translation - h
            L = ax.length
            if L < 1e-9 or (p - h).dot(ax) / (L * L) > 0.4:
                continue
        elif top not in hips:
            continue
        idx.append(i)
        co.append(p.copy())
        ws.append(dict(w))
    return dict(co=co, w=ws, bones=sorted({b for w in ws for b in w}))


def _seat_height(rig, arm, action, times, k_final):
    """A seated clip's seat: the lowest point of the seat region (_seat_region), skinned with the clip's pose at
    up to 9 keys across it; the median over those keys, and the range (final metres above the floor)."""
    sr = getattr(rig, "seat", None)
    if not sr or not sr["co"]:
        return None
    ts = [times[round(j * (len(times) - 1) / 8.0)] for j in range(9)] if len(times) > 9 else list(times)
    rest = {b: arm.data.bones[b].matrix_local for b in sr["bones"]}
    Ms = sample_pose(arm, action, ts, sr["bones"])
    lows = []
    for M in Ms:
        dm = {b: M[b] @ rest[b].inverted() for b in sr["bones"]}
        lo = None
        for p, w in zip(sr["co"], sr["w"]):
            tot = sum(w.values()) or 1.0
            v = Vector((0.0, 0.0, 0.0))
            for b, x in w.items():
                v += (dm[b] @ p) * (x / tot)
            lo = v.z if lo is None else min(lo, v.z)
        lows.append(lo - rig.floor)
    return dict(height=median(lows) * k_final, low=min(lows) * k_final, high=max(lows) * k_final, keys=ts)


def _boot_geometry(rig, leg, verts, weights, floor, height):
    foot, toe = leg.foot, leg.toe
    Rf = leg.rest[foot]
    Rt = leg.rest[toe]
    ankle = leg.rest_ankle
    other = rig.legs["R" if leg.side == "L" else "L"].rest_ankle
    idx = []
    for i, (p, w) in enumerate(zip(verts, weights)):
        tot = sum(w.values()) or 1.0
        wf = (w.get(foot, 0.0) + w.get(toe, 0.0)) / tot
        if wf < 0.25:
            continue
        if (p.xy - ankle.xy).length > (p.xy - other.xy).length:
            continue
        idx.append(i)
    if len(idx) < 20:
        raise ValueError(f"no boot found for {leg.side}")
    fwd = (leg.rest_ball - ankle)
    fwd.z = 0
    fwd.normalize()
    lat = UP.cross(fwd).normalized()
    sole_tol = 0.006 * height
    sole = [i for i in idx if verts[i].z < floor + sole_tol]
    tws = set(i for i in idx if (weights[i].get(toe, 0.0) / (sum(weights[i].values()) or 1)) > 0.5)
    tw = [i for i in idx if i in tws]
    hw = [i for i in idx if i not in tws]
    # heel pivot: lowest boot point when the foot pitches 12 degrees toe-up
    th = math.radians(12)

    def low_heel(i):
        d = verts[i] - ankle
        return d.dot(fwd) * math.sin(th) + d.z * math.cos(th)
    hv = min(idx, key=low_heel)
    hmin = low_heel(hv)
    near = [i for i in idx if low_heel(i) < hmin + 0.0015 * height]
    heel = Vector((0, 0, 0))
    for i in near:
        heel += verts[i]
    heel /= len(near)
    sole_lat = (sum(((verts[i] - ankle).dot(lat) for i in sole), 0.0) / max(1, len(sole)))
    heel = heel - lat * (heel - ankle).dot(lat) + lat * sole_lat
    heel.z = floor
    # toe tip pivot: lowest boot point when the toe pitches 20 degrees down
    tt = math.radians(20)

    def low_toe(i):
        d = verts[i] - leg.rest_ball
        return -d.dot(fwd) * math.sin(tt) + d.z * math.cos(tt)
    pool = tw if len(tw) > 10 else idx
    tv = min(pool, key=low_toe)
    tmin = low_toe(tv)
    near = [i for i in pool if low_toe(i) < tmin + 0.0015 * height]
    tip = Vector((0, 0, 0))
    for i in near:
        tip += verts[i]
    tip /= len(near)
    tip = tip - lat * (tip - ankle).dot(lat) + lat * sole_lat
    tip.z = max(floor, tip.z)
    # ball contact: the floor under the ToeBase joint
    ball_floor = leg.rest_ball.copy()
    ball_floor.z = floor
    Rfi, Rti = Rf.inverted(), Rt.inverted()
    # boot points for clearance checks (the lower part of the boot), in each bone's rest-relative frame
    low_cut = floor + 0.35 * (ankle.z - floor)
    pts_f = [verts[i].copy() for i in hw if verts[i].z < low_cut]
    pts_t = [verts[i].copy() for i in tw if verts[i].z < low_cut]
    if len(pts_f) > 160:
        pts_f = pts_f[::max(1, len(pts_f) // 160)]
    if len(pts_t) > 120:
        pts_t = pts_t[::max(1, len(pts_t) // 120)]
    flat_tilt = (0.0, 0.0)
    if len(sole) > 10:
        xs = [(verts[i] - ankle).dot(fwd) for i in sole]
        ys = [(verts[i] - ankle).dot(lat) for i in sole]
        zs = [verts[i].z for i in sole]
        n = len(sole)
        mx, my, mz = sum(xs) / n, sum(ys) / n, sum(zs) / n
        sxx = sum((x - mx) ** 2 for x in xs)
        sxz = sum((x - mx) * (z - mz) for x, z in zip(xs, zs))
        syy = sum((y - my) ** 2 for y in ys)
        syz = sum((y - my) * (z - mz) for y, z in zip(ys, zs))
        flat_tilt = (math.degrees(math.atan(sxz / sxx)) if sxx > 0 else 0.0,
                     math.degrees(math.atan(syz / syy)) if syy > 0 else 0.0)
    # boot heading the way the studio's foot_check reads it: long axis of the rest sole (2x2 PCA)
    sx = [verts[i].x for i in sole] or [verts[i].x for i in idx]
    sy = [verts[i].y for i in sole] or [verts[i].y for i in idx]
    n = len(sx)
    mx, my = sum(sx) / n, sum(sy) / n
    cxx = sum((x - mx) ** 2 for x in sx) / n
    cyy = sum((y - my) ** 2 for y in sy) / n
    cxy = sum((x - mx) * (y - my) for x, y in zip(sx, sy)) / n
    ang = 0.5 * math.atan2(2 * cxy, cxx - cyy)
    heading = Vector((math.cos(ang), math.sin(ang), 0.0))
    if heading.x < 0:
        heading = -heading
    # footprint outline (sole points, floor plane) for overlap checks
    outline = [verts[i].copy() for i in sole] if len(sole) >= 8 else [verts[i].copy() for i in idx]
    xs_all = [(verts[i] - ankle).dot(fwd) for i in idx]
    return dict(idx=idx, sole=sole, heel_idx=hw, toe_idx=tw, fwd=fwd, lat=lat, heading=heading,
                heel=heel, tip=tip, ball=ball_floor, joint=leg.rest_ball.copy(), ankle=ankle.copy(),
                heel_f=Rfi @ heel, tip_t=Rti @ tip, ball_t=Rti @ ball_floor,
                pts_f=pts_f, pts_t=pts_t, outline=outline, length=max(xs_all) - min(xs_all),
                sole_tilt=flat_tilt, sole_count=len(sole), boot_count=len(idx))


def _skin_data(arm, rig, leg, verts, weights):
    """The lower boot as Blender skins it (rest positions, normalized weights, the bones that move it), so
    the planted contact can be checked on the skinned mesh and not only on a rigid model of the boot."""
    import numpy as np
    other = rig.legs["R" if leg.side == "L" else "L"].rest_ankle
    cut = rig.floor + 0.6 * (leg.rest_ankle.z - rig.floor)
    idx = [i for i, p in enumerate(verts) if p.z < cut and weights[i]
           and (p.xy - leg.rest_ankle.xy).length < (p.xy - other.xy).length]
    bones = sorted({b for i in idx for b in weights[i]})
    col = {b: j for j, b in enumerate(bones)}
    W = np.zeros((len(idx), len(bones)))
    for r, i in enumerate(idx):
        tot = sum(weights[i].values())
        for b, w in weights[i].items():
            W[r, col[b]] = w / tot
    P = np.array([[verts[i].x, verts[i].y, verts[i].z, 1.0] for i in idx])
    chain = (leg.thigh, leg.calf, leg.foot, leg.toe)
    drivers = []
    for b in bones:
        x = arm.data.bones[b]
        while x is not None and x.name not in chain:
            x = x.parent
        drivers.append(x.name if x is not None else None)
    rest_inv = np.array([np.array(arm.data.bones[b].matrix_local.inverted()) for b in bones])
    hd = rig.geo[leg.side]["heading"]
    u = P[:, 0] * hd.x + P[:, 1] * hd.y
    uj = leg.rest_ball.x * hd.x + leg.rest_ball.y * hd.y
    L = float(u.max() - u.min())
    toe = u > uj + 0.05 * L
    sole = (P[:, 2] < rig.floor + 0.006 * rig.height) & ~toe
    # heel and ball regions as the studio's checker takes them (rear quarter; the 15% behind the toe joint)
    ball = (u >= uj - 0.15 * L) & (u <= uj)
    return dict(idx=idx, P=P, W=W, bones=bones, drivers=drivers, rest_inv=rest_inv, u=u, toe=toe,
                heel=u < u.min() + 0.25 * L, n=len(idx), sole=sole, ball=ball)


def _np44(R, t):
    import numpy as np
    M = np.eye(4)
    M[:3, :3] = np.array(R.to_matrix())
    M[:3, 3] = (t.x, t.y, t.z)
    return M


def _fk(rig, s, S, Rth, Rc, Rf):
    """Knee, ankle and ball joint positions from the hip joint and the leg's world rotations."""
    leg = rig.legs[s]
    E = S + Rth @ leg.rel[leg.calf].translation
    A = E + Rc @ leg.rel[leg.foot].translation
    J = A + Rf @ leg.rel[leg.toe].translation
    return E, A, J


def skin_verts(rig, s, S, Rth, Rc, Rf, Rt, M_old, dhip):
    """Skinned lower-boot vertices (N x 3, armature space) for one leg pose.
    M_old: the original pose of this frame (matrices of the skin's other bones); dhip: the hip's shift."""
    import numpy as np
    sk = rig.skin[s]
    leg = rig.legs[s]
    E, A, J = _fk(rig, s, S, Rth, Rc, Rf)
    new = {leg.thigh: _np44(Rth, S), leg.calf: _np44(Rc, E), leg.foot: _np44(Rf, A), leg.toe: _np44(Rt, J)}
    V = np.zeros((sk["n"], 3))
    for j, (b, d) in enumerate(zip(sk["bones"], sk["drivers"])):
        if b in new:
            M = new[b]
        elif d is not None:
            # a twist or helper bone keeps its pose relative to the leg bone it hangs from
            M = new[d] @ np.linalg.inv(np.array(M_old[d])) @ np.array(M_old[b])
        else:
            M = np.array(M_old[b])
            M[:3, 3] += (dhip.x, dhip.y, dhip.z)
        Sm = M @ sk["rest_inv"][j]
        V += sk["W"][:, j:j + 1] * (sk["P"] @ Sm.T)[:, :3]
    return V


def _foot_offset_samples(rig, leg, Ms):
    """Per sample: (bone-local foot offset, bone-local toe offset, yaw, ankle z, foot rotation)."""
    Rf0 = leg.restq[leg.foot]
    Rt0 = leg.restq[leg.toe]
    out = []
    for M in Ms:
        Rf = M[leg.foot].to_quaternion()
        Rt = M[leg.toe].to_quaternion()
        G = Rf @ Rf0.inverted()
        yaw = twist_angle(G, UP)
        Z = Quaternion(UP, yaw)
        Kf = (Z @ Rf0).inverted() @ Rf      # foot = (yawed rest) @ Kf
        Kt = (Z @ Rt0).inverted() @ Rt      # toe = (yawed rest) @ Kt
        out.append((Kf, Kt, yaw, M[leg.foot].translation.z, Rf, M[leg.foot].translation.copy()))
    return out


def _planted_mask(samples, height, z_tol=0.004, w_tol=1.2):
    """Samples where the original foot is still in orientation and near its lowest ankle height."""
    zs = [s[3] for s in samples]
    zmin = min(zs)
    mask = []
    for i, s in enumerate(samples):
        if s[3] > zmin + z_tol * height:
            mask.append(False)
            continue
        a = samples[max(0, i - 1)][4]
        b = samples[min(len(samples) - 1, i + 1)][4]
        w = angle_deg(a.inverted() @ b) / 2.0
        mask.append(w < w_tol)
    return mask


def contact_points(rig, s, A, Rf, Rt):
    """Heel, ball and toe-tip floor points, ball joint, of a foot at ankle A with world rotations Rf, Rt."""
    leg, g = rig.legs[s], rig.geo[s]
    Gf = Rf @ leg.restq[leg.foot].inverted()
    Gt = Rt @ leg.restq[leg.toe].inverted()
    J = A + Gf @ (g["joint"] - leg.rest_ankle)
    heel = A + Gf @ (g["heel"] - leg.rest_ankle)
    ball = J + Gt @ (g["ball"] - g["joint"])
    tip = J + Gt @ (g["tip"] - g["joint"])
    return heel, ball, tip, J


def boot_low(rig, s, A, Rf, Rt):
    """Lowest point of the lower boot (rigid approximation) for a foot pose."""
    leg, g = rig.legs[s], rig.geo[s]
    Gf = Rf @ leg.restq[leg.foot].inverted()
    Gt = Rt @ leg.restq[leg.toe].inverted()
    J = A + Gf @ (g["joint"] - leg.rest_ankle)
    zf = min((A + Gf @ (p - leg.rest_ankle)).z for p in g["pts_f"]) if g["pts_f"] else 1e9
    zt = min((J + Gt @ (p - g["joint"])).z for p in g["pts_t"]) if g["pts_t"] else 1e9
    return min(zf, zt), zt


def analyze(arm, meshes=None, actions=None, reference=None, log=print):
    """Leg chains, boot sole geometry and the constant foot/toe offsets of an armature.

    Offsets: for every clip, the samples where a foot is still and at its lowest give that clip's
    foot and toe orientation when the source meant them flat. The rig's consensus comes from its
    reference clips, the largest group of clips that agree on both feet (Tripo's own retargets onto
    this rig share one offset; clips carried over from another rig by retarget.py scatter). Clips that
    agree with the consensus (within 4 degrees for the foot, 6 for the toes) use the rig value; clips
    that differ (e.g. retargeted from another rig) keep their own; a cycle's foot that is never still,
    and every foot of a clip with no still foot at all, is measured where its ankle is lowest and keeps
    that only where it clearly differs; clips with no usable samples use the rig value.
    The constant height error (how far a corrected flat foot sits from the floor) is measured the
    same way, per clip, and applied rig-wide when the clips agree within 2 mm; otherwise each clip
    keeps its own, and a clip without one takes the median of the reference clips'.
    reference: names of the clips that set the rig's offsets (the rig's own Tripo clips, for example), instead of
    the largest agreeing group; names without a still foot are skipped, and with none left the group is used.
    """
    meshes = meshes if meshes is not None else skinned_meshes(arm)
    rig = Rig()
    rig.arm_name = arm.name
    for s in SIDES:
        rig.legs[s] = Leg(arm, s)
    rig.hip = _hip_bone(arm, rig.legs)
    hp = arm.data.bones[rig.hip].parent
    rig.hip_parent = hp.name if hp else None
    rig.rest_hip = arm.data.bones[rig.hip].matrix_local.copy()
    rig.hip_rel = (hp.matrix_local.inverted() @ rig.rest_hip) if hp else rig.rest_hip.copy()
    verts, weights = _mesh_rest(arm, meshes)
    zs = [p.z for p in verts]
    rig.floor = min(zs)
    rig.height = max(zs) - rig.floor
    for s in SIDES:
        rig.geo[s] = _boot_geometry(rig, rig.legs[s], verts, weights, rig.floor, rig.height)
    rig.skin = {}
    for s in SIDES:
        rig.skin[s] = _skin_data(arm, rig, rig.legs[s], verts, weights)
    rig.skin_bones = sorted({b for sk in rig.skin.values() for b in sk["bones"]})
    rig.seat = _seat_region(rig, verts, weights, arm)
    acts = actions if actions is not None else armature_actions(arm)
    names = []
    for s in SIDES:
        names += [rig.legs[s].foot, rig.legs[s].toe]
    per_clip = {}
    samples_clip = {}
    fallback = {}
    for act in acts:
        times = key_times(act)
        if len(times) < 3:
            continue
        Ms = sample_pose(arm, act, times, names)
        res = {}
        low = {}
        smps = {s: _foot_offset_samples(rig, rig.legs[s], Ms) for s in SIDES}
        z_lo = {s: min(x[3] for x in smps[s]) for s in SIDES}
        for s in SIDES:
            smp = smps[s]
            if z_lo[s] > min(z_lo.values()) + rig.u(PARAMS["RESTING_OFF_FLOOR"]):
                continue  # this foot never comes down to the other's level in this clip: not on the floor
            mask = _planted_mask(smp, rig.height)
            sel = [x for x, m in zip(smp, mask) if m]
            if len(sel) >= 3:
                res[s] = (quat_average([x[0] for x in sel]), quat_average([x[1] for x in sel]), len(sel))
                samples_clip.setdefault(act.name, {})[s] = sel
            else:
                rel = [x for x in smp if x[3] <= z_lo[s] + 0.004 * rig.height]
                if len(rel) >= 2:
                    low[s] = rel
        # a foot that is never still: the samples where its ankle is lowest (mid-stance), kept aside, in a cycle
        # (a run) and in a clip with no still foot at all (a greeting that walks in place)
        if low and (detect_kind(act.name) == "cycle" or not res):
            fallback[act.name] = low
        per_clip[act.name] = res
    # the consensus is centred on a reference clip: the medoid of all clips, chosen among the reference group
    ref = {n for n in (reference or ()) if per_clip.get(n)}
    if reference and not ref and log:
        log(f"FEET WARNING: none of the named reference clips {sorted(reference)} has a still foot; using the "
            f"largest agreeing group instead")
    rig.reference_named = bool(ref)
    if not ref:
        ref = _reference_clips(per_clip)
    rig.reference = sorted(ref)
    for s in SIDES:
        have = [n for n, v in per_clip.items() if s in v]
        kf = [per_clip[n][s][0] for n in have]
        kt = [per_clip[n][s][1] for n in have]
        wn = [per_clip[n][s][2] for n in have]
        if kf:
            cand = [i for i, n in enumerate(have) if n in ref] or list(range(len(kf)))
            best = min(cand, key=lambda i: sum(angle_deg(kf[i].inverted() @ k) for k in kf))
            kf0 = kf[best]
            close = [i for i in range(len(kf)) if angle_deg(kf0.inverted() @ kf[i]) < 3.0]
            Kf = quat_average([kf[i] for i in close], [wn[i] for i in close])
            Kt = quat_average([kt[i] for i in close], [wn[i] for i in close])
        else:
            Kf, Kt = Quaternion(), Quaternion()
        rig.offsets[s] = (Kf, Kt)
    # clips whose foot is never still: their own offsets from the lowest samples, only where those clearly
    # differ from the rig's (else the rig value stays, as before)
    for name, d in fallback.items():
        for s, rel in d.items():
            kf_ = quat_average([x[0] for x in rel])
            kt_ = quat_average([x[1] for x in rel])
            Kf, Kt = rig.offsets[s]
            if angle_deg(Kf.inverted() @ kf_) > 4.0:  # the foot decides (the toes may bend mid-stance)
                per_clip.setdefault(name, {})[s] = (kf_, kt_, len(rel))
                samples_clip.setdefault(name, {})[s] = rel
    for name, res in per_clip.items():
        rig.clip_offsets[name] = {}
        for s in SIDES:
            Kf, Kt = rig.offsets[s]
            if s in res:
                df = angle_deg(Kf.inverted() @ res[s][0])
                dt = angle_deg(Kt.inverted() @ res[s][1])
                own = df > 4.0 or dt > 6.0
                rig.clip_offsets[name][s] = dict(foot=res[s][0] if own else Kf, toe=res[s][1] if own else Kt,
                                                 own=own, d_foot=df, d_toe=dt, n=res[s][2])
    # constant height error, per clip: lowest heel/ball point of the corrected planted foot
    for name, d in samples_clip.items():
        vals = []
        for s, sel in d.items():
            Kf, Kt = rig.clip_offsets[name][s]["foot"], rig.clip_offsets[name][s]["toe"]
            for (kf_, kt_, yaw, z, Rf_raw, A) in sel:
                Rf = (Rf_raw @ Kf.inverted()).normalized()
                # toe follows the foot flat when planted: use the foot's rest relation
                Rt = Rf @ rig.legs[s].restq[rig.legs[s].foot].inverted() @ rig.legs[s].restq[rig.legs[s].toe]
                heel, ball, tip, J = contact_points(rig, s, A, Rf, Rt)
                vals.append(min(heel.z, ball.z) - rig.floor)
        if vals:
            rig.clip_height[name] = -median(vals)
    if rig.clip_height:
        hv = sorted(rig.clip_height.values())
        hr = sorted(v for n, v in rig.clip_height.items() if n in ref) or hv  # the rig's own clips decide its value
        rig.height_offset = median(hr)
        rig.height_rigwide = (hv[-1] - hv[0]) < rig.u(0.002)
    else:
        rig.height_rigwide = True
    rig.per_clip_raw = per_clip
    if log:
        log(f"FEET rig {arm.name}: raw height {rig.height:.4f}, floor {rig.floor:+.5f}, hip bone {rig.hip}")
        for s in SIDES:
            g = rig.geo[s]
            leg = rig.legs[s]
            Kf, Kt = rig.offsets[s]
            p, r, _ = pitch_roll_yaw(leg.restq[leg.foot] @ Kf, leg.restq[leg.foot], g["fwd"])
            log(f"FEET {s}: thigh {leg.L1:.4f} calf {leg.L2:.4f}; boot {g['boot_count']} verts, "
                f"sole {g['sole_count']}, "
                f"length {g['length']:.4f}; heel {tuple(round(c, 4) for c in g['heel'])} "
                f"tip {tuple(round(c, 4) for c in g['tip'])} ball joint {tuple(round(c, 4) for c in g['joint'])}; "
                f"hinge {tuple(round(c, 2) for c in leg.hinge_local)}")
            log(f"FEET {s}: rig foot offset {angle_deg(Kf):.1f} deg (pitch {p:+.1f} roll {r:+.1f}), "
                f"toe offset {angle_deg(Kt):.1f} deg")
        log(f"FEET reference clips (they set the rig's offsets{', as named' if rig.reference_named else ''}): "
            f"{', '.join(rig.reference) or 'none'}")
        for name, d in rig.clip_offsets.items():
            parts = []
            for s, v in d.items():
                parts.append(f"{s} d_foot {v['d_foot']:.1f} d_toe {v['d_toe']:.1f} n {v['n']}"
                             f"{' OWN' if v['own'] else ''}")
            hh = rig.clip_height.get(name)
            log(f"FEET offsets {name}: " + ("; ".join(parts) if parts else "no planted samples (rig value)")
                + (f"; height error {1000 * hh:+.1f} mm raw" if hh is not None else ""))
        log(f"FEET height offset {1000 * rig.height_offset:+.1f} mm raw "
            f"({'rig-wide' if rig.height_rigwide else 'clips disagree; per clip'})")
    return rig


def _reference_clips(per_clip, tol=3.0):
    """The largest group of clips whose planted feet agree: every clip whose foot offsets lie within tol degrees of
    one clip's on each side both have (a clip with one planted side agrees on the other). Ties go to the group with
    more samples. Tripo's own retargets onto one rig share one constant offset, so they form this group; clips
    carried over from another rig (retarget.py) scatter around it."""
    names = [n for n, v in per_clip.items() if v]

    def agree(a, b):
        return all(angle_deg(per_clip[a][s][0].inverted() @ per_clip[b][s][0]) < tol
                   for s in SIDES if s in per_clip[a] and s in per_clip[b])

    best = None
    for a in names:
        grp = [b for b in names if agree(a, b)]
        key = (len(grp), sum(per_clip[b][s][2] for b in grp for s in per_clip[b]))
        if best is None or key > best[0]:
            best = (key, grp)
    return set(best[1]) if best else set()


def _measure_late_clip(rig, arm, act, log=None):
    """Offsets and height error of an action analyze() did not see (made after it, such as a chalk gesture
    built from an idle that is already fixed): its own planted samples decide, as in analyze(), and its own
    height error is used; with no planted samples it takes the rig's values."""
    names = []
    for s in SIDES:
        names += [rig.legs[s].foot, rig.legs[s].toe]
    rig.clip_offsets[act.name] = {}
    rig.late_clips = getattr(rig, "late_clips", set())
    rig.late_clips.add(act.name)
    times = key_times(act)
    if len(times) < 3:
        return
    Ms = sample_pose(arm, act, times, names)
    smps = {s: _foot_offset_samples(rig, rig.legs[s], Ms) for s in SIDES}
    z_lo = {s: min(x[3] for x in smps[s]) for s in SIDES}
    vals = []
    for s in SIDES:
        if z_lo[s] > min(z_lo.values()) + rig.u(PARAMS["RESTING_OFF_FLOOR"]):
            continue
        mask = _planted_mask(smps[s], rig.height)
        sel = [x for x, m in zip(smps[s], mask) if m]
        if len(sel) < 3:
            continue
        kf_ = quat_average([x[0] for x in sel])
        kt_ = quat_average([x[1] for x in sel])
        Kf, Kt = rig.offsets[s]
        df, dt = angle_deg(Kf.inverted() @ kf_), angle_deg(Kt.inverted() @ kt_)
        own = df > 4.0 or dt > 6.0
        Kf, Kt = (kf_, kt_) if own else (Kf, Kt)
        rig.clip_offsets[act.name][s] = dict(foot=Kf, toe=Kt, own=own, d_foot=df, d_toe=dt, n=len(sel))
        for (_, _, _, _, Rf_raw, A) in sel:
            Rf = (Rf_raw @ Kf.inverted()).normalized()
            Rt = Rf @ rig.legs[s].restq[rig.legs[s].foot].inverted() @ rig.legs[s].restq[rig.legs[s].toe]
            heel, ball, tip, J = contact_points(rig, s, A, Rf, Rt)
            vals.append(min(heel.z, ball.z) - rig.floor)
    if vals:
        rig.clip_height[act.name] = -median(vals)
    if log:
        parts = [f"{s} d_foot {v['d_foot']:.1f} d_toe {v['d_toe']:.1f} n {v['n']}{' OWN' if v['own'] else ''}"
                 for s, v in rig.clip_offsets[act.name].items()]
        hh = rig.clip_height.get(act.name)
        log(f"FEET offsets {act.name} (measured on its own, after the rig analysis): "
            + ("; ".join(parts) if parts else "no planted samples (rig value)")
            + (f"; height error {1000 * hh:+.1f} mm raw" if hh is not None else ""))


# ----------------------------------------------------------------------------------------------------
# kinds
# ----------------------------------------------------------------------------------------------------

def gait_of(name):
    low = name.lower()
    if "push" in low:
        return "push"
    if re.search(r"run|jog|sprint|dash", low):
        return "run"
    return "walk"


def detect_kind(name, clip=None):
    """Kind of an action from its name; from its motion when the name says nothing."""
    low = name.lower()
    for kind, pat in KIND_PATTERNS:
        if re.search(pat, low):
            return kind
    if clip is None:
        return "other"
    # motion: how high the feet go, whether both leave the floor together, whether they alternate
    lows = {s: clip.side[s]["low"] for s in SIDES}
    hip_z = [M.translation.z for M in clip.hip_m]
    rest_hip = clip.rig.rest_hip.translation.z
    top = max(max(v) for v in lows.values())
    if top > 0.25 * clip.rig.height:
        return "climb"
    if min(hip_z) < 0.55 * rest_hip:
        return "fall"
    tol = clip.rig.u(0.01)
    both_off = sum(1 for i in range(clip.n) if lows["L"][i] > tol and lows["R"][i] > tol)
    if both_off > 0.12 * clip.n:
        return "jump"
    yaws = clip.side["L"]["yaw"]
    if max(yaws) - min(yaws) > math.radians(60):
        return "turn"
    lifts = sum(1 for s in SIDES for i in range(clip.n) if lows[s][i] > tol)
    if lifts < 0.05 * clip.n:
        return "standing"
    vx = []
    for s in SIDES:
        b = clip.side[s]["ball"]
        for i in range(1, clip.n):
            if lows[s][i] < tol:
                vx.append(b[i].x - b[i - 1].x)
    if vx and median(vx) < -clip.rig.u(0.004) * clip.dt:
        return "cycle"
    return "other"


def _inplace_walk(clip, k_final):
    """How much a clip's feet, while on the floor in the source, keep moving backward like an in-place walk:
    (median backward speed m/s at final size, share of floor frames faster than INPLACE_SPEED_FINAL), or None
    when its feet are on the floor too little to tell. (Rafi's rig-v1.0 greet_01 is a walk with a wave.)"""
    tol = PARAMS["CONTACT_FINAL"] / k_final
    fps = _fps()
    sp = []
    for s in SIDES:
        d = clip.side[s]
        for i in range(1, clip.n):
            if d["low"][i] < tol and d["low"][i - 1] < tol:
                dt = clip.times[i] - clip.times[i - 1]
                sp.append(-(d["ball"][i].x - d["ball"][i - 1].x) / max(dt, 1e-9) * fps * k_final)
    if len(sp) < 10:
        return None
    return median(sp), sum(1 for v in sp if v > PARAMS["INPLACE_SPEED_FINAL"]) / len(sp)


# ----------------------------------------------------------------------------------------------------
# one clip: the offset-corrected original
# ----------------------------------------------------------------------------------------------------

class _Clip:
    def __init__(self, rig, arm, action, log=None):
        self.rig = rig
        self.name = action.name
        self.times = key_times(action)
        self.n = len(self.times)
        t = self.times
        self.t0, self.t1 = t[0], t[-1]
        self.dt = (t[-1] - t[0]) / (len(t) - 1) if len(t) > 1 else 1.0
        if any(abs(t[i] - (t[0] + i * self.dt)) > 1e-3 for i in range(len(t))):
            raise ValueError(f"{action.name}: keys are not evenly spaced")
        names = [rig.hip, rig.legs["L"].pelvis]
        if rig.hip_parent:
            names.append(rig.hip_parent)
        for s in SIDES:
            names += rig.legs[s].bones
        names += [b for b in getattr(rig, "skin_bones", []) if b not in names]
        self.names = names
        self.M = sample_pose(arm, action, t, names)
        self.hip_m = [M[rig.hip] for M in self.M]
        co = rig.clip_offsets.get(action.name, {})
        self.side = {}
        h0 = rig.height_offset if rig.height_rigwide else rig.clip_height.get(action.name, rig.height_offset)
        if action.name in getattr(rig, "late_clips", ()):
            h0 = rig.clip_height.get(action.name, h0)
        self.h0 = h0
        for s in SIDES:
            leg = rig.legs[s]
            o = co.get(s)
            Kf, Kt = (o["foot"], o["toe"]) if o else rig.offsets[s]
            Kfi, Kti = Kf.inverted(), Kt.inverted()
            d = dict(A=[], Rf=[], Rt=[], heel=[], ball=[], tip=[], J=[], low=[], pitch=[], roll=[], yaw=[], bend=[])
            Rf0 = leg.restq[leg.foot]
            Rt0 = leg.restq[leg.toe]
            fwd = rig.geo[s]["fwd"]
            for M in self.M:
                A = M[leg.foot].translation.copy()
                A.z += h0
                Rf = (M[leg.foot].to_quaternion() @ Kfi).normalized()
                Rt = (M[leg.toe].to_quaternion() @ Kti).normalized()
                heel, ball, tip, J = contact_points(rig, s, A, Rf, Rt)
                p, r, y = pitch_roll_yaw(Rf, Rf0, fwd)
                tp, _, _ = pitch_roll_yaw(Rt, Rt0, fwd)
                d["A"].append(A)
                d["Rf"].append(Rf)
                d["Rt"].append(Rt)
                d["heel"].append(heel)
                d["ball"].append(ball)
                d["tip"].append(tip)
                d["J"].append(J)
                lo = min(heel.z, ball.z, tip.z) - rig.floor
                d["low"].append(lo)
                d["pitch"].append(math.radians(p))
                d["roll"].append(math.radians(r))
                d["yaw"].append(twist_angle(Rf @ Rf0.inverted(), UP))
                d["bend"].append(math.radians(tp - p))
            self.side[s] = d
        # closed loop? (first and last samples alike)
        dp, da = self._seam_err()
        self.closed = dp < rig.u(0.002) and da < math.radians(1.0)

    def _seam_err(self):
        rig = self.rig
        dp = (self.hip_m[-1].translation - self.hip_m[0].translation).length
        da = angle_deg(self.hip_m[-1].to_quaternion().inverted() @ self.hip_m[0].to_quaternion())
        for s in SIDES:
            d = self.side[s]
            dp = max(dp, (d["A"][-1] - d["A"][0]).length)
            da = max(da, angle_deg(d["Rf"][-1].inverted() @ d["Rf"][0]))
        return dp, math.radians(da)


# ----------------------------------------------------------------------------------------------------
# the rolling contact
# ----------------------------------------------------------------------------------------------------

def _anchor(rig, s, c_xy, psi):
    """Floor frame that carries the rest foot (sole on the floor) so its ball point lands at c_xy, turned psi."""
    b0 = rig.geo[s]["ball"]
    c = Vector((c_xy.x, c_xy.y, b0.z))
    return Matrix.Translation(c) @ Matrix.Rotation(psi, 4, "Z") @ Matrix.Translation(-b0)


def _rest_heading_deg(rig, s):
    """The boot's heading at rest (the long axis of its sole, as foot_check reads it), degrees from +X toward +Y."""
    h = rig.geo[s]["heading"]
    return math.degrees(math.atan2(h.y, h.x))


def _boot_yaw_deg(rig, s, Rf):
    """Which way a boot with foot rotation Rf points over the floor (degrees from +X toward +Y, as yaw_deg): the
    turn of its side axis about +Z from rest, added to the rest heading, so a boot pointing its toes far down
    (a swing) still reads its real heading; from the long axis instead when the side axis is the steeper one (a
    boot rolled onto its side)."""
    leg = rig.legs[s]
    G = Rf @ leg.restq[leg.foot].inverted()
    lat0, h0 = rig.geo[s]["lat"], rig.geo[s]["heading"]
    lat, h = G @ lat0, G @ h0
    if abs(lat.z) <= abs(h.z) and Vector((lat.x, lat.y)).length > 1e-6:
        d = math.atan2(lat.y, lat.x) - math.atan2(lat0.y, lat0.x)
        return math.degrees(wrap_pi(math.radians(_rest_heading_deg(rig, s)) + d))
    return math.degrees(math.atan2(h.y, h.x))


def _body_yaw_deg(arm, root, M):
    """1.7 (review-6 integ-r6-1): which way the body points over the floor, from the skeleton root's pose matrix M
    (armature space): the turn about +Z of its side axis from the root's rest (0 at rest; degrees, + toward the
    character's left, as yaw_deg), read from its long axis instead when the side axis is the steeper one."""
    G = (M.to_quaternion() @ arm.data.bones[root].matrix_local.to_quaternion().inverted()).normalized()
    lat, fwd = G @ Vector((0.0, 1.0, 0.0)), G @ Vector((1.0, 0.0, 0.0))
    if abs(lat.z) <= abs(fwd.z) and Vector((lat.x, lat.y)).length > 1e-6:
        return math.degrees(math.atan2(-lat.x, lat.y))
    return math.degrees(math.atan2(fwd.y, fwd.x))


def _body_yaws(arm, rig, action, rec):
    """The skeleton root's heading (_body_yaw_deg) at the record's first and last exported frame, on `action` as
    it is now: {"body_yaw_start_deg": .., "body_yaw_end_deg": ..}, or {} when the record has no export range."""
    ef = rec.get("export_frames")
    if not ef:
        return {}
    root = _carriers(arm, rig.legs)[-1]
    e0, e1 = ef
    P = _pose_frames(arm, action, sorted({float(e0), float(e1)}), [root])
    return {key: round(_body_yaw_deg(arm, root, P[float(f)][root]), 2)
            for key, f in (("body_yaw_start_deg", e0), ("body_yaw_end_deg", e1))}


def _sole_edges(rig, s):
    """The sole's two side edges, as offsets along the boot's side axis from its ball point (rest, raw)."""
    g = rig.geo[s]
    if "edge_lat" not in g:
        lat, b = g["lat"], g["ball"]
        es = [(v - b).dot(lat) for v in g["outline"]] or [0.0]
        g["edge_lat"] = (min(es), max(es))
    return g["edge_lat"]


def stance_matrices(rig, s, W, p, q, roll=0.0):
    """Foot and toe armature-space matrices of a rolling contact.
    W: floor frame (see _anchor); p: foot pitch (radians; + toe up about the heel pivot, - heel up about
    the ball joint with the toes flat); q: toe pitch (radians, <= 0: the toe pivots on its tip); roll (radians,
    + the boot's left side up): the boot tipped onto one side edge of its sole, about that edge (a sliding boot
    riding up on its edge)."""
    leg, g = rig.legs[s], rig.geo[s]
    lat = g["lat"]
    if p >= 0.0:
        Pf = Pt = rot_about(g["heel"], Quaternion(lat, -p))
    elif q >= 0.0:
        Pt = Matrix.Identity(4)
        Pf = rot_about(g["joint"], Quaternion(lat, -p))
    else:
        Pt = rot_about(g["tip"], Quaternion(lat, -q))
        Pf = Pt @ rot_about(g["joint"], Quaternion(lat, -(p - q)))
    if abs(roll) > 1e-7:
        lo, hi = _sole_edges(rig, s)
        edge = g["ball"] + lat * (lo if roll > 0.0 else hi)
        R = rot_about(edge, Quaternion(g["fwd"], roll))
        Pf, Pt = R @ Pf, R @ Pt
    return W @ Pf @ leg.rest[leg.foot], W @ Pt @ leg.rest[leg.toe]


class _Plant:
    """One contact of one foot: a floor anchor (moving at vel, or pivoting) and a (p, q) roll profile."""

    def __init__(self, rig, s, t_a, t_b, c_xy, psi, vel=None, t_ref=None, pfun=None, qfun=None, psifun=None,
                 events=None, kind="flat"):
        self.rig, self.s = rig, s
        self.t_a, self.t_b = t_a, t_b
        self.c_xy, self.psi = c_xy.copy(), psi
        self.vel = vel.copy() if vel is not None else Vector((0.0, 0.0))
        self.t_ref = t_ref if t_ref is not None else 0.5 * (t_a + t_b)
        self.pfun = pfun or (lambda t: 0.0)
        self.qfun = qfun or (lambda t: 0.0)
        self.psifun = psifun
        self.events = events or {}
        self.kind = kind
        self.off = None  # optional f(t) -> Vector: small translation that keeps the skinned boot planted
        self.rot = None  # optional f(t) -> rotation vector: small turn (about the sole's middle) that levels it
        self.kyaw = None  # optional f(t) -> radians: the skinned sole's heading against the bone's (knee rule)
        self.land_soft_s = 0.0  # gaits: seconds over which a swing comes down onto this plant (0: LAND_ACC rule)
        self.freeze_land = False  # the swing lands as if the roll profile held its strike value
        self.disp = None  # optional f(t) -> 2D Vector: the anchor's own path on top of vel (a climb's run-up travel,
        #                   a fall's slide)
        self.z = 0.0  # height above the floor of the surface it stands on (a ledge), raw
        self.sliding = False  # it follows the source's slide (a fall): engines must not lock it
        self.on_ball = False  # its heel never comes down (it stands on the ball): no heel_m in the record
        self.roll = None  # optional f(t) -> radians: the boot tipped onto a side edge (a sliding boot under a shin
        #                   that leans sideways: ANKLE_ROLL_MAX)
        self.dcap = None  # optional f(t) -> radians taken off the roll pitch so the ankle bends no further than
        #                   ANKLE_DORSI_MAX_PLANTED (> 0: less toe up at a heel strike, never past flat, or the
        #                   heel lifted further at a heel-off) or ANKLE_PLANTAR_MAX (< 0: the heel lifted less,
        #                   never past flat): a sole flat on the floor is never tipped onto its heel or its ball

    def shift(self, t):
        """How far the anchor has moved since t_ref (2D, raw)."""
        d = self.vel * (t - self.t_ref)
        if self.disp is not None:
            d = d + (self.disp(t) - self.disp(self.t_ref))
        return d

    def W(self, t):
        c = self.c_xy + self.shift(t)
        psi = self.psifun(t) if self.psifun else self.psi
        W = _anchor(self.rig, self.s, c, psi)
        if self.z:
            W = Matrix.Translation((0.0, 0.0, self.z)) @ W
        if self.off is not None:
            W = Matrix.Translation(self.off(t)) @ W
        return W

    def pose_land(self, t):
        """What a swing lands into: the pose with the roll profile held at its strike value (the heel rocker
        starts at the contact), when freeze_land is set; else the pose."""
        return self.pose(t, self.t_a if self.freeze_land else None)

    def pose(self, t, t_roll=None):
        tr = t if t_roll is None else t_roll
        p = self.pfun(tr)
        if self.dcap is not None:
            d = self.dcap(t)
            pn = p - d
            if d < 0.0:
                pn = min(pn, max(p, 0.0))
            elif p >= 0.0:
                pn = max(pn, 0.0)
            p = pn
        F, T = stance_matrices(self.rig, self.s, self.W(t), p, self.qfun(tr),
                               self.roll(t) if self.roll is not None else 0.0)
        A, Rf, Rt = F.translation.copy(), F.to_quaternion().normalized(), T.to_quaternion().normalized()
        if self.rot is not None:
            r = self.rot(t)
            if r.length > 1e-9:
                q = quat_exp(r)
                heel, ball, _, _ = contact_points(self.rig, self.s, A, Rf, Rt)
                piv = (heel + ball) * 0.5
                A = piv + q @ (A - piv)
                Rf = (q @ Rf).normalized()
                Rt = (q @ Rt).normalized()
        return A, Rf, Rt


def _rel_log(Ra, Rb):
    d = Ra @ Rb.inverted()
    if d.w < 0:
        d = -d
    return quat_log(d)


def _fps():
    r = bpy.context.scene.render
    return r.fps / (r.fps_base or 1.0)


def _h_out(x):
    """0 at x=0 and x=1, slope 1 at 0, slope 0 at 1."""
    return x * (1.0 - x) ** 2


def _h_in(x):
    """0 at x=0 and x=1, slope 0 at 0, slope 1 at 1."""
    return x * x * (x - 1.0)


class _Swing:
    """The original motion between two plants, bent onto them.

    The difference to each plant's pose (ankle position, foot and toe rotation) is blended across the swing
    with a smoothstep (no speed of its own at either end); each plant's speed is then matched within a short
    window next to it (SWING_*_WIN_S), so the foot leaves and meets the floor moving with it without the
    swing as a whole overshooting (a whole-swing cubic carries a large end-speed difference through the
    entire swing: it threw the foot 7 cm past its strike point and straightened the knee).
    Next to each plant the foot moves with the floor while it is near it: the swing starts with a departure
    (DEPART_S: the lift-off pose carried on with the floor while it rises DEPART_H) and ends with an approach
    (APPROACH_S: the landing pose over its spot, moving with the floor, lowered from APPROACH_H), so the boot
    never touches or skims the floor while it still moves against it; the swing's own speed changes happen
    between them, higher up. Either end may be open (None): the difference then fades to zero over `fade`
    frames."""

    def __init__(self, s, t_a, t_b, plant_a, plant_b, orig, lift=0.0, fade=None, src=None, hold=None):
        self.args = (s, t_a, t_b, plant_a, plant_b, orig, lift, fade, src)
        self.s, self.t_a, self.t_b = s, t_a, t_b
        # hold (frames after the lift-off, frames before the landing): 1.5, a jump's: the ankle's offset from the
        # source is held there (no speed matching to the plant), so the boot leaves and lands moving as the source's
        # does; the offset changes between them, with no speed of its own at either end
        self.hold = hold
        self.kw = {"hold": hold} if hold is not None else {}
        # 1.7 (JUMP_LAND_SOURCE): a jump's landing hold comes down as the corrected source's boot does
        self.jump_land = bool(hold is not None and plant_b is not None and getattr(plant_b, "kind", None) == "jump"
                              and PARAMS.get("JUMP_LAND_SOURCE"))
        # src: the source's own lift-off and next strike. The swing's height then follows the source's swing
        # retimed onto its own [t_a, t_b] (a stance that ends later than the source's would otherwise start its
        # swing from a source foot already high in the air, and carry that difference down through the swing);
        # its ground track and turn stay on the clip's clock (_oA)
        self.src = src if src is not None and src[1] - src[0] > 1e-6 and t_b - t_a > 1e-6 else None
        self.pa, self.pb = plant_a, plant_b
        self.orig = orig
        self.lift = lift
        self.fade = fade
        T_all = max(t_b - t_a, 1e-6)
        fps = _fps()
        rig = None
        for pl in (plant_a, plant_b):
            if pl is not None:
                rig = (pl.plant if isinstance(pl, _Shifted) else pl).rig
        k = (getattr(rig, "k_final", None) or 1.0) if rig is not None else 1.0
        self.pre = self.h0 = self.post = self.h1 = 0.0
        app_s = PARAMS["APPROACH_S"]
        if plant_b is not None and getattr(plant_b, "land_soft_s", 0.0) > 0.0 and PARAMS.get("APPROACH_GAIT_S"):
            app_s = PARAMS["APPROACH_GAIT_S"]
        if plant_b is not None and app_s > 0:
            nominal = app_s * fps
            self.pre = min(nominal, 0.22 * T_all)
            self.h0 = PARAMS["APPROACH_H_FINAL"] / k * min(1.0, self.pre / nominal)
        if plant_a is not None and PARAMS["DEPART_S"] > 0:
            nominal = PARAMS["DEPART_S"] * fps
            self.post = min(nominal, 0.22 * T_all)
            self.h1 = PARAMS["DEPART_H_FINAL"] / k * min(1.0, self.post / nominal)
        self.ta_ = t_a + self.post  # where the departure hands over to the swing proper
        self.tb_ = t_b - self.pre   # where the swing proper hands over to the approach
        T = max(self.tb_ - self.ta_, 1e-6)
        self.T = T
        self.win = {"xy": min(0.45 * T, PARAMS["SWING_XY_WIN_S"] * fps),
                    "z": min(0.45 * T, PARAMS["SWING_Z_WIN_S"] * fps),
                    "rot": min(0.45 * T, PARAMS["SWING_ROT_WIN_S"] * fps)}
        # the foot's and toes' turn away from the source fades out within this of each plant (the whole swing
        # when it is shorter), so mid-swing they turn exactly as the corrected source does
        self.rot_fade = min(T, PARAMS["SWING_ROT_FADE_S"] * fps) if PARAMS["SWING_ROT_FADE_S"] > 0 else T
        h = 0.2
        ha = min(h, 0.5 * self.post) if self.post > 0 else h
        hb = min(h, 0.5 * self.pre) if self.pre > 0 else h
        self.d = {}
        for key in ("A", "Rf", "Rt"):
            ends = []
            if plant_a is None:
                ends.append(None)
            else:
                v0 = self._delta(key, self._pose_a, self.ta_)
                v1 = self._delta(key, self._pose_a, self.ta_ - ha)
                ends.append((v0, (v1 - v0) / (-ha)))
            if plant_b is None:
                ends.append(None)
            else:
                v0 = self._delta(key, self._pose_b, self.tb_)
                v1 = self._delta(key, self._pose_b_land, self.tb_ + hb)
                ends.append((v0, (v1 - v0) / hb))
            self.d[key] = ends

    def _pose_a(self, t):
        """The last plant's pose carried on with the floor, raised during the departure."""
        A, Rf, Rt = self.pa.pose(t)
        if self.post > 0 and t > self.t_a:
            x = (t - self.t_a) / self.post
            A = A + Vector((0.0, 0.0, self.h1 * x * x))
        return A, Rf, Rt

    def _pose_b_land(self, t):
        """The next plant's landing pose (roll held at the strike: the speed the swing must arrive with)."""
        A, Rf, Rt = self.pb.pose_land(t)
        if self.pre > 0 and t < self.t_b:
            x = (self.t_b - t) / self.pre
            A = A + Vector((0.0, 0.0, self.h0 * x * x))
        return A, Rf, Rt

    def _pose_b(self, t):
        """The next plant's pose, lifted during the approach."""
        A, Rf, Rt = self.pb.pose(t)
        if self.pre > 0 and t < self.t_b:
            x = (self.t_b - t) / self.pre
            A = A + Vector((0.0, 0.0, self.h0 * x * x))
        return A, Rf, Rt

    def _ot(self, t):
        """The source's time for swing time t (the same time without src)."""
        if self.src is None:
            return t
        return self.src[0] + (t - self.t_a) * (self.src[1] - self.src[0]) / (self.t_b - self.t_a)

    def _oA(self, t):
        """The source's ankle for swing time t: its height on the retimed clock (the lift follows the source's own
        swing from its lift-off), its ground position on the clip's clock (the leg keeps the source's sweep under
        the hips: retimed, a stance that ends later than the source's held the boot back and the thigh swung
        far behind)."""
        o = self.orig[self.s]["A"]
        if self.src is None:
            return o.at(t)
        a, b = o.at(t), o.at(self._ot(t))
        return Vector((a[0], a[1], b[2]))

    def _delta(self, key, posefn, t):
        A, Rf, Rt = posefn(t)
        if key == "A":
            return A - self._oA(t)
        if key == "Rf":
            return _rel_log(Rf, self.orig[self.s]["Rf"].at(t))
        return _rel_log(Rt, self.orig[self.s]["Rt"].at(t))

    def contains(self, t):
        return self.t_a - 1e-6 <= t <= self.t_b + 1e-6

    def land_hold(self):
        """1.7: the length (frames) of a jump's landing hold as _raw holds it (0: none)."""
        if not getattr(self, "jump_land", False) or self.hold is None:
            return 0.0
        return min(self.hold[1], 0.4 * self.T)

    def in_land_hold(self, t):
        hb = self.land_hold()
        return hb > 0.0 and t > self.tb_ - hb - 1e-6

    def in_approach(self, t):
        return self.pre > 0 and t >= self.tb_ - 1e-9

    def in_departure(self, t):
        return self.post > 0 and t <= self.ta_ + 1e-9

    def eval(self, t):
        if self.in_departure(t):
            return self._pose_a(t)
        if self.in_approach(t):
            return self._pose_b(t)
        return self._raw(t)

    def _blend(self, a, b, t, win, fade=None, cap=None):
        """Delta at time t from the end (value, slope) pairs a and b (either may be None). Between two plants the
        values blend with a smoothstep over the whole swing, or, with fade (frames), each end's value fades out
        within fade of its plant; each end's slope is matched within win of it, its bump held under cap."""
        T = self.T
        ta, tb = self.ta_, self.tb_
        zero = a[0] * 0.0 if a is not None else b[0] * 0.0
        if a is not None and b is not None:
            if fade is None or fade >= T - 1e-9:
                u = _clamp((t - ta) / T, 0.0, 1.0)
                sm = u * u * (3.0 - 2.0 * u)
                out = Vector(a[0] * (1.0 - sm) + b[0] * sm)
            else:
                out = Vector(a[0] * (1.0 - smoothstep((t - ta) / fade)) + b[0] * smoothstep((t - (tb - fade)) / fade))
            for c in range(len(out)):
                w = win[c] if isinstance(win, (list, tuple)) else win
                if w <= 1e-9:
                    continue
                sa, sb = a[1][c], b[1][c]
                if cap is not None:  # the slope term's bump peaks at 4/27 * w * slope
                    lim = cap / (w * 4.0 / 27.0)
                    sa, sb = _clamp(sa, -lim, lim), _clamp(sb, -lim, lim)
                x = (t - ta) / w
                if 0.0 <= x < 1.0:
                    out[c] += sa * w * _h_out(x)
                x = (t - (tb - w)) / w
                if 0.0 < x <= 1.0:
                    out[c] += sb * w * _h_in(x)
            return out
        if a is not None:
            F = self.fade or T
            u = (t - ta) / F
            return hermite(a[0], a[1], zero, zero, _clamp(u, 0, 1), F) if u < 1 else zero
        if b is not None:
            F = min(self.fade or T, T)
            u = 1.0 - (tb - t) / F
            return hermite(zero, zero, b[0], b[1], _clamp(u, 0, 1), F) if u > 0 else zero
        return zero

    def _held(self, a, b, t):
        """The ankle's offset with the ends held (hold): each end's value over its hold, a smoothstep between them
        (an open end: the offset fades out over `fade` after the hold)."""
        ha, hb = self.hold
        ta, tb = self.ta_, self.tb_
        if a is not None and b is not None:
            ha = min(ha, 0.4 * self.T)
            hb = min(hb, 0.4 * self.T)
            u = (t - (ta + ha)) / max(self.T - ha - hb, 1e-6)
            return Vector(a[0] + (b[0] - a[0]) * smoothstep(u))
        if a is not None:
            F = self.fade or self.T
            ha = min(ha, 0.5 * self.T)
            return Vector(a[0] * (1.0 - smoothstep((t - ta - ha) / max(F, 1e-6))))
        F = min(self.fade or self.T, self.T)
        hb = min(hb, 0.5 * self.T)
        return Vector(b[0] * smoothstep((t - (tb - hb - F)) / max(F, 1e-6)))

    def _raw(self, t):
        o = self.orig[self.s]
        A0, Rf0, Rt0 = self._oA(t), o["Rf"].at(t), o["Rt"].at(t)
        T = self.T
        a, b = self.d["A"]
        if a is None and b is None:
            dA = Vector((0.0, 0.0, 0.0))
        elif self.hold is not None:
            dA = self._held(a, b, t)
        else:
            dA = self._blend(a, b, t, (self.win["xy"], self.win["xy"], self.win["z"]))
        if self.lift > 0 and a is not None and b is not None:
            u = _clamp((t - self.ta_) / T, 0, 1)
            dA = dA + Vector((0, 0, self.lift * math.sin(math.pi * u) ** 2))
        out = [A0 + dA]
        for key, base in (("Rf", Rf0), ("Rt", Rt0)):
            a, b = self.d[key]
            if a is None and b is None:
                out.append(base)
                continue
            if self.hold is not None:
                # 1.5: a jump's boot turns as the source's does over the hold (its turn away from the source
                # held, no speed matching), so it pivots on its toe tip as the source's does at the takeoff; the
                # turn away then fades within rot_fade
                ha, hb = self.hold
                F = max(self.rot_fade, 1e-6)
                dv = Vector((0.0, 0.0, 0.0))
                if a is not None:
                    dv = dv + Vector(a[0]) * (1.0 - smoothstep((t - self.ta_ - min(ha, 0.4 * T)) / F))
                if b is not None:
                    w_b = smoothstep((t - (self.tb_ - min(hb, 0.4 * T) - F)) / F)
                    if self.jump_land:
                        # 1.7: over the landing hold the foot and toe keep the corrected source's own pitch and
                        # roll; the turn onto the landing plant comes in on the touchdown frame only (its heading
                        # part as before, over rot_fade)
                        bz = Vector((0.0, 0.0, b[0][2]))
                        dv = dv + bz * w_b + (Vector(b[0]) - bz) * smoothstep(t - (self.tb_ - 1.0))
                    else:
                        dv = dv + Vector(b[0]) * w_b
            else:
                dv = self._blend(a, b, t, self.win["rot"], fade=self.rot_fade,
                                 cap=math.radians(PARAMS["SWING_ROT_SLOPE_CAP"]))
            out.append((quat_exp(dv) @ base).normalized())
        return out[0], out[1], out[2]


class _WorldSwing(_Swing):
    """TURN_ROOT (1.5, review-4 ground-26, gait-r4-2, ground-28): a turn's swing timed in the world (the clip plus
    its root motion). Its plants stand still in the world while the clip glides under them, so a swing bent onto
    them in the clip alone left and met them at the root motion's speed (the L came down at 61-67 mm a frame).
    The path is the base swing's (_Swing: the source bent onto the plants) carried into the world by the travel;
    the boot's progress along it is retimed so its ball point and heel move at most TURN_DEPART_FINAL's speeds
    over the first frames after it leaves and TURN_LAND_TAPER_FINAL's over the last before it lands, and in
    between at the base swing's own speed times one factor (the time lost at the ends is made up in the middle,
    where the boot is high). The boot's pitch and roll move with its retimed path; its heading (TURN_SWING_ROT_CLOCK
    'yaw') and its height stay on the clip's clock (the source's turn, and its lift and descent onto its touch,
    held to the clearance profiles by _swing_limits), and the retime reads the path's speeds with that heading
    (solved again until the clock settles). Extra arguments: trk (the travel, a _Track of 2D Vectors) and rig."""

    def __init__(self, s, t_a, t_b, plant_a, plant_b, orig, lift=0.0, fade=None, src=None, trk=None, rig=None,
                 hold=None):
        _Swing.__init__(self, s, t_a, t_b, plant_a, plant_b, orig, lift, fade, src, hold=hold)
        self.args = (s, t_a, t_b, plant_a, plant_b, orig, lift, fade, src, trk, rig)
        self.trk, self.wrig = trk, rig
        self.tm = None  # the retimed clock on a grid: (step, [tau]) from t_a; None: the clip's own
        self.retime = {}
        if trk is not None and rig is not None and t_b - t_a > 1.0 + 1e-6 and (plant_a is not None
                                                                              or plant_b is not None):
            self._retime()

    def _yaw_clock(self, tc):
        """1.6 (review-5 ground-r5-4): the clip time whose heading the boot has at clip time tc: run ahead of tc by
        up to TURN_YAW_EARLY_S (eased in from the lift), so the boot reaches its landing heading that long before it
        touches down and the touchdown frame doesn't turn."""
        e = (PARAMS.get("TURN_YAW_EARLY_S") or 0.0) * _fps()
        T = self.t_b - self.t_a
        W = 3.0 * e  # the clock gains its lead over the last frames only (spread over the whole swing, it turned the
        #             R faster mid-swing and its knee with it)
        if self.pb is None or e <= 0.0 or T < W + 1.0:
            return tc
        return min(self.t_b, tc + e * smoothstep((tc - (self.t_b - W)) / (W - e)))

    def _hyb(self, tau, tc):
        """The base swing's boot at time tau, turned to the heading it has at clip time tc when
        TURN_SWING_ROT_CLOCK is 'yaw' (its whole rotation from tc when 'clip'). 1.6: the heading's clip time runs
        ahead near the landing (_yaw_clock)."""
        A, Rf, Rt = _Swing.eval(self, tau)
        tc = self._yaw_clock(tc)
        mode = PARAMS.get("TURN_SWING_ROT_CLOCK")
        if abs(tau - tc) > 1e-9 and mode in ("yaw", "clip"):
            _, Rf0, Rt0 = _Swing.eval(self, tc)
            if mode == "clip":
                return A, Rf0, Rt0
            # the twist about the vertical of the turn from one to the other (a heading read from each boot's
            # axes jumped where a boot pitched 31 deg and rolled 30 deg changed the axis it was read from)
            D = (Rf0 @ Rf.inverted()).normalized()
            if D.w < 0.0:
                D = -D
            q = Quaternion(UP, wrap_pi(2.0 * math.atan2(D.z, D.w)))
            Rf, Rt = (q @ Rf).normalized(), (q @ Rt).normalized()
        return A, Rf, Rt

    def _world_pts(self, t, tc=None):
        A, Rf, Rt = self._hyb(t, t if tc is None else tc)
        heel, ball, _, _ = contact_points(self.wrig, self.s, A, Rf, Rt)
        off = self.trk.at(t)
        return ball.xy + off, heel.xy + off

    def _retime(self):
        k = getattr(self.wrig, "k_final", None) or 1.0
        t_a, t_b = self.t_a, self.t_b
        T = t_b - t_a
        N = max(10, int(math.ceil(T / 0.1)))
        h = T / N

        def speeds(pts):
            return [max((pts[j + 1][0] - pts[j][0]).length, (pts[j + 1][1] - pts[j][1]).length) / h
                    for j in range(N)]
        pts = [self._world_pts(t_a + j * h) for j in range(N + 1)]
        spd = speeds(pts)
        box = [spd]
        dep = [x / k for x in (PARAMS.get("TURN_DEPART_FINAL") or ())]
        lnd = [x / k for x in (PARAMS.get("TURN_LAND_TAPER_FINAL") or ())]

        def tab(vals, x):
            """The speed cap (raw per frame) x frames from the plant: the table, linear between its entries;
            none past its last entry."""
            if not vals or x >= len(vals) - 1:
                return math.inf
            x = max(x, 0.0)
            j = int(x)
            f = x - j
            return vals[j] * (1.0 - f) + vals[j + 1] * f
        caps = []
        for j in range(N + 1):
            tt = t_a + j * h
            c = math.inf
            if self.pa is not None:
                c = min(c, tab(dep, tt - t_a))
            if self.pb is not None:
                c = min(c, tab(lnd, t_b - tt))
            caps.append(c)
        if all(c == math.inf for c in caps):
            return

        def spd_at(tau):
            sp = box[0]
            x = (tau - t_a) / h - 0.5
            if x <= 0.0:
                return sp[0]
            if x >= N - 1:
                return sp[-1]
            j = int(x)
            f = x - j
            return sp[j] * (1.0 - f) + sp[j + 1] * f

        def rate(j, tau, alpha, beta, frac):
            c = (caps[j] * (1.0 - frac) + caps[min(j + 1, N)] * frac) if caps[j] < math.inf and \
                caps[min(j + 1, N)] < math.inf else min(caps[j], caps[min(j + 1, N)])
            v = spd_at(min(max(tau, t_a), t_b))
            if c == math.inf or v <= 1e-12:
                return alpha
            return min(alpha, beta * c / v)

        def run(alpha, beta):
            tau, out = t_a, [t_a]
            for j in range(N):
                r1 = rate(j, tau, alpha, beta, 0.0)
                r2 = rate(j, tau + 0.5 * h * r1, alpha, beta, 0.5)
                r3 = rate(j, tau + h * r2, alpha, beta, 1.0)
                tau = tau + h * (r1 + 4.0 * r2 + r3) / 6.0
                out.append(tau)
            return out
        def solve():
            """(speed-up, cap factor, the retimed clock), or None when the caps never hold the boot back."""
            base = run(1.0, 1.0)
            if base[-1] >= t_b - 1e-4:
                return None
            beta = 1.0
            a_max = PARAMS.get("TURN_SWING_SPEEDUP_MAX") or 3.0
            if run(a_max, 1.0)[-1] < t_b:
                # the caps alone leave too little time to cover the path: raise them (logged)
                lo, hi = 1.0, 2.0
                while run(a_max, hi)[-1] < t_b and hi < 64.0:
                    lo, hi = hi, hi * 2.0
                for _ in range(40):
                    mid = 0.5 * (lo + hi)
                    if run(a_max, mid)[-1] < t_b:
                        lo = mid
                    else:
                        hi = mid
                beta = hi
            lo, hi = 1.0, a_max
            for _ in range(50):
                mid = 0.5 * (lo + hi)
                if run(mid, beta)[-1] < t_b:
                    lo = mid
                else:
                    hi = mid
            alpha = hi
            taus = run(alpha, beta)
            sc = (t_b - t_a) / max(taus[-1] - t_a, 1e-9)
            return alpha, beta, [t_a + (x - t_a) * sc for x in taus]
        res = solve()
        if res is None:
            return  # the caps never hold it back
        rh = PARAMS.get("TURN_RETIME_HEADING", True)
        if PARAMS.get("TURN_SWING_ROT_CLOCK") in ("yaw", "clip") and rh:
            # its heading keeps the clip's clock, so its world points depend on both clocks: the path's speeds are
            # read again along the retimed clock (each base time with the clip time that reaches it) and the clock
            # solved again, until it settles
            for _ in range(3):
                taus = res[2]

                def clip_time(x):
                    for j in range(N):
                        if taus[j] <= x <= taus[j + 1]:
                            return t_a + h * (j + (x - taus[j]) / max(taus[j + 1] - taus[j], 1e-12))
                    return t_a if x <= taus[0] else t_b
                win_l = (len(lnd) - 1) if (rh == "land" and lnd) else math.inf
                pts = [self._world_pts(t_a + j * h, clip_time(t_a + j * h) if t_b - (t_a + j * h) <= win_l + 1e-9
                                       else None) for j in range(N + 1)]
                box[0] = speeds(pts)
                r2 = solve()
                if r2 is None:
                    break
                d = max(abs(a - b) for a, b in zip(r2[2], taus))
                res = r2
                if d < 0.01 * h:
                    break
        alpha, beta, taus = res
        self.tm = (h, taus)
        self.retime = {"speedup": round(alpha, 3), "caps_x": round(beta, 3),
                       "path_mm": round(1000.0 * k * sum(box[0]) * h, 1)}

    def tau(self, t):
        """The base swing's time for clip time t."""
        if self.tm is None:
            return t
        h, taus = self.tm
        x = (t - self.t_a) / h
        if x <= 0.0:
            return taus[0] + (t - self.t_a) * 0.0
        if x >= len(taus) - 1:
            return taus[-1]
        j = int(x)
        f = x - j
        return taus[j] * (1.0 - f) + taus[j + 1] * f

    def eval(self, t):
        if self.tm is None:
            if self.trk is None or self._yaw_clock(t) == t:
                return _Swing.eval(self, t)
            return self._hyb(t, t)
        tt = self.tau(t)
        A, Rf, Rt = self._hyb(tt, t)
        if abs(tt - t) > 1e-9:
            z = _Swing.eval(self, t)[0].z
            d = self.trk.at(tt) - self.trk.at(t)
            A = Vector((A.x + d.x, A.y + d.y, z))
        return A, Rf, Rt


# ----------------------------------------------------------------------------------------------------
# planners: per foot, a timeline of plants and swings
# ----------------------------------------------------------------------------------------------------

def _orig_tracks(clip, periodic, phase=None):
    """Catmull-Rom tracks of the corrected original per side (in clip time, or on a phase grid)."""
    out = {}
    for s in SIDES:
        d = clip.side[s]
        out[s] = {}
        for key, kind in (("A", "v"), ("Rf", "q"), ("Rt", "q"), ("ball", "v"), ("low", "f"),
                          ("pitch", "f"), ("yaw", "f"), ("roll", "f"), ("heel", "v"), ("tip", "v"), ("bend", "f")):
            vals = d[key]
            if key == "yaw":  # unwrap
                u = [vals[0]]
                for v in vals[1:]:
                    u.append(u[-1] + wrap_pi(v - u[-1]))
                vals = u
            if phase is not None:
                vals = phase.resample(vals, kind)
                out[s][key] = _Track(0.0, phase.dt, vals, True, kind)
            elif periodic:
                out[s][key] = _Track(clip.t0, clip.dt, vals[:-1], True, kind)
            else:
                out[s][key] = _Track(clip.t0, clip.dt, vals, False, kind)
    return out


class _Phase:
    """Phase grid of a truncated cycle: the clip's samples plus the missing ones filled with a cubic."""

    def __init__(self, n_clip, m, dt):
        self.n, self.m, self.dt = n_clip, m, dt  # n samples in the clip, m per period

    def resample(self, vals, kind):
        n, m = self.n, self.m
        out = list(vals[:min(n, m)])
        gap = m - n
        if gap > 0:
            # cubic through the last two clip samples and the first two of the next period
            if kind == "q":
                for i in range(1, len(out)):
                    if out[i].dot(out[i - 1]) < 0:
                        out[i] = -out[i]
                pa, pb = out[n - 2], out[n - 1]
                qa, qb = vals[0], vals[1]
                if qa.dot(pb) < 0:
                    qa, qb = -qa, -qb
                inv = pb.inverted()
                r = [quat_log(inv @ x) for x in (pa, pb, qa, qb)]
                for k in range(1, gap + 1):
                    u = k / (gap + 1)
                    v = hermite(r[1], (r[2] - r[0]) / (gap + 2), r[2], (r[3] - r[1]) / (gap + 2), u, 1.0)
                    out.append((pb @ quat_exp(v)).normalized())
            else:
                pa, pb, qa, qb = vals[n - 2], vals[n - 1], vals[0], vals[1]
                if kind == "f" and isinstance(pb, float):
                    pass
                for k in range(1, gap + 1):
                    u = k / (gap + 1)
                    out.append(hermite(pb, (qa - pa) / (gap + 2), qa, (qb - pb) / (gap + 2), u, 1.0))
        return out


def _runs(mask, periodic):
    """Inclusive (a, b) index runs where mask is true; with periodic, a run may wrap (b < a)."""
    n = len(mask)
    runs = []
    i = 0
    while i < n:
        if mask[i]:
            j = i
            while j + 1 < n and mask[j + 1]:
                j += 1
            runs.append([i, j])
            i = j + 1
        else:
            i += 1
    if periodic and len(runs) > 1 and runs[0][0] == 0 and runs[-1][1] == n - 1:
        last = runs.pop()
        runs[0] = [last[0], runs[0][1]]
    elif periodic and len(runs) == 1 and runs[0] == [0, n - 1]:
        pass
    return runs


def _run_len(r, n):
    a, b = r
    return (b - a + 1) if b >= a else (b + n - a + 1)


def _fill_gaps(mask, max_gap, periodic):
    n = len(mask)
    out = list(mask)
    for g in range(1, max_gap + 1):
        for i in range(n):
            if out[i]:
                continue
            lo, hi = i - 1, i + g
            if not periodic and (lo < 0 or hi >= n):
                continue
            if out[lo % n] and out[hi % n] and all(not out[(i + k) % n] for k in range(g)):
                for k in range(g):
                    out[(i + k) % n] = True
    return out


def _plan_cycle(rig, clip, k_final, gait, log=None):
    """Plants and swings of an in-place cycle, on the phase axis. Returns (timelines, info)."""
    G = PARAMS["GAITS"][gait]
    n = clip.n
    dt = clip.dt
    # period: closed loops use the clip; otherwise each foot's self-similarity gives the stride
    P_clip = clip.t1 - clip.t0
    phase = None
    if clip.closed:
        P = P_clip
        periodic_samples = n - 1
    else:
        Ps = _stride_period(clip)
        k = max(1, round(P_clip / Ps))
        m = int(round(k * Ps / dt))
        if m <= n - 1:
            m = n - 1
        P = m * dt
        periodic_samples = m
        if m > n - 1:
            phase = _Phase(n, m, dt)
    orig = _orig_tracks(clip, True, phase)
    M = periodic_samples
    grid = [j * dt for j in range(M)] if phase is not None else [clip.t0 + j * dt for j in range(M)]
    tb = 0.0 if phase is not None else clip.t0
    c_tol = 0.8 * PARAMS["CONTACT_FINAL"] / k_final
    # travel speed: ball-point x velocity where the foot is low
    v_list = []
    for s in SIDES:
        tr = orig[s]
        for t in grid:
            if tr["low"].at(t) < c_tol:
                v_list.append(-tr["ball"].vel(t).x)
    v0 = median(v_list) if v_list else 0.0
    timelines = {}
    # the legs loop over the clip's own span L (the last key is the loop end, a copy of the first), so the clip
    # keeps its length and every other channel stays as it was: a cycle whose period differs from its span (a
    # truncated source, such as Tripo's run: period 38 frames in a 37-frame clip) is played a little faster or
    # slower (P / L). Only a span that is not a whole number of frames (keys between frames, a 24 fps scene) is
    # rounded up to the next whole frame, which is then baked as the loop end.
    if abs(P_clip - round(P_clip)) < 1e-3:
        L = float(round(P_clip))
    else:
        L = float(math.ceil(P_clip - 1e-3))
    warp = P / L
    # phase of the frames the exporter samples (whole frames of the action): g0 + k * warp
    g0 = (0.0 if phase is not None else clip.t0) + (math.ceil(clip.t0 - 1e-9) - clip.t0) * warp
    info = {"period": P, "closed": clip.closed, "phase_warp": P / L, "loop_frames": L,
            "loop_end": clip.t0 + L, "dup_last": abs(L - P_clip) < 1e-6,
            "stances": {}, "gait": gait}
    stance_sets = {}
    for s in SIDES:
        tr = orig[s]
        low = [tr["low"].at(t) for t in grid]
        vx = [tr["ball"].vel(t).x for t in grid]
        mask = [low[j] < c_tol and vx[j] < 0.35 * v0 for j in range(M)]
        mask = _fill_gaps(mask, 2, True)
        runs = [r for r in _runs(mask, True) if _run_len(r, M) >= 2]
        if not runs:
            raise ValueError(f"{clip.name}: no stance found for {s}")
        longest = max(_run_len(r, M) for r in runs)
        runs = [r for r in runs if _run_len(r, M) >= 0.35 * longest]
        st = []
        for a, b in runs:
            # crossing times of the contact height, refined between samples
            ta = grid[a]
            la, lp = low[a], low[(a - 1) % M]
            if lp > la:
                ta -= dt * _clamp((c_tol * 0.6 - la) / (lp - la), 0.0, 1.0) if la < c_tol * 0.6 else 0.0
            b2 = b if b >= a else b + M
            tbb = grid[0] + b2 * dt if phase is not None else clip.t0 + b2 * dt
            lb, ln = low[b % M], low[(b + 1) % M]
            if ln > lb:
                tbb += dt * _clamp((c_tol * 0.6 - lb) / (ln - lb), 0.0, 1.0) if lb < c_tol * 0.6 else 0.0
            if tbb <= ta:
                tbb += P
            st.append([ta, tbb])
        st.sort()
        stance_sets[s] = st
    # stride (per foot) and travel velocity from the original flat parts
    vels, wsum = Vector((0.0, 0.0)), 0.0
    flat_parts = {}
    for s in SIDES:
        tr = orig[s]
        flat_parts[s] = []
        for ta, tbb in stance_sets[s]:
            S = tbb - ta
            fa, fb = ta + 0.25 * S, tbb - 0.25 * S
            ts = [fa + (fb - fa) * k / 8.0 for k in range(9)]
            xs = [tr["ball"].at(t) for t in ts]
            mt = sum(ts) / len(ts)
            mx = sum((x.xy for x in xs), Vector((0.0, 0.0))) / len(xs)
            num = Vector((0.0, 0.0))
            den = 0.0
            for t, x in zip(ts, xs):
                num += (x.xy - mx) * (t - mt)
                den += (t - mt) ** 2
            vel = num / den if den > 0 else Vector((0.0, 0.0))
            vels += vel * S
            wsum += S
            flat_parts[s].append((fa, fb))
            info.setdefault("stance_vel", []).append((s, round(fa, 2), round(fb, 2), round(vel.x, 5), round(vel.y, 5)))
    vel = vels / wsum if wsum > 0 else Vector((0.0, 0.0))
    if clip.name in _SEAM_SHORT and phase is None and M >= 16:
        info["seam_smoothed"] = _smooth_seam(orig, clip, M, _SEAM_SHORT.get(clip.name))
    speed = vel.length
    if speed > 1e-9:
        dirn = -vel / speed
        if math.degrees(math.acos(_clamp(dirn.x, -1, 1))) < 8.0:
            vel = Vector((-speed, 0.0))
    info["speed_raw_per_frame"] = speed
    info["vel"] = (vel.x, vel.y)
    # the original thigh heads (the hip is not moved while planning): how far each leg reaches
    thigh_tr = {}
    for s in SIDES:
        tv = [clip.M[i][rig.legs[s].thigh].translation.copy() for i in range(n)]
        if phase is not None:
            thigh_tr[s] = _Track(0.0, phase.dt, phase.resample(tv, "v"), True, "v")
        else:
            thigh_tr[s] = _Track(clip.t0, clip.dt, tv[:-1], True, "v")
    fwd_xy = (-vel / speed) if speed > 1e-9 else FWD.xy
    info["thigh_tr"], info["fwd_xy"] = thigh_tr, fwd_xy  # the solve's reach shifts (with the hips raised)
    # rebuild each stance
    for s in SIDES:
        tr = orig[s]
        st = stance_sets[s]
        nst = len(st)
        stride = P / nst
        plants = []
        ev_list = []
        t_down = {}  # stance index: when the source's boot comes down (within CONTACT_DOWN_FINAL)
        caps_hb = {}  # stance index: the latest toe-off (lift_cap gaits), else None
        fho_one = None  # one heel-off fraction for the foot's stances (when their strides are evened)
        def _ho_frac(ta, tbb):
            """The source's own heel-off as a fraction of its stance (the last time its pitch is above -2 deg)."""
            S_o = tbb - ta
            pts = [ta + S_o * k / 40.0 for k in range(41)]
            pit = [tr["pitch"].at(t) for t in pts]
            ho_o = next((t for t, p in reversed(list(zip(pts, pit))) if p > math.radians(-2.0)), tbb - 0.2 * S_o)
            return (ho_o - ta) / S_o
        roll_hr = {}  # stance index: where the roll's own timing ends, for a stance the lift cap shortened at its end
        def _times(i, ta, tbb):
            """One stance's start and end (exported frames) before its strike waits are evened out."""
            S_o = tbb - ta
            nxt = st[(i + 1) % nst][0] + (P if i == nst - 1 else 0.0)
            prv = st[(i - 1) % nst][1] - (P if i == 0 else 0.0)
            f_o = S_o / stride
            f_t = _clamp(f_o, G["stance"][0], G["stance"][1])
            dS = (f_t - f_o) * stride
            ha, hb = ta - 0.5 * dS, tbb + 0.5 * dS
            # never closer than 25% of the stride to the neighbouring stances of this foot
            ha = max(ha, prv + 0.25 * stride)
            hb = min(hb, nxt - 0.25 * stride)
            # the stance on the frames the exporter samples: it covers ns of them (the gait's stance fraction
            # counted in sampled frames, as the game shows it), and the frames on either side of it are a whole
            # frame away, clear of the floor (an engine only ever sees those frames)
            lo_n = math.ceil(G["stance"][0] * stride / warp - 1e-6)
            hi_n = math.floor(G["stance"][1] * stride / warp + 1e-6)
            n_o = S_o / warp + 1.0
            ns = int(_clamp(round(n_o), lo_n, hi_n)) if lo_n <= hi_n else int(round(f_t * stride / warp))
            ns = max(ns, 3)
            mid = 0.5 * (ha + hb)
            ha = g0 + round((mid - 0.5 * (ns - 1) * warp - g0) / warp) * warp
            hb = ha + (ns - 1) * warp
            # the heel strikes no earlier than the source's boot comes down (within CONTACT_DOWN_FINAL): a strike
            # brought forward plants the heel under a leg the source still holds straight and reaching, which
            # only a hip drop can reach (the walk's R foot hovered 7-9 mm up for three frames before touching)
            down = PARAMS["CONTACT_DOWN_FINAL"] / k_final
            t_dn = None
            for j in range(-3, int(math.ceil(S_o / dt)) + 1):
                t1_ = ta + j * dt
                l1 = tr["low"].at(t1_)
                if l1 <= down:
                    l0 = tr["low"].at(t1_ - dt)
                    t_dn = t1_ - dt * _clamp((l1 - down) / (l1 - l0) if abs(l1 - l0) > 1e-12 else 0.0, 0.0, 1.0) \
                        if l0 > down else t1_
                    break
            t_down[i] = max(ta, t_dn) if t_dn is not None else ta
            # gaits with lift_cap (the run): the toe leaves no later than the first exported frame at or after
            # the source's boot leaves the floor. A run's boot rises 50-60 mm in the frame after its lift: a toe
            # held down past it pins a leg the hips have already carried away, and the knee snapped straight and
            # back (run R: 20 deg against the source's 34 on the toe-off frame). Where the gait's stance fraction
            # and the strike wait leave no room, the stance is a frame shorter instead (the critics' rule).
            hb_cap = (g0 + math.ceil((tbb - g0) / warp - 1e-6) * warp) if G.get("lift_cap") else None
            if hb_cap is not None and G.get("roll_source"):
                # 1.5: a heel rise that follows the source's (roll_source) leaves with the source's toe: the last
                # exported frame its tip stays within JUMP_TOE_LEAVE_FINAL of its level over the stance (the median
                # of the stance's lower half), as a jump's takeoff does. The contact test's 8 mm on the boot's
                # lowest point let the push's R leave a frame before the source's toe, and the swing's first frame
                # then rose 9-15 mm over the source's boot (the knee 13.6 deg over the source's)
                tips = [tr["tip"].at(t).z - rig.floor for t in (ta + (tbb - ta) * j / 16.0 for j in range(17))]
                lvl = median(sorted(tips)[: max(1, len(tips) // 2)])
                up = PARAMS["JUMP_TOE_LEAVE_FINAL"] / k_final
                t_c = g0 + math.floor((tbb - g0) / warp + 1e-6) * warp
                while t_c + warp < tbb + 4.0 * warp and tr["tip"].at(t_c + warp).z - rig.floor - lvl <= up:
                    t_c += warp
                hb_cap = max(hb_cap, t_c)
            caps_hb[i] = hb_cap
            hb_plan = hb
            while t_dn is not None and ha < t_dn - 0.5 * warp - 1e-6:
                if ns - 1 >= max(lo_n, 3):
                    ha += warp  # the stance starts a frame later and ends where it did
                    ns -= 1
                elif hb > hb_plan + 0.5 * warp and ns - 1 >= 3:
                    ha += warp  # its end has moved a frame already: a later lift-off would leave the source's
                    ns -= 1     # swing behind, and the swing would skim the floor (the push's), so it shortens
                elif hb_cap is None or hb + warp <= hb_cap + 1e-6:
                    ha += warp  # the whole stance a frame later (the toe still leaves by its cap)
                    hb += warp
                elif ns - 1 >= 3:
                    ha += warp  # the strike waits and the toe still leaves with the source's boot: shorter
                    ns -= 1
                else:
                    break
            while hb_cap is not None and hb > hb_cap + 1e-6 and ns - 1 >= 3:
                if (t_dn is None or ha - warp >= t_dn - 0.5 * warp - 1e-6) and ha - warp >= prv + 0.25 * stride:
                    ha -= warp  # a frame earlier: the strike still comes after the source's boot is down
                    hb -= warp
                else:
                    # else a frame shorter: the same roll, ended sooner (squeezing it into a frame less raised the
                    # heel early, and the knee stayed bent through the push-off: Skywright's run R, 52.8 deg
                    # against the source's 30.0)
                    roll_hr.setdefault(i, hb)
                    hb -= warp
                    ns -= 1
            return ha, hb
        hab = [list(_times(i, ta, tbb)) for i, (ta, tbb) in enumerate(st)]
        # several strides in the loop: one timing for this foot's stances (the latest start against the
        # stride grid, so no strike comes before its source's boot is down), when the strides are whole
        # frames and the starts differ by a frame or less
        k_st = stride / warp
        if nst >= 2 and abs(k_st - round(k_st)) < 1e-3:
            offs = [hab[j][0] - j * stride - hab[0][0] for j in range(nst)]
            if max(offs) - min(offs) <= 1.01 * warp:
                new = []
                for j in range(nst):
                    d_ = max(offs) - offs[j]
                    a_, b_ = hab[j][0] + d_, hab[j][1] + d_
                    if caps_hb.get(j) is not None and b_ > caps_hb[j] + 1e-6:
                        b_ = max(caps_hb[j], hab[j][1])  # a later start, the toe-off kept (lift_cap)
                    new.append([a_, b_])
                if all(b_ - a_ >= 2.0 * warp - 1e-6 for a_, b_ in new):
                    for j in range(nst):
                        if abs(new[j][0] - hab[j][0]) > 1e-6 or abs(new[j][1] - hab[j][1]) > 1e-6:
                            roll_hr.pop(j, None)  # moved: its own roll over its new frames
                    hab = new
                    info.setdefault("strides_evened", {})[s] = [round(o / warp, 2) for o in offs]
                    if G.get("one_roll", True):
                        # 1.5 (review-4 decision 10, ruling R9): one roll for the foot's stances too, so the loop
                        # repeats stride to stride and its seam steps as the stride before it does: each rolls over
                        # the same length from its strike (the longest; a stance the lift cap shortened at its end
                        # leaves partway through it, as before) with the same heel-off fraction (the stances'
                        # median, in _build). Run R: the stance across the seam rolled over 5 frames and the other
                        # over 6, so its heel rose half a frame sooner and its pitch turned 27 deg in the wrap's
                        # frame against 16 a stride earlier (wrap_step S2)
                        rl = max(roll_hr.get(j, hab[j][1]) - hab[j][0] for j in range(nst))
                        for j in range(nst):
                            if hab[j][0] + rl > hab[j][1] + 1e-6:
                                roll_hr[j] = hab[j][0] + rl
                            else:
                                roll_hr.pop(j, None)
                        fho_one = median([_clamp(_ho_frac(*st[j]), G["ho"][0], G["ho"][1]) for j in range(nst)])
        def _build(i, ta, tbb, ha, hb, hr=None, use_src=None):
            """The roll plant of stance i over ha..hb (exported frames), with its events. hr: where the roll's own
            timing ends (default hb); a plant that ends before it (the toe-off knee guard) leaves the floor partway
            through the same roll. use_src: the source's own roll (the gait's roll_source) or, False, the canned
            one (roll_pick). Returns (plant, events)."""
            hr = hb if hr is None else hr
            S_o = tbb - ta
            S = hr - ha
            # original events
            pts = [ta + S_o * k / 40.0 for k in range(41)]
            pit = [tr["pitch"].at(t) for t in pts]
            p_hs_o = max(pit[:6])
            ff_o = next((t for t, p in zip(pts, pit) if p < math.radians(2.0)), ta + 0.3 * S_o)
            ho_o = next((t for t, p in reversed(list(zip(pts, pit))) if p > math.radians(-2.0)), tbb - 0.2 * S_o)
            f_ho = _clamp((ho_o - ta) / S_o, G["ho"][0], G["ho"][1]) if fho_one is None else fho_one
            t_ff = ha + G["ff"] * S
            t_ho = ha + f_ho * S
            t_b = t_ho + (1.0 - G["toe_phase"]) * (hr - t_ho)
            p_hs = math.radians(_clamp(math.degrees(p_hs_o), G["strike"][0], G["strike"][1]))
            bend = math.radians(G["bend"])
            q_to = math.radians(G["off_q"])
            p_to = q_to - math.radians(G["off_bend"])
            rock = G.get("rock", 0.0)
            pf = _pchip([ha, t_ff, t_ho, t_b, hr], [p_hs, 0.0, 0.0, -bend, p_to],
                        d0=-rock * p_hs / max(t_ff - ha, 1e-6))
            qf = _pchip([ha, t_b, hr], [0.0, 0.0, q_to], d0=0.0)
            src_roll = None
            use_src = bool(G.get("roll_source")) if use_src is None else use_src
            if use_src:
                # 1.5 (review-4 gait-r4-3): the heel rise is the corrected source's own, from its heel-off to the
                # toe-off: the heel rises with the source's pitch and the toe pivots on its tip as far as the
                # source's toe points down (its pitch over the floor: the foot's pitch plus the toe's bend), both
                # measured from the source's level over its flat part. The push's canned roll lifted the heel at
                # 0.60 of the stance against the source's 0.80 and pitched the boot 41-46 deg where the source's
                # reaches 15-22 before it leaves: the planted knee stayed bent (57-58 deg) while the source's
                # straightened to 20, and the leg never drove
                flat_ts = [t for t, p_ in zip(pts, pit) if ff_o - 1e-6 <= t <= ho_o + 1e-6] or pts
                p_med = median([tr["pitch"].at(t) for t in flat_ts])
                q_med = median([tr["pitch"].at(t) + tr["bend"].at(t) for t in flat_ts])
                tol = math.radians(1.0)
                ks_ = [hr - j * warp for j in range(int(math.floor((hr - t_ff) / warp + 1e-6)) + 1)][::-1]
                ks_ = [t for t in ks_ if t > t_ff + 1e-6] or [hr]
                j0 = len(ks_) - 1
                while j0 > 0 and tr["pitch"].at(ks_[j0]) - p_med < -tol:
                    j0 -= 1
                t_ho = max(ks_[j0], t_ff + 1e-3)
                pk_, pv_, qk_, qv_ = [ha, t_ff, t_ho], [p_hs, 0.0, 0.0], [ha, t_ho], [0.0, 0.0]
                t_b = None
                toe_src = G.get("roll_source") != "heel"
                q_off = math.radians(G.get("roll_toe_off", 0.0))
                for t in ks_[j0 + 1:]:
                    p_i = min(0.0, tr["pitch"].at(t) - p_med)
                    # "heel": only the heel follows the source; the toes stay flat on the floor up to the toe-off
                    # frame, where they tip onto the toe tip by roll_toe_off (the boot leaves from its toe: flat,
                    # its lowest point was the ball crease)
                    q_i = min(0.0, tr["pitch"].at(t) + tr["bend"].at(t) - q_med) if toe_src else 0.0
                    if t >= hb - 1e-6:
                        q_i = min(q_i, q_off)
                    if q_i < -1e-4 and t_b is None:
                        t_b = qk_[-1]  # the toe pivots on its tip from the key before (its toe flat there)
                    pk_.append(t)
                    pv_.append(p_i)
                    qk_.append(t)
                    qv_.append(q_i)
                t_b = hr if t_b is None else t_b
                pf = _pchip(pk_, pv_, d0=-rock * p_hs / max(t_ff - ha, 1e-6))
                qf = _pchip(qk_, qv_, d0=0.0)
                src_roll = (round(math.degrees(pv_[-1]), 1), round(math.degrees(qv_[-1]), 1))
            # anchor: yaw from the original flat part, position fitted at the travel velocity
            fa, fb = flat_parts[s][i]
            ts = [fa + (fb - fa) * k / 8.0 for k in range(9)]
            psi = circ_median([tr["yaw"].at(t) for t in ts])
            t_ref = 0.5 * (t_ff + t_ho)
            c = Vector((0.0, 0.0))
            for t in ts:
                c += tr["ball"].at(t).xy - vel * (t - t_ref)
            c /= len(ts)
            ev = dict(heel_strike=ha, foot_flat=t_ff, heel_off=min(t_ho, hb), toe_pivot=min(t_b, hb), toe_off=hb,
                      strike_pitch=math.degrees(p_hs), orig=(ta, tbb, math.degrees(p_hs_o)))
            if src_roll is not None:
                ev["roll_source_end_deg"] = src_roll  # the source's pitch and toe pitch on its roll's last key
            pl = _Plant(rig, s, ha, hb, c, psi, vel=vel, t_ref=t_ref, pfun=pf, qfun=qf, events=ev, kind="roll")
            pl.land_soft_s = G.get("land_soft", 0.0)
            pl.freeze_land = rock > 0.0
            # centre the rebuilt stance on the original ankle path (least squares over the whole stance),
            # so the leg reaches about as far as it did in the original at strike and at push-off
            # along the travel: the strike ankle where the original's was (the strike is where the leg reaches
            # furthest; push-off has slack); sideways: the original ankle path's mean over the stance
            ts = [ha + (hr - ha) * k / 24.0 for k in range(25)]
            off = Vector((0.0, 0.0))
            for t in ts:
                off += tr["A"].at(t).xy - pl.pose(t)[0].xy
            off /= len(ts)
            d_hs = tr["A"].at(ha).xy - pl.pose(ha)[0].xy
            off.x = d_hs.x
            if G.get("roll_source") or G.get("knee_fit"):
                # 1.5: a stance whose heel rises with the source's (roll_source) reaches furthest at its push-off,
                # not at its strike: along the travel it stands where its knee keeps closest to the source's bend
                # from foot flat to the toe-off (the smallest worst difference; the plant's ankle against the
                # source's hip raised by the flat boot's lift over the source's ankle, as _hip_rise will raise it).
                # Matched at the strike, the push's stances stood 25-46 mm off the source's ankle by the push-off
                # (its strike pitch, and the source's own skid back as it pushes): the R knee bent 15-27 deg more
                # than the source's, and the L locked straight
                sbs = _src_bends(rig, clip)[s]
                sb_r = _Track(0.0, phase.dt, phase.resample(sbs, "f"), True, "f") if phase is not None \
                    else _Track(clip.t0, clip.dt, sbs[:-1], True, "f")
                fwd3 = fwd_xy.normalized()
                leg_ = rig.legs[s]
                ks_fit = [t_ff + (hb - t_ff) * j / 24.0 for j in range(25)]
                off3 = Vector((off.x, off.y, 0.0))
                along0 = off.dot(fwd3)
                flat_k = [t for t in ks_fit if t <= t_ho + 1e-6] or ks_fit
                rz = median([pl.pose(t)[0].z - tr["A"].at(t).z for t in flat_k])
                f3_ = Vector((fwd3.x, fwd3.y, 0.0))

                def worst_knee(d):
                    w_ = 0.0
                    for t in ks_fit:
                        A_ = pl.pose(t)[0] + off3 + f3_ * (d - along0)
                        S_ = thigh_tr[s].at(t) + Vector((0.0, 0.0, rz))
                        w_ = max(w_, abs(_bend_deg(leg_.L1, leg_.L2, (A_ - S_).length) - sb_r.at(t)))
                    return w_
                lo_, hi_ = along0 - rig.u(0.08), along0 + rig.u(0.08)
                gr = (math.sqrt(5.0) - 1.0) / 2.0
                x1, x2 = hi_ - gr * (hi_ - lo_), lo_ + gr * (hi_ - lo_)
                f1, f2 = worst_knee(x1), worst_knee(x2)
                for _ in range(40):
                    if f1 < f2:
                        hi_, x2, f2 = x2, x1, f1
                        x1 = hi_ - gr * (hi_ - lo_)
                        f1 = worst_knee(x1)
                    else:
                        lo_, x1, f1 = x1, x2, f2
                        x2 = lo_ + gr * (hi_ - lo_)
                        f2 = worst_knee(x2)
                d_fit = 0.5 * (lo_ + hi_)
                off = off + fwd3 * (d_fit - along0)
                ev["roll_source_fit"] = (round(1000 * (d_fit - d_hs.dot(fwd3)), 2), round(worst_knee(d_fit), 1))
            pl.c_xy += off
            ev["recentred_mm_raw"] = (round(1000 * off.x, 2), round(1000 * off.y, 2))
            if G.get("pushoff_knee"):
                dlt = _reach_shift(rig, s, pl, thigh_tr[s], (ha, t_ff), (t_ho, hb), fwd_xy, G["pushoff_knee"],
                                   PARAMS["REACH_SHIFT_MAX"] * rig.height)
                if dlt > 0.0:
                    pl.c_xy += fwd_xy * dlt
                ev["reach_shift_mm_raw"] = round(1000 * dlt, 2)
            if G.get("roll_knee") and not use_src and "roll_source_fit" in ev:
                # 1.6 (review-5 gait-r5-2): the canned roll's shape after its heel-off is re-solved so the planted
                # knee keeps the source's bend (_knee_roll), where that still bends the ToeBase within the gait's
                # roll_knee window at the push-off (the spec's 25-45 deg); else the canned shape stays
                src_end = None
                if PARAMS.get("ROLL_KNEE_END_SOURCE"):
                    # test setting: the toe-off key (and after) takes the corrected source's own roll
                    flat_k = [t for t, p_ in zip(pts, pit) if ff_o - 1e-6 <= t <= ho_o + 1e-6] or pts
                    p_md = median([tr["pitch"].at(t) for t in flat_k])
                    q_md = median([tr["pitch"].at(t) + tr["bend"].at(t) for t in flat_k])

                    def src_end(t):
                        return (min(0.0, tr["pitch"].at(t) - p_md),
                                min(0.0, tr["pitch"].at(t) + tr["bend"].at(t) - q_md))
                kn = _knee_roll(rig, s, pl, thigh_tr[s], sb_r, rz, t_ho, hb, hr, warp,
                                PARAMS.get("ROLL_KNEE_BEND") or G["bend"], math.radians(G.get("roll_toe_off", 0.0)),
                                src_end)
                win = G["roll_knee"] if isinstance(G["roll_knee"], (tuple, list)) else (25.0, 45.0)
                if kn is not None and win[0] <= kn[3] <= win[1]:
                    keys, ps, qs, bmax = kn
                    kp = [ha, t_ff] if keys[0] > t_ff + 1e-6 else [ha]
                    vp = [p_hs, 0.0] if keys[0] > t_ff + 1e-6 else [p_hs]
                    pl.pfun = _pchip(kp + keys, vp + ps, d0=-rock * p_hs / max(t_ff - ha, 1e-6))
                    pl.qfun = _pchip([ha] + keys, [0.0] + qs, d0=0.0)
                    j_h = next((j for j, v in enumerate(ps) if v < -1e-4), len(ps)) - 1
                    j_t = next((j for j, v in enumerate(qs) if v < -1e-4), len(qs)) - 1
                    ev["heel_off"] = min(keys[max(0, j_h)], hb)
                    ev["toe_pivot"] = min(keys[max(0, j_t)], hb)
                    w_ = 0.0
                    for t in ks_fit:
                        S_ = thigh_tr[s].at(t) + Vector((0.0, 0.0, rz))
                        w_ = max(w_, abs(_bend_deg(leg_.L1, leg_.L2, (pl.pose(t)[0] - S_).length) - sb_r.at(t)))
                    ev["roll_knee"] = (round(bmax, 1), round(math.degrees(qs[-1]), 1),
                                       ev["roll_source_fit"][1], round(w_, 1))
                    ev["roll_source_fit"] = (ev["roll_source_fit"][0], round(w_, 1))
                else:
                    ev["roll_knee"] = ("canned", round(kn[3], 1) if kn is not None else None)
            return pl, ev
        guard = G.get("toe_knee_guard")
        if guard is not None:
            # the source's knee bend on the phase axis (the planning's own clock), for the toe-off guard
            sbv = _src_bends(rig, clip)[s]
            sb_tr = _Track(0.0, phase.dt, phase.resample(sbv, "f"), True, "f") if phase is not None \
                else _Track(clip.t0, clip.dt, sbv[:-1], True, "f")
        for i, (ta, tbb) in enumerate(st):
            ha, hb = hab[i]
            hr0 = roll_hr.get(i, hb)
            use_src = bool(G.get("roll_source"))
            # roll_pick's second look (fix_one): the canned roll for every stance (a trial plan), or for a stance
            # whose solved knee came out further from the source's around its toe-off than the canned roll's did
            force_c = use_src and G.get("roll_pick") and (
                getattr(rig, "roll_force", None) == clip.name
                or (clip.name, s, round(ha, 3)) in getattr(rig, "roll_veto", ()))
            if force_c:
                use_src = False
            pl, ev = _build(i, ta, tbb, ha, hb, hr0, use_src=use_src)
            if force_c:
                ev["roll_pick"] = ("canned", None, None)
                if log and getattr(rig, "roll_force", None) != clip.name:
                    log(f"FEET {clip.name}: {s} stance {i}: the canned roll (solved, the source roll's knee came out "
                        f"further from the source's around the toe-off)")
            if use_src and G.get("roll_pick") and ev.get("roll_source_fit"):
                # 1.6 (review-5 gait-r5-2): the source's roll where it keeps the planted knee closer to the source's
                # bend (the knee fit's worst frame) than the canned roll does, else the canned roll (Skywright's run R:
                # the canned roll's 3.7 and 5.5 deg against the source roll's 3.9 and 7.1)
                pl_c, ev_c = _build(i, ta, tbb, ha, hb, hr0, use_src=False)
                if ev_c.get("roll_source_fit") and ev_c["roll_source_fit"][1] < ev["roll_source_fit"][1]:
                    ev_c["roll_pick"] = ("canned", ev_c["roll_source_fit"][1], ev["roll_source_fit"][1])
                    pl, ev, use_src = pl_c, ev_c, False
                else:
                    ev["roll_pick"] = ("source", ev["roll_source_fit"][1],
                                       ev_c["roll_source_fit"][1] if ev_c.get("roll_source_fit") else None)
                if log:
                    log(f"FEET {clip.name}: {s} stance {i}: the {ev['roll_pick'][0]} roll (the planted knee within "
                        f"{ev['roll_pick'][1]:.1f} deg of the source's against {ev['roll_pick'][2]})")
            if hr0 > hb + 1e-6:
                ev["roll_end"] = hr0
            if guard is not None and (clip.name, s, round(ha, 3)) in getattr(rig, "toe_guard_veto", ()):
                if log:
                    log(f"FEET {clip.name}: {s} stance {i}: the toe leaves as planned, on {round(hb, 2)} "
                        f"(TOE_GUARD_SKIN: ended sooner, the skinned boot left from its ball)")
            elif guard is not None:
                # the toe leaves a frame earlier where holding it on the stance's last frame would straighten the
                # planted leg (the plant's ankle against the original hip) more than `guard` degrees below the
                # source's own bend on that key: the same roll, ended sooner (squeezing the whole roll into a
                # shorter stance raised the heel early and kept the knee bent through the push). Never before the
                # frame the source's boot lifts on, never under 3 frames, and only where the earlier frame keeps
                # the source's bend within `guard`; else the stance stays as planned. Rafi's run R held its toe
                # through frame 43 (the frame after the corrected source's lift at 42.09), where the leg needed
                # 24.0 deg against the source's 33.8, and the knee snapped 43 -> 19.9 -> 26.9 (gait-r2-1)
                leg = rig.legs[s]

                def _knee(p_, t_):
                    return _bend_deg(leg.L1, leg.L2, (p_.pose(t_)[0] - thigh_tr[s].at(t_)).length)
                hb0, pl0, ev0 = hb, pl, ev
                lo_hb = g0 + math.floor((tbb - g0) / warp + 1e-6) * warp  # the frame the source's boot lifts on
                first = (hb, _knee(pl, hb), sb_tr.at(hb))
                ok = first[1] >= first[2] - guard
                while not ok and hb - warp >= lo_hb - 1e-6 and (hb - warp - ha) / warp >= 3.0 - 1e-6:
                    hb -= warp
                    pl, ev = _build(i, ta, tbb, ha, hb, hr0, use_src=use_src)
                    ok = _knee(pl, hb) >= sb_tr.at(hb) - guard
                cut = int(round((hb0 - hb) / warp))
                if not ok:
                    if log:
                        log(f"FEET {clip.name}: {s} stance {i}: held on {round(hb0, 2)} the planted leg would bend "
                            f"{first[1]:.1f} deg against the source's {first[2]:.1f}, and no frame the toe may leave "
                            f"on earlier keeps it within {guard:g}: the toe leaves as planned")
                    hb, pl, ev = hb0, pl0, ev0
                elif cut:
                    ev["toe_knee_guard_frames"] = cut
                    if hr0 > hb + 1e-6:
                        ev["roll_end"] = hr0
                    if log:
                        log(f"FEET {clip.name}: {s} stance {i}: the toe leaves {cut} frame(s) earlier, at "
                            f"{round(hb, 2)}: held on {round(hb0, 2)} the planted leg would bend "
                            f"{first[1]:.1f} deg against the source's {first[2]:.1f}; on {round(hb, 2)} it bends "
                            f"{_knee(pl, hb):.1f} against {sb_tr.at(hb):.1f}")
            plants.append(pl)
            ev_list.append(ev)
        swings = []
        for i, pl in enumerate(plants):
            nx = plants[(i + 1) % nst]
            t_a = pl.t_b
            t_b2 = nx.t_a + (P if i == nst - 1 else 0.0)
            # the next plant is evaluated in its own (unshifted) time; wrap it for the swing. The swing's height
            # follows the source's swing from its own lift-off to its next contact, retimed onto this one
            src = (st[i][1], t_down.get((i + 1) % nst, st[(i + 1) % nst][0]) + (P if i == nst - 1 else 0.0))
            swings.append(_Swing(s, t_a, t_b2, pl, _Shifted(nx, P if i == nst - 1 else 0.0), orig, src=src))
        timelines[s] = _Timeline(plants, swings, P, tb, orig, s)
        info["stances"][s] = ev_list
    info["orig"] = orig
    info["phase"] = phase
    return timelines, info


def _smooth_seam(orig, clip, M, stride=None):
    """A cycle that was one key short (Tripo's run) ends on a pose that does not lead into its first: each foot's
    corrected source (ankle, foot and toe rotation) is bent across the seam the way close_loops bends the hip
    (the key after the last, predicted from the stride before when the clip holds whole strides of `stride`
    keys, must meet the first; the gap goes over the first and last K samples, half at each end, C1), so the
    swings that follow it run through the loop point at their own speed. Runs after the stances and the travel
    speed are read. Returns {side: the gap at the ankle, raw mm}."""
    K = int(round(_clamp(0.27 * M, 8, 20)))
    out = {}
    for s in SIDES:
        tr = orig[s]
        for key, rot in (("A", False), ("Rf", True), ("Rt", True)):
            t = tr[key]
            vals = [t.at(clip.t0 + j * clip.dt) for j in range(M)]
            E, v_out = _seam_extend(vals, stride, rot)
            if key == "A":
                out[s] = round(1000 * (vals[0] - E).length, 1)
            new = _hermite_close(vals + [E], K, rot, v_out)[:-1]
            tr[key] = _Track(clip.t0, clip.dt, new, True, "q" if rot else "v")
    return out


def _knee_roll(rig, s, pl, thigh, sb, rz, t_ho, t_off, hr, step, bend_deg, q_off, src_end=None):
    """roll_knee (1.6, review-5 gait-r5-2): a canned stance's roll from its heel-off on, re-solved so the planted
    knee keeps the source's bend: at each key (step apart) the boot's pitch that puts its ankle the source knee's
    hip-to-ankle distance from the planned hip (the thigh track raised by rz, as the knee fit reads it). The heel
    rises about the ball with the toes flat (the ToeBase bending) up to bend_deg, past that the boot tips onto its
    toe tip with that bend held; the pitch never comes back down, and the toe-off key (t_off) tips the toes at
    least q_off (radians, <= 0). The canned shape (the heel up at the gait's ho, -bend at toe_phase, the -48 deg park
    at the toe-off) raised Rafi's heel 80 mm where the source's rose 39, so his knee stayed bent, then straightened
    24 deg in one frame. Returns (keys, foot pitches, toe pitches, the largest ToeBase bend in degrees) or None."""
    leg = rig.legs[s]
    lim = math.radians(bend_deg)
    q_min = math.radians(-80.0)
    if hr <= t_ho + 1e-6:
        return None
    n = max(2, int(math.ceil((hr - t_ho) / step - 1e-6)))
    keys = [t_ho + (hr - t_ho) * j / n for j in range(n + 1)]

    def root(f, a, b):
        # f decreasing from a (f > 0) to b (f <= 0): bisection
        for _ in range(40):
            m = 0.5 * (a + b)
            if f(m) > 0.0:
                a = m
            else:
                b = m
        return 0.5 * (a + b)
    ps, qs = [0.0], [0.0]
    for t in keys[1:]:
        S = thigh.at(t) + Vector((0.0, 0.0, rz))
        d = _knee_dist(leg.L1, leg.L2, sb.at(t))
        W = pl.W(t)

        def g(p, q):
            return (stance_matrices(rig, s, W, p, q)[0].translation - S).length - d
        if g(0.0, 0.0) <= 0.0:
            p, q = 0.0, 0.0
        elif g(-lim, 0.0) <= 0.0:
            p, q = root(lambda x: g(-x, 0.0), 0.0, lim) * -1.0, 0.0
        elif g(q_min - lim, q_min) > 0.0:
            p, q = q_min - lim, q_min
        else:
            q = -root(lambda x: g(-x - lim, -x), 0.0, -q_min)
            p = q - lim
        if src_end is not None and t >= t_off - 1e-6:
            p, q = src_end(t)
            q = min(q, q_off)
        elif t >= t_off - 1e-6 and q > q_off:
            q = q_off
            if g(q, q) <= 0.0:
                p = q
            elif g(q - lim, q) > 0.0:
                p = q - lim
            else:
                p = q - root(lambda b: g(q - b, q), 0.0, lim)
        ps.append(min(p, ps[-1]))
        qs.append(min(q, qs[-1]))
    bmax = max(math.degrees(q - p) for p, q in zip(ps, qs))
    return keys, ps, qs, bmax


def _reach_shift(rig, s, pl, thigh, strike, push, fwd_xy, knee_deg, max_shift):
    """How far forward (along the travel) a plant moves so the leg keeps knee_deg of bend over the push part
    (heel-off to toe-off) with the original hip, without reaching further than that (or than it already
    did) over the strike part (strike to foot flat). Returns metres (raw), >= 0."""
    leg = rig.legs[s]
    lim = _knee_dist(leg.L1, leg.L2, knee_deg)
    f3 = Vector((fwd_xy.x, fwd_xy.y, 0.0))

    def rels(a, b):
        return [pl.pose(t)[0] - thigh.at(t) for t in (a + (b - a) * k / 12.0 for k in range(13))]
    r_s, r_p = rels(*strike), rels(*push)

    def worst(rs, d):
        return max((r + f3 * d).length for r in rs)
    if worst(r_p, 0.0) <= lim:
        return 0.0
    lo, hi = 0.0, max_shift
    if worst(r_p, hi) > lim:
        need = hi
    else:
        for _ in range(40):
            mid = 0.5 * (lo + hi)
            if worst(r_p, mid) > lim:
                lo = mid
            else:
                hi = mid
        need = hi
    cap = max(lim, worst(r_s, 0.0))
    if worst(r_s, need) <= cap:
        return need
    lo, hi = 0.0, need
    for _ in range(40):
        mid = 0.5 * (lo + hi)
        if worst(r_s, mid) <= cap:
            lo = mid
        else:
            hi = mid
    return lo


class _Shifted:
    """A plant seen one period later (for swings that wrap the loop)."""

    def __init__(self, plant, shift):
        self.plant, self.shift = plant, shift
        self.t_a, self.t_b = plant.t_a + shift, plant.t_b + shift

    def pose(self, t):
        return self.plant.pose(t - self.shift)

    def pose_land(self, t):
        return self.plant.pose_land(t - self.shift)

    def __getattr__(self, name):
        return getattr(self.__dict__["plant"], name)


def _stride_period(clip):
    """Lag (frames) at which each foot's path relative to the hip repeats best."""
    rel = {s: [clip.side[s]["A"][i] - clip.hip_m[i].translation for i in range(clip.n)] for s in SIDES}
    best, best_e = None, 1e9
    dt = clip.dt
    span = clip.t1 - clip.t0
    lag = 0.3 * span
    while lag <= 0.75 * span:
        k = lag / dt
        e = 0.0
        cnt = 0
        for s in SIDES:
            tr = _Track(0.0, 1.0, rel[s], False, "v")
            for i in range(clip.n):
                j = i + k
                if j > clip.n - 1:
                    break
                e += (tr.at(j) - rel[s][i]).length_squared
                cnt += 1
        if cnt > 10:
            e /= cnt
            if e < best_e:
                best, best_e = lag, e
        lag += 0.05 * dt
    return best or span


class _Timeline:
    """Per foot: plants and swings covering the clip (or one period)."""

    def __init__(self, plants, swings, period, t_base, orig, s):
        self.plants, self.swings, self.period, self.t_base, self.orig, self.s = plants, swings, period, t_base, orig, s

    def rebuild_swings(self):
        """Recompute every swing's blend after its plants changed."""
        self.swings = [type(sw)(*sw.args, **getattr(sw, "kw", {})) for sw in self.swings]

    def eval(self, t):
        """(A, Rf, Rt, state) at time t (clip time, or phase for cycles); state: ('plant', plant, p, q) or
        ('swing', swing, u)."""
        cands = [t]
        if self.period:
            cands = [t, t + self.period, t - self.period, t + 2 * self.period, t - 2 * self.period]
        for tt in cands:
            for pl in self.plants:
                if pl.t_a - 1e-6 <= tt <= pl.t_b + 1e-6:
                    A, Rf, Rt = pl.pose(tt)
                    return A, Rf, Rt, ("plant", pl, pl.pfun(tt), pl.qfun(tt), tt)
        for tt in cands:
            for sw in self.swings:
                if sw.contains(tt):
                    A, Rf, Rt = sw.eval(tt)
                    u = (tt - sw.t_a) / max(1e-6, sw.t_b - sw.t_a)
                    return A, Rf, Rt, ("swing", sw, u, tt)
        o = self.orig[self.s]
        return o["A"].at(t), o["Rf"].at(t), o["Rt"].at(t), ("free", None, 0.0, t)


def _plan_plants(rig, clip, k_final, kind, log=None):
    """Plants and swings of a non-cycle clip (standing, turn, jump, fall, other) in clip time."""
    n, dt = clip.n, clip.dt
    periodic = clip.closed and kind == "standing"
    orig = _orig_tracks(clip, False)
    times = clip.times
    fps = bpy.context.scene.render.fps / (bpy.context.scene.render.fps_base or 1.0)
    c_tol = PARAMS["CONTACT_FINAL"] / k_final
    if kind == "standing":
        c_tol = 2.0 * PARAMS["CONTACT_FINAL"] / k_final
    v_slide = PARAMS["SLIDE_SPEED_FINAL"] / k_final / fps  # raw metres per frame
    r_step = PARAMS["STEP_DIST_FINAL"] / k_final
    upright = math.radians(20.0 if kind == "fall" else 30.0)
    plans = {}
    slide_steps = {}
    masks = {}
    for s in SIDES:
        d = clip.side[s]
        mask = []
        for i in range(n):
            ok = (d["low"][i] < c_tol and abs(d["roll"][i]) < upright
                  and -math.radians(50) < d["pitch"][i] < math.radians(35))
            if kind == "fall":
                ok = ok and abs(d["pitch"][i]) < upright
            mask.append(ok)
        masks[s] = _fill_gaps(mask, 2, periodic)
    climb = None
    if kind == "climb":
        # a climb plants only its run-up on the floor (before the leap) and the ledge it tops out on; the wall
        # phase between them keeps the source (its rungs are not the floor)
        climb = _climb_plan(rig, clip, k_final, masks, log)
        for s in SIDES:
            m = list(climb["floor"][s])
            for a, b in climb["ledge"][s]:
                for i in range(a, b + 1):
                    m[i] = True
            masks[s] = m
    if kind == "turn" and PARAMS.get("TURN_ROOT"):
        _turn_touch(clip, masks, k_final, log)
    pivot_plants = {s: set() for s in SIDES}
    sliding_idx = {s: set() for s in SIDES}
    for s in SIDES:
        d = clip.side[s]
        o = "R" if s == "L" else "L"
        runs = _runs(masks[s], periodic)
        runs = [r for r in runs if _run_len(r, n) >= 3]
        # split contacts where the foot slides fast and far (turns, other): those become lifted steps; where
        # the other foot is off the floor during the slide, this foot can't step, so it pivots on its ball
        # there (placed where the leg reaches it best) and steps before and after, while the other foot holds
        plants_idx = []
        steps = set()
        for a, b in runs:
            if b < a or kind in ("standing", "jump", "fall", "climb"):
                plants_idx.append([a, b])
                continue
            ball = d["ball"]
            sp = []
            for i in range(a, b + 1):
                i0, i1 = max(a, i - 1), min(b, i + 1)
                sp.append((ball[i1].xy - ball[i0].xy).length / max(dt * (i1 - i0), 1e-9))
            moving = [x > v_slide for x in sp]
            cur = a
            i = 0
            while i < len(moving):
                if moving[i]:
                    j = i
                    while j + 1 < len(moving) and moving[j + 1]:
                        j += 1
                    ia, ib = a + i, a + j
                    dist = (ball[min(b, ib + 1)].xy - ball[max(a, ia - 1)].xy).length
                    if dist > r_step and ia - 1 - cur >= 1 and b - (ib + 1) >= 1:
                        free = [[ia + x, ia + y] for x, y in _runs([not masks[o][k] for k in range(ia, ib + 1)], False)]
                        split = _slide_split(ia, ib, cur, b, free) if (free and kind in ("turn", "other")) else None
                        if split is not None:
                            p0, pivs, rest = split
                            plants_idx.append(p0)
                            steps.add(len(plants_idx) - 1)
                            for q in pivs:
                                plants_idx.append(q)
                                pivot_plants[s].add(len(plants_idx) - 1)
                                steps.add(len(plants_idx) - 1)
                            cur = rest
                        elif not free:
                            plants_idx.append([cur, ia - 1])
                            steps.add(len(plants_idx) - 1)
                            cur = ib + 1
                    i = j + 1
                else:
                    i += 1
            plants_idx.append([cur, b])
        if kind == "fall":
            # a fall's contact whose source boot starts sliding over the floor (faster than FALL_SLIDE_V for two
            # keys) is held only until then, and while the hips still stand (above FALL_HOLD_HIP_FRAC of their
            # highest so far: the body has not begun to fall, so a gliding boot would skate); from there it slides
            # with the source (level, on the floor), its speed eased in from the hold, so the held boot is never
            # thrown after the source when it lets go
            v_fs = PARAMS["FALL_SLIDE_V_FINAL"] / k_final / fps * dt
            hold_frac = PARAMS.get("FALL_HOLD_HIP_FRAC")
            hz = [m.translation.z - rig.floor for m in clip.hip_m]
            hmax = []
            for x in hz:
                hmax.append(max(x, hmax[-1]) if hmax else x)
            split = []
            for a, b in plants_idx:
                ball = d["ball"]
                sp = []
                for i in range(a, b + 1):
                    i0, i1 = max(a, i - 1), min(b, i + 1)
                    sp.append((ball[i1].xy - ball[i0].xy).length / max(1, i1 - i0))
                k0 = next((k for k in range(len(sp) - 1) if sp[k] > v_fs and sp[k + 1] > v_fs), None)
                if k0 is not None and hold_frac:
                    k1 = next((k for k in range(k0, len(sp)) if hz[a + k] < hold_frac * hmax[a + k]), None)
                    if k1 is not None and k1 > k0 and log:
                        log(f"FEET   {clip.name}: {s} held at frames {times[a + k0]:g}-{times[a + k1 - 1]:g} while "
                            f"its source boot slides (the hips still stand, above {hold_frac:g} of their height)")
                    k0 = k1
                if k0 is None or b - (a + k0) + 1 < 2:
                    split.append([a, b])
                    continue
                i0 = a + k0
                if i0 - a >= 3:
                    split.append([a, i0 - 1])
                else:
                    i0 = a
                # the slide goes on while the source boot is still on the floor, however far it tips onto its
                # heel or ball (it lifts only when the source lifts it), up to the next contact
                nxt = min([x[0] for x in plants_idx if x[0] > b] + [n])
                while (b + 1 < nxt and d["low"][b + 1] < c_tol and abs(d["roll"][b + 1]) < upright
                       and abs(d["pitch"][b + 1]) < math.radians(40.0)):
                    b += 1
                sliding_idx[s].add(len(split))
                split.append([i0, b])
            plants_idx = split
        plans[s] = plants_idx
        slide_steps[s] = steps  # index k: the swing after plant k was a slide in the source
    # a foot may only step where the other foot holds the floor (turn, standing, other)
    if kind in ("turn", "standing", "other"):
        for s in SIDES:
            o = "R" if s == "L" else "L"
            for k in sorted(slide_steps[s], reverse=True):
                pa, pb = plans[s][k], plans[s][k + 1]
                ta, tb_ = pa[1], pb[0]
                held = all(any(x[0] <= i <= x[1] for x in plans[o]) for i in range(ta + 1, tb_))
                if not held:
                    plans[s][k] = [pa[0], pb[1]]
                    del plans[s][k + 1]
                    slide_steps[s] = {j if j < k else j - 1 for j in slide_steps[s] if j != k}
                    pivot_plants[s] = {j if j < k + 1 else j - 1 for j in pivot_plants[s] if j != k + 1}
    # a turn's boot that the source slides while the other foot is off the floor (it can't step there): it slides
    # with the source (TURN_SKID). A pivot (the other foot in the air throughout) slides whole; another plant is
    # held until the source boot starts sliding in those frames, then slides on from the held boot
    if kind == "turn" and PARAMS.get("TURN_SKID"):
        skid_min = PARAMS["TURN_SKID_MIN_FINAL"] / k_final
        for s in SIDES:
            o = "R" if s == "L" else "L"
            ball = clip.side[s]["ball"]
            new_p, new_piv, new_sl = [], set(), set()
            for k, (a, b) in enumerate(plans[s]):
                piv = k in pivot_plants[s]
                if b - a < 2:
                    if piv:
                        new_piv.add(len(new_p))
                    new_p.append([a, b])
                    continue
                sp = [(ball[min(b, i + 1)].xy - ball[i].xy).length / dt for i in range(a, b + 1)]
                if piv:
                    if sum(sp[:-1]) * dt > skid_min:
                        new_sl.add(len(new_p))
                    new_piv.add(len(new_p))
                    new_p.append([a, b])
                    continue
                off_o = [not any(x[0] <= i <= x[1] for x in plans[o]) for i in range(a, b + 1)]
                k0 = next((j for j in range(len(sp) - 2) if off_o[j] and sp[j] > v_slide and sp[j + 1] > v_slide),
                          None)
                if k0 is None or sum(sp[k0:-1]) * dt <= skid_min:
                    new_p.append([a, b])
                    continue
                i0 = a + k0
                # it slides on while the source boot does (and a key after), then stands again where it stopped
                k1 = k0
                while k1 + 1 < len(sp) - 1 and (sp[k1 + 1] > v_slide
                                                or (k1 + 2 < len(sp) - 1 and sp[k1 + 2] > v_slide)):
                    k1 += 1
                i1 = min(b, a + k1 + 1)
                if b - i1 < 3:
                    i1 = b
                if i0 - a >= 3:
                    new_p.append([a, i0 - 1])
                else:
                    i0 = a
                if log:
                    log(f"FEET   {clip.name}: {s} "
                        + (f"held at frames {times[a]:g}-{times[i0 - 1]:g}, then slides" if i0 > a else
                           f"touches down at frame {times[a]:g} and slides")
                        + f" with the source to frame {times[i1]:g}"
                        f" ({1000 * sum(sp[i0 - a:i1 - a]) * dt * k_final:.0f} mm)"
                        f" while the other foot is off the floor (TURN_SKID)"
                        + (f", then stands from frame {times[i1 + 1]:g}" if i1 < b else ""))
                new_sl.add(len(new_p))
                new_p.append([i0, i1])
                if i1 < b:
                    new_p.append([i1 + 1, b])
            # steps keep their place after the plant they follow
            moved = {}
            j = 0
            for k, (a, b) in enumerate(plans[s]):
                while j < len(new_p) and new_p[j][1] != b:
                    j += 1
                moved[k] = j
            slide_steps[s] = {moved[k] for k in slide_steps[s] if k in moved}
            plans[s], pivot_plants[s], sliding_idx[s] = new_p, new_piv, new_sl
            if log:
                for k in sorted(new_sl):
                    if k in new_piv:
                        a, b = new_p[k]
                        log(f"FEET   {clip.name}: {s} pivot at frames {times[a]:g}-{times[b]:g} slides with the source "
                            f"while the other foot is in the air (TURN_SKID)")
    # standing: a foot that only shuffles (several contacts, its boot never lifting more than STAND_PIN_LIFT and
    # off the floor less than STAND_PIN_AIR of the clip) is pinned for the whole clip where it stood longest,
    # flat and still (the spec: standing feet stay flat and still; weight shifts happen in the knees and hips);
    # its leg takes up the body's motion
    pin_src = {}
    if kind == "standing":
        lift_max = PARAMS["STAND_PIN_LIFT_FINAL"] / k_final
        for s in SIDES:
            runs_s = plans[s]
            if len(runs_s) < 2 or any(b < a for a, b in runs_s):
                continue
            on = set(i for a, b in runs_s for i in range(a, b + 1))
            off = [i for i in range(n) if i not in on]
            lift = max((clip.side[s]["low"][i] for i in off), default=0.0)
            if len(off) >= PARAMS["STAND_PIN_AIR"] * n or lift > lift_max:
                continue
            pin_src[s] = max(runs_s, key=lambda r: r[1] - r[0])
            if log:
                log(f"FEET   {clip.name}: {s} pinned for the whole clip where it stood longest (frames "
                    f"{times[pin_src[s][0]]:g}-{times[pin_src[s][1]]:g}): its {len(runs_s)} contacts were shuffles "
                    f"(its boot lifts at most {1000 * lift * k_final:.0f} mm, off the floor {100 * len(off) / n:.0f}% "
                    f"of the clip)")
            plans[s] = [[0, n - 1]]
            slide_steps[s] = set()
    knee_led = {s: set() for s in SIDES}
    if kind == "turn" and PARAMS.get("TURN_KNEE_LEAD"):
        knee_led = _turn_knee_lead(rig, clip, orig, plans, pivot_plants, sliding_idx, log)
    timelines = {}
    info = {"plants": {}, "kind": kind}
    if pin_src:
        info["pinned_whole_clip"] = sorted(pin_src)
    if climb is not None:
        info["travel"] = climb["travel"]
        info["ledge_z"] = climb["ledge_z"]
        info["leap"] = times[climb["leap"]] if climb["leap"] < n else None
    plants_by = {}
    for s in SIDES:
        d = clip.side[s]
        tr = orig[s]
        plants = []
        medc = []
        for a, b in plans[s]:
            idx = list(range(a, b + 1)) if b >= a else list(range(a, n)) + list(range(0, b + 1))
            if s in pin_src:
                idx = list(range(pin_src[s][0], pin_src[s][1] + 1))
            balls = [d["ball"][i].xy for i in idx]
            medc.append(Vector((median([x.x for x in balls]), median([x.y for x in balls]))))
        for k, (a, b) in enumerate(plans[s]):
            idx = list(range(a, b + 1)) if b >= a else list(range(a, n)) + list(range(0, b + 1))
            idx_c = list(range(pin_src[s][0], pin_src[s][1] + 1)) if s in pin_src else idx
            c = medc[k].copy()
            ext_jump = None  # a jump takeoff held until the source's toe leaves: (its contact test's end, the new)
            yaws = [d["yaw"][i] for i in idx_c]
            psi = circ_median(yaws)
            ta, tb_ = times[a], times[b]
            if b < a:
                tb_ = times[b] + (clip.t1 - clip.t0)
            if not periodic:
                prev_end = plants[-1].t_b if plants else None
                low_ok = PARAMS["JUMP_LAND_LOW_FINAL"] / k_final
                if a > 0:
                    if kind == "jump":
                        f_lo = float(math.floor(ta + 1e-6))
                        # the frame before the first contact key, if the original foot is (nearly) down there
                        ta = f_lo if tr["low"].at(f_lo) <= low_ok else float(math.ceil(ta - 1e-6))
                    else:
                        ta = float(round(ta))
                    if prev_end is not None and ta < prev_end + 1.0:
                        ta = float(math.ceil(prev_end + 1.0 - 1e-6))
                if b < n - 1:
                    if kind == "jump":
                        f_hi = float(math.ceil(tb_ - 1e-6))
                        # the frame after the last contact key, if the original foot is (nearly) down there
                        tb_ = f_hi if tr["low"].at(f_hi) <= low_ok else float(math.floor(tb_ + 1e-6))
                        if PARAMS.get("JUMP_TAKEOFF_SOURCE"):
                            # 1.5: the toe stays down until the source's toe leaves: its tip stays more than
                            # JUMP_TOE_LEAVE_FINAL above its level on the contact from the next frame on
                            tip = [d["tip"][i].z - rig.floor for i in idx]
                            lvl = median(sorted(tip)[: max(1, len(tip) // 2)])
                            up = PARAMS["JUMP_TOE_LEAVE_FINAL"] / k_final
                            nxt_a = plans[s][k + 1][0] if k + 1 < len(plans[s]) else n
                            i_tb = int(round((tb_ - clip.t0) / dt))
                            j = i_tb
                            while j + 1 < min(n, nxt_a) and d["tip"][j + 1].z - rig.floor - lvl <= up:
                                j += 1
                            if j > i_tb:
                                ev_tl = (tb_, times[j])
                                ext_jump = (tb_, float(times[j]))
                                tb_ = float(times[j])
                                if log:
                                    log(f"FEET   {clip.name}: {s} contact {k} ends at frame {tb_:g} (JUMP_TAKEOFF_SOURCE: "
                                        f"the source's toe leaves after it; its contact test said {ev_tl[0]:g})")
                    else:
                        tb_ = float(round(tb_))
                    tb_ = min(tb_, float(math.floor(times[-1] + 1e-6)))
                if tb_ < ta + 1.0:
                    ta, tb_ = times[a], times[b]
            psifun = pfun = qfun = None
            pkind = "flat"
            ev = {"start": ta, "end": tb_}
            yaw_u = [psi + wrap_pi(y - psi) for y in yaws]
            if k in pivot_plants[s]:
                nb = []
                if k > 0:
                    nb.append((medc[k - 1], times[a] - times[plans[s][k - 1][1]]))
                if k < len(plans[s]) - 1:
                    nb.append((medc[k + 1], times[plans[s][k + 1][0]] - times[b]))
                c = _pivot_center(rig, clip, s, idx, yaw_u, nb)
                medc[k] = c.copy()
            if kind == "turn" and max(yaw_u) - min(yaw_u) > math.radians(12.0):
                psifun, pfun, ev2 = _pivot_profile(clip, idx, yaw_u, ta, tb_,
                                                   landing=(k > 0 or a > 0), leaving=(k < len(plans[s]) - 1))
                ev.update(ev2)
                pkind = "pivot"
            if kind == "jump":
                pfun, qfun, ev2 = _jump_profile(clip, s, a, b, k, len(plans[s]), times, tr, ta, tb_)
                ev.update(ev2)
                pkind = "jump"
            if kind in ("fall", "turn") and k in sliding_idx[s]:
                # slides with the source: the anchor follows the source's ball point and heading from where the
                # held part let go (or from the source, when the whole contact slides), level on the floor; a
                # turn's sliding pivot keeps its pivot's heading and heel (TURN_SKID)
                tb_ball, tr_yaw = tr["ball"], tr["yaw"]
                prev = plants[-1] if plants and plants[-1].t_b >= ta - 1.5 * dt - 1e-6 else None
                if prev is not None:
                    # from the held boot: its speed eased in from 0 to the source's (FALL_SLIDE_EASE_S)
                    t_rel = prev.t_b
                    c = prev.c_xy + prev.shift(prev.t_b)
                    psi0 = prev.psifun(prev.t_b) if prev.psifun else prev.psi
                else:
                    t_rel = ta
                    c = tb_ball.at(ta).xy
                    psi0 = tr_yaw.at(ta)
                ease_f = PARAMS.get("FALL_SLIDE_EASE_S", 0.0) * fps if prev is not None else 0.0
                x_cap = PARAMS.get("FALL_SLIDE_CATCH_X")
                if kind == "turn" and PARAMS.get("TURN_ROOT"):
                    # TURN_ROOT (1.5): the slide only measures the source's skid, which becomes root motion
                    # (_turn_root): the source ball point's own moves from the held boot on, no ease, no catch-up
                    ease_f, x_cap = 0.0, None
                if prev is not None and x_cap:
                    # it catches up with the source's boot (from the held boot, straight toward it)
                    disp_e, yaw_e, wf = _catch_follow(
                        tb_ball, tr_yaw, c, psi0, t_rel, tb_, x_cap,
                        PARAMS.get("FALL_SLIDE_CATCH_ACC", 10.0) / k_final / fps ** 2,
                        PARAMS.get("FALL_SLIDE_CATCH_VMIN", 0.2) / k_final / fps)
                    if wf["caught"] is not None:
                        ev["caught_up"] = round(wf["caught"], 2)  # the frame it is back with the source's boot
                    if log:
                        cu = (f"caught up at frame {wf['caught']:.2f}" if wf["caught"] is not None else
                              f"{1000 * wf['gap_end_raw'] * k_final:.0f} mm short of the source at its end")
                        log(f"FEET   {clip.name}: {s} slide from the held boot (frame {t_rel:g}, "
                            f"{1000 * wf['gap0_raw'] * k_final:.0f} mm from the source's) {cu}, the boot at most "
                            f"{wf['speed_x_peak']:.2f}x the source's speed")
                else:
                    disp_e, yaw_e = _eased_follow(tb_ball, tr_yaw, t_rel, tb_, ease_f)
                # it rolls with the source (a boot tipping back onto its heel as the body falls), small tilts
                # flattened; from where the held part let go, the roll starts level
                ts_ = [times[i] for i in idx]
                if pkind == "pivot" and prev is None:
                    psi_f = psifun  # a turn's sliding pivot: its own heading and heel-up profile
                else:
                    pv = [_snap_pitch(x, 40.0) for x in _gauss([d["pitch"][i] for i in idx], 1.0, False)]
                    pfun = _pchip(ts_, pv) if len(ts_) >= 2 else (lambda t, v=pv[0]: v)
                    psi_f = lambda t, p0=psi0, ye=yaw_e: p0 + ye(t)
                pl = _Plant(rig, s, ta, tb_, c, psi0, t_ref=t_rel, pfun=pfun, psifun=psi_f, events=ev, kind="slide")
                pl.disp = disp_e
                pl.sliding = True
                pl.from_hold = prev is not None
                ev["slide_ease_frames"] = round(ease_f, 2)
                plants.append(pl)
                continue
            if climb is not None:
                # the source's own roll (heel strike, flat, heel off; on the ball at a ledge's edge), small tilts
                # flattened, the toes held to what they can bend
                ts_ = [times[i] for i in idx]
                pv = [_snap_pitch(x) for x in _gauss([d["pitch"][i] for i in idx], 1.0, False)]
                pfun = _pchip(ts_, pv) if len(ts_) >= 2 else (lambda t, v=pv[0]: v)
                ledge = a >= climb["leap"]
                pkind = "ledge" if ledge else "roll"
                pl = _Plant(rig, s, ta, tb_, c, psi, pfun=pfun, events=ev, kind=pkind)
                _roll_events(pl)  # heel_strike, foot_flat, heel_off, toe_off (or on_ball) from its own roll
                if ledge:
                    pl.z = climb["ledge_z"]
                if climb["travel"] is not None:
                    trk = climb["travel"]
                    pl.disp = lambda t, trk=trk: -trk.at(t)
                    xs = [d["ball"][i].xy + trk.at(times[i]) for i in idx]
                    pl.c_xy = Vector((median([v.x for v in xs]), median([v.y for v in xs]))) - trk.at(pl.t_ref)
                plants.append(pl)
                continue
            prev = plants[-1] if plants and plants[-1].sliding and plants[-1].t_b >= ta - 1.5 * dt - 1e-6 else None
            if prev is not None and psifun is None:
                # it stands where the slide before it stopped (TURN_SKID), turned as it was
                c = prev.c_xy + prev.shift(prev.t_b)
                psi = prev.psifun(prev.t_b) if prev.psifun else prev.psi
            raised = None
            if kind == "standing" and PARAMS.get("STAND_HEEL_RAISE") and pfun is None and s not in pin_src:
                # the source's heel raise, the ball still (R6); not on a boot pinned for its shuffles, whose
                # source boot leaves the floor (its pitch there is a step's, not a raise: greet_01)
                raised = _stand_heel_raise(clip, s, idx)
                if raised is not None:
                    pfun = raised
            plants.append(_Plant(rig, s, ta, tb_, c, psi, pfun=pfun, qfun=qfun, psifun=psifun, events=ev, kind=pkind))
            if raised is not None:
                plants[-1].heel_raise = True
                if log:
                    ts_r = [times[i] for i in idx]
                    up_n = sum(1 for t in ts_r if raised(t) < -math.radians(0.25))
                    log(f"FEET   {clip.name}: {s} contact {k} keeps the source's heel raise (STAND_HEEL_RAISE): the "
                        f"heel up on {up_n} of {len(ts_r)} keys, at most {-math.degrees(min(raised(t) for t in ts_r)):.1f} "
                        f"deg, about the ball joint")
            if ext_jump is not None:
                plants[-1].ext_jump = (ext_jump[0], a, b, k, len(plans[s]))  # for the toe-off knee guard
        for k, pl in enumerate(plants):
            pl.knee_led = k in knee_led.get(s, ())  # TURN_ROOT: its boot turns with its knee (_turn_knee_lead)
        plants_by[s] = plants
    if kind == "jump" and PARAMS.get("JUMP_TOE_KNEE_GUARD"):
        _jump_knee_guard(rig, clip, plants_by, orig, log)
    # a turn's boots planted in the world: the source's skid becomes root motion (TURN_ROOT)
    trk = None
    if kind == "turn" and PARAMS.get("TURN_ROOT"):
        trk = _turn_root(rig, clip, k_final, plants_by, slide_steps, orig, log)
        if trk is not None:
            info["travel"] = trk
    Sw = _Swing if trk is None else (lambda *a, **kw: _WorldSwing(*a, trk=trk, rig=rig, **kw))
    for s in SIDES:
        plants = plants_by[s]
        # a plant that ends in a step, while the body moves away from it, rolls onto the ball before it lifts
        if kind in ("turn", "standing", "other"):
            leg = rig.legs[s]
            thigh = _Track(clip.t0, clip.dt, [M[leg.thigh].translation.copy() for M in clip.M], False, "v")
            for j, pl in enumerate(plants):
                if trk is not None and j + 1 < len(plants) and plants[j + 1].t_a <= pl.t_b + 1.5 * dt + 1e-6:
                    continue  # TURN_ROOT: its stance goes on (no step), its heel stays down
                if pl.t_b < times[-1] - 1e-6 and not pl.sliding:
                    _leave_roll(rig, clip, s, pl, thigh, short=kind in ("standing", "other"))
        # standing: keep the two boots apart (checked below, after both sides are planned)
        swings = []
        fade = 6.0 * dt

        def fade_for(pl, t):
            """Open swings fade the plant's pose into the original's; in falls (where the original foot may
            have slid far from the held plant) slowly enough that the foot moves no faster than FALL_CATCH."""
            if kind != "fall":
                return fade
            gap = (pl.pose(t)[0] - orig[s]["A"].at(t)).length
            rel = PARAMS.get("FALL_SLIDE_RELEASE_S", 0.0) * fps if getattr(pl, "sliding", False) else 0.0
            # a smoothstep's top speed is 1.5 times its mean: FALL_CATCH is the top speed
            return max(fade, rel, 1.5 * gap / (PARAMS["FALL_CATCH_FINAL"] / k_final / fps))
        if plants:
            if plants[0].t_a > times[0] + 1e-6:
                swings.append(Sw(s, times[0], plants[0].t_a, None, plants[0], orig,
                                     fade=fade_for(plants[0], plants[0].t_a)))
            for k in range(len(plants) - 1):
                pa, pb = plants[k], plants[k + 1]
                if climb is not None and (pa.z != pb.z or pa.t_b < times[min(climb["leap"], n - 1)] < pb.t_a):
                    # a climb's floor and ledge plants are joined by the wall phase, which keeps the source: the
                    # foot leaves one and lands on the other over at most 8 frames each, free in between
                    L_ = min(0.5 * (pb.t_a - pa.t_b), 8.0 * dt)
                    swings.append(Sw(s, pa.t_b, pa.t_b + L_, pa, None, orig, fade=min(fade, L_)))
                    swings.append(Sw(s, pb.t_a - L_, pb.t_a, None, pb, orig, fade=min(fade, L_)))
                    continue
                lift = 0.0
                if k in slide_steps[s]:
                    if trk is not None:
                        # a turn's step: how far the boot moves over the floor (its plants stand still in the world)
                        dist = ((pb.c_xy + trk.at(pb.t_ref)) - (pa.c_xy + trk.at(pa.t_ref))).length
                    else:
                        dist = (pb.c_xy - pa.c_xy).length
                    lift = _clamp(PARAMS["STEP_LIFT_RATIO"] * dist, rig.u(PARAMS["STEP_LIFT_MIN"]),
                                  rig.u(PARAMS["STEP_LIFT_MAX"]))
                    # a quick step lifts less: its rise and fall never accelerate faster than STEP_LIFT_ACC_FINAL
                    T_s = (pb.t_a - pa.t_b) / fps
                    lift = min(lift, PARAMS["STEP_LIFT_ACC_FINAL"] / k_final * T_s * T_s / (2.0 * math.pi ** 2))
                hold = None
                if kind == "jump" and PARAMS.get("JUMP_HOLD_S"):
                    hold = (PARAMS["JUMP_HOLD_S"] * fps, PARAMS["JUMP_HOLD_S"] * fps)
                swings.append(Sw(s, pa.t_b, pb.t_a, pa, pb, orig, lift=lift, hold=hold))
            if plants[-1].t_b < times[-1] - 1e-6:
                hold = (PARAMS["JUMP_HOLD_S"] * fps, 0.0) if kind == "jump" and PARAMS.get("JUMP_HOLD_S") else None
                swings.append(Sw(s, plants[-1].t_b, times[-1], plants[-1], None, orig,
                                     fade=fade_for(plants[-1], plants[-1].t_b), hold=hold))
        timelines[s] = _Timeline(plants, swings, (clip.t1 - clip.t0) if periodic else None, clip.t0, orig, s)
        if trk is not None and log:
            for sw in swings:
                if getattr(sw, "retime", None):
                    log(f"FEET   {clip.name}: {s} swing {sw.t_a:g}-{sw.t_b:g} timed in the world (TURN_ROOT): "
                        f"{sw.retime['path_mm']:.0f} mm of path, {sw.retime['speedup']:.2f}x the source's speed "
                        f"between its ends" + (f", its end caps raised {sw.retime['caps_x']:.2f}x"
                                               if sw.retime['caps_x'] > 1.0 else ""))
        info["plants"][s] = [dict(start=p.t_a, end=p.t_b, kind=p.kind, ball=(p.c_xy.x, p.c_xy.y),
                                  yaw=math.degrees(p.psi),
                                  **{k: v for k, v in p.events.items() if k not in ("start", "end")})
                             for p in plants]
        info.setdefault("slide_steps", {})[s] = sorted(slide_steps[s])
    if kind == "standing":
        _separate_boots(rig, timelines, clip, log)
    info["orig"] = orig
    return timelines, info


def _roll_events(pl, thr_deg=0.25, steps=96):
    """A contact that rolls with the source's own pitch (a climb's): its events from its pitch profile, as cycle
    contacts have them, so an engine knows what to lock (kit-notes section 5, step 3): heel_strike (it lands
    toe up), foot_flat (first at its flattest, within thr_deg: a sole resting on a ledge may keep a small tilt),
    heel_off (from where the heel stays up past that to the end), toe_off (its end; the toes stay flat, so it has
    no toe pivot). A contact whose heel never comes down is on_ball (heel_off at its start). The heel's own lift
    from an ankle cap is read on the baked clip (_fit_heel_off)."""
    thr = math.radians(thr_deg)
    ts = [pl.t_a + (pl.t_b - pl.t_a) * j / steps for j in range(steps + 1)]
    ps = [pl.pfun(x) for x in ts]
    ev = pl.events
    if all(x < -thr for x in ps):
        pl.on_ball = True
        ev["heel_off"] = round(pl.t_a, 3)
        ev["toe_off"] = round(pl.t_b, 3)
        return
    flat = min(ps, key=abs)  # the boot at its flattest
    if ps[0] > flat + thr:
        ev["heel_strike"] = round(pl.t_a, 3)
    ff = next((x for x, p in zip(ts, ps) if abs(p - flat) <= thr), pl.t_a)
    ev["foot_flat"] = round(ff, 3)
    ho = None
    if ps[-1] < flat - thr:
        j = len(ps) - 1
        while j > 0 and ps[j - 1] < flat - thr:
            j -= 1
        if ts[j] > ff:
            ho = ts[j]
            ev["heel_off"] = round(ho, 3)
    ev["toe_off"] = round(pl.t_b, 3)
    # flat from foot_flat to heel_off: the source's small rocking there (its heel rose 2-4 mm mid-stance in the
    # climb's run-up) is taken out, eased over 2 frames at each end, so the heel stays down until it leaves
    t1 = ho if ho is not None else pl.t_b
    if t1 - ff > 4.0:
        base = pl.pfun

        def pfun(x, base=base, a=ff, b=t1, f0=flat):
            w = 1.0 - smoothstep((x - a) / 2.0) * smoothstep((b - x) / 2.0)
            return f0 + (base(x) - f0) * w
        pl.pfun = pfun


def _snap_pitch(p, up=30.0):
    """A climb's or a fall slide's contact pitch (radians) from the source's: small tilts flattened (the sole
    lies flat on its surface), never pointing down further than the toes can bend (TOE_BEND_MAX), nor up more
    than up degrees."""
    p = p * smoothstep((math.degrees(abs(p)) - 2.0) / 4.0)
    return _clamp(p, -math.radians(PARAMS["TOE_BEND_MAX"]), math.radians(up))


def _stand_heel_raise(clip, s, idx, thr_deg=0.25):
    """STAND_HEEL_RAISE (1.5, review-4 gait-r2-3, ruling R6): a standing contact's pitch over its keys idx from the
    corrected source's where that lifts the heel (smoothed over a key; tilts under 2-6 deg flattened as _snap_pitch
    does; toes-up tilts kept flat). With the toes flat (stance_matrices, p < 0, q = 0) the boot turns about its
    ball joint, so the ball stays where the plant stands. Returns the pitch function, or None when the source
    never lifts this boot's heel past thr_deg there (the boot then stands flat, as before)."""
    d = clip.side[s]
    period = clip.t1 - clip.t0
    ts, ks = [], []
    for j, i in enumerate(idx):
        t = clip.times[i] + (period if j > 0 and i < idx[0] else 0.0)  # a contact across a loop's seam
        if ts and t <= ts[-1] + 1e-9:
            continue  # a closed loop's last key repeats its first
        ts.append(t)
        ks.append(i)
    if len(ts) < 2:
        return None
    pv = [min(0.0, _snap_pitch(x)) for x in _gauss([d["pitch"][i] for i in ks], 1.0, False)]
    if all(x > -math.radians(thr_deg) for x in pv):
        return None
    return _pchip(ts, pv)


def _turn_knee_lead(rig, clip, orig, plans, pivot_plants, sliding_idx, log=None):
    """TURN_KNEE_LEAD (1.4): a turn's boots turn with their knees where the source's knee leads its boot by more
    than KNEE_FOOT_LIMIT (the knee's facing as the checker reads it, the bend plane's floor heading, against the
    boot's heading as the knee rule reads it), on swing keys and on slides only (a held plant or a pivot keeps
    its own heading): the boot's turn is the lead past the limit, faded where the knee is bent less than 10-20
    deg or the boot tilts past 45-60 deg, smoothed over time (sigma 1.5 keys), and laid into the corrected
    source's tracks (orig: the foot and toes turned about the vertical through the ankle, the ball, heel and toe
    points with them), so the swings and slides built on them turn the boot and the knee keeps the source's own
    facing. Changes orig in place.

    With TURN_ROOT (1.5) every contact stands still in the world, so a boot can follow its knee only by turning on
    its ball: the plant a boot leaves from (not a pivot of the source's own) turns from its own heading at its
    first key to the whole lead at its last (the lead less its first value, that value eased out over the plant),
    when that passes 12 deg (_turn_root makes it a pivot: the heel up while it turns), so the boot leaves turned
    with its knee; after the lift the lead it left with eases out over SWING_ROT_FADE_S (the swing hands the boot
    back to the source's heading), and every other plant and swing gets none (the source's own lead kept on the
    swings rolled the ankle 38-41 deg against the calf, where the corrected source rolls it 9 at most). The knee rule held the knee to a boot that stood still while the source's body turned over
    it (the knee 55-64 deg off its boot in the source), so after the lift the knee whipped round at 2.0-2.3x the
    source's speed (review-3 gait-r2-2), and the lead on the swings alone rolled Rafi's L ankle 41.9 deg against
    the calf. Returns {side: indices of the plans that got a lead}."""
    lim = math.radians(PARAMS["KNEE_FOOT_LIMIT"])
    n = clip.n
    root = bool(PARAMS.get("TURN_ROOT"))
    led = {s: set() for s in SIDES}
    for s in SIDES:
        leg = rig.legs[s]
        d = clip.side[s]
        mask = [1.0] * n
        for k, (a, b) in enumerate(plans[s]):
            if b < a or root:
                continue
            if k in pivot_plants[s] or k not in sliding_idx[s]:
                for i in range(a, b + 1):
                    mask[i] = 0.0
        raw = []
        for i in range(n):
            M = clip.M[i]
            H, K, A = M[leg.thigh].translation, M[leg.calf].translation, M[leg.foot].translation
            u1, u2 = (K - H), (A - K)
            if mask[i] <= 0.0 or u1.length < 1e-9 or u2.length < 1e-9:
                raw.append(0.0)
                continue
            u1.normalize()
            u2.normalize()
            nrm = u1.cross(u2)
            bend = math.degrees(math.acos(_clamp(u1.dot(u2), -1.0, 1.0)))
            f = nrm.cross(UP)
            hd = _knee_heading(rig, s, d["Rf"][i])
            if nrm.length < 1e-6 or Vector((f.x, f.y)).length < 1e-6 or Vector((hd.x, hd.y)).length < 1e-6:
                raw.append(0.0)
                continue
            G = d["Rf"][i] @ leg.restq[leg.foot].inverted()
            h = G @ rig.geo[s]["heading"]
            tilt = math.degrees(math.asin(_clamp(abs(h.z) / max(h.length, 1e-9), 0.0, 1.0)))
            lead = wrap_pi(math.atan2(f.y, f.x) - math.atan2(hd.y, hd.x))
            ex = lead - _clamp(lead, -lim, lim)
            raw.append(ex * smoothstep((bend - 10.0) / 10.0) * (1.0 - smoothstep((tilt - 45.0) / 15.0)))
        if max(abs(x) for x in raw) < math.radians(0.5):
            continue
        if root:
            sm = _gauss(raw, 1.5, False)
            ext = [0.0] * n
            pls = [(k, a, b) for k, (a, b) in enumerate(plans[s]) if b >= a]
            for j, (k, a, b) in enumerate(pls):
                nxt = pls[j + 1] if j + 1 < len(pls) else None
                departs = b < n - 1 and (nxt is None or nxt[1] > b + 1)
                if not departs or k in pivot_plants[s]:
                    continue
                # from none at its first key (the boot stands at its own heading) to the whole lead at its last
                # (it leaves turned with its knee, so the knee needn't catch up after the lift)
                rel = [sm[i] - sm[a] * (1.0 - smoothstep((i - a) / max(b - a, 1))) for i in range(a, b + 1)]
                if max(abs(x) for x in rel) <= math.radians(12.0):
                    continue
                for i in range(a, b + 1):
                    ext[i] = rel[i - a]
                led[s].add(k)
                # after the lift the lead it left with eases out over SWING_ROT_FADE_S, so the swing takes the boot
                # back to the source's heading without a jump (ended at its plant, the source's tracks jumped 41 deg
                # in a frame and the swing turned the boot back 26 deg before it whipped on at 36 deg a frame)
                c = nxt[1] if nxt is not None else n
                kap = PARAMS.get("TURN_LEAD_FADE")
                if kap is None:
                    F = max(1.0, PARAMS["SWING_ROT_FADE_S"] * _fps() / clip.dt)
                    for i in range(b + 1, c):
                        ext[i] = rel[-1] * (1.0 - smoothstep((i - b) / F))
                else:
                    # 1.6 (review-5 integ-r5-8): the lead fades only as the source's boot turns the same way, by at
                    # most kap of that turn a key (none on the first key after the lift: the boot leaves without
                    # turning), so the boot's heading (the source's plus the lead) moves one way; whatever is left
                    # by the next plant the swing's own blend takes in
                    e = rel[-1]
                    sg = 1.0 if e > 0.0 else -1.0
                    ys = orig[s]["yaw"].v
                    for i in range(b + 1, c):
                        d_src = sg * wrap_pi(ys[i] - ys[i - 1])
                        if i > b + 1:
                            e = sg * max(0.0, sg * e - kap * max(0.0, d_src))
                        else:
                            e = sg * max(0.0, sg * e - d_src)  # held: the lead takes the source's whole turn
                        ext[i] = e
            if not led[s]:
                continue
        else:
            ext = [x * m for x, m in zip(_gauss(raw, 1.5, False), mask)]
        tr = orig[s]
        vals = {key: list(tr[key].v) for key in ("Rf", "Rt", "yaw", "ball", "heel", "tip")}
        for i in range(n):
            e = ext[i]
            if abs(e) < 1e-6:
                continue
            q = Quaternion(UP, e)
            A = tr["A"].v[i]
            vals["Rf"][i] = (q @ vals["Rf"][i]).normalized()
            vals["Rt"][i] = (q @ vals["Rt"][i]).normalized()
            vals["yaw"][i] = vals["yaw"][i] + e
            for key in ("ball", "heel", "tip"):
                vals[key][i] = A + q @ (vals[key][i] - A)
        for key, v in vals.items():
            old_t = tr[key]
            tr[key] = _Track(old_t.t0, old_t.dt, v, old_t.periodic, old_t.kind)
        if log:
            j = max(range(n), key=lambda i: abs(ext[i]))
            keys = [clip.times[i] for i in range(n) if abs(ext[i]) >= math.radians(1.0)]
            log(f"FEET   {clip.name}: {s} boot turns with its knee (TURN_KNEE_LEAD) over frames "
                f"{keys[0]:g}-{keys[-1]:g}, at most {math.degrees(ext[j]):+.0f} deg (frame {clip.times[j]:g})"
                + (" on the plant it leaves from (TURN_ROOT: a pivot on its ball)" if root else "")
                if keys else f"FEET   {clip.name}: {s} boot turns with its knee by under 1 deg")
    return led


def _eased_follow(ball_tr, yaw_tr, t0, t1, ease):
    """A slide's path: the source ball point's moves and turns from t0 on, their speed eased in from 0 over
    `ease` frames (smoothstep), held after t1. Returns (disp(t) -> 2D Vector since t0, yaw(t) -> radians since
    t0), both 0 at t0."""
    h = 0.25
    N = max(1, int(math.ceil((t1 - t0) / h)))
    d, y = [Vector((0.0, 0.0))], [0.0]
    for k in range(N):
        ta_, tb_ = t0 + k * h, min(t1, t0 + (k + 1) * h)
        w = smoothstep(((0.5 * (ta_ + tb_)) - t0) / ease) if ease > 1e-6 else 1.0
        d.append(d[-1] + (ball_tr.at(tb_).xy - ball_tr.at(ta_).xy) * w)
        y.append(y[-1] + wrap_pi(yaw_tr.at(tb_) - yaw_tr.at(ta_)) * w)

    def at(vals, t):
        if t <= t0:
            return vals[0]
        x = (t - t0) / h
        j = int(math.floor(x))
        if j >= N:
            return vals[-1]
        f = x - j
        return vals[j] * (1.0 - f) + vals[j + 1] * f
    return (lambda t: at(d, t).copy()), (lambda t: at(y, t))


def _catch_follow(ball_tr, yaw_tr, c0, psi0, t0, t1, x_cap, acc, v_min):
    """A fall's slide that starts from a held boot and catches up with the source (1.4). The boot moves from
    where it was held straight toward the source's ball point as that slides on, boot(t) = c0 + w(t) (src(t) -
    c0), and its heading likewise from the held one to the source's, until w = 1: caught up, on the source's
    path at its speed, turning with it. w rises from rest as fast as the boot may move: at most x_cap times the
    source's own speed (x_cap * v_min where the source is nearly still), its speed over the source's rising by
    at most acc (raw per frame^2) and braking at that rate to the source's speed as it arrives, so it never
    lurches. Held boots used to slide at the source's speed from where they were held, so they trailed its path
    by up to 190 mm through the fall (the knees folded into a squat) and closed the gap only after lifting off,
    at twice the source's speed just above the floor (review-3 gait-r3-2, ground-20); a replay of the source's
    own path from the held boot (tried first) retraced its glide under the hips and still folded the knees 20-28
    deg past the source's. Returns (disp(t) -> 2D Vector since t0, yaw(t) -> radians since t0, info)."""
    h = 0.25
    N = max(1, int(math.ceil((t1 - t0) / h)))
    ws, w, e, t_catch, x_peak = [0.0], 0.0, 0.0, None, 0.0
    for k in range(N):
        ta_ = t0 + k * h
        tb_ = min(t1, ta_ + h)
        if w < 1.0 - 1e-9:
            tm = 0.5 * (ta_ + tb_)
            sv = ball_tr.vel(tm).xy
            g = ball_tr.at(tm).xy - c0
            gl = g.length
            if gl < 1e-9:
                w = 1.0
            else:
                vmax = x_cap * max(sv.length, v_min)
                # the largest rate u >= 0 with |w sv + u g| <= vmax: the boot's own speed held to the cap
                qa, qb, qc = gl * gl, 2.0 * w * sv.dot(g), w * w * sv.length_squared - vmax * vmax
                disc = qb * qb - 4.0 * qa * qc
                u_max = max(0.0, (-qb + math.sqrt(disc)) / (2.0 * qa)) if disc >= 0.0 else 0.0
                e = max(0.0, min(u_max * gl, e + acc * (tb_ - ta_), math.sqrt(2.0 * acc * (1.0 - w) * gl)))
                w = min(1.0, w + e / gl * (tb_ - ta_))
                if sv.length > 1e-9:
                    x_peak = max(x_peak, (sv * w + g * (e / gl)).length / sv.length)
            if w >= 1.0 - 1e-9:
                w, t_catch = 1.0, tb_
        ws.append(w)
    # the heading's difference to the source's on the same grid, unwrapped
    dy = [wrap_pi(yaw_tr.at(min(t1, t0 + k * h)) - psi0) for k in range(N + 1)]
    for k in range(1, N + 1):
        dy[k] = dy[k - 1] + wrap_pi(dy[k] - dy[k - 1])

    def at(vals, t):
        if t <= t0:
            return vals[0]
        x = (t - t0) / h
        j = int(math.floor(x))
        if j >= N:
            return vals[-1]
        f = x - j
        return vals[j] * (1.0 - f) + vals[j + 1] * f

    def disp(t):
        return (ball_tr.at(min(t, t1)).xy - c0) * at(ws, t)

    def yaw(t):
        return at(dy, t) * at(ws, t)
    info = dict(caught=t_catch, speed_x_peak=x_peak,
                gap_end_raw=(1.0 - ws[-1]) * (ball_tr.at(t1).xy - c0).length,
                gap0_raw=(ball_tr.at(t0).xy - c0).length)
    return disp, yaw, info


def _turn_touch(clip, masks, k_final, log=None):
    """TURN_ROOT (1.5, review-4 gait-r4-2): a turn's contact that starts with a landing starts at the source's own
    heel touch, the first key its heel is within TURN_TOUCH_FINAL of its planted level (the median over the
    contact's last two thirds) and comes down slower than TURN_TOUCH_DESC_FINAL a frame (central difference),
    but never after the other boot's last planted key when that one is down as this one comes in (one boot stays
    down). The contact test alone (CONTACT_FINAL) started the L's landing 2-3 frames before the source's heel
    arrived, so it skidded in at full swing speed. Before it, the swing follows the source's descent. Changes
    masks in place."""
    n, dt = clip.n, clip.dt
    tol = PARAMS["TURN_TOUCH_FINAL"] / k_final
    desc = PARAMS["TURN_TOUCH_DESC_FINAL"] / k_final
    rig = clip.rig
    floor = rig.floor
    skin = PARAMS.get("TURN_TOUCH_ON", "corrected") == "skin"
    for s in SIDES:
        o = "R" if s == "L" else "L"
        if skin:
            # 1.6: the heel point of the source boot as its skin shows it (its raw rotation, before the offsets come
            # off; the height error still removed)
            leg = rig.legs[s]
            low = []
            for M in clip.M:
                A = M[leg.foot].translation.copy()
                A.z += clip.h0
                hp = contact_points(rig, s, A, M[leg.foot].to_quaternion().normalized(),
                                    M[leg.toe].to_quaternion().normalized())[0]
                low.append(hp.z - floor)
        else:
            low = [hp.z - floor for hp in clip.side[s]["heel"]]  # the heel's height (review-4 gait-r4-2)
        m = list(masks[s])
        for a, b in _runs(masks[s], False):
            if a == 0 or b - a < 3:
                continue
            seg = sorted(low[a + (b - a) // 3: b + 1])
            lvl = seg[len(seg) // 2]
            i_t = None
            for i in range(a, b + 1):
                i0, i1 = max(0, i - 1), min(n - 1, i + 1)
                v = (low[i1] - low[i0]) / (max(1, i1 - i0) * dt)
                if low[i] - lvl <= tol and -v < desc:
                    i_t = i
                    break
            if i_t is None or i_t <= a:
                continue
            dly = int(round((PARAMS.get("TURN_TOUCH_DELAY_S") or 0.0) * _fps() / dt))
            if dly > 0:
                i_t = min(i_t + dly, b - 2)
            capped = False
            if masks[o][a]:
                e = a
                while e + 1 < n and masks[o][e + 1]:
                    e += 1
                if e < i_t:
                    i_t, capped = max(a, e), True
            if i_t <= a or b - i_t < 2:
                continue
            for i in range(a, i_t):
                m[i] = False
            if log:
                log(f"FEET   {clip.name}: {s} lands at frame {clip.times[i_t]:g} (TURN_ROOT: "
                    + ("the other boot's last planted frame, before the source's touch" if capped else
                       "the source's own touch" + (" on its skin" if skin else " on the corrected source"))
                    + f"; its contact test said frame {clip.times[a]:g})")
        masks[s] = m


def _turn_root(rig, clip, k_final, plants_by, slide_steps=None, orig=None, log=None):
    """TURN_ROOT (1.5, review-4 ground-26 S1, gait-r4-1): a turn's boots planted in the world. The source turns
    while its body glides: the boot that bears the weight skids over the floor with it, and TURN_SKID's slides
    followed it, so the boots skated 0.2-0.6 m at up to 2.6 m/s. Here that skid is the clip's root motion.

    1. A step the planner made inside one source contact (a slide step) whose source boot never leaves the floor
       (its lowest point stays within TURN_MERGE_LIFT_FINAL of its planted level, its heel within
       TURN_MERGE_HEEL_FINAL: a boot that lifts its heel well off the floor is unloaded, and steps) is no step:
       the plants before and after it become one stance over all those frames, so a boot the source keeps down
       stays down (the R's last stance now lasts to the clip's end, turning on its ball as the source's does).
    2. travel(t) is minus the motion of the boots' own anchors as planned (a slide's: the source's ball path; a
       held plant's: none), each weighted by the share of the weight its boot bears (a boot alone on the floor:
       all of it; in a double support the boot that came down first hands it to the other over the frames both
       are down, smoothstep; down together to the clip's end: shared, eased in over 4 keys), integrated from the
       clip's first key. Held plants add none: the source's drift of both boots in a double support stays out of
       the root motion (as in a standing clip).
    3. Every plant then stands still in the world (pl.disp = minus the travel), so an engine that moves the
       character by travel_curve_m keeps it still on the floor, while the legs keep the source's poses under the
       hips. A stance (a plant and the continuations after it) stands where its plan put it at its first key (a
       landing: where the boot touches down; at the clip's start: where it stood); the boot that lands last at
       the clip's end stands off the other boot's stance by the source's own ball-to-ball offset over that last
       stance (median), so the last stance's width is the source's. Slides become planted contacts: a pivot where
       the boot turns more than 12 deg (on its ball, the heel up PIVOT_HEEL_DEG while it turns: _pivot_profile,
       and down again after the turn when the stance goes on), else flat at one heading (a stance's first plant:
       its own, or, for a landing slide, the source's median over the stance; a continuation: the heading the
       plant before ended with), rolling with the source's own pitch (_roll_events). The plant a boot leaves from
       turns with its knee where TURN_KNEE_LEAD gave it a lead (a pivot on its ball). The hips' own path is the
       source's: the clip keeps its whole performance, the glide is in the root motion.
    Returns the travel (a _Track of 2D Vectors, raw, the distance the character has moved since the first key),
    or None when no boot is planted. slide_steps ({side: set of plant indices whose following swing was a
    source slide}) is updated in place."""
    dt = clip.dt
    t0, t1 = clip.t0, clip.t1
    times = clip.times
    n = clip.n
    if not any(plants_by[s] for s in SIDES):
        return None
    if slide_steps is None:
        slide_steps = {s: set() for s in SIDES}
    N = max(1, int(math.ceil((t1 - t0) / (0.25 * dt) - 1e-9)))
    h = (t1 - t0) / N
    turn_min = math.radians(12.0)

    def is_cont(pa, pb):
        return pb.t_a <= pa.t_b + 1.5 * dt + 1e-6

    def keys_in(a, b):
        return [i for i in range(n) if a - 1e-6 <= times[i] <= b + 1e-6]

    def end_yaw(pl):
        return pl.psifun(pl.t_b) if pl.psifun else pl.psi

    # 1) slide steps whose source boot stays on the floor: no step. The two plants become one, spanning both and
    #    the frames between: a slide's own motion (the source's skid, for the travel) goes on through those frames
    lift_max = (PARAMS.get("TURN_MERGE_LIFT_FINAL") or 0.0) / k_final
    heel_max = (PARAMS.get("TURN_MERGE_HEEL_FINAL") or 0.0) / k_final
    merged = []
    for s in SIDES:
        d = clip.side[s]
        heel_h = [hp.z - rig.floor for hp in d["heel"]]
        pls = plants_by[s]
        k = 0
        while k < len(pls) - 1 and lift_max > 0.0:
            pa, pb = pls[k], pls[k + 1]
            if is_cont(pa, pb) or k not in slide_steps[s]:
                k += 1
                continue
            ks = keys_in(pa.t_a, pb.t_b)
            lv = median(sorted(d["low"][i] for i in ks)[: max(1, len(ks) // 2)])
            hv = median(sorted(heel_h[i] for i in ks)[: max(1, len(ks) // 2)])
            kg = keys_in(pa.t_b, pb.t_a)
            up = max(d["low"][i] for i in kg) - lv
            hup = max(heel_h[i] for i in kg) - hv
            if up > lift_max or (heel_max > 0.0 and hup > heel_max):
                k += 1
                continue  # the source lifts the boot, or its heel well off the floor (unloaded): a step
            disp = pa.disp
            if pa.disp is not None and orig is not None:
                # the slide goes on following the source's skid through the frames between
                disp, _ = _eased_follow(orig[s]["ball"], orig[s]["yaw"], pa.t_ref, pb.t_a, 0.0)
            ev = dict(pa.events)
            ev["end"] = pb.t_b
            pm = _Plant(rig, s, pa.t_a, pb.t_b, pa.c_xy, pa.psi, vel=pa.vel, t_ref=pa.t_ref, pfun=pa.pfun,
                        qfun=pa.qfun, psifun=pa.psifun, events=ev, kind=pa.kind)
            pm.disp, pm.sliding = disp, pa.sliding
            pm.from_hold = getattr(pa, "from_hold", False)
            pm.merged = (pa.t_b, pb.t_a)
            pls[k] = pm
            del pls[k + 1]
            slide_steps[s] = {j if j < k else j - 1 for j in slide_steps[s] if j != k}
            merged.append((s, pa.t_b, pb.t_a, up, hup))
    if log:
        for s, ta_, tb_, up, hup in merged:
            log(f"FEET   {clip.name}: {s} no step at frames {ta_:g}-{tb_:g} (TURN_ROOT: its source boot stays on "
                f"the floor, {1000 * up * k_final:.1f} mm at most above its planted level, its heel "
                f"{1000 * hup * k_final:.1f} mm): one stance from frame to frame")

    # 2) the travel
    def spans(pls):
        out = []
        for pl in pls:
            if out and pl.t_a <= out[-1][1] + 1.5 * dt + 1e-6:
                out[-1][1] = max(out[-1][1], pl.t_b)
            else:
                out.append([pl.t_a, pl.t_b])
        return out
    sp = {s: spans(plants_by[s]) for s in SIDES}

    def span_at(s, t):
        for a, b in sp[s]:
            if a - 1e-6 <= t <= b + 1e-6:
                return a, b
        return None

    def own_vel(s, t):
        for pl in plants_by[s]:
            if pl.t_a - 1e-6 <= t <= pl.t_b + 1e-6:
                ta_, tb_ = max(pl.t_a, t - 0.5 * h), min(pl.t_b, t + 0.5 * h)
                if tb_ - ta_ < 1e-9:
                    return Vector((0.0, 0.0))
                return (pl.shift(tb_) - pl.shift(ta_)) / (tb_ - ta_)
        return Vector((0.0, 0.0))

    def share(t):
        on = {s: span_at(s, t) for s in SIDES}
        if on["L"] and on["R"]:
            (aL, bL), (aR, bR) = on["L"], on["R"]
            if abs(aL - aR) > 1e-6:
                first = "L" if aL < aR else "R"
            else:
                first = "L" if bL < bR else "R"
            other = "R" if first == "L" else "L"
            d0, d1 = max(aL, aR), min(bL, bR)
            if d1 >= t1 - 1e-6:
                # down together to the end: the weight is shared, eased in over 4 keys
                w = 0.5 * smoothstep((t - d0) / (4.0 * dt))
            else:
                w = smoothstep((t - d0) / (d1 - d0)) if d1 - d0 > 1e-6 else 1.0
            return {first: 1.0 - w, other: w}
        if on["L"]:
            return {"L": 1.0, "R": 0.0}
        if on["R"]:
            return {"L": 0.0, "R": 1.0}
        return {"L": 0.0, "R": 0.0}
    X = [Vector((0.0, 0.0))]
    for i in range(N):
        tm = t0 + (i + 0.5) * h
        w = share(tm)
        v = own_vel("L", tm) * w["L"] + own_vel("R", tm) * w["R"]
        X.append(X[-1] - v * h)
    trk = _Track(t0, h, X, False, "v")

    # 3) stances in the world
    groups = {s: [] for s in SIDES}
    for s in SIDES:
        for pl in plants_by[s]:
            if groups[s] and is_cont(groups[s][-1][-1], pl):
                groups[s][-1].append(pl)
            else:
                groups[s].append([pl])
    anchor = {}
    for s in SIDES:
        for g in groups[s]:
            p0 = g[0]
            t_r = p0.t_a if p0.t_a > t0 + 1e-6 else t0
            anchor[id(g[0])] = p0.c_xy + p0.shift(t_r) + trk.at(t_r)
    # the boot that lands last at the clip's end: off the other boot's stance by the source's own offset
    last = {s: groups[s][-1] for s in SIDES if groups[s] and groups[s][-1][-1].t_b >= t1 - 1e-6}
    end_note = None
    if len(last) == 2:
        s_l = max(SIDES, key=lambda x: last[x][0].t_a)
        o_l = "R" if s_l == "L" else "L"
        if last[s_l][0].t_a > last[o_l][0].t_a + 1e-6:
            ks = keys_in(last[s_l][0].t_a, t1)
            bs, bo = clip.side[s_l]["ball"], clip.side[o_l]["ball"]
            dv = [bs[i].xy - bo[i].xy for i in ks]
            off = Vector((median([v.x for v in dv]), median([v.y for v in dv])))
            # the other boot's ball point over this stance (it may still turn on its ball: the ball stays put)
            w_o = anchor[id(last[o_l][0])]
            w_new = w_o + off
            end_note = (s_l, (w_new - anchor[id(last[s_l][0])]).length, off.length)
            anchor[id(last[s_l][0])] = w_new
    for s in SIDES:
        d = clip.side[s]
        for g in groups[s]:
            W = anchor[id(g[0])]
            ks_g = keys_in(g[0].t_a, g[-1].t_b)
            prev = None
            for j, pl in enumerate(g):
                t_ref = pl.t_a
                was_slide = pl.kind == "slide"
                leaving = j == len(g) - 1 and pl.t_b < t1 - 1e-6
                landing = j == 0 and pl.t_a > t0 + 1e-6
                pl.c_xy, pl.t_ref, pl.vel = W - trk.at(t_ref), t_ref, Vector((0.0, 0.0))
                pl.disp = lambda t, trk=trk: -trk.at(t)
                pl.sliding = False
                pl.land_soft_s = PARAMS.get("TURN_LAND_SOFT_S") or 0.0
                for key in ("slide_ease_frames", "caught_up"):
                    pl.events.pop(key, None)
                led = bool(getattr(pl, "knee_led", False))
                if (pl.kind == "pivot" and not was_slide and prev is None
                        and getattr(pl, "merged", None) is None and not led):
                    prev = pl  # a held pivot keeps its own heading and heel profile
                    continue
                ks = keys_in(pl.t_a, pl.t_b)
                yaws = None
                is_merged = getattr(pl, "merged", None) is not None
                if pl.kind == "pivot" or was_slide or is_merged or led:
                    if led and not was_slide and not is_merged and orig is not None:
                        # a held plant whose boot turns with its knee before it leaves (TURN_KNEE_LEAD): the
                        # corrected source's heading with the lead in it, from the heading it starts with
                        y_a = pl.psifun(pl.t_a) if pl.psifun else pl.psi
                        ys = [orig[s]["yaw"].at(times[i]) for i in ks]
                        for q in range(1, len(ys)):
                            ys[q] = ys[q - 1] + wrap_pi(ys[q] - ys[q - 1])
                        ys = [y_a + (y - ys[0]) for y in ys]
                    elif is_merged:
                        # its source's own turn over the whole stance, from the heading it starts with
                        y_a = pl.psifun(pl.t_a) if pl.psifun else pl.psi
                        ys = [d["yaw"][i] for i in ks]
                        for q in range(1, len(ys)):
                            ys[q] = ys[q - 1] + wrap_pi(ys[q] - ys[q - 1])
                        ys = [y_a + (y - ys[0]) for y in ys]
                    else:
                        ys = [(pl.psifun(times[i]) if pl.psifun else pl.psi) for i in ks]
                        for q in range(1, len(ys)):
                            ys[q] = ys[q - 1] + wrap_pi(ys[q] - ys[q - 1])
                    if len(ys) >= 2 and max(ys) - min(ys) > turn_min:
                        yaws = ys
                if yaws is not None:
                    # it turns on its ball: heel up while it turns, its heading still while flat; a continuation
                    # turns from the heading the plant before ended with
                    if prev is not None:
                        y0 = end_yaw(prev)
                        yaws = [y0 + (y - yaws[0]) for y in yaws]
                    yaw_f, pitch_f, ev2 = _pivot_profile(clip, ks, yaws, times[ks[0]], pl.t_b, landing=landing,
                                                         leaving=leaving)
                    pl.psifun, pl.pfun = yaw_f, pitch_f
                    for key in ("turn_from", "turn_to", "turn_deg", "heel_off", "leave_heel_deg"):
                        pl.events.pop(key, None)
                    pl.events.update(ev2)
                    pl.kind = "pivot"
                    rl_s = PARAMS.get("TURN_LEAVE_ROLL_S") or 0.0
                    if leaving and led and rl_s > 0.0 and pl.t_b - pl.t_a > 2.0 * dt:
                        # 1.6 (review-5 gait-r5-3, integ-r5-8): the boot it leaves from tips onto its sole's edge
                        # as the source's boot does as it lifts (the corrected source's roll, a frame ahead: the
                        # departure frame holds it), eased in over TURN_LEAVE_ROLL_S before the lift, so the swing
                        # doesn't catch the roll up in the air (it rolled 18 deg in one frame, and the ankle->ball
                        # heading turned back 13 deg against the turn)
                        R_ = max(dt, min(rl_s * _fps(), pl.t_b - pl.t_a - dt))
                        tr_r = _Track(clip.t0, dt, list(d["roll"]), False, "f")
                        tb_r, t1_r = pl.t_b, clip.t1
                        r_base = tr_r.at(tb_r - R_)

                        def roll_f(t, tr_r=tr_r, tb_r=tb_r, R_=R_, r_base=r_base, t1_r=t1_r, dt_=dt):
                            w = smoothstep((t - (tb_r - R_)) / R_)
                            return w * (tr_r.at(min(t + dt_, t1_r)) - r_base) if w > 0.0 else 0.0
                        pl.roll = roll_f
                        pl.events["leave_roll_deg"] = round(math.degrees(roll_f(tb_r)), 1)
                else:
                    if prev is not None:
                        psi = end_yaw(prev)
                    elif was_slide:
                        psi = circ_median([d["yaw"][i] for i in ks_g])
                    else:
                        psi = end_yaw(pl) if pl.psifun is None else circ_median([d["yaw"][i] for i in ks])
                    pl.psi, pl.psifun = psi, None
                    pl.kind = "flat"
                    if was_slide:
                        for key in ("heel_strike", "foot_flat", "heel_off", "toe_off"):
                            pl.events.pop(key, None)
                        _roll_events(pl)
                prev = pl
    if log:
        tot = sum((X[i + 1] - X[i]).length for i in range(N))
        log(f"FEET   {clip.name}: its boots stand still on the floor; the source's glide is root motion "
            f"(TURN_ROOT: travel_curve_m, {1000 * tot * k_final:.0f} mm of path, ending "
            f"({1000 * X[-1].x * k_final:+.0f}, {1000 * X[-1].y * k_final:+.0f}) mm from the start); contacts "
            + "; ".join(f"{s} " + ", ".join(f"{p.kind} {p.t_a:g}-{p.t_b:g}" for p in plants_by[s]) for s in SIDES))
        if end_note is not None:
            log(f"FEET   {clip.name}: {end_note[0]}'s last stance stands off the other boot by the source's own "
                f"ball-to-ball offset ({1000 * end_note[2] * k_final:.0f} mm), "
                f"{1000 * end_note[1] * k_final:.0f} mm from where its plan put it")
    return trk


def _climb_plan(rig, clip, k_final, masks, log=None):
    """A climb's run-up and ledge. masks: the planted test per side (near the floor, sole near level).
    The leap: the first key where both boots are CLIMB_LEAP_FINAL up, the hips rise and no boot touches the
    floor again. Before it the boots on the floor are planted (a run-up in place: they slide back at a speed
    that changes every frame, so the travel is a curve, not one speed). The ledge: after the leap, a boot whose
    lowest point stays within LEDGE_STILL_FINAL for LEDGE_MIN_FRAMES keys or more, sole near level, stands still
    on something; the stands within LEDGE_BAND of the height of the highest one are on the ledge (a foothold on
    the wall lower down is not), all on one surface: the median of their lowest points over their frames (or
    LEDGE_HEIGHT_FINAL when set). The top-out moves in place too (the boots on the ledge slide back while the
    hips stay), so its travel joins the run-up's. Returns {"floor": masks, "ledge": {side: [(a, b)]},
    "ledge_z": raw height above the floor or None, "leap": key index, "travel": _Track or None}."""
    n = clip.n
    hip_z = [m.translation.z for m in clip.hip_m]
    up = PARAMS["CLIMB_LEAP_FINAL"] / k_final
    leap = n
    for i in range(1, n - 1):
        if (all(clip.side[s]["low"][i] > up for s in SIDES) and hip_z[i + 1] > hip_z[i]
                and not any(masks[s][j] for s in SIDES for j in range(i, n))):
            leap = i
            break
    if not any(masks[s][j] for s in SIDES for j in range(min(leap, n))):
        leap = 0  # no run-up
    floor = {s: [bool(masks[s][i]) and i < leap for i in range(n)] for s in SIDES}
    still = PARAMS["LEDGE_STILL_FINAL"] / k_final
    nmin = max(2, int(PARAMS["LEDGE_MIN_FRAMES"]))
    stands = {s: [] for s in SIDES}
    for s in SIDES:
        d = clip.side[s]
        ok = [i >= leap and d["low"][i] > 0.1 * rig.height
              and abs(d["roll"][i]) < math.radians(25.0) and -math.radians(40.0) < d["pitch"][i] < math.radians(35.0)
              for i in range(n)]
        i = 0
        while i < n:
            if not ok[i]:
                i += 1
                continue
            j, lo, hi = i, d["low"][i], d["low"][i]
            while j + 1 < n and ok[j + 1] and max(hi, d["low"][j + 1]) - min(lo, d["low"][j + 1]) <= still:
                j += 1
                lo, hi = min(lo, d["low"][j]), max(hi, d["low"][j])
            if j - i + 1 >= nmin:
                stands[s].append((i, j, median(d["low"][x] for x in range(i, j + 1))))
                i = j + 1
            else:
                i += 1
    ledge = {s: [] for s in SIDES}
    lows = []
    top = max((m for s in SIDES for _, _, m in stands[s]), default=None)
    others = []
    for s in SIDES:
        for a, b, m in stands[s]:
            if m >= top - PARAMS["LEDGE_BAND"] * rig.height:
                ledge[s].append((a, b))
                lows += [clip.side[s]["low"][x] for x in range(a, b + 1)]
            else:
                others.append((s, a, b, m))
    z = None
    if lows:
        z = median(lows)
        if PARAMS["LEDGE_HEIGHT_FINAL"] is not None:
            z = PARAMS["LEDGE_HEIGHT_FINAL"] / k_final
    travel = _climb_travel(clip, floor, leap, ledge) if (leap > 0 or lows) else None
    if log:
        t_leap = clip.times[min(leap, n - 1)]
        tot = travel.at(t_leap).length * k_final if travel is not None else 0.0
        top_out = (travel.at(clip.times[-1]) - travel.at(t_leap)).length * k_final if travel is not None else 0.0
        log(f"FEET   {clip.name}: climb run-up before frame {t_leap:g} (travel {tot:.2f} m), top-out travel "
            f"{top_out:.2f} m (a curve: engines move the character by travel_curve_m); ledge "
            + (f"at {1000 * z * k_final:.1f} mm"
               + (f" (set by LEDGE_HEIGHT_FINAL; the boots stood at {1000 * median(lows) * k_final:.1f})"
                  if PARAMS["LEDGE_HEIGHT_FINAL"] is not None else "")
               + ": " + ", ".join(f"{s} {clip.times[a]:g}-{clip.times[b]:g}" for s in SIDES for a, b in ledge[s])
               if z is not None else "none")
            + ("; still on the wall, not the ledge: " + ", ".join(
                f"{s} {clip.times[a]:g}-{clip.times[b]:g} at {1000 * m * k_final:.0f} mm" for s, a, b, m in others)
               if others else ""))
    return {"floor": floor, "ledge": ledge, "ledge_z": z, "leap": leap, "travel": travel}


def _climb_travel(clip, floor, leap, ledge=None):
    """The climb's travel: per key, how fast the planted boots move backward (the heel point while the toes are
    up, the ball point while the heel is up, else their middle), on the floor before the leap and on the ledge
    at the top, interpolated over the flights; 0 on the wall (from the leap to the first stand on the ledge);
    never backward (a planted boot drifting forward is held by the leg instead); smoothed, integrated. Returns a
    _Track of 2D Vectors (raw, the distance travelled since the first key, +X forward), or None when no boot is
    planted."""
    n, dt = clip.n, clip.dt
    on = {s: list(floor[s]) for s in SIDES}
    first_ledge = n
    for s in SIDES:
        for a, b in (ledge or {}).get(s, []):
            first_ledge = min(first_ledge, a)
            for i in range(a, b + 1):
                on[s][i] = True
    v = [None] * n
    for i in range(n):
        if leap <= i < first_ledge:
            continue
        acc, cnt = Vector((0.0, 0.0)), 0
        for s in SIDES:
            m = on[s]
            if not m[i]:
                continue
            j0 = i - 1 if i > 0 and m[i - 1] else i
            j1 = i + 1 if i < n - 1 and m[i + 1] else i
            if j1 == j0:
                continue
            d = clip.side[s]
            p = d["pitch"][i]
            key = "heel" if p > math.radians(4.0) else ("ball" if p < -math.radians(4.0) else None)

            def pt(j, d=d, key=key):
                return d[key][j].xy if key else (d["heel"][j].xy + d["ball"][j].xy) * 0.5
            acc += -(pt(j1) - pt(j0)) / ((j1 - j0) * dt)
            cnt += 1
        if cnt:
            v[i] = acc / cnt
            v[i].x = max(0.0, v[i].x)
    known = [i for i in range(n) if v[i] is not None]
    if not known:
        return None
    for i in range(leap, min(first_ledge, n)):
        v[i] = Vector((0.0, 0.0))
    known = [i for i in range(n) if v[i] is not None]
    for i in range(n):
        if v[i] is not None:
            continue
        lo = max((k for k in known if k < i), default=None)
        hi = min((k for k in known if k > i), default=None)
        if lo is None:
            v[i] = v[hi].copy()
        elif hi is None:
            v[i] = v[lo].copy()
        else:
            f = (i - lo) / (hi - lo)
            v[i] = v[lo] * (1.0 - f) + v[hi] * f
    vx = _gauss([x.x for x in v], 1.0, False)
    vy = _gauss([x.y for x in v], 1.0, False)
    X = [Vector((0.0, 0.0))]
    for i in range(1, n):
        X.append(X[-1] + Vector((0.5 * (vx[i - 1] + vx[i]), 0.5 * (vy[i - 1] + vy[i]))) * dt)
    return _Track(clip.t0, dt, X, False, "v")


def _leave_roll(rig, clip, s, pl, thigh, short=False):
    """Heel rise at the end of a plant that ends in a step: wherever the original hip (thigh head) is too far from
    the planted ankle for the leg to keep KNEE_LEAVE_DEG of bend, or to stay within KNEE_LEAVE_SRC_DROP of the
    source's own bend on that key (at most KNEE_LEAVE_SRC_CAP: the source's crouch is kept, not just a bent
    knee), the foot pivots about the ball joint with the toes flat until it is within reach, easing in (u^2) so
    it is still rising when the foot lifts off. (The turn's planted L leg straightened from 46 to 18 degrees
    while the source kept 42-46: its boot slides with the body, which a planted boot must not.)"""
    leg = rig.legs[s]
    lim0 = _knee_dist(leg.L1, leg.L2, PARAMS["KNEE_LEAVE_DEG"])
    drop = PARAMS.get("KNEE_LEAVE_SRC_DROP")
    if drop is not None and not short and pl.kind in ("flat", "pivot"):
        sb = _src_bends(rig, clip)[s]
        ts_k = list(clip.times)

        def lim_at(t):
            b = _interp1(t, ts_k, sb)
            k = max(PARAMS["KNEE_LEAVE_DEG"], min(b - drop, PARAMS.get("KNEE_LEAVE_SRC_CAP", 60.0)))
            return min(lim0, _knee_dist(leg.L1, leg.L2, k))
    else:
        def lim_at(t):
            return lim0
    W = min(PARAMS["LEAVE_WIN_S"] * _fps(), 0.6 * (pl.t_b - pl.t_a))
    if short:
        W = min(W, PARAMS["LEAVE_WIN_STAND_FRAMES"])
    if W < 2.0 * clip.dt:
        return
    base, qbase = pl.pfun, pl.qfun
    n = max(4, int(math.ceil(2.0 * W / clip.dt)))
    ts = [pl.t_b - W + W * k / n for k in range(n + 1)]
    need = []
    for t in ts:
        p0, q0 = base(t), qbase(t)
        if p0 > 1e-6 or q0 < -1e-6:  # rocking on the heel, or already off the toe tip: leave it
            need.append(0.0)
            continue
        S = thigh.at(t)
        Wt = pl.W(t)
        lim = lim_at(t)

        def reach(p):
            F, _ = stance_matrices(rig, s, Wt, p, 0.0)
            return (F.translation - S).length
        if reach(p0) <= lim:
            need.append(0.0)
            continue
        lo, hi = p0, -math.radians(PARAMS["LEAVE_HEEL_MAX"])
        if reach(hi) > lim:
            need.append(-hi)
            continue
        for _ in range(30):
            mid = 0.5 * (lo + hi)
            if reach(mid) > lim:
                lo = mid
            else:
                hi = mid
        need.append(-hi)
    if max(need) < math.radians(0.5):
        return
    N = max(need)
    t_b = pl.t_b
    # the latest start whose u^2 rise covers every need (u^3 over the short window: flat until the last frames)
    ex = 3 if short else 2
    t_s = t_b - 2.0 * clip.dt
    while True:
        T = t_b - t_s
        ok = all(nd <= N * _clamp((t - t_s) / T, 0.0, 1.0) ** ex + 1e-9 for t, nd in zip(ts, need))
        if ok or t_s <= pl.t_a + clip.dt or (short and t_s <= t_b - W + 1e-9):
            break
        t_s -= 0.25 * clip.dt
    T = max(t_b - t_s, 1e-6)

    def pfun(t, base=base, N=N, t_s=t_s, T=T, ex=ex):
        u = _clamp((t - t_s) / T, 0.0, 1.0)
        return min(base(t), -N * u ** ex)
    pl.pfun = pfun
    pl.events["heel_off"] = round(t_s, 3)
    pl.events["leave_heel_deg"] = round(math.degrees(N), 1)


def _slide_split(ia, ib, cur, b, free, margin=2, step_min=3):
    """A contact [cur..b] whose foot slides over samples [ia, ib] while the other foot is in the air over the
    `free` runs (inside the slide): the plant before ([cur, end]), one pivot plant per free run (each starting
    `margin` samples before the other foot lifts and ending `margin` after it lands, so both feet hold the
    floor at each hand-over) and where the plant after starts; the steps between them are at least step_min
    samples. None when that doesn't fit (the slide then stays inside one plant)."""
    if not free:
        return None
    pivs = []
    for fa, fb in free:
        qa, qb = fa - margin, fb + margin
        if pivs and qa - pivs[-1][1] - 1 < step_min:
            pivs[-1][1] = qb  # too close for a step between them: one pivot
        else:
            pivs.append([qa, qb])
    p0_end = min(ia - 1, pivs[0][0] - 1 - step_min)
    if p0_end < cur or free[0][0] <= ia:
        return None  # the other foot is already in the air when the slide starts: no time for a step
    rest = max(ib + 1, pivs[-1][1] + 1 + step_min)
    if rest > b or pivs[-1][1] >= b:
        return None
    return [cur, p0_end], pivs, rest


def _minimax_center(pts, ws=None, iters=600):
    """Centre minimising the largest weighted distance to 2D points (weighted Badoiu-Clarkson)."""
    ws = ws or [1.0] * len(pts)
    c = sum(pts, Vector((0.0, 0.0))) / len(pts)
    for k in range(1, iters + 1):
        j = max(range(len(pts)), key=lambda i: ws[i] * (pts[i] - c).length)
        c = c + (pts[j] - c) * (1.0 / (k + 1))
    return c


def _pivot_center(rig, clip, s, idx, yaws, neighbours=()):
    """Ball point of a pivot plant: where the leg reaches it best (the ankle, which circles the ball as the
    foot turns, as close to under the thigh joint as it can be over the whole plant), balanced against the
    steps to and from the neighbouring plants (each a (ball point, step duration in frames) pair: a short step
    pulls harder), minimax."""
    leg = rig.legs[s]
    d0 = (leg.rest_ankle - rig.geo[s]["ball"]).xy
    pts, ws = [], []
    lw = PARAMS.get("PIVOT_LAND_W") or (0.0, 1.0)
    for k_, (i, y) in enumerate(zip(idx, yaws)):
        S = clip.M[i][leg.thigh].translation.xy
        cy, sy = math.cos(y), math.sin(y)
        pts.append(S - Vector((cy * d0.x - sy * d0.y, sy * d0.x + cy * d0.y)))
        ws.append(lw[1] if k_ * clip.dt < lw[0] - 1e-6 else 1.0)
    tau = PARAMS["PIVOT_STEP_TAU_S"] * _fps()
    for c_n, T in neighbours:
        pts.append(c_n.copy())
        ws.append(tau / max(T, clip.dt))
    return _minimax_center(pts, ws)


def _pivot_profile(clip, idx, yaws, ta, tb, landing, leaving):
    """A foot that turns on the floor turns on its ball: its heel rises (PIVOT_HEEL_DEG) while it turns and
    its yaw is frozen while it lies flat, so the flat boot never spins. The turn of the original (smoothed)
    is kept; it happens inside [w0, w1], where 2% and 98% of it are done. A plant that ends in a step leaves
    from the ball (heel still up). Returns (yaw(t), pitch(t), events)."""
    dt = clip.dt
    if leaving and len(yaws) >= 3:
        # 1.5: a pivot the boot leaves from turns on into its lift-off at its own speed, so the swing takes over
        # its heading without turning it back: smoothed with the last move carried on past its end (smoothed alone,
        # the turn's end was pulled back 10-16 deg and stopped dead, and the swing's turning-speed match turned the
        # boot back 12 deg before it whipped on at 40 deg a frame)
        d_end = yaws[-1] - yaws[-2]
        sm = _gauss(list(yaws) + [yaws[-1] + d_end * (k + 1) for k in range(5)], 1.5, False)[:len(yaws)]
    else:
        sm = _gauss(list(yaws), 1.5, False)
    cum = [0.0]
    for x, y in zip(sm[:-1], sm[1:]):
        cum.append(cum[-1] + abs(y - x))
    tot = cum[-1] or 1.0
    ts = [ta + dt * k for k in range(len(sm))]

    def t_at(frac):
        for k in range(1, len(cum)):
            if cum[k] >= frac * tot:
                f = (frac * tot - cum[k - 1]) / max(cum[k] - cum[k - 1], 1e-12)
                return ts[k - 1] + f * dt
        return ts[-1]
    w0, w1 = t_at(0.02), t_at(0.98)
    rmin = PARAMS.get("PIVOT_TURN_RATE")
    if rmin:
        # 1.5: the turn is where the source turns faster than PIVOT_TURN_RATE: its slow creep before and after
        # (a turn's R crept 2 deg over 17 frames after its turn) no longer holds the heel up (review-4 gait-r4-1)
        thr = math.radians(rmin) / _fps() * dt
        fast = [k for k in range(len(sm) - 1) if abs(sm[k + 1] - sm[k]) >= thr]
        if fast:
            w0 = max(w0, ts[fast[0]])
            w1 = min(w1, ts[fast[-1] + 1])
            if w1 < w0 + dt:
                w0, w1 = t_at(0.02), t_at(0.98)
    if leaving:
        w1 = ts[-1]  # 1.5: it turns on until it leaves (its heel stays up to the lift-off)
    ramp = 2.5 * dt
    lead_r = 1.5 * dt
    if PARAMS.get("PIVOT_HEEL_RAMP_S"):
        # 1.6 (review-5 gait-r5-3): the heel rises over PIVOT_HEEL_RAMP_S, starting PIVOT_RAISE_LEAD_S before the
        # turn (the turn waits for it where the pivot starts with the turn), and comes down over the same
        ramp = max(2.5 * dt, PARAMS["PIVOT_HEEL_RAMP_S"] * _fps())
        lead_r = max(1.5 * dt, (PARAMS.get("PIVOT_RAISE_LEAD_S") or 0.0) * _fps())
    if w0 < ta + lead_r and w1 > ta + lead_r + dt:
        w0 = ta + lead_r  # 1.5: its heel is up before it turns (a turn from its first key spun it flat)
    tr_y = _Track(ta, dt, sm, False, "f")

    y_0 = yaws[0]
    creep = tr_y.at(w0) - y_0

    def yaw(t):
        # 1.5: it starts from the heading the plant starts with (its first key's, not the smoothed series' first
        # value, which a turn under way pulls 2 deg along), and the turn made before w0 is taken in over the turn
        # (held at the turn's value at w0, a plant that goes on from another one jumped by that creep on its
        # first frame, its heel still down: the L of a turn spun 5 deg flat at frame 34)
        if t <= w0:
            return y_0
        if t >= w1:
            return tr_y.at(w1)
        return tr_y.at(t) - creep * (1.0 - smoothstep((t - w0) / max(w1 - w0, 1e-9)))
    lift = math.radians(PARAMS["PIVOT_HEEL_DEG"])
    if PARAMS.get("PIVOT_HEEL_RAMP_S"):
        # 1.6: the raise starts lead_r before the turn and takes the whole ramp (it may go on into the turn); the
        # drop starts where the turn ends and takes the whole ramp (squeezed only where the plant ends sooner)
        r0 = max(ta, w0 - lead_r)
        up_len = ramp
        r1 = tb if leaving else min(tb, w1 + ramp)

        def pitch(t):
            up = smoothstep((t - r0) / max(up_len, 1.5 * dt))
            if not leaving:
                up = min(up, 1.0 - smoothstep((t - w1) / max(r1 - w1, 1.5 * dt)))
            return -lift * up
    else:
        r0 = max(ta, w0 - ramp)
        r1 = tb if leaving else min(tb, w1 + ramp)

        def pitch(t):
            up = smoothstep((t - r0) / max(w0 - r0, 1.5 * dt))
            if not leaving:
                up *= 1.0 - smoothstep((t - w1) / max(r1 - w1, 1.5 * dt))
            return -lift * up
    return yaw, pitch, {"turn_from": round(w0, 3), "turn_to": round(w1, 3),
                        "turn_deg": round(math.degrees(sm[-1] - sm[0]), 1)}


def _jump_knee_guard(rig, clip, plants_by, orig, log=None):
    """1.5 (review-4 gait-r4-5 step 4): the run's toe-off knee guard on a jump's takeoffs that wait for the
    source's toe (JUMP_TAKEOFF_SOURCE). Held down until the source's toe leaves, the planted leg must keep the
    source's own knee bend within JUMP_TOE_KNEE_GUARD degrees on the toe-off frame; else the toe leaves a frame
    earlier, never before its contact test's end, and only where that frame keeps it within the guard (else as
    planned). The leg is measured as the solve will pose it: the boot's skinned lowest point on the floor (a toe
    pivoting on the model's tip, some 8 mm up, lifts the sole, and the skinned-contact pass lowers the boot 5-7
    mm), the hips raised as _hip_rise will raise them (the lower quartile over the keys a boot stands flat).
    Rafi's R held to 46 straightened 10.7 deg below the source's on its toe-off frame. Changes the plants in
    place."""
    guard = PARAMS["JUMP_TOE_KNEE_GUARD"]
    n, dt, times = clip.n, clip.dt, clip.times
    k_f = getattr(rig, "k_final", None) or 1.0
    rises = []
    for i in range(n):
        best = None
        for s in SIDES:
            pl = next((p_ for p_ in plants_by[s] if p_.t_a - 1e-6 <= times[i] <= p_.t_b + 1e-6), None)
            if pl is None or abs(pl.pfun(times[i])) > 1e-4:
                continue
            leg = rig.legs[s]
            S = clip.M[i][leg.thigh].translation
            D_src = (clip.M[i][leg.foot].translation - S).length
            d = pl.pose(times[i])[0] - S
            dxy2 = d.x * d.x + d.y * d.y
            if D_src * D_src <= dxy2:
                continue
            r = d.z + math.sqrt(D_src * D_src - dxy2)
            th = _bend_deg(leg.L1, leg.L2, D_src)
            if best is None or th < best[0]:
                best = (th, r)
        if best is not None:
            rises.append(best[1])
    rises.sort()
    rise = _clamp(rises[len(rises) // 4], 0.0, PARAMS["HIP_RISE_MAX_FINAL"] / k_f) if len(rises) >= 3 else 0.0
    for s in SIDES:
        leg = rig.legs[s]
        sb = _src_bends(rig, clip)[s]
        for pl in plants_by[s]:
            ext = getattr(pl, "ext_jump", None)
            if ext is None:
                continue
            lo, a, b, k, npl = ext

            def knee(pf_x, qf_x, tb_x):
                pl_x = _Plant(rig, s, pl.t_a, tb_x, pl.c_xy, pl.psi, pfun=pf_x, qfun=qf_x, kind="jump")
                i_x = min(n - 1, max(0, int(round((tb_x - clip.t0) / dt))))
                A_x, Rf_x, Rt_x = pl_x.pose(tb_x)
                S_x = clip.M[i_x][leg.thigh].translation + Vector((0.0, 0.0, rise))
                hd_x = (Rf_x @ leg.restq[leg.foot].inverted()) @ rig.geo[s]["heading"]
                Rth_x, Rc_x = _solve_leg(rig, s, S_x, A_x, Rf_x, clip.M[i_x], hd_x)
                low_x = _skinned_low(rig, s, S_x, Rth_x, Rc_x, Rf_x, Rt_x, clip.M[i_x], Vector((0.0, 0.0, rise)))
                A_x = A_x - Vector((0.0, 0.0, low_x))
                return _bend_deg(leg.L1, leg.L2, (A_x - S_x).length), sb[i_x]
            tb0 = pl.t_b
            kb0, ks0 = knee(pl.pfun, pl.qfun, tb0)
            if kb0 >= ks0 - guard:
                if log:
                    log(f"FEET   {clip.name}: {s} contact {k}: held to {tb0:g} the planted leg bends {kb0:.1f} deg "
                        f"against the source's {ks0:.1f} (JUMP_TOE_KNEE_GUARD {guard:g}: kept)")
                continue
            found = None
            tb_x = tb0
            while tb_x - 1.0 >= lo - 1e-6:
                tb_x -= 1.0
                pf_x, qf_x, ev_x = _jump_profile(clip, s, a, b, k, npl, times, orig[s], pl.t_a, tb_x)
                kb_x, ks_x = knee(pf_x, qf_x, tb_x)
                if kb_x >= ks_x - guard:
                    found = (tb_x, pf_x, qf_x, ev_x, kb_x, ks_x)
                    break
            if found is None:
                if log:
                    log(f"FEET   {clip.name}: {s} contact {k}: held to {tb0:g} the planted leg would bend {kb0:.1f} "
                        f"deg against the source's {ks0:.1f}, and no earlier frame keeps it within {guard:g} "
                        f"(JUMP_TOE_KNEE_GUARD): the toe leaves as planned")
                continue
            cut = int(round(tb0 - found[0]))
            for key in ("heel_off", "takeoff", "takeoff_pitch_deg", "takeoff_toe_deg", "toe_pivot"):
                pl.events.pop(key, None)
            pl.events.update(found[3])
            pl.events["end"] = found[0]
            pl.events["toe_knee_guard_frames"] = cut
            pl.t_b, pl.pfun, pl.qfun = found[0], found[1], found[2]
            if log:
                log(f"FEET   {clip.name}: {s} contact {k}: the toe leaves {cut} frame(s) earlier, at {found[0]:g} "
                    f"(JUMP_TOE_KNEE_GUARD): held to {tb0:g} the planted leg would bend {kb0:.1f} deg against the "
                    f"source's {ks0:.1f}; on {found[0]:g} it bends {found[4]:.1f} against {found[5]:.1f}")


def _jump_profile(clip, s, a, b, k, nplants, times, tr, ta=None, tb=None):
    """Roll profile of a jump contact [ta, tb] (whole frames): land on the ball then the heel, crouch flat, take
    off through the ball and the toe tip. The landing takes the contact's first frame (its first two when the
    contact is 6 frames or longer), the takeoff its last one (or two): the foot is flat on every frame between.
    The heel rises no faster than JUMP_TAKEOFF_RATE (a one-frame takeoff rolls half as far), so the foot leaves
    the floor without a jolt and keeps pointing in the air. A contact at the clip's start has no landing; one at
    its end has no takeoff. 1.5 (JUMP_TAKEOFF_SOURCE): the takeoff rolls as the corrected source does on the
    floor, from its heel rise to its toe-off."""
    ta = times[a] if ta is None else ta
    tb = times[b] if tb is None else tb
    d = clip.side[s]
    landing = a > 0
    takeoff = b < clip.n - 1
    nf = int(round(tb - ta)) + 1  # whole frames in the contact
    edge = 2.0 if nf >= 6 else 1.0
    pk = [ta]
    pv = [0.0]
    qk = [ta]
    qv = [0.0]
    ev = {}
    t_flat = ta
    if landing:
        p_ic = d["pitch"][a]
        # 1.7 (JUMP_LAND_SOURCE): a source boot already flatter than 7 deg here touched between frames: the plant
        # lands at its own pitch (landed at 7 deg, the boot hung its ankle 10 mm over the source's through the hold)
        p_hi = 0.0 if PARAMS.get("JUMP_LAND_SOURCE") else -7.0
        p_land = math.radians(_clamp(math.degrees(p_ic), -16.0, p_hi))
        t_flat = min(ta + edge, ta + 0.45 * (tb - ta))
        pv[0] = p_land
        pk.append(t_flat)
        pv.append(0.0)
        ev.update(landing=ta, flat=t_flat, land_pitch=math.degrees(p_land))
    if takeoff and PARAMS.get("JUMP_TAKEOFF_SOURCE"):
        # 1.5: the corrected source's own roll on the floor, measured from its level on the contact (the median
        # of its keys): the heel rises with the source's pitch from the source's heel rise to the toe-off, and the
        # toe pivots on its tip as far as the source's toe points down (its pitch over the floor: the foot's
        # pitch plus the toe's bend), with no rate cap (review-4 gait-r4-5)
        dt_ = clip.dt
        i0 = max(0, int(round((ta - clip.t0) / dt_)))
        i1 = min(clip.n - 1, int(round((tb - clip.t0) / dt_)))
        ks = list(range(i0, i1 + 1))
        p_med = median([d["pitch"][i] for i in ks])
        q_med = median([d["pitch"][i] + d["bend"][i] for i in ks])
        flat_tol = math.radians(1.0)
        k0 = i1
        while k0 > i0 and d["pitch"][k0] - p_med < -flat_tol:
            k0 -= 1
        t_ho = max(times[k0] if k0 < len(times) else tb, t_flat)
        if t_ho >= tb - 1e-6:
            t_ho = max(t_flat, tb - 1.0)
        if pk[-1] < t_ho - 1e-6:
            pk.append(t_ho)
            pv.append(0.0)
        if qk[-1] < t_ho - 1e-6:
            qk.append(t_ho)
            qv.append(0.0)
        t_tp = None
        for i in range(k0 + 1, i1 + 1):
            t_i = clip.t0 + i * dt_
            if t_i <= t_ho + 1e-6:
                continue
            p_i = min(0.0, d["pitch"][i] - p_med)
            q_i = min(0.0, d["pitch"][i] + d["bend"][i] - q_med)
            if q_i < -1e-4 and t_tp is None:
                # the toe pivots on its tip from the key before (its toe flat there): the record's ball_joint_m is
                # locked up to that key and toe_tip_m after it (a toe_pivot on the first bent key left the ball
                # joint locked through a frame the toe had already lifted it, 11.8 mm)
                t_tp = qk[-1]
            pk.append(t_i)
            pv.append(p_i)
            qk.append(t_i)
            qv.append(q_i)
        if pk[-1] < tb - 1e-6:
            pk.append(tb)
            pv.append(pv[-1])
            qk.append(tb)
            qv.append(qv[-1])
        ev.update(heel_off=t_ho, takeoff=tb, takeoff_pitch_deg=round(math.degrees(pv[-1]), 1),
                  takeoff_toe_deg=round(math.degrees(qv[-1]), 1))
        if t_tp is not None:
            ev["toe_pivot"] = t_tp
    elif takeoff:
        t_ho = max(tb - edge, t_flat, ta + 0.3 * (tb - ta))
        if t_ho >= tb - 0.5:
            t_ho = tb - 0.5
        t_b = t_ho + 0.6 * (tb - t_ho)
        f = min(1.0, PARAMS["JUMP_TAKEOFF_RATE"] / _fps() * (tb - t_ho) / 42.0)
        bend = math.radians(30.0 * f)
        q_lo = math.radians(-14.0 * f)
        p_lo = q_lo - math.radians(28.0 * f)
        if pk[-1] < t_ho - 1e-6:
            pk.append(t_ho)
            pv.append(0.0)
        pk += [t_b, tb]
        pv += [-bend, p_lo]
        qk += [t_b, tb]
        qv += [0.0, q_lo]
        ev.update(heel_off=t_ho, toe_pivot=t_b, takeoff=tb)
    else:
        if pk[-1] < tb - 1e-6:
            pk.append(tb)
            pv.append(0.0)
        qk.append(tb)
        qv.append(0.0)

    def clean(ks, vs):
        out_k, out_v = [ks[0]], [vs[0]]
        for x, y in zip(ks[1:], vs[1:]):
            if x > out_k[-1] + 1e-4:
                out_k.append(x)
                out_v.append(y)
        return out_k, out_v
    pk, pv = clean(pk, pv)
    qk, qv = clean(qk, qv)
    return _pchip(pk, pv, d0=0.0), _pchip(qk, qv, d0=0.0), ev


def _footprint(rig, s, W):
    pts = [(W @ p).xy for p in rig.geo[s]["outline"]]
    return _hull(pts)


def _hull(pts):
    pts = sorted(set((round(p.x, 5), round(p.y, 5)) for p in pts))
    if len(pts) < 3:
        return [Vector(p) for p in pts]

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return [Vector(p) for p in lower[:-1] + upper[:-1]]


def _poly_gap(A, B):
    """Separation of two convex polygons along their best axis (negative = overlap depth)."""
    best = -1e9
    for P, Q in ((A, B), (B, A)):
        for i in range(len(P)):
            e = P[(i + 1) % len(P)] - P[i]
            nrm = Vector((e.y, -e.x))
            if nrm.length < 1e-12:
                continue
            nrm.normalize()
            pa = [nrm.dot(p) for p in P]
            pb = [nrm.dot(q) for q in Q]
            gap = max(min(pb) - max(pa), min(pa) - max(pb))
            best = max(best, gap)
    return best


def _separate_boots(rig, timelines, clip, log=None):
    """Standing clips: if the two locked boots overlap (or nearly touch), move them apart sideways."""
    min_gap = rig.u(0.006)
    for pl_l in timelines["L"].plants:
        for pl_r in timelines["R"].plants:
            if pl_l.t_b < pl_r.t_a or pl_r.t_b < pl_l.t_a:
                continue
            for _ in range(8):
                gap = _poly_gap(_footprint(rig, "L", pl_l.W(pl_l.t_ref)), _footprint(rig, "R", pl_r.W(pl_r.t_ref)))
                if gap >= min_gap:
                    break
                push = 0.5 * (min_gap - gap) + rig.u(0.0005)
                pl_l.c_xy.y += push
                pl_r.c_xy.y -= push
                if log:
                    log(f"FEET   {clip.name}: boots {1000 * gap:+.1f} mm apart; "
                        f"moved each {1000 * push:.1f} mm sideways")


# ----------------------------------------------------------------------------------------------------
# the legs: IK, hip height, bake
# ----------------------------------------------------------------------------------------------------


def _knee_dist(L1, L2, bend_deg):
    th = math.radians(bend_deg)
    return math.sqrt(L1 * L1 + L2 * L2 + 2 * L1 * L2 * math.cos(th))


def _eased(th, fixed, c, near, m=None):
    """The smallest raise of the knee-bend series th (degrees) with no second difference above c where it is
    under near, leaving fixed samples as they are. With m, the series repeats every m samples (a loop; samples
    from m on copy the first ones)."""
    th2 = list(th)
    n = len(th)
    rng = range(m) if m else range(1, n - 1)
    for _ in range(2000):
        changed = False
        for i in rng:
            if fixed[i] or th2[i] >= near:
                continue
            if m:
                need = 0.5 * (th2[(i - 1) % m] + th2[(i + 1) % m] - c)
            else:
                need = 0.5 * (th2[i - 1] + th2[i + 1] - c)
            if need > th2[i] + 1e-6:
                th2[i] = need
                changed = True
        if not changed:
            break
    if m:
        for i in range(m, n):
            th2[i] = th2[i % m]
    return th2


def _ease_knees(rig, clip, tgt, dhip, planted, kind, periodic, dup):
    """Knees eased near straight: a knee bent less than KNEE_EASE_NEAR never stops straightening (or turns back)
    faster than KNEE_EASE (its bend's second difference over time). Where a planted leg's knee must bend more for
    that, the hips come down (eased over time like every hip drop); where a leg in the air must, its ankle target
    is drawn toward the hip. Changes dhip and tgt in place."""
    n = clip.n
    if not PARAMS["KNEE_EASE"] or n < 4 or kind == "climb":
        return
    dt = clip.dt / _fps()
    c = PARAMS["KNEE_EASE"] * dt * dt
    near = PARAMS["KNEE_EASE_NEAR"]
    m = (n - 1 if dup else n) if periodic else None

    def bends(s):
        leg = rig.legs[s]
        L1, L2 = leg.L1, leg.L2
        S = [clip.M[i][leg.thigh].translation + dhip[i] for i in range(n)]
        D = [(tgt[s][i][0] - S[i]).length for i in range(n)]
        th = [math.degrees(math.acos(_clamp((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1.0, 1.0))) for d in D]
        return S, D, th
    # planted legs: the hips come down where their knees must bend more
    extra = [0.0] * n
    for s in SIDES:
        leg = rig.legs[s]
        S, D, th = bends(s)
        th2 = _eased(th, [False] * n, c, near, m)
        for i in range(n):
            if planted[s][i] and th2[i] > th[i] + 1e-6:
                R = _knee_dist(leg.L1, leg.L2, th2[i])
                d = tgt[s][i][0] - S[i]
                disc = d.z * d.z - (d.length_squared - R * R)
                if d.length > R and disc >= 0.0:
                    extra[i] = max(extra[i], -d.z - math.sqrt(disc))
    if max(extra) > 0.0:
        rad = max(1, int(round(0.1 / dt)))
        if periodic and dup:
            env = _envelope(extra[:-1], rad, 0.5 * rad, True)
            env.append(env[0])
        else:
            env = _envelope(extra, rad, 0.5 * rad, periodic)
        for i in range(n):
            dhip[i] = dhip[i] + Vector((0.0, 0.0, -env[i]))
    # legs in the air: drawn toward the hip where their knees must bend more
    for s in SIDES:
        leg = rig.legs[s]
        S, D, th = bends(s)
        th2 = _eased(th, planted[s], c, near, m)
        for i in range(n):
            if not planted[s][i] and th2[i] > th[i] + 1e-6:
                R = _knee_dist(leg.L1, leg.L2, th2[i])
                if D[i] > R:
                    tgt[s][i][0] = S[i] + (tgt[s][i][0] - S[i]) * (R / D[i])
        if periodic and dup:
            tgt[s][n - 1][0] = tgt[s][0][0].copy()


def _solve_leg(rig, s, S, A, Rf, M0, foot_heading, knee_limit=None, foot_side=None, knee_w=1.0, turn=None,
               turn_only=False, full=False, info=None):
    """Two-bone IK keeping the knee a hinge: returns the thigh and calf world rotations.
    S: thigh head; A: ankle target; M0: the original pose of this frame (dict of matrices);
    foot_heading / foot_side: the boot's forward and side axes in armature space (for the knee's facing).
    turn: the knee's turn (radians, about the hip-ankle axis, from the original's facing) to use as it is (the
    solve smooths each leg's turns over time first: _smooth_turns); turn_only: return only the turn the knee rule
    asks for on this frame (weighted and clamped), no solve; full: that turn at full weight however little the knee
    bends (the solve smooths the turns over time, and a turn faded out on the nearly straight keys would drag the
    bent keys beside them away from the foot); info: a dict that gets "band", the turns (radians, low and high)
    that keep the knee within the limit plus KNEE_TURN_SLACK of the boot's heading, on a key the rule fully
    applies to."""
    leg = rig.legs[s]
    L1, L2 = leg.L1, leg.L2
    Rth0 = M0[leg.thigh].to_quaternion()
    Rc0 = M0[leg.calf].to_quaternion()
    E0 = M0[leg.calf].translation
    S0 = M0[leg.thigh].translation
    W0 = M0[leg.foot].translation
    u_t = (E0 - S0).normalized()
    n_o = Rth0 @ leg.hinge_local
    n_o = (n_o - u_t * n_o.dot(u_t)).normalized()
    k_o = u_t.cross(n_o).normalized()  # knee facing (forward)
    d = A - S
    D = d.length
    axis = d / D
    Dc = min(D, (L1 + L2) * (1 - 1e-6))
    # knee facing for the new pose: the original's, made perpendicular to the leg axis, then turned toward
    # the foot when they disagree by more than the limit
    k = k_o - axis * k_o.dot(axis)
    if k.length < 1e-6:
        k = (E0 - S0) - axis * (E0 - S0).dot(axis)
    k.normalize()
    a = (L1 * L1 - L2 * L2 + Dc * Dc) / (2 * Dc)
    h = math.sqrt(max(L1 * L1 - a * a, 0.0))

    def frame_for(kv):
        """Knee position, thigh direction, hinge and thigh x hinge (the knee's facing as the checker reads it
        is the floor heading of the bend plane: hinge x up)."""
        E_ = S + axis * a + kv * h
        u_ = (E_ - S).normalized()
        # the hinge of a knee bent toward kv: thigh x calf is h * Dc * (kv x axis), so kv x axis always has the
        # sign that bends the knee forward (matching it to the original hinge instead flipped the knee backward
        # once the facing turned past 90 degrees)
        n_ = kv.cross(axis)
        if n_.length < 1e-9:
            n_ = n_o.copy()
        n_.normalize()
        n_ = (n_ - u_ * n_.dot(u_)).normalized()
        return E_, u_, n_, u_.cross(n_)
    k_orig = k.copy()
    if turn is not None:
        if abs(turn) > 1e-9:
            k = Quaternion(axis, turn) @ k_orig
            k = (k - axis * k.dot(axis)).normalized()
        foot_heading = None  # the turn is given: skip the rule below
    ang = 0.0
    # the knee is turned toward the foot only where "the knee's facing" means something, as the studio's
    # checker reads it: the knee bent 10 degrees or more, the boot within 45 degrees of level and the leg
    # bending in a plane within 45 degrees of upright (a raised or folded leg in a climb or a fall has no
    # floor heading to match); faded out smoothly past those limits, and never more than KNEE_TURN_MAX
    # from the original facing, so the knee can't flip
    w_knee = 0.0
    if foot_heading is not None:
        cosk = _clamp((L1 * L1 + L2 * L2 - Dc * Dc) / (2 * L1 * L2), -1.0, 1.0)
        bend = 180.0 - math.degrees(math.acos(cosk))
        # the bend plane's lean as the checker will read it: the new leg's hinge (original facing)
        tilt_hinge = math.degrees(math.asin(min(1.0, abs(frame_for(k_orig)[2].z))))
        fz = foot_heading.normalized().z if foot_heading.length > 1e-9 else 0.0
        tilt_boot = math.degrees(math.asin(min(1.0, abs(fz))))
        if foot_side is not None and foot_side.length > 1e-9:
            tilt_boot = max(tilt_boot, math.degrees(math.asin(min(1.0, abs(foot_side.normalized().z)))))
        w_knee = ((1.0 if full else smoothstep((bend - 4.0) / 6.0)) * (1.0 - smoothstep((tilt_hinge - 45.0) / 15.0))
                  * (1.0 - smoothstep((tilt_boot - 45.0) / 15.0))) * knee_w
    if foot_heading is not None and w_knee > 1e-3:
        fh = Vector((foot_heading.x, foot_heading.y, 0.0))
        if fh.length > 1e-6:
            lim = math.radians(PARAMS["KNEE_FOOT_LIMIT"] if knee_limit is None else knee_limit)
            fa = math.atan2(fh.y, fh.x)

            def yaw_off(v):
                return wrap_pi(math.atan2(v.y, v.x) - fa) if Vector((v.x, v.y)).length > 1e-6 else 0.0
            total = 0.0
            for _ in range(6):
                diff = yaw_off(frame_for(k)[2].cross(UP))
                if abs(diff) <= lim + 1e-4:
                    break
                need = (abs(diff) - lim) * (1.0 if diff > 0 else -1.0)  # yaw to take away
                # turn the knee about the hip-ankle axis whichever way reduces the difference
                best = None
                for sgn in (1.0, -1.0):
                    kk = Quaternion(axis, sgn * need) @ k
                    kk = (kk - axis * kk.dot(axis)).normalized()
                    e = abs(yaw_off(frame_for(kk)[2].cross(UP)))
                    if best is None or e < best[0]:
                        best = (e, kk)
                k = best[1]
            # weight and clamp the whole turn (about the hip-ankle axis) away from the original facing
            ang = math.atan2(k_orig.cross(k).dot(axis), _clamp(k_orig.dot(k), -1.0, 1.0))
            ang_full = ang
            ang = _clamp(ang * w_knee, -math.radians(PARAMS["KNEE_TURN_MAX"]), math.radians(PARAMS["KNEE_TURN_MAX"]))
            k = Quaternion(axis, ang) @ k_orig
            k = (k - axis * k.dot(axis)).normalized()
            if info is not None and w_knee >= 0.999:
                # the turns that keep the knee within lim + slack: the facing near this turn, linearised
                def f_at(a_):
                    kk = Quaternion(axis, a_) @ k_orig
                    kk = (kk - axis * kk.dot(axis)).normalized()
                    return yaw_off(frame_for(kk)[2].cross(UP))
                e_ = math.radians(1.0)
                c_ = (f_at(ang + e_) - f_at(ang - e_)) / (2.0 * e_)
                if abs(c_) > 0.2:
                    dw = yaw_off(frame_for(k)[2].cross(UP))
                    tol = lim + math.radians(PARAMS.get("KNEE_TURN_SLACK", 3.0))
                    a1, a2 = (-tol - dw) / c_, (tol - dw) / c_
                    mx = math.radians(PARAMS["KNEE_TURN_MAX"])
                    info["band"] = (max(-mx, ang + min(a1, a2, 0.0)), min(mx, ang + max(a1, a2, 0.0)))
            if DEBUG:
                LAST.setdefault("knee_turns", []).append(dict(t=LAST.get("solving"), s=s, w=round(w_knee, 3),
                                 bend=round(bend, 1),
                                 tilt_hinge=round(tilt_hinge, 1), tilt_boot=round(tilt_boot, 1),
                                 diff0=round(math.degrees(yaw_off(frame_for(k_orig)[2].cross(UP))), 1),
                                 diff1=round(math.degrees(yaw_off(frame_for(k)[2].cross(UP))), 1),
                                 ang_full=round(math.degrees(ang_full), 1), ang=round(math.degrees(ang), 1)))
    if turn_only:
        return ang
    E, u_n, n_n, _ = frame_for(k)
    # rotation that carries (u_t, n_o) onto (u_n, n_n)
    B0 = Matrix((u_t, n_o, u_t.cross(n_o))).transposed()
    B1 = Matrix((u_n, n_n, u_n.cross(n_n))).transposed()
    R_al = (B1 @ B0.transposed()).to_quaternion()
    Rth = (R_al @ Rth0).normalized()
    # calf: change only the hinge angle
    c_o = (W0 - E0).normalized()
    th_o = math.atan2(u_t.cross(c_o).dot(n_o), u_t.dot(c_o))
    c_n = (S + axis * Dc - E).normalized()
    th_n = math.atan2(u_n.cross(c_n).dot(n_n), u_n.dot(c_n))
    q_rel = Rth0.inverted() @ Rc0
    Rc = (Rth @ Quaternion(leg.hinge_local, th_n - th_o) @ q_rel).normalized()
    # small leftover (non-hinge parts of the original knee): turn the whole leg about the hip onto A
    A1 = S + Rth @ leg.rel[leg.calf].translation + Rc @ leg.rel[leg.foot].translation
    v1, v2 = (A1 - S), (A - S)
    if v1.length > 1e-9 and v2.length > 1e-9:
        corr = v1.rotation_difference(v2)
        if angle_deg(corr) > 1e-4:
            Rth = (corr @ Rth).normalized()
            Rc = (corr @ Rc).normalized()
    return Rth, Rc


def _keep_leg(rig, s, S, A, Rf, Rt, M0, dh, heading=None, side=None, knee_w=1.0, turn=None):
    """A leg with nothing planned (a climb, frames outside every plant and swing): the original leg brought onto
    the ankle with only its constant offsets corrected (A), the knee turned toward the boot where the knee rule
    applies (heading given), and lifted out of the floor where the boot would sink into it (nothing is pulled
    to the floor)."""
    Rth, Rc = _solve_leg(rig, s, S, A, Rf, M0, heading, foot_side=side, knee_w=knee_w, turn=turn)
    low = _skinned_low(rig, s, S, Rth, Rc, Rf, Rt, M0, dh)
    if low < 0.0:
        _, A0, _ = _fk(rig, s, S, Rth, Rc, Rf)
        Rth, Rc = _solve_leg(rig, s, S, A0 + Vector((0.0, 0.0, -low)), Rf, M0, heading, foot_side=side,
                             knee_w=knee_w, turn=turn)
    return Rth, Rc


def _bend_deg(L1, L2, D):
    """Knee bend (degrees, 0 = straight) of a two-bone leg whose hip and ankle are D apart."""
    return math.degrees(math.acos(_clamp((D * D - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1.0, 1.0)))


def _src_bends(rig, clip):
    """The source's own knee bend per side per key (degrees, from its hip-to-ankle distance)."""
    out = {}
    for s in SIDES:
        leg = rig.legs[s]
        out[s] = [_bend_deg(leg.L1, leg.L2, (M[leg.foot].translation - M[leg.thigh].translation).length)
                  for M in clip.M]
    return out


def _plant_axes(rig, s, pl, t):
    """A plant's floor heading at time t (its anchor's turn, plus the skinned sole's heading where known): the
    boot's forward and side axes in armature space, level."""
    base = pl.plant if isinstance(pl, _Shifted) else pl
    tt = (t - pl.shift) if isinstance(pl, _Shifted) else t
    psi = base.psifun(tt) if base.psifun else base.psi
    if base.kyaw is not None:
        psi += base.kyaw(_clamp(tt, base.t_a, base.t_b))
    q = Quaternion(UP, psi)
    return q @ rig.geo[s]["heading"], q @ rig.geo[s]["lat"]


def _floor_heading(rig, s, R):
    """The boot's heading on the floor (level unit vector) for foot rotation R: its forward axis and its side
    axis turned a quarter turn onto the forward direction, both laid on the floor and added, so the heading
    stays defined however far the boot points down or rolls."""
    leg = rig.legs[s]
    G = R @ leg.restq[leg.foot].inverted()
    h0, l0 = rig.geo[s]["heading"], rig.geo[s]["lat"]
    sgn = 1.0 if UP.cross(l0).dot(h0) >= 0.0 else -1.0
    h = G @ h0
    f = sgn * UP.cross(G @ l0)
    v = Vector((h.x + f.x, h.y + f.y, 0.0))
    if v.length < 1e-9:
        v = Vector((h0.x, h0.y, 0.0))
    return v.normalized()


def _knee_heading(rig, s, R):
    """The boot heading the knee rule turns a knee toward: the yaw of the boot's forward axis (as the studio's
    checker reads a boot's heading) while it points less than 45 deg down or up, easing to _floor_heading by
    60 deg, where the forward axis laid on the floor stops meaning a heading."""
    leg = rig.legs[s]
    G = R @ leg.restq[leg.foot].inverted()
    h = G @ rig.geo[s]["heading"]
    fl = _floor_heading(rig, s, R)
    hf = Vector((h.x, h.y, 0.0))
    if hf.length < 1e-6:
        return fl
    pitch = math.degrees(math.asin(min(1.0, abs(h.z) / max(h.length, 1e-9))))
    w = smoothstep((pitch - 45.0) / 15.0)
    v = hf.normalized() * (1.0 - w) + fl * w
    return v.normalized() if v.length > 1e-9 else fl


def _knee_inputs(rig, s, st, Rf, kind):
    """What the knee rule turns a knee toward on one key: (the boot's forward and side axes in armature space,
    weight, limit in degrees or None for KNEE_FOOT_LIMIT), or (None, None, 0.0, None) for no turn. A planted
    foot: its own boot's floor heading (with the skinned sole's heading). A swing: the heading of the plant it
    left, at a weight that fades out over the first KNEE_SWING_FADE of the swing, then the next plant's, fading
    in over the last KNEE_SWING_FADE_IN, so the knee keeps the source's own facing in mid-swing. Not the swinging
    boot's own heading: a boot pointing down and twisting at toe-off turned the knee out after it (Skywright's
    walk L bowed 50 mm out at f47), and weighing that by how far the boot pointed down dropped the rule within
    three frames and the knee sprang back. Where the checker still reads a swinging knee against its boot (the
    boot within KNEE_GUARD_TILT of level), _knee_guard holds it within KNEE_SWING_GUARD of that boot. A jump's
    legs in the air the same way (the turns are smoothed and slew-limited over time after). None in a fall's
    swings (a raised or folded leg has no floor heading to match). Free keys (no plan): a climb's follow the boot,
    the others keep the source's knee."""
    leg = rig.legs[s]

    def axes(R):
        G = R @ leg.restq[leg.foot].inverted()
        return G @ rig.geo[s]["heading"], G @ rig.geo[s]["lat"]
    if st[0] == "plant":
        hd = _knee_heading(rig, s, Rf)
        if st[1].kyaw is not None:
            hd = Quaternion(UP, st[1].kyaw(st[4])) @ hd
        return hd, None, 1.0, None
    if st[0] == "free":
        if kind != "climb":
            return None, None, 0.0, None
        hd, sd = axes(Rf)
        return hd, sd, 1.0, None
    sw, u, tt = st[1], st[2], st[3]
    if kind == "fall":
        return None, None, 0.0, None
    fa = max(1e-3, PARAMS["KNEE_SWING_FADE"])
    fb = max(1e-3, PARAMS["KNEE_SWING_FADE_IN"])
    w_a = (1.0 - smoothstep(u / fa)) if sw.pa is not None else 0.0
    w_b = smoothstep((u - (1.0 - fb)) / fb) if sw.pb is not None else 0.0
    if max(w_a, w_b) <= 1e-4:
        return None, None, 0.0, None
    # the plant being left while its fade-out holds, the next one while its fade-in does (the two never overlap;
    # a blend of the two headings had no direction in a turn's step, whose plants face opposite ways)
    if w_a >= w_b:
        hd = _plant_heading(rig, s, sw.pa, sw.t_a)
    else:
        hd = _plant_heading(rig, s, sw.pb, sw.t_b)
    return hd, None, max(w_a, w_b), None


def _knee_guard(rig, s, st, Rf, kind):
    """A swing key's guard (_knee_inputs keeps the source's facing in mid-swing): the swinging boot's own floor
    heading (its forward axis laid on the floor, as the checker reads a boot's heading) while the boot lies within
    KNEE_GUARD_TILT of level in pitch and roll, so the knee is kept within KNEE_SWING_GUARD of it there; None
    elsewhere, on planted and free keys and in falls."""
    if st[0] != "swing" or kind == "fall" or PARAMS.get("KNEE_SWING_GUARD") is None:
        return None
    leg = rig.legs[s]
    G = Rf @ leg.restq[leg.foot].inverted()
    h = G @ rig.geo[s]["heading"]
    l = G @ rig.geo[s]["lat"]
    if h.length < 1e-9 or l.length < 1e-9:
        return None
    tilt = max(abs(math.degrees(math.asin(_clamp(h.z / h.length, -1.0, 1.0)))),
               abs(math.degrees(math.asin(_clamp(l.z / l.length, -1.0, 1.0)))))
    hf = Vector((h.x, h.y, 0.0))
    if tilt > PARAMS["KNEE_GUARD_TILT"] or hf.length < 1e-6:
        return None
    return hf.normalized()


def _plant_heading(rig, s, pl, t):
    """The heading the knee rule turns a knee toward on plant pl at time t (the swing's clock, so a plant seen
    one loop later is read at its own time): its boot's floor heading with the skinned sole's, as on the plant's
    own keys (_knee_inputs)."""
    _, Rf, _ = pl.pose(t)
    hd = _knee_heading(rig, s, Rf)
    if pl.kyaw is not None:
        hd = Quaternion(UP, pl.kyaw(t - pl.__dict__["shift"] if isinstance(pl, _Shifted) else t)) @ hd
    return hd


def _smooth_turns(vals, dt, periodic, dup, bands=None):
    """One leg's knee turns over the clip (radians per key), changing no faster than KNEE_TURN_RATE (degrees per
    frame; the mean of a forward-backward and a backward-forward slew limit, so a step becomes a centred ramp
    and a one- or two-frame spike is flattened) and then smoothed over KNEE_TURN_SMOOTH keys; then pulled back
    into each key's band (None: no band), where one is given, by KNEE_BAND_ROUNDS rounds of clamp and a light
    smooth, the last a clamp (so a guarded key's turn eases into the keys either side)."""
    n = len(vals)
    ring = periodic and dup and n > 2
    body = list(vals[:-1]) if ring else list(vals)
    m = len(body)
    r = math.radians(PARAMS["KNEE_TURN_RATE"]) * dt
    if m >= 2 and r > 0.0:
        ext = body * 3 if periodic else body

        def slew(x, rev):
            y = list(x)
            prev = None
            for i in (range(len(y) - 1, -1, -1) if rev else range(len(y))):
                if prev is not None:
                    y[i] = _clamp(y[i], prev - r, prev + r)
                prev = y[i]
            return y
        a = slew(slew(ext, False), True)
        b = slew(slew(ext, True), False)
        mix = [0.5 * (x + y) for x, y in zip(a, b)]
        body = mix[m:2 * m] if periodic else mix
    body = _gauss(body, PARAMS["KNEE_TURN_SMOOTH"], periodic)
    if bands is not None and any(b is not None for b in bands):
        bb = list(bands[:-1]) if ring else list(bands)
        rounds = int(PARAMS.get("KNEE_BAND_ROUNDS", 4))
        for it in range(rounds):
            body = [min(max(x, b[0]), b[1]) if b is not None else x for x, b in zip(body, bb)]
            if it < rounds - 1:
                body = _gauss(body, 0.5 * PARAMS["KNEE_TURN_SMOOTH"], periodic)
    if ring:
        body.append(body[0])
    return body


def _toe_down(rig, s, Rf, Rt, d):
    """The foot (and its toes with it) turned toes-down by d radians about the foot's own side axis through the
    ankle joint (the ankle point stays where it is). Returns (Rf, Rt)."""
    leg = rig.legs[s]
    G = Rf @ leg.restq[leg.foot].inverted()
    q = Quaternion((G @ rig.geo[s]["lat"]).normalized(), d)
    return (q @ Rf).normalized(), (q @ Rt).normalized()


def _ankle_caps(rig, clip, res, prev, periodic, dup):
    """The ankle cap (ANKLE_DORSI_MAX, ANKLE_PLANTAR_MAX) from a solve: per side, each key's ankle angle past a
    cap (after what prev, the caps already in that solve, took off) is added to prev and eased over time (spread
    ANKLE_CAP_EASE_KEYS keys each way and smoothed over as many, never below what a key needs), signed: > 0 toes down (past the dorsiflexion
    cap), < 0 toes up (past the plantarflexion cap). Returns (plan, the most any key exceeded a cap in that
    solve, degrees); plan["free"] holds the turns of keys without a plant (for _solve_once), plan["plants"] the
    pitch changes of planted keys per plant (_apply_caps puts them in), None when both caps are off."""
    up, down = PARAMS.get("ANKLE_DORSI_MAX"), PARAMS.get("ANKLE_PLANTAR_MAX")
    ease = int(PARAMS.get("ANKLE_CAP_EASE_KEYS", 1))
    n = clip.n
    if up is None and down is None:
        return None, 0.0
    total = {}
    worst = 0.0
    own = PARAMS.get("ANKLE_CAP_SWING_OWN")
    for s in SIDES:
        pos, neg = [], []
        is_pl = [res.tgt[s][i][3][0] == "plant" for i in range(n)]
        for i in range(n):
            Rth, Rc, Rf, Rt = res.out[s][i]
            a = _ankle_dorsi(rig, s, Rc, Rf)
            st_i = res.tgt[s][i][3]
            up_i = up
            if up is not None and st_i[0] == "plant":
                pl_i = st_i[1].plant if isinstance(st_i[1], _Shifted) else st_i[1]
                up_i = (PARAMS.get("ANKLE_DORSI_MAX_SLIDE") if getattr(pl_i, "sliding", False) else None) or \
                    PARAMS.get("ANKLE_DORSI_MAX_PLANTED") or up
            ex_u = a - up_i if up is not None else -1e9
            ex_d = -a - down if down is not None else -1e9
            if st_i[0] == "plant":
                # a planted key asks only what pitching its foot gives without leaving the floor: a heel strike's
                # toe-up for the dorsiflexion cap, a heel-off's lift for the plantarflexion cap
                pr = math.degrees(st_i[2])
                ex_u = min(ex_u, pr) if pr >= 0.0 else ex_u
                ex_d = min(ex_d, -pr) if pr <= 0.0 else min(ex_d, 0.0)
            worst = max(worst, ex_u, ex_d)
            base = prev["total"][s][i] if prev else 0.0
            pos.append(max(base, 0.0) + max(0.0, math.radians(ex_u)))
            neg.append(max(-base, 0.0) + max(0.0, math.radians(ex_d)))
        ring = periodic and dup and n > 2
        sms = []
        for tot in (pos, neg):
            body = tot[:-1] if ring else tot
            m = len(body)

            def _spread(vals):
                sp = [max(vals[(j + k) % m] if periodic else vals[min(max(j + k, 0), m - 1)]
                          for k in range(-ease, ease + 1)) for j in range(m)]
                return _gauss(sp, float(ease), periodic)
            sm = _spread(body)
            if own and any(is_pl[:m]) and not all(is_pl[:m]):
                # swing keys: spread from swing keys only
                sm_f = _spread([0.0 if is_pl[j] else body[j] for j in range(m)])
                sm = [sm[j] if is_pl[j] else sm_f[j] for j in range(m)]
            sm = [max(a_, b_) for a_, b_ in zip(sm, body)]
            if PARAMS.get("JUMP_LAND_SOURCE"):
                # 1.7 (review-6 ground-r6-1): a jump's landing hold keeps the corrected source's own pitch, so the
                # caps' spread from the air keys before it stops at the hold (it flattened Skywright's R53 boot 2.7 deg
                # a frame before the touch, where the source's own ankle was within the cap); a hold key past a cap
                # still takes its own turn
                for j in range(m):
                    st_j = res.tgt[s][j][3]
                    if st_j[0] == "swing" and hasattr(st_j[1], "in_land_hold") and st_j[1].in_land_hold(st_j[3]):
                        sm[j] = body[j]
            if ring:
                sm.append(sm[0])
            sms.append(sm)
        total[s] = [a_ - b_ for a_, b_ in zip(*sms)]
    plan = {"total": total, "free": {s: [0.0] * n for s in SIDES}, "plants": {s: [] for s in SIDES}}
    for s in SIDES:
        by_plant = {}
        for i in range(n):
            st = res.tgt[s][i][3]
            if st[0] == "plant":
                pl = st[1].plant if isinstance(st[1], _Shifted) else st[1]
                by_plant.setdefault(id(pl), (pl, []))[1].append((st[4], total[s][i]))
            else:
                plan["free"][s][i] = total[s][i]
        for pl in getattr(res, "plants", {}).get(s, []):
            pts = sorted(by_plant.get(id(pl), (pl, []))[1])
            plan["plants"][s].append((pl, pts))
    return plan, worst


def _interp1(t, ts, vs):
    """Piecewise-linear value at t of the samples (ts ascending, vs), held at the ends."""
    if t <= ts[0]:
        return vs[0]
    if t >= ts[-1]:
        return vs[-1]
    j = bisect.bisect_right(ts, t)
    t0_, t1_ = ts[j - 1], ts[j]
    x = (t - t0_) / (t1_ - t0_) if t1_ > t0_ else 0.0
    return vs[j - 1] + (vs[j] - vs[j - 1]) * x


def _apply_caps(plan):
    """Put a cap plan's pitch changes into its plants (_Plant.dcap, a function of the plant's time) and note them
    in the plants' events (ankle_cap_deg, signed as in _ankle_caps: the largest, and the frames where it is over
    1 degree)."""
    for s in SIDES:
        for pl, pts in plan["plants"][s]:
            for k in ("ankle_cap_deg", "ankle_cap_from", "ankle_cap_to"):
                pl.events.pop(k, None)
            if not pts or max(abs(v) for _, v in pts) <= 1e-6:
                pl.dcap = None
                continue
            ts = [p_[0] for p_ in pts]
            vs = [p_[1] for p_ in pts]
            pl.dcap = (lambda ts_, vs_: (lambda t: _interp1(t, ts_, vs_)))(ts, vs)
            pl.events["ankle_cap_deg"] = round(math.degrees(max(vs, key=abs)), 2)
            on = [t_ for t_, v_ in pts if abs(v_) > math.radians(1.0)]
            if on:
                pl.events["ankle_cap_from"], pl.events["ankle_cap_to"] = round(min(on), 3), round(max(on), 3)


def _toe_limit(st):
    """The toe bend limit (degrees) for a key in state st: TOE_BEND_MAX, or in a swing TOE_BEND_MAX_AIR away from
    its plants (eased from TOE_BEND_MAX over TOE_AIR_EASE_S next to each). None: no limit."""
    lim = PARAMS["TOE_BEND_MAX"]
    air = PARAMS.get("TOE_BEND_MAX_AIR")
    if not lim or air is None or st[0] != "swing" or air >= lim:
        return lim
    sw, tt = st[1], st[3]
    d = math.inf
    if sw.pa is not None:
        d = min(d, tt - sw.t_a)
    if sw.pb is not None:
        d = min(d, sw.t_b - tt)
    ease = max(PARAMS.get("TOE_AIR_EASE_S", 0.0) * _fps(), 1e-6)
    return air + (lim - air) * (1.0 - smoothstep(max(d, 0.0) / ease))


def _toe_curl_limit(st, kind=None):
    """1.7: how far the toes may bend down against the foot (degrees) for a key in state st: TOE_CURL_MAX_AIR in a
    swing away from its plants, eased out over TOE_AIR_EASE_S next to each (no limit at the plant); None: no limit
    (plants, free keys, falls and climbs, or TOE_CURL_MAX_AIR None)."""
    air = PARAMS.get("TOE_CURL_MAX_AIR")
    if air is None or st[0] != "swing" or kind in ("fall", "climb", "keep"):
        return None
    sw, tt = st[1], st[3]
    d = math.inf
    if sw.pa is not None:
        d = min(d, tt - sw.t_a)
    if sw.pb is not None:
        d = min(d, sw.t_b - tt)
    if d <= 1e-6:
        return None
    ease = PARAMS.get("TOE_CURL_EASE_S", 0.0) * _fps()
    if ease <= 1e-6:
        return air
    w = smoothstep(d / ease)
    if w <= 1e-6:
        return None
    return air + 85.0 * (1.0 - w)


def _hinge_toe(rig, s, Rf, Rt):
    """1.7 (TOE_HINGE): the toes turned against the foot only about the boot's side axis (the ball crease, level and
    square to the sole's long axis at rest, the axis foot_check reads toe_yaw and toe_roll about): their yaw and roll
    against the foot are taken out, their bend kept. Returns Rt."""
    leg = rig.legs[s]
    Gf = Rf @ leg.restq[leg.foot].inverted()
    Gt = Rt @ leg.restq[leg.toe].inverted()
    ax = UP.cross(rig.geo[s]["heading"])
    if ax.length < 1e-9:
        return Rt
    _, tw = swing_twist(Gf.inverted() @ Gt, ax.normalized())
    return (Gf @ tw @ leg.restq[leg.toe]).normalized()


def _cap_toe(rig, s, Rf, Rt, lim=None, curl=None):
    """The toes bent up at most lim (default TOE_BEND_MAX) against the foot, easing in from 5 degrees below it; 1.7:
    and down at most curl degrees (None: no limit), easing in from 5 degrees inside it. Returns Rt."""
    lim = PARAMS["TOE_BEND_MAX"] if lim is None else lim
    if not lim and curl is None:
        return Rt
    leg = rig.legs[s]
    fwd = rig.geo[s]["fwd"].normalized()
    Gf = Rf @ leg.restq[leg.foot].inverted()
    v = (Gf.inverted() @ (Rt @ leg.restq[leg.toe].inverted())) @ fwd  # the boot's forward, turned by the toes
    bend = math.degrees(math.atan2(v.z, v.dot(fwd)))  # against the foot (as foot_check reads)
    lat = Gf @ rig.geo[s]["lat"]
    if lim:
        soft = lim - 5.0
        if bend > soft:
            ex = bend - (soft + 5.0 * math.tanh((bend - soft) / 5.0))
            return (Quaternion(lat, math.radians(ex)) @ Rt).normalized()
    if curl is not None:
        soft = max(0.0, curl - 5.0)
        if bend < -soft:
            span = max(curl - soft, 1e-6)
            ex = bend + (soft + span * math.tanh((-bend - soft) / span))
            return (Quaternion(lat, math.radians(ex)) @ Rt).normalized()
    return Rt


def _hip_rise(rig, clip, timelines, phases, median=False, drop=False):
    """How far the hips rise for the whole clip (raw metres): levelling a planted boot on the floor lifts its
    ankle above the source's (by the height error and the sole's tilt: 5.7 mm in Skywright's walk), which at a
    near-straight knee turned 3 degrees of bend into 16-21. On each key where a foot is planted flat (not while
    the heel rocks it down or lifts at push-off), the flat planted leg the source holds straightest (the one
    bearing the weight) says how far the hips must rise for it to keep the source's own hip-to-ankle distance.
    Heel-strike gaits (walk, push) take the median of those (their stances repeat: the weight-bearing leg keeps
    the source's bend through mid-stance, 5.7 mm in Skywright's walk); other clips the lower quartile (so most
    keys come out no straighter than the source; a run's push-off keeps its bend).
    At most HIP_RISE_MAX_FINAL. drop (standing clips): the value may also be negative, a drop of at most
    HIP_STAND_DROP_MAX_FINAL, where flattening a raised heel (a tiptoe stance) lowers the planted ankles: the
    hips come down with them, so the knees keep the source's bend instead of locking straight. The knee-minimum
    hip drop that follows works on top of it."""
    lim = PARAMS["HIP_RISE_MAX_FINAL"] / (getattr(rig, "k_final", None) or 1.0)
    if lim <= 0.0:
        return 0.0
    rises = []
    for i, ph in enumerate(phases):
        best = None
        for s in SIDES:
            A, _, _, st = timelines[s].eval(ph)
            if st[0] != "plant" or abs(st[2]) > 1e-4:
                continue
            leg = rig.legs[s]
            S = clip.M[i][leg.thigh].translation
            D_src = (clip.M[i][leg.foot].translation - S).length
            d = A - S
            dxy2 = d.x * d.x + d.y * d.y
            if D_src * D_src <= dxy2:
                continue
            r = d.z + math.sqrt(D_src * D_src - dxy2)
            th = _bend_deg(leg.L1, leg.L2, D_src)
            if best is None or th < best[0]:
                best = (th, r)
        if best is not None:
            rises.append(best[1])
    if len(rises) < 3:
        return 0.0
    rises.sort()
    q = rises[len(rises) // 2] if median else rises[len(rises) // 4]
    lo = -PARAMS.get("HIP_STAND_DROP_MAX_FINAL", 0.0) / (getattr(rig, "k_final", None) or 1.0) if drop else 0.0
    return _clamp(q, lo, lim)


def _strike_shift(rig, clip, timelines, phases, rise, cycle_info):
    """Reach with the hips raised (cycles). Gaits with a heel strike (walk, push): a plant whose leg would have
    to be straighter than the knee minimums over its loading (the first STRIKE_SHIFT_SHARE of its stance) moves
    back along the travel just far enough (at most STRIKE_SHIFT_MAX of the height), so the hips needn't dip at
    that strike: Skywright's right foot lands far ahead and then skates back fast in the source, and placed at
    its strike its planted leg over-stretched in the frames after, dipping the hips 4-5 mm at the right strikes
    only (a limp). Runs: the push-off reach shift (pushoff_knee) worked out again with the raised hips. Changes
    the plants and rebuilds the swings; returns {side: [shift per plant, mm raw, + back / - forward]}."""
    G = PARAMS["GAITS"].get(cycle_info.get("gait"), {})
    vx, vy = cycle_info["vel"]
    sp = math.hypot(vx, vy)
    if sp < 1e-9 or not (G.get("rock") or G.get("pushoff_knee")):
        return {}
    up = Vector((0.0, 0.0, rise))
    out = {}
    if G.get("pushoff_knee"):
        tr, fwd = cycle_info.get("thigh_tr"), cycle_info.get("fwd_xy")
        if tr is None or fwd is None or rise <= 0.0:
            return {}

        class _Raised:
            def __init__(self, track):
                self.track = track

            def at(self, t):
                return self.track.at(t) + up
        for s in SIDES:
            out[s] = []
            for pl in timelines[s].plants:
                ev = pl.events
                if getattr(pl, "kind", None) != "roll" or not all(
                        k in ev for k in ("heel_strike", "foot_flat", "heel_off", "toe_off")):
                    continue
                done = ev.get("reach_shift_mm_raw", 0.0) / 1000.0
                room = PARAMS["REACH_SHIFT_MAX"] * rig.height - done
                dlt = 0.0
                if room > 0.0:
                    dlt = _reach_shift(rig, s, pl, _Raised(tr[s]), (ev["heel_strike"], ev["foot_flat"]),
                                       (ev["heel_off"], ev["toe_off"]), fwd, G["pushoff_knee"], room)
                if dlt > 0.0:
                    pl.c_xy += fwd * dlt
                    ev["reach_shift_mm_raw"] = round(1000 * (done + dlt), 2)
                out[s].append(-round(1000 * dlt, 2))
            if any(out[s]):
                timelines[s].rebuild_swings()
        return out
    f3 = Vector((-vx / sp, -vy / sp, 0.0))
    src_bend = _src_bends(rig, clip)
    share = PARAMS["STRIKE_SHIFT_SHARE"]
    dmax = PARAMS["STRIKE_SHIFT_MAX"] * rig.height
    for s in SIDES:
        leg = rig.legs[s]
        rows = {}
        for i, ph in enumerate(phases):
            A, _, _, st = timelines[s].eval(ph)
            if st[0] != "plant" or getattr(st[1], "kind", None) != "roll":
                continue
            pl = st[1]
            if (st[4] - pl.t_a) / max(1e-6, pl.t_b - pl.t_a) > share:
                continue
            kmin = PARAMS["KNEE_MIN_PLANTED"]
            if st[2] > 1e-4:
                kmin = max(kmin, PARAMS["KNEE_MIN_STRIKE"])
            kmin = min(kmin, max(src_bend[s][i], PARAMS["KNEE_MIN_PLANTED"]))
            r = A - (clip.M[i][leg.thigh].translation + up)
            rows.setdefault(id(pl), (pl, []))[1].append((r, _knee_dist(leg.L1, leg.L2, kmin)))
        out[s] = []
        for pl, rs in rows.values():
            def over(d):
                return max((r - f3 * d).length - lim for r, lim in rs)
            need = 0.0
            if over(0.0) > 0.0:
                lo, hi = 0.0, dmax
                if over(hi) > 0.0:
                    need = hi
                else:
                    for _ in range(40):
                        mid = 0.5 * (lo + hi)
                        if over(mid) > 0.0:
                            lo = mid
                        else:
                            hi = mid
                    need = hi
                pl.c_xy = pl.c_xy - f3.xy * need
            pl.events["strike_shift_mm_raw"] = round(1000 * need, 2)
            out[s].append(round(1000 * need, 2))
        if any(out[s]):
            timelines[s].rebuild_swings()
    return out


def _skinned_low(rig, s, S, Rth, Rc, Rf, Rt, M, dh):
    """Lowest point of the boot above the floor (skinned when the skin is known, else the rigid model)."""
    if s in getattr(rig, "skin", {}):
        V = skin_verts(rig, s, S, Rth, Rc, Rf, Rt, M, dh)
        return float(V[:, 2].min()) - rig.floor
    _, A, _ = _fk(rig, s, S, Rth, Rc, Rf)
    return boot_low(rig, s, A, Rf, Rt)[0] - rig.floor


def _key_at(clip, t):
    """1.7: the index of the clip key at time t (None if no key sits within 0.01 frame of it)."""
    ts = clip.times
    j = bisect.bisect_left(ts, t - 0.01)
    if j < len(ts) and abs(ts[j] - t) <= 0.01:
        return j
    return None


def _src_skin_low(rig, clip, s, i):
    """1.7: the corrected source's skinned lower boot at key i, its lowest point above the floor (raw m): the source's
    own leg with the clip's foot and toe offsets taken out and its height error (cached on the clip)."""
    cache = clip.__dict__.setdefault("_src_low", {})
    key = (s, i)
    if key not in cache:
        leg = rig.legs[s]
        M = clip.M[i]
        d = clip.side[s]
        S = M[leg.thigh].translation.copy()
        Rth, Rc = M[leg.thigh].to_quaternion(), M[leg.calf].to_quaternion()
        if s in getattr(rig, "skin", {}):
            V = skin_verts(rig, s, S, Rth, Rc, d["Rf"][i], d["Rt"][i], M, Vector((0.0, 0.0, 0.0)))
            _, A, _ = _fk(rig, s, S, Rth, Rc, d["Rf"][i])
            cache[key] = float(V[:, 2].min()) + (d["A"][i].z - A.z) - rig.floor
        else:
            cache[key] = boot_low(rig, s, d["A"][i], d["Rf"][i], d["Rt"][i])[0] - rig.floor
    return cache[key]


def _ankle_angle(rig, s, Rc, Rf):
    """Foot pitch relative to the shin, from the rest relation (deg; + = toes toward the shin)."""
    leg = rig.legs[s]
    Gc = Rc @ leg.restq[leg.calf].inverted()
    Gf = Rf @ leg.restq[leg.foot].inverted()
    d0 = rig.geo[s]["heading"]
    v = (Gc.inverted() @ Gf) @ d0
    return math.degrees(math.atan2(v.z, v.dot(d0)))


def _ankle_dorsi(rig, s, Rc, Rf):
    """How far the ankle bends the toes toward the shin (deg): the foot's turn against the calf (both from the
    rest pose, in rest axes) as a rotation vector, along the boot's side axis (+ = toes up). The same measure as
    a pure toes-up turn of the Foot bone about that axis, which is how the boot's weights are tested."""
    leg = rig.legs[s]
    Gc = Rc @ leg.restq[leg.calf].inverted()
    Gf = Rf @ leg.restq[leg.foot].inverted()
    q = (Gc.inverted() @ Gf).normalized()
    if q.w < 0:
        q = -q
    rv = quat_log(q)
    return -math.degrees(rv.dot(rig.geo[s]["lat"]))


def _ankle_roll(rig, s, Rc, Rf):
    """How far the ankle rolls the foot against the shin (deg, + the foot's left side up): the foot's turn
    against the calf (both from rest, in rest axes) as a rotation vector, along the boot's long axis."""
    leg = rig.legs[s]
    Gc = Rc @ leg.restq[leg.calf].inverted()
    Gf = Rf @ leg.restq[leg.foot].inverted()
    q = (Gc.inverted() @ Gf).normalized()
    if q.w < 0:
        q = -q
    return math.degrees(quat_log(q).dot(rig.geo[s]["fwd"]))


def _roll_caps(rig, clip, res, k_final):
    """Sliding boots (a fall's slide) under a shin that leans sideways: each key's ankle roll past ANKLE_ROLL_MAX
    is taken off by tipping the boot onto the side edge of its sole (the plant's roll track), eased over the
    keys around it (spread 2 keys, smoothed), as the source's boot rides up on its edge. Planted (not sliding)
    boots stay flat. Returns the largest excess before this pass (degrees); changes the plants."""
    lim = PARAMS.get("ANKLE_ROLL_MAX")
    if not lim:
        return 0.0
    worst = 0.0
    for s in SIDES:
        by_plant = {}
        for i in range(clip.n):
            st = res.tgt[s][i][3]
            if st[0] != "plant":
                continue
            pl = st[1].plant if isinstance(st[1], _Shifted) else st[1]
            if not getattr(pl, "sliding", False):
                continue
            Rth, Rc, Rf, Rt = res.out[s][i]
            r = _ankle_roll(rig, s, Rc, Rf)
            ex = r - lim if r > lim else (r + lim if r < -lim else 0.0)
            worst = max(worst, abs(ex))
            by_plant.setdefault(id(pl), (pl, []))[1].append((st[4], ex))
        for pl, pts in by_plant.values():
            pts.sort()
            ts = [p_[0] for p_ in pts]
            old = [pl.roll(tt) if pl.roll is not None else 0.0 for tt in ts]
            # the boot turns by minus the excess (its roll against the shin falls by about as much)
            want = [o - math.radians(e) for o, (_, e) in zip(old, pts)]
            if max(abs(w) for w in want) < 1e-5:
                pl.roll = None
                continue
            pos = [max(0.0, w) for w in want]
            neg = [max(0.0, -w) for w in want]
            sm = []
            for arr in (pos, neg):
                m = len(arr)
                spread = [max(arr[min(max(j + k, 0), m - 1)] for k in range(-2, 3)) for j in range(m)]
                g_ = _gauss(spread, 1.5, False)
                sm.append([max(a_, b_) for a_, b_ in zip(g_, arr)])
            vals = [a_ - b_ for a_, b_ in zip(*sm)]
            # zero at the plant's ends' outside: eased from the first and to the last key
            pl.roll = (lambda ts_, vs_: (lambda t: _interp1(t, ts_, vs_)))(ts, vals)
            pl.events["edge_roll_deg"] = round(math.degrees(max(vals, key=abs)), 2)
    return worst


class _Result:
    pass


def _phases(clip, cycle_info, times=None):
    """Timeline time (clip time, or phase for cycles) of every key (or of the given clip times)."""
    times = clip.times if times is None else times
    if cycle_info is None:
        return list(times)
    warp = cycle_info["phase_warp"]
    base = 0.0 if cycle_info["phase"] is not None else clip.t0
    if abs(warp - 1.0) < 1e-9 and cycle_info["phase"] is None:
        return list(times)
    return [base + (t - clip.t0) * warp for t in times]


def _solve_clip(rig, clip, timelines, k_final, kind, cycle_info=None, log=None):
    """Targets per key, hip height, IK, swing limits, then the skinned-boot contact pass (which nudges each
    plant so the skinned boot, not just its rigid model, sits on the floor without slipping) and a re-solve."""
    n = clip.n
    phases = _phases(clip, cycle_info)
    # the hip keeps its own motion: it rises by the planted ankles' rise (a constant for the clip), and its
    # height may drop below that where a leg would over-stretch; nothing else
    rise = 0.0
    if kind in ("cycle", "standing", "turn", "jump", "other"):
        heel_gait = kind == "cycle" and bool(PARAMS["GAITS"].get((cycle_info or {}).get("gait"), {}).get("rock"))
        rise = _hip_rise(rig, clip, timelines, phases, median=heel_gait, drop=kind == "standing")
    shifts = {}
    if kind == "cycle" and cycle_info is not None:
        # the plants placed for the raised hips (heel strikes: no dip at a strike; runs: the push-off bend)
        shifts = _strike_shift(rig, clip, timelines, phases, rise, cycle_info)
    dhip0 = [Vector((0.0, 0.0, rise)) for _ in range(n)]
    periodic, dup = _ring(clip, cycle_info)
    gait = cycle_info.get("gait") if cycle_info else None
    res = _solve_once(rig, clip, timelines, k_final, kind, phases, dhip0, periodic, dup, gait)
    if kind not in ("jump", "fall", "climb") and max(res.hip_drop) > rig.u(0.0005):
        # the swing limits raise a foot next to its plant (landing clearance) after the hip drop was worked out
        # for the lower target: solve again with that lift, so the hips come down only as far as the swing the
        # foot really takes needs (the hips dipped 4-6 mm at every heel strike of the walk for a target the
        # foot never took, bending the striking knee 16-19 degrees against the source's 4)
        res = _solve_once(rig, clip, timelines, k_final, kind, phases, dhip0, periodic, dup, gait, lift=res.lift)
    res.plants = {s: list(timelines[s].plants) for s in SIDES}
    # the ankle cap: where a key bends the ankle past ANKLE_DORSI_MAX (ANKLE_DORSI_MAX_PLANTED on a plant), feet
    # in the air point the toes down by the excess and planted feet land with less toe up or lift a heel that is
    # already lifting further (past ANKLE_PLANTAR_MAX: the heel lifted less, the toes turned up), never taking a
    # sole off the floor; eased over time; two passes (lifting a heel moves the ankle, which changes the shin a
    # little)
    caps, cap_log = None, []
    for it in range(3):
        plan, worst = _ankle_caps(rig, clip, res, caps, periodic, dup)
        cap_log.append(round(worst, 2))
        if plan is None or worst <= (0.0 if caps is None else 0.5) or it == 2:
            break
        caps = plan
        _apply_caps(caps)
        for s in SIDES:
            timelines[s].rebuild_swings()
        res = _solve_once(rig, clip, timelines, k_final, kind, phases, dhip0, periodic, dup, gait,
                          caps=caps["free"], lift=res.lift)
        res.plants = {s: list(timelines[s].plants) for s in SIDES}
    free_caps = caps["free"] if caps else None
    # sliding boots tipped onto an edge where a levelled boot would roll the ankle past ANKLE_ROLL_MAX
    res.roll_log = []
    if kind == "fall":
        for it in range(3):
            worst = _roll_caps(rig, clip, res, k_final)
            res.roll_log.append(round(worst, 2))
            if worst <= 0.5:
                break
            for s in SIDES:
                timelines[s].rebuild_swings()
            res2 = _solve_once(rig, clip, timelines, k_final, kind, phases, dhip0, periodic, dup, gait,
                               caps=free_caps, lift=res.lift)
            res2.plants, res2.roll_log = res.plants, res.roll_log
            res = res2
    res.skin_log = []
    if getattr(rig, "skin", None):
        for it in range(3):
            worst = _skin_contact(rig, clip, res, k_final, ring=periodic, dup=dup)
            res.skin_log.append(worst)
            if worst < rig.u(0.0002):
                break
            for s in SIDES:
                timelines[s].rebuild_swings()
            log_prev = res.skin_log
            res = _solve_once(rig, clip, timelines, k_final, kind, phases, dhip0, periodic, dup, gait,
                              caps=free_caps, lift=res.lift)
            res.skin_log = log_prev
        else:
            # not settled in three passes (a boot whose skin bends with the leg): one more pass that only
            # sets the height, with the sole's level and heading kept as they are
            worst = _skin_contact(rig, clip, res, k_final, ring=periodic, dup=dup, height_only=True)
            res.skin_log.append(worst)
            if worst >= rig.u(0.0002):
                for s in SIDES:
                    timelines[s].rebuild_swings()
                log_prev = res.skin_log
                res = _solve_once(rig, clip, timelines, k_final, kind, phases, dhip0, periodic, dup, gait,
                                  caps=free_caps, lift=res.lift)
                res.skin_log = log_prev
    res.hip_rise = rise
    res.plant_shifts = shifts
    res.cap_log = cap_log
    res.caps = caps
    return res


def _ring(clip, cycle_info):
    """(periodic, dup): does the motion loop, and is the last key the loop end (a copy of the first)?
    A cycle played over whole frames may end between keys: its loop end is then an extra whole frame."""
    if cycle_info is not None:
        return True, bool(cycle_info.get("dup_last", True))
    return bool(clip.closed), bool(clip.closed)


def _solve_once(rig, clip, timelines, k_final, kind, phases, dhip0, periodic, dup=True, gait=None, caps=None,
                lift=None):
    """One solve of the clip. caps: per side, per key, the toe-down turn (radians; < 0: toes up) that keeps the
    ankle within ANKLE_DORSI_MAX and ANKLE_PLANTAR_MAX on keys without a plant (planted keys carry theirs in the
    plant: _Plant.dcap). lift: per side, per key, how far an earlier solve's swing limits moved each swing key's
    ankle target (landing clearance raises the foot next to a plant): the hip drop is worked out for the target
    the swing really has (res.lift gives this solve's)."""
    n = clip.n
    push_knee = PARAMS["GAITS"].get(gait, {}).get("push_knee_min", 0.0) if kind == "cycle" else 0.0
    stance_knee = PARAMS["GAITS"].get(gait, {}).get("stance_knee_min", 0.0) if kind == "cycle" else 0.0
    tgt = {s: [list(timelines[s].eval(ph)) for ph in phases] for s in SIDES}
    raw = {s: [(t[0].copy(), t[1].copy(), t[2].copy()) for t in tgt[s]] for s in SIDES}
    for s in SIDES:  # toes bent no further than a boot can (keys with no plant: a plant's toes stay on the floor)
        for i, t in enumerate(tgt[s]):
            if t[3][0] != "plant":
                if caps is not None and abs(caps[s][i]) > 1e-6:
                    t[1], t[2] = _toe_down(rig, s, t[1], t[2], caps[s][i])
                if PARAMS.get("TOE_HINGE") and kind not in ("climb", "keep", "fall"):
                    t[2] = _hinge_toe(rig, s, t[1], t[2])
                t[2] = _cap_toe(rig, s, t[1], t[2], _toe_limit(t[3]), _toe_curl_limit(t[3], kind))
    src_bend = _src_bends(rig, clip)
    ank = {s: {} for s in SIDES}  # the swing ankle turn _swing_limits has given each key so far
    dhip = [d.copy() for d in dhip0]
    planted = {s: [t[3][0] == "plant" for t in tgt[s]] for s in SIDES}

    def heading(s, Rf):
        leg = rig.legs[s]
        return (Rf @ leg.restq[leg.foot].inverted()) @ rig.geo[s]["heading"]

    def side_of(s, Rf):
        leg = rig.legs[s]
        return (Rf @ leg.restq[leg.foot].inverted()) @ rig.geo[s]["lat"]
    # hip drop where a leg would over-stretch: planted legs keep the knee bent at least KNEE_MIN_PLANTED,
    # swinging legs (reaching for a plant or just leaving one) KNEE_MIN_REACH, a leg just leaving one by at most
    # LEAVE_DROP_MAX_FINAL; in jumps and falls only planted legs count (legs may straighten in the air)
    swing_counts = kind not in ("jump", "fall", "climb")
    A_start = {s: [t[0].copy() for t in tgt[s]] for s in SIDES}
    for it in range(3):
        need = []
        for i in range(n):
            dmax = 0.0
            for s in SIDES:
                if not planted[s][i] and not swing_counts:
                    continue
                leg = rig.legs[s]
                S = clip.M[i][leg.thigh].translation + dhip[i]
                A = tgt[s][i][0]
                if lift is not None and not planted[s][i]:
                    A = A + lift[s][i]
                st_ = tgt[s][i][3]
                kmin = PARAMS["KNEE_MIN_PLANTED"] if planted[s][i] else PARAMS["KNEE_MIN_REACH"]
                if kind == "cycle" and ((planted[s][i] and st_[0] == "plant" and st_[2] > 1e-4)
                                        or (not planted[s][i] and st_[0] == "swing" and st_[2] >= 0.5)):
                    kmin = max(kmin, PARAMS["KNEE_MIN_STRIKE"])
                if push_knee and planted[s][i] and st_[0] == "plant" and st_[2] < -1e-4:
                    # a run's push-off: the hip settles a little so the knee is still bent as the toe leaves
                    kmin = max(kmin, push_knee)
                if stance_knee and planted[s][i] and st_[0] == "plant":
                    # a push leans into its effort: the planted knee never locks straight through the stance
                    kmin = max(kmin, stance_knee)
                guard = PARAMS.get("KNEE_STAND_GUARD")
                if kind == "standing" and planted[s][i] and guard and src_bend[s][i] > guard[0]:
                    kmin = max(kmin, guard[1])  # a standing knee the source bends never locks straight
                # never more bend than the source has on this key (the source's upright legs stay upright)
                floor_k = PARAMS["KNEE_MIN_PLANTED"] if planted[s][i] else PARAMS["KNEE_MIN_SWING"]
                kmin = min(kmin, max(src_bend[s][i], floor_k))
                lim = _knee_dist(leg.L1, leg.L2, kmin)
                dxy = (A.xy - S.xy).length
                dz = (S.z - A.z) if dxy >= lim else (S.z - A.z) - math.sqrt(lim * lim - dxy * dxy)
                if not planted[s][i] and st_[0] == "swing" and st_[2] < 0.5:
                    # the total, not per pass
                    dz = min(dz, PARAMS["LEAVE_DROP_MAX_FINAL"] / k_final - (dhip0[i].z - dhip[i].z))
                dmax = max(dmax, dz)
                if DEBUG and it == 0:
                    LAST.setdefault("hip_needs", []).append((clip.times[i], s, planted[s][i], tgt[s][i][3][0],
                                                             round(1000 * dz, 1), round(1000 * dxy, 1),
                                                             round(1000 * lim, 1)))
            need.append(max(0.0, dmax))
        if max(need) < rig.u(0.0002):
            break
        if periodic and dup:
            env = _envelope(need[:-1], 2, 1.5, True)
            env.append(env[0])
        elif periodic:
            env = _envelope(need, 2, 1.5, True)
        else:
            env = _envelope(need, 2, 1.5, False)
        for i in range(n):
            dhip[i] = dhip[i] + Vector((0.0, 0.0, -env[i]))
    _ease_knees(rig, clip, tgt, dhip, planted, kind, periodic, dup)
    hip_drop = [-(d.z - d0.z) for d, d0 in zip(dhip, dhip0)]
    out = {s: [None] * n for s in SIDES}
    turns = {s: [0.0] * n for s in SIDES}
    pre = {s: [None] * n for s in SIDES}  # each swing key's target before the soft reach limit (last pass)
    for pas in range(5):
        for s in SIDES:
            leg = rig.legs[s]
            rows = []
            for i in range(n):
                if DEBUG:
                    LAST["solving"] = ("key", clip.times[i])
                A, Rf, Rt, st = tgt[s][i]
                S = clip.M[i][leg.thigh].translation + dhip[i]
                if not planted[s][i]:
                    # out of reach in the air: ease the ankle toward the hip (soft limit, no snap straight)
                    k_hard, k_soft = PARAMS["KNEE_MIN_SWING"], 14.0
                    if st[0] == "swing":
                        sw_ = st[1]
                        if kind == "cycle" and st[2] < 0.5 and sw_.pa is not None:
                            k_hard, k_soft = PARAMS["KNEE_LEAVE_SWING"], PARAMS["KNEE_LEAVE_SWING"] + 14.0
                        elif (kind in ("jump", "fall") and sw_.pb is not None
                              and sw_.t_b - st[3] <= PARAMS["LAND_SWING_S"] * _fps() + 1e-6):
                            k_hard, k_soft = PARAMS["KNEE_LAND_SWING"], PARAMS["KNEE_LAND_SWING"] + 14.0
                            if sw_.in_land_hold(st[3]):
                                # 1.7 (JUMP_LAND_SOURCE): the leg straightens as far as the source's does there
                                k_hard = max(PARAMS["KNEE_MIN_SWING"], min(k_hard, src_bend[s][i] - 2.0))
                                k_soft = k_hard + 6.0
                    d_max = _knee_dist(leg.L1, leg.L2, k_hard)
                    d_soft = _knee_dist(leg.L1, leg.L2, k_soft)
                    pre[s][i] = A.copy()
                    D = (A - S).length
                    if D > d_soft:
                        Dn = d_soft + (d_max - d_soft) * math.tanh((D - d_soft) / (d_max - d_soft))
                        A = S + (A - S) * (Dn / D)
                        tgt[s][i][0] = A
                rows.append((S, A))
            # the knee's turn toward its foot: what the rule asks on each key, then smoothed over time per leg
            want, bands = [], []
            for i in range(n):
                S, A = rows[i]
                _, Rf, Rt, st = tgt[s][i]
                hd, sd, kw, klim = _knee_inputs(rig, s, st, Rf, kind)
                if DEBUG:
                    LAST["solving"] = ("key", clip.times[i])
                if hd is None or kw <= 1e-4:
                    want.append(0.0)
                    bands.append(None)
                else:
                    inf = {}
                    want.append(_solve_leg(rig, s, S, A, Rf, clip.M[i], hd, knee_limit=klim, foot_side=sd,
                                           knee_w=kw, turn_only=True, full=True, info=inf))
                    bands.append(inf.get("band"))
                # a swing key the checker reads: the turns that keep the knee near the swinging boot's own heading
                # (the turn the plants ask is pulled into them, the source's facing where they ask none)
                gh = _knee_guard(rig, s, st, Rf, kind)
                if gh is not None:
                    inf = {}
                    _solve_leg(rig, s, S, A, Rf, clip.M[i], gh, knee_limit=PARAMS["KNEE_SWING_GUARD"],
                               knee_w=1.0, turn_only=True, full=True, info=inf)
                    gb = inf.get("band")
                    if gb is not None:
                        b0 = bands[-1]
                        if b0 is not None and max(b0[0], gb[0]) <= min(b0[1], gb[1]):
                            gb = (max(b0[0], gb[0]), min(b0[1], gb[1]))
                        bands[-1] = gb
            turns[s] = _smooth_turns(want, clip.dt, periodic, dup, bands=bands)
            for i in range(n):
                S, A = rows[i]
                _, Rf, Rt, st = tgt[s][i]
                if st[0] == "free":
                    Rth, Rc = _keep_leg(rig, s, S, A, Rf, Rt, clip.M[i], dhip[i], turn=turns[s][i])
                else:
                    Rth, Rc = _solve_leg(rig, s, S, A, Rf, clip.M[i], None, turn=turns[s][i])
                out[s][i] = (Rth, Rc, Rf, Rt)
        if pas == 4:
            break
        changed = False
        for s in SIDES:
            changed |= _swing_limits(rig, s, clip, tgt[s], out[s], k_final, kind, dhip, ring=periodic, dup=dup,
                                     ank=ank[s])
        if not changed:
            break
    if kind == "fall":
        _fall_floor(rig, clip, tgt, out, dhip, planted, turns, k_final)
    res = _Result()
    res.tgt, res.out, res.dhip, res.phases, res.planted, res.hip_drop = tgt, out, dhip, phases, planted, hip_drop
    res.raw = raw
    res.turns = turns
    res.lift = {s: [(pre[s][i] - A_start[s][i]) if pre[s][i] is not None else Vector((0.0, 0.0, 0.0))
                    for i in range(n)] for s in SIDES}
    return res


def _fall_floor(rig, clip, tgt, out, dhip, planted, turns, k_final):
    """Falls: a boot that is not planted (lying, sliding to rest) and nearly still (its ankle slower than
    FALL_SLIDE_V) is never left higher than the source pose's boot (where that is within FALL_LIE_MAX_FINAL of the
    floor), and rests on the floor where the source pose has it within FALL_FLOOR_FINAL (fully within 60% of that,
    fading out above); with FALL_LIE_REST, also where the corrected boot is within FALL_LIE_MAX_FINAL (the source
    pose skinned with the studio's stiff boot can sit higher than the corrected one: Skywright's lying L boot,
    35-46 mm against 26-30 mm, its calf as high: resting it bends the lying leg down past the source's, the user's
    call). FALL_LIE_REST rests only a boot that lies still for FALL_LIE_STILL_S or longer (1.4: the boot at a
    fall's impact bounce is still for a frame or two; resting it there pressed Skywright's R boot 11 mm under the
    source pose's and straightened its knee to 1 deg). The ankle is lowered (two-bone IK, the foot's turn kept), the
    drop smoothed over time. Where the boot's lowest point still moves over the floor faster than FALL_SLIDE_V (a
    boot rolling onto its side), it stays FALL_SKIM_LIE_FINAL up (that floor height smoothed over time too), so it
    never scrapes. Changes tgt and out in place."""
    if not getattr(rig, "skin", None):
        return
    n = clip.n
    floor_h = PARAMS["FALL_FLOOR_FINAL"] / k_final
    lie_rest = bool(PARAMS.get("FALL_LIE_REST"))
    lie_h = max(PARAMS.get("FALL_LIE_MAX_FINAL") or 0.0, PARAMS["FALL_FLOOR_FINAL"]) / k_final
    rest = PARAMS["FALL_REST_FINAL"] / k_final
    v_lim = PARAMS["FALL_SLIDE_V_FINAL"] / k_final / _fps() * clip.dt
    skim = PARAMS.get("FALL_SKIM_LIE_FINAL", 0.0) / k_final
    zero = Vector((0.0, 0.0, 0.0))
    still_n = max(2, int(round(PARAMS.get("FALL_LIE_STILL_S", 0.2) * _fps() / clip.dt)))
    for s in SIDES:
        if s not in rig.skin:
            continue
        leg = rig.legs[s]
        need = [0.0] * n
        room = [0.0] * n
        low_xy = [None] * n  # where the boot's lowest point lies (to tell a boot rolling over the floor)
        # lying still: in a run of at least still_n keys whose ankle moves slower than FALL_SLIDE_V (FALL_LIE_REST)
        slow = []
        for i in range(n):
            i0, i1 = max(0, i - 1), min(n - 1, i + 1)
            slow.append(not planted[s][i] and (tgt[s][i1][0] - tgt[s][i0][0]).length / max(1, i1 - i0) <= v_lim)
        lying = [False] * n
        i = 0
        while i < n:
            if not slow[i]:
                i += 1
                continue
            j = i
            while j + 1 < n and slow[j + 1]:
                j += 1
            if j - i + 1 >= still_n:
                for x in range(i, j + 1):
                    lying[x] = True
            i = j + 1
        for i in range(n):
            M = clip.M[i]
            Rth, Rc, Rf, Rt = out[s][i]
            S = M[leg.thigh].translation + dhip[i]
            Vc = skin_verts(rig, s, S, Rth, Rc, Rf, Rt, M, dhip[i])
            j = int(Vc[:, 2].argmin())
            low_xy[i] = Vector((float(Vc[j, 0]), float(Vc[j, 1])))
            if planted[s][i]:
                continue
            cur = float(Vc[j, 2]) - rig.floor
            room[i] = max(0.0, cur - rest)
            if room[i] <= 0.0:
                continue
            i0, i1 = max(0, i - 1), min(n - 1, i + 1)
            v = (tgt[s][i1][0] - tgt[s][i0][0]).length / max(1, i1 - i0)
            if v > v_lim:
                continue
            S0 = M[leg.thigh].translation
            V = skin_verts(rig, s, S0, M[leg.thigh].to_quaternion(), M[leg.calf].to_quaternion(),
                           M[leg.foot].to_quaternion(), M[leg.toe].to_quaternion(), M, zero)
            src_low = float(V[:, 2].min()) - rig.floor
            if min(src_low, cur) > lie_h:
                continue
            to_src = max(0.0, cur - max(src_low, rest)) if src_low <= lie_h else 0.0  # never above the source pose
            ref, band = (min(src_low, cur), lie_h) if (lie_rest and lying[i]) else (src_low, floor_h)
            need[i] = max(to_src, room[i] * (1.0 - smoothstep((ref - 0.6 * band) / (0.4 * band))))
        if max(need) <= rig.u(0.0002):
            continue
        sm = _gauss(need, 1.5, False)
        # the floor height a lowered boot keeps: FALL_SKIM_LIE where its lowest point moves faster than
        # FALL_SLIDE_V (rolling over the floor), else FALL_REST; smoothed so it settles without a step
        floor_k = []
        for i in range(n):
            i0, i1 = max(0, i - 1), min(n - 1, i + 1)
            pv = (low_xy[i1] - low_xy[i0]).length / max(1, i1 - i0)
            floor_k.append(skim if (pv > v_lim and not planted[s][i]) else rest)
        floor_k = _gauss(floor_k, 1.0, False)
        for i in range(n):
            M = clip.M[i]
            Rth, Rc, Rf, Rt = out[s][i]
            S = M[leg.thigh].translation + dhip[i]
            cur = _skinned_low(rig, s, S, Rth, Rc, Rf, Rt, M, dhip[i])
            d = min(sm[i], room[i], max(0.0, cur - max(rest, floor_k[i])))
            if d <= 1e-6 or planted[s][i]:
                continue
            M = clip.M[i]
            S = M[leg.thigh].translation + dhip[i]
            A, Rf, Rt, st = tgt[s][i]
            A = A - Vector((0.0, 0.0, d))
            Rth, Rc = _solve_leg(rig, s, S, A, Rf, M, None, turn=turns[s][i])
            if _skinned_low(rig, s, S, Rth, Rc, Rf, Rt, M, dhip[i]) < 0.0:
                continue
            tgt[s][i][0] = A
            out[s][i] = (Rth, Rc, Rf, Rt)


def _t_end(clip, cycle_info):
    """The last frame to bake: the loop end of a cycle (may lie past the last key), else the last key."""
    if cycle_info is not None and "loop_end" in cycle_info:
        return max(clip.t1, cycle_info["loop_end"])
    return clip.t1


def _extra_times(clip, t_end=None):
    """Whole frames inside the clip (up to t_end) that are not keys. The glTF exporter samples whole frames;
    Tripo keys sit every 0.8 frames, so most whole frames fall between two keys."""
    out = []
    times = clip.times
    t_end = clip.t1 if t_end is None else t_end
    for f in range(math.ceil(clip.t0 - 1e-6), math.floor(t_end + 1e-6) + 1):
        j = bisect.bisect_left(times, f)
        near = min(abs(times[k] - f) for k in (j - 1, j) if 0 <= k < len(times))
        if near > 1e-4:
            out.append(float(f))
    return out


def _same_part(st_a, st_b):
    """Do two timeline states belong to the same swing (or both to free motion)?"""
    if st_a[0] != st_b[0] or st_a[0] == "plant":
        return False
    if st_a[0] == "free":
        return True
    a, b = st_a[1], st_b[1]
    return a is b or (abs(a.t_a - b.t_a) < 1e-6 and abs(a.t_b - b.t_b) < 1e-6)


def _lift_profile(sw, dt_a, acc_lift, land_clear):
    """How high a boot dt_a frames after leaving its plant must be: LIFT_ACC_FINAL * t^2 (the toe leaves the
    floor briskly); after a slide (a fall's boot gliding with the source), eased up to land_clear over
    FALL_LIFT_RAMP_S instead, so the released boot rises with its own motion, not 12 mm in one frame."""
    pa = sw.pa.plant if isinstance(sw.pa, _Shifted) else sw.pa
    if pa is not None and getattr(pa, "sliding", False):
        R = max(PARAMS.get("FALL_LIFT_RAMP_S", 0.0) * _fps(), 1e-6)
        return land_clear * smoothstep(dt_a / R)
    if getattr(sw, "lift", 0.0) > 0.0 and PARAMS.get("STEP_LIFT_RAMP_S"):
        # a turn's lifted step (the source slides that boot along the floor): eased up, like a slide's end (1.4)
        R = max(PARAMS["STEP_LIFT_RAMP_S"] * _fps(), 1e-6)
        return land_clear * smoothstep(dt_a / R)
    return acc_lift * dt_a ** 2


def _skim_ramp(sw, tt):
    """A fall's skim clearance eases in after the swing leaves a plant and out before it lands on one
    (FALL_SKIM_RAMP_S), so a released boot rises with its own motion instead of hopping up in one frame."""
    R = max(PARAMS["FALL_SKIM_RAMP_S"] * _fps(), 1e-6)
    w = 1.0
    if sw.pa is not None:
        w *= smoothstep((tt - sw.t_a) / R)
    if sw.pb is not None:
        w *= smoothstep((sw.t_b - tt) / R)
    return w


def _extra_clearance(rig, s, st, S, out_i, M, dh, k_final, kind=None):
    """How far a swing foot on a whole frame between keys must rise so its boot clears the floor next to a plant
    (the landing / lift-off profile of _swing_limits; the interpolated key corrections may fall short of it)."""
    sw, tt = st[1], st[3]
    if kind == "climb" and (sw.pa is None or sw.pb is None):
        return 0.0  # a climb's open swings keep the source's path (see _swing_limits)
    raised_step = (kind == "climb" and getattr(sw.pa, "z", 0.0) > 1e-9 and getattr(sw.pb, "z", 0.0) > 1e-9)
    acc = PARAMS["LAND_ACC_FINAL"] / k_final / (_fps() ** 2)
    acc_lift = PARAMS["LIFT_ACC_FINAL"] / k_final / (_fps() ** 2)
    req = 0.0 if raised_step else PARAMS["LAND_CLEAR_FINAL"] / k_final  # a step on the ledge: see _swing_limits
    if sw.pa is not None:
        req = min(req, _lift_profile(sw, tt - sw.t_a, acc_lift, PARAMS["LAND_CLEAR_FINAL"] / k_final))
    if sw.pb is not None:
        req = min(req, _land_profile(sw, sw.t_b - tt, acc, req))
    if sw.pa is None or sw.pb is None:
        land_clear = PARAMS["LAND_CLEAR_FINAL"] / k_final
        dt_p = (tt - sw.t_a) if sw.pa is not None else (sw.t_b - tt)
        tau = math.sqrt(land_clear / acc)
        req *= 1.0 - smoothstep((dt_p - 2.0 * tau) / tau)
    if kind == "fall":
        v = (sw.eval(tt + 0.5)[0] - sw.eval(tt - 0.5)[0]).xy.length
        if v > PARAMS["FALL_SLIDE_V_FINAL"] / k_final / _fps():
            req = max(req, PARAMS["FALL_SKIM_FINAL"] / k_final * _skim_ramp(sw, tt))
    Rth, Rc, Rf, Rt = out_i
    u = (tt - sw.t_a) / max(1e-6, sw.t_b - sw.t_a)
    zs = (getattr(sw.pb, "z", 0.0) if (sw.pb is not None and (sw.pa is None or u >= 0.5))
          else (getattr(sw.pa, "z", 0.0) if sw.pa is not None else 0.0))
    if s in getattr(rig, "skin", {}):
        V = skin_verts(rig, s, S, Rth, Rc, Rf, Rt, M, dh)
        low = float(V[:, 2].min()) - rig.floor - zs
    else:
        _, A, _ = _fk(rig, s, S, Rth, Rc, Rf)
        low = boot_low(rig, s, A, Rf, Rt)[0] - rig.floor - zs
    return max(0.0, req - low)


def _solve_extra(rig, arm, action, clip, timelines, res, cycle_info, kind="other"):
    """The legs at the whole frames between keys: the plan (plants, swings) evaluated exactly there, plus
    the corrections the solve made at the two neighbouring keys of the same swing (lifts for clearance,
    ankle limits, soft reach limits), interpolated; the hip offset interpolated. Planted frames take the
    plant's pose as it is. Then the same IK. Must run before _bake (it samples the untouched action)."""
    ext = _Result()
    k_final = getattr(rig, "k_final", None) or 1.0
    t_end = _t_end(clip, cycle_info)
    ext.times = _extra_times(clip, t_end)
    if t_end > clip.t1 + 1e-6 and (not ext.times or abs(ext.times[-1] - t_end) > 1e-6):
        ext.times.append(t_end)
    ext.M, ext.dhip = [], []
    ext.out = {s: [] for s in SIDES}
    ext.tgt = {s: [] for s in SIDES}
    ext.planted = {s: [] for s in SIDES}
    if not ext.times:
        return ext
    ext.M = sample_pose(arm, action, ext.times, clip.names)
    phases = _phases(clip, cycle_info, ext.times)
    times = clip.times
    zero = Vector((0.0, 0.0, 0.0))
    for j, t in enumerate(ext.times):
        if DEBUG:
            LAST["solving"] = ("frame", t)
        if t <= times[-1] + 1e-9:
            i = min(max(bisect.bisect_right(times, t) - 1, 0), clip.n - 2)
            i2 = i + 1
            f = (t - times[i]) / max(1e-9, times[i + 1] - times[i])
        else:
            # past the last key of a loop that ends on a whole frame: between the last key and the first,
            # one loop later
            i, i2 = clip.n - 1, 0
            f = (t - times[-1]) / max(1e-9, t_end - times[-1])
        dh = res.dhip[i] * (1.0 - f) + res.dhip[i2] * f
        ext.dhip.append(dh)
        M = ext.M[j]
        for s in SIDES:
            leg = rig.legs[s]
            A, Rf, Rt, st = timelines[s].eval(phases[j])
            if st[0] != "plant":
                cA, cF, cT = zero.copy(), zero.copy(), zero.copy()
                for k, w in ((i, 1.0 - f), (i2, f)):
                    if not _same_part(res.tgt[s][k][3], st):
                        continue
                    rA, rF, rT = res.raw[s][k]
                    cA += (res.tgt[s][k][0] - rA) * w
                    cF += _rel_log(res.tgt[s][k][1], rF) * w
                    cT += _rel_log(res.tgt[s][k][2], rT) * w
                A = A + cA
                Rf = (quat_exp(cF) @ Rf).normalized()
                Rt = (quat_exp(cT) @ Rt).normalized()
            S = M[leg.thigh].translation + dh
            if st[0] in ("free", "swing"):  # (a swing's toes also take the cap from its neighbouring keys'
                if PARAMS.get("TOE_HINGE") and kind not in ("climb", "keep", "fall"):  # corrections, which can
                    Rt = _hinge_toe(rig, s, Rf, Rt)                    # leave a whole frame past it)
                Rt = _cap_toe(rig, s, Rf, Rt, _toe_limit(st), _toe_curl_limit(st, kind))
            # the knee's turn: the smoothed turns of the two neighbouring keys, interpolated
            tn = getattr(res, "turns", None)
            turn = (tn[s][i] * (1.0 - f) + tn[s][i2] * f) if tn else None
            if st[0] == "free":
                Rth, Rc = _keep_leg(rig, s, S, A, Rf, Rt, M, dh, turn=turn if turn is not None else 0.0)
                ext.out[s].append((Rth, Rc, Rf, Rt))
                ext.tgt[s].append([A, Rf, Rt, st])
                ext.planted[s].append(False)
                continue
            Rth, Rc = _solve_leg(rig, s, S, A, Rf, M, None, turn=turn if turn is not None else 0.0)
            if st[0] == "swing":
                lift = _extra_clearance(rig, s, st, S, (Rth, Rc, Rf, Rt), M, dh, k_final, kind)
                if lift > 1e-7:
                    A = A + Vector((0.0, 0.0, lift))
                    Rth, Rc = _solve_leg(rig, s, S, A, Rf, M, None, turn=turn if turn is not None else 0.0)
            ext.out[s].append((Rth, Rc, Rf, Rt))
            ext.tgt[s].append([A, Rf, Rt, st])
            ext.planted[s].append(st[0] == "plant")
    return ext


def _frames(clip, res, ext):
    """Keys and extra whole frames merged in time order: (time, pose matrices, (L out, R out), hip offset,
    {side: planted})."""
    rows = [(t, clip.M[i], {s: res.out[s][i] for s in SIDES}, res.dhip[i], {s: res.planted[s][i] for s in SIDES},
             {s: res.tgt[s][i][3] for s in SIDES}) for i, t in enumerate(clip.times)]
    if ext is not None:
        rows += [(t, ext.M[j], {s: ext.out[s][j] for s in SIDES}, ext.dhip[j],
                  {s: ext.planted[s][j] for s in SIDES}, {s: ext.tgt[s][j][3] for s in SIDES})
                 for j, t in enumerate(ext.times)]
    rows.sort(key=lambda r: r[0])
    return rows


def _leg_verts(rig, clip, s, i, out_i, dhip_i, A_target=None):
    """Skinned lower boot for key i, shifted so the ankle sits on A_target when given."""
    leg = rig.legs[s]
    Rth, Rc, Rf, Rt = out_i
    S = clip.M[i][leg.thigh].translation + dhip_i
    V = skin_verts(rig, s, S, Rth, Rc, Rf, Rt, clip.M[i], dhip_i)
    if A_target is not None:
        _, A, _ = _fk(rig, s, S, Rth, Rc, Rf)
        d = A_target - A
        V = V + (d.x, d.y, d.z)
    return V


def _roll_err(rig, clip, timelines, res):
    """roll_pick (1.6, review-5 gait-r5-2): per stance of a cycle, {(side, stance index): the largest difference
    in degrees between the solved knee (its hip-to-ankle distance, the hips as solved) and the source's own
    over the stance's last two keys and the three after them (its toe-off and the swing's start)}."""
    out = {}
    n = clip.n
    for s in SIDES:
        leg = rig.legs[s]
        sb = _src_bends(rig, clip)[s]
        kn = [_bend_deg(leg.L1, leg.L2, (res.tgt[s][i][0] - (clip.M[i][leg.thigh].translation + res.dhip[i])).length)
              for i in range(n)]
        for j, pl in enumerate(timelines[s].plants):
            keys = [(res.tgt[s][i][3][4], i) for i in range(n)
                    if res.tgt[s][i][3][0] == "plant" and res.tgt[s][i][3][1] is pl]
            if not keys:
                continue
            _, i_l = max(keys)
            win = [i for i in range(i_l - 1, i_l + 4) if 0 <= i < n]
            out[(s, j)] = max(abs(kn[i] - sb[i]) for i in win)
    return out


def _toe_guard_veto(rig, clip, timelines, res, k_final, log=None):
    """TOE_GUARD_SKIN (1.5, fix round 4): a stance the toe-off knee guard ended sooner (toe_knee_guard) must
    still leave from its toe on the skinned boot: the boot's lowest point on the stance's last key in its toe
    region (ahead of the ball joint by 5% of the boot's length, as _skin_data marks it). Ended sooner, the canned
    roll leaves with its toes flat on the floor, and Rafi v1's skin (Tripo's own weights, no part map) bends them
    up with the ankle: its run R left from its ball, its toes 9 deg up (foot_check toe_off_from_toe S2; review
    set 4: from its toe, a frame later). Returns the set of (clip name, side, stance start) whose stances are
    to stay as planned (the caller plans the clip again)."""
    import numpy as np
    out = set()
    for s in SIDES:
        sk = rig.skin.get(s)
        if sk is None:
            continue
        for pl in timelines[s].plants:
            cut = (pl.events or {}).get("toe_knee_guard_frames")
            if not cut:
                continue
            keys = [(res.tgt[s][i][3][4], i) for i in range(clip.n)
                    if res.tgt[s][i][3][0] == "plant" and res.tgt[s][i][3][1] is pl]
            if not keys:
                continue
            _, i = max(keys)
            V = _leg_verts(rig, clip, s, i, res.out[s][i], res.dhip[i])
            j = int(np.argmin(V[:, 2]))
            if bool(sk["toe"][j]):
                continue
            out.add((clip.name, s, round(pl.t_a, 3)))
            if log:
                hd = rig.geo[s]["heading"]
                uj = rig.legs[s].rest_ball.x * hd.x + rig.legs[s].rest_ball.y * hd.y
                L = float(sk["u"].max() - sk["u"].min())
                log(f"FEET {clip.name}: {s} the stance from {round(pl.t_a, 2)} ended {cut} frame(s) sooner leaves "
                    f"from its ball on the skinned boot (its lowest point on frame {clip.times[i]:g} lies "
                    f"{1000 * k_final * (float(sk['u'][j]) - uj - 0.05 * L):+.0f} mm from its toe region): "
                    f"TOE_GUARD_SKIN plans it again, held as planned")
    return out


def _skin_contact(rig, clip, res, k_final, ring=False, dup=True, height_only=False):
    """For every plant: the skinned boot's lowest point exactly on the floor at every key, and its contact
    patch (the points within 4 mm of the lowest, as the studio's checker takes it) moving with the floor
    (still, or at the cycle's travel speed). The correction is a small translation per key, kept on the plant
    (its `off` track) so the swings blend into it. Returns the largest change (raw metres).
    height_only: only the height (the sole's level, heading and patch are left as they are): the last pass,
    which settles a boot whose skin does not follow the Foot bone rigidly (its level and height interact)."""
    import numpy as np
    band = 0.004 / k_final
    worst = 0.0
    for s in SIDES:
        if s not in rig.skin:
            continue
        groups = {}
        for i in range(clip.n - 1 if (ring and dup) else clip.n):
            st = res.tgt[s][i][3]
            if st[0] != "plant":
                continue
            groups.setdefault(id(st[1]), [st[1], []])[1].append((st[4], i))
        prev_end = None  # the plant before (in time): (its last key, its patch correction there, its boot there)
        for pl, items in groups.values():
            items.sort()
            Vs = [_leg_verts(rig, clip, s, i, res.out[s][i], res.dhip[i]) for tt, i in items]
            cz = [rig.floor + pl.z - float(V[:, 2].min()) for V in Vs]
            cxy = [np.zeros(2)]
            for k in range(len(items) - 1):
                V0, V1 = Vs[k], Vs[k + 1]
                S0 = V0[:, 2] <= V0[:, 2].min() + band
                S1 = V1[:, 2] <= V1[:, 2].min() + band
                I = S0 & S1
                if I.sum() < 3:
                    I = S0
                ds = pl.shift(items[k + 1][0]) - pl.shift(items[k][0])
                d = (V1[I, :2] - V0[I, :2]).mean(0) - np.array([ds.x, ds.y])
                cxy.append(cxy[-1] - d)
            cxy = np.array(cxy)
            if len(cxy) > 2:
                cxy[:, 0] = _gauss(list(cxy[:, 0]), 0.6, False)
                cxy[:, 1] = _gauss(list(cxy[:, 1]), 0.6, False)
            if prev_end is not None and items[0][1] == prev_end[0] + 1 and not pl.sliding and not height_only:
                # 1.5: a plant that goes on from the one before with no swing between (a turn's pivot after its
                # flat stance, TURN_ROOT) starts where that one's patch ended: its correction is anchored at its
                # first key, not centred over the plant (centred, the turn's L moved 3.3 mm on the floor on its
                # pivot's first frame)
                V0, V1 = prev_end[2], Vs[0]
                S0 = V0[:, 2] <= V0[:, 2].min() + band
                S1 = V1[:, 2] <= V1[:, 2].min() + band
                I = S0 & S1
                if I.sum() < 3:
                    I = S0
                ds = pl.shift(items[0][0]) - pl.shift(prev_end[3])
                d = (V1[I, :2] - V0[I, :2]).mean(0) - np.array([ds.x, ds.y])
                cxy += (prev_end[1] - d) - cxy[0]
            else:
                cxy -= cxy.mean(0)
            if height_only or pl.sliding:
                # a sliding boot (a fall's) follows its slide path: its contact patch moves as the boot tips
                # onto its heel or edge, and holding it to the anchor (centred over the slide) put the slide's
                # first frame 27 mm from the held boot it starts from (Skywright fall R)
                cxy[:] = 0.0
            tts = [tt for tt, i in items]
            sole = rig.skin[s].get("sole")
            # the skinned sole's heading against the bone's, for the knee rule on planted frames
            if sole is not None and int(sole.sum()) >= 8 and not height_only:
                leg_ = rig.legs[s]
                f_r = rig.geo[s]["fwd"]
                ky = []
                for (tt, i), V in zip(items, Vs):
                    f_s = Vector(_kabsch_R(rig.skin[s]["P"][sole, :3], V[sole]) @ np.array(tuple(f_r)))
                    f_b = (res.out[s][i][2] @ leg_.restq[leg_.foot].inverted()) @ Vector(tuple(f_r))
                    ky.append(_wrap_pi(math.atan2(f_s.y, f_s.x) - math.atan2(f_b.y, f_b.x)))
                if len(ky) > 2:
                    ky = _gauss(ky, 0.6, False)
                pl.kyaw = _pchip(tts, ky) if len(ky) >= 2 else (lambda t, v0=ky[0]: v0)
            # the skinned sole level where the plan has the foot flat
            if sole is not None and int(sole.sum()) >= 8 and not height_only:
                P0 = rig.skin[s]["P"][sole, :3]
                leg = rig.legs[s]
                f_rest = Vector(tuple(rig.geo[s]["fwd"]))
                ft, fq, fd = [], [], []
                for (tt, i), V in zip(items, Vs):
                    if (abs(pl.pfun(tt)) > 1e-4 or abs(pl.qfun(tt)) > 1e-4
                            or (pl.dcap is not None and abs(pl.dcap(tt)) > 1e-4)
                            or (pl.roll is not None and abs(pl.roll(tt)) > 1e-4)):
                        continue  # not flat (rolling, the heel lifted by the ankle cap, or on its edge)
                    # the sole's best-fit plane level (as the checker reads the boot's pitch and roll: a turn
                    # with no yaw), then half way toward the lowest heel point level with the lowest ball point
                    # (a skin that is not rigid with the bone bends the sole; the boot stands on those two, and
                    # the checker also asks both to touch the floor)
                    Rk = _kabsch_R(P0, V[sole])
                    nrm = Vector(Rk @ np.array([0.0, 0.0, 1.0]))
                    f = Vector(Rk @ np.array(tuple(rig.geo[s]["fwd"])))
                    q = nrm.rotation_difference(UP)
                    Vh, Vb = V[rig.skin[s]["heel"]], V[rig.skin[s]["ball"]]
                    fh = Vector((f.x, f.y, 0.0))
                    if len(Vh) and len(Vb) and fh.length > 1e-9:
                        fh.normalize()
                        ph, pb = Vh[int(np.argmin(Vh[:, 2]))], Vb[int(np.argmin(Vb[:, 2]))]
                        dist = (pb[0] - ph[0]) * fh.x + (pb[1] - ph[1]) * fh.y
                        if dist > 1e-4:
                            p_c = math.atan2(float(pb[2] - ph[2]), dist)
                            p_k = math.asin(_clamp(f.normalized().z, -1.0, 1.0))
                            q = Quaternion(UP.cross(fh).normalized(), 0.5 * (p_c - p_k)) @ q
                    # the skinned sole's heading against the plan's (the plant's pose without its own turn)
                    F0, _ = stance_matrices(rig, s, pl.W(tt), pl.pfun(tt), pl.qfun(tt))
                    fb = (F0.to_quaternion() @ leg.restq[leg.foot].inverted()) @ f_rest
                    fd.append(_wrap_pi(math.atan2(f.y, f.x) - math.atan2(fb.y, fb.x)))
                    ft.append(tt)
                    fq.append(q)
                if ft:
                    # hold that heading at its median over the plant: only its change is removed
                    ref = sorted(fd)[len(fd) // 2]
                    fq = [Quaternion(UP, -_wrap_pi(d - ref)) @ q for q, d in zip(fq, fd)]
                    olds = [pl.rot(tt) if pl.rot is not None else Vector((0.0, 0.0, 0.0)) for tt in ft]
                    news = [quat_log((q @ quat_exp(o)).normalized()) for q, o in zip(fq, olds)]
                    if len(news) > 2:
                        for c in range(3):
                            sm = _gauss([v[c] for v in news], 0.6, False)
                            for v, x in zip(news, sm):
                                v[c] = x
                    if len(ft) >= 2:
                        pl.rot = _vec_curve(ft, news)
                    else:
                        pl.rot = lambda t, v0=news[0].copy(): v0
                    # as a height: the turn times half the boot's length
                    half = 0.5 * rig.geo[s]["length"]
                    worst = max(worst, max(2.0 * math.acos(min(1.0, abs(q.w))) for q in fq) * half)
            prev_end = (items[-1][1], cxy[-1].copy(), Vs[-1], items[-1][0])
            old = [pl.off(tt) if pl.off is not None else Vector((0.0, 0.0, 0.0)) for tt in tts]
            corr = [Vector((float(c[0]), float(c[1]), z)) for c, z in zip(cxy, cz)]
            worst = max(worst, max(c.length for c in corr))
            new = [o + c for o, c in zip(old, corr)]
            if len(tts) >= 2:
                pl.off = _vec_curve(tts, new)
            else:
                v0 = new[0]
                pl.off = lambda t, v0=v0: v0
    return worst


def _wrap_pi(a):
    """Angle wrapped to (-pi, pi]."""
    return (a + math.pi) % (2.0 * math.pi) - math.pi


def _kabsch_R(P, Q):
    """Rotation (3x3 numpy) that best carries the points P onto Q (both N x 3), centroids removed."""
    import numpy as np
    a = P - P.mean(0)
    b = Q - Q.mean(0)
    H = a.T @ b
    U, _, Vt = np.linalg.svd(H)
    d = np.sign(np.linalg.det(Vt.T @ U.T))
    D = np.diag([1.0, 1.0, d])
    return Vt.T @ D @ U.T


def _vec_curve(ts, vs):
    """Smooth curve through vectors at increasing (not necessarily even) times; constant outside."""
    fs = [_pchip(ts, [v[c] for v in vs]) for c in range(3)]
    return lambda t: Vector((fs[0](t), fs[1](t), fs[2](t)))


def _land_profile(sw, dt, acc, land_clear):
    """The lowest the boot may be dt frames before it lands on the swing's next plant: in walks and pushes a
    smooth descent over land_soft_s (zero speed at both ends), else acc * dt^2 (raw metres)."""
    soft = getattr(sw.pb, "land_soft_s", 0.0) if sw.pb is not None else 0.0
    if soft > 0.0 and sw.pa is not None:
        return land_clear * smoothstep(dt / (soft * _fps()))
    if getattr(sw.pb, "kind", None) == "jump":
        # a jump lands briskly, straight down onto its spot (the boot is still clear of the floor a frame before)
        acc = max(acc, PARAMS["LIFT_ACC_FINAL"] / (getattr(sw.pb.rig, "k_final", None) or 1.0) / (_fps() ** 2))
    return acc * dt * dt


def _swing_runs(tgt, ring, dup=True):
    """Runs of keys that belong to one swing: (key indices, swing). ring: a loop, so a swing may run across
    the loop point; dup: the last key repeats the first, so it is left out."""
    n = len(tgt)
    m = n - 1 if (ring and dup) else n
    runs = []
    i = 0
    while i < m:
        if tgt[i][3][0] == "swing":
            j = i
            sw = tgt[i][3][1]
            while j + 1 < m and tgt[j + 1][3][0] == "swing" and tgt[j + 1][3][1] is sw:
                j += 1
            runs.append([list(range(i, j + 1)), sw])
            i = j + 1
        else:
            i += 1
    if ring and len(runs) >= 2 and runs[0][0][0] == 0 and runs[-1][0][-1] == m - 1 and runs[0][1] is runs[-1][1]:
        last = runs.pop()
        runs[0][0] = last[0] + runs[0][0]
    return runs


def _swing_limits(rig, s, clip, tgt, out, k_final, kind, dhip, ring=False, dup=True, ank=None):
    """Swings: ankle near neutral mid-swing (cycles), the foot coming down onto a plant and leaving it nearly
    vertically (no sliding while it is within reach of the floor), toe and boot clear of the floor mid-swing.
    Works on runs of swing keys; returns whether anything changed. ank: {key index: degrees} of the ankle turn
    this function has already given each key (kept by the caller across passes)."""
    n = len(tgt)
    ank = {} if ank is None else ank
    changed = False
    runs = _swing_runs(tgt, ring, dup)
    clear = PARAMS["CLEAR_FINAL"] / k_final
    land_clear = PARAMS["LAND_CLEAR_FINAL"] / k_final
    use_skin = s in getattr(rig, "skin", {})
    toe_mask = rig.skin[s]["toe"] if use_skin else None

    def lows(i):
        A, Rf, Rt, st = tgt[i]
        if use_skin:
            Rth, Rc, _, _ = out[i]
            V = _leg_verts(rig, clip, s, i, (Rth, Rc, Rf, Rt), dhip[i], A_target=A)
            return float(V[:, 2].min()) - rig.floor, float(V[toe_mask, 2].min()) - rig.floor
        zl, zt = boot_low(rig, s, A, Rf, Rt)
        return zl - rig.floor, zt - rig.floor
    for idx, sw in runs:
        both = sw.pa is not None and sw.pb is not None
        us = [tgt[i][3][2] for i in idx]
        tts = [tgt[i][3][3] for i in idx]
        # 1) ankle angle, only for gait swings between two plants. Each pass works out the whole turn from the
        #    ankle as it is without this step's earlier turns (kept in ank), so the fades below hold however
        #    many passes run. The turn fades in after the lift-off and out before the plant over 18% of the
        #    swing, or longer for a large one (ANKLE_SWING_EASE): a crouched gait whose shin leans back in late
        #    swing would otherwise point the toes down until two frames before the heel strike, then flick them
        #    up onto it
        if both and kind == "cycle":
            lim, lim_up = PARAMS["ANKLE_SWING_LIMIT"], PARAMS["ANKLE_SWING_LIMIT_UP"]
            full = []
            for k, i in enumerate(idx):
                ang = _ankle_angle(rig, s, out[i][1], tgt[i][1]) - ank.get(i, 0.0)
                full.append(-lim - ang if ang < -lim else (lim_up - ang if ang > lim_up else 0.0))
            pos = _envelope([max(0.0, c) for c in full], 1, 1.0, False)
            neg = _envelope([max(0.0, -c) for c in full], 1, 1.0, False)
            frames = max(sw.t_b - sw.t_a, 1e-6)
            per_frame = PARAMS["ANKLE_SWING_EASE"] / _fps()
            fade = []
            for late in (False, True):
                big = max([abs(pos[k] - neg[k]) for k in range(len(idx)) if (us[k] >= 0.5) == late] or [0.0])
                fade.append(_clamp(big / per_frame / frames, 0.18, 0.45))
            settle = min(0.25, PARAMS.get("ANKLE_SWING_SETTLE_S", 0.0) * _fps() / frames)
            for k, i in enumerate(idx):
                c = (pos[k] - neg[k]) * smoothstep(us[k] / fade[0]) * smoothstep((1 - settle - us[k]) / fade[1])
                d = c - ank.get(i, 0.0)
                if abs(d) < 1e-3:
                    continue
                ank[i] = c
                A, Rf, Rt, st = tgt[i]
                lat = (Rf @ rig.legs[s].restq[rig.legs[s].foot].inverted()) @ rig.geo[s]["lat"]
                r = Quaternion(lat, -math.radians(d))
                tgt[i][1] = (r @ Rf).normalized()
                tgt[i][2] = (r @ Rt).normalized()
                if abs(d) > 0.2:
                    changed = True
            # 1b) the strike: over the swing's last STRIKE_PITCH_SETTLE_S the boot's pitch eases onto the pitch it
            #     lands with, so it no longer turns with the source onto a strike the caps flattened (the push's
            #     boots came down 5 deg toes-down and tipped 7.5 deg in the contact frame: review-3 gait-r3-3)
            st_s = PARAMS.get("STRIKE_PITCH_SETTLE_S", 0.0)
            if st_s > 0.0:
                leg = rig.legs[s]
                Rf0 = leg.restq[leg.foot]
                fwd = rig.geo[s]["fwd"]
                p_land = pitch_roll_yaw(sw._pose_b_land(sw.t_b)[1], Rf0, fwd)[0]
                s2 = min(0.4, st_s * _fps() / frames)
                for k, i in enumerate(idx):
                    key = ("strike", i)
                    w = smoothstep((us[k] - (1.0 - s2)) / s2)
                    p_now = pitch_roll_yaw(tgt[i][1], Rf0, fwd)[0] - ank.get(key, 0.0)
                    c = (p_land - p_now) * w
                    d = c - ank.get(key, 0.0)
                    if abs(d) < 1e-3:
                        continue
                    ank[key] = c
                    A, Rf, Rt, st = tgt[i]
                    lat = (Rf @ Rf0.inverted()) @ rig.geo[s]["lat"]
                    r = Quaternion(lat, -math.radians(d))
                    tgt[i][1] = (r @ Rf).normalized()
                    tgt[i][2] = (r @ Rt).normalized()
                    if abs(d) > 0.2:
                        changed = True
        # 2) pointing down: in gait and jump swings the foot never points further down than both the corrected
        #    source at that moment and the plants on either side (a push-off's pitch carried into a source that
        #    keeps pointing threw a jump's feet 20 degrees past the source)
        if kind in ("cycle", "jump") and (sw.pa is not None or sw.pb is not None):
            leg = rig.legs[s]
            Rf0 = leg.restq[leg.foot]
            fwd = rig.geo[s]["fwd"]
            ends = []
            if sw.pa is not None:
                ends.append(pitch_roll_yaw(sw._pose_a(sw.ta_)[1], Rf0, fwd)[0])
            if sw.pb is not None:
                ends.append(pitch_roll_yaw(sw._pose_b_land(sw.tb_)[1], Rf0, fwd)[0])
            p_ends = min(ends)
            need = []
            air = PARAMS["JUMP_AIR_PITCH"] if kind == "jump" else None
            # 1.5: a takeoff that points less far than JUMP_AIR_PITCH holds to it from its first air frame
            air_now = air is not None and sw.pa is not None and ends[0] >= air - 1e-6
            for k, i in enumerate(idx):
                p_res = pitch_roll_yaw(tgt[i][1], Rf0, fwd)[0]
                p_src = math.degrees(sw.orig[s]["pitch"].at(tts[k]))
                c = max(0.0, min(p_src, p_ends) - PARAMS["SWING_PITCH_TOL"] - p_res)
                if air is not None:
                    # a jump's boot in the air points down at most JUMP_AIR_PITCH (eased in after the takeoff,
                    # whose pose points further)
                    w = 1.0 if (air_now or sw.pa is None) else smoothstep((tts[k] - sw.t_a) / (0.1 * _fps()))
                    le = PARAMS.get("JUMP_LAND_EASE_S") or 0.0
                    if le > 0.0 and sw.pb is not None:
                        # 1.6 (review-5 ground-r5-1, ruling R2 "ease the approach to the landing the same way"):
                        # over its last JUMP_LAND_EASE_S the boot eases from the cap onto the corrected source's
                        # own pitch, as it comes down onto its touch; 1.7: the ease ends where the landing hold
                        # starts (JUMP_LAND_SOURCE)
                        w *= smoothstep((sw.t_b - sw.land_hold() - tts[k]) / (le * _fps()))
                    c = max(c, (air - p_res) * w)
                if both and kind == "cycle":
                    # raising the toes raises the ankle angle as much: never past step 1's toes-up limit
                    room = PARAMS["ANKLE_SWING_LIMIT_UP"] - _ankle_angle(rig, s, out[i][1], tgt[i][1])
                    c = min(c, max(0.0, room))
                need.append(c)
            if any(c > 0.2 for c in need):
                env = _envelope(need, 0, 0.7, False)
                if sw.land_hold() > 0.0:
                    # 1.7: the cap's spread stops at a jump's landing hold (its Gaussian carried the cap into it)
                    env = [0.0 if sw.in_land_hold(tts[k]) else c for k, c in enumerate(env)]
                # 1.6 (review-5 ground-r5-1): over a jump's landing hold (the source's own descent onto its touch)
                # the boot turns up about its toe tip, not its ankle, so the toe, the point that touches first,
                # follows the corrected source's path down (turned about the ankle, the toe hung 20-43 mm above the
                # source's one frame before the touch and dropped 33-41 mm in the last half frame)
                hb_l = (sw.hold[1] if sw.hold is not None else 0.0) if (kind == "jump" and sw.pb is not None
                                                                         and PARAMS.get("JUMP_LAND_TOE_PIVOT")) \
                    else 0.0
                for k, i in enumerate(idx):
                    c = env[k]
                    if c < 1e-3:
                        continue
                    A, Rf, Rt, st = tgt[i]
                    lat = (Rf @ Rf0.inverted()) @ rig.geo[s]["lat"]
                    r = Quaternion(lat, -math.radians(c))
                    Rf2, Rt2 = (r @ Rf).normalized(), (r @ Rt).normalized()
                    if hb_l > 0.0:
                        rmp = max(1.0, (PARAMS.get("JUMP_LAND_PIVOT_RAMP_S") or 0.0) * _fps())
                        wpiv = smoothstep((hb_l + rmp - (sw.t_b - tts[k])) / rmp)
                        if wpiv > 0.0:
                            tip0 = contact_points(rig, s, A, Rf, Rt)[2]
                            tip1 = contact_points(rig, s, A, Rf2, Rt2)[2]
                            tgt[i][0] = A + (tip0 - tip1) * wpiv
                    tgt[i][1] = Rf2
                    tgt[i][2] = Rt2
                changed = True
        # 3) clearance. Next to each plant the boot's lowest point must rise at least along a landing /
        #    lift-off profile (0 at the plant, LAND_CLEAR_FINAL after LAND_WIN_S), so it never sinks into or
        #    scrapes along the floor while it moves against it; in gaits the toe also clears the floor by
        #    CLEAR_FINAL mid-swing. In falls only the profile next to a plant and the floor itself count. A
        #    climb's open swings next to a raised plant (the wall phase's links to the ledge) keep the source's
        #    path: a ledge is not under a boot that comes up the wall beside it. Those next to a floor plant
        #    clear the floor like any other swing (the boot leaves its run-up contact and lands on it)
        end_pl = sw.pa if sw.pa is not None else sw.pb
        wall_link = kind == "climb" and not both and getattr(end_pl, "z", 0.0) > 1e-9
        # a climb's step from one raised plant to another (on the ledge, at the top-out) follows the source's own
        # lift-off and landing: those plants end where the boot stops standing still, not at a toe-off, so the
        # lift-off and landing profiles popped the boot 12 mm up in one frame as the source boot was only starting
        # to rise, and dropped it 10 mm in one frame onto the next plant. It only must not sink into the surface
        raised_step = (kind == "climb" and both and getattr(sw.pa, "z", 0.0) > 1e-9
                       and getattr(sw.pb, "z", 0.0) > 1e-9)
        if (sw.pa is not None or sw.pb is not None) and not wall_link:
            fps = _fps()
            acc = PARAMS["LAND_ACC_FINAL"] / k_final / (fps * fps)  # raw metres per frame^2
            acc_lift = PARAMS["LIFT_ACC_FINAL"] / k_final / (fps * fps)
            z_a = getattr(sw.pa, "z", 0.0) if sw.pa is not None else 0.0
            z_b = getattr(sw.pb, "z", 0.0) if sw.pb is not None else 0.0
            need = []
            hold_adj = {}  # 1.7: a jump's landing hold: signed height changes, by position in idx
            for k, i in enumerate(idx):
                tt = tts[k]
                if sw.in_approach(tt) or sw.in_departure(tt):
                    need.append(0.0)
                    continue
                zlow, ztoe = lows(i)
                u = us[k]
                # heights above the surface the foot leaves or lands on (a ledge), else the floor
                zs = z_b if (sw.pb is not None and (sw.pa is None or u >= 0.5)) else z_a
                zlow, ztoe = zlow - zs, ztoe - zs
                if raised_step:
                    need.append(max(0.0, -zlow))
                    continue
                req_low = land_clear
                if sw.pa is not None:
                    req_low = min(req_low, _lift_profile(sw, tt - sw.t_a, acc_lift, land_clear))
                if sw.pb is not None:
                    req_low = min(req_low, _land_profile(sw, sw.t_b - tt, acc, land_clear))
                if sw.in_land_hold(tt):
                    # 1.7 (JUMP_LAND_SOURCE): over a jump's landing hold the boot only stays as high as the corrected
                    # source's (the profile held it 12 mm up a frame before the touch, where the source's was 3)
                    req_low = min(req_low, max(0.0, _src_skin_low(rig, clip, s, i) - rig.u(0.001)))
                    share = PARAMS.get("JUMP_LAND_GAP_SHARE")
                    if share is not None:
                        # ... and its lowest point goes onto the source's, less JUMP_LAND_GAP_SHARE of the gap the
                        # source's boot still has on the touchdown frame (raised or lowered: the hold's held offset
                        # carried the whole touchdown-frame difference up into the air)
                        i_b = _key_at(clip, sw.t_b)
                        gap = max(0.0, _src_skin_low(rig, clip, s, i_b)) if i_b is not None else 0.0
                        target = max(0.0, _src_skin_low(rig, clip, s, i) - share * gap)
                        hb_ = sw.land_hold()
                        w_h = smoothstep((tt - (sw.t_b - hb_)) / max(1.0, 0.5 * hb_))
                        hold_adj[k] = (target - zlow) * w_h
                        need.append(0.0)
                        continue
                if not both:
                    # an open end (clip edge): only the stretch next to the plant must clear the floor
                    dt_p = (tt - sw.t_a) if sw.pa is not None else (sw.t_b - tt)
                    tau = math.sqrt(land_clear / acc)
                    req_low *= 1.0 - smoothstep((dt_p - 2.0 * tau) / tau)
                if both:
                    w = smoothstep(u / 0.2) * smoothstep((1 - u) / 0.2)
                elif sw.pa is not None:
                    w = smoothstep(u / 0.2)
                else:
                    w = smoothstep((1 - u) / 0.2)
                req_toe = clear * w if (kind in ("cycle", "turn") and both) else 0.0
                if kind == "fall":
                    k0, k1 = max(0, k - 1), min(len(idx) - 1, k + 1)
                    if k1 > k0:
                        v = (tgt[idx[k1]][0] - tgt[idx[k0]][0]).xy.length / max(tts[k1] - tts[k0], 1e-9)
                        if v > PARAMS["FALL_SLIDE_V_FINAL"] / k_final / fps:
                            req_low = max(req_low, PARAMS["FALL_SKIM_FINAL"] / k_final * _skim_ramp(sw, tt))
                need.append(max(0.0, req_toe - ztoe, req_low - zlow))
            if any(x > rig.u(0.0001) for x in need):
                sm = _gauss(need, 0.7, False)
                lift = [max(a, b) for a, b in zip(sm, need)]
                for k, i in enumerate(idx):
                    if k in hold_adj:
                        continue  # 1.7: a landing hold's height is its own (below)
                    if lift[k] > 1e-7:
                        tgt[i][0] = tgt[i][0] + Vector((0.0, 0.0, lift[k]))
                changed = True
            for k, dz in hold_adj.items():
                if abs(dz) > 1e-7:
                    tgt[idx[k]][0] = tgt[idx[k]][0] + Vector((0.0, 0.0, dz))
                    if abs(dz) > rig.u(0.0002):
                        changed = True
    if ring and dup and changed:
        tgt[n - 1][0], tgt[n - 1][1], tgt[n - 1][2] = tgt[0][0].copy(), tgt[0][1].copy(), tgt[0][2].copy()
    return changed


def _bake(rig, arm, action, clip, res, ext=None, log=None):
    """Write Thigh/Calf/Foot/ToeBase rotation keys (and Hip location keys if the hip moved), at the original
    key times and at every whole frame between them."""
    cb = _channelbag(action, arm)
    rows = _frames(clip, res, ext)
    times = [r[0] for r in rows]
    n = len(rows)
    wrote = []
    for s in SIDES:
        leg = rig.legs[s]
        series = {b: [] for b in leg.bones}
        for i in range(n):
            Rth, Rc, Rf, Rt = rows[i][2][s]
            Mp = rows[i][1][leg.pelvis]
            Rp = Mp.to_quaternion()
            q_th = (Rp @ leg.relq[leg.thigh]).inverted() @ Rth
            q_c = (Rth @ leg.relq[leg.calf]).inverted() @ Rc
            q_f = (Rc @ leg.relq[leg.foot]).inverted() @ Rf
            q_t = (Rf @ leg.relq[leg.toe]).inverted() @ Rt
            for b, q in ((leg.thigh, q_th), (leg.calf, q_c), (leg.foot, q_f), (leg.toe, q_t)):
                q = q.normalized()
                if series[b] and series[b][-1].dot(q) < 0:
                    q = -q
                series[b].append(q)
        for b, qs in series.items():
            path = f'pose.bones["{b}"].rotation_quaternion'
            for ci in range(4):
                vals = [q[ci] for q in qs]
                _write_curve(cb, path, ci, b, times, vals)
            wrote.append(b)
    moved = max(r[3].length for r in rows) > 1e-7
    if moved:
        # loc' = loc + (M_parent @ rel_hip).rot^-1 @ delta (armature space)
        path = f'pose.bones["{rig.hip}"].location'
        old = []
        for ci in range(3):
            fc = cb.fcurves.find(path, index=ci)
            old.append([fc.evaluate(t) if fc else 0.0 for t in times])
        new = [[], [], []]
        for i in range(n):
            if rig.hip_parent:
                Rpar = rows[i][1][rig.hip_parent].to_quaternion()
            else:
                Rpar = Quaternion()
            R = (Rpar @ rig.hip_rel.to_quaternion())
            dl = R.inverted() @ rows[i][3]
            for ci in range(3):
                new[ci].append(old[ci][i] + dl[ci])
        for ci in range(3):
            _write_curve(cb, path, ci, rig.hip, times, new[ci])
        wrote.append(rig.hip + " location")
    if getattr(action, "use_frame_range", False) and action.frame_end < times[-1] - 1e-6:
        action.frame_end = times[-1]
    return wrote


def _write_curve(cb, path, index, group, times, vals):
    fc = cb.fcurves.find(path, index=index)
    if fc is None:
        fc = cb.fcurves.new(path, index=index, group_name=group)
    kp = fc.keyframe_points
    n = len(times)
    if len(kp) != n:
        kp.clear()
        kp.add(n)
    co = []
    for t, v in zip(times, vals):
        co += [t, v]
    kp.foreach_set("co", co)
    kp.foreach_set("handle_left", co)
    kp.foreach_set("handle_right", co)
    kp.foreach_set("interpolation", [_LINEAR] * n)
    fc.update()


# ----------------------------------------------------------------------------------------------------
# the API
# ----------------------------------------------------------------------------------------------------

_CACHE = {}
LOOP_NAMES = r"^(idle|standing_relax)"  # without loops=: besides cycles, the clips named like this loop in the game
KINDS = ("cycle", "standing", "seated", "turn", "jump", "fall", "climb", "other", "keep")
_SOURCE_LAST = {}  # action name: the source's last key, from before close_loops gave the clip a closing key
_SEAM_SHORT = {}  # cycles close_loops found one key short ({name: stride keys or None}): the planner smooths
#                   their feet across the seam


def _carriers(arm, legs):
    """The bones that carry the legs: the thighs' parent and its parents up to the root (Pelvis, Hip, BoneRoot)."""
    out = []
    p = arm.data.bones[legs["L"].thigh].parent
    while p is not None:
        out.append(p.name)
        p = p.parent
    return out


def _seam_extend(vals, Pk, rot):
    """The key after the last of a cycle one key short, and the speed it leaves with: with whole strides of Pk
    keys, the same phase one stride earlier (plus the drift between the strides) and that stride's step out of
    it; else one more step at the last speed (None for the speed: the last step's). Returns (value, speed)."""
    n = len(vals)
    if Pk and 2 <= Pk <= n - 2:
        if rot:
            q = [v.normalized() for v in vals]
            for i in range(1, n):
                if q[i].dot(q[i - 1]) < 0:
                    q[i] = -q[i]
            drift = q[n - 1] @ q[n - 1 - Pk].inverted()
            E = (drift @ q[n - Pk]).normalized()
            if E.dot(q[n - 1]) < 0:
                E = -E
            return E, quat_log(q[n + 1 - Pk] @ q[n - Pk].inverted())
        E = vals[n - Pk] + (vals[n - 1] - vals[n - 1 - Pk])
        return E, vals[n + 1 - Pk] - vals[n - Pk]
    if rot:
        a, z = vals[-2].normalized(), vals[-1].normalized()
        if a.dot(z) < 0:
            a = -a
        return ((z @ a.inverted()) @ z).normalized(), None
    return vals[-1] + (vals[-1] - vals[-2]), None


def _hermite_close(vals, K, rot, v_out=None):
    """Close a loop series the way hands.py closes the body's (both steps then agree): the gap between the last
    value and the first is bent away over the first and last K samples, half at each end, with a C1 Hermite
    blend, so the motion runs through the seam at the average of both sides' speeds and the last value is the
    first. vals: quaternions (rot) or vectors. v_out: the speed the motion would leave the last value with (a
    stride's own step out of that phase; a rotation vector for rot); None: the last step's (no acceleration
    through the seam). Returns the new list."""
    N = len(vals) - 1
    K = max(1, min(K, N // 2))

    def h00(x): return 2 * x ** 3 - 3 * x ** 2 + 1
    def h10(x): return x ** 3 - 2 * x ** 2 + x
    def h01(x): return -2 * x ** 3 + 3 * x ** 2
    def h11(x): return x ** 3 - x ** 2
    if rot:
        q = [v.normalized() for v in vals]
        for i in range(1, len(q)):
            if q[i].dot(q[i - 1]) < 0:
                q[i] = -q[i]
        delta = quat_log(q[0] @ q[N].inverted())
        mis = quat_log(q[1] @ q[0].inverted()) - (v_out if v_out is not None else quat_log(q[N] @ q[N - 1].inverted()))
        new = list(q)
        for i in range(N - K, N + 1):
            x = (i - (N - K)) / K
            new[i] = (quat_exp(delta * (0.5 * h01(x)) + mis * (0.5 * K * h11(x))) @ q[i]).normalized()
        for i in range(0, K + 1):
            x = i / K
            new[i] = (quat_exp(delta * (-0.5 * h00(x)) + mis * (-0.5 * K * h10(x))) @ new[i]).normalized()
        new[N] = new[0].copy()
        return new
    P_ = [Vector(v) for v in vals]
    delta = P_[0] - P_[N]
    mis = (P_[1] - P_[0]) - (Vector(v_out) if v_out is not None else (P_[N] - P_[N - 1]))
    new = [v.copy() for v in P_]
    for i in range(N - K, N + 1):
        x = (i - (N - K)) / K
        new[i] = new[i] + delta * (0.5 * h01(x)) + mis * (0.5 * K * h11(x))
    for i in range(0, K + 1):
        x = i / K
        new[i] = new[i] - delta * (0.5 * h00(x)) - mis * (0.5 * K * h10(x))
    new[N] = new[0].copy()
    return new


def close_loops(arm, actions=None, kinds=None, loops=None, log=print):
    """Kit step, before the push is made and before fix_all(): close the legs of every loop.

    A glTF engine loops a clip by jumping from its last frame straight to its first, so a loop is seamless only
    when its last key repeats its first. Loops here are the cycles (kind 'cycle', by name or kinds) and the clips
    in `loops` (the names that loop in the game, such as the hand system's cyclic clips; without it, the clips
    named like LOOP_NAMES). Never a clip of kind keep, climb, fall, jump or turn. For each of them:
      * one step short (Tripo's run holds two strides in 38 keys, and the key after the last would be the first
        again: the jump from the last pose to the first reads as an ordinary step of the legs and hip, or a
        cycle's legs and hip repeat every P keys with the key count a whole number of P): a closing key, one key
        step after the last;
      * a standing loop whose legs end a little off their first pose (a retargeted clip): no new key.
    Either way the gap is bent away over the first and last K = clamp(0.27 N, 8, 20) keys, half at each end, the
    way hands.py's loop closer does it, so the legs run through the seam at their own speed with no one-frame
    jump. Only the legs (thigh, calf, foot, toe and their twist bones) and the bones that carry them (Pelvis,
    Hip, BoneRoot: feet can plant a loop only if what carries the legs closes) are keyed; every other bone keeps
    its own wrap, which hands.py's loop closer bends away after feet (it skips bones that already close). A clip
    whose hips travel, or whose legs end far from their first pose, is left open. Returns {action name: what was
    done}."""
    legs = {s: Leg(arm, s) for s in SIDES}
    hip = _hip_bone(arm, legs)
    names = [hip] + [b for s in SIDES for b in legs[s].bones]
    carriers = _carriers(arm, legs)
    keyed = list(dict.fromkeys(carriers + [b for s in SIDES for b in legs[s].bones + legs[s].twists]))
    reach = legs["L"].L1 + legs["L"].L2
    rest_h = max(b.head_local.z for b in arm.data.bones) - min(b.head_local.z for b in arm.data.bones)
    done = {}
    for act in (actions if actions is not None else armature_actions(arm)):
        kind = (kinds or {}).get(act.name) or detect_kind(act.name)
        if kind not in KINDS:
            raise ValueError(f"close_loops: {act.name}: unknown kind {kind!r} (one of {', '.join(KINDS)})")
        named = (act.name in loops) if loops is not None else bool(re.search(LOOP_NAMES, act.name.lower()))
        if kind in ("keep", "climb", "fall", "jump", "turn") or (kind != "cycle" and not named):
            continue
        times = key_times(act)
        n = len(times)
        if n < 10:
            continue
        _SOURCE_LAST.setdefault(act.name, times[-1])
        Ms = sample_pose(arm, act, times, names)

        def err(a, b):
            dp = max((a[k].translation - b[k].translation).length for k in names)
            da = max(angle_deg(a[k].to_quaternion().rotation_difference(b[k].to_quaternion())) for k in names)
            return dp, da
        dp, da = err(Ms[-1], Ms[0])
        if dp < 2e-5 * reach and da < 0.05:
            done[act.name] = "closed already"
            continue
        # the wrap read as one more step: how far it strays from the steps beside it
        worst = 0.0
        for k in names:
            p_m1, p0, p1, p2 = (Ms[-2][k].translation, Ms[-1][k].translation, Ms[0][k].translation,
                                Ms[1][k].translation)
            v_prev, v_wrap, v_next = p0 - p_m1, p1 - p0, p2 - p1
            scale = max(v_prev.length, v_next.length, 0.004 * reach)
            worst = max(worst, (v_wrap - 0.5 * (v_prev + v_next)).length / scale)
        short = None
        stride = None
        if kind == "cycle" and dp > 0.005 * reach:
            # whole strides (gait cycles only: a still pose repeats at any count): key k matches key k + Pk, and
            # the key count is a multiple of Pk
            best = None
            for Pk in range(4, n // 2 + 1):
                if n % Pk:
                    continue
                es = sorted(err(Ms[k], Ms[k + Pk])[0] for k in range(n - Pk))
                e = es[len(es) // 2]
                if best is None or e < best[1]:
                    best = (Pk, e)
            if best and best[1] < PARAMS["LOOP_STRIDE_MATCH"] * reach:
                stride = best[0]
        if worst < PARAMS["LOOP_STEP_ERR"] and dp > 0.005 * reach:
            short = f"the wrap is an ordinary step (off by {100 * worst:.0f}% of one)"
        elif stride is not None:
            short = (f"{n // stride} strides of {stride} keys (the legs and hip repeat within "
                     f"{100 * best[1] / reach:.1f}% of the leg length)")
        if short is None and (kind == "cycle" and dp > 0.005 * reach or dp > 0.10 * reach):
            done[act.name] = (f"left open: across the wrap the legs and hip jump {100 * dp / reach:.0f}% of the leg "
                              f"length, more than a step" + (", and the clip is no whole number of strides"
                                                             if kind == "cycle" else ""))
            continue
        step = times[1] - times[0]
        t_new = times[-1] + step if short else None
        out_times = times + [t_new] if short else list(times)
        N = len(out_times) - 1
        K = int(round(_clamp(0.27 * N, 8, 20)))
        cb = _channelbag(act, arm)
        bent = []
        for b in keyed:
            for prop, size in (("rotation_quaternion", 4), ("location", 3), ("scale", 3)):
                path = f'pose.bones["{b}"].{prop}'
                fcs = [cb.fcurves.find(path, index=i) for i in range(size)]
                if any(fc is None for fc in fcs):
                    continue
                if prop == "rotation_quaternion":
                    vals = [Quaternion([fc.evaluate(t) for fc in fcs]) for t in times]
                else:
                    vals = [Vector([fc.evaluate(t) for fc in fcs]) for t in times]
                if prop == "scale" or (short and b not in carriers):
                    if not short:
                        continue
                    # one key short: the legs' closing key repeats their first key; the planner smooths the
                    # feet across the seam (bending the leg rotations here would bend a planted foot's slide and
                    # throw off the travel speed read from it)
                    first = vals[0].copy()
                    if prop == "rotation_quaternion" and first.dot(vals[-1]) < 0:
                        first = -first
                    new = vals + [first]
                    for i, fc in enumerate(fcs):
                        _write_curve(cb, path, i, b, out_times, [v[i] for v in new])
                    continue
                else:
                    v_out = None
                    if short:
                        E, v_out = _seam_extend(vals, stride, prop == "rotation_quaternion")
                        vals = vals + [E]
                    gap = (angle_deg(vals[0].normalized().rotation_difference(vals[-1].normalized()))
                           if prop == "rotation_quaternion" else (vals[0] - vals[-1]).length)
                    if prop == "location" and gap > 0.05 * rest_h:
                        continue  # the clip travels (root motion): left as it is
                    if gap < (0.01 if prop == "rotation_quaternion" else 1e-6) and not short:
                        continue
                    new = _hermite_close(vals, K, prop == "rotation_quaternion", v_out)
                    if prop == "rotation_quaternion":
                        for i in range(1, len(new)):
                            if new[i].dot(new[i - 1]) < 0:
                                new[i] = -new[i]
                    if gap >= (0.05 if prop == "rotation_quaternion" else 2e-5 * reach):
                        bent.append(b)
                for i, fc in enumerate(fcs):
                    _write_curve(cb, path, i, b, out_times, [v[i] for v in new])
        if short and getattr(act, "use_frame_range", False) and act.frame_end < t_new:
            act.frame_end = t_new
        if short and kind == "cycle":
            _SEAM_SHORT[act.name] = stride
        what = (f"closing key added at frame {t_new:g} ({short})" if short else
                f"legs closed (they ended {100 * dp / reach:.1f}% of the leg length and {da:.1f} deg off the first "
                f"pose)")
        if not bent and not short:
            done[act.name] = f"closed already (within {da:.2f} deg)"
            continue
        done[act.name] = (f"{what}; the gap bent away over the first and last {K} keys on {len(set(bent))} bones "
                          f"({', '.join(sorted(set(bent)))}; the rest is left to the hand system's loop closer)"
                          + ("; the feet are smoothed across the seam when they are planned" if short else ""))
    if log:
        for name, what in done.items():
            log(f"FEET close_loops {name}: {what}")
    return done


def check_loops(arm, motion, actions=None, tol_deg=0.1, tol_final_m=0.0005):
    """Kit step after the hand system, before write_motion(): each record's 'loops' says whether the action's
    last frame really is its first pose on every animated channel of the final action (rotations within tol_deg,
    positions within tol_final_m at final size). Every channel is checked; an open clip's loop_seam names the
    channel that differs most, measured as how far it moves its bone's tail across the seam (a turn: the chord
    its bone's length sweeps; a move: the move), in mm at final size, so turns and moves compare (loop_seam_mm).
    Returns {action name: loops}."""
    scale = motion.get("scale", 1.0) or 1.0
    by_name = {a.name: a for a in (actions if actions is not None else armature_actions(arm))}
    out = {}
    for name, rec in motion.get("actions", {}).items():
        act = by_name.get(name) or bpy.data.actions.get(name)
        if act is None or rec.get("kind") == "keep":
            continue
        times = key_times(act)
        if len(times) < 2:
            continue
        t0, t1 = times[0], times[-1]
        ok = True
        seams = []  # (mm at final size, text)
        groups = {}
        for fc in action_fcurves(act):
            groups.setdefault(fc.data_path, {})[fc.array_index] = fc
        for path, chans in groups.items():
            bone = path.split('"')[1] if '"' in path else path
            b = arm.data.bones.get(bone)
            blen = b.length if b is not None else 0.0
            if path.endswith("rotation_quaternion") and len(chans) == 4:
                qa = Quaternion([chans[i].evaluate(t0) for i in range(4)]).normalized()
                qb = Quaternion([chans[i].evaluate(t1) for i in range(4)]).normalized()
                e = angle_deg(qa.rotation_difference(qb))
                if e > tol_deg:
                    ok = False
                    mm = 1000.0 * 2.0 * blen * math.sin(math.radians(e) / 2.0) * scale
                    seams.append((mm, f"{bone} turns {e:.2f} deg ({mm:.1f} mm at its tail)"))
            elif path.endswith("location") and len(chans) == 3:
                va = Vector([chans[i].evaluate(t0) for i in range(3)])
                vb = Vector([chans[i].evaluate(t1) for i in range(3)])
                e = (va - vb).length * scale
                if e > tol_final_m:
                    ok = False
                    seams.append((1000.0 * e, f"{bone} moves {1000 * e:.1f} mm"))
        rec["loops"] = ok
        rec["loops_checked"] = ("every animated channel of the final action (first vs last frame); loop_seam: the "
                                "channel that differs most, by how far it moves its bone's tail (mm, final size)")
        if not ok:
            seams.sort(key=lambda x: -x[0])
            rec["loop_seam"] = seams[0][1]
            rec["loop_seam_mm"] = round(seams[0][0], 2)
            rec["loop_seam_channels"] = len(seams)
        else:
            for k in ("loop_seam", "loop_seam_mm", "loop_seam_channels"):
                rec.pop(k, None)
        out[name] = ok
    return out


_BAKED = {}  # action name: what the feet step itself left, per exported whole frame (refresh_records compares)
_REC_BONES = ("Foot", "ToeBase")


def _slot_for(action, arm):
    """The action's slot for this armature (identifier OB<name>), else its first slot, else None."""
    slots = list(getattr(action, "slots", ()))
    for sl in slots:
        if getattr(sl, "identifier", "") == "OB" + arm.name:
            return sl
    return slots[0] if slots else None


def _pose_frames(arm, action, frames, names):
    """Pose-bone matrices (armature space, copies) of `names` at each frame of `frames` (whole or fractional) with
    `action` playing alone on the armature. The armature's action, slot, NLA mutes and the scene frame are put
    back afterwards."""
    scene = bpy.context.scene
    ad = arm.animation_data or arm.animation_data_create()
    old = (ad.action, getattr(ad, "action_slot", None), [(tr, tr.mute) for tr in ad.nla_tracks],
           scene.frame_current, scene.frame_subframe)
    out = {}
    try:
        for tr in ad.nla_tracks:
            tr.mute = True
        ad.action = action
        sl = _slot_for(action, arm)
        if sl is not None and hasattr(ad, "action_slot"):
            ad.action_slot = sl
        for f in frames:
            fi = int(math.floor(f + 1e-9))
            scene.frame_set(fi, subframe=max(0.0, f - fi))
            out[f] = {n: arm.pose.bones[n].matrix.copy() for n in names}
    finally:
        ad.action = old[0]
        if old[1] is not None and hasattr(ad, "action_slot"):
            try:
                ad.action_slot = old[1]
            except (RuntimeError, TypeError, ValueError):
                pass
        for tr, m in old[2]:
            tr.mute = m
        scene.frame_set(old[3], subframe=old[4])
    return out


def _leg_names(rig, s):
    leg = rig.legs[s]
    return [leg.thigh, leg.calf, leg.foot, leg.toe]


def _stash_baked(arm, action, rig, rec):
    """After the bake: each foot's Foot and ToeBase pose per exported whole frame (refresh_records compares the
    final action against it, to tell which clips a later step changed)."""
    if not rec.get("feet"):
        return
    e0, e1 = rec["export_frames"]
    names = [n for s in SIDES for n in _leg_names(rig, s)[2:]]
    _BAKED[action.name] = _pose_frames(arm, action, [float(f) for f in range(e0, e1 + 1)], names)


def _root_off_final(rec, f, ref):
    """How far (metres, character xy) an engine has moved the character between frame ref and frame f, as the
    record's travel says (constant travel for cycles, the short way round a loop; travel_curve_m; none)."""
    mode = rec.get("travel_mode")
    fps = rec.get("fps") or 30.0
    if mode == "constant":
        d, v = rec.get("travel_direction") or [1.0, 0.0, 0.0], rec.get("travel_speed_mps", 0.0)
        n = rec["frame_end"] - rec["frame_start"]
        df = f - ref
        if rec.get("legs_loop") and n > 0:
            df = (df + 0.5 * n) % n - 0.5 * n
        return Vector((d[0] * v * df / fps, d[1] * v * df / fps))
    if mode == "curve":
        c = rec.get("travel_curve_m") or [[0.0, 0.0]]
        e0 = rec["export_frames"][0]

        def at(x):
            u = _clamp(x - e0, 0.0, len(c) - 1.0)
            i = int(math.floor(u))
            j = min(i + 1, len(c) - 1)
            w = u - i
            return Vector((c[i][0] * (1 - w) + c[j][0] * w, c[i][1] * (1 - w) + c[j][1] * w))
        return at(f) - at(ref)
    return Vector((0.0, 0.0))


def _contact_frames(rec, a, b):
    """Whole frames from a to b inclusive (wrapping round a loop when a > b)."""
    a_, b_ = int(math.ceil(a - 1e-6)), int(math.floor(b + 1e-6))
    if b_ >= a_ or not rec.get("legs_loop"):
        return list(range(a_, b_ + 1))
    fs, fe = int(round(rec["frame_start"])), int(round(rec["frame_end"]))
    return list(range(a_, fe)) + list(range(fs, b_ + 1))


def lock_stretches(c):
    """Which point of a contact an engine locks over which frames, and which bone carries it (kit-notes section 5,
    step 3), from its events: up to the foot being flat the point that touches first (heel_m after a heel
    strike, ball_joint_m after a ball-first landing), then heel_m and ball_m (the whole foot) until heel_off, then
    ball_joint_m until toe_pivot, then toe_tip_m until the foot leaves (toe_off, takeoff or the contact's end).
    heel_m, ball_m and ball_joint_m ride on the Foot bone, toe_tip_m on the ToeBase. A pivot turns about pivot_m
    (the floor point under the ball it spins on; ball_m in records without it) carried by the ToeBase (its toes
    stay flat while the heel is up) for its whole length; a contact on the ball alone (on_ball, no heel_m) holds
    ball_joint_m, then toe_tip_m after toe_pivot; a sliding contact is never locked. A standing contact with
    heel_up_frames (1.5: the source's heel raise, the toes flat) holds ball_joint_m over those frames and heel_m and
    ball_m over the rest. In a looping clip a contact
    may cross the loop seam (its start frame larger than its end): so may a stretch (from > to: lock it to the
    loop end and on from the loop start; 1.4: these were dropped, review-3 check-wrap).
    Returns [(point key, from frame, to frame, "Foot" or "ToeBase")]."""
    if c.get("sliding"):
        return []
    ev = c.get("events_frame") or {}
    a, b = c["start_frame"], c["end_frame"]
    end = ev.get("toe_off", ev.get("takeoff", b))
    ho, tp = ev.get("heel_off"), ev.get("toe_pivot")
    out = []
    if c.get("kind") == "pivot":
        out.append(("pivot_m" if "pivot_m" in c else "ball_m", a, end, "ToeBase"))
    elif c.get("on_ball"):
        out.append(("ball_joint_m", a, tp if tp is not None else end, "Foot"))
        if tp is not None:
            out.append(("toe_tip_m", tp, end, "ToeBase"))
    else:
        flat = ev.get("foot_flat", ev.get("flat", a))
        if "heel_strike" in ev and flat > a:
            out.append(("heel_m", a, flat, "Foot"))
        elif "landing" in ev and flat > a:
            out.append(("ball_joint_m", a, flat, "Foot"))
        stop = ho if ho is not None else end
        cur = flat
        for u0, u1 in (c.get("heel_up_frames") or []) if a <= b else []:
            # 1.5 (STAND_HEEL_RAISE): a standing boot's heel raise, its toes flat on the floor: the ball joint holds
            # (the Foot turns about it), the whole foot before and after
            u0, u1 = max(u0, cur), min(u1, stop)
            if u1 <= u0 + 1e-6:
                continue
            if u0 > cur + 1e-6:
                out += [("heel_m", cur, u0, "Foot"), ("ball_m", cur, u0, "Foot")]
            out.append(("ball_joint_m", u0, u1, "Foot"))
            cur = u1
        if stop > cur + 1e-6 or cur == flat:
            out += [("heel_m", cur, stop, "Foot"), ("ball_m", cur, stop, "Foot")]
        if ho is not None:
            out.append(("ball_joint_m", ho, tp if tp is not None else end, "Foot"))
            if tp is not None:
                out.append(("toe_tip_m", tp, end, "ToeBase"))
    wrap = a > b  # the contact crosses the loop seam: compare frames on its own timeline

    def u(t):
        return t + 1e6 if wrap and t < a - 1e-6 else t
    return [x for x in out if x[0] in c and u(x[2]) >= u(x[1]) - 1e-6]


def _fit_heel_off(rig, rec, P, k, tol_mm=0.5):
    """A contact's heel_off as the baked clip has it: an ankle cap (ankle_cap_from) may lift the heel a little
    before the plan's heel_off (the shin past ANKLE_DORSI_MAX_PLANTED tips the boot onto its ball). The heel_m
    point, carried by the Foot from at_frame with the record's root motion, is followed over the whole frames
    from foot_flat to heel_off; where it first moves more than tol_mm, heel_off moves back to the moment it
    crossed (linear between frames). P: {frame: {bone: pose matrix}} with those frames and at_frame."""
    for s in SIDES:
        leg = rig.legs[s]
        for c in rec["feet"][s]["contacts"]:
            ev = c.get("events_frame") or {}
            if ("heel_m" not in c or "heel_off" not in ev or c.get("sliding") or c.get("on_ball")
                    or c.get("kind") == "pivot" or "at_frame" not in c):
                continue
            at = float(c["at_frame"])
            if at not in P:
                continue
            flat = ev.get("foot_flat", ev.get("flat", c["start_frame"]))
            ho = ev["heel_off"]
            p_at = _rec_point_raw(rig, c["heel_m"], k)
            loc = P[at][leg.foot].inverted() @ p_at
            prev = None
            for f in _contact_frames(rec, flat, ho):
                if float(f) not in P:
                    prev = None
                    continue
                q = P[float(f)][leg.foot] @ loc
                off = _root_off_final(rec, f, at)
                d = 1000.0 * k * (Vector((q.x + off.x / k, q.y + off.y / k, q.z)) - p_at).length
                if d > tol_mm:
                    if prev is None:
                        break  # moving from the first frame looked at: not an early lift
                    fp, dp = prev
                    x = _clamp((tol_mm - dp) / max(d - dp, 1e-9), 0.0, 1.0)
                    t_new = fp + x
                    n = rec["frame_end"] - rec["frame_start"]
                    # the plan's heel_off as a frame on the same side of the loop seam as t_new
                    ho_u = ho if (not rec.get("legs_loop") or ho >= flat) else ho + n
                    t_u = t_new if (not rec.get("legs_loop") or t_new >= flat) else t_new + n
                    if t_u < ho_u - 1e-3:
                        ev["heel_off_plan"] = ho
                        ev["heel_off"] = round(t_new if t_new <= rec["frame_end"] else t_new - n, 3)
                    break
                prev = (f, d)


def _fit_toe_points(rig, rec, P, k, reg=1e-4, sample=None):
    """The points an engine locks on the ToeBase (lock_stretches: toe_tip_m from toe_pivot until the foot leaves,
    a pivot's pivot_m over the whole pivot), measured on the clip as it is baked: the ToeBase-carried point that
    stays stillest over at_frame and the whole frames of its stretch, the character moved by the record's root
    motion, pulled gently (reg) toward the record's point where the motion leaves it free (along the toe's hinge).
    The boot's skinned contact (its sole on the floor) makes the toe turn about a point some 15 mm behind and 4 mm
    below the model's tip; the record gets that point. P: {frame: {bone: pose matrix}} holding those frames.
    Writes each point at at_frame (z absolute); a pivot also gets pivot_move_mm (its largest move left)."""
    import numpy as np
    for s in SIDES:
        leg = rig.legs[s]
        for c in rec["feet"][s]["contacts"]:
            if "at_frame" not in c or c.get("sliding"):
                continue
            at = float(c["at_frame"])
            if at not in P:
                continue
            for key, t0, t1, bone in lock_stretches(c):
                if bone != "ToeBase" or key not in ("toe_tip_m", "pivot_m"):
                    continue
                fr = [float(f) for f in _contact_frames(rec, t0, t1) if float(f) in P]
                fr = [f for f in fr if abs(f - at) > 1e-6]
                if len(fr) < 2:
                    # under two whole frames besides at_frame: two poses fix a line (a screw axis), not a point,
                    # and the fit lands anywhere on it (review-3 toe-tip-subframe-fit: Skywright's run R toe_pivot
                    # 22.8 to toe_off 23.0 put toe_tip_m 21 mm under the floor). The stretch is sampled between its
                    # ends too (sample: fractional frames); without that the record keeps the boot's own point
                    if sample is None or t1 - t0 < 1e-3:
                        continue
                    fx = [t0 + (t1 - t0) * j / 4.0 for j in range(5)]
                    P = dict(P)
                    P.update(sample([f for f in fx if f not in P]))
                    fr = sorted(set(fr) | set(fx))
                fr = [at] + fr
                Rs, Ts = [], []
                for f in fr:
                    M = P[f][leg.toe]
                    off = _root_off_final(rec, f, at)
                    Rs.append(np.array(M.to_quaternion().to_matrix()))
                    Ts.append(np.array((M.translation.x + off.x / k, M.translation.y + off.y / k,
                                        M.translation.z)))
                p0 = np.array(tuple(_rec_point_raw(rig, c[key], k)))
                xb0 = Rs[0].T @ (p0 - Ts[0])
                m = len(fr)
                A = np.zeros((3 * m + 3, 6))
                rhs = np.zeros(3 * m + 3)
                for j in range(m):
                    A[3 * j:3 * j + 3, :3] = Rs[j]
                    A[3 * j:3 * j + 3, 3:] = -np.eye(3)
                    rhs[3 * j:3 * j + 3] = -Ts[j]
                w = math.sqrt(reg * m)
                A[3 * m:, :3] = w * np.eye(3)
                rhs[3 * m:] = w * xb0
                xb = np.linalg.lstsq(A, rhs, rcond=None)[0][:3]
                pts = [R @ xb + T for R, T in zip(Rs, Ts)]
                pa = pts[0]
                c[key] = [round(float(pa[0]) * k, 4), round(float(pa[1]) * k, 4),
                          round((float(pa[2]) - rig.floor) * k, 4)]
                if key == "pivot_m":
                    c["pivot_move_mm"] = round(1000.0 * k * max(float(np.linalg.norm(q - pa)) for q in pts), 2)


def _rec_point_raw(rig, p, k):
    """A record point (metres, z above the floor) in raw armature space."""
    return Vector((p[0] / k, p[1] / k, p[2] / k + rig.floor))


def _boot_low_pose(rig, s, mats):
    """Lowest point of the skinned lower boot (raw armature z) for one frame's pose-bone matrices, or of the rigid
    boot model when the skin is not known."""
    leg = rig.legs[s]
    sk = getattr(rig, "skin", {}).get(s)
    if sk is not None:
        import numpy as np
        V = np.zeros((sk["n"], 3))
        for j, b in enumerate(sk["bones"]):
            Sm = np.array(mats[b]) @ sk["rest_inv"][j]
            V += sk["W"][:, j:j + 1] * (sk["P"] @ Sm.T)[:, :3]
        return float(V[:, 2].min())
    Mf, Mt = mats[leg.foot], mats[leg.toe]
    return boot_low(rig, s, Mf.translation.copy(), Mf.to_quaternion(), Mt.to_quaternion())[0]


def sliding_flag_fails(rec, s, name=""):
    """One foot's per-frame flags against its sliding contacts: an engine locks every frame whose
    planted_per_export_frame is 1, so a frame inside a sliding contact (or marked 1 in sliding_per_export_frame)
    must be 0 there, or the engine locks a boot that slides and it snaps when released. Pure data (the record
    only). Returns a list of failure texts, empty when the flags agree."""
    F = (rec.get("feet") or {}).get(s) or {}
    per = F.get("planted_per_export_frame") or []
    slid = F.get("sliding_per_export_frame") or []
    e0 = int(rec["export_frames"][0])
    bad = {e0 + i for i, (p_, q_) in enumerate(zip(per, slid)) if p_ and q_}
    for c in F.get("contacts") or []:
        if c.get("sliding"):
            bad |= {f for f in _contact_frames(rec, c["start_frame"], c["end_frame"])
                    if 0 <= f - e0 < len(per) and per[f - e0]}
    if not bad:
        return []
    b = sorted(bad)
    return [f"{name} {s}: {len(b)} frames of a sliding contact are flagged planted (f{b[0]}-f{b[-1]} in "
            f"planted_per_export_frame); an engine would lock them"]


def check_records(arm, motion, actions=None, stop=True, tol_lock_mm=3.0, tol_joint_mm=2.0, tol_ground_mm=3.0,
                  tol_yaw_deg=0.5, log=print):
    """The kit's record check, after the last step that writes keys (next to check_loops): each motion record is
    measured against the final action, as an engine would use it. For every contact that is not sliding:
      - each point an engine locks (lock_stretches) is put in its bone's space at at_frame (heel_m, ball_m and
        ball_joint_m: the Foot; toe_tip_m: the ToeBase) and carried through its stretch with the record's root
        motion (travel_mode): it may move at most tol_lock_mm;
      - ball_joint_m is at most tol_joint_mm from the ToeBase head at at_frame;
      - on every planted frame (planted_per_export_frame 1) the boot's lowest point is within tol_ground_mm of the
        contact's ground (0, or its surface_height_m).
    And for every foot: no frame of a sliding contact is flagged planted (sliding_flag_fails), and yaw_start_deg and
    yaw_end_deg are within tol_yaw_deg of the boot's heading on the first and last exported frame (fix round 4).
    1.7: every contact's events lie inside it and in order (event_order_fails), and the body's heading,
    body_yaw_start_deg and body_yaw_end_deg, is within tol_yaw_deg of the Root bone's on those frames.
    Every number is in mm at final size. stop: raise ValueError when anything is over (the build stops). Returns
    {"clips": {name: {...}}, "fails": [...], "summary": text}."""
    rig = _rig_for(arm, log=log)
    k = motion.get("scale") or getattr(rig, "k_final", 1.0)
    by_name = {a.name: a for a in (actions if actions is not None else armature_actions(arm))}
    clips, fails = {}, []
    n_ct = 0
    body = (0.0, "")
    for name, rec in motion.get("actions", {}).items():
        act = by_name.get(name) or bpy.data.actions.get(name)
        if act is not None and ("body_yaw_start_deg" in rec or "body_yaw_end_deg" in rec):
            now = _body_yaws(arm, rig, act, rec)  # 1.7 (integ-r6-1)
            for key, y in now.items():
                if key not in rec:
                    continue
                d = abs((y - rec[key] + 180.0) % 360.0 - 180.0)
                if d > body[0]:
                    body = (d, f"{name} {key}")
                if d > tol_yaw_deg:
                    fails.append(f"{name}: {key} {rec[key]:.2f} is {d:.2f} deg off the skeleton root's heading "
                                 f"({y:.2f}) at f{rec['export_frames'][0 if key.endswith('start_deg') else 1]}")
        if act is None or rec.get("kind") == "keep" or not rec.get("feet"):
            continue
        e0, e1 = rec["export_frames"]
        names = sorted({n for s in SIDES for n in _leg_names(rig, s)}
                       | {b for s in SIDES for b in (getattr(rig, "skin", {}).get(s, {}).get("bones", []))})
        names = [n for n in names if n in arm.pose.bones]
        frames = sorted({float(f) for f in range(e0, e1 + 1)}
                        | {float(c["at_frame"]) for s in SIDES for c in rec["feet"][s]["contacts"] if "at_frame" in c})
        P = _pose_frames(arm, act, frames, names)
        worst = {"lock": (0.0, ""), "joint": (0.0, ""), "ground": (0.0, ""), "yaw": (0.0, "")}
        for s in SIDES:
            leg = rig.legs[s]
            F = rec["feet"][s]
            per = F.get("planted_per_export_frame") or []
            fails.extend(sliding_flag_fails(rec, s, name))
            if s == SIDES[0]:
                fails.extend(event_order_fails(rec, name))  # 1.7 (integ-r6-5)
            for key, f in (("yaw_start_deg", e0), ("yaw_end_deg", e1)):
                if key not in F or float(f) not in P:
                    continue
                y = _boot_yaw_deg(rig, s, P[float(f)][leg.foot].to_quaternion())
                d = abs((y - F[key] + 180.0) % 360.0 - 180.0)
                if d > worst["yaw"][0]:
                    worst["yaw"] = (d, f"{name} {s} {key}")
                if d > tol_yaw_deg:
                    fails.append(f"{name} {s}: {key} {F[key]:.2f} is {d:.2f} deg off the boot's heading at f{f}")
            for ci, c in enumerate(F["contacts"]):
                if "ball_m" not in c or "at_frame" not in c:
                    continue
                n_ct += 1
                at = float(c["at_frame"])
                Mf_at, Mt_at = P[at][leg.foot], P[at][leg.toe]
                inv = {"f": Mf_at.inverted(), "t": Mt_at.inverted()}
                tag = f"{name} {s}{ci} {c.get('kind')} f{c['start_frame']:g}-{c['end_frame']:g}"
                # ball joint against the ToeBase head
                if "ball_joint_m" in c:
                    d = 1000.0 * k * (Mt_at.translation - _rec_point_raw(rig, c["ball_joint_m"], k)).length
                    if d > worst["joint"][0]:
                        worst["joint"] = (d, tag)
                    if d > tol_joint_mm:
                        fails.append(f"{tag}: ball_joint_m is {d:.1f} mm from the ToeBase head at f{at:g}")
                # locked points
                for key, t0, t1, bone in lock_stretches(c):
                    p_at = _rec_point_raw(rig, c[key], k)
                    which = "t" if bone == "ToeBase" else "f"
                    loc = inv[which] @ p_at
                    wd, wf = 0.0, None
                    for f in _contact_frames(rec, t0, t1):
                        if float(f) not in P:
                            continue
                        M = P[float(f)][leg.toe if which == "t" else leg.foot]
                        p = M @ loc
                        off = _root_off_final(rec, f, at)
                        pw = Vector((p.x * k + off.x, p.y * k + off.y, p.z * k))
                        d = 1000.0 * (pw - Vector((p_at.x * k, p_at.y * k, p_at.z * k))).length
                        if d > wd:
                            wd, wf = d, f
                    if wd > worst["lock"][0]:
                        worst["lock"] = (wd, f"{tag} {key} f{t0:g}-{t1:g} (f{wf})")
                    if wd > tol_lock_mm:
                        fails.append(f"{tag}: {key} locked f{t0:g}-{t1:g} moves {wd:.1f} mm (f{wf}) under the "
                                     f"record's root motion")
                # planted boot on its ground
                if c.get("sliding"):
                    continue
                g = c.get("surface_height_m", 0.0) or 0.0
                for f in _contact_frames(rec, c["start_frame"], c["end_frame"]):
                    i = f - e0
                    if not (0 <= i < len(per)) or not per[i] or float(f) not in P:
                        continue
                    low = (_boot_low_pose(rig, s, P[float(f)]) - rig.floor) * k
                    d = 1000.0 * (low - g)
                    if abs(d) > abs(worst["ground"][0]):
                        worst["ground"] = (d, f"{tag} f{f}")
                    if abs(d) > tol_ground_mm:
                        fails.append(f"{tag}: planted at f{f}, its lowest point is {d:+.1f} mm from its ground "
                                     f"({1000 * g:.1f} mm)")
        clips[name] = {key: {"mm": round(v[0], 2), "where": v[1]} for key, v in worst.items()}
    lock = max((v["lock"]["mm"], n) for n, v in clips.items()) if clips else (0.0, "")
    joint = max((v["joint"]["mm"], n) for n, v in clips.items()) if clips else (0.0, "")
    ground = max((abs(v["ground"]["mm"]), n) for n, v in clips.items()) if clips else (0.0, "")
    yaw = max((v["yaw"]["mm"], n) for n, v in clips.items()) if clips else (0.0, "")
    summary = (f"{len(clips)} clips, {n_ct} contacts: worst locked-point drift {lock[0]:.2f} mm ({lock[1]}), "
               f"ball joint {joint[0]:.2f} mm ({joint[1]}), planted boot off its ground {ground[0]:.2f} mm "
               f"({ground[1]}), end headings {yaw[0]:.2f} deg ({yaw[1]}), body headings {body[0]:.2f} deg "
               f"({body[1] or 'all'}); limits {tol_lock_mm:g} / "
               f"{tol_joint_mm:g} / {tol_ground_mm:g} mm, {tol_yaw_deg:g} deg: "
               + ("OK" if not fails else f"{len(fails)} over"))
    if log:
        log("FEET check_records: " + summary)
        for x in fails[:20]:
            log("FEET check_records:   " + x)
    out = {"clips": clips, "fails": fails, "summary": summary}
    if stop and fails:
        raise ValueError("feet.check_records: the motion records do not match the final actions: " + summary
                         + "; " + "; ".join(fails[:8]))
    return out


def refresh_records(arm, motion, actions=None, tol_mm=0.5, tol_deg=0.2, log=print):
    """The kit's record refresh, after the last step that writes keys and before check_records: each clip's legs
    as they ship are compared with what the feet step baked. A clip a later step changed (its Foot or ToeBase
    moved more than tol_mm at final size, or turned more than tol_deg, on any exported frame) gets each contact's
    points measured again on the final action at at_frame (heel_m, ball_m, toe_tip_m on its ground, ball_joint_m,
    ball_gltf, yaw_deg), so the record describes the clip that ships; check_records then says whether its
    contacts still hold. 1.7: every record's body_yaw_start_deg and body_yaw_end_deg (the skeleton root's heading
    at its first and last exported frame) are read again from the final action, keep clips' too.
    Returns {action name: "unchanged" or what changed}."""
    rig = _rig_for(arm, log=log)
    k = motion.get("scale") or getattr(rig, "k_final", 1.0)
    by_name = {a.name: a for a in (actions if actions is not None else armature_actions(arm))}
    out = {}
    for name, rec in motion.get("actions", {}).items():
        act = by_name.get(name) or bpy.data.actions.get(name)
        if act is not None:
            rec.update(_body_yaws(arm, rig, act, rec))  # 1.7 (integ-r6-1): every record, keep clips too
        if act is None or rec.get("kind") == "keep" or not rec.get("feet"):
            continue
        base = _BAKED.get(name)
        if base is None:
            out[name] = "not stashed (made outside fix_all/fix_action)"
            continue
        names = [n for s in SIDES for n in _leg_names(rig, s)[2:]]
        P = _pose_frames(arm, act, sorted(base), names)
        dmax, amax, where = 0.0, 0.0, None
        for f, mats in base.items():
            for n in names:
                d = 1000.0 * k * (P[f][n].translation - mats[n].translation).length
                a = angle_deg(P[f][n].to_quaternion().rotation_difference(mats[n].to_quaternion()))
                if d > dmax:
                    dmax, where = d, (n, f)
                amax = max(amax, a)
        if dmax <= tol_mm and amax <= tol_deg:
            out[name] = "unchanged"
            continue
        ats = sorted({float(c["at_frame"]) for s in SIDES for c in rec["feet"][s]["contacts"] if "at_frame" in c})
        PA = _pose_frames(arm, act, ats, [n for s in SIDES for n in _leg_names(rig, s)])
        moved = 0.0
        for s in SIDES:
            leg = rig.legs[s]
            for c in rec["feet"][s]["contacts"]:
                if "at_frame" not in c:
                    continue
                M = PA[float(c["at_frame"])]
                A, Rf, Rt = M[leg.foot].translation.copy(), M[leg.foot].to_quaternion(), M[leg.toe].to_quaternion()
                heel, ball, tip, J = contact_points(rig, s, A, Rf, Rt)
                zs = c.get("surface_height_m", 0.0) or 0.0
                old = c.get("ball_m")
                c["ball_m"] = [round(ball.x * k, 4), round(ball.y * k, 4), round(zs, 4)]
                if "heel_m" in c:
                    c["heel_m"] = [round(heel.x * k, 4), round(heel.y * k, 4), round(zs, 4)]
                c["toe_tip_m"] = [round(tip.x * k, 4), round(tip.y * k, 4), round((tip.z - rig.floor) * k, 4)]
                if c.get("kind") == "pivot":
                    c["pivot_m"] = [c["ball_m"][0], c["ball_m"][1], round(zs, 4)]
                c["ball_joint_m"] = [round(J.x * k, 4), round(J.y * k, 4), round((J.z - rig.floor) * k, 4)]
                c["ball_gltf"] = [c["ball_m"][0], c["ball_m"][2], round(-c["ball_m"][1], 4)]
                c["yaw_deg"] = round(_boot_yaw_deg(rig, s, Rf), 2)
                if old:
                    moved = max(moved, 1000.0 * math.dist(old[:2], c["ball_m"][:2]))
        e0, e1 = rec["export_frames"]
        PF = _pose_frames(arm, act, sorted({float(f) for f in range(e0, e1 + 1)} | set(ats)),
                          [n for s in SIDES for n in _leg_names(rig, s)[2:]])
        _fit_heel_off(rig, rec, PF, k)
        _fit_toe_points(rig, rec, PF, k,
                        sample=lambda fr, act=act: _pose_frames(arm, act, fr, [n for s in SIDES
                                                                               for n in _leg_names(rig, s)[2:]]))
        for s in SIDES:  # the boots' headings at the first and last exported frame, from the final action
            for key, f in (("yaw_start_deg", e0), ("yaw_end_deg", e1)):
                rec["feet"][s][key] = round(_boot_yaw_deg(rig, s, PF[float(f)][rig.legs[s].foot].to_quaternion()),
                                            2)
        rec["record_refreshed"] =(f"a step after feet changed the legs (up to {dmax:.1f} mm, {amax:.1f} deg: "
                                   f"{where[0]} f{where[1]:g}); contact points measured again on the final action")
        out[name] = f"changed after feet: up to {dmax:.1f} mm / {amax:.1f} deg; points re-measured (balls moved " \
                    f"up to {moved:.1f} mm)"
        if log:
            log(f"FEET refresh_records {name}: {out[name]}")
    return out


def _rig_for(arm, meshes=None, log=print):
    key = arm.data.as_pointer()
    rig = _CACHE.get(key)
    if rig is None:
        rig = analyze(arm, meshes, log=log)
        _CACHE[key] = rig
    return rig


def fix_action(arm, action, final_height, kind=None, rig=None, log=print):
    """Rewrite the leg keys of one action (see the module header). Returns the action's motion data.

    kind: cycle, standing, seated, turn, jump, fall, climb or other; detected from the name and motion when None
    (a standing clip whose hips stay low is seated: SEATED_HIP_FRAC; it is fixed as standing).
    kind="keep" leaves the action exactly as it is and returns a record without contacts.
    The rig analysis (constant offsets) must come from the untouched clips: fix_all() runs it once first;
    a lone fix_action() call analyses (and caches) the armature on first use. An action made after that
    analysis (a chalk gesture built from the fixed idle) is measured on its own first, so offsets already
    removed are not removed twice.
    """
    if kind is not None and kind not in KINDS:
        raise ValueError(f"fix_action: {action.name}: unknown kind {kind!r} (one of {', '.join(KINDS)})")
    rig = rig or _rig_for(arm, log=log)
    LAST.clear()
    LAST["action"] = action.name
    if kind == "keep":
        times = key_times(action)
        last = _SOURCE_LAST.get(action.name, times[-1])
        fps = bpy.context.scene.render.fps / (bpy.context.scene.render.fps_base or 1.0)
        motion = {"kind": "keep", "gait": None, "frame_start": times[0], "frame_end": times[-1],
                  "source_last_key": last, "fps": fps, "duration_s": round((times[-1] - times[0]) / fps, 4),
                  "loops": None, "legs_loop": None, "travel_speed_mps": 0.0, "travel_direction": None, "feet": {},
                  "export_frames": [int(math.floor(times[0] + 1e-6)), int(math.floor(times[-1] + 1e-6))],
                  "note": "left exactly as the source by the caller's choice (kind 'keep'): no foot fix, no "
                          "contact data"}
        motion.update(_body_yaws(arm, rig, action, motion))  # 1.7 (integ-r6-1)
        LAST.update(kind="keep", motion=motion)
        if log:
            log(f"FEET {action.name}: kept as it is (kind 'keep')")
        return motion
    if action.name not in getattr(rig, "per_clip_raw", {}) and action.name not in getattr(rig, "late_clips", ()):
        _measure_late_clip(rig, arm, action, log)
    k_final = final_height / rig.height
    rig.k_final = k_final
    clip = _Clip(rig, arm, action, log)
    detected = kind is None
    kind = kind or detect_kind(action.name, clip)
    seated = kind == "seated"
    if kind == "standing" and detected:
        hz = sorted(M.translation.z - rig.floor for M in clip.hip_m)
        rest_z = rig.rest_hip.translation.z - rig.floor
        p90 = hz[min(len(hz) - 1, int(math.floor(0.9 * len(hz))))]
        if rest_z > 1e-9 and p90 < PARAMS["SEATED_HIP_FRAC"] * rest_z:
            seated = True
            if log:
                log(f"FEET {action.name}: seated (its hips stay at or below {100 * p90 / rest_z:.0f}% of their rest "
                    f"height on 90% of its keys, under SEATED_HIP_FRAC {PARAMS['SEATED_HIP_FRAC']:g}): kind "
                    f"'seated', its feet fixed as standing")
    if seated:
        kind = "standing"
    cycle_info = None
    gait = None
    if kind == "cycle":
        gait = gait_of(action.name)
        timelines, cycle_info = _plan_cycle(rig, clip, k_final, gait, log)
        info = cycle_info
    else:
        timelines, info = _plan_plants(rig, clip, k_final, kind, log)
    warn = None
    if kind == "standing" and detected:  # a kind passed in is the caller's choice
        iw = _inplace_walk(clip, k_final)
        if iw is not None and iw[0] >= PARAMS["INPLACE_MEDIAN_FINAL"] and iw[1] >= PARAMS["INPLACE_SHARE"]:
            warn = (f"fixed as standing, but in the source its feet on the floor move backward at a median "
                    f"{iw[0]:.2f} m/s ({100 * iw[1]:.0f}% of their floor frames faster than "
                    f"{PARAMS["INPLACE_SPEED_FINAL"]:g} m/s): it moves like an in-place walk; kind='cycle' "
                    f"(fix_all kinds={{'{action.name}': 'cycle'}}) plants it as a walk with a travel speed instead")
            if log:
                log(f"FEET WARNING {action.name}: {warn}")
    if kind == "cycle" and not detected and not clip.closed:
        w2 = (f"forced to kind 'cycle', but its legs and hip do not close across the wrap (close_loops left it "
              f"open): the legs are planted as a loop, the clip is not one (loops: false)")
        warn = (warn + "; " + w2) if warn else w2
        if log:
            log(f"FEET WARNING {action.name}: {w2}")
    res = _solve_clip(rig, clip, timelines, k_final, kind, cycle_info, log)
    if kind == "cycle" and PARAMS["GAITS"].get(gait, {}).get("roll_pick"):
        # 1.6 (review-5 gait-r5-2): roll_pick chose each stance's roll by its planned knee, but the solve (the hips
        # raised for the clip, the run's reach shifts) can straighten a source-roll stance's toe-off further than
        # the plan saw (Skywright's run L at GLB 32: 24.6 deg against the source's 33.6, planned 30.3). So the clip
        # is planned and solved with every roll canned too, and a stance keeps the source's roll only where its
        # solved knee stays closer to the source's around its toe-off (_roll_err) than the canned one's does
        picks = [(s, j, pl) for s in SIDES for j, pl in enumerate(timelines[s].plants)
                 if ((pl.events or {}).get("roll_pick") or ("",))[0] == "source"]
        if picks:
            err_s = _roll_err(rig, clip, timelines, res)
            rig.roll_force = clip.name
            try:
                tl_c, ci_c = _plan_cycle(rig, clip, k_final, gait, None)
                err_c = _roll_err(rig, clip, tl_c, _solve_clip(rig, clip, tl_c, k_final, kind, ci_c, None))
            finally:
                rig.roll_force = None
            veto = set()
            for s, j, pl in picks:
                a, c = err_s.get((s, j)), err_c.get((s, j))
                if a is not None and c is not None:
                    pl.events["roll_pick_solved"] = (round(a, 1), round(c, 1))
                    if c < a:
                        veto.add((clip.name, s, round(pl.t_a, 3)))
                    if log:
                        log(f"FEET {clip.name}: {s} stance {j}: solved, the knee around its toe-off within {a:.1f} deg "
                            f"of the source's on the source roll, {c:.1f} on the canned one: the "
                            f"{'canned' if c < a else 'source'} roll")
            if veto:
                rig.roll_veto = set(getattr(rig, "roll_veto", ())) | veto
                timelines, cycle_info = _plan_cycle(rig, clip, k_final, gait, log)
                info = cycle_info
                res = _solve_clip(rig, clip, timelines, k_final, kind, cycle_info, log)
    if kind == "cycle" and PARAMS.get("TOE_GUARD_SKIN") and getattr(rig, "skin", None):
        veto = _toe_guard_veto(rig, clip, timelines, res, k_final, log)
        if veto:
            # planned and solved again, the toe-off knee guard leaving those stances as planned
            rig.toe_guard_veto = set(getattr(rig, "toe_guard_veto", ())) | veto
            timelines, cycle_info = _plan_cycle(rig, clip, k_final, gait, log)
            info = cycle_info
            res = _solve_clip(rig, clip, timelines, k_final, kind, cycle_info, log)
    ext = _solve_extra(rig, arm, action, clip, timelines, res, cycle_info, kind)
    wrote = _bake(rig, arm, action, clip, res, ext, log)
    motion = _motion_record(rig, clip, kind, gait, info, res, k_final, ext)
    motion["source_last_key"] = _SOURCE_LAST.get(action.name, clip.t1)
    # 1.7 (review-6 integ-r6-1): the body's heading where the clip starts and ends (the skeleton root's turn from
    # rest), so an engine blending from one clip into the next turns the new one by body_yaw_end_deg (of the clip
    # it leaves, or that clip's heading at the frame it leaves on) minus the new one's body_yaw_start_deg
    motion.update(_body_yaws(arm, rig, action, motion))
    if seated:
        motion["kind"] = "seated"
        seat = _seat_height(rig, arm, action, clip.times, k_final)
        if seat is not None:
            motion["seat_height_m"] = round(seat["height"], 4)
            motion["seat_height_range_m"] = [round(seat["low"], 4), round(seat["high"], 4)]
        motion["seat_note"] = ("the character sits: put a seat under it whose top is at seat_height_m (the lowest "
                               "point of its hips and upper thighs, median over the clip); feet on the floor are "
                               "planted as in a standing clip, a raised foot is free")
        if log and seat is not None:
            log(f"FEET {action.name}: seat height {1000 * seat['height']:.0f} mm (range {1000 * seat['low']:.0f}-"
                f"{1000 * seat['high']:.0f})")
    _stash_baked(arm, action, rig, motion)
    if motion.get("feet") and action.name in _BAKED:
        P = dict(_BAKED[action.name])
        ats = sorted({float(c["at_frame"]) for s in SIDES for c in motion["feet"][s]["contacts"]
                      if "at_frame" in c} - set(P))
        if ats:
            P.update(_pose_frames(arm, action, ats, [n for s in SIDES for n in _leg_names(rig, s)[2:]]))
        _fit_heel_off(rig, motion, P, k_final)
        _fit_toe_points(rig, motion, P, k_final,
                        sample=lambda fr: _pose_frames(arm, action, fr, [n for s in SIDES
                                                                        for n in _leg_names(rig, s)[2:]]))
    if warn:
        motion["warning"] = warn
    LAST.update(rig=rig, clip=clip, kind=kind, gait=gait, timelines=timelines, info=info, res=res, ext=ext,
                motion=motion)
    if log:
        log(f"FEET {action.name}: kind {kind}{' (' + gait + ')' if gait else ''}, {clip.n} keys "
            f"{clip.t0:g}..{clip.t1:g}, {'closed loop' if clip.closed else 'open'}"
            + (f", period {cycle_info['period']:.1f} played over {cycle_info['loop_frames']:g} frames "
               f"(loop end {cycle_info['loop_end']:g}), speed {motion.get('travel_speed_mps', 0):.3f} m/s"
               if cycle_info else "")
            + f", hip drop max {1000 * max(res.hip_drop):.1f} mm raw"
            + (f", ankle past its caps ({PARAMS['ANKLE_DORSI_MAX']} up, {PARAMS['ANKLE_PLANTAR_MAX']} down) by "
               f"{res.cap_log[0]:.1f} deg before them "
               f"({res.cap_log[-1]:.1f} after)" if getattr(res, "cap_log", None) and res.cap_log[0] > 0 else "")
            + f"; baked {len(wrote)} channel groups at "
            f"{clip.n + len(ext.times)} times ({len(ext.times)} whole frames between keys)")
    return motion


def fix_all(arm, meshes, final_height, kinds=None, reference=None, log=print):
    """Analyse the rig once (from the untouched clips), then fix every action of the armature.
    kinds: optional {action name: kind} ("keep": leave that action as it is). reference: optional names of the
    clips that set the rig's constant offsets (see analyze). Returns the motion data (see the module header)."""
    acts = [a for a in armature_actions(arm) if len(key_times(a)) >= 3]
    names = {a.name for a in acts}
    for name, kd in (kinds or {}).items():
        if name not in names:
            raise ValueError(f"fix_all: kinds names {name!r}, which is no action of {arm.name} "
                             f"({', '.join(sorted(names))})")
        if kd not in KINDS:
            raise ValueError(f"fix_all: {name}: unknown kind {kd!r} (one of {', '.join(KINDS)})")
    rig = analyze(arm, meshes, reference=reference, log=log)
    _CACHE[arm.data.as_pointer()] = rig
    out = {"version": 1, "feet_version": VERSION, "final_height_m": final_height, "raw_height": round(rig.height, 5),
           "scale": round(final_height / rig.height, 6), "fps": bpy.context.scene.render.fps,
           "coordinates": "armature space at final size: +X forward, +Y the character's left, +Z up; "
                          "glTF (Y-up) = (x, z, -y)",
           "rig": {"foot_offset_deg": {s: round(angle_deg(rig.offsets[s][0]), 2) for s in SIDES},
                   "toe_offset_deg": {s: round(angle_deg(rig.offsets[s][1]), 2) for s in SIDES},
                   "height_offset_mm_final": round(1000 * rig.height_offset * final_height / rig.height, 2),
                   "rest_heading_deg": {s: round(_rest_heading_deg(rig, s), 2) for s in SIDES},
                   "skeleton_root": _carriers(arm, rig.legs)[-1], "hip_bone": rig.hip},
           "actions": {}}
    for act in acts:
        kind = (kinds or {}).get(act.name)
        out["actions"][act.name] = fix_action(arm, act, final_height, kind=kind, rig=rig, log=log)
    return out


def _split_by_plant(body, s, runs, nb, periodic):
    """Planted runs of rows split where one plant ends and the next begins with no frame between them (a fall's
    held part, then its slide): each plant is its own contact."""
    def pid(i):
        st = body[i][5][s]
        if st[0] != "plant":
            return None
        pl = st[1]
        return id(pl.plant if isinstance(pl, _Shifted) else pl)
    out = []
    for a, b in runs:
        ln = (b - a) % nb if periodic else b - a
        idx = [(a + j) % nb for j in range(ln + 1)]
        start, cur, prev = idx[0], pid(idx[0]), idx[0]
        for i in idx[1:]:
            p = pid(i)
            if p is not None and cur is not None and p != cur:
                out.append((start, prev))
                start = i
            if p is not None:
                cur = p
            prev = i
        out.append((start, prev))
    return out


def _motion_record(rig, clip, kind, gait, info, res, k_final, ext=None):
    fps = bpy.context.scene.render.fps / (bpy.context.scene.render.fps_base or 1.0)
    cyc = info if kind == "cycle" else None
    t0 = clip.t0
    t_end = _t_end(clip, cyc)
    span = t_end - t0
    periodic, _ = _ring(clip, cyc)
    rows = _frames(clip, res, ext)
    rec = {"kind": kind, "gait": gait, "frame_start": t0, "frame_end": t_end, "source_last_key": clip.t1,
           "fps": fps, "duration_s": round(span / fps, 4), "loops": bool(periodic and clip.closed),
           "legs_loop": bool(periodic), "closed_loop_in_source": bool(clip.closed),
           "export_frames": [int(math.floor(t0 + 1e-6)), int(math.floor(t_end + 1e-6))],
           "note_frames": "frames are the action's own frame numbers (character_kit's glTF export samples "
                          "the whole frames export_frames[0]..export_frames[1]); phase = (frame - frame_start) "
                          "/ (frame_end - frame_start); for a loop, frame_end is the loop end (same pose as "
                          "frame_start) and a contact may wrap (start_frame > end_frame); in a file exported "
                          "with character_kit's --start-at-zero, time_s = (frame - export_frames[0]) / fps"}
    if cyc is not None:
        P = info["period"]
        warp = info["phase_warp"]
        rec["loop_frames"] = info.get("loop_frames", span)
        rec["cycle_period_source_frames"] = round(P, 3)
        rec["phase_warp"] = round(warp, 5)
        v = info["speed_raw_per_frame"]
        rec["travel_speed_mps"] = round(v * warp * fps * k_final, 4)
        rec["travel_direction"] = [1.0, 0.0, 0.0] if abs(info["vel"][1]) < 1e-9 else \
            [round(-info["vel"][0] / max(v, 1e-9), 4), round(-info["vel"][1] / max(v, 1e-9), 4), 0.0]
        rec["travel_mode"] = "constant"
    else:
        rec["travel_speed_mps"] = 0.0
        rec["travel_mode"] = "none"
        trk = info.get("travel") if isinstance(info, dict) else None
        if trk is not None:
            # a climb's run-up: the distance travelled since frame_start, per exported frame (the feet planted on
            # the floor stay still when the character is moved by it)
            rec["travel_mode"] = "curve"
            rec["travel_direction"] = [1.0, 0.0, 0.0]
            curve = []
            for fr in range(rec["export_frames"][0], rec["export_frames"][1] + 1):
                X = trk.at(max(float(fr), t0))
                curve.append([round(X.x * k_final, 4), round(X.y * k_final, 4)])
            rec["travel_curve_m"] = curve
        if isinstance(info, dict) and info.get("ledge_z") is not None:
            rec["surface_height_m"] = round(info["ledge_z"] * k_final, 4)
        if isinstance(info, dict) and info.get("pinned_whole_clip"):
            rec["pinned_whole_clip"] = list(info["pinned_whole_clip"])
    # one loop of rows (the loop end repeats the start)
    body = rows[:-1] if (periodic and abs(rows[-1][0] - t_end) < 1e-6 and len(rows) > 1) else rows
    nb = len(body)
    feet = {}
    for s in SIDES:
        flags = [r[4][s] for r in body]
        contacts = []
        for a, b in _split_by_plant(body, s, _runs(flags, periodic), nb, periodic):
            ta, tb_ = body[a][0], body[b][0]
            if periodic and b == nb - 1 and a == 0 and all(flags):
                tb_ = t_end  # planted through the whole loop: the contact runs to the loop end
            c = {"start_frame": round(ta, 4), "end_frame": round(tb_, 4),
                 "start_phase": round((ta - t0) / span, 5) if span else 0.0,
                 "end_phase": round((tb_ - t0) / span, 5) if span else 0.0}
            ln = (b - a) % nb if periodic else b - a
            mid = (a + ln // 2) % nb
            st = body[mid][5][s]
            pl = st[1] if st[0] == "plant" else None
            ups = []
            if pl is not None and getattr(pl.plant if isinstance(pl, _Shifted) else pl, "heel_raise", False):
                # 1.5 (STAND_HEEL_RAISE): a standing boot that raises its heel with its ball still. Its points are
                # measured where it stands flat (the key nearest the middle; measured with the heel up, heel_m
                # would sit off its floor point), and the frames with the heel up are heel_up_frames (each run of
                # keys whose pitch lifts the heel past 0.25 deg, with the flat key on each side): an engine locks
                # the ball joint there (lock_stretches), the whole foot elsewhere
                pl0_ = pl.plant if isinstance(pl, _Shifted) else pl
                thr_r = math.radians(0.25)
                rows_c = [(a + jj) % nb if periodic else a + jj for jj in range(ln + 1)]
                own = [r_ for r_ in rows_c if body[r_][5][s][0] == "plant"
                       and (body[r_][5][s][1].plant if isinstance(body[r_][5][s][1], _Shifted)
                            else body[r_][5][s][1]) is pl0_]
                upk = {r_: pl0_.pfun(body[r_][5][s][4]) < -thr_r for r_ in own}
                flat_rows = [r_ for r_ in own if not upk[r_]]
                if upk.get(mid) and flat_rows:
                    pos = {r_: jj for jj, r_ in enumerate(rows_c)}
                    mid = min(flat_rows, key=lambda r_: abs(pos[r_] - ln // 2))
                    st = body[mid][5][s]
                    pl = st[1]
                jj = 0
                while jj < len(rows_c):
                    if not upk.get(rows_c[jj]):
                        jj += 1
                        continue
                    j2 = jj
                    while j2 + 1 < len(rows_c) and upk.get(rows_c[j2 + 1]):
                        j2 += 1
                    f_a = body[rows_c[max(0, jj - 1)]][0]
                    f_b = body[rows_c[min(len(rows_c) - 1, j2 + 1)]][0] if j2 + 1 < len(rows_c) else tb_
                    ups.append([round(f_a, 4), round(f_b, 4)])
                    jj = j2 + 1
            if pl is not None:
                pl0 = pl.plant if isinstance(pl, _Shifted) else pl
                # the points of the boot as it is posed at at_frame (its roll, tilt and the skinned-contact nudges
                # included): heel_m and ball_m the floor points under heel and ball (z: the ground), ball_joint_m
                # the toe's hinge and toe_tip_m the point the toe pivots on, both at their own height (z absolute)
                A_, Rf_, Rt_ = pl.pose(st[4])
                hp, bp, tp, jp = contact_points(rig, s, A_, Rf_, Rt_)
                zs = getattr(pl0, "z", 0.0) * k_final
                c["ball_m"] = [round(bp.x * k_final, 4), round(bp.y * k_final, 4), round(zs, 4)]
                c["heel_m"] = [round(hp.x * k_final, 4), round(hp.y * k_final, 4), round(zs, 4)]
                c["ball_gltf"] = [c["ball_m"][0], c["ball_m"][2], round(-c["ball_m"][1], 4)]
                c["ball_joint_m"] = [round(jp.x * k_final, 4), round(jp.y * k_final, 4),
                                     round((jp.z - rig.floor) * k_final, 4)]
                # toe_tip_m: the boot's toe tip at its own height; a pivot's pivot_m: the floor point under the
                # ball it spins on (both refined on the baked clip by _fit_toe_points, after the bake)
                c["toe_tip_m"] = [round(tp.x * k_final, 4), round(tp.y * k_final, 4),
                                  round((tp.z - rig.floor) * k_final, 4)]
                if pl0.kind == "pivot":
                    c["pivot_m"] = [c["ball_m"][0], c["ball_m"][1], round(zs, 4)]
                c["at_frame"] = round(body[mid][0], 4)
                c["yaw_deg"] = round(_rest_heading_deg(rig, s) + math.degrees(pl0.psi), 2)
                c["kind"] = pl0.kind
                if ups:
                    c["heel_up_frames"] = ups
                if zs > 1e-4:
                    c["surface_height_m"] = round(zs, 4)
                if getattr(pl0, "sliding", False):
                    c["sliding"] = True
                if getattr(pl0, "on_ball", False):
                    c["on_ball"] = True  # the heel never touches: no heel_m; ball_joint_m is the locked point
                    c.pop("heel_m", None)
                if cyc is not None:
                    evs = {}
                    base = 0.0 if info["phase"] is not None else t0
                    for key in ("heel_strike", "foot_flat", "heel_off", "toe_pivot", "toe_off", "ankle_cap_from",
                                "ankle_cap_to"):
                        if key in pl0.events:
                            ph = (pl0.events[key] - base) % P
                            evs[key] = round(t0 + ph / warp, 3)
                    c["events_frame"] = evs
                    if "ankle_cap_deg" in pl0.events:
                        c["angles_deg"] = {"ankle_cap": pl0.events["ankle_cap_deg"]}
                else:
                    evs = {k: round(v, 3) for k, v in pl0.events.items()
                           if isinstance(v, (int, float)) and not k.endswith("_deg")
                           and k not in ("land_pitch", "toe_knee_guard_frames", "slide_ease_frames")}
                    evs["start"], evs["end"] = c["start_frame"], c["end_frame"]
                    c["events_frame"] = evs  # frame numbers only
                    if "slide_ease_frames" in pl0.events:  # a length, not a frame: on the contact itself
                        c["slide_ease_frames"] = round(pl0.events["slide_ease_frames"], 2)
                    angs = {k[:-4]: round(v, 2) for k, v in pl0.events.items()
                            if isinstance(v, (int, float)) and k.endswith("_deg")}
                    if "land_pitch" in pl0.events:
                        angs["land_pitch"] = round(pl0.events["land_pitch"], 2)
                    if angs:
                        c["angles_deg"] = angs
            contacts.append(c)
        # per exported whole frame; frames before the first key repeat it. A frame of a sliding contact (a
        # fall's slide: the boot follows the source over the floor) is 0 in planted_per_export_frame and 1 in
        # sliding_per_export_frame: only a frame with planted 1 may be locked
        times = [r[0] for r in rows]
        per, slid = [], []
        for fr in range(rec["export_frames"][0], rec["export_frames"][1] + 1):
            tt = max(fr, t0)
            j = min(max(bisect.bisect_left(times, tt - 1e-6), 0), len(rows) - 1)
            if j > 0 and abs(times[j - 1] - tt) < abs(times[j] - tt):
                j -= 1
            st_j = rows[j][5][s]
            pl_j = st_j[1] if st_j[0] == "plant" else None
            pl_j = pl_j.plant if isinstance(pl_j, _Shifted) else pl_j
            sl = bool(rows[j][4][s] and pl_j is not None and getattr(pl_j, "sliding", False))
            per.append(1 if rows[j][4][s] and not sl else 0)
            slid.append(1 if sl else 0)
        feet[s] = {"contacts": contacts, "planted_per_export_frame": per}
        if any(slid):
            feet[s]["sliding_per_export_frame"] = slid
        # the boot's world heading at the clip's first and last frame (engines blending into or out of it): read
        # from the boot's side axis (level whenever the boot only points its toes up or down, as in a swing),
        # or from its long axis when the boot is rolled further than it is pitched
        leg = rig.legs[s]
        for key, row in (("yaw_start_deg", rows[0]), ("yaw_end_deg", rows[-1])):
            feet[s][key] = round(_boot_yaw_deg(rig, s, row[2][s][2]), 2)
    rec["feet"] = feet
    if cyc is not None:
        rec["stance_fraction"] = {}
        for s in SIDES:
            per = feet[s]["planted_per_export_frame"]
            one = per[:-1] if len(per) > 1 else per
            rec["stance_fraction"][s] = round(sum(one) / max(1, len(one)), 3)
    rec["hip_drop_max_m"] = round(max(0.0, max(res.hip_drop)) * k_final, 4)
    rec["hip_rise_m"] = round(getattr(res, "hip_rise", 0.0) * k_final, 4)
    if isinstance(info, dict) and info.get("ledge_z") is not None and getattr(rig, "skin", None):
        edge = _ledge_edge(rig, rows, info, k_final)
        if edge is not None:
            rec["ledge_edge"] = edge
    rec["baked_times"] = len(rows)
    _order_record_events(rec)
    return rec


_EVENT_ORDER = ("heel_strike", "foot_flat", "heel_off", "toe_pivot", "toe_off")


def _event_span(rec):
    """Frames a contact that wraps a loop's end (end_frame < start_frame) runs past it: the export range's length."""
    e0, e1 = rec.get("export_frames") or (0, 0)
    return float(e1 - e0)


def _order_record_events(rec):
    """1.7 (review-6 integ-r6-5, decision 6): every contact's events_frame inside its own [start_frame, end_frame]
    (a contact that wraps a loop's end runs on past it; its events after the seam keep the clip's own frame numbers)
    and in order, heel_strike <= foot_flat <= heel_off <= toe_pivot <= toe_off, takeoff last: an event past its
    contact's end is clamped to the end (a walk forced to the turn's planner, --feet-kinds walk=turn, wrote a toe_off
    past the end of the stance the loop wraps). Returns the number of values moved."""
    span = _event_span(rec)
    e_last = float((rec.get("export_frames") or (0, 0))[1])
    moved = 0
    for s in SIDES:
        for c in (rec.get("feet") or {}).get(s, {}).get("contacts", []):
            ev = c.get("events_frame")
            if not ev:
                continue
            a, b = float(c["start_frame"]), float(c["end_frame"])
            wrap = b < a and span > 0
            hi = b + span if wrap else b

            def un(v):
                return v + span if (wrap and v < a - 1e-6) else v

            def back(u):  # past the loop's last frame: the same frame of the clip (the walk's L heel_off 2.92)
                return u - span if (wrap and u > e_last + 1e-6) else u
            last = a
            for key in _EVENT_ORDER + ("takeoff",):
                if key not in ev or not isinstance(ev[key], (int, float)):
                    continue
                u = min(max(un(float(ev[key])), last), hi)
                if key == "takeoff":
                    u = max(u, max([un(float(ev[k])) for k in _EVENT_ORDER if isinstance(ev.get(k), (int, float))]
                                   or [a]))
                    u = min(u, hi)
                last = u
                v = round(back(u), 3)
                if abs(v - float(ev[key])) > 1e-6:
                    ev[key] = v
                    moved += 1
    return moved


def event_order_fails(rec, name=""):
    """1.7: the events of each contact outside its [start_frame, end_frame], outside the clip's own frames
    (export_frames), or out of order (see _order_record_events), as check_records lists them."""
    span = _event_span(rec)
    e_first, e_last = (float(x) for x in (rec.get("export_frames") or (0, 0)))
    out = []
    for s in SIDES:
        for ci, c in enumerate((rec.get("feet") or {}).get(s, {}).get("contacts", [])):
            ev = c.get("events_frame") or {}
            a, b = float(c["start_frame"]), float(c["end_frame"])
            wrap = b < a and span > 0
            hi = b + span if wrap else b

            def un(v):
                return v + span if (wrap and v < a - 1e-6) else v
            tag = f"{name} {s}{ci} f{c['start_frame']:g}-{c['end_frame']:g}"
            vals = []
            for key in _EVENT_ORDER + ("takeoff",):
                v = ev.get(key)
                if not isinstance(v, (int, float)):
                    continue
                u = un(float(v))
                if u < a - 1e-3 or u > hi + 1e-3:
                    out.append(f"{tag}: {key} {v:g} lies outside its contact")
                if span > 0 and (float(v) < e_first - 1e-3 or float(v) > e_last + 1e-3):
                    out.append(f"{tag}: {key} {v:g} lies outside the clip's frames {e_first:g}-{e_last:g}")
                if vals and u < vals[-1][1] - 1e-3:
                    out.append(f"{tag}: {key} {v:g} comes before {vals[-1][0]} {ev[vals[-1][0]]:g}")
                vals.append((key, u))
    return out


def _ledge_edge(rig, rows, info, k_final):
    """A climb's wall face, read from its own boots, in character axes (x forward; world = the clip's own frame
    plus travel_curve_m, as engines move it). Every boot point more than LEDGE_EDGE_BELOW_FINAL under the ledge
    top, while that boot is not standing on the ledge, must lie in front of the face: the face can be no nearer
    than x_min_m. Every sole point of a boot standing on the ledge must lie on the ledge: the face can be no
    farther than x_max_m. The clip implies one face only when x_min_m <= x_max_m (consistent); otherwise a boot
    crosses where any face would be, and the record says so instead of naming one. Returns the dict or None."""
    z_top = info["ledge_z"]
    below = (PARAMS.get("LEDGE_EDGE_BELOW_FINAL") or 0.02) / k_final
    trk = info.get("travel")
    band = 0.004 / k_final
    x_min, x_max = None, None
    for r in rows:
        t, M, out, dh, planted, states = r
        X = trk.at(max(float(t), rows[0][0])) if trk is not None else Vector((0.0, 0.0, 0.0))
        for s in SIDES:
            if s not in rig.skin:
                continue
            leg = rig.legs[s]
            Rth, Rc, Rf, Rt = out[s]
            S = M[leg.thigh].translation + dh
            V = skin_verts(rig, s, S, Rth, Rc, Rf, Rt, M, dh)
            z = V[:, 2] - rig.floor
            st = states[s]
            pl = st[1] if st[0] == "plant" else None
            pl = pl.plant if isinstance(pl, _Shifted) else pl
            if planted[s] and pl is not None and getattr(pl, "z", 0.0) > 1e-6:
                xs = float(V[z <= float(z.min()) + band, 0].min()) + X.x
                if x_max is None or xs < x_max[0]:
                    x_max = (xs, t, s)
            else:
                m = z < z_top - below
                if m.any():
                    xs = float(V[m, 0].max()) + X.x
                    if x_min is None or xs > x_min[0]:
                        x_min = (xs, t, s)
    if x_min is None or x_max is None:
        return None
    return {"x_min_m": round(x_min[0] * k_final, 4), "x_max_m": round(x_max[0] * k_final, 4),
            "consistent": bool(x_min[0] <= x_max[0]),
            "x_min_at": {"frame": round(x_min[1], 3), "foot": x_min[2]},
            "x_max_at": {"frame": round(x_max[1], 3), "foot": x_max[2]},
            "note": "the ledge's wall face, x forward in character axes (world = the clip + travel_curve_m): "
                    "boot points below the ledge top need the face at x >= x_min_m, the soles standing on the "
                    "ledge need it at x <= x_max_m; consistent false: no single face fits this clip (a boot "
                    "crosses where any face would be), so an engine has to choose which to favour"}


def write_motion(path, data):
    """Write fix_all()'s motion data as JSON for engines (foot locking, travel speed, contacts)."""
    def clean(o):
        if isinstance(o, dict):
            return {k: clean(v) for k, v in o.items()}
        if isinstance(o, (list, tuple)):
            return [clean(v) for v in o]
        if isinstance(o, float):
            return round(o, 5)
        return o
    with open(path, "w") as f:
        json.dump(clean(data), f, indent=1)
    return path
