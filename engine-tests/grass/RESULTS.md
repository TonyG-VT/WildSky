# The grass: results (2026-12-07, about 12:35 AM)

The marks are in PASS-MARKS.md, written before the first browser run. Every number below comes from
`node engine-tests/grass/run.mjs` (raw: `~/ai-runs/aetherwild-demo/grass/results.json`) and the films from
`node engine-tests/grass/film.mjs`, on this Mac (Apple M5 Max) in Playwright's Chromium 156 (channel chromium,
WebGPU, "apple metal-3") and WebKit 27.2, at 1920 x 1080 unless said. Other jobs were running Blender renders the
most of the time (load average 17 to 52, down to 7.7 for the cost rerun and the full gate); the hiding, finding,
wind, jolt, trail and ripple numbers are made on a stopped clock, so the load doesn't change them; speed numbers
carry their load.

What ran: the test page on aw-world-haven-ground@1.0.0, lit by aw-env-sky@1.0.0 and its sun, with the four
long-grass Gearling stand-ins (aw-gearling-zoom, -wag, -hike, -tock @1.0.0) at anchor.gearling.07 to .10, a
grey 1.25 m capsule for the child, and the movement proof's follow camera (3 m behind, 2 m up, looking at 0.9 m
over the feet, 57 degrees).

