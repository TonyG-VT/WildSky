# 05 · Water Wheel, Next Morning — Work-Spot Layout

**Base world:** `aw-haven-windmill-v2@32.0.0` (`dist/morning-assets/mill.glb` + `island.glb` + `water.glb`).
**Axes:** Game metres (`+X` east, `+Y` up, `+Z` south). Blender conversion: `(X, Y, Z) = (x, -z, y)`.
**Elevation:** Hilltop meadow beside the east flour wheel `y = 12.00 m`.
**Crew rule:** **NO Gearling helper at the choices.** Basket arrives by wind power (no tractor).

## Files in this folder

- `top-down.jpg` — Annotated straight-down orthographic plan showing the separate flour wheel, lock lever, wind-driven basket stop, dry-bank measuring bays, 6-bar unlabelled choice rack, and covered private-hold box (all kept strictly south of the tailrace stream).
- `frames/01-wind-basket-and-flour-wheel.jpg` — Morning wide establishing shot: wind-driven open wooden basket arriving on dry north bank, separate stone flour wheel with red lock lever, boy alone at the dry south-east work benches, 6 unlabelled bars, and covered private-hold box.
- `frames/02-private-string-choices.jpg` — Close work shot of the boy alone at the three private string bays (`85 cm` taut, `95 cm` slack string, `80 cm` far bolt under cloth) and six unlabelled choices (`5 cm` steps) with covered private-hold box — no numerals, no helper.
- `asks.json`, `layout-check.json` (`check_frame_layout.py` exit 0, 0 flags across both frames).

## Library check

- `aw-haven-windmill-v2@32.0.0` (`mill.glb`): provides the real east water/flour wheel (`(-80.90, 15.30, -47.50)`), stone pier, and tailrace stream (which runs east-northeast across `z ≈ -46.5..-45.5`).
- All benches, choice rack, and private-hold box are placed on the **dry meadow terrace** south of `z = -44.80` (`y = 12.00 m`), clear of the tailrace stream!

## Pieces and stand-in sizes

| Piece | Game position `(x, y, z)` | Blender `(X, Y, Z)` | Dimensions (cm) | Notes |
|---|---|---|---|---|
| Wind-driven basket & overhead arm | `(-77.75, 12.08, -48.20)` | `(-77.75, +48.20, 12.08)` | Open slat basket `80 × 115 × 106` | Suspended by wind hoist rope from post at `(-78.80, -48.20)`; **no tractor** |
| Flour-wheel lock lever | `(-79.25, 12.94, -46.85)` | `(-79.25, +46.85, 12.94)` | Post `14 × 88 × 14`, red lever `24` | Boy locks the separate flour wheel here before measuring |
| Three private string bays bench | `(-77.68, 12.34, -44.20)`, top `y = 12.72` | `(-77.68, +44.20, 12.34)` | Bench `124 × 68 × 128` | Dry bank (`z = -44.84..-43.56`): Bay 1 = **`85 cm`** taut (`z = -44.70`); Bay 2 = **`95 cm`** slack (`z = -44.20`); Bay 3 = **`80 cm`** far bolt under removable cloth (`z = -43.70`). **No numerals.** |
| Six-bar unlabelled choice rack | `(-76.00, 12.34, -44.20)`, top `y = 12.72` | `(-76.00, +44.20, 12.34)` | Bench `122 × 68 × 86`; bars at `13 cm` pitch | Common west alignment stop at `x = -76.58`. Offers 6 unlabelled bars by `5 cm` per turn: **`75–100 cm`** (for 85), **`90–115 cm`** (for 95), **`60–85 cm`** (for 80) |
| Private-hold covered box | `(-75.05, 12.38, -45.25)`, lid `y = 12.78` | `(-75.05, +45.25, 12.38)` | `120 × 76 × 42` + opaque lid | Holds all three chosen bars privately — fits, sounds, and looks stay hidden until all 3 selections are saved |

## Boy stands, reaches, and division of work

