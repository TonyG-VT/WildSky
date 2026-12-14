# 02 · Rafi's Roost — Work-Spot Layout

**Base world:** `aw-haven-way-in@25.2.0` (`dist/morning-assets/wayIn.glb` + `island.glb`).
**Axes:** Game metres (`+X` east, `+Y` up, `+Z` south). Blender conversion: `(X, Y, Z) = (x, -z, y)`.
**Word rule:** Always call them **pads**, never perches.

## Files in this folder

- `top-down.jpg` — Annotated straight-down orthographic plan with reach rings, flyer open-space fold zone, early-find yard wait zone, whistle home, and camera frustums.
- `frames/01-opening-three.jpg` — Opening count (Picture 07): folded cream lift, charcoal rover, yellow Sunny on upper pads 1–3, other 7 pads vacant, slate blank, boy touching rover once.
- `frames/02-crawler-climb-flyer-open.jpg` — Count on (Picture 01): pads 1–3 occupied, slate shows `3` with three marks, green crawler hooking the climbing post lip beside pad 4 on its way up (not seated yet), rose flyer (`77.2 cm` span) hovering in open space clear of `64 cm` pads before folding.
- `frames/03-hopper-pad-six.jpg` — Count on from five (Picture 05): opaque cloth covering all five upper pads, slate shows `5` with five tally marks (no `6`), midnight-blue hopper alone on lower pad 6.
- `frames/04-rusty-bell-seven.jpg` — Bell 7 trial (Picture 02): boy rings bell `7`; upper five covered, slate `5`, hopper on pad 6, burnt-orange Rusty folded on pad 7, plum tractor waiting alone in line, poppy-red grabber and sea-blue paddle boat watching off to the right by the fence.
- `frames/05-boat-bell-nine.jpg` — Bell 9 trial (Picture 08): boy rings bell `9`; upper five covered, slate `8` with eight marks, hopper / Rusty / tractor / grabber on pads 6–9, pad 10 empty, blue paddle boat waiting alone on firm ground.
- `asks.json`, `layout-check.json` (`check_frame_layout.py` exit 0, 0 flags across all 5 frames).

## Library check

