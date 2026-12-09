# Highwind Haven and the sky-ferry

## Walk the rebuilt island

From the game repository, restore the pinned game files and start the local game server.

```sh
node engine-tests/greybox/tools/restore-built.mjs
npm run dev
```

Open [Highwind Haven](http://127.0.0.1:5400/engine-tests/greybox/page/index.html?walk=1) in Chrome or Safari. Add `&time=dawn` for dawn or `&tier=low` for the lighter graphics. The world page uses PlayCanvas, the game sky and clock, and the island movement controller. The root URL opens the separate game shell.

`art/3d/greybox/layout.json` lists the drawn pieces and their tier files. The world files share the coordinate frame of the roost. The buildings, plants and terrain are installed under `engine-tests/greybox/library/`. Restoring a fresh checkout requires the studio library and its source files. Set `AW_STUDIO_LIBRARY` if the library is outside `~/Code/nerdy-games/library`. The library records a new local installation time when it restores missing copies.

For an asset update, use the studio library to install its new record in `engine-tests/greybox`. Run `node engine-tests/greybox/tools/extract-built.mjs` followed by `node engine-tests/greybox/tools/build.mjs`. The extractor verifies the source hashes and builds the shared physics pack. The page and movement checks share the town collision data. Each tier also loads its matching v25 ground, rock, steps and pier-root crowns. The island’s porch polygons remove grass tufts from the stonework before GPU upload. The large visual files stay in the studio library workflow.

The fitted sky-ferry ships in `art/3d/greybox/ferry-high.glb` and `ferry-low.glb`. The live walk, opening shot and camera tools place the selected model on the ferry’s moving frame. At the pier the boarding gate opens with the collision gate. To rebuild those two files from the studio’s December 7 piece, run `node engine-tests/greybox/tools/prepare-ferry.mjs ~/Code/nerdy-games/pieces/aetherwild/place.ferry`. The west-rim bridge footing is part of `haven-runtime.glb`. The normal world build fits its masonry to the walking hull, and the page applies the dock’s dressed-stone material.

## What is here

| Path | What |
|---|---|
| `src/layout.mjs` | The island as numbers and parts: the ground (1 m cells, clipped at the rim) and its cliff, the dock's spur and pier, the way in (boardwalk with its gap, crates, rise, bank), low walls and gates, the roost corner, the bakery and trellis (from the built pieces' own collision), the long grass, the square with Bea's stall and scale and the well, Orin's 30 m clock tower, Lio's map room, 23 houses of the four kinds, the windmill's hill with the mill, wheel, spring, scaffold, the channel and the fall, trees, the orchard, the bridge's footing, the islet |
| `src/ferry.mjs` | The sky-ferry (C1) in its own frame (+X the bow), its sailing route (bow first), the berth, and its motion (cruise, hold, run in, bob, the gust) |
| `src/spots.mjs` | Every named spot, which way someone there faces, and which moves reach it |
| `src/world.mjs` | The colliders (static island, the ferry's on its ride frame), a triangle-mesh ground, and the controller with a slide down the bank (the climb is the shared controller's own) |
| `src/route.mjs` | The nav grid made strict for a town (spans across a face swept with the body, the whole body over ground) and the bot that plays routes with the real controller |
| `src/glb.mjs`, `tools/build.mjs` | Write `art/3d/greybox/haven-greybox.glb`, `ferry-greybox.glb` and `layout.json` |
| `tools/extract-built.mjs`, `tools/extract-world.mjs` | Read the locked `library use` copies, verify their hashes, write the piece index and extract the triangle data used for world collision. |
| `tools/town-map.mjs` | The town map, drawn from the layout, with walking distances from the route finder |
| `test/reach.mjs`, `test/bots.mjs`, `test/ferry.mjs` | The checks (below) |
| `page/`, `vite.config.ts`, `serve.mjs` | The page draws the installed buildings, plants and water, the remaining grey scenery and the ferry on the game's own stage (`src/stage`) in the game's own light and air (`src/world/sky`: the dawn and day suns with their shadows, the sky and its clouds, the haze in layers on every surface, the cloud sea, the sky's own light, the camera frame's tone), with the game's water (`src/world/water`), the island's wind in its grass (`src/world/grass`) and trees (`src/world/sway.ts`), and a walk with the real controller. TypeScript, built by Vite on its own; `serve.mjs` builds it and opens it in Playwright and streams game files from a temporary loopback server |
| `run.mjs`, `film.mjs` | Its pictures (its own shots, or the art director's cameras with `--ad`) and films (the opening shot, a walk from the player's eye, the dawn-to-day glide) |
| `tools/light-cards.mjs`, `tools/cost.mjs`, `tools/fps.mjs`, `tools/darks.mjs` | The light's checks: grey cards measured against the passed frames, each part's cost per frame uncapped, the speed gate capped at 60 (with a soak), nothing near black |
| `tools/times.mjs`, `tools/time-sheet.mjs`, `tools/cost-ab.mjs` | The time of day's: pictures at each time from the art director's cameras or the page's shots (JPEG), one labelled sheet per proposed time for the user, and a feature's cost as an A/B pair of pages (the cloud shadows: built without them against with them) |

