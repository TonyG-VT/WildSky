# Climb check (r8c)

Measured on `local/out/rafi/rafi-climb-r8c.glb` and `local/out/rafi/test-trellis-r8c.glb` by `tools/anim/climb_check.py` (round 5), on Blender's own deformed mesh, with the measures the fit verifies itself with (`tools/anim/supports.py`). Millimetres and degrees; frames from 0 in each clip. Rungs 30 mm round, 210.6 mm apart, 17 of them; roof top 3.581 m; coping edge 0.045 m behind the rung axis. Centre of mass: uniform density inside the closed skin (signed tetrahedra, divergence theorem; the skin's few holes capped by fans to each hole's centre) (closure 0.57 mm).

Bones: 82 (input 82); missing []; extra []; parents changed []; rest pose moved at most 0.000 mm / 0.000 deg.

Supports: a patch counts skin from 2 mm under its face to 3 mm over it; minimum patch sizes (mm) {'palm': 20.4, 'foot': 82.7} (palm: skin of the palm itself (the hand bone's), at least half the knuckle span (index to little-finger knuckle, 40.8 mm), on the same face as the hand's patch; foot: 0.4 of the sole's length; on the roof, at least 0.67 of the sole's length over the roof's top; foot_rung: four tests on the sole (boot skin within 8 mm of the floor at rest, facing down): touching (its closest skin within 3 mm of the rung's surface, none more than 2 mm inside it); on the ball (the rung between 0.35 and 0.95 of the boot from the heel, where the rung's axis passes under the boot's centre line); square (the sole's forward, seen from above, at most 25 deg from square to the rung); level across (the boot's roll about its own forward axis at most 10 deg: in slices 0.035 of the sole's width wide across the boot, the sole's lowest skin within 0.12 of the boot's length either side of the rung's line, measured from the level sole plane; the slope of the line under those lows); join: pieces of one support's skin within 0.05 of the sole's width (6.1 mm) are one patch (the boot's tread blocks); knuckles: a grip's index and little-finger knuckles within one knuckle span of the bar's surface; forearm: a grip's forearm (elbow to wrist) at least 45 degrees from the bar's axis; wrist: a grip's wrist inside its limits (turn, extension, flexion, ulnar and radial bend: the rig map's wrist_limit) on every held frame (round 8)). Grip reference enclosure (the file's own hand_grip on the README's bar, grip_probe.py): {'L': 0.2809, 'R': 0.3086}; a held grip needs 0.9 of it. Sole set against the boot skin that touches the floor at rest: {'L': 0.951, 'R': 0.959}.

**Verdict: FAIL**

- climb_off_bottom: the face or hair under 2 cm from a rung or a hand on 12 frames (closest -1.5 mm, rung 5, f11)

## Worst of each measure

| Measure | Worst | Clip | Frame | Where |
|---|---|---|---|---|
| count_R1 | 0.0 | climb_on_bottom | None |  |
| count_R2 | 0.0 | climb_on_bottom | None |  |
| count_R3 | 0.0 | climb_on_bottom | None |  |
| count_R4 | 0.0 | climb_on_bottom | None |  |
| face_to_hand_mm | 5.426 | climb_off_bottom | 22 | hand L |
| face_to_rail_mm | 83.032 | climb_off_bottom | 18 |  |
| face_to_rung_mm | -1.489 | climb_off_bottom | 11 |  |
| foot_into_rung_mm | -0.5 | climb_on_bottom | 31 | foot R |
| foot_on_rung_moved_mm | 0.0 | climb_on_bottom | 31 | foot R |
| foot_roll_deg_most | 0.0 | climb_on_bottom | 31 | foot R |
| foot_yaw_deg_most | 14.1 | climb_on_bottom | 50 | foot L |
| grip_enclosure_share_lowest | 0.972 | climb_on_top | None | grip L rung.16 f166 |
| grip_forearm_deg_lowest | 45.4 | climb_off_top | None | grip R rung.16 f77 |
| grip_seat_mm | 0.01 | climb_off_top | None | grip R rung.16 f77 |
| grip_skin_in_mm | 0.37 | climb_off_top | None | grip L rung.17 f115 |
| grip_wrist_share_of_limit | 0.98 | climb_up | 15 | grip R rung.05 f0 |
| head_over_capture_deg | 10.0 | climb_off_bottom | 12 |  |
| head_tilt_back_deg | 29.5 | climb_on_bottom | 14 |  |
| inside|L fingers|rail | 0.49 | climb_off_top | 175 | solid rail.L, place 0 |
| inside|L fingers|roof | -2.13 | climb_off_top | 163 | solid roof, place 0 |
| inside|L fingers|rung | 0.49 | climb_off_top | 160 | solid rung.17, place 0 |
| inside|L foot|ground | -0.01 | climb_off_bottom | 29 | solid ground, place 0 |
| inside|L foot|roof | -0.06 | climb_on_top | 36 | solid roof, place 0 |
| inside|L foot|rung | -0.5 | climb_on_bottom | 51 | solid rung.02, place 0 |
| inside|L hand|rail | -0.65 | climb_off_top | 221 | solid rail.L, place 0 |
| inside|L hand|rung | -0.66 | climb_on_bottom | 23 | solid rung.04, place 0 |
| inside|L leg|rung | 1.63 | climb_on_top | 84 | solid rung.17, place 0 |
| inside|R fingers|rail | 0.37 | climb_off_top | 156 | solid rail.R, place 0 |
| inside|R fingers|rung | 0.9 | climb_on_bottom | 44 | solid rung.05, place 0 |
| inside|R foot|ground | -0.18 | climb_off_bottom | 35 | solid ground, place 0 |
| inside|R foot|roof | -0.14 | climb_on_top | 35 | solid roof, place 0 |
| inside|R foot|rung | -0.5 | climb_on_bottom | 51 | solid rung.01, place 0 |
| inside|R hand|rail | -0.56 | climb_off_top | 241 | solid rail.R, place 0 |
| inside|R hand|rung | -0.21 | climb_on_bottom | 44 | solid rung.05, place 0 |
| inside|R leg|rung | -3.58 | climb_off_top | 182 | solid rung.16, place 0 |
| inside|head|rung | 1.34 | climb_off_bottom | 11 | solid rung.05, place 0 |
| join_correction_mm | 12.61 | climb_off_bottom | 0 | part head |
| join_jump_mm | 0.007 | climb_up -> climb_off_top | 0 |  |
| planted_moved_mm|foot | 0.0 | climb_on_bottom | 33 | support L_foot ground f0 |
| roof_stance_share_lowest | 0.965 | climb_off_top | 263 | stance R_foot roof f214 |
| shoulder_extension_deg | 10.736 | climb_on_top | 27 | arm L |
| skin_to_rail.L_mm | -0.49 | climb_off_top | 175 | part L fingers |
| skin_to_rail.R_mm | -0.37 | climb_off_top | 156 | part R fingers |
| swing_detour_deg | 103.7 | climb_up | 4 | limb L_hand |
| swing_path_over_straight | 3.02 | climb_off_top | 68 | limb R_hand |
| three_points_broken_frames | 0.0 | climb_off_top | None |  |
| trunk_lean_deg | 6.9 | climb_off_top | 203 |  |
| wrist_extension_deg | 42.411 | climb_off_bottom | 32 | hand L |
| wrist_flexion_deg | 38.303 | climb_off_top | 36 | hand L |
| wrist_radial_deg | 19.745 | climb_up | 26 | hand R |
| wrist_turn_deg | 84.646 | climb_off_bottom | 15 | hand L |
| wrist_ulnar_deg | 31.564 | climb_off_top | 151 | hand R |

## (b) Held: the rules on every frame

| Clip | R1 unsupported | R2 claimed but not held | R3 let go unsupported (windows tested) | R4 off balance |
|---|---|---|---|---|
| climb_on_bottom | 0  | 0 | 0 (6) | 0 |
| climb_up | 0  | 0 | 0 (12) | 0 |
| climb_off_top | 0  | 0 | 0 (14) | 0 |
| climb_on_top | 0  | 0 | 0 (16) | 0 |
| climb_down | 0  | 0 | 0 (9) | 0 |
| climb_off_bottom | 0  | 0 | 0 (4) | 0 |

### Support timelines (frame ranges each support is held and passes its measure; what holds the child)

- **climb_on_bottom** (52 frames): held by f0-22 feet, f23-30 foot and hand, f31-33 feet, f34-49 foot and hand, f50-51 feet
  - L_foot ground: f0-33
  - L_foot rung 2: f50-51
  - L_hand rung 4: f23-51
  - R_foot ground: f0-22
  - R_foot rung 1: f31-51
  - R_hand rung 5: f45-51
- **climb_up** (43 frames): held by f0-1 feet, f2-20 foot and hand, f21-21 feet, f22-40 foot and hand, f41-42 feet
  - L_foot rung 2: f0-21
  - L_foot rung 4: f41-42
  - L_hand rung 4: f0-0
  - L_hand rung 6: f23-42
  - R_foot rung 1: f0-1
  - R_foot rung 3: f21-42
  - R_hand rung 5: f0-22
  - R_hand rung 7: f42-42
- **climb_off_top** (275 frames): held by f0-7 feet, f8-23 foot and hand, f24-83 feet, f84-99 foot and hand, f100-121 feet, f122-137 foot and hand, f138-178 feet, f179-194 foot and hand, f195-197 feet, f198-213 foot and hand, f214-216 feet, f217-232 foot and hand, f233-274 feet
  - L_foot roof: f233-274
  - L_foot rung 12: f0-83
  - L_foot rung 14: f100-178
  - L_foot rung 16: f195-216
  - L_hand rail L: f176-241
  - L_hand rung 14: f0-26
  - L_hand rung 15: f43-45
  - L_hand rung 16: f62-102
  - L_hand rung 17: f119-159
  - R_foot roof: f214-274
  - R_foot rung 11: f0-7
  - R_foot rung 13: f24-121
  - R_foot rung 15: f138-197
  - R_hand rail R: f157-241
  - R_hand rung 15: f0-64
  - R_hand rung 16: f81-140
- **climb_on_top** (273 frames): held by f0-39 feet, f40-55 foot and hand, f56-58 feet, f59-74 foot and hand, f75-77 feet, f78-93 foot and hand, f94-134 feet, f135-150 foot and hand, f151-172 feet, f173-188 foot and hand, f189-248 feet, f249-264 foot and hand, f265-271 feet, f272-272 foot and hand
  - L_foot roof: f0-39
  - L_foot rung 12: f189-271
  - L_foot rung 14: f94-172
  - L_foot rung 16: f56-77
  - L_hand rail L: f31-96
  - L_hand rung 14: f246-272
  - L_hand rung 15: f227-229
  - L_hand rung 16: f170-210
  - L_hand rung 17: f113-153
  - R_foot roof: f0-58
  - R_foot rung 11: f265-272
  - R_foot rung 13: f151-248
  - R_foot rung 15: f75-134
  - R_hand rail R: f31-115
  - R_hand rung 15: f208-268
  - R_hand rung 16: f132-191
- **climb_down** (43 frames): held by f0-18 foot and hand, f19-22 feet, f23-37 foot and hand, f38-42 feet
  - L_foot rung 2: f19-42
  - L_hand rung 4: f39-42
  - L_hand rung 6: f0-20
  - R_foot rung 1: f38-42
  - R_foot rung 3: f0-22
  - R_hand rung 5: f17-38
- **climb_off_bottom** (60 frames): held by f0-0 feet, f1-14 foot and hand, f15-21 feet, f22-32 foot and hand, f33-59 feet
  - L_foot ground: f15-59
  - L_foot rung 2: f0-0
  - L_hand rung 4: f0-13
  - R_foot ground: f33-59
  - R_foot rung 1: f0-21
  - R_hand rung 3: f14-35

### R2 misses (first 12 per clip) and R3

- climb_off_top R3 not tested: L_foot roof ends at f274 (the chain has no clip after climb_off_top)
- climb_off_top R3 not tested: R_foot roof ends at f274 (the chain has no clip after climb_off_top)
- climb_off_bottom R3 not tested: L_foot ground ends at f59 (the chain has no clip after climb_off_bottom)
- climb_off_bottom R3 not tested: R_foot ground ends at f59 (the chain has no clip after climb_off_bottom)

### Three supports or more (for information): ladder frames with at least three limbs holding

- climb_on_bottom: 10 of 29 ladder frames
- climb_up: 5 of 43 ladder frames
- climb_off_top: 242 of 242 ladder frames
- climb_on_top: 241 of 242 ladder frames
- climb_down: 11 of 43 ladder frames
- climb_off_bottom: 11 of 36 ladder frames

### Grips (the six tests on every held frame; round 7 the forearm at least 45 deg from the bar; round 8 the wrist inside its limits, each grip's worst wrist given)

| Clip | Grip | Held | Enclosure lowest / mean (needs) | Seat mm / deg, most | Skin in mm, most | Forearm to the bar, smallest deg | Worst wrist (deg / limit, frame) | Frames failing |
|---|---|---|---|---|---|---|---|---|
| climb_on_bottom | L rung.04 f19 | 23-51 | 0.275 / 0.278 (0.253) | 0.00 / 0.00 | 0.36 | 48.7 | radial 18.7 / 20.0 (f46) | - |
| climb_on_bottom | R rung.05 f41 | 45-51 | 0.304 / 0.307 (0.278) | 0.00 / 0.00 | 0.14 | 52.4 | ulnar 18.7 / 35.0 (f45) | - |
| climb_up | L rung.04 f0 | 0-0 | 0.281 / 0.281 (0.253) | 0.00 / 0.00 | 0.36 | 81.7 | radial 11.8 / 20.0 (f0) | - |
| climb_up | R rung.05 f0 | 0-22 | 0.304 / 0.309 (0.278) | 0.00 / 0.00 | 0.14 | 56.0 | radial 19.6 / 20.0 (f15) | - |
| climb_up | L rung.06 f19 | 23-42 | 0.275 / 0.279 (0.253) | 0.00 / 0.00 | 0.36 | 60.7 | radial 18.3 / 20.0 (f36) | - |
| climb_up | R rung.07 f38 | 42-42 | 0.307 / 0.307 (0.278) | 0.00 / 0.00 | 0.14 | 57.3 | ulnar 14.0 / 35.0 (f42) | - |
| climb_off_top | L rung.14 f0 | 0-26 | 0.275 / 0.279 (0.253) | 0.00 / 0.00 | 0.36 | 73.1 | radial 11.8 / 20.0 (f0) | - |
| climb_off_top | R rung.15 f0 | 0-64 | 0.304 / 0.309 (0.278) | 0.00 / 0.00 | 0.14 | 50.0 | ulnar 20.3 / 35.0 (f33) | - |
| climb_off_top | L rung.15 f39 | 43-45 | 0.281 / 0.281 (0.253) | 0.00 / 0.00 | 0.36 | 68.5 | extension 11.8 / 60.0 (f43) | - |
| climb_off_top | L rung.16 f58 | 62-102 | 0.273 / 0.280 (0.253) | 0.00 / 0.00 | 0.36 | 68.9 | turn 35.0 / 85.0 (f76) | - |
| climb_off_top | R rung.16 f77 | 81-140 | 0.304 / 0.309 (0.278) | 0.01 / 0.00 | 0.14 | 45.4 | ulnar 24.7 / 35.0 (f81) | - |
| climb_off_top | L rung.17 f115 | 119-159 | 0.275 / 0.280 (0.253) | 0.00 / 0.00 | 0.37 | 51.6 | ulnar 18.5 / 35.0 (f149) | - |
| climb_off_top | R rail.R f153 | 157-241 | 0.304 / 0.309 (0.278) | 0.01 / 0.00 | 0.13 | 46.3 | turn 72.7 / 85.0 (f174) | - |
| climb_off_top | L rail.L f172 | 176-241 | 0.275 / 0.279 (0.253) | 0.01 / 0.00 | 0.37 | 51.0 | radial 14.9 / 20.0 (f205) | - |
| climb_on_top | L rail.L f27 | 31-96 | 0.275 / 0.279 (0.253) | 0.01 / 0.00 | 0.37 | 49.3 | ulnar 21.3 / 35.0 (f74) | - |
| climb_on_top | R rail.R f27 | 31-115 | 0.304 / 0.308 (0.278) | 0.01 / 0.00 | 0.13 | 46.6 | ulnar 23.8 / 35.0 (f74) | - |
| climb_on_top | L rung.17 f109 | 113-153 | 0.275 / 0.277 (0.253) | 0.00 / 0.00 | 0.36 | 53.5 | ulnar 16.7 / 35.0 (f123) | - |
| climb_on_top | R rung.16 f128 | 132-191 | 0.304 / 0.308 (0.278) | 0.01 / 0.00 | 0.14 | 55.5 | ulnar 14.5 / 35.0 (f189) | - |
| climb_on_top | L rung.16 f166 | 170-210 | 0.273 / 0.277 (0.253) | 0.00 / 0.00 | 0.36 | 67.6 | turn 23.4 / 85.0 (f175) | - |
| climb_on_top | R rung.15 f204 | 208-268 | 0.304 / 0.309 (0.278) | 0.00 / 0.00 | 0.14 | 58.0 | ulnar 12.0 / 35.0 (f239) | - |
| climb_on_top | L rung.15 f223 | 227-229 | 0.279 / 0.279 (0.253) | 0.00 / 0.00 | 0.36 | 69.1 | extension 12.4 / 60.0 (f227) | - |
| climb_on_top | L rung.14 f242 | 246-272 | 0.275 / 0.278 (0.253) | 0.00 / 0.00 | 0.36 | 68.7 | radial 10.3 / 20.0 (f272) | - |
| climb_down | L rung.06 f0 | 0-20 | 0.275 / 0.278 (0.253) | 0.00 / 0.00 | 0.36 | 58.1 | radial 17.0 / 20.0 (f4) | - |
| climb_down | R rung.05 f13 | 17-38 | 0.304 / 0.309 (0.278) | 0.00 / 0.00 | 0.14 | 73.4 | radial 18.7 / 20.0 (f26) | - |
| climb_down | L rung.04 f35 | 39-42 | 0.276 / 0.279 (0.253) | 0.00 / 0.00 | 0.36 | 74.2 | radial 10.3 / 20.0 (f42) | - |
| climb_off_bottom | L rung.04 f0 | 0-13 | 0.276 / 0.278 (0.253) | 0.00 / 0.00 | 0.36 | 46.1 | turn 81.8 / 85.0 (f13) | - |
| climb_off_bottom | R rung.03 f10 | 14-35 | 0.306 / 0.308 (0.278) | 0.00 / 0.00 | 0.14 | 81.2 | radial 18.3 / 20.0 (f17) | - |

### Planted supports: how far each moved while it held (mm; 2 at most)

- climb_on_bottom: L_foot ground f0 0.00 (f33), R_foot ground f0 0.00 (f22), R_foot rung 1 f31 0.00 (f51), L_foot rung 2 f50 0.00 (f51)
- climb_up: L_foot rung 2 f0 0.00 (f21), R_foot rung 1 f0 0.00 (f1), R_foot rung 3 f21 0.00 (f42), L_foot rung 4 f41 0.00 (f42)
- climb_off_top: L_foot rung 12 f0 0.00 (f83), R_foot rung 11 f0 0.00 (f7), R_foot rung 13 f24 0.00 (f121), L_foot rung 14 f100 0.00 (f178), R_foot rung 15 f138 0.00 (f197), L_foot rung 16 f195 0.00 (f216), R_foot roof f214 0.00 (f274), L_foot roof f233 0.00 (f274)
- climb_on_top: L_foot roof f0 0.00 (f39), R_foot roof f0 0.00 (f58), L_foot rung 16 f56 0.00 (f77), R_foot rung 15 f75 0.00 (f134), L_foot rung 14 f94 0.00 (f172), R_foot rung 13 f151 0.00 (f248), L_foot rung 12 f189 0.00 (f271), R_foot rung 11 f265 0.00 (f272)
- climb_down: R_foot rung 3 f0 0.00 (f22), L_foot rung 2 f19 0.00 (f42), R_foot rung 1 f38 0.00 (f42)
- climb_off_bottom: L_foot rung 2 f0 0.00 (f0), R_foot rung 1 f0 0.00 (f21), L_foot ground f15 0.00 (f59), R_foot ground f33 0.00 (f59)

## (c) The top clips and the centre of mass

| Clip | Seconds | Beats | Head over hips, lowest (m) | Spine bend, most (deg) | COM x range (m) | COM behind the edge |
|---|---|---|---|---|---|---|
| climb_on_bottom | 1.70 | - | 0.281 (f29) | 31.9 (f51) | [-0.337, -0.198] | never |
| climb_up | 1.40 | - | 0.286 (f19) | 32.7 (f19) | [-0.223, -0.198] | never |
| climb_off_top | 9.13 | left hand on rung 14 f0, right hand on rung 15 f0, left foot on rung 12 f0, right foot on rung 11 f0, right foot on rung 13 f24, left hand on rung 15 f39, left hand on rung 16 f58, right hand on rung 16 f77, left foot on rung 14 f100, left hand on rung 17 f115, right foot on rung 15 f138, right hand on its rail at 0.25 m over the roof f153, left hand on its rail at 0.19 m over the roof f172, left foot on rung 16 f195, right foot on the roof f214, left foot on the roof f233 | 0.283 (f13) | 32.4 (f12) | [-0.213, 0.191] | f230-274 |
| climb_on_top | 9.07 | left foot on the roof f0, right foot on the roof f0, left hand on its rail at 0.59 m over the roof f27, right hand on its rail at 0.59 m over the roof f27, left foot on rung 16 f56, right foot on rung 15 f75, left foot on rung 14 f94, left hand on rung 17 f109, right hand on rung 16 f128, right foot on rung 13 f151, left hand on rung 16 f166, left foot on rung 12 f189, right hand on rung 15 f204, left hand on rung 15 f223, left hand on rung 14 f242, right foot on rung 11 f265 | 0.298 (f269) | 15.0 (f266) | [-0.254, 0.191] | f0-41 |
| climb_down | 1.40 | - | 0.294 (f15) | 23.0 (f5) | [-0.232, -0.191] | never |
| climb_off_bottom | 1.97 | - | 0.232 (f24) | 25.2 (f22) | [-0.333, -0.209] | never |
- climb_off_top key poses: f0 key 0; f7 key 1; f13 key 2; f15 key 3; f18 key 4; f30 key 5; f39 key 6; f49 key 7; f58 key 8; f68 key 9; f77 key 10; f83 key 11; f89 key 12; f91 key 13; f94 key 14; f106 key 15; f115 key 16; f121 key 17; f127 key 18; f129 key 19; f132 key 20; f144 key 21; f153 key 22; f163 key 23; f172 key 24; f178 key 25; f184 key 26; f186 key 27; f189 key 28; f197 key 29; f203 key 30; f205 key 31; f208 key 32; f216 key 33; f222 key 34; f224 key 35; f227 key 36; f241 key 37; f257 key 38; f272 key 39
- climb_on_top key poses: f0 key 0; f15 key 1; f31 key 2; f45 key 3; f47 key 4; f50 key 5; f56 key 6; f64 key 7; f66 key 8; f69 key 9; f75 key 10; f83 key 11; f85 key 12; f88 key 13; f94 key 14; f100 key 15; f109 key 16; f119 key 17; f128 key 18; f140 key 19; f142 key 20; f145 key 21; f151 key 22; f157 key 23; f166 key 24; f178 key 25; f180 key 26; f183 key 27; f189 key 28; f195 key 29; f204 key 30; f214 key 31; f223 key 32; f233 key 33; f242 key 34; f254 key 35; f256 key 36; f259 key 37; f265 key 38; f272 key 39

## (d) Grips as they take hold, and the face

| Clip | Hand | Rung | Frame | Over shoulder m | Over eyes m | Reach | Hips from rungs m | Shoulder from rungs m | Elbow out m |
|---|---|---|---|---|---|---|---|---|---|
| climb_on_bottom | L | 4 | 23 | 0.058 | -0.100 | 0.943 | 0.340 | 0.276 | 0.102 |
| climb_on_bottom | R | 5 | 45 | 0.048 | -0.085 | 0.934 | 0.242 | 0.268 | 0.091 |
| climb_up | L | 6 | 23 | 0.013 | -0.118 | 0.939 | 0.244 | 0.275 | 0.101 |
| climb_up | R | 7 | 42 | 0.052 | -0.072 | 0.933 | 0.246 | 0.272 | 0.102 |
| climb_off_top | L | 15 | 43 | -0.026 | -0.217 | 0.839 | 0.247 | 0.257 | 0.157 |
| climb_off_top | L | 16 | 62 | 0.107 | -0.084 | 0.843 | 0.222 | 0.232 | 0.148 |
| climb_off_top | L | 17 | 119 | 0.087 | -0.096 | 0.817 | 0.232 | 0.238 | 0.157 |
| climb_off_top | L | L | 176 | 0.065 | -0.114 | 0.928 | 0.180 | 0.183 | 0.183 |
| climb_off_top | R | 16 | 81 | 0.057 | -0.075 | 0.821 | 0.232 | 0.251 | 0.129 |
| climb_off_top | R | R | 157 | 0.095 | -0.054 | 0.931 | 0.205 | 0.215 | 0.184 |
| climb_on_top | L | L | 31 | -0.053 | -0.220 | 0.694 | -0.138 | -0.143 | 0.125 |
| climb_on_top | L | 17 | 113 | -0.099 | -0.276 | 0.817 | 0.218 | 0.212 | 0.149 |
| climb_on_top | L | 16 | 170 | 0.014 | -0.164 | 0.890 | 0.276 | 0.269 | 0.139 |
| climb_on_top | L | 15 | 227 | -0.018 | -0.201 | 0.877 | 0.275 | 0.269 | 0.141 |
| climb_on_top | L | 14 | 246 | -0.077 | -0.260 | 0.880 | 0.260 | 0.254 | 0.140 |
| climb_on_top | R | R | 31 | -0.048 | -0.219 | 0.651 | -0.138 | -0.137 | 0.119 |
| climb_on_top | R | 16 | 132 | -0.105 | -0.273 | 0.941 | 0.260 | 0.249 | 0.132 |
| climb_on_top | R | 15 | 208 | -0.104 | -0.261 | 0.940 | 0.250 | 0.248 | 0.133 |
| climb_down | L | 4 | 39 | -0.086 | -0.281 | 0.936 | 0.258 | 0.265 | 0.118 |
| climb_down | R | 5 | 17 | -0.130 | -0.312 | 0.940 | 0.265 | 0.245 | 0.130 |
| climb_off_bottom | R | 3 | 14 | -0.133 | -0.259 | 0.941 | 0.304 | 0.224 | 0.152 |

| Clip | Face and hair to a rung, closest mm (frame, rung) | to a rail (frame, rail) | to a hand, closest mm (frame, hand) | Frames under 40 mm (under 20 mm) | Head tilt back, most deg (frame; frames over 30) | Boots apart, closest mm (frame) |
|---|---|---|---|---|---|---|
| climb_on_bottom | 108.6 (f39, 5) | 200.0 (f0, None) | 41.8 (f35, R) | 0 (0) | 29.5 (f14; 0) | 59.6 (f40) |
| climb_up | 103.4 (f5, 6) | 190.2 (f6, L) | 40.7 (f15, L) | 0 (0) | 29.5 (f0; 0) | 5.4 (f28) |
| climb_off_top | 72.6 (f127, 17) | 98.2 (f227, R) | 40.0 (f74, R) | 0 (0) | 29.5 (f0; 0) | 0.0 (f127) |
| climb_on_top | 119.7 (f213, 16) | 99.8 (f43, R) | 40.9 (f217, L) | 0 (0) | 24.5 (f265; 0) | 20.6 (f86) |
| climb_down | 71.1 (f14, 7) | 161.7 (f12, R) | 36.4 (f4, R) | 4 (0) | 24.5 (f0; 0) | 31.6 (f33) |
| climb_off_bottom | -1.5 (f11, 5) | 83.0 (f18, L) | 5.4 (f22, L) | 27 (12) | 29.5 (f22; 0) | 1000.0 (f0) |

### The head against the capture's own and the shoulders (round 8)

Lines: the head at most 30 deg back past rest, and within 20 deg of the capture's own clamped to 30, either way (aim 10); the shoulders at most 45 deg of extension at any elbow height. The capture's own is read from the run's retargeted file: `local/out/rafi/work/retargeted-r8c.blend`, sha256 1922833e4d8d....

| Clip | Head back, most / min / mean | Against the capture's: most back (frame) / most forward (frame) / mean | Frames over the aim (over the line) | The capture's own past 30 | Measured from | Shoulder extension, most L / R |
|---|---|---|---|---|---|---|
| climb_on_bottom | 29.5 / 1.9 / 25.0 | 0.0 (f0) / -0.5 (f14) / -0.4 | 0 (0) | 38 | the retargeted capture's own LDR_O12_Std_Rlx_To_Ascd_LU (the run's file, at its 30.000 frames a second) | 0.9 (f0) / 2.3 (f6) |
| climb_up | 29.5 / 29.5 / 29.5 | -0.5 (f0) / -0.5 (f0) / -0.5 | 0 (0) | 43 | the retargeted capture's own LDR_O12_Ascd_LU_Loop (the run's file, at its 30.000 frames a second) | -90.0 (fNone) / -90.0 (fNone) |
| climb_off_top | 29.5 / -8.0 / 11.9 | 6.5 (f38) / -18.0 (f134) / -9.0 | 119 (0) | 126 | the retargeted capture's own LDR_O12_Ascd_LU_To_Std_Rlx (the run's file, at its 30.000 frames a second) | 10.7 (f245) / 10.2 (f224) |
| climb_on_top | 24.5 / -8.0 / 12.7 | -1.8 (f199) / -18.1 (f91) / -13.6 | 204 (0) | 212 | the retargeted capture's own LDR_O12_Std_Rlx_To_Dscd_LU (the run's file, at its 30.000 frames a second) | 10.7 (f27) / 8.3 (f34) |
| climb_down | 24.5 / 24.5 / 24.5 | -5.5 (f0) / -5.5 (f0) / -5.5 | 0 (0) | 43 | the retargeted capture's own LDR_O12_Dscd_LU_Loop (the run's file, at its 30.000 frames a second) | -90.0 (fNone) / -90.0 (fNone) |
| climb_off_bottom | 29.5 / 1.9 / 18.2 | 10.0 (f12) / -5.5 (f0) / 5.8 | 0 (0) | 4 | the retargeted capture's own LDR_O12_Dscd_LU_To_Std_Rlx (the run's file, at its 30.000 frames a second) | 6.6 (f42) / 5.6 (f47) |

