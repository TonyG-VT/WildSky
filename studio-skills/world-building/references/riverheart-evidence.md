# Riverheart's world: the evidence behind the skill

Read this when you want a worked example: where a rule lives in Riverheart's code, which test holds it, or what a number was. Every number here is Riverheart's own (one unit is about 4 cm; the player stands 30.4 units tall), never a default. Repo: `~/Code/nerdy-games/riverheart` at main 87bc55b (2026-11-26), read only.

## Contents
1. Files
2. Sizes as ratio tests
3. Ground, contact and footings
4. Placement and scattering
5. Walkable ground
6. Rivers and banks
7. The rescale
8. Game-side tools (method only)

## 1. Files

| What | Where |
|---|---|
| The land as plain numbers: edges, depth, heightAt, landAt, walkable, places, trees, boulders, blockers | `src/world/valley.ts` |
| The land with the built places: `landWith`, the 3-unit village keep-out, `quickCleared` | `src/world/whole-land.ts` |
| The village plan: WANTS, `shore`, `settle`, footing, terraces, lanes, the hull, `solid`, `noWalk` | `src/world/places/plan.ts` (`planPlaces(valleyLand(), 20261127)`) |
| Footings drawn down into the ground | `src/world/places/house.ts` `addCottage`, `src/world/places/village.ts` `addTerrace` |
| Stones and their seat | `src/world/rocks.ts` |
| Trees and their per-tree streams | `src/world/trees.ts` `stream()`, `src/world/valley.ts` `nearTrees()` |
| Contact patches under things that stand | `src/world/standing.ts` (`world.standing = () => whoStands(...)`) |
| Plain-file rule (no engine, no `Math.random`, `Date` or timers) | `test/world/purity.test.ts` |
| The path finder the reach tests copy | `src/player/grid.ts` (cell 0.8 of the radius; a cell is free when every cell within the radius reads walkable at its middle: a 3x3 block at that size) |
| The world's own README (sizes table, how the Stage uses the land, costs) | `src/world/README.md` |

## 2. Sizes as ratio tests

The lead's reading of the user's sizing words was approved at 01:16 and 01:22 on 2026-11-25 (`~/ai-runs/riverheart/wed/VALLEY-PLAN.md`, "Sizing"); the reading includes "Nothing is built small to look far" and "In every check, anything whose size doesn't make sense is a must." The tests that hold it:

| Rule | Bar | Test |
|---|---|---|
| Their door to them | over 1 and under 1.5 times their height | `plan.test.ts` "fits a Thimbling" |
| Their step | rise under 0.2 of their height | same |
| Their house | ridge 2.6 to 4.6 of their height | same |
| Her door | taller than 1.3 of her height, wider than two of her bodies | `plan.test.ts` "fits her: she walks in through its door" |
| Their mill wheel | wider than 2.5 of them, under a quarter of her | `plan.test.ts` "is the Thimblings' size" |
| Trees | 150 to 400 tall, clear trunk over twice her height | `valley.test.ts` "has trees that tower over her" |
| River at the quay | 500 to 1000 across, deeper than her height in the middle | `valley.test.ts` first test |
| Her walk door to quay | 15 to 25 s at her speed | `valley.test.ts` "is a short walk" |
| The brook | a fall over 6 and under half her height; pool deeper than 0.3 and under her wading depth ("a creek, not a river") | `valley.test.ts` "comes down the brook" |
| Bridge | road wider than three of her bodies; parapet 0.35 to 0.7 of her height | `plan.test.ts` "is at her size" |

By eye: the world preview's `?her=x,z,yaw[,1]` draws a grey block her size (kneeling with the 1), and `tools/world/her.mjs` shoots the real character in place.

## 3. Ground, contact and footings

- Places: `place(id)` returns `y: p.y ?? heightAt(x, z)`; `OLD_NAMES` maps old ids. Tested in `valley.test.ts` "stands them on the ground, the stone or the water".
- Two heights: `heightAt` (quay top 0.3, jetty top 0.3, else `landAt`) for people and props; `landAt` (ground or river bed) for stones.
- Footing: `groundUnder()` reads a 3x3 lattice under the footprint; floor at `high + 0.02`; `addCottage` draws its stone plinth from the lowest corner reading minus 0.5 (builder units); a terrace stands at `max(high, water + 0.8) + lift` and its walls go down to the low reading minus 0.45 x scale; `flightOf()` counts steps down until the next would meet the ground.
- Stones: `seat()` reads 8 points at 0.7 r, lowers by up to 0.3 r with `smooth(0.2, 0.7, rise / 0.7 r)`; pebbles sit at `landAt + 0.22 r`. "none hangs in the air" (363022f, fix1-land.md 23:50 Wed).
- Life spots: within 0.45 of the ground, or exactly on a terrace's top, never inside a wall (`plan.test.ts` "stand on the ground or a terrace").
- Contact patches: one soft patch of each thing's drawn size, darkening toward a share of the sky's blue-violet, never black; stops short of a drop into water (fix1-land 7f34463 and 798ff22; fix2-land item 3; BUILD-4 fix 11).

## 4. Placement and scattering

