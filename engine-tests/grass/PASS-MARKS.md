# The grass: pass marks (written before the first browser run, 2026-12-06 about 11:35 PM)

The job (design part 18, job 13): "The long grass, built the way Grassworks works (vendor/grassworks and
riverheart/docs/GRASS.md) in PlayCanvas: tall enough to hide the four Gearlings until the child walks near, the
ripple that runs toward a goal when the child asks the way, wind, and a lighter version for the lower tiers."

What sets the marks:
- The long-grass pictures the user passed ("I approve the images of the village", 2026-12-06; island-refs boards
  18 and 19): grass "about as high as the child's waist (about 60 cm)" with "golden seed heads", that "hides
  knee-high Gearlings while their tops still show" ("Zoom's sail, Wag's ears, Hike and Tock just showing above the
  grass"); the fault noted for builders: "Gearlings in the long grass show their faces above the grass, not only
  their tops".
- The slice contract: "the long grass" ("walk near them and they follow"); "When the child asks for the way, the
  tail points and a ripple runs through the grass toward the goal. No arrow or compass on screen."; ambient
  "grass and flowers moving in the wind"; long waves through the grass only when the windmill is mended.
- The M1 kit's grass section (test choices, never rules): Grassworks' ways and its three fixes (F1 separate
  islands, F2 trails, F3 slopes), the ripple at about 8 m/s up to 30 m in a 2 m band, reach at least 60 m on the
  top tier and 25 m on the lowest.
- The camera: the movement proof's follow rig (3 m behind, 2 m up, looking at 0.9 m over the feet, 57 degrees).
- docs/performance.md: 60 frames a second on this Mac (95% of frames under 17 ms, 99% under 20 ms), WebGPU only.

Where: the test page `engine-tests/grass/page/` on Highwind Haven's built ground (aw-world-haven-ground@1.0.0),
lit by the shared day sky and its sun (aw-env-sky@1.0.0), with the four long-grass Gearlings (aw-gearling-zoom,
-wag, -hike, -tock @1.0.0, stand-ins) at the M1 spots (anchor.gearling.07 to .10), in Playwright's Chromium
(channel chromium, WebGPU) at 1920 x 1080, and WebKit for the look.

| Mark | What | Pass |
|---|---|---|
| G1 | WebGPU | the page draws with `device.isWebGPU` true in Chromium and in WebKit; any fallback fails |
| G2 | Planting on the ground (F1) | Node: every root on its own triangle (within 1 mm), none where the amount is 0, an islet 11.5 m below gets its own grass (test/world/grass/plant.test.ts) |
| G3 | Slopes (F3) | Node: every blade's foot stores the ground's slope; the shader leans the foot half way to it |
| H1 | Faces hidden | from the follow camera with the child 4 to 10 m from a long-grass Gearling, walking in from the roost: the share of each Gearling's eyes and lids drawn is at most 10% in the median view and at most 25% in every view, on both tiers |
| H2 | Tops show | in the same views, the share drawn of each Gearling's parts higher than its eyes: Zoom, Hike and Tock at least 30% in the median view, Wag (its ears end 2 cm above its eyes) at least 10% |
| H3 | Walking near shows them | a Gearling that starts following (it presses the grass at full weight) has at least 50% of its eyes drawn within 1 s, seen from the child 1.5 m away |
| W1 | Wind | the long grass moves all the time (pixels change between frames half a second apart over the whole field), in gusts and lulls from the island's curve |
| W2 | No long rolling waves | the streaks are longer along the wind than across it (Node: wind.test) |
| W3 | The windmill's jolt | at the jolt's peak the long grass's silhouette seen from the side is at least 35% lower than the calm grass at the same moment, and it rises back within 5 s after |
| T1 | Trails (F2) | after the child walks through the long grass, the trail is pressed at least 0.5 two seconds after the child passed and gone within 20 s, rising smoothly (Node and in the page) |
| R1 | The ripple | its front runs from the child toward the goal at a steady speed (planned 8 m/s from the kit; set to 6.5 after the first film, see RESULTS) and reaches within 1 m of a goal under 30 m away; seen from the follow camera, the pixels it changes move toward the goal |
| P1 | Cost | the grass's GPU time in the long-grass view (uncapped Chromium, grass on minus grass off): high tier at most 2.5 ms at 1920 x 1080; low tier at most 1.0 ms at 1280 x 720 |
| P2 | Frame time | a 20 s capped walk through the long grass, high tier: 95% of frames under 17 ms and 99% under 20 ms (rerun once if `vm.loadavg` was over 8) |
| P3 | Planting time | the whole island planted in at most 800 ms on the high tier |
| F1 | Films | every film passes the build-checks skill's shake check (`shake.py`) |

Time limit: this lane's run (no date: the user, 2026-12-06, "we will not limit ourselves to dates of completion").
