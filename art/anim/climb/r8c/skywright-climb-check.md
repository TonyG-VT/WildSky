# Climb check (r8c)

Measured on `local/out/skywright/skywright-climb-r8c.glb` and `local/out/skywright/test-trellis-r8c.glb` by `tools/anim/climb_check.py` (round 5), on Blender's own deformed mesh, with the measures the fit verifies itself with (`tools/anim/supports.py`). Millimetres and degrees; frames from 0 in each clip. Rungs 30 mm round, 210.6 mm apart, 17 of them; roof top 3.581 m; coping edge 0.045 m behind the rung axis. Centre of mass: uniform density inside the closed skin (signed tetrahedra, divergence theorem; the skin's few holes capped by fans to each hole's centre) (closure 0.07 mm).

Bones: 82 (input 82); missing []; extra []; parents changed []; rest pose moved at most 0.000 mm / 0.000 deg.

Supports: a patch counts skin from 2 mm under its face to 3 mm over it; minimum patch sizes (mm) {'palm': 27.2, 'foot': 87.1} (palm: skin of the palm itself (the hand bone's), at least half the knuckle span (index to little-finger knuckle, 54.5 mm), on the same face as the hand's patch; foot: 0.4 of the sole's length; on the roof, at least 0.67 of the sole's length over the roof's top; foot_rung: four tests on the sole (boot skin within 8 mm of the floor at rest, facing down): touching (its closest skin within 3 mm of the rung's surface, none more than 2 mm inside it); on the ball (the rung between 0.35 and 0.95 of the boot from the heel, where the rung's axis passes under the boot's centre line); square (the sole's forward, seen from above, at most 25 deg from square to the rung); level across (the boot's roll about its own forward axis at most 10 deg: in slices 0.035 of the sole's width wide across the boot, the sole's lowest skin within 0.12 of the boot's length either side of the rung's line, measured from the level sole plane; the slope of the line under those lows); join: pieces of one support's skin within 0.05 of the sole's width (6.0 mm) are one patch (the boot's tread blocks); knuckles: a grip's index and little-finger knuckles within one knuckle span of the bar's surface; forearm: a grip's forearm (elbow to wrist) at least 45 degrees from the bar's axis; wrist: a grip's wrist inside its limits (turn, extension, flexion, ulnar and radial bend: the rig map's wrist_limit) on every held frame (round 8)). Grip reference enclosure (the file's own hand_grip on the README's bar, grip_probe.py): {'L': 0.3472, 'R': 0.2932}; a held grip needs 0.9 of it. Sole set against the boot skin that touches the floor at rest: {'L': 0.946, 'R': 0.95}.

**Verdict: FAIL**

- climb_on_bottom: the face or hair under 2 cm from a rung or a hand on 2 frames (closest 19.4 mm, L hand, f28)
- climb_off_bottom: the face or hair under 2 cm from a rung or a hand on 11 frames (closest 0.0 mm, L hand (crossing, 4 triangle pairs), f18)

## Worst of each measure

| Measure | Worst | Clip | Frame | Where |
|---|---|---|---|---|
| count_R1 | 0.0 | climb_on_bottom | None |  |
| count_R2 | 0.0 | climb_on_bottom | None |  |
| count_R3 | 0.0 | climb_on_bottom | None |  |
| count_R4 | 0.0 | climb_on_bottom | None |  |
| face_to_hand_mm | 0.0 | climb_off_bottom | 18 | hand L |
| face_to_rail_mm | 79.366 | climb_off_top | 106 |  |
| face_to_rung_mm | 22.39 | climb_off_bottom | 20 |  |
| foot_into_rung_mm | -0.49 | climb_on_top | 75 | foot R |
| foot_on_rung_moved_mm | 0.68 | climb_on_top | 56 | foot L |
| foot_roll_deg_most | 0.0 | climb_on_bottom | 31 | foot R |
| foot_yaw_deg_most | 14.2 | climb_on_bottom | 50 | foot L |
| grip_enclosure_share_lowest | 0.991 | climb_off_bottom | None | grip L rung.05 f0 |
| grip_forearm_deg_lowest | 46.9 | climb_off_top | None | grip L rung.17 f77 |
| grip_seat_mm | 0.01 | climb_off_top | None | grip R rail.R f115 |
| grip_skin_in_mm | 0.05 | climb_off_top | None | grip L rail.L f134 |
| grip_wrist_share_of_limit | 0.958 | climb_off_top | 110 | grip L rung.17 f77 |
| head_over_capture_deg | 10.0 | climb_off_bottom | 12 |  |
| head_tilt_back_deg | 29.5 | climb_on_bottom | 12 |  |
| inside|L fingers|rail | 0.05 | climb_off_top | 138 | solid rail.L, place 0 |
| inside|L fingers|roof | -0.26 | climb_on_top | 109 | solid roof, place 0 |
| inside|L fingers|rung | 1.18 | climb_down | 38 | solid rung.05, place 0 |
| inside|L foot|ground | 0.27 | climb_on_bottom | 34 | solid ground, place 0 |
| inside|L foot|roof | -0.5 | climb_off_top | 236 | solid roof, place 0 |
| inside|L foot|rung | -0.42 | climb_off_top | 179 | solid rung.16, place 0 |
| inside|L hand|rail | -2.12 | climb_off_top | 185 | solid rail.L, place 0 |
| inside|L hand|rung | -2.12 | climb_on_bottom | 51 | solid rung.05, place 0 |
| inside|L leg|rail | -1.55 | climb_off_top | 154 | solid rail.L, place 0 |
| inside|L leg|rung | -3.48 | climb_on_top | 121 | solid rung.16, place 0 |
| inside|R fingers|rail | 0.25 | climb_off_top | 118 | solid rail.R, place 0 |
| inside|R fingers|rung | 0.56 | climb_on_bottom | 44 | solid rung.06, place 0 |
| inside|R foot|ground | -0.46 | climb_off_bottom | 45 | solid ground, place 0 |
| inside|R foot|roof | -0.47 | climb_off_top | 192 | solid roof, place 0 |
| inside|R foot|rung | -0.49 | climb_on_top | 130 | solid rung.15, place 0 |
| inside|R hand|rail | -3.29 | climb_off_top | 203 | solid rail.R, place 0 |
| inside|R hand|rung | -3.29 | climb_on_bottom | 45 | solid rung.06, place 0 |
| inside|R leg|rail | -1.07 | climb_off_top | 143 | solid rail.R, place 0 |
| join_correction_mm | 11.2 | climb_off_bottom | 1 | part L arm |
| join_jump_mm | 0.004 | climb_up -> climb_off_top | 0 |  |
| planted_moved_mm|foot | 0.68 | climb_on_top | 64 | support L_foot rung 16 f56 |
| roof_stance_share_lowest | 0.94 | climb_off_top | 176 | stance R_foot roof f176 |
| shoulder_extension_deg | 37.666 | climb_off_top | 186 | arm R |
| skin_to_rail.L_mm | -0.05 | climb_off_top | 138 | part L fingers |
| skin_to_rail.R_mm | -0.25 | climb_off_top | 118 | part R fingers |
| swing_detour_deg | 91.5 | climb_up | 4 | limb L_hand |
| swing_path_over_straight | 3.313 | climb_on_top | 157 | limb L_hand |
| three_points_broken_frames | 0.0 | climb_off_top | None |  |
| trunk_lean_deg | 20.7 | climb_on_top | 128 |  |
| wrist_extension_deg | 48.544 | climb_on_top | 49 | hand R |
| wrist_flexion_deg | 56.59 | climb_off_top | 187 | hand R |
| wrist_radial_deg | 19.576 | climb_on_top | 124 | hand R |
| wrist_turn_deg | 83.463 | climb_off_top | 115 | hand R |
| wrist_ulnar_deg | 34.775 | climb_off_top | 133 | hand L |

## (b) Held: the rules on every frame

| Clip | R1 unsupported | R2 claimed but not held | R3 let go unsupported (windows tested) | R4 off balance |
|---|---|---|---|---|
| climb_on_bottom | 0  | 0 | 0 (6) | 0 |
| climb_up | 0  | 0 | 0 (12) | 0 |
| climb_off_top | 0  | 0 | 0 (12) | 0 |
| climb_on_top | 0  | 0 | 0 (14) | 0 |
| climb_down | 0  | 0 | 0 (9) | 0 |
| climb_off_bottom | 0  | 0 | 0 (4) | 0 |

### Support timelines (frame ranges each support is held and passes its measure; what holds the child)

- **climb_on_bottom** (52 frames): held by f0-22 feet, f23-30 foot and hand, f31-33 feet, f34-49 foot and hand, f50-51 feet
  - L_foot ground: f0-33
  - L_foot rung 2: f50-51
  - L_hand rung 5: f23-51
  - R_foot ground: f0-22
  - R_foot rung 1: f31-51
  - R_hand rung 6: f45-51
- **climb_up** (43 frames): held by f0-1 feet, f2-20 foot and hand, f21-21 feet, f22-40 foot and hand, f41-42 feet
  - L_foot rung 2: f0-21
  - L_foot rung 4: f41-42
  - L_hand rung 5: f0-0
  - L_hand rung 7: f23-42
  - R_foot rung 1: f0-1
  - R_foot rung 3: f21-42
  - R_hand rung 6: f0-23
  - R_hand rung 8: f42-42
- **climb_off_top** (237 frames): held by f0-7 feet, f8-23 foot and hand, f24-45 feet, f46-61 foot and hand, f62-83 feet, f84-99 foot and hand, f100-140 feet, f141-156 foot and hand, f157-159 feet, f160-175 foot and hand, f176-178 feet, f179-194 foot and hand, f195-236 feet
  - L_foot roof: f195-236
  - L_foot rung 12: f0-45
  - L_foot rung 14: f62-140
  - L_foot rung 16: f157-178
  - L_hand rail L: f138-203
  - L_hand rung 15: f0-26
  - L_hand rung 16: f43-64
  - L_hand rung 17: f81-121
  - R_foot roof: f176-236
  - R_foot rung 11: f0-7
  - R_foot rung 13: f24-83
  - R_foot rung 15: f100-159
  - R_hand rail R: f119-203
  - R_hand rung 16: f0-102
- **climb_on_top** (235 frames): held by f0-39 feet, f40-55 foot and hand, f56-58 feet, f59-74 foot and hand, f75-77 feet, f78-93 foot and hand, f94-134 feet, f135-150 foot and hand, f151-172 feet, f173-188 foot and hand, f189-210 feet, f211-226 foot and hand, f227-233 feet, f234-234 foot and hand
  - L_foot roof: f0-39
  - L_foot rung 12: f189-233
  - L_foot rung 14: f94-172
  - L_foot rung 16: f56-77
  - L_hand rail L: f31-96
  - L_hand rung 15: f208-234
  - L_hand rung 16: f170-191
  - L_hand rung 17: f113-153
  - R_foot roof: f0-58
  - R_foot rung 11: f227-234
  - R_foot rung 13: f151-210
  - R_foot rung 15: f75-134
  - R_hand rail R: f31-115
  - R_hand rung 16: f132-230
- **climb_down** (43 frames): held by f0-18 foot and hand, f19-22 feet, f23-37 foot and hand, f38-42 feet
  - L_foot rung 2: f19-42
  - L_hand rung 5: f39-42
  - L_hand rung 7: f0-20
  - R_foot rung 1: f38-42
  - R_foot rung 3: f0-22
  - R_hand rung 6: f17-38
- **climb_off_bottom** (60 frames): held by f0-0 feet, f1-14 foot and hand, f15-21 feet, f22-32 foot and hand, f33-59 feet
  - L_foot ground: f15-59
  - L_foot rung 2: f0-0
  - L_hand rung 5: f0-13
  - R_foot ground: f33-59
  - R_foot rung 1: f0-21
  - R_hand rung 4: f14-35

### R2 misses (first 12 per clip) and R3

- climb_off_top R3 not tested: L_foot roof ends at f236 (the chain has no clip after climb_off_top)
- climb_off_top R3 not tested: R_foot roof ends at f236 (the chain has no clip after climb_off_top)
- climb_off_bottom R3 not tested: L_foot ground ends at f59 (the chain has no clip after climb_off_bottom)
- climb_off_bottom R3 not tested: R_foot ground ends at f59 (the chain has no clip after climb_off_bottom)

### Three supports or more (for information): ladder frames with at least three limbs holding

- climb_on_bottom: 10 of 29 ladder frames
- climb_up: 6 of 43 ladder frames
- climb_off_top: 204 of 204 ladder frames
- climb_on_top: 203 of 204 ladder frames
- climb_down: 11 of 43 ladder frames
- climb_off_bottom: 11 of 36 ladder frames

### Grips (the six tests on every held frame; round 7 the forearm at least 45 deg from the bar; round 8 the wrist inside its limits, each grip's worst wrist given)

| Clip | Grip | Held | Enclosure lowest / mean (needs) | Seat mm / deg, most | Skin in mm, most | Forearm to the bar, smallest deg | Worst wrist (deg / limit, frame) | Frames failing |
|---|---|---|---|---|---|---|---|---|
| climb_on_bottom | L rung.05 f19 | 23-51 | 0.344 / 0.348 (0.312) | 0.00 / 0.00 | 0.04 | 61.6 | turn 73.7 / 85.0 (f25) | - |
| climb_on_bottom | R rung.06 f41 | 45-51 | 0.295 / 0.298 (0.264) | 0.00 / 0.00 | -0.25 | 54.2 | ulnar 26.0 / 35.0 (f46) | - |
| climb_up | L rung.05 f0 | 0-0 | 0.350 / 0.350 (0.312) | 0.00 / 0.00 | 0.04 | 73.9 | ulnar 6.2 / 35.0 (f0) | - |
| climb_up | R rung.06 f0 | 0-23 | 0.295 / 0.299 (0.264) | 0.00 / 0.00 | -0.25 | 59.3 | ulnar 20.9 / 35.0 (f0) | - |
| climb_up | L rung.07 f19 | 23-42 | 0.344 / 0.348 (0.312) | 0.00 / 0.00 | 0.04 | 61.0 | ulnar 19.1 / 35.0 (f23) | - |
| climb_up | R rung.08 f38 | 42-42 | 0.299 / 0.299 (0.264) | 0.00 / 0.00 | -0.25 | 59.3 | ulnar 20.9 / 35.0 (f42) | - |
| climb_off_top | L rung.15 f0 | 0-26 | 0.344 / 0.348 (0.312) | 0.00 / 0.00 | 0.04 | 70.1 | ulnar 10.0 / 35.0 (f21) | - |
| climb_off_top | R rung.16 f0 | 0-102 | 0.292 / 0.297 (0.264) | 0.00 / 0.00 | -0.25 | 49.0 | ulnar 32.0 / 35.0 (f36) | - |
| climb_off_top | L rung.16 f39 | 43-64 | 0.344 / 0.348 (0.312) | 0.00 / 0.00 | 0.04 | 69.2 | ulnar 10.8 / 35.0 (f62) | - |
| climb_off_top | L rung.17 f77 | 81-121 | 0.344 / 0.349 (0.312) | 0.00 / 0.00 | 0.04 | 46.9 | ulnar 33.5 / 35.0 (f110) | - |
| climb_off_top | R rail.R f115 | 119-203 | 0.292 / 0.296 (0.264) | 0.01 / 0.00 | -0.24 | 51.1 | turn 81.1 / 85.0 (f119) | - |
| climb_off_top | L rail.L f134 | 138-203 | 0.344 / 0.349 (0.312) | 0.01 / 0.00 | 0.05 | 54.8 | turn 68.4 / 85.0 (f138) | - |
| climb_on_top | L rail.L f27 | 31-96 | 0.344 / 0.349 (0.312) | 0.01 / 0.00 | 0.05 | 53.1 | turn 73.9 / 85.0 (f93) | - |
| climb_on_top | R rail.R f27 | 31-115 | 0.292 / 0.297 (0.264) | 0.01 / 0.00 | -0.24 | 51.8 | turn 78.2 / 85.0 (f108) | - |
| climb_on_top | L rung.17 f109 | 113-153 | 0.344 / 0.349 (0.312) | 0.00 / 0.00 | 0.04 | 52.6 | turn 78.0 / 85.0 (f124) | - |
| climb_on_top | R rung.16 f128 | 132-230 | 0.292 / 0.296 (0.264) | 0.00 / 0.00 | -0.25 | 51.9 | ulnar 28.3 / 35.0 (f199) | - |
| climb_on_top | L rung.16 f166 | 170-191 | 0.344 / 0.348 (0.312) | 0.00 / 0.00 | 0.04 | 65.0 | ulnar 15.1 / 35.0 (f173) | - |
| climb_on_top | L rung.15 f204 | 208-234 | 0.344 / 0.349 (0.312) | 0.00 / 0.00 | 0.04 | 59.6 | ulnar 20.4 / 35.0 (f234) | - |
| climb_down | L rung.07 f0 | 0-20 | 0.344 / 0.348 (0.312) | 0.00 / 0.00 | 0.04 | 59.6 | turn 66.2 / 85.0 (f20) | - |
| climb_down | R rung.06 f13 | 17-38 | 0.292 / 0.298 (0.264) | 0.00 / 0.00 | -0.25 | 51.5 | ulnar 29.0 / 35.0 (f18) | - |
| climb_down | L rung.05 f35 | 39-42 | 0.344 / 0.347 (0.312) | 0.00 / 0.00 | 0.04 | 52.2 | ulnar 28.0 / 35.0 (f39) | - |
| climb_off_bottom | L rung.05 f0 | 0-13 | 0.344 / 0.348 (0.312) | 0.00 / 0.00 | 0.04 | 57.2 | turn 79.0 / 85.0 (f13) | - |
| climb_off_bottom | R rung.04 f10 | 14-35 | 0.293 / 0.297 (0.264) | 0.00 / 0.00 | -0.25 | 76.8 | radial 4.4 / 20.0 (f17) | - |

### Planted supports: how far each moved while it held (mm; 2 at most)

- climb_on_bottom: L_foot ground f0 0.00 (f33), R_foot ground f0 0.00 (f22), R_foot rung 1 f31 0.00 (f51), L_foot rung 2 f50 0.00 (f51)
- climb_up: L_foot rung 2 f0 0.00 (f21), R_foot rung 1 f0 0.00 (f1), R_foot rung 3 f21 0.00 (f42), L_foot rung 4 f41 0.00 (f42)
- climb_off_top: L_foot rung 12 f0 0.00 (f45), R_foot rung 11 f0 0.00 (f7), R_foot rung 13 f24 0.00 (f83), L_foot rung 14 f62 0.00 (f140), R_foot rung 15 f100 0.00 (f159), L_foot rung 16 f157 0.62 (f170), R_foot roof f176 0.00 (f236), L_foot roof f195 0.00 (f236)
- climb_on_top: L_foot roof f0 0.00 (f39), R_foot roof f0 0.01 (f53), L_foot rung 16 f56 0.68 (f64), R_foot rung 15 f75 0.01 (f91), L_foot rung 14 f94 0.00 (f172), R_foot rung 13 f151 0.00 (f210), L_foot rung 12 f189 0.00 (f233), R_foot rung 11 f227 0.00 (f234)
- climb_down: R_foot rung 3 f0 0.00 (f22), L_foot rung 2 f19 0.00 (f42), R_foot rung 1 f38 0.00 (f42)
- climb_off_bottom: L_foot rung 2 f0 0.00 (f0), R_foot rung 1 f0 0.00 (f21), L_foot ground f15 0.00 (f59), R_foot ground f33 0.00 (f59)

## (c) The top clips and the centre of mass

| Clip | Seconds | Beats | Head over hips, lowest (m) | Spine bend, most (deg) | COM x range (m) | COM behind the edge |
|---|---|---|---|---|---|---|
| climb_on_bottom | 1.70 | - | 0.288 (f28) | 29.3 (f51) | [-0.408, -0.213] | never |
| climb_up | 1.40 | - | 0.330 (f19) | 30.2 (f19) | [-0.258, -0.217] | never |
| climb_off_top | 7.87 | left hand on rung 15 f0, right hand on rung 16 f0, left foot on rung 12 f0, right foot on rung 11 f0, right foot on rung 13 f24, left hand on rung 16 f39, left foot on rung 14 f62, left hand on rung 17 f77, right foot on rung 15 f100, right hand on its rail at 0.36 m over the roof f115, left hand on its rail at 0.32 m over the roof f134, left foot on rung 16 f157, right foot on the roof f176, left foot on the roof f195 | 0.314 (f106) | 29.8 (f12) | [-0.247, 0.193] | f190-236 |
| climb_on_top | 7.80 | left foot on the roof f0, right foot on the roof f0, left hand on its rail at 0.64 m over the roof f27, right hand on its rail at 0.64 m over the roof f27, left foot on rung 16 f56, right foot on rung 15 f75, left foot on rung 14 f94, left hand on rung 17 f109, right hand on rung 16 f128, right foot on rung 13 f151, left hand on rung 16 f166, left foot on rung 12 f189, left hand on rung 15 f204, right foot on rung 11 f227 | 0.310 (f128) | 14.7 (f221) | [-0.28, 0.193] | f0-41 |
| climb_down | 1.40 | - | 0.329 (f23) | 20.9 (f5) | [-0.242, -0.227] | never |
| climb_off_bottom | 1.97 | - | 0.282 (f24) | 21.3 (f22) | [-0.406, -0.237] | never |
- climb_off_top key poses: f0 key 0; f7 key 1; f13 key 2; f15 key 3; f18 key 4; f30 key 5; f39 key 6; f45 key 7; f51 key 8; f53 key 9; f56 key 10; f68 key 11; f77 key 12; f83 key 13; f89 key 14; f91 key 15; f94 key 16; f106 key 17; f115 key 18; f125 key 19; f134 key 20; f140 key 21; f146 key 22; f148 key 23; f151 key 24; f159 key 25; f165 key 26; f167 key 27; f170 key 28; f178 key 29; f184 key 30; f186 key 31; f189 key 32; f203 key 33; f219 key 34; f234 key 35
- climb_on_top key poses: f0 key 0; f15 key 1; f31 key 2; f45 key 3; f47 key 4; f50 key 5; f56 key 6; f64 key 7; f66 key 8; f69 key 9; f75 key 10; f83 key 11; f85 key 12; f88 key 13; f94 key 14; f100 key 15; f109 key 16; f119 key 17; f128 key 18; f140 key 19; f142 key 20; f145 key 21; f151 key 22; f157 key 23; f166 key 24; f178 key 25; f180 key 26; f183 key 27; f189 key 28; f195 key 29; f204 key 30; f216 key 31; f218 key 32; f221 key 33; f227 key 34; f234 key 35

## (d) Grips as they take hold, and the face

| Clip | Hand | Rung | Frame | Over shoulder m | Over eyes m | Reach | Hips from rungs m | Shoulder from rungs m | Elbow out m |
|---|---|---|---|---|---|---|---|---|---|
| climb_on_bottom | L | 5 | 23 | 0.140 | 0.033 | 0.984 | 0.425 | 0.271 | 0.079 |
| climb_on_bottom | R | 6 | 45 | 0.094 | -0.018 | 0.940 | 0.271 | 0.280 | 0.067 |
| climb_up | L | 7 | 23 | 0.065 | -0.048 | 0.940 | 0.278 | 0.303 | 0.098 |
| climb_up | R | 8 | 42 | 0.095 | -0.008 | 0.941 | 0.271 | 0.290 | 0.082 |
| climb_off_top | L | 16 | 43 | 0.035 | -0.147 | 0.940 | 0.286 | 0.308 | 0.151 |
| climb_off_top | L | 17 | 81 | 0.093 | -0.080 | 0.917 | 0.271 | 0.289 | 0.146 |
| climb_off_top | L | L | 138 | 0.077 | -0.090 | 0.941 | 0.196 | 0.209 | 0.224 |
| climb_off_top | R | R | 119 | 0.097 | -0.036 | 0.816 | 0.196 | 0.208 | 0.234 |
| climb_on_top | L | L | 31 | -0.127 | -0.295 | 0.700 | -0.135 | -0.130 | 0.112 |
| climb_on_top | L | 17 | 113 | -0.223 | -0.385 | 0.941 | 0.206 | 0.198 | 0.132 |
| climb_on_top | L | 16 | 170 | -0.128 | -0.284 | 0.916 | 0.277 | 0.269 | 0.140 |
| climb_on_top | L | 15 | 208 | -0.103 | -0.261 | 0.941 | 0.317 | 0.293 | 0.133 |
| climb_on_top | R | R | 31 | -0.122 | -0.295 | 0.668 | -0.135 | -0.123 | 0.108 |
| climb_on_top | R | 16 | 132 | -0.179 | -0.289 | 0.922 | 0.297 | 0.225 | 0.136 |
| climb_down | L | 5 | 39 | -0.017 | -0.192 | 0.820 | 0.293 | 0.283 | 0.149 |
| climb_down | R | 6 | 17 | -0.055 | -0.220 | 0.823 | 0.304 | 0.275 | 0.160 |
| climb_off_bottom | R | 4 | 14 | -0.087 | -0.203 | 0.940 | 0.374 | 0.298 | 0.166 |

| Clip | Face and hair to a rung, closest mm (frame, rung) | to a rail (frame, rail) | to a hand, closest mm (frame, hand) | Frames under 40 mm (under 20 mm) | Head tilt back, most deg (frame; frames over 30) | Boots apart, closest mm (frame) |
|---|---|---|---|---|---|---|
| climb_on_bottom | 50.5 (f28, 5) | 133.8 (f23, L) | 19.4 (f28, L) | 32 (2) | 29.5 (f12; 0) | 82.5 (f42) |
| climb_up | 126.1 (f7, 7) | 200.0 (f0, None) | 40.0 (f33, R) | 1 (0) | 29.5 (f0; 0) | 31.3 (f29) |
| climb_off_top | 36.7 (f103, 17) | 79.4 (f106, R) | 37.1 (f104, L) | 2 (0) | 29.5 (f0; 0) | 3.3 (f89) |
| climb_on_top | 39.3 (f130, 17) | 87.1 (f128, R) | 29.1 (f221, R) | 9 (0) | 23.5 (f226; 0) | 47.2 (f86) |
| climb_down | 66.2 (f23, 7) | 152.7 (f24, L) | 22.4 (f23, L) | 17 (0) | 23.6 (f17; 0) | 63.1 (f35) |
| climb_off_bottom | 22.4 (f20, 5) | 83.9 (f18, L) | 0.0 (f18, L) | 20 (11) | 29.5 (f22; 0) | 1000.0 (f0) |

### The head against the capture's own and the shoulders (round 8)

Lines: the head at most 30 deg back past rest, and within 20 deg of the capture's own clamped to 30, either way (aim 10); the shoulders at most 45 deg of extension at any elbow height. The capture's own is read from the run's retargeted file: `local/out/skywright/work/retargeted-r8c.blend`, sha256 94c98a3ee065....

| Clip | Head back, most / min / mean | Against the capture's: most back (frame) / most forward (frame) / mean | Frames over the aim (over the line) | The capture's own past 30 | Measured from | Shoulder extension, most L / R |
|---|---|---|---|---|---|---|
| climb_on_bottom | 29.5 / 1.9 / 25.2 | 3.3 (f11) / -0.5 (f14) / -0.1 | 0 (0) | 38 | the retargeted capture's own LDR_O12_Std_Rlx_To_Ascd_LU (the run's file, at its 30.000 frames a second) | 6.4 (f0) / 5.5 (f0) |
| climb_up | 29.5 / 29.5 / 29.5 | -0.5 (f0) / -0.5 (f0) / -0.5 | 0 (0) | 43 | the retargeted capture's own LDR_O12_Ascd_LU_Loop (the run's file, at its 30.000 frames a second) | -90.0 (fNone) / -90.0 (fNone) |
| climb_off_top | 29.5 / -8.0 / 10.8 | 6.5 (f33) / -18.1 (f152) / -10.2 | 136 (0) | 108 | the retargeted capture's own LDR_O12_Ascd_LU_To_Std_Rlx (the run's file, at its 30.000 frames a second) | 25.5 (f179) / 37.7 (f186) |
| climb_on_top | 23.5 / -8.0 / 11.8 | -1.9 (f0) / -18.1 (f131) / -14.5 | 183 (0) | 183 | the retargeted capture's own LDR_O12_Std_Rlx_To_Dscd_LU (the run's file, at its 30.000 frames a second) | 18.6 (f50) / 36.4 (f49) |
| climb_down | 23.6 / 23.4 / 23.5 | -6.4 (f17) / -6.6 (f7) / -6.5 | 0 (0) | 43 | the retargeted capture's own LDR_O12_Dscd_LU_Loop (the run's file, at its 30.000 frames a second) | -90.0 (fNone) / -90.0 (fNone) |
| climb_off_bottom | 29.5 / 1.9 / 18.1 | 10.0 (f12) / -6.5 (f0) / 5.7 | 0 (0) | 4 | the retargeted capture's own LDR_O12_Dscd_LU_To_Std_Rlx (the run's file, at its 30.000 frames a second) | 11.8 (f42) / 9.6 (f47) |

