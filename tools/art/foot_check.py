# The studio's foot check: measures and shows a character's feet in every clip, so every foot fix is judged
# the same way.
#
# It loads one rigged GLB (Tripo rig v3.0 or v1.0), sizes it to its final height the way character_kit.py
# does (a scale on the armature object), samples every frame of every action at the rate the file was keyed
# at, and reports per foot: contact phases and how they were decided; the planted sole's pitch and roll,
# measured from the deformed sole vertices; heel, ball and toe heights above the floor and the deepest point
# below it; the ToeBase bend; skating (each stance's drift and the fitted travel speed); how far the boot body
# strays from rigid motion with the Foot bone and where the toe cap bends; swing toe clearance; knee checks;
# and the loop seam. --spec checks the numbers against the NATURAL FOOT SPEC (the SPEC table below) and lists
# every failure; --renders draws close-ups of each foot on a gridded floor at z=0.
#
# RUN (Blender 5.2, always --factory-startup):
#   B=/Applications/Blender.app/Contents/MacOS/Blender
#   numbers:   $B -b --factory-startup --python tools/art/foot_check.py -- MODEL.glb --height 1.25 --out OUT
#   spec:      $B -b --factory-startup --python tools/art/foot_check.py -- MODEL.glb --height 1.25 --out OUT --spec
#   renders:   $B -b --factory-startup --python tools/art/foot_check.py -- MODEL.glb --height 1.25 --out OUT \
#                  --spec --renders [--moments 6] [--views side,front,back] [--no-worst] [--no-strips]
#   part map:  add --parts art/3d/source/tripo/<character>/segment/   (a folder or one file; see PART MAPS)
#   motion:    add --motion MODEL.motion.json (feet.py's record, written next to a built GLB; see MOTION JSON)
#   options:   --actions walk,run (default: all)   --class name=walk,name=standing   --cyclic name,name
#              --hard-parts legs|all (with a part map: the hard parts below the knees, or all of them: default)
#              --not-cyclic name   --tag NAME (file-name prefix)   --fps N (default: the file's key rate)
#              --sub N (also sample N-1 points between keys, as an engine interpolates: half frames with 2)
#              --engine eevee|workbench   --strict (exit code 1 when an S1 failure is found)
#   Without --height the armature keeps whatever object scale the file has (an already built GLB).
# OUT gets foot_check.json (everything, per-frame series included), summary.md (also printed), spec.md with
# --spec, and with --renders renders/*.png, sheets/*.jpg (contact sheets, motion strips) and INDEX.md.
#
# FROM ANOTHER BLENDER SCRIPT (character_kit.py, on the raw-size rig; nothing in the scene is left changed):
#   import foot_check
#   rep = foot_check.measure(arm, height=1.25, actions=["walk", "run"], parts=None)
#   fails = foot_check.spec_check(rep)          # list of dicts: action, foot, rule, frames, value, limit, ...
#   print(foot_check.summary_md(rep)); print(foot_check.spec_md(fails))
#
# CONVENTIONS. Characters face +X, +Y is their left, +Z is up, the floor is z=0. Every distance is at final
# size, in mm. Angles in degrees: pitch + = toe up; roll + = the outer edge up; toe bend + = toes up relative
# to the foot (as at push-off); ankle + = dorsiflexion (toes towards the shin) relative to the rest pose;
# knee flexion + = bent, below 0 = past straight. Frames are the file's own frame numbers at the reported fps.
#
# HOW IT DECIDES
# * The boot ("foot part", per side): vertices on this side of the midline between the Foot joints and below
#   85% of the ankle height. The ankle height is the Foot joint's height when the rig puts it between 4% and
#   12% of the height (both rig v3.0 fits do: 7.2%, 7.6%), else 7.4% of the height (Rafi's rig v1.0 puts its
#   Foot joint 2-4 cm off the floor). The boot's heading is the long axis of its sole; u runs along it from the
#   heel (u0) to the toe (u1), L = u1 - u0.
# * The ball crease: the ToeBase joint when it falls between 55% and 80% of the boot length (v3.0: 61-65%),
#   else 63% (rig v1.0 puts it at 51-53%). Boot body = u < crease - 5% L; toe cap = u > crease + 5% L (the 10%
#   between is the allowed crease band). Sole = boot vertices within 4 mm of the boot's lowest rest point. Heel
#   = rear 25% of the boot, ball = the 15% of L just behind the crease, toe = the toe cap, tip = front 8%.
#   A part map (--parts) replaces the geometric guess of which vertices are boot, sole and toe cap.
# * Pitch and roll: the best rigid rotation (Kabsch) of the boot-body sole vertices from rest to the deformed
#   pose, applied to the rest heading and side axes (the rest sole is flat on the floor). The toe cap's pitch
#   comes the same way from the toe-cap sole; its difference from the body's is the mesh toe bend. The bone
#   toe bend is the ToeBase's rotation relative to the Foot, read in the foot's rest frame.
# * Contact: a foot is planted when its lowest boot point is within 10 mm of the floor (of its own lowest
#   level instead, flagged "floating", if it never comes within 15 mm of the floor in the clip), within 3 mm of
#   it or not descending (more than 0.5 mm into the next frame: a boot coming down to land is not planted yet),
#   and its contact patch (the boot vertices within 4 mm of its lowest point) moves less than 0.35 m/s (or 35%
#   of the travel speed, if more) away from the steady motion; 1-frame gaps are filled and 1-frame contacts
#   dropped. A climb's feet are planted on the floor and on raised surfaces (the motion JSON's surface heights;
#   without one, where a boot stands still within 3 mm for 3 frames or more above 10% of the height with its
#   sole near level), not on the wall; its flat-sole rules are left out (a boot may stand on a rung's edge), but
#   skating and scrapes count. "Seated" (names with sit, seated, chair or bench, or --class NAME=seated) gets no
#   contacts: it keeps the floor-penetration, scrape, rigidity, toe and knee-straight/side checks but drops the
#   standing rules (flat, skating, floating) and knee-vs-boot (crossed legs).
# * MOTION JSON (--motion, feet.py's record next to a built GLB): per action, "legs_loop" (else "loops") decides
#   loop or one-shot and "kind"/"gait" the class, unless --cyclic/--not-cyclic/--class name the action; planted
#   feet are judged against its travel ("constant": travel_speed_mps along travel_direction; "curve": the
#   per-frame travel_curve_m) instead of a fitted speed, and the fitted speed is checked against it
#   (travel_speed); its surface heights are a climb's raised surfaces. Frames match by position in the clip.
# * Skating: per stance, in every class with contacts (climb included), the contact patch's frame-to-frame
#   motion is summed after removing the steady motion: none for standing clips, backward at the travel speed for
#   in-place cycles (walk, run, push: the motion JSON's, else the fitted one, the median backward speed of all
#   planted frames of both feet), the travel curve for a climb with a motion JSON. Drift = the largest
#   distance from the start;
#   also reported over the stance's middle half (strike and lift left out) with the stance's own mean speed,
#   and for in-place cycles against that own speed (drift_own_mm: low when the foot only moves at another speed
#   than the cycle's, high when it slides back and forth).
# * Loop wrap: in a cyclic clip whose loop closes (the last frame repeats the first, or is one step before it),
#   a stance or swing that runs across the wrap is one phase (frames shown as 61-71+2-10), so its windows,
#   strike, push-off and drift are judged on the whole phase; with any other seam, phases stop at the clip's
#   edges (a partial stance gets no strike or push-off check). Jumps are never joined across the wrap.
#   Scrapes: frames where the boot's lowest point is at or below +2 mm but that aren't planted (moving faster
#   than the planted limit); their travel to the next frame is summed per run and checked like drift.
#   Hovers (standing clips): 4 or more unplanted frames with the lowest boot point between +5 and +30 mm, at a
#   steady height (range 10 mm or less) and travelling 20 mm or less: a foot hanging just above the floor
#   instead of standing on it (checked against the +5 mm touch limit), as opposed to a step or a tap.
# * Windows: a walk or push stance must be flat over 25-50% of the stance, a run over 30-50%; standing,
#   turn and fall contacts over the whole contact less 2 frames at each end that isn't the clip's edge (a fall
#   only where the foot stands upright: shin within 45 degrees of vertical and boot within 45 of level; a turn
#   not where it pivots on the ball). Jump (one hop or several): the crouch before the first flight (its first
#   70%), the settle after the last (its last 40%), and a rebound between flights only in its middle fifth
#   when it lasts 5 frames or more; each takeoff and landing is checked (heels up and ToeBase bent at the last
#   planted frame, ball first at the first). Swing clearance and the ankle are read over the middle 60% of the
#   airborne part of each complete swing (from the first frame the boot is above +2 mm to the last; the
#   scrapes before and after it are reported as scrapes; an unplanted run that never leaves the floor is a
#   scrape only).
# * Knees: hip, knee and ankle are the Thigh, Calf and Foot joints; the hinge is the Thigh's own local axis
#   nearest the side axis, so the knee's facing is the rig's: the floor heading of the plane the knee bends in
#   (perpendicular to the hinge; unlike the kneecap's own direction it stays put when the thigh rises past
#   level). Knee vs foot compares that facing with the boot's heading in the floor plane, while the knee is
#   bent 10 degrees or more, the boot lies within 45 degrees of level and the bend plane leans less than 45
#   degrees from upright (a leg lying on its side, as in a fall, has no floor heading). Cross-check: the
#   joints' own bend direction (the knee's offset from the hip-ankle line), compared where the knee bends 30
#   degrees or more; the two differ by the knee's sideways bend. --spec gives that reading in each knee_foot
#   failure's note. Popping straight: within 10 degrees of straight, the second difference of the knee's bend
#   (deg/s2; + = a straightening knee slowing down or turning back) must stay at or below the limit (a tool
#   number), so a knee that slams straight in one frame fails while one that eases straight passes.
# * Strike and lift: the strike checks (pitch, heel first, the run's landing position) apply to a stance the
#   foot lands into from off the floor (above +2 mm, with only unplanted frames between), the push-off
#   checks to one it lifts off from; a stance that goes on from a floor contact at the clip's edge or through a
#   slide gets neither. Run landing position: the contact patch's centre at the first planted frame, ahead of
#   the Hip joint along +X, in % of the height.
# * Boot rigidity (a self-check): each boot-body vertex is compared with where the Foot bone alone would carry
#   it; the toe cap with the ToeBase bone. Part weights put the body on the Foot bone alone, so with them this
#   reads about 0 by construction: it proves the weights, not the boot's shape. Where the toe cap bends: from
#   the skin weights (vertices blended between Foot and ToeBase), and at the clip's strongest toe bend from the
#   motion (vertices more than 1 mm from both).
# * Boot folds: per frame and per boot (all its parts, the shaft included, welded at seams), the triangles
#   turned over against their dominant bone (the face's normal against its rest normal carried by that bone)
#   and the edges squeezed below 0.5x or stretched above 2x their rest length, per part (shaft, toe cap, sole,
#   body). More than 5 in a frame fails in walk, run, push, jump and turn (boot_fold); other clips report them.
# * Cloth drift: cloth within 6 mm of a hard part (each connected piece, at any height) or of a boot is tied to
#   its nearest point there. Hard parts: the cloth's offset from that point, in the piece's own frame (its best
#   rigid turn that frame: the turn of the bone it rides, when it rides one), against the rest offset. Boots: the cloth against where the boot's own skinning at
#   that point carries it (a shaft blends Calf and Foot, so no one bone frame fits). p95 and max per piece;
#   over 5 mm is flagged (cloth_drift).
# * Hard sink: per hard part, the cloth within 25 mm of it at rest (all of it, whatever the part's "seam" list
#   says) is the surface it must stay out of. Per frame, each of the part's vertices is signed against the
#   nearest of those cloth vertices along that vertex's normal; the share more than 2 mm behind it, beyond the
#   share at rest, is read in the build and in the source clip (the --source files, then the part map's mesh source),
#   and more than 0.10 past the source clip's own worst is flagged (hard_sink): a part sinking into the cloth it
#   hangs on, or a leg coming through it. Clips with no source clip are read, not judged.
# * Loop seam (cyclic clips): a glTF engine loops by wrapping the clip's time, so the jump between the last and
#   the first frame (boot vertices, leg-bone heads and rotations, the hips and root included, in world space)
#   is the seam error, as the spec words it ("first and last frames match"). Also given: the part of that jump
#   beyond 1.5 of the points' own frame steps at the seam (a pop, S1; a jump of about one step is a hitch of
#   time, S2), how far the first frame strays from a cubic through the two frames on each side of the wrap
#   against the same measure at every inner frame, the reading where the last frame is one step before the
#   first ("one step short"), and the whole body's seam (every bone's local rotation; judged when a motion
#   JSON says the clip loops). Wrap steps (walk, run, push loops): each leg bone's and the Hip's turn per frame,
#   and each ankle's speed relative to the Hip, on the frames around the wrap against the same frames one cycle
#   earlier; more than 1.3x (and 2 deg or 10 mm a frame more) fails (wrap_step): a lurch or stall at the seam.
# * Pops are reported in their own units (m/s2 for the foot path, deg/s2 for the foot pitch) with their
#   ratio to the clip's median. --sub N samples between keys too: the boot's lowest point there and the contact
#   patch's slide off the straight line between keys (half_frame_penetration, half_frame_drift).
#
# PART MAPS. --parts takes the studio's part map (parts.json, format "aetherwild-part-map/1", written by
# tools/art/segment.py in art/3d/source/tripo/<character>/segment/), a folder holding one (parts.json is read
# first), "embedded" (the "_part" point attribute and "part_names" property segment.py puts on a built mesh),
# another JSON shape, or a Tripo segmented model (.glb/.gltf/.obj, parts matched by nearest surface after
# fitting bounds). The studio map is used as is on the mesh it was made for (vertex count and its position
# checks); on another mesh (a built GLB) it is carried over by nearest vertex from the mesh it names. Roles:
# kind "hard" -> hard; kind "boot" -> toe_cap (name has "toe"), sole, shaft (shaft/collar: bends with the shin,
# left out of the boot) or boot; other kinds by name. Other JSON shapes: {"parts": {name: [vertex indices]}} ;
# {"parts": [{"name", "vertices"|"indices", "role"?, "side"?}]} ; {"labels": [per vertex], "names": [...]} ;
# {name: [indices]}; optional "vertex_count", "roles" {name: role}, "positions" (to carry a map over by
# position). The side comes from the map, the name (L_, left...) or the midline. With a part map, the boot is
# its boot, sole and toe-cap parts (below 85% of the ankle height), the sole its sole part, the crease the toe
# cap's rear edge (or the rig's ToeBase joint where that lies at the edge or up to one crease band, 10% of the
# boot length, behind it: the toe bends about that joint), and the toe cap its toe-cap part plus the sole part
# ahead of the crease band (both move with ToeBase). Hard parts below the knees (all of them with --hard-parts
# all) get a rigidity check per connected piece, on the piece's main bone. A part of kind "keep" (weights kept)
# is never hard, whatever its name.
#
# SPEC LIMITS. SPEC below holds every limit. "spec" marks the NATURAL FOOT SPEC's own numbers; "tool" marks a
# default this tool picked where the spec gives no number (its words are quoted in SPEC_NOTES). Severity is a
# suggestion on the studio's scale: S1 past the rule's S1 margin, else S2 for a spec number, S3 for a tool one.
import argparse
import json
import math
import os
import re
import struct
import subprocess
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

TOOL_VERSION = "1.8"  # 1.1 (2026-10-31): with a part map, the crease can be the ToeBase joint. 1.2 (2026-11-01):
# --motion (loops, classes, travel speed and curve, raised surfaces), climb contacts and skating, planted needs
# the boot on its floor or not descending, seams in world space, pops in their units, --sub between keys, boot
# folds, cloth drift under hard parts and beside boots, wrap steps, the whole body's seam, hard parts at any
# height by default, boot rigidity labelled a self-check. 1.3 (2026-11-01): the shaft's squeeze read at every
# ankle angle (past 45 deg as its own reading), folds counted in fall and climb, the ankle's roll and the toes' yaw
# and roll (full rotations), the toe band's shortest edge, cloth stretch around each hard part against the source
# clip (the part map's mesh source), and the cloth a hard part only rests on (its "seam" list) left out of its drift;
# the motion JSON's sliding contacts judged by their own rules (no slide while the hips still stand; pops at a
# slide's start and end), and a stance cut where one starts or ends. 1.4 (2026-11-01): hard parts sinking into
# the cloth around them, or a leg coming through them (hard_sink), read against all the cloth near each part and
# judged against the source clip; the source clips are now found when Blender renames them on import (1.3 never
# found them, so cloth_stretch was never judged), and --source names more source clip files. 1.4.1 (2026-11-01):
# hard_sink takes the cloth vertices on one spot (a UV seam's split copies) as one point, so which copy is nearest no
# longer flips the reading (two builds with the same mesh and the same weights there read 0.03 and 0.63 at rest).
# 1.5 (2026-11-02): fast_near_floor, a boot off its contact within 30 mm of the floor moving faster than 1.5 times
# the same boot in the source clip and 0.15 m/s more (review-3 ground-20: a fall's boots closed a gap at twice the
# source's speed just above the floor and nothing flagged it); the source clips are sampled for their boot centres
# whenever a source file is known (before, only for the part map's stretch and sink sets), and read at the source's
# own frame for each build frame (1.4.1 read a source keyed from 1 one frame behind a build keyed from 0, so its
# cloth_stretch and hard_sink limits came from the frame before); each sliding contact's
# speed against the source's boot is read (speed_x_source_max); slide_upright judges falls only (a turn's sliding
# contacts follow the source's own skid: read, not judged), and a sliding contact's frames are not a swing (a turn's
# skid read as a swing with no toe clearance); the class "seated" comes from the motion JSON's kind; a hard
# part's cloth drift is read in the piece's own best rigid frame (the same as its bone's for a piece on one bone;
# a piece on a blend of bones, such as a buckle that follows the hips and thighs, has no one bone frame).
# 1.6 (2026-11-02, fix round 4): weight_slide, a sliding contact's travel and speed while its boot bears the weight
# (S2 past 100 mm or 0.5 m/s: ruling R1); moves are read in the world, so a turn whose glide is root motion
# (travel_curve_m) reads its boots as they move over the floor; the source clip's boot centres are read with the
# source's constant foot rotation removed (as feet.py reads the source), so a build that copies the corrected
# source no longer reads 1.5x its speed at a takeoff; a pivot frame splits a stance's flat-spin reading; a jump's
# rebound is read on its middle fifth without its last frame; the push lands flat or heel first
# (push_strike_pitch_deg, ruling R3); a standing boot's heel raise with its ball on the floor is allowed (ruling R6),
# its first and last frames too (the heel 1.5 mm or more above the ball and the toes bent by the sole's own tilt)
# 1.7 (2026-11-05, fix round 5): knee_whip, the knee's move against the Hip joint per frame against the source
# clip's same knee where that moves more than 10 mm a frame (the lead's kneewhip reading, S2 above 1.5x: review-5
# gait-r5-1); landing_speed, each contact's lowest point coming down into its first frame against the source boot's
# (review-5 ground-r5-1; judged S3 above 1.5x where it comes down more than 5 mm a frame); swing_heading, a turn's
# swing boot heading turning back against its way, read on the sole's heading and on the line from the ankle to the
# ball joint, the larger counting (review-5 integ-r5-8 read the line: review set 5's L turned back 18.2 deg on it
# while its sole's heading went one way; S3 past 3 deg); one pop row per clip, side,
# frame and kind, naming every plant or lift in it (review-5 ground-r5-10: a plant and a lift two frames apart gave
# two rows for one jolt). The source clip's knees, Hip joint and boot lowest points are sampled with its boots. A
# turn's planted-flat frames also leave out a pivot's heel on its way up or down about the ball (the heel 1.5 mm or
# more above the ball, toe down, the toes on the floor: the standing class's R6 rule), as feet 1.6 ramps it
# (review-5 gait-r5-3).
# 1.8 (2026-11-05, fix round 6, review-6 gait-r6-10): knee_whip divides the build's knee speed by the source's largest
# speed within KNEE_WHIP_WINDOW (2) frames either side, on the frames 1.7 reads (where the source's own knee moves
# more than 10 mm a frame), so a pause in the source or a one-frame shift no longer reads as a whip, and gives the
# single-frame ratio and the peaks' ratio (the build's fastest knee over the source's) beside it; S2 stays above
# 1.5x, now on the windowed ratio. On fix round 6's Skywright 1.7's 16 knee_whip S2 rows become 3: the jump's R
# landing (2.04x either way), the fall's R as it comes to rest (1.99x) and the push's L late swing (1.57x), which
# --source-last now lets the tool judge. --source-last FILE: a source file looked in after the part map's mesh
# source, for clips no Tripo file has (the driver's no-feet build, for the push).
try:
    TOOL_REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
except NameError:
    TOOL_REPO = None
FFMPEG = "/opt/homebrew/bin/ffmpeg"

# ----------------------------------------------------------------------------------------------- limits
# (value, source); ranges are (low, high)
SPEC = {
    "flat_pitch_deg": (3.0, "spec"),          # planted sole pitch within 3 degrees
    "flat_roll_deg": (3.0, "spec"),           # planted sole roll within 3 degrees
    "touch_mm": ((-3.0, 5.0), "spec"),        # heel and ball between 3 mm below and 5 mm above the floor
    "penetration_mm": (-3.0, "spec"),         # nothing of the boot deeper than 3 mm into the floor
    "toe_flat_deg": (3.0, "spec"),            # ToeBase within 3 degrees of the foot unless pushing off
    "drift_mm": (5.0, "spec"),                # stance drift from stillness / steady motion
    "walk_stance_pct": ((50.0, 70.0), "tool"),   # spec: "about 60%"
    "walk_strike_pitch_deg": ((10.0, 20.0), "spec"),
    "walk_pushoff_toe_deg": ((20.0, 40.0), "spec"),
    "flat_reach_frac": (0.35, "tool"),        # spec: "the foot rolls flat quickly"
    "swing_clear_mm": (10.0, "spec"),         # toe 10 mm or more above the floor in swing
    "swing_boot_clear_mm": (0.0, "tool"),     # spec: "in swing the foot clears the floor" (the whole boot above it)
    "slide_mm": (5.0, "spec"),                # travel while touching the floor unplanted (the drift limit; "no skating")
    "swing_ankle_deg": (15.0, "tool"),        # spec: "the ankle near neutral, never pointing down"
    "run_stance_pct": ((30.0, 45.0), "tool"),    # spec: "about 35-40%"
    "run_land_pitch_deg": ((0.0, 12.0), "spec"),
    "run_land_ahead_pct": ((-2.0, 15.0), "tool"),  # spec: "the foot landing under or slightly ahead of the body"
    "run_pushoff_toe_deg": ((25.0, 45.0), "spec"),
    "push_stance_pct_min": (60.0, "tool"),    # spec: "longer stance" (than the walk's ~60%)
    "push_strike_pitch_deg": ((-3.0, 20.0), "tool"),  # 1.6: the push lands flat (review-4 decision 6, ruling R3):
    #                                                 flat (within 3 deg, any part of the sole first) or heel first
    #                                                 up to the walk's 20 (the spec gives the push no strike pitch)
    "push_pushoff_toe_deg": ((25.0, 45.0), "tool"),  # spec: "strong toe push-off" (the run's strong push-off)
    "jump_takeoff_heel_mm": (5.0, "tool"),    # spec: "heels up" at takeoff
    "jump_takeoff_toe_deg": (5.0, "tool"),    # spec: "ToeBase bent" at takeoff
    "fall_upright_deg": (45.0, "tool"),       # spec: "frames where a foot is planted upright" (shin and boot)
    "knee_straight_deg": (-1.0, "tool"),      # spec: "never past straight"
    "knee_pop_dps2": (6000.0, "tool"),        # spec: "never ... popping straight" (see KNEE_POP_NEAR)
    "knee_foot_deg": (15.0, "spec"),          # knee points the same way as its foot, within about 15 degrees
    "knee_side_deg": (10.0, "tool"),          # spec: "never bending sideways"
    "boot_dev_mm": (2.0, "tool"),             # spec: "a stiff shell that moves only with the Foot bone"
    "crease_band_frac": (0.10, "tool"),       # spec: "bends only at the ball crease, in a narrow band"
    "max_influences": (4, "spec"),
    "weight_sum_tol": (1e-3, "spec"),         # weights normalized
    "seam_mm": (2.0, "tool"),                 # spec: "first and last frames match"
    "seam_deg": (1.0, "tool"),
    "hard_dev_mm": (1.0, "tool"),             # spec: hard parts "move rigidly"
    "pop_ratio": (6.0, "tool"),               # spec: "no pop when a foot plants or lifts": a jolt 6x the clip's norm
    "boot_fold_count": (5, "tool"),
    "toe_fold_count": (5, "tool"),
    "shaft_edge_ratio_min": (0.4, "tool"),           # spec: boots: "no bending in the middle of the boot, no stretching"
    "cloth_drift_mm": (5.0, "tool"),          # spec: hard parts "move rigidly with the bone they ride on"
    "toe_edge_ratio_min": (0.25, "tool"),     # spec: the toe cap "bends only at the ball crease" (no crushed band)
    "ankle_roll_deg": (25.0, "tool"),         # spec: knees "never bending sideways"; the ankle's roll read alike
    "toe_twist_deg": (5.0, "tool"),           # spec: the toe cap bends only at the ball crease (no yaw or roll)
    "cloth_stretch_over_src": (0.5, "tool"),  # spec: "Cloth keeps smooth weights" (no new stretch by a hard part)
    "travel_speed_mps": (0.05, "tool"),       # the motion JSON's travel speed against the planted feet's
    "wrap_step_ratio": (1.3, "tool"),         # spec: "cyclic clips loop seamlessly"
    "half_frame_penetration_mm": (-3.0, "tool"),  # the spec's -3 mm, read between keys as an engine interpolates
    "half_frame_drift_mm": (5.0, "tool"),     # the spec's drift limit, read between keys
    "slide_upright_mm": (5.0, "spec"),        # a sliding contact's travel while the hips still stand ("no skating")
    "weight_slide_mm": (100.0, "spec"),       # 1.6: a sliding contact's travel while its boot bears weight ...
    "weight_slide_mps": (0.5, "spec"),        # ... and its speed then (the lead's ruling R1, fix round 4: S2 past either)
    "fast_near_floor_x": (1.5, "spec"),       # 1.5: a boot off its contact near the floor, against the source clip
    "knee_whip_x": (1.5, "spec"),             # 1.7: the knee against the hip, against the source clip (S2 above)
    "landing_speed_x": (1.5, "tool"),         # 1.7: a contact's lowest point coming down into its first frame
    "swing_heading_reversal_deg": (3.0, "tool"),  # 1.7: a turn's swing boot heading turning back
    "hard_sink_share": (0.10, "tool"),        # spec: hard parts "move rigidly"; cloth "keeps smooth weights"
}
SPEC_NOTES = {
    "walk_stance_pct": "about 60% of the cycle", "run_stance_pct": "about 35-40% of the cycle",
    "flat_reach_frac": "the foot rolls flat quickly", "swing_ankle_deg": "the ankle near neutral, never "
    "pointing down like a dancer's", "push_stance_pct_min": "longer stance", "push_pushoff_toe_deg":
    "strong toe push-off", "push_strike_pitch_deg": "a slowed walk (read as: flat, within 3 deg and any part of "
    "the sole first, as the push lands (review-4 decision 6), or the walk's heel strike up to 20 deg toe-up; the "
    "spec gives the push no strike pitch of its own)", "jump_takeoff_heel_mm": "heels up", "jump_takeoff_toe_deg": "ToeBase bent",
    "fall_upright_deg": "planted upright on the floor (read as: the shin within this of vertical and the boot "
    "within this of level, so it stands on its sole)", "swing_boot_clear_mm": "in swing the foot clears the floor", "knee_straight_deg": "never past straight",
    "run_land_ahead_pct": "the foot landing under or slightly ahead of the body (read as: at the first planted frame "
    "the contact patch lies between 2% of the height behind the Hip joint and 15% of the height ahead of it)",
    "knee_pop_dps2": "never past straight or popping straight (read as: within 10 degrees of straight, the knee's "
    "straightening never stops or turns back by more than this, in deg/s2)",
    "weight_slide_mm": "no weight-bearing foot slides (the lead's ruling R1, fix round 4: a sliding contact's "
    "travel while its boot bears the weight, S2 above this)", "weight_slide_mps": "no weight-bearing foot slides "
    "(its speed then, S2 above this)",
    "knee_side_deg": "never bending sideways", "boot_dev_mm": "a stiff shell that moves only with the Foot "
    "bone", "crease_band_frac": "the toe cap bends only at the ball crease, in a narrow band", "seam_mm":
    "first and last frames match", "seam_deg": "first and last frames match", "hard_dev_mm": "hard parts move "
    "rigidly", "pop_ratio": "no pop when a foot plants or lifts",
    "boot_fold_count": "the boot body is a stiff shell ... (no bending in the middle of the boot, no stretching); "
    "the toe cap bends only at the ball crease ...; the shaft follows the calf with a smooth ankle crease, no "
    "candy-wrapper twist, no collapse (read as: at most this many triangles turned over and edges squeezed below "
    "0.5x or stretched above 2x, per boot and frame)",
    "cloth_drift_mm": "Hard parts (buckles, metal fittings, a bag) move rigidly with the bone they ride on. Cloth "
    "keeps smooth weights. (read as: cloth within 6 mm of a hard part or boot stays within this of its rest place "
    "there)",
    "toe_edge_ratio_min": "the toe cap bends only at the ball crease, in a narrow band (read as: no toe cap edge "
    "squeezed below this ratio of its rest length)",
    "ankle_roll_deg": "never bending sideways (read as: the foot rolls against the calf by at most this; S2 past 40)",
    "toe_twist_deg": "the toe cap bends only at the ball crease (read as: the ToeBase turns against the Foot about "
    "the boot's side axis only: its yaw and roll stay within this)",
    "cloth_stretch_over_src": "Hard parts (buckles, metal fittings, a bag) move rigidly ... Cloth keeps smooth "
    "weights (read as: cloth within 60 mm of a hard part stretches at most this much more than in the source clip)",
    "travel_speed_mps": "it moves backward relative to the character's root at a steady speed, the cycle's travel "
    "speed ... Record that speed. (read as: the recorded speed matches the planted feet's within this)",
    "wrap_step_ratio": "cyclic clips loop seamlessly (read as: no step around the wrap is more than this times the "
    "same step one cycle earlier)",
    "half_frame_penetration_mm": "nothing deeper than 3 mm into the floor, read between keys",
    "half_frame_drift_mm": "no skating, read between keys",
    "slide_upright_mm": "fall: correct only frames where a foot is planted upright on the floor; no skating (read "
    "as: a contact the motion JSON marks sliding moves at most this while the hips stand above 97% of their "
    "standing height, the highest so far: the body has not begun to fall)",
    "fast_near_floor_x": "Fall ...: correct only frames where a foot is planted upright on the floor; leave the "
    "rest. No skating. (read as: a boot that is not planted and not in a sliding contact of the motion JSON, its "
    "lowest point within 30 mm of its floor, moves at most this many times as fast as the same boot in the source "
    "clip, or at most 0.15 m/s faster: boot-centre speed from the frame before; a clip with no source clip, and the "
    "climb, whose travel is root motion, are not read)",
    "hard_sink_share": "Hard parts (buckles, metal fittings, a bag) move rigidly with the bone they ride on. Cloth "
    "keeps smooth weights. (read as: the share of a hard part's vertices lying more than 2 mm behind the surface of "
    "the cloth around it, beyond its share at rest, stays within the source clip's own worst plus this margin: the "
    "part does not sink into the cloth it hangs on, and a moving leg does not come through it; a clip with no "
    "source clip is read, not judged)",
    "knee_whip_x": "Smooth everywhere: no pop when a foot plants or lifts; keep the character of the original "
    "motion (read as: the knee's move against the Hip joint from the frame before, on frames where the source "
    "clip's same knee moves more than 10 mm a frame, at most this many times the source's: the lead's kneewhip "
    "reading, S2 above it; a clip with no source clip is not read)",
    "landing_speed_x": "landing on the balls then the heels; smooth everywhere: no pop when a foot plants (read "
    "as: a contact's lowest point coming down into its first frame at most this many times the source boot's own, "
    "where it comes down more than 5 mm a frame)",
    "swing_heading_reversal_deg": "Turn: the stepping foot lifts and lands flat (read as: a swing boot's heading "
    "moves one way, from its lift-off heading toward its landing heading, turning back at most this far)",
}
# Suggested S1 when a value is past its limit by more than this (same unit as the rule)
S1_MARGIN = {
    "sole_pitch": 7.0, "sole_roll": 7.0, "heel_touch": 7.0, "ball_touch": 7.0, "penetration": 7.0,
    "toe_flat": 12.0, "skating": 15.0, "swing_clearance": 10.0, "toes_on_floor": 10.0, "strike_pitch": 15.0,
    "land_pitch": 15.0, "pushoff_toe": 15.0, "boot_rigidity": 3.0, "knee_straight": 4.0, "knee_foot": 15.0,
    "knee_side": 10.0, "swing_ankle": 20.0, "never_flat": 0.0, "floating": 0.0, "seam": 10.0,
    "floor_scrape": 15.0, "swing_boot_clearance": 5.0, "planted_spin": 15.0, "hover": 7.0, "land_position": 10.0,
    "knee_pop": 6000.0, "boot_fold": 15.0, "travel_speed": 0.2, "slide_upright": 15.0,
}

# Geometry of the fallback boot model (shares of height or of boot length L)
ANKLE_FALLBACK = 0.074
ANKLE_RANGE = (0.04, 0.12)
CREASE_FALLBACK = 0.63
CREASE_RANGE = (0.55, 0.80)
BODY_TOP = 0.85
CREASE_HALF = 0.05
HEEL_FRAC = 0.25
BALL_FRAC = 0.15
TIP_FRAC = 0.08
SOLE_BAND = 0.004
SUPPORT_BAND = 0.004
CONTACT_H = 0.010
FLOAT_H = 0.015
SPEED_LIMIT = 0.35
SLIDE_H = 0.002  # a boot at or below this height while sliding faster than a planted foot is scraping the floor
TOUCH_H = 0.005  # touching the floor: lowest boot point at or below the spec's +5 mm
SLIDE_HIP_FRAC = 0.97  # a sliding contact moving while the hips stand above this share of their highest so far skates
FAST_FLOOR_H = 0.030  # 1.5: fast_near_floor reads a boot off its contact whose lowest point is within this of its floor
KNEE_WHIP_SRC_MM = 10.0  # 1.7: knee_whip reads the frames where the source's knee moves more than this against its hip
KNEE_WHIP_WINDOW = 2  # 1.8: ... against the source's largest speed within this many frames either side (0: frame by frame)
FAST_MIN_EXCESS = 0.15  # m/s: ... and flags it only when it is also this much faster than the source's boot
MOVE_SPEED = 0.05  # m/s off the steady motion: a planted foot moving faster than this is "moving" (slide episodes)
HOVER_H = 0.030  # standing clips: an unplanted foot hanging between +5 mm and this, ...
HOVER_RANGE = 0.010  # ... at a steady height (range within this) ...
HOVER_TRAVEL = 0.020  # ... and travelling less than this (not stepping) ...
HOVER_MIN = 4  # ... for this many frames or more, is hovering
KNEE_POP_NEAR = 10.0  # degrees of bend: a knee this close to straight is checked for popping straight
HEADING_OK = 45.0  # the boot's heading counts (knee vs foot) while its pitch and roll are within this
KNEE_PLANE_OK = 45.0  # the knee's facing counts while the plane it bends in leans less than this from upright
FLAT_WIN = {"walk": (0.25, 0.50), "push": (0.25, 0.50), "run": (0.30, 0.50)}
CLASS_PATTERNS = (
    ("push", r"push"), ("walk", r"walk|stroll|sneak|tiptoe"), ("run", r"run|jog|sprint|dash"),
    ("turn", r"turn|pivot|spin"), ("jump", r"jump|hop|leap"), ("climb", r"climb|ladder"),
    ("fall", r"fall|stumble|trip|tumble"), ("seated", r"(^|[^a-z])sit|seated|chair|bench"),
    ("standing", r"idle|relax|look|greet|wave|clap|cheer|victory|celebrat|chalk|stand|talk|point|nod|think|"
                 r"breath|wait|bow"),
)
CYCLIC_CLASSES = {"walk", "push", "run"}
CYCLIC_NAMES = r"^(idle|standing_relax)"  # a climb rises 1.36 m: it never loops in place
PLANT_NEAR_H = 0.003  # planted also needs the boot within this of its floor, or not descending ...
DESCEND_H = 0.0005  # ... (its lowest point dropping more than this into the next frame: coming down to land)
SURFACE_STILL = 0.003  # climb without a motion JSON: a boot whose lowest point stays within this ...
SURFACE_MIN = 3  # ... for this many frames or more, above SURFACE_UP of the height, sole near level, stands on
SURFACE_UP = 0.10  # ... a raised surface
FOLD_CLASSES = {"walk", "run", "push", "jump", "turn"}
FOLD_CLASSES_OWN = {"fall", "climb"}  # counted too, one severity lower (a fall or a climb bends the ankle further on purpose)
STRETCH_NEAR = 0.06  # cloth within this of a hard part is checked for stretch against the source
EDGE_SQUEEZE, EDGE_STRETCH = 0.5, 2.0
CLOTH_NEAR = 0.006  # cloth within this of a hard part's or a boot's surface is tracked against it
SINK_NEAR = 0.025  # cloth within this of a hard part at rest is the surface the part must stay out of (hard_sink)
SINK_DEPTH = 0.002  # a hard part's vertex this far behind that surface counts as sunk into it
WRAP_MIN_DEG, WRAP_MIN_MM = 3.0, 10.0  # a wrap step must also exceed the earlier one by this much (and by the clip's own
#                                        stride-to-stride variation) to fail; the gait review's seam lurches were 5-11
#                                        deg/frame and 22-27 mm/frame over the step one stride earlier
KIND_CLASS = {"standing": "standing", "seated": "seated", "turn": "turn", "jump": "jump", "fall": "fall",
              "climb": "climb"}  # 1.5: feet 1.4 publishes a sitting clip as kind "seated" (review-3 ground-21)