| Mark | Result | Pass? |
|---|---|---|
| G1 WebGPU | Chromium: `webgpu`, isWebGPU true. WebKit 27.2: `webgpu`, isWebGPU true, 1,280,535 tufts planted, no page or console errors (`webkit-inside.png`) | pass |
| G2 Planting (F1) | Node: roots on their own triangles within 1 mm, none at amount 0, an islet 11.5 m down planted on its own (plant.test.ts, 10 tests) | pass |
| G3 Slopes (F3) | Node: each tuft stores its ground's slope; the shader leans the foot half way to it | pass |
| H1 Faces hidden | 144 views a tier (four distances 4 to 10 m, three angles, three moments of the wind's curve). Median share of each Gearling's eyes drawn, high tier: Zoom 0, Wag 0, Hike 0, Tock 0; low tier: 0, 0, 0.077, 0. Views over 25%: 3 of 144 (high) and 4 of 144 (low), all Hike, whose eyes are the highest (0.29-0.32 m): 5 to 10 pixels of eye, in a lull, from one side | medians pass; the every-view part misses on Hike in 3 and 4 views |
| H2 Tops show | Median share drawn of the parts above the eyes, high: Zoom 0, Wag 0.03, Hike 0.19, Tock 0.02; low: 0, 0.06, 0.26, 0.02 | miss (only Hike's can top and key show): see "The height" |
| H3 Walking near shows them | A found Gearling, the grass opened round it (`part(x, z, 1.5)`), seen 1 s later from the child 2 m away: Wag 1.0, Hike 1.0, Tock 0.97 (low 0.92), Zoom 0.43 (low 0.38). With a 1.0 m opening: Wag 0.62, Hike 0.91, Tock 0.68, Zoom 0.03 | pass for three; Zoom (eyes 0.09-0.13 m up on its bow) shows fully only once it rolls out to follow |
| W1 Wind | The long grass changes 6.9 to 9.1 (0-255 a channel, the lower 60% of the view) between moments half a second apart, at a lull and at gusts (t 10, 15, 20.8, 27.2, 40 s) | pass |
| W2 No long rolling waves | Node: the streaks change less along the wind than across it (wind.test) | pass |
| W3 The windmill's jolt | Grass standing over 0.25 m (seen from the side at 0.25 m): calm 7.3% of the view above the horizon, jolt's peak 1.4% (80% lower), 5 s after it ends 5.0% = calm then (`jolt-peak-side.png`, `jolt-calm-side.png`) | pass |
| T1 Trails (F2) | After a 9 s walk through the long grass: a spot passed about 2.5 s before the end pressed 0.69, then 0.60 two seconds later, 0.32 five seconds later, 0 by ten; an early spot 0.21, then 0.05, then 0. Node: recovery 0.70 at 2 s, under 0.001 by 19.9 s, no frame-to-frame step over 3% | pass |
| R1 The ripple | Front at 6.5 m/s (planned 8; slowed after the first film so a child's eye can follow it), from 0.8 m in front of the child to 0.4 m short of the goal (10.47 m to Hike), a 3 m band. Seen from the follow camera, 7,400 to 30,000 pixels change and their middle rises up the picture 605 to 326 px as it runs toward the goal (`grass-ripple.mp4`) | pass |
| P1 Cost | Grass on minus off, uncapped, the child at the field's edge facing the long grass, quickest of three runs at load 7.7: high 2.43 ms GPU at 1920 x 1080 (CPU 0.22 ms); low 0.85 ms GPU at 1280 x 720 (CPU 0.14 ms). Earlier runs with other jobs' Blender renders sharing the GPU read 2.8-3.4 ms (high) and 0.94-1.4 ms (low): GPU timestamps include their work. The long grass is about 75% of it | pass
| P2 Frame time | 20 s walk through the long grass, high tier, capped: 1,201 frames, p50 16.7, p95 16.8, p99 16.8, max 16.8 ms (load 17) | pass |
| P3 Planting | High: 1,280,535 tufts (7,725 seed stalks) in 210 ms; low: 576,793 in 122 ms (load about 40). Instance data 30.7 MB and 13.8 MB | pass |
| Device loss (extra) | Chromium's GPU process crashed through CDP: `devicelost` then `devicerestored`; the grass's picture after it matches the one before exactly (mean change 0 over the lower 60%), 1,280,535 tufts still drawn. Its instance buffers and its wind and trail textures keep their data, so the engine restores them; the page's own sky light, made on the graphics chip, has to be made again on `devicerestored` (it came back black until the page did) | pass |
| F1 Films | grass-walk-in, -ripple, -jolt, -found, -wind (30 fps, frame-stepped): all PASS the shake check (jitter 0.001 to 0.02, 0 reversals, 0 repeated frames) | pass |

## The height (H1 against H2)

On the stand-in Gearlings the eyes sit 2 to 5 cm below their tops (Wag's ears end 2 cm above its eyes, Hike's key
starts 3 cm above its eyes), less than any grass top's natural fuzz, so a grass height that hides the faces hides
most of the tops too. Sweeps of the long grass's leaves (quick runs, 32 views each, high tier):

| Leaves (length m, rest lean rad) | Eyes drawn, median (Wag, Hike, Tock) | Tops drawn, median (Wag, Hike, Tock, Zoom) |
|---|---|---|
| 0.40-0.56, 1.15-1.75 | 0.48, 0.70, 0.18 | 0.77, 0.80, 0.67, 0.15 |
| 0.44-0.60, 0.95-1.45 | 0.30, 0.48, 0.04 | 0.54, 0.72, 0.38, 0.02 |
| 0.55-0.70, 0.90-1.35 | 0, 0.15, 0 | 0.14, 0.29, 0.06, 0 |
| 0.58-0.74, 0.95-1.40 (kept) | 0, 0, 0 (full run) | 0.03, 0.19, 0.02, 0 |
| 0.60-0.76, 1.00-1.45 | 0, 0.08, 0 | 0.07, 0.19, 0.02, 0 |

Kept: faces hidden (the job's "tall enough to hide the four Gearlings until the child walks near", and the fault
the approved board noted: "Gearlings in the long grass show their faces above the grass, not only their tops").
The other way is one setting (`new Grass(app, { shapes })`); the lead decides.

## Pictures and films (`~/ai-runs/aetherwild-demo/shots/grass/`)

- `grass-high-approach.png`: from the roost's path, the long grass ahead.
- `grass-high-in-the-long-grass.png`, `grass-low-in-the-long-grass.png`: the child in the long grass, both tiers.
- `grass-high-lawn.png`, `grass-high-field.png`, `grass-high-island.png`, `grass-high-close-up.png`.
- `grass-found-wag-from-above.png`: a found Gearling in the opened grass.
- `trail-walking-follow-camera.png`, `trail-2s.png`, `trail-20s.png`; `jolt-peak-side.png`, `jolt-calm-side.png`;
  `hide-<tier>-<gearling>-6m.png`; `near-<tier>-<gearling>.png`; `webkit-inside.png`.
- Films: `grass-walk-in.mp4` (10 s), `grass-ripple.mp4` (5 s), `grass-jolt.mp4` (8 s), `grass-found.mp4` (7 s),
  `grass-wind.mp4` (10 s).

## Not checked

- Speed in the real Safari app (WebKit only drew and was checked for errors).
- The grass inside the game itself: there is no roost place yet (Copy A puts it in).
- Listening: the grass makes no sound (sfx.ambience and sfx.grass-slide are the sound lanes').