Skin's closest distance to each rail (mm; negative: inside), per clip: climb_on_bottom rail.L 11.0 (f18, L fingers), rail.R 11.9 (f39, R fingers); climb_up rail.L 61.8 (f3, L leg), rail.R 63.4 (f26, R leg); climb_off_top rail.L -0.1 (f138, L fingers), rail.R -0.2 (f118, R fingers); climb_on_top rail.L -0.1 (f49, L fingers), rail.R -0.2 (f30, R fingers); climb_down rail.L 25.4 (f26, L fingers), rail.R 37.7 (f3, R fingers); climb_off_bottom rail.L 6.3 (f18, L fingers), rail.R 43.9 (f2, R fingers)

### climb_off_top: the hands' planned holds by the rails (bar, height over the roof's top, frames, held frames, reach at the held window's ends, the planner's forearm angle; reach limits [0.0, 0.95])

- L hand on rail: 0.319 m, f134-207, held f138-203, reach 0.941 .. 0.700
- R hand on rail: 0.359 m, f115-207, held f119-203, reach 0.816 .. 0.668
- the holds end: {}; the rung holds next to them: {}
- note: climb_off_top: the hands let go at f207, the clip ends at f236
- note: climb_off_top f143: 8.75 mm of R leg into rail.R (pushes {})
- note: climb_off_top f154: 6.03 mm of L leg into rail.L (pushes {})
- note: climb_off_top f155: 3.29 mm of L leg into rail.L (pushes {})
- note: climb_off_top f154: 4.31 mm of L leg into rail.L (pushes {})
- note: climb_off_top f154: 5.96 mm of L leg into rail.L (pushes {})
- note: climb_off_top f154: 2.36 mm of L leg into rail.L (pushes {})
- note: climb_off_top f154: 2.04 mm of L leg into rail.L (pushes {})