# ----------------------------------------------------------------------------------------------- helpers
def unit(v):
    n = np.linalg.norm(v)
    return v / n if n > 1e-12 else v


def wrap180(a):
    return (a + 180.0) % 360.0 - 180.0


def runs_of(mask):
    """Inclusive (start, end) index ranges where mask is true."""
    out, start = [], None
    for i, m in enumerate(mask):
        if m and start is None:
            start = i
        elif not m and start is not None:
            out.append((start, i - 1))
            start = None
    if start is not None:
        out.append((start, len(mask) - 1))
    return out


def kabsch(A, B):
    """Rotation R that best carries the point set A onto B (rigid, no scale)."""
    ca, cb = A.mean(0), B.mean(0)
    U, _, Vt = np.linalg.svd((A - ca).T @ (B - cb))
    d = 1.0 if np.linalg.det(Vt.T @ U.T) >= 0 else -1.0
    return Vt.T @ np.diag([1.0, 1.0, d]) @ U.T, ca, cb


def ortho(M3):
    """Nearest rotation to a 3x3 matrix (drops any bone scale)."""
    U, _, Vt = np.linalg.svd(M3)
    R = U @ Vt
    if np.linalg.det(R) < 0:
        U[:, -1] *= -1
        R = U @ Vt
    return R


def rot_angle(R):
    return math.degrees(math.acos(max(-1.0, min(1.0, (np.trace(R) - 1.0) / 2.0))))


def asind(x):
    return math.degrees(math.asin(max(-1.0, min(1.0, float(x)))))


def r1(x, nd=1):
    if x is None:
        return None
    if isinstance(x, (list, tuple)):
        return [r1(v, nd) for v in x]
    try:
        if not math.isfinite(float(x)):
            return None
    except (TypeError, ValueError):
        return x
    return round(float(x), nd)


def median(xs):
    xs = [x for x in xs if x is not None and math.isfinite(x)]
    return float(np.median(xs)) if xs else None


def frame_runs(frames, idx):
    """Compress a list of indices into the clip's frame numbers as [start, end] ranges."""
    if not len(idx):
        return []
    idx = sorted(set(int(i) for i in idx))
    out = [[idx[0], idx[0]]]
    for i in idx[1:]:
        if i == out[-1][1] + 1:
            out[-1][1] = i
        else:
            out.append([i, i])
    return [[int(frames[a]), int(frames[b])] for a, b in out]


def sink_limits(ar, src, frames):
    """hard_sink against the source clip: a part may sink up to the source clip's own worst (its share beyond
    rest) plus the spec's margin. A clip with no source clip is read but not judged (limit None). Fills each
    part's limit, the source's worst and the frames over."""
    lim = SPEC["hard_sink_share"][0]
    for nm, hs in (ar.get("hard_sink") or {}).items():
        gain = np.asarray((ar.get("_sink_gain") or {}).get(nm, []), float)
        ss = src.get(nm)
        hs["limit"], hs["frames_over"], hs["over_runs"] = None, 0, []
        if ss is None or not len(ss["share"]):
            continue
        g = np.asarray(ss["share"], float) - float(ss["share0"])
        i = int(np.argmax(g))
        base = max(0.0, float(g[i]))
        hs["source_share_max"] = r1(float(g[i]), 3)
        hs["source_frame"] = int(frames[min(i, len(frames) - 1)])
        hs["source_share_rest"] = r1(float(ss["share0"]), 3)
        hs["limit"] = r1(base + lim, 3)
        over = np.where(gain > base + lim)[0] if len(gain) else np.zeros(0, int)
        hs["frames_over"] = int(len(over))
        hs["over_runs"] = frame_runs(frames, over)


def fmt_ranges(rr, limit=6):
    s = ", ".join(f"{a}" if a == b else f"{a}-{b}" for a, b in rr[:limit])
    return s + (f" (+{len(rr) - limit} more)" if len(rr) > limit else "")


# ----------------------------------------------------------------------------------------------- loading
def glb_key_fps(path):
    """The rate the GLB's animations were keyed at, from the spacing of their key times (None if unknown)."""
    try:
        with open(path, "rb") as f:
            data = f.read()
        if data[:4] != b"glTF":
            return None
        off, js, binc = 12, None, None
        while off + 8 <= len(data):
            clen, ctype = struct.unpack_from("<II", data, off)
            chunk = data[off + 8: off + 8 + clen]
            if ctype == 0x4E4F534A:
                js = json.loads(chunk)
            elif ctype == 0x004E4942:
                binc = chunk
            off += 8 + clen
        if not js or binc is None:
            return None
        acc, bvs, gaps = js["accessors"], js["bufferViews"], []
        for an in js.get("animations", []):
            for s in an["samplers"]:
                a = acc[s["input"]]
                if s.get("interpolation", "LINEAR") != "LINEAR" or a["count"] < 3:
                    continue
                bv = bvs[a["bufferView"]]
                if bv.get("buffer", 0) != 0:
                    continue
                t = struct.unpack_from("<%df" % min(a["count"], 64), binc, bv.get("byteOffset", 0) + a.get("byteOffset", 0))
                gaps += [t[i + 1] - t[i] for i in range(len(t) - 1)]
                break
        gaps = sorted(g for g in gaps if g > 1e-5)
        if not gaps:
            return None
        fps = int(round(1.0 / gaps[len(gaps) // 2]))
        return fps if 1 <= fps <= 240 else None
    except Exception:
        return None


def load_glb(path, fps=None):
    """Fresh scene with the GLB imported at its own key rate. Returns (armature, fps)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    fps = int(fps or glb_key_fps(path) or 24)
    scene.render.fps, scene.render.fps_base = fps, 1.0
    bpy.ops.import_scene.gltf(filepath=path)
    arm = next((o for o in scene.objects if o.type == "ARMATURE"), None)
    if arm is None:
        raise SystemExit(f"foot_check: no armature in {path}")
    shapes = {pb.custom_shape for pb in arm.pose.bones if pb.custom_shape}
    for pb in arm.pose.bones:
        pb.custom_shape = None
    for o in list(bpy.data.objects):  # the importer's hidden bone-shape sphere
        if o in shapes or (o.type == "MESH" and o.parent is None and o.name.startswith("Icosphere")):
            bpy.data.objects.remove(o, do_unlink=True)
    return arm, fps


def skinned_meshes(arm):
    return [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.name.startswith("Icosphere")
            and any(m.type == "ARMATURE" and m.object == arm for m in o.modifiers)]


def posed_positions(meshes):
    deps = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in meshes:
        ev = o.evaluated_get(deps)
        me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        mw = np.array(ev.matrix_world)
        ev.to_mesh_clear()
        out.append(co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3])
    return out[0] if len(out) == 1 else np.concatenate(out)


def rest_positions(arm, meshes):
    old = arm.data.pose_position
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    P = posed_positions(meshes)
    arm.data.pose_position = old
    bpy.context.view_layer.update()
    return P


def weight_table(arm, meshes):
    """Per vertex {bone: weight} for deforming bone groups, plus influence counts and sums."""
    bones = set(arm.data.bones.keys())
    rows, counts, sums = [], [], []
    for o in meshes:
        names = [g.name for g in o.vertex_groups]
        for v in o.data.vertices:
            d = {}
            for g in v.groups:
                if g.weight > 1e-6 and g.group < len(names) and names[g.group] in bones:
                    d[names[g.group]] = d.get(names[g.group], 0.0) + g.weight
            rows.append(d)
            counts.append(len(d))
            sums.append(sum(d.values()))
    return rows, np.array(counts), np.array(sums)


def pieces_of(idx, E, P0):
    """Connected pieces of a vertex set: joined by mesh edges and where vertices sit on the same spot."""
    idx = np.asarray(idx, np.int64)
    at = {int(v): k for k, v in enumerate(idx)}
    parent = list(range(len(idx)))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    inset = np.zeros(len(P0), bool)
    inset[idx] = True
    for a, b in E[inset[E[:, 0]] & inset[E[:, 1]]]:
        ra, rb = find(at[int(a)]), find(at[int(b)])
        if ra != rb:
            parent[ra] = rb
    spot = {}
    for k, v in enumerate(idx):
        key = tuple(np.round(P0[v] * 1e5).astype(np.int64))
        if key in spot:
            ra, rb = find(k), find(spot[key])
            if ra != rb:
                parent[ra] = rb
        else:
            spot[key] = k
    groups = {}
    for k in range(len(idx)):
        groups.setdefault(find(k), []).append(int(idx[k]))
    return [np.array(g, np.int64) for g in groups.values()]


def edges_of(meshes):
    out, off = [], 0
    for o in meshes:
        e = np.empty(len(o.data.edges) * 2, dtype=np.int64)
        o.data.edges.foreach_get("vertices", e)
        out.append(e.reshape(-1, 2) + off)
        off += len(o.data.vertices)
    return np.concatenate(out) if out else np.zeros((0, 2), np.int64)


def tris_of(meshes):
    out, off = [], 0
    for o in meshes:
        me = o.data
        me.calc_loop_triangles()
        t = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
        me.loop_triangles.foreach_get("vertices", t)
        out.append(t.reshape(-1, 3) + off)
        off += len(me.vertices)
    return np.concatenate(out) if out else np.zeros((0, 3), np.int64)


# ----------------------------------------------------------------------------------------------- folds and cloth
FOLD_PARTS = ("shaft", "toe", "sole", "body")  # a border edge or face counts for the first of its parts here
CLOTH_EXCLUDE = ("hard", "boot", "sole", "toe_cap", "shaft")


def fold_set(foot, pmap_roles, P0, W, E, TR, side):
    """One boot for the fold count: its vertices welded where seams split them, the edges and triangles among
    them, each with its part (FOLD_PARTS index) and, for triangles, the dominant bone and the rest normal."""
    if pmap_roles:
        sub_of_role = {"shaft": 0, "toe_cap": 1, "sole": 2, "boot": 3}
        vs, subs = [], []
        for nm, p in pmap_roles.items():
            if p["side"] == side and p["role"] in sub_of_role:
                vs.append(np.asarray(p["idx"], np.int64))
                subs.append(np.full(len(p["idx"]), sub_of_role[p["role"]]))
        if not vs:
            return None
        vs, subs = np.concatenate(vs), np.concatenate(subs)
        src = "part map: the boot, sole, toe cap and shaft parts"
    else:
        vs = np.asarray(foot.idx, np.int64)
        subs = np.where(foot.m_cap, 1, np.where(foot.m_sole, 2, 3))
        src = "the boot below 85% of the ankle height (no part map, so no shaft)"
    vs, k0 = np.unique(vs, return_index=True)
    subs = subs[k0]
    _, first, weld = np.unique(np.round(P0[vs], 7), axis=0, return_index=True, return_inverse=True)
    weld = np.asarray(weld).ravel()
    loc = -np.ones(len(P0), np.int64)
    loc[vs] = weld
    wsub = np.full(len(first), 3)
    np.minimum.at(wsub, weld, subs)
    e = loc[E]
    e = e[(e >= 0).all(1)]
    e = np.unique(np.sort(e[e[:, 0] != e[:, 1]], axis=1), axis=0)
    t = loc[TR]
    t = t[(t >= 0).all(1)]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    gidx = vs[first]  # one mesh vertex per weld
    R0 = P0[gidx]
    l0 = np.linalg.norm(R0[e[:, 0]] - R0[e[:, 1]], axis=1)
    e, l0 = e[l0 > 1e-6], l0[l0 > 1e-6]
    n0 = np.cross(R0[t[:, 1]] - R0[t[:, 0]], R0[t[:, 2]] - R0[t[:, 0]])
    a0 = np.linalg.norm(n0, axis=1)
    t, n0, a0 = t[a0 > 1e-10], n0[a0 > 1e-10], a0[a0 > 1e-10]
    n0 = n0 / a0[:, None]
    dom = [max(W[int(i)], key=W[int(i)].get) if W[int(i)] else None for i in gidx]
    tb = [dom[int(x)] for x in t[:, 0]]  # a face rides its first corner's main bone
    bones = sorted({b for b in tb if b})
    bix = {b: k for k, b in enumerate(bones)}
    return {"gidx": gidx, "edges": e, "l0": l0, "esub": np.minimum(wsub[e[:, 0]], wsub[e[:, 1]]), "tris": t,
            "n0": n0, "tsub": wsub[t].min(1), "tbone": np.array([bix.get(b, -1) for b in tb], np.int64),
            "bones": bones, "src": src, "welds": int(len(first)), "n_edges": int(len(e)), "n_tris": int(len(t))}


def fold_frame(fs, P, A):
    """One frame's folds: counts (4 parts x [turned-over faces, squeezed edges, stretched edges]), the smallest
    and largest edge ratio, and the smallest per part. P: every posed vertex; A: {bone: pose @ rest inverse}."""
    Q = P[fs["gidx"]]
    e, t = fs["edges"], fs["tris"]
    r = np.linalg.norm(Q[e[:, 0]] - Q[e[:, 1]], axis=1) / fs["l0"]
    n1 = np.cross(Q[t[:, 1]] - Q[t[:, 0]], Q[t[:, 2]] - Q[t[:, 0]])
    exp = fs["n0"].copy()
    for k, b in enumerate(fs["bones"]):
        m = fs["tbone"] == k
        if m.any():
            exp[m] = fs["n0"][m] @ ortho(A[b][:3, :3]).T
    flip = (n1 * exp).sum(1) < 0
    sq, st = r < EDGE_SQUEEZE, r > EDGE_STRETCH
    C = np.zeros((4, 3), np.int32)
    pmin = np.full(4, np.inf)
    for j in range(4):
        mt, me = fs["tsub"] == j, fs["esub"] == j
        C[j, 0] = int((flip & mt).sum())
        C[j, 1] = int((sq & me).sum())
        C[j, 2] = int((st & me).sum())
        if me.any():
            pmin[j] = float(r[me].min())
    return C, (float(r.min()) if len(r) else 1.0), (float(r.max()) if len(r) else 1.0), pmin


def make_tracker(member_idx, cloth_mask, P0, TR):
    """Cloth vertices within CLOTH_NEAR of the surface of the faces among member_idx, each tied to its nearest
    point there (that face's corners and barycentric weights) with its rest offset from it."""
    from mathutils.bvhtree import BVHTree
    inside = np.zeros(len(P0), bool)
    inside[member_idx] = True
    tris = TR[inside[TR].all(1)]
    if not len(tris):
        return None
    used = np.unique(tris)
    remap = -np.ones(len(P0), np.int64)
    remap[used] = np.arange(len(used))
    bvh = BVHTree.FromPolygons([Vector(p) for p in P0[used]], [tuple(int(x) for x in remap[q]) for q in tris])
    lo, hi = P0[member_idx].min(0) - CLOTH_NEAR, P0[member_idx].max(0) + CLOTH_NEAR
    cand = np.where(cloth_mask & np.all((P0 >= lo) & (P0 <= hi), axis=1))[0]
    cs, ts, bcs = [], [], []
    for c in cand.tolist():
        hit = bvh.find_nearest(Vector(P0[c]), CLOTH_NEAR)
        if hit[2] is None:
            continue
        q = tris[hit[2]]
        a, b, cc = P0[q[0]], P0[q[1]], P0[q[2]]
        v0, v1, v2 = b - a, cc - a, np.array(hit[0]) - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        if abs(den) < 1e-20:
            continue
        bv = (d11 * d20 - d01 * d21) / den
        bw = (d00 * d21 - d01 * d20) / den
        cs.append(c)
        ts.append(q)
        bcs.append((1.0 - bv - bw, bv, bw))
    if not cs:
        return None
    cs, ts, bcs = np.array(cs), np.array(ts), np.array(bcs)
    return {"c": cs, "t": ts, "bc": bcs, "off0": P0[cs] - (P0[ts] * bcs[:, :, None]).sum(1), "P0c": P0[cs]}


def make_sink(part_idx, cloth_mask, P0, TR):
    """The cloth around a hard part (within SINK_NEAR of it at rest) and the triangles that give that cloth's
    normals, with the part's sunk share and depth at rest (its back rests against the cloth there)."""
    from mathutils.kdtree import KDTree
    part_idx = np.asarray(part_idx)
    kd = KDTree(len(part_idx))
    for i, v in enumerate(part_idx.tolist()):
        kd.insert(Vector(P0[v]), i)
    kd.balance()
    lo, hi = P0[part_idx].min(0) - SINK_NEAR, P0[part_idx].max(0) + SINK_NEAR
    cand = np.where(cloth_mask & np.all((P0 >= lo) & (P0 <= hi), axis=1))[0]
    near = np.array([c for c in cand.tolist() if kd.find(Vector(P0[c]))[2] <= SINK_NEAR], np.int64)
    if len(near) < 8:
        return None
    tris = TR[np.isin(TR, near).any(1)]
    if not len(tris):
        return None
    # cloth vertices on one spot at rest (the split copies along a UV seam) are one point of the surface: their
    # normals are added up, so which copy happens to be nearest can't flip the sign (it did, by 0.001 mm moves)
    _, spot = np.unique(np.round(P0[near] * 1e5).astype(np.int64), axis=0, return_inverse=True)
    spot = np.asarray(spot).ravel()
    sk = {"p": part_idx, "c": near, "tris": tris, "spot": spot, "n_spot": int(spot.max()) + 1}
    sk["share0"], sk["p10_0"] = sink_frame(sk, P0)
    return sk


def sink_frame(sk, P):
    """One frame of hard_sink: each of the part's vertices against the nearest cloth point around it (a spot: the
    cloth vertices on one spot at rest taken together), signed along that spot's normal (area-weighted from the
    faces of all its copies; negative = behind the cloth's surface). Returns the share more than SINK_DEPTH behind,
    and the 10th percentile of the signed distance (m)."""
    from mathutils.kdtree import KDTree
    t = sk["tris"]
    fn = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]])
    vn = np.zeros((len(P), 3))
    for j in range(3):
        np.add.at(vn, t[:, j], fn)
    spot, ns = sk["spot"], sk["n_spot"]
    n = np.zeros((ns, 3))
    np.add.at(n, spot, vn[sk["c"]])
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    Pc = np.zeros((ns, 3))
    np.add.at(Pc, spot, P[sk["c"]])
    Pc /= np.bincount(spot, minlength=ns)[:, None]
    kd = KDTree(len(Pc))
    for i, p in enumerate(Pc.tolist()):
        kd.insert(p, i)
    kd.balance()
    Pp = P[sk["p"]]
    j = np.array([kd.find(q)[1] for q in Pp.tolist()], np.int64)
    d = ((Pp - Pc[j]) * n[j]).sum(1)
    return float((d < -SINK_DEPTH).mean()), float(np.percentile(d, 10))


def tracker_frame(tr, P, A, R=None):
    """One frame's cloth drift (m, per tracked cloth vertex). Hard part: the offset from the tied point in the
    piece's own frame (R: its best rigid turn this frame, which is the turn of the bone it rides when it rides one;
    without R, that bone's), against the rest offset. Boot: the cloth against where the boot's own skinning at the
    tied point carries it."""
    s1 = (P[tr["t"]] * tr["bc"][:, :, None]).sum(1)
    if tr["kind"] == "hard":
        R = ortho(A[tr["bone"]][:3, :3]) if R is None else R
        return np.linalg.norm((P[tr["c"]] - s1) @ R - tr["off0"], axis=1)
    exp = np.zeros((len(tr["c"]), 3))
    for j, b in enumerate(tr["bones"]):
        exp += tr["Wa"][:, j:j + 1] * (tr["P0c"] @ A[b][:3, :3].T + A[b][:3, 3])
    return np.linalg.norm(P[tr["c"]] - exp, axis=1)


# ----------------------------------------------------------------------------------------------- motion JSON
def load_motion(path):
    with open(path) as f:
        js = json.load(f)
    if not isinstance(js, dict) or "actions" not in js:
        raise SystemExit(f"foot_check: {path} is not a motion JSON (no 'actions')")
    return js


def motion_class(rec):
    """The class a motion JSON record gives (None: judge by name): a cycle's gait, else its kind."""
    if not rec:
        return None
    if rec.get("kind") == "cycle":
        g = str(rec.get("gait") or "").lower()
        return g if g in ("walk", "run", "push") else None
    return KIND_CLASS.get(rec.get("kind"))


def motion_cyclic(rec):
    """Loop or one-shot from a motion JSON record: legs_loop (the legs and hips, what this check judges), else
    loops; None when the record has neither."""
    if not rec:
        return None
    for k in ("legs_loop", "loops"):
        if rec.get(k) is not None:
            return bool(rec[k]), f"motion JSON {k}: {bool(rec[k])}"
    return None


def motion_steps(rec, T, fps):
    """The character's travel from each frame to the next, (T-1, 2) m (+X forward), from a motion JSON record:
    constant (travel_speed_mps along travel_direction), a curve (travel_curve_m, per frame from the clip's first)
    or none (zeros). (None, None) without a record."""
    if not rec:
        return None, None
    n = max(T - 1, 0)
    mode = rec.get("travel_mode")
    if mode is None:  # a motion JSON from before feet.py wrote travel_mode: fit the travel from the feet
        return None, None
    if mode == "constant" and rec.get("travel_speed_mps"):
        d = np.array((rec.get("travel_direction") or [1.0, 0.0, 0.0])[:2], float)
        d = d / max(float(np.linalg.norm(d)), 1e-9)
        return np.tile(d * float(rec["travel_speed_mps"]) / fps, (n, 1)), "constant"
    if mode == "curve" and rec.get("travel_curve_m"):
        c = np.array(rec["travel_curve_m"], float)[:, :2]
        if len(c) < T:
            c = np.vstack([c, np.repeat(c[-1:], T - len(c), 0)])
        return np.diff(c[:T], axis=0), f"curve ({len(rec['travel_curve_m'])} frames)"
    return np.zeros((n, 2)), "none"


def motion_sliding(rec, frames):
    """Contacts the motion JSON marks sliding (a fall's slide: the foot follows the source along the floor and
    engines must not lock it), per foot, as [first, last] in this check's frame numbers."""
    out = {"L": [], "R": []}
    if not rec:
        return out
    e0 = float((rec.get("export_frames") or [rec.get("frame_start") or 0])[0])
    f0 = int(frames[0]) if len(frames) else 0
    for s in "LR":
        for c in ((rec.get("feet") or {}).get(s) or {}).get("contacts") or []:
            if c.get("sliding"):
                out[s].append([int(round(float(c["start_frame"]) - e0)) + f0,
                               int(round(float(c["end_frame"]) - e0)) + f0])
    return out


def _in_runs(a, b, runs):
    """Share of frames a..b inside the [first, last] runs."""
    if b < a:
        return 0.0
    n = sum(max(0, min(b, r1_) - max(a, r0_) + 1) for r0_, r1_ in runs)
    return n / float(b - a + 1)


def motion_levels(rec):
    """Raised surfaces a motion JSON record names (m above the floor)."""
    if not rec:
        return []
    zs = [rec.get("surface_height_m")]
    for s in "LR":
        for c in ((rec.get("feet") or {}).get(s) or {}).get("contacts") or []:
            zs.append(c.get("surface_height_m"))
    return sorted({round(float(z), 4) for z in zs if z})


def find_levels(series, fps, H):
    """A climb without a motion JSON: raised surfaces where a boot stands still (lowest point within
    SURFACE_STILL for SURFACE_MIN frames or more, above SURFACE_UP of the height, sole within 25 deg of level and
    its contact patch slower than SPEED_LIMIT); stands within 10 mm of each other are one surface."""
    meds = []
    for s in "LR":
        S = series[s]
        low, T = S["low"], len(S["low"])
        sp = np.full(T, np.inf)
        if T > 1:
            r = np.linalg.norm(S["support_d"], axis=1) * fps
            sp[:-1] = r
            sp[1:] = np.minimum(sp[1:], r)
        ok = (low > SURFACE_UP * H) & (np.abs(S["pitch"]) < 25) & (np.abs(S["roll"]) < 25) & (sp < SPEED_LIMIT)
        i = 0
        while i < T:
            if not ok[i]:
                i += 1
                continue
            j, lo, hi = i, low[i], low[i]
            while j + 1 < T and ok[j + 1] and max(hi, low[j + 1]) - min(lo, low[j + 1]) <= SURFACE_STILL:
                j += 1
                lo, hi = min(lo, low[j]), max(hi, low[j])
            if j - i + 1 >= SURFACE_MIN:
                meds.append(float(np.median(low[i:j + 1])))
                i = j + 1
            else:
                i += 1
    out = []
    for z in sorted(meds):
        if out and z - out[-1][-1] <= 0.010:
            out[-1].append(z)
        else:
            out.append([z])
    return [round(float(np.median(g)), 4) for g in out]


def support_heights(low, levels):
    """Height of the lowest boot point over the surface it is on or just above (the highest level at most 5 mm
    above it; the floor, 0, is always one)."""
    lv = np.array(sorted(set([0.0] + [float(z) for z in (levels or [])])))
    ok = lv[None, :] <= low[:, None] + 0.005
    k = np.where(ok.any(1), (ok * np.arange(1, len(lv) + 1)[None, :]).argmax(1), 0)
    return low - lv[k]


# ----------------------------------------------------------------------------------------------- rig
class Rig:
    def __init__(self, arm):
        names = set(arm.data.bones.keys())
        self.names = names
        self.version = "3.0" if any(n.endswith("_Index1") for n in names) else ("1.0" if len(names) <= 45 else "?")
        self.root = next((n for n in ("BoneRoot", "Root") if n in names), None)
        self.hip = next((n for n in ("Hip", "Pelvis") if n in names), None)
        self.leg = {}
        for s in "LR":
            need = {k: f"{s}_{k}" for k in ("Thigh", "Calf", "Foot", "ToeBase")}
            missing = [n for n in need.values() if n not in names]
            if missing:
                raise SystemExit(f"foot_check: the rig lacks {missing}")
            self.leg[s] = need
        self.bones = [b for s in "LR" for b in self.leg[s].values()] + [b for b in (self.hip, self.root) if b]
        self.n_bones = len(names)


def bone_rest_world(arm, name):
    return np.array(arm.matrix_world @ arm.data.bones[name].matrix_local)


def bone_pose_world(arm, name):
    return np.array(arm.matrix_world @ arm.pose.bones[name].matrix)


# ----------------------------------------------------------------------------------------------- part maps
ROLE_WORDS = (
    ("shaft", ("shaft", "collar")),
    ("toe_cap", ("toecap", "toe", "toebox")),
    ("sole", ("sole", "outsole", "tread", "midsole")),
    # hard before boot: a part named for both ("L_boot_buckle") is a hard part on the boot
    ("hard", ("buckle", "metal", "fitting", "rivet", "clasp", "badge", "button", "bag", "pouch", "satchel",
              "goggle", "goggles", "lens", "gear", "cog", "tool", "tools", "wrench", "ring", "plate", "armor",
              "armour", "helmet", "hard", "eyelet", "hook", "pack", "backpack", "bottle", "watch", "bell",
              "pendant", "key")),
    ("boot", ("boot", "boots", "shoe", "shoes", "foot", "feet", "footwear", "sneaker", "sandal")),
    ("cloth", ("cloth", "shirt", "trouser", "trousers", "pant", "pants", "jeans", "sock", "socks", "scarf",
               "cape", "coat", "jacket", "skirt", "lace", "laces", "strap", "straps", "sleeve", "hood", "dress",
               "fabric", "vest", "cuff", "glove", "gloves", "hat", "cap", "beanie", "sweater", "overall",
               "bib", "pocket", "pockets", "patch", "patches", "belt")),
    ("skin", ("skin", "body", "face", "head", "hand", "hands", "arm", "arms", "leg", "legs", "hair", "ear",
              "ears", "neck", "thigh", "shin", "fingers")),
)
STUDIO_FORMAT = "aetherwild-part-map"  # tools/art/segment.py writes parts.json in this format
STUDIO_CODES = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"  # one character per vertex


def name_tokens(name):
    s = re.sub(r"([a-z])([A-Z])", r"\1 \2", name)
    return [t for t in re.split(r"[^A-Za-z0-9]+", s.lower()) if t]


def role_from_name(name):
    toks = name_tokens(name)
    joined = "".join(toks)
    for role, words in ROLE_WORDS:
        for w in words:
            if w in toks or (len(w) > 4 and w in joined):
                return role
    return "other"


def studio_role(name, kind):
    """Role of a part in the studio's part map (kind boot / hard / keep / hand, from segment.py)."""
    if kind == "hard":
        return "hard"
    if kind == "hand":
        return "other"
    r = role_from_name(name)
    if kind == "boot" and r not in ("boot", "sole", "toe_cap", "shaft"):
        r = "boot"
    if kind == "keep" and r in ("hard", "boot", "sole", "toe_cap", "shaft"):  # kept weights: cloth, whatever its name
        r = "cloth"
    return r


def side_from_name(name):
    toks = name_tokens(name)
    if "left" in toks or "l" in toks:
        return "L"
    if "right" in toks or "r" in toks:
        return "R"
    return None


def _labels_to_parts(labels, names=None):
    parts = {}
    for i, lab in enumerate(labels):
        if lab is None or lab == -1:
            continue
        nm = names.get(lab, names.get(str(lab), str(lab))) if isinstance(names, dict) else (
            names[lab] if isinstance(names, list) and isinstance(lab, int) and 0 <= lab < len(names) else str(lab))
        parts.setdefault(str(nm), []).append(i)
    return parts


def parse_part_json(js):
    """Returns (parts {name: [idx]}, roles {name: role}, sides {name: side}, vertex_count, positions)."""
    roles, sides, parts = {}, {}, None
    if isinstance(js, list):
        js = {"labels": js}
    vc = js.get("vertex_count") or js.get("num_vertices") or js.get("n_vertices")
    pos = js.get("positions") or js.get("rest_positions")
    if isinstance(js.get("roles"), dict):
        roles.update({str(k): str(v) for k, v in js["roles"].items()})
    src = js.get("parts", js.get("segments", js.get("groups")))
    if isinstance(src, dict):
        parts = {}
        for k, v in src.items():
            if isinstance(v, dict):
                parts[str(k)] = list(v.get("vertices", v.get("indices", v.get("verts", []))))
                if v.get("role"):
                    roles[str(k)] = str(v["role"])
                if v.get("side"):
                    sides[str(k)] = str(v["side"])[:1].upper()
            else:
                parts[str(k)] = list(v)
    elif isinstance(src, list) and src and isinstance(src[0], dict):
        parts = {}
        for i, p in enumerate(src):
            nm = str(p.get("name", p.get("label", f"part{i}")))
            parts[nm] = list(p.get("vertices", p.get("indices", p.get("verts", []))))
            if p.get("role"):
                roles[nm] = str(p["role"])
            if p.get("side"):
                sides[nm] = str(p["side"])[:1].upper()
    if parts is None:
        for key in ("labels", "vertex_labels", "vertex_parts", "part_index", "part_ids", "segment_ids"):
            if isinstance(js.get(key), list):
                names = js.get("names", js.get("part_names", js.get("label_names")))
                parts = _labels_to_parts(js[key], names)
                break
    if parts is None and isinstance(js.get("vertices"), dict):
        parts = {}
        for k, v in js["vertices"].items():
            parts.setdefault(str(v), []).append(int(k))
    if parts is None:
        cand = {k: v for k, v in js.items() if isinstance(v, list) and v and all(isinstance(x, int) for x in v[:50])}
        if cand:
            parts = {str(k): list(v) for k, v in cand.items()}
    if not parts:
        raise ValueError("no parts found in the JSON")
    return parts, roles, sides, vc, pos


SEAMS = {}  # part name: the cloth parts its weights may reach (segment.py's "seam"); cloth it only rests on is left
# out of its drift
MESH_SOURCE = [None]  # the part map's source mesh file (repo-relative): its clips are the stretch reference
SOURCES = []  # more source clip files (--source): clips the mesh source lacks are looked up in these, in order
SOURCES_LAST = []  # 1.8: --source-last files, looked in after the part map's mesh source
SRC_USED = {}  # action name: the source clip file it was compared with (filled by source_stretch)
SRC_BOOT = {}  # 1.5: action name: {side: the source clip's boot centre per frame (m, the build's size and frames)}
SRC_FOOT = {}  # 1.6: action name: {side: (the source's Foot bone world rotation per frame (T, 3, 3), its head (T, 3))}
SRC_KNEE = {}  # 1.7: action name: {"L"/"R": the source's knee (Calf head) per frame (T, 3), "hip": its Hip head (T, 3)}
SRC_LOW = {}  # 1.7: action name: {side: the source boot's lowest point per frame (m, the build's size)}


def parse_studio_map(js):
    """The studio's part map (segment.py): per-vertex part codes, parts with name / kind / side."""
    look = {c: i for i, c in enumerate(STUDIO_CODES)}
    labels = np.array([look[c] for c in js["vertex_parts"]], np.int64)
    parts, roles, sides = {}, {}, {}
    SEAMS.clear()
    for i, p in enumerate(js["parts"]):
        idx = np.where(labels == i)[0]
        if not len(idx):
            continue
        nm = str(p["name"])
        parts[nm] = idx
        roles[nm] = studio_role(nm, p.get("kind", ""))
        if p.get("side") in ("L", "R"):
            sides[nm] = p["side"]
        if p.get("seam") is not None:
            SEAMS[nm] = [str(x) for x in p["seam"]]
    MESH_SOURCE[0] = (js.get("mesh") or {}).get("source")
    return parts, roles, sides, labels


def repo_root(path):
    p = os.path.dirname(os.path.abspath(path))
    while True:
        if os.path.isdir(os.path.join(p, "art")) and os.path.isdir(os.path.join(p, "tools")):
            return p
        q = os.path.dirname(p)
        if q == p:
            return None
        p = q


def mesh_spans(meshes):
    out, off = [], 0
    for o in meshes:
        out.append((o, off, len(o.data.vertices)))
        off += len(o.data.vertices)
    return out


def other_glb_positions(path):
    """Rest positions (world, as imported) of the skinned mesh in another GLB; everything it brought is removed."""
    objs, acts = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in objs]
    try:
        arms = [o for o in new if o.type == "ARMATURE"]
        ms = [o for o in new if o.type == "MESH" and not o.name.startswith("Icosphere") and
              (not arms or any(m.type == "ARMATURE" and m.object == arms[0] for m in o.modifiers))]
        if not ms:
            raise ValueError(f"no skinned mesh in {path}")
        return rest_positions(arms[0], ms) if arms else posed_positions(ms)
    finally:
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
        for a in list(bpy.data.actions):
            if a not in acts:
                bpy.data.actions.remove(a)


def remap_by_position(src_P, src_labels, dst_P):
    """Nearest-vertex labels after normalizing both point sets (bounding-box floor centre, unit height).
    Returns (labels, gaps as shares of the height)."""
    from mathutils import kdtree

    def norm(P):
        lo, hi = P.min(0), P.max(0)
        return (P - np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]])) / max(1e-9, hi[2] - lo[2])
    S, D = norm(np.asarray(src_P, float)), norm(np.asarray(dst_P, float))
    kd = kdtree.KDTree(len(S))
    for i, p in enumerate(S):
        kd.insert(p, i)
    kd.balance()
    lab, gap = np.empty(len(D), np.int64), np.empty(len(D))
    for j, p in enumerate(D):
        _, i, d = kd.find(p)
        lab[j], gap[j] = src_labels[i], d
    return lab, gap


