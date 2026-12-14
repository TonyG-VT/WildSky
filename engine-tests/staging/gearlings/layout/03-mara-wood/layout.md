# 03 · Mara's Wood — Work-Spot Layout

**Base world:** `aw-haven-windmill-v2@32.0.0` (`dist/morning-assets/mill.glb` + `island.glb`).
**Axes:** Game metres (`+X` east, `+Y` up, `+Z` south). Blender conversion: `(X, Y, Z) = (x, -z, y)`.
**Elevations:** Hilltop scaffold foot `y = 12.00 m`; upper six-metre working landing `y = 18.00 m` (`x ∈ [-93.99, -89.90], z ∈ [-50.59, -45.31]`, south wooden railing at `z = -45.35`).

## Files in this folder

- `top-down.jpg` — Annotated straight-down orthographic plan (upper deck clipped at `y = 16.5 m` to reveal the lower wood rack, tractor basket tread, crawler high post, cargo cage proposal, and loading platform, with upper 18 m stands and cameras overlaid).
- `frames/01-lower-rack-crawler-tractor.jpg` — Lower hilltop work area: crawler hooking the `2.36 m` high post lip, boy aligning his string at the 6-bar unlabelled wood rack beside the travel control lever, purple tractor on the straight basket tread, proposed `135 × 80 cm` cargo cage, and the kept loading platform (`2.00 m` stick + `2.40 m` wrong cut).
- `frames/02-lift-hold-before-swing.jpg` — Upper 18 m landing (Picture 10): freezes **before the swing**. Boy presses single-stop `Raise` once. Shorter cream lift (`84 × 50 cm` deck at `59.73 cm`, double short X arms, support feet down, head facing away from joint) holds poppy-red grabber steady at bolt 1 (`103 cm`) gripping the `100 cm` brace.
- `frames/03-grabber-swing-short-gap.jpg` — Upper 18 m landing (Picture 06): grabber on steady shorter lift holds bolt 1 while boy swings the free end of a `90 cm` brace across a `95 cm` span, revealing a real `5 cm` gap to bolt 2.
- `asks.json`, `layout-check.json` (`check_frame_layout.py` exit 0, 0 flags across 3 frames).

## Library check

- `aw-haven-windmill-v2@32.0.0` (`passed` in `mill.glb`): supplies scaffold, ladders, hilltop, and 18 m landing.
- `aw-gearling-tractor@1.0.0` (`passed`, `0.41 × 0.31 × 0.666 m`), `aw-gearling-grabber@1.0.0` (`passed`, `0.367 × 0.578 × 0.636 m`, grip `0.4327 m` up and `0.2189 m` ahead).
- Crawler (`lane/gearling-crawler@3d323b2`, unpassed, `0.391 × 0.304 × 0.511 m`) shown with stand-in brass lip hook (hook lane proves the real hook).
- Shorter lift is clean stand-in geometry at the check's target centimetres (`84 × 50 cm` extended deck at `59.73 cm`, double short stacked X arms, four support feet down, head facing `-X` away from the joint). **Never** substitute `lane/gearling-crane@198eed2` (tall single X).
- `aw-mara-measuring-stick@1.0.0` (`untried`) is the old sliding-collar stave — **not used**.

## Pieces and stand-in sizes

