# 01 · Dock — Work-Spot Layout

**Base world:** `aw-haven-way-in@25.2.0` (`dist/morning-assets/wayIn.glb` + `island.glb`).
**Axes:** Game metres (`+X` east, `+Y` up, `+Z` south). Blender conversion: `(X, Y, Z) = (x, -z, y)`.
**Boy model measured:** Passed 1.25 m dressed boy (`char-child-outfit@1.0.0`, `17b-wear.glb`), sole offset `+0.0175 m`, shoulders at `±0.0935 m` laterally and `0.8524 m` above soles. Reach bars: easy arm `0.316 m` grip / `0.394 m` tap; natural lean `0.44 m` grip / `0.52 m` tap.

## Files in this folder

- `top-down.jpg` — Annotated straight-down orthographic plan with reach rings and camera frustums.
- `frames/01-arrival-jump.jpg` — Arrival beat: run-up and jump across the unmarked 1.40 m gap (no Gearling, no jump help).
- `frames/02-week-later-stick.jpg` — Week-later beat (Picture 14): boy alone with Tassel aligning the bare zero end of his notched 2.00 m stick with the near lip at `x = 19.30` (7th notch hits far lip `x = 20.70`, 3 intervals overhang to `x = 21.30`).
- `frames/03-week-later-planks.jpg` — Week-later plank choices laid flat clear of the walk on the west gravel landing (`1.60`, `1.40`, `1.00 m`, all `0.80 m` wide).
- `asks.json` — Machine-readable ask list, cameras, boy stands, and measured shoulder reaches.
- `layout-check.json` — Screen-space layout targets verified by `check_frame_layout.py` (exit 0, 0 flags across 3 frames).

## Library check

- `aw-haven-way-in@25.2.0`: already carries the exact **1.40 m** open gap (`x = 19.30..20.70, z = 12.00..14.00, y = 0.00`). No extra lip geometry needed.
- `aw-barrel@1.0.0` (`passed`): pier barrel remains on the pier at `(26.2624, 1.027, 13.0421)`. The hopper's pier return is not invented here; moving the barrel to the town side waits on review only if the hopper lane's proof fails.
- `aw-mara-measuring-stick@1.0.0` (`untried`): old 1.48 m sliding-collar stave — **do not use**. The week-later stick is the boy's notched bare **2.00 m** blank (`10` unnumbered end notches every `20 cm`, bare zero end).

## Pieces and stand-in sizes

| Piece | Game position `(x, y, z)` | Blender `(X, Y, Z)` | Dimensions (cm) | Notes |
|---|---|---|---|---|
| Open gap | `x 19.30..20.70, y 0.00, z 12.00..14.00` | `x 19.30..20.70, Y -14..-12, Z 0` | `140 × 200` open | Same opening on arrival and week-later visits |
| Lost panel (west) | `(19.65, -0.625, 13.00)` | `(19.65, -13.00, -0.625)` | `70 × 200 × 5` | Unmarked, framed edges, top at `y = -0.60`, no unit seams |
| Lost panel (east) | `(20.35, -0.625, 13.00)` | `(20.35, -13.00, -0.625)` | `70 × 200 × 5` | Unmarked, framed edges, top at `y = -0.60`, no unit seams |
| 2.00 m notched stick | `x 19.30..21.30, y 0.005, z 12.98` | `x 19.30..21.30, Y -12.98, Z 0.005` | `200 × 6.5 × 3` | Bare zero at `x = 19.30`; 7th notch at `20.70`; 3 intervals past (`21.30`); no numerals |
| Plank choice `8` (too long) | `(17.05, 0.055, 11.78)` | `(17.05, -11.78, 0.055)` | `160 × 80 × 5` | Flat on west gravel clear of `x = 18.1` rail post; label hidden until chalk |
| Plank choice `7` (fits) | `(17.15, 0.130, 12.78)` | `(17.15, -12.78, 0.130)` | `140 × 80 × 5` | On two `10 cm` supports (`y = 0.105` top); seats flush `x 19.30..20.70, z 12.60..13.40` |
| Plank choice `5` (too short) | `(17.25, 0.055, 13.78)` | `(17.25, -13.78, 0.055)` | `100 × 80 × 5` | Flat on west gravel (`95 cm` centre spacing across choices) |
| Pier barrel | `(26.2624, 1.387, 13.0421)` | `(26.2624, -13.0421, 1.387)` | `56 Ø × 72 H` | Stays on pier (`deck y = 1.027`) pending hopper lane return proof |
| After-miss retry frame (reserved) | `x 25.50..26.30, y 1.027..1.527, z 13.30..14.10` | `x 25.50..26.30, Y -14.10..-13.30, Z 1.027..1.527` | `80 × 80 × 50` | Shown only after a miss on pier after barrel moves east; `60 cm` flush lips (`x 25.60..26.20`) |

## Boy stands, reaches, and division of work

