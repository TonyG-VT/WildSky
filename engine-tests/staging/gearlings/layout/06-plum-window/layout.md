# 06 · Plum's Window & Interior Oven Lever — Work-Spot Layout

**Base world:** `aw-haven-bakery-v6@8.0.0` (`dist/morning-assets/bakery.glb` — enlarged `7 × 8 m` room `bakery-v33.glb` + `island.glb`).
**Axes:** Game metres (`+X` east, `+Y` up, `+Z` south). Blender conversion: `(X, Y, Z) = (x, -z, y)`.
**Elevations:** Exterior yard cobbles `y = 0.03 m`; interior bakery room floor `y = 0.15 m` (`x ∈ [-29.314, -21.286], z ∈ [-0.564, +6.464]`).
**Crew rules:** Rose flyer works **outside** at the bread window only (dip out of view). Inside the bakery room: **NO hopper, NO flyer, NO oven seat, NO bakery loan.**

## Files in this folder

- `top-down.jpg` — Annotated straight-down orthographic plan (bakery roof clipped at `y = 3.1 m`) showing BOTH the exterior bread window (`x = -20.55`) and the full preserved `7 × 8 m` interior room with the brick hearth (`x = -27.57`), low oven lever, and onward dial.
- `frames/01-bread-window-flyer.jpg` — Exterior bread window (Picture 09): `6` wind-beads seated in `10` hollows (`2 × 5`), `0–10` counter dial reading `3`, pink twin-rotor flyer hovering outside with its open scoop holding exactly `3` beads over the `4` empty hollows (dip out of view, no printed `4`).
- `frames/02-interior-oven-lever.jpg` — Inside the `7 × 8 m` bakery room: all `10` unsplit beads visible on the upper rail (clear of the open cast-iron door), `3` cold brass oven cups on the plate, `0–10` onward dial (`7`) and **low oven lever** (`y = 0.87 m` above floor) directly beside the boy's hand, reserved `3`- and `5`-cup second-batch shelves on the south side, and **zero Gearlings inside**.
- `asks.json`, `layout-check.json` (`check_frame_layout.py` exit 0, 0 flags across both frames).

## Library check