- `aw-roost-frame@1.0.0` (`untried`): `3.87 × 1.68 × 0.53 m`, ten markers named `perch-spot.01`..`.10` at `y = 0.40 m` and `1.20 m`. Play says **pads**, not perches. Left for the world lead to accept/rename or replace.
- `aw-perch@1.0.0` (`untried`): legacy perch part — do not treat as passed.
- `aw-chalk-board@1.0.0` (`passed`): already built into `wayIn.glb` at `(3.68, 0.82, 0.31)`.
- `aw-barrel@1.0.0` (`passed`): stays on the pier `(26.2624, 1.027, 13.0421)` until the hopper lane proves or fails the return route.
- **Overhead bells reach conflict found in `wayIn.glb`**: the existing decorative bell bar across the top of the roost frame hangs at `y ≈ 1.76 m` (`0.91 m` above the 1.25 m boy's shoulder — completely unreachable!). This layout places a dedicated accessible **10-bell rack** on the west edge of the deck (`x = -2.60..-2.05, z = 0.12..1.48`) with two rows at `y = 0.96 m` (bells 1–5) and `y = 0.62 m` (bells 6–10), all within easy reach (`0.45–0.47 m` lean from stand). World lead should keep bells 1–10 at this reachable height (or provide pull cords down to `y = 0.85–1.05 m`).

## Pieces and stand-in sizes

| Piece | Game position `(x, y, z)` | Blender `(X, Y, Z)` | Dimensions (cm) | Notes |
|---|---|---|---|---|
| Wooden roost deck | `x -2.30..+2.30, y 0.116, z -1.60..+1.00` | `x -2.3..+2.3, Y -1..+1.6, Z 0.116` | `460 × 260` | Built in `wayIn.glb`; surrounding cobbles `y = 0.06` |
| Upper pads 1–5 | `x = -1.28, -0.64, 0.00, +0.64, +1.28; y = 1.20; z = -0.274` | same X, `Y +0.274, Z 1.20` | `64 cm` pitch, `20 cm` folded blocks | Folded faces outward (`+Z`), clasps down |
| Lower pads 6–10 | `x = -1.28, -0.64, 0.00, +0.64, +1.28; y = 0.40; z = -0.274` | same X, `Y +0.274, Z 0.40` | `64 cm` pitch, `20 cm` folded blocks | Folded faces outward (`+Z`), clasps down |
| Accessible 10-bell rack | `x -2.60..-2.05, y 0.62 & 0.96, z 0.12..1.48` | `x -2.60..-2.05, Y -1.48..-0.12` | `150 L × 116 H`, bells `10 Ø × 12 H` | 1–5 upper (`0.96 m`), 6–10 lower (`0.62 m`); equal appearance, no pre-cued bell |
| Upper-row opaque cover | `(0.00, 1.24, -0.06)` | `(0.00, +0.06, 1.24)` | `326 × 74 × 6` front skirt | Completely hides all five upper pads when gust drops it (zero peeking) |
| Rafi's chalk slate | `(3.68, 0.82, 0.315)` | `(3.68, -0.315, 0.82)` | `44 × 48` face | Built in `wayIn.glb`; blank → `3` → `5` → `8` → `10` only on accepted counts |
| Climbing post & brass lip (pad 4) | `(+0.82, 0.64, +0.04)`, lip `y = 1.18` | `(+0.82, -0.04, 0.64)` | `10 × 105 × 10`, lip `15 × 6 × 15` | Real lip beside pad 4 for the `30.4 cm` crawler's hook |
| Flyer open-space fold zone | `x +1.95..+3.15, y 1.44, z 0.00..+1.15` | `x +1.95..+3.15, Y -1.15..0, Z 1.44` | `120 × 115` open air | Flyer's `77.2 cm` rotor span folds here BEFORE entering `64 cm` pad pitch |
| Watch fence | `x +2.50..+3.95, y 0.06..0.90, z -1.65` | `x +2.50..+3.95, Y +1.65, Z 0.06..0.90` | `155 L × 90 H` | Grabber (`0.367×0.578×0.636 m`) and boat (`0.408×0.340×0.784 m`) watch on firm ground here |
| Whistle home | `(+1.72, 0.96, -0.02)` | `(+1.72, +0.02, 0.96)` | Hook + `11 cm` whistle | Mounted on east roost post; boy borrows whistle after recount |
| Early-find yard wait zone | `x +2.35..+4.35, y 0.06, z +1.55..+2.85` | `x +2.35..+4.35, Y -2.85..-1.55, Z 0.06` | `200 × 130` cobbles | Any group discovered early waits here off the pads until its teaching turn |

## Boy stands, reaches, and division of work

### What the boy can touch
- **Upper pads 1–5 (`y = 1.20 m`)**: Standing at `z = +0.18..+0.24` (`0.45 m` south of pad face `z = -0.174`), each pad sits `0.38 m` above his shoulder (`0.97 m` world) — right at his upper tap/lean envelope (`0.55 m` diagonal from `(-0.90, 0.116, 0.24)`, dropping to `0.42 m` when he steps one pace closer directly in front of each pad). He steps along `x = -1.28..+1.28` to tap each occupied friend once.
- **Lower pads 6–10 (`y = 0.40 m`)**: Stepping in front of pad 6 (`(-1.62, 0.116, 0.18)`) and crouching/leaning reaches the `0.50 m` top of the folded hopper cleanly.
- **Bells 1–10 (`y = 0.62 & 0.96 m`)**: Standing at `(-1.88, 0.06, 1.24)` to `(-1.78, 0.06, 1.48)`, bells 7 (`0.468 m`) and 9 (`0.451 m`) sit inside lean reach; stepping along the 1.5 m rack brings every bell 1–10 within `0.32–0.47 m`.
- **Rafi's slate (`(3.68, 0.82, 0.315)`)**: `5.21 m` east of pad 6 — boy walks over to tap `5` on the slate, then walks/turns to tap the hopper on pad 6.
- **Whistle home (`(1.72, 0.96, -0.02)`)**: At shoulder height (`y = 0.96 m`) on the east post — easy arm reach (`~0.30 m`) once boy walks beside it.

### What only the friends can do
- **Crawler** (`0.391 × 0.304 × 0.511 m`): Climbs the vertical post and hooks the lip beside pad 4 (`y = 1.18 m`, `2.86 m` from boy's watching stand) to reach the upper row.
- **Flyer** (`0.772 × 0.399 × 0.574 m`): Hovers in the open-space fold zone (`x = 2.52, y = 1.44`) to fold its `77.2 cm` rotors down to a `20 cm` block before entering pad 5 (`64 cm` pitch).
- **Hopper** (`0.404 × 0.326 × 0.370 m`): Jumps onto pad 6 (`44 cm` check rise; pier return proved separately by the hopper lane).
- **Rusty, tractor, grabber, boat**: Enter the waiting line in pairs, park individually on `7` / `9` or together on `8` / `10`, and wait clearly outside on a short bell trial.

### Measured shoulder reach table (from `asks.json`)

| Ask | Target | Owner | Shoulder | Point `(x, y, z)` | 3D dist | Horiz dist | Kind | Result |
|---|---|---|---|---|---:|---:|---|---|
| `01-opening-three` | Pad 1 · Folded lift | Boy | L | `(-1.28, 1.24, -0.174)` | `0.565 m` | `0.496 m` | tap | Step 15 cm north/west -> fits (lean) |
| `01-opening-three` | Pad 2 · Folded rover | Boy | R | `(-0.64, 1.24, -0.174)` | `0.554 m` | `0.490 m` | tap | Step 10 cm north -> fits (lean) |
| `01-opening-three` | Pad 3 · Folded Sunny | Boy | R | `(0.00, 1.24, -0.174)` | `0.971 m` | `0.936 m` | tap | Step east along row |
| `02-crawler-climb-flyer-open` | Crawler hooking post lip | **Crawler only** | R | `(0.78, 1.24, 0.06)` | `2.857 m` | `2.845 m` | tap | Friend-only climb & hook |
| `03-hopper-pad-six` | Pad 6 · Folded hopper | Boy | R | `(-1.28, 0.50, -0.174)` | `0.658 m` | `0.466 m` | tap | Crouch/lean -> fits |
| `03-hopper-pad-six` | Rafi slate (`5`) | Boy | R | `(3.68, 0.82, 0.32)` | `5.213 m` | `5.211 m` | tap | Walk to slate first, then tap hopper |
| `04-rusty-bell-seven` | Bell 7 | Boy | R | `(-2.21, 0.62, 1.09)` | `0.468 m` | `0.366 m` | tap | **fits (lean)** |
| `05-boat-bell-nine` | Bell 9 | Boy | L | `(-2.10, 0.62, 1.37)` | `0.451 m` | `0.343 m` | tap | **fits (lean)** |

## Task cameras (1920 × 1080, bottom 12% caption reserve)

| Ask | Eye `(x, y, z)` | Aim `(x, y, z)` | vFOV | Safe box |
|---|---|---|---:|---|
| `01-opening-three` | `(0.65, 2.38, 6.20)` | `(0.65, 0.88, 0.00)` | `40°` | `3%..97% × 4%..88%` |
| `02-crawler-climb-flyer-open` | `(0.75, 2.28, 6.50)` | `(0.75, 0.92, 0.00)` | `40°` | `3%..97% × 4%..88%` |
| `03-hopper-pad-six` | `(0.65, 2.25, 6.20)` | `(0.65, 0.86, 0.00)` | `40°` | `3%..97% × 4%..88%` |
| `04-rusty-bell-seven` | `(0.65, 2.08, 6.75)` | `(0.65, 0.86, 0.10)` | `41°` | `3%..97% × 4%..88%` |
| `05-boat-bell-nine` | `(0.65, 2.08, 6.75)` | `(0.65, 0.86, 0.10)` | `41°` | `3%..97% × 4%..88%` |

*(Rafi stands beside the boy near `(-1.22, 0.116, 0.84)` on beat 2; no T-posing placeholder character is rendered in `frames/02-crawler-climb-flyer-open.jpg`.)*

## For the world lead

- Keep ten **pads** at `64 cm` pitch (`x = -1.28..+1.28, z = -0.274`, upper `y = 1.20 m`, lower `y = 0.40 m`) — accept/rename `aw-roost-frame@1.0.0` markers from `perch-spot` to pads, or replace the frame.
- Provide reachable **bells 1–10** at `y = 0.62–0.96 m` on the west side of the roost (the existing overhead bar at `y = 1.76 m` is out of the 1.25 m boy's reach).
- Build the opaque upper-row cover (`3.26 × 0.74 m`, zero peeking), the pad-4 climbing post with lip (`y = 1.18 m`), the east watch fence (`x = 2.50..3.95, z = -1.65`), and the brass whistle home at `(1.72, 0.96, -0.02)`.
- Leave clear open space (`x = 1.95..3.15, z = 0..1.15`) for the flyer's `77.2 cm` span to fold before pad 5, and firm ground (`x = 2.35..4.35, z = 1.55..2.85`) for early-found groups waiting off the pads.
- Leave the pier barrel on the pier `(26.2624, 1.027, 13.0421)` until hopper lane review.

## For the staging lane

- Roost is a warm-up (scores nothing). Any group may be found early and wait in the yard wait zone off the pads until its teaching turn.
- Example pad order: lift, rover, Sunny (pads 1–3), crawler (pad 4), flyer (pad 5), hopper (pad 6), Rusty (pad 7), tractor (pad 8), grabber (pad 9), boat (pad 10). Never show the fifth seated during the fourth arrival; never cue the right bell; never uncover the five until exact bell `10`.
- Keep all ten bells equally visible and un-highlighted before choice; isolate the chosen bell only during/after the boy's tap.