### What the boy can touch
- **Wheel lock lever (`(-79.25, 12.94, -46.85)`)**: Boy walks from the basket landing (`(-77.75, -48.20)`) to the stone wheel pier (`(-79.25, -46.85)`) and pulls the lock lever (`y = 12.94 m`, shoulder height = easy arm grip `~0.30 m`).
- **Three string-measure bays (`y = 12.72 m` top)**: Standing along the south/east edge of the bench (`(-76.82, 12.00, -43.40)` stepping `0.5–1.0 m` north/west along the bench side), the boy pulls the slack out of Bay 2 (`95 cm`), lifts the cloth off Bay 3's far bolt (`80 cm`) by hand (`0.461 m` from `(-76.82, -43.40)` -> 10 cm step puts it in easy grip!), and aligns his own measuring string against the west stop of the 6-bar rack (`0.651 m` -> 1 short step east).
- **Private-hold box (`(-75.05, 12.78, -45.25)`)**: Boy places each selected bar into the box; box stays shut until all three first selections are stored.

### What only a Gearling can do
- **None.** No Gearling helps with the basket, the wheel lock, lifting the cloth, pulling slack, or picking bars.

### Measured shoulder reach table (from `asks.json`)

| Ask | Target | Owner | Shoulder | Point `(x, y, z)` | 3D dist | Horiz dist | Kind | Result |
|---|---|---|---|---|---:|---:|---|---|
| `01-wind-basket-and-flour-wheel` | Flour wheel lock lever | Boy (walk to pier) | L | `(-79.25, 12.94, -46.85)` | `4.315 m` | `4.314 m` | grip | Boy locks wheel on arrival before stepping to benches |
| `02-private-string-choices` | Bay 3 cloth (`80 cm`) | Boy | L | `(-77.28, 12.80, -43.70)` | `0.461 m` | `0.458 m` | grip | `2 cm` past lean bar; 10 cm step puts cloth in easy arm grip |
| `02-private-string-choices` | Bay 2 slack string (`95 cm`) | Boy | L | `(-77.68, 12.78, -44.20)` | `1.085 m` | `1.082 m` | grip | Step 1 pace north-west along bench edge |
| `02-private-string-choices` | Bay 1 taut string (`85 cm`) | Boy | L | `(-77.68, 12.78, -44.70)` | `1.472 m` | `1.470 m` | grip | Step north along bench edge |
| `02-private-string-choices` | 6-bar choice rack stop | Boy | R | `(-76.40, 12.76, -43.88)` | `0.651 m` | `0.645 m` | grip | Step 1 short pace east to align string with rack stop |

## Task cameras (1920 × 1080, bottom 12% caption reserve)

| Ask | Eye `(x, y, z)` | Aim `(x, y, z)` | vFOV | Safe box |
|---|---|---|---:|---|
| `01-wind-basket-and-flour-wheel` | `(-71.60, 16.35, -39.15)` | `(-77.45, 13.15, -45.25)` | `44°` | `3%..97% × 4%..88%` |
| `02-private-string-choices` | `(-74.75, 15.05, -40.85)` | `(-76.65, 12.77, -44.35)` | `44°` | `3%..97% × 4%..88%` |

## For the world lead

- Seat all three work props (measuring bench, 6-bar choice rack, covered private-hold box) on the **dry meadow terrace** south of `z = -44.80` (`y = 12.00 m`), clear of the tailrace stream at `z ≈ -46.2`.
- Keep the wind-driven basket visually wind-powered (rope + wind pulley beam, no tractor tread) and give the separate flour wheel a reachable physical lock lever at `(-79.25, 12.94, -46.85)`.
- Keep all six choice bars per turn unlabelled (`75–100`, `90–115`, `60–85 cm` by `5 cm` steps) with one common alignment stop on the west end, and keep the Bay 3 cloth removable by the boy's hand.
- **Keep out:** no Gearling helper at any choice, no tractor at the wind basket, no printed lengths, no fit/sound/visual reveal until all 3 selections are stored.

## For the staging lane

- Store each of the three first selections (`85`, `95`, `80 cm`) privately in the covered box with zero fit, audio, or visual feedback until all three are in (`CHECK-FINAL.md` part 6 rule 5).
- After all three are saved, reveal results together, repair any misses, and practise once with different numbers before moving to the dry water channel (`09-channel`).
