# Engine proof 5: frame time in the busiest scene — pass marks

Written before any measuring, on 2026-12-06 at about 11:10 PM EST, by the proof-frametime job (job 5 of the demo
design, part 18). The job's words: "Engine proof 5: frame time at 1600 x 900 at pixel ratio 2 in the busiest scene
(everyone in the demo on screen at once, stand-ins where needed), for 30 minutes with other tabs open, in Chrome,
then Safari. Record the lowest quality tier's GPU time as well."

The marks come from `docs/performance.md` (the frame-rate and busiest-scene gates and how a measurement is
recorded), and the way they are measured from the paused test kit's rules (`kit/m1-roost.yaml`: measurement,
quality_tiers, gates G4 and G5), which were written for exactly this check. Nothing here is a new rule for the game.

**Time limit:** 12 hours of working time from the commit of this file, not counting time a usage limit stops the job.

## What is measured

- **The engine:** PlayCanvas 2.24.0 (the game's pinned version), WebGPU only. A run that draws with anything else
  is void and counts as a fail (mark F3).
- **The window:** 1600 x 900 CSS pixels at pixel ratio 2, so the top tier draws 3200 x 1800 pixels. The canvas is
  held at exactly 1600 x 900 CSS pixels whatever the browser window's size, so Safari (whose window this job can't
  size) draws the same picture size as Chrome.
- **The busiest scene:** everyone in the demo on screen at once, in Highwind Haven around Rafi's roost: the Skywright
  (the player), Tassel, Rafi, the ten Gearlings, Captain Gale, Mara, Plum, Orin, Bea and the three background people
  the cast picture shows (a trader, an old woman, a teenage boy): 21 characters. Around them, every built piece of
  the world: the island ground with its paths, deck and stone wall, the roost frame with its ten perches, the chalk
  board, Plum's bakery with the trellis, the barrel, the dock, the four far islands and the islet; the long grass;
  the clear-day sky as the sky and its light; the sun with shadows; the camera's effects (tone mapping, edge
  smoothing, bloom).
- **Stand-ins** (the real pieces aren't built yet; each is named in the results):
  - Captain Gale, Mara, Plum, Orin, Bea and the three background people: copies of the built Skywright and Rafi
    (82-joint skins with finger bones, about 20,000 triangles each), each loaded as its own file so its textures
    are its own, scaled to the cast picture's heights.
  - The long grass: a stand-in built the way Riverheart's meadow is (instanced blades, wind in the vertex shader,
    thinning with distance), growing where the island ground's vertex colours say grass grows (the kit's grass
    amounts: lawn 0.06-0.12 m, long grass 0.19-0.24 m, reach at least 60 m at the top tier), until the grass job's
    own grass lands.
  - Not in the scene, because nothing is built yet: the ferry, the windmill, the town's houses, the clock tower,
    Bea's market, real eyes and rigged faces, the threads of light, the cloud sea's motion, sound. The results list
    them, with each character's measured cost so the lead can price what's missing.
- **Play:** 30 minutes of play first (the kit's warm runs): the Skywright walks loops round the gathering with four
  Gearlings following, the others play their idle, talk and fidget clips, Tassel bobs by the Skywright's shoulder,
  and the camera eases between framings that keep everyone on screen. Then three measured windows of 60 seconds
  each, with the camera holding the busiest framing (everyone on screen, as the kit's R9). Only those three warm
  windows count toward F1 and F2; the soak's numbers are reported apart, every 5 minutes.
- **Other tabs:** three other tabs open in the same window for the whole run: a long article, an image gallery
  and a page with a looping animation (the kit harness's own pages, `kit/harness/pages/`), with the game's tab
  opened last so it is the front tab.
- **Frame time:** the interval between the `requestAnimationFrame` timestamps of the frames the page draws. The
  page draws at most 60 frames a second, whatever the display's refresh rate, by the kit's rule: it draws only in
  a callback whose timestamp is at least 15 ms after that of the last frame it drew (BOC-59). The display the page
  is on, and its refresh rate, are recorded.
- **Chrome:** Google Chrome as installed on this Mac (158), started by Playwright with a new empty profile, in one
  headed window sized so the page is exactly 1600 x 900 at pixel ratio 2 on the main display, with Playwright's
  three anti-throttling switches taken off so Chrome runs as shipped (the kit's measured runs).
- **Safari:** the Safari app as installed (27.2), opened with `open -a Safari`: the three other tabs first, then the
  page, which runs the whole sequence itself and sends its numbers to this job's server on 127.0.0.1:5405 (the
  direction, section 8: Safari's remote automation stays off).

## The marks

| Mark | Pass |
|---|---|
| **F1 Chrome, 60 frames a second** | In each of the three measured windows after 30 minutes of play: 95% of frame intervals under 17 ms and 99% under 20 ms. |
| **F2 Safari, 60 frames a second** | The same, in Safari. |
| **F3 WebGPU** | Every run reports `device.isWebGPU` true and its WebGPU adapter. |
| **F4 Everyone on screen** | During each measured window, all 21 characters are inside the picture (each one's bounding box inside the camera's view and its middle inside the frame), checked by the page every second. A window where anyone isn't is void and is run again. |
| **F5 Thirty minutes without a break** | The page plays the whole 30 minutes and the three windows with no reload, no crash, no lost graphics device, no page error, and no gap of more than 1 second between drawn frames. |
| **F6 Lowest tier's GPU time (recorded, no limit)** | Recorded in Chrome right after the soak, while the graphics chip is warm: GPU time per frame, median and 95th percentile, at the lowest tier and at the top tier, from the GPU time macOS counts for Chrome's GPU process (the kit's method, BOC-71, read with the kit harness's `gpuproc.py`), with WebGPU's own timestamps beside it. Both at the 60 frames-a-second cap (as the kit measured) and uncapped (what the picture really costs the chip: the playcanvas-web skill, pitfall 16). The lowest tier draws exactly 1280 x 720 pixels, upscaled to the window (the kit's quality_tiers), with the stand-in settings the results list. performance.md sets no limit for it. |
| **F7 Memory (recorded, no limit)** | The macOS footprint of the page's process and of the browser's graphics process, every 10 seconds: resident at the end and peak. |

**Rerun rule** (the job's words): a frame mark that fails is run once more when `sysctl -n vm.loadavg` reads under
8; it fails only if it fails again there. A pass under a higher load stands. The load, the graphics chip's
utilisation and other processes' GPU time are recorded beside every number, so a reader can tell the machine's
state.

**What a fail means here:** the direction sends only a failed character or movement proof to Babylon.js. A frame
time fail tells the lead which parts of the picture cost the most (the results price each feature at the top tier:
grass, shadows, edge smoothing, bloom, characters), so the quality tiers can be set; it is reported under problems.
