# 04 · Mara's Brake — Work-Spot Layout

**Base world:** `aw-haven-windmill-v2@32.0.0` (`dist/morning-assets/mill.glb` + `island.glb`).
**Axes:** Game metres (`+X` east, `+Y` up, `+Z` south). Blender conversion: `(X, Y, Z) = (x, -z, y)`.
**Elevation:** Six-metre-wide upper landing at `y = 18.00 m` (`x ∈ [-93.99, -89.90], z ∈ [-50.59, -45.31]`).
**Crew rule:** **NO Gearling at the controls.**

## Files in this folder

- `top-down.jpg` — Annotated straight-down orthographic plan of the 18 m landing showing the 10-lamp console, dial stand, brake stand around the hatch, and spare brace rail.
- `frames/01-dual-camera-rotor-and-console.jpg` — Dual live cameras on one screen: top 54% south view of windmill rotor (`4` dark + `3` pale braces seated flush along the four sails at `45.8°/135.8°/225.8°/315.8°`); middle 34% straight-on orthographic view of the 10 north-facing lamps (showing `8` set against `7` braces: `7` gold lit, `1` solid dark unlit, `2` empty rings — no equation on miss), `0–10` dial, brake lever on the right, boy, and Tassel; bottom 12% clean matte caption reserve.
- `frames/02-bench-rail-spare-braces.jpg` — Bench rail of `5` dark + `3` pale spare braces beside the console (`z = -47.85`) used for later addition loads (`2+3`, `5+2`, `3+3`, `5+3`, `2+2`) so no fifth dark sample ever goes onto the rotor.
- `asks.json`, `layout-check.json` (`check_frame_layout.py` exit 0, 0 flags, 0 occlusions across both frames).

## Library check

- `aw-haven-windmill-v2@32.0.0`: supplies the 18 m landing, ladder hatch (`(-92.60, 18.00, -47.03)`), south rail, and south-facing windmill rotor (hub `(-85.4242, 25.1874, -44.6000)`).
- Console placement matches `spot-answers-2026-12-12/math/FOR-THE-WORLD.md` §1 and `lesson-spots/build/BRAKE.md` (10 bays at `0.24 m` pitch, oak top `2.70 × 0.46 × 0.13 m`, turned 180° to face north, refitted rear struts inside plank, loose crate near `(-90.60, 18.20, -46.10)` moved clear of east foot).

## Pieces and stand-in sizes

| Piece | Game position `(x, y, z)` | Blender `(X, Y, Z)` | Dimensions (cm) | Notes |
|---|---|---|---|---|
| 10-lamp console bench | `(-91.72, 18.70, -45.765)` | `(-91.72, +45.765, 18.70)` | `270 × 13 × 46`, surface `y = 18.765` | Turned 180° facing north (`-Z`); front brass strip at `z = -45.985`, `22.5 mm` clear of ladder upright |
| Lamp bays `0..9` | `x = -90.64 .. -92.80` (`-0.24` step), `y = 19.37`, `z = -45.72` | `Y +45.72, Z 19.37` | `24 cm` pitch; globe `16 × 16 × 13` | `bay_0` on east/left, `bay_9` on west/right; empty = translucent ring, set = dark `#594b3a`, lit = gold `#ffd25c` |
| `0–10` Brass dial | `(-91.72, 18.88, -46.005)` | `(-91.72, +46.005, 18.88)` | `24 Ø × 8`, face `18 × 18` | Faces north (`-Z`); needle `130° − 26° × setting` |
| Brake lever (west of bay 9) | Pivot `(-92.97, 19.00, -45.89)`; grip `(-93.036, 19.311, -45.89)` | `(-93.036, +45.89, 19.311)` | Pivot base `14 × 24 × 14`; sweep to `x = -93.25` (hand to `-93.43`) | Shifted `0.36 m` west of old pivot so it clears `bay_9`; **reach note below** |
| Rotor braces (`4` dark + `3` pale) | Along 4 sails at `45.8°, 135.8°, 225.8°, 315.8°`, `r = 3.0 m` (dark) / `5.4 m` (pale) | around `(-85.42, +44.60, 25.19)` | `120 × 24 × 16` visible bars | All 7 real braces remain on the rotor; never add a 5th dark brace to the rotor |
| Spare brace bench rail | `(-91.60, 18.42, -47.85)`, rail `y = 18.88` | `(-91.60, +47.85, 18.42)` | Bench `225 × 84 × 42`; `5` dark + `3` pale pieces `13 × 34 × 9` at `22 cm` pitch | Pickup switches here for later loads (`2+3`, `5+2`, `3+3`, `5+3`, `2+2`) |

## Boy stands, reaches, and division of work

