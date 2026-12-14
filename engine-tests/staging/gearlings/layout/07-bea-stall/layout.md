# 07 · Bea's Stall — Work-Spot Layout

**Base world:** `aw-haven-square-v16@38.0.0` (`dist/morning-assets/square.glb` + `houses.glb` + `island.glb`).
**Axes:** Game metres (`+X` east, `+Y` up, `+Z` south). Blender conversion: `(X, Y, Z) = (x, -z, y)`.
**Elevation:** Square cobbles `y = 0.03 m`; Bea's built stall counter top `y = 0.80 m` (`x ∈ [-65.45, -62.55], z ∈ [-0.93, +0.60]`).
**Crew rules:** First market — **Rusty (`digger`)** pries the under-counter muddy catch at ground level while the boy pulls the drawer; Rusty moves clear before the first weighing. **NO rover and NO lift at the pans.** Morning — **stiff hoop** holds the open sack; **claw/grabber completely out of the scene; NO Gearling touching any pan.**

## Files in this folder

- `top-down.jpg` — Annotated straight-down orthographic plan (stall awning clipped at `y = 1.75 m`) showing the counter balance scale, `60 × 35 cm` pull-out drawer, ground-level under-counter catch beside the east stall leg, boy's stands, and Rusty's pry position.
- `frames/01-drawer-rusty-pull.jpg` — First market (Picture 12): Rusty at ground level prying the muddy catch beside Bea's east stall leg while boy pulls the counterbalanced drawer out revealing all **32 marked weights** equally lit; Bea's locked pan holds `5`, right pan empty.
- `frames/02-weighing-closeup.jpg` — Weighing beat (Rusty clear): close view of boy choosing marked `4 cm` discs by hand from the open drawer onto the free `40 cm` pan insert against Bea's `5` (all weights equally lit, no preferred pair, no rover, no lift).
- `frames/03-morning-stiff-hoop.jpg` — Morning at Bea's: fixed `9` on left pan opposite **stiff brass hoop** (`23 × 18.5 cm`) holding open `22 × 17.5 cm` burlap sack beside fixed `2` on the right `40 cm` pan insert; boy adds ones by hand; neutral sealed mystery sack sits aside on counter; claw out of scene, zero Gearlings.
- `asks.json`, `layout-check.json` (`check_frame_layout.py` exit 0, 0 flags across 3 frames).

## Library check

- `aw-bea-weight-large@1.0.0`, `aw-bea-weight-medium@1.0.0`, `aw-bea-weight-small@1.0.0` (`untried`, picture-passed props from 9 Dec): **unnumbered** — leave them in the library, **do not reuse as this drawer stock**. The drawer requires **new marked weights** (`1–4`).
- `aw-bea-covered-sack@1.0.0` (`untried`): neutral mystery sack reference (`16 Ø × 19 H cm` stand-in shown aside in morning beat).
- `aw-bea-slate@1.0.0` (`untried`): market slate reference for week-later equations.
- `aw-gearling-digger@1.0.0` (`passed`, Rusty, `0.35 × 0.569 × 0.705 m`): ground pry clip added later on a copy (mesh chunks unchanged).
- Note on `square.glb`: the square's standalone balance post sits south at `(-64.00, 1.58, 3.74)`. Task cameras for Bea's stall stay strictly north of `z = 3.25` so the standalone beam never crosses the foreground.

## Pieces and stand-in sizes

| Piece | Game position `(x, y, z)` | Blender `(X, Y, Z)` | Dimensions (cm) | Notes |
|---|---|---|---|---|
| Counter balance scale | `(-64.00, 0.80..1.49, 0.46)` | `(-64.00, -0.46, 0.80..1.49)` | Beam `102`; **44 cm outer rims / 40 cm equal level suspended inserts** at `y = 1.04` | Seated on Bea's real built counter; supports `7 × 5` pieces (`31 × 22 cm`, diag `38.01 cm`) inside `40 cm` insert |
| Counterbalanced pull-out drawer | `(-64.08, 0.62, 0.94)` | `(-64.08, -0.94, 0.62)` | **`60 × 35`** clear shelf (outer `66 × 39 × 10`) on self-supporting guides | Supported stop at locked pan lip; stays up on its own once pulled |
| **32 marked weights** | Inside drawer `x -64.24..-63.92, z 0.87..1.01` | `Y -1.01..-0.87, Z 0.62` | **`4 cm` Ø discs on `4.5 cm` centres** (`8 × 4` grid = `35.5 × 17.5 cm`) | **3 each of `1, 2, 3, 4` + 20 ones**; equal mass layers (`1.4, 2.8, 4.2, 5.6 cm`); NO loose `5`; equally lit |
| Under-counter muddy catch | `(-62.62, 0.08, 0.66)` | `(-62.62, -0.66, 0.08)` | Bracket `14 × 14 × 12` + mud `22 × 10 × 20` | Directly beside east stall leg at ground level (**NOT `4.08 m` away**!) |
| Morning stiff hoop & open sack | `(-63.56, 1.06, 0.46)` | `(-63.56, -0.46, 1.06)` | Outer brass hoop **`23 × 18.5`**; open sack **`22 × 17.5 × 18`** | Fits beside `4.4 cm` fixed **`2`** (`27.5 × 18.5 cm` total envelope inside `40 cm` insert); zeroed with empty hoop |
| Morning sealed mystery sack | `(-63.10, 0.895, 0.62)` | `(-63.10, -0.62, 0.895)` | `16 Ø × 19 H` | Neutral shape, sound, posture, and shadow (no tell for hidden `6`) |

