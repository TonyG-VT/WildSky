"""Writes characters.json, the manifest of the M1 character and creature files (ruling M12): one entry per file,
with its source and how it was made, its clips (name, length, whether it loops), its sockets and marked nodes,
its size, what the checks found and its known flaws, one line each.

Everything measured comes from the checks check_all.sh writes in checks/ (validate.json, khronos.json, blender/,
feet/, climb/, clips.json, skywright-assembly.json), read here; the sources' hashes, sizes and times are read from
disk when this runs. The known flaws come from the paused runs' last reports and critiques: they are written out in
FLAWS below, each with the key of the report it comes from (SOURCES); the feet lines are made from the foot
check's own readings (feet_lines), and a few lines from this folder's own checks are marked as such. Nothing here
judges anything the checks and reports did not, and nothing is fixed.

Usage (standard library only):
  /opt/homebrew/bin/python3 -I -B write_manifest.py --dir art/3d/m1/characters --out art/3d/m1/characters/characters.json
"""

import argparse
import datetime
import hashlib
import json
import os
import struct
import sys

sys.dont_write_bytecode = True

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(HERE))))
STUDIO = os.path.dirname(REPO)
HOME = os.path.expanduser("~")
RUNS = os.path.join(HOME, "ai-runs")
MP = os.path.join(STUDIO, ".helpers", "motion-proof")
JOURNALS = os.path.join(HOME, ".claude", "projects", "-Users-tony-guillaro-Code-nerdy-games",
                        "5ec1b36a-e954-4b31-95d7-e43d0cdb1fa0", "subagents", "workflows")
LOOP_MM = 1.0

# ---------------------------------------------------------------------------------------------------------------
# Where things come from. Paths inside the repo are relative to it; the others are absolute. "#N" is a line of a
# workflow journal (one JSON result per line).
SOURCES = {
    "rulings": (f"{RUNS}/m1-min/rulings.md",
                "the lead's rulings for the cut M1; M12 says how the shared assets are made and that their known "
                "flaws are listed in the manifest's notes, not fixed"),
    "spec": (f"{RUNS}/m1-min/kit-0.12.0/m1-roost.yaml",
             "the kit 0.12.0's spec, frozen before the cut: assets.list (characters, creatures), assets.details "
             "(marked_nodes, gearling_parts, sizes), player.verbs, rafi.tally.chalking"),
    "hands-fix-5": (f"{RUNS}/hands/fix-5/r6/final7",
                    "hands fix 5's final files (sky_final7.glb, rafi_final7.glb) with the round's own checks"),
    "hands-review-6": (f"{RUNS}/hands/review-6/INDEX.md",
                       "review 6 of the hands, after fix round 5 (the hands run's latest review set): all 51 "
                       "round-5 findings (6 S2, 45 S3) with their status, what got worse, every S3 left and the "
                       "notes for the lead"),
    "characters-readme": ("art/3d/characters/README.md",
                          "the characters README written with hands fix 5's files (2026-11-05 22:46): the clips, "
                          "the hand poses, the sockets, Rafi's chalk board and its Known issues"),
    "climb-round-8b": (f"{MP}/local/out/REPORT.md",
                       "the motion proof's report, its round 8b section (the r8c files): the builder's and the "
                       "referee's results, the face and hair table, the joins, the shorter first step"),
    "climb-readme": (f"{MP}/tools/anim/README.md",
                     "the motion proof's tools README: the six climb clips, their extras, and its Known problems "
                     "(round 8b)"),
    "climb-check-here": ("art/3d/m1/characters/checks/climb",
                         "the motion proof's clearance referee (clearance_check.py, 2 mm), run here on "
                         "skywright.glb's climb clips and on round 8b's published skywright-climb.glb"),
    "feet-integration": (f"{RUNS}/feet/integration.md",
                         "the feet run's changes to tools/art/character_kit.py, for the lead to make once the hands "
                         "workflow has finished with it (tested in the feet run's fix round 6); none of them is in "
                         "these files"),
    "feet-fix-6": (f"{RUNS}/feet/fix-6/fc",
                   "the feet run's fix round 6 foot checks: src_sky and src_rt on its builds without its changes, "
                   "kit_sky and kit_rafi on its builds with them"),
    "foot-check-here": ("art/3d/m1/characters/checks/feet",
                        "the studio foot check (tools/art/foot_check.py, a copy, run as the feet run ran it) on "
                        "skywright.glb and rafi.glb"),
    "tassel-critic-look": (f"{JOURNALS}/wf_01e4eeca-b71/journal.jsonl#31",
                           "the Tassel run's look critic, round 3, on tassel.glb 1f916242 (its renders: "
                           f"{RUNS}/tassel/fix4/critic-look/r3)"),
    "tassel-critic-asset": (f"{JOURNALS}/wf_01e4eeca-b71/journal.jsonl#33",
                            "the Tassel run's asset critic, round 3, on tassel.glb 1f916242 (its files: "
                            f"{RUNS}/tassel/fix4/critic-asset/r3)"),
    "tassel-critic-motion": (f"{JOURNALS}/wf_01e4eeca-b71/journal.jsonl#35",
                             "the Tassel run's motion critic, round 3, on tassel.glb 1f916242 (its files: "
                             f"{RUNS}/tassel/fix4/critic-motion/r3)"),
    "tassel-run": (f"{RUNS}/tassel/fix4",
                   "the Tassel run's newest round: fix-2 built this file; fix-3 was cut off, leaving only an empty "
                   "look/ folder (2026-11-06 00:32)"),
    "tassel-readme": ("art/3d/tassel/README.md",
                      "Tassel's README (2026-11-05 22:20): the lead's rulings, Left for the lead, Known leftovers"),
    "gearlings-open": (f"{RUNS}/gearlings/polish/open-findings.json",
                       "the 41 findings left open after the Gearlings' round-4 critique: the polish run's list"),
    "polish-light": (f"{JOURNALS}/wf_cf9d68b0-012/journal.jsonl#3", "the Gearlings polish run's light step's report"),
    "polish-tooling": (f"{JOURNALS}/wf_cf9d68b0-012/journal.jsonl#6", "the polish run's tooling step's report"),
    "polish-motion": (f"{JOURNALS}/wf_cf9d68b0-012/journal.jsonl#9", "the polish run's motion step's report"),
    "polish-cubby": (f"{JOURNALS}/wf_cf9d68b0-012/journal.jsonl#12", "the polish run's Cubby step's report"),
    "polish-yawn": (f"{JOURNALS}/wf_cf9d68b0-012/journal.jsonl#39", "the polish run's Yawn step's report"),
    "polish-boing": (f"{JOURNALS}/wf_cf9d68b0-012/journal.jsonl#42", "the polish run's Boing step's report"),
    "champ-polish": (f"{RUNS}/gearlings/polish/champ/r3",
                     "Champ's polish, round 3: brepo.sh built champ.glb (repo2.log: 'KIT DONE Champ: 0 errors, 3 "
                     "warnings'); its checks on that file are in checks/fin4; the round left no report"),
    "gearlings-readme": ("art/3d/gearlings/README.md",
                         "the Gearlings README (2026-11-02 01:38), written before the polish run"),
    "clips-here": ("art/3d/m1/characters/checks/clips.json", "clip_report.py's measures on these files"),
    "blender-here": ("art/3d/m1/characters/checks/blender",
                     "blender_check.py: Blender 5.2's glTF importer and its playback against the spec's"),
    "khronos-here": ("art/3d/m1/characters/checks/khronos.json", "the Khronos glTF-Validator on these files"),
    "assembly-here": ("art/3d/m1/characters/checks/skywright-assembly.json",
                      "assemble_skywright.py's log: the skeleton comparison, what it copied and its checks"),
}

# ---------------------------------------------------------------------------------------------------------------
# The files, in the spec's order: its characters list (skywright, tassel, rafi) puts the player first; the
# Gearlings follow as gearling.01 to gearling.10.
G = "art/3d/gearlings"
PEOPLE_AXES = ("metres, +Y up. He faces +X at rest (in the kit's frame a facing of 90 degrees: a turn about +Y "
               "from +Z toward +X; glTF's own convention is +Z), his left at -Z and his right at +Z; the origin is "
               "on the floor under him at rest, and the clips stand him in different places (characters README, "
               "Axes, size and the root)")
GEARLING_AXES = ("metres, +Y up, +Z the Gearling's forward and +X its own left (assets.details.gearling_parts); "
                 "the root node, named after its id, stands at the floor centre")