- `planVillage()`: WANTS entries `{ ref: 'corner' | 'down' | 'up' | 'way', along, back, turn, lift? }`; `shore()` steps in from the water by 0.5 and halves the last step five times; `settle()` = off the landing, `offTrails` (3 passes, clear = path half-width + 3 body radii + twice the house's room), `offColumns` (trunks and boulders, r + room + 1.8), `offRoots`, then inland by 0.5 steps until 0.6 above the water. Pairwise minimum 8.4; turn `quay.yaw + want.turn ± 4.5` from the seeded stream.
- Lanes: a greedy spanning tree; an edge costs its length plus 40 for every blocked sample (one every 0.4); a bend about every 8.25, offset sideways within a 2.55 spread (and at most 0.2 of the lane), dropped where blocked.
- Spread tests (`plan.test.ts`): 8 to 15 cottages; each pair further apart than half widths plus 2.25; spread over 55 by 40; at least 4 whose nearest neighbour is over 12 away; at least n-1 different turns; no two neighbours alike; dry; off the lesson spots; clear of roots.
- Trees (`nearTrees()`): three placed by hand; the rest one per 70-unit cell, jittered over 0.6 of it, chance `0.12 + 0.75 x smooth(170, 430, distance from water)` (times 0.4 between the quay and the cottage), keep-outs round the quay, path, cottage pad, brook, the big trees' crowns, the spring and the beach. Each tree's look draws from `stream(seed, x, z, salt)`.
- Stones on cleared ground still roll their numbers into a thrown-away `spare` builder (`rocks.ts`), as do the oak's bushes (`places/oak.ts`, "made but not kept, so all the rest comes out as it did").

## 5. Walkable ground

- `canWalk` (valley.ts): the quay is walkable; the ferry's water and the jetty are not; water deeper than 0.05 in the river or 3.4 in the brook is not; a rise over 1.5 across 2 units is not; inside a trunk's disk (1.25 of its radius, the oak 1.5) or a boulder's (0.92 r in main, 1.3 r + 2.9 on lane/fix3-land) is not. Cached in an `Int8Array` of 1-unit squares; solids found through a 32-unit bucket hash.
- The built world (`landWith`): `land.walkable && !places.solid && !villageGround`, where `places.solid` is `plan.noWalk` (the hull round every yard and frame, grown by 0.7 of her radius, plus each building's footprint with 0.525 to spare) and `villageGround` adds 3 round anything built.
- Reach tests: `whole-land.test.ts` floods from the kneel spot over the cells she fits and must reach quay, walk.quay, cottage.gate, pebble-patch, walk.pebble-patch, spring.bank and path; `plan.test.ts` repeats it at grid phases 0, 0.37 and 0.71 and checks every step of her ways.
- Evidence on the built game: `checks/fix1/places/keywalk.mjs` (door to quay by keys, 18 s, no stop, 2026-11-25); `npm run walk` in Build 4 (keys to the quay 8.4 s, clicks to the Pebble Patch 5.5 s, keys back 5.5 s); fix3-land's walks (her body 5.0 to 10.6 clear of the stone).

## 6. Rivers and banks

- Edges are functions of x: `nearEdge(x)` dead straight along the quay's face, a sine wobble faded in away from it (`smooth(40, 110, x)`), plus local bumps and cuts (the Pebble Patch, the spring's cove, the brook's mouth); `farEdge(x)` wobbles on its own.
- Depth by distance d from the edge: `3.2 (1 - e^(-d/14)) + 58 smooth(22, 240, d)`: a shallow shelf, then a long fall to the deep middle; a scoured pool at the quay's face.
- Tests (`valley.test.ts`): width and middle depth along 900 units; under 2 deep at 6 out, under the wading depth at 15, over it at 120; the quay's face straight with water deeper than 1.5 against it; ground flush within 0.1 on its three land sides; no walkable neighbours more than 1.6 apart in height; her path dry, on path, sloped under 0.3; never in the river or the brook past her shins.

## 7. The rescale (lane/bigger, 2026-11-25)

`THEIR_SCALE = 1.5` in `house-spec.ts`; builders keep shape numbers and draw through `MeshBuilder.push(x, y, z, yaw, scale)`; every number `house-spec.ts` and `plan.ts` give out is in world units; the village spread by the same factor. Checked: the gate (1,544 node and 75 browser tests), the walk bot through nine chapters, the film by hand, 14 views before and after at 1920x1080 on one contact sheet under the reference painting, `npm run perf` level with the previous build (worst frame 550 ms against 533). It broke three things at her work spot (bigger.md "Choices made"): see the work-spots skill.

## 8. Game-side tools (method only; they import the game)

- **Offline walk in Node** (`~/ai-runs/riverheart/wed/notes/fix1-land-keywalk.mjs`, `fix3-land-route.mjs`): load the game's TypeScript through Vite with no port, `createServer({ root, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } })` then `server.ssrLoadModule('/src/...')`; walk the real grid and walker; print a text map (`.` fits, `:` walkable but too tight, `~` river, `#` no-walk, `H` house). Run it in a copy of the repo, not a shared checkout: Vite may write its cache there.
- **Body against a drawn solid on the built page** (`fix3-land-boulder-walk.mjs <worktree> <out> <name> [--from] [--ways=keys,clicks]`): plays the walks, reads the solid's drawn corners offline, measures the body against them at every frame, writes a 3x3 ffmpeg sheet and a JSON report; exits 0 only if the character arrived and was never inside.
- **Before and after at the same cameras** (`tools/bigger/shoot.mjs --tag --from=<build> --only`, `sheet.mjs --painting`): its `about` keeps the camera on a spot that moved.
- **Geometry hash per seed** (`/private/tmp/fix3/rockhash.mjs`, scratch): replace the mesh builder's `build()` with one that feeds every position, normal and colour into a SHA-256, build the rocks for several seeds, print the hash per seed. Clamping the boulders' lumps left the game's own seed (1) unchanged (574e182f302cd19c before and after) and changed seeds 3 and 20261127, so the fix to the walk came from the wider no-walk ground.
- **Every named place before and after** (`/private/tmp/fix3/places.mjs`, scratch): for each of the 41 places, can she stand there and where does the path finder stop her; only `mill`, `mill.fall` and `spring` changed (fix3-land.md).