- `aw-haven-bakery-v6@8.0.0`: enlarged `7 × 8 m` room has brick hearth shifted west to `x ∈ [-29.32, -27.57], z ∈ [2.40, 4.70]`. Older survey note `plum.oven` at `x = -24.65` belonged to the smaller bakery; this layout uses the real built hearth east face at `x = -27.57`.
- `aw-gearling-flyer@1.0.0` (`passed`, `0.772 × 0.399 × 0.574 m`): fitted with clean stand-in bead scoop (`32 × 12 × 10 cm` tray slung beneath skis, well clear of `77.2 cm` rotors; scoop lane proves the real fitting).
- Old rail reference mark (`1.50 m` above floor = `0.25 m` above boy's head) is **not** used as the child's control height: the child pulls the **low oven lever** at `0.87 m` above floor (`y = 1.02 m` world).

## Pieces and stand-in sizes

| Piece | Game position `(x, y, z)` | Blender `(X, Y, Z)` | Dimensions (cm) | Notes |
|---|---|---|---|---|
| Exterior bread-window counter | `(-20.55, 0.80, 3.85)` | `(-20.55, -3.85, 0.80)` | `62 × 80 × 130` | Trimmed clear of flour sacks at `z = 4.6`; top at `y = 0.80 m` (`77 cm` above yard) |
| Ten-hollow bead tray | `(-20.53, 0.855, 3.71)` | `(-20.53, -3.71, 0.855)` | `24 × 5 × 58` (`2 × 5` hollows on `11 cm` pitch) | `6` beads seated + `4` empty hollows; `7.2 cm` beads |
| Window `0–10` counter dial | `(-20.41, 0.91, 4.19)` | `(-20.41, -4.19, 0.91)` | `16 × 16 × 3` face | Faces `+X` east toward boy; set to `3` in Pic 09 (`0` keeps flyer perched; `5–10` triggers empty refusal) |
| Flyer + open scoop (outside) | Flyer `(-20.53, 1.44, 3.71)`; scoop `(-20.53, 1.24, 3.71)` | `(-20.53, -3.71, 1.44)` | Flyer `77.2 W`; scoop `32 × 12 × 10` | Dip stock (`4` beads) stays completely out of view; closed scoop gives no count tell |
| Interior oven plate & `3` cold cups | `(-27.30, 1.01, 3.55)` | `(-27.30, -3.55, 1.01)` | Plate `42 × 6 × 135`; cups `11 Ø × 10 H` at `18 cm` pitch | Plus spare saucer at `z = 4.00` for shortfall/spare on miss |
| Undivided `10` beads upper rail | `(-27.31, 1.39, 3.47)` | `(-27.31, -3.47, 1.39)` | Rail `10 × 6 × 104`; 10 beads `6.8 cm` Ø at `9.5 cm` pitch (`z = 3.03..3.89`) | Shifted north clear of the open cast-iron oven door so all `10` beads are visible simultaneously |
| **Low oven lever (boy pulls)** | Handle `(-27.05, 1.02, 2.67)` (`0.87 m` above floor) | `(-27.05, -2.67, 1.02)` | Box `22 × 28 × 22`, arm `22`, red handle `7.5 Ø` | **Inside easy arm grip (`0.297 m`)!** Replaces retired hopper high seat/strike |
| Interior `0–10` onward dial | `(-27.19, 0.91, 2.95)` (`0.76 m` above floor) | `(-27.19, -2.95, 0.91)` | `16 × 16 × 3` face | Faces `+X` east toward boy; sets how many beads go **on to the bridge** (`7` first batch, `2` second batch) |
| Reserved second-batch shelves | South of hearth `(-27.29, 1.07 & 1.33, 4.50)` | `(-27.29, -4.50, 1.07/1.33)` | `28 × 4 × 52` (`3` cups) & `28 × 4 × 72` (`5` cups) | Reserved space for `plum-03` (`3 + 5 = 8` stay, `2` go on) |

## Boy stands, reaches, and division of work

### What the boy can touch
- **Outside bread window (`(-19.95, 0.03, 4.42)`, `yaw -48°`)**: Window `0–10` counter dial is **`0.427 m`** from right shoulder (`fits (lean)`). Stepping `0.35 m` north to `z = 3.95` places all 10 tray hollows inside easy arm reach (`0.35 m`).
- **Inside bakery (`(-26.74, 0.15, 2.48)`, `yaw -115°`)**: Low oven lever handle (`y = 0.87 m` above floor) is **`0.297 m`** from left shoulder (**`fits (arm)`**!). Stepping `20 cm` south puts the `0–10` onward dial (`0.574 m` from lever stand) inside easy arm tap (`0.34 m`).

### What only the friend can do
- **Flyer (outside only)**: Flies from the out-of-view dip (`CHECK-FINAL.md` line 304) to the bread window with its sealed scoop, returning with `1–4` beads on valid orders or empty with visible refusal on `5–10`. Flyer never enters the bakery room.
- **Inside the oven**: No Gearling helper at all — the boy operates the dial and low lever himself.

### Measured shoulder reach table (from `asks.json`)

| Ask | Target | Owner | Shoulder | Point `(x, y, z)` | 3D dist | Horiz dist | Kind | Result |
|---|---|---|---|---|---:|---:|---|---|
| `01-bread-window-flyer` | `0–10` Window counter dial | Boy | R | `(-20.41, 0.91, 4.19)` | `0.427 m` | `0.426 m` | tap | **fits (lean)** |
| `01-bread-window-flyer` | Ten-hollow tray centre | Boy | R | `(-20.53, 0.88, 3.71)` | `0.826 m` | `0.826 m` | tap | Step 1 pace north along counter |
| `01-bread-window-flyer` | Out-of-view dip & scoop fetch | **Flyer only** | — | Outside dip (out of view) | — | — | flight | Friend-only errand outside window |
| `02-interior-oven-lever` | **Low oven lever handle** | Boy | L | `(-27.05, 1.02, 2.67)` | **`0.297 m`** | `0.297 m` | grip | **fits (arm)** |
| `02-interior-oven-lever` | `0–10` Onward dial | Boy | L | `(-27.19, 0.91, 2.95)` | `0.574 m` | `0.566 m` | tap | Step 20 cm south -> fits (arm) |

## Task cameras (1920 × 1080, bottom 12% caption reserve)

| Ask | Eye `(x, y, z)` | Aim `(x, y, z)` | vFOV | Safe box |
|---|---|---|---:|---|
| `01-bread-window-flyer` | `(-17.45, 1.56, 3.55)` | `(-20.52, 1.16, 3.85)` | `42°` | `3%..97% × 4%..88%` |
| `02-interior-oven-lever` | `(-24.45, 1.43, 3.78)` | `(-27.40, 1.09, 3.30)` | `44°` | `3%..97% × 4%..88%` |

## For the world lead

- Keep the enlarged `7 × 8 m` bakery room (`bakery-v33.glb`) and keep the exterior bread-window counter trimmed to `130 cm` (`z = 3.20..4.50`) so it clears the yard flour sacks.
- Outside: build the `2 × 5` ten-hollow bead tray (`24 × 58 cm`), `0–10` counter dial (`y = 0.91 m`, facing `+X`), and keep the hidden dip stock completely out of the exterior camera's sightline.
- Inside: build the **low oven lever** at `y = 0.87 m` above floor (`(-27.05, 1.02, 2.67)`), the adjacent `0–10` onward dial (`(-27.19, 0.91, 2.95)`), the 10-bead upper rail positioned north of the open cast-iron door (`z = 3.03..3.89`) so all ten beads read cleanly, the 3 cold cups + spare saucer on the plate, and the reserved `3`- and `5`-cup second-batch shelves on the south side.
- Also keep the bakery roof snag (where the crawler is rescued earlier) intact on the roof exterior — never visible inside the window framing.
- **Keep out:** NO hopper seat, NO hopper or flyer inside the room, NO sliding gate preview against the cups, NO bakery loan path (`85 m` each way), NO printed `4` at the window.

## For the staging lane

- Outside (`01-bread-window-flyer`): save request on `Send` before the flyer reacts (`0` stays perched; `1–4` deliver that count; `5–10` return empty and visibly refuse the whole order). Direct receipt only (no steering required). Closed scoop gives zero count tell from outline, speed, sound, or shadow.
- Inside (`02-interior-oven-lever`): save onward number on `Pull` before the gate moves. Only then split `7` on / `3` stay (batch 1) or `2` on / `8` stay (batch 2). Hold any wrong shipment and restore that batch to ten with empty cups.
