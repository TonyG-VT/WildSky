# Spec failures

679 failures: 248 S1, 73 S2, 358 S3 (severity is the tool's suggestion; source 'tool' = a limit the tool picked where the spec gives no number).

| sev | action | foot | rule | frames | value | limit | unit | source | note |
|---|---|---|---|---|---|---|---|---|---|
| S1 | chalk_cross | L | ball_touch | 0-125 | 27.0 | -3 to +5 | mm | spec | 126 of 126 must-be-flat frames; median +27.0 |
| S1 | chalk_cross | L | boot_rigidity | 0-125 | 11.0 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 93 |
| S1 | chalk_cross | L | heel_touch | 0-125 | -16.1 | -3 to +5 | mm | spec | 126 of 126 must-be-flat frames; median -15.8 |
| S1 | chalk_cross | L | penetration | 0-125 | -16.1 | >= -3 | mm | spec | deepest at frame 0 (heel) |
| S1 | chalk_cross | L | sole_pitch | 0-125 | 24.5 | -3 to +3 | deg | spec | 126 of 126 must-be-flat frames; median +24.4 |
| S1 | chalk_cross | L | sole_roll | 0-125 | -11.6 | -3 to +3 | deg | spec | 126 of 126 must-be-flat frames; median -11.6 |
| S1 | chalk_cross | L | toe_flat | 0-125 | -25.1 | -3 to +3 | deg | spec | 126 of 126 must-be-flat frames; median -25.1 |
| S1 | chalk_mark | L | ball_touch | 0-120 | 27.0 | -3 to +5 | mm | spec | 121 of 121 must-be-flat frames; median +27.0 |
| S1 | chalk_mark | L | boot_rigidity | 0-120 | 11.0 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 6 |
| S1 | chalk_mark | L | heel_touch | 0-120 | -16.1 | -3 to +5 | mm | spec | 121 of 121 must-be-flat frames; median -15.8 |
| S1 | chalk_mark | L | penetration | 0-120 | -16.1 | >= -3 | mm | spec | deepest at frame 0 (heel) |
| S1 | chalk_mark | L | sole_pitch | 0-120 | 24.5 | -3 to +3 | deg | spec | 121 of 121 must-be-flat frames; median +24.4 |
| S1 | chalk_mark | L | sole_roll | 0-120 | -11.6 | -3 to +3 | deg | spec | 121 of 121 must-be-flat frames; median -11.6 |
| S1 | chalk_mark | L | toe_flat | 0-120 | -25.1 | -3 to +3 | deg | spec | 121 of 121 must-be-flat frames; median -25.1 |
| S1 | chalk_write | L | ball_touch | 0-180 | 27.0 | -3 to +5 | mm | spec | 181 of 181 must-be-flat frames; median +27.0 |
| S1 | chalk_write | L | boot_rigidity | 0-180 | 11.0 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 175 |
| S1 | chalk_write | L | heel_touch | 0-180 | -16.1 | -3 to +5 | mm | spec | 181 of 181 must-be-flat frames; median -15.8 |
| S1 | chalk_write | L | penetration | 0-180 | -16.1 | >= -3 | mm | spec | deepest at frame 0 (heel) |
| S1 | chalk_write | L | sole_pitch | 0-180 | 24.5 | -3 to +3 | deg | spec | 181 of 181 must-be-flat frames; median +24.4 |
| S1 | chalk_write | L | sole_roll | 0-180 | -11.6 | -3 to +3 | deg | spec | 181 of 181 must-be-flat frames; median -11.6 |
| S1 | chalk_write | L | toe_flat | 0-180 | -25.1 | -3 to +3 | deg | spec | 181 of 181 must-be-flat frames; median -25.1 |
| S1 | cheer | L | ball_touch | 0-362 | -19.2 | -3 to +5 | mm | spec | 363 of 363 must-be-flat frames; median -15.4 |
| S1 | cheer | L | boot_rigidity | 0-362 | 6.6 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 214 |
| S1 | cheer | L | knee_foot | 0-362 | -34.7 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -34 deg |
| S1 | cheer | L | penetration | 0-362 | -20.4 | >= -3 | mm | spec | deepest at frame 216 (crease) |
| S1 | cheer | L | skating | 0-362 | 80.6 | <= 5 | mm | spec | worst at frame 285, sideways 75.3 mm; most in frames 267-309 (133.4 mm of travel, lowest point -20.1 to -15.4 mm) |
| S1 | cheer | L | sole_pitch | 0-362 | -14.5 | -3 to +3 | deg | spec | 363 of 363 must-be-flat frames; median -10.1 |
| S1 | cheer | L | toe_flat | 0-362 | 15.2 | -3 to +3 | deg | spec | 363 of 363 must-be-flat frames; median +10.8 |
| S1 | cheer | R | ball_touch | 0-362 | -20.4 | -3 to +5 | mm | spec | 363 of 363 must-be-flat frames; median -15.8 |
| S1 | cheer | R | boot_rigidity | 0-362 | 7.1 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 361 |
| S1 | cheer | R | penetration | 0-362 | -22.4 | >= -3 | mm | spec | deepest at frame 306 (toe) |
| S1 | cheer | R | skating | 0-362 | 69.4 | <= 5 | mm | spec | worst at frame 285, sideways 67.6 mm; most in frames 273-309 (107.0 mm of travel, lowest point -22.4 to -15.5 mm) |
| S1 | cheer | R | sole_pitch | 0-362 | -16.8 | -3 to +3 | deg | spec | 363 of 363 must-be-flat frames; median -11.8 |
| S1 | cheer | R | toe_flat | 0-362 | 17.0 | -3 to +3 | deg | spec | 363 of 363 must-be-flat frames; median +12.1 |
| S1 | clap | L | ball_touch | 0-410 | -13.8 | -3 to +5 | mm | spec | 411 of 411 must-be-flat frames; median -13.6 |
| S1 | clap | L | knee_foot | 0-410 | -30.3 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot |
| S1 | clap | L | penetration | 0-410 | -15.0 | >= -3 | mm | spec | deepest at frame 114 (toe) |
| S1 | clap | R | ball_touch | 0-410 | -10.1 | -3 to +5 | mm | spec | 411 of 411 must-be-flat frames; median -9.6 |
| S1 | clap | R | penetration | 0-410 | -10.6 | >= -3 | mm | spec | deepest at frame 11 (toe) |
| S1 | greet_01 | L | ball_touch | 28-29, 50-51, 63-64, 86-87, 99-100 | 46.7 | -3 to +5 | mm | spec | 10 of 10 must-be-flat frames; median +13.3 |
| S1 | greet_01 | L | boot_rigidity | 0-105 | 8.9 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 84 |
| S1 | greet_01 | L | floor_scrape | 0-14 | 346.3 | <= 5 | mm | spec | toe touching the floor (deepest -22.3 mm) while moving at up to 0.87 m/s against the still motion, at the clip's edge; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | L | floor_scrape | 22-23 | 119.5 | <= 5 | mm | spec | toe touching the floor (deepest 0.0 mm) while moving at up to 1.83 m/s against the still motion, in mid-swing; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | L | floor_scrape | 31-49 | 477.6 | <= 5 | mm | spec | toe touching the floor (deepest -22.3 mm) while moving at up to 0.9 m/s against the still motion, just before the plant at frame 50; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | L | floor_scrape | 56-59 | 223.6 | <= 5 | mm | spec | toe touching the floor (deepest -3.9 mm) while moving at up to 1.75 m/s against the still motion, in mid-swing; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | L | floor_scrape | 61-62 | 46.3 | <= 5 | mm | spec | heel touching the floor (deepest -4.7 mm) while moving at up to 0.91 m/s against the still motion, just before the plant at frame 63; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | L | floor_scrape | 65-85 | 501.2 | <= 5 | mm | spec | toe touching the floor (deepest -24.4 mm) while moving at up to 0.79 m/s against the still motion, just before the plant at frame 86; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | L | floor_scrape | 93-95 | 163.8 | <= 5 | mm | spec | toe touching the floor (deepest -0.8 mm) while moving at up to 1.68 m/s against the still motion, in mid-swing; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | L | floor_scrape | 97-98 | 64.9 | <= 5 | mm | spec | heel touching the floor (deepest -7.5 mm) while moving at up to 1.15 m/s against the still motion, just before the plant at frame 99; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | L | floor_scrape | 101-105 | 91.0 | <= 5 | mm | spec | ball touching the floor (deepest -14.4 mm) while moving at up to 0.77 m/s against the still motion, just after the lift at frame 100; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | L | heel_touch | 29, 50-51, 63-64, 86-87, 99-100 | 115.2 | -3 to +5 | mm | spec | 9 of 10 must-be-flat frames; median -3.2 |
| S1 | greet_01 | L | knee_foot | 0-14, 20-26, 35-51, 54-60, 69-85, 91-98 (+1 more) | -48.2 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -42 deg |
| S1 | greet_01 | L | penetration | 0-14, 29-50, 57, 62-85, 98-105 | -24.4 | >= -3 | mm | spec | deepest at frame 79 (toe) |
| S1 | greet_01 | L | sole_pitch | 28-29, 50-51, 63-64, 86-87, 99-100 | -49.8 | -3 to +3 | deg | spec | 10 of 10 must-be-flat frames; median +9.7 |
| S1 | greet_01 | L | sole_roll | 28-29, 50-51, 63-64, 86-87, 99-100 | 24.9 | -3 to +3 | deg | spec | 10 of 10 must-be-flat frames; median -13.8 |
| S1 | greet_01 | L | toe_flat | 28-29, 50-51, 63-64, 86-87, 99-100 | 18.0 | -3 to +3 | deg | spec | 10 of 10 must-be-flat frames; median +12.4 |
| S1 | greet_01 | R | ball_touch | 10, 81, 103-104 | 24.7 | -3 to +5 | mm | spec | 4 of 6 must-be-flat frames; median +7.1 |
| S1 | greet_01 | R | boot_rigidity | 0-105 | 7.8 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 66 |
| S1 | greet_01 | R | floor_scrape | 13-32 | 458.5 | <= 5 | mm | spec | toe touching the floor (deepest -22.7 mm) while moving at up to 0.78 m/s against the still motion, just after the lift at frame 12; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | R | floor_scrape | 44-68 | 540.1 | <= 5 | mm | spec | toe touching the floor (deepest -20.3 mm) while moving at up to 1.04 m/s against the still motion, in mid-swing; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | R | floor_scrape | 79-80 | 50.0 | <= 5 | mm | spec | heel touching the floor (deepest -7.3 mm) while moving at up to 0.91 m/s against the still motion, just before the plant at frame 81; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | R | floor_scrape | 83-102 | 432.4 | <= 5 | mm | spec | toe touching the floor (deepest -20.3 mm) while moving at up to 0.76 m/s against the still motion, just before the plant at frame 103; the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S1 | greet_01 | R | heel_touch | 10-11, 81-82, 103-104 | 86.8 | -3 to +5 | mm | spec | 6 of 6 must-be-flat frames; median -6.4 |
| S1 | greet_01 | R | knee_foot | 2-18, 39-44, 48-50, 66-67, 73-80, 83-87 (+1 more) | 36.5 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +40 deg |
| S1 | greet_01 | R | penetration | 10-31, 45-65, 67, 80-103 | -22.7 | >= -3 | mm | spec | deepest at frame 25 (toe) |
| S1 | greet_01 | R | sole_pitch | 10-11, 81-82, 103-104 | -43.9 | -3 to +3 | deg | spec | 6 of 6 must-be-flat frames; median +7.8 |
| S1 | greet_01 | R | sole_roll | 10-11, 81-82, 103-104 | -20.4 | -3 to +3 | deg | spec | 6 of 6 must-be-flat frames; median -16.9 |
| S1 | greet_01 | R | toe_flat | 10-11, 81-82, 103-104 | 23.0 | -3 to +3 | deg | spec | 6 of 6 must-be-flat frames; median +16.7 |
| S1 | idle | L | ball_touch | 1-353, 363-460 | 34.0 | -3 to +5 | mm | spec | 451 of 451 must-be-flat frames; median +26.5 |
| S1 | idle | L | boot_rigidity | 0-460 | 11.2 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 142 |
| S1 | idle | L | heel_touch | 1-243, 251-253, 263-268, 275-280, 332-353, 366-460 | -17.5 | -3 to +5 | mm | spec | 375 of 451 must-be-flat frames; median -16.2 |
| S1 | idle | L | knee_foot | 157-210, 234-374, 405-453 | -46.4 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -41 deg |
| S1 | idle | L | penetration | 0-243, 366-460 | -17.5 | >= -3 | mm | spec | deepest at frame 169 (heel) |
| S1 | idle | L | skating | 361-460, 1-355 | 140.3 | <= 5 | mm | spec | worst at frame 167, sideways 139.2 mm; most in frames 182-235 (153.9 mm of travel, lowest point -17.3 to -11.7 mm) |
| S1 | idle | L | sole_pitch | 1-353, 363-460 | 27.3 | -3 to +3 | deg | spec | 451 of 451 must-be-flat frames; median +24.4 |
| S1 | idle | L | sole_roll | 1-230, 252-348, 373-460 | -12.5 | -3 to +3 | deg | spec | 415 of 451 must-be-flat frames; median -11.7 |
| S1 | idle | L | toe_flat | 1-353, 363-460 | -26.0 | -3 to +3 | deg | spec | 451 of 451 must-be-flat frames; median -24.8 |
| S1 | idle | R | ball_touch | 4-21, 34-126, 133-457 | 41.4 | -3 to +5 | mm | spec | 436 of 436 must-be-flat frames; median +23.4 |
| S1 | idle | R | boot_rigidity | 0-460 | 9.4 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 391 |
| S1 | idle | R | heel_touch | 4-21, 34-126, 140-179, 189-430, 435-457 | -17.8 | -3 to +5 | mm | spec | 416 of 436 must-be-flat frames; median -12.3 |
| S1 | idle | R | penetration | 140-179, 189-430 | -17.8 | >= -3 | mm | spec | deepest at frame 390 (heel) |
| S1 | idle | R | skating | 32-128 | 22.6 | <= 5 | mm | spec | worst at frame 128, sideways 6.2 mm |
| S1 | idle | R | skating | 131-459 | 130.2 | <= 5 | mm | spec | worst at frame 182, sideways 129.5 mm; most in frames 145-240 (326.6 mm of travel, lowest point -17.5 to 0.5 mm) |
| S1 | idle | R | sole_pitch | 4-21, 34-126, 133-457 | 27.7 | -3 to +3 | deg | spec | 436 of 436 must-be-flat frames; median +24.8 |
| S1 | idle | R | sole_roll | 4-21, 34-126, 133-178, 184-429, 437-457 | -13.3 | -3 to +3 | deg | spec | 424 of 436 must-be-flat frames; median -8.7 |
| S1 | idle | R | toe_flat | 4-21, 34-126, 133-457 | -27.1 | -3 to +3 | deg | spec | 436 of 436 must-be-flat frames; median -23.9 |
| S1 | jump | L | ball_touch | 42 | 20.5 | -3 to +5 | mm | spec | 1 of 1 must-be-flat frames; median +20.5 |
| S1 | jump | L | boot_rigidity | 0-66 | 16.1 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 4 |
| S1 | jump | L | floor_scrape | 0-2 | 56.5 | <= 5 | mm | spec | heel touching the floor (deepest -19.0 mm) while moving at up to 0.92 m/s against the still motion, at the clip's edge |
| S1 | jump | L | floor_scrape | 13-16 | 65.6 | <= 5 | mm | spec | heel touching the floor (deepest -20.1 mm) while moving at up to 0.6 m/s against the still motion, just after the lift at frame 12 |
| S1 | jump | L | floor_scrape | 53-54 | 27.0 | <= 5 | mm | spec | heel touching the floor (deepest -20.7 mm) while moving at up to 0.42 m/s against the still motion, just before the plant at frame 55 |
| S1 | jump | L | heel_touch | 42 | -20.0 | -3 to +5 | mm | spec | 1 of 1 must-be-flat frames; median -20.0 |
| S1 | jump | L | knee_foot | 0-66 | -33.4 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -32 deg |
| S1 | jump | L | penetration | 0-1, 11-16, 28-31, 40-44, 53-57 | -21.2 | >= -3 | mm | spec | deepest at frame 41 (heel) |
| S1 | jump | L | sole_pitch | 42 | 23.1 | -3 to +3 | deg | spec | 1 of 1 must-be-flat frames; median +23.1 |
| S1 | jump | L | sole_roll | 42 | -13.3 | -3 to +3 | deg | spec | 1 of 1 must-be-flat frames; median -13.3 |
| S1 | jump | L | toe_flat | 42 | -23.3 | -3 to +3 | deg | spec | 1 of 1 must-be-flat frames; median -23.3 |
| S1 | jump | R | ball_touch | 42-43 | 19.5 | -3 to +5 | mm | spec | 2 of 2 must-be-flat frames; median +19.4 |
| S1 | jump | R | boot_rigidity | 0-66 | 15.1 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 47 |
| S1 | jump | R | floor_scrape | 0-2 | 60.0 | <= 5 | mm | spec | heel touching the floor (deepest -20.0 mm) while moving at up to 0.92 m/s against the still motion, at the clip's edge |
| S1 | jump | R | floor_scrape | 13-14 | 26.0 | <= 5 | mm | spec | heel touching the floor (deepest -22.0 mm) while moving at up to 0.41 m/s against the still motion, just before the plant at frame 15 |
| S1 | jump | R | floor_scrape | 53-54 | 28.2 | <= 5 | mm | spec | heel touching the floor (deepest -21.9 mm) while moving at up to 0.43 m/s against the still motion, just before the plant at frame 55 |
| S1 | jump | R | heel_touch | 42-43 | -21.4 | -3 to +5 | mm | spec | 2 of 2 must-be-flat frames; median -21.3 |
| S1 | jump | R | penetration | 0-1, 12-16, 28-31, 40-44, 53-57, 66 | -22.4 | >= -3 | mm | spec | deepest at frame 41 (heel) |
| S1 | jump | R | sole_pitch | 42-43 | 24.6 | -3 to +3 | deg | spec | 2 of 2 must-be-flat frames; median +24.6 |
| S1 | jump | R | sole_roll | 42-43 | -12.9 | -3 to +3 | deg | spec | 2 of 2 must-be-flat frames; median -12.9 |
| S1 | jump | R | toe_flat | 42-43 | -23.9 | -3 to +3 | deg | spec | 2 of 2 must-be-flat frames; median -23.9 |
| S1 | look_around | L | ball_touch | 0-467 | -20.5 | -3 to +5 | mm | spec | 468 of 468 must-be-flat frames; median -15.8 |
| S1 | look_around | L | boot_rigidity | 0-218, 230-467 | 7.7 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 69 |
| S1 | look_around | L | heel_touch | 0-44, 164-176, 214-222, 237, 298-300, 326-342 (+2 more) | 14.3 | -3 to +5 | mm | spec | 181 of 468 must-be-flat frames; median -1.8 |
| S1 | look_around | L | knee_foot | 0-63, 84-350, 369-467 | -32.8 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -22 deg |
| S1 | look_around | L | penetration | 0-467 | -22.1 | >= -3 | mm | spec | deepest at frame 455 (toe) |
| S1 | look_around | L | skating | 0-467 | 135.3 | <= 5 | mm | spec | worst at frame 234, sideways 131.4 mm; most in frames 200-244 (200.5 mm of travel, lowest point -20.2 to -6.8 mm) |
| S1 | look_around | L | sole_pitch | 0-467 | -14.1 | -3 to +3 | deg | spec | 468 of 468 must-be-flat frames; median -10.8 |
| S1 | look_around | L | toe_flat | 0-467 | 16.1 | -3 to +3 | deg | spec | 468 of 468 must-be-flat frames; median +11.6 |
| S1 | look_around | R | ball_touch | 0-196, 206-379, 386-467 | -18.1 | -3 to +5 | mm | spec | 453 of 462 must-be-flat frames; median -11.3 |
| S1 | look_around | R | floor_scrape | 382-383 | 25.1 | <= 5 | mm | spec | toe touching the floor (deepest -7.3 mm) while moving at up to 0.4 m/s against the still motion, just before the plant at frame 384 |
| S1 | look_around | R | heel_touch | 0-185, 208-226, 319-329, 341-362, 374-379, 386-467 | -16.1 | -3 to +5 | mm | spec | 326 of 462 must-be-flat frames; median -7.9 |
| S1 | look_around | R | penetration | 0-196, 206-467 | -18.1 | >= -3 | mm | spec | deepest at frame 64 (ball) |
| S1 | look_around | R | skating | 0-381 | 155.4 | <= 5 | mm | spec | worst at frame 243, sideways 71.9 mm; most in frames 194-232 (176.8 mm of travel, lowest point -12.9 to -1.5 mm) |
| S1 | look_around | R | skating | 384-467 | 40.5 | <= 5 | mm | spec | worst at frame 456, sideways 15.7 mm; most in frames 384-388 (24.8 mm of travel, lowest point -13.1 to -9.6 mm) |
| S1 | look_around | R | sole_pitch | 56-88, 128-136, 212-379 | -10.5 | -3 to +3 | deg | spec | 210 of 462 must-be-flat frames; median -2.7 |
| S1 | run | L | ball_touch | 9, 27-28 | 35.7 | -3 to +5 | mm | spec | 3 of 3 must-be-flat frames; median +35.6 |
| S1 | run | L | boot_rigidity | 0-37 | 12.6 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 17 |
| S1 | run | L | floor_scrape | 6 | 53.6 | <= 5 | mm | spec | heel touching the floor (deepest -1.6 mm) while moving at up to 1.61 m/s against the steady motion, just before the plant at frame 7 |
| S1 | run | L | knee_foot | 2-16, 20-34 | -35.8 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -28 deg |
| S1 | run | L | land_pitch | 26 | 30.3 | +0 to +12 | deg | spec | first planted frame; lowest point at the heel |
| S1 | run | L | never_flat | 7-12 | 13.7 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | run | L | never_flat | 26-29 | 21.9 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | run | L | penetration | 7-11, 26-27 | -13.5 | >= -3 | mm | spec | deepest at frame 8 (heel) |
| S1 | run | L | pushoff_toe | 10-12 | -20.7 | 25 to 45 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | run | L | pushoff_toe | 29 | -19.3 | 25 to 45 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | run | L | skating | 7-12 | 21.7 | <= 5 | mm | spec | worst at frame 10, sideways 8.0 mm, against steady motion at 1.688 m/s (fitted); 15.8 mm against its own steady motion at 1.593 m/s; most in frames 7-12 (32.1 mm of travel, lowest point -13.5 to -1.1 mm) |
| S1 | run | L | skating | 26-29 | 31.7 | <= 5 | mm | spec | worst at frame 29, sideways 7.5 mm, against steady motion at 1.688 m/s (fitted); 11.6 mm against its own steady motion at 1.996 m/s; most in frames 27-29 (33.0 mm of travel, lowest point -6.6 to 9.7 mm) |
| S1 | run | L | sole_pitch | 9, 27-28 | 24.8 | -3 to +3 | deg | spec | 3 of 3 must-be-flat frames; median +19.0 |
| S1 | run | L | sole_roll | 9, 27-28 | -17.4 | -3 to +3 | deg | spec | 3 of 3 must-be-flat frames; median -11.8 |
| S1 | run | L | swing_ankle | 15-23 | 49.0 | within +-15 | deg | tool | pulled up |
| S1 | run | L | swing_ankle | 32-37, 1-3 | 53.5 | within +-15 | deg | tool | pulled up |
| S1 | run | L | toe_flat | 9, 27-28 | -22.8 | -3 to +3 | deg | spec | 3 of 3 must-be-flat frames; median -22.3 |
| S1 | run | R | ball_touch | 17, 37 | 34.5 | -3 to +5 | mm | spec | 2 of 2 must-be-flat frames; median +24.2 |
| S1 | run | R | boot_rigidity | 0-37 | 8.0 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 33 |
| S1 | run | R | floor_scrape | 2 | 39.9 | <= 5 | mm | spec | heel touching the floor (deepest -15.5 mm) while moving at up to 1.2 m/s against the steady motion, just after the lift at frame 1 |
| S1 | run | R | floor_scrape | 19-21 | 77.0 | <= 5 | mm | spec | heel touching the floor (deepest -21.9 mm) while moving at up to 0.88 m/s against the steady motion, just after the lift at frame 18 |
| S1 | run | R | floor_scrape | 35 | 36.0 | <= 5 | mm | spec | heel touching the floor (deepest 1.9 mm) while moving at up to 1.08 m/s against the steady motion, just before the plant at frame 36 |
| S1 | run | R | heel_touch | 17, 37 | -24.2 | -3 to +5 | mm | spec | 2 of 2 must-be-flat frames; median -16.9 |
| S1 | run | R | knee_foot | 0-4, 12-14, 18-23, 31-37 | 30.3 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +34 deg |
| S1 | run | R | land_pitch | 17 | 27.6 | +0 to +12 | deg | spec | first planted frame; lowest point at the heel |
| S1 | run | R | never_flat | 17-18 | 27.6 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | run | R | never_flat | 36-37, 1 | 23.0 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | run | R | penetration | 0-2, 17-21, 36-37 | -24.6 | >= -3 | mm | spec | deepest at frame 18 (heel) |
| S1 | run | R | pushoff_toe | 17-18 | -13.4 | 25 to 45 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | run | R | pushoff_toe | 37, 1 | -16.8 | 25 to 45 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | run | R | sole_pitch | 17, 37 | 27.6 | -3 to +3 | deg | spec | 2 of 2 must-be-flat frames; median +25.3 |
| S1 | run | R | sole_roll | 17, 37 | -16.4 | -3 to +3 | deg | spec | 2 of 2 must-be-flat frames; median -14.9 |
| S1 | run | R | swing_ankle | 6-13 | 41.0 | within +-15 | deg | tool | pulled up |
| S1 | run | R | swing_ankle | 24-32 | 52.6 | within +-15 | deg | tool | pulled up |
| S1 | run | R | toe_flat | 17, 37 | -16.9 | -3 to +3 | deg | spec | 2 of 2 must-be-flat frames; median -15.1 |
| S1 | standing_relax | L | ball_touch | 0-527 | -15.7 | -3 to +5 | mm | spec | 528 of 528 must-be-flat frames; median -12.3 |
| S1 | standing_relax | L | heel_touch | 0-122, 132-152, 174-422, 455-527 | -11.1 | -3 to +5 | mm | spec | 466 of 528 must-be-flat frames; median -7.1 |
| S1 | standing_relax | L | knee_foot | 0-527 | -34.4 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot |
| S1 | standing_relax | L | penetration | 0-527 | -15.7 | >= -3 | mm | spec | deepest at frame 409 (ball) |
| S1 | standing_relax | L | skating | 0-527 | 148.2 | <= 5 | mm | spec | worst at frame 375, sideways 146.9 mm; most in frames 408-452 (132.3 mm of travel, lowest point -15.7 to -12.2 mm) |
| S1 | standing_relax | L | sole_pitch | 33-37, 59-479 | -11.4 | -3 to +3 | deg | spec | 426 of 528 must-be-flat frames; median -4.4 |
| S1 | standing_relax | R | ball_touch | 0-527 | -19.0 | -3 to +5 | mm | spec | 528 of 528 must-be-flat frames; median -12.4 |
| S1 | standing_relax | R | heel_touch | 0-170, 198-527 | -11.6 | -3 to +5 | mm | spec | 501 of 528 must-be-flat frames; median -6.3 |
| S1 | standing_relax | R | penetration | 0-527 | -19.2 | >= -3 | mm | spec | deepest at frame 136 (toe) |
| S1 | standing_relax | R | skating | 0-527 | 128.8 | <= 5 | mm | spec | worst at frame 379, sideways 127.6 mm; most in frames 406-453 (125.7 mm of travel, lowest point -16.1 to -9.3 mm) |
| S1 | turn | L | ball_touch | 0-32, 61-115 | 21.3 | -3 to +5 | mm | spec | 88 of 88 must-be-flat frames; median +19.8 |
| S1 | turn | L | boot_rigidity | 0-115 | 18.4 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 53 |
| S1 | turn | L | floor_scrape | 35-43 | 263.1 | <= 5 | mm | spec | heel touching the floor (deepest -19.3 mm) while moving at up to 1.23 m/s against the still motion, just after the lift at frame 34 |
| S1 | turn | L | floor_scrape | 54-58 | 237.8 | <= 5 | mm | spec | heel touching the floor (deepest -22.1 mm) while moving at up to 2.3 m/s against the still motion, just before the plant at frame 59 |
| S1 | turn | L | heel_touch | 0-32, 61-115 | -22.5 | -3 to +5 | mm | spec | 88 of 88 must-be-flat frames; median -20.8 |
| S1 | turn | L | knee_foot | 0, 16-114 | -63.5 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -59 deg |
| S1 | turn | L | penetration | 0-43, 55-115 | -22.9 | >= -3 | mm | spec | deepest at frame 59 (heel) |
| S1 | turn | L | skating | 0-34 | 44.5 | <= 5 | mm | spec | worst at frame 32, sideways 36.2 mm; most in frames 23-34 (33.9 mm of travel, lowest point -20.4 to -19.4 mm) |
| S1 | turn | L | skating | 59-115 | 66.0 | <= 5 | mm | spec | worst at frame 103, sideways 23.1 mm; most in frames 59-83 (74.6 mm of travel, lowest point -22.9 to -20.3 mm) |
| S1 | turn | L | sole_pitch | 0-32, 61-115 | 23.3 | -3 to +3 | deg | spec | 88 of 88 must-be-flat frames; median +23.1 |
| S1 | turn | L | sole_roll | 0-32, 61-115 | -14.0 | -3 to +3 | deg | spec | 88 of 88 must-be-flat frames; median -13.0 |
| S1 | turn | L | toe_flat | 0-32, 61-115 | -21.9 | -3 to +3 | deg | spec | 88 of 88 must-be-flat frames; median -21.7 |
| S1 | turn | R | ball_touch | 0-32, 61-115 | 20.8 | -3 to +5 | mm | spec | 88 of 88 must-be-flat frames; median +19.7 |
| S1 | turn | R | boot_rigidity | 0-115 | 11.4 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 52 |
| S1 | turn | R | floor_scrape | 35-58 | 924.8 | <= 5 | mm | spec | heel touching the floor (deepest -22.3 mm) while moving at up to 1.43 m/s against the still motion, just before the plant at frame 59 |
| S1 | turn | R | heel_touch | 0-32, 61-115 | -21.9 | -3 to +5 | mm | spec | 88 of 88 must-be-flat frames; median -20.7 |
| S1 | turn | R | knee_foot | 26-33, 37-46, 89-99 | 31.9 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +35 deg |
| S1 | turn | R | penetration | 0-115 | -22.3 | >= -3 | mm | spec | deepest at frame 44 (heel) |
| S1 | turn | R | skating | 0-34 | 44.7 | <= 5 | mm | spec | worst at frame 32, sideways 38.5 mm; most in frames 23-34 (36.9 mm of travel, lowest point -20.8 to -18.0 mm) |
| S1 | turn | R | skating | 59-115 | 47.8 | <= 5 | mm | spec | worst at frame 104, sideways 25.8 mm; most in frames 59-84 (65.8 mm of travel, lowest point -21.3 to -19.1 mm) |
| S1 | turn | R | sole_pitch | 0-32, 61-115 | 24.6 | -3 to +3 | deg | spec | 88 of 88 must-be-flat frames; median +24.5 |
| S1 | turn | R | sole_roll | 0-32, 61-115 | -12.7 | -3 to +3 | deg | spec | 88 of 88 must-be-flat frames; median -12.7 |
| S1 | turn | R | toe_flat | 0-32, 61-115 | -23.0 | -3 to +3 | deg | spec | 88 of 88 must-be-flat frames; median -22.9 |
| S1 | victory_celebration | L | boot_rigidity | 0-170 | 15.0 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 17 |
| S1 | victory_celebration | L | heel_touch | 0-170 | 31.0 | -3 to +5 | mm | spec | 171 of 171 must-be-flat frames; median +21.2 |
| S1 | victory_celebration | L | knee_foot | 0-170 | -37.5 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -29 deg |
| S1 | victory_celebration | L | penetration | 0-170 | -10.7 | >= -3 | mm | spec | deepest at frame 19 (crease) |
| S1 | victory_celebration | L | skating | 0-170 | 30.5 | <= 5 | mm | spec | worst at frame 70, sideways 10.6 mm; most in frames 6-28 (77.3 mm of travel, lowest point -10.7 to -5.8 mm) |
| S1 | victory_celebration | L | sole_pitch | 0-170 | -25.5 | -3 to +3 | deg | spec | 171 of 171 must-be-flat frames; median -17.3 |
| S1 | victory_celebration | L | sole_roll | 0-170 | 10.9 | -3 to +3 | deg | spec | 171 of 171 must-be-flat frames; median +9.0 |
| S1 | victory_celebration | L | toe_flat | 0-170 | 38.8 | -3 to +3 | deg | spec | 171 of 171 must-be-flat frames; median +30.0 |
| S1 | victory_celebration | R | boot_rigidity | 0-170 | 13.8 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 17 |
| S1 | victory_celebration | R | heel_touch | 0-125, 145-170 | 33.3 | -3 to +5 | mm | spec | 152 of 152 must-be-flat frames; median +26.2 |
| S1 | victory_celebration | R | knee_foot | 0-170 | 32.8 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +34 deg |
| S1 | victory_celebration | R | penetration | 0-170 | -10.5 | >= -3 | mm | spec | deepest at frame 16 (crease) |
| S1 | victory_celebration | R | skating | 0-170 | 30.9 | <= 5 | mm | spec | worst at frame 91, sideways 9.4 mm; most in frames 7-27 (64.7 mm of travel, lowest point -10.5 to -5.1 mm) |
| S1 | victory_celebration | R | sole_pitch | 0-125, 145-170 | -27.9 | -3 to +3 | deg | spec | 152 of 152 must-be-flat frames; median -20.3 |
| S1 | victory_celebration | R | toe_flat | 0-125, 145-170 | 39.8 | -3 to +3 | deg | spec | 152 of 152 must-be-flat frames; median +32.3 |
| S1 | walk | L | ball_touch | 30-34, 65-70 | 27.8 | -3 to +5 | mm | spec | 11 of 11 must-be-flat frames; median +23.4 |
| S1 | walk | L | boot_rigidity | 0-70 | 10.0 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 66 |
| S1 | walk | L | floor_scrape | 21-25 | 235.8 | <= 5 | mm | spec | heel touching the floor (deepest -6.5 mm) while moving at up to 2.44 m/s against the steady motion, just before the plant at frame 26 |
| S1 | walk | L | floor_scrape | 56-59 | 194.8 | <= 5 | mm | spec | heel touching the floor (deepest -6.5 mm) while moving at up to 2.2 m/s against the steady motion, just before the plant at frame 60 |
| S1 | walk | L | heel_touch | 30-34, 65-70 | -17.9 | -3 to +5 | mm | spec | 11 of 11 must-be-flat frames; median -17.6 |
| S1 | walk | L | knee_foot | 0-5, 9-22, 27-39, 44-56, 61-70 | -37.5 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads -23 deg |
| S1 | walk | L | never_flat | 26-43 | 23.5 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | walk | L | never_flat | 60-70, 1-9 | 23.4 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | walk | L | penetration | 0-8, 21-23, 25-42, 57-70 | -18.6 | >= -3 | mm | spec | deepest at frame 63 (heel) |
| S1 | walk | L | pushoff_toe | 37-43 | -12.4 | 20 to 40 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | walk | L | pushoff_toe | 9 | -11.6 | 20 to 40 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | walk | L | skating | 26-43 | 47.8 | <= 5 | mm | spec | worst at frame 43, sideways 22.4 mm, against steady motion at 0.649 m/s (fitted); 20.4 mm against its own steady motion at 0.726 m/s; most in frames 26-37 (47.3 mm of travel, lowest point -17.9 to -6.7 mm) |
| S1 | walk | L | skating | 60-70, 1-9 | 28.8 | <= 5 | mm | spec | worst at frame 5, sideways 21.3 mm, against steady motion at 0.649 m/s (fitted); 24.7 mm against its own steady motion at 0.654 m/s; most in frames 60-9 (85.8 mm of travel, lowest point -18.6 to 8.7 mm) |
| S1 | walk | L | sole_pitch | 30-34, 65-70 | 26.4 | -3 to +3 | deg | spec | 11 of 11 must-be-flat frames; median +23.5 |
| S1 | walk | L | sole_roll | 30-34, 65-70 | -14.4 | -3 to +3 | deg | spec | 11 of 11 must-be-flat frames; median -13.5 |
| S1 | walk | L | strike_pitch | 26 | 46.0 | +10 to +20 | deg | spec | first planted frame; lowest point at the heel |
| S1 | walk | L | strike_pitch | 60 | 39.8 | +10 to +20 | deg | spec | first planted frame; lowest point at the heel |
| S1 | walk | L | toe_flat | 30-34, 65-70 | -21.5 | -3 to +3 | deg | spec | 11 of 11 must-be-flat frames; median -21.2 |
| S1 | walk | L | toes_on_floor | 37-43 | 34.7 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S1 | walk | L | toes_on_floor | 9 | 28.8 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S1 | walk | R | ball_touch | 13-18, 48-53 | 23.0 | -3 to +5 | mm | spec | 12 of 12 must-be-flat frames; median +22.5 |
| S1 | walk | R | boot_rigidity | 0-70 | 9.6 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 15 |
| S1 | walk | R | floor_scrape | 4-5 | 135.9 | <= 5 | mm | spec | heel touching the floor (deepest -4.1 mm) while moving at up to 2.24 m/s against the steady motion, in mid-swing |
| S1 | walk | R | floor_scrape | 39-40 | 138.6 | <= 5 | mm | spec | heel touching the floor (deepest -1.3 mm) while moving at up to 2.34 m/s against the steady motion, in mid-swing |
| S1 | walk | R | heel_touch | 13-18, 48-53 | -19.4 | -3 to +5 | mm | spec | 12 of 12 must-be-flat frames; median -18.5 |
| S1 | walk | R | never_flat | 8-27 | 25.0 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | walk | R | never_flat | 43-62 | 24.8 | flat (|pitch| <= 3, heel and ball touching) | deg | spec | the sole never lies flat in this stance (median pitch shown) |
| S1 | walk | R | penetration | 4, 9-26, 44-61 | -19.5 | >= -3 | mm | spec | deepest at frame 47 (heel) |
| S1 | walk | R | pushoff_toe | 27 | -13.9 | 20 to 40 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | walk | R | pushoff_toe | 62 | -13.9 | 20 to 40 | deg | spec | largest ToeBase bend from heel-off to toe-off |
| S1 | walk | R | skating | 8-27 | 47.8 | <= 5 | mm | spec | worst at frame 27, sideways 12.9 mm, against steady motion at 0.649 m/s (fitted); 25.5 mm against its own steady motion at 0.723 m/s; most in frames 8-19 (50.1 mm of travel, lowest point -19.4 to -0.9 mm) |
| S1 | walk | R | skating | 43-62 | 40.2 | <= 5 | mm | spec | worst at frame 47, sideways 11.7 mm, against steady motion at 0.649 m/s (fitted); 33.7 mm against its own steady motion at 0.7 m/s; most in frames 43-62 (92.8 mm of travel, lowest point -19.5 to 6.0 mm) |
| S1 | walk | R | sole_pitch | 13-18, 48-53 | 25.1 | -3 to +3 | deg | spec | 12 of 12 must-be-flat frames; median +24.9 |
| S1 | walk | R | sole_roll | 13-18, 48-53 | -13.2 | -3 to +3 | deg | spec | 12 of 12 must-be-flat frames; median -13.1 |
| S1 | walk | R | strike_pitch | 8 | 47.4 | +10 to +20 | deg | spec | first planted frame; lowest point at the heel |
| S1 | walk | R | strike_pitch | 43 | 48.0 | +10 to +20 | deg | spec | first planted frame; lowest point at the heel |
| S1 | walk | R | swing_ankle | 31-39 | 36.5 | within +-15 | deg | tool | pulled up |
| S1 | walk | R | toe_flat | 13-18, 48-53 | -24.4 | -3 to +3 | deg | spec | 12 of 12 must-be-flat frames; median -24.1 |
| S1 | walk | R | toes_on_floor | 27 | 25.3 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S1 | walk | R | toes_on_floor | 62 | 27.2 | <= 5 | mm | spec | the toes should stay on the floor while the heel rises (toe-off frame excluded) |
| S1 | wave_goodbye_01 | L | boot_rigidity | 0-197 | 5.9 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 163 |
| S1 | wave_goodbye_01 | L | floor_scrape | 0-197 | 49.5 | <= 5 | mm | spec | heel touching the floor (deepest -3.3 mm) while moving at up to 0.04 m/s against the still motion, at the clip's edge |
| S1 | wave_goodbye_01 | R | boot_rigidity | 0-197 | 5.3 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 60 |
| S2 | chalk_cross | L | knee_foot | 7-117 | -26.0 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot |
| S2 | chalk_cross | R | hover | 0-125 | 10.2 | <= +5 (standing on the floor) | mm | spec | the foot hangs 10.1 to 10.2 mm above the floor for 126 frames without stepping (0.1 mm of travel); a standing foot that isn't stepping should stand on the floor |
| S2 | chalk_cross | R | knee_foot | 0-125 | 29.8 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +33 deg |
| S2 | chalk_mark | L | knee_foot | 7-113 | -26.0 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot |
| S2 | chalk_mark | R | hover | 0-120 | 10.2 | <= +5 (standing on the floor) | mm | spec | the foot hangs 10.1 to 10.2 mm above the floor for 121 frames without stepping (0.1 mm of travel); a standing foot that isn't stepping should stand on the floor |
| S2 | chalk_mark | R | knee_foot | 0-120 | 29.8 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +33 deg |
| S2 | chalk_write | L | knee_foot | 8-171 | -26.0 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces -22 deg from the boot |
| S2 | chalk_write | R | hover | 0-180 | 10.2 | <= +5 (standing on the floor) | mm | spec | the foot hangs 10.1 to 10.2 mm above the floor for 181 frames without stepping (0.2 mm of travel); a standing foot that isn't stepping should stand on the floor |
| S2 | chalk_write | R | knee_foot | 0-180 | 29.8 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +33 deg |
| S2 | cheer | L | heel_touch | 2-3, 17-39, 97-109, 113, 299-302, 328-350 | -6.6 | -3 to +5 | mm | spec | 66 of 363 must-be-flat frames; median -1.1 |
| S2 | cheer | L | sole_roll | 0-55, 68-71, 73-75, 81-83, 93-165, 197-223 (+8 more) | 7.0 | -3 to +3 | deg | spec | 282 of 363 must-be-flat frames; median +3.9 |
| S2 | cheer | R | heel_touch | 0-5, 7-12, 126, 134-135, 315-319, 361-362 | 10.8 | -3 to +5 | mm | spec | 22 of 363 must-be-flat frames; median +0.8 |
| S2 | cheer | R | knee_foot | 0-40, 53-164, 181-185, 187-193, 212-214, 217-284 (+1 more) | 29.2 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +39 deg |
| S2 | cheer | R | sole_roll | 15-23, 27-30 | -3.9 | -3 to +3 | deg | spec | 13 of 363 must-be-flat frames; median -0.6 |
| S2 | clap | L | skating | 0-410 | 15.3 | <= 5 | mm | spec | worst at frame 171, sideways 12.6 mm |
| S2 | clap | L | sole_pitch | 0-410 | -9.9 | -3 to +3 | deg | spec | 411 of 411 must-be-flat frames; median -9.5 |
| S2 | clap | L | toe_flat | 0-410 | 10.2 | -3 to +3 | deg | spec | 411 of 411 must-be-flat frames; median +9.8 |
| S2 | clap | R | heel_touch | 0-410 | -4.4 | -3 to +5 | mm | spec | 411 of 411 must-be-flat frames; median -4.0 |
| S2 | clap | R | knee_foot | 0-410 | 29.5 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot |
| S2 | clap | R | skating | 0-410 | 15.2 | <= 5 | mm | spec | worst at frame 171, sideways 11.9 mm |
| S2 | clap | R | sole_pitch | 0-410 | -4.9 | -3 to +3 | deg | spec | 411 of 411 must-be-flat frames; median -4.4 |
| S2 | clap | R | sole_roll | 151-190 | -3.3 | -3 to +3 | deg | spec | 40 of 411 must-be-flat frames; median -2.8 |
| S2 | clap | R | toe_flat | 0-410 | 6.5 | -3 to +3 | deg | spec | 411 of 411 must-be-flat frames; median +5.9 |
| S2 | greet_01 | L | skating | 27-30 | 11.5 | <= 5 | mm | spec | worst at frame 28, sideways 9.5 mm; most in frames 27-30 (19.8 mm of travel, lowest point -8.8 to 0.9 mm); the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S2 | greet_01 | L | skating | 50-51 | 8.2 | <= 5 | mm | spec | worst at frame 51, sideways 1.8 mm; most in frames 50-51 (8.2 mm of travel, lowest point -6.7 to 3.0 mm); the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S2 | greet_01 | L | skating | 86-87 | 5.8 | <= 5 | mm | spec | worst at frame 87, sideways 4.5 mm; most in frames 86-87 (5.8 mm of travel, lowest point -2.6 to 5.9 mm); the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S2 | greet_01 | L | skating | 99-100 | 5.1 | <= 5 | mm | spec | worst at frame 100, sideways 3.6 mm; most in frames 99-100 (5.1 mm of travel, lowest point -10.0 to -9.3 mm); the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S2 | greet_01 | R | skating | 9-12 | 9.7 | <= 5 | mm | spec | worst at frame 12, sideways 8.3 mm; most in frames 9-12 (20.6 mm of travel, lowest point -12.1 to 0.1 mm); the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S2 | greet_01 | R | skating | 81-82 | 10.2 | <= 5 | mm | spec | worst at frame 82, sideways 2.5 mm; most in frames 81-82 (10.2 mm of travel, lowest point -10.7 to -9.5 mm); the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S2 | greet_01 | R | skating | 103-104 | 9.1 | <= 5 | mm | spec | worst at frame 104, sideways 4.6 mm; most in frames 103-104 (9.1 mm of travel, lowest point -6.1 to 1.0 mm); the clip moves like an in-place walk at 0.64 m/s (--class greet_01=walk judges it as one) |
| S2 | idle | R | hover | 24-31 | 10.0 | <= +5 (standing on the floor) | mm | spec | the foot hangs 10.0 to 10.1 mm above the floor for 8 frames without stepping (0.7 mm of travel); a standing foot that isn't stepping should stand on the floor |
| S2 | idle | R | knee_foot | 0-155, 185-191, 219-241, 344-408, 424-460 | 29.8 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +32 deg |
| S2 | jump | L | floor_scrape | 31 | 16.4 | <= 5 | mm | spec | heel touching the floor (deepest -9.1 mm) while moving at up to 0.49 m/s against the still motion, just after the lift at frame 30 |
| S2 | jump | L | skating | 11-12 | 9.8 | <= 5 | mm | spec | worst at frame 12, sideways 8.2 mm; most in frames 11-12 (9.8 mm of travel, lowest point -20.2 to -5.4 mm) |
| S2 | jump | L | skating | 28-30 | 7.8 | <= 5 | mm | spec | worst at frame 30, sideways 7.5 mm; most in frames 28-30 (10.5 mm of travel, lowest point -19.2 to -17.2 mm) |
| S2 | jump | L | skating | 40-44 | 19.3 | <= 5 | mm | spec | worst at frame 43, sideways 4.4 mm; most in frames 40-44 (25.9 mm of travel, lowest point -21.2 to -12.8 mm) |
| S2 | jump | L | skating | 55-57 | 10.1 | <= 5 | mm | spec | worst at frame 56, sideways 5.1 mm; most in frames 55-57 (18.9 mm of travel, lowest point -19.9 to -7.2 mm) |
| S2 | jump | R | knee_foot | 0-1, 7-38, 40-43, 52-66 | 26.9 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +28 deg |
| S2 | jump | R | skating | 11-12 | 7.9 | <= 5 | mm | spec | worst at frame 12, sideways 6.7 mm; most in frames 11-12 (7.9 mm of travel, lowest point -21.9 to -2.1 mm) |
| S2 | jump | R | skating | 15-16 | 7.2 | <= 5 | mm | spec | worst at frame 16, sideways 4.0 mm; most in frames 15-16 (7.2 mm of travel, lowest point -21.1 to -8.8 mm) |
| S2 | jump | R | skating | 28-31 | 12.9 | <= 5 | mm | spec | worst at frame 31, sideways 10.6 mm; most in frames 28-31 (22.2 mm of travel, lowest point -20.4 to -10.9 mm) |
| S2 | jump | R | skating | 40-45 | 19.3 | <= 5 | mm | spec | worst at frame 43, sideways 4.8 mm; most in frames 40-45 (33.5 mm of travel, lowest point -22.4 to 9.9 mm) |
| S2 | jump | R | skating | 55-57 | 11.0 | <= 5 | mm | spec | worst at frame 57, sideways 5.5 mm; most in frames 55-57 (13.0 mm of travel, lowest point -21.2 to -8.1 mm) |
| S2 | look_around | L | sole_roll | 0-35, 95-97, 140-184, 226-237, 334-348, 368-375 (+2 more) | 5.7 | -3 to +3 | deg | spec | 142 of 468 must-be-flat frames; median -2.3 |
| S2 | look_around | R | knee_foot | 65-70, 76-81, 239-244, 346-382 | 26.1 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +32 deg |
| S2 | look_around | R | planted_spin | 0-381 | 10.1 | <= 5 | mm | spec | the flat boot turns 5.4 deg on the floor (shown as the slide at its heel and toe) |
| S2 | look_around | R | sole_roll | 0-357, 374-379, 386-467 | -9.0 | -3 to +3 | deg | spec | 446 of 462 must-be-flat frames; median -7.1 |
| S2 | look_around | R | toe_flat | 8-26, 38-379, 386-393, 404-422 | 11.6 | -3 to +3 | deg | spec | 388 of 462 must-be-flat frames; median +7.2 |
| S2 | run | L | heel_touch | 9, 27 | -8.8 | -3 to +5 | mm | spec | 2 of 3 must-be-flat frames; median -6.6 |
| S2 | run | L | land_pitch | 7 | 20.5 | +0 to +12 | deg | spec | first planted frame; lowest point at the heel |
| S2 | run | L | toe_off_from_toe | 12 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | run | L | toe_off_from_toe | 29 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | run | R | land_pitch | 36 | 25.0 | +0 to +12 | deg | spec | first planted frame; lowest point at the heel |
| S2 | run | R | skating | 17-18 | 9.1 | <= 5 | mm | spec | worst at frame 18, sideways 3.7 mm, against steady motion at 1.688 m/s (fitted); most in frames 17-18 (9.1 mm of travel, lowest point -24.6 to -9.6 mm) |
| S2 | run | R | skating | 36-37, 1 | 5.4 | <= 5 | mm | spec | worst at frame 1, sideways 3.0 mm, against steady motion at 1.688 m/s (fitted); 1.7 mm against its own steady motion at 1.621 m/s; most in frames 37-1 (4.4 mm of travel, lowest point -24.2 to -22.6 mm) |
| S2 | run | R | toe_off_from_toe | 18 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | run | R | toe_off_from_toe | 1 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | standing_relax | L | sole_roll | 0-162, 429-527 | 7.6 | -3 to +3 | deg | spec | 262 of 528 must-be-flat frames; median +2.7 |
| S2 | standing_relax | L | toe_flat | 0-2, 65-126, 147-162, 172-455, 497-527 | 6.3 | -3 to +3 | deg | spec | 396 of 528 must-be-flat frames; median +4.3 |
| S2 | standing_relax | R | knee_foot | 96-446 | 26.1 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot |
| S2 | standing_relax | R | sole_pitch | 0-317, 410-527 | -7.5 | -3 to +3 | deg | spec | 436 of 528 must-be-flat frames; median -4.7 |
| S2 | standing_relax | R | sole_roll | 0-161, 436-527 | -6.7 | -3 to +3 | deg | spec | 254 of 528 must-be-flat frames; median -2.5 |
| S2 | standing_relax | R | toe_flat | 0-527 | 7.8 | -3 to +3 | deg | spec | 528 of 528 must-be-flat frames; median +6.3 |
| S2 | turn | L | ankle_roll | 34-44, 51-94 | -46.3 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 55 |
| S2 | victory_celebration | L | ball_touch | 0-170 | -8.6 | -3 to +5 | mm | spec | 171 of 171 must-be-flat frames; median -5.6 |
| S2 | victory_celebration | R | ball_touch | 0-125, 145-170 | -8.1 | -3 to +5 | mm | spec | 152 of 152 must-be-flat frames; median -4.9 |
| S2 | victory_celebration | R | sole_roll | 0-125, 145-170 | 7.2 | -3 to +3 | deg | spec | 152 of 152 must-be-flat frames; median +5.5 |
| S2 | walk | L | toe_off_from_toe | 43 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | walk | L | toe_off_from_toe | 9 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | walk | R | knee_foot | 0-5, 9-17, 29-40, 44-53, 64-70 | 26.9 | within +-15 | deg | spec | while bent 10 deg or more, the boot within 45 deg of level and the leg bending in a plane within 45 deg of upright; at rest the knee faces +14 deg from the boot; at the same frames the joints' own bend (the knee's offset from the hip-ankle line, where it bends 30 deg or more) reads +22 deg |
| S2 | walk | R | toe_off_from_toe | 27 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | walk | R | toe_off_from_toe | 62 | heel | toe |  | spec | the last planted frame should leave from the toe |
| S2 | wave_goodbye_01 | L | penetration | 146-151 | -3.3 | >= -3 | mm | spec | deepest at frame 148 (heel) |
| S3 | (model) | L | crease_band |  | 209.0 | <= 22 | mm | tool | Foot/ToeBase blended skin from -136.0 to 73.0 mm around the crease (93.5% of the boot's vertices) |
| S3 | (model) | R | crease_band |  | 210.6 | <= 22 | mm | tool | Foot/ToeBase blended skin from -136.4 to 74.2 mm around the crease (91.4% of the boot's vertices) |
| S3 | chalk_cross | - | cloth_drift | 20 | 5.73 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.73 mm (p95 5.73) against bib_pocket_tool, which rides Waist; worst at frame 20 |
| S3 | chalk_cross | - | cloth_drift | 42 | 7.11 | <= 5 | mm | tool | cloth (sweater_bib) slides 7.11 mm (p95 5.51) against strap_buckles#2, which rides R_Clavicle; worst at frame 42 |
| S3 | chalk_cross | - | cloth_drift | 42 | 6.86 | <= 5 | mm | tool | cloth (sweater_bib) slides 6.86 mm (p95 6.86) against strap_buckles#4, which rides R_Clavicle; worst at frame 42 |
| S3 | chalk_cross | - | cloth_drift | 86 | 6.75 | <= 5 | mm | tool | cloth (L_sock) slides 6.75 mm (p95 6.75) against L_boot, which rides the boot's own skinning; worst at frame 86 |
| S3 | chalk_cross | - | cloth_drift | 81 | 6.72 | <= 5 | mm | tool | cloth (R_sock) slides 6.72 mm (p95 6.68) against R_boot, which rides the boot's own skinning; worst at frame 81 |
| S3 | chalk_cross | - | hard_part_rigidity |  | 1.3 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 2.5 mm from its main bone Spine01, worst at frame 0 |
| S3 | chalk_cross | - | hard_part_rigidity |  | 3.4 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 3.9 mm from its main bone Waist, worst at frame 60 |
| S3 | chalk_cross | - | hard_part_rigidity |  | 1.9 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 8.1 mm from its main bone L_Clavicle, worst at frame 60 |
| S3 | chalk_cross | - | hard_part_rigidity |  | 8.0 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 24.8 mm from its main bone R_Clavicle, worst at frame 46 |
| S3 | chalk_cross | - | hard_part_rigidity |  | 4.4 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 7.2 mm from its main bone Spine01, worst at frame 60 |
| S3 | chalk_cross | - | hard_part_rigidity |  | 14.3 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 25.6 mm from its main bone R_Clavicle, worst at frame 46 |
| S3 | chalk_cross | - | hard_part_rigidity |  | 1.8 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 2.3 mm from its main bone R_Thigh, worst at frame 20 |
| S3 | chalk_cross | L | half_frame_penetration | 0-1 | -16.05 | >= -3 | mm | tool | between keys (at frame 0.5, as an engine interpolates); at the keys themselves the deepest is -16.1 mm |
| S3 | chalk_cross | L | toe_twist | 0-125 | 18.0 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 7, roll 18 deg), worst at frame 93 |
| S3 | chalk_cross | R | boot_rigidity | 0-125 | 3.9 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 31 |
| S3 | chalk_cross | R | toe_twist | 0-125 | 7.2 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -2, roll -7 deg), worst at frame 81 |
| S3 | chalk_mark | - | cloth_drift | 20 | 5.73 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.73 mm (p95 5.73) against bib_pocket_tool, which rides Waist; worst at frame 20 |
| S3 | chalk_mark | - | cloth_drift | 42 | 6.74 | <= 5 | mm | tool | cloth (sweater_bib) slides 6.74 mm (p95 5.23) against strap_buckles#2, which rides R_Clavicle; worst at frame 42 |
| S3 | chalk_mark | - | cloth_drift | 42 | 6.07 | <= 5 | mm | tool | cloth (sweater_bib) slides 6.07 mm (p95 6.07) against strap_buckles#4, which rides R_Clavicle; worst at frame 42 |
| S3 | chalk_mark | - | cloth_drift | 83 | 6.75 | <= 5 | mm | tool | cloth (L_sock) slides 6.75 mm (p95 6.75) against L_boot, which rides the boot's own skinning; worst at frame 83 |
| S3 | chalk_mark | - | cloth_drift | 78 | 6.72 | <= 5 | mm | tool | cloth (R_sock) slides 6.72 mm (p95 6.68) against R_boot, which rides the boot's own skinning; worst at frame 78 |
| S3 | chalk_mark | - | hard_part_rigidity |  | 1.3 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 2.5 mm from its main bone Spine01, worst at frame 0 |
| S3 | chalk_mark | - | hard_part_rigidity |  | 3.4 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 3.9 mm from its main bone Waist, worst at frame 57 |
| S3 | chalk_mark | - | hard_part_rigidity |  | 1.9 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 8.1 mm from its main bone L_Clavicle, worst at frame 57 |
| S3 | chalk_mark | - | hard_part_rigidity |  | 7.6 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 21.9 mm from its main bone R_Clavicle, worst at frame 46 |
| S3 | chalk_mark | - | hard_part_rigidity |  | 4.4 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 7.2 mm from its main bone Spine01, worst at frame 57 |
| S3 | chalk_mark | - | hard_part_rigidity |  | 13.0 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 22.4 mm from its main bone R_Clavicle, worst at frame 47 |
| S3 | chalk_mark | - | hard_part_rigidity |  | 1.8 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 2.3 mm from its main bone R_Thigh, worst at frame 20 |
| S3 | chalk_mark | L | half_frame_penetration | 0-1 | -16.05 | >= -3 | mm | tool | between keys (at frame 0.5, as an engine interpolates); at the keys themselves the deepest is -16.1 mm |
| S3 | chalk_mark | L | toe_twist | 0-120 | 18.0 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 7, roll 18 deg), worst at frame 85 |
| S3 | chalk_mark | R | boot_rigidity | 0-120 | 3.9 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 31 |
| S3 | chalk_mark | R | toe_twist | 0-120 | 7.2 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -2, roll -7 deg), worst at frame 85 |
| S3 | chalk_write | - | cloth_drift | 24 | 5.73 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.73 mm (p95 5.73) against bib_pocket_tool, which rides Waist; worst at frame 24 |
| S3 | chalk_write | - | cloth_drift | 50 | 6.19 | <= 5 | mm | tool | cloth (sweater_bib) slides 6.19 mm (p95 4.62) against strap_buckles#2, which rides R_Clavicle; worst at frame 50 |
| S3 | chalk_write | - | cloth_drift | 49 | 5.4 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.4 mm (p95 5.4) against strap_buckles#4, which rides R_Clavicle; worst at frame 49 |
| S3 | chalk_write | - | cloth_drift | 38 | 6.75 | <= 5 | mm | tool | cloth (L_sock) slides 6.75 mm (p95 6.75) against L_boot, which rides the boot's own skinning; worst at frame 38 |
| S3 | chalk_write | - | cloth_drift | 43 | 6.72 | <= 5 | mm | tool | cloth (R_sock) slides 6.72 mm (p95 6.68) against R_boot, which rides the boot's own skinning; worst at frame 43 |
| S3 | chalk_write | - | hard_part_rigidity |  | 1.5 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 2.5 mm from its main bone Spine01, worst at frame 0 |
| S3 | chalk_write | - | hard_part_rigidity |  | 3.4 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 4.1 mm from its main bone Waist, worst at frame 93 |
| S3 | chalk_write | - | hard_part_rigidity |  | 1.9 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 8.3 mm from its main bone L_Clavicle, worst at frame 93 |
| S3 | chalk_write | - | hard_part_rigidity |  | 6.3 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 19.3 mm from its main bone R_Clavicle, worst at frame 54 |
| S3 | chalk_write | - | hard_part_rigidity |  | 4.5 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 7.2 mm from its main bone Spine01, worst at frame 93 |
| S3 | chalk_write | - | hard_part_rigidity |  | 12.3 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 21.3 mm from its main bone R_Clavicle, worst at frame 104 |
| S3 | chalk_write | - | hard_part_rigidity |  | 1.8 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 2.3 mm from its main bone R_Thigh, worst at frame 24 |
| S3 | chalk_write | L | half_frame_penetration | 0-1 | -16.05 | >= -3 | mm | tool | between keys (at frame 0.5, as an engine interpolates); at the keys themselves the deepest is -16.1 mm |
| S3 | chalk_write | L | toe_twist | 0-180 | 18.0 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 7, roll 18 deg), worst at frame 7 |
| S3 | chalk_write | R | boot_rigidity | 0-180 | 3.9 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 36 |
| S3 | chalk_write | R | toe_twist | 0-180 | 7.2 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -2, roll -7 deg), worst at frame 17 |
| S3 | cheer | - | cloth_drift | 306 | 9.73 | <= 5 | mm | tool | cloth (sweater_bib) slides 9.73 mm (p95 9.64) against bell, which rides Spine01; worst at frame 306 |
| S3 | cheer | - | cloth_drift | 306 | 9.2 | <= 5 | mm | tool | cloth (sweater_bib) slides 9.2 mm (p95 9.2) against bib_pocket_tool, which rides Waist; worst at frame 306 |
| S3 | cheer | - | cloth_drift | 129 | 6.95 | <= 5 | mm | tool | cloth (sweater_bib) slides 6.95 mm (p95 6.95) against strap_buckles#1, which rides L_Clavicle; worst at frame 129 |
| S3 | cheer | - | cloth_drift | 27 | 10.22 | <= 5 | mm | tool | cloth (sweater_bib) slides 10.22 mm (p95 8.03) against strap_buckles#2, which rides R_Clavicle; worst at frame 27 |
| S3 | cheer | - | cloth_drift | 129 | 5.18 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.18 mm (p95 2.93) against strap_buckles#3, which rides Spine01; worst at frame 129 |
| S3 | cheer | - | cloth_drift | 26 | 7.26 | <= 5 | mm | tool | cloth (sweater_bib) slides 7.26 mm (p95 7.26) against strap_buckles#4, which rides R_Clavicle; worst at frame 26 |
| S3 | cheer | - | hard_part_rigidity |  | 3.7 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 16.9 mm from its main bone Spine01, worst at frame 306 |
| S3 | cheer | - | hard_part_rigidity |  | 5.5 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 12.4 mm from its main bone Waist, worst at frame 330 |
| S3 | cheer | - | hard_part_rigidity |  | 5.6 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 15.1 mm from its main bone L_Clavicle, worst at frame 42 |
| S3 | cheer | - | hard_part_rigidity |  | 9.0 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 23.7 mm from its main bone R_Clavicle, worst at frame 235 |
| S3 | cheer | - | hard_part_rigidity |  | 9.7 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 25.9 mm from its main bone Spine01, worst at frame 42 |
| S3 | cheer | - | hard_part_rigidity |  | 13.7 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 56.4 mm from its main bone R_Clavicle, worst at frame 234 |
| S3 | cheer | - | hard_part_rigidity |  | 3.9 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 5.9 mm from its main bone R_Thigh, worst at frame 15 |
| S3 | cheer | - | hard_part_rigidity |  | 2.2 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 4.2 mm from its main bone L_Thigh, worst at frame 305 |
| S3 | cheer | L | half_frame_drift | 0-362 | 80.62 | <= 5 | mm | tool | read between keys; 80.6 mm at the keys |
| S3 | cheer | L | half_frame_penetration | 215-216 | -20.4 | >= -3 | mm | tool | between keys (at frame 215.5, as an engine interpolates); at the keys themselves the deepest is -20.4 mm |
| S3 | cheer | L | toe_twist | 0-49, 100-115, 128-133, 136-179, 194-221, 227-287 (+1 more) | 9.0 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 8, roll -9 deg), worst at frame 215 |
| S3 | cheer | R | half_frame_drift | 0-362 | 69.35 | <= 5 | mm | tool | read between keys; 69.4 mm at the keys |
| S3 | cheer | R | half_frame_penetration | 306-307 | -22.3 | >= -3 | mm | tool | between keys (at frame 306.5, as an engine interpolates); at the keys themselves the deepest is -22.4 mm |
| S3 | cheer | R | toe_twist | 0-29, 31-34, 76-103, 132-148, 230-233, 309-314 (+1 more) | 11.2 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -11, roll 4 deg), worst at frame 361 |
| S3 | clap | - | cloth_drift | 3 | 8.41 | <= 5 | mm | tool | cloth (necklace_cord) slides 8.41 mm (p95 8.41) against bell, which rides Spine01; worst at frame 3 |
| S3 | clap | - | cloth_drift | 3 | 6.24 | <= 5 | mm | tool | cloth (sweater_bib) slides 6.24 mm (p95 6.24) against bib_pocket_tool, which rides Waist; worst at frame 3 |
| S3 | clap | - | cloth_drift | 104 | 6.34 | <= 5 | mm | tool | cloth (sweater_bib) slides 6.34 mm (p95 4.74) against strap_buckles#2, which rides R_Clavicle; worst at frame 104 |
| S3 | clap | - | cloth_drift | 309 | 6.95 | <= 5 | mm | tool | cloth (sweater_bib) slides 6.95 mm (p95 3.5) against strap_buckles#3, which rides Spine01; worst at frame 309 |
| S3 | clap | - | cloth_drift | 105 | 5.56 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.56 mm (p95 5.56) against strap_buckles#4, which rides R_Clavicle; worst at frame 105 |
| S3 | clap | - | hard_part_rigidity |  | 3.3 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 8.6 mm from its main bone Spine01, worst at frame 399 |
| S3 | clap | - | hard_part_rigidity |  | 3.6 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 5.6 mm from its main bone Waist, worst at frame 132 |
| S3 | clap | - | hard_part_rigidity |  | 4.0 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 18.4 mm from its main bone L_Clavicle, worst at frame 316 |
| S3 | clap | - | hard_part_rigidity |  | 4.9 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 19.8 mm from its main bone R_Clavicle, worst at frame 104 |
| S3 | clap | - | hard_part_rigidity |  | 10.1 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 21.5 mm from its main bone Spine01, worst at frame 267 |
| S3 | clap | - | hard_part_rigidity |  | 11.8 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 38.6 mm from its main bone R_Clavicle, worst at frame 399 |
| S3 | clap | - | hard_part_rigidity |  | 1.6 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 3.5 mm from its main bone R_Thigh, worst at frame 150 |
| S3 | clap | - | hard_part_rigidity |  | 1.1 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 1.9 mm from its main bone L_Thigh, worst at frame 147 |
| S3 | clap | L | boot_rigidity | 0-410 | 3.7 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 114 |
| S3 | clap | L | half_frame_drift | 0-410 | 15.33 | <= 5 | mm | tool | read between keys; 15.3 mm at the keys |
| S3 | clap | L | half_frame_penetration | 113-114 | -14.95 | >= -3 | mm | tool | between keys (at frame 113.5, as an engine interpolates); at the keys themselves the deepest is -15.0 mm |
| S3 | clap | R | boot_rigidity | 0-410 | 3.2 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 13 |
| S3 | clap | R | half_frame_drift | 0-410 | 15.22 | <= 5 | mm | tool | read between keys; 15.2 mm at the keys |
| S3 | clap | R | half_frame_penetration | 11-12 | -10.59 | >= -3 | mm | tool | between keys (at frame 11.5, as an engine interpolates); at the keys themselves the deepest is -10.6 mm |
| S3 | greet_01 | - | cloth_drift | 30 | 8.13 | <= 5 | mm | tool | cloth (sweater_bib) slides 8.13 mm (p95 7.86) against bell, which rides Spine01; worst at frame 30 |
| S3 | greet_01 | - | cloth_drift | 12 | 7.76 | <= 5 | mm | tool | cloth (sweater_bib) slides 7.76 mm (p95 7.76) against bib_pocket_tool, which rides Waist; worst at frame 12 |
| S3 | greet_01 | - | cloth_drift | 54 | 8.13 | <= 5 | mm | tool | cloth (sweater_bib) slides 8.13 mm (p95 6.41) against strap_buckles#2, which rides R_Clavicle; worst at frame 54 |
| S3 | greet_01 | - | cloth_drift | 66 | 7.16 | <= 5 | mm | tool | cloth (sweater_bib) slides 7.16 mm (p95 7.16) against strap_buckles#4, which rides R_Clavicle; worst at frame 66 |
| S3 | greet_01 | - | hard_part_rigidity |  | 2.3 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 8.3 mm from its main bone Spine01, worst at frame 30 |
| S3 | greet_01 | - | hard_part_rigidity |  | 4.7 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 8.3 mm from its main bone Waist, worst at frame 30 |
| S3 | greet_01 | - | hard_part_rigidity |  | 3.8 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 12.9 mm from its main bone L_Clavicle, worst at frame 47 |
| S3 | greet_01 | - | hard_part_rigidity |  | 9.4 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 22.8 mm from its main bone R_Clavicle, worst at frame 66 |
| S3 | greet_01 | - | hard_part_rigidity |  | 6.6 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 19.2 mm from its main bone Spine01, worst at frame 11 |
| S3 | greet_01 | - | hard_part_rigidity |  | 13.2 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 35.5 mm from its main bone R_Clavicle, worst at frame 32 |
| S3 | greet_01 | - | hard_part_rigidity |  | 3.6 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 5.3 mm from its main bone R_Thigh, worst at frame 62 |
| S3 | greet_01 | - | hard_part_rigidity |  | 4.3 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 8.4 mm from its main bone L_Thigh, worst at frame 19 |
| S3 | greet_01 | L | half_frame_drift | 27-30 | 11.51 | <= 5 | mm | tool | read between keys; 11.5 mm at the keys |
| S3 | greet_01 | L | half_frame_drift | 50-51 | 8.25 | <= 5 | mm | tool | read between keys; 8.2 mm at the keys |
| S3 | greet_01 | L | half_frame_drift | 86-87 | 5.83 | <= 5 | mm | tool | read between keys; 5.8 mm at the keys |
| S3 | greet_01 | L | half_frame_drift | 99-100 | 5.14 | <= 5 | mm | tool | read between keys; 5.1 mm at the keys |
| S3 | greet_01 | L | half_frame_penetration | 78-79 | -24.41 | >= -3 | mm | tool | between keys (at frame 78.5, as an engine interpolates); at the keys themselves the deepest is -24.4 mm |
| S3 | greet_01 | L | knee_pop | 61 | 6685.0 | <= 6000 | deg/s2 | tool | the knee snaps straight: bend 22.1 -> 10.0 -> 5.3 deg on frames 60-62 (straightening at 363 deg/s, then at 140 deg/s) |
| S3 | greet_01 | L | pop | 30 | 19.7 | <= 17 (6x the clip's median, at least 5) | m/s2 | tool | foot path jolt at a lift: 6.9x the clip's median of 2.9 m/s2 |
| S3 | greet_01 | L | pop | 90 | 19.5 | <= 17 (6x the clip's median, at least 5) | m/s2 | tool | foot path jolt at a lift: 6.8x the clip's median of 2.9 m/s2 |
| S3 | greet_01 | L | pop | 99 | 17.5 | <= 17 (6x the clip's median, at least 5) | m/s2 | tool | foot path jolt at a plant and a lift: 6.1x the clip's median of 2.9 m/s2 |
| S3 | greet_01 | L | pop | 27 | 3098.6 | <= 3000 (6x the clip's median, at least 3000) | deg/s2 | tool | foot pitch jolt at a plant: the clip's median is 338.7 deg/s2 (its feet are mostly still), so the limit is the floor of 3000 |
| S3 | greet_01 | L | pop | 54 | 3161.6 | <= 3000 (6x the clip's median, at least 3000) | deg/s2 | tool | foot pitch jolt at a lift: the clip's median is 338.7 deg/s2 (its feet are mostly still), so the limit is the floor of 3000 |
| S3 | greet_01 | L | pop | 63 | 3494.3 | <= 3000 (6x the clip's median, at least 3000) | deg/s2 | tool | foot pitch jolt at a plant and a lift: the clip's median is 338.7 deg/s2 (its feet are mostly still), so the limit is the floor of 3000 |
| S3 | greet_01 | L | pop | 90 | 3172.1 | <= 3000 (6x the clip's median, at least 3000) | deg/s2 | tool | foot pitch jolt at a lift: the clip's median is 338.7 deg/s2 (its feet are mostly still), so the limit is the floor of 3000 |
| S3 | greet_01 | L | pop | 99 | 5654.0 | <= 3000 (6x the clip's median, at least 3000) | deg/s2 | tool | foot pitch jolt at a plant and a lift: the clip's median is 338.7 deg/s2 (its feet are mostly still), so the limit is the floor of 3000 |
| S3 | greet_01 | L | toe_twist | 0-2, 11-12, 18-24, 30-58, 66-84, 89-91 (+1 more) | 10.2 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -3, roll 10 deg), worst at frame 36 |
| S3 | greet_01 | R | half_frame_drift | 9-12 | 9.67 | <= 5 | mm | tool | read between keys; 9.7 mm at the keys |
| S3 | greet_01 | R | half_frame_drift | 81-82 | 10.16 | <= 5 | mm | tool | read between keys; 10.2 mm at the keys |
| S3 | greet_01 | R | half_frame_drift | 103-104 | 9.14 | <= 5 | mm | tool | read between keys; 9.1 mm at the keys |
| S3 | greet_01 | R | half_frame_penetration | 25-26 | -22.82 | >= -3 | mm | tool | between keys (at frame 25.5, as an engine interpolates); at the keys themselves the deepest is -22.7 mm |
| S3 | greet_01 | R | knee_pop | 45 | 9440.0 | <= 6000 | deg/s2 | tool | the knee snaps straight: bend 16.5 -> 7.1 -> 8.2 deg on frames 44-46 (straightening at 283 deg/s, then bending again at 32 deg/s) |
| S3 | greet_01 | R | pop | 9 | 4080.5 | <= 3000 (6x the clip's median, at least 3000) | deg/s2 | tool | foot pitch jolt at a plant: the clip's median is 485.5 deg/s2 (its feet are mostly still), so the limit is the floor of 3000 |
| S3 | greet_01 | R | pop | 81 | 5094.5 | <= 3000 (6x the clip's median, at least 3000) | deg/s2 | tool | foot pitch jolt at a plant and a lift: the clip's median is 485.5 deg/s2 (its feet are mostly still), so the limit is the floor of 3000 |
| S3 | greet_01 | R | toe_twist | 6, 28-33, 63-66, 72-75, 84-96 | 9.0 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -0, roll -9 deg), worst at frame 88 |
| S3 | idle | - | cloth_drift | 292 | 8.79 | <= 5 | mm | tool | cloth (L_sock) slides 8.79 mm (p95 8.79) against L_boot, which rides the boot's own skinning; worst at frame 292 |
| S3 | idle | - | cloth_drift | 362 | 7.55 | <= 5 | mm | tool | cloth (R_sock) slides 7.55 mm (p95 7.35) against R_boot, which rides the boot's own skinning; worst at frame 362 |
| S3 | idle | - | hard_part_rigidity |  | 2.8 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 4.8 mm from its main bone Waist, worst at frame 352 |
| S3 | idle | - | hard_part_rigidity |  | 1.7 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 8.3 mm from its main bone L_Clavicle, worst at frame 224 |
| S3 | idle | - | hard_part_rigidity |  | 2.7 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 9.7 mm from its main bone R_Clavicle, worst at frame 259 |
| S3 | idle | - | hard_part_rigidity |  | 4.5 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 7.8 mm from its main bone Spine01, worst at frame 388 |
| S3 | idle | - | hard_part_rigidity |  | 6.7 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 19.7 mm from its main bone R_Clavicle, worst at frame 275 |
| S3 | idle | - | hard_part_rigidity |  | 2.0 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 3.1 mm from its main bone R_Thigh, worst at frame 258 |
| S3 | idle | - | hard_part_rigidity |  | 2.6 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 5.6 mm from its main bone L_Thigh, worst at frame 287 |
| S3 | idle | L | half_frame_drift | 361-460, 1-355 | 140.34 | <= 5 | mm | tool | read between keys; 140.3 mm at the keys |
| S3 | idle | L | half_frame_penetration | 169-170 | -17.48 | >= -3 | mm | tool | between keys (at frame 169.5, as an engine interpolates); at the keys themselves the deepest is -17.5 mm |
| S3 | idle | L | toe_twist | 0-460 | 18.5 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 7, roll 18 deg), worst at frame 142 |
| S3 | idle | R | half_frame_drift | 32-128 | 22.58 | <= 5 | mm | tool | read between keys; 22.6 mm at the keys |
| S3 | idle | R | half_frame_drift | 131-459 | 130.24 | <= 5 | mm | tool | read between keys; 130.2 mm at the keys |
| S3 | idle | R | half_frame_penetration | 389-390 | -17.8 | >= -3 | mm | tool | between keys (at frame 389.5, as an engine interpolates); at the keys themselves the deepest is -17.8 mm |
| S3 | idle | R | toe_twist | 0-460 | 16.9 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -5, roll -17 deg), worst at frame 390 |
| S3 | jump | - | cloth_drift | 27 | 15.62 | <= 5 | mm | tool | cloth (sweater_bib) slides 15.62 mm (p95 15.55) against bell, which rides Spine01; worst at frame 27 |
| S3 | jump | - | cloth_drift | 28 | 12.01 | <= 5 | mm | tool | cloth (sweater_bib) slides 12.01 mm (p95 12.01) against bib_pocket_tool, which rides Waist; worst at frame 28 |
| S3 | jump | - | cloth_drift | 13 | 12.14 | <= 5 | mm | tool | cloth (L_sock) slides 12.14 mm (p95 12.14) against L_boot, which rides the boot's own skinning; worst at frame 13 |
| S3 | jump | - | cloth_drift | 14 | 12.01 | <= 5 | mm | tool | cloth (R_sock) slides 12.01 mm (p95 11.98) against R_boot, which rides the boot's own skinning; worst at frame 14 |
| S3 | jump | - | hard_part_rigidity |  | 8.2 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 12.3 mm from its main bone Spine01, worst at frame 25 |
| S3 | jump | - | hard_part_rigidity |  | 5.5 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 12.0 mm from its main bone Waist, worst at frame 0 |
| S3 | jump | - | hard_part_rigidity |  | 6.1 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 22.9 mm from its main bone L_Clavicle, worst at frame 29 |
| S3 | jump | - | hard_part_rigidity |  | 3.5 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 18.1 mm from its main bone R_Clavicle, worst at frame 29 |
| S3 | jump | - | hard_part_rigidity |  | 15.0 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 29.9 mm from its main bone Spine01, worst at frame 29 |
| S3 | jump | - | hard_part_rigidity |  | 9.2 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 41.9 mm from its main bone R_Clavicle, worst at frame 29 |
| S3 | jump | - | hard_part_rigidity |  | 4.6 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 6.6 mm from its main bone R_Thigh, worst at frame 36 |
| S3 | jump | - | hard_part_rigidity |  | 4.4 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 8.6 mm from its main bone L_Thigh, worst at frame 35 |
| S3 | jump | L | ankle_roll | 12-15 | -38.6 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 14 |
| S3 | jump | L | half_frame_drift | 11-12 | 9.78 | <= 5 | mm | tool | read between keys; 9.8 mm at the keys |
| S3 | jump | L | half_frame_drift | 28-30 | 7.84 | <= 5 | mm | tool | read between keys; 7.8 mm at the keys |
| S3 | jump | L | half_frame_drift | 40-44 | 19.31 | <= 5 | mm | tool | read between keys; 19.3 mm at the keys |
| S3 | jump | L | half_frame_drift | 55-57 | 10.1 | <= 5 | mm | tool | read between keys; 10.1 mm at the keys |
| S3 | jump | L | half_frame_penetration | 53-54 | -21.1 | >= -3 | mm | tool | between keys (at frame 53.5, as an engine interpolates); at the keys themselves the deepest is -21.2 mm |
| S3 | jump | L | landing_ball_first | 11 | 29.7 | ball lower | mm | tool | the first planted frame after the flight ending at 10 should touch with the ball (value: ball height above the heel) |
| S3 | jump | L | landing_ball_first | 28 | 39.2 | ball lower | mm | tool | the first planted frame after the flight ending at 27 should touch with the ball (value: ball height above the heel) |
| S3 | jump | L | landing_ball_first | 40 | 35.9 | ball lower | mm | tool | the first planted frame after the flight ending at 39 should touch with the ball (value: ball height above the heel) |
| S3 | jump | L | landing_ball_first | 55 | 40.5 | ball lower | mm | tool | the first planted frame after the flight ending at 54 should touch with the ball (value: ball height above the heel) |
| S3 | jump | L | shaft_squeeze | 1, 11, 16, 30, 53, 56 (+1 more) | 0.342 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 1 (ankle 45 deg) |
| S3 | jump | L | shaft_squeeze_over_45 | 0, 12-15, 28-29, 41-43, 54-55 | 0.254 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (12 frames, largest 61 deg), worst at frame 15 (ankle 57 deg) |
| S3 | jump | L | takeoff_heels_up | 12 | -39.6 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 13 |
| S3 | jump | L | takeoff_heels_up | 30 | -39.8 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 32 |
| S3 | jump | L | takeoff_heels_up | 44 | -36.6 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 46 |
| S3 | jump | L | takeoff_heels_up | 57 | -29.8 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 58 |
| S3 | jump | L | takeoff_toe_bend | 12 | -23.1 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 13 |
| S3 | jump | L | takeoff_toe_bend | 30 | -23.0 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 32 |
| S3 | jump | L | takeoff_toe_bend | 44 | -21.7 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 46 |
| S3 | jump | L | takeoff_toe_bend | 57 | -15.5 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 58 |
| S3 | jump | L | toe_twist | 0-66 | 26.2 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 16, roll 26 deg), worst at frame 4 |
| S3 | jump | R | ankle_roll | 13-14 | 27.4 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 13 |
| S3 | jump | R | half_frame_drift | 11-12 | 7.87 | <= 5 | mm | tool | read between keys; 7.9 mm at the keys |
| S3 | jump | R | half_frame_drift | 15-16 | 7.16 | <= 5 | mm | tool | read between keys; 7.2 mm at the keys |
| S3 | jump | R | half_frame_drift | 28-31 | 12.87 | <= 5 | mm | tool | read between keys; 12.9 mm at the keys |
| S3 | jump | R | half_frame_drift | 40-45 | 19.34 | <= 5 | mm | tool | read between keys; 19.3 mm at the keys |
| S3 | jump | R | half_frame_drift | 55-57 | 11.01 | <= 5 | mm | tool | read between keys; 11.0 mm at the keys |
| S3 | jump | R | half_frame_penetration | 12-13 | -22.13 | >= -3 | mm | tool | between keys (at frame 12.5, as an engine interpolates); at the keys themselves the deepest is -22.4 mm |
| S3 | jump | R | landing_ball_first | 11 | 29.4 | ball lower | mm | tool | the first planted frame after the flight ending at 10 should touch with the ball (value: ball height above the heel) |
| S3 | jump | R | landing_ball_first | 15 | 40.2 | ball lower | mm | tool | the first planted frame after the flight ending at 14 should touch with the ball (value: ball height above the heel) |
| S3 | jump | R | landing_ball_first | 28 | 39.6 | ball lower | mm | tool | the first planted frame after the flight ending at 27 should touch with the ball (value: ball height above the heel) |
| S3 | jump | R | landing_ball_first | 40 | 35.1 | ball lower | mm | tool | the first planted frame after the flight ending at 39 should touch with the ball (value: ball height above the heel) |
| S3 | jump | R | landing_ball_first | 55 | 40.8 | ball lower | mm | tool | the first planted frame after the flight ending at 54 should touch with the ball (value: ball height above the heel) |
| S3 | jump | R | pop | 10 | 22353.6 | <= 22297 (6x the clip's median, at least 3000) | deg/s2 | tool | foot pitch jolt at a plant: 6.0x the clip's median of 3716.2 deg/s2 |
| S3 | jump | R | shaft_squeeze | 42 | 0.378 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 42 (ankle 44 deg) |
| S3 | jump | R | shaft_squeeze_over_45 | 12-16 | 0.265 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (5 frames, largest 56 deg), worst at frame 14 (ankle 56 deg) |
| S3 | jump | R | takeoff_heels_up | 12 | -40.0 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 13 |
| S3 | jump | R | takeoff_heels_up | 16 | -38.7 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 17 |
| S3 | jump | R | takeoff_heels_up | 31 | -36.3 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 32 |
| S3 | jump | R | takeoff_heels_up | 45 | -30.7 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 46 |
| S3 | jump | R | takeoff_heels_up | 57 | -37.0 | >= 5 | mm | tool | heel above the ball at the last planted frame before the flight at 58 |
| S3 | jump | R | takeoff_toe_bend | 12 | -23.8 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 13 |
| S3 | jump | R | takeoff_toe_bend | 16 | -32.4 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 17 |
| S3 | jump | R | takeoff_toe_bend | 31 | -26.2 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 32 |
| S3 | jump | R | takeoff_toe_bend | 45 | -32.7 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 46 |
| S3 | jump | R | takeoff_toe_bend | 57 | -27.9 | >= 5 | deg | tool | ToeBase at the takeoff into the flight at 58 |
| S3 | jump | R | toe_twist | 0-66 | 26.7 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -18, roll -27 deg), worst at frame 47 |
| S3 | look_around | - | cloth_drift | 75 | 6.78 | <= 5 | mm | tool | cloth (sweater_bib) slides 6.78 mm (p95 6.72) against bell, which rides Spine01; worst at frame 75 |
| S3 | look_around | - | cloth_drift | 428 | 7.59 | <= 5 | mm | tool | cloth (sweater_bib) slides 7.59 mm (p95 7.59) against bib_pocket_tool, which rides Waist; worst at frame 428 |
| S3 | look_around | - | hard_part_rigidity |  | 1.8 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 6.7 mm from its main bone Spine01, worst at frame 73 |
| S3 | look_around | - | hard_part_rigidity |  | 4.5 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 4.8 mm from its main bone Waist, worst at frame 33 |
| S3 | look_around | - | hard_part_rigidity |  | 3.5 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 11.9 mm from its main bone L_Clavicle, worst at frame 36 |
| S3 | look_around | - | hard_part_rigidity |  | 2.7 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 13.8 mm from its main bone R_Clavicle, worst at frame 74 |
| S3 | look_around | - | hard_part_rigidity |  | 6.3 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 17.4 mm from its main bone Spine01, worst at frame 36 |
| S3 | look_around | - | hard_part_rigidity |  | 11.1 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 38.4 mm from its main bone R_Clavicle, worst at frame 73 |
| S3 | look_around | - | hard_part_rigidity |  | 3.7 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 6.8 mm from its main bone R_Thigh, worst at frame 69 |
| S3 | look_around | - | hard_part_rigidity |  | 1.6 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 3.1 mm from its main bone L_Thigh, worst at frame 335 |
| S3 | look_around | L | half_frame_drift | 0-467 | 135.31 | <= 5 | mm | tool | read between keys; 135.3 mm at the keys |
| S3 | look_around | L | half_frame_penetration | 455-456 | -22.06 | >= -3 | mm | tool | between keys (at frame 455.5, as an engine interpolates); at the keys themselves the deepest is -22.1 mm |
| S3 | look_around | L | toe_twist | 0-22, 58-87, 202-208, 233-236, 275-292, 342-381 (+1 more) | 11.4 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -11, roll 1 deg), worst at frame 71 |
| S3 | look_around | R | boot_rigidity | 0-467 | 5.0 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 377 |
| S3 | look_around | R | half_frame_drift | 0-381 | 155.42 | <= 5 | mm | tool | read between keys; 155.4 mm at the keys |
| S3 | look_around | R | half_frame_drift | 384-467 | 40.47 | <= 5 | mm | tool | read between keys; 40.5 mm at the keys |
| S3 | look_around | R | half_frame_penetration | 64-65 | -18.1 | >= -3 | mm | tool | between keys (at frame 64.5, as an engine interpolates); at the keys themselves the deepest is -18.1 mm |
| S3 | look_around | R | toe_twist | 0-77, 95-125, 186-201, 218-345, 373-379, 387-467 | 9.1 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 9, roll -7 deg), worst at frame 447 |
| S3 | run | - | cloth_drift | 13 | 12.53 | <= 5 | mm | tool | cloth (sweater_bib) slides 12.53 mm (p95 12.5) against bell, which rides Spine01; worst at frame 13 |
| S3 | run | - | cloth_drift | 12 | 11.73 | <= 5 | mm | tool | cloth (sweater_bib) slides 11.73 mm (p95 11.73) against bib_pocket_tool, which rides Waist; worst at frame 12 |
| S3 | run | - | cloth_drift | 23 | 6.58 | <= 5 | mm | tool | cloth (sweater_bib) slides 6.58 mm (p95 4.96) against strap_buckles#2, which rides R_Clavicle; worst at frame 23 |
| S3 | run | - | cloth_drift | 14 | 5.7 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.7 mm (p95 2.72) against strap_buckles#3, which rides Spine01; worst at frame 14 |
| S3 | run | - | cloth_drift | 23 | 5.82 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.82 mm (p95 5.82) against strap_buckles#4, which rides R_Clavicle; worst at frame 23 |
| S3 | run | - | cloth_drift | 31 | 11.6 | <= 5 | mm | tool | cloth (L_sock) slides 11.6 mm (p95 11.35) against L_boot, which rides the boot's own skinning; worst at frame 31 |
| S3 | run | - | cloth_drift | 20 | 13.02 | <= 5 | mm | tool | cloth (R_sock) slides 13.02 mm (p95 12.81) against R_boot, which rides the boot's own skinning; worst at frame 20 |
| S3 | run | - | cloth_stretch | 0 | 2.63 | <= 2.43 (the source's 1.93 + 0.5) | x | tool | cloth within 60 mm of bell stretches more than in the source clip, worst at frame 0 |
| S3 | run | - | cloth_stretch | 0 | 2.63 | <= 2.43 (the source's 1.93 + 0.5) | x | tool | cloth within 60 mm of bib_pocket_tool stretches more than in the source clip, worst at frame 0 |
| S3 | run | - | hard_part_rigidity |  | 6.2 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 6.5 mm from its main bone Spine01, worst at frame 8 |
| S3 | run | - | hard_part_rigidity |  | 6.6 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 16.9 mm from its main bone Waist, worst at frame 24 |
| S3 | run | - | hard_part_rigidity |  | 4.4 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 19.9 mm from its main bone L_Clavicle, worst at frame 13 |
| S3 | run | - | hard_part_rigidity |  | 6.3 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 18.8 mm from its main bone R_Clavicle, worst at frame 22 |
| S3 | run | - | hard_part_rigidity |  | 9.3 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 16.5 mm from its main bone Spine01, worst at frame 13 |
| S3 | run | - | hard_part_rigidity |  | 10.9 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 24.4 mm from its main bone R_Clavicle, worst at frame 21 |
| S3 | run | - | hard_part_rigidity |  | 8.3 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 11.7 mm from its main bone R_Thigh, worst at frame 14 |
| S3 | run | - | hard_part_rigidity |  | 5.5 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 11.0 mm from its main bone L_Thigh, worst at frame 2 |
| S3 | run | L | ankle_roll | 12-13, 32 | -33.4 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 13 |
| S3 | run | L | half_frame_drift | 7-12 | 21.75 | <= 5 | mm | tool | read between keys; 21.7 mm at the keys |
| S3 | run | L | half_frame_drift | 26-29 | 31.71 | <= 5 | mm | tool | read between keys; 31.7 mm at the keys |
| S3 | run | L | half_frame_penetration | 7-8 | -13.34 | >= -3 | mm | tool | between keys (at frame 7.5, as an engine interpolates); at the keys themselves the deepest is -13.5 mm |
| S3 | run | L | shaft_squeeze | 6 | 0.381 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 6 (ankle 43 deg) |
| S3 | run | L | shaft_squeeze_over_45 | 4-5, 10-13, 22-32 | 0.262 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (17 frames, largest 66 deg), worst at frame 12 (ankle 60 deg) |
| S3 | run | L | stance_fraction |  | 26.3 | 30-45 | % | tool | planted frames / all frames |
| S3 | run | L | toe_twist | 0-37 | 22.8 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 5, roll 23 deg), worst at frame 12 |
| S3 | run | R | half_frame_drift | 17-18 | 9.1 | <= 5 | mm | tool | read between keys; 9.1 mm at the keys |
| S3 | run | R | half_frame_drift | 36-37, 1 | 5.39 | <= 5 | mm | tool | read between keys; 5.4 mm at the keys |
| S3 | run | R | half_frame_penetration | 18-19 | -25.18 | >= -3 | mm | tool | between keys (at frame 18.5, as an engine interpolates); at the keys themselves the deepest is -24.6 mm |
| S3 | run | R | shaft_squeeze_over_45 | 0-3, 18-22, 31-37 | 0.267 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (16 frames, largest 62 deg), worst at frame 2 (ankle 61 deg) |
| S3 | run | R | stance_fraction |  | 15.8 | 30-45 | % | tool | planted frames / all frames |
| S3 | run | R | toe_twist | 0-3, 6-22, 25-37 | 14.9 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -4, roll -15 deg), worst at frame 33 |
| S3 | standing_relax | - | cloth_drift | 102 | 5.8 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.8 mm (p95 5.8) against bib_pocket_tool, which rides Waist; worst at frame 102 |
| S3 | standing_relax | - | hard_part_rigidity |  | 1.1 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 5.6 mm from its main bone Spine01, worst at frame 441 |
| S3 | standing_relax | - | hard_part_rigidity |  | 3.0 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 4.2 mm from its main bone Waist, worst at frame 441 |
| S3 | standing_relax | - | hard_part_rigidity |  | 2.9 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 9.3 mm from its main bone L_Clavicle, worst at frame 355 |
| S3 | standing_relax | - | hard_part_rigidity |  | 2.2 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 11.2 mm from its main bone R_Clavicle, worst at frame 448 |
| S3 | standing_relax | - | hard_part_rigidity |  | 6.0 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 17.0 mm from its main bone Spine01, worst at frame 355 |
| S3 | standing_relax | - | hard_part_rigidity |  | 11.2 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 19.2 mm from its main bone R_Clavicle, worst at frame 237 |
| S3 | standing_relax | - | hard_part_rigidity |  | 2.4 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 3.5 mm from its main bone R_Thigh, worst at frame 458 |
| S3 | standing_relax | - | hard_part_rigidity |  | 1.4 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 2.5 mm from its main bone L_Thigh, worst at frame 135 |
| S3 | standing_relax | L | boot_rigidity | 0-156, 180-423, 465-527 | 4.0 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 384 |
| S3 | standing_relax | L | half_frame_drift | 0-527 | 148.19 | <= 5 | mm | tool | read between keys; 148.2 mm at the keys |
| S3 | standing_relax | L | half_frame_penetration | 408-409 | -15.67 | >= -3 | mm | tool | between keys (at frame 408.5, as an engine interpolates); at the keys themselves the deepest is -15.7 mm |
| S3 | standing_relax | L | toe_twist | 127-143, 376-396 | 5.7 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 0, roll -6 deg), worst at frame 135 |
| S3 | standing_relax | R | boot_rigidity | 0-164, 210-414, 421-527 | 4.3 | <= 2 | mm | tool | boot body off the Foot bone's rigid motion, worst at frame 30 |
| S3 | standing_relax | R | half_frame_drift | 0-527 | 128.79 | <= 5 | mm | tool | read between keys; 128.8 mm at the keys |
| S3 | standing_relax | R | half_frame_penetration | 135-136 | -19.23 | >= -3 | mm | tool | between keys (at frame 135.5, as an engine interpolates); at the keys themselves the deepest is -19.2 mm |
| S3 | standing_relax | R | toe_twist | 0-148, 218-221, 230-260, 275-411, 442-527 | 7.7 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -4, roll -8 deg), worst at frame 502 |
| S3 | turn | - | cloth_drift | 60 | 18.02 | <= 5 | mm | tool | cloth (sweater_bib) slides 18.02 mm (p95 17.91) against bell, which rides Spine01; worst at frame 60 |
| S3 | turn | - | cloth_drift | 60 | 11.19 | <= 5 | mm | tool | cloth (sweater_bib) slides 11.19 mm (p95 11.19) against bib_pocket_tool, which rides Waist; worst at frame 60 |
| S3 | turn | - | cloth_drift | 55 | 12.44 | <= 5 | mm | tool | cloth (L_sock) slides 12.44 mm (p95 12.44) against L_boot, which rides the boot's own skinning; worst at frame 55 |
| S3 | turn | - | cloth_drift | 52 | 12.71 | <= 5 | mm | tool | cloth (R_sock) slides 12.71 mm (p95 12.17) against R_boot, which rides the boot's own skinning; worst at frame 52 |
| S3 | turn | - | hard_part_rigidity |  | 9.5 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 11.7 mm from its main bone Spine01, worst at frame 5 |
| S3 | turn | - | hard_part_rigidity |  | 6.8 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 15.0 mm from its main bone Waist, worst at frame 58 |
| S3 | turn | - | hard_part_rigidity |  | 4.3 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 15.8 mm from its main bone L_Clavicle, worst at frame 60 |
| S3 | turn | - | hard_part_rigidity |  | 3.6 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 16.6 mm from its main bone R_Clavicle, worst at frame 60 |
| S3 | turn | - | hard_part_rigidity |  | 11.5 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 22.6 mm from its main bone Spine01, worst at frame 114 |
| S3 | turn | - | hard_part_rigidity |  | 11.8 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 43.5 mm from its main bone R_Clavicle, worst at frame 6 |
| S3 | turn | - | hard_part_rigidity |  | 6.2 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 13.3 mm from its main bone R_Thigh, worst at frame 41 |
| S3 | turn | - | hard_part_rigidity |  | 4.9 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 9.8 mm from its main bone L_Thigh, worst at frame 48 |
| S3 | turn | L | half_frame_drift | 0-34 | 44.45 | <= 5 | mm | tool | read between keys; 44.5 mm at the keys |
| S3 | turn | L | half_frame_drift | 59-115 | 66.03 | <= 5 | mm | tool | read between keys; 66.0 mm at the keys |
| S3 | turn | L | half_frame_penetration | 59-60 | -22.83 | >= -3 | mm | tool | between keys (at frame 59.5, as an engine interpolates); at the keys themselves the deepest is -22.9 mm |
| S3 | turn | L | pop | 58 | 23.1 | <= 5 (6x the clip's median, at least 5) | m/s2 | tool | foot path jolt at a plant: the clip's median is 0.5 m/s2 (its feet are mostly still), so the limit is the floor of 5 |
| S3 | turn | L | shaft_squeeze | 0-11, 19-29, 43, 52, 57, 60-89 (+1 more) | 0.347 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 65 (ankle 43 deg) |
| S3 | turn | L | shaft_squeeze_over_45 | 44, 53-56 | 0.272 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (5 frames, largest 57 deg), worst at frame 54 (ankle 55 deg) |
| S3 | turn | L | toe_twist | 0-115 | 32.5 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 25, roll 33 deg), worst at frame 53 |
| S3 | turn | R | ankle_roll | 24-33, 72-105 | 27.3 | <= 25 | deg | tool | the foot rolled against the calf (inversion or eversion), worst at frame 85 |
| S3 | turn | R | half_frame_drift | 0-34 | 44.65 | <= 5 | mm | tool | read between keys; 44.7 mm at the keys |
| S3 | turn | R | half_frame_drift | 59-115 | 47.79 | <= 5 | mm | tool | read between keys; 47.8 mm at the keys |
| S3 | turn | R | half_frame_penetration | 44-45 | -22.3 | >= -3 | mm | tool | between keys (at frame 44.5, as an engine interpolates); at the keys themselves the deepest is -22.3 mm |
| S3 | turn | R | pop | 35 | 9.6 | <= 5 (6x the clip's median, at least 5) | m/s2 | tool | foot path jolt at a lift: the clip's median is 0.6 m/s2 (its feet are mostly still), so the limit is the floor of 5 |
| S3 | turn | R | pop | 58 | 8.4 | <= 5 (6x the clip's median, at least 5) | m/s2 | tool | foot path jolt at a plant: the clip's median is 0.6 m/s2 (its feet are mostly still), so the limit is the floor of 5 |
| S3 | turn | R | shaft_squeeze | 0, 12-22, 29-34, 88-93, 105-115 | 0.341 | >= 0.4 | edge ratio | tool | the shaft's shortest edge against rest where the ankle bends 45 deg or less, worst at frame 88 (ankle 45 deg) |
| S3 | turn | R | shaft_squeeze_over_45 | 1-11, 23-28, 41-47, 50-87, 94-104 | 0.313 | >= 0.4 | edge ratio | tool | the shaft's shortest edge where the ankle bends past 45 deg (73 frames, largest 56 deg), worst at frame 59 (ankle 52 deg) |
| S3 | turn | R | toe_twist | 0-115 | 22.7 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -10, roll -23 deg), worst at frame 52 |
| S3 | victory_celebration | - | cloth_drift | 15 | 16.25 | <= 5 | mm | tool | cloth (sweater_bib) slides 16.25 mm (p95 15.86) against bell, which rides Spine01; worst at frame 15 |
| S3 | victory_celebration | - | cloth_drift | 15 | 13.31 | <= 5 | mm | tool | cloth (sweater_bib) slides 13.31 mm (p95 13.31) against bib_pocket_tool, which rides Waist; worst at frame 15 |
| S3 | victory_celebration | - | cloth_drift | 112 | 6.35 | <= 5 | mm | tool | cloth (sweater_bib) slides 6.35 mm (p95 6.35) against strap_buckles#1, which rides L_Clavicle; worst at frame 112 |
| S3 | victory_celebration | - | cloth_drift | 29 | 8.1 | <= 5 | mm | tool | cloth (sweater_bib) slides 8.1 mm (p95 6.27) against strap_buckles#2, which rides R_Clavicle; worst at frame 29 |
| S3 | victory_celebration | - | cloth_drift | 113 | 5.96 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.96 mm (p95 3.45) against strap_buckles#3, which rides Spine01; worst at frame 113 |
| S3 | victory_celebration | - | cloth_drift | 28 | 5.56 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.56 mm (p95 5.56) against strap_buckles#4, which rides R_Clavicle; worst at frame 28 |
| S3 | victory_celebration | - | hard_part_rigidity |  | 3.8 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 22.7 mm from its main bone Spine01, worst at frame 15 |
| S3 | victory_celebration | - | hard_part_rigidity |  | 8.6 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 14.3 mm from its main bone Waist, worst at frame 15 |
| S3 | victory_celebration | - | hard_part_rigidity |  | 5.1 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 23.1 mm from its main bone L_Clavicle, worst at frame 53 |
| S3 | victory_celebration | - | hard_part_rigidity |  | 7.4 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 23.9 mm from its main bone R_Clavicle, worst at frame 93 |
| S3 | victory_celebration | - | hard_part_rigidity |  | 11.1 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 41.2 mm from its main bone Spine01, worst at frame 33 |
| S3 | victory_celebration | - | hard_part_rigidity |  | 11.9 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 51.2 mm from its main bone R_Clavicle, worst at frame 62 |
| S3 | victory_celebration | - | hard_part_rigidity |  | 4.2 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 6.8 mm from its main bone R_Thigh, worst at frame 15 |
| S3 | victory_celebration | - | hard_part_rigidity |  | 4.2 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 8.7 mm from its main bone L_Thigh, worst at frame 17 |
| S3 | victory_celebration | L | half_frame_drift | 0-170 | 30.47 | <= 5 | mm | tool | read between keys; 30.5 mm at the keys |
| S3 | victory_celebration | L | half_frame_penetration | 18-19 | -10.69 | >= -3 | mm | tool | between keys (at frame 18.5, as an engine interpolates); at the keys themselves the deepest is -10.7 mm |
| S3 | victory_celebration | L | knee_side | 11-21 | -13.8 | within +-10 | deg | tool | bending sideways (relative to the rest pose) |
| S3 | victory_celebration | L | toe_twist | 0-170 | 20.1 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 20, roll -7 deg), worst at frame 93 |
| S3 | victory_celebration | R | half_frame_drift | 0-170 | 30.89 | <= 5 | mm | tool | read between keys; 30.9 mm at the keys |
| S3 | victory_celebration | R | half_frame_penetration | 16-17 | -10.49 | >= -3 | mm | tool | between keys (at frame 16.5, as an engine interpolates); at the keys themselves the deepest is -10.5 mm |
| S3 | victory_celebration | R | knee_side | 14-19 | 11.3 | within +-10 | deg | tool | bending sideways (relative to the rest pose) |
| S3 | victory_celebration | R | toe_twist | 0-170 | 23.9 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -24, roll 11 deg), worst at frame 64 |
| S3 | walk | - | cloth_drift | 57 | 7.96 | <= 5 | mm | tool | cloth (sweater_bib) slides 7.96 mm (p95 7.87) against bell, which rides Spine01; worst at frame 57 |
| S3 | walk | - | cloth_drift | 7 | 8.5 | <= 5 | mm | tool | cloth (sweater_bib) slides 8.5 mm (p95 8.5) against bib_pocket_tool, which rides Waist; worst at frame 7 |
| S3 | walk | - | cloth_drift | 5 | 7.69 | <= 5 | mm | tool | cloth (L_sock) slides 7.69 mm (p95 7.64) against L_boot, which rides the boot's own skinning; worst at frame 5 |
| S3 | walk | - | cloth_drift | 23 | 9.52 | <= 5 | mm | tool | cloth (R_sock) slides 9.52 mm (p95 9.28) against R_boot, which rides the boot's own skinning; worst at frame 23 |
| S3 | walk | - | hard_part_rigidity |  | 3.2 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 7.4 mm from its main bone Spine01, worst at frame 58 |
| S3 | walk | - | hard_part_rigidity |  | 5.4 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 6.5 mm from its main bone Waist, worst at frame 43 |
| S3 | walk | - | hard_part_rigidity |  | 4.4 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 14.1 mm from its main bone L_Clavicle, worst at frame 7 |
| S3 | walk | - | hard_part_rigidity |  | 3.4 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 14.0 mm from its main bone R_Clavicle, worst at frame 59 |
| S3 | walk | - | hard_part_rigidity |  | 8.7 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 22.1 mm from its main bone Spine01, worst at frame 6 |
| S3 | walk | - | hard_part_rigidity |  | 11.8 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 37.7 mm from its main bone R_Clavicle, worst at frame 59 |
| S3 | walk | - | hard_part_rigidity |  | 3.6 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 5.5 mm from its main bone R_Thigh, worst at frame 26 |
| S3 | walk | - | hard_part_rigidity |  | 3.8 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 7.6 mm from its main bone L_Thigh, worst at frame 50 |
| S3 | walk | L | half_frame_drift | 26-43 | 47.81 | <= 5 | mm | tool | read between keys; 47.8 mm at the keys |
| S3 | walk | L | half_frame_drift | 60-70, 1-9 | 28.84 | <= 5 | mm | tool | read between keys; 28.8 mm at the keys |
| S3 | walk | L | half_frame_penetration | 63-64 | -18.62 | >= -3 | mm | tool | between keys (at frame 63.5, as an engine interpolates); at the keys themselves the deepest is -18.6 mm |
| S3 | walk | L | knee_pop | 24, 57-58 | 7771.0 | <= 6000 | deg/s2 | tool | the knee snaps straight: bend 21.9 -> 7.6 -> 1.8 deg on frames 56-58 (straightening at 430 deg/s, then at 171 deg/s) |
| S3 | walk | L | swing_ankle | 12-18 | 32.6 | within +-15 | deg | tool | pulled up |
| S3 | walk | L | swing_ankle | 46-53 | 28.4 | within +-15 | deg | tool | pulled up |
| S3 | walk | L | toe_twist | 0-70 | 17.0 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw 5, roll 17 deg), worst at frame 66 |
| S3 | walk | R | half_frame_drift | 8-27 | 47.84 | <= 5 | mm | tool | read between keys; 47.8 mm at the keys |
| S3 | walk | R | half_frame_drift | 43-62 | 40.25 | <= 5 | mm | tool | read between keys; 40.2 mm at the keys |
| S3 | walk | R | half_frame_penetration | 46-47 | -19.67 | >= -3 | mm | tool | between keys (at frame 46.5, as an engine interpolates); at the keys themselves the deepest is -19.5 mm |
| S3 | walk | R | knee_pop | 6, 27, 41 | 9607.0 | <= 6000 | deg/s2 | tool | the knee snaps straight: bend 17.3 -> 5.6 -> 4.6 deg on frames 40-42 (straightening at 350 deg/s, then at 29 deg/s) |
| S3 | walk | R | swing_ankle | 66-70, 1-4 | 29.8 | within +-15 | deg | tool | pulled up |
| S3 | walk | R | swing_boot_clearance | 66-70, 1-4 | -4.1 | >= 0 | mm | tool | some part of the boot touches the floor in mid-swing |
| S3 | walk | R | toe_twist | 0-70 | 17.6 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -4, roll -18 deg), worst at frame 40 |
| S3 | wave_goodbye_01 | - | cloth_drift | 49 | 12.93 | <= 5 | mm | tool | cloth (sweater_bib) slides 12.93 mm (p95 12.89) against bell, which rides Spine01; worst at frame 49 |
| S3 | wave_goodbye_01 | - | cloth_drift | 117 | 12.48 | <= 5 | mm | tool | cloth (sweater_bib) slides 12.48 mm (p95 12.48) against bib_pocket_tool, which rides Waist; worst at frame 117 |
| S3 | wave_goodbye_01 | - | cloth_drift | 90 | 5.49 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.49 mm (p95 5.49) against strap_buckles#1, which rides L_Clavicle; worst at frame 90 |
| S3 | wave_goodbye_01 | - | cloth_drift | 123 | 5.6 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.6 mm (p95 4.49) against strap_buckles#2, which rides R_Clavicle; worst at frame 123 |
| S3 | wave_goodbye_01 | - | cloth_drift | 90 | 5.1 | <= 5 | mm | tool | cloth (sweater_bib) slides 5.1 mm (p95 4.15) against strap_buckles#3, which rides Spine01; worst at frame 90 |
| S3 | wave_goodbye_01 | - | cloth_drift | 82 | 5.97 | <= 5 | mm | tool | cloth (R_sock) slides 5.97 mm (p95 5.85) against R_boot, which rides the boot's own skinning; worst at frame 82 |
| S3 | wave_goodbye_01 | - | hard_part_rigidity |  | 3.7 | <= 1 | mm | tool | bell bends (largest gap from its own best rigid motion); it strays 14.3 mm from its main bone Spine01, worst at frame 142 |
| S3 | wave_goodbye_01 | - | hard_part_rigidity |  | 9.3 | <= 1 | mm | tool | bib_pocket_tool bends (largest gap from its own best rigid motion); it strays 15.8 mm from its main bone Waist, worst at frame 27 |
| S3 | wave_goodbye_01 | - | hard_part_rigidity |  | 5.8 | <= 1 | mm | tool | strap_buckles#1 bends (largest gap from its own best rigid motion); it strays 19.4 mm from its main bone L_Clavicle, worst at frame 36 |
| S3 | wave_goodbye_01 | - | hard_part_rigidity |  | 3.7 | <= 1 | mm | tool | strap_buckles#2 bends (largest gap from its own best rigid motion); it strays 21.8 mm from its main bone R_Clavicle, worst at frame 154 |
| S3 | wave_goodbye_01 | - | hard_part_rigidity |  | 8.3 | <= 1 | mm | tool | strap_buckles#3 bends (largest gap from its own best rigid motion); it strays 25.9 mm from its main bone Spine01, worst at frame 35 |
| S3 | wave_goodbye_01 | - | hard_part_rigidity |  | 13.3 | <= 1 | mm | tool | strap_buckles#4 bends (largest gap from its own best rigid motion); it strays 49.0 mm from its main bone R_Clavicle, worst at frame 154 |
| S3 | wave_goodbye_01 | - | hard_part_rigidity |  | 8.8 | <= 1 | mm | tool | R_pocket_tool#2 bends (largest gap from its own best rigid motion); it strays 12.0 mm from its main bone R_Thigh, worst at frame 120 |
| S3 | wave_goodbye_01 | - | hard_part_rigidity |  | 2.5 | <= 1 | mm | tool | L_pocket_oil_can bends (largest gap from its own best rigid motion); it strays 4.7 mm from its main bone L_Thigh, worst at frame 63 |
| S3 | wave_goodbye_01 | L | half_frame_penetration | 148-149 | -3.31 | >= -3 | mm | tool | between keys (at frame 148.5, as an engine interpolates); at the keys themselves the deepest is -3.3 mm |
| S3 | wave_goodbye_01 | L | toe_twist | 0-60, 146-197 | 10.2 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -0, roll 10 deg), worst at frame 163 |
| S3 | wave_goodbye_01 | R | toe_twist | 0-197 | 12.9 | <= 5 | deg | tool | the toes turned against the foot off the boot's side axis (yaw -2, roll -13 deg), worst at frame 60 |
