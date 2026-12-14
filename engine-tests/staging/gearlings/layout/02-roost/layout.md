# 02 · Rafi’s roost

Layout for the opening visit. Game metres are (x east, y up, z south). North is up on the [plan](top-down.jpg). A friend’s position is its floor pivot. A box position is its centre. The [reach table](reach-table.md) lists the boy’s feet, working shoulder, contact and distance for every hand action. The complete dimensions, rotations, views and caption reservations are in [asks.json](asks.json).

## What to build

- Keep the deck at x −2.30…2.30, z −1.60…1.00, top 0.116. The surrounding dry paving is at 0.060. Keep a clear way south of the deck for crossing between the board and the bells. Leave x 2.35…4.35, z 1.55…2.85 free for groups found early, off the pads.
- Keep the two rows of five pads, in order from the left as seen from the south. Centres x −1.28, −0.64, 0, 0.64, 1.28, z −0.274. Tops are at 1.200 and 0.400. Each pad is 0.436 wide and 0.060 thick. Make the upper row **0.240 deep** to clear the boy’s rising hand, with 0.020 in front of a folded friend. The lower row is 0.436 deep. Folded friends are upright 0.200 blocks, faces south, clasps down.
- Replace the decorative overhead set and the angled rack with **one** set facing south. The two rows run along x at −5.05, −4.69, −4.33, −3.97, −3.61 on the west paving. Shell axes are at z 0.240 with lips at y 0.955 and 0.555. Each marked plate is 0.182 × 0.156 × 0.020, centred at z 0.369, y 1.030 (1–5) or 0.630 (6–10). Fingers meet the bottom of that plate’s front face, below its digit. In play all ten are equally available. An unnumbered chime at (1.714, 2.250, −0.030) rings once on the accepted ten. It takes no extra hand action.
- Put the board centre at (4.100, 0.820, 0.315), facing south. Face 0.524 × 0.560, visible past the watchers. The opaque 3.26 × 0.74 cover stays at (0, 1.24, −0.06), with its return above the folded row. Leave all five present behind it. The side hook at (1.72, 0.96, −0.062) holds Rafi’s whistle at (1.72, 0.90, 0.02).
- At pad 4 the climbing post is at x 0.956, z −0.010. The lip top is 1.210, 0.150 square. Put both wheel guides at x 0.784 and 1.128, front z 0.045, matching the 0.344 wheel spacing. The crawler’s local forward axis points up, with pivot (0.956, 0.875, 0.045). Its highest wheel edge is at y 1.1305, below the pad. The hook mounts on its body and comes over the lip, underside 1.210, returning down the back face at z −0.085. Only the crawler climbs. The boy and Rafi watch from the west.
- Leave the flyer’s 0.772 span clear at (2.52, 1.44, 0.35). Allow x 1.95…3.15 and z 0…1.15 for the fold **before** moving between pads 0.640 apart.
- Keep the fence between x 2.50 and 3.95 at z −1.65. Grabber (2.821, 0.060, −1.155) and boat (3.470, 0.060, −1.125) wait there through acceptance of eight. Rusty and the tractor stand on the paving at x −0.020 and 0.866, z 2.110. Only after acceptance do the watchers come to x 0.790 and 1.720 on that same line. A miss restores the line and saved seats.
- The rotated hull, paddles and rudder occupy x 3.180…3.766 and z −1.565…−0.706 by the fence. At the line they occupy x 1.349…2.102 and z 1.660…2.542. The closest fence clearance is 0.035. The line is at least 0.458 beyond the deck kerb. The spot code checks all four footprint corners using the unequal fore and aft extents in each size record.

## Search poses

On the bakery roof, keep the trellis exit (−21.255, 3.611, −2.6) free. Use the existing flat roof markers for the crawler (−21.535, 3.611, −1.75) and flyer (−21.335, 3.611, −3.4). The snag is represented by caught cord and two removable pins west of the friends. Grip centres are at x −22.08 and −21.88, y 4.121, at each friend’s z. This reserves room to free them. It does not prescribe another puzzle.

At the pier, use the built barrel’s floor pivot (26.2624, 1.027, 13.0421), turned −90°. The proxy follows the 0.88 × 0.95 × 0.90 open barrel used in the greybox. Use the west hoop at y 1.747 and the one-metre east push in `engine-tests/greybox/src/spots.mjs`. This differs from the small 01-dock proxy. No change to the dock spot. Frame 13 reserves the hopper’s free position on this pier. The hopper lane reported a stop on the return across the gap and crates. Keep the barrel here pending review. These frames make no claim about escape motion or the return route.

## Viewing order

The first five filenames preserve the original owner views. Follow this sequence to see each decision before its result. The close views use the same scene from a second camera.

| Frames | Beat |
|---|---|
| 01 → 06 → 07 | Touch the three in any order, choose among ten bells, then see Rafi’s first three marks. |
| 08 → 09 → 02 | Release the roof snags. Watch the crawler hang by its hook as the flyer waits clear of the stand. |
| 10 → 11 | Show the accepted four before seating the flyer. Five are uncovered. |
| 12 → 13 | Start and end of the barrel push. The return needs separate review. |
| 14 → 15 → 03 | Walk to tap the board, walk back and touch the waiting hopper. Only after that touch does it jump and the upper row go under cover. Frame 03 is the result. |
| 16 → 04 → 17 → 18 | Choose with two in line. Seven seats Rusty alone. Reset to six. Eight seats both and updates the board. |
| 19 → 05 → 20 → 21 | Choose with the last two in line. Nine leaves the boat waiting. Reset to eight. Ten seats both, sounds the chime and uncovers the full stand. |
| 22 → 23 | Recount all ten separately, one event per friend. Then take the whistle from its hook beside Rafi. |

## Checks

The [screen report](layout-check-report.json) covers all 23 frames and 268 targets with default all-pairs spacing. A folded friend and its seat count as one target. The empty pads are checked separately. The board and ten numbered plates remain individual targets. The 57 hand rows include repeated opportunities in the three choice views. Each has its own stand, side and action. The low row contact is at the top front edge, y 0.600. Upper touches are below the eyes, y 1.250. The stand-ins leave the digits and folded faces visible. The palm or glove overlaps the intended contact at the hopper, barrel and whistle. The pictures show poses. The final fitted assets and continuous motion need a separate check.

Sources are PLAN sections 1–2, the owner cards for the crawler, Rusty, hopper, rover and boat, CHECK-FINAL lines 278–284, and PICTURES 01, 02, 05, 07 and 08. The dimensions and landmarks are built layout proxies. The world lead still chooses whether to use the untried roost frame. Keep the movement and scripted feedback rules with staging.