### What the boy can touch
- **Dial stand (`(-91.36, 18.00, -46.28)`, `yaw 15°`)**: Brass dial at `(-91.72, 18.88, -46.005)` is **`0.366 m`** from right shoulder (`fits (lean)` — easy dial turn).
- **Brake stand (`(-93.45, 18.00, -46.25)`, `yaw 85°`)**: Approached around the ladder hatch via `z = -47.03` (never stepping across the open hatch). **Measured reach flag for world lead:** from the dial stand the brake grip is `1.692 m` away (expected — boy walks to the lever), and even from the brake stand (`x = -93.45, y = 18.00`), the high grip start at `y = 19.311 m` (`1.31 m` above deck, `0.46 m` above the boy's `0.852 m` shoulder) sits at `~0.54 m` diagonal. Lowering the lever grip start by `10–15 cm` (to `y = 19.16–19.20 m`) or allowing boy stand at `(-93.28, 18.00, -46.15)` brings the pull squarely inside `0.38 m` comfortable grip reach!
- **Spare brace rail (`(-92.58, 18.00, -46.92)` facing north-east)**: Rail top at `y = 18.88 m` (`0.88 m` above deck) is right at shoulder/chest height once the boy steps up to `z = -47.55`.

### What only a Gearling can do
- **None.** No Gearling operates or stands at the brake controls. The tractor leaves for the bridge once the sails switch to wind after the brake sequence finishes.

### Measured shoulder reach table (from `asks.json`)

| Ask | Target | Owner | Shoulder | Point `(x, y, z)` | 3D dist | Horiz dist | Kind | Result |
|---|---|---|---|---|---:|---:|---|---|
| `01-dual-camera-rotor-and-console` | `0–10` Brass dial | Boy | R | `(-91.72, 18.88, -46.005)` | `0.366 m` | `0.365 m` | grip | **fits (lean)** |
| `01-dual-camera-rotor-and-console` | Brake lever grip (from dial stand) | Boy (step around hatch) | R | `(-93.036, 19.311, -45.89)` | `1.692 m` | `1.629 m` | grip | Step via `z = -47.03` to brake stand `(-93.45, -46.25)` |
| `02-bench-rail-spare-braces` | `0–10` Brass dial (from rail side) | Boy (turn & step) | R | `(-91.72, 18.88, -46.005)` | `1.163 m` | `1.162 m` | grip | Walk `1.1 m` back to dial stand |

## Task cameras (1920 × 1080, bottom 12% caption reserve)

| Ask | Viewport | Projection | Eye `(x, y, z)` | Aim `(x, y, z)` | Angle / Height |
|---|---|---|---|---|---|
| `01-dual-camera-rotor-and-console` | Top `0–54%` (`rect [0, 0.46, 1, 0.54]`) | Perspective | `(-85.2785, 28.5244, -20.8336)` | `(-85.4242, 25.1874, -44.6000)` | `vfov 53°` |
| `01-dual-camera-rotor-and-console` | Middle `54–88%` (`rect [0, 0.12, 1, 0.34]`) | Orthographic | `(-91.81, 20.24, -47.80)` | `(-91.81, 19.065, -45.92)` | `orthoHeight 0.62 m` (`1.24 m` tall × `3.6+ m` wide) |
| `01-dual-camera-rotor-and-console` | Bottom `88–100%` (`rect [0, 0, 1, 0.12]`) | Clear band | — (`layers: []`) | — | Clean matte caption reserve (`#161b22`) |
| `02-bench-rail-spare-braces` | Full (`0–88%` safe) | Perspective | `(-89.45, 20.15, -46.65)` | `(-91.75, 18.88, -47.20)` | `vfov 44°` |

## For the world lead

- Build the 10-lamp console at `(-91.72, 18.00, -46.310)` turned 180° facing north on the `2.70 × 0.46 m` oak bench (`surface y = 18.765`), with refitted rear struts inside the plank and loose crate moved clear of the east foot (`x = -90.694`).
- Consider dropping the brake lever's top grip height `10–15 cm` (from `y = 19.311` to `~19.18 m`) so the 1.25 m boy grips it cleanly without stretching above his shoulder.
- Build the small north-side **bench rail of spare dark and pale braces** (`5` dark + `3` pale, `z = -47.85`) with a mechanical pickup switch so later loads (`2+3`, `5+2`, `3+3`, `5+3`, `2+2`) never add a fifth dark brace to the rotor.
- Give the 4 dark and 3 pale rotor braces distinct silhouette contrast against the canvas/lattice so each paused brace has a `>= 2 cm` touch target at `1080p`.
- **Keep out:** no Gearling at the controls, no fifth dark brace on the rotor, no equation shown on a miss, no fixed amber split across the 10 lamps.

## For the staging lane

- Hold both live cameras still on the dual-camera screen from first count through pull, result, and retry; share one lesson clock; project taps in each viewport through its own camera.
- Reset all 10 lamps and clear the sum before every turn. Show **only the active rail** (rotor OR spare bench rail) above the controls per turn.
- On miss (`6` or `8` against `7`), show `7` gold + `1` dark + `2` empty rings (for `8`), hold for touch recount, and show no equation until exact match.
