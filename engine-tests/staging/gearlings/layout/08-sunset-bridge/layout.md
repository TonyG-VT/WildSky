# 08 · Sunset Bridge — Work-Spot Layout

**Base world:** `island.glb` + `aw-world-far-islands` (`library/aw-world-far-islands/far-islands.glb`).
**Axes:** Game metres (`+X` east, `+Y` up, `+Z` south). Blender conversion: `(X, Y, Z) = (x, -z, y)`.
**Coordinates source:** `spot-answers-2026-12-12/staging/FOR-THE-WORLD.md` (WQ05 Western Bridge).
**Envelope rule:** The flat-belt station frame size is **the belt lane's proved envelope** — do not treat the stand-in size below as a final locked frame until the belt lane reports. Check's target beside it: **about `120 × 60 cm`, roller centres about `80 cm`, `10 cm` radii, `56 cm` belt width** (`222.83 cm` circuit). **NO curved drum.**

## Files in this folder

- `top-down.jpg` — Full three-station / three-span annotated straight-down plan (Town bank Station 1 → Span 1 → Stone 1 Station 2 → Span 2 → Stone 2 Station 3 + off-rack test strip → Span 3).
- `frames/01-station1-tractor-tangle.jpg` — Station 1 at sunset (Picture 03): purple tractor standing on the flat-belt stand-in, setting dial `4`, `10` cups holding `7` original blue + `3` new amber beads, `1` extra amber bead tangled outside, padlock open, collecting tipping tray, Tassel, boy; NO drum, NO `3`/`10`/`11` printed.
- `frames/02-station2-sunny-dusk.jpg` — Station 2 on Stone 1 at dusk (Picture 04): opaque sailcloth hood flush over rack (boy lifts sailcloth himself), `2` incoming blue beads together in feed chute short of cover, **Sunny (`lamp`)** casting **one broad even warm light pool** over boy's hands and whole control (never aimed at a setting), purple tractor waiting beside the flat belt; no numerals, no bridge leaves/end visible.
- `frames/03-station3-test-strip.jpg` — Station 3 on Stone 2 at sunset: covered main rack showing distinct `3` then `3` incoming blue beads, flat belt + tractor, and a separate **resettable test strip of `9` reusable wooden sample beads** clearly **off the main racks**.
- `asks.json`, `layout-check.json` (`check_frame_layout.py` exit 0, 0 flags across 3 frames).

## Library check