Skin's closest distance to each rail (mm; negative: inside), per clip: climb_on_bottom rail.L 57.6 (f38, L foot), rail.R 70.0 (f25, R foot); climb_up rail.L 65.4 (f3, L leg), rail.R 65.0 (f26, R leg); climb_off_top rail.L -0.5 (f175, L fingers), rail.R -0.4 (f156, R fingers); climb_on_top rail.L -0.5 (f97, L fingers), rail.R -0.4 (f116, R fingers); climb_down rail.L 40.3 (f37, L leg), rail.R 56.1 (f16, R leg); climb_off_bottom rail.L 13.8 (f19, L fingers), rail.R 84.7 (f4, R fingers)

### climb_off_top: the hands' planned holds by the rails (bar, height over the roof's top, frames, held frames, reach at the held window's ends, the planner's forearm angle; reach limits [0.0, 0.95])

- L hand on rail: 0.186 m, f172-245, held f176-241, reach 0.928 .. 0.694
- R hand on rail: 0.246 m, f153-245, held f157-241, reach 0.931 .. 0.651
- the holds end: {}; the rung holds next to them: {}
- note: climb_off_top: the hands let go at f245, the clip ends at f274

### climb_on_top: the hands' planned holds by the rails (bar, height over the roof's top, frames, held frames, reach at the held window's ends, the planner's forearm angle; reach limits [0.0, 0.95])