FILES = [
    {"id": "skywright", "name": "the Skywright", "file": "skywright.glb", "kind": "person",
     "spec_list": "characters",
     "inputs": [(f"{RUNS}/hands/fix-5/r6/final7/sky_final7.glb", "hands fix 5's newest Skywright (82 joints)"),
                (f"{MP}/local/out/skywright-climb.glb",
                 "the motion proof's round 8b climb file (final tag r8c): the six trellis climb clips")],
     "same_bytes_as": [("art/3d/characters/skywright.glb", 0)],
     "how_made": (
         "assemble_skywright.py (standard library, through gltf_io.py), as ruling M12 says. It compared the two "
         "skeletons first: the same 82 joints in the same order with the same parents; rest translations within "
         "0.0443 mm and rotations within 0.00069 degrees; inverse bind matrices within 0.0566 mm and 0.00065 "
         "degrees, inside the brief's 0.1 mm and 0.01 degrees. So it copied the six climb clips onto the newest "
         "file's rig unchanged: their key data byte for byte into new buffer views, their channels on the joints "
         "of the same names (the same indices), their extras kept. It renamed the newest file's clip climb "
         "(Tripo's ledge climb) to mantle, the auto-mantle's stand-in, keys untouched, with extras saying so. It "
         "added vis.00 to vis.31, which the file did not have, as empty nodes, each a child of the bone it sits "
         "on and placed at the rest position of a skin vertex: head 5, neck 1, torso 8, arms 8, legs 10. Each "
         "vertex is on the outside of its body part (within 2.5 cm of a ray out from inside it and 1 cm of the "
         "outermost skin there, with at least half its weight on that part's joints), the vertex and joint pair "
         "whose node stays closest to the skin over every frame of every clip. Everything else is the newest "
         "file's, byte for byte, checked after writing: its nodes unchanged, its 16 clips and the 6 climb clips "
         "byte-identical to their sources, its mesh, skin and materials unchanged, its binary a byte-identical "
         "prefix of the new one, and each vis node within 0.0008 mm of its vertex at rest (checks/"
         "skywright-assembly.json)."),
     "axes": PEOPLE_AXES},
    {"id": "tassel", "name": "Tassel", "file": "tassel.glb", "kind": "companion", "spec_list": "characters",
     "inputs": [("art/3d/tassel/tassel.glb", "Tassel's game file, built by tools/art/tassel_kit.py")],
     "how_made": (
         "Copied unchanged from art/3d/tassel/tassel.glb, as ruling M12 says. The Tassel run's fix round 4, step "
         "fix-2, wrote it on 2026-11-05 at 21:00 with tools/art/tassel_kit.py (last changed 20:23, not since). "
         "The run was then paused: fix-3 left only an empty look/ folder (2026-11-06 00:32) and changed nothing "
         "in the file. The round-3 critics judged these same bytes (sha256 1f916242...), and the asset critic's "
         "own rebuild was byte-identical. It loads whole in Blender and in this folder's spec reader, and its "
         "contact sheet looks right, so it is used as it is: it is the last good copy."),
     "axes": ("metres, +Y up; its face looks along +Z (the spec) and +X is its own left; two scene roots, tassel "
              "(the bead, cap, knot and eyes, the bead's centre at the origin) and tail (the tail's joint chain and "
              "its skinned mesh)")},
    {"id": "rafi", "name": "Rafi", "file": "rafi.glb", "kind": "person", "spec_list": "characters",
     "inputs": [(f"{RUNS}/hands/fix-5/r6/final7/rafi_final7.glb", "hands fix 5's final Rafi (82 joints)")],
     "same_bytes_as": [("art/3d/characters/rafi.glb", 0)],
     "how_made": (
         "Copied unchanged from hands fix 5's rafi_final7.glb, as ruling M12 says (the same bytes as the repo's "
         "art/3d/characters/rafi.glb). His chalk clips' extras already give chalk_touch_s and chalk_lift_s (the "
         "spec's rafi.tally.chalking), so nothing was added; clip_report.py measured them against the clips "
         "(chalk below)."),
     "axes": PEOPLE_AXES},
]
MOTION_FIXED = ["AQ-26 (the tooling step: closed parts single-sided)",
                "the motion step's work, which its report names by the polish rulings, not by finding ids: the "
                "run and the walk-to-run rule (L1, toward MOT2-01), the strobe rule, Tock's pendulum (L2), the "
                "L13 items and the drop clips (L14)"]
GEARLINGS = [
    ("cubby", "polish-cubby", "the Gearlings polish run's Cubby step", ["AQ-16", "AQ-17", "AQ-26", "AQ-27", "DC-23"]),
    ("yawn", "polish-yawn", "the polish run's Yawn step",
     ["AQ-08", "AQ-16", "AQ-17", "AQ-24", "AQ-26", "AQ-28", "DC-19", "DC-21", "MOT2-09", "MOT2-10", "MOT2-15",
      "MOT3-03"]),
    ("champ", "champ-polish", "Champ's polish, round 3 (brepo.sh)", []),
    ("boing", "polish-boing", "the polish run's Boing step", ["AQ-16", "AQ-17", "AQ-26", "MOT2-12"]),
    ("dandy", "polish-motion", "the polish run's motion step", MOTION_FIXED),
    ("nugget", "polish-motion", "the polish run's motion step", MOTION_FIXED),
    ("zoom", "polish-motion", "the polish run's motion step", MOTION_FIXED),
    ("wag", "polish-motion", "the polish run's motion step", MOTION_FIXED),
    ("hike", "polish-motion", "the polish run's motion step", MOTION_FIXED),
    ("tock", "polish-motion", "the polish run's motion step", MOTION_FIXED),
]
for slug, src_key, step, fixed in GEARLINGS:
    how = (f"Copied unchanged from {G}/{slug}.glb, as ruling M12 says. tools/art/gearling_kit.py built it from "
           f"{G}/specs/{slug}.json and tools/art/gearlings/{slug}.py in {step}, and the polish run then paused. ")
    if slug == "champ":
        how += ("brepo.sh wrote it on 2026-11-05 at 22:37 ('KIT WROTE ...champ.glb: 10225 KB, 26784 triangles "
                "(+12 collision), 9 textures'; 'KIT DONE Champ: 0 errors, 3 warnings'), the same bytes as the "
                "round's checked file r3/glb/fin4/champ.glb ('CHECKS3 DONE'). At 2026-11-06 00:30 the spec and "
                "the module were changed and a new build began, which was cut off before it wrote anything "
                "(repo1.log has no WROTE line), so the file is the last whole build and the repo's source no "
                "longer rebuilds it. It loads whole and its contact sheet looks right, so it is used as it is.")
    elif slug == "cubby":
        how += ("Its spec's notes were edited after this build (specs/cubby.json, 22:22); the Cubby step's report "
                "says a rebuild after the last note edits gave the same bytes (sha256 85a7a3b9..., this file's), "
                "since the notes are not in the file. Its module and the kit have not changed since.")
    else:
        how += ("Its spec, its module and the kit have not changed since that build.")
    FILES.append({"id": None, "slug": slug, "file": f"{slug}.glb", "kind": "gearling", "spec_list": "creatures",
                  "inputs": [(f"{G}/{slug}.glb", f"the Gearling's game file, from {step}")],
                  "how_made": how, "axes": GEARLING_AXES, "polish_source": src_key,
                  "fixed_by_the_polish_run_by_its_own_report": fixed})