- `aw-gearling-tractor@1.0.0` (`passed`, `0.41 × 0.31 × 0.666 m`, rear hook `41.6 cm` behind pivot): unchanged passed shell standing on the flat belt (`7.5 cm` side margin, `6.7 cm` flat-end margin at check target — proved by belt lane).
- Sunny (`lane/gearling-lamp@1a831e2`, unpassed, `0.375 × 0.568 × 0.637 m`): lamp carrier, **no fan**.
- No flat-belt station or bridge span exists in the library; world lead builds the bridge spans, stones, stations (to the belt lane's proved envelope), and off-rack wooden test strip.

## Pieces and stand-in sizes

| Piece | Game position `(x, y, z)` | Blender `(X, Y, Z)` | Dimensions (cm) | Notes |
|---|---|---|---|---|
| Bridge sill | `x -121.2..-119.4, y -0.40 top, z 7.2..10.4` | `Y -10.4..-7.2, Z -0.40` | `180 × 320` | Approach bends through `(-112.6,1.6) → (-115,3) → (-119.4,8.8)` |
| Three `15 m` spans (`z = 8.80`) | Span 1 `-121.2..-136.2`; Span 2 `-142.2..-157.2`; Span 3 `-163.2..-178.2` | `Y -9.70..-7.90, Z -0.40` | **`10` leaves × `150 cm` = `1500 cm`** each; **`180 cm` clear between rails** (`z 7.90..9.70`), rails `90 cm` high | Seven firm leaves = `10.50 m` on Ask 1; empty sky between supports |
| Stones 1 & 2, Landing | Stone 1 `-142.2..-136.2, z 5.3..12.3`; Stone 2 `-163.2..-157.2, z 5.3..12.3`; Landing `-187.2..-178.2, z 4.8..14.8` | `Z -0.40` top | Stones `600 × 700` (`400` rock); Landing `900 × 1000` | Deck tops flush at `y = -0.40` |
| Three flat-belt stations (NW corners `A, B`) | St 1 `(-117.2, 0.00, -0.70)`; St 2 `(-141.6, -0.40, 6.00)`; St 3 `(-162.6, -0.40, 6.00)` | `Y +0.70 / -6.00` | **Belt lane's proved envelope** (check target: `~120 × 60`, roller centres `~80`, `10` radii, `56` belt) | Seam bar + fixed pointer + separate linked bead wheel; **NO curved drum** |
| Ten-cup rack + opaque sailcloth hood | At each `(A+1.30, baseY+0.50, B+0.30)` | — | `140 × 62`, hood `146 × 68 × 38` | St 1 open (`2 × 5` cups, `11 cm` rim); St 2 & St 3 covered flush (zero view of cups until boy lifts cloth) |
| Collecting tipping tray & dial | St 1 tray `(-114.95, 0.56, -0.40)`, dial `(-115.28, 0.44, -0.06)` | `(-114.95, +0.40, 0.56)` | Tray `46 × 44 × 16`; dial `18 Ø` (`0–10`) | Boy sets `0–10`, whistles for tractor, tips whole tray once |
| **Resettable test strip (off main racks)** | Stone 2 south-east `(-159.05, -0.40..+0.20, 8.40)` | `(-159.05, -8.40, -0.40)` | Bench `145 × 50 × 42`; up to **`9` wooden sample beads** (`9 cm` Ø) | Explicitly **off the main racks** for extra practice; wooden beads never enter main racks or spend Drift stock |

## Boy stands, reaches, and division of work

### What the boy can touch
- **Station 1 (`(-114.62, 0.00, 0.05)`, `yaw -115°`)**: Boy stands beside the collecting tray (`0.578 m` -> 15 cm step puts it in easy arm grip `0.36 m`), turns the `0–10` dial (`0.762 m` -> 1 step west), blows the bridge whistle (separate prop later), and tips the whole tray onto the open 10-cup rack.
- **Station 2 (`(-140.42, -0.40, 7.02)`, `yaw -165°`)**: Boy stands directly in front of the covered rack; the opaque sailcloth cover is **`0.379 m`** from right shoulder (**`fits (lean)`**) so the boy lifts the sailcloth himself — never blown off by a fan!
- **Station 3 (`(-160.25, -0.40, 7.55)`, `yaw -160°`)**: Boy walks between the covered main rack (`z = 6.60`, 1 pace north) and the separate wooden test strip (`z = 8.40`, 1 pace south-east) for extra practice.

### What only the friends can do
- **Purple tractor**: Runs the flat belt (`1` complete forward seam-to-pointer circuit = `1` bead paid into the collecting tray, including too many on an overflow order like `4` when `3` fit). Never squeezed inside a drum.
- **Sunny (`lamp`)**: Casts one broad, even warm light pool at dusk over the boy's hands, the sailcloth, the chute, and the whole control without aiming at or lighting any specific setting.

### Measured shoulder reach table (from `asks.json`)

| Ask | Target | Owner | Shoulder | Point `(x, y, z)` | 3D dist | Horiz dist | Kind | Result |
|---|---|---|---|---|---:|---:|---|---|
| `01-station1-tractor-tangle` | Collecting tipping tray | Boy | R | `(-114.95, 0.62, -0.40)` | `0.578 m` | `0.529 m` | grip | Step 15 cm north-west -> `0.38 m` easy grip |
| `01-station1-tractor-tangle` | Setting dial (`4`) | Boy | L | `(-115.28, 0.44, -0.06)` | `0.762 m` | `0.641 m` | tap | Step 35 cm west along front |
| `01-station1-tractor-tangle` | Ten-cup rack | Boy | L | `(-115.48, 0.58, -0.35)` | `0.982 m` | `0.943 m` | grip | Step west along rack front |
| `01-station1-tractor-tangle` | Flat-belt bead generation | **Tractor only** | — | `(-117.15, 0.23, -0.45)` | — | — | belt | Friend drives flat belt (`1` forward lap = `1` bead) |
| `02-station2-sunny-dusk` | **Opaque sailcloth cover** | Boy | R | `(-140.30, 0.45, 6.60)` | **`0.379 m`** | `0.379 m` | grip | **fits (lean)** — boy lifts cloth himself |
| `02-station2-sunny-dusk` | Broad even dusk light pool | **Sunny only** | — | `(-139.35, -0.40, 6.98)` | — | — | lamp | Even pool over hands & whole control; no answer cue |
| `03-station3-test-strip` | Main covered rack (`3+3`) | Boy | L | `(-161.30, 0.45, 6.60)` | `1.369 m` | `1.369 m` | grip | Step 1 pace north-west |
| `03-station3-test-strip` | Resettable test strip (`9` wooden beads) | Boy | R | `(-159.05, 0.20, 8.40)` | `1.447 m` | `1.425 m` | grip | Step 1 pace south-east (off main racks) |

## Task cameras (1920 × 1080, bottom 12% caption reserve)

| Ask | Eye `(x, y, z)` | Aim `(x, y, z)` | vFOV | Safe box |
|---|---|---|---:|---|
| `01-station1-tractor-tangle` | `(-112.90, 2.65, 2.35)` | `(-116.55, 0.42, 0.05)` | `44°` | `3%..97% × 4%..88%` |
| `02-station2-sunny-dusk` | `(-139.65, 2.25, 10.65)` | `(-140.55, -0.05, 6.55)` | `43°` | `3%..97% × 4%..88%` |
| `03-station3-test-strip` | `(-157.05, 3.55, 12.75)` | `(-160.55, -0.10, 7.45)` | `46°` | `3%..97% × 4%..88%` |

*(Span 1 opening cut from `staging/FOR-THE-WORLD.md` line 41 remains `(-128.70, 12, 14) → (-128.70, -0.40, 8.80)`, `42°`, since the town cliff ridge masks the span from ground height at Station 1.)*

## For the world lead

- Build all three flat-belt stations to **the belt lane's proved envelope** (check target beside it: about `120 × 60 cm`, roller centres about `80 cm`, `10 cm` radii, `56 cm` belt width) at NW corners `(-117.2, -0.70)`, `(-141.6, 6.0)`, and `(-162.6, 6.0)`.
- Build three `15 m` spans centred on `z = 8.80`, each `10` moving leaves of `1.50 m`, **`1.80 m` clear between `0.90 m` rails** (`z = 7.90..9.70`), deck top `y = -0.40`, joining Stones 1 & 2 (`6 × 7 m`) and Landing (`9 × 10 m`).
- Build the opaque sailcloth hoods flush over Stations 2 and 3 (zero gaps or peeking) and the separate **resettable test strip of up to `9` reusable wooden sample beads** off the main racks at Stone 2 (`(-159.05, -0.40, 8.40)`).
- **Keep out:** NO curved drum, NO fan on Sunny, NO directional spotlight aimed at a setting, NO visible cups/bridge end on covered turns, NO bakery loan.

## For the staging lane

- Save `0–10` order before the tractor moves; bridge whistle triggers belt travel; one complete forward seam return pays `1` bead; immediate finish completes the unpaid remainder of the saved order; reverse, tyre turn, animation loop, and replay pay `0`.
- On overflow (e.g., setting `4` with `7` already seated), seat `3`, tangle the extra outside, leave the final lock open, and return all new beads to mill storage on retry.
- Keep Sunny's dusk light pool broad and constant across the hands and whole control (never changing brightness with the number).