- L hand on rail: 0.586 m, f27-100, held f31-96, reach 0.694 .. 0.924
- R hand on rail: 0.586 m, f27-119, held f31-115, reach 0.651 .. 0.930
- the holds end: {}; the rung holds next to them: {}
- note: climb_on_top f84: 11.18 mm of L leg into rung.17 (pushes {})
- note: climb_on_top f84: 9.44 mm of L leg into rung.17 (pushes {})
- note: climb_on_top f84: 9.74 mm of L leg into rung.17 (pushes {})
- note: climb_on_top f84: 5.83 mm of L leg into rung.17 (pushes {})
- note: climb_on_top f84: 6.56 mm of L leg into rung.17 (pushes {})

### Swings (round 7): each hand and foot between two contacts: frames, path / straight line (m), turn travelled / direct (deg), the detour (deg), fastest turn in one frame; the short way: a detour of at most 30; the long way round (a detour over 180) fails. The swings that are not the short way are listed

- climb_on_bottom: 2 swings, 0 not the short way; longest path over straight 1.38; largest detour 0 deg; fastest 3 deg/frame
- climb_up: 4 swings, 2 not the short way; longest path over straight 1.65; largest detour 104 deg; fastest 36 deg/frame
  - L_hand f4-19 L_hand rung 4 -> L_hand rung 6: 0.640 / 0.389 m, 196 / 29 deg, detour 104, 32 deg/frame
  - R_hand f26-38 R_hand rung 5 -> R_hand rung 7: 0.610 / 0.372 m, 177 / 43 deg, detour 87, 36 deg/frame