### climb_on_top: the hands' planned holds by the rails (bar, height over the roof's top, frames, held frames, reach at the held window's ends, the planner's forearm angle; reach limits [0.0, 0.95])

- L hand on rail: 0.639 m, f27-100, held f31-96, reach 0.700 .. 0.868
- R hand on rail: 0.639 m, f27-119, held f31-115, reach 0.668 .. 0.813
- the holds end: {}; the rung holds next to them: {}

### Swings (round 7): each hand and foot between two contacts: frames, path / straight line (m), turn travelled / direct (deg), the detour (deg), fastest turn in one frame; the short way: a detour of at most 30; the long way round (a detour over 180) fails. The swings that are not the short way are listed

- climb_on_bottom: 2 swings, 0 not the short way; longest path over straight 1.34; largest detour 0 deg; fastest 3 deg/frame
- climb_up: 4 swings, 2 not the short way; longest path over straight 1.90; largest detour 92 deg; fastest 32 deg/frame
  - L_hand f4-19 L_hand rung 5 -> L_hand rung 7: 0.612 / 0.351 m, 179 / 50 deg, detour 92, 24 deg/frame
  - R_hand f27-38 R_hand rung 6 -> R_hand rung 8: 0.611 / 0.321 m, 155 / 66 deg, detour 58, 32 deg/frame