### What the boy does alone
- **Arrival (`01-arrival-jump`)**: Boy starts east of gap (`x = 22.00..20.70`), takes off near `(21.05, 0.00, 13.00)` facing `-X` (`yaw -90°`), runs and jumps the `1.40 m` gap unassisted. A standstill jump falls short and returns him to solid boards within `2 s`. He climbs the three crate steps (`x = 14.2..15.8`) alone.
- **Week-later measuring (`02-week-later-stick`)**: Boy crouches on the town-side boards at `(18.98, 0.00, 13.48)`, `yaw 132°`, facing the near lip.
- **Week-later plank selection (`03-week-later-planks`)**: Boy walks along the flat west gravel landing (`(18.30, 0.00, 13.68)` to each plank at `x = 17.05..17.25`) to inspect and select the plank matching his chalk number (`7`, `8`, or `5`; `3`, `4`, or `1` on after-miss retry).

### What only a Gearling can do
- **None.** No Gearling appears at the dock on either visit. No jump helper exists.

### Measured shoulder reach table (from `asks.json`)

| Ask | Target | Owner | Shoulder | Point `(x, y, z)` | 3D dist | Horiz dist | Kind | Result |
|---|---|---|---|---|---:|---:|---|---|
| `01-arrival-jump` | Gap run & jump (`1.40 m`) | Boy (locomotion) | — | `x 20.70 → 19.30` | — | `1.400 m` | jump | Run-and-jump only (no jump help) |
| `02-week-later-stick` | Bare stick zero end | Boy (crouched) | L | `(19.30, 0.03, 12.98)` | `0.799 m` (standing hip height) | `0.472 m` | grip | Boy kneels/crouches to deck level (`0.472 m` horiz = fits crouch reach; standing hip height is `0.80 m` above deck) |
| `03-week-later-planks` | Plank `5` (`1.00 m`) | Boy | R | `(17.75, 0.08, 13.70)` | `0.940 m` | `0.536 m` | grip | Step 1 pace west + crouch to pick up |
| `03-week-later-planks` | Plank `7` (`1.40 m`) | Boy | R | `(17.85, 0.155, 12.90)` | `1.069 m` | `0.810 m` | grip | Step 1 pace northwest + crouch |
| `03-week-later-planks` | Plank `8` (`1.60 m`) | Boy | R | `(17.75, 0.08, 12.00)` | `1.844 m` | `1.674 m` | grip | Walk north along gravel landing |

## Task cameras (1920 × 1080, bottom 12% reserved for captions)

| Ask | Eye `(x, y, z)` | Aim `(x, y, z)` | vFOV | Safe box | Why this angle |
|---|---|---|---:|---|---|
| `01-arrival-jump` | `(22.85, 4.45, 16.45)` | `(19.80, 0.05, 12.90)` | `38°` | `3%..97% × 4%..88%` | Inside corridor clearance; shows east lip, west lip, both `70 cm` panels below, crate steps, Tassel, and boy's run-up without railing or bank blocking view |
| `02-week-later-stick` | `(17.15, 3.65, 14.95)` | `(20.15, -0.08, 12.95)` | `38°` | `3%..97% × 4%..88%` | Town-side view (Picture 14): shows bare stick start flush at `19.30`, 7th notch on far lip `20.70`, 3 notches overhanging to `21.30`, both panels below, Tassel, and boy clear of the measuring line |
| `03-week-later-planks` | `(14.20, 3.85, 12.82)` | `(18.15, 0.05, 12.88)` | `44°` | `3%..97% × 4%..88%` | Inside west landing corridor (stays clear of south stone wall `z = 14.6`); frames all three `0.80 m` planks laid flat on gravel plus the open `1.40 m` gap ahead |

## For the world lead

- Keep the existing `1.40 m` open gap (`x = 19.30..20.70, z = 12..14, y = 0`) and build the two unmarked `2.00 × 0.70 × 0.05 m` lost panels suspended at `y = -0.60` with four root grips seated into rock (`z = 12.25, 13.75`).
- Build the six `0.80 m` wide × `0.05 m` thick week-later plank choices (`1.40, 1.60, 1.00 m` for the main gap; `0.60, 0.80, 0.20 m` for after-miss retry), length measured along X, labels hidden until chalked. Keep the three main choices west of `x = 17.95` on the gravel landing so they clear the wooden fence post at `(18.1, 12.0)`.
- Build the bare `2.00 m` notched stick (`10` unnumbered end notches every `20 cm`, bare zero end). Do not reuse `aw-mara-measuring-stick@1.0.0`.
- Leave the pier barrel on the pier at `(26.2624, 1.027, 13.0421)`. Do not move it to the town side until the hopper lane proves or fails the pier return and review approves a move.
- **Keep out:** no Gearling, no jump helper, no printed lengths or highlighted 7th notch, no unit seams on the lost panels.

## For the staging lane

- Keep the owner's walk/jump and camera rules untouched (computer A/D + iPad stick, camera behind after 2 s, no jump assistance from standstill; fall returns boy to starting boards within 2 s).
- On the week-later visit, record chalk (`1–10`) before revealing plank labels `7, 8, 5` (and `3, 4, 1` on retry); cross single file on `z = 12.88..13.12` once `7` seats flush.
- Keep the camera on the layout framing during the measuring and plank-pick beats; hand back live camera cleanly on movement or skip.