- climb_off_top: 12 swings, 2 not the short way; longest path over straight 3.02; largest detour 58 deg; fastest 34 deg/frame
  - L_hand f30-39 L_hand rung 14 -> L_hand rung 15: 0.350 / 0.198 m, 78 / 11 deg, detour 58, 18 deg/frame
  - L_hand f106-115 L_hand rung 16 -> L_hand rung 17: 0.358 / 0.169 m, 72 / 31 deg, detour 31, 18 deg/frame
- climb_on_top: 12 swings, 4 not the short way; longest path over straight 2.34; largest detour 53 deg; fastest 33 deg/frame
  - L_hand f157-166 L_hand rung 17 -> L_hand rung 16: 0.306 / 0.157 m, 89 / 42 deg, detour 36, 17 deg/frame
  - L_hand f214-223 L_hand rung 16 -> L_hand rung 15: 0.304 / 0.173 m, 73 / 29 deg, detour 37, 16 deg/frame
  - L_hand f233-242 L_hand rung 15 -> L_hand rung 14: 0.317 / 0.191 m, 79 / 16 deg, detour 53, 15 deg/frame
  - R_hand f195-204 R_hand rung 16 -> R_hand rung 15: 0.339 / 0.145 m, 109 / 62 deg, detour 33, 23 deg/frame
