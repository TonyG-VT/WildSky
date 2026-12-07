# The grass

The grass lane's work (design part 18, job 13): "The long grass, built the way Grassworks works (vendor/grassworks
and riverheart/docs/GRASS.md) in PlayCanvas: tall enough to hide the four Gearlings until the child walks near, the
ripple that runs toward a goal when the child asks the way, wind, and a lighter version for the lower tiers."

The user, on Grassworks (2026-10-26): "if we can rebuild our own grass to work like that then that fine, use
grassworks as something to rebuild from so you understand how they did it". The look follows the Highwind Haven
pictures the user approved on 2026-12-06 ("I approve the images of the village"; boards 18 and 19, the long grass
and its clumps): meadow grass "about as high as the child's waist (about 60 cm)", "green with golden seed heads",
that "hides knee-high Gearlings while their tops still show". Its finished look waits for the style lock.

Code: `src/world/grass/` and `src/world/wind.ts`. Checks: `test/world/grass/` (Node) and `engine-tests/grass/`
(the browser page, its runner and films; `engine-tests/grass/RESULTS.md` has every number).

## Use it

```ts
import { applyGroundUnderGrass, Grass } from '../world/grass/index.ts';

const grass = new Grass(app, { tier: params.tier });        // 'high' | 'low' (the game's ?tier=)
grass.plant(groundEntity);                                   // any ground whose mesh has the amount in COLOR_0
applyGroundUnderGrass(groundSurfaceMaterial);                // the ground reads COLOR_0 as data: turf, no black paths
grass.followSun(sunEntity);                                  // the sun glowing through the blades
shell.stage.warm(grass.materials, [grass.root]);             // build its shader behind the loading cover

// every frame, on the game clock:
grass.update(camera.getPosition(), gameSeconds);

// things moving through it press it aside and leave a trail:
const child = grass.pusher({ radius: 0.55, lead: true });    child.move(x, z, feetOffTheGround);  // the trail map follows it
const gearling = grass.pusher({ radius: 0.3, weight: 1 });   // following; weight 0.35 only rustles it (hiding)
grass.part(x, z, 1.5, 2.5);                                  // a Gearling found: the grass opens round it

// help: when the child asks the way, the ripple runs to the goal (a straight line, or the path finder's route)
grass.ripple({ from: child, to: goal });                     grass.ripple({ path: route });

// the windmill's jolt (design part 9, extra 4; roost-lesson beat 5, "a gust flattens the grass"):
grass.wind.jolt({ at: gameSeconds, x: windmill.x, z: windmill.z });
// anything else in the wind (Tassel's tail) reads the same air:
const { dirX, dirZ, strength } = grass.wind.at(gameSeconds, x, z);
```

`grass.setDetail(0.25..1)` is the governor's knob (it thins the lawn first). `grass.stats()` and
`grass.sampleTrail(x, z)` are for checks and bots. WebGPU only (WGSL), as the game is.

## How it works, beside Grassworks

| Grassworks does | Ours |
|---|---|
| A grid of tiles round the camera, blades planted on a jittered grid, the ground's height found on the graphics chip from one top-down height picture | Blades planted on the ground mesh's own triangles from its COLOR_0 grass amount, so every island and the gap below it are told apart (the kit's fix F1). 8 m tiles, each with a lawn group and a tall group; tiles out of view are skipped by their own boxes |
| One blade per instance (a 64-byte matrix) | A tuft of three blades per instance, as grass grows, in 24 bytes (place, length, facing, width, rank, random value, slope, kind, rest lean): the engine's instancing chunk is replaced. 1.28 million tufts on the high tier (30.7 MB), planted in about 0.2 s |
| Levels of detail by distance, each a fixed random share, blades fading on their own random value; a soft round edge | The same, by rank: far tiles draw their first so many tufts, the shader fades each by its rank and widens the ones kept; fewer blades a tuft and fewer segments far away; a round soft edge at the reach (62 m high, 28 m low) |
| A resting bend and the wind's bend, as an arc that keeps the blade's length, stiff at the root | The same arc (Simpson's rule over a curvature growing toward the tip). Two bends: the whole blade leans from its foot (wind, trails, ripple), and curves along its length (its rest arch: the long grass's leaves arch over into a layer round 0.35-0.4 m) |
| Wind from a noise picture scrolling with the wind | The island's own gust curve (haven-wind.json: lulls and gusts over 60 s), arriving with the wind, in streaks drawn out along it (never long waves across it: the contract keeps those for the windmill's repair), plus each blade's flutter. The windmill's jolt is a choppy gust running out from a point that lays the grass low |
| An influence map round the camera, painted with soft discs, fading each frame; blades pushed in their own random directions | A trail map that remembers when each cell was pressed, how hard and which way: blades bend away along the path, a third springs back at once, the rest rises over about 12 s on game time (the kit's fix F2). It wraps round, so following the player copies nothing |
| Blades turned a little toward the camera | The same, and twisted with their bend, so none shows edge-on |
| Colour from root to tip, patches, darker roots, tip sheen, light through the blades | The same on the engine's lit material, so the grass takes the real sun, shadows and sky light; straw seed heads on stalks to about waist height; pressed and rippling blades show their lighter side |
| (none) | Blade feet lean half way toward the ground's slope (the kit's fix F3) |

## What was measured (engine-tests/grass/RESULTS.md)

- Hiding, from the follow camera (3 m behind, 2 m up, 57 degrees), 144 views a tier with the child 4 to 10 m away:
  every Gearling's eyes are hidden in the median view on both tiers; the worst views are Hike's (its eyes are the
  highest, 0.29-0.32 m). On these stand-in Gearlings the eyes sit only 2-5 cm below their tops, so only Hike's can
  top shows; the trade is in RESULTS.md.
- Found: with `part(x, z, 1.5)`, Wag, Hike and Tock are fully seen from the child 2 m away; Zoom (its eyes 10 cm
  up on its bow) about 35-40%, more once it rolls out to follow.
- Wind: the field never stands still; the jolt lowers the grass standing over 0.25 m by about 80% and it is back
  5 s later.
- Trails: still pressed 0.6 two seconds after the child passed, gone within about 12 s.
- The ripple: a 3 m band at 6.5 m/s, from just in front of the child to just short of the goal, at most 30 m.
- Cost (grass on minus off, uncapped, the long grass filling the view): 2.43 ms of GPU time on the high tier at
  1920 x 1080 and 0.85 ms on the low tier at 1280 x 720; CPU about 0.2 ms. A 20 s walk through it: every frame 16.8 ms
  or less.
- WebGPU in Chromium and in WebKit; after a lost graphics device it draws exactly as before; the films pass the shake
  check.

## Choices left to the lead

- The long grass's height: faces hidden (now) against tops showing (a lower canopy); one setting, `options.shapes`.
- The ripple's speed (6.5 m/s, slower than the kit's test 8, so a child's eye can follow it) and width (3 m).
- Flowers in the long grass (the approved boards show them): not built; the dressing lane's, after the style lock.