## Boy stands, reaches, and division of work

### What the boy can touch
- **Drawer pull (`(-64.62, 0.03, 1.24)`, `yaw 142°`)**: Drawer front handle (`(-64.08, 0.655, 1.15)`) is `0.525 m` from shoulder at the open pose (`0.36 m` when stepping in front at `(-64.25, 0.03, 1.32)`).
- **Weighing (`(-64.48, 0.03, 1.32)`)**: Stepping `35 cm` east to `x = -64.00, z = 1.22` places the entire `35.5 × 17.5 cm` 32-disc drawer (`y = 0.62 m`, `0.32–0.44 m` reach) AND the free east pan (`y = 1.04 m`, `0.42 m` reach) within natural lean/arm reach so the boy builds every load by hand.
- **Morning open sack (`(-63.05, 0.03, 1.24)`, `yaw -148°`)**: Stepping `40 cm` northwest to `(-63.45, 0.03, 0.96)` puts the open stiff-hoop mouth (`y = 1.22 m`) inside easy arm reach (`0.38 m`) to add ones by hand, tie, and release.

### What only the friend can do
- **Rusty (`digger`, first market pull only)**: Pries the jammed muddy catch at ground level (`(-62.60, 0.09, 0.70)`, `2.17 m` from boy's drawer stand) with his blade while the boy pulls the drawer free. Rusty carries NO weights and moves clear before the first weighing.
- **Morning at Bea's**: **No Gearling** — the stiff hoop holds the sack open on its own, and the claw is out of the scene.

### Measured shoulder reach table (from `asks.json`)

| Ask | Target | Owner | Shoulder | Point `(x, y, z)` | 3D dist | Horiz dist | Kind | Result |
|---|---|---|---|---|---:|---:|---|---|
| `01-drawer-rusty-pull` | Drawer pull handle | Boy | R | `(-64.08, 0.655, 1.15)` | `0.525 m` | `0.474 m` | grip | Pulls smoothly (`8 cm` step closer = `0.42 m` lean grip) |
| `01-drawer-rusty-pull` | Under-counter muddy catch | **Rusty only** | R | `(-62.60, 0.09, 0.70)` | `2.170 m` | `2.021 m` | tap | Ground-level pry by Rusty while boy pulls |
| `02-weighing-closeup` | Open 32-disc drawer | Boy | R | `(-64.08, 0.66, 0.94)` | `0.558 m` | `0.511 m` | grip | Step 15 cm east -> `0.38 m` easy grip |
| `02-weighing-closeup` | Free right `40 cm` pan | Boy | R | `(-63.52, 1.08, 0.48)` | `1.244 m` | `1.228 m` | grip | Step 1 pace east along counter front |
| `03-morning-stiff-hoop` | Stiff hoop open sack | Boy | L | `(-63.56, 1.22, 0.48)` | `0.968 m` | `0.907 m` | grip | Step 1 pace north-west to drop ones by hand |

## Task cameras (1920 × 1080, bottom 12% caption reserve)

| Ask | Eye `(x, y, z)` | Aim `(x, y, z)` | vFOV | Safe box | Note |
|---|---|---|---:|---|---|
| `01-drawer-rusty-pull` | `(-63.48, 1.78, 3.22)` | `(-63.48, 0.56, 0.78)` | `49°` | `3%..97% × 4%..88%` | Strictly north of square's standalone scale (`z = 3.74`) |
| `02-weighing-closeup` | `(-63.35, 1.72, 2.98)` | `(-63.98, 0.74, 0.78)` | `40°` | `3%..97% × 4%..88%` | Cleanly frames open 32-disc drawer + both balance pans |
| `03-morning-stiff-hoop` | `(-64.08, 1.66, 3.05)` | `(-63.78, 0.80, 0.70)` | `41°` | `3%..97% × 4%..88%` | Frames fixed `9`, stiff hoop + `2`, mystery sack, drawer, and boy |

## For the world lead

- Build the counterbalanced `60 × 35 cm` drawer under Bea's stall counter (`y = 0.62 m`) with self-supporting guides and ground-level under-counter muddy catch beside the east stall leg (`(-62.62, 0.08, 0.66)` — **not** `4.08 m` away).
- Build **new marked weights** (`3 × {1, 2, 3, 4} + 20 × 1 = 32` pieces): `4 cm` Ø discs on `4.5 cm` centres (`8 × 4` grid = `35.5 × 17.5 cm`), equal mass layers, legible numerals, all equally lit. Do not reuse the unnumbered `aw-bea-weight-large/small@1.0.0` models as this stock.
- Fit Bea's balance scale with `44 cm` outer rims and `40 cm` level suspended inserts so the morning `23 × 18.5 cm` stiff brass hoop (`22 × 17.5 cm` open sack) + `4 cm` fixed `2` fit cleanly inside with chain sweep clearance.
- **Keep out:** NO rover, NO lift at the pans, NO grabber/claw in the morning scene, NO weight in Rusty's blade, NO loose `5` in the drawer, NO distant mud walk, NO painted answer slots.

## For the staging lane

- Move Rusty clear before the first weighing. Save every placed piece on first release **before** scale tilt.
- On the morning visit, hold the first three private builds (`7 = 2 + □`, `□ + 2 = 6`, `2 + □ = 8`) with zero tilt or feedback until all three are saved (`CHECK-FINAL.md` part 6 rule 5).
- Keep all stall cameras north of `z = 3.25` so `square.glb`'s standalone scale post at `z = 3.74` stays behind the camera.
