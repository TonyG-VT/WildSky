# Spec failures

464 failures: 208 S1, 46 S2, 210 S3 (severity is the tool's suggestion; source 'tool' = a limit the tool picked where the spec gives no number).

| sev | action | foot | rule | frames | value | limit | unit | source | note |
|---|---|---|---|---|---|---|---|---|---|
| S1 | fall | L | ball_touch | 0-10, 22-24 | 28.5 | -3 to +5 | mm | spec | 14 of 14 must-be-flat frames; median +28.1 |
| S1 | fall | L | boot_rigidity | 0-90 | 24.9 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 65 |
| S1 | fall | L | floor_scrape | 13-19 | 100.4 | <= 5 | mm | spec | heel touching the floor (deepest -24.8 mm) while moving at up to 0.47 m/s against the still motion, just before the plant at frame 20 |
| S1 | fall | L | floor_scrape | 27-41 | 377.7 | <= 5 | mm | spec | heel touching the floor (deepest -26.7 mm) while moving at up to 1.31 m/s against the still motion, just after the lift at frame 26 |
| S1 | fall | L | heel_touch | 0-10, 22-24 | -25.4 | -3 to +5 | mm | spec | 14 of 14 must-be-flat frames; median -24.9 |
| S1 | fall | L | penetration | 0-41 | -26.7 | >= -3 | mm | spec | deepest at frame 34 (heel) |
| S1 | fall | L | skating | 0-12 | 57.7 | <= 5 | mm | spec | worst at frame 8, sideways 57.5 mm; most in frames 0-12 (87.5 mm of travel, lowest point -25.4 to -24.4 mm) |
| S1 | fall | L | skating | 20-26 | 62.5 | <= 5 | mm | spec | worst at frame 26, sideways 61.0 mm; most in frames 20-26 (63.0 mm of travel, lowest point -25.3 to -24.5 mm) |
| S1 | fall | L | sole_pitch | 0-10, 22-24 | 29.4 | -3 to +3 | deg | spec | 14 of 14 must-be-flat frames; median +29.4 |
| S1 | fall | L | sole_roll | 0-10, 22-24 | -12.3 | -3 to +3 | deg | spec | 14 of 14 must-be-flat frames; median -12.3 |
| S1 | fall | L | toe_flat | 0-10, 22-24 | -26.2 | -3 to +3 | deg | spec | 14 of 14 must-be-flat frames; median -26.2 |
| S1 | fall | R | ball_touch | 0-10, 21-24 | 28.3 | -3 to +5 | mm | spec | 15 of 15 must-be-flat frames; median +28.0 |
| S1 | fall | R | boot_rigidity | 0-90 | 19.5 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 30 |
| S1 | fall | R | floor_scrape | 13-19 | 102.5 | <= 5 | mm | spec | heel touching the floor (deepest -23.7 mm) while moving at up to 0.48 m/s against the still motion, just before the plant at frame 20 |
| S1 | fall | R | floor_scrape | 26-39 | 335.7 | <= 5 | mm | spec | heel touching the floor (deepest -23.6 mm) while moving at up to 1.07 m/s against the still motion, just after the lift at frame 25 |
| S1 | fall | R | heel_touch | 0-10, 21-24 | -24.4 | -3 to +5 | mm | spec | 15 of 15 must-be-flat frames; median -23.8 |
| S1 | fall | R | penetration | 0-38 | -24.4 | >= -3 | mm | spec | deepest at frame 1 (heel) |
| S1 | fall | R | skating | 0-12 | 64.8 | <= 5 | mm | spec | worst at frame 8, sideways 64.4 mm; most in frames 0-12 (94.7 mm of travel, lowest point -24.4 to -23.6 mm) |
| S1 | fall | R | skating | 20-25 | 53.5 | <= 5 | mm | spec | worst at frame 25, sideways 51.9 mm; most in frames 20-25 (53.8 mm of travel, lowest point -23.9 to -23.5 mm) |
| S1 | fall | R | sole_pitch | 0-10, 21-24 | 28.9 | -3 to +3 | deg | spec | 15 of 15 must-be-flat frames; median +28.9 |
| S1 | fall | R | sole_roll | 0-10, 21-24 | -12.2 | -3 to +3 | deg | spec | 15 of 15 must-be-flat frames; median -12.1 |
| S1 | fall | R | toe_flat | 0-10, 21-24 | -28.8 | -3 to +3 | deg | spec | 15 of 15 must-be-flat frames; median -27.4 |
| S1 | idle | L | ball_touch | 1-352, 359-460 | 40.4 | -3 to +5 | mm | spec | 454 of 454 must-be-flat frames; median +32.8 |
| S1 | idle | L | boot_rigidity | 0-460 | 14.6 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 142 |
| S1 | idle | L | heel_touch | 1-247, 364-460 | -23.0 | -3 to +5 | mm | spec | 344 of 454 must-be-flat frames; median -22.2 |
| S1 | idle | L | knee_foot | 157-210, 234-374, 405-453 | -42.1 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -17 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -37 deg |
| S1 | idle | L | penetration | 0-247, 364-460 | -23.0 | >= -3 | mm | spec | deepest at frame 419 (heel) |
| S1 | idle | L | skating | 357-460, 1-354 | 144.8 | <= 5 | mm | spec | worst at frame 167, sideways 143.5 mm; most in frames 179-235 (192.0 mm of travel, lowest point -22.9 to -15.4 mm) |
| S1 | idle | L | sole_pitch | 1-352, 359-460 | 32.0 | -3 to +3 | deg | spec | 454 of 454 must-be-flat frames; median +30.2 |
| S1 | idle | L | sole_roll | 1-229, 252-344, 374-460 | -11.3 | -3 to +3 | deg | spec | 409 of 454 must-be-flat frames; median -10.5 |
| S1 | idle | L | toe_flat | 1-352, 359-460 | -30.3 | -3 to +3 | deg | spec | 454 of 454 must-be-flat frames; median -29.1 |
| S1 | idle | R | ball_touch | 46-125, 133-455 | 48.6 | -3 to +5 | mm | spec | 403 of 403 must-be-flat frames; median +30.1 |
| S1 | idle | R | boot_rigidity | 0-460 | 13.1 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 404 |
| S1 | idle | R | heel_touch | 46-125, 139-180, 187-431, 436-455 | -21.7 | -3 to +5 | mm | spec | 387 of 403 must-be-flat frames; median -19.1 |
| S1 | idle | R | penetration | 139-180, 187-431 | -21.7 | >= -3 | mm | spec | deepest at frame 348 (heel) |
| S1 | idle | R | skating | 44-127 | 24.2 | <= 5 | mm | spec | worst at frame 127, sideways 7.1 mm |
| S1 | idle | R | skating | 131-457 | 155.7 | <= 5 | mm | spec | worst at frame 182, sideways 154.7 mm; most in frames 144-244 (403.4 mm of travel, lowest point -21.4 to -0.7 mm) |
| S1 | idle | R | sole_pitch | 46-125, 133-455 | 31.3 | -3 to +3 | deg | spec | 403 of 403 must-be-flat frames; median +28.8 |
| S1 | idle | R | sole_roll | 46-125, 133-176, 185-428, 437-455 | -12.3 | -3 to +3 | deg | spec | 387 of 403 must-be-flat frames; median -9.0 |
| S1 | idle | R | toe_flat | 46-125, 133-455 | -30.9 | -3 to +3 | deg | spec | 403 of 403 must-be-flat frames; median -27.7 |
| S1 | jump | L | ball_touch | 42 | 28.1 | -3 to +5 | mm | spec | 1 of 1 must-be-flat frames; median +28.1 |
| S1 | jump | L | boot_rigidity | 0-66 | 20.6 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 4 |
| S1 | jump | L | floor_scrape | 0-2 | 64.8 | <= 5 | mm | spec | heel touching the floor (deepest -24.2 mm) while moving at up to 1.02 m/s against the still motion, at the clip's edge |
| S1 | jump | L | floor_scrape | 11-16 | 96.7 | <= 5 | mm | spec | heel touching the floor (deepest -26.3 mm) while moving at up to 0.67 m/s against the still motion, in mid-swing |
| S1 | jump | L | floor_scrape | 53-55 | 48.9 | <= 5 | mm | spec | heel touching the floor (deepest -26.3 mm) while moving at up to 0.54 m/s against the still motion, just before the plant at frame 56 |
| S1 | jump | L | heel_touch | 42 | -24.8 | -3 to +5 | mm | spec | 1 of 1 must-be-flat frames; median -24.8 |
| S1 | jump | L | penetration | 0-1, 11-16, 28-31, 40-44, 53-57 | -26.5 | >= -3 | mm | spec | deepest at frame 41 (heel) |
| S1 | jump | L | skating | 27-30 | 28.8 | <= 5 | mm | spec | worst at frame 30, sideways 15.3 mm; most in frames 27-30 (30.6 mm of travel, lowest point -24.7 to 1.3 mm) |
| S1 | jump | L | skating | 40-44 | 22.5 | <= 5 | mm | spec | worst at frame 43, sideways 6.8 mm; most in frames 40-44 (29.1 mm of travel, lowest point -26.5 to -16.9 mm) |
| S1 | jump | L | sole_pitch | 42 | 29.4 | -3 to +3 | deg | spec | 1 of 1 must-be-flat frames; median +29.4 |
| S1 | jump | L | sole_roll | 42 | -12.5 | -3 to +3 | deg | spec | 1 of 1 must-be-flat frames; median -12.5 |
| S1 | jump | L | toe_flat | 42 | -27.6 | -3 to +3 | deg | spec | 1 of 1 must-be-flat frames; median -27.6 |
| S1 | jump | R | boot_rigidity | 0-66 | 20.6 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 47 |
| S1 | jump | R | floor_scrape | 0-2 | 67.4 | <= 5 | mm | spec | heel touching the floor (deepest -23.5 mm) while moving at up to 0.98 m/s against the still motion, at the clip's edge |
| S1 | jump | R | floor_scrape | 13-14 | 26.4 | <= 5 | mm | spec | heel touching the floor (deepest -24.8 mm) while moving at up to 0.44 m/s against the still motion, just before the plant at frame 15 |
| S1 | jump | R | floor_scrape | 53-55 | 49.6 | <= 5 | mm | spec | heel touching the floor (deepest -25.7 mm) while moving at up to 0.53 m/s against the still motion, just before the plant at frame 56 |
| S1 | jump | R | penetration | 0-1, 11-16, 28-31, 40-44, 53-57, 66 | -26.2 | >= -3 | mm | spec | deepest at frame 41 (heel) |
| S1 | mantle | L | boot_rigidity | 0-64, 88-103 | 16.2 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 35 |
| S1 | mantle | L | floor_scrape | 8-17 | 339.7 | <= 5 | mm | spec | heel touching the floor (deepest -27.4 mm) while moving at up to 1.76 m/s against the still motion, just after the lift at frame 7 |
| S1 | mantle | L | floor_scrape | 27-32 | 332.2 | <= 5 | mm | spec | heel touching the floor (deepest -26.4 mm) while moving at up to 2.18 m/s against the still motion, in mid-swing |
| S1 | mantle | L | knee_foot | 0-18, 24, 28, 35-40, 42-52, 56-66 (+1 more) | 39.7 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -17 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -35 deg |
| S1 | mantle | L | knee_side | 61-66, 79-82 | -20.4 | within +-10 | deg | tool | bending sideways (relative to the rest pose) |
| S1 | mantle | L | penetration | 0-17, 27-32 | -27.4 | >= -3 | mm | spec | deepest at frame 16 (heel) |
| S1 | mantle | L | skating | 0-7 | 45.3 | <= 5 | mm | spec | worst at frame 7, sideways 7.4 mm; most in frames 0-7 (46.1 mm of travel, lowest point -26.1 to -19.1 mm) |
| S1 | mantle | R | boot_rigidity | 0-87, 98-103 | 17.2 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 40 |
| S1 | mantle | R | knee_foot | 0-10, 14, 24-29, 54-63, 83-86, 100-103 | 36.8 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +11 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +42 deg |
| S1 | push | L | ball_touch | 39-45, 86-93 | 43.3 | -3 to +5 | mm | spec | 15 of 15 must-be-flat frames; median +28.9 |
| S1 | push | L | boot_fold | 0-11, 24-57, 74-94 | 34 | <= 5 | faces | tool | shaft, sole and boot body faces turned over against their own bone, worst at frame 32 (all parts at the clip's worst frame 33: shaft 34) |
| S1 | push | L | boot_rigidity | 0-94 | 13.1 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 89 |
| S1 | push | L | floor_scrape | 28-32 | 178.4 | <= 5 | mm | spec | heel touching the floor (deepest -8.5 mm) while moving at up to 1.49 m/s against the steady motion, just before the plant at frame 33 |
| S1 | push | L | floor_scrape | 75-79 | 159.3 | <= 5 | mm | spec | heel touching the floor (deepest -9.2 mm) while moving at up to 1.39 m/s against the steady motion, just before the plant at frame 80 |
| S1 | push | L | heel_touch | 39-45, 86-93 | -23.9 | -3 to +5 | mm | spec | 15 of 15 must-be-flat frames; median -23.8 |
| S1 | push | L | knee_foot | 0-9, 15-23, 27-30, 37-56, 60-79, 81-94 | -32.2 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -17 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -32 deg |
| S1 | push | L | never_flat | 33-58 | 29.6 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | push | L | never_flat | 80-94, 1-12 | 29.3 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | push | L | penetration | 0-11, 28-31, 34-57, 75-94 | -24.1 | >= -3 | mm | spec | deepest at frame 6 (heel) |
| S1 | push | L | pushoff_toe | 50-58 | -15.9 | 25 to 45 | deg | tool | largest ToeBase bend from heel-off to toe-off |
| S1 | push | L | pushoff_toe | 12 | -15.9 | 25 to 45 | deg | tool | largest ToeBase bend from heel-off to toe-off |
| S1 | push | L | skating | 33-58 | 48.8 | <= 5 | mm | spec | worst at frame 58, sideways 27.3 mm, against steady motion at 0.356 m/s (fitted); 20.0 mm against its own steady motion at 0.405 m/s; most in frames 33-43 (61.6 mm of travel, lowest point -23.9 to -1.4 mm) |
| S1 | push | L | skating | 80-94, 1-12 | 29.2 | <= 5 | mm | spec | worst at frame 6, sideways 26.8 mm, against steady motion at 0.356 m/s (fitted); 25.6 mm against its own steady motion at 0.373 m/s; most in frames 80-3 (64.2 mm of travel, lowest point -24.0 to -7.9 mm) |
| S1 | push | L | sole_pitch | 39-45, 86-93 | 36.5 | -3 to +3 | deg | spec | 15 of 15 must-be-flat frames; median +29.3 |
| S1 | push | L | sole_roll | 39-45, 86-93 | -13.8 | -3 to +3 | deg | spec | 15 of 15 must-be-flat frames; median -12.5 |
| S1 | push | L | strike_pitch | 33 | 53.1 | -3 to +20 | deg | tool | first planted frame; lowest point at the heel |
| S1 | push | L | strike_pitch | 80 | 45.4 | -3 to +20 | deg | tool | first planted frame; lowest point at the heel |
| S1 | push | L | swing_ankle | 16-24 | 58.4 | within +-15 | deg | tool | pulled up |
| S1 | push | L | swing_ankle | 62-71 | 49.7 | within +-15 | deg | tool | pulled up |
| S1 | push | L | toe_flat | 39-45, 86-93 | -25.7 | -3 to +3 | deg | spec | 15 of 15 must-be-flat frames; median -25.0 |
| S1 | push | L | toes_on_floor | 50-58 | 37.1 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S1 | push | L | toes_on_floor | 12 | 35.1 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S1 | push | R | ball_touch | 17-23, 64-70 | 29.7 | -3 to +5 | mm | spec | 14 of 14 must-be-flat frames; median +29.0 |
| S1 | push | R | boot_fold | 2-35, 47-82 | 43 | <= 5 | faces | tool | shaft, sole and boot body faces turned over against their own bone, worst at frame 9 (all parts at the clip's worst frame 56: shaft 43) |
| S1 | push | R | boot_rigidity | 0-94 | 13.2 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 20 |
| S1 | push | R | floor_scrape | 5-7 | 128.6 | <= 5 | mm | spec | heel touching the floor (deepest -3.0 mm) while moving at up to 1.44 m/s against the steady motion, in mid-swing |
| S1 | push | R | floor_scrape | 53 | 44.2 | <= 5 | mm | spec | heel touching the floor (deepest -0.2 mm) while moving at up to 1.33 m/s against the steady motion, in mid-swing |
| S1 | push | R | heel_touch | 17-23, 64-70 | -23.2 | -3 to +5 | mm | spec | 14 of 14 must-be-flat frames; median -22.8 |
| S1 | push | R | never_flat | 11-36 | 28.9 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | push | R | never_flat | 58-83 | 28.8 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | push | R | penetration | 5-6, 12-35, 59-82 | -23.4 | >= -3 | mm | spec | deepest at frame 31 (heel) |
| S1 | push | R | pushoff_toe | 28-36 | -18.2 | 25 to 45 | deg | tool | largest ToeBase bend from heel-off to toe-off |
| S1 | push | R | pushoff_toe | 75-83 | -18.2 | 25 to 45 | deg | tool | largest ToeBase bend from heel-off to toe-off |
| S1 | push | R | skating | 11-36 | 59.3 | <= 5 | mm | spec | worst at frame 36, sideways 17.9 mm, against steady motion at 0.356 m/s (fitted); 28.7 mm against its own steady motion at 0.425 m/s; most in frames 11-19 (47.7 mm of travel, lowest point -23.0 to 0.5 mm) |
| S1 | push | R | skating | 58-83 | 46.3 | <= 5 | mm | spec | worst at frame 83, sideways 16.2 mm, against steady motion at 0.356 m/s (fitted); 36.5 mm against its own steady motion at 0.411 m/s; most in frames 58-74 (68.5 mm of travel, lowest point -23.2 to 0.1 mm) |
| S1 | push | R | sole_pitch | 17-23, 64-70 | 29.2 | -3 to +3 | deg | spec | 14 of 14 must-be-flat frames; median +28.8 |
| S1 | push | R | sole_roll | 17-23, 64-70 | -12.2 | -3 to +3 | deg | spec | 14 of 14 must-be-flat frames; median -12.1 |
| S1 | push | R | strike_pitch | 11 | 51.1 | -3 to +20 | deg | tool | first planted frame; lowest point at the heel |
| S1 | push | R | strike_pitch | 58 | 51.4 | -3 to +20 | deg | tool | first planted frame; lowest point at the heel |
| S1 | push | R | swing_ankle | 41-53 | 83.8 | within +-15 | deg | tool | pulled up |
| S1 | push | R | swing_ankle | 88-94, 1-6 | 80.1 | within +-15 | deg | tool | pulled up |
| S1 | push | R | toe_flat | 17-23, 64-70 | -28.2 | -3 to +3 | deg | spec | 14 of 14 must-be-flat frames; median -27.9 |
| S1 | push | R | toes_on_floor | 28-36 | 36.2 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S1 | push | R | toes_on_floor | 75-83 | 36.3 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S1 | run | L | ball_touch | 9, 27-28 | 45.8 | -3 to +5 | mm | spec | 3 of 3 must-be-flat frames; median +45.1 |
| S1 | run | L | boot_rigidity | 0-37 | 16.3 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 17 |
| S1 | run | L | floor_scrape | 6 | 62.9 | <= 5 | mm | spec | heel touching the floor (deepest -3.0 mm) while moving at up to 1.89 m/s against the steady motion, just before the plant at frame 7 |
| S1 | run | L | heel_touch | 9, 27 | -13.5 | -3 to +5 | mm | spec | 2 of 3 must-be-flat frames; median -8.7 |
| S1 | run | L | land_pitch | 26 | 37.1 | +0 to +12 | deg | spec | first planted frame; lowest point at the heel |
| S1 | run | L | never_flat | 7-12 | 19.5 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | run | L | never_flat | 26-29 | 28.4 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | run | L | penetration | 6-12, 26-27 | -18.0 | >= -3 | mm | spec | deepest at frame 8 (heel) |
| S1 | run | L | pushoff_toe | 10-12 | -24.9 | 25 to 45 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | run | L | pushoff_toe | 29 | -23.5 | 25 to 45 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | run | L | skating | 7-12 | 25.6 | <= 5 | mm | spec | worst at frame 10, sideways 5.3 mm, against steady motion at 2.062 m/s (fitted); 17.7 mm against its own steady motion at 1.953 m/s; most in frames 7-12 (35.3 mm of travel, lowest point -18.0 to -4.8 mm) |
| S1 | run | L | skating | 26-29 | 36.5 | <= 5 | mm | spec | worst at frame 29, sideways 7.8 mm, against steady motion at 2.062 m/s (fitted); 12.2 mm against its own steady motion at 2.419 m/s; most in frames 27-29 (37.0 mm of travel, lowest point -8.7 to 8.9 mm) |
| S1 | run | L | sole_pitch | 9, 27-28 | 31.4 | -3 to +3 | deg | spec | 3 of 3 must-be-flat frames; median +25.3 |
| S1 | run | L | sole_roll | 9, 27-28 | -16.3 | -3 to +3 | deg | spec | 3 of 3 must-be-flat frames; median -11.2 |
| S1 | run | L | swing_ankle | 15-23 | 53.4 | within +-15 | deg | tool | pulled up |
| S1 | run | L | swing_ankle | 32-37, 1-3 | 58.0 | within +-15 | deg | tool | pulled up |
| S1 | run | L | toe_flat | 9, 27-28 | -27.1 | -3 to +3 | deg | spec | 3 of 3 must-be-flat frames; median -26.5 |
| S1 | run | R | ball_touch | 17, 37 | 44.7 | -3 to +5 | mm | spec | 2 of 2 must-be-flat frames; median +32.1 |
| S1 | run | R | boot_rigidity | 0-37 | 11.3 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 33 |
| S1 | run | R | floor_scrape | 2 | 45.5 | <= 5 | mm | spec | heel touching the floor (deepest -20.4 mm) while moving at up to 1.36 m/s against the steady motion, just after the lift at frame 1 |
| S1 | run | R | floor_scrape | 19-21 | 90.4 | <= 5 | mm | spec | heel touching the floor (deepest -27.4 mm) while moving at up to 1.03 m/s against the steady motion, just after the lift at frame 18 |
| S1 | run | R | heel_touch | 17, 37 | -30.0 | -3 to +5 | mm | spec | 2 of 2 must-be-flat frames; median -20.6 |
| S1 | run | R | land_pitch | 17 | 32.2 | +0 to +12 | deg | spec | first planted frame; lowest point at the heel |
| S1 | run | R | land_pitch | 36 | 29.6 | +0 to +12 | deg | spec | first planted frame; lowest point at the heel |
| S1 | run | R | never_flat | 17-18 | 32.2 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | run | R | never_flat | 36-37, 1 | 27.7 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | run | R | penetration | 0-2, 17-21, 36-37 | -30.1 | >= -3 | mm | spec | deepest at frame 18 (heel) |
| S1 | run | R | pushoff_toe | 17-18 | -17.0 | 25 to 45 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | run | R | pushoff_toe | 37, 1 | -20.5 | 25 to 45 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | run | R | sole_pitch | 17, 37 | 32.2 | -3 to +3 | deg | spec | 2 of 2 must-be-flat frames; median +29.9 |
| S1 | run | R | sole_roll | 17, 37 | -15.3 | -3 to +3 | deg | spec | 2 of 2 must-be-flat frames; median -13.9 |
| S1 | run | R | swing_ankle | 6-13 | 46.4 | within +-15 | deg | tool | pulled up |
| S1 | run | R | swing_ankle | 25-32 | 58.3 | within +-15 | deg | tool | pulled up |
| S1 | run | R | toe_flat | 17, 37 | -20.6 | -3 to +3 | deg | spec | 2 of 2 must-be-flat frames; median -18.8 |
| S1 | turn | L | ball_touch | 0-32, 61-115 | 28.5 | -3 to +5 | mm | spec | 88 of 88 must-be-flat frames; median +27.9 |
| S1 | turn | L | boot_rigidity | 0-115 | 23.5 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 53 |
| S1 | turn | L | floor_scrape | 35-44 | 337.6 | <= 5 | mm | spec | heel touching the floor (deepest -24.4 mm) while moving at up to 1.43 m/s against the still motion, just after the lift at frame 34 |
| S1 | turn | L | floor_scrape | 54-58 | 281.1 | <= 5 | mm | spec | heel touching the floor (deepest -25.2 mm) while moving at up to 2.75 m/s against the still motion, just before the plant at frame 59 |
| S1 | turn | L | heel_touch | 0-32, 61-115 | -25.8 | -3 to +5 | mm | spec | 88 of 88 must-be-flat frames; median -25.0 |
| S1 | turn | L | knee_foot | 21-54, 56-100 | -57.9 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -17 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -54 deg |
| S1 | turn | L | penetration | 0-43, 55-115 | -25.9 | >= -3 | mm | spec | deepest at frame 59 (heel) |
| S1 | turn | L | skating | 0-34 | 54.9 | <= 5 | mm | spec | worst at frame 32, sideways 42.4 mm; most in frames 22-34 (43.1 mm of travel, lowest point -24.8 to -24.3 mm) |
| S1 | turn | L | skating | 59-115 | 80.9 | <= 5 | mm | spec | worst at frame 103, sideways 21.8 mm; most in frames 59-115 (172.7 mm of travel, lowest point -25.9 to -24.5 mm) |
| S1 | turn | L | sole_pitch | 0-32, 61-115 | 29.4 | -3 to +3 | deg | spec | 88 of 88 must-be-flat frames; median +29.4 |
| S1 | turn | L | sole_roll | 0-32, 61-115 | -12.9 | -3 to +3 | deg | spec | 88 of 88 must-be-flat frames; median -12.3 |
| S1 | turn | L | toe_flat | 0-32, 61-115 | -26.3 | -3 to +3 | deg | spec | 88 of 88 must-be-flat frames; median -26.2 |
| S1 | turn | R | ball_touch | 0-31, 61-115 | 28.2 | -3 to +5 | mm | spec | 87 of 87 must-be-flat frames; median +27.7 |
| S1 | turn | R | boot_rigidity | 0-115 | 15.8 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 52 |
| S1 | turn | R | floor_scrape | 34-58 | 1102.7 | <= 5 | mm | spec | heel touching the floor (deepest -24.4 mm) while moving at up to 1.74 m/s against the still motion, just before the plant at frame 59 |
| S1 | turn | R | heel_touch | 0-31, 61-115 | -24.5 | -3 to +5 | mm | spec | 87 of 87 must-be-flat frames; median -24.0 |
| S1 | turn | R | penetration | 0-115 | -24.5 | >= -3 | mm | spec | deepest at frame 5 (heel) |
| S1 | turn | R | skating | 0-33 | 56.7 | <= 5 | mm | spec | worst at frame 32, sideways 45.1 mm; most in frames 22-33 (34.3 mm of travel, lowest point -24.0 to -22.7 mm) |
| S1 | turn | R | skating | 59-115 | 60.9 | <= 5 | mm | spec | worst at frame 103, sideways 25.9 mm; most in frames 59-115 (163.2 mm of travel, lowest point -24.3 to -21.3 mm) |
| S1 | turn | R | sole_pitch | 0-31, 61-115 | 28.8 | -3 to +3 | deg | spec | 87 of 87 must-be-flat frames; median +28.8 |
| S1 | turn | R | sole_roll | 0-31, 61-115 | -12.1 | -3 to +3 | deg | spec | 87 of 87 must-be-flat frames; median -12.1 |
| S1 | turn | R | toe_flat | 0-31, 61-115 | -26.9 | -3 to +3 | deg | spec | 87 of 87 must-be-flat frames; median -26.8 |
| S1 | walk | L | ball_touch | 3-5, 30-34, 62-65 | 39.0 | -3 to +5 | mm | spec | 12 of 12 must-be-flat frames; median +28.9 |
| S1 | walk | L | boot_rigidity | 0-70 | 13.1 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 66 |
| S1 | walk | L | floor_scrape | 21-25 | 281.8 | <= 5 | mm | spec | heel touching the floor (deepest -8.0 mm) while moving at up to 2.91 m/s against the steady motion, just before the plant at frame 26 |
| S1 | walk | L | floor_scrape | 56-59 | 233.8 | <= 5 | mm | spec | heel touching the floor (deepest -9.0 mm) while moving at up to 2.64 m/s against the steady motion, just before the plant at frame 60 |
| S1 | walk | L | heel_touch | 3-5, 30-34, 62-65 | -24.0 | -3 to +5 | mm | spec | 12 of 12 must-be-flat frames; median -23.8 |
| S1 | walk | L | knee_foot | 0-5, 11-17, 21-22, 28-39, 45-56, 61-70 | -31.3 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -17 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -16 deg |
| S1 | walk | L | never_flat | 26-43 | 29.2 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | walk | L | never_flat | 60-70 | 29.8 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | walk | L | penetration | 0-8, 21-23, 26-42, 56-70 | -24.0 | >= -3 | mm | spec | deepest at frame 4 (heel) |
| S1 | walk | L | pushoff_toe | 9 | -15.6 | 20 to 40 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | walk | L | pushoff_toe | 37-43 | -16.3 | 20 to 40 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | walk | L | skating | 26-43 | 59.0 | <= 5 | mm | spec | worst at frame 43, sideways 26.0 mm, against steady motion at 0.782 m/s (fitted); 22.7 mm against its own steady motion at 0.876 m/s; most in frames 26-43 (83.4 mm of travel, lowest point -24.0 to 1.3 mm) |
| S1 | walk | L | skating | 60-70 | 26.9 | <= 5 | mm | spec | worst at frame 66, sideways 25.6 mm, against steady motion at 0.782 m/s (fitted); 17.1 mm against its own steady motion at 0.797 m/s; most in frames 60-70 (45.0 mm of travel, lowest point -23.9 to -9.0 mm) |
| S1 | walk | L | sole_pitch | 3-5, 30-34, 62-65 | 34.6 | -3 to +3 | deg | spec | 12 of 12 must-be-flat frames; median +29.3 |
| S1 | walk | L | sole_roll | 3-5, 30-34, 62-65 | -13.5 | -3 to +3 | deg | spec | 12 of 12 must-be-flat frames; median -12.5 |
| S1 | walk | L | strike_pitch | 26 | 52.6 | +10 to +20 | deg | spec | first planted frame; lowest point at the heel |
| S1 | walk | L | strike_pitch | 60 | 46.1 | +10 to +20 | deg | spec | first planted frame; lowest point at the heel |
| S1 | walk | L | swing_ankle | 12-18 | 36.0 | within +-15 | deg | tool | pulled up |
| S1 | walk | L | toe_flat | 3-5, 30-34, 62-65 | -25.6 | -3 to +3 | deg | spec | 12 of 12 must-be-flat frames; median -24.7 |
| S1 | walk | L | toes_on_floor | 9 | 35.2 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S1 | walk | L | toes_on_floor | 37-43 | 37.6 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S1 | walk | R | ball_touch | 13-18, 50-54 | 29.9 | -3 to +5 | mm | spec | 11 of 11 must-be-flat frames; median +29.1 |
| S1 | walk | R | boot_rigidity | 0-70 | 13.2 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 15 |
| S1 | walk | R | floor_scrape | 4-5 | 161.8 | <= 5 | mm | spec | heel touching the floor (deepest -4.0 mm) while moving at up to 2.68 m/s against the steady motion, in mid-swing |
| S1 | walk | R | floor_scrape | 39-40 | 165.2 | <= 5 | mm | spec | heel touching the floor (deepest 1.4 mm) while moving at up to 2.81 m/s against the steady motion, in mid-swing |
| S1 | walk | R | floor_scrape | 44-45 | 29.6 | <= 5 | mm | spec | heel touching the floor (deepest -19.4 mm) while moving at up to 0.49 m/s against the steady motion, just before the plant at frame 46 |
| S1 | walk | R | heel_touch | 13-18, 50-54 | -23.2 | -3 to +5 | mm | spec | 11 of 11 must-be-flat frames; median -22.8 |
| S1 | walk | R | never_flat | 9-27 | 29.0 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | walk | R | never_flat | 46-62 | 28.9 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | walk | R | penetration | 4, 9-26, 44-61 | -23.5 | >= -3 | mm | spec | deepest at frame 23 (heel) |
| S1 | walk | R | pushoff_toe | 27 | -17.7 | 20 to 40 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | walk | R | pushoff_toe | 62 | -17.7 | 20 to 40 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | walk | R | skating | 9-27 | 50.8 | <= 5 | mm | spec | worst at frame 27, sideways 19.4 mm, against steady motion at 0.782 m/s (fitted); 23.4 mm against its own steady motion at 0.863 m/s; most in frames 9-19 (48.0 mm of travel, lowest point -23.2 to -10.0 mm) |
| S1 | walk | R | skating | 46-62 | 24.1 | <= 5 | mm | spec | worst at frame 57, sideways 9.4 mm, against steady motion at 0.782 m/s (fitted); 24.6 mm against its own steady motion at 0.779 m/s; most in frames 46-62 (64.4 mm of travel, lowest point -23.4 to 6.5 mm) |
| S1 | walk | R | sole_pitch | 13-18, 50-54 | 29.1 | -3 to +3 | deg | spec | 11 of 11 must-be-flat frames; median +28.9 |
| S1 | walk | R | sole_roll | 13-18, 50-54 | -12.2 | -3 to +3 | deg | spec | 11 of 11 must-be-flat frames; median -12.2 |
| S1 | walk | R | strike_pitch | 9 | 46.7 | +10 to +20 | deg | spec | first planted frame; lowest point at the heel |
| S1 | walk | R | swing_ankle | 31-40 | 39.9 | within +-15 | deg | tool | pulled up |
| S1 | walk | R | toe_flat | 13-18, 50-54 | -28.3 | -3 to +3 | deg | spec | 11 of 11 must-be-flat frames; median -28.0 |
| S1 | walk | R | toes_on_floor | 27 | 32.8 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S1 | walk | R | toes_on_floor | 62 | 34.2 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S2 | fall | L | ankle_roll | 33-42, 44-57, 60 | -49.0 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 47 |
| S2 | fall | L | knee_foot | 9-12, 20-24 | -19.8 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright, on frames where the foot is planted upright; at rest the knee faces -17 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -19 deg |
| S2 | fall | R | knee_foot | 7-12, 20-25 | 23.7 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright, on frames where the foot is planted upright; at rest the knee faces +11 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +29 deg |
| S2 | idle | R | hover | 0-43 | 10.4 | <= +5 (standing on the floor) | mm | spec | the foot hangs 10.1 to 10.6 mm above the floor for 44 frames without stepping (9.1 mm of travel); a standing foot that isn't stepping should stand on the floor |
| S2 | idle | R | knee_foot | 0-150, 385-408, 424-460 | 26.5 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +11 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +29 deg |
| S2 | jump | L | boot_fold | 12-15 | 11 | <= 5 | faces | tool | shaft, sole and boot body faces turned over against their own bone, worst at frame 13 (all parts at the clip's worst frame 13: shaft 11) |
| S2 | jump | L | floor_scrape | 31 | 16.9 | <= 5 | mm | spec | heel touching the floor (deepest -12.3 mm) while moving at up to 0.51 m/s against the still motion, just after the lift at frame 30 |
| S2 | jump | L | knee_foot | 0-66 | -28.1 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -17 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -26 deg |
| S2 | jump | L | skating | 56-57 | 7.3 | <= 5 | mm | spec | worst at frame 57, sideways 3.0 mm; most in frames 56-57 (7.3 mm of travel, lowest point -24.7 to -9.6 mm) |
| S2 | jump | R | floor_scrape | 40 | 12.1 | <= 5 | mm | spec | heel touching the floor (deepest -14.2 mm) while moving at up to 0.36 m/s against the still motion, just before the plant at frame 41 |
| S2 | jump | R | knee_foot | 13-33, 53-62 | 24.1 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +11 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +23 deg |
| S2 | jump | R | skating | 11-12 | 10.1 | <= 5 | mm | spec | worst at frame 12, sideways 7.3 mm; most in frames 11-12 (10.1 mm of travel, lowest point -25.8 to -3.3 mm) |
| S2 | jump | R | skating | 15-16 | 6.4 | <= 5 | mm | spec | worst at frame 16, sideways 4.3 mm; most in frames 15-16 (6.4 mm of travel, lowest point -23.7 to -9.9 mm) |
| S2 | jump | R | skating | 28-31 | 13.8 | <= 5 | mm | spec | worst at frame 30, sideways 13.1 mm; most in frames 28-31 (24.0 mm of travel, lowest point -24.0 to -12.6 mm) |
| S2 | jump | R | skating | 41-44 | 11.1 | <= 5 | mm | spec | worst at frame 43, sideways 3.9 mm; most in frames 41-44 (14.2 mm of travel, lowest point -26.2 to -16.3 mm) |
| S2 | mantle | R | ankle_roll | 22-26, 32-42, 82-86 | 99.0 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 40 |
| S2 | mantle | R | boot_fold | 22-23, 32-45, 83-85 | 35 | <= 5 | faces | tool | shaft, sole and boot body faces turned over against their own bone, worst at frame 40 (all parts at the clip's worst frame 40: shaft 35) (a fall or climb: one severity lower) |
| S2 | push | L | ankle_roll | 0-9, 26-55, 76-94 | -130.3 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 34 |
| S2 | push | L | toe_off_from_toe | 58 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | push | L | toe_off_from_toe | 12 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | push | R | ankle_roll | 3-16, 49-62 | 144.3 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 56 |
| S2 | push | R | knee_foot | 5-7, 13-18, 40-42, 50-53, 60-69, 86-91 | 21.2 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +11 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +23 deg |
| S2 | push | R | toe_off_from_toe | 36 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | push | R | toe_off_from_toe | 83 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | run | L | boot_fold | 10-12, 29-32 | 14 | <= 5 | faces | tool | shaft, sole and boot body faces turned over against their own bone, worst at frame 30 (all parts at the clip's worst frame 30: shaft 14) |
| S2 | run | L | knee_foot | 2-8, 12-16, 20-28, 32-34 | -28.6 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -17 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -23 deg |
| S2 | run | L | land_pitch | 7 | 26.7 | +0 to +12 | deg | spec | first planted frame; lowest point at the heel |
| S2 | run | L | toe_off_from_toe | 12 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | run | L | toe_off_from_toe | 29 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | run | R | boot_fold | 1-2, 19-20 | 8 | <= 5 | faces | tool | shaft, sole and boot body faces turned over against their own bone, worst at frame 20 (all parts at the clip's worst frame 1: shaft 7) |
| S2 | run | R | knee_foot | 0-4, 22-23, 31, 33-34, 36-37 | 26.7 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +11 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +30 deg |
| S2 | run | R | skating | 17-18 | 11.1 | <= 5 | mm | spec | worst at frame 18, sideways 5.0 mm, against steady motion at 2.062 m/s (fitted); most in frames 17-18 (11.1 mm of travel, lowest point -30.1 to -11.1 mm) |
| S2 | run | R | skating | 36-37, 1 | 6.6 | <= 5 | mm | spec | worst at frame 1, sideways 2.6 mm, against steady motion at 2.062 m/s (fitted); 2.1 mm against its own steady motion at 1.971 m/s; most in frames 37-1 (5.4 mm of travel, lowest point -30.0 to -28.5 mm) |
| S2 | run | R | toe_off_from_toe | 18 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | run | R | toe_off_from_toe | 1 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | turn | L | ankle_roll | 38-44, 51-58, 65-88 | -44.9 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 55 |
| S2 | turn | L | boot_fold | 53-55 | 12 | <= 5 | faces | tool | shaft, sole and boot body faces turned over against their own bone, worst at frame 54 (all parts at the clip's worst frame 54: shaft 12, sole 0) |
| S2 | turn | R | knee_foot | 38-46 | 29.3 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +11 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +32 deg |
| S2 | walk | L | floor_scrape | 0 | 13.8 | <= 5 | mm | spec | heel touching the floor (deepest -23.5 mm) while moving at up to 0.41 m/s against the steady motion, just before the plant at frame 1 |
| S2 | walk | L | skating | 1-9 | 17.1 | <= 5 | mm | spec | worst at frame 9, sideways 6.1 mm, against steady motion at 0.782 m/s (fitted); 20.8 mm against its own steady motion at 0.842 m/s; most in frames 1-9 (41.9 mm of travel, lowest point -24.0 to 7.4 mm) |
| S2 | walk | L | toe_off_from_toe | 9 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | walk | L | toe_off_from_toe | 43 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | walk | R | knee_foot | 4-5, 10-13, 30-31, 38-40, 45-51, 64-67 | 23.0 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +11 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +19 deg |
| S2 | walk | R | strike_pitch | 46 | 30.5 | +10 to +20 | deg | spec | first planted frame; lowest point at the heel |
| S2 | walk | R | toe_off_from_toe | 27 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | walk | R | toe_off_from_toe | 62 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S3 | (model) | L | crease_band |  | 209.6 | <= 22 | mm | tool | Foot/ToeBase blended skin from -126.1 to 83.6 mm around the crease (88.5% of the boot's vertices) |
| S3 | (model) | R | crease_band |  | 214.2 | <= 22 | mm | tool | Foot/ToeBase blended skin from -129.5 to 84.7 mm around the crease (92.0% of the boot's vertices) |
| S3 | fall | - | cloth_drift | 51 | 9.76 | <= 5 | mm | tool | cloth (jacket) slides 9.76 mm (p95 9.76) against strap_ring, which rides Spine01; worst at frame 51 |
| S3 | fall | - | cloth_drift | 38 | 20.77 | <= 5 | mm | tool | cloth (L_sock) slides 20.77 mm (p95 19.89) against L_boot, which rides the boot's own skinning; worst at frame 38 |
| S3 | fall | - | cloth_drift | 3 | 15.02 | <= 5 | mm | tool | cloth (R_sock) slides 15.02 mm (p95 14.96) against R_boot, which rides the boot's own skinning; worst at frame 3 |
| S3 | fall | - | cloth_stretch | 51-56, 59-61 | 2.87 | <= 2.68 (the source's 2.18 + 0.5) | x | tool | cloth within 60 mm of strap_ring stretches more than in the source clip, worst at frame 52 |
| S3 | fall | - | hard_part_rigidity |  | 32.2 | <= 1 | mm | tool | bag bends (largest gap from its own best rigid motion); it strays 40.8 mm from its main bone R_Thigh, worst at frame 1 |
| S3 | fall | - | hard_part_rigidity |  | 5.2 | <= 1 | mm | tool | strap_ring bends (largest gap from its own best rigid motion); it strays 9.5 mm from its main bone Spine01, worst at frame 0 |
| S3 | fall | - | hard_part_rigidity |  | 17.0 | <= 1 | mm | tool | toggles#1 bends (largest gap from its own best rigid motion); it strays 43.6 mm from its main bone Waist, worst at frame 45 |
| S3 | fall | - | hard_part_rigidity |  | 1.9 | <= 1 | mm | tool | toggles#2 bends (largest gap from its own best rigid motion); it strays 25.7 mm from its main bone Waist, worst at frame 43 |
| S3 | fall | - | hard_part_rigidity |  | 2.5 | <= 1 | mm | tool | toggles#3 bends (largest gap from its own best rigid motion); it strays 20.8 mm from its main bone Waist, worst at frame 44 |
| S3 | fall | - | hard_part_rigidity |  | 22.1 | <= 1 | mm | tool | belt_buckle bends (largest gap from its own best rigid motion); it strays 49.1 mm from its main bone Pelvis, worst at frame 43 |
| S3 | fall | - | hard_part_rigidity |  | 13.6 | <= 1 | mm | tool | key_ring bends (largest gap from its own best rigid motion); it strays 22.0 mm from its main bone L_Thigh, worst at frame 1 |
| S3 | fall | L | half_frame_drift | 0-12 | 57.69 | <= 5 | mm | tool | read between keys; 57.7 mm at the keys |
| S3 | fall | L | half_frame_drift | 20-26 | 62.47 | <= 5 | mm | tool | read between keys; 62.5 mm at the keys |
| S3 | fall | L | half_frame_penetration | 33-34 | -26.78 | >= -3 | mm | tool | between keys (at frame 33.5, as an engine interpolates); at the keys themselves the deepest is -26.7 mm |
| S3 | fall | L | toe_twist | 0-90 | 35.3 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 30, roll 35 deg), worst at frame 65 |
| S3 | fall | R | ankle_roll | 8-42, 56-57, 69-76 | 39.3 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 38 |
| S3 | fall | R | half_frame_drift | 0-12 | 64.8 | <= 5 | mm | tool | read between keys; 64.8 mm at the keys |
| S3 | fall | R | half_frame_drift | 20-25 | 53.51 | <= 5 | mm | tool | read between keys; 53.5 mm at the keys |
| S3 | fall | R | half_frame_drift | 70-90 | 19.6 | <= 5 | mm | tool | read between keys; 19.6 mm at the keys |
| S3 | fall | R | half_frame_penetration | 1-2 | -24.41 | >= -3 | mm | tool | between keys (at frame 1.5, as an engine interpolates); at the keys themselves the deepest is -24.4 mm |
| S3 | fall | R | shaft_squeeze | 14 | 0.39 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 14 (ankle 44 deg) |
| S3 | fall | R | shaft_squeeze_over_45 | 1-13 | 0.277 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (13 frames, largest 52 deg), worst at frame 8 (ankle 52 deg) |
| S3 | fall | R | toe_twist | 0-90 | 24.3 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -18, roll -24 deg), worst at frame 30 |
| S3 | idle | - | cloth_drift | 181 | 10.98 | <= 5 | mm | tool | cloth (L_sock) slides 10.98 mm (p95 10.17) against L_boot, which rides the boot's own skinning; worst at frame 181 |
| S3 | idle | - | cloth_drift | 362 | 10.11 | <= 5 | mm | tool | cloth (R_sock) slides 10.11 mm (p95 10.08) against R_boot, which rides the boot's own skinning; worst at frame 362 |
| S3 | idle | - | hard_part_rigidity |  | 9.5 | <= 1 | mm | tool | bag bends (largest gap from its own best rigid motion); it strays 12.3 mm from its main bone R_Thigh, worst at frame 460 |
| S3 | idle | - | hard_part_rigidity |  | 7.8 | <= 1 | mm | tool | toggles#1 bends (largest gap from its own best rigid motion); it strays 20.0 mm from its main bone Waist, worst at frame 348 |
| S3 | idle | - | hard_part_rigidity |  | 7.1 | <= 1 | mm | tool | belt_buckle bends (largest gap from its own best rigid motion); it strays 21.4 mm from its main bone Pelvis, worst at frame 348 |
| S3 | idle | - | hard_part_rigidity |  | 4.2 | <= 1 | mm | tool | key_ring bends (largest gap from its own best rigid motion); it strays 6.6 mm from its main bone L_Thigh, worst at frame 345 |
| S3 | idle | L | half_frame_drift | 357-460, 1-354 | 144.78 | <= 5 | mm | tool | read between keys; 144.8 mm at the keys |
| S3 | idle | L | half_frame_penetration | 419-420 | -22.96 | >= -3 | mm | tool | between keys (at frame 419.5, as an engine interpolates); at the keys themselves the deepest is -23.0 mm |
| S3 | idle | L | toe_twist | 0-460 | 17.4 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 7, roll 17 deg), worst at frame 142 |
| S3 | idle | R | half_frame_drift | 44-127 | 24.2 | <= 5 | mm | tool | read between keys; 24.2 mm at the keys |
| S3 | idle | R | half_frame_drift | 131-457 | 155.71 | <= 5 | mm | tool | read between keys; 155.7 mm at the keys |
| S3 | idle | R | half_frame_penetration | 347-348 | -21.66 | >= -3 | mm | tool | between keys (at frame 347.5, as an engine interpolates); at the keys themselves the deepest is -21.7 mm |
| S3 | idle | R | toe_twist | 0-460 | 16.4 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -5, roll -16 deg), worst at frame 390 |
| S3 | jump | - | cloth_drift | 28 | 10.29 | <= 5 | mm | tool | cloth (jacket) slides 10.29 mm (p95 10.29) against strap_ring, which rides Spine01; worst at frame 28 |
| S3 | jump | - | cloth_drift | 13 | 20.22 | <= 5 | mm | tool | cloth (L_sock) slides 20.22 mm (p95 18.99) against L_boot, which rides the boot's own skinning; worst at frame 13 |
| S3 | jump | - | cloth_drift | 14 | 15.97 | <= 5 | mm | tool | cloth (R_sock) slides 15.97 mm (p95 15.93) against R_boot, which rides the boot's own skinning; worst at frame 14 |
| S3 | jump | - | hard_part_rigidity |  | 26.0 | <= 1 | mm | tool | bag bends (largest gap from its own best rigid motion); it strays 34.7 mm from its main bone R_Thigh, worst at frame 36 |
| S3 | jump | - | hard_part_rigidity |  | 5.5 | <= 1 | mm | tool | strap_ring bends (largest gap from its own best rigid motion); it strays 10.2 mm from its main bone Spine01, worst at frame 0 |
| S3 | jump | - | hard_part_rigidity |  | 11.7 | <= 1 | mm | tool | toggles#1 bends (largest gap from its own best rigid motion); it strays 33.5 mm from its main bone Waist, worst at frame 35 |
| S3 | jump | - | hard_part_rigidity |  | 1.1 | <= 1 | mm | tool | toggles#2 bends (largest gap from its own best rigid motion); it strays 25.2 mm from its main bone Waist, worst at frame 35 |
| S3 | jump | - | hard_part_rigidity |  | 2.0 | <= 1 | mm | tool | toggles#3 bends (largest gap from its own best rigid motion); it strays 12.7 mm from its main bone Waist, worst at frame 35 |
| S3 | jump | - | hard_part_rigidity |  | 10.1 | <= 1 | mm | tool | belt_buckle bends (largest gap from its own best rigid motion); it strays 39.8 mm from its main bone Pelvis, worst at frame 35 |
| S3 | jump | - | hard_part_rigidity |  | 6.3 | <= 1 | mm | tool | key_ring bends (largest gap from its own best rigid motion); it strays 11.7 mm from its main bone L_Thigh, worst at frame 35 |
| S3 | jump | L | ankle_roll | 12-15 | -35.1 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 14 |
| S3 | jump | L | half_frame_drift | 27-30 | 28.79 | <= 5 | mm | tool | read between keys; 28.8 mm at the keys |
| S3 | jump | L | half_frame_drift | 40-44 | 22.48 | <= 5 | mm | tool | read between keys; 22.5 mm at the keys |
| S3 | jump | L | half_frame_drift | 56-57 | 7.3 | <= 5 | mm | tool | read between keys; 7.3 mm at the keys |
| S3 | jump | L | half_frame_penetration | 53-54 | -27.11 | >= -3 | mm | tool | between keys (at frame 53.5, as an engine interpolates); at the keys themselves the deepest is -26.5 mm |
| S3 | jump | L | landing_ball_first | 27 | 33.8 | ball lower | mm | tool | the first planted frame after the flight ending at 26 should touch with the ball (value: ball height above the heel) |
| S3 | jump | L | landing_ball_first | 40 | 47.0 | ball lower | mm | tool | the first planted frame after the flight ending at 39 should touch with the ball (value: ball height above the heel) |
| S3 | jump | L | landing_ball_first | 56 | 52.9 | ball lower | mm | tool | the first planted frame after the flight ending at 55 should touch with the ball (value: ball height above the heel) |
| S3 | jump | L | shaft_squeeze | 66 | 0.396 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 66 (ankle 43 deg) |
| S3 | jump | L | shaft_squeeze_over_45 | 0-1, 11-16, 28-30, 41-43, 53-56 | 0.063 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (18 frames, largest 66 deg), worst at frame 13 (ankle 66 deg) |
| S3 | jump | L | takeoff_heels_up | 30 | -51.9 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 32 |
| S3 | jump | L | takeoff_heels_up | 44 | -48.0 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 45 |
| S3 | jump | L | takeoff_heels_up | 57 | -40.1 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 58 |
| S3 | jump | L | takeoff_toe_bend | 30 | -27.3 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 32 |
| S3 | jump | L | takeoff_toe_bend | 44 | -25.9 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 45 |
| S3 | jump | L | takeoff_toe_bend | 57 | -19.7 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 58 |
| S3 | jump | L | toe_twist | 0-66 | 24.0 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 17, roll 24 deg), worst at frame 4 |
| S3 | jump | R | ankle_roll | 13 | 25.3 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 13 |
| S3 | jump | R | half_frame_drift | 11-12 | 10.13 | <= 5 | mm | tool | read between keys; 10.1 mm at the keys |
| S3 | jump | R | half_frame_drift | 15-16 | 6.45 | <= 5 | mm | tool | read between keys; 6.4 mm at the keys |
| S3 | jump | R | half_frame_drift | 28-31 | 13.76 | <= 5 | mm | tool | read between keys; 13.8 mm at the keys |
| S3 | jump | R | half_frame_drift | 41-44 | 11.12 | <= 5 | mm | tool | read between keys; 11.1 mm at the keys |
| S3 | jump | R | half_frame_penetration | 53-54 | -26.26 | >= -3 | mm | tool | between keys (at frame 53.5, as an engine interpolates); at the keys themselves the deepest is -26.2 mm |
| S3 | jump | R | landing_ball_first | 11 | 38.4 | ball lower | mm | tool | the first planted frame after the flight ending at 10 should touch with the ball (value: ball height above the heel) |
| S3 | jump | R | landing_ball_first | 15 | 51.6 | ball lower | mm | tool | the first planted frame after the flight ending at 14 should touch with the ball (value: ball height above the heel) |
| S3 | jump | R | landing_ball_first | 28 | 50.4 | ball lower | mm | tool | the first planted frame after the flight ending at 26 should touch with the ball (value: ball height above the heel) |
| S3 | jump | R | landing_ball_first | 41 | 51.9 | ball lower | mm | tool | the first planted frame after the flight ending at 39 should touch with the ball (value: ball height above the heel) |
| S3 | jump | R | landing_ball_first | 56 | 51.9 | ball lower | mm | tool | the first planted frame after the flight ending at 55 should touch with the ball (value: ball height above the heel) |
| S3 | jump | R | shaft_squeeze | 29, 41, 43 | 0.389 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 43 (ankle 45 deg) |
| S3 | jump | R | shaft_squeeze_over_45 | 12-16, 42 | 0.172 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (6 frames, largest 60 deg), worst at frame 14 (ankle 60 deg) |
| S3 | jump | R | takeoff_heels_up | 12 | -51.3 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 13 |
| S3 | jump | R | takeoff_heels_up | 16 | -48.9 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 17 |
| S3 | jump | R | takeoff_heels_up | 31 | -46.2 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 32 |
| S3 | jump | R | takeoff_heels_up | 44 | -49.5 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 45 |
| S3 | jump | R | takeoff_heels_up | 57 | -46.6 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 58 |
| S3 | jump | R | takeoff_toe_bend | 12 | -27.7 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 13 |
| S3 | jump | R | takeoff_toe_bend | 16 | -36.4 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 17 |
| S3 | jump | R | takeoff_toe_bend | 31 | -30.2 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 32 |
| S3 | jump | R | takeoff_toe_bend | 44 | -30.0 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 45 |
| S3 | jump | R | takeoff_toe_bend | 57 | -31.8 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 58 |
| S3 | jump | R | toe_twist | 0-66 | 25.7 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -19, roll -26 deg), worst at frame 47 |
| S3 | mantle | - | cloth_drift | 38 | 5.64 | <= 5 | mm | tool | cloth (bag_strap) slides 5.64 mm (p95 5.64) against bag, which rides R_Thigh; worst at frame 38 |
| S3 | mantle | - | cloth_drift | 89 | 10.19 | <= 5 | mm | tool | cloth (jacket) slides 10.19 mm (p95 10.19) against strap_ring, which rides Spine01; worst at frame 89 |
| S3 | mantle | - | cloth_drift | 60 | 8.01 | <= 5 | mm | tool | cloth (pants_seat_belt) slides 8.01 mm (p95 8.01) against belt_buckle, which rides Pelvis; worst at frame 60 |
| S3 | mantle | - | cloth_drift | 16 | 22.74 | <= 5 | mm | tool | cloth (L_sock) slides 22.74 mm (p95 21.14) against L_boot, which rides the boot's own skinning; worst at frame 16 |
| S3 | mantle | - | cloth_drift | 35 | 20.98 | <= 5 | mm | tool | cloth (R_sock) slides 20.98 mm (p95 20.95) against R_boot, which rides the boot's own skinning; worst at frame 35 |
| S3 | mantle | - | hard_part_rigidity |  | 62.4 | <= 1 | mm | tool | bag bends (largest gap from its own best rigid motion); it strays 80.4 mm from its main bone R_Thigh, worst at frame 38 |
| S3 | mantle | - | hard_part_rigidity |  | 6.8 | <= 1 | mm | tool | strap_ring bends (largest gap from its own best rigid motion); it strays 12.5 mm from its main bone Spine01, worst at frame 61 |
| S3 | mantle | - | hard_part_rigidity |  | 24.7 | <= 1 | mm | tool | toggles#1 bends (largest gap from its own best rigid motion); it strays 73.7 mm from its main bone Waist, worst at frame 67 |
| S3 | mantle | - | hard_part_rigidity |  | 4.9 | <= 1 | mm | tool | toggles#2 bends (largest gap from its own best rigid motion); it strays 45.6 mm from its main bone Waist, worst at frame 47 |
| S3 | mantle | - | hard_part_rigidity |  | 4.2 | <= 1 | mm | tool | toggles#3 bends (largest gap from its own best rigid motion); it strays 34.0 mm from its main bone Waist, worst at frame 68 |
| S3 | mantle | - | hard_part_rigidity |  | 29.7 | <= 1 | mm | tool | belt_buckle bends (largest gap from its own best rigid motion); it strays 89.8 mm from its main bone Pelvis, worst at frame 67 |
| S3 | mantle | - | hard_part_rigidity |  | 19.4 | <= 1 | mm | tool | key_ring bends (largest gap from its own best rigid motion); it strays 37.2 mm from its main bone L_Thigh, worst at frame 61 |
| S3 | mantle | L | ankle_roll | 15-16, 26, 74-88, 92-94 | -32.7 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 94 |
| S3 | mantle | L | boot_fold | 11-18 | 18 | <= 5 | faces | tool | shaft, sole and boot body faces turned over against their own bone, worst at frame 15 (all parts at the clip's worst frame 16: shaft 18) (a fall or climb: one severity lower) |
| S3 | mantle | L | half_frame_drift | 0-7 | 45.26 | <= 5 | mm | tool | read between keys; 45.3 mm at the keys |
| S3 | mantle | L | half_frame_penetration | 15-16 | -27.66 | >= -3 | mm | tool | between keys (at frame 15.5, as an engine interpolates); at the keys themselves the deepest is -27.4 mm |
| S3 | mantle | L | shaft_squeeze | 73-76, 82-83, 92, 94 | 0.378 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 94 (ankle 44 deg) |
| S3 | mantle | L | shaft_squeeze_over_45 | 7-19, 23-26, 93 | 0.085 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (18 frames, largest 77 deg), worst at frame 13 (ankle 70 deg) |
| S3 | mantle | L | toe_twist | 0-63, 89-103 | 18.1 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 11, roll 18 deg), worst at frame 35 |
| S3 | mantle | R | knee_side | 50-60, 75-82, 87-89 | -19.9 | within +-10 | deg | tool | bending sideways (relative to the rest pose) |
| S3 | mantle | R | shaft_squeeze | 61-62 | 0.376 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 61 (ankle 45 deg) |
| S3 | mantle | R | shaft_squeeze_over_45 | 18-25, 31-56, 81-88 | 0.014 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (42 frames, largest 95 deg), worst at frame 47 (ankle 67 deg) |
| S3 | mantle | R | toe_twist | 0-87, 99-103 | 21.4 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -13, roll -21 deg), worst at frame 58 |
| S3 | push | - | cloth_drift | 51 | 11.1 | <= 5 | mm | tool | cloth (jacket) slides 11.1 mm (p95 11.1) against strap_ring, which rides Spine01; worst at frame 51 |
| S3 | push | - | cloth_drift | 33 | 27.46 | <= 5 | mm | tool | cloth (L_sock) slides 27.46 mm (p95 25.81) against L_boot, which rides the boot's own skinning; worst at frame 33 |
| S3 | push | - | cloth_drift | 56 | 24.17 | <= 5 | mm | tool | cloth (R_sock) slides 24.17 mm (p95 24.11) against R_boot, which rides the boot's own skinning; worst at frame 56 |
| S3 | push | - | hard_part_rigidity |  | 20.9 | <= 1 | mm | tool | bag bends (largest gap from its own best rigid motion); it strays 28.1 mm from its main bone R_Thigh, worst at frame 56 |
| S3 | push | - | hard_part_rigidity |  | 5.8 | <= 1 | mm | tool | strap_ring bends (largest gap from its own best rigid motion); it strays 10.7 mm from its main bone Spine01, worst at frame 51 |
| S3 | push | - | hard_part_rigidity |  | 13.0 | <= 1 | mm | tool | toggles#1 bends (largest gap from its own best rigid motion); it strays 22.5 mm from its main bone Waist, worst at frame 34 |
| S3 | push | - | hard_part_rigidity |  | 1.1 | <= 1 | mm | tool | toggles#2 bends (largest gap from its own best rigid motion); it strays 11.3 mm from its main bone Waist, worst at frame 78 |
| S3 | push | - | hard_part_rigidity |  | 2.6 | <= 1 | mm | tool | toggles#3 bends (largest gap from its own best rigid motion); it strays 11.2 mm from its main bone Waist, worst at frame 13 |
| S3 | push | - | hard_part_rigidity |  | 10.0 | <= 1 | mm | tool | belt_buckle bends (largest gap from its own best rigid motion); it strays 28.8 mm from its main bone Pelvis, worst at frame 13 |
| S3 | push | - | hard_part_rigidity |  | 9.1 | <= 1 | mm | tool | key_ring bends (largest gap from its own best rigid motion); it strays 12.9 mm from its main bone L_Thigh, worst at frame 13 |
| S3 | push | L | half_frame_drift | 33-58 | 48.76 | <= 5 | mm | tool | read between keys; 48.8 mm at the keys |
| S3 | push | L | half_frame_drift | 80-94, 1-12 | 29.22 | <= 5 | mm | tool | read between keys; 29.2 mm at the keys |
| S3 | push | L | half_frame_penetration | 5-6 | -24.17 | >= -3 | mm | tool | between keys (at frame 5.5, as an engine interpolates); at the keys themselves the deepest is -24.1 mm |
| S3 | push | L | shaft_squeeze_over_45 | 0-14, 22-61, 71-94 | 0.031 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (79 frames, largest 95 deg), worst at frame 85 (ankle 71 deg) |
| S3 | push | L | stance_fraction |  | 56.8 | >= 60 | % | tool | planted frames / all frames |
| S3 | push | L | toe_twist | 0-94 | 16.2 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 6, roll 16 deg), worst at frame 89 |
| S3 | push | R | half_frame_drift | 11-36 | 59.27 | <= 5 | mm | tool | read between keys; 59.3 mm at the keys |
| S3 | push | R | half_frame_drift | 58-83 | 46.31 | <= 5 | mm | tool | read between keys; 46.3 mm at the keys |
| S3 | push | R | half_frame_penetration | 30-31 | -23.46 | >= -3 | mm | tool | between keys (at frame 30.5, as an engine interpolates); at the keys themselves the deepest is -23.4 mm |
| S3 | push | R | shaft_squeeze_over_45 | 0-39, 44-87, 90-94 | 0.084 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (89 frames, largest 98 deg), worst at frame 5 (ankle 75 deg) |
| S3 | push | R | stance_fraction |  | 54.7 | >= 60 | % | tool | planted frames / all frames |
| S3 | push | R | swing_boot_clearance | 41-53 | -0.2 | >= 0 | mm | tool | some part of the boot touches the floor in mid-swing |
| S3 | push | R | swing_boot_clearance | 88-94, 1-6 | -3.0 | >= 0 | mm | tool | some part of the boot touches the floor in mid-swing |
| S3 | push | R | toe_twist | 0-94 | 17.1 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -5, roll -17 deg), worst at frame 53 |
| S3 | run | - | cloth_drift | 12 | 8.55 | <= 5 | mm | tool | cloth (jacket) slides 8.55 mm (p95 8.55) against strap_ring, which rides Spine01; worst at frame 12 |
| S3 | run | - | cloth_drift | 5 | 5.24 | <= 5 | mm | tool | cloth (jacket) slides 5.24 mm (p95 5.24) against belt_buckle, which rides Pelvis; worst at frame 5 |
| S3 | run | - | cloth_drift | 30 | 22.53 | <= 5 | mm | tool | cloth (L_sock) slides 22.53 mm (p95 21.23) against L_boot, which rides the boot's own skinning; worst at frame 30 |
| S3 | run | - | cloth_drift | 20 | 17.24 | <= 5 | mm | tool | cloth (R_sock) slides 17.24 mm (p95 17.2) against R_boot, which rides the boot's own skinning; worst at frame 20 |
| S3 | run | - | hard_part_rigidity |  | 45.3 | <= 1 | mm | tool | bag bends (largest gap from its own best rigid motion); it strays 60.2 mm from its main bone R_Thigh, worst at frame 14 |
| S3 | run | - | hard_part_rigidity |  | 4.5 | <= 1 | mm | tool | strap_ring bends (largest gap from its own best rigid motion); it strays 6.7 mm from its main bone Spine01, worst at frame 9 |
| S3 | run | - | hard_part_rigidity |  | 16.2 | <= 1 | mm | tool | toggles#1 bends (largest gap from its own best rigid motion); it strays 46.4 mm from its main bone Waist, worst at frame 24 |
| S3 | run | - | hard_part_rigidity |  | 1.9 | <= 1 | mm | tool | toggles#2 bends (largest gap from its own best rigid motion); it strays 25.5 mm from its main bone Waist, worst at frame 3 |
| S3 | run | - | hard_part_rigidity |  | 3.1 | <= 1 | mm | tool | toggles#3 bends (largest gap from its own best rigid motion); it strays 21.2 mm from its main bone Waist, worst at frame 24 |
| S3 | run | - | hard_part_rigidity |  | 19.5 | <= 1 | mm | tool | belt_buckle bends (largest gap from its own best rigid motion); it strays 55.3 mm from its main bone Pelvis, worst at frame 24 |
| S3 | run | - | hard_part_rigidity |  | 13.2 | <= 1 | mm | tool | key_ring bends (largest gap from its own best rigid motion); it strays 24.3 mm from its main bone L_Thigh, worst at frame 24 |
| S3 | run | L | ankle_roll | 12-13 | -30.6 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 13 |
| S3 | run | L | half_frame_drift | 7-12 | 25.62 | <= 5 | mm | tool | read between keys; 25.6 mm at the keys |
| S3 | run | L | half_frame_drift | 26-29 | 36.55 | <= 5 | mm | tool | read between keys; 36.5 mm at the keys |
| S3 | run | L | half_frame_penetration | 7-8 | -17.32 | >= -3 | mm | tool | between keys (at frame 7.5, as an engine interpolates); at the keys themselves the deepest is -18.0 mm |
| S3 | run | L | shaft_squeeze_over_45 | 3-6, 10-13, 21-32 | 0.166 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (20 frames, largest 70 deg), worst at frame 12 (ankle 64 deg) |
| S3 | run | L | stance_fraction |  | 26.3 | 30-45 | % | tool | planted frames / all frames |
| S3 | run | L | toe_twist | 0-37 | 21.9 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 5, roll 22 deg), worst at frame 12 |
| S3 | run | R | half_frame_drift | 17-18 | 11.12 | <= 5 | mm | tool | read between keys; 11.1 mm at the keys |
| S3 | run | R | half_frame_drift | 36-37, 1 | 6.61 | <= 5 | mm | tool | read between keys; 6.6 mm at the keys |
| S3 | run | R | half_frame_penetration | 18-19 | -31.12 | >= -3 | mm | tool | between keys (at frame 18.5, as an engine interpolates); at the keys themselves the deepest is -30.1 mm |
| S3 | run | R | shaft_squeeze_over_45 | 0-3, 13, 18-22, 31-37 | 0.113 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (17 frames, largest 66 deg), worst at frame 2 (ankle 64 deg) |
| S3 | run | R | stance_fraction |  | 15.8 | 30-45 | % | tool | planted frames / all frames |
| S3 | run | R | toe_twist | 0-3, 6-22, 25-37 | 14.7 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -5, roll -15 deg), worst at frame 33 |
| S3 | turn | - | cloth_drift | 60 | 9.63 | <= 5 | mm | tool | cloth (jacket) slides 9.63 mm (p95 9.63) against strap_ring, which rides Spine01; worst at frame 60 |
| S3 | turn | - | cloth_drift | 54 | 20.19 | <= 5 | mm | tool | cloth (L_sock) slides 20.19 mm (p95 19.21) against L_boot, which rides the boot's own skinning; worst at frame 54 |
| S3 | turn | - | cloth_drift | 52 | 17.35 | <= 5 | mm | tool | cloth (R_sock) slides 17.35 mm (p95 17.23) against R_boot, which rides the boot's own skinning; worst at frame 52 |
| S3 | turn | - | hard_part_rigidity |  | 42.5 | <= 1 | mm | tool | bag bends (largest gap from its own best rigid motion); it strays 53.1 mm from its main bone R_Thigh, worst at frame 41 |
| S3 | turn | - | hard_part_rigidity |  | 5.1 | <= 1 | mm | tool | strap_ring bends (largest gap from its own best rigid motion); it strays 11.6 mm from its main bone Spine01, worst at frame 60 |
| S3 | turn | - | hard_part_rigidity |  | 19.9 | <= 1 | mm | tool | toggles#1 bends (largest gap from its own best rigid motion); it strays 38.3 mm from its main bone Waist, worst at frame 58 |
| S3 | turn | - | hard_part_rigidity |  | 1.7 | <= 1 | mm | tool | toggles#2 bends (largest gap from its own best rigid motion); it strays 26.8 mm from its main bone Waist, worst at frame 57 |
| S3 | turn | - | hard_part_rigidity |  | 3.0 | <= 1 | mm | tool | toggles#3 bends (largest gap from its own best rigid motion); it strays 16.9 mm from its main bone Waist, worst at frame 57 |
| S3 | turn | - | hard_part_rigidity |  | 26.0 | <= 1 | mm | tool | belt_buckle bends (largest gap from its own best rigid motion); it strays 46.3 mm from its main bone Pelvis, worst at frame 5 |
| S3 | turn | - | hard_part_rigidity |  | 14.2 | <= 1 | mm | tool | key_ring bends (largest gap from its own best rigid motion); it strays 23.0 mm from its main bone L_Thigh, worst at frame 5 |
| S3 | turn | L | half_frame_drift | 0-34 | 54.86 | <= 5 | mm | tool | read between keys; 54.9 mm at the keys |
| S3 | turn | L | half_frame_drift | 59-115 | 80.91 | <= 5 | mm | tool | read between keys; 80.9 mm at the keys |
| S3 | turn | L | half_frame_penetration | 59-60 | -25.94 | >= -3 | mm | tool | between keys (at frame 59.5, as an engine interpolates); at the keys themselves the deepest is -25.9 mm |
| S3 | turn | L | pop | 34 | 5.4 | <= 5 (6x the clip's median, at least 5) | m/s2 | tool | foot path jolt at a lift: the clip's median is 0.7 m/s2 (its feet are mostly still), so the limit is the floor of 5 |
| S3 | turn | L | pop | 57 | 28.0 | <= 5 (6x the clip's median, at least 5) | m/s2 | tool | foot path jolt at a plant: the clip's median is 0.7 m/s2 (its feet are mostly still), so the limit is the floor of 5 |
| S3 | turn | L | shaft_squeeze | 41, 47, 52, 86-88, 97 | 0.34 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 52 (ankle 45 deg) |
| S3 | turn | L | shaft_squeeze_over_45 | 42-46, 53-57, 60-85, 98-102 | 0.136 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (41 frames, largest 62 deg), worst at frame 55 (ankle 62 deg) |
| S3 | turn | L | toe_twist | 0-115 | 31.3 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 26, roll 31 deg), worst at frame 53 |
| S3 | turn | R | ankle_roll | 27-32, 82-89, 95-101 | 26.0 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 85 |
| S3 | turn | R | half_frame_drift | 0-33 | 56.7 | <= 5 | mm | tool | read between keys; 56.7 mm at the keys |
| S3 | turn | R | half_frame_drift | 59-115 | 60.86 | <= 5 | mm | tool | read between keys; 60.9 mm at the keys |
| S3 | turn | R | half_frame_penetration | 4-5 | -24.53 | >= -3 | mm | tool | between keys (at frame 4.5, as an engine interpolates); at the keys themselves the deepest is -24.5 mm |
| S3 | turn | R | pop | 35 | 11.8 | <= 5 (6x the clip's median, at least 5) | m/s2 | tool | foot path jolt at a lift: the clip's median is 0.7 m/s2 (its feet are mostly still), so the limit is the floor of 5 |
| S3 | turn | R | pop | 58 | 10.2 | <= 5 (6x the clip's median, at least 5) | m/s2 | tool | foot path jolt at a plant: the clip's median is 0.7 m/s2 (its feet are mostly still), so the limit is the floor of 5 |
| S3 | turn | R | shaft_squeeze | 39 | 0.364 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 39 (ankle 45 deg) |
| S3 | turn | R | shaft_squeeze_over_45 | 3-33, 40-48, 54-110 | 0.253 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (97 frames, largest 59 deg), worst at frame 43 (ankle 54 deg) |
| S3 | turn | R | toe_twist | 0-115 | 22.6 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -10, roll -23 deg), worst at frame 52 |
| S3 | walk | - | cloth_drift | 7 | 5.79 | <= 5 | mm | tool | cloth (jacket) slides 5.79 mm (p95 5.79) against strap_ring, which rides Spine01; worst at frame 7 |
| S3 | walk | - | cloth_drift | 5 | 14.54 | <= 5 | mm | tool | cloth (L_sock) slides 14.54 mm (p95 13.69) against L_boot, which rides the boot's own skinning; worst at frame 5 |
| S3 | walk | - | cloth_drift | 23 | 12.75 | <= 5 | mm | tool | cloth (R_sock) slides 12.75 mm (p95 12.7) against R_boot, which rides the boot's own skinning; worst at frame 23 |
| S3 | walk | - | hard_part_rigidity |  | 18.2 | <= 1 | mm | tool | bag bends (largest gap from its own best rigid motion); it strays 21.2 mm from its main bone R_Thigh, worst at frame 26 |
| S3 | walk | - | hard_part_rigidity |  | 3.0 | <= 1 | mm | tool | strap_ring bends (largest gap from its own best rigid motion); it strays 4.7 mm from its main bone Spine01, worst at frame 7 |
| S3 | walk | - | hard_part_rigidity |  | 11.9 | <= 1 | mm | tool | toggles#1 bends (largest gap from its own best rigid motion); it strays 18.2 mm from its main bone Waist, worst at frame 9 |
| S3 | walk | - | hard_part_rigidity |  | 2.0 | <= 1 | mm | tool | toggles#3 bends (largest gap from its own best rigid motion); it strays 8.5 mm from its main bone Waist, worst at frame 9 |
| S3 | walk | - | hard_part_rigidity |  | 10.4 | <= 1 | mm | tool | belt_buckle bends (largest gap from its own best rigid motion); it strays 20.7 mm from its main bone Pelvis, worst at frame 9 |
| S3 | walk | - | hard_part_rigidity |  | 7.8 | <= 1 | mm | tool | key_ring bends (largest gap from its own best rigid motion); it strays 10.9 mm from its main bone L_Thigh, worst at frame 9 |
| S3 | walk | L | half_frame_drift | 1-9 | 17.12 | <= 5 | mm | tool | read between keys; 17.1 mm at the keys |
| S3 | walk | L | half_frame_drift | 26-43 | 59.04 | <= 5 | mm | tool | read between keys; 59.0 mm at the keys |
| S3 | walk | L | half_frame_drift | 60-70 | 26.95 | <= 5 | mm | tool | read between keys; 26.9 mm at the keys |
| S3 | walk | L | half_frame_penetration | 4-5 | -24.13 | >= -3 | mm | tool | between keys (at frame 4.5, as an engine interpolates); at the keys themselves the deepest is -24.0 mm |
| S3 | walk | L | knee_pop | 24, 57-58 | 7706.0 | <= 6000 | deg/s2 | tool | the knee snaps straight: bend 21.8 -> 7.4 -> 1.5 deg on frames 56-58 (straightening at 433 deg/s, then at 177 deg/s) |
| S3 | walk | L | swing_ankle | 46-53 | 31.1 | within +-15 | deg | tool | pulled up |
| S3 | walk | L | toe_twist | 0-70 | 16.2 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 6, roll 16 deg), worst at frame 66 |
| S3 | walk | R | half_frame_drift | 9-27 | 50.75 | <= 5 | mm | tool | read between keys; 50.8 mm at the keys |
| S3 | walk | R | half_frame_drift | 46-62 | 24.1 | <= 5 | mm | tool | read between keys; 24.1 mm at the keys |
| S3 | walk | R | half_frame_penetration | 22-23 | -23.55 | >= -3 | mm | tool | between keys (at frame 22.5, as an engine interpolates); at the keys themselves the deepest is -23.5 mm |
| S3 | walk | R | knee_pop | 6, 27, 41 | 9749.0 | <= 6000 | deg/s2 | tool | the knee snaps straight: bend 17.1 -> 5.2 -> 4.2 deg on frames 40-42 (straightening at 356 deg/s, then at 31 deg/s) |
| S3 | walk | R | swing_ankle | 66-70, 1-5 | 33.1 | within +-15 | deg | tool | pulled up |
| S3 | walk | R | swing_boot_clearance | 66-70, 1-5 | -4.0 | >= 0 | mm | tool | some part of the boot touches the floor in mid-swing |
| S3 | walk | R | toe_twist | 0-70 | 17.1 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -5, roll -17 deg), worst at frame 40 |
