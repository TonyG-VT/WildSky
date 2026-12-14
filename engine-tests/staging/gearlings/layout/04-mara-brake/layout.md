# 04 · Mara’s brake

Build the north-facing console on the south edge of the 18 m landing. The boy turns the low knob, walks around the ladder opening, then pulls the red handle with his left hand. Keep the Gearlings clear of these controls.

All coordinates are game metres in (east, up, south) order. In Blender use (x, −z, y). The builder’s plan is [top-down.jpg](top-down.jpg). The [reach table](reach-table.md) lists each contact, its feet and the working shoulder. Use [asks.json](asks.json) for full precision, the prop rotations, all camera positions and the route. Each star in the table marks a hand contact actually pictured.

## Where the boy can stand

The plan calls for six metres across. I measured that span **along z = −48**, from x −93.85 to −87.85, including the approach to the loft. This is a layout choice. The connecting floor runs from x −90.465 to −87.495 on the strip z −48.612 to −47.373. Keep the passage clear for travel. Put the spare rail away before traversing it.

| Surface | x | z | Use |
|---|---|---|---|
| Outer scaffold survey | −93.99 to −89.90 | −50.59 to −45.31 | Includes edge hardware |
| Working deck within that survey | −93.85 to −89.98 | −50.53 to −45.47 | Continuous walking support around the opening, 3.87 × 5.06 m before exclusions |
| Ladder opening | −92.96 to −92.24 | −46.77 to −45.91 | Exclude this whole area for feet. The actual board lip on the console side extends to z −46.038. |
| Console top | −93.07 to −90.37 | −45.995 to −45.535 | At y 18.765, with the brake extending west |
| Spare bench | −92.725 to −90.475 | −47.98 to −47.72 | Deploy during spare checks only, after the lift and pinned work clear this space |

1. Use the existing ladder. Extend the dismount north to (−92.60, 18, −47.13) before switching to a walk. Follow z −47.13 east to x −91.395 and turn south to z −46.34 for the dial.
2. Return north to z −47.13, walk west to x −93.38 and then south to z −46.35. Face south for the entire pull.
3. Return along the same crossing to load the spares. Walk the line z −47.415 facing north. After each load step back to z −47.13, go to x −91.395 and approach the dial again. The same route works in reverse.

The open hatch is 0.36 m from the crossing. The tightest clearance to the bench holding the spares is 0.305 m at the loading stands. The route uses the 0.30 m walking radius in `windmill-v6-walking.json`. All 18 axis-aligned segments pass the continuous floor-edge, obstacle and hatch tests in [the spot generator](../_kit/spots/04-mara-brake.mjs). I also projected the route centre and 16 samples around that radius onto `walk-scaffold-decks-and-landing.collision` in `windmill-v6-collision.glb`, under `~/ai-runs/aetherwild-world/windmill/game/part-a-v6/`. At most 1 cm between centre samples, 14,565 distinct floor samples landed at y 17.996–18.000.

## Console and pull

Keep the oak bench centre (−91.72, 18.70, −45.765), size 2.70 × 0.13 × 0.46. Retain the short rear struts from the 12 December math handover. Move the loose crate and its collision pieces away from the east trestle before fitting. The lower view uses a plain stand-in for the child.

| Part | Installation |
|---|---|
| Bays 0 through 9 | x = −90.64 − 0.24 × index. Centre each 0.20 m ring at y 19.37, z −45.77. A selected bay has a bright rim and a dark globe until its brace passes. An empty bay has a muted open socket. |
| 0–10 control | Display centre (−91.72, 19.015, −46.045). Turn the **knob below the numeral** at (−91.72, 18.84, −46.075) with the right hand. Reach 0.352095 m. |
| Brake pivot | (−92.97, 18.81, −45.985). Lowered 0.19 m, with a 0.24 m arm and the grip centre 0.135 m north of the arm. Keep the hand on the grip axis through the lift and swing. |
| Grip | Red cylinder 0.075 m across and 0.154 m long, lying north to south. Reach from the **left** shoulder at (−93.2865, 18.8524, −46.35). |