# ---------------------------------------------------------------------------------------------------------------
# Known flaws: (source key, severity or None, finding id or None, one line). The climb's builder lines and the
# feet's are the ones ruling M12 names; the rest are the S2s and S3s the paused runs left open, and what their
# READMEs list as known issues.
HR, CR = "hands-review-6", "characters-readme"
FLAWS = {
    "skywright": [
        (HR, "S2", "contact-r5-3", "hand_grip: the fingers' first segments stand 5.1-8.8 mm off the 3 cm bar and "
         "the thumb reaches 54-57 degrees round it (ruling H6 asked within 2 mm and about 100 degrees), so the grip "
         "reads as a hook; left for the lead (a 4 cm rung, moved knuckle pivots, or accept the hook)."),
        (HR, "S2", "contact-r5-2", "fall, partly fixed: lying, the right thumb rests 7.6-22.8 mm off the left "
         "sleeve (asked 0-1 mm); the hand system has no resting contact for a hand on the other arm."),
        (HR, "S3", "contact-r5-6", "fall: the right palm is planted 3.6 mm into the ground over the last 20 frames "
         "(3.9 at f53; asked 2 mm or less), and that forearm's end comes 2.1 mm into his back at f70, on 21 frames "
         "of f62-f90."),
        (HR, "S3", "deform-r3-3", "fall: as the right arm swings past the face to brace, up to 6 vertices of the "
         "upper arm go into the hair, 8.6 mm deep, on 5 frames."),
        (HR, "S3", "contact-r5-5", "fall: the left forearm lifts off the ground toward the end, 0.1-1.0 mm over "
         "f69-f79 and 1.5-3.7 mm over f80-f90 (asked 0-1 mm), and rolls about its length up to 24 degrees a frame "
         "(f60-f61), as Tripo's clip does."),
        (CR, None, None, "fall: the planted right wrist bends back up to 63 degrees (f87; the build stops above "
         "75), and the forearm turns 13 and 24 degrees a frame at f48-f49 as the arm swings down to brace."),
        (HR, "S3", "contact-r5-13", "The sleeves above the forearms go into the coat or body: fall right 39.5 mm "
         "(f60), mantle left 31.9 mm (f12) and right 15.8, idle left 30.8, jump left 10.6."),
        (CR, None, "ruling H12", "mantle (Tripo's ledge climb, the auto-mantle's stand-in): the hips rise 1.358 m "
         "while its ledge's top is 1.335 m up; nothing touches the ledge's top at f64 or f95, and no foot is "
         "planted at f87-f89 and f95-f97."),
        (HR, "S3", "contact-r5-9", "mantle: the planted palms press 3.6 mm (right, f44-f59) and 3.4 mm (left, "
         "f50-f57) below the ledge's top (asked 2 mm or less)."),
        (HR, "S3", "motion5-2", "mantle: the right wrist bends back up to 63 degrees (f63), and the fingers "
         "re-curl in runs of equal steps (9 runs per hand at 4.0 degrees a frame)."),
        (HR, "S3", "contact-r5-4", "push: the face comes within 2.5 cm of the wall (f55; ruling H8 asked at least "
         "10 cm), the elbows open up to 125 degrees (asked 100-120), and the balls of the thumbs go up to 4 mm into "
         "the wall; the push's lean, which H8 keeps, puts the face 20-23 cm in front of the shoulders."),
        (HR, "S3", "contact-r5-8", "Room between the hands and the body is under ruling H3's 2 mm in places, "
         "though nothing goes in: jump's fists 1.39 mm (left) and 1.50 mm (right) from the coat at f35, idle's "
         "right forearm 1.46 mm from the thigh and satchel (f417)."),
        (HR, "S3", "motion3-7", "idle: the left hand re-curls in a run of equal steps at 2.6 degrees a frame "
         "(f211-f216)."),
        (HR, "S3", "contact-r5-11", "hand_cup: the fingers stand 4.6, 2.8 and 8.8 mm apart (left) and 3.4, 4.6 and "
         "6.5 mm (right; asked 0-1.5), so a cup of water would leak."),
        (HR, "S3", "contact-r5-10", "hand_pinch: the middle finger and the index go into each other, 2.76 and 3.91 "
         "mm (left), 3.57 and 3.85 mm (right)."),
        (CR, None, None, "Neighbouring fingers press up to 4-5 mm into each other in a few places (mantle f40, "
         "index into thumb; run, ring into little finger); the critics' skin audit reads up to 10-12 mm in run, "
         "mantle (f17) and hand_point."),
        (CR, "S3", "anat-6", "hand_point: the right thumb's tip rests on the middle finger's end segment, not by "
         "its middle joint as on the left hand, and the two hands split the little finger's bend differently "
         "(knuckle 42 and middle joint 76 degrees on the left, 60 and 61 on the right)."),
        (CR, "S3", "anat-3", "hand_relaxed: the thumb is turned 20-25 degrees toward the palm, its tip 1.7-2.8 cm "
         "from the index finger's middle segment rather than resting by it."),
        (HR, "S3", "deform-r4-2, deform-r4-3", "Bent back hard, the right wrist narrows where the forearm enters "
         "the glove's cuff: 0.86-0.93 of its rest thickness just past the wrist in fall's held end (f62-f90) and "
         "0.92 in mantle about f63 (asked 0.9 or more); the right palm's shortest edge 0.33 of rest in fall (f80) "
         "and 0.41 in mantle (f63; asked 0.45)."),
        (HR, "S3", "deform-11", "push: the forearms' shortest edges squash to 0.07 (left) and 0.05 (right) of "
         "their rest length, the upper arms to 0.07 and 0.05 (asked 0.3): no elbow helper bone."),
        (CR, "S3", "deform-12", "Tripo's body weights: the inner elbows crease at deep bends (mostly hidden by the "
         "cuffs), and the crossbody strap pokes through the jacket at the folded right armpit (fall about f50; the "
         "strap's stretch reads 6.03 there at f55, asked under 3)."),
        (HR, "S3", "deform-r2-2", "The crossbody strap's edges keep small notches of the jacket's blue (the fix "
         "repainted only the blue patches), so from behind its edges look jagged in places."),
        (HR, "S3", "motion4-5", "run: the loop seam blends values, not speeds: the left forearm turns 12.7 degrees "
         "a frame into the seam and 10.2 out of it, then almost stops."),
        (CR, None, None, "The clips stand him in different places: run is 55-66 cm forward of the origin, and "
         "mantle (1.36 m up, 0.82 m forward) and turn (177 degrees, travelling sideways) move him: the game "
         "follows their root motion."),
        ("climb-round-8b", None, "builder FAIL", "climb_on_bottom: the motion proof's builder check "
         "(climb_check.py) fails its face line: the left hand comes within 2 cm of the face on 2 frames, closest "
         "19.4 mm at f28."),
        ("climb-round-8b", None, "builder FAIL", "climb_off_bottom: the builder check fails its face line on 11 "
         "frames, the left hand crossing the face at f18 (0.0 mm), and rung 5 comes 22.4 mm from the face at f20. "
         "Round 8b published the files with --force-final, which is not a claim that its checks (a) to (l) pass."),
        ("climb-round-8b", None, None, "The hands come inside the 4 cm face aim in 5 of the 6 climb clips (closest: "
         "climb_off_top 37.1 mm, climb_on_top 29.1, climb_down 22.4, climb_on_bottom 19.4, climb_off_bottom 0.0); "
         "only climb_up keeps 40.0 mm."),
        ("climb-round-8b", None, None, "The joins between the climb clips have no jump (0.0 mm by the referee run "
         "here), but the ramps that make two of them move the mesh up to 10.98 mm (climb_on_top into climb_down) "
         "and 11.20 mm (climb_down into climb_off_bottom) from the fitted motion; the aim is under 5 mm (the other "
         "two: 3.82 and 3.45 mm)."),
        ("climb-round-8b", None, None, "climb_on_top and climb_off_top: the head leans further forward than the "
         "10-degree aim on 136 of their 183 authored frames (inside the hard 20-degree line); climb_down nods the "
         "head 6 degrees."),
        ("climb-readme", None, None, "climb_on_top: the first backswing from the roof onto the rungs is shorter and "
         "more bent than before, but the leg still looks wide at its straightest point (f50); no rhythm polish was "
         "attempted, since round 8b's checks (a) to (k) do not all pass."),
    ],
    "rafi": [
        (HR, "S3", "contact-r5-12", "cheer, greet_01 and victory_celebration (carried-over clips): the raised "
         "right arm goes into his head, hair or hat: up to 2.5 cm over 150 frames (cheer), 2.2 cm over 14 "
         "(greet_01), 2.4 cm over 74 (victory_celebration)."),
        (HR, "S3", "anat-r5-2", "clap: the fingers have no lead or cascade: all four sit at the curl's floor on 320 "
         "of 411 frames on the left (78%) and 296 on the right (72%; asked under about half)."),
        (HR, "S3", "motion3-4", "clap: the arm correction is made frame by frame: each forearm turns in bursts "
         "round every clap, a median 5.8 (left) and 6.1 (right) degrees a frame and up to 15.4 and 12.9 (Tripo's "
         "clip 0.3 and 0.5), and the left elbow pumps about 18 degrees at each clap."),
        (HR, "S3", "motion5-3", "The chalk clips have no idle layer: the hips hold still for 79 (chalk_mark), 83 "
         "(chalk_cross) and 131 frames (chalk_write)."),
        (HR, "S3", "contact-r5-10, deform-r3-6", "hand_pinch, the chalk hold: the middle finger and the index go "
         "into each other 2.2-4.1 mm (the ring finger 1.66 mm into the thumb on the left), and up to 4.2 mm in the "
         "chalk gestures (4.9 at f20 of chalk_write as the pinch closes over the tray)."),
        (HR, "S3", "contact-r5-11", "hand_cup: the fingers stand 5.6, 3.6 and 5.3 mm apart (left) and 6.6, 4.0 and "
         "4.6 mm (right; asked 0-1.5)."),
        (CR, None, None, "Neighbouring fingers press up to 4-5 mm into each other in a few places (the left "
         "hand_grip and the right hand_point, ring into little finger); the skin audit reads up to 10-12 mm in run "
         "(f8), 7.7 mm in chalk_write (f38) and 5.0 in run (f17)."),
        (HR, "S3", "contact-r5-8", "Room under ruling H3's 2 mm though nothing goes in: the left wrist 0.30 mm from "
         "the oil can in his left pocket (cheer f317), the left fingertips 0.52 mm from its spout (standing_relax "
         "f279), the right hand 1.35 mm from the brush in his right pocket (jump f42)."),
        (HR, None, None, "hand_flat_press, re-solved on the mesh: the press surface is tipped 6.8 (left) and 6.0 "
         "degrees (right) against the palm sockets and lies 2.8 mm from them, the palm 1.0-5.0 mm off it."),
        (HR, "S3", "deform-13", "Skin audit: the sweater under the raised right arm stretches thin (up to 8.11 in "
         "cheer at f228; Tripo's weights); at frame 0 of the pose clips the forearm stretches to 1.29 of rest "
         "(hand_cup left) and squashes to 0.72 (hand_flat_press left); look_around's torso reads 3.51 (f71)."),
        (CR, "S3", "anat-5", "His fingertips are narrow, pointed low-poly tips, the mesh as Tripo made it (a "
         "re-mesh or re-texture stays a suggestion)."),
        (CR, "S3", "anat-3", "hand_relaxed: the thumb is turned 20-25 degrees toward the palm, its tip 1.7-2.8 cm "
         "from the index finger's middle segment."),
        (CR, None, None, "His knuckle joints were moved 0.8-1.2 cm into the palm (--knuckles 0.30,12), numbers "
         "chosen by eye from close-ups, not from a measured child's hand."),
        (CR, None, None, "The eye bones have no skin, so where the chalk clips turn his eyes toward the chalk, only "
         "his head's turn shows."),
        (CR, None, None, "wave_goodbye_01 is seated (his hips 0.33 m up, the underside of his thighs 0.21 m up, on "
         "nothing) and needs a seat about 0.21 m high; greet_01 steps on the spot while he waves."),
        (CR, None, None, "The chalk clips start and end on idle's first frame, but idle's feet wander from there "
         "(up to 13 cm, the left foot at about f240), so a cross-fade from most idle frames slides his feet."),
        (HR, "S3", "motion4-5", "run: the loop seam blends values, not speeds (the left forearm 12.7 degrees a "
         "frame into the seam and 10.2 out of it)."),
        ("spec", None, None, "The file has no chalk mesh, where the spec's list says 'a piece of chalk in his "
         "hand': the characters README's chalk is a stick 1 cm thick and 6 cm long that the game draws on "
         "R_PinchSocket between chalk_show_s and chalk_hide_s, and in the tray at chalk_tray_m otherwise."),
        (CR, None, None, "chalk_write's strokes write a small 3; the number under the tally follows roost-core's "
         "count (rulings M3), so the other numbers have no strokes of their own."),
    ],
    "tassel": [
        ("tassel-critic-motion", "S1", "M8-HELD-AHEAD-READS-SIDEWAYS", "Held toward a goal ahead, the tail's end "
         "tuft lies 54-163 degrees off the goal's way on screen in all 10 play views, so the point reads sideways; "
         "ahead-left misses 3 views and ahead-right 4; the kit judges only 5 of its 42 held goals and logs the "
         "other 37 as pending, next to 'problems: none'."),
        ("tassel-critic-look", "S2", "LOOK-HELD-AHEAD-READS-LEFT", "Held ahead, the tail reads as a fat loaf on "
         "Tassel's left, its far point 47-88 degrees off the goal's way (152 from one view)."),
        ("tassel-critic-look", "S2", "LOOK-SIDES-COMBED-HAIR", "From both sides and from the concept's camera the "
         "plume reads as one even sheet of fine, parallel, combed strands, like combed hair (new, caused by "
         "fix-2)."),
        ("tassel-critic-look", "S2", "LOOK-END-BRUSH-FACE", "The tail's end reads as the cut face of a brush or "
         "broom: 'never a square-cut row of ends' is still not met from behind-right at 2.5 m."),
        ("tassel-critic-asset", "S2", "A15-TIP-RINGS-SPREAD-BY-SMOOTHING", "The strand tips are near-cylinders "
         "that close over their last 5.5-8 mm with a 1 mm cone, not the tips the README, the kit's comment and "
         "the extras describe."),
        ("tassel-critic-look", "S3", "LOOK-BEHIND-KINKS-HOOKS", "Up close from behind (about 0.5 m), small kinks "
         "and hooks show in the tail."),
        ("tassel-critic-look", "S3", "LOOK-END-ON-STUBS", "Straight end-on at 0.3 m, the end reads as packed, cut "
         "tubular stubs with flat six-sided ends."),
        ("tassel-critic-look", "S3", "LOOK-BLUE-HIGH-THIN", "The blue band sits high and thin (about 20-21% of the "
         "tail's pixels from each side; its middle 0.23-0.24 of the plume's height below the top)."),
        ("tassel-critic-look", "S3", "LOOK-CREST-GROWS", "The plume behind the cap, seen from the front, is larger "
         "in 25 of 32 views (by -2.1 to +3.5 points of the head's area; up to 64.7% at 2 m)."),
        ("tassel-critic-look", "S3", "LOOK-PORT-FLANGE-DENTED", "The stem's flange is stepped and dented where the "
         "knot's ropes meet it (carried, not fixed)."),
        ("tassel-critic-motion", "S3", "R3-POINT-FROM-AIR-ZONE-UNSWEPT", "A point that starts from the air rule's "
         "wider zone (the stream held the long way round, bent 195-200 degrees: flying backward, then asked the "
         "way) is not swept by the kit's checks."),
        ("tassel-critic-motion", "S3", "M9-BACKWARD-WEAVE-WAGS", "Just past the air rule's 15-degree zone, a weave "
         "about straight backward still wags the tail: plus or minus 18 degrees every 2 s gives 6 side changes and "
         "20 to 45 degrees 8, the tip sweeping 0.47 m from side to side each time (partly fixed: inside the zone "
         "the tail holds its side)."),
        ("tassel-critic-motion", "S3", "R3-BASE-SIDE-ZONE-TEXT", "tail.stream_wave.how sends the base through "
         "tail.point's path rule, whose side zone is 5 degrees, where the air rule's is 15: the text and the "
         "motion differ."),
        ("tassel-critic-motion", "S3", "M9-POSED-RING-CREASES", "Posed, the strands' rings crease on the inside of "
         "a bend: ring to ring up to 37.3 degrees held ahead, 61.5 in the swish and 76.4 pointing from the air "
         "zone by the critic's measure (the README's worst kink pose 66.6; at most 14.2 at rest), with no folds; "
         "zig-zag notches show at 0.3 m and small jags at 0.5 m, nothing from the play cameras."),
        ("tassel-critic-motion", "S3", "R3-READS-AS-TEXT", "tail.reads_as and the README read the tail's direction "
         "from the end of tail.15 to the tip of tail.20, the section the path rule runs straight at the goal, so "
         "they overstate how well a point reads."),
        ("tassel-readme", None, "ruling 1, ruling 23", "The tail is 0.30 m from the stem's mouth (0.2993 m "
         "measured here; the Tassel run's ruling 1) where the kit 0.12.0's sizes say about 0.5 m; the README "
         "leaves the kit's text to the lead."),
        ("tassel-readme", None, "M8-LAG-TEXT", "The tail's base follows a change of air over about 0.8 s to 95%, "
         "where the Tassel run's ruling 6 asks about 0.5 s; with the swish on top, a sudden change of air moves "
         "the joints' ends up to 11.7 cm a frame (13.2 in a 6 m/s gust)."),
        ("tassel-readme", None, None, "Close up: at 0.12 m from the back-left the flange's edge is stepped where "
         "the knot's ropes meet it (a small notch at 0.3 m); at 0.3 m from behind on the right a small crevice "
         "with a crumpled pale edge and a small brass point show by the flange; at 0.12 m a faint pale streak, "
         "three tiny pale dots and a faint crease sit on the brass under eye.R (gone by 0.3 m)."),
        ("clips-here", None, None, "The five clips are reference only (engines move the parts by code): point is "
         "a one-shot that does not loop, and happy_wiggle and blink say loop: false in their extras, though their "
         "first and last poses match."),
    ],
}
GEARLING_SHARED = [
    ("gearlings-open", "S2", "DC-03", "The kit 0.12.0 names no one tone mapping or environment for every build "
     "(tone mapping only among its allowed effects; the light from the sun and each build's own sky, unless the "
     "lead ships one shared environment map), and the environment changes a colour word: under four worlds Hike's "
     "canister reads khaki, silver-grey, bronze or olive-brown (the other nine keep theirs); the polish run's light "
     "step made a shared day-sky map (kit/assets/env/day-sky.hdr) and proposed kit text (kit-text.md) for the "
     "lead."),
    ("polish-light", "S3", "DC-19", "The brass on all ten is not corrected: the light step measured only Hike's, "
     "whose key and brows read yellow-olive (hue 88-95) against the reference's antique brass (hue 73-84); the "
     "kit's brass is #C49A52."),
]
MOT2_01 = ("gearlings-open", "S2", "MOT2-01", "At the kit's walk speed (about half the run speed or less) the "
           "stride rule asks more steps, rocks or hops a second than a Gearling without wheels can show (Nugget 58-83 "
           "rocks, Wag 11-16 trot cycles); the motion step put a walk-to-run rule in the specs, but the Gearlings "
           "README's line 102 still says 'That works at a walk.' (partly fixed).")
