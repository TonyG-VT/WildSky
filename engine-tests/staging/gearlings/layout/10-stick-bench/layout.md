# 10 · Stick Bench — Work-Spot Layout

**Base world:** `aw-haven-windmill-v2@32.0.0` (`dist/morning-assets/mill.glb` + `island.glb` + `water.glb` + `far-islands.glb`).
**Axes:** Game metres (`+X` east, `+Y` up, `+Z` south). Blender conversion: `(X, Y, Z) = (x, -z, y)`.
**Location:** Wide flat green meadow on the spring bank immediately west of the upper flume/channel (`centre (-86.25, 19.22, -63.10)`, completely clear of the rock hollow at `x = -83.2` so all four bench legs and the boy's boots plant solidly on grass).
**Rule:** Room for **ten `20 cm` faces (`2.00 m` total)** in a straight line in **any order** — **NO numbered positions, NO painted order, NO notches before pull**. If the final ten-body fold check fails, this exact same bench and bare `2.00 m` blank uses **ten plain `20 cm` workshop blocks** (`frames/02-plain-blocks-fallback.jpg`).

## Files in this folder

- `top-down.jpg` — Annotated straight-down orthographic plan of the wide spring bank showing the `2.40 × 0.60 m` bench, `2.00 m` bare blank, ten upright folded friends, boy's end-block stand, and the running upper flume nearby.
- `frames/01-ten-folded-stick.jpg` — Making the stick (Picture 11): broad bank bench holding a bare `2.00 m` wooden blank (no numerals, no notches before pull) with **all ten upright folded friends** touching side to side (`2.00 m` straight run, coloured faces outward `+Z`, clasps down, Picture 11 example order: boat, crawler, lift, Rusty, hopper, Sunny, flyer, rover, grabber, tractor); boy at the right end setting the last block.
- `frames/02-plain-blocks-fallback.jpg` — `PLAN.md` fallback if the final ten-body fold measurement fails: same broad bench and bare `2.00 m` blank measured with **ten plain `20 cm` workshop blocks** (`10` clean end notches cut after verifying straight contacts, bare zero start, no numerals).
- `asks.json`, `layout-check.json` (`check_frame_layout.py` exit 0, 0 flags across both frames).

## Library check

- **`aw-mara-measuring-stick@1.0.0` (`untried`)**: old `1.48 m` stave with sliding collar (`1.40 m` travel) — **DO NOT USE**. The demo stick is a **bare `2.00 m` wooden blank** that the boy notches himself (`10` end marks every `20 cm`, bare start).
- **`aw-mara-cutting-bench@1.0.0` (`untried`)**: smaller cutting bench reference; this wide bank bench requires **`2.40 m` clear width × `0.60 m` depth** so all ten `20 cm` blocks plus `20 cm` end margin sit flush in one straight line with zero overhang.
- Six passed Gearling models (`aw-gearling-{digger,flyer,grabber,paddleboat,rover,tractor}@1.0.0`), three unpassed branch models (`crawler@3d323b2`, `lamp@1a831e2`, `hopper@b3e2766`) via `setFold(1)`, plus shorter lift `20 cm` cream folded block stand-in (`buildShorterLift(..., folded: true)`). Fold lane proves the final 10-body side-to-side `2.00 m ± 2 mm` measurement; if any shipping body fails, fall back cleanly to `02-plain-blocks-fallback`.

## Pieces and stand-in sizes

| Piece | Game position `(x, y, z)` | Blender `(X, Y, Z)` | Dimensions (cm) | Notes |
|---|---|---|---|---|
| Broad spring-bank bench | `(-86.25, 19.22..19.90, -63.10)` | `(-86.25, +63.10, 19.22..19.90)` | **`240 W × 60 D × 68 H`** (`7 cm` top) | Seated on flat meadow west of rock hollow (`x = -87.45..-85.05`); `68 cm` height puts block tops at `88 cm` (shoulder height) |
| Bare `2.00 m` stick blank | `x -87.25..-85.25, y 19.902, z -62.93` | `x -87.25..-85.25, Y +62.93, Z 19.902` | **`200 × 6.5 × 3`** | **Bare zero end**; NO printed numbers; NO notches before pull; `10` end marks (`0.20..2.00 m`) cut only after verifying straight contacts |
| Ten upright folded friends (Ask 1) | `x = -87.15 + 0.20i` (`i = 0..9`), `y = 19.90`, `z = -63.12` | `Y +63.12, Z 19.90` | `10 × (20 × 20 × 20)` = **`200 cm`** straight run | Coloured faces looking outward (`+Z`), eyes proud forward only (`7.58–11.8 mm`), clasps down, flat sides touching; **any order allowed** |
| Ten plain workshop blocks (Ask 2 fallback) | Same `x = -87.15 + 0.20i`, `y = 19.90`, `z = -63.12` | `Y +63.12, Z 19.90` | `10 × (20 × 20 × 20)` = **`200 cm`** | Exact fallback if final fold report fails; zero faces, zero numerals |

## Boy stands, reaches, and division of work

### What the boy can touch
- **End-block stand (`(-84.87, 19.22, -62.92)`, `yaw -115°`)**: Right end of the bare `2.00 m` blank (`(-85.30, 19.92, -62.93)`) is **`0.421 m`** from left shoulder (**`fits (lean)`**); 10th block centre (`(-85.35, 20.00, -63.02)`) is `0.474 m` (`3.4 cm` past lean grip bar -> 10 cm step closer puts it inside easy grip `0.36 m`).
- Boy steps smoothly along the entire `2.40 m` south front of the bench (`z = -62.55`, flat grass across `x = -87.60..-84.70`) to place each block in any order, check straightness and contacts, and notch every block end including the tenth.

### What only the friends can do
- **All ten friends (subject to final fold pass)**: Arrive already folded in clear space during approach (never playing ten 3.4 s fold clips on the bench) and hold still upright with clasps down and sides flush while the boy checks and notches the blank. If the fold lane reports a gap > `2 mm`, plain workshop blocks replace them with identical play and math.

### Measured shoulder reach table (from `asks.json`)

| Ask | Target | Owner | Shoulder | Point `(x, y, z)` | 3D dist | Horiz dist | Kind | Result |
|---|---|---|---|---|---:|---:|---|---|
| `01-ten-folded-stick` | Bare `2.00 m` blank right end | Boy | L | `(-85.30, 19.92, -62.93)` | **`0.421 m`** | `0.393 m` | grip | **fits (lean)** |
| `01-ten-folded-stick` | 10th folded friend at right end | Boy | L | `(-85.35, 20.00, -63.02)` | `0.474 m` | `0.468 m` | grip | 10 cm step closer along bench -> `0.36 m` easy grip |
| `02-plain-blocks-fallback` | Notched `2.00 m` blank right end | Boy | L | `(-85.30, 19.92, -62.93)` | **`0.421 m`** | `0.393 m` | grip | **fits (lean)** |

## Task cameras (1920 × 1080, bottom 12% caption reserve)

| Ask | Eye `(x, y, z)` | Aim `(x, y, z)` | vFOV | Safe box |
|---|---|---|---:|---|
| `01-ten-folded-stick` | `(-85.97, 20.75, -60.65)` | `(-86.03, 19.95, -63.15)` | `40°` | `3%..97% × 4%..88%` |
| `02-plain-blocks-fallback` | `(-85.97, 20.75, -60.65)` | `(-86.03, 19.95, -63.15)` | `40°` | `3%..97% × 4%..88%` |

## For the world lead

- Build the broad wooden bank bench (`2.40 m wide × 0.60 m deep × 0.68 m tall`) on the flat green spring meadow west of the rock hollow (`centre (-86.25, 19.22, -63.10)`), clear walk space along the entire south front (`z = -62.55`).
- Build the **bare `2.00 m` wooden stick blank** (`200 × 6.5 × 3 cm`) with zero printed numbers and zero pre-cut notches (do **not** reuse `aw-mara-measuring-stick@1.0.0`).
- **Keep out:** NO numbered positions, NO painted friend order, NO guide slots that pick the order or snap gaps closed, NO notches before the pull, NO special last-friend highlight.

## For the staging lane

- Run this separate, unscored scene after the boy exits the trough, releases the wheel lock, and reopens the spring gate so water runs again.
- Friends fold in clear space during approach (do not queue ten fold clips). Accept **any order** chosen by the child; no friend owns an end.
- Verify start alignment, straight edge, actual side contacts, and both ends on `Pull`; keep any bad row as placed for repair; cut ten unnumbered end notches (including the tenth, keeping zero bare) only when true. Switch cleanly to ten plain `20 cm` workshop blocks if the fold lane reports a fail.