- climb_off_top: 10 swings, 2 not the short way; longest path over straight 3.03; largest detour 53 deg; fastest 49 deg/frame
  - L_hand f30-39 L_hand rung 15 -> L_hand rung 16: 0.346 / 0.169 m, 91 / 31 deg, detour 53, 23 deg/frame
  - R_hand f106-115 R_hand rung 16 -> R_hand rail R: 0.708 / 0.525 m, 164 / 109 deg, detour 30, 49 deg/frame
- climb_on_top: 10 swings, 2 not the short way; longest path over straight 3.31; largest detour 49 deg; fastest 47 deg/frame
  - L_hand f157-166 L_hand rung 17 -> L_hand rung 16: 0.381 / 0.115 m, 121 / 72 deg, detour 31, 27 deg/frame
  - L_hand f195-204 L_hand rung 16 -> L_hand rung 15: 0.366 / 0.167 m, 92 / 33 deg, detour 49, 20 deg/frame
- climb_down: 2 swings, 1 not the short way; longest path over straight 1.93; largest detour 56 deg; fastest 28 deg/frame
  - L_hand f24-35 L_hand rung 7 -> L_hand rung 5: 0.596 / 0.309 m, 164 / 85 deg, detour 56, 28 deg/frame
- climb_off_bottom: 2 swings, 0 not the short way; longest path over straight 1.86; largest detour 0 deg; fastest 2 deg/frame

