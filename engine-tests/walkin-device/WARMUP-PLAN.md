# The shader warm-up plan for the demo's two walk-ins

Engine proof 3's written plan (PASS-MARKS.md, W5): what is drawn behind which cover, in which states, how to add a
place, and the command that checks it cold. Proven on Plum's bakery (aw-bakery 1.0.0) and a grey-box ferry cabin;
the numbers are in RESULTS.md.

## Why walk-ins need a plan

PlayCanvas 2.24 on WebGPU builds a render pipeline the first time each mesh is drawn in each state, on the spot and
synchronously (it never uses `createRenderPipelineAsync`). With a cold cache (the CTO's first visit), each new
pipeline costs tens to hundreds of milliseconds, and a room shown for the first time builds many at once. Measured
on this Mac (cold, three runs each): walking into the bakery with only the street warmed built 24 pipelines in play
and froze the picture for 483 to 517 ms in Chromium (780 ms in WebKit) at the door, again as the camera went in, and
again on the way out; the grey-box cabin froze for 1,050 ms. With the plan below, the same cold walks built none, and
their slowest frame in Chromium was 16.8 ms.

A walk-in shows things the street never drew:

- its room (hidden from the street, shown as the door opens), with meshes of its own and their own vertex layouts;
- its lamps' light and shadows, which every mesh in a lamp's reach casts with a shadow shader of its own, the child's
  skinned body and each Gearling included;
- its walls faded while the camera is inside (each faded material is a new shader) and its roof lifted;
- the same room seen from the street through the open door with the walls whole (the walls' own shadows in the
  lamps' light are new there too).

Small proxy spheres (the stage's ShaderWarmup) don't cover these: a pipeline also depends on the mesh's vertex
layout and on every pass it is drawn in. So the plan draws the real meshes (which also covers the vertex-colour
materials the proxies skip).

## The plan

1. **Everything is warmed behind the first loading cover.** The demo is small (one island, the ferry, two walk-ins),
   so there is one cover, at the first load, and no other. The cold cost behind it, measured: about 3.7 s more than
   warming the street alone in Chromium (8.3 to 8.6 s from the page opening to the cover lifting, against 4.6 to
   4.7 s) and about 4.6 s more in WebKit (11.4 to 11.8 s against 7.0 s), with the Mac's load average at 8 to 16 from
   other jobs (the user's rule: the wait is measured, never limited). Nothing is warmed during play.
2. **The stage rehearses each state a place can be seen in** (`src/stage/walkin-warmup.ts`, run by the stage's
   `warmUp()` after its proxies): `shell.stage.warmStates([...])` takes a list of `{ name, enter(), leave() }`.
   `enter()` puts the place in the state, puts the camera where that state is seen from and switches the camera's
   culling off, so every mesh is drawn once; the warm-up draws until three frames in a row come in under 34 ms (at
   most 600 frames or 15 s a state); `leave()` puts everything back. Each walk-in gives two states:
   - **room shown, walls whole:** the room and its lamps on, the door open, the walls and roof as from the street;
   - **room shown, walls faded:** the same with the walls faded and the roof lifted, as from inside.
   In both, **whoever can walk in stands in the room** for the rehearsal (the child and the Gearlings), so their
   shadows in the lamps' light are built: without it the child's own lamp shadow was still built at the door.
3. **One state with the culling off draws everything else** the start view doesn't show (the Gearlings in the long
   grass, the roost's far side, the ferry): "everything in view".
4. **States that change the picture without new meshes are rehearsed the same way** when a place has them: the roost
   with all ten home (every perch lit, every Gearling on a perch).
5. **After a lost graphics device, the whole warm-up runs again** behind the recovery's cover
   (`src/stage/device-recovery.ts` with `src/core/device-plan.ts`): a new device has none of the old pipelines.
   Two warm-ups never run at once (the stage chains them).

## The two walk-ins

| | The bakery (aw-bakery 1.0.0) | The ferry cabin (grey box until the ferry is built) |
|---|---|---|
| Room, hidden from the street | floor, the interior pieces (`interior_c_*`), oven, oven ledge, bead bowl, counter kick, chimney breast | `cabin.room` (floor, table, bench, chart, lantern) |
| Walls that fade from inside | `shell_c_stone_wall+plaster_inside`, `shell_c_stone_dressed`, `shell_c_oak_timber`, `shell_c_stone_plinth` (their own material copies, so furniture sharing oak doesn't fade) | `cabin.walls` |
| Roof lifted from inside | `shell_c_roof_boards+roof_tiles`, `shell_c_roof_tiles`, the chimney | `cabin.roof` |
| Lamps | two clustered omni lights, one with a shadow | one clustered omni light with a shadow |
| Door | `bakery.door`, +88 degrees about its own +Y | `cabin.door`, the same |
| Rehearsal states | walls whole; walls faded (child and Gearlings in the room) | the same |

The bakery file mixes inside and outside props in its `props_c_*` meshes (joined by material), so those stay drawn
from the street; a file split into an outside and an inside would let the room hide whole.

## Adding a walk-in

1. Name its room, walls, roof, door and lamps (a `WalkIn` in `page/walkin.js` shows the shape; the game's own walk-in
   code belongs to the walk-in lane, `code.walk-ins`).
2. Give the stage its two rehearsals with `shell.stage.warmStates(...)`, the visitors in the room.
3. If it has a state of its own (a lit window, a moving machine, a new material), add a rehearsal for it.
4. Check it cold (below). Any pipeline built after the cover lifts is a state the rehearsals missed: the check names
   the moment, and the place's rehearsals get that state.

## The check, cold

```
cd engine-tests/walkin-device && ./setup.sh && node build.mjs
node run.mjs walkin --warm plan --runs 3            # the bakery
node run.mjs walkin --warm plan --place cabin --runs 3
node run.mjs walkin --warm control --runs 3         # the trap: must stall, or the runs weren't cold
node run.mjs walkin --warm plan --browser webkit --runs 2
```

Each run is cold: a fresh browser and profile, Chromium's shader disk cache off, and every shader salted with a value
new to that run (probe.js), so macOS's Metal cache can't serve it. Nothing shared is emptied, so other jobs' runs are
untouched. It passes with 0 render pipelines and 0 shader modules built after the cover lifts and no frame over
33.4 ms. Warm runs hide all of this, so the cold check belongs in the nightly runs (NEXT.md).

## What it doesn't cover yet

- Places loaded during play: the demo loads everything at the start. A bigger game that streams places would need
  pipelines built ahead without a cover; PlayCanvas 2.24 has no asynchronous pipeline building, so that is either an
  engine change (calling `createRenderPipelineAsync` for a place before it is shown) or a short cover at a door.
- The real ferry and its sailing deck, the town's other buildings (their doors stay shut in the demo), and the look
  the user approves: each brings its own materials and states, which go into the rehearsals as they land.