- climb_down: 2 swings, 1 not the short way; longest path over straight 1.40; largest detour 59 deg; fastest 29 deg/frame
  - L_hand f24-35 L_hand rung 6 -> L_hand rung 4: 0.495 / 0.353 m, 141 / 56 deg, detour 59, 29 deg/frame
- climb_off_bottom: 2 swings, 0 not the short way; longest path over straight 1.86; largest detour 0 deg; fastest 2 deg/frame

### Every stance on its surface from its first held frame

- climb_on_bottom: 4 stances, all on their surface on their first frame
- climb_up: 4 stances, all on their surface on their first frame
- climb_off_top: 8 stances, all on their surface on their first frame
- climb_on_top: 8 stances, all on their surface on their first frame
- climb_down: 3 stances, all on their surface on their first frame
- climb_off_bottom: 4 stances, all on their surface on their first frame
- climb_down, under 40 mm: f4 R hand 36.4, f5 R hand 36.5, f27 L hand 39.1, f28 L hand 37.3
- climb_off_bottom, under 40 mm: f2 R hand 36.2, f3 R hand 38.6, f5 R hand 35.9, f8 rung 5 27.6, f9 rung 5 16.5, f10 rung 5 5.1, f11 rung 5 -1.5, f12 rung 5 7.6, f13 rung 5 19.2, f13 L hand 33.5, f14 rung 5 32.8, f14 L hand 24.7, f15 rung 5 37.2, f15 L hand 16.9, f16 rung 4 38.3, f16 L hand 33.4, f17 rung 4 27.3, f17 L hand 34.5, f18 rung 4 21.3, f18 L hand 29.6, f19 rung 4 19.0, f19 L hand 20.9, f20 rung 4 17.7, f20 L hand 11.1, f21 rung 4 20.3, f21 L hand 6.8, f22 rung 4 19.3, f22 L hand 5.4, f23 rung 4 18.8, f23 L hand 16.5, f24 rung 4 18.6, f24 L hand 30.7, f25 rung 4 20.8, f26 rung 4 24.9, f27 rung 4 26.7, f28 rung 4 27.3, f29 rung 4 29.1, f30 rung 4 33.3, f31 rung 4 39.6