### Every stance on its surface from its first held frame

- climb_on_bottom: 4 stances, all on their surface on their first frame
- climb_up: 4 stances, all on their surface on their first frame
- climb_off_top: 8 stances, all on their surface on their first frame
- climb_on_top: 8 stances, all on their surface on their first frame
- climb_down: 3 stances, all on their surface on their first frame
- climb_off_bottom: 4 stances, all on their surface on their first frame
- climb_on_bottom, under 40 mm: f13 L hand 36.8, f14 L hand 38.8, f16 L hand 32.8, f17 L hand 27.0, f18 L hand 23.7, f19 L hand 37.2, f20 L hand 28.9, f21 L hand 23.1, f22 L hand 23.3, f23 L hand 24.1, f24 L hand 26.5, f25 L hand 28.6, f26 L hand 27.9, f27 L hand 24.5, f28 L hand 19.4, f29 L hand 19.6, f29 R hand 39.8, f30 L hand 23.5, f31 L hand 34.7, f32 R hand 33.0, f33 R hand 23.7, f34 R hand 21.3, f35 R hand 21.5, f36 R hand 29.5, f37 R hand 31.1, f38 R hand 35.6, f40 R hand 28.3, f41 R hand 36.8, f42 R hand 32.9, f43 R hand 35.2, f44 R hand 36.4, f45 R hand 38.6, f46 R hand 39.2
- climb_up, under 40 mm: f33 R hand 40.0
- climb_off_top, under 40 mm: f103 rung 17 36.7, f103 L hand 38.1, f104 rung 17 37.7, f104 L hand 37.1
- climb_on_top, under 40 mm: f129 L hand 39.0, f130 rung 17 39.3, f130 L hand 37.6, f197 L hand 39.9, f215 R hand 38.2, f216 R hand 34.4, f220 R hand 39.3, f221 R hand 29.1, f222 R hand 31.8, f223 R hand 37.2
- climb_down, under 40 mm: f1 R hand 31.9, f2 R hand 33.5, f3 R hand 36.1, f4 R hand 32.0, f5 R hand 26.9, f6 R hand 34.7, f20 L hand 34.1, f21 L hand 29.8, f22 L hand 23.9, f23 L hand 22.4, f24 L hand 23.1, f25 L hand 33.6, f26 L hand 29.8, f27 L hand 22.8, f28 L hand 29.9, f29 L hand 35.0, f30 L hand 35.3
- climb_off_bottom, under 40 mm: f1 R hand 33.2, f2 R hand 32.0, f3 R hand 35.0, f4 R hand 33.2, f5 R hand 39.3, f13 L hand 33.5, f14 L hand 20.6, f15 L hand 10.6, f16 rung 5 38.9, f16 L hand 12.8, f17 rung 5 35.8, f17 L hand 19.4, f18 rung 5 27.5, f18 L hand (crossing, 4 triangle pairs) 0.0, f19 rung 5 24.8, f19 L hand 1.1, f20 rung 5 22.4, f20 L hand (crossing, 2 triangle pairs) 0.0, f21 rung 5 27.2, f21 L hand (crossing, 38 triangle pairs) 0.0, f22 rung 5 26.5, f22 L hand (crossing, 175 triangle pairs) 0.0, f23 rung 5 26.3, f23 L hand (crossing, 203 triangle pairs) 0.0, f24 rung 5 26.6, f24 L hand (crossing, 115 triangle pairs) 0.0, f25 rung 5 30.6, f25 L hand 9.5, f26 rung 5 36.9, f27 rung 5 39.8

