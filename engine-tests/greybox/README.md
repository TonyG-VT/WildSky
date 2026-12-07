# Highwind Haven and the sky-ferry, in grey

Job 12 of the demo (world-greybox): every place the demo walks, laid out at game size in grey, with collision; a
bot that reaches every spot with each move the place needs; nothing that traps the child; and the town map for
look checkpoint 1, drawn from it. Engine-free JavaScript, like the movement proof beside it, whose physics adapter,
controller, ride frames and nav grid it uses unchanged (`../movement/src/`).

## What is here

| Path | What |
|---|---|
| `src/layout.mjs` | The island as numbers and parts: the ground (1 m cells, clipped at the rim) and its cliff, the dock's spur and pier, the way in (boardwalk with its gap, crates, rise, bank), low walls and gates, the roost corner, the bakery and trellis (from the built pieces' own collision), the long grass, the square with Bea's stall and scale and the well, Orin's 30 m clock tower, Lio's map room, 23 houses of the four kinds, the windmill's hill with the mill, wheel, spring, scaffold, the channel and the fall, trees, the orchard, the bridge's footing, the islet |
| `src/ferry.mjs` | The sky-ferry (C1) in its own frame (+X the bow), its sailing route (bow first), the berth, and its motion (cruise, hold, run in, bob, the gust) |
| `src/spots.mjs` | Every named spot, which way someone there faces, and which moves reach it |
| `src/world.mjs` | The colliders (static island, the ferry's on its ride frame), a triangle-mesh ground, and the controller with a slide down the bank (the climb is the shared controller's own) |
| `src/route.mjs` | The nav grid made strict for a town (spans across a face swept with the body, the whole body over ground) and the bot that plays routes with the real controller |
| `src/glb.mjs`, `tools/build.mjs` | Write `art/3d/greybox/haven-greybox.glb`, `ferry-greybox.glb` and `layout.json` |
| `tools/extract-built.mjs` | Reads the built pieces (`library use` copies, git-ignored) into `data/built-pieces.json` |
| `tools/town-map.mjs` | The town map, drawn from the layout, with walking distances from the route finder |
| `test/reach.mjs`, `test/bots.mjs`, `test/ferry.mjs` | The checks (below) |
| `page/`, `run.mjs` | A PlayCanvas page on WebGPU that draws the two GLB files, and its pictures |

## The frame

Metres, glTF axes (+Y up). The island's origin is `anchor.roost`, the built M1 roost corner's (`art/3d/m1/world/world.json`): +X east, +Z south. The built pieces (aw-bakery, aw-trellis, aw-roost-frame, aw-chalk-board, aw-dock, aw-barrel) stand at their M1 place nodes unchanged, so Copy A's stand-ins drop in where the grey box has them. The ferry's frame: the middle of its main deck at deck height, +X its bow, +Z its starboard side.

## How to run it

Node needs `PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`. From the repo:

```
node engine-tests/greybox/tools/extract-built.mjs     # only when a built piece changes (needs the library use copies)
node engine-tests/greybox/tools/build.mjs             # the GLB files and layout.json
node engine-tests/greybox/test/reach.mjs              # every spot reached, no traps (about 3 s)
node engine-tests/greybox/test/bots.mjs               # every spot and every move with the real controller (about 40 s)
node engine-tests/greybox/test/ferry.mjs              # the ferry (about 10 s)
node engine-tests/greybox/run.mjs                     # the pictures, Chromium on WebGPU
node engine-tests/greybox/tools/town-map.mjs          # the town map
```

Results go to `~/ai-runs/aetherwild-demo/world-greybox/` (checks/, pictures/, town-map/).

## What the checks prove

- **Reach** (`test/reach.mjs`): a flood over the island's nav grid from the roost (0.4 m cells, the controller's own moves: walking, steps to 0.3 m, slopes to 35 degrees, ledges 0.5 to 1.335 m, drops to 4 m, the gap jumped, the trellis climbed) reaches every spot; a flood back along the same moves reversed reaches every cell it reached (no traps).
- **Bots** (`test/bots.mjs`): with the real controller, every spot from the roost; the way in from the ferry's gate (the gap jumped, three crates climbed, the bank slid) and back; the barrel pushed a metre; the trellis up and down with the roof's two Gearling spots; the bakery walked into; the square at a run; the windmill's hill. The body never goes more than 2 mm into anything.
- **Ferry** (`test/ferry.mjs`): bow first along its whole route; a child standing at the bow rail for 30 s while it sails and through the gust doesn't move; the deck, the cabin, the steps to Gale's wheel, the crates walked and climbed while it sails; running and jumping at every rail from nine places never carries the child over; the deck has no traps; it docks at the berth to the millimetre; at rest the dock's walkable edge is a short step (0.25 m) from the ferry's side all along its gate, level with its deck and never touching; the child walks off through the gate onto the pier without leaving the ground, and on to the roost; the balloon and rotors hide none of the view ahead from the bow, the follow camera or behind Gale.

## The ferry's cabin and the berth (2026-12-07, lane world-fix-1)

- The cabin is the one the user passed in the cabin drawings (`~/ai-runs/aetherwild-demo/look/island-refs/06a` and `06b`: "About 5 m wide and 4 m deep"): 4 m long and the hull's whole width under the back deck (4.76 m inside its side walls, which are the hull's sides), 2.3 m to its ceiling; a bench along each side, the chart table in the middle of the back wall, the stove in the back corner on the port side, the door in the front wall's port half. The movement proof's 3 m cabin and the lockers beside it are gone.
- The dock at the berth is this grey box's pier, at the built dock's place, 2.8 m wide: its deck collision runs to the drawn edge, 0.25 m from the docked ferry's side (`layout.json` `sizes.berth`). aw-dock@1.0.0's own collision stops 0.32 m short of its drawn edge on that side (a 2.24 m deck, then a kerb and an edge beam with no collision: 0.57 m from the ferry) and its crate, rope coil and sack stand where the ferry's gate opens, so it isn't the collision at the berth; the dock's rebuild keeps this pier's walkable surfaces.
- `layout.json` `sizes.fall` holds where the channel's water really goes over the rim (its crossing of the rim, not its last control point) and the way it falls; the sky's fall room is set from it (`src/core/sky/layout.ts`, with a test that fails if they drift apart).

## For other jobs

- Ferry and town art (job 24), the ferry's lessons (learn-lp1-*): build on `art/3d/greybox/*.glb` and `layout.json`; keep the walkable surfaces and the spots, or move them and re-run the checks.
- Movement code: the bank's collision is tagged `slide` (`src/world.mjs` has a slide). The two climb fixes this grey box found (the climb over the top took the roof's height as a world height; the climb down started from anywhere within 0.8 m of the trellis without lining up) are in the shared controller (`../movement/src/controller.mjs`) since 2026-12-07, with their tests in `test/movement/climb.test.ts`.
- Sky: the route (`ROUTE_CTRL`), the berth, the hold point, the island's size and the fall's rim are in `layout.json`; `test/sky/greybox-layout.test.ts` fails if the sky's copies drift from it.
- Grass: the long grass is `ROOST.longGrass` (its outline drawn as `grass.long`).
