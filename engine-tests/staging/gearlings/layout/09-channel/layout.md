# 09 · Water Channel — Work-Spot Layout

**Base world:** `aw-haven-windmill-v2@32.0.0` (`dist/morning-assets/mill.glb` + `island.glb`; inlet gate shut so channel is **dry** — running water mesh hidden).
**Axes:** Game metres (`+X` east, `+Y` up, `+Z` south). Blender conversion: `(X, Y, Z) = (x, -z, y)`.
**Floor formula:** Along centre `x = -80.900`, `F(z) = 19.200 − (z + 66.550) × 0.270 / 19.400`.
**Critical rules:**
- **Plain `20 cm` workshop blocks only** (`10` available each turn) — **NO Gearling friend-blocks in the channel!**
- Inside faces **`0.56 m` apart** (`x = -81.18..-80.62`, walls at `-81.21` and `-80.59`).
- **Paddle boat (`0.408 × 0.340 × 0.784 m`) stays ASHORE on the west bank** (`x = -82.35..-82.75`) — **the boat NEVER enters the channel and does NO board delivery!**
- **Week-later stick reading is on the mill's supported loading platform (`03-mara-wood`), NOT in this trough.**

## Files in this folder

- `top-down.jpg` — Annotated straight-down orthographic plan along the dry trough showing Site 4 (bolt-only), Site 6 (beam + bolt), boy's upstream stands, comparison shelf, and the paddle boat parked strictly ashore inside the west bank zone.
- `frames/01-site4-bent-row.jpg` — Site 4 bolt-only opening (Picture 13, `z = -61.86..-60.86`): dry trough, boy upstream at `z = -62.18` clear of hole ends, east bolt (`x = -80.690, z = -61.36`), cut `1.20 m` board resting high at far lip, pull-out comparison shelf beside opening holding the saved bent row of **6 plain `20 cm` blocks** (`2` straight, `2` stepped `20 cm` sideways with `10 cm` half-side contacts, `2` straight) and right-side-up cutter dial **`6`** (no printed `5`, no friend-blocks, no boat in trough).
- `frames/02-site6-beam-and-bolt.jpg` — Site 6 (`z = -59.14..-57.74`, both crossbeam + east bolt): rendered through the exact `math/FOR-THE-WORLD.md` §2 **Measure** camera `(-81.55, F(m)+3.40, m) → (-80.90, F(m)+1.10, m)`, `vfov 38°`, showing crossbeam underside `F(a)+1.35 = 20.447 m`, soft straight-down beam shadow over first `14 cm` (`z = -59.14..-59.00`, leaving open cut bright), east bolt, straight row of `7` plain `20 cm` workshop blocks on `3 cm` ledges, `3` spare plain blocks on the bank (`10` total), and boy upstream at `z = -59.46`.
- `asks.json`, `layout-check.json` (`check_frame_layout.py` exit 0, 0 flags across both frames).

## Library check

- `aw-haven-windmill-v2@32.0.0` (`mill.glb`): provides the elevated wooden flume along `x = -80.900`.
- `aw-gearling-paddleboat@1.0.0` (`passed`, `0.408 × 0.340 × 0.784 m`): parked ashore on the west bank only; never enters the `0.56 m` trough.
- Plain `20 cm` workshop blocks, retractable `3 cm` ledges, pull-out comparison shelf, and `1–12` cutter are world-lead props built to this layout and `spot-answers-2026-12-12/math/FOR-THE-WORLD.md` §2.

## Eleven sites (single authoritative table from `math/FOR-THE-WORLD.md` §2)

All openings and stands at `x = -80.900`, bolts at `x = -80.690`, beam underside `F(a) + 1.35`, lowered west entry wall `z = -65.90..-65.00` (`F + 0.25`), walking stop `z = -49.606`:

| Site | Turn / capacity | `z` start → end | Stand `z` / `y` | Beam underside `y` (`z = a+0.07`) | Bolt `z` (`x = -80.690`) |
|---|---|---|---|---|---|
| 1 | Show `3` (`0.60 m`) | `-64.64 → -64.04` | `-64.96 / 19.178` | — | — |
| 2 | Together `4` (`0.80 m`) | `-63.98 → -63.18` | `-64.30 / 19.169` | — | — |
| 3 | Plain `6` (`1.20 m`) | `-63.12 → -61.92` | `-63.44 / 19.157` | — | — |
| **4** | **Bolt `5` (`1.00 m`, Pic 13)** | **`-61.86 → -60.86`** | **`-62.18 / 19.139`** | — | **`-61.36`** |
| 5 | Beam `8` (`1.60 m`) | `-60.80 → -59.20` | `-61.12 / 19.124` | `20.470` | — |
| **6** | **Both `7` (`1.40 m`)** | **`-59.14 → -57.74`** | **`-59.46 / 19.101`** | **`20.447`** | **`-58.44`** |
| 7 | Both `9` (`1.80 m`) | `-57.68 → -55.88` | `-58.00 / 19.081` | `20.427` | `-56.78` |
| X1 | Spare up to `7` (`1.40 m`) | `-55.82 → -54.42` | `-56.14 / 19.055` | `20.401` | `-55.42` |
| S | Spare Bolt `4` (`0.80 m`) | `-54.36 → -53.56` | `-54.68 / 19.035` | — | `-53.96` |
| X2 | Spare up to `10` (`2.00 m`) | `-53.50 → -51.50` | `-53.82 / 19.023` | `20.368` | `-53.10` |
| X3 | Spare up to `8` (`1.60 m`) | `-51.44 → -49.84` | `-51.76 / 18.994` | `20.340` | `-51.04` |

## Pieces and stand-in sizes

| Piece | Dimensions (cm) | Notes |
|---|---|---|
| Plain workshop blocks (10 available) | **`20 × 20 × 20`** each (`19.6` render bevel) | Plain wood — zero faces, zero clasps, zero printed numbers, no snapping |
| Centre cut & retractable ledges | Cut `21.9` wide × `5` thick; two ledges **`3.0`** wide each flush at floor `y` | Leaves `15.9 cm` open to light (`2.0 cm` bearing per side); ledges retract before trying cut board |
| East board bolt | Washer `10` Ø × `0.6` thick; head `7` Ø × `3.5` high at `x = -80.690` | Leaves `6 cm` beside straight centred row (`x = -80.900`) |
| Overhead crossbeam | `114 × 14 × 14`, underside `F(a) + 1.35`, outside posts `10 × 10` at `x = -81.38 / -80.42` | Covers first `14 cm` (`a..a+0.14`); soft downward local shadow on side timber/ledges/block tops only |
| Pull-out comparison shelf & cutter | Shelf `64 × 148 × 4` beside opening; cutter dial `1–12` (`18 Ø`), boards `20..240` | Holds exact saved row intact while trying board from bank (`1.20 m` rests high on `1.00 m` opening) |
| Paddle boat (parked ashore) | `40.8 × 34.0 × 78.4` at `x = -82.35..-82.75` | Strictly ashore on west bank — never enters channel |

## Boy stands, reaches, and division of work

### What the boy can touch
- **Inside trough upstream stands (`(-80.900, F(a-0.32), a-0.32)`, facing `+z`)**: Leaves `0.04 m` clearance from boy's front to the open cut; the first block centre (`a + 0.10`) is **`0.424 m` horizontally** ahead (`fits` crouched placement; `0.851 m` 3D standing shoulder-to-floor). Boy kneels/steps along the sound side boards (`x = -81.095` and `-80.705`) to lay, nudge, and freely drag up to `10` plain `20 cm` blocks, then steps to the adjacent comparison shelf (`0.67 m` horiz) and `1–12` cutter dial (`0.69 m` horiz) to set his cut and bring the board from the bank himself.
- **Inlet gate crank (`x = -81.47, y = F + 1.02, z = -66.50`)**: Reached from west bank stand `(-81.90, -66.25)` before stepping through the lowered west wall (`z = -65.90..-65.00`).