## (e) Wrists (turn from the neutral, + pronation; extension, flexion, side bend from rest)

Aims: turn 75, extension 45, flexion 45, ulnar 30, radial 15. Limits (fail): turn 85, extension 60, flexion 60, ulnar 35, radial 20. A palm on the roof: extension aim 75, limit 85.

| Clip | Hand | Turn | Extension | Flexion | Ulnar | Radial | Off the hinge's plane | Frames over an aim | Frames past a limit |
|---|---|---|---|---|---|---|---|---|---|
| climb_on_bottom | L | 73.7 (f25) | 36.3 (f27) | 15.1 (f18) | 18.4 (f40) | 7.4 (f18) | 10.3 (f5) | 0 | 0 |
| climb_on_bottom | R | 65.4 (f42) | 11.1 (f1) | 21.8 (f40) | 26.0 (f46) | 11.2 (f25) | 47.8 (f24) | 0 | 0 |
| climb_up | L | 62.8 (f18) | 1.5 (f19) | 19.4 (f18) | 22.7 (f4) | 3.2 (f38) | 10.3 (f0) | 0 | 0 |
| climb_up | R | 63.0 (f37) | 4.1 (f38) | 28.4 (f35) | 25.9 (f31) | 1.4 (f15) | 9.9 (f0) | 0 | 0 |
| climb_off_top | L | 72.2 (f134) | 11.1 (f222) | 42.0 (f71) | 34.8 (f133) | 17.1 (f211) | 10.3 (f0) | 9 | 0 |
| climb_off_top | R | 83.5 (f115) | 42.3 (f186) | 56.6 (f187) | 34.6 (f114) | 17.6 (f110) | 9.9 (f0) | 43 | 0 |
| climb_on_top | L | 78.0 (f124) | 17.8 (f100) | 39.8 (f164) | 34.4 (f102) | 17.1 (f23) | 10.3 (f13) | 9 | 0 |
| climb_on_top | R | 80.4 (f119) | 48.5 (f49) | 33.4 (f123) | 34.7 (f120) | 19.6 (f124) | 9.9 (f13) | 36 | 0 |
| climb_down | L | 71.9 (f24) | 5.6 (f21) | 26.3 (f33) | 34.2 (f37) | 2.2 (f26) | 10.3 (f0) | 3 | 0 |
| climb_down | R | 65.8 (f42) | 4.0 (f38) | 21.8 (f3) | 29.0 (f18) | 0.0 (fNone) | 9.9 (f0) | 0 | 0 |
| climb_off_bottom | L | 79.0 (f13) | 41.8 (f32) | 25.4 (f18) | 24.5 (f15) | 18.5 (f32) | 10.3 (f0) | 6 | 0 |
| climb_off_bottom | R | 65.8 (f0) | 10.8 (f55) | 26.3 (f3) | 23.0 (f6) | 4.4 (f17) | 9.9 (f0) | 0 | 0 |
- climb_off_top L over an aim: f109 ulnar 30.4, f110 ulnar 33.5, f111 ulnar 31.7, f132 ulnar 34.1, f133 ulnar 34.8, f208 radial 15.3, f209 radial 15.6, f210 radial 16.8, f211 radial 17.1
- climb_off_top R over an aim: f33 ulnar 31.4, f36 ulnar 32.0, f110 radial 17.6, f112 ulnar 34.3, f113 ulnar 34.5, f114 ulnar 34.6, f115 turn 83.5, f115 ulnar 31.6, f116 turn 82.7, f116 ulnar 31.0, f117 turn 81.8, f117 ulnar 30.2, f118 turn 81.6, f119 turn 81.1, f120 turn 81.1, f121 turn 81.1
- climb_on_top L over an aim: f23 radial 17.1, f24 radial 16.8, f25 radial 15.6, f26 radial 15.3, f100 ulnar 30.5, f101 ulnar 34.2, f102 ulnar 34.4, f103 ulnar 33.8, f124 turn 78.0
- climb_on_top R over an aim: f23 radial 15.8, f24 radial 15.9, f49 extension 48.5, f91 turn 75.4, f92 turn 76.9, f93 turn 77.3, f94 turn 77.3, f95 turn 77.2, f96 turn 77.2, f97 turn 77.2, f98 turn 77.2, f99 turn 77.2, f100 turn 77.2, f101 turn 77.2, f102 turn 77.3, f103 turn 77.4
- climb_down L over an aim: f35 ulnar 33.9, f37 ulnar 34.2, f38 ulnar 31.2
- climb_off_bottom L over an aim: f11 turn 76.5, f12 turn 78.6, f13 turn 79.0, f14 turn 78.4, f15 turn 76.8, f32 radial 18.5