| Piece | Game position `(x, y, z)` | Blender `(X, Y, Z)` | Dimensions (cm) | Notes |
|---|---|---|---|---|
| Wood rack (6 unlabelled bars) | `(-95.55, 12.34, -48.00)` | `(-95.55, +48.00, 12.34)` | `72 × 68 × 138` table; bars `90..115` by `5` | Common north alignment stop at `z = -48.66`; boy's own `100 cm` string beside rack; no numerals |
| High post & brass lip | `(-94.15, 13.18, -46.85)`, lip `y = 14.36` | `(-94.15, +46.85, 13.18)` | `18 × 236 × 18`, lip `24 × 6 × 24` | `2.36 m` above ground — unreachable by boy; crawler climbs & hooks lip for basket rope |
| Tractor basket tread | `(-94.15, 12.09, -49.15)` | `(-94.15, +49.15, 12.09)` | `110 × 18 × 58` straight tread | Tractor drives straight tread; boy's travel lever at `(-94.80, 12.94, -48.72)` |
| **Cargo cage (PROPOSAL)** | `(-94.15, 12.05, -45.75)` | `(-94.15, +45.75, 12.05)` | **Clear floor `135 × 80`** (outer `143 × 88 × 116`) | **Not a passed size** — proposal only; open ends fit `125 cm` distractor or folded crew; sweep must be proved against ladder, posts, sail, and 18 m deck before widening; **does NOT replace loading platform** |
| **Loading platform (KEPT)** | `(-96.95, 12.25, -46.80)` | `(-96.95, +46.80, 12.25)` | `110 × 50 × 275` | Still holds bare `2.00 m` stick and `2.40 m` wrong cut (used next morning & week later) |
| Upper sail joint & bolts 1–2 | Bolt 1 `(-91.65, 19.03, -48.60)`; Bolt 2 `(-90.65/-90.70, 19.03, -48.60)` | `Y +48.60, Z 19.03` | Bolts `103 cm` above `y = 18` deck; `100 cm` (Pic 10) or `95 cm` (Pic 06) span | Placed at `z = -48.60` so upper cameras stay inside the 18 m landing north of the south rail (`z = -45.35`) |
| Shorter lift stand-in | `(-92.22, 18.00, -48.60)`, `yaw -90°` | `(-92.22, +48.60, 18.00)` | Extended deck `84 × 50` at `59.73 cm` (`y = 18.5973`) | Double short X arms, 4 feet down, head facing `-X` away from joint; `Raise` post at `(-93.15, 18.90, -48.60)`; no height dial or glow |
| Grabber on deck | `(-91.96, 18.5973, -48.60)`, `yaw +90°` | `(-91.96, +48.60, 18.5973)` | `63.6 × 36.7 × 57.8` | Centred on `84 × 50 cm` deck (`10.2 cm` end / `6.65 cm` side margin); claw grips bolt 1 at `y = 19.03 m` (`59.73 + 43.27 = 103.00 cm`) |

## Boy stands, reaches, and division of work

### What the boy can touch
- **Lower wood rack (`(-95.25, 12.72, -48.30)`)**: `0.247 m` from right shoulder (`fits (arm)`); boy aligns his own string against the common stop, measures, picks unlabelled wood, and operates the basket travel lever (`(-94.80, 12.94, -48.72)`, `0.444 m` -> 1 short step north puts it inside easy grip `0.30 m`).
- **Upper `Raise` control (`(-93.15, 18.90, -48.60)`)**: `0.308 m` from right shoulder (`fits (arm)`); single press raises lift to its one fixed bolt-1 stop (no credit for pressing `Raise`).
- **Upper brace free end & bolt 2 (`(-90.75, 19.00, -48.58)` / `(-90.70, 19.03, -48.60)`)**: `0.347 m` grip (`fits (lean)`) and `0.325 m` tap (`fits (arm)`) from boy standing at `(-90.42, 18.00, -48.42)`. Boy swings the free end himself to test reach across the `95 cm` (or `100 cm`) gap.