TRIS = ("polish-tooling", None, None, "{tris:,} triangles drawn, over gearling_kit.py's aim of 5,000-10,000 (the kit "
        "warns; the polish run's ruling L10 sets no triangle or byte budget).")
GEARLING_FLAWS = {
    "cubby": [
        ("polish-cubby", None, None, "At the roost's game cameras the smile reads as a thin, fainter line than "
         "Tripo's old one (it is the reference's 'small closed smile', a fifth of the face wide)."),
        ("polish-cubby", None, None, "The lids keep the family's shared thickness, where the reference's are "
         "chunkier and brow-like."),
        ("clips-here", None, None, "turn_on_spot ends with the wheels and the key turned onto their own shape, "
         "not their first pose (it loops in shape only: 0.0 mm; texture not compared)."),
    ],
    "yawn": [
        ("polish-yawn", None, None, "Collision is not widened for motion: while it moves, the handle and the cap's "
         "tip stand outside the cylinder by up to 2.39 cm (lap), 2.07 cm sideways and 1.73 up (run), 1.71 (move) "
         "and 1.47 (drop)."),
        ("polish-yawn", None, None, "lap: leg.R slides 1.6 mm net (2.1 at most) across the loop seam."),
        ("polish-yawn", None, None, "A mild soft pinch under the kettle in front of the left stem, seen only in an "
         "extreme close-up from below (wake, 1.525 s)."),
        ("polish-yawn", None, None, "Hidden overlaps: the body and the legs pass into each other up to 3.76 cm in "
         "doze, snore and wake, inside the kettle."),
        ("gearlings-readme", None, None, "The Gearlings README still describes Yawn from before the polish run: its "
         "table row reads 0.276 x 0.332 m at rest (the file: 0.281 x 0.309 m), and its known issues still give "
         "the hips' 3 cm hole and the finish (AQ-08, MOT2-09, DC-21) that the Yawn step reports fixed."),
    ],
    "champ": [
        ("gearlings-open", "S3", "DC-24", "The design's 'big closed grin' is two short separate dark dashes at the "
         "muzzle's lower corners from straight in front, no mouth at all at the station camera; the nostrils read "
         "as cut slots."),
        ("gearlings-open", "S3", "DC-17", "The mane is thick twisted cream ropes that read as rope or piped icing, "
         "where the design says 'a carved wooden mane'."),
        ("gearlings-open", "S3", "DC-20", "Smeared horizontal streaks sit on the right flank between its two "
         "sprigs, with faint ghost rims round each sprig."),
        ("gearlings-open", "S3", "AQ-29", "The two domes that close the neck are painted from tiny dark patches of "
         "the atlas (no grain), and their edges pick up the mane's cream."),
        ("gearlings-open", "S3", "AQ-20", "Body: one open crack about 1.1 cm long below the front-left leaf and 7 "
         "non-manifold edges; head: 2 slits about 4 mm long where the mane meets the back of the head; thin red "
         "slivers in back-face renders of the leg grooves and flank creases."),
        ("gearlings-open", "S3", "AQ-21", "champ-leaves has only a 512 px base colour (no normal or "
         "metal-roughness map), and the leaf patches keep ghost outlines of Tripo's old leaf paint."),
        ("gearlings-open", "S3", "AQ-16", "Many triangles go to parts that rarely show while some outlines stay "
         "faceted (measured on round 4's file)."),
        ("gearlings-open", "S3", "AQ-25", "Perched, it is 0.331 m deep with its rockers (0.3308 measured here), "
         "1.1 cm over the 0.32 m perch footprint; left as the lead's call."),
        ("champ-polish", "S3", "MOT3-02", "When the head turns or nods, the neck seam opened into a ledge behind "
         "the neck (up to 6.5 mm in round 4); round 3's shelf check reads at most 0.2 mm of neck-dome uncovered "
         "now."),
        ("gearlings-open", "S3", "MOT2-13", "The kit hasn't set the bun's size: with the larger test bun (5.6 x 3.5 "
         "cm) Champ's tail all but touches it in toss at 0.3 s (1.02 on the carry check, where 1 is just "
         "touching; measured in round 4)."),
        ("champ-polish", None, None, "Its own final checks: the tail 0.16-0.19 cm into the body on the tail-lift "
         "poses (posehits), and the lowest point 1.30 mm under the floor in excited (floor)."),
        ("champ-polish", None, None, "The round-4 findings above were open when the polish began; its round 3 left "
         "no report, so none of them has been re-checked, and the repo's spec and module have changed since this "
         "build."),
    ],
    "boing": [
        ("polish-boing", None, None, "Collision does not cover move, run or the drop's flight: parts stand out by "
         "up to 5.1 cm behind (move) and 9.6 cm in front (run)."),
        ("polish-boing", None, None, "drop: the pad slides 1.3 mm net in its first stance (0-0.902 s)."),
        ("polish-boing", None, None, "Faint relief of Tripo's old scratches in the normal map and faint wear under "
         "the lower back (only in an extreme low close-up under raking light), and faint radial wear under the "
         "bean round the spring's top (only from below)."),
        ("clips-here", None, None, "move, boing, idle, run, trellis and drop end with the key half a turn round: "
         "its shape lands on itself (0.0 mm), so they loop in shape only; texture not compared."),
    ],
    "dandy": [
        ("gearlings-open", "S3", "DC-02", "The stem-body spans 27.6 cm drawn (y 0.031-0.252 m) against the "
         "design's 'stout stem ~22 cm', so the canopy is about 30% of the height (the reference's 44-46%)."),
        ("gearlings-open", "S3", "DC-09", "The perch pose tips the six panels 18 degrees where the design says "
         "'halfway down'; left as the lead's call."),
        ("gearlings-open", "S3", "AQ-16", "The six panels take 6,048 of its 11,500 triangles."),
        ("polish-motion", None, None, "The feet pass 0.4-0.5 cm into the body (rig and pivot placement)."),
    ],
    "nugget": [
        ("gearlings-open", "S3", "AQ-22", "22 flipped faces (1.40 cm2) round the face plate's rim."),
        ("polish-tooling", None, None, "3 hairline places show now that its body is single-sided, the largest "
         "0.09 cm2 on the face-plate rim (fold-overs from sinking the plate)."),
    ],
    "zoom": [
        ("gearlings-open", "S3", "DC-11", "From above the deck reads honey-orange but washes out to pale peach at "
         "low angles; Tripo's dark crack lines still run across the planks, and the hull's plank seams make 4-5 "
         "stripes in profile and run across the face."),
        ("gearlings-open", "S3", "DC-22", "Perched, from straight in front, the folded mast still looks upright and "
         "the white sail vanishes against the pale ground; only its ochre band shows."),
        ("gearlings-open", "S3", "AQ-10", "Each wheel has 8 non-manifold edges, 16 same-direction edges and 13 "
         "flipped faces; the hull has two open cracks of 0.88 and 0.80 cm."),
        ("gearlings-open", "S3", "AQ-24", "The mast, its step and the sail stand 1.08 cm to its right of the "
         "hull's middle, on Tripo's off-centre mast ring; left as the lead's call."),
        ("gearlings-open", "S3", "AQ-16", "The mast, mast step, rear axle and front fork take 2,156 of its 11,458 "
         "triangles."),
        ("polish-motion", None, None, "lap: the front wheel slips 3.8 mm over the 6.4 s loop."),
        ("polish-motion", None, None, "The rear axle passes 0.9 cm into the hull (0.65 at rest)."),
        ("polish-motion", None, None, "At game speed the wheels and the key turn more than half their repeat "
         "angle in a frame at both 30 and 60 fps, so they strobe unless code shows them turning 0.45 of that "
         "angle a frame (the motion step's strobe rule; the numbers are in the file's wheel_strobe extras)."),
    ],
    "wag": [
        ("gearlings-open", "S3", "DC-14", "The muzzle and the back of the head have faceted outlines, a pale crease "
         "rings the muzzle, a dark notch shows where the neck enters the body, and the blue keeps bright, "
         "vinyl-like highlights."),
        ("gearlings-open", "S3", "AQ-09", "Body: 8 open edges in 4 spots (1.39, 0.67 and 0.40 cm at the key collar "
         "and a 0.96 cm crack at the neck's front-left)."),
        ("gearlings-open", "S3", "AQ-17", "The legs' texture is 5.0-5.1 px/cm against 12.5 on the body, 10-12% of "
         "their area stretched more than 2:1."),
        ("gearlings-open", "S3", "AQ-16", "The ears take 2,677 of its 10,677 triangles while the head, muzzle and "
         "leg outlines are faceted."),
        ("gearlings-open", "S3", "MOT2-13", "The kit hasn't set the bun's size: with the larger test bun (5.6 x 3.5 "
         "cm) the head reaches into it in bound at 0.3 s."),
        ("polish-motion", None, None, "bound floats: its 8 cm hops follow a sine, about 2 m/s2 at the top, a fifth "
         "of gravity, while its run and drop fall at true gravity."),
        ("polish-motion", None, None, "perch: the front paws creep 8 mm forward in the sit; move: with a steady "
         "root the paws drift 2.0-3.4 mm within a step."),
        ("polish-motion", None, None, "Parts pass into each other beyond their rest overlap: the head into the "
         "body about 2.5 cm (0.3 beyond rest), the legs up to 1.2 cm at a run, the ears 0.6 cm into the head."),
        ("polish-motion", None, None, "Brief small slips at landings: the run's back paws 4 mm in a 24 ms "
         "contact, the drop 2.1 mm, the bound 1.0-1.2 mm at the loop."),
        ("polish-tooling", None, "AQ-26", "The collar well (1.52 cm2) and a hip sliver are open; they stay hidden "
         "only because those parts are kept two-sided."),
    ],
    "hike": [
        ("gearlings-open", "S3", "DC-15", "The pewter canister reads as a dark warm grey, not 'soft silver-grey', "
         "and is 17.1 x 19.1 cm drawn against the design's 20 x 22 cm; the light step wrote a paint correction "
         "for it, but Hike had no polish step, so nobody applied it."),
        ("polish-light", None, None, "The can's top reads dark blue-grey: at roughness 0.44 it mirrors the sky's "
         "dark zenith."),
        ("polish-motion", None, None, "stretch_peer: the feet slide about 11 cm in and back out (31 cm of sliding "
         "in all) as the rigid legs draw under the body; perch: the feet slide 14.5 mm as the legs splay."),
        ("polish-motion", None, None, "The legs pass 1.3 cm into the body at a run (0.6 beyond rest); drop slips "
         "2.3 mm."),
    ],
    "tock": [
        ("gearlings-open", "S3", "DC-13", "Single Tripo rivets remain on the plain lavender (low on the left face "
         "near the back corner, on the back edge, low on the back face); the left one shows as a dark dot even at "
         "1.75 m."),
        ("gearlings-open", "S3", "AQ-07", "The wheel-well lining isn't stitched to the shell (open loops of 53.1 "
         "and 49.4 cm, 83 open edges), with 29 non-manifold edges and 30 flipped faces; not see-through even with "
         "culling on."),
        ("polish-motion", None, None, "perch: the pendulum's tip slides 3.2 mm as it folds down onto the floor."),
        ("polish-motion", None, None, "At game speed the wheel turns more than half its repeat angle in a frame at "
         "30 fps (not at 60), so it strobes unless code follows the strobe rule in the file's wheel_strobe "
         "extras."),
    ],
}
NO_WHEELS = {"yawn", "champ", "boing", "dandy", "nugget", "wag", "hike"}