## (g) Feet on rungs (where the rung sits along the boot, heel 0 to toe 1; sole pitch, toes up +)

Round 8's boot test on the sole: touching (closest skin 2 mm in to 3 mm out), on the ball (0.35-0.95), square (turned at most 25 deg), level across (roll at most 10 deg, read from the sole's lowest skin in slices across the boot). Frames failing each test are listed when any do.

| Clip | Foot | Rung | Frames | Landing: place, pitch | Stance: place, pitch | Gap mm | Turned deg | Roll deg | Moved mm | First frame holds | Failing |
|---|---|---|---|---|---|---|---|---|---|---|---|
| climb_on_bottom | R | 1 | 31-51 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_on_bottom | L | 2 | 50-51 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | 14.2..14.2 | 0.0..0.0 | 0.00 | yes | - |
| climb_up | L | 2 | 0-21 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | 14.2..14.2 | 0.0..0.0 | 0.00 | yes | - |
| climb_up | R | 1 | 0-1 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_up | R | 3 | 21-42 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_up | L | 4 | 41-42 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | 14.2..14.2 | 0.0..0.0 | 0.00 | yes | - |
| climb_off_top | L | 12 | 0-45 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | 14.2..14.2 | 0.0..0.0 | 0.00 | yes | - |
| climb_off_top | R | 11 | 0-7 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_off_top | R | 13 | 24-83 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | 0.0..0.0 | 0.00 | yes | - |
| climb_off_top | L | 14 | 62-140 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | 14.2..14.2 | 0.0..0.0 | 0.00 | yes | - |
| climb_off_top | R | 15 | 100-159 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_off_top | L | 16 | 157-178 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..1.09 | 14.2..14.2 | 0.0..0.0 | 0.62 | yes | - |
| climb_on_top | L | 16 | 56-77 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..1.17 | 2.4..2.4 | 0.0..0.0 | 0.68 | yes | - |
| climb_on_top | R | 15 | 75-134 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.49..0.50 | -8.8..-8.8 | 0.0..0.0 | 0.01 | yes | - |
| climb_on_top | L | 14 | 94-172 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | 2.4..2.4 | 0.0..0.0 | 0.00 | yes | - |
| climb_on_top | R | 13 | 151-210 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | -8.8..-8.8 | 0.0..0.0 | 0.00 | yes | - |
| climb_on_top | L | 12 | 189-233 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | 2.4..2.4 | 0.0..0.0 | 0.00 | yes | - |
| climb_on_top | R | 11 | 227-234 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | -8.8..-8.8 | 0.0..0.0 | 0.00 | yes | - |
| climb_down | R | 3 | 0-22 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | -8.8..-8.8 | -0.0..-0.0 | 0.00 | yes | - |
| climb_down | L | 2 | 19-42 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | 2.4..2.4 | 0.0..0.0 | 0.00 | yes | - |
| climb_down | R | 1 | 38-42 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | -8.8..-8.8 | -0.0..-0.0 | 0.00 | yes | - |
| climb_off_bottom | L | 2 | 0-0 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | 2.4..2.4 | 0.0..0.0 | 0.00 | yes | - |
| climb_off_bottom | R | 1 | 0-21 | 0.73, 3.0 | 0.73-0.73, 3.0..3.0 | 0.50..0.50 | -8.8..-8.8 | -0.0..-0.0 | 0.00 | yes | - |