## The frame

Metres, glTF axes (+Y up). The island's origin is `anchor.roost`, the built M1 roost corner's (`art/3d/m1/world/world.json`): +X east, +Z south. The eleven rebuilt pieces use this shared world frame. The way-in includes the dock, roost, chalkboard and trellis. Its `spot.barrel` places the movable barrel. The original six M1 records also supply the stand-in fixtures for comparison. The ferry's frame: the middle of its main deck at deck height, +X its bow, +Z its starboard side.

## How to run it

Node needs `PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`. From the repo:

```
node engine-tests/greybox/tools/extract-built.mjs     # only when a built piece changes (needs the library use copies)
node engine-tests/greybox/tools/build.mjs             # the GLB files and layout.json
node engine-tests/greybox/test/walking-gate.mjs       # both tiers, the same walking checks as the full gate
node engine-tests/greybox/test/reach.mjs              # one tier, reverse flood and physical returns
node engine-tests/greybox/test/bots.mjs               # every spot and every move with the real controller (about 40 s)
node engine-tests/greybox/test/ferry.mjs              # the ferry (about 10 s)
node engine-tests/greybox/run.mjs [--time dawn|day] [--ad all]   # the pictures, Chromium on WebGPU (builds the page first)
node engine-tests/greybox/film.mjs --film walk|opening|glide      # the films, frame by frame on the game clock
node engine-tests/greybox/film.mjs --film glide --from midday --to dusk --ad eye-w4-rise-top   # the story's glide between two times
node engine-tests/greybox/film.mjs --film clouds --ad afar-1-east-above --speed 6               # the cloud shadows drifting (6x)
node engine-tests/greybox/tools/times.mjs --out DIR --ad eye-w4-rise-top,afar-3-from-the-ferry  # every time of day, JPEG
node engine-tests/greybox/tools/time-sheet.mjs --pictures DIR --time golden-hour --out SHEET.jpg  # a proposal's sheet
node engine-tests/greybox/tools/cost-ab.mjs --tier low              # what the cloud shadows cost, A/B, uncapped
node engine-tests/greybox/tools/light-cards.mjs --time day        # the light on grey cards
node engine-tests/greybox/tools/cost.mjs --tier high|low          # each part's cost per frame, uncapped
node engine-tests/greybox/tools/fps.mjs --tier high               # the speed gate, capped at 60, walking
node engine-tests/greybox/tools/darks.mjs PICTURE...              # nothing near black, per sixteenth of the frame
node engine-tests/greybox/tools/town-map.mjs          # the town map
```

Results go to `~/ai-runs/aetherwild-demo/world-greybox/` (checks/, pictures/, town-map/). The page's address switches:
`?time=dawn|day|0..1` or a time by name (`dawn`, `midday`, `afternoon`, `golden-hour`, `dusk`), `?tier=high|low`, `?still=1` (the
clock moves only when a check steps it), `?hide=sky,sea,water,grass,trees,people,ferry` (for costing), `?frame=0` (no
camera frame), `?clouds=0` (the drifting cloud shadows off) or `?clouds=none` (left out of the shaders, for costing).
Judging pictures (`run.mjs`, `times.mjs`) leave the cloud shadows off unless asked (`--clouds on`). The game uses day cloud shadows. The water pack follows the island's carved riverbed and supplies both flume surfaces when the windmill is present.

## What the checks prove

- **Reach** (`test/reach.mjs`): a flood over the island's nav grid from the roost (0.4 m cells, the controller's own moves: walking, steps to 0.3 m, slopes to 35 degrees, ledges 0.5 to 1.335 m, drops to 4 m, the gap jumped, the trellis climbed) must reach every named world destination. A reverse flood checks the route back. For every remaining one-way cell a bot starts on that cell and floor, walks or jumps using the real controller, and must finish standing at the roost. The gate requires no traps.
- **Bots** (`test/bots.mjs`): with the real controller, every spot from the roost; the way in from the ferry's gate (the gap jumped, three crates climbed, the bank slid) and back; the barrel pushed a metre; the trellis up and down with the roof's two Gearling spots; the bakery walked into; the square at a run; the windmill's hill. On every tested physics tick the body is never more than 2 mm into anything. This limit also applies to the ferry checks and the controller returns.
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