# What the people's clips are for: player.verbs (the spec) and Rafi's part (rulings M3).
SKY_VERBS = {
    "walk and run": ["walk", "run"],
    "jump": ["jump"],
    "auto-mantle": ["mantle"],
    "climb": ["climb_on_bottom", "climb_up", "climb_off_top", "climb_on_top", "climb_down", "climb_off_bottom"],
    "push": ["push"],
    "call Tassel": [],
}
RAFI_USES = {
    "stands at anchor.rafi with his idle": ["idle"],
    "chalks each tally mark": ["chalk_mark", "chalk_cross"],
    "chalks the number underneath": ["chalk_write"],
    "cheers when ten are home": ["cheer"],
}
CLIP_NOTES = {
    "skywright": {
        "mantle": "the auto-mantle's stand-in: Tripo's ledge climb (the newest file's clip climb, renamed, keys "
                  "unchanged): a run-up, a jump and a mantle onto a ledge 1.335 m high whose lip is 0.45 m in front "
                  "of the origin; it rises and moves forward, so the game follows its root motion",
        "fall": "falls back onto the ground; the hands brace, come down and stay planted to the end (one-shot)",
        "idle": "standing idle",
        "jump": "jump on the spot (one-shot)",
        "push": "both palms flat on an upright surface 0.309 m in front of the origin, 0.82 m up, in short heavy "
                "steps",
        "run": "run in place", "walk": "walk in place",
        "turn": "turns 177 degrees on the spot (one-shot)",
        "climb_on_bottom": "from standing at the trellis's foot onto the rungs (starts the climb up)",
        "climb_up": "the climb up, one cycle: rises two rungs (0.42128 m); repeat it",
        "climb_off_top": "from the rungs onto the roof (ends the climb up), placed 10 rungs up",
        "climb_on_top": "from the roof back onto the rungs (starts the climb down), placed 10 rungs up",
        "climb_down": "the climb down, one cycle: drops two rungs; repeat it",
        "climb_off_bottom": "from the rungs onto the ground at the trellis's foot (ends the climb down)",
    },
    "rafi": {
        "chalk_mark": "takes the chalk from the tray, draws one tally mark and puts it back (one-shot)",
        "chalk_cross": "takes the chalk, draws the diagonal stroke across four marks that makes five, puts it back "
                       "(one-shot)",
        "chalk_write": "takes the chalk, writes a small 3 under the tally, puts it back (one-shot)",
        "cheer": "cheering, hands opening when raised (carried over)",
        "clap": "clapping (carried over)",
        "greet_01": "steps on the spot and waves with his right hand (carried over, one-shot)",
        "idle": "standing idle",
        "jump": "jump on the spot (one-shot)",
        "look_around": "stands and looks around (carried over)",
        "run": "run in place", "walk": "walk in place",
        "standing_relax": "a relaxed standing idle (carried over)",
        "turn": "turns 177 degrees on the spot (one-shot)",
        "victory_celebration": "arms up, hands open overhead (carried over)",
        "wave_goodbye_01": "seated, waving goodbye with his left hand (carried over; needs a seat 0.21 m high)",
    },
}
HAND_POSE = ("a held hand pose (one frame) to layer on the hands (characters README, The hand poses and how to "
             "layer them)")


# ---------------------------------------------------------------------------------------------------------------
def rel(path):
    """A path inside the repo, relative to it; anything else as it is."""
    p = os.path.abspath(path if os.path.isabs(path) else os.path.join(REPO, path))
    return os.path.relpath(p, REPO) if p.startswith(REPO + os.sep) else p


def absol(path):
    return path if os.path.isabs(path) else os.path.join(REPO, path)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for blk in iter(lambda: f.read(1 << 20), b""):
            h.update(blk)
    return h.hexdigest()


def when(path):
    t = os.path.getmtime(path)
    return datetime.datetime.fromtimestamp(t).astimezone().isoformat(timespec="seconds")


def file_facts(path, what=None):
    p = absol(path)
    out = {"path": rel(p)}
    if what:
        out["what"] = what
    if not os.path.exists(p):
        out["missing"] = True
        return out
    out.update({"bytes": os.path.getsize(p), "sha256": sha256(p), "written": when(p)})
    return out


def source_facts():
    out = {}
    for key, (path, what) in SOURCES.items():
        p, line = path, None
        if "#" in path:
            p, line = path.split("#", 1)
        ap = absol(p)
        e = {"path": rel(ap) + (f"#{line}" if line else ""), "what": what, "exists": os.path.exists(ap)}
        if e["exists"]:
            e["written"] = when(ap)
            if line and os.path.isfile(ap):
                with open(ap) as f:
                    rows = f.read().splitlines()
                n = int(line)
                e["line_is_a_result"] = (n <= len(rows) and json.loads(rows[n - 1]).get("type") == "result")
        out[key] = e
    return out


def glb_json(path):
    with open(path, "rb") as f:
        head = f.read(20)
        magic, _, _, clen, ctype = struct.unpack("<IIIII", head)
        assert magic == 0x46546C67 and ctype == 0x4E4F534A, path
        return json.loads(f.read(clen))