## (e) Wrists (turn from the neutral, + pronation; extension, flexion, side bend from rest)

Aims: turn 75, extension 45, flexion 45, ulnar 30, radial 15. Limits (fail): turn 85, extension 60, flexion 60, ulnar 35, radial 20. A palm on the roof: extension aim 75, limit 85.

| Clip | Hand | Turn | Extension | Flexion | Ulnar | Radial | Off the hinge's plane | Frames over an aim | Frames past a limit |
|---|---|---|---|---|---|---|---|---|---|
| climb_on_bottom | L | 63.7 (f18) | 20.0 (f4) | 6.3 (f36) | 21.7 (f35) | 18.7 (f46) | 5.8 (f4) | 6 | 0 |
| climb_on_bottom | R | 64.2 (f40) | 11.2 (f1) | 14.0 (f51) | 20.5 (f44) | 11.3 (f26) | 41.0 (f23) | 0 | 0 |
| climb_up | L | 66.7 (f18) | 15.8 (f7) | 17.0 (f15) | 16.9 (f21) | 18.3 (f36) | 3.8 (f0) | 8 | 0 |
| climb_up | R | 65.5 (f37) | 17.0 (f29) | 23.6 (f35) | 15.9 (f38) | 19.7 (f26) | 4.0 (f0) | 9 | 0 |
| climb_off_top | L | 57.2 (f31) | 12.1 (f0) | 38.3 (f36) | 23.9 (f170) | 17.9 (f55) | 3.8 (f0) | 1 | 0 |
| climb_off_top | R | 72.7 (f175) | 15.0 (f147) | 31.6 (f74) | 31.6 (f151) | 18.4 (f148) | 4.0 (f0) | 2 | 0 |
| climb_on_top | L | 56.6 (f241) | 13.6 (f272) | 35.4 (f235) | 28.1 (f102) | 10.7 (f105) | 3.8 (f13) | 0 | 0 |
| climb_on_top | R | 58.0 (f127) | 14.9 (f125) | 32.3 (f197) | 26.2 (f121) | 19.7 (f124) | 4.0 (f13) | 1 | 0 |
| climb_down | L | 63.9 (f25) | 15.0 (f35) | 21.1 (f27) | 12.6 (f27) | 17.0 (f4) | 3.8 (f0) | 4 | 0 |
| climb_down | R | 61.0 (f1) | 16.2 (f9) | 19.0 (f3) | 10.1 (f4) | 18.7 (f26) | 4.0 (f0) | 7 | 0 |
| climb_off_bottom | L | 84.6 (f15) | 42.4 (f32) | 23.1 (f13) | 25.0 (f8) | 19.4 (f33) | 9.6 (f37) | 8 | 0 |
| climb_off_bottom | R | 58.1 (f1) | 13.3 (f39) | 29.2 (f3) | 9.5 (f2) | 18.3 (f17) | 4.0 (f0) | 9 | 0 |
- climb_on_bottom L over an aim: f44 radial 15.6, f45 radial 18.4, f46 radial 18.7, f47 radial 18.5, f48 radial 17.8, f49 radial 16.4
- climb_up L over an aim: f34 radial 16.9, f35 radial 18.1, f36 radial 18.3, f37 radial 18.2, f38 radial 17.8, f39 radial 17.2, f40 radial 16.2, f41 radial 15.0
- climb_up R over an aim: f13 radial 17.1, f14 radial 18.9, f15 radial 19.6, f16 radial 19.4, f17 radial 18.4, f18 radial 17.5, f19 radial 16.2, f25 radial 19.3, f26 radial 19.7
- climb_off_top L over an aim: f55 radial 17.9
- climb_off_top R over an aim: f148 radial 18.4, f151 ulnar 31.6
- climb_on_top R over an aim: f124 radial 19.7
- climb_down L over an aim: f2 radial 15.4, f3 radial 16.8, f4 radial 17.0, f5 radial 16.3
- climb_down R over an aim: f23 radial 15.3, f24 radial 16.9, f25 radial 18.1, f26 radial 18.7, f27 radial 18.1, f28 radial 17.1, f29 radial 15.5
- climb_off_bottom L over an aim: f12 turn 78.6, f13 turn 81.8, f14 turn 84.0, f15 turn 84.6, f17 radial 17.2, f32 radial 19.4, f33 radial 19.4, f34 radial 17.4
- climb_off_bottom R over an aim: f15 radial 15.2, f16 radial 17.1, f17 radial 18.3, f18 radial 17.9, f19 radial 17.6, f20 radial 16.9, f21 radial 15.8, f22 radial 15.1, f40 radial 15.1

## (g) Feet on rungs (where the rung sits along the boot, heel 0 to toe 1; sole pitch, toes up +)

Round 8's boot test on the sole: touching (closest skin 2 mm in to 3 mm out), on the ball (0.35-0.95), square (turned at most 25 deg), level across (roll at most 10 deg, read from the sole's lowest skin in slices across the boot). Frames failing each test are listed when any do.