### What only a Gearling can do
- **None in the trough.** The paddle boat stays ashore on the bank, waiting for the later stick bench (`10-stick-bench`). No machine measures, straightens, or delivers boards along the channel.

### Measured shoulder reach table (from `asks.json`)

| Ask | Target | Owner | Shoulder | Point `(x, y, z)` | 3D dist | Horiz dist | Kind | Result |
|---|---|---|---|---|---:|---:|---|---|
| `01-site4-bent-row` | Comparison shelf bent row | Boy | L | `(-80.28, 19.488, -61.76)` | `0.838 m` | `0.670 m` | grip | Lean/reach over trough rim (`0.67 m` horiz) |
| `01-site4-bent-row` | Cutter dial (`1–12`, showing `6`) | Boy | L | `(-80.18, 19.418, -61.88)` | `0.899 m` | `0.692 m` | tap | Lean/reach over trough rim (`0.69 m` horiz) |
| `02-site6-beam-and-bolt` | First block at `a + 0.10` | Boy (crouched) | L | `(-80.90, 19.215, -59.04)` | `0.851 m` (standing) | **`0.424 m`** | grip | **fits crouch/kneel reach** (`0.424 m` ahead); boy steps on side boards for farther blocks |

## Task cameras (1920 × 1080, bottom 12% caption reserve)

| Ask | Eye `(x, y, z)` | Aim `(x, y, z)` | vFOV | Up | Safe box |
|---|---|---|---:|---|---|
| `01-site4-bent-row` | `(-81.55, 22.178, -61.36)` | `(-80.60, 19.328, -61.36)` | `38°` | `(1, 0, 0)` | `3%..97% × 4%..88%` |
| `02-site6-beam-and-bolt` (exact `Measure` view) | `(-81.55, 22.487, -58.44)` | `(-80.90, 20.187, -58.44)` | `38°` | `(0, 1, 0)` | `3%..97% × 4%..88%` |

*(At 4:3, use `vfov 49.32°` to preserve exact horizontal coverage per `math/FOR-THE-WORLD.md` §2.)*

## For the world lead

- Build the eleven sites (`1–7`, `S`, `X1`, `X2`, `X3`) at the exact table coordinates in `math/FOR-THE-WORLD.md` §2 inside the `0.56 m` clear dry trough, with `0.219 m` middle-board cuts, retractable `3 cm` flush ledges, `10 cm` washers + `7 cm` bolts at `x = -80.690`, crossbeams at underside `F(a) + 1.35`, soft straight-down beam shadow over `a..a+0.14` (keeping the open hole bright), pull-out comparison shelf, `1–12` cutter, and **ten plain `20 cm` workshop blocks**.
- Park the paddle boat strictly **ashore on the west bank** (`x = -82.35..-82.75`). Keep the lowered west entry notch (`z = -65.90..-65.00`) clear toward the stick bench (`10-stick-bench`).
- Keep the week-later stick reading on the mill's supported loading platform (`03-mara-wood`), **not** in this trough.
- **Keep out:** NO friend-blocks in the channel, NO boat entering the trough or delivering boards, NO unit grid, NO auto-straightening, NO printed `5` or capacity labels, NO eleventh block.

## For the staging lane

- Lock the seven main holes to `3, 4, 6, 5, 8, 7, 9`; spares pick smallest unused slot in order `S, X1, X3, X2`.
- Save positions, turns, height, contacts, order, and first dial on `Pull` before trying the cut board. Slide the exact row intact onto the comparison shelf, retract the `3 cm` ledges, and test the board. Restore the exact mistaken row on a miss.
- On a lucky fit (e.g., dial `5` spanning a bent `6`-block row), keep the fitted board, grant zero independent measurement credit, rebuild beside the repair, and issue a fresh example.