Roof stances (round 8: at least 0.67 of the in-band sole on the roof's top): climb_off_top R_foot roof f176 0.94 (f176); climb_off_top L_foot roof f195 0.94 (f195); climb_on_top L_foot roof f0 0.94 (f0); climb_on_top R_foot roof f0 0.94 (f0)

## (f) Joins: each transition's correction into its loop, measured on the mesh (round 8: the largest vertex distance between the fit's frames as solved before the join's ramp and the exported ones, over the whole ramp; fails over 20 mm or under 10 frames; the saved frames checked against the export just outside the ramp)

From `local/out/skywright/skywright-climb-prejoin-r8c.json`.

- climb_on_bottom (with climb_up, at its end): 3.82 mm at f50 (R hand), ramp 13 frames (10 over a tenth of the most), the saved frames 0.002 mm off the export at f38; the fit's own record {'loop': 'climb_up', 'at': 'end', 'raw_move_mm': 26.04, 'raw_bone': 'L_Mid3', 'body': {'dx': 0.0, 'dz': 0.0, 'lean': 0.0, 'head': 0.0}, 'final_move_mm': 2.88, 'final_bone': 'R_Hand', 'frames': 12, 'loop_place_rungs': 0}
- climb_off_top (with climb_up, at its start): 3.45 mm at f0 (R hand), ramp 13 frames (10 over a tenth of the most), the saved frames 0.002 mm off the export at f13; the fit's own record {'loop': 'climb_up', 'at': 'start', 'final_move_mm': 2.73, 'final_bone': 'R_Hand', 'frames': 12, 'loop_place_rungs': 8, 'designed': True}
- climb_on_top (with climb_down, at its end): 10.98 mm at f234 (L arm), ramp 13 frames (10 over a tenth of the most), the saved frames 0.002 mm off the export at f221; the fit's own record {'loop': 'climb_down', 'at': 'end', 'final_move_mm': 6.96, 'final_bone': 'L_ElbowShareBone', 'frames': 12, 'loop_place_rungs': 8, 'designed': True}
- climb_off_bottom (with climb_down, at its start): 11.20 mm at f1 (L arm), ramp 13 frames (9 over a tenth of the most), the saved frames 0.001 mm off the export at f13; the fit's own record {'loop': 'climb_down', 'at': 'start', 'raw_move_mm': 0.19, 'raw_bone': 'R_Mid3', 'body': {'dx': 0.0, 'dz': 0.0, 'lean': 0.0, 'head': 0.0}, 'final_move_mm': 6.96, 'final_bone': 'L_ElbowShareBone', 'frames': 12, 'loop_place_rungs': 0}

## (c) The top clips: three points of contact and the trunk's lean (round 8)

- **climb_off_top**: window [103, 194] (from the first hand leaving its rung for a rail (f103) to both feet on the roof (f195)); frames breaking it: none. Trunk lean most 17.3 deg (f106), frames over 30: none, over 35: 0
  - R_hand free f103-118, held throughout by L_foot, L_hand, R_foot
  - L_hand free f122-137, held throughout by L_foot, R_foot, R_hand
  - L_foot free f141-156, held throughout by L_hand, R_foot, R_hand
  - R_foot free f160-175, held throughout by L_foot, L_hand, R_hand
  - L_foot free f179-194, held throughout by L_hand, R_foot, R_hand
  - trunk lean per frame (deg): 6 6 6 6 6 6 6 6 6 4 2 1 1 1 1 1 1 4 6 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 5 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 4 3 2 0 2 4 7 9 12 14 16 17 17 17 15 12 9 5 2 1 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 0 4 2 1 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2
- **climb_on_top**: window [40, 231] (from the first foot leaving the roof (f40) to R_hand leaving for its swing into the loop (f231)); frames breaking it: none. Trunk lean most 20.7 deg (f128), frames over 30: none, over 35: 0
  - L_foot free f40-55, held throughout by L_hand, R_foot, R_hand
  - R_foot free f59-74, held throughout by L_foot, L_hand, R_hand
  - L_foot free f78-93, held throughout by L_hand, R_foot, R_hand
  - L_hand free f97-112, held throughout by L_foot, R_foot, R_hand
  - R_hand free f116-131, held throughout by L_foot, L_hand, R_foot
  - R_foot free f135-150, held throughout by L_foot, L_hand, R_hand
  - L_hand free f154-169, held throughout by L_foot, R_foot, R_hand
  - L_foot free f173-188, held throughout by L_hand, R_foot, R_hand
  - L_hand free f192-207, held throughout by L_foot, R_foot, R_hand
  - R_foot free f211-226, held throughout by L_foot, L_hand, R_hand
  - R_hand free f231-231, held throughout by L_foot, L_hand, R_foot
  - trunk lean per frame (deg): 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 1 5 3 0 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 1 1 1 1 2 3 4 5 6 6 3 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 2 3 6 9 12 15 18 20 21 20 19 18 15 13 10 8 6 4 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 5 8 7 4 2 3 6 9 12 15 16 16 16 16 16 16 16 15 14 12 10 8 6 4 3 2 3 3 3 4 5 6 6 7 8 9 9 9 6 3 4 8 9 9 8 6 5 4 3 3 3 3 3 3 3 3

## Inside the trellis (deepest per body part and kind of solid, mm; loops at every place)

| Clip | Part and solid | Deepest | Frame | Solid | Place |
|---|---|---|---|---|---|
| climb_on_bottom | R fingers|rung | 0.56 | 44 | rung.06 | 0 |
| climb_on_bottom | L foot|ground | 0.27 | 34 | ground | 0 |
| climb_on_bottom | L fingers|rung | 0.04 | 51 | rung.05 | 0 |
| climb_on_bottom | R foot|ground | -0.49 | 17 | ground | 0 |
| climb_on_bottom | R foot|rung | -0.50 | 50 | rung.01 | 0 |
| climb_on_bottom | L foot|rung | -0.50 | 50 | rung.02 | 0 |
| climb_up | R fingers|rung | 0.28 | 41 | rung.16 | 4 |
| climb_up | L fingers|rung | 0.04 | 42 | rung.15 | 4 |
| climb_up | R foot|rung | -0.50 | 25 | rung.11 | 4 |
| climb_up | L foot|rung | -0.50 | 0 | rung.02 | 0 |
| climb_off_top | R fingers|rung | 0.25 | 103 | rung.16 | 0 |
| climb_off_top | R fingers|rail | 0.25 | 118 | rail.R | 0 |
| climb_off_top | L fingers|rail | 0.05 | 138 | rail.L | 0 |
| climb_off_top | L fingers|rung | 0.04 | 121 | rung.17 | 0 |
| climb_off_top | L foot|rung | -0.42 | 179 | rung.16 | 0 |
| climb_off_top | R foot|roof | -0.47 | 192 | roof | 0 |
| climb_off_top | R foot|rung | -0.50 | 112 | rung.15 | 0 |
| climb_off_top | L foot|roof | -0.50 | 236 | roof | 0 |
| climb_off_top | R leg|rail | -1.07 | 143 | rail.R | 0 |
| climb_off_top | L leg|rail | -1.55 | 154 | rail.L | 0 |
| climb_on_top | R fingers|rung | 0.26 | 231 | rung.16 | 0 |
| climb_on_top | R fingers|rail | 0.25 | 30 | rail.R | 0 |
| climb_on_top | L fingers|rail | 0.05 | 49 | rail.L | 0 |
| climb_on_top | L fingers|rung | 0.04 | 234 | rung.15 | 0 |
| climb_on_top | L fingers|roof | -0.26 | 109 | roof | 0 |
| climb_on_top | R foot|roof | -0.47 | 37 | roof | 0 |
| climb_on_top | R foot|rung | -0.49 | 130 | rung.15 | 0 |
| climb_on_top | L foot|roof | -0.50 | 39 | roof | 0 |
| climb_on_top | L foot|rung | -0.50 | 234 | rung.12 | 0 |
| climb_down | L fingers|rung | 1.18 | 38 | rung.05 | 0 |
| climb_down | R fingers|rung | 0.36 | 39 | rung.14 | 4 |
| climb_down | R foot|rung | -0.50 | 38 | rung.09 | 4 |
| climb_down | L foot|rung | -0.50 | 32 | rung.10 | 4 |
| climb_off_bottom | R fingers|rung | 0.25 | 13 | rung.04 | 0 |
| climb_off_bottom | L fingers|rung | 0.04 | 13 | rung.05 | 0 |
| climb_off_bottom | R foot|ground | -0.46 | 45 | ground | 0 |
| climb_off_bottom | R foot|rung | -0.50 | 6 | rung.01 | 0 |
| climb_off_bottom | L foot|rung | -0.50 | 0 | rung.02 | 0 |
| climb_off_bottom | L foot|ground | -0.50 | 59 | ground | 0 |

## IK (the fit's own misses from the clip's extras; on held frames they fail over 2 mm)

- climb_on_bottom: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 0.0 mm (fNone, 0 frames over 1 mm); L_foot 0.0 mm (fNone, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)
- climb_up: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 0.0 mm (fNone, 0 frames over 1 mm); L_foot 0.0 mm (fNone, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)
- climb_off_top: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 0.0 mm (fNone, 0 frames over 1 mm); L_foot 0.6 mm (f170, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)
- climb_on_top: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 0.0 mm (fNone, 0 frames over 1 mm); L_foot 0.7 mm (f64, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)
- climb_down: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 0.0 mm (fNone, 0 frames over 1 mm); L_foot 0.0 mm (fNone, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)
- climb_off_bottom: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 0.0 mm (fNone, 0 frames over 1 mm); L_foot 0.0 mm (fNone, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)

## Empty held windows

- none

## Seams and joins (largest vertex jump, mm)

- climb_up seam: 0.002
- climb_down seam: 0.001
- climb_on_bottom -> climb_up: 0.0
- climb_up -> climb_off_top: 0.004
- climb_on_top -> climb_down: 0.004
- climb_down -> climb_off_bottom: 0.0