| Frame | Pull | Grip centre | Distance |
|---|---|---|---|
| 05 | Take hold at 12° | (−93.0199, 19.0448, −46.1200) | 0.401219 m |
| 06 | Lift the catch 0.008 m along the arm | (−93.0216, 19.0526, −46.1200) | 0.403936 m |
| 07 | Swing through 31° | (−93.0977, 19.0226, −46.1200) | 0.342775 m |
| 08 | Stop at 50° | (−93.1600, 18.9694, −46.1200) | 0.287401 m |

The catch slides in a straight line. Through the 12° to 50° sweep both x and y decrease and z stays fixed. Bounding each coordinate by its endpoint extrema puts the whole pull within **0.405029 m** of the same shoulder, inside the 0.440 m grip limit. The handle that used to start at y 19.311 was too high even directly beneath it.

## What appears in each view

Keep the upper 54% for the active count, the next 34% for the full console and the bottom 12% for captions. The views stay fixed throughout a pull. All owner frames are 1920 × 1080. The captions in the data are staging text, separate from the pictures.

- **Installed wood.** The top camera looks straight along the actual rotor axis from (−85.3271, 27.4121, −28.7557) at the hub (−85.4242, 25.1874, −44.6000), with an orthographic half-height of 9.55. The generator reads the tilted `windmill_sails` in `dist/morning-assets/mill.glb`. For each mounting plate it clips the sail triangles to that footprint, then seats the plate against the outermost point. Carry these fittings with that node. Four old 1.20 m braces sit at radius 3.55. The 1.00, 0.95 and 1.05 m new braces sit at 6.25. Each bar has a contrasting surround and two end pins. All seven have separate screen targets for paused recount. The boy stays on the landing.
- **Spare wood.** Aim from (−91.665, 19.47, −48.94) to (−91.665, 19.02, −47.80), half-height 0.39, far clip 1.96. This shows the loaded rail alone above the same controls. Its top is y 18.85. Each 0.13 × 0.34 × 0.09 m piece sits on it at y 19.02, z −47.80. Dark centres fill the last needed slots from x −92.55, −92.33, −92.11, −91.89, −91.67. Pale centres fill from x −91.351, −91.131, −90.911. The boy grips the south side from 0.09 m west of each centre, except the easternmost pale piece, which he grips on its east face from 0.215 m east. The two distances are 0.379080 and 0.423683 m. The installed wood stays in place.
- **Controls.** Aim from (−91.81, 20.24, −47.80) to (−91.81, 19.065, −45.92), orthographic half-height 0.625. Use this same lower camera for every count. Keep the ten bays, readout, turn knob and red grip visible.

| Frame order in play | State |
|---|---|
| 03 → 04 → 05–08 | First count with blank readout and empty bays. The example selection of eight appears only after turning the knob. Save on pull before lighting any bay. |
| 01 or 09 | Pause on a miss. Eight set leaves seven lit, one ring dark, two open. Six set leaves one brace unserved. Hold for recount with no equation. |
| 10 | Show the sum only after an exact pull. Clear the sum and lamps for the next count. |
| 11 → 12 → 13 → 02 | Separate spare loads 2 + 3, 5 + 2, 3 + 3 and 5 + 3. Frame 15 shows the hand loading the last piece of the largest set. |
| 14 | Conditional 2 + 2 only, per the math check. |

## Reproduce

From the repository root with port 5606 free, run the following. The first command starts and closes its own local headless renderer. The second rechecks the walk and continuous pull against the saved kit limits.

```sh
K=engine-tests/staging/gearlings/layout/_kit
SPOTS_PORT=5606 node "$K/render-spot.mjs" "$K/spots/04-mara-brake.mjs"
node "$K/spots/04-mara-brake.mjs"
/opt/homebrew/bin/python3 -I ~/.claude/skills/work-spots/scripts/check_frame_layout.py "$K/../04-mara-brake/layout-check.json"
```

All 68 contacts pass. The all-pairs checker found zero flags in 296 projected targets across 15 frames. The five recorded body overlaps are the hand and forearm on the active knob or handle during frames 04–08. The count and readout stay visible. This proof covers static layout, the route and the handle’s arc. The world and staging teams still need to test moving pickup timing, the ladder transfer, the finished character and the installed mechanism together.