| Clip | Foot | Rung | Frames | Landing: place, pitch | Stance: place, pitch | Gap mm | Turned deg | Roll deg | Moved mm | First frame holds | Failing |
|---|---|---|---|---|---|---|---|---|---|---|---|
| climb_on_bottom | R | 1 | 31-51 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_on_bottom | L | 2 | 50-51 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | 14.1..14.1 | 0.0..0.0 | 0.00 | yes | - |
| climb_up | L | 2 | 0-21 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | 14.1..14.1 | 0.0..0.0 | 0.00 | yes | - |
| climb_up | R | 1 | 0-1 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_up | R | 3 | 21-42 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_up | L | 4 | 41-42 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | 14.1..14.1 | 0.0..0.0 | 0.00 | yes | - |
| climb_off_top | L | 12 | 0-83 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | 14.1..14.1 | 0.0..0.0 | 0.00 | yes | - |
| climb_off_top | R | 11 | 0-7 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_off_top | R | 13 | 24-121 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_off_top | L | 14 | 100-178 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | 14.1..14.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_off_top | R | 15 | 138-197 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -11.1..-11.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_off_top | L | 16 | 195-216 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | 14.1..14.1 | -0.0..-0.0 | 0.00 | yes | - |
| climb_on_top | L | 16 | 56-77 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | 2.4..2.4 | 0.0..0.0 | 0.00 | yes | - |
| climb_on_top | R | 15 | 75-134 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -8.8..-8.8 | -0.0..-0.0 | 0.00 | yes | - |
| climb_on_top | L | 14 | 94-172 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | 2.4..2.4 | 0.0..0.0 | 0.00 | yes | - |
| climb_on_top | R | 13 | 151-248 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -8.8..-8.8 | 0.0..0.0 | 0.00 | yes | - |
| climb_on_top | L | 12 | 189-271 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | 2.4..2.4 | 0.0..0.0 | 0.00 | yes | - |
| climb_on_top | R | 11 | 265-272 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -8.8..-8.8 | -0.0..-0.0 | 0.00 | yes | - |
| climb_down | R | 3 | 0-22 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -8.8..-8.8 | -0.0..-0.0 | 0.00 | yes | - |
| climb_down | L | 2 | 19-42 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | 2.4..2.4 | 0.0..0.0 | 0.00 | yes | - |
| climb_down | R | 1 | 38-42 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -8.8..-8.8 | -0.0..-0.0 | 0.00 | yes | - |
| climb_off_bottom | L | 2 | 0-0 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | 2.4..2.4 | 0.0..0.0 | 0.00 | yes | - |
| climb_off_bottom | R | 1 | 0-21 | 0.77, 3.0 | 0.77-0.77, 3.0..3.0 | 0.50..0.50 | -8.8..-8.8 | -0.0..-0.0 | 0.00 | yes | - |