### What only the friends can do
- **Crawler**: Climbs the high post (`2.36 m` up, `2.184 m` from boy's shoulder) and hooks the lip to route the hoist rope. Boy hooks his own measuring string on the bolts.
- **Tractor**: Powers the straight basket tread at `(-94.15, 12.19, -49.15)` while the boy controls travel and Send.
- **Shorter lift + grabber**: Lift raises grabber to `59.73 cm` and locks its support feet; grabber holds the near end of any chosen brace steady at bolt 1 (`103 cm`), freeing both of the boy's hands to swing the far end.

### Measured shoulder reach table (from `asks.json`)

| Ask | Target | Owner | Shoulder | Point `(x, y, z)` | 3D dist | Horiz dist | Kind | Result |
|---|---|---|---|---|---:|---:|---|---|
| `01-lower-rack-crawler-tractor` | Crawler on high post (`2.36 m` up) | **Crawler only** | L | `(-94.15, 14.36, -46.85)` | `2.184 m` | `1.581 m` | tap | Out of boy reach (friend-only climb) |
| `01-lower-rack-crawler-tractor` | Wood rack & alignment stop | Boy | R | `(-95.25, 12.72, -48.30)` | `0.247 m` | `0.208 m` | grip | **fits (arm)** |
| `01-lower-rack-crawler-tractor` | Basket travel control lever | Boy | R | `(-94.80, 12.94, -48.72)` | `0.444 m` | `0.435 m` | grip | Half-step north (`0.04 m` past `0.44 m` lean bar) |
| `02-lift-hold-before-swing` | Single-stop `Raise` button | Boy | R | `(-93.15, 18.90, -48.60)` | `0.308 m` | `0.305 m` | tap | **fits (arm)** |
| `03-grabber-swing-short-gap` | `90 cm` brace free end | Boy | R | `(-90.75, 19.00, -48.58)` | `0.347 m` | `0.315 m` | grip | **fits (lean)** |
| `03-grabber-swing-short-gap` | Second bolt (`95 cm` span) | Boy | R | `(-90.70, 19.03, -48.60)` | `0.325 m` | `0.272 m` | tap | **fits (arm)** |

## Task cameras (1920 × 1080, bottom 12% caption reserve)

| Ask | Eye `(x, y, z)` | Aim `(x, y, z)` | vFOV | Safe box | Why this angle |
|---|---|---|---:|---|---|
| `01-lower-rack-crawler-tractor` | `(-96.35, 17.05, -40.25)` | `(-95.45, 12.85, -47.35)` | `45°` | `3%..97% × 4%..88%` | Frames loading platform, 6-bar wood rack, boy with string, tractor tread, crawler on high post, and cargo cage proposal together |
| `02-lift-hold-before-swing` | `(-92.35, 19.15, -45.70)` | `(-92.00, 18.72, -48.60)` | `46°` | `3%..97% × 4%..88%` | **Inside** the 18 m landing north of the south rail (`z = -45.35`); unobstructed side profile of boy pressing Raise, shorter lift feet/double-X/head-away, grabber at bolt 1, and unswung `100 cm` brace |
| `03-grabber-swing-short-gap` | `(-91.20, 19.15, -45.95)` | `(-91.40, 18.80, -48.60)` | `45°` | `3%..97% × 4%..88%` | Inside landing; cleanly frames bolt 1 grip, `90 cm` brace, the visible `5 cm` short gap before bolt 2, and the boy swinging the far end |

## For the world lead

- Build the lower hilltop wood rack (`6` unlabelled bars per turn, `5 cm` steps, common stop), the `2.36 m` high post with real lip for crawler hook, and the straight tractor basket tread (`110 × 58 cm`) with child travel lever.
- **Cargo cage is a proposal (`135 × 80 cm` clear floor, not yet passed):** prove full sweep clearance against ladder, scaffold posts, pinned sail, and 18 m deck before widening anything. Keep the separate **loading platform** (`110 × 275 cm`) alongside — it must hold the `2.00 m` stick and a `2.40 m` wrong cut.
- On the 18 m landing, place the pinned sail joint at `z = -48.60`, bolt height `103 cm` (`y = 19.03 m`), with clear level deck for the shorter lift (`84 × 50 cm` deck at `59.73 cm`) and unobstructed camera room north of the south rail (`z = -45.35`).
- **Keep out:** no tall single-X crane, no crane cable, no height dial/glow, no numerals on the wood, no grip on air, no auto-aligning string hook.

## For the staging lane

- Save wood choice on `Send`. Reveal fit only after wood is chosen. A grip fault keeps the same wood and never scores as wrong length; pressing `Raise` earns no math credit.
- Keep Picture 10 frozen before the swing; keep the `5 cm` gap visually real on Picture 06 (`90 cm` wood across `95 cm` span).
- Keep upper cameras strictly north of `z = -45.50` inside the 18 m landing rail.