def segmented_model_parts(path, P0raw):
    """Label each rigged-mesh vertex with the nearest part of a segmented model (parts = separate meshes)."""
    from mathutils.bvhtree import BVHTree
    before, acts = set(bpy.data.objects), set(bpy.data.actions)
    ext = os.path.splitext(path)[1].lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=path)
    else:
        raise ValueError(f"can't read part model {path}")
    new = [o for o in bpy.data.objects if o not in before]
    for a in list(bpy.data.actions):
        if a not in acts:
            bpy.data.actions.remove(a)
    pm = [o for o in new if o.type == "MESH"]
    if len(pm) < 2:
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
        raise ValueError(f"{path} has {len(pm)} mesh parts; a segmented model needs several")
    deps = bpy.context.evaluated_depsgraph_get()
    pts, owner = [], []
    for k, o in enumerate(pm):
        ev = o.evaluated_get(deps)
        me = ev.to_mesh()
        mw = np.array(ev.matrix_world)
        co = np.array([v.co[:] for v in me.vertices]) @ mw[:3, :3].T + mw[:3, 3]
        tris = [tuple(p.vertices) for p in me.polygons]
        pts.append((co, tris))
        owner.append(o.name)
        ev.to_mesh_clear()
    allp = np.concatenate([c for c, _ in pts])
    lo, hi = allp.min(0), allp.max(0)
    rlo, rhi = P0raw.min(0), P0raw.max(0)
    best = None
    for yaw in (0, 90, 180, 270):  # the segmented model may face another way; fit bounds for each
        c, s_ = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        R = np.array([[c, -s_, 0], [s_, c, 0], [0, 0, 1.0]])
        q = (allp - (lo + hi) / 2) @ R.T
        k = (rhi[2] - rlo[2]) / max(1e-9, np.ptp(q[:, 2]))
        q = q * k + (rlo + rhi) / 2
        trees = []
        off = 0
        for co, tris in pts:
            qq = q[off: off + len(co)]
            off += len(co)
            trees.append(BVHTree.FromPolygons([Vector(p) for p in qq], tris) if tris else None)
        sample = P0raw[:: max(1, len(P0raw) // 3000)]
        dist = []
        for p in sample:
            dmin = min((t.find_nearest(Vector(p))[3] for t in trees if t is not None), default=1e9)
            dist.append(dmin if dmin is not None else 1e9)
        md = float(np.median(dist))
        if best is None or md < best[0]:
            best = (md, yaw, trees)
    md, yaw, trees = best
    labels = []
    for p in P0raw:
        bd, bk = 1e9, -1
        for k_, t in enumerate(trees):
            if t is None:
                continue
            hit = t.find_nearest(Vector(p))
            if hit[3] is not None and hit[3] < bd:
                bd, bk = hit[3], k_
        labels.append(bk)
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    height = np.ptp(P0raw[:, 2])
    if md > 0.02 * height:
        raise ValueError(f"{os.path.basename(path)} does not line up with the rigged mesh (median gap "
                         f"{1000 * md:.1f} mm at raw size after fitting bounds)")
    parts = _labels_to_parts(labels, {i: n for i, n in enumerate(owner)})
    return parts, f"segmented model {os.path.basename(path)} (yaw {yaw}, median surface gap {1000 * md:.1f} mm raw)"


def embedded_parts(meshes):
    """Parts the build carries on the mesh: segment.py's "_part" point attribute (exported as _PART) and the
    mesh's "part_names" property."""
    for o, off, n in mesh_spans(meshes):
        att = next((a for a in o.data.attributes if a.name.lower() == "_part"), None)
        if att is None or att.domain != "POINT":
            continue
        vals = np.zeros(n, np.int64)
        tmp = np.zeros(n, np.float64 if att.data_type == "FLOAT" else np.int32)
        att.data.foreach_get("value", tmp)
        vals[:] = np.round(tmp).astype(np.int64)
        names = o.data.get("part_names")
        if isinstance(names, str):
            try:
                names = json.loads(names)
            except ValueError:
                names = names.split(",")
        names = [str(x) for x in names] if names is not None else []
        parts, roles = {}, {}
        for lab in np.unique(vals):
            nm = names[lab] if 0 <= lab < len(names) else f"part{lab}"
            parts[nm] = np.where(vals == lab)[0] + off
            roles[nm] = role_from_name(nm)
        return dict(parts=parts, roles=roles, sides={nm: side_from_name(nm) for nm in parts if side_from_name(nm)},
                    source=f"embedded in {o.name} ({att.name} attribute, {len(parts)} parts)", path="embedded")
    raise SystemExit("foot_check: --parts embedded: no mesh has a '_part' point attribute (segment.py's "
                     "apply_parts adds it; the glTF exporter keeps it with export_attributes=True)")


def load_part_map(path, P0raw, meshes=(), log=print):
    """Returns dict(parts={name: np.array idx}, roles={}, sides={}, source=str) for the rigged mesh(es).
    `path`: the studio's parts.json (segment.py), another JSON shape, a segmented model, a folder holding one
    (parts.json first), or "embedded"."""
    if path == "embedded":
        return embedded_parts(meshes)
    nverts = len(P0raw)
    files = []
    if os.path.isdir(path):
        names = sorted(os.listdir(path))
        files = [os.path.join(path, fn) for fn in names if fn == "parts.json"]
        files += [os.path.join(path, fn) for fn in names if fn.lower().endswith(".json") and fn != "parts.json"]
        files += [os.path.join(path, fn) for fn in names if fn.lower().endswith((".glb", ".gltf", ".obj"))]
    else:
        files = [path]
    errors = []
    for fp in files:
        try:
            if fp.lower().endswith(".json"):
                with open(fp) as f:
                    js = json.load(f)
                if isinstance(js, dict) and str(js.get("format", "")).startswith(STUDIO_FORMAT):
                    return load_studio_map(fp, js, P0raw, meshes, log)
                parts, roles, sides, vc, pos = parse_part_json(js)
                maxi = max((max(v) for v in parts.values() if v), default=-1)
                if (vc and int(vc) != nverts) or maxi >= nverts:
                    if pos and len(pos) == (vc or len(pos)):
                        lab_of, names_ = np.full(len(pos), -1, np.int64), list(parts)
                        for k, nm in enumerate(names_):
                            lab_of[np.asarray(parts[nm], int)] = k
                        lab, gap = remap_by_position(np.asarray(pos, float), lab_of, P0raw)
                        parts = {nm: np.where(lab == k)[0] for k, nm in enumerate(names_)}
                        src = (f"{os.path.basename(fp)} (remapped from {len(pos)} vertices by position, median gap "
                               f"{100 * float(np.median(gap)):.2f}% of the height)")
                    else:
                        raise ValueError(f"made for a mesh with {vc or maxi + 1} vertices, this one has {nverts}")
                else:
                    src = os.path.basename(fp)
                return dict(parts={k: np.array(sorted(set(int(i) for i in v)), int) for k, v in parts.items() if len(v)},
                            roles=roles, sides=sides, source=src, path=fp)
            parts, src = segmented_model_parts(fp, P0raw)
            return dict(parts={k: np.array(v, int) for k, v in parts.items()}, roles={}, sides={}, source=src, path=fp)
        except Exception as e:  # try the next file
            errors.append(f"{os.path.basename(fp)}: {e}")
    raise SystemExit("foot_check: no usable part map in " + path + ("\n  " + "\n  ".join(errors) if errors else ""))


def load_studio_map(fp, js, P0raw, meshes, log=print):
    """segment.py's parts.json: used as is on the mesh it was made for (vertex count and position checks), else
    carried over by nearest vertex from the mesh it names (its "mesh.source" GLB, in the repo)."""
    parts, roles, sides, labels = parse_studio_map(js)
    m = js.get("mesh", {})
    nv = int(m.get("verts", len(labels)))
    tol = max(float(m.get("tolerance", 1e-5)), 1e-4)
    why = []
    for o, off, n in mesh_spans(meshes):
        if n != nv:
            why.append(f"{o.name} has {n} vertices, the map {nv}")
            continue
        bad = [c for c in m.get("checks", []) if max(abs(o.data.vertices[int(c[0])].co[k] - c[k + 1])
                                                     for k in range(3)) > tol]
        if bad:
            why.append(f"{o.name}: {len(bad)} of {len(m.get('checks', []))} check vertices moved")
            continue
        return dict(parts={nm: idx + off for nm, idx in parts.items()}, roles=roles, sides=sides, path=fp,
                    source=f"{os.path.basename(fp)} ({js['format']}, {len(parts)} parts, made {js.get('made', '?')} "
                           f"for {m.get('source', '?')}; matched {o.name} by vertex count and position checks)")
    src = m.get("source")
    sp = None
    for root in (repo_root(fp), TOOL_REPO):  # the map's own repo, else the repo this tool lives in
        if root and src and os.path.exists(os.path.join(root, src)):
            sp = os.path.join(root, src)
            break
    if not sp:
        raise ValueError(f"{'; '.join(why) or 'no mesh matches'}, and the mesh it was made for ({src}) isn't here")
    src_P = other_glb_positions(sp)
    if len(src_P) != len(labels):
        raise ValueError(f"{src} has {len(src_P)} vertices now, the map {len(labels)}")
    lab, gap = remap_by_position(src_P, labels, P0raw)
    out = {}
    names = list(js["parts"])
    for i, p in enumerate(names):
        idx = np.where(lab == i)[0]
        if len(idx):
            out[str(p["name"])] = idx
    log(f"foot_check: part map carried over from {src} by nearest vertex ({'; '.join(why)})")
    return dict(parts=out, roles=roles, sides=sides, path=fp,
                source=f"{os.path.basename(fp)} ({js['format']}, made for {src}; carried over by nearest vertex, "
                       f"median gap {100 * float(np.median(gap)):.3f}% / max {100 * float(gap.max()):.2f}% of the height)")


def resolve_part_roles(pmap, P0, ymid, overrides=None):
    """Role and side for each part; a part lying on both sides is split by the midline."""
    out = {}
    for nm, idx in pmap["parts"].items():
        role = (overrides or {}).get(nm) or pmap["roles"].get(nm) or role_from_name(nm)
        role = role.lower().replace("-", "_").replace(" ", "_")
        if role in ("toecap", "toe"):
            role = "toe_cap"
        side = pmap["sides"].get(nm) or side_from_name(nm)
        if side in ("L", "R"):
            out[nm] = dict(role=role, side=side, idx=idx)
            continue
        y = P0[idx, 1] - ymid
        left, right = idx[y > 0], idx[y <= 0]
        if role in ("boot", "sole", "toe_cap") and min(len(left), len(right)) > 0.2 * len(idx):
            out[nm + "#L"] = dict(role=role, side="L", idx=left)
            out[nm + "#R"] = dict(role=role, side="R", idx=right)
        else:
            out[nm] = dict(role=role, side="L" if len(left) >= len(right) else "R", idx=idx)
    return out


# ----------------------------------------------------------------------------------------------- the boot model
class Foot:
    """Rest-pose model of one boot: which vertices are boot, sole, heel, ball, toe cap; its axes and crease."""

    def __init__(self, side, arm, rig, P0, W, H, ymid, parts=None):
        self.side, self.sgn = side, (1.0 if side == "L" else -1.0)
        leg = rig.leg[side]
        self.bn = leg
        mw = arm.matrix_world
        fh = np.array(mw @ arm.data.bones[leg["Foot"]].head_local)
        th = np.array(mw @ arm.data.bones[leg["ToeBase"]].head_local)
        self.joint_foot, self.joint_toe = fh, th
        if ANKLE_RANGE[0] * H <= fh[2] <= ANKLE_RANGE[1] * H:
            self.ankle_h, self.ankle_src = float(fh[2]), f"rig: the Foot joint, {100 * fh[2] / H:.1f}% of height"
        else:
            self.ankle_h = ANKLE_FALLBACK * H
            self.ankle_src = (f"fallback {100 * ANKLE_FALLBACK:.1f}% of height (the rig's Foot joint sits at "
                              f"{100 * fh[2] / H:.1f}%, outside {100 * ANKLE_RANGE[0]:.0f}-{100 * ANKLE_RANGE[1]:.0f}%)")
        self.cut = BODY_TOP * self.ankle_h
        this_side = (P0[:, 1] - ymid) * self.sgn > 0
        geo = np.where(this_side & (P0[:, 2] < self.cut))[0]
        self.parts_src = "geometric fallback"
        self.part_roles = None
        boot_idx = cap_idx = sole_idx = None
        if parts:
            mine = {nm: p for nm, p in parts.items() if p["side"] == side}
            boot_idx = np.concatenate([p["idx"] for p in mine.values() if p["role"] in ("boot", "sole", "toe_cap")]
                                      or [np.zeros(0, int)])
            cap_l = [p["idx"] for p in mine.values() if p["role"] == "toe_cap"]
            sole_l = [p["idx"] for p in mine.values() if p["role"] == "sole"]
            cap_idx = np.concatenate(cap_l) if cap_l else None
            sole_idx = np.concatenate(sole_l) if sole_l else None
            if len(boot_idx):
                self.parts_src = "part map"
                self.part_roles = {nm: p["role"] for nm, p in mine.items() if p["role"] in ("boot", "sole", "toe_cap")}
        if self.parts_src == "part map":
            sel = np.zeros(len(P0), bool)
            sel[boot_idx] = True
            idx = np.where(sel & (P0[:, 2] < self.cut))[0]
            if len(idx) < 50:
                self.parts_src = "geometric fallback (the part map's boot has too few vertices below the ankle)"
                idx = geo
        else:
            idx = geo
        self.idx = idx
        self.P0 = P0[idx].copy()
        z = self.P0[:, 2]
        self.zmin = float(z.min())
        sole = z < self.zmin + SOLE_BAND
        if self.parts_src == "part map" and sole_idx is not None:
            s2 = np.isin(idx, sole_idx) & (z < self.zmin + SOLE_BAND)
            if s2.sum() >= 20:
                sole = s2
        xy = self.P0[sole, :2]
        ev, evec = np.linalg.eigh(np.cov((xy - xy.mean(0)).T))
        ax = evec[:, -1]
        if ax[0] < 0:
            ax = -ax
        self.d0 = np.array([ax[0], ax[1], 0.0])
        self.l0 = np.array([-ax[1], ax[0], 0.0])
        self.yaw0 = math.degrees(math.atan2(ax[1], ax[0]))
        u = self.P0[:, :2] @ ax
        self.u = u
        self.u0, self.u1 = float(u.min()), float(u.max())
        L = self.L = self.u1 - self.u0
        frac = (float(th[:2] @ ax) - self.u0) / L
        joint_ok = CREASE_RANGE[0] <= frac <= CREASE_RANGE[1] and th[2] < self.ankle_h
        if self.parts_src == "part map" and cap_idx is not None and np.isin(idx, cap_idx).sum() >= 10:
            ucap = u[np.isin(idx, cap_idx)]
            edge = float(np.percentile(ucap, 3))
            uj = float(th[:2] @ ax)
            if joint_ok and edge - 2 * CREASE_HALF * L <= uj <= edge:
                # the toe bends about the ToeBase joint: where it lies at the toe cap's rear edge or up to one crease
                # band behind it, the crease is the joint (segment.py's weights crease there), not the cap's edge
                self.uc = uj
                self.crease_src = (f"rig: the ToeBase joint, {100 * frac:.0f}% of the boot length (the part map's toe "
                                   f"cap starts at {100 * (edge - self.u0) / L:.0f}%)")
            else:
                self.uc = edge
                self.crease_src = (f"part map: the toe cap's rear edge, {100 * (self.uc - self.u0) / L:.0f}% of the "
                                   f"boot length")
        elif joint_ok:
            self.uc = float(th[:2] @ ax)
            self.crease_src = f"rig: the ToeBase joint, {100 * frac:.0f}% of the boot length"
        else:
            self.uc = self.u0 + CREASE_FALLBACK * L
            self.crease_src = (f"fallback {100 * CREASE_FALLBACK:.0f}% of the boot length (the rig's ToeBase joint "
                               f"sits at {100 * frac:.0f}%)")
        self.joint_toe_frac = frac
        band = CREASE_HALF * L
        self.m_sole = sole
        self.m_heel = u < self.u0 + HEEL_FRAC * L
        self.m_ball = (u >= self.uc - BALL_FRAC * L) & (u <= self.uc)
        self.m_toe = u > self.uc + band
        self.m_tip = u > self.u1 - TIP_FRAC * L
        self.m_body = u < self.uc - band
        self.m_cap = u > self.uc + band
        if self.parts_src == "part map" and cap_idx is not None and np.isin(idx, cap_idx).sum() >= 10:
            # the toe cap moves with ToeBase, and so does the sole under it (segment.py's rule: the sole splits at
            # the crease like the upper); the boot body is the rest of the boot behind the crease band
            incap = np.isin(idx, cap_idx)
            insole = np.isin(idx, sole_idx) if sole_idx is not None else np.zeros(len(idx), bool)
            self.m_cap = incap | (insole & (u > self.uc + band))
            self.m_toe = self.m_cap
            self.m_body = (~self.m_cap) & (u < self.uc - band)
        self.m_body_sole = self.m_sole & self.m_body
        self.m_cap_sole = self.m_sole & self.m_cap
        if self.m_body_sole.sum() < 12:
            self.m_body_sole = self.m_body & (z < self.zmin + 3 * SOLE_BAND)
        if self.m_cap_sole.sum() < 8:
            self.m_cap_sole = self.m_cap & (z < self.zmin + 3 * SOLE_BAND)
        for nm, base in (("m_body_sole", self.m_body), ("m_cap_sole", self.m_cap)):
            if getattr(self, nm).sum() < 8 and base.sum() >= 8:  # still too few: the lowest fifth of that region
                setattr(self, nm, base & (z <= np.percentile(z[base], 20)))
        # Framing set for renders: this side's lower leg up to 1.7x the ankle height
        self.frame_idx = np.where(this_side & (P0[:, 2] < 1.7 * self.ankle_h))[0]
        # Skin weights on the boot
        fb, tb = leg["Foot"], leg["ToeBase"]
        wf = np.array([W[i].get(fb, 0.0) for i in idx])
        wt = np.array([W[i].get(tb, 0.0) for i in idx])
        wsum = np.array([sum(W[i].values()) for i in idx])
        share = np.where(wf + wt > 1e-9, wt / np.maximum(wf + wt, 1e-9), 0.0)
        blended = (wf + wt > 0.5) & (share > 0.02) & (share < 0.98)
        self.w_blended_frac = float(blended.mean())
        wmax = np.array([max(W[i].values(), default=0.0) for i in idx])
        self.w_mixed90_frac = float((wmax < 0.9).mean())  # no bone over 90% (the side chat's measure)
        if blended.any():
            ub = u[blended] - self.uc
            self.w_band = (float(np.percentile(ub, 2)), float(np.percentile(ub, 98)))
        else:
            self.w_band = (0.0, 0.0)
        other = {}
        for k, i in enumerate(idx):
            for b, w in W[i].items():
                if b != fb and self.m_body[k]:
                    other[b] = max(other.get(b, 0.0), w)
        body_other = np.array([wsum[k] - W[i].get(fb, 0.0) for k, i in enumerate(idx)])[self.m_body]
        self.body_other_max = float(body_other.max()) if len(body_other) else 0.0
        self.body_other_mean = float(body_other.mean()) if len(body_other) else 0.0
        self.body_other_bones = {b: round(w, 3) for b, w in sorted(other.items(), key=lambda kv: -kv[1])[:6]}
        self.cap_toe_min = float(wt[self.m_cap].min()) if self.m_cap.any() else None
        shares = {}
        for k, i in enumerate(idx):
            for b, w in W[i].items():
                shares[b] = shares.get(b, 0.0) + w
        tot = sum(shares.values()) or 1.0
        self.weight_shares = {b: round(w / tot, 3) for b, w in sorted(shares.items(), key=lambda kv: -kv[1])[:6]}

    def region_of(self, u):
        L, band = self.L, CREASE_HALF * self.L
        if u > self.u1 - TIP_FRAC * L:
            return "tip"
        if u > self.uc + band:
            return "toe"
        if u >= self.uc - band:
            return "crease"
        if u >= self.uc - BALL_FRAC * L:
            return "ball"
        if u >= self.u0 + HEEL_FRAC * L:
            return "mid"
        return "heel"

    def info(self, H):
        mm = lambda x: r1(1000 * x)
        return {
            "vertices": int(len(self.idx)), "sole_vertices": int(self.m_sole.sum()),
            "body_vertices": int(self.m_body.sum()), "toe_cap_vertices": int(self.m_cap.sum()),
            "body_sole_vertices": int(self.m_body_sole.sum()), "toe_cap_sole_vertices": int(self.m_cap_sole.sum()),
            "regions_from": self.parts_src, "part_roles": self.part_roles,
            "length_mm": mm(self.L), "heading_deg": r1(self.yaw0),
            "ankle_height_mm": mm(self.ankle_h), "ankle_from": self.ankle_src, "body_top_mm": mm(self.cut),
            "crease_from_heel_pct": r1(100 * (self.uc - self.u0) / self.L), "crease_from": self.crease_src,
            "rig_toe_joint_pct": r1(100 * self.joint_toe_frac),
            "rig_foot_joint_height_mm": mm(self.joint_foot[2]), "rig_toe_joint_height_mm": mm(self.joint_toe[2]),
            "rest_lowest_mm": r1(1000 * self.zmin, 2),
            "weights": {
                "share_by_bone": self.weight_shares,
                "blended_foot_toe_pct": r1(100 * self.w_blended_frac),
                "no_bone_over_90_pct": r1(100 * self.w_mixed90_frac),
                "blend_band_mm_from_crease": [mm(self.w_band[0]), mm(self.w_band[1])],
                "blend_band_width_mm": mm(self.w_band[1] - self.w_band[0]),
                "body_non_foot_weight_max": r1(self.body_other_max, 3),
                "body_non_foot_weight_mean": r1(self.body_other_mean, 3),
                "body_other_bones_max_weight": self.body_other_bones,
                "toe_cap_min_toebase_weight": r1(self.cap_toe_min, 3),
            },
        }


# ----------------------------------------------------------------------------------------------- classes
def action_class(name, overrides=None):
    if overrides and name in overrides:
        return overrides[name]
    low = name.lower()
    for cls, pat in CLASS_PATTERNS:
        if re.search(pat, low):
            return cls
    return "other"


def action_cyclic(name, cls, yes=(), no=()):
    if name in no:
        return False, "--not-cyclic"
    if name in yes:
        return True, "--cyclic"
    if cls in CYCLIC_CLASSES:
        return True, f"{cls} is a cycle"
    if re.search(CYCLIC_NAMES, name.lower()):
        return True, "looping by name"
    return False, "one-shot by default"


def armature_actions(arm):
    """Actions that animate this armature's bones (all of them in a GLB with one skeleton)."""
    names = set(arm.data.bones.keys())
    out = []
    for a in bpy.data.actions:
        paths = []
        try:
            for layer in a.layers:
                for strip in layer.strips:
                    for cb in strip.channelbags:
                        paths += [fc.data_path for fc in cb.fcurves]
        except AttributeError:
            paths = [fc.data_path for fc in getattr(a, "fcurves", [])]
        if any('pose.bones["' in p and p.split('"')[1] in names for p in paths):
            out.append(a)
    return out


class SoloAction:
    """Play one action alone on the armature, restoring the animation state afterwards."""

    def __init__(self, arm, act):
        self.arm, self.act = arm, act

    def __enter__(self):
        arm = self.arm
        self.made = arm.animation_data is None
        ad = arm.animation_data or arm.animation_data_create()
        self.saved = (ad.action, getattr(ad, "action_slot", None), ad.use_nla, bpy.context.scene.frame_current)
        ad.use_nla = False
        ad.action = self.act
        if hasattr(ad, "action_slot") and len(getattr(self.act, "slots", ())):
            if ad.action_slot is None or ad.action_slot not in list(self.act.slots):
                ad.action_slot = self.act.slots[0]
        return self

    def __exit__(self, *exc):
        ad = self.arm.animation_data
        act, slot, use_nla, frame = self.saved
        ad.action = act
        if act is not None and slot is not None and hasattr(ad, "action_slot"):
            try:
                ad.action_slot = slot
            except Exception:
                pass
        ad.use_nla = use_nla
        bpy.context.scene.frame_set(frame)
        return False


def action_frames(act):
    """Whole frames from the first key's frame down to the last key's, rounded down at both ends, as Blender's
    glTF exporter samples them: an action keyed at another rate (a 30 fps Tripo clip in a 24 fps scene, keys at
    0.8 ... 56.8) is judged on the frames the export will hold (0 ... 56, frame 0 holding the first key)."""
    f0, f1 = act.frame_range
    return list(range(int(math.floor(f0 + 1e-4)), int(math.floor(f1 + 1e-4)) + 1))


# ----------------------------------------------------------------------------------------------- sampling
class KneeRest:
    def __init__(self, arm, rig, side):
        leg = rig.leg[side]
        Mt, Mc, Mf = (bone_rest_world(arm, leg[k]) for k in ("Thigh", "Calf", "Foot"))
        t = unit(Mc[:3, 3] - Mt[:3, 3])
        c = unit(Mf[:3, 3] - Mc[:3, 3])
        R = ortho(Mt[:3, :3])
        cols = [R[:, 0], R[:, 2]]  # the bone's local X and Z (Y runs along the bone)
        h = max(cols, key=lambda v: abs(v[1]))
        h = h if h[1] > 0 else -h
        h = unit(h - (h @ t) * t)
        self.Rt_inv = R.T
        self.h_local = R.T @ h  # hinge in the thigh's own frame
        self.side0 = asind(c @ h)
        self.flex0 = math.degrees(math.atan2(np.cross(t, c) @ h, t @ c))
        kf = np.cross(h, [0.0, 0.0, 1.0])  # the floor heading of the plane the knee bends in
        self.yaw0 = math.degrees(math.atan2(kf[1], kf[0]))


def stretch_sets(hard_parts, pmap_roles, P0, E):
    """Per hard part (pieces merged): the cloth edges (both ends cloth, not boot, hand or hard) within STRETCH_NEAR
    of it at rest, with their rest lengths."""
    from mathutils.kdtree import KDTree
    cloth = np.zeros(len(P0), bool)
    for nm, p in pmap_roles.items():
        if p["role"] not in CLOTH_EXCLUDE:
            cloth[p["idx"]] = True
    ce = E[cloth[E[:, 0]] & cloth[E[:, 1]]]
    out = {}
    by = {}
    for nm, hp in hard_parts.items():
        by.setdefault(nm.split("#")[0], []).append(hp["idx"])
    for nm, ids in by.items():
        idx = np.concatenate(ids)
        kd = KDTree(len(idx))
        for j, i in enumerate(idx.tolist()):
            kd.insert(P0[i], j)
        kd.balance()
        vs = np.unique(ce)
        near = np.zeros(len(P0), bool)
        for v in vs.tolist():
            if kd.find(P0[v])[2] <= STRETCH_NEAR:
                near[v] = True
        e = ce[near[ce[:, 0]] & near[ce[:, 1]]]
        l0 = np.linalg.norm(P0[e[:, 0]] - P0[e[:, 1]], axis=1)
        e, l0 = e[l0 > 1e-6], l0[l0 > 1e-6]
        if len(e):
            out[nm] = {"e": e, "l0": l0}
    return out


def base_action_name(nm):
    """An action's name without the .001 Blender adds when an imported name is already taken."""
    return re.sub(r"\.\d{3}$", "", nm)


def source_stretch(stretch, P0, root, names, arm, sinks=None, boot=None):
    """The same stretch (and hard_sink) in the source clips: each --source file (the files the build's clips came
    from, in the order given), then the part map's mesh source for the clips still missing, is imported, its
    vertices matched to the build's by rest position (heights scaled to match), and every clip both files have is
    sampled at the build's frames. Returns ({action: {hard part: per-frame largest stretch}}, {action: {hard part:
    {"share": per-frame sunk share, "share0": its rest share}}}); empty when no source is found. SRC_USED says which
    file each clip came from. With boot ({side: the build's boot vertex indices}), SRC_BOOT gets each source clip's
    boot centres per frame (1.5)."""
    SRC_USED.clear()
    SRC_BOOT.clear()
    SRC_FOOT.clear()
    paths = []
    for q in SOURCES:
        q = os.path.abspath(q)
        if os.path.exists(q) and q not in paths:
            paths.append(q)
    src = MESH_SOURCE[0]
    if src and root and os.path.exists(os.path.join(root, src)):
        q = os.path.abspath(os.path.join(root, src))
        if q not in paths:
            paths.append(q)
    for q in SOURCES_LAST:  # 1.8
        q = os.path.abspath(q)
        if os.path.exists(q) and q not in paths:
            paths.append(q)
    out, out_sink = {}, {}
    todo = list(names)
    for path in paths:
        if not todo:
            break
        o_, s_ = source_clips(stretch, P0, path, todo, sinks or {}, boot or {})
        out.update(o_)
        out_sink.update(s_)
        for n in o_:
            SRC_USED[n] = path
        todo = [n for n in todo if n not in o_]
    return out, out_sink


def source_clips(stretch, P0, path, names, sinks, boot=None):
    """source_stretch for one source file: the named clips it has (matched by name, Blender's .001 ignored)."""
    from mathutils.kdtree import KDTree
    before_o, before_a = set(bpy.data.objects), set(bpy.data.actions)
    try:
        bpy.ops.import_scene.gltf(filepath=path)
    except Exception:
        return {}, {}
    new = [o for o in bpy.data.objects if o not in before_o]
    out, out_sink = {}, {}
    try:
        sarm = next((o for o in new if o.type == "ARMATURE"), None)
        sms = [o for o in new if o.type == "MESH" and not o.name.startswith("Icosphere")]
        if sarm is None or not sms:
            return {}, {}
        sm = max(sms, key=lambda o: len(o.data.vertices))
        co = np.empty(len(sm.data.vertices) * 3)
        sm.data.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        mw = np.array(sm.matrix_world)
        S0 = co @ mw[:3, :3].T + mw[:3, 3]
        k = (P0[:, 2].max() - P0[:, 2].min()) / max(S0[:, 2].max() - S0[:, 2].min(), 1e-9)
        kd = KDTree(len(S0))
        for j, q in enumerate(S0):
            kd.insert(q * k, j)
        kd.balance()
        need_l = [st["e"].ravel() for st in stretch.values()]
        for sk in sinks.values():
            need_l += [sk["p"], sk["c"], sk["tris"].ravel()]
        boot = boot or {}
        need_l += [np.asarray(ix, np.int64) for ix in boot.values()]
        need = np.unique(np.concatenate(need_l)) if need_l else np.zeros(0, np.int64)
        m = {int(v): kd.find(P0[v])[1] for v in need.tolist()}
        sk_ix, sink0 = {}, {}
        bj = {sd: np.array([m[int(v)] for v in np.asarray(ix).tolist()], np.int64) for sd, ix in boot.items()}
        Pf = np.zeros((len(P0), 3))  # build-indexed positions taken from the source, for the sink reading
        for nm, sk in sinks.items():
            ix = np.unique(np.concatenate([sk["p"], sk["c"], sk["tris"].ravel()]))
            sk_ix[nm] = (ix, np.array([m[int(v)] for v in ix.tolist()], np.int64))
            Pf[ix] = S0[sk_ix[nm][1]] * k
            sink0[nm] = sink_frame(sk, Pf)[0]
        sacts = {}
        for a in sorted((a for a in bpy.data.actions if a not in before_a), key=lambda a: a.name):
            sacts.setdefault(base_action_name(a.name), a)
        ad = sarm.animation_data or sarm.animation_data_create()
        for tr in ad.nla_tracks:
            tr.mute = True
        scene = bpy.context.scene
        for name in names:
            sa = sacts.get(name)
            if sa is None:
                continue
            ad.action = sa
            if getattr(sa, "slots", None) and len(sa.slots):
                ad.action_slot = sa.slots[0]
            act = bpy.data.actions.get(name)
            frames = action_frames(act) if act is not None else action_frames(sa)
            # 1.5: the build's frame f is the source's frame f + off (a build exported with --start-at-zero keys
            # from 0, its Tripo source from 1); before, the source was read one frame behind the build
            sf = action_frames(sa)
            off = (sf[0] - frames[0]) if (act is not None and sf and frames) else 0
            series = {nm: np.ones(len(frames)) for nm in stretch}
            sser = {nm: np.zeros(len(frames)) for nm in sinks}
            bser = {sd: np.zeros((len(frames), 3)) for sd in bj}
            fbn = {sd: f"{sd}_Foot" for sd in bj if f"{sd}_Foot" in sarm.pose.bones}
            frot = {sd: np.zeros((len(frames), 3, 3)) for sd in fbn}
            fhead = {sd: np.zeros((len(frames), 3)) for sd in fbn}
            kbn = {sd: f"{sd}_Calf" for sd in "LR" if f"{sd}_Calf" in sarm.pose.bones}
            hbn = next((n for n in ("Hip", "Pelvis") if n in sarm.pose.bones), None)
            kser = {sd: np.zeros((len(frames), 3)) for sd in kbn}
            hser = np.zeros((len(frames), 3))
            lser = {sd: np.zeros(len(frames)) for sd in bj}
            for t_, f in enumerate(frames):
                scene.frame_set(f + off)
                for sd, bn in fbn.items():
                    Mw = np.array(sarm.matrix_world @ sarm.pose.bones[bn].matrix)
                    frot[sd][t_] = Mw[:3, :3] / np.maximum(np.linalg.norm(Mw[:3, :3], axis=0), 1e-12)
                    fhead[sd][t_] = Mw[:3, 3] * k
                for sd, bn in kbn.items():
                    kser[sd][t_] = np.array(sarm.matrix_world @ sarm.pose.bones[bn].matrix)[:3, 3] * k
                if hbn:
                    hser[t_] = np.array(sarm.matrix_world @ sarm.pose.bones[hbn].matrix)[:3, 3] * k
                dg = bpy.context.evaluated_depsgraph_get()
                ev = sm.evaluated_get(dg)
                me = ev.to_mesh()
                c2 = np.empty(len(me.vertices) * 3)
                me.vertices.foreach_get("co", c2)
                ev.to_mesh_clear()
                c2 = c2.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3]
                for nm, st in stretch.items():
                    a_ = np.array([m[int(i)] for i in st["e"][:, 0]])
                    b_ = np.array([m[int(i)] for i in st["e"][:, 1]])
                    l0 = np.linalg.norm(S0[a_] - S0[b_], axis=1)
                    ok = l0 > 1e-7
                    r = np.linalg.norm(c2[a_] - c2[b_], axis=1)[ok] / l0[ok]
                    series[nm][t_] = float(r.max()) if len(r) else 1.0
                for nm, sk in sinks.items():
                    ix, jx = sk_ix[nm]
                    Pf[ix] = c2[jx] * k
                    sser[nm][t_] = sink_frame(sk, Pf)[0]
                for sd, jx in bj.items():
                    bser[sd][t_] = c2[jx].mean(axis=0) * k
                    lser[sd][t_] = float(c2[jx][:, 2].min()) * k
            out[name] = series
            if kbn and hbn:
                SRC_KNEE[name] = dict(kser, hip=hser)
            if bj:
                SRC_LOW[name] = lser
            if bj:
                SRC_BOOT[name] = bser
            if fbn:
                SRC_FOOT[name] = {sd: (frot[sd], fhead[sd]) for sd in fbn}
            if sinks:
                out_sink[name] = {nm: {"share": sser[nm], "share0": sink0[nm]} for nm in sinks}
    finally:
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
        for a in [a for a in bpy.data.actions if a not in before_a]:
            bpy.data.actions.remove(a)
    return out, out_sink


def sample_action(arm, meshes, rig, feet, act, hard_parts=None, extra=None, sub=1):
    """Evaluate every frame; per foot keep the boot's vertex positions and the leg bone matrices. With `extra`
    (from measure): per boot the fold counts, per tracker the cloth drift, and every bone's local rotation and
    world head (the whole body's seam, the wrap steps). With sub > 1, also the boots' vertices at sub - 1 points
    between each pair of frames (as an engine interpolates). Returns frames, pos, mats, hard, hard_dev, xres."""
    frames = action_frames(act)
    T = len(frames)
    pos = {s: np.zeros((T, len(feet[s].idx), 3), np.float32) for s in "LR"}
    mats = {b: np.zeros((T, 4, 4)) for b in rig.bones}
    hard = {nm: np.zeros(T) for nm in (hard_parts or {})}
    hard_dev = {nm: np.zeros(T) for nm in (hard_parts or {})}
    ex = extra or {}
    folds, trackers = ex.get("folds") or {}, ex.get("trackers") or {}
    stretch = ex.get("stretch") or {}
    sinks = ex.get("sinks") or {}
    xb = sorted(set(ex.get("bones_needed") or []))
    rinv = ex.get("rest_inv_all") or {}
    pbs = list(arm.pose.bones)
    parent = [pbs.index(pb.parent) if pb.parent else -1 for pb in pbs]
    mw = np.array(arm.matrix_world)
    xres = {"fold": {s: {"counts": np.zeros((T, 4, 3), np.int32), "emin": np.ones(T), "emax": np.ones(T),
                         "pmin": np.full((T, 4), np.inf)} for s in folds},
            "cloth": {nm: {"p95": np.zeros(T), "max": np.zeros(T), "arg": np.zeros(T, np.int64)} for nm in trackers},
            "stretch": {nm: np.ones(T) for nm in stretch},
            "sink": {nm: {"share": np.zeros(T), "p10": np.zeros(T), "share0": sk["share0"], "p10_0": sk["p10_0"]}
                     for nm, sk in sinks.items()},
            "bone_names": [pb.name for pb in pbs], "lrot": np.zeros((T, len(pbs), 3, 3)),
            "heads": np.zeros((T, len(pbs), 3)), "sub": max(1, int(sub or 1))}
    nsub = xres["sub"]
    if nsub > 1:
        xres["pos_sub"] = {s: np.zeros((max(T - 1, 0), nsub - 1, len(feet[s].idx), 3), np.float32) for s in "LR"}
    scene = bpy.context.scene
    with SoloAction(arm, act):
        for t, f in enumerate(frames):
            scene.frame_set(f)
            P = posed_positions(meshes)
            for s in "LR":
                pos[s][t] = P[feet[s].idx]
            for b in rig.bones:
                mats[b][t] = bone_pose_world(arm, b)
            Rk = {}
            for nm, hp in (hard_parts or {}).items():
                Q = P[hp["idx"]]
                R, ca, cb = kabsch(hp["P0"], Q)
                Rk[nm] = R
                hard[nm][t] = np.linalg.norm((hp["P0"] - ca) @ R.T + cb - Q, axis=1).max()
                A = bone_pose_world(arm, hp["bone"]) @ hp["rest_inv"]
                hard_dev[nm][t] = np.linalg.norm(Q - (hp["P0"] @ A[:3, :3].T + A[:3, 3]), axis=1).max()
            if folds or trackers:
                A = {b: bone_pose_world(arm, b) @ rinv[b] for b in xb}
                for s, fs in folds.items():
                    C, emin, emax, pmin = fold_frame(fs, P, A)
                    fx = xres["fold"][s]
                    fx["counts"][t], fx["emin"][t], fx["emax"][t], fx["pmin"][t] = C, emin, emax, pmin
                for nm, st_ in stretch.items():
                    e_ = st_["e"]
                    xres["stretch"][nm][t] = float((np.linalg.norm(P[e_[:, 0]] - P[e_[:, 1]], axis=1) / st_["l0"]).max())
                for nm, tr in trackers.items():
                    d = tracker_frame(tr, P, A, Rk.get(nm))
                    cx = xres["cloth"][nm]
                    cx["p95"][t], cx["max"][t], cx["arg"][t] = np.percentile(d, 95), d.max(), int(np.argmax(d))
            for nm, sk in sinks.items():
                sx = xres["sink"][nm]
                sx["share"][t], sx["p10"][t] = sink_frame(sk, P)
            M = np.array([np.array(pb.matrix) for pb in pbs])
            Rm = M[:, :3, :3] / np.linalg.norm(M[:, :3, :3], axis=1, keepdims=True)
            for j, pj in enumerate(parent):
                xres["lrot"][t, j] = Rm[pj].T @ Rm[j] if pj >= 0 else Rm[j]
            xres["heads"][t] = M[:, :3, 3] @ mw[:3, :3].T + mw[:3, 3]
        if nsub > 1:
            for t in range(T - 1):
                for k in range(1, nsub):
                    scene.frame_set(frames[t], subframe=k / nsub)
                    P = posed_positions(meshes)
                    for s in "LR":
                        xres["pos_sub"][s][t, k - 1] = P[feet[s].idx]
    return frames, pos, mats, hard, hard_dev, xres


def foot_series(foot, pos, mats, rest_inv, knee, fps, edges_body=None):
    """Per-frame numbers for one foot."""
    T = pos.shape[0]
    leg = foot.bn
    S = {k: np.zeros(T) for k in ("low", "heel", "ball", "toe", "tip", "pitch", "roll", "yaw", "pitch_toe",
                                  "toe_mesh", "toe_bone", "ankle", "knee_flex", "knee_side", "knee_yaw",
                                  "knee_foot", "knee_tilt", "knee_geo_yaw", "knee_geo_foot", "body_dev", "body_dev95",
                                  "body_nonrigid", "cap_dev", "body_strain", "shin_tilt", "support_x",
                                  "ankle_roll", "toe_yaw", "toe_roll", "yaw_joint")}
    S["low_region"] = [""] * T
    support = np.zeros((T, len(foot.idx)), bool)
    P0 = foot.P0
    bs, cs = foot.m_body_sole, foot.m_cap_sole
    zf = np.array([0, 0, 1.0])
    for t in range(T):
        P = pos[t].astype(np.float64)
        z = P[:, 2]
        i_low = int(np.argmin(z))
        low = z[i_low]
        S["low"][t] = low
        S["low_region"][t] = foot.region_of(foot.u[i_low])
        S["heel"][t] = z[foot.m_heel].min()
        S["ball"][t] = z[foot.m_ball].min() if foot.m_ball.any() else np.nan
        S["toe"][t] = z[foot.m_toe].min() if foot.m_toe.any() else np.nan
        S["tip"][t] = z[foot.m_tip].min()
        support[t] = z <= low + SUPPORT_BAND
        S["support_x"][t] = P[support[t], 0].mean()
        R, _, _ = kabsch(P0[bs], P[bs])
        f, l = R @ foot.d0, R @ foot.l0
        S["pitch"][t] = asind(f[2])
        S["roll"][t] = asind(l[2]) * foot.sgn
        S["yaw"][t] = math.degrees(math.atan2(f[1], f[0]))
        if cs.sum() >= 3:
            Rc, _, _ = kabsch(P0[cs], P[cs])
            S["pitch_toe"][t] = asind((Rc @ foot.d0)[2])
        else:
            S["pitch_toe"][t] = np.nan
        S["toe_mesh"][t] = S["pitch_toe"][t] - S["pitch"][t]
        Af = mats[leg["Foot"]][t] @ rest_inv[leg["Foot"]]
        At = mats[leg["ToeBase"]][t] @ rest_inv[leg["ToeBase"]]
        Ac = mats[leg["Calf"]][t] @ rest_inv[leg["Calf"]]
        # 1.7: the heading of the line from the ankle (Foot's head) to the ball joint (ToeBase's head), as review-5's
        # integ-r5-8 read a turn's swing boot (the sole's own heading, "yaw", can stay one way while it turns back)
        hj = mats[leg["ToeBase"]][t][:3, 3] - mats[leg["Foot"]][t][:3, 3]
        S["yaw_joint"][t] = math.degrees(math.atan2(hj[1], hj[0]))
        Rf, Rt_, Rca = ortho(Af[:3, :3]), ortho(At[:3, :3]), ortho(Ac[:3, :3])
        v = (Rf.T @ Rt_) @ foot.d0
        S["toe_bone"][t] = math.degrees(math.atan2(v[2], v @ foot.d0))
        v = (Rca.T @ Rf) @ foot.d0
        S["ankle"][t] = math.degrees(math.atan2(v[2], v @ foot.d0))
        # full rotations in the boot's rest axes (forward, side, up): the foot's roll against the calf, the toes'
        # yaw and roll against the foot (Z-Y-X angles; pitch is the ankle and toe_bone above)
        fw = foot.d0 - zf * float(foot.d0 @ zf)
        fw = fw / max(np.linalg.norm(fw), 1e-9)
        Bx = np.stack([fw, np.cross(zf, fw), zf], axis=1)
        Qa = Bx.T @ (Rca.T @ Rf) @ Bx
        S["ankle_roll"][t] = math.degrees(math.atan2(Qa[2, 1], Qa[2, 2]))
        Qt = Bx.T @ (Rf.T @ Rt_) @ Bx
        S["toe_yaw"][t] = math.degrees(math.atan2(Qt[1, 0], Qt[0, 0]))
        S["toe_roll"][t] = math.degrees(math.atan2(Qt[2, 1], Qt[2, 2]))
        body = foot.m_body
        dev = np.linalg.norm(P[body] - (P0[body] @ Af[:3, :3].T + Af[:3, 3]), axis=1)
        S["body_dev"][t] = dev.max()
        S["body_dev95"][t] = np.percentile(dev, 95)
        Rb, ca, cb = kabsch(P0[body], P[body])
        S["body_nonrigid"][t] = np.linalg.norm((P0[body] - ca) @ Rb.T + cb - P[body], axis=1).max()
        cap = foot.m_cap
        if cap.any():
            S["cap_dev"][t] = np.linalg.norm(P[cap] - (P0[cap] @ At[:3, :3].T + At[:3, 3]), axis=1).max()
        if edges_body is not None and len(edges_body):
            l0 = np.linalg.norm(P0[edges_body[:, 0]] - P0[edges_body[:, 1]], axis=1)
            l1 = np.linalg.norm(P[edges_body[:, 0]] - P[edges_body[:, 1]], axis=1)
            ok = l0 > 1e-5
            S["body_strain"][t] = 100 * np.abs(l1[ok] / l0[ok] - 1).max() if ok.any() else 0.0
        # knee
        Mt, Mc, Mf = mats[leg["Thigh"]][t], mats[leg["Calf"]][t], mats[leg["Foot"]][t]
        tv = unit(Mc[:3, 3] - Mt[:3, 3])
        cv = unit(Mf[:3, 3] - Mc[:3, 3])
        h = ortho(Mt[:3, :3]) @ knee.h_local
        h = unit(h - (h @ tv) * tv)
        S["knee_flex"][t] = math.degrees(math.atan2(np.cross(tv, cv) @ h, tv @ cv))
        S["shin_tilt"][t] = math.degrees(math.acos(max(-1.0, min(1.0, -float(cv[2])))))  # shin from vertical
        S["knee_side"][t] = asind(cv @ h) - knee.side0
        kf = np.cross(h, [0.0, 0.0, 1.0])  # the floor heading of the plane the knee bends in
        S["knee_yaw"][t] = math.degrees(math.atan2(kf[1], kf[0]))
        S["knee_tilt"][t] = asind(min(1.0, abs(float(h[2]))))  # hinge tilt from level = bend plane's lean
        S["knee_foot"][t] = wrap180(S["knee_yaw"][t] - S["yaw"][t])
        # cross-check from the joints alone: the knee's offset from the hip-ankle line, in the floor plane
        ua = unit(Mf[:3, 3] - Mt[:3, 3])
        off = (Mc[:3, 3] - Mt[:3, 3]) - ((Mc[:3, 3] - Mt[:3, 3]) @ ua) * ua
        if np.linalg.norm(off[:2]) > 0.002:
            S["knee_geo_yaw"][t] = math.degrees(math.atan2(off[1], off[0]))
            S["knee_geo_foot"][t] = wrap180(S["knee_geo_yaw"][t] - S["yaw"][t])
        else:
            S["knee_geo_yaw"][t] = S["knee_geo_foot"][t] = np.nan
    # contact-patch motion between frames (horizontal, m)
    d = np.zeros((max(T - 1, 0), 2))
    for t in range(T - 1):
        I = support[t] & support[t + 1]
        if I.sum() < 3:
            I = support[t]
        d[t] = (pos[t + 1][I, :2].astype(np.float64) - pos[t][I, :2]).mean(0)
    S["support_d"] = d
    # the same motion from the last frame to the first (used when a cyclic clip's loop is one step short)
    if T >= 2:
        I = support[T - 1] & support[0]
        if I.sum() < 3:
            I = support[T - 1]
        S["wrap_d"] = (pos[0][I, :2].astype(np.float64) - pos[T - 1][I, :2]).mean(0)
    else:
        S["wrap_d"] = np.zeros(2)
    S["foot_head"] = np.array([mats[leg["Foot"]][t][:3, 3] for t in range(T)])
    S["_support"] = support
    return S


def wrap_mode(cyclic, seam, cls):
    """How a cyclic clip's last frame joins its first, so that a stance or swing running across the loop's wrap
    is judged as one: "dup" (the last frame repeats the first), "step" (the last frame is one step before the
    first) or None (no clean loop, or a jump: phases at the clip's edges stay cut there)."""
    if not cyclic or not seam or cls == "jump":
        return None
    v = seam.get("verdict", "")
    if v.startswith("seamless") or v.startswith("end frames match"):
        return "dup"
    if v.startswith("one step short"):
        return "step"
    return None


def phase_spans(mask, e, wrap_e, wrap):
    """Runs of `mask` as {ix: frame indices in time order, steps: the (n-1, 2) slip between them, wraps}. With a
    wrap mode, the run that ends on the last frame and the one that starts on the first are one phase across the
    wrap ("dup": frame T-1 is frame 0 again, so the phase goes on from frame 1; "step": one more step from frame
    T-1 to frame 0, whose slip is wrap_e)."""
    T = len(mask)
    runs = runs_of(mask)
    out = [{"ix": np.arange(a, b + 1), "steps": e[a:b], "wraps": False} for a, b in runs]
    if wrap and len(runs) >= 2 and runs[0][0] == 0 and runs[-1][1] == T - 1:
        (a1, b1), (a2, b2) = runs[0], runs[-1]
        if wrap == "dup":
            ix = np.concatenate([np.arange(a2, T), np.arange(1, b1 + 1)])
            steps = np.concatenate([e[a2:T - 1], e[0:b1]])
        else:
            ix = np.concatenate([np.arange(a2, T), np.arange(0, b1 + 1)])
            steps = np.concatenate([e[a2:T - 1], np.asarray(wrap_e, float)[None, :], e[0:b1]])
        out = out[1:-1] + [{"ix": ix, "steps": steps, "wraps": True}]
    return out


def leaves_floor(contact, lows, i, step):
    """From index i, going back (step -1) or forward (+1) over unplanted frames: does the foot leave its floor
    (lowest point above SLIDE_H, as a swing's airborne frames) before the next planted frame or the clip's edge?"""
    T = len(contact)
    while 0 <= i < T and not contact[i]:
        if lows[i] > SLIDE_H:
            return True
        i += step
    return False


def ordered_runs(frames, ix):
    """Frame-number ranges of an index sequence in its own order ([[61, 71], [2, 10]] across a wrap)."""
    out = []
    for i in ix:
        f = int(frames[int(i)])
        if out and int(i) == out[-1][2] + 1:
            out[-1][1], out[-1][2] = f, int(i)
        else:
            out.append([f, f, int(i)])
    return [[a, b] for a, b, _ in out]


def runs_idx(runs, fidx):
    """Frame indices of frame-number ranges (inverse of ordered_runs)."""
    return np.array([i for a, b in runs for i in range(fidx[a], fidx[b] + 1)], int)


# ----------------------------------------------------------------------------------------------- analysis
def fall_upright(pitch, roll, shin):
    """Frames of a fall where the foot stands upright: the shin within fall_upright_deg of vertical and the boot
    within it of level (standing on its sole, not lying on its side). Judged from the leg as well as the boot,
    because a boot standing tipped up (the very fault the check looks for) still stands on the floor."""
    lim = SPEC["fall_upright_deg"][0]
    return (np.abs(pitch) <= lim) & (np.abs(roll) <= lim) & (np.asarray(shin) <= lim)


def detect_contacts(series, cls, fps, levels=None, vstep=None):
    """Planted frames per foot, the fitted travel speed (m per frame, + = character moves +X), the steady motion
    used ((T-1, 2) m per frame: the motion JSON's travel when given, else the fitted speed for in-place cycles and
    none for the rest), grounds, floating flags and each frame's height over the surface the boot is on."""
    T = len(series["L"]["low"])
    out = {s: np.zeros(T, bool) for s in "LR"}
    ground, floating, hts = {}, {}, {}
    zero = np.zeros((max(T - 1, 0), 2))
    if cls == "seated" or T < 2:
        return (out, 0.0, (vstep if vstep is not None else zero), {s: 0.0 for s in "LR"},
                {s: False for s in "LR"}, {s: series[s]["low"] - 0.0 for s in "LR"})
    for s in "LR":
        low = series[s]["low"]
        if cls == "climb":
            ground[s], floating[s] = 0.0, False
            hts[s] = support_heights(low, levels)
        else:
            m = float(low.min())
            floating[s] = m > FLOAT_H
            ground[s] = m if floating[s] else 0.0
            hts[s] = low - ground[s]
    near = {s: hts[s] <= CONTACT_H for s in "LR"}
    on = {}
    for s in "LR":  # on its floor, or not coming down to it
        low = series[s]["low"]
        desc = np.zeros(T, bool)
        desc[:-1] = low[1:] < low[:-1] - DESCEND_H
        on[s] = (hts[s] <= PLANT_NEAR_H) | ~desc
    inplace = cls in ("walk", "run", "push")
    v = 0.0
    cur = {s: near[s] & on[s] for s in "LR"}
    vs = zero
    for _ in range(3):
        if inplace:
            vals = [-series[s]["support_d"][t][0] for s in "LR" for t in range(T - 1) if cur[s][t] and cur[s][t + 1]]
            v = float(np.median(vals)) if vals else 0.0
        vs = vstep if vstep is not None else (np.tile([v, 0.0], (T - 1, 1)) if inplace else zero)
        lim = np.maximum(SPEED_LIMIT, 0.35 * np.linalg.norm(vs, axis=1) * fps) / fps
        for s in "LR":
            e = series[s]["support_d"] + vs
            r = np.linalg.norm(e, axis=1) / lim
            sp = np.full(T, np.inf)
            sp[:-1] = r
            sp[1:] = np.minimum(sp[1:], r)
            c = near[s] & on[s] & (sp <= 1.0)
            for i in range(1, T - 1):  # fill 1-frame gaps
                if not c[i] and c[i - 1] and c[i + 1] and near[s][i]:
                    c[i] = True
            for a, b in runs_of(c):  # drop 1-frame contacts
                if a == b and 0 < a < T - 1:
                    c[a] = False
            cur[s] = c
    return cur, v, vs, ground, floating, hts


def analyze_action(name, cls, cyclic, cyc_why, frames, fps, feet, pos, mats, rest_inv, knees, rig, hard, hard_dev,
                   hard_parts, edges, mrec=None, xres=None, H=None, cloth_info=None):
    T = len(frames)
    series = {s: foot_series(feet[s], pos[s], mats, rest_inv, knees[s], fps, edges.get(s)) for s in "LR"}
    vstep, vmode = motion_steps(mrec, T, fps)
    levels, lv_src = [], None
    if cls == "climb":
        levels = motion_levels(mrec)
        lv_src = "motion JSON" if levels else None
        if not levels and mrec is None:
            levels = find_levels(series, fps, H or 1.0)
            lv_src = "found where a boot stands still above the floor" if levels else None
    contact, v, vs, ground, floating, hts = detect_contacts(series, cls, fps, levels, vstep)
    inplace = cls in ("walk", "run", "push")
    mm = 1000.0
    for s in "LR":  # where the contact patch lies ahead of the hips (+X, the way the character faces)
        series[s]["ahead_of_hips"] = series[s]["support_x"] - (mats[rig.hip][:, 0, 3] if rig.hip else 0.0)
    rep = {"class": cls, "cyclic": cyclic, "cyclic_why": cyc_why, "frames": [frames[0], frames[-1]], "n_frames": T,
           "fps": fps, "duration_s": r1((T - 1) / fps, 3)}
    rep["travel_speed_fit_mps"] = r1(v * fps, 3) if inplace else None
    if mrec is not None:
        rep["motion_json"] = {"kind": mrec.get("kind"), "gait": mrec.get("gait"), "loops": mrec.get("loops"),
                              "legs_loop": mrec.get("legs_loop"), "travel": vmode,
                              "travel_speed_mps": mrec.get("travel_speed_mps"), "loop_seam": mrec.get("loop_seam"),
                              "sliding": motion_sliding(mrec, frames)}
    if vstep is not None and inplace:
        rep["travel_speed_mps"] = r1(float(np.linalg.norm(vs, axis=1).mean()) * fps, 3)
        rep["travel_from"] = "motion JSON"
    else:
        rep["travel_speed_mps"] = r1(v * fps, 3) if inplace else 0.0
        rep["travel_from"] = "fitted" if inplace else ("motion JSON curve" if (vstep is not None and vmode and
                                                                               vmode.startswith("curve")) else None)
    if cls == "climb":
        rep["surfaces_m"] = [r1(z, 4) for z in levels]
        rep["surfaces_from"] = lv_src
    rep["travel_model"] = ("in-place cycle: planted feet should move backward at the travel speed" if inplace else
                           ("climb: planted feet on the floor and raised surfaces" +
                            (" should move backward along the travel curve" if rep["travel_from"] else " should stay still")
                            if cls == "climb" else
                            ("seated: no standing contacts" if cls == "seated" else "planted feet should stay still")))
    hip = mats[rig.hip][:, :3, 3] if rig.hip else None
    if hip is not None:
        rep["hips_travel_mm"] = r1(mm * np.ptp(hip[:, 0]))
        rep["hips_sideways_mm"] = r1(mm * np.ptp(hip[:, 1]))
    if rig.root:
        root = mats[rig.root][:, :3, 3]
        rep["root_bone_travel_mm"] = r1(mm * np.linalg.norm(root[:, :2] - root[0, :2], axis=1).max())
    vmax = float(np.linalg.norm(vs, axis=1).max()) * fps if len(vs) else 0.0
    rep["contact_method"] = (
        f"planted = lowest boot point within {mm * CONTACT_H:.0f} mm of the floor"
        + (" or of a raised surface" if cls == "climb" else "")
        + f" (or of the foot's own lowest level if it never comes within {mm * FLOAT_H:.0f} mm), within "
        f"{mm * PLANT_NEAR_H:.0f} mm of it or not descending, and contact patch moving under "
        f"{max(SPEED_LIMIT, 0.35 * vmax):.2f} m/s off the "
        + ("steady backward" if inplace else ("travel-curve" if rep["travel_from"] else "still")) + " motion"
        + (f"; travel from the motion JSON ({vmode})" if vstep is not None else "")
        + ("; seated: none (the feet are not standing)" if cls == "seated" else ""))
    both_off = ~(contact["L"] | contact["R"])
    rep["flight_frames"] = frame_runs(frames, np.where(both_off)[0]) if cls in ("run", "jump") else []
    if not inplace and cls not in ("climb", "seated") and T > 2:
        # a clip judged as still (by its name) whose feet on the floor move steadily backward is an in-place walk
        vals = [-series[s]["support_d"][t][0] * fps for s in "LR" for t in range(T - 1)
                if series[s]["low"][t] - ground[s] <= CONTACT_H and series[s]["low"][t + 1] - ground[s] <= CONTACT_H]
        if len(vals) >= 6:
            vb = float(np.median(vals))
            share = float(np.mean(np.array(vals) > 0.15))
            if vb > 0.30 and share > 0.5:
                rep["motion_hint"] = {
                    "inplace_speed_mps": r1(vb, 3), "backward_share": r1(share, 2),
                    "note": f"the feet on the floor move steadily backward at a median {vb:.2f} m/s ({100 * share:.0f}% of "
                            f"their floor frames faster than 0.15 m/s): it moves like an in-place walk; it is judged as "
                            f"{cls} (from its name or --class); --class {name}=walk judges it as a walk"}
    # loop seam (all clips; judged only for cyclic ones)
    rep["seam"] = seam_check(pos, mats, rig, rest_inv)
    if "closest_to_first_index" in rep["seam"]:
        rep["seam"]["closest_to_first_frame"] = int(frames[rep["seam"].pop("closest_to_first_index")])
    wrap = wrap_mode(cyclic, rep["seam"], cls)
    rep["wrap"] = wrap
    if wrap:
        rep["contact_method"] += ("; a stance or swing that runs across the loop's wrap counts as one (" +
                                  ("the last frame repeats the first" if wrap == "dup" else
                                   "the last frame is one step before the first") + ")")
    rep["feet"] = {}
    sub = (xres or {}).get("sub", 1)
    sl_json = (rep.get("motion_json") or {}).get("sliding") or {}
    hip_z = mats[rig.hip][:, 2, 3] if rig.hip else None
    for s in "LR":
        psub = (xres or {}).get("pos_sub", {}).get(s) if sub > 1 else None
        fnum = np.asarray(frames, int)
        smask = np.zeros(T, bool)
        for r0_, r1_ in sl_json.get(s) or []:
            smask |= (fnum >= r0_) & (fnum <= r1_)
        rep["feet"][s] = analyze_foot(s, feet[s], series[s], contact[s], ground[s], floating[s], vs, cls, frames, fps,
                                      T, contact, wrap, hts[s], pos[s], psub, sub, slide=smask if smask.any() else None)
        o = "R" if s == "L" else "L"
        rep["feet"][s]["slide_contacts"] = slide_readings(series[s], sl_json.get(s) or [], frames, hip_z, fps,
                                                          own_h=hts[s], other_h=hts[o], other_planted=contact[o])
        src_c = (SRC_BOOT.get(name) or {}).get(s)
        src_f = (SRC_FOOT.get(name) or {}).get(s)
        if src_c is not None and src_f is not None and len(src_c) == T:
            src_c, k_deg = corrected_source_centres(src_c, src_f, mats[rig.leg[s]["Foot"]], contact[s])
            if k_deg is not None:
                rep["feet"][s]["source_boot_turn_deg"] = r1(k_deg)
        world = vstep if (vstep is not None and vmode and str(vmode).startswith("curve") and cls != "climb") else None
        fast = fast_near_floor(pos[s], src_c, contact[s], hts[s], smask, frames, fps, cls, travel=world)
        if fast is not None:
            if world is not None:
                fast["read_in"] = "world (clip plus the motion JSON's travel curve)"
            rep["feet"][s]["fast_near_floor"] = fast
            slide_vs_source(rep["feet"][s]["slide_contacts"], pos[s], src_c, frames, fps, travel=world)
        sk = SRC_KNEE.get(name) or {}
        if rig.hip and s in sk and len(sk[s]) == T:
            kw = knee_whip(mats[rig.leg[s]["Calf"]][:, :3, 3], mats[rig.hip][:, :3, 3], sk[s], sk["hip"], frames)
            if kw is not None:
                rep["feet"][s]["knee_whip"] = kw
        sl_ = (SRC_LOW.get(name) or {}).get(s)
        if sl_ is not None and len(sl_) == T:
            rep["feet"][s]["landing_speed"] = landing_speeds(series[s]["low"], sl_, contact[s], frames)
        if cls == "turn":
            # each swing read on the sole's heading and on the ankle-to-ball-joint line's; the larger turn back counts
            sw_ = swing_heading(series[s]["yaw"], contact[s], frames)
            for a_, b_ in zip(sw_, swing_heading(series[s]["yaw_joint"], contact[s], frames)):
                a_["sole_reversal_deg"], a_["joint_reversal_deg"] = a_["reversal_deg"], b_["reversal_deg"]
                a_["measure"] = "the sole"
                if b_["reversal_deg"] > a_["reversal_deg"]:
                    a_.update(reversal_deg=b_["reversal_deg"], frame=b_["frame"], turn_deg=b_["turn_deg"],
                              measure="the ankle-to-ball-joint line")
            rep["feet"][s]["swing_heading"] = sw_
    # hard parts
    if hard:
        rep["hard_parts"] = {nm: {"bone": hard_parts[nm]["bone"], "max_nonrigid_mm": r1(mm * hard[nm].max()),
                                  "max_off_bone_mm": r1(mm * hard_dev[nm].max()),
                                  "worst_frame": int(frames[int(np.argmax(hard_dev[nm]))])} for nm in hard}
    if xres:
        for s, fx in xres["fold"].items():
            rep["feet"][s]["folds"] = fold_summary(fx, frames)
        cl = {}
        for nm, cx in xres["cloth"].items():
            inf = (cloth_info or {}).get(nm, {})
            i = int(np.argmax(cx["max"]))
            vn = inf.get("names")
            cl[nm] = {"kind": inf.get("kind"), "rides": inf.get("bone") or "the boot's own skinning",
                      "cloth_vertices": inf.get("n"), "p95_mm": r1(mm * float(cx["p95"].max()), 2),
                      "max_mm": r1(mm * float(cx["max"][i]), 2), "frame": int(frames[i]),
                      "cloth_part": (str(vn[int(cx["arg"][i])]) if vn is not None else None)}
        rep["cloth_drift"] = cl
        hs, gains = {}, {}
        for nm, sx in (xres.get("sink") or {}).items():
            gain = sx["share"] - sx["share0"]
            i = int(np.argmax(gain))
            gains[nm] = gain
            hs[nm] = {"share_max": r1(float(gain[i]), 3), "frame": int(frames[i]),
                      "p10_mm": r1(mm * float(sx["p10"][i]), 1), "share_rest": r1(float(sx["share0"]), 3),
                      "p10_rest_mm": r1(mm * float(sx["p10_0"]), 1)}
        if hs:
            rep["hard_sink"] = hs
            rep["_sink_gain"] = gains
        st_out = {}
        for nm, ser in (xres.get("stretch") or {}).items():
            i = int(np.argmax(ser))
            st_out[nm] = {"max": r1(float(ser[i]), 2), "frame": int(frames[i])}
        if st_out:
            rep["cloth_stretch"] = st_out
            rep["_stretch_series"] = dict(xres.get("stretch") or {})
        rep["body_seam"] = body_seam(xres, rig, frames)
        if cyclic and wrap and cls in ("walk", "run", "push"):
            per = [rep["feet"][s].get("period_frames") for s in "LR" if rep["feet"][s].get("period_frames")]
            if per:
                n_loop = T - 1 if wrap == "dup" else T
                p_est = float(np.median(per))
                cyc = max(1, int(round(n_loop / max(p_est, 1e-6))))
                rep["wrap_steps"] = wrap_steps(xres, rig, wrap, int(round(n_loop / cyc)), frames)
    rep["_series"] = series
    rep["_contact"] = contact
    return rep


def fold_summary(fx, frames):
    C = fx["counts"]
    tot = C.sum(axis=(1, 2))
    i = int(np.argmax(tot))
    out = {"max": int(tot[i]), "frame": int(frames[i]),
           "at_worst": {FOLD_PARTS[j]: {"faces_turned": int(C[i, j, 0]), "edges_squeezed": int(C[i, j, 1]),
                                        "edges_stretched": int(C[i, j, 2])} for j in range(4) if C[i, j].any()},
           "frames_over_limit": int((tot > SPEC["boot_fold_count"][0]).sum()),
           "faces_turned_max": int(C[:, :, 0].sum(1).max()), "edge_ratio_min": r1(float(fx["emin"].min()), 3),
           "edge_ratio_min_frame": int(frames[int(np.argmin(fx["emin"]))]),
           "edge_ratio_max": r1(float(fx["emax"].max()), 2),
           "edge_ratio_min_by_part": {FOLD_PARTS[j]: r1(float(fx["pmin"][:, j].min()), 3) for j in range(4)
                                      if np.isfinite(fx["pmin"][:, j]).any()}}
    out["_tot"] = tot
    j_toe = FOLD_PARTS.index("toe")
    hard = [j for j in range(len(FOLD_PARTS)) if j != j_toe]
    out["_faces_hard"] = C[:, hard, 0].sum(1)
    out["_faces_toe"] = C[:, j_toe, 0]
    out["_shaft_emin"] = fx["pmin"][:, FOLD_PARTS.index("shaft")]
    out["_toe_emin"] = fx["pmin"][:, FOLD_PARTS.index("toe")]
    out["faces_turned_max_shaft_sole_body"] = int(out["_faces_hard"].max())
    out["faces_turned_max_toe"] = int(out["_faces_toe"].max())
    return out


def body_seam(xres, rig, frames):
    """The whole body at the wrap: every bone's local rotation and world head, last frame against the first."""
    L, Hd, names = xres["lrot"], xres["heads"], xres["bone_names"]
    if len(L) < 2:
        return {}
    ang = np.array([rot_angle(L[0, j].T @ L[-1, j]) for j in range(L.shape[1])])
    jmp = np.linalg.norm(Hd[-1] - Hd[0], axis=1)
    j, k = int(np.argmax(ang)), int(np.argmax(jmp))
    return {"deg": r1(float(ang[j]), 2), "bone": names[j], "mm": r1(1000 * float(jmp[k]), 2), "mm_bone": names[k],
            "bones_over_1deg": int((ang > SPEC["seam_deg"][0]).sum())}


def wrap_steps(xres, rig, wrap, P, frames):
    """Steps around a cycle's wrap against the same steps one cycle (P frames) earlier: each leg bone's and the
    Hip's local turn per frame, and each ankle's (Foot head's) speed relative to the Hip. Other bones are
    reported, not judged (their wraps are the hand system's to close)."""
    L, Hd, names = xres["lrot"], xres["heads"], xres["bone_names"]
    T = len(L)
    n = T - 1 if wrap == "dup" else T  # distinct frames in the loop
    if P is None or P < 4 or P >= n - 3:
        return {"period_frames": P, "note": "no full cycle before the wrap to compare with"}
    ix = {nm: j for j, nm in enumerate(names)}
    legs = [b for s in "LR" for b in rig.leg[s].values()] + [b for b in (rig.hip,) if b]
    legs += [nm for nm in names if any(nm.startswith(f"{s}_") for s in "LR") and
             any(w in nm for w in ("Thigh", "Calf", "Foot", "ToeBase")) and nm not in legs]
    ks = list(range(n - 3, n + 2))  # loop-frame steps k -> k+1; the step n-1 -> n is the wrap

    def rs(j, k):
        return rot_angle(L[k % n, j].T @ L[(k + 1) % n, j])
    hip_j = ix.get(rig.hip)

    def ps(j, k):
        a, b = Hd[k % n, j], Hd[(k + 1) % n, j]
        if hip_j is not None:
            a, b = a - Hd[k % n, hip_j], b - Hd[(k + 1) % n, hip_j]
        return 1000 * float(np.linalg.norm(b - a))
    fails, judged_rows, other = [], [], None
    mids = [k for k in range(P, n - 3) if k not in ks and (k + 1) % n != 0]

    def noise(fn, j, floor_):
        """The clip's own stride-to-stride variation of this step (90th percentile away from the wrap)."""
        ds = [abs(fn(j, k) - fn(j, k - P)) for k in mids]
        return max(floor_, float(np.percentile(ds, 90))) if len(ds) >= 4 else floor_
    for nm in names:
        j = ix[nm]
        judged = nm in legs
        fl_ = noise(rs, j, WRAP_MIN_DEG)
        for k in ks:
            now, before = rs(j, k), rs(j, k - P)
            ratio = now / max(before, 0.5)
            row = {"bone": nm, "what": "turn deg/frame", "step": [int(k % n), int((k + 1) % n)], "now": r1(now, 2),
                   "one_cycle_earlier": r1(before, 2), "ratio": r1(ratio, 2), "clip_variation": r1(fl_, 2)}
            bad = ratio > SPEC["wrap_step_ratio"][0] and now - before > fl_
            if judged:
                judged_rows.append((now - before > WRAP_MIN_DEG, ratio, row))
                if bad:
                    fails.append(row)
            elif bad and (other is None or ratio > other["ratio"]):
                other = row
    worst = max(judged_rows, key=lambda x: (x[0], x[1]))[2] if judged_rows else None
    for s in "LR":
        j = ix.get(rig.leg[s]["Foot"])
        if j is None:
            continue
        fl_ = noise(ps, j, WRAP_MIN_MM)
        for k in ks:
            now, before = ps(j, k), ps(j, k - P)
            ratio = now / max(before, 2.0)
            row = {"bone": f"{s} ankle", "what": "mm/frame relative to the Hip", "step": [int(k % n), int((k + 1) % n)],
                   "now": r1(now, 1), "one_cycle_earlier": r1(before, 1), "ratio": r1(ratio, 2),
                   "clip_variation": r1(fl_, 1)}
            if ratio > SPEC["wrap_step_ratio"][0] and now - before > fl_:
                fails.append(row)
    return {"period_frames": P, "loop_frames": n, "fails": fails, "worst_leg": worst, "worst_other_bone": other,
            "frame_numbers": {"first": int(frames[0]), "last": int(frames[-1])}}


def cut_spans(spans, mask):
    """Phase spans cut where `mask` (per frame: inside one of the motion JSON's sliding contacts) changes: each
    piece lies wholly inside or wholly outside a slide ("in_slide"); a cut span no longer wraps."""
    if mask is None or not np.any(mask):
        return spans
    out = []
    for sp in spans:
        ix, steps = sp["ix"], sp["steps"]
        m = np.asarray(mask, bool)[ix]
        if m.all() or not m.any():
            out.append(dict(sp, in_slide=bool(m.all())))
            continue
        k0 = 0
        for k in range(1, len(ix) + 1):
            if k == len(ix) or m[k] != m[k - 1]:
                out.append({"ix": ix[k0:k], "steps": steps[k0:k - 1], "wraps": False, "in_slide": bool(m[k0])})
                k0 = k
    return out


def analyze_foot(s, foot, S, contact, ground, floating, vs, cls, frames, fps, T, contact_all, wrap=None, hgt=None,
                 pos=None, psub=None, sub=1, slide=None):
    """One foot's phases and numbers. vs: the steady motion, (T-1, 2) m per frame (the character's travel);
    hgt: each frame's height of the lowest boot point over the surface it stands on (the floor, a raised surface
    in a climb, or the foot's own lowest level when floating); pos/psub: the boot's vertices at the frames and
    between them (--sub), for the half-frame readings. slide: per frame, inside one of the motion JSON's sliding
    contacts (a stance is cut where one starts or ends)."""
    mm = 1000.0
    vs = np.asarray(vs, float).reshape(-1, 2) if T > 1 else np.zeros((0, 2))
    if hgt is None:
        hgt = S["low"] - ground
    lev = (S["low"] - hgt) if cls == "climb" else 0.0  # a climb's heights from the surface the boot is on
    e = S["support_d"] + vs if T > 1 else np.zeros((0, 2))
    vx = float(vs[:, 0].mean()) if len(vs) else 0.0
    S["slip"] = e
    out = {"ground_mm": r1(mm * ground), "floating": bool(floating),
           "contact_pct": r1(100.0 * contact.mean()) if T else 0.0,
           "touch_pct": r1(100.0 * (hgt <= TOUCH_H).mean()) if T else 0.0}
    # scrapes: the boot touches the floor (lowest point at or below +2 mm) on a frame that isn't planted, because
    # it moves faster than a planted foot may (or is a lone frame); travel = its motion to the next frame
    slides = []
    crossings = []
    if T > 1:
        scrape = (hgt <= SLIDE_H) & ~contact
        if cls == "climb" and np.ndim(lev):
            # a boot rising through a raised surface's height (more than 5 mm below it on the frame before) comes
            # up beside the surface (the wall under a ledge), not along its top: listed, not judged as a scrape
            for i in range(1, T):
                if scrape[i] and lev[i] > 1e-6 and S["low"][i - 1] < lev[i] - 0.005:
                    scrape[i] = False
                    crossings.append({"frame": int(frames[i]), "surface_mm": r1(mm * float(lev[i])),
                                      "low_mm": r1(mm * float(S["low"][i] - lev[i])),
                                      "rose_mm": r1(mm * float(S["low"][i] - S["low"][i - 1]))})
        for a, b in runs_of(scrape):
            seg = [i for i in range(a, b + 1) if i < T - 1]
            if not seg:
                continue
            dist = float(sum(np.linalg.norm(e[i]) for i in seg))
            if b + 1 < T and contact[b + 1]:
                where = f"just before the plant at frame {int(frames[b + 1])}"
            elif a > 0 and contact[a - 1]:
                where = f"just after the lift at frame {int(frames[a - 1])}"
            elif a == 0 or b == T - 1:
                where = "at the clip's edge"
            else:
                where = "in mid-swing"
            slides.append({"frames": [int(frames[a]), int(frames[b])], "n": b - a + 1, "slide_mm": r1(mm * dist),
                           "deepest_mm": r1(mm * (S["low"] - lev)[a:b + 1].min()),
                           "speed_mps": r1(max(np.linalg.norm(e[i]) for i in seg) * fps, 2),
                           "region": S["low_region"][a + int(np.argmin(S["low"][a:b + 1]))], "where": where})
    out["slides"] = slides
    if crossings:
        out["level_crossings"] = crossings
    # hovers (standing clips): the foot hangs still just above the floor instead of standing on it, i.e. a run of
    # unplanted frames above the touch limit but below HOVER_H, at a steady height and without stepping
    hovers = []
    if cls == "standing" and T > 1:
        lows = hgt
        cand = ~contact & (lows > TOUCH_H) & (lows <= HOVER_H)
        for a, b in runs_of(cand):
            n = b - a + 1
            seg = lows[a:b + 1]
            travel = float(sum(np.linalg.norm(e[i]) for i in range(a, min(b, T - 1))))
            if n < HOVER_MIN or np.ptp(seg) > HOVER_RANGE or travel > HOVER_TRAVEL:
                continue
            hovers.append({"frames": [int(frames[a]), int(frames[b])], "n": n,
                           "low_mm": [r1(mm * seg.min()), r1(mm * seg.max())], "median_mm": r1(mm * np.median(seg)),
                           "travel_mm": r1(mm * travel)})
    out["hovers"] = hovers
    cruns = runs_of(contact)
    wrap_e = (S["wrap_d"] + vs[-1]) if T > 1 else np.zeros(2)
    half = None
    if psub is not None and pos is not None and T > 1:
        # between keys: the boot's lowest point, and the contact patch against the straight line between its
        # positions at the two keys (the patch of both keys' support), for frames planted at both ends
        lows_sub = psub[..., 2].min(axis=2)
        i_, k_ = np.unravel_index(int(np.argmin(lows_sub)), lows_sub.shape)
        dev = np.zeros((T - 1, sub - 1, 2))
        for t in range(T - 1):
            if not (contact[t] and contact[t + 1]):
                continue
            I = S["_support"][t] & S["_support"][t + 1]
            if I.sum() < 3:
                I = S["_support"][t]
            a_, b_ = pos[t][I, :2].astype(np.float64).mean(0), pos[t + 1][I, :2].astype(np.float64).mean(0)
            for k in range(sub - 1):
                al = (k + 1) / sub
                dev[t, k] = psub[t, k][I, :2].astype(np.float64).mean(0) - (a_ + (b_ - a_) * al)
        half = {"lowest_mm": r1(mm * float(lows_sub[i_, k_]), 2),
                "lowest_at_frame": r1(float(frames[i_]) + (k_ + 1) / sub, 2),
                "slide_off_line_max_mm": r1(mm * float(np.linalg.norm(dev, axis=2).max()), 2) if T > 1 else 0.0}
        planted_pairs = np.array([contact[t] and contact[t + 1] for t in range(T - 1)])
        if planted_pairs.any():
            pl = lows_sub[planted_pairs]
            half["planted_lowest_mm"] = r1(mm * float(pl.min()), 2)
        out["half_frames"] = half
    stances = []
    flat_all = []  # every must-be-flat frame of every stance, for the pooled (frame-weighted) medians
    for sp in cut_spans(phase_spans(contact, e, wrap_e, wrap), slide):
        # ix: the stance's frame indices in time order (across the loop's wrap for a cyclic clip, see wrap_mode);
        # steps: the contact patch's slip from each frame to the next. Positions k below index ix.
        ix, steps, wraps = sp["ix"], sp["steps"], sp["wraps"]
        n = len(ix)
        a, b = int(ix[0]), int(ix[-1])
        st = {"frames": [int(frames[a]), int(frames[b])], "n": n,
              "partial": bool(not wraps and (a == 0 or b == T - 1))}
        if wraps:
            st["wraps"] = True
        if sp.get("in_slide"):
            st["in_slide"] = True  # wholly inside a sliding contact (judged by the slide rules)
        st["frame_runs"] = ordered_runs(frames, ix)
        p = np.zeros((n, 2))
        if n > 1:
            p[1:] = np.cumsum(steps, axis=0)
        dist = np.linalg.norm(p, axis=1)
        st["drift_mm"] = r1(mm * dist.max())
        st["drift_end_mm"] = r1(mm * dist[-1])
        st["drift_side_mm"] = r1(mm * np.abs(p[:, 1]).max())
        st["drift_frame"] = int(frames[ix[int(np.argmax(dist))]])
        st["speed_mps"] = r1(-float(np.mean(steps[:, 0] - vx)) * fps, 3) if n > 1 else None
        if half is not None and n > 1:
            # the drift read between keys too: the straight line between the stance's key positions plus the
            # patch's slide off it
            ph = [float(np.linalg.norm(p[0]))]
            for k in range(n - 1):
                t0_, t1_ = int(ix[k]), int(ix[k + 1])
                for kk in range(sub - 1):
                    al = (kk + 1) / sub
                    q = p[k] + (p[k + 1] - p[k]) * al + (dev[t0_, kk] if t1_ == t0_ + 1 else 0.0)
                    ph.append(float(np.linalg.norm(q)))
            st["drift_half_mm"] = r1(mm * max(max(ph), float(dist.max())), 2)
        if cls in ("walk", "run", "push") and n > 2:
            # against the stance's own steady motion: a foot that only moves at another speed than the cycle's
            # scores low here, a foot that slides back and forth or speeds up scores high
            own = steps - steps.mean(0)
            po = np.zeros((n, 2))
            po[1:] = np.cumsum(own, axis=0)
            st["drift_own_mm"] = r1(mm * np.linalg.norm(po, axis=1).max())
        ma, mb = int(round(0.25 * (n - 1))), int(round(0.75 * (n - 1)))  # the middle half: strike and lift left out
        st["mid_frames"] = [int(frames[ix[ma]]), int(frames[ix[mb]])]
        st["drift_mid_mm"] = r1(mm * np.linalg.norm(p[ma:mb + 1] - p[ma], axis=1).max())
        # window that must be flat (positions in the stance)
        if cls in FLAT_WIN:
            fa, fb = FLAT_WIN[cls]
            wa, wb = int(round(fa * (n - 1))), int(round(fb * (n - 1)))
        else:
            wa = 0 if (a == 0 and not wraps) else min(2, (n - 1) // 3)
            wb = (n - 1) - (0 if (b == T - 1 and not wraps) else min(2, (n - 1) // 3))
        wb = max(wa, wb)
        w = ix[wa:wb + 1]
        st["flat_window"] = [int(frames[w[0]]), int(frames[w[-1]])]
        st["flat_window_runs"] = ordered_runs(frames, w)
        if cls == "fall":
            w = w[fall_upright(S["pitch"][w], S["roll"][w], S["shin_tilt"][w])]
        st["flat_window_n"] = int(len(w))
        flat_all.extend(int(i) for i in w)
        if len(w):
            st["pitch_med"] = r1(np.median(S["pitch"][w]))
            st["pitch_worst"] = r1(S["pitch"][w][np.argmax(np.abs(S["pitch"][w]))])
            st["roll_worst"] = r1(S["roll"][w][np.argmax(np.abs(S["roll"][w]))])
            hh, bb_ = (S["heel"] - lev)[w], (S["ball"] - lev)[w]
            st["heel_mm"] = [r1(mm * hh.min()), r1(mm * hh.max())]
            st["ball_mm"] = [r1(mm * np.nanmin(bb_)), r1(mm * np.nanmax(bb_))]
            st["toe_bone_worst"] = r1(S["toe_bone"][w][np.argmax(np.abs(S["toe_bone"][w]))])
            st["toe_mesh_med"] = r1(np.median(S["toe_mesh"][w]))
        st["deepest_mm"] = r1(mm * (S["low"] - lev)[ix].min())
        st["strike_pitch"] = r1(S["pitch"][a])
        st["strike_region"] = S["low_region"][a]
        st["strike_ahead_of_hips_mm"] = r1(mm * S["ahead_of_hips"][a]) if "ahead_of_hips" in S else None
        # a real landing (and lift-off): the foot is off the floor before (after) the stance, with only unplanted
        # frames between; a stance that goes on from a floor contact at the clip's first frame (to its last), or
        # from another stance through a slide, gets no strike (push-off) checks
        st["lands"] = leaves_floor(contact, hgt, a - 1, -1)
        st["leaves"] = leaves_floor(contact, hgt, b + 1, +1)
        flat = (np.abs(S["pitch"]) <= SPEC["flat_pitch_deg"][0]) & (S["heel"] <= 0.005) & (S["heel"] >= -0.003) & \
               (S["ball"] <= 0.005) & (S["ball"] >= -0.003)
        fl = [k for k in range(n) if flat[ix[k]]]
        st["flat_from"] = int(frames[ix[fl[0]]]) if fl else None
        st["flat_reached_frac"] = r1(fl[0] / max(1, n - 1), 2) if fl else None
        st["flat_frames"] = len(fl)
        heel_down = [k for k in range(n) if S["heel"][ix[k]] <= 0.005]
        ho = heel_down[-1] + 1 if heel_down and heel_down[-1] < n - 1 else None
        st["heel_off"] = int(frames[ix[ho]]) if ho is not None else None
        pw = ix[ho:] if ho is not None else ix[int(0.7 * (n - 1)):]
        st["pushoff_frames"] = [int(frames[pw[0]]), int(frames[pw[-1]])]
        st["pushoff_runs"] = ordered_runs(frames, pw)
        st["pushoff_toe_bone"] = r1(S["toe_bone"][pw].max())
        st["pushoff_toe_mesh"] = r1(S["toe_mesh"][pw].max())
        pwt = pw[:-1] if len(pw) > 1 else pw  # the toe-off frame itself is already lifting
        st["pushoff_toe_height_mm"] = r1(mm * np.nanmax(S["toe"][pwt])) if foot.m_toe.any() else None
        st["toe_off_region"] = S["low_region"][b]
        st["toe_off_pitch"] = r1(S["pitch"][b])
        # where the drift happens: runs of frames moving faster than MOVE_SPEED (gaps of 2 frames merged)
        mv = [k for k in range(n - 1) if np.linalg.norm(steps[k]) * fps > MOVE_SPEED]
        eps = []
        for k in mv:
            if eps and k - eps[-1][1] <= 3:
                eps[-1][1] = k
            else:
                eps.append([k, k])
        moves = []
        for k0, k1 in eps:
            seg = steps[k0:k1 + 1]
            lows = S["low"][ix[k0:k1 + 2]]
            moves.append({"frames": [int(frames[ix[k0]]), int(frames[ix[k1 + 1]])],
                          "path_mm": r1(mm * float(np.linalg.norm(seg, axis=1).sum())),
                          "net_mm": r1(mm * float(np.linalg.norm(seg.sum(0)))),
                          "low_mm": [r1(mm * lows.min()), r1(mm * lows.max())]})
        st["moves"] = sorted(moves, key=lambda m_: -m_["path_mm"])[:3]
        # turning on the floor: the boot's heading change over the stance, and while it lies flat
        yw = S["yaw"][ix]
        st["yaw_change_deg"] = r1(float(np.abs(wrap180(yw - yw[0])).max()))
        # 1.6: the turn made while the boot lies flat. A pivot frame (one end of the sole on the floor, the other
        # more than the touch band up: turning on the ball or the heel) splits the stance, and the flat frames
        # are read within each piece, so a boot that turns on its ball between two flat spells is not a flat
        # spin (1.5 read a turn's planted pivot as the flat boot turning 100 deg on the floor)
        piv = (((S["ball"][ix] <= 0.005) & (S["heel"][ix] > 0.005)) |
               ((S["heel"][ix] <= 0.005) & (S["ball"][ix] > 0.005))) & ~flat[ix]
        sp_, pv_ = None, 0.0
        k0 = 0
        while k0 < n:
            k1 = k0
            while k1 < n and not piv[k1]:
                k1 += 1
            seg = [k for k in fl if k0 <= k < k1]
            if len(seg) >= 2:
                fli = ix[seg]
                v = float(np.abs(wrap180(S["yaw"][fli] - S["yaw"][fli[0]])).max())
                sp_ = v if sp_ is None else max(sp_, v)
            k2 = k1
            while k2 < n and piv[k2]:
                k2 += 1
            if k2 > k1:
                a_ = ix[max(k1 - 1, 0)]
                b_ = ix[min(k2, n - 1)]
                pv_ = max(pv_, float(abs(wrap180(S["yaw"][b_] - S["yaw"][a_]))))
            k0 = k2
        st["pivot_turn_deg"] = r1(pv_) if pv_ > 0.0 else None
        if sp_ is not None:
            st["flat_spin_deg"] = r1(sp_)
            st["flat_spin_mm"] = r1(mm * math.radians(sp_) * foot.L / 2)
        else:
            st["flat_spin_deg"] = st["flat_spin_mm"] = None
        stances.append(st)
    out["stances"] = stances
    # swings
    swings = []
    touching = hgt <= SLIDE_H
    for sp in cut_spans(phase_spans(~contact, e, wrap_e, wrap), slide):
        if sp.get("in_slide"):
            continue  # 1.5: inside one of the motion JSON's sliding contacts (a turn's skid): not a swing
        ix, wraps = sp["ix"], sp["wraps"]
        n = len(ix)
        a, b = int(ix[0]), int(ix[-1])
        cut_a, cut_b = wraps or a > 0, wraps or b < T - 1  # the lift / the plant happens inside the clip
        complete = cut_a and cut_b
        air = np.where(~touching[ix])[0]
        if not len(air):  # it never leaves the floor: a slide (reported as a floor scrape), not a swing
            swings.append({"frames": [int(frames[a]), int(frames[b])], "n": n, "complete": complete,
                           "air_frames": None})
            continue
        # the airborne part: drop touching frames right after the lift and right before the plant
        a2 = int(air[0]) if cut_a else 0
        b2 = int(air[-1]) if cut_b else n - 1
        n2 = b2 - a2 + 1
        if complete:
            w = ix[a2 + int(round(0.2 * (n2 - 1))): b2 - int(round(0.2 * (n2 - 1))) + 1]
        else:
            w = ix[a2 + (3 if cut_a else 0): b2 - (3 if cut_b else 0) + 1]
        sw = {"frames": [int(frames[a]), int(frames[b])], "n": n, "complete": complete,
              "air_frames": [int(frames[ix[a2]]), int(frames[ix[b2]])]}
        if wraps:
            sw["wraps"] = True
            sw["frame_runs"] = ordered_runs(frames, ix)
        if len(w):
            sw["mid_frames"] = [int(frames[w[0]]), int(frames[w[-1]])]
            sw["mid_runs"] = ordered_runs(frames, w)
            tz = S["toe"][w] if foot.m_toe.any() else S["tip"][w]
            sw["toe_clear_mm"] = r1(mm * np.nanmin(tz))
            sw["toe_clear_frame"] = int(frames[w[int(np.nanargmin(tz))]])
            sw["lowest_mm"] = r1(mm * S["low"][w].min())
            sw["ankle"] = [r1(S["ankle"][w].min()), r1(S["ankle"][w].max())]
            sw["pitch"] = [r1(S["pitch"][w].min()), r1(S["pitch"][w].max())]
        swings.append(sw)
    out["swings"] = swings
    # period from complete stance starts
    starts = [frames[a] for (a, b) in cruns if a > 0]
    out["period_frames"] = r1(float(np.median(np.diff(starts))), 1) if len(starts) >= 2 else None
    # summary
    allw = [st for st in stances if st.get("flat_window_n")]
    summ = {}
    summ["contact_pct"] = out["contact_pct"]
    if allw:
        fa_ = np.array(sorted(set(flat_all)), int)  # medians over every must-be-flat frame (frame-weighted)
        summ["flat_pitch_med"] = r1(np.median(S["pitch"][fa_]))
        summ["flat_roll_med"] = r1(np.median(S["roll"][fa_]))
        summ["flat_toe_bone_med"] = r1(np.median(S["toe_bone"][fa_]))
        summ["flat_pitch_worst"] = max((st["pitch_worst"] for st in allw), key=abs)
        summ["flat_roll_worst"] = max((st["roll_worst"] for st in allw), key=abs)
        summ["flat_heel_mm"] = [min(st["heel_mm"][0] for st in allw), max(st["heel_mm"][1] for st in allw)]
        summ["flat_ball_mm"] = [min(st["ball_mm"][0] for st in allw), max(st["ball_mm"][1] for st in allw)]
        summ["flat_toe_bone_worst"] = max((st["toe_bone_worst"] for st in allw), key=abs)
        summ["flat_toe_mesh_med"] = r1(np.nanmedian(S["toe_mesh"][fa_])) if np.isfinite(S["toe_mesh"][fa_]).any() else None
    summ["pushoff_toe_bone_max"] = max((st["pushoff_toe_bone"] for st in stances), default=None)
    summ["drift_max_mm"] = max((st["drift_mm"] for st in stances), default=None)
    if half is not None:
        summ["drift_half_max_mm"] = max((st.get("drift_half_mm", 0.0) for st in stances), default=None)
        summ["half_lowest_mm"] = half["lowest_mm"]
    summ["drift_mid_max_mm"] = max((st["drift_mid_mm"] for st in stances), default=None)
    summ["deepest_mm"] = r1(mm * S["low"].min())
    summ["deepest_frame"] = int(frames[int(np.argmin(S["low"]))])
    summ["deepest_region"] = S["low_region"][int(np.argmin(S["low"]))]
    clear = [sw["toe_clear_mm"] for sw in swings if sw.get("toe_clear_mm") is not None and sw["complete"]]
    summ["swing_clear_min_mm"] = min(clear) if clear else None
    bclear = [sw["lowest_mm"] for sw in swings if sw.get("lowest_mm") is not None and sw["complete"]]
    summ["swing_boot_min_mm"] = min(bclear) if bclear else None
    summ["touch_pct"] = out["touch_pct"]
    summ["slide_max_mm"] = max((sl["slide_mm"] for sl in slides), default=None)
    summ["body_dev_max_mm"] = r1(mm * S["body_dev"].max())
    summ["body_dev_frame"] = int(frames[int(np.argmax(S["body_dev"]))])
    summ["body_nonrigid_max_mm"] = r1(mm * S["body_nonrigid"].max())
    summ["body_strain_max_pct"] = r1(S["body_strain"].max())
    summ["toe_cap_off_toebase_max_mm"] = r1(mm * S["cap_dev"].max())
    summ["toe_bone_range"] = [r1(S["toe_bone"].min()), r1(S["toe_bone"].max())]
    summ["toe_mesh_range"] = [r1(S["toe_mesh"].min()), r1(S["toe_mesh"].max())]
    bent = ((S["knee_flex"] >= 10.0) & (np.abs(S["pitch"]) <= HEADING_OK) & (np.abs(S["roll"]) <= HEADING_OK)
            & (S["knee_tilt"] <= KNEE_PLANE_OK))
    summ["knee_flex_min"] = r1(S["knee_flex"].min())
    summ["knee_flex_min_frame"] = int(frames[int(np.argmin(S["knee_flex"]))])
    summ["knee_side_worst"] = r1(S["knee_side"][np.argmax(np.abs(S["knee_side"]))])
    summ["knee_foot_worst"] = r1(S["knee_foot"][bent][np.argmax(np.abs(S["knee_foot"][bent]))]) if bent.any() else None
    summ["knee_foot_med"] = r1(np.median(S["knee_foot"]))
    g = (S["knee_flex"] >= 30.0) & np.isfinite(S["knee_geo_foot"])  # the joints' bend direction is clear here
    gh = (g & (np.abs(S["pitch"]) <= HEADING_OK) & (np.abs(S["roll"]) <= HEADING_OK)  # and the boot's heading counts
          & (S["knee_tilt"] <= KNEE_PLANE_OK))
    summ["knee_geo_foot_worst"] = r1(S["knee_geo_foot"][gh][np.argmax(np.abs(S["knee_geo_foot"][gh]))]) if gh.any() else None
    summ["knee_hinge_vs_geo_max"] = r1(np.abs(wrap180(S["knee_yaw"][g] - S["knee_geo_yaw"][g])).max()) if g.any() else None
    # bend band at the strongest toe bend of the clip, from the motion
    out["summary"] = summ
    out["_pops"] = pops(S, contact, fps)
    return out


def slide_readings(S, runs, frames, hip_z, fps, own_h=None, other_h=None, other_planted=None):
    """The motion JSON's sliding contacts of one foot: the contact patch's travel from the frame before each
    to its last frame, and the part of it made while the hips still stand (above SLIDE_HIP_FRAC of their highest
    so far, from the clip's first frame). 1.6: and the part made while the boot bears weight (bearing_*): on its
    floor (its lowest point within CONTACT_H) on both frames of the move while the other boot is off its floor
    (it bears the whole weight) or on it but not planted (both boots slide); a boot that slides beside a planted
    one is not counted (the weight can stand on the planted boot). Moves are in the world (the patch's slip plus
    the clip's travel), so a turn whose glide is root motion reads its boots as they move over the floor."""
    out = []
    if not runs or "slip" not in S:
        return out
    e = np.asarray(S["slip"], float)
    fnum = np.asarray(frames, int)
    hmax = np.maximum.accumulate(hip_z) if hip_z is not None else None
    for r0_, r1_ in runs:
        ii = np.where((fnum >= r0_) & (fnum <= r1_))[0]
        if not len(ii):
            continue
        a, b = max(0, int(ii[0]) - 1), int(ii[-1])
        tot, up, up_f = 0.0, 0.0, []
        bear, bear_f, bear_v = 0.0, [], 0.0
        for i in range(a, min(b, len(e))):
            d = float(np.linalg.norm(e[i]))
            tot += d
            if hmax is not None and hip_z[i + 1] >= SLIDE_HIP_FRAC * hmax[i + 1]:
                up += d
                up_f.append(int(i + 1))
            if own_h is not None and other_h is not None:
                on = own_h[i] <= CONTACT_H and own_h[i + 1] <= CONTACT_H
                o_off = other_h[i + 1] > CONTACT_H
                o_free = other_planted is None or not other_planted[i + 1]
                if on and (o_off or o_free):
                    bear += d
                    bear_f.append(int(i + 1))
                    bear_v = max(bear_v, d * fps)
        rec = {"frames": [int(r0_), int(r1_)], "travel_mm": r1(1000.0 * tot),
               "upright_travel_mm": r1(1000.0 * up),
               "upright_frames": frame_runs(frames, np.array(up_f, int)) if up_f else [],
               "speed_max_mps": r1(max((float(np.linalg.norm(e[i])) * fps for i in range(a, min(b, len(e)))),
                                       default=0.0), 2)}
        if own_h is not None and other_h is not None:
            rec["bearing_travel_mm"] = r1(1000.0 * bear)
            rec["bearing_speed_max_mps"] = r1(bear_v, 2)
            rec["bearing_frames"] = frame_runs(frames, np.array(bear_f, int)) if bear_f else []
        out.append(rec)
    return out


def corrected_source_centres(src_c, src_f, Mb, planted):
    """1.6: the source clip's boot centres with the source's constant foot rotation removed, as feet.py reads the
    source (a Tripo bind puts the planted boot about 28 deg toe up and 15 deg onto its edge; the build's boot is the
    source corrected by that constant turn). The turn K (in the Foot bone's own frame) is the mean of the build's
    Foot rotation against the source's over the build's planted frames (the build stands where the corrected
    source does); each frame's source centre is turned about the source's ankle by R_s K^-1 R_s^-1. Read against
    the raw boot, a takeoff whose boot pitched 21 deg in a frame moved the source's centre 23.6 mm against the
    corrected boot's 35.4, so a build that copied the corrected source read 1.5x the source's speed. Returns
    (centres, K's angle in degrees), or (src_c, None) with fewer than 3 planted frames."""
    Rs, As = src_f
    T = len(src_c)
    idx = [t for t in range(T) if planted[t]]
    if len(idx) < 3 or len(Rs) != T:
        return src_c, None
    Msum = np.zeros((3, 3))
    for t in idx:
        Rb = Mb[t][:3, :3] / np.maximum(np.linalg.norm(Mb[t][:3, :3], axis=0), 1e-12)
        Msum += Rb.T @ Rs[t]
    U, _, Vt = np.linalg.svd(Msum)
    if np.linalg.det(U @ Vt) < 0:
        U[:, -1] *= -1.0
    K = U @ Vt
    out = np.empty_like(np.asarray(src_c, float))
    for t in range(T):
        Q = Rs[t] @ K.T @ Rs[t].T
        out[t] = As[t] + Q @ (np.asarray(src_c[t], float) - As[t])
    ang = math.degrees(math.acos(max(-1.0, min(1.0, (float(np.trace(K)) - 1.0) / 2.0))))
    return out, ang


def _speeds(P, src_c, fps, travel=None):
    """Boot-centre speed into each frame (m/s, index t = the move from t - 1; t = 0 is 0), of the build and of the
    source clip's same boot. travel: the clip's root motion from each frame to the next ((T-1, 2) m), added to the
    build's moves (1.6: a turn whose glide is root motion is read in the world, as the source clip is, with no
    root motion of its own)"""
    c = np.asarray(P, float).mean(axis=1)
    d = np.diff(c, axis=0)
    if travel is not None and len(travel) == len(d):
        d = d.copy()
        d[:, :2] += np.asarray(travel, float)
    vb = np.r_[0.0, np.linalg.norm(d, axis=1) * fps]
    vs = np.r_[0.0, np.linalg.norm(np.diff(np.asarray(src_c, float), axis=0), axis=1) * fps]
    return vb, vs


def fast_near_floor(P, src_c, planted, hts, slide, frames, fps, cls, travel=None):
    """1.5: a boot off its contact near the floor moving faster than the same boot in the source clip (review-3
    ground-20: a fall's boots closed a 175-192 mm gap to the source's at twice its speed 4-30 mm above the floor,
    and no rule saw it). Read per frame, on the move from the frame before, where the boot is not planted, not in a
    sliding contact of the motion JSON (those follow the source and are read by slide_vs_source) and its lowest
    point is within FAST_FLOOR_H of its floor; flagged where the boot centre is over the limit's times the
    source's speed and FAST_MIN_EXCESS faster. None without a source clip, and in a climb (its travel is root
    motion, so its boots are not where the source's are). travel: a turn's root motion (the motion JSON's curve):
    the build's boots are read in the world (1.6)."""
    T = len(frames)
    if src_c is None or cls == "climb" or T < 2 or len(src_c) != T:
        return None
    vb, vs = _speeds(P, src_c, fps, travel)
    h = np.asarray(hts, float)
    lim = SPEC["fast_near_floor_x"][0]
    read = (~np.asarray(planted, bool)) & (h < FAST_FLOOR_H)
    if slide is not None:
        read &= ~np.asarray(slide, bool)
    read[0] = False
    bad = read & (vb > lim * vs) & (vb - vs > FAST_MIN_EXCESS)
    runs = []
    ii = np.where(bad)[0].tolist()
    groups = []
    for i in ii:
        if groups and i == groups[-1][-1] + 1:
            groups[-1].append(i)
        else:
            groups.append([i])
    for g in groups:
        x = vb[g] / np.maximum(vs[g], 1e-9)
        j = g[int(np.argmax(x))]
        runs.append({"frames": [int(frames[g[0]]), int(frames[g[-1]])], "n": len(g),
                     "speed_x_max": r1(float(vb[j] / max(vs[j], 1e-9)), 2), "frame": int(frames[j]),
                     "speed_mps": r1(float(vb[j]), 3), "source_mps": r1(float(vs[j]), 3),
                     "low_mm": r1(1000.0 * float(h[j]), 1),
                     "per_frame": [[int(frames[i]), r1(1000.0 * float(vb[i]) / fps, 1), r1(1000.0 * float(vs[i]) / fps, 1),
                                    r1(1000.0 * float(h[i]), 1)] for i in g]})
    return {"limit_x": lim, "min_excess_mps": FAST_MIN_EXCESS, "floor_band_mm": r1(1000.0 * FAST_FLOOR_H, 1),
            "frames_read": int(read.sum()), "runs": runs,
            "per_frame_note": "per_frame rows: frame, boot-centre move into it (mm), the source's (mm), lowest point (mm)"}


def slide_vs_source(slides, P, src_c, frames, fps, travel=None):
    """1.5: each sliding contact's boot-centre speed against the source clip's same boot (read, not judged): the
    largest ratio where the boot moves faster than 0.1 m/s, its frame and both speeds."""
    if not slides or src_c is None or len(src_c) != len(frames):
        return
    vb, vs = _speeds(P, src_c, fps, travel)
    fnum = np.asarray(frames, int)
    for sc in slides:
        ii = np.where((fnum >= sc["frames"][0]) & (fnum <= sc["frames"][1]))[0]
        ii = [i for i in ii.tolist() if i > 0 and vb[i] > 0.1]
        if not ii:
            sc["speed_x_source_max"] = None
            continue
        x = [vb[i] / max(vs[i], 1e-9) for i in ii]
        j = ii[int(np.argmax(x))]
        sc["speed_x_source_max"] = r1(float(max(x)), 2)
        sc["speed_x_source_frame"] = int(frames[j])
        sc["speed_x_source_mps"] = [r1(float(vb[j]), 3), r1(float(vs[j]), 3)]


def knee_whip(knee, hip, knee_s, hip_s, frames):
    """1.7 (review-5 gait-r5-1): the knee's speed against the hip (the knee's position minus the Hip joint's, so a
    clip's travel cancels), per frame, against the source clip's same knee: read where the source's knee moves more
    than KNEE_WHIP_SRC_MM a frame; the largest ratio, its frame and both speeds, and every run of frames over the
    limit (the lead's kneewhip.py: a turn's L knee whipped 109 mm a frame against the source's 49). None where the
    source's knee never moves that fast."""
    kb = (np.asarray(knee, float) - np.asarray(hip, float)) * 1000.0
    ks = (np.asarray(knee_s, float) - np.asarray(hip_s, float)) * 1000.0
    vb = np.r_[0.0, np.linalg.norm(np.diff(kb, axis=0), axis=1)]
    vs1 = np.r_[0.0, np.linalg.norm(np.diff(ks, axis=0), axis=1)]
    # 1.8 (review-6 gait-r6-10): against the source's largest speed within KNEE_WHIP_WINDOW frames either side (frame
    # 0 has no speed and is left out of the window)
    w = int(KNEE_WHIP_WINDOW)
    vs = vs1.copy()
    for i in range(1, len(vs1)):
        vs[i] = vs1[max(1, i - w):i + w + 1].max()
    read = vs1 > KNEE_WHIP_SRC_MM  # the frames 1.7 read (the source's knee itself moving that fast)
    read[0] = False
    if not read.any():
        return None
    x = np.where(read, vb / np.maximum(vs, 1e-9), 0.0)
    x1 = np.where(read, vb / np.maximum(vs1, 1e-9), 0.0)
    j = int(np.argmax(x))
    lim = SPEC["knee_whip_x"][0]
    bad = np.where(x > lim)[0].tolist()
    runs = []
    for i in bad:
        if runs and i == runs[-1][-1] + 1:
            runs[-1].append(i)
        else:
            runs.append([i])
    return {"worst_x": r1(float(x[j]), 2), "frame": int(frames[j]), "build_mm": r1(float(vb[j]), 1),
            "source_mm": r1(float(vs[j]), 1), "source_frame_mm": r1(float(vs1[j]), 1),
            "frame_x": r1(float(x1[j]), 2), "worst_frame_x": r1(float(x1.max()), 2), "window": w,
            "peak_mm": r1(float(vb.max()), 1), "source_peak_mm": r1(float(vs1.max()), 1),
            "peak_x": r1(float(vb.max() / max(vs1.max(), 1e-9)), 2),
            "frames_read": int(read.sum()), "source_floor_mm": KNEE_WHIP_SRC_MM,
            "runs": [{"frames": [int(frames[g[0]]), int(frames[g[-1]])], "worst_x": r1(float(x[g].max()), 2),
                      "frame": int(frames[g[int(np.argmax(x[g]))]]),
                      "frame_x": r1(float(x1[g[int(np.argmax(x[g]))]]), 2)} for g in runs]}


def landing_speeds(low, low_s, planted, frames):
    """1.7 (review-5 ground-r5-1): each contact's lowest point coming down into its first frame (mm a frame, the move
    from the frame before) against the source clip's boot (its own lowest point, uncorrected: the source's height
    is off by its boot's own lift, the speed is not). Read for every contact that starts after the clip's first
    frame."""
    low = np.asarray(low, float)
    low_s = np.asarray(low_s, float)
    c = np.asarray(planted, bool)
    out = []
    for i in range(1, len(c)):
        if c[i] and not c[i - 1]:
            vb = 1000.0 * (low[i - 1] - low[i])
            vs = 1000.0 * (low_s[i - 1] - low_s[i])
            out.append({"frame": int(frames[i]), "down_mm": r1(vb, 1), "source_down_mm": r1(vs, 1),
                        "x": (r1(vb / vs, 2) if vs > 1.0 else None),
                        "before_mm": [r1(1000.0 * (low[k - 1] - low[k]), 1) for k in range(max(1, i - 2), i + 1)],
                        "source_before_mm": [r1(1000.0 * (low_s[k - 1] - low_s[k]), 1) for k in range(max(1, i - 2), i + 1)]})
    return out


def swing_heading(yaw, planted, frames):
    """1.7 (review-5 integ-r5-8): in a turn, each swing's boot heading should move one way, from its lift-off heading
    toward its landing heading: the largest turn back against that way (degrees) per swing of 3 frames or more. The
    caller reads it on the sole's heading and on the ankle-to-ball-joint line's, and keeps the larger."""
    y = np.unwrap(np.radians(np.asarray(yaw, float)))
    c = np.asarray(planted, bool)
    out = []
    i = 0
    T = len(c)
    while i < T:
        if c[i]:
            i += 1
            continue
        j = i
        while j + 1 < T and not c[j + 1]:
            j += 1
        a, b = max(0, i - 1), min(T - 1, j + 1)
        if j - i + 1 >= 3:
            seg = np.degrees(y[a:b + 1])
            d = 1.0 if seg[-1] >= seg[0] else -1.0
            best, rev, at = seg[0], 0.0, a
            for k, v in enumerate(seg):
                if d * (v - best) > 0:
                    best = v
                if d * (best - v) > rev:
                    rev, at = d * (best - v), a + k
            out.append({"frames": [int(frames[i]), int(frames[j])], "turn_deg": r1(float(seg[-1] - seg[0]), 1),
                        "reversal_deg": r1(float(rev), 1), "frame": int(frames[at])})
        i = j + 1
    return out


def pops(S, contact, fps):
    """Jolts: second differences far above the clip's own norm (foot path, foot pitch, knee)."""
    T = len(S["low"])
    res = {}
    if T < 5:
        return res
    for key, x, scale in (("foot_path_mps2", S["foot_head"], fps * fps), ("pitch_dps2", S["pitch"], fps * fps),
                          ("knee_dps2", S["knee_flex"], fps * fps)):
        x = np.asarray(x, float)
        a = x[2:] - 2 * x[1:-1] + x[:-2]
        a = np.linalg.norm(a, axis=1) if a.ndim == 2 else np.abs(a)
        a = a * scale
        med = float(np.median(a)) or 1e-9
        res[key] = {"max": r1(a.max(), 2), "median": r1(med, 2), "max_frame_index": int(np.argmax(a) + 1),
                    "ratio": r1(a.max() / med, 1), "a": a}
    return res


def _cubic_gap(a2, a1, x, b1, b2):
    """Distance of x from the cubic through the two frames before it and the two after it (per point). Zero for
    any motion that is a cubic in time, so fast but smooth motion scores near 0 and a jump scores its size."""
    return np.linalg.norm(x - (-a2 + 4.0 * a1 + 4.0 * b1 - b2) / 6.0, axis=-1)


def seam_check(pos, mats, rig, rest_inv):
    """The loop seam, over the boots' vertices and the leg bones (heads and rotations). A glTF engine loops a
    clip by wrapping its time, so the clip is seamless only when its last frame repeats its first (the spec's
    "first and last frames match"): `mm` and `deg` are that jump. `pop_mm` is how much of it exceeds 1.5 of
    the point's own frame steps beside the seam (a jump in space, not just a step of time); `smooth_mm` is how
    far the first frame strays from a cubic through the two frames on each side of the wrap, against the same
    measure at every inner frame (`inner_smooth_max_mm`); `open_loop_mm` is that measure when the last frame is
    read as one step before the first (an engine that drops nothing at the wrap would show a skipped step).
    All in world space, the hips and the root bone included: an engine that loops the clip in place wraps them
    too (a clip whose hips end higher, as a climb's, does not loop in place)."""
    out = {}
    T = pos["L"].shape[0]
    if T < 6:
        return out
    hip = mats[rig.hip][:, :3, 3] if rig.hip else np.zeros((T, 3))
    travel = float(np.linalg.norm(hip[-1] - hip[0]))
    rel = False
    bones = list(rig.bones)
    X = np.concatenate([pos["L"].astype(np.float64), pos["R"].astype(np.float64)] +
                       [mats[b][:, None, :3, 3] for b in bones], axis=1)
    jump = np.linalg.norm(X[-1] - X[0], axis=1)
    step = np.maximum(np.linalg.norm(X[-1] - X[-2], axis=1), np.linalg.norm(X[1] - X[0], axis=1))
    pop = np.maximum(0.0, jump - 1.5 * step)
    closed = _cubic_gap(X[-3], X[-2], X[0], X[1], X[2])
    open_ = np.maximum(_cubic_gap(X[-2], X[-1], X[0], X[1], X[2]), _cubic_gap(X[-3], X[-2], X[-1], X[0], X[1]))
    inner = np.array([_cubic_gap(X[t - 2], X[t - 1], X[t], X[t + 1], X[t + 2]).max() for t in range(2, T - 2)])
    Rh = [ortho(mats[rig.hip][i][:3, :3]) if (rel and rig.hip) else np.eye(3) for i in (0, -1)]
    ang = 0.0
    for b in bones:
        if rel and b == rig.hip:
            continue
        R0 = Rh[0].T @ ortho(mats[b][0][:3, :3])
        R1 = Rh[1].T @ ortho(mats[b][-1][:3, :3])
        ang = max(ang, rot_angle(R1.T @ R0))
    lim_mm, lim_deg = SPEC["seam_mm"][0] / 1000.0, SPEC["seam_deg"][0]
    inner_max = float(inner.max()) if len(inner) else 0.0
    if jump.max() <= lim_mm and ang <= lim_deg:
        verdict = "seamless" if closed.max() <= max(lim_mm, 1.5 * inner_max) else "end frames match, motion bends at the wrap"
    elif open_.max() <= max(lim_mm, 1.5 * inner_max):
        verdict = "one step short: the last frame is a step before the first, so the wrap skips a step"
    elif pop.max() > max(lim_mm, 0.5 * jump.max()):  # most of the jump is more than the motion's own steps
        verdict = "pop: the pose jumps at the wrap"
    else:
        verdict = "mismatch: the end frames differ by about a step of motion"
    # where in the second half of the clip the pose comes closest to the first frame (a place to cut the loop)
    ks = list(range(max(3, T // 2), T))
    ek = [float(np.linalg.norm(X[k] - X[0], axis=1).max()) for k in ks]
    kb = int(np.argmin(ek))
    out = {"convention": "glTF loop: the last frame should repeat the first (world space, hips and root included)",
           "mm": r1(1000 * jump.max(), 2),
           "deg": r1(ang, 2), "pop_mm": r1(1000 * pop.max(), 2), "smooth_mm": r1(1000 * closed.max(), 2),
           "open_loop_mm": r1(1000 * open_.max(), 2), "inner_smooth_max_mm": r1(1000 * inner_max, 2),
           "inner_smooth_p95_mm": r1(1000 * float(np.percentile(inner, 95)), 2) if len(inner) else None,
           "verdict": verdict, "worst_point": seam_point_name(int(np.argmax(jump)), pos, bones),
           "closest_to_first_index": ks[kb], "closest_to_first_mm": r1(1000 * ek[kb], 2),
           "hips_net_travel_mm": r1(1000 * travel)}
    return out


def seam_point_name(k, pos, bones):
    nl, nr = pos["L"].shape[1], pos["R"].shape[1]
    if k < nl:
        return "L boot"
    if k < nl + nr:
        return "R boot"
    return bones[k - nl - nr]


def bend_band(foot, pos_t, mats_t, rest_inv):
    """Where the toe cap bends at one frame: boot vertices more than 1 mm from both the Foot's and the
    ToeBase's rigid motion, as a range along the boot (mm from the crease, + towards the toe)."""
    P = pos_t.astype(np.float64)
    Af = mats_t[foot.bn["Foot"]] @ rest_inv[foot.bn["Foot"]]
    At = mats_t[foot.bn["ToeBase"]] @ rest_inv[foot.bn["ToeBase"]]
    ef = np.linalg.norm(P - (foot.P0 @ Af[:3, :3].T + Af[:3, 3]), axis=1)
    et = np.linalg.norm(P - (foot.P0 @ At[:3, :3].T + At[:3, 3]), axis=1)
    bending = (ef > 0.001) & (et > 0.001)
    if not bending.any():
        return None
    ub = foot.u[bending] - foot.uc
    return {"from_mm": r1(1000 * np.percentile(ub, 5)), "to_mm": r1(1000 * np.percentile(ub, 95)),
            "width_mm": r1(1000 * (np.percentile(ub, 95) - np.percentile(ub, 5))),
            "vertices_pct": r1(100 * bending.mean())}


# ----------------------------------------------------------------------------------------------- the API
def measure(arm, height=None, actions=None, parts=None, classes=None, cyclic=(), not_cyclic=(), part_roles=None,
            hard_scope="all", log=print, motion=None, sub=1):
    """Measure every (or the named) action of `arm` in the current scene, at final size `height` (metres; None
    keeps the armature's current scale). motion: feet.py's motion JSON (a dict or a path) for loops, classes,
    travel and surfaces; sub: also sample sub - 1 points between keys. Returns the report dict (JSON-safe once
    strip_private() is applied). The armature's scale, action and frame are restored afterwards."""
    if isinstance(motion, str):
        motion = load_motion(motion)
    mrecs = (motion or {}).get("actions") or {}
    scene = bpy.context.scene
    fps = scene.render.fps / (scene.render.fps_base or 1.0)
    meshes = skinned_meshes(arm)
    if not meshes:
        raise SystemExit("foot_check: no mesh is skinned to the armature")
    rig = Rig(arm)
    old_scale = tuple(arm.scale)
    P0 = rest_positions(arm, meshes)
    h_now = float(P0[:, 2].max() - P0[:, 2].min())
    k = (height / h_now) if height else 1.0
    try:
        if abs(k - 1.0) > 1e-9:
            arm.scale = [x * k for x in old_scale]
            bpy.context.view_layer.update()
            P0 = rest_positions(arm, meshes)
        H = float(P0[:, 2].max() - P0[:, 2].min())
        W, counts, sums = weight_table(arm, meshes)
        rest_inv = {b: np.linalg.inv(bone_rest_world(arm, b)) for b in rig.bones}
        mw = arm.matrix_world
        ymid = 0.5 * (np.array(mw @ arm.data.bones[rig.leg["L"]["Foot"]].head_local)[1] +
                      np.array(mw @ arm.data.bones[rig.leg["R"]["Foot"]].head_local)[1])
        pmap_roles = None
        if parts:
            P0raw = P0 / (k * old_scale[0]) if old_scale[0] else P0
            pmap = parts if isinstance(parts, dict) and "parts" in parts else load_part_map(parts, P0raw, meshes, log)
            pmap_roles = resolve_part_roles(pmap, P0, ymid, part_roles)
        feet = {s: Foot(s, arm, rig, P0, W, H, ymid, pmap_roles) for s in "LR"}
        E = edges_of(meshes)
        knees = {s: KneeRest(arm, rig, s) for s in "LR"}
        edges = {}
        for s in "LR":
            f = feet[s]
            loc = -np.ones(len(P0), np.int64)
            body_global = f.idx[f.m_body]
            loc[f.idx] = np.arange(len(f.idx))
            inb = np.zeros(len(P0), bool)
            inb[body_global] = True
            ok = inb[E[:, 0]] & inb[E[:, 1]]
            edges[s] = loc[E[ok]]
        hard_parts = {}
        if pmap_roles:  # hard parts (all, or with hard_scope "legs" those below the knees): each piece rigid on its main bone
            knee_z = max(float(np.array(mw @ arm.data.bones[rig.leg[s_]["Calf"]].head_local)[2]) for s_ in "LR")
            if hard_scope == "all":
                knee_z = float("inf")
            for nm, p in pmap_roles.items():
                if p["role"] != "hard":
                    continue
                pieces = [c for c in pieces_of(p["idx"], E, P0) if len(c) >= 4 and P0[c, 2].mean() < knee_z]
                for k_, c in enumerate(pieces):
                    tot = {}
                    for i in c:
                        for b, w in W[i].items():
                            tot[b] = tot.get(b, 0.0) + w
                    bone = max(tot, key=tot.get) if tot else rig.hip
                    hard_parts[nm if len(pieces) == 1 else f"{nm}#{k_ + 1}"] = {
                        "idx": c, "P0": P0[c], "bone": bone, "rest_inv": np.linalg.inv(bone_rest_world(arm, bone))}
        # boot folds and cloth trackers
        TR = tris_of(meshes)
        folds = {}
        for s in "LR":
            fs = fold_set(feet[s], pmap_roles, P0, W, E, TR, s)
            if fs is not None and len(fs["tris"]):
                folds[s] = fs
        trackers, cloth_info, sinks = {}, {}, {}
        if pmap_roles:
            vname = np.array([""] * len(P0), dtype=object)
            cloth = np.zeros(len(P0), bool)
            for nm, p in pmap_roles.items():
                vname[p["idx"]] = nm
                if p["role"] not in CLOTH_EXCLUDE:
                    cloth[p["idx"]] = True
            for nm, hp in hard_parts.items():
                sl = SEAMS.get(nm.split("#")[0])
                tr = make_tracker(hp["idx"], cloth & np.isin(vname, sl) if sl is not None else cloth, P0, TR)
                if tr:
                    tr.update(kind="hard", bone=hp["bone"])
                    trackers[nm] = tr
                    cloth_info[nm] = {"kind": "hard", "bone": hp["bone"], "n": int(len(tr["c"])), "names": vname[tr["c"]]}
            for s in "LR":
                bidx = np.concatenate([p["idx"] for p in pmap_roles.values()
                                       if p["side"] == s and p["role"] in ("boot", "sole", "toe_cap", "shaft")]
                                      or [np.zeros(0, np.int64)])
                if not len(bidx):
                    continue
                tr = make_tracker(bidx, cloth, P0, TR)
                if not tr:
                    continue
                bl = sorted({b for t3 in tr["t"] for i in t3 for b in W[int(i)]})
                Wa = np.zeros((len(tr["c"]), len(bl)))
                for r_, (t3, bc) in enumerate(zip(tr["t"], tr["bc"])):
                    for i, wgt in zip(t3, bc):
                        for b, w in W[int(i)].items():
                            Wa[r_, bl.index(b)] += wgt * w
                tr.update(kind="boot", bones=bl, Wa=Wa)
                trackers[f"{s}_boot"] = tr
                cloth_info[f"{s}_boot"] = {"kind": "boot", "bone": None, "n": int(len(tr["c"])), "names": vname[tr["c"]]}
            for nm, hp in hard_parts.items():  # hard_sink: all the cloth around it, whatever its "seam" list says
                sk = make_sink(hp["idx"], cloth, P0, TR)
                if sk:
                    sinks[nm] = sk
        need = set()
        for fs in folds.values():
            need |= set(fs["bones"])
        for tr in trackers.values():
            need |= set(tr.get("bones") or [tr.get("bone")])
        need.discard(None)
        stretch = stretch_sets(hard_parts, pmap_roles, P0, E) if pmap_roles else {}
        extra = {"stretch": stretch, "folds": folds, "trackers": trackers, "sinks": sinks, "bones_needed": sorted(need),
                 "rest_inv_all": {b: np.linalg.inv(bone_rest_world(arm, b)) for b in need}}
        acts = armature_actions(arm)
        if actions:
            byname = {a.name: a for a in acts}
            missing = [n for n in actions if n not in byname]
            if missing:
                log(f"foot_check: no action named {missing}; the file has {sorted(byname)}")
            acts = [byname[n] for n in actions if n in byname]
        pm_path = (pmap or {}).get("path") or (pmap or {}).get("source") if pmap_roles else None
        src_stretch, src_sink = source_stretch(stretch, P0, repo_root(pm_path) if pm_path else None,
                                               [a.name for a in acts], arm, sinks, {s: feet[s].idx for s in "LR"})
        rep = {"tool": "foot_check", "version": TOOL_VERSION, "height_m": r1(H, 4), "scale_applied": r1(k, 5),
               "armature_scale": r1(arm.scale[0], 5), "fps": fps, "rig": {"version": rig.version, "bones": rig.n_bones,
               "root": rig.root, "hip": rig.hip},
               "mesh_vertices": int(len(P0)), "rest_lowest_mm": r1(1000 * P0[:, 2].min(), 2),
               "weights": {"max_influences": int(counts.max()), "verts_over_4": int((counts > 4).sum()),
                           "worst_sum_error": r1(float(np.abs(sums[counts > 0] - 1).max()), 5),
                           "unweighted_verts": int((counts == 0).sum())},
               "feet": {s: feet[s].info(H) for s in "LR"},
               "knees_rest": {s: {"flex": r1(knees[s].flex0), "facing_deg": r1(knees[s].yaw0),
                                  "vs_boot_deg": r1(wrap180(knees[s].yaw0 - feet[s].yaw0))} for s in "LR"},
               "parts": ({"source": pmap["source"], "roles": {nm: [p["role"], p["side"], int(len(p["idx"]))]
                          for nm, p in pmap_roles.items()}} if pmap_roles else None),
               "motion_json": ({"version": (motion or {}).get("version"), "feet_version": (motion or {}).get("feet_version"),
                                "actions": len(mrecs)} if motion else None),
               "folds": {s: {"from": fs["src"], "welded_vertices": fs["welds"], "edges": fs["n_edges"],
                             "faces": fs["n_tris"], "bones": fs["bones"]} for s, fs in folds.items()},
               "cloth_trackers": {nm: {k: v for k, v in ci.items() if k != "names"} for nm, ci in cloth_info.items()},
               "hard_scope": hard_scope, "sub": int(sub or 1),
               "spec_limits": {k_: {"limit": v[0], "source": v[1], "spec_words": SPEC_NOTES.get(k_)} for k_, v in SPEC.items()},
               "actions": {}}
        rep["source_clips"] = {n: os.path.relpath(q, repo_root(q)) if repo_root(q) else q for n, q in SRC_USED.items()}
        for act in acts:
            t0 = time.time()
            mrec = mrecs.get(act.name) if motion else None
            mcls = motion_class(mrec)
            cls = classes[act.name] if (classes and act.name in classes) else (mcls or action_class(act.name, classes))
            cyc, why = action_cyclic(act.name, cls, cyclic, not_cyclic)
            mc = motion_cyclic(mrec)
            if mc is not None and act.name not in cyclic and act.name not in not_cyclic:
                cyc, why = mc
            frames, pos, mats, hard, hard_dev, xres = sample_action(arm, meshes, rig, feet, act, hard_parts, extra, sub)
            ar = analyze_action(act.name, cls, cyc, why, frames, fps, feet, pos, mats, rest_inv, knees, rig, hard,
                                hard_dev, hard_parts, edges, mrec, xres, H, cloth_info)
            ar["_src_stretch"] = (src_stretch or {}).get(act.name)
            sink_limits(ar, (src_sink or {}).get(act.name) or {}, frames)
            if motion and mrec is None:
                ar["motion_json"] = None
                ar["motion_json_missing"] = True
            for s in "LR":
                S = ar["_series"][s]
                i = int(np.argmax(np.abs(S["toe_bone"])))
                bb = bend_band(feet[s], pos[s][i], {b: mats[b][i] for b in mats}, rest_inv)
                ar["feet"][s]["summary"]["bend_at_strongest_toe"] = {"frame": int(frames[i]),
                                                                     "toe_bone": r1(S["toe_bone"][i]), "band": bb}
            ar["_frames"] = frames
            rep["actions"][act.name] = ar
            log(f"  {act.name:22s} {cls:9s} frames {frames[0]}-{frames[-1]} ({len(frames)}) in {time.time() - t0:.1f}s")
        rep["_ctx"] = {"feet": feet, "rig": rig, "meshes": meshes, "rest_inv": rest_inv, "fps": fps, "H": H,
                       "P0": P0, "ymid": float(ymid)}
        return rep
    finally:
        if abs(k - 1.0) > 1e-9 and not getattr(measure, "keep_scale", False):
            arm.scale = old_scale
            bpy.context.view_layer.update()


def series_json(S, contact, frames):
    keys = ("pitch", "roll", "yaw", "pitch_toe", "toe_mesh", "toe_bone", "ankle", "knee_flex", "knee_side",
            "knee_yaw", "knee_foot", "knee_tilt", "knee_geo_yaw", "knee_geo_foot", "shin_tilt")
    keys += tuple(k for k in ("ankle_roll", "toe_yaw", "toe_roll") if k in S)
    mmkeys = ("low", "heel", "ball", "toe", "tip", "body_dev", "body_dev95", "body_nonrigid", "cap_dev")
    out = {"frame": [int(f) for f in frames], "contact": [int(c) for c in contact], "low_region": S["low_region"]}
    for k in keys:
        out[k] = [r1(x) for x in S[k]]
    for k in mmkeys + (("ahead_of_hips",) if "ahead_of_hips" in S else ()):
        out[k + "_mm"] = [r1(1000 * x) for x in S[k]]
    out["body_strain_pct"] = [r1(x) for x in S["body_strain"]]
    if "slip" in S:  # contact-patch motion to the next frame, minus the steady motion (mm)
        out["slip_x_mm"] = [r1(1000 * x) for x in S["slip"][:, 0]] + [None]
        out["slip_y_mm"] = [r1(1000 * x) for x in S["slip"][:, 1]] + [None]
    return out


def strip_private(rep):
    """A JSON-safe copy: per-frame series as lists, private keys dropped."""
    out = {k: v for k, v in rep.items() if not k.startswith("_")}
    out["actions"] = {}
    for name, ar in rep["actions"].items():
        a2 = {k: v for k, v in ar.items() if not k.startswith("_")}
        a2["feet"] = {}
        for s, fr in ar["feet"].items():
            f2 = {k: v for k, v in fr.items() if not k.startswith("_")}
            f2["pops"] = {k: {kk: vv for kk, vv in v.items() if kk != "a"} for k, v in fr.get("_pops", {}).items()}
            f2["series"] = series_json(ar["_series"][s], ar["_contact"][s], ar["_frames"])
            a2["feet"][s] = f2
        out["actions"][name] = a2
    return out


# ----------------------------------------------------------------------------------------------- spec
def _sev(rule, excess, src):
    m = S1_MARGIN.get(rule)
    if m is not None and excess > m:
        return "S1"
    return "S2" if src == "spec" else "S3"


def spec_check(rep):
    """Every failure against the NATURAL FOOT SPEC: dicts with action, foot, rule, frames, value, limit, unit,
    source (spec/tool), severity (suggested) and a note."""
    F = []

    def add(action, foot, rule, frames, value, limit, unit, key, excess, note="", sev=None):
        src = SPEC[key][1] if key in SPEC else "spec"
        F.append({"action": action, "foot": foot, "rule": rule, "frames": frames, "value": value, "limit": limit,
                  "unit": unit, "source": src, "severity": sev or _sev(rule, excess, src), "note": note})

    w = rep["weights"]
    if w["max_influences"] > SPEC["max_influences"][0]:
        add("(model)", "-", "influences", [], w["max_influences"], f"<= {SPEC['max_influences'][0]}", "bones",
            "max_influences", 0, f"{w['verts_over_4']} vertices have more than 4")
    if w["worst_sum_error"] and w["worst_sum_error"] > SPEC["weight_sum_tol"][0]:
        add("(model)", "-", "weights_normalized", [], w["worst_sum_error"], f"<= {SPEC['weight_sum_tol'][0]}", "",
            "weight_sum_tol", 0)
    for s, fi in rep["feet"].items():
        band = fi["weights"]["blend_band_width_mm"]
        lim = SPEC["crease_band_frac"][0] * fi["length_mm"]
        if band is not None and band > lim:
            add("(model)", s, "crease_band", [], band, f"<= {lim:.0f}", "mm", "crease_band_frac", 0,
                f"Foot/ToeBase blended skin from {fi['weights']['blend_band_mm_from_crease'][0]} to "
                f"{fi['weights']['blend_band_mm_from_crease'][1]} mm around the crease "
                f"({fi['weights']['blended_foot_toe_pct']}% of the boot's vertices)")
    fl_p, fl_r, tch, toe_f, drift = (SPEC["flat_pitch_deg"][0], SPEC["flat_roll_deg"][0], SPEC["touch_mm"][0],
                                     SPEC["toe_flat_deg"][0], SPEC["drift_mm"][0])
    for name, ar in rep["actions"].items():
        cls = ar["class"]
        hint = (f"; the clip moves like an in-place walk at {ar['motion_hint']['inplace_speed_mps']} m/s "
                f"(--class {name}=walk judges it as one)" if ar.get("motion_hint") else "")
        frames = ar["_frames"] if "_frames" in ar else ar["feet"]["L"]["series"]["frame"]
        fidx = {f: i for i, f in enumerate(frames)}
        for s, fr in ar["feet"].items():
            S = ar["_series"][s] if "_series" in ar else None
            ser = fr.get("series")
            get = (lambda k: np.asarray(S[k], float)) if S is not None else (
                lambda k: np.asarray([np.nan if x is None else x for x in ser[k if k in ser else k + "_mm"]], float) /
                (1000.0 if (k + "_mm") in ser else 1.0))
            low = get("low")
            # penetration, every frame of every clip
            bad = np.where(low * 1000 < SPEC["penetration_mm"][0])[0]
            if len(bad):
                v = 1000 * low.min()
                add(name, s, "penetration", frame_runs(frames, bad), r1(v), f">= {SPEC['penetration_mm'][0]:.0f}",
                    "mm", "penetration_mm", SPEC["penetration_mm"][0] - v,
                    f"deepest at frame {frames[int(np.argmin(low))]} ({fr['summary']['deepest_region']})")
            if fr.get("floating") and cls not in ("climb", "jump", "fall", "seated"):
                add(name, s, "floating", [], fr["ground_mm"], "<= 15", "mm", "touch_mm", 1,
                    "the foot never comes within 15 mm of the floor in this clip")
            pitch, roll, heel, ball, toe_b = get("pitch"), get("roll"), get("heel"), get("ball"), get("toe_bone")
            shin = get("shin_tilt")
            # planted-flat windows
            if cls not in ("climb", "seated"):
                win = []
                for st in fr["stances"]:
                    if st.get("in_slide"):
                        continue  # a sliding contact follows the source's own tilt (not planted)
                    ww = runs_idx(st.get("flat_window_runs") or [st["flat_window"]], fidx)
                    if cls == "fall":
                        ww = ww[fall_upright(pitch[ww], roll[ww], shin[ww])]
                    if cls == "turn":  # pivoting on the ball is allowed
                        pivot = (ball[ww] * 1000 >= tch[0]) & (ball[ww] * 1000 <= tch[1]) & (heel[ww] * 1000 > tch[1])
                        # 1.7 (review-5 gait-r5-3): and the heel on its way up or down about the ball, as the standing
                        # class's resting heel (ruling R6): the heel 1.5 mm or more above the ball, toe down, the toes
                        # lying on the floor. feet 1.6 ramps a pivot's heel over PIVOT_HEEL_RAMP_S as the critic asked,
                        # so its last frame down reads 4.5 mm and -3.1 deg (Skywright's R, f67)
                        on_b = (ball[ww] * 1000 >= tch[0]) & (ball[ww] * 1000 <= tch[1])
                        ramp = on_b & ((heel[ww] - ball[ww]) * 1000 >= 1.5) & (pitch[ww] < 0) & (
                            np.abs(toe_b[ww] + pitch[ww]) <= 1.5)
                        ww = ww[~(pivot | ramp)]
                    if cls == "standing":
                        # 1.6 (review-4 decision 4, ruling R6): a heel raised with the ball on the floor (a resting
                        # leg, as the source stands) is allowed; the ball's stillness is the stance's skating rule.
                        # Its first and last frames count too: the heel 1.5 mm or more above the ball, toe down,
                        # and the toes bent up by the sole's own tilt within 1.5 deg (they lie on the floor). Rafi
                        # v1.0's cheer f1 (heel 2.3 mm, pitch -2.4, toes +3.1) and idle f152 (4.1 mm, -2.6, +3.2)
                        # read as bent toes on a flat boot without this.
                        on_ball = (ball[ww] * 1000 >= tch[0]) & (ball[ww] * 1000 <= tch[1])
                        onset = ((heel[ww] - ball[ww]) * 1000 >= 1.5) & (pitch[ww] < 0) & (
                            np.abs(toe_b[ww] + pitch[ww]) <= 1.5)
                        raise_ = on_ball & ((heel[ww] * 1000 > tch[1]) | (pitch[ww] < -fl_p) | onset)
                        ww = ww[~raise_]
                    if cls == "jump":  # crouch (before the flight) and settle (after it) are judged below
                        continue
                    win.extend(ww.tolist())
                win = np.array(sorted(set(win)), int)
                if cls == "jump":
                    win = jump_windows(ar, s, fidx, frames, pitch, heel, ball, toe_b, add, name, fr)
                if len(win):
                    _flat_rules(add, name, s, frames, win, pitch, roll, heel, ball, toe_b, fl_p, fl_r, tch, toe_f)
            # skating
            for st in fr["stances"]:
                if cls == "seated":
                    continue
                st_runs = st.get("frame_runs") or [st["frames"]]
                sl_runs = ((ar.get("motion_json") or {}).get("sliding") or {}).get(s) or []
                if sl_runs and _in_runs(st["frames"][0], st["frames"][1], sl_runs) > 0.5:
                    continue  # it follows the motion JSON's sliding contact (engines must not lock it)
                if cls == "fall":
                    ii = runs_idx(st_runs, fidx)
                    up = fall_upright(pitch[ii], roll[ii], shin[ii]).mean() > 0.5
                    if not up:
                        continue
                if st["drift_mm"] is not None and st["drift_mm"] > drift and st["n"] >= 2:
                    mv = st.get("moves") or []
                    where = (f"; most in frames {mv[0]['frames'][0]}-{mv[0]['frames'][1]} ({mv[0]['path_mm']} mm of "
                             f"travel, lowest point {mv[0]['low_mm'][0]} to {mv[0]['low_mm'][1]} mm)") if mv else ""
                    own = (f"; {st['drift_own_mm']} mm against its own steady motion at {st['speed_mps']} m/s"
                           if st.get("drift_own_mm") is not None else "")
                    add(name, s, "skating", st_runs, st["drift_mm"], f"<= {drift:.0f}", "mm", "drift_mm",
                        st["drift_mm"] - drift, f"worst at frame {st['drift_frame']}, sideways {st['drift_side_mm']} mm"
                        + (f", against steady motion at {ar['travel_speed_mps']} m/s ({ar.get('travel_from')})"
                           if cls in ("walk", "run", "push") else "")
                        + (" (against the motion JSON's travel curve)" if cls == "climb" and ar.get("travel_from") else "")
                        + own + where + hint)
                if st.get("flat_spin_mm") is not None and st["flat_spin_mm"] > drift:
                    add(name, s, "planted_spin", st_runs, st["flat_spin_mm"], f"<= {drift:.0f}", "mm", "drift_mm",
                        st["flat_spin_mm"] - drift, f"the flat boot turns {st['flat_spin_deg']} deg on the floor "
                        f"(shown as the slide at its heel and toe)")
            for sc in fr.get("slide_contacts", []):
                lim_v, lim_d = SPEC["weight_slide_mps"][0], SPEC["weight_slide_mm"][0]
                if (cls not in ("fall", "climb", "seated") and sc.get("bearing_frames")
                        and (sc["bearing_speed_max_mps"] > lim_v or sc["bearing_travel_mm"] > lim_d)):
                    # 1.6: no weight-bearing foot slides (review-4 ground-26: a turn's boots skated 0.2-0.6 m at
                    # up to 2.6 m/s while they bore the weight, read and never judged)
                    add(name, s, "weight_slide", sc["bearing_frames"], sc["bearing_travel_mm"],
                        f"<= {lim_d:.0f} mm and {lim_v:g} m/s", "mm", "weight_slide_mm",
                        max(sc["bearing_travel_mm"] - lim_d, 1000.0 * (sc["bearing_speed_max_mps"] - lim_v) / 30.0),
                        f"the motion JSON's sliding contact {sc['frames'][0]}-{sc['frames'][1]} slides "
                        f"{sc['bearing_travel_mm']} mm over the floor while its boot bears weight (the other boot "
                        f"off the floor or sliding too), up to {sc['bearing_speed_max_mps']} m/s", sev="S2")
                lim = SPEC["slide_upright_mm"][0]
                if cls != "fall":
                    continue  # 1.5: a turn's sliding contacts follow the source's own skid (read, not judged)
                if sc["upright_travel_mm"] > lim:
                    add(name, s, "slide_upright", sc["upright_frames"] or [sc["frames"]], sc["upright_travel_mm"],
                        f"<= {lim:.0f}", "mm", "slide_upright_mm", sc["upright_travel_mm"] - lim,
                        f"the motion JSON's sliding contact {sc['frames'][0]}-{sc['frames'][1]} moves while the hips "
                        f"still stand (above {SLIDE_HIP_FRAC:g} of their height): {sc['travel_mm']} mm in all, up to "
                        f"{sc['speed_max_mps']} m/s")
            fnf = fr.get("fast_near_floor") or {}
            for rn in fnf.get("runs", []):
                lim = SPEC["fast_near_floor_x"][0]
                add(name, s, "fast_near_floor", [rn["frames"]], rn["speed_x_max"], f"<= {lim:g}x the source", "x",
                    "fast_near_floor_x", rn["speed_x_max"] - lim,
                    f"off its contact {rn['low_mm']} mm above the floor at frame {rn['frame']}, the boot moves "
                    f"{rn['speed_mps']} m/s against the source clip's {rn['source_mps']} m/s ({rn['n']} frames)")
            kw = fr.get("knee_whip") or {}
            for rn in kw.get("runs", []):
                lim = SPEC["knee_whip_x"][0]
                add(name, s, "knee_whip", [rn["frames"]], rn["worst_x"], f"<= {lim:g}x the source", "x",
                    "knee_whip_x", rn["worst_x"] - lim,
                    f"the knee against the hip moves {rn['worst_x']}x the source clip's fastest within "
                    f"{kw.get('window', 0)} frames at frame {rn['frame']} ({rn.get('frame_x', rn['worst_x'])}x frame by "
                    f"frame; clip worst {kw['worst_x']}x at {kw['frame']}: {kw['build_mm']} mm a frame against "
                    f"{kw['source_mm']}; peak {kw['peak_mm']} against the source's {kw['source_peak_mm']}, "
                    f"{kw.get('peak_x', '-')}x)", sev="S2")
            for ls in fr.get("landing_speed") or []:
                lim = SPEC["landing_speed_x"][0]
                if ls["x"] is not None and ls["down_mm"] > 5.0 and ls["x"] > lim:
                    add(name, s, "landing_speed", [[ls["frame"], ls["frame"]]], ls["x"], f"<= {lim:g}x the source",
                        "x", "landing_speed_x", ls["x"] - lim,
                        f"the lowest point comes down {ls['down_mm']} mm into the contact's first frame against the "
                        f"source boot's {ls['source_down_mm']} (the 3 frames before: {ls['before_mm']} against "
                        f"{ls['source_before_mm']})")
            for sh in fr.get("swing_heading") or []:
                lim = SPEC["swing_heading_reversal_deg"][0]
                if sh["reversal_deg"] > lim:
                    add(name, s, "swing_heading", [sh["frames"]], sh["reversal_deg"], f"<= {lim:g}", "deg",
                        "swing_heading_reversal_deg", sh["reversal_deg"] - lim,
                        f"the swing's boot heading ({sh.get('measure', 'the sole')}) turns {sh['turn_deg']} deg in "
                        f"all and back {sh['reversal_deg']} "
                        f"deg against that way (at frame {sh['frame']})")
            for hv in fr.get("hovers", []):
                lim = SPEC["touch_mm"][0][1]
                add(name, s, "hover", [hv["frames"]], hv["median_mm"], f"<= {lim:+.0f} (standing on the floor)", "mm",
                    "touch_mm", hv["median_mm"] - lim, f"the foot hangs {hv['low_mm'][0]} to {hv['low_mm'][1]} mm above "
                    f"the floor for {hv['n']} frames without stepping ({hv['travel_mm']} mm of travel); a standing "
                    f"foot that isn't stepping should stand on the floor")
            sl_runs = ((ar.get("motion_json") or {}).get("sliding") or {}).get(s) or []
            for sl in fr.get("slides", []):
                if sl_runs and _in_runs(sl["frames"][0], sl["frames"][1], sl_runs) > 0.5:
                    continue  # the motion JSON's sliding contact: the slide is the clip's own
                if sl["slide_mm"] > SPEC["slide_mm"][0]:
                    add(name, s, "floor_scrape", [sl["frames"]], sl["slide_mm"], f"<= {SPEC['slide_mm'][0]:.0f}", "mm",
                        "slide_mm", sl["slide_mm"] - SPEC["slide_mm"][0], f"{sl['region']} touching the floor "
                        f"(deepest {sl['deepest_mm']} mm) while moving at up to {sl['speed_mps']} m/s against the "
                        f"{'steady' if cls in ('walk', 'run', 'push') else 'still'} motion, {sl['where']}" + hint)
            # class rules
            if cls in ("walk", "push", "run"):
                _cycle_rules(add, name, s, cls, ar, fr, frames, fidx, rep.get("height_m"))
            if cls in ("walk", "push", "run", "turn"):
                for sw in fr["swings"]:
                    if not sw.get("complete") or sw.get("toe_clear_mm") is None:
                        continue
                    mid = sw.get("mid_runs") or [sw["mid_frames"]]
                    lim = SPEC["swing_clear_mm"][0]
                    if sw["toe_clear_mm"] < lim:
                        add(name, s, "swing_clearance", mid, sw["toe_clear_mm"], f">= {lim:.0f}", "mm",
                            "swing_clear_mm", lim - sw["toe_clear_mm"], f"lowest toe at frame {sw['toe_clear_frame']}")
                    lim = SPEC["swing_boot_clear_mm"][0]
                    if sw.get("lowest_mm") is not None and sw["lowest_mm"] < lim:
                        add(name, s, "swing_boot_clearance", mid, sw["lowest_mm"], f">= {lim:.0f}",
                            "mm", "swing_boot_clear_mm", lim - sw["lowest_mm"],
                            "some part of the boot touches the floor in mid-swing")
                    if cls != "turn":
                        lim = SPEC["swing_ankle_deg"][0]
                        worst = max(sw["ankle"], key=abs)
                        if abs(worst) > lim:
                            add(name, s, "swing_ankle", mid, worst, f"within +-{lim:.0f}", "deg",
                                "swing_ankle_deg", abs(worst) - lim,
                                "pointing down" if worst < 0 else "pulled up")
            # knees
            kf, ks, kd = get("knee_flex"), get("knee_side"), get("knee_foot")
            lim = SPEC["knee_straight_deg"][0]
            bad = np.where(kf < lim)[0]
            if len(bad):
                add(name, s, "knee_straight", frame_runs(frames, bad), r1(kf.min()), f">= {lim:.0f}", "deg",
                    "knee_straight_deg", lim - kf.min(), "past straight")
            # popping straight: within KNEE_POP_NEAR of straight, the knee's straightening stops or turns back
            # abruptly (the second difference of the bend, + = slowing a straightening knee)
            if cls not in ("climb", "seated") and len(kf) >= 3:
                fq = float(ar.get("fps") or rep.get("fps") or 30.0)
                acc = np.full(len(kf), -np.inf)
                acc[1:-1] = (kf[2:] - 2.0 * kf[1:-1] + kf[:-2]) * fq * fq
                near = kf < KNEE_POP_NEAR
                if cls == "fall":  # only where the foot stands upright (the rest of a fall is left as it is)
                    near &= fall_upright(pitch, roll, shin)
                lim = SPEC["knee_pop_dps2"][0]
                bad = np.where(near & (acc > lim))[0]
                if len(bad):
                    j = int(bad[np.argmax(acc[bad])])
                    v2 = (kf[j] - kf[j + 1]) * fq
                    add(name, s, "knee_pop", frame_runs(frames, bad), r1(acc[j], 0), f"<= {lim:.0f}", "deg/s2",
                        "knee_pop_dps2", acc[j] - lim, f"the knee snaps straight: bend {kf[j - 1]:.1f} -> {kf[j]:.1f} -> "
                        f"{kf[j + 1]:.1f} deg on frames {frames[j - 1]}-{frames[j + 1]} (straightening at "
                        f"{(kf[j - 1] - kf[j]) * fq:.0f} deg/s, then " +
                        (f"at {v2:.0f} deg/s)" if v2 >= 0 else f"bending again at {-v2:.0f} deg/s)"))
            lim = SPEC["knee_side_deg"][0]
            bad = np.where(np.abs(ks) > lim)[0]
            if len(bad):
                worst = ks[bad][np.argmax(np.abs(ks[bad]))]
                add(name, s, "knee_side", frame_runs(frames, bad), r1(worst), f"within +-{lim:.0f}", "deg",
                    "knee_side_deg", abs(worst) - lim, "bending sideways (relative to the rest pose)")
            lim = SPEC["knee_foot_deg"][0]
            heading = ((np.abs(pitch) <= HEADING_OK) & (np.abs(roll) <= HEADING_OK)
                       & (get("knee_tilt") <= KNEE_PLANE_OK))
            if cls == "fall":  # only where the foot is planted upright (the rest of a fall is left as it is)
                cont = (np.asarray(ar["_contact"][s]) > 0) if "_contact" in ar else (np.asarray(ser["contact"]) > 0)
                heading &= fall_upright(pitch, roll, shin) & cont
            bad = np.where((kf >= 10.0) & heading & (np.abs(kd) > lim))[0] if cls != "seated" else []
            if len(bad):
                worst = kd[bad][np.argmax(np.abs(kd[bad]))]
                rk = rep["knees_rest"][s]["vs_boot_deg"]
                kg = get("knee_geo_foot")
                gsel = bad[(kf[bad] >= 30.0) & np.isfinite(kg[bad])]
                geo = (f"; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where "
                       f"it bends 30 deg or more) reads {kg[gsel][np.argmax(np.abs(kg[gsel]))]:+.0f} deg"
                       if len(gsel) else "")
                add(name, s, "knee_foot", frame_runs(frames, bad), r1(worst), f"within +-{lim:.0f}", "deg",
                    "knee_foot_deg", abs(worst) - lim, f"while bent 10 deg or more, the boot within "
                    f"{HEADING_OK:.0f} deg of level and the leg bending in a plane within {KNEE_PLANE_OK:.0f} deg of "
                    f"upright" + (", on frames where the foot is planted upright" if cls == "fall" else "")
                    + f"; at rest the knee faces {rk:+.0f} deg from the boot" + geo)
            # boot rigidity
            bd = 1000 * get("body_dev")
            lim = SPEC["boot_dev_mm"][0]
            bad = np.where(bd > lim)[0]
            if len(bad):
                add(name, s, "boot_rigidity", frame_runs(frames, bad), r1(bd.max()), f"<= {lim:.0f}", "mm",
                    "boot_dev_mm", bd.max() - lim, f"boot body off the Foot bone's rigid motion, worst at frame "
                    f"{frames[int(np.argmax(bd))]}")
            # boot folds (turned-over faces, squeezed and stretched edges), per frame
            fo = fr.get("folds")
            own = cls in FOLD_CLASSES_OWN
            down = {"S1": "S2", "S2": "S3", "S3": "S3"} if own else {"S1": "S1", "S2": "S2", "S3": "S3"}
            if fo and (cls in FOLD_CLASSES or own) and fo.get("_faces_hard") is not None:
                # shaft, sole and boot body: faces turned over against their own bone (S1 past 20 on a frame,
                # as the deformation review counted them; S2 past the limit)
                fh = np.asarray(fo["_faces_hard"])
                lim = SPEC["boot_fold_count"][0]
                bad = np.where(fh > lim)[0]
                if len(bad):
                    j = int(bad[np.argmax(fh[bad])])
                    aw = ", ".join(f"{k} {v['faces_turned']}" for k, v in fo["at_worst"].items())
                    add(name, s, "boot_fold", frame_runs(frames, bad), int(fh[j]), f"<= {lim}", "faces",
                        "boot_fold_count", int(fh[j]) - lim, f"shaft, sole and boot body faces turned over against "
                        f"their own bone, worst at frame {frames[j]} (all parts at the clip's worst frame "
                        f"{fo['frame']}: {aw})" + (" (a fall or climb: one severity lower)" if own else ""),
                        sev=down["S1" if fh[j] > 20 else "S2"])
                # the toe cap at push-off (a crease at the ball): S2 past 20 faces, S3 past the limit
                ft = np.asarray(fo["_faces_toe"])
                lim = SPEC["toe_fold_count"][0]
                bad = np.where(ft > lim)[0]
                if len(bad):
                    j = int(bad[np.argmax(ft[bad])])
                    tb = get("toe_bone")
                    add(name, s, "toe_fold", frame_runs(frames, bad), int(ft[j]), f"<= {lim}", "faces",
                        "toe_fold_count", int(ft[j]) - lim, f"toe cap faces turned over at the ball crease, worst at "
                        f"frame {frames[j]} with the toes bent {tb[j]:.0f} deg", sev=down["S2" if ft[j] > 20 else "S3"])
                # the shaft's edges where the ankle bends 45 deg or less (the deformation review's acceptance)
                se = np.asarray(fo["_shaft_emin"], float)
                an = get("ankle")
                lim = SPEC["shaft_edge_ratio_min"][0]
                bad = np.where(np.isfinite(se) & (np.abs(an) <= 45.0) & (se < lim))[0]
                if len(bad):
                    j = int(bad[np.argmin(se[bad])])
                    add(name, s, "shaft_squeeze", frame_runs(frames, bad), r1(float(se[j]), 3), f">= {lim}",
                        "edge ratio", "shaft_edge_ratio_min", lim - float(se[j]), f"the shaft's shortest edge against "
                        f"rest where the ankle bends 45 deg or less, worst at frame {frames[j]} (ankle {an[j]:.0f} deg)",
                        sev="S3" if se[j] >= 0.3 else "S2")
                # past 45 deg (a cap the feet step may allow a planted ankle): its own reading
                bad = np.where(np.isfinite(se) & (np.abs(an) > 45.0) & (se < lim))[0]
                if len(bad):
                    j = int(bad[np.argmin(se[bad])])
                    add(name, s, "shaft_squeeze_over_45", frame_runs(frames, bad), r1(float(se[j]), 3), f">= {lim}",
                        "edge ratio", "shaft_edge_ratio_min", lim - float(se[j]), f"the shaft's shortest edge where the "
                        f"ankle bends past 45 deg ({int(len(bad))} frames, largest {np.abs(an[bad]).max():.0f} deg), "
                        f"worst at frame {frames[j]} (ankle {an[j]:.0f} deg)", sev="S3")
                # the toe band (the toe cap at the ball crease): its shortest edge
                te = np.asarray(fo.get("_toe_emin", []), float)
                lim = SPEC["toe_edge_ratio_min"][0]
                bad = np.where(np.isfinite(te) & (te < lim))[0] if len(te) else []
                if len(bad):
                    j = int(bad[np.argmin(te[bad])])
                    add(name, s, "toe_squeeze", frame_runs(frames, bad), r1(float(te[j]), 3), f">= {lim}",
                        "edge ratio", "toe_edge_ratio_min", lim - float(te[j]), f"the toe cap's shortest edge against "
                        f"rest, worst at frame {frames[j]} (toes bent {get('toe_bone')[j]:.0f} deg)", sev="S3")
            # the ankle's roll against the calf, and the toes' yaw and roll against the foot
            try:
                ar_, ty, tr_ = get("ankle_roll"), get("toe_yaw"), get("toe_roll")
            except KeyError:  # a report from foot_check 1.2 or older
                ar_ = ty = tr_ = None
            if ar_ is not None and len(ar_):
                lim = SPEC["ankle_roll_deg"][0]
                bad = np.where(np.abs(ar_) > lim)[0]
                if len(bad):
                    j = int(bad[np.argmax(np.abs(ar_[bad]))])
                    add(name, s, "ankle_roll", frame_runs(frames, bad), r1(float(ar_[j])), f"<= {lim:.0f}", "deg",
                        "ankle_roll_deg", abs(float(ar_[j])) - lim, f"the foot rolled against the calf (inversion or "
                        f"eversion), worst at frame {frames[j]}", sev="S2" if abs(ar_[j]) > 40.0 else "S3")
            if ty is not None and len(ty):
                lim = SPEC["toe_twist_deg"][0]
                tw = np.maximum(np.abs(ty), np.abs(tr_))
                bad = np.where(tw > lim)[0]
                if len(bad):
                    j = int(bad[np.argmax(tw[bad])])
                    add(name, s, "toe_twist", frame_runs(frames, bad), r1(float(tw[j])), f"<= {lim:.0f}", "deg",
                        "toe_twist_deg", float(tw[j]) - lim, f"the toes turned against the foot off the boot's side "
                        f"axis (yaw {ty[j]:.0f}, roll {tr_[j]:.0f} deg), worst at frame {frames[j]}", sev="S3")
            hf = fr.get("half_frames")
            if hf:
                lim = SPEC["half_frame_penetration_mm"][0]
                if hf["lowest_mm"] < lim:
                    add(name, s, "half_frame_penetration", [[int(hf["lowest_at_frame"]), int(hf["lowest_at_frame"]) + 1]],
                        hf["lowest_mm"], f">= {lim:.0f}", "mm", "half_frame_penetration_mm", lim - hf["lowest_mm"],
                        f"between keys (at frame {hf['lowest_at_frame']}, as an engine interpolates); at the keys "
                        f"themselves the deepest is {fr['summary']['deepest_mm']} mm")
                lim = SPEC["half_frame_drift_mm"][0]
                for st in fr["stances"]:
                    dh = st.get("drift_half_mm")
                    if dh is not None and dh > lim and not (cls == "seated") and not st.get("in_slide"):
                        add(name, s, "half_frame_drift", st.get("frame_runs") or [st["frames"]], dh, f"<= {lim:.0f}",
                            "mm", "half_frame_drift_mm", dh - lim, f"read between keys; {st['drift_mm']} mm at the keys")
            # pops at plants and lifts
            pp = fr.get("_pops") or {}
            if pp and cls not in ("climb", "seated"):
                c = np.asarray(fr["series"]["contact"]) if "series" in fr else ar["_contact"][s].astype(int)
                edges_i = [i for i in range(1, len(c)) if c[i] != c[i - 1]]
                # a sliding contact's start and end (the motion JSON's): the slide must ease in and out
                slide_edge = {}
                f00 = int(frames[0])
                for r0_, r1_ in ((ar.get("motion_json") or {}).get("sliding") or {}).get(s) or []:
                    for i_, nm_ in ((r0_ - f00, "slide's start"), (r1_ + 1 - f00, "slide's end")):
                        if 1 <= i_ < len(c):
                            slide_edge[i_] = nm_
                            if i_ not in edges_i:
                                edges_i.append(i_)
                edges_i.sort()
                for key in ("foot_path_mps2", "pitch_dps2"):
                    a = pp[key]["a"]
                    med = max(pp[key]["median"], 1e-9)
                    hits = {}  # 1.7 (review-5 ground-r5-10): one row per frame and kind, naming every event in it
                    for i in edges_i:
                        lo_, hi_ = max(0, i - 3), min(len(a), i + 2)
                        if hi_ <= lo_:
                            continue
                        j = lo_ + int(np.argmax(a[lo_:hi_]))
                        ev_ = slide_edge[i] if i in slide_edge else ('plant' if c[i] else 'lift')
                        hits.setdefault(j, [])
                        if ev_ not in hits[j]:
                            hits[j].append(ev_)
                    for j, evs in sorted(hits.items()):
                        ratio = a[j] / med
                        floor_ = 5.0 if key == "foot_path_mps2" else 3000.0
                        if ratio > SPEC["pop_ratio"][0] and a[j] > floor_:
                            u_ = "m/s2" if key.startswith("foot") else "deg/s2"
                            still = SPEC["pop_ratio"][0] * med < floor_
                            add(name, s, "pop", [[frames[j + 1], frames[j + 1]]], r1(a[j], 1),
                                f"<= {max(SPEC['pop_ratio'][0] * med, floor_):.0f} ({SPEC['pop_ratio'][0]:.0f}x the "
                                f"clip's median, at least {floor_:.0f})", u_, "pop_ratio", 0,
                                f"{'foot path' if key.startswith('foot') else 'foot pitch'} jolt at a "
                                f"{' and a '.join(evs)}: "
                                + (f"the clip's median is {med:.1f} {u_} (its feet are mostly still), so the limit is "
                                   f"the floor of {floor_:.0f}" if still else
                                   f"{ratio:.1f}x the clip's median of {med:.1f} {u_}"))
        # seam
        if ar.get("cyclic") and ar.get("seam"):
            sm = ar["seam"]
            if sm["mm"] > SPEC["seam_mm"][0] or sm["deg"] > SPEC["seam_deg"][0]:
                # S1 for a jump in space (pop), S2 for a visible step of time (a hitch), else S3
                sev = "S1" if sm["pop_mm"] > S1_MARGIN["seam"] else ("S2" if sm["mm"] > 10.0 or sm["deg"] > 5.0 else "S3")
                add(name, "-", "seam", [[frames[-1], frames[0]]], sm["mm"], f"<= {SPEC['seam_mm'][0]:.0f} mm, "
                    f"<= {SPEC['seam_deg'][0]:.0f} deg", "mm", "seam_mm", sm["mm"] - SPEC["seam_mm"][0],
                    f"{sm['deg']} deg, worst at the {sm['worst_point']}; {sm['verdict']} (pop {sm['pop_mm']} mm, "
                    f"open-loop reading {sm['open_loop_mm']} mm, inner frames up to {sm['inner_smooth_max_mm']} mm); "
                    f"the pose comes closest to the first frame at frame {sm.get('closest_to_first_frame')} "
                    f"({sm.get('closest_to_first_mm')} mm); {sm['convention']}", sev=sev)
        # the whole body's seam, where the motion JSON says the clip loops (the feet's own seam is judged above)
        bs = ar.get("body_seam") or {}
        mj = ar.get("motion_json") or {}
        if bs and mj.get("loops") and (bs["deg"] > SPEC["seam_deg"][0] or bs["mm"] > SPEC["seam_mm"][0]):
            add(name, "-", "seam_body", [[frames[-1], frames[0]]], bs["deg"], f"<= {SPEC['seam_deg'][0]:.0f} deg, "
                f"<= {SPEC['seam_mm'][0]:.0f} mm", "deg", "seam_deg", bs["deg"] - SPEC["seam_deg"][0],
                f"the motion JSON says the clip loops, but at the wrap {bs['bone']} turns {bs['deg']} deg "
                f"({bs['bones_over_1deg']} bones over 1 deg) and {bs['mm_bone']} moves {bs['mm']} mm", sev="S3")
        ws = ar.get("wrap_steps") or {}
        for row in ws.get("fails", []):
            add(name, "-", "wrap_step", [[row["step"][0], row["step"][1]]], row["ratio"],
                f"<= {SPEC['wrap_step_ratio'][0]}x the same step one cycle earlier", "x", "wrap_step_ratio", 0,
                f"{row['bone']} {row['what']}: {row['now']} against {row['one_cycle_earlier']} one cycle "
                f"({ws['period_frames']} frames) earlier, loop frames {row['step'][0]}->{row['step'][1]} (the clip's "
                f"own stride-to-stride variation of that step: {row.get('clip_variation')})", sev="S2")
        if ar.get("travel_from") == "motion JSON" and ar.get("travel_speed_fit_mps") is not None:
            d_ = abs(ar["travel_speed_fit_mps"] - ar["travel_speed_mps"])
            lim = SPEC["travel_speed_mps"][0]
            if d_ > lim:
                add(name, "-", "travel_speed", [], ar["travel_speed_fit_mps"],
                    f"{ar['travel_speed_mps']} +- {lim}", "m/s", "travel_speed_mps", d_ - lim,
                    f"the planted feet move back at {ar['travel_speed_fit_mps']} m/s; the motion JSON records "
                    f"{ar['travel_speed_mps']} m/s")
        for nm, cd in (ar.get("cloth_drift") or {}).items():
            lim = SPEC["cloth_drift_mm"][0]
            if cd["max_mm"] > lim:
                add(name, "-", "cloth_drift", [[cd["frame"], cd["frame"]]], cd["max_mm"], f"<= {lim:.0f}", "mm",
                    "cloth_drift_mm", 0, f"cloth ({cd['cloth_part']}) slides {cd['max_mm']} mm (p95 {cd['p95_mm']}) "
                    f"against {nm}, which rides {cd['rides']}; worst at frame {cd['frame']}", sev="S3")
        for nm, hs in (ar.get("hard_sink") or {}).items():
            lim = SPEC["hard_sink_share"][0]
            if hs.get("frames_over"):
                srcw = (f" (the source clip's worst {hs['source_share_max']} + {lim})"
                        if hs.get("source_share_max") is not None else "")
                add(name, "-", "hard_sink", hs["over_runs"], hs["share_max"], f"<= {hs['limit']}{srcw}", "share",
                    "hard_sink_share", hs["share_max"] - hs["limit"],
                    f"{100 * hs['share_max']:.0f}% more of {nm} than at rest lies over {1000 * SINK_DEPTH:.0f} mm "
                    f"behind the surface of the cloth around it (10th percentile {hs['p10_mm']} mm, at rest "
                    f"{hs['p10_rest_mm']} mm), worst at frame {hs['frame']}; {hs['frames_over']} frames over",
                    sev="S3")
        for nm, cs in (ar.get("cloth_stretch") or {}).items():
            src = (ar.get("_src_stretch") or {}).get(nm)
            if src is None:
                continue
            ser = np.asarray((ar.get("_stretch_series") or {}).get(nm, []), float)
            if not len(ser):
                continue
            src = np.asarray(src, float)[:len(ser)]
            lim = SPEC["cloth_stretch_over_src"][0]
            over = ser[:len(src)] - src - lim
            bad = np.where(over > 0)[0]
            if len(bad):
                j = int(bad[np.argmax(over[bad])])
                add(name, "-", "cloth_stretch", frame_runs(frames, bad), r1(float(ser[j]), 2),
                    f"<= {src[j] + lim:.2f} (the source's {src[j]:.2f} + {lim})", "x", "cloth_stretch_over_src",
                    float(over[j]), f"cloth within {1000 * STRETCH_NEAR:.0f} mm of {nm} stretches more than in the "
                    f"source clip, worst at frame {frames[j]}", sev="S2" if over[j] > 1.0 else "S3")
        for nm, hp in (ar.get("hard_parts") or {}).items():
            if hp["max_nonrigid_mm"] > SPEC["hard_dev_mm"][0]:
                add(name, "-", "hard_part_rigidity", [], hp["max_nonrigid_mm"], f"<= {SPEC['hard_dev_mm'][0]:.0f}",
                    "mm", "hard_dev_mm", 0, f"{nm} bends (largest gap from its own best rigid motion); it strays "
                    f"{hp['max_off_bone_mm']} mm from its main bone {hp['bone']}, worst at frame {hp['worst_frame']}")
    order = {"S1": 0, "S2": 1, "S3": 2}
    F.sort(key=lambda d: (order[d["severity"]], d["action"], d["foot"], d["rule"]))
    return F


def _flat_rules(add, name, s, frames, win, pitch, roll, heel, ball, toe_b, fl_p, fl_r, tch, toe_f):
    for rule, x, lim_lo, lim_hi, unit, key, k in (
            ("sole_pitch", pitch[win], -fl_p, fl_p, "deg", "flat_pitch_deg", 1.0),
            ("sole_roll", roll[win], -fl_r, fl_r, "deg", "flat_roll_deg", 1.0),
            ("heel_touch", heel[win] * 1000, tch[0], tch[1], "mm", "touch_mm", 1.0),
            ("ball_touch", ball[win] * 1000, tch[0], tch[1], "mm", "touch_mm", 1.0),
            ("toe_flat", toe_b[win], -toe_f, toe_f, "deg", "toe_flat_deg", 1.0)):
        bad = (x < lim_lo) | (x > lim_hi)
        if bad.any():
            xb = x[bad]
            worst = xb[np.argmax(np.maximum(lim_lo - xb, xb - lim_hi))]
            excess = max(lim_lo - worst, worst - lim_hi)
            lim = f"{lim_lo:+.0f} to {lim_hi:+.0f}"
            note = f"{int(bad.sum())} of {len(win)} must-be-flat frames; median {np.nanmedian(x):+.1f}"
            add(name, s, rule, frame_runs(frames, win[bad]), r1(worst), lim, unit, key, excess, note)


def _cycle_rules(add, name, s, cls, ar, fr, frames, fidx, H=None):
    st_all = fr["stances"]
    full = [st for st in st_all if not st["partial"]]
    pct = fr["contact_pct"]
    if cls == "run":
        lo, hi = SPEC["run_stance_pct"][0]
        if not (lo <= pct <= hi):
            add(name, s, "stance_fraction", [], pct, f"{lo:.0f}-{hi:.0f}", "%", "run_stance_pct",
                min(abs(pct - lo), abs(pct - hi)), "planted frames / all frames")
        if not ar["flight_frames"] and s == "L":
            add(name, "-", "flight_phase", [], 0, ">= 1 frame", "frames", "run_stance_pct", 0,
                "no frame has both feet off the floor")
    elif cls == "walk":
        lo, hi = SPEC["walk_stance_pct"][0]
        if not (lo <= pct <= hi):
            add(name, s, "stance_fraction", [], pct, f"{lo:.0f}-{hi:.0f}", "%", "walk_stance_pct",
                min(abs(pct - lo), abs(pct - hi)), "planted frames / all frames")
    elif cls == "push":
        lo = SPEC["push_stance_pct_min"][0]
        if pct < lo:
            add(name, s, "stance_fraction", [], pct, f">= {lo:.0f}", "%", "push_stance_pct_min", lo - pct,
                "planted frames / all frames")
    for st in st_all:
        rng = st.get("frame_runs") or [st["frames"]]
        if st.get("lands", not st["partial"] or st["frames"][0] != frames[0]):
            ah = st.get("strike_ahead_of_hips_mm")
            if cls == "run" and ah is not None and H:
                lo, hi = SPEC["run_land_ahead_pct"][0]
                pct = 0.1 * ah / H  # mm over the height in m, as % of the height
                if not (lo <= pct <= hi):
                    add(name, s, "land_position", [[st["frames"][0], st["frames"][0]]], r1(pct), f"{lo:+.0f} to {hi:+.0f}",
                        "% of height", "run_land_ahead_pct", max(lo - pct, pct - hi), f"first planted frame: the contact "
                        f"patch lies {ah:+.0f} mm ahead of the Hip joint (+ = ahead, the way the character faces)")
            if cls == "run":
                lo, hi = SPEC["run_land_pitch_deg"][0]
                key, rule = "run_land_pitch_deg", "land_pitch"
            else:
                key = "push_strike_pitch_deg" if cls == "push" else "walk_strike_pitch_deg"
                lo, hi = SPEC[key][0]
                rule = "strike_pitch"
            p = st["strike_pitch"]
            if not (lo <= p <= hi):
                add(name, s, rule, [[st["frames"][0], st["frames"][0]]], p, f"{lo:+.0f} to {hi:+.0f}", "deg", key,
                    max(lo - p, p - hi), f"first planted frame; lowest point at the {st['strike_region']}")
            flat_land = cls == "push" and abs(p) <= SPEC["flat_pitch_deg"][0]  # 1.6: a push may land flat
            if cls != "run" and st["strike_region"] != "heel" and not flat_land:
                add(name, s, "heel_first", [[st["frames"][0], st["frames"][0]]], st["strike_region"], "heel", "",
                    "walk_strike_pitch_deg", 0, "the first planted frame should touch with the heel")
            if st["flat_reached_frac"] is None:
                add(name, s, "never_flat", rng, st.get("pitch_med"), "flat (|pitch| <= 3, heel and ball touching)",
                    "deg", "flat_pitch_deg", 1, "the sole never lies flat in this stance (median pitch shown)")
            elif st["flat_reached_frac"] > SPEC["flat_reach_frac"][0]:
                add(name, s, "rolls_flat_late", rng, st["flat_reached_frac"], f"<= {SPEC['flat_reach_frac'][0]}",
                    "of stance", "flat_reach_frac", 0, f"flat from frame {st['flat_from']}")
        if st.get("leaves", not st["partial"] or st["frames"][1] != frames[-1]):
            lo, hi = SPEC["run_pushoff_toe_deg" if cls == "run" else
                          ("push_pushoff_toe_deg" if cls == "push" else "walk_pushoff_toe_deg")][0]
            key = "run_pushoff_toe_deg" if cls == "run" else ("push_pushoff_toe_deg" if cls == "push" else "walk_pushoff_toe_deg")
            b = st["pushoff_toe_bone"]
            pruns = st.get("pushoff_runs") or [st["pushoff_frames"]]
            if not (lo <= b <= hi):
                add(name, s, "pushoff_toe", pruns, b, f"{lo:.0f} to {hi:.0f}", "deg", key,
                    max(lo - b, b - hi), "largest ToeBase bend from heel-off to toe-off")
            th = st.get("pushoff_toe_height_mm")
            if th is not None and th > SPEC["touch_mm"][0][1] and cls != "run":
                add(name, s, "toes_on_floor", pruns, th, f"<= {SPEC['touch_mm'][0][1]:.0f}", "mm",
                    "touch_mm", th - SPEC["touch_mm"][0][1], "the toes should stay on the floor while the heel rises "
                    "(toe-off frame excluded)")
            if st["toe_off_region"] not in ("toe", "tip"):
                add(name, s, "toe_off_from_toe", [[st["frames"][1], st["frames"][1]]], st["toe_off_region"], "toe",
                    "", "walk_strike_pitch_deg" if cls != "run" else "run_land_pitch_deg", 0,
                    "the last planted frame should leave from the toe")


def jump_windows(ar, s, fidx, frames, pitch, heel, ball, toe_b, add, name, fr):
    """Jump, one hop or several: before the first flight a crouch with the feet flat; at each takeoff the heel up
    and the ToeBase bent; at each landing the ball first; after the last flight the feet settle flat; a stance
    between two flights (a rebound) must be flat in its middle fifth when it lasts 5 frames or more. A flight is
    2 or more frames with neither foot planted; a stance takes off into (lands from) a flight that starts
    (ends) within 3 frames of it. Returns the must-be-flat frames."""
    fl = [r for r in ar["flight_frames"] if fidx[r[1]] > fidx[r[0]]]
    stances = fr["stances"]
    T = len(frames)
    if not fl:
        if s == "L":
            add(name, "-", "flight_phase", [], 0, ">= 2 frames", "frames", "jump_takeoff_heel_mm", 0,
                "no 2 frames in a row have both feet off the floor")
        win = []
        for st in stances:
            win += runs_idx(st.get("flat_window_runs") or [st["flat_window"]], fidx).tolist()
        return np.array(sorted(set(win)), int)
    win = []
    for st in stances:
        a, b = fidx[st["frames"][0]], fidx[st["frames"][1]]
        n = b - a + 1
        later = [r for r in fl if fidx[r[0]] > b]
        earlier = [r for r in fl if fidx[r[1]] < a]
        takeoff = bool(later) and fidx[later[0][0]] - b <= 3
        landing = bool(earlier) and a - fidx[earlier[-1][1]] <= 3
        if not earlier:  # the crouch (or a stance with no flight before it)
            lo = a + (0 if a == 0 else 2)
            hi = (a + max(1, int(0.7 * n)) - 1) if takeoff else b - (0 if b == T - 1 else 2)
        elif not later:  # settling after the last flight
            lo, hi = a + int(0.6 * n), b - (0 if b == T - 1 else 2)
        else:  # a rebound between two flights: its middle fifth (1.6: [0.4n, 0.6n), the last frame excluded; a
            # 5-frame stance read its 4th frame too, where a source's heel already rises into the next takeoff)
            lo, hi = (a + int(0.4 * n), a + max(int(0.4 * n), int(math.ceil(0.6 * n)) - 1)) if n >= 5 else (b + 1, b)
        win += list(range(lo, hi + 1))
        if takeoff:
            hz = 1000 * heel[b] - 1000 * ball[b]
            if hz < SPEC["jump_takeoff_heel_mm"][0]:
                add(name, s, "takeoff_heels_up", [[frames[b], frames[b]]], r1(hz),
                    f">= {SPEC['jump_takeoff_heel_mm'][0]:.0f}", "mm", "jump_takeoff_heel_mm", 0,
                    f"heel above the ball at the last planted frame before the flight at {later[0][0]}")
            if toe_b[b] < SPEC["jump_takeoff_toe_deg"][0]:
                add(name, s, "takeoff_toe_bend", [[frames[b], frames[b]]], r1(toe_b[b]),
                    f">= {SPEC['jump_takeoff_toe_deg'][0]:.0f}", "deg", "jump_takeoff_toe_deg", 0,
                    f"ToeBase at the takeoff into the flight at {later[0][0]}")
        if landing and ball[a] > heel[a]:
            add(name, s, "landing_ball_first", [[frames[a], frames[a]]], r1(1000 * (ball[a] - heel[a])), "ball lower",
                "mm", "jump_takeoff_heel_mm", 0, f"the first planted frame after the flight ending at "
                f"{earlier[-1][1]} should touch with the ball (value: ball height above the heel)")
    return np.array(sorted(set(win)), int)


# ----------------------------------------------------------------------------------------------- tables
def seam_word(seam):
    v = (seam or {}).get("verdict", "")
    return v.split(":")[0] if v else "?"


def summary_md(rep):
    L = []
    feet = rep["feet"]
    L.append(f"# Foot check: {rep.get('model', '')}")
    L.append("")
    L.append(f"Height {rep['height_m']} m, rig v{rep['rig']['version']} ({rep['rig']['bones']} bones), {rep['fps']} fps, "
             f"rest lowest point {rep['rest_lowest_mm']} mm. Weights: max {rep['weights']['max_influences']} influences, "
             f"worst sum error {rep['weights']['worst_sum_error']}.")
    if rep.get("parts"):
        L.append(f"Part map: {rep['parts']['source']}.")
    L.append("")
    L.append("| foot | boot mm | heading | ankle | crease | blended skin | blend band (mm from crease) | body non-Foot weight | knee vs boot at rest |")
    L.append("|---|---|---|---|---|---|---|---|---|")
    for s in "LR":
        f = feet[s]
        w = f["weights"]
        L.append(f"| {s} | {f['length_mm']} | {f['heading_deg']:+.1f} | {f['ankle_height_mm']} mm ({f['ankle_from'].split(':')[0].split(' ')[0]}) "
                 f"| {f['crease_from_heel_pct']}% ({f['crease_from'].split(':')[0].split(' ')[0]}) | {w['blended_foot_toe_pct']}% "
                 f"| {w['blend_band_mm_from_crease'][0]} to {w['blend_band_mm_from_crease'][1]} | max {w['body_non_foot_weight_max']} "
                 f"| {rep['knees_rest'][s]['vs_boot_deg']:+.0f} |")
    L.append("")
    L.append("Pitch + = toe up, roll + = outer edge up, toe + = toes up vs the foot. Flat = the must-be-flat window of "
             "each stance. Heights and drift in mm at final size.")
    L.append("")
    L.append("| action | class | frames | speed m/s | foot | planted % (touching %) | flat pitch med (worst) | flat roll worst | flat heel mm | flat ball mm | deepest mm | toe flat worst / push-off max | drift max mm (slide) | swing toe min mm (boot) | boot body vs Foot bone mm (self-check) | boot folds max (frame) | knee min flex | knee vs foot worst | seam mm |")
    L.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for name, ar in rep["actions"].items():
        for s in "LR":
            sm = ar["feet"][s]["summary"]
            seam = ar.get("seam", {})
            fpm = f"{sm['flat_pitch_med']:+.1f} ({sm['flat_pitch_worst']:+.1f})" if sm.get("flat_pitch_med") is not None else "-"
            frw = f"{sm['flat_roll_worst']:+.1f}" if sm.get("flat_roll_worst") is not None else "-"
            fh = f"{sm['flat_heel_mm'][0]} to {sm['flat_heel_mm'][1]}" if sm.get("flat_heel_mm") else "-"
            fb = f"{sm['flat_ball_mm'][0]} to {sm['flat_ball_mm'][1]}" if sm.get("flat_ball_mm") else "-"
            tf = f"{sm['flat_toe_bone_worst']:+.1f}" if sm.get("flat_toe_bone_worst") is not None else "-"
            tp = f"{sm['pushoff_toe_bone_max']:+.1f}" if sm.get("pushoff_toe_bone_max") is not None else "-"
            L.append(f"| {name if s == 'L' else ''} | {ar['class'] if s == 'L' else ''} | "
                     f"{(str(ar['frames'][0]) + '-' + str(ar['frames'][1])) if s == 'L' else ''} | "
                     f"{ar['travel_speed_mps'] if s == 'L' else ''} | {s} | {sm['contact_pct']} ({sm['touch_pct']})"
                     f"{(' floating at ' + str(ar['feet'][s]['ground_mm']) + ' mm') if ar['feet'][s].get('floating') else ''} | {fpm} | {frw} | {fh} | {fb} | "
                     f"{sm['deepest_mm']} | {tf} / {tp} | {sm['drift_max_mm'] if sm['drift_max_mm'] is not None else '-'}"
                     f"{(' (' + str(sm['slide_max_mm']) + ')') if sm.get('slide_max_mm') else ''} | "
                     f"{sm['swing_clear_min_mm'] if sm['swing_clear_min_mm'] is not None else '-'}"
                     f"{(' (' + str(sm['swing_boot_min_mm']) + ')') if sm.get('swing_boot_min_mm') is not None else ''} | {sm['body_dev_max_mm']} | "
                     f"{(str(ar['feet'][s]['folds']['max']) + ' (' + str(ar['feet'][s]['folds']['frame']) + ')') if ar['feet'][s].get('folds') else '-'} | "
                     f"{sm['knee_flex_min']:+.1f} | {('%+.1f' % sm['knee_foot_worst']) if sm['knee_foot_worst'] is not None else '-'} | "
                     f"{(str(seam.get('mm')) + ((' (loop: ' + seam_word(seam) + ')') if ar['cyclic'] else '')) if s == 'L' else ''} |")
    L.append("")
    L.append("Contacts per foot: planted frames (drift over the whole stance / over its middle half, mm; in a run, where "
             "the foot lands; a-b+c-d = one stance across a cyclic clip's loop wrap); scrapes = frames whose lowest "
             "point is at or below +2 mm but that move too fast to count as planted (travel, mm).")
    L.append("")
    for name, ar in rep["actions"].items():
        parts = []
        for s in "LR":
            st = ar["feet"][s]["stances"]
            txt = ", ".join("+".join(f"{r[0]}-{r[1]}" for r in (x.get("frame_runs") or [x["frames"]]))
                            + f" ({x['drift_mm']}/{x['drift_mid_mm']}"
                            + (f"; lands {x['strike_ahead_of_hips_mm']:+.0f} mm ahead of the hips"
                               if ar["class"] == "run" and x.get("lands") and x.get("strike_ahead_of_hips_mm") is not None
                               else "") + ")" for x in st) or "none"
            sl = ar["feet"][s].get("slides") or []
            if sl:
                txt += "; scrapes " + ", ".join(f"{x['frames'][0]}-{x['frames'][1]} ({x['slide_mm']})" for x in sl)
            hv = ar["feet"][s].get("hovers") or []
            if hv:
                txt += "; hovering " + ", ".join(f"{x['frames'][0]}-{x['frames'][1]} (at {x['median_mm']})" for x in hv)
            parts.append(f"{s}: {txt}")
        extra = f"; flight {fmt_ranges(ar['flight_frames'])}" if ar.get("flight_frames") else ""
        L.append(f"- {name}: " + "; ".join(parts) + extra)
    L.append("")
    L.append("Boot folds per boot (all its parts, shaft included): the worst frame's turned-over faces and edges "
             "squeezed below 0.5x or stretched above 2x, by part; smallest edge ratio by part over the clip. Cloth "
             "drift: cloth within 6 mm of each hard piece (in the frame of the bone it rides) and of each boot "
             "(against the boot's own skinning), max (p95) mm over the clip. Sink: per hard part, the largest share of "
             "its vertices over 2 mm behind the cloth around it, beyond the share at rest, with that frame's 10th "
             "percentile signed distance (negative = behind)."
             + (" Between keys (--sub): the deepest boot point and the largest drift read between keys." if rep.get("sub", 1) > 1 else ""))
    L.append("")
    for name, ar in rep["actions"].items():
        bits = []
        for s in "LR":
            fo = ar["feet"][s].get("folds")
            if fo:
                aw = "; ".join(f"{k} {v['faces_turned']}/{v['edges_squeezed']}/{v['edges_stretched']}"
                               for k, v in fo["at_worst"].items()) or "none"
                pm = ", ".join(f"{k} {v}" for k, v in fo["edge_ratio_min_by_part"].items())
                bits.append(f"{s} folds max {fo['max']} at {fo['frame']} (faces/squeezed/stretched: {aw}; "
                            f"edge ratio min {pm})")
            hf = ar["feet"][s].get("half_frames")
            if hf:
                bits.append(f"{s} between keys: deepest {hf['lowest_mm']} mm at {hf['lowest_at_frame']}, drift max "
                            f"{ar['feet'][s]['summary'].get('drift_half_max_mm')} mm")
        cd = ar.get("cloth_drift") or {}
        if cd:
            bits.append("cloth: " + ", ".join(f"{nm} {v['max_mm']} ({v['p95_mm']}) on {v['rides']}"
                                             for nm, v in sorted(cd.items(), key=lambda kv: -kv[1]["max_mm"])))
        hk = ar.get("hard_sink") or {}
        if hk:
            bits.append("sink: " + ", ".join(f"{nm} +{v['share_max']} at {v['frame']} (p10 {v['p10_mm']} mm"
                                            + (f"; source +{v['source_share_max']}" if v.get("source_share_max")
                                               is not None else "") + ")"
                                            for nm, v in sorted(hk.items(), key=lambda kv: -kv[1]["share_max"])))
        bs = ar.get("body_seam")
        if bs and ar.get("cyclic"):
            bits.append(f"whole-body seam {bs['deg']} deg ({bs['bone']}), {bs['mm']} mm ({bs['mm_bone']})")
        ws = ar.get("wrap_steps")
        if ws and ws.get("worst_leg"):
            w_ = ws["worst_leg"]
            o_ = ws.get("worst_other_bone")
            bits.append(f"wrap steps: worst leg {w_['bone']} {w_['now']} against {w_['one_cycle_earlier']} deg/frame "
                        f"one cycle ({ws['period_frames']} frames) earlier"
                        + (f"; outside the legs {o_['bone']} {o_['now']} against {o_['one_cycle_earlier']}" if o_ else ""))
        if ar.get("travel_from") == "motion JSON":
            bits.append(f"travel {ar['travel_speed_mps']} m/s from the motion JSON (planted feet fit "
                        f"{ar.get('travel_speed_fit_mps')})")
        if ar.get("surfaces_m"):
            bits.append(f"raised surfaces {ar['surfaces_m']} m ({ar.get('surfaces_from')})")
        if bits:
            L.append(f"- {name}: " + "; ".join(bits))
    notes = [f"- {name}: {ar['motion_hint']['note']}" for name, ar in rep["actions"].items() if ar.get("motion_hint")]
    notes += [f"- {name} (loop seam): {ar['seam']['verdict']}; {ar['seam']['mm']} mm, {ar['seam']['deg']} deg at the "
              f"wrap, worst at the {ar['seam']['worst_point']}" for name, ar in rep["actions"].items()
              if ar.get("cyclic") and ar.get("seam") and not ar["seam"]["verdict"].startswith("seamless")]
    if notes:
        L += ["", "Notes:", ""] + notes
    return "\n".join(L) + "\n"


def spec_md(fails, title="Spec failures"):
    L = [f"# {title}", ""]
    n = {k: sum(1 for f in fails if f["severity"] == k) for k in ("S1", "S2", "S3")}
    L.append(f"{len(fails)} failures: {n['S1']} S1, {n['S2']} S2, {n['S3']} S3 (severity is the tool's suggestion; "
             "source 'tool' = a limit the tool picked where the spec gives no number).")
    L.append("")
    L.append("| sev | action | foot | rule | frames | value | limit | unit | source | note |")
    L.append("|---|---|---|---|---|---|---|---|---|---|")
    for f in fails:
        L.append(f"| {f['severity']} | {f['action']} | {f['foot']} | {f['rule']} | {fmt_ranges(f['frames'])} | {f['value']} | "
                 f"{f['limit']} | {f['unit']} | {f['source']} | {f['note']} |")
    return "\n".join(L) + "\n"


# ----------------------------------------------------------------------------------------------- renders
class Stage:
    """The render set: a floor slab with its top at z=0 (1 cm grid, 10 cm bold lines, fixed to the world) cut away
    through the middle of the boot, so the cut face (5 mm / 1 cm grid, orange line at z=0) shows how deep the near
    half of the boot goes into the floor; lights; an orthographic camera; a label band; a mask that hides the
    other leg below the hips."""

    def __init__(self, engine="eevee", samples=16):
        scene = self.scene = bpy.context.scene
        engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
        if engine == "workbench":
            scene.render.engine = "BLENDER_WORKBENCH"
            scene.display.shading.light = "STUDIO"
            scene.display.shading.color_type = "MATERIAL"
            scene.display.shading.show_shadows = True
        else:
            scene.render.engine = next(e for e in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE") if e in engines)
            try:
                scene.eevee.taa_render_samples = samples
            except Exception:
                pass
        scene.render.image_settings.file_format = "PNG"
        scene.render.film_transparent = False
        scene.render.resolution_percentage = 100
        world = bpy.data.worlds.new("fc_world")
        scene.world = world
        if world.node_tree is None:
            world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.30, 0.32, 0.35, 1)
            bg.inputs[1].default_value = 0.8
        self.objects = []
        for nm, rot, energy in (("fc_top", (8, 6, 0), 3.0), ("fc_key", (55, 0, 35), 1.6), ("fc_back", (60, 0, 215), 1.0)):
            ld = bpy.data.lights.new(nm, "SUN")
            ld.energy = energy
            ld.angle = math.radians(2.0)
            lo = bpy.data.objects.new(nm, ld)
            lo.rotation_euler = [math.radians(a) for a in rot]
            scene.collection.objects.link(lo)
            self.objects.append(lo)
        me = bpy.data.meshes.new("fc_floor")
        w, d, t = 1.5, 0.8, 0.12
        verts = [(-w, 0, -t), (w, 0, -t), (w, d, -t), (-w, d, -t), (-w, 0, 0), (w, 0, 0), (w, d, 0), (-w, d, 0)]
        faces = [(4, 5, 6, 7), (0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        me.from_pydata(verts, [], faces)
        me.update()
        self.floor = bpy.data.objects.new("fc_floor", me)
        scene.collection.objects.link(self.floor)
        self.floor.data.materials.append(self._floor_material())
        self.objects.append(self.floor)
        cd = bpy.data.cameras.new("fc_cam")
        cd.type = "ORTHO"
        cd.clip_start, cd.clip_end = 0.005, 20.0
        self.cam = bpy.data.objects.new("fc_cam", cd)
        scene.collection.objects.link(self.cam)
        scene.camera = self.cam
        self.objects.append(self.cam)
        hl = bpy.data.lights.new("fc_head", "SUN")
        hl.energy = 1.2
        hlo = bpy.data.objects.new("fc_head", hl)
        hlo.parent = self.cam
        hlo.rotation_euler = (math.radians(-12), math.radians(10), 0)
        scene.collection.objects.link(hlo)
        self.objects.append(hlo)
        pm = bpy.data.meshes.new("fc_plate")
        pm.from_pydata([(0, 0, 0), (1, 0, 0), (1, -1, 0), (0, -1, 0)], [], [(0, 3, 2, 1)])
        pm.update()
        self.plate = bpy.data.objects.new("fc_plate", pm)
        scene.collection.objects.link(self.plate)
        self.plate.parent = self.cam
        pm.materials.append(self._emission("fc_plate", (0.05, 0.055, 0.065, 1)))
        self.objects.append(self.plate)
        cu = bpy.data.curves.new("fc_label", "FONT")
        cu.align_x, cu.align_y = "LEFT", "TOP"
        self.label = bpy.data.objects.new("fc_label", cu)
        scene.collection.objects.link(self.label)
        self.label.parent = self.cam
        cu.materials.append(self._emission("fc_label", (0.95, 0.95, 0.92, 1)))
        self.objects.append(self.label)
        self.masks = []

    @staticmethod
    def _emission(name, color):
        m = bpy.data.materials.new(name)
        if m.node_tree is None:
            m.use_nodes = True
        nt = m.node_tree
        for n in list(nt.nodes):
            nt.nodes.remove(n)
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs[0].default_value = color
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(em.outputs[0], out.inputs[0])
        m.diffuse_color = color
        return m

    def _floor_material(self):
        m = bpy.data.materials.new("fc_grid")
        if m.node_tree is None:
            m.use_nodes = True
        m.diffuse_color = (0.72, 0.71, 0.66, 1)
        nt = m.node_tree
        N, Lk = nt.nodes, nt.links
        bsdf = N.get("Principled BSDF")
        bsdf.inputs["Roughness"].default_value = 0.85
        geo = N.new("ShaderNodeNewGeometry")
        tco = N.new("ShaderNodeTexCoord")
        wpos = N.new("ShaderNodeSeparateXYZ")
        Lk.new(geo.outputs["Position"], wpos.inputs[0])
        opos = N.new("ShaderNodeSeparateXYZ")
        Lk.new(tco.outputs["Object"], opos.inputs[0])
        nrm = N.new("ShaderNodeSeparateXYZ")
        Lk.new(geo.outputs["Normal"], nrm.inputs[0])

        def mnode(op, a, b=None, bval=None):
            n = N.new("ShaderNodeMath")
            n.operation = op
            if isinstance(a, (int, float)):
                n.inputs[0].default_value = a
            else:
                Lk.new(a, n.inputs[0])
            if b is not None:
                Lk.new(b, n.inputs[1])
            elif bval is not None:
                n.inputs[1].default_value = bval
            return n.outputs[0]

        def lines(coord, per_m, half_width):
            fr = mnode("FRACT", mnode("MULTIPLY", coord, bval=per_m))
            return mnode("GREATER_THAN", mnode("ABSOLUTE", mnode("SUBTRACT", fr, bval=0.5)), bval=0.5 - half_width)

        # top: world grid, 1 cm and 10 cm
        minor = mnode("MAXIMUM", lines(wpos.outputs[0], 100.0, 0.06), lines(wpos.outputs[1], 100.0, 0.06))
        major = mnode("MAXIMUM", lines(wpos.outputs[0], 10.0, 0.015), lines(wpos.outputs[1], 10.0, 0.015))
        fv = mnode("ADD", mnode("ADD", mnode("MULTIPLY", minor, bval=0.25), mnode("MULTIPLY", major, bval=0.2)), bval=0.5)
        # cut face: 5 mm and 1 cm across, 1 cm along, orange z=0 edge
        h5 = lines(opos.outputs[2], 200.0, 0.06)
        h10 = lines(opos.outputs[2], 100.0, 0.06)
        v10 = lines(opos.outputs[0], 100.0, 0.06)
        sv = mnode("ADD", mnode("ADD", mnode("MULTIPLY", mnode("MAXIMUM", h10, v10), bval=0.15),
                                mnode("MULTIPLY", h5, bval=0.1)), bval=0.05)
        edge = mnode("GREATER_THAN", opos.outputs[2], bval=-0.0012)
        sv = mnode("MAXIMUM", sv, mnode("MULTIPLY", edge, bval=0.4))
        top = mnode("GREATER_THAN", nrm.outputs[2], bval=0.5)
        f = mnode("ADD", mnode("MULTIPLY", fv, top), mnode("MULTIPLY", sv, mnode("SUBTRACT", 1.0, top)))
        ramp = N.new("ShaderNodeValToRGB")
        cr = ramp.color_ramp
        cr.interpolation = "CONSTANT"
        stops = ((0.0, (0.13, 0.15, 0.18)), (0.12, (0.25, 0.28, 0.32)), (0.18, (0.45, 0.49, 0.55)),
                 (0.38, (0.95, 0.42, 0.06)), (0.45, (0.72, 0.71, 0.66)), (0.72, (0.50, 0.49, 0.46)),
                 (0.92, (0.20, 0.20, 0.22)))
        cr.elements[0].position, cr.elements[0].color = stops[0][0], stops[0][1] + (1,)
        cr.elements[1].position, cr.elements[1].color = stops[1][0], stops[1][1] + (1,)
        for pos, col in stops[2:]:
            e = cr.elements.new(pos)
            e.color = col + (1,)
        Lk.new(f, ramp.inputs[0])
        Lk.new(ramp.outputs[0], bsdf.inputs["Base Color"])
        return m

    def add_masks(self, meshes, P0, ymid, zcut):
        """Vertex groups for each side's lower body and a (disabled) Mask modifier on each skinned mesh."""
        off = 0
        for o in meshes:
            n = len(o.data.vertices)
            Pm = P0[off:off + n]
            off += n
            for s, sgn in (("L", 1.0), ("R", -1.0)):
                idx = np.where(((Pm[:, 1] - ymid) * sgn > 0) & (Pm[:, 2] < zcut))[0]
                g = o.vertex_groups.new(name=f"fc_lower_{s}")
                if len(idx):
                    g.add([int(i) for i in idx], 1.0, "REPLACE")
            m = o.modifiers.new("fc_mask", "MASK")
            m.invert_vertex_group = True
            m.show_viewport = m.show_render = False
            self.masks.append((o, m))

    def hide_side(self, side):
        """Hide one side's lower body (None shows everything; positions must be read with nothing hidden)."""
        for o, m in self.masks:
            if side is None:
                m.show_viewport = m.show_render = False
            else:
                m.vertex_group = f"fc_lower_{side}"
                m.show_viewport = m.show_render = True

    def place_floor(self, center, h):
        """Cut the floor through `center` across the horizontal view direction `h` (the slab lies beyond it)."""
        h = unit(np.array([h[0], h[1], 0.0]))
        r = np.cross(h, [0.0, 0.0, 1.0])
        M = Matrix(((r[0], h[0], 0.0, center[0]), (r[1], h[1], 0.0, center[1]), (0.0, 0.0, 1.0, 0.0),
                    (0.0, 0.0, 0.0, 1.0)))
        self.floor.matrix_world = M

    def aim(self, target, view_dir, ortho_scale, res, keep=None):
        """Orthographic camera looking along view_dir (unit, camera -> target) at target. With `keep` (the framed
        points), everything more than 3 cm nearer the camera than them is clipped away, so a body lying or a leg
        crossing in front of the boot doesn't hide it."""
        sc = self.scene
        sc.render.resolution_x, sc.render.resolution_y = res
        v = Vector(view_dir).normalized()
        self.cam.location = Vector(target) - v * 3.0
        self.cam.rotation_euler = v.to_track_quat("-Z", "Y").to_euler()
        self.cam.data.ortho_scale = ortho_scale
        self.clip = 0.005
        if keep is not None and len(keep):
            depth = (np.asarray(keep, float) - np.array(self.cam.location)) @ np.array(v)
            self.clip = max(0.005, float(depth.min()) - 0.03)
        self.cam.data.clip_start = self.clip

    @staticmethod
    def band(res):
        """Label band: (text size, band height) as shares of the frame height."""
        w, h = res
        size = 0.046 if w > h else 0.036
        return size, 3 * 1.18 * size + 0.035

    def set_label(self, text, ortho_scale, res):
        w, h = res
        half_w, half_h = (ortho_scale / 2, ortho_scale / 2 * h / w) if w >= h else (ortho_scale / 2 * w / h, ortho_scale / 2)
        size, bh = self.band(res)
        fh = 2 * half_h
        self.label.data.body = text
        self.label.data.size = size * fh
        z = getattr(self, "clip", 0.005)  # a hair past the near clip plane, so nothing left unclipped covers it
        self.label.location = (-half_w + 0.012 * fh, half_h - 0.014 * fh, -(z + 0.000005))
        self.label.rotation_euler = (0, 0, 0)
        self.plate.location = (-half_w, half_h, -(z + 0.00001))
        self.plate.scale = (2 * half_w, bh * fh, 1.0)

    def shoot(self, path):
        self.scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    def cleanup(self):
        for o, m in self.masks:
            try:
                o.modifiers.remove(m)
                for s in "LR":
                    g = o.vertex_groups.get(f"fc_lower_{s}")
                    if g:
                        o.vertex_groups.remove(g)
            except ReferenceError:
                pass
        self.masks = []
        for ob in self.objects:
            try:
                bpy.data.objects.remove(ob, do_unlink=True)
            except ReferenceError:
                pass
        self.objects = []


def view_frame(d, l, view, sgn, elev):
    """Camera axes for a view of one foot: returns (view_dir, right, up, horizontal view direction)."""
    out = l * sgn
    if view == "side":
        h = -out
    elif view == "front":
        h = -d
    else:
        h = d
    e = math.radians(elev)
    vd = unit(h * math.cos(e) - np.array([0, 0, 1.0]) * math.sin(e))
    right = unit(np.cross(vd, [0, 0, 1.0]))
    up = np.cross(right, vd)
    return vd, right, up, h


def frame_shot(P, right, base_scale, res, floor_pad=0.2, top_pad=0.17, near=None):
    """Target and ortho scale so the posed points, and the floor under them when they are within `near` of it
    (always when near is None), fit below the label band."""
    w, h = res
    wf, hf = (1.0, h / w) if w >= h else (w / h, 1.0)  # frame width and height per unit of ortho scale
    x = P @ right
    xmin, xmax = float(x.min()), float(x.max())
    zlow = float(P[:, 2].min())
    zmin, zmax = (min(zlow, 0.0) if near is None or zlow <= near else zlow), float(P[:, 2].max())
    avail = 1.0 - floor_pad - top_pad
    sc = max(base_scale, 1.15 * (xmax - xmin) / wf, 1.04 * (zmax - zmin) / (hf * avail))
    frame_h = sc * hf
    zc = zmin - floor_pad * frame_h + frame_h / 2
    c = P.mean(0)
    t = c + right * ((xmin + xmax) / 2 - c @ right)
    t[2] = zc
    return t, sc


def tile(out, files, cols, cw, ch, quality=3):
    """Tile images into one JPEG with ffmpeg: `cols` per row, column widths cw (int or list), row height ch."""
    files = [f for f in files if f and os.path.exists(f)]
    if not files:
        return None
    widths = list(cw) if isinstance(cw, (list, tuple)) else [cw] * cols
    xs = [sum(widths[:k]) for k in range(cols)]
    n = len(files)
    args = [FFMPEG, "-loglevel", "error", "-y"]
    for f in files:
        args += ["-i", f]
    fc = "".join(f"[{i}]scale={widths[i % cols]}:{ch}:force_original_aspect_ratio=decrease,"
                 f"pad={widths[i % cols]}:{ch}:(ow-iw)/2:(oh-ih)/2:color=0x505050[s{i}];" for i in range(n))
    if n == 1:
        fc += "[s0]copy"
    else:
        fc += "".join(f"[s{i}]" for i in range(n)) + f"xstack=inputs={n}:layout=" + "|".join(
            f"{xs[i % cols]}_{(i // cols) * ch}" for i in range(n)) + ":fill=0x505050"
    args += ["-filter_complex", fc, "-frames:v", "1", "-q:v", str(quality), out]
    try:
        subprocess.run(args, check=True)
        return out
    except Exception as e:
        print("foot_check: ffmpeg tiling failed:", e)
        return None


def safe(s):
    return "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in s)[:40]


FLOOR_NEAR = 1.5  # renders keep the floor in view while the boot's lowest point is within 1.5 foot lengths of it
RES = {"side": (800, 450), "front": (450, 450), "back": (450, 450)}
ELEV = {"side": 5.0, "front": 8.0, "back": 8.0}


def _shot(stage, P, foot, d, l, view, res, base, near=None):
    """Aim at one foot: cut the floor through the boot's middle across the view, frame the lower leg (and the
    floor when the boot is within `near` of it)."""
    vd, right, up, h = view_frame(d, l, view, foot.sgn, ELEV.get(view, 5.0))
    Pf = P[foot.frame_idx]
    stage.place_floor(P[foot.idx].mean(0), h)
    tgt, sc = frame_shot(Pf, right, base, res, top_pad=Stage.band(res)[1] + 0.02, near=near)
    stage.aim(tgt, vd, sc, res, keep=Pf)
    return sc


def contact_state(planted, low, floating=False):
    """Words for a frame: planted; floating, held still (planted on its own level, never near the floor);
    touching, sliding (at or below +5 mm but moving too fast to count as planted); off floor."""
    if planted:
        return "floating, held still" if floating else "planted"
    return "touching, sliding" if low <= TOUCH_H else "off floor"


def _label(tag, name, f, s, view, state, S, i):
    return (f"{tag} {name} f{f} {s} {view}  {state}\n"
            f"pitch {S['pitch'][i]:+.1f}  roll {S['roll'][i]:+.1f}  toe {S['toe_bone'][i]:+.1f} deg\n"
            f"heel {1000 * S['heel'][i]:+.1f}  ball {1000 * S['ball'][i]:+.1f}  low {1000 * S['low'][i]:+.1f} mm")


def _entry(out, path, name, f, s, view, why, state, S, i):
    return {"image": os.path.relpath(path, out), "action": name, "frame": int(f), "foot": s, "view": view,
            "why": why, "planted": state in ("planted", "floating, held still"), "state": state,
            "pitch": r1(S["pitch"][i]), "roll": r1(S["roll"][i]),
            "heel_mm": r1(1000 * S["heel"][i]), "ball_mm": r1(1000 * S["ball"][i]),
            "toe_mm": r1(1000 * S["toe"][i]), "low_mm": r1(1000 * S["low"][i]),
            "toe_bone": r1(S["toe_bone"][i]), "toe_mesh": r1(S["toe_mesh"][i])}


def render_report(rep, arm, out, tag, moments=6, views=("side", "front", "back"), worst=True, strips=True,
                  engine="eevee", log=print):
    """Close-ups of each foot at the chosen moments (evenly spread, plus each foot's worst planted pitch and
    deepest frame), 8-frame side strips for cyclic clips, and contact sheets. Returns the index entries."""
    ctx = rep["_ctx"]
    feet, meshes = ctx["feet"], ctx["meshes"]
    rdir, sdir = os.path.join(out, "renders"), os.path.join(out, "sheets")
    os.makedirs(rdir, exist_ok=True)
    os.makedirs(sdir, exist_ok=True)
    stage = Stage(engine)
    stage.add_masks(meshes, ctx["P0"], ctx["ymid"], 0.45 * ctx["H"])
    index = []
    acts = {a.name: a for a in armature_actions(arm)}
    t0 = time.time()
    n_img = 0
    scene = bpy.context.scene
    try:
        for name, ar in rep["actions"].items():
            act = acts[name]
            frames = ar["_frames"]
            T = len(frames)
            picks = [(int(round((T - 1) * (k + 0.5) / moments)), "even") for k in range(moments)] if moments > 0 else []
            if worst:
                for s in "LR":
                    S, c = ar["_series"][s], ar["_contact"][s]
                    if c.any():
                        pi = np.where(c)[0]
                        picks.append((int(pi[np.argmax(np.abs(S["pitch"][pi]))]), f"worst planted pitch {s}"))
                    picks.append((int(np.argmin(S["low"])), f"deepest {s}"))
            chosen = {}
            for i, why in sorted(picks):
                if i not in chosen:
                    chosen[i] = why
                elif why not in chosen[i]:
                    chosen[i] += "; " + why
            chosen = sorted(chosen.items())
            imgs = []
            with SoloAction(arm, act):
                for i, why in chosen:
                    f = frames[i]
                    stage.hide_side(None)
                    scene.frame_set(f)
                    P = posed_positions(meshes)
                    for s in "LR":
                        foot = feet[s]
                        S = ar["_series"][s]
                        c = contact_state(bool(ar["_contact"][s][i]), float(S["low"][i]),
                                          bool(ar["feet"][s].get("floating")))
                        yaw = math.radians(S["yaw"][i])
                        d = np.array([math.cos(yaw), math.sin(yaw), 0.0])
                        l = np.array([-d[1], d[0], 0.0])
                        stage.hide_side("R" if s == "L" else "L")
                        for view in views:
                            res = RES.get(view, (600, 450))
                            base = (1.75 if view == "side" else 1.05) * foot.L
                            sc = _shot(stage, P, foot, d, l, view, res, base, near=FLOOR_NEAR * foot.L)
                            stage.set_label(_label(tag, name, f, s, view, c, S, i), sc, res)
                            fn = (f"{tag}_{safe(name)}_f{f:04d}_{s}_{view}_p{S['pitch'][i]:+.1f}_"
                                  f"h{1000 * S['heel'][i]:+.1f}mm.png")
                            path = os.path.join(rdir, fn)
                            stage.shoot(path)
                            n_img += 1
                            imgs.append(path)
                            index.append(_entry(out, path, name, f, s, view, why, c, S, i))
                cw = [356 if v == "side" else 200 for v in views] * 2
                sheet = tile(os.path.join(sdir, f"{tag}_{safe(name)}_sheet.jpg"), imgs, 2 * len(views), cw, 200)
                if sheet:
                    index.append({"image": os.path.relpath(sheet, out), "action": name, "sheet": True,
                                  "what": f"contact sheet: {len(chosen)} moments (rows) x L {', '.join(views)} | "
                                          f"R {', '.join(views)} (columns)"})
                if strips and ar["cyclic"]:
                    for s in "LR":
                        foot = feet[s]
                        S = ar["_series"][s]
                        pick = [int(round(k * (T - 1) / 8.0)) for k in range(8)]
                        stage.hide_side(None)
                        Ps = []
                        for i in pick:
                            scene.frame_set(frames[i])
                            Ps.append(posed_positions(meshes))
                        stage.hide_side("R" if s == "L" else "L")
                        rs = (420, 320)
                        vd, right, up, h = view_frame(foot.d0, foot.l0, "side", foot.sgn, ELEV["side"])
                        span = max(float(np.ptp(Q[foot.frame_idx] @ right)) for Q in Ps)
                        lows = [float(Q[foot.frame_idx][:, 2].min()) for Q in Ps]
                        highs = [float(Q[foot.frame_idx][:, 2].max()) for Q in Ps]
                        follow = max(lows) > FLOOR_NEAR * foot.L  # a boot leaves the floor far behind (a climb)
                        if follow:  # each tile frames its own boot, with the floor when it is near
                            bases = [min(lo, 0.0) if lo <= FLOOR_NEAR * foot.L else lo for lo in lows]
                            zext = max(hi - b for hi, b in zip(highs, bases))
                        else:  # one fixed frame from the floor up, so heights compare across tiles
                            bases = [min(0.0, min(lows))] * len(Ps)
                            zext = max(highs) - bases[0]
                        zmin = bases[0]
                        _, bh = Stage.band(rs)
                        sc = max(1.6 * foot.L, 1.15 * span, 1.04 * zext / ((rs[1] / rs[0]) * (1 - 0.2 - bh)))
                        frame_h = sc * rs[1] / rs[0]
                        tiles = []
                        for k, i in enumerate(pick):
                            scene.frame_set(frames[i])
                            Pf = Ps[k][foot.frame_idx]
                            c0 = Pf.mean(0)
                            t = c0 + right * ((float((Pf @ right).min()) + float((Pf @ right).max())) / 2 - c0 @ right)
                            t[2] = bases[k] - 0.2 * frame_h + frame_h / 2
                            stage.place_floor(Ps[k][foot.idx].mean(0), h)
                            stage.aim(t, vd, sc, rs, keep=Pf)
                            planted = contact_state(bool(ar["_contact"][s][i]), float(S["low"][i]),
                                                    bool(ar["feet"][s].get("floating")))
                            stage.set_label(f"{name} f{frames[i]} {s}  {planted}\n"
                                            f"pitch {S['pitch'][i]:+.1f}  heel {1000 * S['heel'][i]:+.1f} mm\n"
                                            f"toe {S['toe_bone'][i]:+.1f} deg  low {1000 * S['low'][i]:+.1f} mm", sc, rs)
                            fn = (f"{tag}_{safe(name)}_strip{s}_{k}_f{frames[i]:04d}_p{S['pitch'][i]:+.1f}_"
                                  f"h{1000 * S['heel'][i]:+.1f}mm.png")
                            path = os.path.join(rdir, fn)
                            stage.shoot(path)
                            n_img += 1
                            tiles.append(path)
                            index.append(_entry(out, path, name, frames[i], s, "side (strip)", f"strip {k + 1}/8",
                                                planted, S, i))
                        st = tile(os.path.join(sdir, f"{tag}_{safe(name)}_strip_{s}.jpg"), tiles, 8, 420, 320)
                        if st:
                            index.append({"image": os.path.relpath(st, out), "action": name, "sheet": True,
                                          "what": f"motion strip, {s} foot, side view from the outside, 8 frames "
                                                  "evenly across the clip, same scale, the camera following the foot"
                                                  + (" (up too: the boot leaves the floor, so each tile frames its own "
                                                     "boot)" if follow else "")})
            log(f"  rendered {name}: {len(chosen)} moments ({n_img} images so far, {time.time() - t0:.0f}s)")
    finally:
        stage.cleanup()
    return index


def index_md(index, rep, tag):
    L = [f"# Foot check renders: {tag}", "",
         f"Model {rep.get('model', '')}, height {rep['height_m']} m. Every number at final size. Pitch + = toe up; "
         "heel/ball/low = lowest boot point of that region above the floor (mm, negative = in the floor); toe = "
         "ToeBase bend vs the foot (deg, + = toes up). The floor's top is z=0 (1 cm grid, 10 cm bold lines, fixed "
         "to the world); it is cut away through the middle of the boot, so the near half of the boot shows against "
         "the cut face (orange line = z=0, lines every 5 mm below it, 1 cm across). The other leg is hidden below the "
         "hips, and anything more than 3 cm nearer the camera than the framed lower leg is clipped away (a body lying "
         "or a leg crossing in front of the boot). Side = from the outside of that foot; front and back along the "
         "boot's heading at that frame. When the "
         "boot is more than 1.5 foot lengths above the floor, the picture frames the boot alone (the floor is out of "
         "view; the low number gives the height). Contact: planted; touching, sliding (at or below +5 mm but moving "
         "too fast to count as planted); off floor; floating, held still (a foot that never comes near the floor, "
         "planted on its own lowest level).", ""]
    acts = []
    for e in index:
        if e["action"] not in acts:
            acts.append(e["action"])
    for a in acts:
        L.append(f"## {a}")
        L.append("")
        for e in index:
            if e["action"] == a and e.get("sheet"):
                L.append(f"- [{os.path.basename(e['image'])}]({e['image']}): {e['what']}")
        L.append("")
        L.append("| image | frame | foot | view | why | contact | pitch | roll | heel mm | ball mm | toe mm | low mm | toe bend bone | toe bend mesh |")
        L.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
        for e in index:
            if e["action"] == a and not e.get("sheet"):
                L.append(f"| [{os.path.basename(e['image'])}]({e['image']}) | {e['frame']} | {e['foot']} | {e['view']} | {e['why']} | "
                         f"{e.get('state', 'planted' if e['planted'] else 'off floor')} | {e['pitch']} | {e['roll']} | {e['heel_mm']} | {e['ball_mm']} | "
                         f"{e['toe_mm']} | {e['low_mm']} | {e['toe_bone']} | {e['toe_mesh']} |")
        L.append("")
    return "\n".join(L) + "\n"


# ----------------------------------------------------------------------------------------------- CLI
def _kv_list(s):
    out = {}
    for item in (s or "").split(","):
        if "=" in item:
            k, v = item.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def main(argv):
    p = argparse.ArgumentParser(prog="foot_check.py", description="The studio's foot check.")
    p.add_argument("model")
    p.add_argument("--height", type=float, help="final standing height in metres (scales the armature object)")
    p.add_argument("--out", required=True)
    p.add_argument("--actions", help="comma-separated action names (default: all)")
    p.add_argument("--parts", help="part map: a JSON file, a segmented model or a folder holding one")
    p.add_argument("--part-roles", help="name=role,... to override part roles")
    p.add_argument("--hard-parts", default="all", choices=("legs", "all"),
                   help="which hard parts of the part map get the rigidity and cloth checks: all (default) or below the knees")
    p.add_argument("--motion", help="feet.py's motion JSON for this GLB (loops, classes, travel, surfaces)")
    p.add_argument("--source", action="append", default=[],
                   help="a source clip file the build's clips came from (repeatable; looked in first, in the order "
                        "given, then the part map's mesh source): the clips cloth_stretch and hard_sink are judged "
                        "against")
    p.add_argument("--source-last", action="append", default=[],
                   help="1.8: a source clip file looked in after the part map's mesh source (repeatable): for clips "
                        "no Tripo file has, such as the driver's push (its no-feet build)")
    p.add_argument("--sub", type=int, default=1, help="also sample N-1 points between keys (2: half frames)")
    p.add_argument("--class", dest="classes", help="name=class,... (walk, push, run, turn, jump, climb, fall, seated, standing, other)")
    p.add_argument("--cyclic", default="", help="comma-separated actions to treat as loops")
    p.add_argument("--not-cyclic", default="", help="comma-separated actions to treat as one-shots")
    p.add_argument("--spec", action="store_true", help="check against the NATURAL FOOT SPEC and list failures")
    p.add_argument("--renders", action="store_true", help="close-ups, motion strips, contact sheets, INDEX.md")
    p.add_argument("--moments", type=int, default=6)
    p.add_argument("--views", default="side,front,back")
    p.add_argument("--no-worst", action="store_true", help="don't add each foot's worst frames to the moments")
    p.add_argument("--no-strips", action="store_true")
    p.add_argument("--engine", default="eevee", choices=("eevee", "workbench"))
    p.add_argument("--tag", help="file-name prefix (default: from the model's name)")
    p.add_argument("--fps", type=int, help="sample at this rate (default: the rate the file was keyed at)")
    p.add_argument("--strict", action="store_true", help="exit 1 if --spec finds an S1 failure")
    a = p.parse_args(argv)
    os.makedirs(a.out, exist_ok=True)
    t0 = time.time()
    arm, fps = load_glb(a.model, a.fps)
    tag = a.tag or safe(os.path.splitext(os.path.basename(a.model))[0])
    print(f"foot_check {TOOL_VERSION}: {a.model} at {fps} fps")
    measure.keep_scale = True  # the CLI keeps the final size for the renders
    SOURCES[:] = [os.path.abspath(x) for x in a.source]
    SOURCES_LAST[:] = [os.path.abspath(x) for x in a.source_last]
    rep = measure(arm, height=a.height, actions=[x for x in (a.actions or "").split(",") if x] or None,
                  parts=a.parts, classes=_kv_list(a.classes), cyclic=[x for x in a.cyclic.split(",") if x],
                  not_cyclic=[x for x in a.not_cyclic.split(",") if x], part_roles=_kv_list(a.part_roles),
                  hard_scope=a.hard_parts, motion=a.motion, sub=a.sub)
    rep["model"] = os.path.abspath(a.model)
    rep["motion_file"] = os.path.abspath(a.motion) if a.motion else None
    rep["tag"] = tag
    fails = spec_check(rep) if a.spec else None
    index = None
    if a.renders:
        index = render_report(rep, arm, a.out, tag, a.moments, tuple(v for v in a.views.split(",") if v),
                              not a.no_worst, not a.no_strips, a.engine)
    js = strip_private(rep)
    if fails is not None:
        js["spec"] = {"failures": fails, "counts": {k: sum(1 for f in fails if f["severity"] == k) for k in ("S1", "S2", "S3")}}
    with open(os.path.join(a.out, "foot_check.json"), "w") as f:
        json.dump(js, f, indent=1, default=lambda o: o.tolist() if hasattr(o, "tolist") else str(o))
    sm = summary_md(rep)
    with open(os.path.join(a.out, "summary.md"), "w") as f:
        f.write(sm)
    print(sm)
    if fails is not None:
        sp = spec_md(fails)
        with open(os.path.join(a.out, "spec.md"), "w") as f:
            f.write(sp)
        print(sp)
    if index is not None:
        with open(os.path.join(a.out, "INDEX.md"), "w") as f:
            f.write(index_md(index, rep, tag))
    print(f"foot_check: wrote {a.out} in {time.time() - t0:.0f}s")
    if a.strict and fails and any(f["severity"] == "S1" for f in fails):
        sys.exit(1)


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