Roof stances (round 8: at least 0.67 of the in-band sole on the roof's top): climb_off_top R_foot roof f214 0.96 (f263); climb_off_top L_foot roof f233 0.96 (f260); climb_on_top L_foot roof f0 0.96 (f1); climb_on_top R_foot roof f0 0.96 (f2)

## (f) Joins: each transition's correction into its loop, measured on the mesh (round 8: the largest vertex distance between the fit's frames as solved before the join's ramp and the exported ones, over the whole ramp; fails over 20 mm or under 10 frames; the saved frames checked against the export just outside the ramp)

From `local/out/rafi/rafi-climb-prejoin-r8c.json`.

- climb_on_bottom (with climb_up, at its end): 7.82 mm at f51 (R arm), ramp 13 frames (9 over a tenth of the most), the saved frames 0.001 mm off the export at f38; the fit's own record {'loop': 'climb_up', 'at': 'end', 'raw_move_mm': 22.58, 'raw_bone': 'L_Thumb3', 'body': {'dx': 0.0, 'dz': 0.0, 'lean': 0.0, 'head': 0.0}, 'final_move_mm': 4.57, 'final_bone': 'R_Forearm', 'frames': 12, 'loop_place_rungs': 0}
- climb_off_top (with climb_up, at its start): 11.11 mm at f0 (R arm), ramp 13 frames (9 over a tenth of the most), the saved frames 0.003 mm off the export at f13; the fit's own record {'loop': 'climb_up', 'at': 'start', 'final_move_mm': 6.61, 'final_bone': 'R_Forearm', 'frames': 12, 'loop_place_rungs': 8, 'designed': True}
- climb_on_top (with climb_down, at its end): 2.63 mm at f272 (L arm), ramp 13 frames (9 over a tenth of the most), the saved frames 0.002 mm off the export at f259; the fit's own record {'loop': 'climb_down', 'at': 'end', 'final_move_mm': 2.19, 'final_bone': 'L_Upperarm', 'frames': 12, 'loop_place_rungs': 8, 'designed': True}
- climb_off_bottom (with climb_down, at its start): 12.61 mm at f0 (head), ramp 13 frames (10 over a tenth of the most), the saved frames 0.001 mm off the export at f13; the fit's own record {'loop': 'climb_down', 'at': 'start', 'raw_move_mm': 0.22, 'raw_bone': 'R_Mid3', 'body': {'dx': 0.0, 'dz': 0.0, 'lean': 0.0, 'head': 0.0}, 'final_move_mm': 8.63, 'final_bone': 'R_KneeShareBone', 'frames': 12, 'loop_place_rungs': 0}

## (c) The top clips: three points of contact and the trunk's lean (round 8)

- **climb_off_top**: window [141, 232] (from the first hand leaving its rung for a rail (f141) to both feet on the roof (f233)); frames breaking it: none. Trunk lean most 6.9 deg (f203), frames over 30: none, over 35: 0
  - R_hand free f141-156, held throughout by L_foot, L_hand, R_foot
  - L_hand free f160-175, held throughout by L_foot, R_foot, R_hand
  - L_foot free f179-194, held throughout by L_hand, R_foot, R_hand
  - R_foot free f198-213, held throughout by L_foot, L_hand, R_hand
  - L_foot free f217-232, held throughout by L_hand, R_foot, R_hand
  - trunk lean per frame (deg): 3 3 3 3 3 3 3 3 3 2 1 2 4 4 1 3 3 3 3 3 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 0 2 4 5 6 2 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 3 6 6 6 6 6 6 4 3 2 1 0 0 1 2 3 5 6 7 3 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0
- **climb_on_top**: window [40, 269] (from the first foot leaving the roof (f40) to R_hand leaving for its swing into the loop (f269)); frames breaking it: none. Trunk lean most 6.2 deg (f83), frames over 30: none, over 35: 0
  - L_foot free f40-55, held throughout by L_hand, R_foot, R_hand
  - R_foot free f59-74, held throughout by L_foot, L_hand, R_hand
  - L_foot free f78-93, held throughout by L_hand, R_foot, R_hand
  - L_hand free f97-112, held throughout by L_foot, R_foot, R_hand
  - R_hand free f116-131, held throughout by L_foot, L_hand, R_foot
  - R_foot free f135-150, held throughout by L_foot, L_hand, R_hand
  - L_hand free f154-169, held throughout by L_foot, R_foot, R_hand
  - L_foot free f173-188, held throughout by L_hand, R_foot, R_hand
  - R_hand free f192-207, held throughout by L_foot, L_hand, R_foot
  - L_hand free f211-226, held throughout by L_foot, R_foot, R_hand
  - L_hand free f230-245, held throughout by L_foot, R_foot, R_hand
  - R_foot free f249-264, held throughout by L_foot, L_hand, R_hand
  - R_hand free f269-269, held throughout by L_foot, L_hand, R_foot
  - trunk lean per frame (deg): 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 2 3 4 5 6 6 6 6 6 6 6 6 4 3 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3

## Inside the trellis (deepest per body part and kind of solid, mm; loops at every place)

| Clip | Part and solid | Deepest | Frame | Solid | Place |
|---|---|---|---|---|---|
| climb_on_bottom | R fingers|rung | 0.90 | 44 | rung.05 | 0 |
| climb_on_bottom | L fingers|rung | 0.48 | 22 | rung.04 | 0 |
| climb_on_bottom | R hand|rung | -0.21 | 44 | rung.05 | 0 |
| climb_on_bottom | L foot|ground | -0.45 | 0 | ground | 0 |
| climb_on_bottom | R foot|ground | -0.49 | 18 | ground | 0 |
| climb_on_bottom | R foot|rung | -0.50 | 51 | rung.01 | 0 |
| climb_on_bottom | L foot|rung | -0.50 | 51 | rung.02 | 0 |
| climb_on_bottom | L hand|rung | -0.66 | 23 | rung.04 | 0 |
| climb_up | R fingers|rung | 0.52 | 41 | rung.15 | 4 |
| climb_up | L fingers|rung | 0.48 | 22 | rung.14 | 4 |
| climb_up | R foot|rung | -0.50 | 42 | rung.11 | 4 |
| climb_up | L foot|rung | -0.50 | 42 | rung.12 | 4 |
| climb_up | R hand|rung | -0.56 | 16 | rung.13 | 4 |
| climb_up | L hand|rung | -0.66 | 0 | rung.04 | 0 |
| climb_off_top | L fingers|rung | 0.49 | 160 | rung.17 | 0 |
| climb_off_top | L fingers|rail | 0.49 | 175 | rail.L | 0 |
| climb_off_top | R fingers|rung | 0.38 | 65 | rung.15 | 0 |
| climb_off_top | R fingers|rail | 0.37 | 156 | rail.R | 0 |
| climb_off_top | L foot|roof | -0.07 | 235 | roof | 0 |
| climb_off_top | R foot|roof | -0.15 | 238 | roof | 0 |
| climb_off_top | R foot|rung | -0.50 | 197 | rung.15 | 0 |
| climb_off_top | L foot|rung | -0.50 | 216 | rung.16 | 0 |
| climb_off_top | R hand|rung | -0.56 | 140 | rung.16 | 0 |
| climb_off_top | R hand|rail | -0.56 | 241 | rail.R | 0 |
| climb_off_top | L hand|rail | -0.65 | 221 | rail.L | 0 |
| climb_off_top | L hand|rung | -0.66 | 159 | rung.17 | 0 |
| climb_on_top | L leg|rung | 1.63 | 84 | rung.17 | 0 |
| climb_on_top | L fingers|rail | 0.49 | 97 | rail.L | 0 |
| climb_on_top | L fingers|rung | 0.48 | 245 | rung.14 | 0 |
| climb_on_top | R fingers|rung | 0.38 | 131 | rung.16 | 0 |
| climb_on_top | R fingers|rail | 0.37 | 116 | rail.R | 0 |
| climb_on_top | L foot|roof | -0.06 | 36 | roof | 0 |
| climb_on_top | R foot|roof | -0.14 | 35 | roof | 0 |
| climb_on_top | L foot|rung | -0.50 | 271 | rung.12 | 0 |
| climb_on_top | R foot|rung | -0.50 | 271 | rung.11 | 0 |
| climb_on_top | R hand|rail | -0.56 | 32 | rail.R | 0 |
| climb_on_top | R hand|rung | -0.56 | 236 | rung.15 | 0 |
| climb_on_top | L hand|rail | -0.66 | 96 | rail.L | 0 |
| climb_on_top | L hand|rung | -0.66 | 271 | rung.14 | 0 |
| climb_down | L fingers|rung | 0.48 | 38 | rung.12 | 4 |
| climb_down | R fingers|rung | 0.38 | 16 | rung.05 | 0 |
| climb_down | R foot|rung | -0.50 | 42 | rung.09 | 4 |
| climb_down | L foot|rung | -0.50 | 42 | rung.10 | 4 |
| climb_down | R hand|rung | -0.56 | 37 | rung.13 | 4 |
| climb_down | L hand|rung | -0.66 | 40 | rung.12 | 4 |
| climb_down | L leg|rung | -1.71 | 8 | rung.13 | 4 |
| climb_off_bottom | head|rung | 1.34 | 11 | rung.05 | 0 |
| climb_off_bottom | L fingers|rung | 0.48 | 14 | rung.04 | 0 |
| climb_off_bottom | R fingers|rung | 0.38 | 13 | rung.03 | 0 |
| climb_off_bottom | L foot|ground | -0.01 | 29 | ground | 0 |
| climb_off_bottom | R foot|ground | -0.18 | 35 | ground | 0 |
| climb_off_bottom | R foot|rung | -0.50 | 21 | rung.01 | 0 |
| climb_off_bottom | L foot|rung | -0.50 | 0 | rung.02 | 0 |
| climb_off_bottom | R hand|rung | -0.56 | 14 | rung.03 | 0 |
| climb_off_bottom | L hand|rung | -0.66 | 0 | rung.04 | 0 |

## IK (the fit's own misses from the clip's extras; on held frames they fail over 2 mm)

- climb_on_bottom: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 0.0 mm (fNone, 0 frames over 1 mm); L_foot 0.0 mm (fNone, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)
- climb_up: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 50.7 mm (f26, 1 frames over 1 mm); L_foot 0.0 mm (fNone, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)
- climb_off_top: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 0.0 mm (fNone, 0 frames over 1 mm); L_foot 0.0 mm (fNone, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)
- climb_on_top: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 0.0 mm (fNone, 0 frames over 1 mm); L_foot 0.0 mm (fNone, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)
- climb_down: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 0.0 mm (fNone, 0 frames over 1 mm); L_foot 0.0 mm (fNone, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)
- climb_off_bottom: L_hand 0.0 mm (fNone, 0 frames over 1 mm); R_hand 0.0 mm (fNone, 0 frames over 1 mm); L_foot 0.0 mm (fNone, 0 frames over 1 mm); R_foot 0.0 mm (fNone, 0 frames over 1 mm)

## Empty held windows

- none

## Seams and joins (largest vertex jump, mm)

- climb_up seam: 0.002
- climb_down seam: 0.002
- climb_on_bottom -> climb_up: 0.0
- climb_up -> climb_off_top: 0.007
- climb_on_top -> climb_down: 0.006
- climb_down -> climb_off_bottom: 0.0