def images_of(path):
    js = glb_json(path)
    views = js.get("bufferViews", [])
    out = []
    for im in js.get("images", []):
        bv = im.get("bufferView")
        out.append({"name": im.get("name"), "mimeType": im.get("mimeType"),
                    "bytes": views[bv]["byteLength"] if bv is not None else None})
    return out


def load(path):
    with open(path) as f:
        return json.load(f)


def counts_of(fc_dir):
    p = os.path.join(fc_dir, "foot_check.json")
    if not os.path.exists(p):
        return None
    return (load(p).get("spec") or {}).get("counts")


# ---------------------------------------------------------------------------------------------------------------
def fmt(v):
    if isinstance(v, float):
        return f"{v:g}"
    if isinstance(v, list):
        return "/".join(fmt(x) for x in v)
    return str(v)


def frames_txt(fr):
    if not fr:
        return ""
    return ", ".join(f"f{a}" if a == b else f"f{a}-{b}" for a, b in fr[:3]) + (" ..." if len(fr) > 3 else "")


def feet_lines(fid, fj, theirs):
    """The foot check's readings as known-flaw lines: where they come from, the counts, the planted sole, the
    slides, a foot that never stands, and every other S1 and S2 rule with its worst case."""
    lines = []
    src, kit = theirs
    if src and kit:
        lines.append(("feet-integration", None, None, (
            "The feet run's fixes are not in this file: its integration.md gives them as changes to "
            "tools/art/character_kit.py for the lead to make once the hands workflow is done. Its own fix-6 foot "
            f"check read S1 {kit['S1']}, S2 {kit['S2']}, S3 {kit['S3']} on its build with them, against S1 "
            f"{src['S1']}, S2 {src['S2']}, S3 {src['S3']} on its build without them.")))
    c = fj["counts"]
    clips = list(fj["clips"])
    rules = fj["rules"]
    lines.append(("foot-check-here", None, None, (
        f"The studio foot check {fj['tool']['version']} on this file: S1 {c['S1']}, S2 {c['S2']}, S3 {c['S3']} over "
        f"{len(clips)} clips ({', '.join(clips)}); S1 by {len(rules.get('S1', {}))} rules "
        f"(checks/feet/{fid}.json).")))

    def cnt(sev, r):
        return (rules.get(sev, {}).get(r) or {}).get("count", 0)

    groups = {"toe-up": [], "toe-down": [], "tiptoe": []}
    for name, x in fj["clips"].items():
        if x["class"] in ("seated", "climb"):
            continue
        for side, ft in sorted(x["feet"].items()):
            p = ft.get("flat_pitch_med")
            if p is None:
                continue
            heel, ball = ft.get("flat_heel_mm") or [None, None], ft.get("flat_ball_mm") or [None, None]
            if p > 3:
                g = "toe-up"
            elif p < -3:
                g = "tiptoe" if heel[0] is not None and heel[0] > 10 else "toe-down"
            else:
                continue
            groups[g].append((name, side, p, heel, ball))
    sole = ("sole_pitch", "heel_touch", "ball_touch", "toe_flat", "never_flat", "sole_roll", "penetration")
    words = {"toe-up": "toe-up", "toe-down": "toe-down", "tiptoe": "on tiptoe"}
    for g, rows in groups.items():
        if not rows:
            continue
        names = []
        for r in rows:
            if r[0] not in names:
                names.append(r[0])
        ps = [r[2] for r in rows]
        hs = [v for r in rows for v in r[3] if v is not None]
        bs = [v for r in rows for v in r[4] if v is not None]
        failing = {}
        for sev in ("S1", "S2", "S3"):
            hit = [r for r in sole if set((rules.get(sev, {}).get(r) or {}).get("clips") or []) & set(names)]
            if hit:
                failing[sev] = hit
        tail = ""
        if failing:
            tail = ("; the foot check fails " + "; ".join(f"{sev} {', '.join(rs)}" for sev, rs in failing.items())
                    + " in these clips")
        deep = [(fj["clips"][n]["feet"][sd].get("deepest_mm"), n, sd) for n in names for sd in fj["clips"][n]["feet"]
                if fj["clips"][n]["feet"][sd].get("deepest_mm") is not None]
        if deep:
            v, n, sd = min(deep)
            if v < 0:
                tail += f", the deepest point {v:.1f} mm ({n} {sd})"
        lines.append(("foot-check-here", next(iter(failing), None), None, (
            f"Planted soles lie {words[g]} while they should be flat: median pitch {min(ps):+.1f} to {max(ps):+.1f} "
            f"degrees (toe up +) in {', '.join(names)}; the heel {min(hs):+.1f} to {max(hs):+.1f} mm and the ball "
            f"{min(bs):+.1f} to {max(bs):+.1f} mm from the floor (- = into it){tail}.")))
    drift = []
    for name, x in fj["clips"].items():
        if x["class"] == "seated":
            continue
        d = [ft.get("drift_max_mm") for ft in x["feet"].values() if ft.get("drift_max_mm") is not None]
        if d:
            drift.append((max(d), name))
    drift.sort(reverse=True)
    if drift:
        sk = ", ".join(f"{sev} skating {cnt(sev, 'skating')}" for sev in ("S1", "S2") if cnt(sev, "skating"))
        lines.append(("foot-check-here", next((sev for sev in ("S1", "S2") if cnt(sev, "skating")), None), None, (
            "Planted boots move within a stance, the clip's steady travel taken out: "
            + ", ".join(f"{name} {d:.1f} mm" for d, name in drift[:8]) + (f" ({sk})." if sk else "."))))
    never = {}
    for name, x in fj["clips"].items():
        if x["class"] != "standing":
            continue
        for side, ft in x["feet"].items():
            if (ft.get("contact_pct") or 0) == 0 and (ft.get("deepest_mm") or 0) > 5:
                never.setdefault((side, ft.get("deepest_mm")), []).append(name)
    for (side, low), names in never.items():
        lines.append(("foot-check-here", "S2" if cnt("S2", "hover") else None, "hover", (
            f"In {', '.join(names)} the {side} foot never stands on the floor: its lowest point over the whole clip "
            f"is {low:.1f} mm above it.")))
    done = {"sole_pitch", "heel_touch", "ball_touch", "toe_flat", "penetration", "skating"}
    for sev in ("S1", "S2"):
        items = []
        for r, x in rules.get(sev, {}).items():
            if sev == "S1" and r in done:
                continue
            if sev == "S2" and r == "skating":
                continue
            w = x["worst"]
            val = w.get("value")
            u = w.get("unit") or ""
            vtxt = f"{fmt(val)}{(' ' + u) if u and not isinstance(val, str) else ''}"
            items.append(f"{r} {x['count']} (worst {w.get('action')} {w.get('foot')} {frames_txt(w.get('frames'))}: "
                         f"{vtxt}, limit {w.get('limit')})")
        if items:
            lines.append(("foot-check-here", sev, None, f"Other {sev} failures: " + "; ".join(items) + "."))
    return lines


def clip_entry(c, kind, fid, file_says=None, feet=None):
    e = {"name": c["name"], "seconds": c["seconds"], "loops": c["loops"], "loop_gap_mm": c["loop_gap_mm"]}
    if not c["loops"] and c.get("loops_in_shape"):
        e["loops_in_shape"] = True
        e["loop_shape_gap_mm"] = c.get("loop_shape_gap_mm")
        e["turned_onto_their_own_shape"] = [p for p, _ in c.get("loop_gap_worst_parts_mm") or []]
    if c.get("holds_one_pose"):
        e["holds_one_pose"] = True
    tr = c.get("travel_m") or [0, 0, 0]
    if any(abs(v) > 0.001 for v in tr):
        e["travel_m"] = tr
        e["travel_of"] = c.get("travel_node")
        e["loop_gap_with_travel_taken_out_mm"] = c.get("loop_gap_with_travel_taken_out_mm")
        gap = c.get("loop_gap_with_travel_taken_out_mm")
        e["loops_with_travel_taken_out"] = gap is not None and gap <= LOOP_MM
    e["keys"] = c["keys"]
    e["key_rate_per_s"] = c["key_rate_per_s"]
    e["interpolation"] = c["interpolation"]
    if file_says:
        e["file_says"] = file_says
    note = CLIP_NOTES.get(fid, {}).get(c["name"])
    if note is None and c["name"].startswith("hand_"):
        note = HAND_POSE
    if note:
        e["what"] = note
    if feet:
        e["feet"] = feet
    return e


def feet_of_clip(fj, name):
    x = (fj or {}).get("clips", {}).get(name)
    if not x:
        return None
    keep = ("contact_pct", "flat_pitch_med", "flat_heel_mm", "flat_ball_mm", "deepest_mm", "drift_max_mm")
    return {"class": x["class"], **{side: {k: ft.get(k) for k in keep} for side, ft in sorted(x["feet"].items())}}


def contacts_compact(cj):
    """contacts_json -> {limb: ['rung 5 f0-4', ...]}"""
    try:
        d = json.loads(cj)
    except (TypeError, ValueError):
        return None
    out = {}
    for limb, rows in d.items():
        out[limb] = []
        for r in rows:
            where = r.get("kind")
            if r.get("rung") is not None:
                where += f" {r['rung']}"
            fr = r.get("frames") or [None, None]
            out[limb].append(f"{where} f{fr[0]}-{fr[1]}")
    return out


def checks_of(name, val, kh, bl, gt):
    v = next(e for e in val if os.path.basename(e["file"]) == f"{name}.glb")
    k = next(e for e in kh if os.path.basename(e["file"]) == f"{name}.glb")
    anims = v["stats"]["animations"]
    missing = sum(len(a["missing_target_nodes"]) if isinstance(a["missing_target_nodes"], list)
                  else a["missing_target_nodes"] for a in anims)
    im = bl["import"]
    pb = bl["playback_vs_gltf_io"]
    out = {
        "spec_reader": {"tool": "gltf_validate.py", "valid": v["valid"], "errors": len(v["errors"]),
                        "warnings": len(v["warnings"]), "nonfinite_values": v["stats"]["nonfinite_values"],
                        "channels_on_missing_nodes": missing, "animations": len(anims)},
        "khronos": {"validator": k["validatorVersion"], "errors": k["errors"], "warnings": k["warnings"],
                    "infos": k["infos"], "hints": k["hints"], "codes": k["codes"]},
        "blender_import": {"blender": bl["blender"], "result": im["result"], "bones": im["bones"],
                           "joints": im["joints_gltf"], "bones_match_joints": im["bones_match_joints"],
                           "actions": im["actions"], "actions_match": im["actions_match"],
                           "gltf_nodes_not_made": im["gltf_nodes_not_made"],
                           "playback_worst_node_mm": pb["worst_node_mm"],
                           "playback_worst_skin_vertex_mm": pb.get("worst_skin_vertex_mm")},
        "gltf_transform_positions_worst_mm": gt.get("worst_mm"),
        "sheets": [rel(s) for s in bl["sheets"]],
        "sheet_rows": bl["sheet_rows"],
        "looked_at": "yes: every tile of every sheet, by the helper that assembled these files",
    }
    if "children_of_joints" in pb["worst_node_mm"]:
        out["blender_import"]["note"] = (
            "Blender's importer places the bone-parented empties (vis.00-vis.31) up to "
            f"{pb['worst_node_mm']['children_of_joints']} mm off under the scaled armature; glTF-Transform and "
            "gltf_io.py agree on their true places (the file is right by the spec)")
    return out


# ---------------------------------------------------------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    d = os.path.abspath(a.dir)
    ck = os.path.join(d, "checks")
    clips = load(os.path.join(ck, "clips.json"))
    val = load(os.path.join(ck, "validate.json"))
    kh = load(os.path.join(ck, "khronos.json"))
    asm = load(os.path.join(ck, "skywright-assembly.json"))
    feet = {n: load(os.path.join(ck, "feet", f"{n}.json")) for n in ("skywright", "rafi")}
    clear = {t: load(os.path.join(ck, "climb", f"clearance-{t}.json")) for t in ("m1", "r8c-published")}
    theirs = {"skywright": (counts_of(f"{RUNS}/feet/fix-6/fc/src_sky"), counts_of(f"{RUNS}/feet/fix-6/fc/kit_sky")),
              "rafi": (counts_of(f"{RUNS}/feet/fix-6/fc/src_rt"), counts_of(f"{RUNS}/feet/fix-6/fc/kit_rafi"))}
    F = clips["files"]

    entries = []
    for spec in FILES:
        name = spec["file"][:-4]
        f = F[name]
        bl = load(os.path.join(ck, "blender", f"{name}.json"))
        path = os.path.join(d, spec["file"])
        out_sha = sha256(path)
        inputs = [file_facts(p, w) for p, w in spec["inputs"]]
        e = {"id": spec["id"] or f.get("id"), "name": spec.get("name") or f.get("display_name"),
             "file": spec["file"], "kind": spec["kind"], "spec_list": spec["spec_list"],
             "bytes": os.path.getsize(path), "sha256": out_sha}
        src = {"inputs": inputs, "how_made": spec["how_made"]}
        if spec["kind"] != "person" or name == "rafi":
            src["copied_unchanged"] = inputs[0].get("sha256") == out_sha
        else:
            src["copied_unchanged"] = False
            src["made_by"] = "tools/art/m1/characters/assemble_skywright.py"
            src["log"] = "checks/skywright-assembly.json"
            src["skeleton_comparison"] = {k: asm["skeleton_comparison"].get(k) for k in (
                "joints_a", "joints_b", "names_and_order_equal", "parent_differences", "rest_translation_worst_mm",
                "rest_rotation_worst_deg", "rest_scale_worst", "ibm_bind_position_worst_mm",
                "ibm_bind_rotation_worst_deg", "skin_skeleton_equal", "match")}
            src["skeleton_comparison"]["tolerances"] = asm.get("tolerances")
            src["skeleton_comparison"]["note"] = ("joints_a: the newest file's, joints_b: the climb file's; each "
                                                  "worst value with the joint it is on")
            src["verified"] = {k: asm["verify"].get(k) for k in (
                "original_nodes_unchanged", "newest_clips_byte_identical", "climb_clips_byte_identical",
                "vis_rest_worst_offset_mm", "mesh_skin_materials_unchanged", "original_binary_prefix_identical")}
        for p, idx in spec.get("same_bytes_as", []):
            src.setdefault("same_bytes_as", []).append(
                {"path": p, "equal": sha256(absol(p)) == inputs[idx].get("sha256")})
        if spec["kind"] == "gearling":
            src["polish_report"] = spec["polish_source"]
            src["fixed_by_the_polish_run_by_its_own_report"] = spec["fixed_by_the_polish_run_by_its_own_report"]
            src["rechecked_by_a_critic_after_the_polish"] = False
        e["source"] = src
        e["axes"] = spec["axes"]

        rb = f["rest_box_m"]
        size = {"height_m": rb["height_m"], "rest_box_m": {"min": rb["min"], "max": rb["max"]}}
        if spec["kind"] == "person":
            size.update({"side_to_side_m": rb["side_to_side_m"], "front_to_back_m": rb["front_to_back_m"],
                         "armature_scale": f.get("armature_scale"),
                         "spec_says": {"skywright": "1.25 m tall, as built", "rafi": "1.1 m, as built"}[name],
                         "spec_where": "assets.details.sizes"})
        elif name == "tassel":
            t = f["tassel"]
            size.update({"what_height_means": "the whole rest box, bead and tail (the bead's centre at the origin)",
                         "width_m": rb["width_m"], "length_m": rb["length_m"],
                         "bead_diameter_m": t["bead_diameter_m"], "bead_box_m": t["bead_box_m"],
                         "tail_from_stem_mouth_to_tip_m": t["tail_from_stem_mouth_to_tip_m"],
                         "tail_joint_chain_m": t["tail_joint_chain_m"], "file_says": t["file_says"],
                         "spec_says": t["kit_0_12_0_says"]})
        else:
            fs = f["file_sizes_m"]
            size.update({"what_height_means": "the whole file at rest, key included",
                         "body_height_m": round(fs["body_height_m"], 4), "width_m": rb["width_m"],
                         "depth_m": rb["depth_m"], "lowest_m": rb["lowest_m"],
                         "design_height_m": round(fs["design_height_m"], 4),
                         "perch_footprint_m": {k: round(v, 4) for k, v in fs["perch_footprint_m"].items()},
                         "file_says_vs_measured_mm": f.get("file_sizes_vs_measured_mm"),
                         "gearlings_readme_row": f.get("readme_row"),
                         "readme_vs_file_mm": f.get("readme_vs_file_mm"),
                         "spec_says": ("0.28 to 0.40 m tall and at most 0.36 m wide; the ten designs 0.32 to 0.37 m "
                                       "to the top of the body in the game, keys not counted"),
                         "within_spec": 0.28 <= rb["height_m"] <= 0.40 and rb["width_m"] <= 0.36})
        e["size"] = size
        e["mesh"] = {k: f[k] for k in ("nodes", "meshes_drawn", "triangles_drawn", "triangles_all_meshes",
                                       "vertices_drawn", "skin_joints", "materials", "images", "image_bytes",
                                       "animations", "scene_roots", "generator")}
        e["mesh"]["images_detail"] = images_of(path)

        fj = feet.get(name)
        cl = []
        for c in f["clips"]:
            fsays = None
            ex = c.get("extras") or {}
            if spec["kind"] == "gearling":
                fc = f.get("clips_file_says", {}).get(c["name"], {})
                fsays = {k: fc[k] for k in ("loop", "reference_only") if k in fc} or None
            elif name == "tassel":
                fsays = {k: ex[k] for k in ("loop", "reference_only") if k in ex} or None
            elif c["name"].startswith("climb_"):
                fsays = {"loops": ex.get("loops")}
            elif c["name"] == "mantle":
                fsays = {k: ex[k] for k in ("renamed_from", "stand_in_for") if k in ex}
            cl.append(clip_entry(c, spec["kind"], name, fsays, feet_of_clip(fj, c["name"])))
        e["clips"] = cl
        e["clip_count"] = len(cl)
        e["loops"] = {"loop": [c["name"] for c in cl if c["loops"]],
                      "loop_in_shape_only": [c["name"] for c in cl if c.get("loops_in_shape")],
                      "loop_once_travel_is_taken_out": [c["name"] for c in cl if not c["loops"]
                                                        and c.get("loops_with_travel_taken_out")],
                      "do_not_loop": [c["name"] for c in cl if not c["loops"] and not c.get("loops_in_shape")
                                      and not c.get("loops_with_travel_taken_out")]}

        if spec["kind"] == "person":
            e["sockets"] = f["sockets"]
            e["sockets_note"] = ("joints (bones) under each hand; rest_world_m in glTF axes at the file's size; "
                                 "PalmSocket +Y along wrist-to-middle-knuckle and +Z along the palm's normal "
                                 "(characters README, Sockets)")
        if name == "skywright":
            e["verbs"] = {k: v for k, v in SKY_VERBS.items()}
            e["verbs_note"] = ("player.verbs.in_this_piece (the spec); call Tassel has no clip made for it; fall, "
                               "idle, turn and the eight held hand poses are the file's other clips")
            vis = f["vis"]
            groups = {"head": [v["name"] for v in vis[:5]], "neck": ["vis.13"],
                      "torso": [v["name"] for v in vis[5:13]], "arms": [v["name"] for v in vis[14:22]],
                      "legs": [v["name"] for v in vis[22:32]]}
            near = [v for v in vis if (v.get("drift_max_mm") or 0) <= 5.0]
            e["marked_nodes"] = {"vis": vis, "vis_groups": groups,
                                 "vis_note": ("empty nodes, each a child of the bone it sits on (the spec's "
                                              "assets.details.marked_nodes: 32, spread over the body, for the camera "
                                              "test); drift = how far each moves from the skin vertex it was placed "
                                              f"on, over every frame of every clip; {len(near)} of the 32 stay "
                                              "within 5 mm")}
            m = f["mantle"]
            e["mantle"] = m
            cx = {c["name"]: c for c in f["clips"] if c["name"].startswith("climb_")}
            first = next(iter(cx.values()))["extras"]
            e["climb"] = {
                "trellis": {k: first.get(k) for k in ("rung_spacing_m", "rung_diameter_m", "trellis_rungs",
                                                      "roof_top_m")},
                "trellis_file": rel(f"{MP}/local/out/skywright-test-trellis.glb"),
                "trellis_note": ("rulings M1: the trellis, the wall under it and the roof part match the motion "
                                 "proof's trellis spec exactly (tools/anim/specs/trellis.json and this test "
                                 "trellis)"),
                "chains": {"up": ["climb_on_bottom", "climb_up (repeat)", "climb_off_top"],
                           "down": ["climb_on_top", "climb_down (repeat)", "climb_off_bottom"]},
                "clips": {n: {"kind": c["extras"].get("climb_kind"), "family": c["extras"].get("family"),
                              "loops": c["extras"].get("loops"),
                              "rise_per_cycle_m": c["extras"].get("rise_per_cycle_m"),
                              "placed_offset_rungs": c["extras"].get("placed_offset_rungs"),
                              "placed_offset_m": c["extras"].get("placed_offset_m"),
                              "repeats_on_test_trellis": c["extras"].get("repeats_on_test_trellis"),
                              "source_clip": c["extras"].get("source_clip"),
                              "contacts": contacts_compact(c["extras"].get("contacts_json"))}
                          for n, c in cx.items()},
                "referee_here": {t: {k: v for k, v in x.items() if k not in ("clips", "trellis")}
                                 | {"clips": rel(x["clips"]), "trellis": rel(x["trellis"]),
                                    "file": f"checks/climb/clearance-{t}.json"}
                                 for t, x in clear.items()},
                "referee_note": ("m1 is this skywright.glb's six climb clips (copied by climb_only.py into a "
                                 "scratch file, which is the clips path); r8c-published is round 8b's own published "
                                 "skywright-climb.glb, for comparison"),
                "round_8b": ("builder (climb_check.py): FAIL on 2 lines only, the face in climb_on_bottom (2 frames, "
                             "closest 19.4 mm at f28) and in climb_off_bottom (11 frames, the left hand crossing it "
                             "at f18); referee (clearance_check.py, 2 mm): PASS, 0 runs; published with "
                             "--force-final"),
            }
        if name == "rafi":
            e["uses"] = {k: v for k, v in RAFI_USES.items()}
            e["uses_note"] = ("rulings M3; the other clips (clap, greet_01, jump, look_around, run, standing_relax, "
                              "turn, victory_celebration, walk, wave_goodbye_01 and the eight held hand poses) are "
                              "the file's own")
            ch = f["chalk"]
            ext = {c["name"]: (c.get("extras") or {}) for c in f["clips"] if c["name"].startswith("chalk_")}
            anchor = next(iter(ext.values())).get("chalk_board_anchor_m")
            e["chalk"] = {
                "in_the_file": ("no chalk mesh; the chalk is a stick 1 cm thick and 6 cm long that the game draws "
                                "on R_PinchSocket, along its +Y and centred on it, between chalk_show_s and "
                                "chalk_hide_s, and in the tray at chalk_tray_m otherwise (characters README, "
                                "Rafi's chalk board)"),
                "socket": "R_PinchSocket",
                "board": {"anchor_gltf_m": [anchor[0], anchor[2], -anchor[1]] if anchor else None,
                          "writing_plane": f"glTF x = {anchor[0]} m" if anchor else None,
                          "note": ("the extras' metres (chalk_board_anchor_m, chalk_tray_m, chalk_tray_box_m) are "
                                   "in Blender's axes: glTF (x, y, z) = Blender (x, z, -y)")},
                "extras": {n: {k: v for k, v in x.items() if k.startswith("chalk_") and k != "chalk_tray_box_m"}
                           for n, x in ext.items()},
                "measured": ch["clips"], "pad_vertices": ch["pad_vertices"], "hand_vertices": ch["hand_vertices"],
                "how_measured": ch["method"],
                "result": ("the stick sits in the pinch on every frame it is in his hand (the pads -0.52 to +0.58 "
                           "mm from its surface), and its end stays 0.35 mm from the board's plane from "
                           "chalk_touch_s to chalk_lift_s in all three clips; it comes within 1 mm of the plane 1-2 "
                           "frames before chalk_touch_s"),
            }
        if name == "tassel" or spec["kind"] == "gearling":
            e["marked_nodes"] = f["marked_nodes"]
        if spec["kind"] == "gearling":
            e["motion_family"] = f.get("motion_family")
            e["extras_note"] = ("the root's extras hold the motion family, personality, chirp, perch pose, key, "
                                "eyelids, sizes and reference clips (assets.details.gearling_parts); they are not "
                                "copied here: kit/assets/manifest.json, the lead's, repeats them for engines whose "
                                "importers drop glTF extras")

        e["checks"] = checks_of(name, val, kh, bl, f.get("gltf_transform_positions") or {})
        if fj:
            e["checks"]["feet"] = {"file": f"checks/feet/{name}.json", "tool_version": fj["tool"]["version"],
                                   "counts": fj["counts"], "command_options": fj["command_options"]}
        if name == "skywright":
            e["checks"]["climb_referee"] = {t: x["result"] for t, x in clear.items()}

        flaws = []
        if spec["kind"] == "gearling":
            flaws += GEARLING_SHARED
            if name in NO_WHEELS:
                flaws.append(MOT2_01)
            if f["triangles_drawn"] > 10000:
                flaws.append(TRIS[:3] + (TRIS[3].format(tris=f["triangles_drawn"]),))
            flaws += GEARLING_FLAWS.get(name, [])
        else:
            flaws += FLAWS.get(name, [])
        if fj:
            flaws += feet_lines(name, fj, theirs[name])
        if name == "skywright":
            worst = sorted(vis, key=lambda v: -(v.get("drift_max_mm") or 0))[:6]
            flaws.append(("clips-here", None, None, (
                "vis.00-vis.31 each ride on one bone, so where the skin blends several they leave the skin point "
                "they were placed on: " + ", ".join(f"{v['name']} ({v['where']}) {v['drift_max_mm']} mm"
                                                     for v in worst)
                + f"; {len(near)} of the 32 stay within 5 mm.")))
        if spec["kind"] == "person":
            flaws.append(("clips-here", None, None, (
                "He faces +X at rest, not glTF's +Z (the kit's facing 0): his left is -Z; code turns him.")))
        k = next(x for x in kh if os.path.basename(x["file"]) == spec["file"])
        if k["warnings"]:
            flaws.append(("khronos-here", None, None, (
                f"The Khronos validator's {k['warnings']} warnings: " + "; ".join(
                    {"MESH_PRIMITIVE_GENERATED_TANGENT_SPACE": "no tangents in the file, so engines generate them "
                     "for the normal map (MESH_PRIMITIVE_GENERATED_TANGENT_SPACE)",
                     "NODE_SKINNED_MESH_NON_ROOT": "the skinned mesh is a child of the Armature node, whose "
                     "transform skinning ignores (NODE_SKINNED_MESH_NON_ROOT)"}.get(code, code)
                    for code in k["codes"]) + ".")))
        e["known_flaws"] = [{"flaw": t, "from": s, "severity": sev, "id": i} for s, sev, i, t in flaws]
        entries.append(e)

    manifest = {
        "what": ("The M1 engine test's shared characters and creatures: what each file is, where it came from and "
                 "how it was made, its clips, sockets and marked nodes, its size, what the checks found and its "
                 "known flaws. Assembled, checked and listed, not fixed (ruling M12)."),
        "made_by": ("tools/art/m1/characters/write_manifest.py, from check_all.sh's checks in checks/ and the "
                    "paused runs' last reports and critiques (sources)"),
        "written": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "ruling": {"id": "M12", "file": SOURCES["rulings"][0],
                   "says": ("Known flaws (the climb's bottom-clip faces, the S2s left open in the paused fix runs) "
                            "are listed in the manifest's notes, not fixed.")},
        "spec": {"file": SOURCES["spec"][0], "version": "0.12.0",
                 "lists": {"characters": ["skywright", "tassel", "rafi"],
                           "creatures": [f"gearling.{k:02d}" for k in range(1, 11)]}},
        "conventions": {
            "units": "metres, seconds, mm for gaps and slides, degrees for angles; glTF axes (+Y up)",
            "paths": "inside the repo relative to it (aetherwild/), outside it absolute; '#N' is a line of a "
                     "workflow journal",
            "loops": ("loops: every drawn vertex (skin included, in world space) is within 1 mm at the clip's last "
                      "moment of where it was at its first, as the brief asks (first and last poses match within "
                      "1 mm); loops_in_shape: a part that fails that still ends on its own shape (each vertex within "
                      "1 mm of some vertex of the part as it started, both ways), as a key turned half a turn does; "
                      "it sees shape only, not texture; loops_with_travel_taken_out: the same as loops once the "
                      "travel of the root part (the people's Hip, the others' body) is taken out"),
            "seconds": "a clip's length from its first key to its last, every clip starting at 0 s",
            "known_flaws": ("one line each, with the source it comes from (sources) and its severity where the "
                            "source gives one: S1 blocks, S2 must be fixed before the milestone ends, S3 can wait"),
        },
        "not_yet": [
            ("Not yet in the kit's delivery form: the textures are the source PNG and JPEG images (not KTX2) and the "
             "meshes are not meshopt-compressed; ruling M12 puts every shared asset through the web export tool "
             "once fix 6b lands, which is a later step, not this one."),
            "kit/assets/manifest.json is the lead's file and is not written here; this manifest is its input.",
        ],
        "sources": source_facts(),
        "checks": {
            "spec_reader": f"{sum(1 for v in val if v['valid'])} of {len(val)} files valid by gltf_validate.py, "
                           "no NaN or infinite value, every channel on a node that exists",
            "khronos": f"{sum(x['errors'] for x in kh)} errors in {len(kh)} files; "
                       + ", ".join(f"{os.path.basename(x['file'])} {x['warnings']} warnings" for x in kh
                                   if x["warnings"]),
            "blender": "every file imports in Blender 5.2's glTF importer (result FINISHED), with every node made, "
                       "every animation an action and the people's 82 bones matching their joints",
            "how_to_rerun": ("zsh tools/art/m1/characters/check_all.sh WORK_DIR [validate] [khronos] [blender] "
                             "[feet] [climb] [clips] [manifest]"),
        },
        "files": entries,
    }
    with open(a.out, "w") as fh:
        json.dump(manifest, fh, indent=1, ensure_ascii=False)
        fh.write("\n")
    nflaws = sum(len(e["known_flaws"]) for e in entries)
    missing = [k for k, s in manifest["sources"].items() if not s["exists"]]
    same = all(e["source"].get("copied_unchanged") or e["id"] == "skywright" for e in entries)
    print(f"write_manifest: {len(entries)} files, {sum(e['clip_count'] for e in entries)} clips, {nflaws} known-flaw "
          f"lines, sources missing: {missing or 'none'}, copies equal their sources: {same} -> {a.out}")


if __name__ == "__main__":
    main()
